// 「내 가게」 요금제 구역의 누름과 상태(renderer/solio-plan-ctl.mjs). 2단계 설계 10장. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlanCtl, failCode, planTodayItems } from '../renderer/solio-plan-ctl.mjs';
import { validateItem, LIST_BANDS } from '../renderer/solio-today-list.mjs';
import { planTodayRows } from '../renderer/solio-plan-model.mjs';
import { PLAN_TEXT, failWords, askOf } from '../renderer/solio-plan-model.mjs';

const now = Date.parse('2026-12-17T10:00:00+09:00');
const PLANS = [{ id: 'basic', won: 19900, credits: 100, seats: null }, { id: 'ultra', won: 99000, credits: 600, seats: 3 }];
const PACKS = [100, 300, 1000, 3000].map(n => ({ n, won: n * 100 }));
const TAG = 'e'.repeat(16), MONTH = 'so-' + 'd'.repeat(32) + '-1-1', WAS = 'f'.repeat(16);
const work = { open: true, plan: 'free', top: 1, level: 1, use: { pct: 17 } };

function state(changes = {}) {
  return {
    sell: true, bought: false, plan: 'free', from: 'none', readerUntil: '', test: true, won: 0, until: '', pay: '', nextTag: '', overdue: '', next: null, late: null,
    busy: null, closing: false, notice: null, card: null, forget: false, refunding: 0, checking: 0,
    credits: { left: 0, held: 0, frozen: 0, soon: null, soonBought: null, bought: [] },
    quote: { up: null, down: null, quit: null }, plans: PLANS, packs: PACKS, terms: 'plan-v1', termsUrl: 'https://synk.im/shift/solio/plan/terms/',
    ...changes,
  };
}
const basic = (changes = {}) => state({ bought: true, plan: 'basic', from: 'paid', won: 19900, until: '2027-01-17', pay: MONTH, nextTag: WAS, card: { name: '신한카드', last4: '1234', tag: TAG },
  credits: { left: 130, held: 0, frozen: 0, soon: { n: 100, until: '2027-01-17' }, soonBought: null, bought: [] },
  quote: { up: { won: 99000, seats: 3 }, down: null, quit: { pay: MONTH, back: 12300, check: false, held: false } }, ...changes });

const flush = () => new Promise(r => setTimeout(r, 0));

/* 다리(solioPlan)를 흉내 낸다. 답은 차례로 꺼내고, 함수면 불러서 쓴다 */
function bridge({ snapshots = [], acts = [] } = {}) {
  const calls = { snapshot: [], act: [], terms: 0 }, listeners = [];
  const api = {
    snapshot: async fresh => { calls.snapshot.push(fresh); const r = snapshots.length ? snapshots.shift() : { ok: true, key: 'k1', plan: state() }; return typeof r === 'function' ? r() : r; },
    act: async input => { calls.act.push(input); const r = acts.length ? acts.shift() : { ok: true, plan: state() }; return typeof r === 'function' ? r(input) : r; },
    terms: async () => { calls.terms++; return { ok: true }; },
    onChanged: cb => { listeners.push(cb); return () => { const i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); }; },
  };
  return { api, calls, listeners, changed: () => listeners.forEach(cb => cb()) };
}
function mount(b, { account = 'acct-a' } = {}) {
  let acct = account, draws = 0, clock = now;
  const ctl = createPlanCtl({ api: b.api, account: () => acct, render: () => { draws++; }, now: () => clock });
  return { ctl, draws: () => draws, switchTo: a => { acct = a; }, tick: ms => { clock += ms; } };
}

