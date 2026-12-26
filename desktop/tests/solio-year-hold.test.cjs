'use strict';
// 솔리오 장부의 뗀 세금(src/solio-year-hold.cjs): 직원과 프리랜서의 몫을 신고서 한 장으로 모으고, 냈다고 적으신 뒤에 달라진 것을 찾는다. 사람과 금액은 모두 지어낸 것이고, 기대값은 서식의 작성방법대로 손으로 셌다
const test = require('node:test');
const assert = require('node:assert/strict');
const {allOf, cutBy, standOf, sheetOf, faceOf} = require('../src/solio-year-hold.cjs');

/* 신고서의 칸 하나에 들 급여. 간이세액은 A01, 일용근로는 A03이다 */
const row = (code, work, n, pay, a = 0, b = a / 10, more = {}) => ({code, work, n, pay, a, b, ...more}), add = (l, k) => l.reduce((n, r) => n + r[k], 0);
/* 그달에 직원에게 보낸 것. heads: 받은 사람 수(같은 분이 두 줄에 있을 수 있다) */
const crew = (month, rows, heads = add(rows, 'n'), more = {}) => ({who: 'crew', month, n: heads, pay: add(rows, 'pay'), a: add(rows, 'a'), b: add(rows, 'b'), rows, ...more}), free = (month, names, a, b = a / 10, more = {}) => ({who: 'free', month, n: names.length, pay: names.length * 1000000, a, b, names, ...more});
/* 12월에 직원 두 분과 강사 한 분에게 보내셨다. 소득세 80,000원과 지방소득세 8,000원이다 */
const two = () => [crew('2026-12', [row('A01', '2026-12', 2, 4500000, 50000)]), free('2026-12', ['만든강사'], 30000)], both = {crew: [50000, 5000], free: [30000, 3000]}, on = (date, by, past) => ({date, by, ...(past ? {past} : {})}), look = v => v && [v.state, v.was, v.owe, v.turned];

test('아직 안 내신 달은 몫마다 낼 것이 서고, 지금 금액 그대로 적으셨으면 낸 것이다', () => {
  const now = standOf(two()); assert.deepEqual(look(now), ['new', 0, [{who: 'crew', month: '2026-12', a: 50000, b: 5000}, {who: 'free', month: '2026-12', a: 30000, b: 3000}], []]); assert.deepEqual([now.by, allOf(now.by)], [both, 88000]);
  const done = standOf(two(), on('2027-01-05', both)); assert.deepEqual(look(done), ['done', 88000, [], []]); assert.deepEqual([done.date, done.paid], ['2027-01-05', [{date: '2027-01-05', who: 'crew', month: '2026-12', a: 50000, b: 5000}, {date: '2027-01-05', who: 'free', month: '2026-12', a: 30000, b: 3000}]]);
  // 뗀 세금이 없는 달도 신고는 한다. 적으셔야 끝난다
  const none = [crew('2026-12', [row('A01', '2026-12', 1, 900000)])]; assert.deepEqual([standOf(none), standOf(none, on('2027-01-05', {crew: [0, 0]}))].map(look), [['new', 0, [], []], ['done', 0, [], []]]);
});

test('예전에 급여나 장부의 줄에서 적으신 것은 그 몫만 낸 것이다', () => {
  const said = (p, a, b, at = '2027-01-05') => ({...p, said: {a, b, at}}), [c, f] = two(), part = standOf([said(c, 50000, 5000), f]);
  assert.deepEqual(look(part), ['new', 55000, [{who: 'free', month: '2026-12', a: 30000, b: 3000}], []]); assert.deepEqual(part.paid, [{date: '2027-01-05', who: 'crew', month: '2026-12', a: 50000, b: 5000}]);
  assert.deepEqual(look(standOf([said(c, 50000, 5000), said(f, 30000, 3000)])), ['done', 88000, [], []]);
  // 한쪽을 적으셨고 다른 쪽에 뗀 세금이 없으면, 같은 신고서라 끝난 것이다
  assert.equal(standOf([said(c, 50000, 5000), free('2026-12', ['만든강사'], 0)]).state, 'done');
  // 나머지를 내시고 여기에 적으시면, 그때 낸 돈은 늘어난 만큼이다
  const rest = standOf([said(c, 50000, 5000), f], on('2027-01-10', both)); assert.deepEqual([rest.state, rest.paid], ['done', [{date: '2027-01-05', who: 'crew', month: '2026-12', a: 50000, b: 5000}, {date: '2027-01-10', who: 'free', a: 30000, b: 3000}]]);
});

