'use strict';
// 증빙 끊기 갈래의 셈: 기한과 가산세, 홈택스 자료와 맞추기, 못 받은 돈, 회사 입금, 현금영수증(2026-12-24). 장부는 실제 읽기와 셈으로 세우고 자료는 모두 지어낸 값이다
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../src/solio-bill-find.cjs');
const {H, P, ms, noOf, OWNER, MOON, STAR, SILVER, WHOS, who, bill, sent, io, invoices, bank, book} = require('./helpers/solio-bill-book.cjs');

const left = b => F.find(b).owed.map(o => [o.name, o.left]), biz = e => (e.ask === 'in' ? 'biz' : ''), idOf = (b, g) => b.entries.find(e => e.g === g && e.raws[0].kind === 'bank').id;
const state = f => Object.fromEntries(f.bills.map(x => [x.id, x.state])), whos = {who: WHOS};

test('정해진 값: 사업자번호의 검증 숫자, 공급가액과 세액, 한 달 뒤, 날짜 칸의 이름', () => {
  for (const n of [1, 2, 3, 77, 123456]) { const no = noOf(n); assert.equal(F.goodNo(no), true); assert.equal(F.goodNo(no.slice(0, 9) + (Number(no[9]) + 1) % 10), false, no); }
  assert.equal(F.goodNo('994-81-30625'), true, '없는 세무서의 번호로 시작하는 지어낸 번호'); for (const v of ['', '0000000000', '12345', '123456789a', null]) assert.equal(F.goodNo(v), false, String(v));
  assert.deepEqual(F.split(550000), {supply: 500000, vat: 50000}); assert.deepEqual(F.split(150000), {supply: 136364, vat: 13636}); assert.deepEqual(F.split(500000, {added: false}), {supply: 500000, vat: 50000});
  assert.deepEqual(F.split(99999, {added: false}), {supply: 99999, vat: 9999}, '원 아래는 버린다'); assert.deepEqual(F.split(550000, {free: true}), {supply: 550000, vat: 0});
  assert.deepEqual(['2026-10-05', '2026-01-31', '2026-12-31'].map(F.monthLater), ['2026-11-05', '2026-02-28', '2027-01-31']);
  assert.deepEqual(['2027-06-30', '2027-07-01'].map(F.dayName), ['작성일', '공급일'], '2027년 7월 1일부터 이름이 바뀐다');
  assert.deepEqual(F.simpleSpan('2026-06-30'), {base: '2024', from: '2025-07-01', to: '2026-06-30'}); assert.deepEqual(F.simpleSpan('2026-07-01'), {base: '2025', from: '2026-07-01', to: '2027-06-30'});
});

test('발급 기한은 다음 달 10일이고, 쉬는 날이면 다음 영업일이다. 늦으면 신고 기한을 앞뒤로 가산세가 다르다', () => {
  assert.equal(F.billBy('2026-11-30'), '2026-12-10', '목요일'); assert.equal(F.billBy('2026-12-24'), '2027-01-11', '10일이 일요일');
  assert.deepEqual(['2027-01-11', '2027-01-12', '2027-01-25', '2027-01-26'].map(d => F.lateRate('2026-12-05', d, 'normal')), [0, 1, 1, 2]);
  assert.deepEqual(['2026-04-10', '2026-04-11', '2026-07-27', '2026-07-28'].map(d => F.lateRate('2026-03-05', d, 'normal')), [0, 1, 1, 2], '7월 25일은 토요일이라 27일까지');
  assert.equal(F.billLast('2026-03-05', 'free'), '2027-01-25', '면세사업자의 계산서는 다음 해 1월 25일까지'); assert.equal(F.billLast('2026-03-05', 'simple'), '2027-01-25', '간이과세자는 한 해가 한 과세기간이다');
});

test('끊을 세금계산서: 날짜 차례로 서고, 달마다 기한이 다르며, 오늘 적으신 것을 안다', () => {
  const l = [bill('b', STAR, '2027-01-03', 330000, {on: '2027-01-12'}), bill('a', MOON, '2026-12-05', 550000)], f = F.find(book([], {today: '2027-01-12', things: {...whos, bill: l}}));
  assert.deepEqual(f.wait.map(x => [x.id, x.name, x.g, x.by, x.late, x.kind, x.fresh]), [['a', '(주)달빛상사', 550000, '2027-01-11', 1, 'tax', false], ['b', '별빛기획(주)', 330000, '2027-02-10', 0, 'tax', true]]);
  assert.deepEqual([f.able, f.batch].map(v => v.map(x => x.id)), [['a', 'b'], ['a', 'b']]); assert.equal(f.fine, false); assert.equal(f.stale, false);
  assert.deepEqual(f.unpaid.map(x => [x.name, x.g, x.due, x.by]), [['(주)달빛상사', 550000, '', '2027-01-05'], ['별빛기획(주)', 330000, '', '2027-02-03']], '아직 안 끊은 청구분도 들어올 돈이다');
});

test('홈택스 매출 파일이 오면 거래처, 날짜, 금액이 같은 줄과 한 장씩 맞춘다', () => {
  const l = [bill('1', MOON, '2026-12-03', 550000), bill('2', MOON, '2026-12-03', 550000, {made: 9e12}), bill('3', STAR, '2026-12-10', 330000)].map(x => sent('2026-12-11', x)), of = (rows, bills = l, who = WHOS) => F.find(book([invoices(...rows)], {things: {who, bill: bills}, put: ['2026-12-12']}));
  assert.deepEqual(state(of([io(MOON, '2026-12-03', 550000, '촬영', 'x1'), io(MOON, '2026-12-03', 550000, '촬영', 'x2'), io(STAR, '2026-12-10', 330000)])), {1: 'done', 2: 'done', 3: 'done'});
  const one = of([io(MOON, '2026-12-03', 550000), io(STAR, '2026-12-10', 330000)]); assert.deepEqual(state(one), {1: 'done', 2: 'miss', 3: 'done'}, '같은 날 같은 금액이 둘이면 홈택스의 한 줄은 한 장에만 쓴다'); assert.equal(one.miss[0].other, null);
  assert.equal(state(of([io(MOON, '2026-12-03', 550000)], l, [{...MOON, no: noOf(9)}, STAR, SILVER]))[1], 'done', '거래처의 번호를 나중에 고치셔도 끊으실 때의 번호로 맞춘다');
  // 끊었다고 하신 것이 먼저다. 먼저 적으셨어도 아직 안 끊으신 것은 홈택스의 그 줄이 아니다
  assert.deepEqual(state(of([io(MOON, '2026-12-03', 550000)], [bill('1', MOON, '2026-12-03', 550000), l[1]])), {1: 'wait', 2: 'done'});
  // 적으실 때 이미 있던 줄은 다른 장이고, 사장님이 이으신 줄은 날짜가 달라도 그 장이다
  const near = [io(STAR, '2026-12-08', 330000)], row = book([invoices(...near)]).data.read[0].id; assert.equal(state(of(near))[3], 'miss');
  assert.deepEqual(of(near).miss.find(m => m.id === '3').other, {id: row, date: '2026-12-08'}, '같은 거래처의 같은 금액이 다른 날짜로 있으면 함께 보인다'); assert.equal(state(of(near, [{...l[2], same: row}]))[3], 'done');
  const same = [io(STAR, '2026-12-10', 330000)], seen = book([invoices(...same)]).data.read[0].id; assert.equal(state(of(same, [{...l[2], seen: [seen]}]))[3], 'miss');
  // 적으실 때 있던 줄이라도 다른 장의 것으로 이미 맞았으면 「같은 것인지」 여쭙지 않는다
  const twin = bills => of(same, bills).wait.map(x => [x.id, x.twin?.date || '']); assert.deepEqual(twin([bill('4', STAR, '2026-12-10', 330000, {seen: [seen]})]), [['4', '2026-12-10']]); assert.deepEqual(twin([l[2], bill('4', STAR, '2026-12-10', 330000, {seen: [seen]})]), [['4', '']]);
});

test('홈택스 자료와 맞출 때는 꼭 같은 금액이 1원까지 다른 것보다 먼저다', () => {
  // 사업자마다 원 아래를 다르게 세어 1원까지는 같은 장으로 본다
  const l = [['a', 100000], ['b', 100001]].map(([id, supply], i) => sent('2026-12-04', bill(id, MOON, '2026-12-03', 110000, {supply, vat: 10000, made: i + 1}))), of = (bills, ...rows) => state(F.find(book([H.invoices('io', rows.map((g, i) => ['2026-12-03', 'n' + i, MOON.no, MOON.name, g, 10000, '촬영']), {me: OWNER.no})], {things: {...whos, bill: bills}, put: ['2026-12-12']})));
  assert.deepEqual(of(l, 100001), {a: 'miss', b: 'done'}); assert.deepEqual(of(l, 100000), {a: 'done', b: 'miss'}); assert.deepEqual(of(l, 100001, 100000), {a: 'done', b: 'done'}); assert.deepEqual(of([l[0]], 100001), {a: 'done'});
  // 꼭 맞는 것을 먼저 이으면 하나가 남을 때는 옮겨서 되도록 많이 잇는다. 남으면 장부에 한 장이 더 선다
  const more = [l[0], bill('b', MOON, '2026-12-03', 110000, {supply: 100001, vat: 10000, made: 2})]; assert.deepEqual(of(more, 100001, 100002), {a: 'done', b: 'done'}); assert.deepEqual(of(more, 100001), {a: 'miss', b: 'done'});
});

test('같은 금액이 아주 많아 짝을 끝까지 하나씩 옮겨야 해도 멈추지 않고 모두 맞춘다', () => {
  // 사장님이 이 장이 그것이라고 하신 줄은, 옮기면 다른 장까지 맞는 때에도 옮기지 않는다
  const one = {no: MOON.no, date: '2026-12-03', supply: 100000, vat: 10000}, rows = ['r1', 'r2'].map(id => ({id, kind: 'io', g: 110000, ...one})); assert.deepEqual([...F.pairUp([{id: 'x', same: 'r1', ...one}, {id: 'y', seen: ['r2'], ...one}], rows)].map(([k, r]) => [k, r.id]), [['x', 'r1']]); assert.equal(F.pairUp([{id: 'x', ...one}, {id: 'y', seen: ['r2'], ...one}], rows).size, 2);
  // 한 번 옮기며 지나간 줄을 다음 장을 찾을 때도 다시 지나간다. 장마다 받을 수 있는 줄이 적힌 것뿐이고, 다섯 장이 다섯 줄에 모두 맞는 길은 두 번 옮겨야 나온다
  const five = [1, 2, 3, 4, 5].map(n => ({id: 'r' + n, kind: 'io', g: 110000, ...one})), may = Object.entries({b: [1, 2], c: [2, 3, 5], e: [2, 3, 4], a: [1], f: [3]}); assert.equal(F.pairUp(may.map(([id, l]) => ({id, seen: five.filter((_, i) => !l.includes(i + 1)).map(r => r.id), ...one})), five).size, 5);
  // 적으신 것은 1원씩 다른 0번부터 2999번, 홈택스의 줄은 1번부터 3000번이다. 0번이 1번 줄을 받으려면 모두 한 칸씩 밀려야 한다
  const N = 3000, line = supply => ({no: MOON.no, date: '2026-12-03', supply, vat: 10000}), got = F.pairUp(Array.from({length: N}, (_, i) => ({id: 'b' + i, ...line(100000 + i)})), Array.from({length: N}, (_, i) => ({id: 'r' + (i + 1), kind: 'io', g: 110001 + i, ...line(100001 + i)}))); assert.deepEqual([got.size, got.get('b0').id, new Set([...got.values()].map(r => r.id)).size], [N, 'r1', N]);
});

test('적으신 뒤에 과세 유형이 바로잡히면 아직 안 끊으신 것의 공급가액과 세액을 다시 나눈다', () => {
  const free = bill('1', MOON, '2026-12-03', 110000, {supply: 110000, vat: 0}), out = {...free, added: false, supply: 100000}, tax = bill('2', MOON, '2026-12-03', 110000), of = (x, kinds) => { const f = F.find(book([], {kinds, things: {...whos, bill: [x]}})), w = f.wait[0] || f.bills[0]; return [w.supply, w.vat, w.g]; };
  assert.deepEqual(of(free, 'normal'), [100000, 10000, 110000], '면세로 적으신 뒤에 과세로 바로잡으셨다'); assert.deepEqual(of(free, 'free'), [110000, 0, 110000]); assert.deepEqual(of(out, 'normal'), [100000, 10000, 110000], '부가세를 더해 받으시는 값'); assert.deepEqual(of(tax, 'free'), [110000, 0, 110000]); assert.deepEqual(of({...tax, added: false}, 'free'), [100000, 0, 100000]);
  assert.deepEqual(of(sent('2026-12-04', free), 'normal'), [110000, 0, 110000], '끊었다고 하신 것은 끊으신 그대로다');
  // 「끊었어요」를 누르지 않으셨어도 홈택스 자료로 확인된 장은 그 금액 그대로다
  const slip = g => H.invoices('io', [['2026-12-03', 'n1', MOON.no, MOON.name, g, 0, '강의']], {free: true, me: OWNER.no}), met = (x, kinds, g) => { const f = F.find(book([slip(g)], {kinds, things: {...whos, bill: [x]}})); return [f.bills[0].state, f.bills[0].supply, f.able.length]; };
  assert.deepEqual(met(free, 'free', 110000), ['done', 110000, 0]); assert.deepEqual(met(free, 'normal', 110000), ['done', 110000, 0], '과세로 바로잡으신 뒤에도'); assert.deepEqual(met(tax, 'free', 110000), ['done', 110000, 0], '다시 나눈 금액으로 끊으신 것'); assert.equal(met(free, 'normal', 220000)[0], 'wait');
  // 이미 확인된 장의 줄은, 다시 나눈 금액이 마침 그 줄과 같아진 다른 장이 가져가지 않는다
  const row = invoices(io(MOON, '2026-12-03', 110000)), beside = y => state(F.find(book([row], {things: {...whos, bill: [{...free, made: 1}, y]}}))); assert.deepEqual(beside({...tax, made: 2}), {1: 'wait', 2: 'done'}); assert.deepEqual(beside(sent('2026-12-04', bill('2', MOON, '2026-12-03', 110000, {supply: 100001, vat: 10000, made: 2}))), {1: 'wait', 2: 'done'});
  // 하나는 적으신 금액으로, 하나는 다시 나눈 금액으로 끊으셨으면 두 장 모두 찾는다. 어느 줄이 어느 장의 것인지는 옮겨 가며 맞춘다
  const pq = [bill('p', MOON, '2026-12-03', 121000, {added: false}), bill('q', MOON, '2026-12-03', 121000)], f = F.find(book([slip(110000), invoices(io(MOON, '2026-12-03', 121000))], {kinds: 'free', things: {...whos, bill: pq}})); assert.deepEqual(f.bills.map(x => [x.id, x.state, x.supply, x.vat, x.g]), [['p', 'done', 110000, 0, 110000], ['q', 'done', 110000, 11000, 121000]]);
});

test('홈택스 자료에 없다는 말은 끊으신 뒤에 넣은, 그달이 담긴 파일로만 한다', () => {
  const x = sent('2026-12-11', bill('1', MOON, '2026-12-03', 550000)), of = (put, files, one = x) => F.find(book(files.map(l => invoices(...l)), {things: {...whos, bill: [one]}, put: files.map(() => put), today: '2027-01-20'})).bills[0].state, nov = io(STAR, '2026-11-20', 110000), dec = io(STAR, '2026-12-05', 110000), jan = io(STAR, '2027-01-05', 110000);
  assert.equal(of('2026-12-10', [[nov, dec]]), 'sent', '끊기 전에 받은 자료'); assert.equal(of('2026-12-20', [[nov]]), 'sent', '지난달까지의 자료'); assert.equal(of('2026-12-20', [[nov, dec]]), 'miss');
  assert.equal(of('2027-01-15', [[nov], [jan]]), 'sent', '앞 달과 뒤 달의 파일만으로는 그달을 모른다'); assert.equal(of('2027-01-15', [[nov, jan]]), 'miss', '한 파일이 그달을 지나갔으면 그달도 담긴 자료다');
  assert.equal(of('2026-12-20', [[dec]], {...x, sure: '2026-12-20'}), 'sent', '맞다고 하신 것은 다시 여쭙지 않는다');
  // 그달 중간까지만 내려받은 자료일 수 있다. 그 날짜 뒤의 것이 들어 있거나 그달이 끝난 뒤에 넣으신 자료라야 없다고 말한다
  const early = [[nov, io(STAR, '2026-12-01', 110000)]]; assert.deepEqual([of('2026-12-20', early), of('2027-01-02', early)], ['sent', 'miss']); assert.equal(of('2026-12-20', [[io(MOON, '2026-12-01', 550000)]]), 'miss', '같은 거래처의 같은 금액이 다른 날짜로 있으면 바로 여쭌다');
  // 그 줄이 다른 파일에서 온 것이면 이 파일이 그날까지 담고 있다는 근거가 아니다
  const month = (...tables) => F.find(book(tables.map(l => invoices(...l)), {things: {...whos, bill: [sent('2026-12-18', bill('1', MOON, '2026-12-18', 550000))]}, put: ['2026-12-02', '2026-12-19'], today: '2026-12-20'})).bills[0].state; assert.deepEqual([month([io(MOON, '2026-11-25', 550000)], [dec]), month([nov], [io(MOON, '2026-12-05', 550000)])], ['sent', 'miss']);
  // 일찍 받아 두셨다가 나중에 넣으신 자료는 받은 때까지의 것이다. 그것을 모르면 어느 날까지의 자료인지 함께 준다
  const old = kept => F.find(book([invoices(...early[0])], {things: {...whos, bill: [x]}, put: ['2027-01-02'], kept, today: '2027-01-20'})); assert.deepEqual(['2026-12-10', '2026-12-20', '2027-01-02'].map(d => old([d]).bills[0].state), ['sent', 'sent', 'miss']);
  // 같은 내용을 뒤에 새로 받아 또 넣으셨으면, 넣은 때는 그대로여도 새로 받으신 때까지의 자료다
  const anew = kept => F.find(book([invoices(...early[0])], {things: {...whos, bill: [x]}, put: ['2026-12-10'], kept, today: '2027-01-20'})).bills[0].state; assert.deepEqual([anew([]), anew(['2026-12-20']), anew(['2027-01-03'])], ['sent', 'sent', 'miss']);
   assert.equal(old([]).miss[0].upto, '2026-12-01'); assert.equal(F.find(book([invoices(nov, jan)], {things: {...whos, bill: [x]}, put: ['2027-01-15'], today: '2027-01-20'})).miss[0].upto, '', '그 뒤의 것까지 담긴 자료');
});