test('펼치면 서버에 새로 묻고, 돈이 오가는 단추는 먼저 묻는 글만 보이며 「확인」을 눌러야 보낸다', async () => {
  const b = bridge({ snapshots: [{ ok: true, key: 'k1', plan: state() }, { ok: true, key: 'k1', plan: state() }], acts: [{ ok: true, plan: state({ busy: { why: 'join' } }) }] });
  const { ctl, draws } = mount(b);
  ctl.start();
  await flush();
  assert.deepEqual(b.calls.snapshot, [false], '처음에는 본체가 들고 있는 상태를 읽는다');
  assert.equal(ctl.scene(work).act.arg, 'plan:open');
  assert.equal(ctl.scene(work).card, null);
  assert.equal(ctl.act('plan:open'), true);
  await flush();
  assert.deepEqual(b.calls.snapshot, [false, true], '펼칠 때는 서버에 새로 묻는다');
  const open = ctl.scene(work);
  assert.equal(open.act.arg, 'plan:fold');
  assert.deepEqual(open.card.columns.map(c => c.act?.arg || ''), ['', 'plan:join:basic', 'plan:join:ultra']);
  // 시작 단추는 보내지 않고 묻는다
  assert.equal(ctl.act('plan:join:basic'), true);
  assert.equal(b.calls.act.length, 0);
  const asking = ctl.scene(work);
  assert.equal(asking.card.ask.text, '기본 월 19,900원으로 시작합니다. 브라우저에 카드 등록 창이 열리고, 등록하면 첫 달이 결제됩니다.');
  assert.deepEqual(asking.card.ask.acts.map(a => a.arg), ['plan:confirm', 'plan:cancel']);
  // 확인을 누르면 서버가 보여 준 값을 그대로, 읽은 판의 열쇠와 함께 보낸다
  const before = draws();
  assert.equal(ctl.act('plan:confirm'), true);
  assert.equal(ctl.scene(work).card.ask.busy, true, '보내는 동안에는 묻는 글이 그대로 서고 단추는 쉰다');
  assert.ok(draws() > before);
  await flush();
  assert.deepEqual(b.calls.act, [{ version: 1, op: 'ticket', for: 'join', plan: 'basic', won: 19900, terms: 'plan-v1', key: 'k1' }]);
  const done = ctl.scene(work);
  assert.equal(done.card.ask, null);
  assert.equal(done.card.fail, '');
  assert.equal(done.say, PLAN_TEXT.busy, '답에 실린 새 상태(결제 확인 중)를 바로 보인다');
});

test('「취소」는 보내지 않고 묻기를 거두며, 확인을 부른 단추로 돌아갈 자리를 남긴다', async () => {
  const b = bridge({ snapshots: [{ ok: true, key: 'k1', plan: basic() }, { ok: true, key: 'k1', plan: basic() }] });
  const { ctl } = mount(b);
  ctl.start();
  await flush();
  ctl.act('plan:open');
  await flush();
  ctl.act('plan:buy:300');
  assert.equal(ctl.scene(work).card.ask.text, '신한카드 1234로 30,000원을 결제합니다.');
  ctl.act('plan:cancel');
  const back = ctl.scene(work);
  assert.equal(back.card.ask, null);
  assert.equal(back.card.back, 'plan:buy:300');
  assert.equal(b.calls.act.length, 0);
  // 묻지 않은 채 누른 「확인」은 아무것도 보내지 않는다
  ctl.act('plan:confirm');
  await flush();
  assert.equal(b.calls.act.length, 0);
});

test('묻는 사이 상태가 바뀌어 묻는 글이 달라지면 묻기를 거두고 바뀌었다고 말하며, 「확인」으로 보내지 않는다', async () => {
  const b = bridge({ snapshots: [
    { ok: true, key: 'k1', plan: basic() }, { ok: true, key: 'k1', plan: basic() },
    // 다른 기기에서 올리기 값이 바뀌었다
    { ok: true, key: 'k1', plan: basic({ quote: { up: { won: 109000, seats: 2 }, down: null, quit: { pay: MONTH, back: 12300, check: false, held: false } } }) },
  ] });
  const { ctl } = mount(b);
  ctl.start();
  await flush();
  ctl.act('plan:open');
  await flush();
  ctl.act('plan:up');
  assert.match(ctl.scene(work).card.ask.text, /99,000원/);
  b.changed();
  await flush();
  const after = ctl.scene(work);
  assert.equal(after.card.ask, null);
  assert.equal(after.card.fail, failWords('CHANGED'));
  ctl.act('plan:confirm');
  await flush();
  assert.equal(b.calls.act.length, 0);
  // 글이 그대로인 새 상태는 묻기를 거두지 않는다
  const c = bridge({ snapshots: [{ ok: true, key: 'k1', plan: basic() }, { ok: true, key: 'k1', plan: basic() }, { ok: true, key: 'k1', plan: basic({ credits: { left: 120, held: 0, frozen: 0, soon: { n: 100, until: '2027-01-17' }, soonBought: null, bought: [] } }) }] });
  const m = mount(c);
  m.ctl.start();
  await flush();
  m.ctl.act('plan:open');
  await flush();
  m.ctl.act('plan:up');
  c.changed();
  await flush();
  assert.match(m.ctl.scene(work).card.ask.text, /99,000원/);
  m.ctl.act('plan:confirm');
  await flush();
  assert.deepEqual(c.calls.act, [{ version: 1, op: 'up', won: 99000, terms: 'plan-v1', pay: MONTH, was: WAS, key: 'k1' }]);
});

