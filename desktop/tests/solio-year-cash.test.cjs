'use strict';
// 솔리오 장부의 통장 앞일(src/solio-year-cash.cjs): 마지막 잔액, 달마다 나가는 돈, 석 달의 잔액, 모자란다고 말하는 문턱. 가게와 금액은 모두 지어낸 것이다
const test = require('node:test');
const assert = require('node:assert/strict');
const {LIMITS, onceOf, onDay, dayOf, datesOf, cashOf} = require('../src/solio-year-cash.cjs');
const {shift, gap} = require('../src/solio-tax-days.cjs');

const RENT = [1, 900000, '만든빌딩', '월세'], at = (list, key, v) => list.find(x => x[key] === v), pick = (list, ...keys) => list.map(x => keys.map(k => x[k]));
/* 날마다 같은 매출이 들어오고 같은 돈을 쓰며, 달마다 정해진 돈이 나가는 통장. 앞일을 손으로 셀 수 있다. soft: 매출을 카드사가 아니라 이체로 받는다 */
function bank({from = '2026-09-02', to = '2026-12-22', start = 1000000, daily = 100000, spend = 60000, monthly = [RENT], soft = false, acct = '1102', file = 'a', more = []} = {}) {
  const flows = [];
  for (let d = from; d <= to; d = shift(d, 1)) {
    if (daily) flows.push({date: d, dir: 'in', g: daily, ...(soft ? {name: '박가상', cat: '매출', what: 'sale'} : {name: '신한카드', cat: '카드 입금', what: 'card'})});
    if (spend) flows.push({date: d, dir: 'out', g: spend, name: '만든재료상', cat: '그 밖에', what: 'out'});
    for (const [n, g, name, cat, what = 'out'] of monthly) if (onDay(d.slice(0, 7), n) === d) flows.push({date: d, dir: 'out', g, name, cat, what});
    for (const f of more) if (f.date === d) flows.push({name: '만든상회', cat: '그 밖에', what: 'out', ...f});
  }
  let left = start; return flows.map((f, i) => ({...f, id: `${file}:${i}`, line: i + 2, time: '', memo: '', acct, file, left: (left += f.dir === 'in' ? f.g : -f.g)}));
}
const TODAY = '2026-12-24', see = (x = {}) => cashOf({today: TODAY, rows: bank(), ...x}), due = (g, more = {}) => ({type: 'vat', key: 'vat-2026H2', date: '2027-01-25', name: '2026년 하반기 부가세', act: 'both', done: false, g, ...more});

test('마지막 잔액에서 시작해 석 달의 끝까지 날마다 센다', () => {
  // 9월 2일부터 112일 동안 하루 40,000원이 남고 월세가 세 번 나갔다: 1,000,000 + 4,480,000 - 2,700,000
  const c = see(); assert.deepEqual([c.ok, c.at, c.until, c.days, c.start], [true, '2026-12-22', '2027-03-31', 112, 2780000]);
  assert.deepEqual([c.sale, c.rest, pick(c.monthly, 'key', 'name', 'cat', 'g', 'day', 'last', 'n')], [{day: 100000, month: 3000000, by: 30}, 1800000, [['만든빌딩|1', '만든빌딩', '월세', 900000, 1, '2026-12-01', 3]]]);
  // 12월에 남은 9일, 그 뒤로 31일, 28일, 31일이다. 1월 1일은 쉬는 날이고 2일과 3일이 주말이라 월세는 4일에 나간다
  assert.deepEqual(pick(c.months, 'month', 'left', 'sale', 'monthly', 'rest'), [['2026-12', 3140000, 900000, 0, -540000], ['2027-01', 3480000, 3100000, -900000, -1860000], ['2027-02', 3700000, 2800000, -900000, -1680000], ['2027-03', 4040000, 3100000, -900000, -1860000]]);
  assert.deepEqual([c.months[1].min, c.lowest], [{date: '2027-01-04', left: 2400000}, {date: '2027-01-04', left: 2400000}]); assert.deepEqual(pick(c.items, 'date', 'name', 'g'), [['2027-01-04', '만든빌딩', -900000], ['2027-02-01', '만든빌딩', -900000], ['2027-03-02', '만든빌딩', -900000]]);
  assert.equal(c.start + Object.values(c.sums).reduce((n, g) => n + g, 0), c.months.at(-1).left, '오갈 돈을 모두 더하면 마지막 날의 잔액이다');
  // 해가 바뀌었는데 자료가 12월 22일까지면, 지나간 12월은 따로 세우지 않고 이번 달에 더한다
  const next = see({today: '2027-01-04'}); assert.deepEqual(pick(next.months, 'month', 'to', 'left', 'sale', 'monthly', 'rest'), [['2027-01', '2027-01-31', 3480000, 4000000, -900000, -2400000], ['2027-02', '2027-02-28', 3700000, 2800000, -900000, -1680000], ['2027-03', '2027-03-31', 4040000, 3100000, -900000, -1860000]]);
  // 15일이 되기 전에는 다다음 달 말까지다
  assert.deepEqual([see({today: '2027-01-04'}).until, see({today: '2026-12-22'}).until], ['2027-03-31', '2027-03-31']); assert.equal(cashOf({today: '2026-12-10', rows: bank({to: '2026-12-09'})}).until, '2027-02-28');
});

test('달마다 나가는 날은 쉬는 날에 밀린 것까지 맞히고, 때가 되었는데 자료에 없으면 곧 나갈 것으로 본다', () => {
  assert.equal(dayOf(['2026-10-26', '2026-11-25', '2026-12-28']), 25, '10월 25일은 일요일이고 12월 25일은 성탄절이다'); assert.equal(dayOf(['2026-11-02', '2026-11-30', '2026-12-31']), 31, '10월 31일이 토요일이라 11월로 넘어간 말일'); assert.equal(dayOf(['2026-12-14']), 14);
  // 달을 넘겨 하루 밀렸거나 쉬는 날에 앞으로 당겨 나간 것이 섞여 있어도 정해 두신 날을 찾는다
  assert.deepEqual([['2026-10-01', '2026-11-02', '2026-12-01', '2027-01-01'], ['2026-10-30', '2026-12-01', '2026-12-31', '2027-02-01'], ['2026-09-30', '2026-10-30', '2026-11-30', '2026-12-31'], ['2026-10-24', '2026-11-25', '2026-12-24']].map(dayOf), [1, 31, 31, 24]);
  assert.deepEqual([onDay('2027-02', 31), onDay('2027-02', 10), onDay('2027-01', 1)], ['2027-03-02', '2027-02-10', '2027-01-04']);
  assert.deepEqual(datesOf({last: '2026-12-01', day: 1}, '2026-12-22', '2027-03-31'), ['2027-01-04', '2027-02-01', '2027-03-02']); assert.deepEqual(datesOf({last: '2026-11-02', day: 1}, '2026-12-22', '2027-01-31'), ['2026-12-23', '2027-01-04']);
  // 두 달에 한 번이거나 금액이 제각각인 곳, 달에 여러 번 가는 곳은 달마다 나가는 돈이 아니라 그때그때 쓰는 돈이다
  const more = [['2026-10-07', 120000], ['2026-12-08', 120000]].map(([date, g]) => ({date, dir: 'out', g, name: '만든정비소'})); assert.deepEqual(pick(see({rows: bank({more})}).monthly, 'name'), [['만든빌딩']]);
  const twice = ['2026-10-05', '2026-11-05', '2026-12-07'].map(date => ({date, dir: 'out', g: 33000, name: '만든정수기'})); assert.deepEqual(pick(see({rows: bank({more: twice})}).monthly, 'name', 'g', 'day'), [['만든빌딩', 900000, 1], ['만든정수기', 33000, 5]]);
  // 금액이 달마다 다른 카드값은 지난 세 번의 가운데 값이다
  const card = [['2026-10-14', 700000], ['2026-11-16', 1100000], ['2026-12-14', 800000]].map(([date, g]) => ({date, dir: 'out', g, name: '신한카드', cat: '카드값'})); assert.deepEqual(pick(see({rows: bank({more: card})}).monthly, 'key', 'g', 'day'), [['만든빌딩|1', 900000, 1], ['카드값 신한|14', 800000, 14]]);
});

test('카드값과 카드 지출이 함께 있어도 한 번만 센다', () => {
  const rows = bank({monthly: [RENT, [14, 800000, '신한카드', '카드값']]}), fixed = [{name: '만든통신', day: 20, g: 55000}, {name: '임차료 만든빌딩', day: 1, g: 900000}, {name: '세무 기장료', day: 25, g: 110000}], jan = c => c.items.filter(i => i.date.startsWith('2027-01')).map(i => [i.type, i.name, i.g]);
  // 카드로 쓴 것은 앞일에 따로 서지 않는다. 매출 관리에 적어 두신 통신비도 카드로 내시는 것이면 카드값에 들어 있다
  assert.deepEqual(jan(see({rows, fixed, cards: [{name: '만든통신', g: 55000}, {name: '만든문구', g: 12000}]})), [['monthly', '만든빌딩', -900000], ['monthly', '신한카드', -800000], ['plan', '세무 기장료', -110000]]);
  assert.deepEqual(jan(see({rows, fixed})).map(i => i[1]), ['만든빌딩', '신한카드', '만든통신', '세무 기장료']);
  assert.equal(see({rows}).rest, 1800000, '카드값은 그때그때 쓰는 돈에 들지 않는다');
});

