'use strict';
// 솔리오 장부의 한 해에 낼 것(src/solio-year-dues.cjs): 기한, 금액, 통장에서 낸 것 찾기. 가게와 금액은 모두 지어낸 것이고, 기대값은 조문대로 손으로 계산했다
const test = require('node:test');
const assert = require('node:assert/strict');
const {RULES, ruleAt, notice, baseOf, growth, filled, wordOf, reckonOf, duesOf, sumOf, halfOf, halved} = require('../src/solio-year-dues.cjs');
const {readIncome} = require('../src/solio-year.cjs');
const {nextOpen, monthShift, gap, shift, sum} = require('../src/solio-tax-days.cjs');

/* 장부가 센 부가세의 흉내(solio-tax-vat.cjs의 taxOf). due는 낸 돈까지 뺀 금액이다 */
const tax = (out, inn = 0, {credit = 0, prepaid = 0, last = '2026-12-24', ...more} = {}) => ({out, inn, credit, prepaid, capped: false, exempt: false, outG: out * 11, last, due: Math.max(0, Math.floor((Math.max(0, out - inn) - credit - prepaid) / 10) * 10), ...more});
/* 가게 하나. vats: 과세기간의 열쇠마다 센 부가세 */
const shop = (today, {vats = {}, ...more} = {}) => duesOf({today, kinds: 'normal', vat: p => vats[p.key + (p.part ? ':part' : '')] || null, miss: () => [], ...more});
const at = (list, key) => list.find(v => v.key === key), keys = list => list.map(v => v.key), days = list => Object.fromEntries(list.map(v => [v.key, v.date]));
const line = (id, date, g, word, more = {}) => ({id, date, g, word, prepaid: false, ins: false, ...more});
/* 종합소득세 갈래가 센 것의 흉내. may: 해마다 다음 해 5월에 낼 것, mid: 해마다 11월의 중간예납, lines: 중간예납이었는지 여쭌 「국세」 줄 */
const taxes = (may = {}, mid = {}, lines = []) => ({lines, may: y => (may[y] ? {date: `${y + 1}-05-31`, back: false, told: '', guess: false, less: 0, ahead: false, ask: false, lost: false, ...may[y]} : null), mid: y => (mid[y] ? {sure: false, holes: false, paid: null, ...mid[y]} : null)});
/* 그 갈래가 화면에 주는 값 그대로(src/solio-income.cjs의 snap)를 읽어 세운다. year: 그해에 번 돈의 세금, nov: 그해 11월의 중간예납, whole: 그해의 자료가 다 있는가 */
const year = (due, local, more = {}) => ({due, local, all: Math.max(0, due), mid: 0, careful: false, filed: false, ...more}), nov = (g, more = {}) => ({g, date: '2026-11-30', sure: false, paid: 0, done: false, ...more});
const tied = (today, v, {whole = () => true, ...more} = {}) => shop(today, {income: readIncome({on: true, year: '2026', years: {}, mids: {}, pres: [], last: null, pre: null, ...v}, today, whole), ...more});
/* 뗀 세금의 몫(src/solio-year-hold.cjs의 part). free는 프리랜서, crew는 직원의 것이다. at: 예전에 급여나 장부의 줄에서 냈다고 적으신 날. mark: 이 갈래에 적으신 것(year.paid) */
const free = (month, a, b = a / 10, at = '') => ({who: 'free', month, n: 1, pay: 1000000, a, b, names: ['만든강사'], ...(at ? {said: {a, b, at}} : {})}), crew = (month, a, b = a / 10, at = '') => ({who: 'crew', month, n: 1, pay: 2500000, a, b, rows: [{code: 'A01', work: month, n: 1, pay: 2500000, a, b}], ...(at ? {said: {a, b, at}} : {})});
const mark = (key, date, by, more = {}) => ({paid: {[key]: {date, g: Object.values(by).reduce((n, [a, b]) => n + a + b, 0), by, ...more}}});
/* 어느 과세기간이든 넉넉히 버는 가게 */
const rich = {vat: p => tax(5000000, 1000000, {last: p.to})};

test('일반과세자: 날짜 차례로 서고, 낸 것은 통장에서 찾고, 아직 채우는 기간은 끝까지 늘려 본다', () => {
  const list = shop('2026-12-24', {vats: {'2026H1': tax(4000000, 1000000, {credit: 130000, last: '2026-06-30'}), '2026H2': tax(5500000, 1000000, {credit: 150000, prepaid: 1435000})}, seen: [line('t0', '2026-07-27', 2870000, '국세 부가세 확정'), line('t1', '2026-10-26', 1435000, '국세 부가세 예정고지', {prepaid: true})]});
  assert.deepEqual(list.map(v => [v.key, v.date, v.g, v.done]), [['vat-2026H1', '2026-07-27', 2870000, true], ['pre-2026-10', '2026-10-26', 1435000, true], ['vat-2026H2', '2027-01-25', 3087000, false], ['pre-2027-04', '2027-04-26', 2261000, false],
    ['income-2026', '2027-05-31', null, false], ['local-2026', '2027-05-31', null, false], ['vat-2027H1', '2027-07-26', null, false], ['pre-2027-10', '2027-10-25', null, false], ['mid-2027', '2027-11-30', null, false]]);
  // 177일 동안의 하루 평균이 184일까지 이어진다. (4,500,000 - 150,000) x 184/177 = 4,522,033원에서 미리 낸 1,435,000원을 빼고 천 원 아래를 버린다
  const vat = at(list, 'vat-2026H2'); assert.deepEqual([vat.now, vat.act, vat.open, vat.span, vat.sure], [2915000, 'both', '2027-01-01', '2026H2', false]);
  assert.equal(vat.why, '지금까지 들어온 자료로는 2,915,000원이고, 이대로 12월 말까지 버시면 309만 원쯤입니다. 10월에 미리 낸 1,435,000원을 뺀 금액입니다.');
  assert.deepEqual([at(list, 'pre-2026-10').paid, at(list, 'pre-2026-10').ids, at(list, 'pre-2026-10').bank], [{date: '2026-10-26', g: 1435000}, ['t1'], true]);
  assert.match(at(list, 'pre-2027-04').why, /^이대로 12월 말까지 버시면 올해 하반기 부가세가 452만 원쯤이고, 그 절반을 미리 냅니다\. 4월 초에 고지서가 옵니다\.$/);
  assert.deepEqual(sumOf(list, '2026-12-24', '2027-12-23'), {g: 5348000, n: 2, blank: 5});
});

test('기한이 쉬는 날이면 다음 평일로 넘어간다. 2026년과 2027년을 과세 유형마다 본다', () => {
  const has = (list, want) => { const got = days(list); for (const [k, d] of Object.entries(want)) assert.equal(got[k], d, k); };
  has(shop('2026-01-05', rich), {'vat-2025H2': '2026-01-26', 'pre-2026-04': '2026-04-27', 'income-2025': '2026-06-01', 'local-2025': '2026-06-01', 'vat-2026H1': '2026-07-27', 'pre-2026-10': '2026-10-26', 'mid-2026': '2026-11-30', 'vat-2026H2': '2027-01-25'});
  has(shop('2027-01-05', rich), {'vat-2026H2': '2027-01-25', 'pre-2027-04': '2027-04-26', 'income-2026': '2027-05-31', 'vat-2027H1': '2027-07-26', 'pre-2027-10': '2027-10-25', 'mid-2027': '2027-11-30'});
  has(shop('2026-01-05', {...rich, kinds: 'simple'}), {'vat-2025Y': '2026-01-26', 'pre-2026-07': '2026-07-27', 'vat-2026Y': '2027-01-25', 'pre-2027-07': '2027-07-26'});
  has(shop('2026-01-05', {kinds: 'free'}), {'shop-2025Y': '2026-02-10', 'shop-2026Y': '2027-02-10'});
  // 1월 10일은 2026년에 토요일, 2027년에 일요일이다. 2월 28일은 두 해 모두 주말이고 삼일절이 이어진다
  has(shop('2026-01-05', {pays: ['2025-12', '2026-01', '2026-12', '2027-01'].map(month => free(month, 30000))}), {'hold-2025-12': '2026-01-12', 'paper-2026-01': '2026-03-03', 'hold-2026-12': '2027-01-11', 'paper-2026-12': '2027-02-01', 'hold-2027-01': '2027-02-10', 'paper-2027-01': '2027-03-02'});
  // 2030년 11월 30일은 토요일이라 12월 2일까지다. 그래도 고지서가 와서 내는 달은 11월이라, 11월에 나간 것이 그 세금이다
  const mid = at(shop('2030-11-28', {seen: [line('m', '2030-11-25', 1500000, '국세 종합소득세 중간예납')]}), 'mid-2030'); assert.deepEqual([mid.date, mid.open, mid.done, mid.paid], ['2030-12-02', '2030-11-01', true, {date: '2030-11-25', g: 1500000}]);
  for (const more of [rich, {...rich, kinds: 'simple'}, {kinds: 'free'}, {...rich, corp: true}]) for (const v of [...shop('2026-01-05', more), ...shop('2027-01-05', more)]) assert.equal(nextOpen(v.date), v.date, v.key);
});

test('해가 바뀌는 날에도 내년에 낼 것이 그대로 서 있고, 부르는 말만 바뀐다', () => {
  const vats = {'2026H1': tax(4000000, 1000000, {last: '2026-06-30'}), '2026H2': tax(5500000, 1000000, {last: '2026-12-30'})}, on = d => shop(d, {vats}).filter(v => v.date >= '2027-01-01' && v.date <= '2027-12-31');
  const first = keys(on('2026-12-20')); assert.deepEqual(first, ['vat-2026H2', 'pre-2027-04', 'income-2026', 'local-2026', 'vat-2027H1', 'pre-2027-10', 'mid-2027']);
  for (const d of ['2026-12-31', '2027-01-01', '2027-01-04']) assert.deepEqual(keys(on(d)), first, d);
  assert.match(at(shop('2026-12-31', {vats}), 'income-2026').why, /^올해 번 돈/); assert.match(at(shop('2027-01-01', {vats}), 'income-2026').why, /^지난해 번 돈/);
  // 기간이 끝나면 더 늘려 보지 않는다. 1월에는 내후년 것까지 미리 선다
  const now = shop('2027-01-01', {vats}); assert.deepEqual([at(now, 'vat-2026H2').g, 'now' in at(now, 'vat-2026H2')], [4500000, false]); assert.ok(at(now, 'vat-2027H2')); assert.equal(at(now, 'vat-2027H2').date, '2028-01-25');
});

test('예정고지: 직전 과세기간의 절반에서 천 원 아래를 버리고, 50만 원에 못 미치면 오지 않는다', () => {
  assert.deepEqual(RULES.map(r => [r.from, r.least, r.corp]), [['2026-01-01', 500000, 150000000], ['2027-01-01', 500000, 150000000]]); assert.equal(ruleAt('2026-10-25'), RULES[0]); assert.equal(ruleAt('2027-04-25'), RULES[1]);
  assert.deepEqual([999999, 1000000, 1001999, 2871999, -5].map(b => notice(b, .5, '2027-04-25')), [0, 500000, 500000, 1435000, 0]);
  const pre = base => at(shop('2026-09-10', {vats: {'2026H1': tax(base, 0, {last: '2026-06-30'}), '2026H2': tax(100000)}}), 'pre-2026-10')?.g;
  assert.equal(pre(999999), undefined); assert.equal(pre(1000000), 500000); assert.equal(pre(3333333), 1666000);
  // 카드 매출 공제를 뺀 뒤의 절반이다. 매입이 더 많아 돌려받는 기간이면 오지 않는다
  assert.equal(baseOf(tax(3000000, 500000, {credit: 700000})), 1800000); assert.equal(baseOf(tax(500000, 900000, {credit: 10000})), 0);
  // 아직 채우는 하반기를 끝까지 늘려 볼 때, 카드 매출 공제는 한 해 한도에서 상반기에 쓴 것을 뺀 만큼까지만 는다. 상반기에 7,800,000원을 쓰셨으면 하반기에는 2,200,000원까지다
  const half = (credit, used, to) => baseOf(tax(10000000, 0, {credit, used}), 2, to); assert.deepEqual([half(1950000, 7800000, '2026-12-31'), half(1950000, 0, '2026-12-31'), half(1000000, 9000000, '2026-12-31'), half(300000, 4500000, '2028-12-31')], [17800000, 16100000, 19000000, 19500000]);
});

test('예정고지와 확정신고: 고지된 돈은 다음 신고에서 빠지고, 낸 것이 보이지 않으면 빼지 않는다', () => {
  const h1 = tax(2600000, 0, {last: '2026-06-30'}), go = (today, prepaid, more = {}) => { const l = shop(today, {vats: {'2026H1': h1, '2026H2': tax(4000000, 1000000, {prepaid, last: today < '2027' ? today : '2026-12-31'})}, ...more}); return [at(l, 'vat-2026H2'), at(l, 'pre-2026-10')]; };
  // 통장에서 낸 것이 보인다
  let [v, p] = go('2027-01-08', 1300000, {seen: [line('t', '2026-10-20', 1300000, '국세 부가세', {prepaid: true})]}); assert.deepEqual([v.g, v.why], [1700000, '지난해 하반기 자료로 계산했습니다. 10월에 미리 낸 1,300,000원을 뺀 금액입니다.']); assert.equal(p, undefined, '지난해의 끝난 일은 남기지 않는다');
  // 낸 것이 보이지 않는다. 해가 바뀌어도 그 줄을 남겨 적으실 수 있게 한다
  [v, p] = go('2027-01-08', 0); assert.deepEqual([v.g, p.late, p.g], [3000000, true, 1300000]); assert.match(v.why, /10월에 미리 낸 것이 보이지 않아 빼지 않았습니다/);
  // 고지서의 금액을 적으셨으면 아직 내지 않으셨어도 뺀다(부가가치세법 제49조 제2항 제2호)
  [v, p] = go('2027-01-08', 0, {note: {'pre-2026-10': {g: 1250000}}}); assert.deepEqual([v.g, v.why], [1750000, '지난해 하반기 자료로 계산했습니다. 10월 고지서의 1,250,000원을 뺀 금액입니다.']);
  // 고지서가 오지 않았다고 하셨다
  [v] = go('2027-01-08', 0, {note: {'pre-2026-10': {none: true}}}); assert.equal(v.g, 3000000); assert.doesNotMatch(v.why, /10월/);
  p = at(shop('2026-12-01', {vats: {'2026H1': h1, '2026H2': tax(4000000, 1000000, {last: '2026-12-01'})}, note: {'pre-2026-10': {none: true}}}), 'pre-2026-10'); assert.deepEqual([p.none, p.done, p.g, p.paid], [true, true, 0, undefined]);
  // 고지서를 받는 달: 지금까지 쌓인 돈과 앞으로의 돈을 나누어 말한다. 7월 1일부터 104일 가운데의 하루 평균으로 184일을 본다
  [v, p] = go('2026-10-12', 0); assert.deepEqual([p.g, p.date, p.done, p.late, v.now, v.g], [1300000, '2026-10-26', false, undefined, 3000000, 4007000]);
  assert.equal(v.why, '지금까지 쌓인 부가세는 3,000,000원이고, 이대로 12월 말까지 버시면 531만 원쯤입니다. 그 가운데 1,300,000원은 10월에 미리 냅니다.');
  // 손으로 냈다고 적으신 것과, 미리 낸 돈이 더 많은 것
  [v, p] = go('2026-12-01', 1300000, {paid: {'pre-2026-10': {date: '2026-10-22', g: 1300000}}}); assert.deepEqual([p.done, p.hand, p.paid], [true, true, {date: '2026-10-22', g: 1300000}]); assert.match(v.why, /10월에 미리 낸 1,300,000원을 뺀 금액/);
  v = at(shop('2027-01-08', {vats: {'2026H1': h1, '2026H2': tax(900000, 100000, {prepaid: 1300000, last: '2026-12-31'})}}), 'vat-2026H2'); assert.deepEqual([v.g, v.why.split('.')[0]], [0, '미리 낸 돈이 더 많아 더 낼 세금은 없지만, 신고는 하셔야 합니다']);
});

test('금액을 모르는 지난 고지도, 이번 부가세가 거기에 달려 있으면 적으실 자리를 남긴다', () => {
  // 작은 법인의 10월 고지. 법인의 금액은 세지 않아 고지서를 보셔야 안다. 1월 부가세를 신고하실 때까지 남고, 그 뒤에는 이 고지에 달린 것이 없다
  const corp = {corp: true, vats: {'2026H1': tax(9000000, 0, {outG: 99000000, last: '2026-06-30'}), '2026H2': tax(9000000, 0, {last: '2026-12-30'})}}, both = (today, more) => { const l = shop(today, {...corp, ...more}), v = at(l, 'pre-2026-10'); return [v && [v.g, v.late, v.done], at(l, 'vat-2026H2').g]; };
  assert.deepEqual([both('2027-01-10'), both('2027-01-25')], [[[null, true, false], 9000000], [[null, true, false], 9000000]]); assert.deepEqual(both('2027-02-10'), [undefined, 9000000]);
  assert.match(at(shop('2027-01-10', corp), 'vat-2026H2').why, /10월에 미리 낸 것이 보이지 않아 빼지 않았습니다\.$/);
  // 고지서의 금액을 적으시면 1월 부가세에서 빠지고, 안 왔다고 하시면 여쭐 것이 없다. 1월 부가세를 내셨거나 신고했다고 적으셨어도 그렇다
  assert.deepEqual(both('2027-01-10', {note: {'pre-2026-10': {g: 1000000}}}), [undefined, 8000000]); assert.deepEqual(both('2027-01-10', {note: {'pre-2026-10': {none: true}}}), [undefined, 9000000]); assert.deepEqual([{paid: {'vat-2026H2': {date: '2027-01-08', g: 9000000}}}, {seen: [line('a', '2027-01-08', 9000000, '국세 부가세')]}, {filed: {'2026H2': '2027-01-08'}}].map(more => both('2027-01-10', more)[0]), [undefined, undefined, undefined]);
  // 개인도 상반기 자료를 넣지 않으셨으면 금액을 모른다. 그때 문을 열지 않으셨으면 서지 않는다
  const one = more => at(shop('2026-11-10', {vats: {'2026H2': tax(9000000, 0, {last: '2026-11-09'})}, ...more}), 'pre-2026-10'); assert.deepEqual([one().g, one().late], [null, true]); assert.equal(one({born: '2026-07'}), undefined);
});

test('과세 유형이 해 가운데 바뀐 가게', () => {
  const vats = {'2026H1': tax(1500000, 0, {last: '2026-06-30'}), '2026H2': tax(1500000, 0, {last: '2026-12-31'})};
  // 간이과세자였다가 7월에 일반과세자가 되면 7월 예정부과도, 10월 예정고지도 없다(제66조 제1항, 제48조 제3항 제2호)
  const up = shop('2027-01-08', {vats, kinds: [{from: '', kind: 'simple'}, {from: '2026-07-01', kind: 'normal'}]}), up26 = shop('2026-12-24', {vats, kinds: [{from: '', kind: 'simple'}, {from: '2026-07-01', kind: 'normal'}]});
  assert.deepEqual(up26.filter(v => ['pre', 'vat'].includes(v.type) && v.date < '2027-05').map(v => [v.key, v.date]), [['vat-2026H1', '2026-07-27'], ['vat-2026H2', '2027-01-25'], ['pre-2027-04', '2027-04-26']]); assert.equal(at(up, 'pre-2027-04').g, 750000);
  // 일반과세자였다가 7월에 간이과세자가 되면 다음 해 7월에는 절반이 아니라 하반기에 낸 만큼을 부과한다
  const down = shop('2027-01-08', {vats, kinds: [{from: '', kind: 'normal'}, {from: '2026-07-01', kind: 'simple'}]}); assert.deepEqual(down.filter(v => ['pre', 'vat'].includes(v.type) && v.date < '2028').map(v => [v.key, v.date, v.g]), [['vat-2026H2', '2027-01-25', 1500000], ['pre-2027-07', '2027-07-26', 1500000]]);
  assert.match(at(down, 'pre-2027-07').why, /지난해 하반기 부가세 1,500,000원만큼을 미리 냅니다/);
  // 한 해 내내 간이과세자면 절반이다
  assert.equal(at(shop('2027-01-08', {kinds: 'simple', vats: {'2026Y': tax(1500000, 0, {last: '2026-12-31'})}}), 'pre-2027-07').g, 750000);
  // 면세사업자였다가 바뀐 해에는 면세로 지낸 반기만 현황신고로 선다
  const free = shop('2027-01-08', {vats, kinds: [{from: '', kind: 'free'}, {from: '2026-07-01', kind: 'normal'}]}); assert.deepEqual(free.filter(v => v.date < '2027-03').map(v => v.key), ['vat-2026H2', 'shop-2026H1']);
});