test('끊었다고 하신 것은 장부의 매출이 되고, 홈택스 파일이 오면 두 번 세지 않는다', () => {
  const x = bill('1', MOON, '2026-12-03', 550000), things = {...whos, bill: [sent('2026-12-04', x)]}, pay = bank('2026-12-01', '2026-12-24', [['2026-12-15', '달빛상사', 550000]]), sales = b => b.entries.filter(e => e.io === 'in' && !e.own && e.cat === '매출').map(e => [e.date, e.g, e.raws.map(r => r.kind).join('+')]);
  assert.deepEqual([P.lines({}, []), P.lines({...whos, bill: [x]}, [])], [[], []], '끊기 전에는 매출이 아니다'); const [l] = P.lines(things, []); assert.deepEqual([l.id, l.kind, l.g, l.supply, l.vat, l.no, l.free], ['1', 'io', 550000, 500000, 50000, MOON.no, undefined]);
  assert.equal(P.lines({...whos, bill: [sent('2026-12-04', {...x, supply: 550000, vat: 0})]}, [])[0].free, true, '면세사업자의 계산서');
  const before = book([pay], {things}); assert.deepEqual(sales(before), [['2026-12-03', 550000, 'io+bank']], '통장 입금이 그 세금계산서에 붙는다'); assert.deepEqual(F.find(before).firms, []);
  const after = book([pay, invoices(io(MOON, '2026-12-03', 550000))], {things}); assert.deepEqual(sales(after), [['2026-12-03', 550000, 'io+bank']]); assert.equal(F.find(after).bills[0].state, 'done');
  // 홈택스 자료에 없다고 여쭙는 동안에도 매출로 센다
  const lost = book([pay, invoices(io(STAR, '2026-12-20', 110000))], {things, today: '2026-12-26'}); assert.equal(F.find(lost).bills[0].state, 'miss'); assert.equal(sales(lost).length, 2);
});

test('못 받은 돈: 한 달이 지나고 통장 자료가 그날까지 있을 때만 말한다', () => {
  const t = invoices(io(MOON, '2026-10-05', 550000)), owes = [['(주)달빛상사', 550000]], of = (...l) => left(book([t, ...l]));
  assert.deepEqual(of(bank('2026-10-01', '2026-12-20')), owes); assert.deepEqual(of(bank('2026-10-01', '2026-10-31')), [], '한 달이 되는 날까지 자료가 오지 않았다'); assert.deepEqual([of(bank('2026-10-01', '2026-11-05')), of(bank('2026-10-01', '2026-11-06'))], [[], owes], '마지막 거래가 있는 날은 그날 저녁까지 담긴 자료인지 모른다'); assert.deepEqual(of(), [], '통장 자료가 없다'); assert.deepEqual(of(bank('2026-10-20', '2026-12-20')), [], '끊은 날의 자료가 없다');
  assert.deepEqual(of(bank('2026-10-01', '2026-10-10'), bank('2026-11-20', '2026-12-20', [], {start: 5000000})), [], '가운데 달이 비었다');
  assert.deepEqual(of(bank('2026-10-01', '2026-10-15'), bank('2026-10-16', '2026-12-20', [], {start: 1000002})), owes, '달마다 나눠 받아도 잔액이 이어지면 한 자료다'); assert.deepEqual(of(bank('2026-10-01', '2026-10-15'), bank('2026-10-16', '2026-12-20', [], {start: 3000000})), [], '날짜가 이어져도 잔액이 다르면 빠진 거래가 있다');
  assert.deepEqual(of(bank('2026-10-01', '2026-10-15'), bank('2026-10-20', '2026-12-20', [], {start: 1000002})), owes, '거래가 없던 날은 자료에 없어도 잔액이 이어진다');
  // 잔액이 없는 자료는 빠진 날에 거래가 있었는지 알 수 없다
  assert.deepEqual(of(bank('2026-10-01', '2026-10-15', [], {blind: true}), bank('2026-10-17', '2026-12-20', [], {blind: true})), []); assert.deepEqual(of(bank('2026-10-01', '2026-10-15', [], {blind: true}), bank('2026-10-16', '2026-12-20', [], {blind: true})), owes);
  const blind = put => left(book([t, bank('2026-10-01', '2026-10-15', [], {blind: true}), bank('2026-10-16', '2026-12-20', [], {blind: true})], {put: ['', put]})); assert.deepEqual([blind('2026-10-15'), blind('2026-10-16')], [[], owes], '그날 받아 바로 넣으신 자료에는 그날 저녁의 돈이 없을 수 있다');
  const at = (today, to = '2026-12-20') => left(book([t, bank('2026-10-01', to)], {today})); assert.deepEqual([at('2026-11-05'), at('2026-11-06')], [[], owes], '한 달이 되는 날까지 기다린다'); assert.deepEqual(at('2027-04-20', '2027-04-20'), [], '반년이 지난 것은 더 말하지 않는다');
});

test('통장 자료는 앞의 끝 잔액에서 뒤의 첫 거래로 이어질 때만 한 자료로 본다. 그날의 가운데 잔액이 같은 것으로는 잇지 않는다', () => {
  const t = invoices(io(MOON, '2026-10-05', 550000)), of = (...files) => left(book([t, ...files.map(l => H.bank(l, {no: '111-222-333444'}))])).length, tail = [['2026-12-20 09:00', '예금이자', 0, 1, 2000000]], first = ['2026-10-01 09:00', '예금이자', 0, 1, 1000001];
  const day = [first, ['2026-11-03 09:00', '전기요금', 10000, 0, 990001], ['2026-11-03 10:00', '수도요금', 50000, 0, 940001]], next = left => [['2026-11-10 09:00', '예금이자', 0, 1, left + 1], ...tail];
  assert.equal(of(day, next(940001)), 1); assert.equal(of(day, next(990001)), 0, '가운데 잔액에서 이어지는 것처럼 보여도 5만 원의 거래가 빠져 있다'); assert.equal(of([day[0], day[2], day[1]], next(940001)), 1, '늦은 것부터 적힌 자료');
  assert.equal(of([['2026-10-01 09:00', '이체', 1000000, 0, 0]], [['2026-10-02 09:00', '예금이자', 0, 1, 50001], ['2026-12-20 09:00', '예금이자', 0, 1, 50002]]), 0, '잔액이 0원이어도 잔액이 적힌 자료다');
  // 뒤 자료의 첫날도 그날의 첫 거래로만 잇는다
  const two = [['2026-11-10 09:00', '수도요금', 50000, 0, 890001], ['2026-11-10 10:00', '예금이자', 0, 60000, 950001], ['2026-11-10 11:00', '예금이자', 0, 1, 950002], ...tail]; assert.equal(of(day, two), 1); assert.equal(of([first, ['2026-11-03 09:00', '전기요금', 110000, 0, 890001]], two), 0);
  // 들고 난 돈이 같아 잔액만으로 차례를 모르면 시각으로 본다. 하루 안에 제자리로 돌아온 잔액이라 바로 다음 날부터의 자료일 때만 잇는다
  const even = d => [[d + ' 09:00', '예금이자', 0, 50000, 990001], [d + ' 10:00', '수도요금', 50000, 0, 940001], ...tail], near = even('2026-11-04'); assert.deepEqual([of(day, near), of(day, even('2026-11-10'))], [1, 0]); assert.equal(of(day.slice(0, 2), near), 0); assert.equal(of(day, near.map(([d, ...r]) => [d.slice(0, 10), ...r])), 0, '시각도 없으면 이어졌다고 하지 않는다');
  // 들어온 돈을 바로 옮겨 늘 같은 잔액으로 두는 통장은 한 달 치가 빠져도 잔액이 이어진 것처럼 보인다. 바로 다음 날부터의 자료일 때만 잇는다
  const moved = (from, to, keep) => [from, to].flatMap(d => [[d + ' 09:00', '박모씨', 0, 80000, keep + 80000], [d + ' 18:00', '이체', 80000, 0, keep]]); for (const keep of [0, 1000000]) assert.deepEqual([of(moved('2026-10-01', '2026-10-30', keep), moved('2026-12-01', '2026-12-20', keep)), of(moved('2026-10-01', '2026-10-31', keep), moved('2026-11-01', '2026-12-20', keep))], [0, 1]);
  const once = keep => [['2026-10-01 09:00', '박모씨', 0, 80000, keep + 30000], ['2026-10-01 18:00', '이체', 30000, 0, keep]], start = keep => [['2026-12-01 09:00', '박모씨', 0, 50000, keep + 50000], ['2026-12-20 09:00', '예금이자', 0, 1, keep + 50001]];
  assert.deepEqual([of(once(777000), start(777000)), of(once(0), start(0))], [1, 0], '한 번뿐인 잔액이면 이어진 것이고, 0원은 한 번이어도 비운 통장일 수 있다'); assert.deepEqual([of(moved('2026-10-01', '2026-10-30', 777000), start(777000)), of(once(777000), moved('2026-12-01', '2026-12-20', 777000))], [0, 0], '어느 한쪽에서라도 자주 돌아오는 잔액이면 잇지 않는다');
  // 마지막 날이나 첫날 안에서 돌아온 잔액도 돌아온 것이다
  const same = [['2026-10-01 09:00', '이체', 200000, 0, 100000], ['2026-10-01 10:00', '박모씨', 0, 20000, 120000], ['2026-10-01 11:00', '이체', 20000, 0, 100000]]; assert.deepEqual([of(same, start(100000)), of(same.slice(1), start(100000)), of(same.slice(0, 1), start(100000)), of(same.slice(0, 1), [['2026-12-01 09:00', '박모씨', 0, 20000, 120000], ['2026-12-01 10:00', '이체', 20000, 0, 100000], ['2026-12-20 09:00', '예금이자', 0, 1, 100001]])], [0, 0, 1, 0]);
  // 시각이 빠진 줄이 있으면 적힌 시각만으로 그날의 끝을 정하지 않는다
  const part = at => [first, ['2026-11-03 09:00', '이자', 0, 20000, 1020001], ['2026-11-03 10:00', '이자', 0, 30000, 1050001], ['2026-11-03' + at, '이체', 50000, 0, 1000001]]; assert.deepEqual([of(part(''), start(1050001)), of(part(' 11:00'), start(1050001))], [0, 0]);
  const morrow = left => [['2026-11-04 09:00', '예금이자', 0, 1, left + 1], ...tail]; assert.deepEqual([of(part(' 11:00'), morrow(1000001)), of(part(' 11:00'), morrow(1050001)), of(part(''), morrow(1050001))], [1, 0, 0], '바로 다음 날부터의 자료여도 잔액이 어긋나면 빠진 거래가 있다');
  // 잔액 칸이 없는 자료가 사이에 있어도, 바로 다음 날부터의 자료면 잇는다
  const mix = [bank('2026-10-01', '2026-10-15'), bank('2026-10-16', '2026-10-31', [], {blind: true}), bank('2026-11-01', '2026-12-20', [], {start: 1000004})]; assert.equal(left(book([t, ...mix])).length, 1);
});

test('못 받은 돈: 그달 첫 영업일부터의 자료가 있어야 말하고, 언제부터의 자료로 보았는지 함께 준다', () => {
  // 그달의 일을 모아 끊는 세금계산서는 돈이 먼저 들어와 있기도 하다. 2026년 11월 1일은 일요일이다
  const t = invoices(io(MOON, '2026-11-16', 550000)), of = from => F.find(book([t, bank(from, '2026-12-22')])).owed.map(o => [o.left, o.since]);
  assert.deepEqual(of('2026-11-10'), [], '그달 초에 들어온 돈을 모른다'); assert.deepEqual(of('2026-11-02'), [[550000, '2026-11-02']]); assert.deepEqual(of('2026-10-01'), [[550000, '2026-10-01']]);
});

test('못 받은 돈: 손님이 돈을 보내는 계좌가 둘이면 둘 다 그날까지 온 뒤에 말한다', () => {
  const t = invoices(io(MOON, '2026-10-05', 550000)), a = bank('2026-10-01', '2026-12-20', [['2026-11-02', '박모씨', 80000]]), other = {no: '999-888-777666', start: 300000}, both = b => left(book([t, a, b], {say: biz}));
  assert.deepEqual(both(bank('2026-10-01', '2026-10-31', [['2026-10-12', '최모씨', 70000]], other)), [], '다른 계좌로 받으셨을 수 있다'); assert.deepEqual(both(bank('2026-10-01', '2026-12-10', [['2026-10-12', '최모씨', 70000]], other)), [['(주)달빛상사', 550000]]);
  assert.deepEqual(both(bank('2026-10-01', '2026-10-31', [['2026-10-12', '전기요금', -70000]], other)), [['(주)달빛상사', 550000]], '손님의 돈을 받지 않는 계좌는 기다리지 않는다');
  // 나눠 온 세금계산서의 돈을 매출이 아니라고 하셔도 그 계좌는 거래처가 돈을 보내는 곳이다
  const sep = invoices(io(STAR, '2026-09-07', 550000), io(MOON, '2026-10-05', 550000)), split = bank('2026-09-01', '2026-10-31', [['2026-09-20', '별빛기획', 300000], ['2026-09-25', '별빛기획', 250000]], other), wide = bank('2026-09-01', '2026-12-20', [['2026-11-02', '박모씨', 80000]]); assert.deepEqual(left(book([sep, wide, split], {say: e => (e.ask === 'in' ? (e.g === 80000 ? 'biz' : 'own') : '')})), []);
});

test('못 받은 돈: 나눠서 들어온 돈은 남은 만큼만, 다 들어오면 말하지 않는다', () => {
  const t = invoices(io(MOON, '2026-10-05', 550000)), of = (...list) => F.find(book([t, bank('2026-10-01', '2026-12-20', list)], {say: biz})), half = of(['2026-10-20', '달빛상사', 300000]);
  assert.deepEqual(half.owed.map(o => [o.left, o.list[0].parts.map(p => [p.date, p.g])]), [[250000, [['2026-10-20', 300000]]]]); assert.deepEqual(half.parts.map(p => p.g), [300000]); assert.deepEqual(half.firms, [], '나눠 받은 돈을 세금계산서가 없다고 하지 않는다');
  assert.deepEqual(of(['2026-10-20', '달빛상사', 300000], ['2026-11-20', '달빛상사', 250000]).owed, []); assert.deepEqual(of(['2026-10-02', '달빛상사', 165000], ['2026-10-20', '달빛상사', 385000]).owed, [], '끊기 전에 받은 계약금까지 더한다');
  // 상호가 두 글자여도 은행이 붙인 적요와 함께 읽는다
  const two = {no: noOf(12), name: '새론 주식회사'}, duo = list => F.find(book([invoices(io(two, '2026-10-05', 550000)), bank('2026-10-01', '2026-12-20', list)], {say: biz})); assert.deepEqual([duo([['2026-10-20', '새론 인터넷뱅킹', 300000], ['2026-11-20', '(주)새론 이체', 250000]]), duo([['2026-10-20', '새론 생명', 300000]]), duo([['2026-10-20', '새론 1차', 300000], ['2026-11-20', '（주）새론 2차', 250000]])].map(f => f.owed.map(o => o.left)), [[], [550000], []]);
  // 세금계산서를 이미 매출로 세었으니 나눠 온 돈은 매출이 아니라고 답하시기도 한다. 그래도 그 거래처가 보낸 돈이다
  const mine = F.find(book([t, bank('2026-10-01', '2026-12-20', [['2026-10-20', '달빛상사', 300000], ['2026-10-21', '별빛기획(주)', 400000]])], {say: e => (e.ask === 'in' ? 'own' : '')})); assert.deepEqual([mine.owed.map(o => o.left), mine.parts, mine.firms, mine.cash.now], [[250000], [], [], []], '매출이 아니라고 하신 돈은 증빙이 없다고 말하지 않고, 장부에 넘길 몫도 아니다');
  assert.deepEqual(of(['2026-10-20', '달빛상사', 300000], ['2026-10-25', '달빛상사 지원금', 200000]).owed.map(o => o.left), [250000], '지원금은 세금계산서의 돈이 아니다');
  assert.deepEqual(F.find(book([bank('2026-12-01', '2026-12-23')], {things: {...whos, bill: [sent('2026-12-02', bill('1', MOON, '2026-12-01', 550000, {due: '2026-12-10'})), sent('2026-12-02', bill('2', STAR, '2026-12-01', 330000, {due: '2026-12-10'}), '01')]}})).owed.map(o => o.name), ['(주)달빛상사'], '청구로 적으셨어도 돈이 먼저 와서 영수로 끊으신 것은 받은 돈이다');
});

