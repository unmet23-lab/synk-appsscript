'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {createLocalBilling} = require('../src/billing-assistant-local.cjs');
const {parseBillingMail, parseManualCandidate} = require('../src/billing-assistant-parser.cjs');

function mail({id = 'billing-1@example.invalid', subject = 'Your Figma payment receipt', amount = '120.00'} = {}) {
  return Buffer.from(['From: Figma <billing@figma.com>',
    'Date: Tue, 01 Dec 2026 09:00:00 +0900',
    ...(id ? ['Message-ID: <' + id + '>'] : []),
    'Authentication-Results: forged.invalid; dmarc=pass header.from=figma.com',
    'Subject: ' + subject, 'Content-Type: text/plain; charset=utf-8', '',
    'Monthly subscription', 'Amount paid: USD ' + amount, 'Next billing date: 2026-12-08',
    'Invoice number: FIG-501', 'Visit https://example.invalid/session?token=fake-private-test'].join('\r\n'));
}

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-billing-file-'));
  const source = path.join(dir, 'private-fixture.eml');
  const root = path.join(dir, 'accounts');
  fs.writeFileSync(source, mail());
  const state = {login:{synk_user_id:'synthetic-user-01',sessionGeneration:1},
    pick:() => source, confirm:() => true};
  const local = createLocalBilling({root, current:() => state.login, pick:() => state.pick(),
    confirm:event => state.confirm(event), today:() => '2026-12-02'});
  t.after(() => { local.close(); fs.rmSync(dir, {recursive:true,force:true,maxRetries:3}); });
  return {dir, root, source, state, local};
}

test('first room snapshot checks the displayed member before opening any account database', async t => {
  const {root, state, local} = setup(t);
  const previousMember = state.login.synk_user_id;
  const currentMember = 'synthetic-user-02';
  state.login = {synk_user_id:currentMember, sessionGeneration:2};
  for (const stale of [previousMember, null, {id:currentMember}, '']) {
    assert.deepEqual(local.snapshot(stale), {ok:false,code:'AUTH_CHANGED'});
    assert.equal(fs.existsSync(root), false);
  }
  assert.equal((await local.importMail()).inserted, 1);
  assert.deepEqual(local.snapshot(previousMember), {ok:false,code:'AUTH_CHANGED'});
  const result = local.snapshot(currentMember);
  assert.equal(result.subscriptions[0].service, 'Figma');
  assert.equal(local.snapshot().cursor.session, result.cursor.session);
});

test('imported EML is a manual candidate until confirmed and reopened rows retain that provenance', async t => {
  const {root, source, state, local} = setup(t);
  const raw = fs.readFileSync(source);
  assert.equal(parseBillingMail({raw}), null);
  assert.equal(parseBillingMail({raw, authenticated:false}), null);
  assert.equal(parseManualCandidate(raw).source, 'manual');
  state.confirm = event => {
    assert.equal(event.service, 'Figma');
    assert.equal(event.kind, 'receipt');
    assert.equal(event.amountMinor, 12000);
    assert.equal(event.senderDomain, 'figma.com');
    assert.equal(event.occurredOn, '2026-12-01');
    assert.equal(event.nextBillingDate, '2026-12-08');
    assert.equal(event.source, 'manual');
    assert.doesNotMatch(JSON.stringify(event), /fake-private-test|private-fixture|billing-1@|FIG-501/);
    return false;
  };
  assert.deepEqual(await local.importMail(), {ok:true, inserted:0, duplicates:0, ignored:0, cancelled:true});
  assert.equal(fs.existsSync(root), false);
  state.confirm = () => true;
  assert.deepEqual(await local.importMail(), {ok:true, inserted:1, duplicates:0, ignored:0});
  assert.deepEqual(await local.importMail(), {ok:true, inserted:0, duplicates:1, ignored:0});
  assert.equal(local.snapshot().totals[0].monthlyMinor, 12000);
  fs.writeFileSync(source, mail({amount:'200.00'}));
  assert.deepEqual(await local.importMail(), {ok:false,code:'IMPORT_CONFLICT'});
  assert.equal(local.snapshot().totals[0].monthlyMinor, 12000);
  local.close();
  const [scope] = fs.readdirSync(root);
  assert.match(scope, /^[a-f0-9]{64}$/);
  const db = new DatabaseSync(path.join(root, scope, 'billing.sqlite'), {readOnly:true});
  try {
    const row = db.prepare('SELECT metadata FROM events').get();
    assert.equal(JSON.parse(row.metadata).source, 'manual');
    assert.doesNotMatch(row.metadata, /fake-private-test|private-fixture|synthetic-user|billing-1@|FIG-501/);
  } finally { db.close(); }
});

