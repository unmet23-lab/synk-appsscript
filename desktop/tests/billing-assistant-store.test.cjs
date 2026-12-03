'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync, execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {DatabaseSync} = require('node:sqlite');
const {openBillingStore} = require('../src/billing-assistant-store.cjs');
const {normalizeParsedEvent, storedEvent} = require('../src/billing-assistant-schema.cjs');
const {openBillingAssistant, parseBillingMail} = require('../src/billing-assistant-api.cjs');

function location(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-billing-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true, maxRetries:3}));
  return path.join(dir, 'ledger.sqlite');
}

const pan = ['4111', '1111', '1111', '1111'].join('-');
const token = 'synthetic_test_token_x123';
const account = 'private-test-account@example.invalid';
const link = 'https://example.invalid/auth?session=' + token;
const envelope = {
  id:'private-mail-' + token, mailboxId:'local-box', accountId:account, authenticated:true,
  from:'Private Test User <billing@openai.com>', subject:'Your payment receipt', receivedAt:'2026-12-02',
  text:['Your monthly subscription payment was successful.', 'Amount paid: USD 20.00',
    'Visa ending in 2222', 'Invoice number: INV-2026-123', 'Next billing date: 2027-01-02',
    'Manage account: ' + link, 'Synthetic PAN: ' + pan].join('\n')
};

function sample(id = 'one') {
  return normalizeParsedEvent({mailId:id, accountKey:account, senderDomain:'openai.com', service:'OpenAI',
    kind:'receipt', occurredOn:'2026-12-02', amountMinor:2000, currency:'USD', cycle:'monthly',
    cardLast4:'2222', invoiceId:'INV-2026-123', nextBillingDate:'2027-01-02'});
}

test('adapter to reopened snapshot projects only normalized metadata and replays once', t => {
  const file = location(t);
  const parsed = parseBillingMail(envelope);
  assert.equal(parsed.invoiceId, 'INV-2026-123');
  let api = openBillingAssistant(file);
  try {
    assert.deepEqual(api.ingest([envelope, {...envelope, authenticated:false}, envelope]), {inserted:1, duplicates:1, ignored:1});
    assert.throws(() => api.ingest('bad'), TypeError);
    const ledger = api.snapshot({asOf:'2026-12-02'});
    assert.equal(ledger.subscriptions.length, 1);
    assert.equal(ledger.totals[0].monthlyMinor, 2000);
  } finally { api.close(); }
  api = openBillingAssistant(file);
  try {
    assert.deepEqual(api.ingest([envelope]), {inserted:0, duplicates:1, ignored:0});
  } finally { api.close(); }
  const store = openBillingStore(file);
  try {
    const [event] = store.readEvents();
    assert.deepEqual(event, {...parsed, invoiceId:event.invoiceId});
    assert.match(event.invoiceId, /^invh:[0-9a-f]{64}$/);
  } finally { store.close(); }
  for (const name of fs.readdirSync(path.dirname(file))) {
    const bytes = fs.readFileSync(path.join(path.dirname(file), name));
    for (const secret of [pan, token, account, link, 'Private Test User', envelope.id, envelope.subject, parsed.invoiceId]) {
      assert.equal(bytes.includes(Buffer.from(secret)), false);
    }
  }
});

