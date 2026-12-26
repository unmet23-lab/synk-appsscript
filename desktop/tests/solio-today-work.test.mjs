// 솔리오 「오늘」 카드에서 바로 끝내는 가게 일(renderer/solio-today-work.mjs)과 그 줄을 쥔 오늘 목록. 본체는 진짜(src/solio-ops-host.cjs)를 임시 폴더에 세운다. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { clockKo, runWork, workPack } from '../renderer/solio-today-work.mjs';
import { createTodayListCtl, LIST_TOAST_MS } from '../renderer/solio-today-list-ctl.mjs';
import { fromOps, quoteFillOf } from '../renderer/solio-today-list.mjs';
import { solioQueue } from '../renderer/solio-queue.mjs';
const { shop } = createRequire(import.meta.url)('./fixtures/solio-work-shop.cjs');

const TODAY = '2026-12-22', SAID = { copied: '복사했습니다.', copyFail: '복사하지 못했습니다.' };
const memStore = () => { const m = new Map(); return { m, get: k => m.get(k) ?? null, set(k, v) { m.set(k, v); return true; } }; };

/* 진짜 가게에 이은 오늘 목록. 앱의 다리(renderer/orb-face.mjs의 workListAct)와 같은 꼴로 보낸다 */
async function rig(t, build) {
  const s = shop('work', {}), known = new Set(), h = { s, copied: [], canCopy: true, finished: [], undone: [], passed: 0, timers: new Map(), seq: 0, long: 0 };
  t.after(() => s.done());
  const key = o => ({ id: o.id, version: o.version, approved: true });
  h.edit = (o, v) => s.daily('ledger', { ...key(o), ...v });
  h.make = async (item, price, count, date, time, more = {}) => { const { model } = await s.studio('issue', { item, price, count, date, time, terms: '', image: '', rush: false, rate: 0, leadMinutes: null, source: '대화 입력', approved: true, checkedDifference: '', ...more }), o = model.orders.find(x => !known.has(x.id)); known.add(o.id); return o; };
  h.book = async (o, paid, due = '') => { await h.edit(o, { op: 'sent' }); await s.studio('accept', { ...key(o), manual: true, paymentChecked: true }); if (paid !== undefined) await h.edit(o, { op: 'payment', paid, due, received: '2026-12-16' }); return o; };
  s.on('2026-12-16', 10);
  await s.studio('open');
  await build(h);
  s.to(22, 9);
  h.data = (await s.api.snapshot()).data;
  const send = async (cmd, value) => { try { return await s.studio(cmd, value); } catch (e) { return { ok: false, code: 'VALUE', message: e.message.split(': ').at(-1) }; } };
  h.ctl = createTodayListCtl({ now: () => s.clock.at.getTime(), store: memStore(), account: () => 'a1', render: () => h.draw(), toastMs: () => h.long,
    setTimer: (fn, ms) => { const id = ++h.seq; h.timers.set(id, ms); return id; }, clearTimer: id => { h.timers.delete(id); },
    run: { finished: x => h.finished.push(x), undone: x => h.undone.push(x), passed: () => { h.passed++; }, open: x => { h.opened = x; return true; },
      ops: async o => { if (!o.work) { h.opened = o; return { ok: true }; } const r = await runWork(o.work, { send, copy: async x => { h.copied.push(x); return h.canCopy; }, text: SAID });
        if (r.note) return { ok: r.ok, copied: r.copied === true, note: r.note };
        if (!r.ok) return { ok: false, note: r.res?.message || '적지 못했습니다.' };
        h.data = r.data; return { ok: true, say: [o.say, r.more].filter(Boolean).join(' '), undo: r.undo ? { id: o.id, work: r.undo } : null }; } } });
  h.draw = () => h.scene = h.ctl.scene({ check: null, queue: { ...solioQueue([], s.clock.at.getTime()), state: 'ready' }, ops: { data: h.data, state: 'ready' }, setup: { canon: null, state: 'ready' }, sched: null, now: s.clock.at.getTime() });
  h.row = part => h.scene.bands.now.rows.find(r => r.id.includes(part));
  h.pick = part => { h.ctl.handle({ act: 'c', id: `row:${h.row(part).id}` }); return h.scene.detail; };
  h.acts = () => h.scene.detail.acts.map(a => a.label + (a.go ? '!' : ''));
  h.press = async label => { const a = [...h.scene.detail.acts].find(x => x.label === label); assert.ok(a, `「${label}」 단추: ${h.acts().join(', ')}`); h.ctl.handle({ act: 'c', id: 'act:' + a.id }); for (let i = 0; i < 600; i++) { await new Promise(r => setTimeout(r, 4)); if (!h.scene.detail?.acts?.some(x => x.busy) && !Object.values(h.ctl.peek().ui.busy).some(Boolean)) break; } h.draw(); };
  h.draw();
  return h;
}

