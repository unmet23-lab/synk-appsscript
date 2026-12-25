'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {cakeNote}=require('../src/solio-cake-inquiry.cjs');
const {shopNote}=require('../src/solio-order-shop.cjs');
const {parse}=require('../src/solio-studio-orders.cjs');

const title='12월 26일 오후 3시 픽업 가능할까요?\n딸기 케이크 1호 ';
const ctx={today:'2026-12-21',nowHHmm:'12:00',canon:{products:'딸기 케이크',pricing:'딸기 케이크 1호 44000원'}};
test('단가 질문은 수량을 덮거나 가격표로 견적을 확정하지 않는다',()=>{
  for(const unit of ['한 개에 42,000원','1개당 4만원','한 판에 42천 원','한 개에 4만 2천 원','한 개에 얼마','한 개에 4~5만원'])for(const gap of [',',', ', ', 레터링 없이\n']){
    const text=title+'2개'+gap+unit+' 맞죠?';
    const note=cakeNote(text);
    assert.equal(note.fields.count,'2개');
    assert.equal(note.review,true);
    assert.equal(shopNote(note,text,ctx).amount,0);
    assert.equal(cakeNote(title+unit+' 맞죠?').fields.count,undefined);
  }
});
test('변경, 취소와 다수 수량은 검토를 유지하고 일반 11개 주문은 줄이지 않는다',()=>{
  for(const end of ['아까 2개 말고 3개로 바꿔 주세요.','주문 취소할게요.','3개']){
    const note=cakeNote(title+'2개, 레터링 없이\n'+end);
    assert.equal(note.review,true);
    if(end.includes('3개'))assert.equal(note.fields.count,undefined);
  }
  assert.equal(cakeNote(title+'11개에 42만원').fields.count,'11개');
  assert.equal(cakeNote(title+'한 개에 초도 부탁해요').fields.count,'1개');
});
test('무게나 부피, 길이로만 적은 수를 조용히 1개로 넘기지 않는다. 가격표의 이름에 든 무게는 그 상품의 크기다',()=>{
  const canon={industry:'가게',products:'',oneLiner:'',pricing:'불고기 18,000원\n송편 15,000원\n김치 20,000원\n콜드브루 9,000원\n리본 2,000원\n캔들 200g 18,000원\n케이크 40,000원\n액자 25,000원'};
  const read=said=>{const r=parse({today:'2026-12-21',nowHHmm:'12:00',canon,state:{},tables:{},facts:new Map()},said);return [r.fields.count,r.maybe.count||null,r.unread.includes('count')];};
  for(const said of ['불고기 600g 주문이요','불고기 600그램 보내 주세요','송편 2kg 주문할게요','김치 10키로 보내 주세요','콜드브루 500ml 주문할게요','콜드브루 2리터 주문이요','리본 5m 주문이요',
    '불고기 한 키로 주문이요','불고기 일키로 주문이요','송편 한 킬로그램 주문이요','콜드브루 한 리터 주문이요','리본 한 미터 주문이요','리본 50cm 주문이요','리본 150센티 주문할게요','리본 30mm 주문할게요','콜드브루 1.5L 주문이요','콜드브루 1.8 L 보내 주세요'])assert.deepEqual(read(said),[null,1,true],said);
  assert.deepEqual([read('액자 30x40cm 주문이요'),read('액자 30cm 두 개 주문이요'),read('불고기 한 키로 두 팩 주문이요')],[[null,null,false],[2,null,false],[2,null,false]]);
  assert.deepEqual([read('캔들 200g 주문할게요'),read('캔들 200g 3개 주문할게요'),read('케이크 15cm 주문이요')],[[null,null,false],[3,null,false],[null,null,false]]);
});
test('「1.5L」와 「2.5키로」의 점을 1월 5일로 읽지 않는다. 점으로 적은 날짜는 그대로 읽는다',()=>{
  const canon={industry:'가게',products:'',oneLiner:'',pricing:'식혜 9,000원\n고구마 8,000원\n리본 2,000원\n티셔츠 15,000원'},date=said=>parse({today:'2026-12-21',nowHHmm:'12:00',canon,state:{},tables:{},facts:new Map()},said).fields.date;
  for(const said of ['식혜 1.5L 주문이요','식혜 1.8 L 보내 주세요','식혜 1.5리터 주문이요','고구마 2.5키로 주문이요','고구마 2.5KG 주문이요','리본 1.5m 주문이요','리본 1.5미터 주문이요','고구마 1.5박스요','고구마 1.5배 크기로 하나요'])assert.equal(date(said),'',said);
  for(const [said,want] of [['식혜 하나 12.30에 찾을게요','2026-12-30'],['식혜 하나 1.5 3시에 찾을게요','2027-01-05'],['식혜 하나 1/5에 찾을게요','2027-01-05'],['티셔츠 12.30 L 사이즈 하나요','2026-12-30'],['12.30 점심에 식혜 하나 찾을게요','2026-12-30']])assert.equal(date(said),want,said);
});
test('세는 말이 붙은 수와 주소의 번지는 받는 날이 아니다. 다른 말이 붙은 날짜는 그대로 읽는다',()=>{
  const canon={industry:'가게',products:'',oneLiner:'',pricing:'쿠키 3,000원\n케이크 40,000원\n가족사진 200,000원'},read=said=>parse({today:'2026-12-21',nowHHmm:'12:00',canon,state:{},tables:{},facts:new Map()},said).fields,date=said=>read(said).date;
  for(const said of ['3-4명이 먹을 케이크 추천해 주세요','가족사진 3-4 명 촬영하고 싶어요','가족사진 1.5시간 촬영 가능한가요','가족사진 1.5 시간 정도 가능할까요','쿠키 2-3박스 주문하려고요','쿠키 1/2박스도 되나요','케이크 3-4인용으로 주세요','제작에 2-3일 걸리나요?','2-3주 안에 될까요','1-2월 중에 가족사진 찍고 싶어요',
    '2-3살 아이가 먹을 거예요. 쿠키 하나 주세요','3-2반 아이들 쿠키 서른 개요','2-3단 케이크도 되나요','쿠키 2-3가지 맛으로요','가족사진 5-6장 인화요','쿠키 하나 1-2층으로 올려 주세요','쿠키 하나 서울 마포구 망원동 12-3 301호로 보내 주세요','주소는 마포구 양화로 1-5예요. 쿠키 하나요'])assert.equal(date(said),'',said);
  for(const [tail,want] of [['12.30인데 가능할까요','2026-12-30'],['1.5점심에 찾을게요','2027-01-05'],['1.5배송 부탁드려요','2027-01-05'],['12.30병원으로 보내 주세요','2026-12-30'],['1.5개업식에 쓸 거예요','2027-01-05'],['1.5분당으로 보내 주세요','2027-01-05'],['12-30일까지요','2026-12-30'],['12-30일 안에 부탁드려요','2026-12-30'],
    ['12/30 세트로요','2026-12-30'],['12/30월요일은 아니고요','2026-12-30'],['12-30에 망원동으로 보내 주세요','2026-12-30'],['주소는 망원동이고 12-30까지요','2026-12-30'],['가족 3-4명이 12/30 3시에 갈게요','2026-12-30']])assert.equal(date('쿠키 하나 '+tail),want,tail);
  // 물건을 어림한 수와 어느 쪽인지 모르는 「2-3일」은 확인을 받는다. 먹을 사람 수는 그러지 않는다
  assert.deepEqual(['케이크 1호 2-3박스요','케이크 1호 2-3일 뒤에요','케이크 1호 3-4명이 먹어요'].map(said=>cakeNote(said).review),[true,true,false]);
});
test('양식에 번호를 달아 답한 글은 번호를 떼고 읽는다. 띄어 적은 날짜와 수는 번호가 아니다',()=>{
  const canon={industry:'케이크',products:'초코 케이크',oneLiner:'',pricing:'초코 케이크 1호 45,000원\n초코 케이크 2호 55,000원'},read=said=>{const f=parse({today:'2026-12-21',nowHHmm:'12:00',canon,state:{},tables:{},facts:new Map()},said).fields;return [f.item,f.count,f.date,f.time];};
  const want=['초코 케이크 2호',null,'2026-12-30','15:00'],two=[want[0],2,...want.slice(2)];
  for(const said of ['1. 초코 케이크 2호\n2. 12/30\n3. 오후 3시','1) 초코 케이크 2호\n2) 12.30\n3) 오후 3시','1. 김하늘 2. 12월 30일 3. 오후 3시 4. 초코 케이크 2호','안녕하세요!\n1.초코 케이크 2호\n2.12/30 오후 3시','1. 김하늘\n2. 010-1234-5678\n3. 12/30 오후 3시\n4. 초코 케이크 2호','초코 케이크 2호요\n2. 12.30 오후 3시'])assert.deepEqual(read(said),want,said);
  for(const said of ['1. 초코 케이크 2호 2개\n2. 12/30 오후 3시','1. 초코 케이크 2호\n2. 2개\n3. 12월 30일 오후 3시'])assert.deepEqual(read(said),two,said);
  assert.deepEqual(['12. 30. 오후 3시에 갈게요','1. 5 오후 3시에 갈게요','1.5 화 오후 3시에 갈게요','2026. 12. 30. 오후 3시','12-30 오후 3시요'].map(said=>read(said)[2]),['2026-12-30','2027-01-05','2027-01-05','2026-12-30','2026-12-30']);
  // 「1. 3호」의 3호는 크기고, 「초코 1. 바닐라 2.」의 1과 2는 수라 조용히 1개로 넘기지 않는다
  assert.equal(cakeNote('1. 3호 케이크 하나요').fields.size,'3호');
  assert.equal(parse({today:'2026-12-21',nowHHmm:'12:00',canon,state:{},tables:{},facts:new Map()},'초코 1. 바닐라 2. 부탁드려요').unread.includes('count'),true);
});
