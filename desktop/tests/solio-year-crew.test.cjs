'use strict';
// 솔리오 장부의 통장 앞일 가운데 직원 급여(src/solio-year-crew.cjs): 앞으로의 급여는 급여 갈래의 금액으로 세고, 통장에 어떻게 적혀 나가든 한 번만 센다. 사람과 금액은 모두 지어낸 것이다
const test = require('node:test');
const assert = require('node:assert/strict');
const {nameless} = require('../src/solio-year-crew.cjs');
const {onDay, cashOf} = require('../src/solio-year-cash.cjs');
const {shift, gap, monthShift} = require('../src/solio-tax-days.cjs');

/* 날마다 300,000원이 들어오고 60,000원을 쓰며 1일에 월세가 나가는 통장. pays: 달마다 급여로 나가는 것 [날, 금액, 적힌 이름, 갈래]. more: 한 번 나간 것 */
const RENT = [1, 900000, '만든빌딩', '월세'];
function bank({from = '2026-09-02', to = '2026-12-22', daily = 300000, start = 1000000, pays = [], more = []} = {}) {
  const flows = [];
  for (let d = from; d <= to; d = shift(d, 1)) {
    flows.push({date: d, dir: 'in', g: daily, name: '신한카드', cat: '카드 입금', what: 'card'}, {date: d, dir: 'out', g: 60000, name: '만든재료상', cat: '재료와 상품', what: 'out'});
    for (const [n, g, name, cat = '급여', extra = {}] of [RENT, ...pays]) if (onDay(d.slice(0, 7), n) === d) flows.push({date: d, dir: 'out', g, name, cat, what: 'out', ...extra});
    for (const f of more) if (f.date === d) flows.push({dir: 'out', cat: '급여', what: 'out', ...f});
  }
  let left = start; return flows.map((f, i) => ({memo: '', ...f, id: 'a:' + i, line: i + 2, time: '', acct: '1102', file: 'a', left: (left += f.dir === 'in' ? f.g : -f.g)}));
}
/* 급여 갈래가 준 앞으로의 급여. 월급날은 쉬는 날에도 옮기지 않는다 */
const pay = (who, name, g, day, months = ['2026-12', '2027-01', '2027-02', '2027-03']) => months.map(m => ({who, name, day: `${m}-${day}`, g, on: day})), sent = (who, name, day, g, bank = false, daily = false) => ({who, name, day, g, bank, daily});
const KIM = pay('s1', '김만든', 2300000, 28), PARK = pay('s2', '박하루', 2100000, 28), team = (ahead, more = {}) => ({ahead, sent: [], names: ['김만든', '박하루'], ...more});
const see = (x = {}) => cashOf({today: '2026-12-24', rows: bank(), ...x}), wages = c => c.items.filter(i => i.type !== 'tax' && i.name !== '만든빌딩').map(i => [i.date, i.name, -i.g]), names = c => c.monthly.map(s => s.name);
const FOUR = ['2026-12-28', '2027-01-28', '2027-02-28', '2027-03-28'], paid = (...l) => FOUR.flatMap(d => l.map(([name, g]) => [d, name, g])), TWO = paid(['김만든님 급여', 2300000], ['박하루님 급여', 2100000]), ONE = paid(['김만든님 급여', 2300000]), solo = (ahead = KIM, more = {}) => team(ahead, {names: ['김만든'], ...more});
/* 1월에 급여로 나가는 돈을 더한 것 */
const january = c => c.items.filter(i => i.name !== '만든빌딩' && i.date >= '2027-01-10' && i.date <= '2027-02-05').reduce((n, i) => n - i.g, 0);

test('이름 없이 급여라고만 적힌 말을 가른다', () => {
  assert.deepEqual(['급여', '급여이체', '11월급여', '12월 직원 알바비', '주말 알바생 시급', '새 직원 급여', '대량이체 급여 3건', '인건비', '급여 인터넷', '급여이체 전자금융', '직원급여 모바일뱅킹', '급여 타행이체', '12월 급여 대체', '알바비 오픈뱅킹', '급여 펌뱅킹', '급여이체 국민은행', '급여이체 농협', '급여 카카오뱅크', '급여 타행IB', '급여 CMS', '급여 스마트폰', '급여 홈뱅킹', '국민은행 급여', '급여(신한)', '직원'].filter(w => !nameless(w)), [], '은행이 붙인 말은 이름이 아니다');
  assert.deepEqual(['박하루 급여', '김하나 급여', '신한나 월급', '디자이너', '사장님 월급', '대표 급여', '직원 상여', '퇴직금', '알바몬', '알바천국 이용료', '월세', '이영자', ''].filter(nameless), []);
});

