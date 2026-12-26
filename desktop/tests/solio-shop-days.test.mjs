// 요일마다 값이 다른 가게: 가격표의 요일 읽기(src/solio-shop-days.cjs), 받는 날의 값 고르기(renderer/solio-day-price.mjs), 견적을 만들 때 한 번 더 견주기(src/solio-studio-orders.cjs의 preview).
// 확인 없이 틀린 값이 들어가지 않는 것을 본다. 자료는 모두 합성이다(2026-12-25)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { askNote, askRead, dayPrice } from '../renderer/solio-ask-read.mjs';
import { applyParse, blankLine, blankQuote, nameLine, offList, ownPrice, quoteInput } from '../renderer/solio-work-model.mjs';
const need = createRequire(import.meta.url), { daysIn } = need('../src/solio-day-words.cjs'), { restDays, weekOf } = need('../src/solio-shop-days.cjs'), orders = need('../src/solio-studio-orders.cjs'), { shop: open } = need('./fixtures/solio-work-shop.cjs');

const TODAY = '2026-12-24';   // 목요일. 26일이 토요일, 28일이 월요일이다
const ctx = pricing => ({ today: TODAY, nowHHmm: '10:00', canon: { products: '', pricing, oneLiner: '' }, state: {}, tables: {}, facts: new Map() });
const parse = (shop, text) => orders.parse(ctx(shop), text, null), card = (shop, text) => askRead(text, parse(shop, text), TODAY);
/* 「300000 확인」은 채우고 확인을 받는 값, 「비움」은 비우고 여쭙는 것이다 */
const read = (shop, text) => { const c = card(shop, text), ask = c.asks.includes('price'); return c.values.price ? `${c.values.price}${ask ? ' 확인' : ''}` : ask ? '비움' : '없음'; };
const moved = (shop, text, day) => { const c = card(shop, text), p = dayPrice(c.week, day); return (p ? p.price : c.values.price) || '비움'; };
const plus = (day, n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);

test('가격표의 이름에서 요일을 읽는다. 요일이 아닌 말은 읽지 않는다', () => {
  const sorted = s => [...s].sort().join('');
  // 0은 일요일, 6은 토요일, h는 공휴일, e는 공휴일 전날, x는 공휴일을 뺀다는 말이다
  for (const [name, want] of [['주말 가족사진', '06'], ['토,일 가족사진', '06'], ['가족사진 토·일', '06'], ['토일요일 가족사진', '06'], ['금토일요일 가족사진', '056'], ['토일공휴일 가족사진', '06h'], ['토욜 가족사진', '6'], ['가족사진(토)', '6'], ['토 숙박', '6'], ['매주 토요일 수업', '6'],
    ['평일(월~목) 숙박', '1234'], ['주말(금~일) 숙박', '056'], ['숙박 주말(금,토)', '56'], ['월화수목 숙박', '1234'], ['월수금 연습실', '135'], ['월 수 금 필라테스', '135'], ['일~목 숙박', '01234'], ['월요일부터 목요일까지 숙박', '1234'], ['토요일과 일요일 숙박', '06'], ['평일, 토 숙박', '123456'],
    ['주말(공휴일 포함) 숙박', '06h'], ['평일(공휴일 제외) 숙박', '12345x'], ['평일, 공휴일 제외 숙박', '12345x'], ['주말, 공휴일 제외 숙박', '12345x'], ['가족사진 (일요일 휴무)', '123456h'], ['빨간날 숙박', '0h'], ['금·토·공휴일 전날 숙박', '56e'], ['필라테스(화목)', '24'], ['영어 주말반', '06']]) assert.equal(sorted(daysIn(name)), want, name);
  for (const name of ['일일 클래스', '금일 특가', '토목 상담', '목화 꽃다발', '수화 수업', '수목장 상담', '화목 난로', '주말농장 체험', '주말부부 상담', '월/일 대여', '장비 대여 (일)', '월 정기권', '1일 이용권', '목 마사지', '금 목걸이', '황토 팩', '토분 화분', '휴무일', '연휴일정']) assert.equal(daysIn(name), '', name);
});

test('요일 이야기가 없는 가게면 읽을 것이 없고, 답에 요일 값을 싣지 않는다', () => {
  for (const shop of ['가족사진 250,000원', '가족사진 250,000원;영업시간: 평일 10:00-19:00, 주말 10:00-15:00', '가족사진 250,000원;일요일 휴무', '가족사진 250,000원;토요일 10:00-15:00 운영', '가족사진 250,000원;레터링 추가금 5,000원',
    '가족사진 250,000원;주말 추가금 없음', '가족사진 250,000원;주말·공휴일 추가요금 없습니다', '가족사진 250,000원;주말에도 가격 동일', '가족사진 250,000원;공휴일 추가금 0원', '가족사진 250,000원;주말 예약 필수 (노쇼 시 10% 차감)', '가족사진 250,000원;주말 5만원 이상 무료배송', '가족사진 250,000원;공휴일 휴무, 출장비 별도']) {
    const c = ctx(shop), got = orders.parse(c, '26일에 가족사진이요', null);
    assert.equal(weekOf(c.canon, orders.catalog(c)), null, shop);
    assert.deepEqual([Object.keys(got).filter(k => ['days', 'varies', 'off', 'plus'].includes(k)), got.fields.price], [[], 250000], shop);
  }
});