test('적으신 뒤에 달라지면 더 낼 것만 세우고, 줄었으면 두 몫을 더해서 본다', () => {
  const paid = by => on('2027-01-05', by), [c, f] = two(), small = crew('2026-12', [row('A01', '2026-12', 2, 4000000, 40000)]), big = free('2026-12', ['만든강사', '만든기사'], 60000);
  // 강사료가 늘었다. 소득세 30,000원과 지방소득세 3,000원을 더 낸다
  assert.deepEqual(look(standOf([c, big], paid(both))), ['fix', 88000, [{who: 'free', a: 30000, b: 3000}], ['free']]);
  // 직원의 세금이 11,000원 줄었다. 더 낼 것은 없어도 신고는 고쳐야 한다
  assert.deepEqual(look(standOf([small, f], paid(both))), ['fix', 88000, [], ['crew']]);
  // 하나는 11,000원 줄고 하나는 33,000원 늘었다. 신고서 한 장이라 22,000원만 더 낸다
  assert.deepEqual(look(standOf([small, big], paid(both))), ['fix', 88000, [{who: '', a: 20000, b: 2000}], ['crew', 'free']]);
  // 고쳐 신고하고 적으셨으면 끝난 것이고, 때마다 낸 돈을 따로 안다
  const fixed = standOf([c, big], on('2027-01-19', {crew: [50000, 5000], free: [60000, 6000]}, [{date: '2027-01-05', by: both}])); assert.deepEqual([fixed.state, fixed.date, fixed.paid], ['done', '2027-01-19', [{date: '2027-01-05', who: 'crew', a: 50000, b: 5000}, {date: '2027-01-05', who: 'free', a: 30000, b: 3000}, {date: '2027-01-19', who: 'free', a: 30000, b: 3000}]]);
  // 준 돈만 달라지고 세금이 그대로면 다시 세우지 않는다
  assert.equal(standOf([{...c, pay: 4600000, rows: [{...c.rows[0], pay: 4600000}]}, f], paid(both)).state, 'done');
});

test('모두 거두신 달은 고치셨다고 적으실 때까지 빈 달로 선다', () => {
  const mark = on('2027-01-05', both); assert.deepEqual(look(standOf([], mark)), ['gone', 88000, [], ['crew', 'free']]); assert.equal(standOf([], on('2027-01-19', {}, [mark])), null);
  // 예전 줄에 적으신 것만 남았을 때도 같다
  const said = {who: 'crew', month: '2026-12', n: 0, pay: 0, a: 0, b: 0, rows: [], said: {a: 50000, b: 5000, at: '2027-01-05'}}; assert.deepEqual(look(standOf([said])), ['gone', 55000, [], ['crew']]); assert.equal(standOf([said], on('2027-01-19', {}, [on('2027-01-05', {crew: [50000, 5000]})])), null);
  // 거두신 뒤에 다시 보내셨으면 그 돈은 아직 안 낸 것이다
  assert.deepEqual(look(standOf([two()[1]], on('2027-01-19', {}, [mark]))), ['fix', 0, [{who: 'free', a: 30000, b: 3000}], ['free']]);
});