test('통장 파일이 둘일 때: 다른 계좌는 더하고, 같은 계좌를 두 번 받은 것은 한 번만 센다', () => {
  // 매달 10일에 적금으로 300,000원을 옮긴다. 양쪽 파일이 다 있으면 나간 돈이 아니다
  const moves = ['2026-09-10', '2026-10-12', '2026-11-10', '2026-12-10'], main = bank({more: moves.map(date => ({date, dir: 'out', g: 300000, name: '김가상', what: 'move'}))}), save = bank({from: '2026-09-10', daily: 0, spend: 0, monthly: [], start: 0, acct: '2203', file: 'b', more: moves.map(date => ({date, dir: 'in', g: 300000, name: '김가상', what: 'move'}))});
  const two = see({rows: [...save, ...main]}); assert.deepEqual([two.start, two.accounts], [2780000, [{tail: '1102', left: 1580000, at: '2026-12-22'}, {tail: '2203', left: 1200000, at: '2026-12-10'}]]); assert.deepEqual([two.rest, two.months.at(-1).left], [1800000, 4040000], '하나의 통장일 때와 같다');
  // 기간이 겹치게 받은 같은 계좌. 한 파일은 새것부터 적혔고 계좌번호가 없다
  const all = bank(), part = all.filter(r => r.date >= '2026-11-15').map((r, i, l) => ({...r, id: 'c:' + i, file: 'c', acct: '', line: l.length - i})), once = see({rows: [...part, ...all]}); assert.deepEqual([once.start, once.accounts.length, once.months], [2780000, 1, see().months]);
  // 번호가 없는 두 계좌는 이어지지 않는 잔액으로 가른다
  const other = bank({start: 8000000, daily: 30000, spend: 10000, monthly: [], acct: '', file: 'd'}), blind = see({rows: [...all.map(r => ({...r, acct: ''})), ...other]}); assert.deepEqual([blind.accounts.length, blind.start], [2, 2780000 + 8000000 + 112 * 20000]);
  // 같은 날 같은 돈이 들어와 잔액까지 같아도, 번호가 다르면 다른 계좌다. 번호 없는 파일로 한 번 더 받은 것만 거른다
  const twin = (acct, file, n = 1) => Array.from({length: n}, (_, i) => ({id: file + i, date: '2026-12-22', time: '', line: 2 + i, file, dir: 'in', g: 1000000, left: 1000000, acct, name: '박가상', memo: '', cat: '매출', what: 'sale'})), three = see({rows: [...all, ...twin('3301', 'x'), ...twin('4402', 'y')]}); assert.deepEqual([three.start, pick(three.accounts, 'tail', 'left')], [4780000, [['1102', 2780000], ['3301', 1000000], ['4402', 1000000]]]);
  assert.deepEqual([see({rows: [...all, ...twin('3301', 'x'), ...twin('만든은행', 'z')]}).start, see({rows: [...all, ...twin('33**01', 'x'), ...twin('만든은행', 'z')]}).start], [3780000, 3780000]); const mixed = [...twin('3301', 'x'), ...twin('', 'z', 2)], left = onceOf(mixed); assert.deepEqual([left.map(r => r.file), onceOf(left).length], [['z', 'z'], 2], '번호 없는 쪽의 줄이 더 많으면 그쪽을 남기고, 다시 걸러도 같다');
  // 잔액 칸이 없는 파일로 받으셨다가 잔액이 나오는 파일로 다시 받으셨다. 잔액 없는 파일이 둘이어도 한 번만 센다. 계좌번호가 서로 다르면 다른 계좌라 잔액을 모르는 것이다
  const bare = (file, acct) => all.map(r => ({...r, id: file + r.line, file, acct, left: null})); for (const more of [bare('g', ''), bare('g', '1102'), [...bare('g', ''), ...bare('h', '1102')]]) { const c = see({rows: [...more, ...all]}); assert.deepEqual([c.start, c.accounts.length, c.months], [2780000, 1, see().months]); }
  assert.equal(see({rows: [...bare('g', '3301'), ...all]}).need, 'left');
  // 시각까지 적혀 있고 서로 다르면, 금액이 같아도 앞의 파일을 받으신 뒤에 나간 돈이다. 시각을 모르면 같은 줄로 본다
  const [last] = bank({more: [{date: '2026-12-22', dir: 'out', g: 900000, name: '만든빌딩'}]}).slice(-1), pair = (time, more = {}) => onceOf([{...last, time: '09:00'}, {...last, id: 'b:1', file: 'b', line: 2, left: null, time, name: '김가상', ...more}]).length; assert.deepEqual([pair('15:00'), pair('09:00:41'), pair('')], [2, 1, 1]);
  assert.equal(see({rows: [...all, {...last, id: 'b:1', file: 'b', line: 2, left: null, time: '15:00'}].map(r => (r.file === 'a' ? {...r, time: '09:00'} : r))}).need, 'left', '그 뒤의 잔액은 모른다');
  // 자주 쓰는 계좌 하나만 오래된 자료면 지금 잔액을 모른다
  const stale = see({rows: [...all, ...bank({to: '2026-12-02', start: 1234567, acct: '3304', file: 'e'})]}); assert.deepEqual([stale.ok, stale.need, stale.at], [false, 'old', '2026-12-02']);
});

test('은행마다 적는 차례가 달라도 마지막 잔액을 안다', () => {
  let s = 77; const rnd = n => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s >> 8) % n; }, all = bank({more: [{date: '2026-12-22', dir: 'out', g: 145000}, {date: '2026-12-22', dir: 'in', g: 33000, what: 'sale'}]}), want = JSON.stringify(see({rows: all}).months);
  assert.equal(JSON.stringify(see({rows: all.map((r, i) => ({...r, line: all.length - i}))}).months), want, '새것부터 적힌 파일');
  for (let i = 0; i < 10; i++) { const mix = [...all]; for (let k = mix.length - 1; k > 0; k--) { const j = rnd(k + 1); [mix[k], mix[j]] = [mix[j], mix[k]]; } assert.equal(JSON.stringify(see({rows: mix}).months), want, '받은 차례가 섞여도 같다'); }
  // 같은 날의 차례가 뒤섞여 적혔어도 줄마다의 잔액을 이어 마지막 잔액을 찾는다
  const swap = all.map(r => ({...r, line: Number(r.date.replaceAll('-', '')) * 10 + rnd(9)})); assert.equal(see({rows: swap}).start, all.at(-1).left);
});

test('자료가 모자라면 앞일을 말하지 않고 무엇이 있어야 하는지 준다', () => {
  assert.deepEqual(see({rows: []}), {ok: false, need: 'none', at: ''}); const all = bank();
  assert.equal(see({rows: all.map((r, i) => (i === 200 ? {...r, doubt: true} : r))}).need, 'doubt', '읽은 금액을 아직 확인하지 않으셨다'); assert.equal(see({rows: all.map(r => ({...r, left: null}))}).need, 'left');
  assert.deepEqual([see({today: '2027-01-05'}).ok, see({today: '2027-01-06'})], [true, {ok: false, need: 'old', at: '2026-12-22', n: 1}], '두 주까지다');
  assert.deepEqual([see({rows: bank({from: '2026-11-26'})}), see({rows: bank({from: '2026-11-25'})}).ok], [{ok: false, need: 'short', at: '2026-12-22', days: 27, n: 1}, true], '28일치부터다');
  // 마지막 줄의 잔액이 비었으면 같은 날 앞 줄의 잔액을 지금 잔액으로 쓰지 않는다. 뒤의 줄에 잔액이 있으면 그것이 지금 잔액이다
  const last = all.at(-1), blank = {...last, id: 'z', line: 9999, dir: 'out', g: 800000, left: null}; assert.deepEqual([see({rows: [...all, blank]}).need, see({rows: [...all, {...blank, file: 'b', line: 1}]}).need, see({rows: all.map((r, i) => (i === all.length - 2 ? {...r, left: null} : r))}).start], ['left', 'left', 2780000]);
  // 한동안 쓰지 않은 계좌도 같다. 11월 17일의 1,000,000원 뒤에 900,000원이 나간 줄이 있으면, 그 계좌의 1,000,000원을 지금 있는 돈으로 세지 않는다
  const idle = left => see({rows: [...all, {id: 'y1', date: '2026-11-17', dir: 'in', g: 1000000, left: 1000000}, {id: 'y2', date: '2026-11-18', dir: 'out', g: 900000, left}].map((r, i) => (r.file ? r : {...r, acct: '9001', file: 'y', line: i, time: '', name: '만든상회', memo: '', cat: '그 밖에', what: r.dir === 'in' ? 'else' : 'out'}))}); assert.deepEqual([idle(null).need, idle(100000).start], ['left', 2880000]);
  // 가운데가 비었으면 이어지는 날부터만 자료로 본다
  const hole = see({rows: [...all.filter(r => r.date < '2026-10-10'), ...all.filter(r => r.date > '2026-11-30')]}); assert.deepEqual([hole.need, hole.days], ['short', 22]);
});

