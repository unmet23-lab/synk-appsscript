// 솔리오 「피드백 · 문의」(renderer/solio-feedback.mjs · src/solio-feedback.cjs). 자료는 모두 지어낸 것이다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { createSolioFeedback as createModel, feedbackDraft, feedbackNotice, feedbackScene, feedbackWhen, FEEDBACK_KEY, FEEDBACK_KINDS, FEEDBACK_MAX } from '../renderer/solio-feedback.mjs';

const require = createRequire(import.meta.url);
const { createSolioFeedback: createService, feedbackInput, FEEDBACK_URL } = require('../src/solio-feedback.cjs');
const ALICE = '11111111-1111-4111-8111-111111111111', BOB = '22222222-2222-4222-8222-222222222222';
const R = n => 'aaaaaaaa-aaaa-4aaa-8aaa-' + String(n).padStart(12, '0');
const source = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');

/* ── 화면 모델 ── */
function memory(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { map, getItem: k => map.get(k) ?? null, setItem: (k, v) => { map.set(k, v); }, removeItem: k => { map.delete(k); } };
}
function model({ answers = [], snap = { ok: true, account: ALICE, version: '0.5.23' }, storage = memory() } = {}) {
  const sends = [], api = { snaps: 0, snap, snapshot: async () => { api.snaps += 1; return typeof api.snap === 'function' ? api.snap() : api.snap; },
    send: async input => { sends.push(input); const a = answers.length > 1 ? answers.shift() : answers[0]; return typeof a === 'function' ? a(input) : a ?? { ok: true, no: 'ABCDEF01', at: '2026-12-02T06:04:00.000Z' }; } };
  let n = 0, paints = 0;
  const m = createModel({ api, storage, uuid: () => R(++n), changed: () => { paints += 1; } });
  return { m, api, sends, storage, paints: () => paints };
}
const draftOf = (storage, who = ALICE) => JSON.parse(storage.map.get(FEEDBACK_KEY + who) || 'null');

test('보내기 전에 나가는 네 가지가 값 그대로 보이고, 보내는 값은 그것뿐이다', async () => {
  const { m, sends } = model();
  await m.open();
  m.setKind('bug');
  m.setText(' 원클릭을 누르면 글이 겹칩니다. ');
  const sc = m.scene();
  assert.deepEqual(sc.sends.rows, [{ k: '글', v: '위에 적은 그대로 17자' }, { k: '종류', v: '고장' }, { k: '앱 버전', v: '0.5.23' }, { k: '계정 번호', v: ALICE }]);
  assert.equal(sc.sends.not, '화면 사진, 기록, 파일, 이 PC의 정보는 보내지 않습니다.');
  assert.equal(sc.main.label, '보내기');
  assert.equal(await m.send(), true);
  assert.deepEqual(sends, [{ requestId: R(1), kind: 'bug', text: ' 원클릭을 누르면 글이 겹칩니다. ', account: ALICE }]);
});

test('받으면 받은 번호와 때를 보이고, 답장을 약속하지 않으며, 안 보낸 글을 지운다', async () => {
  const { m, storage } = model();
  await m.open();
  m.setText('글');
  assert.equal(draftOf(storage).text, '글');
  await m.send();
  const sc = m.scene();
  assert.equal(sc.phase, 'sent');
  assert.equal(sc.say, '잘 받았습니다.');
  assert.deepEqual(sc.facts.map(f => f.k), ['받은 번호', '받은 때', '종류']);
  assert.equal(sc.facts[0].v, 'ABCDEF01');
  assert.match(sc.reply, /앱 안에서는 답장을 드리지 못합니다/);
  assert.doesNotMatch(JSON.stringify(sc), /답장(을)? 드리겠|시간 안에|영업일|곧 답/);
  assert.equal(draftOf(storage), null);
  m.again();
  assert.equal(m.scene().phase, 'edit');
  assert.equal(m.scene().text, '');
  assert.equal(m.scene().sends.rows[3].v, ALICE);
});