test('billing data survives a process restart on a database path over 300 characters', t => {
  const root = path.dirname(location(t));
  const file = path.join(root, 'SYNK Desktop'.padEnd(100, 'a'), 'Platform profile'.padEnd(100, 'b'),
    'BillingAssistant', 'a'.repeat(64), 'billing.sqlite');
  assert.ok(path.isAbsolute(file) && file.length > 300, 'Expected an absolute database path over 300 characters');

  const event = {...sample('deep-profile'), source:'manual'};
  const day = {asOf:'2026-12-02'};
  const api = openBillingAssistant(file);
  let snapshot;
  try {
    assert.deepEqual(api.recordConfirmedImport(event), {inserted:1, duplicates:0});
    snapshot = api.snapshot(day);
    assert.equal(snapshot.totals[0].monthlyMinor, 2000);
  } finally { api.close(); }
  assert.ok(fs.statSync(file).isFile());

  const restart = [
    "const [modulePath, file, serialized, asOf] = process.argv.slice(1);",
    "const api = require(modulePath).openBillingAssistant(file);",
    "try {",
    "  const result = api.recordConfirmedImport(JSON.parse(serialized));",
    "  process.stdout.write(JSON.stringify({result, snapshot:api.snapshot({asOf})}));",
    "} finally { api.close(); }",
  ].join('\n');
  const child = spawnSync(process.execPath, ['-e', restart, require.resolve('../src/billing-assistant-api.cjs'),
    file, JSON.stringify(event), day.asOf], {encoding:'utf8', windowsHide:true});
  assert.equal(child.status, 0, child.error?.message || child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), {result:{inserted:0, duplicates:1}, snapshot});
});

test('writes project extra properties away and reject secrets in typed fields', t => {
  const store = openBillingStore(location(t));
  try {
    const e = sample();
    store.append([{...e, raw:pan, subject:token, authLink:link, invoiceId:token}]);
    assert.doesNotMatch(JSON.stringify(store.readEvents()), /synthetic_test|authLink|subject|4111-1111/);
    for (const field of ['senderDomain','service','kind','currency','cycle','cardLast4','occurredOn','nextBillingDate','mailId','accountKey','partialRefund','amountMinor']) {
      assert.throws(() => store.append([{...sample(field), [field]:token}]), /Invalid normalized/);
    }
    assert.equal(store.readEvents().length, 1);
  } finally { store.close(); }
});

test('batch validation and an ID collision both roll back earlier inserts', t => {
  const store = openBillingStore(location(t));
  try {
    store.append([sample('prior')]);
    assert.throws(() => store.append([sample('new'), {...sample('bad'), occurredOn:'2026-02-29'}]), /Invalid normalized/);
    assert.throws(() => store.append([sample('new'), {...sample('prior'), amountMinor:900}]), /Conflicting metadata/);
    assert.deepEqual(store.readEvents().map(e => e.mailId), [sample('prior').mailId]);
  } finally { store.close(); }
});

test('a confirmed import rolls back on a lost login or busy commit and can be retried', t => {
  const file = location(t);
  const api = openBillingAssistant(file, {nonBlockingWrites:true});
  const reader = new DatabaseSync(file);
  let connection;
  const execute = DatabaseSync.prototype.exec;
  t.mock.method(DatabaseSync.prototype, 'exec', function (sql) {
    if (sql === 'BEGIN IMMEDIATE') connection = this;
    return execute.call(this, sql);
  });
  const timeout = () => connection.prepare('PRAGMA busy_timeout').get().timeout;
  const event = {...sample('confirmed-guard'), source:'manual'};
  const day = {asOf:event.occurredOn};
  const isBusy = error => error.code === 'ERR_SQLITE_ERROR' && (error.errcode & 255) === 5;
  try {
    const original = api.snapshot(day);
    const revoked = new Error('Login changed');
    const tomorrow = {asOf:'2026-12-03'};
    assert.throws(() => api.recordConfirmedImport(event, () => {
      assert.equal(api.tryReadSnapshot(tomorrow, 0).result.subscriptions.length, 1);
      assert.equal(timeout(), 0);
      throw revoked;
    }), e => e === revoked);
    assert.equal(timeout(), 5000);
    assert.deepEqual(api.snapshot(tomorrow).subscriptions, []);
    assert.throws(() => api.recordConfirmedImport(event, async () => { throw revoked; }), /must be synchronous/);
    assert.deepEqual(api.snapshot(day), original);
    reader.exec('BEGIN');
    assert.equal(reader.prepare('SELECT count(*) AS n FROM events').get().n, 0);
    // A second reader allows BEGIN IMMEDIATE and the insert but prevents COMMIT.
    let checked = false;
    assert.throws(() => api.recordConfirmedImport(event, () => { checked = true; }), isBusy);
    assert.equal(timeout(), 5000);
    assert.equal(checked, true);
    reader.exec('ROLLBACK');
    assert.equal(reader.prepare('SELECT count(*) AS n FROM events').get().n, 0);
    assert.deepEqual(api.snapshot(day), original);
    reader.exec('BEGIN EXCLUSIVE');
    assert.throws(() => openBillingAssistant(file, {busyTimeoutMs:0}), isBusy);
    reader.exec('ROLLBACK');
    assert.deepEqual(api.recordConfirmedImport(event), {inserted:1, duplicates:0});
    assert.equal(timeout(), 5000);
    assert.equal(api.snapshot(day).subscriptions.length, 1);
  } finally {
    if (reader.isTransaction) reader.exec('ROLLBACK');
    reader.close();
    api.close();
  }
});

