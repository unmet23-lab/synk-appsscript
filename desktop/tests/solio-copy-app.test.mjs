// 손님 글을 복사하고 솔리오를 앞으로 꺼내면 받은 문의 카드가 써 둔 답장까지 열리는 길(renderer/orb-face/today-deck.mjs).
// 본체는 앱이 쓰는 것 그대로이고(fixtures/reply-pc.cjs), 가게와 손님과 클립보드는 지어낸 것이다. 이 PC의 클립보드는 읽지도 쓰지도 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { installTodayDeck } from '../renderer/orb-face/today-deck.mjs';
import { CHEER_MS, KEEP_MS } from '../renderer/solio-today-deck.mjs';
import { createCopyMemo } from '../renderer/solio-copy-ask.mjs';
import { COPY_SAY } from '../renderer/solio-copy-turn.mjs';
const { pc, until, wait, NINE, LINK } = createRequire(import.meta.url)('./fixtures/reply-pc.cjs');

const OWNER = 'member-one-123', ORDER = '안녕하세요! 토요일 오후 3시에 딸기 케이크 1호 하나 될까요?', PRICE = '초코 케이크 얼마예요?', TALK = '[김서연] [오전 8:12] 토요일 3시에 딸기 케이크 1호 하나 될까요?';

/* 앱의 화면에서 이 다리가 쓰는 것만 담은 얼굴. bring(글)은 글을 복사하고 솔리오를 앞으로 꺼낸 것이다 */
async function rig(t, { on = true, leave = true } = {}) {
  const s = pc(t), m = new Map(), timers = new Map(), h = { s, copied: [], left: [], says: [], did: [], moved: 0, typing: false, over: false };
  s.clock.at = NINE;
  const app = h.app = s.launch(), storage = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
  let seq = 0, tell = null;
  const core = h.core = {
    options: { productBridges: { onWindowStateChanged: cb => { tell = cb; return () => { tell = null; }; }, ...(leave ? { windowAction: async a => { h.left.push(a); } } : {}) } },
    view: { copyText: async x => { h.copied.push(x); return true; }, typing: () => h.typing }, storage, embedOff: [], render() {}, disposed: false,
    now: () => s.clock.at, setTimer: (fn, ms) => { timers.set(++seq, { fn, at: s.clock.at + ms }); return seq; }, clearTimer: id => { timers.delete(id); },
    getOpsApi: () => app.ops, opsAllowed: () => true, opsUsable: () => true, extraAccount: () => OWNER, prefersReducedMotion: () => true, requestOpsSnapshot() {}, nativeCovered: () => h.over,
    OPS_NOTE: { fail: '적지 못했습니다.', stale: '그사이 바뀌어 다시 읽습니다.', copied: '복사했습니다.', copyFail: '복사하지 못했습니다.' }, opsGen: 0, opsStatus: 'ready', opsData: null,
    listCtl: { prefill() {}, did: x => h.did.push(x), say: x => h.says.push(x), leave() {} },
    orbTarget: 'space', busyAction: null, aside: null, todo: { open: false }, pendingFill: null, prog: 'oneclick', toToday: run => { h.moved++; core.prog = 'oneclick'; run(); },
  };
  if (on) { createCopyMemo({ store: { get: storage.getItem, set: storage.setItem }, account: () => OWNER }).set(true); await app.copying(); }
  installTodayDeck(core)();
  core.opsData = await app.today();
  h.off = () => core.embedOff.forEach(f => f());
  h.heard = () => !!tell;
  h.front = async () => { const n = h.app.state.clip.reads; tell({ focused: false }); app.front(); tell({ focused: true }); return n; };
  h.bring = async text => { app.state.clip.text = text; const was = core.askCtl.peek(), held = core.copyTurn.waiting; await h.front(); await until(() => core.askCtl.peek() !== was || core.copyTurn.waiting !== held, '복사한 글이 들어오지 않는다'); };
  h.see = () => core.askCtl.scene();
  h.do = async id => { core.askCtl.handle(id); await until(() => !core.askCtl.peek().busy, `${id}이 끝나지 않는다`); await wait(5); };
  h.pass = ms => { s.clock.at += ms; for (const [id, one] of [...timers]) if (one.at <= s.clock.at) { timers.delete(id); one.fn(); } };
  h.rows = () => app.orders();
  return h;
}