test('보내지 못하면 글이 그대로 남고, 같은 글은 같은 번호로 다시 보낸다', async () => {
  const { m, sends, storage } = model({ answers: [{ ok: false, code: 'NETWORK' }, { ok: true, no: 'ABCDEF01', at: null }] });
  await m.open();
  m.setText('끊겨도 남는 글');
  assert.equal(await m.send(), false);
  const sc = m.scene();
  assert.equal(sc.text, '끊겨도 남는 글');
  assert.equal(sc.main.label, '다시 보내기');
  assert.equal(sc.alert, true);
  assert.match(sc.notice, /적은 글은 그대로 있습니다/);
  assert.equal(draftOf(storage).requestId, R(1));
  assert.equal(await m.send(), true);
  assert.equal(sends[0].requestId, sends[1].requestId);
  assert.deepEqual(m.scene().facts.map(f => f.k), ['받은 번호', '종류'], '받은 때를 모르면 적지 않는다');
});

test('글이나 종류를 고치면 새 번호로 보낸다', async () => {
  const { m, sends } = model({ answers: [{ ok: false, code: 'NETWORK' }] });
  await m.open();
  m.setText('처음 글');
  await m.send();
  m.setText('고친 글');
  assert.equal(m.scene().notice, '');
  assert.equal(m.scene().main.label, '보내기');
  await m.send();
  m.setKind('question');
  await m.send();
  assert.deepEqual(sends.map(s => s.requestId), [R(1), R(2), R(3)]);
});

test('닫거나 앱을 다시 켜도 안 보낸 글은 이 PC에 계정마다 남고, 다른 계정에는 보이지 않는다', async () => {
  const storage = memory();
  const a = model({ answers: [{ ok: false, code: 'NETWORK' }], storage });
  await a.m.open();
  a.m.setKind('question');
  a.m.setText('나중에 보낼 글');
  await a.m.send();
  a.m.close();
  const other = model({ snap: { ok: true, account: BOB, version: '0.5.23' }, storage });
  await other.m.open();
  assert.equal(other.m.scene().text, '');
  const again = model({ storage });
  await again.m.open();
  const sc = again.m.scene();
  assert.equal(sc.text, '나중에 보낼 글');
  assert.equal(sc.kinds.find(k => k.on).id, 'question');
  assert.equal(sc.notice, '지난번에 보내지 않은 글을 불러왔습니다.');
  assert.equal(sc.alert, false);
  await again.m.send();
  assert.equal(again.sends[0].requestId, R(1), '앱을 다시 켠 뒤에도 처음 번호로 보내 두 번 저장되지 않는다');
  again.m.close();
  const empty = model({ storage });
  await empty.m.open();
  assert.equal(empty.m.scene().text, '');
  // 글을 모두 지우면 남기지 않는다
  empty.m.setText('지울 글');
  empty.m.setText('  ');
  assert.equal(draftOf(storage), null);
});

test('빈 글은 보내지 않고 알린다. 글자 수는 2,000자에서 멈춘다', async () => {
  const { m, sends } = model();
  await m.open();
  m.setText('   ');
  assert.equal(await m.send(), false);
  assert.equal(m.scene().notice, '글을 먼저 적어 주세요.');
  m.setText('가'.repeat(2100));
  assert.equal(m.scene().text.length, FEEDBACK_MAX);
  assert.equal(m.scene().count, '2,000 / 2,000자');
  assert.equal(sends.length, 0);
});

test('보내는 동안 또 누르거나 글을 고쳐도 한 번만 나간다', async () => {
  let release;
  const { m, sends } = model({ answers: [() => new Promise(r => { release = r; })] });
  await m.open();
  m.setText('한 번만');
  const going = m.send();
  assert.equal(m.scene().main.busy, true);
  assert.equal(m.scene().main.label, '보내고 있습니다');
  assert.equal(await m.send(), false);
  m.setText('보내는 사이 고침');
  m.setKind('bug');
  release({ ok: true, no: 'ABCDEF01', at: null });
  await going;
  assert.equal(sends.length, 1);
  assert.equal(sends[0].text, '한 번만');
});