test('warm event reads preserve ordering and caller isolation across commits and rollbacks', t => {
  const store = openBillingStore(location(t));
  const first = sample('warm-first'), second = sample('warm-second'), third = sample('warm-third');
  try {
    store.append([first]);
    const held = store.readEvents();
    held[0].amountMinor = 900;
    held.length = 0;
    const ledgerRead = store.readLedgerEvents();
    assert.throws(() => { ledgerRead.events[0].amountMinor = 900; }, TypeError);
    ledgerRead.events.pop();
    assert.throws(() => store.append([second, {...first, amountMinor:900}]), /Conflicting metadata/);
    assert.deepEqual(store.readEvents().map(event => [event.mailId, event.amountMinor]), [[first.mailId, 2000]]);

    store.append([third, second, first]);
    const ids = [first.mailId, second.mailId, third.mailId].sort();
    assert.deepEqual(store.readEvents().map(event => event.mailId), ids);
  } finally { store.close(); }
  assert.throws(() => store.readEvents());
});

test('a cached event is updated, deleted or replaced by another SQLite connection', t => {
  const file = location(t);
  const first = sample('update'), removed = sample('delete'), replaced = sample('replace');
  const store = openBillingStore(file);
  const writer = new DatabaseSync(file);
  try {
    store.append([first, removed, replaced]);
    assert.equal(store.readEvents().length, 3);

    const changed = storedEvent({...first, amountMinor:2300});
    const replacement = storedEvent({...replaced, occurredOn:'2026-12-03', amountMinor:2800});
    writer.exec('BEGIN IMMEDIATE');
    writer.prepare('UPDATE events SET metadata = ? WHERE mail_id = ?').run(JSON.stringify(changed), first.mailId);
    writer.prepare('DELETE FROM events WHERE mail_id = ?').run(removed.mailId);
    writer.prepare('INSERT OR REPLACE INTO events(mail_id, metadata) VALUES (?, ?)')
      .run(replacement.mailId, JSON.stringify(replacement, null, 2));
    assert.equal(store.readEvents().length, 3);
    writer.exec('COMMIT');

    const expected = [changed, replacement].sort((a, b) => a.mailId.localeCompare(b.mailId));
    const events = store.readEvents();
    assert.deepEqual(events, expected);
    events[0].amountMinor = 1;
    assert.deepEqual(store.readEvents(), expected);

    writer.exec('BEGIN IMMEDIATE');
    writer.prepare('DELETE FROM events WHERE mail_id = ?').run(first.mailId);
    writer.exec('ROLLBACK');
    assert.deepEqual(store.readEvents(), expected);
  } finally {
    writer.close();
    store.close();
  }
});