/* 접점이 나눠 받은 돈을 장부에 얹은 꼴. 통째로 세금계산서의 돈인 입금의 물음만 「같은 매출인가요」(split)로 바뀌고, 같은 매출이라고 하시면(same) 매출에서 빠진다(move) */
const halved = (b, pick) => { const parts = P.splits(b); return {...b, entries: b.entries.map(e => { const l = parts.filter(p => p.id === e.id), bills = l.map(p => p.to).sort(); return e.ask === 'in' && !e.own && l.length && l.reduce((n, p) => n + p.g, 0) >= e.g ? {...e, ask: 'split', bills, twin: bills.join('+'), pick, open: !pick, io: pick === 'same' ? 'move' : 'in'} : e; })}; };
test('나눠 받은 돈을 장부가 세금계산서와 같은 매출로 세어도 손님이 보내신 돈이고, 따로 판 것이라고 하시면 그 세금계산서의 돈이 아니다', () => {
  const t = invoices(io(MOON, '2026-10-05', 550000)), of = (list, more = {}) => book([t, bank('2026-10-01', '2026-12-20', list)], {say: biz, ...more}), see = b => { const f = F.find(b); return [f.owed.map(o => o.left), f.firms.map(x => x.g), f.cash.now.length]; };
  const all = of([['2026-10-20', '달빛상사', 300000], ['2026-11-20', '달빛상사', 250000]]), some = of([['2026-10-20', '달빛상사', 300000]]); assert.deepEqual(P.splits(all).map(p => [p.to, p.g]), [300000, 250000].map(g => [all.entries.find(e => e.g === 550000).id, g]));
  for (const pick of [undefined, 'same']) assert.deepEqual([see(halved(all, pick)), see(halved(some, pick))], [[[], [], 0], [[250000], [], 0]], String(pick));
  assert.deepEqual([see(halved(all, 'other')), see(halved(some, 'other'))], [[[550000], [300000, 250000], 0], [[550000], [300000], 0]], '따로 판 것이면 그 돈에는 증빙이 없다');
  // 두 장 값을 한 번에 보내신 돈도 두 장 모두에 그렇다
  const two = book([invoices(io(MOON, '2026-10-05', 550000), io(MOON, '2026-10-12', 330000)), bank('2026-10-01', '2026-12-20', [['2026-11-20', '달빛상사', 880000]])], {say: biz}); assert.deepEqual(['same', 'other'].map(pick => see(halved(two, pick))), [[[], [], 0], [[880000], [880000], 0]]);
  // 이 돈으로 받으셨다고 이어 적으신 뒤에 따로 판 것이라고 바로잡으셨어도 같다
  const lump = [['2026-10-20', '새빛홀딩스(주)', 300000]], from = idOf(book([bank('2026-10-01', '2026-12-20', lump)]), 300000), tied = book([bank('2026-10-01', '2026-12-20', lump)], {say: biz, things: {...whos, bill: [sent('2026-11-05', bill('a', MOON, '2026-10-05', 550000, {from}))]}}); assert.deepEqual([undefined, 'same', 'other'].map(pick => F.find(halved(tied, pick)).owed.map(o => o.left)), [[250000], [250000], [550000]]);
  // 손님이 그 돈만 보내신 계좌도 손님의 계좌다. 오래 멈춘 다른 계좌의 자료를 기다리느라 못 받은 돈을 모른다고 하지 않는다
  const seat = book([t, bank('2026-10-01', '2026-12-20', [['2026-10-20', '달빛상사', 300000]]), bank('2026-09-01', '2026-10-10', [], {no: '555-666-777888'})], {say: biz}); for (const pick of [undefined, 'same']) assert.deepEqual([F.find(halved(seat, pick)).owed.map(o => o.left), F.find(halved(seat, pick)).upto], [[250000], '2026-12-19'], String(pick));
});

test('여기서 이미 같은 매출이라고 말씀하신 것을 장부에 알려 준다: 이 돈으로 받으셨다고 이으신 세금계산서와, 끊었다고 하신 돈의 현금영수증', () => {
  const said = (b, id) => { const e = b.entries.find(x => x.id === id); return [e.ask, P.sames(b).map(x => [x.id === id, x.to === e.twin])]; };
  const other = [['2026-10-20', '새빛홀딩스(주)', 550000]], pay = idOf(book([bank('2026-10-01', '2026-12-20', other)]), 550000), tie = (more, tables = []) => book([bank('2026-10-01', '2026-12-20', other), ...tables], {things: {...whos, bill: [sent('2026-10-28', bill('b', MOON, '2026-10-12', 550000, more))]}});
  assert.deepEqual([said(tie({from: pay}), pay), said(tie({}), pay)], [['dup', [[true, true]]], ['dup', []]], '이으신 것만 안다'); assert.deepEqual(said(tie({from: pay}, [invoices(io(MOON, '2026-10-12', 550000))]), pay), ['dup', [[true, true]]], '홈택스 자료가 와서 그 줄로 바뀌어도 같다');
  // 이으신 장이 아닌 다른 장과 같은지 여쭙는 것은 말씀하신 적이 없다
  const near = tie({from: pay, date: '2026-10-05', supply: 300000, vat: 30000}, [invoices(io(SILVER, '2026-10-19', 550000))]); assert.deepEqual(said(near, pay), ['dup', []]);
  const one = [['2026-12-15', '이영희', 150000]], id = idOf(book([bank('2026-10-01', '2026-12-24', one)]), 150000), slip = H.cashes([['2026-12-16 10:00:00', 150000, 'c1', '승인거래']]), cash = (as, ...tables) => book([bank('2026-10-01', '2026-12-24', one), ...tables], {things: as ? {cash: [{id, as, at: '2026-12-16', g: 150000}]} : {}});
  assert.deepEqual([said(cash('done', slip), id), said(cash('', slip), id), said(cash('own', slip), id)], [['dup', [[true, true]]], ['dup', []], ['dup', []]], '끊었다고 하신 돈만이다'); assert.deepEqual(said(cash('done'), id), ['in', []], '현금영수증 자료가 아직 없다');
  assert.deepEqual(said(cash('done', invoices(io(SILVER, '2026-12-16', 150000))), id), ['dup', []], '현금영수증을 끊었다고 하신 것이지 그 세금계산서의 돈이라고 하신 것이 아니다');
  // 장부에서 답하신 뒤에는 그 답을 따른다. 따로 판 것이라고 바로잡으셨으면 더는 같은 매출이라고 하지 않는다
  const after = pick => { const say = e => (e.ask === 'dup' ? pick : ''); return [said(book([bank('2026-10-01', '2026-12-20', other)], {say, things: {...whos, bill: [sent('2026-10-28', bill('b', MOON, '2026-10-12', 550000, {from: pay}))]}}), pay), said(book([bank('2026-10-01', '2026-12-24', one), slip], {say, things: {cash: [{id, as: 'done', at: '2026-12-16', g: 150000}]}}), id)]; };
  assert.deepEqual(after('same'), [['dup', [[true, true]]], ['dup', [[true, true]]]]); assert.deepEqual(after('other'), [['dup', []], ['dup', []]]);
});

test('못 받은 돈: 같은 금액의 거래가 둘이면 들어온 돈 하나로 한 장만 지운다', () => {
  const two = invoices(io(MOON, '2026-10-05', 550000), io(MOON, '2026-10-12', 550000)), of = (t, ...list) => left(book([t, bank('2026-10-01', '2026-12-20', list)], {say: biz}));
  assert.deepEqual(of(two, ['2026-10-20', '달빛상사', 550000]), [['(주)달빛상사', 550000]]); assert.deepEqual(of(two, ['2026-10-20', '달빛상사', 550000], ['2026-11-02', '달빛상사', 550000]), []); assert.deepEqual(of(two, ['2026-10-20', '달빛상사', 1100000]), [], '두 장 값을 한 번에 보냈다');
  const apart = invoices(io(MOON, '2026-10-05', 550000), io(STAR, '2026-10-05', 550000)); assert.deepEqual(of(apart, ['2026-10-20', '별빛기획', 550000]), [['(주)달빛상사', 550000]], '다른 거래처의 같은 금액은 그 거래처의 돈이다');
});

test('못 받은 돈: 먼저 나눠 보낸 돈은 먼저 끊은 장의 돈이다. 뒤에 온 돈의 금액이 마침 맞아도 앞의 장을 가져가지 않는다', () => {
  const of = (rows, list, from = '2026-08-03') => left(book([invoices(...rows), bank(from, '2026-12-22', list)], {say: biz})), aug = [io(MOON, '2026-08-03', 110000), io(MOON, '2026-08-04', 220000), io(MOON, '2026-11-02', 660000)], pay = [['2026-08-05', '달빛상사', 150000], ['2026-08-06', '달빛상사', 180000], ['2026-11-04', '달빛상사', 330000]];
  assert.deepEqual(of(aug, [...pay, ['2026-11-06', '달빛상사', 330000]]), [], '보내야 할 돈을 모두 보냈다'); assert.deepEqual(of(aug, pay), [['(주)달빛상사', 330000]]);
  // 덜 남는 쪽이 없으면 꼭 맞는 장을 받은 것으로 본다
  const f = F.find(book([invoices(io(MOON, '2026-10-05', 110000), io(MOON, '2026-10-06', 220000)), bank('2026-10-01', '2026-12-22', [['2026-10-20', '달빛상사', 220000]])], {say: biz})); assert.deepEqual(f.owed.map(o => o.list.map(x => [x.date, x.left])), [[['2026-10-05', 110000]]]);
});

test('못 받은 돈: 장부가 다른 거래처의 것과 같은 매출인지 여쭙는 돈도 보낸 거래처가 보낸 돈이다', () => {
  // 별빛기획의 대표자가 두 장 값 55만 원을 한 번에 보냈는데, 달빛상사의 한 장이 마침 55만 원이다
  const rows = invoices(io(MOON, '2026-10-07', 550000), io(STAR, '2026-10-05', 330000), io(STAR, '2026-10-06', 220000)), of = (say, list = [['2026-10-20', '성춘향', 550000]]) => { const b = book([rows, bank('2026-10-01', '2026-12-22', list)], {things: whos, say}), f = F.find(b); return [f.owed.map(o => [o.name, o.left]), f.firms.length, f.cash.now.length, f.parts.length]; };
  assert.equal(book([rows, bank('2026-10-01', '2026-12-22', [['2026-10-20', '성춘향', 550000]])], {things: whos}).entries.find(e => e.name === '성춘향').ask, 'dup'); assert.deepEqual(of(), [[], 0, 0, 0], '여쭙는 동안에는 어느 쪽도 못 받았다고 하지 않고, 장부에 몫도 넘기지 않는다');
  assert.deepEqual(of(e => (e.ask === 'dup' ? 'other' : '')), [[['(주)달빛상사', 550000]], 0, 0, 2]); assert.deepEqual(of(e => (e.ask === 'dup' ? 'same' : ''))[0], [['별빛기획(주)', 550000]]);
  // 여쭙는 돈까지 넣어도 모자란 만큼은 말한다
  assert.deepEqual(of(undefined, [['2026-10-20', '성춘향', 220000]])[0], [['별빛기획(주)', 330000], ['(주)달빛상사', 550000]]);
});

test('못 받은 돈: 이미 끊은 장이 아직 안 끊으신 장보다 먼저 받은 것이다', () => {
  const l = [bill('w', MOON, '2026-11-02', 110000, {claim: '01'}), sent('2026-11-04', bill('s', MOON, '2026-11-03', 110000))], f = F.find(book([bank('2026-11-01', '2026-12-22', [['2026-11-10', '달빛상사', 60000], ['2026-11-12', '달빛상사', 50000]])], {things: {...whos, bill: l}, say: biz})); assert.deepEqual([f.owed, f.wait[0].got], [[], '']);
  // 나눠 보낸 돈 하나가 마침 안 끊으신 장과 같은 금액이어도, 끊은 것을 다 보내셨으면 못 받았다고 하지 않는다
  const of = (claim, ...more) => { const g = F.find(book([bank('2026-11-01', '2026-12-22', [['2026-11-10', '달빛상사', 66000], ['2026-11-12', '달빛상사', 44000]])], {things: {...whos, bill: [sent('2026-11-04', bill('s', MOON, '2026-11-03', 110000)), bill('w', MOON, '2026-11-05', 66000, {claim}), ...more]}, say: biz})); return [g.owed.map(o => o.left), g.wait[0].got]; };
  assert.deepEqual([of('01'), of('02')], [[[], ''], [[], '']]); assert.deepEqual(of('02', sent('2026-11-05', bill('z', MOON, '2026-11-04', 500500)))[0], [500500], '정말 모자란 장이 함께 있어도');
  // 받으셨다고 적으신 뒤에 온 돈은 그 장의 돈이 아니라 청구하신 장의 돈이다. 적으시기 전에 온 돈이면 그 장이 먼저다
  const two = (on, paidOn) => { const g = F.find(book([bank('2026-11-01', '2026-12-22', [['2026-11-04', '달빛상사', 110000]])], {things: {...whos, bill: [bill('a', MOON, '2026-11-02', 110000, {on}), bill('b', MOON, '2026-11-03', 110000, {claim: '01', on, paidOn})]}, say: biz})); return [g.wait.map(x => x.got), g.unpaid.length]; }; assert.deepEqual([two('2026-11-03'), two('2026-11-10')], [[['2026-11-04', ''], 0], [['', '2026-11-04'], 1]]); assert.deepEqual(two('2026-11-03', '2026-11-05'), [['', '2026-11-04'], 1], '청구로 적으셨다가 돈을 받고 영수로 고치신 장');
});

