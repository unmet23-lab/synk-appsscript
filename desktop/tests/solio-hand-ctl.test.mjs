// 「내 가게」 맡기기 구역의 누름과 상태(renderer/solio-hand-ctl.mjs). 3단계 설계 10장. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandCtl, failCode, handTodayItems } from '../renderer/solio-hand-ctl.mjs';
import { validateItem } from '../renderer/solio-today-list.mjs';
import { HAND_TEXT, briefFrom, handFail, handTodayRows } from '../renderer/solio-hand-model.mjs';

const now = Date.parse('2026-12-19T10:00:00+09:00');
const ID1 = 'a'.repeat(32), ID3 = 'c'.repeat(32);
const KINDS = [{ kind: 's15', n: 2900, days: 10, fixes: 2, gets: '15초 세로 영상 한 편' }, { kind: 'photo', n: 1000, days: 3, fixes: 2, gets: '제품을 든 사진 5장' }];
const QUOTE = { n: 2900, days: 10, gets: '15초 세로 영상 한 편', fixes: 2, say: '', until: '2026-12-25', round: 1 };
const HOLD = { n: 2900, d: 0, due: '2026-12-29', reclaim: '2027-01-02' };
const order = (changes = {}) => ({ id: ID1, kind: 's15', state: 'quoted', rev: 2, brief: null, asked: '2026-12-18', quote: QUOTE, offer: { n: 2900, d: 0, due: '2026-12-29' },
  hold: null, made: null, trouble: null, fixesLeft: 2, end: null, ...changes });
const made = (changes = {}) => order({ state: 'made', rev: 4, offer: null, hold: HOLD, made: { link: 'https://drive.google.com/file/d/x/view', say: '', at: '2026-12-19', auto: '2026-12-26', round: 1 }, ...changes });
const hand = (changes = {}) => ({ open: true, today: '2026-12-19', bought: 3000, asksLeft: 5, ever: !!changes.orders?.length, kinds: KINDS, orders: [], ...changes });
const DOC = { identity: { brandName: '달빛 베이커리', oneLiner: '동네 빵집', industry: '제과점' }, essence: { products: ['식빵'] },
  audience: { targetCustomers: '근처 직장인', channels: '인스타그램' }, taste: { brandMood: '따뜻하게', avoidStyle: '과한 할인 느낌' } };
const BRIEF = briefFrom({ state: 'ready', doc: DOC }).brief;
const flush = () => new Promise(r => setTimeout(r, 0));

/* 다리(solioHand)를 흉내 낸다. 답은 차례로 꺼내고, 함수면 불러서 쓴다 */
function bridge({ snapshots = [], acts = [], opens = [] } = {}) {
  const calls = { snapshot: [], act: [], open: [] }, listeners = [];
  const api = {
    snapshot: async fresh => { calls.snapshot.push(fresh); const r = snapshots.length ? snapshots.shift() : { ok: true, key: 'k-hand-1', hand: hand() }; return typeof r === 'function' ? r() : r; },
    act: async input => { calls.act.push(input); const r = acts.length ? acts.shift() : { ok: true, hand: hand() }; return typeof r === 'function' ? r(input) : r; },
    open: async input => { calls.open.push(input); const r = opens.length ? opens.shift() : { ok: true }; return typeof r === 'function' ? r(input) : r; },
    onChanged: cb => { listeners.push(cb); return () => { const i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); }; },
  };
  return { api, calls, listeners, changed: () => listeners.forEach(cb => cb()) };
}
function mount(b, { account = 'acct-a', canon = { state: 'ready', doc: DOC } } = {}) {
  let acct = account, draws = 0, spends = 0, clock = now, cv = canon;
  const ctl = createHandCtl({ api: b.api, account: () => acct, canon: () => cv, render: () => { draws++; }, spent: () => { spends++; }, now: () => clock });
  return { ctl, draws: () => draws, spends: () => spends, switchTo: a => { acct = a; }, tick: ms => { clock += ms; }, canon: c => { cv = c; } };
}
/* 시작해서 펼친 조종기 */
async function opened(b, more) {
  const m = mount(b, more);
  m.ctl.start();
  await flush();
  assert.equal(m.ctl.act('hand:open'), true);
  await flush();
  return m;
}
const rowOf = (s, k) => s.card.rows.find(r => r.k === k);
const snap = h => ({ ok: true, key: 'k-hand-1', hand: h });