test('급여와 금액도 날도 비슷한 예정: 이름을 모르면 급여로 보고, 물건의 이름이면 지우지 않고 적게 볼 때만 뺀다', () => {
  const plan = (...l) => see({crew: solo(), plans: l.map(([name, g, d = '2027-01-28']) => ({name, g, date: d}))}).items.filter(i => i.type === 'plan').map(i => [i.name, i.top]);
  assert.deepEqual([plan(['이영자', 2300000]), plan(['카메라 렌즈', 2300000]), plan(['카메라 렌즈', 3000000])], [[], [['카메라 렌즈', 0]], [['카메라 렌즈', undefined]]]);
  // 급여 하나에는 하나만 맞춘다. 그분의 급여를 이미 다른 이름으로 적어 두셨으면 렌즈는 다른 돈이다
  assert.deepEqual(plan(['카메라 렌즈', 2300000, '2027-01-27'], ['이영자', 2300000]), [['카메라 렌즈', undefined]]);
});

test('통장에 어떻게 적혀 나가든 앞으로의 급여는 사람마다 한 번씩 선다', () => {
  // 통장에 급여가 보이지 않는 가게, 이름으로 나가는 가게, 두 분의 것을 한 줄로 이체하는 가게, 가족의 계좌로 받으시는 분이 있는 가게
  const ways = [[], [[28, 2300000, '김만든'], [28, 2100000, '박하루 급여']], [[28, 4400000, '급여이체']], [[28, 2300000, '이영자', '그 밖에'], [28, 2100000, '알바비']]];
  for (const pays of ways) {
    const c = see({rows: bank({pays}), crew: team([...KIM, ...PARK])}), what = JSON.stringify(pays); assert.deepEqual(wages(c), TWO, what); assert.deepEqual([c.rest, names(c)], [1800000, ['김만든님 급여', '박하루님 급여', '만든빌딩']], what);
  }
  // 달마다 나가는 돈의 목록에는 한 분에 한 줄이고, 정해 두신 날과 다음 월급날이 선다
  const c = see({crew: team([...pay('s1', '김만든', 2300000, 31, ['2026-12', '2027-01']), ...PARK])}); assert.deepEqual(c.monthly.filter(s => s.crew).map(s => [s.key, s.name, s.cat, s.g, s.day, s.next]), [['crew|s1', '김만든님 급여', '급여', 2300000, 31, '2026-12-31'], ['crew|s2', '박하루님 급여', '급여', 2100000, 28, '2026-12-28']]);
  // 급여가 올랐으면 지난달에 나간 금액이 아니라 급여 갈래의 금액이다
  assert.deepEqual(wages(see({rows: bank({pays: [[28, 2000000, '김만든'], [28, 1900000, '박하루']]}), crew: team([...KIM, ...PARK])})), TWO);
});

test('급여가 통장에 다른 말이나 다른 금액으로 적혀 있어도 앞날에는 한 번만 선다', () => {
  // 은행이 붙인 말, 직함이나 가족의 이름, 이달부터 오른 급여. [적힌 이름, 그동안의 금액, 메모]
  const ways = [['급여', 2300000, '인터넷'], ['급여이체', 2300000, '타행이체'], ['이영자 급여', 2300000], ['김실장 급여', 2300000], ['디자이너 월급', 2300000], ['네일샵 급여', 2300000], ['알바비', 1500000], ['직원 급여', 1200000], ['급여이체', 2100000]];
  for (const [name, g, memo = ''] of ways) { const c = see({rows: bank({pays: [[28, g, name, '급여', {memo}]]}), crew: solo()}); assert.deepEqual([wages(c), c.rest], [ONE, 1800000], `${name} ${g} ${memo}`); }
  // 급여라는 말이 없어도 금액과 날이 꼭 같으면 그분의 급여다. 분류를 「급여」로 고르신 줄도 그렇다
  for (const [name, cat] of [['이영자', '그 밖에'], ['이영자', ''], ['이영자', '급여'], ['디자이너', '급여'], ['주방 이모', '급여']]) { const c = see({rows: bank({pays: [[28, 2300000, name, cat]]}), crew: solo()}); assert.deepEqual([wages(c), c.rest], [ONE, 1800000], `${name} ${cat}`); }
  // 가족의 계좌로 받으시는 분과 급여에 적지 않으신 디자이너가 함께 있다. 금액이 꼭 같은 줄이 김만든 님의 것이고, 디자이너의 월급은 그대로 남는다
  const c = see({rows: bank({pays: [[28, 2300000, '이영자', '그 밖에'], [28, 2350000, '디자이너 월급']]}), crew: solo()}); assert.deepEqual(names(c).sort(), ['김만든님 급여', '디자이너 월급', '만든빌딩']);
});