test('보내는 사이 창을 닫으면 글이 남고, 늦게 받았다는 답이 오면 그 글만 지운다', async () => {
  let release;
  const storage = memory();
  const { m } = model({ answers: [() => new Promise(r => { release = r; })], storage });
  await m.open();
  m.setText('닫고 나간 글');
  let going = m.send();
  m.close();
  assert.equal(draftOf(storage).text, '닫고 나간 글');
  release({ ok: true, no: 'ABCDEF01', at: null });
  await going;
  assert.equal(draftOf(storage), null);
  // 그사이 새 글을 적었으면 그 글은 지우지 않는다
  await m.open();
  m.setText('둘째 글');
  going = m.send();
  m.close();
  await m.open();
  m.setText('둘째 글을 고친 글');
  release({ ok: true, no: 'ABCDEF01', at: null });
  await going;
  assert.equal(draftOf(storage).text, '둘째 글을 고친 글');
  assert.equal(m.scene().phase, 'edit');
  // 다시 연 창에 보내던 그 글이 그대로 서 있으면 받았다고 알리고, 닫아도 다시 남지 않는다(카본 A2)
  going = m.send();
  m.close();
  await m.open();
  assert.equal(m.scene().text, '둘째 글을 고친 글');
  release({ ok: true, no: 'ABCDEF02', at: null });
  await going;
  assert.equal(m.scene().phase, 'sent');
  assert.equal(m.scene().facts[0].v, 'ABCDEF02');
  m.close();
  assert.equal(draftOf(storage), null);
});

test('앱 버전과 계정 번호를 보이지 못한 채로는 보내지 않는다', async () => {
  const { m, api, sends } = model({ snap: { ok: false, code: 'SIGN_IN_REQUIRED' } });
  await m.open();
  assert.equal(m.scene().sends.rows[3].v, '확인하지 못함');
  m.setText('글');
  await m.send();
  assert.match(m.scene().notice, /로그인을 확인하지 못해/);
  assert.match(m.scene().kept, /남겨 두지 못합니다/, '남기지 못하는 동안에는 남는다고 말하지 않는다');
  api.snap = { ok: true, account: ALICE, version: '0.5.23' };
  assert.equal(await m.send(), false, '방금 읽은 값은 손님이 아직 보지 못했다');
  assert.match(m.scene().notice, /한 번 더 눌러/);
  assert.equal(m.scene().alert, false);
  assert.equal(m.scene().sends.rows[3].v, ALICE);
  assert.equal(sends.length, 0);
  assert.equal(await m.send(), true);
  assert.equal(sends.length, 1);
});

test('계정을 읽는 사이에 적은 글도 읽고 나면 이 PC에 남고, 앞서 남은 글보다 먼저다', async () => {
  let give;
  const storage = memory({ [FEEDBACK_KEY + ALICE]: JSON.stringify({ kind: 'bug', text: '앞서 남은 글' }) });
  const { m } = model({ snap: () => new Promise(r => { give = r; }), storage });
  const loading = m.open();
  m.setText('먼저 적은 글');
  assert.match(m.scene().kept, /남겨 두지 못합니다/, '계정을 읽는 동안에도 닫으면 글이 남지 않는다고 알린다');
  give({ ok: true, account: ALICE, version: '0.5.23' });
  await loading;
  assert.equal(m.scene().text, '먼저 적은 글');
  assert.equal(draftOf(storage).text, '먼저 적은 글');
  assert.equal(m.scene().notice, '');
  // 빈칸만 들어왔으면 남은 글을 지우지 않고 불러온다(다시 검수 FA2)
  const again = memory({ [FEEDBACK_KEY + ALICE]: JSON.stringify({ kind: 'bug', text: '앞서 남은 글' }) });
  const blank = model({ snap: () => new Promise(r => { give = r; }), storage: again });
  const wait = blank.m.open();
  blank.m.setText(' \n');
  give({ ok: true, account: ALICE, version: '0.5.23' });
  await wait;
  assert.equal(blank.m.scene().text, '앞서 남은 글');
  assert.equal(draftOf(again).text, '앞서 남은 글');
});