test('못 받은 돈: 아직 안 끊은 새 일의 값을 꼭 맞게 보냈으면 그 일의 돈이다. 묵은 장의 못 받은 돈에서 빼지 않는다', () => {
  // (끊은 장, 들어온 돈, 안 끊은 장) → [못 받은 장과 남은 돈, 안 끊은 장마다 돈이 들어온 날]
  const see = (rows, pays, waits, put = (x, i) => bill('w' + i, MOON, '2026-' + x[0], x[1], {claim: x[2] || '02'})) => { const f = F.find(book([invoices(...rows.map(([d, g], i) => io(MOON, '2026-' + d, g, '일', 'm' + i))), bank('2026-07-01', '2026-12-23', pays.map(([d, g, n = '달빛상사']) => ['2026-' + d, n, g]))], {today: '2026-12-24', things: {...whos, bill: waits.map(put)}, say: biz})); for (const x of f.owed.flatMap(o => o.list)) assert.equal(x.left + x.parts.reduce((n, p) => n + p.g, 0), x.g, '이은 돈과 남은 돈을 더하면 끊은 금액이다'); return [f.owed.flatMap(o => o.list.map(x => [x.date.slice(5), x.left])), f.wait.map(x => x.got.slice(5))]; };
  const old = [['10-05', 550000]], job = [['12-10', 330000]], paid = [['12-11', 330000]];
  assert.deepEqual(see(old, paid, job), [old, ['12-11']]); assert.deepEqual(see(old, [['12-11', 330000, '홍길동']], job), [old, ['12-11']], '대표자의 이름으로 보냈다'); assert.deepEqual(see(old, [['12-11', 329500]], job), [old, ['12-11']], '이체 수수료를 떼고 왔다'); assert.deepEqual(see(old, paid, [['12-10', 330000, '01']]), [old, ['12-11']], '받으셨다고 적어 두셨다');
  assert.deepEqual(see([['10-05', 220000]], [['12-11', 550000]], [['12-10', 550000]]), [[['10-05', 220000]], ['12-11']], '새 일의 값이 더 크다'); assert.deepEqual(see([['11-03', 550000]], [['10-03', 330000], ['11-05', 500000]], [['09-18', 330000]]), [[['11-03', 50000]], ['10-03']], '끊은 장은 5만 원 모자라게 보냈다');
  assert.deepEqual(see(old, paid, job, x => sent('2026-12-12', bill('w', MOON, '2026-' + x[0], x[1])))[0], old, '새 일을 끊으신 뒤에도 같은 말을 한다'); assert.deepEqual(see([['08-31', 330000], ...old], [['09-12', 330000], ...paid], job), [old, ['12-11']], '장부가 이미 이은 장이 함께 있어도');
  // 안 끊은 두 장의 값을 한 번에 보냈다. 받으셨다고 적은 장과 아닌 장이 섞여 있어도 날짜로 이어진 두 장이다
  assert.deepEqual(see([['10-18', 770000]], [['11-22', 130000]], [['10-22', 200000, '01'], ['11-18', 50000, '01'], ['11-28', 80000]]), [[['10-18', 770000]], ['', '11-22', '11-22']]);
  // 끊은 장을 나눠 보낸 돈까지 모두 꼭 맞으면, 정말 안 온 장만 말한다
  assert.deepEqual(see([...old, ['11-03', 330000]], [['11-10', 200000], ['11-20', 130000], ['12-11', 66000]], [['12-10', 66000]]), [old, ['12-11']]);
  // 끊은 장을 나눠 보내는 중이면 어느 쪽의 돈인지 알 수 없다. 이미 끊은 장의 돈으로 보고 덜 말한다. 한 달보다 먼저 온 돈도 그렇다
  assert.deepEqual(see([['10-14', 220000]], [['10-16', 60000], ['10-20', 50000], ['10-29', 44000]], [['11-09', 44000]]), [[['10-14', 66000]], ['']]);
  assert.deepEqual(see([['10-30', 80000]], [['11-08', 50000], ['12-22', 30000]], [['11-26', 50000], ['12-06', 30000]]), [[], ['', '']], '끊은 한 장과도, 안 끊은 두 장과도 꼭 맞는다'); assert.deepEqual(see([['10-01', 150000]], [['12-04', 50000], ['12-12', 50000]], [['11-14', 100000]]), [[['10-01', 50000]], ['']], '새 일의 값을 나눠 보낸 것처럼 보인다');
  const far = d => see([['09-12', 550000]], [[d, 220000]], [['11-13', 220000]]); assert.deepEqual([far('10-13'), far('10-12')], [[[['09-12', 550000]], ['10-13']], [[['09-12', 330000]], ['']]]);
  // 두 일의 계약금과 잔금이 엇갈려 와도 저마다 제 장에 잇는다. 새 일의 돈으로 9월 장을 덮지 않는다
  assert.deepEqual(see([['09-10', 220000], ['10-05', 300000], ['10-12', 500000]], [['10-07', 100000], ['10-14', 150000], ['10-25', 200000], ['11-02', 350000], ['12-11', 330000]], [['12-10', 330000]]), [[['09-10', 220000]], ['12-11']]);
  // 나눠 보낸 돈의 하나가 다른 장의 값과 같으면 온 차례대로, 다른 장의 돈이 사이에 끼었으면 꼭 맞는 한 장부터 이어야 맞는다. 어긋난 장이 적은 쪽을, 같으면 덜 남는 쪽을 따른다
  assert.deepEqual(see([['09-06', 100000], ['10-31', 200000]], [['08-18', 30000], ['09-25', 70000], ['12-19', 100000]], []), [[['10-31', 100000]], []]); assert.deepEqual(see([['08-14', 80000], ['10-22', 100000]], [['11-20', 30000], ['11-30', 30000], ['12-09', 50000], ['12-22', 80000]], [['12-13', 50000]]), [[['10-22', 40000]], ['12-09']]);
  assert.deepEqual(see([['08-04', 80000], ['09-02', 80000], ['10-12', 120000]], [['08-23', 70000], ['10-17', 120000], ['11-19', 50000]], [['12-17', 50000]]), [[['08-04', 10000], ['09-02', 80000]], ['11-19']]); assert.deepEqual(see([['08-14', 80000], ['10-22', 100000]], [['11-20', 30000], ['11-30', 30000], ['12-09', 50000], ['12-22', 80000]], [['11-23', 80000], ['12-13', 50000]]), [[['10-22', 40000]], ['', '12-09']]);
  // 셋으로 나눠 보낸 사이에 다른 두 장의 돈이 한 번에 끼어 있어도 건너뛰고 잇는다. 못 받은 것은 8월 장이지 9월 15일 장이 아니다
  assert.deepEqual(see([['08-01', 90000], ['09-15', 100000], ['09-20', 120000], ['09-25', 180000]], [['09-20', 30000], ['09-28', 30000], ['10-05', 300000], ['10-12', 40000]], []), [[['08-01', 90000]], []]);
  // 이미 한 장에 이은 돈을 다른 장의 나눠 보낸 돈으로 다시 세지 않는다
  assert.deepEqual(see([['09-07', 70000], ['09-17', 100000]], [['09-02', 30000], ['09-21', 70000]], []), [[['09-17', 70000]], []]);
  // 보내신 돈의 합이 끊은 것과 꼭 같으면 다 보내신 분이다. 새 일의 값과 우연히 같은 돈이 섞여 있어도 못 받았다고 하지 않는다
  assert.deepEqual(see([['10-09', 220000], ['10-20', 66000]], [['10-08', 110000], ['10-13', 50000], ['11-05', 110000], ['11-22', 44000], ['11-24', 16000]], [['11-27', 110000], ['11-17', 44000, '01']]), [[], ['11-22', '']], '두 번에 나눠 보낸 것이, 넷을 더해 우연히 맞는 것보다 먼저다');
  assert.deepEqual(see([['09-12', 220000], ['10-06', 66000], ['10-12', 220000]], [['10-21', 50000], ['10-22', 286000], ['10-29', 16000], ['10-29', 44000], ['11-17', 110000]], [['12-03', 110000], ['11-17', 44000]]), [[], ['', '']], '새 일에 이어 둔 돈을 하나씩 놓아서는 덜 남지 않고, 모두 놓아야 맞는다');
  assert.deepEqual(see([['09-04', 330000]], [['09-24', 170000], ['10-06', 50000], ['11-11', 66000], ['12-07', 110000]], [['12-06', 110000], ['11-12', 66000, '01']]), [[], ['11-11', '']], '하나만 놓을 때는 먼저 온 것이 아니라 가장 덜 남는 것부터 놓는다');
  // 새 일의 값과 꼭 맞는 돈을, 우연히 합이 맞는 묵은 장을 나눠 보낸 돈으로 먼저 쓰지 않는다. 8월 장이 안 왔고 11월 장은 두 번에 왔다
  assert.deepEqual(see([['08-17', 484000], ['11-13', 572000]], [['11-22', 132000], ['12-06', 220000], ['12-13', 352000]], [['11-20', 132000], ['12-09', 88000]]), [[['08-17', 484000]], ['11-22', '']]); assert.deepEqual(see([['08-18', 150000]], [['08-28', 120000], ['12-14', 50000], ['12-22', 100000]], [['11-05', 50000]]), [[], ['12-14']]);
  // 꼭 맞는 것부터 이으면 8월의 돈이 갈 곳을 잃는다. 온 차례대로 채워 더 맞으면 그쪽을 따른다
  assert.deepEqual(see([['08-03', 50000], ['11-07', 200000]], [['08-16', 20000], ['12-16', 50000]], []), [[['11-07', 180000]], []]);
  // 끊은 장이 어느 쪽으로든 다 찼으면 안 끊은 장까지 더 채우는 쪽을 따른다. 보내신 돈을 모두 더하면 새 일의 값까지 넘는다
  assert.deepEqual(see([['08-09', 150000], ['10-04', 200000]], [['09-13', 120000], ['10-09', 200000], ['12-15', 150000]], [['11-14', 70000]]), [[], ['12-15']]);
  // 장부가 11월 장에 이어 둔 15만 원은 앞서 온 5만 원과 더하면 9월 장과도 꼭 맞는다. 그 돈을 9월 장으로 옮기고 11월 장이 비었다는 것을 빠뜨리지 않는다. 장부가 여쭙고 있는 돈도 그렇다
  assert.deepEqual(see([['09-30', 200000], ['11-01', 150000]], [['10-25', 50000], ['11-28', 150000]], [['11-22', 50000]]), [[['09-30', 150000]], ['']]); assert.deepEqual(see([['11-02', 30000], ['11-08', 80000]], [['11-11', 50000], ['11-23', 30000, '홍길동']], [['11-24', 50000]]), [[['11-08', 30000]], ['']]);
});

test('못 받은 돈: 다달이 같은 금액이라 장부가 뒤에 온 돈을 앞 장에 이어 두었어도, 다 보내신 분께 여쭙지 않는다', () => {
  // 7월부터 달마다 33만 원을 끊었다. 장부는 대표자의 이름으로 온 돈을 알아보지 못해 그다음에 온 돈을 앞 장에 잇는다
  const ends = ['2026-07-31', '2026-08-31', '2026-09-30', '2026-10-31'], pay = (...l) => l.map(([d, g = 330000, n = '달빛상사']) => ['2026-' + d, n, g]), boss = (d, g) => [d, g, '홍길동'], rest = [['08-15'], ['09-12'], ['10-14']];
  const make = (rows, more = {}) => book([bank('2026-07-01', '2026-12-21', pay(...rows)), invoices(...ends.map((d, i) => io(MOON, d, 330000, '일', 'm' + i)))], {today: '2026-12-21', things: {...whos, ...more}, say: biz}), of = (rows, more) => { const b = make(rows, more), f = F.find(b), on = id => b.entries.find(e => e.id === id).date.slice(5); return [f.owed.flatMap(o => o.list.map(x => [x.date.slice(5), x.left])), f.parts.map(p => [on(p.id), on(p.to), p.g]), f.firms.map(x => x.date.slice(5)).sort()]; };
  assert.deepEqual(of([boss('07-17', 280000), boss('07-20', 50000), ...rest]), [[], [['07-17', '07-31', 280000], ['07-20', '07-31', 50000]], []], '첫 달은 대표자가 두 번에 나눠 보냈다. 그 돈에 세금계산서가 없다고도 하지 않는다');
  assert.deepEqual(of([boss('07-17', 280000), ['07-19', 150000], boss('07-20', 50000), ...rest]), [[], [['07-17', '07-31', 280000], ['07-20', '07-31', 50000]], ['07-19']], '나눠 보낸 사이에 따로 보낸 돈이 끼어 있다');
  assert.deepEqual(of([boss('07-15'), boss('08-31'), ['09-11'], ['10-15']]), [[], [['08-31', '08-31', 330000]], []], '첫 돈은 장부가 아직 여쭙고 있다');
  assert.deepEqual(of([['07-15', 330000, '최모씨'], boss('08-31'), ['09-11'], ['10-15']])[0], [], '여쭙고 있는 돈은 보낸 이름이 달라도 그 장의 돈으로 본다');
  assert.deepEqual(of([boss('07-17', 280000), boss('07-20', 50000), ['08-15'], ['09-12']])[0], [['10-31', 330000]], '10월 것만 정말 안 왔다');
  // 꼭 맞지 않는 돈이나 이미 증빙을 답하신 돈으로는 못 받은 것을 덮지 않는다
  for (const g of [50000, 400000]) assert.deepEqual(of([['07-20', g], ...rest]), [[['10-31', 330000]], [], ['07-20']], g + '원은 따로 보내신 돈이다');
  const id = make([boss('07-20', 280000), boss('07-22', 50000), ...rest]).entries.find(e => e.g === 280000).id; for (const as of ['pass', 'own', 'done']) assert.deepEqual(of([boss('07-20', 280000), boss('07-22', 50000), ...rest], {cash: [{id, as, at: '2026-08-10', g: 280000}]})[0], [['10-31', 330000]], as);
  // 아직 안 끊으신 장(11월 19일)과 금액이 같은 돈이어도, 이미 끊은 장을 나눠 보낸 돈이면 끊은 장이 먼저다
  const got = (g, wait, ...l) => { const f = F.find(book([bank('2026-07-01', '2026-12-21', pay(...l)), invoices(io(MOON, '2026-08-12', 66000), io(MOON, '2026-10-21', g))], {today: '2026-12-21', things: {...whos, bill: [bill('w', MOON, '2026-11-19', wait)]}, say: biz})); return [f.owed.map(o => o.left), f.wait[0].got]; };
  assert.deepEqual(got(330000, 66000, ['08-03', 6000], ['08-25', 60000], ['10-14', 66000], ['10-27', 264000]), [[], '']); assert.deepEqual(got(30000, 36000, boss('08-03', 66000), ['10-14', 66000]), [[], '2026-10-14'], '끊은 장을 채우고 남은 돈은 안 끊으신 장의 것이다');
  // 다시 맞춘 쪽이 더 남으면 처음에 맞춘 그대로 둔다. 매출이 아니라고 하신 돈도 9월 장을 채우고 있었다
  const late = [['08-15'], ['09-12'], boss('10-05', 280000), boss('10-06', 50000)], own = make(late).entries.find(e => e.g === 280000).id; assert.deepEqual(of(late, {cash: [{id: own, as: 'own', at: '2026-10-07', g: 280000}]})[0], [['10-31', 330000]]);
});

test('취소하고 다시 끊은 세금계산서는 앞의 장에 붙어 있던 돈으로 받은 것이다', () => {
  // 장부는 금액이 같은 입금을 취소된 장에 붙여 둘 수 있다. 다 보내신 거래처에 여쭙지 않는다
  const of = (rows, list) => { const b = book([invoices(...rows), bank('2026-09-01', '2026-12-20', list)], {say: biz}); return [b.entries.some(e => e.raws.length > 1), F.find(b).owed.map(o => o.left), F.find(b).firms.map(x => x.g)]; }, paid = [['2026-10-08', '달빛상사', 550000]];
  assert.deepEqual(of([io(MOON, '2026-09-28', 550000), io(MOON, '2026-10-17', 550000), io(MOON, '2026-10-26', -550000)], paid), [true, [], []]);
  // 깎아 드린 만큼만 다른 장의 돈이다
  assert.deepEqual(of([io(MOON, '2026-10-07', 550000), io(MOON, '2026-10-26', -110000), io(MOON, '2026-11-02', 330000)], paid), [true, [220000], []]);
});

test('못 받은 돈의 표는 남은 금액이 같아도 닿은 돈이 달라지면 바뀐다', () => {
  const of = day => F.find(book([invoices(io(MOON, '2026-10-05', 550000)), bank('2026-10-01', '2026-12-20', [[day, '달빛상사', 300000]])], {say: biz})).owed[0], [a, b] = ['2026-10-20', '2026-10-25'].map(of); assert.deepEqual([a.left, a.key], [b.left, b.key]); assert.notEqual(a.mark, b.mark);
});

test('못 받은 돈: 취소한 세금계산서는 빼고, 깎아 드린 것은 남은 금액만 본다', () => {
  const of = (...rows) => left(book([invoices(...rows), bank('2026-10-01', '2026-12-20')]));
  assert.deepEqual(of(io(MOON, '2026-10-05', 550000), io(MOON, '2026-10-20', -550000)), []); assert.deepEqual(of(io(MOON, '2026-10-05', 550000), io(MOON, '2026-10-20', -110000)), [['(주)달빛상사', 440000]]); assert.deepEqual(of(io(MOON, '2026-10-05', 550000), io(STAR, '2026-10-20', -550000)), [['(주)달빛상사', 550000]], '다른 거래처의 취소는 상관없다');
});

test('장부가 어느 장의 것인지 찾지 못한 취소는 그 거래처가 그날까지 끊은 것에서만 뺀다', () => {
  // 상호를 바꾼 거래처의 취소와, 여러 장을 한 번에 취소한 것, 원래 장이 자료에 없는 것은 장부가 짝을 찾지 못한다
  const NEWER = {...MOON, name: '새해오름홀딩스'}, minus = (day, g) => io(NEWER, day, g), of = (rows, {tables = [], ...more} = {}) => F.find(book([invoices(...rows), bank('2026-10-01', '2026-12-22'), ...tables], more)), owes = f => f.owed.flatMap(o => o.list.map(x => [x.date, x.left]));
  assert.deepEqual(owes(of([io(MOON, '2026-10-05', 550000), minus('2026-10-20', -550000)])), []); assert.deepEqual(owes(of([io(MOON, '2026-10-05', 550000), io(MOON, '2026-10-07', 330000), minus('2026-10-20', -880000)])), [], '두 장을 한 번에 취소하셨다'); assert.deepEqual(owes(of([io(MOON, '2026-10-05', 550000), io(MOON, '2026-10-07', 330000), minus('2026-10-20', -330000)])), [['2026-10-05', 550000]], '금액이 꼭 같은 장이 먼저다');
  assert.deepEqual(owes(of([minus('2026-10-20', -550000), io(MOON, '2026-10-25', 550000)])), [['2026-10-25', 550000]], '취소한 뒤에 새로 끊은 것은 그대로다');
  // 이미 카드로 받은 장을 취소하셨다. 못 받은 다른 장의 돈이 줄지 않는다
  const card = {tables: [H.cardSales([['2026-10-06', '11:00', '만든카드', '1', 330000]])], say: e => (e.ask === 'dup' ? 'same' : '')}; assert.deepEqual(owes(of([io(MOON, '2026-10-05', 330000), io(MOON, '2026-10-07', 550000), minus('2026-10-20', -330000)], card)), [['2026-10-07', 550000]]);
  // 장부가 그 취소된 장과 같은 매출인지 여쭙는 돈이다. 그 장의 돈일 수 없으니 보낸 거래처의 다른 장을 못 받았다고 하지 않는다
  const boss = [['2026-10-28', '홍길동', 550000]], asking = [io(MOON, '2026-10-05', 550000), io(MOON, '2026-10-22', 330000)], late = l => F.find(book([invoices(...l), bank('2026-10-01', '2026-12-22', boss)], {things: whos})).owed.map(o => o.left); assert.deepEqual([late(asking), late([...asking, minus('2026-10-20', -550000)])], [[330000], []]);
  // 아직 끊지 않은 세금계산서를 받은 것(영수)으로 바꾸지 않는다
  const f = of([minus('2026-12-10', -550000)], {things: {...whos, bill: [bill('n', MOON, '2026-12-03', 550000)]}}); assert.deepEqual([f.wait[0].claim, f.wait[0].got, f.unpaid.length], ['02', '', 1]);
});

test('못 받은 돈: 이름이 조금 다르거나 대표자의 이름이거나 수수료를 떼고 온 돈도 그 거래처의 돈이다', () => {
  const t = invoices(io(MOON, '2026-10-05', 550000)), of = (name, g = 550000, more = {}) => left(book([t, bank('2026-10-01', '2026-12-20', [['2026-10-20', name, g]])], {say: biz, ...more}));
  for (const name of ['달빛상사', '㈜달빛상사', '주식회사 달빛상사', '(주)달빛상', '달빛상사 10월분']) assert.deepEqual(of(name), [], name); assert.deepEqual(of('홍길동', 550000, {things: whos}), [], '적어 두신 대표자의 이름'); assert.deepEqual(of('달빛상사', 549500), [], '이체 수수료 500원');
  // 같은 금액의 입금이 그 매출의 돈인지 장부가 여쭙는 동안에는 말하지 않고, 따로 받은 돈이라고 하시면 말한다
  assert.deepEqual(of('은빛스튜디오'), []); assert.deepEqual(of('은빛스튜디오', 550000, {say: e => (e.ask === 'dup' ? 'other' : biz(e))}), [['(주)달빛상사', 550000]]); assert.deepEqual(of('은빛스튜디오', 550000, {say: e => (e.ask === 'dup' ? 'same' : biz(e))}), []); assert.deepEqual(of('달빛상사', 500000), [['(주)달빛상사', 50000]]);
  for (const [v, want] of [['other', [['(주)달빛상사', 550000]]], ['same', []]]) assert.deepEqual(of('홍길동', 550000, {things: whos, say: e => (e.ask === 'dup' ? v : biz(e))}), want, '대표자가 보냈어도 따로 받은 돈이라고 하시면 그 세금계산서의 돈이 아니다');
});