test('그달 급여를 나눠 보내거나, 늦거나, 다른 금액으로 보내셨어도 이미 나간 것을 또 빼지 않는다', () => {
  // [무슨 일, 월급날, 자료의 마지막 날, 12월에 나간 줄들, 아직 나갈 돈]
  const ways = [['연말이라 더 얹어 나흘 일찍', 28, '2026-12-24', [['2026-12-24', 2400000]], []], ['결근한 날을 뺌', 28, '2026-12-28', [['2026-12-28', 2200000]], []], ['열흘 늦게', 10, '2026-12-22', [['2026-12-20', 2300000]], []],
    ['같은 날 두 줄', 28, '2026-12-28', [['2026-12-28', 1300000], ['2026-12-28', 1000000]], []], ['월급날 앞에 두 번', 24, '2026-12-22', [['2026-12-21', 1000000], ['2026-12-22', 1300000]], []], ['나머지는 이름 없이', 28, '2026-12-29', [['2026-12-28', 1000000], ['2026-12-29', 1300000, '급여이체']], []],
    // 월급날 앞에 일부만 보내셨으면 나머지를 월급날에 뺀다. 월급날이 되도록 일부만 나갔으면 그만큼만 드린 것일 수 있어, 넉넉히 볼 때는 세지 않는다
    ['월급날 앞에 일부만', 28, '2026-12-26', [['2026-12-24', 1000000]], [['2026-12-28', 1300000, undefined]]], ['월급날에 일부만', 28, '2026-12-28', [['2026-12-28', 1000000]], [['2026-12-29', 1300000, 0]]]];
  for (const [what, day, to, list, want] of ways) {
    const past = ['2026-10', '2026-11'].map(m => ({date: `${m}-${day}`, g: 2300000, name: '김만든'})), c = see({today: shift(to, 1), rows: bank({to, more: [...past, ...list.map(([date, g, name = '김만든']) => ({date, g, name}))]}), crew: solo(pay('s1', '김만든', 2300000, day))});
    assert.deepEqual([c.items.filter(i => i.name !== '만든빌딩' && i.date < '2027-01-05').map(i => [i.date, -i.g, i.top]), c.unsent.n], [want, 0], what);
  }
});

test('이름 없는 급여: 나눠 보내신 것은 그달에 모아 보고, 월급날 앞에 적게 나간 것도 7할이 넘으면 그달 것이다', () => {
  const on = (list, crew = solo()) => see({rows: bank({to: '2026-12-24', more: list.map(([date, g, name]) => ({date, g, name}))}), crew}), months = (days, name) => ['10', '11', '12'].flatMap(m => days.map(([d, g]) => [`2026-${m}-${d}`, g, name])), next = ONE.slice(1);
  for (const [name, days] of [['급여이체', [[22, 1000000], [24, 1300000]]], ['직원 급여', [[23, 1150000], [24, 1150000]]], ['급여이체', [[21, 700000], [22, 700000], [24, 900000]]]]) { const c = on(months(days, name)); assert.deepEqual([wages(c), names(c), c.rest], [next, ['김만든님 급여', '만든빌딩'], 1800000], `${name} ${JSON.stringify(days)}`); }
  // 늘 둘로 나눠 보내시던 분의 이번 급여가 하나만 나갔다. 나머지만 월급날에 뺀다
  assert.deepEqual(wages(on(months([[22, 1000000], [24, 1300000]], '급여이체').slice(0, -1))), [['2026-12-28', '김만든님 급여', 1300000], ...next]);
  for (const [name, g] of [['급여이체', 2050000], ['급여', 1900000], ['직원 급여', 1700000]]) { const c = on([['2026-10-28', 2300000, name], ['2026-11-27', 2300000, name], ['2026-12-24', g, name]]); assert.deepEqual([wages(c), c.rest], [next, 1800000], `${name} ${g}`); }
  // 월급만큼 드린 상여가 나갔어도 그달 급여는 그대로 나갈 돈이다
  for (const name of ['김만든 상여', '김만든 연말 보너스', '김만든 떡값', '상여금']) assert.deepEqual(wages(see({rows: bank({pays: [[28, 2300000, '김만든 급여']], more: [{date: '2026-12-19', g: 2300000, name}]}), crew: solo()})), ONE, name);
});