test('펼치면 서버에 새로 묻고, 견적 받기는 먼저 묻는 글만 보이며 「확인」을 눌러야 요청서를 보낸다', async () => {
  const asked = hand({ asksLeft: 4, orders: [order({ state: 'asked', quote: null, offer: null })] });
  const b = bridge({ acts: [{ ok: true, hand: asked }] });
  const m = mount(b);
  m.ctl.start();
  await flush();
  assert.deepEqual(b.calls.snapshot, [false], '처음에는 본체가 들고 있는 상태를 읽는다');
  assert.equal(m.ctl.scene().act.arg, 'hand:open');
  assert.equal(m.ctl.scene().card, null);
  assert.equal(m.ctl.act('hand:open'), true);
  await flush();
  assert.deepEqual(b.calls.snapshot, [false, true], '펼칠 때는 서버에 새로 묻는다');
  assert.deepEqual(rowOf(m.ctl.scene(), 's15').acts.map(a => a.arg), ['hand:ask:s15']);
  assert.equal(m.ctl.act('hand:ask:s15'), true);
  assert.equal(b.calls.act.length, 0);
  const asking = m.ctl.scene().card.ask;
  assert.equal(asking.text, '내 가게 정보로 쓴 요청서를 SYNK에 보내고 PULSE 모델이 나오는 15초 광고 견적을 받습니다. 크레딧은 맡길 때만 씁니다.');
  assert.deepEqual(asking.acts.map(a => a.arg), ['hand:confirm', 'hand:cancel']);
  assert.equal(m.ctl.act('hand:confirm'), true);
  assert.equal(m.ctl.scene().card.ask.busy, true, '보내는 동안에는 묻는 글이 그대로 서고 단추는 쉰다');
  assert.equal(m.ctl.act('hand:fold'), true);
  assert.equal(m.ctl.scene().act.arg, 'hand:fold', '보내는 동안에는 접지 않는다');
  await flush();
  assert.deepEqual(b.calls.act, [{ op: 'ask', kind: 's15', brief: BRIEF, key: 'k-hand-1' }]);
  const done = m.ctl.scene();
  assert.equal(done.card.ask, null);
  assert.equal(rowOf(done, 's15').text, HAND_TEXT.asked);
  assert.deepEqual(rowOf(done, 's15').acts.map(a => a.arg), ['hand:withdraw:' + ID1]);
});

test('맡기기는 서버가 보여 준 잡을 수와 받을 날을 그대로 보내고, 서버가 그사이 바뀌었다고 하면 다시 보내지 않고 새 값으로 다시 묻는다', async () => {
  const moved = hand({ orders: [order({ rev: 3, offer: { n: 2610, d: 290, due: '2026-12-30' } })] });
  const b = bridge({ snapshots: [snap(hand({ orders: [order()] })), snap(hand({ orders: [order()] }))], acts: [{ ok: false, code: 'CHANGED', hand: moved }] });
  const m = await opened(b);
  assert.equal(m.ctl.act('hand:take:' + ID1), true);
  assert.ok(m.ctl.scene().card.ask.text.startsWith('충전한 크레딧 2,900개를 맡아 둡니다.'));
  assert.equal(m.ctl.act('hand:confirm'), true);
  await flush();
  assert.deepEqual(b.calls.act, [{ op: 'take', id: ID1, rev: 2, n: 2900, due: '2026-12-29', key: 'k-hand-1' }]);
  const again = m.ctl.scene().card;
  assert.ok(again.ask.text.startsWith('견적 2,900크레딧에서 울트라 할인 290크레딧을 빼고, 충전한 크레딧 2,610개를 맡아 둡니다.'), again.ask.text);
  assert.ok(again.ask.text.includes('12월 30일까지'));
  assert.equal(again.fail, handFail('CHANGED'));
  assert.equal(b.calls.act.length, 1, '바뀐 값은 사람이 다시 확인하기 전에는 보내지 않는다');
  assert.equal(m.ctl.act('hand:confirm'), true);
  await flush();
  assert.deepEqual(b.calls.act[1], { op: 'take', id: ID1, rev: 3, n: 2610, due: '2026-12-30', key: 'k-hand-1' });
});

