'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {createFallbackStores} = require('../src/byok-fallback-store.cjs');
const {createBudgetLedger} = require('../src/byok-fallback-ledger.cjs');
const {createKeyVault} = require('../src/byok-fallback-vault.cjs');
const {createFallbackEngine} = require('../src/byok-fallback-router.cjs');

const base = Date.UTC(2026, 11, 3);
const scope = {memberId: 'user-a', provider: 'openai', accountId: 'account-a'};
const fakeKey = 'sk-' + 'fake_test_only_123456789';
const rates = {inputMicrosPerMillion: 1_000_000, outputMicrosPerMillion: 2_000_000};
const maxTokens = {inputTokens: 4, outputTokens: 3}; // Ten micros at most.

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const stores = createFallbackStores(db);
  const clock = {at: base};
  const now = () => clock.at;
  const vault = createKeyVault({store: stores.ciphertext, platform: 'win32', isKeyVerified: () => true, safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: text => Buffer.from(text).reverse(),
    decryptString: bytes => Buffer.from(bytes).reverse().toString()
  }});
  vault.saveKey(scope.memberId, scope.provider, fakeKey);
  const ledger = createBudgetLedger({store: stores.budget, now, timeZone: 'Asia/Seoul'});
  const policy = {enabledProviders: ['openai'], limits: {dailyMicros: 10, monthlyMicros: 100}};
  const observed = {memberId: scope.memberId, accountId: scope.accountId, service: 'gpt', source: 'auto', transportOk: true, state: 'ok',
    live: {readAt: base, weekly: {usedPercent: 100, resetsAt: base + 60_000}}};
  const calls = [];
  const events = [];
  const adapter = {
    prepare: payload => ({request: {prompt: payload, maxOutputTokens: 3}, maxTokens, rates}),
    execute: details => {
      calls.push(details);
      return {value: 'answer', usage: {inputTokens: 3, outputTokens: 1}};
    }
  };
  const deps = {vault, ledger, controlStore: stores.control, now, readPolicy: () => policy,
    readSubscription: () => observed, providers: {openai: adapter},
    notify: (memberId, event) => events.push({memberId, ...event})};
  let seq = 0;
  const makeRun = (overrides = {}) => {
    const engine = createFallbackEngine({...deps, ...overrides});
    return Object.assign((opts = {}) => engine.run({...scope, requestId: 'r-' + (++seq), payload: 'offline', ...opts}), {engine});
  };
  const run = makeRun();
  function sample(offset, usedPercent, reset = base + 300_000) {
    clock.at = base + offset;
    observed.live = {readAt: clock.at, weekly: {usedPercent, resetsAt: reset}};
    observed.codexSnapshot = {secondary: {usedPercent, resetsAt: reset, windowDurationMins: 10080}};
  }
  const budget = () => ledger.snapshot({memberId: scope.memberId});
  return {run, makeRun, vault, ledger, clock, calls, events, observed, policy, adapter, sample, budget, deps, db};
}

test('확인된 소진과 동의가 있는 요청에 실제 집계된 입력·출력 비용을 정산한다', async t => {
  const f = fixture(t);
  assert.deepEqual(await f.run(), {route: 'byok', value: 'answer', chargedMicros: 5});
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].key, fakeKey);
  assert.equal(f.calls[0].request.maxOutputTokens, f.calls[0].maxTokens.outputTokens);
  assert.deepEqual((await f.budget()).daily, {spentMicros: 5, reservedMicros: 0});
  assert.deepEqual(f.events, [{memberId: 'user-a', provider: 'openai', type: 'budget_warning', period: 'day'}]);
});

test('건강한 구독은 동의와 키를 읽기 전에 구독 경로를 돌려준다', async t => {
  const f = fixture(t);
  f.sample(0, 25);
  const run = f.makeRun({readPolicy: assert.fail, vault: null});
  assert.deepEqual(await run(), {route: 'subscription'});
  assert.equal(f.calls.length, 0);
});

for (const [name, change] of [
  ['미동의', f => { f.policy.enabledProviders = []; }],
  ['다른 공급자에게만 동의', f => { f.policy.enabledProviders = ['claude']; }],
  ['일 한도 없음', f => { delete f.policy.limits.dailyMicros; }],
  ['키 삭제', f => { f.vault.removeKey(scope.memberId, scope.provider); }],
  ['다른 회원 조회', f => { f.observed.memberId = 'user-b'; }],
  ['다른 구독 계정 조회', f => { f.observed.accountId = 'account-b'; }],
  ['로그인 필요와 캐시된 100%', f => { f.observed.state = 'needs-login'; }],
  ['망 장애와 캐시된 100%', f => { f.observed.state = 'error'; }]
]) {
  test(name + ' 상태에서는 개인 키로 전송하지 않는다', async t => {
    const f = fixture(t);
    change(f);
    assert.equal((await f.run({optIn: true, limits: {dailyMicros: 999}, key: fakeKey})).route, 'blocked');
    assert.equal(f.calls.length, 0);
    assert.deepEqual((await f.budget()).daily, {spentMicros: 0, reservedMicros: 0});
  });
}

