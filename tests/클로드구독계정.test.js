'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 구독 = require('../tools/lib/클로드구독계정.js');

// 가짜 구독 폴더와 가짜 키만 쓴다. 실제 AppData · 보안 폴더 · 네트워크는 건드리지 않는다.
function 구독폴더(t, rows, 폴더들) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-claude-subs-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  for (const f of 폴더들) fs.mkdirSync(path.join(뿌리, 'accounts', f), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'board.json'), JSON.stringify({ version: 1, rows }));
  return 뿌리;
}
const 줄 = (folder, email, 덧 = {}) => ({ service: 'claude', source: 'auto', folder, email, state: 'ok', ...덧 });
const 지금 = 1_800_000_000_000;

test('사용률 낮은 계정부터 · 초기화가 지난 100% 계정은 0% · 만료 계정은 뺀다 · 이름에 전체 이메일이 없다', t => {
  const 뿌리 = 구독폴더(t, [
    줄('claude-aaa', 'aaa@example.com', { live: { weekly: { usedPercent: 80, resetsAt: 지금 + 1000 } } }),
    줄('claude-bbb', 'bbb@example.com', { live: { weekly: { usedPercent: 100, resetsAt: 지금 - 1000 } } }),
    줄('claude-ccc', 'ccc@example.com', { state: 'needs-login', live: { weekly: { usedPercent: 0 } } }),
    줄('claude-ddd', 'ddd@example.com', { loginUntil: 지금 - 1, live: { weekly: { usedPercent: 0 } } }),
    줄('claude-eee', 'eee@example.com', { loginUntil: 지금 + 1, live: { weekly: { usedPercent: 30 } } }),
    줄('claude-없는폴더', 'gone@example.com', { live: { weekly: { usedPercent: 0 } } }),
    { service: 'gpt', source: 'auto', folder: 'gpt-xxx', email: 'g@example.com' },
    { service: 'claude', source: 'manual', folder: 'claude-manual', email: 'm@example.com' },
  ], ['claude-aaa', 'claude-bbb', 'claude-ccc', 'claude-ddd', 'claude-eee', 'claude-zzz', 'gpt-xxx', 'claude-manual', 'claude-aaa.lock', 'claude-xxx.tmp', 'claude-zzz.bak']);
  const 목록 = 구독.클로드구독계정들({ subsDir: 뿌리, env: {}, now: 지금 });
  assert.deepEqual(목록.map(a => [a.이름, a.사용률]), [['기본', null], ['bbb', 0], ['eee', 30], ['claude-zzz', 50], ['aaa', 80]]);
  assert.equal(목록[0].configDir, null);
  assert.equal(목록[1].configDir, fs.realpathSync.native(path.join(뿌리, 'accounts', 'claude-bbb')));
  assert.ok(목록.every(a => !a.이름.includes('@')));
  // 솔리오가 토큰 갱신 중 만드는 잠금 · 임시 폴더(claude-<id>.lock 등)는 계정으로 줍지 않는다
  assert.ok(목록.every(a => !/\.(lock|tmp|bak)$/i.test(a.이름) && !/\.(lock|tmp|bak)$/i.test(a.configDir || '')));
  // 보드에 사용률이 없는 계정은 50으로 본다
  const 뿌리2 = 구독폴더(t, [줄('claude-p', 'p@example.com'), 줄('claude-q', 'q@example.com', { live: { weekly: { usedPercent: 10 } } })], ['claude-p', 'claude-q']);
  assert.deepEqual(구독.클로드구독계정들({ subsDir: 뿌리2, env: {}, now: 지금 }).map(a => a.이름), ['기본', 'q', 'p']);
});

test('CLAUDE_CONFIG_DIR가 있으면 그 폴더가 첫 후보이고 같은 계정은 두 번 넣지 않는다', t => {
  const 뿌리 = 구독폴더(t, [줄('claude-aaa', 'aaa@example.com'), 줄('claude-bbb', 'bbb@example.com', { live: { weekly: { usedPercent: 5 } } })], ['claude-aaa', 'claude-bbb']);
  const 지정 = path.join(뿌리, 'accounts', 'claude-aaa');
  const 목록 = 구독.클로드구독계정들({ subsDir: 뿌리, env: { CLAUDE_CONFIG_DIR: 지정 }, now: 지금 });
  assert.deepEqual(목록.map(a => a.이름), ['claude-aaa', 'bbb']);
  assert.equal(목록[0].configDir, fs.realpathSync.native(지정));
});

