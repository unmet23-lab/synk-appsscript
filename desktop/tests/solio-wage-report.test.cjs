'use strict';
// 솔리오의 직원 신고와 보험료 지원(2026-12-26). 이름과 금액은 모두 지어낸 값이고, 기한과 금액은 조문과 고시를 보고 손으로 계산해 적었다.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/solio-wage-calc.cjs'), {part, weigh} = require('../src/solio-wage.cjs');
const {answerOf} = require('../src/solio-wage-report.cjs');
const {place} = require('./helpers/solio-tax-place.cjs');

const person = more => ({id: 's1', name: '김가상', kind: 'month', pay: 2300000, meal: 0, days: '12345', mins: 480, payday: 10, lag: 1, start: '2024-03-04', end: '', from: '2026-12', age: '', ...more});
const frozen = v => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(frozen); } return v; };
/* 장부에 적힌 사람. more에는 사람의 칸, term에는 금액과 시간을 적는다 */
const who = ({id = 's1', name = '김가상', start = '2026-12-14', made = start, from = [start.slice(0, 7), '2026-07'].sort().at(-1), kind = 'month', pay = 2300000, days = '12345', mins = 480, age = '', base = 0, terms, ...more} = {}) => ({id, name, kind, payday: 10, lag: 1, start, end: '', from, made, terms: terms || [{on: from, kind, pay, meal: 0, days, mins, base, family: 0, kids: 0, age}], ...more});
const snapOf = (today, staff, {month = [], day = [], told = [], raws = []} = {}) => JSON.parse(JSON.stringify(part.snap(frozen({today, things: structuredClone({staff, month, day, told}), set: {}, data: {read: raws, raws, prefs: {}}, parts: {}}), {hold: () => ({})}, 'a')));
const report = (today, staff, things) => snapOf(today, staff, things).report, dues = x => Object.fromEntries(x.list.map(v => [v.k, v.due])), one = l => { assert.equal(l.length, 1); return l[0]; };
/* 앱이 하는 것처럼 장부에 붙여 쓴다 */
function seat(t, at) {
  const day = d => new Date(+d.slice(0, 4), d.slice(5, 7) - 1, +d.slice(8), 10), o = place(t, {at: day(at), parts: [part]}), act = (what, v = {}) => o.act('wage.' + what, v);
  return {act, to: d => { o.at = day(d); }, undo: async r => { const back = await o.tax.act({do: 'undo', token: r.undo}); assert.equal(back.ok, true, back.message); }, wage: async () => { const s = await o.tax.snapshot(); assert.deepEqual(s.broken, [], String(o.tax.faults().get('wage.snap')?.stack || '')); return s.parts.wage; }};
}
const good = async (x, what, v) => { const r = await x.act(what, v); assert.equal(r.ok, true, `${what}: ${r.message}`); return r; };
const MONTHLY = {name: '김가상', kind: 'month', pay: 2300000, days: '월화수목금', mins: '8시간', payday: 10, lag: true, start: '2026-12-14', age: ''};