test('간이과세자: 상반기에 세금계산서를 발급했으면 7월에 신고하고, 매출이 적으면 낼 것 없이 신고만 한다', () => {
  const go = (today, more = {}, prepaid = 0) => shop(today, {kinds: 'simple', billed: yy => Number(yy) === 2026, vats: {'2026Y': tax(1500000, 0, {prepaid, last: today < '2027' ? today : '2026-12-31'}), '2026H1:part': tax(620000, 0, {last: '2026-06-30'})}, ...more}), v = at(go('2026-08-20'), 'pre-2026-07');
  assert.deepEqual([v.type, v.name, v.date, v.g, v.act, v.span, v.late], ['vat', '2026년 상반기 부가세', '2026-07-27', 620000, 'both', '2026H1', true]);
  // 7월에 낸 것이 통장에 보이거나 손으로 적으셨으면 끝난 일이다. 해가 바뀌어도, 장부에 신고했다고 적으셨든 아니든 1월의 신고에서 그대로 빠진다
  const paid = {date: '2026-07-20', g: 620000}; for (const more of [{seen: [line('j', '2026-07-20', 620000, '국세 부가세', {prepaid: true})]}, {paid: {'pre-2026-07': paid}}]) {
    assert.deepEqual([at(go('2026-07-21', more), 'pre-2026-07').done, at(go('2026-07-21', more), 'pre-2026-07').paid], [true, paid]);
    for (const filed of [{}, {'2026H1': '2026-07-20'}]) for (const d of ['2026-12-31', '2027-01-01']) assert.equal(at(go(d, {...more, filed}), 'vat-2026Y').g, 880000, `${d} ${JSON.stringify(filed)}`);
  }
  // 장부가 이 부가세로 세지 않은 줄(「국세」라고만 적혀 여쭙는 것과, 8월에 늦게 낸 것)로는 냈다고 하지 않는다. 냈다고 하면, 1월의 신고에서는 빼지 않은 돈을 냈다고 하게 된다
  const asked = (date, word) => { const l = go('2026-10-15', {seen: [line('j', date, 620000, word)], payer: true, bank: {from: '2026-01-01', to: '2026-10-14'}}), v = at(l, 'pre-2026-07'); return [v.done, v.late, /이고, 이대로 .*7월에 미리 낸 것이 보이지 않아 빼지 않았습니다\.$/.test(at(l, 'vat-2026Y').why)]; }; assert.deepEqual([asked('2026-07-24', '홈택스국세'), asked('2026-08-03', '국세 부가세')], [[false, true, true], [false, true, true]]);
  // 해가 바뀐 뒤에도 그대로 그 신고다. 고지서가 온다고 하지 않는다. 신고했다고 적지 않으셨고 낸 것도 보이지 않으면 기한이 지난 것이다. 올해 것은 아직 세금계산서를 발급하지 않으셔서 고지서로 낸다
  const next = go('2027-01-08'), half = at(next, 'pre-2026-07'); assert.deepEqual([half.type, half.name, half.g, half.act, half.late, at(next, 'vat-2026Y').g, at(next, 'pre-2027-07').name], ['vat', '2026년 상반기 부가세', 620000, 'both', true, 1500000, '부가세 예정부과']); assert.doesNotMatch(half.why, /고지서/);
  const small = shop('2027-01-08', {kinds: 'simple', vats: {'2026Y': tax(300000, 0, {exempt: true, last: '2026-12-31'})}}); assert.deepEqual([at(small, 'vat-2026Y').g, at(small, 'vat-2026Y').why, at(small, 'pre-2027-07')], [0, '한 해 매출이 4,800만 원에 못 미쳐 낼 세금은 없지만, 신고는 하셔야 합니다.', undefined]);
});

test('기간이 다 가기 전에 받은 자료뿐이면, 장부에 없는 거래가 있어 더 나올 수 있다고 말한다', () => {
  // 12월 19일에 받은 파일로 1월에 신고한다. 통째로 빈 달이 있으면 그 말만 한다
  const vats = {'2026H1': tax(3000000, 0, {last: '2026-06-30'}), '2026H2': tax(4000000, 0, {last: '2026-12-18'})}, why = (more, key = 'vat-2026H2') => at(shop('2027-01-06', {vats, cut: p => p.key === '2026H2', ...more}), key).why, holed = p => (p.key === '2026H2' ? ['2026-10'] : []);
  assert.match(why(), /^지난해 하반기 자료로 계산했습니다\..*습니다\. 아직 장부에 없는 거래가 있어 더 나올 수 있습니다\.$/); assert.match(why({miss: holed}), /습니다\. 10월 자료가 없어 더 나올 수 있습니다\.$/); assert.doesNotMatch(why({miss: holed}) + why({cut: undefined}), /아직 장부에/);
  // 낼 세금이 없다고 말한 뒤에는, 낼 세금이 생길 수 있다고 한다
  assert.equal(why({vats: {'2026H2': tax(100000, 200000, {last: '2026-12-18'})}}), '빼 주는 부가세가 더 많아 낼 세금은 없지만, 신고는 하셔야 합니다. 아직 장부에 없는 거래가 있어 낼 세금이 생길 수 있습니다.');
  assert.equal(why({kinds: 'simple', vats: {'2026Y': tax(300000, 0, {exempt: true, last: '2026-12-18'})}, cut: () => true}, 'vat-2026Y'), '한 해 매출이 4,800만 원에 못 미쳐 낼 세금은 없지만, 신고는 하셔야 합니다. 아직 장부에 없는 거래가 있어 낼 세금이 생길 수 있습니다.');
  // 간이과세자의 7월 신고도 그렇다
  assert.match(at(shop('2026-07-10', {kinds: 'simple', billed: () => true, cut: p => p.key === '2026H1', vats: {'2026H1:part': tax(620000, 0, {last: '2026-06-20'})}}), 'pre-2026-07').why, /1월 신고에서 뺍니다\. 아직 장부에 없는 거래가 있어 더 나올 수 있습니다\.$/);
});

test('올해 문을 연 가게: 열기 전의 것은 서지 않고, 연 날부터의 하루 평균으로 본다', () => {
  const list = shop('2026-12-24', {born: '2026-09', vats: {'2026H2': tax(1150000)}});
  assert.deepEqual(keys(list), ['vat-2026H2', 'pre-2027-04', 'income-2026', 'local-2026', 'vat-2027H1', 'pre-2027-10', 'mid-2027']);
  // 9월 1일부터 115일 동안 1,150,000원이니 하루 10,000원이고, 122일이면 1,220,000원이다
  assert.deepEqual([at(list, 'vat-2026H2').g, at(list, 'pre-2027-04').g], [1220000, 610000]);
  // 문을 연 지 한 달 반이 안 되었으면 어림하지 않는다. 한 해 뒤의 것도 금액 없이 두지 않는다
  const young = shop('2026-10-05', {born: '2026-09', vats: {'2026H2': tax(350000, 0, {last: '2026-10-05'})}}); assert.deepEqual([at(young, 'vat-2026H2').g, 'now' in at(young, 'vat-2026H2')], [null, false]); assert.match(at(young, 'vat-2026H2').why, /^지금까지 들어온 자료로는 350,000원입니다\. 한 달 반치가 모이면 12월 말까지의 금액을 어림합니다\./); assert.equal(at(young, 'pre-2027-04'), undefined);
  assert.equal(growth(tax(0, 0, {last: '2026-08-13'}), {from: '2026-07-01', to: '2026-12-31'}, '2026-08-13'), 0); assert.equal(growth(tax(0, 0, {last: '2026-08-14'}), {from: '2026-07-01', to: '2026-12-31'}, '2026-08-14'), 184 / 45);
  // 드물게 파는 가게의 첫 자료를 앞으로 늘려 보아도, 자료가 걸친 날이 45일은 되어야 한다. 25일 사이의 두 거래로 한 기간을 말하지 않는다
  const two = (first, last) => growth({first, last, on: 2}, {from: '2026-07-01', to: '2026-12-31'}, last); assert.deepEqual([two('2026-12-01', '2026-12-25'), two('2026-11-11', '2026-12-24'), two('2026-11-10', '2026-12-24')], [0, 0, 1 + 7 / 88]);
  // 법인도 첫해에는 중간예납이 없다
  assert.deepEqual(keys(shop('2026-12-24', {corp: true, born: '2026-09'})), ['vat-2026H2', 'corp-2026', 'pre-2027-04', 'corplocal-2026', 'vat-2027H1', 'corpmid-2027', 'pre-2027-10']);
});

test('장부를 해 가운데부터 쓰신 가게: 자료가 온 날부터의 하루 평균으로 보고, 통째로 빠진 달은 세지 않는다', () => {
  const grow = (v, gone, today = '2026-12-24') => growth(v, {from: '2026-07-01', to: '2026-12-31'}, today, '', gone);
  // 11월 1일부터 54일 동안 날마다 판 가게는 남은 7일을 그 54일의 평균으로 본다. 7월 1일부터 센 177일로 나누면 하루 평균이 3분의 1이 되지 않는다
  assert.equal(grow({first: '2026-11-01', last: '2026-12-24', on: 54}), 1 + 7 / 54);
  // 달마다 10일에 한 번 파는 가게의 10월, 11월, 12월은 석 달 치다. 첫 자료와 마지막 자료 사이의 61일이 아니라 91.5일로 본다
  assert.equal(grow({first: '2026-10-10', last: '2026-12-10', on: 3}), 1 + 21 / 91.5);
  // 8월의 자료만 빠졌으면 그 31일을 뺀다. 자료가 10월에 끝났으면 그 뒤의 달은 빠진 것이 아니라 아직 오지 않은 것이다
  assert.deepEqual([grow({last: '2026-12-24'}, ['2026-08']), grow({last: '2026-10-31'}, ['2026-11', '2026-12'])], [1 + 7 / 146, 1 + 61 / 123]);
  const vat = (today, v, gone = []) => at(shop(today, {vats: {'2026H2': v}, miss: p => (p.key === '2026H2' ? gone : [])}), 'vat-2026H2');
  const late = vat('2026-12-24', tax(5400000, 0, {first: '2026-11-01', last: '2026-12-24', on: 54}), ['2026-07', '2026-08', '2026-09', '2026-10']); assert.deepEqual([late.now, Math.abs(late.g - 6100000) <= 1000], [5400000, true]); assert.match(late.why, / 7월부터 10월까지 자료가 없어 더 나올 수 있습니다\.$/);
  // 오늘 하루치만 넣으셨으면 그것으로 반년을 어림하지 않는다
  const one = vat('2026-12-25', tax(100000, 0, {first: '2026-12-25', last: '2026-12-25', on: 1})); assert.deepEqual([one.g, 'now' in one], [null, false]); assert.match(one.why, /^지금까지 들어온 자료로는 100,000원입니다\. 한 달 반치가 모이면/);
});

test('면세사업자는 부가세가 없고 2월에 현황신고를 한다. 신고했다고 적으시면 끝난다', () => {
  const list = shop('2027-01-20', {kinds: 'free'}); assert.deepEqual(list.filter(v => v.date < '2028').map(v => [v.key, v.date, v.act]), [['shop-2026Y', '2027-02-10', 'file'], ['income-2026', '2027-05-31', 'both'], ['local-2026', '2027-05-31', 'both'], ['mid-2027', '2027-11-30', 'pay']]);
  const told = at(shop('2027-02-15', {kinds: 'free', filed: {'2026Y': '2027-02-03'}}), 'shop-2026Y'); assert.deepEqual([told.done, told.filed, told.paid.date, told.late], [true, true, '2027-02-03', undefined]);
  // 사업장 현황신고는 개인사업자가 하는 것이다(소득세법 제78조). 면세하는 일만 하는 법인에게는 세우지 않는다
  assert.deepEqual(keys(shop('2027-01-20', {kinds: 'free', corp: true}).filter(v => v.date < '2028')), ['corp-2026', 'corplocal-2026', 'corpmid-2027']);
  // 지난해 자료가 없으면 기한 뒤에는 내려간다. 이 가게의 일이었는지 알 수 없다
  assert.equal(at(shop('2027-02-15', {kinds: 'free'}), 'shop-2026Y'), undefined);
});

test('낼 돈이 0원인 신고를 놓치면 기한 뒤 넉 달까지 남는다. 통장으로는 하셨는지 볼 수 없다', () => {
  const on = (key, more, days) => days.map(d => at(shop(d, more), key)).map(v => v && [v.g, v.late === true]), had = {'2026Y': tax(0, 0, {last: '2026-12-31'})}, nil = {'2026H2': tax(500000, 900000, {last: '2026-12-31'})};
  assert.deepEqual(on('shop-2026Y', {kinds: 'free', vats: had}, ['2027-02-10', '2027-02-11', '2027-06-10', '2027-06-11']), [[0, false], [0, true], [0, true], undefined]);
  assert.deepEqual(on('vat-2026H2', {vats: nil}, ['2027-01-25', '2027-01-26', '2027-05-25', '2027-05-26']), [[0, false], [0, true], [0, true], undefined]);
  assert.deepEqual(on('income-2026', {income: taxes({2026: {g: 0, local: 0}})}, ['2027-05-31', '2027-06-01', '2027-09-28', '2027-09-29']), [[0, false], [0, true], [0, true], undefined]);
  const told = at(shop('2027-02-20', {vats: nil, paid: {'vat-2026H2': {date: '2027-01-25'}}}), 'vat-2026H2'); assert.deepEqual([told.done, told.late, told.g, 'must' in told], [true, undefined, 0, false]);
});

test('장부에 신고했다고 적으신 것은 낸 것이 아니다. 기한이 지나도 통장에 보이지 않으면 여쭙고, 볼 수 없는 통장이면 믿는다', () => {
  const go = (today, more = {}) => at(shop(today, {vats: {'2026H1': tax(1000000, 0, {last: '2026-06-30'})}, filed: {'2026H1': '2026-07-20'}, payer: true, bank: {from: '2026-01-02', to: today}, ...more}), 'vat-2026H1'), say = v => [v.g, v.done, v.late === true, v.filed, v.paid?.date];
  assert.deepEqual([say(go('2026-07-25')), say(go('2026-07-28'))], [[1000000, false, false, true, undefined], [1000000, false, true, true, undefined]]);
  // 세금을 내신 적이 없는 통장이거나 자료가 그때를 덮지 않으면 기한에 내신 것으로 본다. 기한 날에 받은 파일에는 그날 낸 것이 아직 없을 수 있다
  for (const more of [{payer: false}, {bank: null}, {bank: {from: '2026-07-02', to: '2026-07-28'}}, {bank: {from: '2026-01-02', to: '2026-07-27'}}]) assert.deepEqual(say(go('2026-07-28', more)), [1000000, true, false, true, '2026-07-27'], JSON.stringify(more));
  assert.deepEqual(say(go('2026-07-28', {seen: [line('v', '2026-07-24', 990000, '국세 부가세')]})), [990000, true, false, true, '2026-07-24']);
  // 자료가 끝난 날까지 일부만 나갔으면 나머지는 그 뒤에 내신 것으로 본다. 통장 앞일에서 나머지만 빼도록 통장에서 본 만큼을 남긴다
  const rest = go('2026-07-28', {bank: {from: '2026-01-02', to: '2026-07-24'}, seen: [line('v', '2026-07-24', 200000, '국세 부가세')]}); assert.deepEqual([...say(rest), rest.seen, rest.part], [1000000, true, false, true, '2026-07-27', 200000, undefined]);
  // 금액을 모르면 기한까지는 둔다. 낼 돈이 0원이면 신고로 끝난 일이다
  assert.deepEqual([say(go('2026-07-21', {vats: {}})), say(go('2026-07-28', {vats: {}})), say(go('2026-07-21', {vats: {'2026H1': tax(100000, 900000, {last: '2026-06-30'})}}))], [[null, false, false, true, undefined], [null, true, false, true, '2026-07-20'], [0, true, false, true, '2026-07-20']]);
});

test('12월에 놓친 것은 해가 바뀌어도 두 달까지 남는다. 뗀 세금은 0원이어도 적으실 때까지 남는다', () => {
  // 11월에 뗀 세금과 4대보험료의 기한은 12월 10일이다
  const on = (more, key) => ['2026-12-31', '2027-02-08', '2027-02-09', '2027-12-31'].map(d => at(shop(d, more), key)).map(v => v && [v.date, v.g, v.late]), ins = ['2026-12-10', 480000, true], all = v => [v, v, v, v];
  assert.deepEqual(on({wage: {ins: [{month: '2026-11', g: 480000, done: false}]}}, 'ins-2026-11'), [ins, ins, undefined, undefined]);
  assert.deepEqual(on({pays: [free('2026-11', 30000)]}, 'hold-2026-11'), all(['2026-12-10', 33000, true])); assert.deepEqual(on({wage: {held: [crew('2026-11', 0)]}}, 'hold-2026-11'), all(['2026-12-10', 0, true]));
  // 이미 낸 지난해의 것은 남기지 않는다. 여기에 손으로 적으신 것은 잘못 누르셨을 때 지우시게 두 달까지 남긴다
  assert.equal(at(shop('2027-01-02', {pays: [free('2026-11', 30000, 3000, '2026-12-09')]}), 'hold-2026-11'), undefined);
  assert.deepEqual(['2027-01-02', '2027-02-08', '2027-02-09'].map(d => at(shop(d, {pays: [free('2026-11', 30000)], ...mark('hold-2026-11', '2026-12-09', {free: [30000, 3000]})}), 'hold-2026-11')?.done), [true, true, undefined]);
});

test('내지 않은 서류는 기한 뒤에도 남는다. 달마다 내는 것은 한 달, 한 해의 것은 석 달이다', () => {
  const pays = [free('2026-10', 30000, 3000, '2026-11-09')], sheet = {from: '2026-07', to: '2026-12', daily: false, done: false}, on = (key, more, days) => days.map(d => at(shop(d, more), key)).map(v => v && [v.done, v.late === true]);
  assert.deepEqual(on('paper-2026-10', {pays}, ['2026-11-30', '2026-12-01', '2026-12-30', '2026-12-31']), [[false, false], [false, true], [false, true], undefined]);
  assert.deepEqual(on('slip-2026H2', {wage: {papers: [sheet]}}, ['2027-02-01', '2027-03-03', '2027-03-04']), [[false, false], [false, true], undefined]); assert.deepEqual(on('sheet-2026', {wage: {papers: [sheet]}}, ['2027-03-10', '2027-06-08', '2027-06-09']), [[false, false], [false, true], undefined]);
  // 솔리오에 직원을 적으시기 전에 기한이 지난 서류는 세우지 않는다. 한 해의 지급명세서에는 그 급여도 들어간다
  const before = shop('2027-01-20', {wage: {papers: [{...sheet, before: true}]}}); assert.deepEqual([at(before, 'slip-2026H2'), !!at(before, 'sheet-2026')], [undefined, true]);
  // 하루씩 일한 분의 근로내용 확인신고서도 한 달 동안 남는다. 기한은 급여 갈래가 준 날이다
  assert.deepEqual(on('work-2026-12', {wage: {papers: [{from: '2026-12', to: '2026-12', daily: true, work: true, due: '2027-01-15', done: false}]}}, ['2027-01-15', '2027-01-16', '2027-02-14', '2027-02-15']), [[false, false], [false, true], [false, true], undefined]);
});

