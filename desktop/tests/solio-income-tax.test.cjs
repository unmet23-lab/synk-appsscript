'use strict';
// 솔리오 종합소득세의 셈(src/solio-income-tax.cjs). 답은 모두 조문의 표를 보고 손으로 센 값이다. 이 파일의 숫자를 고치려면 조문부터 다시 확인한다
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../src/solio-income-tax.cjs');

const tax = (profit, more = {}) => X.incomeTax({profit, ...more}), pick = (r, ...keys) => keys.map(k => r[k]);

test('세율: 구간이 바뀌는 자리마다 앞 구간까지의 세금과 이어진다(제55조 제1항)', () => {
  const cases = [[0, 0], [10000000, 600000], [14000000, 840000], [14000001, 840000], [30000000, 3240000], [50000000, 6240000], [88000000, 15360000], [100000000, 19560000], [150000000, 37060000], [300000000, 94060000], [500000000, 174060000], [1000000000, 384060000], [1100000000, 429060000]];
  for (const [base, want] of cases) assert.equal(X.taxOn(base), want, `${base}원`);
  // 구간마다 앞 구간의 표를 이어 센 것과 꼭 같다
  for (let i = 1; i < X.STEPS.length; i++) { const [from, sum] = X.STEPS[i], [was, had, pct] = X.STEPS[i - 1]; assert.equal(sum, had + (from - was) * pct / 100, `${from}원에서 이어진다`); }
  assert.deepEqual([X.taxOn(-5), X.taxOn(null), X.taxOn(NaN)], [0, 0, 0]);
});
test('혼자 버는 가게: 번 돈 3,500만 원이면 소득세와 지방소득세를 더해 4,064,500원이다', () => {
  // 35,000,000 - 본인 1,500,000 = 33,500,000 → 840,000 + 19,500,000의 15% = 3,765,000 → 표준세액공제 70,000
  const r = tax(35000000);
  assert.deepEqual(pick(r, 'base', 'pct', 'gross', 'off', 'decided', 'local', 'dueA', 'dueB', 'due'), [33500000, 15, 3765000, 70000, 3695000, 369500, 3695000, 369500, 4064500]);
  assert.deepEqual([r.cuts, r.credits], [[['본인', 1500000]], [['표준세액공제', 70000]]]);
});
test('가족과 노란우산, 국민연금: 사람마다 빼는 금액과 노란우산의 한도', () => {
  // 배우자, 자녀 둘, 일흔이 넘고 장애인이신 어머니. 1,500,000 × 5 + 1,000,000 + 2,000,000 = 10,500,000
  const people = {spouse: 1, kin: 3, old: 1, disabled: 1, lone: ''}, r = tax(60000000, {people, kids: 2, pension: 3000000, yellow: 6000000});
  assert.deepEqual(r.cuts, [['본인', 1500000], ['배우자', 1500000], ['부양가족', 4500000], ['70세 이상', 1000000], ['장애인', 2000000], ['국민연금', 3000000], ['노란우산', 5000000]], '번 돈이 6천만 원이면 노란우산은 500만 원까지다');
  // 60,000,000 - 18,500,000 = 41,500,000 → 840,000 + 27,500,000의 15% = 4,965,000 → 자녀 둘 550,000과 표준 70,000
  assert.deepEqual(pick(r, 'base', 'gross', 'off', 'decided', 'local', 'due'), [41500000, 4965000, 620000, 4345000, 434500, 4779500]);
  assert.deepEqual([40000000, 40000001, 60000001, 100000001].map(X.yellowCap), [6000000, 5000000, 4000000, 2000000]);
  assert.deepEqual([0, 1, 2, 3, 5].map(X.kidsCredit), [0, 250000, 550000, 950000, 1750000]); assert.deepEqual([0, 1, 2, 3, 9].map(X.bornCredit), [0, 300000, 500000, 700000, 700000]);
});
test('한부모와 부녀자: 하나만 받고, 부녀자 공제는 소득이 3천만 원을 넘으면 없다', () => {
  const names = (lone, total) => X.peopleCut({kin: 1, lone}, total).map(([k, g]) => `${k} ${g}`);
  assert.deepEqual(names('parent', 90000000), ['본인 1500000', '부양가족 1500000', '한부모 1000000']); assert.deepEqual(names('wife', 30000000), ['본인 1500000', '부양가족 1500000', '부녀자 500000']);
  assert.deepEqual(names('wife', 30000001), ['본인 1500000', '부양가족 1500000']); assert.deepEqual(names('', 10), ['본인 1500000', '부양가족 1500000']);
  // 배우자에게 소득이 있으면 배우자 공제는 없지만 부녀자 공제는 받는다
  assert.deepEqual([1, 2, 0].map(spouse => X.peopleCut({spouse, lone: 'wife'}, 20000000).map(([k]) => k)), [['본인', '배우자', '부녀자'], ['본인', '부녀자'], ['본인', '부녀자']]);
});
test('연금저축과 IRP: 연금저축은 600만 원, 둘을 더해 900만 원까지이고 소득에 따라 15%나 12%다', () => {
  assert.equal(X.pensionCredit(7000000, 4000000, 45000000), 1350000); assert.equal(X.pensionCredit(7000000, 4000000, 45000001), 1080000); assert.equal(X.pensionCredit(7000000, 0, 1), 900000); assert.equal(X.pensionCredit(0, 9500000, 1), 1350000); assert.equal(X.pensionCredit(0, 0, 1), 0);
  assert.deepEqual([X.youngIrp('2026', 9000000, 50000000), X.youngIrp('2027', 9000000, 50000000), X.youngIrp('2027', 9000000, 45000000), X.youngIrp('2027', 0, 50000000)], [false, true, false, false], '2027년부터 청년의 IRP는 15%인데 나이를 정할 시행령이 없다. 12%로 셌다고 말할 분만 고른다');
});
test('손해와 이월결손금: 지난 손해를 먼저 빼고, 장부 없이 신고하면 빼지 않는다', () => {
  assert.deepEqual(pick(tax(20000000, {loss: 30000000}), 'used', 'total', 'base', 'due'), [20000000, 0, 0, 0]); assert.deepEqual(pick(tax(20000000, {loss: 5000000}), 'used', 'total', 'base'), [5000000, 15000000, 13500000]);
  assert.deepEqual(pick(tax(20000000, {loss: 30000000, guessed: true}), 'used', 'total'), [0, 20000000]);
  const lost = tax(-5000000, {held: {a: 100000, b: 10000}}); assert.deepEqual(pick(lost, 'profit', 'biz', 'decided', 'dueA', 'dueB', 'due'), [-5000000, 0, 0, -100000, -10000, -110000], '손해여도 떼인 세금은 돌려받는다');
});
test('이미 낸 세금: 소득세와 지방소득세에서 따로 빠지고, 낼 돈은 10원 아래를 버린다', () => {
  const r = tax(35000000, {mid: 4000000}); assert.deepEqual(pick(r, 'dueA', 'dueB', 'due'), [-305000, 369500, 64500], '중간예납이 많으면 소득세는 돌려받고 지방소득세는 낸다');
  // 과세표준 14,000,133 → 840,000 + 19 = 840,019 → 770,019. 지방소득세는 77,001
  assert.deepEqual(pick(tax(15500133), 'base', 'decided', 'local', 'dueA', 'dueB'), [14000133, 770019, 77001, 770010, 77000]);
  assert.deepEqual(pick(tax(35000000, {penalty: 123456}), 'decided', 'fine', 'localFine', 'dueA', 'dueB'), [3695000, 123456, 12345, 3818450, 381840], '가산세는 결정세액에 더해지고 지방소득세에도 10분의 1이 붙는다');
});
test('직장이 있으면 가게 때문에 더 낼 세금만 센다', () => {
  // 직장 과세표준 3,000만 원에 가게 소득 2,000만 원: 5,000만 원의 세금 6,240,000에서 3,000만 원의 세금 3,240,000을 뺀다. 가족 공제와 표준세액공제는 연말정산에서 받았다
  const r = tax(20000000, {salary: 30000000, people: {spouse: 1, kin: 2}, kids: 2}); assert.deepEqual(pick(r, 'job', 'base', 'all', 'gross', 'off', 'decided', 'due'), [true, 20000000, 50000000, 3000000, 0, 3000000, 3300000]); assert.deepEqual([r.cuts, r.credits], [[], []]);
  assert.equal(tax(20000000, {salary: 0}).job, true, '과세표준이 0원인 직장도 직장이다'); assert.equal(tax(20000000).job, false);
});
test('세액감면: 감면을 받아도 바닥까지는 내고, 전부 감면은 바닥이 없다(조세특례제한법 제132조 제2항)', () => {
  const half = tax(35000000, {relief: 50}); assert.deepEqual(pick(half, 'spared', 'decided', 'local', 'due'), [1882500, 1812500, 181250, 1993750]);
  // 산출세액 3,765,000의 35%인 1,317,750은 남는다. 75%면 2,823,750이 아니라 2,447,250까지 줄어든다
  assert.equal(tax(35000000, {relief: 75}).spared, 2447250); assert.deepEqual(pick(tax(35000000, {relief: 100}), 'spared', 'off', 'decided', 'due'), [3765000, 0, 0, 0]);
  // 노란우산은 바닥을 셀 때 빼기 전으로 센다: 28,500,000의 세금 3,015,000에서 33,500,000의 세금의 35%인 1,317,750을 뺀 1,697,250까지
  assert.deepEqual([50, 60].map(relief => tax(35000000, {relief, yellow: 5000000}).spared), [1507500, 1697250]);
  // 직장이 있으면 산출세액을 소득금액의 몫대로 나눠 가게 몫만 덜어 준다(제59조의5): 6,240,000 × 2,000만/5,000만 = 2,496,000의 절반. 근로소득금액을 모르면 넣지 않고 그렇다고 알린다
  assert.equal(tax(20000000, {salary: 30000000, earned: 30000000, relief: 50}).spared, 1248000); assert.deepEqual(pick(tax(20000000, {salary: 30000000, relief: 50}), 'spared', 'lost', 'gross'), [0, true, 3000000]); assert.equal(tax(20000000, {salary: 30000000, earned: 30000000, relief: 50}).lost, false); assert.equal(tax(35000000, {relief: 33}).spared, 0, '표에 없는 비율은 쓰지 않는다'); assert.equal(tax(0, {relief: 50}).spared, 0);
});
test('감면의 한도: 특별세액감면은 한 해 1억 원, 창업 감면은 5억 원까지다', () => {
  // 과세표준 1,998,500,000의 세금은 384,060,000 + 998,500,000의 45% = 833,385,000. 바닥은 10,500,000 + 803,385,000의 45% = 372,023,250
  assert.equal(tax(2000000000).gross, 833385000); assert.deepEqual([10, 30, 50, 75, 100].map(relief => tax(2000000000, {relief}).spared), [83338500, 100000000, 416692500, 461361750, 500000000]);
  // 지난해보다 직원이 줄었으면 특별세액감면의 한도가 한 사람에 500만 원씩 작아진다. 과세표준 10억 원의 세금 384,060,000의 30%는 115,218,000이다
  assert.deepEqual([0, 1, 3, 20].map(fewer => tax(1001500000, {relief: 30, fewer}).spared), [100000000, 95000000, 85000000, 0]); assert.equal(tax(1001500000, {relief: 50, fewer: 3}).spared, 192030000, '창업 감면의 한도는 직원 수와 관계없다');
  assert.deepEqual([[1001500000, 30], [1001500000, 50], [35000000, 30]].map(([g, relief]) => tax(g, {relief}).tight), [true, false, false], '한도에 걸릴 만큼 큰 감면에만 직원 수를 여쭙는다');
});
test('최저한세: 노란우산만으로 바닥 아래로 내려가면 그만큼 다시 더한다(제132조 제2항 제2호)', () => {
  // 노란우산을 빼기 전의 세금 390,000의 35%는 136,500이고, 빼고 나면 500,000의 6%인 30,000이라 106,500을 더한다
  assert.deepEqual(pick(tax(8000000, {yellow: 6000000}), 'base', 'gross', 'lift', 'off', 'decided', 'due'), [500000, 30000, 106500, 70000, 66500, 73150]); assert.equal(tax(35000000, {yellow: 5000000}).lift, 0); assert.equal(tax(8000000, {yellow: 6000000, relief: 100}).lift, 0, '전부 감면이면 바닥이 없다');
});
test('다음 중간예납의 기준: 거래처가 떼고 보낸 세금은 빠지고, 이미 낸 중간예납은 빠지지 않는다(제65조 제7항)', () => {
  for (const mid of [0, 1000000, 9000000]) assert.equal(tax(35000000, {mid, held: {a: 500000, b: 50000}}).basis, 3195000);
  assert.deepEqual(pick(tax(35000000, {mid: 1000000, held: {a: 500000, b: 50000}}), 'dueA', 'dueB'), [2195000, 319500]); assert.equal(tax(35000000, {held: {a: 9000000, b: 0}}).basis, 0); assert.equal(tax(35000000, {penalty: 100000}).basis, 3795000, '가산세도 기준에 든다');
});
test('기한이 지난 뒤의 신고: 일주일, 한 달, 석 달, 여섯 달에 따라 가산세를 덜어 주고, 늦게 내는 날마다 더 붙는다', () => {
  const late = (days, more = {}) => ({late: {days, months: Math.ceil(days / 30), double: false, check: false, income: 0, ...more}}), r = tax(35000000, late(4));
  // 소득세 3,695,000의 20%인 739,000의 4분의 1과, 하루 10만분의 22로 나흘. 지방소득세 369,500의 20%인 73,900은 절반만 덜어 준다
  assert.deepEqual([r.fines, r.localFine], [[['늦게 신고하는 가산세', 184750], ['늦게 내는 가산세', 3251]], 36950 + 325]); assert.deepEqual(pick(r, 'decided', 'dueA', 'dueB'), [3695000, 3883000, 406770]);
  assert.deepEqual([7, 8].map(d => tax(35000000, late(d)).fines[0][1]), [184750, 369500], '일주일이 지나면 절반이다'); assert.deepEqual([40, 100, 200].map(d => { const v = tax(35000000, late(d)); return [v.fines[0][1], v.localFine]; }), [[517300, 51730 + 3251], [591200, 59120 + 8129], [739000, 73900 + 16258]], '석 달까지는 30%, 여섯 달까지는 20%를 덜고 그 뒤에는 덜지 않는다');
  // 한 달이 하루 지났다고 가산세가 사라지지 않는다. 19,500,000의 결정세액 1,370,000에 137,000 + 9,042, 다음 날은 191,800 + 9,343이다
  assert.deepEqual([[30, 1], [31, 2]].map(([days, months]) => tax(19500000, late(days, {months})).dueA), [1516040, 1571140]); assert.deepEqual(pick(tax(35000000, {...late(10), mid: 4000000}), 'fine', 'dueA'), [0, -305000], '더 낼 세금이 없으면 가산세도 없다');
  // 복식부기로 신고할 가게는 수입의 0.07%와 견줘 큰 쪽이다: 20억 원이면 1,400,000의 4분의 1
  assert.deepEqual([500000000, 2000000000].map(income => tax(35000000, late(4, {double: true, income})).fines[0][1]), [184750, 350000]);
});
test('장부 없이 신고하면 산출세액의 20%가 더 붙고, 늦은 신고와 겹치면 큰 쪽 하나만 매긴다', () => {
  const bare = {guessed: true, bookless: true}, r = tax(35000000, bare); assert.deepEqual([r.fines, r.localFine, r.due], [[['장부를 쓰지 않은 가산세', 753000]], 75300, 4892800]); assert.deepEqual(tax(35000000, {guessed: true}).fines, [], '지난해에 번 돈이 4,800만 원에 못 미친 가게에는 없다');
  // 산출세액 3,765,000의 20%가 결정세액 3,695,000의 20%보다 크다. 같으면 신고하지 않은 가산세이고, 그쪽만 덜어 준다
  const late = {days: 4, months: 1}; assert.deepEqual(tax(35000000, {...bare, late}).fines, [['장부를 쓰지 않은 가산세', 753000], ['늦게 내는 가산세', 3251]]);
  // 직장이 있으면 산출세액 6,240,000의 가게 몫 2,496,000에서 장부 가산세를 센다. 늦은 신고의 600,000은 4분의 1로 줄어 장부 쪽이 크고, 여섯 달이 지나 덜어 주지 않으면 늦은 신고 쪽이 크다
  assert.deepEqual([late, {days: 200, months: 7}].map(v => tax(20000000, {...bare, late: v, salary: 30000000}).fines), [[['장부를 쓰지 않은 가산세', 499200], ['늦게 내는 가산세', 2640]], [['늦게 신고하는 가산세', 600000], ['늦게 내는 가산세', 132000]]]);
  const both = {...bare, salary: 14000000, earned: 20000000}, onTime = tax(9950000, both).due; for (const [days, months] of [[1, 1], [8, 1], [40, 2]]) assert.ok(tax(9950000, {...both, late: {days, months}}).due > onTime, '기한을 넘겼다고 세금이 줄지 않는다');
});
test('장부 가산세의 가게 몫: 근로소득금액을 모르면 과세표준으로 어림해 크게 잡고, 그렇게 잡았다고 알린다', () => {
  // 가게에서 6,000,000을 벌고 노란우산을 6,000,000 넣어 늘어난 세금이 없어도, 산출세액 1,740,000의 6/26에는 가산세가 붙는다. 근로소득금액 30,000,000을 알면 6/36이다
  const v = {guessed: true, bookless: true, yellow: 6000000, salary: 20000000}, a = tax(6000000, v), b = tax(6000000, {...v, earned: 30000000}); assert.deepEqual([a.gross, a.fines, a.rough, b.fines, b.rough], [0, [['장부를 쓰지 않은 가산세', 80307]], true, [['장부를 쓰지 않은 가산세', 58000]], false]); assert.equal(tax(6000000, {salary: 20000000}).rough, false);
});
test('성실신고확인서를 늦게 내는 가산세: 산출세액이 없어도 수입의 0.02%가 붙고, 한 달 안에 내면 절반이다', () => {
  const late = (days, months) => ({late: {days, months, double: true, check: true, income: 600000000}});
  // 수입의 0.07%인 420,000은 일주일 안이라 4분의 1, 수입의 0.02%인 120,000은 절반이다. 둘은 겹쳐도 따로 매긴다
  const r = tax(0, late(1, 1)); assert.deepEqual([r.decided, r.fines, r.localFine], [0, [['늦게 신고하는 가산세', 105000], ['성실신고확인서를 늦게 내는 가산세', 60000]], 6000]); assert.deepEqual(tax(0, late(40, 2)).fines, [['늦게 신고하는 가산세', 294000], ['성실신고확인서를 늦게 내는 가산세', 120000]]);
  // 노란우산으로 산출세액이 0원이 되어도 최저한세가 94,500을 되돌리면 가산세도 거기에 붙는다. 5%인 4,725원이 수입의 0.02%인 200원보다 크다
  const back = tax(6000000, {yellow: 6000000, late: {days: 40, months: 2, double: false, check: true, income: 1000000}}); assert.deepEqual([back.gross, back.lift, back.decided, back.fines], [0, 94500, 24500, [['늦게 신고하는 가산세', 3430], ['성실신고확인서를 늦게 내는 가산세', 4725], ['늦게 내는 가산세', 215]]]);
  // 산출세액 3,765,000의 5%인 188,250이 120,000보다 크다
  assert.equal(tax(35000000, late(40, 2)).fines.find(([k]) => k.startsWith('성실'))[1], 188250); assert.equal(tax(35000000, {late: {days: 4, months: 1, double: true, check: false, income: 600000000}}).fines.length, 2);
});
test('나눠 넣는 장비: 다섯 해 정률법이고, 해마다의 몫을 더하면 산 값과 꼭 같다', () => {
  const years = ['2026', '2027', '2028', '2029', '2030', '2031'], all = years.map(y => X.wearOf(10000000, '2026-01-15', y)); assert.deepEqual(all, [4510000, 2475990, 1359318, 746266, 908426, 0]); assert.equal(all.reduce((a, b) => a + b, 0), 10000000);
  assert.deepEqual(years.map(y => X.wornOf(10000000, '2026-01-15', y)), [4510000, 6985990, 8345308, 9091574, 10000000, 10000000]); assert.equal(X.wornOf(10000000, '2026-01-15', '2025'), 0);
  assert.equal(X.wearOf(3000000, '2026-05-20', '2026'), 902000, '5월에 샀으면 여덟 달치다'); assert.equal(X.wearOf(1200000, '2026-12-31', '2026'), 45100, '12월에 샀으면 한 달치다'); assert.equal(X.wearOf(1000000, '2027-01-01', '2026'), 0);
  for (const [cost, date] of [[1234567, '2026-07-01'], [98765432, '2026-11-30'], [1000001, '2026-02-02']]) { let sum = 0; for (let y = 2026; y < 2046; y++) sum += X.wearOf(cost, date, String(y)); assert.equal(sum, cost, `${cost}원이 다 비용이 된다`); }
});
test('장부 의무와 단순경비율: 업종마다의 문턱, 모르는 것은 모른다고 한다', () => {
  const duty = (trade, income, past, fresh = false) => { const d = X.dutyOf({trade, income, past, fresh}); return [d.books, d.simple, d.check, d.small]; };
  assert.deepEqual(duty('help', 50000000, 74999999), ['easy', false, false, false]); assert.deepEqual(duty('help', 50000000, 75000000), ['double', false, false, false]);
  assert.deepEqual(duty('help', 74999999, 23999999), ['easy', true, false, true]); assert.deepEqual(duty('help', 75000000, 23999999), ['easy', false, false, true], '올해 번 돈이 크면 단순경비율을 쓰지 못한다');
  assert.deepEqual(duty('sell', 100000000, 59999999), ['easy', true, false, false]); assert.deepEqual(duty('make', 100000000, 36000000), ['easy', false, false, true]);
  assert.deepEqual(duty('help', 60000000, null, true), ['easy', true, false, true], '올해 연 가게는 지난해를 보지 않는다'); assert.deepEqual(duty('help', 60000000, null), [null, null, false, null]);
  // 전문 자격으로 하는 일은 번 돈과 관계없이 복식부기라, 업종을 모르면 간편장부라고 말하지 않는다
  assert.deepEqual([duty('pro', 20000000, 10000000), duty('pro', 20000000, null, true), duty('pro', 500000000, 1)], [['double', false, false, true], ['double', false, false, true], ['double', false, true, true]]);
  assert.deepEqual(duty('', 20000000, 10000000), [null, null, false, true]); assert.deepEqual(duty('', 20000000, 30000000), [null, null, false, true]); assert.deepEqual(duty('', 400000000, 400000000), ['double', false, false, false], '어느 업종이어도 같은 답이면 말한다'); assert.deepEqual(duty('', 20000000, 80000000), [null, false, false, false]);
  assert.deepEqual([duty('help', 500000000, 1)[2], duty('make', 749999999, 1)[2], duty('sell', 1500000000, 1)[2], duty('', 800000000, 1)[2], duty('', 1500000000, 1)[2]], [true, false, true, false, true]);
  // 혼자 하는 예술과 체육, 보험 모집은 단순경비율의 문턱이 3,600만 원이고, 약국은 전문 자격의 일이지만 성실신고확인의 문턱은 소매업과 같다
  assert.deepEqual([duty('solo', 50000000, 35999999), duty('help', 50000000, 35999999), duty('rent', 50000000, 23999999)], [['easy', true, false, true], ['easy', false, false, true], ['easy', true, false, true]]); assert.deepEqual([600000000, 1500000000].map(g => duty('drug', g, 1)), [['double', false, false, true], ['double', false, true, true]]);
  assert.deepEqual(Object.entries(X.TRADES).filter(([, v]) => v.mid === false || v.yellow === false).map(([k]) => k), ['solo', 'rent'], '중간예납이 없는 일과 노란우산 공제가 없는 일');
  // 성실신고확인은 기한이 한 달 늦어지는 일이라, 한 해로 늘려 본 금액이 아니라 장부로 확인된 금액으로만 정한다
  assert.deepEqual([499999999, 500000000].map(sure => X.dutyOf({trade: 'help', income: 600000000, sure, past: 1}).check), [false, true]);
});
test('접대비 한도, 증빙 가산세, 중간예납, 나눠 내기', () => {
  assert.deepEqual([X.treatCap(100000000), X.treatCap(100000000, 6), X.treatCap(0)], [36300000, 18300000, 36000000]); assert.deepEqual([X.bareFine(1000000), X.bareFine(49), X.bareFine(0)], [20000, 0, 0]);
  assert.deepEqual([1495700, 1000000, 999999, 0, 20000000].map(X.prepayOf), [747000, 500000, 0, 0, 10000000], '1,000원 아래는 버리고 50만 원이 안 되면 걷지 않는다');
  assert.deepEqual([9999999, 10000000, 15000000, 20000000, 30000001].map(X.firstPart), [9999999, 10000000, 10000000, 10000000, 15000001]);
});
test('해마다 달라지는 조건: 부양가족의 소득과 자녀의 나이', () => {
  assert.deepEqual([X.kinLimit('2026'), X.kinLimit('2027')], [{income: 1000000, salary: 5000000}, {income: 3000000, salary: 7500000}]); assert.deepEqual(['2025', '2026', '2027', '2030', '2035'].map(X.kidAge), [8, 10, 11, 13, 13]); assert.deepEqual(['2025', '2026', '2027'].map(X.bornOn), [true, true, false], '출산과 입양 공제는 2026년까지다');
});