test('시각은 사장님이 말하는 대로 읽는다', () => {
  assert.equal(clockKo('09:30에 만나 15:00에 끝나고 00:05와 12:00'), '오전 9시 30분에 만나 오후 3시에 끝나고 오전 12시 5분와 오후 12시');
  assert.equal(clockKo('24:00, 9:5, 금액 1,200:00원'), '24:00, 9:5, 금액 1,200:00원', '시각이 아닌 것은 그대로 둔다');
  assert.equal(clockKo(null), '');
});

test('본체가 주문을 실어 주지 않은 카드와 모르는 카드는 풀지 않는다. 견적 비서와 가져온 예약의 주문은 여는 단추만 선다', () => {
  const open = { tab: 'orders', id: 'a' }, job = { id: 'a', version: 1, item: '케이크', count: 1, date: TODAY, time: '15:00', amount: 1000, paid: 0, step: 'today', can: ['deliver'], confirmed: true };
  for (const c of [null, {}, { id: 'day-hand-1', open }, { id: 'day-hand-1', jobs: [job] }, { id: 'sales-1', open, jobs: [job] }, { id: 'day-toString-1', open, jobs: [job] }, { id: 'day-hand-1', open, jobs: [{}] }]) assert.equal(workPack(c, TODAY), null);
  assert.equal(workPack({ id: 'day-hand-1', open, jobs: [job] }, ''), null, '오늘을 모르면 풀지 않는다');
  const p = workPack({ id: 'day-hand-1', label: '주문 보기', open, jobs: [{ id: 'q1', item: '웨딩 케이크', date: TODAY, time: '11:00', amount: 5000, step: 'today', can: [], out: true }] }, TODAY);
  assert.deepEqual(p.jobs[0].acts.map(a => [a.label, a.kind, a.run?.open?.id]), [['주문 보기', 'open', 'x:q1'], ['오늘은 넘기기', 'skip', undefined]]);
});

test('오늘 건넬 주문이 둘이면 한 줄에 서고, 하나를 끝내면 그 줄에 남은 하나가 그대로 카드가 된다. 되돌리면 돈과 주문이 함께 돌아온다', async t => {
  const h = await rig(t, async h => { await h.book(await h.make('딸기 케이크 1호', 42000, 1, TODAY, '15:00'), 20000, TODAY); await h.book(await h.make('치즈 케이크 1호', 39000, 1, TODAY, '16:00'), 39000); });
  const id = h.row('day-hand').id;
  assert.equal(h.row('day-hand').title, '건넬 주문 2건 챙기기');
  h.pick('day-hand');
  assert.deepEqual([h.scene.detail.kind, h.scene.detail.asks.map(a => [a.who, a.when, a.title])], ['reply', [['딸기 케이크 1호', '오후 3시', '딸기 케이크 1호 오늘 건네기'], ['치즈 케이크 1호', '오후 4시', '치즈 케이크 1호 오늘 건네기']]]);
  assert.deepEqual(h.acts(), ['남은 22,000원 받고 건넸어요!', '건네기만 했어요', '주문 보기', '오늘은 넘기기']);
  assert.equal(h.data.marks.got, 59000);
  await h.press('남은 22,000원 받고 건넸어요');
  assert.equal(h.data.marks.got, 81000, '받은 돈이 이번 달 금액에 더해진다');
  assert.equal(h.scene.toast.text, '22,000원 받고 건넸다고 적었습니다.');
  assert.deepEqual([h.finished.length, h.finished[0].item, h.finished[0].owner !== id], [1, id, true], '끝낸 것은 줄이 아니라 그 안의 주문이다');
  assert.deepEqual([h.row('day-hand').id, h.row('day-hand').title], [id, '치즈 케이크 1호 오늘 건네기']);
  h.ctl.handle({ act: 'c', id: 'undo' });
  for (let i = 0; i < 400 && !h.undone.length; i++) await new Promise(r => setTimeout(r, 4));
  h.draw();
  assert.deepEqual([h.undone[0], h.data.marks.got, h.row('day-hand').title], [{ item: id, owner: h.finished[0].owner }, 59000, '건넬 주문 2건 챙기기']);
});