test('SYNK_CLAUDE_NO_ROTATE=1이면 다른 계정을 붙이지 않는다', t => {
  const 뿌리 = 구독폴더(t, [줄('claude-aaa', 'aaa@example.com')], ['claude-aaa']);
  assert.deepEqual(구독.클로드구독계정들({ subsDir: 뿌리, env: { SYNK_CLAUDE_NO_ROTATE: '1' }, now: 지금 }), [{ 이름: '기본', configDir: null, 사용률: null }]);
  const 지정 = path.join(뿌리, 'accounts', 'claude-aaa');
  const 목록 = 구독.클로드구독계정들({ subsDir: 뿌리, env: { SYNK_CLAUDE_NO_ROTATE: '1', CLAUDE_CONFIG_DIR: 지정 }, now: 지금 });
  assert.equal(목록.length, 1); assert.equal(목록[0].이름, 'claude-aaa');
});

test('구독이 끝난 계정(billingType none)은 초기화가 지나 0%로 보여도, 기본 로그인이어도 뺀다 · 믿는 시간은 부르는 쪽이 줄일 수 있다(12-19)', t => {
  const 뿌리 = 구독폴더(t, [
    줄('claude-aaa', 'aaa@example.com', { live: { weekly: { usedPercent: 100, resetsAt: 지금 - 1000 } } }), // 끝난 계정 — 옛 100%가 풀린 것처럼 보인다
    줄('claude-bbb', 'bbb@example.com', { live: { weekly: { usedPercent: 60, resetsAt: 지금 + 1000 } } }),
    줄('claude-ccc', 'ccc@example.com', { live: { weekly: { usedPercent: 70, resetsAt: 지금 + 1000 } } }),
  ], ['claude-aaa', 'claude-bbb', 'claude-ccc']);
  const 홈 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-claude-home-'));
  t.after(() => fs.rmSync(홈, { recursive: true, force: true }));
  const 자리 = n => path.join(뿌리, 'accounts', n);
  const 날 = 24 * 3600e3;
  const 적기 = (dir, 종류, 때 = 지금 - 3600e3) => fs.writeFileSync(path.join(dir, '.claude.json'), JSON.stringify({ oauthAccount: { billingType: 종류, profileFetchedAt: 때 } }));
  const 이름들 = (덧 = {}) => 구독.클로드구독계정조회({ subsDir: 뿌리, env: {}, now: 지금, 홈, ...덧 }).계정들.map(a => a.이름);

  적기(자리('claude-aaa'), 'none');
  적기(자리('claude-bbb'), 'stripe_subscription');
  fs.writeFileSync(path.join(자리('claude-ccc'), '.claude.json'), '{ 깨짐'); // 못 읽으면 모르는 것이라 빼지 않는다
  assert.equal(구독.구독끝났나(자리('claude-aaa'), { now: 지금 }), true);
  assert.equal(구독.구독끝났나(자리('claude-bbb'), { now: 지금 }), false);
  assert.equal(구독.구독끝났나(자리('claude-ccc'), { now: 지금 }), false);
  assert.deepEqual(이름들(), ['기본', 'bbb', 'ccc']);
  assert.deepEqual(이름들({ 끝남믿는: 0 }), ['기본', 'aaa', 'bbb', 'ccc'], '0이면 끝난 계정도 모두 돌려준다');
  assert.deepEqual(구독.클로드구독계정조회({ subsDir: 뿌리, env: {}, now: 지금, 홈 }).끝난들, ['aaa']);

  // 「끝남」이 이틀 넘게 낡았거나 앞날로 적혔거나 적힌 때를 모르면 믿지 않는다 — 그사이 다시 구독한 계정이 영영 빠지지 않게 한 번 부르고, 그때 CLI가 새로 적는다
  적기(자리('claude-aaa'), 'none', 지금 - 2 * 날 + 1000);
  assert.deepEqual(이름들(), ['기본', 'bbb', 'ccc']);
  for (const 때 of [지금 - 2 * 날, 지금 + 날, null]) {
    적기(자리('claude-aaa'), 'none', 때);
    assert.deepEqual(이름들(), ['기본', 'aaa', 'bbb', 'ccc'], String(때));
  }
  // 하루만 믿으면 하루가 지난 「끝남」은 다시 부른다(오푸스 워커)
  적기(자리('claude-aaa'), 'none', 지금 - 날 + 1000);
  assert.deepEqual(이름들({ 끝남믿는: 날 }), ['기본', 'bbb', 'ccc']);
  적기(자리('claude-aaa'), 'none', 지금 - 날);
  assert.deepEqual(이름들({ 끝남믿는: 날 }), ['기본', 'aaa', 'bbb', 'ccc']);
  assert.deepEqual(이름들(), ['기본', 'bbb', 'ccc'], '검수 목록은 그대로 이틀을 믿는다');
  // 워커가 불러 보고도 쓰지 못한 때를 남기면 정보가 아무리 낡았어도 그때부터 다시 센다. 구독 중이거나 모르는 계정에는 남기지 않는다(12-25)
  const 표 = n => path.join(자리(n), '.synk-ended-check');
  for (const n of ['claude-aaa', 'claude-bbb', 'claude-ccc']) { if (n === 'claude-aaa') 적기(자리(n), 'none', 지금 - 9 * 날); 구독.끝남확인적기(자리(n), { 홈, now: 지금 }); }
  assert.deepEqual(['claude-aaa', 'claude-bbb', 'claude-ccc'].map(n => fs.existsSync(표(n))), [true, false, false]);
  for (const [전, 남은] of [[날 - 1000, ['기본', 'bbb', 'ccc']], [날 + 1000, ['기본', 'aaa', 'bbb', 'ccc']]]) {
    fs.utimesSync(표('claude-aaa'), new Date(지금 - 전), new Date(지금 - 전));
    assert.deepEqual(이름들({ 끝남믿는: 날 }), 남은);
  }
  적기(자리('claude-aaa'), 'stripe_subscription', 지금 - 9 * 날);
  assert.equal(구독.구독끝났나(자리('claude-aaa'), { now: 지금 }), false, '다시 구독한 것으로 적히면 남긴 때와 상관없이 쓴다');
  fs.rmSync(표('claude-aaa'));
  적기(자리('claude-aaa'), 'none');

  // 기본 로그인은 ~/.claude.json과 ~/.claude/.claude.json 가운데 새로 적힌 쪽을 본다
  적기(홈, 'none');
  assert.deepEqual(이름들(), ['bbb', 'ccc']);
  fs.mkdirSync(path.join(홈, '.claude'));
  적기(path.join(홈, '.claude'), 'stripe_subscription', 지금 - 60e3);
  assert.deepEqual(이름들(), ['기본', 'bbb', 'ccc']);
  적기(path.join(홈, '.claude'), 'stripe_subscription', 지금 - 날);
  assert.deepEqual(이름들(), ['bbb', 'ccc']);
  assert.equal(구독.구독끝났나(null), false, '시험 안에서는 홈을 주지 않으면 실제 파일을 읽지 않는다');
  // 지정한 폴더(CLAUDE_CONFIG_DIR)도 끝났으면 뺀다
  assert.deepEqual(이름들({ env: { CLAUDE_CONFIG_DIR: 자리('claude-aaa') } }), ['bbb', 'ccc']);
  // 다시 구독해 정보가 새로 적히면 돌아온다
  적기(자리('claude-aaa'), 'stripe_subscription');
  assert.deepEqual(이름들(), ['aaa', 'bbb', 'ccc']);
  // 모두 끝났으면 맨 앞 하나를 돌려줘 실제 오류가 보이게 한다
  for (const n of ['claude-aaa', 'claude-bbb', 'claude-ccc']) 적기(자리(n), 'none');
  assert.deepEqual(구독.클로드구독계정조회({ subsDir: 뿌리, env: {}, now: 지금, 홈 }),
    { 계정들: [{ 이름: '기본', configDir: null, 사용률: null }], 끝난들: ['aaa', 'bbb', 'ccc'], 전체확인됨: true, 사유: null });
});