test('적지 않으셨지만 급여 갈래가 통장에서 본 급여(seen): 그 줄을 다른 분의 급여로도, 달마다의 돈으로도 또 세지 않는다', () => {
  // 박하루 님은 시급이라 달마다 금액이 다르고, 급여 갈래는 어느 줄이었는지 알려 주지 않는다. 두 분 모두 이름 없이 나가고, 김만든 님의 12월 급여는 아직이다
  const pays = [['2026-10-20', 2050000], ['2026-10-28', 2300000], ['2026-11-20', 2180000], ['2026-11-27', 2300000], ['2026-12-21', 2240000]], hour = l => l.map(a => ({...a, wavy: true})), PARK20 = hour(pay('s2', '박하루', 2100000, 20)), seen = hour(['2026-10-20', '2026-11-20', '2026-12-20'].map(d => sent('s2', '박하루', d, 2100000)));
  const wrote = ['2026-10-28', '2026-11-27'].map(d => sent('s1', '김만든', d, 2300000)), c = see({rows: bank({more: pays.map(([date, g]) => ({date, g, name: '급여이체'}))}), crew: team([...KIM, ...PARK20.slice(1)], {seen, sent: wrote})}), want = [...ONE, ...['2027-01-20', '2027-02-20', '2027-03-20'].map(d => [d, '박하루님 급여', 2100000])].sort();
  assert.deepEqual([wages(c), names(c).sort(), c.rest], [want, ['김만든님 급여', '만든빌딩', '박하루님 급여'], 1800000]);
  // 김만든 님은 다른 통장으로 보내시고 적으신다. 이 통장에서 나가는 이름 없는 급여는 금액이 비슷해도 적지 않으신 다른 분의 것이다
  assert.deepEqual(names(see({rows: bank({pays: [[28, 2500000, '급여이체']]}), crew: solo(KIM, {sent: ['2026-09-28', ...wrote.map(s => s.day)].map(d => sent('s1', '김만든', d, 2300000))})})).sort(), ['급여이체', '만든빌딩']);
  // 15일이 월급날인데 21일에 들어오신 시급 직원. 첫 달 치와 둘째 달 치가 같은 날에 두 줄로 나갔고 첫 달 것만 적으셨다. 둘째 달의 줄은 함께 나간 다른 분의 급여가 아니라 그분의 것이다
  const late = [{date: '2026-10-15', g: 297300, what: 'wage', steady: true, who: 's1'}, {date: '2026-10-15', g: 1667540}, {date: '2026-11-15', g: 1812220}, {date: '2026-12-15', g: 1732660}].map(r => ({name: '급여이체', ...r})), early = hour(['2026-10-15', '2026-11-15', '2026-12-15'].map(d => sent('s1', '김만든', d, 1667540)));
  const two = see({rows: bank({more: late}), crew: solo(hour(pay('s1', '김만든', 1587570, 15, ['2027-01', '2027-02', '2027-03'])), {seen: early, sent: hour([sent('s1', '김만든', '2026-10-15', 297300, true)])})}); assert.deepEqual([names(two).sort(), wages(two).map(w => w[2])], [['김만든님 급여', '만든빌딩'], [1587570, 1587570, 1587570]]);
});