test('서버가 거절하면 그 까닭을 그 자리에 적고, 화면이 본 판이 낡았으면 새로 읽는다', async () => {
  const declined = basic();
  const b = bridge({
    snapshots: [{ ok: true, key: 'k1', plan: basic() }, { ok: true, key: 'k1', plan: basic() }, { ok: true, key: 'k2', plan: basic() }],
    acts: [{ ok: false, code: 'DECLINED', plan: declined }, { ok: false, code: 'STALE' }, { ok: false, code: 'WAITING', plan: basic() }, () => { throw new Error('끊김'); }],
  });
  const { ctl } = mount(b);
  ctl.start();
  await flush();
  ctl.act('plan:open');
  await flush();
  const press = async arg => { ctl.act(arg); ctl.act('plan:confirm'); await flush(); await flush(); return ctl.scene(work).card; };
  assert.equal((await press('plan:buy:100')).fail, '카드사가 결제를 받지 않았습니다. 돈은 나가지 않았습니다. 카드를 바꾸거나 잠시 뒤 다시 눌러 주세요.');
  // 낡은 판: 바뀌었다고 말하고 새 열쇠를 읽어 다음 누름에 쓴다
  assert.equal((await press('plan:buy:100')).fail, failWords('CHANGED'));
  assert.deepEqual(b.calls.snapshot.at(-1), true);
  // [1218 화면 GA5] 결제 결과를 기다린다는 답인데 상태가 아직 그렇게 말하지 않으면 구역이 말한다
  assert.equal((await press('plan:buy:100')).fail, PLAN_TEXT.busy);
  assert.equal(b.calls.act.at(-1).key, 'k2');
  // 다리가 던지면 답을 받지 못했다고 적는다
  assert.equal((await press('plan:buy:100')).fail, failWords('NETWORK'));
});

test('로그인이 끊긴 답은 받은 상태를 거두고 로그인 글을 남기며, 본체가 서지 못한 답은 답을 못 받았다고 적는다', async () => {
  assert.equal(failCode('SIGN_IN_REQUIRED'), 'LOGIN');
  assert.equal(failCode('AUTH_CHANGED'), 'LOGIN');
  assert.equal(failCode('NOT_AVAILABLE'), 'NETWORK');
  assert.equal(failCode('LAUNCHER_ONLY'), 'NETWORK');
  assert.equal(failCode(''), 'NETWORK');
  assert.equal(failCode('VALUE'), 'CHANGED');
  assert.equal(failCode('FULL'), 'FULL');
  const b = bridge({ snapshots: [{ ok: true, key: 'k1', plan: basic() }, { ok: true, key: 'k1', plan: basic() }], acts: [{ ok: false, code: 'SIGN_IN_REQUIRED' }] });
  const { ctl } = mount(b);
  ctl.start();
  await flush();
  ctl.act('plan:open');
  await flush();
  ctl.act('plan:stop');
  ctl.act('plan:confirm');
  await flush();
  // 상태를 거두면 판매 구역은 서지 않고 봇이 쓴 양만 남는다. [1218 화면 GA7] 로그인 안내는 카드가 없어도 구역에 알림으로 남는다
  const left = ctl.scene(work);
  assert.deepEqual(left.card, { columns: [], rows: [], terms: { label: PLAN_TEXT.terms, url: '' }, ask: null, fail: failWords('LOGIN'), back: 'plan:stop' });
  assert.deepEqual(left.rows.map(r => r.k), ['plan', 'use']);
  const bare = ctl.scene(null);
  assert.deepEqual([bare.rows.length, bare.card.fail], [0, failWords('LOGIN')]);
  // 다시 로그인해 상태를 읽으면 로그인 안내를 거둔다
  b.changed();
  await flush();
  assert.equal(ctl.scene(work).card.fail, '');
});