test('쉬는 날: 설과 추석, 대체공휴일, 다시 쉬게 된 제헌절까지 안다', () => {
  const off = restDays('2027-05-20');
  for (const day of ['2027-01-01', '2027-02-08', '2027-02-09', '2027-03-01', '2027-05-03', '2027-05-05', '2027-07-17', '2027-07-19', '2027-08-16', '2027-09-15', '2027-10-11', '2027-12-27', '2028-01-27']) assert.ok(off.includes(day), day);
  for (const day of ['2027-02-10', '2027-05-04', '2027-07-20', '2027-12-24']) assert.ok(!off.includes(day), day);
  assert.deepEqual(restDays(''), []);
});

test('가격표에 흔히 적는 요일 묶음을 그 요일대로 읽는다', () => {
  // 1월 8일은 금요일, 11일은 월요일이다
  for (const [shop, text, want] of [['평일(월~목) 숙박 100,000원;주말(금~일) 숙박 150,000원', '1월 8일에 숙박 예약이요', '150000 확인'], ['숙박 평일(월~목) 100,000원;숙박 주말(금,토) 150,000원', '1월 8일에 숙박 예약이요', '150000 확인'], ['숙박 150,000원;평일(월~목) 숙박 100,000원', '1월 8일에 숙박 예약이요', '150000'],
    ['월화수목 숙박 100,000원;금토일 숙박 150,000원', '1월 11일에 숙박 예약이요', '100000 확인'], ['숙박 150,000원;월화수목 숙박 100,000원', '1월 11일에 숙박 예약이요', '100000 확인'], ['연습실 100,000원;월수금 연습실 90,000원', '1월 11일에 연습실 예약이요', '90000 확인'],
    ['파티룸 월~목 100,000원;파티룸 금요일 130,000원;파티룸 토요일 200,000원', '1월 8일에 파티룸이요', '130000 확인'], ['파티룸 월~목 100,000원;파티룸 금요일 130,000원;파티룸 토요일 200,000원', '1월 10일에 파티룸이요', '비움'], ['영어 주말반 150,000원;영어 평일반 120,000원', '26일에 영어 등록할게요', '150000 확인'],
    ['파티룸 100,000원;파티룸 금,토 150,000원;파티룸 공휴일 전날 150,000원', '31일에 파티룸이요', '150000 확인'], ['커트 20,000원;화요일 커트 15,000원', '29일에 커트요', '15000 확인'], ['커트 20,000원;월요일 전 품목 10% 할인', '28일에 커트요', '비움'], ['커트 20,000원;월요일 전 품목 10% 할인', '29일에 커트요', '20000']]) assert.equal(read(shop, text), want, `${shop} / ${text}`);
  for (const name of ['주말 가족사진', '토,일 가족사진', '토일요일 가족사진', '금토일요일 가족사진', '토일공휴일 가족사진', '토욜 가족사진', '가족사진 토일요일', '가족사진 토욜', '가족사진 주말가']) assert.deepEqual([read(`가족사진 250,000원;${name} 300,000원`, '26일에 가족사진이요'), read(`가족사진 250,000원;${name} 300,000원`, '28일에 가족사진이요')], ['300000 확인', '250000'], name);
});

test('주말에 더 받는 금액만 적은 가게면 주말에는 비우고, 평일로 옮기면 평소 값이 돌아온다', () => {
  for (const line of ['주말 추가금 50,000원', '주말할증 50,000원', '주말 할증 50,000원', '주말 할증료 50,000원', '주말 추가 50,000원', '주말 추가요금 50,000원', '주말 추가비용 50,000원', '주말 인상 50,000원', '토요일 할증 50,000원', '주말 +50,000', '야간/주말 할증 20%', '주말은 가격 변동', '단, 주말은 +5만원', '가족사진 주말 +50,000원', '주말 가족사진 촬영 시 3만원 추가']) {
    const shop = `가족사진 250,000원;${line}`;
    assert.deepEqual([read(shop, '26일 토요일에 가족사진이요'), read(shop, '28일에 가족사진이요'), read(shop, '주말에 가족사진 될까요?'), moved(shop, '주말에 가족사진 될까요?', '2026-12-28')], ['비움', '250000', '비움', '250000'], line);
  }
  // 다른 상품에만 걸리는 말은 이 상품의 값을 비우지 않는다
  assert.deepEqual(['가족사진', '프로필'].map(name => read('가족사진 250,000원;프로필 100,000원;주말 프로필 촬영 시 3만원 추가', `26일에 ${name}이요`)), ['250000', '비움']);
  // 토퍼 같은 추가 주문은 받는 날을 옮겨도 그대로 비워 둔다
  const topper = '딸기 케이크 1호 42,000원;토퍼 추가금 5,000원', c = card(topper, '26일 3시에 딸기 케이크 1호 토퍼 올려 주세요');
  assert.deepEqual([c.values.price, c.plus, moved(topper, '26일 3시에 딸기 케이크 1호 토퍼 올려 주세요', '2026-12-28'), card(topper, '26일 3시에 딸기 케이크 1호요').plus], ['', true, '비움', false]);
});