test('모자란다고 말하는 문턱: 넉넉히 보아도 모자랄 때만 말한다', () => {
  // 월세가 20일에 나가는 가게. 1월 25일의 잔액은 세금이 없으면 1,880,000 + 34일 x 40,000 - 900,000 = 2,340,000원이고, 그 뒤로는 다음 월세까지 는다
  const rent = [20, 900000, '만든빌딩', '월세'], pay = (dues, x = {}) => see({rows: bank({monthly: [rent], ...x}), dues}), c = pay([due(5000000)]); assert.deepEqual([c.start, c.limit, c.missed], [1880000, 100000, 0]);
  assert.deepEqual([c.short, c.tight], [{date: '2027-01-25', g: 2660000, sums: {sale: 3400000, owed: 0, monthly: -900000, plan: 0, rest: -2040000, tax: -5000000}}, null]); assert.equal(c.start + Object.values(c.short.sums).reduce((n, g) => n + g, 0), -2660000);
  const no = (r, date, g) => { assert.equal(r.short, null); assert.deepEqual(r.tight, date ? {date, g} : null); };
  no(pay([due(2440000)]), '2027-01-25', 100000); assert.equal(pay([due(2441000)]).short.g, 101000, '10만 원을 넘어야 말한다');
  no(pay([due(5000000, {now: 1000000})]), '2027-01-25', 2660000); // 지금까지 쌓인 세금만으로는 모자라지 않는다
  no(pay([due(6000000, {date: '2027-03-02'})]), '2027-03-22', 3220000); // 두 달 뒤의 일이다
  no(pay([due(9000000)], {from: '2026-10-25'})); assert.ok(pay([due(9000000)], {from: '2026-10-24'}).short, '60일치부터 말한다');
  no(pay([due(5000000)], {more: [{date: '2026-11-10', dir: 'out', g: 9000000}, {date: '2026-11-11', dir: 'in', g: 9000000, what: 'else'}]})); // 마이너스 통장
  // 그날 안에 다시 채우셨어도 0원 밑으로 내려간 적이 있으면 마이너스 통장이다. 석 달이 넘은 일은 보지 않는다
  assert.deepEqual(['2026-12-10', '2026-09-10'].map(date => see({rows: bank({more: [{date, dir: 'out', g: 9000000}, {date, dir: 'in', g: 9000000, what: 'else'}]})}).minus), [true, false]);
  // 60일이 넘고 90일이 안 되면 한 달에 나가는 돈(월세 900,000 + 쓰는 돈 1,800,000)의 10%가 문턱이다
  const few = pay([due(5000000)], {from: '2026-10-10'}); assert.deepEqual([few.missed, few.limit], [null, 270000]);
  // 씀씀이가 고르지 않은 통장은 지난 30일을 거꾸로 세어 빗나간 만큼 문턱이 오른다. 10월과 11월 5일에 1,100,000원씩 나갔는데 12월에는 나가지 않아 그만큼 적게 보았다
  const wavy = pay([due(5000000)], {start: 3000000, more: [{date: '2026-10-05', dir: 'out', g: 1100000}, {date: '2026-11-05', dir: 'out', g: 1100000}]}); assert.deepEqual([wavy.missed, wavy.limit, wavy.short.g > wavy.limit], [1100000, 1100000, true]);
  // 카드값이 20만 원이었던 달과 100만 원이었던 달이 있으면, 다음 달에 20만 원만 나가도 모자랄 때만 말한다
  const cards = (start, g = 200000) => cashOf({today: TODAY, rows: bank({from: '2026-10-10', to: '2026-12-23', start, daily: 0, spend: 1, monthly: [], more: [{date: '2026-11-02', dir: 'out', g, name: '신한카드', cat: '카드값'}, {date: '2026-12-02', dir: 'out', g: 1000000, name: '신한카드', cat: '카드값'}]})}), ok = cards(1650075); assert.deepEqual([ok.start, ok.limit, pick(ok.monthly, 'g'), ok.short, ok.tight.date], [450000, 100000, [[600000]], null, '2027-03-31']); assert.equal(cards(1300075).short.g, 500018, '10만 원이 남은 통장에서는 20만 원만 나가도 모자란다');
  // 이번에 낼 부가세에 아직 내지 않은 고지서의 몫이 들어 있으면, 많게 볼 때 그만큼을 던다. 고지서는 따로 빠진다
  assert.deepEqual(pick(see({dues: [due(5000000, {now: 3000000, still: 1000000}), due(4000000, {key: 'x', now: 500000, still: 900000})]}).items.filter(i => i.type === 'tax'), 'g', 'top'), [[-5000000, -2000000], [-4000000, 0]].map(([g, top]) => [g, top || -0]));
  // 여러 날 모자라면 처음 모자란 때의 가장 낮은 날을 말한다. 25일에 세금을 내고 28일에 카드값이 나간다
  const later = pay([due(5000000)], {start: 2200000, monthly: [rent, [28, 400000, '신한카드', '카드값']]}); assert.deepEqual([later.start, later.short.date, later.short.g], [1880000, '2027-01-28', 5000000 + 2 * 400000 + 900000 - 1880000 - 37 * 40000]);
  // 200,000원이 남은 통장이다. 카드값이 100,000원이었던 달과 700,000원이었던 달이 있어 12월 15일에는 400,000원으로 보지만, 100,000원만 나가면 모자라지 않는다. 24일에 500,000원이 나가면 어느 쪽이어도 모자라니 그날을 말한다
  const flat = (today, x = {}, adds = []) => cashOf({today, rows: bank({to: today, daily: 1, spend: 1, monthly: [], ...x}), adds: adds.map(([date, g], i) => ({id: 'a' + i, name: '새 기계', g, date, every: false}))}), bills = [['2026-10-15', 100000], ['2026-11-16', 700000]].map(([date, g]) => ({date, dir: 'out', g, name: '신한카드', cat: '카드값'}));
  const both = flat('2026-12-10', {from: '2026-10-01', start: 1000000, more: bills}, [['2026-12-24', 500000]]); assert.deepEqual([both.start, both.monthly[0].g, both.short.date, both.short.g], [200000, 400000, '2026-12-24', 700000]); no(flat('2026-12-10', {from: '2026-10-01', start: 1000000, more: bills}), '2027-02-15', 1000000);
  // 모자라는 돈이 딱 문턱이면 말하지 않는다
  const edge = g => flat(TODAY, {from: '2026-10-20', start: 200000}, [['2026-12-31', g]]); no(edge(300000), '2026-12-31', 100000); assert.deepEqual([edge(300001).short.date, edge(300001).short.g], ['2026-12-31', 100001]);
  assert.deepEqual([LIMITS.fresh, LIMITS.twice, LIMITS.ahead, LIMITS.won], [14, 60, 60, 100000]);
});

test('자료의 마지막 날에 오갈 돈은 통장에 보이지 않으면 다음 날 오가는 것으로 센다', () => {
  // 오늘 받은 파일의 잔액은 400,000원이고 오늘 나갈 500,001원은 아직 나가지 않았다
  const go = (adds, more = [], start = 400000) => cashOf({today: TODAY, rows: bank({from: '2026-10-20', to: TODAY, daily: 1, spend: 1, monthly: [], start, more}), adds: adds.map(([date, g], i) => ({id: 'a' + i, name: '새 의자', g, date, every: false}))}), plan = c => pick(c.items.filter(i => i.type === 'plan'), 'date', 'g');
  const c = go([[TODAY, 500001]]); assert.deepEqual([c.start, plan(c), c.short.date, c.short.g], [400000, [['2026-12-25', -500001]], '2026-12-25', 100001]);
  // 이미 나갔으면 다시 빼지 않는다
  const paid = go([[TODAY, 500001]], [{date: TODAY, dir: 'out', g: 500001, name: '만든가구'}], 900001); assert.deepEqual([paid.start, plan(paid), paid.short], [400000, [], null]);
  // 세금도 같다. 자료가 끝난 뒤로 날이 지났으면 다른 통장이나 카드로 내셨을 수도 있어, 많게 볼 때는 나간 것으로 세지 않는다
  const tax = (to, today) => pick(cashOf({today, rows: bank({to}), dues: [due(1000000, {date: to})]}).items.filter(i => i.type === 'tax'), 'date', 'g', 'top'); assert.deepEqual([tax('2026-12-22', '2026-12-22'), tax('2026-12-22', TODAY)], [[['2026-12-23', -1000000, -1000000]], [['2026-12-23', -1000000, 0]]]);
  // 내셨다고 적으신 날이 자료의 마지막 날인데 통장에 보이지 않는 것도 그렇다. 11월에 나간 「국세」가 이 세금이었는지 여쭙는 중인 것도 많게 볼 때는 빼지 않는다
  const top = more => pick(see({dues: [due(1000000, more)]}).items.filter(i => i.type === 'tax'), 'date', 'g', 'top'); assert.deepEqual([top({done: true, paid: {date: '2026-12-22', g: 1000000}}), top({date: '2026-12-28', ask: {date: '2026-12-20', g: 990000}}), top({date: '2026-12-28', maybe: true})], [[['2026-12-23', -1000000, 0]], [['2026-12-28', -1000000, 0]], [['2026-12-28', -1000000, 0]]]);
  // 냈다고 금액만 적으셔서 날을 모르는 것도 같다. 카드로 이미 내셨을 수 있다. 통장에 보이지 않는데 뺀 것은 무엇인지 준다(hand). 화면이 그렇게 셌다고 말한다
  const hand = more => see({dues: [due(1000000, more)]}).hand; assert.deepEqual([hand({done: true, undated: true, paid: {date: TODAY, g: 1000000}}), hand({done: true, seen: 300000, paid: {date: '2026-12-23', g: 1000000}}), hand({}), hand({done: true, bank: true, paid: {date: '2026-12-22', g: 1000000}}), hand({done: true, paid: {date: '2026-12-10', g: 1000000}})], [[{name: '2026년 하반기 부가세', g: 1000000}], [{name: '2026년 하반기 부가세', g: 700000}], [], [], []]);
  assert.deepEqual([top({done: true, undated: true, paid: {date: TODAY, g: 1000000}}), top({done: true, paid: {date: TODAY, g: 1000000}})], [[[TODAY, -1000000, 0]], [[TODAY, -1000000, -1000000]]]);
  // 쉬는 날에 걸려 다음 달로 넘어온 말일의 것. 10월 31일은 토요일이다
  const last = cashOf({today: '2026-10-31', rows: bank({to: '2026-10-31'}), fixed: [{name: '만든보안', day: 31, g: 50000}]}); assert.deepEqual(plan(last).map(([d]) => d), ['2026-11-02', '2026-11-30', '2026-12-31']);
  // 1월 31일은 일요일이다. 그날부터 말일마다 나간다고 더하신 것은 2월 1일에 처음 나간다
  const added = cashOf({today: '2027-01-31', rows: bank({to: '2027-01-31'}), adds: [{id: 'a', name: '새 창고', g: 50000, date: '2027-01-31', every: true}]}); assert.deepEqual(plan(added).map(([d]) => d), ['2027-02-01', '2027-03-02', '2027-03-31', '2027-04-30']);
  // 통장 줄 하나는 한 번만 맞춘다. 23일에 300,000원이 한 번 나갔으면 24일과 25일의 예정 가운데 하나만 이미 나간 것이다
  const two = see({rows: bank({to: '2026-12-23', more: [{date: '2026-12-23', dir: 'out', g: 300000}]}), plans: ['2026-12-24', '2026-12-25'].map(date => ({name: '새 의자', date, g: 300000}))}); assert.deepEqual(plan(two), [['2026-12-25', -300000]]);
});