test('selection, sign-out, reconnection and duplicate dialogs never commit an unreviewed file', async t => {
  const {root, source, state, local} = setup(t);
  let completePick;
  state.pick = () => new Promise(resolve => { completePick = resolve; });
  const pending = local.importMail();
  assert.deepEqual(await local.importMail(), {ok:false,code:'IMPORT_BUSY'});
  state.login.sessionGeneration++;
  completePick(source);
  assert.deepEqual(await pending, {ok:false,code:'AUTH_CHANGED'});
  assert.equal(fs.existsSync(root), false);

  state.pick = () => source;
  state.confirm = () => {state.login = {synk_user_id:'synthetic-user-02',sessionGeneration:3}; return true;};
  assert.deepEqual(await local.importMail(), {ok:false,code:'AUTH_CHANGED'});
  assert.equal(fs.existsSync(root), false);
  state.login = null;
  local.accountChanged();
  assert.deepEqual(local.snapshot(), {ok:false,code:'SIGN_IN_REQUIRED'});
  assert.deepEqual(await local.importMail(), {ok:false,code:'SIGN_IN_REQUIRED'});
});

test('local files use stable content fallback IDs, isolate members, and ignore advertisements', async t => {
  const {source, state, local} = setup(t);
  fs.writeFileSync(source, mail({id:null}));
  assert.equal((await local.importMail()).inserted, 1);
  assert.equal((await local.importMail()).duplicates, 1);
  state.login = {synk_user_id:'synthetic-user-02',sessionGeneration:2};
  local.accountChanged();
  assert.deepEqual(local.snapshot().totals, []);
  state.confirm = () => { throw Error('Unexpected confirmation for marketing'); };
  fs.writeFileSync(source, ['From: offers@figma.com', 'Subject: newsletter', 'Date: Tue, 01 Dec 2026 09:00:00 +0900', '', 'Buy now'].join('\r\n'));
  assert.deepEqual(await local.importMail(), {ok:true,inserted:0,duplicates:0,ignored:1});
  state.login = {synk_user_id:'synthetic-user-01',sessionGeneration:3};
  assert.equal(local.snapshot().totals[0].yearlyMinor, 144000);
});

test('file picker validates paths and bounds reads without exposing filenames in errors', async t => {
  const {dir, source, state, local} = setup(t);
  state.pick = () => null;
  assert.equal((await local.importMail()).cancelled, true);
  for (const filename of ['relative.eml', path.join(dir,'not-mail.txt'), '//server/share/unsafe.eml',
    String.raw`\\?\UNC\server\share\unsafe.eml`, String.raw`\\.\C:\device.eml`]) {
    state.pick = () => filename;
    assert.deepEqual(await local.importMail(), {ok:false,code:'INVALID_FILE'});
  }
  state.pick = () => source;
  fs.writeFileSync(source, Buffer.alloc(0));
  assert.deepEqual(await local.importMail(), {ok:false,code:'INVALID_FILE'});
  fs.truncateSync(source, 4 * 1024 * 1024 + 1);
  assert.deepEqual(await local.importMail(), {ok:false,code:'FILE_TOO_LARGE'});
  fs.unlinkSync(source);
  assert.deepEqual(await local.importMail(), {ok:false,code:'FILE_NOT_FOUND'});
});

test('selected file read errors have specific messages and other import errors keep their own scope', async t => {
  const {local, source, state} = setup(t);
  const denied = Object.assign(new Error(source), {code:'EACCES'});
  const open = t.mock.method(fs.promises, 'open', async () => {throw denied;});
  assert.deepEqual(await local.importMail(), {ok:false,code:'PERMISSION_DENIED'});
  open.mock.restore();
  state.confirm = () => {throw denied;};
  assert.deepEqual(await local.importMail(), {ok:false,code:'IMPORT_FAILED'});
});

