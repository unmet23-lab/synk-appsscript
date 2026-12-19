// 맡기기가 화면 조종기(orb-face.mjs)에 이어진 길(3단계 설계 10장). 본체를 합성 다리로 띄운다. 자료는 모두 합성이다.
// 오늘 목록의 맡기기 줄에서 「내 가게에서 보기」를 누르면 내 가게가 열리고, 맡기기 구역이 펼쳐져 맨 위로 오며, 초점이 그 구역의 「접기」로 간다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrbFaceController } from '../renderer/orb-face.mjs';

const day = n => new Date(Date.now() + n * 864e5 + 9 * 3600e3).toISOString().slice(0, 10);
const ID1 = 'a'.repeat(32), MONTH = 'so-' + 'd'.repeat(32) + '-1-1';
const KINDS = [{ kind: 's15', n: 2900, days: 10, fixes: 2, gets: '15초 세로 영상 한 편' }, { kind: 'photo', n: 1000, days: 3, fixes: 2, gets: '제품을 든 사진 5장' }];
const quoted = () => ({
  open: true, today: day(0), bought: 1000, asksLeft: 5, ever: true, kinds: KINDS,
  orders: [{ id: ID1, kind: 's15', state: 'quoted', rev: 2, brief: null, asked: day(-1), quote: { n: 2900, days: 10, gets: '15초 세로 영상 한 편', fixes: 2, say: '', until: day(6), round: 1 },
    offer: { n: 2900, d: 0, due: day(10) }, hold: null, made: null, trouble: null, fixesLeft: 2, end: null }],
});
const planState = () => ({
  sell: true, bought: true, plan: 'basic', from: 'paid', readerUntil: '', test: true, won: 19900, until: day(20), pay: MONTH, nextTag: 'f'.repeat(16), overdue: '', next: null,
  late: null, busy: null, closing: false, notice: null, card: { name: '신한카드', last4: '1234', tag: 'e'.repeat(16) }, forget: true, refunding: 0, checking: 0,
  credits: { left: 100, held: 0, frozen: 0, soon: null, soonBought: null, bought: [] }, quote: { up: null, down: null, quit: null },
  plans: [{ id: 'basic', won: 19900, credits: 100, seats: null }, { id: 'ultra', won: 99000, credits: 600, seats: 3 }],
  packs: [100, 300, 1000, 3000].map(n => ({ n, won: n * 100 })), terms: 'plan-v1', termsUrl: 'https://synk.im/shift/solio/plan/terms/',
});

/* 다리의 solioHand 흉내: 부른 것을 센다 */
function handBridge(state = quoted) {
  const b = { calls: { snapshot: [], act: [], open: [] }, changed: [] };
  b.api = {
    snapshot: async fresh => { b.calls.snapshot.push(fresh); return { ok: true, key: 'k-hand-0001', hand: state() }; },
    act: async input => { b.calls.act.push(input); return { ok: true, hand: state() }; },
    open: async input => { b.calls.open.push(input); return { ok: true }; },
    onChanged: cb => { b.changed.push(cb); return () => { b.off = true; }; },
  };
  return b;
}
const planBridge = (heard = []) => ({ snapshot: async fresh => { (heard.asked ||= []).push(fresh); return { ok: true, key: 'k-plan-0001', plan: planState() }; }, act: async () => ({ ok: true }), terms: async () => ({ ok: true }),
  onChanged: cb => { heard.push(cb); return () => { heard.off = (heard.off || 0) + 1; }; } });

/* solio-plan-face.test.mjs와 같은 꼴로 본체를 띄우고, 다리에 solioHand(와 solioPlan)를 더한다 */
async function boot(t, solioHand, solioPlan = undefined) {
  const scenes = [], m = new Map(), wait = async n => { for (let i = 0; i < n; i++) { await new Promise(r => setImmediate(r)); if (i % 3 === 2) await new Promise(r => setTimeout(r, 2)); } };
  const view = { root: { dataset: {} }, render: s => { scenes.push(s); }, intro: async () => {}, hurryIntro() {}, move: async () => {}, dive: async () => {}, arrive: async () => {},
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => false, prefersReducedMotion: () => true, emitState() {}, dispose() {} };
  const face = createOrbFaceController({ view,
    options: { initialState: { status: 'restoring' }, onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
      onOpenSpace: destination => ({ ok: true, destination }), solioHand, solioPlan },
    env: { storage: { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }, setTimeout: fn => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} } });
  t.after(() => face.dispose());
  await wait(20);
  face.setState({ status: 'signed-in', accountKey: '20000000-0000-4000-8000-000000000002', generation: 1 });
  await wait(30);
  const rows = () => { const s = scenes.at(-1).room?.today; return s ? [...s.bands.setup.rows, ...s.bands.now.rows, ...s.bands.week.rows].map(r => r.id) : []; };
  return { face, wait, last: () => scenes.at(-1), rows };
}
/* 오늘 목록의 견적 줄에서 내 가게의 맡기기 구역을 연다 */
async function openFromToday(h) {
  const id = 'ops:hand-quote-' + ID1;
  assert.ok(h.rows().includes(id), h.rows().join());
  assert.equal(h.face.handle('today-list', { act: 'c', id: 'row:' + id }), true);
  assert.equal(h.face.handle('today-list', { act: 'c', id: `act:${id}:look` }), true);
  await h.wait(12);
}