test('법인은 날짜만 알리고, 앞 과세기간의 매출이 1억 5천만 원에 못 미칠 때만 고지라고 말한다', () => {
  const list = shop('2026-01-05', {corp: true, vat: p => (p.to < '2026-01-05' ? tax(20000000, 0, {last: p.to}) : null)}).filter(v => v.date < '2027');
  assert.deepEqual(list.map(v => [v.key, v.date, v.name, v.g]), [['vat-2025H2', '2026-01-26', '2025년 하반기 부가세', 20000000], ['corp-2025', '2026-03-31', '2025년 법인세', null], ['pre-2026-04', '2026-04-27', '부가세 예정신고', null], ['corplocal-2025', '2026-04-30', '2025년 법인지방소득세', null], ['vat-2026H1', '2026-07-27', '2026년 상반기 부가세', null], ['corpmid-2026', '2026-08-31', '법인세 중간예납', null], ['pre-2026-10', '2026-10-26', '부가세 예정신고', null]]);
  const small = out => at(shop('2026-01-05', {corp: true, vat: p => (p.to < '2026-01-05' ? tax(out, 0, {last: p.to}) : null)}), 'pre-2026-04'); assert.deepEqual([small(14999999).name, small(14999999).act], ['부가세 예정고지', 'pay']); assert.equal(small(15000000).act, 'both');
  assert.equal(list.some(v => ['income', 'local', 'mid', 'shop'].includes(v.type)), false);
  // 고지로 서 있을 때 적으신 「안 왔어요」와 금액은, 매출 자료가 더 와서 예정신고로 바뀌면 쓰지 않는다. 신고는 고지서와 상관없이 하셔야 한다
  const told = (out, note) => at(shop('2026-10-12', {corp: true, vat: p => (p.to < '2026-10-12' ? tax(out, 0, {last: p.to}) : null), note: {'pre-2026-10': note}}), 'pre-2026-10');
  assert.deepEqual([[14000000, {none: true}], [16000000, {none: true}], [14000000, {g: 700000}], [16000000, {g: 700000}]].map(x => told(...x)).map(v => [v.name, v.done, v.g, v.none === true]), [['부가세 예정고지', true, 0, true], ['부가세 예정신고', false, null, false], ['부가세 예정고지', false, 700000, false], ['부가세 예정신고', false, null, false]]);
  // 고지된 돈은 다음 확정신고에서 빠진다(부가가치세법 제49조 제2항). 금액을 모르거나, 예정신고로 내서 얼마인지 세지 않은 것은 빼지 않았다고 말한다
  const july = (out, note, today = '2026-07-10') => at(shop(today, {corp: true, vats: {'2025H2': tax(out, 0, {last: '2025-12-31'}), '2026H1': tax(6000000, 0, {last: today < '2026-06-30' ? today : '2026-06-30'})}, note: note ? {'pre-2026-04': note} : {}}), 'vat-2026H1');
  assert.deepEqual([july(10000000, {g: 2000000}), july(10000000, {none: true}), july(20000000)].map(v => [v.g, v.why]), [[4000000, '올해 상반기 자료로 계산했습니다. 4월 고지서의 2,000,000원을 뺀 금액입니다.'], [6000000, '올해 상반기 자료로 계산했습니다.'], [6000000, '올해 상반기 자료로 계산했습니다. 예정신고 때 내신 돈은 빼지 않았습니다.']]);
  const april = july(10000000, {g: 2000000}, '2026-04-20'); assert.deepEqual([april.now, april.still], [6000000, 2000000]); assert.match(april.why, / 그 가운데 2,000,000원은 4월에 미리 냅니다\.$/); assert.match(july(10000000, null, '2026-04-20').why, / 4월 고지서에 적힌 금액을 몰라 빼지 않았습니다\.$/);
  // 문을 열기 전 석 달의 예정신고는 없다
  const born = m => keys(shop('2026-12-24', {corp: true, born: m})).filter(k => k.startsWith('pre-2027')); assert.deepEqual([born('2027-03'), born('2027-04'), born('2027-09'), born('2027-10')], [['pre-2027-04', 'pre-2027-10'], ['pre-2027-10'], ['pre-2027-10'], []]);
});

test('종합소득세 갈래가 준 금액을 그대로 말한다. 11월에 낸 돈을 여기서 다시 빼지 않는다', () => {
  // 그 갈래는 5월의 세금에서 11월에 낼 것까지 미리 뺀다(mid). 내년 11월의 것은 올해 세금(all)의 절반이다
  let l = tied('2026-11-10', {years: {2026: year(1250000, 210000, {all: 2600000, mid: 750000})}, mids: {2026: nov(750000)}}); assert.deepEqual(['mid-2026', 'income-2026', 'local-2026', 'mid-2027'].map(k => [at(l, k).g, at(l, k).sure, at(l, k).done]), [[750000, false, false], [1250000, false, false], [210000, false, false], [1300000, false, false]]);
  assert.equal(at(l, 'income-2026').why, '올해 장부로 계산했습니다. 11월에 미리 내는 750,000원을 뺀 금액입니다.'); assert.match(at(l, 'mid-2026').why, /^지난해 종합소득세의 절반을 11월에 미리 냅니다\./); assert.match(at(l, 'mid-2027').why, /^올해 종합소득세의 절반/); assert.equal(at(tied('2026-12-10', {years: {2026: year(2000000, 210000)}}), 'income-2026').why, '올해 장부로 계산했습니다.');
  // 신고하신 금액으로 센 것이면 원 단위로 말한다
  assert.equal(at(tied('2026-11-10', {mids: {2026: nov(750000, {sure: true})}}), 'mid-2026').sure, true);
  // 낸 뒤에는 통장에서 본 날과 금액이 서고, 통장에 없으면 그 갈래에 적으신 금액이 선다. 여기서 떼어 낼 수는 없다
  const paid = {years: {2026: year(1260000, 210000, {mid: 740000})}, mids: {2026: nov(750000, {paid: 740000, done: true})}}, mid = (today, seen = []) => at(tied(today, paid, {seen}), 'mid-2026'), say = v => [v.done, v.bank, v.sure, v.g, v.paid, v.late, v.lock], word = '국세 종합소득세';
  assert.deepEqual(say(mid('2026-12-10', [line('m', '2026-11-27', 740000, word)])), [true, true, true, 740000, {date: '2026-11-27', g: 740000}, undefined, true]); assert.deepEqual(say(mid('2026-12-10')), [true, undefined, true, 740000, {date: '2026-11-30', g: 740000}, undefined, true]); assert.equal(mid('2026-11-20').paid.date, '2026-11-20', '아직 기한 전이면 오늘까지 내신 것이다');
  assert.equal(at(tied('2026-12-10', paid), 'income-2026').why, '올해 장부로 계산했습니다. 11월에 미리 낸 740,000원을 뺀 금액입니다.');
  // 두 번에 나눠 내셨어도 낸 금액은 그 갈래가 5월의 세금에서 뺀 금액이다
  const twice = mid('2026-12-10', [line('m', '2026-11-20', 400000, word), line('n', '2026-11-27', 340000, word)]); assert.deepEqual([twice.bank, twice.paid, twice.ids], [true, {date: '2026-11-27', g: 740000}, ['m', 'n']]);
  // 냈다고 금액만 적으셨으면 낸 날은 모른다(undated). 「국세」라고만 적힌 줄은 그 금액과 같을 때만 그 돈이다. 카드로 내시고 다른 국세를 이체하셨을 수 있다
  const card = {years: {2026: year(1000000, 0, {mid: 1500000})}, mids: {2026: nov(1500000, {paid: 1500000, done: true})}}, state = g => { const v = at(tied('2026-12-10', card, {seen: [line('m', '2026-11-25', g, '국세')]}), 'mid-2026'); return [v.done, v.g, v.bank, v.seen, v.undated, v.paid.date]; };
  assert.deepEqual([state(1000000), state(1500000), state(1499100)], [[true, 1500000, undefined, undefined, true, '2026-11-30'], [true, 1500000, true, undefined, undefined, '2026-11-25'], [true, 1500000, true, undefined, undefined, '2026-11-25']]);
  // 금액을 적지 않고 냈다고만 하셨으면 그 갈래가 예상 금액을 준다. 정해진 금액처럼 말하지 않는다
  const only = {years: {2026: year(1000000, 0, {mid: 1500000})}, mids: {2026: nov(1500000, {paid: 1500000, done: true, guess: true})}}, rough = tied('2026-12-10', only); assert.deepEqual([at(rough, 'mid-2026')].map(v => [v.done, v.g, v.sure, v.undated]), [[true, 1500000, false, true]]);
  assert.equal(at(rough, 'income-2026').why, '올해 장부로 계산했습니다. 11월에 내신 중간예납은 예상 금액 1,500,000원으로 뺐습니다.'); assert.deepEqual([at(tied('2026-12-10', only, {seen: [line('m', '2026-11-25', 1500000, '국세')]}), 'mid-2026')].map(v => [v.bank, v.sure, v.paid.date]), [[true, true, '2026-11-25']]);
  // 지난해 11월에 낸 줄은 올해의 것이 아니다
  const last = at(tied('2026-11-25', {mids: {2025: nov(1000000, {sure: true, paid: 1000000, done: true}), 2026: nov(800000, {sure: true, paid: 800000, done: true})}, pres: [{v: 'pre', date: '2025-11-20', g: 1000000}]}, {seen: [line('a', '2025-11-20', 1000000, '홈택스국세')]}), 'mid-2026'); assert.deepEqual([last.done, last.bank, last.undated, last.paid], [true, undefined, true, {date: '2026-11-25', g: 800000}]);
  // 낸 금액을 0원이라고 적으셨으면 낼 것이 없었던 것이다
  assert.equal(at(tied('2026-12-10', {mids: {2026: nov(750000, {done: true})}}), 'mid-2026'), undefined);
  // 미리 낸 세금이 더 많으면 신고하셔야 돌려받는다. 성실신고확인을 받는 가게의 기한은 6월 말이다
  l = tied('2027-04-01', {years: {2026: year(-300000, 30000)}}); assert.deepEqual([at(l, 'income-2026').g, at(l, 'income-2026').why, at(l, 'local-2026').g], [0, '미리 내신 세금이 더 많습니다. 신고하셔야 돌려받습니다.', 30000]);
  // 아직 끝나지 않은 해는 더 버시면 달라지므로 지금까지의 장부로 말한다
  assert.deepEqual(['2026-12-31', '2027-01-01'].map(d => at(tied(d, {years: {2026: year(0, 0)}}), 'income-2026').why), ['지금까지의 장부로는 낼 세금이 없습니다. 신고는 하셔야 합니다.', '더 낼 세금은 없지만, 신고는 하셔야 합니다.']);
  l = tied('2027-04-01', {years: {2026: year(9000000, 900000, {careful: true})}}); assert.deepEqual(['income-2026', 'local-2026'].map(k => [at(l, k).date, /6월까지입니다\.$/.test(at(l, k).why)]), [['2027-06-30', true], ['2027-06-30', true]]);
});

test('11월에 걷지 않는 것과 모르는 것을 가른다', () => {
  const mid = (today, v, more, key = 'mid-2026') => at(tied(today, v, more), key), none = {mids: {2026: nov(0)}}, holes = {whole: () => false};
  // 지난해의 자료가 다 있는데 절반이 50만 원에 못 미치면 고지서가 오지 않는다. 빠진 달이 있으면 모르는 것이다. 신고하신 금액으로 센 0원은 믿는다
  assert.equal(mid('2026-11-10', none), undefined); assert.deepEqual([mid('2026-11-10', none, holes).g, mid('2026-11-10', none, holes).done], [null, false]); assert.equal(mid('2026-11-10', {mids: {2026: nov(0, {sure: true})}}, holes), undefined); assert.equal(mid('2026-11-10', {}).g, null, '지난해를 모르면 날짜만 세운다');
  const next = (all, more) => mid('2026-11-10', {years: {2026: year(100000, 0, {all})}}, more, 'mid-2027'); assert.deepEqual([next(999999), next(1000000), next(999999, holes)].map(v => v.g), [null, 500000, null], '올해가 끝나기 전에는 남은 날에 더 버실 수 있어 없다고 하지 않는다');
  const after = more => at(tied('2027-01-10', {year: '2027', years: {2026: year(100000, 0, {all: 999999})}}, more), 'mid-2027'); assert.deepEqual([after(), after(holes).g], [undefined, null], '한 해가 끝나고 자료가 다 있으면 고지서가 오지 않는다고 본다');
  // 지난해를 몰라 얼마를 낼지 못 세어도, 낸 것은 낸 금액으로 남는다. 덜 걷는다고 보았는데 내셨으면 그것도 남는다
  assert.deepEqual([null, 0].map(g => mid('2026-12-10', {mids: {2026: nov(g, {paid: 740000, done: true})}})).map(v => [v.g, v.done]), [[740000, true], [740000, true]]);
  assert.match(mid('2026-11-10', {mids: {2026: nov(750000)}}, holes).why, /고지서가 옵니다\. 지난해 자료가 다 들어 있지 않아 더 나올 수 있습니다\.$/);
  // 그 갈래가 서지 않았으면 날짜만 세우고, 고지서의 금액은 여기서 적으신다
  const alone = shop('2026-11-10'); assert.deepEqual(['mid-2026', 'income-2026', 'local-2026'].map(k => [at(alone, k).g, at(alone, k).lock]), [[null, undefined], [null, undefined], [null, undefined]]); assert.equal(at(alone, 'income-2026').why, '올해 번 돈으로 정해집니다.'); assert.deepEqual([at(shop('2026-11-10', {note: {'mid-2026': {g: 720000}}}), 'mid-2026').g, readIncome(undefined), readIncome(null)], [720000, null, null]);
});

test('11월에 「국세」라고만 적혀 나간 돈은 종합소득세 갈래에서 고르신 대로 본다', () => {
  const on = (v, g = 740000, date = '2026-11-27') => tied('2026-12-10', {years: {2026: year(2000000, 0, {mid: v === 'pre' ? g : 0})}, mids: {2026: nov(750000, v === 'pre' ? {paid: g, done: true} : {})}, pres: v === null ? [] : [{v, date, g}]}, {seen: [line('a', date, g, '국세')]}), say = l => [at(l, 'mid-2026').done, at(l, 'mid-2026').bank, at(l, 'mid-2026').late, at(l, 'mid-2026').g, at(l, 'income-2026').why];
  // 고르시기 전에는 낸 것으로 보지 않는다. 종합소득세 갈래도 5월의 금액에서 아직 빼지 않았다. 그 돈이 무엇이었는지 여쭙고 있다고만 말한다
  assert.deepEqual(say(on('')), [false, undefined, true, 750000, '올해 장부로 계산했습니다. 11월에 내신 국세가 종합소득세였는지 「종합소득세」에서 골라 주시면 그만큼 뺍니다.']); assert.deepEqual([at(on(''), 'mid-2026').ask, at(on(''), 'mid-2026').why], [{date: '2026-11-27', g: 740000}, '11월 27일에 나간 국세 740,000원이 중간예납이었는지 「종합소득세」에서 골라 주세요. 고르실 때까지는 아직 낼 돈으로 둡니다.']);
  const nov27 = more => at(tied('2026-12-10', {mids: {2026: nov(750000)}, pres: ['2026-11-20', '2026-11-27'].map(date => ({v: '', date, g: 370000}))}, {seen: [line('a', '2026-11-20', 370000, '국세'), line('b', '2026-11-27', 370000, '국세')], ...more}), 'mid-2026'); assert.match(nov27().why, /^11월 27일까지 나간 국세 740,000원이/);
  // 냈다고 적어 두신 것이 있으면 다시 여쭙지 않는다
  const told = nov27({paid: {'mid-2026': {date: '2026-11-20', g: 740000}}}); assert.deepEqual([told.done, told.g, told.ask], [true, 740000, undefined]);
  assert.deepEqual(say(on('pre')), [true, true, undefined, 740000, '올해 장부로 계산했습니다. 11월에 미리 낸 740,000원을 뺀 금액입니다.']); assert.deepEqual(say(on('other')), [false, undefined, true, 750000, '올해 장부로 계산했습니다. 11월에 낸 중간예납은 보이지 않아 빼지 않았습니다.']);
  // 해가 바뀌어도 5월에 신고하실 때까지는 11월의 줄이 남아, 내셨으면 그때 낸 금액을 적으실 수 있다
  const spring = more => at(tied('2027-03-10', {years: {2026: year(2000000, 0)}, mids: {2026: nov(750000)}, ...more}), 'mid-2026'); assert.deepEqual([spring().g, spring().late, spring().name], [750000, true, '2026년 종합소득세 중간예납']); assert.equal(spring({mids: {2026: nov(750000, {paid: 740000, done: true})}}), undefined); assert.equal(spring({year: '2027', last: {year: '2026', on: '2027-03-05'}, years: {2026: year(2000000, 0, {filed: true})}}), undefined);
  // 고지서가 오지 않았다고 하신 것도 남아, 잘못 누르셨으면 되돌리실 수 있다
  const none = at(tied('2027-03-10', {years: {2026: year(2000000, 0)}, mids: {2026: nov(750000)}}, {note: {'mid-2026': {none: true}}}), 'mid-2026'); assert.deepEqual([none.none, none.done, none.g, none.late], [true, true, 0, undefined]);
  // 줄여서 신고하고 내셨어도 고르신 줄이 그 돈이다
  assert.deepEqual(say(on('pre', 200000)).slice(0, 4), [true, true, undefined, 200000]);
  // 그 갈래가 세지도 여쭙지도 않은 줄로 냈다고 하지 않는다. 그러면 5월의 금액에서는 빠지지 않았는데 냈다고만 말하게 된다
  assert.deepEqual(say(on(null, 740000, '2026-12-03')), [false, undefined, true, 750000, '올해 장부로 계산했습니다. 11월에 낸 중간예납은 보이지 않아 빼지 않았습니다.']);
});

test('종합소득세를 신고했다고 적으신 것은 낸 것이 아니다. 기한이 지나면 통장에서 낸 것을 찾는다', () => {
  const last = {year: '2026', on: '2027-05-20'}, told = {year: '2027', last, years: {2026: year(1250000, 210000, {filed: true})}}, watched = {payer: true, bank: {from: '2026-01-02', to: '2027-06-09'}}, two = l => ['income-2026', 'local-2026'].map(k => at(l, k));
  const on = (today, more = {}, v = told) => two(tied(today, v, more)).map(v => [v.g, v.done, v.late === true, v.filed === true, v.paid?.date]);
  assert.deepEqual(on('2027-05-25'), [[1250000, false, false, true, undefined], [210000, false, false, true, undefined]], '기한까지는 아직 낼 돈이다'); assert.deepEqual(two(tied('2027-05-25', told)).map(v => [v.sure, v.why]), [[true, '신고했다고 적으신 금액입니다.'], [true, '신고했다고 적으신 금액입니다. 소득세와 따로 위택스에서 냅니다.']]);
  assert.deepEqual(on('2027-06-10'), [[1250000, true, false, true, '2027-05-31'], [210000, true, false, true, '2027-05-31']], '볼 수 없는 통장이면 믿는다'); assert.deepEqual(on('2027-06-10', watched), [[1250000, false, true, true, undefined], [210000, false, true, true, undefined]]);
  assert.deepEqual(on('2027-07-15', {...watched, seen: [line('a', '2027-05-28', 1250000, '국세'), line('b', '2027-05-28', 210000, '지방세')]}), [[1250000, true, false, true, '2027-05-28'], [210000, true, false, true, '2027-05-28']]);
  assert.deepEqual(on('2027-05-25', {}, {...told, years: {2026: year(-30000, 0, {filed: true})}}), [[0, true, false, true, '2027-05-20'], [0, true, false, true, '2027-05-20']], '낼 돈이 없으면 신고로 끝난다');
  // 금액을 적지 않고 신고했다고만 하셨으면 예상 금액이다
  assert.deepEqual(two(tied('2027-05-25', {...told, years: {2026: year(1250000, 210000, {filed: true, guess: true})}})).map(v => [v.sure, v.why]), [[false, '신고했다고 적으셨습니다. 금액은 장부로 계산한 예상입니다.'], [false, '신고했다고 적으셨습니다. 금액은 장부로 계산한 예상입니다. 소득세와 따로 위택스에서 냅니다.']]);
  // 신고하셨는지 모르는 지난 5월의 것은 여름이 지나도 남는다
  assert.deepEqual(on('2027-09-10', {}, {year: '2027', years: {2026: year(1250000, 210000)}}), [[1250000, false, true, false, undefined], [210000, false, true, false, undefined]]);
  // 그해의 자료가 빠져 있으면 이 장부를 쓰시기 전의 일일 수 있어 여쭙지 않는다. 통장에 낸 것이 보이면 낸 것으로 선다
  const old = seen => tied('2027-09-10', {year: '2027', years: {2026: year(1250000, 210000)}}, {whole: () => false, seen}); assert.deepEqual(two(old([])), [undefined, undefined]); assert.deepEqual([at(old([line('a', '2027-05-28', 3000000, '종합소득세')]), 'income-2026').done, at(old([line('a', '2027-05-28', 3000000, '종합소득세')]), 'income-2026').g], [true, 3000000]);
});