test('예약 대기 중 철회된 동의를 마지막 전송 지점에서 확인하고 예약을 해제한다', async t => {
  const f = fixture(t);
  const run = f.makeRun({notify() { f.policy.enabledProviders.length = 0; }});
  assert.equal((await run()).reason, 'policy_changed');
  assert.equal(f.calls.length, 0);
  assert.deepEqual((await f.budget()).daily, {spentMicros: 0, reservedMicros: 0});
});

test('예약과 유료 호출 사이의 구독 인증 실패를 다시 확인한다', async t => {
  const f = fixture(t);
  let reads = 0;
  const run = f.makeRun({readSubscription() {
    if (++reads === 2) return {...f.observed, state: 'needs-login'};
    return f.observed;
  }});
  assert.equal((await run()).route, 'blocked');
  assert.equal(f.calls.length, 0);
  assert.equal((await f.budget()).daily.reservedMicros, 0);
});

test('예약 뒤 사라진 키는 예산을 쓰지 않는다', async t => {
  const f = fixture(t);
  const run = f.makeRun({notify() { f.vault.removeKey(scope.memberId, scope.provider); }});
  assert.equal((await run()).route, 'blocked');
  assert.equal(f.calls.length, 0);
  assert.equal((await f.budget()).daily.reservedMicros, 0);
});

test('동시 요청 40개가 같은 잔여 예산을 두 번 사용하지 않는다', async t => {
  const f = fixture(t);
  const results = await Promise.all(Array.from({length: 40}, () => f.run()));
  assert.equal(results.filter(r => r.route === 'byok').length, 1);
  assert.equal(results.filter(r => r.reason === 'daily_budget').length, 39);
  assert.equal(f.calls.length, 1);
  assert.equal((await f.budget()).daily.spentMicros, 5);
});

test('같은 요청을 다시 보내도 공급자 실행은 한 번이다', async t => {
  const f = fixture(t);
  const a = await f.run({requestId: 'retry'});
  const b = await f.makeRun()({requestId: 'retry'});
  assert.equal(a.route, 'byok');
  assert.equal(b.reason, 'duplicate_request');
  assert.equal(f.calls.length, 1);
});

for (const [label, fields, reason] of [
  ['402', {response: {status: 402}}, 'payment_required'],
  ['중첩된 402', {response: {data: {error: {code: 402}}}}, 'payment_required'],
  ['OpenAI quota', {error: {code: 'insufficient_quota'}}, 'insufficient_quota'],
  ['잘못된 키', {code: 'invalid_key'}, 'invalid_key'],
  ['Gemini 오류 세부 정보', {response: {data: {error: {details: [{reason: 'API_KEY_INVALID'}]}}}}, 'invalid_key']
]) {
  test(label + ' 오류는 차단을 저장하고 회원에게 안전한 이벤트를 한 번 보낸다', async t => {
    const f = fixture(t);
    let attempts = 0;
    f.adapter.execute = () => {
      attempts++;
      throw Object.assign(new Error(fakeKey), {...fields, unbilled: true});
    };
    const result = await f.run();
    assert.equal(result.reason, reason);
    assert.equal((await f.makeRun()()).reason, 'circuit_open');
    assert.equal(attempts, 1);
    assert.equal(f.run.engine.getCircuit(scope), reason);
    const alerts = f.events.filter(e => e.type === 'circuit_opened');
    assert.deepEqual(alerts, [{memberId: scope.memberId, provider: scope.provider, type: 'circuit_opened', reason}]);
    assert.ok(!JSON.stringify([result, f.events]).includes(fakeKey));
    assert.equal((await f.budget()).daily.spentMicros, 0);
  });
}

test('회로 저장 장애에도 즉시 알리고 다시 쓰기가 가능해지면 차단을 복원한다', async t => {
  const f = fixture(t);
  let failWrite = false;
  const run = f.makeRun({controlStore: {transact(slot, fn) {
    if (failWrite) throw Error('storage unavailable');
    return f.deps.controlStore.transact(slot, fn);
  }}});
  f.adapter.execute = () => {
    failWrite = true;
    throw Object.assign(Error(), {status: 402, unbilled: true});
  };
  assert.equal((await run()).reason, 'payment_required');
  assert.equal(run.engine.getCircuit(scope), 'payment_required');
  assert.equal(f.events.filter(e => e.type === 'circuit_opened').length, 1);
  failWrite = false;
  assert.equal((await run()).reason, 'circuit_open');
  assert.equal(f.makeRun().engine.getCircuit(scope), 'payment_required');
});

test('결제 고침 확인은 해당 회원과 공급자에만 적용된다', async t => {
  const f = fixture(t);
  const original = f.adapter.execute;
  f.adapter.execute = () => { throw Object.assign(Error(), {status: 402, unbilled: true}); };
  await f.run();
  assert.equal(f.run.engine.acknowledgeBillingFix({...scope, memberId: 'user-b'}), false);
  assert.equal(f.run.engine.getCircuit({...scope, accountId: 'other-account'}), 'payment_required');
  assert.equal(f.run.engine.getCircuit({...scope, provider: 'claude'}), null);
  assert.equal(f.run.engine.acknowledgeBillingFix(scope), true);
  f.adapter.execute = original;
  assert.equal((await f.run()).route, 'byok');
});