test('시험 중(NODE_TEST_CONTEXT)에는 실제 AppData 구독 폴더를 읽지 않는다 · 폴더가 없으면 기본 하나', t => {
  const 가짜앱데이터 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-appdata-'));
  t.after(() => fs.rmSync(가짜앱데이터, { recursive: true, force: true }));
  const subs = path.join(가짜앱데이터, 'SYNK Desktop', 'im.synk.platform.preview', 'AiSubscriptions');
  fs.mkdirSync(path.join(subs, 'accounts', 'claude-aaa'), { recursive: true });
  fs.writeFileSync(path.join(subs, 'board.json'), JSON.stringify({ rows: [줄('claude-aaa', 'aaa@example.com')] }));
  assert.equal(구독.기본구독폴더({ NODE_TEST_CONTEXT: 'child', APPDATA: 가짜앱데이터 }), null);
  assert.deepEqual(구독.클로드구독계정들({ env: { NODE_TEST_CONTEXT: 'child', APPDATA: 가짜앱데이터 } }), [{ 이름: '기본', configDir: null, 사용률: null }]);
  assert.ok(process.env.NODE_TEST_CONTEXT, 'node --test 안에서 돈다');
  assert.deepEqual(구독.클로드구독계정들(), [{ 이름: '기본', configDir: process.env.CLAUDE_CONFIG_DIR || null, 사용률: null }]);
  // SYNK_CLAUDE_SUBS_DIR로 직접 주면 그 폴더를 읽는다
  assert.deepEqual(구독.클로드구독계정들({ env: { NODE_TEST_CONTEXT: 'child', SYNK_CLAUDE_SUBS_DIR: subs }, now: 지금 }).map(a => a.이름), ['기본', 'aaa']);
  assert.deepEqual(구독.클로드구독계정들({ subsDir: path.join(가짜앱데이터, '없음'), env: {} }), [{ 이름: '기본', configDir: null, 사용률: null }]);
});