test('셋 가운데 하나를 끝내고 되돌리면 다음 것이 아니라 되돌린 그 일이 다시 펼쳐진다', async t => {
  const h = await rig(t, async h => { for (const [item, price, time] of [['딸기 케이크 1호', 42000, '13:00'], ['치즈 케이크 1호', 39000, '14:00'], ['레몬 케이크 1호', 45000, '15:00']]) await h.book(await h.make(item, price, 1, TODAY, time), price); });
  h.pick('day-hand');
  const open = () => { const d = h.scene.detail; return [d.asks.length, d.asks.find(a => a.key === d.cur).who]; };
  assert.deepEqual(open(), [3, '딸기 케이크 1호']);
  await h.press('건넸어요');
  assert.deepEqual(open(), [2, '치즈 케이크 1호']);
  h.ctl.handle({ act: 'c', id: 'undo' });
  for (let i = 0; i < 400 && !h.undone.length; i++) await new Promise(r => setTimeout(r, 4));
  h.draw();
  assert.deepEqual(open(), [3, '딸기 케이크 1호']);
  // 첫 문의 카드에서 보낸 것도 같다
  const row = h.row('day-hand').id, keys = h.scene.detail.asks.map(a => a.key);
  h.ctl.did({ item: row, owner: 'q9', ask: keys[2], say: '보냈다고 적었습니다.', call: { id: 'x', work: { text: '되돌리기' } } }); h.draw();
  h.ctl.handle({ act: 'c', id: 'undo' });
  for (let i = 0; i < 400 && h.undone.length < 2; i++) await new Promise(r => setTimeout(r, 4));
  h.draw();
  assert.deepEqual(open(), [3, '레몬 케이크 1호']);
});

test('넘기기는 주문마다 적힌다. 하나를 넘기면 남은 하나가 서고, 모두 넘기면 줄이 접힌다', async t => {
  const h = await rig(t, async h => { await h.book(await h.make('딸기 케이크 1호', 42000, 1, TODAY, '15:00'), 42000); await h.book(await h.make('치즈 케이크 1호', 39000, 1, TODAY, '16:00'), 39000); });
  h.pick('day-hand');
  await h.press('오늘은 넘기기');
  assert.deepEqual([h.passed, h.finished.length, h.row('day-hand').title], [1, 0, '치즈 케이크 1호 오늘 건네기'], '넘긴 것은 끝낸 것이 아니다');
  h.pick('day-hand');
  await h.press('오늘은 넘기기');
  assert.equal(h.row('day-hand'), undefined);
  h.ctl.handle({ act: 'c', id: 'undo' }); h.draw();
  assert.equal(h.row('day-hand').title, '치즈 케이크 1호 오늘 건네기', '방금 넘긴 것만 돌아온다');
});