test('전송 후 시간 초과는 예약 전액을 추정 정산하고 재시도하지 않는다', async t => {
  const f = fixture(t);
  f.adapter.execute = async () => { throw Error(fakeKey); };
  const result = await f.run();
  assert.deepEqual(result, {route: 'blocked', reason: 'provider_failure'});
  assert.equal(f.run.engine.getCircuit(scope), null);
  assert.deepEqual((await f.budget()).daily, {spentMicros: 10, reservedMicros: 0});
  assert.equal((await f.run()).reason, 'daily_budget');
});

test('진단과 공급자 성공 응답에도 키 원문을 내보내지 않는다', async t => {
  const f = fixture(t);
  f.adapter.execute = ({key}) => ({value: {text: 'header ' + key, authorization: key}});
  const result = await f.run();
  assert.equal(result.route, 'byok');
  assert.equal(result.chargedMicros, 10);
  assert.equal(result.value.text, 'header [REDACTED]');
  assert.ok(!JSON.stringify([result, f.events]).includes(fakeKey));
});

for (const [label, commit] of [
  ['저장 예외', () => { throw Error(fakeKey); }],
  ['저장 거절', async () => ({ok: false, reason: 'unknown_request'})]
]) {
  test('전송 뒤 정산 ' + label + '에도 이미 과금된 응답을 돌려주고 예약은 유지한다', async t => {
    const f = fixture(t);
    const run = f.makeRun({ledger: {...f.ledger, commit}});
    assert.deepEqual(await run(), {route: 'byok', value: 'answer', settlementPending: true,
      reason: 'settlement_pending_after_send'});
    assert.equal(f.calls.length, 1);
    assert.equal((await f.budget()).daily.reservedMicros, 10);
    assert.equal((await f.run()).reason, 'daily_budget');
    assert.equal(f.calls.length, 1);
  });
}

test('응답 없이 끝난 전송의 정산 실패는 전송했음을 알리고, 전송 전 해제 실패와 구분된다', async t => {
  const f = fixture(t);
  f.policy.limits = {dailyMicros: 100, monthlyMicros: 100};
  f.adapter.execute = () => { throw Error('socket hang up'); };
  const failing = {...f.ledger, commit: () => { throw Error(); }, release: () => { throw Error(); }};
  const sent = await f.makeRun({ledger: failing})();
  assert.deepEqual(sent, {route: 'blocked', reason: 'settlement_pending_after_send', settlementPending: true});
  assert.equal(f.calls.length, 0);
  // Consent revoked while the hold waited: nothing reaches the provider, and the failed
  // release reports that no charge can exist.
  let attempts = 0;
  f.adapter.execute = () => { attempts++; return {value: 'never'}; };
  const unsent = await f.makeRun({ledger: {...failing, async reserve(opts) {
    const hold = await f.ledger.reserve(opts);
    f.policy.enabledProviders = [];
    return hold;
  }}})();
  assert.deepEqual(unsent, {route: 'blocked', reason: 'release_pending'});
  assert.equal(attempts, 0);
  assert.equal((await f.budget()).daily.reservedMicros, 20);
});

test('초기화 전 정상값은 구독을 바로 열고, 같은 표본 재생으로는 복귀를 확정하지 않는다', async t => {
  const f = fixture(t);
  await f.run();
  f.sample(1000, 0);
  assert.deepEqual(await f.run(), {route: 'subscription', recovery: 'confirming_recovery'});
  f.clock.at += 30_000;
  assert.deepEqual(await f.run(), {route: 'subscription', recovery: 'confirming_recovery'});
  f.sample(31_000, 10);
  assert.deepEqual(await f.makeRun()(), {route: 'subscription'});
  assert.equal(f.calls.length, 1);
});

test('요금제를 올리거나 한도가 일찍 풀리면 며칠 남은 초기화 시각을 기다리지 않는다', async t => {
  const f = fixture(t);
  const weekLater = base + 5 * 86_400_000;
  f.observed.live.weekly.resetsAt = weekLater;
  assert.equal((await f.run()).route, 'byok');
  f.sample(1000, 3, weekLater);
  assert.deepEqual(await f.run(), {route: 'subscription', recovery: 'confirming_recovery'});
  f.sample(45_000, 4, weekLater);
  assert.deepEqual(await f.run(), {route: 'subscription'});
  assert.equal(f.calls.length, 1);
});

test('복귀 확인 사이 오류가 끼면 30초를 다시 센다', async t => {
  const f = fixture(t);
  await f.run();
  f.sample(60_001, 0);
  assert.equal((await f.run()).recovery, 'confirming_recovery');
  f.clock.at += 20_000;
  f.observed.state = 'error';
  assert.equal((await f.run()).route, 'blocked');
  f.observed.state = 'ok';
  f.sample(91_000, 1);
  assert.deepEqual(await f.run(), {route: 'subscription', recovery: 'confirming_recovery'});
  f.sample(121_000, 1);
  assert.deepEqual(await f.run(), {route: 'subscription'});
});

test('2분 간격으로만 요청이 와도 구독 복귀를 확정한다', async t => {
  const f = fixture(t);
  await f.run();
  const reset = base + 900_000;
  f.sample(120_000, 0, reset);
  assert.deepEqual(await f.run(), {route: 'subscription', recovery: 'confirming_recovery'});
  f.sample(240_000, 0, reset);
  assert.deepEqual(await f.run(), {route: 'subscription'});
  f.sample(360_000, 0, reset);
  assert.deepEqual(await f.run(), {route: 'subscription'});
  assert.equal(f.calls.length, 1);
});