test('묻는 사이 새 상태가 오면 묻는 글과 보낼 값을 다시 짓고, 그 일을 더 할 수 없으면 묻기를 거둔다', async () => {
  const b = bridge({ snapshots: [snap(hand({ orders: [order()] })), snap(hand({ orders: [order()] })),
    snap(hand({ orders: [order({ rev: 3, offer: { n: 2900, d: 0, due: '2026-12-31' } })] })),
    snap(hand({ orders: [order({ rev: 4, state: 'stopped', quote: QUOTE, offer: null, end: { how: 'force', used: 0, back: 0, gone: 0, frozen: 0, say: '', at: '2026-12-19' } })] }))] });
  const m = await opened(b);
  m.ctl.act('hand:take:' + ID1);
  b.changed();
  await flush();
  const card = m.ctl.scene().card;
  assert.ok(card.ask.text.includes('12월 31일까지'), card.ask.text);
  assert.equal(card.fail, handFail('CHANGED'));
  assert.equal(b.calls.act.length, 0);
  b.changed();
  await flush();
  assert.equal(m.ctl.scene().card.ask, null, '닫힌 일은 묻지 않는다');
  assert.equal(m.ctl.scene().card.fail, handFail('CHANGED'));
  assert.equal(m.ctl.act('hand:confirm'), true);
  await flush();
  assert.equal(b.calls.act.length, 0);
});

test('의뢰 거두기와 견적 거절은 크레딧이 움직이지 않아 묻지 않고 바로 보내며, 「취소」는 보내지 않고 묻기만 거둔다', async () => {
  const b = bridge({ snapshots: [snap(hand({ orders: [order()] })), snap(hand({ orders: [order()] }))] });
  const m = await opened(b);
  m.ctl.act('hand:take:' + ID1);
  assert.equal(m.ctl.act('hand:cancel'), true);
  assert.equal(m.ctl.scene().card.ask, null);
  assert.equal(m.ctl.scene().card.back, 'hand:take:' + ID1, '초점은 묻기를 부른 단추로 돌아간다');
  assert.equal(m.ctl.act('hand:refuse:' + ID1), true);
  await flush();
  assert.deepEqual(b.calls.act, [{ op: 'refuse', id: ID1, rev: 2, key: 'k-hand-1' }]);
});

test('문제 알리기는 무엇이 문제인지 고른 뒤에만 보내고, 모자란 크레딧(SHORT)은 그 수를 그 자리에 적는다', async () => {
  const b = bridge({ snapshots: [snap(hand({ orders: [made()] })), snap(hand({ orders: [made()] }))] });
  const m = await opened(b);
  m.ctl.act('hand:trouble:' + ID1);
  assert.deepEqual(m.ctl.scene().card.ask.acts.map(a => a.arg), ['hand:pick:diff', 'hand:pick:open', 'hand:pick:fix', 'hand:cancel']);
  m.ctl.act('hand:confirm');
  m.ctl.act('hand:pick:zzz');
  await flush();
  assert.equal(b.calls.act.length, 0);
  m.ctl.act('hand:pick:open');
  await flush();
  assert.deepEqual(b.calls.act, [{ op: 'trouble', id: ID1, rev: 4, why: 'open', key: 'k-hand-1' }]);
  const s = bridge({ snapshots: [snap(hand({ orders: [order()] })), snap(hand({ orders: [order()] }))], acts: [{ ok: false, code: 'SHORT', short: 400, hand: hand({ bought: 2500, orders: [order()] }) }] });
  const n = await opened(s);
  n.ctl.act('hand:take:' + ID1);
  n.ctl.act('hand:confirm');
  await flush();
  assert.equal(n.ctl.scene().card.fail, '충전한 크레딧이 400개 모자랍니다. 충전한 뒤 다시 맡겨 주세요.');
  assert.deepEqual(rowOf(n.ctl.scene(), 's15').acts.map(a => a.arg), ['hand:charge', 'hand:refuse:' + ID1], '모자라면 충전하기로 바뀐다');
});

