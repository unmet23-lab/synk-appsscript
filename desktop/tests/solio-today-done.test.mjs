// 솔리오 「오늘」 카드의 가게 일을 다른 방에서 끝내거나 없애고 돌아왔을 때(renderer/solio-today-done.mjs).
// 가게 본체(src/solio-ops-host.cjs), 목록 조정기, 카드 조정기와 그 사이의 다리(renderer/orb-face/today-deck.mjs)는 모두 진짜다. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { installTodayDeck } from '../renderer/orb-face/today-deck.mjs';
import { CHEER_MONEY_MS, CHEER_MS, DAY_KEY, KEEP_MS } from '../renderer/solio-today-deck.mjs';
import { doneSince, shopJobs } from '../renderer/solio-today-done.mjs';
import { createTodayListCtl } from '../renderer/solio-today-list-ctl.mjs';
import { solioQueue } from '../renderer/solio-queue.mjs';
const { shop, replyText } = createRequire(import.meta.url)('./fixtures/solio-work-shop.cjs');

const TODAY = '2026-12-22';
const key = o => ({ id: o.id, version: o.version, approved: true }), COND = { terms: '', image: '', rush: false, rate: 0, leadMinutes: null, source: '대화 입력', approved: true, checkedDifference: '' };

/* 진짜 가게에 이은 오늘 화면. 앱(renderer/orb-face/state.mjs, room-scene.mjs)과 같은 꼴로 잇는다 */
async function rig(t, build = async () => {}, hour = 9) {
  const s = shop('done', {}), known = new Set(), m = new Map(), timers = new Map(), h = { s, src: {}, seq: 0 };
  t.after(() => s.done());
  h.edit = (o, v) => s.daily('ledger', { ...key(o), ...v });
  h.make = async (item, price, count, date, time, more = {}) => { const { model } = await s.studio('issue', { item, price, count, date, time, ...COND, ...more }), o = model.orders.find(x => !known.has(x.id)); known.add(o.id); return o; };
  h.accept = o => s.studio('accept', { ...key(o), manual: true, paymentChecked: true });
  h.book = async (o, paid, due = '') => { await h.edit(o, { op: 'sent' }); await h.accept(o); if (paid !== undefined) await h.edit(o, { op: 'payment', paid, due, received: '2026-12-16' }); return o; };
  h.drop = (o, confirmed) => s.studio('remove', { ...key(o), confirmed, change: false });
  h.undoLast = async () => s.daily('ledger', { op: 'undo', token: (await s.studio('open')).model.daily.ledger.undo.token });
  s.on('2026-12-16', 10);
  await s.studio('open');
  h.o = await build(h);
  s.to(22, hour);
  const core = h.core = {
    view: { copyText: async () => true }, now: () => +s.clock.at, disposed: false, render: () => h.draw(), prefersReducedMotion: () => false, extraAccount: () => 'a1',
    setTimer: (fn, ms) => { const id = ++h.seq; timers.set(id, { fn, at: +s.clock.at + ms }); return id; }, clearTimer: id => { timers.delete(id); },
    storage: { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) },
    getOpsApi: () => ({ snapshot: () => s.api.snapshot(), run: input => s.api.run(input) }), opsAllowed: () => true, opsUsable: () => true, requestOpsSnapshot() {},
    OPS_NOTE: { fail: '적지 못했습니다.', stale: '그사이 바뀌어 다시 읽습니다.', copied: '복사했습니다.', copyFail: '복사하지 못했습니다.' },
    opsGen: 0, opsStatus: 'ready', opsData: (await s.api.snapshot()).data, schedOf: () => ({ last: null }), officeRowsOf: () => null,
  };
  const init = installTodayDeck(core), text = { queue: { ...solioQueue([], +s.clock.at), state: 'ready' } };
  core.listCtl = createTodayListCtl({ now: core.now, setTimer: core.setTimer, clearTimer: core.clearTimer, render: core.render, account: core.extraAccount, toastMs: () => core.deckCtl.toastMs(),
    store: { get: k => m.get(k) ?? null, set: (k, v) => { m.set(k, v); return true; } },
    run: { finished: x => core.deckCtl.finished(x), undone: x => core.deckCtl.undone(x), passed: () => core.deckCtl.passed(), open: () => true, firstrun: () => true, ops: (run, still) => (run.work ? core.workListAct(run, still) : { ok: true }) } });
  init();
  h.draw = () => {
    const src = { check: null, ops: { data: core.opsData, state: 'ready' }, setup: { canon: null, state: 'ready' }, sched: { ranOnce: true, next: null }, now: core.now(), ...text, ...h.src };
    ({ today: h.today, deck: h.deck } = core.todayDeckOf({ accountKey: 'a1' }, src, core.listCtl.scene(src)));
  };
  h.pass = ms => { const end = +s.clock.at + ms; for (;;) { const [id, x] = [...timers].filter(([, y]) => y.at <= end).sort((a, b) => a[1].at - b[1].at)[0] || []; if (!x) break; timers.delete(id); s.clock.at = new Date(Math.max(+s.clock.at, x.at)); x.fn(); } s.clock.at = new Date(end); };
  h.rest = () => h.pass(CHEER_MS + CHEER_MONEY_MS + KEEP_MS * 3);
  h.deckDo = (what, id) => core.todayHandle({ act: 'deck', do: what, ...(id ? { id } : {}) });
  h.start = () => { h.deckDo('skip'); h.deckDo('start'); };
  h.go = part => { for (let i = 0; i < 9 && !h.deck.card.id.includes(part); i++) h.deckDo('next'); assert.ok(h.deck.card.id.includes(part), h.deck.card.id); };
  h.tap = async label => {
    const a = h.today.detail.acts.find(x => x.label === label);
    assert.ok(a, `「${label}」 단추: ${h.today.detail.acts.map(x => x.label).join(', ')}`);
    core.todayHandle({ act: 'c', id: 'act:' + a.id });
    for (let i = 0; i < 600; i++) { await new Promise(r => setTimeout(r, 4)); if (!Object.values(core.listCtl.peek().ui.busy).some(Boolean)) break; }
    h.draw();
  };
  /* 다른 방에 다녀온다. 그 방에서 적은 것은 새 가게 자료로 한꺼번에 돌아온다 */
  h.away = async work => { core.listCtl.leave(); core.deckCtl.leave(); await work(h); core.opsData = (await s.api.snapshot()).data; core.opsGen++; h.draw(); };
  h.done = () => JSON.parse(m.get(DAY_KEY + 'a1') || '{"done":[]}').done.map(x => x.t);
  h.at = () => (h.deck.card ? [h.deck.card.at, h.deck.card.total] : []);
  h.draw(); h.start();
  return h;
}
/* 오늘 건넬 주문 하나와, 그 뒤에 남을 정해 둔 일 하나 */
const HAND = async h => { const o = await h.book(await h.make('딸기 케이크 1호', 42000, 1, TODAY, '15:00'), 42000); await CHORE(h); return o; };
const EVE = async h => { const o = await h.book(await h.make('딸기 케이크 1호', 42000, 1, '2026-12-23', '15:00'), 42000); await CHORE(h); return o; };
const CHORE = h => h.s.daily('routine', { op: 'add', industry: '공방', title: '크림과 과일 발주', steps: ['남은 재료 세기', '수량 보내기'], every: 7, date: TODAY });
const chore = async h => (await h.s.studio('open')).model.daily.routine.jobs[0];
const amend = async (h, o, date, time = '15:00') => {
  const now = (await h.s.studio('open')).model.orders.find(x => x.id === o.id);
  await h.s.studio('issue', { item: o.item, price: o.price, count: o.count, date, time, ...COND, id: o.id, version: now.version, amend: true, replace: true });
  const next = (await h.s.studio('open')).model.orders.find(x => x.id === o.id);
  await h.s.studio('accept', { id: o.id, version: next.pending.version, approved: true, manual: true, paymentChecked: true });
};

