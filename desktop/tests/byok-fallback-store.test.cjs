'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {Worker} = require('node:worker_threads');
const {DatabaseSync} = require('node:sqlite');
const {createFallbackStores} = require('../src/byok-fallback-store.cjs');
const {createBudgetLedger} = require('../src/byok-fallback-ledger.cjs');

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  return {db, stores: createFallbackStores(db)};
}
const write = state => () => ({state, result: 'stored'});
const read = state => ({state, result: state});
const quote = id => ({
  memberId: 'test-member', requestId: id, limits: {dailyMicros: 100, monthlyMicros: 100},
  rates: {inputMicrosPerMillion: 1_000_000, outputMicrosPerMillion: 2_000_000},
  maxTokens: {inputTokens: 60, outputTokens: 20},
});
const instant = () => Date.parse('2026-12-02T15:00:00Z');

test('first transaction receives null and only its committed return value escapes', t => {
  const {stores} = fixture(t);
  const result = stores.control.transact('one', first => {
    assert.equal(first, null);
    return {state: {enabled: false}, result: 42};
  });
  assert.equal(result, 42);
  assert.deepEqual(stores.control.transact('one', read), {enabled: false});
});

test('mutation observed after commit or by a later consumer cannot alter the stored record', t => {
  const {stores} = fixture(t);
  const source = {ticks: [0]};
  stores.control.transact('one', write(source));
  source.ticks.push(99);
  stores.control.transact('one', read).ticks.push(98);
  assert.deepEqual(stores.control.transact('one', read), {ticks: [0]});
});

test('throwing after changing the callback snapshot restores the previous record and unlocks the connection', t => {
  const {stores} = fixture(t);
  stores.budget.transact('member', write({spent: 12}));
  assert.throws(() => stores.budget.transact('member', state => {
    state.spent = 0;
    throw new Error('simulated aborted operation');
  }), /simulated aborted operation/);
  assert.deepEqual(stores.budget.transact('member', read), {spent: 12});
  assert.equal(stores.budget.transact('member', write({spent: 13})), 'stored');
});

test('a failed SQLite write cannot return a successful reservation or damage the previous balance', t => {
  const {db, stores} = fixture(t);
  stores.budget.transact('member', write({spent: 17}));
  db.exec(`CREATE TEMP TRIGGER reject_fake_write BEFORE UPDATE ON solio_byok_v1
    BEGIN SELECT RAISE(ABORT, 'simulated disk error'); END`);
  assert.throws(() => stores.budget.transact('member', write({spent: 0})), /simulated disk error/);
  db.exec('DROP TRIGGER reject_fake_write');
  assert.deepEqual(stores.budget.transact('member', read), {spent: 17});
});

test('a corrupted row is not replaced with an empty ledger', async t => {
  const {db, stores} = fixture(t);
  db.prepare('INSERT INTO solio_byok_v1(bucket, slot, value) VALUES(?, ?, ?)').run('budget', 'test-member', '{');
  const ledger = createBudgetLedger({store: stores.budget, now: instant});
  await assert.rejects(ledger.reserve(quote('x')), /budget_store_unavailable/);
  assert.equal(db.prepare('SELECT value FROM solio_byok_v1 WHERE bucket=? AND slot=?')
    .get('budget', 'test-member').value, '{');
  assert.equal(stores.control.transact('test-member', write({enabled: false})), 'stored');
});

test('budget, control, and ciphertext use separate namespaces even for the same literal slot', t => {
  const {stores} = fixture(t);
  const slot = "member's/test-slot";
  stores.budget.transact(slot, write({spent: 27}));
  stores.control.transact(slot, write({circuit: 'open'}));
  const ciphertext = Buffer.from([200, 0, 17, 19]);
  stores.ciphertext.set(slot, ciphertext);
  assert.deepEqual(stores.ciphertext.get(slot), ciphertext);
  stores.ciphertext.delete(slot);
  assert.ok(stores.ciphertext.get(slot) == null);
  assert.deepEqual(stores.budget.transact(slot, read), {spent: 27});
  assert.deepEqual(stores.control.transact(slot, read), {circuit: 'open'});
});

test('ciphertext replacement is binary-safe and isolated from local buffer mutation', t => {
  const {stores} = fixture(t);
  const source = Buffer.from([255, 254, 0]);
  stores.ciphertext.set('a', source);
  source.fill(1);
  stores.ciphertext.get('a').fill(2);
  assert.deepEqual(stores.ciphertext.get('a'), Buffer.from([255, 254, 0]));
  stores.ciphertext.set('a', Buffer.from([0, 10]));
  assert.deepEqual(stores.ciphertext.get('a'), Buffer.from([0, 10]));
});

test('ciphertext store refuses plaintext string writes without changing an existing slot', t => {
  const {stores} = fixture(t);
  stores.ciphertext.set('a', Buffer.from([1]));
  assert.throws(() => stores.ciphertext.set('a', 'synthetic value'), /invalid_ciphertext/);
  assert.deepEqual(stores.ciphertext.get('a'), Buffer.from([1]));
});

test('member ID is a bound value; punctuation and Unicode cannot collide with another member', t => {
  const {stores} = fixture(t);
  for (const slot of ["member'o", 'member/o', '회원-1']) stores.budget.transact(slot, write({slot}));
  for (const slot of ["member'o", 'member/o', '회원-1']) assert.deepEqual(stores.budget.transact(slot, read), {slot});
});

