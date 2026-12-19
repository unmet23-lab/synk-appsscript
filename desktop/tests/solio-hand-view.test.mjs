// 「내 가게」 맡기기 구역의 그리기(요금제 카드 그리기 renderer/solio-plan-view.mjs와 내 가게 판 solio-shop-view.mjs). 3단계 설계 10장. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planCardNode } from '../renderer/solio-plan-view.mjs';
import { planSection } from '../renderer/solio-plan-model.mjs';
import { handSection, briefFrom } from '../renderer/solio-hand-model.mjs';
import { buildShop, createShopView } from '../renderer/solio-shop-view.mjs';
import { emptyCanon } from '../renderer/solio-design-model.mjs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';

const now = Date.parse('2026-12-19T10:00:00+09:00');
const ID1 = 'a'.repeat(32);
const KINDS = [{ kind: 's15', n: 2900, days: 10, fixes: 2, gets: '15초 세로 영상 한 편' }, { kind: 'photo', n: 1000, days: 3, fixes: 2, gets: '제품을 든 사진 5장' }];
const hand = (changes = {}) => ({ open: true, today: '2026-12-19', bought: 3000, asksLeft: 5, ever: !!changes.orders?.length, kinds: KINDS, orders: [], ...changes });
const quoted = { id: ID1, kind: 's15', state: 'quoted', rev: 2, brief: null, asked: '2026-12-18', quote: { n: 2900, days: 10, gets: '15초 세로 영상 한 편', fixes: 2, say: '', until: '2026-12-25', round: 1 },
  offer: { n: 2900, d: 0, due: '2026-12-29' }, hold: null, made: null, trouble: null, fixesLeft: 2, end: null };
const canon = emptyCanon();
Object.assign(canon.identity, { brandName: '달빛 베이커리', oneLiner: '동네 빵집' });
const BRIEF = briefFrom({ state: 'ready', doc: canon });
/* 조종기(solio-hand-ctl.mjs)가 화면에 건네는 꼴: 장면에 돌아갈 단추(back)를 붙인 것 */
const handScene = (h = hand(), ui = {}, back = '') => { const s = handSection(h, BRIEF, { read: 'ok', ...ui }, now); if (s?.card) s.card.back = back; return s; };
const PLAN_WORK = { open: true, plan: 'basic', top: 2, level: 1, use: { pct: 17 } };
const planScene = ui => planSection({
  sell: true, bought: true, plan: 'basic', from: 'paid', readerUntil: '', test: true, won: 19900, until: '2027-01-17', pay: 'so-' + 'd'.repeat(32) + '-1-1', nextTag: 'f'.repeat(16),
  overdue: '', next: null, late: null, busy: null, closing: false, notice: null, card: { name: '신한카드', last4: '1234', tag: 'e'.repeat(16) }, forget: true, refunding: 0, checking: 0,
  credits: { left: 130, held: 0, frozen: 0, soon: null, soonBought: null, bought: [] }, quote: { up: { won: 99000, seats: 3 }, down: null, quit: null },
  plans: [{ id: 'basic', won: 19900, credits: 100, seats: null }, { id: 'ultra', won: 99000, credits: 600, seats: 3 }],
  packs: [100, 300, 1000, 3000].map(n => ({ n, won: n * 100 })), terms: 'plan-v1', termsUrl: 'https://synk.im/shift/solio/plan/terms/',
}, PLAN_WORK, { open: true, ...ui }, now);
const SHOP_CANON = { state: 'ready', snap: { ok: true, canon, expectedVersion: 3 } };

function setup() {
  const win = createMiniWindow(), doc = win.document;
  const button = (cls, label, arg, name) => {
    const b = doc.createElement('button');
    b.className = cls;
    if (label) b.textContent = label;
    b.type = 'button';
    b.dataset.sh = arg;
    if (name) b.setAttribute('aria-label', name);
    return b;
  };
  return { doc, button };
}
const mount = () => {
  const win = createMiniWindow(), doc = win.document, host = doc.createElement('div'), sent = [];
  doc.body.append(host);
  return { doc, host, sent, view: createShopView(host, a => sent.push(a), doc, { reduced: () => true }) };
};

