'use strict';
// 종이 영수증과 같은 결제 찾기(src/solio-receipt-match.cjs): 카드 내역, 현금영수증, 받은 계산서, 통장 출금, 두 번 찍은 같은 영수증. 자료는 모두 지어낸 값이다
const test = require('node:test');
const assert = require('node:assert/strict');
const {meet, place, twins, twinOf, twinFor, noted, apNear, fits, seatsOf} = require('../src/solio-receipt-match.cjs');
const {lines, spends, settle} = require('../src/solio-receipt.cjs');
const {papers} = require('../src/solio-tax-papers.cjs');

const slip = (more = {}) => ({id: 'a', date: '2026-12-03', time: '14:22', name: '온새미로 포장재', no: '9958113202', boss: '윤새봄', g: 140800, vat: 12800, ap: '00417266', card: '국민카드', pay: 'card', ...more});
const biz = (more = {}) => ({id: 'r', kind: 'biz', src: 'hometax', date: '2026-12-03', name: '(주)온새미로', no: '9958113202', g: 140800, vat: 12800, ...more});
const bank = (more = {}) => ({id: 'b', kind: 'bank', dir: 'out', date: '2026-12-04', name: '윤새봄', memo: '', g: 140800, ...more});
const met = (x, ...raws) => { const m = meet([x], raws).of.get(x.id); return m ? m.id : ''; };
const pairs = (slips, ...raws) => Object.fromEntries([...meet(slips, raws).of].map(([k, m]) => [k, m.id]));