test('결과물 열기는 주문 번호만 다리에 넘기고, 열지 못하면 그 자리에 까닭을 적으며, 고치기와 충전은 화면 조종기가 받는다', async () => {
  const b = bridge({ snapshots: [snap(hand({ orders: [made()] })), snap(hand({ orders: [made()] }))], opens: [{ ok: true }, { ok: false, code: 'LINK' }] });
  const m = await opened(b);
  m.ctl.act('hand:link:' + ID1);
  await flush();
  assert.deepEqual(b.calls.open, [{ key: 'k-hand-1', id: ID1 }]);
  assert.equal(m.ctl.scene().card.fail, '');
  m.ctl.act('hand:link:' + ID1);
  await flush();
  assert.equal(m.ctl.scene().card.fail, handFail('LINK'));
  assert.equal(m.ctl.act('hand:field:identity.brandName'), false);
  assert.equal(m.ctl.act('hand:charge'), false);
  assert.equal(m.ctl.act('plan:open'), false);
});

test('서버에 맡기기 길이 없거나 로그인이 끊기면 구역도 오늘 줄도 서지 않고, 잠깐 끊기면 앞 상태를 단추 없이 보인 뒤 1분 뒤 다시 묻는다', async () => {
  const none = bridge({ snapshots: [{ ok: false, code: 'NONE' }] });
  const a = mount(none);
  a.ctl.start();
  await flush();
  assert.equal(a.ctl.scene(), null);
  assert.deepEqual(a.ctl.todayRows(), []);
  assert.deepEqual(none.calls.snapshot, [false], '길이 없으면 열 분 동안 다시 묻지 않는다');
  const login = bridge({ snapshots: [snap(hand({ orders: [order()] })), snap(hand({ orders: [order()] }))], acts: [{ ok: false, code: 'LOGIN' }] });
  const b = await opened(login);
  b.ctl.act('hand:refuse:' + ID1);
  await flush();
  assert.deepEqual(b.ctl.scene().card, { columns: [], rows: [], terms: { label: '', url: '' }, ask: null, fail: handFail('LOGIN'), busy: false, back: 'hand:refuse:' + ID1 });
  b.ctl.act('hand:fold');
  assert.equal(b.ctl.scene(), null);
  const flaky = bridge({ snapshots: [snap(hand({ orders: [order()] })), { ok: false, code: 'NETWORK' }, snap(hand({ orders: [order()] }))] });
  const c = mount(flaky);
  c.ctl.start();
  await flush();
  c.tick(10 * 60000);
  c.ctl.act('hand:open');
  await flush();
  const shaky = c.ctl.scene();
  assert.equal(shaky.card.fail, HAND_TEXT.readFail);
  assert.ok(shaky.card.rows.every(r => (r.acts || []).every(a => a.arg.startsWith('hand:field:'))), '확인하지 못한 상태에는 단추가 없다');
  assert.equal(c.ctl.act('hand:refuse:' + ID1), true);
  await flush();
  assert.equal(flaky.calls.act.length, 0, '늦게 온 누름은 받기만 한다');
  c.tick(59000);
  c.ctl.scene();
  await flush();
  assert.equal(flaky.calls.snapshot.length, 2);
  c.tick(1000);
  c.ctl.scene();
  await flush();
  assert.deepEqual(flaky.calls.snapshot.slice(2), [true], '읽지 못했으면 1분 뒤 서버에 새로 묻는다');
  assert.equal(c.ctl.scene().card.fail, '');
});

test('끊긴 동안 1분마다 저절로 다시 읽어도 읽지 못했다는 알림을 걷었다 세우지 않는다. 펼치며 묻는 동안에는 걷는다', async () => {
  const gates = [], b = bridge({ snapshots: [snap(hand({ orders: [order()] })), { ok: false, code: 'NETWORK' },
    ...[0, 1, 2].map(() => () => new Promise(r => { gates.push(r); }))] });
  const c = await opened(b);
  const look = () => { const x = c.ctl.scene(); return [x.card.fail, x.say.endsWith(HAND_TEXT.reading)]; };
  assert.deepEqual(look(), [HAND_TEXT.readFail, false]);
  for (let i = 0; i < 2; i++) {
    c.tick(60000);
    c.ctl.scene();
    await flush();
    assert.equal(gates.length, i + 1, '다시 묻는 중');
    assert.deepEqual(look(), [HAND_TEXT.readFail, false], '답을 기다리는 동안');
    gates[i]({ ok: false, code: 'NETWORK' });
    await flush();
    assert.deepEqual(look(), [HAND_TEXT.readFail, false], '또 실패한 뒤');
  }
  // 사장님이 접었다 펼치면 새로 묻는 중이라고 말한다
  c.ctl.act('hand:fold');
  c.ctl.act('hand:open');
  await flush();
  assert.deepEqual(look(), ['', true]);
  gates[2](snap(hand({ orders: [order()] })));
  await flush();
  assert.deepEqual(look(), ['', false]);
});