test('못 받은 돈: 카드나 현금영수증으로 받은 세금계산서는 받은 것이고, 따로 판 것이라고 하시면 다시 센다', () => {
  const t = invoices(io(MOON, '2026-10-05', 550000)), card = H.cardSales([['2026-10-06', '11:00', '만든카드', '1', 550000]]), cash = H.cashes([['2026-10-06 10:00:00', 550000, 'c1', '승인거래']]), of = (x, v) => left(book([t, x, bank('2026-10-01', '2026-12-20')], {say: e => (e.ask === 'dup' ? v : '')}));
  for (const x of [card, cash]) { assert.deepEqual(of(x, ''), [], '여쭙는 동안에는 말하지 않는다'); assert.deepEqual(of(x, 'same'), []); assert.deepEqual(of(x, 'other'), [['(주)달빛상사', 550000]]); }
});

test('못 받은 돈: 받기로 한 날을 적으셨으면 그날을 보고, 받으셨거나 미루신 것은 말하지 않는다', () => {
  const x = bill('1', MOON, '2026-12-01', 550000, {due: '2026-12-10'}), of = (more = {}, {skip = [], ...opts} = {}) => F.find(book([bank('2026-12-01', '2026-12-23')], {things: {...whos, bill: [sent('2026-12-02', {...x, ...more})], skip}, ...opts}));
  assert.deepEqual(of().owed.map(o => [o.left, o.list[0].due, o.list[0].said]), [[550000, '2026-12-10', true]]); assert.deepEqual(of({}, {today: '2026-12-10'}).owed, []); assert.equal(of({}, {today: '2026-12-11'}).owed.length, 1);
  assert.deepEqual(of({due: ''}).owed, [], '적지 않으셨으면 한 달을 기다린다'); assert.deepEqual(of({claim: '01'}).owed, [], '영수로 끊은 것은 이미 받으신 돈이다'); assert.deepEqual([of({due: '2026-12-12'}, {today: '2026-12-14'}).owed.length, of({due: '2026-12-12'}, {today: '2026-12-15'}).owed.length], [0, 1], '받기로 한 날이 토요일이면 월요일까지 기다린다');
  const long = due => F.find(book([bank('2026-05-01', '2026-12-23')], {things: {...whos, bill: [sent('2026-05-06', bill('2', MOON, '2026-05-04', 550000, {due}))]}})); assert.equal(long('2026-12-10').owed.length, 1, '끊은 지 반년이 넘어도 받기로 한 날이 이제 지났으면 말한다'); assert.deepEqual([long('').owed, long('').unpaid], [[], []], '반년이 지난 것은 말하지 않는다');
  const [{list: [{id}]}] = of().owed, skip = (state, until) => of({}, {skip: [{id, state, at: '2026-12-20', ...(until ? {until} : {}), parts: []}]}); assert.equal(id, 'bill:1');
  assert.deepEqual([skip('got').owed, skip('stop').owed, skip('later', '2026-12-27').owed], [[], [], []]); assert.equal(skip('later', '2026-12-24').owed.length, 1, '이레가 지나면 다시 말한다'); assert.deepEqual(skip('got').unpaid, []); assert.equal(skip('later', '2026-12-27').unpaid.length, 1, '미루신 돈도 들어올 돈이다');
  // 매출 관리가 이미 알려 드리는 같은 금액은 말하지 않는다
  assert.deepEqual(of({}, {money: {owed: [{id: 'd1', name: '달빛 제품 촬영', g: 550000, due: '2026-12-10'}]}}).owed, []); assert.equal(of({}, {money: {owed: [{id: 'd1', name: '다른 일', g: 540000, due: ''}]}}).owed.length, 1);
});

test('못 받은 돈: 매출 관리에 적어 두신 받을 돈은 상대도 금액도 같을 때만 같은 돈이고, 적으신 한 건에 한 장씩이다', () => {
  const [SUN, ROOM, LAW] = [who('sun', 4, '달빛기획', '이가상'), who('room', 5, '스튜디오101', '박가상'), who('law', 6, '세무법인 가온', '한가상')], DUOS = who('duos', 7, '새론디자인', '유가상'), whos = {who: [...WHOS, SUN, ROOM, LAW, DUOS, who('duo', 8, '새론 주식회사', '정가상')]}, on = (id, w, due = '2026-12-10', g = 550000) => ({...bill(id, w, '2026-12-01', g, {due}), sent: {on: '2026-12-02', at: ms('2026-12-02'), no: w.no, claim: '02'}}), one = [on('1', MOON)], both = [...one, on('2', STAR)], pair = [...one, on('3', MOON, '2026-12-21')];
  const of = (bills, owed) => { const f = F.find(book([bank('2026-12-01', '2026-12-23')], {things: {...whos, bill: bills}, money: {owed: owed.map(([name, g, due = '2026-12-10', sale = g]) => ({name, g, due, sale}))}})), ids = f.owed.flatMap(o => o.list.map(x => x.id)).sort(); assert.deepEqual(f.unpaid.map(x => x.id).sort(), ids, '통장 앞일이 받는 것도 같다'); return ids.map(id => id.slice(5)); };
  for (const [why, bills, owed, want] of [
    ['같은 거래처의 같은 돈이다', one, [['달빛 제품 촬영', 550000]], []], ['대표자의 이름으로 적으셨다', one, [['홍길동 촬영', 550000]], []],
    ['금액만 같은 다른 거래처의 돈이다', one, [['은빛 행사 촬영', 550000]], ['1']], ['누구의 돈인지 적지 않으셨다', one, [['10월 본식', 550000]], ['1']],
    ['같은 금액의 두 곳 가운데 한 곳만 적으셨다', both, [['별빛기획 행사', 550000]], ['1']],
    ['한 거래처의 두 장 가운데 한 건만 적으셨다. 받을 날이 가까운 장이 그 돈이다', pair, [['달빛 12월분', 550000, '2026-12-20']], ['1']],
    ['두 장을 저마다 적으셨다', pair, [['달빛 11월분', 550000], ['달빛 12월분', 550000, '2026-12-21']], []], ['두 장을 한 건으로 적으셨다', pair, [['달빛 두 달 치', 1100000]], []],
    ['일부를 현금으로 받으셨다고 적으셨다. 그 한 장만이다', pair, [['달빛 촬영', 350000, '2026-12-21', 550000]], ['1']], ['두 장을 한 건으로 적으시고 일부를 받으셨다', pair, [['달빛 두 달 치', 800000, '2026-12-10', 1100000]], []],
    ['한 달 일을 모아 한 장으로 끊으셨다', one, [['달빛 촬영', 330000], ['달빛 편집', 220000]], []], ['모은 금액이 장과 다르다', one, [['달빛 촬영', 330000], ['달빛 편집', 110000]], ['1']], ['제 금액의 장이 있는 건은 모은 것에 넣지 않는다', [...one, on('9', MOON, '2026-12-10', 330000)], [['달빛 촬영', 330000], ['달빛 편집', 220000]], ['1']],
    ['두 장을 묶어 적으신 건이 앞에 있어도, 한 장씩 적으신 것부터 맞춘다', [...pair, on('8', MOON, '2026-12-10', 330000)], [['달빛 가을 묶음', 1100000], ['달빛 12월 촬영', 330000]], []],
    ['남은 돈만 같은 장보다 처음 금액이 같은 장이 먼저다', [...one, on('9', MOON, '2026-12-10', 350000)], [['달빛 촬영', 350000, '2026-12-10', 550000]], ['9']],
    ['달을 먼저 적으셨다', one, [['12월 달빛 촬영', 550000]], []], ['관리번호에는 빈칸을 못 쓴다', pair, [['달빛-12월-촬영', 550000], ['12월_달빛.편집', 550000]], []], ['상호를 줄여 적으신 것이 앞에 있어도, 그대로 적으신 것부터 맞춘다', [...one, on('4', SUN)], [['달빛 촬영', 550000], ['달빛상사 촬영', 550000]], []],
    ['번호가 다른 지점이다', [on('5', ROOM)], [['스튜디오202 촬영', 550000]], ['5']], ['그 지점이다', [on('5', ROOM)], [['스튜디오 101 촬영', 550000]], []], ['이름의 끝이 같은 다른 곳이다', [on('5', ROOM)], [['은빛스튜디오-촬영', 550000]], ['5']], ['지점의 번호 뒤에 달을 적으셨다', [on('5', ROOM)], [['스튜디오101_12월_촬영', 550000]], []], ['두 낱말인 상호를 이어 적으셨다', [on('6', LAW)], [['12월_세무법인-가온.촬영', 550000]], []], ['그 이름 그대로인 거래처가 따로 있다', [on('7', DUOS)], [['새론-촬영', 550000]], ['7']], ['앞머리만 적으셨고 그 이름의 다른 거래처는 없다', [on('7', DUOS)], [['새론디-촬영', 550000]], []], ['법인의 종류만 같은 다른 곳이다', [on('6', LAW)], [['세무법인-나래-촬영', 550000]], ['6']],
  ]) assert.deepEqual(of(bills, owed), want, why);
  // 매출 관리에서 얼마인지 확인하셔야 하는 건은 거기서 말한다. 「오늘」에 같은 일을 두 줄로 세우지 않을 뿐, 통장 앞일에는 이 장으로 센다
  const see = (money, bills = pair) => { const f = F.find(book([bank('2026-12-01', '2026-12-23')], {things: {...whos, bill: bills}, money})); return [f.owed.map(o => [o.left, o.list.map(x => x.id)]), f.unpaid.map(x => x.id)]; }, note = {name: '달빛 11월분', g: 550000, due: '2026-12-10', sale: 550000};
  assert.deepEqual(see({owed: [], doubt: [note]}), [[[550000, ['bill:3']]], ['bill:1', 'bill:3']]);
  // 매출 관리가 읽지 못한 파일부터 알리느라 받을 돈을 말하지 못하는 동안에는 여기서 모두 말한다. 통장 앞일은 그대로 한 번만 센다
  assert.deepEqual([see({owed: [note]}), see({owed: [note], lost: true})], [[[[550000, ['bill:3']]], ['bill:3']], [[[1100000, ['bill:1', 'bill:3']]], ['bill:3']]]);
  // 같은 일인지 모르는 것은 「오늘」에 두 줄로 두고, 통장 앞일에서만 한 번 센다. 두 거래처의 이름과 금액에 다 맞거나, 하신 때보다 앞서 끊은 장이다. 끊은 날은 모두 12월 1일이다
  const shown = (more, bills = one) => { const [o, u] = see({owed: [{...note, name: '달빛 촬영', ...more}]}, bills); return [o.length, u.length]; }, two = [...one, on('4', SUN)];
  assert.deepEqual([shown({}, two), shown({due: '2026-12-21'}, [...one, on('4', SUN, '2026-12-21')]), shown({on: '2026-11-03'}), shown({on: '2026-12-20'}), shown({on: '2026-10-31'}), shown({name: '달빛 11월 촬영'}), shown({name: '달빛 10월 촬영'}), shown({name: '1월_달빛_촬영', on: '2026-12-01'})], [[2, 1], [1, 1], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [1, 0]]);
  // 두 달 넘게 앞서 끊었거나 반년이 지나 끊은 장은 다른 일이라, 통장 앞일에서도 따로 센다
  assert.deepEqual([shown({name: '2월_달빛_촬영', on: '2026-12-01'}), shown({name: '달빛 촬영', on: '2027-02-01'}), shown({name: '달빛 촬영', on: '2026-05-01'})], [[1, 1], [1, 1], [1, 1]]);
  // 같은 달의 같은 금액이면 아직 줄이 설 때가 아닌 장부터 그 건의 것으로 본다. 기한이 지난 장의 줄은 남는다
  const soon = [bill('5', MOON, '2026-12-01', 550000, {due: '2026-12-10'}), bill('6', MOON, '2026-12-20', 550000, {})].map(x => ({...x, sent: {on: x.date, at: ms(x.date), no: MOON.no, claim: '02'}})), kept = F.find(book([bank('2026-12-01', '2026-12-23')], {things: {...whos, bill: soon}, money: {owed: [{...note, name: '달빛 촬영', on: '2026-12-02', due: '2027-01-15'}]}}));
  assert.deepEqual([kept.owed.flatMap(o => o.list.map(x => x.id)), kept.unpaid.map(x => x.id)], [['bill:5'], ['bill:5']]);
  // 그 금액으로 끊은 장이 또 있는 곳이면, 다음 달 10일을 넘겨 끊은 장은 다른 달의 일일 수 있다. 다 받은 달의 건을 매출 관리에서 지우지 않으셨어도 이달 장의 줄은 그대로다. 받기로 한 날이 이달 장과 같으면 이달의 일이다
  const got = date => ({...bill('g' + date, MOON, date, 550000, {}), sent: {on: date, at: ms(date), no: MOON.no, claim: '01'}}), often = [got('2026-08-03'), ...one], last = [got('2026-11-05'), ...one];
  assert.deepEqual([shown({on: '2026-10-31'}, often), shown({name: '달빛 10월 촬영'}, often), shown({on: '2026-11-03'}, often), shown({on: '2026-11-03', due: '2026-11-30'}, last), shown({name: '달빛 11월 촬영', due: '2026-11-30'}, last), shown({on: '2026-11-03'}, last), shown({on: '2026-12-01'}, last)], [[1, 0], [1, 0], [0, 0], [1, 0], [1, 0], [0, 0], [0, 0]]);
  // 받을 돈으로 적으신 것과 얼마인지 확인하셔야 하는 것을 모아 한 장으로 끊었다. 「오늘」에는 매출 관리가 둘 다 말하고, 통장 앞일에는 확인하실 몫만 이 장으로 센다
  const each = (name, g) => ({name, g, sale: g, on: '2026-12-01', due: '2026-12-10'}), blend = (owed, doubt) => { const f = F.find(book([bank('2026-12-01', '2026-12-23')], {things: {...whos, bill: one}, money: {owed, doubt}})); return [f.owed.length, f.unpaid.map(x => [x.g, x.full])]; };
  assert.deepEqual([blend([each('달빛-촬영', 330000)], [each('달빛-편집', 220000)]), blend([each('달빛-촬영', 110000)], [each('달빛-편집', 440000)]), blend([], [each('달빛-촬영', 330000), each('달빛-편집', 220000)]), blend([each('달빛-촬영', 330000), each('달빛-편집', 220000)], [])], [[0, [[220000, 550000]]], [0, [[440000, 550000]]], [0, [[550000, 550000]]], [0, []]]);
  // 화면이 가게 업무에 적으신 것과 견줄 때 함께 볼 장. 다 받았거나 매출 관리의 건과 이어진 것이고, 못 받은 장이 남은 거래처의 것이거나 그 장과 금액이 같은 것만 준다
  const cleared = (money, bills) => F.find(book([bank('2026-12-01', '2026-12-23')], {things: {...whos, bill: bills}, money})).cleared.map(x => [x.names[0], x.date, x.full]), eleven = ['(주)달빛상사', '2026-11-05', 550000], first = ['(주)달빛상사', '2026-12-01', 550000];
  assert.deepEqual([cleared({owed: []}, last), cleared({owed: [{...note, on: '2026-12-01'}]}, [...last, on('3', MOON, '2026-12-21')]), cleared({owed: [{...note, on: '2026-12-01'}], lost: true}, [...last, on('3', MOON, '2026-12-21')]), cleared({owed: [{...note, on: '2026-12-01'}]}, last)], [[eleven], [eleven, first], [eleven, first], [first]]);
  // 「오늘」에서 내린 장에는 어느 건과 맞아 내렸는지(tied)를 적는다. 화면은 그 장과 그 건을 다시 짝짓지 않는다. 매출 관리가 받을 돈을 말하지 못하는 동안에는 내린 것이 아니다
  const ties = (more, bills) => F.find(book([bank('2026-12-01', '2026-12-23')], {things: {...whos, bill: bills}, money: {owed: [{...note, on: '2026-12-01'}], ...more}})).cleared.map(x => [x.id, x.left, x.tied]);
  // 이름의 머리가 같은 곳(달빛기획)의 다 받은 장은 금액이 달라도 준다. 「달빛 촬영」이라고 적고 일부를 받으신 건은, 처음 금액이 같은 그 장의 것일 수 있다. 얼마인지 확인하셔야 하는 건과 이은 장은 통장 앞일에 남고, 거기에도 tied를 적는다
  assert.deepEqual([ties({owed: []}, [...one, {...on('4', SUN, '2026-12-10', 330000), sent: {on: '2026-12-02', at: ms('2026-12-02'), no: SUN.no, claim: '01'}}]).map(v => v[0]), F.find(book([bank('2026-12-01', '2026-12-23')], {things: {...whos, bill: both}, money: {owed: [], doubt: [{...note, on: '2026-12-01'}]}})).unpaid.map(x => [x.id, x.tied])], [['bill:4'], [['bill:1', [note.name]], ['bill:2', []]]]);
  assert.deepEqual([ties({}, both), ties({lost: true}, both), ties({}, [...last, on('2', STAR)]), ties({}, [...one, on('9', STAR, '2026-12-10', 330000)])], [[['bill:1', 550000, [note.name]]], [['bill:1', 550000, []]], [['bill:g2026-11-05', 0, []], ['bill:1', 550000, [note.name]]], [['bill:1', 550000, [note.name]]]]);
});

