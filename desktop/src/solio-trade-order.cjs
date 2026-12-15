'use strict';
const {cakeShop}=require('./solio-cake-inquiry.cjs');
const ui=require('./solio-customer-copy.json');
const kinds={
  flower:{shop:/꽃집|플라워\s*숍|플라워\s*샵|꽃가게|플로리스트/,item:/꽃다발|꽃바구니|화환|꽃상자/,required:['product','qty','budget','method','day','time']},
  studio:{shop:/사진관|사진\s*스튜디오|사진\s*촬영/,item:/가족\s*사진|증명\s*사진|프로필\s*사진|커플\s*사진|우정\s*사진|돌\s*사진/,required:['purpose','people','day','time']},
  custom:{shop:/주문\s*제작|맞춤\s*제작|굿즈\s*제작/,item:/머그컵|텀블러|아크릴\s*키링|키링|에코백|스티커|명함|티셔츠/,required:['product','qty','method','day','time']}
};
function tradeShop(canon){
  if(cakeShop(canon)||typeof canon?.industry!=='string')return '';
  const matches=Object.keys(kinds).filter(k=>kinds[k].shop.test(canon.industry));
  return matches.length===1?matches[0]:'';
}
const autoShop=canon=>cakeShop(canon)||!!tradeShop(canon);
const dates=/(?:20\d\d년\s*)?(?:1[0-2]|0?[1-9])월\s*(?:[12]\d|3[01]|0?[1-9])일/g;
const hours=/(?:오전|오후)\s*(?:1[0-2]|0?[1-9])시(?:\s*(?:[0-5]?\d분|반))?/g;
const patterns={day:dates,time:hours,method:/매장\s*수령|방문\s*수령|직접\s*수령|픽업|택배|배달|배송/g,
  people:/[1-9]\d?\s*(?:명|인)/g,qty:/[1-9]\d{0,3}\s*(?:개|다발|세트|장|매)/g,
  budget:/[1-9]\d{0,2}(?:,\d{3}){1,2}\s*원|[1-9]\d{0,6}\s*(?:만\s*)?원/g};
const clean=s=>String(s||'').normalize('NFKC').replace(/\s+/g,' ').trim();
const intent=/문의|예약|견적|주문|가능/;
const unsafe=/취소|환불|확정|변경|수정|연기|말고|대신|다시|재주문|입금|완료|결제|취소|거부|철회|거절|보류|[가-힣]지\s*(?:않|마)|불가|안\s*(?:할|해|되)|아니|첨부|이전|[Ff][Ww]:|전달|알레르|또는|아니면|혹은|미정|중에서|~|[<>]|부터|까지|이후|이전|다음|이번|내일|오늘|모레|월요일|화요일|수요일|목요일|금요일|토요일|일요일/;
const other=s=>s.replace(/안녕하세요|감사합니다|고맙습니다|안녕하십니까|부탁드려요|부탁드립니다|문의드려요|드립니다|하고\s*싶(?:어요|습니다)|하고|가능할까요|가능한가요|가능한지|가능할지|가능여부|해주세요|해 주세요|원합니다|희망합니다|하려고\s*합니다|입니다|예요|이에요|하려고요|희망|예산|수량|인원|금액|총|주문\s*제작|제작|맞춤|촬영|주문|상담|예약|견적|요청|문의|가능|부탁|드려요|합니다|해요|하려고|하고|하고자|하나요|인쇄|원해요|날짜|시각|시간|방식|수령|상품|명칭|품목|이요|요|으로|로|에|서|을|를|은|는|이|가|의|와|과|도|[.,!? \n:()\[\]]/g,'');
function extract(kind,raw,heading=''){
  const spec=kinds[kind];
  const text=clean(raw),subject=clean(heading);
  if(!spec||!spec.item.test(text+' '+subject))return null;
  const held={kind,review:true};
  if(!text||text.length>350||subject.length>90||unsafe.test(text+' '+subject)||!intent.test(text+' '+subject))return held;
  const fields={};
  let leftover=text,header=subject;
  for(const name of spec.required){
    const re=patterns[name]||new RegExp(spec.item.source,'g');
    const body=leftover.match(re)||[],head=header.match(re)||[];
    if(body.length>1||head.length>1||head.length&&body.length&&head[0]!==body[0])return held;
    if(head.length||body.length)fields[name]=body[0]||head[0];
    leftover=leftover.replace(re,' ');header=header.replace(re,' ');
  }
  if(other(leftover)||other(header))return held;
  if(fields.day){
    const numbers=fields.day.match(/\d+/g).map(Number),[y,m,d]=numbers.length===3?numbers:[2000,...numbers];
    if(new Date(Date.UTC(y,m-1,d)).getUTCMonth()!==m-1)return held;
  }
  return {kind,fields};
}
function qualify(message,chain,proof){
  if(!message)return;
  const all=chain.map(m=>clean(m.subject)+' '+clean(m.text)).join(' ');
  const matches=Object.keys(kinds).filter(k=>kinds[k].item.test(all));
  if(!matches.length||!intent.test(all))return;
  if(matches.length!==1||chain.length!==1||!proof||proof.blocked||!proof.exact||message.cc||message.hasAttachments||
      message.customerAddresses?.length!==1)return {review:true,kind:matches.length===1?matches[0]:'mixed'};
  return extract(matches[0],message.text,message.subject);
}
function describe(kind,fields){
  const list=kinds[kind].required,missing=list.filter(k=>!fields[k]);
  const summary=[ui.received,...list.filter(k=>fields[k]).map(k=>ui[k]+' '+fields[k]),
    ...(missing.length?[ui.missing+' '+missing.map(k=>ui[k]).join(', ')]:[]),ui.review].join('\n');
  const draft=ui.greeting+' '+(missing.length?ui.ask.replace('{fields}',missing.map(k=>ui[k]).join(', ')):ui.complete);
  return {summary,draft,missing};
}
function projectTrade(t,proof,shop){
  const kind=tradeShop(shop),note=proof?.trade;
  if(!kind||!note||note.kind!==kind&&note.kind!=='mixed'||!['review','reply'].includes(t.status))return null;
  if(t.awaitingEvidence||t.sentQuoteReply||t.activityId||t.repliedSinceRequest||
      t.status==='review'&&t.reason!=='직접 답할 내용인지 확인해 주세요.')return null;
  const protectedState=t.needsReceiptReview||t.orderUncertain||!t.reading?.complete;
  if(protectedState||!proof.exact||proof.blocked||note.review||!note.fields)
    return {...t,status:'review',tradeHeld:true,reason:protectedState?t.reason:ui.inspect,replyDraft:'',quoteRequest:null,canRepeatSameThread:false};
  const {summary,draft,missing}=describe(kind,note.fields);
  return {...t,reason:summary,status:'reply',replyDraft:draft,tradeMissing:missing.length,orderFields:note.fields,quoteRequest:null,canRepeatSameThread:false};
}
module.exports={tradeShop,autoShop,extract,qualify,describe,projectTrade};
