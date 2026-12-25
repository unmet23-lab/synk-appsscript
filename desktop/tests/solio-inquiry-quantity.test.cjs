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