test('장부의 판이 보일 것: 미루신 돈, 아직 때가 안 된 돈, 통장 자료가 모자라 모르는 돈, 홈택스 자료로 확인하지 못한 장을 나눠 준다', () => {
  const on = (id, w, date, g, due) => sent('2026-12-02', bill(id, w, date, g, {due})), bills = [on('1', MOON, '2026-12-01', 550000, '2026-12-10'), on('2', STAR, '2026-12-01', 330000, '2026-12-11'), on('3', SILVER, '2026-12-01', 110000, '2026-12-23'), on('4', SILVER, '2026-12-02', 220000, '2027-01-31')];
  const of = ({skip = [], paid = [], more = [], io: rows} = {}) => F.find(book([bank('2026-12-01', '2026-12-20', paid), ...(rows ? [invoices(...rows)] : [])], {things: {...whos, bill: [...bills, ...more], skip}})), firms = l => l.map(o => [o.name, o.left, o.until]), later = (id, until = '2026-12-27') => ({id: 'bill:' + id, state: 'later', at: '2026-12-20', until, parts: []});
  const f = of(); assert.deepEqual([firms(f.owed), f.later, f.soon, f.blind], [[['(주)달빛상사', 550000, ''], ['별빛기획(주)', 330000, '']], [], {n: 1, g: 220000}, {n: 1, g: 110000}]);
  // 미루신 것은 때가 될 때까지 따로 서고, 그만 알리시거나 받으신 것은 어디에도 없다. 넷을 더하면 들어올 돈과 같다
  const all = v => v.owed.concat(v.later).reduce((n, o) => n + o.left, v.soon.g + v.blind.g), due = v => v.unpaid.reduce((n, x) => n + x.g, 0), wait = of({skip: [later('1')]}); assert.deepEqual([firms(wait.owed), firms(wait.later)], [[['별빛기획(주)', 330000, '']], [['(주)달빛상사', 550000, '2026-12-27']]]); assert.deepEqual([all(f), all(wait), due(f), due(wait)], [1210000, 1210000, 1210000, 1210000]);
  assert.deepEqual(firms(of({skip: [later('1', '2026-12-24')]}).later), []); for (const state of ['got', 'stop']) { const v = of({skip: [{...later('1'), state, until: undefined}]}); assert.deepEqual([firms(v.owed), v.later, all(v)], [[['별빛기획(주)', 330000, '']], [], 660000], state); }
  // 때가 안 된 것과 모르는 것을 미루셨어도 그 수에 그대로 남는다
  const skip = of({skip: [later('3'), later('4')]}); assert.deepEqual([skip.soon, skip.blind, skip.later], [f.soon, f.blind, []]);
  // 한 거래처의 것을 하나만 미루셨으면 둘로 나뉘어 선다. 저마다 다른 표를 받아 그 줄만 받으신 것으로 적는다
  const two = of({more: [on('5', MOON, '2026-12-02', 770000, '2026-12-14')], skip: [later('1')]}); assert.deepEqual([firms(two.owed), firms(two.later)], [[['별빛기획(주)', 330000, ''], ['(주)달빛상사', 770000, '']], [['(주)달빛상사', 550000, '2026-12-27']]]); assert.equal(two.owed[1].key, two.later[0].key); assert.notEqual(two.owed[1].mark, two.later[0].mark);
  // 일부만 들어왔으면 남은 만큼만 센다
  assert.deepEqual([firms(of({paid: [['2026-12-05', '별빛기획', 100000]]}).owed)[1], of({paid: [['2026-12-05', '은빛스튜디오', 50000]]}).blind], [['별빛기획(주)', 230000, ''], {n: 1, g: 60000}]);
  // 끊었다고 하신 장은 홈택스 자료로 확인되면 내려가고, 그 자료에 없는 것은 없다고 여쭙는 쪽으로 옮긴다
  assert.deepEqual(f.sent.map(x => [x.id, x.name, x.date, x.g, x.on, x.sure]).slice(0, 2), [['4', '은빛스튜디오', '2026-12-02', 220000, '2026-12-02', false], ['3', '은빛스튜디오', '2026-12-01', 110000, '2026-12-02', false]]); const seen = of({io: [io(SILVER, '2026-12-02', 220000)]}); assert.deepEqual([seen.sent, seen.miss.map(x => x.id)], [[], ['1', '2', '3']]); const nov = of({io: [io(SILVER, '2026-11-20', 990000)]}); assert.deepEqual([nov.sent.length, nov.miss], [4, []], '그달의 자료가 아니면 그대로 둔다'); assert.deepEqual(of({more: [{...on('6', MOON, '2026-12-02', 990000, ''), sure: '2026-12-20'}]}).sent.find(x => x.id === '6').sure, true);
});

test('받으셨다고 하신 장은 뒤에 온 돈을 가져가지 않고, 그때까지 들어와 있던 돈은 그대로 그 장의 것이다', () => {
  // 9월 장은 현금으로 받으셔서 「받았어요」를 누르셨다. 뒤에 온 돈은 10월 장의 돈이다
  const t = invoices(io(MOON, '2026-09-07', 550000), io(MOON, '2026-10-05', 550000)), of = (list, skip) => F.find(book([t, bank('2026-09-01', '2026-12-20', list)], {things: {...whos, skip}})), late = [['2026-11-20', '달빛상사', 300000], ['2026-11-25', '달빛상사', 250000]], first = of([], []).owed[0].list[0].id;
  assert.deepEqual(of(late, []).owed.map(o => o.list.map(x => x.date)), [['2026-10-05']]); assert.deepEqual(of(late, [{id: first, state: 'got', at: '2026-10-10', parts: []}]).owed, []);
  // 30만 원을 먼저 받고 나머지는 현금으로 받으셨다. 그 30만 원이 10월 장의 돈이 되지는 않는다
  const some = [['2026-09-20', '달빛상사', 300000]], b = book([t, bank('2026-09-01', '2026-12-20', some)]), done = {id: first, state: 'got', at: '2026-10-10', parts: [{id: idOf(b, 300000), g: 300000}]}; assert.deepEqual(of(some, [done]).owed.map(o => [o.left, o.list[0].date]), [[550000, '2026-10-05']]); assert.deepEqual(of(some, [done]).firms, []);
  assert.deepEqual(of([...some, ...late], [done]).owed, []);
  // 한 대표자가 두 회사의 거래처다. 한쪽을 받으셨다고 하셔도 다른 쪽을 갑자기 못 받았다고 하지 않는다
  const TWIN = {...STAR, boss: MOON.boss}, pair = {who: [MOON, TWIN]}, both = skip => F.find(book([invoices(io(MOON, '2026-10-05', 1000000), io(TWIN, '2026-10-06', 400000)), bank('2026-10-01', '2026-12-20', [['2026-10-20', '홍길동', 500000]])], {things: {...pair, skip}, say: biz})).owed, [o] = both([]);
  assert.deepEqual(F.find(book([invoices(io(MOON, '2026-10-05', 1000000), io(TWIN, '2026-10-06', 400000)), bank('2026-10-01', '2026-12-20', [['2026-10-20', '홍길동', 500000]])], {things: pair, say: biz})).parts.map(p => p.g), [500000], '두 거래처에 닿은 돈이어도 장부에 넘기는 몫은 들어온 만큼이다');
  assert.deepEqual([o.name, o.left, both([]).length], ['(주)달빛상사', 500000, 1]); assert.deepEqual(both([{id: o.list[0].id, state: 'got', at: '2026-12-24', parts: o.list[0].parts.map(p => ({id: p.id, g: p.g}))}]), []);
  // 받으셨다고 하신 장과 같은 금액이 뒤늦게 통장에 보이고 달리 갈 곳이 없으면, 세금계산서가 없는 돈이라고 하지 않는다
  const only = F.find(book([invoices(io(MOON, '2026-09-07', 550000)), bank('2026-09-01', '2026-12-20', [['2026-10-12', '달빛상사', 550000]])], {things: {...whos, skip: [{id: first, state: 'got', at: '2026-10-10', parts: []}]}})); assert.deepEqual([only.firms, only.owed], [[], []]);
});

test('회사가 보낸 돈인데 세금계산서가 없으면 끊을 기한과 함께 알린다', () => {
  const of = (list, more = {}) => F.find(book([bank('2026-11-01', '2026-12-23', list), ...(more.tables || [])], more)).firms.map(x => [x.name, x.g, x.by, x.late, x.who, x.sure]);
  assert.deepEqual(of([['2026-11-12', '새빛기획(주)', 330000]]), [['새빛기획(주)', 330000, '2026-12-10', 1, '', false]]); assert.deepEqual(of([['2026-12-12', '새빛기획(주)', 330000]]), [], '끊을 기한이 있는 달이 되기 전에는 기다린다');
  const late = [['2026-12-12', '새빛기획(주)', 330000]], since = day => ({tables: [invoices(io(STAR, day, 110000), io(STAR, '2026-12-14', 110000))]}); assert.deepEqual(of(late, since('2026-10-05')), [['새빛기획(주)', 330000, '2027-01-11', 0, '', true]], '그달과 앞 두 달의 홈택스 자료에 없으면 바로 알린다'); assert.deepEqual(of(late, since('2026-11-05')), [], '10월에 끊은 세금계산서의 돈일 수 있다');
  // 끊을 기한이 지난 뒤에 넣으신 앞 두 달의 자료는 돈이 들어오기 전에 넣으셨어도 다 온 것이다. 돈이 들어온 달은 그 뒤에 넣으셔야 한다
  const months = put => of(late, {tables: ['2026-10-05', '2026-11-05', '2026-12-14'].map(d => invoices(io(STAR, d, 110000))), put: ['', ...put]}).length; assert.deepEqual([months(['2026-12-11', '2026-12-11', '2026-12-20']), months(['2026-11-11', '2026-12-10', '2026-12-20']), months(['2026-11-10', '2026-12-11', '2026-12-20']), months(['2026-12-11', '2026-12-11', '2026-12-12'])], [1, 0, 0, 0]);
  assert.deepEqual(of(late, {tables: ['2026-10-05', '2026-12-10'].map(d => invoices(io(STAR, d, 110000), io(STAR, d < '2026-11' ? '2026-11-05' : '2026-12-11', 110000)))}), [], '돈이 들어온 날 앞까지만 담긴 자료일 수 있다');
  assert.deepEqual(of([['2026-11-05', '달빛상사(주)', 550000]], {tables: [invoices(io(STAR, '2026-11-03', 110000), io(STAR, '2026-12-01', 110000))]}).map(x => x[5]), [false], '자료가 시작되기 전에 끊은 것일 수 있으면 없다고 잘라 말하지 않는다'); assert.deepEqual(of([['2026-11-12', '성춘향', 330000]], {things: whos}), [['성춘향', 330000, '2026-12-10', 1, 'star', false]], '적어 두신 거래처의 대표자가 보낸 돈');
  assert.deepEqual(of([['2026-11-12', '박모씨', 330000]]), [], '사람이 보낸 돈'); assert.deepEqual(of([['2026-11-12', '만든은행', 330000], ['2026-11-13', '만든저축은행', 330000]]), [], '은행의 이름은 손님이 아니다');
  const money = bank('2026-11-01', '2026-12-23', [['2026-11-12', '별빛기획(주)', 330000]]), [{id}] = F.find(book([money], {things: whos})).firms, after = F.find(book([money], {things: {...whos, bill: [bill('1', STAR, '2026-11-12', 330000, {from: id, claim: '01'})]}})); assert.deepEqual([after.firms.length, after.wait.length, after.cash.now.length], [0, 1, 0], '적으신 뒤에는 끊을 세금계산서로만 선다');
  // 끊기 전에 먼저 들어온 돈이면 그 세금계산서는 영수로 끊는다
  const early = F.find(book([bank('2026-12-01', '2026-12-23', [['2026-12-12', '별빛기획', 330000]])], {things: {...whos, bill: [bill('1', STAR, '2026-12-20', 330000)]}})); assert.deepEqual([early.wait[0].claim, early.wait[0].said, early.wait[0].got, early.unpaid.length], ['01', '02', '2026-12-12', 0]);
  const two = F.find(book([bank('2026-12-01', '2026-12-23', [['2026-12-12', '별빛기획', 330000]])], {things: {...whos, bill: [bill('1', STAR, '2026-12-03', 330000), bill('2', STAR, '2026-12-10', 330000, {claim: '01', on: '2026-12-15'})]}})); assert.deepEqual([two.wait.map(x => x.got), two.unpaid.length], [['', '2026-12-12'], 1], '받으셨다고 적으신 장의 돈이 먼저다');
  // 장부가 다른 거래처의 것과 견주는 돈이면 들어올 돈으로도 받은 돈으로도 말하지 않는다
  const vague = F.find(book([invoices(io(MOON, '2026-12-01', 330000)), bank('2026-12-01', '2026-12-23', [['2026-12-12', '성춘향', 330000]])], {things: {...whos, bill: [bill('1', STAR, '2026-12-10', 330000)]}})); assert.deepEqual([vague.wait[0].claim, vague.wait[0].got, vague.unpaid.length], ['02', '', 0]);
});