/* 그 일의 방을 여는 단추 */
const OPEN = { 'day-job': '할 일 보기', 'day-eve': '바꾸거나 취소한대요' };
/* 끝낸 것이 아닌 일들: [이름, 심기, 카드, 그 방에서 한 일, 돌아온 시각(적지 않으면 9시)] */
const NOT = [
  ['주문을 취소했다', HAND, 'day-hand', h => h.edit(h.o, { op: 'cancel', refundChecked: true, refund: 42000 })],
  ['주문을 지웠다', async h => { const o = await h.book(await h.make('딸기 케이크 1호', 42000, 1, TODAY, '15:00')); await CHORE(h); return o; }, 'day-hand', h => h.drop(h.o, true)],
  ['받을 날을 옮겨 확정했다', HAND, 'day-hand', h => amend(h, h.o, '2026-12-26')],
  ['보내지 않은 견적을 지웠다', async h => { const o = await h.make('치즈 케이크 1호', 39000, 1, '2026-12-26', '13:00'); await CHORE(h); return o; }, 'day-send', h => h.drop(h.o, false)],
  ['내일 건넬 주문을 취소했다', EVE, 'day-eve', h => h.edit(h.o, { op: 'cancel', refundChecked: true, refund: 42000 }), 13],
  ['잔금 받을 날을 미뤘다', async h => { const o = await h.book(await h.make('딸기 케이크 1호', 42000, 1, '2026-12-26', '15:00'), 20000, TODAY); await CHORE(h); return o; }, 'day-money', h => h.edit(h.o, { op: 'payment', paid: 20000, due: '2026-12-25' })],
  ['답이 없는 견적을 그대로 두기로 했다', async h => { const o = await h.make('치즈 케이크 1호', 39000, 1, '2026-12-26', '13:00'); await h.edit(o, { op: 'sent' }); await CHORE(h); return o; }, 'day-quiet', h => h.edit(h.o, { op: 'follow', result: 'skip' })],
  ['정해 둔 일을 쉬기로 했다', async h => { await CHORE(h); await h.make('치즈 케이크 1호', 39000, 1, '2026-12-26', '13:00'); return chore(h); }, 'day-job', h => h.s.daily('routine', { op: 'pause', id: h.o.id, next: h.o.next })],
  ['정해 둔 일을 지웠다', async h => { await CHORE(h); await h.make('치즈 케이크 1호', 39000, 1, '2026-12-26', '13:00'); return chore(h); }, 'day-job', h => h.s.daily('routine', { op: 'remove', id: h.o.id, next: h.o.next, approved: true })],
];
for (const [name, build, card, work, hour] of NOT) test(`다른 방에서 ${name}. 끝냈다고 말하지 않고, 오늘 끝낸 일에도 적지 않고, 남은 카드로 간다`, async t => {
  const h = await rig(t, build, hour);
  assert.deepEqual(h.at(), [1, 2]);
  h.go(card);
  await h.tap(OPEN[card] || '주문 보기');
  await h.away(work);
  assert.deepEqual([h.deck.phase, h.deck.cheer, h.done(), h.at()], ['card', null, [], [1, 1]]);
  assert.ok(!h.deck.card.id.includes(card));
});