test('복귀를 확정한 뒤 다시 소진되면 새 소진 표본으로만 개인 키를 쓴다', async t => {
  const f = fixture(t);
  f.policy.limits = {dailyMicros: 100, monthlyMicros: 100};
  await f.run();
  f.sample(60_000, 0);
  await f.run();
  f.sample(90_000, 0);
  assert.deepEqual(await f.run(), {route: 'subscription'});
  f.sample(100_000, 100);
  assert.equal((await f.run()).route, 'byok');
  assert.equal(f.calls.length, 2);
});

test('오래된 인증 오류 직후 이전 100% 표본을 재사용할 수 없다', async t => {
  const f = fixture(t);
  f.policy.limits.dailyMicros = 100;
  await f.run();
  f.clock.at++;
  Object.assign(f.observed, {state: 'needs-login', stateAt: base - 100});
  assert.equal((await f.run()).route, 'blocked');
  f.observed.state = 'ok';
  assert.equal((await f.run()).reason, 'stale_observation');
  assert.equal(f.calls.length, 1);
});

test('미래 시각을 보낸 조회가 정상 후속 조회를 영구 차단하지 않는다', async t => {
  const f = fixture(t);
  f.observed.live.readAt += 1e12;
  assert.equal((await f.run()).route, 'blocked');
  f.sample(1000, 25);
  assert.equal((await f.run()).route, 'subscription');
});

test('시계가 하루 앞서 있던 때의 오류 표본이 이후 정상 구독을 stale_observation으로 잠그지 않는다', async t => {
  const f = fixture(t);
  f.observed.state = 'error';
  f.clock.at = base + 86_400_000;
  assert.equal((await f.run()).reason, 'subscription_transient');
  f.observed.state = 'ok';
  f.sample(1000, 25);
  assert.deepEqual(await f.run(), {route: 'subscription'});
  // The same holds for an account already on the member's key, and for a skewed healthy sample.
  const g = fixture(t);
  assert.equal((await g.run()).route, 'byok');
  g.sample(86_400_000, 0, base + 90_000_000);
  assert.equal((await g.run()).recovery, 'confirming_recovery');
  g.sample(2000, 0);
  assert.deepEqual(await g.run(), {route: 'subscription', recovery: 'confirming_recovery'});
  g.sample(40_000, 0);
  assert.deepEqual(await g.run(), {route: 'subscription'});
});

test('소진됐던 주간 창이 빠진 정상 응답은 구독은 열되 복귀 확정으로 세지 않는다', async t => {
  const f = fixture(t);
  await f.run();
  for (const offset of [60_000, 90_000]) {
    f.sample(offset, 0);
    f.observed.live = {readAt: f.clock.at, session: {usedPercent: 0, resetsAt: null}};
    f.observed.codexSnapshot = {primary: {usedPercent: 0, resetsAt: null, windowDurationMins: 300}};
    assert.deepEqual(await f.run(), {route: 'subscription', recovery: 'confirming_recovery'});
  }
  f.sample(100_000, 0);
  assert.equal((await f.run()).recovery, 'confirming_recovery');
  f.sample(130_000, 0);
  assert.deepEqual(await f.run(), {route: 'subscription'});
  assert.equal(f.calls.length, 1);
});

test('라우팅 관찰 초기화는 그 계정의 기록만 지우고 회로와 원장은 그대로 둔다', async t => {
  const f = fixture(t);
  f.policy.limits = {dailyMicros: 100, monthlyMicros: 100};
  await f.run();
  f.sample(60_000, 0);
  f.observed.live = {readAt: f.clock.at, session: {usedPercent: 0, resetsAt: null}};
  f.observed.codexSnapshot = {primary: {usedPercent: 0, resetsAt: null, windowDurationMins: 300}};
  assert.equal((await f.run()).recovery, 'confirming_recovery');
  assert.equal(f.run.engine.resetRoutingState({...scope, accountId: 'other-account'}), false);
  assert.equal(f.run.engine.resetRoutingState({...scope, provider: 'company'}), false);
  assert.equal(f.run.engine.resetRoutingState(null), false);
  assert.equal(f.run.engine.resetRoutingState(scope), true);
  f.clock.at += 1000;
  f.observed.live.readAt = f.clock.at;
  assert.deepEqual(await f.run(), {route: 'subscription'});
  assert.equal(f.run.engine.resetRoutingState(scope), true);
  assert.equal(f.run.engine.resetRoutingState(scope), false);
  assert.deepEqual((await f.budget()).daily, {spentMicros: 5, reservedMicros: 0});
  // A tripped breaker survives the reset.
  f.sample(70_000, 100);
  f.adapter.execute = () => { throw Object.assign(Error(), {status: 402, unbilled: true}); };
  assert.equal((await f.run()).reason, 'payment_required');
  assert.equal(f.run.engine.resetRoutingState(scope), true);
  assert.equal((await f.run()).reason, 'stale_observation');
  f.sample(70_001, 100);
  assert.equal((await f.run()).reason, 'circuit_open');
  f.clock.at = Number.NaN;
  assert.equal(f.run.engine.resetRoutingState(scope), false);
});