test('급여 갈래에 적지 않으신 분의 급여는 통장에서 찾은 대로 센다', () => {
  // 한 분만 적으셨고 통장에는 두 분 치가 한 줄로 나갔다. 나머지 2,100,000원은 그대로 남는다
  let c = see({rows: bank({pays: [[28, 4400000, '급여이체']]}), crew: team(KIM, {names: ['김만든']})}); assert.deepEqual(c.items.filter(i => i.name === '급여이체').map(i => [i.date, i.g]), [['2026-12-28', -2100000], ['2027-01-28', -2100000], ['2027-03-02', -2100000], ['2027-03-29', -2100000]]); assert.deepEqual([names(c).sort(), c.rest], [['급여이체', '김만든님 급여', '만든빌딩'], 1800000]);
  // 따로 나가는 알바비와 이름이 적힌 다른 분의 급여도 남는다
  c = see({rows: bank({pays: [[28, 2300000, '김만든'], [28, 300000, '알바비'], [10, 900000, '최가상 월급']]}), crew: team(KIM, {names: ['김만든']})}); assert.deepEqual(names(c).sort(), ['김만든님 급여', '만든빌딩', '알바비', '최가상 월급']);
  // 하루씩 일한 분의 일당은 앞날을 모르니, 급여 갈래가 맞춘 줄이어도 평소의 씀씀이에 남긴다. 달마다 두 번씩 90,000원이다
  const day = ['2026-10-05', '2026-10-13', '2026-11-04', '2026-11-12', '2026-12-04', '2026-12-15'].map(date => ({date, g: 90000, name: '정모의', cat: '급여', kept: true})); const some = list => see({rows: bank({more: list}), crew: team(KIM, {names: ['김만든'], sent: list.map(d => sent('d1', '정모의', d.date, d.g, true, true))})}); c = some(day); assert.deepEqual([c.rest, names(c)], [1980000, ['김만든님 급여', '만든빌딩']]);
  // 달에 한 번 모아 보내시는 일당은 달마다 나가는 돈이다
  c = some(['2026-10-15', '2026-11-16', '2026-12-15'].map(date => ({...day[0], date, g: 720000}))); assert.deepEqual([c.rest, c.monthly.filter(s => s.name === '정모의').map(s => [s.g, s.day])], [1800000, [[720000, 15]]]);
  // 두 분의 일당 100,000원과 200,000원을 한 줄로 보내셔도 앞날에서 사라지지 않는다. 달마다 세 번이다
  const days = ['2026-10-05', '2026-10-13', '2026-10-22', '2026-11-04', '2026-11-12', '2026-11-20', '2026-12-04', '2026-12-11', '2026-12-18']; c = see({rows: bank({more: days.map(date => ({date, g: 300000, name: '일당'}))}), crew: solo(KIM, {sent: days.flatMap(d => [sent('d1', '정모의', d, 100000, false, true), sent('d2', '한모의', d, 200000, false, true)])})}); assert.deepEqual([c.rest, names(c)], [2700000, ['김만든님 급여', '만든빌딩']]);
  // 새 직원을 12월에 처음 적으셨다. 9월부터 나가던 「급여이체」는 적지 않으신 다른 분의 것이라, 금액이 새 직원의 급여와 비슷하거나 같아도 그대로 남는다
  for (const g of [1800000, 2100000, 2300000, 2400000]) assert.equal(january(see({rows: bank({pays: [[18, g, '급여이체']], more: [{date: '2026-12-18', g: 2300000, name: '김만든'}]}), crew: solo(pay('s1', '김만든', 2300000, 18, ['2027-01', '2027-02', '2027-03']), {sent: [sent('s1', '김만든', '2026-12-18', 2300000)]})})), g + 2300000, `${g}`);
  // 세 분의 것을 한 줄로 보내시고 두 분의 것만 보냈다고 적으셨다. 남은 950,000원은 최가상 님의 지난 급여이지 다른 분의 것이 아니다
  const CHOI = pay('s3', '최가상', 950000, 28), wrote = ['2026-10-28', '2026-11-30'].flatMap(d => [sent('s1', '김만든', d, 2300000), sent('s2', '박하루', d, 2100000)]); c = see({rows: bank({pays: [[28, 5350000, '급여이체']]}), crew: team([...KIM, ...PARK, ...CHOI], {names: ['김만든', '박하루', '최가상'], sent: wrote})}); assert.deepEqual([names(c).sort(), c.rest], [['김만든님 급여', '만든빌딩', '박하루님 급여', '최가상님 급여'], 1800000]);
});

test('그만두신 분의 지난 급여는 앞으로 나갈 돈이 아니다', () => {
  const only = paid(['김만든님 급여', 2300000]), quit = ['2026-09-28', '2026-10-28', '2026-11-30'].map(d => sent('s2', '박하루', d, 2100000));
  let c = see({rows: bank({pays: [[28, 2300000, '김만든'], [10, 2100000, '박하루']]}), crew: team(KIM)}); assert.deepEqual([wages(c), names(c), c.rest], [only, ['김만든님 급여', '만든빌딩'], 1800000]);
  // 두 분의 것을 한 줄로 보내시던 통장에서도 그만두신 분의 몫을 가려낸다
  c = see({rows: bank({pays: [[28, 4400000, '급여이체']]}), crew: team(KIM, {sent: quit})}); assert.deepEqual([wages(c), names(c)], [only, ['김만든님 급여', '만든빌딩']]);
  // 그만두신 분의 급여를 적어 두지 않으셨어도, 그 뒤에 남은 분의 것만 나갔으면 알 수 있다
  c = see({rows: bank({more: [['2026-09-28', 4400000], ['2026-10-28', 4400000], ['2026-11-30', 2300000]].map(([date, g]) => ({date, g, name: '급여이체'}))}), crew: team(KIM)}); assert.deepEqual([wages(c), names(c), c.rest], [only, ['김만든님 급여', '만든빌딩'], 1800000]);
});