test('오늘 목록의 맡기기 줄은 줄 계약을 지키고, 「내 가게에서 보기」는 맡기기 구역을 펼친다', async () => {
  const all = hand({ orders: [order(), made({ id: 'b'.repeat(32), kind: 'photo' }), order({ id: ID3, state: 'done', offer: null, end: { how: 'cancel', used: 0, back: 2900, gone: 0, frozen: 0, say: '', at: '2026-12-18' } })] });
  const items = handTodayItems(handTodayRows(all, briefFrom({ state: 'ready', doc: DOC }), now));
  assert.deepEqual(items.map(i => i.id), ['ops:hand-quote-' + ID1, 'ops:hand-made-' + 'b'.repeat(32), 'ops:hand-end-' + ID3]);
  for (const item of [...items, ...handTodayItems(handTodayRows(hand(), briefFrom({ state: 'ready', doc: DOC }), now))]) {
    assert.deepEqual(validateItem(item), [], item.id);
    assert.equal(item.src, 'ops');
    assert.deepEqual(item.detail.acts.map(a => [a.id, a.label, a.kind, a.go]), [['look', '내 가게에서 보기', 'open', true], ['later', '나중에 하기', 'skip', false]]);
    assert.deepEqual(item.detail.acts[0].run, { open: { kind: 'shop-hand' } });
  }
  assert.notEqual(items[0].fp, handTodayItems(handTodayRows(hand({ orders: [order({ quote: { ...QUOTE, round: 2 } })] }), briefFrom({ state: 'ready', doc: DOC }), now))[0].fp);
  const b = bridge({ snapshots: [snap(all), snap(all)] });
  const m = mount(b);
  m.ctl.start();
  await flush();
  assert.equal(m.ctl.todayRows().length, 3);
  assert.equal(m.ctl.openCard(), true);
  await flush();
  assert.deepEqual(b.calls.snapshot, [false, true]);
  assert.equal(m.ctl.scene().act.arg, 'hand:fold');
});

test('계정이 바뀌면 앞 계정의 상태와 묻기를 버리고, 보내는 사이 바뀐 계정에는 앞 답을 쓰지 않는다', async () => {
  let release;
  const gate = new Promise(r => { release = r; });
  const b = bridge({ snapshots: [snap(hand({ orders: [order()] })), snap(hand({ orders: [order()] })), snap(hand())], acts: [async () => { await gate; return { ok: true, hand: hand({ bought: 100 }) }; }] });
  const m = await opened(b);
  m.ctl.act('hand:take:' + ID1);
  m.ctl.act('hand:confirm');
  m.switchTo('acct-b');
  release();
  await flush();
  const s = m.ctl.scene();
  await flush();
  assert.equal(s, null, '새 계정은 아직 읽지 않았다');
  const t = m.ctl.scene();
  assert.equal(t.card, null, '새 계정에서는 접힌 채로 시작한다');
  assert.equal(m.ctl.busy, false);
  assert.ok(t.rows.every(r => !String(r.text).includes('100')));
});

test('실패 코드는 화면 글의 코드로 바꾸고, 본체를 닫으면 바뀜 구독도 풀린다', async () => {
  assert.deepEqual(['SIGN_IN_REQUIRED', 'AUTH_CHANGED', 'LOGIN', 'NOT_AVAILABLE', 'LAUNCHER_ONLY', '', 'STALE', 'VALUE', 'SHORT', 'CLOSED'].map(failCode),
    ['LOGIN', 'LOGIN', 'LOGIN', 'NETWORK', 'NETWORK', 'NETWORK', 'CHANGED', 'CHANGED', 'SHORT', 'CLOSED']);
  const b = bridge();
  const m = mount(b);
  m.ctl.start();
  await flush();
  assert.equal(b.listeners.length, 1);
  m.ctl.dispose();
  assert.equal(b.listeners.length, 0);
  assert.equal(m.ctl.act('hand:open'), false);
  // 다리가 없으면 아무것도 서지 않는다
  const bare = createHandCtl({ api: null, account: () => 'acct-a' });
  bare.start();
  assert.equal(bare.scene(), null);
  assert.deepEqual(bare.todayRows(), []);
  assert.equal(bare.act('hand:open'), false);
});

