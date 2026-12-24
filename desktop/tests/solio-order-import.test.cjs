'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {imports}=require('../src/solio-order-import.cjs');

const canon={industry:'주문 제작 케이크 공방',products:'레터링 케이크',oneLiner:'주문 케이크',
  pricing:[{item:'딸기 케이크 1호',price:'42,000원'}],orderRules:{leadHours:48}};
// 손님과 가게 이름, 말은 모두 지어낸 것이다. 줄 꼴만 실제로 내보낸 파일과 같다
const ASK='안녕하세요 28일 오후 3시에 딸기 케이크 1호 하나 가능할까요?';
const FILES={
  PC:['김지우 님과 카카오톡 대화','저장한 날짜 : 2026-12-25 03:20:11','',
    '--------------- 2026년 12월 24일 목요일 ---------------','[달콤상점] [오후 1:00] 안녕하세요, 달콤상점입니다.','[김지우] [오후 2:11] '+ASK],
  안드로이드:['김지우 님과 카카오톡 대화','저장한 날짜 : 2026년 12월 25일 오전 3:20','','2026년 12월 24일 오후 1:00',
    '2026년 12월 24일 오후 1:00, 달콤상점 : 안녕하세요, 달콤상점입니다.','2026년 12월 24일 오후 2:11, 김지우 : '+ASK],
  아이폰:['김지우 님과 카카오톡 대화','저장한 날짜 : 2026. 12. 25. 오전 3:20','','2026년 12월 24일 목요일',
    '2026. 12. 24. 오후 1:00, 달콤상점 : 안녕하세요, 달콤상점입니다.','2026. 12. 24. 오후 2:11, 김지우 : '+ASK]
};
function read(lines){
  const ctx={canon,today:'2026-12-25',files:[{name:'솔리오주문/카카오톡/달콤상점/대화.txt',bytes:Buffer.from(lines.join('\n'))}],
    chatErrors:[],tables:{},state:{},events:[],calendar:[]},cards=[],notices=[];
  imports(ctx,cards,notices);
  return {cards,notices};
}
test('PC와 안드로이드와 아이폰에서 내보낸 대화를 똑같이 읽는다',()=>{
  const got=Object.entries(FILES).map(([from,lines])=>[from,read(lines)]);
  for(const [from,{cards,notices}] of got){
    assert.deepEqual(notices,[],from);
    assert.equal(cards.length,1,from);
    assert.deepEqual(cards[0],got[0][1].cards[0],from);
  }
});
test('이어 적은 줄은 앞말에 붙이고, 시각만 있고 말이 아닌 줄이 섞이면 그 대화를 보류한다',()=>{
  for(const [from,mark] of [['안드로이드','2026년 12월 24일'],['아이폰','2026. 12. 24.']]){
    const more=read([...FILES[from],'문구는 생일 축하해요로 부탁드려요']);
    assert.deepEqual(more.notices,[],from);
    assert.equal(more.cards.length,1,from);
    const odd=read([...FILES[from],mark+' 오후 2:12, 읽을 수 없는 줄']);
    assert.equal(odd.cards.length,0,from);
    assert.match(odd.notices[0],/카카오톡 대화 파일/,from);
  }
});
