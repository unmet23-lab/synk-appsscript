'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {createBudgetLedger} = require('../src/byok-fallback-ledger.cjs');
const {createFallbackStores} = require('../src/byok-fallback-store.cjs');
const {DatabaseSync} = require('node:sqlite');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {randomUUID} = require('node:crypto');

// A fake transactional disk. Independent ledger instances share the same lock.
function fakeStore() {
  const states = new Map();
  const tails = new Map();
  return {
    states,
    transact(id, mutate) {
      const previous = tails.get(id) ?? Promise.resolve();
      const next = previous.then(() => {
        const saved = states.has(id) ? structuredClone(states.get(id)) : null;
        const {state, result} = mutate(saved);
        states.set(id, structuredClone(state));
        return result;
      });
      tails.set(id, next.catch(() => {}));
      return next;
    },
  };
}

const rates = {inputMicrosPerMillion: 1_000_000, outputMicrosPerMillion: 2_000_000};
const tokens = (inputTokens, outputTokens = 0) => ({inputTokens, outputTokens});
const limits = (dailyMicros = 100, monthlyMicros = 500) => ({dailyMicros, monthlyMicros});
const memberId = 'member-A';
const ref = (requestId, owner = memberId) => ({memberId: owner, requestId});
const quote = (requestId, inputTokens = 10, extra = {}) =>
  ({...ref(requestId), maxTokens: tokens(inputTokens), rates, limits: limits(), ...extra});

function setup(timeZone = 'UTC', at = '2026-01-01T00:00:00Z') {
  const store = fakeStore();
  let tick = Date.parse(at);
  const open = () => createBudgetLedger({store, timeZone, now: () => tick});
  const ledger = open();
  return {store, ledger, open, at: iso => { tick = Date.parse(iso); }, snapshot: () => ledger.snapshot({memberId})};
}

test('a quote sums different input/output rates, booking its maximum in both periods', async () => {
  const {ledger, snapshot} = setup();
  assert.equal((await ledger.reserve(quote('x', 0, {maxTokens: tokens(3, 4)}))).reservedMicros, 11);
  assert.deepEqual(await snapshot(), {day: '2026-01-01', month: '2026-01',
    daily: {spentMicros: 0, reservedMicros: 11}, monthly: {spentMicros: 0, reservedMicros: 11}});
});

test('sub-micro input and output estimates round up only after addition', async () => {
  const {ledger} = setup();
  const result = await ledger.reserve(quote('tiny', 0, {
    rates: {inputMicrosPerMillion: 333333, outputMicrosPerMillion: 333333}, maxTokens: tokens(1, 2)}));
  assert.equal(result.reservedMicros, 1);
});

test('multiplication and 80% threshold remain exact close to the safe-integer boundary', async () => {
  const {ledger} = setup();
  const limit = Number.MAX_SAFE_INTEGER;
  const result = await ledger.reserve(quote('big', 1_000_000, {
    rates: {inputMicrosPerMillion: limit, outputMicrosPerMillion: 1}, limits: limits(limit, limit)}));
  assert.deepEqual(result, {ok: true, budgetDay: '2026-01-01', reservedMicros: limit, warnings: ['day', 'month']});
  assert.equal((await ledger.reserve(quote('next', 1, {limits: limits(limit, limit)}))).ok, false);
});

test('actual usage consumes the reserved price and returns unused headroom', async () => {
  const {ledger, snapshot} = setup();
  await ledger.reserve(quote('x', 0, {maxTokens: tokens(30, 20)}));
  const settled = await ledger.commit({...ref('x'), usage: tokens(10, 7)});
  assert.deepEqual(settled, {ok: true, chargedMicros: 24, estimatedAtCeiling: false});
  assert.deepEqual((await snapshot()).monthly, {spentMicros: 24, reservedMicros: 0});
  assert.equal((await ledger.reserve(quote('y', 76))).ok, true);
});

