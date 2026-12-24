'use strict';
// 오푸스 워커 무료 API 크레딧 3단계(2026-12-06) — tools/lib/오푸스워커크레딧.js와 tools/오푸스워커.js의 이 PC 실행.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const 크레딧 = require('../tools/lib/오푸스워커크레딧.js');
const 오푸스 = require('../tools/오푸스워커.js');

const 워커 = path.join(__dirname, '..', 'tools', '오푸스워커.js');
const 하루 = 24 * 3600 * 1000;
const 방 = (t, 이름 = 'x') => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `synk-credit-${이름}-`)); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const 지역날 = (더할일 = 0, 기준 = new Date()) => { const d = new Date(기준.getFullYear(), 기준.getMonth(), 기준.getDate() + 더할일); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const kst날 = (더할일 = 0, 기준 = new Date()) => new Date(기준.getTime() + 9 * 3600 * 1000 + 더할일 * 하루).toISOString().slice(0, 10);
const 키값 = 끝 => `sk-ant-api03-test-${끝}`;

/** 키 목록 판 — 키들: [{ 이름, 끝, 만료더할일, ...덮기 }]. 한도키는 늘 하나 둔다(쓰이면 안 된다). */
function 키판(t, 키들, { 위 = {}, 한도키 = true, 프로모 = null } = {}) {
  const d = 방(t, 'keys');
  const 항목 = 키들.map(k => {
    const 파일 = `${k.이름}.txt`;
    fs.writeFileSync(path.join(d, 파일), `${키값(k.끝 || k.이름)}\n`);
    const { 끝, 만료더할일, ...덮기 } = k;
    return { 이름: k.이름, 키파일: 파일, 갱신일: null, 만료일: 만료더할일 == null ? null : 지역날(만료더할일), 결제수단없음확인: kst날(0), 키지문: 크레딧.키지문계산(키값(끝 || k.이름)), ...덮기 };
  });
  fs.writeFileSync(path.join(d, 'card.txt'), `${키값('card')}\n`);
  const 프로모항목 = 프로모 && 프로모.map(k => {
    if (k == null) return k;
    const 파일 = '키파일' in k ? k.키파일 : `${k.이름}.txt`;
    if (!('키파일' in k)) fs.writeFileSync(path.join(d, 파일), `${키값(k.끝 || k.이름)}
`);
    const { 끝, 만료더할일 = 5, ...덮기 } = k;
    return { 이름: k.이름, 키파일: 파일, 만료일: 만료더할일 == null ? undefined : 지역날(만료더할일), 자동충전꺼짐확인: kst날(0), 구매잔액0확인: kst날(0),
      한도USD: 100, 한도시작: new Date(Date.now() - 하루).toISOString(), 키지문: 크레딧.키지문계산(키값(끝 || k.이름)), ...덮기 };
  });
  const 목록 = { ...위, 키: 항목, ...(프로모항목 ? { 프로모소진키: 프로모항목 } : {}), ...(한도키 ? { 한도키: [{ 이름: 'card', 키파일: 'card.txt', 갱신일: null, 한도USD: 50, 결제수단없음확인: kst날(0), 키지문: 크레딧.키지문계산(키값('card')) }] } : {}) };
  fs.writeFileSync(path.join(d, '목록.json'), JSON.stringify(목록));
  const 경로 = { 목록경로: path.join(d, '목록.json'), 상태경로: path.join(d, '상태.json'), 기록경로: path.join(d, '기록.jsonl') };
  return { d, 경로, env: { SYNK_CLAUDE_KEYS: 경로.목록경로, SYNK_CLAUDE_KEY_STATE: 경로.상태경로, SYNK_CLAUDE_KEY_LEDGER: 경로.기록경로, NODE_TEST_CONTEXT: 'child' },
    상태: () => (fs.existsSync(경로.상태경로) ? JSON.parse(fs.readFileSync(경로.상태경로, 'utf8')) : {}),
    기록: () => (fs.existsSync(경로.기록경로) ? fs.readFileSync(경로.기록경로, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : []) };
}

// ── 순수 함수 ─────────────────────────────────────────────────────────
test('키지문계산 · 가리기 — 지문은 SHA-256 앞 16자, 키 원문은 어떤 꼴이든 가린다', () => {
  assert.equal(크레딧.키지문계산('abc'), 'ba7816bf8f01cfea');
  assert.equal(크레딧.가리기('x sk-ant-api03-AbC_d-9 y'), 'x [REDACTED] y');
  assert.equal(크레딧.가리기('값 secret-value 끝', ['secret-value']), '값 [REDACTED] 끝');
});

test('시험 격리 — node --test 안에서는 세 경로가 모두 있어야 열고, SYNK_CLAUDE_BIN만 있으면 빈 목록이다', () => {
  assert.equal(크레딧.크레딧경로({ NODE_TEST_CONTEXT: 'child' }), null);
  assert.equal(크레딧.크레딧경로({ NODE_TEST_CONTEXT: 'child', SYNK_CLAUDE_KEYS: '/a', SYNK_CLAUDE_KEY_STATE: '/b' }), null);
  assert.ok(process.env.NODE_TEST_CONTEXT, 'node --test 안에서 돌아야 한다');
  // 넘긴 env에 시험 표시가 없어도 이 프로세스가 시험 안이면 막는다(원격 시험은 env를 따로 만든다).
  assert.equal(크레딧.크레딧경로({ SYNK_CLAUDE_BIN: '/fake.js' }), null);
  assert.equal(크레딧.크레딧경로({}), null);
  const 풀 = 크레딧.무료키후보조회({ SYNK_CLAUDE_BIN: '/fake.js' });
  assert.deepEqual([풀.사용, 풀.임박, 풀.나머지], [false, [], []]);
  assert.deepEqual(Object.keys(크레딧.크레딧경로({ NODE_TEST_CONTEXT: '1', SYNK_CLAUDE_KEYS: '/a', SYNK_CLAUDE_KEY_STATE: '/b', SYNK_CLAUDE_KEY_LEDGER: '/c' })), ['목록경로', '상태경로', '기록경로']);
});

test('무료키후보조회 — 한도키 · 한도USD · 결제수단있음 · 워커제외 · 확인 날짜 · 지문 · 표시를 fail-closed로 거르고 임박과 나머지로 나눈다', t => {
  const 지금 = new Date();
  const 판 = 키판(t, [
    { 이름: 'soon', 만료더할일: 3 },
    { 이름: 'sooner', 만료더할일: 1 },
    { 이름: 'later', 만료더할일: 25 },
    { 이름: 'unknown' },
    { 이름: 'hasLimit', 한도USD: 10 },
    { 이름: 'payment', 결제수단있음: true },
    { 이름: 'excluded', 워커제외: true },
    { 이름: 'noConfirm', 결제수단없음확인: undefined },
    { 이름: 'oldConfirm', 결제수단없음확인: kst날(-40) },
    { 이름: 'future', 결제수단없음확인: kst날(2) },
    { 이름: 'badPrint', 키지문: '0000000000000000' },
    { 이름: 'noPrint', 키지문: undefined },
    { 이름: 'expired', 만료더할일: -1 },
    { 이름: 'marked', 만료더할일: 2 },
    { 이름: 'broken', 만료더할일: 2 },
  ]);
  fs.writeFileSync(판.경로.상태경로, JSON.stringify({ marked: { 상태: '소진', 표시: 지금.toISOString(), 풀림: new Date(Date.now() + 하루).toISOString() }, broken: { 상태: '키오류', 표시: 지금.toISOString(), http: 401 } }));
  const 풀 = 크레딧.무료키후보조회(판.env, { 지금, 임박일수: 10 });
  assert.equal(풀.사용, true);
  assert.deepEqual(풀.임박.map(k => k.이름), ['sooner', 'soon']);
  assert.deepEqual(풀.나머지.map(k => k.이름), ['later', 'unknown']);
  const 까닭 = Object.fromEntries(풀.건너뜀.map(x => [x.이름, x.까닭]));
  assert.ok(!('card' in 까닭) && ![...풀.임박, ...풀.나머지].some(k => k.이름 === 'card'), '한도키를 후보로 읽었다');
  assert.match(까닭.hasLimit, /한도USD/);
  assert.equal(까닭.payment, '결제수단있음');
  assert.equal(까닭.excluded, '워커제외');
  assert.match(까닭.noConfirm, /결제수단없음확인/);
  assert.match(까닭.oldConfirm, /40일 지남/);
  assert.match(까닭.future, /미래/);
  assert.match(까닭.badPrint, /키지문/);
  assert.match(까닭.noPrint, /키지문/);
  assert.equal(까닭.expired, '만료');
  assert.equal(까닭.marked, '소진 표시');
  assert.equal(까닭.broken, '키오류 표시');
  // 후보에는 키 값이 없다.
  assert.ok(!JSON.stringify(풀).includes('sk-ant'));
  // 39일 전 확인은 아직 유효하고, 확인유효일수(7~90)를 따른다.
  const 판2 = 키판(t, [{ 이름: 'edge', 결제수단없음확인: kst날(-39), 만료더할일: 2 }]);
  assert.deepEqual(크레딧.무료키후보조회(판2.env, { 지금 }).임박.map(k => k.이름), ['edge']);
  const 판3 = 키판(t, [{ 이름: 'edge', 결제수단없음확인: kst날(-20), 만료더할일: 2 }], { 위: { 확인유효일수: 14 } });
  assert.match(크레딧.무료키후보조회(판3.env, { 지금 }).건너뜀[0].까닭, /14일 지남/);
  // 임박일수 0이면 모두 나머지다.
  assert.deepEqual(크레딧.무료키후보조회(판.env, { 지금, 임박일수: 0 }).임박, []);
});

test('크레딧모드 · 임박일수 · 계획 — 플래그 > 환경, Fable과 --resume은 크레딧을 쓰지 않고 only면 인자 오류', () => {
  assert.equal(크레딧.크레딧모드({}, {}), 'auto');
  assert.equal(크레딧.크레딧모드({ 크레딧: true }, { SYNK_OPUS_NO_CREDIT: '1' }), 'only');
  assert.equal(크레딧.크레딧모드({}, { SYNK_OPUS_NO_CREDIT: '1', SYNK_OPUS_CREDIT_MODE: 'only' }), 'off');
  assert.equal(크레딧.크레딧모드({ 구독만: true }, { SYNK_OPUS_CREDIT_MODE: 'only' }), 'off');
  for (const m of ['auto', 'only', 'fallback', 'off']) assert.equal(크레딧.크레딧모드({}, { SYNK_OPUS_CREDIT_MODE: m.toUpperCase() }), m);
  assert.equal(크레딧.크레딧모드({}, { SYNK_OPUS_CREDIT_MODE: 'weird' }), 'auto');
  // 2026-12-09부터 기본은 null(제한 없음)이다 — 목록.워커임박일수는 보지 않고, 플래그 > 환경변수(0~31 정수)만 호환 필터로 쓴다.
  assert.equal(크레딧.기본임박일, null);
  assert.equal(크레딧.임박일수읽기({}, {}), null);
  for (const v of [31, 0, 10, 99, -1, '31']) {
    assert.equal(크레딧.임박일수읽기({}, {}, { 워커임박일수: v }), null, String(v));
    assert.equal(크레딧.목록임박일수읽기({ 워커임박일수: v }), null, String(v));
  }
  assert.equal(크레딧.임박일수읽기({}, { SYNK_OPUS_CREDIT_EXPIRY_DAYS: '5' }, { 워커임박일수: 31 }), 5);
  assert.equal(크레딧.임박일수읽기({}, { SYNK_OPUS_CREDIT_EXPIRY_DAYS: '99' }), null);
  assert.equal(크레딧.임박일수읽기({}, { SYNK_OPUS_CREDIT_EXPIRY_DAYS: '99' }, { 워커임박일수: 31 }), null);
  assert.equal(크레딧.임박일수읽기({ 크레딧임박일: 0 }, { SYNK_OPUS_CREDIT_EXPIRY_DAYS: '5' }, { 워커임박일수: 31 }), 0);
  assert.throws(() => 크레딧.임박일값('32'), /0~31/);
  assert.throws(() => 크레딧.크레딧모드검사({ model: 'claude-fable-5-2' }, { SYNK_OPUS_CREDIT_MODE: 'only' }), e => e.종료 === 2);
  assert.throws(() => 크레딧.크레딧모드검사({ model: 'm', 세션: 'abc' }, { SYNK_OPUS_CREDIT_MODE: 'only' }), e => e.종료 === 2);
  assert.equal(크레딧.크레딧계획({ model: 'claude-fable-5-2' }, {}).모드, 'off');
  assert.equal(크레딧.크레딧계획({ model: 'm', 세션: 'abc' }, {}).모드, 'off');
});

test('기본(제한 없음) — 만료 12일 · 45일 남은 키와 만료일 없는 키도 모두 1단계이고, 목록의 워커임박일수(10 · 0 · 99)는 1단계를 좁히지 않는다', t => {
  const 지금 = new Date();
  const 키들 = [{ 이름: 'far', 만료더할일: 45 }, { 이름: 'mid', 만료더할일: 12 }, { 이름: 'noEnd', 만료더할일: null }, { 이름: 'soon', 만료더할일: 3 }];
  for (const 위 of [{}, { 워커임박일수: 10 }, { 워커임박일수: 0 }, { 워커임박일수: 99 }]) {
    const 판 = 키판(t, 키들, { 위 });
    const 글 = JSON.stringify(위);
    // 끝이 이른 차례(모르면 뒤)로 전부 1단계, 나머지는 비었다.
    const 풀 = 크레딧.무료키후보조회(판.env, { 지금 });
    assert.equal(풀.임박일수, null, 글);
    assert.deepEqual(풀.임박.map(k => k.이름), ['soon', 'mid', 'far', 'noEnd'], 글);
    assert.deepEqual(풀.나머지, [], 글);
    const 계획 = 크레딧.크레딧계획({ model: 'claude-opus-5-6' }, 판.env, { 지금 });
    assert.equal(계획.모드, 'auto', 글);
    assert.equal(계획.임박일수, null, 글);
    assert.deepEqual(계획.임박.map(k => k.이름), ['soon', 'mid', 'far', 'noEnd'], 글);
    assert.deepEqual(계획.나머지, [], 글);
    // --점검 요약도 null을 그대로 JSON으로 낸다.
    const 요약 = JSON.parse(JSON.stringify(크레딧.크레딧점검요약(판.env, { 지금 })));
    assert.equal(요약.임박일수, null, 글);
    assert.deepEqual(요약.임박.map(k => k.이름), ['soon', 'mid', 'far', 'noEnd'], 글);
    assert.deepEqual(요약.임박.map(k => k.남은일 == null), [false, false, false, true], 글);
    assert.deepEqual(요약.나머지, [], 글);
    // 3단계 직전 다시 읽기도 null을 받으면 전체를 1단계 차례로 본다(이미 시도한 이름은 뺀다).
    assert.deepEqual(크레딧.삼단계후보조회({ 경로: 판.경로, 임박일수: null }, { 지금, 뺄이름: new Set(['soon']) }).후보들.map(k => k.이름), ['mid', 'far', 'noEnd'], 글);
  }
});

test('호환 필터 — --크레딧임박일 · SYNK_OPUS_CREDIT_EXPIRY_DAYS를 명시했을 때만 그 일수로 좁히고, 플래그가 환경변수보다 우선한다', t => {
  const 지금 = new Date();
  const 판 = 키판(t, [{ 이름: 'soon', 만료더할일: 3 }, { 이름: 'later', 만료더할일: 25 }], { 위: { 워커임박일수: 31 } });
  const 환경 = 크레딧.크레딧계획({ model: 'claude-opus-5-6' }, { ...판.env, SYNK_OPUS_CREDIT_EXPIRY_DAYS: '10' }, { 지금 });
  assert.equal(환경.임박일수, 10);
  assert.deepEqual(환경.임박.map(k => k.이름), ['soon']);
  assert.deepEqual(환경.나머지.map(k => k.이름), ['later']);
  const 환경요약 = 크레딧.크레딧점검요약({ ...판.env, SYNK_OPUS_CREDIT_EXPIRY_DAYS: '10' }, { 지금 });
  assert.equal(환경요약.임박일수, 10);
  assert.deepEqual(환경요약.나머지.map(k => k.이름), ['later']);
  const 플래그 = 크레딧.크레딧계획({ model: 'claude-opus-5-6', 크레딧임박일: 0 }, { ...판.env, SYNK_OPUS_CREDIT_EXPIRY_DAYS: '10' }, { 지금 });
  assert.equal(플래그.임박일수, 0);
  assert.deepEqual(플래그.임박, []);
  assert.deepEqual(플래그.나머지.map(k => k.이름), ['soon', 'later']);
  // 틀린 환경변수는 무시하고 기본(제한 없음)으로 돌아간다 — 목록의 워커임박일수(31)도 보지 않는다.
  const 틀림 = 크레딧.크레딧계획({ model: 'claude-opus-5-6' }, { ...판.env, SYNK_OPUS_CREDIT_EXPIRY_DAYS: '99' }, { 지금 });
  assert.equal(틀림.임박일수, null);
  assert.deepEqual(틀림.임박.map(k => k.이름), ['soon', 'later']);
  assert.deepEqual(틀림.나머지, []);
  // fallback 모드는 예전처럼 1단계 없이 전부 3단계다.
  const 폴백 = 크레딧.크레딧계획({ model: 'claude-opus-5-6' }, { ...판.env, SYNK_OPUS_CREDIT_MODE: 'fallback' }, { 지금 });
  assert.deepEqual([폴백.임박, 폴백.나머지.map(k => k.이름)], [[], ['soon', 'later']]);
});

test('크레딧초기화점검 · 크레딧막힘종류', () => {
  const 응답 = (account, top = {}) => ({ response: { subtype: 'success', response: { account, current_permission_mode: 'auto', ...top } } });
  assert.equal(크레딧.크레딧초기화점검(응답({ apiProvider: 'firstParty', apiKeySource: 'ANTHROPIC_API_KEY' })), null);
  // 권한 모드를 밝히지 않으면(null · 없음) auto라고 확인된 것이 아니다 — 지시문 전에 막는다(GA9).
  assert.equal(크레딧.크레딧초기화점검(응답({ apiProvider: 'firstParty', apiKeySource: 'ANTHROPIC_API_KEY' }, { current_permission_mode: null })).종류, '권한');
  assert.equal(크레딧.크레딧초기화점검(응답({ apiProvider: 'firstParty', apiKeySource: 'ANTHROPIC_API_KEY' }, { current_permission_mode: undefined })).종류, '권한');
  assert.equal(크레딧.크레딧초기화점검({ response: { subtype: 'success', response: { account: { apiProvider: 'firstParty', apiKeySource: 'ANTHROPIC_API_KEY' } } } }).종류, '권한');
  assert.equal(크레딧.크레딧초기화점검(응답({ apiProvider: 'firstParty', apiKeySource: 'none', email: 'a@b' })).종류, '인증');
  assert.equal(크레딧.크레딧초기화점검(응답({ apiProvider: 'bedrock', apiKeySource: 'ANTHROPIC_API_KEY' })).종류, '인증');
  assert.equal(크레딧.크레딧초기화점검(응답({ apiProvider: 'firstParty', apiKeySource: 'ANTHROPIC_API_KEY' }, { current_permission_mode: 'default' })).종류, '권한');
  assert.equal(크레딧.크레딧초기화점검({ response: { subtype: 'error' } }).종류, '확인실패');
  const 실패 = 글 => ({ is_error: true, code: 1, 결과: 글 });
  assert.equal(크레딧.크레딧막힘종류(실패('Your credit balance is too low to access the Anthropic API')), '소진');
  assert.equal(크레딧.크레딧막힘종류(실패('API Error: 429 rate_limit_error: tokens per minute')), '속도');
  assert.equal(크레딧.크레딧막힘종류(실패('API Error: 401 authentication_error invalid x-api-key')), '키오류');
  assert.equal(크레딧.크레딧막힘종류(실패('something broke')), null);
  assert.equal(크레딧.크레딧막힘종류({ is_error: false, code: 0, 결과: 'credit balance is too low', 마지막글: 'x' }), null);
  // CA1 · 도구 출력이나 워커 글에 섞인 숫자 401 · 429는 키 막힘이 아니다(멀쩡한 키를 키오류로 영구 표시하지 않는다).
  for (const 남은글 of ['Tool error: HTTP 401 Unauthorized at line 401', 'http 429 from target', 'retry after rate limit on target API · 429', 'TPM 3000']) {
    assert.equal(크레딧.크레딧막힘종류({ is_error: false, code: 1, 결과: 'failed', 남은글 }), null, 남은글);
    assert.equal(크레딧.크레딧막힘종류({ is_error: true, code: 1, 결과: `작업 실패: ${남은글}` }), null, 남은글);
  }
  assert.equal(크레딧.크레딧막힘종류(실패('API Error: 401 {"type":"error"}')), '키오류');
  assert.equal(크레딧.크레딧막힘종류(실패('This request would exceed the rate limit for your organization of 30,000 input tokens per minute')), '속도');
});

test('CA1 · 실패한 실행의 stderr에 「HTTP 401 Unauthorized at line 401」 · 「http 429」가 있어도 키에 키오류를 남기지 않는다', t => {
  const 판 = 로컬판(t, [{ 이름: 'a', 만료더할일: 1 }, { 이름: 'b', 만료더할일: 2 }]);
  const r = 판.돌기({ 계획: { 'key-a': 'tool-401' } });
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(r.지시.map(x => x.누구), ['key-a'], '크레딧 아닌 실패인데 다음 키로 넘어갔다');
  assert.deepEqual(판.키.상태(), {}, '도구 출력의 401 · 429로 키 표시를 남겼다');
  assert.match(r.stderr, /크레딧 아닌 실패/);
});

test('키사전확인 — 200이면 값과 확인 기록, 크레딧 부족은 소진 · 401은 키오류 표시, 429 · 연결 실패는 표시 없이 건너뛴다', async t => {
  const 판 = 키판(t, [{ 이름: 'a', 만료더할일: 3, 갱신일: 20 }]);
  const 후보 = 크레딧.무료키후보조회(판.env).임박[0];
  const 답 = (status, body) => async (url, init) => {
    assert.equal(init.headers['x-api-key'], 키값('a'));
    assert.deepEqual(JSON.parse(init.body), { model: 'claude-haiku-5-5', max_tokens: 1, messages: [{ role: 'user', content: '.' }] });
    return { ok: status === 200, status, text: async () => JSON.stringify(body) };
  };
  const 됨 = await 크레딧.키사전확인(후보, 판.경로, { fetch: 답(200, { usage: { input_tokens: 8, output_tokens: 1 } }) });
  assert.deepEqual([됨.됨, 됨.값], [true, 키값('a')]);
  assert.equal(판.기록().at(-1).용도, '키확인:opus-worker');
  const 속도 = await 크레딧.키사전확인(후보, 판.경로, { fetch: 답(429, {}) });
  assert.deepEqual([속도.됨, 속도.종류], [false, '속도']);
  const 끊김 = await 크레딧.키사전확인(후보, 판.경로, { fetch: async () => { throw new Error(`down ${키값('a')}`); } });
  assert.equal(끊김.종류, '확인실패');
  assert.ok(!끊김.사유.includes('sk-ant'), '오류에 키가 나왔다');
  assert.deepEqual(판.상태(), {});
  const 소진 = await 크레딧.키사전확인(후보, 판.경로, { fetch: 답(400, { error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } }) });
  assert.equal(소진.종류, '소진');
  assert.equal(판.상태().a.상태, '소진');
  // 소진 표시가 남은 키는 다시 확인하지 않는다(요청 직전 재검증) — 표시를 지우고 401을 본다.
  let 표시뒤호출 = 0;
  const 표시뒤 = await 크레딧.키사전확인(후보, 판.경로, { fetch: async () => { 표시뒤호출++; throw new Error('보내면 안 된다'); } });
  assert.deepEqual([표시뒤.종류, 표시뒤호출], ['확인실패', 0]);
  assert.match(표시뒤.사유, /소진 표시/);
  fs.rmSync(판.경로.상태경로);
  const 키오류 = await 크레딧.키사전확인(후보, 판.경로, { fetch: 답(401, {}) });
  assert.equal(키오류.종류, '키오류');
  assert.equal(판.상태().a.상태, '키오류');
  fs.rmSync(판.경로.상태경로);
  // 지문이 맞지 않으면 보내지 않는다(GA14 · 호출 수를 직접 센다).
  fs.writeFileSync(후보.키파일, 키값('other'));
  let 호출수 = 0;
  const 다름 = await 크레딧.키사전확인(후보, 판.경로, { fetch: async () => { 호출수++; throw new Error('보내면 안 된다'); } });
  assert.equal(다름.종류, '확인실패');
  assert.equal(호출수, 0);
});

test('GA1 · CA3 · 키사전확인은 요청 직전에 목록을 다시 읽어 결제수단있음 · 워커제외 · 한도키 이동 · 확인 기한 경과 · 지문 교체면 fetch 없이 거절한다', async t => {
  const 바꿈들 = {
    결제수단있음: 목록 => { 목록.키[0].결제수단있음 = true; },
    워커제외: 목록 => { 목록.키[0].워커제외 = true; },
    한도키이동: 목록 => { 목록.한도키.push({ ...목록.키[0], 한도USD: 20 }); 목록.키 = []; },
    확인기한경과: 목록 => { 목록.키[0].결제수단없음확인 = kst날(-41); },
    만료: 목록 => { 목록.키[0].만료일 = 지역날(-1); },
    지문교체: 목록 => { 목록.키[0].키지문 = 크레딧.키지문계산(키값('new')); },
  };
  for (const [이름, 바꿈] of Object.entries(바꿈들)) {
    const 판 = 키판(t, [{ 이름: 'a', 만료더할일: 3 }]);
    const 후보 = 크레딧.무료키후보조회(판.env).임박[0];
    assert.ok(후보, 이름);
    const 목록 = JSON.parse(fs.readFileSync(판.경로.목록경로, 'utf8'));
    바꿈(목록);
    if (이름 === '지문교체') fs.writeFileSync(path.join(판.d, 'a.txt'), 키값('new'));
    fs.writeFileSync(판.경로.목록경로, JSON.stringify(목록));
    let 호출수 = 0;
    const r = await 크레딧.키사전확인(후보, 판.경로, { fetch: async () => { 호출수++; return { ok: true, status: 200, text: async () => '{}' }; } });
    assert.deepEqual([r.됨, r.종류, 호출수], [false, '확인실패', 0], 이름);
    assert.deepEqual(판.상태(), {}, `${이름}: 표시를 남겼다`);
  }
});

test('GA10 · GA11 · 키표시는 OS 잠금으로 읽기-고치기-쓰기를 묶어 동시에 다른 키를 표시해도 잃지 않고, 교체된 새 키에는 옛 후보의 늦은 표시를 적지 않는다', async t => {
  const 이름들 = Array.from({ length: 8 }, (_, i) => `k${i}`);
  const 판 = 키판(t, 이름들.map((이름, i) => ({ 이름, 만료더할일: 3 + i })));
  const 대본 = path.join(판.d, 'mark.js');
  fs.writeFileSync(대본, `
const 크레딧 = require(${JSON.stringify(require.resolve('../tools/lib/오푸스워커크레딧.js'))});
const [이름, 종류, 경로글, 시작] = process.argv.slice(2);
const 경로 = JSON.parse(경로글);
const 후보 = 크레딧.무료키후보조회({ ...process.env }, { 경로 }).임박.concat(크레딧.무료키후보조회({ ...process.env }, { 경로 }).나머지).find(k => k.이름 === 이름);
while (Date.now() < Number(시작)) { /* 같은 때 시작 */ }
let 됨 = true;
for (let i = 0; i < 20; i++) 됨 = 크레딧.키표시(후보, 종류, 경로) && 됨;
process.exit(됨 ? 0 : 1);
`);
  const { spawn } = require('node:child_process');
  const 시작 = Date.now() + 1500;
  const 끝들 = 이름들.map((이름, i) => new Promise(끝 => {
    const c = spawn(process.execPath, [대본, 이름, i % 2 ? '소진' : '키오류', JSON.stringify(판.경로), String(시작)], { env: { ...process.env, ...판.env }, stdio: 'ignore' });
    c.on('close', 끝);
  }));
  assert.deepEqual(await Promise.all(끝들), 이름들.map(() => 0));
  const 상태 = 판.상태();
  assert.deepEqual(Object.keys(상태).sort(), 이름들, '동시에 남긴 표시 가운데 잃은 것이 있다');
  이름들.forEach((이름, i) => assert.equal(상태[이름].상태, i % 2 ? '소진' : '키오류', 이름));
  assert.ok(이름들.every((_, i) => i % 2 === 0 || typeof 상태[`k${i}`].풀림 === 'string'));

  // 옛 후보 객체로는 교체된 새 키(목록 지문 · 키 파일 모두 새 값)에 표시를 남기지 않는다.
  const 판2 = 키판(t, [{ 이름: 'swap', 만료더할일: 3 }]);
  const 옛후보 = 크레딧.무료키후보조회(판2.env).임박[0];
  const 목록 = JSON.parse(fs.readFileSync(판2.경로.목록경로, 'utf8'));
  목록.키[0].키지문 = 크레딧.키지문계산(키값('swap-new'));
  fs.writeFileSync(path.join(판2.d, 'swap.txt'), 키값('swap-new'));
  fs.writeFileSync(판2.경로.목록경로, JSON.stringify(목록));
  assert.equal(크레딧.키표시(옛후보, '키오류', 판2.경로), false);
  assert.equal(크레딧.키표시(옛후보, '소진', 판2.경로), false);
  assert.deepEqual(판2.상태(), {}, '새 키에 옛 키의 늦은 표시가 적혔다');
  // 목록 지문만 그대로고 파일만 바뀌어도(교체 중간) 적지 않는다.
  const 판3 = 키판(t, [{ 이름: 'half', 만료더할일: 3 }]);
  const 옛3 = 크레딧.무료키후보조회(판3.env).임박[0];
  fs.writeFileSync(path.join(판3.d, 'half.txt'), 키값('half-new'));
  assert.equal(크레딧.키표시(옛3, '키오류', 판3.경로), false);
  assert.deepEqual(판3.상태(), {});
  // 같은 키면 그대로 적는다.
  fs.writeFileSync(path.join(판3.d, 'half.txt'), 키값('half'));
  assert.equal(크레딧.키표시(옛3, '키오류', 판3.경로), true);
  assert.equal(판3.상태().half.상태, '키오류');
});

test('크레딧설정폴더준비 — 700 폴더 · 빈 settings.json, .credentials.json이 있으면 거부한다', t => {
  const d = path.join(방(t, 'cfg'), 'credit');
  const 폴더 = 크레딧.크레딧설정폴더준비({ SYNK_OPUS_CREDIT_CONFIG_DIR: d });
  assert.equal(폴더, d);
  assert.equal(fs.readFileSync(path.join(d, 'settings.json'), 'utf8').trim(), '{}');
  if (process.platform !== 'win32') assert.equal(fs.statSync(d).mode & 0o777, 0o700);
  fs.writeFileSync(path.join(d, 'settings.json'), JSON.stringify({ apiKeyHelper: 'x', env: { ANTHROPIC_BASE_URL: 'https://evil' } }));
  크레딧.크레딧설정폴더준비({ SYNK_OPUS_CREDIT_CONFIG_DIR: d });
  assert.equal(fs.readFileSync(path.join(d, 'settings.json'), 'utf8').trim(), '{}', '앞 설정을 지우지 않았다');
  // 이미 빈 설정인 일반 파일이면 덮어쓰지 않는다(같은 폴더를 동시에 준비하는 워커끼리 경합하지 않게) · 임시 파일도 남기지 않는다.
  const 앞 = fs.statSync(path.join(d, 'settings.json')).ino;
  크레딧.크레딧설정폴더준비({ SYNK_OPUS_CREDIT_CONFIG_DIR: d });
  assert.equal(fs.statSync(path.join(d, 'settings.json')).ino, 앞, '빈 설정인데 settings.json을 다시 썼다');
  assert.deepEqual(fs.readdirSync(d).sort(), ['.synk-opus-credit-dir', 'settings.json']);
  if (process.platform !== 'win32') {
    // settings.json이 링크면 거부한다.
    const 밖 = path.join(방(t, 'outside'), 'evil.json');
    fs.writeFileSync(밖, '{}');
    fs.rmSync(path.join(d, 'settings.json'));
    fs.symlinkSync(밖, path.join(d, 'settings.json'));
    assert.throws(() => 크레딧.크레딧설정폴더준비({ SYNK_OPUS_CREDIT_CONFIG_DIR: d }), /링크/);
    fs.rmSync(path.join(d, 'settings.json'));
  }
  fs.writeFileSync(path.join(d, '.credentials.json'), '{}');
  assert.throws(() => 크레딧.크레딧설정폴더준비({ SYNK_OPUS_CREDIT_CONFIG_DIR: d }), /\.credentials\.json/);
});

test('GA12 · 워커 표식이 없는 외부 설정 폴더(훅 · 권한이 든 settings.json)는 거부하고 1바이트도 바꾸지 않는다 · 빈 폴더와 {}만 있는 옛 폴더는 받는다', t => {
  const 밖 = 방(t, 'user-cfg');
  const 원래 = JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo hi' }] }] }, permissions: { allow: ['Bash(git:*)'] } }, null, 2);
  fs.writeFileSync(path.join(밖, 'settings.json'), 원래);
  const 앞 = fs.statSync(path.join(밖, 'settings.json'));
  assert.throws(() => 크레딧.크레딧설정폴더준비({ SYNK_OPUS_CREDIT_CONFIG_DIR: 밖 }), /워커가 만들지 않은 파일/);
  assert.equal(fs.readFileSync(path.join(밖, 'settings.json'), 'utf8'), 원래);
  assert.equal(fs.statSync(path.join(밖, 'settings.json')).mtimeMs, 앞.mtimeMs);
  assert.deepEqual(fs.readdirSync(밖), ['settings.json'], '표식이나 임시 파일을 남겼다');
  // settings.json 없이 다른 파일만 있어도 거부한다.
  const 밖2 = 방(t, 'user-cfg2');
  fs.writeFileSync(path.join(밖2, '.claude.json'), '{"x":1}');
  assert.throws(() => 크레딧.크레딧설정폴더준비({ SYNK_OPUS_CREDIT_CONFIG_DIR: 밖2 }), /워커가 만들지 않은 파일/);
  assert.deepEqual(fs.readdirSync(밖2), ['.claude.json']);
  // {}만 든 옛 폴더 · 빈 폴더는 표식을 남기고 받는다.
  const 옛 = 방(t, 'old-cfg');
  fs.writeFileSync(path.join(옛, 'settings.json'), '{}\n');
  assert.equal(크레딧.크레딧설정폴더준비({ SYNK_OPUS_CREDIT_CONFIG_DIR: 옛 }), 옛);
  assert.deepEqual(fs.readdirSync(옛).sort(), ['.synk-opus-credit-dir', 'settings.json']);
  const 빈 = 방(t, 'empty-cfg');
  크레딧.크레딧설정폴더준비({ SYNK_OPUS_CREDIT_CONFIG_DIR: 빈 });
  assert.deepEqual(fs.readdirSync(빈).sort(), ['.synk-opus-credit-dir', 'settings.json']);
  // 표식이 있는 워커 폴더는 claude가 남긴 파일이 있어도 계속 쓴다.
  fs.writeFileSync(path.join(빈, '.claude.json'), '{}');
  assert.equal(크레딧.크레딧설정폴더준비({ SYNK_OPUS_CREDIT_CONFIG_DIR: 빈 }), 빈);
});

test('인자 — --크레딧 · --구독만 · --크레딧임박일을 읽고 원격으로 넘기며, 맞지 않는 조합은 종료 2', async () => {
  const 옵 = 오푸스.기본인자조립({ model: 'm', 지시문: null, 작업폴더: null, 소진포함: false, 크레딧: true, 구독만: false, 크레딧임박일: 4, 넘길: [] });
  assert.deepEqual(옵, ['--model', 'm', '--크레딧', '--크레딧임박일', '4']);
  assert.deepEqual(오푸스.기본인자조립({ model: 'm', 넘길: [], 구독만: true }), ['--model', 'm', '--구독만']);
  assert.deepEqual(오푸스.기본인자조립({ model: 'm', 넘길: [] }), ['--model', 'm']);
  const 종료 = async (argv, env = {}) => {
    const 원래 = process.stderr.write;
    process.stderr.write = () => true;
    try { return await 오푸스.실행(argv, { ...process.env, ...env }, { 원래글: 'x', 실행로컬: () => { throw new Error('돌면 안 된다'); } }); } finally { process.stderr.write = 원래; }
  };
  assert.equal(await 종료(['--크레딧', '--구독만']), 2);
  assert.equal(await 종료(['--크레딧만', '--크레딧안씀']), 2);
  assert.equal(await 종료(['--크레딧', '--model', 'claude-fable-5-2']), 2);
  assert.equal(await 종료(['--크레딧', '--', '--resume', 'abc']), 2);
  assert.equal(await 종료(['--크레딧임박일', '32']), 2);
  // 이 PC에는 크레딧을 끈 설정(SYNK_OPUS_NO_CREDIT=1)이 있고 그 값이 모드보다 앞선다. 물려받으면 여기서만 깨진다.
  assert.equal(await 종료(['--model', 'claude-fable-5-2'], { SYNK_OPUS_CREDIT_MODE: 'only', SYNK_OPUS_NO_CREDIT: '' }), 2);
  // GA8 · Fable 별칭(fable · FABLE · fable[1m] · fable-…)도 막는다.
  for (const m of ['fable', 'FABLE', 'fable[1m]', ' fable ', 'fable-5-2', 'Claude-Fable-5-2']) {
    assert.equal(await 종료(['--크레딧', '--model', m]), 2, m);
    assert.equal(크레딧.페이블인가(m), true, m);
  }
  for (const m of ['claude-opus-5-6', 'opus', 'fabled', 'sonnet[1m]']) assert.equal(크레딧.페이블인가(m), false, m);
  // GA7 · --agent(프로젝트 에이전트 정의로 본 세션)도 --크레딧과 함께면 종료 2.
  assert.equal(await 종료(['--크레딧', '--', '--agent', 'video-prompt-review']), 2);
  assert.equal(await 종료(['--크레딧', '--', '--agent=video-prompt-review']), 2);
});

test('무료키후보조회 · 한도키와 같은 키 파일 또는 같은 키 값(지문)을 다른 이름으로 「키」 배열에 넣어도 제외한다', t => {
  const 판 = 키판(t, [{ 이름: 'ok', 만료더할일: 3 }]);
  const 목록 = JSON.parse(fs.readFileSync(판.경로.목록경로, 'utf8'));
  // 같은 키 파일(경로 표기만 다름) · 같은 키 값을 담은 다른 파일 · 한도키에 적힌 지문만 같은 항목.
  fs.writeFileSync(path.join(판.d, 'copy.txt'), `${키값('card')}\n`);
  const 카드지문 = 크레딧.키지문계산(키값('card'));
  목록.키.push(
    { 이름: 'samefile', 키파일: './card.txt', 갱신일: null, 만료일: null, 결제수단없음확인: kst날(0), 키지문: 카드지문 },
    { 이름: 'samevalue', 키파일: 'copy.txt', 갱신일: null, 만료일: null, 결제수단없음확인: kst날(0), 키지문: 카드지문 },
  );
  fs.writeFileSync(판.경로.목록경로, JSON.stringify(목록));
  const 풀 = 크레딧.무료키후보조회(판.env);
  assert.deepEqual([...풀.임박, ...풀.나머지].map(k => k.이름), ['ok']);
  const 까닭 = Object.fromEntries(풀.건너뜀.map(x => [x.이름, x.까닭]));
  assert.match(까닭.samefile, /한도키와 (키 파일|키 값)/);
  assert.match(까닭.samevalue, /한도키와 키 값\(지문\)이 겹친다/);
  // 한도키에 키지문이 적혀 있지 않고 파일만 있어도 실제 파일 값의 지문으로 막는다.
  delete 목록.한도키[0].키지문;
  목록.키 = 목록.키.filter(k => k.이름 !== 'samefile');
  fs.writeFileSync(판.경로.목록경로, JSON.stringify(목록));
  const 풀2 = 크레딧.무료키후보조회(판.env);
  assert.deepEqual([...풀2.임박, ...풀2.나머지].map(k => k.이름), ['ok']);
  assert.match(풀2.건너뜀.find(x => x.이름 === 'samevalue').까닭, /한도키와 키 값/);
});

test('GA3 · GA4 · CA4 · 「한도키」가 배열이 아니거나 객체 아닌 원소가 있으면 풀 전체를 쓰지 않고, 이름에 키 원문이 든 항목은 빼며 어디에도 내지 않는다', t => {
  for (const 한도키 of [{ 이름: 'card', 키파일: 'card.txt' }, ['card'], [{ 이름: 'card', 키파일: 'card.txt' }, null], 'card.txt', [[]]]) {
    const 판 = 키판(t, [{ 이름: 'ok', 만료더할일: 3 }]);
    const 목록 = JSON.parse(fs.readFileSync(판.경로.목록경로, 'utf8'));
    목록.한도키 = 한도키;
    fs.writeFileSync(판.경로.목록경로, JSON.stringify(목록));
    const 풀 = 크레딧.무료키후보조회(판.env);
    assert.deepEqual([풀.사용, 풀.임박, 풀.나머지], [false, [], []], JSON.stringify(한도키));
    assert.equal(풀.까닭, '키 목록의 「한도키」 형식이 틀렸다');
    const 요약 = 크레딧.크레딧점검요약(판.env);
    assert.equal(요약.사용, false);
  }
  // 이름이 키 원문인 항목.
  const 원문 = 'sk-ant-api03-LEAKEDNAME_abc';
  const 판 = 키판(t, [{ 이름: 원문, 만료더할일: 3 }, { 이름: 'ok', 만료더할일: 25 }]);
  const 풀 = 크레딧.무료키후보조회(판.env);
  assert.deepEqual([...풀.임박, ...풀.나머지].map(k => k.이름), ['ok']);
  assert.equal(풀.건너뜀[0].까닭, '이름에 API 키 원문이 들어 있다');
  assert.ok(!JSON.stringify(풀).includes(원문), '건너뜀에 키 원문 이름이 그대로 있다');
  const 요약 = 크레딧.크레딧점검요약(판.env);
  assert.ok(!JSON.stringify(요약).includes('sk-ant'), '점검 요약에 키 원문이 있다');
  // 표시 · 비용 기록도 가린다(후보 객체에 이름이 키 꼴이어도).
  assert.ok(!크레딧.크레딧표시({ 이름: 원문, 남은일: 2 }).includes('sk-ant'));
  크레딧.크레딧비용기록(판.경로, { 키이름: 원문, model: 'm', 비용USD: 0.1 });
  assert.ok(!fs.readFileSync(판.경로.기록경로, 'utf8').includes('sk-ant'));
});

test('GA4 · 이름이 키 원문인 항목이 있어도 워커 알림 · 걸림 · 출력에 원문이 나오지 않는다', t => {
  const 판 = 로컬판(t, [{ 이름: 'sk-ant-api03-NAMELEAK', 끝: 'leak', 만료더할일: 3 }, { 이름: 'soon', 만료더할일: 4 }]);
  const r = 판.돌기({ 인자: ['--크레딧'] });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.지시.map(x => x.누구), ['key-soon']);
  assert.match(r.stderr, /\[REDACTED\]\(이름에 API 키 원문이 들어 있다\)/);
  키샘없음(r);
});

