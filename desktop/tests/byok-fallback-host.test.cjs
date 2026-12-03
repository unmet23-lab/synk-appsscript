'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {createSolioByokHost} = require('../src/solio-byok-host.cjs');
const {createBudgetLedger} = require('../src/byok-fallback-ledger.cjs');
const {createFallbackStores} = require('../src/byok-fallback-store.cjs');

const keyFor = n => ['sk-', 'fixture-host-only-', String(n).repeat(12)].join('');
const limits = {dailyMicros: 100, monthlyMicros: 200};
const rates = {inputMicrosPerMillion: 1_000_000, outputMicrosPerMillion: 1_000_000};
const maxTokens = {inputTokens: 70, outputTokens: 10};
const request = (id, accountId = 'acct-a') => ({provider: 'openai', accountId, requestId: id, payload: 'synthetic message'});
const enabled = {enabledProviders: ['openai'], limits};
const disabled = {enabledProviders: [], limits};
function deferred() { let done; const wait = new Promise(resolve => { done = resolve; }); return {wait, done}; }

function setup(t, supportsSubscription) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const state = {owner: 'member-A', tick: Date.UTC(2026, 10, 30), protected: true, ready: () => true};
  const verifyCalls = [], paid = [], events = [];
  const mask = input => Buffer.from(input.map(b => b ^ 0x6a));
  const safeStorage = {isEncryptionAvailable: () => state.protected,
    encryptString: text => mask(Buffer.from(text)), decryptString: bytes => {
      state.decrypts = (state.decrypts ?? 0) + 1;
      return mask(bytes).toString('utf8');
    }};
  const providers = {openai: {
    async verifyKey(key) { verifyCalls.push(key); return true; },
    prepare(value) { return {request: {value}, rates, maxTokens}; },
    async execute({key}) { paid.push(key); return {value: 'synthetic reply', usage: {inputTokens: 3, outputTokens: 2}}; },
  }};
  const open = () => createSolioByokHost({db, safeStorage, providers, platform: 'win32', now: () => state.tick, supportsSubscription,
    getMemberId: () => state.owner, ensureSafeStorageReady: () => state.ready(),
    onEvent: (member, event) => events.push({member, event})});
  const host = open();
  function sample(usedPercent = 100, accountId = 'acct-a') {
    return {provider: 'openai', accountId, observation: {memberId: state.owner, accountId, service: 'gpt',
      source: 'auto', state: 'ok', transportOk: true, stateAt: state.tick,
      live: {readAt: state.tick, session: {usedPercent, resetsAt: state.tick + 600_000}}}};
  }
  async function connect() {
    await host.registerKey('openai', keyFor(1));
    host.setPolicy(enabled);
    host.recordObservation(sample());
  }
  return {db, state, providers, open, host, connect, sample, verifyCalls, paid, events};
}

test('a fresh host and a signed-out member can use the existing free subscription path without a paid adapter', async t => {
  const {db, host, state, paid} = setup(t);
  assert.deepEqual(host.getPolicy(), {enabledProviders: [], registeredProviders: [], limits: {dailyMicros: 0, monthlyMicros: 0}});
  assert.deepEqual(await host.run(request('one')), {route: 'subscription', bypass: true});
  assert.equal(db.prepare("SELECT count(*) AS n FROM solio_byok_v1 WHERE bucket='budget'").get().n, 0);
  await host.snapshot();
  assert.deepEqual(await host.run(request('after read-only settings')), {route: 'subscription', bypass: true});
  assert.equal(db.prepare('SELECT count(*) AS n FROM solio_byok_receipt').get().n, 0);
  state.owner = null;
  assert.deepEqual(await host.run(request('two')), {route: 'subscription', bypass: true});
  assert.throws(() => host.getPolicy(), /authentication_required/);
  assert.deepEqual(paid, []);
});

