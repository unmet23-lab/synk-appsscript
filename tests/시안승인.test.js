'use strict';
// 텔레그램 첫 시안 승인(tools/시안승인.js · tools/lib/텔레그램시안.js · 2026-12-05) — 설계 v4 5절의 14개 시나리오.
//   실제 텔레그램에는 보내지 않는다(가짜 fetchImpl). 정본 장부와 실제 state.json은 건드리지 않는다(임시 장부 + 임시 state).
const test = require('node:test');
const assert = require('node:assert/strict');
const { 큰견줌 } = require('./lib/큰견줌.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 승인 = require('../tools/시안승인.js');
const tg = require('../tools/lib/텔레그램시안.js');
const 장부도구 = require('../tools/고르심장부.js');
const { 자식끄기 } = require('./lib/자식끄기.js');
const { loadWatch } = require('./_부하판정.cjs');

const 도구 = path.join(__dirname, '..', 'tools', '시안승인.js');
const 나 = 9990001;   // 가짜 chat_id — 실제 운영 대상 ID는 시험에 적지 않는다
const 대상 = `telegram:${나}`;
const 토큰 = `123456789:${'A'.repeat(32)}`;
const MB = 1024 * 1024;
// 시험의 git 자식이 실제 작업본을 가리키는 위치 변수를 물려받지 않게 지운다 — 임시 작업본의 git add가 실제 인덱스를 덮지 않게(GB2)
const 깃위치변수 = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR'];
// Windows 환경 변수는 대소문자를 가리지 않는다 — git_index_file처럼 소문자로 들어온 위치 변수도 지운다(GA10).
// 명시적으로 넘긴 git 설정(GIT_CONFIG_NOSYSTEM 등)은 지운 뒤 다시 덮는다
function 격리깃env(더 = {}) {
  const e = { ...process.env };
  for (const k of Object.keys(e)) if (/^git_/i.test(k)) delete e[k];
  return Object.assign(e, 더);
}
/** 시험 git의 작성자 · 설정 — 격리깃env가 GIT_*를 모두 지우므로 작성자 정보 없는 실행기에서도 커밋되게 명시적으로 넘긴다(final2 GB2 · CB1) */
const 시험깃설정 = Object.freeze({
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(os.tmpdir(), 'synk-ops-test-no-global-config'), GIT_TERMINAL_PROMPT: '0',
  GIT_AUTHOR_NAME: '시험', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: '시험', GIT_COMMITTER_EMAIL: 'test@example.invalid',
});
/** 이 state의 OS 잠금(state.lock.sqlite)을 지금 잡을 수 있는가 — 파일 유무가 아니라 실제 획득을 시도한다(GB7 · CB1) */
function 잠금가능(상태파일) {
  const l = 승인.잠그기(승인.잠금경로(상태파일), { 기다림ms: 0 });
  if (l.busy) return false;
  l.풀기();
  return true;
}
const 공식말 = (후보 = []) => new Set(['텔레그램 버튼: 좋아', '텔레그램 버튼: 다시', '텔레그램 단독답장: 좋아', '텔레그램 단독답장: 다시', ...후보.map((x) => `텔레그램 버튼: ${x}`)]);

function 판짜기(t, { 허용 = String(나) } = {}) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-preview-'));
  if (t) t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const 상태 = path.join(폴더, 'pa', 'state.json');
  // 시험 봇 설정 파일을 명시한다 — 운영 설정 파일이 없는 실행기에서도 격리망검사가 「운영 토큰과 대조할 수 없음」으로 거절하지 않게(final2 GC1)
  const 시험설정 = path.join(폴더, 'test-telegram.env');
  fs.writeFileSync(시험설정, `TELEGRAM_BOT_TOKEN=${토큰}\nTELEGRAM_ALLOWED_USERS=${허용}\n`);
  const env = { SYNK_TELEGRAM_BOT_TOKEN: 토큰, SYNK_TELEGRAM_ALLOWED_USERS: 허용, SYNK_TELEGRAM_ENV: 시험설정, SYNK_PREVIEW_APPROVAL_STATE: 상태, LOCALAPPDATA: path.join(폴더, 'local') };
  return { 폴더, env, 상태, 장부: path.join(폴더, '고르심.jsonl'), 피드백: path.join(폴더, 'pa', 'feedback.jsonl'), 잠금: path.join(폴더, 'pa', 'state.lock.sqlite') };
}

/** 운영 판 흉내 — state가 (시험용 LOCALAPPDATA 아래의) 운영 기본 경로다. 예약받기 · 운영 사본 갱신은 별도 state를 거절하므로(GB1) 이 판으로 시험한다 */
function 기본판짜기(t) {
  const 판 = 판짜기(t);
  const 상태 = path.join(판.env.LOCALAPPDATA, 'synk', 'preview-approval', 'state.json');
  const 폴더 = path.dirname(상태);
  return { ...판, 상태, env: { ...판.env, SYNK_PREVIEW_APPROVAL_STATE: 상태 }, 피드백: path.join(폴더, 'feedback.jsonl'), 잠금: path.join(폴더, 'state.lock.sqlite') };
}
/** 기본판에 보낼 때 — 장부도 「정본」으로 보고 게시는 하지 않는다 */
const 기본보내기 = (판) => ({ 보내기: { _기본장부: 판.장부, _게시: { 종류: '일반', 장부올리기: async () => null } } });

const 응답 = (status, data) => ({ ok: status >= 200 && status < 300, status, json: async () => data });

/** 가짜 Bot API — 호출을 모두 적고, getUpdates는 큐에서 하나씩 돌려준다. message_id는 실제처럼 채팅 안에서 겹치지 않는다 */
let 다음 = 1000;
function 가짜(큐 = [], 바꿈 = {}) {
  const 호출 = [];
  const fetchImpl = async (url, init) => {
    const method = String(url).split('/').pop();
    assert.equal(init.redirect, 'error');
    assert.ok(init.signal, '모든 요청에 시간 제한 신호가 있다');
    let body;
    if (init.body instanceof FormData) body = Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : { 파일: v.name, 크기: v.size }]));
    else body = JSON.parse(init.body);
    호출.push({ method, body });
    if (바꿈[method]) { const r = await 바꿈[method](body, 호출, init); if (r) return r; }
    if (method === 'getUpdates') return 응답(200, { ok: true, result: 큐.shift() || [] });
    if (method.startsWith('send')) return 응답(200, { ok: true, result: { message_id: 다음++ } });
    return 응답(200, { ok: true, result: true });
  };
  return { fetchImpl, 호출, 이름들: () => 호출.map((c) => c.method) };
}

const 버튼 = (update_id, id, 항목, 끝, { chat = 나, from = 나, type = 'private', message_id = 항목.message_id } = {}) => ({
  update_id, callback_query: { id: String(id), from: { id: from }, data: `ap:${항목.token}:${끝}`, message: { message_id, chat: { id: chat, type } } },
});
const 답장 = (update_id, text, 대상id, { chat = 나, from = 나, type = 'private', message_id = 5000 + update_id, date = 1764900000 + update_id } = {}) => ({
  update_id, message: { message_id, date, text, from: { id: from }, chat: { id: chat, type }, reply_to_message: { message_id: 대상id } },
});
const 일반 = (update_id, text) => ({ update_id, message: { message_id: 7000 + update_id, date: 1764900000, text, from: { id: 나 }, chat: { id: 나, type: 'private' } } });

const 줄들 = (파일) => (fs.existsSync(파일) ? fs.readFileSync(파일, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const 상태 = (판) => JSON.parse(fs.readFileSync(판.상태, 'utf8'));
const 항목 = (판, 묶음) => Object.values(상태(판).items).filter((x) => x.묶음 === 묶음).sort((a, b) => String(b.sentAt).localeCompare(String(a.sentAt)))[0];

function 예측적기(장부, 묶음, { 후보 = ['A=창가 옆빛 판'], 누가 = '아르곤', 고름 = 'A', 때, 뒤늦게 = false } = {}) {
  장부도구.예측({ 묶음, 편: '시험 편', 단계: '이미지', 후보, 누가, 고름, ...(때 ? { 때 } : {}), ...(뒤늦게 ? { 뒤늦게 } : {}) }, 장부);
}

async function 보내둠(판, 묶음, 더 = {}) {
  if (!더.예측없이) 예측적기(판.장부, 묶음, 더);
  const f = 가짜();
  const r = await 승인.보내기({ 대상, 묶음, 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl, ...(더.보내기 || {}) });
  assert.equal(r.ok, true, JSON.stringify(r));
  return 항목(판, 묶음);
}

const 받기 = (판, f, 더 = {}) => 승인.받기({ 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl, ...더 });

// ── 1 ──
test('1. 예측 없는 묶음 · 이미 결정된 묶음은 보내기를 거절하고, 예측과 함께 보내면 predictionEvents(뒤늦게 포함)를 저장한다', async (t) => {
  const 판 = 판짜기(t);
  const f = 가짜();
  let r = await 승인.보내기({ 대상, 묶음: 'n1', 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl });
  assert.equal(r.ok, false); assert.equal(r.코드, 1); assert.match(r.error, /예측이 없다/);
  const cli = spawnSync(process.execPath, [도구, '보내기', '--묶음', 'n1', '--장부', 판.장부], { encoding: 'utf8', env: { ...process.env, ...판.env } });
  assert.equal(cli.status, 1, cli.stderr); assert.match(cli.stderr, /예측이 없다/);

  예측적기(판.장부, 'done', {}); 장부도구.고르심({ 묶음: 'done', 고름: 'A', 말씀: 'PC에서 A' }, 판.장부);
  r = await 승인.보내기({ 대상, 묶음: 'done', 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl });
  assert.equal(r.코드, 1); assert.match(r.error, /고르심이 이미 적혀 있다 — 수정 시안은 새 묶음 id\(예: done-r2\)/);
  예측적기(판.장부, 'shut', {}); 장부도구.닫기({ 묶음: 'shut', 까닭: '폐기' }, 판.장부);
  r = await 승인.보내기({ 대상, 묶음: 'shut', 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl });
  assert.match(r.error, /닫음이 이미 적혀 있다/);
  assert.equal(f.호출.length, 0, '거절은 네트워크 호출 전에 끝난다');

  예측적기(판.장부, 'p1', { 누가: '아르곤', 때: '2026-12-05T01:00:00.000Z' });
  예측적기(판.장부, 'p1', { 누가: 'opus', 때: '2026-12-05T01:01:00.000Z', 뒤늦게: true });
  r = await 승인.보내기({ 대상, 묶음: 'p1', 누가: 'gpt', 고름: 'A', 설명: '첫 화면 한 장', 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl });
  assert.equal(r.ok, true, JSON.stringify(r));
  const it = 항목(판, 'p1');
  assert.equal(it.status, 'pending');
  assert.equal(it.predictionEvents.length, 3);
  assert.deepEqual(it.predictionEvents.map((e) => e.누가), ['아르곤', 'opus', 'gpt']);
  assert.equal(it.predictionEvents[1].뒤늦게, true, '뒤늦게 칸이 그대로 남는다');
  assert.deepEqual(it.predictionEvents, 줄들(판.장부).filter((e) => e.묶음 === 'p1'), '장부의 원본 사건 그대로');
  const 보냄 = f.호출.find((c) => c.method === 'sendMessage');
  assert.match(보냄.body.text, /「시험 편」 이미지 첫 시안이에요/);
  assert.deepEqual(보냄.body.reply_markup.inline_keyboard[0].map((b) => b.callback_data), [`ap:${it.token}:ok`, `ap:${it.token}:no`]);
  assert.equal(String(보냄.body.chat_id), String(나));

  // 같은 묶음 재발송 → 이전 토큰은 superseded, 이전 버튼 지우기 시도
  const f2 = 가짜();
  r = await 승인.보내기({ 대상, 묶음: 'p1', 장부: 판.장부, env: 판.env, fetchImpl: f2.fetchImpl });
  assert.deepEqual(r.superseded, [it.token]);
  assert.equal(상태(판).items[it.token].status, 'superseded');
  assert.ok(f2.이름들().includes('editMessageReplyMarkup'));
});

// ── 2 ──
test('2. 워크트리에서 보낸 뒤 예측 2건 중 1건만 있는 장부로 받으면 빠진 예측을 건별로 되살리고(뒤늦게 보존) 고르심을 적는다', async (t) => {
  const 판 = 판짜기(t);
  예측적기(판.장부, 'w1', { 누가: '아르곤', 때: '2026-12-05T01:00:00.000Z' });
  예측적기(판.장부, 'w1', { 누가: 'opus', 때: '2026-12-05T01:05:00.000Z', 뒤늦게: true });
  const it = await 보내둠(판, 'w1', { 예측없이: true });
  const 원본 = 줄들(판.장부);
  const 다른장부 = path.join(판.폴더, '운영', '고르심.jsonl');
  fs.mkdirSync(path.dirname(다른장부), { recursive: true });
  fs.writeFileSync(다른장부, `${JSON.stringify(원본[0])}\n`);   // 둘째 예측이 쓰이기 전에 끊긴 장부
  const f = 가짜([[버튼(10, 'cbw1', it, 'ok')]]);
  const r = await 승인.받기({ 장부: 다른장부, env: 판.env, fetchImpl: f.fetchImpl });
  assert.equal(r.ok, true, JSON.stringify(r));
  const 뒤 = 줄들(다른장부);
  assert.equal(뒤.length, 3);
  assert.deepEqual(뒤[1], 원본[1], '빠진 둘째 예측이 필드 그대로(뒤늦게: true 포함) 되살아난다');
  assert.equal(뒤[1].뒤늦게, true);
  assert.equal(뒤[2].종류, '고르심'); assert.deepEqual(뒤[2].고름, ['A']); assert.equal(뒤[2].말씀, '텔레그램 버튼: 좋아');
  assert.equal(장부도구.예측사건복원(it.predictionEvents, 다른장부), 0, '다시 돌려도 더 붙지 않는다');
});

// ── 3 ──
test('3. PC에서 먼저 고르심이 적힌 묶음에 버튼이 늦게 오면 장부를 건드리지 않고 지연응답으로 닫는다', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'pc1');
  장부도구.고르심({ 묶음: 'pc1', 고름: 'A', 말씀: 'PC에서 A로 확정' }, 판.장부);
  const 앞 = fs.readFileSync(판.장부, 'utf8');
  const f = 가짜([[버튼(20, 'cbpc', it, 'no')]]);
  const r = await 받기(판, f);
  assert.equal(r.ok, true);
  assert.equal(fs.readFileSync(판.장부, 'utf8'), 앞, '고르심기록은 한 바이트도 바뀌지 않는다');
  const fb = 줄들(판.피드백);
  assert.equal(fb.length, 1); assert.equal(fb[0].판정, '지연응답'); assert.equal(fb[0].시도, '반려');
  assert.equal(항목(판, 'pc1').status, 'closed');
  const 답 = f.호출.filter((c) => c.method === 'sendMessage').map((c) => c.body.text);
  assert.ok(답.includes('이미 PC에서 결정된 시안이라 기록을 바꾸지 않았어요.'));
  assert.equal(장부도구.고르심멱등({ 묶음: 'pc1', 고름: ['A'], 말씀: 'x', 출처id: 'tg-cb:000000000000' }, 판.장부).상태, '이미결정');
});

// ── 4 ──
test('4. 버튼: 후보 1개는 좋아 · 다시, 2~4개는 후보 줄 + 모두 다시, callback_data는 64바이트 안, 쉼표 이름과 5개 이상은 거절', async (t) => {
  const 판 = 판짜기(t);
  const 하나 = 승인.버튼만들기('0123456789', ['A']);
  assert.deepEqual(하나.inline_keyboard.map((r) => r.map((b) => b.text)), [['👍 좋아', '🔄 다시']]);
  const 셋 = 승인.버튼만들기('abcdef0123', ['창가', '위빛', '역광']);
  assert.deepEqual(셋.inline_keyboard[0].map((b) => b.callback_data), ['ap:abcdef0123:c:0', 'ap:abcdef0123:c:1', 'ap:abcdef0123:c:2']);
  assert.deepEqual(셋.inline_keyboard[1].map((b) => [b.text, b.callback_data]), [['🔄 모두 다시', 'ap:abcdef0123:no']]);
  for (const b of [...하나.inline_keyboard.flat(), ...승인.버튼만들기('ffffffffff', ['a', 'b', 'c', 'd']).inline_keyboard.flat()]) {
    assert.ok(Buffer.byteLength(b.callback_data) <= 64);
    assert.match(b.callback_data, /^ap:[0-9a-f]{10}:(ok|no|c:[0-3])$/);
  }
  const f = 가짜();
  let r = await 승인.보내기({ 대상, 묶음: 'c1', 편: '편', 단계: '이미지', 후보: ['A,B=쉼표 든 이름', 'C=다른 판'], 누가: '아르곤', 고름: 'C', 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl });
  assert.equal(r.코드, 1); assert.match(r.error, /쉼표/);
  r = await 승인.보내기({ 대상, 묶음: 'c2', 편: '편', 단계: '이미지', 후보: ['A=1', 'B=2', 'C=3', 'D=4', 'E=5'], 누가: '아르곤', 고름: 'A', 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl });
  assert.match(r.error, /1~4개/);
  assert.equal(fs.existsSync(판.장부), false, '거절한 보내기는 예측도 적지 않는다');

  // 다중 후보 실제 보내기 → 둘째 후보 버튼 → 공식 장부에 후보 이름 고정 문구 · 고름은 배열 그대로
  const it = await 보내둠(판, 'm1', { 후보: ['가=창가', '나=위빛', '다=역광'], 고름: '가' });
  assert.deepEqual(it.후보, ['가', '나', '다']);
  const g = 가짜([[버튼(30, 'cbm1', it, 'c:1')]]);
  await 받기(판, g);
  const 끝 = 줄들(판.장부).at(-1);
  assert.deepEqual([끝.종류, 끝.고름, 끝.말씀], ['고르심', ['나'], '텔레그램 버튼: 나']);
  assert.equal(장부도구.고르심멱등({ 묶음: 'm1', 고름: ['나'], 말씀: 'x', 출처id: 끝.출처id }, 판.장부).상태, '중복');
});

// ── 5 ──
test('5. 미디어: 사진 · 영상(120초) · mp3 · ogg(400이면 문서) · wav 문서 · 크기 초과/400/없는 파일은 글 폴백 · 업로드 시간 초과는 uncertain', async (t) => {
  const 판 = 판짜기(t);
  const 파일 = (이름, 크기 = 16) => { const p = path.join(판.폴더, 이름); fs.writeFileSync(p, Buffer.alloc(크기, 1)); return p; };
  const 버튼들 = 승인.버튼만들기('0123456789', ['A']);
  const 한도기록 = [];
  const 원래 = AbortSignal.timeout;
  AbortSignal.timeout = (ms) => { 한도기록.push(ms); return 원래.call(AbortSignal, ms); };
  t.after(() => { AbortSignal.timeout = 원래; });
  const 보내 = async (p, 바꿈 = {}, 더 = {}) => { const f = 가짜([], 바꿈); 한도기록.length = 0; const r = await tg.시안보내기(`telegram:${나}`, { text: '시안', filePath: p, relPath: p ? `out/${path.basename(p)}` : '', replyMarkup: 버튼들, fetchImpl: f.fetchImpl, env: 판.env, ...더 }); return { r, f }; };

  let { r, f } = await 보내(파일('a.png'));
  assert.equal(r.method, 'sendPhoto'); assert.equal(f.호출[0].body.photo.파일, 'a.png');
  assert.deepEqual(JSON.parse(f.호출[0].body.reply_markup), 버튼들); assert.equal(f.호출[0].body.chat_id, String(나));
  ({ r, f } = await 보내(파일('b.mp4')));
  assert.equal(r.method, 'sendVideo'); assert.deepEqual(한도기록, [120_000], '미디어 업로드는 120초');
  ({ r } = await 보내(파일('b.mov'))); assert.equal(r.method, 'sendVideo');
  ({ r } = await 보내(파일('c.mp3'))); assert.equal(r.method, 'sendAudio');
  ({ r } = await 보내(파일('c.m4a'))); assert.equal(r.method, 'sendAudio');
  ({ r, f } = await 보내(파일('d.ogg'), { sendVoice: async () => 응답(400, { ok: false, description: 'Bad Request: VOICE_MESSAGES_FORBIDDEN' }) }));
  assert.equal(r.ok, true); assert.equal(r.method, 'sendDocument'); assert.deepEqual(f.이름들(), ['sendVoice', 'sendDocument']);
  ({ r, f } = await 보내(파일('e.wav'))); assert.equal(r.method, 'sendDocument'); assert.equal(f.호출[0].body.document.파일, 'e.wav');

  ({ r, f } = await 보내(파일('big.png', 10 * MB + 1)));
  assert.deepEqual(f.이름들(), ['sendMessage'], '크기 초과는 올리지 않고 글로');
  assert.match(f.호출[0].body.text, /out\/big\.png — 파일이 너무 커요/); assert.deepEqual(f.호출[0].body.reply_markup, 버튼들);
  assert.deepEqual(한도기록, [15_000], '일반 JSON 요청은 15초');
  ({ r, f } = await 보내(파일('x.png'), { sendPhoto: async () => 응답(400, { ok: false, description: 'Bad Request: IMAGE_PROCESS_FAILED' }) }));
  assert.equal(r.ok, true); assert.equal(r.method, 'sendMessage'); assert.match(r.fallback, /받지 않았어요/); assert.deepEqual(f.이름들(), ['sendPhoto', 'sendMessage']);
  ({ r, f } = await 보내(파일('y.gif'))); assert.match(f.호출[0].body.text, /지원하지 않는 형식\(\.gif\)/);
  ({ r, f } = await 보내(path.join(판.폴더, '없음.png'))); assert.match(f.호출[0].body.text, /파일이 없어요/); assert.equal(f.호출[0].method, 'sendMessage');

  const 시간초과 = async () => { const e = new Error('The operation was aborted due to timeout'); e.name = 'TimeoutError'; throw e; };
  ({ r, f } = await 보내(파일('slow.mp4'), { sendVideo: 시간초과 }));
  assert.equal(r.ok, false); assert.equal(r.delivery, 'uncertain'); assert.deepEqual(f.이름들(), ['sendVideo'], '중복 발송을 막으려 글로 폴백하지 않는다');
  ({ r, f } = await 보내(파일('cut.png'), { sendPhoto: async () => { throw new TypeError('fetch failed'); } }));
  assert.equal(r.delivery, 'uncertain'); assert.deepEqual(f.이름들(), ['sendPhoto']);
  ({ r } = await 보내(파일('z.png'), { sendPhoto: async () => 응답(401, { ok: false, description: `Unauthorized bot${토큰}` }) }));
  assert.equal(r.ok, false); assert.ok(!r.error.includes(토큰), '토큰을 가린다');

  // 보내기 명령도 같은 길 — 업로드 시간 초과면 pending으로 확정하지 않고 sending 예약으로만 남긴다(5분 뒤 정리, GA7)
  예측적기(판.장부, 'v1', {});
  const g = 가짜([], { sendVideo: 시간초과 });
  const 결과 = await 승인.보내기({ 대상, 묶음: 'v1', 파일: 파일('v.mp4'), 장부: 판.장부, env: 판.env, fetchImpl: g.fetchImpl });
  assert.equal(결과.ok, false); assert.equal(결과.delivery, 'uncertain');
  assert.deepEqual(Object.values(상태(판).items).map((x) => [x.묶음, x.status, x.message_id]), [['v1', 'sending', undefined]]);
  // 확실한 실패(401)는 예약을 지운다
  const 남김 = 상태(판);
  const h = 가짜([], { sendVideo: async () => 응답(401, { ok: false, description: 'Unauthorized' }) });
  const 실패 = await 승인.보내기({ 대상, 묶음: 'v1', 파일: 파일('v.mp4'), 장부: 판.장부, env: 판.env, fetchImpl: h.fetchImpl });
  assert.equal(실패.ok, false); assert.equal(실패.delivery, 'failed');
  assert.deepEqual(상태(판).items, 남김.items, '실패한 발송의 예약은 남지 않는다');
});

// ── 6 ──
test('6. 허용 밖 사용자 · 그룹 채팅은 무시하고, 다른 chat_id에서 같은 message_id로 온 답장도 받지 않는다', async (t) => {
  const 판 = 판짜기(t, { 허용: `${나},777` });
  const it = await 보내둠(판, 'u1');
  const 앞 = fs.readFileSync(판.장부, 'utf8');
  const f = 가짜([[
    버튼(40, 'x1', it, 'ok', { from: 999 }),
    버튼(41, 'x2', it, 'ok', { type: 'group' }),
    버튼(42, 'x3', it, 'ok', { chat: 777, from: 777 }),
    답장(43, '좋아', it.message_id, { chat: 777, from: 777 }),
    답장(44, '좋아', it.message_id, { from: 999 }),
    답장(45, '좋아', it.message_id, { type: 'supergroup' }),
  ]]);
  const r = await 받기(판, f);
  assert.equal(r.ok, true);
  assert.ok(r.처리.every((x) => x.무시), JSON.stringify(r.처리));
  assert.equal(fs.readFileSync(판.장부, 'utf8'), 앞);
  assert.equal(fs.existsSync(판.피드백), false);
  assert.equal(항목(판, 'u1').status, 'pending');
  assert.equal(상태(판).last_update_id, 45);
  assert.deepEqual(f.이름들(), ['getUpdates'], '답장도 보내지 않는다');
});

// ── 7 ──
test('7. 시안에 대한 답장이 아닌 일반 대화는 읽지도 저장하지도 않는다(로컬 · 공개 모두 0줄)', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'g1');
  const 앞 = fs.readFileSync(판.장부, 'utf8');
  const f = 가짜([[일반(50, '오늘 저녁 뭐 먹지 좋아'), 일반(51, '다시'), 답장(52, '좋아', 99999)]]);
  const r = await 받기(판, f);
  assert.deepEqual(r.처리.map((x) => x.무시), ['일반 대화', '일반 대화', '등록 안 된 메시지']);
  assert.equal(fs.readFileSync(판.장부, 'utf8'), 앞);
  assert.equal(fs.existsSync(판.피드백), false);
  assert.equal(항목(판, 'g1').status, 'pending');
  assert.ok(!fs.readFileSync(판.상태, 'utf8').includes('저녁'), 'state.json에도 남지 않는다');
  assert.equal(it.status, 'pending');
});