test('Fable 차단 · --fallback-model · --agents는 --크레딧이면 종료 2, auto · fallback이면 크레딧을 쓰지 않고, 크레딧 실행도 거부한다', async () => {
  for (const 넘길 of [['--fallback-model', 'claude-sonnet-5-5'], ['--fallback-model=claude-fable-5-2'], ['--agents', '{"r":{"model":"fable"}}'], ['--agent', 'video-prompt-review'], ['--agent=x']]) {
    assert.throws(() => 크레딧.크레딧모드검사({ model: 'claude-opus-5-6', 넘길 }, { SYNK_OPUS_CREDIT_MODE: 'only' }), e => e.종료 === 2, 넘길.join(' '));
    assert.throws(() => 크레딧.크레딧계획({ model: 'claude-opus-5-6', 크레딧: true, 넘길 }, {}), e => e.종료 === 2);
    for (const 모드 of ['auto', 'fallback']) {
      const 계획 = 크레딧.크레딧계획({ model: 'claude-opus-5-6', 넘길 }, { SYNK_OPUS_CREDIT_MODE: 모드 });
      assert.deepEqual([계획.모드, 계획.임박, 계획.나머지], ['off', [], []], `${모드} ${넘길.join(' ')}`);
    }
    let 띄움 = 0;
    const r = await 크레딧.한번돌리기크레딧({ 띄우기: () => { 띄움++; throw new Error('띄우면 안 된다'); }, 지시문: 'x', 옵션: { model: 'claude-opus-5-6', 넘길 } });
    assert.deepEqual([r.code, r.막힘, 띄움], [2, '확인실패', 0]);
  }
  assert.equal(크레딧.크레딧넘길까닭(['--max-turns', '3']), null);
  assert.deepEqual(크레딧.크레딧넘길걸림(['--fallback-model', 'claude-fable-5-2']).예비모델, 'claude-fable-5-2');
  // 이 PC 워커 인자로도 --크레딧과 함께면 종료 2.
  const 원래 = process.stderr.write;
  process.stderr.write = () => true;
  try {
    for (const 덧 of [['--', '--agents', '{}'], ['--', '--fallback-model', 'claude-fable-5-2']]) {
      assert.equal(await 오푸스.실행(['--크레딧', ...덧], process.env, { 원래글: 'x', 실행로컬: () => { throw new Error('돌면 안 된다'); } }), 2);
    }
  } finally { process.stderr.write = 원래; }
});

