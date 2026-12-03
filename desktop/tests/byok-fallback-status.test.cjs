'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {normalizeSubscriptionStatus} = require('../src/byok-fallback-status.cjs');
const {parseClaudeUsage, codexWindows, parseAgyUsage} = require('../src/subscription-common.cjs');

const NOW = Date.parse('2026-12-03T00:00:00Z');
const RESET = NOW + 5 * 60 * 60_000;
const WEEK = NOW + 7 * 24 * 60 * 60_000;
const service = {claude: 'claude', openai: 'gpt', gemini: 'gemini'};
const quota = (usedPercent, resetsAt = RESET) => ({usedPercent, resetsAt});

function read(provider, live, extra = {}, now = NOW, options = {}) {
  const observation = {service: service[provider], source: 'auto', transportOk: true, state: 'ok', live: {readAt: NOW, ...live}, ...extra};
  return normalizeSubscriptionStatus({provider, observation, now, ...options});
}

function gemini(left, otherLeft = 1, resetTime = new Date(WEEK).toISOString()) {
  const bucket = remaining_fraction => ({window: 'weekly', remaining_fraction, reset_time: resetTime});
  const groups = [
    {name: 'Claude and GPT models', buckets: [bucket(otherLeft)]},
    {name: 'Gemini Models', buckets: [bucket(left)]},
  ];
  const raw = {status: 'SUCCESS', command: {data: {groups}}};
  return {live: parseAgyUsage(JSON.stringify(raw)), geminiGroups: groups};
}

test('Claude 주간 한도에 걸렸다는 공식 문장의 기존 해석 결과를 읽는다', () => {
  const live = parseClaudeUsage("You've hit your weekly limit · resets Dec 8, 10am", new Date(NOW));
  const result = read('claude', live);
  assert.deepEqual(result, {kind: 'exhausted', observedAt: NOW, resetAt: live.weekly.resetsAt});
});

test('두 구독 창의 한도를 모두 소진하면 마지막에 풀리는 시각을 돌려준다', () => {
  const result = read('claude', {session: quota(100), weekly: quota(100, WEEK)});
  assert.equal(result.resetAt, WEEK);
});

test('주간 창의 사용량이 남아 있어도 소진된 세션 창을 감지한다', () => {
  assert.equal(read('claude', {session: quota(100), weekly: quota(60, WEEK)}).resetAt, RESET);
});

test('Claude가 알려 준 만료된 로그인과 이전 100% 창이 공존하면 인증이 우선한다', () => {
  assert.equal(read('claude', {weekly: quota(100)}, {loginUntil: NOW}).kind, 'auth');
});

test('기존 Codex 주간 창의 초 단위 초기화 시각이 기존 parser를 거쳐 밀리초로 보존된다', () => {
  const windows = codexWindows({primary: {usedPercent: 100, resetsAt: WEEK / 1000, windowDurationMins: 10080}}, NOW);
  assert.deepEqual(read('openai', windows), {kind: 'exhausted', observedAt: NOW, resetAt: WEEK});
});

test('한도 도달 표시와 수치가 어긋난 Codex 조회로 구독 정상 복귀를 증명할 수 없다', () => {
  assert.equal(read('openai', {session: quota(10), reached: 'weekly'}).kind, 'unknown');
});

test('Codex의 아직 시작하지 않은 빈 창은 재설정 시각 없이 정상이다', () => {
  assert.deepEqual(read('openai', {session: quota(0, null)}), {kind: 'healthy', observedAt: NOW, resetAt: null});
});

test('기존 Codex 판독기가 null·공백·false를 0%로 표시해도 주간 구독 복귀를 허용하지 않는다', () => {
  for (const usedPercent of [null, '', ' ', false, '0']) {
    const raw = {primary: {usedPercent, windowDurationMins: 10080, resetsAt: null}};
    const live = codexWindows(raw, NOW);
    assert.equal(live.weekly.usedPercent, 0);
    assert.equal(read('openai', live, {codexSnapshot: raw}, NOW, {requiredWindows: ['weekly']}).kind, 'unknown');
  }
});

test('복귀 근거로 쓰는 Codex 0% 창에 원본이 없으면 기다리고, 확인된 숫자 0이면 복귀한다', () => {
  const raw = {primary: {usedPercent: 0, windowDurationMins: 10080, resetsAt: WEEK / 1000}};
  const live = codexWindows(raw, NOW);
  const recovery = {requiredWindows: ['weekly']};
  assert.equal(live.weekly.resetsAt, null);
  assert.equal(read('openai', live, {}, NOW, recovery).kind, 'unknown');
  assert.equal(read('openai', live, {codexSnapshot: raw}, NOW, recovery).kind, 'healthy');
});