test('관찰 초기화 뒤에도 인증 오류 전의 100% 표본으로는 개인 키를 쓰지 않는다', async t => {
  const f = fixture(t);
  f.policy.limits.dailyMicros = 100;
  await f.run();
  f.clock.at = base + 5000;
  f.observed.state = 'needs-login';
  assert.equal((await f.run()).route, 'blocked');
  assert.equal(f.run.engine.resetRoutingState(scope), true);
  f.observed.state = 'ok';
  f.clock.at = base + 6000;
  assert.equal((await f.run()).reason, 'stale_observation');
  f.sample(6001, 100);
  assert.equal((await f.run()).route, 'byok');
  assert.equal(f.calls.length, 2);
});

test('시계가 1초 되돌아가도 인증 오류 전의 100% 표본으로 개인 키를 다시 쓰지 않는다', async t => {
  const f = fixture(t);
  f.policy.limits.dailyMicros = 100;
  assert.equal((await f.run()).route, 'byok');
  f.clock.at = base + 5000;
  f.observed.state = 'needs-login';
  assert.equal((await f.run()).route, 'blocked');
  f.observed.state = 'ok';
  f.clock.at = base + 4000;
  assert.equal((await f.run()).reason, 'stale_observation');
  assert.equal(f.calls.length, 1);
  // The free subscription still opens while the clock is behind the error.
  f.sample(4500, 25);
  assert.deepEqual(await f.run(), {route: 'subscription', recovery: 'confirming_recovery'});
  // Paid use needs a sample read after every time recorded before the jump.
  f.sample(5000, 100);
  assert.equal((await f.run()).reason, 'stale_observation');
  f.sample(5001, 100);
  assert.equal((await f.run()).route, 'byok');
  assert.equal(f.calls.length, 2);
});

test('하루 되돌아간 시계는 메인 프로세스의 관찰 초기화로 유료 경로를 바로 다시 연다', async t => {
  const f = fixture(t);
  f.observed.state = 'error';
  f.clock.at = base + 86_400_000;
  assert.equal((await f.run()).reason, 'subscription_transient');
  f.observed.state = 'ok';
  f.sample(1000, 100);
  assert.equal((await f.run()).reason, 'stale_observation');
  assert.equal(f.calls.length, 0);
  assert.equal(f.run.engine.resetRoutingState(scope), true);
  f.sample(2000, 100);
  assert.equal((await f.run()).route, 'byok');
  assert.equal(f.calls.length, 1);
});

test('다른 유료 요청의 결제 오류가 나면 이미 예약하고 대기 중인 호출도 전송을 보류한다', async t => {
  const f = fixture(t);
  f.policy.limits = {dailyMicros: 100, monthlyMicros: 100};
  const {promise, resolve} = Promise.withResolvers();
  const started = Promise.withResolvers();
  const delayed = f.makeRun({ledger: {...f.ledger, async reserve(opts) {
    const hold = await f.ledger.reserve(opts);
    started.resolve();
    await promise;
    return hold;
  }}});
  let calls = 0;
  f.adapter.execute = () => {
    calls++;
    throw Object.assign(Error(), {code: 'invalid_api_key', unbilled: true});
  };
  const pending = delayed();
  await started.promise;
  assert.equal((await f.run()).reason, 'invalid_key');
  resolve();
  assert.equal((await pending).reason, 'circuit_open');
  assert.equal(calls, 1);
  assert.deepEqual((await f.budget()).daily, {spentMicros: 0, reservedMicros: 0});
});

test('세 공급자가 같은 회원 예산을 공유하고 각자 등록한 키만 받는다', async t => {
  const f = fixture(t);
  const keys = {claude: 'sk-ant-' + 'fictional_for_tests', openai: fakeKey, gemini: 'AIza' + 'x'.repeat(35)};
  f.policy.enabledProviders = Object.keys(keys);
  f.policy.limits = {dailyMicros: 20, monthlyMicros: 20};
  for (const [provider, key] of Object.entries(keys)) f.vault.saveKey(scope.memberId, provider, key);
  const providers = Object.fromEntries(Object.entries(keys).map(([provider, expected]) => [
    provider, {...f.adapter, execute({key}) {
      assert.equal(key, expected);
      return {value: provider, usage: {inputTokens: 3, outputTokens: 1}};
    }}
  ]));
  const run = f.makeRun({providers, readSubscription({provider}) {
    const reset = f.observed.live.weekly.resetsAt;
    return {...f.observed, service: provider === 'openai' ? 'gpt' : provider,
      geminiGroups: [{name: 'Gemini Models', buckets: [{window: 'weekly', remaining_fraction: 0,
        reset_time: new Date(reset).toISOString()}]}]};
  }});
  for (const provider of Object.keys(keys)) {
    assert.deepEqual(await run({provider}), {route: 'byok', value: provider, chargedMicros: 5});
  }
  assert.equal((await run({provider: 'gemini'})).reason, 'daily_budget');
  assert.deepEqual((await f.budget()).monthly, {spentMicros: 15, reservedMicros: 0});
});