test('rebuilding both store adapter and ledger preserves active holds, settlements and idempotency', async t => {
  const {db, stores} = fixture(t);
  const first = createBudgetLedger({store: stores.budget, timeZone: 'Asia/Seoul', now: instant});
  assert.equal((await first.reserve(quote('first'))).reservedMicros, 100);
  const second = createBudgetLedger({store: createFallbackStores(db).budget, timeZone: 'Asia/Seoul', now: instant});
  assert.deepEqual(await second.reserve(quote('second')), {ok: false, reason: 'daily_budget'});
  const ticket = {memberId: 'test-member', requestId: 'first'};
  assert.equal((await second.commit({...ticket, usage: {inputTokens: 5, outputTokens: 10}})).chargedMicros, 25);
  assert.deepEqual((await first.snapshot(ticket)).daily, {spentMicros: 25, reservedMicros: 0});
  assert.deepEqual(await first.reserve(quote('first')), {ok: false, reason: 'duplicate_request'});
});

test('independent SQLite-backed ledger objects cannot reserve the same budget concurrently', async t => {
  const {db} = fixture(t);
  const work = Array.from({length: 20}, (_, i) => {
    const ledger = createBudgetLedger({store: createFallbackStores(db).budget, now: instant});
    return ledger.reserve(quote('simultaneous-' + i));
  });
  const results = await Promise.all(work);
  assert.equal(results.filter(r => r.ok).length, 1);
  assert.equal(results.filter(r => r.reason === 'daily_budget').length, 19);
});

test('a competing database connection cannot read or overwrite an uncommitted reservation', async t => {
  const memory = 'file::memory:?cache=shared';
  const firstDb = new DatabaseSync(memory);
  const secondDb = new DatabaseSync(memory);
  t.after(() => { secondDb.close(); firstDb.close(); });
  assert.equal(firstDb.prepare('PRAGMA database_list').get().file, '');
  const first = createFallbackStores(firstDb);
  const second = createFallbackStores(secondDb);
  let callbacks = 0;
  first.budget.transact('test-member', () => {
    assert.throws(() => second.budget.transact('test-member', state => {
      callbacks++;
      return {state, result: 'should never be admitted'};
    }), /locked|busy/i);
    return {state: {held: 100}, result: true};
  });
  assert.equal(callbacks, 0);
  assert.deepEqual(second.budget.transact('test-member', read), {held: 100});
});

test('기존 행의 JSON null을 첫 실행으로 해석해 비용이나 회로를 초기화할 수 없다', t => {
  const {db, stores} = fixture(t);
  for (const bucket of ['budget', 'control']) {
    db.prepare('INSERT INTO solio_byok_v1(bucket, slot, value) VALUES(?, ?, ?)').run(bucket, 'bad-row', 'null');
    let entered = false;
    assert.throws(() => stores[bucket].transact('bad-row', () => {
      entered = true;
      return {state: {}, result: true};
    }), /invalid_stored_state/);
    assert.equal(entered, false);
    assert.equal(db.prepare('SELECT value FROM solio_byok_v1 WHERE bucket=? AND slot=?').get(bucket, 'bad-row').value, 'null');
  }
});

test('연결은 잠금을 3초까지 기다리고, 호스트가 더 길게 정한 대기는 줄이지 않는다', t => {
  const {db} = fixture(t);
  assert.equal(db.prepare('PRAGMA busy_timeout').get().timeout, 3000);
  const patient = new DatabaseSync(':memory:');
  t.after(() => patient.close());
  patient.exec('PRAGMA busy_timeout = 10000');
  createFallbackStores(patient);
  assert.equal(patient.prepare('PRAGMA busy_timeout').get().timeout, 10000);
});

test('다른 연결이 잠깐 쓰기 잠금을 쥐어도 정산은 실패하지 않고 기다렸다 저장한다', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'byok-busy-'));
  const file = path.join(dir, 'ledger.db');
  const db = new DatabaseSync(file);
  t.after(() => { db.close(); fs.rmSync(dir, {recursive: true, force: true}); });
  const stores = createFallbackStores(db);
  stores.budget.transact('test-member', write({held: 1}));
  // The worker holds BEGIN IMMEDIATE on its own connection for 300 ms, then commits.
  const signal = new Int32Array(new SharedArrayBuffer(4));
  const worker = new Worker(`
    const {workerData: {file, signal}} = require('node:worker_threads');
    const {DatabaseSync} = require('node:sqlite');
    const other = new DatabaseSync(file);
    other.exec('BEGIN IMMEDIATE');
    Atomics.store(signal, 0, 1);
    Atomics.notify(signal, 0);
    Atomics.wait(signal, 0, 1, 300);
    other.exec('COMMIT');
    other.close();
  `, {eval: true, workerData: {file, signal}});
  const exited = new Promise((resolve, reject) => { worker.once('exit', resolve); worker.once('error', reject); });
  assert.equal(Atomics.wait(signal, 0, 0, 5000) !== 'timed-out', true);
  const started = Date.now();
  assert.equal(stores.budget.transact('test-member', state => ({state: {held: state.held + 1}, result: 'committed'})), 'committed');
  assert.ok(Date.now() - started >= 200, 'the transaction waited for the other connection');
  assert.deepEqual(stores.budget.transact('test-member', read), {held: 2});
  await exited;
});