test('a verified zero-token provider result returns all headroom', async () => {
  const {ledger, snapshot} = setup();
  await ledger.reserve(quote('x', 100));
  assert.equal((await ledger.commit({...ref('x'), usage: tokens(0)})).chargedMicros, 0);
  assert.deepEqual((await snapshot()).daily, {spentMicros: 0, reservedMicros: 0});
});

test('release for a known unbilled operation clears both holds', async () => {
  const {ledger, snapshot} = setup();
  await ledger.reserve(quote('x', 100));
  await ledger.release(ref('x'));
  assert.deepEqual((await snapshot()).daily, {spentMicros: 0, reservedMicros: 0});
  assert.deepEqual((await snapshot()).monthly, {spentMicros: 0, reservedMicros: 0});
  assert.equal((await ledger.reserve(quote('again', 100))).ok, true);
});

test('replaying reserve before or after settlement never authorizes a second provider call', async () => {
  const {ledger} = setup();
  await ledger.reserve(quote('x'));
  assert.deepEqual(await ledger.reserve(quote('x')), {ok: false, reason: 'duplicate_request'});
  await ledger.commit(ref('x'));
  assert.deepEqual(await ledger.reserve(quote('x')), {ok: false, reason: 'duplicate_request'});
});

test('concurrent identical request IDs obtain exactly one reservation', async () => {
  const {ledger, snapshot} = setup();
  const results = await Promise.all(Array.from({length: 10}, () => ledger.reserve(quote('x'))));
  assert.equal(results.filter(x => x.ok).length, 1);
  assert.equal((await snapshot()).daily.reservedMicros, 10);
});

test('partial usage commit is idempotent, including after reopening the ledger', async () => {
  const {ledger, open} = setup();
  await ledger.reserve(quote('x', 70));
  const result = await ledger.commit({...ref('x'), usage: tokens(20)});
  assert.deepEqual(await open().commit({...ref('x'), usage: tokens(65)}), result);
  assert.equal((await open().snapshot({memberId})).monthly.spentMicros, 20);
});

test('release is idempotent and a later commit cannot charge the released reservation', async () => {
  const {ledger, snapshot} = setup();
  await ledger.reserve(quote('x'));
  const first = await ledger.release(ref('x'));
  assert.deepEqual(await ledger.release(ref('x')), first);
  assert.deepEqual(await ledger.commit(ref('x')), {ok: false, reason: 'already_settled'});
  assert.equal((await snapshot()).daily.spentMicros, 0);
});

test('a release cannot erase a completed charge', async () => {
  const {ledger, snapshot} = setup();
  await ledger.reserve(quote('x'));
  await ledger.commit(ref('x'));
  assert.deepEqual(await ledger.release(ref('x')), {ok: false, reason: 'already_settled'});
  assert.equal((await snapshot()).daily.spentMicros, 10);
});

test('unknown request IDs and requests belonging to another member cannot be settled', async () => {
  const {ledger, snapshot} = setup();
  await ledger.reserve(quote('x'));
  assert.deepEqual(await ledger.commit(ref('x', 'other')), {ok: false, reason: 'unknown_request'});
  assert.deepEqual(await ledger.release(ref('missing')), {ok: false, reason: 'unknown_request'});
  assert.equal((await snapshot()).daily.reservedMicros, 10);
});

test('different members may reuse a request ID and cannot spend each other’s allowance', async () => {
  const {ledger, snapshot} = setup();
  const results = await Promise.all([ledger.reserve(quote('same', 100)),
    ledger.reserve(quote('same', 100, {memberId: 'member-B'}))]);
  assert.ok(results.every(result => result.ok));
  await ledger.release(ref('same', 'member-B'));
  assert.equal((await snapshot()).daily.reservedMicros, 100);
});

test('a zero daily cap blocks the very first request', async () => {
  const {ledger} = setup();
  assert.deepEqual(await ledger.reserve(quote('x', 1, {limits: limits(0, 100)})), {ok: false, reason: 'daily_budget'});
});

test('a zero monthly cap blocks even when daily capacity remains', async () => {
  const {ledger} = setup();
  assert.deepEqual(await ledger.reserve(quote('x', 1, {limits: limits(100, 0)})), {ok: false, reason: 'monthly_budget'});
});