test('a known JSON row cannot authenticate a different primary key after a cache refresh', t => {
  const file = location(t);
  const first = storedEvent(sample('known-row')), second = storedEvent(sample('other-row'));
  const store = openBillingStore(file);
  const writer = new DatabaseSync(file);
  try {
    store.append([first, second]);
    assert.equal(store.readEvents().length, 2);
    // Both strings have already passed validation, but each belongs to its own ID.
    const replace = writer.prepare('UPDATE events SET metadata = ? WHERE mail_id = ?');
    replace.run(JSON.stringify(first), second.mailId);
    assert.throws(() => store.readEvents(), /Damaged billing mail ID/);
    replace.run(JSON.stringify(second), second.mailId);
    const expected = [first, second].sort((a, b) => a.mailId.localeCompare(b.mailId));
    assert.deepEqual(store.readEvents(), expected);
  } finally {
    writer.close();
    store.close();
  }
});

test('SQLite without array rows reads named columns on cold scans and external updates', t => {
  const prepare = DatabaseSync.prototype.prepare;
  t.mock.method(DatabaseSync.prototype, 'prepare', function (...args) {
    const statement = prepare.apply(this, args);
    Object.defineProperty(statement, 'setReturnArrays', {value:undefined});
    return statement;
  });
  const file = location(t);
  const store = openBillingStore(file);
  const writer = new DatabaseSync(file);
  try {
    const original = storedEvent(sample('named-columns'));
    store.append([original]);
    assert.deepEqual(store.readEvents(), [original]);
    const update = writer.prepare('UPDATE events SET metadata = ? WHERE mail_id = ?');
    const changed = {...original, amountMinor:2300};
    update.run(JSON.stringify(changed), original.mailId);
    assert.deepEqual(store.readEvents(), [changed]);
    update.run(JSON.stringify({...changed, mailId:sample('wrong-column-key').mailId}), original.mailId);
    assert.throws(() => store.readEvents(), /Damaged billing mail ID/);
  } finally {
    writer.close();
    store.close();
  }
});

test('SQLite without the transaction getter rolls back an interrupted batch and a revoked import', t => {
  const file = location(t), first = {...sample('old-driver'), source:'manual'};
  const script = `
    const assert = require('node:assert/strict'), sqlite = require('node:sqlite');
    const Native = sqlite.DatabaseSync;
    sqlite.DatabaseSync = class {
      constructor(file) { this.db = new Native(file); }
      exec(sql) { return this.db.exec(sql); }
      prepare(sql) { return this.db.prepare(sql); }
      close() { this.db.close(); }
    };
    const [src, file, raw] = process.argv.slice(1);
    const event = JSON.parse(raw), opts = {asOf:event.occurredOn};
    const store = require(src + '/billing-assistant-store.cjs').openBillingStore(file);
    const api = require(src + '/billing-assistant-api.cjs').openBillingAssistant(file);
    try {
      const lock = new Native(file);
      try {
        lock.exec('BEGIN EXCLUSIVE');
        assert.deepEqual(store.append([]), {inserted:0, duplicates:0});
      } finally { lock.close(); }
      assert.throws(() => store.append([event, {...event, currency:'bad'}]));
      assert.deepEqual(store.readEvents(), []);
      assert.throws(() => api.recordConfirmedImport(event, () => {
        assert.equal(api.snapshot(opts).subscriptions.length, 1);
        throw Error('revoked');
      }), /revoked/);
      assert.deepEqual(api.snapshot(opts).subscriptions, []);
      assert.equal(api.recordConfirmedImport(event).inserted, 1);
      assert.equal(store.readEvents().length, 1);
    } finally { api.close(); store.close(); }
  `;
  const result = spawnSync(process.execPath, ['-e', script, path.resolve(__dirname,'../src'), file, JSON.stringify(first)],
    {windowsHide:true, encoding:'utf8'});
  assert.equal(result.status, 0, result.error?.message || result.stderr);
});