// ── 8 ──
test('8. 「좋아」 버튼 → 로컬 feedback + 공개 장부(고정 문구 + 해시 출처id), 끊긴 뒤 다시 돌려도 중복 0건, 버튼 지우고 확인 답장', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'ok1');
  const 갱신 = [버튼(60, 'cb-ok-1', it, 'ok')];
  const 끊기전 = fs.readFileSync(판.상태, 'utf8');
  const f = 가짜([갱신]);
  const r = await 받기(판, f);
  assert.equal(r.ok, true, JSON.stringify(r));
  const 고르심들 = 줄들(판.장부).filter((e) => e.종류 === '고르심');
  assert.equal(고르심들.length, 1);
  assert.equal(고르심들[0].말씀, '텔레그램 버튼: 좋아');
  assert.match(고르심들[0].출처id, /^tg-cb:[0-9a-f]{12}$/);
  assert.ok(!fs.readFileSync(판.장부, 'utf8').includes('cb-ok-1') && !fs.readFileSync(판.장부, 'utf8').includes(String(나)), '공개 장부에 callback id · chat_id 원문이 없다');
  const fb = 줄들(판.피드백);
  assert.equal(fb.length, 1); assert.equal(fb[0].판정, '승인'); assert.deepEqual(fb[0].고름, ['A']);
  assert.equal(항목(판, 'ok1').status, 'approved');
  assert.deepEqual(f.이름들(), ['getUpdates', 'answerCallbackQuery', 'editMessageReplyMarkup', 'sendMessage']);
  assert.deepEqual(f.호출[2].body.reply_markup, { inline_keyboard: [] });
  assert.match(f.호출[3].body.text, /좋아로 기록했어요/);

  // state.json 저장 직전에 끊긴 것처럼 되돌리고 같은 갱신을 다시 받는다
  fs.writeFileSync(판.상태, 끊기전);
  const g = 가짜([갱신]);
  const 다시 = await 받기(판, g);
  assert.equal(다시.ok, true);
  assert.equal(줄들(판.장부).filter((e) => e.종류 === '고르심').length, 1, '공개 장부 중복 0건');
  assert.equal(줄들(판.피드백).length, 1, '로컬 feedback 중복 0건');
  assert.equal(항목(판, 'ok1').status, 'approved');
  // 같은 갱신이 또 와도(processedKeys) 아무것도 하지 않는다
  const h = 가짜([갱신]);
  await 받기(판, h);
  assert.deepEqual(h.이름들(), ['getUpdates']);
});

// ── 9 ──
test('9. 「다시」 버튼 → 반려 + 후속 안내, 개인정보 · 비밀키가 든 지적 답장은 로컬에만 비밀값을 가려 적고 공개 장부는 그대로', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'no1');
  const f = 가짜([[버튼(70, 'cb-no-1', it, 'no')]]);
  await 받기(판, f);
  const 반려 = 줄들(판.장부).filter((e) => e.종류 === '고르심');
  assert.deepEqual([반려.length, 반려[0].말씀, 반려[0].고름], [1, '텔레그램 버튼: 다시', []]);
  const 뒤 = 항목(판, 'no1');
  assert.equal(뒤.status, 'rejected');
  assert.ok(Number.isInteger(뒤.followup_message_id));
  assert.match(f.호출.find((c) => c.method === 'sendMessage').body.text, /어떤 점을 고칠지 이 메시지에 답장으로/);

  const 장부앞 = fs.readFileSync(판.장부, 'utf8');
  const 비밀 = 'sk-proj-abcdefghijklmnopqrstuvwx1234';
  const 지적 = `홍길동 선생님 얼굴이 어색해요. 서울시 강남구 테헤란로 1, hong@example.com, 010-1234-5678로 연락. 키 ${비밀} 봇 ${토큰}`;
  const g = 가짜([[답장(71, 지적, 뒤.followup_message_id)]]);
  const r = await 받기(판, g);
  assert.equal(r.처리[0].판정, '지적');
  const 공개 = fs.readFileSync(판.장부, 'utf8');
  assert.equal(공개, 장부앞, '공개 장부에는 자유 서술 0바이트, 기존 결정 불변');
  for (const s of ['홍길동', '테헤란로', 'hong@example.com', '010-1234-5678', 비밀, 토큰]) assert.ok(!공개.includes(s), s);
  for (const e of 줄들(판.장부).filter((x) => x.종류 === '고르심')) assert.ok(공식말().has(e.말씀), e.말씀);
  const fb = 줄들(판.피드백).at(-1);
  assert.equal(fb.판정, '지적');
  assert.match(fb.글, /홍길동/, '지적 원문은 비공개 로컬에 남는다');
  assert.ok(!fb.글.includes(비밀) && !fb.글.includes(토큰), '비밀값은 가린다');
  assert.match(fb.글, /\[비밀값\]/);
  assert.ok(승인.가리기('x'.repeat(900)).length <= 500);
  assert.match(g.호출.at(-1).body.text, /지적을 남겼어요/);
});

// ── 10 ──
test('10. 텍스트 답장은 단독 확정 표현만 판정하고, 반대 · 모호한 문장은 로컬 메모만 남기고 pending을 유지한다', async (t) => {
  const 판 = 판짜기(t);
  assert.deepEqual(승인.단독판정(' 좋아! ', 1), { 판정: '승인' });
  assert.deepEqual(승인.단독판정('OK.', 1), { 판정: '승인' });
  assert.equal(승인.단독판정('좋아', 3), null, '후보가 여럿이면 후보를 집어야 한다');
  assert.deepEqual(승인.단독판정('다시: 목소리 느림', 1), { 판정: '반려', 지적: '목소리 느림' });
  assert.deepEqual(승인.단독판정('다시 뽑아', 1), { 판정: '반려' });
  for (const s of ['다시 봐도 좋네', '별로 고칠 데 없어', '좋아 보이진 않는데', '좋아?', '이대로는 좀']) assert.equal(승인.단독판정(s, 1), null, s);

  const it = await 보내둠(판, 't1');
  const f = 가짜([[답장(80, '다시 봐도 좋네', it.message_id), 답장(81, '별로 고칠 데 없어', it.message_id), 답장(82, '좋아 보이진 않는데', it.message_id)]]);
  const r = await 받기(판, f);
  assert.deepEqual(r.처리.map((x) => x.판정), ['메모', '메모', '메모']);
  assert.equal(항목(판, 't1').status, 'pending');
  assert.equal(줄들(판.장부).filter((e) => e.종류 === '고르심').length, 0);
  assert.deepEqual(줄들(판.피드백).map((x) => x.글), ['다시 봐도 좋네', '별로 고칠 데 없어', '좋아 보이진 않는데']);
  assert.ok(f.호출.filter((c) => c.method === 'sendMessage').length > 0, '확정 방법 안내가 한 통 이상 나간다');
  assert.ok(f.호출.filter((c) => c.method === 'sendMessage').every((c) => c.body.text === '메모는 남겼어요. 확정은 위 버튼(좋아/다시)으로 눌러 주세요.'));

  const g = 가짜([[답장(83, '좋아!', it.message_id)]]);
  await 받기(판, g);
  assert.equal(항목(판, 't1').status, 'approved');
  assert.equal(줄들(판.장부).at(-1).말씀, '텔레그램 단독답장: 좋아');
  assert.match(줄들(판.장부).at(-1).출처id, /^tg-msg:[0-9a-f]{12}$/);

  const it2 = await 보내둠(판, 't2');
  await 받기(판, 가짜([[답장(84, '다시: 목소리 느림', it2.message_id)]]));
  assert.equal(항목(판, 't2').status, 'rejected');
  const 끝 = 줄들(판.장부).at(-1);
  assert.deepEqual([끝.묶음, 끝.말씀, 끝.고름], ['t2', '텔레그램 단독답장: 다시', []]);
  assert.ok(!fs.readFileSync(판.장부, 'utf8').includes('목소리'), '지적 원문은 공개 장부에 없다');
  assert.equal(줄들(판.피드백).at(-1).지적, '목소리 느림');

  const it3 = await 보내둠(판, 't3', { 후보: ['가=하나', '나=둘'], 고름: '가' });
  const r3 = await 받기(판, 가짜([[답장(85, '좋아', it3.message_id)]]));
  assert.equal(r3.처리[0].판정, '메모', '다중 후보에서 후보를 집지 않은 좋아는 메모');
  assert.equal(항목(판, 't3').status, 'pending');
});

// ── 11 ──
test('11. answerCallbackQuery 만료 무시 · 409면 상태 불변 · 6일 공백 뒤 offset 생략 · 101/102 중 102에서 끊기면 101까지만 전진', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'o1');
  // 만료된 콜백 응답(400)이어도 기록은 끝난다
  const f = 가짜([[버튼(101, 'old-cb', it, 'ok')]], { answerCallbackQuery: async () => 응답(400, { ok: false, description: 'Bad Request: query is too old and response timeout expired' }) });
  let r = await 받기(판, f);
  assert.equal(r.ok, true); assert.equal(항목(판, 'o1').status, 'approved');

  // 409 → 상태 · 오프셋 그대로
  const 앞 = fs.readFileSync(판.상태, 'utf8');
  r = await 받기(판, 가짜([], { getUpdates: async () => 응답(409, { ok: false, description: 'Conflict: terminated by other getUpdates request' }) }));
  assert.equal(r.ok, false); assert.equal(r.code, 'CONFLICT_OTHER_POLLER_OR_WEBHOOK'); assert.equal(r.status, 409);
  assert.equal(fs.readFileSync(판.상태, 'utf8'), 앞);
  const cli409 = await tg.업데이트받기({ fetchImpl: 가짜([], { getUpdates: async () => 응답(409, { ok: false }) }).fetchImpl, env: 판.env });
  assert.equal(cli409.code, 'CONFLICT_OTHER_POLLER_OR_WEBHOOK');

  // 이어서 받을 때는 offset = last + 1
  const 이어 = 가짜([[]]);
  await 받기(판, 이어);
  assert.equal(이어.호출[0].body.offset, 102);

  // 6일(144시간) 넘게 비면 offset을 빼고, 옛 update_id와 같은 번호라도 새 callback id면 정상 처리
  const it2 = await 보내둠(판, 'o2');
  const s = 상태(판); s.last_update_at = new Date(Date.now() - 145 * 3600_000).toISOString(); fs.writeFileSync(판.상태, JSON.stringify(s));
  const 공백 = 가짜([[버튼(101, 'new-cb', it2, 'ok')]]);
  r = await 받기(판, 공백);
  assert.equal('offset' in 공백.호출[0].body, false, 'offset 생략');
  assert.equal(r.처리[0].판정, '승인'); assert.equal(항목(판, 'o2').status, 'approved');
  // 6일 공백 뒤 빈 응답이면 last_update_id = null
  const s2 = 상태(판); s2.last_update_at = new Date(Date.now() - 200 * 3600_000).toISOString(); fs.writeFileSync(판.상태, JSON.stringify(s2));
  await 받기(판, 가짜([[]]));
  assert.equal(상태(판).last_update_id, null);

  // 101 · 102를 한 번에 받았는데 102 처리 중에 끊김 → 101까지만 전진, 102는 다음 회차에 그대로 받는다
  const a = await 보내둠(판, 'o3'); const b = await 보내둠(판, 'o4');
  const 두건 = [버튼(201, 'cb-a', a, 'ok'), 버튼(202, 'cb-b', b, 'no')];
  r = await 받기(판, 가짜([두건]), { 훅: { 처리전: (u) => { if (u.update_id === 202) throw new Error('일부러 끊음'); } } });
  assert.equal(r.ok, false); assert.match(r.error, /일부러 끊음/);
  assert.equal(상태(판).last_update_id, 201);
  assert.equal(항목(판, 'o3').status, 'approved'); assert.equal(항목(판, 'o4').status, 'pending');
  const 다음 = 가짜([[두건[1]]]);
  r = await 받기(판, 다음);
  assert.equal(다음.호출[0].body.offset, 202);
  assert.equal(항목(판, 'o4').status, 'rejected'); assert.equal(상태(판).last_update_id, 202);
});

// ── 12 ──
/** 다른 프로세스가 OS 잠금(BEGIN IMMEDIATE)을 쥐게 한다 → { 자식, 끝남 } (잡은 뒤 돌아온다) */
async function 잠금쥔자식(파일) {
  const { spawn } = require('node:child_process');
  const lib = path.join(__dirname, '..', 'tools', 'lib', 'OS잠금.js');
  const 자식 = spawn(process.execPath, ['-e', `const l = require(${JSON.stringify(lib)}).OS잠금(${JSON.stringify(파일)}, { 기다림ms: 5000 }); if (l.busy) process.exit(9); console.log('held'); setInterval(() => {}, 1000);`], { stdio: ['ignore', 'pipe', 'inherit'] });
  const 끝남 = new Promise((res) => 자식.on('exit', (code, signal) => res({ code, signal })));
  await new Promise((res, rej) => { 자식.stdout.once('data', res); 자식.once('exit', () => rej(new Error('자식이 잠금을 잡지 못했다'))); });
  return { 자식, 끝남 };
}

test('12. 잠금: 다른 프로세스가 OS 잠금을 쥐면 받기는 busy(네트워크 0회), 그 프로세스가 강제 종료되면 즉시 잡는다 · 낡은 잠금 파일은 생기지 않는다', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'l1');
  assert.equal(승인.잠금경로(판.상태), path.join(path.dirname(판.상태), 'state.lock.sqlite'));
  const { 자식, 끝남 } = await 잠금쥔자식(승인.잠금경로(판.상태));
  t.after(() => { try { 자식.kill('SIGKILL'); } catch { /* 이미 끝남 */ } });
  // 본문이 깨져도 자식을 끄고 끝난 것을 본 뒤에 나간다. 먼저 건 폴더 지우기(판짜기)가 자식이 쥔 잠금 DB 때문에 윈도우에서 던지면
  // 위의 자식 끄기가 빠지고, setInterval로 사는 자식이 시험 파일을 붙든다(tests/lib/자식끄기.js).
  try {
    let f = 가짜([[버튼(301, 'cb-l', it, 'ok')]]);
    const 시작 = Date.now();
    let r = await 받기(판, f);
    assert.deepEqual(r, { ok: true, busy: true, reason: '다른 수신이 실행 중' });
    assert.ok(Date.now() - 시작 < 1500, '받기는 기다리지 않는다');
    assert.equal(f.호출.length, 0, '바쁘면 네트워크 0회');
    // 보내기 · 닫기는 기다리다 못 잡으면 거절한다(작은 대기로 확인)
    const 닫기잠금 = 승인.잠그기(승인.잠금경로(판.상태), { 기다림ms: 100 });
    assert.equal(닫기잠금.busy, true);
    // 강제 종료(크래시) — 커널이 잠금을 바로 거둔다. 만료 · PID 판정 없이 다음 받기가 곧바로 잡는다
    자식.kill('SIGKILL');
    await 끝남;
    r = await 받기(판, f);
    assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.busy, undefined);
    assert.deepEqual(r.처리.map((x) => x.판정), ['승인']);
    // 끝나면 제 잠금을 푼다 — 같은 프로세스에서 바로 다시 잡힌다. 잠금 DB 말고 다른 잠금 · 회수 파일은 남지 않는다
    const l = 승인.잠그기(승인.잠금경로(판.상태));
    assert.equal(l.busy, undefined); assert.equal(l.확인(), true);
    assert.equal(승인.잠그기(승인.잠금경로(판.상태)).busy, true, '같은 프로세스의 다른 연결도 막는다');
    l.풀기(); assert.equal(l.확인(), false);
    assert.throws(() => l.지키기(), 승인.잠금잃음, '푼 손잡이로는 쓰지 않는다');
    assert.deepEqual(fs.readdirSync(path.dirname(판.상태)).filter((x) => /lock/.test(x) && x !== 'state.lock.sqlite'), []);
  } finally {
    await 자식끄기(자식);
  }
});

// ── 13 ──
test('13. 격리: --장부와 state 중 하나만 별도면 종료 2, 둘 다 별도면 게시 0회, 운영 사본 정본에서는 쓰기 전 · 후 남은장부적기 뒤 state 저장', async (t) => {
  const 판 = 판짜기(t);
  const { SYNK_PREVIEW_APPROVAL_STATE: _, ...상태없는env } = 판.env;
  let r = await 승인.받기({ 장부: 판.장부, env: 상태없는env, fetchImpl: 가짜().fetchImpl });
  assert.equal(r.코드, 2); assert.match(r.error, /--장부만/);
  r = await 승인.받기({ env: 판.env, fetchImpl: 가짜().fetchImpl });
  assert.equal(r.코드, 2); assert.match(r.error, /SYNK_PREVIEW_APPROVAL_STATE만/);
  r = await 승인.보내기({ 대상, 묶음: 'x', env: 판.env });
  assert.equal(r.코드, 2);
  const cli = spawnSync(process.execPath, [도구, '받기', '--장부', 판.장부], { encoding: 'utf8', env: { ...process.env, ...상태없는env, SYNK_PREVIEW_APPROVAL_STATE: '' } });
  assert.equal(cli.status, 2, cli.stdout + cli.stderr);
  const cli2 = spawnSync(process.execPath, [도구, '받기', '--올리기안함'], { encoding: 'utf8', env: { ...process.env, ...판.env } });
  assert.equal(cli2.status, 2); assert.match(cli2.stderr, /--올리기안함은 받지 않는다/);

  // 둘 다 별도 → 게시 함수를 주입해도 한 번도 부르지 않는다
  const 부름 = [];
  const 첩자 = { 종류: '운영', 남은장부적기: (...a) => 부름.push(['남은', ...a]), 장부올리기: async (...a) => { 부름.push(['올림', ...a]); return {}; } };
  const it = await 보내둠(판, 'i1');
  r = await 승인.받기({ 장부: 판.장부, env: 판.env, fetchImpl: 가짜([[버튼(400, 'cb-i1', it, 'ok')]]).fetchImpl, _게시: 첩자 });
  assert.equal(r.격리, true); assert.equal(r.게시방식, '격리'); assert.equal(부름.length, 0);

  // 운영 사본 정본(기본 경로로 본다) → ① 남은장부적기 ② 장부 덧붙이기 ③ 남은장부적기 ④ state 저장
  const 운영판 = 판짜기(t);
  const it2 = await 보내둠(운영판, 'i2');
  const 차례 = [];
  const 운영첩자 = {
    종류: '운영',
    남은장부적기: (경로들, 결과) => 차례.push({ 경로들, 결과, 고르심수: 줄들(운영판.장부).filter((e) => e.종류 === '고르심').length, 저장된상태: 항목(운영판, 'i2').status }),
    장부올리기: async () => { 차례.push('올림'); return {}; },
  };
  r = await 승인.받기({ 장부: 운영판.장부, env: 운영판.env, fetchImpl: 가짜([[버튼(401, 'cb-i2', it2, 'ok')]]).fetchImpl, _기본장부: 운영판.장부, _기본상태: 운영판.상태, _게시: 운영첩자 });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.격리, false); assert.equal(r.게시방식, '운영');
  assert.equal(차례.length, 2, '올리기(git)는 부르지 않고 남은장부에만 두 번 등록');
  assert.deepEqual(차례.map((x) => x.경로들), [['docs/_ops/고르심기록.jsonl'], ['docs/_ops/고르심기록.jsonl']]);
  assert.deepEqual(차례.map((x) => x.고르심수), [0, 1], '쓰기 전 한 번, 쓰기 직후 한 번');
  assert.deepEqual(차례.map((x) => x.저장된상태), ['pending', 'pending'], 'state.json은 두 번째 등록 뒤에 저장한다');
  assert.equal(항목(운영판, 'i2').status, 'approved');

  // 공용 작업본 · 워크트리 정본 → 잠금을 푼 뒤 장부올리기 1회
  const 일반판 = 판짜기(t);
  const it3 = await 보내둠(일반판, 'i3');
  const 올림 = [];
  r = await 승인.받기({ 장부: 일반판.장부, env: 일반판.env, fetchImpl: 가짜([[버튼(402, 'cb-i3', it3, 'ok')]]).fetchImpl, _기본장부: 일반판.장부, _기본상태: 일반판.상태,
    _게시: { 종류: '일반', 장부올리기: async (경로들) => { 올림.push({ 경로들, 잠금가능: 잠금가능(일반판.상태) }); return { 결과: '건너뜀' }; } } });
  assert.deepEqual(올림, [{ 경로들: ['docs/_ops/고르심기록.jsonl'], 잠금가능: true }], '게시 때는 OS 잠금이 이미 풀려 있다');
});