test('월급날 둘레: 이미 나간 것은 세지 않고, 아직 안 보이는 것은 까닭을 말한다', () => {
  const soon = paid(['김만든님 급여', 2300000]).slice(1), on = (today, to, x = {}, ahead = KIM, more = {}) => see({today, rows: bank({to, ...x}), crew: team(ahead, {names: ['김만든'], ...more})}), first = c => wages(c)[0], early = pay('s1', '김만든', 2300000, 24);
  // 월급날에 나갔는데 보냈다고 적지 않으셨다. 5,000원이 달라도 이름이 같으면 그 급여다
  const went = on('2026-12-29', '2026-12-29', {more: [{date: '2026-12-28', g: 2295000, name: '김만든', cat: '그 밖에'}]}); assert.deepEqual([wages(went), went.unsent], [soon, {n: 0, g: 0}]);
  // 어제 보냈다고 적으셨는데 통장 자료는 그 앞까지다. 보내신 날에 빼고, 그렇게 했다고 알린다(hand)
  const wrote = on('2026-12-29', '2026-12-27', {}, KIM.slice(1), {sent: [sent('s1', '김만든', '2026-12-28', 2300000)]}); assert.deepEqual([first(wrote), wrote.hand, wrote.items[0].top], [['2026-12-28', '김만든님 급여', 2300000], [{name: '김만든님 급여', g: 2300000}], undefined]);
  // 월급날(24일)이 자료보다 앞인데 통장에 없고 적지도 않으셨다. 오늘 나갈 돈으로 빼되, 다른 통장으로 보내셨을 수 있어 넉넉히 볼 때는 세지 않는다
  const none = on('2026-12-30', '2026-12-29', {}, early); assert.deepEqual([first(none), none.unsent, none.items[0].top], [['2026-12-30', '김만든님 급여', 2300000], {n: 1, g: 2300000}, 0]); assert.ok(none.items.filter(i => i.name === '김만든님 급여').every(i => i.top === 0), '이 통장에서 나간 것을 한 번도 본 적이 없는 분이다');
  // 지난달까지 이 통장에서 나갔으면 앞으로의 급여는 넉넉히 볼 때도 센다
  const seen = on('2026-12-30', '2026-12-29', {more: ['2026-10-23', '2026-11-24'].map(date => ({date, g: 2300000, name: '김만든'}))}, early); assert.deepEqual(seen.items.filter(i => i.name === '김만든님 급여').map(i => i.top), [0, undefined, undefined, undefined]);
  // 월급날이 오늘이면 아직 안 보내신 것이 보통이다
  const now = on('2026-12-28', '2026-12-27'); assert.deepEqual([first(now), now.unsent, now.items[0].top], [['2026-12-28', '김만든님 급여', 2300000], {n: 0, g: 0}, undefined]);
  // 두 분의 급여가 같고 한 분에게만 보내셨다. 그 줄은 다른 분의 급여가 아니다
  const half = see({today: '2026-12-28', rows: bank({to: '2026-12-28', more: [{date: '2026-12-28', g: 2300000, name: '김만든', kept: true, steady: true}]}), crew: team([...KIM.slice(1), ...pay('s2', '박하루', 2300000, 28)], {sent: [sent('s1', '김만든', '2026-12-28', 2300000, true)]})}); assert.deepEqual(wages(half).slice(0, 3), [['2026-12-29', '박하루님 급여', 2300000], ['2027-01-28', '김만든님 급여', 2300000], ['2027-01-28', '박하루님 급여', 2300000]]);
});

test('다른 통장이나 현금으로 보내시는 분의 급여는 빼지 않고 그렇다고 알린다', () => {
  const away = ['2026-10-28', '2026-11-27'].map(d => sent('s1', '김만든', d, 2300000)), c = see({crew: team([...KIM, ...PARK], {sent: away})}); assert.deepEqual([wages(c), c.away, names(c)], [paid(['박하루님 급여', 2100000]), ['김만든님 급여'], ['박하루님 급여', '만든빌딩']]);
  // 한 번이라도 이 통장에서 나갔으면 앞으로도 나간다고 본다. 자료의 마지막 사흘 안에 보내셨으면 아직 안 보이는 것일 수 있다
  assert.deepEqual(see({rows: bank({more: [{date: '2026-11-27', g: 2300000, name: '김만든'}]}), crew: team(KIM, {sent: away})}).away, []); assert.deepEqual(see({crew: team(KIM.slice(1), {sent: [sent('s1', '김만든', '2026-12-20', 2300000)]})}).away, []);
});

