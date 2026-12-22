'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {cakeNote}=require('../src/solio-cake-inquiry.cjs');
const {shopNote}=require('../src/solio-order-shop.cjs');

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