test('자료의 마지막 날에 나간 줄 하나는 한 번만 쓴다. 금액이 같아도 무슨 돈인지 다르면 지우지 않는다', () => {
  const day = '2026-12-22', rows = more => bank({more: more.map(v => ({date: day, dir: 'out', ...v}))}), left = (type, more, x) => pick(cashOf({today: day, rows: rows(more), ...x}).items.filter(i => i.type === type && i.date < '2027-01-10'), 'name', 'g');
  // 그날 나간 급여 500,000원은 적어 두신 냉장고 잔금이 아니다. 무엇인지 모를 이름이면 그 잔금으로 본다
  const fridge = {plans: [{name: '새 냉장고 잔금', date: day, g: 500000}]}; assert.deepEqual([left('plan', [{g: 500000, name: '김가상 급여', cat: '급여'}], fridge), left('plan', [{g: 500000, name: '만든전자'}], fridge)], [[['새 냉장고 잔금', -500000]], []]);
  // 고지서 1,000,000원 가운데 500,000원만 그날 내셨다. 그 줄은 낼 것의 목록이 이미 썼으므로(ids) 남은 500,000원은 그대로 나갈 돈이다
  const owe = (g, more) => due(g, {type: 'pre', key: 'pre-2026-10', date: day, name: '부가세 예정고지', act: 'pay', ...more}), tax = [{g: 500000, name: '국세 부가세', what: 'tax'}], ids = rows(tax).filter(r => r.what === 'tax').map(r => r.id); assert.deepEqual([ids.length, left('tax', tax, {dues: [owe(500000, {part: {date: day, g: 500000}, ids})]})], [1, [['부가세 예정고지', -500000]]]);
  // 거래처에 보낸 1,000,000원은 아직 안 내신 세금이 아니다. 그날 냈다고 적으셨으면, 세금인지 알 수 없는 이름으로 나간 같은 금액이 그 돈이다
  assert.deepEqual([left('tax', [{g: 1000000, name: '만든도매'}], {dues: [owe(1000000)]}), left('tax', [{g: 1000000, name: '인터넷지로'}], {dues: [owe(1000000, {done: true, paid: {date: day, g: 1000000}})]})], [[['부가세 예정고지', -1000000]], []]);
  // 4대보험료로 쓴 줄이 금액이 같은 원천세나 의자 잔금까지 지우지 않는다
  const levy = [{g: 300000, name: '4대보험통합징수', cat: '보험', what: 'ins'}], used = rows(levy).filter(r => r.what === 'ins').map(r => r.id), all = {dues: [due(300000, {type: 'ins', key: 'ins-2026-11', date: day, name: '11월 4대보험료', act: 'pay', done: true, bank: true, paid: {date: day, g: 300000}, ids: used}), due(300000, {type: 'hold', key: 'hold-2026-11', date: day, name: '11월 원천세'})], plans: [{name: '새 의자 잔금', date: '2026-12-24', g: 300000}]};
  assert.deepEqual([left('tax', levy, all), left('plan', levy, all)], [[['11월 원천세', -300000]], [['새 의자 잔금', -300000]]]);
});

test('매출 관리의 고정비와 예정에 함께 적으신 돈은 한 번만 센다', () => {
  const near = c => pick(c.items.filter(i => i.date < '2027-01-10' && ['plan', 'monthly'].includes(i.type)), 'name', 'date', 'g');
  // 창고비를 두 곳에 다 적으셨고 오늘 통장에서 나갔다. 다음 날 또 빼지 않는다
  const both = (more, name = '창고 임대', g = 300000) => cashOf({today: TODAY, rows: bank({to: TODAY, monthly: [], more}), fixed: [{name, day: 24, g}], plans: [{name, date: TODAY, g}]}); assert.deepEqual([near(both([{date: TODAY, dir: 'out', g: 300000, name: '만든창고'}])), near(both([]))], [[], [['창고 임대', '2026-12-25', -300000]]]);
  // 달마다 나가는 월세를 예정으로도 적으셨고, 금액이 같은 수리비가 따로 있다. 월세는 통장에서 찾은 것과 같은 돈이고 수리비는 다른 돈이다. 어제 다른 곳에 보낸 같은 금액의 돈이 월세 대신 쓰이면 수리비가 사라진다
  const two = cashOf({today: TODAY, rows: bank({to: TODAY, monthly: [[26, 1000000, '만든빌딩', '월세']], more: [{date: '2026-12-23', dir: 'out', g: 1000000, name: '만든공사'}]}), plans: [{name: '가게 월세', date: '2026-12-26', g: 1000000}, {name: '장비 수리비', date: '2026-12-28', g: 1000000}]}); assert.deepEqual(near(two), [['만든빌딩', '2026-12-28', -1000000], ['장비 수리비', '2026-12-28', -1000000]]);
});

test('금액이 같고 날이 가까워도 이름이 다른 물건이면 다른 돈이고, 무슨 돈인지 알 수 없으면 적게 볼 때만 뺀다', () => {
  // 1월 25일의 가게 월세 550,000원과, 그 앞뒤에 같은 금액으로 적어 두신 예정. 세 번째 값이 0이면 많게 볼 때는 빼지 않은 것이다
  const jan = x => pick(see({rows: bank({monthly: []}), ...x}).items.filter(i => i.date.startsWith('2027-01') && ['plan', 'monthly'].includes(i.type)), 'date', 'name', 'top').map(([d, name, top]) => [Number(d.slice(8)), name, ...(top === 0 ? [0] : [])]), RENT25 = {name: '가게 월세', day: 25, g: 550000}, both = (name, date, more = {}) => jan({fixed: [RENT25], plans: [{name, date: '2027-01-' + date, g: 550000}], ...more});
  assert.deepEqual([both('카메라 렌즈', 26), both('카메라 렌즈', 25), both('새 의자', 23), both('바닥 공사', 25)], [[[25, '가게 월세'], [26, '카메라 렌즈']], [[25, '가게 월세'], [25, '카메라 렌즈']], [[23, '새 의자'], [25, '가게 월세']], [[25, '가게 월세'], [25, '바닥 공사']]]); assert.deepEqual(['세탁기', '진열장', '매장 도배'].map(n => both(n, 26)[1]), [[26, '세탁기'], [26, '진열장'], [26, '매장 도배']]);
  assert.deepEqual([both('1월 월세', 26), both('상가 임대료', 27)], [[[25, '가게 월세']], [[25, '가게 월세']]]); assert.deepEqual(['A-1', '김건물', 'SH공사', '김영기'].map(n => both(n, 26)[1]), [[26, 'A-1', 0], [26, '김건물', 0], [26, 'SH공사', 0], [26, '김영기', 0]]);
  // 이름이 닿는 것과 같은 갈래인 것을 먼저 맞춘다. 모르는 이름이 앞에 있어도 월세를 가로채지 않는다
  assert.deepEqual(jan({fixed: [RENT25], plans: [['A-1', 24], ['1월 월세', 26]].map(([name, d]) => ({name, date: '2027-01-' + d, g: 550000}))}), [[24, 'A-1'], [25, '가게 월세']]);
  // 통장에서 찾은 월세도 렌즈와는 다른 돈이고, 이미 나간 월세를 렌즈 값으로 보지 않는다. 통장에 적힌 이름은 임대인의 상호일 수 있어 물건으로 읽지 않는다
  const paid = (day, name, cat, to) => bank({...(to ? {to} : {}), monthly: [[day, 550000, name, cat]]}), only = (rows, name, date) => jan({rows, plans: [{name, date, g: 550000}]}); assert.deepEqual([only(paid(25, '만든빌딩', '월세'), '카메라 렌즈', '2027-01-26'), only(paid(25, '만든간판', ''), '가게 월세', '2027-01-26')], [[[25, '만든빌딩'], [26, '카메라 렌즈']], [[25, '만든간판']]]);
  assert.deepEqual(pick(see({rows: paid(24, '만든빌딩', '월세', TODAY), plans: [{name: '카메라 렌즈', date: '2026-12-26', g: 550000}]}).items.filter(i => i.type === 'plan'), 'date', 'name'), [['2026-12-26', '카메라 렌즈']]);
  // 잔액이 800,000원에 머무는 가게. 렌즈까지 사시면 1월 26일에 300,000원이 모자라고, 같은 돈일지 모르는 이름으로는 모자란다고 말하지 않는다
  const flat = bank({start: 800000, daily: 100000, spend: 100000, monthly: []}), short = name => see({rows: flat, adds: [{id: 'a', name: '가게 월세', g: 550000, date: '2027-01-25', every: false}], plans: [{name, date: '2027-01-26', g: 550000}]}).short; assert.deepEqual([short('카메라 렌즈')?.date, short('A-1'), short('상가 임대료')], ['2027-01-26', null, null]);
});