/* 정말 끝낸 일들: [이름, 심기, 카드, 그 방에서 한 일, 적히는 이름, 친구의 말, 이어 서는 일, 돌아온 시각]. 확정한 견적은 받은 돈을 적는 일로 이어지고, 그 일이 바로 다음 카드다 */
const DONE = [
  ['주문을 건넸다', HAND, 'day-hand', h => h.edit(h.o, { op: 'deliver', date: TODAY }), '딸기 케이크 1호 건네기', /^건넸다!|^우와, 무사히 건넸다!/],
  ['남은 돈까지 받고 건넸다', async h => { const o = await h.book(await h.make('딸기 케이크 1호', 42000, 1, TODAY, '15:00'), 20000, '2026-12-28'); await CHORE(h); return o; }, 'day-hand', h => h.edit(h.o, { op: 'deliver', date: TODAY, rest: true }), '딸기 케이크 1호 건네기', /돈/],
  ['나눠 건네고 남은 것은 다른 날로 정했다', async h => { const o = await h.book(await h.make('딸기 케이크 1호', 42000, 2, TODAY, '15:00'), 84000); await CHORE(h); return o; }, 'day-hand', h => h.edit(h.o, { op: 'part', date: '2026-12-21', qty: [1], nextDate: '2026-12-26', nextTime: '15:00' }), '딸기 케이크 1호 건네기', /건넸다/],
  ['견적을 보냈다', async h => { const o = await h.make('치즈 케이크 1호', 39000, 1, '2026-12-26', '13:00'); await CHORE(h); return o; }, 'day-send', h => h.edit(h.o, { op: 'sent' }), '치즈 케이크 1호 견적 보내기', /보냈다|안심|답장/],
  ['보내지 않은 견적을 바로 확정했다', async h => { const o = await h.make('치즈 케이크 1호', 39000, 1, '2026-12-26', '13:00'); await CHORE(h); return o; }, 'day-send', h => h.accept(h.o), '치즈 케이크 1호 예약 확정하기', /확정|하기로/, 'day-money'],
  ['답이 없던 견적에 다시 연락했다', async h => { const o = await h.make('치즈 케이크 1호', 39000, 1, '2026-12-26', '13:00'); await h.edit(o, { op: 'sent' }); await CHORE(h); return o; }, 'day-quiet', h => h.edit(h.o, { op: 'follow', result: 'done' }), '치즈 케이크 1호 다시 연락하기', /다시 연락|챙겼다/],
  ['답이 없던 견적이 예약으로 확정됐다', async h => { const o = await h.make('치즈 케이크 1호', 39000, 1, '2026-12-26', '13:00'); await h.edit(o, { op: 'sent' }); await CHORE(h); return o; }, 'day-quiet', h => h.accept(h.o), '치즈 케이크 1호 예약 확정하기', /확정|하기로/, 'day-money'],
  ['잔금을 받았다', async h => { const o = await h.book(await h.make('딸기 케이크 1호', 42000, 1, '2026-12-26', '15:00'), 20000, TODAY); await CHORE(h); return o; }, 'day-money', h => h.edit(h.o, { op: 'deposit', amount: 22000, due: '', received: '2026-12-21' }), '딸기 케이크 1호 받은 돈 적기', /받았어요|들어왔어요/],
  ['내일 건넬 손님과 약속을 확인했다', EVE, 'day-eve', h => h.edit(h.o, { op: 'eve' }), '딸기 케이크 1호 확인 글 보내기', /안 잊으실|확인 끝/, '', 13],
  ['내일 건넬 주문의 받는 날을 옮겨 다시 확정했다', EVE, 'day-eve', h => amend(h, h.o, '2026-12-26'), '딸기 케이크 1호 예약 확정하기', /확정|하기로/, '', 13],
  ['정해 둔 일을 마쳤다', async h => { await CHORE(h); await h.make('치즈 케이크 1호', 39000, 1, '2026-12-26', '13:00'); return chore(h); }, 'day-job', h => h.s.daily('routine', { op: 'complete', id: h.o.id, next: h.o.next, all: true }), '크림과 과일 발주 끝내기', /.+/],
];
for (const [name, build, card, work, title, say, more, hour] of DONE) test(`다른 방에서 ${name}. 함께 기뻐하고, 한 일의 이름으로 적고, 카드 번호를 이어 간다`, async t => {
  const h = await rig(t, build, hour);
  h.go(card);
  await h.tap(OPEN[card] || '주문 보기');
  await h.away(work);
  assert.deepEqual([h.deck.phase, h.deck.cheer?.title, h.done()], ['cheer', title, [title]]);
  assert.match(h.deck.room.rows.find(r => r.bot === h.deck.room.act.bot).say, say);
  h.rest();
  assert.deepEqual([h.deck.phase, h.at(), h.done()], ['card', [2, more ? 3 : 2], [title]]);
  if (more) assert.ok(h.deck.card.id.includes(more), h.deck.card.id);
});

