import test from 'node:test';
import assert from 'node:assert/strict';
import { planSection, planTodayRows, planInput, askOf, failWords, dayWords, daysUntil, wonWords, allPlanStrings, PLAN_TEXT } from '../renderer/solio-plan-model.mjs';

const now = Date.parse('2026-12-17T10:00:00+09:00');
const PLANS = [{ id: 'basic', won: 19900, credits: 100, seats: null }, { id: 'ultra', won: 99000, credits: 600, seats: 3 }];
const PACKS = [100, 300, 1000, 3000].map(n => ({ n, won: n * 100 }));
const work = { open: true, plan: 'free', top: 1, level: 1, use: { pct: 17 } };
const TAG = 'e'.repeat(16), MONTH = 'so-' + 'd'.repeat(32) + '-1-1', WAS = 'f'.repeat(16);

function state(changes = {}) {
  return {
    sell: true, bought: false, plan: 'free', from: 'none', readerUntil: '', test: true, won: 0, until: '', pay: '', overdue: '', next: null, late: null,
    busy: null, closing: false, notice: null, card: null, forget: false, refunding: 0, checking: 0,
    credits: { left: 0, held: 0, frozen: 0, soon: null, soonBought: null, bought: [] },
    quote: { up: null, down: null, quit: null }, plans: PLANS, packs: PACKS, terms: 'plan-v1', termsUrl: 'https://synk.im/shift/solio/plan/terms/',
    ...changes,
  };
}
const basic = (changes = {}) => state({ bought: true, plan: 'basic', from: 'paid', won: 19900, until: '2027-01-17', pay: MONTH, nextTag: WAS, card: { name: '신한카드', last4: '1234', tag: TAG },
  credits: { left: 130, held: 0, frozen: 0, soon: { n: 100, until: '2027-01-17' }, soonBought: null, bought: [] },
  quote: { up: { won: 99000, seats: 3 }, down: null, quit: { pay: MONTH, back: 12300, check: false, held: false } }, ...changes });
const late = (changes = {}) => basic({ late: { until: '2026-12-20', again: '2026-12-18', won: 19900 }, quote: { up: null, down: null, quit: { pay: MONTH, back: 0, check: false, held: false } }, ...changes });
const rowText = (section, k) => section.rows.find(r => r.k === k)?.text;
const column = (section, id) => section.card.columns.find(c => c.id === id);
const smallRow = (section, k) => section.card.rows.find(r => r.k === k);

test('판매가 닫혀 있고 산 적이 없으면 봇이 쓴 양만 보이고, 그것도 없으면 구역을 세우지 않는다', () => {
  const closed = state({ sell: false });
  assert.equal(planSection(closed, null, {}, now), null);
  assert.equal(planSection(closed, { open: false }, {}, now), null);
  assert.equal(planSection(null, null, {}, now), null);
  const section = planSection(closed, work, {}, now);
  assert.deepEqual(section.rows, [{ k: 'plan', label: '요금제', text: '무료' }, { k: 'use', label: '봇이 쓴 양', text: '이대로면 이번 달 포함된 양의 17%' }]);
  assert.equal(section.act, null);
  assert.equal(section.card, null);
  // 판매가 닫혀 있어도 독자 특전을 쓰는 중이면 요금제 줄이 선다. 펼칠 것은 없다
  const reading = planSection(state({ sell: false, plan: 'basic', from: 'reader', readerUntil: '2027-01-10' }), null, {}, now);
  assert.deepEqual(reading.rows, [{ k: 'plan', label: '요금제', text: '독자 특전으로 기본을 쓰고 있습니다. 1월 10일까지입니다.' }]);
  assert.equal(reading.act, null);
  // 서버 상태를 아직 못 받았어도 봇이 쓴 양은 보인다
  assert.equal(rowText(planSection(null, work, {}, now), 'use'), '이대로면 이번 달 포함된 양의 17%');
  // 포함된 양을 넘을 셈이면 넘는다고만 말한다
  assert.equal(rowText(planSection(closed, { ...work, use: { pct: 134 } }, {}, now), 'use'), PLAN_TEXT.useOver);
});