test('settings reject unbounded money or ambiguous providers and survive adapter reconstruction', t => {
  const {host, open} = setup(t);
  for (const bad of [{enabledProviders: ['openai', 'openai'], limits},
    {enabledProviders: ['openai'], limits: {...limits, dailyMicros: 0}},
    {enabledProviders: ['openai'], limits: {...limits, monthlyMicros: Infinity}},
    {enabledProviders: ['unknown'], limits}]) assert.throws(() => host.setPolicy(bad));
  assert.deepEqual(host.setPolicy(enabled), {...enabled, registeredProviders: []});
  assert.deepEqual(open().getPolicy(), {...enabled, registeredProviders: []});
});

test('registration verifies the exact provider key without enabling spending or exposing a secret in settings', async t => {
  const {db, host, open, verifyCalls, paid} = setup(t);
  const key = keyFor(1);
  assert.deepEqual(await host.registerKey('openai', key), {ok: true});
  assert.deepEqual(verifyCalls, [key]);
  const settings = open().getPolicy();
  assert.deepEqual(settings.registeredProviders, ['openai']);
  assert.deepEqual(settings.enabledProviders, []);
  assert.ok(!JSON.stringify(settings).includes(key));
  const row = db.prepare("SELECT value FROM solio_byok_v1 WHERE bucket='ciphertext'").get();
  assert.ok(!Buffer.from(row.value).includes(Buffer.from(key)));
  assert.equal((await host.run(request('one'))).route, 'subscription');
  assert.equal(paid.length, 0);
});

test('subscription background checks read the opt-in table without decrypting any member key', async t => {
  const {host, state, connect} = setup(t);
  await connect();
  const before = state.decrypts;
  assert.deepEqual(host.getEnabledProviders(), ['openai']);
  assert.equal(state.decrypts, before);
});

test('format and OS protection failures are checked before exposing a key to a verifier', async t => {
  const {host, state, verifyCalls} = setup(t);
  const wrong = ['sk-', 'ant-', 'synthetic-host-only'].join('');
  await assert.rejects(host.registerKey('openai', wrong), /invalid_key_format/);
  state.protected = false;
  await assert.rejects(host.registerKey('openai', keyFor(1)), /secure_storage_unavailable/);
  assert.deepEqual(verifyCalls, []);
});

test('failed re-verification leaves the prior verified ciphertext usable and erases raw provider errors', async t => {
  const {host, providers, connect, paid} = setup(t);
  await connect();
  providers.openai.verifyKey = async () => { throw new Error(keyFor(2)); };
  await assert.rejects(host.registerKey('openai', keyFor(2)), e =>
    e.code === 'key_verification_failed' && !e.stack.includes(keyFor(2)));
  assert.equal((await host.run(request('original'))).route, 'byok');
  assert.deepEqual(paid, [keyFor(1)]);
});

test('an access check accepts only explicit true from the verifier', async t => {
  const {host, providers} = setup(t);
  for (const response of [undefined, false, {ok: true}, 'true']) {
    providers.openai.verifyKey = async () => response;
    await assert.rejects(host.registerKey('openai', keyFor(1)), /key_verification_failed/);
  }
  assert.deepEqual(host.getPolicy().registeredProviders, []);
});

test('a late verification cannot resurrect a removed key or overwrite a newer registration from a second host', async t => {
  const {host, open, providers, connect, paid, sample} = setup(t);
  await connect();
  const other = open();
  let gate = deferred();
  providers.openai.verifyKey = async () => gate.wait;
  const pending = host.registerKey('openai', keyFor(2));
  other.removeKey('openai');
  gate.done(true);
  await assert.rejects(pending, /registration_superseded/);
  assert.deepEqual(host.getPolicy(), {...disabled, registeredProviders: []});
  gate = deferred();
  const stale = host.registerKey('openai', keyFor(3));
  providers.openai.verifyKey = async () => true;
  await other.registerKey('openai', keyFor(4));
  gate.done(true);
  await assert.rejects(stale, /registration_superseded/);
  host.setPolicy(enabled);
  host.recordObservation(sample());
  assert.equal((await host.run(request('new key'))).route, 'byok');
  assert.deepEqual(paid, [keyFor(4)]);
});

