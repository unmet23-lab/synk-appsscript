// 가격표에 하나의 값으로 적은 줄(「단체 티셔츠 1장 12,000원」, 「장당 12,000원」, 「1인 45,000원」). 하나를 뜻하는 말은 이름에서 떼고, 손님이 그 말로 센 수를 주문한 수로 읽는다.
// 줄 읽기는 src/solio-order-shop.cjs, 상품과 수는 src/solio-studio-orders.cjs(offers, inUnits), 화면은 renderer/solio-ask-read.mjs가 맡는다. 자료는 모두 합성이다(2026-12-25)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { askNote, askRead } from '../renderer/solio-ask-read.mjs';
import { catalogOf, ownPrice } from '../renderer/solio-work-model.mjs';
const need = createRequire(import.meta.url), orders = need('../src/solio-studio-orders.cjs'), { eachOf, priceRows } = need('../src/solio-order-shop.cjs');

const TODAY = '2026-12-24';   // 목요일. 26일이 토요일이다
/* 상품 칸에는 값과 하나를 뜻하는 말을 뺀 이름만 적혀 있다 */
const GOODS = ['단체 티셔츠', '에코백', '주말 원데이 클래스', '원데이 클래스', '방문 강의', '도시락', '장미 꽃다발'];
const ctx = (pricing, products = GOODS.filter(g => pricing.includes(g)).join(', ')) => ({ today: TODAY, nowHHmm: '10:00', canon: { products, pricing, oneLiner: '' }, state: {}, tables: {}, facts: new Map() });
const card = (shop, text) => askRead(text, orders.parse(ctx(shop), text, null), TODAY);
/* 「단체 티셔츠 12000 × 30」은 확인 없이 읽은 것이고, 확인을 받는 칸에는 ?가 붙는다 */
const read = (shop, text) => { const c = card(shop, text), k = f => `${c.values[f]}${c.asks.includes(f) ? '?' : ''}`; return `${k('item')} ${k('price')} × ${k('count')}`; };
const FORMS = ['단체 티셔츠 1장 12,000원', '단체 티셔츠 1 장 12,000원', '단체 티셔츠 장당 12,000원', '단체 티셔츠 1장당 12,000원', '단체 티셔츠 한 장 12,000원', '단체 티셔츠 한 장에 12,000원', '단체 티셔츠 12,000원/장', '단체 티셔츠 12,000원 / 1장', '단체 티셔츠 12,000원(장당)', '단체 티셔츠 12,000원 (1장)',
  '단체 티셔츠(장당) 12,000원', '단체 티셔츠(1장) 12,000원', '단체 티셔츠: 장당 12,000원', '단체 티셔츠 - 1장 12,000원', '단체 티셔츠 1장 기준 12,000원', '단체 티셔츠 1장 1만2천원'];

test('하나의 값은 어떤 꼴로 적어도 같은 상품으로 읽고, 손님이 센 수를 확인 없이 받는다', () => {
  for (const line of FORMS) {
    assert.deepEqual(orders.offers(ctx(line)).map(r => [r.item, r.price, r.per]), [['단체 티셔츠', 12000, '장']], line);
    for (const text of ['단체 티셔츠 30장이요', '단체 티셔츠 서른 장 될까요?', '단체 티셔츠 30매 견적 부탁드려요', '단체 티셔츠 30개요']) assert.equal(read(line, text), '단체 티셔츠 12000 × 30', `${line} / ${text}`);
    assert.equal(read(line, '단체 티셔츠 30벌이요'), '단체 티셔츠 12000 × 30?', `${line}: 비슷한 말로 세었으면 확인을 받는다`);
  }
  // 다른 상품과 나란히 적어도, 한 줄에 이어 적어도 같다
  for (const shop of ['단체 티셔츠 1장 12,000원;에코백 1개 8,000원', '단체 티셔츠 1장 12,000원, 에코백 1개 8,000원', '단체 티셔츠 12,000원/장, 에코백 8,000원/개', '단체 티셔츠 장당 12,000원\n에코백 개당 8,000원']) assert.deepEqual(['단체 티셔츠 30장이요', '에코백 12개요'].map(t => read(shop, t)), ['단체 티셔츠 12000 × 30', '에코백 8000 × 12'], shop);
  // 가격표에 적힌 이름은 「자료」의 칸이 그대로 쓴다. 뗀 이름에는 raw로 달아 둔다
  assert.deepEqual(orders.offers(ctx('단체 티셔츠 12,000원/장')), [{ item: '단체 티셔츠', price: 12000, per: '장', raw: '단체 티셔츠 1장' }]);
  assert.deepEqual(orders.catalog(ctx('단체 티셔츠 12,000원/장')), [{ item: '단체 티셔츠 1장', price: 12000 }]);
});