test('무료 사장님은 요금제 보기를 누르면 그 자리에서 세 요금제가 펼쳐지고, 지금 것 말고는 시작 단추 하나씩만 있다', () => {
  const plan = state();
  const folded = planSection(plan, work, {}, now);
  assert.equal(rowText(folded, 'plan'), '무료');
  assert.deepEqual(folded.act, { label: '요금제 보기', arg: 'plan:open', name: '요금제와 크레딧 요금제 보기' });
  assert.equal(folded.card, null);
  assert.equal(folded.note, '시험 결제입니다. 실제 돈은 나가지 않습니다.');
  const open = planSection(plan, work, { open: true }, now);
  assert.equal(open.act.arg, 'plan:fold');
  assert.deepEqual(open.card.columns.map(c => [c.id, c.price, c.when, c.give, c.mark, c.act?.label || '']), [
    ['free', '0원', '매주 월요일 아침에 일합니다', '딸린 크레딧 없음', '지금 요금제', ''],
    ['basic', '월 19,900원', '매일 밤에 일합니다', '매달 크레딧 100개', '', '기본으로 시작'],
    ['ultra', '월 99,000원', '매일 아침, 낮, 밤에 일합니다', '매달 크레딧 600개', '', '울트라로 시작'],
  ]);
  assert.equal(column(open, 'ultra').seats, '남은 자리 3');
  // 카드가 없으면 충전 줄만 작은 줄로 있다
  assert.deepEqual(open.card.rows.map(r => r.k), ['charge']);
  assert.deepEqual(smallRow(open, 'charge').acts.map(a => a.label), ['100개 10,000원', '300개 30,000원', '1,000개 100,000원', '3,000개 300,000원']);
  // 울트라 자리가 다 찼으면 단추 대신 다 찼다고 적는다
  const full = planSection(state({ plans: [PLANS[0], { ...PLANS[1], seats: 0 }] }), work, { open: true }, now);
  assert.deepEqual([column(full, 'ultra').mark, column(full, 'ultra').act], ['자리가 다 찼습니다', null]);
});

test('기본을 쓰는 사장님은 다음 결제일과 남은 크레딧을 보고, 울트라는 다음 결제일부터로만 바꾼다', () => {
  const plan = basic();
  const section = planSection(plan, { ...work, plan: 'basic', top: 2, level: 2, use: { pct: 34 } }, { open: true }, now);
  assert.equal(rowText(section, 'plan'), '기본, 다음 결제는 1월 17일');
  assert.equal(rowText(section, 'use'), '이대로면 이번 달 포함된 양의 34%');
  assert.equal(rowText(section, 'credits'), '130개 남았습니다. 가장 먼저 없어지는 날은 1월 17일입니다.');
  assert.deepEqual(section.card.columns.map(c => [c.mark, c.act?.arg || '']), [['', 'plan:stop'], ['지금 요금제', ''], ['', 'plan:up']]);
  assert.equal(column(section, 'ultra').act.label, '다음 결제일부터 울트라로');
  assert.deepEqual(section.card.rows.map(r => r.k), ['card', 'next', 'charge', 'quit']);
  assert.equal(smallRow(section, 'card').text, '신한카드 1234');
  assert.deepEqual(smallRow(section, 'card').acts.map(a => a.arg), ['plan:card']);
  assert.equal(smallRow(section, 'next').text, '1월 17일, 19,900원');
  assert.deepEqual(smallRow(section, 'quit').acts, [{ label: '지금 끊고 돌려받기', arg: 'plan:quit' }]);
  // 울트라는 내리기만, 지금 쓰는 크레딧이 잡혀 있으면 끊기는 끝난 뒤에
  const ultra = planSection(basic({ plan: 'ultra', won: 99000, quote: { up: null, down: { won: 19900 }, quit: { pay: MONTH, back: 0, check: false, held: true } } }), work, { open: true }, now);
  assert.deepEqual(ultra.card.columns.map(c => [c.mark, c.act?.label || '']), [['', '다음 결제일에 끊기'], ['', '다음 결제일부터 기본으로'], ['지금 요금제', '']]);
  assert.deepEqual([smallRow(ultra, 'quit').text, smallRow(ultra, 'quit').acts], [PLAN_TEXT.quitHeld, []]);
});