test('손님 글을 복사하고 솔리오를 꺼내면 답장과 견적이 써 있다. 누르시면 복사되고 대화창이 앞에 서고, 보냈다고 하시면 장부에 남는다', async t => {
  const h = await rig(t);
  await h.bring(TALK);
  let v = h.see();
  assert.deepEqual([h.core.deckCtl.asking, v.step, v.title, v.quote, v.facts], [true, 'ready', '답장과 견적이 나왔습니다', ['토요일 3시에 딸기 케이크 1호 하나 될까요?'], [['딸기 케이크 1호, 12월 26일 토요일 오후 3시', '45,000원']]]);
  assert.match(v.draft.text, /45,000원/);
  assert.deepEqual([v.acts[0].label, v.acts.at(-1).label, (await h.rows()).length], ['복사하고 대화창으로', '비우기', 0], '누르기 전에는 장부에 적지 않는다');
  await h.do('copy');
  assert.match(h.copied[0], LINK);
  assert.ok(h.copied[0].startsWith(v.draft.text), '보신 글 그대로 나가고 답할 주소만 붙는다');
  assert.deepEqual([h.left, (await h.rows()).map(r => r.step)], [['minimize'], ['unsent']], '보냈다고 하시기 전에는 보냈다고 적지 않는다');
  v = h.see();
  assert.deepEqual(v.acts.map(a => a.label), ['보냈어요', '다시 복사', '나중에 보내기']);
  // 답장을 붙여 넣고 돌아오셔도 앱이 복사해 드린 글이 받은 문의로 들어오지 않는다
  h.app.state.clip.text = h.copied[0]; h.core.copyTurn.own(h.copied[0]);
  await h.front(); await wait(40);
  assert.deepEqual([h.see().step, h.core.copyTurn.waiting], ['ready', 0]);
  await h.do('sent');
  assert.deepEqual([h.did.length, h.core.deckCtl.cheering, (await h.rows())[0].step], [1, true, 'wait']);
});

test('견적이 없는 답장은 장부에 적지 않고 오늘 끝낸 일로만 남는다. 창을 내릴 수 없는 곳에서는 복사만 한다', async t => {
  const h = await rig(t, { leave: false });
  await h.bring(PRICE);
  const v = h.see();
  assert.deepEqual([v.step, v.title, v.facts, v.acts[0].label], ['ready', '답장을 써 두었습니다', [], '답장 복사']);
  await h.do('copy');
  assert.match(h.copied[0], /42,000원/);
  await h.do('sent');
  assert.deepEqual([h.did, h.core.deckCtl.cheering, (await h.rows()).length, h.see().step], [[], true, 0, 'paste']);
  assert.equal(h.core.askCtl.tried, true);
});

test('답장을 마치기 전에 또 복사해 오시면 쥐고 있다가, 보냈다고 하시면 이어서 연다. 비우시면 어디서 끄는지 말한다', async t => {
  const h = await rig(t);
  await h.bring(ORDER); await h.bring(PRICE);
  assert.deepEqual([h.core.askCtl.peek().text, h.core.copyTurn.waiting], [ORDER, 1]);
  assert.match(h.see().wait, /새로 복사하신 문의가 하나 더 있습니다/);
  await h.do('copy'); await h.do('sent');
  h.pass(CHEER_MS); h.pass(KEEP_MS); h.pass(KEEP_MS);
  assert.deepEqual([h.core.askCtl.peek().text, h.see().step, h.core.deckCtl.asking, h.core.copyTurn.waiting], [PRICE, 'ready', true, 0]);
  await h.do('clear');
  assert.deepEqual([h.see().step, h.core.deckCtl.asking, h.says], ['paste', false, [COPY_SAY.clear]]);
});

