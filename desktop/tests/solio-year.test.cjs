'use strict';
// 솔리오 장부의 한 해 세금과 통장 앞일(src/solio-year.cjs): 장부에 붙여 통장 파일부터 동작, 되돌리기, 앱을 다시 켠 뒤까지 본다. 가게와 거래는 모두 지어낸 것이다
const test = require('node:test');
const assert = require('node:assert/strict');
const Y = require('../src/solio-year.cjs');
const {shift, sum} = require('../src/solio-tax-days.cjs');
const {takesOf} = require('../src/solio-tax-part.cjs');
const F = require('./helpers/solio-tax-files.cjs');
const {place, bridgeOf, later} = require('./helpers/solio-tax-place.cjs');

const csv = (rows, more) => Buffer.from('\uFEFF' + F.csv(F.bank(rows, more)));
/* 날마다 카드 매출이 들어오고 1일에 월세, 25일에 이자가 나가는 통장. extra: {날짜: [이름, 나간 돈, 들어온 돈]} */
function bankOf(from, to, {start = 5000000, sale = 200000, rent = 900000, extra = {}} = {}) {
  let left = start; const rows = [], put = (d, name, out, got = 0) => { left += got - out; rows.push([d + ' 10:00', name, out, got, left]); };
  for (let d = from; d <= to; d = shift(d, 1)) { put(d, '비씨카드', 0, sale); if (d.endsWith('-01')) put(d, '만든빌딩 월세', rent); if (d.endsWith('-25')) put(d, '만든은행 대출이자', 230000); if (extra[d]) put(d, ...extra[d]); }
  return rows;
}
/* 장부를 띄운다. give는 파일을 놓고 처음 보는 표를 확인해 준 뒤의 요약, act는 이 갈래의 동작이다. 동작마다 어느 갈래도 던지지 않았는지 본다 */
async function shop(t, {at = '2026-12-19', bank, parts = [Y], kind} = {}) {
  const x = place(t, {at: new Date(at + 'T15:00:00'), parts}), y = {x, day: d => { x.at = new Date(d + 'T15:00:00'); }};
  const seen = (r, what) => { assert.equal(r.ok, true, `${what}: ${r.message}`); assert.deepEqual(r.snap.broken, [], what); return {...r, y: r.snap.parts.year, due: key => r.snap.parts.year.dues.find(v => v.key === key)}; };
  y.give = async (name, data) => { let r = await x.act('drop', {paths: [x.put(name, data)]}); for (let n = 0; n < 9 && r.ok && r.snap.doubts.length; n++) r = await x.act('sure', {id: r.snap.doubts[0].id, ok: true}); return seen(r, name); };
  y.act = async (what, v = {}) => seen(await x.act('year.' + what, v), what); y.undo = async r => { assert.ok(r.undo, '되돌릴 표가 있다'); return seen(await x.act('undo', {token: r.undo}), '되돌리기'); };
  y.no = async (what, v, say) => { const r = await x.act('year.' + what, v); assert.equal(r.ok, false, what + JSON.stringify(v)); if (say) assert.match(r.message, say); return r; };
  y.now = async () => { const snap = await x.tax.snapshot(); return seen({ok: true, snap}, '요약'); };
  if (kind) seen(await x.act('kind', {kind, all: true}), '유형');
  if (bank) y.first = await y.give('통장.csv', csv(bank));
  return y;
}

/* 급여 갈래의 요약(solio-wage.cjs의 snap)을 흉내 낸다. 시험이 v를 고치고 장부를 다시 열면 바뀐 값이 선다. held: 그달에 직원에게서 뗀 세금 한 줄 */
const wageOf = (v = {}) => ({key: 'wage', snap: () => ({months: [], withheld: [], taxed: {}, taxes: [], insured: [], papers: [], slips: [], staff: [], ...v})}), held = (month, a, b, more) => ({month, work: month, code: 'A01', n: 1, pay: 2300000, a, b, ...more});

test('통장 파일 하나로 낸 세금을 찾고, 장부가 말하는 부가세와 같은 금액에서 시작한다', async t => {
  const rows = bankOf('2026-07-01', '2026-12-18', {extra: {'2026-10-26': ['국세 부가세 예정고지', 1080000]}}), {first: r} = await shop(t, {bank: rows}), pre = r.due('pre-2026-10'), vat = r.due('vat-2026H2');
  assert.deepEqual([pre.done, pre.bank, pre.sure, pre.paid], [true, true, true, {date: '2026-10-26', g: 1080000}]); assert.deepEqual([r.snap.now.vat.prepaid, vat.now], [1080000, r.snap.now.vat.due], '「오늘」의 부가세 줄과 같은 금액이다');
  assert.ok(vat.g > vat.now && vat.why.includes('10월에 미리 낸 1,080,000원을 뺀 금액입니다.'), vat.why); assert.deepEqual([r.y.payer, r.y.bank, r.y.last], [true, {from: '2026-07-01', to: '2026-12-18'}, '2026-12-18']);
  // 통장에서 월세와 이자를 찾고, 이미 낸 세금은 앞일에서 다시 빼지 않는다
  assert.deepEqual([r.y.cash.ok, r.y.cash.start, r.y.cash.monthly.map(m => [m.name, m.cat, m.g, m.day])], [true, rows.at(-1)[4], [['만든은행 대출이자', '이자', 230000, 25], ['만든빌딩 월세', '월세', 900000, 1]]]); assert.deepEqual(r.y.cash.items.filter(i => i.type === 'tax').map(i => [i.key, i.date, i.g]), [['vat-2026H2', '2027-01-25', -vat.g]]);
  assert.ok(r.y.dues.every(v => !('ids' in v) && !('a' in v) && !('keep' in v)), '화면이 쓰지 않는 칸은 넘기지 않는다'); assert.deepEqual(JSON.parse(JSON.stringify(r.y)), r.y);
});

test('고지서의 금액, 「안 왔어요」, 「냈어요」는 장부의 부가세까지 바꾸고, 되돌리면 앞의 모습이다', async t => {
  const y = await shop(t, {at: '2026-10-12', bank: bankOf('2026-01-02', '2026-10-11')}), key = 'pre-2026-10', vat = r => r.due('vat-2026H2'), was = y.first, half = was.due(key).g;
  // 상반기 180일의 매출 36,000,000원에서 나온 부가세의 절반이다. 카드 매출 공제는 장부가 센 그대로 뺀다
  assert.equal(half, Math.floor(was.due('vat-2026H1')?.g / 2000 || (36000000 / 11 - 36000000 * .013) / 2000) * 1000); assert.match(was.due(key).why, /10월 초에 고지서가 옵니다/);
  let r = await y.act('note', {key, g: half - 5000}); assert.deepEqual([r.name, r.due(key).g, r.due(key).sure, r.due(key).noted, r.due(key).done, vat(r).g - vat(was).g], ['부가세 예정고지', half - 5000, true, true, false, 5000], '적으신 금액만큼 1월의 부가세가 달라진다');
  r = await y.undo(r); assert.deepEqual(r.y, was.y);
  r = await y.act('none', {key, on: true}); assert.deepEqual([r.due(key).none, r.due(key).g, vat(r).g - vat(was).g], [true, 0, half]); r = await y.act('none', {key, on: false}); assert.deepEqual(r.y, was.y);
  // 냈다고 적으시면 장부의 부가세에서도 빠진다. 앱을 다시 켜도 그대로다
  r = await y.act('paid', {key, g: half}); assert.deepEqual([r.name, r.file, r.due(key).done, r.due(key).hand, r.due(key).paid, r.snap.now.vat.prepaid, was.snap.now.vat.prepaid, vat(r).g], ['부가세 예정고지', false, true, true, {date: '2026-10-12', g: half}, half, 0, vat(was).g]); await y.no('paid', {key}, /이미 냈다고/);
  y.x.again(); const back = await y.now(); assert.deepEqual([back.due(key).paid.g, back.snap.now.vat.prepaid], [half, half]);
  // 뒤에 받은 통장 파일에 그 출금이 보이면 통장을 믿고, 두 번 빼지 않는다
  y.day('2026-12-19'); r = await y.give('통장2.csv', csv(bankOf('2026-10-12', '2026-12-18', {start: 9000000, extra: {'2026-10-20': ['국세 부가세 예정고지', half - 990]}}))); assert.deepEqual([r.due(key).bank, r.due(key).paid, r.snap.now.vat.prepaid], [true, {date: '2026-10-20', g: half - 990}, half - 990]);
  r = await y.act('unpay', {key}); assert.deepEqual([r.due(key).bank, r.snap.now.vat.prepaid], [true, half - 990]);
});

test('나갈 돈을 더하고 고치고 지우고, 이제 안 나가는 것을 뺐다가 다시 넣는다', async t => {
  const y = await shop(t, {bank: bankOf('2026-09-01', '2026-12-18')}), plan = r => r.y.cash.items.filter(i => i.type === 'plan').map(i => [i.name, i.date, i.g]), names = r => r.y.cash.monthly.map(m => m.name);
  let r = await y.act('add', {name: '  간판\n할부 ', g: 200000, date: '2027-01-15', every: true}); assert.equal(r.name, '간판 할부'); assert.deepEqual(plan(r), [['간판 할부', '2027-01-15', -200000], ['간판 할부', '2027-02-15', -200000], ['간판 할부', '2027-03-15', -200000]]); const [{id}] = r.y.adds;
  r = await y.act('add', {id, name: '간판 할부', g: 250000, date: '2027-02-05', every: false}); assert.deepEqual([r.y.adds, plan(r)], [[{id, name: '간판 할부', g: 250000, date: '2027-02-05', every: false}], [['간판 할부', '2027-02-05', -250000]]]);
  const gone = await y.act('drop', {id}); assert.deepEqual([gone.name, gone.y.adds, plan(gone)], ['간판 할부', [], []]); r = await y.undo(gone); assert.equal(r.y.adds[0].g, 250000);
  // 금액과 날이 통장에서 찾은 돈과 같아도 이름이 다르면 둘 다 세고, 그 이름을 알려 드린다
  const lease = await y.act('add', {name: '장비 리스료', g: 900000, date: '2027-01-01', every: true}); assert.deepEqual([lease.like, plan(lease).filter(i => i[0] === '장비 리스료').length, lease.y.cash.twins], ['만든빌딩 월세', 3, []]); await y.undo(lease); const same = await y.act('add', {name: '월세', g: 900000, date: '2027-01-01', every: true}); assert.deepEqual([same.like, same.y.cash.twins.map(v => v.name), plan(same).filter(i => i[0] === '월세')], [undefined, ['만든빌딩 월세'], []]); await y.undo(same);
  const {key} = r.y.cash.monthly.find(m => m.name === '만든빌딩 월세'), end = r.y.cash.months.at(-1).left; r = await y.act('stop', {key}); assert.deepEqual([r.name, names(r), r.y.cash.stopped, r.y.cash.months.at(-1).left - end], ['만든빌딩 월세', ['만든은행 대출이자'], [{id: key, key, name: '만든빌딩 월세', g: 900000}], 2700000], '석 달 치 월세가 빠진다');
  const again = await y.act('back', {key}); assert.deepEqual([names(again).length, again.y.cash.stopped], [2, []]); assert.deepEqual(names(await y.undo(again)), ['만든은행 대출이자']);
  // 그 뒤에 통장에서 또 나가면 다시 센다
  y.day('2027-01-06'); r = await y.give('통장2.csv', csv(bankOf('2026-12-19', '2027-01-05', {start: 9000000}))); assert.deepEqual([names(r).length, r.y.cash.stopped], [2, []]);
});