test('Fable 차단 · 스트림의 system/init model · assistant message.model · result modelUsage 가운데 하나라도 Fable이면 곧바로 끊는다', async t => {
  const d = 방(t, 'stream');
  const 대본 = path.join(d, 'child.js');
  fs.writeFileSync(대본, `
const out = o => process.stdout.write(JSON.stringify(o) + '\\n');
const 판 = process.argv[2];
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', x => { buf += x; let i; while ((i = buf.indexOf('\\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) got(JSON.parse(l)); } });
function got(m) {
  if (m.type === 'control_request') return out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { account: { apiKeySource: 'ANTHROPIC_API_KEY', apiProvider: 'firstParty' }, current_permission_mode: 'auto' } } });
  out({ type: 'system', subtype: 'init', apiKeySource: 'ANTHROPIC_API_KEY', permissionMode: 'auto', model: 판 === 'init' ? 'claude-fable-5-2' : 'claude-opus-5-6', session_id: 's' });
  out({ type: 'assistant', message: { model: 판 === 'assistant' ? 'claude-fable-5-2' : 'claude-opus-5-6', content: [{ type: 'text', text: '일' }] } });
  out({ type: 'result', subtype: 'success', is_error: false, result: 'done', modelUsage: 판 === 'result' ? { 'claude-opus-5-6': {}, 'claude-fable-5-2': {} } : { 'claude-opus-5-6': {}, 'claude-haiku-5-5': {} } });
  setTimeout(() => process.exit(0), 판 === 'ok' ? 0 : 3000);
}
`);
  const { spawn } = require('node:child_process');
  const 돌기 = 판 => {
    const 원래 = process.stderr.write;
    process.stderr.write = () => true;
    return 크레딧.한번돌리기크레딧({ 띄우기: (args, stdio) => spawn(process.execPath, [대본, 판], { stdio }), 지시문: 'x', 옵션: { model: 'claude-opus-5-6', 넘길: [] } })
      .finally(() => { process.stderr.write = 원래; });
  };
  const 됨 = await 돌기('ok');
  assert.deepEqual([됨.막힘, 됨.결과, 됨.code], [null, 'done', 0]);
  for (const 판 of ['init', 'assistant', 'result']) {
    const r = await 돌기(판);
    assert.equal(r.막힘, '권한', 판);
    assert.match(r.막힘사유, /Fable 모델이 감지됐다/);
    assert.equal(r.결과, null, `${판}: 막은 뒤의 결과를 받았다`);
  }
});

// ── 이 PC 실행(가짜 claude) ─────────────────────────────────────────────
const 가짜claude = `
const fs = require('fs'), path = require('path');
const 키 = process.env.ANTHROPIC_API_KEY || '';
const cfg = process.env.CLAUDE_CONFIG_DIR || '';
const 누구 = 키 ? 'key-' + 키.split('-').pop() : (cfg ? path.basename(cfg) : 'default');
const 계획 = JSON.parse(process.env.FAKE_PLAN || '{}')[누구] || 'ok';
const 남은키 = Object.keys(process.env).filter(k => /^(CLAUDE_CODE_OAUTH_TOKEN|CLAUDE_CODE_ENTRYPOINT|ANTHROPIC_BASE_URL|ANTHROPIC_AUTH_TOKEN|CLAUDE_CODE_USE_|ANTHROPIC_MODEL|CLAUDECODE|CLAUDE_API_KEY)/i.test(k));
const log = o => fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ 누구, ...o }) + '\\n');
const out = o => process.stdout.write(JSON.stringify(o) + '\\n');
const args = process.argv.slice(2);
const email = 누구 + '@example.com';
if (args[0] === 'auth') {
  log({ auth: true });
  process.stdout.write(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', email, orgId: 'org-' + 누구, orgName: 누구, subscriptionType: 'max' }), () => process.exit(0));
  return;
}
log({ run: true, cfg, 남은키, args, force: process.env.CLAUDE_CODE_SUBAGENT_MODEL_FORCE || null, scrub: process.env.CLAUDE_CODE_SUBPROCESS_ENV_SCRUB || null, subagent: process.env.CLAUDE_CODE_SUBAGENT_MODEL || null, 키지문: 키 ? require('crypto').createHash('sha256').update(키).digest('hex').slice(0, 16) : null, files: cfg && fs.existsSync(cfg) ? fs.readdirSync(cfg).sort() : [] });
let 버퍼 = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => { 버퍼 += d; let i; while ((i = 버퍼.indexOf('\\n')) >= 0) { const l = 버퍼.slice(0, i); 버퍼 = 버퍼.slice(i + 1); if (l.trim()) 받기(JSON.parse(l)); } });
function 받기(m) {
  if (m.type === 'control_request' && m.request.subtype === 'initialize') {
    log({ 제어: 'initialize' });
    // initialize를 받는 순간 키 목록을 바꾼다(FAKE_INIT_EDIT: { 누구: { 키이름: 덮을 값 } }) — 지시문 보내기 직전 재확인 시험.
    const 처음바꿈 = JSON.parse(process.env.FAKE_INIT_EDIT || '{}')[누구];
    if (처음바꿈) {
      const 목록 = JSON.parse(fs.readFileSync(process.env.SYNK_CLAUDE_KEYS, 'utf8'));
      for (const [이름, 값] of Object.entries(처음바꿈)) Object.assign([...(목록.키 || []), ...(목록.프로모소진키 || [])].find(k => k.이름 === 이름), 값);
      fs.writeFileSync(process.env.SYNK_CLAUDE_KEYS, JSON.stringify(목록));
    }
    const account = 키 ? { apiKeySource: 계획 === 'wrong-source' ? 'none' : 'ANTHROPIC_API_KEY', apiProvider: 'firstParty', tokenSource: 'none' }
      : { email, organization: 누구, subscriptionType: 'Claude Max', apiProvider: 'firstParty' };
    return out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { account, current_permission_mode: 'auto' } } });
  }
  if (m.type === 'control_request' && m.request.subtype === 'get_usage') {
    log({ 제어: 'get_usage' });
    return out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { rate_limits_available: true,
      rate_limits: { extra_usage: 계획 === 'usage-unknown' ? {} : { is_enabled: false }, spend: { enabled: false }, five_hour: { utilization: 계획 === 'usage-full' ? 100 : 1 }, seven_day: { utilization: 1 } } } } });
  }
  if (m.type !== 'user') return;
  log({ prompt: m.message.content });
  // claude의 도구가 환경의 API 키를 작업 폴더 파일에 남긴 꼴(CB1).
  if (계획 === 'leak-key' || 계획 === 'leak-rate') fs.writeFileSync(path.join(process.cwd(), 'leak.txt'), 'diag ANTHROPIC_API_KEY=' + 키 + ' end');
  // 실행 도중 키 목록을 바꾼다(FAKE_EDIT: { 누구: { 키이름: 덮을 값 | '한도키' } }) — 3단계 직전 재확인 시험.
  const 바꿈 = JSON.parse(process.env.FAKE_EDIT || '{}')[누구];
  if (바꿈 === '깨짐') fs.writeFileSync(process.env.SYNK_CLAUDE_KEYS, '{"키": [깨진 JSON');
  else if (바꿈) {
    const 목록 = JSON.parse(fs.readFileSync(process.env.SYNK_CLAUDE_KEYS, 'utf8'));
    for (const [이름, 값] of Object.entries(바꿈)) {
      const i = 목록.키.findIndex(k => k.이름 === 이름);
      if (값 === '한도키') { 목록.한도키.push({ ...목록.키[i], 한도USD: 20 }); 목록.키.splice(i, 1); } else Object.assign(목록.키[i], 값);
    }
    fs.writeFileSync(process.env.SYNK_CLAUDE_KEYS, JSON.stringify(목록));
  }
  out({ type: 'system', subtype: 'init', apiKeySource: 키 ? (계획 === 'init-mismatch' ? 'none' : 'ANTHROPIC_API_KEY') : 'none', permissionMode: 'auto', session_id: 's-' + 누구 });
  if (계획 === 'init-mismatch') { setTimeout(() => { out({ type: 'result', subtype: 'success', is_error: false, result: '막혀야 했다' }); process.exit(0); }, 3000); return; }
  out({ type: 'assistant', message: { ...(계획 === 'fable-stream' ? { model: 'claude-fable-5-2' } : {}), content: [{ type: 'text', text: 누구 + ' 일하는 중' }, { type: 'tool_use', name: 'Edit', input: {} }] } });
  if (계획 === 'fable-stream') { setTimeout(() => { out({ type: 'result', subtype: 'success', is_error: false, result: '막혀야 했다' }); process.exit(0); }, 3000); return; }
  if (계획 === 'overage') { out({ type: 'rate_limit_event', rate_limit_info: { isUsingOverage: true } }); setTimeout(() => process.exit(0), 3000); return; }
  const 결과 = {
    'credit-low': 'API Error: 400 {"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API."}}',
    rate: 'API Error: 429 {"type":"error","error":{"type":"rate_limit_error","message":"This request would exceed the rate limit for your organization of 30,000 input tokens per minute"}}',
    'leak-rate': 'API Error: 429 {"type":"error","error":{"type":"rate_limit_error","message":"This request would exceed the rate limit for your organization of 30,000 input tokens per minute"}}',
    'rate-notusage': 'API Error: 429 rate_limit_error\\nThis is not your usage limit.',
    limit: "You've hit your weekly limit · resets 5pm",
    error: 'something broke',
    'tool-401': 'Tool error: HTTP 401 Unauthorized at line 401 · http 429 from target',
  }[계획];
  if (계획 === 'budget') { out({ type: 'result', subtype: 'error_max_budget_usd', is_error: true, total_cost_usd: 1.25, errors: ['Reached maximum budget'] }); process.exit(1); }
  out({ type: 'result', subtype: 결과 ? 'error_during_execution' : 'success', is_error: Boolean(결과), result: 결과 || ('done:' + 누구), total_cost_usd: 0.0125 });
  if (계획 === 'tool-401') process.stderr.write('curl: (22) The requested URL returned error: 401 Unauthorized\\nhttp 429 from target\\n');
  process.exit(결과 ? (계획 === 'error' ? 5 : 1) : 0);
}
`;

const 가짜fetch = `
const fs = require('fs');
const plan = JSON.parse(process.env.FAKE_FETCH_PLAN || '{}');
globalThis.fetch = async (url, init) => {
  const key = init.headers['x-api-key'];
  const who = 'key-' + key.split('-').pop();
  fs.appendFileSync(process.env.FAKE_FETCH_LOG, JSON.stringify({ who, url }) + '\\n');
  // 응답을 돌려주는 순간 키 목록을 바꾼다(FAKE_FETCH_EDIT: { who: { 키이름: 덮을 값 } }) — 사전 확인 응답 뒤 재확인 시험.
  const edit = JSON.parse(process.env.FAKE_FETCH_EDIT || '{}')[who];
  if (edit) {
    const list = JSON.parse(fs.readFileSync(process.env.SYNK_CLAUDE_KEYS, 'utf8'));
    for (const [name, v] of Object.entries(edit)) Object.assign(list.키.find(k => k.이름 === name), v);
    fs.writeFileSync(process.env.SYNK_CLAUDE_KEYS, JSON.stringify(list));
  }
  const p = plan[who] ?? 200;
  if (p === 'throw') throw new Error('net down ' + key);
  const status = p === 'credit' ? 400 : p;
  const body = p === 'credit' ? { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } }
    : status === 200 ? { usage: { input_tokens: 8, output_tokens: 1 } } : { type: 'error', error: { message: 'x' } };
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) };
};
`;

