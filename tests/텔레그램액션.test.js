'use strict';
// 공용 텔레그램 승인 액션 버스(tools/lib/텔레그램액션.js · 2026-12-06) — 설계 docs/설계_자동화_3대파이프라인_20261206.md 2절(CA4 · CA5 · CA6 · CA8).
//   실제 텔레그램에는 보내지 않는다(가짜 fetchImpl). 운영 state · 정본 장부는 건드리지 않는다(임시 폴더 + 임시 LOCALAPPDATA).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 액션 = require('../tools/lib/텔레그램액션.js');
const 승인 = require('../tools/시안승인.js');
const 장부도구 = require('../tools/고르심장부.js');

const 나 = 9990001;   // 가짜 chat_id — 실제 운영 대상 ID는 시험에 적지 않는다
const 대상 = `telegram:${나}`;
const 토큰 = `123456789:${'A'.repeat(32)}`;
const 운영토큰 = `444444444:${'P'.repeat(32)}`;

const 깃위치변수 = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR'];
function 격리깃env(더 = {}) {
  const e = { ...process.env };
  for (const k of Object.keys(e)) if (/^git_/i.test(k)) delete e[k];
  return Object.assign(e, 더);
}
const 시험깃설정 = Object.freeze({
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(os.tmpdir(), 'synk-ops-test-no-global-config'), GIT_TERMINAL_PROMPT: '0',
  GIT_AUTHOR_NAME: '시험', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: '시험', GIT_COMMITTER_EMAIL: 'test@example.invalid',
});

/** 임시 판 — 액션 state(별도 격리 경로) · 시안 state · 시안 장부 · 시험 봇 설정 파일 · 운영 설정 흉내(telegram.env, 다른 토큰) */
function 판짜기(t, { 허용 = String(나) } = {}) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-actions-'));
  if (t) t.after(() => fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5 }));
  const 로컬 = path.join(폴더, 'local');
  fs.mkdirSync(path.join(로컬, 'synk'), { recursive: true });
  fs.writeFileSync(path.join(로컬, 'synk', 'telegram.env'), `TELEGRAM_BOT_TOKEN=${운영토큰}\nTELEGRAM_ALLOWED_USERS=${나}\n`);
  const 시험설정 = path.join(폴더, 'test-telegram.env');
  fs.writeFileSync(시험설정, `TELEGRAM_BOT_TOKEN=${토큰}\nTELEGRAM_ALLOWED_USERS=${허용}\n`);
  const 액션상태 = path.join(폴더, 'ta', 'state.json');
  const 시안상태 = path.join(폴더, 'pa', 'state.json');
  const env = {
    SYNK_TELEGRAM_BOT_TOKEN: 토큰, SYNK_TELEGRAM_ALLOWED_USERS: 허용, SYNK_TELEGRAM_ENV: 시험설정, LOCALAPPDATA: 로컬,
    SYNK_TELEGRAM_ACTIONS_STATE: 액션상태, SYNK_PREVIEW_APPROVAL_STATE: 시안상태,
  };
  return { 폴더, 로컬, env, 액션상태, 시안상태, 장부: path.join(폴더, '고르심.jsonl') };
}

const 응답 = (status, data) => ({ ok: status >= 200 && status < 300, status, json: async () => data });
let 다음 = 30000;
function 가짜(큐 = [], 바꿈 = {}) {
  const 호출 = [];
  // 실제 텔레그램처럼 확인되지 않은 업데이트는 서버에 남는다(GB4) — offset으로 확인(update_id < offset)한 건만 지우고,
  // 부를 때마다 큐의 다음 묶음을 더해 아직 확인되지 않은 건을 모두 다시 돌려준다
  let 남은 = [];
  const fetchImpl = async (url, init) => {
    const method = String(url).split('/').pop();
    assert.equal(init.redirect, 'error');
    let body;
    if (init.body instanceof FormData) body = Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : { 파일: v.name }]));
    else body = JSON.parse(init.body);
    호출.push({ method, body });
    if (바꿈[method]) { const r = await 바꿈[method](body, 호출, init); if (r) return r; }
    // 실제 getUpdates처럼 offset을 존중한다 — update_id >= offset만 돌려준다(GB8)
    if (method === 'getUpdates') {
      if (body.offset !== undefined) 남은 = 남은.filter((u) => u.update_id >= body.offset);
      for (const u of 큐.shift() || []) if (!남은.some((x) => x.update_id === u.update_id)) 남은.push(u);
      return 응답(200, { ok: true, result: 남은.filter((u) => body.offset === undefined || u.update_id >= body.offset) });
    }
    if (method.startsWith('send')) return 응답(200, { ok: true, result: { message_id: 다음++ } });
    return 응답(200, { ok: true, result: true });
  };
  return { fetchImpl, 호출, 이름들: () => 호출.map((c) => c.method) };
}

const 액션버튼 = (update_id, id, 항목, 끝, { chat = 나, from = 나, type = 'private', message_id = 항목.message_id } = {}) => ({
  update_id, callback_query: { id: String(id), from: { id: from }, data: `act:${항목.token}:${끝}`, message: { message_id, chat: { id: chat, type } } },
});
const 시안버튼 = (update_id, id, 항목, 끝) => ({
  update_id, callback_query: { id: String(id), from: { id: 나 }, data: `ap:${항목.token}:${끝}`, message: { message_id: 항목.message_id, chat: { id: 나, type: 'private' } } },
});

const 읽기 = (파일) => JSON.parse(fs.readFileSync(파일, 'utf8'));
const 항목 = (판, token) => 읽기(판.액션상태).items[token];
function 상태고치기(파일, 고침) { const s = 읽기(파일); 고침(s); fs.writeFileSync(파일, JSON.stringify(s)); }

async function 보내둠(판, 더 = {}) {
  const f = 더.f || 가짜();
  const r = await 액션.보내기({ kind: 'server-patch', refId: 'p-1', fingerprint: 'fp-1', text: '서버 패치 3건을 반영할까요?', 대상, env: 판.env, fetchImpl: f.fetchImpl, ...더.값 });
  assert.equal(r.ok, true, JSON.stringify(r));
  return { r, f, it: 항목(판, r.token) };
}
const 수신 = (판, u, f, 더 = {}) => 액션.콜백수신(u, require('../tools/lib/텔레그램시안.js').설정읽기(판.env), { env: 판.env, fetchImpl: f.fetchImpl, ...더 });

// ── 격리 · 보안 ──────────────────────────────────────────────────────────────

test('1. 격리 — 저장소 안 state · 운영 폴더 안 별도 state · 운영 state 별칭 정션은 코드 2, 저장소 밖 별도 경로는 격리 모드', async (t) => {
  const 판 = 판짜기(t);
  const 저장소안 = path.join(__dirname, '..', '.tmp', 'actions-test', 'state.json');
  let r = 액션.격리판정({ env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: 저장소안 } });
  assert.equal(r.ok, false); assert.equal(r.코드, 2); assert.match(r.error, /저장소 안/);
  const f = 가짜();
  r = await 액션.보내기({ kind: 'reels-dm', refId: 'r1', fingerprint: 'f', text: '글', 대상, env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: 저장소안 }, fetchImpl: f.fetchImpl });
  assert.equal(r.코드, 2); assert.equal(f.호출.length, 0);
  assert.equal(fs.existsSync(path.dirname(저장소안)), false, '저장소 안에 아무것도 만들지 않는다');
  r = 액션.실행클레임('aaaaaaaaaa', { kind: 'reels-dm', refId: 'r1', fingerprint: 'f', env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: 저장소안 } });
  assert.equal(r.코드, 2);
  assert.equal(액션.대기있음({ env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: 저장소안 } }), false);

  // 운영 기본 폴더(%LOCALAPPDATA%\synk\telegram-actions) 안의 별도 state
  const 운영폴더 = path.dirname(액션.기본상태경로({ LOCALAPPDATA: 판.로컬 }));
  r = 액션.격리판정({ env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: path.join(운영폴더, 'other.json') } });
  assert.equal(r.코드, 2); assert.match(r.error, /운영 상태 폴더/);
  // 운영 기본 경로 그대로면 운영(비격리)
  r = 액션.격리판정({ env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: undefined } });
  assert.equal(r.ok, true); assert.equal(r.격리, false);
  // 저장소 밖 별도 경로는 격리
  r = 액션.격리판정({ env: 판.env });
  assert.equal(r.ok, true); assert.equal(r.격리, true);

  // 운영 폴더를 가리키는 정션 아래 state.json — 별칭(코드 2)
  fs.mkdirSync(운영폴더, { recursive: true });
  const 정션 = path.join(판.폴더, '별칭');
  let 만듦 = true;
  try { fs.symlinkSync(운영폴더, 정션, 'junction'); } catch { 만듦 = false; }
  if (만듦) {
    r = 액션.격리판정({ env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: path.join(정션, 'state.json') } });
    assert.equal(r.코드, 2, JSON.stringify(r)); assert.match(r.error, /별칭/);
    r = 액션.격리판정({ env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: path.join(정션, 'x.json') } });
    assert.equal(r.코드, 2); assert.match(r.error, /운영 상태 폴더/);
  }
});

test('2. 시험 자리 · 격리 모드는 운영 봇 토큰이면 코드 2 — 다른 시험 토큰이나 fetchImpl 주입만 허용', async (t) => {
  const 판 = 판짜기(t);
  const 운영같음 = { ...판.env, SYNK_TELEGRAM_BOT_TOKEN: 운영토큰, SYNK_TELEGRAM_ENV: undefined };
  const 판정 = 액션.격리판정({ env: 운영같음 });
  assert.equal(판정.격리, true);
  const r = 액션.격리망검사(판정, 운영같음);
  assert.equal(r.코드, 2); assert.match(r.error, /운영 봇 토큰/);
  assert.equal(액션.격리망검사(판정, 판.env), null, '운영과 다른 시험 토큰은 허용');
  assert.equal(액션.격리망검사(판정, 운영같음, async () => 응답(200, {})), null, 'fetchImpl을 주입하면 허용');
  // 시험 자리(NODE_TEST_CONTEXT)에서는 운영 기본 state(비격리)라도 운영 봇 토큰이면 거절한다
  assert.ok(process.env.NODE_TEST_CONTEXT, 'node --test 자식으로 돈다');
  const 운영판 = 액션.격리판정({ env: { ...운영같음, SYNK_TELEGRAM_ACTIONS_STATE: undefined } });
  assert.equal(운영판.격리, false);
  assert.equal(액션.격리망검사(운영판, 운영같음).코드, 2);
  // 보내기 전체 경로 — 운영 토큰이면 네트워크 전에 거절하고 state도 만들지 않는다
  const s = await 액션.보내기({ kind: 'server-patch', refId: 'x', fingerprint: 'y', text: '글', 대상, env: 운영같음 });
  assert.equal(s.코드, 2); assert.equal(fs.existsSync(판.액션상태), false);
});

test('3. 콜백 — 허용 밖 사용자 · 그룹 채팅 · 다른 chat_id · (chat_id, message_id) 불일치는 무시하고 state를 바꾸지 않는다', async (t) => {
  const 둘째 = 9990002;
  const 판 = 판짜기(t, { 허용: `${나},${둘째}` });
  const { it } = await 보내둠(판);
  const f = 가짜();
  assert.deepEqual(await 수신(판, 액션버튼(1, 'c1', it, 'ok', { from: 1234567 }), f), { 무시: '허용 밖' });
  assert.deepEqual(await 수신(판, 액션버튼(2, 'c2', it, 'ok', { type: 'group' }), f), { 무시: '허용 밖' });
  assert.deepEqual(await 수신(판, 액션버튼(3, 'c3', it, 'ok', { message_id: it.message_id + 99 }), f), { 무시: '등록 안 된 메시지' });
  // 허용된 다른 사용자의 개인 채팅(다른 chat_id)에서 같은 message_id로 누른 버튼 — 등록된 (chat_id, message_id)가 아니다(GB6)
  assert.deepEqual(await 수신(판, 액션버튼(5, 'c5', it, 'ok', { chat: 둘째, from: 둘째 }), f), { 무시: '등록 안 된 메시지' });
  // 허용 밖 채팅(chat_id)에서 허용 사용자가 누른 버튼
  assert.deepEqual(await 수신(판, 액션버튼(6, 'c6', it, 'ok', { chat: 1234567 }), f), { 무시: '허용 밖' });
  assert.deepEqual(await 수신(판, { update_id: 4, callback_query: { id: 'c4', from: { id: 나 }, data: `act:${it.token}:maybe`, message: { message_id: it.message_id, chat: { id: 나, type: 'private' } } } }, f), { 무시: '모르는 버튼' });
  assert.equal(항목(판, it.token).status, 'pending');
  assert.equal(f.호출.length, 0);
});

test('4. callback_data는 act:<10자 hex>:ok|no이고 64바이트를 넘지 않는다', async (t) => {
  const 판 = 판짜기(t);
  const { f, r } = await 보내둠(판, { 값: { okLabel: '반영', noLabel: '보류' } });
  const 보냄 = f.호출.find((c) => c.method === 'sendMessage');
  const 줄 = 보냄.body.reply_markup.inline_keyboard[0];
  assert.deepEqual(줄.map((x) => x.callback_data), [`act:${r.token}:ok`, `act:${r.token}:no`]);
  assert.deepEqual(줄.map((x) => x.text), ['반영', '보류']);
  assert.match(r.token, /^[0-9a-f]{10}$/);
  for (const x of 줄) assert.ok(Buffer.byteLength(x.callback_data) <= 64);
  assert.equal(항목(판, r.token).chat_id, String(나));
});

// ── 멱등 발송 ────────────────────────────────────────────────────────────────

test('5. 멱등 발송(CA4) — 같은 (kind, refId, fingerprint)는 pending · rejected · done · needs_reconciliation에서 다시 보내지 않는다', async (t) => {
  const 판 = 판짜기(t);
  const { r, it } = await 보내둠(판);
  const f = 가짜();
  const 다시 = () => 액션.보내기({ kind: 'server-patch', refId: 'p-1', fingerprint: 'fp-1', text: '서버 패치', 대상, env: 판.env, fetchImpl: f.fetchImpl });
  let d = await 다시();
  assert.equal(d.ok, true); assert.equal(d.duplicate, true); assert.equal(d.token, r.token); assert.equal(d.status, 'pending'); assert.equal(d.item.token, r.token);
  for (const 상태값 of ['rejected', 'done', 'needs_reconciliation', 'done_rejected', 'failed', 'approved', 'executing']) {
    상태고치기(판.액션상태, (s) => { s.items[r.token].status = 상태값; });
    d = await 다시();
    assert.equal(d.duplicate, true, 상태값); assert.equal(d.status, 상태값);
  }
  assert.equal(f.호출.length, 0, '중복은 네트워크 0회');
  assert.equal(Object.keys(읽기(판.액션상태).items).length, 1);
  // superseded만 새로 보낸다
  상태고치기(판.액션상태, (s) => { s.items[r.token].status = 'superseded'; });
  d = await 다시();
  assert.equal(d.ok, true); assert.equal(d.duplicate, undefined); assert.notEqual(d.token, it.token);
  // kind 검증
  const 틀림 = await 액션.보내기({ kind: 'mail', refId: 'a', fingerprint: 'b', text: 'c', 대상, env: 판.env, fetchImpl: f.fetchImpl });
  assert.equal(틀림.ok, false); assert.match(틀림.error, /kind/);
});

test('6. 새 fingerprint는 새로 보내고 같은 (kind, refId)의 이전 pending을 superseded로 바꾼 뒤 이전 버튼을 지운다', async (t) => {
  const 판 = 판짜기(t);
  const { it: 앞 } = await 보내둠(판);
  const f = 가짜();
  const r = await 액션.보내기({ kind: 'server-patch', refId: 'p-1', fingerprint: 'fp-2', text: '새 판', 대상, env: 판.env, fetchImpl: f.fetchImpl });
  assert.equal(r.ok, true); assert.equal(r.status, 'pending'); assert.deepEqual(r.superseded, [앞.token]);
  assert.equal(항목(판, 앞.token).status, 'superseded');
  assert.equal(항목(판, r.token).status, 'pending');
  const 지움 = f.호출.find((c) => c.method === 'editMessageReplyMarkup');
  assert.equal(지움.body.message_id, 앞.message_id);
  // 다른 refId는 건드리지 않는다
  const 다른 = await 액션.보내기({ kind: 'server-patch', refId: 'p-2', fingerprint: 'fp-2', text: '다른 패치', 대상, env: 판.env, fetchImpl: f.fetchImpl });
  assert.deepEqual(다른.superseded, []);
  assert.equal(항목(판, r.token).status, 'pending');
});

test('7. 늦게 돌아온 옛 발송은 자신을 superseded로 두고 자기 버튼을 지운다', async (t) => {
  const 판 = 판짜기(t);
  // 확정적 게이트(CB3) — 옛 발송이 sendMessage에 도착했음을 알린 뒤에만 새 발송을 시작한다(시간 슬립 없음)
  let 풀기; const 막힘 = new Promise((res) => { 풀기 = res; });
  let 도착알림; const 도착 = new Promise((res) => { 도착알림 = res; });
  let 첫 = true;
  const 느림 = 가짜([], { sendMessage: async () => { if (첫) { 첫 = false; 도착알림(); await 막힘; } return null; } });
  const 옛약속 = 액션.보내기({ kind: 'reels-dm', refId: 'r-9', fingerprint: 'old', text: '옛', 대상, env: 판.env, fetchImpl: 느림.fetchImpl });
  await 도착;
  assert.equal(Object.values(읽기(판.액션상태).items)[0].status, 'sending', '옛 발송은 예약(sending)된 채 응답을 기다린다');
  const 새 = await 액션.보내기({ kind: 'reels-dm', refId: 'r-9', fingerprint: 'new', text: '새', 대상, env: 판.env, fetchImpl: 가짜().fetchImpl });
  assert.equal(새.status, 'pending');
  풀기();
  const 옛 = await 옛약속;
  assert.equal(옛.ok, true); assert.equal(옛.status, 'superseded'); assert.equal(옛.내버튼지움, true);
  assert.equal(항목(판, 옛.token).status, 'superseded');
  assert.equal(항목(판, 새.token).status, 'pending', '새 요청은 그대로');
  assert.ok(느림.호출.some((c) => c.method === 'editMessageReplyMarkup' && c.body.message_id === 옛.message_id));
});