test('글에 연휴나 공휴일이라고 적었으면 날짜를 함께 적었어도 평소 값을 확인 없이 넣지 않는다', () => {
  // 2027년 설날은 2월 7일 일요일이고 8일과 9일도 쉰다
  for (const text of ['2월 8일 설 연휴인데 가족사진 가능한가요', '설 연휴에 가족사진 찍고 싶어요. 2월 8일이요', '2월 9일 명절 연휴에 가족사진이요', '2월 8일에 가족사진 될까요?', '2월 9일 대체공휴일에 가족사진 될까요?', '2월 17일이 임시공휴일인데 가족사진 되나요?', '설 연휴에 가족사진이요'])
    for (const line of ['주말 가족사진 300,000원', '공휴일 가족사진 300,000원', '공휴일 추가금 50,000원']) { const c = card(`가족사진 250,000원;${line}`, text); assert.ok(c.values.price !== '250000' && c.asks.includes('price'), `${line} / ${text}: ${c.values.price}`); }
  // 쉬는 날이 아니라는 말이면 그대로다
  const shop = '가족사진 250,000원;주말 가족사진 300,000원';
  for (const text of ['연휴 지나고 2월 16일에 가족사진 예약할게요', '명절 선물용으로 1월 5일에 가족사진 예약할게요', '크리스마스 이브에 가족사진 예약할게요', '지난 토요일에 갔었는데요, 1월 5일에 가족사진 예약할게요']) assert.equal(read(shop, text).slice(0, 6), '250000', text);
  // 명절에만 더 받는 가게는 쉬는 날에만 비운다
  assert.deepEqual(['2월 8일', '26일'].map(day => read('가족사진 250,000원;명절 할증 20%', `${day}에 가족사진이요`)), ['비움', '250000']);
});

test('손님이 「토요일 가족사진」이라고 붙여 말했어도 받는 날을 고치면 그날의 값으로 바뀐다', () => {
  const sat = '가족사진 250,000원;토요일 가족사진 300,000원', both = `${sat};일요일 가족사진 320,000원`, week = '가족사진 250,000원;주말 가족사진 300,000원';
  for (const [shop, text, day, want] of [[sat, '토요일 가족사진 예약할게요', '2026-12-28', '250000'], [sat, '이번 주 토요일 가족사진 될까요?', '2026-12-29', '250000'], [both, '토요일 가족사진 예약할게요', '2026-12-27', '320000'], [both, '일요일 가족사진 가능할까요?', '2026-12-26', '300000'], [week, '이번 주말 가족사진 예약하고 싶어요', '2026-12-28', '250000'], [week, '주말 가족사진 될까요?', '2026-12-29', '250000']]) assert.equal(moved(shop, text, day), want, `${text} → ${day}`);
  // 처음 읽을 때는 적은 이름을 그대로 두고, 말한 날과 맞지 않으면 확인을 받는다
  assert.deepEqual([card(week, '주말 가족사진 예약할게요'), card(week, '28일에 주말 가족사진 예약할게요')].map(c => [c.values.item, c.values.price, c.asks.includes('price')]), [['주말 가족사진', '300000', false], ['주말 가족사진', '300000', true]]);
  // 옮길 요일이 없는 상품은 이름대로다
  assert.equal(moved('딸기 케이크 1호 42,000원;일요일 특가 세트 30,000원', '27일에 일요일 특가 세트요', '2026-12-28'), '30000');
});

test('새 견적에 품목을 손으로 적어 두고 날만 말한 글을 붙여도, 평소 값이 말없이 들어가지 않는다', () => {
  const text = '토요일 오후 2시에 예약할게요', after = (pricing, item = '가족사진') => {
    const c = ctx(pricing), w = { catalog: orders.catalog(c) }, note = askNote(text, orders.parse(c, text, null), TODAY, { keep: ['item'] }), f = { ...blankQuote(), item, touched: { item: true } }, own = ownPrice(w, item, note);
    return { ...applyParse(f, note), ...(own === null ? {} : { price: own }) }.price;
  };
  for (const line of ['주말 추가금 50,000원', '주말은 5만원 추가', '주말 10% 할증', '주말은 별도 문의', '토·일 30만', '공휴일과 주말은 가격이 다릅니다']) assert.equal(after(`가족사진 250,000원;프로필 100,000원;${line}`), '', line);
  for (const name of ['주말 가족사진', '금토 가족사진', '토,일 가족사진', '가족사진(토요일)']) assert.equal(after(`가족사진 250,000원;${name} 300,000원`), '300000', name);
  assert.equal(after('가족사진 250,000원;대가족사진 300,000원'), '250000', '이름만 비슷한 상품은 요일 값이 아니다');
  assert.equal(after('가족사진 250,000원;주말 가족사진 300,000원', '돌잔치 스냅'), '', '가격표에 없는 이름은 글에서 찾은 가격을 쓰는데, 글에 품목이 없다');
});