test('예약은 구역과 카드에 함께 보이고 작은 줄에서 취소한다. 자리가 없어 지운 예약은 구역에 한 줄로만 알린다', () => {
  const up = planSection(basic({ next: { do: 'up', at: '2027-01-17', won: 99000 } }), work, { open: true }, now);
  assert.equal(rowText(up, 'plan'), '기본, 1월 17일부터 울트라로 바뀝니다');
  assert.equal(column(up, 'ultra').mark, '예약했습니다');
  assert.equal(column(up, 'ultra').act, null);
  assert.deepEqual(smallRow(up, 'reserve'), { k: 'reserve', label: '예약', text: '1월 17일부터 울트라, 월 99,000원', acts: [{ label: '예약 취소', arg: 'plan:keep' }] });
  assert.equal(smallRow(up, 'next'), undefined);
  const stop = planSection(basic({ next: { do: 'stop', at: '2027-01-17', won: 0 } }), work, { open: true }, now);
  assert.equal(rowText(stop, 'plan'), '기본, 1월 17일에 끝납니다');
  assert.equal(column(stop, 'free').mark, '예약했습니다');
  assert.equal(smallRow(stop, 'reserve').text, '1월 17일에 끊습니다');
  const down = planSection(basic({ plan: 'ultra', next: { do: 'down', at: '2027-01-17', won: 19900 } }), work, {}, now);
  assert.equal(rowText(down, 'plan'), '울트라, 1월 17일부터 기본으로 바뀝니다');
  const seat = planSection(basic({ notice: { kind: 'seat', at: '2026-12-17' } }), work, {}, now);
  assert.equal(seat.say, '울트라 자리가 다 차서 예약을 지우고 기본으로 결제했습니다.');
  assert.equal(seat.note, '시험 결제입니다. 실제 돈은 나가지 않습니다.');
});

test('결제가 밀리면 며칠까지 쓰는지와 다시 결제하는 날을 말하고, 카드 바꾸기와 끊기만 둔다', () => {
  const section = planSection(late(), work, { open: true }, now);
  assert.equal(section.say, '카드 결제가 되지 않았습니다. 12월 20일까지는 지금처럼 쓰실 수 있고, 카드를 바꾸면 바로 이어집니다. 12월 18일 오전에 한 번 더 결제해 봅니다.');
  assert.ok(section.card.columns.every(c => !c.act));
  assert.deepEqual(section.card.rows.map(r => r.k), ['card', 'late', 'quit']);
  assert.equal(section.card.rows.find(r => r.k === 'late').label, '충전');
  // 서버는 밀린 동안 지난 기간의 끝날을 주므로 그 날을 다음 결제로 적지 않고 요금제 이름만 둔다
  assert.equal(rowText(section, 'plan'), '기본');
  assert.equal(rowText(planSection(late({ until: '2026-12-15', next: { do: 'stop', at: '2026-12-15', won: 0 } }), work, {}, now), 'plan'), '기본');
  assert.equal(smallRow(section, 'quit').acts[0].label, '지금 끊기');
  // 내리기를 예약한 달이 밀렸으면 지금 요금제가 아니라 다시 거둘 값을 말한다
  const down = late({ plan: 'ultra', won: 99000, next: { do: 'down', at: '2026-12-17', won: 19900 } });
  assert.equal(askOf('plan:card', down, now), '브라우저에 카드 등록 창이 열립니다. 새 카드를 등록하면 밀린 19,900원이 바로 결제됩니다.');
  // 봇이 쓰고 있는 크레딧이 있으면 밀린 때에도 끝난 뒤에 끊는다
  const held = late({ quote: { up: null, down: null, quit: { pay: MONTH, back: 0, check: false, held: true } } });
  assert.deepEqual([smallRow(planSection(held, work, { open: true }, now), 'quit').acts, askOf('plan:quit', held, now)], [[], null]);
  // 앞의 결제를 확인하는 동안에는 단추를 두지 않는다
  const busy = planSection(basic({ busy: { why: 'month' } }), work, { open: true }, now);
  assert.equal(busy.say, PLAN_TEXT.busy);
  assert.ok(busy.card.columns.every(c => !c.act));
  assert.ok(busy.card.rows.every(r => !r.acts.length));
});

