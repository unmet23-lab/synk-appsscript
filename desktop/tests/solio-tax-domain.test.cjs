'use strict';
// 솔리오 장부의 계산: 합치기, 부가세, 손익, 3.3%, 기한. 자료는 모두 지어낸 값이다
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/solio-tax-domain.cjs');
const {readTable} = require('../src/solio-tax-read.cjs');
const F = require('./helpers/solio-tax-files.cjs');

/* 표마다 다른 파일이다. told: 「같은 매출」인지 여쭌 것에 모두 그렇게 답한 장부, out: 그 장부의 매출 */
const raws = (...tables) => tables.flatMap((t, i) => { const r = readTable([t], {file: 'f' + i}); assert.equal(r.ok, true, JSON.stringify(r)); return r.rows; });
const H2 = D.periodOf('2026-12-19', 'normal');
const one = (list, f) => { const x = list.filter(f); assert.equal(x.length, 1, '하나여야 한다: ' + x.map(e => e.name + e.g)); return x[0]; };
const kinds = e => e.raws.map(r => r.kind).join('+');
const told = (rs, v) => D.build({raws: rs, choices: new Map(D.build({raws: rs}).filter(e => v && e.ask === 'twice').map(e => [e.id, {ans: {v, ask: 'twice', to: e.twin}}]))}), out = (rs, v = '') => D.vatOf(told(rs, v), H2).outG;
/* 두 파일과 같은 매출인지 여쭌 것(twice, dup)에 모두 v로 답한 장부 */
const agreed = (rs, v = 'same') => { let choices = new Map(), list = D.build({raws: rs}); for (let n = 0; n < 9; n++) { const es = list.filter(e => e.open && ['twice', 'dup'].includes(e.ask)); if (!es.length) break; choices = new Map(choices); for (const e of es) choices.set(e.id, {...choices.get(e.id), [D.fieldOf(e)]: {v, ask: e.ask, to: e.twin}}); list = D.build({raws: rs, choices}); } return list; };