test('같은 곳에 나가던 두 가지는 하나씩 멈추고 하나씩 다시 넣는다', async t => {
  const extra = Object.fromEntries(['2026-10', '2026-11', '2026-12'].flatMap(m => [[m + '-13', ['알파상사', 100000]], [m + '-15', ['알파상사', 500000]]])), y = await shop(t, {bank: bankOf('2026-09-01', '2026-12-18', {extra})}), on = r => r.y.cash.monthly.filter(m => m.name === '알파상사').map(m => m.g).sort(), off = r => r.y.cash.stopped.map(m => m.g).sort(), key = g => y.first.y.cash.monthly.find(m => m.name === '알파상사' && m.g === g).key;
  assert.deepEqual(on(y.first), [100000, 500000]); let r = await y.act('stop', {key: key(100000)}); assert.deepEqual([on(r), off(r)], [[500000], [100000]]); r = await y.act('stop', {key: key(500000)}); assert.deepEqual([on(r), off(r)], [[], [100000, 500000]]);
  r = await y.act('back', {key: key(100000)}); assert.deepEqual([r.name, on(r), off(r)], ['알파상사', [100000], [500000]]); assert.deepEqual(off(await y.undo(r)), [100000, 500000]);
});

test('종합소득세 갈래가 앞에 서면 5월과 11월은 그 갈래의 금액이고, 통장 앞일에서도 그만큼 뺀다', async t => {
  let given = null; const income = {key: 'income', snap: () => given}, year = (due, local, mid, more = {}) => ({due, local, all: due + mid, mid, careful: false, filed: false, ...more}), mid = (paid, g = 750000) => ({2026: {g, date: '2026-11-30', sure: false, paid: paid || 0, done: paid !== undefined}});
  const set = (years, mids, more = {}) => { given = {on: true, year: '2026', pres: [], last: null, pre: null, years, mids, ...more}; }, nov = r => r.y.cash.items.filter(i => i.key === 'mid-2026').map(i => [i.date, i.g]);
  set({2026: year(1250000, 210000, 750000)}, mid()); let y = await shop(t, {at: '2026-11-10', bank: bankOf('2026-01-02', '2026-11-09'), parts: [income, Y]}), r = y.first;
  assert.deepEqual(['mid-2026', 'income-2026', 'local-2026', 'mid-2027'].map(k => r.due(k).g), [750000, 1250000, 210000, 1000000]); assert.deepEqual(nov(r), [['2026-11-30', -750000]]);
  // 그 갈래에 오늘 냈다고 적으시면 낸 것이고, 통장 자료에 아직 없는 돈이라 앞일에서는 그대로 뺀다. 통장에 나타나면 더 빼지 않는다
  set({2026: year(1260000, 210000, 740000)}, mid(740000)); y.x.again(); r = await y.now(); assert.deepEqual([r.due('mid-2026').done, r.due('mid-2026').g, nov(r).map(v => v[1])], [true, 740000, [-740000]]);
  y.day('2026-11-20'); r = await y.give('통장2.csv', csv(bankOf('2026-11-10', '2026-11-19', {start: 9000000, extra: {'2026-11-10': ['국세 종합소득세', 740000]}}))); assert.deepEqual([r.due('mid-2026').bank, r.due('mid-2026').paid, nov(r)], [true, {date: '2026-11-10', g: 740000}, []]); await y.no('not', {key: 'mid-2026'}, /그 사이에 바뀌었습니다/);
  // 절반이 50만 원에 못 미칠 때, 지난해의 자료가 다 있으면 걷지 않는 것이고 빠진 달이 있으면 모르는 것이다. 아직 끝나지 않은 해의 것은 자료가 다 있어도 모른다
  set({2026: year(900000, 90000, 0)}, {}); const next = async (from, to = '2026-12-31', at = '2027-01-20') => (await shop(t, {at, bank: bankOf(from, to), parts: [income, Y]})).first.due('mid-2027'); assert.equal(await next('2026-01-02'), undefined); assert.equal((await next('2026-03-01')).g, null); assert.equal((await next('2026-01-02', '2026-12-23', '2026-12-24')).g, null);
  // 1월 한 달의 자료로 한 해를 말하지 않는다. 열두 달의 자료가 모두 있어야 한다
  for (const [to, g] of [['2026-01-31', null], ['2026-11-30', null], ['2026-12-31', undefined]]) assert.equal((await next('2026-01-02', to))?.g, g, to);
  // 낸 것은 종합소득세 갈래에만 적는다. 여기에도 적으면 5월에 낼 금액과 말이 갈린다. 그 갈래가 서기 전에 「안 왔어요」라고 하신 것은 언제나 되돌리신다
  given = null; const alone = await shop(t, {at: '2026-11-10', bank: bankOf('2026-01-02', '2026-11-09'), parts: [income, Y]}), key = 'mid-2026'; r = await alone.act('none', {key, on: true}); assert.equal(r.due(key).none, true);
  set({2026: year(2000000, 210000, 0)}, mid()); alone.x.again(); r = await alone.now(); assert.deepEqual([r.due(key).none, r.due(key).lock], [true, true]); r = await alone.act('none', {key, on: false}); assert.deepEqual([r.due(key).none, r.due(key).g, r.due(key).done], [undefined, 750000, false]);
  for (const [what, v] of [['paid', {}], ['paid', {g: 750000}], ['note', {g: 750000}], ['none', {on: true}]]) await alone.no(what, {key, ...v}, /「종합소득세」에 적어 주세요/);
});

test('종합소득세의 판이 알려 드린 대로 나눠 내시면, 달력과 통장 앞일의 나머지도 그 금액과 그날이다', async t => {
  // 진짜 종합소득세 갈래와 함께 띄운다. 달마다 800만 원을 파는 가게는 5월 31일까지 1천만 원, 950만 원을 파는 가게는 절반을 내고 나머지는 8월 2일까지라고 그 판이 말한다. 신고하신 금액은 적지 않으셨다
  for (const [sale, first, maybe] of [[8000000, 10000000], [9500000, 11932500, true]]) {
    const io = Array.from({length: 12}, (_, i) => i + 1).map(m => [`2026-${String(m).padStart(2, '0')}-10`, `202601${String(m).padStart(2, '0')}-10000001-00000001`, '994-81-30625', '만든상사', sale, sale / 10, '촬영']), y = await shop(t, {at: '2027-05-20', parts: [require('../src/solio-income.cjs').part, Y]});
    await y.give('매출.csv', Buffer.from('\uFEFF' + F.csv(F.invoices('io', io)))); let r = await y.give('통장.csv', csv(bankOf('2027-01-02', '2027-05-19', {start: 9000000}))); const {split, a, b} = r.snap.parts.income, two = (r, k = 'income') => { const d = r.due(k + '-2026'); return [d.date, d.g, d.done, d.maybe]; }, out = r => r.y.cash.items.filter(i => i.key === 'income-2026').map(i => [i.date, i.g]);
    assert.deepEqual([split.first, split.date, a - split.first === split.rest], [first, '2027-08-02', true]); assert.deepEqual(two(r), ['2027-05-31', a, false, undefined]);
    y.day('2027-06-05'); r = await y.give('통장2.csv', csv(bankOf('2027-05-20', '2027-06-04', {start: 40000000, extra: {'2027-05-28': ['국세 종합소득세', split.first], '2027-05-31': ['지방소득세', b]}})));
    assert.deepEqual([two(r), two(r, 'local'), out(r)], [[split.date, split.rest, false, maybe], ['2027-05-31', b, true, undefined], [[split.date, -split.rest]]]);
    // 둘째의 날이 지났는데 자료가 아직 없으면 저절로 끝내지 않는다. 신고했다고 하신 뒤 「다 냈어요」를 누르시면, 꼭 1천만 원을 먼저 내신 분은 나머지까지 내신 것이다. 예상이 컸던 것일 수도 있으면(maybe) 통장에서 본 만큼만 적는다
    y.day('2027-08-10'); const told = await y.x.act('income.filed', {year: '2026'}); assert.equal(told.ok, true); r = await y.give('통장4.csv', csv(bankOf('2027-06-05', '2027-07-31', {start: 32000000}))); assert.deepEqual([two(r), r.due('income-2026').late, r.due('income-2026').filed], [[split.date, split.rest, false, maybe], true, true]);
    r = await y.act('paid', {key: 'income-2026'}); assert.deepEqual([r.due('income-2026').done, r.due('income-2026').g, out(r)], maybe ? [true, split.first, []] : [true, a, [['2027-08-10', -split.rest]]]); r = await y.undo(r); assert.equal((await y.x.act('income.unfile', {year: '2026'})).ok, true);
    y.day('2027-08-05'); r = await y.give('통장3.csv', csv(bankOf('2027-06-05', '2027-08-04', {start: 32000000, extra: {'2027-07-28': ['국세 종합소득세', split.rest]}}))); assert.deepEqual([two(r), r.due('income-2026').paid, out(r)], [['2027-05-31', a, true, undefined], {date: '2027-07-28', g: a}, []]);
  }
});

test('첫 번째를 내신 날 「냈어요」를 누르셨으면 나머지를 다시 세우고, 나머지까지 내신 뒤의 「다 냈어요」는 통장의 둘째를 다른 세금으로 보지 않게 한다', async t => {
  const io = Array.from({length: 12}, (_, i) => i + 1).map(m => [`2026-${String(m).padStart(2, '0')}-10`, `202601${String(m).padStart(2, '0')}-10000001-00000001`, '994-81-30625', '만든상사', 8000000, 800000, '촬영']), key = 'income-2026', two = r => { const d = r.due(key); return [d.date, d.g, d.done, d.maybe]; }, out = r => r.y.cash.items.filter(i => i.key === key).map(i => [i.date, i.g]), first = 10000000; let whole = 0;
  // 누르신 날의 자료가 아직 없는 통장으로는 하신 말씀대로 둔다. 기한이 지나 누르신 것은 기한에 내신 것으로 적지만, 누르신 날은 따로 기억한다. 그때의 예상에는 가산세가 들어 있어, 나머지는 제때의 금액에서 뺀다
  for (const [pressed, day] of [['2027-05-28', '2027-05-28'], ['2027-06-03', '2027-05-31']]) {
    const y = await shop(t, {at: pressed, parts: [require('../src/solio-income.cjs').part, Y]}); await y.give('매출.csv', Buffer.from('\uFEFF' + F.csv(F.invoices('io', io)))); let r = await y.give('통장.csv', csv(bankOf('2027-01-02', '2027-05-27', {start: 9000000}))); const late = pressed > '2027-05-31', extra = {[day]: ['국세', first]};
    r = await y.act('paid', {key}); const g = r.due(key).g; whole ||= g; assert.deepEqual([two(r), g > whole], [['2027-05-31', g, true, undefined], late]);
    if (late) { r = await y.give('통장1.csv', csv(bankOf('2027-05-28', '2027-06-02', {start: 40000000, extra}))); assert.deepEqual(two(r), ['2027-05-31', g, true, undefined]); }
    y.day('2027-06-10'); r = await y.give('통장2.csv', csv(bankOf(late ? '2027-06-03' : '2027-05-28', '2027-06-09', {start: 40000000, extra}))); const rest = whole - first, told = ['2027-05-31', whole, true, undefined];
    assert.deepEqual([two(r), out(r)], [['2027-08-02', rest, false, undefined], [['2027-08-02', -rest]]]); assert.match(r.due(key).why, /^냈다고 적으셨는데, 통장에서는 5월 (28|31)일에 10,000,000원만 나갔습니다\. 예상한 [\d,]+원의 나머지는 8월 2일까지 내시면 됩니다\.$/);
    // 7월 20일에 나머지를 보내고 누르셨다. 다음 날 통장을 넣으시면 「국세」라고만 적힌 둘째는 종합소득세이고, 부가세는 그대로 낼 돈이다
    y.day('2027-07-20'); r = await y.act('paid', {key}); assert.deepEqual(two(r), told); const vat = r.due('vat-2027H1');
    y.day('2027-07-21'); r = await y.give('통장3.csv', csv(bankOf('2027-06-10', '2027-07-20', {start: 40000000, extra: {'2027-07-20': ['국세', rest]}}))); assert.deepEqual([two(r), r.due(key).bank, r.due(key).paid, out(r), r.due('vat-2027H1').done, vat.done], [told, true, {date: '2027-07-20', g: whole}, [], false, false]);
  }
});