test('돌려받는 돈과 확인하는 크레딧은 금액과 함께 보이고, 충전한 묶음은 결제마다 남은 만큼 돌려받는다', () => {
  const pay = 'sc-' + 'a'.repeat(32) + '-1';
  const plan = state({ bought: true, card: { name: '신한카드', last4: '1234', tag: TAG }, forget: true, refunding: 12000, checking: 3000,
    credits: { left: 120, held: 0, frozen: 40, soon: { n: 120, until: '2027-12-01' }, soonBought: null,
      bought: [{ pay, n: 300, left: 120, held: 0, frozen: false, until: '2027-12-01', back: 12000, refund: '' }] } });
  const section = planSection(plan, null, { open: true }, now);
  // 머리 옆 작은 글은 시험 결제 안내 하나이고, 돈과 크레딧의 형편은 줄로 선다
  assert.equal(section.note, '시험 결제입니다. 실제 돈은 나가지 않습니다.');
  assert.deepEqual(section.rows.filter(r => ['frozen', 'back'].includes(r.k)), [
    { k: 'frozen', label: '확인 중인 크레딧', text: '40개, 확인이 끝날 때까지 쓰지 않습니다.', dim: true },
    { k: 'back', label: '돌려드리는 돈', text: '12,000원은 돌려드리는 중이고, 3,000원은 확인한 뒤 돌려드립니다.' }]);
  assert.equal(planSection({ ...plan, checking: 0 }, null, {}, now).rows.find(r => r.k === 'back').text, '12,000원, 돌려드리는 중입니다.');
  assert.equal(planSection({ ...plan, refunding: 0 }, null, {}, now).rows.find(r => r.k === 'back').text, '3,000원, 확인한 뒤 돌려드립니다.');
  assert.equal(planSection({ ...plan, refunding: 0, checking: 0, test: false }, null, {}, now).note, '');
  assert.deepEqual(smallRow(section, 'card').acts.map(a => a.arg), ['plan:card', 'plan:forget']);
  assert.deepEqual(smallRow(section, 'refund:' + pay), { k: 'refund:' + pay, label: '충전 돌려받기', text: '120개, 2027년 12월 1일까지', acts: [{ label: '12,000원 돌려받기', arg: 'plan:refund:' + pay }] });
  assert.equal(askOf('plan:refund:' + pay, plan, now), '충전한 크레딧 120개가 없어지고 12,000원을 돌려드립니다.');
  assert.deepEqual(planInput('plan:refund:' + pay, plan), { version: 1, op: 'refund', pay, won: 12000 });
  const large = structuredClone(plan);
  Object.assign(large.credits.bought[0], { n: 3000, left: 3000, back: 300000 });
  const refund = 'refund:' + pay;
  assert.equal(smallRow(planSection(large, null, { open: true }, now), refund).text, '3,000개, 2027년 12월 1일까지');
  assert.equal(askOf('plan:' + refund, large, now), '충전한 크레딧 3,000개가 없어지고 300,000원을 돌려드립니다.');
  assert.deepEqual(planInput('plan:' + refund, large), { version: 1, op: 'refund', pay, won: 300000 });
});