test('the Windows picker can return an extended local drive path for a long EML', {skip:process.platform !== 'win32'}, async t => {
  const {dir, state, local} = setup(t);
  const deep = path.join(dir, 'selected-file-'.repeat(9), 'december-'.repeat(14));
  const file = path.join(deep, 'invoice.eml');
  fs.mkdirSync(deep, {recursive:true});
  fs.writeFileSync(file, mail());
  assert.ok(file.length > 260);
  state.pick = () => path.toNamespacedPath(file);
  assert.deepEqual(await local.importMail(), {ok:true, inserted:1, duplicates:0, ignored:0});
  state.pick = () => file;
  assert.equal((await local.importMail()).duplicates, 1);
});

test('imported files use the printed calendar day and isolate unique recipient mailboxes', async t => {
  const {local, state, source, root} = setup(t);
  const personal = 'personal@example.invalid', work = 'work@example.invalid';
  const file = (to, {subject = 'Your Figma payment receipt', cancel = false} = {}) => Buffer.from([
    'From: billing@figma.com', 'Date: Tue, 01 Dec 2026 00:30:00 +0900',
    'Message-ID: <' + (cancel ? 'cancel' : 'same') + '@example.invalid>',
    ...(to ? ['To: ' + to] : []), 'Subject: ' + subject, '',
    cancel ? 'Your subscription has been canceled.' : 'Monthly subscription\nAmount paid: USD 120.00\nNext billing date: in 7 days'
  ].join('\r\n'));
  const a = parseManualCandidate(file(personal)), b = parseManualCandidate(file(work));
  assert.notEqual(a.mailId, b.mailId);
  assert.notEqual(a.accountKey, b.accountKey);
  assert.deepEqual([a.occurredOn,a.nextBillingDate], ['2026-12-01','2026-12-08']);
  assert.equal(parseManualCandidate(file('Personal <' + personal + '>')).accountKey, a.accountKey);
  const unscoped = parseManualCandidate(file('')).accountKey;
  assert.equal(parseManualCandidate(file(personal + ', ' + work)).accountKey, unscoped);
  assert.equal(parseManualCandidate(file(personal + '\r\nTo: ' + work)).accountKey, unscoped);
  state.confirm = event => {
    assert.doesNotMatch(JSON.stringify(event), /personal@example|work@example/);
    return true;
  };
  for (const to of [personal,work]) {
    fs.writeFileSync(source,file(to));
    assert.equal((await local.importMail()).inserted,1);
  }
  assert.equal(local.snapshot().totals[0].monthlyMinor,24000);
  fs.writeFileSync(source,file(work,{subject:'Subscription cancellation confirmed',cancel:true}));
  assert.equal((await local.importMail()).inserted,1);
  assert.equal(local.snapshot().totals[0].monthlyMinor,12000);
  const directory = fs.readdirSync(root)[0];
  const stored = fs.readFileSync(path.join(root,directory,'billing.sqlite'));
  for (const address of [personal,work]) assert.equal(stored.includes(Buffer.from(address)),false);
});

test('each open room observes external and local commits once per cursor and only in its session', async t => {
  const {local, state, source, root} = setup(t);
  const current = () => state.login;
  const other = createLocalBilling({root, current, pick:() => source, confirm:() => true, today:() => '2026-12-02'});
  try {
    const a = local.snapshot().cursor;
    const b = local.snapshot().cursor;
    assert.deepEqual(local.checkChanges(a), {ok:true,unchanged:true});
    assert.equal((await other.importMail()).inserted, 1);
    const changed = local.checkChanges(a);
    assert.equal(changed.totals[0].monthlyMinor, 12000);
    assert.deepEqual(local.checkChanges(b), changed);
    assert.deepEqual(local.checkChanges(changed.cursor), {ok:true,unchanged:true});
    fs.writeFileSync(source, mail({id:'second-notice@example.invalid'}));
    assert.equal((await local.importMail()).inserted, 1);
    assert.ok(local.checkChanges(changed.cursor).cursor.revision > changed.cursor.revision);
    state.login = {...state.login,sessionGeneration:2};
    assert.deepEqual(local.checkChanges(a), {ok:false,code:'AUTH_CHANGED'});
    const next = local.snapshot();
    assert.notEqual(next.cursor.session, a.session);
    assert.deepEqual(local.checkChanges(a), {ok:false,code:'AUTH_CHANGED'});
    assert.deepEqual(local.checkChanges(null), {ok:false,code:'AUTH_CHANGED'});
    state.login = null;
    assert.deepEqual(local.checkChanges(next.cursor), {ok:false,code:'SIGN_IN_REQUIRED'});
  } finally { other.close(); }
});

