'use strict';
// 솔리오 종합소득세가 장부에서 뽑는 숫자(src/solio-income-books.cjs). 파일을 읽힌 진짜 장부에서 한 해에 번 돈과 쓴 돈, 서식의 칸, 여쭐 것, 자료가 없는 달을 센다. 자료는 모두 지어낸 값이고 답은 손으로 센 것이다
const test = require('node:test');
const assert = require('node:assert/strict');
const {CELLS, CELL_OF, monthsOf, tradedIn, booksOf, incomeIn, goodsIn} = require('../src/solio-income-books.cjs');
const {simpleBook} = require('../src/solio-tax-pack.cjs');
const {readSheets} = require('../src/solio-tax-sheet.cjs');
const {OUT_CATS} = require('../src/solio-tax-words.cjs');
const {ASKS} = require('../src/solio-tax-answers.cjs');
const F = require('./helpers/solio-tax-files.cjs');
const {place} = require('./helpers/solio-tax-place.cjs');

const pad = n => String(n).padStart(2, '0'), range = (a, b) => Array.from({length: b - a + 1}, (_, i) => a + i);
/* 장부를 띄우고, 갈래에 주는 것과 같은 책(b)을 꺼내 본다. more: 함께 붙일 갈래 */
function world(t, {at = new Date(2026, 11, 19, 15), more = []} = {}) {
  let b = null; const x = place(t, {at, parts: [...more, {key: 'probe', snap: v => { b = v; return null; }}]}); let n = 0;
  return Object.assign(x, {book: async () => { const s = await x.tax.snapshot(); assert.deepEqual(s.broken, []); return b; }, read: async (...sheets) => { const r = await x.act('drop', {paths: sheets.map(s => x.put(`자료${++n}.csv`, F.csv(s)))}); assert.equal(r.ok, true); assert.equal(r.snap.unknown.length, 0, '모르는 표가 없다'); return r; },
    /* 장부에서 가게 돈이라고 답하고 분류를 고른다. 분류만 고른 것은 답이 아니다 */
    ours: async (name, cat, year = '2026') => { const l = (await x.tax.ledger({year})).rows.filter(r => r.name === name); assert.ok(l.length, name); for (const r of l) { if (r.open) { const {a, b: other} = ASKS[r.ask], g = await x.act('pick', {group: r.group, ans: (a[0] === 'own' ? other : a)[0], id: r.id}); assert.equal(g.ok, true, g.message); } assert.equal((await x.act('cat', {id: r.id, cat})).ok, true); } },
    count: async (picks, told, others, year = '2026') => booksOf(await x.book(), year, new Map(Object.entries(picks || {})), told, others)});
}
const costs = r => Object.fromEntries(Object.entries(r.cost).filter(([, g]) => g)), asked = r => Object.fromEntries(r.asks.map(q => [q.id.replace(/:.*/, ''), q]));
/* 열 달 장사한 가게. 8월은 자료가 없고 12월은 아직 다 가지 않았다. 달마다 세금계산서 300만 원을 끊고, 월세 80만 원, 국민연금 18만 원, 건강보험 15만 원, 화재보험 9만 원, 문구 10만 원을 쓴다 */
async function shop(t, more = {}) {
  const x = world(t, more), months = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11], bank = [], card = [], io = [];
  for (const m of months) {
    const M = `2026-${pad(m)}`; io.push([`${M}-10`, `2026${pad(m)}10-1000000${m % 10}-000000${pad(m)}`, '994-81-30625', '만든상사', 3000000, 300000, '촬영']); card.push([`${M}-15`, '만든문구', '101-02-03045', 100000, 10000]);
    bank.push([`${M}-12 10:00`, '만든상사', 0, 3300000, 1000000], [`${M}-25 09:00`, '월세 만든건물', 800000, 0, 1000000], [`${M}-10 09:00`, '국민연금공단', 180000, 0, 1000000], [`${M}-10 09:10`, '국민건강보험공단', 150000, 0, 1000000], [`${M}-21 09:10`, '만든화재보험', 90000, 0, 1000000]);
  }
  bank.push(['2026-06-03 12:00', '대출이자 만든은행', 200000, 0, 1000000], ['2026-07-03 12:00', '김아무개', 400000, 0, 1000000]); card.push(['2026-05-20', '만든카메라', '101-02-03046', 3000000, 300000]);
  await x.read(F.invoices('io', io), F.bizCards(card), F.bank(bank)); return x;
}

