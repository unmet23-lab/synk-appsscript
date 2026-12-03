'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {createAiSubscriptions} = require('../src/ai-subscriptions.cjs');
const {publishBoardRead, subscriptionTextEnv} = require('../src/byok-fallback-subscription-text.cjs');

const now = Date.parse('2026-12-03T00:00:00Z');
const input = {provider:'claude', accountId:'a-sample', requestId:'one', text:'--tools 입력을 그대로 설명해 줘'};
function fixture(t, route) {
  const calls = [];
  const app = createAiSubscriptions({root:__dirname, env:{}, now:() => now,
    spawn:() => {throw Error('unexpected child');}, fetch:() => {throw Error('unexpected network');}});
  t.after(() => app.dispose());
  const context = {
    memberId:'fixtureuser', isCurrent:() => true,
    readObservation:async scope => ({...scope, service:'claude', source:'auto', state:'ok', transportOk:true,
      live:{readAt:now, weekly:{usedPercent:10, resetsAt:now + 100_000}}}),
    recordObservation:(_scope, sample) => {calls.push(['observe',sample.state]); return true;},
    runFallback:args => {calls.push(['route',args.payload.text]); return route;},
    runSubscription:args => {calls.push(['subscription',args.text]); return '구독 답변';},
  };
  return {calls, context, ask:() => app.askText(input, context)};
}

test('설치판의 구독 단발 진입점이 명령처럼 보이는 본문도 글 그대로 구독에 한 번 전달한다', async t => {
  const f = fixture(t, {route:'subscription'});
  assert.deepEqual(await f.ask(), {ok:true, route:'subscription', value:'구독 답변'});
  assert.deepEqual(f.calls, [['observe','ok'],['route',input.text],['subscription',input.text]]);
});

test('유료 경로의 결과를 받으면 같은 요청을 구독으로 다시 전송하지 않는다', async t => {
  const f = fixture(t, {route:'byok', value:'키 답변', chargedMicros:5});
  assert.deepEqual(await f.ask(), {ok:true, route:'byok', value:'키 답변', chargedMicros:5});
  assert.deepEqual(f.calls.map(c => c[0]), ['observe','route']);
});

test('회로가 열렸거나 구독 복귀를 확인하는 동안에는 구독 우회 송신도 하지 않는다', async t => {
  for (const reason of ['circuit_open','confirming_recovery']) {
    const f = fixture(t, {route:'blocked', reason});
    assert.deepEqual(await f.ask(), {ok:false, code:reason});
    assert.deepEqual(f.calls.map(c => c[0]), ['observe','route']);
  }
});

test('관측 해석 실패는 이전 정상 표본 사이에 오류로 남기고 원문 오류는 내보내지 않는다', async t => {
  const f = fixture(t, {route:'subscription'});
  f.context.readObservation = () => {throw Error('sk-' + 'sensitive-fixture');};
  assert.deepEqual(await f.ask(), {ok:false, code:'SUBSCRIPTION_FAILED'});
  assert.deepEqual(f.calls, [['observe','error']]);
});

test('관측 중 회원이 바뀌면 새 회원에게 상태를 적거나 원문을 보내지 않는다', async t => {
  const f = fixture(t, {route:'subscription'});
  const read = f.context.readObservation;
  let current = true;
  f.context.isCurrent = () => current;
  f.context.readObservation = async scope => {current = false; return read(scope);};
  assert.deepEqual(await f.ask(), {ok:false, code:'AUTH_CHANGED'});
  assert.deepEqual(f.calls, []);
});

test('구독판의 새 조회는 예전 계정 메일과 맞지 않으면 원본 버킷과 무관하게 로그인 변경으로 기록한다', () => {
  let recorded;
  const ctx = {memberId:'fixtureuser', isCurrent:() => true, recordObservation:(_scope, observation) => {recorded=observation;}};
  const row = {id:'a-sample', source:'auto', service:'gemini', email:'one@example.invalid'};
  publishBoardRead(ctx, row, {state:'ok',email:'other@example.invalid',byok:{transportOk:true}}, () => now);
  assert.equal(recorded.state,'elsewhere');
  assert.equal(recorded.live,undefined);
});

test('구독 자식 환경에는 공급자 자격과 API 우회 설정을 상속하지 않는다', () => {
  const env={Path:'C:/tools',HOME:'C:/Users/test'};
  const poisoned={...env, OpEnAi_ApI_KeY:'a',google_api_key:'b',GOOGLE_GENAI_USE_VERTEXAI:'yes',AGY_API_KEY:'c',
    GEMINI_API_KEY:'d',ANTHROPIC_CUSTOM_HEADERS:'e',CODEX_HOME:'other',CLAUDE_CONFIG_DIR:'other',AZURE_OPENAI_ENDPOINT:'f'};
  assert.deepEqual(subscriptionTextEnv(poisoned), env);
});

test('[P2-1] 구독 답과 유료 답의 일반 낱말은 진단용 가림으로 깨지지 않고 실제 키 모양만 가린다', async t => {
  const prose = 'risk-management 체계, SK-Hynix 실적, Bearer authentication 흐름';
  const key = 'sk-' + 'ant-' + 'api03-' + 'Zq9'.repeat(12);
  const sub = fixture(t, {route:'subscription'});
  sub.context.runSubscription = () => prose + ' ' + key;
  assert.deepEqual(await sub.ask(), {ok:true, route:'subscription', value:prose + ' [REDACTED]'});
  const paid = fixture(t, {route:'byok', value:prose, chargedMicros:7});
  assert.deepEqual(await paid.ask(), {ok:true, route:'byok', value:prose, chargedMicros:7});
});

test('[P2-5] 정산이 밀린 유료 답과 상한 초과 정산은 화면에 필요한 값을 그대로 옮긴다', async t => {
  const pending = fixture(t, {route:'byok', value:'돈 낸 답', settlementPending:true, reason:'settlement_pending_after_send'});
  assert.deepEqual(await pending.ask(), {ok:true, route:'byok', value:'돈 낸 답', settlementPending:true,
    reason:'settlement_pending_after_send'});
  const overrun = fixture(t, {route:'byok', value:'답', chargedMicros:5100, meterOverrun:true, reason:'meter_overrun_recorded'});
  assert.deepEqual(await overrun.ask(), {ok:true, route:'byok', value:'답', chargedMicros:5100, meterOverrun:true,
    reason:'meter_overrun_recorded'});
  const ceiling = fixture(t, {route:'byok', value:'답', chargedMicros:10, estimatedAtCeiling:true});
  assert.deepEqual(await ceiling.ask(), {ok:true, route:'byok', value:'답', chargedMicros:10, estimatedAtCeiling:true});
  const lost = fixture(t, {route:'blocked', reason:'settlement_pending_after_send', settlementPending:true});
  assert.deepEqual(await lost.ask(), {ok:false, code:'settlement_pending_after_send', settlementPending:true});
  const empty = fixture(t, {route:'byok', value:'  ', chargedMicros:9});
  assert.deepEqual(await empty.ask(), {ok:false, code:'SUBSCRIPTION_FAILED', chargedMicros:9});
});