test('8. 발송 실패 — 4xx · not-started는 예약을 지우고, 5xx · 시간 초과(uncertain)는 sending으로 5분 유예 · 24시간 복구 창에 둔다', async (t) => {
  const 판 = 판짜기(t);
  const 보내 = (f, 더 = {}) => 액션.보내기({ kind: 'sales-followup', refId: 's-1', fingerprint: 'v1', text: '팔로업', 대상, env: 판.env, fetchImpl: f.fetchImpl, ...더 });
  let r = await 보내(가짜([], { sendMessage: async () => 응답(400, { ok: false, description: 'Bad Request: chat not found' }) }));
  assert.equal(r.ok, false); assert.equal(r.delivery, 'failed');
  assert.deepEqual(읽기(판.액션상태).items, {}, '4xx는 예약 삭제');
  r = await 보내(가짜(), { 대상: 'telegram:1234567' });
  assert.equal(r.delivery, 'not-started'); assert.deepEqual(읽기(판.액션상태).items, {});

  r = await 보내(가짜([], { sendMessage: async () => 응답(502, { ok: false, description: 'Bad Gateway' }) }));
  assert.equal(r.ok, false); assert.equal(r.delivery, 'uncertain');
  assert.equal(항목(판, r.token).status, 'sending', '5xx는 sending으로 남긴다');
  // 유예 안에는 중복으로 막는다(이미 갔을 수 있다)
  const f = 가짜();
  const d = await 보내(f);
  assert.equal(d.duplicate, true); assert.equal(d.status, 'sending'); assert.equal(f.호출.length, 0);
  assert.equal(액션.대기있음({ env: 판.env }), true, '유예 중 sending은 받을 일');
  // 5분이 지나면 같은 fingerprint를 다시 보낼 수 있다 — 옛 sending은 24시간 복구 창 동안 남아 대기로 본다(GC4 · CB1 · CC1)
  상태고치기(판.액션상태, (s) => { s.items[r.token].sentAt = new Date(Date.now() - 6 * 60_000).toISOString(); });
  assert.equal(액션.대기있음({ env: 판.env }), true, '유예가 지나도 24시간 안의 sending은 받을 일(실제 클릭으로 복구)');
  const 새 = await 보내(f);
  assert.equal(새.ok, true); assert.equal(새.duplicate, undefined); assert.notEqual(새.token, r.token);
  assert.equal(항목(판, r.token).status, 'sending', '옛 sending은 24시간 복구 창 동안 남긴다');
  assert.equal(항목(판, 새.token).status, 'pending');
  // 24시간이 지나면 대기에서 빠지고 다음 보내기가 정리한다
  상태고치기(판.액션상태, (s) => { s.items[새.token].status = 'done'; s.items[r.token].sentAt = new Date(Date.now() - 25 * 3600_000).toISOString(); });
  assert.equal(액션.대기있음({ env: 판.env }), false, '24시간이 지난 sending은 받을 일이 아니다');
  assert.equal(액션.발송복구창ms, 24 * 3600_000);
  await 보내(가짜(), { refId: 's-2' });
  assert.equal(항목(판, r.token), undefined, '24시간이 지난 sending은 지웠다');

  // 실제 fetch 시간 초과 예외(GB6) — fetch가 TimeoutError로 거절하면 보냈는지 모르므로 uncertain · sending으로 남긴다
  const 시간초과 = 가짜([], { sendMessage: async () => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError'); } });
  const 늦음 = await 보내(시간초과, { refId: 's-3' });
  assert.equal(늦음.ok, false); assert.equal(늦음.delivery, 'uncertain', JSON.stringify(늦음)); assert.match(늦음.error, /시간 초과/);
  assert.equal(항목(판, 늦음.token).status, 'sending');
  // AbortSignal.timeout이 실제로 발화하는 경우 — 신호가 끊길 때까지 기다리는 fetch. 받은 신호가 진짜 AbortSignal이고
  // 시간이 지나 abort 이벤트가 실제로 발화했는지(aborted · TimeoutError)를 따로 단언한다(CB2)
  let 받은신호 = null; let 발화 = 0; let 발화때aborted = null;
  const 진짜 = 가짜([], { sendMessage: (body, 호출, init) => new Promise((_, 거절) => {
    받은신호 = init.signal;
    assert.equal(init.signal.aborted, false, '부를 때는 아직 끊기지 않았다');
    init.signal.addEventListener('abort', () => { 발화++; 발화때aborted = init.signal.aborted; 거절(init.signal.reason); });
  }) });
  const 원시안보내기 = require('../tools/lib/텔레그램시안.js').시안보내기;
  const tg모듈 = require('../tools/lib/텔레그램시안.js');
  tg모듈.시안보내기 = (받는곳, o) => 원시안보내기(받는곳, { ...o, timeout: 30 });
  t.after(() => { tg모듈.시안보내기 = 원시안보내기; });
  const 끊김 = await 보내(진짜, { refId: 's-4' });
  tg모듈.시안보내기 = 원시안보내기;
  assert.equal(끊김.delivery, 'uncertain', JSON.stringify(끊김)); assert.equal(항목(판, 끊김.token).status, 'sending');
  assert.ok(받은신호 instanceof AbortSignal, 'fetch가 받은 signal은 실제 AbortSignal이다');
  assert.equal(받은신호.aborted, true, '시간 초과로 끊겼다');
  assert.equal(발화, 1, 'abort 이벤트가 실제로 한 번 발화했다');
  assert.equal(발화때aborted, true);
  assert.equal(받은신호.reason?.name, 'TimeoutError', 'AbortSignal.timeout이 낸 TimeoutError');
});

// ── 수신 ─────────────────────────────────────────────────────────────────────

test('9. 콜백수신 — ok는 approved, no는 rejected로 원자 저장 · 응답 · 버튼 제거 · 접수 답장, 중복 · 처리된 요청은 다시 바꾸지 않는다', async (t) => {
  const 판 = 판짜기(t);
  const { it } = await 보내둠(판);
  const f = 가짜();
  const r = await 수신(판, 액션버튼(10, 'cb-ok', it, 'ok'), f);
  assert.deepEqual(r, { 키: 'cb:cb-ok', token: it.token, kind: 'server-patch', refId: 'p-1', 결정: 'approved' });
  const 뒤 = 항목(판, it.token);
  assert.equal(뒤.status, 'approved'); assert.ok(뒤.decidedAt); assert.equal(뒤.callbackKey, 'cb:cb-ok');
  assert.deepEqual(f.이름들(), ['answerCallbackQuery', 'editMessageReplyMarkup', 'sendMessage']);
  assert.equal(f.호출[0].body.text, '승인 접수했어요, 곧 처리할게요');
  assert.equal(f.호출[2].body.reply_parameters.message_id, it.message_id);
  // 같은 콜백 다시 — 중복 무시, 네트워크 0회
  const g = 가짜();
  assert.equal((await 수신(판, 액션버튼(10, 'cb-ok', it, 'ok'), g)).무시, '처리함'); assert.equal(g.호출.length, 0);
  // 다른 콜백(no) — 이미 처리된 요청
  const h = 가짜();
  const 늦음 = await 수신(판, 액션버튼(11, 'cb-no', it, 'no'), h);
  assert.equal(늦음.무시, '이미 approved');
  assert.deepEqual(h.이름들(), ['answerCallbackQuery']); assert.equal(h.호출[0].body.text, '이미 처리된 요청이에요');
  assert.equal(항목(판, it.token).status, 'approved');
  // 거절
  const { it: it2 } = await 보내둠(판, { 값: { refId: 'p-2' } });
  const k = 가짜();
  assert.equal((await 수신(판, 액션버튼(12, 'cb-no2', it2, 'no'), k)).결정, 'rejected');
  assert.equal(k.호출[0].body.text, '건너뛰기로 기록했어요');
});

test('10. 콜백수신 — 발송 확정 전(sending) 클릭은 보류, 꺼짐이면 무시', async (t) => {
  const 판 = 판짜기(t);
  fs.mkdirSync(path.dirname(판.액션상태), { recursive: true });
  fs.writeFileSync(판.액션상태, JSON.stringify({ items: { abcdef0123: { token: 'abcdef0123', kind: 'reels-dm', refId: 'r', fingerprint: 'f', chat_id: String(나), status: 'sending', sentAt: new Date().toISOString() } } }));
  const f = 가짜();
  assert.deepEqual(await 수신(판, 액션버튼(20, 'cb-s', { token: 'abcdef0123', message_id: 777 }, 'ok'), f), { 보류: '발송 확정 전' });
  assert.equal(f.호출.length, 0);
  const 끔 = await 액션.콜백수신(액션버튼(21, 'cb-s2', { token: 'abcdef0123', message_id: 777 }, 'ok'), null, { env: { ...판.env, SYNK_TELEGRAM_ACTIONS_ENABLED: 'off' }, fetchImpl: f.fetchImpl });
  assert.equal(끔.무시, 'SYNK_TELEGRAM_ACTIONS_ENABLED=off');
});

// ── 상태 기계 ────────────────────────────────────────────────────────────────

test('11. 실행클레임 — approved에서 (kind, refId, fingerprint)가 맞을 때 한 번만 성공하고 다시는 거절한다', async (t) => {
  const 판 = 판짜기(t);
  const { it } = await 보내둠(판);
  const 열쇠 = { kind: 'server-patch', refId: 'p-1', fingerprint: 'fp-1', env: 판.env };
  assert.equal(액션.실행클레임(it.token, 열쇠).ok, false, 'pending은 클레임하지 않는다');
  await 수신(판, 액션버튼(30, 'cb-30', it, 'ok'), 가짜());
  assert.deepEqual(액션.승인목록('server-patch', { env: 판.env }).map((x) => x.token), [it.token]);
  assert.deepEqual(액션.승인목록('reels-dm', { env: 판.env }), []);
  assert.equal(액션.실행클레임(it.token, { ...열쇠, fingerprint: 'fp-x' }).ok, false, 'fingerprint가 다르면 거절');
  const c = 액션.실행클레임(it.token, 열쇠);
  assert.equal(c.ok, true); assert.match(c.execId, /^[0-9a-f-]{36}$/); assert.equal(c.item.status, 'executing');
  const 둘째 = 액션.실행클레임(it.token, 열쇠);
  assert.equal(둘째.ok, false); assert.equal(둘째.status, 'executing');
  assert.deepEqual(액션.승인목록('server-patch', { env: 판.env }), []);
  // 다른 execId로는 마감하지 못한다
  assert.equal((await 액션.실행완료(it.token, { execId: 'x', status: 'done', env: 판.env })).ok, false);
  assert.equal((await 액션.실행완료(it.token, { execId: c.execId, status: 'done_rejected', env: 판.env })).ok, false, '승인 실행은 done_rejected로 끝나지 않는다');
  const 끝 = await 액션.실행완료(it.token, { execId: c.execId, status: 'done', summary: '패치 3건 반영', env: 판.env });
  assert.equal(끝.ok, true); assert.equal(항목(판, it.token).status, 'done'); assert.equal(항목(판, it.token).result.summary, '패치 3건 반영');
  assert.equal((await 액션.실행완료(it.token, { execId: c.execId, status: 'done', env: 판.env })).ok, false, '이미 마감');
  assert.equal(액션.상태조회(it.token, { env: 판.env }).status, 'done');
});

test('12. 거절클레임 — rejected에서 한 번만 executing_reject로 가고 done_rejected로 마감한다', async (t) => {
  const 판 = 판짜기(t);
  const { it } = await 보내둠(판, { 값: { kind: 'reels-dm', refId: 'r-1', fingerprint: 'f-1' } });
  await 수신(판, 액션버튼(40, 'cb-40', it, 'no'), 가짜());
  assert.deepEqual(액션.거절목록('reels-dm', { env: 판.env }).map((x) => x.token), [it.token]);
  const 열쇠 = { kind: 'reels-dm', refId: 'r-1', fingerprint: 'f-1', env: 판.env };
  assert.equal(액션.실행클레임(it.token, 열쇠).ok, false, '거절은 실행 클레임이 안 된다');
  const c = 액션.거절클레임(it.token, 열쇠);
  assert.equal(c.ok, true); assert.equal(항목(판, it.token).status, 'executing_reject');
  assert.equal(액션.거절클레임(it.token, 열쇠).ok, false, '두 회차 경합은 한 번만');
  assert.equal((await 액션.실행완료(it.token, { execId: c.execId, status: 'done', env: 판.env })).ok, false);
  assert.equal((await 액션.실행완료(it.token, { execId: c.execId, status: 'done_rejected', env: 판.env })).ok, true);
  assert.equal(항목(판, it.token).status, 'done_rejected');
});

test('13. 실행재시도 — 상한 3회 전에는 approved + nextRetryAt(그때까지 승인목록에서 빠짐), 상한이면 failed', async (t) => {
  const 판 = 판짜기(t);
  const { it } = await 보내둠(판);
  await 수신(판, 액션버튼(50, 'cb-50', it, 'ok'), 가짜());
  const 열쇠 = { kind: 'server-patch', refId: 'p-1', fingerprint: 'fp-1', env: 판.env };
  assert.equal(액션.실행재시도(it.token, { execId: 'x', env: 판.env }).ok, false, 'executing이 아니면 거절');
  for (let 차례 = 1; 차례 <= 2; 차례++) {
    const c = 액션.실행클레임(it.token, 열쇠);
    assert.equal(c.ok, true, `${차례}회 클레임`);
    const r = 액션.실행재시도(it.token, { execId: c.execId, error: `일시 오류 token=abcd1234secret${차례}`, retryDelayMs: 60_000, env: 판.env });
    assert.equal(r.ok, true); assert.equal(r.status, 'approved'); assert.equal(r.retryCount, 차례);
    const 뒤 = 항목(판, it.token);
    assert.equal(뒤.execId, undefined); assert.ok(Date.parse(뒤.nextRetryAt) > Date.now());
    assert.ok(!뒤.lastError.includes('abcd1234secret'), '오류 글의 비밀값을 가린다');
    assert.deepEqual(액션.승인목록('server-patch', { env: 판.env }), [], 'nextRetryAt 전에는 승인목록에 없다');
    assert.deepEqual(액션.승인목록('server-patch', { env: 판.env, 지금: Date.now() + 61_000 }).map((x) => x.token), [it.token]);
    상태고치기(판.액션상태, (s) => { s.items[it.token].nextRetryAt = new Date(Date.now() - 1000).toISOString(); });
  }
  const c = 액션.실행클레임(it.token, 열쇠);
  const r = 액션.실행재시도(it.token, { execId: c.execId, error: '세 번째', env: 판.env });
  assert.equal(r.status, 'failed'); assert.equal(r.retryCount, 3);
  assert.equal(항목(판, it.token).status, 'failed');
  assert.deepEqual(액션.승인목록(undefined, { env: 판.env }), []);
});

test('13-2. 실행이어받기 — 같은 열쇠의 executing · needs_reconciliation만 새 execId로 이어받고, 이어받은 실행도 실행재시도로 끝난다(12-14)', async (t) => {
  const 판 = 판짜기(t);
  const { it } = await 보내둠(판);
  await 수신(판, 액션버튼(52, 'cb-52', it, 'ok'), 가짜());
  const 열쇠 = { kind: 'server-patch', refId: 'p-1', fingerprint: 'fp-1', env: 판.env };
  assert.equal(액션.실행이어받기('0000000000', 열쇠).ok, false, '없는 토큰');
  assert.equal(액션.실행이어받기(it.token, 열쇠).ok, false, 'approved는 이어받지 않는다(클레임으로 시작)');
  상태고치기(판.액션상태, (s) => Object.assign(s.items[it.token], { status: 'needs_reconciliation', execId: 'old', nextRetryAt: new Date().toISOString() }));
  assert.equal(액션.실행이어받기(it.token, { ...열쇠, fingerprint: 'fp-다름' }).ok, false, '지문이 다르면 거절');
  const r = 액션.실행이어받기(it.token, 열쇠);
  assert.equal(r.ok, true);
  assert.notEqual(r.execId, 'old');
  const 뒤 = 항목(판, it.token);
  assert.equal(뒤.status, 'executing'); assert.equal(뒤.execId, r.execId); assert.ok(뒤.resumedAt); assert.equal(뒤.nextRetryAt, undefined);
  const 재 = 액션.실행재시도(it.token, { execId: r.execId, error: '한도', retryDelayMs: 60_000, env: 판.env });
  assert.equal(재.ok, true); assert.equal(재.status, 'approved');
  assert.equal(항목(판, it.token).resumedAt, 뒤.resumedAt, '이어받은 흔적은 남는다(다시 이어받지 않게)');
});

test('13-3. 실패다시열기 — 같은 열쇠의 failed만 approved로 다시 열고, 상한 3번에 닿으면 열지 않는다(12-14)', async (t) => {
  const 판 = 판짜기(t);
  const { it } = await 보내둠(판);
  await 수신(판, 액션버튼(53, 'cb-53', it, 'ok'), 가짜());
  const 열쇠 = { kind: 'server-patch', refId: 'p-1', fingerprint: 'fp-1', env: 판.env };
  assert.equal(액션.실패다시열기(it.token, 열쇠).ok, false, 'approved는 다시 열 것이 없다');
  for (let 차례 = 1; 차례 <= 3; 차례++) {
    상태고치기(판.액션상태, (s) => Object.assign(s.items[it.token], { status: 'failed', execId: 'old', executedAt: new Date().toISOString() }));
    assert.equal(액션.실패다시열기(it.token, { ...열쇠, fingerprint: 'fp-다름' }).ok, false, '지문이 다르면 거절');
    const r = 액션.실패다시열기(it.token, 열쇠);
    assert.equal(r.ok, true, `${차례}번째`); assert.equal(r.reopenCount, 차례);
    const 뒤 = 항목(판, it.token);
    assert.equal(뒤.status, 'approved'); assert.equal(뒤.execId, undefined); assert.equal(뒤.executedAt, undefined); assert.ok(뒤.reopenedAt);
    assert.deepEqual(액션.승인목록('server-patch', { env: 판.env }).map((x) => x.token), [it.token], '다시 연 승인은 승인목록에 다시 나온다');
  }
  상태고치기(판.액션상태, (s) => Object.assign(s.items[it.token], { status: 'failed' }));
  const 상한 = 액션.실패다시열기(it.token, 열쇠);
  assert.equal(상한.ok, false); assert.match(상한.error, /상한/);
  assert.equal(항목(판, it.token).status, 'failed');
});

test('14. 크래시 복구 — executing 45분 초과는 needs_reconciliation, executing_reject 15분 초과는 rejected로 조회 때 바뀐다', async (t) => {
  const 판 = 판짜기(t);
  const { it } = await 보내둠(판);
  const { it: it2 } = await 보내둠(판, { 값: { refId: 'p-2' } });
  await 수신(판, 액션버튼(60, 'cb-60', it, 'ok'), 가짜());
  await 수신(판, 액션버튼(61, 'cb-61', it2, 'no'), 가짜());
  const c = 액션.실행클레임(it.token, { kind: 'server-patch', refId: 'p-1', fingerprint: 'fp-1', env: 판.env });
  액션.거절클레임(it2.token, { kind: 'server-patch', refId: 'p-2', fingerprint: 'fp-1', env: 판.env });
  // 아직 한도 안 — 그대로
  assert.equal(액션.상태조회(it.token, { env: 판.env }).status, 'executing');
  상태고치기(판.액션상태, (s) => {
    s.items[it.token].execStartedAt = new Date(Date.now() - 46 * 60_000).toISOString();
    s.items[it2.token].execStartedAt = new Date(Date.now() - 16 * 60_000).toISOString();
  });
  const 목록 = 액션.목록({ env: 판.env });
  assert.equal(목록.find((x) => x.token === it.token).status, 'needs_reconciliation');
  assert.equal(목록.find((x) => x.token === it2.token).status, 'rejected');
  assert.equal(항목(판, it.token).status, 'needs_reconciliation', '복구를 저장한다');
  assert.equal(액션.실행클레임(it.token, { kind: 'server-patch', refId: 'p-1', fingerprint: 'fp-1', env: 판.env }).ok, false, '자동 재실행하지 않는다');
  assert.equal((await 액션.실행완료(it.token, { execId: c.execId, status: 'done', env: 판.env })).ok, false, '늦게 끝난 실행은 마감하지 못한다');
  assert.equal(액션.거절클레임(it2.token, { kind: 'server-patch', refId: 'p-2', fingerprint: 'fp-1', env: 판.env }).ok, true, '거절 정리는 다시 할 수 있다');
  // 같은 fingerprint는 needs_reconciliation이어도 다시 보내지 않는다
  const d = await 액션.보내기({ kind: 'server-patch', refId: 'p-1', fingerprint: 'fp-1', text: '다시', 대상, env: 판.env, fetchImpl: 가짜().fetchImpl });
  assert.equal(d.duplicate, true); assert.equal(d.status, 'needs_reconciliation');
});

test('15. 실행완료 답장 — 원래 메시지에 답장하고 비밀값을 가린다', async (t) => {
  const 판 = 판짜기(t);
  const { it } = await 보내둠(판);
  await 수신(판, 액션버튼(70, 'cb-70', it, 'ok'), 가짜());
  const c = 액션.실행클레임(it.token, { kind: 'server-patch', refId: 'p-1', fingerprint: 'fp-1', env: 판.env });
  const f = 가짜();
  const 비밀 = 'sk-abcdefghijklmnopqrstuvwx1234';
  const r = await 액션.실행완료(it.token, {
    execId: c.execId, status: 'failed', error: `실패: Bearer abcdefghijklmnop ${비밀}`,
    replyText: `반영하지 못했어요. 로그: api_key=${비밀} bot${토큰}`, fetchImpl: f.fetchImpl, env: 판.env,
  });
  assert.equal(r.ok, true); assert.equal(r.답장.ok, true);
  const 답 = f.호출.find((c2) => c2.method === 'sendMessage');
  assert.equal(답.body.reply_parameters.message_id, it.message_id);
  assert.ok(!답.body.text.includes(비밀) && !답.body.text.includes(토큰), 답.body.text);
  assert.match(답.body.text, /\[비밀값\]/);
  const 저장 = JSON.stringify(항목(판, it.token));
  assert.ok(!저장.includes(비밀) && !저장.includes('abcdefghijklmnop'), 저장);
  assert.match(액션.가리기('-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----'), /^\[비밀값\]$/);
});

test('16. 대기있음 — sending · pending만 true, approved · rejected · 끝난 항목만 있거나 꺼져 있으면 false', async (t) => {
  const 판 = 판짜기(t);
  assert.equal(액션.대기있음({ env: 판.env }), false, 'state가 없으면 false');
  const { it } = await 보내둠(판);
  assert.equal(액션.대기있음({ env: 판.env }), true);
  assert.equal(액션.대기있음({ env: { ...판.env, SYNK_TELEGRAM_ACTIONS_ENABLED: 'off' } }), false);
  await 수신(판, 액션버튼(80, 'cb-80', it, 'ok'), 가짜());
  assert.equal(액션.대기있음({ env: 판.env }), false, 'approved는 실행기가 로컬에서 읽는다 — getUpdates 0회');
  fs.writeFileSync(판.액션상태, '{깨짐');
  assert.equal(액션.대기있음({ env: 판.env }), true, '못 읽으면 수신이 오류를 알리게 넘긴다');
});

// ── 시안승인 단일 폴러 통합(CA8) ─────────────────────────────────────────────

async function 시안보내둠(판, 묶음) {
  장부도구.예측({ 묶음, 편: '시험 편', 단계: '이미지', 후보: ['A=창가 옆빛 판'], 누가: '아르곤', 고름: 'A' }, 판.장부);
  const r = await 승인.보내기({ 대상, 묶음, 장부: 판.장부, env: 판.env, fetchImpl: 가짜().fetchImpl });
  assert.equal(r.ok, true, JSON.stringify(r));
  return 읽기(판.시안상태).items[r.token];
}
const 시안받기 = (판, f, 더 = {}) => 승인.받기({ 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl, ...더 });

test('17. 한 getUpdates 배치에서 ap:와 act:를 함께 처리하고 update_id를 끝까지 전진한다', async (t) => {
  const 판 = 판짜기(t);
  const 시안 = await 시안보내둠(판, 'mix1');
  const { it } = await 보내둠(판);
  assert.equal(승인.대기있음({ env: 판.env }), true);
  const f = 가짜([[시안버튼(100, 'cb-ap', 시안, 'ok'), 액션버튼(101, 'cb-act', it, 'ok')]]);
  const r = await 시안받기(판, f);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.처리.map((x) => [x.update_id, x.판정 || x.결정]), [[100, '승인'], [101, 'approved']]);
  assert.equal(읽기(판.시안상태).items[시안.token].status, 'approved');
  assert.equal(항목(판, it.token).status, 'approved');
  assert.equal(읽기(판.시안상태).last_update_id, 101);
  assert.equal(f.이름들().filter((x) => x === 'getUpdates').length, 1, 'getUpdates는 한 번');
});

test('18. 발송 확정 전(sending) act: 클릭은 그 건부터 update_id 전진을 멈추고 다음 회차에 다시 받는다', async (t) => {
  const 판 = 판짜기(t);
  const 시안 = await 시안보내둠(판, 'mix2');
  fs.mkdirSync(path.dirname(판.액션상태), { recursive: true });
  fs.writeFileSync(판.액션상태, JSON.stringify({ items: { abcdef0123: { token: 'abcdef0123', kind: 'reels-dm', refId: 'r', fingerprint: 'f', chat_id: String(나), status: 'sending', sentAt: new Date().toISOString() } } }));
  const f = 가짜([[액션버튼(200, 'cb-s', { token: 'abcdef0123', message_id: 888 }, 'ok'), 시안버튼(201, 'cb-ap2', 시안, 'ok')]]);
  const r = await 시안받기(판, f);
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.보류, 2);
  assert.equal(읽기(판.시안상태).last_update_id, null, '전진하지 않는다');
  assert.equal(읽기(판.시안상태).items[시안.token].status, 'pending', '뒤 건도 처리하지 않는다');
  // 발송이 확정되면 다음 회차가 같은 클릭을 받는다
  상태고치기(판.액션상태, (s) => Object.assign(s.items.abcdef0123, { status: 'pending', message_id: 888 }));
  const g = 가짜([[액션버튼(200, 'cb-s', { token: 'abcdef0123', message_id: 888 }, 'ok'), 시안버튼(201, 'cb-ap2', 시안, 'ok')]]);
  const r2 = await 시안받기(판, g);
  assert.deepEqual(r2.처리.map((x) => x.update_id), [200, 201]);
  assert.equal(g.호출.find((c) => c.method === 'getUpdates').body.offset, undefined, '전진하지 않았으므로 처음부터 다시 받는다');
  // 다음 회차는 offset=202로 받는다 — 가짜 getUpdates도 offset 앞의 건은 돌려주지 않는다
  const h = 가짜([[액션버튼(200, 'cb-s', { token: 'abcdef0123', message_id: 888 }, 'ok'), 시안버튼(201, 'cb-ap2', 시안, 'ok')]]);
  const r3 = await 시안받기(판, h);
  assert.equal(h.호출.find((c) => c.method === 'getUpdates').body.offset, 202);
  assert.deepEqual(r3.처리, [], 'offset 앞의 건은 다시 처리하지 않는다');
  assert.equal(항목(판, 'abcdef0123').status, 'approved');
  assert.equal(읽기(판.시안상태).items[시안.token].status, 'approved');
});