test('견적을 만들 때 받는 날의 값과 한 번 더 견준다. 그날의 값이면 여쭙지 않는다', () => {
  const go = (pricing, v) => { const o = orders.preview(ctx(pricing), { orders: [], rules: [] }, { count: 1, time: '14:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: 60, ...v }); return [o.priceWarning, o.day || null]; };
  const shop = '가족사진 250,000원;주말 가족사진 300,000원;액자 30,000원;주말 액자 35,000원', day = '2026-12-26';
  assert.deepEqual(go(shop, { item: '가족사진', price: 250000, date: '2026-12-28' }), ['', null]);
  assert.deepEqual(go(shop, { item: '가족사진', price: 250000, date: day }), ['받는 날의 가격은 「주말 가족사진」 300,000원입니다.', { 가족사진: { item: '주말 가족사진', price: 300000 } }]);
  assert.deepEqual(go(shop, { item: '가족사진', price: 300000, date: day }), ['', { 가족사진: { item: '주말 가족사진', price: 300000 } }]);
  // 요일을 적은 상품은 그날이면 그대로 두고, 그날이 아니면 받는 날의 값을 여쭌다. 성탄절(금요일)은 주말 값을 받는 날이다
  assert.deepEqual(go(shop, { item: '주말 가족사진', price: 300000, date: '2026-12-25' }), ['', null]);
  assert.deepEqual(go(shop, { item: '주말 가족사진', price: 300000, date: '2026-12-28' }), ['받는 날의 가격은 「가족사진」 250,000원입니다.', { '주말 가족사진': { item: '가족사진', price: 250000, dated: true } }]);
  const stay = '숙박 평일(월~목) 120,000원;숙박 금토 180,000원', nights = [['2026-12-28', '숙박 평일(월~목)', 120000], ['2026-12-31', '숙박 평일(월~목)', 120000], ['2026-12-26', '숙박 금토', 180000], ['2027-01-02', '숙박 금토', 180000]];
  for (const [date, item, price] of nights) {
    const [other, was] = item === '숙박 금토' ? ['숙박 평일(월~목)', 120000] : ['숙박 금토', 180000];
    assert.deepEqual(go(stay, { item, price, date }), ['', null], date);
    assert.deepEqual(go(stay, { item: other, price: was, date }), [`받는 날의 가격은 「${item}」 ${price.toLocaleString('en-US')}원입니다.`, { [other]: { item, price, dated: true } }], date);
  }
  // 그날의 값을 적어 두지 않았으면 까닭만 말한다. 손으로 정한 값이면 묻지 않는다
  assert.deepEqual(go(stay, { item: '숙박 금토', price: 180000, date: '2026-12-27' }), ['가격표에 받는 날의 가격이 없습니다.', { '숙박 금토': { item: '', price: null } }]);
  assert.deepEqual(go(stay, { item: '숙박 금토', price: 150000, date: '2026-12-27' })[0], '');
  assert.deepEqual(go(stay, { item: '숙박 평일(월~목)', price: 120000, date: '2027-03-01' })[0], '가격표에 받는 날의 가격이 없습니다.', '월요일이라도 공휴일이면 평일 값인지 모른다');
  assert.deepEqual(go(shop, { item: '가족사진', price: 280000, date: '2026-12-28' }), ['등록 단가 250,000원과 다릅니다.', null]);
  // 요일이 셋으로 갈린 가게의 평일 공휴일에는, 적지 않은 요일의 평소 값이 아니라 주말 값이다
  const three = '가족사진 250,000원;주말 가족사진 300,000원;화요일 가족사진 200,000원';
  for (const date of ['2026-12-25', '2027-01-01', '2027-03-01']) assert.deepEqual([go(three, { item: '주말 가족사진', price: 300000, date })[0], go(three, { item: '화요일 가족사진', price: 200000, date })[0]], ['', '받는 날의 가격은 「주말 가족사진」 300,000원입니다.'], date);
  // 금액이 같아도 다른 요일의 상품이면 알린다. 그대로 두면 견적 글에 「월요일에 숙박 금토」가 나간다
  assert.deepEqual(go(stay, { item: '숙박 금토', price: 120000, date: '2026-12-28' }), ['받는 날의 상품은 「숙박 평일(월~목)」입니다.', { '숙박 금토': { item: '숙박 평일(월~목)', price: 120000, dated: true } }]);
  assert.equal(go('평일 대관 100,000원;주말 대관 100,000원', { item: '평일 대관', price: 100000, date: day })[0], '받는 날의 상품은 「주말 대관」입니다.');
  // 그날의 줄이 가격표에 있는데 하나로 정하지 못하면, 없다고 말하지 않는다
  for (const line of ['성수기 주말 숙박 250,000원', '토요일 연박 10% 할인', '주말 추가금 20,000원']) assert.equal(go(`평일 숙박 120,000원;주말 숙박 180,000원;${line}`, { item: '평일 숙박', price: 120000, date: day })[0], '받는 날은 요일 때문에 가격이 다를 수 있습니다.', line);
  // 이틀을 묵는 견적처럼 다른 날의 상품을 함께 적었으면, 하나라도 받는 날의 것일 때 묻지 않는다. 하나도 아니면 첫 줄에서만 알린다
  const two = date => go(stay, { item: '숙박 평일(월~목)', price: 120000, date, extras: [{ item: '숙박 금토', price: 180000, count: 1, fee: false }] })[0];
  assert.deepEqual([two('2026-12-31'), two('2027-01-02'), two('2026-12-27')], ['', '', '숙박 평일(월~목): 가격표에 받는 날의 가격이 없습니다.']);
  // 첫 줄에 손으로 정한 값을 적었어도, 가격표의 값 그대로인 줄이 있으면 한 번 알린다
  const mixed = (price, second) => go(stay, { item: '숙박 금토', price, date: '2026-12-27', extras: [{ item: '숙박 평일(월~목)', price: second, count: 1, fee: false }] })[0].split('\n').filter(s => /받는 날의 가격이 없습니다/.test(s));
  assert.deepEqual([mixed(180000, 120000), mixed(160000, 120000), mixed(180000, 130000), mixed(160000, 130000)], [['숙박 금토: 가격표에 받는 날의 가격이 없습니다.'], ['숙박 평일(월~목): 가격표에 받는 날의 가격이 없습니다.'], ['숙박 금토: 가격표에 받는 날의 가격이 없습니다.'], []]);
  assert.deepEqual(go(shop, { item: '가족사진', price: 300000, date: day, extras: [{ item: '액자', price: 30000, count: 1, fee: false }] })[0], '액자: 받는 날의 가격은 「주말 액자」 35,000원입니다.');
  // 얼마인지 모르는 날에는 평소 값 그대로일 때만 여쭙는다
  const fee = '가족사진 250,000원;주말 추가금 50,000원';
  assert.deepEqual(go(fee, { item: '가족사진', price: 250000, date: day }), ['250,000원은 평소 가격입니다. 받는 날은 요일 때문에 가격이 다를 수 있습니다.', { 가족사진: { item: '', price: null } }]);
  assert.deepEqual(go(fee, { item: '가족사진', price: 300000, date: day }), ['', { 가족사진: { item: '', price: null } }]);
  // 화면은 그날의 값과 견준다
  const w = { catalog: orders.catalog(ctx(shop)) }, v = { ...blankQuote(), item: '가족사진', count: '1' };
  const to = { 가족사진: { item: '주말 가족사진', price: 300000 } };
  assert.deepEqual([offList(w, { ...v, price: '250000' }, to).map(x => [x.listed, x.from]), offList(w, { ...v, price: '300000' }, to), offList(w, { ...v, price: '250000' }, { 가족사진: { item: '', price: null } }), offList(w, { ...v, price: '280000' }).map(x => [x.listed, x.from])], [[[300000, '주말 가족사진']], [], [], [[250000, undefined]]]);
  // 다른 품목을 권할 때도 그날 파는 값만 권한다
  const rest = orders.preview(ctx(`${shop};프로필 100,000원;영업시간: 09:00~18:00;최소 준비시간: 4시간;휴무일: 월요일`), { orders: [], rules: [] }, { item: '프로필', price: 100000, count: 1, date: '2026-12-28', time: '14:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: 60 });
  assert.equal(rest.options[0].date > '2026-12-28', true);
  assert.deepEqual(rest.others.map(x => x.item).sort(), ['가족사진', '액자']);
  // 주말 추가금을 함께 적은 가게의 주말 상품은 권하지 않는다. 누르면 추가금을 빠뜨린 채 바로 만들어진다
  const swap = line => orders.preview(ctx(`평일 숙박 120,000원;주말 숙박 180,000원;${line}영업시간: 09:00~18:00;최소 준비시간: 1시간;휴무일: 금요일`), { orders: [], rules: [] }, { item: '평일 숙박', price: 120000, count: 1, date: '2027-01-08', time: '14:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: 60 }).others.map(x => x.item);
  assert.deepEqual([swap(''), swap('주말 숙박은 추가금 3만원;'), swap('주말 추가금 20,000원;')], [['주말 숙박'], [], []]);
});

test('공휴일 제외라고 적은 요금은 공휴일에 권하지 않는다. 적어 둔 다른 값이 있으면 그 값을, 없으면 모른다고 여쭌다', () => {
  // 성탄절은 금요일, 2027년 2월 6일은 설 연휴 토요일, 9일은 대체공휴일인 화요일, 3월 1일은 월요일이다
  const none = '가격표에 받는 날의 가격이 없습니다.', usual = '120,000원은 평소 가격입니다. 받는 날은 요일 때문에 가격이 다를 수 있습니다.', to = (name, price) => `받는 날의 가격은 「${name}」 ${price}원입니다.`, weekend = to('금토(공휴일 제외) 숙박', '180,000');
  for (const [pricing, item, days] of [
    ['평일(월~목) 숙박 120,000원;금토(공휴일 제외) 숙박 180,000원', '평일(월~목) 숙박', { '2026-12-25': none, '2027-02-06': none, '2027-03-01': none, '2026-12-26': weekend, '2027-01-08': weekend }],
    ['숙박 120,000원;금토(공휴일 제외) 숙박 180,000원', '숙박', { '2026-12-25': usual, '2027-02-06': usual, '2027-03-01': '', '2026-12-26': weekend }],
    ['평일(월~목) 숙박 120,000원;금요일(공휴일 제외) 숙박 150,000원;주말 숙박 180,000원', '평일(월~목) 숙박', { '2026-12-25': to('주말 숙박', '180,000'), '2027-03-01': to('주말 숙박', '180,000'), '2027-01-08': to('금요일(공휴일 제외) 숙박', '150,000') }],
    ['숙박 120,000원;화요일(공휴일 제외) 숙박 100,000원', '숙박', { '2027-02-09': usual, '2027-03-01': '', '2027-01-05': to('화요일(공휴일 제외) 숙박', '100,000') }],
    ['평일(공휴일 제외) 숙박 120,000원;주말 숙박 180,000원', '평일(공휴일 제외) 숙박', { '2026-12-25': to('주말 숙박', '180,000'), '2027-03-01': to('주말 숙박', '180,000'), '2026-12-28': '' }]])
    for (const [date, want] of Object.entries(days)) assert.equal(orders.preview(ctx(pricing), { orders: [], rules: [] }, { item, price: 120000, count: 1, date, time: '14:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: 60 }).asks, want, `${pricing} / ${date}`);
  // 「설 연휴에」라고만 적은 손님의 글에도 넣지 않는다
  assert.deepEqual(['설 연휴에 가족사진이요', '26일에 가족사진이요'].map(text => read('가족사진 250,000원;주말(공휴일 제외) 가족사진 300,000원', text)), ['비움', '300000 확인']);
});

test('더하는 돈도 받는 날의 값이 가격표에 따로 있으면 여쭌다. 비용 더하기에 손으로 적은 금액은 가격표에 없는 값이면 묻지 않는다', () => {
  const shop = '가족사진 250,000원;주말 가족사진 300,000원;출장비 30,000원;주말 출장비 50,000원;인원 추가 1인 20,000원;주말 인원 추가 1인 30,000원;앨범 추가금 40,000원;주말 앨범 추가금 45,000원;택배 수수료 3,500원';
  const c = ctx(shop), w = { catalog: orders.offers(c), fees: orders.charges(c) }, day = '2026-12-26';
  /* 「품목 더하기」(auto)나 「비용 더하기」로 이름을 고르고, 금액을 적었으면 그 금액으로. 본체의 말과 화면이 고쳐 줄 값을 함께 본다 */
  const go = (name, date, fee, price) => {
    const x = nameLine(w, blankLine(fee), name), v = { ...blankQuote(), item: '가족사진', price: date === day ? '300000' : '250000', count: '1', date, time: '14:00', leadMinutes: '60', extras: [price ? { ...x, price: String(price), own: true } : x] };
    const o = orders.preview(c, { orders: [], rules: [], daily: {} }, quoteInput(v));
    return [o.priceWarning, offList(w, v, o.day).map(r => [r.at, r.listed, r.from])];
  };
  for (const [name, called, price, on, more] of [['출장비', '출장비', 30000, '주말 출장비', 50000], ['인원 추가 1인', '인원 추가 1인', 20000, '주말 인원 추가 1인', 30000], ['앨범 추가금', '앨범 추가금', 40000, '주말 앨범 추가금', 45000]]) for (const fee of [false, true]) {
    assert.deepEqual(go(name, day, fee), [`${called}: 받는 날의 가격은 「${on}」 ${more.toLocaleString('ko-KR')}원입니다.`, [['x0.price', more, on]]], `${name} ${fee}`);
    assert.deepEqual(go(name, day, fee, more), ['', []], '그날의 값으로 고치면 지나간다');
    assert.deepEqual(go(name, '2026-12-28', fee), ['', []], '평소 날에는 평소 값이다');
    const typed = go(name, '2026-12-28', fee, price + 7000);
    assert.deepEqual(typed, fee ? ['', []] : [`${called} 등록 단가 ${price.toLocaleString('ko-KR')}원과 다릅니다.`, [['x0.price', price, undefined]]], '품목 더하기에서 고른 것은 품목처럼 견준다');
  }
  assert.deepEqual(go('택배 수수료', day, true, 9000), ['', []]);
  // 토요일 견적에 넣은 주말 출장비를 평일로 옮기면, 손으로 적은 줄이라도 가격표의 다른 날 값이라 여쭌다
  assert.deepEqual(go('출장비', '2026-12-28', true, 50000), ['출장비: 받는 날의 가격은 「출장비」 30,000원입니다.', [['x0.price', 30000, '출장비']]]);
  assert.deepEqual(go('출장비', '2026-12-28', true, 40000), ['', []], '가격표에 없는 값은 정하신 값이다');
  // 요일을 적은 비용은 그날이 아니면 여쭌다. 성탄절(금요일)은 주말 값을 받는 날이라 묻지 않는다
  for (const fee of [false, true]) {
    assert.deepEqual(go('주말 출장비', '2026-12-28', fee), ['주말 출장비: 받는 날에는 붙지 않는 비용입니다.', []]);
    assert.deepEqual(go('주말 출장비', day, fee), ['', []]);
  }
  const lift = ctx('가족사진 250,000원;주말할증 50,000원;평일 저녁 추가 10,000원'), lw = { catalog: orders.offers(lift), fees: orders.charges(lift) };
  const say = (name, date) => orders.preview(lift, { orders: [], rules: [], daily: {} }, quoteInput({ ...blankQuote(), item: '가족사진', price: '250000', count: '1', date, time: '14:00', leadMinutes: '60', extras: [nameLine(lw, blankLine(true), name)] })).priceWarning.split('\n').filter(s => /붙지 않는/.test(s));
  assert.deepEqual([say('주말할증', day), say('주말할증', '2026-12-25'), say('평일 저녁 추가', '2026-12-28'), say('주말할증', '2026-12-28'), say('평일 저녁 추가', day), say('평일 저녁 추가', '2026-12-25')], [[], [], [], ['주말할증: 받는 날에는 붙지 않는 비용입니다.'], ...Array(2).fill(['평일 저녁 추가: 받는 날에는 붙지 않는 비용입니다.'])]);
  // 깎아 드리기로 한 견적은 그 조건만으로는 여쭙지 않고, 가격표와 맞지 않는 말은 그대로 여쭌다. 깎은 가격이 아니라 깎기 전 가격을 가격표와 견준다
  const deal = (date, regular, extra) => {
    const r = orders.preview(lift, { orders: [], rules: [], daily: {} }, { ...quoteInput({ ...blankQuote(), item: '가족사진', price: String(regular), count: '3', date, time: '14:00', leadMinutes: '60', extras: extra ? [nameLine(lw, blankLine(true), extra)] : [] }), price: regular - 20000, tier: { min: 3, regular, sale: regular - 20000 } });
    return [r.asks, r.priceWarning.split('\n').at(-1).startsWith('3개 이상')];
  };
  assert.deepEqual([deal('2026-12-28', 250000), deal('2026-12-28', 240000), deal(day, 250000, '주말할증'), deal('2026-12-28', 250000, '주말할증')], [['', true], ['등록 단가 250,000원과 다릅니다.', true], ['가족사진: 250,000원은 평소 가격입니다. 받는 날은 요일 때문에 가격이 다를 수 있습니다.', true], ['주말할증: 받는 날에는 붙지 않는 비용입니다.', true]]);
  // 「인원 추가」와 「인원 추가 1인」은 가격표의 한 줄이다
  const both = names => orders.preview(c, { orders: [], rules: [], daily: {} }, quoteInput({ ...blankQuote(), item: '가족사진', price: '250000', count: '1', date: '2026-12-28', time: '14:00', leadMinutes: '60', extras: names.map((name, i) => nameLine(w, blankLine(i === 1), name)) }));
  assert.throws(() => both(['인원 추가', '인원 추가 1인']), /가격표의 같은 비용이 두 줄입니다\(「인원 추가」, 「인원 추가 1인」\)\. 한 줄만 남겨 주세요\./);
  assert.equal(both(['인원 추가', '출장비']).order.amount, 300000);
});

test('단가를 올린 뒤에 앞 견적을 값이 없는 날로 옮기면 앞 견적의 값 그대로인 것을 여쭙고, 새로 정한 값은 묻지 않는다', async () => {
  const menu = n => `숙박 평일(월~목) ${n.toLocaleString('ko-KR')}원;숙박 금토 180,000원;영업시간: 09:00~18:00;최소 준비시간: 1시간`, canon = { identity: { industry: '펜션' }, essence: { products: '숙박', pricing: menu(120000) } }, s = open('old-price', {}, canon);
  try {
    const v = { item: '숙박 평일(월~목)', price: 120000, count: 1, date: '2026-12-30', time: '15:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: 60, source: '직접 접수' }, say = async more => (await s.studio('preview', { ...v, ...more })).response.asks;
    const { id, version } = (await s.studio('issue', { ...v, approved: true, checkedDifference: '' })).model.orders[0], none = '가격표에 받는 날의 가격이 없습니다.';
    canon.essence.pricing = menu(130000);
    await s.studio('open');
    assert.deepEqual([await say({ id, version, date: '2027-01-03' }), await say({ id, version, date: '2027-01-03', price: 150000 }), await say({ date: '2027-01-03', repeat: { id, version, month: '' } })], [none, '', none]);
  } finally { s.done(); }
});

test('여러 개 값을 적은 가게의 단체 견적도 값이 다른 날로 옮기면 여쭙고, 값이 같은 날로 옮기거나 새로 정한 값은 묻지 않는다', async () => {
  const s = open('group-move', {}, { identity: { industry: '공방' }, essence: { products: '체험', pricing: '체험 1인 30,000원;주말 체험 1인 40,000원;10인 이상 10% 할인;영업시간: 09:00~18:00;최소 준비시간: 1시간' } });
  try {
    const v = { price: 27000, count: 12, time: '14:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: 60, source: '직접 접수' }, say = async more => (await s.studio('preview', { ...v, ...more })).response.asks;
    const make = async more => { const was = new Set((await s.studio('open')).model.orders.map(o => o.id)), { id, version } = (await s.studio('issue', { ...v, ...more, approved: true, checkedDifference: await say(more) })).model.orders.find(o => !was.has(o.id)); return { ...more, id, version }; };
    // 2026-12-28은 월요일, 2027-01-02는 토요일이다. 27,000원은 평일에, 36,000원은 주말에 열 사람부터 받는 값이다
    const mon = await make({ item: '체험', date: '2026-12-28' }), sat = await make({ item: '주말 체험', price: 36000, date: '2027-01-02' }), told = (item, price) => `받는 날의 가격은 「${item}」 ${price}원입니다.`;
    assert.deepEqual([await say({ ...mon, date: '2027-01-02' }), await say({ ...mon, date: '2026-12-29' }), await say({ ...mon, date: '2027-01-02', price: 36000 })], [told('주말 체험', '40,000'), '', '']);
    assert.deepEqual([await say({ ...sat, date: '2027-01-04' }), await say({ ...sat, date: '2027-01-03' })], [told('체험', '30,000'), '']);
    assert.equal(await say({ item: '체험', price: 36000, date: '2027-01-02' }), '');
  } finally { s.done(); }
});

test('요일을 적은 상품도 화면이 고르는 그날의 상품과 본체가 알려 주는 상품이 한 해 어느 날이나 같다', () => {
  for (const [shop, name] of [['가족사진 250,000원;주말 가족사진 300,000원;화요일 가족사진 200,000원', '주말 가족사진'], ['가족사진 250,000원;토요일 가족사진 300,000원;화요일 가족사진 200,000원', '화요일 가족사진'], ['숙박 평일(월~목) 120,000원;숙박 금토 180,000원', '숙박 금토'], ['숙박 평일(월~목) 120,000원;숙박 주말 180,000원', '숙박 주말'], ['평일(월~목) 숙박 120,000원;금토(공휴일 제외) 숙박 180,000원', '금토(공휴일 제외) 숙박'], ['숙박 120,000원;금토(공휴일 제외) 숙박 180,000원', '금토(공휴일 제외) 숙박'], ['토요일 가족사진 300,000원;일요일 가족사진 320,000원;화요일 가족사진 200,000원', '토요일 가족사진']]) {
    const c = card(shop, `${name} 예약할게요`), n = ctx(shop), { price } = orders.offers(n).find(x => x.item === name), wrong = [];
    for (let i = 1; i <= 400; i++) {
      const date = plus(TODAY, i), to = dayPrice(c.week, date), day = orders.preview(n, { orders: [], rules: [] }, { item: name, price, count: 1, date, time: '14:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: 60 }).day?.[name], want = day ? [day.price ? day.item : '', day.price] : [name, price], got = [to.price ? to.item : '', Number(to.price) || null];
      if (String(got) !== String(want)) wrong.push(`${date} 화면 ${got}, 본체 ${want}`);
    }
    assert.deepEqual(wrong.slice(0, 5), [], shop);
  }
});

test('화면이 고른 그날의 값과 본체가 견주는 값은 한 해 어느 날이나 같다', () => {
  for (const shop of ['가족사진 250,000원;주말 가족사진 300,000원', '가족사진 250,000원;토요일 가족사진 300,000원;일요일 가족사진 320,000원', '가족사진 250,000원;주말 가족사진 300,000원;공휴일 가족사진 350,000원', '가족사진 250,000원;금,토 가족사진 280,000원;공휴일 전날 가족사진 290,000원', '가족사진 250,000원;평일(월~목) 가족사진 200,000원', '가족사진 250,000원;월수금 가족사진 230,000원', '가족사진 250,000원;주말 추가금 50,000원', '가족사진 250,000원;주말(공휴일 제외) 가족사진 300,000원', '가족사진 250,000원;금토(공휴일 제외) 가족사진 300,000원', '가족사진 250,000원;금요일(공휴일 제외) 가족사진 280,000원;주말 가족사진 300,000원', '가족사진 250,000원;화요일(공휴일 제외) 가족사진 200,000원']) {
    const c = card(shop, '가족사진 예약할게요'), n = ctx(shop), wrong = [];
    for (let i = 1; i <= 400; i++) {
      const day = plus(TODAY, i), to = dayPrice(c.week, day), o = orders.preview(n, { orders: [], rules: [] }, { item: '가족사진', price: 250000, count: 1, date: day, time: '14:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: 60 });
      if ((to.price || null) !== (o.day ? (o.day.가족사진.price && String(o.day.가족사진.price)) : '250000')) wrong.push(`${day} 화면 ${to.price || '비움'}, 본체 ${o.day ? o.day.가족사진.price : '평소'}`);
    }
    assert.deepEqual(wrong.slice(0, 5), [], shop);
  }
});
