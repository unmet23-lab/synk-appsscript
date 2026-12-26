'use strict';
// 솔리오 급여의 셈(2026-12-24). 기대값은 코드가 아니라 손으로 계산해 적었다. 이름과 금액은 모두 지어낸 값이다.
const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const C = require('../src/solio-wage-calc.cjs');
const R = require('../src/solio-wage-rates.cjs');
const D = require('../src/solio-tax-days.cjs');

const person = more => ({id: 's1', name: '김가상', kind: 'month', pay: 2500000, meal: 0, days: '12345', mins: 480, payday: 10, lag: 1, start: '2024-03-04', end: '', from: '2026-12', age: '', ...more});
const cutsOf = s => Object.values(s.cuts), shopOf = s => Object.values(s.shop);

test('간이세액표: 월급여 77만 원부터 1천만 원까지 원문의 칸과 하나도 다르지 않다', () => {
  // 소득세법 시행령 별표 2(대통령령 제36129호)에서 읽은 천 원 단위 구간과 가족 1명부터 11명까지의 세액을 줄마다 이은 글의 지문
  const steps = [[770, 1500, 5], [1500, 3000, 10], [3000, 10000, 20]], rows = steps.flatMap(([from, to, step]) => Array.from({length: (to - from) / step}, (_, i) => [from + i * step, from + (i + 1) * step]));
  const text = rows.map(([lo, hi]) => [lo, hi, ...Array.from({length: 11}, (_, n) => R.monthTax(lo * 1000, n + 1))].join(',')).join('\n');
  assert.equal(rows.length, 646);
  assert.equal(createHash('sha256').update(text).digest('hex'), '78e6a9f83b927da2d62d6c9b6a7b094cb9b07a6d78afea29e8fd6612d6bf39f5');
  // 구간의 끝까지 같은 세액이고, 다음 구간에서 바뀐다
  assert.equal(R.monthTax(2519999), R.monthTax(2510000)); assert.notEqual(R.monthTax(2520000), R.monthTax(2510000));
});
test('간이세액표: 1천만 원을 넘는 월급, 자녀, 열한 명이 넘는 가족', () => {
  assert.deepEqual([14e6, 28e6, 3e7, 45e6, 87e6].map(n => R.monthTax(n)), [2904400, 8118000, 8902000, 14902000, 32542000]);
  // 자녀 세액공제: 한 명 20,830원, 두 명 45,830원, 셋째부터 33,330원씩 더. 별표 2 제3호. 10원 아래는 버린다
  const base = R.monthTax(5000000, 4);
  assert.equal(R.monthTax(5000000, 4, 1), Math.floor((base - 20830) / 10) * 10); assert.equal(R.monthTax(5000000, 4, 2), Math.floor((base - 45830) / 10) * 10); assert.equal(R.monthTax(5000000, 5, 3), Math.floor((R.monthTax(5000000, 5) - 79160) / 10) * 10);
  assert.equal(R.monthTax(2000000, 4, 2), 0);
  // 열두 명째부터는 열 명과 열한 명의 차이만큼 더 뺀다
  const ten = R.monthTax(9000000, 10), eleven = R.monthTax(9000000, 11); assert.equal(R.monthTax(9000000, 13), eleven - (ten - eleven) * 2);
  assert.equal(R.monthTax(760000), 0);
  // 별표 2의 마지막 줄, 월급여 1천만 원의 열한 칸
  assert.deepEqual(Array.from({length: 11}, (_, n) => R.monthTax(1e7, n + 1)), [1507400, 1431570, 1200840, 1170840, 1140840, 1110840, 1080840, 1050840, 1020840, 990840, 960840]);
});
test('해마다 바뀌는 값은 날짜로 고른다', () => {
  const at = d => [R.on(R.MIN, d).hour, R.on(R.NP, d).rate, R.on(R.HI, d).rate, R.on(R.LC, d).of, R.on(R.EI, d).rate, R.on(R.WC, d).rate];
  assert.deepEqual(at('2026-10-31'), [10320, 4750, 3595, [9448, 71900], 900, 950]); assert.deepEqual(at('2026-12-31'), [10320, 4750, 3595, [1314, 10000], 900, 950]);
  assert.deepEqual(at('2027-01-01'), [10700, 5000, 3595, [1390, 10000], 1000, 950]);
  assert.equal(R.on(R.NP, '2033-05-01').rate, 6500);
  // 공포되지 않은 값에는 표가 있다
  assert.equal(R.on(R.EI, '2027-01-01').plan, true); assert.equal(R.on(R.EI, '2026-12-31').plan, undefined);
});