test('below 80%, at 80%, and at 100% use exact hard bounds', async () => {
  const {ledger} = setup();
  assert.deepEqual((await ledger.reserve(quote('a', 79))).warnings, []);
  assert.deepEqual((await ledger.reserve(quote('b', 1))).warnings, ['day']);
  assert.deepEqual((await ledger.reserve(quote('c', 20))).warnings, []);
  assert.deepEqual(await ledger.reserve(quote('d', 1)), {ok: false, reason: 'daily_budget'});
});

test('daily and monthly 80% warnings are independent and do not repeat after release', async () => {
  const {ledger} = setup();
  const cfg = {limits: limits(90, 100)};
  assert.deepEqual((await ledger.reserve(quote('a', 72, cfg))).warnings, ['day']);
  assert.deepEqual((await ledger.reserve(quote('b', 8, cfg))).warnings, ['month']);
  await ledger.release(ref('a'));
  assert.deepEqual((await ledger.reserve(quote('c', 72, cfg))).warnings, []);
});

test('daily warning eligibility resets at midnight while the monthly warning stays latched', async () => {
  const {ledger, at} = setup();
  const cfg = {limits: limits(100, 100)};
  assert.deepEqual((await ledger.reserve(quote('a', 80, cfg))).warnings, ['day', 'month']);
  await ledger.release(ref('a'));
  at('2026-01-02T00:00:00Z');
  assert.deepEqual((await ledger.reserve(quote('b', 80, cfg))).warnings, ['day']);
});

test('individual providers compete for one cap across multiple ledger instances and concurrent calls', async () => {
  const {open, snapshot} = setup();
  const clients = ['claude', 'openai', 'gemini'].map(provider => ({provider, ledger: open()}));
  const flight = Array.from({length: 151}, (_, i) => {
    const client = clients[i % 3];
    return client.ledger.reserve(quote(client.provider + i, 3));
  });
  const results = await Promise.all(flight);
  assert.equal(results.filter(r => r.ok).length, 33);
  assert.equal(results.filter(r => r.reason === 'daily_budget').length, 118);
  assert.equal((await snapshot()).daily.reservedMicros, 99);
});

test('racing release and commit produces one final outcome', async () => {
  const {ledger, snapshot} = setup();
  await ledger.reserve(quote('race', 10));
  const results = await Promise.all([ledger.commit(ref('race')), ledger.release(ref('race'))]);
  assert.deepEqual(results.map(r => r.ok), [true, false]);
  assert.deepEqual((await snapshot()).daily, {spentMicros: 10, reservedMicros: 0});
});

test('a hold survives a process restart and remains unavailable until reconciled', async () => {
  const {ledger, open} = setup();
  await ledger.reserve(quote('lost-response', 100));
  assert.deepEqual(await open().reserve(quote('retry', 1)), {ok: false, reason: 'daily_budget'});
  assert.equal((await open().commit(ref('lost-response'))).chargedMicros, 100);
});

test('a month flips at local midnight, including when the UTC date still belongs to the old month', async () => {
  const {ledger, at, snapshot} = setup('Asia/Seoul', '2026-01-31T14:59:59.999Z');
  const cfg = {limits: limits(100, 100)};
  await ledger.reserve(quote('jan', 100, cfg));
  at('2026-01-31T15:00:00Z');
  assert.deepEqual(await snapshot(), {day: '2026-02-01', month: '2026-02',
    daily: {spentMicros: 0, reservedMicros: 0}, monthly: {spentMicros: 0, reservedMicros: 0}});
  assert.deepEqual((await ledger.reserve(quote('feb', 80, cfg))).warnings, ['day', 'month']);
  await ledger.commit(ref('jan'));
  assert.deepEqual((await snapshot()).monthly, {reservedMicros: 80, spentMicros: 0});
});