// ── 14 ──
/** 임시 bare origin · 공용 작업본 · 운영 사본(운영사본.만들기). 실제 저장소 · 전역 git 설정 · %LOCALAPPDATA%는 건드리지 않는다 */
async function 운영판짜기(t) {
  const { execFileSync } = require('node:child_process');
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-preview-ops-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  const 깃 = (폴더, ...a) => execFileSync('git', ['-c', 'core.quotepath=false', ...a], { cwd: 폴더, encoding: 'utf8', env: 격리깃env(시험깃설정), stdio: ['pipe', 'pipe', 'pipe'] });
  const 원격 = path.join(뿌리, 'origin.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'master', 원격], { env: 격리깃env(시험깃설정), stdio: 'pipe' });
  const 공용 = path.join(뿌리, '공용');
  fs.mkdirSync(공용);
  깃(공용, 'init', '-q', '-b', 'master');
  깃(공용, 'config', 'core.autocrlf', 'false');
  깃(공용, 'config', 'extensions.worktreeConfig', 'true');
  const 바탕 = {
    'tools/git-storage-policy.json': fs.readFileSync(path.join(__dirname, '..', 'tools', 'git-storage-policy.json'), 'utf8'),
    '.gitignore': 'node_modules/\n*.lock.sqlite*\n', 'tools/a.js': '1\n', 'docs/_ops/고르심기록.jsonl': '',
  };
  for (const [p, v] of Object.entries(바탕)) { fs.mkdirSync(path.dirname(path.join(공용, p)), { recursive: true }); fs.writeFileSync(path.join(공용, p), v); }
  깃(공용, 'add', '-A'); 깃(공용, 'commit', '-q', '-m', '바탕');
  깃(공용, 'remote', 'add', 'origin', 원격); 깃(공용, 'push', '-q', 'origin', 'master'); 깃(공용, 'fetch', '-q', 'origin');
  const 상태폴더 = path.join(뿌리, '상태');
  const r = await require('../tools/운영사본.js').만들기({ 저장소: 공용, 상태폴더, 실행: true });
  assert.equal(r.결과, '만듦', JSON.stringify(r));
  return { 공용, 상태폴더, 운영: r.경로, 원격파일: (p) => execFileSync('git', ['--git-dir', 원격, 'show', `master:${p}`], { encoding: 'utf8', env: 격리깃env(시험깃설정), stdio: 'pipe' }) };
}

test('14. 운영 사본 갱신(예약 회차)이 시안 승인을 비차단으로 받는다 — 부른곳이 있으면 0회, 대기 0건이면 네트워크 0회, 텔레그램 오류에도 갱신 완료, 승인은 같은 회차에 장부까지 push', async (t) => {
  const 운영도구 = require('../tools/운영사본.js');
  const 판 = 기본판짜기(t);
  // 예약 환경을 흉내 낸다: process.env(시안 상태 · 봇 토큰 · git 격리) · 전역 fetch를 바꾸고 끝나면 되돌린다.
  // git 격리 env는 운영판짜기의 첫 git commit 전부터 적용한다 — 작성자 정보 없는 실행기 · 전역 설정에 기대지 않게(GA5 · CA2)
  // 끔 스위치 · 시험 봇 설정 파일은 비운다 — 운영 설정 파일(telegram.env)과 대조하는 예약 회차를 흉내 낸다(final2 GB2)
  const 바꿀env = {
    ...판.env, SYNK_운영사본_헤르메스: undefined, SYNK_PREVIEW_APPROVAL_ENABLED: undefined, SYNK_TELEGRAM_ENV: undefined,
    ...시험깃설정,
    ...Object.fromEntries(깃위치변수.map((k) => [k, undefined])),   // 갱신 안의 git도 실제 작업본 위치 변수를 보지 않게(GB2)
  };
  // 운영 설정 파일 흉내 — 시험 봇과 다른 운영 토큰이 시험용 LOCALAPPDATA의 telegram.env에 있다(운영 설정 파일이 없는 실행기에서도 같게, final2 GC1)
  const 운영설정흉내 = (로컬) => { fs.mkdirSync(path.join(로컬, 'synk'), { recursive: true }); fs.writeFileSync(path.join(로컬, 'synk', 'telegram.env'), `TELEGRAM_BOT_TOKEN=444444444:${'P'.repeat(32)}\nTELEGRAM_ALLOWED_USERS=${나}\n`); };
  운영설정흉내(판.env.LOCALAPPDATA);
  const 앞env = {};
  for (const [k, v] of Object.entries(바꿀env)) { 앞env[k] = process.env[k]; if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  const 앞fetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = 앞fetch; for (const [k, v] of Object.entries(앞env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  앞env.SYNK_운영사본_상태 = process.env.SYNK_운영사본_상태;
  const 운 = await 운영판짜기(t);
  process.env.SYNK_운영사본_상태 = 운.상태폴더;
  const 헤르메스 = () => ({ 결과: '맞음' });
  const 갱신 = (더 = {}) => 운영도구.갱신({ 저장소: 운.공용, 상태폴더: 운.상태폴더, 실행: true, 헤르메스, ...더 });

  // ① 대기 시안이 있어도 바로올리기가 부른 갱신(부른곳)은 텔레그램을 부르지 않는다
  const it = await 보내둠(판, 'o1', 기본보내기(판));   // 보내기는 별도 장부 파일에 — 받을 때 predictionEvents로 운영 사본 정본 장부에 되살린다
  let f = 가짜([[버튼(500, 'cb-o1', it, 'ok')]]);
  globalThis.fetch = f.fetchImpl;
  let r = await 갱신({ 부른곳: '바로올리기' });
  assert.equal(r.결과, '같음', JSON.stringify(r));
  assert.equal(r.시안승인, undefined); assert.equal(f.호출.length, 0);
  assert.equal(항목(판, 'o1').status, 'pending');

  // ② 부른곳 없는 예약 회차 · 대기 0건(7일 지난 결정만) → 네트워크 0회, 갱신은 그대로
  const 빈 = 기본판짜기(t);
  운영설정흉내(빈.env.LOCALAPPDATA);
  fs.mkdirSync(path.dirname(빈.상태), { recursive: true });
  fs.writeFileSync(빈.상태, JSON.stringify({ items: { aaaaaaaaaa: { token: 'aaaaaaaaaa', 묶음: '옛', status: 'approved', decidedAt: new Date(Date.now() - 8 * 86400_000).toISOString() } } }));
  process.env.SYNK_PREVIEW_APPROVAL_STATE = 빈.상태; process.env.LOCALAPPDATA = 빈.env.LOCALAPPDATA;
  // 대기 0건이면 수신 직전의 추가 git fetch(--refmap=)도 부르지 않는다(GA5) — git 추적 기록으로 실제 실행을 센다
  const 추적 = path.join(빈.폴더, 'git-trace.txt');
  const 앞추적 = process.env.GIT_TRACE; process.env.GIT_TRACE = 추적;
  t.after(() => { if (앞추적 === undefined) delete process.env.GIT_TRACE; else process.env.GIT_TRACE = 앞추적; });
  const 추가fetch = () => (fs.existsSync(추적) ? fs.readFileSync(추적, 'utf8') : '').split(/\r?\n/).filter((l) => /fetch/.test(l) && l.includes('--refmap=')).length;
  r = await 갱신();
  assert.equal(r.결과, '같음', JSON.stringify(r));
  assert.deepEqual(r.시안승인, { ok: true, skipped: true, 이유: '대기 없음' }); assert.equal(f.호출.length, 0);
  assert.ok(fs.existsSync(추적), 'git 추적이 켜져 있다'); assert.equal(추가fetch(), 0, '대기 0건이면 추가 git fetch 0회');
  // 운영 기본이 아닌 별도 state로 운영 사본 정본을 받으려 하면 거절한다(GB1) — 시험 시안이 운영 장부에 섞이지 않게
  const 별도 = 판짜기(t);
  fs.mkdirSync(path.dirname(별도.상태), { recursive: true });
  fs.writeFileSync(별도.상태, JSON.stringify({ items: { bbbbbbbbbb: { token: 'bbbbbbbbbb', 묶음: '별도', status: 'pending', sentAt: new Date().toISOString() } } }));
  process.env.SYNK_PREVIEW_APPROVAL_STATE = 별도.상태;
  r = await 갱신();
  assert.equal(r.결과, '같음', JSON.stringify(r)); assert.equal(r.시안승인.코드, 2); assert.match(r.시안승인.error, /SYNK_PREVIEW_APPROVAL_STATE만/);
  // (GC1) 시험 자리에서 SYNK_PREVIEW_APPROVAL_STATE가 실제 운영 기본 상태(프로세스 시작 때 LOCALAPPDATA 기준)를 가리키면 절대 받지 않는다.
  //   대기 확인 전에 끝나므로 실제 state는 읽지도 쓰지도 않고, 텔레그램 · 추가 fetch도 0회다
  const 진짜기본 = 승인.기본상태경로({ LOCALAPPDATA: 앞env.LOCALAPPDATA });
  process.env.SYNK_PREVIEW_APPROVAL_STATE = 진짜기본;
  const 앞추가 = 추가fetch();
  r = await 갱신();
  assert.equal(r.결과, '같음', JSON.stringify(r));
  assert.equal(r.시안승인.skipped, true, JSON.stringify(r.시안승인)); assert.match(r.시안승인.이유, /운영 기본 상태라 받지 않는다/);
  assert.equal(f.호출.length, 0); assert.equal(추가fetch(), 앞추가);
  // (GA11) 모듈 로드 뒤 LOCALAPPDATA를 바꾸고 그 자리의 기본 state를 주면서 시험 봇 토큰 없이 운영 설정을 물려받는 구성 — 받지 않는다
  const 옮긴곳 = path.join(빈.폴더, '옮긴local');
  const 앞토큰 = process.env.SYNK_TELEGRAM_BOT_TOKEN; delete process.env.SYNK_TELEGRAM_BOT_TOKEN;
  process.env.LOCALAPPDATA = 옮긴곳; process.env.SYNK_PREVIEW_APPROVAL_STATE = 승인.기본상태경로({ LOCALAPPDATA: 옮긴곳 });
  r = await 갱신();
  assert.equal(r.시안승인.skipped, true, JSON.stringify(r.시안승인)); assert.match(r.시안승인.이유, /운영 봇 토큰이라 받지 않는다/);
  // (GA11) 별도 state라도 시험 봇 토큰 없이 운영 설정을 물려받는 구성이면 받지 않는다
  process.env.LOCALAPPDATA = 판.env.LOCALAPPDATA; process.env.SYNK_PREVIEW_APPROVAL_STATE = 별도.상태;
  r = await 갱신();
  process.env.SYNK_TELEGRAM_BOT_TOKEN = 앞토큰;
  assert.equal(r.시안승인.skipped, true, JSON.stringify(r.시안승인)); assert.match(r.시안승인.이유, /운영 봇 토큰이라 받지 않는다/);
  assert.equal(f.호출.length, 0); assert.equal(추가fetch(), 앞추가);
  process.env.SYNK_PREVIEW_APPROVAL_STATE = 판.상태; process.env.LOCALAPPDATA = 판.env.LOCALAPPDATA;

  // ③ 대기 시안이 있고 텔레그램이 오류를 내도(getUpdates 500 · fetch 예외) 갱신은 정상으로 끝나고 장부 · state는 그대로
  globalThis.fetch = 가짜([], { getUpdates: async () => 응답(500, { ok: false, description: '서버 오류' }) }).fetchImpl;
  r = await 갱신();
  assert.equal(r.결과, '같음', JSON.stringify(r)); assert.equal(r.시안승인.ok, false);
  globalThis.fetch = async () => { throw new Error('네트워크 끊김'); };
  r = await 갱신();
  assert.equal(r.결과, '같음', JSON.stringify(r)); assert.equal(r.시안승인.ok, false);
  assert.equal(운영도구.상태읽기(운.상태폴더).state, 'ok');
  assert.equal(항목(판, 'o1').status, 'pending');
  assert.equal(fs.readFileSync(path.join(운.운영, 'docs/_ops/고르심기록.jsonl'), 'utf8'), '');

  // 원격 장부를 미리 읽어 넘기지 않는다 — getUpdates가 실패해 처리할 결정이 없으면 원격 fetch도 0회(GC4)
  assert.equal(추가fetch(), 0, '처리할 결정이 없으면 추가 fetch 0회');
  // ④ 승인 버튼을 받으면 운영 사본 정본 장부에 쓰고 남은장부에 적어, 같은 갱신 회차가 바로 origin에 올린다
  f = 가짜([[버튼(501, 'cb-o1b', it, 'ok')]]);
  globalThis.fetch = f.fetchImpl;
  // ④와 ⑤에는 마감에 매인 일이 하나씩 있다. ④의 확정알림은 push 뒤 5초 안에 확인 답장을 보내야 하고, ⑤의 판정은 origin 장부를
  // fetch와 show를 합쳐 3초 몫 안에 새로 읽어야 한다(원격장부읽기). 바쁜 PC에서 몫을 넘기면 확정은 다음 회차로 남기고(남김),
  // 판정은 PC 결정을 못 본 채 반려로 적는다. 그때만 그 마감에 매인 확인을 맨 끝으로 미뤄 측정 앞, 동안, 뒤의 부하로 판정한다
  // (tests/_부하판정.cjs). 12-17 CPU 100%인 PC에서 둘 다 났다.
  const 부하 = loadWatch();
  const 늦음 = [];
  r = await 갱신();
  assert.equal(r.시안승인.ok, true, JSON.stringify(r.시안승인));
  assert.equal(r.시안승인.게시방식, '운영');
  assert.deepEqual(r.시안승인.처리.map((x) => [x.묶음, x.판정]), [['o1', '승인']]);
  assert.ok(추가fetch() > 0, '처리할 새 결정이 있으면 판정 직전에 추가 fetch(--refmap=)를 한다(GC4 · 추적 대조군)');
  delete process.env.GIT_TRACE;
  assert.equal(r.장부?.결과, '올림', JSON.stringify(r));
  const 올라간 = 운.원격파일('docs/_ops/고르심기록.jsonl').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const 고르심 = 올라간.filter((e) => e.종류 === '고르심' && e.묶음 === 'o1');
  assert.equal(고르심.length, 1); assert.deepEqual(고르심[0].고름, ['A']); assert.equal(고르심[0].말씀, '텔레그램 버튼: 좋아');
  assert.ok(올라간.some((e) => e.종류 === '예측' && e.묶음 === 'o1'), '빠진 예측도 정본 장부에 되살려 함께 올린다');
  assert.deepEqual(운영도구.남은장부읽기(운.상태폴더), {}, '올린 뒤 남은장부는 비었다');
  assert.equal(항목(판, 'o1').status, 'approved');
  assert.equal(줄들(판.장부).filter((e) => e.종류 === '고르심').length, 0, '보낼 때 쓴 별도 장부는 건드리지 않는다');
  assert.ok(f.이름들().includes('getUpdates'));
  // (GA9) 확인 답장은 같은 회차의 push 뒤 확정알림이 최종 장부를 보고 보낸다
  assert.deepEqual(r.시안승인.처리[0].확인, '대기');
  const 넷째확정 = r.시안승인.확정;
  if (넷째확정?.남김) {
    부하.missed(); 늦음.push('확정알림이 5초 마감 안에 확인 답장');
    assert.ok(상태(판).items[it.token].pendingConfirm, '마감에 못 한 확인은 다음 회차가 하도록 남긴다');
  } else {
    assert.deepEqual(넷째확정?.확인, [{ 묶음: 'o1', 결과: '확정', 판정: '승인' }], JSON.stringify(r.시안승인));
    assert.ok(f.호출.some((c) => c.method === 'sendMessage' && /좋아로 기록했어요/.test(c.body.text)));
    assert.equal(상태(판).items[it.token].pendingConfirm, undefined);
  }

  // ⑤ (Fable 검토 P1) PC가 공용 작업본에서 먼저 고르심을 적어 origin에 올렸고 운영 사본은 아직 따라가기 전이다 —
  //    텔레그램 버튼이 늦게 와도 origin 판 장부를 보고 지연응답으로 닫아 PC 결정을 덮어쓰지 않는다
  const { execFileSync } = require('node:child_process');
  const 깃 = (...a) => execFileSync('git', ['-c', 'core.quotepath=false', ...a], { cwd: 운.공용, encoding: 'utf8', env: 격리깃env(시험깃설정), stdio: 'pipe' });
  const it2 = await 보내둠(판, 'o2', 기본보내기(판));
  깃('pull', '-q', '--ff-only', 'origin', 'master');
  예측적기(path.join(운.공용, 'docs/_ops/고르심기록.jsonl'), 'o2');
  장부도구.고르심({ 묶음: 'o2', 고름: 'A', 말씀: 'PC에서 A로 확정' }, path.join(운.공용, 'docs/_ops/고르심기록.jsonl'));
  깃('add', 'docs/_ops/고르심기록.jsonl'); 깃('commit', '-q', '-m', 'PC 결정'); 깃('push', '-q', 'origin', 'master');
  assert.ok(!fs.readFileSync(path.join(운.운영, 'docs/_ops/고르심기록.jsonl'), 'utf8').includes('"o2"'), '운영 사본 장부는 아직 PC 결정을 모른다');
  f = 가짜([[버튼(502, 'cb-o2', it2, 'no')]]);
  globalThis.fetch = f.fetchImpl;
  r = await 갱신();
  assert.equal(r.시안승인?.ok, true, JSON.stringify(r));
  const 처리 = r.시안승인.처리.map((x) => [x.묶음, x.판정]);
  if (JSON.stringify(처리) === JSON.stringify([['o2', '반려']])) {
    부하.missed(); 늦음.push('origin 장부를 3초 몫 안에 새로 읽어 PC 결정 보기');
  } else {
    assert.deepEqual(처리, [['o2', '지연응답']]);
    assert.equal(항목(판, 'o2').status, 'closed');
    const 뒤장부 = 운.원격파일('docs/_ops/고르심기록.jsonl').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.묶음 === 'o2');
    assert.deepEqual(뒤장부.filter((e) => e.종류 === '고르심').map((e) => e.말씀), ['PC에서 A로 확정'], 'origin에는 PC 결정 하나만 있다');
    assert.ok(f.호출.some((c) => c.method === 'sendMessage' && c.body.text === '이미 PC에서 결정된 시안이라 기록을 바꾸지 않았어요.'));
  }
  if (늦음.length && 부하.skipIfLoaded(t, 늦음.join(', '))) return;
  assert.deepEqual(넷째확정?.확인, [{ 묶음: 'o1', 결과: '확정', 판정: '승인' }], JSON.stringify(넷째확정));
  assert.deepEqual(처리, [['o2', '지연응답']]);
});

// ── 15 ──
test('15. (P1) 예약받기에 넘긴 원격장부글에 PC 결정(고르심 · 닫음)이 있으면 작업본 장부가 뒤처져 있어도 쓰지 않고 지연응답으로 닫는다', async (t) => {
  const 판 = 판짜기(t);
  const 저장소 = path.join(판.폴더, '운영사본');
  const 정본 = path.join(저장소, 'docs', '_ops', '고르심기록.jsonl');
  fs.mkdirSync(path.dirname(정본), { recursive: true });
  fs.writeFileSync(정본, '');
  const 운영상태 = path.join(판.폴더, '운영상태');
  const ita = await 보내둠(판, 'r1');
  const itb = await 보내둠(판, 'r2');
  const 원격장부 = path.join(판.폴더, '원격.jsonl');
  예측적기(원격장부, 'r1'); 장부도구.고르심({ 묶음: 'r1', 고름: 'A', 말씀: 'PC에서 A' }, 원격장부);
  예측적기(원격장부, 'r2'); 장부도구.닫기({ 묶음: 'r2', 까닭: '폐기' }, 원격장부);
  const 원격장부글 = `${fs.readFileSync(원격장부, 'utf8')}{깨진 줄\n`;
  const f = 가짜([[버튼(800, 'cb-r1', ita, 'ok'), 버튼(801, 'cb-r2', itb, 'no')]]);
  const r = await 승인.예약받기({ 저장소, 운영상태폴더: 운영상태, 원격장부글, env: 판.env, fetchImpl: f.fetchImpl, _기본상태: 판.상태 });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.처리.map((x) => [x.묶음, x.판정]), [['r1', '지연응답'], ['r2', '지연응답']]);
  assert.equal(fs.readFileSync(정본, 'utf8'), '', '뒤처진 작업본 장부에 한 줄도 쓰지 않는다');
  assert.deepEqual(require('../tools/운영사본.js').남은장부읽기(운영상태), {}, '쓰지 않았으니 남은장부에도 등록하지 않는다');
  assert.deepEqual(줄들(판.피드백).map((x) => x.판정), ['지연응답', '지연응답']);
  assert.equal(항목(판, 'r1').status, 'closed'); assert.equal(항목(판, 'r2').status, 'closed');

  // 대조군: 원격장부글에 결정이 없으면 그대로 작업본 정본에 적는다
  const itc = await 보내둠(판, 'r3');
  const g = 가짜([[버튼(802, 'cb-r3', itc, 'ok')]]);
  const r2 = await 승인.예약받기({ 저장소, 운영상태폴더: 운영상태, 원격장부글, env: 판.env, fetchImpl: g.fetchImpl, _기본상태: 판.상태 });
  assert.deepEqual(r2.처리.map((x) => [x.묶음, x.판정]), [['r3', '승인']]);
  assert.equal(줄들(정본).filter((e) => e.종류 === '고르심' && e.묶음 === 'r3').length, 1);
});

// ── 16 ──
test('16. (P2) 앞 회차가 장부를 쓰고 끊겨 같은 갱신이 다시 오면(중복) 다시 쓰지 않되 게시.뒤()를 한 번 불러 남은장부 등록을 보장한다', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'd1');
  const 끊기전 = fs.readFileSync(판.상태, 'utf8');
  const 차례 = [];
  const 첩자 = { 종류: '운영', 남은장부적기: (경로들, 결과) => 차례.push(결과.이유), 장부올리기: async () => { 차례.push('올림'); return {}; } };
  const 갱신 = [버튼(900, 'cb-d1', it, 'ok')];
  const 공통 = { 장부: 판.장부, env: 판.env, _기본장부: 판.장부, _기본상태: 판.상태, _게시: 첩자 };
  let r = await 승인.받기({ ...공통, fetchImpl: 가짜([갱신]).fetchImpl });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(차례.length, 2);
  fs.writeFileSync(판.상태, 끊기전);   // state.json 저장 전에 끊긴 것처럼
  차례.length = 0;
  r = await 승인.받기({ ...공통, fetchImpl: 가짜([갱신]).fetchImpl });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(차례, ['시안 승인 기록 — 운영 사본 갱신이 올린다'], '중복 분기에서 게시.뒤()만 한 번');
  assert.equal(줄들(판.장부).filter((e) => e.종류 === '고르심').length, 1, '장부 중복 0건');
  assert.equal(항목(판, 'd1').status, 'approved');
});

// ── 17 ──
test('17. (P3) SYNK_PREVIEW_APPROVAL_STATE가 저장소 안이면 받기 · 보내기 · CLI 모두 종료 2로 거절하고 아무것도 만들지 않는다', async (t) => {
  const 판 = 판짜기(t);
  const 저장소뿌리 = path.join(__dirname, '..');
  const 안상태 = path.join(저장소뿌리, '.tmp', `pa-state-test-${process.pid}`, 'state.json');
  const env = { ...판.env, SYNK_PREVIEW_APPROVAL_STATE: 안상태 };
  const f = 가짜();
  let r = await 승인.받기({ 장부: 판.장부, env, fetchImpl: f.fetchImpl });
  assert.equal(r.코드, 2); assert.match(r.error, /저장소 안/);
  r = await 승인.보내기({ 대상, 묶음: 'in1', 편: '편', 단계: '이미지', 후보: ['A=1'], 누가: '아르곤', 고름: 'A', 장부: 판.장부, env, fetchImpl: f.fetchImpl });
  assert.equal(r.코드, 2); assert.match(r.error, /저장소 안/);
  const cli = spawnSync(process.execPath, [도구, '받기', '--장부', 판.장부], { encoding: 'utf8', env: { ...process.env, ...env } });
  assert.equal(cli.status, 2, cli.stdout + cli.stderr);
  assert.equal(f.호출.length, 0);
  assert.equal(fs.existsSync(path.dirname(안상태)), false, 'state · feedback 폴더를 만들지 않는다');
  assert.equal(fs.existsSync(판.장부), false, '장부에도 쓰지 않는다');
  // 저장소 밖 별도 경로는 그대로 받는다
  assert.equal(승인.격리판정({ 장부: 판.장부, env: 판.env }).ok, true);
});

// ── 18 ──
test('18. (P2) 세션 워크트리의 받기 정본은 공용 작업본 장부다 — 공용 작업본 자신은 null(자기 장부)', (t) => {
  const { execFileSync } = require('node:child_process');
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-preview-wt-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  const 공용 = path.join(뿌리, '공용');
  const 환경 = 격리깃env({ GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(os.tmpdir(), 'synk-wt-no-global'), GIT_AUTHOR_NAME: '시험', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: '시험', GIT_COMMITTER_EMAIL: 'test@example.invalid' });
  const 깃 = (cwd, ...a) => execFileSync('git', a, { cwd, env: 환경, stdio: 'pipe' });
  fs.mkdirSync(공용);
  깃(공용, 'init', '-q', '-b', 'master');
  fs.writeFileSync(path.join(공용, 'a.txt'), '1\n');
  깃(공용, 'add', '-A'); 깃(공용, 'commit', '-q', '-m', '바탕');
  const 워크 = path.join(뿌리, '워크');
  깃(공용, 'worktree', 'add', '-q', '-b', 'wt', 워크);
  const r = 승인.받기정본(워크);
  assert.ok(r, '워크트리면 공용 작업본 정본을 준다');
  assert.equal(path.resolve(r.저장소).toLowerCase(), path.resolve(공용).toLowerCase());
  assert.equal(path.resolve(r.장부).toLowerCase(), path.join(공용, 'docs', '_ops', '고르심기록.jsonl').toLowerCase());
  assert.equal(승인.받기정본(공용), null);
});

// ── 19~31: 교차 검수 telegram-preview-impl-r1 회귀 ──
test('19. (GA1) 고르심 장부 잠금 — 다른 프로세스가 잡은 동안 PC 고르심은 기다리고, 그 뒤 텔레그램 고르심멱등은 이미결정 · 죽은 PID 잠금은 회수', async (t) => {
  const 판 = 판짜기(t);
  예측적기(판.장부, 'ga1');
  const 잠금 = 장부도구.장부잠그기(판.장부);
  const { spawn } = require('node:child_process');
  const 자식 = spawn(process.execPath, [path.join(__dirname, '..', 'tools', '고르심장부.js'), '고르심', '--묶음', 'ga1', '--고름', 'A', '--말씀', 'PC에서 A', '--장부', 판.장부], { stdio: 'pipe' });
  const 끝남 = new Promise((res) => 자식.on('exit', res));
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(줄들(판.장부).filter((e) => e.종류 === '고르심').length, 0, '잠금이 풀리기 전에는 덧붙이지 않는다');
  잠금.풀기();
  assert.equal(await 끝남, 0);
  const r = 장부도구.고르심멱등({ 묶음: 'ga1', 고름: ['A'], 말씀: '텔레그램 버튼: 좋아', 출처id: 'tg-cb:aaaaaaaaaaaa' }, 판.장부);
  assert.equal(r.상태, '이미결정');
  assert.equal(줄들(판.장부).filter((e) => e.종류 === '고르심').length, 1, 'PC 결정 하나만 남는다');
  // 다른 프로세스가 쥔 채 강제 종료돼도 커널이 바로 풀어 다음 기록이 곧바로 잡는다 — 회수 · 낚은 임시 이름이 없다
  예측적기(판.장부, 'ga1b');
  const { 자식: 쥔자식, 끝남: 쥔끝 } = await 잠금쥔자식(장부도구.장부잠금경로(판.장부));
  t.after(() => { try { 쥔자식.kill('SIGKILL'); } catch { /* 이미 끝남 */ } });
  // 본문이 깨져도 쥔 자식을 끄고 끝난 것을 본 뒤에 나간다(12번과 같은 까닭, tests/lib/자식끄기.js).
  try {
    assert.throws(() => 장부도구.닫기({ 묶음: 'ga1b', 까닭: '시험' }, 판.장부, { 남은ms: 100 }), 장부도구.받지않음);
    assert.throws(() => 장부도구.고르심멱등({ 묶음: 'ga1b', 고름: ['A'], 말씀: '텔레그램 버튼: 좋아', 출처id: 'tg-cb:bbbbbbbbbbbb' }, 판.장부, undefined, { 남은ms: 150 }), /잡지 못했다/);
    쥔자식.kill('SIGKILL'); await 쥔끝;
    // 1초는 한가한 PC의 목표라 못 채웠을 때만 측정 앞, 동안, 뒤의 부하로 판정한다(tests/_부하판정.cjs).
    // 잠금을 끝내 못 잡으면 닫기가 5초 뒤 받지않음으로 던지므로, 크래시한 주인의 잠금을 기다리는 잘못은 부하와 상관없이 깨진다.
    const 부하 = loadWatch();
    const 시작 = Date.now();
    장부도구.닫기({ 묶음: 'ga1b', 까닭: '시험' }, 판.장부);
    const 걸림 = Date.now() - 시작;
    if (걸림 >= 1000) 부하.missed();
    assert.deepEqual(fs.readdirSync(판.폴더).filter((x) => /\.lock(?!\.sqlite$)|\.stale\./.test(x)), []);
    if (걸림 >= 1000 && 부하.skipIfLoaded(t, `크래시한 주인의 잠금 뒤 닫기(${걸림}ms < 1000)`)) return;
    assert.ok(걸림 < 1000, `크래시한 주인의 잠금을 기다리지 않는다(${걸림}ms)`);
  } finally {
    await 자식끄기(쥔자식);
  }
});

test('20. (GB1) 예약받기 — 운영 사본 정본에 별도 state면 종료 2 · 시험 장부경로와 함께면 격리 · 저장소 안 state는 어떤 경로로든 거절', async (t) => {
  const 판 = 판짜기(t);
  const 저장소 = path.join(판.폴더, '운영사본');
  const 정본 = path.join(저장소, 'docs', '_ops', '고르심기록.jsonl');
  fs.mkdirSync(path.dirname(정본), { recursive: true }); fs.writeFileSync(정본, '');
  const 운영상태 = path.join(판.폴더, '운영상태');
  const it = await 보내둠(판, 'gb1');
  const f = 가짜([[버튼(1100, 'cb-gb1', it, 'ok')]]);
  let r = await 승인.예약받기({ 저장소, 운영상태폴더: 운영상태, env: 판.env, fetchImpl: f.fetchImpl });
  assert.equal(r.코드, 2, JSON.stringify(r)); assert.equal(f.호출.length, 0);
  assert.equal(fs.readFileSync(정본, 'utf8'), ''); assert.equal(항목(판, 'gb1').status, 'pending');
  // 시험 전용 장부경로(별도) + 별도 state → 게시 없이 격리로 받는다. 운영 정본 · 남은장부는 그대로
  r = await 승인.예약받기({ 저장소, 운영상태폴더: 운영상태, env: 판.env, fetchImpl: f.fetchImpl, 장부경로: 판.장부 });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.격리, true); assert.equal(r.게시방식, '격리');
  assert.equal(fs.readFileSync(정본, 'utf8'), '');
  assert.deepEqual(require('../tools/운영사본.js').남은장부읽기(운영상태), {});
  assert.equal(줄들(판.장부).filter((e) => e.종류 === '고르심').length, 1);
  // 저장소 안 state — 운영 기본이라 주장해도(_기본상태) 거절하고 아무것도 만들지 않는다
  const 안상태 = path.join(저장소, '.pa', 'state.json');
  r = await 승인.예약받기({ 저장소, 운영상태폴더: 운영상태, env: { ...판.env, SYNK_PREVIEW_APPROVAL_STATE: 안상태 }, fetchImpl: f.fetchImpl, _기본상태: 안상태 });
  assert.equal(r.코드, 2); assert.match(r.error, /저장소 안/);
  assert.equal(fs.existsSync(path.dirname(안상태)), false);
});