test('구역을 펼치면 서버의 답이 올 때까지 단추가 쉬고, 그사이의 누름은 앞서 받은 내용으로 보내지 않는다', async () => {
  for (const how of ['open', 'card']) {
    let answer;
    const b = bridge({ snapshots: [snap(hand({ orders: [order()] })), () => new Promise(r => { answer = r; })] });
    const m = mount(b);
    m.ctl.start();
    await flush();
    let first = null;
    if (how === 'open') m.ctl.act('hand:open'); else m.ctl.openCard();
    first = m.ctl.scene();
    assert.deepEqual([first.act.arg, first.card.busy, first.note], ['hand:fold', true, HAND_TEXT.reading], how);
    assert.deepEqual(rowOf(first, 's15').acts.map(a => a.arg), ['hand:take:' + ID1, 'hand:refuse:' + ID1], '단추는 그 자리에서 쉰다');
    for (const arg of ['hand:refuse:', 'hand:take:', 'hand:link:']) assert.equal(m.ctl.act(arg + ID1), true);
    await flush();
    assert.deepEqual([b.calls.act.length, b.calls.open.length, m.ctl.scene().card.ask], [0, 0, null], how);
    answer(snap(hand({ orders: [order({ rev: 3 })] })));
    await flush();
    const after = m.ctl.scene();
    assert.deepEqual([after.card.busy, after.note], [false, '']);
    m.ctl.act('hand:refuse:' + ID1);
    await flush();
    assert.deepEqual(b.calls.act, [{ op: 'refuse', id: ID1, rev: 3, key: 'k-hand-1' }], '새로 받은 내용으로 보낸다');
  }
});

test('펼치며 묻는 사이 바뀜 알림으로 다시 읽어도, 읽지 못해도 단추가 쉰 채로 남지 않는다', async () => {
  const gates = [];
  const b = bridge({ snapshots: [snap(hand()), () => new Promise(r => gates.push(r)), () => new Promise(r => gates.push(r))] });
  const m = mount(b);
  m.ctl.start();
  await flush();
  m.ctl.act('hand:open');
  b.changed();
  gates[0](snap(hand({ bought: 10 })));
  await flush();
  assert.equal(m.ctl.scene().card.busy, true, '늦은 앞 답으로는 풀지 않는다');
  gates[1](snap(hand({ bought: 20 })));
  await flush();
  assert.equal(m.ctl.scene().card.busy, false);
  const f = bridge({ snapshots: [snap(hand()), { ok: false, code: 'NETWORK' }] });
  const n = await opened(f);
  assert.deepEqual([n.ctl.scene().card.busy, n.ctl.scene().note, n.ctl.scene().card.fail], [false, '', HAND_TEXT.readFail]);
});

test('켜 둔 채 열 분이 지나면 서버에 새로 묻는다. 본체가 같은 상태를 조금 늦게 받아 두었어도 열 분을 더 기다리지 않는다', async () => {
  const b = bridge();
  const m = mount(b);
  m.ctl.start();
  await flush();
  m.tick(10 * 60000 - 1);
  m.ctl.scene();
  m.ctl.todayRows();
  await flush();
  assert.deepEqual(b.calls.snapshot, [false]);
  m.tick(1);
  m.ctl.todayRows();
  m.ctl.scene();
  await flush();
  assert.deepEqual(b.calls.snapshot, [false, true], '첫 읽기만 본체가 들고 있는 상태를 받는다');
});