test('a late settlement after midnight consumes the original month and leaves the new daily budget free', async () => {
  const {ledger, at, snapshot} = setup('UTC', '2026-04-20T23:59:00Z');
  await ledger.reserve(quote('old', 100));
  at('2026-04-21T00:01:00Z');
  await ledger.commit({...ref('old'), usage: tokens(40)});
  assert.deepEqual((await snapshot()).daily, {reservedMicros: 0, spentMicros: 0});
  assert.deepEqual((await snapshot()).monthly, {reservedMicros: 0, spentMicros: 40});
});

test('cross-day spending can hit the monthly circuit before the daily one', async () => {
  const {ledger, at} = setup('UTC', '2026-03-01T23:59:00Z');
  const cfg = {limits: limits(100, 110)};
  await ledger.reserve(quote('first', 100, cfg));
  await ledger.commit(ref('first'));
  at('2026-03-02T00:00:00Z');
  assert.equal((await ledger.reserve(quote('second', 10, cfg))).ok, true);
  assert.deepEqual(await ledger.reserve(quote('third', 1, cfg)), {ok: false, reason: 'monthly_budget'});
});

test('the repeated hour of the DST transition does not grant another daily allowance', async () => {
  const {ledger, at, snapshot} = setup('America/New_York', '2026-11-01T05:30:00Z');
  await ledger.reserve(quote('first', 100));
  at('2026-11-01T06:30:00Z');
  assert.equal((await snapshot()).day, '2026-11-01');
  assert.deepEqual(await ledger.reserve(quote('second', 1)), {ok: false, reason: 'daily_budget'});
});

test('changing the time zone on an established ledger fails closed', async () => {
  const {ledger, store} = setup();
  await ledger.reserve(quote('first'));
  const other = createBudgetLedger({store, timeZone: 'Asia/Seoul'});
  await assert.rejects(other.reserve(quote('next')), /^Error: budget_timezone_mismatch$/);
});

test('price, bounds, and budget are frozen before waiting for the transaction', async () => {
  const {ledger} = setup();
  const q = quote('mutable', 10, {rates: {...rates}});
  const pending = ledger.reserve(q);
  q.rates.inputMicrosPerMillion = 1;
  q.maxTokens.inputTokens = 9_000_000;
  q.limits.dailyMicros = 0;
  assert.equal((await pending).reservedMicros, 10);
  assert.equal((await ledger.commit({...ref('mutable'), usage: tokens(4)})).chargedMicros, 4);
});

for (const [label, usage] of [
  ['missing meter report', undefined], ['negative meter report', tokens(-1, 0)],
  ['fractional meter report', tokens(0.1, 0)], ['coerced numeric text', tokens('2', 0)],
]) {
  test(label + ' settles conservatively at the entire booked amount', async () => {
    const {ledger, snapshot} = setup();
    await ledger.reserve(quote('x', 10));
    assert.deepEqual(await ledger.commit({...ref('x'), usage}), {ok: true, chargedMicros: 10, estimatedAtCeiling: true});
    assert.equal((await snapshot()).daily.reservedMicros, 0);
  });
}

test('a meter report above its bound records the full actual cost, overrun included', async () => {
  const {ledger, snapshot, open} = setup();
  // A 10-micro hold; the adapter then reports 30 input tokens (30 micros).
  await ledger.reserve(quote('over', 10));
  const overrun = {ok: true, chargedMicros: 30, estimatedAtCeiling: false, meterOverrun: true};
  assert.deepEqual(await ledger.commit({...ref('over'), usage: tokens(30, 0)}), overrun);
  assert.deepEqual((await snapshot()).daily, {spentMicros: 30, reservedMicros: 0});
  assert.deepEqual((await snapshot()).monthly, {spentMicros: 30, reservedMicros: 0});
  // A reopened ledger replays the same charge and keeps counting it against the caps.
  assert.deepEqual(await open().commit({...ref('over'), usage: tokens(1, 0)}), overrun);
  // A 30-micro hold (10 in + 10 out); 11 output tokens cost 10 + 22 = 32 micros.
  await ledger.reserve(quote('more', 0, {maxTokens: tokens(10, 10)}));
  assert.equal((await ledger.commit({...ref('more'), usage: tokens(10, 11)})).chargedMicros, 32);
  assert.deepEqual((await snapshot()).daily, {spentMicros: 62, reservedMicros: 0});
  assert.equal((await ledger.reserve(quote('after', 39))).reason, 'daily_budget');
  assert.equal((await ledger.reserve(quote('fits', 38))).ok, true);
});