test('21. (GB2) 보내기 — 텔레그램 발송 뒤 git 게시를 부르기 전에 state.json 등록과 잠금 풀기가 끝나 있다', async (t) => {
  const 판 = 판짜기(t);
  const 본 = [];
  const r = await 승인.보내기({ 대상, 묶음: 'gb2', 편: '편', 단계: '이미지', 후보: ['A=하나'], 누가: '아르곤', 고름: 'A', 장부: 판.장부, env: 판.env, fetchImpl: 가짜().fetchImpl,
    _기본장부: 판.장부, _기본상태: 판.상태,
    _게시: { 종류: '일반', 장부올리기: async () => { 본.push({ 상태: 항목(판, 'gb2')?.status, 잠금가능: 잠금가능(판.상태) }); return { 결과: '올림' }; } } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(본, [{ 상태: 'pending', 잠금가능: true }]);
  assert.deepEqual(r.게시, { 결과: '올림' });
});

test('22. (GB3) 격리 모드는 주입 fetch나 별도 봇 설정 없이 운영 토큰으로 텔레그램을 부르지 않는다(종료 2)', async (t) => {
  const 판 = 판짜기(t);
  const { SYNK_TELEGRAM_BOT_TOKEN: _a, SYNK_TELEGRAM_ALLOWED_USERS: _b, SYNK_TELEGRAM_ENV: _c, ...운영토큰env } = 판.env;
  const 앞fetch = globalThis.fetch; let 부름 = 0;
  globalThis.fetch = async () => { 부름++; throw new Error('부르면 안 된다'); };
  t.after(() => { globalThis.fetch = 앞fetch; });
  let r = await 승인.받기({ 장부: 판.장부, env: 운영토큰env });
  assert.equal(r.코드, 2); assert.match(r.error, /운영 봇 토큰/);
  r = await 승인.보내기({ 대상, 묶음: 'gb3', 편: '편', 단계: '이미지', 후보: ['A=하나'], 누가: '아르곤', 고름: 'A', 장부: 판.장부, env: 운영토큰env });
  assert.equal(r.코드, 2); assert.equal(fs.existsSync(판.장부), false, '예측도 적지 않는다');
  r = await 승인.기다리기({ 묶음: 'gb3', 장부: 판.장부, env: 운영토큰env, 초: 1 });
  assert.equal(r.코드, 2);
  assert.equal(부름, 0);
  // 운영과 다른 시험 봇 설정 파일(SYNK_TELEGRAM_ENV)을 주면 격리라도 부를 수 있다
  const 시험env = path.join(판.폴더, 'test.env'); fs.writeFileSync(시험env, `TELEGRAM_BOT_TOKEN=987654321:${'T'.repeat(32)}\n`);
  assert.equal(승인.격리망검사({ 격리: true }, { LOCALAPPDATA: 판.env.LOCALAPPDATA, SYNK_TELEGRAM_ENV: 시험env }), null);
  // 정본(운영) 받기는 그대로 — 시험 자리(NODE_TEST_CONTEXT)에서는 실제 운영 telegram.env를 보호하므로 비시험 자리에서 정본 동작을 확인한다
  const 앞시험맥락 = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  try { assert.equal(승인.격리망검사({ 격리: false }, {}), null, '정본(운영) 받기는 그대로'); }
  finally { if (앞시험맥락 !== undefined) process.env.NODE_TEST_CONTEXT = 앞시험맥락; }
});

test('23. (GB4 · CA3) 원격장부글 없는 정본 받기는 판정 직전에 origin 장부를 읽어 PC 결정이면 지연응답, 이미 origin에 있는 예측은 되살리지 않는다', async (t) => {
  const 판 = 판짜기(t);
  const 원격 = path.join(판.폴더, '원격.jsonl');
  const 공통 = { 장부: 판.장부, env: 판.env, _기본장부: 판.장부, _기본상태: 판.상태, _게시: { 종류: '운영', 남은장부적기: () => {} } };
  const it = await 보내둠(판, 'gb4');
  fs.copyFileSync(판.장부, 원격);
  장부도구.고르심({ 묶음: 'gb4', 고름: 'A', 말씀: 'PC에서 A' }, 원격);
  let 읽음 = 0;
  let r = await 승인.받기({ ...공통, fetchImpl: 가짜([[버튼(1200, 'cb-gb4', it, 'no')]]).fetchImpl, _원격장부읽기: () => { 읽음++; return fs.readFileSync(원격, 'utf8'); } });
  assert.deepEqual(r.처리.map((x) => x.판정), ['지연응답']); assert.equal(읽음, 1);
  assert.equal(줄들(판.장부).filter((e) => e.종류 === '고르심').length, 0);
  // 작업본 장부에는 예측이 없고 origin에만 있다 — 고르심만 적고 예측은 되살리지 않는다
  const it2 = await 보내둠(판, 'gb4b');
  const 원격글 = fs.readFileSync(판.장부, 'utf8');
  fs.writeFileSync(판.장부, 줄들(판.장부).filter((e) => e.묶음 !== 'gb4b').map((e) => `${JSON.stringify(e)}\n`).join(''));
  r = await 승인.받기({ ...공통, fetchImpl: 가짜([[버튼(1201, 'cb-gb4b', it2, 'ok')]]).fetchImpl, _원격장부읽기: () => 원격글 });
  assert.deepEqual(r.처리.map((x) => x.판정), ['승인'], JSON.stringify(r));
  const 내것 = 줄들(판.장부).filter((e) => e.묶음 === 'gb4b');
  assert.deepEqual(내것.map((e) => e.종류), ['고르심']);
});

test('24. (GB4) 원격장부읽기 — 작업본이 뒤처져도 origin/master의 고르심기록.jsonl을 받아 읽는다 · 정본 경로가 아니면 읽지 않는다', (t) => {
  const { execFileSync } = require('node:child_process');
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-preview-remote-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  const 환경 = 격리깃env({ GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(os.tmpdir(), 'synk-remote-no-global'), GIT_AUTHOR_NAME: '시험', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: '시험', GIT_COMMITTER_EMAIL: 'test@example.invalid' });
  const 깃 = (cwd, ...a) => execFileSync('git', a, { cwd, env: 환경, stdio: 'pipe' });
  const 원격 = path.join(뿌리, 'origin.git');
  깃(뿌리, 'init', '-q', '--bare', '-b', 'master', 원격);
  const 가 = path.join(뿌리, '가'); const 나 = path.join(뿌리, '나');
  fs.mkdirSync(path.join(가, 'docs', '_ops'), { recursive: true });
  깃(가, 'init', '-q', '-b', 'master');
  fs.writeFileSync(path.join(가, 'docs', '_ops', '고르심기록.jsonl'), '');
  깃(가, 'add', '-A'); 깃(가, 'commit', '-q', '-m', '바탕'); 깃(가, 'remote', 'add', 'origin', 원격); 깃(가, 'push', '-q', 'origin', 'master');
  깃(뿌리, 'clone', '-q', 원격, 나);
  fs.writeFileSync(path.join(가, 'docs', '_ops', '고르심기록.jsonl'), '{"묶음":"x","종류":"닫음"}\n');
  깃(가, 'commit', '-q', '-am', 'PC'); 깃(가, 'push', '-q', 'origin', 'master');
  const 앞env = { ...process.env };
  Object.assign(process.env, 환경);
  for (const k of 깃위치변수) delete process.env[k];
  try {
    assert.match(승인.원격장부읽기(path.join(나, 'docs', '_ops', '고르심기록.jsonl'), undefined, { 시간ms: 20000 }), /"닫음"/);
    assert.equal(승인.원격장부읽기(path.join(나, 'other.jsonl'), undefined, { 시간ms: 20000 }), '');
  } finally { for (const k of [...Object.keys(환경), ...깃위치변수]) { if (앞env[k] === undefined) delete process.env[k]; else process.env[k] = 앞env[k]; } }
});

test('25. (GB5 · GA10) 잠금 파일 회수 경합은 구조적으로 없다 — 잠금은 OS가 쥐고, 예전 .lock 파일이 남아 있어도 무시한다', (t) => {
  const 판 = 판짜기(t);
  fs.mkdirSync(path.dirname(판.상태), { recursive: true });
  fs.writeFileSync(path.join(path.dirname(판.상태), 'state.lock'), JSON.stringify({ lockId: 'old', pid: process.pid, expiresAt: Date.now() + 60_000 }));
  const l = 승인.잠그기(승인.잠금경로(판.상태));
  assert.equal(l.busy, undefined, '옛 방식 잠금 파일은 잠금이 아니다');
  l.풀기();
  // fs.renameSync · unlinkSync · linkSync를 부르지 않는다
  const 원래 = { rename: fs.renameSync, unlink: fs.unlinkSync, link: fs.linkSync };
  let 부름 = 0;
  fs.renameSync = (...a) => { 부름++; return 원래.rename(...a); };
  fs.unlinkSync = (...a) => { 부름++; return 원래.unlink(...a); };
  fs.linkSync = (...a) => { 부름++; return 원래.link(...a); };
  try { const a = 승인.잠그기(승인.잠금경로(판.상태)); const b = 승인.잠그기(승인.잠금경로(판.상태)); assert.equal(b.busy, true); a.풀기(); }
  finally { Object.assign(fs, { renameSync: 원래.rename, unlinkSync: 원래.unlink, linkSync: 원래.link }); }
  assert.equal(부름, 0);
});

test('26. (GB6 · GB7) 저장소 안 판정은 ..approval 폴더도 안으로 보고, 피드백 · 잠금은 state 이름에 묶이며 운영 상태 폴더 안의 별도 state는 거절한다', (t) => {
  const 판 = 판짜기(t);
  const 저장소 = path.join(판.폴더, 'repo');
  fs.mkdirSync(저장소);
  assert.equal(승인.저장소안인가(path.join(저장소, '..approval', 'state.json'), 저장소), true);
  assert.equal(승인.저장소안인가(path.join(판.폴더, 'repo2', 'state.json'), 저장소), false);
  const 판정 = 승인.격리판정({ 장부: 판.장부, env: { ...판.env, SYNK_PREVIEW_APPROVAL_STATE: path.join(저장소, '..approval', 'state.json') }, 저장소들: [저장소] });
  assert.equal(판정.코드, 2); assert.match(판정.error, /저장소 안/);
  assert.equal(승인.피드백경로(path.join('x', 'state.json')), path.join('x', 'feedback.jsonl'));
  assert.equal(승인.피드백경로(path.join('x', 'test-state.json')), path.join('x', 'test-state.feedback.jsonl'));
  assert.equal(승인.잠금경로(path.join('x', 'test-state.json')), path.join('x', 'test-state.lock.sqlite'));
  const 운영폴더 = path.join(판.env.LOCALAPPDATA, 'synk', 'preview-approval');
  const 옆 = 승인.격리판정({ 장부: 판.장부, env: { ...판.env, SYNK_PREVIEW_APPROVAL_STATE: path.join(운영폴더, 'test-state.json') } });
  assert.equal(옆.코드, 2); assert.match(옆.error, /운영 상태 폴더/);
});

test('27. (GB8) 가리기 — JSON · 따옴표 꼴의 비밀값도 가린다', () => {
  assert.equal(승인.가리기('{"password":"예시암호"}'), '{"password":"[비밀값]"}');
  assert.equal(승인.가리기("{'token': 'abc'}"), "{'token': '[비밀값]'}");
  assert.equal(승인.가리기('{"api_key": "xyz", "a": 1}'), '{"api_key": "[비밀값]", "a": 1}');
  assert.equal(승인.가리기('password=hunter2, 다음'), 'password=[비밀값] 다음', '쉼표도 값의 일부로 가린다(GA2)');
  assert.equal(승인.가리기('{"secret":abc}'), '{"secret":[비밀값]}');
  assert.ok(!승인.가리기('비번: 1234 입니다').includes('1234'));
});

test('28. (GB9) 기다리기 --초 2 --간격 15 — 첫 수신이 비어도 남은 시간을 기다린 뒤 한 번 더 확인한다', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'gb9');
  const f = 가짜([[], [버튼(1300, 'cb-gb9', it, 'ok')]]);
  // 간격 15초를 다 쉬지 않는지는 15초 한도로 늘 본다. 4초와 3초는 한가한 PC의 목표라 못 채웠을 때만
  // 측정 앞, 동안, 뒤의 부하로 판정한다(tests/_부하판정.cjs). 12-17 CPU 100%인 PC에서 넘겼다.
  const 부하 = loadWatch();
  const 늦음 = [];
  const 시작 = Date.now();
  const r = await 승인.기다리기({ 묶음: 'gb9', 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl, 초: 2, 간격: 15 });
  const 걸림 = Date.now() - 시작;
  if (걸림 >= 4000) { 부하.missed(); 늦음.push(`남은 시간만 쉬고 다시 확인(${걸림}ms < 4000)`); }
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.status, 'approved');
  assert.equal(f.이름들().filter((x) => x === 'getUpdates').length, 2);
  assert.ok(걸림 < 15000, `간격 15초를 다 쉬지 않는다(${걸림}ms)`);
  // 끝까지 답이 없으면 지정한 시간 안에 종료 3
  const it2 = await 보내둠(판, 'gb9b');
  const 시작2 = Date.now();
  const r2 = await 승인.기다리기({ 묶음: 'gb9b', 장부: 판.장부, env: 판.env, fetchImpl: 가짜().fetchImpl, 초: 1, 간격: 15 });
  const 걸림2 = Date.now() - 시작2;
  if (걸림2 >= 3000) { 부하.missed(); 늦음.push(`지정한 1초 뒤 종료(${걸림2}ms < 3000)`); }
  assert.equal(r2.코드, 3); assert.ok(걸림2 < 15000, `간격 15초를 다 쉬지 않는다(${걸림2}ms)`);
  assert.ok(it2);
  if (늦음.length && 부하.skipIfLoaded(t, 늦음.join(', '))) return;
  assert.ok(걸림 < 4000, `간격 15초를 다 쉬지 않고 남은 시간만 쉰다(${걸림}ms)`);
  assert.ok(걸림2 < 3000, `지정한 시간 안에 끝난다(${걸림2}ms)`);
});

test('29. (GB10 · CA1) 하드 마감 — 늦는 콜백 응답이 마감을 먹으면 뒤 후속 호출은 건너뛰고 마감 안에 끝난다 · ENABLED=off면 네트워크 0회', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'gb10');
  const 늦음 = (body, 호출, init) => new Promise((_, 거절) => init.signal.addEventListener('abort', () => 거절(init.signal.reason)));
  const f = 가짜([[버튼(1400, 'cb-gb10', it, 'ok')]], { answerCallbackQuery: 늦음 });
  // 마감 뒤 후속 호출을 건너뛰는지는 부른 이름으로 늘 본다. 걸린 시간 3.5초와 3초는 한가한 PC의 목표라 못 채웠을 때만
  // 측정 앞, 동안, 뒤의 부하로 판정한다(tests/_부하판정.cjs). 12-17 CPU 100%인 PC에서 6.3초가 걸렸다.
  const 부하 = loadWatch();
  const 늦음목표 = [];
  const 시작 = Date.now();
  const r = await 승인.받기({ 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl, 한도ms: 2500 });
  const 걸림 = Date.now() - 시작;
  if (걸림 >= 3500) { 부하.missed(); 늦음목표.push(`받기 마감 2.5초(${걸림}ms < 3500)`); }
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(항목(판, 'gb10').status, 'approved', '기록은 마감 전에 끝난다');
  assert.deepEqual(f.이름들(), ['getUpdates', 'answerCallbackQuery'], '마감이 지난 뒤 버튼 지우기 · 답장은 건너뛴다');
  // 예약받기도 시간제한ms를 지킨다 — getUpdates가 늦어도 마감 안에 실패로 돌아온다
  const it2 = await 보내둠(판, 'gb10b');
  const 시작2 = Date.now();
  const r2 = await 승인.예약받기({ 시간제한ms: 2000, env: 판.env, fetchImpl: 가짜([], { getUpdates: 늦음 }).fetchImpl, 장부경로: 판.장부 });
  const 걸림2 = Date.now() - 시작2;
  if (걸림2 >= 3000) { 부하.missed(); 늦음목표.push(`예약받기 마감 2초(${걸림2}ms < 3000)`); }
  assert.equal(r2.ok, false);
  assert.equal(항목(판, 'gb10b').status, 'pending'); assert.ok(it2);
  // 끔 스위치
  const g = 가짜([[버튼(1401, 'cb-off', it2, 'ok')]]);
  const off = { ...판.env, SYNK_PREVIEW_APPROVAL_ENABLED: 'off' };
  assert.deepEqual(await 승인.받기({ 장부: 판.장부, env: off, fetchImpl: g.fetchImpl }), { ok: true, skipped: true, 이유: 'SYNK_PREVIEW_APPROVAL_ENABLED=off' });
  assert.equal((await 승인.예약받기({ env: off, fetchImpl: g.fetchImpl, 장부경로: 판.장부 })).skipped, true);
  assert.equal(승인.예약받기동기({ env: off, spawn: () => { throw new Error('부르면 안 된다'); } }).skipped, true);
  assert.equal(g.호출.length, 0);
  if (늦음목표.length && 부하.skipIfLoaded(t, 늦음목표.join(', '))) return;
  assert.ok(걸림 < 3500, `마감 안에 끝난다(${걸림}ms)`);
  assert.ok(걸림2 < 3000, `예약받기도 마감 안에 끝난다(${걸림2}ms)`);
});

test('30. (GB12 · GB13) 다시 물음 id를 모두 쌓아 앞 질문에 단 답장도 지적으로 받고, 끝이 끊긴 feedback 뒤에도 새 줄로 적는다', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'gb12');
  await 받기(판, 가짜([[버튼(1500, 'cb-gb12', it, 'no')]]));
  const 첫 = 항목(판, 'gb12');
  assert.deepEqual(첫.followup_message_ids, [첫.followup_message_id]);
  // 끊긴 뒤 다시 물어 새 id가 생긴 상태를 흉내 낸다
  const s = 상태(판); s.items[첫.token].followup_message_ids.push(99999); s.items[첫.token].followup_message_id = 99999; fs.writeFileSync(판.상태, JSON.stringify(s));
  fs.appendFileSync(판.피드백, '{"깨진":');
  const r = await 받기(판, 가짜([[답장(1501, '배경이 너무 어두워요', 첫.followup_message_id)]]));
  assert.deepEqual(r.처리.map((x) => x.판정), ['지적']);
  const 줄 = fs.readFileSync(판.피드백, 'utf8').split('\n');
  assert.ok(줄.some((l) => { try { return JSON.parse(l).글 === '배경이 너무 어두워요'; } catch { return false; } }), '새 피드백은 깨진 조각과 다른 줄에 있다');
});

test('31. (GA2 · GA3 · GA4) 응답 본문 끊김은 uncertain · 읽지 못하는 파일은 글 폴백 · 긴 설명에도 폴백 안내 줄은 남는다', async (t) => {
  const 판 = 판짜기(t);
  const 그림 = path.join(판.폴더, 'a.png'); fs.writeFileSync(그림, Buffer.alloc(10));
  const 끊김 = async () => ({ ok: true, status: 200, json: async () => { const e = new Error('aborted'); e.name = 'AbortError'; throw e; } });
  let r = await tg.시안보내기(대상, { text: '시안', filePath: 그림, fetchImpl: 끊김, env: 판.env });
  assert.equal(r.ok, false); assert.equal(r.delivery, 'uncertain');
  r = await tg.시안보내기(대상, { text: '시안', fetchImpl: 끊김, env: 판.env });
  assert.equal(r.delivery, 'uncertain', 'sendMessage도 같다');
  // 폴더라 stat은 되지만 읽을 수 없다 → 던지지 않고 버튼 붙은 글로 폴백
  const 폴더 = path.join(판.폴더, 'b.png'); fs.mkdirSync(폴더);
  let f = 가짜();
  r = await tg.시안보내기(대상, { text: '시안', filePath: 폴더, replyMarkup: { inline_keyboard: [] }, fetchImpl: f.fetchImpl, env: 판.env });
  assert.equal(r.ok, true); assert.equal(r.method, 'sendMessage'); assert.match(r.fallback, /읽지 못했어요/);
  f = 가짜();
  r = await tg.시안보내기(대상, { text: '가'.repeat(3900), filePath: path.join(판.폴더, '없는.png'), relPath: 'docs/시안/없는.png', fetchImpl: f.fetchImpl, env: 판.env });
  const 글 = f.호출[0].body.text;
  assert.ok(글.length <= 3900, String(글.length));
  assert.match(글, /미리보기를 붙이지 못했어요: docs\/시안\/없는\.png — 파일이 없어요\)$/);
});

// ── 32~40: 교차 검수 telegram-preview-impl-r2 회귀 ──
test('32. (GA1 · GA11 · GA12) 경로 검사 — 저장소 안 정션 · 저장소를 가리키는 밖의 정션 · 운영 상태 폴더를 가리키는 정션을 모두 거절한다', (t) => {
  const 판 = 판짜기(t);
  const 저장소 = path.join(판.폴더, 'repo'); const 밖 = path.join(판.폴더, 'outside');
  fs.mkdirSync(path.join(저장소, 'inner'), { recursive: true }); fs.mkdirSync(밖, { recursive: true });
  // ① 저장소 안 .pa가 밖을 가리킨다 — realpath는 밖이지만 피드백 · 잠금이 놓일 어휘 부모가 저장소 안이다(GA1 · GA11)
  fs.symlinkSync(밖, path.join(저장소, '.pa'), 'junction');
  const 안링크 = path.join(저장소, '.pa', 'state.json');
  assert.equal(승인.저장소안인가(안링크, 저장소), true);
  let r = 승인.격리판정({ 장부: 판.장부, env: { ...판.env, SYNK_PREVIEW_APPROVAL_STATE: 안링크 }, 저장소들: [저장소] });
  assert.equal(r.코드, 2); assert.match(r.error, /저장소 안/);
  // ② 밖의 정션이 저장소 안을 가리킨다 — 어휘는 밖이지만 실제 경로가 안이다
  fs.symlinkSync(path.join(저장소, 'inner'), path.join(밖, 'to-repo'), 'junction');
  assert.equal(승인.저장소안인가(path.join(밖, 'to-repo', 'state.json'), 저장소), true);
  assert.equal(승인.저장소안인가(path.join(밖, 'plain', 'state.json'), 저장소), false);
  // 파일 심볼릭 링크(권한이 있을 때만) — 저장소 안 링크가 밖의 상태 파일을 가리켜도 안이다
  const 밖상태 = path.join(밖, 'state.json'); fs.writeFileSync(밖상태, '{}');
  try { fs.symlinkSync(밖상태, path.join(저장소, 'state-link.json'), 'file'); assert.equal(승인.저장소안인가(path.join(저장소, 'state-link.json'), 저장소), true); }
  catch (e) { if (e.code !== 'EPERM') throw e; }
  // ③ 운영 상태 폴더를 가리키는 정션 아래 state.json(GA12)
  const 운영폴더 = path.join(판.env.LOCALAPPDATA, 'synk', 'preview-approval'); fs.mkdirSync(운영폴더, { recursive: true });
  const 정션 = path.join(판.폴더, 'ops-alias'); fs.symlinkSync(운영폴더, 정션, 'junction');
  r = 승인.격리판정({ 장부: 판.장부, env: { ...판.env, SYNK_PREVIEW_APPROVAL_STATE: path.join(정션, 'state.json') }, 저장소들: [저장소] });
  // 정션을 푼 실제 경로가 운영 state 그 자체라 「state는 운영인데 장부만 별도」로 먼저 거절될 수도 있다(GA11 이후) — 어느 쪽이든 종료 2
  assert.equal(r.코드, 2, JSON.stringify(r)); assert.match(r.error, /운영 상태 폴더|--장부만/);
  r = 승인.격리판정({ 장부: 판.장부, env: { ...판.env, SYNK_PREVIEW_APPROVAL_STATE: path.join(정션, 'other.json') }, 저장소들: [저장소] });
  assert.equal(r.코드, 2, '정션 아래 다른 이름도 같은 실제 폴더다');
  // 진짜 밖의 별도 폴더는 그대로 허용
  assert.equal(승인.격리판정({ 장부: 판.장부, env: 판.env, 저장소들: [저장소] }).ok, true);
});

test('33. (GA2 · GA13) 가리기 — 쉼표가 든 맨 값과 이스케이프 따옴표가 든 JSON 값을 끝까지 가린다', () => {
  assert.equal(승인.가리기('password=예시,뒷부분'), 'password=[비밀값]');
  assert.equal(승인.가리기('password=예시,뒷부분 그리고 끝'), 'password=[비밀값] 그리고 끝');
  assert.equal(승인.가리기('{"password":"앞\\"뒤"}'), '{"password":"[비밀값]"}');
  assert.equal(승인.가리기('{"password":"앞\\"뒤, 쉼표","a":1}'), '{"password":"[비밀값]","a":1}');
  assert.equal(승인.가리기("{'token': 'a\\'b, c'}"), "{'token': '[비밀값]'}");
  for (const x of ['뒤', '뒷부분', '쉼표']) assert.ok(!승인.가리기(`{"password":"앞\\"${x}"} password=예시,${x}`).includes(x), x);
});