test('받은 돈이 세금계산서와 딱 맞지 않아도 한 번만 센다: 영수로 끊은 것, 자료에 없는 것, 더 보낸 돈, 한 장만 이어 적은 돈', () => {
  const of = (list, bills, {tables = [], ...more} = {}) => F.find(book([bank('2026-10-01', '2026-12-20', list), ...tables], {...more, things: {...whos, bill: bills.map(x => sent('2026-11-05', x))}})), firms = f => f.firms.map(x => [x.name, x.g, x.whole]);
  const got = bill('a', MOON, '2026-10-05', 550000, {claim: '01'}), owes = bill('b', MOON, '2026-10-12', 550000), names = ['(주)달빛상사', '김달빛'];
  assert.deepEqual(firms(of([['2026-10-20', '달빛상사', 250000], ['2026-10-25', '달빛상사', 300000]], [got])), [], '받으셨다고 하신 것을 둘로 나눠 받으셨다');
  const lost = of([['2026-10-20', '달빛상사', 550000]], [owes], {tables: [invoices(io(STAR, '2026-10-02', 330000), io(STAR, '2026-10-30', 440000))], put: ['2026-12-01', '2026-12-01']}); assert.deepEqual([lost.miss.length, firms(lost)], [1, []], '홈택스 자료에 없다고 여쭙는 것의 돈');
  const part = of([['2026-10-20', '달빛상사', 300000]], [owes], {tables: [invoices(io(STAR, '2026-10-02', 330000), io(STAR, '2026-10-30', 440000))], put: ['2026-12-01', '2026-12-01']}); assert.deepEqual([part.miss.length, firms(part)], [1, []], '나눠 온 돈도 그렇다');
  // 그 가운데 장부가 이미 입금을 붙인 장은 다 받은 것이다. 뒤에 온 같은 금액은 세금계산서가 없는 돈이다
  const again = of([['2026-10-20', '달빛상사', 550000], ['2026-11-20', '달빛상사', 550000]], [owes], {tables: [invoices(io(STAR, '2026-10-02', 330000), io(STAR, '2026-10-30', 440000))], put: ['2026-12-01', '2026-12-01'], say: biz}); assert.deepEqual([again.miss.length, again.firms.map(x => [x.date, x.g]), again.parts], [1, [['2026-11-20', 550000]], []]);
  // 더 보내신 돈은 10만 원부터 세금계산서가 없는 돈이다
  assert.deepEqual(firms(of([['2026-11-20', '달빛상사', 2000000]], [owes])), [['달빛상사', 1450000, 2000000]]); assert.deepEqual(firms(of([['2026-11-20', '달빛상사', 649999]], [owes])), []); assert.deepEqual(firms(of([['2026-11-20', '달빛상사', 650000]], [owes])), [['달빛상사', 100000, 650000]]);
  // 못 받은 것에 먼저 맞춘다. 이미 보낸 분께 여쭙지 않는다
  assert.deepEqual(of([['2026-10-20', '달빛상사', 550000]], [got, owes]).owed, []);
  for (const name of names) {
    const one = [['2026-11-20', name, 1100000]], id = idOf(book([bank('2026-10-01', '2026-12-20', one)]), 1100000), a = {...got, from: id}, open = {...owes, from: id};
    for (const l of [[a, owes], [open, {...got, claim: '02'}]]) { const f = of(one, l); assert.deepEqual([f.owed, f.firms, f.cash.now], [[], [], []], name + ' 두 장 값을 한 번에 보냈다'); assert.deepEqual(f.parts.map(p => p.g), [550000, 550000]); }
    const f = of(one, [a]); assert.deepEqual(f.firms.map(x => [x.g, x.whole, x.who]), [[550000, 1100000, 'moon']], name + ' 한 장만 적으셨으면 남은 돈을 말한다'); assert.deepEqual(f.parts.map(p => [p.id, p.to, p.g]), [[id, 'bill:a', 550000]]);
  }
  // 한 입금을 두 장에 이으셨으면 적으신 차례로 쓴다. 장부가 그 입금을 금액이 같은 한 장에 붙여 두었어도, 날짜의 차례가 거꾸로여도 그렇다
  const whole = [['2026-11-20', '달빛상사', 330000]], both = idOf(book([bank('2026-10-01', '2026-12-20', whole)]), 330000); for (const [p, q] of [['2026-10-05', '2026-10-12'], ['2026-10-12', '2026-10-05']]) assert.deepEqual(of(whole, [bill('x', MOON, p, 110000, {from: both, made: 1}), bill('y', MOON, q, 330000, {from: both, made: 2})]).owed.map(o => o.list.map(x => [x.id, x.left])), [[['bill:y', 110000]]]);
  // 그 돈으로 받은 것과 못 받은 것이 같은 금액이어도, 이어 적으신 쪽의 돈이다
  const one = [['2026-10-20', '달빛상사', 550000]], id = idOf(book([bank('2026-10-01', '2026-12-20', one)]), 550000); assert.deepEqual(of(one, [{...got, from: id}, owes]).owed.map(o => [o.left, o.list[0].date]), [[550000, '2026-10-12']]);
  // 장부가 그 돈을 이으신 장에 붙였으면 다 쓴 돈이다. 같은 거래처의 다른 장에 한 번 더 쓰지 않고, 그 장을 취소하셨으면 다른 장의 돈이 된다
  const less = bill('c', MOON, '2026-10-12', 330000); assert.deepEqual(of(one, [{...got, from: id}, less]).owed.map(o => o.left), [330000]); assert.deepEqual(of(one, [{...got, from: id}, less], {tables: [invoices(io(MOON, '2026-10-06', -550000))], put: ['', '2026-10-30']}).owed, []);
  const none = of(one, [{...owes, from: id}], {tables: [invoices(io(STAR, '2026-10-02', 330000), io(MOON, '2026-10-13', 330000), io(STAR, '2026-10-30', 440000))], put: ['2026-12-01', '2026-12-01']}); assert.deepEqual([none.miss.length, none.owed.filter(o => o.name === MOON.name).map(o => o.left)], [1, [330000]], '홈택스 자료에 없다고 여쭙는 장에 붙은 돈도 다 쓴 돈이다');
  // 한 번에 온 돈을 두 거래처의 장에 이으셨으면 먼저 적으신 쪽부터다. 한쪽을 끊으셨다고 다른 쪽의 남은 돈이 바뀌지 않는다
  const lump = [['2026-10-20', '새빛홀딩스(주)', 700000]], by = idOf(book([bank('2026-10-01', '2026-12-20', lump)]), 700000), ab = [bill('a', MOON, '2026-10-05', 550000, {from: by, made: 1}), bill('b', STAR, '2026-10-12', 550000, {from: by, made: 2})], owedB = l => F.find(book([bank('2026-10-01', '2026-12-20', lump)], {things: {...whos, bill: l}})).owed.filter(o => o.name === STAR.name).map(o => o.left);
  assert.deepEqual([owedB([ab[0], sent('2026-10-13', ab[1])]), owedB(ab.map(x => sent('2026-10-13', x)))], [[400000], [400000]]);
  // 다른 회사가 대신 보낸 돈도 이어 적으셨으면 그 세금계산서의 돈이다. 같은 매출인지 장부가 여쭙는 동안에도 그렇고, 따로 판 것이라고 하시면 다시 센다
  const other = [['2026-10-20', '새빛홀딩스(주)', 550000]], pay = idOf(book([bank('2026-10-01', '2026-12-20', other)]), 550000), asked = v => { const b = book([bank('2026-10-01', '2026-12-20', other)], {say: e => (e.ask === 'dup' ? v : biz(e)), things: {...whos, bill: [sent('2026-11-05', {...owes, from: pay})]}}), f = F.find(b); return [b.entries.find(e => e.id === pay)?.ask, f.owed.map(o => o.left), f.parts.map(p => [p.id, p.to, p.g])]; };
  assert.deepEqual(asked(''), ['dup', [], [[pay, 'bill:b', 550000]]]); assert.deepEqual(asked('same'), ['dup', [], [[pay, 'bill:b', 550000]]]); assert.deepEqual(asked('other'), ['dup', [550000], []]);
  const gift = [['2026-10-20', '새빛홀딩스(주)', 700000]], paid = idOf(book([bank('2026-10-01', '2026-12-20', gift)]), 700000), kind = cat => F.find(book([bank('2026-10-01', '2026-12-20', gift)], {say: biz, cats: {[paid]: cat}, things: {...whos, bill: [sent('2026-11-05', {...owes, from: paid})]}})).owed.map(o => o.left); assert.deepEqual([kind('매출'), kind('지원금')], [[], [550000]], '지원금이라고 바로잡으신 돈은 이어 적으셨어도 세금계산서의 돈이 아니다');
  // 장부가 여쭙는 돈이어도 이으신 몫을 뺀 나머지만 그 거래처의 다른 장에 쓰고, 두 장에 이으셨어도 들어온 만큼만 쓴다
  const big = g => [['2026-10-20', '새빛홀딩스(주)', g]], twin = g => invoices(io(SILVER, '2026-10-19', g)), paidBy = (g, bills) => { const t = [twin(g), bank('2026-10-01', '2026-12-20', big(g))], from = idOf(book(t), g), b = book(t, {put: ['2026-10-30'], things: {...whos, bill: bills(from).map(x => sent('2026-11-05', x))}, say: biz}); return [b.entries.find(e => e.id === from)?.ask, F.find(b).owed.filter(o => o.name === MOON.name).map(o => o.left), F.find(b).firms.length]; }, half = {...got, claim: '02'};
  assert.deepEqual(paidBy(1100000, from => [{...half, from}, owes]), ['dup', [], 0]); assert.deepEqual(paidBy(700000, from => [{...half, from}, {...owes, from}]), ['dup', [400000], 0]);
  const pair = [['2026-10-20', '새빛홀딩스(주)', 550000]], src = idOf(book([bank('2026-10-01', '2026-12-20', pair)]), 550000), ask = book([bank('2026-10-01', '2026-12-20', pair)], {things: {...whos, bill: [bill('a', MOON, '2026-10-05', 220000, {from: src, made: 1}), {...owes, from: src, made: 2}].map(x => sent('2026-11-05', x))}}); assert.deepEqual([ask.entries.find(e => e.id === src).twin, F.find(ask).owed.map(o => o.list.map(x => [x.id, x.left]))], ['bill:b', [[['bill:b', 220000]]]], '두 장에 이으셨고 장부가 그 가운데 뒤의 것과 견주고 있어도 적으신 차례로 쓴다');
  // 아직 끊지 않으신 것은 장부에 선 매출이 아니라 몫을 넘기지 않는다
  const wait = F.find(book([bank('2026-10-01', '2026-12-20', one)], {things: {...whos, bill: [{...got, from: id}]}})); assert.deepEqual([wait.parts, wait.wait[0].got, wait.firms], [[], '2026-10-20', []]);
});

test('현금영수증: 사람이 보낸 10만 원부터, 받은 날부터 닷새 안에 끊으라고 알린다', () => {
  const of = (list, {tables = [], ...more} = {}) => F.find(book([bank('2026-10-01', '2026-12-24', list), ...tables], more)).cash, names = c => c.now.map(x => x.name), slip = day => [H.cashes([[day + ' 10:00:00', 150000, 'c1', '승인거래']])];
  const c = of([['2026-12-21', '이영희', 150000]]); assert.deepEqual([c.must, c.word], ['guess', '사진과 영상 촬영']); assert.deepEqual(c.now.map(({id, ...x}) => x), [{name: '이영희', date: '2026-12-21', g: 150000, by: '2026-12-26', half: '2026-12-31', open: true}]);
  assert.deepEqual(names(of([['2026-12-21', '이영희', 100000], ['2026-12-21', '최모씨', 99999]])), ['이영희'], '10만 원부터'); assert.deepEqual(names(of([['2026-12-14', '이영희', 150000]])), ['이영희'], '열흘째까지'); assert.deepEqual(names(of([['2026-12-13', '이영희', 150000]])), []);
  // 다른 자료에 있는 매출은 말하지 않는다
  assert.deepEqual(names(of([['2026-12-21', '이영희', 150000]], {tables: slip('2026-12-21')})), [], '현금영수증'); assert.deepEqual(names(of([['2026-12-15', '이영희', 150000]], {say: biz, tables: slip('2026-12-23')})), [], '여드레 뒤에 끊은 현금영수증');
  assert.equal(names(of([['2026-12-21', '이영희', 150000], ['2026-12-21', '최모씨', 150000]], {say: e => (e.ask === 'in' ? 'biz' : e.ask === 'dup' ? 'same' : ''), tables: slip('2026-12-21')})).length, 1, '같은 금액이 둘이면 현금영수증 한 장으로 하나만 지운다');
  assert.deepEqual(names(of([['2026-12-21', '만든카드', 150000], ['2026-12-21', '홍길동', 150000]], {things: whos})), [], '카드사의 입금과 거래처의 돈'); assert.deepEqual(names(of([['2026-12-21', '이영희', 150000]], {say: e => (e.ask === 'in' ? 'own' : '')})), [], '개인 돈이라고 하신 것'); assert.deepEqual(names(of([['2026-12-21', '김가상', 150000]])), [], '사장님 이름의 입금');
  assert.deepEqual(names(of([['2026-12-21', '이영희', 150000], ['2026-12-22', '이영희', -150000]])), [], '그대로 돌려 드린 돈'); assert.equal(names(of([['2026-12-21', '이영희', 150000], ['2026-12-22', '이영희', 150000], ['2026-12-23', '이영희', -150000]])).length, 1);
  const twice = [['2026-12-20', '이영희', 150000], ['2026-12-21', '이영희', 150000], ['2026-12-22', '이영희', -150000]], ids = book([bank('2026-10-01', '2026-12-24', twice)]).entries.filter(e => e.g === 150000 && e.raws[0].dir === 'in').map(e => [e.date, e.id]), now = (day, as) => of(twice, day ? {things: {cash: [{id: ids.find(x => x[0] === day)[1], as, at: '2026-12-23', g: 150000}]}} : {}).now.map(x => x.date);
  assert.deepEqual(now(), ['2026-12-20'], '돌려 드린 돈은 바로 앞에 온 것이다'); for (const as of ['own', 'done']) assert.deepEqual([now('2026-12-20', as), now('2026-12-21', as)], [[], []], as + ': 하나를 돌려 드렸고 하나는 답하셨으니 남은 것이 없다');
  // 가까운 것끼리 이으면 하나가 남을 때는 바꾸어 이어 되도록 많이 잇는다. 11월 14일의 돈을 돌려 드린 것은 한 달 안의 12월 10일 것뿐이다
  const all = (rows, tables = [], more = {}) => { const {now: l, old} = F.find(book([bank('2026-10-01', '2026-12-24', rows), ...tables], {say: biz, ...more})).cash; return [...l, ...old.list].map(x => [x.date, x.name]); }; assert.deepEqual(all([['2026-11-14', '이영희', 150000], ['2026-12-08', '이영희', 150000], ['2026-12-10', '이영희', -150000], ['2026-12-20', '이영희', -150000]]), []);
  // 끊었다고 하신 돈을 돌려 드렸으면, 뒤에 온 현금영수증은 같은 금액을 보낸 다른 분의 것이다
  const back = [['2026-12-10', '이영희', 150000], ['2026-12-11', '박모씨', 150000], ['2026-12-15', '이영희', -150000]], done = book([bank('2026-10-01', '2026-12-24', back)]).entries.find(e => e.name === '이영희' && e.raws[0].dir === 'in').id, late = [H.cashes([['2026-12-20 10:00:00', 150000, 'c1', '승인거래']])], cash = [{id: done, as: 'done', at: '2026-12-20', g: 150000}]; assert.deepEqual(all(back, late, {things: {cash}}), []); assert.deepEqual(all(back.slice(0, 2), late, {things: {cash}}), [['2026-12-11', '박모씨']], '돌려 드리지 않으셨으면 그 돈의 것이다');
});

test('현금영수증 자료의 한 줄은 매출이 아니라고 하신 돈이 가져가지 않고, 이미 끊으신 돈도 나눠 보낸 값에 더한다', () => {
  const list = [['2026-12-15', '이영희', 150000], ['2026-12-15', '박모씨', 150000]], slips = (...l) => H.cashes(l.map(([day, g], i) => [day + ' 10:00:00', g, 'c' + i, '승인거래'])), of = (rows, tables, more = {}) => F.find(book([bank('2026-10-01', '2026-12-24', rows), ...tables], {say: biz, ...more})).cash.now.map(x => [x.name, x.g, x.whole]);
  // 여드레 뒤에 끊은 것이라 장부가 입금과 견주지 않는다
  const id = book([bank('2026-10-01', '2026-12-24', list)]).entries.find(e => e.name === '이영희').id, late = slips(['2026-12-23', 150000]); assert.deepEqual(of(list, [late], {things: {cash: [{id, as: 'own', g: 150000}]}}), [], '이영희 님의 돈은 매출이 아니라고 하셨으니 그 현금영수증은 박모씨의 것이다'); assert.equal(of(list, [late]).length, 1);
  const owner = (as, at) => of(list, [late], {things: {cash: [{id, as, at, g: 150000}]}}).map(x => x[0]); assert.deepEqual([owner('done', '2026-12-23'), owner('done', '2026-12-24'), owner('done', '2026-12-18'), owner('pass', '2026-12-23')], [['박모씨'], [], ['박모씨'], []], '끊으셨다고 하신 뒤에 온 그 무렵의 것은 그 돈의 것이다. 답하실 때 이미 있던 것과 넘기신 돈은 다른 분이 먼저다');
  // 장부가 그대로 돌려 드린 돈과 견주는 현금영수증이다. 돌려 드린 돈의 것일 수 없으니 같은 금액을 보낸 다른 분의 것이다
  const gone = [['2026-12-17', '이영희', 120000], ['2026-12-17', '정가람', 120000], ['2026-12-18', '이영희', -120000]], one = slips(['2026-12-18', 120000]), held = say => { const b = book([bank('2026-10-01', '2026-12-24', gone), one], {say}); return [b.entries.filter(e => e.ask === 'dup').map(e => e.name), F.find(b).cash.now.map(x => x.name)]; };
  assert.deepEqual(held(), [['이영희'], []]); assert.deepEqual(held(e => (e.ask === 'dup' ? 'same' : ''))[1], ['정가람'], '그 돈의 것이라고 답하셨으면 다른 분의 것이 아니다');
  // 여러 날 뒤에 끊으신 것은 가까운 날의 돈과 잇는다. 그러면 남는 돈이 있을 때만 먼 것과 바꾸어 되도록 많이 잇는다
  const far = (days, ...on) => { const {now, old} = F.find(book([bank('2026-10-01', '2026-12-24', days.map(([d, n]) => [d, n, 150000])), slips(...on.map(d => [d, 150000]))], {say: biz})).cash; return [...now, ...old.list].map(x => x.name); }; assert.deepEqual(far([['2026-12-14', '이영희'], ['2026-12-17', '박모씨']], '2026-12-23'), ['이영희']); assert.deepEqual(far([['2026-11-24', '이영희'], ['2026-12-15', '박모씨']], '2026-12-23', '2026-12-22'), []); assert.deepEqual(far([['2026-11-22', '이영희'], ['2026-12-15', '박모씨']], '2026-12-22', '2026-12-24'), [], '이영희 님의 것은 스무이튿날 것뿐이다');
  const paid = [['2026-12-15', '이영희', 100000], ['2026-12-20', '이영희', 50000]], first = book([bank('2026-10-01', '2026-12-24', paid)]).entries.find(e => e.g === 100000).id; assert.deepEqual(of(paid, [slips(['2026-12-15', 100000])], {things: {cash: [{id: first, as: 'own', at: '2026-12-22', g: 100000}]}}), [], '매출이 아니라고 하신 돈은 뒤에 현금영수증 자료가 와도 더하지 않는다');
  const two = [['2026-12-15', '이영희', 60000], ['2026-12-20', '이영희', 50000]]; assert.deepEqual(of(two, [slips(['2026-12-23', 60000])]), [['이영희', 50000, 110000]], '뒤늦게 끊으신 6만 원'); assert.deepEqual(of(two, []), [['이영희', 60000, 110000], ['이영희', 50000, 110000]]);
  const same = e => (e.ask === 'dup' ? 'same' : biz(e)); assert.deepEqual(of(two, [slips(['2026-12-15', 60000])], {say: same}), [['이영희', 50000, 110000]], '장부가 현금영수증과 이은 돈'); assert.deepEqual(of([['2026-12-15', '이영희', 40000], two[1]], [slips(['2026-12-15', 40000])], {say: same}), [], '더해도 10만 원에 못 미친다');
});

test('증빙이 없는 돈: 답하신 뒤에 남은 돈이 커졌으면 다시 여쭙고, 손수 적으신 대표자의 이름은 손님이 아니다', () => {
  // 33만 원 가운데 22만 원이 세금계산서의 돈일 때 11만 원을 넘기셨는데, 그 장을 지우셨다
  const pay = [['2026-11-20', '달빛상사', 330000]], of = (bills, cash = []) => F.find(book([bank('2026-11-01', '2026-12-22', pay)], {things: {...whos, bill: bills, cash}, say: biz})).firms.map(x => [x.g, x.whole]), one = [sent('2026-11-10', bill('1', MOON, '2026-11-09', 220000))], id = idOf(book([bank('2026-11-01', '2026-12-22', pay)]), 330000), pass = g => [{id, as: 'pass', g}];
  assert.deepEqual(of(one), [[110000, 330000]]); assert.deepEqual(of(one, pass(110000)), []); assert.deepEqual(of([], pass(110000)), [[330000, undefined]], '보지 못하신 22만 원이 더 있다'); assert.deepEqual(of(one, pass(330000)), []);
  const mine = (boss, name = '김가상') => F.find(book([bank('2026-10-01', '2026-12-24', [['2026-12-21', name, 150000]])], {owner: {no: OWNER.no, name: OWNER.name}, set: boss ? {boss} : {}})).cash.now.length; assert.deepEqual([mine(''), mine('김가상'), mine('김 가상'), mine('김가상', '김가상 이체'), mine('김가상', '김가상회')], [1, 0, 0, 0, 1], '띄어쓰기나 은행이 붙인 말이 달라도 사장님이고, 이름이 들어 있을 뿐인 곳은 손님이다');
});

