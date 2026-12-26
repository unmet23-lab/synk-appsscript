// 모르는 말이 섞여 다 읽지 못한 가격표(「단체 티셔츠 12,000원/장, 30장 이상 10% 할인」). 또렷이 적힌 값은 넣어 확인을 받고, 정하지 못한 값은 적어 두신 가격표를 그대로 보여 드리며 여쭌다.
// 가격표 읽기는 src/solio-order-shop.cjs(sheetOf), 손님 글과 맞추기는 src/solio-studio-orders.cjs(parse, preview), 화면에 보일 조각은 renderer/solio-work-model.mjs(sheetBits)가 맡는다. 자료는 모두 합성이다(2026-12-26)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { askNote, askRead } from '../renderer/solio-ask-read.mjs';
import { inSheet, perOf, quoteText, readWork, sheetBits } from '../renderer/solio-work-model.mjs';
const need = createRequire(import.meta.url), orders = need('../src/solio-studio-orders.cjs'), { priceRows, sheetOf } = need('../src/solio-order-shop.cjs');

const TODAY = '2026-12-24';   // 목요일. 26일이 토요일이다
const ctx = ([products, pricing]) => ({ today: TODAY, nowHHmm: '10:00', canon: { products, pricing, oneLiner: '' }, state: {}, tables: {}, facts: new Map() });
const parse = (s, text) => orders.parse(ctx(s), text, null), card = (s, text) => askRead(text, parse(s, text), TODAY);
/* 「단체 티셔츠? 12000? × 10 | 가격표」: 확인을 받는 칸에는 ?가 붙고, 막대 뒤는 적어 두신 가격표를 곁에 보인다는 뜻이다 */
const read = (s, text) => { const c = card(s, text), k = f => `${c.values[f]}${c.asks.includes(f) ? '?' : ''}`; return `${k('item')} ${k('price')} × ${k('count')}${c.asks.includes('price') && c.sheet === s[1] ? ' | 가격표' : ''}`; };
const clear = ([products, pricing]) => { const r = sheetOf({ products, pricing }); return [(r.rows || []).map(v => `${v.item} ${v.price}`), r.names || []]; };

const TEES = ['단체 티셔츠, 맨투맨', '단체 티셔츠 12,000원/장, 맨투맨 25,000원/장, 30장 이상 10% 할인'];
const HAIR = ['커트, 펌, 염색, 매직', '커트 2만원 / 펌 8만원 (기장 추가 별도) / 염색 7만원 / 매직 8만원부터 / 첫 방문 20% 할인'];
const PHOTO = ['가족사진, 프로필, 웨딩', '가족사진 25만 원, 프로필 10만 원, 웨딩 스냅 50만원부터, 출장비 별도 문의'];
const LUNCH = ['도시락', '불고기 도시락 9,000원, 제육 도시락 8,500원, 20개 이상 배달 가능, 예약금 30%'];
const CAKE = ['딸기 케이크, 초코 케이크', '딸기 케이크 1호 42,000원, 2호 52,000원, 초코 케이크 1호 40,000원, 토퍼 문의, 당일 예약 불가'];
const PRINT = ['명함, 현수막', '명함 200장 15,000원, 현수막 5m 50,000원, 시안 수정 2회까지'];

test('모르는 말이 섞여도 또렷이 적힌 값은 넣어 확인을 받고, 적어 두신 가격표를 곁에 보인다', () => {
  for (const [s, ...asks] of [
    [TEES, '단체 티셔츠 10장이요', '단체 티셔츠? 12000? × 10 | 가격표', '맨투맨 얼마예요?', '맨투맨? 25000? × 1 | 가격표'],
    [HAIR, '커트요', '커트? 20000? × 1 | 가격표', '염색 예약할게요', '염색? 70000? × 1 | 가격표'],
    [PHOTO, '가족사진이요', '가족사진? 250000? × 1 | 가격표', '프로필 예약할게요', '프로필? 100000? × 1 | 가격표'],
    [LUNCH, '불고기 도시락 10개요', '불고기 도시락? 9000? × 10 | 가격표', '제육 도시락 20개요', '제육 도시락? 8500? × 20 | 가격표'],
    [CAKE, '딸기 케이크 2호 하나요', '딸기 케이크 2호? 52000? × 1 | 가격표', '초코 케이크 1호 하나요', '초코 케이크 1호? 40000? × 1 | 가격표'],
    [PRINT, '현수막 5m 하나요', '현수막 5m? 50000? × 1 | 가격표'],
  ]) for (let i = 0; i < asks.length; i += 2) assert.equal(read(s, asks[i]), asks[i + 1], `${s[1]} / ${asks[i]}`);
  // 본체는 짐작한 값을 확정한 칸(fields)에 넣지 않고, 어디서 온 값인지(loose) 함께 알린다
  const n = parse(TEES, '단체 티셔츠 10장이요');
  assert.deepEqual([n.fields.item, n.fields.price, n.maybe.item, n.maybe.price, n.loose, n.sheet], ['', null, '단체 티셔츠', 12000, true, TEES[1]]);
  // 「새 견적」도 같은 값을 넣고 가격표를 보인다. 가격을 손으로 적어 두셨어도 가격표는 함께 준다. 적으신 값을 지우시면 다시 보여 드린다
  const q = askNote('단체 티셔츠 10장이요', n, TODAY), own = askNote('단체 티셔츠 10장이요', n, TODAY, { keep: ['price'] });
  assert.deepEqual([q.fields.item, q.fields.price, q.fields.count, q.loose, q.sheet, own.sheet], ['단체 티셔츠', 12000, 10, true, TEES[1], TEES[1]]);
});