test('다른 방에서 끝낸 일을 거기서 되돌리면 오늘 끝낸 일과 카드 번호에서도 빠지고, 그 카드가 다시 나온다', async t => {
  const h = await rig(t, HAND);
  h.go('day-hand');
  await h.tap('주문 보기');
  await h.away(h => h.edit(h.o, { op: 'deliver', date: TODAY }));
  h.rest();
  assert.deepEqual([h.done().length, h.at()], [1, [2, 2]]);
  await h.away(h => h.undoLast());
  assert.deepEqual([h.done(), h.deck.phase, h.at()[1], h.today.bands.now.rows.length], [[], 'card', 2, 2]);
  // 다 끝낸 저녁이어도 새로 들어온 일처럼 인사하지 않는다
  const one = await rig(t, async h => h.book(await h.make('딸기 케이크 1호', 42000, 1, TODAY, '15:00'), 42000));
  await one.tap('주문 보기');
  await one.away(h => h.edit(h.o, { op: 'deliver', date: TODAY }));
  assert.match(one.deck.room.rows.find(r => r.bot === 'guest').say, /오늘 할 일 끝|다 끝|마지막/);
  one.rest();
  assert.equal(one.deck.phase, 'night');
  await one.away(h => h.undoLast());
  assert.deepEqual([one.deck.phase, one.at(), one.done()], ['card', [1, 1], []]);
});