test('견적 줄의 「내 가게에서 보기」는 내 가게를 열고 맡기기 구역을 펼쳐 올려 보이며, 초점을 그 구역의 접기에 둔다', async t => {
  const b = handBridge(), h = await boot(t, b.api);
  assert.equal(b.changed.length, 1, '바뀜 알림을 한 번 구독한다');
  await openFromToday(h);
  const s = h.last();
  assert.equal(s.room.prog, 'shop');
  const hand = s.room.shop.secs.find(x => x.key === 'hand');
  assert.ok(hand?.card, '맡기기 구역이 펼쳐져 있다');
  assert.equal(hand.act.arg, 'hand:fold');
  assert.deepEqual(s.room.shop.reveal, { key: 'hand', seq: 1 });
  assert.equal(s.focus, 'shop-arg:hand:fold');
  assert.ok(b.calls.snapshot.includes(true), '펼칠 때 새로 묻는다');
  // 맡기기 누름은 맡기기 조종기로 간다. 의뢰 거절은 묻지 않고 보낸다
  assert.equal(h.face.handle('shop', 'hand:refuse:' + ID1), true);
  await h.wait(6);
  assert.deepEqual(b.calls.act, [{ op: 'refuse', id: ID1, rev: 2, key: 'k-hand-0001' }]);
  assert.equal(h.face.handle('shop', 'hand:fold'), true);
  await h.wait(3);
  assert.equal(h.last().room.shop.secs.find(x => x.key === 'hand').card, null);
});

test('「충전하기」는 같은 내 가게 안의 요금제 구역을 펼쳐 올리고 그 구역의 접기에 초점을 둔다', async t => {
  const b = handBridge(), h = await boot(t, b.api, planBridge());
  await openFromToday(h);
  const card = h.last().room.shop.secs.find(x => x.key === 'hand').card;
  assert.ok(card.rows.find(r => r.k === 's15').acts.some(a => a.arg === 'hand:charge'), '충전한 크레딧이 모자라면 충전하기가 선다');
  assert.equal(h.face.handle('shop', 'hand:charge'), true);
  await h.wait(6);
  const s = h.last();
  assert.ok(s.room.shop.secs.find(x => x.key === 'plan')?.card, '요금제 구역이 펼쳐져 있다');
  assert.equal(s.room.shop.reveal.key, 'plan');
  assert.equal(s.focus, 'shop-arg:plan:fold');
  assert.deepEqual(b.calls.act, [], '충전하기는 서버에 아무것도 보내지 않는다');
  const keys = s.room.shop.secs.map(x => x.key);
  assert.equal(keys.indexOf('hand'), keys.indexOf('plan') + 1, '맡기기 구역은 요금제 구역 바로 다음에 선다');
});

test('요금제가 바뀌었다는 알림(충전 뒤)에 맡기기 상태도, 맡기기가 지갑을 움직이면 요금제 상태도 서버에 새로 묻고, 본체를 닫으면 그 구독도 풀린다', async t => {
  let state = quoted;
  const heard = [], b = handBridge(() => state()), h = await boot(t, b.api, planBridge(heard));
  assert.equal(heard.length, 2, '요금제 조종기와 맡기기가 하나씩 구독한다');
  const before = b.calls.snapshot.length;
  for (const cb of heard) cb();
  await h.wait(6);
  assert.deepEqual(b.calls.snapshot.slice(before), [true]);
  // 거꾸로 맡기기가 지갑을 움직이면 요금제 구역도 서버에 새로 묻는다. 두 구역의 크레딧이 어긋나지 않는다
  const asked = heard.asked.length;
  state = () => ({ ...quoted(), bought: 100 });
  b.changed[0]();
  await h.wait(6);
  assert.deepEqual(heard.asked.slice(asked), [true]);
  h.face.dispose();
  assert.equal(heard.off, 2);
});

test('요청서의 「고치기」는 맡기기 조종기가 받지 않고 내 가게 정보 고치기와 같은 길로 간다', async t => {
  const plain = await boot(t, handBridge().api), b = handBridge(), h = await boot(t, b.api);
  await openFromToday(plain);
  await openFromToday(h);
  const a = plain.face.handle('shop', 'field:identity.brandName'), c = h.face.handle('shop', 'hand:field:identity.brandName');
  await plain.wait(6);
  await h.wait(6);
  assert.equal(c, a);
  assert.equal(h.last().room?.prog, plain.last().room?.prog);
  assert.deepEqual(b.calls.act, []);
});

test('다리에 solioHand가 없으면 맡기기 구역과 줄이 서지 않고, 본체를 닫으면 바뀜 구독도 풀린다', async t => {
  const h = await boot(t, undefined);
  assert.equal(h.rows().some(id => id.startsWith('ops:hand-')), false);
  assert.equal(h.face.handle('shop', 'hand:open'), false, '내 가게가 열려 있지 않으면 받지 않는다');
  const b = handBridge(), g = await boot(t, b.api);
  g.face.dispose();
  assert.equal(b.off, true);
});
