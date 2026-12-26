// 솔리오 「오늘」 카드와 가게 본체를 잇는 다리(renderer/orb-face/today-deck.mjs). 본체는 진짜(src/solio-ops-host.cjs)를 임시 폴더에 세운다. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { installTodayDeck } from '../renderer/orb-face/today-deck.mjs';
const { FOLDER, shop } = createRequire(import.meta.url)('./fixtures/solio-work-shop.cjs');

const ASKING = '안녕하세요! 이번 주 토요일 오후 3시에 레몬 케이크 2호 하나 될까요?';
const COND = { item: '딸기 케이크 1호', price: 42000, count: 1, date: '2026-12-26', time: '15:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: null, source: '대화 입력', approved: true, checkedDifference: '' };

/* 다리가 쓰는 것만 담은 얼굴. sent에는 본체로 간 부탁이 그대로 남는다 */
async function rig(t) {
  const s = shop('bridge', FOLDER), m = new Map(), sent = [], copied = [];
  t.after(() => s.done());
  await s.run({ action: 'connect' });
  const core = {
    view: { copyText: async x => { copied.push(x); return true; } }, now: () => +s.clock.at, setTimer: () => 0, clearTimer() {}, render() {}, disposed: false,
    storage: { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) },
    getOpsApi: () => ({ snapshot: () => s.api.snapshot(), run: input => { sent.push(JSON.parse(input.payload)); return s.api.run(input); } }),
    opsAllowed: () => true, opsUsable: () => true, extraAccount: () => 'a1', prefersReducedMotion: () => true, requestOpsSnapshot: () => { core.asked = true; },
    OPS_NOTE: { fail: '적지 못했습니다.', stale: '그사이 바뀌어 다시 읽습니다.', copied: '복사했습니다.', copyFail: '복사하지 못했습니다.' },
    opsGen: 0, opsStatus: 'ready', opsData: null, listCtl: { prefill() {}, did() {} },
  };
  installTodayDeck(core)();
  const read = async () => { core.opsData = (await s.api.snapshot()).data; }, orders = async () => (await s.studio('open')).model.orders;
  const ask = async (id, value) => { core.askCtl.handle(id, value); for (let i = 0; i < 400 && core.askCtl.peek().busy; i++) await new Promise(r => setTimeout(r, 5)); await new Promise(r => setTimeout(r, 5)); };
  // 업무 폴더를 다른 가게의 것으로 바꾼다
  const away = async () => { s.move('다른 가게 자료'); await s.run({ action: 'connect' }); };
  await read();
  return { s, core, sent, copied, read, orders, ask, away };
}

test('카드에서 누른 일은 보던 가게의 표시와 함께 본체로 가고, 되돌리기도 그렇다', async t => {
  const h = await rig(t);
  await h.s.studio('issue', COND);
  await h.read();
  const [o] = await h.orders(), work = { section: 'ledger', input: { id: o.id, version: o.version, approved: true, op: 'sent' } };
  const r = await h.core.workListAct({ id: 'a', say: '보냈다고 적었습니다.', work }, () => true);
  assert.deepEqual([r.ok, r.say, !!r.undo?.work], [true, '보냈다고 적었습니다.', true], r.note);
  const back = await h.core.workListAct({ id: 'a', work: r.undo.work }, () => true);
  assert.equal(back.ok, true, back.note);
  const quote = await h.core.workListAct({ id: 'a', work: { quote: { id: o.id, version: o.version }, order: { item: o.item, count: 1, date: o.date, time: o.time, amount: o.amount, terms: '', lines: [] } } }, () => true);
  assert.equal(quote.copied, true, quote.note);
  assert.ok(h.sent.length === 3 && h.core.opsData.shop && h.sent.every(x => x.shop === h.core.opsData.shop), JSON.stringify(h.sent.map(x => [x.cmd, x.shop])));
});