test('값이 여럿이거나 끝이 열렸거나 조건에 걸리면 값을 비우고, 가격표를 보며 적으시게 한다', () => {
  for (const [s, ...asks] of [
    [TEES, '단체 티셔츠 40장이요', '단체 티셔츠? ? × 40 | 가격표', '단체 티셔츠랑 맨투맨 얼마예요?', '? ? × 1 | 가격표'],
    [HAIR, '펌이요', '펌? ? × 1 | 가격표', '매직 얼마예요?', '매직? ? × 1 | 가격표', '커트랑 펌이요', '? ? × 1 | 가격표'],
    [PHOTO, '웨딩 스냅 문의드려요', '웨딩 스냅? ? × 1 | 가격표'],
    [CAKE, '초코 케이크 2호 하나요', '초코 케이크 2호? ? × 1? | 가격표', '딸기 케이크 하나요', '딸기 케이크? ? × 1? | 가격표'],
    [PRINT, '현수막 3m 하나요', '현수막 3m? ? × 1? | 가격표'],
    // 긴 이름의 값을 못 읽었으면 그 안의 짧은 이름 값을 대신 넣지 않는다
    [['쿠키, 초코 쿠키', '쿠키 1,500원, 초코 쿠키 3천원부터'], '초코 쿠키 얼마예요?', '초코 쿠키? ? × 1 | 가격표', '쿠키 얼마예요?', '쿠키? 1500? × 1 | 가격표'],
    // 한 상품의 값이 떨어져 두 번 적혔거나 이름 없이 이어지면 하나로 정하지 않는다
    [['가족사진, 프로필', '가족사진 25만원, 프로필 10만원, 가족사진 30만원'], '가족사진 되나요?', '가족사진? ? × 1 | 가격표', '프로필이요', '프로필? 100000? × 1 | 가격표'],
    [['꽃다발, 화환', '꽃다발 3만원/5만원/7만원, 화환 9만원, 배송비 별도'], '꽃다발 하나요', '꽃다발? ? × 1 | 가격표', '화환 하나요', '화환? 90000? × 1 | 가격표'],
  ]) for (let i = 0; i < asks.length; i += 2) assert.equal(read(s, asks[i]), asks[i + 1], `${s[1]} / ${asks[i]}`);
  // 다음 줄에 이어 적은 다른 값은 어떤 말로 끝나도 앞 상품의 것이다. 「5만원 이상 무료 배송」은 값이 아니다
  for (const [tail, want] of [['5만원도 가능합니다', ''], ['또는 5만원입니다', ''], ['5만원짜리도 있어요', ''], ['5만원 이상 무료 배송', '30000']]) assert.equal(card(['꽃다발', `꽃다발 3만원\n${tail}`], '꽃다발 하나요').values.price, want, tail);
  // 값을 정하지 않은 다른 상품을 함께 말했으면 한쪽 값을 넣지 않는다
  assert.deepEqual(['쿠키 3개랑 스콘 2개요', '쿠키 3개요'].map(t => card(['쿠키', '쿠키 2,000원, 스콘 가격 미정'], t).values.price), ['', '2000']);
  // 무엇을 빼거나 바꾸는 글에서는 짐작하지 않는다
  for (const text of ['맨투맨 말고 단체 티셔츠요', '단체 티셔츠 대신 맨투맨 될까요?', '단체 티셔츠 빼고 견적 부탁드려요', '단체 티셔츠에서 맨투맨으로 바꿔 주세요', '단체 티셔츠는 안 하고 에코백만 할게요', '단체 티셔츠는 안 사고 에코백으로 주세요', '단체 티셔츠 아니고 에코백이요', '단체 티셔츠는 하지 않고 에코백만요', '단체 티셔츠는 안 살게요', '단체 티셔츠는 안 사고요', '단체 티셔츠는 안 시킬게요', '단체 티셔츠는 주문 안 할래요', '단체 티셔츠는 빼 주세요', '단체 티셔츠는 필요 없어요', '단체 티셔츠는 아니에요', '단체 티셔츠는 안 사요. 에코백만 주세요', '단체 티셔츠는 안 삽니다', '단체 티셔츠는 구매 안 해요', '단체 티셔츠는 사지 않을게요', '단체 티셔츠는 주문하지 않을게요', '단체 티셔츠는 뺄게요', '단체 티셔츠는 빼요']) assert.equal(card(TEES, text).values.price, '', text);
  // 요일 이야기가 있으면 어느 날의 값인지 몰라 고르지 않는다
  for (const line of ['가족사진 25만 원, 주말 가족사진 30만 원, 프로필 10만 원, 액자 별도 문의', '가족사진 25만 원, 프로필 10만 원, 주말은 문의, 액자 별도 문의']) assert.deepEqual([clear(['가족사진, 프로필', line])[0], card(['가족사진, 프로필', line], '가족사진이요').values.price], [[], ''], line);
});