test('본체 다리가 없거나 던져도 창은 서고 까닭을 말한다', async () => {
  const none = createModel({ api: null });
  await none.open();
  none.setText('글');
  await none.send();
  assert.equal(none.scene().notice, '이 창에서는 보낼 수 없습니다.');
  const { m } = model({ answers: [() => { throw new Error('ipc'); }], snap: () => { throw new Error('ipc'); } });
  await m.open();
  assert.equal(m.scene().sends.rows[2].v, '확인하지 못함');
});

test('서버가 막은 까닭마다 손님이 할 일을 말하고, 글이 남았다고 알린다', () => {
  for (const code of ['NETWORK', 'DAILY_LIMIT', 'FULL', 'CONFLICT']) assert.match(feedbackNotice(code), /적은 글은 그대로 있습니다/, code);
  assert.match(feedbackNotice('DAILY_LIMIT'), /하루에 열 번까지/);
  assert.doesNotMatch(feedbackNotice('BUSY'), /인터넷/);
  assert.match(feedbackNotice('ACCOUNT_CHANGED'), /계정이 바뀌어 보내지 않았습니다/);
  assert.equal(feedbackNotice('무엇이든'), feedbackNotice('NETWORK'));
  // 화면 글에는 내부 말이 없다
  const all = JSON.stringify([feedbackScene({ phase: 'edit', kind: 'idea', text: '글', snap: null, notice: '' }), feedbackScene({ phase: 'sent', kind: 'bug', receipt: { no: 'ABCDEF01', at: '2026-12-02T06:04:00.000Z' } })]);
  assert.doesNotMatch(all, /한 번에 처리|섭니다|서버|토큰|—/);
  assert.ok(FEEDBACK_KINDS.every(k => k.hint.endsWith('주세요.')));
});

test('적어 둔 글의 꼴이 깨졌으면 없는 것으로 친다', () => {
  assert.equal(feedbackDraft(null), null);
  assert.equal(feedbackDraft('{'), null);
  assert.equal(feedbackDraft(JSON.stringify({ text: ' ' })), null);
  assert.deepEqual(feedbackDraft(JSON.stringify({ kind: 'x', text: '글', requestId: '<b>' })), { kind: 'idea', text: '글', requestId: null });
  assert.equal(feedbackWhen('x'), '');
  assert.match(feedbackWhen('2026-12-02T06:04:00.000Z'), /^12월 \d+일 (오전|오후) \d{1,2}:04$/);
});

/* ── 본체 ── */
const good = { requestId: R(1), kind: 'bug', text: '지어낸 글', account: ALICE };
function service({ respond = () => ({ status: 200, body: { version: 1, receipt: { no: 'ABCDEF01', at: '2026-12-02T06:04:00.000Z' }, duplicate: false } }), login = { id: ALICE, generation: 3 }, token = 'tok', timeoutMs } = {}) {
  const calls = [], state = { login, token };
  const s = createService({ version: '0.5.23', current: () => state.login, getAccessToken: async () => { if (typeof state.token === 'function') return state.token(); return state.token; }, timeoutMs,
    fetcher: async (url, init) => { calls.push({ url, init, body: JSON.parse(init.body) }); const r = await respond(init); return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body), { status: r.status }); } });
  return { s, calls, state };
}