test('primary와 secondary가 어느 순서든 기간으로 세션과 주간 창의 원본을 가른다', () => {
  const weekly = {usedPercent: 35, windowDurationMins: 10080, resetsAt: WEEK / 1000};
  const session = {usedPercent: 0, windowDurationMins: 300, resetsAt: RESET / 1000};
  for (const raw of [{primary: weekly, secondary: session}, {primary: session, secondary: weekly}]) {
    const live = codexWindows(raw, NOW);
    assert.equal(read('openai', live, {codexSnapshot: raw}, NOW, {requiredWindows: ['session', 'weekly']}).kind, 'healthy');
    assert.equal(read('openai', live, {}, NOW, {requiredWindows: ['weekly']}).kind, 'healthy');
  }
});

test('Codex 원본과 표시의 사용률, 기간 또는 재설정 시각이 어긋나면 확인한 소진도 거부한다', () => {
  const raw = {primary: {usedPercent: 100, windowDurationMins: 300, resetsAt: RESET / 1000}};
  const live = codexWindows(raw, NOW);
  assert.equal(read('openai', live, {codexSnapshot: raw}).kind, 'exhausted');
  for (const change of [{usedPercent: 99}, {windowMins: 10080}, {resetsAt: RESET + 1}]) {
    const altered = {...live, session: {...live.session, ...change}};
    assert.equal(read('openai', altered, {codexSnapshot: raw}).kind, 'unknown');
  }
});

test('Codex의 원본 창 누락, 두 주간 창, 잘못된 다른 창은 유료 소진 증거를 무효화한다', () => {
  const weekly = {usedPercent: 100, windowDurationMins: 10080, resetsAt: WEEK / 1000};
  const live = codexWindows({primary: weekly}, NOW);
  for (const raw of [null, {}, {primary: weekly, secondary: {...weekly}},
    {primary: weekly, secondary: {usedPercent: null, windowDurationMins: 300, resetsAt: RESET / 1000}}]) {
    assert.equal(read('openai', live, {codexSnapshot: raw}).kind, 'unknown');
  }
});

test('구독 창이 정상이면 크레딧 소진이나 다른 모델 사용량을 전환 근거로 삼지 않는다', () => {
  assert.equal(read('claude', {weekly: quota(65), credits: 0, resets: {count: 0}, models: [quota(100)]}).kind, 'healthy');
});

test('Gemini 실제 원본의 정확한 0과 계정판 출력이 같은 주간 창을 가리킨다', () => {
  const {live, geminiGroups} = gemini(0);
  assert.deepEqual(read('gemini', live, {geminiGroups}), {kind: 'exhausted', observedAt: NOW, resetAt: WEEK});
});

test('기존 Gemini 표시용 파서가 자동 보정한 2월 30일은 유료 실행을 허용하지 않는다', () => {
  const {live, geminiGroups} = gemini(0, 1, '2027-02-30T00:00:00Z');
  assert.equal(live.weekly.resetsAt, Date.parse('2027-03-02T00:00:00Z'));
  assert.equal(read('gemini', live, {geminiGroups}).kind, 'unknown');
});

test('윤일, 소수초, UTC 날짜 경계를 넘는 양수와 음수 오프셋은 실제 밀리초로 읽는다', () => {
  for (const [source, utc] of [
    ['2028-02-29T00:01:02.123456789+09:00', '2028-02-28T15:01:02.123Z'],
    ['2028-02-29T23:45:00.7-05:30', '2028-03-01T05:15:00.700Z'],
    ['2400-02-29t12:00:00z', '2400-02-29T12:00:00Z'],
  ]) {
    const {live, geminiGroups} = gemini(0, 1, source);
    assert.deepEqual(read('gemini', live, {geminiGroups}), {kind: 'exhausted', observedAt: NOW, resetAt: Date.parse(utc)});
  }
});

test('세기 평년의 윤일, 잘못된 시각이나 오프셋, RFC3339 외의 입력은 재설정 근거에서 제외한다', () => {
  for (const source of [
    '2100-02-29T00:00:00Z', '2027-04-31T00:00:00+09:00', '2027-12-03T24:00:00Z',
    '2027-12-03T12:00:00+24:00', '2027-12-03T12:00:00-01:60', '2027-12-03T12:60:00Z',
    '2027-12-03T12:00:00', '2027-12-03 12:00:00Z', '2027-12-03T12:00:00Z\n',
  ]) {
    const {live, geminiGroups} = gemini(0, 1, source);
    assert.equal(read('gemini', live, {geminiGroups}).kind, 'unknown', source);
  }
});