test('서울 연말 자정을 넘겨 대기한 예약으로 새해 예산을 이중 사용하지 않는다', async t => {
  const f = fixture(t);
  const cutoff = Date.UTC(2026, 11, 31, 15);
  f.clock.at = cutoff - 1;
  f.observed.live = {readAt: f.clock.at, weekly: {usedPercent: 100, resetsAt: cutoff + 999999}};
  f.policy.limits = {dailyMicros: 10, monthlyMicros: 10};
  f.adapter.execute = () => {
    f.calls.push(f.clock.at);
    return {value: 'ok', usage: maxTokens};
  };
  const run = f.makeRun({notify() { f.clock.at = cutoff; }});
  assert.equal((await run()).reason, 'reservation_period_changed');
  assert.equal(f.calls.length, 0);
  assert.equal((await run()).chargedMicros, 10);
  assert.equal((await run()).reason, 'daily_budget');
  assert.deepEqual(f.calls, [cutoff]);
  assert.deepEqual((await f.budget()).monthly, {spentMicros: 10, reservedMicros: 0});
});

test('토큰 상한을 어긴 어댑터는 실제 비용 전부를 원장에 남기고, 받은 응답은 돌려주며 차단한다', async t => {
  const f = fixture(t);
  f.adapter.execute = () => ({value: 'ok', usage: {inputTokens: 4, outputTokens: 99}});
  // 4 input micros + 99 × 2 output micros = 202 micros, far above the 10-micro hold.
  assert.deepEqual(await f.run(), {route: 'byok', value: 'ok', chargedMicros: 202, meterOverrun: true,
    reason: 'meter_overrun_recorded'});
  assert.equal(f.run.engine.getCircuit(scope), 'meter_overrun');
  assert.deepEqual((await f.budget()).daily, {spentMicros: 202, reservedMicros: 0});
  assert.deepEqual((await f.budget()).monthly, {spentMicros: 202, reservedMicros: 0});
  assert.equal((await f.run()).reason, 'circuit_open');
});

test('토큰 상한 위반과 정산 실패가 겹쳐도 과금된 응답을 버리지 않는다', async t => {
  const f = fixture(t);
  f.adapter.execute = () => ({value: 'paid', usage: {inputTokens: 4, outputTokens: 99}});
  const run = f.makeRun({ledger: {...f.ledger, commit: () => { throw Error(); }}});
  assert.deepEqual(await run(), {route: 'byok', value: 'paid', settlementPending: true,
    reason: 'settlement_pending_after_send', meterOverrun: true});
  assert.equal(f.run.engine.getCircuit(scope), 'meter_overrun');
  assert.equal((await f.budget()).daily.reservedMicros, 10);
});

test('공급자 전송 실패와 부분 사용량 100%가 함께 들어오면 과금하지 않는다', async t => {
  const f = fixture(t);
  f.observed.transportOk = false;
  assert.equal((await f.run()).reason, 'subscription_transient');
  assert.equal(f.calls.length, 0);
});

test('정상 작업 ID의 sk 글자가 키 패턴으로 오인되지 않는다', async t => {
  const f = fixture(t);
  assert.equal((await f.run({requestId: 'task-4321'})).route, 'byok');
});

test('구독이 복귀해도 이미 BYOK로 처리한 요청을 호스트에 다시 넘기지 않는다', async t => {
  const f = fixture(t);
  const requestId = 'paid-before-recovery';
  assert.equal((await f.run({requestId})).route, 'byok');
  f.sample(60_000, 0);
  f.run.engine.recordObservation(scope, f.observed);
  f.sample(90_000, 5);
  assert.deepEqual(await f.makeRun()({requestId}), {route: 'blocked', reason: 'duplicate_request'});
  assert.equal(f.calls.length, 1);
});

test('구독 경로와 유료 경로가 같은 회원 요청의 실행 권한을 동시에 얻을 수 없다', async t => {
  const f = fixture(t);
  const free = f.makeRun({readSubscription: s => ({...f.observed, accountId: s.accountId,
    live: {readAt: base, weekly: {usedPercent: 10, resetsAt: base + 60_000}}})});
  async function race(requestId, paidFirst) {
    const freeRun = () => free({requestId, accountId: 'free-account'});
    const paidRun = () => f.run({requestId});
    const results = await Promise.all(paidFirst ? [paidRun(), freeRun()] : [freeRun(), paidRun()]);
    assert.deepEqual(results.map(r => r.route), [paidFirst ? 'byok' : 'subscription', 'blocked']);
    assert.equal(results[1].reason, 'duplicate_request');
    assert.equal((await freeRun()).reason, 'duplicate_request');
  }
  await race('subscription-first', false);
  await race('byok-first', true);
  assert.equal(f.calls.length, 1);
  assert.equal((await f.budget()).monthly.spentMicros, 5);
});

test('요청 사이에 수신한 조회 오류도 복귀 확인 시간을 다시 시작한다', async t => {
  const f = fixture(t);
  await f.run();
  f.sample(60_000, 0);
  assert.equal(f.run.engine.recordObservation(scope, f.observed), true);
  f.clock.at += 15_000;
  f.run.engine.recordObservation(scope, {...f.observed, state: 'error'});
  f.sample(90_000, 1);
  assert.deepEqual(await f.run(), {route: 'subscription', recovery: 'confirming_recovery'});
  f.sample(120_000, 1);
  assert.deepEqual(await f.run(), {route: 'subscription'});
  assert.equal(f.calls.length, 1);
});