test('본체는 고정 주소로 글 · 종류 · 앱 판 · 번호만 보낸다. 쿠키를 싣지 않고 이동을 따르지 않는다', async () => {
  const { s, calls } = service();
  assert.deepEqual(await s.snapshot(), { ok: true, account: ALICE, version: '0.5.23' });
  assert.deepEqual(await s.send({ ...good, text: ' 첫 줄\r\n둘\u0000째 줄 ', log: 'x', path: 'C:\\a' }), { ok: true, no: 'ABCDEF01', at: '2026-12-02T06:04:00.000Z' });
  assert.equal(calls[0].url, FEEDBACK_URL);
  assert.equal(FEEDBACK_URL, 'https://workspace.synk.im/api/native/solio/feedback');
  assert.deepEqual(calls[0].body, { requestId: R(1), kind: 'bug', text: '첫 줄\n둘째 줄', appVersion: '0.5.23' });
  assert.equal(calls[0].init.credentials, 'omit');
  assert.equal(calls[0].init.redirect, 'error');
  assert.deepEqual(Object.keys(calls[0].init.headers).sort(), ['Authorization', 'Content-Type']);
});

test('꼴이 맞지 않는 값은 보내지 않는다', async () => {
  const { s, calls } = service();
  for (const bad of [null, {}, { ...good, requestId: 'x' }, { ...good, kind: 'x' }, { ...good, text: ' \u0001 ' }, { ...good, text: '가'.repeat(2001) }, { ...good, account: '' }]) assert.equal((await s.send(bad)).code, 'VALUE');
  assert.equal(feedbackInput({ ...good, account: ALICE.toUpperCase() }).account, ALICE);
  assert.equal(calls.length, 0);
});

test('로그인이 없거나, 화면이 보인 계정과 다르거나, 토큰을 받는 사이 로그인이 바뀌면 보내지 않는다', async () => {
  const out = service({ login: null });
  assert.equal((await out.s.snapshot()).ok, false);
  assert.equal((await out.s.send(good)).code, 'LOGIN');
  const other = service({ login: { id: BOB, generation: 1 } });
  assert.equal((await other.s.send(good)).code, 'ACCOUNT_CHANGED');
  for (const next of [{ id: BOB, generation: 4 }, { id: ALICE, generation: 4 }, null]) {
    const f = service();
    f.state.token = () => { f.state.login = next; return 'tok'; };
    assert.equal((await f.s.send(good)).code, 'ACCOUNT_CHANGED');
    assert.equal(f.calls.length, 0);
  }
  const broken = service({ token: () => { throw new Error('keychain'); } });
  assert.equal((await broken.s.send(good)).code, 'LOGIN');
  assert.equal((await service({ token: 'a b' }).s.send(good)).code, 'LOGIN');
  // 인터넷이 끊겨 토큰을 다시 받지 못한 것은 로그인 문제라고 말하지 않는다. 돌아오면 같은 창에서 다시 보낸다
  const off = service();
  off.state.token = () => { off.state.login = null; throw Object.assign(new Error('offline'), { retryable: true }); };
  assert.equal((await off.s.send(good)).code, 'NETWORK');
  assert.equal((await off.s.send(good)).code, 'NETWORK');
  // 끊긴 채 창을 새로 열어도 같은 말을 한다
  assert.deepEqual(await off.s.snapshot(), { ok: false, code: 'NETWORK' });
  off.state.token = () => { off.state.login = { id: ALICE, generation: 4 }; return 'back'; };
  assert.equal((await off.s.send(good)).ok, true);
  assert.equal(off.calls.length, 1);
  assert.equal(off.calls[0].init.headers.Authorization, 'Bearer back');
  const back = service({ login: null });
  back.state.token = () => { back.state.login = { id: ALICE, generation: 5 }; return 'tok'; };
  assert.deepEqual(await back.s.snapshot(), { ok: true, account: ALICE, version: '0.5.23' });
  const out2 = service({ login: null, token: () => { throw new Error('AUTH_REQUIRED'); } });
  assert.deepEqual(await out2.s.snapshot(), { ok: false, code: 'SIGN_IN_REQUIRED' });
  const swap = service({ login: null });
  swap.state.token = () => { swap.state.login = { id: BOB, generation: 5 }; return 'tok'; };
  assert.equal((await swap.s.send(good)).code, 'ACCOUNT_CHANGED');
  assert.equal(swap.calls.length, 0);
  // 되찾는 사이 계정이 바뀌어도, 되찾기로 받은 남의 토큰은 실리지 않는다(GPT GA1)
  const race = service({ login: null });
  let asked = 0;
  race.state.token = () => {
    asked += 1;
    if (asked > 1) return 'alice-token';
    race.state.login = { id: BOB, generation: 5 };
    queueMicrotask(() => { race.state.login = { id: ALICE, generation: 6 }; });
    return 'bob-token';
  };
  const raced = await race.s.send(good);
  assert.ok(race.calls.every(c => c.init.headers.Authorization === 'Bearer alice-token'), 'BOB의 토큰은 어느 요청에도 없다');
  assert.equal(raced.ok, true);
  // 토큰을 받는 사이 다른 계정에 다녀왔으면(번호가 바뀜) 보내지 않는다
  const around = service({ login: { id: ALICE, generation: 6 } });
  around.state.token = () => { around.state.login = { id: ALICE, generation: 8 }; return 'late'; };
  assert.equal((await around.s.send(good)).code, 'ACCOUNT_CHANGED');
  assert.equal(around.calls.length, 0);
  const gone = service({ login: null, token: () => 'tok' });
  assert.equal((await gone.s.send(good)).code, 'LOGIN');
  assert.equal(gone.calls.length, 0);
});