/* 답을 아는 가게. 달마다 나가는 돈, 한 번 나갈 돈, 세금과 4대보험료를 통장과 고정비, 예정, 더하신 것에 아무렇게나 겹쳐 적는다. want: 앞으로 나갈 돈을 하나에 한 번씩 [[날짜, 금액]] */
function jumbled(seed) {
  let s = seed * 7919 + 13; const rnd = n => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s >> 8) % n; }, yes = p => rnd(100) < p, one = l => l[rnd(l.length)];
  const today = one(['2026-12-24', '2026-10-14', '2026-10-28', '2027-02-03', '2026-05-20', '2026-11-27']), to = shift(today, -one([0, 0, 1, 2, 4, 6])), from = shift(to, -95 - rnd(50)), far = shift(to, 125), after = d => (d === to ? shift(to, 1) : d), more = [], fixed = [], adds = [], plans = [], dues = [], want = [];
  const out = (date, g, name, cat = '', what = 'out') => more.push({date, dir: 'out', g, name, cat, what}), kinds = [['만든빌딩 월세', ['월세', '만든빌딩'], '월세', 900000], ['만든통신', ['통신비', '만든통신'], '통신', 55000], ['만든은행 대출이자', ['대출이자'], '이자', 230000], ['김직원 급여', ['직원 급여', '김직원 급여'], '급여', 1800000], ['국민건강보험공단', ['4대보험료', '건강보험료'], '보험', 310000, 'ins'], ['만든화재보험', ['화재보험'], '보험', 47000], ['만든보안', ['보안 서비스', '만든보안'], '', 66000]];
  for (let n = 1 + rnd(4); n--;) {
    const [[bank, notes, cat, base, what]] = kinds.splice(rnd(kinds.length), 1), g = base + rnd(10) * 1000, day = one([1, 2, 5, 10, 14, 15, 20, 24, 25, 26, 31]), name = one(notes), hid = yes(50), paid = [], ahead = [];
    for (let i = -1; i < 9; i++) { const m = new Date(Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1 + i, 1)).toISOString().slice(0, 7), d = onDay(m, day); if (d < from || d > far) continue; if (d < to || d === to && !hid) { out(d, g, bank, cat, what); paid.push(d); } else ahead.push(after(d)); }
    if (yes(40)) fixed.push({name, day, g: yes(80) ? g : Math.round(g * 1.03)}); if (yes(20) && paid.length > 1) adds.push({id: bank, name: notes.at(-1), g, date: `${paid.at(-2).slice(0, 7)}-${String(Math.min(day, 28)).padStart(2, '0')}`, every: true});
    for (const d of ahead) { want.push([d, g]); if (yes(25)) plans.push({name, date: d, g}); } if (paid.length && gap(paid.at(-1), to) <= 3 && yes(40)) plans.push({name, date: paid.at(-1), g});
  }
  for (const [name, seller] of [['새 의자 잔금', '의자나라'], ['간판 교체', '간판만든집'], ['에어컨 설치', '바람전기']].slice(rnd(4))) {
    const g = 100000 + rnd(80) * 5000 + 100 + rnd(9) * 100, date = shift(to, rnd(50) - 4), both = yes(35), paid = date <= to && yes(85); if (paid) out(date, g, yes(50) ? name : seller);
    if (both || yes(70)) plans.push({name, date, g}); if (both || !plans.some(p => p.name === name)) adds.push({id: name, name, g, date, every: false}); if (!paid && date >= to) want.push([after(date), g]);
  }
  for (const [type, name, note, date, g] of [['vat', '부가세', '부가세 납부', '2027-01-25', 1250000], ['pre', '부가세 예정고지', '부가세', '2026-10-26', 640000], ['income', '종합소득세', '종소세', '2026-06-01', 1730000], ['mid', '종합소득세 중간예납', '중간예납', '2026-11-30', 820000]]) {
    if (date < shift(to, -10) || date > far || yes(30)) continue; const v = {type, key: type, name, date, g, act: 'pay', done: false, ids: []}, way = rnd(4), on = date < today ? date : today; let left = date < to ? 0 : g, when = date;
    if (way === 1 && gap(to, date) <= 5) { out(to, g, '국세 ' + name, '세금', 'tax'); Object.assign(v, {done: true, bank: true, paid: {date: to, g}, line: [to, g]}); left = 0; } else if (way === 2 && gap(to, date) <= 5 && date >= to) { out(to, g / 2, '국세 ' + name, '세금', 'tax'); Object.assign(v, {seen: g / 2, part: {date: to, g: g / 2}, line: [to, g / 2]}); left = g / 2; } else if (way === 3) { Object.assign(v, {done: true, undated: true, paid: {date: on, g}}); when = on; left = on < to ? 0 : g; }
    dues.push(v); if (left) want.push([after(when), left]); if (yes(40)) plans.push({name: note, date: shift(date, rnd(7) - 3), g: Math.round(g * (80 + rnd(50)) / 1e6) * 1e4});
  }
  const rows = bank({from, to, start: 3e7, monthly: [], more}); for (const v of dues) if (v.line) v.ids = [rows.find(r => r.date === v.line[0] && r.g === v.line[1] && r.what === 'tax').id];
  // 같은 통장을 잔액 칸이 없는 파일로도 받으셨다
  if (yes(40)) { const last = shift(to, -rnd(60)), timed = yes(50) ? '10:00' : '', acct = yes(50) ? '1102' : ''; rows.push(...rows.filter(r => r.date <= last && r.date > shift(last, -60)).map((r, i) => ({...r, id: 'b:' + i, file: 'b', line: i + 2, left: null, time: timed, acct}))); }
  return {x: {today, rows, dues, fixed, adds, plans}, want};
}
test('나갈 돈은 통장과 고정비, 예정, 더하신 것에 몇 번 적혀 있든 꼭 한 번만 센다: 답을 아는 가게 600곳', () => {
  for (let seed = 1; seed <= 600; seed++) {
    const {x, want} = jumbled(seed), c = cashOf(x), add = l => l.reduce((n, g) => n + g, 0); assert.equal(c.ok, true, `${seed}번째 ${c.need}`);
    assert.equal(-add(c.items.filter(i => i.g < 0).map(i => i.g)), add(want.filter(([d]) => d <= c.until).map(([, g]) => g)), `${seed}번째 ${JSON.stringify(c.items.map(i => [i.date, i.name, i.g]))} ${JSON.stringify(want.sort())}`);
  }
  // 금액과 날이 같은 것이 둘이면 이름이 닿는 것끼리 맞춘다
  const both = [[5, 68000, '만든보안', ''], [5, 68000, '만든화재보험', '보험']], c = see({rows: bank({monthly: both}), plans: ['화재보험', '보안 서비스'].map(name => ({name, date: '2027-01-05', g: 68000}))}); assert.deepEqual(pick(c.items.filter(i => i.date < '2027-02-01'), 'name', 'g').sort(), [['만든보안', -68000], ['만든화재보험', -68000]]);
});
test('첫 번째만 냈다고 적으신 세금은 그 돈과 나머지를 저마다의 날에 한 번씩 뺀다', () => {
  // 자료는 12월 22일까지다. 23일에 첫 번째를 냈다고 적으셨고 나머지는 2월 26일까지다. 이미 냈다고 적힌 돈은 뺐다고 말한다
  const split = (date, more = {}) => due(8000000, {type: 'income', key: 'income-2025', name: '2025년 종합소득세', date: '2027-02-26', was: '2026-12-28', part: {date, g: 10000000}, first: {date, g: 10000000}, ...more}), of = (v, more = {}) => { const c = see({dues: [v], ...more}); return [pick(c.items.filter(i => i.type === 'tax'), 'date', 'g', 'top'), c.hand]; }, hand = [{name: '2025년 종합소득세', g: 10000000}];
  assert.deepEqual(of(split('2026-12-23')), [[['2026-12-23', -10000000, -10000000], ['2027-02-26', -8000000, -8000000]], hand]);
  // 자료 안의 날에 냈다고 하셨는데 보이지 않으면 다른 통장이나 카드로 내신 것이다. 마지막 날이면 자료를 받으신 뒤에 나갔을 수도 있어 다음 날에 적게 볼 때만 빼고, 이름을 모르는 같은 금액이 그날 나갔으면 그 돈이다
  assert.deepEqual(of(split('2026-12-20')), [[['2027-02-26', -8000000, -8000000]], []]); assert.deepEqual(of(split('2026-12-22')), [[['2026-12-23', -10000000, 0], ['2027-02-26', -8000000, -8000000]], hand]); assert.deepEqual(of(split('2026-12-22'), {rows: bank({start: 20000000, more: [{date: '2026-12-22', dir: 'out', g: 10000000, name: '인터넷뱅킹'}]})}), [[['2027-02-26', -8000000, -8000000]], []]);
  // 나머지까지 냈다고 적으셨으면 두 날에 나눠 뺀다. 통장에서 둘째를 보았으면 아무것도 빼지 않는다
  const done = {date: '2026-12-28', was: undefined, part: undefined, done: true, g: 18000000, paid: {date: '2026-12-24', g: 18000000}}; assert.deepEqual(of(split('2026-12-23', {...done, hand: true, seen: 10000000})), [[['2026-12-23', -10000000, -10000000], ['2026-12-24', -8000000, -8000000]], [...hand, {name: '2025년 종합소득세', g: 8000000}]]); assert.deepEqual(of(split('2026-12-10', {...done, bank: true, paid: {date: '2026-12-21', g: 18000000}})), [[], []]);
});