test('34. (GA7) 발송~확정 틈의 클릭 — sending 예약을 먼저 적고, 그 사이 받기는 수신 위치를 전진하지 않고 미뤘다가 다음 회차에 처리한다', async (t) => {
  const 판 = 판짜기(t);
  예측적기(판.장부, 'ga7');
  let 틈받기 = null; let 틈상태 = null;
  const f = 가짜([], {
    sendMessage: async (body) => {
      // 텔레그램이 버튼을 보인 직후 · message_id 응답이 돌아오기 전에 유호님이 눌렀다
      const token = /^ap:([0-9a-f]{10}):/.exec(body.reply_markup.inline_keyboard[0][0].callback_data)[1];
      틈상태 = 상태(판).items[token]?.status;
      const 클릭 = { update_id: 900, callback_query: { id: 'cb-ga7', from: { id: 나 }, data: `ap:${token}:ok`, message: { message_id: 4242, chat: { id: 나, type: 'private' } } } };
      const 뒤 = 답장(901, '메모 하나', 1);
      틈받기 = await 받기(판, 가짜([[클릭, 뒤]]));
      return 응답(200, { ok: true, result: { message_id: 4242 } });
    },
  });
  const r = await 승인.보내기({ 대상, 묶음: 'ga7', 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(틈상태, 'sending', '텔레그램을 부르기 전에 sending으로 등록돼 있다');
  assert.equal(틈받기.ok, true, JSON.stringify(틈받기)); assert.equal(틈받기.보류, 2); assert.deepEqual(틈받기.처리, []);
  assert.equal(상태(판).last_update_id, null, '보류한 건과 뒤 건의 update_id를 전진하지 않는다');
  const it = 항목(판, 'ga7');
  assert.equal(it.status, 'pending'); assert.equal(it.message_id, 4242); assert.equal(it.chat_id, String(나));
  // 다음 회차 — 같은 클릭을 다시 받아 승인한다
  const 다음 = await 받기(판, 가짜([[{ update_id: 900, callback_query: { id: 'cb-ga7', from: { id: 나 }, data: `ap:${it.token}:ok`, message: { message_id: 4242, chat: { id: 나, type: 'private' } } } }]]));
  assert.deepEqual(다음.처리.map((x) => x.판정), ['승인'], JSON.stringify(다음));
  assert.equal(상태(판).last_update_id, 900);
  // 5분 넘게 sending으로 남은 예약은 받기가 정리한다
  const s = 상태(판); s.items.cccccccccc = { token: 'cccccccccc', 묶음: '옛', status: 'sending', sentAt: new Date(Date.now() - 6 * 60_000).toISOString() }; fs.writeFileSync(판.상태, JSON.stringify(s));
  await 받기(판, 가짜([[]]));
  assert.equal(상태(판).items.cccccccccc, undefined);
});

test('35. (GA8) 격리 모드에서 SYNK_TELEGRAM_BOT_TOKEN · SYNK_TELEGRAM_ENV로 넘긴 값이 운영 봇 토큰과 같으면 종료 2, 다르면 허용', async (t) => {
  const 판 = 판짜기(t);
  const 운영토큰 = `555555555:${'O'.repeat(32)}`;
  fs.mkdirSync(path.join(판.env.LOCALAPPDATA, 'synk'), { recursive: true });
  fs.writeFileSync(path.join(판.env.LOCALAPPDATA, 'synk', 'telegram.env'), `TELEGRAM_BOT_TOKEN=${운영토큰}\nTELEGRAM_ALLOWED_USERS=${나}\n`);
  const 복사 = path.join(판.폴더, 'copy.env'); fs.copyFileSync(path.join(판.env.LOCALAPPDATA, 'synk', 'telegram.env'), 복사);
  const 앞fetch = globalThis.fetch; let 부름 = 0;
  globalThis.fetch = async () => { 부름++; throw new Error('부르면 안 된다'); };
  t.after(() => { globalThis.fetch = 앞fetch; });
  for (const env of [{ ...판.env, SYNK_TELEGRAM_BOT_TOKEN: 운영토큰 }, (({ SYNK_TELEGRAM_BOT_TOKEN: _x, ...e }) => ({ ...e, SYNK_TELEGRAM_ENV: 복사 }))(판.env)]) {
    const r = await 승인.받기({ 장부: 판.장부, env });
    assert.equal(r.코드, 2, JSON.stringify(r)); assert.match(r.error, /운영 봇 토큰/);
    assert.equal((await 승인.보내기({ 대상, 묶음: 'ga8', 편: '편', 단계: '이미지', 후보: ['A=하나'], 누가: '아르곤', 고름: 'A', 장부: 판.장부, env })).코드, 2);
  }
  assert.equal(부름, 0); assert.equal(fs.existsSync(판.장부), false);
  assert.equal(승인.격리망검사({ 격리: true }, 판.env), null, '운영과 다른 시험 토큰은 허용');
});

test('36. (GA9) 맞힘표 — PC 결정 행이 하나라도 있으면 뒤에 붙은 텔레그램 행보다 PC의 마지막 결정을 답으로 쓴다', () => {
  const 예측 = { 묶음: 'ga9', 종류: '예측', 편: '편', 단계: '이미지', 후보: [{ 이름: 'A' }, { 이름: 'B' }], 누가: '아르곤', 고름: ['A'], 때: '2026-12-05T00:00:00Z' };
  const pc = { 묶음: 'ga9', 종류: '고르심', 고름: ['B'], 말씀: 'PC에서 B', 때: '2026-12-05T01:00:00Z' };
  const 텔레 = { 묶음: 'ga9', 종류: '고르심', 고름: ['A'], 말씀: '텔레그램 버튼: A', 출처id: 'tg-cb:aaaaaaaaaaaa', 때: '2026-12-05T01:00:01Z' };
  const 표 = (사건들) => 장부도구.맞힘표(장부도구.묶음들(사건들).get('ga9'));
  assert.equal(표([예측, pc, 텔레])[0].맞힘, false, '합치기로 텔레그램 행이 뒤에 붙어도 PC의 B가 답');
  assert.equal(표([예측, 텔레, pc])[0].맞힘, false);
  assert.equal(표([예측, 텔레])[0].맞힘, true, 'PC 결정이 없으면 텔레그램 결정이 답');
  assert.equal(표([예측, pc, 텔레, { ...pc, 고름: ['A'], 때: '2026-12-05T02:00:00Z' }])[0].맞힘, true, 'PC가 바꾸면 PC의 마지막 결정');
});

test('37. (GA14) 기다리기 — 마감이 지나면 새 받기를 부르지 않고, 받기에는 남은 시간만 준다', async (t) => {
  const 판 = 판짜기(t);
  await 보내둠(판, 'ga14');
  const 늦음 = (body, 호출, init) => new Promise((_, 거절) => init.signal.addEventListener('abort', () => 거절(init.signal.reason)));
  const f = 가짜([], { getUpdates: 늦음 });
  const 시작 = Date.now();
  const r = await 승인.기다리기({ 묶음: 'ga14', 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl, 초: 1.2, 간격: 15 });
  const 걸림 = Date.now() - 시작;
  assert.equal(r.코드, 3, JSON.stringify(r));
  assert.ok(걸림 < 1600, `마감(1.2초)을 넘기지 않는다(${걸림}ms)`);
  assert.equal(f.이름들().filter((x) => x === 'getUpdates').length, 1, '마지막 확인을 할 시간이 없으면 다시 부르지 않는다');
  // 마감 뒤에 다른 수신이 적은 결정은 이 기다리기의 성공이 아니다
  const it = 항목(판, 'ga14');
  const g = 가짜([], { getUpdates: async () => { const s = 상태(판); Object.assign(s.items[it.token], { status: 'approved', decidedAt: new Date(Date.now() + 60_000).toISOString() }); fs.writeFileSync(판.상태, JSON.stringify(s)); return 응답(200, { ok: true, result: [] }); } });
  const r2 = await 승인.기다리기({ 묶음: 'ga14', 장부: 판.장부, env: 판.env, fetchImpl: g.fetchImpl, 초: 1, 간격: 15 });
  assert.equal(r2.코드, 3, JSON.stringify(r2));
});

test('38. (GA3) 정본 받기 — 원격 대조 · 장부 잠금에 남은 마감만 넘기고, 1초 안 남으면 새 건을 시작하지 않는다', async (t) => {
  const 판 = 판짜기(t);
  const 공통 = { 장부: 판.장부, env: 판.env, _기본장부: 판.장부, _기본상태: 판.상태, _게시: { 종류: '운영', 남은장부적기: () => {} } };
  const it = await 보내둠(판, 'ga3');
  const 받은시간 = [];
  let r = await 승인.받기({ ...공통, 한도ms: 2500, fetchImpl: 가짜([[버튼(1600, 'cb-ga3', it, 'ok')]]).fetchImpl, _원격장부읽기: (ms) => { 받은시간.push(ms); return ''; } });
  assert.deepEqual(r.처리.map((x) => x.판정), ['승인'], JSON.stringify(r));
  assert.equal(받은시간.length, 1); assert.ok(받은시간[0] <= 2000 && 받은시간[0] >= 0, String(받은시간[0]));
  // getUpdates가 늦어 1초도 안 남으면 처리하지 않고 위치도 그대로
  const it2 = await 보내둠(판, 'ga3b');
  const 앞위치 = 상태(판).last_update_id;
  const 느림 = 가짜([], { getUpdates: async () => { await new Promise((res) => setTimeout(res, 900)); return 응답(200, { ok: true, result: [버튼(1601, 'cb-ga3b', it2, 'ok')] }); } });
  r = await 승인.받기({ ...공통, 한도ms: 1700, fetchImpl: 느림.fetchImpl, _원격장부읽기: () => '' });
  assert.equal(r.남김, 1, JSON.stringify(r)); assert.equal(상태(판).last_update_id, 앞위치); assert.equal(항목(판, 'ga3b').status, 'pending');
  // 원격장부읽기 — 시간이 0이면 fetch를 건너뛰고(show도 못 하면 빈 글), 시간 안에서만 git을 부른다
  const 곳 = path.join(판.폴더, 'r'); fs.mkdirSync(path.join(곳, '.git'), { recursive: true });
  const 부름 = [];
  const spawn = (cmd, args, o) => { 부름.push([args[2], o.timeout]); return { status: 0, stdout: '' }; };
  승인.원격장부읽기(path.join(곳, 'docs', '_ops', '고르심기록.jsonl'), 곳, { 시간ms: 0, spawn });
  assert.deepEqual(부름, []);
  승인.원격장부읽기(path.join(곳, 'docs', '_ops', '고르심기록.jsonl'), 곳, { 시간ms: 2000, spawn });
  assert.deepEqual(부름.map((x) => x[0]), ['fetch', 'show']);
  assert.ok(부름[0][1] <= 1700 && 부름[1][1] <= 2000, JSON.stringify(부름));
  // fetch가 시간을 다 쓰면 show는 남은 시간만 받는다(전체 마감 엄수)
  부름.length = 0;
  const 느린spawn = (cmd, args, o) => { 부름.push([args[2], o.timeout]); if (args[2] === 'fetch') { const 끝 = Date.now() + 400; while (Date.now() < 끝) { /* 바쁜 대기 */ } } return { status: 0, stdout: '' }; };
  const 시작 = Date.now();
  승인.원격장부읽기(path.join(곳, 'docs', '_ops', '고르심기록.jsonl'), 곳, { 시간ms: 1000, spawn: 느린spawn });
  assert.ok(부름[1][1] <= 1000 - 400 + 20, JSON.stringify(부름)); assert.ok(Date.now() - 시작 < 1000);
});

test('39. (GA4) 보내기 — 예측을 쓴 뒤 상태 저장이 실패해도 예측 게시는 한 번 시도한다', async (t) => {
  const 판 = 판짜기(t);
  const 원래 = fs.renameSync; let 쓰기 = 0;
  t.after(() => { fs.renameSync = 원래; });
  fs.renameSync = (가, 나) => { if (나 === 판.상태 && ++쓰기 >= 2) { const e = new Error('권한 없음'); e.code = 'EACCES'; throw e; } return 원래(가, 나); };
  const 게시 = [];
  await assert.rejects(승인.보내기({ 대상, 묶음: 'ga4', 편: '편', 단계: '이미지', 후보: ['A=하나'], 누가: '아르곤', 고름: 'A', 장부: 판.장부, env: 판.env, fetchImpl: 가짜().fetchImpl,
    _기본장부: 판.장부, _기본상태: 판.상태, _게시: { 종류: '일반', 장부올리기: async (경로, 메시지) => { 게시.push(메시지); return { 결과: '올림' }; } } }), /권한 없음/);
  fs.renameSync = 원래;
  assert.equal(게시.length, 1, '확정 저장이 실패해도 예측은 게시를 시도한다');
  assert.ok(줄들(판.장부).some((e) => e.종류 === '예측' && e.묶음 === 'ga4'));
});

test('40. (GA5) 대기있음 — 대기 · sending · 최근 결정이면 true, 오래된 결정만 있거나 꺼져 있으면 false, state를 못 읽으면 true', (t) => {
  const 판 = 판짜기(t);
  assert.equal(승인.대기있음({ env: 판.env }), false, 'state가 없으면 받을 것이 없다');
  fs.mkdirSync(path.dirname(판.상태), { recursive: true });
  const 쓰기 = (items) => fs.writeFileSync(판.상태, JSON.stringify({ items }));
  쓰기({ a: { status: 'approved', decidedAt: new Date(Date.now() - 8 * 86400_000).toISOString() } });
  assert.equal(승인.대기있음({ env: 판.env }), false);
  쓰기({ a: { status: 'sending', sentAt: new Date().toISOString() } });
  assert.equal(승인.대기있음({ env: 판.env }), true);
  assert.equal(승인.대기있음({ env: { ...판.env, SYNK_PREVIEW_APPROVAL_ENABLED: 'off' } }), false);
  fs.writeFileSync(판.상태, '{깨짐');
  assert.equal(승인.대기있음({ env: 판.env }), true, '못 읽으면 예약받기가 오류를 알리게 넘긴다');
  assert.equal(승인.대기있음({ 상태파일: path.join(판.폴더, '없음.json'), env: 판.env }), false);
});

// ── 이번 회차(telegram-preview-impl-final) 회귀 ──
test('41. (GB1 · GB3) 맞힘표는 복원돼 뒤에 붙은 옛 예측보다 같은 눈의 최신 예측을 쓰고, 같은 --때의 별개 정정 예측도 복원한다', (t) => {
  const m = {
    고르심: [{ 종류: '고르심', 때: '2026-12-05T01:10:00.000Z', 고름: ['B'], 출처id: 'pc' }],
    예측: [
      { 종류: '예측', 누가: '아르곤', 때: '2026-12-05T01:05:00.000Z', 고름: ['B'] },
      { 종류: '예측', 누가: '아르곤', 때: '2026-12-05T01:00:00.000Z', 고름: ['A'] },   // 복원돼 뒤에 붙은 옛 예측
    ],
  };
  assert.deepEqual(장부도구.맞힘표(m).map((x) => [x.누가, x.예측, x.맞힘]), [['아르곤', ['B'], true]]);
  const 판 = 판짜기(t);
  const 때 = '2026-12-05T02:00:00.000Z';
  예측적기(판.장부, 'gb3', { 후보: ['A=하나', 'B=둘'], 고름: 'A', 때 });
  const 가 = 줄들(판.장부)[0];
  const 나정정 = { ...가, 고름: ['B'], 까닭: '정정' };
  const 다른 = path.join(판.폴더, '다른.jsonl');
  fs.writeFileSync(다른, `${JSON.stringify(가)}\n`);
  assert.equal(장부도구.예측사건복원([가, 나정정], 다른), 1, '같은 때라도 고름 · 까닭이 다르면 되살린다');
  assert.equal(장부도구.예측사건복원([가, 나정정], 다른), 0, '두 번째는 모두 이미 있다');
});

test('42. (GB4 · GC2) 정션 별칭 — 장부 잠금은 실제 경로 하나를 쓰고, 정본 장부 폴더를 가리키는 정션 아래 --장부는 별도 장부가 아니다', (t) => {
  const 판 = 판짜기(t);
  const 정본폴더 = path.join(판.폴더, '정본'); fs.mkdirSync(정본폴더);
  const 정본 = path.join(정본폴더, '고르심기록.jsonl'); fs.writeFileSync(정본, '');
  const 별칭폴더 = path.join(판.폴더, '별칭');
  fs.symlinkSync(정본폴더, 별칭폴더, 'junction');
  const 별칭 = path.join(별칭폴더, '고르심기록.jsonl');
  assert.equal(장부도구.장부잠금경로(별칭).toLowerCase(), 장부도구.장부잠금경로(정본).toLowerCase());
  const 잡음 = 장부도구.장부잠그기(정본);
  try {
    assert.throws(() => 장부도구.장부잠그기(별칭, { 남은ms: 0 }), /장부 잠금/, '별칭으로는 두 번째 잠금을 잡지 못한다');
  } finally { 잡음.풀기(); }
  const r = 승인.격리판정({ 장부: 별칭, env: 판.env, 기본장부: 정본, 기본상태: path.join(판.폴더, '운영', 'state.json'), 저장소들: [] });
  assert.equal(r.ok, false); assert.equal(r.코드, 2); assert.match(r.error, /SYNK_PREVIEW_APPROVAL_STATE만/);
});

test('43. (GC3) 상태 폴더의 feedback.jsonl이 저장소 안을 가리키는 링크면 상태 파일이 밖이어도 거절한다', (t) => {
  const 판 = 판짜기(t);
  const 저장소 = path.join(판.폴더, '저장소'); fs.mkdirSync(path.join(저장소, '안'), { recursive: true });
  const 상태 = path.join(판.폴더, '밖', 'x.json'); fs.mkdirSync(path.dirname(상태), { recursive: true });
  fs.symlinkSync(path.join(저장소, '안'), 승인.피드백경로(상태), 'junction');
  const env = { ...판.env, SYNK_PREVIEW_APPROVAL_STATE: 상태 };
  const r = 승인.격리판정({ 장부: 판.장부, env, 기본장부: path.join(판.폴더, '정본.jsonl'), 기본상태: path.join(판.폴더, '운영', 'state.json'), 저장소들: [저장소] });
  assert.equal(r.ok, false); assert.equal(r.코드, 2); assert.match(r.error, /저장소 안/);
  // 링크가 없으면 같은 자리는 허용된다(대조군)
  fs.rmSync(승인.피드백경로(상태), { recursive: true, force: true });
  assert.equal(승인.격리판정({ 장부: 판.장부, env, 기본장부: path.join(판.폴더, '정본.jsonl'), 기본상태: path.join(판.폴더, '운영', 'state.json'), 저장소들: [저장소] }).ok, true);
});

test('44. (GC4) 정본 받기는 처리할 새 결정이 있을 때만 판정 직전에 원격을 한 번 읽는다 — 빈 수신 · 일반 대화면 0회', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'gc4');
  let 읽음 = 0;
  const 공통 = { 장부: 판.장부, env: 판.env, _기본장부: 판.장부, _기본상태: 판.상태, _게시: { 종류: '운영', 남은장부적기: () => {} }, _원격장부읽기: () => { 읽음++; return ''; } };
  let r = await 승인.받기({ ...공통, fetchImpl: 가짜([[]]).fetchImpl });
  assert.equal(r.ok, true); assert.equal(읽음, 0, '빈 수신이면 원격 fetch 0회');
  r = await 승인.받기({ ...공통, fetchImpl: 가짜([[일반(1300, '안녕')]]).fetchImpl });
  assert.equal(읽음, 0, '결정이 아닌 업데이트만 있으면 0회');
  r = await 승인.받기({ ...공통, fetchImpl: 가짜([[버튼(1301, 'cb-gc4', it, 'ok'), 답장(1302, '메모', it.message_id)]]).fetchImpl });
  assert.deepEqual(r.처리.map((x) => x.판정), ['승인', '메모']); assert.equal(읽음, 1, '한 회차에 한 번만 읽는다');
});

test('45. (GC5) 발송 응답을 기다리는 사이 닫힌 예약은 pending으로 되살리지 않고 message_id만 적은 뒤 버튼을 지운다', async (t) => {
  const 판 = 판짜기(t);
  예측적기(판.장부, 'gc5');
  let 닫음 = null;
  const f = 가짜([], {
    sendMessage: async () => {
      닫음 = await 승인.닫기({ 묶음: 'gc5', 까닭: '보내는 사이 폐기', 장부: 판.장부, env: 판.env, fetchImpl: 가짜().fetchImpl });
      return 응답(200, { ok: true, result: { message_id: 5151 } });
    },
  });
  const r = await 승인.보내기({ 대상, 묶음: 'gc5', 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl });
  assert.equal(닫음.ok, true); assert.equal(닫음.닫음.length, 1);
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.status, 'closed');
  const it = 항목(판, 'gc5');
  assert.equal(it.status, 'closed'); assert.equal(it.message_id, 5151);
  const 지움 = f.호출.filter((c) => c.method === 'editMessageReplyMarkup');
  assert.equal(지움.length, 1); assert.equal(지움[0].body.message_id, 5151);
  // 닫힌 시안의 버튼은 기록되지 않는다
  const 받음 = await 받기(판, 가짜([[버튼(1400, 'cb-gc5', it, 'ok')]]));
  assert.equal(받음.처리[0].무시, '이미 closed');
  assert.equal(줄들(판.장부).filter((e) => e.종류 === '고르심').length, 0);
});

test('46. (GC6) 먼저 예약한 A가 B보다 늦게 확정되면 A가 스스로 superseded가 되고, 기다리기 · 상태는 pending인 B를 고른다', async (t) => {
  const 판 = 판짜기(t);
  예측적기(판.장부, 'gc6');
  let B = null;
  const fA = 가짜([], {
    sendMessage: async () => {
      B = await 승인.보내기({ 대상, 묶음: 'gc6', 장부: 판.장부, env: 판.env, fetchImpl: 가짜().fetchImpl });
      return 응답(200, { ok: true, result: { message_id: 6161 } });
    },
  });
  const A = await 승인.보내기({ 대상, 묶음: 'gc6', 장부: 판.장부, env: 판.env, fetchImpl: fA.fetchImpl });
  assert.equal(B.ok, true); assert.equal(B.status, 'pending');
  assert.equal(A.ok, true, JSON.stringify(A)); assert.equal(A.status, 'superseded'); assert.deepEqual(A.superseded, []);
  const s = 상태(판);
  assert.equal(s.items[A.token].status, 'superseded'); assert.equal(s.items[A.token].message_id, 6161);
  assert.equal(s.items[B.token].status, 'pending', '더 새 B는 그대로 대기');
  assert.deepEqual(fA.호출.filter((c) => c.method === 'editMessageReplyMarkup').map((c) => c.body.message_id), [6161], '늦게 돌아온 A의 버튼만 지운다');
  // 상태 · 기다리기는 pending인 B를 먼저 고른다 — 시간 정렬과 상관없이
  s.items[A.token].sentAt = new Date(Date.now() + 60_000).toISOString(); fs.writeFileSync(판.상태, JSON.stringify(s));
  assert.equal(승인.상태보기('gc6', { env: 판.env }).항목[0].token, B.token);
  const 기다림 = await 승인.기다리기({ 묶음: 'gc6', 장부: 판.장부, env: 판.env, fetchImpl: 가짜([[버튼(1500, 'cb-gc6', { ...s.items[B.token] }, 'ok')]]).fetchImpl, 초: 3, 간격: 1 });
  assert.equal(기다림.ok, true, JSON.stringify(기다림)); assert.equal(기다림.status, 'approved');
});

