'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {DatabaseSync} = require('node:sqlite');
const {Worker} = require('node:worker_threads');
const {setTimeout:delay} = require('node:timers/promises');
const {createDesktopBilling} = require('../src/billing-assistant-desktop.cjs');
const {openBillingAssistant} = require('../src/billing-assistant-api.cjs');
const {parseManualCandidate} = require('../src/billing-assistant-parser.cjs');

function setup(t, options) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'billing-reader-'));
  const auth = {signedIn:true, account:{synk_user_id:'reader-member'}, sessionGeneration:1};
  const file = path.join(userData, 'BillingAssistant', createHash('sha256').update(auth.account.synk_user_id).digest('hex'), 'billing.sqlite');
  const billing = createDesktopBilling({userData, getAuthState:() => auth, backgroundReads:true, ...options});
  t.after(async () => {
    await billing.close();
    fs.rmSync(userData, {recursive:true, force:true, maxRetries:8, retryDelay:50});
  });
  return {billing, auth, file, userData};
}

test('an exclusive writer can be released by the main loop while the first snapshot waits', async t => {
  const {billing, file} = setup(t);
  openBillingAssistant(file).close();
  const writer = new DatabaseSync(file);
  try {
    writer.exec('BEGIN EXCLUSIVE');
    let unlocked = false;
    const timer = setTimeout(() => { writer.exec('ROLLBACK'); unlocked = true; }, 160);
    try {
      const first = await billing.snapshot();
      assert.equal(unlocked, true);
      assert.equal(first.ok, true);
      assert.deepEqual(first.subscriptions, []);
      assert.deepEqual(await billing.checkChanges(first.cursor), {ok:true, unchanged:true});
    } finally { clearTimeout(timer); }
  } finally { writer.close(); }
});

test('queued replies after account replacement, sign-out and disposal contain no prior rows', async t => {
  const {billing, auth, file} = setup(t);
  openBillingAssistant(file).close();
  const writer = new DatabaseSync(file);
  try {
    writer.exec('BEGIN EXCLUSIVE');
    const old = billing.snapshot();
    await delay(50);
    auth.account.synk_user_id = 'other-member';
    auth.sessionGeneration++;
    billing.accountChanged();
    assert.deepEqual(await old, {ok:false, code:'AUTH_CHANGED'});
    const current = await billing.snapshot();
    assert(current.ok && current.subscriptions.length === 0);
    const pending = billing.checkChanges(current.cursor);
    auth.signedIn = false;
    billing.accountChanged();
    assert.deepEqual(await pending, {ok:false, code:'SIGN_IN_REQUIRED'});
    auth.signedIn = true;
    auth.sessionGeneration++;
    assert.deepEqual(await billing.checkChanges(current.cursor), {ok:false, code:'AUTH_CHANGED'});
    const closing = billing.snapshot();
    const closed = billing.close();
    assert.deepEqual(await closing, {ok:false, code:'SIGN_IN_REQUIRED'});
    await closed;
  } finally {
    if (writer.isTransaction) writer.exec('ROLLBACK');
    writer.close();
  }
});

test('a failed initial SQLite read can retry only the same login and must return a full snapshot', async t => {
  const {billing, file, auth} = setup(t);
  openBillingAssistant(file).close();
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA user_version = 99');
    const failed = await billing.snapshot();
    assert.equal(failed.code,'BILLING_UNAVAILABLE');
    const retry = failed.retryCursor;
    assert.equal(retry.revision,0);
    assert.deepEqual(await billing.checkChanges({...retry,revision:-1}), {ok:false,code:'AUTH_CHANGED'});
    db.exec('PRAGMA user_version = 1');
    const restored = await billing.checkChanges(retry);
    assert.equal(restored.ok,true);
    assert.deepEqual(restored.subscriptions,[]);
    assert.equal(restored.cursor.session,retry.session);
    assert.ok(restored.cursor.revision > 0);
    assert.deepEqual(await billing.checkChanges(restored.cursor),{ok:true,unchanged:true});
    auth.sessionGeneration++;
    billing.accountChanged();
    assert.deepEqual(await billing.checkChanges(retry),{ok:false,code:'AUTH_CHANGED'});
  } finally { db.close(); }
});

