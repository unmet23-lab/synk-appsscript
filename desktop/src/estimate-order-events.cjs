'use strict';
const {createHash}=require('node:crypto');
const copy=require('./estimate-order-copy.json');
const format=(name,vars={})=>copy[name].replace(/\{(\w+)\}/g,(_,k)=>String(vars[k]??''));
const hash=(...values)=>createHash('sha256').update(JSON.stringify(values)).digest('hex');
const positive=(t)=>['review','reply','draft','promise'].includes(t.status)&&!t.awaitingEvidence&&!t.orderUncertain;
const current=(v)=>String(v||'').normalize('NFC').split(/(?:^|\n)\s*(?:>|(?:On\s+.{1,220}wrote:)|-{2,}\s*(?:Original Message|Forwarded message|원본 메시지)|보낸\s*사람\s*:|From\s*:|.{1,120}님이 작성:)/i,1)[0].trim().slice(0,16000);
const fields=['date','time','size','flavor','count','lettering'];
const incoming=m=>m&&!['outgoing','draft','excluded','automatic','bulk','generated','copied','uncertain','unreadable','partialBody','directionUncertain','possibleSelf','hasAttachments'].some(k=>m[k]);
function historyAlert(messages,evidence){
  if(!evidence||evidence.outgoing||evidence.excluded||evidence.draft)return;
  const timeline=messages.filter(m=>!m.excluded&&!m.draft).sort((a,b)=>a.at-b.at);
  const incomingRows=timeline.filter(m=>!m.outgoing);
  const requestText=m=>current(m.text).replace(/(?:^|[.!?\n])\s*(?:추가\s*)?(?:변경|수정)\s*(?:사항|할\s*부분)?\s*(?:은|이)?\s*(?:없습니다|없어요|없음)(?=[.!?\n]|$)/g,' ');
  const classify=v=>/환불|결제\s*취소/.test(v)?'refund':/취소|주문.{0,6}철회/.test(v)?'cancel':
    /변경|수정|바꿔|바꾸|바꿀|바꿨|바꾼|바꾸고|바뀌|바뀐|대신|미루|미룰|미뤄|미뤘|옮기|옮겨|옮길|옮겼|옮긴|늦추|늦춰|늦출|연기|앞당|당겨|당길|정정|말고/.test(v)?'change':'';
  const pending=timeline.slice(timeline.findLastIndex(m=>m.outgoing)+1).filter(m=>classify(requestText(m)));
  if(!pending.length)return;
  const target=pending.at(-1);
  const text=requestText(target),kind=classify(text);
  const before=incomingRows.slice(0,incomingRows.indexOf(target));
  if(!before.length&&kind==='change'&&!/변경|수정|정정|바꿔|바꾸|바꿀|미뤄|미룰|앞당/.test(text))return;
  if(!/케이크|케익|케잌|cake/i.test([evidence.subject,text,...before.map(m=>current(m.text))].join(' ')))return;
  if(!before.length&&!/예약|주문|픽업/.test(text))return;
  const conflict=pending.length>1&&!(kind==='cancel'&&pending.slice(0,-1).every(m=>classify(requestText(m))==='change'));
  const uncertain=!before.length||conflict||incomingRows.length>10||incomingRows.some((m,i)=>!incoming(m)||m.customerAddresses?.length!==1||
    m.customerAddresses[0]!==evidence.customerAddresses?.[0]||i&&m.at<=incomingRows[i-1].at);
  if(uncertain||/(?:취소|변경|환불|수정).{0,12}(?:않|아니|없|말아|마세|말고|안\s*해|불필요)/.test(text))return {kind:'ambiguous',keys:[],stamp:hash(target.id,target.at)};
  const tests={date:/날짜|일자|[0-9]일|[월화수목금토일]요일|내일|모레/,time:/시각|시간|오전|오후|\d{1,2}:\d{2}|\d시/,size:/크기|사이즈|\d\s*호/,count:/수량|[한두세네\d]\s*개/,flavor:/종류|맛|딸기|초코|피스타치오/,lettering:/문구|레터링/};
  return {kind,keys:fields.filter(k=>tests[k].test(text)),stamp:hash(target.id,target.at)};
}
function describeAlert(alert){
  const names=[copy[alert.kind]||copy.ambiguous,...alert.keys.map(k=>copy[k==='date'?'day':k]).filter(Boolean)];
  return format('attentionDetail',{changes:names.join(', ')});
}
function receipts(text){
  return [...current(text).matchAll(/(?<![A-Za-z0-9_-])([A-Fa-f0-9]{16})(?![A-Za-z0-9_-])/gu)].map(m=>m[1].toUpperCase());
}
// Store only receipt fingerprints inside the existing, encrypted message proof.
function receiptProof(messages,evidence){
  const keys=new Set();let ambiguous=false;
  for(const m of messages){
    if(m.outgoing||m.excluded||m.draft)continue;
    if(!incoming(m)||m.customerAddresses?.length!==1||m.customerAddresses[0]!==evidence.customerAddresses?.[0])ambiguous=true;
    for(const id of receipts(m.text)){
      keys.add(hash('receipt',id));if(keys.size>100)return {receiptKeys:[],receiptAmbiguous:true};
    }
  }
  return {receiptKeys:[...keys],receiptAmbiguous:ambiguous||keys.size>1};
}
function linkReceipts(app,web,cards){
  const byId=new Map(web.filter(c=>c.id.startsWith('web-order-')).map(c=>[c.id.slice(10),c]));
  if(!byId.size)return;
  const groups=new Map();
  for(const item of app.inbox||[]){
    const {t}=item;
    const held=!positive(t)||item.closed||item.paused||!t.reading?.complete||!t.orderMail?.identity||
       t.sentQuoteReply||t.repliedSinceRequest||t.needsReceiptReview||t.orderMail.blocked;
    const proof=t.orderMail?.receiptKeys;
    const ids=Array.isArray(proof)?[...byId.keys()].filter(id=>proof.includes(hash('receipt',id))):receipts(t.evidence||t.request);
    for(const id of new Set(ids)){
      if(!byId.has(id))continue;
      const rows=groups.get(id)||[];
      rows.push({item,ambiguous:held||t.orderMail?.receiptAmbiguous||ids.length!==1||item.conflict||!!t.orderAlert});
      groups.set(id,rows);
    }
  }
  for(const [receipt,rows] of groups){
    const webCard=byId.get(receipt),only=rows.length===1&&!rows[0].ambiguous;
    const match=only?cards.find(c=>c.id===rows[0].item.cardId):null;
    webCard.detail+='\n'+(match?copy.webOwner+' '+rows[0].item.ref:copy.webCheck);
    if(match)match.detail+='\n'+format('webMatched',{receipt});
    if(!match||match.blocked){webCard.draft=undefined;}
  }
}
function stats(app){
  const rows=app.inbox.filter(i=>!i.closed&&!i.paused&&positive(i.t)&&(i.t.orderFields||i.t.orderAlert));
  if(!rows.length)return null;
  let drafts=0,review=0,filled=0;
  for(const {t,allowed,conflict} of rows){
    if(allowed&&!conflict&&!t.orderAlert&&t.replyDraft)drafts++;
    else review++;
    if(!t.orderAlert)filled+=fields.filter(k=>t.orderFields?.[k]).length;
  }
  return {id:'order-counts',kind:'work',title:copy.statsTitle,detail:format('statsInfo',{n:rows.length,drafts,review,fields:filled})};
}
function tally(data,prior,now,baseline=false){
  const seen=new Set(prior.seen);
  const event={n:0,review:0,missing:0};
  for(const t of (data.threads||[]).slice(0,200)){
    const thread=hash('thread',t.boxId,t.id);
    if(baseline&&t.evidenceId)seen.add(hash(t.boxId,t.id,t.evidenceId));
    // 답할 문의인지 아직 모르는 글(review)은 주문으로 읽힌 것만 센다
    if(!positive(t)||!t.evidenceId||!(t.status!=='review'||t.cakeOrder||t.orderAlert||t.orderFields))continue;
    const id=hash(t.boxId,t.id,t.orderAlert?.stamp||t.evidenceId);
    let told=false;
    if(!baseline&&!seen.has(id)&&Number.isFinite(t.lastAt)&&t.lastAt>=prior.since){
      if(t.orderAlert){event.review++;told=true;}
      else if(!t.cakeOrder?.fillOnly||!seen.has(thread)){
        event.n++;told=true;
        seen.add(thread);
      }
    }
    // Only a post-consent arrival alert covers a subsequent fill-in.
    if(seen.delete(thread))seen.add(thread);
    seen.delete(id);seen.add(id);
    const delayed=hash('late',id,t.evidenceId);
    if(seen.delete(delayed))seen.add(delayed);
    if(!baseline&&!seen.has(delayed)&&Number.isFinite(t.lastAt)&&t.lastAt>=prior.since&&now-t.lastAt>=3600000){
      // 밤새 온 문의처럼 처음 알리는 것이 이미 한 시간을 넘겼으면 같은 문의를 두 번 말하지 않는다
      if(!told)event.missing++;
      seen.add(delayed);
    }
  }
  return {event,next:{...prior,seen:[...seen].slice(-800)}};
}
const news=e=>[e.n?format('newMail',{n:e.n}):'',e.review?format('newChange',{n:e.review}):'',e.missing?format('late',{n:e.missing}):''].filter(Boolean).join(' ');
module.exports={receiptProof,describeAlert,historyAlert,linkReceipts,stats,tally,news,format,copy};