test('파는 묶음이 여럿이거나 조건이 붙은 줄은 하나의 값으로 떼지 않는다', () => {
  const kept = shop => orders.offers(ctx(shop)).map(r => [r.item, r.per || '']);
  for (const [shop, want] of [
    ['증명사진 1장 10,000원;증명사진 4장 20,000원', [['증명사진 1장', ''], ['증명사진 4장', '']]], ['클래스 1인 45,000원;클래스 2인 80,000원', [['클래스 1인', ''], ['클래스 2인', '']]], ['PT 1회 60,000원;PT 10회 500,000원', [['PT 1회', ''], ['PT 10회', '']]], ['명함 1장 500원;명함 200장 15,000원', [['명함 1장', ''], ['명함 200장', '']]],
    ['단체 티셔츠 12,000원;단체 티셔츠 1장 13,000원', [['단체 티셔츠', ''], ['단체 티셔츠 1장', '']]], ['단체 티셔츠 12,000원;단체 티셔츠 1장 12,000원', [['단체 티셔츠', '']]],
    ['티셔츠 30장 이상 1장 10,000원', [['티셔츠 30장 이상 1장', '']]], ['가족사진 250,000원;가족사진 추가 1인 20,000원', [['가족사진', ''], ['가족사진 추가 1인', '']]], ['연습실 1시간 15,000원', [['연습실 1시간', '']]], ['장미 꽃다발 1다발 30,000원', [['장미 꽃다발', '다발']]],
  ]) assert.deepEqual(kept(shop), want, shop);
  assert.deepEqual(['티셔츠 1장', '티셔츠(장당)', '한 장', '티셔츠 10장', '티셔츠 추가 1장', '1인 셰프 코스', '사장', '대리석 1판'].map(n => eachOf(n)), [{ name: '티셔츠', per: '장' }, { name: '티셔츠', per: '장' }, null, null, null, null, null, { name: '대리석', per: '판' }]);
  // 값을 나누는 빗금은 하나의 값이 아니다
  assert.deepEqual(priceRows({ pricing: '커트 20,000원/펌 80,000원', products: '커트, 펌' }).map(r => [r.item, r.price]), [['커트', 20000], ['펌', 80000]]);
});

test('그 상품을 세는 말로 적은 수만 주문한 수다. 다른 것을 센 수는 곱하지 않고 여쭌다', () => {
  for (const [shop, rows] of [
    ['원데이 클래스 1인 45,000원', [['원데이 클래스 8명이요', '원데이 클래스 45000 × 8'], ['원데이 클래스 여덟 명 예약할게요', '원데이 클래스 45000 × 8'], ['원데이 클래스 1인당 얼마예요?', '원데이 클래스 45000 × 1'], ['원데이 클래스 둘이 가려고요', '원데이 클래스 45000 × ?'], ['원데이 클래스 인당 얼마예요? 6명 갈게요', '원데이 클래스 45000 × 6?']]],
    ['방문 강의 1회 300,000원', [['방문 강의 4회 부탁드려요', '방문 강의 300000 × 4'], ['방문 강의 두 번이요', '방문 강의 300000 × 2'], ['20명 대상으로 방문 강의 문의드려요', '방문 강의 300000 × 1?'], ['방문 강의 3회차까지 하고 싶어요', '방문 강의 300000 × 1?']]],
    ['도시락 1인분 9,000원', [['도시락 30인분이요', '도시락 9000 × 30'], ['도시락 20인분짜리 1개요', '도시락 9000 × ?'], ['도시락 30명 먹을 거예요', '도시락 9000 × ?']]],
    ['장미 꽃다발 1다발 30,000원', [['장미 꽃다발 3다발이요', '장미 꽃다발 30000 × 3'], ['장미 꽃다발 20송이로요', '장미 꽃다발 30000 × ?']]],
    ['단체 티셔츠 1장 12,000원', [['단체 티셔츠 3박스요', '단체 티셔츠 12000 × ?'], ['단체 티셔츠 얼마예요?', '단체 티셔츠 12000 × 1'], ['단체 티셔츠 장당 얼마예요?', '단체 티셔츠 12000 × 1'], ['단체 티셔츠 서른 장 얼마예요?', '단체 티셔츠 12000 × 30'], ['단체 티셔츠 스물 한 장 얼마예요?', '단체 티셔츠 12000 × 21'], ['단체 티셔츠 21장 가격이 궁금해요', '단체 티셔츠 12000 × 21'], ['단체 티셔츠 30장이면 장당 얼마예요?', '단체 티셔츠 12000 × 30?'], ['시안 2장 보내드려요. 단체 티셔츠 30장이요', '단체 티셔츠 12000 × 30?']]],
  ]) for (const [text, want] of rows) assert.equal(read(shop, text), want, `${shop} / ${text}`);
});