test('보내는 동안에는 접기, 취소, 다른 단추를 받지 않고 한 번만 보낸다', async () => {
  let release;
  const b = bridge({ snapshots: [{ ok: true, key: 'k1', plan: basic() }, { ok: true, key: 'k1', plan: basic() }], acts: [() => new Promise(r => { release = () => r({ ok: true, plan: basic() }); })] });
  const { ctl } = mount(b);
  ctl.start();
  await flush();
  ctl.act('plan:open');
  await flush();
  ctl.act('plan:quit');
  assert.equal(ctl.scene(work).card.ask.text, '지금 끊으면 12,300원을 돌려드립니다. 남은 딸린 크레딧은 없어집니다.');
  ctl.act('plan:confirm');
  ctl.act('plan:confirm');
  ctl.act('plan:cancel');
  ctl.act('plan:fold');
  ctl.act('plan:buy:100');
  await flush();
  assert.equal(b.calls.act.length, 1);
  assert.equal(ctl.busy, true);
  assert.equal(ctl.scene(work).card.ask.busy, true);
  release();
  await flush();
  assert.equal(ctl.busy, false);
  assert.equal(ctl.scene(work).card.ask, null);
  assert.deepEqual(b.calls.act[0], { version: 1, op: 'quit', pay: MONTH, back: 12300, key: 'k1' });
});

test('예약 취소는 돈이 오가지 않아 묻지 않고 바로 보낸다', async () => {
  const reserved = basic({ next: { do: 'up', at: '2027-01-17', won: 99000 } });
  const b = bridge({ snapshots: [{ ok: true, key: 'k1', plan: reserved }, { ok: true, key: 'k1', plan: reserved }] });
  const { ctl } = mount(b);
  ctl.start();
  await flush();
  ctl.act('plan:open');
  await flush();
  assert.deepEqual(ctl.scene(work).card.rows.find(r => r.k === 'reserve').acts.map(a => a.arg), ['plan:keep']);
  ctl.act('plan:keep');
  await flush();
  assert.deepEqual(b.calls.act, [{ version: 1, op: 'keep', pay: MONTH, do: 'up', was: WAS, key: 'k1' }]);
});

test('계정이 바뀌면 앞 계정의 상태와 펼침을 버리고, 보내는 사이 바뀌면 그 답을 새 계정 화면에 쓰지 않는다', async () => {
  let release;
  const b = bridge({
    snapshots: [{ ok: true, key: 'k1', plan: basic() }, { ok: true, key: 'k1', plan: basic() }, { ok: true, key: 'k9', plan: state() }],
    acts: [() => new Promise(r => { release = () => r({ ok: false, code: 'DECLINED', plan: basic() }); })],
  });
  const m = mount(b);
  m.ctl.start();
  await flush();
  m.ctl.act('plan:open');
  await flush();
  m.ctl.act('plan:buy:100');
  m.ctl.act('plan:confirm');
  await flush();
  m.switchTo('acct-b');
  // 새 계정은 아직 받은 상태가 없어 봇이 쓴 양만 서고, 펼칠 단추도 카드도 없다
  const empty = m.ctl.scene(work);
  assert.equal(empty.act, null, '새 계정은 아직 받은 상태가 없다');
  assert.equal(empty.card, null);
  assert.equal(m.ctl.scene(null), null);
  release();
  await flush();
  // 새 계정을 처음 그릴 때 그 계정의 상태를 읽었다. 앞 계정의 답(기본 요금제와 거절)은 쓰지 않는다
  assert.deepEqual(b.calls.snapshot, [false, true, false]);
  const fresh = m.ctl.scene(work);
  assert.equal(fresh.card, null, '새 계정 화면은 접힌 채로 선다');
  assert.equal(fresh.act.arg, 'plan:open');
  assert.equal(fresh.rows.find(r => r.k === 'plan').text, '무료');
  // 로그인하지 않은 화면은 아무것도 하지 않는다
  m.switchTo('');
  assert.equal(m.ctl.act('plan:open'), false);
  assert.equal(m.ctl.scene(work), null);
  assert.deepEqual(m.ctl.todayRows(), []);
});