/* 답장이 막 나간 때처럼, 누르신 카드는 그대로인데 자료의 판만 바뀐다 */
const turn = (h, name) => h.s.run({ action: 'saveRecipe', name, kinds: ['work'] });
test('답장이 막 나가 자료의 판만 바뀌었으면, 카드가 보시던 그대로일 때 한 번 누른 것으로 끝난다', async t => {
  const h = await rig(t);
  await h.s.studio('issue', COND);
  await h.read();
  const [o] = await h.orders(), card = h.core.opsData.cards.find(c => c.ids?.includes(o.id)), work = { section: 'ledger', input: { id: o.id, version: o.version, approved: true, op: 'sent' } };
  assert.ok(card, JSON.stringify(h.core.opsData.cards.map(c => c.id)));
  const was = h.core.opsData.revision;
  await turn(h, '첫 순서');
  const r = await h.core.workListAct({ id: card.id, say: '보냈다고 적었습니다.', work }, () => true);
  assert.deepEqual([r.ok, r.say, h.sent.length, h.core.opsData.revision === was], [true, '보냈다고 적었습니다.', 2, false], r.note);
  // 끝낸 카드는 이미 없다. 되돌리기는 본체가 되돌리기 표로 대조한다
  await turn(h, '다음 순서');
  const back = await h.core.workListAct({ id: card.id, work: r.undo.work }, () => true);
  assert.deepEqual([back.ok, h.sent.length, h.core.opsData.cards.some(c => c.id === card.id)], [true, 4, true], back.note);
  // 다른 방으로 옮기셨으면 다시 부탁하지 않는다
  await turn(h, '셋째 순서');
  let calls = 0;
  const gone = await h.core.workListAct({ id: card.id, work }, () => ++calls < 1);
  assert.deepEqual([gone.stale, h.sent.length], [true, 5]);
});

test('그사이 누르신 카드의 내용이 달라졌으면 적지 않고, 바뀐 카드를 보고 다시 누르시게 한다', async t => {
  const h = await rig(t);
  await h.s.studio('issue', COND);
  await h.read();
  const [o] = await h.orders(), card = h.core.opsData.cards.find(c => c.ids?.includes(o.id)), work = { section: 'ledger', input: { id: o.id, version: o.version, approved: true, op: 'sent' } };
  await h.s.studio('issue', { ...COND, item: '치즈 케이크 1호', price: 39000, time: '17:00' });
  const r = await h.core.workListAct({ id: card.id, work }, () => true);
  assert.deepEqual([r.ok, r.note, h.sent.length, h.core.asked], [false, '그사이 바뀌어 다시 읽습니다.', 1, undefined]);
  const now = h.core.opsData.cards.find(c => c.id === card.id);
  assert.deepEqual([now.ids.length, (await h.orders()).every(x => !x.sentAt)], [2, true]);
  assert.equal((await h.core.workListAct({ id: card.id, work }, () => true)).ok, true, '바뀐 카드를 보고 다시 누르면 적힌다');
});

test('누르는 사이에 업무 폴더가 바뀌었으면 다른 가게에 적지 않는다', async t => {
  const h = await rig(t);
  await h.s.studio('issue', COND);
  await h.read();
  const [o] = await h.orders(), first = h.core.opsData.shop;
  await h.away();
  const r = await h.core.workListAct({ id: 'a', work: { section: 'ledger', input: { id: o.id, version: o.version, approved: true, op: 'sent' } } }, () => true);
  assert.deepEqual([r.ok, r.note, h.sent.length, h.core.opsData.shop === first, h.core.asked], [false, '그사이 바뀌어 다시 읽습니다.', 1, false, undefined], '새로 읽기만 하고 다른 가게에 다시 부탁하지 않는다');
  // 첫 문의 카드는 가게 자료가 바뀌면 새로 읽고 한 번 더 보내지만, 다른 가게로 바뀐 것이면 보내지 않는다
  await h.read();
  await h.ask('text', ASKING); await h.ask('read'); await h.ask('field:price', '48,000');
  const seen = h.core.opsData.shop;
  assert.notEqual(seen, first);
  h.s.move('세 번째 가게 자료'); await h.s.run({ action: 'connect' });
  h.sent.length = 0;
  await h.ask('make');
  assert.deepEqual(h.sent.map(x => [x.cmd, x.shop === seen]), [['preview', true]], '다른 가게에 다시 보내지 않는다');
  assert.deepEqual([(await h.orders()).length, h.core.askCtl.peek().step], [0, 'fill']);
  // 앞 가게에서 적은 값은 새 가게의 것으로 쓰지 않는다. 받은 글만 남기고, 다시 읽어 누르시면 그 가게에 적힌다
  h.sent.length = 0;
  await h.ask('make');
  const { step, text, note, values } = h.core.askCtl.peek();
  assert.deepEqual([(await h.orders()).length, h.sent.length, step, text, values.price], [0, 0, 'paste', ASKING, '']);
  assert.match(note, /새 가게의 가격표로 다시 읽습니다/);
  await h.ask('read'); await h.ask('field:price', '48,000'); await h.ask('make');
  assert.equal((await h.orders()).length, 1, '새 가게를 보고 다시 읽어 누르면 그 가게에 적힌다');
  assert.ok(h.sent.some(x => x.cmd === 'issue') && h.sent.every(x => x.shop && x.shop !== seen), JSON.stringify(h.sent.map(x => [x.cmd, x.shop])));
});