test('기한이 지나 종합소득세의 예상이 두 배로 뛰어도, 5월에 다 내신 것을 모자란다고 하지 않는다', () => {
  // 세금의 절반을 감면받는 가게다. 기한이 지나면 감면이 빠지고 가산세가 붙어, 신고하셨다고 적지 않으신 동안 예상이 712,850원에서 1,655,140원이 된다
  const of = (due, local, a, b) => ({year: '2027', years: {2026: year(due, local, {timely: {due: a, local: b}})}}), half = of(1655140, 165510, 712850, 71280), say = (v, ...seen) => ['income-2026', 'local-2026'].map(k => at(tied('2027-06-05', v, {seen}), k)).map(d => [d.g, d.done, d.late === true, d.part?.g]);
  for (const [a, b] of [['국세 종합소득세', '지방소득세'], ['국세', '지방세']]) assert.deepEqual(say(half, line('a', '2027-05-28', 712850, a), line('b', '2027-05-28', 71280, b)), [[712850, true, false, undefined], [71280, true, false, undefined]], a);
  // 아직 내지 않으셨으면 「종합소득세」의 판과 같은 금액이고, 늦게 신고하시며 가산세까지 내신 것도 맞춘다
  assert.deepEqual(say(half), [[1655140, false, true, undefined], [165510, false, true, undefined]]); assert.deepEqual(say(half, line('a', '2027-06-03', 1655140, '국세'), line('b', '2027-06-03', 165510, '지방세')), [[1655140, true, false, undefined], [165510, true, false, undefined]]);
  // 일부만 내셨으면 나머지는 제때의 금액에서 센다
  assert.deepEqual(say(half, line('a', '2027-05-28', 200000, '국세 종합소득세'))[0], [512850, false, true, 200000]);
  // 제때 신고하셨으면 낼 세금이 없던 해에는, 늦게 내신 것만 맞춘다
  const none = of(310000, 31000, 0, 0); assert.deepEqual([say(none)[0], say(none, line('a', '2027-06-03', 310000, '국세'))[0], say(none, line('a', '2027-05-28', 60000, '국세'))[0]], [[310000, false, true, undefined], [310000, true, false, undefined], [310000, false, true, undefined]]);
  // 그해의 자료가 빠진 채 다음 해로 넘어가면 냈는지 여쭙지 않지만, 5월에 내신 것은 「국세」라고만 적혔어도 그대로 남는다
  const autumn = (...seen) => ['income-2026', 'local-2026'].map(k => at(tied('2027-09-10', half, {whole: () => false, seen}), k)).map(d => d && [d.g, d.done, d.paid.date]); assert.deepEqual(autumn(), [undefined, undefined]); assert.deepEqual(autumn(line('a', '2027-05-28', 712850, '국세'), line('b', '2027-05-28', 71280, '지방세')), [[712850, true, '2027-05-28'], [71280, true, '2027-05-28']]);
});

test('뗀 세금: 같은 달의 직원과 프리랜서는 신고서 한 장이라 한 줄이다. 반기마다 내면 7월과 1월이다', () => {
  const pays = [free('2026-11', 30000, 3000, '2026-12-08'), free('2026-12', 60000)], held = [crew('2026-11', 40000)], hold = (more, today = '2026-12-24') => shop(today, {pays, wage: {held}, ...more}).filter(v => v.type === 'hold').map(v => [v.key, v.date, v.g, v.done]);
  assert.deepEqual(hold(), [['hold-2026-11', '2026-12-10', 44000, false], ['hold-2026-12', '2027-01-11', 66000, false]], '냈다고 적으신 프리랜서의 몫은 다시 낼 돈이 아니다'); assert.deepEqual(hold({wage: {held: [crew('2026-11', 40000, 4000, '2026-12-10')]}})[0], ['hold-2026-11', '2026-12-10', 77000, true]);
  assert.deepEqual(hold({half: [{from: '2026-07', on: true}]}), [['hold-2026H2', '2027-01-11', 110000, false]]); assert.deepEqual(hold({half: [{from: '2027-01', on: true}]}).map(v => v[0]), ['hold-2026-11', 'hold-2026-12'], '승인받은 달부터 반기로 센다'); const turns = [{from: '2026-01', on: true}, {from: '2026-07', on: false}]; assert.deepEqual([...['2025-12', '2026-01', '2026-06', '2026-07'].map(m => halved(turns, m)), halved(undefined, '2026-01')], [false, true, true, false, false]); assert.deepEqual(['2026-06', '2026-07', '2027-12'].map(halfOf), ['2026H1', '2026H2', '2027H2']);
  // 원 단위까지 같은 소득세와 지방소득세가 둘 다 보여야 냈다고 한다
  const two = [line('a', '2026-12-10', 70000, '국세 원천세'), line('b', '2026-12-10', 7000, '지방소득세')]; assert.equal(hold({seen: two})[0][3], true); assert.equal(hold({seen: two.slice(0, 1)})[0][3], false); assert.equal(hold({seen: [two[0], {...two[1], g: 7010}]})[0][3], false);
  // 떼지 않은 달도 신고는 한다. 직원만 있든 프리랜서만 있든 둘 다 있든 여기의 한 줄이다. 한쪽을 적으셨으면 같은 신고서라 다른 쪽도 끝난 것이다
  const none = (held, pays) => shop('2026-12-05', {pays, wage: {held}}).filter(v => v.type === 'hold').map(v => [v.key, v.g, v.done, v.staff, v.why]), said = '신고했다고 적어 주셨습니다.', word = '낼 세금은 없지만, 홈택스에 신고는 하셔야 합니다.', [c, f] = [crew('2026-11', 0), free('2026-11', 0)];
  assert.deepEqual([[[c], []], [[], [f]], [[c], [f]], [[crew('2026-11', 0, 0, '2026-12-04')], [f]]].map(x => none(...x)), [[['hold-2026-11', 0, false, undefined, word]], [['hold-2026-11', 0, false, undefined, word]], [['hold-2026-11', 0, false, undefined, word]], [['hold-2026-11', 0, true, undefined, said]]]); assert.deepEqual(none([crew('2026-11', 50000)], [f])[0].slice(0, 3), ['hold-2026-11', 55000, false]);
});

test('뗀 세금을 적으신 뒤에 달라지면 고쳐 신고하실 때까지 다시 선다', () => {
  // 4월에 프리랜서에게 주시며 떼신 세금이고 기한은 5월 11일이다
  const april = (a, was, more = {}) => at(shop('2026-05-10', {pays: a === null ? [] : [free('2026-04', a)], ...(was === null ? {} : mark('hold-2026-04', '2026-05-08', {free: [was, was / 10]}, more))}), 'hold-2026-04'), say = v => v && [v.g, v.done, v.hold?.state, v.paid], paid = g => ({date: '2026-05-08', g});
  assert.deepEqual([say(april(0, 0)), say(april(30000, 30000))], [[0, true, undefined, paid(0)], [33000, true, undefined, paid(33000)]]);
  // 0원으로 신고하신 뒤에 세금이 생겼거나, 더 늘었거나, 줄었다. 더 낼 돈만 낼 돈이고, 줄었으면 낼 돈은 없지만 신고는 고쳐야 한다
  assert.deepEqual([april(30000, 0), april(50000, 30000), april(20000, 30000)].map(say), [[33000, false, 'fix', undefined], [22000, false, 'fix', undefined], [0, false, 'fix', undefined]]);
  assert.equal(april(50000, 30000).why, '적으신 뒤에 보수가 바뀌었습니다. 뗀 세금이 33,000원에서 55,000원으로 달라졌습니다. 홈택스에서 고쳐 신고해 주세요.'); assert.deepEqual([april(50000, 30000), april(30000, 30000), april(30000, null)].map(v => v.marked), [true, true, false]);
  // 그달에 보낸 것을 모두 거두셨으면 빈 달로 한 번 선다. 고쳐 신고했다고 적으시면 끝난다. 예전 줄에 적으신 것도 같다
  const gone = april(null, 30000); assert.deepEqual([gone.g, gone.done, gone.hold.state, gone.why], [0, false, 'gone', '신고했다고 적으신 보수를 모두 거두셨습니다. 홈택스에서 신고를 고쳐 주세요.']); assert.equal(at(shop('2026-05-10', {paid: {'hold-2026-04': {date: '2026-05-10', g: 0, by: {}, past: [{date: '2026-05-08', by: {free: [30000, 3000]}}]}}}), 'hold-2026-04'), undefined);
  assert.equal(at(shop('2026-05-10', {wage: {held: [{who: 'crew', month: '2026-04', n: 0, pay: 0, a: 0, b: 0, rows: [], said: {a: 50000, b: 5000, at: '2026-05-08'}}]}}), 'hold-2026-04').hold.state, 'gone');
  // 고쳐 신고하고 적으셨으면 다시 끝난 것이다
  assert.deepEqual(say(april(50000, 50000, {past: [{date: '2026-05-02', by: {free: [30000, 3000]}}]})), [55000, true, undefined, paid(55000)]);
});

test('급여 갈래가 멈춰 값이 없는 동안에는, 냈다고 적으신 직원의 몫을 거두신 것으로 보지 않는다', () => {
  const on = wage => at(shop('2027-01-12', {wage, pays: [free('2026-12', 30000)], ...mark('hold-2026-12', '2027-01-05', {crew: [50000, 5000], free: [30000, 3000]})}), 'hold-2026-12'), none = {held: [], ins: [], papers: []}; assert.deepEqual([on({...none, lost: true}), on(none)].map(v => [v.done, v.g, v.hold?.state]), [[true, 88000, undefined], [false, 0, 'fix']]);
});

test('뗀 세금은 홈택스와 위택스에서 따로 낸다. 하나만 나간 것이 보이면 다른 하나만 낼 돈이다', () => {
  // 10월에 프리랜서에게 1,000,000원을 주시며 소득세 30,000원과 지방소득세 3,000원을 떼셨다. rests: 통장에 아직 안 보인 몫이라 통장 앞일이 뺄 돈이다
  const hold = (seen, more = {}) => at(shop('2026-11-07', {pays: [free('2026-10', 30000)], seen, ...more}), 'hold-2026-10'), nation = line('a', '2026-11-06', 30000, '국세 원천세'), town = line('b', '2026-11-07', 3000, '지방세 특별징수');
  assert.deepEqual([[nation], [town]].map(l => hold(l)).map(v => [v.g, v.done, v.part, v.hold.owe, v.rests, v.why]), [
    [3000, false, {date: '2026-11-06', g: 30000}, [0, 3000], [{done: false, date: '2026-11-10', g: 3000}], '11월 6일에 30,000원이 나간 것을 보았습니다. 프리랜서에게 주실 때 떼어 둔 지방소득세가 남았습니다.'],
    [30000, false, {date: '2026-11-07', g: 3000}, [30000, 0], [{done: false, date: '2026-11-10', g: 30000}], '11월 7일에 3,000원이 나간 것을 보았습니다. 프리랜서에게 주실 때 떼어 둔 소득세가 남았습니다.']]);
  assert.deepEqual([hold([nation, town]).done, hold([nation, town]).paid, hold([nation, town]).rests], [true, {date: '2026-11-07', g: 33000}, []]);
  // 위택스로 낸 돈은 소득세가 아니고, 홈택스로 낸 돈은 지방소득세가 아니다
  assert.deepEqual([{...nation, word: '위택스'}, {...town, word: '국세 원천세'}].map(l => hold([l]).part), [undefined, undefined]);
  // 세무사 사무실에 맡기셔서 두 세금이 「원천세」 한 줄로 나갔다. 홈택스나 위택스로 낸 줄이면 한쪽의 것이다
  const sum = word => { const v = hold([line('t', '2026-11-06', 33000, word)]); return [v.done, v.bank, v.g, v.rests]; }, left = [{done: false, date: '2026-11-10', g: 33000}]; assert.deepEqual(['원천세', '세무사 원천세', '국세 원천세', '위택스 원천세'].map(sum), [[true, true, 33000, []], [true, true, 33000, []], [false, undefined, 33000, left], [false, undefined, 33000, left]]);
  // 직원의 것과 프리랜서의 것을 따로 내시고 둘 다 냈다고 적으셨어도, 저마다 통장에서 찾는다. 그래야 자료에 이미 보인 돈을 통장 앞일에서 또 빼지 않는다
  const both = {wage: {held: [crew('2026-10', 500000, 50000, '2026-11-10')]}, pays: [free('2026-10', 30000, 3000, '2026-11-05')]}, sep = [line('a', '2026-11-05', 30000, '홈택스국세'), line('b', '2026-11-05', 3000, '위택스지방세')], rest = [line('c', '2026-11-10', 500000, '홈택스국세'), line('d', '2026-11-10', 50000, '위택스지방세')];
  const own = at(shop('2026-11-10', {...both, seen: sep}), 'hold-2026-10'); assert.deepEqual([own.done, own.g, own.bank, own.rests], [true, 583000, undefined, [{done: true, date: '2026-11-10', g: 550000}]]);
  const four = reckonOf({today: '2026-11-20', kinds: 'normal', vat: () => null, miss: () => [], ...both, seen: [...sep, ...rest]}); assert.deepEqual([[...four.held].sort(), at(four.dues, 'hold-2026-10').bank], [['a', 'b', 'c', 'd'], true]);
  // 금액이 같은 두 몫 가운데 하나만 냈다고 적으셨으면, 통장의 줄은 그 몫의 것이다. 아직 안 낸 몫은 그대로 낼 돈이다
  const same = at(shop('2026-11-12', {wage: {held: [crew('2026-10', 30000, 3000, '2026-11-06')]}, pays: [free('2026-10', 30000)], seen: [line('a', '2026-11-06', 30000, '홈택스국세'), line('b', '2026-11-06', 3000, '위택스지방세')]}), 'hold-2026-10'); assert.deepEqual([same.done, same.g, same.rests], [false, 33000, [{done: false, date: '2026-11-10', g: 33000}]]);
  // 지방소득세만 금액이 같을 때도 그렇다. 강사의 51,700원을 내셨다고 적으신 뒤에 소득세가 47,060원인 직원을 적으셨다
  const twin = at(shop('2026-11-12', {wage: {held: [crew('2026-10', 47060, 4700)]}, pays: [free('2026-10', 47000)], ...mark('hold-2026-10', '2026-11-06', {free: [47000, 4700]}), seen: [line('a', '2026-11-06', 47000, '홈택스국세'), line('b', '2026-11-06', 4700, '위택스지방세')]}), 'hold-2026-10'); assert.deepEqual([twin.g, twin.part, twin.rests], [51760, undefined, [{done: false, date: '2026-11-10', g: 51760}]]);
  // 다 냈다고 적으셨는데 소득세만 보이면, 아직 안 보인 지방소득세만 통장 앞일에서 뺀다
  const all = hold([nation], mark('hold-2026-10', '2026-11-07', {free: [30000, 3000]})); assert.deepEqual([all.g, all.done, all.part, all.rests], [33000, true, undefined, [{done: true, date: '2026-11-07', g: 3000}]]);
});

test('신고하신 금액이나 고지서의 금액은 다 차야 낸 것이다', () => {
  assert.deepEqual([filled(1000, 500, false), filled(1000, 499, false), filled(1000000, 999000, true), filled(1000000, 998999, true), filled(500, 250, true), filled(500, 249, true)], [true, false, true, false, true, false], '끝자리를 버린 1천 원까지는 봐준다');
  // 1,200만 원이라고 신고하시고 600만 원만 나갔으면 600만 원이 남았다. 종합소득세 갈래의 판과 같은 금액을 말한다
  const may = (g, more = {}, word = '국세 종합소득세') => at(tied('2027-06-10', {year: '2027', last: {year: '2026', on: '2027-05-20'}, years: {2026: year(12000000, 1200000, {filed: true, ...more})}}, {payer: true, bank: {from: '2026-01-02', to: '2027-06-09'}, seen: [line('a', '2027-05-28', g, word)]}), 'income-2026');
  const half = may(6000000); assert.deepEqual([half.g, half.done, half.late, half.sure, half.part, half.why], [6000000, false, true, true, {date: '2027-05-28', g: 6000000}, '5월 28일에 6,000,000원이 나간 것을 보았습니다. 신고하신 12,000,000원에 못 미쳐 나머지를 아직 낼 돈으로 둡니다.']);
  assert.deepEqual([may(11999100), may(6000000, {guess: true})].map(v => [v.done, v.g]), [[true, 11999100], [true, 6000000]], '예상한 금액이면 반이 넘었을 때 다 낸 것으로 본다');
  // 나눠 낸다고 적힌 것이 하나뿐이면 예상의 반이 넘어도 나머지가 남은 것이다. 두 달 안에 나머지가 나가면 다 낸 것이다
  assert.deepEqual(['국세 종합소득세 1차 분납', '국세 종합소득세 분할납부'].map(w => may(6000000, {guess: true}, w)).map(v => [v.done, v.g]), [[false, 6000000], [false, 6000000]]);
  const split = at(tied('2027-08-10', {year: '2027', last: {year: '2026', on: '2027-05-20'}, years: {2026: year(12000000, 1200000, {filed: true, guess: true})}}, {payer: true, bank: {from: '2026-01-02', to: '2027-08-09'}, seen: [line('a', '2027-05-28', 6000000, '국세 종합소득세 1차 분납'), line('b', '2027-07-30', 6000000, '국세 종합소득세 2차 분납')]}), 'income-2026'); assert.deepEqual([split.done, split.g, split.paid, split.ids], [true, 12000000, {date: '2027-07-30', g: 12000000}, ['a', 'b']]);
  // 내셨다고 금액까지 적으신 것도 같다. 통장에서 나간 만큼만 적어 두고, 적으신 금액을 통장의 것으로 바꾸지 않는다
  const vat = paid => at(shop('2027-01-20', {vats: {'2026H2': tax(1000000, 0, {last: '2026-12-31'})}, seen: [line('a', '2027-01-12', 600000, '국세 부가세')], paid: {'vat-2026H2': {date: '2027-01-19', ...paid}}}), 'vat-2026H2'); assert.deepEqual([vat({g: 1000000}), vat({g: 1000000, guess: true})].map(v => [v.g, v.done, v.bank, v.seen]), [[1000000, true, undefined, 600000], [600000, true, true, undefined]]);
});