test('다른 카드를 보고 계셔도 마치지 않은 답장을 새 글이 덮지 않고, 붙여 넣던 글은 마친 뒤에 돌아온다', async t => {
  const h = await rig(t);
  h.core.askCtl.handle('text', '쿠키 30개 될까요?');
  await h.bring(ORDER);
  assert.deepEqual([h.core.askCtl.peek().text, h.core.askCtl.peek().kept], [ORDER, '쿠키 30개 될까요?']);
  h.core.deckCtl.pick('ops:day-send-1');
  assert.equal(h.core.deckCtl.asking, false);
  await h.bring(PRICE);
  assert.deepEqual([h.core.askCtl.peek().text, h.core.deckCtl.asking, h.core.copyTurn.waiting], [ORDER, true, 1], '마치지 않은 답장부터 내민다');
  await h.do('clear');
  assert.equal(h.core.askCtl.peek().text, PRICE);
  await h.do('clear');
  assert.deepEqual([h.see().step, h.see().text], ['paste', '쿠키 30개 될까요?']);
});

test('붙여 넣으신 글을 읽는 동안 다른 카드를 보시다 또 복사해 오셔도 그 글을 버리지 않는다', async t => {
  const h = await rig(t), { ops } = h.app;
  let go; const gate = new Promise(r => { go = r; });
  h.core.getOpsApi = () => ({ ...ops, run: async input => { if (input.action === 'studio') await gate; return ops.run(input); } });
  h.core.askCtl.handle('text', PRICE); h.core.askCtl.handle('read');
  h.core.deckCtl.pick('ops:day-send-1');
  await h.bring(ORDER);
  assert.deepEqual([h.core.askCtl.peek().text, h.core.copyTurn.waiting], [PRICE, 1]);
  go();
  await until(() => h.see().step === 'ready', '읽던 글이 끝나지 않는다');
  await h.do('clear');
  assert.equal(h.core.askCtl.peek().text, ORDER);
});

test('써 온 답장을 두고 처음부터 다시 여셔도 붙여 넣던 글은 남는다', async t => {
  const h = await rig(t);
  h.core.askCtl.handle('text', '쿠키 30개 될까요?');
  await h.bring(ORDER);
  h.core.askCtl.open();
  assert.deepEqual([h.see().step, h.see().text], ['paste', '쿠키 30개 될까요?']);
});

test('복사하지 못한 답장은 아직 마치지 않은 것이다. 또 복사해 오신 문의가 덮지 않는다', async t => {
  const h = await rig(t);
  h.core.view.copyText = async x => { h.copied.push(x); return false; };
  await h.bring(PRICE); await h.do('copy');
  assert.deepEqual([h.see().fail, h.core.askCtl.held()], [true, true]);
  await h.bring(ORDER);
  assert.deepEqual([h.core.askCtl.peek().text, h.core.copyTurn.waiting], [PRICE, 1]);
  h.core.view.copyText = async x => { h.copied.push(x); return true; };
  await h.do('copy');
  assert.deepEqual([h.see().fail, h.see().acts[0].label], [false, '보냈어요']);
});

test('견적이 없는 답장도 복사한 뒤 「보냈어요」를 누르실 때까지 그 자리에 있다. 기다리던 문의는 마치신 다음에 열린다', async t => {
  const h = await rig(t);
  // 앱은 화면을 그릴 때마다 미뤄 둔 문의가 있으면 이어서 연다(orb-face.mjs의 render)
  h.core.render = () => { if (h.core.copyTurn?.due) h.core.copyTurn.catchUp(); };
  await h.bring(PRICE); await h.bring(ORDER);
  await h.do('copy'); h.core.render(); await wait(10);
  let v = h.see();
  assert.deepEqual([h.core.askCtl.peek().text, v.acts.map(a => a.label), h.core.copyTurn.waiting], [PRICE, ['보냈어요', '다시 복사', '비우기'], 1]);
  assert.match(v.wait, /새로 복사하신 문의가 하나 더 있습니다/);
  await h.do('sent');
  h.pass(CHEER_MS); h.pass(KEEP_MS); h.pass(KEEP_MS); h.core.render();
  v = h.see();
  assert.deepEqual([h.core.askCtl.peek().text, v.step, h.core.copyTurn.waiting], [ORDER, 'ready', 0]);
});