test('묶은 카드의 주문 셋 가운데 하나는 건네고 하나는 취소했다. 건넨 것만 말하고, 남은 하나가 그 카드를 이어 간다', async t => {
  const h = await rig(t, async h => { const list = []; for (const [item, price, time] of [['딸기 케이크 1호', 42000, '13:00'], ['치즈 케이크 1호', 39000, '14:00'], ['레몬 케이크 1호', 45000, '15:00']]) list.push(await h.book(await h.make(item, price, 1, TODAY, time), price)); await CHORE(h); return list; });
  h.go('day-hand');
  await h.tap('주문 보기');
  await h.away(async h => { await h.edit(h.o[1], { op: 'deliver', date: TODAY }); await h.edit(h.o[0], { op: 'cancel', refundChecked: true, refund: 42000 }); });
  assert.deepEqual([h.deck.cheer?.title, h.done()], ['치즈 케이크 1호 건네기', ['치즈 케이크 1호 건네기']]);
  h.rest();
  assert.deepEqual([h.deck.card.id.includes('day-hand'), h.at(), h.today.bands.now.rows[0].title], [true, [1, 2], '레몬 케이크 1호 오늘 건네기']);
  // 남은 하나를 그 자리에서 끝낸다. 같은 셈을 두 번 말하지 않는다
  await h.tap('건넸어요');
  h.rest();
  assert.deepEqual([h.done(), h.at()], [['치즈 케이크 1호 건네기', '레몬 케이크 1호 건네기'], [2, 2]]);
});

test('다른 방에서만 하는 일을 여럿 묶은 카드도 주문마다 센다. 둘째 주문의 조건을 바꿔 보내면 그 주문의 이름으로 적는다', async t => {
  const h = await rig(t, async h => {
    const list = [];
    for (const [item, price, time] of [['딸기 케이크 1호', 42000, '13:00'], ['치즈 케이크 1호', 39000, '14:00']]) {
      const o = await h.make(item, price, 1, '2026-12-26', time);
      await h.edit(o, { op: 'sent' });
      await h.s.studio('accept', { ...key(o), reply: replyText(o, (await h.s.studio('link', { id: o.id, version: o.version })).response.link, '두 시간 일찍 받을 수 있을까요?') });
      list.push(o);
    }
    await CHORE(h);
    return list;
  });
  h.go('day-change');
  assert.equal(h.today.detail.head, '조건을 바꿔 달라는 주문 2건 답하기');
  await h.tap('주문 보기');
  await h.away(async h => {
    const old = h.o[1], [now] = (await h.s.studio('issue', { item: old.item, price: old.price, count: 1, date: '2026-12-26', time: '12:00', ...COND, id: old.id, version: old.version, replace: true })).model.orders.filter(x => x.id === old.id);
    await h.edit(now, { op: 'sent' });
  });
  assert.deepEqual([h.deck.phase, h.done()], ['cheer', ['치즈 케이크 1호 견적 보내기']]);
  h.rest();
  assert.deepEqual([h.deck.card.id.includes('day-change'), h.at(), h.today.bands.now.rows[0].title], [true, [1, 2], '딸기 케이크 1호 조건 바꿔 답하기']);
});

test('카드에서 누른 일은 한 번만 적힌다. 같은 주문이 돈 카드에도 서 있으면 받고 건넨 한 번으로 둘 다 끝난다', async t => {
  const h = await rig(t, async h => { const o = await h.book(await h.make('딸기 케이크 1호', 42000, 1, TODAY, '15:00'), 20000, TODAY); await CHORE(h); return o; });
  const both = h.today.bands.now.rows.map(r => /^ops:day-([a-z]+)/.exec(r.id)[1]);
  h.go('day-hand');
  await h.tap('남은 22,000원 받고 건넸어요');
  assert.equal(h.deck.cheer.title, '딸기 케이크 1호 건네기');
  h.rest();
  assert.deepEqual(h.done(), both.includes('money') ? ['딸기 케이크 1호 건네기', '딸기 케이크 1호 받은 돈 적기'] : ['딸기 케이크 1호 건네기']);
  assert.equal(h.at()[0], h.at()[1], '남은 카드 하나가 마지막 번호다');
});