test('세금계산서와 통장, 세금계산서와 카드, 카드와 체크카드 출금은 한 거래가 된다', () => {
  const list = D.build({raws: raws(
    F.invoices('ii', [['2026-07-05', 'a-1', '222-33-44444', '만든빌딩', 500000, 50000, '임대료'], ['2026-07-11', 'a-2', '555-66-77777', '앨범공방', 220000, 22000, '앨범']]),
    F.bizCards([['2026-07-12', '(주)앨범공방', '555-66-77777', 220000, 22000], ['2026-07-03', '네이버광고', '111-11-11111', 100000, 10000]]),
    F.bank([['2026-07-06 09:00', '만든빌딩', 550000, 0, 900000], ['2026-07-03 10:00', '네이버광고', 110000, 0, 790000]]))});
  assert.equal(list.length, 3);
  assert.equal(kinds(one(list, e => e.name === '만든빌딩')), 'ii+bank');
  assert.equal(kinds(one(list, e => e.name === '앨범공방')), 'ii+biz');
  assert.equal(kinds(one(list, e => e.name === '네이버광고')), 'biz+bank');
  const v = D.vatOf(list, H2);
  assert.equal(v.inn, 82000); assert.equal(v.innN, 3);
  const t = D.tally(list, 6);
  assert.deepEqual(t, {total: 6, merged: 3, lost: 0, calc: 0, entries: 3}); assert.equal(t.total - t.merged + t.calc, t.entries);
});
test('다달이 내는 월세는 통장에 달이나 건물주의 이름만 적혀 있어도 그 달의 세금계산서와 한 거래다', () => {
  const months = [5, 6, 7, 8], pay = (name, d = 25) => months.map(m => [`2026-0${m}-${d} 09:00`, name(m), 880000, 0, 1]), ii = (no = '222-33-44444', name = '만든건물') => months.map(m => [`2026-0${m}-25`, name + m, no, name, 800000, 80000, '월세']);
  const of = (bills, bank, card = []) => D.build({raws: raws(F.invoices('ii', bills), F.bank(bank.sort((a, b) => (a[0] < b[0] ? -1 : 1))), ...(card.length ? [F.bizCards(card)] : []))}), sums = list => [list.filter(e => kinds(e) === 'ii+bank').length, list.length], rent = m => `${m}월 월세`;
  for (const name of [() => '월세', rent, m => `월세 260${m}`, () => '김건물', () => '한빛인쇄']) assert.deepEqual(sums(of(ii(), pay(name))), [4, 4], name(3));
  // 같은 금액이 두 곳으로 나갔으면 계산서와 같은 분류로 읽히는 쪽이다. 둘 다 사람 이름이면 어느 쪽인지 모르니 잇지 않고 여쭌다
  const both = of(ii(), [...pay(rent), ...pay(() => '김직원', 10)]); assert.deepEqual([sums(both), both.filter(e => e.name === '김직원' && e.open).length], [[4, 8], 4]); assert.deepEqual(sums(of(ii(), [...pay(() => '김건물'), ...pay(() => '박직원', 10)])), [0, 12]);
  // 다른 분류로 읽히는 돈, 생활비, 이자, 카드로 이미 낸 계산서는 잇지 않는다. 같은 금액의 계산서를 끊은 곳이 둘이면 사람 이름은 여쭙고, 「월세」는 어느 건물주에 이어도 지출의 합이 같다
  for (const name of ['만든통신요금', '생활비', '대출이자']) assert.equal(sums(of(ii(), pay(() => name)))[0], 0, name); assert.equal(of(ii(), pay(() => '김건물'), months.map(m => [`2026-0${m}-25`, '만든건물', '222-33-44444', 800000, 80000])).filter(e => e.open).length, 4); const two = [...ii(), ...ii('994-81-30625', '만든창고')]; assert.deepEqual([sums(of(two, pay(() => '김건물'))), sums(of(two, pay(() => '월세')))], [[0, 12], [4, 8]]);
});
test('받은 계산서의 대금은 이름을 달리 적거나 모아 내거나 나눠 내도 지출이 한 번만 선다', () => {
  const M = [1, 2, 3, 4, 5, 6], day = (m, d) => `2026-0${m}-${String(d).padStart(2, '0')}`, ROOM = ['994-81-30625', '만든개발'], FOOD = ['994-81-30633', '만든식자재'], DESK = ['994-81-30644', '만든가구'];
  const bill = (m, d, item, g, who = ROOM) => [day(m, d), [who[0], item, m, d].join(), ...who, g / 11 * 10, g / 11, item], out = (m, d, name, g) => [day(m, d) + ' 09:00', name, g, 0, 1], rent = M.map(m => bill(m, 20, '임대료', 1100000)), food = M.flatMap(m => [4, 11, 18, 25].map(d => bill(m, d, '식자재', 11000 * (m * 3 + d), FOOD))), monthly = m => food.filter(b => b[0].startsWith('2026-0' + m)).reduce((n, b) => n + b[4] + b[5], 0);
  const of = (bills, bank) => D.build({raws: raws(F.invoices('ii', bills), F.bank(bank.sort((a, b) => (a[0] < b[0] ? -1 : 1))))}), spent = list => list.reduce((n, e) => n + (e.io === 'out' && !e.own ? e.g : 0), 0);
  for (const [why, bills, bank, want] of [
    ['같은 건물주에게 달마다 다른 이름으로 보냈다', rent, ['월세', '26.02 임대료', '사무실 월세', '상가 임차료', '5월 월세입금', '만든개발'].map((name, i) => out(i + 1, 25, name, 1100000)), 6600000],
    ['월세와 관리비를 더해 보냈다', [...rent, ...M.map(m => bill(m, 20, '관리비', 110000))], M.map(m => out(m, 25, m + '월 월세', 1210000)), 7260000],
    ['얹어 보낸 관리비에는 계산서가 없고, 마지막 달의 계산서는 아직 내지 않았다', rent, M.slice(1).map(m => out(m, 5, m + '월 월세', 1210000)), 6600000 + 5 * 110000],
    ['계산서는 석 달 치를 한 번에 받는다', [bill(3, 31, '임대료', 3300000), bill(6, 30, '임대료', 3300000)], M.map(m => out(m, 25, '월세', 1100000)), 6600000],
    ['한 달 치를 모아 다음 달에 낸다', food, M.map(m => out(m + 1, 10, '만든식자재', monthly(m))), M.reduce((n, m) => n + monthly(m), 0)],
    ['미리 넣어 두고 쓰고, 6,600,000원어치를 쓰고 남은 돈은 아직 계산서가 없다', food, M.map(m => out(m, 1, '만든식자재', 1300000)), 7800000],
    ['계약금과 잔금', [bill(3, 20, '책상', 3300000, DESK)], [out(3, 5, '만든가구 계약금', 1000000), out(4, 2, '만든가구 잔금', 2300000)], 3300000],
    ['대표자의 이름으로 나눠 보냈다', [bill(3, 20, '책상', 3300000, DESK)], [out(3, 21, '이가상', 1300000), out(4, 2, '이가상', 2000000)], 3300000],
    ['상호가 두 글자이고, 은행이 이름 옆에 적요를 붙였다', [bill(3, 20, '책상', 1100000, ['994-81-30644', '주식회사 새론'])], [[...out(3, 21, '새론', 500000), '인터넷뱅킹'], [...out(4, 2, '(주)새론', 600000), '이체']], 1100000],
    ['상호가 두 글자이고, 옆 칸에 무슨 일인지나 몇 번째 돈인지를 적었다', [bill(3, 20, '책상', 1100000, ['994-81-30644', '주식회사 새론'])], [[...out(3, 21, '새론', 500000), '사무실 책상 두 개'], [...out(4, 2, '（주）새론 2차', 600000), '새론']], 1100000],
    ['상호가 두 글자이고, 무슨 돈인지를 이름 옆에 적었다', [bill(3, 20, '책상', 1100000, ['994-81-30644', '주식회사 새론'])], [out(3, 21, '새론 제작대금', 500000), out(4, 2, '새론 제품촬영비', 600000)], 1100000],
    ['계산서 석 장을 저마다 두 번에 나눠 냈고, 그 하나가 앞 계산서의 금액과 같다', [bill(1, 8, '책상', 1100000, DESK), bill(2, 3, '의자', 1650000, DESK), bill(3, 5, '선반', 2200000, DESK)], [out(1, 19, '만든가구', 330000), out(2, 1, '만든가구', 770000), out(2, 5, '만든가구', 825000), out(3, 3, '만든가구', 825000), out(3, 5, '만든가구', 1100000), out(3, 17, '만든가구', 1100000)], 4950000],
    ['넉 장에서는 나눠 낸 돈 하나만 갈 곳을 잃는다. 통장 자료는 첫 장을 받은 뒤부터 있다', [bill(1, 6, '책상', 770000, DESK), bill(2, 2, '의자', 330000, DESK), bill(2, 23, '선반', 330000, DESK), bill(3, 24, '책장', 1100000, DESK)], [out(1, 18, '만든가구', 231000), out(2, 5, '만든가구', 165000), out(2, 14, '만든가구', 165000), out(2, 17, '만든가구', 539000), out(2, 27, '만든가구', 330000), out(4, 11, '만든가구', 330000), out(5, 11, '만든가구', 770000)], 2530000],
    ['첫 장을 받고 한 달 반이 지나서야 나눠 내기 시작했다. 통장 자료도 그때부터 있다', [bill(1, 1, '책상', 220000, DESK), bill(1, 31, '의자', 330000, DESK), bill(3, 2, '선반', 440000, DESK), bill(3, 27, '책장', 660000, DESK)], [[2, 18, 110000], [2, 19, 132000], [2, 25, 110000], [2, 26, 198000], [3, 3, 264000], [3, 10, 176000], [3, 28, 330000], [4, 4, 330000]].map(([m, d, g]) => out(m, d, '만든가구', g)), 1650000],
    ['두 글자 상호와 앞머리만 같은 다른 회사에 보낸 돈이다', [bill(3, 20, '책상', 1100000, ['994-81-30644', '주식회사 새론'])], [[...out(3, 25, '새론 생명', 500000), '이체']], 1600000],
    ['이름이 적힌 돈은 금액만 같은 남의 계산서에 붙지 않는다', [bill(3, 4, '식자재', 1100000, FOOD), bill(3, 11, '식자재', 1100000, FOOD), bill(3, 20, '책상', 2200000, DESK)], [out(3, 25, '만든식자재', 2200000)], 4400000],
    ['급여는 금액이 같아도 대금이 아니다', [bill(5, 2, '책상', 2200000, DESK)], [out(5, 10, '이영희 급여', 2200000)], 4400000],
  ]) assert.equal(spent(of(bills, bank)), want, why);
  // 계산서보다 더 보낸 만큼만 지출로 남고, 얼마를 뺐는지 적어 둔다
  assert.deepEqual(of([rent[2]], [out(3, 25, '3월 월세', 1210000)]).filter(e => kinds(e) === 'bank').map(e => [e.io, e.g, e.cut, e.cat]), [['out', 110000, 1100000, '월세']]);
});
/* 한 해의 받은 계산서와 통장으로 세운 장부의 지출. bills: [달, 날, 상대, 품목, 합계], bank: [달, 날, 이름, 금액] */
const yearOf = (() => {
  const day = (m, d) => `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return (bills, bank, choices) => D.build({choices, raws: raws(F.invoices('ii', bills.map(([m, d, who, item, g], i) => [day(m, d), 'y-' + i, ...who, g / 11 * 10, g / 11, item])), F.bank(bank.map(([m, d, name, g]) => [day(m, d) + ' 09:00', name, g, 0, 1]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))))});
})();
const spentIn = list => list.reduce((n, e) => n + (e.io === 'out' && !e.own ? e.g : 0), 0), mm = (a, b) => Array.from({length: b - a + 1}, (_, i) => a + i), ROOM1 = ['994-81-30625', '만든개발'], FOOD1 = ['994-81-30633', '만든식자재'], DESK1 = ['994-81-30644', '만든가구'];
test('계산서 없이 따로 쓴 돈은, 통장을 언제부터 넣으셨든 계산서의 대금에 들어가지 않고 지출로 남는다', () => {
  const rent = mm(1, 12).map(m => [m, 20, ROOM1, '임대료', 1100000]), food = mm(1, 12).map(m => [m, 28, FOOD1, '식자재', 550000 + m * 11000]), paper = food.reduce((n, b) => n + b[4], 0);
  for (const from of [1, 4, 7, 10]) {
    // 관리비라고 적었든 건물주의 이름만 적었든, 월세를 계산서대로 내 오신 곳이면 통장이 시작하기 전의 월세는 이미 낸 것이다
    for (const name of ['만든개발 관리비', '만든개발']) { const list = yearOf(rent, mm(from, 12).flatMap(m => [[m, 25, '만든개발', 1100000], [m, 26, name, 150000]])); assert.deepEqual([spentIn(list) - 13200000, list.filter(e => e.io === 'move').length], [150000 * (13 - from), 0], `${from}월부터 ${name}`); }
    assert.equal(spentIn(yearOf(food, mm(from, 12).flatMap(m => [[m, 28, '만든식자재', 550000 + m * 11000], [m, 28, '만든식자재', 77000]]))) - paper, 77000 * (13 - from), `${from}월부터 식자재`);
  }
  // 한 달만 다른 길로 냈어도, 계산서대로 내 오신 곳에서 산 작은 것은 그 전의 계산서로 넘어가지 않는다. 비어 있는 그 달의 계산서까지만 채운다
  assert.equal(spentIn(yearOf(food, mm(5, 12).flatMap(m => [...(m === 8 ? [] : [[m, 28, '만든식자재', 550000 + m * 11000]]), [m, 28, '만든식자재', 209000]]))) - paper, 209000 * 8 - (550000 + 8 * 11000));
});
test('한 달씩 어긋나게 냈거나 나눠 갚는 중이어도, 받은 계산서의 대금이 지출로 한 번 더 서지 않는다', () => {
  const rent = mm(1, 12).map(m => [m, 1, ROOM1, '임대료', 1100000]), quarter = [3, 6, 9, 12].map(m => [m, 28, ROOM1, '임대료', 3300000]);
  for (const from of [1, 2, 3, 7, 11]) {
    const M = mm(from, 12);
    // 달 끝에 둘로 나눠 보낸다. 다음 달 1일의 계산서가 더 가깝지만 그달의 대금이다
    assert.equal(spentIn(yearOf(rent, M.flatMap(m => [[m, 26, '월세', 400000], [m, 27, '월세', 700000]]))), 13200000, `${from}월부터 나눠 낸 월세`);
    assert.equal(spentIn(yearOf(quarter, M.map(m => [m, 4, '사무실 월세', 1100000]))), 13200000, `${from}월부터 석 달 치 계산서`);
    // 장비 하나를 열 달에 나눠 갚는다
    assert.equal(spentIn(yearOf([[2, 15, DESK1, '작업대', 6600000]], mm(Math.max(3, from), 12).map(m => [m, 25, '만든가구', 660000]))), 6600000, `${from}월부터 나눠 갚은 장비`);
  }
  // 끝자리를 잘라 보내셨으면 다 낸 것이고, 수신료를 얹어 내셨으면 얹은 만큼만 지출이다
  assert.equal(spentIn(yearOf([[3, 5, DESK1, '책상', 1234200]], [[3, 9, '만든가구', 1234000]])), 1234200); assert.equal(spentIn(yearOf([[3, 28, ['994-27-30619', '한국전력공사'], '전기요금', 110000]], [[4, 10, '한전전기요금', 112500]])), 112500);
  // 나중에 돌려받을 보증금은 월세의 대금도 비용도 아니다
  assert.equal(spentIn(yearOf(rent.slice(0, 1), [[1, 2, '만든개발 보증금', 11000000]])), 1100000);
});
test('이름의 앞 글자만 같은 회사나 물건을 빌려준 곳의 계산서는, 다른 데 쓴 돈의 대금이 아니다', () => {
  const pay = (who, name) => spentIn(yearOf([[7, 28, ['994-81-30625', who], '이용료', 330000]], [[8, 10, name, 45000]])) - 330000, both = item => spentIn(yearOf([[7, 10, ['994-81-30677', '(주)만든테크'], item, 55000]], [[7, 25, '김창고 월세', 770000]]));
  for (const [who, same, other] of [['네이버 주식회사', ['네이버', '네이버 광고비'], ['네이버페이', '네이버 페이', '네이버페이충전', '네이버파이낸셜']], ['(주)카카오', ['카카오'], ['카카오페이', '카카오모빌리티']], ['네이버파이낸셜 주식회사', [], ['네이버페이']], ['만든인쇄', ['만든인쇄 잔금', '(주)만든인쇄', '만든인쇄강남점'], ['만든인쇄소', '만든인']], ['주식회사 케이티', ['KT'], ['케이티엠']]]) { for (const n of same) assert.equal(pay(who, n), 0, who + ' ' + n); for (const n of other) assert.equal(pay(who, n), 45000, who + ' ' + n); }
  for (const item of ['복합기 임대료', '키오스크 임대료', '포스 임대료', 'CCTV 4대 임대료', '커피머신 임대료', '에어컨 임대료', '승합차 임대료', '냉장고 임대']) assert.equal(both(item), 825000, item);
  // 가게 지출이라고 답하신 것은 이름이 비슷한 곳의 계산서가 나중에 와도 지출이다
  const bank = raws(F.bank([['2026-08-10 09:00', '네이버페이', 45000, 0, 1]])), e = one(D.build({raws: bank}), x => x.ask === 'out'), choices = new Map([[e.id, {ans: {v: 'biz', ask: 'out'}}]]);
  assert.deepEqual([spentIn(D.build({raws: bank, choices})), spentIn(yearOf([[7, 28, ['994-81-30625', '네이버 주식회사'], '이용료', 330000]], [[8, 10, '네이버페이', 45000]], choices))], [45000, 375000]);
});
test('계산서의 대금으로 맞춘 출금은 어느 계산서인지 말하고, 따로 쓴 돈이라고 하시면 지출로 센다', () => {
  const bills = [[3, 20, ROOM1, '임대료', 1100000], [4, 20, ROOM1, '임대료', 1100000]], bank = [[5, 25, '만든개발', 700000]], was = yearOf(bills, bank), b = one(was, e => kinds(e) === 'bank');
  assert.deepEqual([b.io, b.dues, b.apart], ['move', [{date: '2026-03-20', name: '만든개발', g: 1100000}], undefined]); assert.equal(spentIn(was), 2200000);
  const now = yearOf(bills, bank, new Map([[b.id, {apart: true}]])), c = one(now, e => kinds(e) === 'bank'); assert.deepEqual([c.io, c.g, c.dues, c.apart], ['out', 700000, undefined, true]); assert.equal(spentIn(now), 2900000);
  // 금액이 같은 남의 계산서에도 다시 붙이지 않는다
  assert.equal(spentIn(yearOf([...bills, [5, 20, DESK1, '책상', 700700]], [[5, 25, '만든개발', 700700]], new Map([[one(yearOf(bills, [[5, 25, '만든개발', 700700]]), e => kinds(e) === 'bank').id, {apart: true}]]))), 2200000 + 2 * 700700);
});
test('카드 매출은 수수료를 뗀 입금과 맞추고, 차이를 카드 수수료로 적는다', () => {
  const list = D.build({raws: raws(
    F.cardSales([['2026-07-02', '11:00', '만든카드', '1', 100000], ['2026-07-06', '11:00', '만든카드', '2', 200000], ['2026-07-06', '12:00', '만든카드', '3', 300000]]),
    F.bank([['2026-07-04 01:00', '만든카드', 0, 99500, 1], ['2026-07-08 01:00', '만든카드', 0, 497500, 2]]))});
  const ins = list.filter(e => e.io === 'in');
  assert.equal(ins.length, 3); assert.deepEqual(ins.map(e => e.got).sort((a, b) => a - b), [99500, 199000, 298500]);
  const fee = one(list, e => e.name === '카드 수수료');
  assert.equal(fee.g, 3000); assert.equal(fee.vat, 0);
  const v = D.vatOf(list, H2);
  assert.equal(v.out, Math.round(100000 / 11) + Math.round(200000 / 11) + Math.round(300000 / 11)); assert.equal(v.slipG, 600000); assert.equal(v.credit, 7800);
  const t = D.tally(list, 5); assert.equal(t.total - t.merged + t.calc, t.entries);
});
test('달마다 합친 카드 매출이 있는 달의 입금은 다시 세지 않고, 자료가 없는 달은 입금으로 먼저 센다', () => {
  const list = D.build({raws: raws(F.cardMonths([['2026-11', 20, 3000000]]),
    F.bank([['2026-11-10 01:00', '신한카드', 0, 1500000, 1], ['2026-12-02 01:00', '신한카드', 0, 1400000, 2], ['2026-12-18 01:00', '신한카드', 0, 500000, 3]]))});
  const month = one(list, e => e.month === '2026-11');
  assert.equal(month.date, '2026-11-30'); assert.equal(month.in, 2900000);
  const wait = one(list, e => e.wait);
  assert.equal(wait.g, 500000); assert.equal(wait.slip, true);
  assert.equal(D.vatOf(list, H2).slipG, 3500000);
});
test('카드값, 내 계좌끼리, 생활비, 이자, 환급은 매출이나 지출로 세지 않는다', () => {
  const a = F.bank([['2026-07-10 09:00', '생활비', 1300000, 0, 1], ['2026-07-14 09:00', '신한카드', 400000, 0, 2], ['2026-07-15 09:00', '옮김', 700000, 0, 3], ['2026-07-18 09:00', '김가상', 0, 300000, 4], ['2026-07-31 09:00', '예금이자', 0, 120, 5], ['2026-08-25 09:00', '국세환급금', 0, 50000, 6]]);
  const b = F.bank([['2026-07-15 09:00', '옮김', 0, 700000, 1]], {no: '999-888-777666'});
  const all = raws(a, b), asked = D.build({raws: all, me: {boss: '김가상'}}), me = one(D.live(asked), () => true);
  // 사장님과 이름이 같은 손님일 수도 있어 한 번은 여쭙는다
  assert.deepEqual([me.name, me.ask, me.open], ['김가상', 'in', true]);
  const list = D.build({raws: all, me: {boss: '김가상'}, rules: new Map([[me.group, {ans: {v: 'own', from: '2026-07-01'}}]])});
  assert.equal(list.length, 6); assert.equal(D.live(list).length, 0);
  assert.equal(kinds(one(list, e => e.name === '내 계좌끼리 옮긴 돈')), 'bank+bank');
  assert.equal(D.vatOf(list, H2).due, 0);
});
test('정하지 않은 거래는 세금이 더 나오는 쪽으로 세고, 답하면 그만큼만 바뀐다', () => {
  const rows = raws(F.bizCards([['2026-07-18', '만든주유소', '222-22-22222', 100000, 10000], ['2026-08-18', '만든주유소', '222-22-22222', 100000, 10000], ['2026-08-21', '쿠팡(주)', '333-33-33333', 50000, 5000], ['2026-09-21', '쿠팡', '333-33-33333', 50000, 5000], ['2026-09-12', '처음보는가게', '444-44-44444', 30000, 3000, '']]),
    F.bank([['2026-11-22 09:00', '박가상', 0, 1100000, 1], ['2026-11-23 09:00', '최가상', 300000, 0, 2]]));
  const base = D.build({raws: rows}), v0 = D.vatOf(base, H2);
  assert.equal(v0.out, 100000); assert.equal(v0.inn, 0); assert.equal(v0.due, 100000);
  const asks = D.asksOf(base, H2, {});
  assert.deepEqual(asks.map(q => [q.title, q.n, q.save]), [['박가상 입금 1건', 1, 100000], ['주유소 2건', 2, 20000], ['쿠팡 2건', 2, 10000], ['처음보는가게 1건', 1, 3000], ['최가상 1건', 1, 0]]);
  // 나간 돈은 정하기 전까지 쓴 돈으로도 세지 않는다
  assert.equal(D.months(base).find(m => m.m === '2026-11').spend, 0);
  const answer = (group, ans) => D.build({raws: rows, rules: new Map([[group, {ans}]])});
  assert.equal(D.vatOf(answer('car', 'van'), H2).due, 80000);
  assert.equal(D.vatOf(answer('car', 'sedan'), H2).due, 100000);
  const coupang = asks.find(q => q.title.startsWith('쿠팡')), own = answer(coupang.key, 'own');
  assert.equal(D.vatOf(own, H2).due, 100000); assert.equal(own.filter(e => e.own).length, 2);
  assert.equal(D.vatOf(answer(asks[0].key, 'own'), H2).due, 0);
  // 그 거래에만 정한 것은 같은 곳의 다른 거래로 번지지 않는다
  const only = D.build({raws: rows, choices: new Map([[asks[1].ids[0], {ans: 'van'}]])});
  assert.equal(D.vatOf(only, H2).due, 90000);
  assert.equal(only.filter(e => e.ask === 'car' && e.open).length, 1);
});
test('승용차 비용, 교통 요금, 면세와 간이과세자, 접대비, 해외 결제는 빼 주지 않는다', () => {
  const list = D.build({raws: raws(F.bizCards([['2026-07-01', '카카오T택시', '111-11-11111', 10000, 1000], ['2026-07-02', '만든꽃집', '222-22-22222', 20000, 0, '불공제', '면세사업자'], ['2026-07-03', '만든인쇄', '333-33-33333', 20000, 2000, '불공제', '간이과세자'], ['2026-07-04', 'NOTION LABS', '', 15000, 1500], ['2026-07-05', '만든택배', '555-55-55555', 10000, 1000]])),
    choices: new Map()});
  assert.deepEqual(list.map(e => [e.name, e.ded, e.why || '']), [['카카오T택시', false, '교통 요금'], ['만든꽃집', false, '면세'], ['만든인쇄', false, '간이과세자'], ['NOTION LABS', false, '해외 결제'], ['만든택배', true, '']]);
  const gift = D.build({raws: raws(F.bizCards([['2026-07-05', '만든택배', '555-55-55555', 10000, 1000]])), rules: new Map([['p:out:만든택배', {cat: '접대'}]])});
  assert.equal(gift[0].ded, false); assert.equal(gift[0].why, '접대비');
});
test('예정고지로 낸 부가세만 빼고, 다른 세금은 여쭙거나 빼지 않는다', () => {
  const list = D.build({raws: raws(F.bank([['2026-07-20 09:00', '부가세', 900000, 0, 1], ['2026-10-26 09:00', '부가세', 400000, 0, 2], ['2026-10-25 09:00', '국세', 100000, 0, 3], ['2026-11-30 09:00', '국세', 500000, 0, 4], ['2026-11-01 10:00', '박가상', 0, 11000000, 5]]))});
  const v = D.vatOf(list, H2);
  assert.equal(v.prepaid, 400000); assert.equal(v.due, 600000);
  assert.equal(D.asksOf(list, H2, {}).find(q => q.type === 'tax').save, 100000);
  assert.equal(D.months(list).every(m => m.spend === 0), true);
});
test('카드 매출 공제는 낼 세금을 넘지 않고 한 해 한도가 있다. 2028년부터는 1%와 500만 원이다', () => {
  const at = (date, g) => [{id: 'x' + date, date, io: 'in', g, vat: Math.round(g / 11), slip: true, raws: [{kind: 'card'}]}];
  assert.equal(D.vatOf(at('2026-12-01', 1.1e9), H2).credit, 10000000);
  assert.equal(D.vatOf(at('2026-12-01', 1.1e9), H2, {used: 9000000}).credit, 1000000);
  assert.equal(D.vatOf(at('2027-03-01', 1.1e9), D.periodOf('2027-03-01', 'normal')).credit, 10000000, '1.3%와 1,000만 원은 2027년 말까지 이어진다'); assert.equal(D.vatOf(at('2028-03-01', 1.1e9), D.periodOf('2028-03-01', 'normal')).credit, 5000000);
  // 한도에 닿지 않는 같은 매출로 해마다의 비율을 가른다
  assert.equal(D.vatOf(at('2027-12-31', 1.1e7), D.periodOf('2027-12-31', 'normal')).credit, 143000);
  assert.equal(D.vatOf(at('2028-01-01', 1.1e7), D.periodOf('2028-01-01', 'normal')).credit, 110000);
  assert.equal(D.vatOf(at('2026-12-01', 1.1e7), H2, {corp: true}).credit, 0);
  const tiny = [...at('2026-12-01', 1100000), {id: 'y', date: '2026-12-02', io: 'out', g: 1089000, vat: 99000, ded: true, raws: [{kind: 'ii'}]}];
  const v = D.vatOf(tiny, H2);
  assert.equal(v.credit, 1000); assert.equal(v.due, 0);
  const back = D.vatOf([...at('2026-12-01', 1100000), {id: 'z', date: '2026-12-02', io: 'out', g: 2200000, vat: 200000, ded: true, raws: []}], H2);
  assert.equal(back.due, 0); assert.equal(back.credit, 0); assert.equal(back.over, 100000);
});
test('간이과세자는 업종 비율로 세고, 한 해 4,800만 원에 못 미치면 내지 않는다', () => {
  const Y = D.periodOf('2026-05-01', 'simple'), sale = g => ({id: 's' + g, date: '2026-05-01', io: 'in', g, vat: Math.round(g / 11), slip: true, raws: [{kind: 'card'}]}), buy = {id: 'b', date: '2026-05-02', io: 'out', g: 11000000, vat: 1000000, ded: true, raws: [{kind: 'ii'}]};
  assert.deepEqual([Y.key, Y.from, Y.to, Y.deadline], ['2026Y', '2026-01-01', '2026-12-31', '2027-01-25']);
  const v = D.vatOf([sale(60000000), buy], Y, {kind: 'simple', rate: 30});
  assert.deepEqual([v.out, v.inn, v.credit, v.due, v.exempt], [1800000, 55000, 780000, 965000, false]);
  // 산 것의 공제는 낼 세금을 넘어 돌려받지 못하고, 면세와 불공제, 증빙 없이 보낸 돈은 공제하지 않는다
  const over = D.vatOf([sale(60000000), {...buy, g: 900000000, vat: 81818182}], Y, {kind: 'simple', rate: 30}); assert.deepEqual([over.due, over.over], [0, 0]);
  const none = D.vatOf(D.build({kinds: 'simple', raws: raws(F.invoices('ii', [['2026-07-05', 'a-1', '222-33-44444', '만든농장', 500000, 0]]), F.bizCards([['2026-08-01', '만든마트', '222-22-22222', 100000, 10000, '선택불공제']]), F.bank([['2026-08-03 09:00', '이든장비', 264000, 0, 1]]))}), Y, {kind: 'simple', rate: 30}); assert.equal(none.inn, 0);
  const low = D.vatOf([sale(47999999)], Y, {kind: 'simple', rate: 30});
  assert.equal(low.exempt, true); assert.equal(low.due, 0);
  const edge = D.vatOf([sale(48000000)], Y, {kind: 'simple', rate: 30});
  assert.equal(edge.exempt, false); assert.equal(edge.due, 48000000 * .03 - 48000000 * .013);
});
test('홈택스에 옮겨 적을 칸의 세액을 더하고 빼면 낼 부가세가 된다', () => {
  const list = D.build({raws: raws(F.invoices('io', [['2026-07-16', 'b-1', '777-88-99999', '만든회사', 960000, 96000]]), F.cashes([['2026-07-09 14:20', 250000, 'A1']]), F.cardMonths([['2026-07', 21, 3500000]]),
    F.invoices('ii', [['2026-07-05', 'a-1', '222-33-44444', '만든빌딩', 500000, 50000]]), F.bizCards([['2026-07-03', '네이버광고', '111-11-11111', 100000, 10000]]), F.bank([['2026-10-26 09:00', '부가세', 100000, 0, 2], ['2026-07-30 09:00', '박가상', 0, 55000, 2]]))});
  const v = D.vatOf(list, H2), form = D.formRows(list, H2, v), r = form.map(x => x[2]);
  // 매출 카드 공제는 (3,500,000 + 250,000)의 1.3%다
  assert.deepEqual(form, [['과세, 세금계산서 발급분', 960000, 96000], ['과세, 신용카드와 현금영수증 발행분', 3409091, 340909], ['과세, 기타', 50000, 5000],
    ['세금계산서 수취분, 일반매입', 500000, 50000], ['그 밖의 공제매입세액', 100000, 10000], ['신용카드매출전표 등 발행공제', 3750000, 48750], ['예정고지세액', null, 100000]]);
  assert.equal(r[0] + r[1] + r[2], v.out); assert.equal(r[3] + r[4], v.inn);
  assert.equal(Math.floor((r[0] + r[1] + r[2] - r[3] - r[4] - r[5] - r[6]) / 10) * 10, v.due);
});
test('프리랜서에게서 떼는 세금은 보낸 날로 정하고, 기한은 쉬는 날을 건너뛴다', () => {
  assert.deepEqual(D.wage(300000, '2026-12-31'), {a: 9000, b: 900, all: 9900, send: 290100});
  assert.deepEqual(D.wage(333333, '2026-12-19'), {a: 9990, b: 990, all: 10980, send: 322353});
  assert.deepEqual(D.wage(30000, '2026-12-19'), {a: 900, b: 90, all: 990, send: 29010}, '작은 보수도 뗀다. 소득세 1,000원 미만을 떼지 않는 예외는 이런 보수에 없다');
  assert.deepEqual(D.wage(1000000, '2027-01-01'), {a: 20000, b: 2000, all: 22000, send: 978000}, '2027년에 보내는 돈은 2.2%다');
  assert.deepEqual(['2026-12-31', '2027-01-01'].map(date => D.build({raws: [], pays: [{id: 'p', name: '정가상', work: '', pay: 300000, date, send: 1}]})[0].why), ['3.3%', '2.2%']);
  assert.deepEqual(D.wageDue('2026-12-19'), {tax: '2027-01-11', paper: '2027-02-01'});
  assert.equal(D.periodOf('2026-07-01', 'normal').deadline, '2027-01-25');
  assert.equal(D.periodOf('2027-07-02', 'normal').deadline, '2028-01-25');
  assert.equal(D.nextOpen('2026-09-25'), '2026-09-28');
  assert.equal(D.periods('2027-01-18', 'normal').filing.key, '2026H2');
  assert.equal(D.periods('2027-01-26', 'normal').filing, null);
  assert.equal(D.periods('2026-07-27', 'normal').filing.key, '2026H1', '7월 25일은 토요일이라 27일까지다');
});
test('기한이 지난 부가세는 두 달 동안 늦은 신고로 남고, 가산세는 낼 세금의 20%에서 덜어 주는 몫을 뺀 것에 하루치씩 더한 것이다', () => {
  const late = (day, k = 'normal', billed) => D.periods(day, k, billed).late?.key ?? '';
  assert.deepEqual(['2027-01-25', '2027-01-26', '2027-03-26', '2027-03-27', '2026-12-19'].map(d => late(d)), ['', '2026H2', '2026H2', '', '']);
  assert.deepEqual([late('2027-01-26', 'simple'), late('2026-08-10', 'simple'), late('2026-08-10', 'simple', true)], ['2026Y', '', '2026H1'], '간이과세자의 7월 신고는 상반기에 세금계산서를 발급하셨을 때만 있다');
  assert.equal(late('2027-02-11', 'free'), '', '사업장 현황신고는 한 해 세금 갈래가 맡는다'); assert.deepEqual([D.periods('2026-08-10', [{from: '', kind: 'simple'}, {from: '2026-07-01', kind: 'normal'}])].map(p => [p.now.key, p.late.key, p.late.kind]), [['2026H2', '2026H1', 'simple']]);
  assert.deepEqual([[1, 1], [7, 1], [8, 1], [31, 2], [0, 1]].map(([days, months]) => D.lateFine(days ? 1000000 : 0, {days, months})), [50220, 51540, 101760, 146820, 0]);
});
test('신고할 기간에 빠진 자료: 기간이 다 가기 전에 받은 것, 달 가운데까지인 것, 통째로 없는 달을 종류마다 보고, 같은 파일을 다시 받아 넣으시면 다 온 것이다', () => {
  const {reachOf, cutIn, gapsIn, SELLS} = require('../src/solio-tax-reach.cjs'), p = D.periodOf('2026-08-01', 'normal'), all = ['07', '08', '09', '10', '11', '12'].map(m => '2026-' + m), without = (...m) => all.filter(x => !m.includes(x));
  const at = d => new Date(d + 'T10:00:00').getTime(), f = (kind, from, to, got, more) => ({kind, kinds: [kind], from, to, at: at(got), ...more}), old = ['card', 'bank'].map(k => f(k, '2026-07-02', '2026-12-18', '2026-12-19')), fresh = ['card', 'bank'].map(k => f(k, '2026-07-02', '2026-12-31', '2027-01-16'));
  const gaps = (today, files, {months = all, born = '', mine = []} = {}) => gapsIn({today, shop: {born}, data: {files}, book: {within: () => mine.map(date => ({date}))}}, p, new Set(months)), none = {late: null, torn: [], thin: [], bills: [], until: '', empty: [], before: [], wait: '', sure: true};
  assert.equal(gaps('2026-12-31', old), null, '아직 지나지 않은 기간'); assert.equal(gaps('2027-01-20', fresh), null); assert.equal(gaps('2027-01-20', old.map(x => ({...x, saved: at('2027-01-18')}))), null, '내용이 같은 파일을 새로 받아 넣으셨으면 그 뒤로 거래가 없었던 것이다');
  // 카드 자료는 다음 달 15일쯤에야 올라오니, 그 전에는 올라올 날을 함께 준다
  assert.deepEqual(gaps('2027-01-06', old), {...none, late: {kinds: ['card', 'bank'], day: '2026-12-19', all: true}, wait: '2027-01-15'}); assert.equal(gaps('2027-01-15', old).wait, '');
  assert.deepEqual([[old[0], fresh[1]], [fresh[0], old[1]]].map(l => { const g = gaps('2027-01-06', l); return [g.late, g.wait]; }), [[{kinds: ['card'], day: '2026-12-19', all: false}, '2027-01-15'], [{kinds: ['bank'], day: '2026-12-19', all: false}, '']]);
  // 1월 초에 받은 카드 자료에는 12월이 아직 없다
  const nov = [f('card', '2026-07-01', '2026-11-30', '2027-01-05'), fresh[1]]; assert.deepEqual(['2027-01-06', '2027-01-20'].map(d => gaps(d, nov)), ['2027-01-15', ''].map(wait => ({...none, thin: [{months: ['2026-12'], kinds: ['card']}], wait})));
  // 쓰신 카드는 매출이 아니라 말만 하고, 어쩌다 한 번씩 쓰는 카드에는 없는 달을 말하지 않는다
  const spent = (...on) => f('biz', `${on[0]}-02`, `${on.at(-1)}-20`, '2027-01-16', {months: on.map(month => ({kind: 'biz', month, g: 1}))}); assert.deepEqual([spent('2026-09', '2026-10', '2026-11'), spent('2026-08', '2026-11')].map(x => gaps('2027-01-20', [x, ...fresh])), [{...none, thin: [{months: ['2026-12'], kinds: ['biz']}], sure: false}, null]);
  // 달 가운데까지만 받은 달과, 통장이 통째로 없는 달. 어쩌다 쓰는 현금영수증은 없는 달이 있어도 말하지 않는다
  assert.deepEqual(gaps('2027-01-20', [f('card', '2026-07-01', '2026-09-11', '2026-09-12'), f('card', '2026-10-01', '2026-12-31', '2027-01-16'), fresh[1]]), {...none, torn: [{months: ['2026-09'], kinds: ['card']}]});
  const two = k => [f(k, '2026-07-01', '2026-08-30', '2026-09-01'), f(k, '2026-10-01', '2026-12-31', '2027-01-16')]; assert.deepEqual(gaps('2027-01-20', [...two('bank'), fresh[0]]), {...none, thin: [{months: ['2026-09'], kinds: ['bank']}]}); assert.equal(gaps('2027-01-20', [...two('cash'), ...fresh]), null);
  // 세금계산서는 다음 달 10일까지(2027년 1월은 10일이 일요일이라 11일까지) 월말 날짜로 더 끊는다. 다달이 일찍 받으신 달도 저마다 본다
  const slip = (from, to, got) => f('ii', from, to, got), early = slip('2026-07-05', '2026-12-28', '2027-01-03'), dec = [{months: ['2026-12'], kinds: ['ii']}], bill = (today, ...l) => gaps(today, [...l, ...fresh]);
  assert.deepEqual([bill('2027-01-06', early), bill('2027-01-20', early), bill('2027-01-20', {...early, saved: at('2027-01-12')})], [{...none, bills: dec, until: '2027-01-11', sure: false}, {...none, bills: dec, sure: false}, null]);
  assert.deepEqual(bill('2027-01-20', slip('2026-08-03', '2026-08-31', '2026-09-02'), slip('2026-09-01', '2026-09-30', '2026-10-13'), slip('2026-10-01', '2026-12-31', '2027-01-16')), {...none, bills: [{months: ['2026-08'], kinds: ['ii']}], sure: false}); assert.deepEqual(bill('2027-01-20', slip('2026-07-05', '2026-12-18', '2026-12-19')).bills, []);
  // 달의 마지막 날에 받은 것은 남은 것이 몇 시간뿐이라 그달을 다 온 것으로 본다. 신고할 기간의 마지막 날만은 그날 저녁까지 챙긴다
  const eve = f('bank', '2026-07-01', '2026-09-30', '2026-09-30'), rest = f('bank', '2026-10-01', '2026-12-31', '2027-01-02'); assert.deepEqual([gaps('2027-01-20', [eve, rest]), cutIn([eve], '2026-09'), gaps('2027-01-20', [{...fresh[1], at: at('2026-12-31')}, fresh[0]]).late], [null, null, {kinds: ['bank'], day: '2026-12-31', all: false}]);
  // 어느 파일에도 거래가 없는 달은 쉬셨거나 문을 열기 전일 수 있어, 마지막 달이 아니면 빠졌다고 못 박지 않는다
  assert.deepEqual(gaps('2027-01-20', fresh, {months: without('2026-09')}), {...none, empty: ['2026-09'], sure: false}); assert.deepEqual(gaps('2027-01-20', [f('io', '2026-07-01', '2026-11-30', '2027-01-04')], {months: without('2026-12')}), {...none, empty: ['2026-12']});
  assert.deepEqual(['', '2025', '2026-09'].map(born => gaps('2027-01-20', fresh, {months: all.slice(2), born})), [{...none, before: ['2026-07', '2026-08'], sure: false}, {...none, before: ['2026-07', '2026-08'], sure: false}, null]);
  assert.deepEqual(gaps('2027-01-20', [], {months: [], mine: ['2026-07-03', '2026-09-09']}), {...none, empty: ['2026-08', '2026-10', '2026-11', '2026-12'], sure: false}, '손으로만 적으시는 가게');
  // 두 자료가 한 파일에 들었으면 그 자료의 달만 본다. 받은 때를 모르는 옛 파일은 넣으신 때로 본다
  const both = {...f('card', '2026-07-02', '2026-12-30', '2027-01-16'), kinds: ['card', 'cash'], months: [{kind: 'card', month: '2026-07', g: 1}, {kind: 'card', month: '2026-12', g: 1}, {kind: 'cash', month: '2026-08', g: 1}]}; assert.deepEqual([...reachOf([both])].map(([k, m]) => [k, [...m.keys()].length]), [['card', 6], ['cash', 1]]);
  assert.deepEqual([cutIn(old, '2026-12'), cutIn(old, '2026-11'), cutIn([f('biz', '2026-12-01', '2026-12-18', '2026-12-19'), ...fresh], '2026-12'), cutIn([f('biz', '2026-12-01', '2026-12-18', '2026-12-19'), ...fresh], '2026-12', SELLS)], [{kinds: ['card', 'bank'], day: '2026-12-19', all: true}, null, {kinds: ['biz'], day: '2026-12-19', all: false}, null]);
});
test('3.3% 지급은 장부에 한 건이 되고, 세금을 뗀 이체와 맞춰진다', () => {
  const list = D.build({raws: raws(F.bank([['2026-12-19 15:00', '정가상', 290100, 0, 1]])), pays: [{id: 'p', name: '정가상', work: '촬영비', pay: 300000, date: '2026-12-19', send: 290100}]});
  assert.equal(list.length, 1); assert.equal(list[0].g, 300000); assert.equal(list[0].cat, '외주'); assert.equal(kinds(list[0]), 'bank');
});
test('메일로 온 결제는 카드 자료와 맞추고, 그 달 카드 자료가 없을 때만 혼자 선다', () => {
  const mails = [{id: 'mail:1', kind: 'mail', date: '2026-11-21', g: 55000, name: 'KT'}, {id: 'mail:2', kind: 'mail', date: '2026-12-21', g: 55000, name: 'KT'}, {id: 'mail:3', kind: 'mail', date: '2026-11-02', g: 9900, name: '다른 결제'}];
  const list = D.build({raws: raws(F.bizCards([['2026-11-20', 'KT 통신요금', '111-11-11111', 50000, 5000]])), mails});
  assert.equal(list.length, 2); assert.equal(kinds(one(list, e => e.name === 'KT 통신요금')), 'biz+mail');
  assert.equal(one(list, e => e.name === 'KT').ded, false);
});
test('사업자번호로 법인과 면세 사업자를 안다', () => {
  assert.equal(D.corpNo('1238612345'), true); assert.equal(D.corpNo('1234567890'), false); assert.equal(D.freeNo('1239012345'), true); assert.equal(D.freeNo(''), false);
});
test('취소한 매출은 매출과 세액, 카드 매출 공제에서 함께 빠진다', () => {
  const list = D.build({raws: raws(F.cardSales([['2026-07-02', '11:00', '만든카드', '1', 220000], ['2026-07-03', '11:00', '만든카드', '2', -220000], ['2026-07-04', '11:00', '만든카드', '3', 110000], ['2026-07-05', '11:00', '만든카드', '4', -33000]]),
    F.cashes([['2026-07-09 14:20', 55000, 'A1'], ['2026-07-10 14:20', 55000, 'A2', '취소거래']]))});
  const v = D.vatOf(list, H2);
  assert.deepEqual([v.out, v.outG, v.slipG, v.credit, v.due], [7000, 77000, 77000, 1001, 5990]);
});
test('세금계산서와 같은 금액의 카드 매출은 혼자 합치지 않고 여쭙고, 정하기 전까지는 따로 센다', () => {
  const rows = raws(F.invoices('io', [['2026-07-16', 'b-1', '777-88-99999', '만든회사', 100000, 10000]]), F.cardSales([['2026-07-17', '11:00', '만든카드', '1', 110000], ['2026-09-17', '11:00', '만든카드', '2', 110000]]));
  const list = D.build({raws: rows}), asks = D.asksOf(list, H2, {});
  assert.equal(D.vatOf(list, H2).out, 30000);
  assert.deepEqual(asks.map(q => [q.type, q.n, q.save]), [['dup', 1, 8570]]); // 10,000원에서 그 카드 매출로 받던 공제 1,430원을 뺀 만큼
  const said = ans => D.build({raws: rows, choices: new Map(asks[0].ids.map(id => [id, {ans}]))}), same = said('same');
  assert.equal(D.vatOf(same, H2).out, 20000); assert.equal(same.find(e => e.ask === 'dup').io, 'move'); assert.equal(D.live(same).length, 2);
  assert.equal(D.vatOf(said('other'), H2).out, 30000);
  // 그때의 증빙을 보고 하신 답이라 다음 달의 다른 카드 매출에는 쓰지 않는다
  assert.equal(D.vatOf(D.build({raws: rows, rules: new Map([[asks[0].key, {ans: 'same'}]])}), H2).out, 30000);
});
test('이름이 다른 입금은 금액이 같아도 세금계산서에 붙이지 않고 여쭙는다. 이름이 닿으면 붙인다', () => {
  const bill = F.invoices('io', [['2026-07-16', 'b-1', '777-88-99999', '만든회사', 100000, 10000]]);
  const other = D.build({raws: raws(bill, F.bank([['2026-10-14 09:00', '박손님', 0, 110000, 1]]))}), q = D.asksOf(other, H2, {});
  assert.equal(D.vatOf(other, H2).out, 20000); assert.deepEqual(q.map(x => [x.type, x.title, x.open]), [['dup', '박손님 입금 1건', true]]);
  // 장부에서 개인 돈이라고 하시면 그대로 뺀다
  assert.equal(D.vatOf(D.build({raws: raws(bill, F.bank([['2026-10-14 09:00', '박손님', 0, 110000, 1]])), choices: new Map([[q[0].ids[0], {own: true}]])}), H2).out, 10000);
  const same = D.build({raws: raws(bill, F.bank([['2026-07-20 09:00', '(주)만든회사', 0, 110000, 1]]))});
  assert.equal(same.length, 1); assert.equal(kinds(same[0]), 'io+bank');
});
test('홈택스의 달 합계와 건별이 함께 오면 묻지 않고 더 큰 쪽만 센다', () => {
  const days = F.cardSales([['2026-11-02', '11:00', '만든카드', '1', 60000], ['2026-11-06', '11:00', '만든카드', '2', 50000]]);
  const even = D.build({raws: raws(F.cardMonths([['2026-11', 2, 110000]]), days)});
  assert.equal(D.vatOf(even, H2).outG, 110000); assert.equal(even.filter(e => e.io === 'move').length, 1); assert.equal(even.find(e => e.io === 'move').why, '건별로 이미 적은 매출');
  const part = D.build({raws: raws(F.cardMonths([['2026-11', 3, 200000]]), days)});
  assert.equal(D.vatOf(part, H2).outG, 200000); assert.equal(part.filter(e => e.why === '더 큰 합계에 든 매출').length, 2);
  const t = D.tally(part, 3); assert.equal(t.total - t.merged + t.calc, t.entries); assert.equal([...even, ...part].some(e => e.ask), false);
});
test('묶어 들어온 카드 입금은 나눠도 통장 금액과 1원까지 같다', () => {
  const list = D.build({raws: raws(F.cardSales([['2026-07-02', '11:00', '만든카드', '1', 10000], ['2026-07-02', '12:00', '만든카드', '2', 10000]]), F.bank([['2026-07-04 01:00', '만든카드', 0, 19601, 1]]))});
  assert.equal(list.filter(e => e.io === 'in').reduce((n, e) => n + e.got, 0), 19601); assert.equal(one(list, e => e.calc === 'fee').g, 399);
});
test('카드 입금은 그 앞의 카드 매출이 덮을 때만 이미 적은 매출이고, 아니면 매출로 센다', () => {
  const list = D.build({raws: raws(F.cardSales([['2026-12-18', '11:00', '만든카드', '1', 50000]]), F.bank([['2026-12-10 01:00', '신한카드', 0, 80000, 1]]))});
  const wait = one(list, e => e.wait);
  assert.equal(wait.g, 80000); assert.equal(D.vatOf(list, H2).outG, 130000);
  const cover = D.build({raws: raws(F.cardSales([['2026-12-05', '11:00', '만든카드', '1', 50000], ['2026-12-07', '11:00', '만든카드', '2', 45000]]), F.bank([['2026-12-10 01:00', '신한카드', 0, 80000, 1], ['2026-12-11 01:00', '신한카드', 0, 80000, 2]]))});
  assert.equal(cover.filter(e => e.io === 'move').length, 1, '한 매출로 두 입금을 덮지 않는다'); assert.equal(D.vatOf(cover, H2).outG, 175000);
  // 열흘 앞의 매출까지만 덮는다. 열하루 앞의 매출은 다른 돈이다
  for (const [day, total] of [['2026-12-10', 80000], ['2026-12-09', 158000]]) assert.equal(D.vatOf(D.build({raws: raws(F.cardSales([[day, '11:00', '만든카드', '1', 80000]]), F.bank([['2026-12-20 01:00', '신한카드', 0, 78000, 1]]))}), H2).outG, total);
  // 그 달 합계를 훌쩍 넘는 입금도 매출로 센다
  const over = D.build({raws: raws(F.cardMonths([['2026-11', 2, 100000]]), F.bank([['2026-11-10 01:00', '신한카드', 0, 98000, 1], ['2026-11-20 01:00', '신한카드', 0, 98000, 2]]))});
  assert.equal(D.vatOf(over, H2).outG, 198000);
});
test('같은 날 같은 금액이 오가도 내 돈이라는 근거가 없으면 매출에서 빼지 않는다', () => {
  const a = F.bank([['2026-07-15 09:00', '한빛상사', 110000, 0, 1], ['2026-07-16 09:00', '신한은행', 300000, 0, 2]]), b = F.bank([['2026-07-15 11:00', '박손님', 0, 110000, 1], ['2026-07-16 09:01', '김가상', 0, 300000, 2]], {no: '999-888-777666'});
  const list = D.build({raws: raws(a, b), me: {boss: '김가상'}});
  assert.equal(D.vatOf(list, H2).out, 10000); assert.equal(list.filter(e => e.why === '내 계좌끼리').length, 1);
});
test('홈택스가 불공제로 적은 식사와 차량은 여쭙지 않고 빼지 않는다', () => {
  const list = D.build({raws: raws(F.bizCards([['2026-07-18', '만든카페', '222-22-22222', 10000, 1000, '불공제'], ['2026-07-19', '만든주유소', '222-22-22223', 10000, 1000, '불공제'], ['2026-07-20', '다른카페', '222-22-22224', 10000, 1000, '선택불공제']])), rules: new Map([['food', {ans: 'staff'}], ['car', {ans: 'van'}]])});
  assert.deepEqual(list.map(e => [e.name, e.ded, e.why || '']), [['만든카페', false, '홈택스 불공제'], ['만든주유소', false, '홈택스 불공제'], ['다른카페', true, '']]);
});
test('입금을 지원금으로 옮기면 부가세가 붙지 않고, 매출로 되돌리면 다시 붙는다', () => {
  const rows = raws(F.bank([['2026-07-15 09:00', '박손님', 0, 110000, 1], ['2026-07-16 09:00', '소상공인 지원금', 0, 220000, 2]])), [a, b] = D.build({raws: rows});
  assert.equal(D.vatOf([a, b], H2).out, 10000);
  const to = cat => D.vatOf(D.build({raws: rows, choices: new Map([[a.id, {cat}]])}), H2);
  assert.deepEqual([to('지원금').out, to('지원금').outG, to('매출').out], [0, 0, 10000]);
  assert.equal(D.build({raws: rows, choices: new Map([[a.id, {cat: '지원금'}]])})[0].open, false);
  assert.equal(D.vatOf(D.build({raws: rows, choices: new Map([[b.id, {cat: '매출'}]])}), H2).out, 30000);
});
test('취소돼 들어오지 않을 돈은 다른 입금을 덮지 않고, 부분 취소는 남은 금액으로 맞춘다', () => {
  const gone = D.build({raws: raws(F.cardSales([['2026-12-05', '11:00', '만든카드', '1', 90000], ['2026-12-05', '12:00', '만든카드', '1', -90000]]), F.bank([['2026-12-10 01:00', '신한카드', 0, 80000, 1]]))});
  assert.equal(one(gone, e => e.wait).g, 80000); assert.equal(D.vatOf(gone, H2).outG, 80000);
  const part = D.build({raws: raws(F.cardSales([['2026-12-05', '11:00', '만든카드', '1', 90000], ['2026-12-05', '12:00', '만든카드', '1', -40000]]), F.bank([['2026-12-07 01:00', '만든카드', 0, 49000, 1]]))});
  assert.equal(D.vatOf(part, H2).outG, 50000); assert.equal(one(part, e => e.calc === 'fee').g, 1000);
  // 돈이 들어온 뒤에 취소한 것은 그 입금과 그대로 맞는다
  const late = D.build({raws: raws(F.cardSales([['2026-12-05', '11:00', '만든카드', '1', 90000], ['2026-12-12', '12:00', '만든카드', '1', -90000]]), F.bank([['2026-12-07 01:00', '만든카드', 0, 88000, 1]]))});
  assert.equal(D.vatOf(late, H2).outG, 0); assert.equal(late.filter(e => e.wait).length, 0);
  // 카드를 취소하고 세금계산서로 바꾼 매출은 여쭙지 않고 계산서 하나로 센다
  const swap = D.build({raws: raws(F.invoices('io', [['2026-12-05', 'b-1', '777-88-99999', '만든회사', 100000, 10000]]), F.cardSales([['2026-12-05', '11:00', '만든카드', '1', 110000], ['2026-12-05', '12:00', '만든카드', '1', -110000]]))});
  assert.equal(D.vatOf(swap, H2).outG, 110000); assert.equal(D.asksOf(swap, H2, {}).length, 0);
});
test('현금영수증은 받은 날의 입금에만 붙이고, 며칠 떨어진 같은 금액은 여쭙는다', () => {
  const cash = F.cashes([['2026-07-09 14:20', 55000, 'A1']]), on = d => D.build({raws: raws(cash, F.bank([[d + ' 09:00', '박손님', 0, 55000, 1]]))});
  const one = on('2026-07-10'), id = one.find(e => e.ask === 'dup').id, say = v => D.vatOf(D.build({raws: raws(cash, F.bank([['2026-07-10 09:00', '박손님', 0, 55000, 1]])), choices: new Map([[id, {ans: v}]])}), H2).outG;
  assert.equal(D.vatOf(one, H2).outG, 110000, '정하시기 전에는 세금이 더 나오는 쪽으로 센다'); assert.deepEqual([say('same'), say('other')], [55000, 110000]);
  // 보낸 분이 달라도 하루 안에 하나씩뿐인 것은 한 번에 여쭙는다
  const many = D.build({raws: raws(F.cashes([['2026-07-09 14:20', 55000, 'A1'], ['2026-07-15 10:00', 66000, 'A2']]), F.bank([['2026-07-10 09:00', '박손님', 0, 55000, 1], ['2026-07-15 11:00', '최손님', 0, 66000, 2]]))}); assert.deepEqual(D.asksOf(many, H2, {}).map(q => [q.title, q.n]), [['현금영수증과 금액이 같은 입금 2건', 2]]);
  // 같은 금액이 여럿이면 어느 것이 그 영수증의 돈인지 모른다
  const two = D.build({raws: raws(cash, F.bank([['2026-07-09 09:00', '박손님', 0, 55000, 1], ['2026-07-09 10:00', '최손님', 0, 55000, 2]]))}); assert.equal(D.vatOf(two, H2).outG, 165000); assert.ok(two.every(e => !e.group?.startsWith('c:'))); assert.ok(D.asksOf(two, H2, {}).some(q => q.type === 'dup' && q.open));
  assert.deepEqual(D.asksOf(on('2026-07-13'), H2, {}).map(q => q.type), ['dup']); assert.equal(D.vatOf(on('2026-07-13'), H2).outG, 110000);
  assert.deepEqual(D.asksOf(on('2026-07-20'), H2, {}).map(q => q.type), ['in']);
});
test('개인 돈이라고 정하신 입금은 같은 금액의 계산서가 와도 그대로고, 매출이라고만 하신 것은 다시 여쭙는다', () => {
  const pay = F.bank([['2026-07-20 09:00', '박손님', 0, 110000, 1]]), [id] = D.build({raws: raws(pay)}).map(e => e.id), rows = raws(F.invoices('io', [['2026-07-16', 'b-1', '777-88-99999', '만든회사', 100000, 10000]]), pay);
  const of = more => D.vatOf(D.build({raws: rows, ...more}), H2).out, open = more => D.asksOf(D.build({raws: rows, ...more}), H2, {}).filter(q => q.open).length;
  assert.equal(of({choices: new Map([[id, {ans: 'own'}]])}), 10000); assert.equal(of({rules: new Map([['i:박손님', {ans: 'own'}]])}), 10000);
  assert.equal(of({choices: new Map([[id, {ans: 'biz'}]])}), 20000); assert.equal(open({choices: new Map([[id, {ans: 'biz'}]])}), 1);
  assert.equal(open({choices: new Map([[id, {ans: 'other'}]])}), 0);
});
test('계산서 하나에 같은 금액이 여럿이면 하나씩 여쭙고, 이미 입금이 맞은 계산서로는 여쭙지 않는다', () => {
  const bill = F.invoices('io', [['2026-07-16', 'b-1', '777-88-99999', '만든회사', 100000, 10000]]), card = F.cardSales([['2026-07-17', '11:00', '만든카드', '1', 110000]]);
  const both = raws(bill, card, F.bank([['2026-07-20 09:00', '박손님', 0, 110000, 1], ['2026-07-21 09:00', '최손님', 0, 110000, 2]])), idOf = (g, n) => D.build({raws: both}).find(e => e.name === g || e.raws[0].name === g).id, open = said => D.asksOf(D.build({raws: both, choices: new Map(said)}), H2, {}).filter(q => q.type === 'dup').map(q => [q.title, q.pick]);
  assert.deepEqual(open([]), [['만든회사 계산서와 금액이 같은 카드 매출 1건', '']], '날짜가 가장 가까운 카드 매출을 먼저 여쭙는다');
  const card0 = [both.find(r => r.kind === 'card').id, {ans: 'other'}], no = [idOf('박손님'), {ans: 'other'}];
  assert.deepEqual(open([card0]).map(x => x[0]).sort(), ['만든회사 계산서와 금액이 같은 카드 매출 1건', '박손님 입금 1건']);
  assert.ok(open([card0, no]).some(([t]) => /최손님/.test(t)), '따로 판 것이면 다음 입금을 여쭙는다');
  const yes = D.build({raws: both, choices: new Map([[card0[0], {ans: 'same'}]])});
  assert.equal(yes.filter(e => e.ask === 'dup').length, 1); assert.equal(D.vatOf(yes, H2).outG, 330000);
  assert.equal(D.build({raws: raws(bill, card, F.bank([['2026-07-20 09:00', '(주)만든회사', 0, 110000, 1]]))}).some(e => e.ask === 'dup'), false);
});
const memo = rows => [['거래내역조회'], ['계좌번호', '111-222-333444'], ['거래일시', '내용', '메모', '출금액', '입금액', '거래후잔액'], ...rows.map(r => r.map(String))];
test('물건값에 붙은 「부가세포함」은 세금이 아니고, 카드값은 카드사가 빼 간 것만이다', () => {
  const at = name => one(list, e => e.name === name), list = D.build({raws: raws(memo([['2026-08-11 10:00', '알파상사', '부가세포함', 0, 1100000, 1], ['2026-08-12 10:00', '알파 부가세', '', 0, 100000, 2], ['2026-10-13 10:00', '자재마트', '자재비 부가세포함', 220000, 0, 3], ['2026-10-20 10:00', '부가세 예정고지', '', 300000, 0, 4], ['2026-08-20 10:00', '국세환급금', '', 0, 50000, 5],
    ['2026-08-01 10:00', '카드단말기관리비', '', 11000, 0, 6], ['2026-08-03 10:00', '신한체크카드', '만든식당', 12000, 0, 7], ['2026-08-04 10:00', '현대카드', '', 500000, 0, 8]]))});
  assert.equal(at('알파상사').io, 'in'); assert.equal(at('알파상사').ask, 'in'); assert.equal(at('알파 부가세').ask, 'in'); assert.equal(at('자재마트').io, 'out');
  assert.equal(at('부가세 예정고지').prepaid, true); assert.equal(at('국세환급금').io, 'move'); assert.equal(D.vatOf(list, H2).prepaid, 300000);
  assert.equal(at('카드단말기관리비').io, 'out'); assert.equal(at('만든식당').ask, 'out'); assert.equal(at('현대카드').io, 'move');
});
test('홈택스의 달 합계에는 다른 곳에서 받은 카드 매출이 다 들어 있어 큰 쪽만 센다', () => {
  const t = (...rows) => [['신용카드 매출자료 조회'], ['승인년월', '카드구분', '건수', '매출액계'], ...rows.map(r => r.map(String))], g = (...files) => D.vatOf(D.build({raws: raws(...files)}), H2).outG, other = (n, v) => [['카드 매출 달별'], ['승인년월', '건수', '승인금액'], ['2026-08', String(n), String(v)]];
  assert.equal(g(F.cardMonths([['2026-08', 15, 7700000]]), t(['2026-08', '전체', 15, 7700000])), 7700000);
  assert.equal(g(F.cardMonths([['2026-08', 15, 7700000]]), t(['2026-08', '신용', 10, 5500000], ['2026-08', '체크', 5, 2200000])), 7700000);
  for (const [n, v, want] of [[3, 1000000, 7700000], [20, 9000000, 9000000]]) assert.deepEqual([g(F.cardMonths([['2026-08', 15, 7700000]]), other(n, v)), g(other(n, v), F.cardMonths([['2026-08', 15, 7700000]]))], [want, want]);
});
test('취소한 지출은 앞 기간에 정하신 답을 그대로 따르고, 계산서를 고친 줄도 원래 계산서를 따른다', () => {
  const rs = raws(F.bizCards([['2026-06-29', '쿠팡', '120-88-00767', 10000, 1000], ['2026-07-02', '쿠팡', '120-88-00767', -10000, -1000]])), id = rs.find(r => r.g > 0).id, undo = v => one(D.build({raws: rs, choices: new Map([[id, {ans: {v, ask: 'shop'}}]])}), e => e.g < 0);
  assert.equal(undo('own').own, true); assert.equal(undo('own').ask, undefined); assert.equal(undo('biz').ded, true); assert.equal(undo('biz').own, false);
  const car = D.build({raws: raws(F.invoices('ii', [['2026-07-05', 'a-1', '222-33-44444', '만든주유소', 50000, 5000, '주유'], ['2026-07-06', 'a-2', '222-33-44444', '만든주유소', -50000, -5000, '주유']]))});
  assert.deepEqual(car.map(e => e.ded), [false, false]); assert.equal(D.vatOf(car, H2).inn, 0);
});
test('개인 돈이라고 정하신 입금은 나중에 온 매출 자료에 붙지 않는다', () => {
  const b = raws(F.bank([['2026-08-03 10:00', '박가상', 0, 330000, 1], ['2026-08-05 10:00', '신한카드', 0, 99000, 2]])), sale = raws(F.cashes([['2026-08-03 12:00:00', 330000, 'C1']]), F.cardSales([['2026-08-03', '11:00', '신한카드', '7', 100000]]));
  const list = D.build({raws: [...b, ...sale], choices: new Map(b.map(r => [r.id, {own: true}]))});
  assert.equal(D.vatOf(list, H2).outG, 430000); assert.equal(list.filter(e => e.own).length, 2);
  // 나간 돈은 금액만 같은 남의 계산서에 붙지 않는다. 붙으면 그 계산서의 세액을 빼지 못한다
  const o = raws(F.bank([['2026-08-03 10:00', '최가상', 330000, 0, 1]])), bill = raws(F.invoices('ii', [['2026-08-20', 'a-1', '222-33-44444', '만든공방', 300000, 30000, '재료']]));
  assert.equal(D.vatOf(D.build({raws: [...o, ...bill], choices: new Map([[o[0].id, {ans: {v: 'own', ask: 'out'}}]])}), H2).inn, 30000);
});
test('몇 달 뒤의 같은 금액 입금이 같은 날 끊은 카드와 계산서의 물음을 가로채지 않는다', () => {
  const list = D.build({raws: raws(F.invoices('io', [['2026-07-10', 's-1', '777-77-77777', '가상상사', 300000, 30000, '촬영']]), F.cardSales([['2026-07-10', '11:00', '신한카드', '11', 330000]]), F.bank([['2026-09-20 10:00', '박가상', 0, 330000, 1]]))});
  assert.equal(one(list, e => e.raws[0].kind === 'card').ask, 'dup'); assert.equal(one(list, e => e.name === '박가상').ask, 'in');
});
test('매출 계산서와 금액만 같은 남의 입금은 같은 날이어도 혼자 합치지 않는다', () => {
  const list = D.build({raws: raws(F.invoices('io', [['2026-07-05', 'a-1', '222-33-44444', '가나상사', 100000, 10000]]), F.bank([['2026-07-05 09:00', '김민수', 0, 110000, 1]]))});
  assert.equal(one(list, e => e.name === '김민수').ask, 'dup'); assert.equal(D.vatOf(list, H2).out, 20000);
});
test('취소는 승인번호가 같은 매출에서 빼고, 다 취소된 매출에는 입금을 붙이지 않는다', () => {
  const sale = (...rows) => F.cardSales(rows), bankIn = (d, g) => F.bank([[d, '신한카드', 0, g, 1]]);
  for (const [gone, left] of [['11', '2026-07-10'], ['12', '2026-07-09']]) {
    const a = D.build({raws: raws(sale(['2026-07-09', '11:00', '신한카드', '0011', 110000], ['2026-07-10', '11:00', '신한카드', '0012', 110000], ['2026-07-11', '12:00', '신한카드', gone, -110000]), bankIn('2026-07-13 01:00', 108900))});
    assert.equal(one(a, e => e.got).date, left, gone + '번을 물렸으면 남은 것에 입금이 붙는다'); assert.equal(D.vatOf(a, H2).out, 10000);
  }
  const b = D.build({raws: raws(sale(['2026-07-10', '11:00', '신한카드', '21', 110000], ['2026-07-11', '12:00', '신한카드', '21', -110000]), bankIn('2026-07-13 01:00', 108900))});
  assert.equal(one(b, e => e.wait).g, 108900, '취소된 매출이 아니라 자료에 없는 새 매출이다'); assert.equal(b.some(e => e.calc), false);
});
test('달마다 합친 카드 매출은 카드사마다 따로 맞추고, 남은 몫을 넘는 입금은 새 매출로 센다', () => {
  const months = rows => [['카드 매출 월별'], ['승인년월', '카드사', '건수', '매출액계'], ...rows.map(([m, c, g]) => [m, c, '2', String(g)])];
  const ins = rows => F.bank(rows.map(([d, n, g], i) => [d + ' 01:00', n, 0, g, i]));
  const two = D.build({raws: raws(months([['2026-07', '신한카드', 110000], ['2026-07', '삼성카드', 110000]]), ins([['2026-07-15', '신한카드', 108900], ['2026-07-16', '삼성카드', 107800]]))});
  assert.equal(D.vatOf(two, H2).outG, 220000); assert.deepEqual(two.filter(e => e.in).map(e => [e.raws[0].card, e.in, e.raws[1].name]).sort(), [['삼성카드', 107800, '삼성카드'], ['신한카드', 108900, '신한카드']]);
  const over = D.build({raws: raws(months([['2026-07', '', 100000]]), ins([['2026-07-15', '신한카드', 99000], ['2026-07-20', '신한카드', 15000]]))});
  assert.equal(one(over, e => e.wait).g, 15000);
  // 다른 카드사의 입금은 남의 카드사 몫으로 덮지 않고, 제 몫을 넘긴 입금은 다른 카드사에 남은 몫이 있어도 새 매출이다
  const other = D.build({raws: raws(months([['2026-07', '신한카드', 110000]]), ins([['2026-07-15', '삼성카드', 108900]]))}); assert.equal(one(other, e => e.wait).g, 108900); assert.equal(D.vatOf(other, H2).outG, 218900);
  const more = D.build({raws: raws(months([['2026-07', '신한카드', 110000], ['2026-07', '삼성카드', 110000]]), ins([['2026-07-15', '신한카드', 108900], ['2026-07-16', '신한카드', 107800]]))}); assert.equal(one(more, e => e.wait).g, 107800); assert.equal(D.vatOf(more, H2).outG, 327800);
  // 달이 바뀔 때 들어온 돈은 앞달에 남은 몫부터 채운다
  const next = D.build({raws: raws(months([['2026-07', '', 100000], ['2026-08', '', 100000]]), ins([['2026-08-02', '신한카드', 99000], ['2026-08-20', '신한카드', 99000]]))});
  assert.equal(next.some(e => e.wait), false); assert.deepEqual(next.filter(e => e.month).map(e => e.in), [99000, 99000]);
});
test('카드번호는 카드사가 아니고, 한두 건은 금액과 건수가 같아도 여쭙는다', () => {
  const month = [['카드 매출 월별'], ['승인년월', '카드사', '건수', '매출액계'], ['2026-07', '신한카드', '1', '110000']];
  const day = [['카드 매출 승인내역'], ['거래일자', '카드번호', '승인번호', '승인금액'], ['2026-07-02', '1234****5678', '7', '110000']];
  assert.deepEqual([out(raws(month, day)), out(raws(month, day), 'same'), out(raws(month, day), 'other')], [220000, 110000, 220000]);
  const cash = (n, g) => [['현금영수증 매출내역 월별'], ['매출년월', '건수', '총금액'], ['2026-07', String(n), String(g)]], each = F.cashes([['2026-07-02 10:00', 55000, 'c1'], ['2026-07-09 10:00', 55000, 'c2'], ['2026-07-10 10:00', 40000, 'c3']]);
  const list = D.build({raws: raws(cash(3, 150000), each)}); assert.deepEqual([D.vatOf(list, H2).outG, out(raws(cash(3, 150000), each), 'same'), list.some(e => e.ask)], [300000, 150000, true], '금액과 건수가 다 같아도 우연일 수 있어 여쭙는다');
  // 달마다 합친 금액을 그날 들어온 돈에 붙이지 않는다
  assert.equal(one(D.build({raws: raws(cash(2, 110000), F.bank([['2026-07-31 09:00', '이손님', 0, 110000, 1]]))}), e => e.name === '이손님').ask, 'in');
  // 더 큰 합계에 든 현금영수증도 통장에 들어온 돈의 짝은 된다
  const big = raws(cash(4, 200000), each, F.bank([['2026-07-02 11:00', '이손님', 0, 55000, 1]])), l = agreed(big), pay = one(l, e => e.name === '이손님'); assert.deepEqual([D.vatOf(l, H2).outG, pay.io, pay.ask], [200000, 'move', 'dup']);
});
test('이자영은 이자가 아니고, 개인 돈으로 뺀 입금을 되돌리면 세액을 처음부터 다시 센다', () => {
  const rows = raws(F.bank([['2026-07-02 09:00', '이자영', 0, 110000, 1], ['2026-07-03 09:00', '예금이자', 0, 1100, 2]])), list = D.build({raws: rows});
  const man = one(list, e => e.name === '이자영'), int = one(list, e => e.name === '예금이자');
  assert.equal(man.ask, 'in'); assert.equal(man.vat, 10000); assert.equal(int.own, true);
  const back = one(D.build({raws: rows, choices: new Map([[int.id, {own: false}]])}), e => e.id === int.id);
  assert.equal(back.own, false); assert.equal(back.vat, 100); assert.equal(back.cat, '매출');
});
test('취소한 지출도 정하기 전에는 세금이 더 나오는 쪽이고, 원래 지출을 정하면 따라간다', () => {
  const buy = (d, g, v) => [d, '처음보는가게', '444-44-44444', g, v, ''], sale = F.bank([['2026-07-01 09:00', '박가상', 0, 1100000, 1]]);
  const lone = D.build({raws: raws(sale, F.bizCards([buy('2026-07-12', -100000, -10000)]))});
  assert.equal(D.vatOf(lone, H2).due, 110000, '원래 지출을 못 찾은 취소는 이미 빼 준 것으로 본다');
  const both = raws(sale, F.bizCards([buy('2026-07-10', 100000, 10000), buy('2026-07-12', -100000, -10000)])), open = D.build({raws: both});
  assert.equal(D.vatOf(open, H2).due, 100000, '둘 다 정하기 전이면 빼 준 것도 도로 더할 것도 없다');
  const id = one(open, e => e.g > 0 && e.ask === 'place').id;
  assert.equal(D.vatOf(D.build({raws: both, choices: new Map([[id, {ans: 'biz'}]])}), H2).due, 100000, '산 것을 빼면 물린 것도 함께 도로 더한다');
  const q = D.asksOf(open, H2, {}).find(x => x.type === 'place'); assert.equal(q.n, 2); assert.equal(q.save, 0);
});
test('줄어든다고 알린 금액은 답한 뒤 실제로 줄어드는 금액과 같다', () => {
  const rows = raws(F.bank([['2026-07-01 09:00', '박가상', 0, 1100000, 1]]), F.bizCards([['2026-07-10', '만든식당', '444-44-44444', 100000, 10000, '선택불공제'], ['2026-07-11', '만든국밥', '444-44-44445', 50000, 5000, '선택불공제']]));
  const id = one(D.build({raws: rows}), e => e.name === '만든식당').id, choices = new Map([[id, {cat: '접대'}]]), before = D.build({raws: rows, choices});
  const q = D.asksOf(before, H2, {}).find(x => x.type === 'food');
  const after = D.build({raws: rows, choices: new Map(q.ids.map(x => [x, {...choices.get(x), ans: q.good}]))});
  assert.equal(q.save, 5000); assert.equal(D.vatOf(before, H2).due - D.vatOf(after, H2).due, q.save);
});
test('같은 곳의 규칙은 산 것과 판 것을 가르고, 정한 날부터의 거래에만 쓴다', () => {
  const rows = raws(F.invoices('ii', [['2026-07-05', 'a-1', '222-33-44444', '만든상사', 100000, 10000]]), F.invoices('io', [['2026-07-06', 'b-1', '222-33-44444', '만든상사', 300000, 30000]]), F.bizCards([['2026-08-01', '만든카페', '222-22-22222', 10000, 1000, '선택불공제'], ['2026-09-01', '만든카페', '222-22-22222', 10000, 1000, '선택불공제']]));
  const list = D.build({raws: rows, rules: new Map([['p:out:만든상사', {own: true}], ['food', {ans: {v: 'staff', from: '2026-08-15'}}]])});
  assert.deepEqual(list.filter(e => e.name === '만든상사').map(e => [e.io, e.own]), [['out', true], ['in', false]]);
  const [aug, sep] = list.filter(e => e.ask === 'food'); assert.equal(aug.open, true); assert.equal(sep.ded, true); assert.deepEqual(sep.auto, ['ans']);
  // 정하신 그날의 거래부터 쓴다. 거래처로 적어 둔 개인 돈과 분류도 같다
  const days = raws(F.invoices('ii', ['2026-08-14', '2026-08-15'].map((d, i) => [d, 'c-' + i, '222-33-44444', '만든상사', 100000, 10000]))), on = v => D.build({raws: days, rules: new Map([['p:out:만든상사', v]])});
  assert.deepEqual(on({own: {v: true, from: '2026-08-15'}}).map(e => e.own), [false, true]); assert.deepEqual(on({cat: {v: '광고비', from: '2026-08-15'}}).map(e => e.cat === '광고비'), [false, true]);
});
test('간이과세자는 상반기에 세금계산서를 발급했으면 7월에도 신고하고, 7월에 낸 부가세를 한 해 몫에서 뺀다', () => {
  assert.equal(D.periods('2026-07-10', 'simple').filing, null);
  const {now, filing} = D.periods('2026-07-10', 'simple', true);
  assert.equal(now.key, '2026Y'); assert.deepEqual([filing.key, filing.from, filing.to, filing.part], ['2026H1', '2026-01-01', '2026-06-30', true]); assert.equal(D.periods('2026-08-10', 'simple', true).filing, null);
  const list = D.build({kinds: 'simple', raws: raws(F.bank([['2026-07-20 09:00', '부가세 예정부과', 500000, 0, 1], ['2026-04-20 09:00', '부가세', 100000, 0, 1]]))});
  assert.equal(D.vatOf(list, now).prepaid, 500000);
  const sold = F.cardSales([['2026-03-02', '11:00', '만든카드', '1', 44000000], ['2026-08-02', '11:00', '만든카드', '2', 66000000]]), due = (p, opt, ...more) => D.vatOf(D.build({kinds: 'simple', raws: raws(sold, ...more)}), p, opt);
  const paid = F.bank([['2026-07-20 09:00', '부가세 예정부과', 500000, 0, 1]]), before = due(now, {rate: 30, months: 12}), after = due(now, {rate: 30, months: 12}, paid); assert.ok(before.due > 500000); assert.equal(before.due - after.due, 500000);
  const part = due(filing, {rate: 30, months: 6}, paid); assert.deepEqual([part.outG, part.prepaid, part.exempt], [44000000, 0, false], '상반기 몫은 상반기 매출로만 센다');
});
test('간이과세자의 면제는 열두 달로 늘려 견주고, 앞 해 매출이 10억 원을 넘은 사업장은 카드 매출 공제가 없다', () => {
  const Y = D.periodOf('2026-12-19', 'simple'), list = D.build({kinds: 'simple', raws: raws(F.cardMonths([['2026-07', 10, 30000000]]))});
  assert.equal(D.vatOf(list, Y, {rate: 30, months: 12}).exempt, true);
  const six = D.vatOf(list, Y, {rate: 30, months: 6}); assert.equal(six.exempt, false); assert.equal(six.due, 900000 - 390000);
  assert.equal(D.vatOf(list, {...Y, part: true}, {rate: 30, months: 12}).exempt, false, '7월에 내는 몫에서는 면제를 정하지 않는다');
  const n = D.build({raws: raws(F.cardMonths([['2026-07', 10, 100000000]]))});
  assert.equal(D.vatOf(n, H2, {}).credit, 1300000); assert.equal(D.vatOf(n, H2, {big: true}).credit, 0);
});
test('해 가운데 과세 유형이 바뀌면 앞 기간은 앞 유형으로 묶는다', () => {
  const to = (a, b) => [{from: '', kind: a}, {from: '2026-07-01', kind: b}];
  assert.deepEqual([D.periodOf('2026-03-02', to('simple', 'normal')), D.periodOf('2026-08-02', to('simple', 'normal'))].map(p => [p.key, p.kind]), [['2026H1', 'simple'], ['2026H2', 'normal']]);
  assert.deepEqual([D.periodOf('2026-03-02', to('normal', 'simple')), D.periodOf('2026-08-02', to('normal', 'simple')), D.periodOf('2027-08-02', to('normal', 'simple'))].map(p => [p.key, p.kind]), [['2026H1', 'normal'], ['2026H2', 'simple'], ['2027Y', 'simple']]);
  assert.equal(D.periods('2026-07-10', to('normal', 'simple')).filing.key, '2026H1');
  // 간이에서 일반으로 바뀌면 세금계산서를 안 냈어도 상반기를 7월에 마감하고, 일반에서 간이로 바뀐 다음 해 1월에는 하반기만 낸다
  assert.deepEqual([D.periods('2026-07-10', to('simple', 'normal')).filing].map(p => [p.key, p.kind, !!p.part]), [['2026H1', 'simple', false]]);
  assert.deepEqual([D.periods('2027-01-10', to('normal', 'simple')).filing].map(p => [p.key, p.from, p.to]), [['2026H2', '2026-07-01', '2026-12-31']]);
});
test('기한은 대체공휴일도 건너뛴다', () => {
  assert.equal(D.nextOpen('2027-10-10'), '2027-10-12', '한글날이 토요일이라 월요일이 대체공휴일이다'); assert.equal(D.nextOpen('2026-08-15'), '2026-08-18'); assert.equal(D.nextOpen('2026-06-06'), '2026-06-08', '현충일에는 대체공휴일이 없다');
  // 노동절과 제헌절은 2026년부터 공휴일이고, 2027년에는 둘 다 토요일이라 다음 월요일까지 쉰다
  assert.deepEqual(['2026-07-17', '2027-05-01', '2027-07-17', '2028-05-01', '2028-07-17'].map(D.nextOpen), ['2026-07-20', '2027-05-04', '2027-07-20', '2028-05-03', '2028-07-18']);
});
/* ── 어긋나는 근거가 있으면 합치지 않는다 ── */
test('승인번호가 서로 다른 카드 지출은 날짜와 금액, 가게가 같아도 저마다 남는다', () => {
  const t = (ap, title) => [[title], ['승인일자', '승인번호', '가맹점사업자번호', '가맹점명', '공급가액', '세액', '합계금액', '공제여부결정'], ['2026-07-01', ap, '222-22-22222', '만든택배', '10000', '1000', '11000', '공제']];
  const list = (a, b) => D.build({raws: [t(a, '사업용 신용카드 사용내역'), t(b, '신용카드 매입내역')].flatMap((x, i) => readTable([x], {file: 'f' + i}).rows.map(r => ({...r, file: 'f' + i, src: 'f' + i, id: r.id + i})))}).filter(e => e.io === 'out');
  assert.equal(list('0000111', '222').length, 2); assert.equal(list('0000111', '111').length, 1);
});
test('모양이 다른 두 카드 매출 파일은 승인번호나 카드사가 어긋나면 합계가 같아도 둘 다 센다', () => {
  const b = rows => [['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액'], ...rows], c = rows => [['카드매출 내역조회'], ['승인일자', '카드사명', '승인번호', '매출금액', '할부'], ...rows.map(r => [...r, ''])];
  // 장부는 같은 열쇠의 줄을 한 번만 적는다. 승인번호가 있으면 그것이 열쇠다
  const total = (x, y) => D.vatOf(D.build({raws: [...new Map([b(x), c(y)].flatMap((t, i) => { const r = readTable([t], {file: 'f' + i}); assert.equal(r.ok, true, JSON.stringify(r)); return r.rows; }).map(r => [r.id, r])).values()]}), H2).outG;
  const A = [['2026-07-01', '신한카드', '11', '110000'], ['2026-07-02', '신한카드', '12', '220000']];
  assert.equal(total(A, A), 330000); assert.equal(total(A, [['2026-07-01', '신한카드', '21', '110000'], ['2026-07-02', '신한카드', '22', '220000']]), 660000);
  const blank = (co, g) => [['2026-07-01', co, '', g[0]], ['2026-07-02', co, '', g[1]]]; assert.equal(total(blank('신한카드', ['110000', '220000']), blank('국민카드', ['110000', '220000'])), 660000); assert.equal(total(blank('신한카드', ['100000', '230000']), blank('신한카드', ['110000', '220000'])), 660000, '합계만 같다');
});
test('달마다 합친 지출은 카드와 현금영수증을 나눠 견주고, 건별로 온 것보다 크면 남은 금액만 적는다', () => {
  const month = (g, title = '사업용 신용카드 매입내역') => [[title], ['승인년월', '건수', '합계금액'], ['2026-07', '3', String(g)]], each = F.bizCards([['2026-07-05', '만든택배', '222-22-22222', 100000, 10000]]);
  const out = list => list.filter(e => e.io === 'out').map(e => e.g).sort((a, b) => a - b);
  const r = readTable([month(330000)]); assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.rows[0].month, '2026-07');
  assert.deepEqual(out(D.build({raws: raws(each, month(330000))})), [110000, 220000]); assert.deepEqual(out(D.build({raws: raws(each, month(110000))})), [110000]);
  assert.deepEqual(out(D.build({raws: raws(each, month(55000, '현금영수증 지출증빙 매입내역'))})), [55000, 110000]);
});
test('카드 이름이 적힌 취소 환급은 카드 매출이 아니고, 취소한 지출에 붙는다', () => {
  const list = D.build({raws: raws(F.bizCards([['2026-07-01', '만든서점', '111-11-11112', 100000, 10000], ['2026-07-03', '만든서점', '111-11-11112', -100000, -10000]]), F.bank([['2026-07-05 09:00', '신한카드 취소환급', 0, 110000, 500000], ['2026-07-06 09:00', '신한카드 캐시백', 0, 5000, 505000]]))});
  assert.equal(list.some(e => e.wait || e.cat === '카드 입금'), false); assert.equal(list.find(e => e.g === -110000).raws.length, 2);
});
test('내 이름이 한쪽에만 있고 다른 쪽이 남의 이름이면 내 계좌 이동으로 보지 않는다', () => {
  const two = (a, b) => D.build({me: {no: '', name: '', boss: '김가상'}, raws: raws(F.bank([['2026-07-01 09:00', a, 500000, 0, 1000000]]), F.bank([['2026-07-01 09:01', b, 0, 500000, 900000]], {no: '999-888-777666'}))}).filter(e => e.raws.length === 2).length;
  assert.equal(two('김가상', '김가상'), 1); assert.equal(two('김가상', '모바일이체'), 1); assert.equal(two('김가상', '박손님'), 0);
});
/* ── 답은 여쭌 그 물음과 그 기간에만 쓴다 ── */
test('입금에 대고 고르신 답은 그 물음이 바뀌거나 증빙이 바뀌면 옮겨 쓰지 않는다', () => {
  const inn = F.bank([['2026-07-20 09:00', '박가상', 0, 1100000, 1800000]]), id = raws(inn)[0].id, bill = (ap, no, d = '2026-07-10') => F.invoices('io', [[d, ap, no, '회사' + ap, 1000000, 100000]]);
  const first = D.build({raws: raws(inn, bill('a-1', '222-33-44444'))}), q = first.find(e => e.ask === 'dup'); assert.ok(q?.twin);
  const same = new Map([[id, {ans: {v: 'same', ask: 'dup', to: q.twin}}]]), sales = list => D.vatOf(list, H2).outG;
  assert.equal(sales(D.build({raws: raws(inn, bill('a-1', '222-33-44444')), choices: same})), 1100000);
  // 같은 금액의 계산서가 더 와도 그때의 증빙과 묶인 채로 남는다
  const more = D.build({raws: raws(inn, bill('a-1', '222-33-44444'), bill('b-1', '555-33-44444', '2026-07-19')), choices: same}); assert.equal(sales(more), 2200000); assert.equal(more.filter(e => e.open).length, 0);
  assert.equal(one(more, e => e.id === id).twin, q.twin, '더 가까운 날의 계산서로 옮겨 붙지 않는다');
  // 물음의 갈래가 바뀌어도 다시 여쭙는다. 「손님이 보낸 매출」이라는 답이 「계산서와 같은 매출인가」의 답은 아니다
  const opens = (choice, ...t) => D.build({raws: raws(inn, ...t), choices: new Map([[id, {ans: choice}]])}).filter(e => e.open).map(e => e.ask);
  assert.deepEqual(opens({v: 'biz', ask: 'in'}), []); assert.deepEqual(opens({v: 'biz', ask: 'in'}, bill('a-1', '222-33-44444')), ['dup']); assert.deepEqual(opens({v: 'other', ask: 'dup'}, bill('a-1', '222-33-44444')), []); assert.deepEqual(opens({v: 'other', ask: 'dup'}), ['in']);
  // 그때의 증빙이 없으면 다시 여쭙는다
  assert.equal(D.build({raws: raws(inn, bill('b-1', '555-33-44444')), choices: same}).filter(e => e.open).length, 1);
});
test('통장에서 개인 돈이라고 정하신 출금에 카드 내역이 나중에 붙어도 부가세를 빼 주지 않는다', () => {
  const out = F.bank([['2026-07-03 10:00', '처음보는가게', 110000, 0, 790000]]), card = F.bizCards([['2026-07-03', '처음보는가게', '222-22-22222', 100000, 10000]]), id = raws(out)[0].id, a = D.build({raws: raws(out)}).find(e => e.ask);
  const list = D.build({raws: raws(out, card), choices: new Map([[id, {ans: {v: 'own', ask: a.ask}}]])}); assert.equal(list.length, 1); assert.equal(list[0].own, true); assert.equal(D.vatOf(list, H2).inn, 0);
});
/* ── 세금 ── */
test('면세로 판 카드 매출은 과표와 공제에서 모두 빠지고, 면세사업자에게는 과세 칸을 주지 않는다', () => {
  const t = [['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액', '과세구분'], ['2026-07-02', '신한카드', '7', '110000', '과세'], ['2026-07-03', '신한카드', '8', '50000', '면세']], list = D.build({raws: raws(t)}), v = D.vatOf(list, H2);
  assert.equal(v.out, 10000); assert.equal(v.credit, 1430); assert.equal(list.find(e => e.g === 50000).vat, 0);
  const f = D.formRows(list, D.periodOf('2026-12-19', 'free'), D.vatOf(list, D.periodOf('2026-12-19', 'free'), {kind: 'free'})); assert.equal(f.length, 1); assert.match(f[0][0], /면세/);
});
test('법인 번호는 81부터 88까지고, 사업자에게만 파는 곳과 함께 카드 매출 공제가 없다', () => {
  for (const n of ['81', '82', '83', '84', '85', '86', '87', '88']) assert.equal(D.corpNo(`123${n}67890`), true, n); for (const n of ['80', '89', '45', '90']) assert.equal(D.corpNo(`123${n}67890`), false, n);
  const list = D.build({raws: raws(F.cardMonths([['2026-10', 3, 1100000]]))}); assert.ok(D.vatOf(list, H2).credit > 0); assert.equal(D.vatOf(list, H2, {trade: {able: 0, most: 0}}).credit, 0);
});
test('일부를 취소한 현금영수증은 남은 금액으로 들어온 돈과 맞춘다', () => {
  const list = D.build({raws: raws(F.cashes([['2026-07-01 10:00', 110000, '1'], ['2026-07-01 11:00', -33000, '1', '취소거래']]), F.bank([['2026-07-01 12:00', '손님', 0, 77000, 500000]]))}), rs = list.flatMap(e => e.raws);
  assert.deepEqual(list.filter(e => e.open).map(e => [e.ask, e.g]), [['dup', 77000]]); assert.equal(D.vatOf(agreed(rs), H2).outG, 77000);
});
test('보수로 보낸 돈은 세금이나 카드값에 붙지 않고 이름이 맞는 이체에 먼저 붙는다', () => {
  const pays = [{id: 'p1', name: '정가상', work: '', pay: 300000, send: 290100, date: '2026-12-05', state: 'sent'}], list = D.build({pays, raws: raws(F.bank([['2026-12-05 09:00', '국세 납부', 290100, 0, 900000], ['2026-12-05 10:00', '다른사람', 290100, 0, 700000], ['2026-12-06 10:00', '정가상', 290100, 0, 400000]]))});
  assert.equal(list.find(e => e.pay).raws.find(r => r.kind === 'bank').name, '정가상');
  const none = D.build({pays, raws: raws(F.bank([['2026-12-05 09:00', '국세 납부', 290100, 0, 900000], ['2026-12-05 10:00', '신한카드', 290100, 0, 700000]]))}); assert.deepEqual(none.find(e => e.pay).raws, [], '이름이 맞는 이체가 없어도 세금이나 카드값을 보수로 보지 않는다');
});
test('금액이 모두 같은 거래가 많아도 금방 맞춘다', () => {
  const day = i => new Date(Date.UTC(2026, 6, 1 + (i % 180))).toISOString().slice(0, 10), n = 6000;
  const cash = Array.from({length: n}, (_, i) => ({id: 'c' + i, kind: 'cash', date: day(i), time: '', g: 11000, vat: 1000, name: '', card: '', src: 'a'})), bank = Array.from({length: n}, (_, i) => ({id: 'b' + i, kind: 'bank', dir: 'in', acct: '1', date: day(i), time: '', g: 11000, vat: 0, name: '손님' + (i % 40), src: 'b'}));
  const at = process.cpuUsage().user, list = D.build({raws: [...cash, ...bank]});
  assert.equal(list.length, n * 2); assert.equal(list.some(e => e.group?.startsWith('c:')), false); assert.ok((process.cpuUsage().user - at) / 1e6 < 8);
});
test('세액이 0원으로만 적힌 매출은 면세라는 말이 없으면 부가세가 든 금액으로 세고 여쭙는다', () => {
  const t = (kind, ...rows) => [['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액', '부가세', ...(kind ? [kind] : [])], ...rows];
  const list = D.build({raws: raws(t('', ['2026-07-02', '신한카드', '1', '110000', '0'], ['2026-07-03', '국민카드', '2', '220000', '0']))}), q = D.asksOf(list, H2, {});
  assert.equal(D.vatOf(list, H2).out, 30000); assert.deepEqual(q.map(x => [x.type, x.n, x.title, x.open]), [['zero', 2, '부가세 0원인 카드 매출 2건', true]]);
  const free = D.build({raws: raws(t('', ['2026-07-02', '신한카드', '1', '110000', '0'])), choices: new Map([[list[0].id, {ans: 'free'}]])}), v = D.vatOf(free, H2); assert.deepEqual([v.out, v.outG], [0, 0]); assert.equal(free[0].why, '면세');
  const part = D.build({raws: raws(t('', ['2026-07-02', '신한카드', '1', '110000', '0'], ['2026-07-03', '국민카드', '2', '220000', '20000']))}), zero = one(part, e => e.ask === 'zero'), done = D.vatOf(D.build({raws: raws(t('', ['2026-07-02', '신한카드', '1', '110000', '0'], ['2026-07-03', '국민카드', '2', '220000', '20000'])), choices: new Map([[zero.id, {zero: {v: 'free', ask: 'zero'}}]])}), H2);
  assert.deepEqual([D.vatOf(part, H2).slipG, done.slipG, done.out, done.credit], [330000, 220000, 20000, 2860], '면세라고 하신 매출은 카드 매출 공제에서도 빠진다');
  // 한 번 답하신 것을 다음 파일에 쓰지 않고, 면세라고 적혀 있거나 면세사업자면 여쭙지 않는다
  assert.equal(D.build({raws: raws(t('', ['2026-07-02', '신한카드', '1', '110000', '0'])), rules: new Map([['z:card', {ans: 'free'}]])})[0].open, true);
  const said = D.build({raws: raws(t('거래구분', ['2026-07-02', '신한카드', '1', '110000', '0', '면세 승인']), t('면세금액', ['2026-07-03', '신한카드', '2', '50000', '0', '50000']))}); assert.deepEqual(said.map(e => [e.free, !!e.ask]), [[true, false], [true, false]]);
  assert.equal(D.build({kinds: 'free', raws: raws(t('', ['2026-07-02', '신한카드', '1', '110000', '0']))})[0].ask, undefined); const none = D.build({kinds: 'free', raws: raws(t('', ['2026-07-02', '신한카드', '1', '110000', '0'], ['2026-07-03', '신한카드', '2', '110000', '10000']))}); assert.deepEqual([D.vatOf(none, H2, {kind: 'free'}).due, none.some(e => e.ask)], [0, false]);
  // 영세 가맹점은 부가세율이 아니라 가게 크기를 말한다
  assert.equal(D.build({raws: raws(t('거래구분', ['2026-07-02', '신한카드', '1', '110000', '0', '영세가맹점']))})[0].ask, 'zero');
});
test('하루 합계로 적은 자료와 건별 자료는 달로 견주어 여쭙고, 홈택스의 달 합계와는 묻지 않고 한 번만 센다', () => {
  const days = (...rows) => [['일별 카드 매출'], ['거래일자', '카드사', '매출건수', '매출액'], ...rows.map(r => r.map(String))], day = days(['2026-07-02', '', 2, 30000], ['2026-07-03', '', 1, 50000]);
  const each = F.cardSales([['2026-07-02', '11:00', '신한카드', '1', 10000], ['2026-07-02', '12:00', '국민카드', '2', 20000], ['2026-07-03', '12:00', '국민카드', '3', 50000]]), some = F.cardSales([['2026-07-02', '11:00', '신한카드', '1', 10000]]);
  const l = told(raws(day, each), 'same'); assert.equal(out(raws(day, each)), 160000); assert.deepEqual([D.vatOf(l, H2).outG, l.filter(e => e.io === 'move').map(e => e.why)], [80000, ['건별로 이미 적은 매출', '건별로 이미 적은 매출']]);
  assert.deepEqual([out(raws(day, some)), out(raws(day, some), 'same'), out(raws(day, some), 'other')], [90000, 80000, 90000]);
  assert.equal(out(raws(day, F.cardMonths([['2026-07', 3, 80000]]))), 80000, '홈택스의 달 합계와는 한 번만 센다');
});
test('신용카드 자료와 결제대행 자료의 달마다 합계는 서로 다른 매출이다', () => {
  const of = (title, g) => [[title], ['승인년월', '건수', '매출액계'], ['2026-11', '9', String(g)]], card = of('신용카드 매출자료 조회', 3000000), pg = of('판매(결제)대행 매출자료 조회', 500000);
  const ids = raws(card, pg).map(r => r.id); assert.equal(new Set(ids).size, 2); assert.equal(D.vatOf(D.build({raws: raws(card, pg)}), H2).outG, 3500000);
  assert.equal(readTable([card, pg]).rows.reduce((n, r) => n + r.g, 0), 3500000, '한 파일의 두 시트여도 같다');
  // 네이버페이로 들어온 돈은 카드사를 아는 카드 매출을 덮지 않고, 결제대행 자료에만 맞춘다
  const pay = F.bank([['2026-11-20 09:00', '네이버페이', 0, 150000, 1]]), each = F.cardSales([['2026-11-17', '11:00', '신한카드', '1', 100000], ['2026-11-18', '11:00', '신한카드', '2', 100000]]);
  assert.equal(D.vatOf(D.build({raws: raws(each, pay)}), H2).outG, 350000); assert.equal(D.vatOf(D.build({raws: raws(pg, pay)}), H2).outG, 500000);
  assert.equal(D.vatOf(D.build({raws: raws(pg, F.bank([['2026-11-20 09:00', '신한카드', 0, 150000, 1]]))}), H2).outG, 650000, '결제대행 자료로 카드사 입금을 덮지 않는다');
});
test('금액과 건수만 같은 두 카드 매출 파일은 한두 건이면 혼자 빼지 않고 여쭙는다', () => {
  const a = [['카드 매출 승인내역'], ['거래일자', '카드사', '승인금액'], ['2026-07-02', '신한카드', '50000'], ['2026-07-10', '신한카드', '50000']], b = [['카드매출 내역조회'], ['승인일자', '카드사명', '매출금액', '할부'], ['2026-07-03', '', '50000', ''], ['2026-07-11', '', '50000', '']];
  const rows = raws(a, b), list = D.build({raws: rows}), [q, ...rest] = D.asksOf(list, H2, {}).filter(x => x.type === 'twice');
  assert.equal(D.vatOf(list, H2).outG, 200000); assert.equal(rest.length, 0); assert.deepEqual([q.n, q.title, q.open, q.files], [2, '7월 카드 매출 2건', true, ['f0', 'f1']]);
  const said = ans => D.build({raws: rows, choices: new Map(q.ids.map(id => [id, {ans}]))}); assert.equal(D.vatOf(said('same'), H2).outG, 100000); assert.equal(D.vatOf(said('other'), H2).outG, 200000);
  // 같은 매출이라고 하신 줄은 통장 입금을 덮지 않는다
  const pay = raws(F.bank([['2026-07-05 09:00', '신한카드', 0, 49500, 1], ['2026-07-06 09:00', '신한카드', 0, 49500, 2]])), paid = D.build({raws: [...rows, ...pay], choices: new Map(q.ids.map(id => [id, {ans: 'same'}]))}); assert.equal(D.vatOf(paid, H2).outG, 149500);
});
test('들어온 돈은 이름 앞 세 글자만 같은 다른 곳의 세금계산서에 붙지 않는다', () => {
  const bill = F.invoices('io', [['2026-07-05', 'b-1', '777-88-99999', '한국전자', 1000000, 100000]]), of = name => D.build({raws: raws(bill, F.bank([['2026-07-20 09:00', name, 0, 1100000, 1]]))});
  const other = of('한국전력공사'); assert.equal(D.vatOf(other, H2).outG, 2200000); assert.equal(other.find(e => e.raws[0].kind === 'bank').ask, 'dup');
  assert.equal(of('(주)한국전자 서울').length, 1);
});
test('카드 지출을 합칠 때는 앞서 붙은 줄의 승인번호까지 모두 견준다', () => {
  const t = (title, rows) => [[title], ['승인일자', '가맹점명', '승인번호', '승인금액', '공급가액', '부가세', title], ...rows], row = ap => [['2026-07-02', '앨범공방', ap, '110000', '100000', '10000']];
  const all = [['사업용 신용카드 매입내역', ''], ['가나카드 이용내역', '11'], ['다라카드 이용내역', '22']].flatMap(([title, ap], i) => { const r = readTable([t(title, row(ap))], {file: 'f' + i, pick: {kind: 'biz', at: {date: 0, shop: 1, approve: 2, total: 3, supply: 4, vat: 5}}}); assert.equal(r.ok, true, JSON.stringify(r)); return r.rows; });
  for (const order of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) {
    const list = D.live(D.build({raws: order.map(i => all[i])})); assert.equal(list.length, 2, '승인번호가 다른 두 결제는 둘이다');
    assert.deepEqual(list.flatMap(e => e.raws.map(r => r.id)).sort(), all.map(r => r.id).sort(), '줄마다 한 번씩 남는다'); for (const e of list) assert.ok(new Set(e.raws.map(r => r.ap).filter(Boolean)).size <= 1, '승인번호가 다른 줄은 한 거래에 들지 않는다');
  }
});
const G = (list, p = H2, o = {}) => D.vatOf(list, p, o), made = (tables, more = {}) => D.build({raws: raws(...tables), ...more});
/* 네이버페이처럼 이름이 적힌 결제대행 파일 */
const agency = (title, rows) => [[title], ['거래일자', '거래시간', '카드사', '승인번호', '승인금액', '거래구분'], ...rows.map(([d, t, c, ap, g]) => [d, t, c, ap, String(g), '승인'])];
test('결제 수단이 다르면 금액이 같아도 입금을 맞추지 않고, 제로페이는 카드처럼 들어오는 돈이다', () => {
  const list = made([agency('카카오페이 매출 승인내역', [['2026-07-06', '11:00', '카카오페이', '1', 110000]]), F.bank([['2026-07-08 10:00', '네이버페이', 0, 110000, 1]])]);
  assert.deepEqual(one(list, e => e.g === 110000 && e.raws[0].kind === 'card').raws.map(r => r.kind), ['card']);
  const zero = made([F.bank([['2026-07-08 10:00', '제로페이', 0, 110000, 1], ['2026-07-09 10:00', '카드나라', 0, 55000, 2]])]), ask = n => one(zero, e => e.name === n).ask;
  assert.equal(one(zero, e => e.g === 110000).name, '카드 매출'); assert.equal(ask('카드나라'), 'in', '카드나라는 손님의 상호다');
});
test('편의점처럼 한 갈래로 묶는 이름도, 같은 거래인지 볼 때는 상호까지 견준다', () => {
  const list = made([F.bizCards([['2026-07-12', 'GS25 만든점', '', 11000, 1100], ['2026-07-12', 'CU 만든점', '', 11000, 1100]]), F.bank([['2026-07-12 10:00', 'CU 만든점', 12100, 0, 1]])]);
  assert.equal(one(list, e => e.raws.length > 1).raws[0].name, 'CU 만든점');
});
test('카드사가 적힌 달 합계는 같은 카드사와 카드사를 모르는 건별하고만 견주고, 답하시기 전에는 매출을 줄이지 않는다', () => {
  const months = (...rows) => [['카드 매출 월별'], ['승인년월', '카드사', '건수', '매출액계'], ...rows.map(r => r.map(String))], day = (c, ap, g) => ['2026-08-10', '11:00', c, ap, g];
  // 신한 합계 30만 원, 건별은 신한 20만 원과 이름 없는 10만 원
  const full = raws(months(['2026-08', '신한카드', 2, 300000]), F.cardSales([day('신한카드', '1', 200000), day('', '2', 100000)])); assert.deepEqual([out(full), out(full, 'same')], [600000, 300000]);
  // 이름 없는 것이 모자라면 합계를 센다
  const less = raws(months(['2026-08', '신한카드', 3, 300000]), F.cardSales([day('신한카드', '1', 200000), day('', '2', 50000)])); assert.deepEqual([out(less), out(less, 'same')], [550000, 300000]);
  // 다른 카드사의 건별은 합계에 든 것이 아니다. 여쭙지도 않는다
  const apart = raws(months(['2026-08', '신한카드', 3, 300000]), F.cardSales([day('삼성카드', '1', 200000)])); assert.deepEqual([out(apart), D.build({raws: apart}).some(e => e.ask)], [500000, false]);
});
test('카드와 결제대행을 함께 담은 자료는 따로 온 자료를 더한 것과 견준다', () => {
  const both = g => [['신용카드·판매(결제)대행 매출자료 조회'], ['승인년월', '건수', '매출액계'], ['2026-08', '9', String(g)]], card = (g, n = 5) => [['신용카드 매출자료 조회'], ['승인년월', '건수', '매출액계'], ['2026-08', String(n), String(g)]], pay = g => [['결제대행 매출자료 조회'], ['승인년월', '건수', '매출액계'], ['2026-08', '4', String(g)]];
  assert.equal(out(raws(both(1000000), card(600000), pay(400000))), 1000000); assert.equal(out(raws(card(600000), pay(400000))), 1000000); assert.equal(out(raws(both(1000000), card(1000000, 9))), 1000000);
  assert.equal(out(raws(both(1000000), F.cardSales([['2026-08-03', '11:00', '신한카드', '1', 300000]]))), 1000000, '건별은 합계에 든 것이다');
});
test('같은 매출이라고 답하신 파일은 달 합계와 견줄 때도 빼고, 견준 상대가 바뀌면 다시 여쭙는다', () => {
  const a = F.cardSales([['2026-08-03', '11:00', '신한카드', '1', 110000], ['2026-08-04', '11:00', '신한카드', '2', 220000]]), b = [['카드 매출 승인내역'], ['거래일자', '카드사', '승인금액'], ['2026-08-03', '신한카드', '110000'], ['2026-08-04', '신한카드', '220000']];
  const rs = raws(a, b), list = D.build({raws: rs}), asked = list.filter(e => e.ask === 'twice');
  assert.equal(asked.length, 2); assert.equal(G(list).outG, 660000, '정하시기 전에는 둘 다 센다');
  const say = new Map(asked.map(e => [e.id, {ans: {v: 'same', ask: 'twice', to: e.twin}}]));
  assert.equal(G(D.build({raws: rs, choices: say})).outG, 330000);
  const other = new Map(asked.map(e => [e.id, {ans: {v: 'same', ask: 'twice', to: 'x'}}]));
  assert.equal(G(D.build({raws: rs, choices: other})).outG, 660000, '다른 상대를 보고 하신 답은 쓰지 않는다');
});
test('달마다 합친 지출은 두 파일에 겹친 건별을 한 번만 빼고, 카드와 현금영수증은 섞지 않는다', () => {
  const month = [['사업용 신용카드 사용내역'], ['사용년월', '가맹점명', '사용금액', '부가세', '공제여부'], ['2026-08', '만든문구', '330000', '30000', '공제']];
  const day = [['사업용 신용카드 사용내역'], ['승인일자', '승인번호', '가맹점명', '합계금액', '부가세', '공제여부'], ['2026-08-03', '77', '만든문구', '110000', '10000', '공제']], again = [['카드 이용내역'], ['이용일자', '승인번호', '가맹점명', '이용금액'], ['2026-08-03', '77', '만든문구', '110000']];
  const paid = t => D.live(made(t)).filter(e => e.io === 'out').reduce((n, e) => n + e.g, 0);
  assert.equal(paid([month, day]), 330000); assert.equal(paid([month, day, again]), 330000);
});
test('두 파일에 적힌 같은 지출은 공제하지 않는다는 쪽을 따르고, 세액은 적은 쪽이다', () => {
  const a = [['사업용 신용카드 사용내역'], ['승인일자', '승인번호', '가맹점명', '합계금액', '부가세', '공제여부'], ['2026-08-03', '77', '만든문구', '110000', '10000', '공제']], b = de => [['사업용 신용카드 사용내역'], ['승인일자', '승인번호', '가맹점명', '합계금액', '부가세', '공제여부', '비고'], ['2026-08-03', '77', '만든문구', '110000', '7000', de, '']];
  const z = t => one(made(t), e => e.io === 'out');
  for (const t of [[a, b('불공제')], [b('불공제'), a]]) assert.equal(z(t).ded, false);
  for (const t of [[a, b('공제')], [b('공제'), a]]) { assert.equal(z(t).ded, true); assert.equal(z(t).vat, 7000); }
});
test('물린 매출은 처음 판 것의 면세와 세액을 따라가고, 카드사가 다르면 다른 매출로 본다', () => {
  const t = rows => [['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액', '부가세', '과세유형', '거래구분'], ...rows.map(r => r.map(String))];
  const free = made([t([['2026-07-03', '신한카드', '1', 110000, 0, '면세', '승인'], ['2026-07-05', '신한카드', '1', 110000, 10000, '', '취소']])]);
  assert.equal(G(free).out, 0, '면세로 판 것을 물렸는데 세금만 줄지 않는다');
  const part = made([t([['2026-07-03', '신한카드', '1', 110000, 6000, '', '승인'], ['2026-07-05', '신한카드', '1', 110000, 10000, '', '취소']])]);
  assert.equal(G(part).out, 0);
  const far = made([t([['2026-07-03', '신한카드', '1', 110000, 10000, '', '승인'], ['2026-07-05', '삼성카드', '1', 110000, 10000, '', '취소']])]);
  assert.equal(far.find(e => e.g < 0).sale, undefined);
});
test('처음 판 것을 못 찾은 취소의 세액이 0원으로 적혔으면, 정하시기 전에는 세금을 덜지 않는다', () => {
  const t = [['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액', '부가세', '거래구분'], ['2026-07-03', '신한카드', '1', '220000', '20000', '승인'], ['2026-07-05', '신한카드', '9', '110000', '0', '취소']];
  assert.equal(G(made([t])).out, 20000);
});
test('두 번 사고 두 번 물리면 하나씩 짝이 된다', () => {
  const t = F.bizCards([['2026-07-01', '쿠팡', '120-88-00767', 10000, 1000], ['2026-07-02', '쿠팡', '120-88-00767', 10000, 1000], ['2026-07-03', '쿠팡', '120-88-00767', -10000, -1000], ['2026-07-04', '쿠팡', '120-88-00767', -10000, -1000]]);
  const back = made([t]).filter(e => e.g < 0); assert.equal(back.length, 2); assert.equal(new Set(back.map(e => e.of)).size, 2);
});
test('이름이 다른 출금은 후보가 하나뿐일 때만 카드 지출과 합친다', () => {
  const card = F.bizCards([['2026-07-12', '만든상회', '222-22-22222', 100000, 10000]]), n = rows => made([card, F.bank(rows)]).filter(e => e.io === 'out').length;
  assert.equal(n([['2026-07-12 10:00', '체크카드', 110000, 0, 1]]), 1);
  assert.equal(n([['2026-07-12 10:00', '이사장', 110000, 0, 2], ['2026-07-13 10:00', '박가상', 110000, 0, 1]]), 3);
});
test('계산서를 물리고 돌려받은 돈은 매출로 여쭙지 않는다', () => {
  const list = made([F.invoices('ii', [['2026-07-05', 'a-1', '222-33-44444', '만든공방', 100000, 10000], ['2026-07-20', 'a-2', '222-33-44444', '만든공방', -100000, -10000]]), F.bank([['2026-07-06 10:00', '만든공방', 110000, 0, 1], ['2026-07-25 10:00', '만든공방 환불', 0, 110000, 2]])]);
  assert.equal(list.filter(e => e.io === 'in').length, 0); assert.equal(G(list).outG, 0);
});
test('일부를 물린 현금영수증은 입금한 날에 남아 있던 금액으로 견준다', () => {
  const list = made([F.cashes([['2026-07-05 12:00:00', 110000, 'C1'], ['2026-07-20 12:00:00', -55000, 'C1', '취소거래']]), F.bank([['2026-07-05 13:00', '박가상', 0, 110000, 1]])]);
  assert.equal(list.some(e => e.ask === 'in' && e.g === 110000), false, '입금한 날의 금액은 11만 원이다'); assert.equal(G(agreed(list.flatMap(e => e.raws))).outG, 55000);
});
test('손님의 이름에 든 글자를 내 돈이나 세금으로 읽지 않는다', () => {
  const ins = ['일본인쇄', '견적금액', '만든저축은행', '세무서점', '만든세무서', '제일결산상사'].map((n, i) => [`2026-07-1${i} 10:00`, n, 0, 110000 + i, i]);
  for (const e of made([F.bank(ins)])) assert.equal(e.ask, 'in', e.name);
  for (const n of ['본인', '내 계좌', '적금 해지', '국세환급금', '세무서 환급']) { const e = made([F.bank([['2026-07-10 10:00', n, 0, 110000, 1]])])[0]; assert.ok(e.io === 'move' || e.own, n); }
});
test('세액이 0원인 매출은 같은 매출이 아니라고 하신 다음에 이어서 여쭙고, 두 답을 따로 쥔다', () => {
  const zero = [['현금영수증 매출내역 조회'], ['매출일시', '공급가액', '부가세', '총금액', '승인번호', '발급수단', '거래구분'], ['2026-07-16 12:00:00', '110000', '0', '110000', 'C1', '010', '승인거래']];
  const rs = raws(zero, F.bank([['2026-07-19 10:00', '박가상', 0, 110000, 1]])), list = said => D.build({raws: rs, choices: new Map(said)}), dup = list([]).find(e => e.ask === 'dup');
  if (dup) { const next = list([[dup.id, {dup: {v: 'other', ask: 'dup', to: dup.twin}}]]), z = next.find(e => e.ask === 'zero'); assert.ok(z); assert.equal(D.fieldOf(z), 'zero'); assert.equal(D.fieldOf(dup), 'dup'); }
  const only = D.build({raws: raws(zero)})[0]; assert.equal(only.ask, 'zero'); assert.equal(G(D.build({raws: raws(zero)})).out, 10000);
  assert.equal(G(D.build({raws: raws(zero), choices: new Map([[only.id, {zero: {v: 'free', ask: 'zero'}}]])})).out, 0);
});
test('카드사가 통장에서 따로 빼 간 수수료는 한 번만 센다', () => {
  const sale = F.cardSales([['2026-07-02', '11:00', '신한카드', '1', 1000000]]), come = ['2026-07-04 10:00', '신한카드', 0, 980000, 1];
  const fee = rows => D.live(made([sale, F.bank(rows)])).filter(e => /수수료/.test(e.name + (e.cat || ''))).reduce((n, e) => n + e.g, 0);
  assert.equal(fee([come]), 20000); assert.equal(fee([come, ['2026-07-31 10:00', '신한카드 수수료', 20000, 0, 2]]), 20000);
});
test('한 장부에 기간 앞뒤의 거래가 함께 있어도 저마다 제 기간에서만 세고 여쭙는다', () => {
  const list = D.build({raws: raws(F.cardSales([['2026-06-30', '11:00', '만든카드', '1', 110000], ['2026-07-01', '11:00', '만든카드', '2', 220000], ['2026-12-31', '11:00', '만든카드', '3', 330000], ['2027-01-01', '11:00', '만든카드', '4', 440000]]),
    F.bizCards([['2026-12-31', '만든주유소', '222-22-22222', 100000, 10000], ['2027-01-01', '만든주유소', '222-22-22222', 50000, 5000]]))}), P = ['2026-03-01', '2026-12-19', '2027-03-01'].map(d => D.periodOf(d, 'normal'));
  assert.deepEqual(P.map(p => [D.vatOf(list, p).outG, D.vatOf(list, p).credit]), [[110000, 1430], [550000, 7150], [440000, 5720]]);
  assert.deepEqual(P.map(p => D.asksOf(list, p, {}).flatMap(q => q.ids.map(id => list.find(e => e.id === id).date))), [[], ['2026-12-31'], ['2027-01-01']]);
});
test('승인번호와 금액이 같은 두 파일의 매출은 이레 안일 때만 같은 결제로 본다', () => {
  const of = day => D.build({raws: [['2026-07-01', 'f0', '승인일자'], [day, 'f1', '거래일자']].flatMap(([d, file, h]) => readTable([[['카드 매출 승인내역'], [h, '카드사', '승인번호', '승인금액'], [d, '신한카드', '11', '110000']]], {file}).rows)});
  assert.equal(D.vatOf(of('2026-07-08'), H2).outG, 110000); assert.equal(D.vatOf(of('2026-07-09'), H2).outG, 220000);
});
/* ── 카본이 짚은 것 ── */
test('네이버페이로만 판 자료는 단말기 회사가 넣은 돈에 맞추지 않는다', () => {
  const t = [['네이버페이 매출 내역'], ['승인년월', '건수', '매출액계'], ['2026-07', '3', '330000']], got = name => D.vatOf(D.build({raws: raws(t, F.bank([['2026-07-15 01:00', name, 0, 99000, 1]]))}), H2).outG;
  assert.equal(got('KICC'), 429000, '다른 매출이다'); assert.equal(got('네이버페이 정산대금'), 330000); assert.equal(got('네이버파이낸셜'), 330000);
});
test('모양만 다른 두 파일에 금액과 건수가 같은 달의 합계가 함께 있어도 혼자 빼지 않고 여쭙는다', () => {
  const m = (co, n = '3') => [['카드 매출 월별'], ['승인년월', co === '신한' ? '카드사명' : '카드사', '건수', co === '삼성카드' ? '매출금액' : '매출액계'], ['2026-07', co, n, '110000']], see = (...t) => { const l = D.build({raws: raws(...t)}); return [D.vatOf(l, H2).outG, l.some(e => e.ask)]; };
  assert.deepEqual([see(m('신한'), m('신한카드')), see(m('신한카드'), m('삼성카드')), see(m('신한'), m('신한카드', '4')), see(m('신한', '2'), m('신한카드', '2'))], [[220000, true], [220000, false], [220000, true], [220000, true]]);
  const buy = (name, g) => ({id: name + g, kind: 'biz', date: '2026-07-31', time: '', month: '2026-07', g, vat: Math.round(g / 11), name, deduct: 'yes', src: name}), inn = (...rows) => D.vatOf(D.build({raws: rows}), H2).innG;
  assert.equal(inn(buy('가', 110000), buy('나', 110000)), 110000); assert.equal(inn(buy('가', 110000), buy('나', 220000)), 220000, '같은 달의 지출을 합친 자료가 둘이면 큰 쪽만 뺀다');
});
test('보험료와 수돗물처럼 부가세가 없는 지출은 세액이 안 적힌 파일에서 짐작해 빼지 않고, 공제라고 적힌 간이과세자의 매출전표는 빼 준다', () => {
  const plain = name => one(D.build({raws: raws([['사업용 신용카드 이용내역'], ['승인일자', '가맹점명', '승인금액'], ['2026-07-02', name, '110000']])}), () => true);
  for (const name of ['삼성화재', '국민연금공단', '서울시 상수도사업본부', '강남우체국']) assert.deepEqual([plain(name).ded, plain(name).vat, plain(name).why], [false, 0, '면세'], name); assert.deepEqual([plain('네이버광고').ded, plain('네이버광고').vat], [true, 10000]);
  const type = de => one(D.build({raws: raws(F.bizCards([['2026-07-02', '네이버광고', '111-11-11111', 100000, 10000, de, '간이과세자']]))}), () => true); assert.equal(type('공제').ded, true); assert.deepEqual([type('선택불공제').ded, type('선택불공제').why], [false, '간이과세자']);
});
test('앞에 은행 말이 붙은 카드사 이름도 알아보고, 이름 없는 매출은 같은 거래처의 계산서가 둘이면 하나씩 여쭙는다', () => {
  const list = name => D.build({raws: raws(F.cardSales([['2026-07-02', '11:00', '신한카드', '1', 100000]]), F.bank([['2026-07-03 01:00', name, 0, 98000, 1]]))});
  assert.equal(D.vatOf(list('타행이체 BC카드'), H2).outG, 198000, '신한카드 매출이 비씨카드 입금에 붙지 않는다'); assert.equal(D.vatOf(list('이체 신한카드'), H2).outG, 100000); assert.equal(one(list('타행이체 BC0123456'), e => e.wait).g, 98000);
  const two = D.build({raws: raws(F.invoices('io', [['2026-07-05', 'a-1', '222-33-44444', '알파상사', 100000, 10000], ['2026-08-05', 'a-2', '222-33-44444', '알파상사', 200000, 20000]]), F.cashes([['2026-07-07 10:00', 110000, '1'], ['2026-08-07 10:00', 220000, '2']]))}), asks = D.asksOf(two, H2, {});
  assert.deepEqual(asks.map(q => [q.title, q.n]), [['알파상사 계산서와 금액이 같은 현금영수증 매출 1건', 1], ['알파상사 계산서와 금액이 같은 현금영수증 매출 1건', 1]]);
});
test('견준 계산서가 없어진 답은 다른 계산서를 미리 잡아 두지 않는다', () => {
  const inn = F.bank([['2026-07-20 09:00', '박가상', 0, 110000, 1]]), id = raws(inn)[0].id, list = D.build({raws: raws(inn, F.invoices('io', [['2026-07-10', 'b-1', '555-33-44444', '새회사', 100000, 10000]]), F.cardSales([['2026-07-10', '11:00', '만든카드', '1', 110000]])), choices: new Map([[id, {ans: {v: 'same', ask: 'dup', to: 'ii:gone'}}]])});
  assert.equal(one(list, e => e.slip).ask, 'dup', '같은 날의 카드 매출을 먼저 여쭙는다'); assert.notEqual(one(list, e => e.id === id).io, 'move');
});
test('홈택스가 빼 주지 않은 지출을 물린 줄은 여쭙지 않고 함께 빼지 않으며, 규칙으로 개인 돈이 된 지출은 규칙이 정한 것으로 적는다', () => {
  const t = [['사업용 신용카드 매입내역'], ['승인일자', '가맹점 사업자번호', '가맹점명', '공급가액', '세액', '합계금액', '공제여부결정'], ['2026-07-02', '111-11-11112', '처음가게', '100000', '10000', '110000', '불공제'], ['2026-07-05', '111-11-11112', '처음가게', '-100000', '-10000', '-110000', '']], list = D.build({raws: raws(t)}), undo = one(list, e => e.g < 0);
  assert.deepEqual([undo.ask, undo.ded, undo.open], [undefined, false, false]); assert.equal(D.vatOf(list, H2).inn, 0);
  const buy = raws(F.bizCards([['2026-07-02', '네이버광고', '111-11-11111', 100000, 10000]]), F.bank([['2026-07-02 10:00', '네이버광고', 110000, 0, 1]])), rules = new Map([['o:' + D.placeKey('네이버광고'), {ans: {v: 'own', from: '2026-01-01'}}]]), e = one(D.build({raws: buy, rules}), () => true);
  assert.deepEqual([e.own, e.ded, e.auto], [true, false, ['own']]);
});
test('한 해 내내 면세사업자는 한 해를 묶어 다음 해 2월 10일까지 보고, 7월 신고는 없다', () => {
  const p = D.periodOf('2026-08-01', 'free'); assert.deepEqual([p.key, p.from, p.to, p.deadline], ['2026Y', '2026-01-01', '2026-12-31', '2027-02-10']);
  assert.equal(D.periods('2026-07-10', 'free', true).filing, null); assert.equal(D.periods('2027-02-01', 'free').filing.key, '2026Y'); assert.equal(D.periods('2027-02-11', 'free').filing, null);
  const list = D.build({kinds: 'free', raws: raws(F.cardSales([['2026-03-02', '11:00', '만든카드', '1', 110000], ['2026-09-02', '11:00', '만든카드', '2', 220000]]))}); assert.deepEqual(D.formRows(list, p, D.vatOf(list, p)), [['면세 수입 금액', 330000, 0]]);
  assert.equal(D.periodOf('2026-08-01', [{from: '', kind: 'free'}, {from: '2026-07-01', kind: 'normal'}]).key, '2026H2', '해 가운데 바뀌면 여섯 달로 묶는다');
});
/* ── 12-20 넷째 검수에서 고친 것. 앞은 묻지 않고 세금이 줄던 것, 뒤는 매출이나 지출이 겹치거나 빠지던 것 ── */
const cardRows = rows => [['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액', '부가세', '과세유형', '거래구분'], ...rows.map(r => r.map(String))];
const row = (kind, more) => ({kind, src: 'x', id: kind + JSON.stringify(more), name: '', time: '', g: 0, ...more});
const sale = (date, g, more = {}) => row('card', {date, g, ap: '', card: '신한카드', ...more}), buy = (date, g, more = {}) => row('biz', {date, g, name: '만든상회', card: '', ap: '', ...more});
const cash = (date, name, g, more = {}) => row('bank', {date, name, g: Math.abs(g), dir: g > 0 ? 'in' : 'out', acct: 'a', memo: '', ...more});
const bill = (kind, date, name, g, more = {}) => row(kind, {date, name, g, vat: Math.round(g / 11), ap: 'b' + date + g + name, no: '1112233333', ...more});
test('손수 하신 개인 돈 표시는 같은 곳의 규칙보다 먼저고, 취소도 함께 여쭙지 않으면 처음 산 것을 따른다', () => {
  const out = cash('2026-09-03', '처음가게', -110000), b = buy('2026-09-03', 110000, {name: '처음가게'}), list = D.build({raws: [out, b], choices: new Map([[out.id, {ans: {v: 'own', ask: 'out'}}]]), rules: new Map([['s:처음가게', {ans: {v: 'biz', from: '2026-07-01'}}]])});
  assert.deepEqual(list.map(e => [e.own, e.ded, e.open]), [[true, false, false]]);
  const x = buy('2026-09-03', 110000, {name: '처음가게', ap: '7'}), c = buy('2026-09-05', -110000, {name: '처음가게', ap: '7', vat: -10000, deduct: 'yes'}), two = D.build({raws: [x, c], choices: new Map([[x.id, {ans: {v: 'own', ask: 'place'}}]])}); assert.deepEqual(two.map(e => e.own), [true, true]); assert.equal(G(two).inn, 0);
});
test('한 번호로 같은 금액을 두 번 물린 것은 파일마다 하나씩만 겹친 것으로 보고, 뺀 줄에만 적힌 면세는 남긴 줄에 옮긴다', () => {
  const n = list => list.filter(e => e.g < 0 && e.io === 'in').length, s = sale('2026-07-03', 110000, {ap: '9', src: 'a'}), b1 = sale('2026-07-04', -11000, {ap: '9', src: 'a'}), b2 = {...sale('2026-07-04', -11000, {ap: '9', src: 'b'}), id: 'b2'}, b3 = {...b2, id: 'b3'};
  assert.equal(n(D.build({raws: [s, b1, b2, b3]})), 2);
  const free = D.build({raws: [sale('2026-07-03', 110000, {ap: '5', src: 'a'}), sale('2026-07-03', 110000, {ap: '5', src: 'b', card: '', free: true, vat: 0})]}); assert.equal(G(free).out, 0);
});
test('카드사가 다른 하루 합계와 건별은 금액이 같아도 저마다 세고, 같은 카드사면 여쭙는다', () => {
  const see = (...r) => { const l = D.build({raws: r}); return [G(l).outG, l.some(e => e.ask)]; }, day = (more = {}) => sale('2026-07-03', 110000, {sum: true, src: 'a', ...more});
  assert.deepEqual(see(day(), sale('2026-07-03', 110000, {card: '삼성카드', src: 'b', ap: '1'})), [220000, false]);
  assert.deepEqual(see(day(), day({card: '삼성카드', src: 'b'})), [220000, false]);
  assert.deepEqual(see(day(), sale('2026-07-03', 110000, {src: 'b', ap: '1'})), [220000, true]);
});
test('달마다 합친 지출은 카드사마다 건별을 한 번만 빼고, 적힌 세액도 그만큼만 남긴다', () => {
  const month = (card, g, more) => buy('2026-09-01', g, {name: '', month: '2026-09', card, src: 'm', ...more}), spend = list => list.filter(e => e.io === 'out').reduce((n, e) => n + e.g, 0), day = buy('2026-09-10', 110000, {card: '신한카드', src: 'd', vat: 10000, deduct: 'yes', ap: '3'});
  assert.equal(spend(D.build({raws: [month('신한카드', 220000, {src: 'p'}), month('삼성카드', 220000, {src: 'q'})]})), 440000);
  assert.equal(spend(D.build({raws: [day, month('신한카드', 110000), month('삼성카드', 220000)]})), 330000);
  const left = D.build({raws: [day, month('', 220000, {vat: 10000, deduct: 'yes'})]}); assert.equal(G(left).inn, 10000); assert.equal(spend(left), 220000);
  // 건별로 이미 적어 뺀 달 합계에는 다른 출금이 붙지 않는다
  const rent = D.build({raws: [day, month('신한카드', 110000), cash('2026-09-01', '만든관리소', -110000)]}); assert.equal(rent.filter(e => e.raws.length === 1 && e.raws[0].kind === 'bank').length, 1);
});
test('과세와 면세가 한 줄에 섞인 매출은 적힌 세액만큼만 과세로 센다', () => {
  const list = D.build({raws: [sale('2026-07-03', 165000, {vat: 10000})]}), v = G(list); assert.deepEqual([v.out, v.outG, v.slipG], [10000, 110000, 110000]); assert.equal(D.formRows(list, H2, v)[1][1], 100000);
  assert.equal(G(D.build({raws: [sale('2026-07-03', 110005, {vat: 10000})]})).outG, 110005, '끝수 차이는 섞인 것이 아니다');
});
test('취소는 어긋나는 것이 없는 거래에 붙고, 여러 번 물려도 처음 판 세액까지만 던다', () => {
  const free = sale('2026-07-03', 110000, {ap: '111', free: true, vat: 0}), taxed = sale('2026-07-05', -110000, {ap: '222', vat: -10000}); assert.equal(D.build({raws: [free, taxed]}).find(e => e.g < 0).sale, undefined);
  const buyA = buy('2026-07-03', 110000, {ap: '5', card: '신한카드', no: '1112233333', deduct: 'no', vat: 10000}), undo = buy('2026-07-05', -110000, {ap: '5', card: '삼성카드', no: '4445566666', name: '다른가게', deduct: 'yes', vat: -10000}); assert.equal(D.build({raws: [buyA, undo]}).find(e => e.g < 0).of ?? null, null);
  const half = i => ({...sale('2026-07-0' + i, -110000, {ap: '6'}), id: 'h' + i}), twiceBack = D.build({raws: [sale('2026-07-03', 220000, {ap: '6', vat: 10000}), half(5), half(6)]}); assert.deepEqual([G(twiceBack).out, G(twiceBack).outG], [0, 0]);
  const zero = sale('2026-07-03', 110000, {ap: '8', zero: true}), back = sale('2026-07-05', -110000, {ap: '8'}); assert.equal(G(D.build({raws: [zero, back], choices: new Map([[zero.id, {zero: {v: 'free', ask: 'zero'}}]])})).out, 0);
});
test('두 파일에 있을 수 있는 취소는 정하시기 전에는 한 번만 뺀다', () => {
  const list = D.build({raws: [sale('2026-07-03', 330000, {src: 'a', ap: '1', vat: 30000}), sale('2026-08-05', -110000, {src: 'a', vat: -10000}), sale('2026-08-05', -110000, {src: 'b', card: '', vat: -10000})]}); assert.equal(list.filter(e => e.ask === 'twice' && e.open).length, 1); assert.equal(G(list).out, 20000);
});
test('따로 판 것이라고 하신 계산서 말고 같은 금액의 계산서가 또 있으면 이어서 여쭙고, 두 파일에 있던 매출도 계산서와 견준다', () => {
  const s = sale('2026-07-10', 110000), a = bill('io', '2026-07-10', '가나상사', 110000), b = bill('io', '2026-07-12', '다라상사', 110000), on = said => D.build({raws: [s, a, b], choices: new Map(said ? [[s.id, {dup: said}]] : [])}).find(e => e.slip);
  const one = on(); assert.deepEqual([one.ask, one.twin], ['dup', a.id]); const two = on({v: 'other', ask: 'dup', to: a.id}); assert.deepEqual([two.twin, two.open, two.past], [b.id, true, [a.id]]); assert.notEqual(two.group, one.group); assert.match(two.mate, /^7월 12일에 끊은 다라상사$/);
  const end = on({v: 'other', ask: 'dup', to: b.id, not: [a.id]}); assert.deepEqual([end.twin, end.open, end.io], [b.id, false, 'in']); assert.equal(on({v: 'same', ask: 'dup', to: b.id, not: [a.id]}).io, 'move');
  const t1 = sale('2026-07-10', 110000, {src: 'a', ap: '1'}), t2 = sale('2026-07-10', 110000, {src: 'b', card: ''}), w = D.build({raws: [t1, t2, a, b]}).find(e => e.ask === 'twice'), next = D.build({raws: [t1, t2, a, b], choices: new Map([[w.id, {ans: {v: 'other', ask: 'twice', to: w.twin}}]])}); assert.equal(next.filter(e => e.ask === 'dup').length, 2);
});
test('사흘 안에 일부만 물린 매출은 남은 금액의 계산서와 견준다', () => {
  const list = D.build({raws: [sale('2026-07-10', 110000, {ap: '1'}), sale('2026-07-11', -22000, {ap: '1'}), bill('io', '2026-07-11', '가나상사', 88000)]}), e = list.find(x => x.ask === 'dup'); assert.equal(e?.g, 110000);
  const same = D.build({raws: list.flatMap(x => x.raws), choices: new Map([[e.id, {dup: {v: 'same', ask: 'dup', to: e.twin}}]])}); assert.equal(G(same).outG, 88000);
});
test('이미 답하신 계산서와 개인 돈으로 빼신 계산서는 새 입금이 가로채지 않는다', () => {
  const a = bill('io', '2026-07-10', '한빛상사', 110000), old = cash('2026-07-12', '김민수', 110000), now = cash('2026-07-20', '한빛상사', 110000), said = [[old.id, {dup: {v: 'same', ask: 'dup', to: a.id}}]];
  const list = D.build({raws: [a, old, now], choices: new Map(said)}), e = list.find(x => x.name === '김민수'); assert.deepEqual([e.io, e.open], ['move', false]);
  const own = D.build({raws: [a, now], choices: new Map([[a.id, {own: true}]])}); assert.equal(own.length, 2); assert.equal(G(own).out, 10000);
});
test('보수에는 다른 사람에게 보낸 돈과 개인 돈으로 정하신 출금을 붙이지 않는다', () => {
  const p = [{id: 'p', date: '2026-07-10', name: '김민수', work: '', pay: 100000, send: 96700}], list = D.build({raws: [cash('2026-07-11', '박가상', -96700)], pays: p}); assert.equal(list.length, 2);
  const mine = cash('2026-07-11', '김민수', -96700), own = D.build({raws: [mine], pays: p, choices: new Map([[mine.id, {ans: {v: 'own', ask: 'out'}}]])}); assert.equal(own.find(e => e.pay).own, false); assert.equal(D.build({raws: [cash('2026-07-11', '김민수', -96700)], pays: p}).length, 1);
});
test('카드 입금은 적힌 수수료를 뺀 만큼만 덮고, 앞달 합계와 이달 건별이 함께 들어온 것도 알아본다', () => {
  const fresh = rs => D.build({raws: rs}).filter(e => e.wait).map(e => e.g);
  assert.deepEqual(fresh([sale('2026-07-01', 110000, {fee: 2200}), cash('2026-07-02', '신한카드', 50000), cash('2026-07-03', '신한카드', 60000)]), [60000]);
  assert.deepEqual(fresh([sale('2026-06-01', 110000, {month: '2026-06', src: 'm'}), sale('2026-07-01', 110000, {ap: '1'}), cash('2026-07-02', '신한카드', 216000)]), []);
  assert.deepEqual(fresh([sale('2026-07-01', 110000, {ap: '1'}), sale('2026-07-02', 55000, {ap: '2'}), cash('2026-07-03', '신한카드', 162000), sale('2026-07-04', 110000, {ap: '3'}), cash('2026-07-05', '신한카드', 108000)]), []);
});
test('개인 돈으로 뺀 매출의 수수료는 지출로 적지 않고, 카드 이름이 붙은 대출금은 매출이 아니다', () => {
  const s = sale('2026-07-01', 110000, {fee: 2200}); assert.equal(D.build({raws: [s], choices: new Map([[s.id, {own: true}]])}).some(e => e.calc === 'fee'), false);
  const loan = D.build({raws: [cash('2026-07-03', '신한카드 대출금', 3000000)]}); assert.equal(G(loan).out, 0); assert.equal(loan[0].own, true);
});
test('손님에게 받고 같은 날 다른 계좌에서 돌려준 돈은 내 계좌끼리 옮긴 돈으로 보지 않는다', () => {
  const list = D.build({raws: [cash('2026-07-03', '김민수', 110000), cash('2026-07-03', '김민수', -110000, {acct: 'b'})], me: {boss: '박가상'}}); assert.equal(list.length, 2); assert.equal(G(list).out, 10000);
  assert.equal(D.build({raws: [cash('2026-07-03', '박가상', 110000), cash('2026-07-03', '박가상', -110000, {acct: 'b'})], me: {boss: '박가상'}}).length, 1);
});
test('현금영수증만 온 달의 메일 결제는 남고, 상하수도는 세액을 짐작해 빼지 않는다', () => {
  assert.equal(D.build({raws: [buy('2026-07-03', 5000, {cash: true})], mails: [{id: 'm1', date: '2026-07-05', name: '만든소프트', g: 22000}]}).length, 2);
  assert.equal(G(D.build({raws: [buy('2026-07-03', 110000, {name: '서울시 상하수도'})]})).inn, 0);
});
test('저절로 줄인 거래를 셀 때 세금이 그대로인 출금은 빼고, 취소는 반대쪽 답을 센다', () => {
  const rule = new Map([['o:만든곳', {ans: {v: 'biz', from: '2026-01-01'}}], ['s:처음가게', {ans: {v: 'biz', from: '2026-01-01'}}]]), list = D.build({raws: [cash('2026-07-03', '만든곳', -110000), buy('2026-07-03', 110000, {name: '처음가게'}), buy('2026-07-09', -110000, {name: '처음가게', ap: '2'})], rules: rule});
  assert.deepEqual(list.filter(D.byRule).map(e => [e.name, e.g]), [['처음가게', 110000]]);
});
test('네이버페이로 받은 매출은 네이버페이의 입금에만 맞고, 카드사가 적힌 매출은 네이버페이의 입금에 맞지 않는다', () => {
  const fresh = (s, name) => D.build({raws: [sale('2026-07-01', 110000, s), cash('2026-07-03', name, 108000)]}).filter(e => e.wait || (e.raws[0]?.kind === 'bank' && e.io === 'in')).length;
  assert.equal(fresh({via: '모두'}, '네이버파이낸셜'), 1); assert.equal(fresh({via: '모두', card: ''}, '네이버파이낸셜'), 0); assert.equal(fresh({via: '모두'}, '신한카드'), 0);
  assert.equal(fresh({card: '네이버페이'}, '토스페이먼츠'), 1); assert.equal(fresh({card: '네이버페이'}, '네이버파이낸셜'), 0); assert.equal(fresh({via: '네이버페이'}, '네이버파이낸셜'), 0);
});
test('신용카드의 하루 합계와 결제대행의 건별은 같은 날이어도 저마다 센다', () => {
  assert.equal(G(D.build({raws: [sale('2026-07-03', 500000, {sum: true, card: '', src: 'a'}), sale('2026-07-03', 200000, {card: '', via: '대행', src: 'b', ap: '1'})]})).outG, 700000);
});
test('같은 매출이라고 답하신 줄은 물린 짝을 찾거나 입금과 견줄 때 쓰지 않는다', () => {
  const y = sale('2026-05-10', 110000, {src: 'y', ap: '1'}), x = sale('2026-05-10', 110000, {src: 'x', card: ''}), c = sale('2026-06-02', -110000, {src: 'y'}), w = D.build({raws: [y, x, c]}).find(e => e.ask === 'twice');
  const list = D.build({raws: [y, x, c], choices: new Map([[w.id, {ans: {v: 'same', ask: 'twice', to: w.twin}}]])}), off = list.find(e => e.g < 0); assert.equal(off.sale.id, [y, x].find(r => r.id !== w.id).id); assert.equal(off.io, 'in'); assert.equal(list.filter(e => e.io === 'in').reduce((n, e) => n + e.vat, 0), 0);
});
test('현금영수증을 끊은 날에 들어온 입금은 정하시기 전에 다 세고, 같은 매출이면 줄어드는 만큼을 보여 준다', () => {
  const book = D.open({raws: [row('cash', {date: '2026-07-10', g: 110000, ap: '1'}), cash('2026-07-10', '김민수', 110000)]}), list = book.entries, e = list.find(x => x.ask === 'dup'), terms = () => ({kind: 'normal', rate: 40}); assert.deepEqual([e.io, e.open], ['in', true]);
  assert.equal(book.asks(H2, terms).find(a => a.ids.includes(e.id)).save, 10000); assert.equal(book.due(H2, terms) - book.due(H2, terms, book.tryOn([e], 'same')), 10000);
});
test('면세사업자의 7월 세금 납부는 미리 낸 부가세인지 여쭙지 않는다', () => {
  const tax = kinds => D.build({raws: [cash('2026-07-20', '국세 납부', -300000)], kinds}).find(e => e.io === 'tax').ask; assert.equal(tax('simple'), 'tax'); assert.equal(tax('free'), undefined);
});
test('따로 판 것이라고 정하신 입금은 같은 계산서를 새로 여쭙는 입금과 한 갈래로 묶지 않는다', () => {
  const a = bill('io', '2026-07-10', '한빛상사', 110000), one = cash('2026-07-11', '김민수', 110000), two = cash('2026-07-13', '김민수', 110000), list = D.build({raws: [a, one, two], choices: new Map([[one.id, {dup: {v: 'other', ask: 'dup', to: a.id}}]])}), [x, y] = [one, two].map(r => list.find(e => e.id === r.id));
  assert.deepEqual([x.open, y.open, y.twin], [false, true, a.id]); assert.notEqual(x.group, y.group);
});
test('가게 돈이라는 표시만으로 다른 물음을 닫지 않고, 손수 개인 돈이라고 적으신 거래는 같은 갈래의 답에 넣지 않는다', () => {
  const car = buy('2026-07-03', 55000, {name: '만든주유소'}), got = own => D.build({raws: [car], choices: new Map([[car.id, {own}]])}); assert.deepEqual([got(false)[0].ask, got(false)[0].open], ['car', true]); assert.equal(got(true)[0].open, false);
  assert.equal(D.asksOf(got(true), H2, {kind: 'normal', rate: 40}).length, 0); assert.equal(D.asksOf(got(false), H2, {kind: 'normal', rate: 40}).length, 1);
});
test('개인 돈이라고 하신 지출은 홈택스의 공제 표시가 나중에 와서 여쭐 것이 없어져도 개인 돈이다', () => {
  const a = buy('2026-07-10', 110000, {src: 'card', name: '한빛문구점', ap: '1'}), b = buy('2026-07-10', 110000, {src: 'tax', name: '한빛문구점', ap: '1', no: '2223344444', vat: 10000, deduct: 'yes'}), said = new Map([[a.id, {ans: {v: 'own', ask: 'place'}}]]);
  for (const list of [[a, b], [b, a]]) { const e = one(D.build({raws: list, choices: said}), () => true); assert.deepEqual([e.own, e.ded, D.vatOf([e], H2).inn], [true, false, 0]); }
  const rule = D.build({raws: [b], rules: new Map([['s:한빛문구점', {ans: {v: 'own', from: '2026-07-01'}}]])})[0]; assert.deepEqual([rule.own, rule.ded], [true, false], '그곳은 늘 개인 돈이라고 하신 규칙도 같다');
  assert.equal(D.build({raws: [a, b], choices: new Map([[a.id, {ans: {v: 'own', ask: 'place'}, own: false}]])})[0].ded, true, '손수 되돌리신 것이 먼저다');
});
test('같은 결제의 줄이 카드사가 적힌 줄로 바뀌어도 앞에서 정하신 것이 남는다', () => {
  const a = sale('2026-07-10', 110000, {src: 'a', card: '', ap: '1'}), b = sale('2026-07-10', 110000, {src: 'b', ap: '1'}), list = D.build({raws: [a, b], choices: new Map([[a.id, {own: true}]])});
  assert.equal(list.find(e => e.io === 'move').id, a.id); assert.equal(list.find(e => e.id === b.id).own, true); assert.equal(D.vatOf(list, H2).out, 0);
  assert.equal(D.build({raws: [a, b], choices: new Map([[a.id, {own: true}], [b.id, {own: false}]])}).find(e => e.id === b.id).own, false);
});
test('건별의 세액을 다른 파일로 다시 정했으면 달 합계에서도 그 세액을 뺀다', () => {
  const ov = buy('2026-07-10', 110000, {id: 'a', src: 'a', name: 'KT', ap: '1', card: '신한카드'}), tax = buy('2026-07-10', 110000, {id: 'b', src: 'b', name: 'KT', ap: '1', no: '2223344444', vat: 10000, deduct: 'yes'}), month = buy('2026-07-01', 330000, {src: 'c', name: '합계', month: '2026-07', vat: 30000, deduct: 'yes'});
  const list = D.build({raws: [ov, tax, month]}); assert.equal(list.filter(e => e.io === 'out').reduce((n, e) => n + e.vat, 0), 30000);
});
test('세금계산서와 같은 매출이라고 하신 카드 매출을 일부만 물린 것은 수정 세금계산서와 두 번 빼지 않는다', () => {
  const s = sale('2026-07-10', 110000, {ap: '1'}), i = bill('io', '2026-07-10', '한빛상사', 110000), back = sale('2026-07-20', -55000, {ap: '2'}), fix = bill('io', '2026-07-20', '한빛상사', -55000);
  const list = D.build({raws: [s, i, back, fix], choices: new Map([[s.id, {dup: {v: 'same', ask: 'dup', to: i.id}}]])}); assert.equal(D.vatOf(list, H2).out, 5000); assert.equal(list.find(e => e.id === back.id).io, 'move');
  assert.equal(D.vatOf(D.build({raws: [s, back]}), H2).out, 5000, '세는 매출을 물린 것은 그대로 뺀다');
});
test('카드사마다 따로 견주어, 한 카드사가 같다고 다른 카드사까지 같은 매출로 보지 않는다', () => {
  const day = (src, card, g) => sale('2026-07-10', g, {src, card, sum: true, count: 4}), mon = (src, card, g) => sale('2026-07-31', g, {src, card, month: '2026-07'}), live = (...r) => [out(r), D.build({raws: r}).filter(e => e.ask).length];
  assert.deepEqual(live(day('a', '신한카드', 110000), day('a', '삼성카드', 220000), day('b', '신한카드', 110000), day('b', '현대카드', 220000)), [660000, 1]);
  assert.deepEqual(live(day('a', '신한카드', 110000), day('a', '삼성카드', 220000), day('b', '신한카드', 110000), day('b', '삼성카드', 220000)), [660000, 2]);
  assert.deepEqual(live(mon('a', '신한카드', 110000), sale('2026-07-05', 99000, {src: 'b', card: '삼성카드'}), sale('2026-07-06', 11000, {src: 'b', card: ''})), [220000, 1]);
  assert.deepEqual(live(mon('a', '신한카드', 110000), sale('2026-07-05', 110000, {src: 'b', card: ''})), [220000, 1]);
  const spend = (src, card, g) => buy('2026-07-31', g, {src, card, name: card, month: '2026-07', vat: g / 11, deduct: 'yes'}), list = D.build({raws: [spend('a', '신한카드', 110000), spend('a', '삼성카드', 220000), spend('b', '신한카드', 110000), spend('b', '현대카드', 220000)]}); assert.ok(list.filter(e => e.io === 'out').length >= 3);
});
test('끝의 숫자가 다른 두 상호는 다른 곳이고, 은행이 한쪽에만 붙인 번호는 봐준다', () => {
  const pair = (a, b) => D.build({raws: [bill('io', '2026-07-01', a, 110000), cash('2026-07-05', b, 110000)]}); assert.equal(pair('스튜디오101', '스튜디오202').length, 2); assert.equal(pair('스튜디오 101', '스튜디오 202').length, 2);
  assert.equal(pair('스튜디오101', '스튜디오101').length, 1); assert.equal(pair('한빛상사', '한빛상사 0512').length, 1); assert.equal(pair('스튜디오101', '스튜디오101 0512').length, 1);
});
test('투자와 예금, 대출이 든 거래처가 보낸 돈은 묻지 않고 빼지 않는다', () => {
  const inn = name => D.build({raws: [cash('2026-07-05', name, 1100000)]})[0]; for (const n of ['한국투자파트너스', '가상증권', '예금보험공사', '현대출판사', '저축은행중앙회']) assert.deepEqual([inn(n).ask, inn(n).own], ['in', false], n);
  for (const n of ['생활비', '정기예금 만기', '적금해지금', '주택청약종합저축', '내 통장', '신용대출', '본인']) assert.equal(inn(n).own, true, n);
});
test('이번에 미리 낸 것이 아니라고 적힌 부가세는 낼 돈에서 빼지 않는다', () => {
  const tax = (memo, date = '2026-04-20') => { const e = D.build({raws: [cash(date, '국세', -300000, {memo})]})[0]; return e.prepaid ? 'prepaid' : e.ask || ''; };
  assert.deepEqual([tax('2025년 2기 부가세 확정분'), tax('부가세 체납액'), tax('2025년 부가세'), tax('2기 부가세 예정고지'), tax('2026년 1기 부가세 예정고지'), tax('부가세 예정고지'), tax('2기 예정 부가세', '2026-10-25')], ['', '', 'tax', 'tax', 'prepaid', 'prepaid', 'prepaid']);
  for (const memo of ['부가세 추가납부', '추가 부가세', '부가가치세 경정고지', '부가세 독촉', '부가세 수정신고']) assert.equal(tax(memo), '', memo); assert.equal(tax('부가세 예정고지 김수정'), 'prepaid', '이름에 든 「수정」은 고쳐 신고한 것이 아니다');
});
test('면세분이 따로 적힌 달 합계는 차이가 작아도 과세분만 공제 기준에 넣는다', () => {
  const [r] = raws([['카드 매출내역'], ['매출년월', '카드사', '매출금액', '부가세', '면세금액'], ['2026-07', '신한카드', '114000', '10000', '4000']]), v = D.vatOf(D.build({raws: [r]}), H2); assert.deepEqual([r.mix, v.slipG, v.due], [true, 110000, 8570]);
});
test('답 하나가 다른 입금의 짝이나 물린 매출까지 바꾸면 장부를 다시 세워 본 금액을 보인다', () => {
  const redo = r => (es, ans) => { const c = new Map(es.map(e => [e.id, {[D.fieldOf(e)]: ans === undefined ? undefined : {v: ans, ask: e.ask, ...(e.twin ? {to: e.twin} : {})}}])); return D.vatOf(D.build({raws: r, choices: c}), H2).due; };
  const pay = [row('cash', {date: '2026-07-10', g: 110000, ap: '1'}), cash('2026-07-10', '김민수', 110000), cash('2026-07-10', '박가상', 110000)], list = D.build({raws: pay}), q = D.asksOf(list, H2, {kind: 'normal'}, redo(pay)).find(a => a.type === 'in');
  const after = redo(pay)(list.filter(e => q.ids.includes(e.id)), 'own'); assert.equal(q.save, D.vatOf(list, H2).due - after); assert.ok(q.save >= 9000);
  const zero = [sale('2026-07-10', 110000, {ap: '1', zero: true}), sale('2026-07-11', -110000, {ap: '1', vat: -10000}), sale('2026-07-12', 220000, {ap: '2'})], z = D.build({raws: zero}), a = D.asksOf(z, H2, {kind: 'normal'}, redo(zero)).find(x => x.type === 'zero');
  assert.equal(a.save, D.vatOf(z, H2).due - redo(zero)(z.filter(e => a.ids.includes(e.id)), 'free'));
});
test('어느 거래에도 들지 못한 줄은 합친 줄로 세지 않는다', () => {
  const list = D.build({raws: [sale('2026-07-10', 110000)]}); assert.deepEqual(D.tally(list, 2), {total: 2, merged: 0, lost: 1, calc: 0, entries: 1});
});
test('둘을 함께 담은 달 합계와 금액이 다른 결제대행 매출은 혼자 빼지 않고 여쭙는다', () => {
  const all = (g, more) => sale('2026-07-31', g, {src: 'h', card: '', month: '2026-07', via: '모두', ...more}), shop = (g, more) => sale('2026-07-10', g, {src: 'n', card: '', via: '네이버페이', ap: '1', ...more}), card = sale('2026-07-05', 2000000, {src: 'c', ap: '2'});
  const rs = [all(12000000), shop(10000000)], list = D.build({raws: rs}), q = list.filter(e => e.ask === 'twice'); assert.deepEqual([G(list).outG, q.length, q[0].id], [22000000, 1, rs[1].id]);
  assert.deepEqual([out(rs, 'same'), out(rs, 'other'), told(rs, 'other').some(e => e.open)], [12000000, 22000000, false]);
  // 홈택스의 합계면 카드 매출은 묻지 않고 거기에 든 것으로 보고, 결제대행만 여쭙는다
  const tax = [all(12000000, {cover: true}), card, shop(11000000)]; assert.deepEqual([out(tax), D.build({raws: tax}).filter(e => e.ask === 'twice').map(e => e.id), out(tax, 'same')], [23000000, [tax[2].id], 13000000], '카드와 결제대행을 더한 것이 합계보다 많으면 더한 쪽을 센다');
  // 더한 값과 건수가 같아도 여쭙고, 같은 매출이라고 하시면 한 번만 센다
  const even = [all(13000000, {count: 3}), card, shop(5000000), shop(6000000, {ap: '3'})]; assert.deepEqual([out(even), D.build({raws: even}).some(e => e.ask), out(even, 'same')], [26000000, true, 13000000]);
});
test('이름에 비씨나 NH가 든 거래처의 입금은 카드사 입금이 아니고, NHN KCP는 결제대행이다', () => {
  const month = sale('2026-07-31', 5500000, {card: '비씨카드', month: '2026-07'}), got = name => { const l = D.build({raws: [month, cash('2026-08-05', name, 1100000)]}), e = l.find(x => x.raws[0].kind === 'bank'); return e ? e.ask || e.why || (e.wait ? 'wait' : '') : 'in month'; };
  for (const n of ['(주)엠비씨', '(주)에이비씨마트', '케이비씨', '비씨월드제약', 'BC글로벌']) assert.equal(got(n), 'in', n);
  for (const n of ['비씨카드', 'BC0123456', '비씨 0123456', '비씨매출대금', '농협카드']) assert.equal(got(n), 'in month', n);
  assert.equal(got('NHN페이코'), 'wait', '페이코의 정산금은 비씨카드 매출이 아니다'); assert.equal(got('NHN KCP'), 'in month', '어느 카드사인지 모르는 결제대행이다');
  const a = sale('2026-07-10', 110000, {src: 'a', card: '페이코', ap: '1'}), b = sale('2026-07-10', 110000, {src: 'b', card: 'NHN페이코', ap: '1'}); assert.equal(D.build({raws: [a, b]}).filter(e => e.io === 'in').length, 1);
});
test('입금이 맞은 계산서와 같은 매출일 수 있는 영수증에 다른 손님의 입금을 붙이지 않는다', () => {
  const io = bill('io', '2026-07-10', '알파상사', 550000), b1 = cash('2026-07-10', '알파상사', 550000), c = row('cash', {date: '2026-07-10', g: 550000, ap: '1'}), b2 = cash('2026-07-10', '김철수', 550000), rs = [io, b1, c, b2], out = l => D.vatOf(l, H2).outG;
  const list = D.build({raws: rs}), q = list.find(e => e.id === c.id); assert.deepEqual([q.ask, q.twin, list.find(e => e.id === b2.id).ask], ['dup', io.id, 'in']);
  const say = v => D.build({raws: rs, choices: new Map([[c.id, {dup: {v, ask: 'dup', to: io.id}}]])}); assert.equal(out(say('same')), 1100000); assert.equal(say('other').find(e => e.id === b2.id).twin, c.id); assert.equal(out(say('other')), 1650000);
  // 아직 입금을 못 맞춘 계산서면 셋이 한 매출일 수 있어 지금처럼 둔다
  assert.equal(D.build({raws: [io, c, b2]}).find(e => e.id === b2.id).ask, 'dup');
});
test('면세로 판 매출을 일부 물린 것은 세액이 적혀 있지 않으면 세금을 덜지 않고, 카드사 이름을 달리 적어도 짝을 찾는다', () => {
  const l = D.build({raws: [sale('2026-07-10', 100000, {ap: '1', free: true}), sale('2026-07-12', -30000, {ap: '2'})]}); assert.deepEqual([l[1].free, l[1].vat, D.vatOf(l, H2).out], [true, 0, 0]);
  const w = D.build({raws: [sale('2026-07-10', 110000, {src: 'a', ap: '1'}), sale('2026-07-12', -110000, {src: 'b', card: '신한', ap: '2'})]}); assert.equal(w.find(e => e.g < 0).sale?.g, 110000);
});
test('과세와 면세를 함께 산 지출은 세액만큼만 과세로 산 것으로 적는다', () => {
  const r = buy('2026-07-10', 550000, {name: '농협유통 하나로마트', vat: 5000, deduct: 'yes'}), l = D.build({raws: [r]}); assert.deepEqual([l[0].ded, l[0].mix, D.vatOf(l, H2).innG, D.vatOf(l, H2).inn], [true, true, 55000, 5000]);
  const y = D.periodOf('2026-12-19', 'simple'); assert.equal(D.vatOf(D.build({raws: [r], kinds: 'simple'}), y, {kind: 'simple', rate: 30}).inn, 275); assert.equal(D.formRows(l, H2, D.vatOf(l, H2)).find(x => x[0] === '그 밖의 공제매입세액')[1], 50000);
  assert.equal(D.build({raws: [buy('2026-07-10', 110000, {vat: 10000, deduct: 'yes'})]})[0].mix, undefined);
});
test('계좌 종류만 적힌 입금은 개인 돈으로 빼지 않는다', () => {
  const own = (name, memo) => D.build({raws: [cash('2026-07-10', name, 330000, {memo})]})[0].own; for (const m of ['보통예금', '기업자유예금', '저축예금', '예금입금', '예금']) assert.equal(own('입금', m), false, m);
  for (const m of ['정기예금', '예금만기', '예금이자', '적금해지']) assert.equal(own('입금', m), true, m);
});
test('누구의 돈인지만 여쭙던 지출을 가게 돈이라고 적으시면 부가세도 빼 준다', () => {
  const r = buy('2026-07-10', 110000, {name: '처음보는가게', vat: 10000}), one = (c, rules) => D.build({raws: [r], choices: new Map([[r.id, c]]), rules})[0], e = one({own: false}); assert.deepEqual([e.ask, e.open, e.ded, e.why], ['place', false, true, undefined]);
  const set = one({own: false}, new Map([['s:' + e.place, {ans: {v: 'own', from: '2026-01-01'}}]])); assert.deepEqual([set.own, set.ded], [false, true]); assert.equal(one({own: false, cat: '접대'}).ded, false);
});
test('지출을 개인 돈으로 빼는 규칙은 세금을 줄인 것으로 세지 않는다', () => {
  const r = buy('2026-07-10', 110000, {name: '만든문구', vat: 10000, deduct: 'yes'}), l = D.build({raws: [r], rules: new Map([['p:out:' + D.build({raws: [r]})[0].place, {own: {v: true, from: '2026-01-01'}}]])}); assert.equal(l[0].own, true); assert.equal(l.filter(D.byRule).length, 0);
});
test('영세율 매출은 과세 칸과 나눠 적고, 면세사업자의 지원금은 수입 금액에 넣지 않는다', () => {
  const l = D.build({raws: [bill('io', '2026-07-10', '한빛상사', 1100000), bill('io', '2026-07-11', '수출상사', 500000, {vat: 0})]}), rows = D.formRows(l, H2, D.vatOf(l, H2)), at = n => rows.find(x => x[0] === n); assert.deepEqual([at('과세, 세금계산서 발급분'), at('영세율, 세금계산서 발급분'), at('영세율, 기타')], [['과세, 세금계산서 발급분', 1000000, 100000], ['영세율, 세금계산서 발급분', 500000, 0], undefined]);
  const f = D.build({raws: [bill('io', '2026-07-10', '한빛상사', 300000, {vat: 0, free: true}), cash('2026-07-11', '소상공인 지원금', 1000000)], kinds: 'free'}); assert.deepEqual(D.formRows(f, H2, {kind: 'free'}).map(x => x[1]), [300000, 1000000]);
});
test('통장 줄이 붙은 프리랜서 지급도 더한 거래로 센다', () => {
  const send = D.wage(1000000, '2026-07-10').send, l = D.build({raws: [cash('2026-07-10', '박프리', -send)], pays: [{id: 'a', date: '2026-07-10', name: '박프리', pay: 1000000, send}]}); assert.deepEqual([l.length, D.tally(l, 1)], [1, {total: 1, merged: 1, lost: 0, calc: 1, entries: 1}]);
});
test('열흘 뒤에 끊은 현금영수증이 계산서와 같은 매출이라고 하신 답은, 그 계산서의 입금이 나중에 와도 그대로다', () => {
  const io = bill('io', '2026-07-10', '알파상사', 550000), c = row('cash', {date: '2026-07-20', g: 550000, ap: '1'}), b = cash('2026-07-25', '알파상사', 550000), say = new Map([[c.id, {dup: {v: 'same', ask: 'dup', to: io.id}}]]);
  assert.equal(D.build({raws: [io, c]}).find(e => e.id === c.id).ask, 'dup'); for (const rs of [[io, c], [io, c, b]]) { const l = D.build({raws: rs, choices: say}); assert.deepEqual([D.vatOf(l, H2).outG, l.some(e => e.open)], [550000, false]); }
});
test('세금계산서를 물린 것은 같은 곳에서 카드로 산 것의 짝이 아니다', () => {
  const ii = bill('ii', '2026-07-06', '한빛문구점', 110000), back = bill('ii', '2026-07-08', '한빛문구점', -11000), card = buy('2026-07-02', 330000, {name: '한빛문구점', vat: 30000, ap: '3'}), inn = own => D.vatOf(D.build({raws: [ii, back, card], choices: own ? new Map([[card.id, {ans: {v: 'own', ask: 'place'}}]]) : new Map()}), H2).inn; assert.deepEqual([inn(false), inn(true)], [9000, 9000]);
  const l = D.build({raws: [buy('2026-07-05', 220000, {name: '처음가게', ap: '1'}), buy('2026-07-07', -220000, {name: '만든주유소', ap: '1'})]}); assert.equal(l.find(e => e.g < 0).of ?? null, null, '승인번호가 같아도 이름이 전혀 다르면 다른 곳이다');
});
test('다른 날의 매출이 금액이 비슷해도, 카드사 입금은 이틀 앞의 하루치와 맞춘다', () => {
  for (const fee of [undefined, .01]) {
    const s = (d, g) => sale(d, g, {ap: d + g, ...(fee ? {fee: g * fee} : {})}), list = D.build({raws: [s('2026-07-06', 44000), s('2026-07-06', 66000), s('2026-07-07', 112000), cash('2026-07-08', '신한카드', 108900), cash('2026-07-09', '신한카드', 110880)]});
    assert.equal(list.some(e => e.wait), false); assert.equal(G(list).outG, 222000);
  }
  // 적힌 수수료까지 꼭 맞는 매출이 있으면 날짜가 더 멀어도 그것이다
  const far = sale('2026-07-02', 100000, {ap: '1', fee: 1500}), close = sale('2026-07-06', 100000, {ap: '2', fee: 800}), list = D.build({raws: [far, close, cash('2026-07-08', '신한카드', 98500)]});
  assert.deepEqual([far, close].map(x => list.find(e => e.id === x.id).got), [98500, undefined]);
});
test('입금 전에 일부를 취소하면 수수료도 그만큼 줄어, 들어온 돈을 새 매출로 세지 않는다', () => {
  const list = D.build({raws: [sale('2026-07-06', 110000, {ap: '1', fee: 1100}), sale('2026-07-07', -55000, {ap: '1'}), cash('2026-07-08', '신한카드', 54450)]});
  assert.equal(list.some(e => e.wait), false); assert.equal(G(list).outG, 55000); assert.equal(list.find(e => e.got).got, 54450);
});
test('같은 매출이라고 답하신 입금은, 이름이 꼭 맞는 계산서가 나중에 와도 그대로 묶여 있다', () => {
  const a = bill('io', '2026-07-10', '한빛상사', 110000), b = bill('io', '2026-07-11', '김민수', 110000), paid = cash('2026-07-12', '김민수', 110000), say = new Map([[paid.id, {dup: {v: 'same', ask: 'dup', to: a.id}}]]);
  const list = D.build({raws: [a, b, paid], choices: say}), e = list.find(x => x.id === paid.id); assert.deepEqual([e.io, e.twin, e.pick], ['move', a.id, 'same']); assert.equal(G(list).outG, 220000);
  // 그 계산서가 없어졌으면 이름이 맞는 계산서의 입금이다
  assert.equal(D.build({raws: [b, paid], choices: say}).length, 1);
});
test('같은 날 낸 다른 세금은 하나씩 여쭙는다', () => {
  const vat = cash('2026-04-20', '국세', -330000), other = cash('2026-04-20', '국세', -50000), p = D.periodOf('2026-04-20', 'normal'), asks = D.asksOf(D.build({raws: [vat, other, sale('2026-04-01', 11000000)]}), p, {});
  assert.deepEqual(asks.filter(q => q.type === 'tax').map(q => [q.n, q.sum, q.save]), [[1, 330000, 330000], [1, 50000, 50000]]);
});
test('사장님과 이름이 같은 분의 입금은 여쭙고, 내 다른 계좌에서 같은 날 나온 것이면 내 돈이다', () => {
  const came = cash('2026-07-03', '김민수', 110000), me = {boss: '김민수'}, e = one(D.build({raws: [came], me}), () => true); assert.deepEqual([e.ask, e.open, e.own, e.vat], ['in', true, false, 10000]);
  assert.equal(D.build({raws: [came, cash('2026-07-03', '국민은행', -110000, {acct: 'b'})], me}).every(e => e.own), true);
  assert.equal(D.build({raws: [cash('2026-07-03', '김민수', -110000)], me})[0].own, true);
});
test('물린 것이 더 많은 달의 합계도 건별로 이미 적은 만큼은 두 번 빼지 않는다', () => {
  const list = D.build({raws: [buy('2026-05-10', 110000, {ap: '1'}), buy('2026-06-02', -110000, {ap: '1'}), buy('2026-06-30', -110000, {month: '2026-06', src: 'm'})]}); assert.equal(D.live(list).reduce((n, e) => n + e.g, 0), 0);
  const part = D.build({raws: [buy('2026-06-02', -110000, {ap: '1'}), buy('2026-06-30', -330000, {month: '2026-06', src: 'm'})]}); assert.deepEqual(D.live(part).map(e => e.g).sort((a, b) => a - b), [-220000, -110000]);
});
test('취소는 그 시각보다 뒤에 결제한 것의 짝이 되지 않는다', () => {
  const [first, back, later] = [['09:00', 33000], ['10:00', -33000], ['17:00', 33000]].map(([time, g]) => buy('2026-07-03', g, {time, name: '처음보는가게'}));
  const list = D.build({raws: [first, back, later], choices: new Map([[first.id, {own: true}], [later.id, {ans: {v: 'biz', ask: 'place'}}]])}); assert.equal(list.find(e => e.id === back.id).of.id, first.id); assert.equal(G(list).inn, 3000);
  const s = [['09:00', 33000], ['10:00', -33000], ['17:00', 33000]].map(([time, g]) => sale('2026-07-03', g, {time})); assert.equal(D.build({raws: s}).find(e => e.g < 0).sale.id, s[0].id);
});
test('결제 메일은 이름이 다른 세금계산서에 붙이지 않는다', () => {
  const mails = [{id: 'm1', date: '2026-07-05', name: '만든소프트', g: 11000}], n = (...raws) => D.build({raws, mails}).length;
  assert.deepEqual([n(bill('ii', '2026-07-05', '만든인쇄소', 11000)), n(bill('ii', '2026-07-05', '만든소프트', 11000)), n(buy('2026-07-05', 11000, {name: 'MADE*SOFT'}))], [2, 1, 1]);
});
test('세액이 0원인 세금계산서는 면세라고 적지 않는다', () => {
  assert.deepEqual([{vat: 0}, {vat: 0, free: true}].map(more => D.build({raws: [bill('ii', '2026-07-05', '만든무역', 110000, more)]})[0].why), ['부가세 0원', '면세']);
});
test('면세로 판 것이라고 하신 답은 같은 매출인지 새로 여쭙는 동안에도 그대로 쓴다', () => {
  const s = sale('2026-07-12', 110000, {ap: '4', zero: true}), io = bill('io', '2026-07-10', '한빛상사', 110000), say = new Map([[s.id, {zero: {v: 'free', ask: 'zero'}}]]), e = D.build({raws: [s, io], choices: say}).find(x => x.id === s.id); assert.deepEqual([e.ask, e.open, e.free, e.vat], ['dup', true, true, 0]);
});
test('무작위 장부에서도 줄이 사라지지 않고, 파일을 넣는 차례가 달라도 같고, 보이는 절세액이 실제와 같고, 정하시기 전의 세금이 가장 많다', () => {
  for (let s = 1; s <= 400; s++) {
    let a = s; const r = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, pick = l => l[Math.floor(r() * l.length)];
    const rs = Array.from({length: 2 + Math.floor(r() * 7)}, (_, i) => {
      const kind = pick(['card', 'card', 'cash', 'bank', 'bank', 'io', 'ii', 'biz', 'biz']), g = pick([11000, 110000, 110000, 220000, 330000]) * (r() < .18 ? -1 : 1), x = {kind, id: kind + i, src: pick(['a', 'b']), date: '2026-07-' + String(1 + Math.floor(r() * 12)).padStart(2, '0'), time: '', name: '', ap: r() < .6 ? String(1 + Math.floor(r() * 4)) : '', g};
      const month = r() < .12 ? {month: '2026-07', date: '2026-07-31', ap: ''} : {};
      if (kind === 'card') return {...x, card: pick(['신한카드', '삼성카드', '', '네이버페이']), ...(r() < .2 ? {zero: true} : {}), ...(r() < .15 ? {free: true} : {}), ...(r() < .2 ? {via: pick(['대행', '모두', '네이버페이'])} : {}), ...month};
      if (kind === 'biz') return {...x, name: pick(['한빛문구점', '만든카페', '만든주유소', '처음가게']), card: pick(['신한카드', '']), ...(r() < .4 ? {deduct: pick(['yes', 'no'])} : {}), ...(r() < .5 ? {vat: Math.round(g / 11)} : {}), ...month};
      if (kind === 'bank') return {...x, name: pick(['알파상사', '김철수', '신한카드', '네이버파이낸셜', '입금', '알파상사 0512', '국세', '처음가게']), g: Math.abs(g), dir: r() < .6 ? 'in' : 'out', acct: pick(['1', '2']), memo: r() < .15 ? '보통예금' : ''};
      return kind === 'cash' ? x : {...x, name: pick(['알파상사', '김철수', '박영희', '한빛문구점']), vat: Math.round(g / 11), ap: 'b' + i, no: '1112233333'};
    });
    const build = (choices, list = rs) => D.build({raws: list, choices}), due = (...v) => D.vatOf(build(...v), H2).due; let choices = new Map();
    const put = (es, v) => { const c = new Map(choices); for (const e of es) c.set(e.id, {...c.get(e.id), [D.fieldOf(e)]: v && {v, ask: e.ask, ...(e.twin ? {to: e.twin} : {})}}); return c; };
    for (let step = 0; step < 3; step++) {
      const list = build(choices), was = due(choices), at = `${s}번째 장부의 ${step}째 답`; assert.equal(D.tally(list, rs.length).lost, 0, at); assert.equal(due(choices, [...rs].sort(() => r() - .5)), was, at + ' 뒤 차례');
      const asks = D.asksOf(list, H2, {kind: 'normal'}, (es, v) => due(put(es, v))); if (!asks.length) break;
      for (const q of asks) {
        const es = list.filter(e => q.ids.includes(e.id)), none = due(put(es));
        assert.equal(q.save, Math.max(0, none - due(put(es, q.good))), at + ' ' + q.title);
        // 과세로 판 것을 물린 줄은 정하시기 전에도 처음 판 것을 따라간다
        if (!es.some(e => e.sale)) for (const v of [q.a[0], q.b[0]]) assert.ok(due(put(es, v)) <= none, `${at} ${q.title} ${v}`);
      }
      const q = pick(asks); choices = put(list.filter(e => q.ids.includes(e.id)), pick([q.a[0], q.b[0]]));
    }
  }
});
test('사장님 이름이 통째로 적힌 것만 내 계좌끼리로 보고, 남의 이름이 적힌 상대와는 묶지 않는다', () => {
  const two = (a, b, me = {boss: '이진', name: ''}) => D.build({me, raws: [row('bank', {date: '2026-07-10', dir: 'out', name: a, g: 1000000, acct: '1'}), row('bank', {date: '2026-07-10', dir: 'in', name: b, g: 1000000, acct: '2'})]}).some(e => e.name === '내 계좌끼리 옮긴 돈');
  for (const [a, b] of [['이진', '국민은행'], ['이진(이체)', '이진'], ['인터넷이체', '모바일이진'], ['본인', '타행이체']]) assert.equal(two(a, b), true, a + '와 ' + b);
  for (const [a, b] of [['이진영', '국민은행'], ['국민은행', '이진영'], ['이진', '이영희(입금)'], ['본인부담금', '국민은행'], ['국민은행', '본인부담금']]) assert.equal(two(a, b), false, a + '와 ' + b);
  assert.equal(two('이창구', '신한은행', {boss: '이창구', name: ''}), true, '은행이 쓰는 말이 든 이름');
});
test('이름이 비슷한 다른 곳, 다른 갈래와 섞지 않는다', () => {
  const buyAt = name => D.build({raws: [buy('2026-07-10', 110000, {name})]})[0].cat; assert.deepEqual(['등심돈가스', '평택시청', '평택택시', '서울도시가스'].map(buyAt), ['식사', '그 밖에', '교통', '전기와 수도']);
  const paid = name => D.build({raws: [buy('2026-07-10', 110000, {name: '이마트24 역삼점'}), buy('2026-07-10', 110000, {name: '이마트 역삼점'}), cash('2026-07-10', name, -110000)]}).find(e => e.raws.length > 1)?.raws[0].name; assert.equal(paid('이마트24 역삼점'), '이마트24 역삼점'); assert.equal(paid('이마트 역삼점'), '이마트 역삼점');
  // 카드사 이름이 적힌 정산대금은 그 카드사의 매출에만 맞춘다
  const list = D.build({raws: [sale('2026-07-08', 1000000, {card: '신한카드', ap: '1'}), sale('2026-07-08', 1000000, {card: '삼성카드', ap: '2'}), cash('2026-07-10', '삼성카드정산대금', 980000)]}); assert.equal(list.find(e => e.got)?.raws[0].card, '삼성카드');
  // 단말기 수수료는 카드값이 아니라 지출이고, 손님이 낸 반품배송비는 환불이 아니라 여쭐 돈이다
  assert.equal(D.build({raws: [{...cash('2026-07-10', '신한카드', -11000), memo: '단말기 수수료'}]})[0].io, 'out'); assert.equal(D.build({raws: [cash('2026-07-10', '반품배송비', 6000)]})[0].ask, 'in');
});
test('국세청이 끊은 현금영수증은 매출로 세지만 발행 공제에는 넣지 않는다', () => {
  const v = D.vatOf(D.build({raws: [row('cash', {date: '2026-07-10', g: 1100000, ap: 'Z01234567'}), row('cash', {date: '2026-07-11', g: 2200000, ap: 'G12345678'})]}), H2); assert.deepEqual([v.outG, v.slipG, v.credit], [3300000, 2200000, 28600]);
});
test('미리 낸 부가세가 낼 세금보다 많으면 간이과세자도 남는 만큼 알려 준다', () => {
  const p = D.periodOf('2026-12-19', 'simple'), of = g => D.vatOf(D.build({kinds: 'simple', raws: [sale('2026-07-10', g, {ap: '1'}), cash('2026-07-20', '부가세 예정고지', -300000)]}), p, {kind: 'simple', rate: 30});
  assert.deepEqual([of(11000000).due, of(11000000).over], [0, 300000], '4,800만 원에 못 미치면 모두'); const big = of(60000000); assert.equal(big.prepaid, 300000); assert.deepEqual([big.due > 0, big.over], [true, 0]);
});
test('금액만 같고 건수가 다르거나 건수를 모르는 두 합계는 혼자 빼지 않고 여쭙는다', () => {
  const m = (src, count, more) => sale('2026-07-31', 5000000, {src, card: '', month: '2026-07', count, ...more}), q = (...r) => { const l = D.build({raws: r}); return [G(l).outG, l.filter(e => e.ask === 'twice').length]; };
  assert.deepEqual([q(m('a', 31), m('b', 31)), q(m('a', 31), m('b', 0)), q(m('a', 31), m('b', 47))], [[10000000, 1], [10000000, 1], [10000000, 1]]);
  // 두 달을 한 번에 여쭙고, 같은 매출이라고 하시면 달마다 큰 쪽만 센다
  const aug = {date: '2026-08-31', month: '2026-08'}, two = [m('a', 31), m('b', 33), m('a', 20, {...aug, g: 3300000}), m('b', 22, {...aug, g: 3500000})], list = D.build({raws: two}); assert.deepEqual([q(...two), new Set(list.filter(e => e.ask).map(e => e.group)).size, out(two, 'same')], [[16800000, 2], 1, 8500000]);
});
test('따로 온 매출이 둘을 함께 담은 합계보다 크면, 갈래가 하나뿐이어도 여쭙는다', () => {
  const l = D.build({raws: [sale('2026-07-31', 12000000, {src: 'h', card: '', month: '2026-07', via: '모두'}), sale('2026-07-31', 13000000, {src: 'n', month: '2026-07'})]}); assert.deepEqual([G(l).outG, l.filter(e => e.ask === 'twice').length], [25000000, 1]);
});
test('물린 지출은 처음 산 것의 답을 그대로 따르고, 그 사이에 바뀐 규칙으로 정하지 않는다', () => {
  const b = buy('2026-07-10', 110000, {name: '만든주유소', ap: '1'}), c = buy('2026-07-12', -110000, {name: '만든주유소', ap: '1'}), at = (ans, rule) => { const l = D.build({raws: [b, c], choices: new Map([[b.id, {ans: {v: ans, ask: 'car'}}]]), rules: new Map([['car', {ans: {v: rule, from: '2026-07-01'}}]])}); return [G(l).inn, ...l.map(e => e.open)]; };
  for (const [a, r] of [['van', 'sedan'], ['sedan', 'van'], ['van', 'van'], ['sedan', 'sedan']]) assert.deepEqual(at(a, r), [0, false, false], a + ' ' + r);
});
test('나중에 대금을 보낸 계산서에는, 산 날보다 뒤에 정하신 규칙을 쓰지 않는다', () => {
  const bill = row('ii', {date: '2026-06-20', g: 1100000, vat: 100000, supply: 1000000, name: '가나상사', no: '2223344444', ap: 'x1'}), pay = cash('2026-07-15', '가나상사', -1100000), of = from => D.build({raws: [bill, pay], rules: new Map([['o:가나상사', {ans: {v: 'own', from}}]])}).find(e => e.raws.length > 1).own;
  assert.deepEqual([of('2026-07-01'), of('2026-01-01')], [false, true]);
});
test('가까운 계산서와는 따로 판 것이라고 하셨어도 더 먼 날의 계산서는 이어서 여쭙는다', () => {
  const bill = (d, name, ap) => row('io', {date: d, g: 110000, vat: 10000, supply: 100000, name, no: ap, ap}), a = bill('2026-07-11', '가나상사', '1112233333'), b = bill('2026-07-20', '다라상사', '2223344444'), s = sale('2026-07-10', 110000, {ap: '1'}), q = c => D.build({raws: [a, b, s], choices: c}).find(e => e.raws[0].kind === 'card');
  const first = q(new Map()); assert.equal(first.mate, '가나상사'); const next = q(new Map([[s.id, {ans: {v: 'other', ask: 'dup', to: first.twin}}]])); assert.match(next.mate, /다라상사/); assert.equal(next.open, true);
  const both = q(new Map([[s.id, {ans: {v: 'other', ask: 'dup', to: next.twin, not: [first.twin]}}]])); assert.deepEqual([both.pick, both.open], ['other', false], '더 견줄 것이 없으면 하신 답을 그대로 보인다');
});
test('개인 카드의 수수료라고 하신 줄은 가게의 카드 수수료에서 빼지 않는다', () => {
  const s = sale('2026-07-02', 1000000, {ap: '1', fee: 50000}), out = cash('2026-07-20', '신한카드 수수료', -30000), fee = c => D.build({raws: [s, out], choices: c}).filter(e => e.io === 'out' && !e.own).reduce((n, e) => n + e.g, 0);
  assert.equal(fee(new Map()), 50000, '통장에서 따로 빼 간 만큼은 이미 적은 지출이다'); assert.equal(fee(new Map([[out.id, {own: true}]])), 50000);
});
test('카드사를 모르는 매출과 카드사가 적힌 매출은 어느 쪽이 크든 한 번 여쭙고, 같은 매출이면 큰 쪽을 센다', () => {
  const m = (src, card, g) => sale('2026-07-31', g, {src, card, month: '2026-07'}), d = (src, card, ...gs) => gs.map((g, i) => sale('2026-07-1' + i, g, {src, card, ap: src + i})), q = (...r) => { const rs = r.flat(), l = D.build({raws: rs}); return [G(l).outG, new Set(l.filter(e => e.ask === 'twice').map(e => e.group)).size, out(rs, 'same')]; };
  assert.deepEqual(q(m('a', '신한카드', 1000000), d('b', '', 500000, 300000)), [1800000, 1, 1000000], '달 합계와 건별'); assert.deepEqual(q(m('a', '', 800000), m('b', '신한카드', 1000000)), [1800000, 1, 1000000], '달 합계끼리');
  assert.deepEqual(q(m('a', '신한카드', 1000000), d('b', '', 900000, 300000)), [2200000, 1, 1200000]); assert.deepEqual(q(m('a', '', 3000000), d('b', '신한카드', 500000, 300000)), [3800000, 1, 3000000]);
  assert.deepEqual(q(m('a', '신한카드', 700000), m('a', '삼성카드', 300000), d('b', '', 500000, 300000)), [1800000, 1, 1000000]);
});
test('승인번호가 같은 취소부터 짝을 찾고, 남은 매출에 다른 취소를 맞춘다', () => {
  const at = (date, ap, g) => sale(date, g, {ap}), e1 = at('2026-07-09', '11111111', 10000), e2 = at('2026-07-10', '22222222', 10000), c1 = at('2026-07-10', '', -10000), c2 = at('2026-07-12', '22222222', -10000);
  for (const list of [[e1, e2, c1, c2], [e1, e2, c2, c1]]) { const {sale: pairs} = require('../src/solio-tax-sales.cjs').cancels(D.build({raws: list}).filter(e => e.slip)); assert.deepEqual([...pairs].map(([c, s]) => [c.date, s.date]).sort(), [['2026-07-10', '2026-07-09'], ['2026-07-12', '2026-07-10']]); }
});
test('이름의 한 부분만 보고 세금이나 내 돈, 은행이 붙인 말로 보지 않는다', () => {
  const W = require('../src/solio-tax-words.cjs');
  for (const n of ['판매실적금', '한국투자저축', '김용돈', '본인테리어']) assert.equal(W.MINE_IN.test(n), false, n); for (const n of ['정기적금 해지', '주택청약', '적금만기', '생활비']) assert.equal(W.MINE_IN.test(n), true, n);
  for (const [n, c] of [['신용 비씨카드', '비씨'], ['법인 KB카드', '국민'], ['(비씨카드)', '비씨'], ['카드대금 비씨카드', '비씨'], ['삼성카드정산대금', '삼성'], ['NHNKCP', '']]) assert.equal(W.sureCo(n), c, n); assert.equal(W.isCard({name: 'NHNKCP'}), true);
  for (const [n, tax] of [['케이택스세무회계', false], ['종합소득세 체납', true], ['부가세 수정신고', true], ['종합소득세 기한후신고', true], ['알파상사 부가세 추가', false], ['이택스', true], ['서울시이택스', true], ['위택스', true], ['개인지방소득세', true], ['소득세', true], ['근로소득세', true], ['종합소득세 중간예납', true], ['중간예납', true], ['법인세 확정신고', true], ['2026년귀속 종합소득세 중간예납 분납', true], ['종합소득세 가산세', true], ['귀속 만든상사', false], ['소득세무회계', false], ['만든상사 소득세', false], ['법인세무사무소', false]]) assert.equal(W.taxLine({name: n, dir: 'out'}), tax, n);
  assert.equal(W.placeKey('(주)결제선생'), W.placeKey('결제선생')); assert.equal(W.placeKey('결제 만든상회'), '만든상회'); assert.deepEqual(['오토바이퀵', '퀵 배달', '퀵실버', '알바몬', '단말기 관리비', '건물 관리비'].map(n => W.catOf(n)), ['배송', '배송', '', '광고', '수수료', '월세']);
  // 물건이나 서비스의 관리비와 임대료는 건물에 낸 돈이 아니다. 뒤에서 월세의 말로 끝나도 급여의 말이 든 것만 급여다
  for (const [n, room, cat = '월세'] of [['포스 관리비', 0, '장비와 소품'], ['키오스크 임대료', 0, '장비와 소품'], ['복합기 임대료', 0, '장비와 소품'], ['CCTV 4대 임대료', 0, '장비와 소품'], ['장비 임차료', 0, '장비와 소품'], ['홈페이지 관리비', 0, '소프트웨어'], ['인스타 관리비', 0, '광고'], ['차량관리비', 0, '차량'], ['승합차 임대료', 0, '차량'], ['상가 중개수수료', 0, '수수료'], ['상가관리비', 2], ['3월 관리비', 2], ['상가 월세', 1], ['월세 관리비', 3], ['만든빌딩', 1], ['주차장 임대료', 1, '차량'], ['2분기 임대료', 1], ['1/4분기 임대료', 1], ['상반기 임대료', 1], ['1차 임대료', 1], ['장기임대료', 1], ['정기 관리비', 2], ['다가구 임대료', 1], ['정수기 임대료', 0, '장비와 소품'], ['충전기 임대료', 0, '장비와 소품'], ['재단기 임대료', 0, '장비와 소품'], ['세탁기 2대분 임대료', 0, '장비와 소품']]) assert.deepEqual([W.roomOf(n), W.catOf(n)], [room, cat], n);
  // 차를 빌린 값은 어떤 차인지에 따라 부가세를 빼 주는지가 갈린다. 주유비와 함께 여쭙고, 그때까지는 빼지 않는다
  for (const item of ['장기렌트 대여료', '차량 임대료', '제주렌터카']) { const [e] = D.build({raws: raws(F.invoices('ii', [['2026-07-05', 'a-1', '222-33-44444', '만든모빌리티', 500000, 50000, item]]))}); assert.deepEqual([e.cat, e.ask, e.ded], ['차량', 'car', false], item); }
  for (const [n, pay] of [['알바콜', false], ['알바나라', false], ['알바천국', false], ['월급쟁이식당', false], ['알바비', true], ['3월 급여', true], ['김직원월급', true]]) assert.equal(W.WAGE.test(n), pay, n);
  // 이름에 괄호나 기호가 있어도, 통장에 번호가 길게 붙어 있어도 바로 견준다
  for (const [who, say, same] of [['만든(강남)인쇄', '만든(강남)인쇄', true], ['A&B상사', 'A&B상사 잔금', true], ['만든인쇄', '3월 만든인쇄 대금', true], ['만든인쇄', '새만든인쇄', false], ['만든인쇄', '만든인쇄' + '1'.repeat(60) + '홍길동', false], ['만든식자재유통', '만든식자재', true], ['만든식자재유통', '만든식', false]]) assert.equal(W.called(who, say), same, who + ' ' + say.slice(0, 20));
  // 두 글자 상호는 은행이 붙인 적요나 무슨 돈인지 적은 말과 나란히 있을 때 그 이름이다. 앞머리만 같은 다른 회사나, 적요에 흔한 은행 이름은 아니다
  for (const [who, say, same] of [...['새론', '새론 인터넷뱅킹', '(주)새론 모바일', '새론 잔금 타행이체', '3월 새론 계약금', '새론잔금 이체', '새론 만든은행', '새론 강남점', '새론 1차', '제1차 새론', '새론1차분', '주)새론', '（주）새론', '김영희(새론)', '새론\t10월 제품 촬영', '10월 제품 촬영\t새론', '새론 촬영대금', '새론 촬영 잔금 이체', '새론 제품촬영비', '새론 영상수정비', '새론 거래대금', '새론 부가세포함', '새론 자문료', '기업 새론', '새론 보정비', '새론 재단비', '새론 시설비', '새론 출장비', '새론 원단비', '새론 대관료', '새론 강의료', '새론 재료비', '새론 제과재료대금', '새론 출연료', '새론 예약금', '새론 앨범잔금', '새론 홍보영상대금', '새론 배송비별도'].map(say => ['새론 주식회사', say, true]), ...['새론 생명 이체', '새론생명 이체', '김새론 이체', '새론기획 이체', '김영희 새론', '새론 산업\t10월', '새론디자인\t새론기획', '새론 왕갈비', '새론 전기설비', '새론 자동차정비', '새론 중장비', '새론 기업', '새론 의료', '새론 음료', '새론 베이비', '새론 소방설비', '새론 식재료', '새론 건축재료', '새론 미술재료', '새론 산업연료', '새론 왕갈비대금', '새론 전기설비잔금', '새론 산업계약금', '새론 기획잔금', '새론 24시마트대금', '새론 자동차정비대금', '새론 생명보험료'].map(say => ['새론 주식회사', say, false]), ['（주）만든상사', '만든상사 잔금', true], ['주식회사 하나', '하나', true], ['주식회사 하나', '하나 인터넷뱅킹', false], ['주식회사 하나', '김영희 하나', false]]) assert.deepEqual([W.called(who, say), W.near(who, say, true)], [same, same], who + ' ' + say.slice(0, 20));
  for (const [say, none] of [['월세', true], ['3월 월세', true], ['2층 상가 임대료', true], ['사무실 월세 입금', true], ['분기 임대료', true], ['3개월분 월세', true], ['선월세', true], ['월세와 관리비', true], ['월세(부가세포함)', true], ['B1 사업장 월세', true], ['선우진 월세', false], ['김창고 월세', false], ['만든빌딩 월세', false], ['1'.repeat(60) + '홍길동', false]]) assert.equal(W.nameless(say), none, say.slice(0, 20));
});
test('세금 줄에 적힌 해와 기, 이름에 적힌 때를 읽는다', () => {
  const W = require('../src/solio-tax-words.cjs'), read = s => { const {own, years, half} = W.taxTold(s); return [years.join('+'), half, own]; };
  for (const [s, years, half, own = false] of [['부가세 2026년 7월 1기확정', '2026', '1'], ['부가세 26-1기', '2026', '1'], ['부가세 26 1기', '2026', '1'], ['부가세 2026.07 1기확정', '2026', '1'], ['부가세 26.07 1기', '', '1'], ['부가세 07/25 1기확정', '', '1'], ['부가세 7월 25 1기', '', '1'], ['종합소득세 202505', '2025', ''], ['종합소득세 20250531', '2025', ''], ['2025년 귀속 종합소득세 2026년 납부', '2025', '', true], ['25귀속 종소세', '2025', '', true], ['부가세', '', '']]) assert.deepEqual(read(s), [years, half, own], s);
  for (const [s, odd] of [['부가세수정신고', true], ['2기경정', true], ['종소세 독촉 납부', true], ['가산금', true], ['부가세 기한 후 신고', true], ['부가세 예정고지', false], ['국세 미납분', true], ['국세 연체료', true], ['부가세가산분', true], ['부가세 가산분식', false], ['중간예납추가납부', true], ['국세 김수정', false], ['국세 가산디지털점', false], ['국세 추징금', true], ['소득세 수시고지', true], ['부가세 결정고지', true], ['종소세 결정분', true]]) assert.equal(W.ODD_TAX.test(s), odd, s);
  for (const [s, to] of [['3월 월세', '월세'], ['월세3월분', '월세'], ['26년3월월세', '월세'], ['2603월세', '월세'], ['25.11 월세', '월세'], ['11/25 월세', '월세'], ['월세 2511', '월세'], ['202511 임대료', '임대료'], ['2101호 임대료', '2101호 임대료'], ['21기획', '21기획'], ['2차전지상사', '2차전지상사'], ['만든빌딩 3월', '만든빌딩'], ['스튜디오 301호', '스튜디오 301호'], ['365손해보험', '365손해보험'], ['1004마트', '1004마트'], ['0325월세', '월세'], ['0425 월세', '월세'], ['1225임대료', '임대료'], ['03-25 월세', '월세'], ['월세0325', '월세'], ['1004호 월세', '1004호 월세'], ['만든로 21-3번지', '만든로 21-3번지']]) assert.equal(W.undated(s), to, s);
});
test('면세분이 따로 적힌 줄은 과세분을 적힌 금액 그대로 센다', () => {
  const t = (head, ...rows) => [['카드 매출내역'], head, ...rows], day = ['매출일자', '카드사', '거래금액', '면세금액', '부가세', '거래구분'], v = (...tables) => { const list = made(tables), x = G(list); return [x.slipG, x.credit, x.due]; };
  assert.deepEqual(v(t(day, ['2026-07-02', '신한카드', '20000', '10000', '909', '승인'])), [10000, 130, 770], '세액에서 되짚은 9,999원이 아니다');
  assert.deepEqual(v(t(day, ['2026-07-02', '신한카드', '20000', '10000', '909', '승인'], ['2026-07-03', '신한카드', '20000', '10000', '909', '취소'])), [0, 0, 0], '물리면 똑같이 덜어 낸다');
  assert.deepEqual(v(t(day, ['2026-07-02', '신한카드', '20000', '10000', '909', '승인'], ['2026-07-03', '신한카드', '20000', '', '', '취소'])), [0, 0, 0], '물린 줄에 나눠 적혀 있지 않으면 처음 판 것을 따른다');
  assert.deepEqual(v(t(day, ['2026-07-02', '신한카드', '21000', '10000', '909', '승인'])), [9999, 129, 780], '세액과 맞지 않는 돈이 섞였으면 세액을 따른다');
  const month = ['매출년월', '카드사', '매출금액', '면세금액', '부가세'], two = [['2026-07', '신한카드', '20000', '10000', '909'], ['2026-07', '신한카드', '10000', '0', '909']]; assert.equal(v(t(month, ...two))[0], 20000); assert.equal(v(t(month, ...two.reverse()))[0], 20000, '차례가 바뀌어도 같다');
  const plain = [['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액'], ['2026-07-02', '신한카드', '30000001', '20000']], split = [['매출내역'], ['매출일자', '승인번호', '카드종류', '거래금액', '면세금액', '부가세'], ['2026-07-03', '30000001', '신한카드', '20000', '10000', '909']];
  assert.equal(v(plain, split)[0], 10000, '다른 파일에만 적힌 면세분도 살린다'); assert.equal(v(split, plain)[0], 10000);
});
/* ── 12-22 다시 지은 판의 검수에서 고친 것 ── */
test('이미 답하신 「같은 매출」을 바꾸면 같은 증빙에 견준 것만 함께 바뀐다', () => {
  const at = (id, date, name, g) => cash(date, name, g, {id}), slip = (date, g, ap) => row('cash', {date, g, ap, id: 'c' + ap}), rows = [at('a1', '2026-12-01', '박가상', 110000), at('a2', '2026-12-08', '박가상', 220000), slip('2026-12-02', 110000, '1'), slip('2026-12-09', 220000, '2'), at('b1', '2026-12-02', '이가상', 110000), at('b2', '2026-12-09', '이가상', 220000)];
  const first = D.build({raws: rows}).filter(e => e.ask === 'dup'), list = D.build({raws: rows, choices: new Map(first.map(e => [e.id, {dup: {v: 'same', ask: 'dup', to: e.twin}}]))}), one = list.find(e => e.id === 'a1'), bag = list.filter(e => e.group === one.group && D.asking(e));
  assert.equal(bag.length, 2); assert.deepEqual(D.reachIn(bag)(one).map(e => e.id), ['a1']);
});
test('이미 같은 매출이라고 답하신 현금영수증은, 그 계산서에 다른 입금이 붙은 뒤에 또 다른 입금까지 줄이지 않는다', () => {
  const slip = row('cash', {date: '2026-12-03', g: 110000, ap: '1', id: 'c1'}), paper = {...bill('io', '2026-12-03', '만든상사', 110000), id: 'i1'}, kim = cash('2026-12-01', '박가상', 110000, {id: 'a1'}), owner = cash('2026-12-05', '만든상사', 110000, {id: 'b1'});
  const choices = new Map([['a1', {dup: {v: 'same', ask: 'dup', to: 'c1'}}], ['c1', {dup: {v: 'same', ask: 'dup', to: 'i1'}}]]); assert.equal(G(D.build({raws: [kim, slip, paper], choices})).out, 10000); assert.equal(G(D.build({raws: [kim, slip, paper, owner], choices})).out, 20000);
});
test('물린 지출은 그 사이에 생긴 같은 곳의 규칙이 아니라 처음 산 것을 따른다', () => {
  const a = buy('2026-12-01', 110000, {vat: 10000, deduct: 'yes', ap: '9'}), c = buy('2026-12-10', -110000, {vat: -10000, deduct: 'yes', ap: '9'}), rules = new Map([['p:out:' + D.placeKey('만든상회'), {own: {v: true, from: '2026-12-05'}}]]), list = D.build({raws: [a, c], rules});
  assert.deepEqual(list.map(e => [e.own, e.ded]), [[false, true], [false, true]]); assert.equal(G(list).inn, 0);
});
test('카드사 입금은 뒤에 올 입금의 짝까지 남겨 두고, 들어온 날 물린 매출도 이미 들어온 것으로 본다', () => {
  const wait = (...raws) => { const list = D.build({raws}); return [list.filter(e => e.wait).length, list.filter(e => e.io === 'in' && e.g > 0).length]; };
  assert.deepEqual(wait(sale('2026-12-07', 108000), sale('2026-12-08', 110000), cash('2026-12-10', '신한카드', 106920), cash('2026-12-11', '신한카드', 108900)), [0, 2]);
  assert.deepEqual(wait(sale('2026-12-07', 110000, {ap: '7', fee: 1100}), sale('2026-12-09', -110000, {ap: '7'}), cash('2026-12-09', '신한카드', 108900)), [0, 1]);
  assert.deepEqual(wait(sale('2026-12-07', 110000, {ap: '7'}), sale('2026-12-08', -110000, {ap: '7'}), cash('2026-12-09', '신한카드', 108900)), [1, 2], '들어오기 전날 물린 것은 들어올 돈이 아니다');
});
test('정답을 아는 카드 매출과 입금 삼백 가게에서 없는 매출을 지어내지 않고, 자료에서 빠진 매출은 놓치지 않는다', () => {
  const add = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10), price = [33000, 55000, 108000, 110000, 121000, 150000, 220000];
  const run = (mode, shops) => { let off = 0; for (let s = 1; s <= shops; s++) {
    let h = s * 2654435761 >>> 0, lost = 0; const r = n => { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h % n; }, lag = 1 + r(3), rate = 5 + r(18), rows = [];
    for (let i = 0, n = 6 + r(12); i < n; i++) {
      const d = add('2026-11-02', r(24)), g = price[r(price.length)], ap = String(1000 + i), pay = add(d, lag); let left = g;
      if (mode === 'lost' && r(8) === 0) lost++; else rows.push(sale(d, g, {ap, id: 's' + i}));
      if (mode === 'undo' && r(4) === 0) { const cut = r(2) ? g : Math.floor(g / 2000) * 1000, on = add(d, r(lag + 3)); rows.push(sale(on, -cut, {ap, id: 'c' + i})); if (on < pay) left -= cut; }
      if (left) rows.push(cash(pay, '신한카드', left - Math.floor(left * rate / 1000), {id: 'b' + i}));
    }
    off += Math.abs(D.build({raws: rows}).filter(e => e.wait).length - lost);
  } return off; };
  // 같은 금액이 줄줄이 이어진 드문 가게에서만 한둘이 남는다
  assert.deepEqual(['each', 'undo', 'lost'].map(m => run(m, 100) <= 2), [true, true, true]);
});
test('취소 줄에 적힌 과세분은 처음 판 것의 과세분으로 덮지 않는다', () => {
  const list = D.build({raws: [sale('2026-12-07', 22000, {ap: '7', vat: 1000, mix: true, taxed: 11004}), sale('2026-12-09', -15000, {ap: '7', vat: -1000, mix: true, taxed: -11000})]}); assert.equal(G(list).slipG, 4);
});
test('물음의 표에는 금액과 세액이 들어 있어, 그 사이 금액이 고쳐졌으면 옛 화면의 답을 받지 않는다', () => {
  const mark = more => D.markOf(D.build({raws: [buy('2026-12-01', 110000, {name: '처음가게', id: 'x', ap: '1', ...more})]})); assert.notEqual(mark({}), mark({g: 121000})); assert.notEqual(mark({vat: 10000}), mark({vat: 9000})); assert.equal(mark({}), mark({}));
});
const H1 = D.periodOf('2026-05-19', 'normal'), pick = o => ({choices: new Map(Object.entries(o))}), built = (list, more = {}) => D.build({raws: list, ...more}), sizes = list => list.map(e => e.raws.map(r => r.kind + r.g).join('+')).sort();
test('다 취소한 계산서에는 그 뒤의 카드와 입금, 출금을 붙이지 않고, 일부만 취소했으면 남은 금액과 맞춘다', () => {
  const pair = (kind, back) => [bill(kind, '2026-01-10', '만든상사', 110000), bill(kind, '2026-01-11', '만든상사', -back)];
  const card = built([...pair('ii', 110000), buy('2026-02-10', 110000, {name: '만든상사', vat: 10000, deduct: 'yes'})]); assert.equal(G(card, H1).inn, 10000); assert.equal(card.filter(e => e.raws.length > 1).length, 0);
  const got = built([...pair('io', 110000), cash('2026-02-10', '만든상사', 110000)]); assert.equal(G(got, H1).out, 10000, '뒤에 온 돈은 새 매출로 여쭙는다'); assert.equal(got.filter(D.asking).length, 1);
  assert.equal(built([...pair('ii', 110000), cash('2026-02-10', '만든상사', -110000)]).filter(e => e.raws.length > 1).length, 0);
  assert.deepEqual(sizes(built([...pair('ii', 33000), buy('2026-01-20', 77000, {name: '만든상사', vat: 7000, deduct: 'yes'})])), ['ii-33000', 'ii110000+biz77000']);
  assert.deepEqual(sizes(built([...pair('io', 33000), cash('2026-01-20', '만든상사', 77000)])), ['io-33000', 'io110000+bank77000']);
});
test('지출의 달 합계가 건별보다 적으면 그 까닭을 적고, 취소가 더 많은 달의 남은 세액은 부호를 지킨다', () => {
  const month = (g, vat) => buy('2026-02-28', g, {name: '', month: '2026-02', src: 'm', deduct: 'yes', vat}), a = built([month(-220000, -20000), buy('2026-02-10', -110000, {vat: -10000, deduct: 'yes'})]); assert.equal(G(a, H1).inn, -20000);
  const less = built([month(55000, 5000), buy('2026-02-10', 110000, {vat: 10000, deduct: 'yes', card: '신한카드'})]); assert.equal(G(less, H1).inn, 10000); assert.ok(less.some(e => e.why === '건별로 이미 적은 지출'));
  assert.equal(G(built([month(220000, 10000), bill('ii', '2026-02-10', '만든상사', 110000, {vat: 0, free: true}), buy('2026-02-10', 110000, {name: '만든상사'})]), H1).inn, 10000, '면세 계산서와 짝지은 카드에 세액이 없으면 계산서의 세액으로 본다');
});
test('현금영수증으로 산 것을 이름이 다른 가게의 메일 결제와 잇지 않는다', () => {
  const list = built([buy('2026-02-10', 22000, {name: '만든문구', cash: true, vat: 2000, deduct: 'yes'})], {mails: [{id: 'm1', date: '2026-02-11', name: 'Example Software', g: 22000}]}); assert.equal(list.length, 2);
});
test('개인 돈으로 뺀 매출 계산서를 물린 것도 함께 뺀다', () => {
  const a = {...bill('io', '2026-01-10', '만든상사', 110000), id: 'a'}, b = {...bill('io', '2026-07-11', '만든상사', -110000), id: 'b'}, list = built([a, b], pick({a: {own: true}})); assert.deepEqual([G(list, H1).out, G(list).out], [0, 0]);
});
test('물린 매출은 따로 답하셨어도 낸 부가세보다 많이 덜지 않는다', () => {
  const two = (more, a = {}) => [sale('2026-06-29', 110000, {ap: '5', id: 's', ...more}), sale('2026-07-02', -110000, {ap: '5', id: 'c', zero: true})].map(r => (r.id === 's' ? {...r, ...a} : r)), out = (list, o) => { const l = built(list, pick(o)); return [G(l, H1).out, G(l).out]; };
  assert.deepEqual(out(two({vat: 3000, mix: true}), {c: {zero: {v: 'vat', ask: 'zero'}}}), [3000, -3000]); assert.deepEqual(out(two({zero: true}), {s: {zero: {v: 'free', ask: 'zero'}}, c: {zero: {v: 'vat', ask: 'zero'}}}), [0, 0]);
});
test('물린 지출은 기간이 달라도, 통장으로 돌아온 돈에 매출이 아니라고 하셨어도 처음 산 것을 따른다', () => {
  const paid = [buy('2026-02-03', 55000, {id: 'e1', ap: '5', vat: 5000, deduct: 'yes'}), buy('2026-02-07', -55000, {id: 'e2', ap: '5', vat: -5000, deduct: 'yes'})], back = cash('2026-02-08', '만든상회', 55000, {id: 'b', memo: '승인취소'}); for (const [rows, inn] of [[paid, 0], [[paid[1]], -5000]]) assert.equal(G(built([back, ...rows], pick({b: {ans: {v: 'own', ask: 'in'}}})), H1).inn, inn);
  const far = [buy('2026-06-29', 110000, {id: 'e1', name: '쿠팡', ap: '5'}), buy('2026-07-02', -110000, {id: 'e2', name: '쿠팡', ap: '5'})], open = built(far); assert.deepEqual(open.map(e => D.asking(e)), [true, false], '처음 산 것 하나만 여쭙는다');
  const said = built(far, pick({e1: {ans: {v: 'biz', ask: 'shop'}}, e2: {ans: {v: 'own', ask: 'shop'}}})); assert.deepEqual([G(said, H1).inn, G(said).inn], [10000, -10000]);
  const mine = built(far, pick({e1: {ans: {v: 'biz', ask: 'shop'}}, e2: {own: true}})); assert.deepEqual([G(mine, H1).inn, G(mine).inn], [10000, 0], '손수 개인 돈이라고 적으신 줄만 그대로 둔다');
});
test('같은 매출이라고 하신 줄에도 개인 돈이라는 표시가 남아, 세무사님께 드릴 원본에서 가려진다', () => {
  const e = one(built([{...bill('io', '2026-02-02', '만든상사', 110000), id: 'i'}, sale('2026-02-03', 110000, {id: 's', ap: '5'})], pick({s: {dup: {v: 'same', ask: 'dup', to: 'i'}, own: true}})), x => x.id === 's'); assert.deepEqual([e.io, e.own], ['move', true]);
});
test('대표자 이름을 나중에 알아도 이미 하신 「같은 매출」이라는 답은 풀리지 않고, 지원금은 현금영수증의 짝이 되지 않는다', () => {
  const rows = [{...bill('io', '2026-02-02', '만든상사', 110000), id: 'i'}, cash('2026-02-04', '홍가상', 110000, {id: 'b'})], said = pick({b: {dup: {v: 'same', ask: 'dup', to: 'i'}}}); for (const me of [{}, {boss: '홍가상'}]) assert.equal(one(built(rows, {...said, me}), e => e.id === 'b').io, 'move');
  const aid = built([row('cash', {date: '2026-02-02', g: 110000, ap: '1', id: 'c'}), cash('2026-02-02', '소상공인지원금', 110000, {id: 'b1'}), cash('2026-02-05', '박가상', 110000, {id: 'b2'})]); assert.equal(one(aid, e => e.id === 'b2').ask, 'dup'); assert.equal(one(aid, e => e.id === 'b1').cat, '지원금');
});
test('매장이 다르게 적힌 두 표의 합계는 저마다 세고, 금액만 같은 합계와 건별은 여쭙는다', () => {
  const a = [['카드 매출내역'], ['매출년월', '가맹점번호', '카드사', '매출건수', '매출액'], ['2026-05', '11110000', '신한카드', '1', '55000']], b = [['카드 매출내역'], ['매출년월', '카드사', '가맹점번호', '매출건수', '매출액'], ['2026-05', '신한카드', '22220000', '1', '55000']], r = readTable([a, b], {file: 'f'}); assert.equal(G(built(r.rows), H1).slipG, 110000);
  const from = (t, file) => readTable([t], {file}).rows, sum = n => from([['카드 매출내역'], ['승인년월', '승인건수', '승인금액'], ['2026-05', n, '33000']], 'm'), each = from([['카드 매출내역'], ['거래일자', '승인번호', '승인금액'], ['2026-05-03', '70000001', '11000'], ['2026-05-04', '70000002', '12000'], ['2026-05-05', '70000003', '10000']], 'd');
  assert.deepEqual(['1', '3'].map(n => { const l = built([...sum(n), ...each]); return [G(l, H1).slipG, l.filter(D.asking).length]; }), [[66000, 1], [66000, 1]]);
});
const T = require('../src/solio-tax-vat.cjs'), WORDS = require('../src/solio-tax-words.cjs'), yearVat = (rows, day, kinds, shop = {}) => { const list = D.build({raws: rows, kinds}), p = D.periodOf(day, kinds); return D.vatOf(list, p, T.termsOf(new T.Days(T.byDay(list)), p, {kinds, today: '2027-01-10', rate: 15, ...shop})); };
test('문을 열기 전에 받은 지원금은 첫 매출로 세지 않는다', () => {
  const sold = [sale('2026-10-05', 10000000), sale('2026-12-05', 10000000, {ap: '1'})], aid = cash('2026-03-05', '소상공인지원금', 3000000), due = rows => { const v = yearVat(rows, '2026-12-01', 'simple', {born: '2026-10'}); return [v.exempt, v.due]; };
  assert.deepEqual(due([aid, ...sold]), due(sold)); assert.deepEqual(due(sold), [false, 40000]);
});
test('카드 공제의 10억 원 기준에는 면세 매출을 넣지 않고, 앞 해 자료가 온 첫 달부터 한 해로 늘려 본다', () => {
  const now = [sale('2026-05-05', 11000000), bill('io', '2026-05-06', '다상사', 110000000)], past = [bill('io', '2025-06-01', '가상사', 1089000000), bill('io', '2025-07-01', '나상사', 20000000, {vat: 0, free: true}), bill('ii', '2025-01-05', '마상사', 110000)], of = (rows, shop) => { const v = yearVat(rows, '2026-05-01', 'normal', shop); return [v.credit, v.held || 0]; };
  assert.deepEqual(of([...past, ...now], {born: '2024'}), [143000, 0]); assert.deepEqual(of([past[0], bill('io', '2025-07-01', '나상사', 22000000), ...now], {born: '2024'}), [0, 0], '과세 매출이 10억 원을 넘으면 공제가 없다');
  const late = [sale('2025-12-05', 110000000, {ap: '9'}), sale('2026-05-05', 11000000)]; assert.deepEqual(of(late, {born: '2024'}), [0, 143000], '앞 해 자료가 12월뿐이면 다 온 것인지 모른다'); assert.deepEqual(of([bill('ii', '2025-01-05', '마상사', 110000), ...late], {born: '2024'}), [143000, 0], '일월부터 자료가 왔으면 그해 매출은 그것이 다다');
});
test('간이과세자가 영세율로 판 금액에는 세율을 곱하지 않고 신고 칸도 나눠 적는다', () => {
  const rows = [bill('io', '2026-05-01', '가상사', 50000000), bill('io', '2026-06-01', '나상사', 10000000, {vat: 0})], v = yearVat(rows, '2026-12-01', 'simple'); assert.equal(v.out, 750000);
  assert.deepEqual(D.formRows(D.build({raws: rows, kinds: 'simple'}), D.periodOf('2026-12-01', 'simple'), v).slice(0, 2), [['과세표준, 공급대가', 50000000, 750000], ['영세율, 공급대가', 10000000, 0]]);
});
test('사업자에게만 파는 곳이라도 영수증을 끊는 간이과세자는 카드 공제를 받는다', () => {
  const rows = [sale('2026-02-05', 50000000), sale('2026-05-05', 3000000, {ap: '2'})], of = (more, shop, kinds = 'simple') => yearVat([...more, ...rows], '2026-12-01', kinds, {trade: true, ...shop}).credit;
  assert.equal(of([], {born: '2026-01'}), 689000); assert.equal(of([], {}), 0, '앞 해 매출을 모르면 빼 주지 않는다'); assert.equal(of([], {born: '2026-01'}, 'normal'), 0);
  // 상반기는 재작년, 하반기는 작년의 매출로 본다. 문을 연 해와 다음 해 6월까지는 매출이 많아도 영수증을 끊는다(제36조의2)
  const small = sale('2025-01-05', 30000000, {ap: '3'}), big = sale('2025-01-05', 60000000, {ap: '3'}), ago = g => sale('2024-01-05', g, {ap: '4'}), late = sale('2026-08-05', 1000000, {ap: '5'});
  assert.deepEqual([of([small], {}), of([small], {born: '2025-01'}), of([big], {born: '2025-01'}), of([small, ago(60000000)], {}), of([big, ago(30000000)], {})], [0, 689000, 689000, 0, 689000]);
  assert.deepEqual([of([small, ago(60000000), late], {}), of([big, ago(30000000), late], {}), of([big, late], {born: '2025-01'})], [13000, 689000, 689000], '하반기에 판 것은 작년 매출로 정한다');
});
test('붙은 증빙 가운데 어느 것에든 카드사가 적혀 있으면 다른 카드사의 입금과 맞추지 않는다', () => {
  const e = (...cards) => ({raws: cards.map(card => ({kind: 'card', card}))}), b = {name: '삼성카드', dir: 'in'}; assert.deepEqual([e('', '신한카드'), e('신한카드', ''), e('', '삼성카드'), e('')].map(x => WORDS.pays(b, x)), [false, false, true, true]);
});
test('메모에 다른 분의 이름이 있으면 내 계좌끼리 옮긴 돈이라고 혼자 정하지 않는다', () => {
  const two = memo => built([cash('2026-05-02', '본인계좌', -550000, {acct: 'a'}), cash('2026-05-02', '타행이체', 550000, {acct: 'b', memo})], {me: {boss: '이영희'}}).length; assert.equal(two('김민수'), 2); assert.deepEqual([two(''), two('인터넷'), two('국민은행')], [1, 1, 1]);
});
test('반품하며 손님이 내신 배송료와 반품비는 쓴 돈이 돌아온 것이 아니다', () => {
  const back = memo => WORDS.isBack({dir: 'in', name: '김민수', memo}); for (const m of ['반품배송료', '반품비', '반품 택배료', '반품비용', '반품운송료', '취소수수료']) assert.equal(back(m), false, m); for (const m of ['결제취소', '환불금', '반품', '반품 배송비 환불']) assert.equal(back(m), true, m);
});
test('계산서를 받고 카드로 냈다가 취소하고 계좌로 다시 보냈으면 계산서는 그대로 살아 있다', () => {
  const paid = (date, g, more) => buy(date, g, {name: '만든상사', no: '1112233333', card: '신한카드', vat: Math.round(g / 11), deduct: 'yes', ...more}), doc = bill('ii', '2026-01-10', '만든상사', 110000), on = paid('2026-01-10', 110000, {ap: '1'}), off = paid('2026-01-12', -110000, {ap: '1'}), of = (...more) => { const l = built([doc, on, off, ...more]); return [G(l, H1).inn, l.filter(e => e.io === 'out').reduce((n, e) => n + e.g, 0)]; };
  assert.deepEqual(of(cash('2026-01-13', '만든상사', -110000)), [10000, 110000]); assert.deepEqual(of(paid('2026-01-12', 110000, {ap: '2'})), [10000, 110000], '다른 카드로 다시 냈어도 한 번이다');
  assert.deepEqual(of(bill('ii', '2026-01-12', '만든상사', -110000)), [0, 0], '계산서까지 물렸으면 산 것이 없다');
  const also = r => ({...r, id: r.id + 'b', src: 'b'}); assert.deepEqual(of(also(on), also(off), cash('2026-01-13', '만든상사', -110000)), [10000, 110000], '두 파일에 있어도 같다');
  // 신고 기간이 갈려도 공제는 계산서로 한 번이고, 물린 결제는 까닭과 함께 보이기만 한다
  const late = [bill('ii', '2026-06-28', '만든상사', 110000), paid('2026-06-28', 110000, {ap: '1'}), paid('2026-07-03', -110000, {ap: '1'})], both = (...more) => { const l = built([...late, ...more]); return [G(l, H1).inn, G(l, H2).inn, l.filter(e => e.why === '취소한 결제' && e.io === 'move' && !e.ask).length, ...(l.some(e => e.raws[0].kind === 'bank') ? ['짝을 잃은 통장 줄'] : [])]; };
  assert.deepEqual(both(cash('2026-07-03', '만든상사', -110000)), [10000, 0, 2]); assert.deepEqual(both(paid('2026-07-03', 110000, {ap: '2'})), [10000, 0, 2]); assert.deepEqual(both(bill('ii', '2026-07-03', '만든상사', -110000)), [10000, -10000, 2]);
  assert.deepEqual(both(cash('2026-06-28', '만든상사', -110000), cash('2026-07-04', '만든상사 체크카드 취소', 110000), cash('2026-07-05', '만든상사', -110000)), [10000, 0, 2]); assert.equal(G(built([late[1], late[2]]), H1).inn, 10000, '계산서가 없으면 산 때에 빼고 물린 때에 도로 더한다');
  const other = built([bill('ii', '2026-06-20', '다른빌딩', 550000, {no: '9998887777'}), late[1], late[2]]); assert.deepEqual([G(other, H1).inn, G(other, H2).inn], [60000, -10000], '다른 곳의 계산서가 있다고 이 결제까지 빼지 않는다');
  const second = paid('2026-01-10', 110000, {ap: '3'}); assert.deepEqual(of(second, also(on), also(second), also(off)), [10000, 110000], '같은 날 같은 금액을 두 번 내고 하나만 물렸으면 남은 하나가 계산서의 짝이다');
});
test('카드사를 제목이나 파일 이름에만 적은 매출은 다른 카드사의 매출에 묻히지 않는다', () => {
  const file = (title, name, head, ...rows) => readTable([[[title], head, ...rows]], {name}).rows, day = ['거래일자', '승인번호', '매출금액'], month = ['매출년월', '건수', '매출금액'];
  const shinhan = file('카드 매출 월별 합계', 'a.xls', ['매출년월', '카드사', '건수', '매출금액'], ['2026-05', '신한카드', '20', '2000000']), out = (...rows) => { const l = built(rows.flat()); return [G(l, H1).outG, l.filter(e => e.ask).length]; };
  assert.deepEqual(out(shinhan, file('현대카드 가맹점 매출내역', 'b.xls', day, ['2026-05-02', '12345678', '1000000'], ['2026-05-12', '12345679', '2000000'])), [5000000, 0]);
  assert.deepEqual(out(shinhan, file('월별 매출', '현대카드_매출.xls', month, ['2026-05', '30', '3000000'])), [5000000, 0]);
  const two = ['신한카드', '현대카드'].map((co, i) => file(co + ' 월별 매출', 'c.xls', month, ['2026-05', '30', String((i + 2) * 1000000)])); assert.notEqual(two[0][0].id, two[1][0].id, '카드사마다 다른 줄이라 뒤의 파일이 앞의 파일을 덮지 않는다'); assert.deepEqual(out(...two), [5000000, 0]);
  assert.deepEqual(out(shinhan, file('신용카드 매출자료', 'd.xls', month, ['2026-05', '30', '3000000'])), [3000000, 0], '카드사를 적지 않은 가게 전체의 합계에는 신한의 매출이 들어 있다');
  assert.deepEqual(['KB국민카드 매출', '우리카드_매출.xls', '우리 카드 매출', '신한카드, 삼성카드 매출', '신용카드 매출'].map(WORDS.coTold), ['국민카드', '우리카드', '', '', '']);
});
test('계산서는 날이 가장 가까운 카드 결제의 것이고, 카드로 산 것의 일부를 물린 돈은 다른 결제나 남의 계산서에 붙지 않는다', () => {
  const paid = (date, g, more) => buy(date, g, {name: '만든상사', no: '1112233333', card: '신한카드', vat: Math.round(g / 11), deduct: 'yes', src: 'c', ...more}), doc = (date, g) => bill('ii', date, '만든상사', g), of = (...rows) => { const l = built(rows); return [G(l, H1).inn, G(l, H2).inn]; };
  assert.deepEqual(of(doc('2026-07-05', 110000), paid('2026-06-28', 110000, {ap: '1'}), paid('2026-07-05', 110000, {ap: '2'})), [10000, 10000], '먼저 나온 결제가 계산서를 가져가면 앞 기간의 공제가 뒤로 밀린다');
  assert.deepEqual(of(doc('2026-06-20', 110000), paid('2026-06-20', 110000, {ap: '5'}), paid('2026-06-10', 330000, {ap: '9'}), paid('2026-06-25', -110000, {ap: '9'})), [30000, 0], '승인번호가 33만 원 결제의 것이라 11만 원 결제를 물린 것이 아니다');
  assert.deepEqual(of(doc('2026-06-01', 110000), doc('2026-06-20', -110000), paid('2026-06-05', 330000, {ap: '9'}), paid('2026-06-21', -110000, {ap: '9'})), [20000, 0], '계산서를 물린 것과 카드 결제의 일부를 물린 것은 다른 일이다');
  // 홈택스 자료에는 승인번호가 없어도, 카드사 자료에서 같은 결제를 찾아 그 번호를 함께 쓴다
  const bare = r => ({...r, id: r.id + 'h', src: 'h', ap: undefined}), card = [paid('2026-06-10', 330000, {ap: '9'}), paid('2026-06-20', 110000, {ap: '5'}), paid('2026-06-25', -110000, {ap: '9'})]; assert.deepEqual(of(doc('2026-06-20', 110000), ...card.map(bare), ...card), [30000, 0]); assert.deepEqual(of(doc('2026-06-20', 110000), ...card, ...card.map(bare)), [30000, 0]);
  assert.deepEqual(of(doc('2026-06-26', 110000), paid('2026-06-20', 110000, {ap: '1'}), paid('2026-06-22', -110000, {ap: '1'})), [10000, 0], '물린 뒤에 끊은 계산서는 따로 산 것이다');
});
test('계좌로 대금을 보낸 계산서에는 같은 곳에서 같은 금액을 카드로 따로 산 것이 붙지 않는다', () => {
  const paid = (date, g, more) => buy(date, g, {name: '만든상사', no: '1112233333', card: '신한카드', vat: Math.round(g / 11), deduct: 'yes', src: 'c', ...more}), doc = date => bill('ii', date, '만든상사', 110000), sent = (date, name = '만든상사') => cash(date, name, -110000), of = (...rows) => { const l = built(rows); return [G(l, H1).inn, G(l, H2).inn]; };
  assert.deepEqual(of(doc('2026-06-10'), sent('2026-06-15'), paid('2026-06-25', 110000, {ap: '1'})), [20000, 0], '이체한 것과 카드로 산 것은 두 번 산 것이다');
  assert.deepEqual(of(doc('2026-06-10'), sent('2026-06-26'), paid('2026-06-25', 110000, {ap: '1'})), [10000, 0], '카드로 산 다음 날 나간 돈은 체크카드로 빠진 같은 결제다');
  assert.deepEqual(of(doc('2026-06-10'), sent('2026-06-15', '다른빌딩'), paid('2026-06-25', 110000, {ap: '1'})), [10000, 0], '다른 곳에 보낸 돈은 이 계산서의 대금이 아니다');
  assert.deepEqual(of(doc('2026-06-10'), doc('2026-06-24'), sent('2026-06-20'), paid('2026-06-26', 110000, {ap: '1'})), [20000, 0], '자리가 둘이면 둘 다 앉는다');
  const off = [paid('2026-06-26', 110000, {ap: '7'}), paid('2026-06-30', -110000, {ap: '7'})];
  assert.deepEqual(of(doc('2026-06-25'), paid('2026-06-12', 110000, {ap: '1'}), ...off), [10000, 0], '물린 결제가 하루 더 가까워도 물리지 않은 결제가 계산서의 대금이다');
  assert.deepEqual(of(doc('2026-06-25'), paid('2026-06-25', 110000, {ap: '7'}), paid('2026-06-30', -110000, {ap: '7'}), paid('2026-06-12', 110000, {ap: '1'})), [20000, 0], '계산서를 끊은 날 낸 것이 물렸으면, 앞서 산 것은 따로 산 것이다');
  assert.deepEqual(of(doc('2026-06-29'), doc('2026-06-20'), paid('2026-06-15', 110000, {ap: '1'}), paid('2026-06-20', 110000, {ap: '7'}), paid('2026-06-27', -110000, {ap: '7'}), paid('2026-06-27', 110000, {ap: '8'})), [20000, 0], '다시 낸 결제가 제자리로 옮겨 앉아 앞서 산 것에 자리를 내준다');
});
test('배달앱 같은 곳의 정산금은 신용카드 매출의 입금이 아니라 판매대행 자료에 적힌 매출이고, 맞는 매출이 없으면 여쭙는다', () => {
  const day = more => sale('2026-08-03', 500000, {ap: '1', ...more}), month = via => sale('2026-08-31', 1500000, {card: '', month: '2026-08', ...(via ? {via} : {})}), of = (...rows) => { const l = built(rows); return [G(l, H2).outG, l.filter(e => e.ask === 'in').length]; };
  for (const name of ['우아한형제들', '배민정산대금', '쿠팡이츠 정산대금', '위대한상상', '십일번가', '현대백화점정산대금', '하나투어정산대금']) assert.deepEqual(of(day(), cash('2026-08-05', name, 490000)), [990000, 1], name);
  for (const name of ['신한카드', '신한정산대금', '정산대금', '결제대행 정산대금', '토스페이먼츠정산대금']) assert.deepEqual(of(day(), cash('2026-08-05', name, 490000)), [500000, 0], name);
  for (const via of ['대행', '모두']) assert.deepEqual(of(month(via), cash('2026-08-05', '우아한형제들', 490000), cash('2026-08-12', '쿠팡페이', 480000)), [1500000, 0], via); assert.deepEqual(of(month(''), cash('2026-08-05', '우아한형제들', 490000)), [1990000, 1], '신용카드 자료에는 배달앱의 매출이 없다');
  assert.deepEqual(['토스카드', '체크 토스카드', '카카오페이카드', '네이버페이 카드', '토스', '네이버페이', '배민', '쿠팡파트너스'].map(WORDS.sureCo), ['', '', '', '', '토스페이', '네이버페이', '배달의민족', ''], '토스카드의 매입사는 토스페이가 아니다');
});
test('법인의 종류만 같은 두 곳을 같은 곳으로 보지 않는다', () => {
  for (const [a, b, same] of [['세무법인 다솔', '세무법인 청년들', false], ['농업회사법인 한우마을', '농업회사법인 청정채소', false], ['유한책임회사 가상코리아', '유한책임회사 만든닷컴', false], ['농업회사법인 한우마을', '한우마을', true], ['세무법인다솔', '세무법인 다솔 강남', true], ['세무법인', '세무법인 다솔', true]]) assert.equal(WORDS.near(a, b), same, a + ', ' + b);
});
test('앞 해 가운데 문을 연 가게의 10억 원 기준은 한 해로 늘리지 않고 그해에 판 금액으로 본다', () => {
  const months = ['07', '08', '09', '10', '11', '12'].map(m => sale(`2025-${m}-05`, 110000000, {ap: m})), now = sale('2026-05-05', 11000000), of = (shop, rows = months) => { const v = yearVat([...rows, now], '2026-05-01', 'normal', shop); return [v.credit, v.held || 0, v.when || '']; };
  assert.deepEqual(of({born: '2025-07'}), [143000, 0, '']); assert.deepEqual(of({}), [0, 143000, '2025-07'], '문을 연 달을 모르면 자료가 빠진 것으로 보고 그 달을 여쭙는다'); assert.deepEqual(of({born: '2024'}), [0, 143000, ''], '앞 해부터 하셨으면 상반기 자료를 기다린다');
  assert.deepEqual(of({born: '2025-02'}), [0, 143000, ''], '열한 달 가운데 여섯 달의 자료만 와 있다'); assert.deepEqual(of({born: '2025-07'}, months.map(r => ({...r, g: r.g * 2, vat: undefined}))), [0, 0, ''], '여섯 달에 12억 원을 파셨으면 공제가 없다');
});
test('카드 매출은 지원금이 되지 않는다', () => {
  const aid = (r, cat = '지원금') => built([r], {choices: new Map([[r.id, {cat}]])})[0], c = aid(sale('2026-05-05', 110000)), b = aid(cash('2026-05-05', '김민수', 110000)); assert.deepEqual([c.cat, c.vat, b.cat, b.vat], ['매출', 10000, '지원금', 0]); assert.deepEqual([c, b].map(D.canAid), [false, true]); const d = aid(cash('2026-05-05', '신한카드', 110000)); assert.deepEqual([d.cat, d.vat, d.wait], ['매출', 10000, true], '카드사가 넣은 돈');
});
/* 2026-12-23에 새로 지킨 것. slip: 현금영수증 매출, tax: 상반기와 하반기에 빼 주는 세액, sold: 판 금액 */
const slip = (date, g, more = {}) => row('cash', {date, g, ap: '', ...more}), stuff = (date, g, more = {}) => buy(date, g, {name: '만든상사', no: '1112233333', card: '신한카드', vat: Math.round(g / 11), deduct: 'yes', src: 'c', ...more}), tax = l => [G(l, H1).inn, G(l).inn], sold = (l, p = H2) => G(l, p).outG;
test('카드사 입금은 며칠 뒤에 온 짝까지 자리를 옮겨 맞추고, 1원이 어긋난 매출보다 꼭 맞는 매출에 먼저 붙는다', () => {
  assert.equal(sold(built([sale('2026-08-07', 100000), sale('2026-08-08', 50000, {ap: '1'}), sale('2026-08-08', 52000, {ap: '2'}), cash('2026-08-10', '신한카드', 99000), cash('2026-08-11', '신한카드', 100980)])), 202000, '하루치를 더한 입금도 자리를 옮긴다');
  assert.equal(sold(built([sale('2026-08-07', 100000, {fee: 1000}), sale('2026-08-08', 100001, {fee: 1000}), cash('2026-08-10', '신한카드', 99000), cash('2026-08-11', '신한카드', 99001)])), 200001);
  assert.deepEqual(built([sale('2026-08-07', 100000, {fee: 1000}), sale('2026-08-08', 100001, {fee: 1000}), cash('2026-08-10', '신한카드', 99000)]).filter(e => e.slip && e.got).map(e => e.g), [100000], '하루 더 가까운 매출보다 꼭 맞는 매출이 먼저다');
  assert.equal(sold(built([sale('2026-08-07', 50000, {ap: '1'}), sale('2026-08-12', 50000, {ap: '2'}), sale('2026-08-12', -50000, {ap: '2'}), cash('2026-08-12', '신한카드', 49500)])), 50000, '판 날에 취소한 매출은 입금의 짝이 아니다');
  assert.deepEqual(built([sale('2026-08-05', 100000, {fee: 1000, ap: '1'}), sale('2026-08-05', 100000, {fee: 500, ap: '2'}), cash('2026-08-07', '신한카드', 198500)]).filter(e => e.slip).map(e => e.got).sort(), [99000, 99500], '적힌 수수료대로 나눈다');
});
test('사흘 안에 다 물린 증빙은 입금의 짝으로 여쭙지도 붙이지도 않고, 사장님 이름과 배달앱의 입금은 현금영수증에 저절로 붙이지 않는다', () => {
  const b = bill('io', '2026-08-03', '만든회사', 110000), c = sale('2026-08-04', 110000, {ap: '7'}), d = cash('2026-08-20', '만든회사', 110000);
  assert.equal(sold(built([b, c, sale('2026-08-05', -110000, {ap: '7'}), d], pick({[c.id]: {dup: {v: 'same', ask: 'dup', to: b.id}}}))), 110000, '취소한 카드에 하신 답이 계산서의 매출을 지우지 않는다');
  assert.deepEqual(built([cash('2026-08-05', '김민수', 55000), slip('2026-08-05', 55000)], {me: {name: '만든가게', boss: '김민수'}}).filter(e => e.raws[0].kind === 'bank').map(e => [e.open, e.ask]), [[true, 'in']]);
  assert.equal(built([cash('2026-08-05', '우아한형제들', 35000), slip('2026-08-05', 35000)]).some(e => e.open), true);
  const m = cash('2026-01-10', '박손님', 55000), a = slip('2026-01-10', 55000), n = slip('2026-01-13', 55000, {ap: '9'}), io = bill('io', '2026-01-31', '만든회사', 55000), e = one(built([m, a, n, io], pick({[m.id]: {dup: {v: 'other', ask: 'dup', to: n.id, not: [a.id]}}})), x => x.raws[0].id === m.id); assert.deepEqual([e.ask, e.twin], ['dup', io.id], '영수증이 아니라고 하셨으면 계산서와 같은 돈인지 여쭙는다');
});
test('개인 돈으로 정하신 출금은 가게 돈 뒤에 계산서와 맞추고, 다 물린 계산서에는 뒤에 낸 것을 잇지 않는다', () => {
  const p = cash('2026-03-01', '만든상사', -110000), q = cash('2026-03-10', '만든상사', -110000);
  assert.deepEqual(tax(built([p, q, bill('ii', '2026-03-10', '만든상사', 110000)], pick({[p.id]: {own: true}, [q.id]: {own: false}}))), [10000, 0]);
  assert.deepEqual(tax(built([bill('ii', '2026-06-01', '만든상사', 110000), stuff('2026-06-01', 110000, {ap: '1'}), stuff('2026-06-02', 110000, {ap: '2'}), stuff('2026-06-03', -110000, {ap: '1'}), bill('ii', '2026-06-03', '만든상사', -110000)])), [10000, 0]);
  assert.deepEqual(tax(built([bill('ii', '2026-05-01', '만든상사', 110000), stuff('2026-05-01', 110000, {ap: '7'}), stuff('2026-07-10', -110000, {ap: '7'}), cash('2026-07-10', '만든상사', -110000)])), [10000, 0], '카드만 물리고 이체로 다시 냈다');
});
test('계산서 한 장을 카드로 나눠 냈거나 두 달 뒤에 냈어도 한 번만 뺀다', () => {
  const b = bill('ii', '2026-05-01', '만든상사', 220000), half = (d, ap, more) => stuff(d, 110000, {ap, ...more});
  assert.deepEqual(tax(built([b, half('2026-05-03', '7'), half('2026-05-20', '8')])), [20000, 0]); assert.deepEqual(tax(built([b, half('2026-05-03', '7'), half('2026-05-20', '8', {no: '9998877777', name: '한빛유통'})])), [40000, 0], '다른 곳에서 산 것은 나눠 낸 것이 아니다');
  assert.deepEqual(tax(built([bill('ii', '2026-04-30', '만든상사', 110000), half('2026-06-30', '7')])), [10000, 0]);
});
test('두 파일에 함께 있는 결제는 어느 파일을 먼저 넣어도 승인번호와 두 이름으로 물린 것을 찾는다', () => {
  const h = stuff('2026-06-01', 110000, {src: 'h', id: 'h1', name: '가상페이먼츠'}), c = stuff('2026-06-01', 110000, {ap: '7', id: 'c1', name: '만든식탁'}), said = pick({h1: {own: true}, c1: {own: true}});
  for (const pair of [[h, c], [c, h]]) for (const g of [110000, 33000]) for (const ap of ['7', '9']) assert.equal(tax(built([...pair.map((r, i) => ({...r, time: `0${i}:00`})), stuff('2026-06-05', -g, {ap, id: 'x1', name: '만든식탁', no: undefined})], said))[0], 0, `${pair[0].id} ${g} ${ap}`);
  assert.equal(tax(built([stuff('2026-06-01', 110000, {src: 'h', id: 'h1', time: '09:00'}), stuff('2026-06-01', 110000, {ap: '7', id: 'c1', time: '09:01'}), stuff('2026-06-02', 33000, {id: 'b1', src: 'h'}), stuff('2026-06-05', -33000, {ap: '7', id: 'x1'})], pick({b1: {own: true}})))[0], 7000);
});
test('카드로 낸 돈만 물린 것은 계산서 없이 산 것부터 찾고, 과세 계산서를 물린 것은 면세 계산서의 것이 아니다', () => {
  const i = bill('ii', '2026-06-05', '만든상사', 1100000), list = more => built([stuff('2026-06-01', 550000), i, stuff('2026-06-05', 1100000), ...more], pick({[i.id]: {own: true}}));
  assert.deepEqual(tax(list([stuff('2026-06-07', -330000)])), [20000, 0]);
  assert.deepEqual(built([bill('ii', '2026-05-01', '만든상사', 110000), bill('ii', '2026-05-10', '만든상사', 110000, {free: true, vat: 0}), bill('ii', '2026-05-15', '만든상사', -110000)]).filter(e => e.of).map(e => !!e.of.raws[0].free), [false]);
});
test('카드사마다의 달 합계와 가게 전체의 달 합계가 함께 있어도 한 번만 세고, 넣은 차례로 달라지지 않는다', () => {
  const m = (g, card, src) => stuff('2026-05-31', g, {month: '2026-05', card, src, name: card + '합계' + src, no: ''}), items = [stuff('2026-05-03', 110000, {ap: '1', name: '가상문구'}), stuff('2026-05-04', 220000, {ap: '2', card: '현대카드', name: '가상문구'})], sums = [m(330000, '', 'w'), m(110000, '신한카드', 's')];
  for (const l of [sums, [...sums].reverse()]) assert.deepEqual(tax(built([...items, ...l])), [30000, 0]);
});
test('부가세가 0원인 매출을 면세로 정하셨으면 물린 줄은 따로 여쭙지 않는다', () => {
  const a = sale('2026-06-25', 110000, {ap: '5', zero: true}), l = built([a, sale('2026-07-05', -110000, {ap: '5', zero: true})], pick({[a.id]: {zero: {v: 'free', ask: 'zero'}}}));
  assert.deepEqual([G(l, H1).out, G(l).out, l.filter(e => e.ask && e.date > '2026-07').length], [0, 0, 0]);
});
test('과세와 면세가 섞인 매출의 일부를 물리면 면세로 판 것부터 덜고, 여러 번 나눠 다 물리면 세액도 0이 된다', () => {
  const m = sale('2026-08-05', 110005, {ap: '5', vat: 910, mix: true, taxed: 10005}), back = (d, g, more) => sale(d, -g, {ap: '5', ...more}), v = (...l) => { const x = G(built([m, ...l])); return [x.out, x.outG]; };
  assert.deepEqual(v(back('2026-08-06', 20000)), [910, 10005]); assert.equal(v(back('2026-08-06', 105005))[0], 455, '면세분을 다 덜고 과세분의 절반쯤을 물렸다');
  assert.deepEqual(v(back('2026-08-06', 60000, {vat: -500}), back('2026-08-07', 50005, {vat: -410})), [0, 0]); assert.deepEqual(v(back('2026-08-06', 110005)), [0, 0]);
});
test('한 파일에서 매장이 다르면 저마다 세고, 다른 파일이면 매장을 달리 적었을 수 있어 여쭙는다', () => {
  const m = (g, store, more = {}) => sale('2026-05-31', g, {month: '2026-05', src: 'm', file: 'f', store, ...more}), d = (day, g, store, more = {}) => sale(day, g, {store, src: 'd', file: 'e', ...more});
  const own = built([m(11000, '강남점'), d('2026-05-03', 22000, '서초점', {card: '', file: 'f'})]); assert.deepEqual([sold(own, H1), own.some(e => e.ask)], [33000, false]);
  const l = built([m(11000, '강남점', {card: '', count: 1}), m(22000, '서초점', {card: '', count: 1}), d('2026-05-03', 11000, '강남점', {card: '', ap: '1'}), d('2026-05-04', 22000, '홍대점', {card: '', ap: '2'})]); assert.deepEqual([l.some(e => e.open), sold(l, H1)], [true, 66000]);
  const s = built([d('2026-05-15', 11000, '', {sum: true, count: 2}), d('2026-06-10', 33000, '', {sum: true, count: 3}), d('2026-05-15', 11000, '', {ap: '1', file: 'g'})]); assert.deepEqual([s.some(e => e.open), sold(s, H1)], [true, 55000], '머리가 같은 두 파일의 하루 합계와 건별은 저마다의 자료로 보고, 건수가 어긋나면 여쭙는다');
});
test('카드사 이름은 온전한 이름으로만 알아본다', () => {
  assert.deepEqual([WORDS.coTold('우리카드 하나카드 매출내역'), WORDS.coTold('국민카드 KB카드 매출'), WORDS.coTold('우리카드 매출')], ['', '국민카드', '우리카드']);
  assert.equal(WORDS.pays({name: '11번가(주)'}, {raws: [{card: '신한카드'}]}), false); assert.equal(WORDS.coOf('11번가(주)'), '11번가');
  assert.deepEqual(['반품비입금', '반품비 입금', '반품비용환불', '반품배송비'].map(m => WORDS.isBack({dir: 'in', name: '김민수', memo: m})), [false, false, true, false]);
  assert.deepEqual(['체크카드결제', '결제대금'].map(m => WORDS.billLine({name: '신한카드', memo: m, dir: 'out'})), [false, true]);
});
test('사업자에게만 파는 간이과세자는 올해 문을 열었는지 모르면 공제를 미루고 문을 연 달을 여쭙는다', () => {
  const v = o => yearVat([bill('io', '2026-01-10', '가', 44000000), sale('2026-01-12', 11000000)], '2026-05-01', 'simple', {trade: true, rate: 40, ...o}), a = v({}), b = v({born: '2026-01'});
  assert.deepEqual([a.credit, a.held, a.fresh, a.when], [0, 143000, true, '2026-01']); assert.deepEqual([b.credit, b.held], [143000, undefined]);
  assert.ok(yearVat([bill('io', '2025-01-10', '가', 11000000), bill('io', '2025-09-10', '나', 22000000), sale('2026-03-05', 11000000)], '2026-05-01', 'simple', {trade: true, born: '2025-07'}).credit > 0, '적으신 달보다 먼저 판 것이 있으면 그달에 문을 연 것이다');
});
test('미리 낸 부가세가 있으면 낼 부가세가 0원이어도 문을 연 달을 여쭙는다', () => {
  const p = D.periodOf('2026-05-01', 'simple'), days = new T.Days(T.byDay(D.build({raws: [bill('io', '2026-07-10', '가', 33000000)], kinds: 'simple'}))), t = prepaid => { const x = T.taxOf({...days.sum(p.from, p.to), prepaid}, p, T.termsOf(days, p, {kinds: 'simple', today: '2027-01-10', rate: 15})); return [x.due, !!x.early, x.when]; };
  assert.deepEqual(t(600000), [0, true, '2026-07']);
});
test('하루 합계만 적힌 표도 통장 입금과 맞고, 건별 파일과 겹치면 여쭙는다', () => {
  const day = [['일별 매출내역'], ['거래일자', '카드사', '매출건수', '매출금액'], ['2026-08-04', '신한카드', '2', '33000'], ['2026-08-05', '신한카드', '3', '44000']], items = [['카드 매출 승인내역'], ['거래일자', '카드사', '승인번호', '승인금액'], ['2026-08-04', '신한카드', '12345671', '11000'], ['2026-08-04', '신한카드', '12345672', '22000']];
  const l = built([...raws(day), cash('2026-08-06', '신한카드', 32500), cash('2026-08-07', '신한카드', 43400)]); assert.deepEqual([sold(l), l.filter(e => e.open).length], [77000, 0]); assert.deepEqual([out(raws(day, items)), out(raws(day, items), 'same')], [110000, 77000]);
});
test('카드의 상품 이름은 간편결제나 오픈마켓이 아니어서, 홈택스와 카드사 파일의 같은 결제를 한 번만 뺀다', () => {
  assert.deepEqual(['쿠팡와우카드', '네이버페이카드(1234)', '네이버페이 머니카드', '페이코 포인트카드', '쿠팡(신용카드)', '쿠팡이츠 카드', '토스페이 카드', '네이버페이'].map(WORDS.sureCo), ['', '', '', '', '쿠팡', '쿠팡', '토스페이', '네이버페이']);
  for (const card of ['쿠팡와우카드', '카카오페이 신용카드', '배민(체크카드)']) assert.deepEqual(tax(built([stuff('2026-06-01', 110000, {src: 'h', card: '국민카드', ap: '7'}), stuff('2026-06-01', 110000, {card, ap: '7'})])), [10000, 0], card);
  assert.deepEqual(tax(built([stuff('2026-05-03', 110000, {card: '쿠팡와우카드', ap: '1'}), stuff('2026-05-31', 110000, {month: '2026-05', card: '국민카드', src: 'h', name: '합계', no: ''})])), [10000, 0], '달 합계에서도 한 번만 뺀다');
});
test('자료가 온 날은 세는 거래가 있는 날이다. 이어 센 장부도 처음부터 센 장부와 같은 날부터 본다', () => {
  const big = [bill('io', '2025-07-10', '가', 770000000), sale('2026-03-05', 11000000)], v = more => yearVat([...big, ...more], '2026-05-01', 'normal', {born: '2025-03'});
  assert.deepEqual([v([]).held, v([]).credit], [143000, 0]); assert.deepEqual([v([sale('2025-03-05', 11000, {ap: '1'}), sale('2025-03-05', -11000, {ap: '1'})]).held > 0, v([bill('ii', '2025-03-05', '나', 110000)]).credit], [false, 143000]);
  const p = D.periodOf('2026-05-01', 'normal'), list = D.build({raws: big}), [spent] = D.build({raws: [bill('ii', '2025-03-05', '나', 110000)]}), shop = {kinds: 'normal', today: '2027-01-10', born: '2025-03'}, all = new T.Days(T.byDay([...list, spent])), gone = T.byDay([spent], -1);
  assert.deepEqual([all, all.over(gone), all.with(gone), new T.Days(T.byDay(list))].map(d => T.termsOf(d, p, shop).big), [false, 'guess', 'guess', 'guess']);
});
test('지난해 끝에 문을 연 가게는 그해에 판 것이 없으면 연 달부터만 팔았다고 보고 10억 원과 견준다', () => {
  const rows = [bill('ii', '2025-12-10', '나', 1100000), bill('io', '2026-01-10', '가', 594000000), sale('2026-03-05', 11000000)], v = (born, kinds = 'normal', o = {}) => yearVat(rows, '2026-05-01', kinds, {born, ...o});
  assert.deepEqual(['2025-12', '2025-02', ''].map(b => [v(b).credit, v(b).held]), [[143000, undefined], [0, 143000], [0, 143000]]);
  const small = [bill('ii', '2025-12-10', '나', 1100000), bill('io', '2026-01-10', '가', 44000000), sale('2026-08-12', 11000000)], s = (list, born) => yearVat(list, '2026-05-01', 'simple', {trade: true, rate: 40, born}).credit;
  assert.deepEqual([s(small, '2025-12'), s(small.slice(1), '2025-12')], [143000, 0], '문을 연 달의 자료가 있어야 판 것이 없었음을 안다');
});
test('카드사마다 따로 받은 합계와 카드사를 모르는 건별이 겹치면 여쭙는다', () => {
  const m = (g, card, file, src = file) => sale('2026-05-31', g, {month: '2026-05', card, src, file}), d = (day, g, card, file) => sale(day, g, {card, src: file, file, ap: day + g}), see = l => { const b = built(l); return [sold(b, H1), b.some(e => e.open), sold(told(l, 'same'), H1)]; }, days = [d('2026-05-03', 500000, '신한카드', 'c'), d('2026-05-04', 450000, '', 'd')];
  assert.deepEqual(see([m(500000, '신한카드', 'a'), m(400000, '국민카드', 'b'), ...days]), [1850000, true, 950000], '승인번호가 있는 두 건별은 이미 서로 다른 매출이다'); assert.deepEqual(see([m(500000, '신한카드', 'a', 's'), m(400000, '국민카드', 'b', 's'), days[1]]), [1350000, true, 900000], '모양이 같은 두 파일도 따로 받은 것이다');
});
test('신용카드와 결제대행을 함께 담은 합계도 금액과 건수가 맞는 것만으로 혼자 정하지 않는다', () => {
  const m = (via, count, more = {}) => sale('2026-05-31', 1000000, {month: '2026-05', card: '', via, count, src: via, file: via, ...more}), d = card => sale('2026-05-03', 1000000, {card, ap: '1', src: 'd', file: 'd'}), naver = {card: '네이버페이'}, see = (...l) => { const b = built(l); return [sold(b, H1), b.some(e => e.open)]; };
  assert.deepEqual([see(m('모두', 50), m('네이버페이', 2, naver)), see(m('모두', 1, {store: '강남점'}), sale('2026-05-03', 1000000, {card: '', store: '홍대점', ap: '1', src: 'd', file: 'd'})), see(m('모두', 1), d('삼성카드'))], [[2000000, true], [2000000, true], [2000000, true]]);
  assert.deepEqual([see(m('모두', 1, {card: '신한카드'}), d('삼성카드')), see(m('모두', 5), m('네이버페이', 5, naver))], [[2000000, false], [2000000, true]]);
});
/* ── 자료마다 담은 넓이가 다를 때 ── */
/* 물음마다 fit이 정한 대로 답한다. 답할 때마다 다시 세어 남은 것을 이어 답한다. fit(여쭌 거래) → 같은 매출인가 */
const settle = (rs, fit) => { let choices = new Map(), list = D.build({raws: rs}), n = 0; for (;;) { const e = list.find(x => x.ask === 'twice' && x.open); if (!e || n > 9) return {list, n}; n++; const v = fit(e) ? 'same' : 'other'; choices = new Map(choices); for (const x of list) if (x.ask === 'twice' && x.open && x.group === e.group) choices.set(x.id, {ans: {v, ask: 'twice', to: x.twin}}); list = D.build({raws: rs, choices}); } };
const month = (card, g, file, more = {}) => sale('2026-07-31', g, {month: '2026-07', card, src: file, file, ...more});
test('단말기 자료에 든 카드사 파일과 들지 않은 간편결제 파일은 따로 여쭙고, 같은 매출이라는 답이 다른 파일로 번지지 않는다', () => {
  const pos = [500000, 300000, 200000].map((g, i) => sale('2026-07-1' + i, g, {card: '', src: 'pos', file: 'pos', time: '1' + i + ':00'})), rs = [...pos, month('현대카드', 400000, 'hd'), month('네이버페이', 900000, 'nv')];
  for (const all of [rs, [...rs].reverse()]) {
    const list = D.build({raws: all}), asks = list.filter(e => e.ask === 'twice'); assert.equal(D.vatOf(list, H2).outG, 2300000);
    assert.deepEqual(asks.map(e => [e.g, e.mates]).sort(), [[400000, ['pos']], [900000, ['pos']]], '좁게 담은 쪽을 하나씩 여쭌다');
    const done = settle(all, e => e.raws[0].file === 'hd'); assert.deepEqual([done.n, D.vatOf(done.list, H2).outG], [2, 1900000], '현대카드만 단말기 자료에 들어 있다');
  }
});
test('카드사로 나눈 자료와 매장으로 나눈 자료는 일부만 겹쳐서, 금액과 건수가 같아도 혼자 빼지 않고 여쭙는다', () => {
  const co = month('신한카드', 177000, 'a', {count: 5}), shop = month('', 177000, 'b', {count: 5, store: '강남점'}), whole = month('', 177000, 'c', {count: 5});
  const see = rs => { const l = D.build({raws: rs}); return [D.vatOf(l, H2).outG, l.filter(e => e.ask === 'twice').length]; };
  assert.deepEqual([see([co, shop]), see([co, whole]), see([shop, whole])], [[354000, 1], [354000, 1], [354000, 1]]);
});
test('여러 카드사를 나눠 적은 합계는 카드사들을 다 더해 다른 자료와 견준다', () => {
  const by = ['신한카드', '삼성카드', '현대카드'].map((c, i) => month(c, [700000, 300000, 100000][i], 'a')), pos = [500000, 400000].map((g, i) => sale('2026-07-1' + i, g, {card: '', src: 'pos', file: 'pos', time: '1' + i + ':00'}));
  const done = settle([...by, ...pos], () => true); assert.deepEqual([done.n, D.vatOf(done.list, H2).outG], [1, 1100000]);
});
test('합계에 든 현금영수증 낱낱은 같은 매출이라고 답하셔도 통장에 들어온 돈의 짝이 되어, 그 돈이 새 매출로 서지 않는다', () => {
  const each = row('cash', {date: '2026-07-10', g: 66000, ap: 'c1', src: 'd', file: 'd', store: '강남점'}), sum = row('cash', {date: '2026-07-31', month: '2026-07', g: 300000, src: 'm', file: 'm'}), paid = row('bank', {date: '2026-07-10', time: '10:00', name: '박가상', g: 66000, dir: 'in', acct: 'a', left: 1});
  assert.equal(settle([each, sum, paid], () => true).n, 1); const done = agreed([each, sum, paid]); assert.equal(D.vatOf(done, H2).outG, 300000); assert.equal(done.filter(e => e.io === 'in').length, 1);
});
test('카드사가 적히지 않은 매출을 물렸을 때도 금액이 같으면 그 매출의 짝으로 본다', () => {
  const l = D.build({raws: [sale('2026-07-10', 110000, {card: ''}), sale('2026-07-12', 220000, {card: ''}), sale('2026-07-20', -110000)]}), back = l.find(e => e.g < 0); assert.deepEqual([back.sale?.g, D.vatOf(l, H2).outG], [110000, 220000]);
  const no = D.build({raws: [sale('2026-07-10', 110000, {card: '삼성카드'}), sale('2026-07-20', -110000)]}).find(e => e.g < 0); assert.equal(no.sale, undefined, '카드사가 서로 다르면 짝이 아니다');
});
test('매출을 여러 자료로 겹쳐 넣은 가게 이백 곳에서, 답하기 전에도 물음 글대로 답한 뒤에도 참값보다 적게 세지 않는다', () => {
  let asks = 0, exact = 0; const bad = [];
  for (let s = 1; s <= 200; s++) {
    let h = s * 2654435761 >>> 0; const r = n => { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h % n; }, cards = ['신한카드', '삼성카드', '현대카드'], sum = l => l.reduce((n, x) => n + x.g, 0);
    const make = agent => ({g: [11000, 22000, 45000, 110000, 128000][r(5)], date: `2026-0${7 + r(3)}-${10 + r(18)}`, time: `${10 + r(10)}:${10 + r(49)}`, card: agent ? '네이버페이' : cards[r(3)], store: r(2) ? '강남점' : '서초점'});
    const C = Array.from({length: [3, 12, 30][r(3)]}, () => make(false)), A = r(2) ? [] : Array.from({length: 1 + r(6)}, () => make(true)), files = new Map(), rs = [];
    const each = (file, l, more) => { if (!l.length) return; files.set(file, new Set(l)); l.forEach((x, i) => rs.push(sale(x.date, x.g, {time: x.time, src: file, file, id: file + i, ...more(x, i)}))); };
    const sums = (file, l, key, more) => { if (!l.length) return; files.set(file, new Set(l)); const m = new Map(); for (const x of l) m.set(key(x), [...(m.get(key(x)) || []), x]); for (const [k, y] of m) rs.push(sale(k.length > 7 ? k : k + '-28', sum(y), {...(k.length > 7 ? {sum: true} : {month: k}), count: y.length, src: file, file, id: file + k, card: '', ...more})); }, ym = x => x.date.slice(0, 7), c = cards[r(3)];
    const all = {pos: () => each('pos', C, () => ({card: ''})), van: () => each('van', C, (x, i) => ({ap: 'v' + i, card: x.card})), day: () => sums('day', C, x => x.date, {}), co: () => sums('co', C.filter(x => x.card === c), ym, {card: c}), shop: () => sums('shop', C.filter(x => x.store === '강남점'), ym, {store: '강남점'}), naver: () => each('naver', A, (x, i) => ({ap: 'n' + i, card: x.card})), tax: () => sums('tax', [...C, ...A], ym, {via: '모두', cover: true})};
    for (const k of Object.keys(all)) if (r(2)) all[k](); if (!files.size) continue;
    const truth = sum([...new Set([...files.values()].flatMap(x => [...x]))]), got = l => l.filter(e => e.io === 'in').reduce((n, e) => n + e.g, 0), has = (p, q) => [...p].every(x => q.has(x));
    const done = settle(rs, e => { const me = files.get(e.raws[0].file), mates = e.mates.map(f => files.get(f)); return has(me, new Set(mates.flatMap(x => [...x]))) || mates.some(x => has(x, me)); }), first = got(D.build({raws: rs})), last = got(done.list);
    if (first < truth || last < truth || last > first) bad.push([s, truth, first, last]); asks += done.n; if (last === truth) exact++;
  }
  assert.deepEqual(bad, []); assert.ok(exact >= 190, '딱 맞는 가게 ' + exact); assert.ok(asks > 50, '여쭌 수 ' + asks);
});
test('카드사가 다른 합계는 금액과 건수가 나머지를 더한 것과 같아도 더한 표로 보지 않는다', () => {
  const l = D.build({raws: [month('신한카드', 100000, 'a', {count: 2}), month('삼성카드', 50000, 'b', {count: 1}), month('현대카드', 150000, 'c', {count: 3})]}); assert.deepEqual([D.vatOf(l, H2).outG, l.filter(e => e.ask).length], [300000, 0]);
});
test('합계에 든 현금영수증의 일부를 물렸으면, 물리고 남은 금액으로 들어온 돈과도 짝이 된다', () => {
  const c = (date, g, ap) => row('cash', {date, g, ap, src: 'd', file: 'd'}), sum = row('cash', {date: '2026-07-31', month: '2026-07', g: 300000, src: 'm', file: 'm'}), paid = row('bank', {date: '2026-07-10', time: '18:00', name: '박가상', g: 60000, dir: 'in', acct: 'a', left: 1});
  const done = agreed([c('2026-07-10', 66000, 'c1'), c('2026-07-10', -6000, 'c1'), sum, paid]); assert.deepEqual([D.vatOf(done, H2).outG, done.filter(e => e.io === 'in' && e.g > 0).length], [300000, 1]);
});
test('매장 하나의 자료와 카드사 하나의 자료가 섞여 있으면, 모두 더한 금액과 건수가 우연히 같아도 일별 자료를 묻지 않고 빼지 않는다', () => {
  // 일별 447,000원 여덟 건. 신한카드 세 건과 강남점 네 건은 모두 그 안에 있고, 네이버페이 한 건은 따로다. 셋을 더하면 우연히 일별과 같다
  const days = [139000, 110000, 22000, 22000, 110000, 22000, 22000].map((g, i) => row('card', {date: '2026-07-0' + (i + 1), g, sum: true, count: i ? 1 : 2, src: 'day', file: 'day'})), raws = [...days, month('신한카드', 143000, 'co', {count: 3}), month('', 282000, 'shop', {count: 4, store: '강남점'}), row('card', {date: '2026-07-05', g: 22000, card: '네이버페이', src: 'naver', file: 'naver'})];
  const l = D.build({raws}); assert.ok(D.vatOf(l, H2).outG >= 469000, String(D.vatOf(l, H2).outG)); assert.ok(l.some(e => e.ask === 'twice'));
  assert.ok(l.filter(e => e.raws[0].file === 'day').every(e => e.io === 'in'));
});
test('달의 금액과 건수, 날마다의 금액까지 같은 두 자료도 여쭙고 한 번에 정한다', () => {
  const each = (src, dates, more = {}) => dates.map((d, i) => row('card', {date: '2026-07-' + d, g: [110000, 55000, 33000][i], src, file: src, ...more})), days = each('day', ['14', '15', '22'], {sum: true, count: 1});
  const of = l => [D.vatOf(l, H2).outG, l.some(e => e.ask === 'twice')]; assert.deepEqual(of(D.build({raws: [...days, ...each('naver', ['05', '12', '16'], {card: '네이버페이'})]})), [396000, true]); const same = [...days, ...each('pos', ['14', '15', '22'])]; assert.deepEqual([of(D.build({raws: same})), out(same, 'same')], [[396000, true], 198000]);
});
/* 검수에서 재현된 것 (2026-12-23 밤). shaky: 읽은 금액을 아직 확인하지 않으신 파일의 줄 */
const shaky = rs => rs.map(r => ({...r, doubt: true})), H2of = l => G(l).inn, H1of = l => G(l, H1).inn, pay1 = (date, g, more = {}) => stuff(date, g, {src: 'hometax', ...more}), odd1 = (date, g, more = {}) => stuff(date, g, {src: 'odd', doubt: true, ...more}), bill1 = (date, g, more = {}) => bill('ii', date, '만든상사', g, more);
test('확인 전 파일에 적힌 공제와 세액이 확인하신 결제에 섞이지 않는다', () => {
  const plain = pay1('2026-06-10', 11000, {deduct: '', name: '처음보는가게'}), other = odd1('2026-06-10', 11000, {name: '처음보는가게'}), one1 = built([plain]), two = built([plain, other]), rev = built([other, plain]);
  assert.deepEqual([H1of(one1), H1of(two), H1of(rev), two.length, rev.length], [0, 0, 0, 1, 1]); assert.equal(H1of(built([plain, {...other, doubt: undefined}])), 1000, '확인하신 파일에 공제라고 적혀 있으면 믿는다');
  const less = [pay1('2026-06-10', 11000), odd1('2026-06-10', 11000, {vat: 10})]; assert.deepEqual([H1of(built(less)), H1of(built([...less].reverse()))], [1000, 1000]);
});
test('확인 전 파일의 결제가 계산서의 자리를 먼저 차지해 부가세를 두 번 빼게 하지 않는다', () => {
  const list = [bill1('2026-06-01', 110000), pay1('2026-06-03', 110000)], more = odd1('2026-06-01', 110000);
  for (const l of [list, [...list, more], [more, ...list]]) assert.equal(H1of(built(l)), 10000);
  // 취소도 확인하신 결제를 물린 것으로 본다
  const back = [pay1('2026-06-01', 110000), pay1('2026-06-20', -110000)]; for (const l of [back, [...back, odd1('2026-06-15', 110000)], [odd1('2026-06-15', 110000), ...back]]) assert.equal(H1of(built(l)), 0);
});
test('취소한 뒤에 다시 한 결제를 물린 결제로 보지 않는다', () => {
  const t = (time, again) => built([pay1('2026-06-30', 110000, {time: '10:00'}), pay1('2026-07-01', -110000, {time}), pay1('2026-07-01', 110000, {time: again}), bill1('2026-07-01', 110000)]);
  assert.deepEqual([H1of(t('09:00', '14:00')), H2of(t('09:00', '14:00'))], [10000, 0], '6월에 뺀 것을 7월에 되돌리고, 다시 한 결제는 계산서로 한 번 뺀다');
  assert.deepEqual([H1of(t('15:00', '14:00')), H2of(t('15:00', '14:00'))], [10000, 10000], '다시 한 결제를 물렸으면 계산서만 남는다');
});
test('나눠 낸 카드 결제를 모두 물리고 계산서는 그대로면, 물린 줄이 부가세를 다시 늘리지 않는다', () => {
  const split = [bill1('2026-06-30', 110000), pay1('2026-06-30', 44000), pay1('2026-06-30', 66000), pay1('2026-07-01', -44000), pay1('2026-07-01', -66000)];
  assert.deepEqual([H1of(built(split)), H2of(built(split))], [10000, 0]);
  // 물리고 다시 나눠 낸 것까지 있어도 한 번만 뺀다
  const again = [...split, pay1('2026-07-03', 44000), pay1('2026-07-03', 66000)]; assert.equal(H1of(built(again)) + H2of(built(again)), 10000);
  // 물린 뒤에 새로 끊은 계산서는 물린 결제의 것이 아니다
  const fresh = [pay1('2026-06-10', 44000), pay1('2026-06-10', 66000), pay1('2026-06-12', -44000), pay1('2026-06-12', -66000), bill1('2026-06-20', 110000)]; assert.equal(H1of(built(fresh)), 10000);
});
test('다른 곳에서 받은 지출증빙이나 카드 결제가, 계산서 대금을 이체한 것을 가리지 않는다', () => {
  const base = [bill1('2026-06-01', 110000), cash('2026-06-01', '만든상사', -110000), pay1('2026-06-20', 110000)], other = (more, date = '2026-06-01') => buy(date, 110000, {name: '다른문구', no: '9998877777', vat: 10000, deduct: 'yes', src: 'z', ...more});
  assert.deepEqual([H1of(built(base)), H1of(built([...base, other({cash: true})])), H1of(built([...base, other({card: '국민카드'})]))], [20000, 30000, 30000]);
  // 같은 곳에서 카드로 산 날 나간 돈은 체크카드로 빠진 같은 결제다
  assert.equal(H1of(built([bill1('2026-06-01', 110000), pay1('2026-06-02', 110000), cash('2026-06-02', '만든상사', -110000)])), 10000);
});
test('같은 곳에 같은 금액을 마흔 번 넘게 내도 계산서와 결제를 모두 짝짓는다', () => {
  const at = (from, i) => new Date(Date.parse(from) + i * 864e5).toISOString().slice(0, 10), list = Array.from({length: 45}, (_, i) => [bill1(at('2026-05-01', i), 110000, {ap: 'n' + i}), pay1(at('2026-06-20', i), 110000, {ap: 'p' + i})]).flat(), l = built(list);
  assert.equal(H1of(l) + H2of(l), 450000); assert.equal(D.live(l).length, 45);
});
test('면세였다가 일반과세자가 되면 하반기 부가세를 먼저 보이고, 그 기한이 지나면 면세로 지낸 기간을 보인다', () => {
  const to = (a, b) => [{from: '', kind: a}, {from: '2026-07-01', kind: b}], at = (k, ...days) => days.map(d => D.periods(d, k).filing?.key ?? '');
  assert.deepEqual(at(to('free', 'normal'), '2026-07-10', '2027-01-10', '2027-01-26', '2027-02-10', '2027-02-11'), ['', '2026H2', '2026H1', '2026H1', '']);
  assert.deepEqual(at(to('normal', 'free'), '2026-07-10', '2027-01-10', '2027-02-10', '2027-02-11'), ['2026H1', '2026H2', '2026H2', '']); assert.equal(D.periodOf('2026-10-01', to('normal', 'free')).deadline, '2027-02-10');
});
test('다 물린 현금영수증은 입금의 짝이 아니고, 끊은 날이 맞는 하나뿐인 짝도 묻지 않고 빼지 않는다', () => {
  const now = l => [G(l, H1).outG, l.filter(e => e.open).map(e => e.ask).join()], voided = built([slip('2026-06-10', 110000, {ap: '1'}), slip('2026-06-11', -110000, {ap: '1'}), cash('2026-06-10', '이손님', 110000)]); assert.deepEqual(now(voided), [110000, 'in']);
  const pair = [slip('2026-06-10', 110000, {ap: '1'}), cash('2026-06-10', '이손님', 110000)]; assert.deepEqual(now(built(pair)), [220000, 'dup']); assert.equal(G(agreed(pair), H1).outG, 110000);
  // 보낸 분이 달라도 한 번에 정한다
  const many = built([...pair, slip('2026-06-20', 55000, {ap: '2'}), cash('2026-06-20', '박손님', 55000)]); assert.equal(new Set(many.filter(e => e.ask === 'dup').map(e => e.group)).size, 1);
});
test('두 파일 가운데 세기로 한 매출도, 계산서와 같은 매출이라고 하시면 한 번만 센다', () => {
  const rs = [sale('2026-08-04', 110000, {src: 'a', file: 'a', ap: '1'}), sale('2026-08-04', 110000, {src: 'b', file: 'b', ap: '', card: ''}), bill('io', '2026-08-04', '이손님', 110000)]; assert.equal(G(built(rs)).outG, 330000); assert.equal(G(agreed(rs)).outG, 110000);
});
test('상호에 든 「지원금」은 지원금이 아니고, 낸 부가세는 적힌 해와 기수까지 본다', () => {
  const said = name => { const [e] = built([cash('2026-08-04', name, 1100000)]); return [e.io, !!e.free, e.ask || '']; }; assert.deepEqual([said('지원금속'), said('청년지원금'), said('소상공인지원금 지급')], [['in', false, 'in'], ['in', true, ''], ['in', true, '']]);
  const paid = (date, name) => { const [e] = built([cash(date, name, -500000)]); return [!!e.prepaid, e.ask || '']; };
  assert.deepEqual([paid('2026-04-08', '부가가치세 예정고지'), paid('2026-04-08', '부가가치세'), paid('2026-04-20', '부가가치세'), paid('2026-04-20', '2026.1기 부가가치세')], [[true, ''], [false, 'tax'], [true, ''], [true, '']]);
  for (const s of ['2025.1기 부가가치세', '25년 1기 부가가치세', '2025-1기 부가세', '202501 부가세']) assert.equal(paid('2026-04-20', s)[0], false, s);
});
test('수수료까지 꼭 맞던 입금도, 자리를 바꿔 더 많이 맞출 수 있으면 옮긴다', () => {
  const l = built([sale('2026-04-20', 100000, {ap: '1', fee: 1000}), sale('2026-04-27', 100000, {ap: '1b', fee: 1000}), sale('2026-05-02', 100000, {ap: '2', fee: 1000}), cash('2026-04-22', '신한카드', 99000), cash('2026-05-04', '신한카드', 99000), cash('2026-05-08', '신한카드', 99000)]); assert.deepEqual([G(l, H1).outG, l.filter(e => e.wait).length], [300000, 0]);
});
test('앞에 판 것을 물린 줄은 다른 물음에 답하셨어도 세액을 다시 여쭙지 않는다', () => {
  const rs = [sale('2026-06-20', 110000, {ap: '77', vat: 10000}), sale('2026-07-02', -110000, {ap: '77', vat: 0, zero: true})], [minus] = built(rs).filter(e => e.g < 0), l = built(rs, pick({[minus.id]: {ans: {v: 'other', ask: 'twice', to: 'x'}}}));
  assert.deepEqual([l.filter(e => e.open || e.ask).length, G(l).out], [0, 0], '적힌 세액이 0원이면 뺀 세금을 되돌려 드린다고 하지 않는다');
});
test('같은 금액의 계산서와 입금이 수천 건이어도 금세 짓는다', () => {
  const day = i => new Date(Date.UTC(2026, 6, 1) + (i % 90) * 864e5).toISOString().slice(0, 10), rs = Array.from({length: 1500}, (_, i) => [bill('io', day(i), '손님' + i, 110000, {ap: 'b' + i, no: ''}), cash(day(i + 3), '보낸이' + i, 110000, {id: 'c' + i})]).flat();
  const from = process.cpuUsage(), l = built(rs), spent = process.cpuUsage(from); assert.equal(l.length >= 1500, true); assert.ok((spent.user + spent.system) / 1e6 < 30, '걸린 시간 ' + (spent.user + spent.system) / 1e6);
});
test('과세로 판 것을 물린 몫이 더 큰 자료는 뒤에 견주어, 답하시기 전의 세금이 어느 답 뒤보다 작지 않다', () => {
  const rs = [sale('2026-07-13', -44000, {src: 'a', file: 'a', ap: '1', card: ''}), sale('2026-07-26', 44000, {src: 'a', file: 'a', ap: '2', card: '', free: true, vat: 0}), sale('2026-07-28', 330000, {src: 'b', file: 'b', ap: '', card: '', month: '2026-07', count: 2, mix: true, vat: 15000, taxed: 165000})];
  const due = l => { const v = G(l); return v.out - v.credit; }, first = due(built(rs)); assert.ok(first >= due(agreed(rs)), '같은 매출이라고 하신 뒤'); assert.ok(first >= due(agreed(rs, 'other')), '따로 판 것이라고 하신 뒤');
});
test('세액이 0원인 취소는 정하시기 전에 어느 자료를 셀지 고를 때도 부가세를 덜지 않는다', () => {
  // 0원 취소를 덜어 견주면 낱낱(330,000원)이 이겨, 면세라고 하신 뒤에 합계(462,000원)로 바뀌며 세금이 늘어난다
  const m = more => sale('2026-07-28', 0, {src: 'hc', file: 'h', ap: '', card: '', month: '2026-07', count: 2, cover: true, ...more}), rs = [sale('2026-07-10', 330000, {ap: '1'}), m({g: 330000, vat: 30000}), m({g: 132000, vat: 12000}), m({g: -220000, zero: true})];
  const due = l => { const v = G(l); return v.out - v.credit; }, l = built(rs), minus = rs[3].id; assert.equal(G(l).out, 42000); assert.ok(due(l) >= due(built(rs, new Map([[minus, {zero: {v: 'free', ask: 'zero'}}]])))); assert.ok(due(l) >= due(built(rs, new Map([[minus, {zero: {v: 'vat', ask: 'zero'}}]]))));
});
test('건별로 적은 지출은 확인하신 합계에서 먼저 뺀다. 확인 전인 합계에서 빼면 부가세를 두 번 빼 준다', () => {
  const m = (card, g, more) => buy('2026-07-31', g, {id: card, src: card, file: card, card, month: '2026-07', count: 3, deduct: 'yes', vat: g / 11, ...more}), item = buy('2026-07-05', 110000, {no: '1112233333', deduct: 'yes', vat: 10000});
  for (const doubt of [440000, 220000]) assert.equal(G(built([item, m('국민카드', doubt, {doubt: true}), m('신한카드', 330000)])).inn, 30000, '건별 1만 원과 확인하신 합계의 남은 2만 원');
});
test('국세청이 끊은 현금영수증이 달 합계에 들었으면, 합계에서도 그만큼은 발행 공제를 하지 않는다', () => {
  const slips = [row('cash', {date: '2026-07-10', g: 1100000, ap: 'Z01234567', src: 'a', file: 'a'}), row('cash', {date: '2026-07-11', g: 2200000, ap: 'G12345678', src: 'a', file: 'a'})], whole = row('cash', {date: '2026-07-31', month: '2026-07', count: 5, g: 4400000, ap: '', src: 'hc', file: 'h', cover: true});
  const v = G(built([...slips, whole])); assert.deepEqual([v.outG, v.slipG, v.credit], [4400000, 3300000, 42900]);
});
test('정하시기 전의 취소는 어느 자료를 셀지 고를 때도 매출을 덜지 않는다', () => {
  // 취소를 덜어 견주면 달 합계(132,000원)가 이겨, 취소만 같은 것이라고 하신 뒤(165,000원)보다 세금이 적게 보인다
  const a = sale('2026-07-10', 55000, {src: 'a', file: 'a'}), b = sale('2026-07-11', 110000, {src: 'b', file: 'b'}), back = sale('2026-07-12', -66000, {src: 'b', file: 'b'}), whole = sale('2026-07-31', 132000, {src: 'hc', file: 'h', card: '', month: '2026-07', count: 3, cover: true}), rs = [a, b, back, whole];
  const l = built(rs), at = id => l.find(e => e.raws[0].id === id), told = (r, v) => [r.id, {[D.fieldOf(at(r.id))]: {v, ask: at(r.id).ask, to: at(r.id).twin}}];
  assert.equal(G(l).out, 15000); for (const [x, y] of [['other', 'same'], ['other', 'other'], ['same', 'same'], ['same', 'other']]) assert.ok(G(built(rs, {choices: new Map([told(b, x), told(back, y)])})).out <= 15000, `${x} ${y}`);
});
test('확인 전 파일에만 있는 결제는 확인하신 취소의 짝이 되지 않고, 확인하신 결제와 더해 계산서에 꼭 맞으면 나눠 낸 대금이다', () => {
  const b = bill('ii', '2026-07-10', '만든상사', 110000), back = buy('2026-07-14', -110000, {name: '만든상사', no: '1112233333', ap: '6', vat: -10000, deduct: 'yes'}), unseen = buy('2026-07-10', 110000, {name: '만든상사', no: '1112233333', ap: '6', vat: 10000, src: 'odd', file: 'odd', doubt: true});
  assert.equal(G(built([b, back])).inn, 0); assert.equal(G(built([b, back, unseen])).inn, 0, '확인 전 파일을 넣었다고 되돌린 부가세가 사라지지 않는다');
  const paid = buy('2026-07-11', 66000, {name: '만든상사', no: '1112233333', vat: 6000, deduct: 'yes'}), rest = buy('2026-07-12', 44000, {name: '만든상사', no: '1112233333', vat: 4000, src: 'odd', file: 'odd', doubt: true});
  assert.equal(G(built([b, paid])).inn, 16000); assert.equal(G(built([b, paid, rest])).inn, 10000, '계산서 한 장을 둘로 나눠 냈다');
});
test('수수료까지 꼭 맞는 입금은 어림으로 맞는 다른 매출로 옮기지 않는다', () => {
  const far = sale('2026-08-07', 101000, {fee: 500, ap: '1'}), own = sale('2026-08-03', 99000, {fee: 500, ap: '2'}), l = built([far, own, cash('2026-08-06', '신한카드', 96000), cash('2026-08-10', '신한카드', 98500)]);
  assert.ok(l.find(e => e.raws.includes(own)).raws.some(r => r.g === 98500), '적힌 수수료를 뺀 금액이 그대로 들어온 매출이다');
});
test('부가세가 0원인 취소에 먼저 답하셨으면, 처음 판 것이 뒤에 와도 그 답을 지킨다', () => {
  const back = sale('2026-08-06', -110000, {ap: '5', zero: true}), first = sale('2026-08-05', 110000, {ap: '5', vat: 10000}), v = zero => G(built([back, first], zero ? pick({[back.id]: {zero: {v: zero, ask: 'zero'}}}) : {})).out;
  assert.deepEqual([v('free'), v('vat')], [10000, 0], '면세로 파신 것을 물렸다고 하셨으면 부가세를 덜지 않는다');
});
/* 확인 전 파일(dim)이 있는 장부의 세금. 답하시기 전, 맞다고 하신 뒤, 빼신 뒤를 나란히 센다. alone은 확인 전 줄이 든 지금 장부 하나로만 센 것이다 */
const onBooks = (list, day, kinds, shop = {}) => D.vatIn(list.map(raws => D.open({raws, kinds})), D.periodOf(day, kinds), {kinds, today: '2027-01-10', rate: 15, ...shop}).vat;
const pileOf = (sure, dim) => [[...sure, ...dim.map(r => ({...r, doubt: true}))], [...sure, ...dim], sure], alone = (sure, dim, day, kinds, shop) => onBooks(pileOf(sure, dim).slice(0, 1), day, kinds, shop).due;
const thrice = (sure, dim, day, kinds, shop) => { const [now, yes, no] = pileOf(sure, dim); return [[now, yes, no], [yes], [no]].map(l => { const v = onBooks(l, day, kinds, shop); return [v.due, v.credit]; }); };
test('확인하시기 전의 파일은 카드 공제나 면제를 늘리지 못한다', () => {
  const six = ['07', '08', '09', '10', '11', '12'].map(m => sale(`2025-${m}-05`, 110000000, {ap: m})), now = sale('2026-05-05', 11000000), early = sale('2025-01-05', 11000, {ap: 'e', src: 'y'});
  const [a, b, c] = thrice([...six, now], [early], '2026-05-01', 'normal', {born: '2024-05'}); assert.deepEqual([a[1], b[1], c[1]], [0, 143000, 0], '일월 자료가 맞다고 하셔야 앞 해 매출을 다 안다');
  const [d, e, f] = thrice([sale('2026-10-05', 16000000)], [sale('2026-01-05', 11000, {ap: 'e', src: 'y'})], '2026-12-01', 'simple'); assert.ok(d[0] > 0 && e[0] === 0 && f[0] > 0, '일월부터 팔았다고 확인하셔야 한 해 매출이 4,800만 원에 못 미친다');
  // 상반기의 확인 전 매출은 맞다고 하시면 한 해 1,000만 원인 공제를 먼저 쓴다
  const cap = thrice([sale('2026-09-05', 400000000)], [sale('2026-03-05', 400000000, {ap: 'e', src: 'y'})], '2026-12-01', 'normal', {born: '2026-01'}); assert.deepEqual(cap.map(x => x[1]), [4800000, 4800000, 5200000]);
  assert.deepEqual(thrice([...six, now], [], '2026-05-01', 'normal', {born: '2025-07'})[0], [857000, 143000]);
});
test('확인 전 파일이 확인하신 거래의 짝이나 견준 자료를 흔들어도 세금은 어느 답보다 적지 않다', () => {
  const no = '2223344444', b = (date, g, more = {}) => row('biz', {date, g, vat: Math.round(g / 11), name: '한빛상사', no, card: '', deduct: 'yes', src: 'b1', ...more}), m = (g, more) => row('biz', {date: '2026-05-01', month: '2026-05', g, vat: Math.round(g / 11), name: '합계', card: '', ap: '', deduct: 'yes', src: 'm1', ...more});
  const cases = {
    '나눠 낸 결제의 취소': ['2026-06-30', [b('2026-05-01', 110000, {ap: '1'}), b('2026-05-02', 220000, {ap: '2'}), bill('ii', '2026-05-10', '한빛상사', 330000, {no}), sale('2026-05-20', 2200000)], [b('2026-05-03', -110000, {ap: '1', src: 'b2'})]],
    '달 합계에서 덜어 낼 건별': ['2026-06-30', [b('2026-05-04', 110000, {ap: ''}), m(110000), sale('2026-05-20', 2200000)], [b('2026-05-06', -110000, {ap: '', name: '다른상회', no: '9998877777', vat: 0, deduct: 'no', src: 'b2'})]],
    '홈택스 달 합계와 견준 건별': ['2026-06-30', [row('card', {date: '2026-05-01', month: '2026-05', g: 110000, name: '합계', ap: '', card: '', cover: true, src: 'h'}), sale('2026-05-03', 99000, {ap: '1', vat: 1000, mix: true, taxed: 11000, src: 's'})], [sale('2026-05-04', 11000, {ap: '2', card: '삼성카드', src: 't'})]],
    '상반기에 먼저 쓴 공제': ['2026-12-31', [sale('2026-01-05', 440000000, {ap: '1'}), sale('2026-12-05', 440000000, {ap: '2'})], [sale('2026-05-05', 165000000, {ap: '3', src: 't'}), sale('2026-06-05', -110000000, {ap: '4', src: 't'})]],
  };
  const less = Object.entries(cases).filter(([word, [day, sure, dim]]) => { const [[now], [yes], [out]] = thrice(sure, dim, day, 'normal'); assert.ok(now >= Math.max(yes, out), word + JSON.stringify([now, yes, out])); return alone(sure, dim, day, 'normal') < Math.max(yes, out); });
  assert.deepEqual(less.map(x => x[0]), Object.keys(cases), '지금 장부 하나만 보면 적게 나온다');
});
test('확인 전 카드 파일의 승인번호는 확인하신 결제와 취소의 짝을 바꾸지 못한다', () => {
  const b = (date, g, more = {}) => row('biz', {date, g, name: '푸른상사', card: '', ap: '', deduct: 'yes', src: 'b1', ...more}), base = [bill('ii', '2026-07-01', '푸른상사', 110000), b('2026-06-29', 110000), b('2026-06-30', 110000), b('2026-07-01', -110000)], x = {deduct: undefined, ap: '99999999', src: 'b2', doubt: true};
  const of = rows => ['2026-03-01', '2026-09-01'].map(d => D.vatOf(D.build({raws: rows}), D.periodOf(d, 'normal')).inn), was = of(base);
  assert.deepEqual(of([...base, b('2026-06-29', 110000, x), b('2026-07-01', -110000, x)]), was); assert.deepEqual(D.build({raws: [...base, b('2026-06-29', 110000, x)]}).flatMap(e => e.raws).length, 5, '확인 전 줄도 그 거래에 함께 보인다');
});
test('물린 돈이 더 많은 달의 지출 합계는 더 큰 합계에 묻히지 않는다', () => {
  const m = (src, g, more = {}) => row('biz', {date: '2026-07-01', month: '2026-07', name: '합계', card: '신한카드', ap: '', g, vat: Math.round(g / 11), deduct: 'yes', src, file: src, ...more}), of = (...rows) => D.vatOf(D.build({raws: rows}), H2).inn, back = m('m1', -550000);
  assert.deepEqual([of(back), of(back, m('m2', 1100000, {vat: undefined, deduct: undefined, doubt: true})), of(back, m('m2', 1100000))], [-50000, -50000, 50000]);
  assert.equal(of(back, m('m2', -330000)), -50000, '물린 합계끼리는 가장 많이 물린 것만 센다'); assert.ok(of(back, m('m2', -880000, {doubt: true})) <= -50000, '확인 전 파일이 확인하신 합계를 밀어내지 못한다');
});
test('의료보건 일은 한 번에 뗄 소득세가 1,000원이 안 되면 떼지 않고, 다른 일은 그대로 뗀다', () => {
  assert.deepEqual([30000, 33333, 33334].map(n => D.wage(n, '2026-12-19', 'care').all), [0, 0, 1100]);
  assert.deepEqual([D.wage(30000, '2026-12-19', true).all, D.wage(30000, '2027-02-01', 'care').all, D.wage(40000, '2027-02-01', 'care').all, D.wage(40000, '2027-02-01').all], [990, 0, 1320, 880]);
  const why = keep => D.build({raws: [], pays: [{id: 'p', name: '정가상', work: '방문 간호', pay: 30000, date: '2026-12-19', send: 30000, keep}]})[0].why; assert.deepEqual([why('care'), why(true)], ['', '3.3%']);
});
test('2027년에도 3%를 떼는 일인지는 적으신 글이 아니라 고르신 대로 따른다', () => {
  assert.deepEqual([D.wage(1000000, '2027-02-01').send, D.wage(1000000, '2027-02-01', true).send, D.wage(1000000, '2026-12-31', true).send], [978000, 967000, 967000]);
  assert.deepEqual([undefined, true].map(keep => D.build({raws: [], pays: [{id: 'p', name: '정가상', work: '보험설계사 시험문제 검수', pay: 300000, date: '2027-02-01', send: 1, keep}]})[0].why), ['2.2%', '3.3%']);
});
test('우리카드와 하나카드의 매출은 승인번호와 금액이 우연히 같아도 한 결제로 합치지 않는다', () => {
  const of = (a, b) => D.vatOf(D.build({raws: [sale('2026-08-03', 110000, {ap: '40000001', card: a, src: 'p'}), sale('2026-08-04', 110000, {ap: '40000001', card: b, src: 'q'})]}), H2).outG;
  assert.deepEqual([of('우리카드', '하나카드'), of('우리카드', '우리카드'), of('우리카드', '비씨카드'), of('우리카드', '')], [220000, 110000, 110000, 110000]);
});
test('이름까지 닿는 계산서의 출금은 금액만 같은 카드 지출이 가져가지 못한다', () => {
  const doc = bill('ii', '2026-07-10', '한빛상사', 110000), sent = cash('2026-07-10', '한빛상사', -110000, {id: 'w'}), other = row('biz', {date: '2026-07-10', g: 110000, name: '만든식당', no: '9998877777', card: '신한카드', ap: '1', deduct: 'yes', src: 'c'});
  const of = (...raws) => D.build({raws, choices: new Map([['w', {cat: '접대'}]])}), ded = l => l.filter(e => e.raws[0].kind === 'ii').map(e => [e.cat, e.ded, e.raws.length]);
  assert.deepEqual(ded(of(doc, sent)), [['접대', false, 2]]); assert.deepEqual(ded(of(doc, sent, other)), [['접대', false, 2]]);
  assert.equal(D.build({raws: [sent, other]})[0].raws.length, 2, '계산서가 없으면 하나뿐인 카드 지출과 맞춘다');
});
test('섞어 판 것을 끝까지 다 물리면 어느 줄에 세액이 적혀 있든 부가세가 남지 않는다', () => {
  const m = sale('2026-08-05', 33000, {ap: '5', vat: 2000, mix: true, taxed: 22000}), back = (d, g, more) => sale(d, -g, {ap: '5', ...more}), out = (...l) => { const v = D.vatOf(D.build({raws: [m, ...l]}), H2); return [v.out, v.outG]; };
  const none = back('2026-08-10', 11000, {vat: undefined}), said = back('2026-08-11', 22000, {vat: -1000, mix: true, taxed: -11000}); assert.deepEqual([out(none, said), out(said, none), out(back('2026-08-10', 11000, {vat: undefined}))], [[0, 0], [0, 0], [2000, 22000]]);
});
test('지난해의 세금이라고 적혔거나 그 기에 처음 일반과세자가 되셨으면 미리 낸 부가세로 저절로 빼지 않는다', () => {
  const tax = (memo, kinds = 'normal', date = '2026-10-20') => { const e = D.build({raws: [cash(date, '국세', -330000, {memo})], kinds})[0]; return e.prepaid ? 'prepaid' : e.ask || ''; }, moved = [{from: '', kind: 'simple'}, {from: '2026-07-01', kind: 'normal'}];
  assert.deepEqual([tax('부가세 전년분'), tax('부가세 작년분'), tax('부가세 전기분'), tax('부가세 예정고지'), tax('부가세')], ['tax', 'tax', 'tax', 'prepaid', 'prepaid']);
  assert.deepEqual([tax('부가세 예정고지', moved), tax('부가세 예정고지', moved, '2027-04-20'), tax('부가세 예정고지', [{from: '', kind: 'normal'}, {from: '2026-07-01', kind: 'normal'}])], ['tax', 'prepaid', 'prepaid']);
});
test('비씨라고만 적힌 전표를 사이에 두고 우리카드와 하나카드의 매출을 한 결제로 합치지 않는다', () => {
  const s = (date, card, src) => sale(date, 110000, {ap: '12345678', card, src}), total = (...l) => G(built(l)).outG, [a, b, c] = [s('2026-08-01', '비씨카드', 'p'), s('2026-08-02', '우리카드', 'q'), s('2026-08-03', '하나카드', 'r')];
  assert.deepEqual([total(a, b, c), total(c, b, a), total(a, b), total(b, c)], [220000, 220000, 110000, 220000]);
});
test('「비씨(우리)」처럼 망과 함께 적은 카드도 저마다 다른 카드사로 가르고, 입금도 그 카드사의 매출에만 맞춘다', () => {
  const s = (date, card, src, more) => sale(date, 110000, {ap: '12345678', card, src, file: src, ...more}), total = (...l) => G(built(l)).outG, w = '비씨(우리)', h = 'BC(하나)';
  assert.deepEqual([total(s('2026-08-01', w, 'p'), s('2026-08-02', h, 'q')), total(s('2026-08-01', w, 'p'), s('2026-08-02', '우리카드', 'q')), total(s('2026-08-01', '비씨카드', 'p'), s('2026-08-02', w, 'q'))], [220000, 110000, 110000]);
  const paid = name => total(s('2026-08-03', '우리카드', 'p'), row('bank', {date: '2026-08-05', dir: 'in', name, g: 110000, acct: '1', memo: ''}));
  assert.deepEqual([paid('우리카드'), paid('비씨카드'), paid('하나카드'), paid('신한카드')], [110000, 110000, 220000, 220000], '하나카드가 넣은 돈은 우리카드로 판 것이 아니다');
  // 비씨라고만 적힌 줄과 카드의 이름까지 적힌 줄이 같은 결제이면 이름이 적힌 쪽을 남긴다. 다른 카드사의 합계와 같은 매출인지 여쭙지 않는다
  const l = built([s('2026-08-01', '비씨카드', 'p'), s('2026-08-02', '우리카드', 'q'), sale('2026-08-31', 330000, {ap: '', card: '하나카드', src: 'm', file: 'm', month: '2026-08', count: 3})]);
  assert.deepEqual([G(l).outG, l.some(e => e.ask === 'twice')], [440000, false]);
});
test('국세청이 끊은 현금영수증의 몫은, 면세라고 하신 줄이 아니라 부가세가 붙는 줄의 발행 공제에서 뺀다', () => {
  const m = (id, more) => row('cash', {id, date: '2026-07-31', month: '2026-07', count: 2, g: 1100000, ap: '', src: 'm', file: 'm', cover: true, ...more}), item = row('cash', {id: 'n', date: '2026-07-10', g: 1100000, ap: 'Z01234567', src: 'a', file: 'a'});
  const v = G(built([m('a1', {zero: true}), m('b1'), item], {choices: new Map([['a1', {zero: {v: 'free', ask: 'zero'}}]])}));
  assert.deepEqual([v.outG, v.slipG], [1100000, 0]);
});
test('같은 매출인지 여쭐 때는 견준 파일을 빠짐없이 말한다', () => {
  const each = [1, 2, 3, 4].map(n => sale('2026-08-0' + n, 11000, {ap: 'a' + n, src: 'f' + n, file: 'f' + n})), month = sale('2026-08-01', 88000, {month: '2026-08', name: '합계', src: 'm', file: 'm'}), e = built([...each, month]).find(x => x.ask === 'twice');
  assert.deepEqual([...e.mates].sort(), ['f1', 'f2', 'f3', 'f4']);
});
test('취소는 이름이 같은 카드사의 결제에 붙는다. 우리카드의 취소가 하루 앞의 하나카드 결제에 붙지 않는다', () => {
  const list = built([sale('2026-08-01', 110000, {ap: '1', card: '우리카드'}), sale('2026-08-02', 110000, {ap: '2', card: '하나카드'}), sale('2026-08-03', -110000, {ap: '3', card: '우리카드'})]);
  assert.equal(list.find(e => e.g < 0).sale?.raws[0].card, '우리카드');
});
test('접대비로 정하신 곳에서 물린 돈의 부가세는 저절로 지우지 않는다', () => {
  const place = '만든식당', b = (date, g, more) => row('biz', {date, g, vat: Math.round(g / 11), name: place, card: '신한카드', deduct: 'yes', ...more}), back = b('2026-08-20', -55000, {ap: '9'}), rules = new Map([['p:out:' + place, {cat: '접대'}]]), inn = more => G(built([back], more)).inn;
  assert.deepEqual([inn({rules}), inn({}), inn(pick({[back.id]: {cat: '접대'}}))], [-5000, -5000, 0], '그 줄에 손수 접대라고 적으셨을 때만 따른다');
  assert.equal(G(built([b('2026-08-19', 110000, {ap: '8'})], {rules})).inn, 0);
});
test('개인 돈이라고 정하신 이체와, 정하신 거래를 물린 줄은 여쭐 것으로 세지 않는다', () => {
  const buy2 = (date, g, ap) => row('biz', {date, g, vat: Math.round(g / 11), name: '쿠팡', card: '신한카드', ap}), a = buy2('2026-08-03', 55000, '7'), z = buy2('2026-08-05', -55000, '7'), asking = require('../src/solio-tax-answers.cjs').asking;
  for (const own of [true, false]) { const l = built([a, z], pick({[a.id]: {own}})); assert.deepEqual(l.map(e => [!!e.open, asking(e)]), [[false, false], [false, false]], String(own)); }
  const open = built([a, z]); assert.ok(open.some(asking), '정하시기 전에는 여쭌다');
});
test('통장에 「월세」「전기요금」「대출이자」처럼 무엇에 낸 돈인지만 적혀 있으면 사람 이름으로 보지 않고, 앞서 개인 돈이라고 하셨으면 그대로 개인 돈이다', () => {
  const book = (names, more) => D.build({raws: raws(F.bank(names.map((n, i) => [`2026-11-${10 + i} 09:00`, n, 50000 + i, 0, 9000000 - i]))), ...more}), said = l => l.map(e => [e.cat, e.ask || '', !!e.own].join());
  assert.deepEqual(said(book(['월세', '관리비', '전기요금', '한전', '국민연금', '대출이자', '통신비', '삼성화재', '로젠택배', '하이패스'])), ['월세', '월세', '전기와 수도', '전기와 수도', '보험', '수수료', '통신', '보험', '배송', '교통'].map(c => c + ',,false'));
  assert.deepEqual(said(book(['김이자', '전기수', '이자영', '한전수', '대한전기', '신한전자'])), Array(6).fill('그 밖에,out,false'), '사람과 가게의 이름은 여쭙는다');
  // 여쭙던 때에 「월세」를 개인 돈이라고 하셨으면 이제 여쭙지 않아도 개인 돈이다. 정하신 날부터 그곳만이고, 그 거래에 손수 하신 것이 먼저다
  const own = {rules: new Map([['o:월세', {ans: {v: 'own', from: '2026-11-11'}}]])}, list = book(['월세', '월세', '관리비'], own); assert.deepEqual(list.map(e => !!e.own), [false, true, false]);
  assert.deepEqual(book(['월세', '월세', '관리비'], {...own, choices: new Map([[list[1].id, {own: false}]])}).map(e => !!e.own), [false, false, false]);
  assert.deepEqual(D.build({raws: raws(F.bank([['2026-11-10 09:00', '이자', 0, 120, 1], ['2026-11-11 09:00', '김이자', 0, 50000, 1]]))}).map(e => [e.why || '', !!e.own, e.ask || ''].join()), ['예금 이자,true,', ',false,in']);
});
test('세액이 적힌 취소는 적힌 만큼만 덜고, 남은 세액은 세액이 없던 취소의 것이다', () => {
  const m = sale('2026-06-05', 33000, {ap: '5', vat: 2000, mix: true, taxed: 22000}), none = sale('2026-06-30', -11000, {ap: '5', vat: undefined}), said = (date, vat) => sale(date, -22000, {ap: '5', vat, mix: true, taxed: vat * 11}), H1 = D.periodOf('2026-06-01', 'normal');
  const of = (...l) => { const b = D.build({raws: [m, ...l]}); return [H1, H2].map(p => D.vatOf(b, p).out); };
  assert.deepEqual([of(none, said('2026-07-01', -1000)), of(none, said('2026-07-01', -2000)), of(none)], [[1000, -1000], [2000, -2000], [2000, 0]]);
  assert.deepEqual(of(sale('2026-06-20', -11000, {ap: '5', vat: -1000, mix: true, taxed: -11000}), sale('2026-07-02', -22000, {ap: '5', vat: undefined})), [1000, -1000]);
  // 면세로 판 것을 물렸다고 적힌 줄(세액 0원)이 사이에 있어도, 다 물렸으면 남는 세액이 없다
  const all = sale('2026-08-05', 44000, {ap: '6', vat: 2000, mix: true, taxed: 22000}), back = (d, g, vat) => sale(d, -g, {ap: '6', vat}); assert.equal(D.vatOf(D.build({raws: [all, back('2026-08-06', 11000), back('2026-08-07', 22000, 0), back('2026-08-08', 11000, -1000)]}), H2).out, 0);
});