test('바꿔 달라는 답도 그 상품을 세는 말로 읽는다', () => {
  const fix = (shop, item, count, text) => { const r = orders.parse(ctx(shop), text, { item, price: 1000, count, date: '2026-12-28', time: '14:00', amount: 1000 * count }); return r.unread.includes('count') ? '?' : r.fields.count ?? null; };
  assert.equal(fix('원데이 클래스 1인 45,000원', '원데이 클래스', 8, '6명으로 바꿔 주세요'), 6);
  assert.equal(fix('원데이 클래스 1인 45,000원', '원데이 클래스', 8, '2명 더 갈게요'), 10);
  assert.equal(fix('방문 강의 1회 300,000원', '방문 강의', 4, '5회로 바꿔 주세요'), 5);
  assert.equal(fix('방문 강의 1회 300,000원', '방문 강의', 4, '20명으로 늘었어요'), null, '듣는 사람의 수다');
  assert.equal(fix('단체 티셔츠 1장 12,000원', '단체 티셔츠', 30, '40장으로 바꿔 주세요'), 40);
});

test('가격표에 적힌 이름(「티셔츠 1장」)으로 골라도 같은 상품이고, 견적에는 뗀 이름이 선다', () => {
  const shop = '단체 티셔츠 1장 12,000원;원데이 클래스 1인 45,000원;주말 원데이 클래스 1인 55,000원', w = { catalog: orders.offers(ctx(shop)) };
  assert.deepEqual(['단체 티셔츠', '단체 티셔츠 1장', '단체티셔츠1장', '에코백'].map(n => catalogOf(w, n)?.price ?? null), [12000, 12000, 12000, null]);
  const make = v => orders.preview(ctx(shop), { orders: [], rules: [] }, { count: 30, date: '2026-12-28', time: '14:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: 60, ...v });
  assert.deepEqual([make({ item: '단체 티셔츠 1장', price: 12000 })].map(o => [o.order.item, o.order.amount, o.priceWarning])[0], ['단체 티셔츠', 360000, '']);
  assert.equal(make({ item: '단체 티셔츠', price: 11000 }).priceWarning, '등록 단가 12,000원과 다릅니다.');
  // 요일마다 값이 다른 하나의 값도 받는 날로 고른다
  assert.deepEqual(['26일에 원데이 클래스 4명이요', '28일에 원데이 클래스 4명이요'].map(t => read(shop, t)), ['주말 원데이 클래스? 55000? × 4', '원데이 클래스 45000 × 4']);
  assert.deepEqual(make({ item: '원데이 클래스 1인', price: 45000, date: '2026-12-26' }).day, { '원데이 클래스': { item: '주말 원데이 클래스', price: 55000 } });
  const note = text => askNote(text, orders.parse(ctx(shop), text, null), TODAY, { keep: ['item'] });
  assert.deepEqual([ownPrice(w, '원데이 클래스 1인', note('26일에 갈게요')), ownPrice(w, '원데이 클래스', note('28일에 갈게요'))], ['55000', '45000']);
});