test('이름이 겹치거나 떨어져 적힌 값은 옆 상품의 값으로 짐작하지 않는다', () => {
  // 상품 칸에 없는 종류로 나눠 적었으면 이름 없이 이어지는 크기는 그 종류의 것이다. 나누지 않은 가격표의 크기는 하나뿐인 상품의 것이다
  const kinds = ['마사지', '전신 60분 7만원 / 90분 10만원 / 발 30분 3만원 / 60분 5만원 / 커플 문의'], flowers = ['꽃다발', '장미 소 3만원, 대 5만원, 튤립 소 4만원, 배송 문의'];
  for (const [s, text] of [[kinds, '전신 마사지 60분 예약할게요'], [kinds, '발 마사지 90분 예약할게요'], [flowers, '튤립 꽃다발 대자 하나요'], [['케이크', '1호 35,000원, 2호 45,000원, 초코 1호 40,000원, 당일 제작 문의'], '초코 케이크 1호 하나요']]) assert.equal(card(s, text).values.price, '', `${s[1]} / ${text}`);
  for (const [s, text, want] of [[['케이크', '1호 35,000원, 2호 45,000원, 레터링 5천원 추가'], '케이크 2호 하나요', '45000'], [['케이크', '1호 35,000원, 2호 45,000원, 초코 1호 40,000원, 당일 제작 문의'], '케이크 1호 하나요', '35000']]) assert.equal(card(s, text).values.price, want, `${s[1]} / ${text}`);
  // 따로 물어 달라고 적은 긴 이름에 그 안의 짧은 이름 값을 넣지 않는다
  for (const tail of ['초코 쿠키 가격은 별도 문의', '초코 쿠키 가격 상담', '초코 쿠키: 가격 문의', '초코 쿠키만 3천원부터', '초코 쿠키는 전화 문의', '초코 쿠키는 전화 주세요', '초코 쿠키는 매장 문의', '초코 쿠키만 가격 문의', '초코 쿠키 시가', '수제 초코 쿠키는 따로 문의']) assert.deepEqual(['초코 쿠키 2개요', '쿠키 2개요'].map(t => card(['쿠키', `쿠키 2,000원, ${tail}`], t).values.price), ['', '2000'], tail);
  // 값을 적지 않고 말로만 적은 긴 이름도 그렇다
  for (const tail of ['장미 꽃다발은 예산에 맞춰 제작', '장미 꽃다발은 가격 변동', '장미 꽃다발은 가격 미정', '장미 꽃다발은 시세에 따라 결정', '장미 꽃다발은 견적 후 결정']) assert.deepEqual(['장미 꽃다발 하나요', '꽃다발 하나요'].map(t => card(['꽃다발', `꽃다발 3만원, ${tail}`], t).values.price), ['', '30000'], tail);
  // 「쿠키 10개 이상 무료 배송」은 쿠키에 건 조건이다. 꼭 10개를 시켜도 「쿠키 10개」라는 상품으로 읽지 않는다. 값을 매긴 묶음(「명함 200장 15,000원」)은 그대로 상품이다
  const COOKIE = '쿠키 2,000원\n머핀 3,000원\n쿠키 10개 이상 무료 배송';
  for (const n of [9, 10, 11]) assert.deepEqual([COOKIE, COOKIE.replaceAll('\n', ', ')].map(line => read(['쿠키, 머핀', line], `쿠키 ${n}개요`)), [`쿠키 2000 × ${n}`, `쿠키? 2000? × ${n} | 가격표`]);
  assert.deepEqual([card(PRINT, '명함 200장이요').values.item, card(PRINT, '명함 200장이요').values.price], ['명함 200장', '15000']);
  // 한 줄에 하나씩 적은 가격표에서도 같다. 함께 물은 상품이 있으면 어느 것의 값도 하나로 정하지 않는다
  const TEE = ['티셔츠, 맨투맨', '티셔츠 12,000원\n맨투맨 25,000원\n긴팔 티셔츠는 가격 문의'];
  for (const [text, want] of [['긴팔 티셔츠 3장이요', '긴팔 티셔츠? ? × 3 | 가격표'], ['티셔츠 3장이요', '티셔츠 12000 × 3'], ['긴팔 티셔츠 3장이랑 맨투맨 2장이요', '? ? × ? | 가격표'], ['맨투맨 2장이요', '맨투맨 25000 × 2']]) assert.equal(read(TEE, text), want, text);
  // 이름 뒤에 할 일을 적은 줄(「꽃다발 포장 무료」, 「커트 예약 문의」)이나 값과 상관없는 줄은 따로 파는 상품이 아니다. 또렷이 찾은 값을 비우지 않는다. 「현수막 대형은 별도 문의」의 대형은 따로 파는 것이다
  for (const [products, pricing, ...asks] of [
    ['꽃다발, 화환', '꽃다발 30,000원\n화환 90,000원\n꽃다발 포장 무료\n꽃다발 배달은 별도 문의\n당일 꽃다발 불가', '꽃다발 포장해서 하나요', '꽃다발 30000 × 1', '꽃다발 배달로 하나요', '꽃다발 30000 × 1', '당일 꽃다발 하나요', '꽃다발 30000 × 1'],
    ['커트, 펌', '커트 20,000원\n펌 80,000원\n커트 예약 문의는 카톡으로', '커트 예약할게요', '커트 20000 × 1'], ['케이크', '케이크 35,000원\n케이크 문구는 20자까지', '케이크 문구 넣어서 하나요', '케이크 35000 × 1?'],
    ['현수막, 명함', '현수막 50,000원\n명함 15,000원\n현수막 대형은 별도 문의', '현수막 대형 하나요', '현수막 대형? ? × 1 | 가격표', '현수막 하나요', '현수막 50000 × 1'],
    ['명함', '명함 2,000원, 명함 케이스 가격 문의', '명함 케이스 2개요', '명함 케이스? ? × 2? | 가격표', '명함 2개요', '명함? 2000? × 2 | 가격표'], ['쿠키', '쿠키 2,000원\n쿠키 프리미엄 변동가', '쿠키 프리미엄 2개요', '쿠키 프리미엄? ? × 2 | 가격표'],
    // 상품에 건 조건은 「떡볶이 10개」나 「쿠키와 머핀」이라는 상품이 아니다
    ['떡볶이, 김밥', '떡볶이 2,000원\n김밥 3,000원\n떡볶이 10개 이상 무료 배송', '떡볶이 10개요', '떡볶이 2000 × 10'], ['쿠키, 머핀', '쿠키 2,000원, 머핀 3,000원, 쿠키와 머핀 10개 이상 10% 할인', '머핀 12개요', '머핀? ? × 12 | 가격표', '머핀 3개요', '머핀? 3000? × 3 | 가격표'],
  ]) for (let i = 0; i < asks.length; i += 2) assert.equal(read([products, pricing], asks[i]), asks[i + 1], `${pricing} / ${asks[i]}`);
  // 한 상품에 다른 값을 둘 적었으면 한쪽에만 세는 말을 붙였어도 고르지 않는다
  for (const [pricing, text] of [['티셔츠 12,000원/장, 티셔츠 2만원, 배송 문의', '티셔츠 10장이요'], ['티셔츠 12000원, 티셔츠 15000원/장, 배송 문의', '티셔츠 10장이요'], ['쿠키 2000원, 쿠키 1개 1500원, 배송 문의', '쿠키 5개요']]) assert.equal(card([pricing.split(' ')[0], pricing], text).values.price, '', pricing);
  // 다음 줄에 값만 이어 적은 것도 앞 상품의 값이다
  for (const [pricing, want] of [['꽃다발 3만원\n5만원', ''], ['꽃다발 3만원\n또는 5만원', ''], ['꽃다발 3만원\n/5만원부터', ''], ['꽃다발 3만원;5만원', ''], ['꽃다발 3만원\n5만 5천원', ''], ['꽃다발 3만원\n또는 5만5천 원', ''], ['꽃다발 3만원\n4만 5000원', ''], ['꽃다발 3만원\n5만원 중 선택', ''], ['꽃다발 3만원\n5만원도 가능', ''], ['꽃다발 3만원\n배송비 별도', '30000'], ['꽃다발 3만원\n5만원 이상 주문하시면 배달해 드려요', '30000']]) assert.equal(card(['꽃다발', pricing], '꽃다발 하나요').values.price, want, pricing);
});