test('적어 두신 나갈 돈이 같은 급여면 한 번만 센다', () => {
  const fixed = [{name: '직원 급여', day: 28, g: 4400000}, {name: '박하루 월급', day: 28, g: 2000000}, {name: '최가상 급여', day: 10, g: 900000}], plans = [{name: '1월 급여', date: '2027-01-28', g: 4500000}, {name: '설 상여', date: '2027-02-05', g: 600000}];
  const adds = [{id: 'a1', name: '알바비', g: 2000000, date: '2026-12-28', every: true}, {id: 'a2', name: '김만든 1월 급여', g: 2300000, date: '2027-01-28', every: false}, {id: 'a3', name: '의자 할부', g: 200000, date: '2026-12-28', every: true}], c = see({crew: team([...KIM, ...PARK]), fixed, plans, adds});
  assert.deepEqual([...new Set(wages(c).map(([, name]) => name))].sort(), ['김만든님 급여', '박하루님 급여', '설 상여', '의자 할부', '최가상 급여']); assert.deepEqual(c.twins, [{id: 'a1', name: '급여', crew: true}, {id: 'a2', name: '김만든님 급여', crew: true}]);
  assert.deepEqual(wages(c).filter(([, name]) => name.endsWith('님 급여')), TWO);
  // 직함이나 가족의 이름으로 적어 두셨어도 금액과 날이 같으면 한 번이다
  for (const name of ['이영자 급여', '김실장 급여', '디자이너 월급', '네일샵 급여', '파트타이머 급여']) assert.equal(january(see({crew: solo(), fixed: [{name, day: 28, g: 2300000}]})), 2300000, name);
  // 급여라는 말 없이 적으셨어도 사람을 뜻하는 말이거나, 그분의 급여로 나간 줄에 적힌 이름이면 한 번이다
  for (const [said, name] of [['이영자', '이영자'], ['김만든', '디자이너'], ['김만든', '실장님'], ['김만든', '직원'], ['이영자', '김만든']]) assert.equal(january(see({rows: bank({pays: [[28, 2300000, said, '그 밖에']]}), crew: solo(), fixed: [{name, day: 28, g: 2300000}]})), 2300000, `${said} ${name}`);
  // 달마다 하나씩 예정이나 한 번 나갈 돈으로 적어 두신 급여도 달마다 한 번이다
  for (const [key, name, g] of [['plans', '직원 급여', 2500000], ['adds', '알바비', 2300000], ['adds', '급여이체', 2500000], ['plans', '직원', 2400000]]) assert.deepEqual(wages(see({crew: solo(), [key]: FOUR.slice(1).map((date, i) => ({id: 'a' + i, name, g, date, every: false}))})), ONE, `${key} ${name}`);
  // 두 분 치가 한 줄로 나가는데 한 분만 급여에 적으셨다. 합계로 적어 두신 급여는 어디에 적으셨든 그 둘을 더한 것이라 또 빼지 않는다
  const joint = bank({pays: [[28, 4400000, '급여이체']]}), all = {name: '직원 급여', g: 4400000}; for (const more of [{}, {fixed: [{...all, day: 28}]}, {adds: [{...all, id: 'a1', date: '2026-12-28', every: true}]}, {adds: [{...all, id: 'a1', date: '2027-01-28', every: false}]}, {plans: [{...all, date: '2027-01-28'}]}]) assert.equal(january(see({rows: joint, crew: solo(), ...more})), 4400000, JSON.stringify(more));
  // 다른 통장이나 현금으로 보내시는 분의 급여를 여기에 직접 더하셨으면 이 통장에서 나간다고 하신 것이라 적으신 대로 뺀다. 매출 관리의 고정비에 적으신 것은 어느 통장인지 몰라 빼지 않는다
  const cash = solo(KIM, {sent: ['2026-10-28', '2026-11-27'].map(d => sent('s1', '김만든', d, 2300000))}), mine = {id: 'a1', name: '김만든 급여', g: 2300000}; assert.deepEqual([{}, {adds: [{...mine, date: '2026-12-28', every: true}]}, {adds: [{...mine, date: '2027-01-28', every: false}]}, {fixed: [{...mine, day: 28}]}].map(more => january(see({crew: cash, ...more}))), [0, 2300000, 2300000, 0]);
  // 세금이나 월세처럼 다른 돈은 금액이 급여와 같아도 남는다
  assert.ok(wages(see({crew: team(KIM), fixed: [{name: '창고 월세', day: 28, g: 2300000}]})).some(([, name]) => name === '창고 월세'));
});