test('사무실이나 내 가게를 보고 계시면 오늘로 모셔 오고, 적던 것이 있을 방이나 다른 칸에 적는 중이면 데려오지 않는다', async t => {
  const h = await rig(t);
  h.core.prog = 'more';
  await h.bring(ORDER);
  assert.deepEqual([h.moved, h.core.prog, h.see().step], [1, 'oneclick', 'ready']);
  await h.do('clear');
  for (const block of [() => { h.core.prog = 'work'; }, () => { h.core.aside = 'settings'; }, () => { h.core.todo.open = true; }, () => { h.typing = true; }, () => { h.over = true; }, () => { h.core.busyAction = 'x'; }]) {
    Object.assign(h.core, { prog: 'oneclick', aside: null, todo: { open: false }, busyAction: null }); h.typing = h.over = false;
    block(); h.app.state.clip.text = PRICE;
    const reads = h.app.state.clip.reads;
    await h.front(); await wait(10);
    assert.deepEqual([h.app.state.clip.reads, h.core.copyTurn.due, h.see().step], [reads, false, 'paste'], String(block));
  }
  // 하시던 것을 바로 마치셨으면 그때 본다
  h.core.busyAction = null;
  assert.equal(h.core.copyTurn.due, true);
  h.core.copyTurn.catchUp();
  await until(() => h.see().step === 'ready', '미뤄 둔 글이 열리지 않는다');
});

test('복사가 막히면 답할 주소까지 붙은 글을 그대로 보여 직접 고르시게 하고 창은 내리지 않는다. 장부에 적지 못했으면 복사하지 않고 까닭을 말한다', async t => {
  const h = await rig(t);
  h.core.view.copyText = async x => { h.copied.push(x); return false; };
  await h.bring(ORDER);
  const { run } = h.app.ops; let block = true;
  h.app.ops.run = input => (block && input.action === 'studio' && JSON.parse(input.payload).cmd === 'issue' ? Promise.resolve({ ok: false, code: 'VALUE', message: '그 시각에는 이미 다른 예약이 있습니다.' }) : run(input));
  await h.do('copy');
  let v = h.see();
  assert.deepEqual([v.note, v.fail, v.step, v.acts[0].label, h.copied.length], ['그 시각에는 이미 다른 예약이 있습니다.', true, 'ready', '복사하고 대화창으로', 0]);
  block = false;
  await h.do('copy');
  v = h.see();
  assert.match(v.draft.text, LINK);
  assert.deepEqual([v.fail, h.left, v.acts.map(a => a.label), (await h.rows()).length], [true, [], ['보냈어요', '다시 복사', '나중에 보내기'], 1]);
  h.core.view.copyText = async x => { h.copied.push(x); return true; };
  await h.do('copy');
  assert.deepEqual([h.see().fail, h.left, (await h.rows()).length], [false, ['minimize'], 1], '다시 눌러도 견적을 또 적지 않는다');
  await h.do('later');
  assert.deepEqual([h.see().step, h.core.deckCtl.asking, (await h.rows())[0].step, h.did], ['paste', false, 'unsent', []], '나중에 보내기로 하면 견적이 가게 장부에 남는다');
});

test('써 둔 답장이 마음에 들지 않으면 읽은 내용을 고쳐 다시 만든다. 받은 글 한 줄에는 이름과 시각이 붙지 않는다', async t => {
  const h = await rig(t);
  await h.bring(TALK); await h.do('fix');
  let v = h.see();
  assert.deepEqual([v.step, v.quote, v.fields.map(f => [f.key, f.value])], ['fill', ['토요일 3시에 딸기 케이크 1호 하나 될까요?'], [['item', '딸기 케이크 1호'], ['price', '45000'], ['count', '1'], ['date', '2026-12-26'], ['time', '15:00']]]);
  assert.ok(v.acts.some(a => a.id === 'clear'), '알아서 들어온 글은 여기서도 비울 수 있다');
  // 고치러 가셨다가도 써 둔 답장으로 돌아올 수 있다. 같은 글은 다시 복사해 오셔도 새로 열리지 않으므로 이 길이 없으면 답장을 잃는다
  await h.do('wrote');
  assert.deepEqual([h.see().step, h.see().acts[0].label], ['ready', '복사하고 대화창으로']);
  await h.do('fix');
  h.core.askCtl.handle('field:time', '16:00');
  await h.do('make');
  v = h.see();
  assert.equal(v.step, 'made', v.note);
  assert.match(v.draft.text, /오후 4시에 딸기 케이크 1호 가능합니다/);
  assert.equal((await h.rows()).length, 1);
});