test('빈 Gemini 창도 원본 날짜가 깨졌으면 구독 복귀의 근거가 되지 않는다', () => {
  const {live, geminiGroups} = gemini(1, 1, '2027-04-31T00:00:00Z');
  assert.equal(live.weekly.resetsAt, null);
  assert.equal(read('gemini', live, {geminiGroups}, NOW, {requiredWindows: ['weekly']}).kind, 'unknown');
});

test('Gemini에서 100%로 반올림한 양의 잔량은 소진으로 판정하지 않는다', () => {
  const {live, geminiGroups} = gemini(0.0004);
  assert.equal(live.weekly.usedPercent, 100);
  assert.equal(read('gemini', live, {geminiGroups}).kind, 'healthy');
});

test('Gemini 구독의 다른 모델 그룹이 소진되어도 Gemini 본인 키는 쓰지 않는다', () => {
  const {live, geminiGroups} = gemini(0.1, 0);
  assert.equal(read('gemini', live, {geminiGroups}).kind, 'healthy');
});

test('Gemini의 원본 그룹이 없으면 화면에서 100%로 보이는 것만으로 결제하지 않는다', () => {
  assert.equal(read('gemini', gemini(0).live).kind, 'unknown');
});

test('Gemini 표시와 원본 버킷 시각이 다른 두 응답은 합치지 않는다', () => {
  const {live, geminiGroups} = gemini(0);
  live.weekly.resetsAt += 1;
  assert.equal(read('gemini', live, {geminiGroups}).kind, 'unknown');
});

test('Gemini 그룹이 명시되지 않았을 때 첫 그룹을 유료 라우팅의 근거로 사용하지 않는다', () => {
  const {live, geminiGroups} = gemini(0);
  assert.equal(read('gemini', live, {geminiGroups: geminiGroups.slice(0, 1)}).kind, 'unknown');
});

test('같은 이름의 Gemini 그룹이 여럿이면 어느 구독 한도인지 판단을 보류한다', () => {
  const {live, geminiGroups} = gemini(0);
  geminiGroups.push(geminiGroups[1]);
  assert.equal(read('gemini', live, {geminiGroups}).kind, 'unknown');
});

test('수동 기입 계정 행의 100%는 측정값으로 쓸 수 없다', () => {
  assert.equal(read('claude', {weekly: quota(100)}, {source: 'manual'}).kind, 'unknown');
});

test('OpenAI를 요청한 곳에 Claude 구독 조회를 전달하면 거부한다', () => {
  assert.equal(read('openai', {weekly: quota(100)}, {service: 'claude'}).kind, 'unknown');
});

test('서비스 식별자가 빠진 직접 조회 결과는 공급자 근거가 없다', () => {
  assert.equal(read('openai', {weekly: quota(100)}, {service: undefined}).kind, 'unknown');
});

test('마지막 성공 때의 사용량이 남아도 새 needs-login 상태가 우선한다', () => {
  assert.deepEqual(read('openai', {weekly: quota(100)}, {state: 'needs-login', stateAt: NOW}), {
    kind: 'auth', observedAt: NOW, resetAt: null,
  });
});

test('조회 시각 초과로 원래 계정판이 직전 사용량을 보존해도 소진으로 넘기지 않는다', () => {
  assert.equal(read('claude', {weekly: quota(100)}, {state: 'error', stateMessage: 'timeout'}).kind, 'transient');
});

test('Gemini elsewhere는 저장된 사용량이 아무리 최근이어도 현재 로그인으로 인정하지 않는다', () => {
  const {live, geminiGroups} = gemini(0);
  assert.equal(read('gemini', live, {state: 'elsewhere', geminiGroups}).kind, 'auth');
});

test('일반 HTTP 429와 예전 주간 사용량의 결합은 유료 라우팅 근거가 아니다', () => {
  assert.equal(read('openai', {weekly: quota(100)}, {httpStatus: 429}).kind, 'transient');
});

test('구조화된 인증 만료는 캐시에 남은 한도 소진보다 우선한다', () => {
  assert.equal(read('claude', {weekly: quota(100)}, {error: {code: 'token_expired'}}).kind, 'auth');
});

test('일시 장애의 HTTP statusCode나 네트워크 오류 코드가 포함된 조회도 결제를 막는다', () => {
  assert.equal(read('openai', {weekly: quota(100)}, {statusCode: 502}).kind, 'transient');
  assert.equal(read('openai', {weekly: quota(100)}, {code: 'ECONNRESET'}).kind, 'transient');
});