test('통장 파일을 넣지 않으시는 분도 첫 번째만 냈다고 적으시면 나머지가 서고, 종합소득세와 지방소득세를 한 번에 적고 한 번에 되돌린다', async t => {
  // 5월 20일까지의 통장만 넣으셨고, 신고하신 금액을 적으셨다. 소득세 1,800만 원과 지방소득세 180만 원이다
  const io = Array.from({length: 12}, (_, i) => String(i + 1).padStart(2, '0')).map(m => [`2026-${m}-10`, `2026${m}10-10000001-00000001`, '994-81-30625', '만든상사', 8000000, 800000, '촬영']), y = await shop(t, {at: '2027-05-20', parts: [require('../src/solio-income.cjs').part, Y], bank: bankOf('2027-01-02', '2027-05-19', {start: 40000000})}), keys = ['income-2026', 'local-2026'], both = {key: keys[0], also: keys[1]}, state = r => keys.map(k => { const d = r.due(k); return [d.date, d.g, d.done, d.hand]; }), out = r => r.y.cash.items.filter(i => keys.includes(i.key)).map(i => [i.date, i.g]);
  await y.give('매출.csv', Buffer.from('\uFEFF' + F.csv(F.invoices('io', io)))); assert.equal((await y.x.act('income.filed', {year: '2026', a: 18000000, b: 1800000})).ok, true); let r = await y.now(); const fresh = [['2027-05-31', 18000000, false, undefined], ['2027-05-31', 1800000, false, undefined]], left = [['2027-08-02', 8000000, false, undefined], ['2027-08-02', 800000, false, undefined]]; assert.deepEqual([state(r), r.due(keys[0]).two, out(r)], [fresh, {date: '2027-08-02', first: 10000000, rest: 8000000}, [['2027-05-31', -18000000], ['2027-05-31', -1800000]]]);
  // 5월 28일에 첫 번째를 내고 적으셨다. 그날의 돈과 8월의 돈을 저마다 뺀다
  y.day('2027-05-28'); const was = await y.now(); r = await y.act('split', both); assert.deepEqual([r.name, r.got, r.rest, r.date, r.sure], ['2026년 종합소득세와 지방소득세', 11000000, 8800000, '2027-08-02', true]); assert.deepEqual([state(r), out(r)], [left, [['2027-05-28', -10000000], ['2027-05-28', -1000000], ['2027-08-02', -8000000], ['2027-08-02', -800000]]]); assert.deepEqual((await y.undo(r)).y, was.y, '한 번에 되돌아간다');
  // 다음 해 5월의 세금처럼 나눠 낼 때가 아닌 것과, 짝이 아닌 것은 받지 않는다
  await y.no('split', {key: 'mid-2027'}, /그 사이에 바뀌었습니다/); await y.no('split', {key: keys[1], also: keys[0]}, /그 사이에 바뀌었습니다/); await y.no('split', {key: keys[0], also: keys[0]}, /그 사이에 바뀌었습니다/); await y.no('paid', {key: keys[0], also: 'local-2027'}, /그 사이에 바뀌었습니다/); await y.no('paid', {...both, g: 18000000}, /그 사이에 바뀌었습니다/);
  // 기한이 지나도록 아무것도 적지 않으셨으면 끝난 것으로 두되, 그때도 나눠 냈다고 적으실 수 있다. 낸 날은 기한이다
  y.day('2027-07-26'); r = await y.now(); assert.deepEqual([state(r).map(v => v.slice(1, 3)), !!r.due(keys[0]).two], [[[18000000, true], [1800000, true]], true]); r = await y.act('split', both); assert.deepEqual([state(r), r.due(keys[0]).part, r.due(keys[0]).two], [left, {date: '2027-05-31', g: 10000000}, undefined]); await y.no('split', both, /그 사이에 바뀌었습니다/); y.x.again(); assert.deepEqual(state(await y.now()), left, '다시 켜도 그대로다');
  // 나머지까지 내시고 한 번에 적으신다. 하나만 지우시면 그 세금만 나머지가 남은 때로 돌아간다
  y.day('2027-07-30'); r = await y.act('paid', both); const all = [['2027-05-31', 18000000, true, true], ['2027-05-31', 1800000, true, true]]; assert.deepEqual([r.name, state(r), r.due(keys[0]).paid], ['2026년 종합소득세와 지방소득세', all, {date: '2027-07-30', g: 18000000}]); await y.no('paid', both, /이미 냈다고/); assert.deepEqual(state(await y.undo(r)), left); await y.act('paid', both); r = await y.act('unpay', {key: keys[1]}); assert.deepEqual(state(r), [all[0], left[1]]); r = await y.act('unpay', {key: keys[1]}); assert.deepEqual([state(r)[1].slice(1, 3), !!r.due(keys[1]).two], [[1800000, true], true], '첫 번째까지 지우시면 적기 전이다');
});

test('나눠 내셨는지 여쭌 줄에서 다 냈다고 하시면 다시 여쭙지 않고, 뒤에 온 통장에 첫 번째만 있으면 나머지를 세운다', async t => {
  const income = {key: 'income', snap: () => ({on: true, year: '2027', stage: 'plan', pres: [], last: {year: '2026', on: '2027-05-20'}, pre: null, mids: {}, years: {2026: {due: 18000000, local: 1800000, all: 18000000, mid: 0, careful: false, filed: true}}})}, keys = ['income-2026', 'local-2026'], both = {key: keys[0], also: keys[1]}, state = r => keys.map(k => { const d = r.due(k); return [d.date, d.g, d.done, d.hand, !!d.two]; });
  const y = await shop(t, {at: '2027-07-26', parts: [income, Y], kind: 'normal'}); let r = await y.now(); const auto = [['2027-05-31', 18000000, true, undefined, true], ['2027-05-31', 1800000, true, undefined, true]]; assert.deepEqual(state(r), auto);
  r = await y.act('paid', both); assert.deepEqual([state(r), r.due(keys[0]).paid], [auto.map(v => [v[0], v[1], true, true, false]), {date: '2027-05-31', g: 18000000}]); assert.deepEqual(state(await y.undo(r)), auto); r = await y.act('paid', both);
  // 7월 28일까지의 통장에는 소득세의 첫 번째와, 한 번에 낸 지방소득세가 있다
  y.day('2027-07-29'); r = await y.give('통장.csv', csv(bankOf('2027-01-02', '2027-07-28', {start: 40000000, extra: {'2027-05-28': ['국세 종합소득세', 10000000], '2027-05-31': ['지방소득세', 1800000]}}))); assert.deepEqual([state(r), r.due(keys[1]).bank], [[['2027-08-02', 8000000, false, undefined, false], ['2027-05-31', 1800000, true, true, false]], true]); assert.match(r.due(keys[0]).why, /^냈다고 적으셨는데, 통장에서는 5월 28일에 10,000,000원만 나갔습니다\. 신고하신 18,000,000원의 나머지는 8월 2일까지 내시면 됩니다\.$/);
});

test('장부가 미리 낸 부가세였는지 여쭙는 「국세」는, 고르신 대로 그 세금 하나로만 본다', async t => {
  const income = {key: 'income', snap: () => ({on: true, year: '2026', pres: [], last: null, pre: null, mids: {}, years: {2026: {due: 1700000, local: 170000, all: 1700000, mid: 0, careful: false, filed: false}}})}, tell = r => ['income-2026', 'pre-2027-04'].map(k => [r.due(k)?.done, r.due(k)?.paid?.date]), left = r => r.y.cash.items.filter(i => i.key === 'income-2026').length;
  // 5월 3일에 「국세」라고만 적힌 1,500,000원이 나갔다. 여쭙는 동안은 둘 다 아직이고, 통장 앞일에서도 종합소득세를 뺀다
  const y = await shop(t, {at: '2027-05-06', bank: bankOf('2026-07-01', '2027-05-05', {extra: {'2027-05-03': ['국세', 1500000]}}), parts: [income, Y]}), q = y.first.snap.now.asks.find(q => q.title.includes('국세')) || y.first.snap.now.asks.find(q => q.good === 'prepaid'); assert.ok(q, JSON.stringify(y.first.snap.now.asks.map(q => [q.key, q.title]))); assert.deepEqual([tell(y.first), left(y.first)], [[[false, undefined], [false, undefined]], 1]);
  const say = async ans => { const r = await y.x.act('pick', {group: q.key, ans, key: y.first.snap.now.key}); assert.equal(r.ok, true, r.message); return y.now(); };
  const was = await say('prepaid'); assert.deepEqual([tell(was), left(was)], [[[false, undefined], [true, '2027-05-03']], 1]); const other = await say('other'); assert.deepEqual([tell(other), left(other)], [[[true, '2027-05-03'], [false, undefined]], 0]);
});

test('뗀 세금을 반기마다 내기로 고르면, 이미 달마다 낸 반기는 두고 다음 반기부터 묶는다', async t => {
  const list = ['2026-10', '2026-11', '2026-12'], wage = {months: list.map((month, i) => ({month, n: 1, ins: 400000, done: {ins: i < 2}})), withheld: list.map(m => held(m, 30000, 3000)), taxed: {'2026-10': {at: '2026-11-09', a: 30000, b: 3000}}, papers: [{key: 'x', from: '2026-07', to: '2026-12', daily: false, done: false}]};
  const y = await shop(t, {bank: bankOf('2026-09-01', '2026-12-18'), parts: [wageOf(wage), Y]}), hold = r => r.y.dues.filter(v => v.type === 'hold').map(v => [v.key, v.date, v.g, v.done]);
  assert.deepEqual(hold(y.first), [['hold-2026-10', '2026-11-10', 33000, true], ['hold-2026-11', '2026-12-10', 33000, false], ['hold-2026-12', '2027-01-11', 33000, false]]); assert.deepEqual(y.first.y.dues.filter(v => ['ins', 'paper', 'sheet'].includes(v.type)).map(v => [v.key, v.g, v.done]), [['ins-2026-10', 400000, true], ['ins-2026-11', 400000, true], ['ins-2026-12', 400000, false], ['slip-2026H2', 0, false], ['sheet-2026', 0, false]]);
  let r = await y.act('half', {on: true}); assert.deepEqual([r.from, r.y.half, hold(r).length], ['2027-01', true, 3]); r = await y.undo(r); assert.equal(r.y.half, false);
  // 이번 반기에 낸 것이 없으면 이번 반기부터다. 여기에 냈다고 적으신 달이 있어도 다음 반기부터다
  wage.taxed = {}; y.x.again(); r = await y.act('paid', {key: 'hold-2026-11'}); r = await y.act('half', {on: true}); assert.equal(r.from, '2027-01'); await y.undo(r); await y.act('unpay', {key: 'hold-2026-11'});
  r = await y.act('half', {on: true}); assert.deepEqual([r.from, hold(r)], ['2026-07', [['hold-2026H2', '2027-01-11', 99000, false]]]); r = await y.act('half', {on: false}); assert.deepEqual([r.from, r.y.half, hold(r).length], ['2026-07', false, 3]);
});