test('a lost worker is replaced and its new revision cannot collide with the prior cursor', async t => {
  const {billing} = setup(t);
  const created = once(process, 'worker');
  const first = await billing.snapshot();
  const [worker] = await created;
  assert.deepEqual(await billing.checkChanges(first.cursor), {ok:true, unchanged:true});
  // Lose the worker after the parent has registered two in-flight reads.
  t.mock.method(worker, 'postMessage', () => { void worker.terminate(); });
  const [restored, simultaneous] = await Promise.all([billing.checkChanges(first.cursor), billing.snapshot()]);
  assert.deepEqual(restored, simultaneous);
  assert.equal(restored.ok, true);
  assert.deepEqual(restored.subscriptions, []);
  assert.equal(restored.cursor.session, first.cursor.session);
  assert(restored.cursor.revision > first.cursor.revision);
  assert.deepEqual(await billing.checkChanges(restored.cursor), {ok:true, unchanged:true});
  const stale = await billing.checkChanges(first.cursor);
  assert.deepEqual(stale, restored);
});

function setupImport(t) {
  let signal;
  const approved = new Promise(resolve => { signal = resolve; });
  const context = setup(t, {getWindow:() => ({isDestroyed:() => false}), dialog:{
    showOpenDialog:async () => ({canceled:false, filePaths:[mail]}),
    showMessageBox:async () => { signal(); return {response:1}; }
  }});
  const mail = path.join(context.userData, 'receipt.eml');
  fs.writeFileSync(mail, ['From: billing@figma.com', 'Date: Tue, 1 Dec 2026 12:00:00 +0900',
    'Message-ID: <reader-test@example.invalid>', 'Subject: Your Figma payment receipt', '',
    'Monthly subscription', 'Amount paid: USD 12.00', 'Invoice number: FIG-1793'].join('\r\n'));
  return {...context, approved};
}

test('confirmed imports reuse validated rows while foreign commits still trigger full validation', async t => {
  const {file, userData} = setupImport(t);
  const raw = fs.readFileSync(path.join(userData, 'receipt.eml'), 'utf8');
  const first = parseManualCandidate(Buffer.from(raw));
  const second = parseManualCandidate(Buffer.from(raw.replace('reader-test@', 'reader-other@').replace('FIG-1793', 'FIG-1794')));
  const owner = new Int32Array(new SharedArrayBuffer(4));
  const scans = new Int32Array(new SharedArrayBuffer(4));
  Atomics.store(owner, 0, 1);
  // Count scans in the product worker itself. No timing assertion depends on machine load.
  const worker = new Worker(`
    const {workerData} = require('node:worker_threads');
    const {DatabaseSync} = require('node:sqlite');
    const probe = new DatabaseSync(':memory:');
    const statements = Object.getPrototypeOf(probe.prepare('SELECT 1'));
    probe.close();
    const all = statements.all;
    statements.all = function (...args) {
      if (this.sourceSQL.startsWith('SELECT mail_id, metadata FROM events')) Atomics.add(workerData.scans, 0, 1);
      return all.apply(this, args);
    };
    require(workerData.entry);
  `, {eval:true, workerData:{file, ownerActive:owner.buffer, scans, entry:require.resolve('../src/billing-assistant-reader-worker.cjs')}});
  async function request(payload) {
    const reply = once(worker, 'message');
    worker.postMessage(payload);
    return (await reply)[0];
  }
  const asOf = '2026-12-03';
  const save = event => request({event, deadline:process.hrtime.bigint() + 5_000_000_000n});
  try {
    const initial = (await request({asOf})).state;
    assert.equal(Atomics.load(scans, 0), 1);
    assert.deepEqual((await save(first)).state, {inserted:1,duplicates:0});
    const firstRead = (await request({asOf, conditional:true, revision:initial.revision})).state;
    assert.equal(firstRead.result.subscriptions.length, 1);
    assert.deepEqual((await save(first)).state, {inserted:0,duplicates:1});
    assert.deepEqual((await request({asOf, conditional:true, revision:firstRead.revision})).state, {unchanged:true});
    assert.equal(Atomics.load(scans, 0), 1);

    const external = new DatabaseSync(file);
    try { external.prepare('DELETE FROM events WHERE mail_id=?').run(first.mailId); }
    finally { external.close(); }
    assert.deepEqual((await save(second)).state, {inserted:1,duplicates:0});
    const mixed = (await request({asOf, conditional:true, revision:firstRead.revision})).state;
    assert.equal(Atomics.load(scans, 0), 2);
    const reopened = openBillingAssistant(file);
    try { assert.deepEqual(mixed.result, reopened.snapshot({asOf})); }
    finally { reopened.close(); }
  } finally { await worker.terminate(); }
});