test('장부의 분류는 모두 신고 서식의 칸 하나에 든다', () => {
  const cells = CELLS.map(([k]) => k); assert.equal(new Set(cells).size, cells.length); for (const c of OUT_CATS) assert.ok(cells.includes(CELL_OF[c]), `「${c}」의 칸`); assert.deepEqual(Object.keys(CELL_OF).sort(), [...OUT_CATS].sort());
});
test('한 해의 숫자: 부가세를 뺀 금액으로 세고, 자료가 없는 달과 남은 달은 다른 달의 평균으로 채운다', async t => {
  const x = await shop(t), r = await x.count();
  assert.deepEqual(r.months, {all: range(1, 12).map(m => `2026-${pad(m)}`), seen: [1, 2, 3, 4, 5, 6, 7, 9, 10, 11].map(m => `2026-${pad(m)}`), miss: ['2026-08'], left: ['2026-12'], rest: [], part: []});
  // 월세 8,000,000. 건강보험 1,500,000과 문구 1,000,000은 기타. 카메라 3,000,000은 5월부터 여덟 달치 902,000
  assert.deepEqual(costs(r), {rent: 8000000, wear: 902000, etc: 2500000}); assert.deepEqual(r.now, {sales: 30000000, other: 0, income: 30000000, cost: 11402000, pension: 1800000, profit: 18598000});
  // 두 달치를 더한다: 매출 3,000,000씩, 비용 1,050,000씩, 국민연금 180,000씩. 나눠 넣는 장비는 달마다 사는 것이 아니라 평균에 넣지 않는다
  assert.deepEqual(r.full, {sales: 36000000, other: 0, income: 36000000, cost: 13502000, pension: 2160000, profit: 22498000}); assert.deepEqual([r.grown, r.salesN, r.costN], [true, 10, 52]);
  assert.deepEqual([r.left, r.unseen, r.prepay], [{n: 1, g: 400000}, {n: 0, g: 0}, 0], '누구에게 보냈는지 모르는 돈은 비용에 넣지 않고 따로 센다');
  const q = asked(r); assert.deepEqual([q.ins, q.loan, q.gear, q.lease].map(a => [a.n, a.g, a.v]), [[10, 900000, ''], [1, 200000, ''], [1, 3000000, ''], [10, 8000000, '']]); assert.equal(r.asks.length, 4);
});
test('답에 따라 비용이 달라진다: 가게 보험, 가게 대출, 한 번에 넣은 장비', async t => {
  const x = await shop(t), q = asked(await x.count()), of = async picks => { const r = await x.count(picks); return [costs(r), r.now.cost, r.full.cost]; };
  // 화재보험 90,000씩 열 달 = 900,000이고, 두 달치 180,000을 더 채운다
  assert.deepEqual(await of({[q.ins.id]: 'shop'}), [{rent: 8000000, wear: 902000, etc: 3400000}, 12302000, 14582000]); assert.deepEqual(await of({[q.ins.id]: 'mine'}), [{rent: 8000000, wear: 902000, etc: 2500000}, 11402000, 13502000]);
  assert.deepEqual((await of({[q.loan.id]: 'shop'}))[0], {rent: 8000000, interest: 200000, wear: 902000, etc: 2500000}); const once = await x.count({[q.gear.id]: 'once'}); assert.equal(once.now.cost, 13500000); assert.deepEqual([once.cost.wear, once.gear], [0, []]);
  assert.equal(once.full.cost - once.now.cost, 2100000, '한 번에 넣은 장비도 다음 달에 또 산 것으로 세지 않는다'); const kept = await x.count({[q.gear.id]: 'spread'}); assert.deepEqual([kept.cost.wear, kept.gear.map(g => [g.name, g.g, g.wear])], [902000, [['만든카메라', 3000000, 902000]]]);
});
test('장사를 쉰 달과 문을 연 달: 쉬신 달은 0원으로 세고, 문을 열기 전의 달은 세지 않는다', async t => {
  const x = await shop(t), r = await x.count({}, {rest: ['2026-07', '2026-08']}); assert.deepEqual([r.months.miss, r.months.seen.length, r.months.rest], [[], 11, ['2026-08']], '자료가 온 달은 쉬었다고 하셨어도 쉰 달이 아니다');
  // 열한 달의 평균: 매출 30,000,000 ÷ 11 = 2,727,273, 비용 10,500,000 ÷ 11 = 954,545. 남은 12월에만 채운다
  assert.deepEqual([r.full.sales, r.full.cost], [32727273, 12356545]);
  await x.act('born', {month: '2026-03'}); const b = await x.book(); assert.deepEqual([monthsOf(b, '2026').all.length, monthsOf(b, '2026').seen.length, monthsOf(b, '2025').all.length], [10, 8, 0]);
});
test('해가 바뀌어도 12월 자료가 달 가운데까지면 남은 날을 평균으로 채운 채로 두고, 다시 받아 넣으시면 그대로 센다', async t => {
  const x = await shop(t), dec = F.bank([['2026-12-12 10:00', '만든상사', 0, 1100000, 1000000]]); await x.read(dec); const was = await x.count(), at = d => { x.at = new Date(2027, 0, d, 10); }; assert.deepEqual([was.months.left, was.months.part, was.full.sales], [['2026-12'], [], 36000000]);
  at(6); let r = await x.count(); assert.deepEqual([r.months.left, r.months.part, r.full], [[], [{m: '2026-12', day: '2026-12-19', all: true}], was.full]); assert.equal(incomeIn(await x.book(), '2026', {rest: ['2026-08']}), null, '지난해에 번 돈도 아직 모른다');
  // 그 뒤로 거래가 없었던 것이면 12월은 1,000,000원이다. 자료가 없는 8월만 열한 달의 평균 31,000,000 ÷ 11로 채운다
  at(18); await x.read(dec); r = await x.count(); assert.deepEqual([r.months.part, r.months.seen.length, r.full.sales], [[], 11, 33818182]); assert.equal(incomeIn(await x.book(), '2026', {rest: ['2026-08']}), 31000000);
});
test('지난해에 번 돈은 그 해 자료가 다 있을 때만 알고, 지원금과 카드 공제, 떼인 세금까지 더한다', async t => {
  const x = world(t), rows = m => [`2025-${pad(m)}-03 10:00`, '만든상사', 0, 1100000, 1000000]; await x.read(F.bank(range(1, 11).map(rows)));
  assert.equal(incomeIn(await x.book(), '2025'), null); await x.read(F.bank([rows(12), ['2025-06-10 11:00', '만든재단', 0, 2000000, 1000000]]), F.cardMonths([['2025-06', 3, 1100000]])); await x.ours('만든재단', '지원금', '2025'); const b = await x.book(), r = booksOf(b, '2025');
  // 통장 매출 1,000,000씩 열두 달, 카드 매출 1,000,000, 지원금 2,000,000, 카드 매출 1,100,000의 1.3%인 공제 14,300
  assert.deepEqual([r.now.sales, r.aid, r.credit, incomeIn(b, '2025'), incomeIn(b, '2025', {held: 330000}), incomeIn(b, '2024')], [13000000, 2000000, 14300, 15014300, 15344300, null]); assert.equal(incomeIn(b, '2025', {held: 330000}), booksOf(b, '2025', undefined, {held: 330000}).now.income, '한 해의 셈에 쓰는 수입과 같다');
});
test('장사한 해인가: 낸 세금만 있는 해는 아니고, 지원금만 받은 해는 맞다', async t => {
  const x = world(t); await x.read(F.bank([['2026-05-29 09:00', '종합소득세', 500000, 0, 1000000]])); assert.equal(tradedIn(await x.book(), '2026'), false); await x.read(F.bank([['2026-06-10 11:00', '만든재단', 0, 2000000, 1000000]])); await x.ours('만든재단', '지원금'); assert.equal(tradedIn(await x.book(), '2026'), true); assert.equal(tradedIn(await x.book(), '2025'), false);
});
test('파일을 하나도 넣지 않은 해는 손으로 적으신 거래가 있는 달을 자료가 온 달로 본다', async t => {
  const x = world(t); for (const m of [3, 4]) assert.equal((await x.act('add', {io: 'in', date: `2026-0${m}-05`, name: '현금 매출', g: 1100000})).ok, true); const r = await x.count(); assert.deepEqual([r.months.seen, r.months.miss.length, r.now.sales, r.full.sales], [['2026-03', '2026-04'], 9, 2000000, 12000000]);
});
test('자료가 다 오지 않은 달은 평균에 모자란 만큼만 채운다', async t => {
  const x = await shop(t), sale = (n, g) => F.invoices('io', [[`2026-12-0${n}`, `2026120${n}-10000001-0000009${n}`, '994-81-30625', '만든상사', g, g / 10, '촬영']]), sales = async () => { const r = await x.count(); return [r.now.sales, r.full.sales]; };
  // 한 달 평균은 3,000,000이다. 12월에 1,000,000이 들어와 있으면 2,000,000만 더하고, 5,000,000이면 더하지 않는다. 8월은 그대로 3,000,000을 채운다
  await x.read(sale(1, 1000000)); assert.deepEqual(await sales(), [31000000, 36000000]); await x.read(sale(2, 4000000)); assert.deepEqual(await sales(), [35000000, 38000000]);
});
test('11월에 나간 세금: 이름이 적힌 중간예납은 바로, 「국세」라고만 적힌 것은 여쭙고, 매달 내는 원천세와 부가세는 세지 않는다', async t => {
  const x = world(t), out = (d, name, g) => [d, name, g, 0, 1000000];
  await x.read(F.bank([out('2026-11-27 09:00', '종합소득세중간예납', 600000), out('2026-11-28 09:00', '국세', 70000), out('2026-11-09 09:00', '국세', 33000), out('2026-12-08 09:00', '국세', 33000), out('2026-05-29 09:00', '종합소득세', 500000), out('2026-07-25 09:00', '부가세', 900000), out('2026-11-25 09:00', '지방세', 41000), ['2026-11-02 09:00', '만든상사', 0, 1100000, 1000000]]));
  const r = await x.count(), q = r.asks.filter(a => a.kind === 'pre'); assert.deepEqual([r.prepay, q.map(a => [a.date, a.g]), r.now.cost], [600000, [['2026-11-28', 70000]], 0], '세금은 비용이 아니다');
  assert.equal((await x.count({[q[0].id]: 'pre'})).prepay, 670000); assert.equal((await x.count({[q[0].id]: 'other'})).prepay, 600000);
});
test('중간예납을 가르는 법: 다른 해가 적힌 것은 빼고, 나눠 낸 나머지는 다음 해 초의 것도 세고, 예상과 맞는 「국세」 하나는 넣고 그렇게 넣었다고 한다', async t => {
  const x = world(t, {at: new Date(2027, 1, 10, 15)}), out = (d, name, g) => [d, name, g, 0, 1000000];
  await x.read(F.bank([out('2026-11-26 09:00', '종합소득세', 500000), out('2026-11-26 10:00', '2025년귀속 종합소득세', 90000), out('2026-11-27 09:00', '소득세', 80000), out('2026-11-27 10:00', '근로소득세', 11000), out('2026-12-28 09:00', '종합소득세', 60000), out('2027-01-29 09:00', '2026년귀속 종합소득세 중간예납 분납', 400000), out('2027-01-30 09:00', '국세', 70000), ['2026-11-02 09:00', '만든상사', 0, 1100000, 1000000]]));
  const r = await x.count(), names = l => l.asks.filter(a => a.kind === 'pre').map(a => [a.date, a.g]); assert.deepEqual([r.prepay, names(r)], [900000, [['2026-11-27', 80000], ['2026-12-28', 60000]]]); assert.deepEqual([(await x.count({}, {}, [], '2027')).prepay, (await x.count({}, {}, [], '2025')).prepay], [0, 0], '이듬해나 앞선 해의 중간예납이 아니다');
  // 지난해 세금으로 센 중간예납이 747,000원이면 금액이 가장 가까운 「국세」 하나가 그것이다. 바꾸실 수 있게 물음에는 그대로 두고, 다른 줄은 여쭙는다
  const y = world(t), how = r => [r.prepay, r.asks.map(a => [a.date, a.g, a.v, !!a.auto])]; await y.read(F.bank([out('2026-11-27 09:00', '국세', 750000), out('2026-11-28 09:00', '국세', 747000), ['2026-11-02 09:00', '만든상사', 0, 1100000, 1000000]])); const m = await y.count({}, {}, [747000]), [a, b] = m.asks;
  assert.deepEqual(how(m), [747000, [['2026-11-27', 750000, '', false], ['2026-11-28', 747000, 'pre', true]]]); assert.deepEqual(how(await y.count()), [0, [['2026-11-27', 750000, '', false], ['2026-11-28', 747000, '', false]]]);
  // 넣어 둔 것이 아니라고 하시면 다음으로 가까운 것을 본다. 하나를 중간예납이라고 하셨으면 더 짐작하지 않는다
  assert.deepEqual(how(await y.count({[b.id]: 'other'}, {}, [747000])), [750000, [['2026-11-27', 750000, 'pre', true], ['2026-11-28', 747000, 'other', false]]]); assert.deepEqual(how(await y.count({[a.id]: 'pre'}, {}, [747000])), [750000, [['2026-11-27', 750000, 'pre', false], ['2026-11-28', 747000, '', false]]]);
  // 지난해의 장비를 어떻게 신고하셨는지에 따라 낼 금액이 여럿이면, 그 가운데 하나와 맞는 줄이다
  assert.deepEqual(how(await y.count({}, {}, [590000, 590000, 747000])), how(m)); assert.equal((await y.count({}, {}, [590000, 0])).prepay, 0);
});
test('중간예납을 가르는 법: 이름이 분명한 것이 있으면 금액이 비슷한 「국세」를 넣지 않고, 귀속과 낸 해를 가리며, 가산세가 섞인 것은 여쭙는다', async t => {
  const x = world(t), out = (d, name, g) => [d, name, g, 0, 1000000], sale = ['2026-11-02 09:00', '만든상사', 0, 1100000, 1000000]; await x.read(F.bank([out('2026-11-20 09:00', '국세', 1000000), out('2026-11-27 09:00', '종합소득세 중간예납', 1000000), sale]));
  const r = await x.count({}, {}, [1000000]); assert.deepEqual([r.prepay, r.asks.map(a => [a.date, a.v])], [1000000, [['2026-11-20', '']]], '같은 금액을 두 번 빼지 않는다');
  const y = world(t); await y.read(F.bank([out('2026-11-20 09:00', '2025 종합소득세', 10000), out('2026-11-21 09:00', '2025년 귀속 종합소득세 2026년 11월 납부', 20000), out('2026-11-22 09:00', '2026년 11월 종합소득세', 40000), out('2026-11-23 09:00', '종합소득세 가산세', 80000), out('2026-11-24 09:00', '종합소득세 중간예납 체납', 160000), out('2026-11-25 09:00', '종소세 독촉 납부', 320000), sale]));
  const z = await y.count({}, {}, [80000]); assert.deepEqual([z.prepay, z.asks.map(a => [a.date, a.g, a.v])], [40000, [['2026-11-23', 80000, ''], ['2026-11-24', 160000, ''], ['2026-11-25', 320000, '']]], '예상 금액과 꼭 같아도 가산세가 섞인 것은 짐작하지 않는다');
});
test('간이과세자가 낸 부가세: 1월에 낸 것은 지난해의 유형으로, 7월에 낸 것은 그해 상반기의 유형으로 본다', async t => {
  const x = world(t, {at: new Date(2027, 7, 10, 15)}); await x.read(F.bank([['2027-01-25 09:00', '부가세', 500000, 0, 1000000], ['2027-07-26 09:00', '부가세', 100000, 0, 1000000], ['2027-02-02 09:00', '만든상사', 0, 1100000, 1000000]]));
  const b = await x.book(), paid = (was, now) => booksOf({...b, kinds: [{from: '', kind: was}, {from: '2027-01-01', kind: now}]}, '2027').cost.tax; assert.deepEqual([paid('normal', 'simple'), paid('simple', 'normal'), paid('simple', 'simple'), paid('normal', 'normal')], [100000, 500000, 600000, 0]);
});
test('간이과세자가 낸 부가세: 예정고지와 늦게 낸 것은 그 부가세가 든 기간의 유형으로 보고, 가산세가 섞였거나 어느 기간인지 모르면 비용에 넣지 않는다', async t => {
  const x = world(t, {at: new Date(2026, 11, 19, 15)}), rows = [['2026-04-27', '부가세', 1], ['2026-07-27', '부가세', 10], ['2026-10-26', '부가세', 100], ['2026-11-10', '2025년 1기 부가세', 1000], ['2026-11-11', '2025년 2기 부가세', 10000], ['2026-11-12', '2025년 부가세', 100000], ['2026-01-26', '부가세 2기', 1000000], ['2026-01-27', '부가세 가산세', 10000000]];
  await x.read(F.bank([...rows.map(([d, name, g]) => [d + ' 09:00', name, g, 0, 1]), ['2026-02-02 09:00', '만든상사', 0, 1100000, 1000000]])); const b = await x.book(), tax = (...kinds) => booksOf({...b, kinds: kinds.map(([from, kind]) => ({from, kind}))}, '2026').cost.tax;
  // 2025년 7월부터 간이였다가 2026년 7월에 다시 일반이 된 가게: 4월과 7월에 낸 것, 2025년 2기의 것만 비용이다. 10월의 예정고지는 일반과세의 것이다
  assert.equal(tax(['', 'normal'], ['2025-07-01', 'simple'], ['2026-07-01', 'normal']), 1010011); assert.equal(tax(['', 'simple']), 1111111, '늘 간이면 가산세만 빼고 모두 비용이다'); assert.equal(tax(['', 'normal']), 0);
  // 2026년 1월에 간이를 그만두었으면 1월에 낸 지난해의 것만 비용이고, 4월의 것은 예정고지일 수 있어 넣지 않는다
  assert.equal(tax(['', 'simple'], ['2026-01-01', 'normal']), 1111000);
});
test('간이과세자가 낸 부가세: 기 앞에 적힌 달과 날을 해로 읽지 않고, 더 내라고 해서 낸 것은 비용에 넣지 않는다', async t => {
  const x = world(t), rows = [['2026-07-27', '부가세 2026.07 1기확정', 1], ['2026-07-27', '부가세 07/25 1기확정', 10], ['2026-01-26', '부가세 2026.01 2기확정', 100], ['2026-10-26', '부가세 2026-10 2기예정', 1000], ['2026-07-27', '부가세 26-07-25 1기확정', 10000], ['2026-07-28', '국세 부가가치세 김수정', 100000], ['2026-07-29', '부가세 추가납부', 1000000], ['2026-07-29', '부가가치세 독촉분', 10000000]];
  await x.read(F.bank([...rows.map(([d, name, g]) => [d + ' 09:00', name, g, 0, 1]), ['2026-02-02 09:00', '만든상사', 0, 1100000, 1000000]])); const b = await x.book(), tax = (was, now) => booksOf({...b, kinds: [{from: '', kind: was}, {from: '2025-07-01', kind: now}]}, '2026').cost.tax;
  // 모두 2025년 하반기부터의 부가세다. 「2026.07 1기」의 07을 2007년으로 읽으면 그때의 유형으로 반대로 센다
  assert.deepEqual([tax('normal', 'simple'), tax('simple', 'normal')], [111111, 0]);
});
test('일반과세자의 카드 매출 공제는 벌어들인 돈이고, 간이과세자는 받은 돈 모두가 수입인 대신 낸 부가세가 비용이다', async t => {
  const x = world(t), months = range(1, 11).map(m => [`2026-${pad(m)}`, 10, 1100000]); await x.read(F.cardMonths(months), F.bank([['2026-07-25 09:00', '부가세', 200000, 0, 1000000]]));
  // 카드 매출 12,100,000의 1.3% = 157,300
  const a = await x.count(); assert.deepEqual([a.now.sales, a.credit, a.now.income, costs(a)], [11000000, 157300, 11157300, {}]); assert.equal(a.full.other, 157300 + Math.round(157300 / 11), '남은 달의 공제도 같은 비율로 채운다');
  await x.act('kind', {kind: 'simple', all: true}); const b = await x.count(); assert.deepEqual([b.now.sales, b.credit, b.now.income, costs(b)], [12100000, 0, 12100000, {tax: 200000}]); assert.equal(b.full.cost, 200000, '부가세는 달마다 내는 돈이 아니라 평균으로 늘리지 않는다');
});
test('접대비: 증빙이 없으면 비용이 아니고, 한 해 한도까지만 비용이다', async t => {
  const x = world(t); await x.read(F.bizCards([['2026-03-03', '만든일식', '101-02-03045', 45000000, 4500000], ['2026-04-03', '만든한식', '101-02-03046', 20000, 2000]]), F.bank([['2026-05-03 19:00', '만든주점', 300000, 0, 1000000], ['2026-02-02 09:00', '만든상사', 0, 11000000, 1000000]]));
  assert.equal((await x.count()).left.n, 3, '답하시기 전에는 비용에 넣지 않는다'); for (const name of ['만든일식', '만든한식', '만든주점']) await x.ours(name, '접대');
  // 접대비의 부가세는 돌려받지 못해 쓴 돈 모두가 접대비다: 49,500,000 + 22,000. 한도는 36,000,000 + 매출 10,000,000의 0.3%
  const r = await x.count(); assert.equal(r.now.sales, 10000000); assert.deepEqual([r.treat.g, r.treat.bare, r.cost.treat], [49522000, 300000, 36030000]);
  // 한 해로 늘려 볼 때는 접대비도 매출도 자료가 온 2월부터 5월까지의 평균으로 채운다: 접대비 148,566,000, 매출 30,000,000이라 한도는 36,090,000
  assert.deepEqual([r.treat.over, r.full.sales, r.full.cost], [112476000, 30000000, 36090000]);
  assert.deepEqual(r.noSlip, {n: 0, g: 0}, '비용에서 뺀 접대비에는 증빙 가산세를 매기지 않는다');
});
test('증빙이 없는 지출: 3만 원을 넘고 통장에만 있는 것을 세되, 증빙이 없어도 되는 분류는 뺀다', async t => {
  const x = world(t), out = (d, name, g) => [d, name, g, 0, 1000000]; await x.read(F.bank([out('2026-03-03 09:00', '만든문구', 500000), out('2026-03-04 09:00', '만든꽃집', 30000), out('2026-03-25 09:00', '월세 만든건물', 800000), out('2026-04-03 09:00', '만든철물', 40000)]), F.bizCards([['2026-04-02', '만든철물', '101-02-03045', 40000, 4000]]));
  for (const name of ['만든문구', '만든꽃집', '만든철물']) await x.ours(name, '장비와 소품');
  const r = await x.count(), {lease} = asked(r), of = async v => { const c = await x.count({[lease.id]: v}); return [c.noSlip, c.rent]; }; assert.deepEqual([r.noSlip, r.rent], [{n: 3, g: 1340000}, {n: 0, g: 0}], '문구 500,000과 통장으로 산 철물 40,000, 월세 800,000');
  // 월세는 건물주가 간이과세자면 송금명세서를 함께 내면 된다. 모르면 일반과세자로 센다
  assert.deepEqual([await of('easy'), await of('real')], [[{n: 2, g: 540000}, {n: 1, g: 800000}], [{n: 3, g: 1340000}, {n: 0, g: 0}]]); assert.equal(r.cost.rent, 800000);
});
test('간이영수증의 가산세: 장부에서 개인 돈으로 빼거나 접대로 바꾸신 것까지 따라간다', async t => {
  const slip = (id, name, g, proof = '간이영수증', cat = '장비와 소품') => ({id, date: '2026-03-05', name, cat, why: proof, proof, g}), all = [slip('a', '두레박그릇', 500000), slip('b', '가상인테리어', 900000), slip('c', '만든주점', 300000), slip('d', '만든식당', 200000, '소득공제용 현금영수증'), slip('e', '만든분식', 30000), slip('f', '만든건물', 800000, '간이영수증', '월세')];
  const x = world(t, {more: [{key: 'receipt', spends: () => all}]}); await x.read(F.bank([['2026-02-02 09:00', '만든상사', 0, 110000000, 1000000]])); const id = async name => (await x.tax.ledger({year: '2026'})).rows.find(r => r.name === name).id, of = async () => { const r = await x.count(); return [r.now.cost, r.noSlip.n, r.noSlip.g, r.treat.bare]; };
  // 3만 원이 넘는 간이영수증 넷이다. 소득공제용으로 끊은 현금영수증에는 가산세가 없다. 현금으로 낸 월세는 송금명세서로 갈음하지 못해 건물주를 여쭙지 않는다
  assert.deepEqual(await of(), [2730000, 4, 2500000, 0]); assert.deepEqual((await x.count()).asks, []);
  assert.equal((await x.act('own', {id: await id('가상인테리어'), own: true})).ok, true); assert.deepEqual(await of(), [1830000, 3, 1600000, 0], '비용이 아닌 돈에는 가산세도 없다');
  // 접대비는 카드나 지출증빙 현금영수증이 있어야 비용이다. 비용에서 빠진 것에는 가산세를 매기지 않는다
  for (const name of ['만든주점', '만든식당']) assert.equal((await x.act('cat', {id: await id(name), cat: '접대'})).ok, true); assert.deepEqual(await of(), [1330000, 2, 1300000, 500000]);
});
test('한 건물주에게 보낸 월세는 이름에 달을 어떻게 적으셨어도 한 번만 여쭙는다', async t => {
  const x = world(t), names = ['월세', '2월 월세', '월세 3월', '월세4월분', '월세(5월)', '26년6월월세', '월세 2607', '2608월세', '9월분 월세']; await x.read(F.bank([['2026-01-02 09:00', '만든상사', 0, 11000000, 1000000], ...names.map((name, i) => [`2026-0${i + 1}-25 09:00`, name, 800000, 0, 1000000])]));
  for (const r of (await x.tax.ledger({year: '2026'})).rows.filter(r => r.open)) assert.equal((await x.act('pick', {group: r.group, ans: 'biz', id: r.id})).ok, true); for (const r of (await x.tax.ledger({year: '2026'})).rows.filter(r => r.io === 'out')) await x.act('cat', {id: r.id, cat: '월세'});
  assert.deepEqual((await x.count()).asks.map(q => [q.kind, q.n, q.g]), [['lease', 9, 7200000]]);
});
test('사람에게 맡긴 일은 계산서가 있어야 한다: 외주비와 세무사 수수료는 세고, 은행 수수료와 택시, 통신비는 세지 않는다', async t => {
  const x = world(t), out = (d, name, g) => [d, name, g, 0, 1000000]; await x.read(F.bank([out('2026-03-03 09:00', '만든디자인', 500000), out('2026-03-04 09:00', '만든세무회계', 200000), out('2026-03-05 09:00', '만든보증', 50000), out('2026-03-06 09:00', '만든콜택시', 40000), out('2026-03-07 09:00', '만든통신', 60000)]));
  for (const [name, cat] of [['만든디자인', '외주'], ['만든세무회계', '수수료'], ['만든보증', '수수료'], ['만든콜택시', '교통'], ['만든통신', '통신']]) await x.ours(name, cat); assert.deepEqual((await x.count()).noSlip, {n: 2, g: 700000});
});
test('한 곳의 답은 그해에만 쓰고, 지난해의 답은 저절로 잇지 않고 함께 보인다', async t => {
  const x = await shop(t), id = asked(await x.count()).ins.id, at = y => id.replace('2026', y); assert.match(id, /^ins:2026:/); const v = async picks => { const r = await x.count(picks), q = asked(r).ins; return [q.v, q.was, r.cost.etc]; };
  assert.deepEqual([await v({[id]: 'shop'}), await v({[at('2025')]: 'shop'}), await v({[at('2025')]: 'shop', [id]: 'mine'}), await v({[at('2024')]: 'shop'}), await v({[at('2027')]: 'shop'})], [['shop', undefined, 3400000], ['', 'shop', 2500000], ['mine', undefined, 2500000], ['', undefined, 2500000], ['', undefined, 2500000]], '같은 은행의 이자도 이듬해에는 개인 대출의 것일 수 있다');
});
test('앞선 해에 산 장비를 올해 물렸으면, 나눠 넣기로 하신 것은 해마다의 몫을 다시 세고 아니면 올해 비용에서 뺀다', async t => {
  const x = world(t); await x.read(F.bizCards([['2025-01-15', '만든기계', '101-02-03045', 10000000, 1000000], ['2026-03-10', '만든기계', '101-02-03045', -4000000, -400000], ['2026-02-03', '만든문구', '101-02-03047', 100000, 10000]]));
  // 남은 6,000,000으로 다시 세면 두 해의 몫은 2,706,000 + 1,485,594 = 4,191,594다. 지난해에 이미 4,510,000을 넣어 올해는 318,406을 도로 뺀다
  const id = (await x.count({}, {}, [], '2025')).asks.find(q => q.name === '만든기계').id, r = await x.count({[id]: 'spread'}); assert.deepEqual([r.gear.map(g => [g.name, g.g, g.wear]), r.cost.wear, r.cost.etc], [[['만든기계', 6000000, -318406]], -318406, 100000]);
  for (const picks of [{}, {[id]: 'once'}]) { const o = await x.count(picks); assert.deepEqual([o.gear, o.cost.wear, o.cost.etc], [[], 0, -3900000]); } assert.deepEqual((await x.count()).asks.map(q => [q.id, q.name, q.date, q.g, q.v, q.old, q.wear]), [[id, '만든기계', '2025-01-15', 10000000, '', true, -318406]], '산 해에 어떻게 넣으셨는지 여쭙는다'); assert.equal((await x.count({[id]: 'spread'}, {}, [], '2025')).cost.wear, 4510000, '지난해의 몫은 그대로다');
});
test('앞선 해에 나눠 넣기로 하신 장비는 올해 몫이 이어지고, 답이 없는 옛 장비는 넣지 않는다', async t => {
  const x = world(t); await x.read(F.bizCards([['2025-01-15', '만든기계', '101-02-03045', 10000000, 1000000], ['2025-02-15', '만든카메라', '101-02-03046', 5000000, 500000], ['2026-02-03', '만든문구', '101-02-03047', 100000, 10000]]));
  const old = await x.count({}, {}, [], '2025'), id = old.asks.find(q => q.name === '만든기계').id; assert.deepEqual((await x.count()).gear, []);
  const r = await x.count({[id]: 'spread'}); assert.deepEqual(r.gear.map(g => [g.name, g.g, g.wear, g.old]), [['만든기계', 10000000, 2475990, true]]); assert.equal(r.cost.wear, 2475990); assert.deepEqual((await x.count({[id]: 'once'})).gear, []);
  // 답이 없으면 넣지 않되 여쭙는다. 카메라는 2025년의 열한 달치 2,067,083을 뺀 2,932,917의 45.1%다. 다섯 해가 다 지나면 남은 몫이 없어 여쭙지 않는다
  const plain = await x.count(); assert.equal(plain.cost.wear, 0); assert.deepEqual(plain.asks.map(q => [q.name, q.g, q.old, q.wear]), [['만든기계', 10000000, true, 2475990], ['만든카메라', 5000000, true, 1322745]]); assert.deepEqual((await x.count({}, {}, [], '2031')).asks, []);
});
test('산 해에는 답이 없어 나눠 넣고 이듬해에 물렸으면, 나눠 넣었다고 하실 때 두 해의 비용이 0원이 된다', async t => {
  const x = world(t, {at: new Date(2027, 5, 10, 15)}); await x.read(F.bizCards([['2026-01-15', '만든기계', '101-02-03045', 2000000, 200000], ['2027-03-10', '만든기계', '101-02-03045', -2000000, -200000]]));
  const a = await x.count(), b = await x.count({}, {}, [], '2027'), [q] = b.asks; assert.deepEqual([a.cost.wear, a.now.cost, b.now.cost, q.old], [902000, 902000, -2000000, true]); assert.equal((await x.count({[q.id]: 'spread'}, {}, [], '2027')).now.cost, -902000);
});
test('접대비가 있는 달도 쓴 돈을 더한 것이 평균에 모자란 만큼만 채운다', async t => {
  const x = world(t); await x.read(F.bizCards([...range(1, 11).map(m => [`2026-${pad(m)}-03`, '만든문구', '101-02-03045', 1000000, 100000]), ['2026-12-03', '만든일식', '101-02-03046', 909091, 90909]])); await x.ours('만든문구', '그 밖에'); await x.ours('만든일식', '접대');
  // 열한 달에 1,000,000씩 쓰고 12월에는 접대비로만 1,000,000을 썼다. 12월은 이미 평균이라 더 채우지 않는다
  const r = await x.count(); assert.deepEqual([r.now.cost, r.full.cost, r.treat.g], [12000000, 12000000, 1000000]);
});
test('영수증으로 적은 큰 장비도 한 번에 넣을지 여쭙고, 답하시기 전에는 다섯 해에 나눈다', async t => {
  const spends = () => [{id: 'slip.1', date: '2026-01-10', name: '만든공방', cat: '장비와 소품', why: '장비', account: '소모품비', proof: '영수증', g: 2000000}], x = world(t, {more: [{key: 'receipt', spends}]}); await x.read(F.bank([['2026-02-02 09:00', '만든상사', 0, 1100000, 1000000]]));
  const r = await x.count(), [q] = r.asks; assert.deepEqual([q.kind, q.name, q.g, r.cost.wear, r.now.cost], ['gear', '만든공방', 2000000, 902000, 902000]); assert.equal((await x.count({[q.id]: 'once'})).now.cost, 2000000);
});
test('팔고 남은 상품: 연초에 있던 것과 산 것에서 연말에 남은 것을 뺀다', async t => {
  const x = world(t); await x.read(F.bizCards([['2026-03-03', '만든도매', '101-02-03045', 5000000, 500000]])); await x.ours('만든도매', '재료와 상품');
  assert.deepEqual([(await x.count()).cost.goods, (await x.count({}, {stock: 2000000, opening: 500000})).cost.goods, (await x.count({}, {stock: 9000000})).cost.goods, (await x.count({}, {stock: 2000000})).goods, goodsIn(await x.book(), '2026')], [5000000, 3500000, 0, 5000000, 5000000]); const r = await x.count({}, {stock: 9000000, opening: 500000}); assert.deepEqual([r.opening, r.kept, r.cost.goods], [500000, 5500000, 0], '있던 것보다 많이 남았을 수는 없다');
});
test('급여 갈래가 더한 월급과 4대보험의 가게 몫은 그대로 비용이고, 직원의 국민연금은 사장님의 소득공제가 아니다', async t => {
  const spends = () => [{id: 'pay.a.2026-02', date: '2026-02-25', name: '박직원', cat: '급여', why: '인건비', account: '급료', proof: '원천징수', g: 2000000}, {id: 'ins.2026-02', date: '2026-03-10', name: '2월 국민연금 가게 몫', cat: '보험', why: '면세', g: 80000}];
  const x = await shop(t, {more: [{key: 'wage', spends}]}), r = await x.count(), plain = await (await shop(t)).count(); assert.deepEqual([r.cost.wage, r.cost.etc - plain.cost.etc, r.now.pension, r.noSlip, r.asks.length], [2000000, 80000, 1800000, plain.noSlip, plain.asks.length]);
});
test('간편장부에는 한 해의 셈에 넣은 것만 비용으로 적고, 나눠 넣는 장비는 고정자산 칸에 적는다', async t => {
  const x = await shop(t), b = await x.book(), r = booksOf(b, '2026'), rows = v => readSheets(simpleBook(b.entries, '2026', b.kinds, v))[0], made = rows(r), sum = made.at(-1);
  // 월세 8,000,000, 건강보험 1,500,000, 문구 1,000,000. 정하지 않은 보험료와 이자, 이름만 적힌 이체, 국민연금은 들지 않는다. 카메라 3,000,000은 고정자산이다
  assert.deepEqual([made.length - 3, ...sum.slice(4, 10)], [41, '30000000', '3000000', '10500000', '100000', '3000000', '300000']); assert.equal(Number(sum[6]) + r.cost.wear, r.now.cost, '신고서의 필요경비와 맞는다'); assert.deepEqual(made.slice(2, -1).filter(c => c[8]).map(c => [c[1], c[3], c[6], c[8]]), [['비품', '만든카메라', '', '3000000']]);
  // 장부에서 따로 내시는 간편장부는 그대로다
  const all = rows(); assert.deepEqual([all.length - 3 > 41, all.at(-1).slice(8, 10).filter(Boolean)], [true, []]); const y = world(t); await y.read(F.cardMonths([['2026-05', 10, 1100000]]), F.bank([['2026-07-25 09:00', '부가세', 200000, 0, 1000000]])); await y.act('kind', {kind: 'simple', all: true}); const c = await y.book(), tax = readSheets(simpleBook(c.entries, '2026', c.kinds, booksOf(c, '2026')))[0]; assert.deepEqual([tax.at(-2)[1], tax.at(-1)[6]], ['제세공과금', '200000']);
});
test('읽은 금액을 확인하시기 전인 파일의 지출은 비용에 넣지 않고 따로 센다', async t => {
  const x = world(t), odd = [['쓴 날', '어디서', '얼마'], ['2026-03-03', '만든문구', '55000'], ['2026-03-04', '만든꽃집', '33000']], r = await x.act('drop', {paths: [x.put('처음 보는 표.csv', F.csv(odd))]}), u = r.snap.unknown[0]; assert.ok(u, '처음 보는 표다');
  const got = await x.act('map', {id: u.id, kind: 'biz', at: {date: 0, shop: 1, total: 2}}); assert.equal(got.ok, true, got.message); const s = await x.tax.snapshot(); assert.equal(s.doubts.length, 1);
  const a = await x.count(); assert.deepEqual([a.unseen, a.now.cost], [{n: 2, g: 88000}, 0]); await x.act('sure', {id: s.doubts[0].id, ok: true}); const b = await x.count(); assert.deepEqual([b.unseen.n, b.left.n, b.now.cost], [0, 2, 0], '금액을 확인하신 다음에는 가게 돈인지 여쭌다');
  await x.ours('만든문구', '장비와 소품'); const c = await x.count(); assert.equal(c.left.n, 1); assert.ok(c.now.cost > 0);
});
test('물린 장비는 산 값에서 덜고, 같은 책은 다시 훑지 않아도 답마다 따로 센다', async t => {
  const x = world(t); await x.read(F.bizCards([['2026-05-20', '만든카메라', '101-02-03046', 3000000, 300000], ['2026-06-02', '만든카메라', '101-02-03046', -3000000, -300000]])); const back = await x.count(); assert.deepEqual([back.cost.wear, back.asks.filter(q => q.g > 0).length], [0, 0], '다 물렸으면 여쭐 것도 비용도 없다');
  const y = await shop(t), b = await y.book(), q = asked(booksOf(b, '2026')), one = booksOf(b, '2026', new Map([[q.ins.id, 'shop']])), two = booksOf(b, '2026'); assert.deepEqual([one.now.cost, two.now.cost], [12302000, 11402000]); assert.deepEqual(two.left, {n: 1, g: 400000});
});