test('a login switch during verification cannot persist a key for either account', async t => {
  const {host, state, providers} = setup(t);
  const gate = deferred();
  providers.openai.verifyKey = async () => gate.wait;
  const pending = host.registerKey('openai', keyFor(1));
  state.owner = 'member-B';
  gate.done(true);
  await assert.rejects(pending, /account_changed/);
  assert.deepEqual(host.getPolicy().registeredProviders, []);
  state.owner = 'member-A';
  assert.deepEqual(host.getPolicy().registeredProviders, []);
});

test('a fresh login for the same member invalidates an older registration attempt', async t => {
  const {host, providers} = setup(t);
  const gate = deferred();
  providers.openai.verifyKey = async () => gate.wait;
  let generation = 1;
  const pending = host.registerKey('openai', keyFor(1), () => generation === 1);
  generation++;
  gate.done(true);
  await assert.rejects(pending, /account_changed/);
  assert.deepEqual(host.getPolicy().registeredProviders, []);
});

test('an enrolled account requires its own exact observation, re-probes after restart, and pays only from its own key', async t => {
  const {host, open, state, connect, sample, paid} = setup(t);
  await connect();
  assert.deepEqual(await host.run({...request('forged'), memberId: 'member-B'}), {route: 'blocked', reason: 'account_changed'});
  assert.equal((await host.run(request('other account', 'acct-b'))).route, 'blocked');
  const next = open();
  assert.equal((await next.run(request('restart'))).route, 'blocked');
  state.tick++;
  assert.equal(next.recordObservation(sample()), true);
  assert.equal((await next.run(request('restart'))).route, 'byok');
  state.owner = 'member-B';
  host.setPolicy(enabled);
  assert.equal(host.recordObservation({...sample(), observation: {...sample().observation, memberId: 'member-A'}}), false);
  assert.equal((await host.run(request('b'))).route, 'blocked');
  assert.deepEqual(paid, [keyFor(1)]);
});

test('an opt-out preserves duplicate protection even for work completed on the paid route or claimed free after restart', async t => {
  const {host, connect, open} = setup(t);
  await connect();
  assert.equal((await host.run(request('paid'))).route, 'byok');
  host.setPolicy(disabled);
  assert.deepEqual(await open().run(request('paid')), {route: 'blocked', reason: 'duplicate_request'});
  assert.deepEqual(await host.run(request('free')), {route: 'subscription', bypass: true});
  assert.deepEqual(await open().run(request('free')), {route: 'blocked', reason: 'duplicate_request'});
});

test('a newer failed probe invalidates an old exhaustion even if the older probe arrives again later', async t => {
  const {host, state, connect, sample, paid} = setup(t);
  await connect();
  const old = sample();
  state.tick += 1;
  const observation = {...sample().observation, state: 'error', transportOk: false};
  assert.equal(host.recordObservation({provider: 'openai', accountId: 'acct-a', observation}), true);
  assert.equal(host.recordObservation(old), false);
  assert.deepEqual(await host.run(request('one')), {route: 'blocked', reason: 'subscription_transient'});
  assert.equal(paid.length, 0);
});

test('completed work is settled under its original account but its result is hidden after login switches', async t => {
  const {host, state, providers, connect} = setup(t);
  await connect();
  const inside = deferred();
  const reply = deferred();
  providers.openai.execute = async () => { inside.done(); return reply.wait; };
  const pending = host.run(request('long'));
  await inside.wait;
  state.owner = 'member-B';
  reply.done({value: 'private member A reply', usage: {inputTokens: 4, outputTokens: 0}});
  assert.deepEqual(await pending, {route: 'blocked', reason: 'account_changed'});
  assert.equal((await host.snapshot()).daily.spentMicros, 0);
  state.owner = 'member-A';
  assert.equal((await host.snapshot()).daily.spentMicros, 4);
});