test('47. (GC7) 발송 확정 전 봇 메시지에 단 답장은 보류해 수신 위치를 지키고, 확정 뒤 다음 회차에 판정한다', async (t) => {
  const 판 = 판짜기(t);
  예측적기(판.장부, 'gc7');
  let 틈받기 = null;
  const 봇답장 = (update_id, text, 대상id) => { const u = 답장(update_id, text, 대상id); u.message.reply_to_message.from = { id: 1, is_bot: true }; return u; };
  const f = 가짜([], {
    sendMessage: async () => {
      틈받기 = await 받기(판, 가짜([[봇답장(1600, '좋아', 7171)]]));
      return 응답(200, { ok: true, result: { message_id: 7171 } });
    },
  });
  const r = await 승인.보내기({ 대상, 묶음: 'gc7', 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(틈받기.보류, 1, JSON.stringify(틈받기)); assert.equal(상태(판).last_update_id, null);
  const 다음 = await 받기(판, 가짜([[봇답장(1600, '좋아', 7171)]]));
  assert.deepEqual(다음.처리.map((x) => x.판정), ['승인'], JSON.stringify(다음));
  // 발송 중인 예약이 없거나 봇 메시지에 단 답장이 아니면 그냥 넘긴다(전진)
  const 없는 = await 받기(판, 가짜([[봇답장(1601, '좋아', 99999)]]));
  assert.equal(없는.처리[0].무시, '등록 안 된 메시지'); assert.equal(상태(판).last_update_id, 1601);
});

test('48. (GC8 · CC4) 공용 작업본 받기의 게시는 남은 마감 3초 미만이면 시작하지 않고, 시작하면 남은 시간만 기다리며, 기다리기도 게시 결과를 싣는다', async (t) => {
  const 일반 = (판, 올리기) => ({ 장부: 판.장부, env: 판.env, _기본장부: 판.장부, _기본상태: 판.상태, _원격장부읽기: () => '', _게시: { 종류: '일반', 장부올리기: 올리기 } });
  // ① 처리 뒤 남은 시간이 3초 미만 — 게시를 부르지 않는다
  let 판 = 판짜기(t); let it = await 보내둠(판, 'gc8a'); let 부름 = 0;
  let r = await 승인.받기({ ...일반(판, async () => { 부름++; return { 결과: '올림' }; }), 한도ms: 4000, 훅: { 처리전: () => new Promise((res) => setTimeout(res, 1500)) },
    fetchImpl: 가짜([[버튼(1700, 'cb-gc8a', it, 'ok')]]).fetchImpl });
  assert.deepEqual(r.처리.map((x) => x.판정), ['승인'], JSON.stringify(r));
  assert.equal(r.게시.결과, '시간부족'); assert.equal(부름, 0);
  // ② 게시가 끝나지 않아도 받기는 마감 안에 돌아온다
  // 한가한 PC에서는 게시를 시작해 남은 시간만 기다리고 시간초과로 4.8초 안에 돌아온다. 바쁜 PC에서 처리에 1초 넘게 걸리면
  // 남은 시간이 3초 미만이라 ①처럼 시간부족이 맞는 답이니, 그때와 4.8초를 넘겼을 때만 측정 앞, 동안, 뒤의 부하로 판정한다
  // (tests/_부하판정.cjs). 12-17 CPU 100%인 PC에서 시간부족이 나왔다.
  판 = 판짜기(t); it = await 보내둠(판, 'gc8b');
  const 부하 = loadWatch();
  const 시작 = Date.now();
  r = await 승인.받기({ ...일반(판, () => new Promise(() => {})), 한도ms: 4000, fetchImpl: 가짜([[버튼(1701, 'cb-gc8b', it, 'ok')]]).fetchImpl });
  const 걸림 = Date.now() - 시작;
  assert.ok(['시간초과', '시간부족'].includes(r.게시?.결과), JSON.stringify(r));
  const 늦음 = r.게시.결과 !== '시간초과' || 걸림 >= 4800;
  if (늦음) 부하.missed();
  // ③ 기다리기 결과에 게시 칸이 실린다
  판 = 판짜기(t); it = await 보내둠(판, 'gc8c');
  const w = await 승인.기다리기({ 묶음: 'gc8c', ...일반(판, async () => ({ 결과: '올림' })), fetchImpl: 가짜([[버튼(1702, 'cb-gc8c', it, 'ok')]]).fetchImpl, 초: 6, 간격: 1 });
  assert.equal(w.ok, true, JSON.stringify(w)); assert.deepEqual(w.게시, { 결과: '올림' });
  if (늦음 && 부하.skipIfLoaded(t, `게시를 시작해 마감 안에 돌아오기(${r.게시.결과}, ${걸림}ms < 4800)`)) return;
  assert.equal(r.게시.결과, '시간초과', JSON.stringify(r)); assert.ok(걸림 < 4800, `마감 안에 돌아온다(${걸림}ms)`);
});

test('49. (GC9 · CC3 · GC10) 가리기는 client_secret · access_token JSON을 가리되 「키」 같은 일반 낱말은 두고, 「다시: …」 지적은 끝 문장부호를 지킨다', () => {
  assert.equal(승인.가리기('{"client_secret":"opaque-example-value"}'), '{"client_secret":"[비밀값]"}');
  assert.equal(승인.가리기('{"access_token":"abc.def"}'), '{"access_token":"[비밀값]"}');
  assert.equal(승인.가리기('API 키: abcdef123'), 'API 키: [비밀값]');
  assert.equal(승인.가리기('비밀번호=hunter2 다음'), '비밀번호=[비밀값] 다음');
  assert.equal(승인.가리기('키: 좀 더 크게'), '키: 좀 더 크게');
  assert.equal(승인.가리기('주인공 키=170'), '주인공 키=170');
  assert.equal(승인.가리기('monkey: banana'), 'monkey: banana');
  assert.deepEqual(승인.단독판정('다시: 마지막 카드에 이렇게 써 주세요: 지금 시작!', 1), { 판정: '반려', 지적: '마지막 카드에 이렇게 써 주세요: 지금 시작!' });
  assert.deepEqual(승인.단독판정('다시, 끝에 마침표.', 1), { 판정: '반려', 지적: '끝에 마침표.' });
  assert.deepEqual(승인.단독판정('다시!', 1), { 판정: '반려' });
});

test('50. (GB5 · GB6 · CB2) 쓸 수 없는 message_id(0)와 HTTP 5xx는 uncertain, 4xx만 failed — uncertain 예약은 지우지 않는다', async (t) => {
  const 판 = 판짜기(t);
  const 영상 = path.join(판.폴더, 'a.mp4'); fs.writeFileSync(영상, Buffer.alloc(1024));
  const 보내 = (바꿈, 더 = {}) => tg.시안보내기(대상, { text: '시안', env: 판.env, fetchImpl: 가짜([], 바꿈).fetchImpl, ...더 });
  let r = await 보내({ sendMessage: async () => 응답(200, { ok: true, result: { message_id: 0 } }) });
  assert.equal(r.ok, false); assert.equal(r.delivery, 'uncertain');
  r = await 보내({ sendVideo: async () => 응답(504, { ok: false, description: 'Gateway Timeout' }) }, { filePath: 영상 });
  assert.equal(r.delivery, 'uncertain'); assert.equal(r.method, 'sendVideo');
  r = await 보내({ sendMessage: async () => 응답(502, {}) });
  assert.equal(r.delivery, 'uncertain');
  r = await 보내({ sendMessage: async () => 응답(401, { ok: false, description: 'Unauthorized' }) });
  assert.equal(r.delivery, 'failed');
  r = await 보내({ sendVideo: async () => 응답(403, { ok: false, description: 'Forbidden' }) }, { filePath: 영상 });
  assert.equal(r.delivery, 'failed');
  // 보내기: message_id 0이면 예약을 sending으로 남겨(5분 뒤 정리) 중복 발송을 막는다
  예측적기(판.장부, 'gb5');
  const 보냄 = await 승인.보내기({ 대상, 묶음: 'gb5', 장부: 판.장부, env: 판.env, fetchImpl: 가짜([], { sendMessage: async () => 응답(200, { ok: true, result: { message_id: 0 } }) }).fetchImpl });
  assert.equal(보냄.ok, false); assert.equal(보냄.delivery, 'uncertain');
  assert.equal(상태(판).items[보냄.token].status, 'sending');
});

// ── 51~: 구현 최종 검수 r2(telegram-preview-impl-final-r2) GA1~GA14 회귀 ──
const 정본일반 = (판, 더 = {}) => ({ 장부: 판.장부, env: 판.env, _기본장부: 판.장부, _기본상태: 판.상태, _원격장부읽기: () => '', ...더 });
const 쉬기 = (ms) => new Promise((res) => setTimeout(res, ms));

test('51. (GA1) 공용 작업본 받기의 게시가 시간부족이면 pendingPush가 남고, 새 업데이트가 0건인 다음 받기가 다시 게시해 닫은 뒤 확인 답장을 보낸다', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'ga1');
  let 부름 = 0;
  const 올리기 = async () => { 부름++; return { 결과: '올림' }; };
  const f = 가짜([[버튼(5100, 'cb-ga1', it, 'ok')]]);
  let r = await 승인.받기({ ...정본일반(판, { _게시: { 종류: '일반', 장부올리기: 올리기 } }), 한도ms: 4000, 훅: { 처리전: () => 쉬기(1500) }, fetchImpl: f.fetchImpl });
  assert.deepEqual(r.처리.map((x) => x.판정), ['승인'], JSON.stringify(r));
  assert.equal(r.게시.결과, '시간부족'); assert.equal(부름, 0);
  let s = 상태(판);
  assert.equal(s.pendingPush, true, '못 올린 결정이 state에 표시된다'); assert.equal(s.pushGen, 1);
  assert.equal(승인.대기상태인가(승인.상태읽기(판.상태)), true, 'pendingPush만 있어도 받을 일이다');
  // (final2 GB10) pendingConfirm · 최근 결정 없이 pendingPush 하나만 남아도 받을 일이다 — 대조군은 둘 다 없으면 false
  const 단독 = { ...승인.상태읽기(판.상태), items: {} };
  assert.equal(승인.대기상태인가(단독), true, 'pendingPush 단독으로도 받을 일이다');
  assert.equal(승인.대기상태인가({ ...단독, pendingPush: false }), false);
  assert.ok(s.items[it.token].pendingConfirm, '게시 전이라 확인 답장도 미뤄 둔다');
  assert.ok(!f.이름들().includes('sendMessage'), '게시 전에는 확인 답장을 보내지 않는다');
  // 다음 받기 — 새 업데이트 0건이어도 다시 게시하고, 성공하면 pendingPush를 닫고 확인 답장을 보낸다
  const g = 가짜([[]]);
  r = await 승인.받기({ ...정본일반(판, { _게시: { 종류: '일반', 장부올리기: 올리기 } }), fetchImpl: g.fetchImpl });
  assert.equal(r.게시?.결과, '올림', JSON.stringify(r)); assert.equal(부름, 1);
  s = 상태(판);
  assert.equal(s.pendingPush, false); assert.equal(s.items[it.token].pendingConfirm, undefined);
  assert.ok(g.호출.some((c) => c.method === 'sendMessage' && /좋아로 기록했어요/.test(c.body.text)));
  assert.ok(g.이름들().includes('editMessageReplyMarkup'));
  // 그다음 받기는 게시할 것이 없다
  r = await 승인.받기({ ...정본일반(판, { _게시: { 종류: '일반', 장부올리기: 올리기 } }), fetchImpl: 가짜([[]]).fetchImpl });
  assert.equal(r.게시, undefined); assert.equal(부름, 1);
  // 게시 사이 새 결정이 적혀 세대가 바뀌면 앞 게시의 완료 표시는 pendingPush를 지우지 않는다
  const s2 = 상태(판); s2.pendingPush = true; s2.pushGen = 7; fs.writeFileSync(판.상태, JSON.stringify(s2));
  assert.equal(승인.게시완료표시(판.상태, 6), false); assert.equal(상태(판).pendingPush, true);
  assert.equal(승인.게시완료표시(판.상태, 7), true); assert.equal(상태(판).pendingPush, false);
});

test('52. (GA14) 기본 일반 게시는 자식 프로세스라 동기 git이 길어도 받기가 정확히 마감 안에 돌아오고, 자식은 죽이지 않고 뒤에서 마친다', async (t) => {
  const 판 = 판짜기(t);
  const 표 = path.join(판.폴더, '자식끝남.txt');
  const 느린 = path.join(판.폴더, '느린게시.js');
  // 자식이 7.5초 동안 동기로 막혀 있다가(동기 git 흉내, Atomics.wait로 CPU를 태우지 않는다) 결과를 적는다 — 부모의 이벤트 루프는 막히지 않아야 한다
  fs.writeFileSync(느린, `const fs=require('fs');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,7500);fs.writeFileSync(${JSON.stringify(표)},'끝');fs.writeFileSync(process.argv[process.argv.length-1],JSON.stringify({결과:'올림'}));`);
  const it = await 보내둠(판, 'ga14b');
  const 시작 = Date.now();
  let 틱 = 0; const 박자 = setInterval(() => { 틱++; }, 100);
  let r;
  // 받기가 던져도 타이머가 남아 시험 프로세스를 붙잡지 않게(final2 GB3 · CB3)
  try {
    r = await 승인.받기({ ...정본일반(판, { _게시: { 종류: '일반', 자식명령: [process.execPath, 느린] } }), 한도ms: 4500, fetchImpl: 가짜([[버튼(5200, 'cb-ga14b', it, 'ok')]]).fetchImpl });
  } finally { clearInterval(박자); }
  const 걸림 = Date.now() - 시작;
  assert.equal(r.게시.결과, '시간초과', JSON.stringify(r));
  assert.ok(걸림 < 6500, `받기는 자식 종료(7.5초) 전 마감 안에 돌아온다(${걸림}ms)`);
  assert.ok(틱 >= 5, `게시를 기다리는 동안 부모 이벤트 루프가 돈다(틱 ${틱})`);
  assert.equal(fs.existsSync(표), false, '돌아온 때 자식은 아직 일하는 중이다');
  assert.equal(상태(판).pendingPush, true, '시간초과면 pendingPush가 남는다');
  const 끝 = Date.now() + 12000;
  while (!fs.existsSync(표) && Date.now() < 끝) await 쉬기(100);
  assert.ok(fs.existsSync(표), '떼어 낸 자식은 죽지 않고 끝까지 마친다');
  // 빠른 자식은 결과를 그대로 돌려주고 pendingPush를 닫는다
  const 빠른 = path.join(판.폴더, '빠른게시.js');
  fs.writeFileSync(빠른, "require('fs').writeFileSync(process.argv[process.argv.length-1],JSON.stringify({결과:'올릴 것 없음'}));");
  const r2 = await 승인.받기({ ...정본일반(판, { _게시: { 종류: '일반', 자식명령: [process.execPath, 빠른] } }), fetchImpl: 가짜([[]]).fetchImpl });
  assert.equal(r2.게시.결과, '올릴 것 없음', JSON.stringify(r2)); assert.equal(상태(판).pendingPush, false);
  // 실제 숨은 명령(_내부게시)도 자식으로 돌아 결과를 돌려준다 — git 저장소가 아닌 곳이면 건너뜀(게시 아님)
  const 빈곳 = path.join(판.폴더, '빈곳'); fs.mkdirSync(빈곳);
  const 게시 = 승인.게시준비({ 격리: false, 저장소: 빈곳 }, { _게시: { 종류: '일반' } });
  assert.equal(게시.자식, true);
  const 진짜 = await 게시.올리기('시험 메시지', {});
  assert.ok(진짜 && typeof 진짜.결과 === 'string', JSON.stringify(진짜));
  assert.notEqual(진짜.결과, '올림');
});

test('53. (GA2) 먼저 예약한 A가 아직 sending인 동안 B가 승인되면 상태 · 기다리기는 B의 approved를 곧바로 고른다', async (t) => {
  const 판 = 판짜기(t);
  const 지금 = Date.now();
  fs.mkdirSync(path.dirname(판.상태), { recursive: true });
  fs.writeFileSync(판.상태, JSON.stringify({ seq: 2, items: {
    aaaaaaaaaa: { token: 'aaaaaaaaaa', seq: 1, 묶음: 'ga2', chat_id: String(나), 후보: ['A'], status: 'sending', sentAt: new Date(지금 - 1000).toISOString() },
    bbbbbbbbbb: { token: 'bbbbbbbbbb', seq: 2, 묶음: 'ga2', chat_id: String(나), message_id: 9, 후보: ['A'], status: 'approved', 판정: '승인', sentAt: new Date(지금 - 900).toISOString(), decidedAt: new Date(지금 - 500).toISOString() },
    cccccccccc: { token: 'cccccccccc', seq: 0, 묶음: 'ga2', 후보: ['A'], status: 'superseded', sentAt: new Date(지금).toISOString(), closedAt: new Date(지금).toISOString() },
  } }));
  assert.deepEqual(승인.상태보기('ga2', { env: 판.env }).항목.map((x) => x.token), ['bbbbbbbbbb', 'aaaaaaaaaa', 'cccccccccc']);
  const 시작 = Date.now();
  const w = await 승인.기다리기({ 묶음: 'ga2', 장부: 판.장부, env: 판.env, fetchImpl: 가짜([[]]).fetchImpl, 초: 5, 간격: 1 });
  assert.equal(w.ok, true, JSON.stringify(w)); assert.equal(w.status, 'approved'); assert.ok(Date.now() - 시작 < 2000, '시간 초과까지 기다리지 않는다');
  // 같은 급에서는 seq가 큰(나중 예약) 항목이 먼저다 — 시각이 거꾸로여도
  const 표 = 승인.묶음항목들({ items: { x: { 묶음: 'm', seq: 3, status: 'pending', sentAt: '2026-01-01T00:00:00Z' }, y: { 묶음: 'm', seq: 4, status: 'pending', sentAt: '2025-01-01T00:00:00Z' } } }, 'm');
  assert.deepEqual(표.map((x) => x.seq), [4, 3]);
});

test('54. (GA3) 발송 중(sending)에 기존 봇 알림에 단 답장은 보류하지 않고 넘겨, 뒤의 B 승인이 같은 회차에 처리된다', async (t) => {
  const 판 = 판짜기(t);
  const B = await 보내둠(판, 'ga3b2');
  const 지금 = Date.now();
  const s = 상태(판);
  s.items.dddddddddd = { token: 'dddddddddd', seq: 99, 묶음: 'ga3a', chat_id: String(나), 후보: ['A'], status: 'sending', sentAt: new Date(지금).toISOString() };
  fs.writeFileSync(판.상태, JSON.stringify(s));
  const 봇답장 = (update_id, text, 대상id, 대상때) => { const u = 답장(update_id, text, 대상id); u.message.reply_to_message.from = { id: 1, is_bot: true }; if (대상때 !== undefined) u.message.reply_to_message.date = 대상때; return u; };
  // ① 한 시간 전 봇 알림(date가 sending 시작보다 이르다)에 단 답장 → 보류하지 않고 넘김, 이어지는 B 버튼 승인.
  //    알림 id는 B보다 크게 둔다 — message_id 크기가 아니라 date 비교만으로 걸러짐을 보인다(final2 GB11 · GC9)
  let r = await 받기(판, 가짜([[봇답장(5400, '고마워', B.message_id + 50, Math.floor((지금 - 3600_000) / 1000)), 버튼(5401, 'cb-ga3b', B, 'ok')]]));
  assert.equal(r.보류, undefined, JSON.stringify(r));
  assert.deepEqual(r.처리.map((x) => x.무시 || x.판정), ['등록 안 된 메시지', '승인']);
  assert.equal(상태(판).last_update_id, 5401);
  // ② (final2 GC9) out-of-order — 늦게 예약한 B가 먼저 도착해 큰 id를 받았고, 먼저 예약한 sending의 메시지(id 100, 지금 date)가
  //    더 늦게 도착했다. 그 메시지에 단 답장은 id가 B보다 작아도 보류해 수신 위치를 지킨다
  r = await 받기(판, 가짜([[봇답장(5402, '좋아', 100, Math.floor(지금 / 1000))]]));
  assert.equal(r.보류, 1, JSON.stringify(r)); assert.equal(상태(판).last_update_id, 5401);
  // date가 sending보다 이른 옛 알림(id가 B보다 작아도)은 넘긴다
  r = await 받기(판, 가짜([[봇답장(5402, '메모', B.message_id - 1, Math.floor((지금 - 3600_000) / 1000))]]));
  assert.equal(r.처리[0].무시, '등록 안 된 메시지', JSON.stringify(r));
  // ③ 다른 채팅의 sending은 이 채팅의 답장을 보류하지 않는다
  const s3 = 상태(판); s3.items.dddddddddd.chat_id = '1234567'; fs.writeFileSync(판.상태, JSON.stringify(s3));
  r = await 받기(판, 가짜([[봇답장(5403, '좋아', 999999, Math.floor(Date.now() / 1000))]]));
  assert.equal(r.처리[0].무시, '등록 안 된 메시지', JSON.stringify(r));
  // 대조군: 같은 채팅 · sending 뒤의 봇 메시지(더 큰 message_id, date ≥ 시작)에 단 답장은 보류한다
  const s4 = 상태(판); s4.items.dddddddddd.chat_id = String(나); fs.writeFileSync(판.상태, JSON.stringify(s4));
  r = await 받기(판, 가짜([[봇답장(5404, '좋아', 999999, Math.floor(지금 / 1000))]]));
  assert.equal(r.보류, 1, JSON.stringify(r)); assert.equal(상태(판).last_update_id, 5403);
});

test('55. (GA4) 같은 --때로 A를 예측하고 B로 정정한 원천을 복원할 때 순서가 뒤집히지 않고, 맞힘표는 언제나 B를 쓴다', (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ga4-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const T = '2026-12-05T03:00:00.000Z';
  const 뼈 = { 묶음: 'ga4', 종류: '예측', 편: '편', 단계: '이미지', 후보: [{ 이름: 'A', 설명: '' }, { 이름: 'B', 설명: '' }], 누가: '아르곤', 때: T };
  const A = { ...뼈, 고름: ['A'], 까닭: '처음' }; const B = { ...뼈, 고름: ['B'], 까닭: '정정' };
  const 고르심 = { 때: '2026-12-05T04:00:00.000Z', 묶음: 'ga4', 종류: '고르심', 고름: ['B'], 말씀: 'B' };
  const 판 = (이름, 처음) => { const p = path.join(폴더, `${이름}.jsonl`); fs.writeFileSync(p, 처음.map((e) => `${JSON.stringify(e)}\n`).join('')); return p; };
  const 표 = (p) => 장부도구.맞힘표(장부도구.묶음들([...장부도구.읽기(p), 고르심]).get('ga4'))[0];
  // 대상에 B만 → A는 원천에서 B보다 앞선 옛 예측이라 되살리지 않는다
  let p = 판('b만', [B]);
  assert.equal(장부도구.예측사건복원([A, B], p), 0);
  assert.deepEqual(장부도구.읽기(p).map((e) => e.고름[0]), ['B']); assert.equal(표(p).맞힘, true); assert.deepEqual(표(p).예측, ['B']);
  // 대상에 A만 → B는 원천에서 뒤라 되살린다
  p = 판('a만', [A]);
  assert.equal(장부도구.예측사건복원([A, B], p), 1);
  assert.deepEqual(장부도구.읽기(p).map((e) => e.고름[0]), ['A', 'B']); assert.deepEqual(표(p).예측, ['B']);
  // 대상이 비면 원천 차례대로
  p = 판('빈', []);
  assert.equal(장부도구.예측사건복원([A, B], p), 2);
  assert.deepEqual(장부도구.읽기(p).map((e) => e.고름[0]), ['A', 'B']); assert.deepEqual(표(p).예측, ['B']);
  // 참고(origin) 사건에 B가 있어도 A를 되살리지 않는다
  p = 판('참고', []);
  assert.equal(장부도구.예측사건복원([A, B], p, [B]), 0);
  // 맞힘표의 첫 고르심은 줄 차례가 아니라 가장 이른 때 — 합치기로 늦은 고르심이 앞줄에 와도 그 사이 예측을 세지 않는다
  const 늦은예측 = { ...뼈, 고름: ['A'], 누가: 'gpt', 때: '2026-12-05T05:00:00.000Z' };
  const 늦은고르심 = { ...고르심, 때: '2026-12-05T06:00:00.000Z' };
  const m = 장부도구.묶음들([B, 늦은예측, 늦은고르심, 고르심]).get('ga4');
  assert.deepEqual(장부도구.맞힘표(m).map((x) => x.누가), ['아르곤'], '첫 고르심(04시) 뒤의 05시 예측은 세지 않는다');
});

test('56. (GA5) 원격장부읽기는 전용 참조로 받아 읽는다 — fetch와 show 사이 다른 가지 fetch가 FETCH_HEAD를 덮어도 master 장부를 읽는다', (t) => {
  const { execFileSync } = require('node:child_process');
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-preview-ga5-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  const 환경 = 격리깃env({ GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(os.tmpdir(), 'synk-ga5-no-global'), GIT_AUTHOR_NAME: '시험', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: '시험', GIT_COMMITTER_EMAIL: 'test@example.invalid' });
  const 깃 = (cwd, ...a) => execFileSync('git', a, { cwd, env: 환경, stdio: 'pipe' });
  const 원격 = path.join(뿌리, 'origin.git');
  깃(뿌리, 'init', '-q', '--bare', '-b', 'master', 원격);
  const 가 = path.join(뿌리, '가'); const 나곳 = path.join(뿌리, '나');
  fs.mkdirSync(path.join(가, 'docs', '_ops'), { recursive: true });
  깃(가, 'init', '-q', '-b', 'master');
  fs.writeFileSync(path.join(가, 'docs', '_ops', '고르심기록.jsonl'), '');
  깃(가, 'add', '-A'); 깃(가, 'commit', '-q', '-m', '바탕'); 깃(가, 'remote', 'add', 'origin', 원격); 깃(가, 'push', '-q', 'origin', 'master');
  깃(가, 'checkout', '-q', '-b', 'other');
  fs.writeFileSync(path.join(가, 'docs', '_ops', '고르심기록.jsonl'), '{"묶음":"딴가지","종류":"예측"}\n');
  깃(가, 'commit', '-q', '-am', '딴 가지'); 깃(가, 'push', '-q', 'origin', 'other'); 깃(가, 'checkout', '-q', 'master');
  깃(뿌리, 'clone', '-q', 원격, 나곳);
  fs.writeFileSync(path.join(가, 'docs', '_ops', '고르심기록.jsonl'), '{"묶음":"x","종류":"닫음"}\n');
  깃(가, 'commit', '-q', '-am', 'PC'); 깃(가, 'push', '-q', 'origin', 'master');
  const 부름 = [];
  const 끼어듦 = (cmd, args, o) => {
    const r = spawnSync(cmd, args, { ...o, env: 환경 });
    부름.push(args.slice(2));
    // 우리 fetch 직후 다른 세션이 같은 작업본에서 딴 가지를 fetch해 FETCH_HEAD를 덮는다
    if (args[2] === 'fetch') spawnSync('git', ['-C', 나곳, 'fetch', '-q', 'origin', 'other'], { env: 환경 });
    return r;
  };
  const 글 = 승인.원격장부읽기(path.join(나곳, 'docs', '_ops', '고르심기록.jsonl'), 나곳, { 시간ms: 20000, spawn: 끼어듦 });
  assert.match(글, /"닫음"/, '최신 master의 PC 결정을 읽는다'); assert.doesNotMatch(글, /딴가지/);
  assert.ok(부름[0].includes('+refs/heads/master:refs/synk/preview-approval/master'), JSON.stringify(부름));
  assert.ok(부름[0].includes('--refmap='), '추적 가지는 건드리지 않는다');
  assert.equal(부름[1][1], 'refs/synk/preview-approval/master:docs/_ops/고르심기록.jsonl');
  assert.match(String(spawnSync('git', ['-C', 나곳, 'show', 'FETCH_HEAD:docs/_ops/고르심기록.jsonl'], { env: 환경, encoding: 'utf8' }).stdout), /딴가지/, 'FETCH_HEAD는 실제로 덮였다(대조군)');
});

test('57. (GA6) 머리에 말줄임표가 붙은 「… 다시: 목소리를 낮춰 주세요!」도 반려 + 지적이고, 끝 문장부호는 남는다', () => {
  assert.deepEqual(승인.단독판정('… 다시: 목소리를 낮춰 주세요!', 1), { 판정: '반려', 지적: '목소리를 낮춰 주세요!' });
  assert.deepEqual(승인.단독판정('...다시, 끝을 짧게.', 1), { 판정: '반려', 지적: '끝을 짧게.' });
  assert.deepEqual(승인.단독판정('!! 다시 - 밝게', 2), { 판정: '반려', 지적: '밝게' });
  assert.equal(승인.단독판정('… 다시 봐도 좋네', 1), null);
});