test('누른 단추는 서버가 보여 준 금액과 약관 판을 그대로 실어 보낸다', () => {
  const free = state(), paid = basic();
  assert.deepEqual(planInput('plan:join:basic', free), { version: 1, op: 'ticket', for: 'join', plan: 'basic', won: 19900, terms: 'plan-v1' });
  assert.deepEqual(planInput('plan:join:ultra', free), { version: 1, op: 'ticket', for: 'join', plan: 'ultra', won: 99000, terms: 'plan-v1' });
  assert.equal(planInput('plan:join:free', free), null);
  // 카드가 없으면 충전은 카드 등록 쪽으로, 있으면 화면이 보인 카드의 표시를 실어 바로 거둔다
  assert.deepEqual(planInput('plan:buy:300', free), { version: 1, op: 'ticket', for: 'credits', pack: 300, won: 30000, terms: 'plan-v1' });
  assert.deepEqual(planInput('plan:buy:300', paid), { version: 1, op: 'buy', pack: 300, won: 30000, terms: 'plan-v1', card: TAG });
  assert.equal(planInput('plan:buy:999', paid), null);
  assert.deepEqual(planInput('plan:up', paid), { version: 1, op: 'up', won: 99000, terms: 'plan-v1', pay: MONTH, was: WAS });
  assert.equal(planInput('plan:down', paid), null);
  assert.deepEqual(planInput('plan:quit', paid), { version: 1, op: 'quit', pay: MONTH, back: 12300 });
  assert.deepEqual(planInput('plan:quit', late()), { version: 1, op: 'quit', pay: MONTH, back: 0 });
  // 서버가 이번 달 결제를 읽지 못해 끊을 값을 주지 않았으면 끊기 단추를 두지 않는다
  const unread = basic({ quote: { up: null, down: null, quit: null } });
  assert.equal(planInput('plan:quit', unread), null);
  assert.equal(smallRow(planSection(unread, work, { open: true }, now), 'quit'), undefined);
  // 예약은 본 기간의 결제 번호를, 되돌리기는 본 예약을, 카드 지우기는 본 카드를 함께 보낸다
  assert.deepEqual(planInput('plan:stop', paid), { version: 1, op: 'stop', pay: MONTH, was: WAS });
  assert.deepEqual(planInput('plan:keep', basic({ next: { do: 'up', at: '2027-01-17', won: 99000 } })), { version: 1, op: 'keep', pay: MONTH, do: 'up', was: WAS });
  // 카드 지우기는 지우기 단추가 서는 상태(결제 중이 아닌 계정)에서만 보낸다
  assert.deepEqual(planInput('plan:forget', state({ card: paid.card, forget: true })), { version: 1, op: 'forget', card: TAG });
  assert.equal(planInput('plan:forget', paid), null);
  assert.deepEqual(planInput('plan:card', paid), { version: 1, op: 'ticket', for: 'card' });
  // 되돌릴 예약이나 이번 기간, 지울 카드가 없으면 보낼 것이 없다
  for (const [arg, plan] of [['plan:keep', paid], ['plan:stop', free], ['plan:up', basic({ pay: '' })], ['plan:stop', basic({ nextTag: '' })], ['plan:forget', free]]) assert.equal(planInput(arg, plan), null, arg);
  assert.equal(planInput('plan:nope', paid), null);
  assert.equal(planInput('plan:up', null), null);
  // 확인 글
  assert.equal(askOf('plan:join:basic', free, now), '기본 월 19,900원으로 시작합니다. 브라우저에 카드 등록 창이 열리고, 등록하면 첫 달이 결제됩니다.');
  assert.equal(askOf('plan:buy:100', paid, now), '신한카드 1234로 10,000원을 결제합니다.');
  assert.equal(askOf('plan:buy:100', free, now), '브라우저에 카드 등록 창이 열리고, 등록하면 10,000원이 결제됩니다.');
  assert.equal(askOf('plan:quit', paid, now), '지금 끊으면 12,300원을 돌려드립니다. 남은 딸린 크레딧은 없어집니다.');
  assert.equal(askOf('plan:quit', basic({ quote: { up: null, down: null, quit: { pay: MONTH, back: 9000, check: true, held: false } } }), now), '지금 끊으면 확인한 뒤 9,000원을 돌려드립니다. 남은 딸린 크레딧은 없어집니다.');
  const spent = basic({ quote: { up: null, down: null, quit: { pay: MONTH, back: 0, check: false, held: false } } });
  assert.equal(askOf('plan:quit', spent, now), '지금 끊습니다. 돌려드릴 금액은 없고, 남은 딸린 크레딧은 없어집니다.');
  assert.equal(smallRow(planSection(spent, work, { open: true }, now), 'quit').acts[0].label, '지금 끊기');
  assert.equal(askOf('plan:quit', late(), now), '지금 끊습니다. 밀린 요금은 결제하지 않습니다.');
  assert.equal(askOf('plan:up', paid, now), '1월 17일부터 울트라 월 99,000원으로 바뀝니다. 그때 자리가 남아 있어야 바뀝니다.');
  assert.equal(askOf('plan:stop', paid, now), '1월 17일에 끊습니다. 그때까지는 지금처럼 쓰실 수 있습니다.');
  assert.equal(askOf('plan:keep', paid, now), null);
  // 펼친 카드는 확인을 기다리는 동작의 글과 확인, 취소만 더한다
  const asking = planSection(paid, work, { open: true, ask: 'plan:quit', busy: true }, now);
  assert.deepEqual(asking.card.ask, { text: askOf('plan:quit', paid, now), arg: 'plan:quit', busy: true,
    acts: [{ label: '확인', arg: 'plan:confirm', go: true }, { label: '취소', arg: 'plan:cancel', go: false }] });
  assert.equal(planSection(paid, work, { open: true, ask: 'plan:keep' }, now).card.ask, null);
});

test('결제일이 지났는데 아직 결제하지 못했으면 언제까지 지금처럼 쓰는지 알리고, 올리기와 내리기 단추는 서버가 거둔다', () => {
  const due = basic({ overdue: '2027-01-19', quote: { up: null, down: null, quit: { pay: MONTH, back: 0, check: false, held: false } } });
  const section = planSection(due, work, { open: true }, now);
  assert.equal(section.say, '이번 달 결제를 아직 하지 못했습니다. 1월 19일까지는 지금처럼 쓰실 수 있고, 그때까지 결제되지 않으면 무료로 바뀝니다.');
  assert.equal(rowText(section, 'plan'), '기본');
  assert.deepEqual(section.card.rows.map(r => r.k), ['card', 'charge', 'quit']);
  assert.equal(planInput('plan:up', due), null);
  assert.equal(planSection(basic(), work, {}, now).say, '');
});