test('비용이나 키 없이 구독 조회를 기록할 수 있다', async t => {
  const f = fixture(t);
  const probe = f.makeRun({vault: null, ledger: null, readPolicy: assert.fail,
    readSubscription: assert.fail, providers: null});
  assert.equal(probe.engine.recordObservation(scope, f.observed), true);
  assert.equal(probe.engine.recordObservation({...scope, provider: 'unknown'}, f.observed), false);
  assert.equal(f.calls.length, 0);
  assert.equal(f.events.length, 0);
});

test('회로 기록 실패 직후 엔진을 다시 만들어도 미확인 전송이 후속 결제를 막는다', async t => {
  const f = fixture(t);
  f.policy.limits.dailyMicros = 100;
  let unavailable = false;
  const run = f.makeRun({controlStore: {transact(slot, mutate) {
    if (unavailable) throw Error('simulated interruption');
    return f.deps.controlStore.transact(slot, mutate);
  }}});
  const original = f.adapter.execute;
  f.adapter.execute = () => {
    unavailable = true;
    throw Object.assign(Error('test only'), {status: 402, unbilled: true});
  };
  assert.equal((await run()).reason, 'payment_required');
  const restarted = f.makeRun();
  assert.equal(restarted.engine.getCircuit(scope), 'interrupted_dispatch');
  assert.equal((await restarted()).reason, 'circuit_open');
  assert.equal((await f.budget()).monthly.reservedMicros, 0);
  f.adapter.execute = original;
  assert.equal(restarted.engine.acknowledgeBillingFix(scope), true);
  assert.equal((await restarted()).route, 'byok');
  assert.equal(f.calls.length, 1);
});

test('동시 전송 중 하나가 끝나도 다른 요청의 미확인 표식은 보존된다', async t => {
  const f = fixture(t);
  f.policy.limits.dailyMicros = 100;
  const started = Promise.withResolvers();
  const finish = Promise.withResolvers();
  const original = f.adapter.execute;
  let count = 0;
  f.adapter.execute = async details => {
    if (++count === 1) {
      started.resolve();
      await finish.promise;
    }
    return original(details);
  };
  const inflight = f.run();
  await started.promise;
  assert.equal((await f.run()).route, 'byok');
  const parallel = f.makeRun();
  assert.equal(parallel.engine.getCircuit(scope), 'interrupted_dispatch');
  assert.equal((await parallel()).reason, 'circuit_open');
  finish.resolve();
  assert.equal((await inflight).route, 'byok');
  assert.equal(parallel.engine.getCircuit(scope), null);
  assert.equal((await parallel()).route, 'byok');
});

test('전송 전에 미결 영수증이 해제되면 옛 예약의 전송 권한도 소멸한다', async t => {
  const f = fixture(t);
  const held = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const run = f.makeRun({ledger: {...f.ledger, async reserve(opts) {
    const result = await f.ledger.reserve(opts);
    held.resolve();
    await resume.promise;
    return result;
  }}});
  const pending = run();
  await held.promise;
  const [receipt] = await f.ledger.listPending(scope);
  assert.equal((await f.ledger.reconcile({...scope, receiptId: receipt.receiptId, unbilled: true})).ok, true);
  resume.resolve();
  assert.deepEqual(await pending, {route: 'blocked', reason: 'reservation_unavailable'});
  f.adapter.execute = details => { f.calls.push(details); return {value: 'ok', usage: maxTokens}; };
  assert.equal((await f.run()).chargedMicros, 10);
  assert.equal((await f.run()).reason, 'daily_budget');
  assert.equal(f.calls.length, 1);
});

test('공급자가 실행 중이면 복구 명령이 그 예산을 먼저 해제하거나 적게 정산할 수 없다', async t => {
  const f = fixture(t);
  const started = Promise.withResolvers();
  const done = Promise.withResolvers();
  f.adapter.execute = async details => {
    f.calls.push(details);
    started.resolve();
    await done.promise;
    return {value: 'ok', usage: maxTokens};
  };
  const active = f.run({requestId: 'in-progress'});
  await started.promise;
  const [receipt] = await f.ledger.listPending(scope);
  for (const adjustment of [{unbilled: true}, {usage: {inputTokens: 0, outputTokens: 0}}]) {
    const result = await f.ledger.reconcile({...scope, receiptId: receipt.receiptId, ...adjustment});
    assert.deepEqual(result, {ok: false, reason: 'dispatch_in_progress'});
  }
  assert.equal((await f.ledger.release({...scope, requestId: 'in-progress'})).ok, false);
  assert.equal((await f.run()).reason, 'daily_budget');
  done.resolve();
  assert.equal((await active).chargedMicros, 10);
  assert.equal(f.calls.length, 1);
});