test('an overrun whose metered price is below the hold never charges less than the hold', async () => {
  const {ledger, snapshot} = setup();
  await ledger.reserve(quote('x', 10));
  assert.deepEqual(await ledger.commit({...ref('x'), usage: tokens(0, 1)}),
    {ok: true, chargedMicros: 10, estimatedAtCeiling: false, meterOverrun: true});
  assert.deepEqual((await snapshot()).daily, {spentMicros: 10, reservedMicros: 0});
});

test('a stored charge above its hold without the overrun mark is rejected as corrupt', async () => {
  const {ledger, store} = setup();
  await ledger.reserve(quote('x', 10));
  await ledger.commit({...ref('x'), usage: tokens(11, 0)});
  const saved = structuredClone(store.states.get(memberId));
  const [entry] = Object.values(saved.entries);
  delete entry.meterOverrun;
  store.states.set(memberId, saved);
  await assert.rejects(ledger.snapshot({memberId}), /^Error: invalid_budget_state$/);
  entry.meterOverrun = true;
  entry.chargedMicros = 9;
  store.states.set(memberId, saved);
  await assert.rejects(ledger.snapshot({memberId}), /^Error: invalid_budget_state$/);
});

test('malformed budgets, unknown prices, unbounded token caps, and overflow create no reservation', async () => {
  const {ledger, snapshot} = setup();
  const cases = [{limits: limits(-1, 90)}, {limits: limits(10, NaN)}, {limits: limits('10', 100)},
    {rates: {}}, {rates: {...rates, inputMicrosPerMillion: 0}}, {maxTokens: tokens(1, Infinity)},
    {maxTokens: tokens(0, 0)}, {maxTokens: tokens(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)}];
  for (const cfg of cases) await assert.rejects(ledger.reserve(quote('x', 1, cfg)), /^Error: invalid_budget_input$/);
  assert.equal((await snapshot()).daily.reservedMicros, 0);
});

test('invalid clock, time zone, and missing member ID fail closed', async () => {
  const {store} = setup();
  assert.throws(() => createBudgetLedger({store, timeZone: 'missing/zone'}), /invalid_budget_input/);
  assert.throws(() => createBudgetLedger({store: {}}), /invalid_budget_input/);
  const ledger = createBudgetLedger({store, now: () => NaN});
  await assert.rejects(ledger.reserve(quote('x')), /invalid_budget_input/);
  await assert.rejects(ledger.reserve(quote('x', 1, {memberId: ' '})), /invalid_budget_input/);
  assert.equal(store.states.size, 0);
});

test('lowering a cap blocks new spending while an older reservation can still be settled', async () => {
  const {ledger} = setup();
  await ledger.reserve(quote('old', 70));
  const cfg = {limits: limits(50, 500)};
  assert.deepEqual(await ledger.reserve(quote('new', 1, cfg)), {ok: false, reason: 'daily_budget'});
  await ledger.commit({...ref('old'), usage: tokens(45)});
  assert.equal((await ledger.reserve(quote('new', 5, cfg))).ok, true);
});

test('persisted identifiers cannot create prototype properties or reveal raw request text', async () => {
  const {ledger, store} = setup();
  const ids = ['constructor', '__proto__', 'recipient-private-request-id'];
  for (const id of ids) assert.equal((await ledger.reserve(quote(id, 1))).ok, true);
  const journal = JSON.stringify(store.states.get(memberId));
  for (const id of ids) assert.ok(!journal.includes(id));
});