test('매출 관리에 어림해 적어 두신 세금과 4대보험료는, 낼 것의 목록이나 통장에서 찾은 것과 한 번만 센다', () => {
  // 세목이 다르면 다른 돈이다. 부가세가 가까이 있어도 원천세는 그대로 빠진다
  const day = '2026-10-23', rows = bank({from: '2026-07-06', to: day}), pre = more => due(600000, {type: 'pre', key: 'pre-2026-10', date: '2026-10-26', name: '부가세 예정고지', act: 'pay', ...more}), plan = (name, date, g, dues = [pre()], base = {today: day, rows}) => cashOf({...base, dues, plans: [{name, date, g}]}).items.filter(i => i.type === 'plan').map(i => i.g);
  assert.deepEqual([plan('원천세 납부', '2026-10-30', 300000), plan('부가세', '2026-10-25', 650000), plan('세금 납부', '2026-10-25', 650000), plan('세금 납부', '2026-10-25', 90000), plan('부가세', '2026-12-01', 650000)], [[-300000], [], [], [-90000], [-650000]]);
  // 두 번에 나눠 내신 종합소득세는, 첫 기한에 맞춰 적어 두신 것도 둘째에 맞춰 적어 두신 것도 다시 빼지 않는다
  const split = due(8000000, {type: 'income', key: 'income-2025', name: '2025년 종합소득세', date: '2026-12-31', was: '2026-10-30', part: {date: '2026-10-22', g: 10000000}}), may = (date, g) => plan('종합소득세', date, g, [split]); assert.deepEqual([may('2026-10-30', 18000000), may('2026-12-31', 8000000), may('2026-11-25', 8000000)], [[], [], [-8000000]]);
  // 이름에 세목이 없어도, 나머지에 맞춰 적어 두신 것은 그 돈이다
  const town = {...split, type: 'local', key: 'local-2025', name: '2025년 지방소득세', g: 800000, part: {date: '2026-10-22', g: 1000000}}; assert.deepEqual([['소득세 2차', 8000000], ['세금 분납', 8000000], ['국세 납부', 7500000], ['지방세 2차', 800000], ['세금 납부', 90000]].map(([name, g]) => plan(name, '2026-12-28', g, [split, town])), [[], [], [], [], [-90000]]);
  // 「국세」와 「지방세」는 금액이 비슷해도 다른 돈이다. 종합소득세의 나머지가 있어도 재산세는 그대로 빠진다
  assert.deepEqual([[['지방세 납부', 8000000], [split]], [['위택스', 7500000], [split]], [['국세', 800000], [town]], [['홈택스 국세', 750000], [town]], [['국세', 8000000], [split]], [['위택스 지방세', 800000], [town]]].map(([[name, g], dues]) => plan(name, '2026-12-28', g, dues)), [[-8000000], [-7500000], [-800000], [-750000], [], []]);
  // 둘째를 일찍 내셨으면, 그 기한에 맞춰 적어 두신 예정 지출을 또 빼지 않는다
  const over = {...split, done: true, bank: true, g: 12000000, date: '2026-10-30', was: undefined, part: undefined, paid: {date: '2026-11-20', g: 12000000}, tail: {date: '2026-12-31', g: 2000000}}; assert.deepEqual(['국세 2차', '세금 분납', '소득세 나머지', '종합소득세 분납', '지방세 2차'].map(name => plan(name, '2026-12-31', 2000000, [over])), [[], [], [], [], [-2000000]]);
  // 이미 내신 부가세를 어림해 적어 두신 것도 다시 빼지 않는다
  const paid = {today: '2026-10-24', rows: bank({from: '2026-07-06', to: '2026-10-24', more: [{date: '2026-10-24', dir: 'out', g: 1253220, name: '국세 부가세', what: 'tax'}]})}; assert.deepEqual(plan('부가세', '2026-10-26', 1300000, [pre({g: 1253220, done: true, bank: true, paid: {date: '2026-10-24', g: 1253220}})], paid), []);
  // 4대보험료를 320,000원으로 어림해 적으셨다. 통장에서 달마다 290,000원이 나가고 있거나, 급여로 센 것이 목록에 있으면 그쪽으로 센다. 자동차보험은 다른 돈이다
  const seen = {rows: bank({monthly: [RENT, [10, 290000, '4대보험통합징수', '보험', 'ins']]})}, listed = {dues: [due(295000, {type: 'ins', key: 'ins-2026-12', date: '2027-01-11', name: '12월 4대보험료', act: 'pay'})]}, jan = x => see(x).items.filter(i => /보험/.test(i.name) && i.date.startsWith('2027-01')).map(i => i.g);
  for (const more of [{}, {fixed: [{name: '4대보험료', day: 10, g: 320000}]}, {plans: [{name: '4대보험료', date: '2027-01-11', g: 320000}]}]) assert.deepEqual([jan({...seen, ...more}), jan({...listed, ...more})], [[-290000], [-295000]], JSON.stringify(more));
  assert.deepEqual(jan({...listed, fixed: [{name: '자동차보험', day: 10, g: 320000}]}), [-320000, -295000]);
  // 국민연금과 건강보험료는 다른 돈이다. 고정비와 예정에 하나씩 적으셨거나 통장에 하나만 나가면, 다른 하나는 그대로 남는다. 묶어서 적으신 것은 같은 돈이다
  const cost = x => see(x).items.filter(i => i.name !== '만든빌딩' && i.date.startsWith('2027-01')).map(i => i.g).sort((a, b) => a - b), both = (a, b) => cost({fixed: [{name: a, day: 10, g: 200000}], plans: [{name: b, date: '2027-01-11', g: 300000}]}); assert.deepEqual([both('국민연금', '건강보험료'), both('건강보험료', '국민연금'), both('국민연금', '고용보험료'), both('건보료', '건강보험료'), both('4대보험료', '건강보험료')].map(l => l.length), [2, 2, 2, 1, 1]);
  assert.deepEqual(cost({rows: bank({monthly: [RENT, [10, 200000, '국민연금', '보험', 'ins']]}), fixed: [{name: '건강보험료', day: 10, g: 300000}]}), [-300000, -200000]);
  // 고용과 산재는 한 장으로 내기도 한다. 함께 적힌 것과 하나만 적힌 것은 같은 돈이다
  for (const [mine, said] of [['고용보험료', '고용산재보험료'], ['고용보험', '고용/산재보험'], ['고용, 산재보험료', '고용보험'], ['산재보험료', '고용산재보험료']]) assert.deepEqual(cost({rows: bank({monthly: [RENT, [10, 60000, said, '보험', 'ins']]}), fixed: [{name: mine, day: 10, g: 90000}]}), [-60000], `${mine} ${said}`);
  assert.deepEqual(cost({fixed: [{name: '세금계산서 대행료', day: 10, g: 55000}]}), [-55000], '세금이 아니라 대행료다');
});

test('매출 관리에 적어 두신 나갈 돈: 금액과 날이 같아도 다른 갈래면 다른 돈이고, 카드로 내시는 것은 카드값에 들어 있다', () => {
  const jan = x => see(x).items.filter(i => i.date.startsWith('2027-01') && i.type !== 'sale').map(i => [i.type, i.name]).sort();
  // 15일에 급여와 장비 임차료가 1,000,000원씩 나간다. 「직원 월급」이나, 무엇인지 모를 이름은 통장에서 찾은 급여와 같은 돈으로 본다
  const rows = bank({start: 9000000, monthly: [[15, 1000000, '김가상 급여', '급여']]}), at15 = name => jan({rows, fixed: [{name, day: 15, g: 1000000}]}); assert.deepEqual(['장비 임차료', '직원 월급', '만든용역'].map(n => at15(n).length), [2, 1, 1]); assert.deepEqual(at15('장비 임차료'), [['monthly', '김가상 급여'], ['plan', '장비 임차료']]);
  // 여기서 일부러 더하신 것은 통장에 급여라고 적힌 돈과 같다고 보지 않는다
  assert.deepEqual(['간판 할부', '알바 급여'].map(name => see({rows, adds: [{id: 'a', name, g: 1000000, date: '2026-10-15', every: true}]}).twins.length), [0, 1]);
  // 카드로 100,000원짜리 물건을 한 번 사신 것과, 달마다 이체하시는 관리비 100,000원은 다른 돈이다. 같은 곳에서 같은 날 달마다 쓰셨으면 그 카드로 내시는 돈이다
  const care = (...cards) => see({fixed: [{name: '사무실 관리비', day: 10, g: 100000}], cards: cards.map(([name, date, g = 100000]) => ({name, date, g}))}).items.filter(i => i.type === 'plan').length;
  assert.deepEqual([care(['만든장비', '2026-12-10']), care(['만든장비', '2026-11-10'], ['만든장비', '2026-12-10']), care(['만든장비', '2026-11-25'], ['만든장비', '2026-12-25'])], [3, 0, 3]);
  // 이름이 닿으면 금액이 같은 한 번으로도 안다. 금액이 다르면 달마다 쓰셨을 때만이다
  assert.deepEqual([care(['사무실관리', '2026-12-03']), care(['사무실관리', '2026-12-03', 98000]), care(['사무실관리', '2026-11-03', 98000], ['사무실관리', '2026-12-03', 98000])], [0, 3, 0]);
});