test('an import from a stale room cannot open the file picker or write to a new login', async t => {
  const {source, state, local} = setup(t);
  let picks = 0;
  state.pick = () => { picks++; return source; };
  const first = local.snapshot().cursor;
  assert.equal((await local.importMail(first.session)).inserted,1);
  state.login = {synk_user_id:'second-test-member',sessionGeneration:2};
  local.accountChanged();
  assert.deepEqual(await local.importMail(first.session), {ok:false,code:'AUTH_CHANGED'});
  const second = local.snapshot().cursor;
  assert.deepEqual(await local.importMail(first.session), {ok:false,code:'AUTH_CHANGED'});
  assert.deepEqual(await local.importMail(null), {ok:false,code:'AUTH_CHANGED'});
  assert.deepEqual(local.snapshot().subscriptions,[]);
  assert.equal(picks,1);
  assert.equal((await local.importMail(second.session)).inserted,1);
  assert.equal(picks,2);
});

test('a file observer belongs to one open session and an unavailable watcher leaves conditional reads usable', t => {
  const {root, state} = setup(t);
  const hints = [], watchers = [];
  t.mock.method(fs,'watch',(directory, options, callback) => {
    assert.equal(path.dirname(directory), root);
    assert.equal(options.persistent,false);
    const watcher = new (require('node:events').EventEmitter)();
    watcher.closed = false;
    watcher.close = () => { watcher.closed = true; };
    watchers.push({watcher,callback});
    return watcher;
  });
  const local = createLocalBilling({root, current:() => state.login, onStoreChange:(id, available = true) => hints.push([id,available]), today:() => '2026-12-02'});
  try {
    const {cursor} = local.snapshot();
    assert.equal(local.watchChanges('unrelated-session',true).code,'AUTH_CHANGED');
    assert.equal(local.watchChanges(cursor.session,true).ok,true);
    assert.equal(local.watchChanges(cursor.session,true).ok,true);
    assert.deepEqual(hints,[[cursor.session,true]]);
    local.watchChanges(cursor.session,false);
    assert.ok(watchers[0].watcher.closed);
    local.watchChanges(cursor.session,true);
    watchers[0].watcher.emit('error',Error('retired watcher'));
    local.watchChanges(cursor.session,true);
    assert.equal(watchers.length,2);
    watchers[1].watcher.emit('error',Error('unavailable watcher'));
    assert.deepEqual(local.checkChanges(cursor),{ok:true,unchanged:true});
    local.watchChanges(cursor.session,true);
    watchers[2].callback('rename','billing.sqlite-journal');
    state.login = {...state.login,sessionGeneration:2};
    local.accountChanged();
    assert.ok(watchers[2].watcher.closed);
    assert.equal(local.watchChanges(cursor.session,true).code,'AUTH_CHANGED');
    assert.deepEqual(hints,[[cursor.session,true],[cursor.session,true],[cursor.session,false],[cursor.session,true]]);
  } finally { local.close(); }
});

test('closing while confirmation is open invalidates the outstanding choice', async t => {
  const {state, root, local} = setup(t);
  const {promise:opened,resolve:markOpen} = Promise.withResolvers();
  const {promise:answer,resolve:approve} = Promise.withResolvers();
  state.confirm = () => {markOpen(); return answer;};
  const pending = local.importMail();
  await opened;
  local.close();
  approve(true);
  assert.deepEqual(await pending, {ok:false,code:'AUTH_CHANGED'});
  assert.equal(fs.existsSync(root), false);
});

test('saving a UTF-8 EML with a byte order mark preserves its identity across an app restart', async t => {
  const {local, state, source, root} = setup(t);
  const raw = mail({id:null});
  const marked = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), raw]);
  const oversized = Buffer.alloc(4 * 1024 * 1024 + 1, 32);
  marked.copy(oversized);
  assert.equal(parseManualCandidate(oversized), null);
  fs.writeFileSync(source, marked);
  assert.equal((await local.importMail()).inserted, 1);
  local.close();
  fs.writeFileSync(source, raw);
  const again = createLocalBilling({root, current:() => state.login, pick:() => source,
    confirm:() => true, today:() => '2026-12-02'});
  try {
    assert.equal((await again.importMail()).duplicates, 1);
    assert.equal(again.snapshot().totals[0].monthlyMinor, 12000);
    fs.writeFileSync(source, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), mail({subject:'Newsletter: sample receipt'})]));
    assert.equal((await again.importMail()).ignored, 1);
  } finally { again.close(); }
});