test('앞서 잘못 적은 돈을 오늘 0원으로 바로잡은 뒤 진짜 받은 돈을 적으면 끝낸 일이다. 바로잡은 주문을 취소한 것은 아니다', async t => {
  const build = async h => { const o = await h.book(await h.make('딸기 케이크 1호', 42000, 1, '2026-12-26', '15:00'), 42000); await CHORE(h); return o; };
  const undo = h => h.edit(h.o, { op: 'correct', paid: 0, due: TODAY, reason: '다른 손님의 입금' });
  for (const [work, title] of [[h => h.edit(h.o, { op: 'deposit', amount: 42000, due: '', received: TODAY }), '딸기 케이크 1호 받은 돈 적기'], [h => h.edit(h.o, { op: 'cancel', refundChecked: true, refund: 0 }), '']]) {
    const h = await rig(t, build);
    await h.away(undo);
    assert.deepEqual([h.deck.phase, h.done()], ['card', []], '바로잡은 것은 받은 것이 아니다');
    h.go('day-money');
    await h.tap('주문 보기');
    await h.away(work);
    assert.deepEqual([h.deck.phase, h.deck.cheer?.title || '', h.done()], [title ? 'cheer' : 'card', title, title ? [title] : []]);
  }
});

test('카드의 「이대로 두기」는 보냈다고 말하지 않는다', async t => {
  const h = await rig(t, async h => { const o = await h.make('치즈 케이크 1호', 39000, 1, '2026-12-26', '13:00'); await h.edit(o, { op: 'sent' }); await CHORE(h); return o; });
  h.go('day-quiet');
  await h.tap('이대로 두기');
  assert.deepEqual([h.deck.phase, h.deck.cheer.title], ['cheer', '치즈 케이크 1호 그대로 두기']);
  assert.doesNotMatch(h.deck.room.rows.find(r => r.bot === 'guest').say, /보냈|연락했|답장/);
});

test('첫 문의 카드에서 답장을 보내면 첫 답장의 편지와 첫 견적의 견적서가 차례로 놓이고, 되돌리면 함께 걷힌다', async t => {
  const h = await rig(t);
  h.core.deckCtl.handle({ act: 'deck', do: 'ask' }); h.draw();
  const o = await h.make('레몬 케이크 1호', 45000, 1, '2026-12-26', '15:00'), r = await h.edit(o, { op: 'sent' });
  h.core.opsData = (await h.s.api.snapshot()).data;
  const item = 'ops:day-send-20261222', owner = `${item}:${[...shopJobs({ asOf: TODAY, cards: [{ id: 'day-send-20261222', kind: 'lead', open: { tab: 'orders', id: o.id } }] }).keys()][0].split(':').at(-1)}`;
  h.core.deckCtl.asked({ item, owner, title: '레몬 케이크 1호 견적 보내기' }); h.draw();
  assert.deepEqual([h.deck.phase, h.done()], ['cheer', ['레몬 케이크 1호 견적 보내기']]);
  h.pass(CHEER_MS);
  assert.equal(h.deck.keep?.id, 'reply');
  h.pass(KEEP_MS);
  assert.equal(h.deck.keep?.id, 'quote');
  h.rest();
  assert.deepEqual([h.deck.phase, h.deck.keeps.map(k => k.id), h.deck.nextKeep.includes('답장')], ['night', ['reply', 'quote'], false]);
  await h.s.daily('ledger', { op: 'undo', token: r.model.daily.ledger.undo.token });
  h.core.opsData = (await h.s.api.snapshot()).data;
  h.core.deckCtl.undone({ item, owner }); h.draw();
  assert.deepEqual([h.done(), h.deck.keeps, h.deck.card?.id], [[], [], item]);
});