test('통장에서 나간 만큼만 적으신 달은 나머지가 낼 돈으로 남는다', () => {
  // 직원의 55,000원과 강사의 33,000원 가운데 66,000원만 나갔다. 못 미친 22,000원을 뒤의 몫에서부터 덜어 적는다. 뒤의 몫보다 많이 모자라면 앞의 몫에서도 던다
  const l = two(), {owe} = standOf(l), some = cutBy(both, owe, [20000, 2000]); assert.deepEqual([some, cutBy(both, owe, [40000, 4000]), both.free], [{crew: [50000, 5000], free: [10000, 1000]}, {crew: [40000, 4000], free: [0, 0]}, [30000, 3000]]);
  const told = (by, more = {}) => ({date: '2027-01-08', at: '2027-01-12', by, ids: ['t1', 't2'], rest: true, ...more}), v = standOf(l, told(some)); assert.deepEqual([look(v), v.rest, v.saw, v.since, v.paid.every(p => p.seen.a && p.seen.b)], [['fix', 66000, [{who: 'free', a: 20000, b: 2000}], ['free']], true, ['t1', 't2'], '', true], '답하신 줄로 낸 몫은 통장에서 더 찾지 않는다');
  // 소득세가 다 찼으면 고쳐 신고하실 것은 없고 위택스에서 지방소득세만 내신다
  const town = standOf(l, told({crew: [50000, 0], free: [30000, 0]})); assert.deepEqual([look(town).slice(0, 3), town.had, town.rest], [['new', 80000, [{who: 'crew', a: 0, b: 5000}, {who: 'free', a: 0, b: 3000}]], [80000, 0], false]);
  // 나머지를 내시고 적으시면 끝난다. 다 내셨다고 적으신 날(at)까지 나간 돈은 거기에 들어 있다
  const end = standOf(l, {date: '2027-01-14', at: '2027-01-15', by: both, past: [told(some)]}); assert.deepEqual([look(end), end.since, end.paid.map(p => [p.date, p.who, p.a, p.b, p.seen?.a === true])], [['done', 88000, [], []], '2027-01-15', [['2027-01-08', 'crew', 50000, 5000, true], ['2027-01-08', 'free', 10000, 1000, true], ['2027-01-14', 'free', 20000, 2000, false]]]);
});

test('기한이 지난 뒤에 적으신 분의 급여는 그때 함께 내신 것으로 본다', () => {
  // 석 달 전부터 일하신 분을 이제 솔리오에 적으셨다. 그분을 빼면 적으신 금액과 같다
  const late = row('A01', '2026-12', 1, 2000000, 20000, 2000, {late: true}), list = [crew('2026-12', [row('A01', '2026-12', 2, 4500000, 50000), late])], mark = by => on('2027-01-05', {crew: by});
  assert.deepEqual([look(standOf(list, mark([50000, 5000]))), look(standOf([{...list[0], said: {a: 50000, b: 5000, at: '2027-01-05'}}]))], [['done', 55000, [], []], ['done', 55000, [], []]]);
  // 그분까지 넣어 고쳐 신고하셨으면 그 금액이 맞고, 적으신 것과 어느 쪽으로도 다르면 고칠 것이다
  assert.equal(standOf(list, mark([70000, 7000])).state, 'done'); assert.deepEqual(look(standOf(list, mark([60000, 6000]))), ['fix', 66000, [{who: 'crew', a: 10000, b: 1000}], ['crew']]);
  // 아직 안 내신 달이면 그분의 것도 낼 돈이다
  assert.deepEqual(standOf(list).owe, [{who: 'crew', month: '2026-12', a: 70000, b: 7000}]);
  // 그분뿐이고 뗀 세금이 없는 달도 신고했다고 적으시면 끝난다
  assert.equal(standOf([crew('2026-11', [row('A01', '2026-11', 1, 900000, 0, 0, {late: true})])], on('2026-12-28', {crew: [0, 0]})).state, 'done');
  // 그 뒤에 강사료가 33,000원 늘어 11,000원만 나간 것을 적으셔도, 남은 것은 강사의 22,000원이다. 그분의 것이 다시 낼 돈이 되지 않는다
  const more = [...list, free('2026-12', ['만든강사', '만든기사'], 60000)], full = on('2027-01-05', {crew: [50000, 5000], free: [30000, 3000]}); assert.deepEqual([standOf(more, full), standOf(more, {date: '2027-01-08', by: {crew: [50000, 5000], free: [40000, 4000]}, ids: ['t1', 't2'], rest: true, past: [full]})].map(v => v.owe), [[{who: 'free', a: 30000, b: 3000}], [{who: 'free', a: 20000, b: 2000}]]);
});