test('58. (GA7) 발송 중 닫힌 시안의 버튼 제거가 429로 거절되면 내버튼지움 false — 성공하면 true', async (t) => {
  for (const [묶음, 응답값, 기대] of [['ga7a', 응답(429, { ok: false, description: 'Too Many Requests' }), false], ['ga7b', null, true]]) {
    const 판 = 판짜기(t);
    예측적기(판.장부, 묶음);
    const f = 가짜([], {
      sendMessage: async () => { await 승인.닫기({ 묶음, 까닭: '보내는 사이 폐기', 장부: 판.장부, env: 판.env, fetchImpl: 가짜().fetchImpl }); return 응답(200, { ok: true, result: { message_id: 5800 } }); },
      ...(응답값 ? { editMessageReplyMarkup: async () => 응답값 } : {}),
    });
    const r = await 승인.보내기({ 대상, 묶음, 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl });
    assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.status, 'closed'); assert.equal(r.내버튼지움, 기대);
  }
  // 평소 발송(물러나지 않음)에는 내버튼지움 칸이 없다
  const 판 = 판짜기(t);
  const r = await 승인.보내기({ 대상, 묶음: 'ga7c', 편: '편', 단계: '이미지', 후보: ['A=하나'], 누가: '아르곤', 고름: 'A', 장부: 판.장부, env: 판.env, fetchImpl: 가짜().fetchImpl });
  assert.equal(r.내버튼지움, undefined);
  // CLI는 실제 제거 결과로 적는다 — 소스 정규식이 아니라 main(['보내기', …])을 실제로 돌려 출력을 본다(final2 GB13 · CB4)
  for (const [묶음, 응답값, 기대글] of [['ga7d', 응답(429, { ok: false, description: 'Too Many Requests' }), '버튼 제거에 실패했다'], ['ga7e', null, '버튼을 지웠다']]) {
    const 판2 = 판짜기(t);
    예측적기(판2.장부, 묶음);
    const 앞env = {}; for (const [k, v] of Object.entries(판2.env)) { 앞env[k] = process.env[k]; process.env[k] = v; }
    const 앞fetch = globalThis.fetch; const 앞log = console.log; const 찍힘 = [];
    globalThis.fetch = 가짜([], {
      sendMessage: async () => { await 승인.닫기({ 묶음, 까닭: '보내는 사이 폐기', 장부: 판2.장부, env: 판2.env, fetchImpl: 가짜().fetchImpl }); return 응답(200, { ok: true, result: { message_id: 5801 } }); },
      ...(응답값 ? { editMessageReplyMarkup: async () => 응답값 } : {}),
    }).fetchImpl;
    console.log = (...a) => { 찍힘.push(a.join(' ')); };
    let 코드;
    try { 코드 = await 승인.main(['보내기', '--묶음', 묶음, '--장부', 판2.장부, '--대상', 대상]); } finally {
      console.log = 앞log; globalThis.fetch = 앞fetch;
      for (const [k, v] of Object.entries(앞env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    }
    assert.equal(코드, 0, 찍힘.join('\n'));
    assert.ok(찍힘.some((l) => l.includes('보내는 사이 closed') && l.includes(기대글)), 찍힘.join('\n'));
  }
});

test('59. (GA9) 정본은 origin 게시가 끝난 뒤에만 확인 답장 — 게시 중 PC 결정이 끼면 지연응답으로 바로잡고, 게시 실패면 다음 회차로 미룬다', async (t) => {
  // ① 게시 성공 → 그 뒤에 확인 답장 · 버튼 제거
  let 판 = 판짜기(t); let it = await 보내둠(판, 'ga9a');
  const 순서 = [];
  let f = 가짜([[버튼(5900, 'cb-ga9a', it, 'ok')]], { sendMessage: async () => { 순서.push('답장'); return null; }, editMessageReplyMarkup: async () => { 순서.push('버튼지움'); return null; } });
  let r = await 승인.받기({ ...정본일반(판, { _게시: { 종류: '일반', 장부올리기: async () => { 순서.push('게시'); return { 결과: '올림' }; } } }), fetchImpl: f.fetchImpl });
  assert.deepEqual(r.처리.map((x) => [x.판정, x.확인]), [['승인', '대기']], JSON.stringify(r));
  // 확인 답장은 게시 뒤에만, 그리고 버튼 제거보다 먼저(남은 마감을 버튼 제거가 먹지 않게 — final2 GC7)
  assert.deepEqual(순서, ['게시', '답장', '버튼지움'], '확인 답장은 게시 뒤에만');
  assert.equal(f.호출.find((c) => c.method === 'answerCallbackQuery').body.text, '접수했어요, 반영 확인 중…');
  assert.deepEqual(r.확정.확인, [{ 묶음: 'ga9a', 결과: '확정', 판정: '승인' }]);
  assert.equal(항목(판, 'ga9a').status, 'approved');
  // ② 게시하는 사이 PC 결정이 합쳐져 장부에 붙었다 → 확인 답장도 「이미 PC에서 결정」, closed, feedback 보정 줄
  판 = 판짜기(t); it = await 보내둠(판, 'ga9b');
  f = 가짜([[버튼(5901, 'cb-ga9b', it, 'ok')]]);
  r = await 승인.받기({ ...정본일반(판, { _게시: { 종류: '일반', 장부올리기: async () => {
    fs.appendFileSync(판.장부, `${JSON.stringify({ 때: new Date().toISOString(), 묶음: 'ga9b', 종류: '고르심', 고름: [], 말씀: 'PC에서 다시' })}\n`);
    return { 결과: '올림' };
  } } }), fetchImpl: f.fetchImpl });
  assert.deepEqual(r.확정.확인, [{ 묶음: 'ga9b', 결과: '지연응답' }], JSON.stringify(r));
  assert.equal(항목(판, 'ga9b').status, 'closed');
  assert.ok(f.호출.some((c) => c.method === 'sendMessage' && c.body.text === 답글지연()), '확인 답장이 최종 집계(PC)와 같다');
  assert.ok(!f.호출.some((c) => c.method === 'sendMessage' && /좋아로 기록했어요/.test(c.body.text)));
  const fb = 줄들(판.피드백);
  assert.deepEqual(fb.map((x) => x.판정), ['승인', '지연응답']); assert.equal(fb[1].보정, true);
  assert.equal(장부도구.맞힘표(장부도구.묶음들(줄들(판.장부)).get('ga9b'))[0].맞힘, false, '최종 집계는 PC의 다시를 답으로 쓴다');
  // ③ 게시 실패 → 확인 답장 0건, pendingConfirm · pendingPush가 남고, 다음 회차 게시 성공 직후 나간다
  판 = 판짜기(t); it = await 보내둠(판, 'ga9c');
  let 게시결과 = { 결과: '실패', 이유: '네트워크' };
  const 일반 = () => 정본일반(판, { _게시: { 종류: '일반', 장부올리기: async () => 게시결과 } });
  f = 가짜([[버튼(5902, 'cb-ga9c', it, 'no')]]);
  r = await 승인.받기({ ...일반(), fetchImpl: f.fetchImpl });
  assert.equal(r.게시.결과, '실패'); assert.equal(r.확정, undefined);
  assert.ok(!f.이름들().includes('sendMessage') && !f.이름들().includes('editMessageReplyMarkup'));
  assert.ok(상태(판).items[it.token].pendingConfirm); assert.equal(상태(판).pendingPush, true);
  게시결과 = { 결과: '올림' };
  const g = 가짜([[]]);
  r = await 승인.받기({ ...일반(), fetchImpl: g.fetchImpl });
  assert.deepEqual(r.확정.확인, [{ 묶음: 'ga9c', 결과: '확정', 판정: '반려' }], JSON.stringify(r));
  assert.ok(g.호출.some((c) => c.method === 'sendMessage' && c.body.text === 승인.답글.다시물음));
  assert.ok(Number.isInteger(상태(판).items[it.token].followup_message_id), '다시 물음 id를 저장한다');
  // ④ 격리(시험) 모드는 그 자리에서 확인 답장한다(push가 없다)
  판 = 판짜기(t); it = await 보내둠(판, 'ga9d');
  f = 가짜([[버튼(5903, 'cb-ga9d', it, 'ok')]]);
  r = await 받기(판, f);
  assert.equal(r.확정, undefined); assert.equal(상태(판).items[it.token].pendingConfirm, undefined);
  assert.ok(f.호출.some((c) => c.method === 'sendMessage' && /좋아로 기록했어요/.test(c.body.text)));
  // ⑤ 확정알림을 직접 불러도 같다(운영 사본 갱신이 부르는 꼴) — 바쁘면 건너뛴다
  판 = 판짜기(t); it = await 보내둠(판, 'ga9e');
  r = await 승인.받기({ ...정본일반(판, { _게시: { 종류: '운영', 남은장부적기: () => {} } }), fetchImpl: 가짜([[버튼(5904, 'cb-ga9e', it, 'ok')]]).fetchImpl });
  assert.equal(r.확정, undefined, '운영은 받기 안에서 확인 답장을 보내지 않는다');
  assert.equal(승인.대기상태인가(승인.상태읽기(판.상태), Date.now() + 30 * 86400_000), true, 'pendingConfirm이 남으면 오래돼도 받을 일이다');
  const 잡힘 = 승인.잠그기(승인.잠금경로(판.상태), { 기다림ms: 0 });
  assert.equal((await 승인.확정알림({ _판: { ok: true, 격리: false, 장부경로: 판.장부, 상태경로: 판.상태 }, env: 판.env, fetchImpl: 가짜().fetchImpl, _원격장부읽기: () => '' })).busy, true);
  잡힘.풀기();
  // (final2 GC4) 게시 확인 없이 부르면 origin(원격) 장부에서 내 기록이 보일 때만 확정한다 — 작업본에만 있으면 대기
  const 안 = 가짜();
  r = await 승인.확정알림({ _판: { ok: true, 격리: false, 장부경로: 판.장부, 상태경로: 판.상태 }, env: 판.env, fetchImpl: 안.fetchImpl, _원격장부읽기: () => '' });
  assert.deepEqual(r.확인, [{ 묶음: 'ga9e', 결과: '대기' }], JSON.stringify(r)); assert.equal(안.호출.length, 0);
  const h = 가짜();
  r = await 승인.확정알림({ _판: { ok: true, 격리: false, 장부경로: 판.장부, 상태경로: 판.상태 }, env: 판.env, fetchImpl: h.fetchImpl, 게시완료확인: true, _원격장부읽기: () => '' });
  assert.deepEqual(r.확인, [{ 묶음: 'ga9e', 결과: '확정', 판정: '승인' }], JSON.stringify(r));
  assert.ok(h.호출.some((c) => c.method === 'sendMessage' && /좋아로 기록했어요/.test(c.body.text)));
  r = await 승인.확정알림({ _판: { ok: true, 격리: false, 장부경로: 판.장부, 상태경로: 판.상태 }, env: 판.env, fetchImpl: 가짜().fetchImpl, 게시완료확인: true, _원격장부읽기: () => '' });
  assert.deepEqual(r.확인, [], '한 번 답한 건은 다시 답하지 않는다');
});
const 답글지연 = () => 승인.답글.지연;

test('60. (GA12) 고정 원격장부글이 없는 정본 받기는 결정 건마다 원격을 새로 읽는다 — 첫 건 처리 중 PC가 둘째 묶음을 결정하면 둘째는 지연응답', async (t) => {
  const 판 = 판짜기(t);
  const A = await 보내둠(판, 'ga12a'); const B = await 보내둠(판, 'ga12b');
  const 원격 = path.join(판.폴더, '원격.jsonl');
  fs.copyFileSync(판.장부, 원격);
  let 읽음 = 0;
  const r = await 승인.받기({ 장부: 판.장부, env: 판.env, _기본장부: 판.장부, _기본상태: 판.상태, _게시: { 종류: '운영', 남은장부적기: () => {} },
    fetchImpl: 가짜([[버튼(6000, 'cb-ga12a', A, 'ok'), 버튼(6001, 'cb-ga12b', B, 'ok')]]).fetchImpl,
    _원격장부읽기: () => {
      읽음++;
      // 첫 건을 기록한 뒤(두 번째 읽기 전에) PC가 둘째 묶음을 결정해 origin에 올렸다
      if (읽음 === 2) 장부도구.고르심({ 묶음: 'ga12b', 고름: 'A', 말씀: 'PC에서 A' }, 원격);
      return fs.readFileSync(원격, 'utf8');
    } });
  assert.equal(읽음, 2, '배치의 결정 2건이면 원격도 2번 읽는다');
  assert.deepEqual(r.처리.map((x) => [x.묶음, x.판정]), [['ga12a', '승인'], ['ga12b', '지연응답']], JSON.stringify(r));
  assert.equal(줄들(판.장부).filter((e) => e.종류 === '고르심' && e.묶음 === 'ga12b').length, 0);
  // 호출자가 고정 원격장부글을 넘기면 그것만 본다(읽기 0회)
  const C = await 보내둠(판, 'ga12c');
  let 또 = 0;
  await 승인.받기({ 장부: 판.장부, env: 판.env, _기본장부: 판.장부, _기본상태: 판.상태, _게시: { 종류: '운영', 남은장부적기: () => {} }, 원격장부글: '',
    fetchImpl: 가짜([[버튼(6002, 'cb-ga12c', C, 'ok')]]).fetchImpl, _원격장부읽기: () => { 또++; return ''; } });
  assert.equal(또, 0);
});

test('61. (GA10) 시험 git 환경은 대소문자와 상관없이 GIT_* 변수를 지우고, 명시적으로 넘긴 설정만 다시 덮는다', (t) => {
  const 앞 = { ...process.env };
  t.after(() => { for (const k of Object.keys(process.env)) if (!(k in 앞)) delete process.env[k]; for (const [k, v] of Object.entries(앞)) process.env[k] = v; });
  for (const k of Object.keys(process.env)) if (/^git_/i.test(k)) delete process.env[k];
  process.env.git_index_file = path.join(os.tmpdir(), '가짜-index');
  process.env.Git_Dir = path.join(os.tmpdir(), '가짜-git');
  const e = 격리깃env({ GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: '시험' });
  assert.deepEqual(Object.keys(e).filter((k) => /^git_/i.test(k)).sort(), ['GIT_AUTHOR_NAME', 'GIT_CONFIG_NOSYSTEM']);
  assert.equal(e.GIT_CONFIG_NOSYSTEM, '1');
});

test('62. (GA11) 로드 뒤 LOCALAPPDATA를 바꿔도 로드 때 기준의 운영 상태와 운영 토큰을 시험으로 오인하지 않는다', (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-ga11-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const 로드때 = process.env.LOCALAPPDATA || '';
  const 진짜기본 = 승인.기본상태경로({ LOCALAPPDATA: 로드때 });
  const 바뀐 = { LOCALAPPDATA: path.join(폴더, 'local'), SYNK_TELEGRAM_BOT_TOKEN: 토큰 };
  assert.ok(승인.운영기본상태경로들(바뀐).some((p) => 승인.같은실경로(p, 진짜기본)), '로드 때 기준 운영 상태가 목록에 있다');
  assert.ok(승인.운영기본상태경로들(바뀐).some((p) => 승인.같은실경로(p, 승인.기본상태경로(바뀐))), '지금 환경 기준도 있다');
  // 로드 때 기준 운영 state를 별도 장부와 함께 주면 「state는 운영, 장부만 별도」로 거절(실제 state는 읽지도 쓰지도 않는다)
  let 판 = 승인.격리판정({ 장부: path.join(폴더, '고르심.jsonl'), env: { ...바뀐, SYNK_PREVIEW_APPROVAL_STATE: 진짜기본 } });
  assert.equal(판.ok, false); assert.match(판.error, /--장부만/);
  // 로드 때 기준 운영 상태 폴더 안의 별도 state도 거절
  판 = 승인.격리판정({ 장부: path.join(폴더, '고르심.jsonl'), env: { ...바뀐, SYNK_PREVIEW_APPROVAL_STATE: path.join(path.dirname(진짜기본), 'x.json') } });
  assert.equal(판.ok, false); assert.match(판.error, /운영 상태 폴더/);
  // 로드 때 LOCALAPPDATA의 운영 설정에 있던 토큰 — 로드 뒤 LOCALAPPDATA를 바꿔 지금 환경에서 운영 설정이 안 보여도,
  // 그 토큰을 SYNK_TELEGRAM_BOT_TOKEN으로 넘기면 거절한다. 다른 시험 토큰은 허용
  const 운영 = `777777777:${'Q'.repeat(32)}`;
  const 로드곳 = path.join(폴더, 'load-local');
  fs.mkdirSync(path.join(로드곳, 'synk'), { recursive: true });
  fs.writeFileSync(path.join(로드곳, 'synk', 'telegram.env'), `TELEGRAM_BOT_TOKEN=${운영}\nTELEGRAM_ALLOWED_USERS=${나}\n`);
  const 스크립트 = `const a=require(${JSON.stringify(도구)});const 빈=${JSON.stringify(path.join(폴더, 'none'))};`
    + `process.env.LOCALAPPDATA=빈;console.log(JSON.stringify([a.격리망검사({격리:true},{SYNK_TELEGRAM_BOT_TOKEN:${JSON.stringify(운영)},LOCALAPPDATA:빈}),a.격리망검사({격리:true},{SYNK_TELEGRAM_BOT_TOKEN:${JSON.stringify(토큰)},LOCALAPPDATA:빈})]))`;
  const { SYNK_TELEGRAM_BOT_TOKEN: _빼, SYNK_TELEGRAM_ENV: _뺌, ...자식env } = process.env;
  const 자식 = spawnSync(process.execPath, ['-e', 스크립트], { encoding: 'utf8', env: { ...자식env, LOCALAPPDATA: 로드곳 } });
  assert.equal(자식.status, 0, 자식.stderr);
  const [같음, 다름] = JSON.parse(자식.stdout.trim().split(/\r?\n/).pop());
  assert.equal(같음?.코드, 2, '로드 때 운영 토큰과 같으면 거절'); assert.equal(다름, null, '다른 시험 토큰은 허용');
});

test('63. (GA13) 같은 밀리초에 예약한 A · B — B가 먼저 확정(또는 승인)되면 늦게 돌아온 A가 물러나고 B를 건드리지 않는다', async (t) => {
  for (const B승인 of [false, true]) {
    const 판 = 판짜기(t);
    예측적기(판.장부, 'ga13');
    let B = null;
    const fA = 가짜([], {
      sendMessage: async (body) => {
        const A토큰 = /^ap:([0-9a-f]{10}):/.exec(body.reply_markup.inline_keyboard[0][0].callback_data)[1];
        B = await 승인.보내기({ 대상, 묶음: 'ga13', 장부: 판.장부, env: 판.env, fetchImpl: 가짜().fetchImpl });
        // 두 예약의 sentAt을 같은 밀리초로 만든다 — 차례는 seq로만 가려야 한다
        const s = 상태(판); s.items[B.token].sentAt = s.items[A토큰].sentAt; fs.writeFileSync(판.상태, JSON.stringify(s));
        assert.ok(s.items[B.token].seq > s.items[A토큰].seq, 'B의 seq가 더 크다');
        if (B승인) {
          const 받음 = await 받기(판, 가짜([[버튼(6300, 'cb-ga13', s.items[B.token], 'ok')]]));
          assert.deepEqual(받음.처리.map((x) => x.판정), ['승인'], JSON.stringify(받음));
        }
        return 응답(200, { ok: true, result: { message_id: 6363 } });
      },
    });
    const A = await 승인.보내기({ 대상, 묶음: 'ga13', 장부: 판.장부, env: 판.env, fetchImpl: fA.fetchImpl });
    assert.equal(A.ok, true, JSON.stringify(A));
    assert.equal(A.status, 'superseded', `B ${B승인 ? '승인' : '대기'} — 늦은 A가 물러난다`);
    assert.equal(상태(판).items[B.token].status, B승인 ? 'approved' : 'pending', 'B는 그대로');
    assert.deepEqual(fA.호출.filter((c) => c.method === 'editMessageReplyMarkup').map((c) => c.body.message_id), [6363], 'A 버튼만 지운다');
    assert.equal(A.내버튼지움, true);
  }
  // 내 예약 전에 로컬 닫기로 닫힌 옛 항목은 다시 보내기를 막지 않는다
  const 판 = 판짜기(t);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() }); // 닫기와 재예약의 시각이 같아도 순서를 구별한다.
  await 보내둠(판, 'ga13c');
  await 승인.닫기({ 묶음: 'ga13c', 까닭: '다시 보냄', 장부: 판.장부, env: 판.env, fetchImpl: 가짜().fetchImpl });
  const 다시 = await 승인.보내기({ 대상, 묶음: 'ga13c', 장부: 판.장부, env: 판.env, fetchImpl: 가짜().fetchImpl });
  assert.equal(다시.status, 'pending', JSON.stringify(다시));
});

// ── final2 회귀(텔레그램 첫 시안 승인 최종 교차 검수 telegram-preview-impl-final2, GC1~GC12) ──

test('64. (final2 GC1) 운영 토큰을 설정 파일에서 못 찾으면 SYNK_TELEGRAM_ENV 없이 격리 텔레그램을 부르지 않는다 — 운영 설정이 있으면 기존 대조', (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gc1-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const 빈 = path.join(폴더, 'empty-local'); fs.mkdirSync(빈);
  const 운영곳 = path.join(폴더, 'ops-local'); fs.mkdirSync(path.join(운영곳, 'synk'), { recursive: true });
  const 운영 = `666666666:${'R'.repeat(32)}`;
  fs.writeFileSync(path.join(운영곳, 'synk', 'telegram.env'), `TELEGRAM_BOT_TOKEN=${운영}\nTELEGRAM_ALLOWED_USERS=${나}\n`);
  const 시험설정 = path.join(폴더, 'test.env'); fs.writeFileSync(시험설정, `TELEGRAM_BOT_TOKEN=${토큰}\n`);
  const 상태 = path.join(폴더, 'pa', 'x.json'); const 장부 = path.join(폴더, '고르심.jsonl');
  // 모듈 로드 때도 운영 설정 파일이 없는 프로세스(운영 봇이 환경변수로만 들어오는 구성)에서 돌린다 — 이 PC의 실제 설정과 상관없이 같게
  const 스크립트 = `const a=require(${JSON.stringify(도구)});let 부름=0;globalThis.fetch=async()=>{부름++;throw new Error('부르면 안 된다');};
const 빈=${JSON.stringify(빈)},운영곳=${JSON.stringify(운영곳)},토큰=${JSON.stringify(토큰)},운영=${JSON.stringify(운영)},시험설정=${JSON.stringify(시험설정)};
(async()=>{const 판={격리:true};const 결과=[
 a.격리망검사(판,{SYNK_TELEGRAM_BOT_TOKEN:토큰,LOCALAPPDATA:빈}),
 a.격리망검사(판,{SYNK_TELEGRAM_BOT_TOKEN:토큰,SYNK_TELEGRAM_ENV:'  ',LOCALAPPDATA:빈}),
 a.격리망검사(판,{SYNK_TELEGRAM_BOT_TOKEN:토큰,SYNK_TELEGRAM_ENV:시험설정,LOCALAPPDATA:빈}),
 a.격리망검사(판,{SYNK_TELEGRAM_BOT_TOKEN:토큰,LOCALAPPDATA:운영곳}),
 a.격리망검사(판,{SYNK_TELEGRAM_BOT_TOKEN:운영,LOCALAPPDATA:운영곳}),
 a.격리망검사({격리:false},{SYNK_TELEGRAM_BOT_TOKEN:토큰,LOCALAPPDATA:빈}),
 await a.받기({장부:${JSON.stringify(장부)},env:{SYNK_TELEGRAM_BOT_TOKEN:토큰,SYNK_TELEGRAM_ALLOWED_USERS:'${나}',SYNK_PREVIEW_APPROVAL_STATE:${JSON.stringify(상태)},LOCALAPPDATA:빈}})];
console.log(JSON.stringify({결과:결과.map((x)=>x&&x.코드||null),부름}));})();`;
  const 자식env = { ...process.env, LOCALAPPDATA: 빈 };
  for (const k of Object.keys(자식env)) if (/^SYNK_TELEGRAM_/i.test(k) || k === 'SYNK_PREVIEW_APPROVAL_STATE') delete 자식env[k];
  const 자식 = spawnSync(process.execPath, ['-e', 스크립트], { encoding: 'utf8', env: 자식env, cwd: 폴더 });
  assert.equal(자식.status, 0, 자식.stderr);
  const { 결과, 부름 } = JSON.parse(자식.stdout.trim().split(/\r?\n/).pop());
  assert.deepEqual(결과, [2, 2, null, null, 2, null, 2], '대조할 운영 토큰이 없으면 거절 · 시험 설정 파일을 명시하면 허용 · 운영 설정이 있으면 기존 대조 · 정본은 그대로');
  assert.equal(부름, 0); assert.equal(fs.existsSync(장부), false); assert.equal(fs.existsSync(상태), false);
});

test('65. (final2 GC2) 세션 워크트리에서 --장부 <공용 작업본 정본>과 별도 state를 함께 주면 격리로 오인하지 않고 종료 2', (t) => {
  const 판 = 판짜기(t);
  const 공용 = require('../tools/lib/공용작업본.js').공용작업본(path.join(__dirname, '..'));
  const 공용정본 = path.join(공용, 'docs', '_ops', '고르심기록.jsonl');
  const 앞 = fs.existsSync(공용정본) ? fs.readFileSync(공용정본) : null;
  // 기본 장부가 이 작업본의 장부여도 공용 작업본의 정본 장부는 별도 장부가 아니다
  let r = 승인.격리판정({ 장부: 공용정본, env: 판.env, 기본장부: path.join(판.폴더, '내작업본', 'docs', '_ops', '고르심기록.jsonl') });
  assert.equal(r.ok, false, JSON.stringify(r)); assert.equal(r.코드, 2); assert.match(r.error, /SYNK_PREVIEW_APPROVAL_STATE만/);
  // 넘겨받은 저장소(운영 사본 등)의 정본 장부도 같다
  const 다른저장소 = path.join(판.폴더, '운영사본');
  r = 승인.격리판정({ 장부: path.join(다른저장소, 'docs', '_ops', '고르심기록.jsonl'), env: 판.env, 기본장부: 판.장부, 저장소들: [다른저장소] });
  assert.equal(r.ok, false); assert.equal(r.코드, 2);
  // 대조군: 저장소 밖 별도 장부 + 별도 state는 격리
  r = 승인.격리판정({ 장부: path.join(판.폴더, '시험장부.jsonl'), env: 판.env, 기본장부: path.join(판.폴더, '내작업본', 'docs', '_ops', '고르심기록.jsonl') });
  assert.equal(r.ok, true); assert.equal(r.격리, true);
  큰견줌(fs.existsSync(공용정본) ? fs.readFileSync(공용정본) : null, 앞, '공용 정본 장부는 건드리지 않는다');
});