test('찾아 넣은 값도 수량을 할인 수량까지 늘리면 견적을 만들기 전에 한 번 여쭌다', () => {
  const asks = (item, price, count, more = {}) => orders.preview(ctx(TEES), { orders: [], rules: [] }, { item, price, count, date: '2027-01-05', time: '14:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: 60, ...more }).asks, told = '12,000원은 평소 가격입니다. 이 수량이면 가격이 다르다고 적어 두셨습니다.';
  assert.deepEqual([asks('단체 티셔츠', 12000, 40), asks('단체 티셔츠', 12000, 10), asks('단체 티셔츠', 10800, 40), asks('에코백', 12000, 40)], [told, '', '', '']);
  // 손님이 색이나 크기를 붙여 불러 이름이 길어져도 그 상품의 값이다. 다 읽은 가격표에서도 같다
  assert.deepEqual([asks('흰색 단체 티셔츠', 12000, 40), asks('단체 티셔츠 L', 12000, 30), asks('흰색 단체 티셔츠', 12000, 29), asks('흰색 단체 티셔츠', 11000, 40)], [told, told, '', '']);
  const plain = (item, count) => orders.preview(ctx(['단체 티셔츠', '단체 티셔츠 1장 12,000원\n30장 이상 10% 할인']), { orders: [], rules: [] }, { item, price: 12000, count, date: '2027-01-05', time: '14:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: 60 }).asks;
  assert.deepEqual([plain('흰색 단체 티셔츠', 40), plain('흰색 단체 티셔츠', 10)], [told, '']);
  // 요일에 맞춰 「주말 체험」이 된 품목도 「체험 10인 이상 할인」에 걸린다
  const weekend = (rule, count) => orders.preview(ctx(['체험', `체험 1인 30,000원\n주말 체험 1인 40,000원\n${rule}`]), { orders: [], rules: [] }, { item: '주말 체험', price: 40000, count, date: '2027-01-09', time: '14:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: 60 }).asks;
  assert.deepEqual([!!weekend('체험 10인 이상 10% 할인', 12), !!weekend('체험 10인 이상 10% 할인', 9)], [true, false]);
  // 견적에 더 적은 줄도 같고, 어느 품목인지 앞에 적는다
  assert.equal(asks('맨투맨', 25000, 3, { extras: [{ item: '단체 티셔츠', price: 12000, count: 40, fee: false }] }), `단체 티셔츠: ${told}`);
});

test('짐작한 값은 확인 없이 서지 않고, 가격을 여쭐 때는 늘 가격표가 함께 보인다', () => {
  let seen = 0;
  for (const s of [TEES, HAIR, PHOTO, LUNCH, CAKE, PRINT]) for (const name of [...clear(s)[0].map(v => v.replace(/ \d+$/, '')), ...clear(s)[1], ...s[0].split(', ')]) for (const tail of ['이요', ' 예약할게요', ' 3개 얼마예요?', ' 40개 견적 부탁드려요']) {
    const text = name + tail, c = card(s, text);
    seen++;
    assert.equal(parse(s, text).fields.price ?? null, null, `${s[1]} / ${text}`);
    assert.ok(c.asks.includes('price'), `${s[1]} / ${text}: 가격을 여쭌다`);
    assert.equal(c.sheet, s[1], `${s[1]} / ${text}`);
  }
  assert.ok(seen > 100);
});

test('가격표를 나누는 자리: 「12,000원/장」의 빗금에서는 나누지 않고, 세는 말로 시작하는 이름은 상품으로 읽는다', () => {
  for (const name of ['매직', '명함', '개인 레슨', '회화 수업', '장갑', '부케', '통닭', '건강 검진']) for (const put of ['염색 7만원 / * 3만원 / 첫 방문 20% 할인', '염색 7만원/* 3만원/첫 방문 20% 할인', '염색 7만원, * 3만원, 첫 방문 20% 할인']) {
    assert.deepEqual(clear([`염색, ${name}`, put.replace('*', name)])[0], ['염색 70000', `${name} 30000`], put.replace('*', name));
  }
  for (const [line, rows, names] of [
    ['티셔츠 12,000원/장, 첫 구매 10% 할인', ['티셔츠 1장 12000'], ['첫 구매']], ['티셔츠 12,000원/장부터, 첫 구매 10% 할인', [], ['티셔츠', '첫 구매']], ['티셔츠 12,000원/장~, 첫 구매 10% 할인', [], ['티셔츠', '첫 구매']],
    ['티셔츠 소 3만원 / 중 5만원 / 대 7만원부터', ['티셔츠 소 30000', '티셔츠 중 50000'], ['티셔츠 대']],
    // 값과 상관없는 괄호는 걷고, 값이 달라진다는 괄호가 붙은 값은 하나로 세우지 않는다
    ['티셔츠 12,000원 (인쇄 포함), 후드 문의', ['티셔츠 12000'], ['후드']], ['티셔츠(1-2인) 12,000원, 후드 문의', ['티셔츠 12000'], ['후드']], ['티셔츠 12,000원 (인쇄 별도), 후드 문의', [], ['티셔츠', '후드']], ['티셔츠 12,000원 (30장 이상), 후드 문의', [], ['티셔츠', '후드']],
    // 어느 문의에나 있는 말과 수는 상품의 이름이 아니다
    ['티셔츠 12,000원, 자세한 건 문의', ['티셔츠 12000'], []], ['티셔츠 12,000원, 30장 이상 10% 할인', ['티셔츠 12000'], []],
  ]) assert.deepEqual(clear(['티셔츠', line]), [rows, names], line);
});

test('다 알아들은 가격표의 답은 그대로고, 가격을 여쭐 때는 어느 가격표든 곁에 보인다', () => {
  for (const [s, text, want] of [
    [['단체 티셔츠, 맨투맨', '단체 티셔츠 12,000원/장, 맨투맨 25,000원/장'], '단체 티셔츠 30장이요', '단체 티셔츠 12000 × 30'], [['가족사진, 프로필', '가족사진 25만 원, 주말 30만 원, 프로필 10만 원'], '1월 9일 오후 2시에 가족사진이요', '주말 가족사진? 300000? × 1 | 가격표'],
    [['단체 티셔츠', '단체 티셔츠 1장 12,000원\n30장 이상 10% 할인'], '단체 티셔츠 5장이요', '단체 티셔츠 12000 × 5'], [['단체 티셔츠', '단체 티셔츠 1장 12,000원\n30장 이상 10% 할인'], '단체 티셔츠 40장이요', '단체 티셔츠 ? × 40 | 가격표'],
    [['가족사진', '가족사진 250,000원\n주말 추가금 50,000원'], '1월 9일 오후 2시에 가족사진이요', '가족사진 ? × 1 | 가격표'], [['가족사진', '가족사진 250,000원\n주말 추가금 50,000원'], '1월 8일 오후 2시에 가족사진이요', '가족사진 250000 × 1'],
    // 못 읽은 줄이 있어도 또렷이 찾은 상품의 답은 앞 판과 같다
    [['가족사진, 프로필, 여권사진', '가족사진 250,000원\n프로필 10만 원, 여권사진 2만 원, 보정 문의'], '가족사진이요', '가족사진 250000 × 1'], [['가족사진, 프로필, 여권사진', '가족사진 250,000원\n프로필 10만 원, 여권사진 2만 원, 보정 문의'], '여권사진이요', '여권사진? 20000? × 1 | 가격표'],
  ]) { assert.equal(read(s, text), want, `${s[1]} / ${text}`); if (!/^여권|가격표$/.test(want)) assert.ok(!('loose' in parse(s, text)), text); }
  // 품목이 여럿이거나, 크기가 빠졌거나, 가격표에 없는 이름이라 값을 비울 때도 보인다. 다 읽은 가격표인지는 rough로 가린다
  for (const [s, text, item] of [
    [['쿠키, 머핀', '쿠키 1,500원\n머핀 3,000원'], '쿠키 10개랑 머핀 5개 될까요?', ''], [['가족사진, 프로필', '가족사진 250,000원;프로필 100,000원'], '프로필이랑 가족사진 예약할게요', ''],
    [['딸기 케이크', '딸기 케이크 1호 42,000원, 2호 52,000원'], '딸기 케이크 하나 될까요?', '딸기 케이크'], [['커트, 펌', '커트 20,000원, 펌 80,000원'], '매직 얼마예요?', '매직'],
  ]) {
    const c = card(s, text), q = askNote(text, parse(s, text), TODAY);
    assert.deepEqual([c.values.item, c.values.price, c.asks.includes('price'), c.sheet, q.sheet, c.rough], [item, '', true, s[1], s[1], false], `${s[1]} / ${text}`);
  }
  assert.equal(card(TEES, '단체 티셔츠 40장이요').rough, true);
  // 가격표를 적지 않은 가게와 취소하는 글에는 보일 것이 없다
  assert.deepEqual([card(['가족사진', ''], '가족사진이요').sheet, parse(TEES, '단체 티셔츠 주문 취소할게요').sheet], ['', undefined]);
  // 고치는 주문의 글은 지금 조건에서 읽으니 가격표를 뒤지지 않는다
  assert.equal(orders.parse(ctx(TEES), '맨투맨 40장으로 할게요', { item: '맨투맨', price: 25000, count: 10, date: '2026-12-28', time: '14:00', terms: '' }).sheet, undefined);
});

test('보여 드리는 가격표는 적으신 글 그대로다. 영업시간처럼 가격이 아닌 줄만 빼고, 지금 품목의 이름만 굵게 한다', () => {
  const pricing = '커트 2만원 / 펌 8만원부터\n영업시간: 10:00~20:00\n\n휴무일: 일요일\n첫 방문 20% 할인';
  assert.equal(sheetOf({ products: '커트, 펌', pricing }).text, '커트 2만원 / 펌 8만원부터\n첫 방문 20% 할인');
  assert.equal(sheetOf({ products: '커트, 펌', pricing: '커트 2만원;영업시간： 10:00~20:00;펌 8만원부터' }).text, '커트 2만원;펌 8만원부터');
  // 가게 업무에 따로 저장한 품목은 이미 목록에 있어, 손으로 적으신 가격 칸의 글만 보인다
  assert.equal(sheetOf({ products: '커트', pricing: '커트 2만원부터\n드라이 15000원', priceList: { typed: '커트 2만원부터', rows: [{ item: '드라이', price: 15000 }] } }).text, '커트 2만원부터');
  assert.equal(sheetOf({ products: '커트', pricing: '영업시간: 10:00~20:00' }), null);
  // 영업시간 뒤에 같은 줄로 가격을 이어 적었으면 그 줄도 가격표다
  for (const hours of ['영업시간: 09:00~18:00', '휴무일: 일요일', '하루 제작 한도: 100개']) assert.equal(sheetOf({ products: '커트, 펌', pricing: `${hours}, 커트 2만원, 펌 8만원부터` }).text, `${hours}, 커트 2만원, 펌 8만원부터`);
  // 할인율이나 협의, 문의처럼 원으로 적지 않은 값 이야기도 마찬가지다
  for (const tail of ['30장 이상 10% 할인', '30장 이상 가격 협의', '후드티 가격 문의', '후드티 싯가', '단체 별도 문의']) assert.equal(sheetOf({ products: '티셔츠, 후드티', pricing: `티셔츠 12,000원\n영업시간: 09:00~18:00, ${tail}` }).text, `티셔츠 12,000원\n영업시간: 09:00~18:00, ${tail}`);
  assert.deepEqual(sheetBits(TEES[1], '단체 티셔츠'), [['단체 티셔츠', true], [' 12,000원/장, 맨투맨 25,000원/장, 30장 이상 10% 할인', false]]);
  // 이름 전체가 적힌 자리부터, 없으면 크기를 뺀 이름, 그것도 없으면 낱말이다
  const bold = item => sheetBits('딸기 케이크 1호 42,000원, 2호 52,000원\n레터링 케이크는 시안을 보고 말씀드려요\n꽃다발 소 3만원 / 대 7만원부터', item).filter(([, on]) => on).map(([t]) => t);
  assert.deepEqual([bold('레터링 케이크'), bold('딸기 케이크 2호'), bold('꽃다발 대'), bold('초코 케이크'), bold('드라이')], [['레터링 케이크'], ['딸기 케이크'], ['꽃다발'], ['케이크', '케이크'], []]);
  assert.deepEqual([sheetBits('커트 2만원', ''), sheetBits('', '커트'), sheetBits('커트 (남) 2만원', '커트 (남)*+?'), sheetBits('커트 (남) 2만원', '커트(남)')], [[['커트 2만원', false]], [], [['커트', true], [' (남) 2만원', false]], [['커트 (남)', true], [' 2만원', false]]]);
  assert.deepEqual([inSheet(HAIR[1], '매직'), inSheet(HAIR[1], '펌'), inSheet(HAIR[1], '드라이'), inSheet('', '커트')], [true, true, false, false]);
  // 붙여 적은 이름으로도 찾고, 상품 칸에 띄어 적은 이름은 띄어 적은 그대로 품목에 선다
  assert.deepEqual(sheetBits('단체 티셔츠 12,000원/장', '단체티셔츠'), [['단체 티셔츠', true], [' 12,000원/장', false]]);
  assert.equal(read(['딸기 케이크, 레터링 케이크', '딸기 케이크 42,000원, 레터링 케이크는 시안을 보고 말씀드려요 (크기마다 달라요)'], '레터링 케이크 하나 될까요?'), '레터링 케이크? ? × 1 | 가격표');
  // 낱말로 찾을 때 한 글자는 다른 낱말이 없을 때만 찾는다(「꽃 바구니」의 꽃으로 꽃다발을 짚지 않는다)
  assert.deepEqual(sheetBits('꽃다발 5만원, 바구니 3만원', '꽃 바구니').filter(([, on]) => on).map(([t]) => t), ['바구니']);
  // 「12,000원/장」으로 적은 상품은 답장에서도 장으로 센다. 다 읽은 가격표면 상품 목록이 이미 그 말을 안다
  assert.deepEqual([orders.units(ctx(TEES)).map(u => `${u.item} ${u.per}`), orders.units(ctx(['단체 티셔츠', '단체 티셔츠 12,000원/장']))], [['단체 티셔츠 장', '맨투맨 장'], []]);
  // 요일 이야기가 섞여 값을 고르지 못하는 가격표에서도 세는 말은 안다. 오늘 목록과 거래 명세도 같은 말로 센다
  const mixed = ctx(['티셔츠', '티셔츠 12,000원/장, 주말에는 별도 문의, 첫 방문 할인']);
  assert.deepEqual([orders.units(mixed).map(u => `${u.item} ${u.per}`), orders.counter(mixed)('티셔츠'), orders.counter(ctx(TEES))('단체 티셔츠'), orders.counter(ctx(TEES))('에코백')], [['티셔츠 장'], '장', '장', '개']);
  // 따로 파는 상품은 이름에 든 다른 상품의 세는 말을 빌리지 않는다. 견적 칸도 답장도 「명함 케이스 3개」다. 가격표에 없는 이름만 비슷한 상품의 말을 따른다
  const cards = ctx(['명함, 명함 케이스', '명함 1장 2,000원\n명함 케이스 5,000원']), said = item => {
    const { order } = orders.preview(cards, { orders: [], rules: [] }, { item, price: 5000, count: 3, date: '2026-12-28', time: '14:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: 60 }), w = readWork({ orders: [order], catalog: orders.offers(cards), units: orders.units(cards) });
    return [perOf(w, item), / 3(.) 가능합니다/.exec(quoteText(w.orders[0], '', { today: TODAY }))?.[1]];
  };
  assert.deepEqual([said('명함 케이스'), said('명함'), said('금박 명함')], [['개', '개'], ['장', '장'], ['장', '장']]);
  // 적으신 글자(①, ㎡)는 바꾸지 않고, 「A4」처럼 영문과 숫자로 된 이름도 찾는다. 다른 규격(A40)의 앞머리는 아니다
  assert.deepEqual(sheetBits('①단체 티셔츠 12,000원/장 ②바닥 ㎡당 3만원부터', '단체 티셔츠'), [['①', false], ['단체 티셔츠', true], [' 12,000원/장 ②바닥 ㎡당 3만원부터', false]]);
  const sizes = 'A4 8만원부터, 3D 문의, 엽서 5천원';
  assert.deepEqual([inSheet(sizes, 'A4', true), inSheet(sizes, 'a4'), inSheet(sizes, '3D'), inSheet(sizes, 'A'), inSheet('A40 문의', 'A4', true)], [true, true, true, false, false]);
  // 다 읽지 못한 가격표면 비슷한 이름까지, 다 읽은 가격표면 그 이름이 적혀 있는지만 본다
  assert.deepEqual([inSheet(HAIR[1], '볼륨 매직', true), inSheet('커트 20,000원, 매직 80,000원', '볼륨 매직'), inSheet('딸기 케이크 1호 42,000원, 2호 52,000원', '딸기 케이크')], [true, false, true]);
  // 다 읽은 가격표는 앞 판과 똑같이 읽고 짐작할 것(rows)이 없다
  for (const s of [['커트, 펌', '커트 20,000원;펌 80,000원'], ['가족사진', '25만 원'], ['딸기 케이크', '딸기 케이크 1호 42,000원, 2호 52,000원, 레터링 추가금 5,000원']]) { assert.equal(sheetOf({ products: s[0], pricing: s[1] }).rows, undefined, s[1]); assert.equal(priceRows({ products: s[0], pricing: s[1] }, true), null, s[1]); }
});