test('a ledger above the cache limit still persists and validates every event', t => {
  const probe = new DatabaseSync(':memory:');
  const statements = Object.getPrototypeOf(probe.prepare('SELECT 1'));
  probe.close();
  const all = statements.all;
  let scans = 0;
  t.mock.method(statements, 'all', function(...args) {
    if (this.sourceSQL.startsWith('SELECT mail_id, metadata FROM events')) scans++;
    return all.apply(this, args);
  });

  const store = openBillingStore(location(t));
  try {
    store.append(Array.from({length:10_000}, (_, n) => sample('limit-' + n)));
    assert.equal(store.readEvents().length, 10_000);
    assert.equal(store.readEvents().length, 10_000);
    assert.equal(scans, 1);

    assert.deepEqual(store.append([sample('above-limit')]), {inserted:1, duplicates:0});
    assert.equal(store.readEvents().length, 10_001);
    assert.equal(store.readEvents().length, 10_001);
    assert.equal(scans, 3);
    assert.deepEqual(store.append([sample('above-limit')]), {inserted:0, duplicates:1});
  } finally { store.close(); }
});

test('interrupted writer leaves only the previous commit and the batch can be retried', t => {
  const file = location(t);
  const store = openBillingStore(file);
  store.append([sample('prior')]);
  store.close();
  const args = [require.resolve('../src/billing-assistant-store.cjs'), file, JSON.stringify(sample('again'))];
  const script = "const [mod,file,json]=process.argv.slice(1); const store=require(mod).openBillingStore(file); const batch=[JSON.parse(json),null]; Object.defineProperty(batch,1,{get(){process.exit(37)}}); store.append(batch);";
  const child = spawnSync(process.execPath, ['-e', script, ...args], {windowsHide:true});
  assert.equal(child.status, 37, child.stderr?.toString());
  const recovered = openBillingStore(file);
  try {
    assert.equal(recovered.readEvents().length, 1);
    assert.equal(recovered.append([sample('again')]).inserted, 1);
  } finally { recovered.close(); }
});

test('concurrent independent processes preserve distinct rows and deduplicate shared mail', async t => {
  const file = location(t);
  const script = "const [mod,file,json]=process.argv.slice(1); const s=require(mod).openBillingStore(file); s.append(JSON.parse(json)); s.close();";
  const modulePath = require.resolve('../src/billing-assistant-store.cjs');
  await Promise.all(Array.from({length:4}, (_, n) => promisify(execFile)(process.execPath,
    ['-e', script, modulePath, file, JSON.stringify([sample('same'), sample('worker-' + n)])], {windowsHide:true})));
  const store = openBillingStore(file);
  try { assert.equal(store.readEvents().length, 5); } finally { store.close(); }
});

test('opening, reading and ignoring mail can proceed during another uncommitted write', t => {
  const file = location(t);
  const api = openBillingAssistant(file);
  const writer = new DatabaseSync(file);
  let reader;
  try {
    api.ingest([envelope]);
    const day = {asOf:'2026-12-03'};
    const cancelled = storedEvent(parseBillingMail({...envelope, id:'cancel', receivedAt:day.asOf,
      subject:'Subscription cancellation confirmed', text:'Your subscription has been canceled.'}));
    writer.exec('BEGIN IMMEDIATE');
    writer.prepare('INSERT INTO events(mail_id, metadata) VALUES (?, ?)').run(cancelled.mailId, JSON.stringify(cancelled));
    reader = openBillingAssistant(file);
    assert.equal(reader.snapshot(day).subscriptions[0].status, 'active');
    assert.deepEqual(api.ingest([]), {inserted:0, duplicates:0, ignored:0});
    const ad = {...envelope, id:'promo', from:'offers@kt.com', subject:'(광고) 할인 혜택', text:'이번 달 할인 행사'};
    assert.deepEqual(reader.ingest([ad]), {inserted:0, duplicates:0, ignored:1});
    writer.exec('COMMIT');
    assert.equal(reader.snapshot(day).subscriptions[0].status, 'ended');
  } finally {
    reader?.close();
    writer.close();
    api.close();
  }
  assert.throws(() => api.ingest([]));
});