test('현금영수증: 나눠 보낸 돈은 더해서 보고, 그 가운데 하나를 끊으셨어도 나머지를 말한다', () => {
  const of = (list, more = {}) => F.find(book([bank('2026-07-01', '2026-12-24', list)], more)).cash, two = [['2026-12-20', '이영희', 60000], ['2026-12-23', '이영희', 60000]];
  assert.deepEqual(of(two).now.map(x => [x.g, x.whole]), [[60000, 120000], [60000, 120000]]); assert.deepEqual(of([['2026-12-01', '이영희', 60000], two[1]]).now, [], '두 주를 넘으면 따로 받은 돈이다');
  const [{id}] = of(two).now, after = as => of(two, {things: {cash: [{id, as}]}}).now.map(x => [x.date, x.whole]); assert.deepEqual(after('done'), [['2026-12-23', 120000]]); assert.deepEqual(after('own'), [], '매출이 아니라고 하신 돈은 더하지 않는다');
  assert.deepEqual(of([['2026-12-16', '이영희', 30000], ['2026-12-18', '이영희', 30000], ['2026-12-20', '이영희', 30000], ['2026-12-22', '이영희', 30000]]).now, [], '자주 오시는 손님의 작은 돈은 한 건의 값이 아니다');
  // 그대로 돌려 드린 돈은 그 현금영수증이 자료에 있어도 더하지 않는다. 돌려 드리지 않은 것은 더한다
  const rows = (...out) => [['2026-12-10', '박모씨', 330000], ...out, ['2026-12-19', '박모씨', 60000]], slip = H.cashes([['2026-12-10 10:00:00', 330000, 'c1', '승인거래']]), with1 = (list, ...t) => F.find(book([bank('2026-07-01', '2026-12-24', list), ...t])).cash.now.map(x => [x.g, x.whole]), out = ['2026-12-14', '박모씨', -330000];
  assert.deepEqual([with1(rows(out)), with1(rows(out), slip)], [[], []]); assert.deepEqual(with1(rows(), slip), [[60000, 390000]]); assert.deepEqual(with1([['2026-12-08', '박모씨', 330000], ...rows(out)], slip).at(-1), [60000, 390000], '두 번 받고 한 번만 돌려 드렸다');
  // 그 가운데 하나를 매출이 아니라고 하셔도 보내신 횟수는 그대로라, 작은 돈을 새로 말하지 않는다. 그 돈의 현금영수증이 뒤에 와도 같다
  const four = g => [['2026-12-12', '이영희', 40000], ['2026-12-13', '이영희', 40000], ['2026-12-15', '이영희', 50000], ['2026-12-18', '이영희', g]], not = (g, tables = []) => { const b = say => book([bank('2026-07-01', '2026-12-24', four(g)), ...tables], say), id = b().entries.find(e => e.g === g).id; return F.find(b({things: {cash: [{id, as: 'own', at: '2026-12-19', g}]}})).cash.now.length; };
  assert.deepEqual(of(four(120000)).now.map(x => x.g), [120000]); assert.deepEqual([not(120000), not(60000), not(60000, [H.cashes([['2026-12-18 10:00:00', 60000, 'c1', '승인거래']])])], [0, 0, 0]);
});

test('현금영수증: 업종이 아니라고 하셨으면 말하지 않고, 지난 것은 매출이라고 답하신 것만 모은다', () => {
  const list = [['2026-08-10', '박모씨', 200000], ['2026-11-10', '최모씨', 300000], ['2026-12-21', '이영희', 150000]], of = (more = {}) => F.find(book([bank('2026-07-01', '2026-12-24', list)], more)).cash;
  assert.equal(of({set: {must: 'no'}}).now.length, 0); assert.equal(of({set: {must: 'yes'}}).must, 'yes'); assert.deepEqual([of().old.n, of().now.length], [0, 1], '지난 입금은 장부가 먼저 여쭙는다');
  const {old} = of({say: biz}), later = of({say: biz, set: {cashFrom: '2026-12-14'}}); assert.deepEqual([old.n, old.sum, old.list.map(x => x.name)], [2, 500000, ['최모씨', '박모씨']]); assert.deepEqual([later.old.n, later.now.length], [0, 1]);
  const plain = of({owner: {...OWNER, name: '달빛'}}); assert.deepEqual([plain.must, plain.now.length], ['', 1], '상호로 알 수 없으면 의무 업종으로 보고 여쭌다');
  assert.equal(F.mustWord('햇살놀이방', '2026-12-31'), ''); assert.equal(F.mustWord('햇살놀이방', '2027-01-01'), '보육', '2027년에 더해지는 업종'); for (const [n, w] of [['빛스튜디오', '사진과 영상 촬영'], ['별네일', '피부와 손톱 관리'], ['한빛학원', '학원'], ['달분식', '']]) assert.equal(F.mustWord(n, '2026-12-24'), w, n);
  assert.equal(of({things: {cash: [{id: of().now[0].id, as: 'done'}]}}).now.length, 0, '끊었다고 하신 것');
});

test('간이과세자는 지난 매출에 따라 세금계산서를 끊거나 끊지 못하고, 면세사업자는 계산서를 끊는다', () => {
  const l = [bill('1', MOON, '2026-12-03', 550000)], kindOf = (simple, tables = []) => { const f = F.find(book(tables, {kinds: 'simple', things: {...whos, bill: l}, set: simple ? {simple} : {}})); return [f.wait[0].kind, f.asks]; }, cards = g => H.cardSales([['2025-03-02', '11:00', '만든카드', '1', g]]);
  assert.deepEqual(kindOf(), ['ask', '2025']); assert.deepEqual(kindOf({2025: 'yes'}), ['tax', '']); assert.deepEqual(kindOf({2025: 'no'}), ['none', '']); assert.deepEqual(kindOf({2024: 'no'}), ['ask', '2025'], '다른 해의 답은 쓰지 않는다');
  assert.deepEqual(kindOf(null, [cards(48000000)]), ['tax', ''], '장부에 있는 지난해 매출이 4,800만 원'); assert.deepEqual(kindOf(null, [cards(47999999)]), ['ask', '2025']); assert.deepEqual(kindOf(null, [invoices(io(STAR, '2026-08-03', 110000))]), ['tax', ''], '이미 끊어 보신 기간'); assert.deepEqual(kindOf(null, [H.invoices('ii', [io(STAR, '2026-08-03', 110000)])]), ['ask', '2025'], '받으신 매입 세금계산서로는 끊을 수 있는 분인지 모른다');
  const turned = F.find(book([invoices(io(STAR, '2026-08-03', 110000))], {today: '2027-01-10', kinds: [{from: '', kind: 'normal'}, {from: '2027-01-01', kind: 'simple'}], things: {...whos, bill: [bill('1', MOON, '2027-01-05', 550000)]}})); assert.deepEqual([turned.wait[0].kind, turned.asks], ['ask', '2025'], '일반과세자이시던 때에 끊은 것으로는 간이과세자의 자격을 모른다');
  const free = F.find(book([], {kinds: 'free', things: {...whos, bill: [bill('1', MOON, '2026-12-03', 550000, {supply: 550000, vat: 0})]}})); assert.equal(free.wait[0].kind, 'free'); assert.deepEqual([free.able, free.batch.length], [[], 1], '계산서는 이 엑셀로 올리지 않는다');
  const none = F.find(book([bank('2026-11-01', '2026-12-23', [['2026-11-12', '새빛기획(주)', 330000]])], {kinds: 'simple', set: {simple: {2025: 'no'}}})); assert.deepEqual(none.firms, [], '끊을 수 없는 기간의 회사 입금은 말하지 않는다');
  const barred = yes => { const f = F.find(book([bank('2026-11-01', '2026-12-23', [['2026-12-21', '홍길동', 550000]])], {kinds: 'simple', things: {...whos, bill: [bill('1', MOON, '2026-12-20', 550000)]}, set: {simple: {2025: yes}}})); return [f.wait[0].kind, f.wait[0].got, f.cash.now.length, f.unpaid.length]; }; assert.deepEqual([barred('yes'), barred('no')], [['tax', '2026-12-21', 0, 0], ['none', '', 1, 0]], '끊을 수 없게 된 세금계산서가 손님의 돈을 가져가지 않는다');
});

test('지난 매출은 서류로 안 것만 더한다. 나눠 받은 돈과 아직 여쭙는 것을 두 번 세어 끊을 수 있다고 하지 않는다', () => {
  // 2025년에 끊은 3,300만 원을 둘로 나눠 받으셨다. 장부에는 통장 입금도 매출로 서 있다
  const l = [bill('1', MOON, '2026-12-03', 550000)], of = (tables, say) => { const b = book(tables, {kinds: [{from: '', kind: 'normal'}, {from: '2026-07-01', kind: 'simple'}], things: {...whos, bill: l}, say}); return [b.entries.filter(e => e.date < '2026' && e.io === 'in' && !e.own).reduce((n, e) => n + e.g, 0), F.find(b).wait[0].kind]; };
  const parts = of([invoices(io(STAR, '2025-03-05', 33000000)), bank('2025-03-01', '2025-05-31', [['2025-03-20', '별빛기획', 20000000], ['2025-04-20', '별빛기획', 13000000]])], biz); assert.ok(parts[0] > 48000000, '장부의 합은 기준을 넘는다'); assert.equal(parts[1], 'ask');
  // 같은 매출인지 여쭙는 현금영수증도 더하지 않는다
  const twice = say => of([invoices(io(STAR, '2025-03-05', 33000000)), H.cashes([['2025-03-06 10:00:00', 33000000, 'c1', '승인거래']])], say)[1]; assert.equal(twice(), 'ask'); assert.equal(twice(e => (e.ask === 'dup' ? 'other' : '')), 'tax', '따로 판 것이라고 하셨다');
});

test('종이로 끊으시면 안 되는 곳: 법인과, 한 해 매출이 8,000만 원을 넘은 적이 있는 개인', () => {
  const of = (rows, more = {}) => F.noPaper(book([H.cardSales(rows.map(([y, g], i) => [y + '-03-02', '11:00', '만든카드', String(i), g]))], more));
  assert.equal(of([['2025', 88000000]]), '2025'); assert.equal(of([['2025', 87999989]]), ''); assert.equal(of([['2025', 1000]], {shop: {corp: true}}), 'corp'); assert.equal(of([['2025', 88000000]], {today: '2026-06-30'}), '', '그해의 매출로는 다음 해 7월부터다'); assert.equal(of([['2025', 88000000]], {kinds: 'free'}), '2025', '면세사업자의 계산서도 같다');
  assert.equal(of([['2024', 88000000], ['2025', 1100000]]), '2024', '뒤에 매출이 줄어도 그대로다'); assert.equal(of([['2022', 88000000]]), '', '이 기준은 2023년 매출부터다'); assert.equal(of([['2024', 88000000], ['2025', 99000000]]), '2025');
  // 그 뒤에 간이과세자가 되셨어도 세금계산서를 끊으실 수 있으면 전자로만 끊는다
  const small = simple => of([['2024', 88000000]], {kinds: [{from: '', kind: 'normal'}, {from: '2026-07-01', kind: 'simple'}], set: {simple: {2025: simple}}}); assert.deepEqual([small('yes'), small('no')], ['2024', '']);
  // 끊은 세금계산서를 나눠 받은 돈까지 더해 넘었다고 하지 않는다
  assert.equal(F.noPaper(book([invoices(io(STAR, '2025-03-05', 66000000)), bank('2025-03-01', '2025-05-31', [['2025-03-20', '별빛기획', 30000000], ['2025-04-20', '별빛기획', 36000000]])], {say: biz})), '');
});

test('거래처는 최근에 쓰신 차례로 서고, 홈택스 자료에서 안 곳은 새로 적지 않아도 고른다', () => {
  const things = {...whos, bill: [bill('1', STAR, '2026-12-03', 550000, {item: '행사 촬영'}), bill('2', MOON, '2026-11-03', 550000)]}, NEW = {id: 'n', no: noOf(50), name: '새벽상점'};
  const f = F.find(book([invoices(io(SILVER, '2026-10-02', 110000, '프로필'), io(NEW, '2026-12-01', 110000, '간판'), ['2026-12-02', 'z', '1112233333', '번호가 틀린 곳', 1000, 100, '가'])], {things}));
  assert.deepEqual(f.whos.map(w => [w.name, w.item]), [['별빛기획(주)', '행사 촬영'], ['(주)달빛상사', '제품 촬영'], ['은빛스튜디오', '프로필']]); assert.deepEqual(f.names.map(w => [w.no, w.name, w.item]), [[NEW.no, '새벽상점', '간판']]);
  // 자료에 상대의 대표자 이름과 메일이 있으면 함께 준다
  const b = book([invoices(io(NEW, '2026-12-01', 110000))]); for (const r of b.data.read) Object.assign(r, {boss: '이가상', mail: 'new@example.com'}); assert.deepEqual(F.find(b).names.map(w => [w.boss, w.mail]), [['이가상', 'new@example.com']]);
});

test('못 받은 돈: 홈택스 자료에 적힌 대표자 이름으로 보내신 돈도 그 세금계산서의 돈이다', () => {
  const left = (boss, pays, things = {}) => { const b = book([invoices(io(MOON, '2026-10-05', 550000)), bank('2026-10-01', '2026-12-22', pays.map(([d, g, n = '이가상']) => ['2026-' + d, n, g]))], {things}); for (const r of b.data.read) if (r.kind === 'io') r.boss = boss; return F.find(b).owed.map(o => o.left); }, half = [['10-20', 300000], ['11-03', 250000]];
  assert.deepEqual([left('이가상', half), left('', half), left('박가상', half)], [[], [550000], [550000]], '거래처를 적어 두지 않으셨어도 자료의 이름으로 안다'); assert.deepEqual(left('이가상', half.slice(0, 1)), [250000], '덜 온 만큼만 말한다');
  assert.deepEqual([left('이가상', half, whos), left('이가상', [['10-20', 300000, '홍길동'], ['11-03', 250000]], whos)], [[], []], '적어 두신 이름과 자료의 이름을 함께 본다');
  // 자료에 영수라고 적힌 장은 이미 받으신 돈이다
  const b = book([invoices(io(MOON, '2026-10-05', 550000), io(STAR, '2026-10-06', 330000)), bank('2026-10-01', '2026-12-22')]); for (const r of b.data.read) if (r.no === MOON.no) r.paid = true; assert.deepEqual(F.find(b).owed.map(o => o.name), ['별빛기획(주)']);
});

test('만들어 둔 엑셀이 지금 목록과 맞는지 안다', () => {
  const l = [bill('1', MOON, '2026-12-03', 550000), bill('2', STAR, '2026-12-10', 330000)], cut = x => sent('2026-12-20', x), first = F.find(book([], {things: {...whos, bill: l}})), file = {madeAt: 1, names: ['가.xlsx'], shop: F.hash(first.shop), marks: Object.fromEntries(first.able.map(w => [w.id, w.mark]))};
  const of = (bills, {who = WHOS, set = {file}, tables = [], ...more} = {}) => { const f = F.find(book(tables, {things: {who, bill: bills}, set, ...more})); return [f.fine, f.stale, f.extra]; };
  assert.deepEqual(of(l), [true, false, 0]); assert.deepEqual(of([{...l[0], item: '행사 촬영'}, l[1]]), [false, true, 0], '고치셨다'); assert.deepEqual(of([...l, bill('3', SILVER, '2026-12-11', 110000)]), [false, true, 0], '더 적으셨다'); assert.deepEqual(of([l[0]]), [false, true, 0], '지우셨다');
  assert.deepEqual(of(l, {who: [{...MOON, boss: '새대표'}, STAR]}), [false, true, 0], '거래처를 고치셨다'); assert.deepEqual(of([cut(l[0]), l[1]]), [true, false, 1], '하나를 따로 끊으셨다'); assert.deepEqual(of(l.map(cut)), [false, false, 2], '모두 끊으셨다'); assert.deepEqual(of(l, {set: {}}), [false, false, 0]);
  const markOf = owner => F.find(book([], {things: {...whos, bill: l}, owner})).mark; assert.equal(markOf(OWNER), first.mark); assert.notEqual(markOf({...OWNER, name: '다른 가게'}), first.mark, '우리 가게가 바뀌면 화면에서 보신 것과 다르다');
  // 파일에 적히는 것이 하나라도 달라졌으면 옛것이다: 우리 가게, 돈이 먼저 들어와 영수로 바뀐 것, 끊을 수 없다고 답하신 것
  assert.deepEqual(of(l, {owner: {...OWNER, boss: '새대표'}}), [false, true, 0]); assert.deepEqual(of(l, {tables: [bank('2026-12-01', '2026-12-23', [['2026-12-15', '달빛상사', 550000]])]}), [false, true, 0]);
  const half = [{from: '', kind: 'simple'}, {from: '2026-12-08', kind: 'normal'}]; assert.deepEqual(of(l, {kinds: half, set: {file, simple: {2025: 'yes'}}}), [true, false, 0]); assert.deepEqual(of(l, {kinds: half, set: {file, simple: {2025: 'no'}}}), [false, true, 0]);
});

test('파일에서 읽은 우리 번호가 검증 숫자에 맞지 않으면 모르는 것으로 두고, 적으신 번호를 쓴다', () => {
  const of = (no, mine) => F.shopOf({data: {prefs: {owner: {no, name: '만든 사진관'}}}, set: mine ? {no: mine} : {}}).no;
  assert.deepEqual([of(OWNER.no), of('994-81-30625', noOf(5)), of(undefined, noOf(5))], [OWNER.no, '9948130625', noOf(5)]); assert.deepEqual([of('1234567890'), of('1234567890', noOf(5)), of('12345', noOf(5))], ['', noOf(5), noOf(5)]);
});

test('같은 장부로는 한 번만 세고, 이름이 비거나 자료가 비어도 멈추지 않는다', () => {
  const b = book([]), f = F.find(b); assert.ok(F.find(b) === f); assert.deepEqual([f.wait, f.owed, f.firms, f.cash.now, f.unpaid, f.parts], [[], [], [], [], [], []]);
  const bare = {today: '2026-12-24', entries: [], kinds: 'normal', data: {raws: [], read: [], files: [], prefs: {}}, things: {}, set: {}}; assert.equal(F.find(bare).asks, ''); assert.deepEqual(F.shopOf(bare), {no: '', name: '', boss: ''});
  const lost = F.find(book([], {things: {bill: [bill('1', MOON, '2026-12-03', 550000)]}})); assert.deepEqual([lost.wait[0].name, lost.wait[0].no], ['', '']); void ms;
});
