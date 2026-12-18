// 「내 가게」 요금제 구역의 펼친 카드 그리기(renderer/solio-plan-view.mjs). 2단계 설계 10장. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planCardNode } from '../renderer/solio-plan-view.mjs';
import { planSection } from '../renderer/solio-plan-model.mjs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';

const now = Date.parse('2026-12-17T10:00:00+09:00');
const PLANS = [{ id: 'basic', won: 19900, credits: 100, seats: null }, { id: 'ultra', won: 99000, credits: 600, seats: 3 }];
const PACKS = [100, 300, 1000, 3000].map(n => ({ n, won: n * 100 }));
const TAG = 'e'.repeat(16), MONTH = 'so-' + 'd'.repeat(32) + '-1-1', WAS = 'f'.repeat(16);
const work = { open: true, plan: 'basic', top: 2, level: 1, use: { pct: 17 } };
const basic = (changes = {}) => ({
  sell: true, bought: true, plan: 'basic', from: 'paid', readerUntil: '', test: true, won: 19900, until: '2027-01-17', pay: MONTH, nextTag: WAS, overdue: '', next: null, late: null,
  busy: null, closing: false, notice: null, card: { name: '신한카드', last4: '1234', tag: TAG }, forget: true, refunding: 0, checking: 0,
  credits: { left: 130, held: 0, frozen: 0, soon: { n: 100, until: '2027-01-17' }, soonBought: null, bought: [] },
  quote: { up: { won: 99000, seats: 3 }, down: null, quit: { pay: MONTH, back: 12300, check: false, held: false } },
  plans: PLANS, packs: PACKS, terms: 'plan-v1', termsUrl: 'https://synk.im/shift/solio/plan/terms/', ...changes,
});

/* 「내 가게」 화면의 단추 짓기와 같은 꼴(solio-shop-view.mjs의 button) */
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
  const draw = card => { const node = planCardNode(doc, card, '요금제와 크레딧', button); doc.body.replaceChildren(node); return node; };
  return { doc, draw };
}
const cardOf = (plan, ui = {}) => planSection(plan, work, { open: true, ...ui }, now).card;
const args = node => [...node.querySelectorAll('[data-sh]')].map(b => b.dataset.sh);

test('세 요금제는 나란히 한 목록으로 서고, 지금 것은 aria-current로, 할 수 있는 일은 단추 하나로만 선다', () => {
  const { draw } = setup();
  const node = draw(cardOf(basic()));
  const cols = [...node.querySelectorAll('.sh-plan-col')];
  assert.deepEqual(cols.map(c => c.dataset.plan), ['free', 'basic', 'ultra']);
  assert.equal(node.querySelector('.sh-plan-cols').getAttribute('aria-label'), '요금제와 크레딧: 세 요금제');
  assert.deepEqual(cols.map(c => c.getAttribute('aria-current')), [null, 'true', null]);
  assert.deepEqual(cols.map(c => c.querySelector('.sh-plan-name').textContent), ['무료', '기본', '울트라']);
  assert.deepEqual(cols.map(c => c.querySelector('.sh-plan-price').textContent), ['0원', '월 19,900원', '월 99,000원']);
  assert.deepEqual(cols.map(c => [...c.querySelectorAll('button')].map(b => b.dataset.sh)), [['plan:stop'], [], ['plan:up']]);
  // 단추 이름은 어느 요금제의 일인지 말한다
  // [1218 화면 GB3 카본 B1] 단추 글에 이름이 이미 들어 있으면 이름을 거듭 붙이지 않는다
  assert.equal(cols[2].querySelector('button').getAttribute('aria-label'), '다음 결제일부터 울트라로');
  assert.equal(cols[0].querySelector('button').getAttribute('aria-label'), '무료 다음 결제일에 끊기');
  assert.equal(cols[1].querySelector('.sh-plan-mark').textContent, '지금 요금제');
});

test('작은 줄은 이름과 글, 그 줄의 단추들로 서고, 약관은 카드 맨 아래에 선다', () => {
  const { draw } = setup();
  const node = draw(cardOf(basic()));
  const rows = [...node.querySelectorAll('.sh-plan-rows > div')];
  assert.deepEqual(rows.map(r => r.dataset.row), ['card', 'next', 'charge', 'quit']);
  const card = rows[0];
  assert.equal(card.querySelector('dt').textContent, '카드');
  assert.equal(card.querySelector('.sh-plan-text').textContent, '신한카드 1234');
  assert.deepEqual([...card.querySelectorAll('button')].map(b => [b.dataset.sh, b.getAttribute('aria-label')]), [['plan:card', '카드 바꾸기'], ['plan:forget', '카드 지우기']]);
  assert.deepEqual([...rows[2].querySelectorAll('button')].map(b => b.dataset.sh), ['plan:buy:100', 'plan:buy:300', 'plan:buy:1000', 'plan:buy:3000']);
  assert.equal(args(node).at(-1), 'plan:terms');
  assert.equal(node.lastChild.textContent, '약관 보기');
  // 약관 주소가 없으면 약관 단추도 없다
  assert.ok(!args(draw(cardOf(basic({ termsUrl: '' })))).includes('plan:terms'));
});