test('누른 일보다 먼저 물은 상태가 뒤늦게 와도 그 답의 새 상태를 덮지 않는다', async () => {
  let late;
  const b = bridge({
    snapshots: [{ ok: true, key: 'k1', plan: basic() }, { ok: true, key: 'k1', plan: basic() }, () => new Promise(r => { late = () => r({ ok: true, key: 'k1', plan: basic() }); })],
    acts: [{ ok: true, plan: basic({ next: { do: 'stop', at: '2027-01-17', won: 0 } }) }],
  });
  const { ctl } = mount(b);
  ctl.start();
  await flush();
  ctl.act('plan:open');
  await flush();
  b.changed();
  ctl.act('plan:stop');
  ctl.act('plan:confirm');
  await flush();
  late();
  await flush();
  assert.equal(ctl.scene(work).rows.find(r => r.k === 'plan').text, '기본, 1월 17일에 끝납니다');
});

test('오늘 목록의 돈 줄은 모델의 셋뿐이고, 「내 가게에서 보기」는 구역을 펼친 채로 열며 새로 묻는다', async () => {
  const lateState = basic({ late: { until: '2026-12-20', again: '2026-12-18', won: 19900 } });
  const b = bridge({ snapshots: [{ ok: true, key: 'k1', plan: lateState }, { ok: true, key: 'k1', plan: lateState }] });
  const { ctl } = mount(b);
  ctl.start();
  await flush();
  const rows = ctl.todayRows();
  assert.deepEqual(rows.map(r => [r.id, r.src, r.band, r.title]), [['ops:plan-late', 'ops', 'now', '카드 결제가 되지 않았습니다']]);
  assert.deepEqual(validateItem(rows[0]), []);
  // 늦은 결제 줄은 넘기지 않고 「내 가게에서 보기」 하나만 둔다
  assert.deepEqual(rows[0].detail.acts.map(a => [a.id, a.kind, a.go, a.run]), [['look', 'open', true, { open: { kind: 'shop-plan' } }]]);
  assert.equal(ctl.openCard(), true);
  await flush();
  assert.deepEqual(b.calls.snapshot, [false, true]);
  assert.ok(ctl.scene(work).card, '구역이 펼쳐져 있다');
  // 이미 펼쳐져 있으면 다시 묻지 않는다
  ctl.openCard();
  await flush();
  assert.equal(b.calls.snapshot.length, 2);
});

test('약관은 펼친 카드에서만 본체에 열어 달라고 하고, 다리가 없거나 닫은 뒤에는 아무것도 하지 않는다', async () => {
  const b = bridge({ snapshots: [{ ok: true, key: 'k1', plan: state() }, { ok: true, key: 'k1', plan: state() }] });
  const { ctl } = mount(b);
  ctl.start();
  await flush();
  // 접힌 동안에는 카드의 단추가 없다. 늦게 온 누름은 받기만 한다
  assert.equal(ctl.act('plan:terms'), true);
  await flush();
  assert.equal(b.calls.terms, 0);
  ctl.act('plan:open');
  await flush();
  assert.equal(ctl.act('plan:terms'), true);
  await flush();
  assert.equal(b.calls.terms, 1);
  // 'plan:'으로 시작하지 않는 단추는 받지 않는다
  assert.equal(ctl.act('bot:on'), false);
  ctl.dispose();
  assert.equal(b.listeners.length, 0, '닫으면 바뀜 알림을 끊는다');
  assert.equal(ctl.act('plan:open'), false);
  const none = createPlanCtl({ api: null, account: () => 'acct-a' });
  none.start();
  assert.equal(none.act('plan:open'), false);
  assert.equal(none.scene(work), null);
  assert.deepEqual(none.todayRows(), []);
  assert.equal(none.openCard(), false);
});

test('그리기가 실패해도 상태는 그대로 이어진다', async () => {
  const b = bridge({ snapshots: [{ ok: true, key: 'k1', plan: state() }, { ok: true, key: 'k1', plan: state() }] });
  const ctl = createPlanCtl({ api: b.api, account: () => 'acct-a', render: () => { throw new Error('그리기 실패'); }, now: () => now });
  ctl.start();
  await flush();
  assert.equal(ctl.act('plan:open'), true);
  await flush();
  assert.ok(ctl.scene(work).card);
});