test('corrupt stored amounts and unexpected adapter errors cannot free credit or escape into diagnostics', async () => {
  const {ledger, store} = setup();
  await ledger.reserve(quote('x', 100));
  Object.values(store.states.get(memberId).entries)[0].reservedMicros = -100;
  await assert.rejects(ledger.reserve(quote('y', 1)), /^Error: invalid_budget_state$/);
  const secret = ['sk-', 'fake-ledger-only'].join('');
  const broken = createBudgetLedger({store: {transact() { throw new Error(secret); }}});
  await assert.rejects(broken.reserve(quote('failure')), error =>
    error.message === 'budget_store_unavailable' && !String(error.stack).includes(secret));
});

for (const day of ['2026-99-99', '2026-02-30', '2026-02-29', '2100-02-29']) {
  test('impossible saved day ' + day + ' blocks spending even outside the requested period', async () => {
    const {ledger, store, snapshot} = setup();
    await ledger.reserve(quote('held', 100));
    await ledger.commit(ref('held'));
    Object.values(store.states.get(memberId).entries)[0].day = day;
    await assert.rejects(snapshot(), /invalid_budget_state/);
    await assert.rejects(ledger.reserve(quote('more', 1)), /invalid_budget_state/);
    assert.equal(Object.keys(store.states.get(memberId).entries).length, 1);
  });
}

test('the valid leap day of a year divisible by 400 remains a chargeable day', async () => {
  const {ledger, snapshot} = setup('UTC', '2000-02-29T12:00:00Z');
  await ledger.reserve(quote('leap', 100));
  await ledger.commit(ref('leap'));
  assert.equal((await snapshot()).day, '2000-02-29');
  assert.deepEqual(await ledger.reserve(quote('more', 1)), {ok: false, reason: 'daily_budget'});
});

test('a held reservation stops qualifying for dispatch at local midnight of the next month', async () => {
  const {ledger, at} = setup('Asia/Seoul', '2026-04-30T14:59:59.999Z');
  const hold = await ledger.reserve(quote('april', 100));
  assert.equal(hold.budgetDay, '2026-04-30');
  assert.equal(ledger.isCurrentDay(hold.budgetDay), true);
  at('2026-04-30T15:00:00Z');
  assert.equal(ledger.isCurrentDay(hold.budgetDay), false);
  assert.equal((await ledger.reserve(quote('may', 100))).budgetDay, '2026-05-01');
});

test('the pre-dispatch check uses the budget day even when only the UTC date changed', async () => {
  const {ledger, at} = setup('America/New_York', '2026-12-04T21:00:00Z');
  const hold = await ledger.reserve(quote('afternoon'));
  at('2026-12-05T02:00:00Z');
  assert.equal(ledger.isCurrentDay(hold.budgetDay), true);
  at('2026-12-05T05:00:00Z');
  assert.equal(ledger.isCurrentDay(hold.budgetDay), false);
});

test('both occurrences of a DST fall-back hour retain the same dispatch date', async () => {
  const {ledger, at} = setup('America/New_York', '2026-11-01T05:30:00Z');
  const hold = await ledger.reserve(quote('repeated-hour'));
  at('2026-11-01T06:30:00Z');
  assert.equal(ledger.isCurrentDay(hold.budgetDay), true);
});

test('invalid day or unavailable clock cannot authorize dispatch', () => {
  const {ledger, store, at} = setup();
  for (const invalid of [undefined, null, 20260101, '2026-02-30']) {
    assert.equal(ledger.isCurrentDay(invalid), false);
  }
  at('unavailable');
  assert.equal(ledger.isCurrentDay('2026-01-01'), false);
  const broken = createBudgetLedger({store, now() { throw new Error('clock failed'); }});
  assert.equal(broken.isCurrentDay('2026-01-01'), false);
});