test('HTTP 래퍼에 200이 남아도 내부의 실제 401 응답을 놓치지 않는다', () => {
  assert.equal(read('claude', {weekly: quota(100)}, {status: 200, error: {status: 401}}).kind, 'auth');
});

test('60초가 지난 캐시를 재조회처럼 제출해도 결제를 시작하지 않는다', () => {
  assert.equal(read('claude', {weekly: quota(100), readAt: NOW - 60_001}, {stateAt: NOW}).kind, 'unknown');
});

test('시계가 뒤로 이동해 미래가 된 조회 결과를 복귀 근거로 쓰지 않는다', () => {
  assert.equal(read('claude', {weekly: quota(0), readAt: NOW + 1}).kind, 'unknown');
});

test('재설정 순간에 지난 소진 표본은 자동 결제도 정상 복귀도 허용하지 않는다', () => {
  assert.equal(read('claude', {weekly: quota(100, NOW)}).kind, 'unknown');
});

test('시각 미상의 소진과 회원이 입력한 재설정 요일만으로는 결제하지 않는다', () => {
  assert.equal(read('claude', {weekly: quota(100, null)}, {resetDay: 5}).kind, 'unknown');
});

test('빈 계정과 요금제 메모로 소진이나 정상 복귀를 추측하지 않는다', () => {
  assert.equal(read('claude', {}, {usedUpAt: NOW, stateMessage: 'limit exceeded'}).kind, 'unknown');
});

test('문자열 백분율, NaN, 범위 밖 숫자 및 무한 사용량은 결제 근거가 아니다', () => {
  for (const value of ['100', NaN, -1, 101, Infinity, null]) {
    assert.equal(read('openai', {weekly: quota(value)}).kind, 'unknown');
  }
});

test('표본의 오류 원문이나 메일 주소가 판정 결과에 보존되지 않는다', () => {
  const result = read('openai', {}, {state: 'error', error: {message: 'synthetic-secret'}, email: 'private@example.invalid'});
  assert.deepEqual(result, {kind: 'transient', observedAt: null, resetAt: null});
});

test('함께 소진된 세션과 주간 창의 이름을 복귀 판단용으로 돌려준다', () => {
  const result = read('claude', {weekly: quota(100, WEEK), session: quota(100)}, {}, NOW, {includeWindows: true});
  assert.deepEqual(result.exhaustedWindows, ['session', 'weekly']);
});

test('주간 한도 소진 뒤 세션 창만 정상인 Codex 조회로 복귀하지 않는다', () => {
  const live = {session: quota(0, null), weekly: null};
  assert.equal(read('openai', live, {}, NOW, {requiredWindows: ['weekly']}).kind, 'unknown');
  assert.equal(read('openai', {...live, weekly: quota(15, WEEK)}, {}, NOW, {requiredWindows: ['weekly']}).kind, 'healthy');
});

test('첫 소진 창이 빠진 동안 다른 창이 실제로 소진되면 새 소진 창을 함께 추적할 수 있다', () => {
  const options = {requiredWindows: ['session'], includeWindows: true};
  const result = read('claude', {weekly: quota(100)}, {}, NOW, options);
  assert.equal(result.kind, 'exhausted');
  assert.deepEqual(result.exhaustedWindows, ['weekly']);
  assert.equal(read('claude', {weekly: quota(1)}, {}, NOW, {requiredWindows: ['session', 'weekly']}).kind, 'unknown');
});

test('Gemini 주간 창의 소진과 복귀에도 같은 창 이름을 사용한다', () => {
  const current = gemini(0);
  const result = read('gemini', current.live, {geminiGroups: current.geminiGroups}, NOW, {includeWindows: true});
  assert.deepEqual(result.exhaustedWindows, ['weekly']);
  const recovered = gemini(1);
  const extra = {geminiGroups: recovered.geminiGroups};
  assert.equal(read('gemini', recovered.live, extra, NOW, {requiredWindows: ['weekly']}).kind, 'healthy');
  assert.equal(read('gemini', recovered.live, extra, NOW, {requiredWindows: ['session']}).kind, 'unknown');
});

test('CLI 종료 성공을 검증하지 못한 부분 응답은 100%를 담아도 유료 증거가 아니다', () => {
  assert.equal(read('claude', {weekly: quota(100)}, {transportOk: false}).kind, 'transient');
  assert.equal(read('claude', {weekly: quota(100)}, {transportOk: undefined}).kind, 'unknown');
});