// ── 무료 API 크레딧 ──
function 키방(t) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-claude-free-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 키 = { 무료1: 'sk-ant-test-free1', 무료2: 'sk-ant-test-free2', 카드: 'sk-ant-test-card' };
  for (const [이름, 값] of Object.entries(키)) fs.writeFileSync(path.join(방, `${이름}.txt`), 값);
  fs.writeFileSync(path.join(방, '목록.json'), JSON.stringify({
    // 카드가 붙은 한도키는 순서와 상관없이 쓰지 않아야 한다
    키: [{ 이름: '무료1', 키파일: '무료1.txt', 갱신일: 3 }, { 이름: '무료2', 키파일: '무료2.txt', 갱신일: 20 }],
    한도키: [{ 이름: '카드', 키파일: '카드.txt', 갱신일: 1, 한도USD: 500 }],
  }));
  return { 키, 경로: { 목록경로: path.join(방, '목록.json'), 상태경로: path.join(방, '상태.json'), 기록경로: path.join(방, '기록.jsonl') }, 방 };
}
const 소진 = [400, { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } }];
function 가짜서버(규칙) {
  const 받은 = [];
  const fetchImpl = async (url, init) => {
    const 키 = init.headers['x-api-key'], body = JSON.parse(init.body);
    받은.push({ 키, body });
    const [status, 답] = 규칙(키, body);
    return { status, ok: status >= 200 && status < 300, text: async () => JSON.stringify(답) };
  };
  return { fetchImpl, 받은 };
}

