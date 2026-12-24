'use strict';

// 가격 칸은 사장님이 편한 대로 적는다. 어떻게 적든 값이 하나로 딱 떨어지면 읽고, 조건이나 폭이 붙으면 값을 세우지 않는다. 가게와 상품은 모두 지어냈다
const test=require('node:test');
const assert=require('node:assert/strict');
const {catalog,parse}=require('../src/solio-studio-orders.cjs');
const {priceLines,feeNames,shopNote}=require('../src/solio-order-shop.cjs');
const {cakeNote}=require('../src/solio-cake-inquiry.cjs');
const read=(pricing,products='')=>catalog({canon:{pricing,products}}).map(v=>v.item+' '+v.price);

test('앱이 가격 칸에 본보기로 적어 둔 글을 앱이 그대로 읽는다',async()=>{
  const {CANON_FIELDS}=await import('../renderer/solio-today-list.mjs');
  const hint=key=>CANON_FIELDS.find(f=>f.key===key).hint.replace(/^예: /,'');
  assert.deepEqual(read(hint('pricing'),hint('products')),['가족사진 250000']);
  const canon={products:hint('products'),pricing:hint('pricing'),oneLiner:hint('oneLiner')};
  assert.equal(parse({today:'2026-12-25',nowHHmm:'10:30',canon,state:{},tables:{},facts:new Map()},'가족사진 예약하고 싶어요. 내일 오후 3시요').fields.price,250000);
});
test('같은 값은 어떻게 적어도 같은 값이다',()=>{
  for(const line of ['가족사진 25만 원','가족사진 25만원','가족사진 25만','가족사진25만원','가족사진 250,000원','가족사진 250,000','가족사진 250000','가족사진 250000원','가족사진 ₩250,000','가족사진 ￦250,000','가족사진 \\250,000','가족사진: 25만원','가족사진:250,000',
    '가족사진 - 25만원','가족사진 = 250,000원','가족사진(250,000원)','가족사진 (25만원)','- 가족사진 25만원','• 가족사진 25만원','1. 가족사진 25만원','가족사진 25만원.','가족사진 25만원 (부가세 포함)','가족사진 250,000원, 보정 포함'])
    assert.deepEqual(read(line,'가족사진'),['가족사진 250000'],line);
  for(const line of ['딸기 케이크 1호 4만 3천 원','딸기 케이크 1호 4만3천원','딸기 케이크 1호 4만3천','딸기 케이크 1호 4만3000원','딸기 케이크 1호 4만 3,000원','딸기 케이크 1호 4.3만원','딸기 케이크 1호 43,000','딸기 케이크 1호 43,000원 (2~3인)','딸기 케이크 1호 43,000원, 문구 포함'])
    assert.deepEqual(read(line,'딸기 케이크'),['딸기 케이크 1호 43000'],line);
  for(const line of ['마카롱 3천원','마카롱 3천 원','마카롱 개당 3,000원','마카롱 1개당 3천원','마카롱 한 개 3,000원','마카롱 1개 3,000원'])assert.deepEqual(read(line,'마카롱'),['마카롱 3000'],line);
  // 상품 칸에 「1개」까지 이름으로 적었으면 이름이다
  assert.deepEqual(read('수제 비누 1개 6,000원','수제 비누 1개, 수제 비누 5개 세트'),['수제 비누 1개 6000']);
});
test('값이 하나로 서지 않거나 조건이 붙은 줄은 값을 세우지 않는다',()=>{
  for(const line of ['가족사진 25만원부터','가족사진 25만원~','가족사진 20~30만원','가족사진 20 ~ 30만원','가족사진 20만~30만원','가족사진 20-30만원','가족사진 20 - 30만원','가족사진 20만원에서 30만원','가족사진 25만원 정도','가족사진 25만원대','가족사진 25만원 이상','가족사진 25만원 (부가세 별도)','가족사진 25만원 (부가세 미포함)','가족사진 25만원, 배송비 불포함',
    '가족사진 25만원 (4인 기준)','가족사진 25만원 (4인)','가족사진 0원','가족사진 무료','가족사진 200','가족사진 2027','가족사진 20,000, 주말 30,000','가족사진 20000, 현금가 18000','가족사진 2만원, 현금가 1만8천원','가족사진 2만, 주말 3만'])
    assert.deepEqual(read(line,'가족사진'),[],line);
});
test('한 줄에 이어 적은 가격은 쉼표, 빗금, 점, 빈칸 어느 것으로 이어도 상품마다 나눈다',()=>{
  const want=['증명사진 20000','가족사진 250000'],goods='증명사진, 가족사진';
  for(const line of ['증명사진 2만원, 가족사진 25만원','증명사진 2만, 가족사진 25만','증명사진 20,000, 가족사진 250,000','증명사진 20,000원 / 가족사진 250,000원','증명사진 20,000/가족사진 250,000','증명사진 2만원 가족사진 25만원','증명사진 2만원 · 가족사진 25만원','• 증명사진 2만원 • 가족사진 25만원','증명사진 2만원, 가족사진 25만원, 보정 포함','증명사진 2만원, 가족사진 25만원,'])
    assert.deepEqual(read(line,goods),want,line);
  assert.deepEqual(read('마카롱 2,500원, 쿠키 세트 1만8천원, 딸기 케이크 1호 43,000원','마카롱, 쿠키, 케이크'),['마카롱 2500','쿠키 세트 18000','딸기 케이크 1호 43000'],'상품 칸의 이름보다 자세히 적은 이름');
  // 상품 칸을 비웠으면 조건이나 따로 받는 돈이 끼지 않은 줄만 나눈다
  assert.deepEqual(read('증명사진 2만원, 가족사진 25만원'),want);
  for(const line of ['가족사진 25만원, 출장 5만원','가족사진 25만원, 주말 30만원','가족사진 25만원, 예약금 5만원','가족사진 25만원, 인화 추가 5천원'])assert.deepEqual(read(line),[],line);
});
test('크기만 떨어져 나온 값은 앞의 상품에 이어 읽고, 앞의 상품이 없으면 다른 상품에 붙이지 않는다',()=>{
  const goods='딸기 케이크, 치즈 케이크';
  assert.deepEqual(read('딸기 케이크 1호 42,000원, 2호 52,000원',goods),['딸기 케이크 1호 42000','딸기 케이크 2호 52000']);
  assert.deepEqual(read('딸기 케이크 1호 4만2천원, 2호 5만2천원 / 치즈 케이크 1호 39,000, 2호 49,000',goods),['딸기 케이크 1호 42000','딸기 케이크 2호 52000','치즈 케이크 1호 39000','치즈 케이크 2호 49000']);
  assert.deepEqual(read('1호 42,000원, 2호 52,000원',goods),[],'어느 케이크의 값인지 모른다');
  assert.deepEqual(read('컵 12,000원, 2호 15,000원','컵, 케이크'),[],'앞의 이름에 크기가 없으면 잇지 않는다');
  // 파는 것이 하나뿐이면 크기만 적거나 값만 적어도 그 상품이다
  assert.deepEqual(read('1호 42,000원, 2호 52,000원, 3호 6만 2천원','딸기 케이크'),['딸기 케이크 1호 42000','딸기 케이크 2호 52000','딸기 케이크 3호 62000']);
  for(const line of ['25만 원','250,000원','가격 25만원','가격: 250,000원'])assert.deepEqual(read(line,'가족사진'),['가족사진 250000'],line);
  assert.deepEqual(read('25만 원','가족사진, 증명사진'),[],'어느 상품의 값인지 모른다');
});
test('가격 칸에 함께 적은 가게 조건은 건드리지 않고, 추가금도 편하게 적은 대로 읽는다',()=>{
  const rules=['영업시간: 09:00~18:00','휴무일: 월요일','최소 준비시간: 24시간','시간당 제작 한도: 1개','하루 제작 한도: 1000','별칭: 딸기=딸기 케이크'];
  assert.deepEqual(priceLines({products:'딸기 케이크',pricing:rules.join('\n')}),rules);
  assert.deepEqual(feeNames({products:'딸기 케이크, 토퍼',pricing:'딸기 케이크 1호 4만2천원, 토퍼 추가금 1천원, 레터링 추가금 3천원'}),['토퍼','레터링']);
  // 주문 창구의 금액은 숫자로 또박또박 적은 가게와 같다
  const text='딸기 케이크 1호 2개 주문할게요. 2027년 1월 5일 오후 3시 픽업, 레터링 “축하해”',amount=pricing=>shopNote(cakeNote(text),text,{canon:{products:'딸기 케이크',pricing},today:'2026-12-25',nowHHmm:'10:30'}).amount;
  const plain=amount('딸기 케이크 1호 42,000원\n레터링 추가금: 3,000원');
  assert.equal(plain,90000);
  for(const pricing of ['딸기 케이크 1호 4만2천원\n레터링 추가금: 3천원','딸기 케이크 1호: 42,000\n레터링 추가금 ₩3,000','- 딸기 케이크 1호 4만 2천 원\n- 레터링 추가금: 3천 원'])assert.equal(amount(pricing),plain,pricing);
});