test('66. (final2 GC3 · CC4) pendingConfirm에는 지적 · 글 원문을 두지 않고 지적있음만 둔다 — PC 보정 피드백 줄에도 원문이 없다', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'gc3a');
  let 게시결과 = { 결과: '실패', 이유: '네트워크' };
  const 일반 = () => 정본일반(판, { _게시: { 종류: '일반', 장부올리기: async () => 게시결과 } });
  const 원문 = '다시: 목소리를 낮춰 주세요 비밀번호=hunter2';
  let r = await 승인.받기({ ...일반(), fetchImpl: 가짜([[답장(6600, 원문, it.message_id)]]).fetchImpl });
  assert.deepEqual(r.처리.map((x) => x.판정), ['반려'], JSON.stringify(r));
  const 글 = fs.readFileSync(판.상태, 'utf8');
  assert.ok(!글.includes('목소리') && !글.includes('hunter2'), 'state.json에 지적 원문이 없다');
  const pc = 상태(판).items[it.token].pendingConfirm;
  assert.equal(pc.지적있음, true); assert.equal(pc.지적, undefined); assert.equal(pc.글, undefined); assert.ok(pc.만든때);
  assert.deepEqual(Object.keys(pc).sort(), ['답할곳', '만든때', '고름', '지적있음', '출처', '출처id', '판정'].sort());
  assert.ok(줄들(판.피드백).some((x) => /목소리/.test(x.지적 || '')), '원문은 비공개 feedback.jsonl에만 있다');
  // 게시가 되면 지적있음으로 「다시 + 지적 적음」 답장을 고른다(다시 묻지 않는다)
  게시결과 = { 결과: '올림' };
  const g = 가짜([[]]);
  r = await 승인.받기({ ...일반(), fetchImpl: g.fetchImpl });
  assert.deepEqual(r.확정.확인, [{ 묶음: 'gc3a', 결과: '확정', 판정: '반려' }], JSON.stringify(r));
  assert.ok(g.호출.some((c) => c.method === 'sendMessage' && c.body.text === 승인.답글.다시지적));
  assert.ok(!g.호출.some((c) => c.method === 'sendMessage' && c.body.text === 승인.답글.다시물음));
  // PC 결정과 겹친 보정 줄 — 원문 없이 :late 키로 남는다
  const 판2 = 판짜기(t); const it2 = await 보내둠(판2, 'gc3b');
  r = await 승인.받기({ ...정본일반(판2, { _게시: { 종류: '일반', 장부올리기: async () => {
    fs.appendFileSync(판2.장부, `${JSON.stringify({ 때: new Date().toISOString(), 묶음: 'gc3b', 종류: '고르심', 고름: ['A'], 말씀: 'PC에서 A' })}\n`);
    return { 결과: '올림' };
  } } }), fetchImpl: 가짜([[답장(6601, 원문, it2.message_id)]]).fetchImpl });
  assert.deepEqual(r.확정.확인, [{ 묶음: 'gc3b', 결과: '지연응답' }], JSON.stringify(r));
  const 보정 = 줄들(판2.피드백).find((x) => x.보정);
  assert.ok(보정.키.endsWith(':late')); assert.equal(보정.글, undefined); assert.equal(보정.지적, undefined); assert.equal(보정.시도, '반려');
});

test('67. (final2 GC4) 일반 게시 표시(pendingPush)는 결정과 같은 원자 쓰기로 남고, 밀린 게시가 있으면 확정 답장을 보내지 않으며 원격 확인 없이는 확정하지 않는다', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'gc4a');
  const 디스크 = [];
  // 둘째 건을 처리하기 직전(첫 건의 offset 저장 뒤 · finally 전)에 디스크의 state를 본다 — 여기서 끊겨도 pendingPush가 남는다
  const 훅 = { 처리전: (u) => { if (u.update_id === 6701) { const s = 상태(판); 디스크.push({ last: s.last_update_id, pendingPush: s.pendingPush, pushGen: s.pushGen }); throw new Error('끊김 흉내'); } } };
  let r = await 승인.받기({ ...정본일반(판, { _게시: { 종류: '일반', 장부올리기: async () => ({ 결과: '실패', 이유: '네트워크' }) } }), 훅,
    fetchImpl: 가짜([[버튼(6700, 'cb-gc4a', it, 'ok'), 일반(6701, '안녕')]]).fetchImpl });
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.deepEqual(디스크, [{ last: 6700, pendingPush: true, pushGen: 1 }], 'offset과 pendingPush가 함께 저장됐다');
  assert.equal(상태(판).pushGen, 1, 'finally가 세대를 다시 올리지 않는다');
  // 일반 판의 확정알림 — pendingPush가 남았으면 원격에 기록이 보여도 아무것도 답하지 않는다
  const 판정 = { ok: true, 격리: false, 장부경로: 판.장부, 상태경로: 판.상태 };
  const f = 가짜();
  r = await 승인.확정알림({ _판: 판정, env: 판.env, fetchImpl: f.fetchImpl, 게시완료확인: true, _원격장부읽기: () => fs.readFileSync(판.장부, 'utf8') });
  assert.equal(r.보류, '게시 대기', JSON.stringify(r)); assert.deepEqual(r.확인, []); assert.equal(f.호출.length, 0);
  assert.ok(상태(판).items[it.token].pendingConfirm);
  // pendingPush가 닫힌 뒤 — 게시 확인 없이 부르면 원격(origin) 장부에 내 기록이 있어야 확정한다
  const s = 상태(판); s.pendingPush = false; fs.writeFileSync(판.상태, JSON.stringify(s));
  r = await 승인.확정알림({ _판: 판정, env: 판.env, fetchImpl: 가짜().fetchImpl, _원격장부읽기: () => '' });
  assert.deepEqual(r.확인, [{ 묶음: 'gc4a', 결과: '대기' }], '작업본에만 있으면 대기');
  const h = 가짜();
  r = await 승인.확정알림({ _판: 판정, env: 판.env, fetchImpl: h.fetchImpl, _원격장부읽기: () => fs.readFileSync(판.장부, 'utf8') });
  assert.deepEqual(r.확인, [{ 묶음: 'gc4a', 결과: '확정', 판정: '승인' }], JSON.stringify(r));
  assert.ok(h.호출.some((c) => c.method === 'sendMessage' && /좋아로 기록했어요/.test(c.body.text)));
});

test('68. (final2 GC5) 후보 이름이 「없음」이어도 그 후보 버튼은 승인(없음)이고, 다시 버튼 · 다시 답장은 선택 없음([])이다', async (t) => {
  const 판 = 판짜기(t);
  const 후보 = ['없음=빈 화면 판', 'B=다른 판'];
  const it = await 보내둠(판, 'gc5a', { 후보, 고름: 'B' });
  let r = await 받기(판, 가짜([[버튼(6800, 'cb-gc5a', it, 'c:0')]]));
  assert.deepEqual(r.처리.map((x) => [x.판정, x.고름]), [['승인', ['없음']]], JSON.stringify(r));
  assert.deepEqual(줄들(판.장부).filter((e) => e.묶음 === 'gc5a' && e.종류 === '고르심').map((e) => e.고름), [['없음']]);
  const it2 = await 보내둠(판, 'gc5b', { 후보, 고름: 'B' });
  r = await 받기(판, 가짜([[버튼(6801, 'cb-gc5b', it2, 'no')]]));
  assert.deepEqual(r.처리.map((x) => [x.판정, x.고름]), [['반려', []]], JSON.stringify(r));
  assert.deepEqual(줄들(판.장부).filter((e) => e.묶음 === 'gc5b' && e.종류 === '고르심').map((e) => e.고름), [[]], '「없음」 후보를 고른 것으로 적지 않는다');
  const it3 = await 보내둠(판, 'gc5c', { 후보, 고름: 'B' });
  r = await 받기(판, 가짜([[답장(6802, '다시', it3.message_id)]]));
  assert.deepEqual(줄들(판.장부).filter((e) => e.묶음 === 'gc5c' && e.종류 === '고르심').map((e) => e.고름), [[]]);
  // 라이브러리 직접 — 빈 배열은 후보에 「없음」이 있어도 선택 없음
  예측적기(판.장부, 'gc5d', { 후보, 고름: 'B' });
  장부도구.고르심멱등({ 묶음: 'gc5d', 고름: [], 말씀: '텔레그램 버튼: 다시', 출처id: 'tg-cb:gc5d' }, 판.장부);
  assert.deepEqual(줄들(판.장부).filter((e) => e.묶음 === 'gc5d' && e.종류 === '고르심').map((e) => e.고름), [[]]);
});

test('69. (final2 GC6) 예측 복원과 고르심 멱등 기록은 한 잠금 안에서 — 이미 결정된 묶음에는 옛 예측을 덧붙이지 않는다', (t) => {
  const 판 = 판짜기(t);
  예측적기(판.장부, 'gc6', { 때: '2026-12-05T01:00:00.000Z' });
  장부도구.고르심({ 묶음: 'gc6', 고름: 'A', 말씀: 'PC에서 A' }, 판.장부);
  const 앞 = fs.readFileSync(판.장부, 'utf8');
  const 옛예측 = { 때: '2026-12-05T00:30:00.000Z', 묶음: 'gc6', 종류: '예측', 편: '시험 편', 단계: '이미지', 후보: [{ 이름: 'A', 설명: '' }], 누가: 'gpt', 고름: ['A'] };
  const r = 장부도구.고르심멱등({ 묶음: 'gc6', 고름: ['A'], 말씀: '텔레그램 버튼: 좋아', 출처id: 'tg-cb:gc6', 복원예측: [옛예측] }, 판.장부);
  assert.equal(r.상태, '이미결정'); assert.equal(fs.readFileSync(판.장부, 'utf8'), 앞, '장부는 한 바이트도 바뀌지 않는다');
  // 대조군: 미결정이면 빠진 예측을 먼저 되살리고 고르심을 적는다
  예측적기(판.장부, 'gc6b', { 때: '2026-12-05T01:00:00.000Z' });
  const r2 = 장부도구.고르심멱등({ 묶음: 'gc6b', 고름: ['A'], 말씀: '텔레그램 버튼: 좋아', 출처id: 'tg-cb:gc6b', 복원예측: [{ ...옛예측, 묶음: 'gc6b' }] }, 판.장부);
  assert.equal(r2.상태, '기록');
  assert.deepEqual(줄들(판.장부).filter((e) => e.묶음 === 'gc6b').map((e) => `${e.종류}:${e.누가 || ''}`), ['예측:아르곤', '예측:gpt', '고르심:']);
  // 시안승인은 따로 예측사건복원을 부르지 않는다
  assert.ok(!/장부도구\.예측사건복원\(/.test(fs.readFileSync(도구, 'utf8')));
});

test('70. (final2 GC7 · CC1 · GC10) 확인 답장이 실패하면 pendingConfirm을 남겨 재시도하고 버튼도 지우지 않는다 — PC 보정 closed는 판정을 지운다', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'gc7a');
  const 올림 = { _게시: { 종류: '일반', 장부올리기: async () => ({ 결과: '올림' }) } };
  let f = 가짜([[버튼(7000, 'cb-gc7a', it, 'ok')]], { sendMessage: async () => 응답(500, { ok: false, description: '서버 오류' }) });
  let r = await 승인.받기({ ...정본일반(판, 올림), fetchImpl: f.fetchImpl });
  assert.deepEqual(r.확정.확인, [{ 묶음: 'gc7a', 결과: '재시도', 판정: '승인' }], JSON.stringify(r));
  assert.ok(상태(판).items[it.token].pendingConfirm, '답장이 안 갔으면 pendingConfirm을 남긴다');
  assert.ok(!f.이름들().includes('editMessageReplyMarkup'), '버튼도 남긴다');
  const 순서 = [];
  f = 가짜([[]], { sendMessage: async () => { 순서.push('답장'); return null; }, editMessageReplyMarkup: async () => { 순서.push('버튼지움'); return null; } });
  // 게시를 실행하지 않은 재시도 회차 — origin(원격) 장부에 내 기록이 보여야 확정한다(GA5)
  r = await 승인.받기({ ...정본일반(판, { ...올림, _원격장부읽기: () => fs.readFileSync(판.장부, 'utf8') }), fetchImpl: f.fetchImpl });
  assert.deepEqual(r.확정.확인, [{ 묶음: 'gc7a', 결과: '확정', 판정: '승인' }], JSON.stringify(r));
  assert.deepEqual(순서, ['답장', '버튼지움']); assert.equal(상태(판).items[it.token].pendingConfirm, undefined);
  // PC 보정(지연응답) — 답장 실패면 closed로 바로잡되 pendingConfirm은 남기고, 판정은 지운다(GC10)
  const 판3 = 판짜기(t); const it3 = await 보내둠(판3, 'gc10');
  const PC올림 = { _게시: { 종류: '일반', 장부올리기: async () => {
    if (!fs.readFileSync(판3.장부, 'utf8').includes('PC에서 다시')) fs.appendFileSync(판3.장부, `${JSON.stringify({ 때: new Date().toISOString(), 묶음: 'gc10', 종류: '고르심', 고름: [], 말씀: 'PC에서 다시' })}\n`);
    return { 결과: '올림' };
  } } };
  r = await 승인.받기({ ...정본일반(판3, PC올림), fetchImpl: 가짜([[버튼(7002, 'cb-gc10', it3, 'ok')]], { sendMessage: async () => 응답(500, { ok: false }) }).fetchImpl });
  assert.deepEqual(r.확정.확인.map((x) => x.결과), ['재시도'], JSON.stringify(r));
  let x = 상태(판3).items[it3.token];
  assert.equal(x.status, 'closed'); assert.equal(x.판정, undefined); assert.ok(x.pendingConfirm);
  r = await 승인.받기({ ...정본일반(판3, PC올림), fetchImpl: 가짜([[]]).fetchImpl });
  assert.deepEqual(r.확정.확인, [{ 묶음: 'gc10', 결과: '지연응답' }], JSON.stringify(r));
  x = 상태(판3).items[it3.token];
  assert.equal(x.pendingConfirm, undefined);
  assert.equal(줄들(판3.피드백).filter((y) => y.보정).length, 1, '보정 줄은 한 번만');
  const 보기 = 승인.상태보기('gc10', { env: 판3.env });
  assert.deepEqual(보기.항목.map((y) => [y.status, y.판정]), [['closed', null]], '상태는 closed만 보인다');
  const 기다림 = await 승인.기다리기({ 묶음: 'gc10', ...정본일반(판3, PC올림), fetchImpl: 가짜([[]]).fetchImpl, 초: 2 });
  assert.equal(기다림.status, 'closed'); assert.equal(기다림.판정, null);
});

test('71. (final2 GC8) 운영 기본 state를 가리키는 별칭 링크(이름이 다른 파일 · 폴더 정션)는 정본으로 받지 않고 종료 2', (t) => {
  const 판 = 기본판짜기(t);
  fs.mkdirSync(path.dirname(판.상태), { recursive: true });
  fs.writeFileSync(판.상태, JSON.stringify({ items: {} }));
  const 앞 = fs.readFileSync(판.상태, 'utf8');
  // 폴더 정션 별칭(…/별칭/state.json)
  const 별칭폴더 = path.join(판.폴더, '별칭'); fs.symlinkSync(path.dirname(판.상태), 별칭폴더, 'junction');
  let r = 승인.격리판정({ env: { ...판.env, SYNK_PREVIEW_APPROVAL_STATE: path.join(별칭폴더, 'state.json') }, 기본장부: 판.장부, 저장소들: [] });
  assert.equal(r.ok, false, JSON.stringify(r)); assert.equal(r.코드, 2); assert.match(r.error, /별칭/);
  // 이름이 다른 파일 링크(x.json → state.json) — 잠금 · 피드백이 x.lock.sqlite · x.feedback.jsonl로 갈라지는 경우
  if (process.platform !== 'win32') {
    const 파일별칭 = path.join(판.폴더, 'x.json'); fs.symlinkSync(판.상태, 파일별칭);
    r = 승인.격리판정({ env: { ...판.env, SYNK_PREVIEW_APPROVAL_STATE: 파일별칭 }, 기본장부: 판.장부, 저장소들: [] });
    assert.equal(r.ok, false); assert.equal(r.코드, 2); assert.match(r.error, /별칭/);
  }
  // 대조군: 운영 기본 경로를 그대로 주면 정본
  r = 승인.격리판정({ env: 판.env, 기본장부: 판.장부, 저장소들: [] });
  assert.equal(r.ok, true); assert.equal(r.격리, false);
  assert.equal(fs.readFileSync(판.상태, 'utf8'), 앞);
});

test('72. (final2 GC11) 예측 복원은 순위만 다른 정정 예측도 별개로 되살린다', (t) => {
  const 판 = 판짜기(t);
  const 바탕 = { 때: '2026-12-05T01:00:00.000Z', 묶음: 'gc11', 종류: '예측', 편: '시험 편', 단계: '이미지', 후보: [{ 이름: 'A', 설명: '' }, { 이름: 'B', 설명: '' }], 누가: '아르곤', 고름: ['A'] };
  const n = 장부도구.예측사건복원([{ ...바탕, 순위: ['A', 'B'] }, { ...바탕, 순위: ['B', 'A'] }], 판.장부);
  assert.equal(n, 2);
  assert.equal(장부도구.예측사건복원([{ ...바탕, 순위: ['B', 'A'] }], 판.장부), 0, '같은 사건은 다시 붙이지 않는다');
});

test('73. (final2 GC12) 낡은 sending 정리는 getUpdates 409면 state 파일을 바꾸지 않고, 409가 아니면 저장한다', async (t) => {
  const 판 = 판짜기(t);
  fs.mkdirSync(path.dirname(판.상태), { recursive: true });
  const 낡음 = { items: { eeeeeeeeee: { token: 'eeeeeeeeee', 묶음: 'gc12', chat_id: String(나), 후보: ['A'], status: 'sending', sentAt: new Date(Date.now() - 10 * 60_000).toISOString() } } };
  fs.writeFileSync(판.상태, JSON.stringify(낡음));
  const 앞 = fs.readFileSync(판.상태, 'utf8');
  let r = await 받기(판, 가짜([], { getUpdates: async () => 응답(409, { ok: false, description: 'Conflict' }) }));
  assert.equal(r.code, 'CONFLICT_OTHER_POLLER_OR_WEBHOOK');
  assert.equal(fs.readFileSync(판.상태, 'utf8'), 앞, '409면 state 파일 무변경');
  r = await 받기(판, 가짜([[]]));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(상태(판).items.eeeeeeeeee, undefined, '409가 아니면 낡은 sending을 지우고 저장한다');
});

test('74. (GA1) PC 결정으로 closed가 된 뒤 지연 답장이 실패하면, 원격 조회가 비고 로컬에 텔레그램 결정만 있어도 다음 회차는 승인 대신 지연응답으로 재시도한다', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'ga1r');
  // 원격(origin)에만 PC 결정이 있다 — 로컬 작업본 장부에는 텔레그램 결정만 남는다
  const PC줄 = `${JSON.stringify({ 때: new Date().toISOString(), 묶음: 'ga1r', 종류: '고르심', 고름: ['A'], 말씀: 'PC에서 A' })}\n`;
  // fetch~push 틈 — 기록 직전 원격 대조에는 PC 결정이 없고, 게시 뒤 origin에서 보인다
  let 올림 = false;
  let r = await 승인.받기({ ...정본일반(판, { _게시: { 종류: '일반', 장부올리기: async () => { 올림 = true; return { 결과: '올림' }; } }, _원격장부읽기: () => fs.readFileSync(판.장부, 'utf8') + (올림 ? PC줄 : '') }),
    fetchImpl: 가짜([[버튼(7400, 'cb-ga1r', it, 'ok')]], { sendMessage: async () => 응답(500, { ok: false }) }).fetchImpl });
  assert.deepEqual(r.확정.확인, [{ 묶음: 'ga1r', 결과: '재시도', 시도: '지연응답' }], JSON.stringify(r));
  let x = 상태(판).items[it.token];
  assert.equal(x.status, 'closed'); assert.equal(x.닫은까닭, 'PC에서 먼저 결정'); assert.ok(x.pendingConfirm);
  assert.ok(!fs.readFileSync(판.장부, 'utf8').includes('PC에서 A'), '로컬 장부에는 PC 결정이 없다');
  // 다음 회차 — 원격 조회가 비어도(게시 직후 판으로 로컬을 인정해도) 텔레그램 승인으로 뒤집지 않는다
  const 판정 = { ok: true, 격리: false, 장부경로: 판.장부, 상태경로: 판.상태 };
  const g = 가짜();
  r = await 승인.확정알림({ _판: 판정, env: 판.env, fetchImpl: g.fetchImpl, 게시완료확인: true, _원격장부읽기: () => '' });
  assert.deepEqual(r.확인, [{ 묶음: 'ga1r', 결과: '지연응답' }], JSON.stringify(r));
  assert.ok(g.호출.some((c) => c.method === 'sendMessage' && c.body.text === 승인.답글.지연));
  assert.ok(!g.호출.some((c) => c.method === 'sendMessage' && /좋아로 기록했어요/.test(c.body.text)), '승인 답장을 보내지 않는다');
  x = 상태(판).items[it.token];
  assert.equal(x.status, 'closed'); assert.equal(x.pendingConfirm, undefined);
  assert.equal(줄들(판.피드백).filter((y) => y.보정).length, 1, '보정 줄은 한 번만');
});

test('75. (GA2) pendingConfirm에 구 형식 지적만 있어도 반려 확정 답장은 다시 묻지 않고 「다시 + 지적 적음」으로 간다', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'ga2r');
  let r = await 승인.받기({ ...정본일반(판, { _게시: { 종류: '일반', 장부올리기: async () => ({ 결과: '실패', 이유: '네트워크' }) } }),
    fetchImpl: 가짜([[답장(7500, '다시: 목소리를 낮춰 주세요', it.message_id)]]).fetchImpl });
  assert.deepEqual(r.처리.map((x) => x.판정), ['반려'], JSON.stringify(r));
  // 이전 판의 state 모양으로 되돌린다 — 지적있음 없이 지적 원문만
  const s = 상태(판); const pc = s.items[it.token].pendingConfirm;
  delete pc.지적있음; pc.지적 = '목소리를 낮춰 주세요'; s.pendingPush = false;
  fs.writeFileSync(판.상태, JSON.stringify(s));
  const g = 가짜();
  r = await 승인.확정알림({ _판: { ok: true, 격리: false, 장부경로: 판.장부, 상태경로: 판.상태 }, env: 판.env, fetchImpl: g.fetchImpl, _원격장부읽기: () => fs.readFileSync(판.장부, 'utf8') });
  assert.deepEqual(r.확인, [{ 묶음: 'ga2r', 결과: '확정', 판정: '반려' }], JSON.stringify(r));
  assert.ok(g.호출.some((c) => c.method === 'sendMessage' && c.body.text === 승인.답글.다시지적));
  assert.ok(!g.호출.some((c) => c.method === 'sendMessage' && c.body.text === 승인.답글.다시물음), '다시 묻지 않는다');
});

test('76. (GA5) 게시를 실행하지 않은 공용 작업본 받기 회차는 로컬 기록만으로 확정하지 않고 원격에 없으면 대기로 둔다', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'ga5r');
  let r = await 승인.받기({ ...정본일반(판, { _게시: { 종류: '일반', 장부올리기: async () => ({ 결과: '실패', 이유: '네트워크' }) } }),
    fetchImpl: 가짜([[버튼(7600, 'cb-ga5r', it, 'ok')]]).fetchImpl });
  assert.deepEqual(r.처리.map((x) => x.판정), ['승인'], JSON.stringify(r));
  // 떼어 낸 자식 게시가 pendingPush만 닫았다고 본다 — pendingConfirm만 남는다
  const s = 상태(판); s.pendingPush = false; fs.writeFileSync(판.상태, JSON.stringify(s));
  let 게시부름 = 0;
  const g = 가짜([[]]);
  r = await 승인.받기({ ...정본일반(판, { _게시: { 종류: '일반', 장부올리기: async () => { 게시부름++; return { 결과: '올림' }; } }, _원격장부읽기: () => '' }), fetchImpl: g.fetchImpl });
  assert.equal(게시부름, 0, '이번 회차는 게시를 실행하지 않았다');
  assert.equal(r.게시, undefined);
  assert.deepEqual(r.확정.확인, [{ 묶음: 'ga5r', 결과: '대기' }], JSON.stringify(r));
  assert.ok(!g.호출.some((c) => c.method === 'sendMessage'), '확정 답장을 보내지 않는다');
  assert.ok(상태(판).items[it.token].pendingConfirm, 'pendingConfirm은 남는다');
  // 대조군: 원격(origin) 장부에 내 기록이 보이면 확정한다
  const h = 가짜([[]]);
  r = await 승인.받기({ ...정본일반(판, { _원격장부읽기: () => fs.readFileSync(판.장부, 'utf8') }), fetchImpl: h.fetchImpl });
  assert.deepEqual(r.확정.확인, [{ 묶음: 'ga5r', 결과: '확정', 판정: '승인' }], JSON.stringify(r));
});

test('(R2 PC GA4) 채널 칸 없이 텔레그램으로 보낸 옛 시안은 운영 기본 채널이 workspace여도 기다리기가 텔레그램으로 받는다', async (t) => {
  const 판 = 판짜기(t);
  const it = await 보내둠(판, 'old-tg');
  // 전환 전 항목 흉내 — channel 칸을 지운다(message_id · chat_id는 남는다)
  const s = 상태(판); delete s.items[it.token].channel; fs.writeFileSync(판.상태, JSON.stringify(s));
  assert.equal(상태(판).items[it.token].channel, undefined); assert.ok(상태(판).items[it.token].message_id);
  const f = 가짜([[버튼(1400, 'cb-old', it, 'ok')]]);
  const r = await 승인.기다리기({ 묶음: 'old-tg', 장부: 판.장부, env: { ...판.env, SYNK_OPS_APPROVAL_CHANNEL: 'workspace' }, fetchImpl: f.fetchImpl, 초: 3, 간격: 0.05 });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.status, 'approved');
  assert.ok(f.이름들().includes('getUpdates'), '텔레그램 받기를 불렀다');
});