test('19. SYNK_PREVIEW_APPROVAL_ENABLED=off면 act:만 처리하고, SYNK_TELEGRAM_ACTIONS_ENABLED=off면 ap:만 처리한다', async (t) => {
  const 판 = 판짜기(t);
  const 시안 = await 시안보내둠(판, 'mix3');
  const { it } = await 보내둠(판);
  const 시안끔 = { ...판.env, SYNK_PREVIEW_APPROVAL_ENABLED: 'off' };
  assert.equal(승인.대기있음({ env: 시안끔 }), true, '액션 대기만으로도 받는다');
  let f = 가짜([[시안버튼(300, 'cb-a', 시안, 'ok'), 액션버튼(301, 'cb-b', it, 'no')]]);
  let r = await 승인.받기({ 장부: 판.장부, env: 시안끔, fetchImpl: f.fetchImpl, 예약: true });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.처리[0].무시, '시안 승인 꺼짐'); assert.equal(r.처리[1].결정, 'rejected');
  assert.equal(읽기(판.시안상태).items[시안.token].status, 'pending');
  assert.equal(항목(판, it.token).status, 'rejected');

  const { it: it2 } = await 보내둠(판, { 값: { refId: 'p-9' } });
  const 액션끔 = { ...판.env, SYNK_TELEGRAM_ACTIONS_ENABLED: 'off' };
  f = 가짜([[시안버튼(302, 'cb-c', 시안, 'ok'), 액션버튼(303, 'cb-d', it2, 'ok')]]);
  r = await 승인.받기({ 장부: 판.장부, env: 액션끔, fetchImpl: f.fetchImpl });
  assert.equal(r.처리[0].판정, '승인'); assert.equal(r.처리[1].무시, '액션 승인 꺼짐');
  assert.equal(항목(판, it2.token).status, 'pending');
  // 둘 다 꺼지면 네트워크 0회
  const g = 가짜();
  const 둘다 = await 승인.받기({ 장부: 판.장부, env: { ...판.env, SYNK_PREVIEW_APPROVAL_ENABLED: 'off', SYNK_TELEGRAM_ACTIONS_ENABLED: 'off' }, fetchImpl: g.fetchImpl });
  assert.equal(둘다.skipped, true); assert.equal(g.호출.length, 0);
  assert.equal(승인.대기있음({ env: { ...판.env, SYNK_PREVIEW_APPROVAL_ENABLED: 'off', SYNK_TELEGRAM_ACTIONS_ENABLED: 'off' } }), false);
});

test('20. 예약받기 — 시안 대기 0건 + 액션 대기 1건이면 getUpdates를 부르고, 둘 다 없으면 네트워크 0회', async (t) => {
  const 판 = 판짜기(t);
  const g = 가짜();
  let r = await 승인.예약받기({ env: 판.env, fetchImpl: g.fetchImpl, 장부경로: 판.장부 });
  assert.deepEqual(r, { ok: true, skipped: true, 이유: '대기 없음' }); assert.equal(g.호출.length, 0);
  const { it } = await 보내둠(판);
  const f = 가짜([[액션버튼(400, 'cb-400', it, 'ok')]]);
  r = await 승인.예약받기({ env: 판.env, fetchImpl: f.fetchImpl, 장부경로: 판.장부 });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.처리[0].결정, 'approved');
  // 승인된 뒤에는 액션 대기가 없다 — 네트워크 0회
  const h = 가짜();
  r = await 승인.예약받기({ env: 판.env, fetchImpl: h.fetchImpl, 장부경로: 판.장부 });
  assert.equal(r.skipped, true); assert.equal(h.호출.length, 0);
});

test('21. 격리 시안 수신이 액션 state를 명시하지 않으면 운영(기본) 액션 state를 읽지도 쓰지도 않는다', async (t) => {
  const 판 = 판짜기(t);
  // 시험용 LOCALAPPDATA의 기본 액션 state에 pending을 둔다(운영 흉내)
  const 기본 = 액션.기본상태경로({ LOCALAPPDATA: 판.로컬 });
  const 운영env = { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: undefined };
  const 보냄 = await 액션.보내기({ kind: 'server-patch', refId: 'p-1', fingerprint: 'fp-1', text: '서버 패치', 대상, env: 운영env, fetchImpl: 가짜().fetchImpl });
  assert.equal(보냄.ok, true, JSON.stringify(보냄));
  assert.ok(fs.existsSync(기본)); assert.equal(fs.existsSync(판.액션상태), false, '별도 state에는 없다');
  const 원본 = fs.readFileSync(기본, 'utf8');
  const 기본항목 = Object.values(JSON.parse(원본).items)[0];
  assert.equal(기본항목.status, 'pending');
  // 격리 시안(별도 SYNK_PREVIEW_APPROVAL_STATE)에 액션 state 명시 없음 → 액션 대기를 보지 않는다
  assert.equal(승인.대기있음({ env: 운영env }), false);
  assert.equal(승인.액션사용인가({ env: 운영env, 격리: true }), false);
  const 시안 = await 시안보내둠({ ...판, env: 운영env }, 'iso1');
  const f = 가짜([[액션버튼(500, 'cb-500', 기본항목, 'ok'), 시안버튼(501, 'cb-501', 시안, 'ok')]]);
  const r = await 승인.받기({ 장부: 판.장부, env: 운영env, fetchImpl: f.fetchImpl });
  assert.equal(r.처리[0].무시, '액션 승인 꺼짐'); assert.equal(r.처리[1].판정, '승인');
  assert.equal(fs.readFileSync(기본, 'utf8'), 원본, '운영 액션 state 무접촉');
  // 시안을 끄면(격리 · 액션 state 미명시) 예전처럼 건너뛴다
  const g = 가짜();
  assert.deepEqual(await 승인.받기({ 장부: 판.장부, env: { ...운영env, SYNK_PREVIEW_APPROVAL_ENABLED: 'off' }, fetchImpl: g.fetchImpl }), { ok: true, skipped: true, 이유: 'SYNK_PREVIEW_APPROVAL_ENABLED=off' });
  assert.equal(g.호출.length, 0);
});

// ── 운영사본 갱신 통합 ───────────────────────────────────────────────────────

async function 운영판짜기(t) {
  const { execFileSync } = require('node:child_process');
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-actions-ops-'));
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
  return { 공용, 상태폴더, 운영: r.경로 };
}

test('22. 운영 사본 갱신 — 시안 대기 0건 + 액션 대기 1건이면 getUpdates로 act: 승인을 받고 갱신을 정상으로 마친다', async (t) => {
  const 운영도구 = require('../tools/운영사본.js');
  const 판 = 판짜기(t);
  // 운영 판 흉내 — 시안 · 액션 state 모두 시험용 LOCALAPPDATA 아래 기본 경로(운영 설정 telegram.env의 토큰은 시험 봇과 다르다)
  const 시안기본 = 승인.기본상태경로({ LOCALAPPDATA: 판.로컬 });
  const 바꿀env = {
    ...판.env, SYNK_PREVIEW_APPROVAL_STATE: 시안기본, SYNK_TELEGRAM_ACTIONS_STATE: undefined, SYNK_TELEGRAM_ENV: undefined,
    SYNK_운영사본_헤르메스: undefined, SYNK_PREVIEW_APPROVAL_ENABLED: undefined, SYNK_TELEGRAM_ACTIONS_ENABLED: undefined,
    ...시험깃설정, ...Object.fromEntries(깃위치변수.map((k) => [k, undefined])),
  };
  const 앞env = {};
  for (const [k, v] of Object.entries(바꿀env)) { 앞env[k] = process.env[k]; if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  const 앞fetch = globalThis.fetch;
  앞env.SYNK_운영사본_상태 = process.env.SYNK_운영사본_상태;
  t.after(() => { globalThis.fetch = 앞fetch; for (const [k, v] of Object.entries(앞env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  const 운 = await 운영판짜기(t);
  process.env.SYNK_운영사본_상태 = 운.상태폴더;
  const 갱신 = () => 운영도구.갱신({ 저장소: 운.공용, 상태폴더: 운.상태폴더, 실행: true, 헤르메스: () => ({ 결과: '맞음' }) });

  // 대기 0건 — 네트워크 0회
  let f = 가짜();
  globalThis.fetch = f.fetchImpl;
  let r = await 갱신();
  assert.equal(r.결과, '같음', JSON.stringify(r));
  assert.deepEqual(r.시안승인, { ok: true, skipped: true, 이유: '대기 없음' }); assert.equal(f.호출.length, 0);

  // 액션 1건 보내 둔다(운영 기본 액션 state — 시험용 LOCALAPPDATA 아래)
  const 액션기본 = 액션.기본상태경로({ LOCALAPPDATA: 판.로컬 });
  const 보냄 = await 액션.보내기({ kind: 'reels-dm', refId: 'reel-1', fingerprint: 'v1', text: '릴스 DM 연결할까요?', 대상, env: process.env, fetchImpl: 가짜().fetchImpl });
  assert.equal(보냄.ok, true, JSON.stringify(보냄));
  const it = 읽기(액션기본).items[보냄.token];
  assert.equal(승인.대기있음({ env: process.env }), true, '시안 대기 0건 + 액션 대기 1건');

  f = 가짜([[액션버튼(900, 'cb-900', it, 'ok')]]);
  globalThis.fetch = f.fetchImpl;
  r = await 갱신();
  assert.equal(r.결과, '같음', JSON.stringify(r));
  assert.equal(r.시안승인.ok, true, JSON.stringify(r.시안승인));
  assert.deepEqual(r.시안승인.처리.map((x) => [x.update_id, x.결정]), [[900, 'approved']]);
  assert.ok(f.이름들().includes('getUpdates'));
  assert.equal(읽기(액션기본).items[보냄.token].status, 'approved');
  assert.equal(운영도구.상태읽기(운.상태폴더).state, 'ok');
  // 승인 뒤에는 대기가 없다 — 다음 회차 네트워크 0회
  f = 가짜();
  globalThis.fetch = f.fetchImpl;
  r = await 갱신();
  assert.deepEqual(r.시안승인, { ok: true, skipped: true, 이유: '대기 없음' }); assert.equal(f.호출.length, 0);

  // 시험 자리에서 SYNK_TELEGRAM_ACTIONS_STATE가 실제 운영 기본(모듈 로드 때 LOCALAPPDATA)을 가리키면 받지 않는다
  process.env.SYNK_TELEGRAM_ACTIONS_STATE = 액션.기본상태경로({ LOCALAPPDATA: 앞env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local') });
  r = await 갱신();
  assert.equal(r.시안승인.skipped, true, JSON.stringify(r.시안승인)); assert.match(r.시안승인.이유, /SYNK_TELEGRAM_ACTIONS_STATE가 운영 기본 상태/);
  assert.equal(f.호출.length, 0);
});

// ── 교차 검수 반영(bus GA1 · GA2 · GA7 · GB1~GB8 · CA1~CA4) ─────────────────

function 실행중으로(판, token, 분전) {
  상태고치기(판.액션상태, (s) => Object.assign(s.items[token], { status: 'executing', execId: 'e-1', execStartedAt: new Date(Date.now() - 분전 * 60_000).toISOString() }));
}

test('23. 읽기전용 조회(GA7) — 조회 · 목록 · 승인목록 · 거절목록 · 상태조회 · 대기있음은 잠금 · 쓰기 없이 메모리에서만 만료를 적용한다', async (t) => {
  const 판 = 판짜기(t);
  const { it } = await 보내둠(판);
  await 수신(판, 액션버튼(70, 'cb-70', it, 'ok'), 가짜());
  실행중으로(판, it.token, 50);
  const { it: it2 } = await 보내둠(판, { 값: { refId: 'p-2' } });
  await 수신(판, 액션버튼(71, 'cb-71', it2, 'no'), 가짜());
  const 잠금 = 액션.잠금경로(판.액션상태);
  fs.rmSync(잠금, { force: true });
  const 원문 = fs.readFileSync(판.액션상태, 'utf8');
  const 때 = fs.statSync(판.액션상태).mtimeMs;
  const 읽 = { env: 판.env, 읽기전용: true };
  assert.equal(액션.조회(읽).items[it.token].status, 'needs_reconciliation', '만료 계산은 메모리에 적용한다');
  assert.equal(액션.상태조회(it.token, 읽).status, 'needs_reconciliation');
  assert.deepEqual(액션.목록(읽).map((x) => x.status), ['needs_reconciliation', 'rejected']);
  assert.deepEqual(액션.승인목록('server-patch', 읽), []);
  assert.deepEqual(액션.거절목록('server-patch', 읽).map((x) => x.token), [it2.token]);
  assert.equal(액션.대기있음(읽), false);
  assert.equal(액션.대기있음({ env: 판.env }), false);
  assert.equal(fs.readFileSync(판.액션상태, 'utf8'), 원문, '파일 내용 그대로');
  assert.equal(fs.statSync(판.액션상태).mtimeMs, 때, 'mtime 그대로');
  assert.equal(fs.existsSync(잠금), false, '잠금 파일도 만들지 않는다');
  // 기본(읽기전용 아님)은 예전처럼 복구를 저장한다
  액션.목록({ env: 판.env });
  assert.equal(항목(판, it.token).status, 'needs_reconciliation');
  // 파일이 없으면 빈 결과 — 폴더도 만들지 않는다
  const 없음 = path.join(판.폴더, 'none', 'state.json');
  const 없음env = { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: 없음 };
  assert.deepEqual(액션.목록({ env: 없음env, 읽기전용: true }), []);
  assert.deepEqual(액션.조회({ env: 없음env, 읽기전용: true }).items, {});
  assert.equal(fs.existsSync(path.dirname(없음)), false);
});

test('24. 격리(GB1 · GB7) — 시안 승인 state와 같은 파일 · 시안 상태 폴더 안 · 운영 액션 폴더의 하위 폴더는 코드 2', async (t) => {
  const 판 = 판짜기(t);
  // 지금 환경의 시안 state와 같은 파일
  let r = 액션.격리판정({ env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: 판.시안상태 } });
  assert.equal(r.코드, 2, JSON.stringify(r)); assert.match(r.error, /시안 승인 state/);
  // 운영 기본 시안 state와 같은 파일 · 그 폴더(preview-approval) 안쪽 하위 폴더
  const 시안기본 = 승인.기본상태경로({ LOCALAPPDATA: 판.로컬 });
  r = 액션.격리판정({ env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: 시안기본 } });
  assert.equal(r.코드, 2);
  r = 액션.격리판정({ env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: path.join(path.dirname(시안기본), 'actions.json') } });
  assert.equal(r.코드, 2); assert.match(r.error, /시안 승인 상태 폴더/);
  r = 액션.격리판정({ env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: path.join(path.dirname(시안기본), 'sub', 'state.json') } });
  assert.equal(r.코드, 2); assert.match(r.error, /시안 승인 상태 폴더/);
  // 운영 액션 폴더의 임의 하위 폴더(GB7)
  const 운영폴더 = path.dirname(액션.기본상태경로({ LOCALAPPDATA: 판.로컬 }));
  for (const 아래 of [path.join(운영폴더, 'fixture', 'state.json'), path.join(운영폴더, 'a', 'b', 'x.json')]) {
    r = 액션.격리판정({ env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: 아래 } });
    assert.equal(r.코드, 2, 아래); assert.match(r.error, /운영 상태 폴더/);
  }
  const f = 가짜();
  const s = await 액션.보내기({ kind: 'server-patch', refId: 'x', fingerprint: 'y', text: '글', 대상, env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: path.join(운영폴더, 'fixture', 'state.json') }, fetchImpl: f.fetchImpl });
  assert.equal(s.코드, 2); assert.equal(f.호출.length, 0); assert.equal(fs.existsSync(path.join(운영폴더, 'fixture')), false);
  // 운영 폴더와 이름만 비슷한 형제 폴더는 별도로 허용
  r = 액션.격리판정({ env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: path.join(`${운영폴더}-test`, 'state.json') } });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.격리, true);
});

test('25. 격리망(GB2) — SYNK_TELEGRAM_ENV가 운영 설정 파일이거나 운영 프로세스가 로드 때 받은 설정을 물려받으면 코드 2', async (t) => {
  const 판 = 판짜기(t);
  const 판정 = 액션.격리판정({ env: 판.env });
  // 운영 기본 설정 파일(telegram.env)을 SYNK_TELEGRAM_ENV로 넘기면 별도 토큰 없이 운영 설정을 쓰는 것이다
  const 운영파일 = path.join(판.로컬, 'synk', 'telegram.env');
  const 운영설정env = { ...판.env, SYNK_TELEGRAM_BOT_TOKEN: undefined, SYNK_TELEGRAM_ENV: 운영파일 };
  let r = 액션.격리망검사(판정, 운영설정env);
  assert.equal(r.코드, 2); assert.match(r.error, /운영 텔레그램 설정 파일/);
  // 시험 봇 설정 파일은 허용
  assert.equal(액션.격리망검사(판정, { ...판.env, SYNK_TELEGRAM_BOT_TOKEN: undefined }), null);

  // 운영 프로세스(시험 자리 아님)가 로드 때 SYNK_TELEGRAM_ENV로만 운영 봇을 받은 구성 — 기본 설정 파일이 없어도 물려받은 설정은 거절
  const 빈로컬 = path.join(판.폴더, 'empty-local');
  fs.mkdirSync(빈로컬, { recursive: true });
  const 운영설정 = path.join(판.폴더, 'ops-telegram.env');
  fs.writeFileSync(운영설정, `TELEGRAM_BOT_TOKEN=${운영토큰}\nTELEGRAM_ALLOWED_USERS=${나}\n`);
  const 스크립트 = `const a=require(${JSON.stringify(path.join(__dirname, '..', 'tools', 'lib', '텔레그램액션.js'))});`
    + `const 판={격리:true};const e=process.env;`
    + `console.log(JSON.stringify([a.격리망검사(판,e),a.격리망검사(판,{...e,SYNK_TELEGRAM_ENV:${JSON.stringify(판.env.SYNK_TELEGRAM_ENV)}}),a.격리망검사(판,{...e,SYNK_TELEGRAM_BOT_TOKEN:${JSON.stringify(운영토큰)}})]))`;
  const { NODE_TEST_CONTEXT: _c, SYNK_TELEGRAM_BOT_TOKEN: _b, ...밖env } = process.env;
  const 자식 = require('node:child_process').spawnSync(process.execPath, ['-e', 스크립트], {
    encoding: 'utf8', env: { ...밖env, LOCALAPPDATA: 빈로컬, HOME: 빈로컬, USERPROFILE: 빈로컬, SYNK_TELEGRAM_ENV: 운영설정 },
  });
  assert.equal(자식.status, 0, 자식.stderr);
  const [물려받음, 시험봇, 운영토큰직접] = JSON.parse(자식.stdout.trim().split(/\r?\n/).pop());
  assert.equal(물려받음.코드, 2, '로드 때 받은 운영 SYNK_TELEGRAM_ENV를 그대로 물려받으면 거절');
  assert.equal(시험봇, null, '다른 시험 봇 설정은 허용');
  assert.equal(운영토큰직접.코드, 2, '로드 때 운영 설정의 토큰을 직접 넘겨도 거절');
});