test('a generation change during the reservation wait blocks the adapter immediately before dispatch', async t => {
  const {host, connect, paid} = setup(t);
  await connect();
  let generation = 1;
  const result = host.run({...request('rotated login'), isCurrent: () => generation === 1});
  generation++;
  assert.deepEqual(await result, {route: 'blocked', reason: 'account_changed'});
  assert.deepEqual(paid, []);
  assert.deepEqual((await host.snapshot()).daily, {spentMicros: 0, reservedMicros: 0});
});

test('warning and billing-failure events are member scoped and the circuit survives reopening', async t => {
  const {host, open, connect, providers, events} = setup(t);
  await connect();
  providers.openai.execute = async () => { throw Object.assign(new Error(keyFor(1)), {status: 402, unbilled: true}); };
  assert.equal((await host.run(request('one'))).reason, 'payment_required');
  assert.ok(events.every(e => e.member === 'member-A'));
  assert.ok(events.some(e => e.event.type === 'budget_warning'));
  assert.ok(events.some(e => e.event.type === 'circuit_opened'));
  assert.ok(!JSON.stringify(events).includes(keyFor(1)));
  const scope = {provider: 'openai', accountId: 'acct-a'};
  assert.equal(open().getCircuit(scope), 'payment_required');
  assert.equal(host.acknowledgeBillingFix(scope), true);
  assert.equal(open().getCircuit(scope), null);
});

test('the settings recovery operation can only settle the signed-in member’s hold at its entire reservation', async t => {
  const {db, host, state} = setup(t);
  const ledger = createBudgetLedger({store: createFallbackStores(db).budget, now: () => state.tick});
  await ledger.reserve({memberId: state.owner, requestId: 'lost', limits, maxTokens, rates});
  // Old installed journal also protects duplicates prior to the first host settings write.
  assert.deepEqual(await host.run(request('lost')), {route: 'blocked', reason: 'duplicate_request'});
  const [row] = await host.listPending();
  assert.throws(() => host.reconcile({receiptId: row.receiptId, unbilled: true}), /invalid_recovery_action/);
  state.owner = 'member-B';
  assert.deepEqual(await host.listPending(), []);
  assert.deepEqual(await host.reconcile({receiptId: row.receiptId}), {ok: false, reason: 'unknown_request'});
  state.owner = 'member-A';
  assert.deepEqual(await host.reconcile({receiptId: row.receiptId}), {ok: true, chargedMicros: 80, estimatedAtCeiling: true});
  assert.equal((await host.snapshot()).monthly.spentMicros, 80);
});

test('registration fails before the provider check and preserves existing keys when wrapping state is not durable', async t => {
  const {host, state, connect, verifyCalls} = setup(t);
  await connect();
  state.ready = () => false;
  await assert.rejects(host.registerKey('openai', keyFor(2)), /secure_storage_not_ready/);
  assert.deepEqual(verifyCalls, [keyFor(1)]);
  assert.deepEqual(host.getPolicy().registeredProviders, ['openai']);
});

test('revocation or member change while the OS readiness check is pending prevents reservation and paid dispatch', async t => {
  const {host, state, connect, paid, sample} = setup(t);
  await connect();
  for (const action of ['revoke', 'switch']) {
    state.owner = 'member-A';
    host.setPolicy(enabled);
    host.recordObservation(sample());
    const started = deferred(), ready = deferred();
    state.ready = () => { started.done(); return ready.wait; };
    const run = host.run(request(action));
    await started.wait;
    if (action === 'revoke') host.setPolicy(disabled); else state.owner = 'member-B';
    ready.done(true);
    assert.equal((await run).route, 'blocked');
    state.owner = 'member-A';
    assert.deepEqual((await host.snapshot()).daily, {spentMicros: 0, reservedMicros: 0});
  }
  assert.deepEqual(paid, []);
});