test('정산 실패 후 원래 작업 ID가 없어도 영수증으로 전액 추정 정산할 수 있다', async t => {
  const f = fixture(t);
  const run = f.makeRun({ledger: {...f.ledger, commit() { throw Error('store not ready'); }}});
  assert.deepEqual(await run({requestId: 'private-original-id'}),
    {route: 'byok', value: 'answer', settlementPending: true, reason: 'settlement_pending_after_send'});
  const [receipt] = await f.ledger.listPending(scope);
  assert.ok(!JSON.stringify(receipt).includes('private-original-id'));
  assert.deepEqual(await f.ledger.reconcile({...scope, receiptId: receipt.receiptId}),
    {ok: true, chargedMicros: 10, estimatedAtCeiling: true});
  assert.deepEqual(await f.ledger.listPending(scope), []);
  assert.equal((await f.run()).reason, 'daily_budget');
  assert.equal(f.calls.length, 1);
});

test('[P1-1] SQLite 정산 쓰기가 실패해도 돈 낸 답을 돌려주고, 같은 요청은 다시 보내지 않으며 영수증으로 정산한다', async t => {
  const f = fixture(t);
  f.db.exec(`CREATE TEMP TRIGGER fail_settle BEFORE UPDATE ON solio_byok_receipt
    WHEN json_extract(NEW.body,'$.status')='committed' BEGIN SELECT RAISE(ABORT,'disk full'); END`);
  const requestId = 'paid-but-unrecorded';
  assert.deepEqual(await f.run({requestId}),
    {route: 'byok', value: 'answer', settlementPending: true, reason: 'settlement_pending_after_send'});
  assert.equal(f.calls.length, 1);
  assert.deepEqual((await f.budget()).daily, {spentMicros: 0, reservedMicros: 10});
  assert.equal((await f.run({requestId})).reason, 'duplicate_request');
  assert.equal(f.calls.length, 1);
  f.db.exec('DROP TRIGGER fail_settle');
  const [receipt] = await f.ledger.listPending(scope);
  assert.equal((await f.ledger.reconcile({...scope, receiptId: receipt.receiptId})).chargedMicros, 10);
  assert.deepEqual((await f.budget()).daily, {spentMicros: 10, reservedMicros: 0});
});

test('[P1-2] 토큰 상한 초과는 SQLite 원장에 예약액 200이 아니라 실제 비용 5,100을 남기고 답을 돌려준다', async t => {
  const f = fixture(t);
  f.policy.limits = {dailyMicros: 1000, monthlyMicros: 1000};
  // 100 × 1 + 50 × 2 = 200 micros held. The provider then bills 100 × 1 + 2,500 × 2 = 5,100.
  f.adapter.prepare = payload => ({request: {prompt: payload}, maxTokens: {inputTokens: 100, outputTokens: 50}, rates});
  f.adapter.execute = () => ({value: 'paid answer', usage: {inputTokens: 100, outputTokens: 2500}});
  assert.deepEqual(await f.run(), {route: 'byok', value: 'paid answer', chargedMicros: 5100, meterOverrun: true,
    reason: 'meter_overrun_recorded'});
  const row = f.db.prepare("SELECT amount, spent, held, phase FROM solio_byok_receipt WHERE phase!='subscription'").get();
  assert.deepEqual({...row}, {amount: 200, spent: 5100, held: 0, phase: 'committed'});
  assert.deepEqual((await f.budget()).daily, {spentMicros: 5100, reservedMicros: 0});
  assert.deepEqual(await f.ledger.listPending(scope), []);
  assert.equal(f.run.engine.getCircuit(scope), 'meter_overrun');
});

test('[P1-3] 요금제를 올려 6일 남은 주간 창보다 먼저 정상이 되면 바로 구독으로 보내고 90초 간격 질문으로 복귀를 확정한다', async t => {
  const f = fixture(t);
  f.policy.limits = {dailyMicros: 100, monthlyMicros: 100};
  const oldReset = base + 6 * 86_400_000;
  f.sample(0, 100, oldReset);
  assert.equal((await f.run()).route, 'byok');
  const routes = [];
  for (let i = 1; i <= 4; i++) {
    f.sample(i * 90_000, 0, oldReset);
    routes.push(await f.run());
  }
  assert.deepEqual(routes, [{route: 'subscription', recovery: 'confirming_recovery'},
    {route: 'subscription'}, {route: 'subscription'}, {route: 'subscription'}]);
  assert.equal(f.calls.length, 1);
  // Paid use needs a fresh exhausted sample after recovery.
  f.sample(400_000, 100, oldReset);
  assert.equal((await f.run()).route, 'byok');
  assert.equal(f.calls.length, 2);
});

test('[P1-3] 시계가 뒤로 가도 정상 구독은 열리고 개인 키는 되돌리기 전 표본으로 다시 쓰지 않는다', async t => {
  const f = fixture(t);
  f.policy.limits = {dailyMicros: 100, monthlyMicros: 100};
  const reset = base + 3 * 86_400_000;
  f.sample(10_000, 100, reset);
  assert.equal((await f.run()).route, 'byok');
  const stale = structuredClone({live: f.observed.live, codexSnapshot: f.observed.codexSnapshot});
  // The PC clock moves five seconds back; a healthy subscription must not stay locked.
  f.sample(5_000, 0, reset);
  assert.deepEqual(await f.run(), {route: 'subscription', recovery: 'confirming_recovery'});
  // Replaying the exhausted sample read before the correction cannot open paid use again.
  Object.assign(f.observed, stale);
  f.clock.at = base + 12_000;
  assert.equal((await f.run()).reason, 'stale_observation');
  assert.equal(f.calls.length, 1);
});