test('직원과 프리랜서에게서 뗀 세금은 한 줄이고, 적으신 뒤에 보낸 것이 달라지면 고쳐 신고하실 때까지 다시 선다', async t => {
  // 12월에 직원에게서 110,000원을 떼고, 프리랜서에게 300,000원을 보내며 3.3%인 9,900원을 떼었다
  const wage = {withheld: [held('2026-12', 100000, 10000)]}, y = await shop(t, {at: '2026-12-28', bank: bankOf('2026-09-01', '2026-12-27'), parts: [wageOf(wage), Y]}), key = 'hold-2026-12', now = r => { const v = r.due(key); return [v.done, v.g, v.hold.state, v.hold.was, v.hold.tax]; };
  const p = await y.x.act('payNew', {name: '정가상', work: '', pay: 300000}), gave = await y.x.act('paySent', {id: p.id, pay: 300000}); assert.equal(gave.ok, true); let r = await y.now();
  assert.deepEqual([now(r), r.due(key).name, r.due(key).date], [[false, 119900, 'new', 0, [109000, 10900]], '12월 원천세', '2027-01-11']); assert.deepEqual([r.due(key).hold.crew, r.due(key).hold.free], [{n: 1, pay: 2300000}, {n: 1, pay: 300000}]); assert.deepEqual(r.due(key).hold.rows.map(l => [l.code, l.work, l.n, l.pay, l.a, l.b]), [['A01', '2026-12', 1, 2300000, 100000, 10000], ['A25', '2026-12', 1, 300000, 9000, 900]]);
  // 화면에서 보신 금액과 달라졌으면 적지 않는다. 통장 앞일에서는 한 번만 뺀다
  await y.no('paid', {key, g: 110000}, /뗀 세금이 그 사이 달라졌습니다/); const cost = v => v.y.cash.items.filter(i => i.key === key).map(i => [i.date, i.g]); assert.deepEqual(cost(r), [['2027-01-11', -119900]]);
  r = await y.act('paid', {key, g: 119900}); assert.deepEqual([r.name, r.file, r.fixed, r.due(key).done, r.due(key).hand, r.due(key).paid, cost(r)], ['12월 원천세', false, undefined, true, true, {date: '2026-12-28', g: 119900}, [['2026-12-28', -119900]]]); await y.no('paid', {key}, /이미 냈다고/); assert.deepEqual(now(await y.undo(r)), [false, 119900, 'new', 0, [109000, 10900]]); r = await y.act('paid', {key}); assert.equal(r.due(key).done, true);
  // 직원 한 분께 더 보내셨다. 더 낼 것은 늘어난 55,000원이고, 고쳐 신고하셨다고 적으시면 끝난다. 그것을 지우면 앞서 적으신 것으로 돌아간다
  wage.withheld = [held('2026-12', 150000, 15000, {n: 2, pay: 4600000})]; y.x.again(); r = await y.now(); assert.deepEqual(now(r), [false, 55000, 'fix', 119900, [159000, 15900]]); assert.match(r.due(key).why, /^적으신 뒤에 급여가 바뀌었습니다\. 뗀 세금이 119,900원에서 174,900원으로 달라졌습니다\. 홈택스에서 고쳐 신고해 주세요\.$/);
  r = await y.act('paid', {key, g: 174900}); assert.deepEqual([r.fixed, r.due(key).done, r.due(key).paid.g], [true, true, 174900]); const once = await y.act('unpay', {key}); assert.deepEqual(now(once), [false, 55000, 'fix', 119900, [159000, 15900]]); assert.equal((await y.undo(once)).due(key).done, true); y.x.again(); assert.equal((await y.now()).due(key).done, true);
  // 급여를 모두 거두셨으면 프리랜서의 것만 남는다. 더 낼 것은 없고 고쳐 신고하실 일이다
  wage.withheld = []; y.x.again(); assert.deepEqual(now(await y.now()), [false, 0, 'fix', 174900, [9000, 900]]);
  // 급여만 있던 가게에서 모두 거두셨으면 빈 달로 한 번 서고, 고쳤다고 적으시면 내려간다
  const only = {withheld: [held('2026-12', 100000, 10000)]}, z = await shop(t, {at: '2026-12-28', bank: bankOf('2026-09-01', '2026-12-27'), parts: [wageOf(only), Y]}); await z.act('paid', {key}); only.withheld = []; z.x.again(); r = await z.now(); assert.deepEqual([now(r), r.due(key).why], [[false, 0, 'gone', 110000, [0, 0]], '신고했다고 적으신 급여를 모두 거두셨습니다. 홈택스에서 신고를 고쳐 주세요.']); r = await z.act('paid', {key}); assert.deepEqual([r.fixed, r.due(key)], [true, undefined]);
});

test('뗀 세금으로 보이는 출금이 금액이 다르면, 그날에 내셨다고 적거나 아니라고 하실 수 있다', async t => {
  // 11월에 뗀 110,000원을 나흘 늦게 내시며 가산세가 붙었다
  const y = await shop(t, {at: '2026-12-20', bank: bankOf('2026-09-01', '2026-12-19', {extra: {'2026-12-14': ['국세 원천세', 103000], '2026-12-15': ['지방소득세', 10300]}}), parts: [wageOf({withheld: [held('2026-11', 100000, 10000)]}), Y]}), key = 'hold-2026-11'; assert.deepEqual([y.first.due(key).done, y.first.due(key).late, y.first.due(key).g, y.first.due(key).ask], [false, true, 110000, {date: '2026-12-15', g: 113300}], '통장 줄의 열쇠는 화면에 넘기지 않는다');
  let r = await y.act('paid', {key}); assert.deepEqual([r.got, r.rest, r.due(key).done, r.due(key).paid], [undefined, undefined, true, {date: '2026-12-15', g: 110000}]); await y.undo(r); r = await y.act('not', {key}); assert.deepEqual([r.name, r.due(key).ask, r.due(key).done], ['11월 원천세', undefined, false]); await y.no('not', {key}, /다시 열어/);
  // 아니라고 하신 뒤에 적으시면 기한에 내신 것으로 둔다
  r = await y.act('paid', {key}); assert.equal(r.due(key).paid.date, '2026-12-10');
});

test('여쭌 줄이 이 세금이었다고 하시면 통장에서 나간 만큼만 적고, 나머지는 낼 돈으로 남긴다', async t => {
  // 12월에 뗀 33,000원을 1월 7일과 8일에 내셨고, 통장에서 보여 저절로 끝났다. 그 뒤에 직원을 한 분 더 적으셔서 55,000원이 되었다. 기한은 1월 11일이다
  const wage = {withheld: [held('2026-12', 30000, 3000)]}, key = 'hold-2026-12', y = await shop(t, {at: '2027-01-09', bank: bankOf('2026-11-01', '2027-01-08', {extra: {'2027-01-07': ['국세', 30000], '2027-01-08': ['지방세', 3000]}}), parts: [wageOf(wage), Y]}), now = r => { const v = r.due(key); return [v.done, v.g, v.hold?.state, v.ask, r.y.cash.items.filter(i => i.key === key).map(i => -i.g)]; };
  assert.deepEqual([now(y.first), y.first.due(key).bank], [[true, 33000, undefined, undefined, []], true]); wage.withheld = [held('2026-12', 50000, 5000, {n: 2, pay: 4600000})]; y.x.again(); const open = [false, 55000, 'new', {date: '2027-01-08', g: 33000, rest: 22000}, [55000]], left = [false, 22000, 'fix', undefined, [22000]]; assert.deepEqual(now(await y.now()), open);
  let r = await y.act('paid', {key, g: 55000}); assert.deepEqual([r.got, r.rest, r.fixed, now(r)], [33000, 22000, undefined, left]); y.x.again(); assert.deepEqual(now(await y.now()), left);
  // 나머지를 내시고 적으시면 끝난다. 통장에 아직 안 보인 22,000원만 앞날에서 뺀다. 지우시면 적으신 차례를 거꾸로 하나씩 돌아간다
  r = await y.act('paid', {key, g: 55000}); assert.deepEqual([r.rest, r.fixed, now(r), r.due(key).paid], [undefined, true, [true, 55000, undefined, undefined, [22000]], {date: '2027-01-09', g: 55000}]); assert.deepEqual([now(await y.act('unpay', {key})), now(await y.act('unpay', {key}))], [left, open]);
  // 소득세만 「원천세」로 나갔고 지방소득세가 보이지 않으면 그것만 남는다. 답하신 줄은 냈다고 적으실 때 함께 끝난다
  const z = await shop(t, {at: '2027-01-09', bank: bankOf('2026-11-01', '2027-01-08', {extra: {'2027-01-08': ['국세 원천세', 50400]}}), parts: [wageOf(wage), Y]}); r = await z.act('paid', {key, g: 55000}); assert.deepEqual([r.got, r.rest, now(r)], [50400, 5000, [false, 5000, 'new', undefined, [5000]]]); r = await z.act('paid', {key, g: 55000}); assert.deepEqual([r.fixed, r.due(key).done, r.due(key).g], [undefined, true, 55000]);
});

test('급여 갈래가 멈춰도 한 해 세금은 서 있고, 냈다고 적으신 달을 거두신 달로 세우지 않는다', async t => {
  let down = false; const wage = wageOf({withheld: [held('2026-12', 50000, 5000)]}), key = 'hold-2026-12', y = await shop(t, {at: '2027-01-05', bank: bankOf('2026-11-01', '2027-01-04'), parts: [{...wage, snap: () => { if (down) throw Error('지어낸 고장'); return wage.snap(); }}, Y]}); await y.act('paid', {key, g: 55000});
  down = true; y.x.again(); const {broken, parts} = await y.x.tax.snapshot(), v = parts.year.dues.find(v => v.key === key); assert.deepEqual([broken, v.done, v.g], [['wage.snap'], true, 55000]); down = false; y.x.again(); assert.equal((await y.now()).due(key).done, true);
});

test('앞으로 보낼 급여는 급여 갈래의 금액으로 센다. 통장에서 찾은 급여와 두 번 세지 않는다', async t => {
  // 김가상 님께 지난 두 달 동안 2,300,000원을 보내셨고 급여에도 적으셨다. 통장 줄과 한 건으로 합쳐진다
  const days = ['2026-10-28', '2026-11-30'], wage = {staff: [{id: 's1', name: '김가상', kind: 'month', payday: 28}], slips: days.map(sent => ({id: `s1.${sent.slice(0, 7)}`, name: '김가상', month: sent.slice(0, 7), sent, g: 2600000, cut: 300000, send: 2300000, daily: false, bank: true}))};
  const part = {...wageOf(wage), spends: () => days.map(date => ({id: `s1.${date.slice(0, 7)}`, date, name: `김가상 ${Number(date.slice(5, 7))}월 급여`, who: '김가상', g: 2600000, got: 2300000, cat: '급여', why: '인건비'}))}, y = await shop(t, {bank: bankOf('2026-08-01', '2026-12-18', {sale: 300000, extra: Object.fromEntries(days.map(d => [d, ['김가상', 2300000]]))}), parts: [part, Y]});
  const crew = r => r.y.cash.items.filter(i => i.name.includes('김가상')).map(i => [i.date, i.name, i.g]), lines = r => r.y.cash.monthly.filter(m => m.name.includes('김가상')).map(m => [m.name, m.g, m.day, m.crew === true]); assert.deepEqual([crew(y.first), lines(y.first)], [['2026-12-28', '2027-01-28', '2027-03-02', '2027-03-29'].map(d => [d, '김가상', -2300000]), [['김가상', 2300000, 28, false]]], '앞으로의 급여를 주지 않으면 통장에서 찾은 대로 센다');
  // 1월부터 100,000원을 올려 드린다. 월급날은 쉬는 날에도 옮기지 않는다
  wage.ahead = [['2026-12', 2300000], ['2027-01', 2390000], ['2027-02', 2390000], ['2027-03', 2390000]].map(([month, g]) => ({who: 's1', name: '김가상', month, day: month + '-28', g})); y.x.again(); const r = await y.now(); assert.deepEqual([crew(r), lines(r)], [[['2026-12-28', '김가상님 급여', -2300000], ['2027-01-28', '김가상님 급여', -2390000], ['2027-02-28', '김가상님 급여', -2390000], ['2027-03-28', '김가상님 급여', -2390000]], [['김가상님 급여', 2300000, 28, true]]]); assert.deepEqual([r.y.cash.rest, r.y.cash.away, r.y.cash.unsent], [y.first.y.cash.rest, [], {n: 0, g: 0}]);
  // 급여는 「급여」에서 고치신다. 여기서 「이제 안 나가요」라고 할 수 없다
  await y.no('stop', {key: r.y.cash.monthly.find(m => m.crew).key}, /다시 열어/); const add = await y.act('add', {name: '김가상 급여', g: 2300000, date: '2026-12-28', every: true}); assert.deepEqual([add.like, crew(add).length, add.y.cash.twins], [undefined, 4, [{id: add.y.adds[0].id, name: '김가상님 급여', crew: true}]]);
});

