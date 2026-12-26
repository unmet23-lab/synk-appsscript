'use strict';
// 종이 영수증 한 장이 장부에서 무엇이 되는가(src/solio-receipt-tax.cjs): 부가세를 빼 주는 증빙, 비용만 되는 증빙, 가산세가 붙을 수 있는 금액, 종이를 두는 기한. 가게는 모두 지어낸 이름이다
const test = require('node:test');
const assert = require('node:assert/strict');
const {RULES, ruleAt, PAYS, EAT, GUESSED, isPlain, never, vatOf, fateOf, sayOf, yearsOf, keepUntil} = require('../src/solio-receipt-tax.cjs');
const {OUT_CATS, catOf} = require('../src/solio-tax-words.cjs');

const paid = (more = {}) => ({date: '2026-12-03', name: '온새미로 포장재', no: '9958113202', g: 11000, vat: 1000, pay: 'card', ...more});
const fate = (more, kind) => { const f = fateOf(paid(more), kind); return [f.as, f.vat, f.deduct || f.type, f.why]; };

test('부가세가 따로 적힌 카드 전표와 지출증빙 현금영수증, 종이 세금계산서만 부가세를 빼 준다', () => {
  assert.deepEqual(fate(), ['line', 1000, 'yes', '']); assert.deepEqual(fate({pay: 'proof'}), ['line', 1000, 'yes', '']); assert.deepEqual(fate({pay: 'bill'}), ['bill', 1000, 'yes', '']);
  for (const pay of ['plain', 'sent']) assert.deepEqual(fate({pay, cat: '재료와 상품'}), ['spend', 0, '', '간이영수증'], pay);
  assert.deepEqual(fate({pay: 'home', cat: '재료와 상품'}), ['spend', 0, '', '소득공제용 현금영수증']); assert.deepEqual(fate({pay: 'note', vat: undefined}), ['bill', 0, 'free', '면세']);
  // 부가세 줄이 없는 전표에서 11분의 1을 짐작해 빼지 않는다
  for (const vat of [undefined, 0]) { const f = fateOf(paid({vat})); assert.deepEqual([f.as, f.vat, f.why], ['line', 0, '부가세 0원']); assert.match(f.say, /영수증에 부가세가 따로 적혀 있지 않아/); }
  assert.match(fateOf(paid({pay: 'bill', vat: 0})).say, /^세금계산서에/);
});
test('산 곳의 사업자번호가 없는 카드 전표는 부가세를 빼지 않고 그렇게 말한다', () => {
  assert.deepEqual(fate({no: ''}), ['line', 0, 'no', '사업자번호 없음']); assert.match(fateOf(paid({no: ''})).say, /번호가 있으면 적어 주세요/); assert.equal(fateOf(paid({no: '', name: '만든식당'})).ask, false, '여쭈어도 뺄 수 없는 것은 여쭙지 않는다');
  // 지출증빙 현금영수증은 신고할 때 합계만 적어 낸다. 돌려받은 전표는 뺐던 부가세를 도로 더하는 쪽으로 둔다
  assert.deepEqual(fate({no: '', pay: 'proof'}), ['line', 1000, 'yes', '']); assert.deepEqual(fate({no: '', back: true}), ['line', 1000, 'yes', '']);
});
test('돌려받은 전표에 부가세가 적혀 있지 않으면 합계에 들었다고 본다. 0원으로 두면 앞서 뺀 부가세가 그대로 남는다', () => {
  const back = more => { const f = fateOf(paid({back: true, vat: undefined, ...more})); return [f.as, f.vat, f.ask]; }; assert.deepEqual([paid({vat: undefined}), paid({vat: undefined, back: true}), paid({vat: 0, back: true})].map(vatOf), [0, 1000, 0], '산 영수증은 짐작하지 않는다');
  assert.deepEqual(back(), ['line', 1000, false]); assert.deepEqual(back({pay: 'bill'}), ['bill', 1000, false]); assert.deepEqual(back({g: 16000, free: 5000}), ['line', 1000, false], '면세로 산 몫에는 부가세가 없다'); assert.deepEqual(back({name: '만든식당'}), ['line', 0, true]); assert.deepEqual(back({vat: 0}), ['line', 0, false], '0원이라고 적으신 것은 그대로 듣는다'); assert.deepEqual(back({vat: 900}), ['line', 900, false]);
  for (const more of [{seller: 'simple'}, {seller: 'free'}, {cat: '접대'}, {pay: 'note'}, {free: 11000}, {name: '만든택시'}, {name: '만든미용실'}]) assert.deepEqual(back(more).slice(1), [0, false], JSON.stringify(more)); assert.match(GUESSED, /11분의 1/);
});
test('접대에 쓴 돈은 무엇으로 냈든 부가세를 빼지 않고 비용으로만 적는다', () => {
  for (const pay of ['card', 'proof', 'bill', 'note']) { assert.deepEqual(fate({pay, cat: '접대'}), ['spend', 0, '', '접대'], pay); assert.equal(fateOf(paid({pay, cat: '접대', g: 550000, vat: 50000})).fine, false, pay); }
  assert.deepEqual(fate({cat: '접대', back: true}), ['line', 0, 'no', '접대'], '돌려받은 것은 비용을 덜어 내는 줄이다'); assert.deepEqual(fate({pay: 'bill', cat: '접대', back: true}), ['bill', 0, 'no', '접대']); assert.deepEqual(fate({cat: '재료와 상품'}), ['line', 1000, 'yes', '']);
});
test('카드로 내도 빼 주지 않는 업종을 이름으로 알아보고, 거기에 물건을 대는 곳과 헷갈리지 않는다', () => {
  for (const name of ['가온뷰티살롱', '만든 뷰티샵', '만든에스테틱', '만든피부관리실', '만든속눈썹', '만든네일', '핀란드사우나', '힐링 스파', '만든온천', '만든이발소', '만든 바버샵', '만든동물원', '만든테마파크', '만든피부과의원', '만든치과', '만든병원', '만든운전면허학원', '만든댄스학원']) assert.equal(never(name), true, name);
  for (const name of ['만든미용재료', '만든헤어재료몰', '만든네일몰', '목욕용품도매', '만든뷰티', '롯데월드몰 만든문구', '컴퓨터병원', '만든 노트북 병원', '치과재료상', '나무도시락', '광무도시락', '키즈아이발레', '스네일상회', '온천장점 만든문구', '만든시네마렌탈', '스파크전자', '만든스튜디오']) assert.equal(never(name), false, name);
  // 무엇을 하는 곳인지 모르는 가게면 화면이 한마디 덧붙인다. 장부가 아는 곳과 계산서에는 붙이지 않는다
  assert.equal(fateOf(paid()).look, true); for (const more of [{pay: 'bill'}, {name: '만든택배'}, {name: '만든식당'}, {vat: 0}, {back: true}, {name: '만든미용실'}]) assert.equal(fateOf(paid(more)).look, false, JSON.stringify(more));
});
test('간이과세 가게와 면세 가게에서 산 것, 카드로 내도 빼 주지 않는 업종은 비용으로만 적는다', () => {
  assert.deepEqual(fate({seller: 'simple'}), ['line', 0, 'simple', '간이과세자']); assert.deepEqual(fate({seller: 'free', vat: undefined}), ['line', 0, 'free', '면세']); assert.deepEqual(fate({free: 11000, vat: 0}), ['line', 0, 'free', '면세'], '면세 물건만 산 영수증');
  assert.deepEqual(fate({free: 11000}), ['line', 1000, 'yes', ''], '부가세를 적으셨으면 면세 금액은 잘못 읽은 것이다'); assert.deepEqual(fate({free: 5000, vat: 545}), ['line', 545, 'yes', ''], '면세가 섞인 영수증은 과세분의 부가세만 뺀다'); assert.deepEqual(fate({seller: 'simple', pay: 'bill'}), ['bill', 1000, 'yes', ''], '세금계산서를 끊는 간이과세자의 계산서는 빼 준다');
  for (const name of ['만든헤어 다솜점', '만든미용실', '만든사우나', '만든시네마', '만든동물병원', '만든성형외과', '만든자동차운전학원']) assert.deepEqual(fate({name}), ['line', 0, 'no', '공제되지 않는 업종'], name);
  for (const name of ['만든 헤어핀공방', '만든네일재료', '만든 박물 포장']) assert.deepEqual(fate({name}), ['line', 1000, 'yes', ''], name); assert.deepEqual(fate({name: '만든택시'}), ['line', 0, '', '교통 요금']); assert.deepEqual(fate({name: '만든전세버스', pay: 'bill'}), ['bill', 1000, 'yes', ''], '전세버스의 세금계산서는 빼 준다');
});
test('차와 식사, 오픈마켓은 장부가 한 가지를 더 여쭙게 둔다. 이름에 식당이 없어도 식당의 영수증이면 같다', () => {
  for (const more of [{name: '만든주유소'}, {name: '만든식당'}, {name: '바다솜 국수집', eat: true}, {name: '쿠팡'}]) { const f = fateOf(paid(more)); assert.deepEqual([f.as, f.vat, f.deduct, f.ask], ['line', 0, 'yes', true], more.name); assert.match(sayOf(f), /한 가지만 더 여쭙니다/); }
  assert.equal(catOf('바다솜 국수집', EAT), '식사', '장부가 이 업종으로 식사를 알아본다'); assert.equal(fateOf(paid({name: '바다솜 국수집'})).ask, false);
  // 종이 세금계산서는 장부가 차만 여쭌다
  assert.equal(fateOf(paid({name: '만든식당', pay: 'bill'})).ask, false); assert.equal(fateOf(paid({name: '만든주유소', pay: 'bill'})).ask, true);
});
test('간이영수증은 3만 원이 넘을 때만 가산세가 붙을 수 있다고 말하고, 접대는 3만 원이 넘으면 세지 않는다', () => {
  const plain = (g, more) => fateOf(paid({g, pay: 'plain', cat: '재료와 상품', ...more}));
  assert.equal(plain(30000).fine, false); assert.doesNotMatch(plain(30000).say, /가산세/); assert.equal(plain(30001).fine, true); assert.match(plain(30001).say, /3만 원이 넘어 종합소득세를 낼 때 가산세 2%가 붙을 수 있습니다/); assert.equal(plain(90000, {pay: 'sent'}).fine, true);
  assert.equal(plain(90000, {pay: 'home'}).fine, false, '현금영수증은 소득공제용이어도 가산세를 세지 않는다');
  for (const pay of ['plain', 'sent', 'home']) { assert.equal(plain(30000, {cat: '접대', pay}).as, 'spend', pay); assert.equal(plain(30001, {cat: '접대', pay}).as, 'none', pay); }
});
test('사장님 가게의 과세 종류에 따라 말이 다르다', () => {
  assert.deepEqual(fate({}, 'simple'), ['line', 1000, 'yes', '']); assert.equal(sayOf(fateOf(paid(), 'simple'), 'simple'), '낼 부가세에서 {g}의 0.5%를 뺍니다.'); assert.deepEqual(fate({}, 'free'), ['line', 0, 'yes', '']); assert.match(sayOf(fateOf(paid(), 'free'), 'free'), /면세 사업이라/); assert.equal(sayOf(fateOf(paid())), '낼 부가세에서 {vat}을 뺍니다.');
});
test('장부가 그 거래에 입힌 것을 그대로 말한다: 앞서 하신 답, 개인 돈, 접대, 카드로 내신 계산서', () => {
  const food = fateOf(paid({name: '만든식당'})), said = (how, kind = 'normal', f = food) => sayOf(f, kind, how), plain = fateOf(paid({pay: 'plain', cat: '재료와 상품'}));
  assert.match(said({open: true}), /한 가지만 더 여쭙니다/); assert.equal(said({open: false, word: '직원 식사'}), '앞서 「직원 식사」라고 정하신 대로 낼 부가세에서 {vat}을 뺍니다.'); assert.equal(said({open: false, word: '승용차', off: true}), '앞서 「승용차」라고 정하신 대로 부가세는 빼지 않고 비용으로 적습니다.'); assert.equal(said({open: false, word: '집 물건', own: true, off: true}), '앞서 「집 물건」이라고 정하신 대로 개인 돈으로 적습니다. 가게 비용으로는 세지 않습니다.');
  assert.match(said({open: false, own: true}), /^앞서 개인 돈으로 정하신 곳이라/); assert.match(said({own: true}, 'normal', plain), /개인 돈으로/, '부가세가 없는 영수증도 같다'); assert.equal(said({}, 'normal', plain), plain.say); assert.equal(said({treat: true, off: true}, 'normal', fateOf(paid())), '앞서 접대로 정하신 곳이라 부가세는 빼지 않고 비용으로 적습니다.');
  assert.deepEqual(['normal', 'simple'].map(k => said({once: true}, k, fateOf(paid({pay: 'bill'}), k))), ['낼 부가세에서 {vat}을 한 번만 뺍니다.', '낼 부가세에서 {g}의 0.5%를 한 번만 뺍니다.']); assert.equal(said({maybe: true}, 'normal', fateOf(paid({name: ''}))), '부가세를 빼 주는 곳이면 낼 부가세에서 {vat}을 뺍니다.');
  const treat = fateOf(paid({pay: 'plain', cat: '접대', g: 90000})); assert.equal(said({own: true}, 'normal', treat), treat.say, '세지 않는 접대는 개인 돈이라고도 하지 않는다');
});
test('2026년과 2027년의 값이 모두 있고, 날짜로 고른다', () => {
  assert.deepEqual(RULES.map(r => r.from), ['2026-01-01', '2027-01-01']); for (const day of ['2026-05-05', '2027-05-05']) assert.deepEqual((({plain, treat, fine, keep}) => [plain, treat, fine, keep])(ruleAt(day)), [30000, 30000, 2, 5]);
  assert.equal(ruleAt('2026-12-31'), RULES[0]); assert.equal(ruleAt('2027-01-01'), RULES[1]); assert.equal(ruleAt('2024-03-01'), RULES[0], '앞선 해의 영수증은 가장 이른 값으로 본다');
  // 2026년에 산 것은 2027년 5월 31일까지 신고하고, 성실신고확인서를 내는 가게는 6월 30일까지다. 늦은 날부터 다섯 해를 둔다
  assert.deepEqual([keepUntil('2026'), keepUntil('2027')], ['2032-06-30', '2033-06-30']);
});
test('해마다의 합계: 간이영수증과 3만 원이 넘는 것, 가산세, 세지 않은 접대, 돌려받은 돈', () => {
  const list = [paid(), paid({g: 4000, vat: 363, back: true}), paid({pay: 'plain', g: 30000, cat: '재료와 상품'}), paid({pay: 'plain', g: 84000, cat: '재료와 상품'}), paid({pay: 'sent', g: 50050, cat: '외주'}), paid({pay: 'plain', g: 90000, cat: '접대'}), paid({date: '2027-01-02', pay: 'home', g: 70000, cat: '배송'})].map(x => [x, fateOf(x)]);
  assert.deepEqual(yearsOf(list), {2026: {n: 5, g: 11000 - 4000 + 30000 + 84000 + 50050, own: {n: 0, g: 0}, plain: {n: 3, g: 164050}, over: {n: 2, g: 134050}, fine: 2681, treat: {n: 1, g: 90000}}, 2027: {n: 1, g: 70000, own: {n: 0, g: 0}, plain: {n: 0, g: 0}, over: {n: 0, g: 0}, fine: 0, treat: {n: 0, g: 0}}});
  assert.deepEqual(yearsOf([]), {}); const mine = yearsOf([[paid({pay: 'plain', g: 84000, cat: '재료와 상품'}), {...fateOf(paid({pay: 'plain', g: 84000, cat: '재료와 상품'})), own: true}]])['2026']; assert.deepEqual([mine.n, mine.own, mine.over.n, mine.fine], [0, {n: 1, g: 84000}, 0, 0], '개인 돈이라고 정하신 것에는 가산세가 붙지 않는다');
});
test('어떤 종류와 분류든 화면에 설 말은 쉬운 말이고 장부의 분류를 벗어나지 않는다', () => {
  for (const pay of PAYS) for (const cat of OUT_CATS) for (const seller of ['', 'simple', 'free']) for (const vat of [undefined, 0, 1000]) for (const kind of ['normal', 'simple', 'free']) {
    const f = fateOf(paid({pay, cat, seller, vat, g: 45000}), kind); assert.ok(['line', 'bill', 'spend', 'none'].includes(f.as)); assert.equal(isPlain(pay) || pay === 'home' || cat === '접대', f.as === 'spend' || f.as === 'none'); if (cat === '접대') assert.equal(f.vat, 0); for (const how of [{}, {own: true}, {open: true}, {word: '승용차', open: false, off: true}, {once: true}, {maybe: true}]) assert.doesNotMatch(sayOf(f, kind, how), /[·—]|undefined|NaN/); assert.ok(f.vat === 0 || f.vat === 1000);
  }
});