test('confirmed import waits for a locked ledger without stopping UI timers and a replay is a duplicate', async t => {
  const {billing, file, approved} = setupImport(t);
  const initial = await billing.snapshot();
  const blocker = new DatabaseSync(file);
  let beats = 0;
  const timer = setInterval(() => { beats++; }, 15);
  try {
    blocker.exec('BEGIN EXCLUSIVE');
    const pending = billing.importMail();
    await approved;
    await delay(155);
    blocker.exec('ROLLBACK');
    assert.deepEqual(await pending, {ok:true, inserted:1, duplicates:0, ignored:0});
    assert(beats >= 2);
    const changed = await billing.checkChanges(initial.cursor);
    assert.equal(changed.subscriptions[0].service, 'Figma');
    assert.deepEqual(await billing.importMail(), {ok:true, inserted:0, duplicates:1, ignored:0});
  } finally { clearInterval(timer); blocker.close(); }
});

test('changing login after approval during COMMIT contention leaves both accounts untouched', async t => {
  const {billing, file, auth, approved} = setupImport(t);
  await billing.snapshot();
  const blocker = new DatabaseSync(file);
  try {
    // This shared read allows BEGIN IMMEDIATE and INSERT but blocks COMMIT.
    blocker.exec('BEGIN; SELECT * FROM events;');
    const pending = billing.importMail();
    await approved;
    await delay(180);
    auth.account.synk_user_id = 'other-member';
    auth.sessionGeneration++;
    billing.accountChanged();
    assert.deepEqual(await pending, {ok:false, code:'AUTH_CHANGED'});
    blocker.exec('ROLLBACK');
    assert.equal(blocker.prepare('SELECT count(*) AS n FROM events').get().n, 0);
    const next = await billing.snapshot();
    assert.equal(next.ok, true);
    assert.deepEqual(next.subscriptions, []);
  } finally { blocker.close(); }
});

test('an import that stays locked reaches its deadline once and records nothing', async t => {
  const {billing, file, approved} = setupImport(t);
  await billing.snapshot();
  const blocker = new DatabaseSync(file);
  try {
    blocker.exec('BEGIN EXCLUSIVE');
    const pending = billing.importMail();
    await approved;
    const started = performance.now();
    assert.deepEqual(await pending, {ok:false, code:'IMPORT_FAILED'});
    assert(performance.now() - started >= 4800);
    blocker.exec('ROLLBACK');
    await delay(100);
    assert.equal(blocker.prepare('SELECT count(*) AS n FROM events').get().n, 0);
  } finally { blocker.close(); }
});

test('losing a writer reply does not submit the approved event to a replacement worker', async t => {
  const {billing, file} = setupImport(t);
  const created = once(process, 'worker');
  await billing.snapshot();
  const [worker] = await created;
  t.mock.method(worker, 'postMessage', request => {
    assert.equal(request.event.source, 'manual');
    void worker.terminate();
  });
  assert.deepEqual(await billing.importMail(), {ok:false, code:'IMPORT_FAILED'});
  const db = new DatabaseSync(file);
  try { assert.equal(db.prepare('SELECT count(*) AS n FROM events').get().n, 0); }
  finally { db.close(); }
  assert.deepEqual(await billing.importMail(), {ok:true, inserted:1, duplicates:0, ignored:0});
});