test('여럿을 묶은 줄에서도 일마다 넘기는 단추가 하나 있다. 넘긴 일의 조건이나 받을 돈이 그날 바뀌면 다시 선다', async t => {
  const h = await rig(t, async h => {
    h.quotes = [await h.make('치즈 케이크 1호', 39000, 1, '2026-12-26', '13:00'), await h.make('레몬 케이크 1호', 45000, 1, '2026-12-26', '15:00')];
    for (const q of h.quotes) await h.edit(q, { op: 'sent' });
    h.order = await h.book(await h.make('딸기 케이크 1호', 42000, 1, TODAY, '15:00'), 20000, TODAY);
  });
  h.pick('day-quiet');
  const asks = h.scene.detail.asks.length;
  assert.deepEqual([asks, h.acts()], [2, ['글 복사!', '연락했어요', '이대로 두기', '주문 보기', '오늘은 넘기기']]);
  await h.press('오늘은 넘기기');
  assert.equal(h.row('day-quiet').title, '레몬 케이크 1호 견적 다시 연락하기');
  h.pick('day-hand');
  await h.press('오늘은 넘기기');
  assert.equal(h.row('day-hand'), undefined);
  // 그 주문의 받는 시각이 바뀌었다. 아침에 넘긴 것은 앞 조건의 일이다
  const now = (await h.s.studio('open')).model.orders.find(x => x.id === h.order.id), cond = { item: '딸기 케이크 1호', price: 42000, count: 1, date: TODAY, time: '17:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: null, source: '대화 입력' };
  await h.s.studio('issue', { ...cond, approved: true, checkedDifference: '', id: h.order.id, version: now.version, amend: true, replace: true });
  const next = (await h.s.studio('open')).model.orders.find(x => x.id === h.order.id);
  await h.s.studio('accept', { id: h.order.id, version: next.pending.version, approved: true, manual: true, paymentChecked: true });
  h.data = (await h.s.api.snapshot()).data; h.draw();
  assert.match(h.pick('day-hand').table[0][1], /오후 5시/, '바뀐 조건으로 다시 선다');
});

test('받는 시각을 모르는 예약도 날짜만 바르게 말한다', () => {
  const open = { tab: 'orders', id: 'a' }, when = more => workPack({ id: 'day-hand-1', label: '주문 보기', open, jobs: [{ id: 'q1', item: '웨딩 케이크', date: TODAY, amount: 5000, step: 'today', can: [], out: true, ...more }] }, TODAY).jobs[0].table;
  assert.deepEqual([when({}), when({ time: '' }), when({ time: '11:00' })], [[['받는 날', '오늘']], [['받는 날', '오늘']], [['받는 날', '오늘 오전 11시']]]);
});

test('안 보낸 견적은 답할 주소가 든 글을 복사한 뒤 보냈다고 적고, 답이 없는 견적은 써 둔 글로 다시 연락한다', async t => {
  const h = await rig(t, async h => { const q = await h.make('치즈 케이크 1호', 39000, 1, '2026-12-26', '13:00'); await h.edit(q, { op: 'sent' }); h.s.on('2026-12-21', 18); await h.make('딸기 케이크 1호', 42000, 2, '2026-12-26', '13:00'); });
  h.pick('day-send');
  assert.deepEqual(h.acts(), ['견적 글 복사!', '이미 보냈어요', '주문 보기', '오늘은 넘기기']);
  await h.press('견적 글 복사');
  assert.match(h.copied[0], /84,000원[\s\S]*https?:\/\/\S+#\S+$/);
  assert.ok(h.row('day-send'), '복사만으로는 끝나지 않는다');
  h.s.clock.at = new Date(h.s.clock.at.getTime() + 1000); h.draw();
  assert.deepEqual(h.acts(), ['견적 글 복사', '보냈어요!', '주문 보기', '오늘은 넘기기'], '복사한 뒤에는 방금 보낸 것을 묻는다');
  await h.press('보냈어요');
  assert.equal(h.row('day-send'), undefined);
  h.pick('day-quiet');
  assert.deepEqual(h.acts(), ['글 복사!', '연락했어요', '이대로 두기', '주문 보기', '오늘은 넘기기']);
  h.canCopy = false;
  await h.press('글 복사');
  assert.deepEqual([h.scene.detail.note, h.scene.detail.fail], [SAID.copyFail, true], '복사가 막히면 그 자리에서 그렇다고 말한다');
  await h.press('연락했어요');
  assert.equal(h.row('day-quiet'), undefined);
  assert.equal(h.finished.length, 2);
});

test('받는 날 하루 앞 낮이면 몇 분께 확인 글을 보낼지 한 줄로 선다. 글을 복사하면 확인했다고 적을 차례가 되고, 되돌리면 그 글이 다시 선다', async t => {
  const h = await rig(t, async h => {
    for (const [item, price, count, date, time, paid] of [['딸기 케이크 1호', 42000, 2, '2026-12-23', '14:00', 62000], ['치즈 케이크 1호', 39000, 1, '2026-12-23', '16:00'], ['레몬 케이크 1호', 45000, 1, '2026-12-28', '11:00', 45000]]) await h.book(await h.make(item, price, count, date, time), paid);
  });
  assert.equal(h.row('day-eve'), undefined, '오전에는 서지 않는다');
  h.s.to(22, 13); h.data = (await h.s.api.snapshot()).data; h.draw();
  assert.equal(h.row('day-eve').title, '내일 건넬 두 분께 확인 글 보내기');
  h.pick('day-eve');
  const asks = () => h.scene.detail.asks.map(a => [a.who, a.when]), text = '안녕하세요, 약속한 날이 다가와 한 번 더 확인드립니다.\n12월 23일 수요일 오후 2시, 딸기 케이크 1호 2개입니다.\n남은 금액은 22,000원입니다.\n그대로 준비해도 괜찮을까요? 바뀐 점이 있으면 편하게 말씀해 주세요.';
  assert.deepEqual([h.scene.detail.lead, h.scene.detail.more, asks()], ['글은 써 두었습니다. 하나씩 복사해 보내면 됩니다.', '함께 보낼 글', [['딸기 케이크 1호 2개', '내일 오후 2시'], ['치즈 케이크 1호', '내일 오후 4시']]]);
  assert.deepEqual(h.acts(), ['확인 글 복사!', '이미 확인했어요', '바꾸거나 취소한대요', '오늘은 넘기기']);
  assert.deepEqual([h.scene.detail.draft.text, h.scene.detail.asks[1].lead], [text, '내일 오후 4시에 건넬 주문입니다. 약속을 잊지 않으시게 아래 글을 보내 주세요. 받은 돈을 적으면 남은 금액도 글에 들어갑니다.']);
  await h.press('확인 글 복사');
  assert.deepEqual([h.copied, asks().length], [[text], 2], '복사만으로는 끝나지 않는다');
  h.s.clock.at = new Date(h.s.clock.at.getTime() + 1000); h.draw();
  assert.deepEqual(h.acts(), ['확인 글 복사', '확인했어요!', '바꾸거나 취소한대요', '오늘은 넘기기']);
  // 보내기 전에 돈을 더 받은 것으로 적으면 남은 금액이 달라진다. 앞에 복사한 글은 낡았으니 새 글을 다시 복사하게 한다
  const reread = async () => { h.data = (await h.s.api.snapshot()).data; h.draw(); }, first = h.data.cards.find(c => c.id.startsWith('day-eve-')).jobs[0];
  assert.equal(h.scene.detail.note, SAID.copied);
  await h.edit(first, { op: 'deposit', amount: 2000, due: '' });
  await reread();
  assert.deepEqual([h.acts().slice(0, 2), h.scene.detail.note, /남은 금액은 20,000원입니다/.test(h.scene.detail.draft.text)], [['확인 글 복사!', '이미 확인했어요'], '', true]);
  await h.press('확인 글 복사');
  h.s.clock.at = new Date(h.s.clock.at.getTime() + 1000); await reread();
  assert.deepEqual([/20,000원/.test(h.copied.at(-1)), h.acts()[1], h.scene.detail.note], [true, '확인했어요!', SAID.copied], '글이 그대로면 다시 읽어도 복사한 것으로 남는다');
  await h.press('확인했어요');
  assert.deepEqual([h.scene.toast.text, h.finished.at(-1).how, h.row('day-eve').title], ['약속을 확인했다고 적었습니다.', 'eve', '치즈 케이크 1호 확인 글 보내기']);
  h.ctl.handle({ act: 'c', id: 'undo' });
  for (let i = 0; i < 400 && !h.undone.length; i++) await new Promise(r => setTimeout(r, 4));
  h.draw();
  assert.equal(h.row('day-eve').title, '내일 건넬 두 분께 확인 글 보내기');
  // 바꾸거나 취소해 달라는 손님은 그 주문을 열어 정한다
  h.pick('day-eve');
  await h.press('바꾸거나 취소한대요');
  assert.deepEqual([h.opened.open.tab, h.opened.open.id], ['orders', h.data.cards.find(c => c.id.startsWith('day-eve-')).jobs[0].id]);
  await h.press('오늘은 넘기기');
  assert.equal(h.row('day-eve').title, '치즈 케이크 1호 확인 글 보내기');
});

test('확인 글의 제목은 건넬 날과 몇 분인지로 부른다. 같은 손님의 주문은 한 분이고, 날이 섞이면 곧이라고 한다', () => {
  const job = (id, over = {}) => ({ id, version: 1, item: '딸기 케이크 1호', count: 1, kinds: 1, date: '2026-12-23', time: '15:00', amount: 42000, paid: 42000, due: '', payments: [], claim: null, step: 'booked', can: ['deliver', 'part', 'edit', 'cancel', 'eve'], left: null, parts: [], confirmed: true, sentAt: 1, draft: '글', ...over });
  const title = (...jobs) => { const p = fromOps({ cards: [{ id: 'day-eve-20261222', kind: 'delivery', title: '곧 건넬 주문', detail: '설명', label: '주문 보기', open: { tab: 'orders', id: 'a' }, jobs }], asOf: TODAY }).packs[0]; return p.many(p.jobs.length, p.jobs); };
  assert.equal(title(job('a'), job('b'), job('c')), '내일 건넬 세 분께 확인 글 보내기');
  assert.equal(title(job('a', { code: '단골' }), job('b', { code: '단골' }), job('c')), '내일 건넬 두 분께 확인 글 보내기');
  assert.equal(title(job('a', { date: '2026-12-28' }), job('b', { date: '2026-12-28' })), '12월 28일에 건넬 두 분께 확인 글 보내기');
  assert.equal(title(job('a'), job('b', { date: '2026-12-24' })), '곧 건넬 두 분께 확인 글 보내기');
  assert.deepEqual([12, 13].map(n => title(...Array.from({ length: n }, (_, i) => job('j' + i)))), ['내일 건넬 열두 분께 확인 글 보내기', '내일 건넬 손님 13명께 확인 글 보내기']);
  // 일부를 먼저 건넨 주문은 남은 수량으로 부르고, 돈을 적을 주문도 여기서는 건넬 약속만 본다
  const [part, paid] = workPack({ id: 'day-eve-20261222', label: '주문 보기', open: { tab: 'orders', id: 'a' }, jobs: [job('a', { count: 3, left: 2, parts: [{ date: '2026-12-20', qty: [1] }] }), job('b', { step: 'paid', paid: null, can: ['deposit', 'payment', 'deliver', 'edit', 'cancel', 'eve'] })] }, TODAY).jobs;
  assert.deepEqual([part.who, part.table.find(([k]) => k === '남은 수량')], ['딸기 케이크 1호 2개', ['남은 수량', '2개']]);
  assert.deepEqual([paid.acts.map(a => a.label), paid.table.at(-1)], [['확인 글 복사', '이미 확인했어요', '바꾸거나 취소한대요', '오늘은 넘기기'], ['받은 돈', '아직 적지 않음']]);
  // 같은 상품을 같은 시각에 받는 손님은 적어 두신 이름으로 가린다. 보낼 글에는 이름을 넣지 않는다
  const same = workPack({ id: 'day-eve-20261222', label: '주문 보기', open: { tab: 'orders', id: 'a' }, jobs: ['초록공방', '파랑꽃집', ''].map((code, i) => job('j' + i, { code })) }, TODAY).jobs;
  assert.deepEqual(same.map(j => [j.lead.split('.')[0], j.draft.text]), [['초록공방 손님께 내일 오후 3시에 건넬 주문입니다', '글'], ['파랑꽃집 손님께 내일 오후 3시에 건넬 주문입니다', '글'], ['내일 오후 3시에 건넬 주문입니다', '글']]);
});

test('정해 둔 일은 단계를 하나씩 누르지 않고 한 번에 끝내며 다음 차례를 말한다. 되돌리면 눌러 둔 단계까지 그대로 돌아온다', async t => {
  const h = await rig(t, async h => { await h.s.daily('routine', { op: 'add', industry: '공방', title: '크림과 과일 발주', steps: ['남은 재료 세기', '거래처에 수량 보내기'], every: 7, date: TODAY }); h.s.to(22, 8); const j = (await h.s.studio('open')).model.daily.routine.jobs[0]; await h.s.daily('routine', { op: 'check', id: j.id, next: j.next, index: 0, checked: true }); });
  const jobs = async () => (await h.s.studio('open')).model.daily.routine.jobs[0];
  h.pick('day-job');
  assert.deepEqual([h.scene.detail.table, h.acts()], [[['남은 재료 세기', '마침'], ['거래처에 수량 보내기', '']], ['다 했어요!', '할 일 보기', '오늘은 넘기기']]);
  await h.press('다 했어요');
  assert.equal(h.scene.toast.text, '이번 차례를 끝냈습니다. 다음은 12월 29일 화요일에 챙겨 드립니다.');
  assert.deepEqual([h.row('day-job'), (await jobs()).next, (await jobs()).checked], [undefined, '2026-12-29', []]);
  h.ctl.handle({ act: 'c', id: 'undo' });
  for (let i = 0; i < 400 && !h.undone.length; i++) await new Promise(r => setTimeout(r, 4));
  assert.deepEqual([(await jobs()).next, (await jobs()).checked, (await jobs()).last || ''], [TODAY, [0], '']);
});

test('한 장씩 보기는 되돌리기 알림을 더 오래 둔다. 다른 길로 끝낸 일도 같은 알림과 되돌리기를 세운다', async t => {
  const h = await rig(t, async h => { await h.book(await h.make('치즈 케이크 1호', 39000, 1, TODAY, '16:00'), 39000); });
  const last = () => [...h.timers.values()].at(-1);
  h.ctl.did({ item: 'ops:day-send-1', owner: 'q9', say: '보냈다고 적었습니다.', call: { id: 'x', work: { text: '되돌리기' } } }); h.draw();
  assert.deepEqual([h.scene.toast, last()], [{ text: '보냈다고 적었습니다.', undo: true }, LIST_TOAST_MS]);
  h.ctl.handle({ act: 'c', id: 'undo' });
  for (let i = 0; i < 200 && !h.undone.length; i++) await new Promise(r => setTimeout(r, 4));
  assert.deepEqual(h.undone, [{ item: 'ops:day-send-1', owner: 'q9' }]);
  h.long = 10000; h.ctl.did({ item: 'ops:day-send-1', owner: 'q9', say: '보냈다고 적었습니다.' }); h.draw();
  assert.deepEqual([h.scene.toast.undo, last()], [false, 10000]);
});

test('나눠 받기로 한 주문은 오늘까지 받을 회차의 이름과 금액으로 말하고, 누르면 그만큼만 적는다', async t => {
  const h = await rig(t, async h => { const o = await h.book(await h.make('웨딩 케이크', 300000, 1, '2026-12-28', '13:00')); await h.edit(o, { op: 'plan', verifiedEmpty: true, plan: [{ rate: 30, date: TODAY }, { rate: 70, date: '2026-12-28' }] }); });
  const row = h.row('day-money'), d = h.pick('day-money');
  assert.match(row.title, /첫 번째 돈 확인하기|계약금 확인하기/);
  assert.ok(d.table.some(([, v]) => v === '90,000원'), JSON.stringify(d.table));
  await h.press(h.acts()[0].replace('!', ''));
  assert.equal(h.data.marks.got, 90000, '오늘 받을 회차만 적는다');
  assert.equal(h.row('day-money'), undefined, '남은 회차는 그날이 되면 선다');
  assert.equal(h.finished.length, 1);
});

test('조건을 바꾸는 중인 주문도 받을 날이 된 돈은 돈 카드에서 바로 끝낸다. 조건은 다른 카드에 그대로 남고 받은 돈은 앞 약속의 금액이다', async t => {
  let id; const h = await rig(t, async h => {
    const o = await h.book(await h.make('딸기 케이크 1호', 42000, 1, TODAY, '15:00'), 20000, TODAY); id = o.id;
    const now = (await h.s.studio('open')).model.orders.find(x => x.id === id);
    await h.s.studio('issue', { item: '딸기 케이크 1호', price: 42000, count: 1, date: '2026-12-24', time: '15:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: null, source: '대화 입력', approved: true, checkedDifference: '', id, version: now.version, amend: true, replace: true });
  });
  const two = () => h.scene.bands.now.rows.map(r => r.title).sort();
  assert.deepEqual(two(), ['딸기 케이크 1호 남은 돈 확인하기', '딸기 케이크 1호 바꾼 조건 정하기'], '조건과 돈은 다른 일이라 줄도 둘이다');
  const d = h.pick('day-money');
  assert.equal(d.lead, '오늘 받기로 한 돈이 22,000원 있습니다.', '조건 이야기는 꺼내지 않는다');
  assert.deepEqual(h.acts(), ['22,000원 받았어요!', '안내 글 복사', '주문 보기', '오늘은 넘기기']);
  await h.press('22,000원 받았어요');
  assert.deepEqual(two(), ['딸기 케이크 1호 바꾼 조건 정하기']);
  const o = h.data.cards.find(c => c.id.startsWith('day-change-')); assert.ok(o, '조건을 정하는 줄은 그대로다');
  assert.equal(h.finished.at(-1)?.work?.input?.amount ?? 22000, 22000);
});

test('일부를 먼저 건넨 주문은 남은 것을 건네기로 한 날에 남은 수량으로 선다. 다 건네면 줄이 내려가고 되돌리면 남은 수량까지 돌아온다', async t => {
  const h = await rig(t, async h => { const o = await h.book(await h.make('쿠키 세트', 20000, 2, '2026-12-18', '15:00'), 40000); await h.edit(o, { op: 'part', date: '2026-12-16', qty: [1], nextDate: TODAY, nextTime: '16:00' }); });
  const d = h.pick('day-hand');
  assert.equal(d.head, '쿠키 세트 오늘 건네기');
  assert.deepEqual(d.table.map(r => [...r]), [['받는 날', '오늘 오후 4시'], ['남은 수량', '1개'], ['금액', '40,000원'], ['남은 돈', '없음']]);
  assert.equal(d.lead, '앞서 1개를 건넸고 1개가 남았습니다. 오후 4시에 건넵니다. 돈은 다 받으셨습니다.');
  await h.press('다 건넸어요');
  assert.equal(h.row('day-hand'), undefined);
  h.ctl.handle({ act: 'c', id: 'undo' });
  for (let i = 0; i < 400 && !h.row('day-hand'); i++) { await new Promise(r => setTimeout(r, 4)); h.draw(); }
  assert.equal(h.pick('day-hand').table[1][1], '1개');
});

test('다시 연락해도 되는 손님인지 모르면 보낼 글을 내지 않고, 묶음도 글을 써 두었다고 말하지 않는다', () => {
  const job = (id, draft) => ({ id, version: 1, item: '케이크 ' + id, count: 1, date: '2026-12-26', time: '15:00', amount: 1000, paid: null, step: 'quiet', can: ['follow', 'answer', 'edit'], sentAt: +new Date(2026, 11, 18, 10), draft });
  const card = jobs => ({ id: 'day-quiet-20261222', kind: 'lead', title: '답이 없는 견적', detail: '', label: '주문 보기', open: { tab: 'orders', id: 'a' }, jobs }), pack = (...jobs) => workPack(card(jobs), TODAY), names = j => j.acts.map(a => a.label);
  assert.equal(pack(job('a', '글'), job('b', '글')).lead, '글은 써 두었습니다. 하나씩 복사해 보내면 됩니다.');
  const p = pack(job('a', '글'), job('b', ''));
  assert.equal(p.lead, '다시 연락할지 하나씩 정하면 됩니다.');
  assert.deepEqual(names(p.jobs[0]), ['글 복사', '연락했어요', '이대로 두기', '주문 보기']);
  assert.deepEqual([names(p.jobs[1]), p.jobs[1].draft], [['주문 보기', '연락했어요', '이대로 두기', '오늘은 넘기기'], null]);
  assert.match(p.jobs[1].lead, /보낼 글은 만들지 않았습니다/);
  assert.deepEqual(fromOps({ cards: [card([job('a', '글'), job('b', '')])], asOf: TODAY }).packs[0].jobs.map(j => j.acts.filter(a => a.go).map(a => a.label)), [['글 복사'], ['주문 보기']], '연락하지 않고 연락했다고 누르기 쉬운 큰 단추를 세우지 않는다');
});

test('묶음으로 만든 견적은 품목과 비용을 모두 적은 글로 복사된다', async t => {
  const h = await rig(t, async h => { h.s.on('2026-12-21', 18); await h.make('딸기 케이크 1호', 42000, 1, '2026-12-26', '13:00', { extras: [{ item: '쿠키', price: 2500, count: 1, fee: false }, { item: '배송', price: 5000, count: 1, fee: true }] }); });
  h.pick('day-send');
  await h.press('견적 글 복사');
  for (const part of [/딸기 케이크 1호/, /쿠키/, /배송/, /49,500원/, /https?:\/\/\S+#\S+$/]) assert.match(h.copied[0], part);
});

test('여러 개를 사면 깎아 주기로 한 견적은 그 약속까지 적은 글로 복사된다', async t => {
  const h = await rig(t, async h => { h.s.on('2026-12-21', 18); await h.make('쿠키 세트', 20000, 2, '2026-12-26', '13:00', { tier: { regular: 20000, sale: 18000, min: 10 }, checkedDifference: '10개 이상 18,000원 / 정상가 20,000원 / 적용 단가 20,000원' }); });
  h.pick('day-send');
  await h.press('견적 글 복사');
  assert.match(h.copied[0], /40,000원입니다\.\n10개부터는 한 개에 18,000원으로 해 드립니다\.\n/);
});

test('방금 만든 견적의 품목과 가격으로 가게 정보의 두 칸을 미리 적는다. 셀 수 없는 가격이면 적지 않는다', () => {
  assert.deepEqual(quoteFillOf({ item: '레몬 케이크 2호', price: 48000 }), { products: '레몬 케이크', pricing: '레몬 케이크 2호 48,000원' });
  assert.deepEqual(quoteFillOf({ item: '프로필 촬영', price: 90000 }), { products: '프로필 촬영', pricing: '프로필 촬영 90,000원' });
  for (const o of [null, {}, { item: '케이크', price: 0 }, { item: ' ', price: 100 }, { item: '케이크', price: '42000' }]) assert.equal(quoteFillOf(o), null);
});

test('「1벌 35,000원」으로 파는 상품은 오늘 카드와 거기서 복사한 견적 글에서도 「30벌」이다', async t => {
  const s = shop('unit', {}, { identity: { industry: '공방' }, essence: { products: '기모 후드', pricing: '기모 후드 1벌 35,000원' } });
  t.after(() => s.done());
  await s.studio('open');
  await s.studio('issue', { item: '기모 후드', price: 35000, count: 30, date: '2026-12-28', time: '15:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: 60, source: '대화 입력', approved: true, checkedDifference: '' });
  const job = workPack((await s.api.snapshot()).data.cards.find(c => c.id.startsWith('day-send-')), TODAY).jobs[0], copied = [];
  await runWork(job.acts.find(a => a.kind === 'copy').run.work, { send: (cmd, value) => s.studio(cmd, value), copy: async x => { copied.push(x); return true; }, text: SAID });
  assert.deepEqual([job.who, /기모 후드 30\S+/.exec(copied[0])?.[0]], ['기모 후드 30벌', '기모 후드 30벌']);
});