test('무료 API 검수: 카드가 붙은 한도키는 절대 쓰지 않고 무료 키 사이를 돈다 · 모두 바닥나면 모두소진', async t => {
  const k = 키방(t);
  const 그림 = path.join(k.방, 'a.png');
  fs.writeFileSync(그림, Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'));
  // 갱신일 순서는 오늘 날짜에 따라 달라진다 — 처음 받은 무료 키는 바닥난 것으로, 그다음 키는 답하는 것으로 둔다
  let 처음 = null;
  const 서버 = 가짜서버((키, body) => {
    if (처음 === null) { 처음 = 키; return 소진; }
    return [200, { model: body.model, content: [{ type: 'text', text: '{"findings":' }, { type: 'text', text: '[]}' }], usage: { input_tokens: 1000, output_tokens: 200 } }];
  });
  const r = await 구독.클로드무료API검수({ prompt: '검수해 줘', schema: { type: 'object' }, images: [그림], ...k.경로, fetchImpl: 서버.fetchImpl });
  const 받은키 = 서버.받은.map(x => x.키);
  assert.equal(받은키.length, 2);
  assert.deepEqual([...받은키].sort(), [k.키.무료1, k.키.무료2].sort(), '바닥난 무료 키 → 다른 무료 키, 카드 키는 보지 않는다');
  const 쓴이름 = 받은키[1] === k.키.무료1 ? '무료1' : '무료2';
  assert.equal(r.text, '{"findings":[]}');
  assert.equal(r.키이름, 쓴이름);
  assert.equal(r.selectedModel, `claude-opus-5-6 (무료 API 크레딧 · ${쓴이름})`);
  assert.equal(r.invocationStarted, true);
  assert.ok(Math.abs(r.추정USD - (1000 * 4 + 200 * 20) / 1e6) < 1e-12);
  const 보낸 = 서버.받은[1].body;
  assert.equal(보낸.model, 'claude-opus-5-6');
  assert.equal(보낸.messages[0].content[0].type, 'image');
  assert.equal(보낸.messages[0].content[0].source.media_type, 'image/png');
  assert.equal(보낸.messages[0].content.at(-1).text, '검수해 줘');
  assert.match(보낸.system, /JSON 스키마/);

  // 무료2도 바닥나면(무료1은 이미 소진 표시) 카드 키로 넘어가지 않고 모두소진으로 끝난다
  const 서버2 = 가짜서버(() => 소진);
  await assert.rejects(() => 구독.클로드무료API검수({ prompt: 'x', ...k.경로, fetchImpl: 서버2.fetchImpl }),
    e => e.모두소진 === true && e.code === '클로드키_모두소진');
  assert.deepEqual(서버2.받은.map(x => x.키), [받은키[1]], '이미 소진 표시된 키는 다시 보내지 않고, 카드 키로 넘어가지 않는다');
  assert.ok(!fs.readFileSync(k.경로.기록경로, 'utf8').includes('"카드"'), '카드 키는 기록에도 없다');
});

test('무료 API 검수: Fable 모델은 API 크레딧으로 열리지 않아 거절한다', async t => {
  const k = 키방(t);
  const 서버 = 가짜서버(() => [200, {}]);
  for (const model of ['claude-fable-5-1', 'claude-fable-5-2']) {
    await assert.rejects(() => 구독.클로드무료API검수({ prompt: 'x', model, ...k.경로, fetchImpl: 서버.fetchImpl }), /API 크레딧으로 열리지 않는다/);
  }
  assert.equal(서버.받은.length, 0);
});
test('GA1 무료 API 검수: 구형 claude-opus-5-5를 명시하면 claude-opus-5-6으로 승격해 보낸다', async t => {
  const k = 키방(t);
  const 서버 = 가짜서버((키, body) => [200, { model: body.model, content: [{ type: 'text', text: '{}' }], usage: { input_tokens: 1, output_tokens: 1 } }]);
  const r = await 구독.클로드무료API검수({ prompt: 'x', model: 'claude-opus-5-5', ...k.경로, fetchImpl: 서버.fetchImpl });
  assert.equal(서버.받은[0].body.model, 'claude-opus-5-6');
  assert.match(r.selectedModel, /^claude-opus-5-6 \(무료 API 크레딧/);
});

test('GA2 무료 API 검수: 문자열이 아니거나 빈 모델은 보내기 전에 거절한다', async t => {
  const k = 키방(t);
  const 서버 = 가짜서버(() => [200, {}]);
  for (const model of [['claude-opus-5-6'], '', '   ', { id: 'claude-opus-5-6' }, null]) {
    await assert.rejects(() => 구독.클로드무료API검수({ prompt: 'x', model, ...k.경로, fetchImpl: 서버.fetchImpl }), /model이 비었거나 문자열이 아니다/);
  }
  assert.equal(서버.받은.length, 0);
});
// ── 12-03 1차 교차 검수 반영(GA1 · CA6 · GB2 · CB1 · CA3 · CA4) ──
test('GA1 · CA6 무료키모두바닥: 무료 키가 있고 모든 까닭이 크레딧 소진 · 만료 · 한도일 때만 참이다', () => {
  const 오류 = (건너뛴키, 뺀키 = []) => Object.assign(new Error('쓸 수 있는 키가 없다'), { code: '클로드키_모두소진', 건너뛴키, 뺀키 });
  assert.equal(구독.무료키모두바닥(오류([{ 이름: 'a', 이유: '크레딧소진' }], [{ 이름: 'b', 이유: '소진' }, { 이름: 'c', 이유: '만료' }, { 이름: 'd', 이유: '한도' }])), true);
  assert.equal(구독.무료키모두바닥(오류([], [])), false, '빈 목록(키가 하나도 없음)은 바닥난 것이 아니다');
  assert.equal(구독.무료키모두바닥(오류([{ 이름: 'a', 이유: '크레딧소진' }, { 이름: 'b', 이유: '키오류' }])), false, '401 키오류가 섞이면 아니다');
  assert.equal(구독.무료키모두바닥(오류([{ 이름: 'a', 이유: '키파일없음' }])), false, '키 파일이 없는 것은 바닥이 아니다');
  assert.equal(구독.무료키모두바닥(오류([], [{ 이름: 'a', 이유: '키오류' }])), false);
  assert.equal(구독.무료키모두바닥(Object.assign(new Error('x'), { code: '클로드키_요청실패', 건너뛴키: [{ 이름: 'a', 이유: '크레딧소진' }] })), false, '다른 코드는 아니다');
});

test('GA1 무료 API 검수: 키오류(401)가 섞였거나 목록이 비면 모두소진이 아니다', async t => {
  const k = 키방(t);
  // 무료1은 401, 무료2는 크레딧 소진 → 코드는 모두소진이지만 한도 생략 근거가 아니다
  const 서버 = 가짜서버((키) => (키 === k.키.무료1 ? [401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }] : 소진));
  await assert.rejects(() => 구독.클로드무료API검수({ prompt: 'x', ...k.경로, fetchImpl: 서버.fetchImpl }),
    e => e.code === '클로드키_모두소진' && e.모두소진 === false);
  // 무료 키가 하나도 없는 목록
  const 빈목록 = path.join(k.방, '빈목록.json');
  fs.writeFileSync(빈목록, JSON.stringify({ 키: [], 한도키: [{ 이름: '카드', 키파일: '카드.txt', 갱신일: 1, 한도USD: 500 }] }));
  const 서버2 = 가짜서버(() => [200, {}]);
  await assert.rejects(() => 구독.클로드무료API검수({ prompt: 'x', ...k.경로, 목록경로: 빈목록, fetchImpl: 서버2.fetchImpl }),
    e => e.code === '클로드키_모두소진' && e.모두소진 === false);
  assert.equal(서버2.받은.length, 0);
});

test('CA4 무료 API 검수: 추론을 요청에 싣지 않으므로 수준은 API 기본으로 적고 바란 추론은 따로 남긴다', async t => {
  const k = 키방(t);
  const 서버 = 가짜서버((키, body) => [200, { model: body.model, content: [{ type: 'text', text: '{}' }], usage: { input_tokens: 1, output_tokens: 1 } }]);
  const r = await 구독.클로드무료API검수({ prompt: 'x', 추론: 'high', ...k.경로, fetchImpl: 서버.fetchImpl });
  assert.equal(r.수준, 'API 기본');
  assert.equal(r.추론미지정, true);
  assert.equal(r.요청추론, 'high');
  assert.match(r.selectedModel, /^claude-opus-5-6 \(무료 API 크레딧 · 무료[12]\)$/);
  const 보낸 = 서버.받은[0].body;
  assert.equal(보낸.thinking, undefined); assert.equal(보낸.output_config, undefined, '실제로 보내지 않은 추론을 요청에 싣지 않는다');
});

test('GB2 클로드구독계정조회: 돌림을 끄거나 구독 폴더 · board.json · accounts/를 못 읽으면 전체확인됨이 거짓이다', t => {
  const 뿌리 = 구독폴더(t, [줄('claude-aaa', 'aaa@example.com')], ['claude-aaa']);
  const 됨 = 구독.클로드구독계정조회({ subsDir: 뿌리, env: {}, now: 지금 });
  assert.equal(됨.전체확인됨, true); assert.equal(됨.사유, null);
  assert.deepEqual(됨.계정들.map(a => a.이름), ['기본', 'aaa']);
  assert.deepEqual(구독.클로드구독계정들({ subsDir: 뿌리, env: {}, now: 지금 }), 됨.계정들, '옛 함수는 조회의 계정들을 그대로 돌려준다');

  const 끔 = 구독.클로드구독계정조회({ subsDir: 뿌리, env: { SYNK_CLAUDE_NO_ROTATE: '1' }, now: 지금 });
  assert.equal(끔.전체확인됨, false); assert.match(끔.사유, /SYNK_CLAUDE_NO_ROTATE/);
  const 없음 = 구독.클로드구독계정조회({ subsDir: path.join(뿌리, '없는폴더'), env: {}, now: 지금 });
  assert.equal(없음.전체확인됨, false); assert.deepEqual(없음.계정들.map(a => a.이름), ['기본']);
  assert.equal(구독.클로드구독계정조회({ subsDir: null, env: {}, now: 지금 }).전체확인됨, false);

  const 깨진보드 = 구독폴더(t, [], ['claude-aaa']);
  fs.writeFileSync(path.join(깨진보드, 'board.json'), '{ 깨짐');
  const 깨짐 = 구독.클로드구독계정조회({ subsDir: 깨진보드, env: {}, now: 지금 });
  assert.equal(깨짐.전체확인됨, false); assert.match(깨짐.사유, /board\.json/);
  const 계정없음 = 구독폴더(t, [], []);
  fs.rmSync(path.join(계정없음, 'accounts'), { recursive: true, force: true });
  const 빈 = 구독.클로드구독계정조회({ subsDir: 계정없음, env: {}, now: 지금 });
  assert.equal(빈.전체확인됨, false); assert.match(빈.사유, /accounts/);
});

test('GB2 CLI: 목록은 예전처럼 배열, 목록상세는 { 계정들, 끝난들, 전체확인됨, 사유 }', t => {
  const { spawnSync } = require('node:child_process');
  const 뿌리 = 구독폴더(t, [줄('claude-aaa', 'aaa@example.com')], ['claude-aaa']);
  const 도구 = path.join(__dirname, '..', 'tools', 'lib', '클로드구독계정.js');
  const 돌림 = (명령, 덧 = {}) => {
    const env = { ...process.env, SYNK_CLAUDE_SUBS_DIR: 뿌리, SYNK_CLAUDE_NO_ROTATE: '', ...덧 };
    delete env.CLAUDE_CONFIG_DIR;
    const r = spawnSync(process.execPath, [도구, 명령], { encoding: 'utf8', env });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  const 목록 = 돌림('목록');
  assert.ok(Array.isArray(목록)); assert.deepEqual(목록.map(a => a.이름), ['기본', 'aaa']);
  const 상세 = 돌림('목록상세');
  assert.equal(상세.전체확인됨, true); assert.equal(상세.사유, null); assert.deepEqual(상세.계정들, 목록);
  const 끔 = 돌림('목록상세', { SYNK_CLAUDE_NO_ROTATE: '1' });
  assert.equal(끔.전체확인됨, false); assert.equal(끔.계정들.length, 1); assert.match(끔.사유, /NO_ROTATE/);
});
