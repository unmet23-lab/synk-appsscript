// 요금제와 크레딧이 화면 조종기(orb-face.mjs)에 이어진 길(2단계 설계 10장). 본체를 합성 다리로 띄운다. 자료는 모두 합성이다.
// 오늘 목록의 돈 줄에서 「내 가게에서 보기」를 누르면 내 가게가 열리고, 요금제 구역이 펼쳐져 맨 위로 오며, 초점이 그 구역의 「접기」로 간다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrbFaceController } from '../renderer/orb-face.mjs';

const day = n => new Date(Date.now() + n * 864e5 + 9 * 3600e3).toISOString().slice(0, 10);
const MONTH = 'so-' + 'd'.repeat(32) + '-1-1';
const lateState = () => ({
  sell: true, bought: true, plan: 'basic', from: 'paid', readerUntil: '', test: true, won: 19900, until: day(20), pay: MONTH, nextTag: 'f'.repeat(16), overdue: '', next: null,
  late: { until: day(5), again: day(1), won: 19900 }, busy: null, closing: false, notice: null, card: { name: '신한카드', last4: '1234', tag: 'e'.repeat(16) }, forget: true, refunding: 0, checking: 0,
  credits: { left: 0, held: 0, frozen: 0, soon: null, soonBought: null, bought: [] },
  quote: { up: null, down: null, quit: null },
  plans: [{ id: 'basic', won: 19900, credits: 100, seats: null }, { id: 'ultra', won: 99000, credits: 600, seats: 3 }],
  packs: [100, 300, 1000, 3000].map(n => ({ n, won: n * 100 })), terms: 'plan-v1', termsUrl: 'https://synk.im/shift/solio/plan/terms/',
});

/* 다리의 solioPlan 흉내: 부른 것을 센다 */
function planBridge(state = lateState) {
  const b = { calls: { snapshot: [], act: [], terms: 0 }, changed: [] };
  b.api = {
    snapshot: async fresh => { b.calls.snapshot.push(fresh); return { ok: true, key: 'k-plan-0001', plan: state() }; },
    act: async input => { b.calls.act.push(input); return { ok: true }; },
    terms: async () => { b.calls.terms += 1; return { ok: true }; },
    onChanged: cb => { b.changed.push(cb); return () => { b.off = true; }; },
  };
  return b;
}

/* solio-today-entry.test.mjs의 liveToday와 같은 꼴로 본체를 띄우고, 다리에 solioPlan을 더한다 */
async function boot(t, solioPlan) {
  const scenes = [], m = new Map(), wait = async n => { for (let i = 0; i < n; i++) { await new Promise(r => setImmediate(r)); if (i % 3 === 2) await new Promise(r => setTimeout(r, 2)); } };
  const view = { root: { dataset: {} }, render: s => { scenes.push(s); }, intro: async () => {}, hurryIntro() {}, move: async () => {}, dive: async () => {}, arrive: async () => {},
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => false, prefersReducedMotion: () => true, emitState() {}, dispose() {} };
  const face = createOrbFaceController({ view,
    options: { initialState: { status: 'restoring' }, onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
      onOpenSpace: destination => ({ ok: true, destination }), solioPlan },
    env: { storage: { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }, setTimeout: fn => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} } });
  t.after(() => face.dispose());
  await wait(20);
  face.setState({ status: 'signed-in', accountKey: '20000000-0000-4000-8000-000000000002', generation: 1 });
  await wait(30);
  const rows = () => { const s = scenes.at(-1).room?.today; return s ? [...s.bands.setup.rows, ...s.bands.now.rows, ...s.bands.week.rows].map(r => r.id) : []; };
  return { face, wait, last: () => scenes.at(-1), rows };
}

test('늦은 결제 줄의 「내 가게에서 보기」는 내 가게를 열고 요금제 구역을 펼쳐 올려 보이며, 초점을 그 구역의 접기에 둔다', async t => {
  const b = planBridge(), h = await boot(t, b.api);
  assert.equal(b.changed.length, 1, '바뀜 알림을 한 번 구독한다');
  assert.ok(h.rows().includes('ops:plan-late'), h.rows().join());
  assert.equal(h.face.handle('today-list', { act: 'c', id: 'row:ops:plan-late' }), true);
  assert.equal(h.face.handle('today-list', { act: 'c', id: 'act:ops:plan-late:look' }), true);
  await h.wait(12);
  const s = h.last();
  assert.equal(s.room.prog, 'shop');
  const plan = s.room.shop.secs.find(x => x.key === 'plan');
  assert.ok(plan?.card, '요금제 구역이 펼쳐져 있다');
  assert.equal(plan.act.arg, 'plan:fold');
  assert.deepEqual(s.room.shop.reveal, { key: 'plan', seq: 1 });
  assert.equal(s.focus, 'shop-arg:plan:fold');
  assert.ok(b.calls.snapshot.includes(true), '펼칠 때 새로 묻는다');
  // 접으면 카드가 걷히고, 내 가게의 요금제 누름은 요금제 조종기로만 간다
  assert.equal(h.face.handle('shop', 'plan:fold'), true);
  await h.wait(3);
  assert.equal(h.last().room.shop.secs.find(x => x.key === 'plan').card, null);
  assert.equal(h.face.handle('shop', 'plan:terms'), true, '접힌 동안의 약관은 받기만 하고 아무것도 하지 않는다');
  await h.wait(3);
  assert.equal(b.calls.terms, 0);
  assert.deepEqual(b.calls.act, []);
});

test('다리에 solioPlan이 없으면 요금제 구역과 돈 줄이 서지 않고, 다른 자리는 그대로 돈다', async t => {
  const h = await boot(t, undefined);
  assert.equal(h.rows().some(id => id.startsWith('ops:plan-')), false);
  assert.equal(h.face.handle('shop', 'plan:open'), false, '내 가게가 열려 있지 않으면 받지 않는다');
});

test('본체를 닫으면 요금제 바뀜 구독도 풀린다', async t => {
  const b = planBridge(), h = await boot(t, b.api);
  h.face.dispose();
  assert.equal(b.off, true);
});