test('맡기기 카드는 요금제 카드와 같은 줄 꼴로 서고, 단추 이름은 어느 일의 단추인지 말하며, 빈 칸은 흐리게 선다', () => {
  const { doc, button } = setup();
  const node = planCardNode(doc, handScene(hand(), { open: true }).card, '맡기기', button, 'hand');
  const rows = [...node.querySelectorAll('.sh-plan-rows > div')];
  assert.deepEqual(rows.map(r => r.dataset.row), ['s15', 'photo', 'brief', 'brief:name', 'brief:line', 'brief:field', 'brief:goods', 'brief:guests', 'brief:where', 'brief:mood', 'brief:avoid']);
  assert.deepEqual(rows.slice(0, 4).map(r => r.querySelector('dt').textContent), ['15초 광고', '제품 사진', '요청서', '가게 이름']);
  const names = [...node.querySelectorAll('[data-sh]')].map(b => [b.dataset.sh, b.getAttribute('aria-label'), b.className]);
  assert.deepEqual(names.slice(0, 3), [['hand:ask:s15', '15초 광고 견적 받기', 'sh-act'], ['hand:ask:photo', '제품 사진 견적 받기', 'sh-act'], ['hand:field:identity.brandName', '가게 이름 고치기', 'sh-lnk']]);
  assert.ok(names.filter(n => n[0].startsWith('hand:field:')).every(n => n[2] === 'sh-lnk'), '칸 고치기는 글 같은 작은 단추로 선다');
  assert.equal(rows.find(r => r.dataset.row === 'brief:mood').className, 'dim');
  assert.equal(rows.find(r => r.dataset.row === 'brief:name').className, '');
  assert.equal(node.querySelector('.sh-plan-terms'), null, '맡기기 카드에는 약관 단추가 없다');
  // 피할 것에 느낌과 색이 둘 다 적혀 있으면 고치기가 칸마다 하나씩 서고, 이름도 서로 다르게 읽힌다
  const both = briefFrom({ state: 'ready', doc: { ...canon, taste: { ...canon.taste, avoidStyle: '과한 할인 느낌', avoidColors: '빨간색' } } });
  const pair = planCardNode(doc, handSection(hand(), both, { open: true, read: 'ok' }, now).card, '맡기기', button, 'hand').querySelector('[data-row="brief:avoid"]');
  assert.deepEqual([...pair.querySelectorAll('[data-sh]')].map(b => [b.textContent, b.dataset.sh, b.getAttribute('aria-label')]),
    [['느낌 고치기', 'hand:field:taste.avoidStyle', '피할 것 느낌 고치기'], ['색 고치기', 'hand:field:taste.avoidColors', '피할 것 색 고치기']]);
  // 펼치며 서버에 새로 묻는 동안에는 단추가 그 자리에서 쉰다(없어졌다가 다시 서며 글이 밀리지 않는다)
  const checking = planCardNode(doc, handScene(hand({ orders: [quoted] }), { open: true, check: true }).card, '맡기기', button, 'hand');
  assert.equal(checking.getAttribute('aria-busy'), 'true');
  assert.ok([...checking.querySelectorAll('[data-sh]')].length > 0 && [...checking.querySelectorAll('[data-sh]')].every(b => b.getAttribute('aria-disabled') === 'true'));
});

test('묻는 동안에는 묻는 글과 그 단추만 서고, 묻는 글의 id는 구역마다 달라 요금제와 함께 물어도 겹치지 않는다', () => {
  const { doc, button } = setup();
  const ask = planCardNode(doc, handScene(hand({ orders: [quoted] }), { open: true, ask: 'hand:take:' + ID1, askText: '충전한 크레딧 2,900개를 맡아 둡니다.' }).card, '맡기기', button, 'hand');
  const plan = planCardNode(doc, planScene({ ask: 'plan:up' }).card, '요금제와 크레딧', button);
  doc.body.replaceChildren(plan, ask);
  assert.equal(ask.querySelector('.sh-plan-q').id, 'orb-shop-hand-ask');
  assert.equal(plan.querySelector('.sh-plan-q').id, 'orb-shop-plan-ask');
  assert.equal(ask.querySelector('.sh-plan-ask').getAttribute('aria-labelledby'), 'orb-shop-hand-ask');
  assert.equal(ask.querySelector('.sh-plan-rows'), null);
  assert.deepEqual([...ask.querySelectorAll('[data-sh]')].map(b => [b.dataset.sh, b.getAttribute('aria-label'), b.className]),
    [['hand:confirm', '맡기기 확인', 'sh-act go'], ['hand:cancel', '맡기기 취소', 'sh-act']]);
  const busy = planCardNode(doc, handScene(hand({ orders: [quoted] }), { open: true, ask: 'hand:take:' + ID1, askText: '묻는 글', busy: true }).card, '맡기기', button, 'hand');
  assert.ok([...busy.querySelectorAll('[data-sh]')].every(b => b.disabled === true));
  // 실패하면 그 글이 알림으로 서고 초점을 받는다
  const failed = planCardNode(doc, handScene(hand({ orders: [quoted] }), { open: true, fail: '그사이 내용이 바뀌었습니다. 바뀐 내용을 확인하고 다시 눌러 주세요.' }).card, '맡기기', button, 'hand');
  assert.equal(failed.querySelector('.sh-said.fail').getAttribute('role'), 'alert');
  assert.equal(failed.querySelector('.sh-said.fail').dataset.shFocus, '1');
});