test('1천만 원이 넘는 종합소득세를 두 번에 나눠 내시면, 나머지는 두 달 뒤까지 낼 돈이고 둘째까지 내시면 끝난다', () => {
  // 소득세 1,800만 원과 지방소득세 180만 원이면 5월 31일까지 1천만 원과 100만 원을, 나머지를 7월 31일까지 낸다. 2027년 7월 31일은 토요일이라 8월 2일까지다
  const of = (due, local, more = {}) => ({year: '2027', ...(more.filed === false ? {} : {last: {year: '2026', on: '2027-05-20'}}), years: {2026: year(due, local, {filed: true, ...more})}});
  const both = (today, v, seen, more = {}) => { const l = tied(today, v, {payer: true, bank: {from: '2026-01-02', to: shift(today, -1)}, seen, ...more}); return ['income-2026', 'local-2026'].map(k => at(l, k)); }, say = (...a) => both(...a).map(d => [d.date, d.g, d.done ? '냄' : d.late ? '늦음' : '남음']), one = (v, g, day = '2027-05-28') => say('2027-06-20', v, [line('a', day, g, '국세 종합소득세')])[0];
  const first = [line('a', '2027-05-28', 10000000, '국세 종합소득세'), line('b', '2027-05-28', 1000000, '지방소득세')], second = [line('c', '2027-07-28', 8000000, '국세 종합소득세'), line('d', '2027-07-28', 800000, '지방소득세')], left = [['2027-08-02', 8000000, '남음'], ['2027-08-02', 800000, '남음']], whole = [['2027-05-31', 18000000, '냄'], ['2027-05-31', 1800000, '냄']];
  // 신고하신 금액을 적으셨어도, 신고했다고만 하셨어도, 아무 말씀이 없으셨어도 같다. 꼭 1천만 원이 나갔으면 예상의 반이 넘어도 다 내신 것이 아니다
  const told = of(18000000, 1800000), guessed = of(18000000, 1800000, {guess: true}), silent = of(21000000, 2100000, {filed: false, timely: {due: 18000000, local: 1800000}});
  for (const v of [told, guessed, silent]) { assert.deepEqual(say('2027-06-10', v, first), left); assert.deepEqual(say('2027-08-01', v, [...first, ...second]), whole); for (const more of [{}, {bank: {from: '2026-01-02', to: '2027-07-20'}}]) assert.deepEqual(say('2027-08-10', v, first, more), left.map(([d, g]) => [d, g, '늦음']), '두 달이 지나도 보이지 않으면 기한이 지난 것이다. 그날의 자료가 아직 없어도, 5월에 신고하셨다는 말로 나머지까지 내셨다고 보지 않는다'); }
  assert.deepEqual(both('2027-06-10', told, first).map(d => [d.why, d.part, d.was, d.maybe]), [['10,000,000', 10000000, '18,000,000'], ['1,000,000', 1000000, '1,800,000']].map(([a, g, all]) => [`5월 28일에 ${a}원이 나간 것을 보았습니다. 신고하신 ${all}원의 나머지는 8월 2일까지 내시면 됩니다.`, {date: '2027-05-28', g}, '2027-05-31', undefined])); assert.match(both('2027-06-10', silent, first)[0].why, /예상한 18,000,000원의 나머지는 8월 2일까지/);
  // 2천만 원이 넘으면 절반까지 먼저 낸다. 그보다 적게 내셨거나 1천만 원이 넘지 않으면 나눠 낼 수 없어 기한이 지난 것이다
  const twice = of(30000000, 3000000); assert.deepEqual([one(twice, 15000000), one(twice, 12000000), one(of(9000000, 900000), 5000000)], [['2027-08-02', 15000000, '남음'], ['2027-05-31', 18000000, '늦음'], ['2027-05-31', 4000000, '늦음']]);
  // 첫 번째를 며칠 늦게 내셨어도 나머지의 기한은 그대로다. 예상만 아는 가게도 같다. 보름이 넘게 늦으셨으면 기한이 지난 것으로 둔다
  assert.deepEqual([one(told, 10000000, '2027-06-03'), one(guessed, 10000000, '2027-06-03'), one(told, 10000000, '2027-06-17')], [left[0], left[0], ['2027-05-31', 8000000, '늦음']]);
  // 예상이 2천만 원을 넘는데 절반쯤만 나갔으면 나머지가 남은 것으로 두되, 예상이 컸던 것일 수도 있다고 적는다(maybe). 6할이 넘으면 다 내신 것으로 본다. 기한까지 절반 이상을 내게 되어 있어, 예상이 아무리 커도 나머지는 먼저 내신 금액을 넘지 않는다
  const rough = of(30000000, 3000000, {guess: true}), some = (...gs) => gs.map((g, i) => line('a' + i, i < 2 ? '2027-05-2' + (7 + i) : '2027-07-28', g, '국세 종합소득세')), half = (...gs) => both('2027-08-01', rough, some(...gs))[0], four = d => [d.date, d.g, d.done, d.maybe];
  assert.deepEqual([[16000000], [13000000], [10000000], [19000000]].map(l => four(half(...l))), [['2027-08-02', 14000000, false, true], ['2027-08-02', 13000000, false, true], ['2027-08-02', 10000000, false, true], ['2027-05-31', 19000000, true, undefined]]); assert.equal(both('2027-06-20', guessed, first)[0].maybe, undefined);
  const cut = '5월 27일에 10,000,000원이 나간 것을 보았습니다. 나눠 내신 것이면 나머지는 먼저 내신 금액을 넘지 않습니다.'; assert.deepEqual(['2027-08-01', '2027-08-10'].map(day => both(day, rough, some(10000000))[0]).map(d => [d.why, d.late]), [[cut + ' 8월 2일까지 내시면 됩니다.', undefined], [cut, true]]);
  // 첫 번째를 이틀에 걸쳐 보내셨어도 같다. 둘째까지 나갔으면, 예상의 절반에 못 미쳐도 끝난 것이다
  assert.deepEqual(four(half(5000000, 5000000)), ['2027-08-02', 10000000, false, true]); assert.deepEqual(four(half(5000000, 5000000, 3500000)), ['2027-05-31', 13500000, true, undefined]);
  // 6월에 신고하는 가게의 나머지는 8월 31일까지다
  assert.deepEqual(say('2027-07-10', of(18000000, 1800000, {careful: true}), [line('a', '2027-06-25', 10000000, '국세 종합소득세')])[0], ['2027-08-31', 8000000, '남음']);
  // 「국세」라고만 적힌 통장에서도, 같은 날 나간 부가세와 섞이지 않는다
  const bare = tied('2027-08-01', told, {payer: true, bank: {from: '2026-01-02', to: '2027-07-31'}, vats: {'2027H1': tax(5000000, 0, {last: '2027-06-30'})}, seen: [line('a', '2027-05-28', 10000000, '국세'), line('c', '2027-07-26', 8000000, '국세'), line('e', '2027-07-26', 5000000, '국세')]}); assert.deepEqual(['income-2026', 'vat-2027H1'].map(k => at(bare, k)).map(d => [d.done, d.g, d.ids]), [[true, 18000000, ['a', 'c']], [true, 5000000, ['e']]]);
  // 지방소득세도 이틀에 걸쳐 먼저 내실 수 있다. 둘째를 기한보다 늦게 내셨어도 낸 것이다
  assert.deepEqual(say('2027-06-20', told, [first[0], ...['27', '28'].map(d => line('b' + d, '2027-05-' + d, 500000, '지방소득세'))])[1], left[1]); assert.deepEqual(say('2027-09-10', told, [...first, line('c', '2027-08-20', 8000000, '국세 종합소득세'), line('d', '2027-08-20', 800000, '지방소득세')]), whole);
  // 직원에게서 뗀 지방소득세는 나머지가 아니다
  assert.deepEqual(say('2027-07-20', told, [...first, ...['2027-06-10', '2027-07-09'].map((d, i) => line('t' + i, d, 25000, '지방소득세'))]), left);
  // 다 냈다고 적으신 뒤에 둘째가 통장에 보이면, 통장에서 나간 것으로 적는다
  const hand = seen => both('2027-08-05', told, seen, {paid: {'income-2026': {date: '2027-07-29', g: 18000000, all: true}}})[0]; assert.deepEqual([hand(first), hand([...first, ...second])].map(d => [d.done, d.g, d.seen, d.bank, d.paid.date]), [[true, 18000000, 10000000, undefined, '2027-07-29'], [true, 18000000, undefined, true, '2027-07-28']]);
});

test('그해의 자료가 빠져 낼 금액을 모르는 것으로 둔 종합소득세도, 나눠 내신 첫 번째로 보이는 돈이면 나머지를 챙긴다', () => {
  // 하반기 자료만 넣고 신고했다고 적지 않으신 가게는, 종합소득세 갈래가 다음 해로 넘어가면 지난해에 낼 금액을 모르는 것으로 둔다. 그때 절반만 나간 것을 다 내신 것으로 보면 8월에 나갈 큰돈을 잊는다
  const KEYS = ['income-2026', 'local-2026'], pay = (a, b, day = '2027-05-28') => [line('a' + day, day, a, '국세 종합소득세'), line('b' + day, day, b, '지방소득세')], see = (due, seen, whole = false) => { const l = tied('2027-07-27', {year: '2027', years: {2026: year(due * 1.4, due * .14, {timely: {due, local: due / 10}})}}, {whole: () => whole, payer: true, bank: {from: '2026-06-01', to: '2027-07-26'}, seen}); return KEYS.map(k => at(l, k)).map(d => d && [d.date, d.g, d.done, d.maybe]); };
  const half = pay(20000000, 2000000), cap = pay(10000000, 1000000), left = (g, maybe) => [['2027-08-02', g, false, maybe], ['2027-08-02', g / 10, false, maybe]], done = g => [['2027-05-31', g, true, undefined], ['2027-05-31', g / 10, true, undefined]];
  // 예상의 절반이 나갔으면 나머지가 남았는지 여쭙고, 꼭 1천만 원이 나갔으면 나머지를 세운다. 자료가 다 있는 가게와 같은 말이다
  assert.deepEqual(see(40000000, half), left(20000000, true)); assert.deepEqual(see(15000000, cap), left(5000000)); for (const [due, seen] of [[40000000, half], [15000000, cap]]) assert.deepEqual(see(due, seen), see(due, seen, true));
  // 둘째까지 나갔거나 6할을 넘게 나갔으면 끝난 것이다. 그보다 훨씬 적으면 예상이 컸던 것일 수 있어 나간 만큼만 적는다. 본 것이 없으면 여쭙지 않는다
  assert.deepEqual(see(40000000, [...half, ...pay(20000000, 2000000, '2027-07-23')]), done(40000000)); assert.deepEqual(see(40000000, pay(25000000, 2500000)), done(25000000)); assert.deepEqual(see(40000000, pay(5000000, 500000)), done(5000000)); assert.deepEqual(see(40000000, []), [undefined, undefined]);
});

test('나눠 낼 수 있는 종합소득세를 신고하셨는데 낸 것이 보이지 않으면, 먼저 낼 만큼과 나머지를 여쭙는다', () => {
  // 통장 파일이 없으면 신고했다고 적으신 세금은 기한이 지나며 끝난 것이 된다. 두 달 뒤에 낼 나머지는 여쭈어야 안다
  const of = (due, more = {}) => ({year: '2027', ...(more.filed === false ? {} : {last: {year: '2026', on: '2027-05-20'}}), years: {2026: year(due, Math.floor(due / 10), {filed: true, ...more})}}), all = (today, v, more = {}) => { const l = tied(today, v, more); return ['income-2026', 'local-2026'].map(k => at(l, k)); }, two = (...a) => all(...a).map(d => d.two && [d.two.date, d.two.first, d.two.rest]);
  // 소득세 1천만 원, 지방소득세 100만 원을 먼저 낸다. 그 두 배를 넘으면 절반이고, 홀수면 1원은 먼저 내는 쪽이다. 6월에 신고하는 가게의 나머지는 8월 31일까지다
  assert.deepEqual(two('2027-07-26', of(18000000)), [['2027-08-02', 10000000, 8000000], ['2027-08-02', 1000000, 800000]]); assert.deepEqual(two('2027-07-26', of(30000010)), [['2027-08-02', 15000005, 15000005], ['2027-08-02', 1500001, 1500000]]); assert.deepEqual(two('2027-08-25', of(18000000, {careful: true}))[0], ['2027-08-31', 10000000, 8000000]);
  // 천 원까지는 끝자리로 본다. 신고 전이거나, 통장에서 하나라도 보았거나, 냈다고 적으셨으면 여쭙지 않는다
  assert.deepEqual([10000000, 10001000, 10001010].map(g => two('2027-07-26', of(g))), [[undefined, undefined], [undefined, undefined], [['2027-08-02', 10000000, 1010], undefined]]); assert.deepEqual(two('2027-05-25', of(18000000, {filed: false})), [undefined, undefined]);
  const bank = {payer: true, bank: {from: '2026-01-02', to: '2027-07-25'}}, seen = [line('a', '2027-05-28', 10000000, '국세 종합소득세')]; assert.deepEqual(two('2027-07-26', of(18000000), {...bank, seen}).map(Boolean), [false, true]); assert.deepEqual(two('2027-07-26', of(18000000), {paid: {'income-2026': {date: '2027-05-28', g: 18000000}}}).map(Boolean), [false, true]);
  // 기한 전에도, 통장에 낸 것이 없어 기한이 지난 것으로 둔 때에도 준다. 나머지의 기한에서 한 달 반이 지나면 주지 않는다
  assert.deepEqual([['2027-05-25'], ['2027-07-26'], ['2027-07-26', bank]].map(([day, more]) => { const [d] = all(day, of(18000000), more); return [d.done, d.late, d.date, !!d.two]; }), [[false, undefined, '2027-05-31', true], [true, undefined, '2027-05-31', true], [false, true, '2027-05-31', true]]); assert.deepEqual(['2027-09-16', '2027-09-17'].map(day => !!two(day, of(18000000))[0]), [true, false]);
});

test('첫 번째만 냈다고 적으신 종합소득세는 나머지를 두 달 뒤까지 낼 돈으로 세우고, 통장에서 본 돈과 두 번 세지 않는다', () => {
  const of = (due, more = {}) => ({year: '2027', ...(more.filed === false ? {} : {last: {year: '2026', on: '2027-05-20'}}), years: {2026: year(due, due / 10, {filed: true, ...more})}}), told = of(18000000), first = {first: true, date: '2027-05-28'}, KEYS = ['income-2026', 'local-2026'], marks = {[KEYS[0]]: first, [KEYS[1]]: first};
  const both = (today, v, paid = marks, seen = null, from = '2026-01-02', more = {}) => { const l = tied(today, v, {...(seen ? {payer: true, bank: {from, to: shift(today, -1)}, seen} : {}), paid, ...more}); return KEYS.map(k => at(l, k)); }, say = d => [d.date, d.g, d.done ? '냄' : d.late ? '늦음' : '남음'];
  const a = line('a', '2027-05-28', 10000000, '국세 종합소득세'), b = line('b', '2027-05-28', 1000000, '지방소득세'), c = line('c', '2027-07-28', 8000000, '국세 종합소득세'), d = line('d', '2027-07-28', 800000, '지방소득세'), whole = [['2027-05-31', 18000000, '냄'], ['2027-05-31', 1800000, '냄']];
  const [v, w] = both('2027-07-26', told); assert.deepEqual([v, w].map(say), [['2027-08-02', 8000000, '남음'], ['2027-08-02', 800000, '남음']]); assert.deepEqual([v.was, v.part, v.first, v.two, v.ids, v.sure, v.maybe, v.bank], ['2027-05-31', {date: '2027-05-28', g: 10000000}, {date: '2027-05-28', g: 10000000}, undefined, [], true, undefined, undefined]);
  assert.equal(v.why, '5월 28일까지 10,000,000원을 내신 것으로 적혀 있습니다. 신고하신 18,000,000원의 나머지는 8월 2일까지 내시면 됩니다.'); const [late] = both('2027-08-03', told); assert.deepEqual([say(late), late.why], [['2027-08-02', 8000000, '늦음'], '5월 28일까지 10,000,000원을 내신 것으로 적혀 있습니다. 신고하신 18,000,000원에 못 미쳐 나머지를 아직 낼 돈으로 둡니다.']);
  // 뒤에 온 통장에 첫 번째가 있으면, 적지 않으신 것과 똑같다. 둘째까지 있거나 한 번에 다 내신 것이면 끝난 것이다
  for (const [day, seen] of [['2027-07-26', [a, b]], ['2027-08-05', [a, b, c, d]], ['2027-07-26', [line('e', '2027-05-28', 18000000, '국세 종합소득세'), line('f', '2027-05-28', 1800000, '지방소득세')]]]) assert.deepEqual(both(day, told, marks, seen), both(day, told, {}, seen)); assert.deepEqual(both('2027-08-05', told, marks, [a, b, c, d]).map(say), whole);
  // 6월부터의 통장에 둘째만 있으면, 적으신 첫 번째와 더해 끝난 것이다. 「국세」라고만 적혔어도 나머지와 같은 금액이면 찾는다
  for (const more of [[c, d], [{...c, word: '국세'}, {...d, word: '지방세'}]]) { const l = both('2027-08-05', told, marks, more, '2027-06-01'); assert.deepEqual(l.map(say), whole); assert.deepEqual([l[0].bank, l[0].ids, l[0].paid], [true, ['c'], {date: '2027-07-28', g: 18000000}]); }
  // 첫 번째의 일부만 통장에서 나갔으면 나머지는 카드로 내신 것이다
  const [some] = both('2027-07-26', told, marks, [{...a, date: '2027-05-20', g: 3000000}, b]); assert.deepEqual([say(some), some.first, some.part], [['2027-08-02', 8000000, '남음'], {date: '2027-05-28', g: 7000000}, {date: '2027-05-28', g: 10000000}]);
  // 보름 넘게 늦게 내신 첫 번째도, 적으신 날까지 나간 돈이라 둘째가 아니다
  const slow = {first: true, date: '2027-05-31', at: '2027-06-25'}, paid = {'income-2026': slow}; assert.deepEqual([[{...a, date: '2027-06-20'}], [{...a, date: '2027-06-20'}, c]].map(seen => say(both('2027-08-01', told, paid, seen)[0])), [['2027-08-02', 8000000, '남음'], whole[0]]);
  // 「나눠 냈어요」를 누르신 그날이나 그 앞에 나머지까지 보내셨으면 끝난 것이다. 첫 번째가 나간 때의 자료가 없어도, 나머지와 같고 첫 번째와 다른 금액이면 둘째다
  const on = day => ({first: true, date: '2027-05-31', at: day}), pressed = day => ({[KEYS[0]]: on(day), [KEYS[1]]: on(day)}), bare = l => l.map(s => ({...s, word: s.word.startsWith('국세') ? '국세' : '지방세'})); for (const day of ['2027-07-28', '2027-07-30']) for (const f of [l => l, bare]) for (const [seen, from] of [[[a, b, c, d]], [[c, d], '2027-06-01']]) assert.deepEqual(both('2027-08-01', told, pressed(day), f(seen), from).map(say), whole, day);
  // 절반씩 내시면 두 금액이 같아, 첫 번째가 통장에 보일 때만 둘째로 본다. 첫 번째를 늦게 내신 것일 수 있다
  const big = of(30000000), h1 = {...a, g: 15000000}, h2 = {...c, g: 15000000}; assert.deepEqual([both('2027-08-01', big, pressed('2027-07-28'), [h1, h2])[0], both('2027-08-01', big, pressed('2027-07-28'), [h2], '2027-06-01')[0]].map(say), [['2027-05-31', 30000000, '냄'], ['2027-08-02', 15000000, '남음']]);
  // 신고 기한이 6월에서 5월로 바뀌어 적으신 날이 기한보다 뒤가 되었어도 첫 번째다
  assert.deepEqual([both('2027-07-01', told, {'income-2026': {first: true, date: '2027-06-20'}})[0]].map(x => [say(x), x.part.date])[0], [['2027-08-02', 8000000, '남음'], '2027-05-31']);
});

test('첫 번째만 냈다고 적으신 뒤에 신고 금액을 고치시거나 다 냈다고 하시면 그 말씀을 따르고, 예상만 아는 세금은 통장에서 본 금액을 믿는다', () => {
  const of = (due, more = {}) => ({year: '2027', ...(more.filed === false ? {} : {last: {year: '2026', on: '2027-05-20'}}), years: {2026: year(due, due / 10, {filed: true, ...more})}}), key = 'income-2026', first = {first: true, date: '2027-05-28'}, see = (today, v, mark, seen = null, more = {}) => at(tied(today, v, {...(seen ? {payer: true, bank: {from: '2026-01-02', to: shift(today, -1)}, seen} : {}), paid: mark ? {[key]: mark} : {}, ...more}), key), day = '2027-07-26', state = d => [d.done, d.g, d.hand, d.paid, d.first, d.late];
  // 고치신 금액에서 먼저 낼 만큼을 다시 센다. 나눠 낼 만큼이 아니면 다 내신 것이고, 신고 전으로 돌리셨으면 적으신 것도 보지 않는다
  assert.deepEqual([see(day, of(30000000), first)].map(d => [d.g, d.part.g]), [[15000000, 15000000]]); assert.deepEqual(state(see(day, of(9000000), first)), [true, 9000000, true, {date: '2027-05-28', g: 9000000}, undefined, undefined]); assert.deepEqual(state(see(day, of(18000000, {filed: false}), first)), [false, 18000000, undefined, undefined, undefined, true]);
  // 나머지까지 냈다고 하신 뒤에도 첫 번째가 나간 날은 따로 안다. 둘 다 통장에 보이면 통장의 날이다
  const all = {date: '2027-07-28', g: 18000000, all: true, had: {date: '2027-05-28'}}, a = line('a', '2027-05-28', 10000000, '국세 종합소득세'), c = line('c', '2027-07-20', 8000000, '국세 종합소득세'); assert.deepEqual(state(see('2027-08-05', of(18000000), all)), [true, 18000000, true, {date: '2027-07-28', g: 18000000}, {date: '2027-05-28', g: 10000000}, undefined]); assert.deepEqual([[a, c], [a]].map(seen => see('2027-08-05', of(18000000), all, seen)).map(d => [d.done, d.bank, d.first, d.paid.date]), [[true, true, undefined, '2027-07-20'], [true, undefined, undefined, '2027-07-28']]);
  // 다 냈다고 하신 뒤에 신고 금액을 올리셔도 첫 번째는 그때 적으신 전부에서 센다. 보지 않은 돈을 통장에서 보았다고 하지 않는다
  for (const g of [20000000, 30000000, 40000000, 50000000]) for (const [seen, had, saw] of [[null, 10000000], [[], 10000000], [[a], undefined, 10000000]]) assert.deepEqual([see('2027-08-05', of(g), all, seen)].map(d => [d.done, d.g, d.bank, d.first?.g, d.seen - (had || 0) || undefined]), [[true, 18000000, undefined, had, saw]], g + '');
  // 예상이 3,450만 원인데 통장에서 1,500만 원이 나갔으면 첫 번째는 그 금액이고, 나머지는 그것을 넘지 않는다. 나눠 냈다고 하셨으니 또 여쭙지 않는다(maybe). 통장이 없으면 예상의 절반씩이다
  const rough = of(34500000, {guess: true}), half = g => line('h' + g, '2027-05-28', g, '국세 종합소득세'), four = d => [d.date, d.g, d.done, d.maybe, d.first?.g]; assert.deepEqual([see(day, rough, first), see(day, rough, first, [half(15000000)]), see(day, rough, null, [half(15000000)]), see('2027-08-05', rough, first, [half(15000000), {...c, g: 15000000}])].map(four), [['2027-08-02', 17250000, false, undefined, 17250000], ['2027-08-02', 15000000, false, undefined, undefined], ['2027-08-02', 15000000, false, true, undefined], ['2027-05-31', 30000000, true, undefined, undefined]]);
  // 예상의 반이 넘게 나가면 다 내신 것으로 보지만, 첫 번째만 냈다고 하셨으면 아니다
  const near = of(19900000, {guess: true}); assert.deepEqual([null, first].map(m => four(see(day, near, m, [half(10500000)]))), [['2027-05-31', 10500000, true, undefined, undefined], ['2027-08-02', 9400000, false, undefined, undefined]]);
  // 6월 30일이 기한인 가게가 7월 4일에 「국세」 1천만 원을 냈다. 7월의 부가세와 섞여 무엇인지 모르다가, 26일에 첫 번째만 냈다고 적으셨다. 그 줄을 둘째로 보아 다 내셨다고 하지 않는다
  const june = of(17900000, {guess: true, careful: true}), july = [line('n', '2027-07-04', 10000000, '국세'), line('t', '2027-07-18', 9200000, '국세')]; assert.deepEqual(four(see('2027-07-27', june, {first: true, date: '2027-06-30', at: '2027-07-26'}, july, {vats: {'2027H1': tax(9200000, 0, {last: '2027-06-30'})}})).slice(0, 3), ['2027-08-31', 7900000, false]);
});