test('foreign and future SQLite files are rejected without replacing user data', t => {
  const file = location(t);
  let db = new DatabaseSync(file);
  db.exec('CREATE TABLE owned(value TEXT); INSERT INTO owned VALUES (\'preserve\')');
  db.close();
  assert.throws(() => openBillingStore(file), /Unrecognized/);
  db = new DatabaseSync(file);
  assert.equal(db.prepare('SELECT value FROM owned').get().value, 'preserve');
  db.close();
  const future = file + '.future';
  openBillingStore(future).close();
  db = new DatabaseSync(future);
  db.exec('PRAGMA user_version = 99');
  db.close();
  assert.throws(() => openBillingStore(future), /Unrecognized/);
});

test('stored JSON is revalidated when reopened', t => {
  const file = location(t);
  let store = openBillingStore(file);
  store.append([sample()]);
  store.close();
  const db = new DatabaseSync(file);
  db.prepare('UPDATE events SET metadata = ?').run('{}');
  db.close();
  store = openBillingStore(file);
  try { assert.throws(() => store.readEvents(), /Damaged billing/); } finally { store.close(); }
});

test('store product lines and mailbox scopes reach disk only as digests', t => {
  const file = location(t);
  const product = 'Private Product Line ' + token;
  const mail = {id:'play-' + token, accountId:account, authenticated:true, receivedAt:'2026-12-02T09:00:00Z',
    from:'Google Play <googleplay-noreply@google.com>', subject:'Your Google Play order receipt',
    text:['Item: ' + product, 'Monthly subscription', 'Total: 6,500원', 'Order number: GPA.1111-2222-3333-44444'].join('\n')};
  const parsed = parseBillingMail(mail);
  assert.match(parsed.itemKey, /^[a-f0-9]{64}$/);
  assert.equal(parsed.scopeKey, parsed.accountKey);
  const api = openBillingAssistant(file);
  try {
    assert.equal(api.ingest([mail]).inserted, 1);
    assert.equal(api.snapshot({asOf:'2026-12-02'}).subscriptions[0].itemKey, parsed.itemKey);
  } finally { api.close(); }
  for (const name of fs.readdirSync(path.dirname(file))) {
    const bytes = fs.readFileSync(path.join(path.dirname(file), name));
    for (const secret of [product, product.toLowerCase(), account, token]) assert.equal(bytes.includes(Buffer.from(secret)), false);
  }
  const store = openBillingStore(location(t));
  try {
    for (const field of ['itemKey', 'scopeKey']) {
      assert.throws(() => store.append([{...sample(field), [field]:product}]), /Invalid normalized/);
    }
  } finally { store.close(); }
});

test('rows stored before product and scope digests read as unknown and replay without conflict', t => {
  const file = location(t);
  let store = openBillingStore(file);
  store.append([sample()]);
  store.close();
  const db = new DatabaseSync(file);
  const row = db.prepare('SELECT metadata FROM events').get();
  const legacy = JSON.parse(row.metadata);
  delete legacy.itemKey;
  delete legacy.scopeKey;
  db.prepare('UPDATE events SET metadata = ?').run(JSON.stringify(legacy));
  db.close();
  store = openBillingStore(file);
  try {
    const [event] = store.readEvents();
    assert.equal(event.itemKey, null);
    assert.equal(event.scopeKey, null);
    assert.deepEqual(store.append([sample()]), {inserted:0, duplicates:1});
    assert.throws(() => store.append([{...sample(), amountMinor:900}]), /Conflicting metadata/);
  } finally { store.close(); }
});

test('provider IDs are namespaced per mailbox without retaining source IDs', () => {
  const events = ['box-a','box-b','box-a'].map(mailboxId => parseBillingMail({...envelope, mailboxId}));
  assert.notEqual(events[0].mailId, events[1].mailId);
  assert.deepEqual(events[0], events[2]);
  assert.match(events[0].mailId, /^[a-f0-9]{64}$/);
});

