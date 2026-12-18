// 솔리오 「피드백 · 문의」(renderer/solio-feedback.mjs · src/solio-feedback.cjs). 자료는 모두 지어낸 것이다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { createSolioFeedback as createModel, feedbackDraft, feedbackNotice, feedbackScene, feedbackShot, feedbackWhen, FEEDBACK_KEY, FEEDBACK_KINDS, FEEDBACK_MAX, FEEDBACK_SHOTS } from '../renderer/solio-feedback.mjs';

const require = createRequire(import.meta.url);
const { createSolioFeedback: createService, feedbackInput, drawShot, FEEDBACK_URL, SHOT_BYTES, SHOT_RAW_BYTES } = require('../src/solio-feedback.cjs');
const ALICE = '11111111-1111-4111-8111-111111111111', BOB = '22222222-2222-4222-8222-222222222222';
const R = n => 'aaaaaaaa-aaaa-4aaa-8aaa-' + String(n).padStart(12, '0');
const source = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');

/* ── 화면 모델 ── */
function memory(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { map, getItem: k => map.get(k) ?? null, setItem: (k, v) => { map.set(k, v); }, removeItem: k => { map.delete(k); } };
}
function model({ answers = [], snap = { ok: true, account: ALICE, version: '0.5.23' }, storage = memory(), capture, shot, captureWait } = {}) {
  const sends = [], api = { snaps: 0, snap, snapshot: async () => { api.snaps += 1; return typeof api.snap === 'function' ? api.snap() : api.snap; },
    ...(capture ? { capture } : {}), ...(shot ? { shot } : {}),
    send: async input => { sends.push(input); const a = answers.length > 1 ? answers.shift() : answers[0]; return typeof a === 'function' ? a(input) : a ?? { ok: true, no: 'ABCDEF01', at: '2026-12-02T06:04:00.000Z' }; } };
  let n = 0, paints = 0;
  const m = createModel({ api, storage, uuid: () => R(++n), changed: () => { paints += 1; }, ...(captureWait ? { captureWait } : {}) });
  return { m, api, sends, storage, paints: () => paints };
}
const draftOf = (storage, who = ALICE) => JSON.parse(storage.map.get(FEEDBACK_KEY + who) || 'null');