test('「국세」라고만 적혀 나간 뗀 세금도, 낼 것과 맞으면 달마다 나가는 뗀 세금으로 센다', async t => {
  // 10월과 11월, 12월에 떼신 세금을 다음 달 10일 무렵에 홈택스와 위택스로 나눠 내셨다. 통장에는 원천세라는 말이 없다
  const wage = {withheld: ['2026-10', '2026-11', '2026-12'].map(month => held(month, 100000, 10000, {pay: 3000000}))};
  const y = await shop(t, {at: '2027-01-15', bank: bankOf('2026-10-01', '2027-01-14', {extra: Object.fromEntries(['2026-11-10', '2026-12-10', '2027-01-11'].flatMap(d => [[d, ['홈택스국세', 100000]], [shift(d, 1), ['위택스지방세', 10000]]]))}), parts: [wageOf(wage), Y]});
  const ahead = r => r.y.cash.items.filter(i => /국세|지방세/.test(i.name)).map(i => [i.type, i.date.slice(0, 7), i.g]).sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[2] - b[2]));
  // 지난해에 낸 두 달 치는 낼 것에서 내려갔지만, 통장의 그 줄이 뗀 세금이었다는 것은 알고 있다
  assert.deepEqual(y.first.y.dues.filter(v => v.type === 'hold').map(v => [v.key, v.done, v.bank, v.paid]), [['hold-2026-12', true, true, {date: '2027-01-12', g: 110000}]]); assert.deepEqual(ahead(y.first), ['2027-02', '2027-03', '2027-04'].flatMap(m => [['monthly', m, -100000], ['monthly', m, -10000]]));
  // 이번 반기부터 반기마다 내시면 7월까지 나가지 않는다
  assert.deepEqual(ahead(await y.act('half', {on: true})), []);
});

test('반기마다 내기를 그만두셔도, 반기로 내신 지난 반기는 낸 것으로 남는다', async t => {
  const wage = {withheld: ['01', '02', '03', '04', '05', '06', '07', '08'].map(m => held('2026-' + m, 30000, 3000))}, hold = r => r.y.dues.filter(v => v.type === 'hold').map(v => [v.key, v.date, v.g, v.done]);
  const y = await shop(t, {at: '2026-06-15', bank: bankOf('2026-03-01', '2026-06-14'), parts: [wageOf(wage), Y]}); let r = await y.act('half', {on: true}); assert.deepEqual([r.from, hold(r)], ['2026-01', [['hold-2026H1', '2026-07-10', 198000, false], ['hold-2026H2', '2027-01-11', 66000, false]]]);
  // 상반기 몫의 기한이 아직 오지 않았을 때 그만두시면, 상반기는 7월에 한꺼번에 내고 7월부터 달마다 낸다
  y.day('2026-07-05'); r = await y.act('half', {on: false}); assert.deepEqual([r.from, r.y.half, hold(r).slice(0, 2)], ['2026-07', false, [['hold-2026H1', '2026-07-10', 198000, false], ['hold-2026-07', '2026-08-10', 33000, false]]]); await y.undo(r);
  // 아직 내지 않으신 채 기한을 넘겨 그만두셔도 상반기는 한 줄이다. 여섯 달 치가 달마다 밀린 세금으로 흩어지지 않는다
  y.day('2026-08-01'); r = await y.act('half', {on: false}); assert.deepEqual([r.from, hold(r).slice(0, 2), r.due('hold-2026H1').late], ['2026-07', [['hold-2026H1', '2026-07-10', 198000, false], ['hold-2026-07', '2026-08-10', 33000, false]], true]); await y.undo(r);
  // 7월에 내신 뒤에 그만두셔도 같다. 다시 고르시면 이번 반기부터 이어진다
  y.day('2026-09-02'); await y.give('통장2.csv', csv(bankOf('2026-06-15', '2026-09-01', {start: 9000000, extra: {'2026-07-09': ['지방세 특별징수', 18000], '2026-07-10': ['국세 원천세', 180000]}}))); r = await y.act('half', {on: false}); assert.deepEqual(hold(r), [['hold-2026H1', '2026-07-10', 198000, true], ['hold-2026-07', '2026-08-10', 33000, false], ['hold-2026-08', '2026-09-10', 33000, false]]);
  r = await y.act('half', {on: true}); assert.deepEqual([r.y.half, hold(r).map(v => v[0])], [true, ['hold-2026H1', 'hold-2026H2']]);
});

test('모자라는 날을 보셨다고 하시면 접어 두고, 더 모자라지면 다시 알린다', async t => {
  const y = await shop(t, {bank: bankOf('2026-07-01', '2026-12-18', {start: 1060000, sale: 45000, rent: 1100000})}), {short, limit} = y.first.y.cash; assert.ok(short && short.g >= limit && !y.first.y.fold, JSON.stringify(y.first.y.cash.months));
  let r = await y.act('seen', {date: short.date, g: short.g}); assert.equal(r.y.fold, true); r = await y.act('add', {name: '기계 수리', g: 3000000, date: '2027-01-04', every: false}); assert.deepEqual([r.y.fold, r.y.cash.short.date], [false, '2027-01-04']); r = await y.undo(r); assert.equal(r.y.fold, true);
  const was = {date: '2027-01-25', g: 1000000}, same = (date, g, today = '2027-01-10') => Y.sameShort({date, g}, was, 100000, today); assert.deepEqual([same('2027-01-25', 1300000), same('2027-01-25', 1310000), same('2027-01-17', 900000), same('2027-02-15', 900000), same('2027-02-16', 900000), Y.sameShort(null, was, 1, '2027-01-10'), Y.sameShort(was, undefined, 1, '2027-01-10')], [true, false, false, true, false, false, false]);
  // 보신 날이 지난 뒤에 새로 모자라는 것은 다른 일이다. 그 무렵의 것만 이미 보신 것으로 둔다
  assert.deepEqual([same('2027-01-28', 900000, '2027-01-26'), same('2027-02-01', 900000, '2027-01-26'), same('2027-02-02', 900000, '2027-01-26'), same('2027-02-10', 900000, '2027-01-25')], [true, true, false, true]);
});

test('받을 수 없는 부탁은 까닭을 말하고 아무것도 적지 않는다', async t => {
  const y = await shop(t, {at: '2026-10-12', bank: bankOf('2026-05-01', '2026-10-11')}), was = (await y.now()).y, key = 'pre-2026-10', add = {name: '간판', g: 1000, date: '2026-10-20', every: false};
  assert.equal(was.dues.find(v => v.key === key).g, null, '1월부터 4월의 자료가 없으면 금액을 모른다'); await y.no('paid', {key}, /고지서에 적힌 금액을 숫자로/); await y.no('note', {key, g: 0}, /고지서에 적힌 금액을 숫자로/);
  await y.no('paid', {key: 'vat-1999H1'}, /다시 열어 주세요/); await y.no('unpay', {key}, /다시 열어/); await y.no('none', {key: 'vat-2026H2', on: true}, /다시 열어/); await y.no('not', {key}, /다시 열어/);
  await y.no('add', {...add, name: ' \n '}, /어디에 나가는 돈인지/); await y.no('add', {...add, g: 0}, /숫자로/); await y.no('add', {...add, date: '2026-10-11'}, /이미 지난 날/); await y.no('add', {...add, id: '없는것'}, /다시 열어/); for (const v of [{...add, g: -1}, {...add, g: 1.5}, {...add, date: '2026-13-01'}, {...add, every: 'yes'}, {...add, more: 1}, {name: '간판'}]) await y.no('add', v);
  await y.no('drop', {id: '없는것'}, /다시 열어/); await y.no('stop', {key: '만든빌딩|9'}, /다시 열어/); await y.no('back', {key: '만든빌딩 월세|1'}, /다시 열어/); assert.deepEqual((await y.now()).y, was);
  // 화면과 본체 사이의 다리도 부탁을 그대로 건넨다
  const {bridge, calls} = bridgeOf(); for (const v of [{do: 'year.add', ...add}, {do: 'year.none', key, on: true}, {do: 'year.seen', date: '2027-01-25', g: 5}]) await bridge.act(v); assert.deepEqual(calls, [{do: 'year.add', ...add}, {do: 'year.none', key, on: true}, {do: 'year.seen', date: '2027-01-25', g: 5}]); assert.deepEqual(Object.keys(Y.takes).sort(), Object.keys(Y.acts({})).sort()); assert.equal(Object.keys(takesOf([Y])).length, 12);
});

test('통장에서 나간 세금이 다른 돈이라고 하시면 그 줄을 떼어 낸다', async t => {
  const y = await shop(t, {at: '2027-02-20', bank: bankOf('2026-09-01', '2027-02-19', {extra: {'2027-01-25': ['국세 부가세', 1900000]}})}), key = 'vat-2026H2'; assert.deepEqual([y.first.due(key).bank, y.first.due(key).paid.g], [true, 1900000]);
  let r = await y.act('not', {key}); assert.deepEqual([r.name, r.due(key).done, r.due(key).late], ['2026년 하반기 부가세', false, true]); r = await y.act('paid', {key}); assert.deepEqual([r.due(key).done, r.due(key).paid.date], [true, '2027-01-25'], '기한이 지난 것은 기한에 내신 것으로 둔다');
  // 금액을 적지 않으셨으면 예상한 금액이고, 적으셨으면 정해진 금액이다
  const guess = r.due(key).g; assert.deepEqual([guess > 1000000, r.due(key).sure], [true, false]); await y.undo(r); r = await y.act('paid', {key, g: 1950000}); assert.deepEqual([r.due(key).g, r.due(key).sure], [1950000, true]);
});

test('장부에 신고했다고만 적으신 부가세는 통장에 보일 때까지 낼 돈으로 남는다', async t => {
  const y = await shop(t, {at: '2026-07-20', bank: bankOf('2026-01-02', '2026-07-19', {extra: {'2026-01-26': ['국세 부가세 확정', 900000]}})}), key = 'vat-2026H1', say = v => [v.filed, v.done, v.late === true, v.bank === true], tax = r => r.y.cash.items.filter(i => i.key === key).map(i => [i.date, i.g]), {g} = y.first.due(key); assert.deepEqual([y.first.y.payer, say(y.first.due(key))], [true, [undefined, false, false, false]]);
  assert.equal((await y.x.act('filed', {key: '2026H1'})).ok, true); let r = await y.now(); assert.deepEqual([say(r.due(key)), tax(r)], [[true, false, false, false], [['2026-07-27', -g]]], '신고하셨어도 27일에 나갈 돈이다');
  y.day('2026-07-29'); r = await y.give('통장2.csv', csv(bankOf('2026-07-20', '2026-07-28', {start: 9000000}))); assert.deepEqual([say(r.due(key)), r.due(key).g], [[true, false, true, false], g]); r = await y.give('통장3.csv', csv(bankOf('2026-07-29', '2026-07-29', {start: 9000000, extra: {'2026-07-29': ['국세 부가세 확정', g]}}))); assert.deepEqual([say(r.due(key)), r.due(key).paid.date], [[true, true, false, true], '2026-07-29']);
});