test('확인을 묻는 동안에는 그 글과 「확인」, 「취소」만 서고, 초점은 묻는 글로 간다', () => {
  const { draw } = setup();
  const node = draw(cardOf(basic(), { ask: 'plan:buy:300' }));
  assert.deepEqual(args(node), ['plan:confirm', 'plan:cancel']);
  assert.equal(node.querySelector('.sh-plan-cols'), null);
  const q = node.querySelector('.sh-plan-q');
  assert.equal(q.textContent, '신한카드 1234로 30,000원을 결제합니다.');
  assert.equal(q.dataset.shFocus, '1');
  assert.equal(q.tabIndex, -1);
  assert.equal(node.querySelector('.sh-plan-ask').getAttribute('aria-labelledby'), q.id);
  assert.equal(node.querySelector('[data-sh="plan:confirm"]').className, 'sh-act go');
  assert.equal(node.querySelector('[data-sh="plan:cancel"]').className, 'sh-act');
  // 보내는 동안에는 단추가 쉬고 묶음이 바쁘다고 알린다
  const busy = draw(cardOf(basic(), { ask: 'plan:buy:300', busy: true }));
  assert.equal(busy.querySelector('.sh-plan-ask').getAttribute('aria-busy'), 'true');
  assert.deepEqual([...busy.querySelectorAll('button')].map(b => b.disabled), [true, true]);
  assert.equal(busy.querySelector('[data-sh-focus]').className, 'sh-plan-q');
});

test('실패 글은 경고로 서고 초점을 받으며, 취소한 뒤에는 확인을 불렀던 단추로 초점이 돌아갈 자리를 단다', () => {
  const { draw } = setup();
  const failed = draw(cardOf(basic(), { fail: '카드사가 결제를 받지 않았습니다.' }));
  const f = failed.querySelector('.sh-said.fail');
  assert.equal(f.getAttribute('role'), 'alert');
  assert.equal(f.dataset.shFocus, '1');
  assert.equal(failed.querySelectorAll('[data-sh-focus]').length, 1);
  // 취소한 뒤: 실패 글이 없으면 확인을 불렀던 단추에 단다
  const card = { ...cardOf(basic()), back: 'plan:buy:300' };
  const back = draw(card);
  const marked = [...back.querySelectorAll('[data-sh-focus]')];
  assert.deepEqual(marked.map(b => b.dataset.sh), ['plan:buy:300']);
  // 그 단추가 이제 없으면 아무 데도 달지 않는다
  assert.equal(draw({ ...cardOf(basic()), back: 'plan:join:ultra' }).querySelectorAll('[data-sh-focus]').length, 0);
});

test('카드의 글에는 가운뎃점과 줄표가 없다', () => {
  const { draw } = setup();
  for (const card of [cardOf(basic()), cardOf(basic(), { ask: 'plan:quit' }), cardOf(basic({ late: { until: '2026-12-20', again: '2026-12-18', won: 19900 } }))]) {
    assert.doesNotMatch(draw(card).textContent, /[·—]/);
  }
});

test('[1218 화면 GA7] 로그인이 끊겨 상태를 거둔 카드에는 세 칸 없이 알림만 서고, 초점은 그 알림이 받는다', () => {
  const { draw } = setup();
  const node = draw(planSection(null, null, { fail: '다시 로그인해 주세요.' }, now).card);
  assert.equal(node.querySelector('.sh-plan-cols'), null);
  assert.deepEqual(args(node), []);
  const alert = [...node.querySelectorAll('p')].find(p => p.getAttribute('role') === 'alert');
  assert.deepEqual([alert?.textContent, alert?.dataset.shFocus], ['다시 로그인해 주세요.', '1']);
});

test('[1218 화면 카본 A4] 묻지 않고 보내는 일(예약 취소)이 도는 동안에는 단추가 그 자리에서 쉬는 것으로 보인다', () => {
  const { draw } = setup();
  const kept = basic({ next: { do: 'stop', at: '2027-01-17', won: 0 } });
  const node = draw(cardOf(kept, { busy: true }));
  assert.equal(node.getAttribute('aria-busy'), 'true');
  const btns = [...node.querySelectorAll('[data-sh]')];
  assert.ok(btns.length > 0 && btns.every(b => b.getAttribute('aria-disabled') === 'true'));
  assert.ok(btns.every(b => !b.disabled), '초점을 잃지 않게 disabled는 쓰지 않는다');
  assert.equal(draw(cardOf(kept)).getAttribute('aria-busy'), null);
});