test('보내기 전에 나가는 다섯 가지가 값 그대로 보이고(사진이 없으면 「없음」), 보내는 값은 그것뿐이다', async () => {
  const { m, sends } = model();
  await m.open();
  m.setKind('bug');
  m.setText(' 원클릭을 누르면 글이 겹칩니다. ');
  const sc = m.scene();
  assert.deepEqual(sc.sends.rows, [{ k: '글', v: '위에 적은 그대로 17자' }, { k: '종류', v: '고장' }, { k: '앱 버전', v: '0.5.23' }, { k: '계정 번호', v: ALICE }, { k: '화면 사진', v: '없음' }]);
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
  assert.equal(m.editing(), false, '보내는 동안에는 글과 사진을 고칠 수 없다(카본 화면 A4)');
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
  assert.match(m.scene().lose, /남겨 두지 못합니다/, '남기지 못하는 동안에는 남는다고 말하지 않는다');
  assert.equal(m.scene().kept, '');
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
  assert.match(m.scene().lose, /남겨 두지 못합니다/, '계정을 읽는 동안에도 닫으면 글이 남지 않는다고 알린다');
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
/* ── 화면 사진(12-18) ── */
const SHOT = (n = 0, bytes = 204800) => ({ data: 'SHOT' + n, width: 1920, height: 1200, bytes });
const screenAt = async () => ({ ok: true, shot: SHOT(0) });
const tick = (ms = 5) => new Promise(r => setTimeout(r, ms));

test('창을 열 때 찍은 지금 화면은 「고장」일 때만 처음부터 함께 가고, 손님이 한 번 고르면 종류를 바꿔도 그대로다', async () => {
  const { m, sends } = model({ capture: screenAt });
  await m.open();
  assert.equal(await m.capture(), true);
  assert.equal(await m.capture(), false, '한 번 연 창에서는 한 번만 찍는다');
  let sc = m.scene();
  assert.deepEqual(sc.shots.items.map(i => [i.id, i.label, i.on, i.screen, i.size]), [['screen', '지금 화면', false, true, '200KB']]);
  assert.equal(sc.sends.rows.at(-1).v, '없음');
  assert.equal(sc.sends.not, '화면 사진, 기록, 파일, 이 PC의 정보는 보내지 않습니다.');
  assert.equal(sc.shots.care, '');
  m.setKind('bug');
  sc = m.scene();
  assert.equal(sc.shots.items[0].on, true);
  assert.deepEqual(sc.sends.rows.at(-1), { k: '화면 사진', v: '1장, 200KB' });
  assert.equal(sc.sends.not, '사진은 위에서 고른 것만 갑니다. 기록, 다른 파일, 이 PC의 정보는 보내지 않습니다.');
  assert.equal(sc.shots.care, '사진에 다른 사람의 연락처나 비밀번호가 보이면 빼고 보내 주세요.');
  m.setScreen(false);
  m.setKind('idea'); m.setKind('bug');
  assert.equal(m.scene().shots.items[0].on, false, '손님이 끈 사진은 「고장」으로 돌아와도 꺼져 있다');
  m.setScreen(true);
  m.setText('사진과 함께 보냅니다');
  assert.equal(await m.send(), true);
  assert.deepEqual(sends[0], { requestId: R(1), kind: 'bug', text: '사진과 함께 보냅니다', account: ALICE, shots: ['SHOT0'] });
  assert.deepEqual(m.scene().facts.at(-1), { k: '화면 사진', v: '1장' });
  // 하나 더 보낼 때도 열 때 찍은 화면은 남고, 처음 값(의견, 끔)으로 돌아간다
  m.again();
  assert.deepEqual(m.scene().shots.items.map(i => [i.id, i.on]), [['screen', false]]);
});

test('찍기가 실패하거나 늦으면 사진 없이 열고, 늦게 온 사진은 창이 함께 찍혔을 수 있어 버린다', async () => {
  let release;
  const late = model({ capture: () => new Promise(r => { release = r; }), captureWait: 20 });
  await late.m.open();
  assert.equal(await late.m.capture(), false);
  release({ ok: true, shot: SHOT(1) });
  await tick();
  assert.deepEqual(late.m.scene().shots.items, []);
  assert.ok(late.m.scene().shots.add, '다른 사진은 붙일 수 있다');
  for (const capture of [async () => ({ ok: false, code: 'CAPTURE' }), async () => { throw Error('x'); }, async () => ({ ok: true, shot: { data: '', width: 1, height: 1, bytes: 1 } })]) {
    const t = model({ capture });
    await t.m.open();
    assert.equal(await t.m.capture(), false);
    assert.equal(t.m.scene().shots.items.length, 0);
  }
  const none = model();
  await none.m.open();
  assert.equal(await none.m.capture(), false, '본체 다리에 찍기가 없으면 찍지 않는다');
  // 닫은 뒤에 온 사진도 버린다
  let give;
  const closed = model({ capture: () => new Promise(r => { give = r; }) });
  await closed.m.open();
  const taking = closed.m.capture();
  await tick();
  closed.m.close();
  give({ ok: true, shot: SHOT(2) });
  assert.equal(await taking, false);
});

test('사진은 지금 화면까지 세 장이고, 붙이는 동안에는 보내지 않으며, 빼면 다시 붙일 수 있다', async () => {
  let hold;
  const { m, sends } = model({ capture: screenAt, shot: input => (input.bytes === 'wait' ? new Promise(r => { hold = r; }) : Promise.resolve({ ok: true, shot: SHOT(input.bytes, 102400) })) });
  await m.open(); await m.capture();
  m.setText('두 장 더 붙입니다');
  assert.equal(m.room(), FEEDBACK_SHOTS - 1);
  const adding = m.addShot('wait');
  assert.equal(m.room(), 1);
  assert.equal(m.scene().shots.add.label, '사진을 붙이는 중');
  assert.equal(await m.send(), false);
  assert.equal(m.scene().notice, '사진을 붙이는 중입니다. 잠시 뒤 다시 눌러 주세요.');
  assert.equal(sends.length, 0);
  hold({ ok: true, shot: SHOT(1, 102400) });
  assert.equal(await adding, true);
  assert.equal(await m.addShot(2), true);
  assert.equal(m.room(), 0);
  assert.equal(m.scene().shots.add, null);
  assert.equal(m.scene().shots.hint, '사진은 지금 화면까지 3장을 보낼 수 있습니다.');
  assert.equal(await m.addShot(3), false);
  assert.equal(m.scene().shots.note, '사진은 지금 화면까지 3장을 보낼 수 있습니다.');
  assert.deepEqual(m.scene().shots.items.map(i => i.label), ['지금 화면', '붙인 사진 1', '붙인 사진 2']);
  m.dropShot('x1');
  assert.deepEqual(m.scene().shots.items.map(i => [i.label, i.data]), [['지금 화면', 'SHOT0'], ['붙인 사진 1', 'SHOT2']]);
  assert.equal(m.room(), 1);
  assert.equal(m.scene().shots.note, '');
  // 의견이라 지금 화면은 꺼져 있고, 붙인 사진만 간다
  assert.equal(await m.send(), true);
  assert.deepEqual(sends[0].shots, ['SHOT2']);
  assert.deepEqual(m.scene().facts.at(-1), { k: '화면 사진', v: '1장' });
  m.again();
  assert.equal(m.scene().shots.items.length, 1, '붙인 사진은 하나 더 보낼 때 비운다');
});

test('본체가 못 붙인 까닭을 사진 칸에 알린다', async () => {
  const { m } = model({ shot: async input => ({ ok: false, code: input.bytes }) });
  await m.open();
  for (const [code, says] of [['SHOT_TYPE', 'PNG나 JPG 사진만 붙일 수 있습니다.'], ['SHOT_BIG', '사진이 너무 커서 붙이지 못했습니다. 화면 일부만 잘라 다시 붙여 주세요.'], ['ELSE', '사진을 붙이지 못했습니다. 한 번 더 해 주세요.']]) {
    assert.equal(await m.addShot(code), false);
    assert.equal(m.scene().shots.note, says, code);
  }
  m.noteShot('');
  assert.equal(m.scene().shots.note, '');
  assert.equal(m.scene().shots.items.length, 0);
  const broken = model({ shot: async () => { throw Error('x'); } });
  await broken.m.open();
  assert.equal(await broken.m.addShot(1), false);
  assert.equal(broken.m.scene().shots.note, '사진을 붙이지 못했습니다. 한 번 더 해 주세요.');
  assert.equal(feedbackShot({ data: 'a', width: 0, height: 1, bytes: 1 }), null);
  assert.deepEqual(feedbackShot({ data: 'a', width: 10.4, height: 7, bytes: 99, extra: 1 }), { data: 'a', width: 10, height: 7, bytes: 99 });
});

test('사진을 바꾸면 새 번호로 보낸다. 사진과 함께 보내려던 글은 이 PC에 사진 없이 남고, 다시 열어도 그 번호를 쓰지 않는다', async () => {
  const storage = memory();
  const { m, sends } = model({ storage, answers: [{ ok: false, code: 'NETWORK' }], capture: screenAt, shot: async input => ({ ok: true, shot: SHOT(input.bytes) }) });
  await m.open(); await m.capture();
  m.setKind('bug'); m.setText('사진이 있는 고장');
  assert.equal(await m.send(), false);
  const first = sends[0].requestId;
  assert.deepEqual(draftOf(storage), { kind: 'bug', text: '사진이 있는 고장', requestId: first, shots: true });
  assert.ok(!JSON.stringify(draftOf(storage)).includes('SHOT0'), '사진 자체는 적지 않는다');
  assert.equal(await m.send(), false);
  assert.equal(sends[1].requestId, first, '같은 사진이면 같은 번호다');
  await m.addShot(5);
  assert.equal(await m.send(), false);
  assert.notEqual(sends[2].requestId, first);
  m.setScreen(false);
  assert.equal(await m.send(), false);
  assert.notEqual(sends[3].requestId, sends[2].requestId);
  m.close();
  await m.open();
  assert.equal(m.scene().text, '사진이 있는 고장');
  assert.equal(feedbackDraft(storage.map.get(FEEDBACK_KEY + ALICE)).requestId, null);
  assert.equal(m.scene().shots.items.length, 0, '사진은 다시 열 때 새로 찍는다');
});

test('사진과 함께 보내던 글도 창을 닫은 뒤 받았다는 답이 오면 지우고, 다시 연 창에 그 글이 그대로면 받았다고 알린다(카본 화면 A1)', async () => {
  let release;
  const storage = memory();
  const { m, sends } = model({ storage, answers: [() => new Promise(r => { release = r; })], capture: screenAt, shot: async input => ({ ok: true, shot: SHOT(input.bytes) }) });
  await m.open(); await m.capture();
  m.setKind('bug'); m.setText('사진과 보낸 고장');
  let going = m.send();
  m.close();
  assert.equal(draftOf(storage).shots, true);
  assert.equal(feedbackDraft(storage.map.get(FEEDBACK_KEY + ALICE)).requestId, null, '다시 보낼 때는 새 번호다');
  release({ ok: true, no: 'ABCDEF01', at: null });
  assert.equal(await going, true);
  assert.equal(draftOf(storage), null, '받은 글은 이 PC에 남지 않는다');
  // 보내다 닫고 다시 열면 그 글이 서 있다. 창은 열 때마다 지금 화면을 다시 찍어 붙인다(「고장」이면 켬). 그대로인 채로 받았다는 답이 오면 받았다고 알린다(Fable F1)
  await m.open(); await m.capture();
  m.setKind('bug'); m.setText('둘째 고장');
  going = m.send();
  m.close();
  await m.open(); await m.capture();
  assert.equal(m.scene().text, '둘째 고장');
  assert.deepEqual(draftOf(storage).sent, [sends[1].requestId], '다시 붙인 지금 화면이 보내던 번호를 지우지 않는다');
  release({ ok: true, no: 'ABCDEF02', at: null });
  await going;
  assert.equal(m.scene().phase, 'sent');
  assert.equal(m.scene().facts[0].v, 'ABCDEF02');
  assert.equal(draftOf(storage), null, '받음으로 바꾸면 남은 글도 지운다');
  m.close();
  assert.equal(draftOf(storage), null);
  await m.open();
  assert.equal(m.scene().text, '', '받은 글은 다음에 열어도 다시 서지 않는다');
  m.close();
  // 다시 열어 지금 화면이 다시 붙은 채 또 닫은 뒤에 답이 와도 그 글을 지운다
  await m.open(); await m.capture();
  m.setKind('bug'); m.setText('셋째 고장');
  going = m.send();
  m.close();
  await m.open(); await m.capture();
  m.close();
  release({ ok: true, no: 'ABCDEF03', at: null });
  await going;
  assert.equal(draftOf(storage), null);
  // 다시 연 창에서 글을 고쳤으면 그 글은 남는다
  await m.open(); await m.capture();
  m.setKind('bug'); m.setText('넷째 고장');
  going = m.send();
  m.close();
  await m.open(); await m.capture();
  m.setText('넷째 고장을 고친 글');
  assert.equal(draftOf(storage).sent, undefined, '글을 고치면 보내던 번호를 버린다');
  release({ ok: true, no: 'ABCDEF04', at: null });
  await going;
  assert.equal(m.scene().phase, 'edit');
  assert.equal(draftOf(storage).text, '넷째 고장을 고친 글');
  assert.equal(sends.length, 4);
});

test('다시 연 창에서 같은 글을 사진과 함께 한 번 더 보내는 동안 앞 번호가 받았다고 오면, 뒤 번호가 못 갔어도 받았다고 알리고 남은 글을 지운다(Fable F1)', async () => {
  const gates = [];
  const storage = memory();
  const { m, sends } = model({ storage, answers: [() => new Promise(r => { gates.push(r); })], capture: screenAt, shot: async input => ({ ok: true, shot: SHOT(input.bytes) }) });
  const twice = async text => {
    await m.open(); await m.capture();
    m.setKind('bug'); m.setText(text);
    const first = m.send();
    m.close();
    await m.open(); await m.capture();
    const second = m.send();
    return { first, second };
  };
  // 창을 연 채로: 앞 번호는 받음, 뒤 번호는 못 감
  let { first, second } = await twice('두 번 보낸 고장');
  assert.notEqual(sends[1].requestId, sends[0].requestId, '사진과 함께 다시 보내면 새 번호다');
  gates[0]({ ok: true, no: 'ABCDEF01', at: null });
  await first;
  assert.equal(m.scene().phase, 'sending');
  assert.equal(draftOf(storage), null, '받은 글은 남은 글에서 지운다');
  gates[1]({ ok: false, code: 'NETWORK' });
  assert.equal(await second, true);
  assert.equal(m.scene().phase, 'sent');
  assert.equal(m.scene().facts[0].v, 'ABCDEF01');
  m.close();
  assert.equal(draftOf(storage), null);
  // 뒤 번호를 보내는 중에 창을 닫아도 같다
  ({ first, second } = await twice('또 두 번 보낸 고장'));
  gates[2]({ ok: true, no: 'ABCDEF03', at: null });
  await first;
  m.close();
  assert.equal(draftOf(storage), null, '받은 글은 닫아도 다시 적지 않는다');
  gates[3]({ ok: false, code: 'NETWORK' });
  await second;
  assert.equal(draftOf(storage), null);
  // 둘 다 창을 닫은 뒤에 답이 와도 남은 글의 앞 번호로 알아본다
  ({ first, second } = await twice('닫고 두 번 보낸 고장'));
  m.close();
  assert.equal(draftOf(storage).requestId, sends[5].requestId);
  assert.deepEqual(draftOf(storage).sent, [sends[4].requestId]);
  gates[4]({ ok: true, no: 'ABCDEF05', at: null });
  await first;
  assert.equal(draftOf(storage), null);
  gates[5]({ ok: false, code: 'NETWORK' });
  await second;
  assert.equal(draftOf(storage), null);
  await m.open();
  assert.equal(m.scene().text, '', '받은 글은 다음에 열어도 다시 서지 않는다');
});

test('사진 없이 보낸 「고장」 글도, 보내다 닫고 다시 연 창이 지금 화면을 켜면 그 번호를 남겨 두어 늦은 답이 알아본다(Fable FA1)', async () => {
  const gates = [];
  const storage = memory();
  const { m, sends } = model({ storage, answers: [() => new Promise(r => { gates.push(r); })], capture: screenAt, shot: async input => ({ ok: true, shot: SHOT(input.bytes) }) });
  // 창을 연 채로 답이 온다
  await m.open(); await m.capture();
  m.setKind('bug'); m.setText('글만 보낸 고장'); m.setScreen(false);
  let going = m.send();
  assert.equal(sends[0].shots, undefined, '사진 없이 간다');
  m.close();
  assert.equal(draftOf(storage).requestId, sends[0].requestId);
  await m.open(); await m.capture();
  assert.equal(m.scene().shots.items[0].on, true, '다시 연 창은 「고장」이라 지금 화면을 켠다');
  assert.deepEqual(draftOf(storage).sent, [sends[0].requestId], '버린 번호는 목록에 남는다');
  gates[0]({ ok: true, no: 'ABCDEF01', at: null });
  await going;
  assert.equal(m.scene().phase, 'sent');
  assert.equal(draftOf(storage), null);
  m.close();
  await m.open();
  assert.equal(m.scene().text, '', '받은 글은 다음에 열어도 다시 서지 않는다');
  m.close();
  // 다시 연 창을 또 닫은 뒤에 답이 와도 그 글을 지운다
  await m.open(); await m.capture();
  m.setKind('bug'); m.setText('또 글만 보낸 고장'); m.setScreen(false);
  going = m.send();
  m.close();
  await m.open(); await m.capture();
  m.close();
  gates[1]({ ok: true, no: 'ABCDEF02', at: null });
  await going;
  assert.equal(draftOf(storage), null);
});

test('불러온 「고장」 글의 화면을 계정을 읽은 뒤에 켤 때도 버린 번호를 남겨, 닫은 뒤 온 받았다는 답이 그 글을 지운다(Fable FA1)', async () => {
  let give;
  const storage = memory({ [FEEDBACK_KEY + ALICE]: JSON.stringify({ kind: 'bug', text: '글만 보내던 고장', requestId: R(7) }) });
  const { m } = model({ storage, snap: () => new Promise(r => { give = r; }), capture: screenAt });
  const loading = m.open();
  assert.equal(await m.capture(), true, '계정보다 찍기가 먼저 끝난다');
  give({ ok: true, account: ALICE, version: '0.5.23' });
  await loading;
  assert.equal(m.scene().shots.items[0].on, true);
  m.close();
  assert.deepEqual(draftOf(storage).sent, [R(7)]);
  assert.equal(draftOf(storage).requestId, null);
  assert.equal(feedbackDraft(storage.map.get(FEEDBACK_KEY + ALICE)).sent[0], R(7));
});

test('보내고 닫기를 두 번 한 뒤 세 번째로 연 창에서도 앞 번호 둘을 모두 알아본다(Fable FA3)', async () => {
  const gates = [];
  const storage = memory();
  const { m, sends } = model({ storage, answers: [() => new Promise(r => { gates.push(r); })], capture: screenAt, shot: async input => ({ ok: true, shot: SHOT(input.bytes) }) });
  await m.open(); await m.capture();
  m.setKind('bug'); m.setText('세 번 연 고장');
  const first = m.send();
  m.close();
  await m.open(); await m.capture();
  const second = m.send();
  m.close();
  await m.open(); await m.capture();
  assert.deepEqual(draftOf(storage).sent, [sends[0].requestId, sends[1].requestId]);
  // 앞 번호가 받음, 뒤 번호가 못 감
  gates[0]({ ok: true, no: 'ABCDEF01', at: null });
  await first;
  assert.equal(m.scene().phase, 'sent');
  assert.equal(draftOf(storage), null);
  gates[1]({ ok: false, code: 'NETWORK' });
  await second;
  assert.equal(draftOf(storage), null);
  m.close();
  await m.open();
  assert.equal(m.scene().text, '');
  // 번호는 나중 것 셋까지만 든다
  const many = feedbackDraft(JSON.stringify({ kind: 'bug', text: '글', requestId: R(9), shots: true, sent: [R(1), R(2), R(3), 'x', R(2)] }));
  assert.deepEqual(many.sent, [R(2), R(3), R(9)]);
  assert.equal(many.requestId, null);
});

test('계정을 읽기 전에 찍혔어도, 불러온 글이 「고장」이면 지금 화면이 함께 가고 새 번호로 보낸다', async () => {
  const storage = memory({ [FEEDBACK_KEY + ALICE]: JSON.stringify({ kind: 'bug', text: '남은 글', requestId: R(7) }) });
  let give;
  const { m, sends } = model({ storage, snap: () => new Promise(r => { give = r; }), capture: screenAt });
  const loading = m.open();
  assert.equal(await m.capture(), true);
  assert.equal(m.scene().shots.items[0].on, false);
  give({ ok: true, account: ALICE, version: '0.5.23' });
  await loading;
  assert.equal(m.scene().text, '남은 글');
  assert.equal(m.scene().shots.items[0].on, true);
  assert.equal(await m.send(), true);
  assert.notEqual(sends[0].requestId, R(7));
  assert.deepEqual(sends[0].shots, ['SHOT0']);
});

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
  const cases = [[401, 'AUTH_REQUIRED', 'LOGIN'], [403, 'ACCOUNT_UNAVAILABLE', 'LOGIN'], [429, 'DAILY_LIMIT', 'DAILY_LIMIT'], [413, 'TEXT_TOO_LONG', 'TOO_LONG'], [409, 'CONFLICT', 'CONFLICT'], [503, 'FULL', 'FULL'], [400, 'INVALID_INPUT', 'VALUE'], [400, 'INVALID_SHOT', 'SHOT'], [507, 'SHOT_FULL', 'SHOT'],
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

/* ── 본체: 화면 사진 ── */
const JPG = size => { const b = Buffer.alloc(size, 7); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; b[size - 2] = 0xff; b[size - 1] = 0xd9; return b; };
/* Electron nativeImage와 같은 꼴의 가짜. jpeg(q, size)가 그 크기의 JPG 바이트를 정한다 */
function fakeImage({ w = 2880, h = 1800, empty = false, jpeg = (q, size) => JPG(Math.max(16, Math.round(size.width * size.height / 20))), log = [] } = {}) {
  const make = (width, height) => ({
    isEmpty: () => empty, getSize: () => ({ width, height }),
    resize: ({ width: W, height: H }) => { log.push(['resize', W, H]); return make(W, H); },
    toJPEG: q => { log.push(['jpeg', q, width, height]); return jpeg(q, { width, height }); },
  });
  return make(w, h);
}

test('본체는 그림을 긴 변 1,920px JPG로 다시 그리고, 크면 1,600px · 1,280px로 줄인다', () => {
  const log = [];
  let out = drawShot(fakeImage({ log }));
  assert.equal(out.ok, true);
  assert.deepEqual([out.shot.width, out.shot.height, out.shot.bytes], [1920, 1200, 115200]);
  assert.deepEqual(log, [['resize', 1920, 1200], ['jpeg', 82, 1920, 1200]]);
  assert.equal(Buffer.from(out.shot.data, 'base64').length, 115200);
  // 작은 그림은 키우지 않는다
  out = drawShot(fakeImage({ w: 800, h: 500 }));
  assert.deepEqual([out.shot.width, out.shot.height], [800, 500]);
  // 크면 다음 단계로
  const steps = [];
  out = drawShot(fakeImage({ log: steps, jpeg: q => JPG(q === 72 ? 500000 : SHOT_BYTES + 1) }));
  assert.deepEqual([out.ok, out.shot.width, out.shot.height], [true, 1280, 800]);
  assert.deepEqual(steps.filter(s => s[0] === 'jpeg').map(s => s.slice(1)), [[82, 1920, 1200], [78, 1600, 1000], [72, 1280, 800]]);
  assert.deepEqual(drawShot(fakeImage({ jpeg: () => JPG(SHOT_BYTES + 1) })), { ok: false, code: 'SHOT_BIG' });
  assert.deepEqual(drawShot(fakeImage({ empty: true })), { ok: false, code: 'SHOT_TYPE' });
  assert.deepEqual(drawShot(fakeImage({ w: 0, h: 0 })), { ok: false, code: 'SHOT_TYPE' });
  assert.deepEqual(drawShot(null), { ok: false, code: 'SHOT_TYPE' });
  assert.deepEqual(drawShot(fakeImage({ jpeg: () => Buffer.alloc(0) })), { ok: false, code: 'SHOT_FAIL' });
});

test('본체는 이 창 화면 한 장을 찍어 다시 그리고, 늦거나 실패하면 사진 없이 돌려준다', async () => {
  const RAW = JPG(400), decoded = [];
  const images = { fromBuffer: bytes => { decoded.push(Buffer.from(bytes)); return Buffer.from(bytes).equals(RAW) ? fakeImage() : fakeImage({ empty: true }); } };
  const make = extra => createService({ version: '0.5.23', current: () => ({ id: ALICE, generation: 1 }), getAccessToken: async () => 'tok', fetcher: async () => { throw Error('보내지 않는다'); }, images, ...extra });
  const s = make();
  const raw = fakeImage({ jpeg: q => (q === 92 ? RAW : JPG(16)) });
  const out = await s.capture(async () => raw);
  assert.equal(out.ok, true);
  assert.deepEqual([out.shot.width, out.shot.height], [1920, 1200]);
  assert.ok(decoded[0].equals(RAW), '찍은 그림은 배율을 1로 맞추려고 JPG로 한 번 옮긴 뒤 다시 읽는다');
  assert.deepEqual(await s.capture(async () => fakeImage({ empty: true })), { ok: false, code: 'CAPTURE' });
  assert.deepEqual(await s.capture(async () => { throw Error('x'); }), { ok: false, code: 'CAPTURE' });
  assert.deepEqual(await s.capture(null), { ok: false, code: 'CAPTURE' });
  assert.deepEqual(await make({ captureTimeoutMs: 20 }).capture(() => new Promise(() => {})), { ok: false, code: 'CAPTURE' });
  assert.deepEqual(await make({ images: null }).capture(async () => raw), { ok: false, code: 'CAPTURE' });
});

test('본체는 손님이 붙인 PNG · JPG 한 장을 다시 그리고, 그림이 아니거나 25MB를 넘으면 붙이지 않는다', async () => {
  const PNG = Buffer.from('89504e470d0a1a0a00000000', 'hex'), seen = [];
  const s = createService({ version: '0.5.23', current: () => ({ id: ALICE, generation: 1 }), getAccessToken: async () => 'tok', fetcher: async () => { throw Error('보내지 않는다'); },
    images: { fromBuffer: bytes => { seen.push(Buffer.from(bytes)); return Buffer.from(bytes).equals(PNG) ? fakeImage({ w: 3840, h: 2160 }) : fakeImage({ empty: true }); } } });
  let out = await s.shot({ bytes: new Uint8Array(PNG) });
  assert.equal(out.ok, true);
  assert.deepEqual([out.shot.width, out.shot.height], [1920, 1080]);
  out = await s.shot({ bytes: PNG.buffer.slice(PNG.byteOffset, PNG.byteOffset + PNG.length) });
  assert.equal(out.ok, true, 'ArrayBuffer도 받는다');
  assert.deepEqual(await s.shot({ bytes: new Uint8Array([1, 2, 3]) }), { ok: false, code: 'SHOT_TYPE' });
  for (const bad of [null, {}, { bytes: 'x' }, { bytes: [1, 2] }, { bytes: new Uint8Array(0) }]) assert.deepEqual(await s.shot(bad), { ok: false, code: 'SHOT_TYPE' });
  assert.deepEqual(await s.shot({ bytes: new Uint8Array(SHOT_RAW_BYTES + 1) }), { ok: false, code: 'SHOT_BIG' });
  const bare = createService({ version: '0.5.23', current: () => null, getAccessToken: async () => null, fetcher: null });
  assert.deepEqual(await bare.shot({ bytes: new Uint8Array(PNG) }), { ok: false, code: 'SHOT_TYPE' });
});

test('보낼 사진은 본체가 만든 꼴의 JPG 세 장까지만 받아 함께 보내고, 사진이 없으면 예전 네 칸만 보낸다', async () => {
  const pic = JPG(64).toString('base64');
  assert.deepEqual(feedbackInput({ ...good, shots: [pic, pic] }).shots, [pic, pic]);
  assert.deepEqual(feedbackInput(good).shots, []);
  const big = JPG(SHOT_BYTES + 1).toString('base64'), png = Buffer.from('89504e470d0a1a0a0000', 'hex').toString('base64');
  for (const shots of [[pic, pic, pic, pic], [big], [png], [1], ['@@@@'], ['QUJD'], 'x', [pic, '']]) assert.equal(feedbackInput({ ...good, shots }), null, JSON.stringify(shots).slice(0, 40));
  const { s, calls } = service();
  assert.equal((await s.send({ ...good, shots: [pic] })).ok, true);
  assert.deepEqual(calls[0].body, { requestId: R(1), kind: 'bug', text: '지어낸 글', appVersion: '0.5.23', shots: [pic] });
  assert.equal((await s.send({ ...good, shots: [png] })).code, 'VALUE');
  assert.equal(calls.length, 1);
  assert.equal((await s.send({ ...good, requestId: R(2) })).ok, true);
  assert.deepEqual(Object.keys(calls[1].body).sort(), ['appVersion', 'kind', 'requestId', 'text']);
});

test('다리(preload)는 정해진 네 칸만 건네고, 본체는 앱 판과 계정을 스스로 붙인다', async () => {
  const preload = source('src/preload.cjs'), at = preload.indexOf('  solioFeedback:Object.freeze({'), end = preload.indexOf('\n  }),', at) + 5;
  const sent = [];
  const bridge = vm.runInNewContext('({' + preload.slice(at, end) + '})', { Object, Promise, ipcRenderer: { invoke: (...args) => { sent.push(JSON.parse(JSON.stringify(args))); return Promise.resolve({ ok: true }); } } }).solioFeedback;
  await bridge.snapshot();
  await bridge.send({ ...good, appVersion: '9.9.9', log: 'x' });
  assert.deepEqual(sent, [['synk:solio-feedback-snapshot'], ['synk:solio-feedback-send', good]]);
  for (const bad of [null, {}, { ...good, kind: 'x' }, { ...good, text: '가'.repeat(2001) }, { ...good, text: 1 }, { ...good, shots: ['a', 'b', 'c', 'd'] }, { ...good, shots: [1] }, { ...good, shots: ['a'.repeat(1200001)] }, { ...good, shots: 'a' }]) assert.equal((await bridge.send(bad)).code, 'VALUE');
  assert.equal(sent.length, 2);
  // 사진: 고른 사진은 send에 실려 가고, 찍기와 다시 그리기는 제 채널로 간다. 그림 바이트는 25MB까지만 건넨다
  await bridge.send({ ...good, shots: ['QUJD'] });
  assert.deepEqual(sent[2], ['synk:solio-feedback-send', { ...good, shots: ['QUJD'] }]);
  await bridge.capture();
  assert.deepEqual(sent[3], ['synk:solio-feedback-capture']);
  const bytes = new Uint8Array([137, 80, 78, 71]);
  await bridge.shot({ bytes, path: 'C:\\a.png' });
  assert.deepEqual(sent[4][0], 'synk:solio-feedback-shot');
  assert.deepEqual(Object.keys(sent[4][1]), ['bytes'], '다리는 바이트만 건넨다');
  for (const bad of [null, {}, { bytes: 'x' }, { bytes: new Uint8Array(0) }]) assert.equal((await bridge.shot(bad)).code, 'SHOT_TYPE');
  assert.equal((await bridge.shot({ bytes: new Uint8Array(26214401) })).code, 'SHOT_BIG');
  assert.equal(sent.length, 5);
  const main = source('src/main.cjs');
  assert.match(main, /'synk:solio-feedback-send':input=>solioFeedbackCall\(service=>service\.send\(input\)\)/);
  assert.match(main, /'synk:solio-feedback-capture':\(\)=>solioFeedbackCall\(service=>service\.capture\(\(\)=>window\.webContents\.capturePage\(\)\)\)/);
  assert.match(main, /'synk:solio-feedback-shot':input=>solioFeedbackCall\(service=>service\.shot\(input\)\)/);
  assert.match(main, /images:\{fromBuffer:bytes=>require\('electron'\)\.nativeImage\.createFromBuffer\(bytes\)\}/);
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