test('첫 번째를 내신 날 「냈어요」를 누르셨어도, 통장에 그만큼만 나갔으면 나머지는 두 달 뒤에 낼 돈이다', () => {
  const of = (due, more = {}) => ({year: '2027', last: {year: '2026', on: '2027-05-20'}, years: {2026: year(due, due / 10, {filed: true, ...more})}}), guess = {guess: true}, press = (g, more = {}) => ({date: '2027-05-28', g, ...more});
  const see = (v, paid, rows, to = '2027-06-09') => at(tied('2027-06-10', v, {payer: true, bank: {from: '2026-01-02', to}, seen: rows.map(([d, g], i) => line('s' + i, d, g, '국세 종합소득세')), paid: {'income-2026': paid}}), 'income-2026'), face = d => [d.date, d.g, d.done ? '냄' : d.late ? '늦음' : '남음', d.hand], day = g => [['2027-05-28', g]], told = g => ['2027-05-31', g, '냄', true], left = g => ['2027-08-02', g, '남음', undefined];
  // 신고하신 금액을 알거나, 예상만 알아도 꼭 1천만 원이 나갔으면 나머지가 남은 것이다
  assert.deepEqual([see(of(18000000), press(18000000), day(10000000)), see(of(30000000), press(30000000), day(15000000)), see(of(18000000, guess), press(18000000, guess), day(10000000))].map(face), [left(8000000), left(15000000), left(8000000)]);
  const d = see(of(18000000), press(18000000), day(10000000)); assert.deepEqual([d.why, d.part, d.was, d.paid, d.seen], ['냈다고 적으셨는데, 통장에서는 5월 28일에 10,000,000원만 나갔습니다. 신고하신 18,000,000원의 나머지는 8월 2일까지 내시면 됩니다.', {date: '2027-05-28', g: 10000000}, '2027-05-31', undefined, undefined]);
  // 나머지까지 내셨다고 하셨거나(all), 적으신 날의 자료가 아직 없거나, 예상이 컸던 것일 수 있거나, 먼저 낼 만큼에 못 미치면 하신 말씀대로 둔다
  assert.deepEqual([see(of(18000000), press(18000000, {all: true}), day(10000000)), see(of(18000000), press(18000000, {at: '2027-06-01'}), day(10000000), '2027-05-31'), see(of(30000000, guess), press(30000000, guess), day(15000000)), see(of(18000000), press(18000000), day(5000000))].map(d => [...face(d), d.seen]), [[...told(18000000), 10000000], [...told(18000000), 10000000], [...told(30000000), 15000000], [...told(18000000), 5000000]]);
  // 금액을 적지 않고 누르신 뒤에 신고하신 금액을 적으시면, 그때의 예상이 아니라 그 금액으로 본다
  assert.deepEqual([see(of(30000000), press(26000000, guess), []), see(of(30000000), press(26000000, guess), day(15000000)), see(of(30000000), press(26000000), [])].map(face), [told(30000000), left(15000000), told(26000000)]);
});

test('「국세」라고만 적힌 줄이 종합소득세의 둘째인지 부가세인지는 금액으로 가른다', () => {
  // [낼 소득세, 먼저 낸 것, 그 뒤에 나간 줄, 나간 날, 부가세]. 만 원이다. → [소득세를 다 냈는가, 부가세를 냈는가, 소득세로 낸 금액]
  const see = ([due, first, g, day, vat], more = {}, paid) => { const l = tied('2027-07-28', {year: '2027', last: {year: '2026', on: '2027-05-20'}, years: {2026: year(due * 1e4, due * 1e3, {filed: true, ...more})}}, {payer: true, bank: {from: '2026-01-02', to: '2027-07-27'}, vats: {'2027H1': tax(vat * 1e4, 0, {last: '2027-06-30'})}, seen: [line('a', '2027-05-28', first * 1e4, '국세'), line('b', day, g * 1e4, '국세')], ...(paid ? {paid: {'income-2026': paid}} : {})}), [i, v] = ['income-2026', 'vat-2027H1'].map(k => at(l, k)); return [i.done, v.done, i.done ? i.g / 1e4 : i.part.g / 1e4]; }, guess = {guess: true};
  // 신고하신 금액을 모르셔도, 나머지에 더 가까운 돈으로 부가세를 냈다고 하지 않는다
  for (const row of [[1800, 1000, 750, '2027-07-19', 500], [1800, 1000, 795, '2027-07-12', 420], [1700, 1000, 680, '2027-07-05', 400], [1950, 1000, 930, '2027-07-20', 650], [1600, 1000, 620, '2027-07-02', 950], [1500, 1000, 490, '2027-07-15', 300]]) assert.deepEqual(see(row, guess), [true, false, row[1] + row[2]], row.join());
  // 부가세에 더 가까우면 부가세다. 금액을 신고하신 분의 둘째는 나머지와 같을 때만이다
  for (const more of [{}, guess]) assert.deepEqual([see([1800, 1000, 500, '2027-07-26', 500], more), see([1800, 1000, 540, '2027-07-26', 500], more)], [[false, true, 1000], [false, true, 1000]]); assert.deepEqual(see([1800, 1000, 750, '2027-07-19', 500]), [false, true, 1000]);
  // 「다 냈어요」를 누르신 뒤에 보인 둘째도 같다. 예상이 컸던 것일 수 있어 첫 번째만 적어 둔 것(maybe)에는 뒤에 보인 둘째를 더한다
  const all = (g, more = {}) => ({date: '2027-07-20', g: g * 1e4, all: true, ...more}); assert.deepEqual([see([1800, 1000, 800, '2027-07-19', 500], {}, all(1800)), see([1800, 1000, 800, '2027-07-19', 500], guess, all(1800, guess)), see([3000, 1200, 1200, '2027-07-19', 500], guess, all(1200)), see([3000, 1200, 1100, '2027-07-19', 500], guess, all(1200)), see([3000, 1200, 500, '2027-07-26', 500], guess, all(1200))], [[true, false, 1800], [true, false, 1800], [true, false, 2400], [true, false, 2300], [true, true, 1200]]);
  // 다른 소득이 있어 예상이 실제보다 작았던 분은 첫 번째만으로 다 내신 것으로 보인다. 뒤에 같은 금액이 또 나가면 둘째이고, 금액이 다르면 둘째인지 모른다
  assert.deepEqual([see([1500, 1400, 1400, '2027-07-29', 900], guess), see([1500, 1400, 1400, '2027-07-19', 500], guess), see([1500, 1400, 900, '2027-07-26', 900], guess)], [[true, false, 2800], [true, false, 2800], [true, true, 1400]]);
  // 2천만 원이 넘는 세금은 절반이 나가, 예상이 조금 크면 예상의 반에 못 미친다. 꼭 1천만 원이면 예상이 더 커도 첫 번째다
  const first = (due, g, word, k) => { const v = at(tied('2027-06-10', {year: '2027', last: {year: '2026', on: '2027-05-20'}, years: {2026: year(due, due / 10, {filed: true, ...guess})}}, {payer: true, bank: {from: '2026-01-02', to: '2027-06-09'}, seen: [line('a', '2027-05-28', g, word)]}), k + '-2026'); return [v.part?.g, v.date]; };
  assert.deepEqual([first(26000000, 11000000, '국세', 'income'), first(25000000, 10000000, '국세', 'income'), first(26000000, 1100000, '지방세', 'local'), first(25000000, 1000000, '지방세', 'local')], [[11000000, '2027-08-02'], [10000000, '2027-08-02'], [1100000, '2027-08-02'], [1000000, '2027-08-02']]); assert.deepEqual([first(26000000, 4000000, '국세', 'income'), first(26000000, 180000, '지방세', 'local')], [[undefined, '2027-05-31'], [undefined, '2027-05-31']], '훨씬 적은 「국세」와 재산세 같은 「지방세」는 무엇인지 모른다');
  // 간이과세자의 7월 「국세」는 예정부과였는지 장부가 여쭌다. 나머지와 금액이 같으면 여쭙는 동안에도 둘째다
  const ask = g => { const v = at(tied('2027-07-28', {year: '2027', last: {year: '2026', on: '2027-05-20'}, years: {2026: year(18000000, 1800000, {filed: true})}}, {kinds: 'simple', payer: true, bank: {from: '2026-01-02', to: '2027-07-27'}, seen: [line('a', '2027-05-28', 10000000, '국세'), line('b', '2027-07-20', g, '국세', {ask: true})]}), 'income-2026'); return v.done; }; assert.deepEqual([ask(8000000), ask(7000000)], [true, false]);
});

test('먼저 낼 만큼이 찼을 때만 나머지의 기한이 두 달 뒤다. 그때까지는 밀린 세금과 금액이 다른 돈을 둘째로 보지 않는다', () => {
  // 신고하신 소득세 due만 원(지방소득세는 그 1할)과, 통장에서 나간 [날, 만 원, 적힌 말]. → [기한, 남은 만 원, 상태]
  const own = (due, rows, today = '2027-07-25', key = 'income', more = {}) => at(tied(today, {year: '2027', last: {year: '2026', on: '2027-05-20'}, years: {2026: year(due * 1e4, due * 1e3, {filed: true, ...more})}}, {payer: true, bank: {from: '2026-01-02', to: shift(today, -1)}, seen: rows.map(([d, g, w], i) => line('s' + i, '2027-' + d, g * 1e4, w))}), key + '-2026');
  const say = (...a) => { const v = own(...a); return [v.date.slice(5), v.done ? 0 : v.g / 1e4, v.done ? '냄' : v.late ? '늦음' : '남음']; }, first = ['05-28', 1000, '종합소득세'], town = ['05-28', 100, '지방소득세'], left = ['08-02', 800, '남음'], late = g => ['05-31', g, '늦음'], paid = ['05-31', 0, '냄'];
  // 「분납」이라고 적혔어도, 먼저 낼 만큼에 못 미치거나 나눠 낼 수 없는 금액이면 기한이 지난 것이다
  assert.deepEqual([[1800, 600], [1800, 980], [3000, 1200], [900, 500], [1800, 1000]].map(([due, g]) => say(due, [['05-28', g, '국세 종합소득세 1차 분납']])), [late(1200), late(820), late(1800), late(400), left]); assert.deepEqual([[1800, 70], [3000, 120], [3000, 150]].map(([due, g]) => say(due, [['05-28', g, '지방소득세 분할납부']], '2027-07-25', 'local')), [late(110), late(180), ['08-02', 150, '남음']]);
  assert.deepEqual(say(1800, [['05-28', 600, '국세 종합소득세 1차 분납']], '2027-07-25', 'income', {guess: true}), ['08-02', 1200, '남음'], '예상만 알면 그 금액이 정확하지 않아 적힌 말을 믿는다');
  // 나머지의 기한이 지나기 전에 밀린 세금이라고 적혀 나간 돈은 다른 세금이다. 기한이 지난 뒤의 것과, 먼저 낼 만큼을 못 내신 세금의 것은 이 세금이다
  for (const w of ['국세 체납', '국세 종합소득세 체납', '종합소득세 독촉', '종합소득세 기한 후 납부']) assert.deepEqual([say(1800, [first, ['07-20', 800, w]]), say(1800, [first, ['08-10', 800, w]], '2027-08-20'), say(1800, [['05-28', 600, '종합소득세'], ['07-05', 1200, w]])], [left, paid, paid], w); assert.deepEqual([say(1800, [town, ['07-20', 80, '지방소득세 체납분']], '2027-07-25', 'local'), say(1800, [first, ['07-20', 800, '종합소득세 2차 분납']])], [['08-02', 80, '남음'], paid]);
  // 첫 번째를 다 내신 뒤 6월에 나간 「국세」와 「지방세」는 금액이 나머지와 같을 때만 둘째다
  assert.deepEqual([['06-03', 600], ['06-10', 900], ['06-15', 1000], ['06-03', 800]].map(([d, g]) => say(1800, [first, [d, g, '국세']], '2027-06-20')), [left, left, left, paid]); assert.deepEqual([['06-14', 120], ['06-03', 50], ['06-14', 80]].map(([d, g]) => say(1800, [town, [d, g, '지방세']], '2027-06-20', 'local')), [['08-02', 80, '남음'], ['08-02', 80, '남음'], paid]);
  // 첫 번째를 기한 앞뒤로 나눠 보내셨으면 기한 뒤 보름까지 더한다. 다 찬 뒤에 나간 것은 둘째다
  for (const [a, b] of [['05-28', '06-01'], ['05-31', '06-15'], ['06-01', '06-02']]) assert.deepEqual([say(1800, [[a, 600, '종합소득세'], [b, 400, '종합소득세']], '2027-06-20'), say(1800, [[a, 600, '종합소득세'], [b, 400, '종합소득세'], ['07-22', 800, '국세']])], [left, paid], a + b); assert.deepEqual(say(1800, [['05-28', 600, '종합소득세'], ['06-16', 400, '종합소득세']], '2027-06-20'), late(800));
  // 둘째도 여러 번에 나눠 보내실 수 있다. 세목이 적혀 있으면 금액이 달라도 더하고, 신고하신 금액이 찰 때까지는 끝난 것이 아니다
  assert.deepEqual([[500], [500, 300], [790]].map(gs => say(1800, [first, ...gs.map((g, i) => ['07-1' + i, g, '종합소득세'])])), [['08-02', 300, '남음'], paid, ['08-02', 10, '남음']]);
  // 10일까지 나간 지방소득세는 직원에게서 뗀 것일 수 있다. 달마다 낼 만한 금액(30만 원)이 넘으면 나머지의 반에 못 미쳐도 둘째다
  assert.deepEqual([45, 25].map(g => say(2200, [['05-28', 110, '지방소득세'], ['07-06', g, '지방소득세']], '2027-07-25', 'local')), [['08-02', 65, '남음'], ['08-02', 110, '남음']]);
  // 둘째로 나갔거나 나갈 금액과 기한을 함께 준다. 예정 지출에 적어 두신 둘째를 또 빼지 않는 데 쓴다(solio-year-cash.cjs의 sameDue)
  assert.deepEqual(own(1800, [first, ['07-22', 800, '국세']]).tail, {date: '2027-08-02', g: 8000000}); assert.equal(own(1800, [['05-28', 1800, '종합소득세']]).tail, undefined);
  // 손으로 냈다고 하신 것은 나머지까지 내셨다고 하셨을 때만 그렇다. 첫날에 누르셨고 예상이 컸던 것인지 모르면, 따로 적어 두신 둘째는 그대로 나갈 돈이다
  const said = all => { const v = at(tied('2027-07-25', {year: '2027', last: {year: '2026', on: '2027-05-20'}, years: {2026: year(24000000, 2400000, {filed: true, guess: true})}}, {payer: true, bank: {from: '2026-01-02', to: '2027-07-24'}, seen: [line('a', '2027-05-28', 12000000, '종합소득세')], paid: {'income-2026': {date: '2027-05-28', g: 24000000, guess: true, ...(all ? {all: true, at: '2027-06-05'} : {})}}}), 'income-2026'); return [v.done, v.tail]; }; assert.deepEqual([said(true), said(false)], [[true, {date: '2027-08-02', g: 12000000}], [true, undefined]]);
});

test('세목이 적힌 줄이 이름 없는 「국세」보다 먼저다. 며칠 사이에 부가세와 종합소득세의 나머지를 내셔도 저마다의 세금에 맞는다', () => {
  // vat: 부가세(만 원), rows: 나머지(i)와 부가세(v)로 나간 [이름표, 날, 만 원, 적힌 말]. → [종합소득세, 부가세]에 맞은 줄
  const see = (vat, rows, more = {}) => { const l = tied('2027-07-28', {year: '2027', last: {year: '2026', on: '2027-05-20'}, years: {2026: year(18000000, 1800000, {filed: true, ...more})}}, {payer: true, bank: {from: '2026-01-02', to: '2027-07-27'}, vats: {'2027H1': tax(vat * 1e4, 0, {last: '2027-06-30'})}, seen: [line('a', '2027-05-28', 10000000, '종합소득세'), ...rows.map(([id, d, g, w]) => line(id, '2027-' + d, g * 1e4, w))]}); return ['income-2026', 'vat-2027H1'].map(k => at(l, k)).map(v => (v.done ? v.ids.join() : '남음')); }, guess = {guess: true}, right = ['a,i', 'v'];
  for (const more of [{}, guess]) for (const [vat, g] of [[800, 800], [600, 750], [500, 500]]) { const day = [['v', '07-26', g, '국세'], ['i', '07-26', 800, '종합소득세 분납']]; assert.deepEqual([see(vat, day, more), see(vat, [...day].reverse(), more), see(vat, [['v', '07-20', g, '국세'], day[1]], more)], [right, right, right], JSON.stringify([more, vat, g])); }
  // 예상만 아는 가게가 며칠 사이에 「국세」로 반씩 보내셨다. 끝자리가 달라 둘째가 조금 많아도 둘 다 이 세금이다
  assert.deepEqual([2501, 2560].map(g => at(tied('2027-06-20', {year: '2027', last: {year: '2026', on: '2027-05-20'}, years: {2026: year(50000000, 5000000, {filed: true, guess: true})}}, {payer: true, bank: {from: '2026-01-02', to: '2027-06-19'}, seen: [line('a', '2027-05-29', 24990000, '국세'), line('b', '2027-06-01', g * 1e4, '국세')]}), 'income-2026').ids.join()), ['a,b', 'a']);
  // 나머지가 이름 없이 나가고 부가세에 이름이 적힌 통장도 같다. 예상한 나머지 800만 원보다 적은 500만 원을 내셨다
  assert.deepEqual([see(540, [['i', '07-20', 500, '국세'], ['v', '07-24', 550, '국세 부가세']], guess), see(540, [['v', '07-20', 550, '국세 부가세'], ['i', '07-24', 500, '국세']], guess)], [right, right]);
  // 이름 적힌 줄 하나로 다 차지 않으면 양보하지 않는다. 3천만 원을 1,200만 원과 1,800만 원으로 나눠 보내셨다
  assert.deepEqual(at(tied('2027-06-20', {year: '2027', last: {year: '2026', on: '2027-05-20'}, years: {2026: year(30000000, 3000000, {filed: true})}}, {payer: true, bank: {from: '2026-01-02', to: '2027-06-19'}, seen: [line('a', '2027-05-28', 12000000, '국세'), line('b', '2027-06-03', 18000000, '종합소득세')]}), 'income-2026').ids, ['a', 'b']);
  // 이름 적힌 줄의 금액이 훨씬 멀면 양보하지 않는다. 부가세를 내신 뒤 가산세가 따로 나간 것이다
  assert.deepEqual(at(shop('2027-02-20', {vats: {'2026H2': tax(5000000, 0, {last: '2026-12-31'})}, payer: true, bank: {from: '2026-01-02', to: '2027-02-19'}, seen: [line('v', '2027-01-25', 5000000, '국세'), line('x', '2027-02-15', 50000, '국세 부가세')]}), 'vat-2026H2').ids, ['v', 'x']);
});