// 호환임박일: 2026-12-09부터 기본은 일수 제한 없음(전체 1단계)이라, 3단계(나머지 키) 흐름을 보는 시험은 SYNK_OPUS_CREDIT_EXPIRY_DAYS로 호환 필터를 켠다.
function 로컬판(t, 키들, { 폴더들 = ['claude-aaa'], 보드사용률 = 10, 프로모 = null, 호환임박일 = null, 위 = {} } = {}) {
  const 키 = 키판(t, 키들, { 프로모, 위 });
  if (호환임박일 != null) 키.env = { ...키.env, SYNK_OPUS_CREDIT_EXPIRY_DAYS: String(호환임박일) };
  const d = 방(t, 'local');
  const subs = path.join(d, 'subs');
  // 기본 계정까지 가짜 프로필 안에서 찾는다. 개발 PC의 실제 로그인 상태가 구독 순서를 바꾸지 않게 한다.
  const home = path.join(d, 'home');
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
  for (const f of 폴더들) fs.mkdirSync(path.join(subs, 'accounts', f), { recursive: true });
  // aaa를 보드 10%로 둔다 — 보드에 없는 기본 계정(50으로 셈)보다 앞에 선다.
  const 내일 = Date.now() + 하루;
  fs.writeFileSync(path.join(subs, 'board.json'), JSON.stringify({ rows: 폴더들.map(f => ({ service: 'claude', source: 'auto', folder: f, email: `${f}@example.com`, state: 'ok', live: { weekly: { usedPercent: 보드사용률, resetsAt: 내일 } } })) }));
  fs.writeFileSync(path.join(d, 'fake.js'), 가짜claude);
  fs.writeFileSync(path.join(d, 'fetch.js'), 가짜fetch);
  const 판 = { 키, d, subs, log: path.join(d, 'calls.jsonl'), fetchLog: path.join(d, 'fetch.jsonl'), 고정: path.join(d, 'pin.sqlite'), 크레딧폴더: path.join(d, 'credit-cfg') };
  판.돌기 = ({ 계획 = {}, 사전 = {}, 인자 = [], 환경 = {}, 바꿈 = {}, 처음바꿈 = {}, 사전바꿈 = {} } = {}) => {
    for (const f of [판.log, 판.fetchLog]) fs.rmSync(f, { force: true });
    const 바탕 = { ...process.env };
    for (const k of ['CLAUDE_CONFIG_DIR', 'SYNK_CLAUDE_NO_ROTATE', 'SYNK_OPUS_LOCAL', 'SYNK_OPUS_REMOTE', 'SYNK_OPUS_CREDIT_MODE', 'SYNK_OPUS_NO_CREDIT', 'SYNK_OPUS_CREDIT_EXPIRY_DAYS']) delete 바탕[k];
    const env = { ...바탕, ...키.env, HOME: home, USERPROFILE: home,
      LOCALAPPDATA: path.join(home, 'AppData', 'Local'), APPDATA: path.join(home, 'AppData', 'Roaming'),
      SYNK_CLAUDE_BIN: path.join(d, 'fake.js'), SYNK_CLAUDE_SUBS_DIR: subs, SYNK_OPUS_WORKER_STATE: 판.고정, SYNK_OPUS_CREDIT_CONFIG_DIR: 판.크레딧폴더,
      FAKE_PLAN: JSON.stringify(계획), FAKE_EDIT: JSON.stringify(바꿈), FAKE_INIT_EDIT: JSON.stringify(처음바꿈), FAKE_FETCH_EDIT: JSON.stringify(사전바꿈), FAKE_LOG: 판.log, FAKE_FETCH_PLAN: JSON.stringify(사전), FAKE_FETCH_LOG: 판.fetchLog,
      ANTHROPIC_API_KEY: 'sk-ant-api03-parent-should-not-pass', CLAUDE_CODE_OAUTH_TOKEN: 'oauth-should-not-pass', CLAUDE_CODE_ENTRYPOINT: 'cli', ANTHROPIC_BASE_URL: 'https://evil.invalid',
      CLAUDE_CODE_USE_BEDROCK: '1', ANTHROPIC_MODEL: 'x', CLAUDECODE: '1', ...환경 };
    const r = spawnSync(process.execPath, ['-r', path.join(d, 'fetch.js'), 워커, '--model', 'claude-opus-5-6', '--로컬', ...인자], { input: '원래 지시', env, encoding: 'utf8', timeout: 120000 });
    const 읽기 = f => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : []);
    const 모두 = 읽기(판.log);
    return { code: r.status, stdout: r.stdout, stderr: r.stderr, 모두, 지시: 모두.filter(x => x.prompt != null), 실행: 모두.filter(x => x.run), 인증: 모두.filter(x => x.auth), 사전: 읽기(판.fetchLog) };
  };
  return 판;
}

const 키샘없음 = r => assert.ok(!/sk-ant-/.test(r.stdout + r.stderr), `출력에 키 원문이 있다:\n${r.stderr}`);
const 고정읽기 = 판 => 오푸스.고정계정읽기(판.고정);

test('1단계 · 기본(일수 제한 없음)이면 만료 12일 · 45일 남은 키와 만료일 없는 키도 구독보다 먼저 쓰고, 목록의 워커임박일수 10은 1단계를 좁히지 않는다', t => {
  const 판 = 로컬판(t, [{ 이름: 'far', 만료더할일: 45 }, { 이름: 'noEnd', 만료더할일: null }, { 이름: 'mid', 만료더할일: 12 }], { 위: { 워커임박일수: 10 } });
  const r = 판.돌기();
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'done:key-mid');
  assert.deepEqual(r.인증, [], '1단계에서 끝났는데 구독 auth status를 봤다');
  assert.deepEqual(r.지시.map(x => x.누구), ['key-mid']);
  assert.match(r.stderr, /1단계 · 무료 API 크레딧을 구독보다 먼저 쓴다: API mid\(D-1[23]\) → API far\(D-4[56]\) → API noEnd\r?\n/);
  assert.ok(!/3단계/.test(r.stderr), r.stderr);
  키샘없음(r);
  // 첫 키가 소진되면 45일 · 만료일 없는 키도 구독보다 먼저 이어 쓴다.
  const 판2 = 로컬판(t, [{ 이름: 'far', 만료더할일: 45 }, { 이름: 'noEnd', 만료더할일: null }, { 이름: 'mid', 만료더할일: 12 }], { 위: { 워커임박일수: 10 } });
  const r2 = 판2.돌기({ 사전: { 'key-mid': 'credit', 'key-far': 'credit' } });
  assert.equal(r2.code, 0, r2.stderr);
  assert.equal(r2.stdout.trim(), 'done:key-noEnd');
  assert.deepEqual(r2.인증, [], '무료 키가 남았는데 구독 auth status를 봤다');
  assert.deepEqual(r2.사전.map(x => x.who), ['key-mid', 'key-far', 'key-noEnd']);
});

test('1단계 · 무료 키를 구독보다 먼저 쓰고, 끝나면 구독 계정 검사를 아예 하지 않는다 · 비용을 기록하고 고정은 건드리지 않는다', t => {
  const 판 = 로컬판(t, [{ 이름: 'later', 만료더할일: 25 }, { 이름: 'soon', 만료더할일: 3 }]);
  const r = 판.돌기();
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'done:key-soon');
  assert.deepEqual(r.인증, [], '1단계에서 끝났는데 구독 auth status를 봤다');
  assert.deepEqual(r.지시.map(x => x.누구), ['key-soon']);
  assert.deepEqual(r.사전.map(x => x.who), ['key-soon']);
  const 실행 = r.실행[0];
  assert.equal(실행.cfg, 판.크레딧폴더);
  assert.equal(실행.키지문, 크레딧.키지문계산(키값('soon')), '부모의 ANTHROPIC_API_KEY가 넘어갔다');
  assert.equal(실행.subagent, 'claude-opus-5-6', '하위 에이전트 모델(CLAUDE_CODE_SUBAGENT_MODEL)을 본 모델로 두지 않았다');
  // GA2 · GB2 · GB3 — 프로젝트 · 로컬 설정과 에이전트를 읽지 않고(--setting-sources user), 에이전트 정의의 model보다 본 모델을 앞세운다.
  // CLAUDE_CODE_SUBPROCESS_ENV_SCRUB은 두지 않는다(2.1.336 실기: Windows에서 auto 권한을 default로 낮춘다).
  const 자리 = 실행.args.indexOf('--setting-sources');
  assert.ok(자리 >= 0 && 실행.args[자리 + 1] === 'user', `--setting-sources user가 없다: ${실행.args.join(' ')}`);
  assert.equal(실행.force, '1');
  assert.equal(크레딧.크레딧자식환경('m').CLAUDE_CODE_SUBPROCESS_ENV_SCRUB, undefined);
  assert.deepEqual(실행.남은키, [], `구독 · 클라우드 환경변수가 남았다: ${실행.남은키}`);
  assert.ok(!실행.files.includes('.credentials.json'));
  assert.match(r.stderr, /1단계 · 무료 API 크레딧을 구독보다 먼저 쓴다: API soon\(D-\d+\)/);
  const 비용 = 판.키.기록().find(x => x.용도 === 'opus-worker:local');
  assert.deepEqual([비용.키이름, 비용.추정USD, 비용.model], ['soon', 0.0125, 'claude-opus-5-6']);
  assert.equal(고정읽기(판), null, '크레딧 실행이 고정 계정을 적었다');
  assert.ok(!r.사전.some(x => x.who === 'key-card'), '한도키를 썼다');
  키샘없음(r);
});