test('내 가게 판에서 맡기기 구역은 요금제 구역 바로 다음에 서고, 바로가기에도 그 순서로 들며, 단추는 이 화면의 누름 길로 열쇠를 보낸다', () => {
  const s = buildShop({ canon: SHOP_CANON, now, plan: planScene({ open: false }), hand: handScene(hand(), { open: true }), reveal: { key: 'hand', seq: 1 } });
  const keys = s.secs.map(x => x.key);
  assert.equal(keys.indexOf('hand'), keys.indexOf('plan') + 1, keys.join());
  assert.deepEqual(s.nav.find(g => g.title === '솔리오가 쓰는 것').items.map(i => i.key).slice(0, 2), ['plan', 'hand']);
  assert.deepEqual(s.reveal, { key: 'hand', seq: 1 });
  assert.equal(buildShop({ canon: SHOP_CANON, now, hand: { ...handScene(), key: 'plan' } }).secs.some(x => x.title === '맡기기'), false, '다른 열쇠의 장면은 받지 않는다');
  const { host, sent, view } = mount();
  view.render(s);
  const own = [...host.querySelectorAll('[data-sec]')].find(x => x.dataset.sec === 'hand');
  assert.ok(own?.querySelector('.sh-plan'), '카드는 맡기기 구역 안');
  assert.equal(own.querySelector('h2').id, 'orb-shop-hand');
  [...own.querySelectorAll('[data-sh]')].find(b => b.dataset.sh === 'hand:ask:s15').click();
  [...own.querySelectorAll('[data-sh]')].find(b => b.dataset.sh === 'hand:field:identity.oneLiner').click();
  assert.deepEqual(sent, ['hand:ask:s15', 'hand:field:identity.oneLiner']);
  // 고치러 간 방에서 돌아오면 그 칸의 고치기에, 카드가 접혀 그 단추가 없으면 맡기기 구역의 제목에 초점이 간다
  assert.equal(view.target('hand:field:identity.oneLiner')?.dataset.sh, 'hand:field:identity.oneLiner');
  view.render(buildShop({ canon: SHOP_CANON, now, hand: handScene() }));
  const h = view.target('hand:field:identity.oneLiner');
  assert.equal(h?.id, 'orb-shop-hand');
  assert.equal(h.tabIndex, -1);
});

test('맡기기의 초점: 묻으면 묻는 글로, 취소하면 불렀던 단추로 돌아간다', () => {
  const { doc, host, view } = mount();
  const shop = (ui, back) => buildShop({ canon: SHOP_CANON, now, hand: handScene(hand({ orders: [quoted] }), { open: true, ...ui }, back) });
  const btn = arg => [...host.querySelectorAll('[data-sh]')].find(b => b.dataset.sh === arg);
  view.render(shop({}, ''));
  btn('hand:take:' + ID1).focus();
  view.render(shop({ ask: 'hand:take:' + ID1, askText: '충전한 크레딧 2,900개를 맡아 둡니다.' }, 'hand:take:' + ID1));
  assert.equal(doc.activeElement?.id, 'orb-shop-hand-ask');
  view.render(shop({}, 'hand:take:' + ID1));
  assert.equal(doc.activeElement?.dataset?.sh, 'hand:take:' + ID1);
});