test('급여를 세면 모자라는 날이 보인다. 지난 30일을 되재는 데에는 실제로 나간 대로 넣는다', () => {
  // 하루에 40,000원이 남고 월세 900,000원이 나가는 가게가 이달부터 직원 두 분에게 달마다 2,700,000원을 보낸다. 통장만으로는 알 수 없다.
  // 1월 4일까지 13일 동안 520,000원이 남고 급여와 월세로 3,600,000원이 나간다: 2,780,000 + 520,000 - 3,600,000
  const low = {rows: bank({daily: 100000, start: 1000000})}, staff = [...pay('s1', '김만든', 1500000, 28), ...pay('s2', '박하루', 1200000, 28)]; assert.equal(see(low).short, null); const c = see({...low, crew: team(staff)}); assert.deepEqual([c.start, c.short.date, c.short.g, c.short.sums.monthly], [2780000, '2027-01-04', 300000, -3600000]);
  // 이름으로 나가던 급여는 되재기에서도 그대로 나간 것이라, 문턱이 달라지지 않는다
  const same = [[28, 2300000, '김만든'], [28, 2100000, '박하루']], [none, some] = [undefined, team([...KIM, ...PARK])].map(crew => see({rows: bank({from: '2026-08-02', pays: same}), crew})); assert.deepEqual([some.missed, some.limit], [none.missed, none.limit]);
});

test('앞으로의 급여는 어떤 가게에서도 한 번씩만 선다: 답을 아는 가게 500곳', () => {
  let s = 20261225; const rnd = n => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s >> 8) % n; }, one = l => l[rnd(l.length)], PEOPLE = [['s1', '김만든', '이영자', 2300000], ['s2', '박하루', '박정숙', 1600000], ['s3', '최가상', '오순덕', 950000]];
  for (let i = 0; i < 500; i++) {
    const today = one(['2026-12-24', '2026-12-29', '2027-01-12', '2027-01-27', '2027-02-11']), to = shift(today, -rnd(3)), from = shift(to, -100 - rnd(40)), way = one(['name', 'word', 'joint', 'kin']), halves = way !== 'joint' && rnd(4) === 0, day = one([5, 10, 15, 20, 25]), people = PEOPLE.slice(0, 1 + rnd(3)).map(([who, name, kin, g], n) => ({who, name, kin, g: g + rnd(20) * 1010, day: way === 'joint' ? day : one([5, 10, 15, 20, 25]), known: way === 'joint' || n === 0 || rnd(5) > 0}));
    const until = cashOf({today, rows: bank({from, to})}).until, pays = [], ahead = [], told = [], seen = [], want = [], label = p => (!p.known || way === 'name' ? `${p.name}${one(['', ' 급여', ' 월급'])}` : way === 'kin' ? p.kin : one(['급여이체', '급여이체 국민은행', '직원급여 인터넷', '12월 급여']));
    for (const p of people) { p.label = label(p); if (way !== 'joint') for (const g of halves ? [Math.round(p.g * .4), p.g - Math.round(p.g * .4)] : [p.g]) pays.push([p.day, g, p.label, /급여|월급/.test(p.label) ? '급여' : '그 밖에']); } if (way === 'joint') pays.push([day, people.reduce((n, p) => n + p.g, 0), '급여이체']);
    const wrote = rnd(3) > 0; for (const p of people) for (let m = monthShift(from.slice(0, 7), 1); m <= until.slice(0, 7); m = monthShift(m, 1)) {
      const due = `${m}-${String(p.day).padStart(2, '0')}`, on = onDay(m, p.day), went = on <= to; if (due > until) continue; if (!went) want.push({...p, due}); if (!p.known) continue;
      // 지난달까지의 것은 모두 적으셨거나 하나도 적지 않으셨고, 마지막 것은 적으셨을 수도 아직일 수도 있다. 적지 않으셨어도 급여 갈래가 통장에서 알아본 것은 앞으로의 급여에서 빠져 온다
      const last = gap(on, to) <= 25, met = ['name', 'word'].includes(way) && rnd(2); if (went && (last ? rnd(2) : wrote)) told.push(sent(p.who, p.name, on, p.g)); else if (!went || last && !met) ahead.push({who: p.who, name: p.name, day: due, g: p.g, on: p.day}); else if (last) seen.push(sent(p.who, p.name, due, p.g));
    }
    const c = cashOf({today, rows: bank({from, to, pays}), crew: {ahead, sent: told, seen, names: people.filter(p => p.known).map(p => p.name)}}), got = c.items.filter(x => x.name !== '만든빌딩'), what = `${i}번째 가게 ${today} ${way}${halves ? ' 둘로' : ''} ${JSON.stringify(people)} ${JSON.stringify(c.items.map(x => [x.date, x.name, x.g]))}`;
    assert.equal(got.reduce((n, x) => n - x.g, 0), want.reduce((n, p) => n + p.g, 0), what); assert.equal(got.length, want.length, what); assert.deepEqual([c.rest, c.unsent.n, c.away], [1800000, want.filter(p => p.known && p.due < to).length, []], what);
  }
});