/* ── 가게 일이 아닌 줄: 그 방에서 할 일을 정말 마치고 왔는지는 그 줄을 세운 점검이 안다 ── */
const CHECK = (...rows) => ({ checkup: { visible: true, actions: {}, rows: rows.map(([k, tone, more]) => ({ key: k, tone, word: { ok: '정상', warn: '확인 필요', idle: '점검 전' }[tone], value: '', unit: '', line: '한 건 확인 필요', title: k, open: { kind: 'room', key: k }, why: [], bits: [], ...more })) }, office: null, run: null, state: 'ready' });
const BIZ = ['biz', 'warn', { open: { kind: 'nav', target: 'design' }, setup: { title: '내 가게 정보 채우기', line: '', open: { kind: 'nav', target: 'design' } } }];
const canon = oneLiner => ({ ok: true, expectedVersion: 1, sessionStamp: 's1', canon: { version: 1, identity: { oneLiner, audience: '' }, offer: { products: '', pricing: '' } } });
const setup = more => ({ canon: null, state: 'ready', ...more });
/* [이름, 카드, 앞, 뒤, 끝냈는지] */
const ROOMS = [
  ['점검이 이제 괜찮다고 한다', 'check:pc', { check: CHECK(['pc', 'warn']) }, { check: CHECK(['pc', 'ok']) }, true],
  ['점검이 처음부터 다시 돌아 아직 모른다', 'check:pc', { check: CHECK(['pc', 'warn']) }, { check: CHECK(['pc', 'idle', { unread: true }]) }, false],
  ['점검 줄이 통째로 없어졌다', 'check:pc', { check: CHECK(['pc', 'warn']) }, { check: CHECK() }, false],
  ['써 둔 답장 초안을 지웠거나 보냈다', 'check:todo', { check: CHECK(['todo', 'warn', { replies: { n: 2, deptId: 'd1' } }]) }, { check: CHECK(['todo', 'ok']) }, false],
  ['처음 안내를 마쳤다', 'setup:firstrun', { setup: setup({ firstrunDue: true }) }, { setup: setup({ firstrunDue: false }) }, true],
  ['처음 안내 창이 열려 줄만 잠깐 빠졌다', 'setup:firstrun', { setup: setup({ firstrunDue: true }) }, { setup: setup({ firstrunDue: true, firstrunOpen: true }) }, false],
  ['업무 폴더를 골랐다', 'setup:ops-folder', { setup: setup({ opsNoFolder: true }) }, { setup: setup({ opsNoFolder: false }) }, true],
  ['가게 정보를 채웠다', 'setup:canon', { check: CHECK(BIZ), setup: setup({ canon: canon('') }) }, { check: CHECK(['biz', 'ok']), setup: setup({ canon: canon('망원동 케이크 가게') }) }, true],
  ['가게 정보를 비워 둔 채 줄만 빠졌다', 'setup:canon', { check: CHECK(BIZ), setup: setup({ canon: canon('') }) }, { check: CHECK(['biz', 'ok']), setup: setup({ canon: canon('') }) }, false],
  ['메일 문의 먼저 읽어 두기를 켰다', 'setup:mail', { setup: setup({ mailOff: true }) }, { setup: setup({}) }, true, { on: true }],
  ['메일 문의를 켜지 못한 채 줄만 빠졌다', 'setup:mail', { setup: setup({ mailOff: true }) }, { setup: setup({}) }, false, { on: false }],
];
for (const [name, card, was, next, fine, mail] of ROOMS) test(`다른 방에 다녀왔더니 ${name}. ${fine ? '끝낸 것이다' : '끝냈다고 하지 않는다'}`, async t => {
  const h = await rig(t, async h => { h.src = was; await CHORE(h); });
  h.go(card);
  const title = h.today.bands.now.rows.concat(h.today.bands.setup.rows).find(r => r.id === card).title;
  h.core.todayHandle({ act: 'c', id: 'act:' + h.today.detail.acts[0].id });
  // 메일 줄은 가게 자료의 mail에서 서고 빠지므로 둘을 함께 바꾼다
  const read = h.s.api.snapshot, put = data => ({ ...data, mail: { reading: false, ...mail } });
  await h.away(() => { h.src = next; if (mail) { h.core.opsData = put(h.core.opsData); h.s.api.snapshot = async () => { const r = await read(); return { ...r, data: put(r.data) }; }; } });
  assert.ok(![...h.today.bands.now.rows, ...h.today.bands.setup.rows].some(r => r.id === card), '줄은 없어졌다');
  assert.deepEqual([h.deck.phase, h.deck.cheer?.title || '', h.done()], fine ? ['cheer', title, [title]] : ['card', '', []]);
  h.rest();
  assert.deepEqual([h.deck.card.id.includes('day-job'), h.at()], [true, fine ? [2, 2] : [1, 1]]);
});