test('26. 시험 자리(GB3 · GB1 · CB2) — 상태 경로를 주지 않고 운영 기본 state를 쓰려는 호출은 코드 2, 이 PC의 실제 운영 파일은 읽지도 않는다', async (t) => {
  assert.ok(process.env.NODE_TEST_CONTEXT);
  const 판 = 판짜기(t);
  // 개발 PC의 실제 %LOCALAPPDATA%를 건드리지 않게 자식 node를 임시 LOCALAPPDATA · 홈으로 띄운다 — 그 자식 안에서는 임시 폴더가 「운영 기본」이다
  const 임시로컬 = path.join(판.폴더, 'child-local');
  const 임시홈 = path.join(판.폴더, 'child-home');
  fs.mkdirSync(임시로컬, { recursive: true }); fs.mkdirSync(임시홈, { recursive: true });
  const 운영파일 = 액션.기본상태경로({ LOCALAPPDATA: 임시로컬 });
  fs.mkdirSync(path.dirname(운영파일), { recursive: true });
  const 운영원문 = JSON.stringify({ version: 1, schema: 액션.상태스키마, items: { abcdef0123: { token: 'abcdef0123', seq: 1, kind: 'server-patch', refId: 'p', fingerprint: 'f', chat_id: String(나), message_id: 1, status: 'approved' } }, processedKeys: [], seq: 1 });
  fs.writeFileSync(운영파일, 운영원문);
  const 운영때 = fs.statSync(운영파일).mtimeMs;
  const 모듈 = path.join(__dirname, '..', 'tools', 'lib', '텔레그램액션.js');
  const 시안모듈 = path.join(__dirname, '..', 'tools', 'lib', '텔레그램시안.js');
  const 스크립트 = `const a=require(${JSON.stringify(모듈)});const tg=require(${JSON.stringify(시안모듈)});
let 부름=0;const f=async()=>{부름++;throw new Error('부르면 안 된다');};globalThis.fetch=f;
const env={...process.env};const 열쇠={kind:'server-patch',refId:'p',fingerprint:'f',env};
const 버튼={update_id:1,callback_query:{id:'c1',from:{id:${나}},data:'act:abcdef0123:ok',message:{message_id:1,chat:{id:${나},type:'private'}}}};
(async()=>{const 결과=[
 await a.보내기({...열쇠,text:'글',대상:${JSON.stringify(대상)},fetchImpl:f}),
 await a.콜백수신(버튼,tg.설정읽기(env),{env,fetchImpl:f}),
 a.실행클레임('abcdef0123',열쇠),a.거절클레임('abcdef0123',열쇠),
 a.실행재시도('abcdef0123',{execId:'x',env}),
 await a.실행완료('abcdef0123',{execId:'x',status:'done',env,fetchImpl:f}),
];let 목록오류='';try{a.목록({env});}catch(e){목록오류=String(e.message);}
console.log(JSON.stringify({경로:a.상태경로(env),로드때:a.로드때운영상태경로들(),결과:결과.map((x)=>({코드:x.코드,error:x.error})),목록오류,부름}));})();`;
  const 자식env = { ...process.env, NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 임시로컬, HOME: 임시홈, USERPROFILE: 임시홈, SYNK_TELEGRAM_BOT_TOKEN: 토큰, SYNK_TELEGRAM_ALLOWED_USERS: String(나), SYNK_TELEGRAM_ENV: 판.env.SYNK_TELEGRAM_ENV };
  for (const k of ['SYNK_TELEGRAM_ACTIONS_STATE', 'SYNK_PREVIEW_APPROVAL_STATE', 'SYNK_TELEGRAM_ACTIONS_ENABLED']) delete 자식env[k];
  const 자식 = require('node:child_process').spawnSync(process.execPath, ['-e', 스크립트], { encoding: 'utf8', env: 자식env, cwd: 판.폴더 });
  assert.equal(자식.status, 0, 자식.stderr);
  const 본 = JSON.parse(자식.stdout.trim().split(/\r?\n/).pop());
  assert.equal(본.경로, 운영파일, '자식의 기본 경로는 임시 LOCALAPPDATA 아래다');
  assert.ok(본.로드때.includes(운영파일), '자식에서는 임시 파일이 운영 기본이다');
  assert.equal(본.결과.length, 6);
  for (const r of 본.결과) { assert.equal(r.코드, 2, JSON.stringify(r)); assert.match(r.error, /실제 운영 텔레그램 액션 state/); }
  assert.match(본.목록오류, /실제 운영 텔레그램 액션 state/, '복구를 저장하는 조회도 막는다');
  assert.equal(본.부름, 0, '네트워크 0회');
  assert.equal(fs.readFileSync(운영파일, 'utf8'), 운영원문, '임시 운영 state 무접촉');
  assert.equal(fs.statSync(운영파일).mtimeMs, 운영때);
  assert.equal(fs.existsSync(액션.잠금경로(운영파일)), false, '운영 잠금 파일도 만들지 않는다');
  // 이 프로세스에서는 시험용 LOCALAPPDATA 아래 기본 경로(운영 판 흉내)를 그대로 쓸 수 있다
  const 흉내 = await 액션.보내기({ kind: 'server-patch', refId: 'p', fingerprint: 'f', text: '글', 대상, env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: undefined }, fetchImpl: 가짜().fetchImpl });
  assert.equal(흉내.ok, true, JSON.stringify(흉내));
});

test('27. 발송 응답 유실 구제(GB4 · GC4) — 유예가 지나도 24시간 안의 sending 항목의 실제 버튼 클릭은 그 메시지로 확정해 승인한다', async (t) => {
  const 판 = 판짜기(t);
  const r = await 액션.보내기({ kind: 'reels-dm', refId: 'r-1', fingerprint: 'v1', text: '연결할까요?', 대상, env: 판.env, fetchImpl: 가짜([], { sendMessage: async () => 응답(502, { ok: false, description: 'Bad Gateway' }) }).fetchImpl });
  assert.equal(r.delivery, 'uncertain');
  상태고치기(판.액션상태, (s) => { s.items[r.token].sentAt = new Date(Date.now() - 10 * 60_000).toISOString(); });
  const f = 가짜();
  const 결과 = await 수신(판, 액션버튼(90, 'cb-90', { token: r.token, message_id: 4321 }, 'ok'), f);
  assert.equal(결과.결정, 'approved', JSON.stringify(결과));
  const 뒤 = 항목(판, r.token);
  assert.equal(뒤.status, 'approved'); assert.equal(뒤.message_id, 4321); assert.equal(뒤.chat_id, String(나)); assert.ok(뒤.recoveredAt);
  assert.ok(f.이름들().includes('answerCallbackQuery'));
  // 허용 밖 · 그룹은 여전히 무시한다
  const r2 = await 액션.보내기({ kind: 'reels-dm', refId: 'r-2', fingerprint: 'v1', text: '연결?', 대상, env: 판.env, fetchImpl: 가짜([], { sendMessage: async () => 응답(502, { ok: false }) }).fetchImpl });
  상태고치기(판.액션상태, (s) => { s.items[r2.token].sentAt = new Date(Date.now() - 10 * 60_000).toISOString(); });
  assert.deepEqual(await 수신(판, 액션버튼(91, 'cb-91', { token: r2.token, message_id: 5 }, 'ok', { type: 'group' }), 가짜()), { 무시: '허용 밖' });
  assert.equal(항목(판, r2.token).status, 'sending');
  // 같은 (kind, refId)에 더 늦은 요청이 있으면 되살리지 않고 superseded로 닫고 그 버튼을 지운다
  const 옛항목 = 항목(판, r2.token);
  const 새 = await 액션.보내기({ kind: 'reels-dm', refId: 'r-2', fingerprint: 'v2', text: '새 연결?', 대상, env: 판.env, fetchImpl: 가짜().fetchImpl });
  // 옛 sending은 24시간 복구 창 동안 남는다(GC4) — 새 요청이 pending이 된 뒤에도 그대로다
  assert.deepEqual(항목(판, r2.token), 옛항목);
  assert.equal(액션.대기있음({ env: 판.env }), true);
  const g = 가짜();
  const 옛클릭 = await 수신(판, 액션버튼(92, 'cb-92', { token: r2.token, message_id: 6 }, 'ok'), g);
  assert.equal(옛클릭.결정, undefined); assert.match(옛클릭.무시, /superseded/);
  assert.equal(항목(판, r2.token).status, 'superseded');
  assert.equal(항목(판, 새.token).status, 'pending');
  assert.ok(g.호출.some((c) => c.method === 'editMessageReplyMarkup' && c.body.message_id === 6));
});

test('28. 늦은 첫 발송 응답(GB5) — 예약이 정리됐거나 더 늦은 발송이 진행 중이면 pending으로 되살리지 않는다', async (t) => {
  const 판 = 판짜기(t);
  // ① 첫 발송 중 예약이 5분 정리로 지워졌다
  const 지움 = 가짜([], { sendMessage: async () => { 상태고치기(판.액션상태, (s) => { s.items = {}; }); return null; } });
  const 첫 = await 액션.보내기({ kind: 'server-patch', refId: 'p-7', fingerprint: 'a', text: '첫', 대상, env: 판.env, fetchImpl: 지움.fetchImpl });
  assert.equal(첫.ok, true); assert.equal(첫.status, 'superseded'); assert.equal(첫.내버튼지움, true);
  assert.equal(항목(판, 첫.token).status, 'superseded');
  assert.ok(지움.호출.some((c) => c.method === 'editMessageReplyMarkup' && c.body.message_id === 첫.message_id));
  // ② 첫 발송이 늦는 사이 같은 (kind, refId)의 두 번째 발송이 예약(sending)됐다
  let 풀기; const 막힘 = new Promise((res) => { 풀기 = res; });
  let 도착알림; const 도착 = new Promise((res) => { 도착알림 = res; });
  let 처음 = true;
  const 느림 = 가짜([], { sendMessage: async () => { if (처음) { 처음 = false; 도착알림(); await 막힘; } return null; } });
  const 옛약속 = 액션.보내기({ kind: 'server-patch', refId: 'p-8', fingerprint: 'old', text: '옛', 대상, env: 판.env, fetchImpl: 느림.fetchImpl });
  await 도착;
  // 두 번째 발송도 진행 중(sending)인 상태를 만든다 — 응답 전 예약만 넣는다
  상태고치기(판.액션상태, (s) => { s.seq += 1; s.items.bbbbbbbbbb = { token: 'bbbbbbbbbb', seq: s.seq, kind: 'server-patch', refId: 'p-8', fingerprint: 'new', chat_id: String(나), status: 'sending', sentAt: new Date().toISOString() }; });
  풀기();
  const 옛 = await 옛약속;
  assert.equal(옛.status, 'superseded', JSON.stringify(옛));
  assert.equal(항목(판, 옛.token).status, 'superseded');
  assert.equal(항목(판, 'bbbbbbbbbb').status, 'sending', '진행 중인 새 발송은 건드리지 않는다');
});

test('29. 실행클레임(GB6) — nextRetryAt 전에는 재시도 대기 중으로 거절한다', async (t) => {
  const 판 = 판짜기(t);
  const { it } = await 보내둠(판);
  await 수신(판, 액션버튼(95, 'cb-95', it, 'ok'), 가짜());
  const 열쇠 = { kind: 'server-patch', refId: 'p-1', fingerprint: 'fp-1', env: 판.env };
  const c = 액션.실행클레임(it.token, 열쇠);
  액션.실행재시도(it.token, { execId: c.execId, error: '일시', retryDelayMs: 60_000, env: 판.env });
  const 이른 = 액션.실행클레임(it.token, 열쇠);
  assert.equal(이른.ok, false); assert.equal(이른.이유, '재시도 대기 중'); assert.equal(이른.status, 'approved');
  assert.equal(항목(판, it.token).status, 'approved', '상태는 그대로');
  const 뒤 = 액션.실행클레임(it.token, { ...열쇠, 지금: Date.now() + 61_000 });
  assert.equal(뒤.ok, true);
});

test('30. 시안승인 받기(GA1) — 시안이 꺼졌거나 시험 자리에서 별도 액션 state만 주고 시안 state가 운영 기본이면 코드 2, 운영 시안 state 무접촉', async (t) => {
  const 판 = 판짜기(t);
  const { it } = await 보내둠(판);
  fs.mkdirSync(path.dirname(판.시안상태), { recursive: true });
  fs.writeFileSync(판.시안상태, JSON.stringify({ items: {}, last_update_id: 7, last_update_at: new Date().toISOString() }));
  const 원문 = fs.readFileSync(판.시안상태, 'utf8');
  // _기본상태 · _기본장부로 시안 state를 운영 기본으로 흉내 낸다
  const 운영흉내 = { _기본상태: 판.시안상태, _기본장부: 판.장부, 장부: 판.장부 };
  for (const env of [{ ...판.env, SYNK_PREVIEW_APPROVAL_ENABLED: 'off' }, 판.env]) {
    const f = 가짜([[액션버튼(800, 'cb-800', it, 'ok')]]);
    const r = await 승인.받기({ ...운영흉내, env, fetchImpl: f.fetchImpl });
    assert.equal(r.ok, false); assert.equal(r.코드, 2, JSON.stringify(r)); assert.match(r.error, /운영 기본/);
    assert.equal(f.호출.length, 0, '네트워크 0회');
  }
  assert.equal(fs.readFileSync(판.시안상태, 'utf8'), 원문, '운영 시안 state의 last_update_id를 바꾸지 않는다');
  assert.equal(항목(판, it.token).status, 'pending');
});