test('달마다 내면 일한 달과 칸마다 한 줄이다', () => {
  // 12월에 12월분 두 분, 늦게 드린 11월분 한 분, 일당 세 분, 강사 한 분에게 보내셨다
  const l = [crew('2026-12', [row('A01', '2026-12', 2, 4500000, 50000), row('A01', '2026-11', 1, 2000000, 10000), row('A03', '2026-12', 3, 900000)]), free('2026-12', ['만든강사'], 30000)];
  assert.deepEqual(sheetOf(l, '2026-12'), [row('A01', '2026-12', 2, 4500000, 50000), row('A01', '2026-11', 1, 2000000, 10000), row('A03', '2026-12', 3, 900000), row('A25', '2026-12', 1, 1000000, 30000)]);
});

test('반기마다 내면 칸마다 한 줄이다. 간이세액은 마지막 달의 사람 수, 일용근로는 달마다의 합, 사업소득은 사람 수다', () => {
  const l = [crew('2026-07', [row('A01', '2026-07', 1, 2000000, 10000), row('A03', '2026-07', 3, 900000)]), crew('2026-12', [row('A01', '2026-12', 2, 4500000, 50000), row('A03', '2026-12', 2, 600000)]), free('2026-07', ['만든강사'], 30000), free('2026-12', ['만든강사', '만든기사'], 60000)];
  assert.deepEqual(sheetOf(l, '2026H2'), [row('A01', '2026-07', 2, 6500000, 60000), row('A03', '2026-07', 5, 1500000), row('A25', '2026-07', 2, 3000000, 90000)]);
  // 상반기의 첫 달은 1월이고 마지막 달은 6월이다. 6월에 보낸 급여가 없으면 간이세액의 사람 수는 0이다
  assert.deepEqual(sheetOf([crew('2026-05', [row('A01', '2026-05', 2, 4000000, 20000)])], '2026H1'), [row('A01', '2026-01', 0, 4000000, 20000)]);
  // 한 달에 두 달 치를 받으신 분은 한 번만 센다. 두 줄의 분이 서로 다르면 둘 다 센다
  const dec = heads => sheetOf([crew('2026-12', [row('A01', '2026-12', 2, 4500000), row('A01', '2026-11', 1, 2000000)], heads)], '2026H2')[0].n; assert.deepEqual([dec(2), dec(3)], [2, 3]);
});

test('화면에 줄 값: 지금 낼 것과 신고서에 적을 것을 가르고, 모두 거두신 쪽은 표에 없다', () => {
  const l = two(), face = faceOf(standOf([{...l[0], said: {a: 50000, b: 5000, at: '2027-01-05'}, quits: true}, l[1]]), '2026-12');
  assert.deepEqual(face, {state: 'new', was: 55000, owe: [30000, 3000], tax: [80000, 8000], crew: {n: 2, pay: 4500000}, free: {n: 1, pay: 1000000}, rows: [row('A01', '2026-12', 2, 4500000, 50000), row('A25', '2026-12', 1, 1000000, 30000)], waits: [], quits: true});
  const gone = {who: 'crew', month: '2026-12', n: 0, pay: 0, a: 0, b: 0, rows: [], said: {a: 50000, b: 5000, at: '2027-01-05'}}, left = faceOf(standOf([gone, l[1]]), '2026-12'); assert.deepEqual([left.state, left.was, left.owe, left.tax, left.crew, left.rows.map(r => r.code)], ['fix', 55000, [0, 0], [30000, 3000], undefined, ['A25']]);
  // 반기의 직원 수는 달마다 겹쳐 모른다. 아직 안 보내셨지만 드린 것으로 보는 급여는 일한 달을 알린다
  const half = faceOf(standOf([crew('2026-07', [row('A01', '2026-07', 1, 2000000, 10000)]), crew('2026-12', [row('A01', '2026-11', 1, 2000000, 10000, 1000, {wait: true})], 1, {yearly: true})]), '2026H2'); assert.deepEqual([half.crew, half.waits, half.yearly], [{n: 0, pay: 4000000}, ['2026-11'], true]);
});