test('세금은 낼 것의 목록에서만 센다. 이미 통장에서 나간 것은 다시 빼지 않는다', () => {
  const tax = dues => pick(see({dues}).items.filter(i => i.type === 'tax'), 'date', 'g');
  assert.deepEqual(tax([due(1000000), due(300000, {key: 'pre-2026-10', type: 'pre', date: '2026-10-26', done: true, bank: true, paid: {date: '2026-10-26', g: 300000}})]), [['2027-01-25', -1000000]]);
  // 손으로 냈다고 적으신 날이 자료의 마지막 날보다 뒤면 아직 잔액에서 빠지지 않은 돈이다
  assert.deepEqual(tax([due(1000000, {done: true, paid: {date: '2026-12-23', g: 1000000}})]), [['2026-12-23', -1000000]]); assert.deepEqual(tax([due(1000000, {done: true, seen: 300000, paid: {date: '2026-12-23', g: 1000000}})]), [['2026-12-23', -700000]], '통장에서 이미 나간 만큼은 다시 빼지 않는다'); assert.deepEqual(tax([due(1000000, {done: true, paid: {date: '2026-12-20', g: 1000000}})]), []);
  assert.deepEqual(tax([due(0, {act: 'file'}), due(0, {none: true, done: true})]), []); assert.deepEqual(see({dues: [due(null), due(null, {name: '법인세', date: '2027-03-31'}), due(null, {name: '종합소득세', date: '2027-05-31'})]}).blank, ['2026년 하반기 부가세', '법인세']);
  // 통장에서 달마다 나간 4대보험료와 뗀 세금은, 낼 것의 목록에 있는 달이면 그쪽 금액으로 센다
  const rows = bank({monthly: [RENT, [10, 400000, '국민건강보험', '보험', 'ins']]}), ins = c => pick(c.items.filter(i => /보험/.test(i.name)), 'type', 'date', 'g'); assert.deepEqual(ins(see({rows, dues: [due(430000, {type: 'ins', name: '12월 4대보험료', date: '2027-01-11', act: 'pay'})]})), [['tax', '2027-01-11', -430000], ['monthly', '2027-02-10', -400000], ['monthly', '2027-03-10', -400000]]);
  // 2027년부터 뗀 세금을 반기마다 내시면 1월 11일의 12월 몫까지만 나가고, 2월부터는 7월까지 나가지 않는다
  const held = (today, to, half) => cashOf({today, half, rows: bank({to, more: ['2026-11-10', '2026-12-10', '2027-01-11'].map(date => ({date, dir: 'out', g: 33000, name: '국세 원천세', cat: '세금', what: 'hold'}))})}).items.filter(i => /원천세/.test(i.name)).map(i => i.date), turn = [{from: '2027-01', on: true}];
  assert.deepEqual([held('2027-01-20', '2027-01-15'), held('2027-01-20', '2027-01-15', turn), held(TODAY, '2026-12-22', turn)], [['2027-02-10', '2027-03-10', '2027-04-12'], [], ['2027-01-11']]);
  // 매출 관리에 적어 두신 세금도 목록에 같은 때의 것이 있으면 한 번만 센다
  const plans = [{name: '부가세', date: '2027-01-25', g: 900000}, {name: '간판 교체', date: '2027-02-05', g: 600000}]; assert.deepEqual(pick(see({dues: [due(1000000)], plans}).items.filter(i => i.type !== 'monthly'), 'type', 'name', 'g'), [['tax', '2026년 하반기 부가세', -1000000], ['plan', '간판 교체', -600000]]); assert.equal(see({plans}).items.filter(i => i.type === 'plan').length, 2);
  // 통장에서 찾은 월세를 매출 관리에 예정으로도 적어 두셨으면 한 번만 뺀다. 금액이나 날이 다르면 다른 돈이고, 하나에 하나씩만 맞춘다
  const twice = plans => see({plans}).items.filter(i => i.date.startsWith('2027-01') && ['monthly', 'plan'].includes(i.type)).map(i => [i.type, i.date.slice(8), i.g]), rent = twice([])[0], on = day => `2027-01-${day}`;
  assert.deepEqual([rent[0], rent[2]], ['monthly', -900000]); assert.deepEqual(twice([{name: '1월 월세', date: on(rent[1]), g: 900000}]), [rent]);
  assert.deepEqual(twice([{name: '새 의자', date: on(rent[1]), g: 890000}, {name: '간판 잔금', date: on('20'), g: 900000}]).map(i => [i[0], i[2]]).sort(), [['monthly', -900000], ['plan', -890000], ['plan', -900000]]);
  assert.equal(twice([{name: '1월 월세', date: on(rent[1]), g: 900000}, {name: '장비 잔금', date: on(rent[1]), g: 900000}]).length, 2);
  // 날이 지난 예정 지출은 앞날의 월세와 맞추지 않는다. 월세는 12월 28일에 한 번만 나간다
  assert.deepEqual(see({rows: bank({to: '2026-12-23', monthly: [[25, 1000000, '만든빌딩', '월세']]}), plans: [{name: '의자 잔금', date: '2026-12-22', g: 1000000}, {name: '12월 월세', date: '2026-12-25', g: 1000000}]}).items.filter(i => i.date < '2027-01-05').map(i => [i.type, i.date, i.name]), [['monthly', '2026-12-28', '만든빌딩']]);
  // 며칠 일찍 내셔서 통장에 이미 보이는 것은 다시 빼지 않는다
  const early = g => see({rows: bank({more: [{date: '2026-12-21', dir: 'out', g: 250000}]}), plans: [{name: '새 의자', date: '2026-12-24', g}]}).items.filter(i => i.type === 'plan').map(i => i.g); assert.deepEqual([early(250000), early(260000)], [[], [-260000]]);
});

test('뗀 세금은 통장에 보이지 않은 몫만 저마다의 날에 한 번씩 뺀다', () => {
  // 1월 8일이고 통장 자료는 6일까지다. 12월에 뗀 88,000원 가운데 프리랜서의 33,000원은 7일에 냈다고 적으셨고, 직원의 55,000원은 11일까지 낸다
  const hold = (rests, more = {}) => cashOf({today: '2027-01-08', rows: bank({to: '2027-01-06'}), dues: [due(55000, {type: 'hold', key: 'hold-2026-12', name: '12월 원천세', date: '2027-01-11', sure: true, rests, ...more})]}), got = c => [pick(c.items.filter(i => i.type === 'tax'), 'date', 'g', 'top'), c.hand];
  const told = {done: true, date: '2027-01-07', g: 33000}, left = {done: false, date: '2027-01-11', g: 55000}, day = [['2027-01-11', -55000, -55000]]; assert.deepEqual(got(hold([told, left])), [[['2027-01-07', -33000, -33000], ...day], [{name: '12월 원천세', g: 33000}]]);
  // 자료가 있는 날에 냈다고 적으셨는데 통장에 없으면 다른 통장이나 카드로 내신 것이다. 통장에서 다 본 것은 남은 몫이 없다
  assert.deepEqual(got(hold([{...told, date: '2027-01-05'}, left])), [day, []]); assert.deepEqual(got(hold([], {done: true, bank: true, g: 88000, paid: {date: '2027-01-06', g: 88000}})), [[], []]);
  // 이미 나간 돈이 이 세금이었는지 여쭙는 중이면, 넉넉히 볼 때는 빼지 않는다
  assert.deepEqual(got(hold([left], {ask: {date: '2027-01-06', g: 56000, ids: []}})), [[['2027-01-11', -55000, 0]], []]);
});

test('받기로 한 돈은 그날에 넣고 평소 이체 매출에서 그만큼 던다. 날이 지난 것은 넣지 않는다', () => {
  const rows = bank({soft: true}), owed = [{name: '알파상사', g: 990000, due: '2027-01-15'}, {name: '베타상사', g: 500000, due: '2026-12-20'}, {name: '감마상사', g: 70000, due: ''}], c = see({rows, owed});
  assert.deepEqual([c.sums.owed, c.sums.sale, c.late], [990000, 99 * 100000 - 990000, {n: 2, g: 570000}]); assert.equal(c.months.at(-1).left, see({rows}).months.at(-1).left, '석 달을 더하면 같다');
  // 받을 돈이 평소 매출보다 크면 받을 돈만 남는다. 카드 매출은 덜지 않는다. 하루에 얼마로 잡았는지도 던 뒤의 금액으로 말한다
  assert.deepEqual([see({rows, owed: [{...owed[0], g: 20000000}]}).sums.sale, see({owed}).sums.sale], [0, 9900000]); assert.deepEqual([c.sale, see({rows, owed: [{...owed[0], g: 20000000}]}).sale, see({owed}).sale], [{day: 90000, month: 2700000, by: 30, cut: true}, {day: 0, month: 0, by: 30, cut: true}, {day: 100000, month: 3000000, by: 30}]);
  // 많게 볼 때도 받을 돈은 평소 이체 매출의 일부다. 둘을 더하면 모자라는 날이 숨는다. 1월 25일의 잔액은 1,880,000 + 34일 x (90,000 - 60,000) + 990,000 - 900,000 - 세금이다
  const paid = g => see({rows: bank({soft: true, monthly: [[20, 900000, '만든빌딩', '월세']]}), owed: owed.slice(0, 1), dues: [due(g)]}); assert.deepEqual([paid(3200000).short?.date, paid(3200000).short?.g], ['2027-01-25', 210000]);
  // 달마다 한 번 받는 곳이 받을 돈에도 있으면 한 번만 센다
  const pay = ['2026-10-26', '2026-11-25', '2026-12-21'].map(date => ({date, dir: 'in', g: 1500000, name: '알파상사', cat: '매출', what: 'sale'})), twice = see({rows: bank({more: pay}), owed: [{name: '알파상사', g: 1600000, due: '2027-01-25'}]}).items.filter(i => i.name === '알파상사'); assert.deepEqual(pick(twice.filter(i => i.date < '2027-02'), 'type', 'g'), [['owed', 1600000]]); assert.equal(twice.filter(i => i.type === 'sale').length >= 1, true);
  // 달마다 25일에 3,000,000원을 넣는 곳의 이번 달 세금계산서는 바로 그 입금이다. 다른 분들이 이체하시는 매출에서 그만큼을 또 덜지 않는다. 늘 받던 것보다 많은 만큼만 덜고, 적으면 적은 대로 센다
  const each = {today: '2026-12-31', rows: bank({to: '2026-12-31', start: 3000000, soft: true, monthly: [], more: ['2026-09', '2026-10', '2026-11', '2026-12'].map(m => ({date: onDay(m, 25), dir: 'in', g: 3000000, name: '알파상사', cat: '매출', what: 'sale'}))})}, left = owed => cashOf({...each, owed}).months.map(m => m.left), base = left([]), more = g => left([{name: '알파상사', g, due: '2027-01-25'}]).map((n, i) => n - base[i]);
  assert.deepEqual(more(3000000), [0, 0, 0]); assert.deepEqual([more(3300000).at(-1), more(2000000).at(-1)], [0, -1000000]);
});