test('장기요양보험료는 2026년 10월분까지 두 요율을 나눈 그대로, 11월분부터 반올림한 비율로 센다', () => {
  // 보수 500만 원의 건강보험료는 179,750원이다. 179,750 × 0.9448 ÷ 7.19 = 23,620원이고, 179,750 × 13.14% = 23,619.15원이라 11월부터는 23,610원이다. 2027년은 × 13.90% = 24,985.25원이다
  assert.deepEqual(['2026-07', '2026-10', '2026-11', '2026-12', '2027-01'].map(m => { const {cuts, shop} = C.slip(person({pay: 5000000, from: '2026-07'}), m, {}, {crew: false}); return [cuts.hi, cuts.lc, shop.lc]; }), [[179750, 23620, 23620], [179750, 23620, 23620], [179750, 23610, 23610], [179750, 23610, 23610], [179750, 24980, 24980]]);
});
test('월급 250만 원 직원: 2026년 12월분과 2027년 1월분', () => {
  const dec = C.slip(person(), '2026-12', {}, {crew: false});
  assert.deepEqual(dec.lines, [{k: 'base', name: '기본급', n: 2500000, how: ''}]);
  // 국민연금 2,500,000 × 4.75%, 건강보험 × 3.595%, 장기요양은 89,870 × 13.14%, 고용보험 × 0.9%, 소득세는 간이세액표, 지방소득세는 그 10%
  assert.deepEqual(dec.cuts, {np: 118750, hi: 89870, lc: 11800, ei: 22500, a: 35600, b: 3560});
  assert.equal(dec.cut, 282080); assert.equal(dec.send, 2217920);
  // 사장님 몫: 고용보험은 0.9%에 0.25%를 더하고, 산재보험은 0.95%다
  assert.deepEqual(dec.shop, {np: 118750, hi: 89870, lc: 11800, ei: 28750, wc: 23750});
  assert.equal(dec.plan, undefined);
  const jan = C.slip(person(), '2027-01', {}, {crew: false});
  assert.deepEqual(jan.cuts, {np: 125000, hi: 89870, lc: 12490, ei: 25000, a: 35600, b: 3560}); assert.equal(jan.send, 2208480);
  assert.deepEqual(jan.shop, {np: 125000, hi: 89870, lc: 12490, ei: 31250, wc: 23750}); assert.equal(jan.plan, true);
});
test('식대 20만 원이 든 월급 250만 원: 230만 원에만 세금과 보험료를 센다', () => {
  const s = C.slip(person({meal: 200000}), '2026-12', {}, {crew: false});
  assert.deepEqual(s.lines.map(x => [x.name, x.n]), [['기본급', 2300000], ['식대', 200000]]); assert.equal(s.g, 2500000); assert.equal(s.free, 200000); assert.equal(s.taxed, 2300000);
  assert.deepEqual(cutsOf(s), [109250, 82680, 10860, 20700, 29160, 2910]); assert.equal(s.send, 2244440); assert.deepEqual(shopOf(s), [109250, 82680, 10860, 26450, 21850]);
  // 20만 원을 넘는 식대는 그 넘는 몫에 세금이 붙는다
  const more = C.slip(person({meal: 300000}), '2026-12', {}, {crew: false}); assert.equal(more.free, 200000); assert.equal(more.taxed, 2300000);
});
test('주 14시간 알바: 주휴수당은 없고, 한 달로는 60시간이 넘어 국민연금과 건강보험에 드신 분인지 여쭌다', () => {
  // 2026년 12월의 토요일은 네 번, 일요일도 네 번이다. 여드레 × 7시간 = 56시간
  const p = person({kind: 'hour', pay: 10320, days: '06', mins: 420}), s = C.slip(p, '2026-12', {}, {crew: false});
  assert.deepEqual(s.lines, [{k: 'base', name: '기본급', n: 577920, how: '56시간 × 10,320원'}]);
  // 정하시기 전에는 뗀다. 한 달 보수 14시간 × 365 ÷ 84 × 10,320원 = 627,800원에서 627,000원 × 4.75%, 627,800원 × 3.595%, 22,560원 × 13.14%
  assert.deepEqual([s.asks, s.gray], [['enrolled'], ['np', 'hi']]); assert.deepEqual(cutsOf(s), [29780, 22560, 2960, 5200, 0, 0]); assert.equal(s.send, 517420);
  // 들지 않은 분이면 고용보험만 뗀다
  const out = C.slip({...p, enrolled: false}, '2026-12', {}, {crew: false}); assert.deepEqual(cutsOf(out), [0, 0, 0, 5200, 0, 0]); assert.equal(out.send, 572720); assert.deepEqual(shopOf(out), [0, 0, 0, 6640, 5490]); assert.deepEqual([out.why, out.asks, out.gray], [{np: 'short', hi: 'short', ei: ''}, [], undefined]);
  const yes = C.slip({...p, enrolled: true}, '2026-12', {}, {crew: false}); assert.deepEqual([yes.send, yes.asks], [517420, []]);
  // 한 달 60시간은 한 주 13시간 48분과 49분 사이다. 그보다 짧으면 여쭙지 않고 떼지 않으며, 앞에 드셨다고 하셨어도 시간이 줄면 규칙대로다
  const at = (mins, more) => C.slip(person({kind: 'hour', pay: 12000, days: '6', mins, ...more}), '2026-11', {}, {crew: false}); assert.deepEqual([at(828).asks, at(828).why.np, at(829).asks, at(828, {enrolled: true}).why.np, at(900, {enrolled: false}).why.np], [[], 'short', ['enrolled'], 'short', '']);
  // 60세가 넘으셨거나 직접 정하신 보험은 여쭙지 않는다
  assert.deepEqual([C.slip({...p, age: 'old'}, '2026-12', {}, {crew: false}).gray, C.slip({...p, np: false, hi: true}, '2026-12', {}, {crew: false}).asks], [['hi'], []]);
});
test('주 20시간 알바: 주휴수당이 붙고 네 가지 보험을 모두 뗀다', () => {
  // 평일 23일 × 4시간 = 92시간, 주휴는 하루 4시간씩 네 번(일요일이 든 주)
  const s = C.slip(person({kind: 'hour', pay: 10320, days: '12345', mins: 240}), '2026-12', {}, {crew: false});
  assert.deepEqual(s.lines.map(x => [x.name, x.n, x.how]), [['기본급', 949440, '92시간 × 10,320원'], ['주휴수당', 165120, '4시간 × 4번 × 10,320원']]);
  assert.deepEqual(cutsOf(s), [51110, 38690, 5080, 10030, 1740, 170]); assert.equal(s.send, 1007740); assert.deepEqual(shopOf(s), [51110, 38690, 5080, 12810, 10580]);
});
test('일한 시간을 적으면 주휴수당과 떼는 돈이 함께 바뀐다', () => {
  const p = person({kind: 'hour', pay: 10320, days: '12345', mins: 240}), s = C.slip(p, '2026-12', {work: 80 * 60, miss: 1}, {crew: false});
  assert.deepEqual(s.lines.map(x => x.n), [825600, 123840]); assert.equal(s.weeks, 3);
  // 국민연금과 건강보험은 달마다 바뀌는 급여가 아니라 신고한 한 달 보수로 나온다. 고용보험은 이번 달에 드린 돈으로 센다
  assert.equal(s.cuts.np, 51110); assert.equal(s.cuts.hi, 38690); assert.equal(s.cuts.ei, 8540);
  // 고지서에 적힌 보수를 적으면 그것으로 센다
  assert.equal(C.slip({...p, base: 1000000}, '2026-12', {}, {crew: false}).cuts.np, 47500);
});
test('주 15시간의 앞뒤: 주휴수당과 보험이 갈린다', () => {
  const at = mins => C.slip(person({kind: 'hour', pay: 11000, days: '135', mins}), '2026-11', {}, {crew: false});
  assert.equal(at(299).lines.length, 1); assert.deepEqual([at(299).asks, at(300).asks], [['enrolled'], []]);
  const s = at(300); assert.equal(s.lines[1].name, '주휴수당'); assert.equal(s.lines[1].how.startsWith('3시간'), true); assert.ok(s.cuts.np > 0 && s.cuts.hi > 0);
  // 시간이 짧아도 한 달 220만 원부터는 국민연금에 든다
  const p = person({kind: 'hour', pay: 45000, days: '06', mins: 420}), rich = C.slip({...p, enrolled: false}, '2026-11', {}, {crew: false}); assert.equal(rich.why.np, ''); assert.equal(rich.why.hi, 'short'); assert.deepEqual(C.slip(p, '2026-11', {}, {crew: false}).gray, ['hi']);
});
test('다섯 명 이상인 가게: 연장, 야간, 휴일, 빨간 날', () => {
  const p = person({kind: 'hour', pay: 11000, days: '12345', mins: 480}), rec = {work: 160 * 60, over: 600, night: 180, holi: '600,240'};
  // 2026년 10월: 평일 22일 가운데 5일(대체공휴일)과 9일이 빨간 날이라 약속한 날은 스무 날이다
  const s = C.slip(p, '2026-10', rec, {crew: true}), by = Object.fromEntries(s.lines.map(x => [x.k, x.n]));
  assert.equal(by.base, 160 * 11000); assert.equal(by.over, 10 * 5500); assert.equal(by.night, 3 * 5500);
  // 휴일 10시간과 4시간: 여덟 시간까지는 0.5배, 넘은 두 시간은 1배를 더한다
  assert.equal(by.holi, 12 * 5500 + 2 * 11000); assert.equal(by.red, 2 * 8 * 11000);
  // 네 명까지인 가게는 더 드리지 않아도 된다
  assert.deepEqual(C.slip(p, '2026-10', rec, {crew: false}).lines.map(x => x.k), ['base', 'juhyu']);
  // 직원 수를 모르면 다섯 명 이상으로 세고 여쭌다
  const unsure = C.slip(p, '2026-10', rec); assert.deepEqual(unsure.asks, ['crew']); assert.equal(unsure.g, s.g);
});
test('노동절은 몇 명이 일하는 가게든 유급이고, 다른 빨간 날은 다섯 명부터 한 주 15시간 이상인 분에게만 유급이다', () => {
  // 2027년 5월 1일은 토요일이다. 토일에 일하면 열흘 가운데 하루가 노동절이라 아흐레 63시간에 하루치 7시간을 더한다. 한 주 14시간이라 다른 빨간 날은 직원 수와 상관없다
  const p = person({kind: 'hour', pay: 10700, days: '06', mins: 420, enrolled: false}); for (const crew of [false, true]) assert.deepEqual(C.slip(p, '2027-05', {}, {crew}).lines.map(x => [x.name, x.n, x.how]), [['기본급', 674100, '63시간 × 10,700원'], ['노동절 유급', 74900, '7시간 × 1일 × 10,700원']]); assert.deepEqual(C.slip(p, '2027-05').asks, []);
  // 그날도 일했으면 일한 시간에 하루치를 더 드린다
  assert.equal(C.slip(p, '2027-05', {work: 70 * 60}, {crew: false}).g, 77 * 10700);
  // 한 주 20시간이면 다섯 명 이상인 가게의 12월 25일(금요일)도 유급이다. 쉬면 네 명까지인 가게와 금액이 같고, 일하면 그날 몫이 2.5배다
  const q = person({kind: 'hour', pay: 10320, days: '12345', mins: 240}), few = C.slip(q, '2026-12', {}, {crew: false}), many = C.slip(q, '2026-12', {}, {crew: true}), on = C.slip(q, '2026-12', {holi: '240'}, {crew: true}); assert.deepEqual([few.red, many.red, few.g, many.g], [0, 1, 1114560, 1114560]); assert.equal(on.g - many.g, 61920, '4시간 × 10,320원 × 1.5'); assert.equal(on.work, 92 * 60);
  assert.deepEqual(C.slip(q, '2026-12').asks, ['crew']); assert.deepEqual(C.slip(q, '2026-11').asks, []);
});
test('일한 시간을 비워 두고 더 일한 시간만 적어도 그 시간의 시급까지 드린다', () => {
  // 88시간에 두 시간을 더해 90시간이고, 두 시간에는 절반을 더 얹는다
  const q = person({kind: 'hour', pay: 10320, days: '12345', mins: 240}), s = C.slip(q, '2026-12', {over: 120}, {crew: true}); assert.deepEqual(s.lines.filter(x => ['base', 'over'].includes(x.k)).map(x => [x.n, x.how]), [[928800, '90시간 × 10,320원'], [10320, '2시간 × 10,320원 × 0.5']]);
  // 하루 9시간씩 닷새면 한 주에 다섯 시간이 이미 연장이다. 스물두 날이면 22시간이라, 25시간이라고 적으시면 세 시간만 더한다
  const nine = person({kind: 'hour', pay: 10320, days: '12345', mins: 540}); assert.deepEqual([C.slip(nine, '2026-12', {}, {crew: true}), C.slip(nine, '2026-12', {over: 1500}, {crew: true})].map(x => [x.work / 60, x.over / 60]), [[198, 22], [201, 25]]);
});
test('한 주 40시간을 넘긴 시간은 그 주에 실제로 넘긴 날에만 센다', () => {
  // 월요일부터 토요일까지 하루 8시간. 월요일에 들어와 수요일에 그만두면 24시간이라 넘긴 것이 없다
  const six = person({kind: 'hour', pay: 12000, days: '123456', mins: 480}), few = {...six, start: '2026-11-30', end: '2026-12-02'}; assert.deepEqual(['2026-11', '2026-12'].map(m => C.slip(few, m, {}, {crew: true})).map(s => [s.g, s.over]), [[96000, 0], [192000, 0]]);
  // 2026년 12월은 화요일에 시작한다. 5일, 12일, 19일의 토요일이 여덟 시간씩 넘고, 25일(금)을 쉬는 주와 31일(목)에 끊기는 주는 넘지 않는다. 네 명까지인 가게는 25일에도 일한다
  assert.deepEqual([C.planOf(six, '2026-12', true).over, C.planOf(six, '2026-12', false).over], [24 * 60, 32 * 60]);
  // 약속보다 적게 일하셨으면 어느 날 빠지셨는지 모르니, 연장이 가장 많이 남게 연장 없는 주부터 통째로 빠지신 것으로 보고 어림했다고 준다. 208시간 가운데 절반이면 40시간과 32시간짜리 두 주와 32시간을 빼서, 넘긴 토요일 셋 가운데 둘이 남는다
  const half = C.slip(six, '2026-12', {work: 104 * 60}, {crew: true}), all = C.slip(six, '2026-12', {}, {crew: true}); assert.deepEqual([all.work / 60, all.rough, half.over / 60, half.gone / 60, half.rough], [208, undefined, 16, 104, true]); assert.equal(C.slip(six, '2026-12', {work: 104 * 60, over: 0}, {crew: true}).rough, undefined);
  // 날마다 일곱 시간씩 쉬는 날 없이 일하는 11월. 1일(일)은 앞달의 42시간에 이어져 일곱 시간이 모두 넘고, 네 주는 아홉 시간씩 넘고, 30일(월)은 넘지 않아 43시간이다. 열이틀을 빠지셨으면 30일과 온 한 주와 다른 한 주의 나흘에 몰린 것이 가장 많이 남아 두 주의 18시간만 준다. 1일부터 빼면 25시간이 줄어 모자라게 드린다
  const seven = person({kind: 'hour', pay: 12000, days: '0123456', mins: 420}); assert.deepEqual([C.slip(seven, '2026-11', {}, {crew: true}), C.slip(seven, '2026-11', {work: 18 * 420}, {crew: true})].map(s => s.over / 60), [43, 25]);
  // 한 주만 다닌 분(11월 2일부터 7일까지). 48시간 가운데 하루를 빠지면 40시간이라 넘긴 것이 없다. 하루 10시간씩이면 하루를 빠진 50시간에는 하루 두 시간씩 다섯 날이, 다섯 시간만 빠진 55시간에는 거기에 45시간에서 넘은 다섯 시간이 더 남는다
  const one = mins => (work, more = {}) => C.slip({...six, mins, start: '2026-11-02', end: '2026-11-07'}, '2026-11', {work: work * 60, ...more}, {crew: true}); assert.deepEqual([one(480)(48), one(480)(40), one(600)(60), one(600)(50), one(600)(55)].map(s => s.over / 60), [8, 0, 20, 10, 15]); assert.equal(one(480)(40).g, 480000);
  // 쉬는 날에 일한 여덟 시간은 빠진 날을 메우지 않는다
  assert.deepEqual([one(480)(48, {holi: '480'}).over, one(480)(48, {holi: '480'}).gone], [0, 480]);
  // 달마다 센 것을 더하면 한 주씩 센 것과 같다. 한 해를 날마다 따로 걸어 견준다
  for (const [days, mins] of [['123456', 480], ['12345', 540], ['0123456', 400], ['135', 700], ['23456', 495]]) {
    const p = person({kind: 'hour', days, mins}), at = i => new Date(Date.UTC(2026, 0, 5 + i)), weeks = new Map(); let all = 0;
    for (let i = 0; at(i) <= new Date('2026-12-27T00:00:00Z'); i++) { const d = at(i); if (!days.includes(d.getUTCDay()) || d.getUTCMonth() === 4 && d.getUTCDate() === 1) continue; const w = Math.floor(i / 7); weeks.set(w, [...(weeks.get(w) || []), mins]); }
    for (const l of weeks.values()) { const plain = l.reduce((n, m) => n + Math.min(m, 480), 0); all += l.reduce((n, m) => n + m, 0) - plain + Math.max(0, plain - 2400); }
    const months = Array.from({length: 12}, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`), q = {...p, start: '2026-01-05', end: '2026-12-27'}; assert.equal(months.reduce((n, m) => n + C.planOf(q, m, false).over, 0), all, days);
  }
});
test('앞달에 채운 주의 주휴수당과 쉬는 날의 하루치는 이달에 일한 날이 없어도 드린다', () => {
  // 평일 4시간. 10월 26일부터 30일까지 다 일하고 11월 1일 일요일에 그만두면, 11월에는 그 주의 주휴 4시간만 남는다
  const p = person({kind: 'hour', pay: 11000, days: '12345', mins: 240}), last = C.slip({...p, end: '2026-11-01'}, '2026-11', {}, {crew: false}); assert.deepEqual(last.lines, [{k: 'juhyu', name: '주휴수당', n: 44000, how: '4시간 × 1번 × 11,000원'}]);
  // 11월에 하루도 못 나오셨다고 「0」을 적으셔도 그 한 번은 남고, 11월의 주는 모두 없어진다. 앞달을 넘기셨으면 그것도 없다. 이달에 빠진 날이 있는 주를 적으셔도, 앞달에 다 채우신 주의 것은 줄지 않는다
  assert.deepEqual([C.slip(p, '2026-11', {work: 0}, {crew: false}).g, C.slip(p, '2026-11', {work: 0}, {crew: false, idle: true}).g, C.slip(p, '2026-11', {work: 0, miss: 1}, {crew: false}).g], [44000, 0, 44000]);
  // 하루도 못 나오셨어도 다니시는 동안의 노동절(2027년 5월 1일 토요일)은 유급이다. 네 시간 × 11,000원
  for (const crew of [false, true]) assert.deepEqual(C.slip(person({kind: 'hour', pay: 11000, days: '6', mins: 240}), '2027-05', {work: 0}, {crew}).lines, [{k: 'red', name: '노동절 유급', n: 44000, how: '4시간 × 1일 × 11,000원'}]);
  // 앞달의 일할 날을 다 채우셨고 이달에는 쉬는 빨간 날만 든 주의 주휴도 남는다. 2027년 1월 1일은 금요일이다. 네 명까지인 가게에서는 그날이 일할 날이라 나오지 않으시면 없다
  const jan = (crew, idle) => C.slip(person({kind: 'hour', pay: 11000}), '2027-01', {work: 0}, {crew, idle}).lines.map(x => [x.k, x.n]); assert.deepEqual([jan(true), jan(true, true), jan(false)], [[['juhyu', 88000], ['red', 88000]], [['red', 88000]], []]);
  // 앞달에서 이어진 첫 주에 빠지신 날이 있으면 그 주의 주휴도, 그 주의 40시간을 넘긴 시간도 없다. 7월 27일 월요일에 들어와 8월 1일 토요일에 여덟 시간 일하고 2일에 그만둔 분
  const cross = person({kind: 'hour', pay: 12000, days: '123456', mins: 480, start: '2026-07-27', end: '2026-08-02'}); assert.deepEqual([false, true].map(idle => C.slip(cross, '2026-08', {}, {crew: true, idle})).map(s => [s.g, s.over, s.weeks]), [[240000, 480, 1], [96000, 0, 0]]);
  // 노동절(2027년 5월 1일 토요일)까지만 다니고 그날 쉰 분. 하루 7시간 × 10,700원
  const may = C.slip(person({kind: 'hour', pay: 10700, days: '06', mins: 420, end: '2027-05-01'}), '2027-05', {}, {crew: false}); assert.deepEqual(may.lines, [{k: 'red', name: '노동절 유급', n: 74900, how: '7시간 × 1일 × 10,700원'}]);
  // 쉬는 날의 하루치는 여덟 시간까지다
  assert.equal(C.slip(person({kind: 'hour', pay: 11000, days: '6', mins: 600, end: '2027-05-01'}), '2027-05', {}, {crew: false}).g, 88000);
});
test('주휴는 이레를 다녀야 생기고, 달이 바뀌며 시간이 달라지면 앞달의 주는 앞달 시간으로 센다', () => {
  // 토요일에 들어와 일요일까지 이틀만 일한 분. 16시간 × 12,000원뿐이다. 계속 다니시면 그 주에도 생긴다
  const two = person({kind: 'hour', pay: 12000, days: '06', mins: 480, start: '2026-11-07'}); assert.deepEqual(C.slip({...two, end: '2026-11-08'}, '2026-11', {}, {crew: false}).lines.map(x => x.n), [192000]); assert.equal(C.slip(two, '2026-11', {}, {crew: false}).weeks, 4); assert.equal(C.planOf({...two, end: '2026-11-13'}, '2026-11', false).rests.length, 1);
  // 10월까지 하루 4시간, 11월부터 2시간. 11월 1일 일요일의 주휴는 10월 마지막 주의 것이라 4시간이고, 11월의 주는 10시간이라 없다. 평일 21일 × 2시간
  const p = C.personAt({...person({kind: 'hour', pay: 11000, days: '12345'}), terms: [{on: '2026-07', mins: 240}, {on: '2026-11', mins: 120}]}, '2026-11'); assert.deepEqual(C.slip(p, '2026-11', {}, {crew: false}).lines.map(x => [x.n, x.how]), [[462000, '42시간 × 11,000원'], [44000, '4시간 × 1번 × 11,000원']]);
  // 3시간으로 줄면 3시간짜리 네 번과 4시간짜리 한 번이다. 빠진 날이 있던 주는 짧은 것부터 뺀다
  const q = C.personAt({...person({kind: 'hour', pay: 11000, days: '12345'}), terms: [{on: '2026-07', mins: 240}, {on: '2026-11', mins: 180}]}, '2026-11'), juhyu = rec => { const x = C.slip(q, '2026-11', rec, {crew: false}).lines.find(l => l.k === 'juhyu'); return [x.n, x.how]; }; assert.deepEqual([juhyu({}), juhyu({miss: 1})], [[176000, '(3시간 × 4번 + 4시간 × 1번) × 11,000원'], [143000, '(3시간 × 3번 + 4시간 × 1번) × 11,000원']]);
  // 3시간에서 4시간으로 늘었으면 짧은 3시간은 앞달에 다 채우신 주의 것이다. 이달에 한 주를 빠지셨으면 4시간짜리 하나를 빼고, 다섯 주를 다 빠지셨어도 3시간은 남는다
  const r = C.personAt({...person({kind: 'hour', pay: 11000, days: '12345'}), terms: [{on: '2026-07', mins: 180}, {on: '2026-11', mins: 240}]}, '2026-11'); assert.deepEqual([{}, {miss: 1}, {miss: 5}].map(rec => { const s = C.slip(r, '2026-11', rec, {crew: false}), x = s.lines.find(l => l.k === 'juhyu'); return [x.n, x.how, s.weeks, s.most]; }), [[209000, '(3시간 × 1번 + 4시간 × 4번) × 11,000원', 5, 4], [165000, '(3시간 × 1번 + 4시간 × 3번) × 11,000원', 4, 4], [33000, '3시간 × 1번 × 11,000원', 1, 4]]);
  // 앞달에서 이어진 주의 주휴는 두 달의 시급 가운데 높은 것으로 센다. 7월 27일 월요일에 13,000원으로 들어와 8월부터 11,000원이면 8월 2일의 여덟 시간은 13,000원이고, 나머지 네 번은 11,000원이다. 앞달이 월급이었으면 이달 시급이다
  const cut = kind => C.slip(C.personAt({...person({days: '12345', mins: 480, start: '2026-07-27'}), terms: [{on: '2026-07', kind, pay: 13000}, {on: '2026-08', kind: 'hour', pay: 11000}]}, '2026-08'), '2026-08', {}, {crew: false}).lines.map(x => [x.n, x.how]); assert.deepEqual([cut('hour'), cut('month')[1]], [[[1848000, '168시간 × 11,000원'], [456000, '8시간 × 4번 × 11,000원 + 8시간 × 1번 × 13,000원']], [440000, '8시간 × 5번 × 11,000원']]);
});
test('주 가운데 들어온 분이 그만둘 때는 들어온 날부터 이레씩 세어 모자란 주휴를 더한다', () => {
  // 11월 4일 수요일에 들어온 평일 4시간. 첫 일요일(8일)의 주휴는 없고, 10일 화요일까지 다니면 이레가 차서 한 번이 생긴다. 15일 일요일까지 다니면 그 일요일의 것 하나뿐이라 더하지 않는다
  const p = person({kind: 'hour', pay: 11000, days: '12345', mins: 240, start: '2026-11-04'}), at = (end, month = '2026-11', rec = {}, more = {}) => { const s = C.slip({...p, end}, month, rec, {crew: false, ...more}); return [s.weeks, !!s.evened]; };
  assert.deepEqual(['2026-11-09', '2026-11-10', '2026-11-14', '2026-11-15', '2026-11-16', '2026-11-17'].map(end => at(end)), [[0, false], [1, true], [1, true], [1, false], [1, false], [2, true]]); assert.equal(C.slip({...p, end: '2026-11-13'}, '2026-11', {}, {crew: false}).g, 32 * 11000 + 44000);
  // 그만두는 달에만 더한다. 그달에 일하지 않으셨거나 마지막 이레를 다 채우지 못하셨으면 더하지 않는다
  assert.deepEqual([at('2026-12-01'), at('2026-12-01', '2026-12'), at('2026-12-01', '2026-12', {work: 0}), at('2026-12-01', '2026-12', {}, {idle: true}), at('2026-12-01', '2026-12', {miss: 1})], [[3, false], [1, true], [0, false], [0, false], [0, false]]);
  // 월요일에 들어온 분과 첫 주의 일할 날을 다 채운 분은 일요일마다 센 것이 이미 모자라지 않다. 한 주 15시간보다 적으면 주휴가 없다
  assert.deepEqual([C.slip({...p, start: '2026-11-02', end: '2026-11-13'}, '2026-11', {}, {crew: false}), C.slip({...p, days: '06', mins: 480, start: '2026-11-07', end: '2026-11-20'}, '2026-11', {}, {crew: false}), C.slip({...p, mins: 179, end: '2026-11-13'}, '2026-11', {}, {crew: false})].map(s => [s.weeks, !!s.evened]), [[1, false], [2, false], [0, false]]);
  // 어느 날 들어와 어느 날 그만두어도, 다니신 일요일의 수와 들어온 날부터 센 이레의 수 가운데 많은 쪽이다. 첫 일요일은 그 주에 들어오시기 전의 일할 날이 있었거나, 주 가운데 들어와 이레를 못 채우셨으면 세지 않는다
  for (const days of ['12345', '06', '135', '0123456', '5']) for (let i = 0; i < 7; i++) for (let n = 1; n <= 40; n++) { const start = `2026-09-${String(7 + i).padStart(2, '0')}`, end = D.shift(start, n - 1), q = person({kind: 'hour', days, mins: 900, start, end}), suns = Math.floor((i + n) / 7), none = suns > 0 && ([...days].some(d => (Number(d) + 6) % 7 < i) || i > 0 && n < 7); let sum = 0; for (let m = '2026-09'; m <= end.slice(0, 7); m = D.monthShift(m, 1)) sum += C.planOf(q, m, false).rests.length; assert.equal(sum, Math.max(suns - (none ? 1 : 0), Math.floor(n / 7)), `${days} ${start} ${n}`); }
});
test('들어오실 때 한 주 15시간이 안 되셨으면, 그만두실 때 더해 드릴 첫 주의 주휴도 없다', () => {
  // 11월 4일 수요일부터 12월 15일까지 마흔이틀이면 이레가 여섯 번이고, 11월 15일부터의 일요일은 다섯 번이다. 처음부터 여덟 시간이면 12월에 한 번을 더해 세 번, 두 시간이다가 12월부터 여덟 시간이면 두 번이다
  const see = mins => { const base = {kind: 'hour', pay: 10320, meal: 0, days: '12345', base: 0, family: 0, kids: 0, age: ''}, p = person({kind: 'hour', start: '2026-11-04', end: '2026-12-15', terms: [{on: '2026-11', ...base, mins}, {on: '2026-12', mins: 480}]}), s = C.slip(C.personAt(p, '2026-12'), '2026-12'); return [s.weeks, s.evened]; };
  assert.deepEqual([see(480), see(120)], [[3, true], [2, undefined]]);
});
test('부양가족과 자녀가 많으면 세금이 줄고, 보낼 돈이 그만큼 는다', () => {
  // 월급여 300만 원의 칸은 본인 한 분 74,350원, 두 분 56,850원, 세 분 31,940원이고(별표 2), 자녀가 한 명이면 20,830원을 더 뺀다. 보험료는 142,500 + 107,850 + 14,170 + 27,000원이다
  const see = (family, kids) => { const s = C.slip(person({pay: 3000000, family, kids}), '2026-12'); return [s.cuts.a, s.cuts.b, s.send]; };
  assert.deepEqual([see(0, 0), see(1, 0), see(2, 0), see(3, 0), see(3, 1)], [[74350, 7430, 2626700], [74350, 7430, 2626700], [56850, 5680, 2645950], [31940, 3190, 2673350], [11110, 1110, 2696260]]);
});
test('월급에 든 약속한 연장은 실제 시간으로 넣어 통상시급을 나누고, 최저임금은 가산까지 견준다', () => {
  // 월요일부터 토요일까지 여덟 시간이면 일한 48시간과 주휴 8시간으로 한 달 243시간이다. 2,693,520원 ÷ 243 = 11,085원(올림), 한 시간의 1.5배는 16,628원(올림). 최저임금은 넘는 여덟 시간에 1.5배를 친 261시간으로 견주어 꼭 2,693,520원이다
  const p = person({days: '123456', pay: 2693520}), over = C.slip(p, '2026-12', {over: 60}, {crew: true}).lines.find(l => l.k === 'over'); assert.deepEqual([over.n, over.how], [16628, '1시간 × 11,085원 × 1.5']); assert.deepEqual([C.low(p, '2026-12-01', true), C.low({...p, pay: 2693519}, '2026-12-01', true).need], [null, 2693520]);
});
test('월급 직원의 연장근로: 통상시급은 월급을 209시간으로 나눈다', () => {
  const p = person({pay: 2299000}), few = C.slip(p, '2026-11', {over: 120}, {crew: false}), many = C.slip(p, '2026-11', {over: 120, night: 60}, {crew: true});
  assert.equal(C.hoursOf(p), 209); assert.deepEqual(few.lines.slice(1).map(x => x.n), [22000]); assert.deepEqual(many.lines.slice(1).map(x => [x.k, x.n]), [['over', 33000], ['night', 5500]]);
});
test('달 가운데 들어오거나 그만두면 날수로 나누고, 그달 보험료가 달라진다', () => {
  // 11월 16일에 들어오면 열닷새, 절반이다
  const join = C.slip(person({start: '2026-11-16'}), '2026-11', {}, {crew: false}); assert.equal(join.g, 1250000); assert.equal(join.lines[0].how, '2,500,000원 × 15일 ÷ 30일');
  assert.deepEqual(join.why, {np: 'join', hi: 'join', ei: ''}); assert.equal(join.cuts.np, 0); assert.equal(C.slip(person({start: '2026-11-16'}), '2026-12', {}, {crew: false}).cuts.np, 118750);
  // 그만둔 달에는 국민연금과 건강보험을 낸다. 1일에 들어온 달도 낸다
  const left = C.slip(person({end: '2026-11-15'}), '2026-11', {}, {crew: false}); assert.equal(left.g, 1250000); assert.equal(left.cuts.np, 118750);
  assert.equal(C.slip(person({start: '2026-11-01'}), '2026-11', {}, {crew: false}).cuts.np, 118750);
  // 그만둔 분의 급여는 14일 안에 드린다. 월급날이 더 빠르면 월급날이다
  assert.equal(C.paydayOf(person({end: '2026-11-15'}), '2026-11'), '2026-11-29'); assert.equal(C.paydayOf(person({end: '2026-11-30'}), '2026-11'), '2026-12-10');
  assert.equal(C.paydayOf(person(), '2026-12'), '2027-01-10'); assert.equal(C.paydayOf(person({payday: 31, lag: 0}), '2027-02'), '2027-02-28');
  // 그만두실 때 아직 안 보낸 앞달 급여도 14일 안이다. 다음 달 말일에 받던 분이 12월 1일에 그만두면 11월 몫도 12월 15일까지다
  const out = person({payday: 31, end: '2026-12-01'}); assert.deepEqual(['2026-10', '2026-11', '2026-12'].map(m => C.paydayOf(out, m)), ['2026-11-30', '2026-12-15', '2026-12-15']);
  // 그달 10일에 그달 몫을 드리는 가게에 16일에 들어오시면 첫 월급날은 다음 달 10일이다
  assert.deepEqual([C.paydayOf(person({lag: 0, start: '2026-11-16'}), '2026-11'), C.paydayOf(person({lag: 0, start: '2026-11-10'}), '2026-11')], ['2026-12-10', '2026-11-10']);
  // 식대도 날수로 나누고, 그 계산한 법을 명세서에 적는다
  assert.deepEqual(C.slip(person({start: '2026-11-16', meal: 200000}), '2026-11', {}, {crew: false}).lines.map(x => [x.name, x.n, x.how]), [['기본급', 1150000, '2,300,000원 × 15일 ÷ 30일'], ['식대', 100000, '200,000원 × 15일 ÷ 30일']]);
});
test('나이와 석 달: 60세부터 국민연금, 65세를 넘겨 들어온 분은 고용보험도 떼지 않는다', () => {
  const old = C.slip(person({age: 'old'}), '2026-12', {}, {crew: false}); assert.equal(old.cuts.np, 0); assert.equal(old.cuts.ei, 22500);
  const late = C.slip(person({age: 'late'}), '2026-12', {}, {crew: false}); assert.equal(late.cuts.ei, 0); assert.equal(late.shop.ei, 6250);
  // 주 14시간이고 들어온 지 석 달이 안 됐으면 석 달을 넘겨 일하는지 여쭌다. 정하시기 전에는 뗀다
  const p = person({kind: 'hour', pay: 10320, days: '06', mins: 420, start: '2026-12-01', enrolled: false}), ask = C.slip(p, '2026-12', {}, {crew: false}); assert.deepEqual(ask.asks, ['long']); assert.equal(ask.cuts.ei, 5200);
  const short = C.slip({...p, long: false}, '2026-12', {}, {crew: false}); assert.equal(short.why.ei, 'three'); assert.equal(short.cuts.ei, 0); assert.equal(short.shop.ei, 0); assert.deepEqual(short.asks, []);
  // 석 달이 되는 달부터는 다시 묻지 않고 뗀다
  const later = C.slip({...p, long: undefined}, '2027-02', {}, {crew: false}); assert.deepEqual(later.asks, []); assert.equal(later.why.ei, '');
  // 석 달 안에 끝난다던 분도 석 달이 되는 달부터 뗀다. 그달에만 그렇게 되었다고 말한다. 직접 끄신 것은 그대로다
  assert.deepEqual(['2027-01', '2027-02', '2027-03'].map(m => C.slip({...p, long: false}, m, {}, {crew: false})).map(s => [s.why.ei, s.turned]), [['three', undefined], ['', true], ['', undefined]]); assert.equal(C.slip({...p, long: false, ei: false}, '2027-02', {}, {crew: false}).why.ei, 'told');
  // 석 달이 되는 날의 전날에 그만두셨으면 채우신 것이 아니다. 7월 15일에 들어오면 10월 14일에 석 달이다
  assert.deepEqual(['2026-10-13', '2026-10-14'].map(end => C.slip({...p, start: '2026-07-15', end, long: false}, '2026-10', {}, {crew: false}).why.ei), ['three', '']);
  // 석 달이 되기 전에 그만두신 분은 여쭙지 않아도 짧다. 다만 한 달이 안 되게 다니신 분은 고용보험법의 일용근로자라 든다. 11월 14일부터 28일까지의 토일 다섯 날, 361,200원의 0.9%
  const left = (start, end, m, long) => { const s = C.slip({...p, start, end, long}, m, {}, {crew: false}); return [s.why.ei, s.asks, s.cuts.ei]; }; assert.deepEqual([left('2026-07-20', '2026-10-05', '2026-08'), left('2026-11-10', '2026-12-09', '2026-11'), left('2026-11-10', '2026-11-28', '2026-11'), left('2026-11-10', '2026-11-28', '2026-11', false)], [['three', [], 0], ['three', [], 0], ['', [], 3250], ['', [], 3250]]);
  // 2027년은 아직 예고뿐인 한 달 80만 원으로 갈린다. 지금의 한 주 15시간으로 갈라도 같으면 말하지 않고, 달라지는 분께만 그 값으로 셌다고 준다. 주 14시간에 13,500원이면 한 달 821,250원이라 2027년부터 바로 든다
  const line = (pay, m, long) => { const s = C.slip({...p, pay, long}, m, {}, {crew: false}); return [s.why.ei, s.asks, s.line]; };
  assert.deepEqual([['2026-12', false], ['2027-01', false], ['2027-01', undefined], ['2027-02', false]].map(([m, long]) => line(10700, m, long)), [['three', [], undefined], ['three', [], undefined], ['', ['long'], undefined], ['', [], undefined]]); assert.deepEqual([['2026-12', false], ['2027-01', false], ['2027-01', undefined], ['2027-02', false]].map(([m, long]) => line(13500, m, long)), [['three', [], undefined], ['', [], true], ['', [], true], ['', [], undefined]]);
  // 직접 고르신 것이 먼저다
  const told = C.slip(person({np: false, ei: true}), '2026-12', {}, {crew: false}); assert.equal(told.why.np, 'told'); assert.equal(told.cuts.np, 0); assert.equal(told.cuts.ei, 22500);
});
test('국민연금은 상한과 하한이 있다', () => {
  assert.equal(C.slip(person({pay: 9000000}), '2026-12', {}, {crew: false}).cuts.np, 313020);
  assert.equal(C.slip(person({kind: 'hour', pay: 10320, days: '06', mins: 60, np: true}), '2026-12', {}, {crew: false}).cuts.np, 19470);
});
test('건강보험료에도 상한과 하한이 있고, 장기요양은 그 금액으로 센다', () => {
  // 보건복지부고시 제2025-222호: 한 달 20,160원부터 9,183,480원까지. 직원은 그 절반이다. 장기요양은 10,080원과 4,591,740원 × 13.14%
  const at = base => { const {cuts, shop} = C.slip(person({pay: 1e8, base}), '2026-12', {}, {crew: false}); assert.deepEqual([shop.hi, shop.lc], [cuts.hi, cuts.lc]); return [cuts.hi, cuts.lc]; };
  assert.deepEqual([at(250000), at(280000), at(281000), at(1.3e8)], [[10080, 1320], [10080, 1320], [10100, 1320], [4591740, 603350]]);
});
test('상한이나 하한의 새 값을 아직 모르는 달에는, 거기에 걸린 분께만 그렇다고 준다', () => {
  // 국민연금은 2027년 6월까지, 건강보험은 2026년까지 고시되었다. 700만 원은 앞의 상한 659만 원 × 5%로 센다
  const at = (month, more) => C.slip(person(more), month, {}, {crew: false}), top = at('2027-07', {pay: 7000000}); assert.deepEqual([top.cuts.np, top.caps], [329500, ['np']]);
  assert.deepEqual([at('2027-06', {pay: 7000000}), at('2027-07', {pay: 6580000}), at('2027-07', {pay: 7000000, np: false}), at('2026-12', {base: 250000}), at('2027-01', {base: 250000}), at('2027-07', {base: 250000})].map(s => s.caps), [undefined, undefined, undefined, undefined, ['hi'], ['np', 'hi']]);
  // 산재보험의 2027년 요율도 예고된 값이다
  assert.deepEqual([R.on(R.WC, '2027-01-01').plan, R.on(R.WC, '2026-12-31').plan], [true, undefined]);
  // 고용보험을 떼지 않는 분께도 사장님이 내실 산재보험은 예고된 값이라고 준다
  assert.deepEqual([at('2027-01', {}), at('2027-01', {age: 'late'}), at('2026-12', {age: 'late'})].map(s => [s.plan, s.shopPlan]), [[true, true], [undefined, true], [undefined, undefined]]);
});

test('하루 일당: 15만 원까지는 세금이 없고, 뗄 세금이 1천 원이 안 되면 떼지 않는다', () => {
  const day = (pay, n = 1, last = '2026-12-20') => { const s = C.daySlip({}, {pay, n, last}); return [s.cuts.ei, s.cuts.a, s.cuts.b, s.send]; };
  assert.deepEqual(day(150000), [1350, 0, 0, 148650]);
  assert.deepEqual(day(200000), [1800, 1350, 130, 196720]);
  // 국세청 안내의 본보기: 20만 원 × 닷새는 6,750원과 670원, 이레는 9,450원과 940원
  assert.deepEqual(day(200000, 5), [9000, 6750, 670, 983580]); assert.deepEqual(day(200000, 7), [12600, 9450, 940, 1377010]);
  // 18만 7천 원까지는 하루치 세금이 1천 원이 안 된다
  assert.equal(day(187000)[1], 0); assert.equal(day(188000)[1], 1020);
  assert.equal(day(200000, 1, '2027-01-05')[0], 2000);
});
test('하루 일당: 뗄 세금이 적은지는 한 번에 보내는 돈을 모두 더해서 본다', () => {
  // 11월 30일과 12월 1일에 18만 원씩. 하루치 세금 810원은 따로 보내면 떼지 않지만, 함께 보내면 1,620원이라 저마다 뗀다
  const row = (id, last, more) => ({id, last, n: 1, pay: 180000, mins: 480, ...more}), see = (on, ...list) => { const m = C.dayRun({}, list, on); return list.map(r => { const {cuts, joint} = m.get(r.id).slip; return [cuts.a, cuts.b, !!joint]; }); }, nov = row('d1', '2026-11-30'), dec = row('d2', '2026-12-01'), NONE = [0, 0, false], HALF = [810, 80, true];
  assert.deepEqual([see('', nov), see('', nov, dec), see('2026-12-01', nov, dec), see('2026-11-30', nov, dec)], [[NONE], [HALF, HALF], [HALF, HALF], [NONE, NONE]], '보내는 날보다 뒤에 일한 것은 함께 보낼 수 없다');
  // 앞의 것을 12월 1일에 보내셨으면, 12월 1일에 보내는 뒤의 것과는 함께 보낸 것이고 2일에 보내는 것과는 따로 보낸 것이다
  const paid = (sent, ...list) => row('d1', '2026-11-30', {sent, slip: C.dayRun({}, list, sent).get('d1').slip}); assert.deepEqual([see('2026-12-01', paid('2026-12-01', nov, dec), dec), see('2026-12-02', paid('2026-12-01', nov, dec), dec), see('2026-12-01', paid('2026-11-30', nov), dec)], [[HALF, HALF], [HALF, NONE], [NONE, NONE]]);
  // 앞의 것만 적고 세금 없이 보내신 뒤에 같은 날 하나를 더 보내시면, 뒤의 것에서 두 날의 1,620원을 뗀다. 다음 날 보내시면 떼지 않는다
  assert.deepEqual([see('2026-12-01', paid('2026-12-01', nov), dec), see('2026-12-02', paid('2026-12-01', nov), dec)], [[NONE, [1620, 160, true]], [NONE, NONE]]);
  // 뒤의 것을 일하시기 전에 앞의 것과 같은 날 보내셨어도 함께 보낸 것이다. 그날 보내기로 고르신 것만 그렇게 본다
  const early = [paid('2026-11-30', nov), dec]; assert.deepEqual(['', 'd2'].map(mine => { const {cuts} = C.dayRun({}, early, '2026-11-30', mine).get('d2').slip; return [cuts.a, cuts.b]; }), [[0, 0], [1620, 160]]);
  // 하루치 세금이 1천 원을 넘는 날에도 앞에서 못 뗀 것을 함께 뗀다. 20만 원의 1,350원과 810원이다
  assert.deepEqual(see('2026-12-01', paid('2026-12-01', nov), {...dec, pay: 200000}), [NONE, [2160, 210, true]]);
  // 끝수는 더한 금액에서 한 번만 버린다. 하루 187,000원의 999원씩 사흘이면 2,997원이라 2,990원과 290원이다
  const three = see('2026-12-03', ...['2026-12-01', '2026-12-02', '2026-12-03'].map((last, i) => row('e' + i, last, {pay: 187000}))); assert.deepEqual(three.map(r => r.slice(0, 2)), [[990, 90], [1000, 100], [1000, 100]]); assert.deepEqual(see('2026-12-02', ...['2026-12-01', '2026-12-02'].map((last, i) => row('f' + i, last, {pay: 200000})))[1], [1350, 140, false], '함께 보내도 같은 세금이면 그렇다고 하지 않는다. 지방소득세는 270원에서 130원을 뺀다');
});
test('하루 일당: 고용보험과 산재보험도 그달의 일당을 더해 센다', () => {
  // 하루 105,000원씩 이틀. 고용보험은 210,000원의 0.9%인 1,890원, 사장님의 0.25%는 520원, 산재보험 0.95%는 1,990원이다. 하루씩 끝수를 버리면 1,880원과 1,980원이다
  const m = C.dayRun({}, ['2026-12-01', '2026-12-02'].map((last, i) => ({id: 'd' + i, last, n: 1, pay: 105000, mins: 480}))), [x, y] = ['d0', 'd1'].map(id => m.get(id).slip); assert.deepEqual([x, y].map(s => [s.cuts.ei, s.shop.ei, s.shop.wc]), [[940, 1200, 990], [950, 1210, 1000]]);
  // 달이 바뀌면 새로 센다
  assert.equal(C.dayRun({}, ['2026-11-30', '2026-12-01'].map((last, i) => ({id: 'd' + i, last, n: 1, pay: 105000, mins: 480}))).get('d1').slip.cuts.ei, 940);
});
test('석 달보다 짧은 시급: 월급의 표와 하루 일당 가운데 세금이 더 나오는 쪽으로 센다', () => {
  // 25,000원에 하루 8시간이면 하루 20만 원이다. 하루 일당으로 세면 하루에 (200,000 − 150,000) × 6% × 45% = 1,350원이고, 월급의 표로는 한 달 100만 원까지 세금이 없다. 12월의 수요일은 2, 9, 16, 23, 30일이다
  const p = person({kind: 'hour', pay: 25000, days: '3', mins: 480, start: '2026-12-02'}), see = (more, rec = {}) => { const s = C.slip({...p, ...more}, '2026-12', rec, {crew: false}); return [s.g, s.cuts.a, s.cuts.b, s.asks]; };
  assert.deepEqual([see({end: '2026-12-02'}), see({end: '2026-12-23'}), see({long: false}), see({long: true}), see({})], [[200000, 1350, 130, []], [800000, 5400, 540, []], [1000000, 6750, 670, []], [1000000, 0, 0, []], [1000000, 6750, 670, ['long']]]);
  // 하루 15만 원까지는 어느 쪽으로도 없고, 떼는 세금이 1천 원이 안 되면 떼지 않는다. 하루 187,000원의 하루치는 999원이다
  assert.deepEqual([see({pay: 18750, long: false}), see({pay: 23375, end: '2026-12-02'})], [[750000, 0, 0, []], [187000, 0, 0, []]]);
  // 처음부터 석 달 이상 일하기로 하셨으면 일찍 그만두셔도 일용이 아니다
  assert.deepEqual(see({end: '2026-12-23', long: true}), [800000, 0, 0, []]);
  // 며칠 오셨는지는 약속한 날 수까지만 센다. 다섯 수요일에 80시간을 일하셨으면 하루 40만 원씩 닷새라 6,750원 × 5다. 여덟 시간씩 열흘로 보면 13,500원뿐이다
  assert.deepEqual(see({end: '2026-12-30'}, {work: 80 * 60}), [2000000, 33750, 3370, []]);
  // 한 주 15시간을 넘어 고용보험이 걸리지 않아도, 석 달을 일하실지에 따라 세금이 달라지면 여쭙는다. 21일에 들어와 월수 여덟 시간씩 나흘이면 80만 원에 주휴 192분치 8만 원이고, 하루 22만 원씩이라 1,890원 × 4다. 석 달을 채우신 뒤나 하루 일당의 셈이 더 나오지 않으면 여쭙지 않는다
  const two = more => { const s = C.slip({...p, days: '13', start: '2026-12-21', ...more}, '2026-12', {}, {crew: false}); return [s.g, s.cuts.a, s.cuts.b, s.asks, s.byDay]; }; assert.deepEqual([two(), two({long: false}), two({long: true}), two({start: '2026-09-21', pay: 25000}).slice(3), two({pay: 15000})], [[880000, 7560, 750, ['long'], true], [880000, 7560, 750, [], undefined], [880000, 0, 0, [], undefined], [[], undefined], [528000, 0, 0, [], undefined]]);
  // 한 주 사흘씩 한 달을 다 오신 분은 월급의 표가 더 나온다
  const much = C.slip({...p, days: '135', start: '2026-12-01', end: '2026-12-31'}, '2026-12', {}, {crew: false}); assert.equal(much.cuts.a, R.monthTax(much.taxed)); assert.ok(much.cuts.a > (much.taxed - 150000 * 13) * .027);
});
test('석 달보다 짧은 시급의 하루치 세금: 며칠 오셨는지는 일한 시간으로 어림하고, 유급으로 쉬신 날은 날수에 넣지 않는다', () => {
  const see = (more, month, rec) => { const s = C.slip(person({kind: 'hour', from: month, ...more}), month, rec, {crew: true}); return [s.g, s.cuts.a, s.cuts.b]; };
  // 추석 연휴인 9월 26일(토)은 쉬시고 27일(일)에 여덟 시간을 일하셨다. 일한 88,000원에 쉬신 날 88,000원과 주휴 35,200원을 더한 211,200원이 하루의 일급이다. (211,200 - 150,000) × 2.7% = 1,652원
  assert.deepEqual(see({pay: 11000, days: '06', start: '2026-09-21', end: '2026-09-27'}, '2026-09'), [211200, 1650, 160]);
  // 일곱 시간씩 이틀에 13시간 30분을 일하셨으면 이틀이다. 하루 94,500원이라 세금이 없다. 여덟 시간 약속에 7시간 30분을 일하셨으면 하루이고, 37,500원 × 2.7% = 1,012원이다
  assert.deepEqual(see({pay: 14000, days: '56', mins: 420, start: '2026-12-04', end: '2026-12-05'}, '2026-12', {work: 810}), [189000, 0, 0]); assert.deepEqual(see({pay: 25000, days: '5', start: '2026-12-04', end: '2026-12-04'}, '2026-12', {work: 450}), [187500, 1010, 100]);
  // 쉬는 화요일에도 여덟 시간을 나오셨으면 이틀이다. 일한 320,000원과 휴일 가산 80,000원을 이틀로 나누면 하루 200,000원, 1,350원씩 2,700원이다
  assert.deepEqual(see({pay: 20000, days: '1', start: '2026-12-07', end: '2026-12-08'}, '2026-12', {work: 960, holi: '480'}), [400000, 2700, 270]);
});
test('하루 일당: 석 달을 이어 오시면 일용이 아니라 그달 일당을 더해 월급처럼 세금을 뗀다', () => {
  // 7월 1일부터 하루 15만 원씩 스무 날. 9월 30일이 석 달이 되는 날이라, 10월까지 이어 오시면 석 달을 채운 9월부터 300만 원의 간이세액표 74,350원을 뗀다. 그 앞의 달은 하루 15만 원까지라 세금이 없다
  const row = (id, first, last, n = 20, more) => ({id, first, last, n, pay: 150000, mins: 480, ...more}), past = [row('d7', '2026-07-01', '2026-07-31'), row('d8', '2026-08-03', '2026-08-31'), row('d9', '2026-09-01', '2026-09-29')], oct = row('d10', '2026-10-01', '2026-10-30'), see = (list, p = {}) => { const m = C.dayRun(p, list); return list.map(r => { const {slip} = m.get(r.id); return [slip.cuts.a, slip.cuts.b, !!slip.regular]; }); }, NONE = [0, 0, false], FULL = [74350, 7430, true];
  assert.deepEqual([see(past), see([...past, oct]), see([row('d9', '2026-07-01', '2026-09-30')])], [[NONE, NONE, NONE], [NONE, NONE, FULL, FULL], [FULL]]);
  // 석 달을 채운 달은 그달 앞쪽에 일한 것까지 함께 센다. 7월 15일부터 오셨으면 10월 14일에 차고, 10월 5일까지의 일당도 표로 센다
  assert.deepEqual(see([row('a', '2026-07-15', '2026-07-31', 10), row('b', '2026-08-20', '2026-08-25', 5), row('c', '2026-09-20', '2026-09-25', 5), row('d', '2026-10-01', '2026-10-05', 5, {pay: 300000}), row('e', '2026-10-14', '2026-10-14', 1)]).map(r => r[2]), [false, false, false, true, true]);
  // 한 달을 둘로 나눠 보내셔도 더하면 같다. 하루 일당에는 가족 수를 적는 칸이 없어 늘 본인 한 분으로 센다
  const half = [row('e1', '2026-10-01', '2026-10-15', 10), row('e2', '2026-10-16', '2026-10-30', 10)], two = see([...past, ...half]).slice(3); assert.deepEqual([two[0][0], two[0][0] + two[1][0], two[0][1] + two[1][1]], [R.monthTax(1500000), 74350, 7430]); assert.ok(two[0][0] > 0); assert.equal(see([...past, oct], {family: 2})[3][0], 74350);
  // 한 달 넘게 비었으면 새로 센다
  assert.equal(see([past[0], oct])[1][2], false);
});
test('하루 일당: 빈 날이 달력으로 한 달을 채우면 새로 오신 것으로 본다', () => {
  // 7월 31일까지 오셨으면 8월 31일까지 비어야 한 달이다. 1월 30일까지 오셨으면 1월 31일부터의 한 달은 2월 28일에 찬다(민법 제160조 제3항)
  const day = (id, last, more) => ({id, last, n: 1, pay: 100000, mins: 480, ...more}), begin = (last, next) => C.dayRun({}, [day('a', last), day('b', next)]).get('b').begin; assert.deepEqual([begin('2026-07-31', '2026-08-31'), begin('2026-07-31', '2026-09-01'), begin('2027-01-30', '2027-02-28'), begin('2027-01-30', '2027-03-01')], ['2026-07-31', '2026-09-01', '2027-01-30', '2027-03-01']);
  // 처음 일한 날의 차례로 잇는다. 나중에 끝난 일당이 앞의 두 일당 사이를 메우면 셋이 한 번에 이어 오신 것이다
  const m = C.dayRun({}, [day('a', '2026-07-01'), day('b', '2026-08-25'), day('c', '2026-08-30', {first: '2026-07-15', n: 2})]); assert.deepEqual(['a', 'b', 'c'].map(id => m.get(id).begin), ['2026-07-01', '2026-07-01', '2026-07-01']);
});
test('65세를 넘겨 들어온 시급: 시간이 짧고 석 달보다 짧으면 사장님의 고용안정 몫도 없다', () => {
  // 11월의 평일 스물하루에 두 시간씩, 42시간 × 10,320원 = 433,440원. 고용안정 몫은 0.25%인 1,080원이다. 석 달보다 짧은지 모르면 내는 쪽으로 센다
  const see = more => { const s = C.slip(person({kind: 'hour', pay: 10320, mins: 120, start: '2026-10-01', age: 'late', ...more}), '2026-11'); return [s.g, s.why.ei, s.cuts.ei, s.shop.ei, s.asks.includes('long')]; };
  assert.deepEqual([see({end: '2026-11-30'}), see({long: false}), see({}), see({long: true}), see({mins: 240, end: '2026-11-30'}).slice(1, 3)], [[433440, 'three', 0, 0, false], [433440, 'three', 0, 0, false], [433440, 'age', 0, 1080, false], [433440, 'age', 0, 1080, false], ['age', 0]]);
});
test('하루 일당: 60세부터는 국민연금을 떼지 않고, 65세를 넘겨 들어온 분은 사장님의 고용안정 몫만 남는다', () => {
  // 11월 1일부터 여드레, 하루 10만 원. 80만 원 × 4.75%, 3.595%, 0.9%와 사장님의 0.25%
  const at = p => C.dayRun(p, [{id: 'd1', last: '2026-11-08', n: 8, pay: 100000, mins: 480}]).get('d1').slip, see = p => { const s = at(p); return [s.cuts.np, s.cuts.hi, s.cuts.ei, s.shop.ei]; };
  assert.deepEqual([see({}), see({age: 'old'}), see({age: 'late'}), see({age: 'late', ei: false}), see({age: 'old', np: true})], [[38000, 28760, 7200, 9200], [0, 28760, 7200, 9200], [0, 28760, 0, 2000], [0, 28760, 0, 0], [38000, 28760, 7200, 9200]]);
  assert.deepEqual([at({age: 'late'}).why, at({ei: false}).why], [{np: 'age', hi: '', ei: 'age'}, {np: '', hi: '', ei: 'told'}]);
});
test('하루 일당: 그달의 일당을 더해 센 보험료가 들어 있으면, 앞에 일한 것을 먼저 보내야 한다', () => {
  // 7월 1일부터 7일까지와 8일. 여드레째의 일당에 80만 원 몫의 보험료가 들어 있다
  const row = (id, last, n, more) => ({id, last, n, pay: 100000, mins: 480, ...more}), a = row('d1', '2026-07-07', 7), b = row('d2', '2026-07-08', 1), run = C.dayRun({}, [{...b, long: true}, a]); assert.deepEqual([run.get('d1').wait, run.get('d2').wait, run.get('d2').slip.cuts.np, run.get('d1').slip.prior, run.get('d2').slip.prior], ['', '2026-07-07', 38000, 0, 7]);
  // 앞의 것을 보내셨거나, 더해 센 것이 없으면 차례를 가리지 않는다
  assert.equal(C.dayRun({}, [{...a, sent: '2026-07-08', slip: run.get('d1').slip}, {...b, long: true}]).get('d2').wait, ''); assert.equal(C.dayRun({}, [row('d1', '2026-07-03', 1), b]).get('d2').wait, '');
});
test('하루 일당: 처음 일한 날을 받으면 그날부터 일한 것으로 센다', () => {
  // 12월 1일부터 4일까지와 6일부터 9일까지 여드레. 1일부터 오셨으니 한 달 넘게 오시는지 여쭙고, 정하시기 전에는 뗀다. 날마다 이어 일한 여드레면 2일이 처음이라 첫 달은 떼지 않는다
  const at = first => C.dayRun({}, [{id: 'd1', last: '2026-12-09', n: 8, pay: 150000, mins: 480, ...(first ? {first} : {})}]).get('d1').slip; assert.deepEqual([at('2026-12-01'), at('')].map(s => [s.from, s.to, s.cuts.np, s.cuts.hi, s.asks]), [['2026-12-01', '2026-12-09', 57000, 43140, ['long']], ['2026-12-02', '2026-12-09', 0, 0, []]]);
});
test('하루 일당: 한 달 넘게 이어 오시며 그달에 여드레를 채우면 국민연금과 건강보험도 뗀다', () => {
  const row = (id, last, n, more) => ({id, last, n, pay: 150000, mins: 480, ...more}), see = (p, ...list) => { const m = C.dayRun(p, list); return m.get(list.at(-1).id); }, two = s => [s.cuts.np, s.cuts.hi, s.cuts.lc];
  // 10월 26일부터 이어 오신 분의 11월 여드레. 120만 원 × 4.75%, 3.595%, 43,140원 × 13.14%, 0.9%
  const oct = row('d0', '2026-10-30', 5), nov = see({}, oct, row('d1', '2026-11-27', 8)); assert.deepEqual([nov.begin, nov.many, nov.late], ['2026-10-26', 8, []]); assert.deepEqual(cutsOf(nov.slip), [57000, 43140, 5660, 10800, 0, 0]); assert.equal(nov.slip.send, 1083400); assert.deepEqual(shopOf(nov.slip), [57000, 43140, 5660, 13800, 11400]); assert.deepEqual([nov.slip.why, nov.slip.asks], [{np: '', hi: '', ei: ''}, []]);
  // 이레면 아직이다. 하지만 60시간이나 한 달 220만 원이면 국민연금은 든다
  assert.deepEqual([see({}, oct, row('d1', '2026-11-27', 7)).slip.why, see({}, oct, row('d1', '2026-11-27', 6, {mins: 600})).slip.why, see({}, oct, row('d1', '2026-11-27', 7, {pay: 320000})).slip.why], [{ei: ''}, {np: '', ei: ''}, {np: '', ei: ''}]);
  // 닷새치를 먼저 보내고 사흘을 더 오시면, 앞에서 못 뗀 것까지 이번에 뗀다. 고용보험은 앞에서 뗀 6,750원을 뺀 4,050원이다
  const five = row('d1', '2026-11-13', 5), paid = {...five, sent: '2026-11-13', slip: see({}, oct, five).slip}, more = see({}, oct, paid, row('d2', '2026-11-20', 3)); assert.deepEqual([two(paid.slip), two(more.slip), more.slip.cuts.ei, more.many, more.late], [[0, 0, 0], [57000, 43140, 5660], 4050, 8, ['np', 'hi']]);
  // 그 뒤에 또 오시면 늘어난 몫만 뗀다. 135만 원의 64,120원과 48,530원에서 앞의 것을 뺀다
  const third = see({}, oct, paid, row('d2', '2026-11-20', 3, {sent: '2026-11-20', slip: more.slip}), row('d3', '2026-11-24', 1)); assert.deepEqual([two(third.slip), third.late], [[7120, 5390, 710], []]);
  // 1일이 아닌 날에 처음 오신 달은 내지 않는다. 1일부터 오셨고 아직 한 달이 안 됐으면 여쭙고, 정하시기 전에는 뗀다
  assert.deepEqual([see({}, row('d1', '2026-12-09', 8)).slip.why, see({}, row('d1', '2026-12-09', 8)).slip.asks], [{np: 'join', hi: 'join', ei: ''}, []]); const ask = see({}, row('d1', '2026-12-08', 8)); assert.deepEqual([ask.slip.asks, ask.slip.cuts.np], [['long'], 57000]);
  const told = (last, n, long) => see({}, row('d1', last, n, {long})).slip; assert.deepEqual([told('2026-12-08', 8, false).why, told('2026-12-08', 8, true).asks, told('2026-12-31', 31, false).why, see({np: false}, oct, row('d1', '2026-11-27', 8)).slip.why], [{np: 'brief', hi: 'brief', ei: ''}, [], {np: '', hi: '', ei: ''}, {np: 'told', hi: '', ei: ''}]);
  // 짧게 오신다던 답은 이어 오시는 동안만 쓴다. 이틀 뒤에 또 오시면 그대로고, 한 달 넘게 비었다 오시면 다시 여쭙는다. 다음 달까지 이어 오셔서 한 달을 채우셨으면, 아직 안 보낸 앞의 일당에서도 뗀다
  const first = row('d1', '2026-07-08', 8, {long: false}), ask2 = (...list) => list.map(r => { const {slip} = C.dayRun({}, list).get(r.id); return [slip.why.np, slip.asks]; }); assert.deepEqual([ask2(first, row('d2', '2026-07-12', 2)), ask2(first, row('d2', '2026-09-08', 8)), ask2(first, row('d2', '2026-08-05', 1))], [[['brief', []], ['brief', []]], [['brief', []], ['', ['long']]], [['', []], [undefined, []]]]);
  // 한 달 넘게 비었으면 새로 오신 것이고, 겹쳐 적으셨으면 가장 앞의 날이 처음이다
  assert.deepEqual([see({}, row('d0', '2026-09-30', 1), row('d1', '2026-11-20', 1)).begin, see({}, row('d0', '2026-12-06', 1), row('d1', '2026-12-08', 6)).begin], ['2026-11-20', '2026-12-03']);
});
test('최저임금: 모자라면 지금 금액과 고쳐 적을 금액을 준다', () => {
  assert.deepEqual(C.low(person({kind: 'hour', pay: 10000}), '2026-12-01', false), {min: 10320, now: 10000, need: 10320});
  assert.equal(C.low(person({kind: 'hour', pay: 10320}), '2026-12-01', false), null); assert.equal(C.low(person({kind: 'hour', pay: 10320}), '2027-01-01', false).need, 10700);
  // 주 40시간이면 한 달 209시간이다. 식대도 최저임금에 든다
  assert.deepEqual(C.low(person({pay: 2100000, meal: 200000}), '2026-12-01', false), {min: 10320, now: 10047, need: 2156880}); assert.equal(C.low(person({pay: 2156880, meal: 200000}), '2026-12-01', false), null); assert.equal(C.low(person({pay: 2156880}), '2027-01-01', false).need, 2236300);
  assert.deepEqual(C.low({kind: 'day', pay: 70000, mins: 480}, '2026-12-01'), {min: 10320, now: 8750, need: 82560}); assert.equal(C.low({kind: 'day', pay: 70000}, '2026-12-01'), null);
  // 하루 9시간: 네 명까지면 92,880원이고, 다섯 명부터는 마지막 한 시간의 절반을 더해 98,040원이다
  const nine = {kind: 'day', pay: 92880, mins: 540}; assert.deepEqual([C.low(nine, '2026-12-01', false), C.low(nine, '2026-12-01', true)], [null, {min: 10320, now: 9776, need: 98040}]);
});

test('12월 급여를 1월에 보낼 때: 보험료, 원천세, 지급명세서의 달이 저마다 다르다', () => {
  // 원천세는 보낸 달, 지급명세서는 일한 해의 12월, 4대보험료는 일한 달로 센다. 2027년 1월 10일과 31일은 일요일이다
  assert.equal(C.taxedIn('2026-12', '2027-01-08'), '2027-01'); assert.equal(C.tenth(C.taxedIn('2026-12', '2027-01-08')), '2027-02-10');
  assert.equal(C.paperIn('2026-12', '2027-01-08'), '2026-12'); assert.deepEqual(C.paperOf('2026-12', false), {key: 'staff:2026-12', from: '2026-07', to: '2026-12', due: '2027-02-01'});
  assert.equal(C.tenth('2026-12'), '2027-01-11');
  // 늦게 드리면 드린 것으로 보는 날이 정해져 있다(소득세법 제135조)
  assert.equal(C.taxedIn('2026-12', '2027-03-05'), '2027-02'); assert.equal(C.taxedIn('2026-10', '2027-01-08'), '2026-12'); assert.equal(C.taxedIn('2026-10', '2026-11-10'), '2026-11'); assert.deepEqual(['2026-11', '2026-12', '2027-12'].map(C.deemed), ['2026-12-31', '2027-02-28', '2028-02-29']);
  // 명세서에 적을 월급날. 그만두신 달과, 그만두셔서 월급날보다 먼저 드려야 하는 달에는 없다
  const day = (month, more) => C.slip(person(more), month, {}, {crew: false}).payday; assert.deepEqual([day('2026-12'), day('2026-11', {end: '2026-12-20'}), day('2026-12', {end: '2026-12-20'}), day('2026-11', {payday: 31, end: '2026-12-01'})], ['2027-01-10', '2026-12-10', '', '']);
  // 2027년에 드린 것부터는 간이지급명세서를 달마다 낸다. 하루 일당은 늘 달마다다
  assert.deepEqual(C.paperOf('2027-01', false), {key: 'staff:2027-01', from: '2027-01', to: '2027-01', due: '2027-03-02'}); assert.deepEqual(C.paperOf('2026-11', true), {key: 'day:2026-11', from: '2026-11', to: '2026-11', due: '2026-12-31'});
});
test('한 달의 날수와 주: 주휴는 일요일이 든 달에, 다 채울 수 있는 주에만 센다', () => {
  const p = person({kind: 'hour', days: '135', mins: 360});
  const weeks = (q, m) => C.planOf(q, m, false).rests.length; assert.equal(weeks(p, '2026-11'), 5); assert.equal(weeks(p, '2026-12'), 4); assert.equal(C.planOf(p, '2026-12', false).days, 13);
  // 수요일에 들어온 첫 주는 월요일을 못 채웠으니 세지 않는다. 일요일 전에 그만둔 주도 세지 않는다
  assert.equal(weeks({...p, start: '2026-11-04'}, '2026-11'), 3); assert.equal(weeks({...p, end: '2026-11-28'}, '2026-11'), 4);
  assert.equal(C.yearDay('2026-03-02'), '2027-03-02'); assert.equal(C.yearDay('2028-02-29'), '2029-03-01', '2월 29일부터의 한 해는 다음 해 2월 28일에 찬다');
  // 석 달과 한 달은 달력으로 센다. 끝나는 달에 같은 날짜가 없으면 그 말일에 찬다(민법 제160조)
  assert.deepEqual(['2026-07-15', '2026-08-31', '2026-11-30', '2026-12-01', '2027-01-31'].map(C.quarter), ['2026-10-14', '2026-11-30', '2027-02-28', '2027-02-28', '2027-04-30']); assert.deepEqual(['2027-01-28', '2027-01-29', '2027-01-31', '2027-02-01'].map(d => C.fullOn(d, 1)), ['2027-02-27', '2027-02-28', '2027-02-28', '2027-02-28']);
  // 1월 31일에 들어와 2월 28일까지 다니면 한 달을 채운 것이라 2월 보험료를 뗀다
  assert.deepEqual(['2027-02-27', '2027-02-28'].map(end => C.slip(person({start: '2027-01-31', end}), '2027-02', {}, {crew: false}).why.np), ['brief', '']);
});
test('빨간 날: 토요일과 일요일에 겹친 날과 대체공휴일까지, 그날 일하기로 한 분께 하루치를 드린다', () => {
  // 관공서의 공휴일에 관한 규정(대통령령 제36290호)을 달력에 손으로 옮겨 적은 것. 제헌절은 2026년부터 다시 쉬고, 노동절과 제헌절에도 대체공휴일이 생겼다. 2027년 6월 6일 현충일은 일요일이지만 대체공휴일이 없다
  const of = (y, from) => [...D.offDays(y)].filter(d => d >= from).sort().map(d => d.slice(5) + '일월화수목금토'[C.dow(d)]).join(' ');
  assert.equal(of('2026', '2026-07-01'), '07-17금 08-15토 08-17월 09-24목 09-25금 09-26토 10-03토 10-05월 10-09금 12-25금');
  assert.equal(of('2027', '2027-01-01'), '01-01금 02-06토 02-07일 02-08월 02-09화 03-01월 05-01토 05-03월 05-05수 05-13목 06-06일 07-17토 07-19월 08-15일 08-16월 09-14화 09-15수 09-16목 10-03일 10-04월 10-09토 10-11월 12-25토 12-27월');
  // 토일 여덟 시간씩 일하는 분의 2026년 8월: 열흘 가운데 15일(토)이 광복절이다. 쉬셨으면 72시간에 하루치 8시간을 더하고, 주휴는 다섯 주다. 72시간이라고 적으셔도 하루치는 남는다. 네 명까지인 가게는 그날도 일할 날이다
  const p = person({kind: 'hour', pay: 10320, days: '06', mins: 480}), at = (rec, crew) => C.slip(p, '2026-08', rec, {crew}); assert.deepEqual([at({}, true), at({work: 72 * 60}, true), at({}, false), at({work: 72 * 60}, false)].map(s => [s.red, s.work / 60, s.g]), [[1, 72, 990720], [1, 72, 990720], [0, 80, 990720], [0, 72, 908160]]);
  // 평일에 일하는 분의 2027년 5월: 3일(노동절의 대체), 5일, 13일. 7월: 19일(제헌절의 대체)
  assert.deepEqual(['2027-05', '2027-07'].map(m => C.planOf(person({kind: 'hour', days: '12345', mins: 480}), m, true).red), [3, 1]);
});
test('달을 다 채우지 않은 월급: 날수로 나눈 금액이 최저임금보다 적으면 모자란 만큼 더한다', () => {
  const at = (more, month = '2026-12', crew = false, rec = {}) => C.slip(person({pay: 2156880, days: '12345', mins: 480, ...more}), month, rec, {crew}), of = s => s.lines.map(x => [x.k, x.n]);
  // 12월 1일(화)부터 10일(목)까지: 여드레 64시간에 주휴 8시간이라 72시간 × 10,320원 = 743,040원이다. 날수로 나누면 2,156,880원 × 10 ÷ 31 = 695,768원이라 47,272원이 모자란다. 고용노동부의 예시와 같은 셈이다
  const s = at({start: '2026-12-01', end: '2026-12-10'}); assert.deepEqual(of(s), [['base', 695768], ['fill', 47272]]); assert.equal(s.lines[1].how, '72시간 × 10,320원 - 695,768원'); assert.equal(s.g, 743040);
  // 14일(월)에 들어오면 열나흘 112시간에 주휴가 두 번이라 128시간, 1,320,960원이다. 식대가 들어 있어도 모두 더해 견준다
  assert.deepEqual([of(at({start: '2026-12-14'})), of(at({start: '2026-12-14', meal: 200000}))], [[['base', 1252382], ['fill', 68578]], [['base', 1136252], ['meal', 116130], ['fill', 68578]]]); assert.equal(at({start: '2026-12-14'}).taxed, 1320960);
  // 넉넉한 월급이거나, 한 달을 다 다녔거나, 이번 달 월급을 직접 적으셨으면 더하지 않는다. 월급 자체가 최저임금보다 낮으면 그것부터 고치시게 한다
  assert.deepEqual([at({start: '2026-12-14', pay: 2500000}), at({}), at({start: '2026-12-14'}, '2026-12', false, {amt: 1000000}), at({start: '2026-12-14', pay: 2000000})].map(x => x.lines.some(l => l.k === 'fill')), [false, false, false, false]);
  // 다섯 명 이상인 가게에서 하루 9시간씩이면 넘는 한 시간은 1.5배다. 하루 9시간의 최저 월급은 10,320원 × 241시간(209 + 21.7 × 1.5) = 2,487,120원이고, 열사흘 117시간에 크리스마스 하루치 8시간, 연장 13시간의 절반, 주휴 16시간을 더해 147시간 30분이다. 같은 날들을 최저시급으로 일한 분과 같은 돈이다
  const nine = {start: '2026-12-14', mins: 540}; assert.deepEqual([at({...nine, pay: 2487120}, '2026-12', true).g, at({...nine, kind: 'hour', pay: 10320}, '2026-12', true).g], [147.5 * 10320, 147.5 * 10320]);
  // 분은 올리지 않고 원에서만 올린다. 하루 8시간 15분인 230만 원 월급에 12월 31일에 들어오면 495분에 연장 15분의 절반을 더한 502.5분이라 86,430원이다. 날수로 나눈 74,194원을 뺀다
  const odd = at({start: '2026-12-31', pay: 2300000, mins: 495}, '2026-12', true); assert.deepEqual([of(odd), odd.lines[1].how], [[['base', 74194], ['fill', 12236]], '8시간 22.5분 × 10,320원 - 74,194원']);
  // 직원 수를 모르시면 다섯 명 이상으로 세고 여쭙는다. 네 명까지면 넘는 시간의 절반이 빠지고 크리스마스도 일할 날이라 열나흘 126시간에 주휴 16시간이다
  assert.deepEqual([undefined, true, false].map(crew => { const s = C.slip(person({...nine, pay: 2487120, days: '12345'}), '2026-12', {}, {crew}); return [s.g, s.asks]; }), [[147.5 * 10320, ['crew']], [147.5 * 10320, []], [142 * 10320, []]]);
});
test('적으신 시간과 요일을 알아듣는다', () => {
  assert.deepEqual(['8', '7.5', '4시간 30분', '4시간 반', '4:30', '90분', '팔', '', '8시'].map(C.minsOf), [480, 450, 270, 270, 270, 90, null, null, null]);
  // 어느 쪽인지 모를 쉼표와, 따로 적으신 두 숫자는 붙여 읽지 않는다
  assert.deepEqual(['1,0', '1,5시간', '8, 8', '8 8', '1 5시간'].map(C.minsOf), [null, null, null, null, null]);
  assert.deepEqual(['월수금', '월~금', '평일', '주말', '토, 일요일', '매일', '월-수,금', '금~월', '가', ''].map(C.daysOf), ['135', '12345', '12345', '06', '06', '0123456', '1235', '0156', null, null]);
  assert.equal(C.daysKo('0156'), '월금토일'); assert.equal(C.timeKo(270), '4시간 30분');
  // 달마다 다른 조건
  const p = {...person(), terms: [{on: '2026-07', pay: 10320}, {on: '2027-01', pay: 10700}]}; assert.deepEqual(['2026-06', '2026-12', '2027-01', '2028-01'].map(m => C.personAt(p, m).pay), [10320, 10320, 10700, 10700]);
  // 최저임금으로 맞춰 둔 달(least)은 그때까지의 금액이 더 많으면 그 금액 그대로다
  const q = pay => ({...person(), terms: [{on: '2026-07', kind: 'hour', pay, mins: 240}, {on: '2027-01', least: 10700}]}); assert.deepEqual([q(10320), q(11000)].map(x => ['2026-12', '2027-01', '2027-06'].map(m => C.personAt(x, m).pay)), [[10320, 10700, 10700], [11000, 11000, 11000]]); assert.equal('least' in C.personAt(q(10320), '2027-01'), false);
  // 금액은 하나만 받는다. 금액과 날수를 이어 적으셔도 붙여 읽지 않는다
  assert.deepEqual(['150000 2', '5000 5000', '250 만 원'].map(C.wonOf), [null, null, 2500000]);
  assert.deepEqual(['2500000', '2,500,000', '2,500,000원', '250만 원', '250만', '₩10,320', '0', '10,000원 5,000원', '10,0000', '1,00', '250만 5천', '-5', '3.5', '만원', ''].map(C.wonOf), [2500000, 2500000, 2500000, 2500000, 2500000, 10320, 0, null, null, null, null, null, null, null, null]);
});
test('시급에서 밤이나 쉬는 날의 시간이 일한 시간보다 길면 그 칸을 짚는다', () => {
  const p = person({kind: 'hour'}), at = (rec, work, q = p) => C.clashOf(q, rec, work); assert.deepEqual([at({night: 480}, 0), at({holi: '480,60'}, 480), at({over: 61}, 60), at({over: 60, night: 60, holi: '60'}, 120), at({}, 0), at({night: 480}, 0, person())], ['night', 'holi', 'over', '', '', '']);
  // 쉬는 날에 일한 시간은 더 일한 시간에 넣지 않는다. 둘을 더해 일한 시간보다 길면 겹쳐 적으신 것이다
  assert.deepEqual([at({over: 60, holi: '60'}, 119), at({over: 60, holi: '540,60'}, 659), at({over: 60, holi: '540,60'}, 660), at({over: 60, night: 60}, 60)], ['both', 'both', '', '']);
});
test('쉬는 날의 시간이 일한 시간보다 길게 적힌 동안에도 셈은 숫자이고, 어느 칸인지 짚는다', () => {
  const p = person({kind: 'hour', pay: 10320, days: '123456'}), rec = {work: 60, holi: '480'}, s = C.slip(p, '2026-12', rec, {crew: true}); assert.ok([s.g, s.send, s.over, ...s.lines.map(l => l.n)].every(Number.isFinite)); assert.ok(s.over >= 0); assert.equal(C.clashOf(p, rec, s.work), 'holi');
});
test('뗀 돈과 보낼 돈은 늘 맞아떨어지고, 드릴 돈보다 많이 떼면 그렇다고 말한다', () => {
  for (const kind of ['month', 'hour']) for (const pay of kind === 'month' ? [1000000, 2156880, 3333333, 12000000] : [10320, 12345, 30000]) for (const days of ['6', '135', '12345']) for (const month of ['2026-07', '2026-12', '2027-02']) for (const crew of [true, false, undefined]) {
    const s = C.slip(person({kind, pay, days, mins: 330}), month, {}, {crew}); assert.equal(s.g, s.lines.reduce((n, x) => n + x.n, 0)); assert.equal(s.cut, C.total(s.cuts)); assert.equal(s.send, s.g - s.cut);
    for (const n of [...cutsOf(s), ...shopOf(s)]) assert.ok(Number.isSafeInteger(n) && n >= 0 && n % 10 === 0);
  }
  const lack = C.slip(person({kind: 'hour', pay: 10320, days: '12345', mins: 240}), '2026-12', {work: 60, miss: 5}, {crew: false}); assert.equal(lack.send, 0); assert.ok(lack.lack > 0);
});