test('통장에서 일부만 보인 세금은 나머지를 앞일에서 빼고, 다 내셨다고 하시면 본 만큼이 낸 금액이다', async t => {
  const y = await shop(t, {at: '2027-01-20', bank: bankOf('2026-07-01', '2027-01-19', {extra: {'2027-01-15': ['국세 부가세 분납', 700000]}})}), key = 'vat-2026H2', tax = r => r.y.cash.items.filter(i => i.type === 'tax' && i.key === key).map(i => [i.date, i.g]), {g, part, done} = y.first.due(key), all = g + 700000;
  assert.deepEqual([done, part, tax(y.first)], [false, {date: '2027-01-15', g: 700000}, [['2027-01-25', -g]]]); assert.ok(all > 2 * 700000);
  let r = await y.act('paid', {key}); assert.deepEqual([r.due(key).done, r.due(key).bank, r.due(key).paid, tax(r)], [true, true, {date: '2027-01-15', g: 700000}, []]); r = await y.undo(r); assert.deepEqual(r.y, y.first.y);
  // 오늘 나머지까지 내셨다고 전부를 적으시면, 통장 자료에 아직 없는 나머지만 앞일에서 뺀다
  r = await y.act('paid', {key, g: all}); assert.deepEqual([r.due(key).done, r.due(key).g, 'seen' in r.due(key), tax(r)], [true, all, false, [['2027-01-20', -g]]]);
});

test('고지서의 일부만 나간 채 기한이 지났어도, 다 냈다고 하시면 나머지는 자료 뒤에 나간 돈이다', async t => {
  // 고지서는 600,000원이고 10월 20일에 200,000원만 보인다. 자료는 27일까지인데 28일에 다 냈다고 하셨다
  const y = await shop(t, {at: '2026-10-28', bank: bankOf('2026-01-02', '2026-10-27', {extra: {'2026-10-20': ['국세 부가세 예정고지', 200000]}})}), key = 'pre-2026-10', tax = r => r.y.cash.items.filter(i => i.key === key).map(i => [i.date, i.g]);
  let r = await y.act('note', {key, g: 600000}); assert.deepEqual([r.due(key).g, r.due(key).done, r.due(key).late, r.due(key).part, tax(r), r.snap.now.vat.prepaid], [400000, false, true, {date: '2026-10-20', g: 200000}, [], 200000]);
  r = await y.act('paid', {key}); assert.deepEqual([r.due(key).done, r.due(key).paid, tax(r)], [true, {date: '2026-10-28', g: 600000}, [['2026-10-28', -400000]]]); assert.equal(r.snap.now.vat.prepaid, 600000, '장부의 부가세에서도 통장에서 본 것과 나머지를 한 번씩 뺀다');
  // 통장에서 본 만큼만 내신 것이라고 하시면 그 날에 낸 것이고, 앞일에서 더 뺄 것이 없다
  await y.undo(r); r = await y.act('paid', {key, g: 200000}); assert.deepEqual([r.due(key).paid, tax(r)], [{date: '2026-10-20', g: 200000}, []]);
});

test('법인의 예정고지가 매출이 늘어 예정신고로 바뀌면, 고지서에 하신 말은 쓰지 않고 새로 받지도 않는다', async t => {
  const y = await shop(t, {at: '2026-10-12'}), key = 'pre-2026-10', give = (name, rows) => y.give(name, F.xls([F.invoices('io', rows.map(([day, g], i) => [day, `${day.replaceAll('-', '')}-10000000-0000000${i + 1}`, '222-22-22222', '알파상사', g, g / 10, '제작']), {me: '111-81-11111'})])), say = r => [r.due(key).name, r.due(key).act, r.due(key).done, r.due(key).none === true];
  // 상반기에 1억 2천만 원을 판 법인은 고지서를 받는다
  let r = await give('매출.xls', ['01', '02', '03', '04', '05', '06'].map(m => [`2026-${m}-10`, 20000000])); assert.equal(r.snap.kind.corp, true); assert.deepEqual(say(r), ['부가세 예정고지', 'pay', false, false]);
  r = await y.act('none', {key, on: true}); assert.deepEqual(say(r), ['부가세 예정고지', 'pay', true, true]);
  // 빠진 계산서가 더 와서 1억 6천만 원이 되면 신고하셔야 한다
  r = await give('매출2.xls', [['2026-06-20', 40000000]]); assert.deepEqual(say(r), ['부가세 예정신고', 'both', false, false]);
  await y.no('none', {key, on: true}, /다시 열어/); await y.no('note', {key, g: 700000}, /다시 열어/); assert.equal((await y.act('none', {key, on: false})).due(key).done, false);
});

test('간이과세자가 7월에 낸 상반기 부가세를 통장에서 찾는다', async t => {
  const me = '111-11-11111', y = await shop(t, {at: '2026-07-22', kind: 'simple', bank: bankOf('2026-01-02', '2026-07-21', {extra: {'2026-07-20': ['국세 부가세', 620000]}})}), r = await y.give('매출전자세금계산서목록.xls', F.xls([F.invoices('io', [['2026-03-02', '20260302-10000000-00000001', '222-22-22222', '알파상사', 1000000, 100000, '강의']], {me})])), v = r.due('pre-2026-07');
  assert.deepEqual([v.type, v.span, v.done, v.bank, v.paid, v.lock], ['vat', '2026H1', true, true, {date: '2026-07-20', g: 620000}, true]); assert.equal(r.y.cash.items.some(i => i.key === 'pre-2026-07'), false, '이미 낸 것을 앞일에서 다시 빼지 않는다'); assert.match(r.due('vat-2026Y').why, /7월에 미리 낸 620,000원을 뺀 금액/);
});

test('같은 계좌를 모양이 다른 두 파일로 받아도 낸 세금은 한 번만 센다', async t => {
  const rows = bankOf('2026-07-01', '2026-12-18', {extra: {'2026-07-20': ['국세 부가세 확정', 1000000], '2026-10-26': ['국세 부가세 예정고지', 1080000]}}), y = await shop(t, {bank: rows}), r = await y.give('통장2.csv', csv(rows, {no: '111-***-333444'}));
  assert.deepEqual(['vat-2026H1', 'pre-2026-10'].map(k => [r.due(k).g, r.due(k).done]), [[1000000, true], [1080000, true]]); assert.deepEqual([r.y.cash.start, r.y.cash.accounts.length, r.y.cash.monthly], [y.first.y.cash.start, 1, y.first.y.cash.monthly]);
  // 잔액 칸이 없는 파일만 있으면 앞일을 말하지 않는다. 잔액이 나오는 파일로 다시 받으시면, 처음부터 그 파일만 받은 것과 같다
  const table = F.bank(rows), mark = c => String(c).includes('잔액'), head = table.findIndex(l => l.some(mark)), col = table[head].findIndex(mark), bare = await shop(t, {}), first = await bare.give('잔액없음.csv', Buffer.from('\uFEFF' + F.csv(table.map((l, i) => (i < head ? l : l.filter((_, k) => k !== col)))))); assert.deepEqual([first.y.cash.ok, first.y.cash.need], [false, 'left']);
  const full = await bare.give('잔액있음.csv', csv(rows)); assert.deepEqual(['start', 'accounts', 'monthly', 'sale', 'rest'].map(k => full.y.cash[k]), ['start', 'accounts', 'monthly', 'sale', 'rest'].map(k => y.first.y.cash[k]));
});

test('면세사업자에게는 현황신고에 옮겨 적을 금액을 준다', async t => {
  let book; const y = await shop(t, {at: '2027-01-20', parts: [{...Y, snap: (b, ...more) => { book = b; return Y.snap(b, ...more); }}]}), me = '333-93-12345'; // 가운데 두 자리가 90번대면 개인 면세사업자다
  await y.give('매출전자계산서목록.xls', F.xls([F.invoices('io', [['2026-03-02', '20260302-10000000-00000001', '222-22-22222', '알파상사', 1200000, 0, '강의'], ['2026-08-03', '20260803-10000000-00000002', '222-22-22222', '알파상사', 800000, 0, '강의']], {free: true, me})]));
  await y.give('매입전자세금계산서목록.xls', F.xls([F.invoices('ii', [['2026-05-04', '20260504-20000000-00000003', '444-44-44444', '만든가구', 300000, 30000, '책상']], {me})]));
  await y.give('현금영수증매출.xls', F.xls([F.cashes([['2026-05-05 11:00', 330000, 'c1'], ['2026-09-05 11:00', 110000, 'c2']])])); const r = await y.give('사업용신용카드.xls', F.xls([F.bizCards([['2026-05-06', '만든문구', '555-55-55555', 20000, 2000]])]));
  const {form} = r.y; assert.deepEqual([form.key, form.year, form.from, form.to, form.sold, form.all], ['shop-2026Y', '2026', '2026-01-01', '2026-12-31', [['현금영수증을 끊은 돈', 440000], ['계산서를 끊은 돈', 2000000]], 2440000]); assert.deepEqual(form.bought, [['세금계산서로 산 돈', 330000], ['카드와 현금영수증으로 산 돈', 22000]]);
  assert.deepEqual(form.miss, ['2026-01', '2026-02', '2026-04', '2026-06', '2026-07', '2026-10', '2026-11', '2026-12']); assert.equal(sum(form.sold, ([, g]) => g), form.all); assert.deepEqual([r.due('shop-2026Y').date, r.due('vat-2026H2')], ['2027-02-10', undefined]);
  // 8월 뒤로는 파일에 거래가 하나도 없다. 빠진 것은 「오늘」의 부가세 줄과 같은 눈(solio-tax-reach.cjs)으로 본다
  assert.deepEqual([form.gaps.sure, form.gaps.late, form.gaps.empty], [true, null, ['2026-04', '2026-06', '2026-07', '2026-10', '2026-11', '2026-12']]);
  // 7월에 일반과세자가 된 해의 현황신고에는 면세로 지낸 여섯 달의 것만 적는다
  const half = Y.snap({...book, kinds: [{from: '', kind: 'free'}, {from: '2026-07-01', kind: 'normal'}]}).form; assert.deepEqual([half.key, half.from, half.to, half.sold, half.all, half.miss], ['shop-2026H1', '2026-01-01', '2026-06-30', [['현금영수증을 끊은 돈', 330000], ['계산서를 끊은 돈', 1200000]], 1530000, ['2026-01', '2026-02', '2026-04', '2026-06']]);
  // 신고했다고 적으면 달력에 남고, 옮겨 적을 금액은 내려간다
  const done = await y.act('paid', {key: 'shop-2026Y'}); assert.deepEqual([done.file, done.due('shop-2026Y').done, done.y.form], [true, true, null]); assert.ok((await y.undo(done)).y.form);
  // 기한을 넘기면 두 주 동안은 옮겨 적을 금액까지, 그 뒤에는 달력에만 남는다
  y.day('2027-02-24'); let late = await y.now(); assert.deepEqual([late.y.form.all, late.due('shop-2026Y').late], [2440000, true]); y.day('2027-02-25'); late = await y.now(); assert.deepEqual([late.y.form, late.due('shop-2026Y').late], [null, true]);
  late = await y.act('paid', {key: 'shop-2026Y'}); assert.deepEqual([late.file, late.due('shop-2026Y').done, late.due('shop-2026Y').paid.date], [true, true, '2027-02-10']);
});

