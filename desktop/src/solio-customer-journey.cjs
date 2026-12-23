'use strict';
// 메일로 온 주문 문의 가운데 업종별로 정리된 것에 저장할 파일 둘(주문 정리, 연락문)을 붙인다.
// 무엇을 먼저 할지는 가게 업무의 주문 목록이, 답장 말투는 견적 비서의 「답장 말투 고르기」가 맡는다.
const ui=require('./solio-customer-copy.json');
const format=(k,args)=>ui[k].replace(/\{(\w+)\}/g,(_,key)=>String(args[key]));
function prepare(ctx,cards){
  for(const {card,t,allowed,conflict,closed,paused} of ctx.liveOrders||[]){
    if(!allowed||conflict||closed||paused||card.blocked||card.urgent||card.stage||!card.draft||!cards.includes(card))continue;
    if(!Number.isSafeInteger(t.tradeMissing))continue;
    card.label=ui.store;
    card.outputs=[{name:'주문 정리.txt',bytes:card.detail},{name:'연락문.txt',bytes:card.draft}];
  }
}
module.exports={ui,format,prepare};