test('오늘 목록의 돈 줄은 줄 계약을 지키고, 알림 줄에는 나중에 하기가 있으며, 같은 상태는 같은 지문을 낸다', () => {
  const reader = state({ plan: 'basic', from: 'reader', readerUntil: '2026-12-19' });
  const soon = state({ bought: true, credits: { left: 120, held: 0, frozen: 0, soon: null, soonBought: { n: 120, until: '2026-12-24' }, bought: [] } });
  const items = [...planTodayItems(planTodayRows(reader, now)), ...planTodayItems(planTodayRows(soon, now))];
  assert.deepEqual(items.map(i => [i.id, i.band]), [['ops:plan-reader', 'week'], ['ops:plan-soon', 'week']]);
  for (const i of items) {
    assert.deepEqual(validateItem(i), [], i.id);
    assert.ok(LIST_BANDS.includes(i.band));
    assert.deepEqual(i.detail.acts.map(a => [a.id, a.kind, a.go]), [['look', 'open', true], ['later', 'skip', false]]);
    assert.deepEqual(i.detail.acts[1].run, { ledger: 'skip' });
  }
  assert.equal(planTodayItems(planTodayRows(reader, now))[0].fp, items[0].fp);
  // 끝나는 날이 바뀌면 지문도 바뀌어 넘긴 줄이 다시 선다
  assert.notEqual(planTodayItems(planTodayRows(state({ plan: 'basic', from: 'reader', readerUntil: '2026-12-20' }), now))[0].fp, items[0].fp);
  assert.deepEqual(planTodayItems(null), []);
});

test('그릴 때 상태를 읽은 지 십 분이 지났으면 다시 읽고, 그 사이에는 다시 읽지 않는다', async () => {
  const lateState = basic({ late: { until: '2026-12-20', again: '2026-12-18', won: 19900 } });
  const b = bridge({ snapshots: [{ ok: true, key: 'k1', plan: basic() }, { ok: true, key: 'k1', plan: lateState }] });
  const m = mount(b);
  m.ctl.start();
  await flush();
  assert.deepEqual(m.ctl.todayRows(), []);
  m.tick(9 * 60000);
  m.ctl.todayRows();
  m.ctl.scene(work);
  await flush();
  assert.equal(b.calls.snapshot.length, 1);
  // 결제일 오전에 결제가 안 됐다: 화면을 켜 둔 채로도 오늘 목록에 선다
  m.tick(60000);
  m.ctl.todayRows();
  m.ctl.todayRows();
  await flush();
  assert.deepEqual(b.calls.snapshot, [false, false], '한 번만 읽고, 서버에 새로 묻게 하지 않는다');
  assert.deepEqual(m.ctl.todayRows().map(r => r.id), ['ops:plan-late']);
});

test('약관을 열지 못하면 그 자리에 까닭을 적는다', async () => {
  const b = bridge({ snapshots: [{ ok: true, key: 'k1', plan: state() }, { ok: true, key: 'k1', plan: state() }] });
  b.api.terms = async () => ({ ok: false, code: 'BROWSER' });
  const { ctl } = mount(b);
  ctl.start();
  await flush();
  ctl.act('plan:open');
  await flush();
  ctl.act('plan:terms');
  await flush();
  assert.equal(ctl.scene(work).card.fail, failWords('BROWSER'));
  // 다리에 약관 열기가 없으면 답을 못 받았다고 적는다
  delete b.api.terms;
  ctl.act('plan:terms');
  await flush();
  assert.equal(ctl.scene(work).card.fail, failWords('NETWORK'));
});