test('기간이 다 가기 전에 받은 파일뿐이면 달력도 그렇게 말하고, 다시 받아 넣으시면 그 말이 사라진다', async t => {
  const y = await shop(t, {at: '2026-12-19', kind: 'normal'}), sold = F.xls([F.cashes(['07', '08', '09', '10', '11', '12'].map((m, i) => [`2026-${m}-05 11:00`, 2200000, 'c' + i]))]), more = /아직 장부에 없는 거래가 있어 더 나올 수 있습니다\.$/, vat = r => r.due('vat-2026H2'); await y.give('현금영수증매출.xls', sold);
  // 하반기가 가는 동안에는 말하지 않는다. 해가 바뀌면 12월 19일 뒤의 거래가 장부에 없다
  const see = async d => { y.day(d); return y.now(); }, [before, after] = [await see('2026-12-24'), await see('2027-01-06')]; assert.deepEqual([before, after].map(r => more.test(vat(r).why)), [false, true]);
  y.day('2027-01-20'); const full = await y.give('다시받은현금영수증.xls', sold); assert.deepEqual([more.test(vat(full).why), vat(full).g], [false, vat(after).g]);
});

test('상반기에 세금계산서를 발급한 간이과세자의 7월 신고는, 해가 바뀌어도 고지서로 바뀌지 않는다', async t => {
  const y = await shop(t, {at: '2026-07-20', kind: 'simple'}); await y.give('매출전자세금계산서목록.xls', F.xls([F.invoices('io', [['2026-03-02', '20260302-10000000-00000001', '222-22-22222', '알파상사', 60000000, 6000000, '납품']])]));
  const half = r => { const v = r.due('pre-2026-07'); return [v.type, v.name, v.g, v.act, /7월에 한 번 신고하고 냅니다/.test(v.why)]; }, summer = await y.now(); assert.deepEqual(half(summer), ['vat', '2026년 상반기 부가세', summer.due('pre-2026-07').g, 'both', true]); assert.ok(summer.due('pre-2026-07').g > 0);
  y.day('2027-01-08'); await y.give('현금영수증매출.xls', F.xls([F.cashes([['2026-09-05 11:00', 330000, 'c1'], ['2026-12-05 11:00', 330000, 'c2']])])); const winter = await y.now(); assert.deepEqual([half(winter), winter.due('pre-2026-07').late], [half(summer), true]);
});

test('같은 매출이라고 하신 것은 현황신고에도 한 번만 적는다. 장부가 말하는 면세 수입 금액과 늘 같다', async t => {
  // 5월 5일에 현금영수증을 끊은 330,000원이 다음 날 통장에 들어왔다
  const y = await shop(t, {at: '2027-01-20'}), all = r => [r.y.form.all, r.snap.filing.form[0][1]]; await y.give('매출전자계산서목록.xls', F.xls([F.invoices('io', [['2026-03-02', '20260302-10000000-00000001', '222-22-22222', '알파상사', 1200000, 0, '강의']], {free: true, me: '333-93-12345'})])); await y.give('현금영수증매출.xls', F.xls([F.cashes([['2026-05-05 11:00', 330000, 'c1'], ['2026-09-05 11:00', 110000, 'c2']])]));
  const r = await y.give('통장.csv', csv([['2026-05-06 10:00', '박손님', 0, 330000, 1330000], ['2026-06-08 10:00', '김가상', 150000, 0, 1180000]])), q = r.snap.filing.asks.find(v => v.type === 'dup'); assert.deepEqual(all(r), [1970000, 1970000], '고르시기 전에는 매출이 더 많은 쪽이다');
  assert.equal((await y.x.act('pick', {group: q.key, ans: 'same', key: '2026Y'})).ok, true); const same = await y.now(); assert.deepEqual([all(same), same.y.form.sold], [[1640000, 1640000], [['현금영수증을 끊은 돈', 440000], ['계산서를 끊은 돈', 1200000]]]);
});

test('해가 바뀌고 과세 유형이 바뀌어도 그대로 선다. 자료가 없거나 다른 계정이면 값이 없다', async t => {
  const y = await shop(t, {at: '2026-12-31', kind: 'simple', bank: bankOf('2026-01-02', '2026-12-30')}), keys = r => r.y.dues.filter(v => v.date > '2026-12-31' && v.date < '2028' && ['vat', 'pre'].includes(v.type)).map(v => v.key); assert.deepEqual(keys(y.first), ['vat-2026Y', 'pre-2027-07']);
  y.day('2027-01-01'); let r = await y.now(); assert.deepEqual([keys(r), r.y.cash.ok, r.snap.filing.key], [['vat-2026Y', 'pre-2027-07'], true, '2026Y']); assert.equal(r.due('vat-2026Y').g, r.snap.filing.vat.due, '기간이 끝나면 신고할 금액 그대로다');
  // 7월에 일반과세자로 바뀌면 7월의 예정부과도 10월의 예정고지도 없고, 상반기와 하반기를 따로 신고한다
  y.day('2027-07-05'); await y.give('통장2.csv', csv(bankOf('2026-12-31', '2027-07-04', {start: 40000000}))); const k = await y.x.act('kind', {kind: 'normal', all: false}); assert.equal(k.ok, true); r = await y.now(); assert.deepEqual(r.y.dues.filter(v => ['vat', 'pre'].includes(v.type) && v.date > '2027-07').map(v => [v.key, v.date]), [['vat-2027H1', '2027-07-26'], ['vat-2027H2', '2028-01-25'], ['vat-2028H1', '2028-07-25']]);
  y.x.user = 'member-b'; y.x.generation = 2; const other = await y.x.tax.snapshot(); assert.deepEqual([other.parts.year ?? null, other.broken], [null, []]);
  y.x.user = 'member-a'; y.x.generation = 3; assert.equal((await y.now()).y.dues.length, r.y.dues.length);
});

test('통장 줄마다 그 돈이 무엇인지 가른다. 카드로 쓴 것과 내 계좌끼리 옮긴 돈은 두 번 세지 않는다', async t => {
  let seen; const spy = {...Y, snap: (b, ...more) => { seen = b; return Y.snap(b, ...more); }}, one = {'2026-11-03': ['국민건강보험', 210000], '2026-11-04': ['국세 원천세', 33000], '2026-11-05': ['신한카드11월분', 700000], '2026-11-06': ['김가상', 0, 330000], '2026-11-09': ['만든자동차보험', 90000], '2026-11-11': ['김가상', 400000], '2026-11-12': ['근로장려금', 0, 500000], '2026-11-13': ['신한카드 결제취소', 0, 45000]};
  const y = await shop(t, {bank: bankOf('2026-09-01', '2026-12-18', {extra: one}), parts: [spy]}); let r = await y.give('사업용신용카드.xls', F.xls([F.bizCards([['2026-10-20', '만든문구', '555-55-55555', 200000, 20000]])]));
  const rows = Y.rowsOf(seen), what = word => { const v = rows.find(x => x.name.includes(word)); return v && [v.what, v.cat]; }; assert.deepEqual(['비씨카드', '국민건강보험', '국세 원천세', '신한카드', '만든빌딩', '대출이자', '자동차보험', '결제취소'].map(what).map((v, i) => (i < 7 ? v : v[0])), [['card', '매출'], ['ins', '보험'], ['hold', '세금'], ['out', '카드값'], ['out', '월세'], ['out', '이자'], ['out', '보험'], 'back'], '카드사가 돌려준 돈은 매출이 아니다');
  assert.equal(rows.some(v => v.name.includes('만든문구')), false, '카드로 쓴 것은 통장의 돈이 아니다'); const {start} = r.y.cash; assert.equal(start, bankOf('2026-09-01', '2026-12-18', {extra: one}).at(-1)[4]);
  // 다른 계좌의 파일을 더하면, 그 계좌로 옮긴 돈은 나간 돈이 아니라 옮긴 돈이 된다
  const save = Buffer.from('\uFEFF' + F.csv(F.bank([['2026-11-11 10:00', '김가상', 0, 400000, 400000], ['2026-12-11 10:00', '예금이자', 0, 310, 400310]], {no: '999-888-777666'}))); r = await y.give('적금.csv', save); assert.deepEqual([r.y.cash.start, r.y.cash.accounts.length, Y.rowsOf(seen).filter(v => v.what === 'move').length], [start + 400310, 2, 2]);
});

test('손으로 적은 예정고지는 장부가 읽는 통장 줄이 되고, 통장에 그 돈이 보이면 비킨다', () => {
  const line = (paid, raws = []) => Y.lines({paid}, raws).map(r => [r.id, r.date, r.g, r.dir]), raw = (date, g, name) => ({id: 'r', kind: 'bank', dir: 'out', date, g, name, memo: ''}), one = [{id: 'pre-2026-10', date: '2026-10-20', g: 1080000}];
  assert.deepEqual(line(one), [['pre-2026-10', '2026-10-20', 1080000, 'out']]); assert.deepEqual(line([{id: 'pre-2026-07', date: '2026-07-20', g: 620000}]), [['pre-2026-07', '2026-07-20', 620000, 'out']]); assert.deepEqual(line([{id: 'pre-2026-10', date: '2026-11-15', g: 1080000}]), [['pre-2026-10', '2026-10-26', 1080000, 'out']], '늦게 적으시면 기한에 내신 것으로 둔다'); assert.deepEqual(line([{id: 'vat-2026H1', date: '2026-07-20', g: 5}, {id: 'mid-2026', date: '2026-11-20', g: 5}, {id: 'pre-2026-04', date: '2026-04-20'}]), []); assert.deepEqual(Y.lines({}, []), []);
  assert.deepEqual([line(one, [raw('2026-10-26', 1080000, '국세')]), line(one, [raw('2026-10-26', 1080000, '국세 부가세')])], [[], []]); assert.equal(line(one, [raw('2026-10-26', 990000, '국세')]).length, 1, '금액도 말도 다르면 다른 세금이다'); assert.equal(line(one, [raw('2026-09-28', 1080000, '국세')]).length, 1);
  // 장부가 이미 뺀 것이 적으신 금액에 못 미치면 나머지만 준다. 금액을 적지 않으셔서 예상을 적어 둔 것이면 통장의 것을 다 낸 것으로 본다
  const left = (...raws) => line(one, raws).map(l => l[2]), day = '2026-10-26'; assert.deepEqual([left(raw(day, 990000, '국세 부가세')), left(raw(day, 990000, '국세 부가세'), raw('2026-10-27', 90000, '국세 부가세 예정고지')), left(raw(day, 1079500, '국세 부가세')), line([{...one[0], guess: true}], [raw(day, 990000, '국세 부가세')])], [[90000], [], [], []]);
  // 원천세와 종합소득세, 다른 때의 부가세는 금액이 같아도 장부가 빼지 않은 돈이다
  assert.deepEqual(['국세 원천세', '국세 소득세', '국세 부가세 1기', '국세 부가세 2025년 2기', '국세 부가세 확정', '국세 부가세 체납', '국세 부가세 가산세'].filter(name => left(raw(day, 1080000, name))[0] !== 1080000), []); assert.deepEqual(['국세 부가세 2기', '국세 부가세 2026년 2기 예정고지', '국세 부가세 202610'].filter(name => left(raw(day, 1080000, name)).length), []);
  // 「국세 체납」은 장부가 여쭙지 않고 미리 낸 부가세로도 보지 않는다. 남은 600,000원과 금액이 같아도 줄을 준다. 「국세」뿐이면 장부가 여쭙고 있어 비킨다
  const rest = name => line([{id: 'pre-2026-10', date: '2026-10-26', g: 1000000}], [raw('2026-10-20', 400000, '국세 부가세 예정고지'), raw('2026-10-22', 600000, name)]).map(l => l[2]); assert.deepEqual(['국세 체납', '국세 가산세', '국세 기한후납부', '국세'].map(rest), [[600000], [600000], [600000], []]);
  // 10일이 되기 전에 나간 부가세는 장부가 무엇이었는지 여쭙는다. 금액이 같을 때만 같은 돈이고, 예정고지라고 적혀 있으면 여쭙지 않는다
  assert.deepEqual([['국세 부가세', 1080000], ['국세 부가세', 500000], ['국세 부가세 예정고지', 500000]].map(([name, g]) => left(raw('2026-10-05', g, name))), [[], [1080000], [580000]]);
  // 4월의 원천세가 예정고지와 같은 금액이다
  assert.deepEqual(line([{id: 'pre-2026-04', date: '2026-04-20', g: 600000}], [raw('2026-04-10', 600000, '국세 원천세')]), [['pre-2026-04', '2026-04-20', 600000, 'out']]);
});