test('승인번호는 꼭 같은 것과 한두 글자를 잘못 읽은 것, 다른 것을 가른다', () => {
  for (const [a, b, want] of [['00417266', '00417266', 2], ['417266', '00417266', 2], ['626841937', 'G26841937', 2], ['00417286', '00417266', 1], ['00477286', '00417266', 1], ['01234568', '1234567', 1], ['1234567', '12345678', 1], ['99999999', '00417266', -1], ['', '00417266', 0], ['123', '00417266', 0], ['00000000', '00000000', 0], ['00000000', '00417266', 0]]) for (const [x, y] of [[a, b], [b, a]]) assert.equal(apNear(x, y), want, `${x} ${y}`);
});
test('카드 내역에 있는 결제인지는 승인번호, 사업자번호, 가게 이름의 차례로 더 먼 날까지 본다', () => {
  const bare = {ap: '', no: '', name: '', card: ''}, far = d => new Date(Date.parse('2026-12-03') + d * 864e5).toISOString().slice(0, 10);
  for (const [what, x, r, days] of [['꼭 같은 승인번호', {no: '', name: '모르는곳'}, {ap: '00417266', no: '', name: '다른이름'}, 31], ['비슷한 승인번호', {no: '', name: '모르는곳'}, {ap: '00417286', no: '', name: '다른이름'}, 5], ['사업자번호', {ap: ''}, {name: '다른이름'}, 3], ['이름', {ap: '', no: ''}, {no: ''}, 1], ['금액만', {...bare, name: '모르는곳'}, {no: '', name: '다른이름'}, 0]]) for (const d of [0, 1, 2, 3, 4, 5, 6, 31, 32]) assert.equal(!!fits(slip(x), biz({...r, date: far(d)})), d <= days, `${what} ${d}일`);
  // 승인번호가 다르면 다른 결제다. 사업자번호나 카드사가 어긋나면 금액만 같은 것은 같은 결제가 아니다. 이름이 닿는 같은 날의 것은 같은 결제로 보되 여쭌다
  assert.equal(fits(slip(), biz({ap: '99999999'})), null); assert.equal(fits(slip({ap: '', name: '모르는곳', no: '9942730619'}), biz({name: '다른이름'})), null); assert.equal(fits(slip({ap: '', no: '', name: '모르는곳'}), biz({name: '다른이름', card: '신한카드'})), null); assert.ok(fits(slip({ap: '', no: '', name: '모르는곳'}), biz({name: '다른이름', card: 'KB국민'})));
  for (const [what, x, r, want] of [['다 같다', {}, {ap: '00417266'}, true], ['승인번호가 없는 파일', {}, {}, true], ['다른 카드사', {ap: ''}, {card: '신한카드'}, false], ['본점 번호', {ap: ''}, {no: '9942730619'}, false], ['본점 번호에 이름 한 글자', {ap: '', name: '온새비로포장'}, {no: '9942730619', name: '온새미로포장'}, false], ['결제대행의 번호와 이름', {ap: ''}, {no: '9942730619', name: '토스페이먼츠'}, false], ['둘 다 어긋남', {ap: ''}, {no: '9942730619', card: '신한카드'}, null], ['어긋나고 다음 날', {ap: ''}, {card: '신한카드', date: '2026-12-04'}, null], ['다음 날', {ap: ''}, {date: '2026-12-04'}, false], ['전날', {ap: ''}, {date: '2026-12-02'}, false], ['다음 날인데 승인번호가 비슷하다', {}, {date: '2026-12-04', ap: '00417286'}, true], ['시각이 닿는다', {ap: ''}, {time: '14:20'}, true], ['시각이 벌어졌다', {ap: ''}, {time: '18:40'}, false], ['시각을 0시로 채운 파일', {ap: ''}, {time: '00:00'}, true], ['승인번호만 비슷하다', {no: '', name: '모르는곳'}, {ap: '00417286', no: '', name: '다른이름'}, false]]) { const v = fits(slip(x), biz(r)); assert.equal(v && v.sure, want, what); }
  // 카드 전표는 카드 줄과, 현금영수증은 현금영수증 줄과 견준다
  assert.equal(fits(slip(), biz({cash: true})), null); assert.equal(fits(slip({pay: 'proof'}), biz()), null); assert.ok(fits(slip({pay: 'proof'}), biz({cash: true})));
});
test('간이영수증이라고 하셨어도 이름이나 번호가 닿는 카드 결제가 하루 안에 있으면 그 결제다', () => {
  for (const pay of ['plain', 'sent', 'home']) { assert.ok(fits(slip({pay}), biz())); assert.equal(fits(slip({pay}), biz({date: '2026-12-05'})), null); assert.equal(fits(slip({pay, no: '', name: '모르는곳'}), biz({name: '다른이름'})), null, '금액만 같은 것은 그 결제가 아니다'); }
});
test('종이로 받은 계산서와 비용으로만 적는 영수증은 받은 전자세금계산서와 한 건이다', () => {
  const ii = more => biz({kind: 'ii', src: undefined, ...more}); for (const pay of ['bill', 'note', 'plain', 'sent']) { const paper = ['bill', 'note'].includes(pay); assert.equal(fits(slip({pay}), ii()).sure, true, pay); assert.equal(fits(slip({pay}), ii({date: '2026-12-10'})).sure, false, pay); assert.equal(!!fits(slip({pay}), ii({date: '2026-12-31'})), !paper, `${pay} 다른 달 계산서일 수 있다`); assert.equal(fits(slip({pay}), ii({date: '2027-01-31'})), null, pay); }
  // 접대라고 하신 카드 전표와 소득공제용 현금영수증은 장부가 계산서와 묶지 못한다. 번호가 같으면 외상으로 사고 석 달 뒤에 내신 것까지 본다
  for (const more of [{cat: '접대'}, {pay: 'proof', cat: '접대'}, {pay: 'home'}]) { const x = m => slip({...more, ...m}); assert.equal(fits(x(), ii()).sure, true); for (const [date, m, want] of [['2026-12-10', {}, true], ['2026-10-19', {}, true], ['2026-08-25', {}, true], ['2026-08-24', {}, false], ['2026-10-18', {no: ''}, false], ['2027-01-17', {}, true], ['2027-01-18', {}, false]]) assert.equal(!!fits(x(m), ii({date})), want, JSON.stringify([more, date, m])); assert.equal(fits(x({back: true}), ii()), null); }
  assert.equal(fits(slip(), ii()), null, '그 밖의 카드 전표와 계산서는 장부가 맞춘다'); assert.equal(fits(slip({pay: 'bill'}), biz()), null); assert.equal(fits(slip({pay: 'bill', no: '', name: '모르는곳'}), ii()), null);
});
test('통장 출금은 가게 이름이나 대표자 이름이 닿으면 그 돈이다. 계좌로 보냈다고 하신 것은 이레까지 보고, 그런 출금이 하나뿐이면 이름을 몰라도 그 돈이다', () => {
  assert.equal(met(slip({pay: 'plain'}), bank()), 'b', '대표자 이름'); assert.equal(met(slip({pay: 'plain'}), bank({name: '인터넷뱅킹', memo: '온새미로'})), 'b', '적요에 적힌 가게 이름'); assert.equal(met(slip({pay: 'plain'}), bank({name: '모르는분'})), '', '현금으로 냈다고 하셨으면 이름이 닿아야 한다');
  assert.equal(met(slip({pay: 'plain'}), bank({date: '2026-12-06'})), 'b'); assert.equal(met(slip({pay: 'plain'}), bank({date: '2026-12-07'})), ''); assert.equal(met(slip({pay: 'sent'}), bank({date: '2026-12-10'})), 'b'); assert.equal(met(slip({pay: 'sent'}), bank({date: '2026-12-11'})), '');
  assert.equal(met(slip({pay: 'sent'}), bank({name: '모르는분'})), 'b', '그런 출금이 하나뿐이다'); assert.equal(met(slip({pay: 'sent'}), bank({name: '모르는분'}), bank({id: 'c', name: '다른분'})), '', '둘이면 어느 것인지 모른다'); assert.equal(met(slip({pay: 'sent'}), bank({name: '모르는분'}), bank({id: 'c'})), 'c', '둘이어도 이름이 닿는 것이 있으면 그것이다');
  // 증빙이 있는 것은 통장에 붙이지 않는다. 장부가 스스로 맞춘다
  for (const pay of ['card', 'proof', 'bill', 'note']) assert.equal(met(slip({pay}), bank()), '', pay); assert.equal(met(slip({pay: 'plain'}), bank({dir: 'in'})), ''); assert.equal(met(slip({pay: 'plain', back: true}), bank({g: -140800})), '');
  // 카드 내역에서 먼저 찾고, 거기 있으면 통장은 보지 않는다. 세금과 카드값으로 나간 돈은 가게에 낸 돈이 아니다
  assert.equal(met(slip({pay: 'plain'}), bank(), biz()), 'r'); assert.equal(met(slip({pay: 'sent'}), bank({name: '국세', memo: '부가가치세'})), ''); assert.equal(met(slip({pay: 'sent'}), bank({name: '신한카드'})), '');
});
test('파일의 줄 하나는 영수증 한 장에만 앉고, 더 센 근거가 있는 장부터 앉는다', () => {
  const a = slip({id: 'a', ap: '', no: ''}), b = slip({id: 'b'}), {of, took} = meet([a, b], [biz({ap: '00417266'})]); assert.deepEqual([...of.keys()], ['b']); assert.deepEqual([...took], ['r']);
  const two = meet([a, b], [biz({ap: '00417266'}), biz({id: 'r2', ap: '55500011'})]); assert.deepEqual([two.of.get('b').id, two.of.get('a').id], ['r', 'r2']);
  // 앞에서 앉은 자리는 비우지 않고, 다른 결제라고 하신 것은 앉히지 않는다
  assert.equal(meet([b], [biz()], new Set(['r'])).of.size, 0); assert.equal(met(slip({apart: true}), biz()), ''); assert.equal(meet([], [biz()]).of.size, 0); for (const k of ['date', 'g', 'name']) assert.equal(met(slip({[k]: k === 'g' ? 0 : ''}), biz()), '', k);
  // 같은 결제가 홈택스와 카드사 파일에 모두 있으면 두 줄 다 앉아, 다른 영수증이 남은 줄을 차지하지 않는다
  const both = meet([b, slip({id: 'c', ap: '', no: ''})], [biz(), biz({id: 'k', src: 'kb', ap: '00417266', no: ''})]); assert.deepEqual([...both.took].sort(), ['k', 'r']); assert.equal(both.of.has('c'), false);
  assert.deepEqual(meet([b], [biz()]).of.get('b'), {id: 'r', kind: 'biz', src: 'hometax', date: '2026-12-03', name: '(주)온새미로', sure: true});
});
test('자리를 못 얻은 장은, 앉은 장이 근거가 약해지지 않는 다른 자리로 옮길 수 있으면 그 자리를 받는다', () => {
  const bare = {ap: '', no: '', card: ''}, a = slip({...bare, id: '3일'}), b = slip({...bare, id: '4일', date: '2026-12-04'}), late = [biz({id: 'f4', no: '', date: '2026-12-04'}), biz({id: 'f5', no: '', date: '2026-12-05'})];
  // 이틀 잇달아 같은 금액을 냈고, 카드사 파일에는 매입일로 하루씩 늦게 적혔다. 어느 장을 먼저 받았든 둘 다 앉는다
  assert.deepEqual(pairs([b, a], ...late), {'3일': 'f4', '4일': 'f5'}); assert.deepEqual(pairs([a, b], ...late), {'3일': 'f4', '4일': 'f5'});
  // 파일의 한 줄에만 사업자번호가 있어도, 옮겨 앉으면 둘 다 앉는다. 하나라도 남으면 결제 둘을 셋으로 센다
  assert.deepEqual(pairs([slip({id: '1일', ap: '', date: '2026-12-01'}), slip({id: '2일', ap: '', date: '2026-12-02'})], biz({id: 'f2', date: '2026-12-02'}), biz({id: 'f3', no: '', date: '2026-12-03'})), {'1일': 'f2', '2일': 'f3'});
  // 승인번호가 꼭 같은 결제가 비슷한 결제보다 먼저다
  assert.equal(met(slip({ap: '12345679'}), biz({id: '비슷', ap: '12345678'}), biz({id: '같다', ap: '12345679'})), '같다'); assert.deepEqual(pairs([slip({id: 'a', ap: '12345678'}), slip({id: 'b', ap: '12345679'})], biz({id: '9', ap: '12345679'}), biz({id: '8', ap: '12345678'})), {a: '8', b: '9'});
  // 승인번호로 앉은 장은 이름만 닿는 자리로 내주지 않는다
  assert.deepEqual(pairs([a, slip({id: '번호'})], biz({ap: '00417266'}), biz({id: 'r2', date: '2026-12-08'})), {번호: 'r'});
  // 한 장이 두 결제를 함께 차지하지 않는다. 결제대행사 이름으로 적힌 줄은 그 가게의 영수증이 받는다
  assert.deepEqual(pairs([slip({...bare, id: '가람', name: '가람문구'}), slip({...bare, id: '봄꽃', name: '봄꽃화원'})], biz({id: 'A', src: 'a', no: '', name: '가람문구'}), biz({id: 'B', src: 'b', no: '', name: '토스페이먼츠'})), {가람: 'A', 봄꽃: 'B'});
});
test('두 파일에 함께 있는 결제는 한 자리다. 한쪽 줄에만 적힌 승인번호로도 다른 결제를 알아본다', () => {
  const two = [biz({id: 'h'}), biz({id: 'k', src: 'kb', no: '', ap: '55500011'})]; assert.equal(met(slip(), ...two), '', '카드사 파일의 승인번호가 다르다'); assert.equal(met(slip({ap: '55500011'}), ...two), 'h'); assert.equal(met(slip({ap: ''}), ...two), 'h');
  // 앞에서 한 줄이라도 앉은 결제에는 다시 앉지 않는다
  assert.equal(meet([slip({ap: ''})], two, new Set(['k'])).of.size, 0);
});
test('자리를 묶는 조건은 장부가 카드 내역을 한 결제로 합치는 것과 같다', () => {
  // 지어낸 줄 300판. 같은 날과 금액에 가게, 번호, 승인번호, 카드사, 출처가 마구 섞여도 장부의 거래와 자리가 한 줄까지 같아야 한다
  let seed = 7; const pick = list => list[(seed = (seed * 48271) % 2147483647) % list.length], sets = l => l.map(x => x.map(r => r.id).sort().join()).sort();
  for (let n = 0; n < 300; n++) {
    const raws = Array.from({length: 9}, (_, i) => ({id: 'r' + i, kind: 'biz', src: pick(['hometax', 'kb', 'cash']), date: pick(['2026-12-03', '2026-12-03', '2026-12-04']), time: pick(['', '', '10:00', '15:30']), name: pick(['온새미로', '(주)온새미로 서울', '별빛문구', '토스페이먼츠', '두레박그릇']), no: pick(['', '9958113202', '9942730619']), ap: pick(['', '', '00417266', '55500011']), card: pick(['', '국민카드', '신한카드']), g: 11000, vat: 1000, ...(pick([0, 0, 0, 1]) ? {cash: true} : {}), ...(pick([0, 0, 0, 1]) ? {doubt: true} : {})}));
    assert.deepEqual(sets(seatsOf(raws).map(s => s.rows)), sets(papers(raws).list.map(e => e.raws)), String(n));
  }
});
test('카드 내역의 거래에 접대라고 덧붙이는 줄은 언제나 그 거래에 붙고, 따로 선 거래가 되지 않는다', () => {
  const t = {id: 't', kind: 'biz', date: '2026-12-03', name: '온새미로', g: 140800, deduct: 'no'}, pay = (id, more) => biz({id, time: '', ...more}), out = (list, raws) => { const {lines, stuck} = place(list, raws); return [lines.map(l => `${l.id} ${l.src}`), [...stuck.keys()]]; };
  // 같은 날 같은 가게에서 같은 금액을 두 번 내셨고, 뒤의 것만 접대라고 하셨다. 승인번호로 가릴 수 있으면 제 결제에 붙인다
  const far = [pay('a', {ap: '00417266'}), pay('b', {ap: '55500011'})]; assert.deepEqual(out([[{...t, ap: '55500011'}, far[1]]], far), [['t receipt'], []]);
  // 가릴 것이 없는 두 결제는 어느 쪽에 붙여도 장부가 같다. 둘 다 접대면 하나씩 붙는다
  const same = [pay('a'), pay('b')]; assert.deepEqual(out([[t, same[1]]], same), [['t receipt'], []]); assert.deepEqual(out([[t, same[0]], [{...t, id: 'u'}, same[1]]], same), [['t receipt', 'u receipt'], []]);
  // 번호 하나만 다른 두 결제인데 덧붙일 줄에는 가릴 것이 없으면, 남의 결제에 붙이지 않고 못 붙였다고 말한다
  assert.deepEqual(out([[t, far[1]]], far), [[], ['t']]);
  // 두 파일에 함께 있는 결제와 한 파일에만 있는 결제가 섞여도 제 결제에 붙는다
  const mixed = [pay('a', {ap: '00417266'}), pay('b', {ap: '55500011'}), pay('c', {src: 'kb', no: ''})]; assert.deepEqual(out([[{...t, ap: '55500011'}, mixed[1]]], mixed), [['t receipt'], []]);
  // 지어낸 줄 500판. 장부의 거래 수가 그대로고, 덧붙인 거래는 모두 부가세를 빼지 않는다
  let seed = 11, n = 0; const pick = list => list[(seed = (seed * 48271) % 2147483647) % list.length], book = (rows, more) => papers([...rows, ...more.map(r => ({time: '', ...r, id: 'receipt:' + r.id, part: 'receipt'}))]).list;
  for (let i = 0; i < 500; i++) {
    const raws = Array.from({length: 7}, (_, k) => ({id: 'biz:' + k, kind: 'biz', src: pick(['hometax', 'kb', 'cash']), date: pick(['2026-12-03', '2026-12-03', '2026-12-04']), time: pick(['', '', '10:00', '15:30']), name: pick(['온새미로', '(주)온새미로 서울', '별빛문구', '토스페이먼츠', '두레박그릇']), no: pick(['', '9958113202', '9942730619']), ap: pick(['', '', '00417266', '55500011']), card: pick(['', '국민카드', '신한카드']), g: 11000, vat: 1000, ...(pick([0, 0, 0, 1]) ? {cash: true} : {}), ...(pick([0, 0, 0, 0, 1]) ? {doubt: true} : {})}));
    const val = () => ({date: pick(['2026-12-03', '2026-12-04']), time: pick(['', '10:00', '15:30', '18:40']), name: pick(['온새미로', '별빛문구', '두레박그릇', '가람문구']), no: pick(['', '9958113202', '9942730619']), ap: pick(['', '00417266', '55500011', '77700022']), g: 11000, vat: 1000, pay: pick(['card', 'card', 'proof']), ...(pick([0, 1]) ? {cat: '접대'} : {})});
    const things = {slip: Array.from({length: 5}, (_, k) => ({id: 's' + k, state: 'ok', val: val()}))}, {met, treats} = settle(things, raws), all = lines(things, raws), list = book(raws, all), like = r => JSON.stringify({...r, id: '', time: ''}); n += treats.size;
    assert.equal(list.length, book(raws, all.filter(r => !treats.has(r.id))).length, `${i} 거래 수`);
    for (const id of treats) { const e = list.find(e => e.raws.some(r => r.id === 'receipt:' + id)); const his = raws.find(r => r.id === met.of.get(id).id); assert.ok(e.raws.some(r => !r.part && like(r) === like(his)), `${i} 제 거래에 붙는다`); if (e.raws.some(r => !r.doubt)) assert.equal(e.ded, false, `${i} 빼지 않는다`); }
  }
  assert.ok(n > 300, String(n));
});
test('취소 전표에 새 승인번호가 적혀 있어도 나머지가 닿으면 같은 거래다', () => {
  const back = more => slip({back: true, ap: '12345678', ...more}), row = more => biz({g: -140800, ap: '87654321', ...more}); assert.equal(met(back(), row()), 'r'); assert.equal(met(back({no: '', name: '모르는곳'}), row({date: '2026-12-04'})), '', '금액만 같고 날이 다르다');
  assert.equal(twinOf(back(), back({id: 'b', ap: '87654321'})), true); assert.equal(twinOf(slip({ap: '12345678'}), slip({id: 'b', ap: '87654321'})), false, '산 전표는 번호가 다르면 다른 거래다');
});
test('달이나 하루의 합계, 갈래가 더한 줄은 결제 하나가 아니다. 돌려받은 전표는 물린 줄과 견준다', () => {
  assert.equal(met(slip(), biz({month: '2026-12'})), ''); assert.equal(met(slip(), biz({sum: true})), ''); assert.equal(met(slip(), biz({part: 'receipt'})), ''); assert.equal(met(slip({back: true}), biz()), ''); assert.equal(met(slip({back: true}), biz({g: -140800})), 'r');
});
test('다른 결제라고 하신 영수증은 장부가 다시 한 건으로 합치지 않을 출처로 적는다', () => {
  const one = (x, raws, more) => { const {lines, stuck} = place([[{id: 'x', kind: 'biz', date: x.date, name: x.name, g: x.g, no: x.no, vat: x.vat, ...(x.pay === 'proof' ? {cash: true} : {})}, null, more]], raws); return lines.length ? lines[0].src : [...stuck.values()][0].id; };
  assert.equal(one(slip(), [biz()]), 'hometax'); assert.equal(one(slip(), [biz({date: '2026-12-04'})]), 'receipt'); assert.equal(one(slip(), [biz({cash: true, src: 'cash'})]), 'receipt'); assert.equal(one(slip({pay: 'proof'}), [biz({cash: true, src: 'cash'})]), 'cash'); assert.equal(one(slip(), []), 'receipt');
  // 같은 날 같은 금액의 다른 가게 줄이 먼저 있어도, 장부가 합칠 그 가게의 줄을 본다
  const x = slip({name: '봄꽃화원', no: ''}), rows = [biz({id: 'A', src: 'a', name: '가람문구'}), biz({id: 'B', src: 'b', no: '', name: '봄꽃화원'})]; assert.equal(one(x, rows), 'b'); assert.equal(one(slip({name: '모르는곳', no: ''}), rows), 'receipt'); assert.equal(one(slip({name: '모르는곳'}), rows), 'a', '번호가 같다');
  const line = {id: 'receipt:a', kind: 'biz', src: one(x, rows), date: x.date, time: '', name: x.name, g: x.g, vat: x.vat}; assert.equal(papers([...rows, line].map(r => ({time: '', ...r}))).list.length, 3, '장부도 세 거래로 센다');
  // 출처가 다른 두 결제와 모두 닿으면 출처만으로는 가르지 못한다. 읽은 승인번호나 카드사까지 실어 보고, 그것도 없으면 못 세웠다고 말한다
  const both = [biz({id: 'P', src: 'a', ap: '11111111'}), biz({id: 'Q', src: 'b', ap: '22222222'})]; assert.equal(one(slip(), both), 'P'); assert.equal(one(slip(), both, {ap: '33333333'}), 'receipt'); assert.equal(place([[{id: 'x', kind: 'biz', date: '2026-12-03', name: '온새미로', g: 140800}, null, {ap: '33333333', card: '국민카드'}]], both).lines[0].card, undefined, '카드사는 꼭 있어야 할 때만 싣는다');
  // 이 갈래의 줄끼리도 합쳐지지 않는다. 한 줄은 파일의 결제와 갈라 서고, 다른 줄은 이름이 앞의 줄과만 닿는다
  const pg = [biz({name: '토스페이먼츠', no: '9942730619', src: 'X'})], put = [{id: 'p', name: '토스페이먼츠 푸른문구'}, {id: 'q', name: '푸른문구'}].map(v => [{kind: 'biz', date: '2026-12-03', g: 140800, vat: 12800, ...v}, null]), {lines: own} = place(put, pg); assert.equal(papers([...pg, ...own.map(r => ({...r, id: 'receipt:' + r.id}))].map(r => ({time: '', ...r}))).list.length, 3);
});
test('장부가 갈라 세우지 못하는 영수증도 사라지지 않는다. 부가세를 빼지 않는 비용으로 적고, 돌려받은 전표만 그 취소와 한 건으로 센다', () => {
  const raws = [biz({id: 'P', src: 'a', ap: '11111111'}), biz({id: 'Q', src: 'b', ap: '22222222'})], val = {date: '2026-12-03', name: '온새미로', no: '9958113202', g: 140800, vat: 12800, pay: 'card'}, things = more => ({slip: [{id: 'x', state: 'ok', val, ...more}]});
  const alone = things({apart: true}); assert.deepEqual(lines(alone, raws), []); const [cost] = spends(alone, raws); assert.deepEqual([cost.id, cost.g, cost.why, cost.got], ['x', 140800, '카드 내역과 겹침', undefined]); assert.match(cost.say, /부가세는 빼지 않고 비용으로만/); assert.equal(settle(alone, raws).fate({id: 'x', ...val}).vat, 0);
  // 셋을 내셨고 파일에는 둘만 있다. 앞의 둘이 파일의 결제에 앉아 셋째는 갈 곳이 없다
  const many = more => ({slip: ['x', 'y', 'z'].map((id, i) => ({id, state: 'ok', val: {...val, ...more, time: ['09:00', '13:00', '18:00'][i]}}))}), three = many(), s = settle(three, raws); assert.deepEqual([s.on.map(x => x.id), s.met.of.size, lines(three, raws), spends(three, raws).map(x => [x.id, x.g, x.why])], [['z'], 2, [], [['z', 140800, '카드 내역과 겹침']]]);
  const undone = raws.map(r => ({...r, g: -r.g, vat: -r.vat})), back = many({back: true}), u = settle(back, undone); assert.deepEqual([u.on.length, lines(back, undone), spends(back, undone), [...u.met.of.values()].map(m => m.sure).sort()], [0, [], [], [false, true, true]]);
});
test('두 번 찍은 같은 영수증은 증빙이 센 쪽 하나만 남긴다', () => {
  const a = slip({id: 'a', pay: 'plain', ap: '', card: ''}), b = slip({id: 'b'}); assert.deepEqual([...twins([a, b])], [['a', 'b']]); for (const list of [[b, {...a, two: ['b']}], [{...b, two: ['a']}, a], [a, {...b, two: ['a']}]]) assert.deepEqual([...twins(list)], [], '다른 영수증이라고 하신 것은 어느 쪽에 적혔든 다른 것이다'); assert.deepEqual([...twins([b, {...a, two: ['b']}, {...b, id: 'c'}])], [['c', 'b']], '그래도 다시 찍은 사진은 알아본다'); assert.deepEqual([...twins([b, {...b, id: 'c'}, {...b, id: 'd'}])], [['c', 'b'], ['d', 'b']]);
  for (const [more, want] of [[{}, true], [{date: '2026-12-13'}, true], [{date: '2027-01-13'}, false], [{date: '2026-12-04', ap: ''}, false], [{date: '2026-12-04', ap: '00417286'}, false], [{ap: '00417286'}, true], [{ap: '00417286', time: '18:00'}, false], [{g: 140801}, false], [{back: true}, false], [{ap: '99999999'}, false], [{ap: '', no: '9942730619', time: '14:40'}, false], [{ap: '', no: '9942730619'}, true], [{ap: '', time: '18:00'}, false], [{ap: '', time: '15:10'}, true], [{ap: '', no: '', name: '다른가게', time: ''}, false], [{ap: '', no: '', name: ''}, true]]) assert.equal(twinOf(slip(), slip({id: 'b', ...more})), want, JSON.stringify(more));
  assert.equal(twinOf(slip({g: 0}), slip({g: 0})), false);
  // 다른 영수증이라고 하신 두 장은, 셋째 장이 둘 다와 닮아도 한 건으로 줄지 않는다
  const plain = more => slip({ap: '', card: '', pay: 'plain', ...more}); assert.deepEqual([...twins([plain({id: 'A', two: ['B']}), plain({id: 'B'}), plain({id: 'C', pay: 'proof'})])], [['A', 'C']]);
  // 시각이 멀어 다른 거래인 두 장도 그 사이의 장이 이어 붙이지 않는다
  const at = (id, time) => plain({id, time}); assert.deepEqual([...twins([at('A', '10:00'), at('B', '11:40'), at('C', '13:20')])], [['B', 'A']]);
});
test('계산서와 그 대금을 내셨거나 함께 받으신 영수증은 날이 달라도 45일까지 같은 거래로 보고, 가게가 닿지 않으면 다른 거래다', () => {
  const bill = more => slip({id: 'n', pay: 'bill', ap: '', card: '', time: '', ...more}), till = more => slip({id: 'p', pay: 'plain', ap: '', card: '', ...more});
  for (const [b, p, want] of [[{date: '2026-12-10'}, {}, true], [{date: '2027-01-17'}, {}, true], [{date: '2027-01-18'}, {}, false], [{date: '2026-12-10', no: '9942730619', name: '다른곳'}, {}, false], [{date: '2026-12-10'}, {no: ''}, true], [{date: '2026-12-10'}, {no: '', name: '모르는곳'}, false], [{date: '2026-12-10'}, {pay: 'sent'}, true], [{date: '2026-12-10'}, {pay: 'home'}, true], [{date: '2026-12-10'}, {pay: 'card'}, true], [{date: '2026-08-25'}, {pay: 'card'}, true], [{date: '2026-08-24'}, {pay: 'card'}, false], [{date: '2026-08-25'}, {pay: 'card', no: ''}, false], [{date: '2026-08-25'}, {}, false], [{date: '2027-01-18'}, {pay: 'card'}, false], [{date: '2026-12-10', no: '9942730619'}, {pay: 'card'}, false], [{date: '2026-12-10', pay: 'note'}, {}, true], [{date: '2026-12-10'}, {two: ['n']}, false], [{date: '2026-12-10', pay: 'plain'}, {}, false]]) for (const [a, c] of [[bill(b), till(p)], [till(p), bill(b)]]) assert.equal(twinOf(a, c), want, JSON.stringify([b, p]));
  // 계산서 한 장에는 간이영수증 한 장만 붙는다. 날이 다른 두 간이영수증은 서로 다른 거래다
  assert.deepEqual([...twins([till(), till({id: 'q', date: '2026-12-08'}), bill({date: '2026-12-10'})])], [['q', 'n']], '가까운 날의 것이 붙는다');
});
test('카드 전표와 계산서는 둘 다 남겨 장부가 묶게 하고, 장부가 묶지 못하는 것만 한 장으로 줄인다', () => {
  const bill = more => slip({id: 'n', pay: 'bill', ap: '', card: '', time: '', ...more}), card = more => slip({id: 'c', ...more}), till = more => slip({id: 'p', pay: 'plain', ap: '', card: '', ...more}), of = (...l) => Object.fromEntries(twins(l));
  for (const date of ['2026-12-03', '2026-12-20']) for (const pay of ['card', 'proof']) { assert.deepEqual(of(bill({date}), card({pay})), {}); assert.deepEqual(of(bill({date, back: true}), card({pay, back: true, cat: '접대'})), {}, '돌려받은 것은 둘 다 장부의 줄이다'); for (const l of [[bill({date}), card({pay, cat: '접대'})], [bill({date, cat: '접대'}), card({pay})], [bill({date}), card({pay, cat: '접대'}), till()], [bill({date}), card({pay}), till({cat: '접대'})]]) assert.deepEqual([...new Set(Object.values(of(...l)))], ['c'], '한 장이라도 접대면 카드 전표 하나만 남는다'); }
  assert.deepEqual(of(card({pay: 'home', id: 'h'}), bill({date: '2026-12-20'})), {h: 'n'}); assert.deepEqual(of(till(), bill({date: '2026-12-20'}), card({date: '2026-12-15'})), {p: 'n'}, '명세서를 먼저 받고 카드로 내신 뒤 계산서를 받으셨다');
  // 같은 곳에서 같은 금액을 두 번 사셨다. 접대는 뒤의 것인데 앞의 계산서를 가져가면 앞의 부가세가 사라진다
  const [c1, c2, n1, n2] = [card({id: 'c1', no: ''}), card({id: 'c2', date: '2026-12-10', ap: '55500011', cat: '접대'}), bill({id: 'n1'}), bill({id: 'n2', date: '2026-12-08'})]; assert.deepEqual(of(c1, c2, n1), {}); assert.deepEqual(of(n2, c2, n1, c1), {n2: 'c2'}); assert.deepEqual(of(c2, n2), {n2: 'c2'});
  // 여쭐 때 말하는 짝은 누르신 뒤에 묶이는 것과 같다
  assert.equal(twinFor(card(), [bill()]), null); assert.equal(twinFor(card(), [bill({cat: '접대'})]).id, 'n'); assert.equal(twinFor(till(), [card({date: '2026-12-15'}), bill({date: '2026-12-20'})]).id, 'n'); assert.equal(twinFor(bill(), [till({id: 'q', date: '2026-12-01'}), card({pay: 'home', id: 'h'})]).id, 'h', '여럿이면 센 증빙부터'); assert.equal(twinFor(card({g: 0}), [card({id: 'd', g: 0})]), null);
});
test('카드로 내신 것의 계산서가 있는지는 같은 금액과 같은 가게로 본다', () => {
  const ii = more => ({id: 'i', kind: 'ii', date: '2026-12-10', name: '온새미로 포장재', no: '9958113202', g: 140800, vat: 12800, ...more}), has = (r, slips = [], more = {}) => noted(slip(more), r ? [r] : [], slips);
  assert.deepEqual([has(ii()), has(ii({no: '1112233333'})), has(ii({no: '', name: '다른곳'})), has(ii({g: 1000})), has(ii({date: '2027-04-10'})), has(biz())], [true, true, false, false, false, false]); assert.equal(has(ii(), [], {back: true}), false); assert.equal(has(ii({g: -140800}), [], {back: true}), true);
  assert.deepEqual([has(null, [slip({id: 'n', pay: 'bill', date: '2026-12-10'})]), has(null, [slip({id: 'n', pay: 'card'})]), has(null, [slip({id: 'n', pay: 'note', back: true})])], [true, false, false]);
});
test('지어낸 실제 거래 500판에서 장부의 거래 수가 진짜와 맞고, 틀린 짝은 거의 모두 여쭌다', () => {
  let seed = 5; const rnd = n => (seed = (seed * 48271) % 2147483647) % n, pick = l => l[rnd(l.length)], odds = p => rnd(1000) < p * 1000, two = n => String(n).padStart(2, '0');
  const SHOPS = [['온새미로 포장재', '9958113202'], ['별빛문구', '9942730619'], ['두레박그릇', '9960144029', '9913276041'], ['다온마트 강남점', '9970128830'], ['다온마트 홍대점', '9914412027'], ['가람철물', '']], CARDS = ['국민카드', '신한카드'], n = {rounds: 0, right: 0, quiet: 0, pairs: 0, asked: 0};
  for (let i = 0; i < 500; i++) {
    const raws = [], slip = [], of = new Map(), base = new Map();
    for (let k = 0, all = 1 + rnd(4); k < all; k++) {
      const [name, no, hq] = pick(SHOPS), day = 1 + rnd(8), date = `2026-12-${two(day)}`, time = `${two(9 + rnd(11))}:${two(rnd(60))}`, g = pick([11000, 11000, 33000]), card = pick(CARDS), cash = odds(.15), ap = (odds(.2) ? '0' : '3') + String(1000000 + rnd(8999999)), pg = odds(.06), put = r => { of.set(r.id, k); base.set(k, 1); raws.push({kind: 'biz', time: '', g, vat: g / 11, name: pg ? '토스페이먼츠' : name, ...r}); };
      if (odds(.6)) put({id: 'biz:' + rnd(1e9), src: cash ? 'cash' : 'hometax', date, no: hq && odds(.5) ? hq : no, ...(cash ? {cash: true, ap} : {card})});
      if (odds(.5) && !cash) put({id: 'biz:' + rnd(1e9), src: card, date, time: odds(.5) ? time : '', no: '', card, ap: ap.replace(/^0/, ''), ...(odds(.1) ? {doubt: true} : {})});
      if (odds(.7)) { const id = `s${k}`; of.set('receipt:' + id, k); slip.push({id, state: 'ok', val: {date, ...(odds(.9) ? {time} : {}), name: odds(.1) ? name.replace(/[빛박온]/, '씨') : name, ...(odds(.85) ? {no} : {}), g, vat: g / 11, pay: cash ? 'proof' : 'card', ...(odds(.9) ? {ap: odds(.15) ? ap.slice(0, 5) + (Number(ap[5]) + 1) % 10 + ap.slice(6) : ap} : {}), ...(odds(.3) || cash ? {} : {card}), ...(odds(.1) ? {cat: '접대'} : {})}}); }
    }
    if (!slip.length) continue;
    const things = {slip}, s = settle(things, raws), own = lines(things, raws).map(r => ({time: '', ...r, id: 'receipt:' + r.id, part: 'receipt'})), cost = spends(things, raws), group = l => l.map(e => e.raws.filter(r => !r.part).map(r => r.id).sort().join()).filter(Boolean).sort(), all = papers([...raws, ...own]).list;
    // 늘 지킬 것: 맞다고 하신 장은 꼭 한 자리에 있고, 파일의 결제는 앞과 똑같이 묶이고, 새로 적은 줄은 혼자 선다
    for (const x of slip) assert.equal([s.on.some(y => y.id === x.id) && [...own.map(r => r.id.slice(8)), ...cost.map(y => y.id)].filter(id => id === x.id).length === 1, s.dup.has(x.id), s.met.of.has(x.id)].filter(Boolean).length, 1, `${i} ${x.id}`);
    assert.deepEqual(group(all), group(papers(raws).list), String(i)); for (const e of all) { const mine = e.raws.filter(r => r.part); assert.ok(mine.length < 2, String(i)); if (mine.length) assert.equal(e.raws.length > 1, s.treats.has(mine[0].id.slice(8)), String(i)); }
    // 진짜와 견준다
    const said = [...all.map(e => new Set(e.raws.map(r => of.get(r.id)))), ...cost.map(x => new Set([of.get('receipt:' + x.id)]))], lost = [...new Set(of.values())].filter(k => !said.some(g => g.has(k))); n.rounds++; n.right += said.length === new Set(of.values()).size && !lost.length;
    n.quiet += lost.filter(k => { const m = s.met.of.get('s' + k); return !m || m.sure; }).length; for (const [id, m] of s.met.of) if (of.get(m.id) === of.get('receipt:' + id)) { n.pairs++; if (!m.sure) n.asked++; }
  }
  assert.ok(n.right / n.rounds > .98 && n.quiet <= 1 && n.asked / n.pairs < .08 && n.pairs > 600, JSON.stringify(n));
});