test('[1218 화면 GA6] 상태를 읽지 못한 동안에는 사는 단추를 세우지 않고 까닭을 보이며, 1분 뒤 서버에 다시 묻는다', async () => {
  const b = bridge({ snapshots: [{ ok: true, key: 'k1', plan: basic() }, { ok: false, code: 'NETWORK' }, { ok: true, key: 'k1', plan: basic(), code: 'NETWORK' }, { ok: true, key: 'k1', plan: basic(), code: 'NETWORK' }, { ok: true, key: 'k1', plan: basic() }] });
  const { ctl, tick } = mount(b);
  ctl.start();
  await flush();
  ctl.act('plan:open');
  // 펼치며 새로 묻는 동안에는 앞서 확인한 상태의 단추를 그대로 둔다(다시 읽을 때마다 단추가 깜빡이지 않게)
  assert.ok(ctl.scene(work).card.rows.find(r => r.k === 'charge').acts.length > 0);
  await flush();
  const failed = ctl.scene(work);
  assert.equal(failed.card.fail, PLAN_TEXT.readFail);
  assert.ok(failed.card.columns.every(c => !c.act) && failed.card.rows.every(r => r.acts.length === 0));
  // 늦게 온 누름은 받기만 하고 묻지 않는다
  assert.equal(ctl.act('plan:buy:100'), true);
  assert.deepEqual([ctl.scene(work).card.ask, ctl.scene(work).card.fail], [null, PLAN_TEXT.readFail]);
  // 1분 뒤 서버에 새로 묻는다. 본체가 서버에 묻지 못해 앞서 받은 상태를 준 것(code가 붙음)도 읽지 못한 것이다
  tick(59000);
  ctl.scene(work);
  assert.deepEqual(b.calls.snapshot, [false, true]);
  tick(1000);
  ctl.scene(work);
  await flush();
  assert.deepEqual(b.calls.snapshot, [false, true, true]);
  assert.equal(ctl.scene(work).card.fail, PLAN_TEXT.readFail);
  // 읽지 못한 동안 본체가 바뀌었다고 알려도 들고 있는 것을 읽는다(알림과 새로 묻기가 서로 불러 끝없이 돌지 않게)
  b.changed();
  await flush();
  assert.deepEqual(b.calls.snapshot, [false, true, true, false]);
  assert.equal(ctl.scene(work).card.fail, PLAN_TEXT.readFail);
  tick(60000);
  ctl.scene(work);
  await flush();
  const back = ctl.scene(work);
  assert.deepEqual(b.calls.snapshot, [false, true, true, false, true]);
  assert.equal(back.card.fail, '');
  assert.ok(back.card.rows.find(r => r.k === 'charge').acts.length > 0);
  // 본체가 바뀌었다고 알려 읽을 때는 들고 있는 것을 읽는다(알림과 읽기가 서로 불러 끝없이 돌지 않게)
  b.changed();
  await flush();
  assert.equal(b.calls.snapshot.at(-1), false);
});

test('[1218 화면 GA2] 묻는 사이 카드나 예약 표식이 바뀌면 묻는 글이 같아도 묻기를 거두고 다시 확인받는다', async () => {
  const other = { ...basic().card, tag: 'a'.repeat(16) };
  const cases = [
    ['plan:forget', state({ card: basic().card, forget: true }), state({ card: other, forget: true })],
    ['plan:up', basic(), basic({ nextTag: 'a'.repeat(16) })],
    ['plan:buy:100', basic(), basic({ card: other })],
  ];
  for (const [arg, before, after] of cases) {
    const b = bridge({ snapshots: [{ ok: true, key: 'k1', plan: before }, { ok: true, key: 'k1', plan: before }, { ok: true, key: 'k1', plan: after }] });
    const { ctl } = mount(b);
    ctl.start();
    await flush();
    ctl.act('plan:open');
    await flush();
    ctl.act(arg);
    const text = ctl.scene(work).card.ask?.text;
    assert.ok(text, arg);
    assert.equal(askOf(arg, after, now), text, arg + ': 묻는 글은 같다');
    b.changed();
    await flush();
    const seen = ctl.scene(work);
    assert.deepEqual([seen.card.ask, seen.card.fail], [null, failWords('CHANGED')], arg);
    ctl.act('plan:confirm');
    await flush();
    assert.equal(b.calls.act.length, 0, arg);
  }
});

test('[1218 화면 GA4] 보내는 동안 새 상태가 와도 확인할 때 본 글을 그대로 보인다', async () => {
  let release;
  const dearer = basic({ quote: { ...basic().quote, up: { won: 109000, seats: 3 } } });
  const b = bridge({ snapshots: [{ ok: true, key: 'k1', plan: basic() }, { ok: true, key: 'k1', plan: basic() }, { ok: true, key: 'k1', plan: dearer }],
    acts: [() => new Promise(r => { release = () => r({ ok: true, plan: basic() }); })] });
  const { ctl } = mount(b);
  ctl.start();
  await flush();
  ctl.act('plan:open');
  await flush();
  ctl.act('plan:up');
  const asked = ctl.scene(work).card.ask.text;
  assert.match(asked, /99,000원/);
  ctl.act('plan:confirm');
  await flush();
  b.changed();
  await flush();
  const during = ctl.scene(work).card.ask;
  assert.deepEqual([during.text, during.busy], [asked, true]);
  release();
  await flush();
  assert.equal(ctl.scene(work).card.ask, null);
  assert.equal(b.calls.act[0].won, 99000);
});