/* ── 앞뒤를 견주는 셈만 ── */
const job = (name, id, bot = 'guest') => [`ops:day-${name}-1:${id}`, { item: `ops:day-${name}-1`, id, name, who: id, bot }];
const page = (jobs, did = {}, more = {}) => ({ id: 's', day: TODAY, jobs: new Map(jobs), did, ...more });
const said = (was, next, told) => { const r = doneSince(was, next, told); return [r.done.map(j => [j.name, j.id, j.how]), r.back]; };
test('가게나 날이 바뀌었거나 같은 판이면 견주지 않는다. 카드에 남아 있는 일은 셈이 늘었어도 끝낸 것이 아니다', () => {
  const was = page([job('hand', 'a')]), did = { 'hand:a': 1 };
  assert.deepEqual(said(was, page([], did)), [[['hand', 'a', 'hand']], []]);
  for (const next of [page([], did, { id: 'x' }), page([], did, { day: '2026-12-23' }), page([job('hand', 'a')], did), was, null]) assert.deepEqual(said(was, next), [[], []]);
  assert.deepEqual(said(null, page([], did)), [[], []]);
});
test('셈 하나를 두 일에 쓰지 않는다. 카드마다 부탁한 일부터 맞추고, 이 화면에서 이미 말한 일은 제 셈을 쓴 것으로 친다', () => {
  const both = page([job('hand', 'a'), job('money', 'a', 'money')]);
  assert.deepEqual(said(both, page([], { 'hand:a': 1, 'money:a': 5000 }))[0], [['hand', 'a', 'hand'], ['money', 'a', 'paid']]);
  assert.deepEqual(said(both, page([], { 'money:a': 5000 }))[0], [['money', 'a', 'paid']], '돈만 받았고 건넬 카드는 날짜가 옮겨져 빠졌다');
  const told = new Set([job('hand', 'a')[0]]);
  assert.deepEqual(said(both, page([], { 'hand:a': 1 }), told)[0], [], '건넨 셈은 이미 말한 일의 것이다');
  assert.deepEqual(said(both, page([], { 'hand:a': 1, 'money:a': 5000 }), told)[0], [['money', 'a', 'paid']]);
  assert.deepEqual(said(page([job('hand', 'a')], { 'money:a': 9 }), page([], { 'money:a': 4 }))[0], [], '줄어든 셈은 끝낸 것이 아니다');
  const less = page([job('money', 'a')], { 'money:a': -20000 });
  assert.deepEqual([said(less, page([], { 'money:a': 0 }))[0], said(less, page([]))[0]], [[['money', 'a', 'paid']], []], '바로잡은 돈을 다시 받았다. 셈이 없어진 것은 취소했거나 되돌린 것이다');
});
test('모르는 카드와 본체가 번호를 주지 않은 카드는 세지 않는다. 여럿이 든 카드는 글에서 품목을 읽는다', () => {
  const open = id => ({ tab: 'orders', id }), names = data => [...shopJobs({ asOf: TODAY, ...data }).values()].map(j => [j.name, j.id, j.who, j.bot]);
  for (const data of [null, {}, { cards: 7 }, { cards: [null, { id: 3 }, { id: 'day-toString-1', open: open('a') }, { id: 'sales-1', open: open('a') }, { id: 'day-people-1', open: open('a') }, { id: 'day-reply-1' }] }]) assert.deepEqual([...shopJobs(data)], []);
  const card = { id: 'day-change-1', kind: 'lead', detail: '손님이 다른 조건을 원합니다.\n딸기 케이크 1호  2026-12-24 12:00\n치즈 케이크 1호  2026-12-24 17:00', open: open('a') };
  assert.deepEqual(names({ cards: [card] }), [['change', 'a', '딸기 케이크 1호', 'guest']]);
  assert.deepEqual(names({ cards: [{ ...card, ids: ['a', 'b', 'c'] }] }), [['change', 'a', '딸기 케이크 1호', 'guest'], ['change', 'b', '치즈 케이크 1호', 'guest'], ['change', 'c', '', 'guest']]);
  assert.deepEqual(names({ cards: [{ id: 'day-cash-1', kind: 'balance', detail: '적어 둔 날이 지났습니다.\n처리했는지 적을 지난 일정  2건', open: { tab: 'money', id: 'cash' } }] }), [['cash', 'cash', '', 'money']]);
});