test('실패 글은 그때 본 상태에 대한 말이라, 충전해 잔액이 바뀌거나 다시 로그인하면 걷고 내용이 그대로면 둔다', async () => {
  const poor = hand({ bought: 2500, orders: [order()] }), rich = hand({ bought: 3000, orders: [order()] });
  const b = bridge({ snapshots: [snap(hand({ orders: [order()] })), snap(hand({ orders: [order()] })), snap(poor), snap(rich)], acts: [{ ok: false, code: 'SHORT', short: 400, hand: poor }] });
  const m = await opened(b);
  m.ctl.act('hand:take:' + ID1);
  m.ctl.act('hand:confirm');
  await flush();
  assert.equal(m.ctl.scene().card.fail, handFail('SHORT', 400));
  b.changed();
  await flush();
  assert.equal(m.ctl.scene().card.fail, handFail('SHORT', 400), '같은 상태를 다시 읽었으면 그대로 둔다');
  b.changed();
  await flush();
  const done = m.ctl.scene();
  assert.equal(done.card.fail, '', '충전한 뒤에는 모자라다는 글이 남지 않는다');
  assert.deepEqual(rowOf(done, 's15').acts.map(a => a.label), ['2,900크레딧으로 맡기기', '견적 거절']);
  const login = bridge({ snapshots: [snap(hand({ orders: [order()] })), snap(hand({ orders: [order()] })), snap(hand({ orders: [order()] }))], acts: [{ ok: false, code: 'LOGIN' }] });
  const n = await opened(login);
  n.ctl.act('hand:refuse:' + ID1);
  await flush();
  assert.equal(n.ctl.scene().card.fail, handFail('LOGIN'));
  login.changed();
  await flush();
  assert.equal(n.ctl.scene().card.fail, '');
});

test('견적 받기를 묻는 사이 내 가게 정보를 고치면 지금 요청서를 한 번에 보내고, 가게 이름을 지웠으면 묻기를 거둔다', async () => {
  const b = bridge();
  const m = await opened(b);
  m.ctl.act('hand:ask:s15');
  const doc = { ...DOC, identity: { ...DOC.identity, oneLiner: '새벽마다 굽는 빵집' } };
  m.canon({ state: 'loading' });
  assert.ok(m.ctl.scene().card.ask, '정보를 다시 읽는 동안에는 묻기를 그대로 둔다');
  m.canon({ state: 'ready', doc });
  assert.deepEqual([!!m.ctl.scene().card.ask, m.ctl.scene().card.fail], [true, '']);
  m.ctl.act('hand:confirm');
  await flush();
  assert.deepEqual(b.calls.act, [{ op: 'ask', kind: 's15', brief: { ...BRIEF, line: '새벽마다 굽는 빵집' }, key: 'k-hand-1' }], '한 번 누르면 지금 요청서가 간다');
  m.canon({ state: 'ready', doc: DOC });
  m.ctl.act('hand:ask:photo');
  m.canon({ state: 'ready', doc: { ...DOC, identity: { ...DOC.identity, brandName: '' } } });
  const gone = m.ctl.scene();
  assert.deepEqual([gone.card.ask, gone.card.fail, rowOf(gone, 'brief').text], [null, '', HAND_TEXT.noName]);
  m.ctl.act('hand:confirm');
  await flush();
  assert.equal(b.calls.act.length, 1);
});

test('맡기거나 거두어 지갑이 움직이면 요금제 구역에 알리고, 첫 읽기나 지갑이 그대로인 바뀜에는 알리지 않는다', async () => {
  const held = order({ state: 'held', rev: 3, offer: null, hold: HOLD });
  const b = bridge({ snapshots: [snap(hand({ orders: [order()] })), snap(hand({ orders: [order()] })), snap(hand({ bought: 100, orders: [{ ...held, rev: 4, state: 'made', made: made().made }] })), snap(hand({ bought: 3000, orders: [order({ state: 'stopped', offer: null, hold: HOLD, end: { how: 'cancel', used: 0, back: 2900, gone: 0, frozen: 0, say: '', at: '2026-12-19' } })] }))],
    acts: [{ ok: true, hand: hand({ bought: 100, orders: [held] }) }] });
  const m = await opened(b);
  assert.equal(m.spends(), 0);
  m.ctl.act('hand:take:' + ID1);
  m.ctl.act('hand:confirm');
  await flush();
  assert.equal(m.spends(), 1, '맡겨 크레딧이 잡혔다');
  b.changed();
  await flush();
  assert.equal(m.spends(), 1, '결과물이 온 것은 지갑이 그대로다');
  b.changed();
  await flush();
  assert.equal(m.spends(), 2, 'SYNK가 취소해 크레딧이 돌아왔다');
  const bad = createHandCtl({ api: bridge({ snapshots: [snap(hand()), snap(hand({ bought: 1 }))] }).api, account: () => 'acct-a', spent: () => { throw new Error('요금제 조종기가 없다'); }, now: () => now });
  await bad.read();
  await bad.read();
  assert.ok(bad.scene(), '알리지 못해도 맡기기 구역은 그대로 선다');
});