test('독자 특전은 결제한 요금제가 아니라 기본 칸에 특전이라고 적고 시작 단추를 그대로 둔다', () => {
  const plan = state({ plan: 'basic', from: 'reader', readerUntil: '2026-12-20' });
  const section = planSection(plan, work, { open: true }, now);
  assert.equal(rowText(section, 'plan'), '독자 특전으로 기본을 쓰고 있습니다. 12월 20일까지입니다.');
  assert.deepEqual(section.card.columns.map(c => [c.mark, c.act?.arg || '']), [['', ''], ['독자 특전으로 쓰는 중', 'plan:join:basic'], ['', 'plan:join:ultra']]);
});

test('오늘 목록의 돈 줄은 결제 실패, 사흘 안에 끝나는 독자 특전, 2주 안에 없어지는 충전 크레딧 셋뿐이다', () => {
  assert.deepEqual(planTodayRows(state(), now), []);
  assert.deepEqual(planTodayRows(null, now), []);
  const rows = planTodayRows(late(), now);
  assert.deepEqual(rows.map(r => [r.key, r.title, r.line]), [['plan-late', '카드 결제가 되지 않았습니다', '12월 20일까지는 지금처럼 쓰실 수 있습니다. 카드를 바꾸면 바로 이어집니다.']]);
  assert.deepEqual(rows[0].act, { label: '내 가게에서 보기', arg: 'room:shop:plan' });
  const reader = d => planTodayRows(state({ plan: 'basic', from: 'reader', readerUntil: d }), now).map(r => r.title);
  assert.deepEqual(reader('2026-12-20'), ['독자 특전이 사흘 뒤 끝납니다']);
  assert.deepEqual(reader('2026-12-19'), ['독자 특전이 모레 끝납니다']);
  assert.deepEqual(reader('2026-12-18'), ['독자 특전이 내일 끝납니다']);
  assert.deepEqual(reader('2026-12-21'), []);
  // 판매가 닫혀 있으면 요금제를 고르라고 하지 않는다
  assert.deepEqual(planTodayRows(state({ sell: false, plan: 'basic', from: 'reader', readerUntil: '2026-12-19' }), now).map(r => [r.title, r.line]),
    [['독자 특전이 모레 끝납니다', '그 뒤에는 무료로 이어집니다.']]);
  assert.equal(planTodayRows(state({ plan: 'basic', from: 'reader', readerUntil: '2026-12-19' }), now)[0].line, '그 뒤에는 무료로 이어지고, 이어서 쓰시려면 요금제를 고르시면 됩니다.');
  // 묶음은 오늘 목록의 이름을 쓴다
  assert.deepEqual([...planTodayRows(late(), now), ...planTodayRows(state({ plan: 'basic', from: 'reader', readerUntil: '2026-12-19' }), now)].map(r => r.band), ['now', 'week']);
  const soon = (n, until) => planTodayRows(state({ bought: true, credits: { left: n, held: 0, frozen: 0, soon: null, soonBought: { n, until }, bought: [] } }), now).map(r => r.title);
  assert.deepEqual(soon(120, '2026-12-31'), ['충전한 크레딧 120개가 2주 뒤 없어집니다']);
  assert.deepEqual(soon(1200, '2026-12-24'), ['충전한 크레딧 1,200개가 7일 뒤 없어집니다']);
  assert.deepEqual(soon(120, '2027-01-01'), []);
  assert.deepEqual(soon(0, '2026-12-24'), []);
});

test('누른 일이 안 되면 까닭을 글로 말하고, 돈이 나가지 않은 것이 분명할 때만 그렇게 적는다', () => {
  for (const code of ['DECLINED', 'LATER', 'CLOSED', 'FULL', 'ROOM']) assert.match(failWords(code), /돈은 나가지 않았습니다/, code);
  for (const code of ['NETWORK', 'CHANGED', 'CHECKING', 'HELD', 'BUSY', 'NONE']) assert.doesNotMatch(failWords(code), /나가지 않았습니다/, code);
  // 결제를 확인하는 중이면 구역의 글이 이미 말하고 있다. [1218 화면 GA5] 상태가 아직 그렇게 말하지 않으면 실패 글 자리가 말한다
  assert.deepEqual([failWords('WAITING', basic({ busy: { why: 'credits' } })), failWords('BUSY', basic({ busy: { why: 'credits' } })), failWords('')], ['', '', '']);
  assert.equal(failWords('WAITING'), PLAN_TEXT.busy);
  assert.equal(failWords('WAITING', basic()), PLAN_TEXT.busy);
  assert.equal(failWords('NEW_CODE'), failWords('NONE'));
  assert.equal(planSection(basic(), work, { open: true, fail: failWords('DECLINED') }, now).card.fail, failWords('DECLINED'));
});