test('솔리오에 적지 않으신 직원에게서 뗀 세금을 사장님의 세금으로 보지 않는다', () => {
  // [낼 지방소득세, 예상인가, 5월 10일에 나간 직원의 것]. 먼저 낼 만큼은 100만 원이고 나머지는 8월 2일까지다
  const own = (due, more = {}) => ({year: '2027', last: {year: '2026', on: '2027-05-20'}, years: {2026: year(due, due / 10, {filed: true, ...more})}}), see = (v, rows, key, today = '2027-06-05', more = {}) => { const d = at(tied(today, v, {payer: true, bank: {from: '2026-01-02', to: shift(today, -1)}, seen: rows.map(([d, g, w, m], i) => line('s' + i, d, g, w, m)), ...more}), key); return [d.done, d.g, d.ids]; };
  for (const [local, guess, staff] of [[1800000, true, 25000], [1800000, true, 3300], [1500000, true, 48000], [1950000, true, 12000], [1800000, false, 25000], [1300000, false, 60000]]) assert.deepEqual(see(own(local * 10, guess ? {guess} : {}), [['2027-05-10', staff, '지방소득세'], ['2027-05-28', 1000000, '지방소득세']], 'local-2026'), [false, local - 1000000, ['s1']], [local, guess, staff].join());
  // 낼 세금이 적은 가게에서는 직원의 것과 금액이 비슷하다. 앞달이나 다음 달의 첫머리에도 비슷하게 나갔으면 직원의 것이다. 지방소득세는 달에 따라 특별징수라고도 적힌다
  const small = own(300000, {guess: true}), months = ['2027-03-10', '2027-04-09', '2027-05-10', '2027-06-04'], staff = months.flatMap((d, i) => [[d, 250000 + i * 9000, '국세'], [d, 25000 + i * 900, i % 2 ? '위택스 특별징수' : '지방소득세']]); assert.deepEqual(['income-2026', 'local-2026'].map(k => see(small, staff, k)), [[false, 300000, undefined], [false, 30000, undefined]]); assert.deepEqual(see(small, [...staff, ['2027-05-25', 290000, '국세']], 'income-2026'), [true, 290000, ['s8']]);
  // 늘 10일 전에 내시는 분의 부가세와 종합소득세는 그대로 찾는다. 1월과 7월은 달이 이어지지 않고, 4월의 것은 예정고지다
  const early = [['2027-01-08', 1000000, '국세'], ['2027-04-08', 500000, '국세', {prepaid: true}], ['2027-05-07', 700000, '국세'], ['2027-07-08', 600000, '국세']], vats = {'2026H2': tax(1000000, 0, {last: '2026-12-31'}), '2027H1': tax(1100000, 0, {prepaid: 500000, last: '2027-06-30'})}; assert.deepEqual(['vat-2026H2', 'income-2026', 'vat-2027H1'].map(k => see(own(700000), early, k, '2027-07-20', {vats})), [[true, 1000000, ['s0']], [true, 700000, ['s2']], [true, 600000, ['s3']]]);
  // 솔리오에 적으신 직원의 것으로 맞춘 줄은 이미 무엇인지 안다. 그 뒤에 비슷한 금액으로 나간 부가세를 직원의 것으로 보지 않는다
  assert.deepEqual(['hold-2027-05', 'vat-2027H1'].map(k => see(own(0), [['2027-06-10', 550000, '국세'], ['2027-06-10', 55000, '지방소득세'], ['2027-07-08', 600000, '국세']], k, '2027-07-20', {vats, pays: [crew('2027-05', 550000)]})), [[true, 605000, ['s0', 's1']], [true, 600000, ['s2']]]);
  // 낼 금액을 모르는 법인지방소득세도, 달마다 낼 만한 금액이면 직원의 것이다
  const corp = (d, g) => at(shop('2027-04-29', {corp: true, payer: true, bank: {from: '2026-01-02', to: '2027-04-28'}, seen: [line('a', d, g, '지방소득세')]}), 'corplocal-2026').done; assert.deepEqual([corp('2027-04-09', 30000), corp('2027-04-09', 450000), corp('2027-04-28', 30000)], [false, true, true]);
  // 10일이 지나 나간 지방소득세는 직원의 것이 아니라, 예상한 나머지의 반에 못 미쳐도 둘째다
  assert.deepEqual([['2027-07-09', 300000], ['2027-07-20', 300000]].map(([d, g]) => see(own(18000000, {guess: true}), [['2027-05-28', 1000000, '지방소득세'], [d, g, '지방소득세']], 'local-2026', '2027-07-25')), [[false, 800000, ['s0']], [true, 1300000, ['s0', 's1']]]);
});

test('다른 때의 세금이라고 적힌 줄은 금액이 같아도 맞추지 않는다', () => {
  const vat = (word, date = '2026-07-20', today = '2026-07-22') => at(shop(today, {vats: {'2026H1': tax(1000000, 0, {last: '2026-06-30'})}, seen: [line('a', date, 1000000, word)]}), 'vat-2026H1').done;
  assert.deepEqual(['국세 부가세', '국세 부가세 2026년 1기 확정', '국세 부가세 26.1기', '국세 부가세 202607'].map(w => vat(w)), [true, true, true, true]);
  assert.deepEqual(['국세 2025년 2기 부가세 체납', '국세 부가세 2기', '국세 부가세 25년', '국세 부가세 수정신고', '국세 부가세 경정고지', '국세 부가세 전기분', '국세 부가세 가산세'].filter(w => vat(w)), []);
  // 기한이 지난 뒤에 늦게 내시면 체납이나 기한 후라고 적힌다
  assert.deepEqual(['국세 부가세 체납', '국세 부가세 기한후 신고'].map(w => vat(w, '2026-08-10', '2026-08-20')), [true, true]);
  // 낸 날이 함께 적혀 있어도, 앞선 해의 세금이라고 적혔으면 그 해의 것이다. 납부번호 같은 다른 숫자는 해로 읽지 않는다
  assert.deepEqual(['국세 2025년 1기 부가세 체납 2026-07-28', '국세 부가세 2026-07-28', '국세 부가세 2012'].map(w => vat(w, '2026-07-28', '2026-08-01')), [false, true, true]);
  // 해가 바뀌어 내는 세금은 번 해와 낸 해 가운데 어느 쪽이 적혀도 된다
  const over = (key, word, date, x) => at(shop('2027-06-10', {...x, seen: [line('a', date, 1000000, word)]}), key)?.done, vats = {'2026H2': tax(1000000, 0, {last: '2026-12-31'})}, income = taxes({2026: {g: 1000000, local: 0}});
  assert.deepEqual(['국세 부가세 2026년 2기', '국세 부가세 2027년 1월', '국세 부가세 2025년 2기'].map(w => over('vat-2026H2', w, '2027-01-25', {vats}) === true), [true, true, false]); assert.deepEqual(['종합소득세 2026년 귀속', '종합소득세 2027년 5월', '종합소득세 2025년 귀속'].map(w => over('income-2026', w, '2027-05-28', {income}) === true), [true, true, false]);
  // 1월에 드린 급여는 12월에 일한 몫이라, 그 세금에는 앞 해의 귀속연월이 적힌다. 더 앞선 해의 것과 체납은 다른 세금이다
  const jan = (word, month = '2027-01') => at(shop('2027-03-20', {wage: {held: [crew(month, 50000)]}, seen: [line('a', month === '2027-01' ? '2027-02-08' : '2027-03-08', 50000, `원천세 ${word}`), line('b', month === '2027-01' ? '2027-02-08' : '2027-03-08', 5000, `지방소득세 ${word}`)]}), 'hold-' + month).done;
  assert.deepEqual([jan('2026년 12월분'), jan('26년 12월분'), jan('작년 12월분'), jan('2026년 12월 귀속 2027년 1월 지급'), jan('2025년 12월분'), jan('2026년 12월분 체납'), jan('2026년 12월분', '2027-02')], [true, true, true, true, false, false, false]);
});

test('뗀 세금을 나눠 내셨으면 남은 몫만 낼 돈이다', () => {
  const pays = [free('2026-10', 30000)], held = [crew('2026-10', 100000)], l = (id, g, word, date = '2026-11-06') => line(id, date, g, word), hold = (seen, more = {}, today = '2026-11-07') => at(shop(today, {pays, wage: {held}, seen, ...more}), 'hold-2026-10'), staff = [l('a', 100000, '국세'), l('b', 10000, '지방세')], own = [l('c', 30000, '국세 원천세', '2026-11-05'), l('d', 3000, '지방세 특별징수', '2026-11-05')];
  let v = hold(staff); assert.deepEqual([v.g, v.done, v.part, v.ids, v.why], [33000, false, {date: '2026-11-06', g: 110000}, ['a', 'b'], '11월 6일에 110,000원이 나간 것을 보았습니다. 프리랜서에게 주실 때 떼어 둔 나머지입니다.']);
  v = hold([...staff, ...own]); assert.deepEqual([v.g, v.done, v.paid, [...v.ids].sort(), v.part], [143000, true, {date: '2026-11-06', g: 143000}, ['a', 'b', 'c', 'd'], undefined]); assert.equal(hold([l('a', 130000, '국세'), l('b', 13000, '위택스')]).done, true, '한꺼번에 낸 것');
  // 직원의 몫은 예전에 냈다고 적으셨다. 프리랜서의 몫까지 보이면 끝난 일이고, 통장에 아직 안 보인 직원의 몫은 적으신 날에 나갈 돈으로 남는다
  const told = {wage: {held: [crew('2026-10', 100000, 10000, '2026-11-06')]}}, wait = {done: true, date: '2026-11-06', g: 110000}; v = hold([], told); assert.deepEqual([v.g, v.done, v.rests], [33000, false, [wait, {done: false, date: '2026-11-10', g: 33000}]]); assert.match(v.why, /^프리랜서에게 주실 때 떼어 둔 세금입니다\..* 냈다고 적으신 110,000원은 뺐습니다\.$/); v = hold(own, told); assert.deepEqual([v.g, v.done, v.rests], [143000, true, [wait]]);
  // 다 냈다고 적으신 것은 일부만 보여도 냈다고 둔다. 통장에서 나간 만큼은 앞일에서 다시 빼지 않는다
  v = hold(staff, mark('hold-2026-10', '2026-11-07', {crew: [100000, 10000], free: [30000, 3000]})); assert.deepEqual([v.g, v.done, v.rests, v.part], [143000, true, [{done: true, date: '2026-11-07', g: 33000}], undefined]);
  // 고쳐 신고하며 더 낸 것은 늘어난 만큼이 나간다. 처음 낸 것과 더 낸 것을 저마다 찾는다
  const more = {pays: [free('2026-10', 60000)], wage: {}, ...mark('hold-2026-10', '2026-11-20', {free: [60000, 6000]}, {past: [{date: '2026-11-05', by: {free: [30000, 3000]}}]})}, fix = [l('e', 30000, '국세', '2026-11-20'), l('f', 3000, '지방세', '2026-11-20')];
  assert.deepEqual([hold(own, more, '2026-11-24'), hold([...own, ...fix], more, '2026-11-24')].map(v => [v.done, v.g, v.bank, v.rests]), [[true, 66000, undefined, [{done: true, date: '2026-11-20', g: 33000}]], [true, 66000, true, []]]);
  // 여섯 달 치를 따로 낸 뒤 반기로 고르셔도, 한 달치씩 맞춘다
  const six = ['2026-07', '2026-08'].map((month, i) => free(month, 30000 + i, 3000 + i)); v = at(shop('2027-01-08', {pays: six, half: [{from: '2026-07', on: true}], seen: [line('a', '2027-01-04', 30001, '국세'), line('b', '2027-01-04', 3001, '지방세')]}), 'hold-2026H2'); assert.deepEqual([v.g, v.part.g], [33000, 33002]);
});

test('뗀 세금으로 보이는데 금액이 다르면 여쭙기만 한다', () => {
  // 143,000원을 열흘 늦게 내셔서 가산세 3%가 붙었다. 소득세와 그 10%가 나란히 나갔을 때만이다
  const l = (id, g, word, date = '2026-11-20') => line(id, date, g, word), hold = (seen, more = {}) => at(shop('2026-11-24', {pays: [free('2026-10', 30000)], wage: {held: [crew('2026-10', 100000)]}, seen, ...more}), 'hold-2026-10'), pair = [l('a', 133900, '국세'), l('b', 13390, '지방세')];
  let v = hold(pair); assert.deepEqual([v.g, v.done, v.late, v.ask, v.why], [143000, false, true, {date: '2026-11-20', g: 147290, ids: ['a', 'b']}, '11월 20일에 나간 147,290원이 이 세금이었으면 적어 주세요. 장부로 센 143,000원과 달라 저절로 적지 않았습니다.']);
  assert.deepEqual([[pair[0]], [l('a', 133900, '원천세')], [pair[0], l('b', 20000, '지방세')], [l('a', 400000, '국세'), l('b', 40000, '지방세')]].map(s => hold(s).ask?.g), [undefined, 133900, undefined, undefined], '짝이 없는 「국세」와 두 배가 넘는 것은 무엇인지 모른다');
  // 원천세라고 적혔으면 금액이 크게 달라도 여쭙는다
  assert.equal(hold([l('a', 400000, '국세 원천세')]).ask.g, 400000);
  // 나간 돈이 낼 금액에 못 미치면, 이 세금이 맞아도 남을 금액(rest)과 그때 적을 몫(by)을 함께 준다. 지방소득세가 나란히 나간 것이 없으면 그것만 남는다. 끝자리가 다른 1천 원까지는 봐준다
  const got = (...s) => { const {ask, why} = hold(s); return [ask.g, ask.rest, ask.by, why.split('. ').at(-1)]; }, short = {crew: [100000, 10000], free: [12000, 1200]}, nation = {crew: [100000, 0], free: [30000, 0]}, plain = '장부로 센 143,000원과 달라 저절로 적지 않았습니다.';
  assert.deepEqual([got(l('a', 112000, '국세'), l('b', 11200, '지방세')), got(l('a', 112000, '원천세')), got(l('a', 130900, '원천세')), got(l('a', 129500, '국세'), l('b', 12950, '지방세'))], [[123200, 19800, short, '적으시면 나머지 19,800원은 낼 돈으로 남습니다.'], [112000, 31000, {crew: [100000, 0], free: [12000, 0]}, '적으시면 나머지 31,000원은 낼 돈으로 남습니다.'], [130900, 13000, nation, '적으시면 지방소득세 13,000원은 낼 돈으로 남습니다.'], [142450, undefined, undefined, plain]]);
  // 그렇게 적으신 뒤에는 남은 것만 낼 돈이고, 답하신 줄은 다시 여쭙거나 다른 세금에 쓰지 않는다
  const told = (by, ...s) => hold(s, mark('hold-2026-10', '2026-11-20', by, {ids: s.map(x => x.id), rest: true})); v = told(short, l('a', 112000, '국세'), l('b', 11200, '지방세')); assert.deepEqual([v.g, v.done, v.ask, v.hold.state, v.ids, v.why], [19800, false, undefined, 'fix', ['a', 'b'], '지금까지 123,200원을 내셨고, 장부로 센 금액은 143,000원입니다. 홈택스에서 고쳐 신고하고 나머지를 내 주세요.']);
  v = told(nation, l('a', 130900, '원천세')); assert.deepEqual([v.g, v.done, v.ask, v.hold.state, v.why], [13000, false, undefined, 'new', '직원과 프리랜서에게 주실 때 떼어 둔 지방소득세입니다. 위택스에서 냅니다. 냈다고 적으신 소득세 130,000원은 뺐습니다.']);
  // 두 분의 것을 따로 내신 뒤에 직원의 몫이 늘었다. 강사의 것은 꼭 맞고, 직원의 것은 여쭙는다. 답하셔도 늘어난 22,000원은 남는다
  v = hold([l('a', 100000, '국세'), l('b', 10000, '지방세'), l('c', 30000, '국세'), l('d', 3000, '지방세')], {wage: {held: [crew('2026-10', 120000)]}}); assert.deepEqual([v.g, v.part.g, v.ask.g, v.ask.rest, v.ask.by], [132000, 33000, 110000, 22000, {crew: [100000, 10000], free: [30000, 3000]}]);
  // 다 냈다고 적으신 143,000원은 통장에 가산세가 붙어 보여도 그 돈이다. 그 뒤에 강사료가 늘어도 그 줄을 새로 늘어난 세금으로 여쭙지 않고, 뒤에 따로 나간 줄만 여쭙는다
  const full = {crew: [100000, 10000], free: [30000, 3000]}, more = (day, ...s) => hold(s, {pays: [free('2026-10', 160000)], ...mark('hold-2026-10', day, full)}); assert.deepEqual([more('2026-11-20', ...pair), more('2026-11-18', ...pair)].map(v => [v.g, v.ask]), [[143000, undefined], [143000, undefined]]);
  v = more('2026-11-18', ...pair, l('c', 90000, '국세', '2026-11-23'), l('d', 9000, '지방세', '2026-11-23')); assert.deepEqual([v.g, v.ask.g, v.ask.rest, v.ask.ids], [143000, 99000, 44000, ['c', 'd']]);
  // 두 세금 가운데 하나는 제때 내셨고 다른 하나만 늦어 금액이 다르면, 나란히 나간 것이 없어도 남은 것과 가까운 금액으로 여쭙는다. 「지방세」뿐인 줄은 자동차세일 수 있고, 두 배가 넘거나 절반에 못 미치면 다른 돈이다
  const paid = l('n', 130000, '국세 원천세', '2026-11-09'), late = (g, word) => { const v = hold([paid, l('t', g, word)]); return [v.g, v.ask?.g, v.ask?.rest]; }; assert.deepEqual(['지방소득세', '위택스 지방소득세', '원천세 지방소득세', '지방세 특별징수', '지방소득세 가산세', '지방소득세(특별징수)', '지방세'].map(word => late(13390, word)), [...Array(6).fill([13000, 13390, undefined]), [13000, undefined, undefined]]);
  assert.deepEqual([[26001, '지방소득세'], [6499, '지방소득세'], [9000, '지방소득세']].map(x => late(...x)), [[13000, undefined, undefined], [13000, undefined, undefined], [13000, 9000, 4000]]); const nov = hold([paid, l('t', 13390, '지방소득세')]); assert.deepEqual([nov.ask, nov.why], [{date: '2026-11-20', g: 13390, ids: ['t']}, '11월 20일에 나간 13,390원이 이 세금이었으면 적어 주세요. 장부로 센 13,000원과 달라 저절로 적지 않았습니다.']);
  assert.deepEqual([hold([l('t', 13390, '지방소득세')], mark('hold-2026-10', '2026-11-09', nation, {ids: ['n'], rest: true})), hold([l('t', 13000, '지방소득세', '2026-11-09'), l('n', 133900, '국세')]), hold([l('t', 13000, '지방소득세', '2026-11-09'), l('n', 300000, '국세')])].map(v => [v.g, v.hold.owe, v.ask?.g]), [[13000, [0, 13000], 13390], [130000, [130000, 0], 133900], [130000, [130000, 0], undefined]]);
  // 다 내셨다고 적으신 분이 있는 달에 다른 분의 소득세만 더 나갔다. 낸 소득세라고 말하는 금액에 지방소득세를 넣지 않는다
  v = hold([], mark('hold-2026-10', '2026-11-20', {crew: [100000, 10000], free: [30000, 0]}, {ids: ['a'], rest: true, past: [{date: '2026-11-09', at: '2026-11-09', by: {crew: [100000, 10000]}}]})); assert.deepEqual([v.g, v.hand, v.why], [3000, true, '프리랜서에게 주실 때 떼어 둔 지방소득세입니다. 위택스에서 냅니다. 냈다고 적으신 소득세 130,000원은 뺐습니다.']);
  // 아니라고 하셨거나 냈다고 적으셨으면 다시 여쭙지 않는다
  assert.deepEqual([hold(pair, {note: {'hold-2026-10': {not: ['a', 'b']}}}), hold(pair, mark('hold-2026-10', '2026-11-20', {crew: [100000, 10000], free: [30000, 3000]}))].map(v => [v.done, v.ask]), [[false, undefined], [true, undefined]]);
});