test('계정을 바꾸시면 앞 계정에서 복사하신 글은 넣지 않고 까닭을 말한다. 그 뒤에 복사하신 글은 넣는다', async t => {
  const h = await rig(t), next = 'member-two-456';
  h.app.state.clip.text = ORDER;
  h.app.login(next); h.core.extraAccount = () => next;
  createCopyMemo({ store: { get: h.core.storage.getItem, set: h.core.storage.setItem }, account: () => next }).set(true);
  await h.app.copying();
  await h.front();
  await until(() => h.says.length, '넣지 않은 까닭을 말하지 않는다');
  assert.deepEqual([h.says, h.see().step], [[COPY_SAY.other], 'paste']);
  await h.bring(PRICE);
  assert.deepEqual([h.see().step, h.core.askCtl.peek().text], ['ready', PRICE]);
});

test('복사하신 글을 읽는 사이 끄셨으면 그 글은 버린다', async t => {
  const { app } = await rig(t), go = app.block(), reading = app.ops.snapshot();
  await wait(20);
  // 앞의 일을 하느라 줄이 밀려 있다. 그사이 복사한 글을 보았고, 이어서 끄셨다
  const seen = app.copied(ORDER);
  await until(() => app.state.clip.reads > 0, '복사하신 글을 읽지 않는다');
  const off = app.copying(false);
  go(); await reading;
  assert.deepEqual([await seen, await off], [{ ok: true, copied: null, off: true }, { ok: true, on: false }]);
  assert.deepEqual(await app.copied(PRICE), { ok: true, copied: null, off: true });
});

test('답장을 만드는 사이 로그인한 계정이 바뀌면 앞 계정의 글을 보이지 않는다', async t => {
  const h = await rig(t);
  await h.bring(ORDER);
  h.core.extraAccount = () => 'member-two-456';
  assert.deepEqual([h.see().step, h.see().text, h.core.copyTurn.on, h.core.copyTurn.waiting], ['paste', '', false, 0]);
});

test('꺼 두셨으면 앞으로 꺼내셔도 클립보드를 읽지 않는다. 받은 문의 카드에서 켜고 끌 수 있다', async t => {
  const h = await rig(t, { on: false }), reads = () => h.app.state.clip.reads;
  h.app.state.clip.text = ORDER;
  await h.front(); await wait(20);
  assert.deepEqual([reads(), h.core.copyTurn.due, h.see().step], [0, false, 'paste']);
  const link = () => h.see().links.find(x => x.id === 'auto').label;
  assert.equal(link(), '복사한 글 알아서 넣기');
  h.core.askCtl.handle('auto');
  await until(() => h.see().step === 'ready', '켜신 그 자리에서 보지 않는다');
  await h.do('clear');
  assert.equal(link(), '알아서 넣기 끄기');
  // 끄기는 누르신 그 자리에서 듣고, 본체의 답이 늦어도 화면이 바로 바뀐다
  let drawn = 0; h.core.render = () => { drawn++; };
  const go = h.app.block();
  h.core.askCtl.handle('auto');
  assert.deepEqual([link(), /^껐습니다/.test(h.see().note), drawn], ['복사한 글 알아서 넣기', true, 1]);
  go();
  await until(() => drawn > 1, '본체의 답이 오지 않는다');
  assert.deepEqual([link(), h.core.copyTurn.on], ['복사한 글 알아서 넣기', false]);
  const was = reads(); h.app.state.clip.text = PRICE;
  await h.front(); await wait(20);
  assert.equal(reads(), was);
  h.off();
  assert.equal(h.heard(), false, '앱을 닫으면 창 신호를 듣지 않는다');
});