test('healthy subscription and non-enrolled routes continue when the key-store readiness check is unavailable', async t => {
  const {host, state, connect, sample} = setup(t);
  await connect();
  state.ready = () => assert.fail('free subscription consulted storage');
  state.tick++;
  host.recordObservation(sample(30));
  assert.equal((await host.run(request('free healthy'))).route, 'subscription');
  host.setPolicy(disabled);
  assert.equal((await host.run(request('free disabled'))).route, 'subscription');
});

test('Gemini 구독 거절 뒤 같은 ID로 확인된 소진을 한 번만 정산하고 복귀 확인 후 추가 영수증을 남기지 않는다', async t => {
  const {db, host, state, providers, paid} = setup(t, provider => provider !== 'gemini');
  providers.gemini = providers.openai;
  const key = 'AIza' + 'g'.repeat(35);
  await host.registerKey('gemini', key);
  host.setPolicy({enabledProviders:['gemini'], limits});
  const scope = {provider:'gemini', accountId:'gemini-fixture'};
  const run = requestId => host.run({...scope, requestId, payload:'시험'});
  const receipts = () => db.prepare('SELECT count(*) AS n FROM solio_byok_receipt').get().n;
  const reset = state.tick + 60_000;
  function observe(remaining, status = 'ok') {
    const resetsAt = remaining === 1 ? null : reset;
    assert.ok(host.recordObservation({...scope,observation:{memberId:state.owner,accountId:scope.accountId,service:'gemini',
      source:'auto', state:status, stateAt:state.tick, transportOk:status === 'ok',
      live:{readAt:state.tick,weekly:{usedPercent:(1-remaining)*100,resetsAt}},
      geminiGroups:[{name:'Gemini Models',buckets:[{window:'weekly',remaining_fraction:remaining,
        reset_time:resetsAt && new Date(resetsAt).toISOString()}]}]}}));
  }
  observe(1);
  assert.equal((await run('retry')).reason, 'SUBSCRIPTION_UNVERIFIED');
  for (const [status, reason] of [['needs-login','subscription_auth'],['error','subscription_transient']]) {
    state.tick++;
    observe(0,status);
    assert.equal((await run('retry')).reason, reason);
  }
  assert.equal(receipts(), 0);
  state.tick++;
  observe(0);
  assert.deepEqual(await run('retry'), {route:'byok',value:'synthetic reply',chargedMicros:5});
  assert.equal((await run('retry')).reason, 'duplicate_request');
  state.tick = reset;
  observe(1);
  // The route() wrapper holds a healthy Gemini subscription before the confirming-recovery answer.
  assert.equal((await run('recovered')).reason, 'SUBSCRIPTION_UNVERIFIED');
  state.tick += 30_000;
  observe(1);
  assert.equal((await run('recovered')).reason, 'SUBSCRIPTION_UNVERIFIED');
  assert.equal(receipts(), 1);
  assert.deepEqual(paid, [key]);
});

test('선택 계정이 보내기 전에 바뀌고 예약을 풀지 못하면 account_changed로 덮지 않고 release_pending을 돌려준다', async t => {
  const {db, host, connect, paid, providers} = setup(t);
  await connect();
  let selected = true;
  const prepare = providers.openai.prepare;
  providers.openai.prepare = value => {
    // The row moves after the reservation is written, and the release write then fails.
    selected = false;
    db.exec(`CREATE TRIGGER fixture_block_release BEFORE UPDATE ON solio_byok_receipt
      BEGIN SELECT RAISE(ABORT,'fixture_release_failure'); END`);
    return prepare(value);
  };
  const reply = await host.run({...request('held'), isAccountCurrent: () => selected});
  assert.deepEqual(reply, {route: 'blocked', reason: 'release_pending'});
  assert.deepEqual(paid, []);
  assert.equal(db.prepare("SELECT count(*) AS n FROM solio_byok_receipt WHERE phase='reserved'").get().n, 1);
});