test('날짜와 금액 글, 화면 글에 가운뎃점과 줄표가 없다', () => {
  assert.equal(dayWords('2027-01-17', now), '1월 17일');
  assert.equal(dayWords('2027-08-01', now), '2027년 8월 1일');
  assert.equal(dayWords('2026-03-01', now), '2026년 3월 1일');
  assert.equal(dayWords('2026-12-31', now), '12월 31일');
  assert.equal(dayWords('nope', now), '');
  assert.equal(daysUntil('2026-12-20', now), 3);
  assert.equal(daysUntil('', now), null);
  assert.equal(wonWords(1234567), '1,234,567원');
  for (const text of allPlanStrings()) assert.doesNotMatch(text, /[·—]/, text);
});

test('[1218 화면 GA3 GA8 GA9 GA10 카본 A2] 확인 글과 보낼 값은 지금 화면에 그 단추가 설 때만 만든다', () => {
  // 밀린 동안에는 충전과 카드 지우기를 묻지도 보내지도 않는다(카드 바꾸기와 끊기는 된다)
  const owed = late({ forget: true });
  for (const arg of ['plan:buy:100', 'plan:forget', 'plan:up', 'plan:stop']) {
    assert.equal(askOf(arg, owed, now), null, arg);
    assert.equal(planInput(arg, owed), null, arg);
  }
  assert.deepEqual(smallRow(planSection(owed, work, { open: true }, now), 'card').acts.map(a => a.arg), ['plan:card']);
  assert.ok(planInput('plan:card', owed) && planInput('plan:quit', owed));
  // 앞 결제를 확인하는 중에는 아무것도 묻지 않는다
  const busy = basic({ busy: { why: 'credits' } });
  for (const arg of ['plan:buy:100', 'plan:up', 'plan:quit', 'plan:card', 'plan:stop']) assert.equal(planInput(arg, busy), null, arg);
  // 결제일이 지났는데 아직 결제하지 못한 동안에는 다음 결제일에 하는 예약(끊기, 바꾸기)과 예약 되돌리기를 받지 않는다. 지금 끊기는 된다
  const overdue = basic({ until: '2026-12-16', overdue: '2026-12-19' });
  assert.ok(planSection(overdue, work, { open: true }, now).card.columns.every(c => !c.act));
  for (const arg of ['plan:stop', 'plan:up', 'plan:down']) assert.equal(planInput(arg, overdue), null, arg);
  assert.ok(planInput('plan:quit', overdue));
  const kept = basic({ overdue: '2026-12-19', next: { do: 'stop', at: '2026-12-16', won: 0 } });
  assert.deepEqual(smallRow(planSection(kept, work, { open: true }, now), 'reserve').acts, []);
  assert.equal(planInput('plan:keep', kept), null);
  // 판매가 닫히면 이미 쓰는 분도 울트라 예약과 충전은 새로 하지 못한다. 카드, 끊기, 다음 결제일에 끊기는 그대로다
  const shut = basic({ sell: false });
  assert.ok(!column(planSection(shut, work, { open: true }, now), 'ultra').act);
  for (const arg of ['plan:up', 'plan:buy:100']) assert.equal(planInput(arg, shut), null, arg);
  assert.ok(planInput('plan:quit', shut) && planInput('plan:card', shut) && planInput('plan:stop', shut));
});

test('[1218 화면 GA11 GA15 카본 A5 A6] 크레딧 줄, 돌려받기와 결제 확인 글', () => {
  // 가장 먼저 없어지는 날을 모르면 남은 수만 적는다
  const unknown = basic({ credits: { ...basic().credits, soon: null, soonBought: { n: 120, until: '2027-12-01' } } });
  assert.equal(rowText(planSection(unknown, work, {}, now), 'credits'), '130개 남았습니다.');
  // 결제 확인 글의 조사는 끝 글자의 소리를 따른다(0 영, 3 삼, 6 육, 「국민」은 「으로」)
  const card = (name, last4) => basic({ card: { name, last4, tag: TAG } });
  assert.deepEqual([['신한카드', '1230'], ['신한카드', '1233'], ['신한카드', '1236'], ['신한카드', '1231'], ['신한카드', '1238'], ['신한카드', '1234'], ['국민', ''], ['우리카드', ''], ['하나 비자', '']]
    .map(([n, l]) => askOf('plan:buy:100', card(n, l), now)), [
    '신한카드 1230으로 10,000원을 결제합니다.', '신한카드 1233으로 10,000원을 결제합니다.', '신한카드 1236으로 10,000원을 결제합니다.',
    '신한카드 1231로 10,000원을 결제합니다.', '신한카드 1238로 10,000원을 결제합니다.', '신한카드 1234로 10,000원을 결제합니다.',
    '국민으로 10,000원을 결제합니다.', '우리카드로 10,000원을 결제합니다.', '하나 비자로 10,000원을 결제합니다.']);
});