test('받을 돈은 세금계산서와 매출 관리 가운데 한 곳에서만 온다. 같은 곳의 같은 금액이 두 장이고 한 건만 매출 관리에 적으셨으면 둘 다 센다', async t => {
  const {MOON} = require('./helpers/solio-bill-book.cjs'), path = require('node:path'), fs = require('node:fs'), {runLedger} = require('../src/revenue-ledger.cjs');
  const y = await shop(t, {bank: bankOf('2026-09-01', '2026-12-18'), parts: [require('../src/solio-bill.cjs'), Y]}), {x} = y, base = path.join(x.dir, 'ud'), home = path.join(base, 'BillingAssistant');
  const put = async v => { const r = await x.act('bill.put', {date: '2026-12-10', g: 550000, added: true, claim: '02', ...v}); assert.equal(r.ok, true, r.message); }, owed = r => r.y.cash.items.filter(i => i.type === 'owed').map(i => [i.name, i.date, i.g]);
  const note = (id, ref, due) => { const root = path.join(home, fs.readdirSync(home)[0], 'Revenue'); runLedger(root, 'add', {entry: {id, ref, type: '매출', date: '2026-12-10', dept: '일반', currency: 'KRW', amount: '550000', due}}, x.at, undefined, base, () => []); later(path.join(root, 'revenue.sqlite')); };
  await put({no: MOON.no, name: MOON.name, boss: '홍길동', mail: '', item: '첫 촬영', due: '2027-01-08'}); await put({who: (await y.now()).snap.parts.bill.whos[0].id, item: '둘째 촬영', due: '2027-01-20'});
  const sent = await x.act('bill.sent', {mark: (await y.now()).snap.parts.bill.mark}); assert.equal(sent.ok, true, sent.message); assert.deepEqual(owed(await y.now()), [[MOON.name, '2027-01-08', 550000], [MOON.name, '2027-01-20', 550000]]);
  // 한 건만 적으셨으면 그 한 장만 매출 관리의 것으로 바뀐다. 적으신 날이 그 돈의 날이다
  note('S1', '달빛상사-둘째', '2027-01-22'); assert.deepEqual(owed(await y.now()), [[MOON.name, '2027-01-08', 550000], ['달빛상사-둘째', '2027-01-22', 550000]]);
  note('S2', '달빛상사-첫째', '2027-01-11'); assert.deepEqual(owed(await y.now()), [['달빛상사-첫째', '2027-01-11', 550000], ['달빛상사-둘째', '2027-01-22', 550000]]);
});

test('매출 관리의 돈은 없으면 비워 두고, 예정 지출의 일정번호는 읽을 수 있는 말일 때만 이름으로 쓴다', () => {
  assert.deepEqual([Y.readMoney(undefined), Y.readMoney({kind: '', owed: [], fixed: [], plans: []})], Array(2).fill({owed: [], fixed: [], plans: []}));
  const name = id => Y.readMoney({plans: [{name: id, date: '2027-01-20', g: 300000}]}).plans[0].name; assert.deepEqual(['새-의자', '1월_월세', 'A-12', '3', 'chair'].map(name), ['새 의자', '1월 월세', '예정 지출', '예정 지출', '예정 지출']);
});

test('급여 갈래의 값: 뗀 세금은 보낸 달마다 모으고, 직원을 적기 전의 달은 뺀다', () => {
  const none = {held: [], ins: [], papers: []}; assert.deepEqual([undefined, null, {}].map(v => Y.readWage(v)), [{...none, lost: true}, {...none, lost: true}, none], '그 갈래는 직원이 없어도 값을 준다. 값이 없으면 멈춘 것이다');
  const row = (more = {}) => ({code: 'A01', work: '2026-12', n: 1, pay: 2300000, a: 100, b: 10, ...more}), v = {
    // 9월의 것은 직원을 적으시기 전에 기한이 지났다. 12월에는 하루 일한 분과, 기한이 지난 뒤에 적으신 분의 것이 함께 있다. 8월에는 냈다고 적으신 것만 남았다
    withheld: [held('2026-09', 100, 10, {before: true, due: '2026-10-12'}), held('2026-10', 100, 10, {due: '2026-11-10'}), held('2026-12', 100, 10), held('2026-12', 0, 0, {code: 'A03', work: '2026-11', pay: 150000, wait: true}), held('2026-12', 70, 7, {late: true})], taxed: {'2026-08': {at: '2026-09-09', a: 50, b: 5}, '2026-10': {at: '2026-11-09', a: 100, b: 10}}, taxes: [{month: '2026-12', yearly: true, quits: true}],
    months: [['2026-09', 1], ['2026-10', 1], ['2026-11', 0], ['2026-12', 2]].map(([month, n]) => ({month, n, ins: 400, done: {ins: month < '2026-11'}})), insured: [{month: '2026-09', before: true, paid: null}, {month: '2026-10', paid: {at: '2026-11-10'}}, {month: '2026-11', paid: null}],
    papers: [{key: 'o', from: '2026-01', to: '2026-06', daily: false, done: false, before: true}, {key: 'p', from: '2026-07', to: '2026-12', daily: false, done: true, rows: []}, {key: 'work:2026-12', from: '2026-12', to: '2026-12', due: '2027-01-15', daily: true, work: true, done: false}, {key: 'q', from: '2026-11', to: '2026-11', daily: true, done: true, rows: [], n: 0, sum: 0, gone: true}],
  }, r = Y.readWage(v);
  assert.deepEqual(r.held, [{who: 'crew', month: '2026-08', n: 0, pay: 0, a: 0, b: 0, rows: [], said: {at: '2026-09-09', a: 50, b: 5}}, {who: 'crew', month: '2026-10', n: 1, pay: 2300000, a: 100, b: 10, rows: [row({work: '2026-10'})], said: {at: '2026-11-09', a: 100, b: 10}},
    {who: 'crew', month: '2026-12', n: 2, pay: 4750000, a: 170, b: 17, rows: [row(), row({code: 'A03', work: '2026-11', pay: 150000, a: 0, b: 0, wait: true}), row({a: 70, b: 7, late: true})], yearly: true, quits: true}]);
  assert.deepEqual([r.ins, r.papers], [[{month: '2026-10', g: 400, done: '2026-11-10'}, {month: '2026-11', g: 400, done: false}, {month: '2026-12', g: 400, done: false}], [{from: '2026-01', to: '2026-06', daily: false, done: false, before: true}, {from: '2026-07', to: '2026-12', daily: false, done: true, before: false}, {from: '2026-12', to: '2026-12', daily: true, done: false, before: false, work: true, due: '2027-01-15'}]], '적어 내신 급여를 모두 거두신 서류는 급여의 줄이 고쳐 내시라고 말한다');
});

test('급여 갈래의 값: 앞으로 보낼 급여와 보냈다고 적으신 급여', () => {
  assert.deepEqual([undefined, {}, {slips: [], staff: []}].map(Y.readCrew), [undefined, undefined, undefined], '앞으로의 급여를 주지 않으면 급여도 통장에서 찾은 대로 센다'); assert.deepEqual(Y.readCrew({ahead: []}), {names: [], seen: [], ahead: [], sent: []});
  const slip = (id, name, sent, send, more) => ({id, name, month: sent.slice(0, 7), sent, g: send + 100, cut: 100, send, daily: false, bank: false, ...more}), v = {staff: [{id: 's1', name: '김가상', kind: 'month', payday: 31, start: '2026-10-05'}, {id: 's2', name: '이가상', kind: 'hour', payday: 10, end: '2026-11-30'}, {id: 'p1', name: '정모의', kind: 'day'}], ahead: [{who: 's1', name: '김가상', month: '2026-12', day: '2026-12-31', g: 2300000}, {who: 's1', name: '김가상', month: '2027-01', day: '2027-01-31', g: 0}],
    slips: [slip('s1.2026-11', '김가상', '2026-11-30', 2300000, {bank: true}), slip('d7', '정모의', '2026-12-05', 90000, {daily: true}), slip('s2.2026-11', '이가상', '2026-12-10', 0)]};
  assert.deepEqual(Y.readCrew(v), {names: ['김가상', '이가상'], seen: [], ahead: [{who: 's1', name: '김가상', day: '2026-12-31', g: 2300000, on: 31, start: '2026-10-05', wavy: false}], sent: [{who: 's1', name: '김가상', day: '2026-11-30', g: 2300000, bank: true, daily: false, wavy: false}, {who: 'd7', name: '정모의', day: '2026-12-05', g: 90000, bank: false, daily: true, wavy: false}]}, '보낼 돈이 없는 급여는 통장에서 나가지 않는다. 그만두신 분의 이름도 안다');
  // 적지 않으신 달이 넷(8, 9, 11, 12월)이고 10월은 주지 않으셨다. 앞날에 없는 8, 9, 11월은 급여 갈래가 통장에서 본 것이다. 8월은 들어오신 달이라 일한 날만큼이고, 다른 달은 12월의 금액으로 어림한다
  const from = {staff: [{id: 's3', name: '박가상', kind: 'hour', payday: 25, start: '2026-08-10'}], ahead: [{who: 's3', name: '박가상', month: '2026-12', day: '2026-12-25', g: 2000000}], skips: [{id: 's3.2026-10'}]}, first = {id: 's3.2026-08', who: 's3', name: '박가상', month: '2026-08', day: '2026-08-25', left: 3, slip: {send: 1400000}}, seen = pay => Y.readCrew({...from, pays: [{...first, ...pay}]}).seen.map(({who, name, wavy, ...a}) => { assert.deepEqual([who, name, wavy], ['s3', '박가상', true]); return a; });
  const rest = [{day: '2026-09-25', g: 2000000}, {day: '2026-11-25', g: 2000000}]; assert.deepEqual(seen({saw: {date: '2026-08-26', g: 1395000}}), [{day: '2026-08-25', g: 1395000}, ...rest], '첫 달은 통장에 나간 금액이다'); assert.deepEqual(seen({saw: {date: '2026-08-26', g: 3500000, n: 2}}), [{day: '2026-08-25', g: 1400000}, ...rest], '여러 분의 것이 한 줄로 나갔으면 그분의 몫이다');
  // 15일이 월급날인데 21일에 들어오신 분은 첫 달의 것만 다음 달로 밀려, 두 달 치가 같은 날에 나간다. 다음 달에 드리는 분은 저마다 그다음 달이다
  const two = (more, day) => Y.readCrew({staff: [{id: 's4', name: '최가상', kind: 'month', payday: 15, start: '2026-09-21', ...more}], ahead: [{who: 's4', name: '최가상', month: '2026-11', day: '2026-11-15', g: 1800000}], pays: [{who: 's4', name: '최가상', month: '2026-09', day, left: 1, slip: {send: 690000}, saw: {date: day, g: 690000}}]}).seen.map(a => [a.day, a.g]); assert.deepEqual([two({}, '2026-10-15'), two({lag: true}, '2026-10-15')], [[['2026-10-15', 690000], ['2026-10-15', 1800000]], [['2026-10-15', 690000], ['2026-11-15', 1800000]]]);
});