test('이제 안 나간다고 하신 것은 빼고, 그 뒤에 또 나가면 다시 센다. 더하신 나갈 돈은 한 번이나 달마다 센다', () => {
  const stop = date => see({stops: [{place: '만든빌딩', day: 1, date}]}); assert.deepEqual([stop('2026-12-22').monthly, pick(stop('2026-12-22').stopped, 'key', 'g')], [[], [['만든빌딩|1', 900000]]]); assert.deepEqual([stop('2026-11-20').monthly.length, stop('2026-11-20').stopped], [1, []], '12월 1일에 또 나갔다');
  // 같은 곳에 13일에는 100,000원, 15일에는 500,000원이 나간다. 멈추신 것 하나만 뺀다
  const pair = bank({start: 9000000, more: ['2026-10', '2026-11', '2026-12'].flatMap(m => [[13, 100000], [15, 500000]].map(([n, g]) => ({date: onDay(m, n), dir: 'out', g, name: '알파상사'})))}), alpha = c => c.monthly.filter(m => m.name === '알파상사'), few = alpha(see({rows: pair})).find(m => m.g === 100000), cut = see({rows: pair, stops: [{id: 'z', place: few.key.split('|')[0], day: few.day, g: 100000, date: '2026-12-22'}]});
  assert.deepEqual([alpha(see({rows: pair})).length, pick(alpha(cut), 'g'), cut.stopped], [2, [[500000]], [{id: 'z', key: few.key, name: '알파상사', g: 100000}]]);
  // 11월에 멈추신 13일의 100,000원이 12월에 또 나갔으면 다시 센다. 그 말이 아직 이번 달 것이 나가지 않은 15일의 150,000원으로 옮겨 가지 않는다
  const again = cashOf({today: '2026-12-14', rows: bank({to: '2026-12-14', monthly: [RENT, [13, 100000, '만든상사', '통신'], [15, 150000, '만든상사', '통신']]}), stops: [{id: 's', place: '만든상사', day: 13, date: '2026-11-20', g: 100000}]}); assert.deepEqual([again.stopped, pick(again.monthly, 'name', 'g').filter(([n]) => n === '만든상사')], [[], [['만든상사', 100000], ['만든상사', 150000]]]);
  const adds = [{id: 'a', name: '간판 할부', g: 200000, date: '2027-01-15', every: true}, {id: 'b', name: '에어컨', g: 700000, date: '2027-02-05', every: false}, {id: 'c', name: '지난 일', g: 5000, date: '2026-12-01', every: false}, {id: 'd', name: '만든빌딩', g: 900000, date: '2026-10-01', every: true}], plan = see({adds}).items.filter(i => i.type === 'plan'); assert.deepEqual(see({adds}).twins, [{id: 'd', name: '만든빌딩'}]);
  assert.deepEqual(pick(plan, 'id', 'date', 'g'), [['a', '2027-01-15', -200000], ['b', '2027-02-05', -700000], ['a', '2027-02-15', -200000], ['a', '2027-03-15', -200000]], '통장에서 이미 찾은 월세는 두 번 세지 않는다');
  // 적어 두신 돈으로도 모자라는 날이 온다. 돈을 낼 만큼 적으면 그날을 말한다
  assert.deepEqual(see({adds: [{id: 'b', name: '에어컨', g: 4000000, date: '2027-01-15', every: false}]}).short, {date: '2027-01-15', g: 1160000, sums: {sale: 2400000, owed: 0, monthly: -900000, plan: -4000000, rest: -1440000, tax: 0}});
});

test('더하신 달마다의 돈: 통장에서 찾은 것과 같은 돈이면 한 번만, 다른 돈이면 금액과 날이 같아도 둘 다 센다', () => {
  const jan = (add, x = {}) => { const c = see({adds: [{id: 'a', g: 900000, date: '2027-01-01', every: true, ...add}], ...x}); return [c.items.filter(i => i.date >= '2027-01-01' && i.date < '2027-02-15').map(i => [i.type, i.name, i.date, i.g]), c.twins.length]; }, rent = (g, h = g) => [['monthly', '만든빌딩', '2027-01-04', -g], ['monthly', '만든빌딩', '2027-02-01', -h]];
  // 월세와 같은 날 같은 금액으로 나가는 장비 리스료는 다른 돈이다
  assert.deepEqual(jan({name: '장비 리스료'}), [[...rent(900000).slice(0, 1), ['plan', '장비 리스료', '2027-01-04', -900000], ...rent(900000).slice(1), ['plan', '장비 리스료', '2027-02-01', -900000]], 0]);
  // 「월세」라고 적으신 것은 같은 날 같은 금액으로 나가는 만든빌딩의 월세다. 2월부터 오른다고 적으셨으면 그때부터 적으신 금액이다
  assert.deepEqual([jan({name: '월세'}), jan({name: '월세', g: 940000, date: '2027-02-01'}), jan({name: '만든빌딩', g: 1500000, date: '2027-02-01'})], [[rent(900000), 1], [rent(900000, 940000), 1], [rent(900000, 1500000), 1]]);
  // 이름이 닿아도 금액이 크게 다르거나, 금액과 날이 모두 다르면 다른 돈이다
  assert.deepEqual([jan({name: '만든빌딩 관리비', g: 150000}), jan({name: '만든빌딩', g: 1100000, date: '2027-01-20'})].map(([l, n]) => [l.length, n]), [[4, 0], [3, 0]]);
  // 이름이 달라도, 적어 두신 날부터 통장에 처음 나타난 것이면 그 돈이다
  const more = ['2026-11-05', '2026-12-07'].map(date => ({date, dir: 'out', g: 33000, name: '만든정수기'})), water = date => jan({name: '물 렌탈', g: 33000, date}, {rows: bank({more})}); assert.deepEqual([water('2026-11-05')[1], water('2026-12-05')[1]], [1, 0]);
});

/* 앞날까지 지어낸 가게. 매출과 씀씀이가 들쭉날쭉하고, 가끔 큰 기계를 사고, 달마다의 날과 금액도 가게마다 다르다. 0원 밑으로 내려간 적이 있는 통장은 처음에 그만큼 더 있었던 것으로 한다 */
function made(seed, end) {
  let s = seed * 7919 + 13; const rnd = n => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s >> 8) % n; }, f = () => rnd(10000) / 10000;
  const hist = 60 + rnd(90), from = shift(end, -hist), monthly = 2e6 + f() * 12e6, rent = 4e5 + f() * 2e6, loan = rnd(2) ? 1e5 + f() * 9e5 : 0, card = f() * .35 * monthly, buy = f() * .3 * monthly, own = f() * .35 * monthly, bill = rnd(3) === 0, trend = .85 + f() * .3, vat = f() * .25 * monthly, wage = rnd(3) === 0 ? 1.2e6 + f() * 1e6 : 0, rday = 1 + rnd(28), cday = 5 + rnd(20), wday = [5, 10, 25][rnd(3)], flows = [], days = hist + 75;
  rnd(2);
  for (let i = 0, wobble = 1; i <= days; i++) {
    const d = shift(from, i), week = new Date(d + 'T00:00:00Z').getUTCDay(), on = n => onDay(d.slice(0, 7), n) === d, grow = 1 + (trend - 1) * i / days, add = (dir, g, name, cat, what) => { if (g >= 100) flows.push({date: d, dir, g: Math.round(g), name, cat, what}); };
    wobble = wobble * .9 + .1 * (.6 + .8 * f());
    if (!bill && week && week < 6) add('in', monthly * grow * wobble * (.5 + f()) / 21.5, '신한카드', '카드 입금', 'card');
    if (rnd(3) === 0) add('in', monthly * .1 * (.5 + f()) / 10, ['박가상', '이가상'][rnd(2)], '매출', 'sale');
    if (bill && on(25)) add('in', monthly * grow * (.8 + .4 * f()), '만든상사', '매출', 'sale');
    if (on(rday)) add('out', rent, '만든빌딩', '월세', 'out');
    if (card && on(cday)) add('out', card * (.7 + .6 * f()), '신한카드', '카드값', 'out');
    if (loan && on(20)) add('out', loan, '대출이자', '이자', 'out');
    if (wage && on(wday)) add('out', wage * (.95 + .1 * f()), '김알바 급여', '급여', 'out');
    if (rnd(3) === 0) add('out', buy / 10 * (.4 + 1.2 * f()), '만든재료상', '그 밖에', 'out');
    if (rnd(6) === 0) add('out', own / 5 * (.4 + 1.2 * f()), 'ATM출금', '개인', 'out');
    if (rnd(120) === 0) add('out', monthly * (.2 + .5 * f()), '만든기계', '그 밖에', 'out');
    if (d === '2027-01-25') add('out', vat, '국세', '세금', 'tax');
  }
  const sign = x => (x.dir === 'in' ? x.g : -x.g); let left = Math.round(f() * f() * monthly * 1.2 - flows.filter(x => x.date <= end).reduce((n, x) => n + sign(x), 0)); const rows = flows.map((x, i) => ({...x, id: 'r' + i, line: i, time: '', memo: '', acct: '1102', file: 'f', left: (left += sign(x))})), low = Math.min(0, ...rows.filter(r => r.date <= end).map(r => r.left)); for (const r of rows) r.left -= low;
  return {rows, vat: Math.round(vat)};
}
test('앞날까지 지어낸 가게 150곳: 모자란다고 말한 것은 열에 여덟 넘게 실제로 모자란다', () => {
  const end = '2026-12-22', got = {said: 0, right: 0, near: 0, real: 0, caught: 0};
  for (let seed = 1; seed <= 150; seed++) {
    const {rows, vat} = made(seed, end), c = see({rows: rows.filter(r => r.date <= end), dues: [due(Math.round(vat * 1.08), {now: vat})]}), low = rows.filter(r => r.date > end && r.date <= shift(TODAY, 60) && r.left < 0); assert.equal(c.ok, true, seed + '번째');
    if (low.length) got.real++; if (!c.short) continue; got.said++; if (low.length) { got.right++; got.caught++; } if (low.some(r => Math.abs(gap(r.date, c.short.date)) <= 10)) got.near++;
    assert.ok(c.short.date >= TODAY && c.short.date <= shift(TODAY, 60) && c.short.g >= c.limit, JSON.stringify(c.short));
  }
  assert.ok(got.said >= 12 && got.right >= got.said * .85 && got.near >= got.said * .8 && got.caught >= got.real * .3, JSON.stringify(got));
});