test('서버의 정해진 실패와 이상한 답을 앱의 까닭으로 바꾼다. 원본 글은 돌려주지 않는다', async () => {
  const cases = [[401, 'AUTH_REQUIRED', 'LOGIN'], [403, 'ACCOUNT_UNAVAILABLE', 'LOGIN'], [429, 'DAILY_LIMIT', 'DAILY_LIMIT'], [413, 'TEXT_TOO_LONG', 'TOO_LONG'], [409, 'CONFLICT', 'CONFLICT'], [503, 'FULL', 'FULL'], [400, 'INVALID_INPUT', 'VALUE'],
    [429, 'RATE_LIMITED', 'NETWORK'], [503, 'TEMPORARY_UNAVAILABLE', 'NETWORK'], [404, 'NOT_FOUND', 'NETWORK'], [500, 'x', 'NETWORK']];
  for (const [status, code, app] of cases) assert.deepEqual(await service({ respond: () => ({ status, body: { error: { code, retryable: false, detail: '비밀' } } }) }).s.send(good), { ok: false, code: app }, code);
  for (const body of ['', '<html>', { version: 1 }, { version: 2, receipt: { no: 'ABCDEF01' } }, { version: 1, receipt: { no: '<img src=x>' } }]) assert.equal((await service({ respond: () => ({ status: 200, body }) }).s.send(good)).code, 'NETWORK');
  assert.deepEqual(await service({ respond: () => ({ status: 200, body: { version: 1, receipt: { no: 'ABCDEF01', at: 'x' }, duplicate: true } }) }).s.send(good), { ok: true, no: 'ABCDEF01', at: null });
  assert.equal((await service({ respond: () => { throw new Error('ECONNRESET'); } }).s.send(good)).code, 'NETWORK');
  assert.equal((await service({ respond: () => ({ status: 200, body: 'x'.repeat(70000) }) }).s.send(good)).code, 'NETWORK');
});