test('보험료 지원: 2026년 80%와 2027년 60%, 최대 금액은 고시에 적힌 것과 같다', () => {
  // 2026년 최대: 국민연금 저마다 87,400원, 고용보험 직원 16,560원과 사장님 21,160원. 2027년 최대: 국민연금 저마다 69,000원
  const gain = (pay, m) => C.gainOf(person({pay}), m), cuts = (pay, m, more) => C.slip(person({pay, aid: '2026-10-02', aided: true, ...more}), m);
  assert.deepEqual([gain(2300000, '2026-12'), gain(2690000, '2026-12')], [{staff: 87400 + 16560, shop: 87400 + 21160}, {staff: 87400 + 16560, shop: 87400 + 21160}]);
  assert.deepEqual([gain(2300000, '2027-01'), gain(2690000, '2027-01')], [{staff: 69000 + 13800, shop: 69000 + 17250}, {staff: 69000 + 13800, shop: 69000 + 17250}]);
  // 230만 원보다 적으면 그 보험료의 80%다. 200만 원: 국민연금 95,000원과 고용보험 18,000원, 23,000원
  assert.deepEqual(gain(2000000, '2026-12'), {staff: 76000 + 14400, shop: 76000 + 18400}); assert.equal(gain(2700000, '2026-12'), null);
  // 직원에게서는 그달부터 덜 뗀다
  assert.deepEqual([cuts(2300000, '2026-12').cuts.np, cuts(2300000, '2026-12').cuts.ei], [21850, 4140]); assert.deepEqual([cuts(2500000, '2026-12').cuts.np, cuts(2500000, '2026-12').cuts.ei], [31350, 5940]);
  assert.deepEqual([cuts(2000000, '2026-12').cuts.np, cuts(2000000, '2026-12').cuts.ei], [19000, 3600]); assert.deepEqual([cuts(2300000, '2027-01').cuts.np, cuts(2300000, '2027-01').cuts.ei], [46000, 9200]);
  // 건강보험, 산재보험, 세금은 그대로다
  const {cuts: a, shop: b} = C.slip(person(), '2026-12'), {cuts: x, shop: y} = cuts(2300000, '2026-12'); for (const k of ['hi', 'lc', 'a', 'b']) assert.equal(x[k], a[k]); for (const k of ['hi', 'lc', 'wc']) assert.equal(y[k], b[k]);
  // 신청한 달부터 서른여섯 달이다. 신청하기 전의 달과, 아직 정해지지 않은 분은 다 뗀다
  const on = m => !!cuts(2300000, m, {aid: '2026-12-20'}).help; assert.deepEqual(['2026-11', '2026-12', '2029-11', '2029-12'].map(on), [false, true, true, false]); assert.equal(cuts(2300000, '2026-12', {aided: undefined}).help, undefined);
  // 그달에 더 일해 늘어난 고용보험료는 지원받는 것으로 세지 않는다: 240만 원의 21,600원에서 200만 원의 80%인 14,400원만 뺀다
  assert.equal(C.slip(person({pay: 2000000, aid: '2026-10-02', aided: true}), '2026-12', {more: 400000}).cuts.ei, 21600 - 14400);
  // 60세부터는 고용보험만, 65세를 넘겨 들어온 분은 지원이 없다
  assert.deepEqual(C.gainOf(person({age: 'old'}), '2026-12'), {staff: 16560, shop: 21160}); assert.equal(C.gainOf(person({age: 'late'}), '2026-12'), null);
});
test('보험료 지원: 고지서에서는 다음 달에 빠진다', () => {
  const bills = more => { const l = snapOf('2027-02-20', [who({start: '2024-03-04', made: '2026-10-01', from: '2026-11', ...more})]).insured; return m => { const x = l.find(v => v.month === m); return [...['np', 'ei'].map(k => x.rows.find(v => v[0] === k).slice(1)), x.less]; }; }, on = bills({aid: '2026-11-03', aided: true});
  // 줄마다 [직원 몫, 사장님 몫]이다. 첫 달부터 직원에게는 덜 떼는데 고지서는 그대로다: 국민연금 218,500원, 고용보험 47,150원
  assert.deepEqual(on('2026-11'), [[21850, 218500 - 21850], [4140, 47150 - 4140], undefined]);
  // 12월 고지서에는 11월의 80%가, 1월 고지서에는 12월의 80%가, 2월 고지서에는 1월의 60%가 빠진다
  assert.deepEqual(on('2026-12'), [[21850, 218500 - 174800 - 21850], [4140, 47150 - 37720 - 4140], 212520]); assert.deepEqual(on('2027-01'), [[46000, 230000 - 174800 - 46000], [9200, 51750 - 37720 - 9200], 212520]); assert.deepEqual(on('2027-02'), [[46000, 230000 - 138000 - 46000], [9200, 51750 - 31050 - 9200], 169050]);
  // 서른여섯 달이 끝난 다음 달에는 직원에게 다 떼는데 고지서는 앞달 지원금만큼 적다. 고지서가 모두 직원 몫이다
  assert.deepEqual(bills({aid: '2024-02-01', aided: true})('2027-02'), [[230000 - 138000, 0], [51750 - 31050, 0], 169050]);
  // 급여명세의 두 몫을 더하면 늘 지원을 빼기 전의 그달 보험료다. 덜 뗀 만큼은 사장님이 먼저 내신다
  const full = C.slip(person(), '2026-12'), aided = C.slip(person({aid: '2026-10-02', aided: true}), '2026-12'); for (const k of ['np', 'ei']) assert.equal(aided.cuts[k] + aided.shop[k], full.cuts[k] + full.shop[k]); assert.deepEqual(C.bareOf(aided), {cuts: full.cuts, shop: full.shop});
  // 사장님이 따로 내시는 돈(own)에서는 다음 달에 돌아올 사장님 몫만 뺀다: 국민연금 87,400원과 고용보험 21,160원
  assert.deepEqual([aided.help, full.own - aided.own], [{np: 87400, ei: 16560}, 87400 + 21160]);
});
test('입사 신고: 건강보험은 14일, 나머지는 다음 달 15일이고 쉬는 날이면 다음 평일이다', () => {
  const at = start => dues(one(report('2027-01-02' < start ? start : [start, '2026-12-24'].sort()[1], [who({start})]).join));
  assert.deepEqual(at('2026-12-14'), {hi: '2026-12-28', np: '2027-01-15', ei: '2027-01-15'});
  // 12월 11일부터 14일은 성탄절인 25일 금요일이라 28일 월요일이다
  assert.deepEqual(at('2026-12-11'), {hi: '2026-12-28', np: '2027-01-15', ei: '2027-01-15'}); assert.deepEqual(at('2026-12-01').hi, '2026-12-15');
  // 다음 달 15일이 일요일이면 월요일이다
  assert.equal(dues(one(report('2026-10-20', [who({start: '2026-10-19'})]).join)).np, '2026-11-16');
  // 아직 오시지 않은 분은 서지 않고, 오신 날부터 선다
  const soon = [who({start: '2027-01-04', made: '2026-12-26'})]; assert.deepEqual(report('2027-01-03', soon).join, []); assert.equal(report('2027-01-04', soon).join.length, 1);
});
test('입사 신고: 솔리오에 적으시기 전에 기한이 모두 지났으면 이미 하신 것으로 보고, 오래된 것은 더 묻지 않는다', () => {
  assert.deepEqual(report('2026-12-26', [who({start: '2024-03-04', made: '2026-12-01'})]).join, []);
  // 11월 10일에 들어온 분을 12월 10일에 적으셨으면 국민연금의 기한이 닷새 남아, 지난 건강보험까지 함께 보인다
  const half = [who({start: '2026-11-10', made: '2026-12-10'})]; assert.deepEqual(dues(one(report('2026-12-10', half).join)), {hi: '2026-11-24', np: '2026-12-15', ei: '2026-12-15'}); assert.deepEqual(report('2026-12-16', [who({start: '2026-11-10', made: '2026-12-16'})]).join, []);
  assert.deepEqual(one(report('2026-12-10', half).join).list.map(v => !!v.old), [true, false, false], '적으시기 전에 지난 기한에는 표가 있다');
  // 기한이 지나고 석 달까지 묻는다. 건강보험의 기한은 11월 24일, 국민연금은 12월 15일이었다
  const ks = d => (report(d, half).join[0]?.list || []).map(v => v.k); assert.deepEqual([ks('2027-02-24'), ks('2027-02-25'), ks('2027-03-17'), ks('2027-03-18')], [['hi', 'np', 'ei'], ['np', 'ei'], ['np', 'ei'], []]);
});
test('입사 신고: 드는 보험만 신고하고, 정하지 않으신 것은 그 자리에서 여쭙는다', () => {
  // 한 주 12시간은 국민연금과 건강보험에 들지 않는다. 석 달 이상 일하실지에 따라 고용보험이 갈린다
  const short = more => report('2026-12-15', [who({kind: 'hour', pay: 11000, days: '06', mins: 360, ...more})]).join, x = one(short()); assert.deepEqual([x.list.map(v => v.k), x.asks, x.week], [['ei'], ['long'], 720]); assert.deepEqual(one(short({long: true})).asks, []); assert.deepEqual(short({long: false}), []);
  // 한 주 14시간은 한 달로 60시간이 넘어 국민연금과 건강보험도 여쭙는다
  assert.deepEqual(one(short({mins: 420})).asks, ['long', 'enrolled']); assert.deepEqual(one(short({mins: 420, enrolled: false, long: true})).list.map(v => v.k), ['ei']);
  // 60세부터는 국민연금이 없고, 65세를 넘겨 들어온 분도 고용보험에는 신고한다. 끄신 보험은 신고하지 않는다
  const ks = more => report('2026-12-15', [who(more)]).join.flatMap(v => v.list.map(y => y.k)); assert.deepEqual([ks({age: 'old'}), ks({age: 'late'}), ks({np: false}), ks({np: false, hi: false, ei: false})], [['hi', 'ei'], ['hi', 'ei'], ['hi', 'ei'], []]);
});
test('입사 신고: 시간이 늘어 뒤에 드는 보험과, 석 달을 채운 짧은 근무', () => {
  // 토요일만 오시다가 12월부터 닷새를 일하시면, 국민연금과 건강보험은 12월 1일에 든다
  const term = (on, days, mins, more) => ({on, days, mins, ...more}), base = {kind: 'hour', pay: 11000, meal: 0, base: 0, family: 0, kids: 0, age: ''}, grown = who({start: '2026-08-03', made: '2026-08-03', kind: 'hour', long: true, terms: [term('2026-08', '6', 360, base), term('2026-12', '12345', 240)]});
  const told = [{id: 'join.s1', at: '2026-09-01', start: '2026-08-03', ks: ['ei']}]; assert.deepEqual(one(report('2026-09-01', [grown]).join).list.map(v => [v.k, v.due]), [['ei', '2026-09-15']]); assert.deepEqual(report('2026-09-01', [grown], {told}).join, []);
  // 먼저 든 고용보험을 신고했다고 적으셨으면 남은 것만 선다
  const x = one(report('2026-12-05', [grown], {told}).join); assert.deepEqual(x.list.map(v => [v.k, v.on, v.due, v.grown]), [['hi', '2026-12-01', '2026-12-15', true], ['np', '2026-12-01', '2027-01-15', true]]); assert.equal(x.week, 1200);
  // 들어온 날을 고치시면 다시 선다
  assert.equal(report('2026-09-01', [{...grown, start: '2026-08-10'}], {told}).join.length, 1);
  // 석 달보다 짧게 오시기로 했다가 석 달을 채우시면, 고용보험은 처음 들어온 날에 든 것으로 신고한다. 10월 5일부터 석 달은 1월 4일에 찬다
  const long = who({start: '2026-10-05', made: '2026-10-05', kind: 'hour', pay: 11000, days: '06', mins: 360, long: false}); assert.deepEqual([report('2026-12-31', [long]).join, report('2027-01-03', [long]).join], [[], []], '채우시기 전에는 서지 않는다'); assert.deepEqual(one(report('2027-01-04', [long]).join).list, [{k: 'ei', on: '2026-10-05', due: '2027-02-15', three: true}]);
});
test('퇴사 신고: 자격은 그만둔 다음 날에 없어지고, 올해 일한 보수를 달로 더한다', () => {
  const quit = (end, more) => who({start: '2026-09-01', made: '2026-09-01', from: '2026-11', end, pay: 2600000, ...more}), at = (d, end, things) => report(d, [quit(end)], things).quit;
  assert.deepEqual(at('2026-12-10', '2026-12-10'), [], '그만두시는 날까지는 서지 않는다');
  const x = one(at('2026-12-11', '2026-12-10')); assert.deepEqual([x.lost, dues(x)], ['2026-12-11', {hi: '2026-12-28', np: '2027-01-15', ei: '2027-01-15'}]);
  // 11월은 온 달이고 12월은 31일 가운데 10일이다: 2,600,000 × 10 ÷ 31 = 838,709.6…을 올린다. 9월과 10월은 솔리오가 모른다
  assert.deepEqual(x.years, [{year: '2026', pay: 2600000 + 838710, months: 2, since: '2026-11', guess: true}]);
  // 해의 마지막 날에 그만두시면 자격은 1월 1일에 없어지는데, 다른 보험의 기한은 그만둔 12월로 센다
  assert.deepEqual(dues(one(at('2027-01-01', '2026-12-31'))), {hi: '2027-01-15', np: '2027-01-15', ei: '2027-01-15'});
  // 14일째가 토요일이면 월요일이다. 3월에 한 해 치를 신고하기 전이라 앞의 해 보수도 준다
  const y = one(at('2027-01-16', '2027-01-15')); assert.deepEqual(dues(y), {hi: '2027-02-01', np: '2027-02-15', ei: '2027-02-15'}); assert.deepEqual(y.years.map(v => [v.year, v.months, v.pay]), [['2026', 2, 5200000], ['2027', 1, 1258065]]);
  assert.deepEqual(at('2026-12-11', '2026-12-10', {told: [{id: 'quit.s1', at: '2026-12-11', end: '2026-12-10'}]}), []); assert.equal(at('2026-12-15', '2026-12-12', {told: [{id: 'quit.s1', at: '2026-12-11', end: '2026-12-10'}]}).length, 1, '그만둔 날을 고치시면 다시 선다');
  // 일하지 않은 달로 넘기신 달은 세지 않고, 보내신 달은 보낸 그대로 더한다
  const p = quit('2026-12-10'), sent = {...C.slip(C.personAt(p, '2026-11'), '2026-11'), taxed: 2650000}, s = one(report('2026-12-11', [p], {month: [{id: 's1.2026-11', who: 's1', name: '김가상', m: '2026-11', sent: '2026-12-08', slip: sent}, {id: 's1.2026-12', who: 's1', name: '김가상', m: '2026-12', off: '2026-12-11'}]}).quit); assert.deepEqual(s.years, [{year: '2026', pay: 2650000, months: 1, since: '2026-11'}]);
  // 3월에 신고하기 전에 그만두셨으면 지난해 보수까지 여기 적고, 신고하신 뒤면 올해 것만 적는다
  const early = quit('2027-03-05', {from: '2026-12'}), yearsOf = told => one(report('2027-03-06', [early], {told}).quit).years.map(v => v.year); assert.deepEqual([yearsOf([]), yearsOf([{id: 'total.2026', at: '2027-03-02'}]), yearsOf([{id: 'total.2026', at: '2027-03-06'}])], [['2026', '2027'], ['2027'], ['2026', '2027']]);
  // 남은 분이 있으면 사업장 탈퇴는 말하지 않는다
  assert.equal(report('2026-12-11', [quit('2026-12-10')]).last, true); assert.equal(report('2026-12-11', [quit('2026-12-10'), who({id: 's2', start: '2024-03-04', made: '2026-09-01'})]).last, false);
});
test('퇴사 신고: 가입을 신고하신 보험은 석 달을 채우지 못하셨어도 서고, 시간이 줄어 앞서 빠진 보험은 따로 알린다', () => {
  // 한 주 12시간이라 고용보험만 신고하셨고, 석 달이 되기 전에 그만두셨다. 신고하지 않으셨으면 드신 적이 없는 것이고, 직접 끄신 보험은 뺀다
  const told = (start, ks) => [{id: 'join.s1', at: start, start, ks}], short = {kind: 'hour', pay: 11000, days: '06', mins: 360, end: '2027-02-10'}, ks = (more, ...l) => report('2027-02-11', [who({...short, ...more})], {told: l.length ? told('2026-12-14', l) : []}).quit.flatMap(q => q.list.map(v => v.k));
  assert.deepEqual([ks({}, 'ei'), ks({}), ks({ei: false}, 'ei')], [['ei'], [], []]);
  // 예순이 되면 국민연금은 저절로 끝나 퇴사할 때 신고하지 않는다
  const full = who({end: '2027-02-10', age: 'old'}); assert.deepEqual(one(report('2027-02-11', [full], {told: told('2026-12-14', ['hi', 'np', 'ei'])}).quit).list.map(v => v.k), ['hi', 'ei']);
  // 닷새를 일하시다 12월부터 토요일만 나오셨으면 국민연금과 건강보험은 그때 빠졌다. 그때 신고하셨는지는 솔리오가 모른다
  const term = (on, days, mins) => ({on, days, mins, kind: 'hour', pay: 11000, meal: 0, base: 0, family: 0, kids: 0, age: ''}), less = who({start: '2026-08-03', made: '2026-08-03', kind: 'hour', long: true, end: '2027-01-20', terms: [term('2026-08', '12345', 240), term('2026-12', '6', 360)]}), x = one(report('2027-01-21', [less], {told: told('2026-08-03', ['hi', 'np', 'ei'])}).quit); assert.deepEqual([x.list.map(v => v.k), x.thin], [['ei'], {ks: ['hi', 'np'], on: '2026-12-01'}]); assert.equal(one(report('2026-12-11', [who({start: '2026-09-01', made: '2026-09-01', end: '2026-12-10'})]).quit).thin, undefined);
});
test('한 달이 안 되게 다니신 분은 입사 신고 대신 근로내용을 신고하고, 이미 입사를 신고하셨으면 퇴사를 신고한다', () => {
  // 12월 1일부터 12일까지 평일 아흐레, 하루 4시간: 36시간과 주휴 한 번 4시간, 시급 10,320원
  const p = who({start: '2026-12-01', made: '2026-12-01', end: '2026-12-12', kind: 'hour', pay: 10320, mins: 240}), r = report('2026-12-14', [p]); assert.deepEqual([r.join, r.quit], [[], []]);
  assert.deepEqual(one(r.brief), {id: 's1', name: '김가상', start: '2026-12-01', end: '2026-12-12', list: [{m: '2026-12', from: '2026-12-01', to: '2026-12-12', days: 9, pay: 412800, due: '2027-01-15'}]});
  // 두 달에 걸치면 달마다 신고한다. 성탄절과 새해 첫날은 쉬신 것으로 본다
  const two = one(report('2027-01-11', [who({start: '2026-12-21', end: '2027-01-08', kind: 'hour', pay: 11000, mins: 240})]).brief); assert.deepEqual(two.list.map(v => [v.m, v.days, v.due]), [['2026-12', 8, '2027-01-15'], ['2027-01', 5, '2027-02-15']]);
  const told = [{id: 'join.s1', at: '2026-12-02', start: '2026-12-01', ks: ['hi', 'np', 'ei']}], after = report('2026-12-14', [p], {told}); assert.deepEqual(after.brief, []); assert.deepEqual(one(after.quit).list.map(v => [v.k, v.due]), [['hi', '2026-12-28'], ['np', '2027-01-15'], ['ei', '2027-01-15']]);
  // 하루에 약속보다 오래 일하셨어도 일한 날은 나오시기로 한 날보다 많지 않다. 12월 5일 토요일과 6일 일요일 이틀에 열여섯 시간, 7일부터 사흘에 열여덟 시간
  const came = (start, end, days, work) => one(one(report('2026-12-28', [who({start, end, days, kind: 'hour', pay: 11000, mins: 240})], {month: [{id: 's1.2026-12', who: 's1', name: '김가상', m: '2026-12', work}]}).brief).list).days; assert.deepEqual([came('2026-12-05', '2026-12-06', '06', 960), came('2026-12-07', '2026-12-09', '12345', 1080), came('2026-12-07', '2026-12-11', '12345', 720)], [2, 3, 3]);
  // 한 달을 꼭 채우셨으면 보통의 입사와 퇴사다
  const full = report('2027-01-02', [who({start: '2026-12-01', made: '2026-12-01', end: '2026-12-31'})]); assert.deepEqual([full.join.length, full.quit.length, full.brief.length], [1, 1, 0]);
});
test('보험료 지원을 받으실 수 있는 분: 새로 드신 분만, 한 달에 덜 내는 금액과 함께', () => {
  const gain = (more, d = '2026-12-15', others = []) => report(d, [who(more), ...others]).join[0]?.gain, aid = (more, d = '2026-12-26') => report(d, [who(more)]).aid;
  // 12월에 보셔도 온 한 달을 다니시는 1월의 값이다
  assert.deepEqual(gain(), {staff: 82800, shop: 86250}); assert.deepEqual([gain({pay: 2700000}), gain({pay: 2690000})?.shop], [undefined, 86250]);
  const crew = n => Array.from({length: n}, (_, i) => who({id: 'x' + i, name: '직원' + i, start: '2024-03-04', made: '2026-12-01'})); assert.ok(gain({}, '2026-12-15', crew(8))); assert.equal(gain({}, '2026-12-15', crew(9)), undefined, '열 명부터는 지원하지 않는다');
  // 입사 신고 줄이 있는 분은 그 줄에서 여쭙고, 신고만 하셨거나 줄이 없으면 따로 선다. 드신 지 석 달까지다
  const told = [{id: 'join.s1', at: '2026-12-16', start: '2026-12-14', ks: ['hi', 'np', 'ei']}]; assert.deepEqual(report('2026-12-15', [who()]).aid, []); assert.deepEqual(report('2026-12-16', [who()], {told}).aid, [{id: 's1', name: '김가상', gain: {staff: 82800, shop: 86250}}]);
  assert.equal(aid({start: '2026-09-10', made: '2026-12-20'}).length, 1); assert.deepEqual([aid({start: '2026-08-31', made: '2026-12-20'}), aid({start: '2026-11-02', made: '2026-12-20', aided: false}), aid({start: '2026-11-02', made: '2026-12-20', end: '2026-12-30'})], [[], [], []]);
});
test('신청한 지원의 답은 공단이 알리는 때에 여쭙는다', () => {
  assert.deepEqual(['2026-12-01', '2026-12-15', '2026-12-16', '2027-01-31'].map(answerOf), ['2026-12-26', '2026-12-26', '2027-01-26', '2027-02-26']);
  const at = (d, more) => report(d, [who({aid: '2026-12-20', ...more})]).answer.length; assert.deepEqual([at('2027-01-25'), at('2027-01-26'), at('2027-04-28'), at('2027-04-29')], [0, 1, 1, 0]); assert.deepEqual([at('2027-01-26', {aided: true}), at('2027-01-26', {aided: false})], [0, 0]);
  // 기다리시다 그만두신 분도 그때까지의 몫은 지원받으니 여쭙는다. 신청한 달보다 앞서 그만두셨거나 한 달이 안 되게 다니신 분은 받을 것이 없다
  assert.deepEqual([at('2027-01-26', {end: '2027-01-20'}), at('2027-01-26', {start: '2026-08-03', end: '2026-11-30'}), at('2027-01-26', {end: '2027-01-08'})], [1, 0, 0]);
  // 가게가 신청해 둔 것으로 보는 때: 답을 기다리는 동안, 그리고 지난해 말일에 받고 있던 해다. 서른여섯 달이 지났으면 끝났다
  const on = (d, more) => report(d, [who({start: '2024-01-02', made: '2026-12-01', from: '2026-12', ...more})]).applied; assert.deepEqual([on('2027-04-28', {aid: '2026-12-20'}), on('2027-04-29', {aid: '2026-12-20'})], [true, false]);
  assert.deepEqual([{end: '2026-12-31'}, {end: '2026-12-30'}, {aid: '2024-01-02'}, {aid: '2023-12-02'}].map(v => on('2027-01-05', {aid: '2026-10-01', aided: true, ...v})), [true, false, true, false]);
  // 이미 신청해 둔 가게에 새로 오신 분은 따로 신청하지 않는다
  const r = report('2027-01-05', [who({aid: '2026-12-20', aided: true}), who({id: 's2', name: '박알바', start: '2027-01-04'})]); assert.equal(r.applied, true); assert.deepEqual(r.aid, []); assert.ok(r.join.find(x => x.id === 's2').gain);
});
test('한 해 치 보수총액: 2027년 3월에 한 번, 솔리오가 아는 만큼', () => {
  const staff = [who({start: '2024-03-04', made: '2026-11-02', from: '2026-11', pay: 2500000}), who({id: 's2', name: '박퇴사', start: '2024-03-04', made: '2026-11-02', from: '2026-11', end: '2026-12-10'}), who({id: 's3', name: '새사람', start: '2027-02-01', made: '2027-02-01'})], day = [{id: 'd1', who: 'x', name: '한일용', last: '2026-12-05', n: 2, pay: 120000, mins: 480}, {id: 'd2', who: 'x', name: '한일용', last: '2027-01-05', n: 1, pay: 120000, mins: 480}];
  const at = (d, things = {day}) => report(d, staff, things).total; assert.equal(at('2027-02-28'), null);
  assert.deepEqual(at('2027-03-02'), {year: '2026', due: '2027-03-15', list: [{id: 's1', name: '김가상', start: '2024-03-04', year: '2026', pay: 5000000, months: 2, since: '2026-11', guess: true}], left: 1, daily: {n: 1, pay: 240000}});
  assert.equal(at('2027-03-02', {day, told: [{id: 'total.2026', at: '2027-03-02'}]}), null); assert.ok(at('2027-04-15')); assert.equal(at('2027-04-16'), null, '기한이 지나고 한 달까지 묻는다'); assert.equal(at('2028-03-02'), null);
  assert.equal(report('2027-03-20', [who({start: '2024-03-04', made: '2027-03-20'})]).total, null, '기한이 지난 뒤에 적으신 가게는 이미 하신 것으로 본다');
  // 신고하기 전에 그만두신 분은 퇴사를 신고할 때 적는다. 모두 그만두셨어도 「대상근로자 없음」으로 내니 줄은 선다
  const gone = more => who({start: '2024-03-04', made: '2026-11-02', from: '2026-11', ...more}), only = l => { const x = report('2027-03-10', l).total; return x && [x.list.length, x.left, x.daily]; }; assert.deepEqual([only([gone({end: '2027-03-09'})]), only([gone({end: '2025-12-31'})]), only([])], [[0, 1, undefined], null, null]);
  // 한 달이 안 되게 일하신 분은 근로내용으로 신고한 일용근로자다. 12월 1일부터 12일까지 평일 아흐레 412,800원
  assert.deepEqual(only([who({start: '2026-12-01', made: '2026-12-01', end: '2026-12-12', kind: 'hour', pay: 10320, mins: 240})]), [0, 0, {n: 1, pay: 412800}]);
  // 석 달보다 짧게, 한 주 6시간만 일하기로 하신 분은 고용보험에 들지 않는다
  assert.deepEqual(report('2027-03-10', [gone(), who({id: 's2', start: '2026-12-05', made: '2026-12-05', kind: 'hour', pay: 11000, days: '6', mins: 360, long: false})]).total.list.map(v => !!v.other), [false, false], '석 달을 채우셨다'); assert.deepEqual(report('2027-03-02', [gone(), who({id: 's2', start: '2026-12-05', made: '2026-12-05', kind: 'hour', pay: 11000, days: '6', mins: 360, long: false})]).total.list.map(v => !!v.other), [false, true]);
});
test('진짜 장부에서: 신고와 신청을 적고, 지원이 정해지면 다 떼고 보낸 만큼을 다음 급여에 더해 돌려 드린다', async t => {
  const x = seat(t, '2026-12-15'), {id} = await good(x, 'staff', MONTHLY); let r = (await x.wage()).report; assert.deepEqual([one(r.join).id, r.first, r.applied], [id, true, false]);
  const done = await good(x, 'reported', {kind: 'join', list: [id], aid: true}); assert.deepEqual([done.n, done.name, done.asked], [1, '김가상', 1]); r = (await x.wage()).report; assert.deepEqual([r.join, r.aid, r.answer, r.applied], [[], [], [], true]);
  // 되돌리면 신고와 신청이 함께 돌아온다
  await x.undo(done); r = (await x.wage()).report; assert.deepEqual([r.join.length, r.applied], [1, false]); await good(x, 'reported', {kind: 'join', list: [id], aid: true}); assert.equal((await x.act('reported', {kind: 'join', list: [id]})).ok, false, '없는 줄은 적지 않는다');
  // 정해지기 전에는 다 뗀다. 12월은 달 가운데 들어와 고용보험만 있다: 2,300,000 × 18 ÷ 31 = 1,335,484원의 0.9%는 12,010원
  x.to('2027-01-08'); let p = one((await x.wage()).pays); assert.deepEqual([p.slip.cuts.ei, p.applied, p.slip.help], [12010, true, undefined]); await good(x, 'sent', {id: id + '.2026-12', date: '2027-01-08'});
  assert.equal(one((await x.wage()).report.answer).since, '2026-12');
  // 12월의 80%는 9,608원이고 10원 아래를 버린다. 2월에 드리는 1월 급여에 더한다
  const yes = await good(x, 'aided', {id, on: true}); assert.deepEqual([yes.name, yes.back, yes.month], ['김가상', 9600, '2027-01']);
  x.to('2027-02-05'); let w = await x.wage(); p = one(w.pays); assert.deepEqual([p.slip.cuts.np, p.slip.cuts.ei, p.slip.back], [46000, 9200, {np: 0, ei: 9600, list: [{m: '2026-12', np: 0, ei: 9600}]}]); assert.equal(p.slip.send, p.slip.g - p.slip.cut + 9600);
  // 1월 고지서: 국민연금은 12월에 없었으니 그대로고, 고용보험은 12월 지원금(9,600원과 15,340원의 80%인 12,270원)이 빠진다
  const jan = w.insured.find(q => q.month === '2027-01'); assert.deepEqual([jan.less, jan.help, jan.rows.find(q => q[0] === 'np'), jan.rows.find(q => q[0] === 'ei')], [21870, true, ['np', 46000, 184000], ['ei', 9200, 23000 + 28750 - 21870 - 9200]]);
  await good(x, 'sent', {id: id + '.2027-01', date: '2027-02-05'}); w = await x.wage(); assert.equal(w.slips[0].back, 9600);
  // 돌려 드린 뒤에는 다시 더하지 않는다. 12월 급여를 거두고 다시 적으셔도 두 번 빼지 않는다
  x.to('2027-03-05'); assert.equal(one((await x.wage()).pays).slip.back, undefined); await good(x, 'back', {id: id + '.2026-12'}); const again = (await x.wage()).pays.find(q => q.month === '2026-12'); assert.deepEqual([again.slip.cuts.ei, again.slip.help, again.slip.back], [12010, undefined, undefined]);
});
test('돌려 드린 지원금까지 비용이 맞는다: 급여와 보험료의 비용은 통장에서 나간 돈에 뗀 세금을 더한 것과 같다', () => {
  // 12월 급여는 지원이 정해지기 전에 다 떼고 보냈고, 1월 급여에 그 지원금을 더해 보냈다
  const p = who({aid: '2026-12-20', aided: true}), row = (m, sent, slip) => ({id: 's1.' + m, who: 's1', name: '김가상', m, sent, slip}), dec = row('2026-12', '2027-01-08', C.slip({...C.personAt(p, '2026-12'), aided: undefined}, '2026-12')), {slip} = one(snapOf('2027-02-05', [p], {month: [dec]}).pays);
  assert.equal(slip.back.ei, 9600); const month = [dec, row('2027-01', '2027-02-05', slip)], bill = snapOf('2027-02-09', [p], {month}).insured.find(q => q.month === '2027-01'), all = bill.staff + bill.shop, bank = (id, date, g, name) => ({id, kind: 'bank', dir: 'out', date, g, name, memo: ''}), paid = slip.send + all + slip.cuts.a + slip.cuts.b;
  const costs = raws => part.spends({staff: [p], month, ins: raws.length ? [] : [{id: '2027-01', at: '2027-02-09', rows: bill.rows, who: []}]}, raws).filter(v => v.id === 's1.2027-01' || v.id === 'back.s1.2027-01' || v.id.startsWith('ins.2027-01')), sum = l => l.reduce((n, v) => n + v.g, 0);
  assert.equal(sum(costs([bank('b1', '2027-02-05', slip.send, '김가상'), bank('b2', '2027-02-10', all, '사회보험통합징수')])), paid); assert.equal(sum(costs([])), paid, '통장 없이 냈다고만 적으셔도 같다');
  // 더해 보낸 9,600원은 급여와 따로 한 줄로 선다. 통장에는 급여와 한 번에 나갔으니 거래와 따로 맞추지 않는다
  const line = costs([]).find(v => v.id === 'back.s1.2027-01'); assert.deepEqual([line.date, line.g, line.got, line.cat, line.why], ['2027-02-05', 9600, undefined, '보험', '면세']); assert.equal(costs([]).find(v => v.id === 's1.2027-01').g, slip.g);
});
test('고지서보다 많이 뗀 달에도 비용이 맞는다', () => {
  // 받고 계신 지원을 12월 급여를 다 떼고 보낸 뒤에 적으셨다. 국민연금은 109,250원을 뗐는데 고지서는 43,700원이라, 남는 65,550원만큼 사장님이 덜 내신다
  const p = who({start: '2026-03-02', from: '2026-12', payday: 25, lag: 0, aid: '2026-10-01', aided: true}), slip = C.slip({...C.personAt(p, '2026-12'), aided: false}, '2026-12'), month = [{id: 's1.2026-12', who: 's1', name: '김가상', m: '2026-12', sent: '2026-12-25', slip}];
  const bill = snapOf('2027-01-08', [p], {month}).insured.find(q => q.month === '2026-12'), all = bill.staff + bill.shop; assert.deepEqual(bill.rows[0], ['np', 43700, 0]); assert.equal(slip.cuts.np, 109250);
  const bank = (id, date, g, name) => ({id, kind: 'bank', dir: 'out', date, g, name, memo: ''}), costs = raws => part.spends({staff: [p], month, ins: raws.length ? [] : [{id: '2026-12', at: '2027-01-08', rows: bill.rows, who: []}]}, raws).filter(v => v.id === 's1.2026-12' || v.id.startsWith('ins.2026-12')).reduce((n, v) => n + v.g, 0), paid = slip.send + all + slip.cuts.a + slip.cuts.b;
  assert.equal(costs([bank('b1', '2026-12-25', slip.send, '김가상'), bank('b2', '2027-01-11', all, '사회보험통합징수')]), paid); assert.equal(costs([]), paid, '통장 없이 냈다고만 적으셔도 같다');
});
test('급여를 벌써 보내신 달도, 지원을 켜고 끄시면 아직 안 내신 고지서의 지원금이 바로 달라진다', async t => {
  // 월급날이 25일이면 고지서를 보시는 때에는 그달 급여를 이미 보내셨다. 12월 고지서의 기한은 1월 10일이 일요일이라 11일이다
  const x = seat(t, '2026-12-28'), v = {...MONTHLY, start: '2026-03-02', from: '2026-12', payday: 25, lag: false}, {id} = await good(x, 'staff', v); await good(x, 'sent', {id: id + '.2026-12', date: '2026-12-25'});
  const of = async () => { const w = await x.wage(), t = w.insured.find(q => q.month === '2026-12'); return [t.staff + t.shop, t.less, t.help, w.slips[0].cut]; }, [all, , , cut] = await of(); assert.deepEqual(await of(), [all, undefined, undefined, cut]);
  // 켜시면 11월 몫(국민연금 87,400원 둘, 고용보험 16,560원과 21,160원)이 이 고지서에서 빠진다. 직원에게 뗀 돈은 보낸 그대로다
  const on = await good(x, 'staff', {...v, id, aided: '2026-10'}); assert.deepEqual(await of(), [all - 212520, 212520, true, cut]); await x.undo(on); assert.deepEqual(await of(), [all, undefined, undefined, cut]);
  await good(x, 'staff', {...v, id, aided: '2026-10'}); await good(x, 'staff', {...v, id, aided: ''}); assert.deepEqual(await of(), [all, undefined, undefined, cut]);
  // 이미 내셨다고 적으신 고지서는 그대로 둔다
  await good(x, 'staff', {...v, id, aided: '2026-10'}); x.to('2027-01-08'); await good(x, 'insured', {month: '2026-12'}); await good(x, 'staff', {...v, id, aided: ''}); assert.deepEqual((await of()).slice(0, 2), [all - 212520, 212520]);
  // 기한이 지난달이었던 고지서도 그대로 둔다. 그때는 지원받으셨을 수 있다
  x.to('2027-02-05'); await good(x, 'staff', {...v, id, aided: '2026-10'}); assert.deepEqual((await of()).slice(0, 2), [all - 212520, 212520]);
});
test('그만두신 분의 마지막 달 지원금은, 함께 일하는 분의 다음 달 고지서에서 빠진다', () => {
  // 고지서의 지원금은 앞달의 몫이다. 230만 원의 한 달 몫은 212,520원
  const aid = {start: '2026-03-02', from: '2026-12', made: '2026-12-01', aid: '2026-10-01', aided: true}, stay = who({id: 's2', name: '박나래', start: '2026-03-02', from: '2026-12', made: '2026-12-01', pay: 3000000}), bill = (today, m, staff, month) => { const x = snapOf(today, staff, {month}).insured.find(v => v.month === m); return [x.staff + x.shop, x.less]; };
  const [jan] = bill('2027-02-05', '2027-01', [stay]), [feb] = bill('2027-03-05', '2027-02', [stay]), q = C.personAt(who({...aid, end: '2027-01-20'}), '2027-01'), full = C.slip({...q, aided: false}, '2027-01'), h = C.helpOf(q, '2027-01', full.steady, full), last = h.np * 2 + h.ei + h.shop;
  assert.deepEqual([bill('2027-02-05', '2027-01', [who({...aid, end: '2026-12-31'}), stay]), bill('2027-02-05', '2027-01', [who({...aid, end: '2026-12-15'}), stay])[1] > 0], [[jan - 212520, 212520], true]); assert.deepEqual(bill('2027-03-05', '2027-02', [who({...aid, end: '2027-01-20'}), stay]), [feb - last, last]);
  // 다음 달을 일하지 않은 달로 넘기셨어도 그렇다
  assert.deepEqual(bill('2027-02-05', '2027-01', [who(aid), stay], [{id: 's1.2027-01', who: 's1', name: '김가상', m: '2027-01', off: '2027-02-01'}]), [jan - 212520, 212520]);
});
test('다음 달에 그 보험료를 낼 분이 없으면 이달 몫은 지원받지 못하니 다 뗀다', async t => {
  const p = who({start: '2026-03-02', from: '2026-12', made: '2026-12-01', aid: '2026-10-01', aided: true, end: '2026-12-31'}), dec = (...more) => { const {lost, cuts, help} = snapOf('2027-01-08', [p, ...more]).pays.find(x => x.who === 's1').slip; return [lost, cuts.np, cuts.ei, !!help]; };
  assert.deepEqual(dec(), [['np', 'ei'], 109250, 20700, false]);
  // 1월 4일에 오신 분은 첫 달에 고용보험만 내고, 1일에 오신 분은 둘 다 낸다
  assert.deepEqual([dec(who({id: 's2', start: '2027-01-04'})), dec(who({id: 's2', start: '2027-01-01'}))], [[['np'], 109250, 4140, true], [undefined, 21850, 4140, true]]);
  // 다 떼고 보내신 뒤에 1월부터 일할 분을 적으시면 지원받는 달이 된다. 더 보낼 급여가 없으니 따로 돌려 드리도록 알린다
  const x = seat(t, '2026-12-08'), v = {...MONTHLY, start: '2026-03-02', from: '2026-12'}, {id} = await good(x, 'staff', v); await good(x, 'staff', {...v, id, aided: '2026-10', end: '2026-12-31'}); x.to('2027-01-08'); await good(x, 'sent', {id: id + '.2026-12', date: '2027-01-08'});
  const owed = async () => (await x.wage()).report.owed; assert.deepEqual(await owed(), []); await good(x, 'staff', {...MONTHLY, name: '박새로', start: '2027-01-01'}); assert.deepEqual(await owed(), [{id, name: '김가상', months: ['2026-12'], list: [{m: '2026-12', np: 87400, ei: 16560}], np: 87400, ei: 16560, back: 103960}]);
  // 돌려 드렸다고 적으시면 내려가고, 되돌리면 다시 선다. 없는 것을 적지는 않는다
  const r = await good(x, 'repaid', {list: [id]}); assert.deepEqual([r.n, r.name, r.back, await owed()], [1, '김가상', 103960, []]); assert.equal((await x.act('repaid', {list: [id]})).ok, false); await x.undo(r); assert.equal((await owed()).length, 1); await good(x, 'repaid', {list: [id]});
  // 1월 고지서에서는 12월 몫이 그대로 빠지고, 12월 급여를 거두고 다시 적으셔도 두 번 돌려 드리지 않는다
  x.to('2027-02-05'); assert.equal((await x.wage()).insured.find(q => q.month === '2027-01').less, 212520); await good(x, 'back', {id: id + '.2026-12'}); const again = (await x.wage()).pays.find(q => q.id === id + '.2026-12').slip; assert.deepEqual([again.cuts.np, again.help, await owed()], [109250, undefined, []]);
});
test('따로 돌려 드린 보험료도 비용이다: 모두 더하면 통장에서 나간 돈에 뗀 세금을 더한 것과 같다', () => {
  // 12월 말일에 그만두신 분의 12월 급여는 지원이 정해지기 전에 다 떼고 보냈고, 1월에 따로 돌려 드렸다. 1월 고지서에서는 그분의 12월 몫이 빠진다
  const p = who({start: '2026-03-02', from: '2026-12', made: '2026-12-01', aid: '2026-12-01', aided: true, end: '2026-12-31'}), q = who({id: 's2', name: '박나래', start: '2026-03-02', from: '2026-12', made: '2026-12-01', pay: 3000000}), row = (r, m, sent, slip) => ({id: `${r.id}.${m}`, who: r.id, name: r.name, m, sent, slip});
  const month = [row(p, '2026-12', '2027-01-08', C.slip({...C.personAt(p, '2026-12'), aided: undefined}, '2026-12')), ...['2026-12', '2027-01'].map(m => row(q, m, m === '2026-12' ? '2027-01-08' : '2027-02-08', C.slip(C.personAt(q, m), m)))], told = [{id: 'back.s1.2026-12.np', at: '2027-01-26', who: 's1', name: '김가상', list: [{m: '2026-12', np: 87400, ei: 16560}], np: 87400, ei: 16560}], things = {staff: [p, q], month, told};
  const bank = (id, date, g, name) => ({id, kind: 'bank', dir: 'out', date, g, name, memo: ''}), sum = l => l.reduce((n, v) => n + v.g, 0), bills = snapOf('2027-02-09', [p, q], {month, told}).insured.map(x => [x.month, x.staff + x.shop]).filter(([m]) => m === '2026-12' || m === '2027-01'); assert.equal(bills.length, 2);
  const raws = [...month.map((r, i) => bank('b' + i, r.sent, r.slip.send, r.name)), ...bills.map(([m, g], i) => bank('i' + i, C.tenth(m), g, '사회보험통합징수')), bank('back', '2027-01-26', 103960, '김가상')], lines = part.spends(things, raws).filter(v => !/^ins\.2026-(?:0|1[01])/.test(v.id)); assert.equal(sum(lines), sum(raws) + month.reduce((n, r) => n + r.slip.cuts.a + r.slip.cuts.b, 0));
  const {say, ...line} = lines.find(v => v.id.startsWith('back.')); assert.deepEqual(line, {id: 'back.s1.2026-12.np', date: '2027-01-26', name: '김가상님께 돌려 드린 보험료', g: 103960, got: 103960, cat: '보험', why: '면세', who: '김가상'}); assert.match(say, /^12월 급여에서 더 떼었던 나라의 보험료 지원금을/);
});
test('보험마다 따로 내신 고지서가 모두 직원 몫이면, 그 줄은 낸 것으로 보되 비용으로 세지 않는다', () => {
  // 위와 같이 국민연금은 109,250원을 뗐는데 고지서는 43,700원이다. 네 보험이 통장에서 저마다 따로 나갔다
  const p = who({start: '2026-03-02', from: '2026-12', payday: 25, lag: 0, aid: '2026-10-01', aided: true}), slip = C.slip({...C.personAt(p, '2026-12'), aided: false}, '2026-12'), month = [{id: 's1.2026-12', who: 's1', name: '김가상', m: '2026-12', sent: '2026-12-25', slip}], NAME = {np: '국민연금', hi: '건강보험', ei: '고용보험', wc: '산재보험'}, bank = (id, date, g, name) => ({id, kind: 'bank', dir: 'out', date, g, name, memo: ''});
  const {rows} = snapOf('2027-01-08', [p], {month}).insured.find(q => q.month === '2026-12'), fees = rows.map(([k, x, y]) => bank('b' + k, '2027-01-11', x + y, NAME[k])), raws = [bank('b0', '2026-12-25', slip.send, '김가상'), ...fees], sum = l => l.reduce((n, v) => n + v.g, 0), lines = part.spends({staff: [p], month}, raws);
  assert.equal(snapOf('2027-01-12', [p], {month, raws}).insured.find(q => q.month === '2026-12').paid?.bank, true); assert.equal(sum(lines), sum(raws) + slip.cuts.a + slip.cuts.b);
  const np = lines.find(v => v.id === 'ins.2026-12.np'); assert.deepEqual([np.g, np.got, np.name], [0, 43700, '12월 국민연금 보험료']); assert.match(np.say, /모두 급여에서 이미 뗀 직원 몫이라 비용으로 세지 않았습니다\.$/);
});
test('넘긴 앞달을 다시 적으시면, 벌써 보내신 급여의 아직 안 내신 고지서에서도 그 달의 지원금이 빠진다', async t => {
  const x = seat(t, '2026-12-28'), v = {...MONTHLY, start: '2026-03-02', from: '2026-11', payday: 25, lag: false}, {id} = await good(x, 'staff', v), less = async () => (await x.wage()).insured.find(q => q.month === '2026-12').less; await good(x, 'staff', {...v, id, aided: '2026-10'});
  await good(x, 'off', {id: id + '.2026-11'}); await good(x, 'sent', {id: id + '.2026-12', date: '2026-12-25'}); assert.equal(await less(), undefined, '일하지 않은 달에는 보험료도 지원금도 없다');
  const back = await good(x, 'back', {id: id + '.2026-11'}); assert.equal(await less(), 212520); await x.undo(back); assert.equal(await less(), undefined);
});
test('지원받지 못하게 됐거나 대상이 아니라고 적으시면 더 여쭙지 않고 다 뗀다', async t => {
  const x = seat(t, '2026-12-15'), {id} = await good(x, 'staff', MONTHLY); await good(x, 'reported', {kind: 'join', list: [id]}); assert.equal((await x.wage()).report.aid.length, 1);
  // 새로 오신 분의 신고와 함께 신청하시면 앞서 신고하신 분도 함께 신청한 것이다. 되돌리면 둘 다 되돌아온다
  const {id: with2} = await good(x, 'staff', {...MONTHLY, name: '박가명'}), both = await good(x, 'reported', {kind: 'join', list: [with2], aid: true}); assert.deepEqual([both.n, both.asked, (await x.wage()).staff.map(p => p.aid), (await x.wage()).report.aid], [1, 2, ['2026-12-15', '2026-12-15'], []]); await x.undo(both); await good(x, 'remove', {id: with2}); assert.deepEqual((await x.wage()).report.aid.map(p => p.id), [id]);
  const no = await good(x, 'aid', {list: [id], on: false}); assert.deepEqual((await x.wage()).report.aid, []); await x.undo(no); await good(x, 'aid', {list: [id], on: true}); assert.equal((await x.act('aid', {list: [id], on: true})).ok, false);
  x.to('2026-12-26'); assert.equal((await x.wage()).report.answer.length, 1); await good(x, 'aided', {id, on: false}); const w = await x.wage(); assert.deepEqual([w.report.answer, w.report.applied], [[], false]); assert.equal(w.staff[0].aided, false);
});
/* ── 달마다의 형편이 바뀔 때 ── */
const book = (today, staff, things = {}, set = {crew: false}) => ({today, things: {staff, month: [], ...things}, set, data: {read: [], raws: [], prefs: {}}, parts: {}}), mark = (p, m, slip, sent) => ({id: `${p.id}.${m}`, who: p.id, name: p.name, m, sent, slip}), LEAVING = {start: '2026-12-01', end: '2026-12-31', aid: '2026-12-01', aided: true};
test('고용보험만 먼저 지원받은 달도, 함께 일할 분의 들어온 날을 바로잡으시면 국민연금의 차액을 돌려 드린다', async t => {
  // 1월 4일에 오신 분은 첫 달에 고용보험만 내니, 12월 말에 그만두신 분의 12월 국민연금은 지원받지 못한다. 1일에 오신 것으로 고치시면 받는다
  // [처음 적은 날, 다 떼고 보내신 뒤에 지원을 켜셨는가, 고친 날, 더 돌려 드릴 국민연금, 1월 고지서에서 빠지는 금액]
  for (const [first, late, fix, np, less] of [['04', false, '01', 87400, 212520], ['04', true, '01', 87400, 212520], ['04', false, '02', 0, 37720], ['05', true, '03', 0, 37720]]) {
    const x = seat(t, '2026-12-08'), v = {...MONTHLY, start: '2026-12-01'}, {id} = await good(x, 'staff', v), old = {...v, id, end: '2026-12-31'}; await good(x, 'staff', {...old, aided: late ? '' : '2026-12'});
    x.to('2027-01-08'); const next = {...MONTHLY, name: '박새로', pay: 3000000, start: '2027-01-' + first}, {id: two} = await good(x, 'staff', next), {cuts} = (await x.wage()).pays.find(p => p.who === id).slip; assert.deepEqual([cuts.np, cuts.ei], [109250, late ? 20700 : 4140]); await good(x, 'sent', {id: id + '.2026-12', date: '2027-01-08'});
    if (late) { await good(x, 'staff', {...old, aided: '2026-12'}); assert.equal((await good(x, 'repaid', {list: [id]})).back, 16560); }
    await good(x, 'staff', {...next, id: two, start: '2027-01-' + fix}); const w = await x.wage(), owed = w.report.owed.find(r => r.id === id); assert.deepEqual([owed?.np || 0, owed?.ei || 0, w.insured.find(r => r.month === '2027-01').less], [np, 0, less], `${first} ${late} ${fix}`);
    // 보험마다 따로 돌려 드린 기록은 저마다 남는다
    if (late && np) { await good(x, 'repaid', {list: [id]}); assert.deepEqual((await x.wage()).report.owed, []); }
  }
});
test('이미 내셨거나 기한의 달이 지난 고지서는, 그만두신 분의 지원을 끄셔도 그대로다', async t => {
  for (const [day, paid, less] of [['2027-02-09', true, 212520], ['2027-03-08', false, 212520], ['2027-02-09', false, 0]]) {
    const x = seat(t, '2026-12-08'), v = {...MONTHLY, start: '2026-12-01'}, {id} = await good(x, 'staff', v), old = {...v, id, end: '2026-12-31'}; await good(x, 'staff', {...old, aided: '2026-12'});
    x.to('2027-01-05'); const {id: two} = await good(x, 'staff', {...MONTHLY, name: '박새로', start: '2027-01-01', pay: 3000000}); await good(x, 'sent', {id: id + '.2026-12', date: '2027-01-05'}); x.to('2027-02-09'); await good(x, 'sent', {id: two + '.2027-01', date: '2027-02-09'}); if (paid) await good(x, 'insured', {month: '2027-01'});
    const bill = async () => { const r = (await x.wage()).insured.find(q => q.month === '2027-01'); return [r.less || 0, r.staff + r.shop]; }; assert.deepEqual(await bill(), [212520, 429160]); x.to(day); const off = await good(x, 'staff', {...old, aided: ''}); assert.deepEqual(await bill(), [less, 641680 - less], `${day} ${paid}`); await x.undo(off); assert.deepEqual(await bill(), [212520, 429160]);
  }
});
test('보험료를 내신 뒤에 그달 급여를 늦게 적거나 다시 적으시고, 지원까지 고치셔도 내신 고지서는 그대로다', async t => {
  // [내시기 전에 급여를 보내셨는가, 내신 뒤에 고치신 지원의 첫 달. 빈 글이면 끄신 것이다]. 12월 보험료 474,580원에서 11월 지원금 212,520원이 빠진 고지서다
  for (const [first, aided] of [[false, ''], [false, '2026-12'], [true, ''], [true, '2026-12'], [true, '2026-11']]) {
    const x = seat(t, '2026-11-02'), v = {...MONTHLY, start: '2026-11-01'}, {id} = await good(x, 'staff', v), dec = id + '.2026-12', bill = async () => { const r = (await x.wage()).insured.find(q => q.month === '2026-12'); return [r.less, r.staff + r.shop, !!r.paid]; }; await good(x, 'staff', {...v, id, aided: '2026-11'});
    x.to('2026-12-10'); await good(x, 'sent', {id: id + '.2026-11', date: '2026-12-10'}); x.to('2027-01-08'); if (first) await good(x, 'sent', {id: dec, date: '2027-01-08'}); await good(x, 'insured', {month: '2026-12'}); assert.deepEqual(await bill(), [212520, 262060, true]);
    await good(x, 'staff', {...v, id, aided}); if (first) await good(x, 'back', {id: dec}); x.to('2027-01-25'); await good(x, 'sent', {id: dec, date: '2027-01-08'}); assert.deepEqual(await bill(), [212520, 262060, true], `${first} ${aided}`);
  }
});
test('돌려 드린 뒤에 그달 급여를 바로잡으시면, 이미 돌려 드린 금액을 빼고 남은 만큼만 덜 뗀다', async t => {
  // 고용보험의 지원금은 그달 보험료의 80%다. [처음 적으신 12월 급여, 바로잡으신 급여, 그때 뗄 고용보험]. 120만 원이면 8,640원, 230만 원이면 16,560원이 한 달 지원금이다
  for (const [was, now, ei] of [['120만', '230만', 20700 - (16560 - 8640)], ['230만', '230만', 20700], ['230만', '120만', 10800]]) {
    const x = seat(t, '2026-12-01'), v = {...MONTHLY, start: '2026-12-01'}, {id} = await good(x, 'staff', v), dec = id + '.2026-12', jan = id + '.2027-01', send = async (key, amt, date) => { if (amt) await good(x, 'draft', {id: key, k: 'amt', v: amt}); const {slip} = (await x.wage()).pays.find(q => q.id === key); await good(x, 'sent', {id: key, date}); return slip; };
    x.to('2027-01-08'); await send(dec, was, '2027-01-08'); await good(x, 'staff', {...v, id, aided: '2026-12'}); x.to('2027-02-05'); const {back} = await send(jan, '', '2027-02-05'); assert.deepEqual([back.np, back.ei], [87400, was === '120만' ? 8640 : 16560]);
    await good(x, 'back', {id: dec}); const {cuts, own} = await send(dec, now, '2027-01-08'); assert.deepEqual([cuts.np, cuts.ei], [109250, ei], `${was} ${now}`); if (now === '230만') assert.equal(own, C.slip(C.personAt(who({start: '2026-12-01', aid: '2026-12-01', aided: true}), '2026-12'), '2026-12').own, '사장님 몫의 지원금은 돌려 드린 것과 상관없이 그대로 온다'); x.to('2027-03-08'); assert.equal((await x.wage()).pays.find(q => q.who === id).slip.back, undefined);
  }
});
test('마지막 달에 드릴 급여가 없으면, 넘기시기 전에도 그달에 낼 보험료가 없는 것으로 본다', () => {
  // 1월 1일은 금요일이고 월화수에 일하신다. 1월 2일에 그만두셨으니 1월에는 일하신 날이 없다. 12월 몫을 뺄 1월 고지서가 없어 돌려 드릴 것도 없다
  const p = who({start: '2026-11-02', from: '2026-12', end: '2027-01-02', kind: 'hour', pay: 15000, days: '123', mins: 360, long: true}), aided = {...p, aid: '2026-12-01', aided: true}, dec = mark(p, '2026-12', weigh(book('2027-01-02', [p])).slipOf(p, '2026-12', {}), '2027-01-02'); assert.ok(dec.slip.cuts.np > 0);
  for (const more of [[], [{id: 's1.2027-01', who: 's1', name: '김가상', m: '2027-01', off: '2027-01-08'}]]) { const w = weigh(book('2027-01-08', [aided], {month: [dec, ...more]})); assert.equal(w.slipOf(aided, '2027-01', {}).g, 0); assert.deepEqual(w.report.owed, []); }
  // 하루라도 일하셨으면 그 보험료가 나오니 돌려 드린다
  const day = {...aided, end: '2027-01-04'}; assert.ok(one(weigh(book('2027-01-08', [day], {month: [dec, mark(day, '2027-01', weigh(book('2027-01-08', [day], {month: [dec]})).slipOf(day, '2027-01', {}), '2027-01-08')].map(r => (r.m === '2027-01' ? {...r, slip: {...r.slip, back: undefined}} : r))})).report.owed).np > 0);
});
test('다음 달에 그 보험료가 실제로 나오는지는, 하루 일당으로 오신 분과 아직 일하지 않은 분까지 금액으로 본다', () => {
  const p = who(LEAVING), dec = w => w.slipOf(p, '2026-12', {}).cuts;
  // 하루 일당으로 여드레 넘게 일하신 달에는 국민연금이 있다. 이레면 없다
  for (const [n, mins, pay, np] of [[7, 480, 150000, 109250], [8, 480, 150000, 21850], [7, 540, 150000, 21850], [20, 480, 120000, 21850]]) {
    const q = {id: 's9', kind: 'day', name: '이일당', made: '2027-01-01', mins: 480, age: ''}, r = {id: 'd1', who: 's9', name: '이일당', first: '2027-01-01', last: '2027-01-31', long: true, n, mins, pay}, {slip} = C.dayRun(q, [r], '2027-01-31').get('d1');
    assert.equal(slip.cuts.np > 0, np === 21850, `${n}일`); assert.equal(dec(weigh(book('2027-01-31', [p, q], {day: [{...r, slip, sent: r.last}]}))).np, np, `${n}일`);
  }
  // 1월 말에 들어오셨지만 첫 근무일이 2월이면 1월 고용보험료가 없다
  for (const [d, days, ei] of [['25', '1', 4140], ['26', '1', 20700], ['30', '12345', 20700], ['29', '12345', 4140]]) assert.equal(dec(weigh(book('2027-01-31', [p, who({id: 's2', start: '2027-01-' + d, kind: 'hour', pay: 12000, days, mins: 240, long: true})]))).ei, ei, `1월 ${d}일`);
});
test('한 해 치 보수총액: 신고하신 뒤에 그만두셔도 지난해 보수는 한 번만 실리고, 퇴사를 신고할 보험이 없던 분도 빠지지 않는다', () => {
  for (const [filed, last] of [['01', '02'], ['08', '12'], ['10', '15'], ['12', '09']]) {
    const at = '2027-03-' + filed, p = who({start: '2026-12-01', end: '2027-03-' + last}), month = [mark(p, '2026-12', C.slip(C.personAt(p, '2026-12'), '2026-12'), '2027-01-08')], {total} = report(at, [p], {month}), quit = one(report('2027-03-17', [p], {month, told: [{id: 'total.2026', at}]}).quit);
    assert.deepEqual([...total.list, ...quit.years].filter(y => y.year === '2026').map(y => y.pay), [2300000], `${filed}일 신고, ${last}일 퇴사`);
  }
  for (const [start, end] of [['2026-11-01', '2026-12-10'], ['2026-12-01', '2027-01-05'], ['2026-12-21', '2027-02-12']]) {
    const p = who({start, end, kind: 'hour', pay: 12000, long: false, days: '6', mins: 360}), slip = C.slip(C.personAt(p, '2026-12'), '2026-12', {}, {crew: false}), r = report('2027-03-05', [p], {month: [mark(p, '2026-12', slip, '2027-01-08')]});
    assert.ok(slip.taxed > 0); assert.deepEqual([r.quit, r.brief, r.total.list.filter(y => y.other && y.pay >= slip.taxed).length], [[], [], 1], start);
  }
});
test('보수총액 신고에 이름을 적어 내신 분은, 뒤에 그만두셔도 퇴사 신고서에 그해를 다시 적지 않는다', () => {
  const p = who({start: '2026-12-01', end: '2026-12-31'}), month = [mark(p, '2026-12', C.slip(C.personAt(p, '2026-12'), '2026-12'), '2027-01-08')], quit = told => one(report('2027-03-10', [p], {month, told}).quit);
  assert.deepEqual(quit([]).years.map(y => [y.year, y.pay]), [['2026', 2300000]]); assert.deepEqual(quit([{id: 'total.2026', at: '2027-03-05', who: ['s1']}]).years, []); assert.deepEqual(quit([{id: 'total.2026', at: '2027-03-05', who: ['s2']}]).years.map(y => y.year), ['2026']);
  // 국민연금만 신고하시면 보수총액을 적을 칸이 없다
  const {list, years} = one(report('2027-01-21', [who({start: '2026-08-03', end: '2027-01-20', hi: false, ei: false})]).quit); assert.deepEqual([list.map(v => v.k), years], [['np'], []]);
});
test('급여에 더해 돌려 드린 돈과 고지서보다 많이 뗀 돈까지, 비용의 합은 나간 돈과 같다', () => {
  const sum = (l, f) => l.reduce((n, v) => n + f(v), 0), gap = (staff, month) => { const raws = weigh(book('2027-02-10', staff, {month})).insured.filter(x => x.month <= '2027-01').map(x => ({id: x.month, kind: 'bank', dir: 'out', date: C.tenth(x.month), g: x.staff + x.shop, name: '사회보험통합징수', memo: ''})); return sum(part.spends({staff, month}, raws), v => v.g) - sum(raws, v => v.g) - sum(month, ({slip: x}) => x.send + x.cuts.a + x.cuts.b); };
  for (const pay of [1200000, 1600000, 1800000, 2300000]) {
    // 시간이 줄어 1월의 국민연금 고지액이 0원이어도, 12월 몫으로 돌려 드린 돈은 비용이다
    const terms = [{on: '2026-12', kind: 'month', pay: 2300000, meal: 0, days: '12345', mins: 480, base: 0, family: 1, kids: 0, age: ''}], p = who({start: '2026-12-01', aid: '2026-12-20', aided: true, terms: [...terms, {...terms[0], on: '2027-01', pay, mins: 240}]}), dec = mark(p, '2026-12', C.slip({...C.personAt(p, '2026-12'), aided: undefined}, '2026-12'), '2027-01-05'), jan = weigh(book('2027-02-08', [p], {month: [dec]})).slipOf(p, '2027-01', {});
    assert.deepEqual([jan.back.np, jan.back.ei], [87400, 16560]); assert.equal(gap([p], [dec, mark(p, '2027-01', jan, '2027-02-08')]), 0, `월급 ${pay}`);
    // 그만두신 분의 지원금을 빼고 나니 가게 전체의 고지서가 남은 분께 뗀 돈보다 적다
    const a = who(LEAVING), b = who({id: 's2', name: '박새로', start: '2027-01-01', pay, mins: 240}), w = weigh(book('2027-02-08', [a, b])); assert.equal(gap([a, b], [mark(a, '2026-12', w.slipOf(a, '2026-12', {}), '2027-01-08'), mark(b, '2027-01', w.slipOf(b, '2027-01', {}), '2027-02-08')]), 0, `남은 분의 월급 ${pay}`);
  }
});
test('직원 몫뿐인 보험료를 두 번에 나눠 내셔도 장부의 비용은 급여뿐이다', () => {
  const {open} = require('../src/solio-tax-domain.cjs'), {booksOf} = require('../src/solio-income-books.cjs'), p = who({start: '2026-07-01', from: '2026-11', aid: '2026-10-01', aided: true}), slip = C.slip({...C.personAt(p, '2026-11'), aided: false}, '2026-11'), things = {staff: [p], month: [mark(p, '2026-11', slip, '2026-12-05')]};
  assert.deepEqual(weigh(book('2026-12-10', [p], things)).insured.find(x => x.month === '2026-11').rows.find(x => x[0] === 'ei'), ['ei', 9430, 0]);
  for (const pair of [[9430], [7000, 2430], [4720, 4710], [4420, 5010]]) {
    const raws = pair.map((g, i) => ({id: 'b' + i, kind: 'bank', date: '2026-12-' + ['09', '10'][i], dir: 'out', g, name: '고용보험', memo: ''})), kinds = 'simple', ledger = open({spends: part.spends(things, raws).map(x => ({...x, part: 'wage'})), raws, kinds});
    assert.equal(booksOf({kinds, book: ledger, entries: ledger.entries, today: '2026-12-31', shop: {}, data: {read: raws, files: []}}, '2026').now.cost, slip.g, pair.join());
  }
});
test('보험료를 어떻게 나눠 내셔도 다 내셨으면 비용은 원 단위까지 같고, 아직 급여를 안 보내신 분의 몫도 그대로 남는다', () => {
  const NAME = {np: '국민연금', hi: '건강보험', ei: '고용보험', wc: '산재보험'}, sum = (l, f) => l.reduce((n, v) => n + f(v), 0), bank = (i, date, g, name) => ({id: 'b' + i, kind: 'bank', dir: 'out', date, g, name, memo: ''}), costOf = (staff, month, raws) => sum(part.spends({staff, month}, raws, {crew: false}), v => v.g), out = ({slip: s}) => s.send + s.cuts.a + s.cuts.b;
  // 한 분, 지원받는 첫 달까지 다 떼고 보낸 12월. 고지서를 둘로 나눠 내시거나 국민연금 일부를 먼저 내신다
  const p = who({start: '2026-11-01', aid: '2026-11-01', aided: true}), full = m => mark(p, m, C.slip({...C.personAt(p, m), aided: undefined}, m), m === '2026-11' ? '2026-12-08' : '2027-01-08'), month = [full('2026-11'), full('2026-12')], [nov, dec] = weigh(book('2027-01-10', [p], {month})).insured, all = dec.staff + dec.shop, first = bank(0, '2026-12-10', nov.staff + nov.shop, '사회보험통합징수'), want = first.g + all + sum(month, out);
  assert.equal(dec.pension, 43700); for (const n of [0, 500, 1000, 2500, 5000, 10000, 43700, 43000, 40000, 38700]) for (const name of ['사회보험통합징수', '국민연금']) if (n || name !== '국민연금') assert.equal(costOf([p], month, [first, ...(n ? [bank(1, '2027-01-09', n, name)] : []), bank(2, '2027-01-11', all - n, '사회보험통합징수')]), want, `${name} ${n}원 먼저`);
  // 두 분 가운데 한 분은 1월 급여를 아직 안 보내셨다. 보내신 분께 떼신 국민연금이 고지서보다 많아도, 안 보내신 분의 보험료는 모두 비용이다
  for (const pay of [1200000, 1800000, 2300000]) {
    const a = who({start: '2026-12-01', aid: '2026-12-01', aided: true, terms: [{on: '2026-12', kind: 'month', pay: 2300000, meal: 0, days: '12345', mins: 480, base: 0, family: 0, kids: 0, age: ''}, {on: '2027-01', pay, mins: 240}]}), b = who({id: 's2', name: '박새로', start: '2027-01-01', pay: 2300000, mins: 240}), sent = []; for (const [m, day] of [['2026-12', '2027-01-08'], ['2027-01', '2027-02-05']]) sent.push(mark(a, m, weigh(book('2027-02-10', [a, b], {month: [...sent]})).slipOf(a, m, {}), day));
    const raws = weigh(book('2027-02-10', [a, b], {month: sent})).insured.filter(v => v.month <= '2027-01').flatMap(v => v.rows.filter(([, x, y]) => x + y).map(([k, x, y]) => ({...bank(k + v.month, C.tenth(v.month), x + y, NAME[k])}))); assert.equal(costOf([a, b], sent, raws), sum(raws, v => v.g) + sum(sent, out), `월급 ${pay}`);
    // 사장님 본인의 국민연금 10만 원이 함께 나갔으면 그것만 비용이 아니다. 안 보내신 분의 몫을 지원금을 빼지 않고 크게 세면 본인 것까지 비용이 된다
    assert.equal(costOf([a, b], sent, raws.map(v => (v.id === 'bnp2027-01' ? {...v, g: v.g + 100000} : v))), sum(raws, v => v.g) + sum(sent, out), `월급 ${pay}, 본인의 것까지`);
  }
});
test('석 달이 차는 달에 일하는 시간이 늘면, 고용보험은 그달 1일부터 든다', () => {
  for (const start of ['2026-09-04', '2026-10-05', '2026-10-30']) {
    const m = C.quarter(start).slice(0, 7), base = {kind: 'hour', pay: 12000, meal: 0, base: 0, family: 1, kids: 0, age: ''}, p = who({start, long: false, terms: [{...base, on: start.slice(0, 7), days: '6', mins: 360}, {...base, on: m, days: '12345', mins: 360}]});
    for (const d of [m + '-01', C.quarter(start)]) assert.equal(report(d, [p]).join.flatMap(q => q.list).find(v => v.k === 'ei')?.on, m + '-01', d);
  }
});
test('주휴수당이나 유급휴일 수당만 있는 달의 근로내용에는 일한 날을 만들지 않는다', () => {
  for (const [start, end, crew, days] of [['2026-10-26', '2026-11-01', false, 0], ['2026-10-26', '2026-11-02', false, 1], ['2026-12-16', '2027-01-01', true, 0], ['2026-12-28', '2027-01-05', true, 2]]) {
    const m = end.slice(0, 7), p = who({start, end, kind: 'hour', pay: 12000, mins: 240}), w = weigh(book(m + '-11', [p], {}, {crew})), slip = w.slipOf(p, m, {}), row = one(w.report.brief).list.find(v => v.m === m); assert.ok(slip.g > 0 && row.pay > 0); assert.deepEqual([slip.work, row.days], [240 * days, days], end);
  }
});
test('근로내용을 신고하신 뒤에 들어온 날을 앞당기시면, 새로 생긴 달만 다시 여쭙는다', async t => {
  const x = seat(t, '2027-01-02'), v = {...MONTHLY, kind: 'hour', pay: 12000, mins: '4시간', start: '2027-01-01'}, {id} = await good(x, 'staff', v), brief = async () => (await x.wage()).report.brief.flatMap(q => q.list.map(y => [y.m, y.due])); x.to('2027-01-11'); await good(x, 'staff', {...v, id, end: '2027-01-10'});
  assert.deepEqual(await brief(), [['2027-01', '2027-02-15']]); await good(x, 'reported', {kind: 'brief', list: [id]}); assert.deepEqual(await brief(), []); await good(x, 'staff', {...v, id, end: '2027-01-10', start: '2026-12-21', from: '2026-12'}); assert.deepEqual(await brief(), [['2026-12', '2027-01-15']]);
  // 신고하신 달의 기간이 달라졌으면 그달도 다시 여쭙는다
  await good(x, 'reported', {kind: 'brief', list: [id]}); assert.deepEqual(await brief(), []); await good(x, 'staff', {...v, id, end: '2027-01-08', start: '2026-12-21', from: '2026-12'}); assert.deepEqual(await brief(), [['2027-01', '2027-02-15']]);
});
test('드릴 급여가 0원인 달에는 돌려 드릴 돈을 더하지 않고, 그다음 급여에 더한다', async t => {
  // 11월 급여는 지원이 정해지기 전에 다 떼고 보냈다. 12월은 통째로 쉬셨다
  const x = seat(t, '2026-11-02'), {id} = await good(x, 'staff', {name: '김가상', kind: 'hour', pay: 11000, days: '토일', mins: '6시간', payday: 10, lag: true, start: '2026-11-01', age: ''}), {id: two} = await good(x, 'staff', {...MONTHLY, name: '박나래', start: '2026-11-01', pay: 3000000}), slipOf = async (who, m) => (await x.wage()).pays.find(p => p.id === `${who}.${m}`)?.slip; await good(x, 'long', {id, on: true}); await good(x, 'reported', {kind: 'join', list: [id], aid: true});
  x.to('2026-12-10'); const ei = (await slipOf(id, '2026-11')).cuts.ei; await good(x, 'sent', {id: id + '.2026-11', date: '2026-12-10'}); x.to('2027-01-08'); const yes = await good(x, 'aided', {id, on: true}), {back} = yes; assert.ok(back > 0 && back < ei); assert.deepEqual([(await slipOf(id, '2026-12')).back.ei, yes.month], [back, '2026-12']);
  // 일한 시간을 0으로 적으시면 이 달에는 보낼 돈이 없다. 넘기시면 1월 급여에 한 번만 더한다
  await good(x, 'draft', {id: id + '.2026-12', k: 'work', v: '0시간'}); const none = await slipOf(id, '2026-12'); assert.deepEqual([none.g, none.back, none.send], [0, undefined, 0]);
  // 0원 달이 아직 열려 있을 때 지원을 켜셔도, 어느 급여에 더하는지 바로 말한다. 적으시기만 하고 저장하지 않으신 0시간도 본다
  const on = async () => { const r = await good(x, 'aided', {id, on: true}); return [r.back, r.month, r]; }; await x.undo(yes); const [n, m, again] = await on(); assert.deepEqual([n, m], [back, '2027-01']); await x.undo(again); await good(x, 'keep', {id: id + '.2026-12'}); assert.deepEqual([(await on()).slice(0, 2), (await slipOf(id, '2026-12')).back], [[back, '2027-01'], undefined]); await good(x, 'off', {id: id + '.2026-12'}); x.to('2027-02-08'); assert.equal((await slipOf(id, '2027-01')).back.ei, back); await good(x, 'sent', {id: id + '.2027-01', date: '2027-02-08'}); x.to('2027-03-08'); assert.equal((await slipOf(id, '2027-02')).back, undefined); assert.ok(two);
});
test('받고 계신 지원은 직원 정보에서 받기 시작한 달을 고르고, 이번 고지서부터 지원금이 빠진다', async t => {
  const x = seat(t, '2026-12-08'), v = {...MONTHLY, start: '2026-03-02', from: '2026-11'}, {id} = await good(x, 'staff', v), of = async () => (await x.wage()).insured.find(q => q.month === '2026-11'); assert.equal((await of()).less, undefined);
  const on = await good(x, 'staff', {...v, id, aided: '2026-10'}); assert.equal(on.back, undefined); let w = await x.wage(); assert.deepEqual([w.staff[0].aided, w.staff[0].aid], [true, '2026-10-01']); assert.deepEqual([(await of()).less, one(w.pays).slip.cuts.np, one(w.pays).slip.back], [212520, 21850, undefined]);
  // 켠 것을 바로 되돌리면 앞의 셈으로 돌아온다
  await x.undo(on); assert.deepEqual([(await of()).less, (await x.wage()).staff[0].aided], [undefined, undefined]); await good(x, 'staff', {...v, id, aided: '2026-10'});
  // 그대로 두고 다른 칸만 고치셔도 신청한 날은 그대로고, 끄시면 다 뗀다
  await good(x, 'staff', {...v, id, aided: '2026-10', payday: 15}); assert.equal((await x.wage()).staff[0].aid, '2026-10-01'); await good(x, 'staff', {...v, id, aided: ''}); w = await x.wage(); assert.equal(one(w.pays).slip.cuts.np, 109250); assert.equal((await x.act('staff', {...v, id, aided: '10월'})).ok, false);
  // 받고 계신 것을 다 떼고 보내신 뒤에 적으시면, 고르신 달부터 더 떼신 금액을 다음 급여에 더한다. 그 뒤의 달을 고르시면 더하지 않는다
  await good(x, 'sent', {id: id + '.2026-11', date: '2026-12-08'}); x.to('2027-01-08'); const late = await good(x, 'staff', {...v, id, aided: '2026-11'}); assert.deepEqual([late.back, late.month], [103960, '2026-12']); w = await x.wage(); assert.deepEqual([one(w.pays).id, one(w.pays).slip.back], [id + '.2026-12', {np: 87400, ei: 16560, list: [{m: '2026-11', np: 87400, ei: 16560}]}]); await good(x, 'staff', {...v, id, aided: '2026-12'}); w = await x.wage(); assert.deepEqual([one(w.pays).slip.back, one(w.pays).slip.cuts.np], [undefined, 21850]);
  // 고지서에 지원금이 없어 끄시면, 그 고지서부터 지원금을 빼지 않는다
  await good(x, 'sent', {id: id + '.2026-12', date: '2027-01-08'}); const less = async () => (await x.wage()).insured.find(q => q.month === '2027-01').less; x.to('2027-02-05'); assert.equal(await less(), 212520); await good(x, 'staff', {...v, id, aided: ''}); assert.deepEqual([await less(), (await x.wage()).staff[0].helped], [undefined, undefined]);
  // 답을 기다리시는 분의 다른 칸을 고치셔도 기다리는 것은 그대로다
  x.to('2026-12-15'); const {id: two} = await good(x, 'staff', {...MONTHLY, name: '이가명'}); await good(x, 'reported', {kind: 'join', list: [two], aid: true}); await good(x, 'staff', {...MONTHLY, name: '이가명', id: two, aided: '', payday: 25}); const p = (await x.wage()).staff.find(q => q.id === two); assert.deepEqual([p.aid, p.aided], ['2026-12-15', undefined]);
});