test('31. 콜백 격리 오류 전파(GA2 · CA2) — 액션 콜백수신이 코드 2면 그 update_id부터 보류하고 받기 · CLI가 코드 2를 돌려준다', async (t) => {
  const 판 = 판짜기(t);
  const 시안 = await 시안보내둠(판, 'iso2');
  const 저장소안 = path.join(__dirname, '..', '.tmp', 'actions-test-ga2', 'state.json');
  const f = 가짜([[시안버튼(600, 'cb-600', 시안, 'ok'), 액션버튼(601, 'cb-601', { token: 'abcdef0123', message_id: 1 }, 'ok'), 시안버튼(602, 'cb-602', 시안, 'no')]]);
  const r = await 승인.받기({ 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl, 액션상태파일: 저장소안 });
  assert.equal(r.ok, false); assert.equal(r.코드, 2); assert.match(r.error, /저장소 안/);
  assert.deepEqual(r.처리.map((x) => x.update_id), [600]);
  assert.equal(읽기(판.시안상태).last_update_id, 600, '격리 오류 건부터 전진하지 않는다');
  assert.equal(fs.existsSync(path.dirname(저장소안)), false);

  // CLI — 종료 코드 2와 오류 메시지
  const 바꿀 = { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: 저장소안 };
  const 앞env = {};
  for (const [k, v] of Object.entries(바꿀)) { 앞env[k] = process.env[k]; process.env[k] = v; }
  const 앞fetch = globalThis.fetch;
  const 앞오류 = console.error; const 앞로그 = console.log;
  const 찍힘 = [];
  t.after(() => { globalThis.fetch = 앞fetch; console.error = 앞오류; console.log = 앞로그; for (const [k, v] of Object.entries(앞env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  globalThis.fetch = 가짜([[액션버튼(603, 'cb-603', { token: 'abcdef0123', message_id: 1 }, 'ok')]]).fetchImpl;
  console.error = (...a) => 찍힘.push(a.join(' ')); console.log = () => {};
  const 코드 = await 승인.main(['받기', '--장부', 판.장부]);
  console.error = 앞오류; console.log = 앞로그;
  assert.equal(코드, 2);
  assert.ok(찍힘.some((x) => /받기 실패: .*격리 규칙/.test(x)), 찍힘.join('\n'));
  assert.equal(읽기(판.시안상태).last_update_id, 600);
});

test('32. 꺼진 쪽 버튼 응답(CA1) — 시안만 꺼지면 ap:, 액션만 꺼지면 act: 버튼에 「지금은 이 승인 기능이 꺼져 있어요.」로 응답한다', async (t) => {
  const 판 = 판짜기(t);
  const 시안 = await 시안보내둠(판, 'off1');
  const { it } = await 보내둠(판);
  let f = 가짜([[시안버튼(700, 'cb-700', 시안, 'ok'), 액션버튼(701, 'cb-701', it, 'ok')]]);
  let r = await 승인.받기({ 장부: 판.장부, env: { ...판.env, SYNK_PREVIEW_APPROVAL_ENABLED: 'off' }, fetchImpl: f.fetchImpl });
  assert.equal(r.처리[0].무시, '시안 승인 꺼짐');
  assert.ok(f.호출.some((c) => c.method === 'answerCallbackQuery' && c.body.callback_query_id === 'cb-700' && c.body.text === '지금은 이 승인 기능이 꺼져 있어요.'));
  const { it: it2 } = await 보내둠(판, { 값: { refId: 'p-off' } });
  f = 가짜([[액션버튼(702, 'cb-702', it2, 'ok')]]);
  r = await 승인.받기({ 장부: 판.장부, env: { ...판.env, SYNK_TELEGRAM_ACTIONS_ENABLED: 'off' }, fetchImpl: f.fetchImpl });
  assert.equal(r.처리[0].무시, '액션 승인 꺼짐');
  assert.ok(f.호출.some((c) => c.method === 'answerCallbackQuery' && c.body.callback_query_id === 'cb-702' && c.body.text === '지금은 이 승인 기능이 꺼져 있어요.'));
  assert.equal(항목(판, it2.token).status, 'pending');
});

test('33. 액션 대기 예외(CA3) · 일반 모드 흉내 시험의 기본 액션 state 무접촉(CA4)', async (t) => {
  const 판 = 판짜기(t);
  const 원대기 = 액션.대기있음; const 원수신 = 액션.콜백수신;
  t.after(() => { 액션.대기있음 = 원대기; 액션.콜백수신 = 원수신; });
  액션.대기있음 = () => { throw new Error('깨진 액션 state'); };
  assert.equal(승인.대기있음({ env: 판.env }), true, '예외 대신 받을 일로 본다');
  const 자식 = []; const spawn = (...a) => { 자식.push(a); return { status: 0, stdout: '{"ok":true,"처리":[]}' }; };
  assert.deepEqual(승인.예약받기동기({ env: 판.env, spawn, 장부: 판.장부 }), { ok: true, 처리: [] });
  const r = await 승인.받기({ 장부: 판.장부, env: 판.env, fetchImpl: 가짜().fetchImpl, 예약: true });
  assert.equal(r.ok, true, JSON.stringify(r));

  // CA4 — _기본상태 · _기본장부로 일반 모드를 흉내 내고 액션 state를 명시하지 않으면 액션 버스를 부르지 않는다
  const 부름 = [];
  액션.대기있음 = (...a) => { 부름.push('대기있음'); return 원대기(...a); };
  액션.콜백수신 = async (...a) => { 부름.push('콜백수신'); return 원수신(...a); };
  const 모의env = { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: undefined };
  const 시안 = await 시안보내둠({ ...판, env: 모의env }, 'mock1');
  const f = 가짜([[액션버튼(750, 'cb-750', { token: 'abcdef0123', message_id: 3 }, 'ok'), 시안버튼(751, 'cb-751', 시안, 'ok')]]);
  const m = await 승인.받기({ 장부: 판.장부, env: 모의env, fetchImpl: f.fetchImpl, _기본상태: 판.시안상태, _기본장부: 판.장부, 예약: true });
  assert.equal(m.처리[0].무시, '액션 승인 꺼짐', JSON.stringify(m));
  assert.deepEqual(부름, [], '기본 액션 state를 읽지도 쓰지도 않는다');
  assert.equal(fs.existsSync(액션.기본상태경로(모의env)), false);
});

// ── 2차 교차 검수 반영(auto-3p-bus-v2: GA1 · GA2 · GA3 · GC1~GC5 · CA1 · CC2) ─────

test('34. 단일 폴러 복구(GC4 · CB1 · CC1 · GC5) — 10분 지난 sending의 실제 클릭을 예약받기가 받아 승인하고, 앞선 pending은 superseded로 닫고 버튼을 지운다', async (t) => {
  const 판 = 판짜기(t);
  // 앞선 요청(pending) 하나와 같은 (kind, refId)의 새 요청 — 새 요청은 발송 응답만 유실됐다(uncertain → sending)
  const { it: 앞 } = await 보내둠(판, { 값: { kind: 'reels-dm', refId: 'r-34', fingerprint: 'v1' } });
  const 유실 = await 액션.보내기({ kind: 'reels-dm', refId: 'r-34', fingerprint: 'v2', text: '새 판 연결할까요?', 대상, env: 판.env, fetchImpl: 가짜([], { sendMessage: async () => 응답(502, { ok: false }) }).fetchImpl });
  assert.equal(유실.delivery, 'uncertain');
  assert.equal(항목(판, 앞.token).status, 'pending', '발송이 확정되지 않았으므로 앞선 pending은 그대로');
  상태고치기(판.액션상태, (s) => { s.items[유실.token].sentAt = new Date(Date.now() - 10 * 60_000).toISOString(); s.items[앞.token].status = 'pending'; });
  // 앞선 pending을 approved로 돌려 sending만 대기로 남긴다 — 대기있음이 10분 지난 sending만으로도 true인지 본다
  상태고치기(판.액션상태, (s) => { s.items[앞.token].status = 'approved'; });
  assert.equal(액션.대기있음({ env: 판.env }), true, '10분 지난 sending도 24시간 안이면 대기');
  assert.equal(승인.대기있음({ env: 판.env }), true);
  상태고치기(판.액션상태, (s) => { s.items[앞.token].status = 'pending'; });
  // 30분 폴러(예약받기)가 실제 클릭을 받는다
  const f = 가짜([[액션버튼(3400, 'cb-3400', { token: 유실.token, message_id: 7777 }, 'ok')]]);
  const r = await 승인.예약받기({ env: 판.env, fetchImpl: f.fetchImpl, 장부경로: 판.장부 });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.처리.map((x) => [x.update_id, x.결정]), [[3400, 'approved']]);
  assert.deepEqual(r.처리[0].superseded, [앞.token]);
  const 뒤 = 항목(판, 유실.token);
  assert.equal(뒤.status, 'approved'); assert.equal(뒤.message_id, 7777); assert.ok(뒤.recoveredAt);
  assert.equal(항목(판, 앞.token).status, 'superseded', '같은 일의 앞선 승인 버튼은 닫는다(GC5)');
  assert.ok(f.호출.some((c) => c.method === 'editMessageReplyMarkup' && c.body.message_id === 앞.message_id), '앞선 버튼을 지운다');
  assert.equal(읽기(판.시안상태).last_update_id, 3400);
  // 앞선 버튼을 늦게 눌러도 승인되지 않는다
  const 늦음 = await 수신(판, 액션버튼(3401, 'cb-3401', 앞, 'ok'), 가짜());
  assert.equal(늦음.무시, '이미 superseded');
  // 24시간이 지난 sending은 클릭이 와도 복구하지 않는다
  const 옛 = await 액션.보내기({ kind: 'reels-dm', refId: 'r-35', fingerprint: 'v1', text: '연결?', 대상, env: 판.env, fetchImpl: 가짜([], { sendMessage: async () => 응답(502, { ok: false }) }).fetchImpl });
  상태고치기(판.액션상태, (s) => { s.items[옛.token].sentAt = new Date(Date.now() - 25 * 3600_000).toISOString(); });
  assert.deepEqual(await 수신(판, 액션버튼(3402, 'cb-3402', { token: 옛.token, message_id: 8888 }, 'ok'), 가짜()), { 무시: '등록 안 된 메시지' });
  assert.equal(항목(판, 옛.token).status, 'sending');
});

test('35. 액션 상태 스키마(GC1) — 시안 state · 영업 원장 · 낯선 형식은 INVALID_ACTION_STATE_SCHEMA로 거절하고 덮어쓰지 않는다', async (t) => {
  const 판 = 판짜기(t);
  fs.mkdirSync(path.dirname(판.액션상태), { recursive: true });
  const 남들 = [
    JSON.stringify({ items: {}, last_update_id: 5, last_update_at: new Date().toISOString(), processedKeys: [] }),   // 시안 state
    JSON.stringify({ entries: [], contacts: {} }),                                                                     // 영업 원장
    JSON.stringify({ items: [], seq: 0 }),                                                                              // items가 배열
    JSON.stringify({ items: null }),
    JSON.stringify([1, 2]),
    JSON.stringify({ version: 2, schema: 'synk-telegram-actions/v1', items: {} }),
    JSON.stringify({ version: 1, schema: 'other/v1', items: {} }),
    JSON.stringify({ pending: {}, items: {} }),
    JSON.stringify({ processedKeys: [] }),                                                                              // items 없음
  ];
  for (const 원문 of 남들) {
    fs.writeFileSync(판.액션상태, 원문);
    assert.throws(() => 액션.상태읽기(판.액션상태), (e) => e.code === 'INVALID_ACTION_STATE_SCHEMA', 원문);
    const f = 가짜();
    await assert.rejects(액션.보내기({ kind: 'server-patch', refId: 'x', fingerprint: 'y', text: '글', 대상, env: 판.env, fetchImpl: f.fetchImpl }), /INVALID_ACTION_STATE_SCHEMA/);
    assert.equal(f.호출.length, 0, '네트워크 0회');
    assert.throws(() => 액션.목록({ env: 판.env }), /INVALID_ACTION_STATE_SCHEMA/);
    assert.equal(액션.대기있음({ env: 판.env }), true, '못 읽으면 수신이 오류를 알린다');
    assert.equal(fs.readFileSync(판.액션상태, 'utf8'), 원문, '덮어쓰지 않는다');
  }
  // 빈 파일 · 없는 파일만 초기 상태로 시작하고, 저장은 version · schema · items를 쓴다
  fs.writeFileSync(판.액션상태, '  \n');
  assert.deepEqual(액션.상태읽기(판.액션상태), { version: 1, schema: 'synk-telegram-actions/v1', items: {}, processedKeys: [], seq: 0 });
  const { it } = await 보내둠(판);
  const 저장 = 읽기(판.액션상태);
  assert.equal(저장.version, 1); assert.equal(저장.schema, 'synk-telegram-actions/v1'); assert.equal(저장.items[it.token].status, 'pending');
  assert.deepEqual(Object.keys(저장).sort(), ['items', 'processedKeys', 'schema', 'seq', 'version']);
  // 예전 형식({ schemaVersion, items, processedKeys, seq })과 items만 있는 파일은 그대로 읽는다
  fs.writeFileSync(판.액션상태, JSON.stringify({ schemaVersion: 1, items: { a: { token: 'a', status: 'done' } }, processedKeys: ['cb:1'], seq: 3 }));
  assert.equal(액션.상태읽기(판.액션상태).seq, 3);
  // 수신 경로 — 콜백수신의 스키마 오류는 시안승인 받기에서 일시 오류(코드 1)로 보류한다(CA1)
  fs.writeFileSync(판.액션상태, 남들[0]);
  const f = 가짜([[액션버튼(3500, 'cb-3500', { token: 'abcdef0123', message_id: 1 }, 'ok')]]);
  const r = await 승인.받기({ 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl });
  assert.equal(r.ok, false); assert.equal(r.코드, 1, JSON.stringify(r)); assert.match(r.error, /INVALID_ACTION_STATE_SCHEMA/);
  assert.equal(r.보류, 1); assert.equal(fs.existsSync(판.시안상태) ? 읽기(판.시안상태).last_update_id : null, null, '그 update_id부터 전진하지 않는다');
  assert.equal(fs.readFileSync(판.액션상태, 'utf8'), 남들[0]);
});

test('36. 콜백수신 일반 예외(CA1) — 파일 I/O · 잠금 같은 일반 예외는 코드 1 보류, 격리 위반만 코드 2', async (t) => {
  const 판 = 판짜기(t);
  const 원수신 = 액션.콜백수신;
  t.after(() => { 액션.콜백수신 = 원수신; });
  const { it } = await 보내둠(판);
  액션.콜백수신 = async () => { const e = new Error('EBUSY: resource busy or locked'); e.code = 'EBUSY'; throw e; };
  let f = 가짜([[액션버튼(3600, 'cb-3600', it, 'ok')]]);
  let r = await 승인.받기({ 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl });
  assert.equal(r.ok, false); assert.equal(r.코드, 1, JSON.stringify(r)); assert.match(r.error, /EBUSY/); assert.equal(r.보류, 1);
  assert.equal(fs.existsSync(판.시안상태) ? 읽기(판.시안상태).last_update_id : null, null, '그 update_id부터 전진하지 않는다');
  액션.콜백수신 = async () => { throw new 액션.격리오류('격리 규칙: 시험'); };
  f = 가짜([[액션버튼(3601, 'cb-3601', it, 'ok')]]);
  r = await 승인.받기({ 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl });
  assert.equal(r.코드, 2, JSON.stringify(r)); assert.match(r.error, /격리 규칙/);
  // 다음 회차 — 정상 수신이 같은 클릭을 처음부터 다시 받아 처리한다
  액션.콜백수신 = 원수신;
  f = 가짜([[액션버튼(3600, 'cb-3600', it, 'ok')]]);
  r = await 승인.받기({ 장부: 판.장부, env: 판.env, fetchImpl: f.fetchImpl });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(항목(판, it.token).status, 'approved');
});

test('37. 일반 CLI(GA1) — 시험 자리가 아니고 시안이 켜져 있어도 별도 액션 state + 운영 시안 state는 코드 2, 운영 시안 state 무접촉', async (t) => {
  const 판 = 판짜기(t);
  fs.mkdirSync(path.dirname(판.시안상태), { recursive: true });
  const 원문 = JSON.stringify({ items: {}, last_update_id: 7, last_update_at: new Date().toISOString() });
  fs.writeFileSync(판.시안상태, 원문);
  const 모듈 = path.join(__dirname, '..', 'tools', '시안승인.js');
  const 스크립트 = `const a=require(${JSON.stringify(모듈)});let 부름=0;globalThis.fetch=async()=>{부름++;throw new Error('부르면 안 된다');};
(async()=>{const 결과=[];for(const 끔 of [undefined,'off']){const env={...process.env};if(끔)env.SYNK_PREVIEW_APPROVAL_ENABLED=끔;else delete env.SYNK_PREVIEW_APPROVAL_ENABLED;
결과.push(await a.받기({_기본상태:${JSON.stringify(판.시안상태)},_기본장부:${JSON.stringify(판.장부)},장부:${JSON.stringify(판.장부)},env}));}
console.log(JSON.stringify({결과:결과.map((x)=>({코드:x.코드,error:x.error})),부름,시험:Boolean(process.env.NODE_TEST_CONTEXT)}));})();`;
  const { NODE_TEST_CONTEXT: _c, ...밖env } = process.env;
  const 자식 = require('node:child_process').spawnSync(process.execPath, ['-e', 스크립트], { encoding: 'utf8', env: { ...밖env, ...판.env }, cwd: 판.폴더 });
  assert.equal(자식.status, 0, 자식.stderr);
  const 본 = JSON.parse(자식.stdout.trim().split(/\r?\n/).pop());
  assert.equal(본.시험, false, '일반 CLI(시험 자리 아님)');
  for (const r of 본.결과) { assert.equal(r.코드, 2, JSON.stringify(r)); assert.match(r.error, /운영 기본/); }
  assert.equal(본.부름, 0);
  assert.equal(fs.readFileSync(판.시안상태, 'utf8'), 원문, '운영 시안 state의 last_update_id를 바꾸지 않는다');
});

test('38. 시험 자리 정본 받기(GA2) — fetchImpl 없이 운영 봇 토큰이면 운영 기본 상태라도 코드 2, 시험 봇 토큰 · 주입 fetch는 허용', async (t) => {
  const 판 = 판짜기(t);
  const 운영env = { LOCALAPPDATA: 판.로컬, SYNK_TELEGRAM_BOT_TOKEN: 운영토큰 };
  const r = 승인.격리망검사({ 격리: false }, 운영env);
  assert.equal(r.코드, 2, JSON.stringify(r)); assert.match(r.error, /운영 봇 토큰/);
  // 설정 파일(telegram.env)에서 운영 토큰을 그대로 쓰는 경우도 같다
  assert.equal(승인.격리망검사({ 격리: false }, { LOCALAPPDATA: 판.로컬 }).코드, 2);
  assert.equal(승인.격리망검사({ 격리: false }, 운영env, async () => 응답(200, {})), null, 'fetchImpl 주입은 허용');
  assert.equal(승인.격리망검사({ 격리: false }, { LOCALAPPDATA: 판.로컬, SYNK_TELEGRAM_BOT_TOKEN: 토큰 }), null, '운영과 다른 시험 봇은 허용');
  // 받기 전체 — 운영 흉내(_기본상태 · _기본장부)에서 전역 fetch로 운영 봇을 부르지 않는다
  const 앞fetch = globalThis.fetch; let 부름 = 0;
  globalThis.fetch = async () => { 부름++; throw new Error('부르면 안 된다'); };
  t.after(() => { globalThis.fetch = 앞fetch; });
  const env = { ...판.env, SYNK_TELEGRAM_BOT_TOKEN: 운영토큰, SYNK_TELEGRAM_ENV: undefined, SYNK_TELEGRAM_ACTIONS_STATE: undefined };
  const 받음 = await 승인.받기({ _기본상태: 판.시안상태, _기본장부: 판.장부, 장부: 판.장부, env });
  assert.equal(받음.코드, 2, JSON.stringify(받음)); assert.equal(부름, 0);
  assert.equal(fs.existsSync(판.시안상태), false, '시안 state도 만들지 않는다');
});

test('39. 로드 때 환경변수 운영 토큰(GC3) — SYNK_TELEGRAM_BOT_TOKEN으로만 운영 봇을 쓰는 프로세스의 격리 호출이 같은 토큰을 물려받으면 코드 2', (t) => {
  const 판 = 판짜기(t);
  const 빈로컬 = path.join(판.폴더, 'empty-local-39');
  fs.mkdirSync(빈로컬, { recursive: true });
  const 모듈 = path.join(__dirname, '..', 'tools', 'lib', '텔레그램액션.js');
  const 스크립트 = `const a=require(${JSON.stringify(모듈)});const 판={격리:true};const e={...process.env};
console.log(JSON.stringify([a.격리망검사(판,e),a.격리망검사(판,{...e,SYNK_TELEGRAM_ENV:${JSON.stringify(판.env.SYNK_TELEGRAM_ENV)}}),a.격리망검사(판,{...e,SYNK_TELEGRAM_BOT_TOKEN:${JSON.stringify(토큰)},SYNK_TELEGRAM_ENV:${JSON.stringify(판.env.SYNK_TELEGRAM_ENV)}})].map((x)=>x&&x.코드||null)))`;
  const { NODE_TEST_CONTEXT: _c, SYNK_TELEGRAM_ENV: _e, ...밖env } = process.env;
  const 자식 = require('node:child_process').spawnSync(process.execPath, ['-e', 스크립트], {
    encoding: 'utf8', env: { ...밖env, LOCALAPPDATA: 빈로컬, HOME: 빈로컬, USERPROFILE: 빈로컬, SYNK_TELEGRAM_BOT_TOKEN: 운영토큰 },
  });
  assert.equal(자식.status, 0, 자식.stderr);
  const [물려받음, 시험설정만, 시험봇] = JSON.parse(자식.stdout.trim().split(/\r?\n/).pop());
  assert.equal(물려받음, 2, '로드 때 환경변수 운영 토큰을 그대로 물려받으면 거절');
  assert.equal(시험설정만, 2, '시험 설정 파일을 줘도 환경변수 운영 토큰이 우선하면 거절');
  assert.equal(시험봇, null, '운영과 다른 시험 봇 토큰은 허용');
});

test('40. 시안 꺼짐 예약받기(GA3) — 깨진 시안 state.json이 있어도 액션 수신을 계속하고 깨진 원본은 옆에 보존한다', async (t) => {
  const 판 = 판짜기(t);
  const { it } = await 보내둠(판);
  fs.mkdirSync(path.dirname(판.시안상태), { recursive: true });
  fs.writeFileSync(판.시안상태, '{깨진 시안');
  const 시안끔 = { ...판.env, SYNK_PREVIEW_APPROVAL_ENABLED: 'off' };
  const f = 가짜([[액션버튼(4000, 'cb-4000', it, 'ok')]]);
  const r = await 승인.예약받기({ env: 시안끔, fetchImpl: f.fetchImpl, 장부경로: 판.장부 });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.처리[0].결정, 'approved');
  assert.equal(항목(판, it.token).status, 'approved');
  const 보존 = fs.readdirSync(path.dirname(판.시안상태)).filter((x) => x.startsWith('state.json.broken-'));
  assert.equal(보존.length, 1);
  assert.equal(fs.readFileSync(path.join(path.dirname(판.시안상태), 보존[0]), 'utf8'), '{깨진 시안', '깨진 원본은 그대로 보존');
  assert.equal(읽기(판.시안상태).last_update_id, 4000);
  // 동기 진입점도 시안 꺼짐이면 깨진 시안 state로 멈추지 않는다
  fs.writeFileSync(판.시안상태, '{또 깨짐');
  const 자식 = []; const spawn = (...a) => { 자식.push(a); return { status: 0, stdout: '{"ok":true,"처리":[]}' }; };
  const { it: it2 } = await 보내둠(판, { 값: { refId: 'p-40' } });
  assert.ok(it2);
  assert.deepEqual(승인.예약받기동기({ env: 시안끔, spawn, 장부: 판.장부 }), { ok: true, 처리: [] });
  assert.equal(자식.length, 1);
  // 시안이 켜져 있으면 예전처럼 오류로 알린다(시안 state를 덮어쓰지 않는다)
  const 켬 = await 승인.예약받기({ env: 판.env, fetchImpl: 가짜().fetchImpl, 장부경로: 판.장부 });
  assert.equal(켬.ok, false); assert.match(켬.error, /state.json을 읽지 못했다/);
  assert.equal(fs.readFileSync(판.시안상태, 'utf8'), '{또 깨짐');
});

test('41. 이전 버튼 제거 망 오류(CC2) — 발송을 확정한 뒤 버튼 제거가 예외 · 시간 초과여도 보내기는 성공으로 돌아온다', async (t) => {
  const 판 = 판짜기(t);
  const { it: 앞 } = await 보내둠(판);
  const tg모듈 = require('../tools/lib/텔레그램시안.js');
  const 원지우기 = tg모듈.버튼지우기;
  t.after(() => { tg모듈.버튼지우기 = 원지우기; });
  const 받은한도 = [];
  tg모듈.버튼지우기 = async (c, m, o) => { 받은한도.push(o.timeout); throw new TypeError('fetch failed'); };
  const r = await 액션.보내기({ kind: 'server-patch', refId: 'p-1', fingerprint: 'fp-2', text: '새 판', 대상, env: 판.env, fetchImpl: 가짜().fetchImpl });
  tg모듈.버튼지우기 = 원지우기;
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.status, 'pending'); assert.deepEqual(r.superseded, [앞.token]);
  assert.equal(항목(판, 앞.token).status, 'superseded'); assert.equal(항목(판, r.token).status, 'pending');
  assert.ok(받은한도.length >= 1 && 받은한도.every((x) => Number(x) > 0 && Number(x) <= 5000), '버튼 제거에 짧은 시간 제한을 준다');
  // 내 버튼 제거 실패도 결과에 남기고 reject하지 않는다(늦은 옛 발송 경로)
  tg모듈.버튼지우기 = async () => { throw new Error('ETIMEDOUT'); };
  const 지움 = 가짜([], { sendMessage: async () => { 상태고치기(판.액션상태, (s) => { delete s.items[Object.keys(s.items).find((k) => s.items[k].refId === 'p-41')]; }); return null; } });
  const 늦음 = await 액션.보내기({ kind: 'server-patch', refId: 'p-41', fingerprint: 'a', text: '늦음', 대상, env: 판.env, fetchImpl: 지움.fetchImpl });
  assert.equal(늦음.ok, true); assert.equal(늦음.status, 'superseded'); assert.equal(늦음.내버튼지움, false);
});

test('42. 운영 사본 시험 자리 가드(GC2) — 기본 설정 파일 없이 SYNK_TELEGRAM_ENV로만 운영 봇을 쓰는 환경의 임시 사본은 받지 않는다', async (t) => {
  // 운영 프로세스가 SYNK_TELEGRAM_ENV(운영 설정)만으로 봇을 받은 구성 — 시안승인 격리망검사는 대조할 운영 토큰을 못 찾아 통과하지만 액션 쪽이 막는다
  const 판 = 판짜기(t);
  const 운 = await 운영판짜기(t);
  const 빈로컬 = path.join(판.폴더, 'empty-local-42');
  fs.mkdirSync(빈로컬, { recursive: true });
  const 운영설정 = path.join(판.폴더, 'ops-only.env');
  fs.writeFileSync(운영설정, `TELEGRAM_BOT_TOKEN=${운영토큰}\nTELEGRAM_ALLOWED_USERS=${나}\n`);
  const 운영도구경로 = path.join(__dirname, '..', 'tools', '운영사본.js');
  const 스크립트 = `const 도구=require(${JSON.stringify(path.join(__dirname, '..', 'tools', '시안승인.js'))});const 액션=require(${JSON.stringify(path.join(__dirname, '..', 'tools', 'lib', '텔레그램액션.js'))});
let 부름=0;globalThis.fetch=async()=>{부름++;throw new Error('부르면 안 된다');};
(async()=>{const 시안=도구.격리망검사({격리:true},process.env);const 액=액션.격리망검사({격리:true},process.env);
const r=await require(${JSON.stringify(운영도구경로)}).갱신({저장소:${JSON.stringify(운.공용)},상태폴더:${JSON.stringify(운.상태폴더)},실행:true,헤르메스:()=>({결과:'맞음'})});
console.log(JSON.stringify({시안:시안&&시안.코드||null,액션:액&&액.코드||null,시안승인:r.시안승인,부름}));})();`;
  const 밖env = 격리깃env(시험깃설정);
  for (const k of Object.keys(밖env)) if (/^SYNK_/i.test(k) || k === 'NODE_TEST_CONTEXT') delete 밖env[k];
  const 자식 = require('node:child_process').spawnSync(process.execPath, ['-e', 스크립트], {
    encoding: 'utf8', cwd: 판.폴더, timeout: 60_000,
    env: { ...밖env, LOCALAPPDATA: 빈로컬, HOME: 빈로컬, USERPROFILE: 빈로컬, SYNK_TELEGRAM_ENV: 운영설정, SYNK_운영사본_상태: 운.상태폴더,
      SYNK_PREVIEW_APPROVAL_STATE: 판.시안상태, SYNK_TELEGRAM_ACTIONS_STATE: 판.액션상태 },
  });
  assert.equal(자식.status, 0, 자식.stderr);
  const 본 = JSON.parse(자식.stdout.trim().split(/\r?\n/).pop());
  assert.equal(본.시안, 2, '시안 쪽도 로드 때 붙잡은 운영 SYNK_TELEGRAM_ENV(액션 시작토큰.운영들)를 운영으로 본다(v5)');
  assert.equal(본.액션, 2, '액션 쪽은 로드 때 받은 운영 SYNK_TELEGRAM_ENV를 운영으로 본다');
  assert.equal(본.시안승인?.skipped, true, JSON.stringify(본.시안승인)); assert.match(본.시안승인.이유, /운영 봇 토큰/);
  assert.equal(본.부름, 0, '운영 봇을 부르지 않는다');
});

// ── 3차 교차 검수 반영(auto-3p-bus-v3: GA1~GA4 · GB1~GB4 · CA1 · CA2 · CB1 · CB2 + Fable 5.2 설계 검토) ─────

test('43. 호스트 구성 진리표(GA1 · CA1 · v5 GB1 · CB1 · Fable #1 · #2 · #9) — 설정 파일 × 물려받은 환경변수 토큰 × 시험 전용 토큰 × 시험 자리 × 격리 · 기본 상태 × fetchImpl, 액션 · 시안 판정이 같다', (t) => {
  const 판 = 판짜기(t);
  const P = 운영토큰; const T = 토큰; const X = `555555555:${'X'.repeat(32)}`;   // X: 시험 전용 봇(SYNK_TELEGRAM_TEST_BOT_TOKEN)
  const 액션모듈 = path.join(__dirname, '..', 'tools', 'lib', '텔레그램액션.js');
  const 시안모듈 = path.join(__dirname, '..', 'tools', '시안승인.js');
  // 자식 안에서 모듈을 불러온다 — 로드 때 붙잡는 운영 · 환경 토큰이 그 자식의 호스트 구성을 따르게
  const 스크립트 = `const a=require(${JSON.stringify(액션모듈)});const s=require(${JSON.stringify(시안모듈)});const e={...process.env};let 부름=0;globalThis.fetch=async()=>{부름++;throw new Error('부르면 안 된다');};
const f=async()=>{throw new Error('주입 fetch는 부르지 않는다');};const 코드=(r)=>(r&&r.코드)||null;const 결과={};
for(const 격리 of [true,false])for(const 주입 of [false,true]){결과[(격리?'격리':'기본')+(주입?'+fetch':'')]={액션:코드(a.격리망검사({격리},e,주입?f:undefined)),시안:코드(s.격리망검사({격리},e,주입?f:undefined))};}
console.log(JSON.stringify({결과,부름}));`;
  const 밖 = { ...process.env };
  for (const k of Object.keys(밖)) if (/^SYNK_/i.test(k) || k === 'NODE_TEST_CONTEXT') delete 밖[k];
  const 파일판 = { 없음: null, 빈: `TELEGRAM_BOT_TOKEN=\nTELEGRAM_ALLOWED_USERS=${나}\n`, 있음: `TELEGRAM_BOT_TOKEN=${P}\nTELEGRAM_ALLOWED_USERS=${나}\n`, 실패: '폴더' };
  /** 기대 판정 — null(허용) · 2(거절) */
  const 기대 = ({ 파일, 환경, 시험토큰, 시험, 격리, 주입, 모듈 }) => {
    if (주입) return null;                           // fetchImpl 주입은 실제 텔레그램을 부르지 않는다
    if (!시험 && !격리) return null;                 // 일반 프로세스의 운영 기본 상태(운영 그 자체)
    if (시험토큰) return null;                       // 격리 · 시험 호출은 운영과 다른 시험 전용 봇(SYNK_TELEGRAM_TEST_BOT_TOKEN)으로 부른다(v5 GB1)
    const 환경토큰 = { 없음: '', 같음: P, 다름: T }[환경];
    const 파일토큰 = 파일 === '있음' ? P : '';
    const 지금 = 환경토큰 || 파일토큰;
    // 토큰이 아예 없다 — 액션은 대조할 길이 없어 거절, 시안 정본(기본 상태)은 부를 토큰이 없어 그대로(받기가 토큰 없음으로 멈춘다)
    if (!지금) return 모듈 === '시안' && !격리 ? null : 2;
    // 설정 파일의 운영 봇이든, 프로세스가 물려받은 SYNK_TELEGRAM_BOT_TOKEN이든(시험 자리 여부와 상관없이 운영 토큰 후보, v5 GB1) 거절
    return 2;
  };
  const 틀림 = []; let 칸 = 0;
  for (const [파일, 내용] of Object.entries(파일판)) for (const 환경 of ['없음', '같음', '다름']) for (const 시험토큰 of [false, true]) for (const 시험 of [false, true]) {
    const 로컬 = path.join(판.폴더, `tt-${파일}-${환경}-${시험토큰 ? 1 : 0}-${시험 ? 1 : 0}`);
    fs.mkdirSync(path.join(로컬, 'synk'), { recursive: true });
    if (내용 === '폴더') fs.mkdirSync(path.join(로컬, 'synk', 'telegram.env'));
    else if (내용 !== null) fs.writeFileSync(path.join(로컬, 'synk', 'telegram.env'), 내용);
    const env = { ...밖, LOCALAPPDATA: 로컬, HOME: 로컬, USERPROFILE: 로컬,
      ...(환경 === '같음' ? { SYNK_TELEGRAM_BOT_TOKEN: P } : 환경 === '다름' ? { SYNK_TELEGRAM_BOT_TOKEN: T } : {}),
      ...(시험토큰 ? { SYNK_TELEGRAM_TEST_BOT_TOKEN: X } : {}), ...(시험 ? { NODE_TEST_CONTEXT: '1' } : {}) };
    const 자식 = require('node:child_process').spawnSync(process.execPath, ['-e', 스크립트], { encoding: 'utf8', env, cwd: 판.폴더 });
    assert.equal(자식.status, 0, 자식.stderr);
    const { 결과, 부름 } = JSON.parse(자식.stdout.trim().split(/\r?\n/).pop());
    assert.equal(부름, 0);
    for (const 격리 of [true, false]) for (const 주입 of [false, true]) for (const 모듈 of ['액션', '시안']) {
      const 받음 = 결과[(격리 ? '격리' : '기본') + (주입 ? '+fetch' : '')][모듈];
      const 바람 = 기대({ 파일, 환경, 시험토큰, 시험, 격리, 주입, 모듈 });
      칸++;
      if (받음 !== 바람) 틀림.push({ 파일, 환경, 시험토큰, 시험, 격리, 주입, 모듈, 받음, 바람 });
    }
  }
  assert.equal(칸, 4 * 3 * 2 * 2 * 2 * 2 * 2);
  assert.deepEqual(틀림, []);
});

test('44. 토큰 정규화(GA1 · Fable #9) — telegram.env의 BOM · CRLF · 따옴표, 환경변수의 공백 · 따옴표 · CR을 같은 방식으로 벗겨 운영 토큰을 가린다', (t) => {
  const 판 = 판짜기(t);
  const 로컬 = path.join(판.폴더, 'bom-local');
  fs.mkdirSync(path.join(로컬, 'synk'), { recursive: true });
  const 설정 = path.join(로컬, 'synk', 'telegram.env');
  fs.writeFileSync(설정, `﻿TELEGRAM_BOT_TOKEN="${운영토큰}"\r\nTELEGRAM_ALLOWED_USERS=${나}\r\n`);
  assert.deepEqual(액션.기본설정토큰({ LOCALAPPDATA: 로컬 }), { token: 운영토큰, 상태: '있음', 파일: 설정 });
  for (const 변형 of [운영토큰, `  ${운영토큰}  `, `'${운영토큰}'`, `"${운영토큰}"\r\n`, `﻿${운영토큰}`, ` " ${운영토큰} " `, `"'${운영토큰}'"`]) {
    assert.equal(액션.토큰풀기(변형), 운영토큰, JSON.stringify(변형));
    const env = { LOCALAPPDATA: 로컬, SYNK_TELEGRAM_BOT_TOKEN: 변형 };
    for (const 격리 of [true, false]) {
      assert.equal(액션.격리망검사({ 격리 }, env)?.코드, 2, `액션 ${격리} ${JSON.stringify(변형)}`);
      assert.equal(승인.격리망검사({ 격리 }, env)?.코드, 2, `시안 ${격리} ${JSON.stringify(변형)}`);
    }
  }
  // 따옴표로 감싼 다른 시험 봇은 허용
  const 시험env = { LOCALAPPDATA: 로컬, SYNK_TELEGRAM_BOT_TOKEN: ` "${토큰}"\r\n` };
  for (const 격리 of [true, false]) {
    assert.equal(액션.격리망검사({ 격리 }, 시험env), null);
    assert.equal(승인.격리망검사({ 격리 }, 시험env), null);
  }
  // CRLF · 작은따옴표 · export 꼴의 시험 봇 설정 파일(SYNK_TELEGRAM_ENV)도 같은 값으로 읽는다
  const 시험설정 = path.join(판.폴더, 'crlf-test.env');
  fs.writeFileSync(시험설정, `﻿# 시험 봇\r\nexport TELEGRAM_BOT_TOKEN='${운영토큰}'\r\n`);
  assert.equal(액션.격리망검사({ 격리: true }, { LOCALAPPDATA: 로컬, SYNK_TELEGRAM_ENV: 시험설정 })?.코드, 2, '시험 설정 파일에 든 운영 토큰도 거절');
  // 빈 값 · 읽기 실패 · 없음은 구분해 알린다
  fs.writeFileSync(설정, 'TELEGRAM_BOT_TOKEN=""\r\n');
  assert.equal(액션.기본설정토큰({ LOCALAPPDATA: 로컬 }).상태, '빈');
  fs.rmSync(설정); fs.mkdirSync(설정);
  assert.equal(액션.기본설정토큰({ LOCALAPPDATA: 로컬 }).상태, '실패');
  assert.equal(액션.기본설정토큰({ LOCALAPPDATA: path.join(판.폴더, 'none-local') }).상태, '없음');
  // 두 모듈은 로드 때 같은 시작 값을 쓴다
  assert.equal(typeof 액션.시작토큰.운영, 'string'); assert.equal(액션.시작토큰.시험자리, true);
  // 토큰 원문은 실패 로그에도 찍지 않는다(v6 GB4) — 로드 때 프로세스 환경에 토큰이 있었는지만 견준다(값 대조는 시험 50의 자식 프로세스가 맡는다)
  assert.equal(Boolean(액션.시작토큰.환경), Boolean(액션.토큰풀기(process.env.SYNK_TELEGRAM_BOT_TOKEN)), '로드 때 물려받은 환경변수 토큰 유무와 시작토큰.환경 유무가 같다');
});

test('45. 액션 상태 스키마 엄격 검증(GB1 · Fable #3 · #4) — schema 없는 { version: 1, items } 꼴(빈 · 채워진 폴더배정.json)과 액션 항목이 아닌 items는 거절하고 덮어쓰지 않는다', async (t) => {
  const 판 = 판짜기(t);
  fs.mkdirSync(path.dirname(판.액션상태), { recursive: true });
  const 거절들 = [
    { version: 1, items: {} },                                                                 // 빈 폴더배정.json
    { version: 1, items: { 'ep01::item-3': { folderId: '1AbCdEfGh' } } },                       // 채워진 폴더배정.json
    { version: 1, items: { a: { token: 'a', status: 'pending' } } },                            // schema 없는 version 꼴은 내용과 상관없이 거절
    { items: {} },
    { items: { 'ep01::item-3': { folderId: '1AbCdEfGh' } } },
    { schemaVersion: 1, items: { 'ep01::item-3': { folderId: '1AbCdEfGh' } }, processedKeys: [], seq: 1 },
    { schemaVersion: 1, items: { a: { token: 'a', status: 'weird' } }, processedKeys: [], seq: 1 },
    { schemaVersion: 1, items: { a: null }, processedKeys: [], seq: 1 },
    { schemaVersion: 1, items: {} },                                                            // 표지(seq) 없는 빈 items
    { schemaVersion: 2, items: { a: { token: 'a', status: 'done' } }, seq: 1 },
    { schemaVersion: 1, version: 1, items: {}, processedKeys: [], seq: 0 },
    { schemaVersion: 1, items: { a: { token: 'a', status: 'done' } }, processedKeys: [], seq: '1' },
    { schema: 'synk-telegram-actions/v1', items: {} },                                          // schema만 있고 version 없음
  ];
  for (const 값 of 거절들) {
    const 원문 = JSON.stringify(값, null, 1);
    fs.writeFileSync(판.액션상태, 원문);
    assert.throws(() => 액션.상태읽기(판.액션상태), (e) => e.code === 'INVALID_ACTION_STATE_SCHEMA', 원문);
    const f = 가짜();
    await assert.rejects(액션.보내기({ kind: 'reels-dm', refId: 'x', fingerprint: 'y', text: '글', 대상, env: 판.env, fetchImpl: f.fetchImpl }), /INVALID_ACTION_STATE_SCHEMA/);
    assert.equal(f.호출.length, 0, '네트워크 0회');
    assert.throws(() => 액션.목록({ env: 판.env }), /INVALID_ACTION_STATE_SCHEMA/);
    assert.equal(fs.readFileSync(판.액션상태, 'utf8'), 원문, '덮어쓰지 않는다');
  }
  // 수신 경로도 덮어쓰지 않고 그 update_id부터 보류한다(빈 폴더배정.json)
  const 빈배정 = JSON.stringify({ version: 1, items: {} });
  fs.writeFileSync(판.액션상태, 빈배정);
  const g = 가짜([[액션버튼(4500, 'cb-4500', { token: 'abcdef0123', message_id: 1 }, 'ok')]]);
  const r = await 승인.받기({ 장부: 판.장부, env: 판.env, fetchImpl: g.fetchImpl });
  assert.equal(r.ok, false); assert.match(r.error, /INVALID_ACTION_STATE_SCHEMA/); assert.equal(r.보류, 1);
  assert.equal(fs.readFileSync(판.액션상태, 'utf8'), 빈배정);
  // 받아들이는 형식 — 표준 · 구버전(schemaVersion: 1) · 실제 액션 항목만 든 items
  const 받음들 = [
    [{ version: 1, schema: 'synk-telegram-actions/v1', items: {}, processedKeys: [], seq: 2 }, 2],
    [{ schemaVersion: 1, items: { a: { token: 'a', status: 'done' } }, processedKeys: {}, seq: 1 }, 1],
    [{ schemaVersion: 1, items: { a: { token: 'a', status: 'done' } }, processedKeys: ['cb:1'] }, 0],
    [{ schemaVersion: 1, items: {}, processedKeys: [], seq: 0 }, 0],
    [{ items: { abcdef0123: { token: 'abcdef0123', status: 'sending' } } }, 0],
  ];
  for (const [값, seq] of 받음들) {
    fs.writeFileSync(판.액션상태, JSON.stringify(값));
    const s = 액션.상태읽기(판.액션상태);
    assert.equal(s.schema, 'synk-telegram-actions/v1', JSON.stringify(값)); assert.equal(s.seq, seq); assert.ok(Array.isArray(s.processedKeys));
  }
});

test('46. 액션 꺼짐 경로 불일치(GA2) — SYNK_TELEGRAM_ACTIONS_ENABLED=off여도 별도 액션 state + 운영 기본 시안 state면 시험 · 일반 CLI 모두 코드 2, 운영 시안 state 무접촉', async (t) => {
  const 판 = 판짜기(t);
  fs.mkdirSync(path.dirname(판.시안상태), { recursive: true });
  const 원문 = JSON.stringify({ items: {}, last_update_id: 7, last_update_at: new Date().toISOString() });
  fs.writeFileSync(판.시안상태, 원문);
  const 액션끔 = { ...판.env, SYNK_TELEGRAM_ACTIONS_ENABLED: 'off' };
  const 운영흉내 = { _기본상태: 판.시안상태, _기본장부: 판.장부, 장부: 판.장부 };
  const f = 가짜([[{ update_id: 4600, message: { message_id: 1, chat: { id: 나, type: 'private' }, from: { id: 나 }, text: '안녕' } }]]);
  let r = await 승인.받기({ ...운영흉내, env: 액션끔, fetchImpl: f.fetchImpl });
  assert.equal(r.ok, false); assert.equal(r.코드, 2, JSON.stringify(r)); assert.match(r.error, /운영 기본/);
  // 액션 state를 옵션(액션상태파일)으로 명시해도 같다
  r = await 승인.받기({ ...운영흉내, env: { ...액션끔, SYNK_TELEGRAM_ACTIONS_STATE: undefined }, 액션상태파일: 판.액션상태, fetchImpl: f.fetchImpl });
  assert.equal(r.코드, 2, JSON.stringify(r)); assert.match(r.error, /운영 기본/);
  assert.equal(f.호출.length, 0, '네트워크 0회');
  // 일반 CLI(시험 자리 아님)도 같다
  const 모듈 = path.join(__dirname, '..', 'tools', '시안승인.js');
  const 스크립트 = `const a=require(${JSON.stringify(모듈)});let 부름=0;globalThis.fetch=async()=>{부름++;throw new Error('부르면 안 된다');};
(async()=>{const r=await a.받기({_기본상태:${JSON.stringify(판.시안상태)},_기본장부:${JSON.stringify(판.장부)},장부:${JSON.stringify(판.장부)},env:process.env});
console.log(JSON.stringify({코드:r.코드,error:r.error,부름,시험:Boolean(process.env.NODE_TEST_CONTEXT)}));})();`;
  const { NODE_TEST_CONTEXT: _c, ...밖env } = process.env;
  const 자식 = require('node:child_process').spawnSync(process.execPath, ['-e', 스크립트], { encoding: 'utf8', env: { ...밖env, ...액션끔 }, cwd: 판.폴더 });
  assert.equal(자식.status, 0, 자식.stderr);
  const 본 = JSON.parse(자식.stdout.trim().split(/\r?\n/).pop());
  assert.equal(본.시험, false); assert.equal(본.코드, 2, JSON.stringify(본)); assert.match(본.error, /운영 기본/); assert.equal(본.부름, 0);
  assert.equal(fs.readFileSync(판.시안상태, 'utf8'), 원문, '운영 시안 state의 last_update_id를 바꾸지 않는다');
  // 액션 state를 명시하지 않은 액션 꺼짐 수신은 예전처럼 시안만 받는다
  const g = 가짜();
  r = await 승인.받기({ 장부: 판.장부, env: { ...액션끔, SYNK_PREVIEW_APPROVAL_STATE: path.join(판.폴더, 'pa2', 'state.json'), SYNK_TELEGRAM_ACTIONS_STATE: undefined }, fetchImpl: g.fetchImpl });
  assert.equal(r.ok, true, JSON.stringify(r));
});

test('47. 깨진 시안 state(GA3 · CA2 · Fable #5) — null · 배열 · 수 · items 배열도 보존 뒤 액션 수신을 잇고, 같은 깨진 내용은 해시 이름으로 한 번만 보존하며 I/O 오류는 깨짐으로 보지 않는다', async (t) => {
  const crypto = require('node:crypto');
  const 판 = 판짜기(t);
  const 시안끔 = { ...판.env, SYNK_PREVIEW_APPROVAL_ENABLED: 'off' };
  const 폴더 = path.dirname(판.시안상태);
  fs.mkdirSync(폴더, { recursive: true });
  const 보존들 = () => fs.readdirSync(폴더).filter((x) => x.startsWith('state.json.broken-')).sort();
  const sha8 = (글) => crypto.createHash('sha256').update(Buffer.from(글, 'utf8')).digest('hex').slice(0, 8);
  let n = 0;
  for (const 깨진 of ['null', '[1,2]', '7', '{"items":[]}', '{깨진']) {
    const { it } = await 보내둠(판, { 값: { refId: `p-47-${n}` } });
    fs.writeFileSync(판.시안상태, 깨진);
    const f = 가짜([[액션버튼(4700 + n, `cb-47-${n}`, it, 'ok')]]);
    const r = await 승인.예약받기({ env: 시안끔, fetchImpl: f.fetchImpl, 장부경로: 판.장부 });
    assert.equal(r.ok, true, `${깨진} ${JSON.stringify(r)}`);
    assert.equal(항목(판, it.token).status, 'approved');
    assert.equal(fs.readFileSync(path.join(폴더, `state.json.broken-${sha8(깨진)}`), 'utf8'), 깨진, '원문 바이트를 해시 이름으로 보존');
    assert.equal(읽기(판.시안상태).last_update_id, 4700 + n);
    n++;
  }
  assert.equal(보존들().length, 5);
  // 시안이 켜져 있으면 모양이 틀린 state도 예전처럼 오류로 알리고 덮어쓰지 않는다
  fs.writeFileSync(판.시안상태, 'null');
  const 켬 = await 승인.예약받기({ env: 판.env, fetchImpl: 가짜().fetchImpl, 장부경로: 판.장부 });
  assert.equal(켬.ok, false); assert.match(켬.error, /state.json을 읽지 못했다/);
  assert.equal(fs.readFileSync(판.시안상태, 'utf8'), 'null');
  // 같은 깨진 내용이 30분마다 다시 와도(대기 없음 회차 — 저장 없음) 원본은 그대로 두고 보존본은 하나뿐이다(CA2)
  fs.writeFileSync(판.시안상태, '{깨짐 47');
  for (let 차례 = 0; 차례 < 3; 차례++) {
    const g = 가짜();
    const 보존판 = path.join(path.dirname(판.시안상태), `state.json.broken-${sha8('{깨짐 47')}`);
    // 보존한 경로를 결과로 돌려준다(v4 CA1)
    assert.deepEqual(await 승인.예약받기({ env: 시안끔, fetchImpl: g.fetchImpl, 장부경로: 판.장부 }), { ok: true, skipped: true, 이유: '대기 없음', 깨진시안보존: 보존판, 깨진시안보존들: [보존판] });
    assert.equal(g.호출.length, 0);
  }
  assert.equal(fs.readFileSync(판.시안상태, 'utf8'), '{깨짐 47', '원본은 빈 상태로 덮어쓰지 않는다');
  assert.equal(보존들().length, 6, '세 번 돌아도 보존본은 하나 늘었을 뿐');
  assert.ok(보존들().includes(`state.json.broken-${sha8('{깨짐 47')}`));
  // 파일 I/O 오류(EBUSY · EPERM · EACCES)는 깨짐이 아니다 — 보존 · 기본값 복구 없이 오류로 멈추고 네트워크 0회
  const { it: io } = await 보내둠(판, { 값: { refId: 'p-47-io' } });
  fs.writeFileSync(판.시안상태, '{깨짐 io');
  const 원읽기 = fs.readFileSync;
  t.after(() => { fs.readFileSync = 원읽기; });
  for (const code of ['EBUSY', 'EPERM', 'EACCES']) {
    fs.readFileSync = function 읽기가로채기(p, ...a) {
      if (typeof p === 'string' && path.resolve(p) === path.resolve(판.시안상태)) { const e = new Error(`${code}: resource busy or locked`); e.code = code; throw e; }
      return 원읽기.call(this, p, ...a);
    };
    const f = 가짜([[액션버튼(4790, 'cb-47-io', io, 'ok')]]);
    let r;
    try { r = await 승인.예약받기({ env: 시안끔, fetchImpl: f.fetchImpl, 장부경로: 판.장부 }); } finally { fs.readFileSync = 원읽기; }
    assert.equal(r.ok, false, JSON.stringify(r)); assert.match(r.error, new RegExp(code));
    assert.equal(f.호출.length, 0, `${code}: 네트워크 0회`);
    fs.readFileSync = function 읽기가로채기(p, ...a) {
      if (typeof p === 'string' && path.resolve(p) === path.resolve(판.시안상태)) { const e = new Error(`${code}: resource busy or locked`); e.code = code; throw e; }
      return 원읽기.call(this, p, ...a);
    };
    const 자식 = [];
    let 동기;
    try { 동기 = 승인.예약받기동기({ env: 시안끔, 장부: 판.장부, spawn: (...a) => { 자식.push(a); return { status: 0, stdout: '{"ok":true}' }; } }); } finally { fs.readFileSync = 원읽기; }
    assert.equal(동기.ok, false); assert.match(동기.error, new RegExp(code)); assert.equal(자식.length, 0);
  }
  assert.equal(항목(판, io.token).status, 'pending');
  assert.equal(fs.readFileSync(판.시안상태, 'utf8'), '{깨짐 io');
  assert.ok(!보존들().includes(`state.json.broken-${sha8('{깨짐 io')}`), 'I/O 오류는 보존 · 복구 경로를 타지 않는다');
});

test('48. 복구 이중 승인 차단(GB2 · Fable #6) — 응답 유실 요청을 클릭으로 확정하면 발송 중인 재발송은 같은 저장에서 superseded, 그 보내기는 pending으로 오르지 않고 버튼을 지운다', async (t) => {
  const 판 = 판짜기(t);
  const 실패발송 = () => 가짜([], { sendMessage: async () => 응답(502, { ok: false }) }).fetchImpl;
  const 유실로 = (token) => 상태고치기(판.액션상태, (s) => { s.items[token].sentAt = new Date(Date.now() - 10 * 60_000).toISOString(); });
  const R = await 액션.보내기({ kind: 'reels-dm', refId: 'r-48', fingerprint: 'v1', text: '연결할까요?', 대상, env: 판.env, fetchImpl: 실패발송() });
  assert.equal(R.delivery, 'uncertain');
  유실로(R.token);
  // 같은 일의 재발송 S가 아직 발송 중(sending)이다
  let 풀기; const 막힘 = new Promise((res) => { 풀기 = res; });
  let 도착알림; const 도착 = new Promise((res) => { 도착알림 = res; });
  const 느림 = 가짜([], { sendMessage: async () => { 도착알림(); await 막힘; return null; } });
  const S약속 = 액션.보내기({ kind: 'reels-dm', refId: 'r-48', fingerprint: 'v2', text: '새 판 연결?', 대상, env: 판.env, fetchImpl: 느림.fetchImpl });
  await 도착;
  const S토큰 = Object.values(읽기(판.액션상태).items).find((x) => x.fingerprint === 'v2').token;
  assert.equal(항목(판, S토큰).status, 'sending');
  const 결과 = await 수신(판, 액션버튼(4800, 'cb-4800', { token: R.token, message_id: 4444 }, 'ok'), 가짜());
  assert.equal(결과.결정, 'approved', '발송 확정 전 재발송은 「더 늦은 확정 요청」이 아니다');
  const 뒤 = 읽기(판.액션상태).items;
  assert.equal(뒤[R.token].status, 'approved'); assert.equal(뒤[R.token].message_id, 4444);
  assert.equal(뒤[S토큰].status, 'superseded', '같은 저장에서 발송 중인 재발송을 닫는다');
  풀기();
  const S = await S약속;
  assert.equal(S.ok, true); assert.equal(S.status, 'superseded'); assert.equal(S.내버튼지움, true);
  assert.equal(항목(판, S토큰).status, 'superseded', 'pending으로 올리지 않는다');
  assert.ok(느림.호출.some((c) => c.method === 'editMessageReplyMarkup' && c.body.message_id === S.message_id), '방금 보낸 버튼을 지운다');
  const S클릭 = await 수신(판, 액션버튼(4801, 'cb-4801', { token: S토큰, message_id: S.message_id }, 'ok'), 가짜());
  assert.equal(S클릭.결정, undefined); assert.equal(S클릭.무시, '이미 superseded');
  assert.deepEqual(액션.승인목록('reels-dm', { env: 판.env }).map((x) => x.token), [R.token], '승인은 하나뿐');

  // 재발송의 응답도 유실돼 sending으로 남은 채 닫혔다 — 실제로 도착한 그 버튼을 눌러도 승인하지 않고 그 버튼만 지운다
  const R2 = await 액션.보내기({ kind: 'reels-dm', refId: 'r-48b', fingerprint: 'v1', text: '연결?', 대상, env: 판.env, fetchImpl: 실패발송() });
  유실로(R2.token);
  const S2 = await 액션.보내기({ kind: 'reels-dm', refId: 'r-48b', fingerprint: 'v2', text: '새 판?', 대상, env: 판.env, fetchImpl: 실패발송() });
  assert.equal(항목(판, S2.token).status, 'sending');
  assert.equal((await 수신(판, 액션버튼(4802, 'cb-4802', { token: R2.token, message_id: 5000 }, 'ok'), 가짜())).결정, 'approved');
  assert.equal(항목(판, S2.token).status, 'superseded');
  const g = 가짜();
  const 늦은클릭 = await 수신(판, 액션버튼(4803, 'cb-4803', { token: S2.token, message_id: 5001 }, 'ok'), g);
  assert.equal(늦은클릭.결정, undefined); assert.equal(늦은클릭.무시, '이미 superseded');
  assert.equal(항목(판, S2.token).status, 'superseded'); assert.equal(항목(판, S2.token).message_id, 5001);
  assert.deepEqual(g.이름들(), ['answerCallbackQuery', 'editMessageReplyMarkup']);
  assert.equal(g.호출[0].body.text, '이미 처리된 요청이에요'); assert.equal(g.호출[1].body.message_id, 5001);
  assert.equal((await 수신(판, 액션버튼(4803, 'cb-4803', { token: S2.token, message_id: 5001 }, 'ok'), 가짜())).무시, '처리함');
  assert.deepEqual(액션.승인목록('reels-dm', { env: 판.env }).map((x) => x.token).sort(), [R.token, R2.token].sort());
});

test('49. 결정 뒤 후속 호출(GB4 · Fable #7) — 버튼 응답 → 이 버튼 제거 → 접수 답장 → 이전 버튼 제거 순서, 어느 것이 실패 · 마감 부족이어도 결정은 남고 수신 위치는 전진한다', async (t) => {
  const 판 = 판짜기(t);
  const 준비 = async (refId) => {
    const { it: 앞 } = await 보내둠(판, { 값: { kind: 'reels-dm', refId, fingerprint: 'v1' } });
    const 유실 = await 액션.보내기({ kind: 'reels-dm', refId, fingerprint: 'v2', text: '새 판?', 대상, env: 판.env, fetchImpl: 가짜([], { sendMessage: async () => 응답(502, { ok: false }) }).fetchImpl });
    상태고치기(판.액션상태, (s) => { s.items[유실.token].sentAt = new Date(Date.now() - 10 * 60_000).toISOString(); });
    return { 앞, 유실 };
  };
  const { 앞, 유실 } = await 준비('r-49');
  const f = 가짜();
  const r = await 수신(판, 액션버튼(4900, 'cb-4900', { token: 유실.token, message_id: 9100 }, 'ok'), f);
  assert.equal(r.결정, 'approved'); assert.deepEqual(r.superseded, [앞.token]);
  assert.deepEqual(f.호출.map((c) => [c.method, c.body.message_id ?? c.body.reply_parameters?.message_id ?? null]),
    [['answerCallbackQuery', null], ['editMessageReplyMarkup', 9100], ['sendMessage', 9100], ['editMessageReplyMarkup', 앞.message_id]]);

  // 버튼 응답 만료(400) · 버튼 제거 예외 · 접수 답장 예외 — 결정은 남고 시안승인 폴러가 update_id를 끝까지 전진한다
  const { 앞: 앞2, 유실: 유실2 } = await 준비('r-49b');
  const 망가짐 = 가짜([[액션버튼(4901, 'cb-4901', { token: 유실2.token, message_id: 9200 }, 'ok')]], {
    answerCallbackQuery: async () => 응답(400, { ok: false, description: 'Bad Request: query is too old and response timeout expired or query ID is invalid' }),
    editMessageReplyMarkup: async () => { throw new TypeError('fetch failed'); },
    sendMessage: async () => { throw new Error('ETIMEDOUT'); },
  });
  const 받음 = await 시안받기(판, 망가짐);
  assert.equal(받음.ok, true, JSON.stringify(받음));
  assert.equal(받음.처리[0].결정, 'approved');
  assert.equal(항목(판, 유실2.token).status, 'approved'); assert.equal(항목(판, 앞2.token).status, 'superseded');
  assert.equal(읽기(판.시안상태).last_update_id, 4901);
  assert.deepEqual(망가짐.이름들().filter((x) => x !== 'getUpdates'), ['answerCallbackQuery', 'editMessageReplyMarkup', 'sendMessage', 'editMessageReplyMarkup']);

  // 마감이 모자라면 후속 호출은 건너뛰고 결정만 돌려준다
  const { 유실: 유실3 } = await 준비('r-49c');
  const h = 가짜();
  const 늦음 = await 수신(판, 액션버튼(4902, 'cb-4902', { token: 유실3.token, message_id: 9300 }, 'ok'), h, { 마감: Date.now() + 50 });
  assert.equal(늦음.결정, 'approved'); assert.equal(h.호출.length, 0); assert.equal(항목(판, 유실3.token).status, 'approved');
  // 후속 시간 계산 자체가 예외를 던져도 결정을 돌려준다(오프셋 전진을 막지 않는다)
  const { 유실: 유실4 } = await 준비('r-49d');
  const 던짐 = await 수신(판, 액션버튼(4903, 'cb-4903', { token: 유실4.token, message_id: 9400 }, 'no'), 가짜(), { t: () => { throw new Error('시간 계산 실패'); } });
  assert.equal(던짐.결정, 'rejected'); assert.equal(항목(판, 유실4.token).status, 'rejected');
});

// ── 4차 교차 검수 반영(auto-3p-bus-v4: GA1 · GB1 · GA2 · GA3 · CA1 · CB1) ─────

test('50. 물려받은 SYNK_TELEGRAM_BOT_TOKEN 무조건 보호(v5 GB1 · CB1) — 기본 telegram.env에 옛 토큰이 있어도 일반 · 시험 자리 모두 운영 후보로 붙잡아 코드 2, 시험 봇은 SYNK_TELEGRAM_TEST_BOT_TOKEN으로만', (t) => {
  const 판 = 판짜기(t);
  const X = `555555555:${'X'.repeat(32)}`;
  const 액션모듈 = path.join(__dirname, '..', 'tools', 'lib', '텔레그램액션.js');
  const 시안모듈 = path.join(__dirname, '..', 'tools', '시안승인.js');
  const 보내기모듈 = path.join(__dirname, '..', 'tools', 'lib', '텔레그램보내기.js');
  const 스크립트 = `const a=require(${JSON.stringify(액션모듈)});const s=require(${JSON.stringify(시안모듈)});const b=require(${JSON.stringify(보내기모듈)});const e={...process.env};const 코드=(r)=>(r&&r.코드)||null;
console.log(JSON.stringify({환경:a.시작토큰.환경,운영들:a.시작토큰.운영들,설정:b.설정읽기(e).token,액션:[true,false].map((격리)=>코드(a.격리망검사({격리},e))),시안:[true,false].map((격리)=>코드(s.격리망검사({격리},e)))}));`;
  const 밖 = { ...process.env };
  for (const k of Object.keys(밖)) if (/^SYNK_/i.test(k) || k === 'NODE_TEST_CONTEXT') delete 밖[k];
  const 돌리기 = (시험, 더 = {}) => {
    const 자식 = require('node:child_process').spawnSync(process.execPath, ['-e', 스크립트], { encoding: 'utf8', cwd: 판.폴더,
      env: { ...밖, LOCALAPPDATA: 판.로컬, HOME: 판.로컬, USERPROFILE: 판.로컬, SYNK_TELEGRAM_BOT_TOKEN: 토큰, ...(시험 ? { NODE_TEST_CONTEXT: '1' } : {}), ...더 } });
    assert.equal(자식.status, 0, 자식.stderr);
    return JSON.parse(자식.stdout.trim().split(/\r?\n/).pop());
  };
  for (const 시험 of [false, true]) {
    const 본 = 돌리기(시험);
    assert.equal(본.환경, 토큰, `시험 자리(${시험})와 상관없이 물려받은 환경변수 토큰을 운영 후보로 붙잡는다`);
    assert.ok(본.운영들.includes(토큰) && 본.운영들.includes(운영토큰), '기본 파일의 옛 토큰과 물려받은 토큰을 둘 다 붙잡는다');
    assert.deepEqual(본.액션, [2, 시험 ? 2 : null], '격리 · 시험 실호출이 물려받은 토큰을 쓰면 코드 2(일반 프로세스의 운영 기본 상태는 운영 그 자체)');
    assert.deepEqual(본.시안, [2, 시험 ? 2 : null]);
    // 경로 A — 시험 전용 SYNK_TELEGRAM_TEST_BOT_TOKEN(운영과 다름)이면 격리 · 시험 실호출 허용
    const 갈래 = 돌리기(시험, { SYNK_TELEGRAM_TEST_BOT_TOKEN: ` "${X}"\r` });
    assert.deepEqual(갈래.액션, [null, null]); assert.deepEqual(갈래.시안, [null, null]);
    assert.equal(갈래.설정, 시험 ? X : 토큰, '시험 전용 토큰은 시험 자리 · 격리 호출에서만 쓴다 — 비시험 운영 기본 상태의 발송 모듈은 절대 쓰지 않는다');
    // 시험 전용 토큰이 운영 토큰(기본 파일 · 물려받은 환경변수)과 같으면 여전히 코드 2
    for (const 같은 of [운영토큰, 토큰]) {
      const 막힘 = 돌리기(시험, { SYNK_TELEGRAM_TEST_BOT_TOKEN: 같은 });
      assert.deepEqual(막힘.액션, [2, 시험 ? 2 : null]); assert.deepEqual(막힘.시안, [2, 시험 ? 2 : null]);
    }
  }
});

test('51. 환경변수 전용 · 시험 설정 파일 호스트(v5 GB1 · CB1) — SYNK_TELEGRAM_ENV로 시험 파일을 줘도 물려받은 SYNK_TELEGRAM_BOT_TOKEN은 코드 2, 그 토큰을 비운 SYNK_TELEGRAM_ENV나 SYNK_TELEGRAM_TEST_BOT_TOKEN만 허용', (t) => {
  const 판 = 판짜기(t);
  const X = `555555555:${'X'.repeat(32)}`;
  const 빈로컬 = path.join(판.폴더, 'empty-local-51');
  fs.mkdirSync(빈로컬, { recursive: true });
  const Y = `666666666:${'Y'.repeat(32)}`;
  const 시험봇설정 = path.join(판.폴더, 'test-bot-51.env');
  fs.writeFileSync(시험봇설정, `TELEGRAM_BOT_TOKEN=${X}\nTELEGRAM_ALLOWED_USERS=${나}\n`);
  const 액션모듈 = path.join(__dirname, '..', 'tools', 'lib', '텔레그램액션.js');
  const 시안모듈 = path.join(__dirname, '..', 'tools', '시안승인.js');
  const 스크립트 = `const a=require(${JSON.stringify(액션모듈)});const s=require(${JSON.stringify(시안모듈)});const e={...process.env};const 코드=(r)=>(r&&r.코드)||null;
const 둘=(x)=>[true,false].flatMap((격리)=>[코드(a.격리망검사({격리},x)),코드(s.격리망검사({격리},x))]);
const {SYNK_TELEGRAM_BOT_TOKEN:_,...비움}=e;
console.log(JSON.stringify({물려받음:둘(e),파일도줌:둘({...e,SYNK_TELEGRAM_ENV:${JSON.stringify(시험봇설정)}}),
경로B:둘({...비움,SYNK_TELEGRAM_ENV:${JSON.stringify(시험봇설정)}}),경로A:둘({...e,SYNK_TELEGRAM_TEST_BOT_TOKEN:${JSON.stringify(X)}}),
경로A다른:둘({...e,SYNK_TELEGRAM_TEST_BOT_TOKEN:${JSON.stringify(Y)}})}));`;
  const 밖 = { ...process.env };
  for (const k of Object.keys(밖)) if (/^SYNK_/i.test(k)) delete 밖[k];
  const 돌리기 = (로컬, 더 = {}) => {
    const 자식 = require('node:child_process').spawnSync(process.execPath, ['-e', 스크립트], { encoding: 'utf8', cwd: 판.폴더,
      env: { ...밖, NODE_TEST_CONTEXT: '1', LOCALAPPDATA: 로컬, HOME: 로컬, USERPROFILE: 로컬, SYNK_TELEGRAM_BOT_TOKEN: 토큰, ...더 } });
    assert.equal(자식.status, 0, 자식.stderr);
    return JSON.parse(자식.stdout.trim().split(/\r?\n/).pop());
  };
  // ① 기본 설정 파일 없음(환경변수 전용 호스트) ② 기본 telegram.env에 옛 운영 토큰
  for (const [이름, 본] of [['파일 없음', 돌리기(빈로컬)], ['옛 토큰 파일', 돌리기(판.로컬)]]) {
    assert.deepEqual(본.물려받음, [2, 2, 2, 2], `${이름}: 물려받은 SYNK_TELEGRAM_BOT_TOKEN은 격리 여부와 상관없이 코드 2`);
    assert.deepEqual(본.파일도줌, [2, 2, 2, 2], `${이름}: SYNK_TELEGRAM_ENV로 시험 파일을 줘도 SYNK_TELEGRAM_BOT_TOKEN이 앞서므로 코드 2`);
    assert.deepEqual(본.경로B, [null, null, null, null], `${이름}: SYNK_TELEGRAM_BOT_TOKEN을 비우고 호출 env로 SYNK_TELEGRAM_ENV 시험 봇을 주면 허용`);
    assert.deepEqual(본.경로A, [null, null, null, null], `${이름}: 시험 전용 SYNK_TELEGRAM_TEST_BOT_TOKEN이면 허용`);
  }
  // ③ 프로세스 시작부터 SYNK_TELEGRAM_ENV를 물려받은 자리(v6 GB2) — node --test가 운영 봇을 SYNK_TELEGRAM_ENV로만 둔 호스트 환경을 물려받은 것과
  //    가를 수 없으므로 그 파일과 토큰은 시험 자리에서도 운영 보호 목록에 든다. 그 토큰을 다시 시험 봇으로 쓰면 코드 2, 다른 시험 전용 토큰만 허용
  const 시작 = 돌리기(빈로컬, { SYNK_TELEGRAM_ENV: 시험봇설정 });
  assert.deepEqual(시작.물려받음, [2, 2, 2, 2]);
  assert.deepEqual(시작.파일도줌, [2, 2, 2, 2]);
  assert.deepEqual(시작.경로B, [2, 2, 2, 2], '시작 때 물려받은 SYNK_TELEGRAM_ENV는 시험 자리에서도 운영 설정으로 붙잡는다(v6 GB2)');
  assert.deepEqual(시작.경로A, [2, 2, 2, 2], '물려받은 설정 파일의 토큰을 시험 전용 토큰으로 줘도 코드 2');
  assert.deepEqual(시작.경로A다른, [null, null, null, null], '운영 보호 목록과 다른 시험 전용 토큰이면 허용');
});

test('52. 두 스위치 꺼짐 + 경로 불일치(v4 GA2) — 시안 · 액션이 모두 꺼져도 별도 액션 state + 운영 기본 시안 state는 건너뛰기보다 먼저 코드 2', async (t) => {
  const 판 = 판짜기(t);
  fs.mkdirSync(path.dirname(판.시안상태), { recursive: true });
  const 원문 = JSON.stringify({ items: {}, last_update_id: 7 });
  fs.writeFileSync(판.시안상태, 원문);
  const 둘다끔 = { ...판.env, SYNK_PREVIEW_APPROVAL_ENABLED: 'off', SYNK_TELEGRAM_ACTIONS_ENABLED: 'off' };
  const 운영흉내 = { _기본상태: 판.시안상태, _기본장부: 판.장부, 장부: 판.장부 };
  const f = 가짜();
  let r = await 승인.받기({ ...운영흉내, env: 둘다끔, fetchImpl: f.fetchImpl });
  assert.equal(r.ok, false); assert.equal(r.코드, 2, JSON.stringify(r)); assert.match(r.error, /운영 기본/);
  r = await 승인.받기({ ...운영흉내, env: { ...둘다끔, SYNK_TELEGRAM_ACTIONS_STATE: undefined }, 액션상태파일: 판.액션상태, fetchImpl: f.fetchImpl });
  assert.equal(r.코드, 2, JSON.stringify(r));
  assert.equal(f.호출.length, 0, '네트워크 0회');
  assert.equal(fs.readFileSync(판.시안상태, 'utf8'), 원문);
  // 둘 다 격리이거나 액션 state를 명시하지 않았으면 예전처럼 건너뛴다
  assert.equal((await 승인.받기({ 장부: 판.장부, env: 둘다끔, fetchImpl: f.fetchImpl })).skipped, true);
  assert.equal((await 승인.받기({ ...운영흉내, env: { ...둘다끔, SYNK_TELEGRAM_ACTIONS_STATE: undefined }, fetchImpl: f.fetchImpl })).skipped, true);
  assert.equal(f.호출.length, 0);
  // 동기 예약받기(v5 GA1 · CA1)도 두 스위치가 꺼진 판에서 건너뛰기보다 먼저 같은 불일치를 코드 2로 알린다 — 자식 프로세스 0회
  let 자식 = 0; const spawn = () => { 자식++; return { stdout: '', stderr: '', status: 0 }; };
  const 기본시안 = { ...둘다끔, SYNK_PREVIEW_APPROVAL_STATE: undefined };
  const 동기 = 승인.예약받기동기({ env: 기본시안, spawn });
  assert.equal(동기.ok, false); assert.equal(동기.코드, 2, JSON.stringify(동기)); assert.match(동기.error, /운영 기본/);
  const 켬 = 승인.예약받기동기({ env: { ...판.env, SYNK_PREVIEW_APPROVAL_STATE: undefined }, spawn });
  assert.equal(켬.코드, 2, '스위치가 켜져 있어도 같은 판정');
  assert.equal(승인.예약받기동기({ env: 둘다끔, spawn }).skipped, true, '둘 다 별도면 예전처럼 건너뛴다');
  assert.equal(승인.예약받기동기({ env: { ...기본시안, SYNK_TELEGRAM_ACTIONS_STATE: undefined }, spawn }).skipped, true, '액션 state를 명시하지 않았으면 건너뛴다');
  assert.equal(자식, 0);
  assert.equal(fs.existsSync(승인.기본상태경로({ LOCALAPPDATA: 판.로컬 })), false, '운영 기본 시안 state 무접촉');
});

test('53. 깨진 시안 원문이 해시 계산 직후 바뀜(v4 GA1 · CA1 · v5 GB2) — 해시를 잰 바로 그 바이트를 wx로 써서 A 해시 이름에는 A, 잠금 안에서 다시 본 B 해시 이름에는 B가 온전히 들어간다', async (t) => {
  const crypto = require('node:crypto');
  const 판 = 판짜기(t);
  const { it } = await 보내둠(판);
  fs.mkdirSync(path.dirname(판.시안상태), { recursive: true });
  fs.writeFileSync(판.시안상태, '{깨진 A');
  const 시안끔 = { ...판.env, SYNK_PREVIEW_APPROVAL_ENABLED: 'off' };
  // 사전 읽기가 A의 해시를 잰 직후, 보존본을 쓰기 직전에 원본이 다른 깨진 원문 B로 바뀐다(예전 copyFileSync라면 A 이름에 B가 들어갔다)
  const 앞쓰기 = fs.writeFileSync; let 바꿈 = false;
  fs.writeFileSync = function (파일, ...나머지) {
    if (!바꿈 && typeof 파일 === 'string' && 파일.startsWith(`${판.시안상태}.broken-`)) { 바꿈 = true; 앞쓰기.call(this, 판.시안상태, '{깨진 B'); }
    return 앞쓰기.call(this, 파일, ...나머지);
  };
  t.after(() => { fs.writeFileSync = 앞쓰기; });
  const 앞복사 = fs.copyFileSync; let 복사 = 0;
  fs.copyFileSync = function (...인자) { 복사++; return 앞복사.apply(this, 인자); };
  t.after(() => { fs.copyFileSync = 앞복사; });
  const f = 가짜([[액션버튼(5300, 'cb-5300', it, 'ok')]]);
  const r = await 승인.받기({ 예약: true, 장부: 판.장부, env: 시안끔, fetchImpl: f.fetchImpl });
  fs.writeFileSync = 앞쓰기; fs.copyFileSync = 앞복사;
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(바꿈, true);
  assert.equal(복사, 0, '원본 파일을 다시 복사하지 않는다(해시와 내용 사이 TOCTOU 없음)');
  const 이름 = (글) => `${판.시안상태}.broken-${crypto.createHash('sha256').update(Buffer.from(글)).digest('hex').slice(0, 8)}`;
  assert.equal(fs.readFileSync(이름('{깨진 A'), 'utf8'), '{깨진 A');
  assert.equal(fs.readFileSync(이름('{깨진 B'), 'utf8'), '{깨진 B', '잠금 안에서 본 새 깨진 원문도 보존');
  assert.deepEqual(r.깨진시안보존들, [이름('{깨진 A'), 이름('{깨진 B')]);
  assert.equal(r.깨진시안보존, 이름('{깨진 B'));
  // 대기 없음으로 건너뛰는 예약 수신도 보존 경로를 돌려준다(같은 원문은 새 파일을 만들지 않는다)
  fs.writeFileSync(판.시안상태, '{깨진 B');
  const 앞목록 = fs.readdirSync(path.dirname(판.시안상태)).length;
  const 건너뜀 = await 승인.받기({ 예약: true, 장부: 판.장부, env: 시안끔, fetchImpl: 가짜().fetchImpl });
  assert.equal(건너뜀.skipped, true, JSON.stringify(건너뜀)); assert.equal(건너뜀.이유, '대기 없음');
  assert.equal(건너뜀.깨진시안보존, 이름('{깨진 B'));
  assert.equal(fs.readdirSync(path.dirname(판.시안상태)).length, 앞목록);
});

// ── 6차 교차 검수 반영(auto-3p-bus-v6: GA1 · GA2 · GA3 · GA4 · GB1 · GB2 · GB3 · CA1 · CB1) ─────

test('54. 시험 전용 토큰 실호출(v6 CB1) — 보내기 · 콜백수신 · 실행완료가 주입 fetchImpl URL에 SYNK_TELEGRAM_TEST_BOT_TOKEN을 싣고 다른 토큰은 쓰지 않는다', async (t) => {
  const 판 = 판짜기(t);
  const 시험봇 = `777777777:${'T'.repeat(32)}`;
  const { SYNK_TELEGRAM_BOT_TOKEN: _뺌, ...남은 } = 판.env;
  const env = { ...남은, SYNK_TELEGRAM_TEST_BOT_TOKEN: 시험봇 };
  const 주소들 = [];
  const 감쌈 = (f) => ({ ...f, fetchImpl: async (url, init) => { 주소들.push(String(url)); return f.fetchImpl(url, init); } });
  const 확인 = (이름) => {
    assert.ok(주소들.length > 0, `${이름}: 호출이 있어야 한다`);
    for (const u of 주소들) {
      assert.ok(u.startsWith(`https://api.telegram.org/bot${시험봇}/`), `${이름}: 시험 전용 토큰으로 부른다(${u.split('/').pop()})`);
      assert.ok(!u.includes(토큰) && !u.includes(운영토큰), `${이름}: 시험 설정 파일 · 운영 토큰을 쓰지 않는다`);
    }
    주소들.length = 0;
  };
  const f = 감쌈(가짜());
  const r = await 액션.보내기({ kind: 'server-patch', refId: 'p-54', fingerprint: 'fp-54', text: '서버 패치를 반영할까요?', 대상, env, fetchImpl: f.fetchImpl });
  assert.equal(r.ok, true, JSON.stringify(r));
  확인('보내기');
  const it = 항목(판, r.token);
  const cfg = require('../tools/lib/텔레그램시안.js').설정읽기(액션.발송환경({ 격리: true }, env));
  const 받음 = await 액션.콜백수신(액션버튼(5400, 'cb-5400', it, 'ok'), cfg, { env, fetchImpl: 감쌈(가짜()).fetchImpl });
  assert.equal(받음.결정, 'approved', JSON.stringify(받음));
  확인('콜백수신');
  const c = 액션.실행클레임(it.token, { kind: 'server-patch', refId: 'p-54', fingerprint: 'fp-54', env });
  assert.equal(c.ok, true);
  const 끝 = await 액션.실행완료(it.token, { execId: c.execId, status: 'done', summary: '반영', replyText: '반영했어요', env, fetchImpl: 감쌈(가짜()).fetchImpl });
  assert.equal(끝.ok, true); assert.equal(끝.답장?.ok, true, JSON.stringify(끝.답장));
  확인('실행완료');
});

test('55. 격리 발송 환경 · 무음 경보 판정 · CLI 격리(v6 GB1 · GB3) — 부모 판정 토큰과 자식 실제 발송 토큰이 같고, 격리 CLI는 운영 토큰으로 빠져나가지 않는다', (t) => {
  const 판 = 판짜기(t);
  const 보내기 = require('../tools/lib/텔레그램보내기.js');
  const 시험봇 = `777777777:${'T'.repeat(32)}`;
  const { SYNK_TELEGRAM_BOT_TOKEN: _뺌, SYNK_TELEGRAM_ENV: _설정, ...남은 } = 판.env;
  // 발송환경: 격리면 시험 전용 토큰 치환 + 격리 표지
  const e = 액션.발송환경({ 격리: true }, { ...남은, SYNK_TELEGRAM_TEST_BOT_TOKEN: 시험봇 });
  assert.equal(e.SYNK_TELEGRAM_ISOLATED, '1');
  assert.ok(e.SYNK_TELEGRAM_BOT_TOKEN === 시험봇, '치환된 시험 전용 토큰');
  // 무음경보판정: 시험 자리는 막고, 격리 + 시험 전용 토큰이면 env를 함께 돌려준다
  assert.equal(액션.무음경보판정({ env: { ...남은, SYNK_TELEGRAM_TEST_BOT_TOKEN: 시험봇 } }).허용, false, '시험 자리는 늘 막는다');
  const 열림 = 액션.무음경보판정({ env: { ...남은, SYNK_TELEGRAM_TEST_BOT_TOKEN: 시험봇 }, 시험자리: false });
  assert.equal(열림.허용, true, JSON.stringify({ ...열림, env: undefined }));
  assert.equal(열림.env.SYNK_TELEGRAM_ISOLATED, '1'); assert.ok(열림.env.SYNK_TELEGRAM_BOT_TOKEN === 시험봇);
  const 막힘 = 액션.무음경보판정({ env: { ...남은, SYNK_TELEGRAM_BOT_TOKEN: 토큰 }, 시험자리: false });
  assert.equal(막힘.허용, false, '격리 state는 시험 전용 토큰 없이 열지 않는다'); assert.equal(막힘.env, undefined);
  // CLI격리판정: 표지 · 별도 state가 있으면 시험 전용 토큰만, 운영 설정 파일 토큰과 같으면 거절
  assert.match(보내기.CLI격리판정({ ...남은, SYNK_TELEGRAM_BOT_TOKEN: 운영토큰 }).error, /SYNK_TELEGRAM_TEST_BOT_TOKEN/);
  assert.match(보내기.CLI격리판정({ LOCALAPPDATA: 판.로컬, SYNK_TELEGRAM_ISOLATED: '1', SYNK_TELEGRAM_BOT_TOKEN: 토큰 }).error, /SYNK_TELEGRAM_TEST_BOT_TOKEN/);
  assert.match(보내기.CLI격리판정({ LOCALAPPDATA: 판.로컬, SYNK_TELEGRAM_ISOLATED: '1', SYNK_TELEGRAM_TEST_BOT_TOKEN: 운영토큰 }).error, /운영 봇 토큰과 같다/);
  const 통과 = 보내기.CLI격리판정({ ...e });
  assert.equal(통과.격리, true); assert.ok(통과.env.SYNK_TELEGRAM_BOT_TOKEN === 시험봇);
  assert.equal(보내기.CLI격리판정({ LOCALAPPDATA: 판.로컬, SYNK_TELEGRAM_BOT_TOKEN: 운영토큰 }).격리, false, '표지 · 별도 state가 없으면 운영 발송 그대로');
  // CLI 자식 실행: 격리 표지 + 물려받은 토큰만 있으면 네트워크 전에 종료 2(not-started)
  const 글 = path.join(판.폴더, '글.txt'); fs.writeFileSync(글, '시험');
  const 밖 = { ...process.env };
  for (const k of Object.keys(밖)) if (/^SYNK_/i.test(k) || k === 'NODE_TEST_CONTEXT') delete 밖[k];
  const 자식 = require('node:child_process').spawnSync(process.execPath, [require.resolve('../tools/lib/텔레그램보내기.js'), '--파일', 글, '--대상', 대상], {
    encoding: 'utf8', env: { ...밖, LOCALAPPDATA: 판.로컬, SYNK_TELEGRAM_ISOLATED: '1', SYNK_TELEGRAM_BOT_TOKEN: 운영토큰, SYNK_TELEGRAM_ALLOWED_USERS: String(나) } });
  assert.equal(자식.status, 2, 자식.stderr);
  const 결과 = JSON.parse(자식.stdout.trim().split(/\r?\n/).pop());
  assert.equal(결과.delivery, 'not-started'); assert.ok(!자식.stdout.includes(운영토큰));
  // 보내기동기(GB3): 부모가 시험 자리에서 시험 전용 토큰으로 판정하면 자식 env에도 그 토큰과 시험 자리를 싣는다
  let 받은env = null;
  const 동기 = 보내기.보내기동기(대상, '시험', { env: { LOCALAPPDATA: 판.로컬, SYNK_TELEGRAM_ALLOWED_USERS: String(나), SYNK_TELEGRAM_BOT_TOKEN: 토큰, SYNK_TELEGRAM_TEST_BOT_TOKEN: 시험봇 },
    spawn: (_실행, _인자, o) => { 받은env = o.env; return { status: 0, stdout: '{"ok":true,"message_id":"1"}' }; } });
  assert.equal(동기.ok, true);
  assert.ok(받은env.SYNK_TELEGRAM_BOT_TOKEN === 시험봇, '자식 발송 토큰 = 부모 판정 토큰');
  assert.ok(받은env.NODE_TEST_CONTEXT, '부모의 시험 자리를 자식에 전파한다');
});

test('56. 시험 자리의 실제 운영 시안 state 받기(v6 GA1) — fetchImpl을 주입해도 코드 2, last_update_id 무접촉', async (t) => {
  const 운영 = 승인.로드때운영상태경로들()[0];
  const 있던 = fs.existsSync(운영) ? fs.readFileSync(운영) : null;
  const f = 가짜([[{ update_id: 99001, message: { message_id: 1, chat: { id: 나, type: 'private' }, from: { id: 나 }, text: '안녕' } }]]);
  const { SYNK_PREVIEW_APPROVAL_STATE: _뺌, SYNK_TELEGRAM_ACTIONS_STATE: _뺌2, LOCALAPPDATA: _로컬, ...env } = 판짜기(t).env;
  const r = await 승인.받기({ env, fetchImpl: f.fetchImpl });
  assert.equal(r.ok, false); assert.equal(r.코드, 2, JSON.stringify(r)); assert.match(r.error, /실제 운영 시안 승인 state/);
  assert.equal(f.호출.length, 0, '네트워크 0회');
  const 지금 = fs.existsSync(운영) ? fs.readFileSync(운영) : null;
  assert.deepEqual(지금, 있던, '운영 기본 시안 state 무접촉');
});

test('57. 깨진 시안 보존(v6 GA2 · GA3 · CA1) — 파싱 실패 바이트를 그대로 보존, 그 사이 복원된 정상본은 보존 · 덮어쓰기 없이 읽어 쓰고, 부분 보존본은 원자 복구', async (t) => {
  const crypto = require('node:crypto');
  const 판 = 판짜기(t);
  fs.mkdirSync(path.dirname(판.시안상태), { recursive: true });
  const 이름 = (글) => `${판.시안상태}.broken-${crypto.createHash('sha256').update(Buffer.from(글)).digest('hex').slice(0, 8)}`;
  // ① 상태읽기 오류는 파싱에 실패한 바로 그 바이트를 싣는다 — 원본이 바뀐 뒤 보존해도 실패한 바이트가 남는다
  fs.writeFileSync(판.시안상태, '{깨진 C');
  let 오류; try { 승인.상태읽기(판.시안상태); } catch (e) { 오류 = e; }
  assert.ok(Buffer.isBuffer(오류.rawBytes)); assert.equal(오류.rawBytes.toString(), '{깨진 C');
  fs.writeFileSync(판.시안상태, '{깨진 D');
  assert.equal(승인.깨진상태보존(판.시안상태, 오류), 이름('{깨진 C'));
  assert.equal(fs.readFileSync(이름('{깨진 C'), 'utf8'), '{깨진 C');
  assert.equal(fs.existsSync(이름('{깨진 D')), false, '다시 읽은 바이트는 보존하지 않는다');
  // ② 두 읽기 사이 정상본으로 복원되면 보존본을 만들지 않고 복원본을 돌려준다
  const 정상 = JSON.stringify({ items: {}, last_update_id: 42 });
  fs.writeFileSync(판.시안상태, 정상);
  const 다룸 = 승인.깨진상태다루기(판.시안상태, 오류);
  assert.equal(다룸.보존, null); assert.equal(다룸.상태.last_update_id, 42);
  assert.equal(fs.readFileSync(판.시안상태, 'utf8'), 정상);
  // ③ 이전 프로세스가 남긴 부분 보존본(이름과 내용 해시가 맞지 않음)은 완전한 내용으로 원자 덮어쓴다 — 영구 정지 없음
  fs.writeFileSync(판.시안상태, '{깨진 E 끝까지');
  fs.writeFileSync(이름('{깨진 E 끝까지'), '{깨진 E');
  let 오류E; try { 승인.상태읽기(판.시안상태); } catch (e) { 오류E = e; }
  const 링크 = fs.linkSync; let 연결 = 0;
  fs.linkSync = function (...a) { 연결++; return 링크.apply(this, a); };
  t.after(() => { fs.linkSync = 링크; });
  assert.equal(승인.깨진상태보존(판.시안상태, 오류E), 이름('{깨진 E 끝까지'));
  fs.linkSync = 링크;
  assert.equal(연결, 1, '최종 이름은 linkSync로만 만든다');
  assert.equal(fs.readFileSync(이름('{깨진 E 끝까지'), 'utf8'), '{깨진 E 끝까지');
  // ④ 임시 파일 쓰기가 중간에 실패해도 최종 이름에는 아무것도 생기지 않고 임시 파일도 남지 않는다
  fs.writeFileSync(판.시안상태, '{깨진 F');
  let 오류F; try { 승인.상태읽기(판.시안상태); } catch (e) { 오류F = e; }
  const 쓰기 = fs.writeFileSync;
  fs.writeFileSync = function (p, ...a) { if (String(p).endsWith('.tmp')) { 쓰기.call(this, p, '{깨'); const e = new Error('ENOSPC'); e.code = 'ENOSPC'; throw e; } return 쓰기.call(this, p, ...a); };
  t.after(() => { fs.writeFileSync = 쓰기; });
  assert.throws(() => 승인.깨진상태보존(판.시안상태, 오류F), (e) => e === 오류F);
  fs.writeFileSync = 쓰기;
  assert.equal(fs.existsSync(이름('{깨진 F')), false);
  assert.deepEqual(fs.readdirSync(path.dirname(판.시안상태)).filter((x) => x.endsWith('.tmp')), []);
  assert.equal(승인.깨진상태보존(판.시안상태, 오류F), 이름('{깨진 F'), '다음 시도는 정상 보존');
});

test('58. 동기 예약받기 격리 불일치(v6 GA4) — 별도 시안 state만 있고 별도 장부가 없으면 「대기 없음」보다 먼저 코드 2, 자식 0회', (t) => {
  const 판 = 판짜기(t);
  let 자식 = 0; const spawn = () => { 자식++; return { stdout: '{"ok":true}', status: 0 }; };
  const r = 승인.예약받기동기({ env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: undefined }, spawn });
  assert.equal(r.ok, false); assert.equal(r.코드, 2, JSON.stringify(r)); assert.match(r.error, /만 별도다/);
  const 맞음 = 승인.예약받기동기({ env: { ...판.env, SYNK_TELEGRAM_ACTIONS_STATE: undefined }, spawn, 장부: 판.장부 });
  assert.equal(맞음.skipped, true, JSON.stringify(맞음)); assert.equal(맞음.이유, '대기 없음');
  assert.equal(자식, 0);
});