for (const backend of ['transaction fake', 'in-memory SQLite']) {
  function createLedger(t) {
    let store = fakeStore();
    if (backend === 'in-memory SQLite') {
      const db = new DatabaseSync(':memory:');
      t.after(() => db.close());
      store = createFallbackStores(db).budget;
    }
    return () => createBudgetLedger({store, now: () => Date.UTC(2026, 10, 30)});
  }

  test(backend + ' admits only one concurrent free/paid route for the same request', async t => {
    const open = createLedger(t);
    for (const paidFirst of [true, false]) {
      const id = 'race-' + paidFirst;
      const first = paidFirst ? open().reserve(quote(id)) : open().claimSubscription(ref(id));
      const second = paidFirst ? open().claimSubscription(ref(id)) : open().reserve(quote(id));
      const [a, b] = await Promise.all([first, second]);
      assert.equal(a.ok, true);
      assert.deepEqual(b, {ok: false, reason: 'duplicate_request'});
    }
    assert.deepEqual((await open().snapshot({memberId})).daily, {spentMicros: 0, reservedMicros: 10});
    assert.equal((await open().listPending({memberId})).length, 1);
    assert.deepEqual(await open().commit(ref('race-false')), {ok: false, reason: 'already_settled'});
    assert.deepEqual(await open().release(ref('race-false')), {ok: false, reason: 'already_settled'});
  });

  test(backend + ' recovers an orphan across restart by receipt and keeps the original charge on retry', async t => {
    const open = createLedger(t);
    await open().reserve(quote('lost request ID', 100));
    const [hold] = await open().listPending({memberId});
    assert.deepEqual(Object.keys(hold).sort(), ['day', 'receiptId', 'reservedMicros']);
    assert.equal(hold.day, '2026-11-30');
    assert.equal(hold.reservedMicros, 100);
    assert.ok(!hold.receiptId.includes('lost request ID'));
    const first = await open().reconcile({memberId, receiptId: hold.receiptId, usage: tokens(30)});
    assert.deepEqual(first, {ok: true, chargedMicros: 30, estimatedAtCeiling: false});
    assert.deepEqual(await open().reconcile({memberId, receiptId: hold.receiptId}), first);
    assert.deepEqual(await open().listPending({memberId}), []);
    assert.equal((await open().reserve(quote('lost request ID'))).reason, 'duplicate_request');
    assert.deepEqual((await open().snapshot({memberId})).monthly, {spentMicros: 30, reservedMicros: 0});
  });

  test(backend + ' refuses a receipt even when two members used the same request ID', async t => {
    const open = createLedger(t);
    await open().reserve(quote('same'));
    await open().reserve(quote('same', 80, {memberId: 'another-member'}));
    const [one] = await open().listPending({memberId});
    const [two] = await open().listPending({memberId: 'another-member'});
    assert.notEqual(one.receiptId, two.receiptId);
    for (const receiptId of [one.receiptId, 'corrupted', '']) {
      assert.deepEqual(await open().reconcile({memberId: 'another-member', receiptId, unbilled: true}),
        {ok: false, reason: 'unknown_request'});
    }
    await assert.rejects(open().listPending({memberId, after: two.receiptId}), /invalid_budget_input/);
    assert.equal((await open().listPending({memberId: 'another-member'}))[0].reservedMicros, 80);
  });

  test(backend + ' releases only on explicit boolean proof of no charge; uncertain cases consume their bound', async t => {
    const open = createLedger(t);
    for (const [id, flag, expected] of [['uncertain', undefined, 10], ['text', 'true', 10], ['unbilled', true, 0]]) {
      await open().reserve(quote(id));
      const [hold] = await open().listPending({memberId});
      await assert.rejects(open().reconcile({memberId, receiptId: hold.receiptId, unbilled: true, usage: tokens(1)}),
        /invalid_budget_input/);
      const settled = await open().reconcile({memberId, receiptId: hold.receiptId, unbilled: flag});
      assert.equal(settled.chargedMicros, expected);
    }
    assert.deepEqual((await open().snapshot({memberId})).monthly, {spentMicros: 20, reservedMicros: 0});
  });

  test(backend + ' pages only unresolved holds in stable order even if the previous last row has settled', async t => {
    const open = createLedger(t);
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) await open().reserve(quote(id));
    await open().release(ref('b'));
    await open().commit(ref('c'));
    const all = await open().listPending({memberId});
    const ids = all.map(row => row.receiptId);
    assert.equal(ids.length, 4);
    assert.deepEqual([...ids].sort(), ids);
    const first = await open().listPending({memberId, limit: 2});
    await open().reconcile({memberId, receiptId: first[1].receiptId});
    const second = await open().listPending({memberId, limit: 2, after: first[1].receiptId});
    assert.deepEqual([...first, ...second], all);
    assert.deepEqual(await open().listPending({memberId, after: second[1].receiptId}), []);
    for (const limit of [0, 101, -2, 1.5, '2']) {
      await assert.rejects(open().listPending({memberId, limit}), /invalid_budget_input/);
    }
  });

  test(backend + ' does not send after recovery cancelled the hold before dispatch', async t => {
    const open = createLedger(t);
    const ticket = ref('queued');
    await open().reserve(quote(ticket.requestId, 100));
    const [row] = await open().listPending({memberId});
    const decisions = await Promise.all([open().reconcile({memberId, receiptId: row.receiptId, unbilled: true}),
      open().beginDispatch(ticket)]);
    assert.equal(decisions[0].ok, true);
    assert.deepEqual(decisions[1], {ok: false, reason: 'reservation_inactive'});
    assert.equal((await open().reserve(quote('next', 100))).ok, true);
  });

  test(backend + ' recovery cannot erase or settle a live dispatch from another ledger instance', async t => {
    const open = createLedger(t);
    const ticket = ref('transmitting');
    await open().reserve(quote(ticket.requestId, 100));
    const [row] = await open().listPending({memberId});
    const {dispatchToken} = await open().beginDispatch(ticket);
    try {
      for (const decision of await Promise.all([
        open().reconcile({memberId, receiptId: row.receiptId, unbilled: true}),
        open().commit(ticket), open().release(ticket),
      ])) assert.deepEqual(decision, {ok: false, reason: 'dispatch_in_progress'});
      assert.deepEqual(await open().release({...ticket, dispatchToken: randomUUID()}),
        {ok: false, reason: 'invalid_dispatch_token'});
      assert.deepEqual(await open().beginDispatch(ticket), {ok: false, reason: 'dispatch_already_started'});
      assert.deepEqual(await open().reserve(quote('second', 1)), {ok: false, reason: 'daily_budget'});
      assert.equal((await open().commit({...ticket, dispatchToken, usage: tokens(40)})).chargedMicros, 40);
    } finally { open().endDispatch(dispatchToken); }
    assert.deepEqual((await open().snapshot({memberId})).daily, {spentMicros: 40, reservedMicros: 0});
  });

  test(backend + ' a finished provider call may be reconciled after failed settlement but never dispatched again', async t => {
    const open = createLedger(t);
    const ticket = ref('uncertain');
    await open().reserve(quote(ticket.requestId, 100));
    const {dispatchToken} = await open().beginDispatch(ticket);
    const [row] = await open().listPending({memberId});
    assert.ok(!JSON.stringify(row).includes(dispatchToken));
    open().endDispatch(dispatchToken);
    assert.deepEqual(await open().beginDispatch(ticket), {ok: false, reason: 'dispatch_already_started'});
    assert.equal((await open().reconcile({memberId, receiptId: row.receiptId})).chargedMicros, 100);
  });
}

test('a live remote owner blocks recovery until its actual local process exits', async t => {
  const {ledger, store} = setup();
  const owner = spawn(process.execPath, ['-e', 'process.stdin.resume()'], {windowsHide: true, stdio: ['pipe', 'ignore', 'ignore']});
  t.after(() => { if (owner.exitCode === null) owner.stdin.end(); });
  await once(owner, 'spawn');
  const exited = once(owner, 'exit');
  await ledger.reserve(quote('interrupted', 100));
  const entry = Object.values(store.states.get(memberId).entries)[0];
  Object.assign(entry, {dispatchPid: owner.pid, dispatchToken: randomUUID()});
  const [row] = await ledger.listPending({memberId});
  const recovery = {memberId, receiptId: row.receiptId};
  assert.deepEqual(await ledger.reconcile(recovery), {ok: false, reason: 'dispatch_in_progress'});
  owner.stdin.end();
  await exited;
  assert.equal((await ledger.reconcile(recovery)).chargedMicros, 100);
});