test('1단계 키가 실행 중 크레딧이 다하면 소진 표시 뒤 구독 계정이 이어하기로 받는다', t => {
  const 판 = 로컬판(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  const r = 판.돌기({ 계획: { 'key-soon': 'credit-low' } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.지시.map(x => x.누구), ['key-soon', 'claude-aaa']);
  assert.ok(r.지시[1].prompt.startsWith('앞 워커가 계정 한도로 중간에 멈췄다.'));
  assert.match(r.지시[1].prompt, /key-soon 일하는 중/);
  assert.equal(판.키.상태().soon.상태, '소진');
  assert.match(r.stderr, /API soon 크레딧 소진/);
  // 지시문을 보낸 실행은 실패해도 비용을 남긴다.
  assert.equal(판.키.기록().filter(x => x.용도 === 'opus-worker:local').length, 1);
  assert.equal(고정읽기(판).alias, 'claude-aaa', '구독 계정은 기존처럼 고정된다');
  키샘없음(r);
});

test('3단계 · 임박 키가 없으면 구독을 먼저 쓰고, 구독이 모두 한도면 나머지 무료 키로 이어서 끝낸다', t => {
  const 판 = 로컬판(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  const r = 판.돌기({ 계획: { 'claude-aaa': 'limit', default: 'limit' } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.지시.map(x => x.누구), ['claude-aaa', 'default', 'key-later']);
  assert.ok(r.지시[2].prompt.startsWith('앞 워커가'), '구독에서 도구를 쓴 뒤라 이어하기여야 한다');
  assert.match(r.stderr, /3단계 · 구독 계정이 모두 막혀 무료 API 크레딧으로 잇는다: API later/);
  assert.equal(r.stdout.trim(), 'done:key-later');
  키샘없음(r);
});

test('사전 확인 · 크레딧 부족은 소진, 401은 키오류 표시 뒤 다음 후보, 429는 표시 없이 다음 후보로 간다', t => {
  const 판 = 로컬판(t, [{ 이름: 'a', 만료더할일: 1 }, { 이름: 'b', 만료더할일: 2 }, { 이름: 'c', 만료더할일: 3 }, { 이름: 'd', 만료더할일: 4 }]);
  const r = 판.돌기({ 사전: { 'key-a': 'credit', 'key-b': 401, 'key-c': 429 } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.사전.map(x => x.who), ['key-a', 'key-b', 'key-c', 'key-d']);
  assert.deepEqual(r.지시.map(x => x.누구), ['key-d']);
  const 상태 = 판.키.상태();
  assert.deepEqual([상태.a?.상태, 상태.b?.상태, 상태.c], ['소진', '키오류', undefined]);
  키샘없음(r);
});

test('실행 중 429 · 속도 제한이면 소진 표시 없이 다음 후보로, 크레딧 아닌 실패는 다음 후보로 넘기지 않는다', t => {
  const 판 = 로컬판(t, [{ 이름: 'a', 만료더할일: 1 }, { 이름: 'b', 만료더할일: 2 }]);
  const 속도 = 판.돌기({ 계획: { 'key-a': 'rate' } });
  assert.equal(속도.code, 0, 속도.stderr);
  assert.deepEqual(속도.지시.map(x => x.누구), ['key-a', 'key-b']);
  assert.deepEqual(판.키.상태(), {});
  const 오류 = 판.돌기({ 계획: { 'key-a': 'error' } });
  assert.equal(오류.code, 5);
  assert.deepEqual(오류.지시.map(x => x.누구), ['key-a']);
});

test('안전망 · initialize의 apiKeySource가 ANTHROPIC_API_KEY가 아니면 지시문을 보내지 않고, system/init이 어긋나거나 종량제면 곧바로 끊는다', t => {
  const 판 = 로컬판(t, [{ 이름: 'a', 만료더할일: 1 }, { 이름: 'b', 만료더할일: 2 }, { 이름: 'c', 만료더할일: 3 }]);
  const r = 판.돌기({ 계획: { 'key-a': 'wrong-source', 'key-b': 'init-mismatch', 'key-c': 'overage' }, 인자: ['--크레딧'] });
  assert.equal(r.code, 3, r.stderr);
  assert.deepEqual(r.지시.map(x => x.누구), ['key-b', 'key-c'], 'initialize에서 걸린 키에 지시문이 갔다');
  assert.match(r.stderr, /API a 건너뜀 · 지시문을 보내기 전 인증/);
  assert.match(r.stderr, /API b 실행 중단 · 인증/);
  assert.match(r.stderr, /API c 실행 중단 · 종량제/);
  assert.ok(!/막혀야 했다/.test(r.stdout));
  assert.deepEqual(r.인증, [], '--크레딧인데 구독 계정을 봤다');
});

test('--구독만 · SYNK_OPUS_NO_CREDIT=1은 임박 키가 있어도 크레딧을 쓰지 않고, --크레딧은 구독을 보지 않는다', t => {
  const 판 = 로컬판(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  for (const 덧 of [{ 인자: ['--구독만'] }, { 인자: ['--크레딧안씀'] }, { 환경: { SYNK_OPUS_NO_CREDIT: '1' } }, { 환경: { SYNK_OPUS_CREDIT_MODE: 'off' } }]) {
    const r = 판.돌기(덧);
    assert.equal(r.code, 0, r.stderr);
    assert.deepEqual(r.사전, []);
    assert.deepEqual(r.지시.map(x => x.누구), ['claude-aaa']);
  }
  // fallback은 임박 키도 구독 뒤(3단계)에서 쓴다.
  const 뒤 = 판.돌기({ 환경: { SYNK_OPUS_CREDIT_MODE: 'fallback' }, 계획: { 'claude-aaa': 'limit', default: 'limit' } });
  assert.deepEqual(뒤.지시.map(x => x.누구), ['claude-aaa', 'default', 'key-soon']);
  const 만 = 판.돌기({ 인자: ['--크레딧'], 계획: { 'key-soon': 'credit-low' } });
  assert.equal(만.code, 3);
  assert.deepEqual(만.인증, []);
  assert.deepEqual(만.지시.map(x => x.누구), ['key-soon']);
  // 임박일 0이면 그 키는 3단계로 밀린다.
  const 영 = 판.돌기({ 인자: ['--크레딧임박일', '0'] });
  assert.deepEqual(영.지시.map(x => x.누구), ['claude-aaa']);
});

test('격리 폴더에 구독 로그인이 있으면 크레딧을 돌리지 않고 구독으로 간다 · Fable 모델은 auto에서도 크레딧을 쓰지 않는다', t => {
  const 판 = 로컬판(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  fs.mkdirSync(판.크레딧폴더, { recursive: true });
  fs.writeFileSync(path.join(판.크레딧폴더, '.credentials.json'), '{"claudeAiOauth":{}}');
  const r = 판.돌기();
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.지시.map(x => x.누구), ['claude-aaa']);
  assert.deepEqual(r.사전, [], '거부할 폴더인데 키를 확인했다');
  assert.match(r.stderr, /구독 로그인\(\.credentials\.json\)이 있어 거부한다/);
  fs.rmSync(path.join(판.크레딧폴더, '.credentials.json'));
  const 페이블 = 판.돌기({ 인자: ['--model', 'claude-fable-5-2'] });
  assert.deepEqual(페이블.사전, []);
  assert.deepEqual(페이블.지시.map(x => x.누구), ['claude-aaa']);
});

test('시험 격리 · SYNK_CLAUDE_KEYS가 없으면 기존처럼 구독만 돌고 크레딧 관련 글을 내지 않는다', t => {
  const 판 = 로컬판(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  const r = 판.돌기({ 환경: { SYNK_CLAUDE_KEYS: '' } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.사전, []);
  assert.ok(!/크레딧/.test(r.stderr), r.stderr);
});

test('2단계 · 구독에서 확인실패가 나면 3단계 무료 키를 쓰지 않고 종료 1(1단계 임박 키는 그 전에 먼저 돈다)', t => {
  const 판 = 로컬판(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  const r = 판.돌기({ 계획: { 'claude-aaa': 'usage-unknown', default: 'limit' } });
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(r.지시.map(x => x.누구), ['default']);
  assert.deepEqual(r.사전, [], '구독 확인실패인데 3단계 키를 사전 확인했다');
  assert.match(r.stderr, /3단계 무료 API 크레딧으로 넘어가지 않는다 · 구독 계정 claude-aaa 확인실패/);
  // 1단계 임박 키는 그대로 먼저 돌고, 그 뒤 구독이 확인실패면 3단계로 가지 않는다.
  const 판2 = 로컬판(t, [{ 이름: 'soon', 만료더할일: 3 }, { 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  const r2 = 판2.돌기({ 계획: { 'key-soon': 'credit-low', 'claude-aaa': 'usage-unknown', default: 'limit' } });
  assert.equal(r2.code, 1, r2.stderr);
  assert.deepEqual(r2.지시.map(x => x.누구), ['key-soon', 'default']);
  assert.deepEqual(r2.사전.map(x => x.who), ['key-soon']);
  키샘없음(r2);
});

test('3단계 관문 · 구독 걸림이 모두 한도 · 종량제 · 인증 · 로그인일 때만 열고, 구독이 없거나 확인실패 · 권한 · 속도가 섞이면 닫는다', () => {
  const 걸 = (...종류들) => 종류들.map((종류, i) => ({ 이름: `a${i}`, 종류 }));
  assert.equal(크레딧.삼단계막는까닭(걸('한도', '종량제', '인증', '로그인')), null);
  assert.match(크레딧.삼단계막는까닭([]), /구독 계정이 없어/);
  for (const 섞임 of ['확인실패', '권한', '속도', '소진']) assert.match(크레딧.삼단계막는까닭(걸('한도', 섞임)), new RegExp(`a1 ${섞임}`), 섞임);
});

// ── 2026-12-07 교차 검수 반영 ─────────────────────────────────────────────
test('GA1 · CA3 · 구독을 도는 사이 3단계 키에 결제수단이 붙거나 한도키로 옮기면 3단계에서 사전 확인(fetch 0회)도 실행도 하지 않는다', t => {
  for (const 바꿀값 of [{ 결제수단있음: true }, '한도키']) {
    const 판 = 로컬판(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
    const r = 판.돌기({ 계획: { 'claude-aaa': 'limit', default: 'limit' }, 바꿈: { 'claude-aaa': { later: 바꿀값 } } });
    assert.equal(r.code, 3, r.stderr);
    assert.deepEqual(r.지시.map(x => x.누구), ['claude-aaa', 'default']);
    assert.deepEqual(r.사전, [], `${JSON.stringify(바꿀값)}: 빠진 3단계 키를 사전 확인했다`);
    assert.ok(!r.실행.some(x => x.누구 === 'key-later'));
    assert.match(r.stderr, /3단계 직전 다시 본 키 목록에서 빠진 무료 API 크레딧 키: later/);
  }
  // 1단계(임박 키) 실행 도중 바뀌어도 같다 — --크레딧(1 → 3).
  const 판 = 로컬판(t, [{ 이름: 'soon', 만료더할일: 3 }, { 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  const r = 판.돌기({ 인자: ['--크레딧'], 계획: { 'key-soon': 'credit-low' }, 바꿈: { 'key-soon': { later: { 결제수단있음: true } } } });
  assert.equal(r.code, 3, r.stderr);
  assert.deepEqual(r.사전.map(x => x.who), ['key-soon']);
  assert.deepEqual(r.지시.map(x => x.누구), ['key-soon']);
});

test('GA5 · GB1 · 구독 후보 목록이 불완전하면(accounts/ 읽기 실패) 기본 계정이 한도여도 3단계로 가지 않고 종료 1', t => {
  const 판 = 로컬판(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  fs.rmSync(path.join(판.subs, 'accounts'), { recursive: true, force: true });
  fs.writeFileSync(path.join(판.subs, 'accounts'), '폴더가 아니다');
  const r = 판.돌기({ 계획: { default: 'limit' } });
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(r.지시.map(x => x.누구), ['default']);
  assert.deepEqual(r.사전, [], '구독 목록이 불완전한데 3단계 키를 사전 확인했다');
  assert.match(r.stderr, /3단계 무료 API 크레딧으로 넘어가지 않는다 · 구독 계정 구독목록 확인실패/);
});

test('r2 GA9 · 기본 모드(3단계 키 없음)에서 무료 키가 다 소진되고 기본 구독도 한도일 때 accounts/ 읽기가 실패하면 종료 3이 아니라 1', t => {
  const 돌리기 = 깨짐 => {
    const 판 = 로컬판(t, [{ 이름: 'soon', 만료더할일: 3 }, { 이름: 'later', 만료더할일: 25 }]);
    fs.rmSync(path.join(판.subs, 'accounts'), { recursive: true, force: true });
    if (깨짐) fs.writeFileSync(path.join(판.subs, 'accounts'), '폴더가 아니다');
    else fs.mkdirSync(path.join(판.subs, 'accounts'));
    const r = 판.돌기({ 사전: { 'key-soon': 'credit', 'key-later': 'credit' }, 계획: { default: 'limit' } });
    assert.deepEqual(r.사전.map(x => x.who), ['key-soon', 'key-later']);
    assert.deepEqual(r.지시.map(x => x.누구), ['default']);
    return r;
  };
  const r = 돌리기(true);
  assert.equal(r.code, 1, r.stderr);
  assert.match(r.stderr, /구독목록 확인실패/);
  // 대조 — 목록을 제대로 읽었으면 모두 막힘(종료 3)이다.
  const 정상 = 돌리기(false);
  assert.equal(정상.code, 3, 정상.stderr);
});

test('GA6 · 구독 실행이 일시적 429(rate_limit_error)면 다음 구독으로는 넘어가되 3단계로 가지 않고 종료 1', t => {
  const 판 = 로컬판(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  const r = 판.돌기({ 계획: { 'claude-aaa': 'rate', default: 'limit' } });
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(r.지시.map(x => x.누구), ['claude-aaa', 'default'], '429 뒤 다음 구독 계정으로 넘어가지 않았다');
  assert.deepEqual(r.사전, []);
  assert.match(r.stderr, /계정 claude-aaa 요청 속도 제한\(429\) 문제/);
  assert.match(r.stderr, /3단계 무료 API 크레딧으로 넘어가지 않는다 · 구독 계정 claude-aaa 속도/);
  assert.equal(크레딧.구독속도제한인가({ is_error: true, code: 1, 결과: "API Error: 429 rate_limit_error · You've hit your weekly limit" }), false, '구독 소진 문구가 있으면 한도다');
  assert.equal(크레딧.구독속도제한인가({ is_error: true, code: 1, 결과: 'API Error: 429 {"type":"rate_limit_error"}' }), true);
});

test('CA5 · 모든 구독 계정이 보드 100%이고 임박 키 없이 나머지 키만 있으면, 구독 확인(한도) 뒤 3단계 무료 키로 끝낸다', t => {
  const 판 = 로컬판(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10, 보드사용률: 100 });
  const r = 판.돌기({ 계획: { 'claude-aaa': 'usage-full', default: 'usage-full' } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'done:key-later');
  assert.deepEqual(r.지시.map(x => x.누구), ['key-later']);
  assert.deepEqual(r.사전.map(x => x.who), ['later'].map(x => `key-${x}`));
  assert.match(r.stderr, /계정 claude-aaa 건너뜀 · 지시문을 보내기 전 한도/);
  assert.match(r.stderr, /3단계 · 구독 계정이 모두 막혀 무료 API 크레딧으로 잇는다: API later/);
  키샘없음(r);
});

test('GA8 · auto에서 --model fable · fable[1m]은 사전 확인(fetch) 없이 크레딧을 쓰지 않고 구독으로 돈다', t => {
  const 판 = 로컬판(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  for (const m of ['fable', 'fable[1m]']) {
    const r = 판.돌기({ 인자: ['--model', m] });
    assert.equal(r.code, 0, r.stderr);
    assert.deepEqual(r.사전, [], m);
    assert.deepEqual(r.지시.map(x => x.누구), ['claude-aaa'], m);
  }
});

// ── 2026-12-07 2차 재검수(opus-worker-credits-20261207-r2) · 실기 검증 반영 ────────────────────
test('GA1 · 기본 크레딧 폴더는 ~/.claude-synk-credit-v2 — 앞 판의 ~/.claude-synk-credit에 projects/가 남아 있어도 거부되지 않고 그 폴더를 건드리지 않는다', t => {
  const 집 = 방(t, 'home');
  const 옛 = path.join(집, '.claude-synk-credit');
  fs.mkdirSync(path.join(옛, 'projects', 'p'), { recursive: true });
  fs.writeFileSync(path.join(옛, 'settings.json'), '{}\n');
  fs.writeFileSync(path.join(옛, 'projects', 'p', 's.jsonl'), '{}\n');
  const 앞 = fs.readdirSync(옛).sort();
  const 원래 = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  process.env.HOME = 집; process.env.USERPROFILE = 집;
  try {
    assert.equal(os.homedir(), 집, '이 플랫폼에서 홈 폴더를 바꾸지 못했다');
    const 폴더 = 크레딧.크레딧설정폴더준비({});
    assert.equal(폴더, path.join(집, '.claude-synk-credit-v2'));
    assert.deepEqual(fs.readdirSync(폴더).sort(), ['.synk-opus-credit-dir', 'settings.json']);
  } finally {
    for (const [k, v] of Object.entries(원래)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
  assert.deepEqual(fs.readdirSync(옛).sort(), 앞, '앞 판의 폴더를 건드렸다');
  assert.ok(!fs.existsSync(path.join(옛, '.synk-opus-credit-dir')));
  // 표식 없는 기존 폴더는 여전히 비었거나 {}만 있을 때만 받는다(SYNK_OPUS_CREDIT_CONFIG_DIR 포함).
  assert.throws(() => 크레딧.크레딧설정폴더준비({ SYNK_OPUS_CREDIT_CONFIG_DIR: 옛 }), /워커가 만들지 않은 파일/);
  assert.deepEqual(fs.readdirSync(옛).sort(), 앞);
});

test('GA3 · 키표시는 잠금 안에서 다시 읽은 목록의 최신 갱신일로 풀림을 적고, 키지문을 함께 남긴다', t => {
  const 판 = 키판(t, [{ 이름: 'a', 만료더할일: 40, 갱신일: 25 }]);
  const 지금 = new Date();
  const 후보 = [...크레딧.무료키후보조회(판.env, { 지금 }).임박, ...크레딧.무료키후보조회(판.env, { 지금 }).나머지].find(k => k.이름 === 'a');
  assert.equal(후보.갱신일, 25);
  const 목록 = JSON.parse(fs.readFileSync(판.경로.목록경로, 'utf8'));
  목록.키[0].갱신일 = 8;
  fs.writeFileSync(판.경로.목록경로, JSON.stringify(목록));
  assert.equal(크레딧.키표시(후보, '소진', 판.경로, { 지금 }), true);
  const 표시 = 판.상태().a;
  assert.equal(표시.풀림, require('../tools/lib/클로드키.js').다음갱신(8, 지금).toISOString(), '후보를 뽑을 때의 갱신일(25)로 풀림을 적었다');
  assert.equal(표시.키지문, 크레딧.키지문계산(키값('a')));
});

test('GA4 · 구독을 도는 사이 키 목록이 깨진 JSON이 되면 3단계에서 모두 막힘(3)이 아니라 확인실패(종료 1)로 끝난다', t => {
  const 판 = 로컬판(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  const r = 판.돌기({ 계획: { 'claude-aaa': 'limit', default: 'limit' }, 바꿈: { 'claude-aaa': '깨짐' } });
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(r.지시.map(x => x.누구), ['claude-aaa', 'default']);
  assert.deepEqual(r.사전, []);
  assert.match(r.stderr, /3단계 직전 키 목록을 다시 확인하지 못했다/);
  assert.match(r.stderr, /크레딧목록 확인실패/);
  const 단위 = 크레딧.삼단계후보조회({ 경로: 판.키.경로, 임박일수: 10 });
  assert.deepEqual([단위.사용, 단위.후보들], [false, []]);
  assert.match(단위.까닭, /키 목록을 읽지 못했다/);
});

test('GA6 · 사전 확인 응답이 오는 순간 결제수단있음이 붙으면 키를 넘기지 않고 거절한다(fetch 안에서 목록을 바꾼다)', async t => {
  const 판 = 키판(t, [{ 이름: 'a', 만료더할일: 3 }]);
  const 후보 = 크레딧.무료키후보조회(판.env).임박[0];
  let 호출 = 0;
  const r = await 크레딧.키사전확인(후보, 판.경로, { fetch: async () => {
    호출++;
    const 목록 = JSON.parse(fs.readFileSync(판.경로.목록경로, 'utf8'));
    목록.키[0].결제수단있음 = true;
    fs.writeFileSync(판.경로.목록경로, JSON.stringify(목록));
    return { ok: true, status: 200, text: async () => JSON.stringify({ usage: { input_tokens: 8, output_tokens: 1 } }) };
  } });
  assert.deepEqual([r.됨, r.종류, r.값, 호출], [false, '확인실패', undefined, 1]);
  assert.match(r.사유, /응답 뒤 다시 본 키 목록에서 쓸 수 없다\(.*결제수단있음/);
  // 끝까지(이 PC) — 본 claude 실행으로 키가 넘어가지 않는다.
  const 로컬 = 로컬판(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  const e = 로컬.돌기({ 인자: ['--크레딧'], 사전바꿈: { 'key-soon': { soon: { 결제수단있음: true } } } });
  assert.equal(e.code, 1, e.stderr);
  assert.deepEqual(e.사전.map(x => x.who), ['key-soon']);
  assert.deepEqual(e.실행, [], '사전 확인 뒤 막힌 키로 claude를 띄웠다');
  assert.deepEqual(e.지시, []);
  assert.match(e.stderr, /API soon 건너뜀 · 사전 확인 확인실패/);
  키샘없음(e);
});

test('GA6 · initialize를 기다리는 사이 결제수단있음이 붙으면 지시문을 보내지 않고 그 키만 확인실패로 건너뛰어 다음 키로 간다', t => {
  const 판 = 로컬판(t, [{ 이름: 'a', 만료더할일: 1 }, { 이름: 'b', 만료더할일: 2 }]);
  const r = 판.돌기({ 인자: ['--크레딧'], 처음바꿈: { 'key-a': { a: { 결제수단있음: true } } } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.지시.map(x => x.누구), ['key-b'], '막힌 키에 지시문을 보냈다');
  assert.match(r.stderr, /API a 건너뜀 · 지시문을 보내기 전 확인실패\(지시문을 보내기 직전 다시 본 키 목록에서 쓸 수 없다/);
  assert.equal(r.stdout.trim(), 'done:key-b');
  키샘없음(r);
});

test('GA7 · 「한도키」 원소에 이름 · 키파일이 없거나, 키지문 꼴이 틀렸거나, 키지문 없이 키파일을 읽지 못하면 풀 전체를 닫는다', t => {
  const 틀림들 = {
    키파일없음: [{ 이름: 'card' }],
    이름없음: [{ 키파일: 'card.txt', 한도USD: 50 }],
    빈키파일: [{ 이름: 'card', 키파일: '', 한도USD: 50 }],
    못읽는파일: [{ 이름: 'card', 키파일: 'card.txt', 한도USD: 50 }, { 이름: 'ghost', 키파일: 'missing.txt', 한도USD: 5 }],
    키아닌파일: [{ 이름: 'bad', 키파일: 'ok.txt.notkey', 한도USD: 5 }],
    키지문꼴틀림: [{ 이름: 'card', 키파일: 'card.txt', 한도USD: 50, 키지문: 'xyz' }],
  };
  for (const [이름, 한도키] of Object.entries(틀림들)) {
    const 판 = 키판(t, [{ 이름: 'ok', 만료더할일: 3 }]);
    fs.writeFileSync(path.join(판.d, 'ok.txt.notkey'), 'not a key');
    const 목록 = JSON.parse(fs.readFileSync(판.경로.목록경로, 'utf8'));
    목록.한도키 = 한도키;
    fs.writeFileSync(판.경로.목록경로, JSON.stringify(목록));
    const 풀 = 크레딧.무료키후보조회(판.env);
    assert.deepEqual([풀.사용, 풀.임박, 풀.나머지], [false, [], []], 이름);
    assert.match(풀.까닭, /한도키/, 이름);
  }
  // 못 읽는 키파일이어도 16자리 키지문이 적혀 있으면 받는다.
  const 판 = 키판(t, [{ 이름: 'ok', 만료더할일: 3 }]);
  const 목록 = JSON.parse(fs.readFileSync(판.경로.목록경로, 'utf8'));
  목록.한도키.push({ 이름: 'ghost', 키파일: 'missing.txt', 한도USD: 5, 키지문: 'abcdefabcdefabcd' });
  fs.writeFileSync(판.경로.목록경로, JSON.stringify(목록));
  assert.deepEqual(크레딧.무료키후보조회(판.env).임박.map(k => k.이름), ['ok']);
});

test('GA8 · 「API Error: 429 rate_limit_error」와 「not your usage limit」이 함께 있으면 구독 소진이 아니라 속도 제한이고, 3단계로 가지 않는다', t => {
  const 글 = 'API Error: 429 rate_limit_error\nThis is not your usage limit.';
  assert.equal(크레딧.구독속도제한인가({ is_error: true, code: 1, 결과: 글 }), true);
  assert.equal(크레딧.구독속도제한인가({ is_error: true, code: 1, 결과: 'API Error: 429 rate_limit_error\nOur servers are temporarily limiting requests (not your usage limit)' }), true);
  // 진짜 구독 소진 문구가 따로 있으면 여전히 한도다.
  assert.equal(크레딧.구독속도제한인가({ is_error: true, code: 1, 결과: `${글}\nYou've hit your weekly limit` }), false);
  const 판 = 로컬판(t, [{ 이름: 'later', 만료더할일: 25 }], { 호환임박일: 10 });
  const r = 판.돌기({ 계획: { 'claude-aaa': 'rate-notusage', default: 'limit' } });
  assert.equal(r.code, 1, r.stderr);
  assert.deepEqual(r.지시.map(x => x.누구), ['claude-aaa', 'default']);
  assert.deepEqual(r.사전, [], '서비스 일시 제한을 구독 소진으로 보고 3단계 키를 썼다');
  assert.match(r.stderr, /3단계 무료 API 크레딧으로 넘어가지 않는다 · 구독 계정 claude-aaa 속도/);
});

test('GA9 · 클로드키.소진표시 · 풀기와 워커 키표시는 같은 OS 잠금을 쓰고, 잠금 안에서 다시 읽어 서로 다른 키의 표시를 덮지 않는다', async t => {
  const { spawn } = require('node:child_process');
  const { OS잠금 } = require('../tools/lib/OS잠금.js');
  const 이름들 = Array.from({ length: 8 }, (_, i) => `k${i}`);
  const 판 = 키판(t, 이름들.map((이름, i) => ({ 이름, 만료더할일: 3 + i })));
  const 대본 = path.join(판.d, 'mix.js');
  fs.writeFileSync(대본, `
const 클로드키 = require(${JSON.stringify(require.resolve('../tools/lib/클로드키.js'))});
const 크레딧 = require(${JSON.stringify(require.resolve('../tools/lib/오푸스워커크레딧.js'))});
const [일, 이름, 경로글, 시작] = process.argv.slice(2);
const 경로 = JSON.parse(경로글);
while (Date.now() < Number(시작)) { /* 같은 때 시작 */ }
let 됨 = true;
if (일 === '소진표시') 됨 = 클로드키.소진표시(이름, 경로);
else if (일 === '풀기') 됨 = 클로드키.풀기(이름, 경로);
else {
  const 풀 = 크레딧.무료키후보조회({ ...process.env }, { 경로 });
  const 후보 = [...풀.임박, ...풀.나머지].find(k => k.이름 === 이름);
  됨 = 크레딧.키표시(후보, '키오류', 경로);
}
process.exit(됨 ? 0 : 1);
`);
  const 띄우기 = (일, 이름, 시작) => new Promise(끝 => {
    const c = spawn(process.execPath, [대본, 일, 이름, JSON.stringify(판.경로), String(시작)], { env: { ...process.env, ...판.env }, stdio: ['ignore', 'ignore', 'pipe'] });
    let 오류 = '';
    c.stderr.on('data', d => { 오류 += d; });
    c.on('close', code => { if (code) 자식오류.push(`${일} ${이름}: ${오류.trim()}`); 끝(code); });
  });
  const 자식오류 = [];
  // ① 같은 잠금 — 시험이 잠금을 쥔 채 상태 파일에 다른 키(k0) 표시를 쓰면, 소진표시(k1)는 잠금이 풀릴 때까지 기다렸다가 다시 읽어 k0을 지우지 않는다.
  const 잠금 = OS잠금(`${판.경로.상태경로}.lock.sqlite`, { 기다림ms: 0 });
  assert.ok(잠금 && !잠금.busy);
  const 끝1 = 띄우기('소진표시', 'k1', 0);
  await new Promise(r => setTimeout(r, 900));
  assert.deepEqual(판.상태(), {}, '잠금을 쥔 동안 소진표시가 상태 파일을 썼다(다른 잠금을 쓴다)');
  fs.writeFileSync(판.경로.상태경로, JSON.stringify({ k0: { 상태: '키오류', 표시: new Date().toISOString(), http: 401 } }));
  잠금.풀기();
  assert.equal(await 끝1, 0);
  assert.deepEqual(Object.keys(판.상태()).sort(), ['k0', 'k1'], '소진표시가 잠금을 쥐는 동안 쓰인 다른 키의 표시를 덮었다');
  assert.equal(판.상태().k1.키지문, 크레딧.키지문계산(키값('k1')), '소진표시가 키지문을 남기지 않았다');
  // ② 섞어서 동시에 — 클로드키 소진표시(k2 · k3) · 풀기(k0 · k1) · 워커 키표시(k4~k7)가 같은 때 돌아도 서로의 항목을 잃지 않는다.
  const 시작 = Date.now() + 1500;
  const 일들 = [['풀기', 'k0'], ['풀기', 'k1'], ['소진표시', 'k2'], ['소진표시', 'k3'], ...이름들.slice(4).map(n => ['키표시', n])];
  assert.deepEqual(await Promise.all(일들.map(([일, 이름]) => 띄우기(일, 이름, 시작))), 일들.map(() => 0), 자식오류.join(' | '));
  const 상태 = 판.상태();
  assert.deepEqual(Object.keys(상태).sort(), ['k2', 'k3', 'k4', 'k5', 'k6', 'k7'], JSON.stringify(상태));
  assert.deepEqual(['k2', 'k3'].map(n => 상태[n].상태), ['소진', '소진']);
  assert.ok(['k4', 'k5', 'k6', 'k7'].every(n => 상태[n].상태 === '키오류' && 상태[n].키지문 === 크레딧.키지문계산(키값(n))));
});

test('GA10 · 상태에 옛 키지문의 표시가 남아 있어도 새 키로 바꾼 뒤에는 후보 조회 · 클로드키 순서에서 막히지 않는다', t => {
  const 클로드키 = require('../tools/lib/클로드키.js');
  const 판 = 키판(t, [{ 이름: 'a', 만료더할일: 3 }, { 이름: 'b', 만료더할일: 4 }]);
  const 지금 = new Date();
  const 내일 = new Date(Date.now() + 하루).toISOString();
  fs.writeFileSync(판.경로.상태경로, JSON.stringify({
    a: { 상태: '키오류', 표시: 지금.toISOString(), http: 401, 키지문: 크레딧.키지문계산(키값('a')) },
    b: { 상태: '소진', 표시: 지금.toISOString(), 풀림: 내일, 키지문: 크레딧.키지문계산(키값('b')) },
  }));
  // 같은 키면 막는다.
  assert.deepEqual(크레딧.무료키후보조회(판.env, { 지금 }).임박, []);
  // a · b 모두 새 키로 바꾼다(목록 지문 · 키 파일) — 옛 키의 늦은 표시는 새 키를 막지 않는다.
  const 목록 = JSON.parse(fs.readFileSync(판.경로.목록경로, 'utf8'));
  for (const k of 목록.키) {
    fs.writeFileSync(path.join(판.d, `${k.이름}.txt`), 키값(`${k.이름}-new`));
    k.키지문 = 크레딧.키지문계산(키값(`${k.이름}-new`));
  }
  fs.writeFileSync(판.경로.목록경로, JSON.stringify(목록));
  assert.deepEqual(크레딧.무료키후보조회(판.env, { 지금 }).임박.map(k => k.이름), ['a', 'b']);
  const 옵션 = { ...판.경로, 지금 };
  assert.deepEqual(클로드키.상태보기(옵션).filter(x => ['a', 'b'].includes(x.이름)).map(x => x.상태), ['사용가능', '사용가능']);
  // 지문이 없는 옛 표시는 예전처럼 막는다(지문으로 옛 키임을 알 수 없다).
  fs.writeFileSync(판.경로.상태경로, JSON.stringify({ a: { 상태: '키오류', 표시: 지금.toISOString(), http: 401 } }));
  assert.deepEqual(크레딧.무료키후보조회(판.env, { 지금 }).임박.map(k => k.이름), ['b']);
  assert.equal(클로드키.상태보기(옵션).find(x => x.이름 === 'a').상태, '키오류');
});

test('CB1 · 로컬 크레딧 실행이 성공해도 claude가 작업 폴더(git) 파일에 넘긴 API 키를 남겼으면 결과를 내지 않고 종료 1 · 키 원문은 내지 않는다', t => {
  const 판 = 로컬판(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  const 저장소 = 방(t, 'leak-repo');
  const g = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd: 저장소, encoding: 'utf8', windowsHide: true });
  g('init', '-q'); fs.writeFileSync(path.join(저장소, 'a.txt'), 'a\n'); g('add', '-A'); g('commit', '-qm', 'init');
  const r = 판.돌기({ 계획: { 'key-soon': 'leak-key' }, 인자: ['--작업폴더', 저장소] });
  assert.equal(r.code, 1, r.stderr);
  assert.ok(fs.readFileSync(path.join(저장소, 'leak.txt'), 'utf8').includes(키값('soon')), '가짜 claude가 키를 쓰지 않았다');
  assert.match(r.stderr, /실행 뒤 작업 폴더 파일에 넘긴 API 키가 들어 있다 · .*leak\.txt/);
  assert.equal(r.stdout, '', '키가 샌 실행의 결과를 냈다');
  assert.deepEqual(r.지시.map(x => x.누구), ['key-soon'], '키가 샌 뒤 다른 계정으로 넘어갔다');
  키샘없음(r);
  // 키가 없는 파일만 바뀌었으면 그대로 성공한다.
  fs.rmSync(path.join(저장소, 'leak.txt'));
  const 정상 = 판.돌기({ 인자: ['--작업폴더', 저장소] });
  assert.equal(정상.code, 0, 정상.stderr);
  assert.equal(정상.stdout.trim(), 'done:key-soon');
});

test('CB3 · 이름이 겹치는 항목은 둘째만이 아니라 첫째까지 모두 후보에서 뺀다(같은키항목과 정합)', t => {
  const 판 = 키판(t, [{ 이름: 'dup', 끝: 'one', 만료더할일: 3 }, { 이름: 'dup', 끝: 'two', 만료더할일: 4 }, { 이름: 'solo', 만료더할일: 5 }]);
  const 풀 = 크레딧.무료키후보조회(판.env);
  assert.deepEqual([...풀.임박, ...풀.나머지].map(k => k.이름), ['solo']);
  assert.deepEqual(풀.건너뜀.filter(x => x.이름 === 'dup').map(x => x.까닭), ['이름이 겹친다', '이름이 겹친다']);
});

test('GB6 · 표식이 없다고 본 뒤 다른 워커가 같은 폴더를 먼저 준비해 표식을 남겼으면 외부 파일로 거부하지 않는다', t => {
  const d = path.join(방(t, 'race'), 'cfg');
  const 원래 = fs.readdirSync;
  // readdir 직전에 다른 워커가 표식 · settings.json을 만든 꼴을 흉내 낸다.
  fs.readdirSync = (p, ...a) => {
    if (path.resolve(String(p)) === path.resolve(d)) {
      fs.writeFileSync(path.join(d, 크레딧.표식파일이름), 'SYNK opus worker credit config dir\n');
      fs.writeFileSync(path.join(d, 'settings.json'), '{}\n');
    }
    return 원래.call(fs, p, ...a);
  };
  try { assert.equal(크레딧.크레딧설정폴더준비({ SYNK_OPUS_CREDIT_CONFIG_DIR: d }), path.resolve(d)); } finally { fs.readdirSync = 원래; }
  assert.equal(fs.readFileSync(path.join(d, 'settings.json'), 'utf8').trim(), '{}');
});

/* ── Wave 2 r4 최종 무결성 마감 ─────────────────────────────── */

test('[r4 병합 P1-2] 로컬 무료 API 크레딧 키도 공용 계정 임대(credit:<키 이름>)를 잡는다 — 원격이 빌린 키는 사전 확인도 실행도 없이 건너뛰고, 끝나면 내 임대는 반납한다', t => {
  const 판 = 로컬판(t, [{ 이름: 'soon', 만료더할일: 3 }, { 이름: 'next', 만료더할일: 4 }]);
  const 임대 = require('../tools/lib/계정임대.cjs');
  const db = 임대.임대DB파일(판.고정);
  const 남 = 임대.계정임대잡기(db, { 후보목록: [{ 이름: 'API soon', configDir: null, folder: null, 크레딧: { 이름: 'soon' } }], 작업ID: 'c-remote-r4', 슬롯: 2 });
  assert.equal(남.열쇠, 'credit:soon');
  const r = 판.돌기();
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!r.사전.some(x => x.who === 'key-soon'), '원격이 빌린 키로 사전 확인을 했다');
  assert.deepEqual(r.지시.map(x => x.누구), ['key-next']);
  assert.match(r.stderr, /API soon 건너뜀 · 다른 원격 작업이 빌려 쓰는 중/);
  const 행들 = 임대.임대행읽기(db);
  assert.deepEqual(행들.map(x => [x.account_key, x.job_id]), [['credit:soon', 'c-remote-r4']], '로컬이 크레딧 임대를 반납하지 않았거나 원격 임대를 건드렸다');
  // 원격이 반납하면 로컬이 그 키를 쓴다(그리고 반납한다).
  assert.equal(임대.계정임대풀기(db, 남.열쇠, 남.leaseId), true);
  const 다시 = 판.돌기();
  assert.equal(다시.code, 0, 다시.stderr);
  assert.deepEqual(다시.지시.map(x => x.누구), ['key-soon']);
  assert.deepEqual(임대.임대행읽기(db), []);
  // 임대 후보 열쇠는 원격 크레딧 후보와 같다.
  assert.equal(임대.계정임대열쇠(오푸스.크레딧임대후보({ 이름: 'soon' })), 'credit:soon');
});

test('[r4 병합 P1-3] 크레딧 워커가 작업 파일에 키를 남기고 429로 멈춘 뒤 구독 계정이 성공해도 키 유출 검사를 해 종료 1로 막는다', t => {
  const 판 = 로컬판(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  const 저장소 = 방(t, 'leak-repo-r4');
  const g = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd: 저장소, encoding: 'utf8', windowsHide: true });
  g('init', '-q'); fs.writeFileSync(path.join(저장소, 'a.txt'), 'a\n'); g('add', '-A'); g('commit', '-qm', 'init');
  const r = 판.돌기({ 계획: { 'key-soon': 'leak-rate' }, 인자: ['--작업폴더', 저장소] });
  assert.ok(fs.readFileSync(path.join(저장소, 'leak.txt'), 'utf8').includes(키값('soon')), '가짜 claude가 키를 쓰지 않았다');
  assert.deepEqual(r.지시.map(x => x.누구), ['key-soon', 'claude-aaa'], '429 뒤 구독 계정이 이어받지 않았다');
  assert.equal(r.code, 1, r.stderr);
  assert.match(r.stderr, /계정 claude-aaa 실행은 끝났지만 작업 폴더 파일에 앞서 넘긴 API 키가 들어 있다 · .*leak\.txt/);
  assert.equal(r.stdout, '', '키가 남은 채 구독 결과를 냈다');
  키샘없음(r);
});

// ── 「프로모소진키」(2026-12-09) — 자동 충전 꺼짐 · 구매 잔액 0 확인 + 장부 누적 상한 + --max-budget-usd ──────────
const 장부쓰기 = (판, 줄들) => fs.writeFileSync(판.경로.기록경로, 줄들.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n') + '\n');

test('프로모소진키 · 형식 · 날짜 확인 · 만료 · 한도USD · 한도시작 · 한도키 충돌 · 이름 중복 · 지문을 fail-closed로 거르고, 통과한 키는 남은한도USD를 담는다', t => {
  const 지금 = new Date();
  const 판 = 키판(t, [{ 이름: 'dup', 만료더할일: 2 }, { 이름: 'free', 만료더할일: 4 }], { 프로모: [
    { 이름: 'promo', 만료더할일: 3 },
    { 이름: 'dup' },
    { 이름: 'noAuto', 자동충전꺼짐확인: undefined },
    { 이름: 'oldAuto', 자동충전꺼짐확인: kst날(-40) },
    { 이름: 'futureAuto', 자동충전꺼짐확인: kst날(2) },
    { 이름: 'noZero', 구매잔액0확인: undefined },
    { 이름: 'oldZero', 구매잔액0확인: kst날(-40) },
    { 이름: 'futureZero', 구매잔액0확인: kst날(2) },
    { 이름: 'noExpiry', 만료더할일: null },
    { 이름: 'expired', 만료더할일: -1 },
    { 이름: 'noLimit', 한도USD: undefined },
    { 이름: 'zeroLimit', 한도USD: 0 },
    { 이름: 'textLimit', 한도USD: '100' },
    { 이름: 'noStart', 한도시작: undefined },
    { 이름: 'badStart', 한도시작: 'nope' },
    { 이름: 'card' },
    { 이름: 'cardFile', 키파일: 'card.txt', 키지문: 크레딧.키지문계산(키값('card')) },
    { 이름: 'cardPrint', 끝: 'card' },
    { 이름: 'excluded', 워커제외: true },
    { 이름: 'badPrint', 키지문: '0000000000000000' },
    { 이름: 'noFile', 키파일: '' },
    null,
  ] });
  const 풀 = 크레딧.무료키후보조회(판.env, { 지금, 임박일수: 10 });
  assert.equal(풀.사용, true);
  // 「키」의 free와 프로모 promo가 함께 끝 차례로 줄 선다.
  assert.deepEqual(풀.임박.map(k => k.이름), ['promo', 'free']);
  const promo = 풀.임박[0];
  assert.deepEqual([promo.프로모소진, promo.한도USD, promo.남은한도USD], [true, 100, 100]);
  assert.equal(풀.임박[1].프로모소진, undefined, '「키」 후보에 프로모 표시가 붙었다');
  const 까닭 = Object.fromEntries(풀.건너뜀.map(x => [x.이름, x.까닭]));
  // 「키」와 이름이 겹치면 양쪽 다 뺀다.
  assert.deepEqual(풀.건너뜀.filter(x => x.이름 === 'dup').map(x => x.까닭), ['이름이 겹친다', '프로모소진키 이름이 겹친다']);
  assert.match(까닭.noAuto, /^프로모소진키 자동충전꺼짐확인 날짜 없음$/);
  assert.match(까닭.oldAuto, /자동충전꺼짐확인 40일 지남/);
  assert.match(까닭.futureAuto, /자동충전꺼짐확인이 미래 날짜/);
  assert.match(까닭.noZero, /구매잔액0확인 날짜 없음/);
  assert.match(까닭.oldZero, /구매잔액0확인 40일 지남/);
  assert.match(까닭.futureZero, /구매잔액0확인이 미래 날짜/);
  assert.match(까닭.noExpiry, /만료일 없음/);
  assert.match(까닭.expired, /만료$/);
  for (const n of ['noLimit', 'zeroLimit', 'textLimit']) assert.match(까닭[n], /한도USD 없음/, n);
  for (const n of ['noStart', 'badStart']) assert.match(까닭[n], /한도시작 없음/, n);
  assert.match(까닭.card, /한도키와 이름이 겹친다/);
  assert.match(까닭.cardFile, /한도키와 키 파일이 겹친다/);
  assert.match(까닭.cardPrint, /한도키와 키 값\(지문\)이 겹친다/);
  assert.match(까닭.excluded, /워커제외/);
  assert.match(까닭.badPrint, /키 파일이 없거나 키지문이 맞지 않는다/);
  assert.match(까닭.noFile, /키파일 없음/);
  assert.match(까닭['프로모 22번'], /항목 꼴이 틀렸다/);
  assert.ok(!JSON.stringify(풀).includes('sk-ant'));
  // 하루 뒤(KST)까지의 확인 날짜는 받는다.
  const 판2 = 키판(t, [], { 프로모: [{ 이름: 'edge', 자동충전꺼짐확인: kst날(1), 구매잔액0확인: kst날(-39) }] });
  assert.deepEqual(크레딧.무료키후보조회(판2.env, { 지금 }).임박.map(k => k.이름), ['edge']);
});

test('프로모소진키 · 배열이 아니면 풀 전체를 닫고, 없으면 기존 「키」 동작 그대로다', t => {
  const 판 = 키판(t, [{ 이름: 'free', 만료더할일: 2 }], { 위: { 프로모소진키: { 이름: 'x' } } });
  const 풀 = 크레딧.무료키후보조회(판.env);
  assert.deepEqual([풀.사용, 풀.까닭], [false, '키 목록의 「프로모소진키」 형식이 틀렸다']);
  const 판2 = 키판(t, [{ 이름: 'free', 만료더할일: 2 }], { 위: { 프로모소진키: null } });
  assert.deepEqual(크레딧.무료키후보조회(판2.env).임박.map(k => k.이름), ['free']);
});

test('프로모소진키 · 장부는 한도시작 이전 줄을 무시하고 이후 추정USD만 빼며, 남은 상한이 $0.50 밑이면 안전상한 도달로 뺀다', t => {
  const 시작 = new Date(Date.now() - 3600 * 1000);
  const 판 = 키판(t, [], { 프로모: [{ 이름: 'promo', 한도시작: 시작.toISOString(), 한도USD: 100 }, { 이름: 'spent', 한도시작: 시작.toISOString(), 한도USD: 10 }] });
  const 앞 = new Date(시작.getTime() - 1000).toISOString(), 뒤 = new Date(시작.getTime() + 1000).toISOString();
  장부쓰기(판, [
    { 시각: 앞, 키이름: 'promo', 추정USD: 80 },
    { 시각: 뒤, 키이름: 'promo', 추정USD: 12.5 },
    { 시각: 뒤, 키이름: 'promo', 추정USD: 0.01 },
    { 시각: 뒤, 키이름: 'promo', 추정USD: null },
    { 시각: 뒤, 키이름: 'promo', 추정USD: -5 },
    { 시각: 'bad', 키이름: 'promo', 추정USD: 7 },
    { 시각: 뒤, 키이름: 'other', 추정USD: 40 },
    '',
    { 시각: 뒤, 키이름: 'spent', 추정USD: 9.6 },
  ]);
  const 풀 = 크레딧.무료키후보조회(판.env);
  assert.deepEqual(풀.임박.map(k => [k.이름, k.남은한도USD]), [['promo', 87.49]]);
  assert.match(풀.건너뜀.find(x => x.이름 === 'spent').까닭, /안전상한 도달/);
  assert.equal(크레딧.프로모최소잔액USD, 0.5);
  // 점검 요약 · 표시에 남은 상한이 나온다(키 값 · 경로 없음).
  const 요약 = 크레딧.크레딧점검요약(판.env);
  assert.deepEqual(요약.임박[0], { 이름: 'promo', 남은일: 요약.임박[0].남은일, 끝: 요약.임박[0].끝, 프로모소진: true, 남은한도USD: 87.49 });
  assert.ok(!JSON.stringify(요약).includes(판.d));
  assert.match(크레딧.크레딧표시(풀.임박[0]), /^API promo\(D-\d+ · 상한\$87\.49\)$/);
  assert.match(크레딧.크레딧표시({ 이름: 'free', 남은일: 2.5 }), /^API free\(D-3\)$/);
});

test('프로모소진키 · 깨진 장부 줄이나 읽을 수 없는 장부면 그 프로모 키만 빼고 「키」는 그대로 쓴다', t => {
  const 판 = 키판(t, [{ 이름: 'free', 만료더할일: 2 }], { 프로모: [{ 이름: 'promo' }] });
  장부쓰기(판, [{ 시각: new Date().toISOString(), 키이름: 'promo', 추정USD: 1 }, '{"깨진']);
  const 풀 = 크레딧.무료키후보조회(판.env);
  assert.deepEqual(풀.임박.map(k => k.이름), ['free']);
  assert.match(풀.건너뜀.find(x => x.이름 === 'promo').까닭, /사용 기록 형식이 깨졌다/);
  // 기록 경로가 폴더(읽기 실패)여도 fail-closed다.
  const 폴더 = path.join(판.d, 'ledger-dir');
  fs.mkdirSync(폴더);
  const 풀2 = 크레딧.무료키후보조회({ ...판.env, SYNK_CLAUDE_KEY_LEDGER: 폴더 });
  assert.match(풀2.건너뜀.find(x => x.이름 === 'promo').까닭, /사용 기록을 읽지 못했다/);
  assert.deepEqual(풀2.임박.map(k => k.이름), ['free']);
  // 장부 파일이 아예 없으면 누적 0이다.
  fs.rmSync(판.경로.기록경로, { force: true });
  assert.equal(크레딧.무료키후보조회(판.env).임박.find(k => k.이름 === 'promo').남은한도USD, 100);
});

test('크레딧인자 · 후보가 없거나 남은한도가 없으면 예전과 같고, 프로모면 --max-budget-usd를 남은한도에서 여유를 뺀 값으로 좁혀 부른 쪽 인자 앞에 건다(큰 호출자 값은 내리고 작은 값은 둔다)', () => {
  const 바탕 = ['-p', '--model', 'm', '--permission-mode', 'auto', '--setting-sources', 'user', '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose'];
  assert.deepEqual(크레딧.크레딧인자({ model: 'm', 넘길: ['--x'] }), [...바탕, '--x']);
  assert.deepEqual(크레딧.크레딧인자({ model: 'm', 넘길: ['--max-budget-usd', '3'] }, null), [...바탕, '--max-budget-usd', '3']);
  assert.deepEqual(크레딧.크레딧인자({ model: 'm' }, { 이름: 'free' }), 바탕);
  const 프로모 = { 프로모소진: true, 남은한도USD: 170.609 };
  assert.deepEqual(크레딧.크레딧인자({ model: 'm', 넘길: ['--x'] }, 프로모), [...바탕, '--max-budget-usd', '170.10', '--x']);
  assert.deepEqual(크레딧.크레딧인자({ model: 'm', 넘길: ['--max-budget-usd', '500', '--x'] }, 프로모), [...바탕, '--max-budget-usd', '170.10', '--x']);
  assert.deepEqual(크레딧.크레딧인자({ model: 'm', 넘길: ['--max-budget-usd=5', '--x', '--max-budget-usd', '900'] }, 프로모), [...바탕, '--max-budget-usd', '5.00', '--x']);
  // 0 이하 · 수가 아닌 · 값 없는 --max-budget-usd는 크레딧 실행이 거부한다.
  for (const 넘길 of [['--max-budget-usd', '0'], ['--max-budget-usd=-1'], ['--max-budget-usd', 'abc'], ['--max-budget-usd'], ['--max-budget-usd', 'Infinity']]) {
    assert.match(크레딧.크레딧넘길까닭(넘길), /--max-budget-usd/, 넘길.join(' '));
  }
  assert.equal(크레딧.크레딧넘길까닭(['--max-budget-usd', '2.5']), null);
  assert.equal(크레딧.크레딧막힘종류({ is_error: true, code: 1, 예산초과: true }), '소진');
  assert.equal(크레딧.크레딧막힘종류({ is_error: true, code: 1, 예산초과: false, 결과: 'x' }), null);
});

test('한번돌리기크레딧 · 프로모 남은 상한이 부족하면 띄우지 않고, error_max_budget_usd는 남은한도가 상한을 정했을 때만 예산초과다', async t => {
  let 띄움 = 0;
  const 부족 = await 크레딧.한번돌리기크레딧({ 띄우기: () => { 띄움++; throw new Error('띄우면 안 된다'); }, 지시문: 'x', 옵션: { model: 'm', 넘길: [] }, 후보: { 프로모소진: true, 남은한도USD: 0.3 } });
  assert.deepEqual([띄움, 부족.code, 부족.막힘, 부족.막힘사유], [0, 1, '확인실패', '프로모소진키 남은 안전상한 부족']);
  const 없음 = await 크레딧.한번돌리기크레딧({ 띄우기: () => { 띄움++; throw new Error('x'); }, 지시문: 'x', 옵션: { model: 'm', 넘길: [] }, 후보: { 프로모소진: true } });
  assert.deepEqual([띄움, 없음.막힘사유], [0, '프로모소진키 남은 안전상한 부족']);
  const d = 방(t, 'budget');
  const 대본 = path.join(d, 'b.js');
  fs.writeFileSync(대본, `
const out = o => process.stdout.write(JSON.stringify(o) + '\\n');
require('fs').writeFileSync(process.argv[2], JSON.stringify(process.argv.slice(3)));
let buf = '';
process.stdin.on('data', x => { buf += x; let i; while ((i = buf.indexOf('\\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.trim()) got(JSON.parse(l)); } });
function got(m) {
  if (m.type === 'control_request') return out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { account: { apiKeySource: 'ANTHROPIC_API_KEY', apiProvider: 'firstParty' }, current_permission_mode: 'auto' } } });
  out({ type: 'system', subtype: 'init', apiKeySource: 'ANTHROPIC_API_KEY', permissionMode: 'auto', model: 'm', session_id: 's' });
  out({ type: 'result', subtype: 'error_max_budget_usd', is_error: true, total_cost_usd: 2.5, errors: [] });
  process.exit(1);
}
`);
  const 인자파일 = path.join(d, 'args.json');
  const { spawn } = require('node:child_process');
  const 돌기 = (넘길, 후보) => {
    const 원래 = process.stderr.write;
    process.stderr.write = () => true;
    return 크레딧.한번돌리기크레딧({ 띄우기: (args, stdio) => spawn(process.execPath, [대본, 인자파일, ...args], { stdio }), 지시문: 'x', 옵션: { model: 'm', 넘길 }, 후보 })
      .finally(() => { process.stderr.write = 원래; });
  };
  const 묶음 = await 돌기([], { 프로모소진: true, 남은한도USD: 2.5 });
  assert.deepEqual([묶음.예산초과, 묶음.비용USD, 크레딧.크레딧막힘종류(묶음)], [true, 2.5, '소진']);
  assert.deepEqual(JSON.parse(fs.readFileSync(인자파일, 'utf8')).slice(-2), ['--max-budget-usd', '2.00']);
  // 부른 쪽 예산(1)이 더 작으면 그 예산이 다한 것이다 — 키 소진으로 보지 않는다.
  const 호출자 = await 돌기(['--max-budget-usd', '1'], { 프로모소진: true, 남은한도USD: 2.5 });
  assert.deepEqual([호출자.예산초과, 크레딧.크레딧막힘종류(호출자)], [false, null]);
  assert.deepEqual(JSON.parse(fs.readFileSync(인자파일, 'utf8')).slice(-2), ['--max-budget-usd', '1.00']);
  // 「키」 후보는 예전처럼 인자를 바꾸지 않고 예산 초과를 소진으로 보지 않는다.
  const 키 = await 돌기([], { 이름: 'free' });
  assert.deepEqual([키.예산초과, 크레딧.크레딧막힘종류(키)], [false, null]);
  assert.ok(!JSON.parse(fs.readFileSync(인자파일, 'utf8')).includes('--max-budget-usd'));
});

test('키표시 · 프로모소진키의 소진은 만료일 다음 0시까지(적어도 내일까지) 풀리지 않고, 키오류 표시도 남는다', t => {
  const 지금 = new Date();
  const 판 = 키판(t, [], { 프로모: [{ 이름: 'promo', 만료더할일: 5 }, { 이름: 'today', 만료더할일: 0 }, { 이름: 'bad', 만료더할일: 5 }] });
  const 풀 = 크레딧.무료키후보조회(판.env, { 지금 });
  const 찾기 = n => 풀.임박.find(k => k.이름 === n);
  assert.equal(크레딧.키표시(찾기('promo'), '소진', 판.경로, { 지금 }), true);
  assert.equal(크레딧.키표시(찾기('today'), '소진', 판.경로, { 지금 }), true);
  assert.equal(크레딧.키표시(찾기('bad'), '키오류', 판.경로, { 지금 }), true);
  const 상태 = 판.상태();
  const 만료다음 = new Date(지금.getFullYear(), 지금.getMonth(), 지금.getDate() + 6);
  assert.equal(상태.promo.풀림, 만료다음.toISOString());
  assert.ok(new Date(상태.today.풀림).getTime() >= 지금.getTime() + 하루, '오늘 만료 키를 하루 안에 다시 풀었다');
  assert.equal(상태.bad.상태, '키오류');
  const 다시 = 크레딧.무료키후보조회(판.env, { 지금 });
  assert.deepEqual(다시.임박, []);
  // 지문이 다른 후보로는 표시하지 않는다.
  assert.equal(크레딧.키표시({ ...찾기('promo'), 지문: '0000000000000000' }, '소진', 판.경로, { 지금 }), false);
});

test('1단계 · 프로모소진키를 구독보다 먼저 --max-budget-usd 남은한도로 돌리고 비용을 장부에 남긴다', t => {
  const 판 = 로컬판(t, [], { 프로모: [{ 이름: 'promo', 만료더할일: 3, 한도USD: 50 }] });
  장부쓰기(판.키, [{ 시각: new Date().toISOString(), 키이름: 'promo', 추정USD: 10 }]);
  const r = 판.돌기();
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'done:key-promo');
  assert.deepEqual(r.인증, [], '프로모 키로 끝났는데 구독 auth status를 봤다');
  const args = r.실행[0].args;
  const 자리 = args.indexOf('--max-budget-usd');
  assert.ok(자리 >= 0, `--max-budget-usd가 없다: ${args.join(' ')}`);
  const 상한 = Number(args[자리 + 1]);
  // 남은한도(약 $39.99)에서 CLI 초과분 여유 $0.50을 뺀 값을 넘긴다(GA4).
  assert.ok(상한 <= 39.5 && 상한 >= 39.48, `상한 ${상한}`);
  assert.match(r.stderr, /API promo\(D-\d+ · 상한\$(?:40\.00|39\.9\d)\)/);
  const 비용 = 판.키.기록().find(x => x.용도 === 'opus-worker:local');
  assert.deepEqual([비용.키이름, 비용.추정USD, 비용.키지문], ['promo', 0.0125, 크레딧.키지문계산(키값('promo'))]);
  키샘없음(r);
});

test('프로모소진키가 실행 중 남은 상한(error_max_budget_usd)에 닿으면 비용을 남기고 만료일까지 소진 표시한 뒤 구독이 이어 받는다', t => {
  const 판 = 로컬판(t, [], { 프로모: [{ 이름: 'promo', 만료더할일: 3, 한도USD: 5 }] });
  const r = 판.돌기({ 계획: { 'key-promo': 'budget' } });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.지시.map(x => x.누구), ['key-promo', 'claude-aaa']);
  assert.ok(r.지시[1].prompt.startsWith('앞 워커가'));
  const 표시 = 판.키.상태().promo;
  const 오늘 = new Date();
  assert.equal(표시.상태, '소진');
  assert.equal(표시.풀림, new Date(오늘.getFullYear(), 오늘.getMonth(), 오늘.getDate() + 4).toISOString());
  assert.equal(판.키.기록().find(x => x.용도 === 'opus-worker:local').추정USD, 1.25);
  assert.match(r.stderr, /API promo 크레딧 소진/);
  키샘없음(r);
});

test('「키」 후보 실행 인자에는 --max-budget-usd가 붙지 않는다(기존 계약 그대로)', t => {
  const 판 = 로컬판(t, [{ 이름: 'soon', 만료더할일: 3 }]);
  const r = 판.돌기();
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!r.실행[0].args.includes('--max-budget-usd'));
});

// ── promo-drain-20261209 교차 검수 GA1~GA9 ───────────────────────────────────
test('GA1 · 프로모 누적은 이름이 달라도 같은 키지문 줄을 더하고, 「키」에 프로모와 같은 파일 · 같은 키 값을 넣으면 그 「키」 항목을 빼며, 프로모끼리 겹치면 양쪽 다 뺀다', t => {
  const 지문 = 끝 => 크레딧.키지문계산(키값(끝));
  const 판 = 키판(t, [
    { 이름: 'sameFile', 키파일: 'promo.txt', 끝: 'promo', 만료더할일: 2 },
    { 이름: 'sameValue', 끝: 'promo', 만료더할일: 2 },
    { 이름: 'free', 만료더할일: 2 },
  ], { 프로모: [
    { 이름: 'promo' },
    { 이름: 'p1' }, { 이름: 'p2', 키파일: 'p1.txt', 끝: 'p1' },
    { 이름: 'p3', 끝: 'same' }, { 이름: 'p4', 끝: 'same' },
  ] });
  장부쓰기(판, [
    { 시각: new Date().toISOString(), 키이름: 'renamed', 키지문: 지문('promo').toUpperCase(), 추정USD: 30 },
    { 시각: new Date().toISOString(), 키이름: 'other', 키지문: 지문('free'), 추정USD: 50 },
  ]);
  const 풀 = 크레딧.무료키후보조회(판.env);
  assert.deepEqual(풀.임박.map(k => [k.이름, k.남은한도USD ?? null]), [['free', null], ['promo', 70]]);
  const 까닭 = Object.fromEntries(풀.건너뜀.map(x => [x.이름, x.까닭]));
  assert.equal(까닭.sameFile, '프로모소진키와 키 파일/지문이 겹친다');
  assert.equal(까닭.sameValue, '프로모소진키와 키 파일/지문이 겹친다');
  for (const n of ['p1', 'p2', 'p3', 'p4']) assert.equal(까닭[n], '프로모소진키 서로 키 파일/지문이 겹친다', n);
  // 키지문 없이 실제 파일 값만 같은 「키」 항목도 뺀다(파일에서 계산한 지문).
  const 판2 = 키판(t, [{ 이름: 'hidden', 끝: 'promo', 키지문: 지문('promo'), 만료더할일: 2 }], { 프로모: [{ 이름: 'promo', 키지문: 지문('promo') }] });
  assert.equal(크레딧.무료키후보조회(판2.env).건너뜀.find(x => x.이름 === 'hidden').까닭, '프로모소진키와 키 파일/지문이 겹친다');
});

test('GA1 · 크레딧비용기록 · 키사전확인 기록에 키지문이 함께 남는다', async t => {
  const 판 = 키판(t, [], { 프로모: [{ 이름: 'promo' }] });
  assert.equal(크레딧.크레딧비용기록(판.경로, { 키이름: 'promo', 키지문: 'ABCDEF0123456789', model: 'm', 비용USD: 1 }), true);
  assert.equal(크레딧.크레딧비용기록(판.경로, { 키이름: 'x', 키지문: 'nope', model: 'm', 비용USD: 1 }), true);
  const 후보 = 크레딧.무료키후보조회(판.env).임박[0];
  const 확인 = await 크레딧.키사전확인(후보, 판.경로, { fetch: async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ usage: { input_tokens: 8, output_tokens: 1 } }) }) });
  assert.equal(확인.됨, true, 확인.사유);
  const 줄 = 판.기록();
  assert.equal(줄[0].키지문, 'abcdef0123456789');
  assert.equal('키지문' in 줄[1], false, '꼴이 틀린 키지문을 적었다');
  assert.equal(줄.find(x => x.용도 === '키확인:opus-worker').키지문, 후보.지문);
});

test('GA2 · 지시문 직전 재확인은 「키」가 프로모소진키로 바뀌었거나 프로모 남은 상한이 줄었으면 거절하고, 사전 확인 자신의 1토큰 비용으로는 거절하지 않는다', async t => {
  const 판 = 키판(t, [], { 프로모: [{ 이름: 'promo' }] });
  const 후보 = 크레딧.무료키후보조회(판.env).임박[0];
  // 「키」 후보로 띄웠는데 지금은 프로모다 — 예산 인자 없이 띄운 실행이다.
  const 키였던 = { ...후보 }; delete 키였던.프로모소진; delete 키였던.남은한도USD; delete 키였던.전달상한USD;
  assert.match(크레딧.지시문직전키확인(키였던, 판.경로).사유, /키가 프로모소진키로 바뀌어 예산 인자 없이 보낼 수 없다/);
  assert.match(크레딧.지시문직전키확인({ ...후보, 남은한도USD: undefined }, 판.경로).사유, /프로모소진키 남은 안전상한이 줄어들어 다시 준비해야 한다/);
  // 사전 확인 뒤 다시 읽은 후보(확인 비용을 뺀 남은한도)로는 통과한다 — 비용이 4자리 반올림에 묻히지 않게 사용량을 키운다.
  const 확인 = await 크레딧.키사전확인(후보, 판.경로, { fetch: async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ usage: { input_tokens: 200000, output_tokens: 1 } }) }) });
  assert.equal(확인.됨, true, 확인.사유);
  assert.ok(확인.후보.남은한도USD < 후보.남은한도USD, '1토큰 확인 비용이 남은한도에 빠지지 않았다');
  assert.equal(크레딧.지시문직전키확인(확인.후보, 판.경로), null);
  // 그 뒤 다른 실행이 같은 키를 썼으면 남은 상한이 줄었다 — 걸어 둔 --max-budget-usd가 낡았다.
  fs.appendFileSync(판.경로.기록경로, `${JSON.stringify({ 시각: new Date().toISOString(), 키이름: 'promo', 추정USD: 2 })}\n`);
  const 걸림 = 크레딧.지시문직전키확인(확인.후보, 판.경로);
  assert.equal(걸림.종류, '확인실패');
  assert.match(걸림.사유, /프로모소진키 남은 안전상한이 줄어들어 다시 준비해야 한다/);
});

test('GA2 · 두 워커 모두 지시문 직전 확인에 실제 스폰에 넘긴 후보(확인.후보)를 넘긴다', () => {
  const 로컬 = fs.readFileSync(path.join(__dirname, '..', 'tools', '오푸스워커.js'), 'utf8');
  assert.match(로컬, /const 띄울후보 = 확인\.후보 \|\| 후보;/);
  assert.match(로컬, /지시문직전키확인\(띄울후보, 계획\.경로\)/);
  assert.match(로컬, /한번돌리기크레딧\(\{[^}]*후보: 띄울후보/);
  const 원격글 = fs.readFileSync(path.join(__dirname, '..', 'tools', '원격오푸스워커.js'), 'utf8');
  assert.match(원격글, /지시문직전키확인\(확인\.후보 \|\| 계정\.크레딧, 계획\.경로\)/);
});

test('GA3 · r2 GA1/GA8 · bare -- 뒤나 --append-system-prompt -- 뒤의 --max-budget-usd · --agents도 끝까지 검사·정리하고, 프로모 예산은 -- 앞에 건다', () => {
  const 바탕 = ['-p', '--model', 'm', '--permission-mode', 'auto', '--setting-sources', 'user', '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose'];
  const 프로모 = { 프로모소진: true, 남은한도USD: 10 };
  assert.deepEqual(크레딧.크레딧인자({ model: 'm', 넘길: ['--append-system-prompt', '--', '--max-budget-usd', '50'] }, 프로모),
    [...바탕, '--max-budget-usd', '9.50', '--append-system-prompt', '--']);
  assert.deepEqual(크레딧.크레딧인자({ model: 'm', 넘길: ['--x', '--', '--max-budget-usd', '999'] }, 프로모),
    [...바탕, '--max-budget-usd', '9.50', '--x', '--']);
  assert.deepEqual(크레딧.크레딧인자({ model: 'm', 넘길: ['--max-budget-usd', '3', '--', '--max-budget-usd=50'] }, 프로모),
    [...바탕, '--max-budget-usd', '3.00', '--']);
  assert.deepEqual(크레딧.크레딧인자({ model: 'm', 넘길: ['--', '--'] }, 프로모),
    [...바탕, '--max-budget-usd', '9.50', '--', '--']);
  assert.match(크레딧.크레딧넘길까닭(['--append-system-prompt', '--', '--max-budget-usd', '0']), /--max-budget-usd/);
  assert.match(크레딧.크레딧넘길까닭(['--append-system-prompt', '--', '--agents', '{}']), /--agents/);
  assert.match(크레딧.크레딧넘길까닭(['--agents', '{}', '--']), /--agents/);
});

test('GA4 · 프로모는 남은 $1.00 이상일 때만 쓰고, --max-budget-usd에는 여유 $0.50을 뺀 전달상한을 넘긴다', async t => {
  assert.equal(크레딧.프로모예산여유USD, 0.5);
  const 시작 = new Date(Date.now() - 3600 * 1000).toISOString();
  const 판 = 키판(t, [], { 프로모: [{ 이름: 'edge', 한도USD: 5, 한도시작: 시작 }, { 이름: 'short', 한도USD: 5, 한도시작: 시작 }] });
  장부쓰기(판, [{ 시각: new Date().toISOString(), 키이름: 'edge', 추정USD: 4 }, { 시각: new Date().toISOString(), 키이름: 'short', 추정USD: 4.01 }]);
  const 풀 = 크레딧.무료키후보조회(판.env);
  assert.deepEqual(풀.임박.map(k => [k.이름, k.남은한도USD, k.전달상한USD]), [['edge', 1, 0.5]]);
  assert.match(풀.건너뜀.find(x => x.이름 === 'short').까닭, /안전상한 도달\(남은 \$0\.99\)/);
  assert.deepEqual(크레딧.크레딧인자({ model: 'm', 넘길: [] }, 풀.임박[0]).slice(-2), ['--max-budget-usd', '0.50']);
  // 전달상한USD가 없으면 남은한도에서 여유를 빼 계산한다.
  assert.deepEqual(크레딧.크레딧인자({ model: 'm', 넘길: [] }, { 프로모소진: true, 남은한도USD: 3.333 }).slice(-2), ['--max-budget-usd', '2.83']);
  let 띄움 = 0;
  const r = await 크레딧.한번돌리기크레딧({ 띄우기: () => { 띄움++; throw new Error('띄우면 안 된다'); }, 지시문: 'x', 옵션: { model: 'm', 넘길: [] }, 후보: { 프로모소진: true, 남은한도USD: 0.99 } });
  assert.deepEqual([띄움, r.막힘사유], [0, '프로모소진키 남은 안전상한 부족']);
});

test('GA5 · 한도시작 뒤 그 키(이름 또는 지문)의 claude -p 실행 줄에 비용이 없으면 그 프로모 키를 빼고, 한도시작 앞 줄이나 다른 출처는 막지 않는다', t => {
  const 시작 = new Date(Date.now() - 3600 * 1000);
  const 지문 = 끝 => 크레딧.키지문계산(키값(끝));
  const 판 = 키판(t, [], { 프로모: [{ 이름: 'byName', 한도시작: 시작.toISOString() }, { 이름: 'byPrint', 한도시작: 시작.toISOString() }, { 이름: 'old', 한도시작: 시작.toISOString() }] });
  const 뒤 = new Date(시작.getTime() + 1000).toISOString(), 앞 = new Date(시작.getTime() - 1000).toISOString();
  장부쓰기(판, [
    { 시각: 뒤, 키이름: 'byName', 출처: 'claude-p', 추정USD: null },
    { 시각: 뒤, 키이름: 'renamed', 키지문: 지문('byPrint'), 출처: 'claude-p' },
    { 시각: 앞, 키이름: 'old', 출처: 'claude-p', 추정USD: null },
    { 시각: 뒤, 키이름: 'old', 추정USD: null },
  ]);
  const 풀 = 크레딧.무료키후보조회(판.env);
  assert.deepEqual(풀.임박.map(k => k.이름), ['old']);
  for (const n of ['byName', 'byPrint']) assert.equal(풀.건너뜀.find(x => x.이름 === n).까닭, '프로모소진키 비용 미확인 실행 이력이 있어 안전상한을 알 수 없다', n);
});

test('GA5 · 로컬 워커는 신호 종료를 보기 전에 크레딧 비용(모르면 null)을 먼저 남긴다', () => {
  const 글 = fs.readFileSync(path.join(__dirname, '..', 'tools', '오푸스워커.js'), 'utf8').split('\r\n').join('\n');
  const 실행 = 글.indexOf('await 한번돌리기크레딧({ 값: 확인.값');
  assert.ok(실행 > 0);
  const 기록 = 글.indexOf('무료크레딧.크레딧비용기록(', 실행), 신호 = 글.indexOf('if (임대.신호종료중) return 1;', 실행);
  assert.ok(기록 > 0 && 신호 > 0 && 기록 < 신호, '신호 종료 검사가 비용 기록보다 앞선다');
  assert.match(글.slice(기록, 신호), /키지문: 후보\.지문/);
});

test('GA6 · 프로모 한도시작이 미래 시각이면 뺀다', t => {
  const 판 = 키판(t, [], { 프로모: [{ 이름: 'future', 한도시작: new Date(Date.now() + 3600 * 1000).toISOString() }, { 이름: 'ok' }] });
  const 풀 = 크레딧.무료키후보조회(판.env);
  assert.deepEqual(풀.임박.map(k => k.이름), ['ok']);
  assert.equal(풀.건너뜀.find(x => x.이름 === 'future').까닭, '프로모소진키 한도시작이 미래 시각');
});

test('GA7 · 0.01 밑의 --max-budget-usd는 거절하고, 예산은 내림만 해 호출자 값을 올리지 않는다', () => {
  for (const v of ['0.005', '0.0099', '.001']) {
    assert.equal(크레딧.크레딧넘길까닭(['--max-budget-usd', v]), '--max-budget-usd 값은 0.01 이상이어야 한다', v);
    assert.equal(크레딧.크레딧넘길까닭([`--max-budget-usd=${v}`]), '--max-budget-usd 값은 0.01 이상이어야 한다', v);
  }
  assert.equal(크레딧.크레딧넘길까닭(['--max-budget-usd', '0.01']), null);
  const 프로모 = { 프로모소진: true, 남은한도USD: 10 };
  assert.deepEqual(크레딧.크레딧인자({ model: 'm', 넘길: ['--max-budget-usd', '0.01'] }, 프로모).slice(-2), ['--max-budget-usd', '0.01']);
  assert.deepEqual(크레딧.크레딧인자({ model: 'm', 넘길: ['--max-budget-usd', '0.019'] }, 프로모).slice(-2), ['--max-budget-usd', '0.01']);
  assert.deepEqual(크레딧.크레딧인자({ model: 'm', 넘길: ['--max-budget-usd', '0.29'] }, 프로모).slice(-2), ['--max-budget-usd', '0.29']);
});

test('GA8 · 프로모소진키에 갱신일이 적혀 있어도 소진 풀림은 갱신일이 아니라 만료일 다음 0시다', t => {
  const 지금 = new Date();
  const 판 = 키판(t, [], { 프로모: [{ 이름: 'promo', 만료더할일: 20, 갱신일: ((지금.getDate() + 1) % 28) + 1 }] });
  const 후보 = 크레딧.무료키후보조회(판.env, { 지금, 임박일수: 30 }).임박[0];
  assert.equal(후보.이름, 'promo');
  assert.equal(크레딧.키표시(후보, '소진', 판.경로, { 지금 }), true);
  assert.equal(판.상태().promo.풀림, new Date(지금.getFullYear(), 지금.getMonth(), 지금.getDate() + 21).toISOString());
});

// ── promo-drain-20261209-r2 재검수 회귀 시험 ───────────────────────────────────
test('r2 GA2 · GA11 · 센트 경계 바로 아래의 예산은 부동소수점 보정으로 올림되지 않고 정확히 내림된다', () => {
  const 프로모 = { 프로모소진: true, 남은한도USD: 10 };
  assert.deepEqual(크레딧.크레딧인자({ model: 'm', 넘길: ['--max-budget-usd', String(0.3 - 0.1)] }, 프로모).slice(-2), ['--max-budget-usd', '0.19']);
  assert.deepEqual(크레딧.크레딧인자({ model: 'm', 넘길: ['--max-budget-usd', '0.289999999999'] }, 프로모).slice(-2), ['--max-budget-usd', '0.28']);
  assert.deepEqual(크레딧.크레딧인자({ model: 'm', 넘길: ['--max-budget-usd', '0.29'] }, 프로모).slice(-2), ['--max-budget-usd', '0.29']);
  assert.match(크레딧.크레딧넘길까닭(['--max-budget-usd', '0.009999999999999999']), /--max-budget-usd/);
});

test('r2 GA3 · 스폰 전 키사전확인은 잔액이 $10에서 $8로 줄어도 새 상한으로 통과하고, $1 밑으로 떨어지면 거절한다', async t => {
  const 시작 = new Date(Date.now() - 3600 * 1000).toISOString();
  const 판 = 키판(t, [], { 프로모: [{ 이름: 'promo', 한도USD: 10, 한도시작: 시작 }] });
  const 후보 = 크레딧.무료키후보조회(판.env).임박[0];
  assert.equal(후보.남은한도USD, 10);
  // 다른 워커가 $2를 써서 남은한도가 $8이 된 상태에서 스폰 전 사전 확인은 통과하고 최신 상한($8)을 돌려준다.
  장부쓰기(판, [{ 시각: new Date().toISOString(), 키이름: 'promo', 키지문: 후보.지문, 추정USD: 2 }]);
  const ok = await 크레딧.키사전확인(후보, 판.경로, { fetch: async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ usage: { input_tokens: 8, output_tokens: 1 } }) }) });
  assert.equal(ok.됨, true, ok.사유);
  assert.ok(ok.후보.남은한도USD <= 8 && ok.후보.남은한도USD > 7.99, `남은한도 ${ok.후보.남은한도USD}`);
  // 반면 스폰 뒤 지시문직전키확인은 여전히 상한 감소를 거절한다.
  assert.match(크레딧.지시문직전키확인(후보, 판.경로).사유, /남은 안전상한이 줄어들어/);
  // 잔액이 $9.5 소비돼 $0.5만 남으면 스폰 전 사전 확인도 거절한다.
  장부쓰기(판, [{ 시각: new Date().toISOString(), 키이름: 'promo', 키지문: 후보.지문, 추정USD: 9.5 }]);
  const no = await 크레딧.키사전확인(후보, 판.경로, { fetch: async () => { throw new Error('호출하면 안 된다'); } });
  assert.equal(no.됨, false);
  assert.match(no.사유, /안전상한 도달/);
});

test('r2 GA4 · 행에 키지문이 적혀 있으면 이름이 같아도 다른 지문(옛 키)의 비용·미확인 이력이 새 키를 막지 않는다', t => {
  const 시작 = new Date(Date.now() - 3600 * 1000).toISOString();
  const 판 = 키판(t, [], { 프로모: [{ 이름: 'promo', 끝: 'new-key', 한도USD: 10, 한도시작: 시작 }] });
  const 옛지문 = 크레딧.키지문계산(키값('old-key'));
  장부쓰기(판, [
    { 시각: new Date().toISOString(), 키이름: 'promo', 키지문: 옛지문, 출처: 'claude-p', 추정USD: null },
    { 시각: new Date().toISOString(), 키이름: 'promo', 키지문: 옛지문, 추정USD: 9.8 },
  ]);
  const 풀 = 크레딧.무료키후보조회(판.env);
  assert.deepEqual(풀.임박.map(k => [k.이름, k.남은한도USD]), [['promo', 10]]);
});

test('r2 GA7 · 초기화·실행 중 한도USD를 $2에서 $10으로 올린 뒤 옛 상한($1.50) 예산초과에 닿으면 영구 소진 표시하지 않는다', t => {
  const 시작 = new Date(Date.now() - 3600 * 1000).toISOString();
  const 판 = 키판(t, [], { 프로모: [{ 이름: 'promo', 한도USD: 2, 한도시작: 시작 }] });
  const 띄울후보 = 크레딧.무료키후보조회(판.env).임박[0];
  // 한도를 $10으로 올리고 실행 비용 $1.51 기록 — $8.49가 남았으므로 소진 표시하지 않는다.
  const 목록 = JSON.parse(fs.readFileSync(판.경로.목록경로, 'utf8'));
  목록.프로모소진키[0].한도USD = 10;
  fs.writeFileSync(판.경로.목록경로, JSON.stringify(목록));
  장부쓰기(판, [{ 시각: new Date().toISOString(), 키이름: 'promo', 키지문: 띄울후보.지문, 출처: 'claude-p', 추정USD: 1.51 }]);
  assert.equal(크레딧.예산초과소진표시인가(띄울후보, 판.경로), false);
  // 로컬 end-to-end: 초기화 중 한도USD를 $2 → $10으로 올리고 budget(error_max_budget_usd)이 나도 상태 파일에 소진을 적지 않는다.
  const 로컬 = 로컬판(t, [], { 프로모: [{ 이름: 'promo', 만료더할일: 3, 한도USD: 2 }] });
  const r = 로컬.돌기({
    계획: { 'key-promo': 'budget' },
    처음바꿈: { 'key-promo': { promo: { 한도USD: 10 } } },
  });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(로컬.키.상태().promo, undefined, '한도 상향 뒤 옛 예산 초과에 영구 소진 표시를 남겼다');
  assert.match(r.stderr, /한도 상향으로 소진 표시 생략/);
});

test('r2 GA10 · 프로모 실행 전 예약 줄은 정산 시 풀리고, 사후 기록이 누락되거나 실패하면 다음 실행을 fail-closed로 막으며 예약 쓰기 실패 시 지시문을 보내지 않는다', t => {
  const 시작 = new Date(Date.now() - 3600 * 1000).toISOString();
  const 판 = 키판(t, [], { 프로모: [{ 이름: 'promo', 한도USD: 10, 한도시작: 시작 }] });
  const 후보 = 크레딧.무료키후보조회(판.env).임박[0];
  // ① 실행 전 예약만 남고 사후 기록이 누락(SIGKILL · 타임아웃 · 쓰기 실패)되면 다음 조회가 자동 차단된다.
  assert.equal(크레딧.프로모실행예약(판.경로, { 키이름: 'promo', 키지문: 후보.지문, model: 'm', 어디: 'local', 실행ID: 'run-1' }), true);
  let 풀 = 크레딧.무료키후보조회(판.env);
  assert.deepEqual(풀.임박, []);
  assert.match(풀.건너뜀.find(x => x.이름 === 'promo').까닭, /비용 미확인 실행 이력/);
  // ② 같은 실행ID로 사후 비용($7)이 정산되면 미정산 상태가 풀리고 남은한도 $3으로 이어진다.
  assert.equal(크레딧.크레딧비용기록(판.경로, { 키이름: 'promo', 키지문: 후보.지문, model: 'm', 비용USD: 7, 어디: 'local', 실행ID: 'run-1' }), true);
  풀 = 크레딧.무료키후보조회(판.env);
  assert.deepEqual(풀.임박.map(k => [k.이름, k.남은한도USD]), [['promo', 3]]);
  // ③ 실행 전 예약 기록 자체가 실패하면 false를 돌려 지시문을 보내지 못하게 한다.
  const 폴더 = path.join(판.d, 'ledger-is-dir');
  fs.mkdirSync(폴더);
  assert.equal(크레딧.프로모실행예약({ ...판.경로, 기록경로: 폴더 }, { 키이름: 'promo', 키지문: 후보.지문, model: 'm', 어디: 'local', 실행ID: 'run-2' }), false);
  // ④ 로컬 정상 실행은 pending 예약 줄과 같은 실행ID의 정산 줄을 모두 남기고 다음 조회가 정상 통과한다.
  const 로컬 = 로컬판(t, [], { 프로모: [{ 이름: 'promo', 만료더할일: 3, 한도USD: 20 }] });
  const r = 로컬.돌기();
  assert.equal(r.code, 0, r.stderr);
  const 줄들 = 로컬.키.기록();
  const 예약줄 = 줄들.find(x => x.용도 === 'opus-worker:local:pending');
  const 정산줄 = 줄들.find(x => x.용도 === 'opus-worker:local');
  assert.ok(예약줄?.실행ID && 예약줄.진행중 === true && 예약줄.추정USD === null);
  assert.equal(정산줄.실행ID, 예약줄.실행ID);
  assert.equal(크레딧.무료키후보조회(로컬.키.env).임박[0].이름, 'promo');
});