test('[1218 화면 GA14] 남은 날은 PC 시간대와 상관없이 한국 날짜로 센다', () => {
  const tz = process.env.TZ;
  try {
    for (const zone of ['America/Los_Angeles', 'Asia/Seoul', 'UTC', 'Pacific/Kiritimati']) {
      process.env.TZ = zone;
      assert.equal(daysUntil('2026-12-20', now), 3, zone);
      assert.equal(daysUntil('2026-12-17', Date.parse('2026-12-17T23:59:00+09:00')), 0, zone);
      assert.equal(daysUntil('2026-12-18', Date.parse('2026-12-18T00:00:00+09:00')), 0, zone);
      assert.equal(dayWords('2027-01-17', now), '1월 17일', zone);
    }
  } finally {
    if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
  }
});

test('[1218 화면 GA4 GA6 GA7] 상태를 확인하지 못한 동안, 보내는 동안, 로그인이 끊긴 뒤의 구역', () => {
  // 읽는 중이나 읽지 못함: 앞서 받은 내용은 보이되 단추는 세우지 않는다
  for (const read of ['wait', 'fail']) {
    const open = planSection(basic(), work, { open: true, read }, now);
    assert.ok(open.card.columns.every(c => !c.act) && open.card.rows.every(r => r.acts.length === 0), read);
    assert.equal(open.card.fail, read === 'fail' ? PLAN_TEXT.readFail : '');
    assert.equal(open.say.includes(PLAN_TEXT.reading), read === 'wait');
    const folded = planSection(basic(), work, { read }, now);
    assert.ok(folded.say.endsWith(read === 'wait' ? PLAN_TEXT.reading : PLAN_TEXT.readFail), read);
  }
  // 한 번도 읽지 못했으면 봇이 쓴 양이 없어도 구역을 세워 읽지 못했다고 말한다
  const lost = planSection(null, null, { read: 'fail' }, now);
  assert.deepEqual([lost.rows, lost.say, lost.card], [[], PLAN_TEXT.readFail, null]);
  // 상태가 없고 봇의 요금제도 모르면 「무료」라고 적지 않는다
  assert.equal(planSection(null, { ...work, plan: undefined }, {}, now).rows.some(r => r.k === 'plan'), false);
  // 로그인이 끊겨 상태를 거둔 뒤: 단추 없는 카드에 로그인 안내만 선다
  const out = planSection(null, null, { fail: failWords('LOGIN') }, now);
  assert.deepEqual(out.card, { columns: [], rows: [], terms: { label: PLAN_TEXT.terms, url: '' }, ask: null, fail: failWords('LOGIN') });
  // 보내는 중에는 확인할 때 본 글을 그대로 둔다
  assert.equal(planSection(basic(), work, { open: true, ask: 'plan:up', askText: '앞서 본 글', busy: true }, now).card.ask.text, '앞서 본 글');
  // 묻지 않고 보내는 일이 도는 동안에는 카드가 쉬는 중이라고 표시한다
  assert.deepEqual([planSection(basic(), work, { open: true, busy: true }, now).card.busy, planSection(basic(), work, { open: true }, now).card.busy], [true, false]);
});

test('[1218 화면 Fable F1] 결제사가 카드 이름과 끝 네 자리를 주지 않은 카드도 카드 줄과 바꾸기가 서고, 충전은 그 카드로 결제한다고 묻는다', () => {
  const blank = { name: '', last4: '', tag: TAG };
  const plan = basic({ card: blank, forget: true });
  const row = smallRow(planSection(plan, work, { open: true }, now), 'card');
  assert.deepEqual([row?.text, row?.acts.map(a => a.arg)], ['등록한 카드', ['plan:card', 'plan:forget']]);
  assert.equal(askOf('plan:buy:100', plan, now), '등록한 카드로 10,000원을 결제합니다.');
  assert.deepEqual(planInput('plan:buy:100', plan), { version: 1, op: 'buy', pack: 100, won: 10000, terms: 'plan-v1', card: TAG });
  // 결제가 밀린 때도 카드 바꾸기가 서서 「카드를 바꾸면 바로 이어집니다」를 따를 수 있다
  assert.deepEqual(smallRow(planSection(late({ card: blank }), work, { open: true }, now), 'card')?.acts.map(a => a.arg), ['plan:card']);
});