test('답이 없으면 시간 한도에서 끊고 다시 보낼 수 있다. 보내는 사이 또 부르면 한 번만 나간다', async () => {
  let release;
  const { s, calls } = service({ respond: () => new Promise(r => { release = r; }) });
  const first = s.send(good);
  await new Promise(r => setTimeout(r, 5));
  assert.equal((await s.send(good)).code, 'BUSY');
  release({ status: 200, body: { version: 1, receipt: { no: 'ABCDEF01' } } });
  assert.equal((await first).ok, true);
  assert.equal(calls.length, 1);
  const slow = service({ timeoutMs: 30, respond: init => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('timeout')))) });
  assert.equal((await slow.s.send(good)).code, 'NETWORK');
  assert.equal((await slow.s.send(good)).code, 'NETWORK', '끊긴 뒤에도 막히지 않는다');
});

test('다리(preload)는 정해진 네 칸만 건네고, 본체는 앱 판과 계정을 스스로 붙인다', async () => {
  const preload = source('src/preload.cjs'), at = preload.indexOf('  solioFeedback:Object.freeze({'), end = preload.indexOf('\n  }),', at) + 5;
  const sent = [];
  const bridge = vm.runInNewContext('({' + preload.slice(at, end) + '})', { Object, Promise, ipcRenderer: { invoke: (...args) => { sent.push(JSON.parse(JSON.stringify(args))); return Promise.resolve({ ok: true }); } } }).solioFeedback;
  await bridge.snapshot();
  await bridge.send({ ...good, appVersion: '9.9.9', log: 'x' });
  assert.deepEqual(sent, [['synk:solio-feedback-snapshot'], ['synk:solio-feedback-send', good]]);
  for (const bad of [null, {}, { ...good, kind: 'x' }, { ...good, text: '가'.repeat(2001) }, { ...good, text: 1 }]) assert.equal((await bridge.send(bad)).code, 'VALUE');
  assert.equal(sent.length, 2);
  const main = source('src/main.cjs');
  assert.match(main, /'synk:solio-feedback-send':input=>solioFeedbackCall\(service=>service\.send\(input\)\)/);
  assert.match(main, /createSolioFeedback\(\{version:app\.getVersion\(\),getAccessToken:\(\)=>auth\.getAccessToken\(\)/);
});

test('원클릭 로비에서 연 창도 로비로 보고 검정 막을 씌우지 않는다. 검정 방에서만 .dark다(Fable 검수 F5)', async () => {
  const { feedbackOverDarkRoom } = await import('../renderer/solio-feedback-view.mjs');
  const stage = lobby => ({ dataset: lobby ? { lobby } : {} });
  assert.equal(feedbackOverDarkRoom(stage('todo')), false, '오늘 로비');
  assert.equal(feedbackOverDarkRoom(stage('oneclick')), false, '원클릭 로비');
  assert.equal(feedbackOverDarkRoom({ dataset: { lobby: 'oneclick', lobbyTheme: 'dark' } }), false, '다크 로비도 --sf-* 값으로 그린다');
  assert.equal(feedbackOverDarkRoom(stage('')), true, '검정 방');
  assert.equal(feedbackOverDarkRoom(null), true, '무대가 없으면 검정 방으로 본다');
  const view = source('renderer/solio-feedback-view.mjs'), css = source('renderer/solio-feedback.css');
  assert.ok(view.includes("dialog.classList.toggle('dark', feedbackOverDarkRoom(doc.querySelector('#portal-entry .orb-stage')));"));
  assert.ok(!view.includes("dataset.lobby !== 'todo'"));
  // 로비 막과 단추는 테마를 따르는 값으로, 검정 방만 검정 막과 흰 단추다
  assert.ok(css.includes('dialog.sf::backdrop{background:var(--sf-backdrop)}'));
  assert.ok(css.includes('dialog.sf.dark::backdrop{background:#000}'));
  assert.ok(/html\[data-theme="night"\] dialog\.sf\{[^}]*--sf-backdrop:rgba\(10,10,12,\.86\)/.test(css));
});