test('4대보험료와 지급명세서: 직원 급여는 2026년까지 반기, 2027년부터 달마다 적어 낸다', () => {
  const wage = {ins: [{month: '2026-11', g: 480000, done: false}], papers: [{from: '2026-07', to: '2026-12', daily: false, done: false}, {from: '2027-01', to: '2027-01', daily: false, done: false}, {from: '2026-12', to: '2026-12', daily: true, done: true}]}, list = shop('2027-01-08', {wage, pays: [free('2027-01', 0, 0, '2027-02-09')]});
  assert.deepEqual(list.filter(v => v.type === 'paper').map(v => [v.key, v.date, v.done, !!v.staff]), [['day-2026-12', '2027-02-01', true, true], ['slip-2026H2', '2027-02-01', false, true], ['paper-2027-01', '2027-03-02', false, false], ['slip-2027-01', '2027-03-02', false, true]]); assert.deepEqual(list.filter(v => v.type === 'sheet').map(v => [v.key, v.date]), [['sheet-2026', '2027-03-10'], ['sheet-2027', '2028-03-10']]);
  // 같은 달의 것이어도 직원과 프리랜서의 서류는 다르다. 프리랜서의 것은 여기서 적으시고, 반기마다 내도 된다는 말은 직원의 것에만 붙는다
  assert.equal(at(list, 'paper-2027-01').why, '프리랜서에게 준 돈을 홈택스에 적어 냅니다. 낼 돈은 없습니다.'); assert.match(at(list, 'slip-2027-01').why, /^직원에게 준 돈을 .* 반기마다 내셔도 가산세가 없습니다\.$/);
  const one = done => shop('2027-02-20', {pays: [free('2027-01', 30000, 3000, '2027-02-09')], wage: {papers: [{from: '2027-01', to: '2027-01', daily: false, done}]}}), said = l => ['paper-2027-01', 'slip-2027-01'].map(k => at(l, k).done); assert.deepEqual([said(one(true)), said(one(false))], [[false, true], [false, false]], '직원의 것을 내셨어도 프리랜서의 것은 남는다');
  // 하루씩 일한 분의 것은 달마다 둘이다: 다음 달 15일까지의 근로내용 확인신고서와 말일까지의 지급명세서
  const day = {from: '2026-12', to: '2026-12', daily: true, done: false}, both = shop('2027-01-08', {wage: {papers: [{...day, work: true, due: '2027-01-15'}, {...day, done: true}]}}); assert.deepEqual(both.filter(v => ['work', 'paper', 'sheet'].includes(v.type)).map(v => [v.key, v.type, v.date, v.name, v.done, v.staff]), [['work-2026-12', 'work', '2027-01-15', '12월 근로내용 확인신고서', false, true], ['day-2026-12', 'paper', '2027-02-01', '12월 일당 지급명세서', true, true]]);
  // 보험마다 따로 빠진 것을 더한다. 연금만 빠졌거나 건강보험만 빠졌으면 나머지가 남은 것이고, 건강보험만 빠진 것보다도 적으면 이 가게의 것인지 모른다
  const ins = seen => at(shop('2026-12-24', {wage, seen}), 'ins-2026-11'), l = [line('n', '2026-12-10', 225000, '국민연금', {ins: true}), line('h', '2026-12-11', 180000, '건강보험', {ins: true})]; assert.deepEqual([ins(l).done, ins(l).g, ins(l).ids], [true, 405000, ['n', 'h']]);
  assert.deepEqual([[l[0]], [l[1]]].map(ins).map(v => [v.done, v.late, v.g, v.part]), [[false, true, 255000, {date: '2026-12-10', g: 225000}], [false, true, 300000, {date: '2026-12-11', g: 180000}]]); assert.deepEqual([ins([line('g', '2026-12-10', 150000, '고용보험', {ins: true})])].map(v => [v.done, v.g, v.part]), [[false, 480000, undefined]]);
  assert.equal(ins([line('t', '2026-12-10', 264000, '사회보험통합징수', {ins: true})]).done, true, '두루누리 지원을 받는 가게의 고지는 계산한 금액의 55%쯤이다');
});

test('통장의 세금 줄: 말로 가르고, 무엇인지 모르는 것은 때와 금액으로 맞춘다', () => {
  assert.deepEqual(['국세 부가가치세', '원천징수세액', '국세 근로소득세', '지방소득세', '지방세 특별징수', '종합소득세', '소득세 중간예납', '법인세', '국세청 홈택스', '소득세', '지방세', '지방세 등록면허세', '국세 양도소득세', '과태료', '만든상회'].map(wordOf), ['vat', 'hold', 'hold', 'local', 'hold', 'income', 'income', 'corp', 'state', 'state', 'town', 'other', 'other', 'other', '']);
  const vats = {'2026H2': tax(2000000, 0, {last: '2026-12-31'})}, vat = (seen, today = '2027-02-20', more = {}) => at(shop(today, {vats, seen, ...more}), 'vat-2026H2');
  assert.deepEqual([vat([line('a', '2027-01-25', 1990000, '국세')]).g, vat([line('a', '2027-01-25', 1990000, '국세')]).sure], [1990000, true]); assert.equal(vat([line('a', '2027-01-25', 900000, '국세')]).late, true, '반에 못 미치는 국세는 무엇인지 모른다');
  const twice = vat([line('a', '2027-01-25', 1200000, '국세 부가세'), line('b', '2027-02-10', 800000, '국세 부가세')]); assert.deepEqual([twice.g, twice.paid, twice.ids], [2000000, {date: '2027-02-10', g: 2000000}, ['a', 'b']], '나눠 내신 것은 더한다');
  assert.equal(vat([line('a', '2027-01-25', 2000000, '국세 부가세')], '2027-02-20', {note: {'vat-2026H2': {not: ['a']}}}).late, true, '다른 돈이라고 하신 줄은 다시 맞추지 않는다');
  // 자동차세와 재산세는 지방소득세가 아니다. 「지방세」라고만 적힌 것은 금액을 알 때만 맞춘다
  const local = (word, income = null, date = '2027-05-31') => at(shop('2027-06-10', {vats, income, seen: [line('c', date, 260000, word)]}), 'local-2026')?.done, know = local => taxes({2026: {g: 100000, local}}); assert.deepEqual([local('지방소득세'), local('지방세'), local('지방세 등록면허세'), local('지방세', know(250000)), local('지방세', know(10000)), local('지방세 자동차세', know(250000)), local('지방세', know(250000), '2027-04-30')], [true, undefined, undefined, true, false, false, false]);
});

test('금액을 모르는 세금에 다른 세금을 붙이지 않는다', () => {
  // 11월 10일에 「국세」라고만 적혀 나간 30,000원은 10월의 원천세다. 중간예납은 50만 원부터 걷는다
  const pays = [free('2026-10', 30000)], seen = [line('a', '2026-11-10', 30000, '국세'), line('b', '2026-11-10', 3000, '지방세')], nov = (more = [], x = {}) => shop('2026-11-20', {born: '2025', pays, seen: [...seen, ...more], ...x}), mid = l => at(l, 'mid-2026');
  assert.deepEqual([at(nov(), 'hold-2026-10').done, mid(nov()).done, mid(nov()).g], [true, false, null]); assert.deepEqual(['국세', '종합소득세', '소득세 중간예납'].map(word => mid(nov([line('c', '2026-11-16', 900000, word)])).done), [false, true, true]); assert.deepEqual(['종합소득세', '소득세 중간예납'].map(word => mid(nov([line('c', '2026-11-16', 400000, word)])).done), [false, true]);
  // 금액을 알면 「국세」뿐인 줄도 때와 금액으로 맞춘다
  assert.equal(mid(nov([line('c', '2026-11-16', 750000, '국세')], {note: {'mid-2026': {g: 750000}}})).done, true);
  // 4월의 예정고지를 5월 3일에 늦게 내셨고 「국세」라고만 적혔다. 장부가 미리 낸 부가세였는지 여쭙는 동안은 종합소득세로도 보지 않는다. 무슨 세금인지 적혀 있으면 그대로 찾고, 원 단위까지 맞는 뗀 세금도 그대로다
  const may = (word, more, x = {}) => shop('2027-05-06', {income: taxes({2026: {g: 1700000, local: 170000}}), seen: [line('d', '2027-05-03', 1500000, word, more)], ...x}), paid = l => ['income-2026', 'hold-2027-04'].map(k => at(l, k)?.done);
  assert.deepEqual([paid(may('국세', {ask: true})), paid(may('국세')), paid(may('국세 종합소득세', {ask: true}))], [[false, undefined], [true, undefined], [true, undefined]]); assert.deepEqual(paid(may('국세', {ask: true}, {pays: [free('2027-04', 1500000, 0)]})), [false, true]);
  // 종합소득세 갈래에 내셨다고 적으신 것은 낸 날만 찾는 것이라, 여쭙는 줄이어도 맞춘다
  const nov3 = taxes({2025: {g: 1500000, local: 150000}}, {2026: {g: 750000, paid: 750000}}), day = more => mid(shop('2026-11-20', {income: nov3, seen: [line('e', '2026-11-03', 750000, '국세', more)]})); assert.deepEqual([day({ask: true}).bank, day({}).bank], [true, true]);
});

test('일부만 나간 세금은 나머지를 아직 낼 돈으로 둔다. 예상의 반이 넘으면 다 낸 것으로 본다', () => {
  const vat = (seen, more = {}) => at(shop('2027-01-20', {vats: {'2026H2': tax(1000000, 0, {last: '2026-12-31'})}, seen, ...more}), 'vat-2026H2'), a = line('a', '2027-01-12', 300000, '국세 부가세 분납'), b = line('b', '2027-01-15', 150000, '국세 부가세 분납'), c = line('c', '2027-01-18', 200000, '국세 부가세 분납');
  let v = vat([a]); assert.deepEqual([v.g, v.done, v.sure, v.bank, v.part], [700000, false, false, undefined, {date: '2027-01-12', g: 300000}]); assert.equal(v.why, '1월 12일에 300,000원이 나간 것을 보았습니다. 예상한 1,000,000원에 못 미쳐 나머지를 아직 낼 돈으로 둡니다.');
  v = vat([b, a]); assert.deepEqual([v.g, v.part], [550000, {date: '2027-01-15', g: 450000}]); assert.match(v.why, /^1월 15일까지 450,000원이 나간/); v = vat([a, b, c]); assert.deepEqual([v.g, v.done, v.paid, v.part], [650000, true, {date: '2027-01-18', g: 650000}, undefined]);
  // 고지서의 금액을 적으셨으면 다 차야 한다. 남은 돈이 있어도 1월의 신고에서는 고지된 만큼 뺀다
  const vats = {'2026H1': tax(2000000, 0, {last: '2026-06-30'}), '2026H2': tax(3000000, 0, {prepaid: 600000, last: '2026-12-31'})}, oct = (g, note, today = '2026-10-20') => shop(today, {vats, seen: [line('p', '2026-10-19', g, '국세 부가세 예정고지', {prepaid: true})], note: note ? {'pre-2026-10': {g: note}} : {}}), pre = l => at(l, 'pre-2026-10');
  assert.deepEqual([pre(oct(600000)).done, pre(oct(600000)).g], [true, 600000]); v = pre(oct(600000, 1000000)); assert.deepEqual([v.done, v.g, v.noted, v.part.g], [false, 400000, true, 600000]); assert.match(v.why, /고지서에 적힌 1,000,000원에 못 미쳐/); assert.match(at(oct(600000, 1000000), 'vat-2026H2').why, /^지금까지 쌓인 부가세는 3,000,000원이고, .* 그 가운데 1,000,000원은 10월에 미리 냅니다\.$/); assert.deepEqual([at(oct(600000, 1000000, '2027-01-08'), 'vat-2026H2').g, at(oct(600000, 1000000, '2027-01-08'), 'vat-2026H2').why], [2000000, '지난해 하반기 자료로 계산했습니다. 10월 고지서의 1,000,000원을 뺀 금액입니다.']);
  // 다 내셨다고 적으신 것은 그대로다
  v = vat([a], {paid: {'vat-2026H2': {date: '2027-01-19', g: 1000000}}}); assert.deepEqual([v.g, v.done, v.seen, v.part], [1000000, true, 300000, undefined]); v = vat([a], {paid: {'vat-2026H2': {date: '2027-01-12', g: 300000}}}); assert.deepEqual([v.g, v.done, v.bank, v.seen], [300000, true, true, undefined]);
});

test('금액을 적지 않으신 「냈어요」는 예상으로 남고, 장부가 빼는 줄은 떼어 낼 수 없다고 알린다', () => {
  const may = (paid, more = {}) => at(shop('2027-05-20', {paid: {'income-2026': {date: '2027-05-20', ...paid}}, ...more}), 'income-2026'), later = {income: taxes({2026: {g: 700000, local: 1}})};
  assert.deepEqual([may({}), may({}, later), may({g: 650000, guess: true}, later), may({g: 650000}, later)].map(v => [v.done, v.g, v.sure]), [[true, null, false], [true, 700000, false], [true, 650000, false], [true, 650000, true]]);
  const l = shop('2026-10-28', {...rich, pays: [free('2026-10', 1, 1)], wage: {ins: [{month: '2026-10', g: 5, done: false}]}}), corp = shop('2026-10-28', {...rich, corp: true}); assert.deepEqual([...new Set(l.filter(v => v.lock).map(v => v.type))].sort(), ['ins', 'pre'], '뗀 세금은 여기서 적으시니 잠그지 않는다'); assert.deepEqual([...new Set(corp.filter(v => v.lock).map(v => v.type))], ['corpvat']);
});

test('아직 내지 않은 고지서의 몫을 지금까지 쌓인 금액 옆에 적는다. 통장 앞일이 그만큼을 두 번 빼지 않는다', () => {
  const vats = prepaid => ({'2026H1': tax(2000000, 0, {last: '2026-06-30'}), '2026H2': tax(2000000, 0, {prepaid, last: '2026-10-19'})}), v = at(shop('2026-10-20', {vats: vats(0)}), 'vat-2026H2'), paid = at(shop('2026-10-20', {vats: vats(1000000), seen: [line('p', '2026-10-19', 1000000, '국세 부가세', {prepaid: true})]}), 'vat-2026H2');
  // 111일 동안 2,000,000원이면 184일에는 3,315,315원이고, 거기서 고지서의 1,000,000원을 뺀다
  assert.deepEqual([v.g, v.now, v.still], [2315000, 2000000, 1000000]); assert.deepEqual([paid.g, paid.now, paid.still], [2315000, 1000000, undefined]);
  // 12월 7일까지 160일 동안 4,000,000원이면 184일에는 4,600,000원이다. 고지서의 600,000원을 빼면 지금까지 쌓인 금액과 우연히 같지만, 그 안에 아직 내지 않은 600,000원이 들어 있는 것은 그대로다
  const even = at(shop('2026-12-07', {vats: {'2026H1': tax(2000000, 0, {last: '2026-06-30'}), '2026H2': tax(4000000, 0, {last: '2026-12-07'})}, note: {'pre-2026-10': {g: 600000}}}), 'vat-2026H2'); assert.deepEqual([even.g, even.now, even.still], [4000000, 4000000, 600000]);
});

test('어떤 가게라도 차례가 맞고, 열쇠가 겹치지 않고, 모르는 금액은 0이 아니라 null이고, 말에 흠이 없다', () => {
  let s = 20261224; const rnd = n => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s >> 8) % n; }, one = l => l[rnd(l.length)], yes = () => rnd(2) === 1;
  for (let i = 0; i < 800; i++) {
    const said = () => ({a: one([0, rnd(90000)]), b: one([0, rnd(9000)]), at: one(['', '2026-01-10'])}), part = p => one([p, p, {...p, said: said()}, {...p, said: {a: p.a, b: p.b, at: ''}}, {...p, n: 0, pay: 0, a: 0, b: 0, ...(p.rows ? {rows: []} : {names: []}), said: said()}]), by = () => one([{}, {crew: [rnd(90000), rnd(9000)]}, {free: [rnd(90000), 0], crew: [0, 0]}]);
    const today = one(['2026-01-01', '2026-01-26', '2026-02-10', '2026-04-10', '2026-05-31', '2026-07-01', '2026-07-27', '2026-10-05', '2026-11-30', '2026-12-31', '2027-01-01', '2027-01-25', '2027-02-10', '2027-03-02', '2027-07-26', '2027-12-31']), kinds = one(['normal', 'simple', 'free', [{from: '', kind: 'simple'}, {from: '2026-07-01', kind: 'normal'}], [{from: '', kind: 'normal'}, {from: '2027-07-01', kind: 'simple'}], [{from: '', kind: 'free'}, {from: '2026-07-01', kind: 'normal'}]]), months = [0, 1, 2, 3].map(n => monthShift(today.slice(0, 7), -n));
    const x = {today, kinds, corp: rnd(5) === 0, born: one(['', '', '2024', '2026', '2026-05', '2025-11']), billed: one([() => true, () => false, yy => Number(yy) === 2026]), cut: one([() => true, () => false]), half: one([undefined, [], [{from: today.slice(0, 4) + '-01', on: true}], [{from: '2026-01', on: true}, {from: '2026-07', on: false}]]), vat: p => (rnd(4) ? tax(rnd(9000000), rnd(4000000), {credit: rnd(300000), prepaid: yes() ? rnd(2000000) : 0, exempt: rnd(6) === 0, last: p.to < today ? p.to : today}) : null), miss: p => (rnd(3) ? [] : [p.from.slice(0, 7)]),
      pays: months.flatMap(month => one([[], [part(free(month, rnd(90000), rnd(9000)))]])), wage: {held: months.map(month => part(crew(month, one([0, rnd(90000)]), one([0, rnd(9000)])))), ins: months.map(month => ({month, g: 1 + rnd(900000), done: yes()})), papers: months.flatMap(month => [{from: month, to: month, daily: yes(), done: yes()}, ...(yes() ? [{from: month, to: month, daily: true, work: true, due: nextOpen(monthShift(month, 1) + '-15'), done: yes()}] : [])])},
      income: yes() ? taxes(Object.fromEntries([2025, 2026, 2027].map(yy => [yy, one([null, {g: null, local: null, timely: {g: rnd(3000000), local: rnd(300000)}}, {g: rnd(4) ? rnd(5000000) : 0, local: rnd(4) ? rnd(500000) : 0, ...(yes() ? {timely: {g: rnd(3000000), local: rnd(300000)}} : {}), back: yes(), guess: yes(), less: one([0, rnd(900000)]), ahead: yes(), ask: yes(), lost: yes(), date: `${yy + 1}-${one(['05-31', '06-30'])}`, told: today >= `${yy + 1}-05-20` && yes() ? `${yy + 1}-05-20` : ''}])])), Object.fromEntries([2025, 2026, 2027, 2028].map(yy => [yy, one([null, {g: 0}, {g: one([null, 500000 + rnd(900000)]), sure: yes(), holes: yes(), paid: today >= `${yy}-11-01` ? one([null, 0, 600000]) : null}])]))) : null, note: {'pre-2026-10': one([{none: true}, {g: 700000}, {}]), 'mid-2026': one([{none: true}, {}])}, paid: {...(yes() ? {'pre-2026-04': {date: '2026-04-20', g: 600000}} : {}), ...Object.fromEntries(months.filter(() => rnd(3) === 0).map(m => ['hold-' + m, {date: today, by: by(), past: one([[], [{date: '2026-01-05', by: by()}]])}]))}, filed: yes() ? {'2026H1': '2026-07-20', '2025Y': '2026-01-20'} : {}, payer: yes(), bank: one([null, {from: '2025-01-01', to: today}]), seen: ['국세', '국세 부가세', '지방세', '종합소득세', '원천세', '법인세', '국세 부가세 분납'].map((word, n) => line('s' + n, monthShift(today.slice(0, 7), -rnd(6)) + '-2' + rnd(8), 100000 + rnd(3000000), word, {prepaid: rnd(6) === 0}))};
    // 11월에 여쭌 줄은 통장의 줄 가운데 있다
    if (x.income) x.income.lines = x.seen.filter(() => yes()).map(({date, g}) => ({date, g, v: one(['', 'pre', 'other'])}));
    const list = duesOf(x), what = `${i}번째 가게(${today})`; assert.equal(new Set(keys(list)).size, list.length, what);
    // 금액을 모르는 채 기한이 지난 것은, 아직 신고하지 않은 부가세가 거기에 달린 고지와 간이과세자의 7월 신고뿐이다
    const hangs = v => v.g === null && v.key.startsWith('pre-') && (v.act === 'pay' || v.type === 'vat') && list.some(w => w.type === 'vat' && !w.done && !w.late && w.date > v.date && gap(v.date, w.date) < 200);
    list.forEach((v, n) => {
      assert.ok(!n || list[n - 1].date <= v.date, what); assert.equal(nextOpen(v.date), v.date, what + v.key); assert.ok(v.g === null || Number.isSafeInteger(v.g) && v.g >= 0, `${what} ${v.key} ${v.g}`); assert.ok(!(v.done && v.late) && (!v.done || v.none || v.paid) && (!v.late || v.date < today && (v.g > 0 || v.type === 'hold' || hangs(v) || v.g === 0 && gap(v.date, today) <= ({shop: 120, vat: 120, income: 120, local: 120, paper: 30, work: 30, sheet: 90}[v.type] || 0))), `${what} ${JSON.stringify(v)}`); assert.ok(!v.part || !v.done && v.g > 0 && v.part.g > 0 && v.ids.length, `${what} ${JSON.stringify(v)}`); assert.deepEqual(['keep', 'must', 'want', 'got', 'known', 'words', 'bits', 'told'].filter(k => k in v), [], what);
      // 뗀 세금: 끝나지 않은 것에만 화면 값이 있고, 지금 낼 것의 합이 g다. 통장 앞일이 뺄 몫에는 그 돈이 한 번 들어 있다
      if (v.type === 'hold') { assert.equal(!!v.hold, !v.done, what); if (v.hold) { assert.equal(v.hold.owe[0] + v.hold.owe[1], v.g, `${what} ${JSON.stringify(v)}`); assert.equal(sum(v.rests.filter(r => !r.done), r => r.g), v.g, `${what} ${JSON.stringify(v)}`); } assert.ok(v.rests.every(r => r.g > 0 && r.date !== undefined), what); }
      assert.ok(v.why && v.name && ['pay', 'file', 'both'].includes(v.act) && v.open <= v.date, what + v.key); assert.doesNotMatch(v.why + v.name, /[·—–]|undefined|NaN|null|\[object|환급| {2}|,\.|\.\.|원원|쯤쯤/, `${what}: ${v.why}`); assert.ok(gap(today, v.date) < 800, what);
    });
  }
});
