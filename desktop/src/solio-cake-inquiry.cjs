'use strict';

// Local order notes only. Never use the customer's message to fill a price, availability or payment field.
const {shopNote,oddQuantity,menuHints}=require('./solio-order-shop.cjs');
const labels={date:'수령일',time:'픽업 시각',flavor:'케이크 종류',size:'크기',count:'수량',lettering:'레터링 문구'};
const cake=/케이크|케익|케잌|\bcakes?\b/i;
const stop=/취소|환불|변경|알레르|알러지|수신\s*거부|연락.{0,8}(?:마세|마요|말아|말라|않)|필요\s*없|아니라|말고|거절|철회|배송|배달|재주문|주문.{0,8}(?:않|안\s*할)|이미\s*(?:결제|주문)|입금했|클레임|컴플레인|파손|예약\s*확정|재예약|불만/;
const countWords={한:1,하나:1,두:2,둘:2,세:3,셋:3,네:4,넷:4,다섯:5};
function cakeShop(canon){
  return [canon?.industry,canon?.products,canon?.oneLiner].some(v=>typeof v==='string'&&cake.test(v));
}
function currentText(raw){
  return String(raw||'').normalize('NFKC').replace(/\r/g,'')
    .split(/^\s*(?:>|--\s*$|(?:On .+ wrote|From|보낸\s*사람|발신자)\s*:|[-_]{2,}\s*(?:Original Message|Forwarded message|원본 메시지)|.+님이 작성)/im)[0].trim();
}
function stripUnitQuestions(text,review=()=>{}){
  return text.replace(/(?<![\d가-힣])(?<!\d[.,])(?:한|1)[ \t]*(?:개|판)[ \t]*(?:에|당)[ \t]*(?=얼마|₩\s*\d|\d[\d,.]*[ \t]*(?:만|천|백|원|[~～-]\s*\d))/g,()=>{review();return ' ';});
}
function extract(raw,subject=''){
  let text=currentText(raw);
  if(!text||text.length>=16000)return null;
  const named=cake.test(text)||cake.test(subject);
  const fields={};
  let review=stop.test(text.replace(/(?:레터링|문구|글씨)(?:은|는|가|를)?\s*필요\s*없/g,''))||
    stop.test(subject)||/^(?:fw|fwd|전달)\s*:/i.test(subject);
  if(/(?:저녁|아침)\s*12(?:\s*시|:)/.test(text)||oddQuantity.test(text))review=true;
  const conflicts=new Set();
  const put=(field,value)=>{
    if(!value || fields[field] && fields[field]!==value){
      review=true;
      conflicts.add(field);
      delete fields[field];
    }else if(!conflicts.has(field))fields[field]=value;
  };
  // Count and date words inside lettering belong to the message on the cake.
  const letter=value=>{
    value=value.trim().replace(/[.!]?\s*(?:이라고|라고)?\s*(?:넣어|적어|써)\s*주(?:세요|시면.*)$/u,'').trim();
    if(!value||value.length>50||/[@<>]|https?:|(?:\d[ -]?){7}/i.test(value))review=true;
    else put('lettering',/^(?:없(?:이|음|어요)?|생략|안\s*함)$/.test(value)?'없음':value);
    return ' ';
  };
  text=text.replace(/["'“‘「]([^"'”’」\n]{1,100})["'”’」]/g,(all,v,at,str)=>{
    if(/(?:문구|레터링|글씨)[은는를\s:]*$/.test(str.slice(0,at))||
      /^\s*(?:이?라고|로\s*(?:써|적어)|문구|레터링|넣어|써|적어|부탁)/.test(str.slice(at+all.length)))return letter(v);
    review=true;return ' ';
  }).replace(/(?:레터링|문구|글씨)(?:은|는|가|를)?\s*(?:빼[ \t]*주세요(?=[ \t]*(?:[.!。]|[\n,]|$))|없이|없음|없어요|생략|안\s*(?:해|하|넣)|필요\s*없)/g,()=>letter('없음'))
    .replace(/(?:레터링(?:\s*문구)?|문구|글씨)\s*:\s*([^\n,]{1,100})/g,(_,v)=>{
      if(/\d\s*(?:[월일시호개]|[:./-]\d)|픽업|수령|오전|오후/.test(v)){review=true;return ' ';}
      return letter(v);
    });
  if(!fields.lettering&&/(?:문구|글씨|레터링)(?:은|는|가|를)|(?:써|적어)\s*주/.test(text))review=true;
  if(/내일|모레|오늘|이번\s*주|다음\s*주|주말|또는|아니면|(?:\d|시|호|개|일)\s*[~～]|시\s*간\s*정도|[월화수목금토일]요일|바꿔|바꾸|바뀌/.test(text))review=true;
  const hints=menuHints(text);
  const reply=text.trim().replace(/^(?:네|넵|안녕하세요)[,!.~\s]+/,'').replace(/[.!~\s]+$/,'')
    .replace(/^(?:케이크\s*)?종류\s*:\s*/,'');
  const name=/^([가-힣A-Za-z ]{1,36}?)(?:\s*케이크(?:요|로요|로|예요|이에요|입니다|로\s*(?:할게요|부탁드려요|부탁드립니다|해주세요))?|요|예요|이에요|입니다)$/.exec(reply);
  if(name){
    hints.menuOnly=true;
    hints.replyKeys=menuHints(name[1]+' 케이크').keys;
  }
  const hours=['','한','두','세','네','다섯','여섯','일곱','여덟','아홉','열','열한','열두'];
  text=text.replace(/(오전|오후|저녁|아침|낮)\s*(열한|열두|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*시(?!간)/g,
    (_,period,n)=>period+' '+hours.indexOf(n)+'시');
  // Exclude ancillary items, prices and measures ("1.5L" is not January 5) before matching numeric dates and quantities.
  // "2개, 한 개에 42,000원 맞죠?" has one ordered quantity. Keep
  // the price question for owner review even when the menu is unambiguous.
  text=stripUnitQuestions(text,()=>{review=true;});
  text=text.replace(/(?:초|토퍼|봉투|포크|포장지|상자|박스)(?:도|는|를)?\s*(?:\d+|한|두|세|네|다섯)\s*개/g,' ')
    .replace(/(?:예산|가격|금액|비용|단가)\s*[:은는]?\s*\d+(?:[.,]\d+)*|\d+(?:[.,]\d+)*\s*(?:만\s*원?|천\s*원|원|%|kg|cm|(?:mg|km|mm|ml|cc|oz|inch|[gml](?!\s*(?:사이즈|크기)))(?![a-z])|그[램람]|[키킬]로|리터|미터|센[치티]|인치)/gi,' ')
    .replace(/\d+\.\d+(?:배(?![송달부치])|병(?![원문])|팩|판(?!매)|잔(?![금치액])|점(?!심)|박스|상자|세트|인분|봉지?|조각)/g,' ')
    .replace(/(?<![\d-])\d{1,2}\s*[-~～/]\s*\d{1,2}\s*(?:사이즈|크기|호|개|판|시|인분|kg)/gi,()=>{review=true;return ' ';});
  text=text.replace(/(?<!\d)(?:(\d{4})\s*(?:년|[-./])\s*)?(\d{1,2})\s*(?:월\s*(?=\d{1,2}\s*일)|[-./])\s*(\d{1,2})(?!\d)\s*일?/g,
    (_,y,m,d)=>{
      const date=new Date(Date.UTC(Number(y||2000),+m-1,+d));
      if(date.getUTCMonth()+1!==+m||date.getUTCDate()!==+d||y&&Number(y)<2000)review=true;
      else put('date',(y?y+'년 ':'')+(+m)+'월 '+(+d)+'일');
      return ' ';
    });
  text=text.replace(/(?<!\d)(오전|오후|저녁|낮|아침)?\s*(\d{1,2})(?:\s*시(?!간)(?:\s*(?:(\d{1,2})\s*분|(반)))?|:(\d\d)(?!\d))/g,
    (_,period,h,m,half,clock)=>{
      const min=half?30:Number(m||clock||0);
      if(min>=60||+h>=24||period&&(+h<1||+h>12)||!period&&+h>=1&&+h<=12)review=true;
      else put('time',(period?period+' ':'')+(+h)+'시'+(min?' '+min+'분':''));
      return ' ';
    });
  if(/\d\s*일(?!정)|\d\s*월/.test(text))put('date',null);
  if(/오전|오후|낮\s|저녁|아침|[한두세네다섯여섯일곱여덟아홉열]\s*시|정오|\d\s*분/.test(text))put('time',null);
  // A bare "하나" can be an accessory. Only accept the explicit size and
  // standalone polite quantity at the end of a clause, never quoted lettering.
  text=text.replace(/(?<![\d.])([1-6][ \t]*호)[ \t]+(하나|둘|셋|넷)요(?=[ \t]*(?:[.!。]|[\n,]|$))/g,(_,size,word)=>{
    put('count',countWords[word]+'개');
    return size;
  });
  text=text.replace(/(?<![\d.])(\d{1,2})\s*호(?!선|실|점)|미니(?:\s*사이즈)?|도시락/g,(v,n)=>{
    if(n&&+n>6)review=true;
    else put('size',n?(+n)+'호':v.startsWith('미니')?'미니':'도시락');
    return ' ';
  });
  text=text.replace(/(?<![\d.])(\d{1,3}|(?<![가-힣])(?:한|두|세|네|다섯))\s*(?:개(?!월|수)|판)(?!인)|(?:수량\s*:\s*)(\d{1,3}|하나|둘|셋|넷)(?!\d)|(?:케이크|케익|케잌)\s*(하나|둘|셋|넷)(?=\s|[만로요씩,.?]|$)/g,(_,a,b,c)=>{
    b=b||c;
    const n=countWords[a||b]||Number(a||b);
    if(!n)review=true;
    else put('count',n+'개');
    return ' ';
  });
  for(const [value] of text.matchAll(/딸기\s*(?:생크림|초코)?|초코(?:릿|생크림)?|생크림|바닐라|블루베리|당근|레드벨벳|녹차|말차|치즈|고구마|망고|오레오|티라미수|우유크림|얼그레이/g)){
    put('flavor',value.replace(/\s/g,'')+' 케이크');
  }
  if(/보관|유통기한|영업시간|운영시간|오시는\s*길|위치|주차|매장\s*주소|어디|채용|레시피|클래스|수업|주문\s*방법|몇\s*시까지|배송비/.test(text))return null;
  const order=/주문|예약|픽업|수령|제작/.test(text+' '+subject);
  if(/어떻게|얼마|가격|비용|단가|가능한\s*개수/.test(text)&&!Object.keys(fields).length)return null;
  return {fields,review,named,order,hints};
}
function cakeNote(raw,subject=''){
  const note=extract(raw,subject);
  if(!note?.named || !note.order && !Object.keys(note.fields).length)return null;
  return {fields:note.fields,review:note.review,hints:note.hints};
}
function eligible(message){
  return message&&!['outgoing','draft','uncertain','copied','automatic','generated','bulk','excluded','directionUncertain',
    'possibleSelf','hasAttachments','unreadable','partialBody'].some(key=>message[key]);
}
function fromMessage(message,conversation){
  if(!eligible(message))return null;
  const single=cakeNote(message.text,message.subject);
  // Only Gmail supplies the full conversation and normalized addresses. Do not infer identity from a display name.
  if(conversation){
    const inbound=conversation.filter(m=>!m.outgoing&&!m.draft&&m.at<=message.at).sort((a,b)=>a.at-b.at);
    if(inbound.length>1&&inbound.length<=10&&inbound.at(-1)===message){
      const addresses=new Set(inbound.flatMap(m=>m.customerAddresses));
      if(addresses.size===1&&inbound.every((m,i)=>eligible(m)&&m.customerAddresses?.length&&
        (!i||m.at>inbound[i-1].at))&&message.at-inbound[0].at<=7*86400000){
        const combined=caseNote(inbound.map(m=>m.text));
        if(combined)return {...combined,review:combined.review||!!single?.review||stop.test(message.subject)};
      }
      if(single)return {...single,review:true};
    }
  }
  if(single&&/^(?:re|회신|답장)\s*:/i.test(message.subject))
    return {...single,review:true};
  return single;
}
function joinKorean(names){
  if(names.length<2)return names[0];
  const last=names.at(-2);
  return names.slice(0,-1).join(', ')+((last.charCodeAt(last.length-1)-44032)%28?'과 ':'와 ')+names.at(-1);
}
function describe(note){
  const found=[],missing=[];
  for(const [key,label] of Object.entries(labels)){
    if(note.fields[key])found.push(label+' '+note.fields[key]);
    else missing.push(label);
  }
  const check=note.review?'조건을 원문에서 먼저 확인해 주세요.':
    missing.length?'확인할 항목은 '+joinKorean(missing)+'입니다.':'여섯 항목이 모두 있습니다. 제작 가능 여부와 금액을 확인해 주세요.';
  const summary=[...(note.warnings||[]),check,found.join(' / '),...(note.applied||[])].filter(Boolean).join('  ');
  const draft=note.review?'':'안녕하세요. 케이크 문의 감사합니다. '+(missing.length?
    '희망하시는 '+joinKorean(missing)+'만 알려 주실 수 있을까요?'+(missing.includes(labels.lettering)?' 레터링이 필요 없으시면 없다고 적어 주세요.':''):
    '보내 주신 주문 내용을 확인했습니다. 제작 가능 여부와 금액을 확인한 뒤 안내드리겠습니다.');
  return {summary,missing,draft};
}
// A follow-up may fill empty slots in one sender-verified case, never replace a previous condition.
function caseNote(bodies){
  const latest=extract(bodies.at(-1));
  if(!latest)return null;
  if(bodies.length===1)return cakeNote(bodies[0]);
  const opening=cakeNote(bodies[0]);
  if(!opening)return cakeNote(bodies.at(-1));
  if(bodies.length>10 || !Object.keys(latest.fields).length&&!latest.hints.menuOnly || /새로|추가|다른|다시|재주문/.test(bodies.at(-1)))
    return {fields:latest.fields,review:true};
  for(const body of bodies.slice(1)){
    const next=extract(body);
    if(!next||next.review||!Object.keys(next.fields).length&&!next.hints.menuOnly||/새로|추가|다른|다시|재주문/.test(currentText(body)))return {fields:latest.fields,review:true};
    if(next.hints.menuOnly&&!Object.keys(next.fields).length){
      if(opening.hints.flavorReply||opening.fields.flavor)return {fields:{},review:true};
      opening.hints.flavorReply=next.hints.replyKeys;
      opening.hints.keys.push(...next.hints.replyKeys);
    }
    opening.hints.keys.push(...next.hints.keys);
    opening.hints.extra ||= next.hints.extra;
    opening.hints.overflow ||= next.hints.overflow||opening.hints.keys.length>256;
    for(const [key,value] of Object.entries(next.fields)){
      if(opening.fields[key]&&opening.fields[key]!==value)return {fields:{},review:true};
      opening.fields[key]=value;
    }
  }
  return opening;
}
function projectOrder(thread,enabled,canon){
  if(!thread.cakeOrder)return thread;
  const {cakeOrder,...plain}=thread;
  if(!enabled || thread.awaitingEvidence || thread.orderUncertain || thread.needsReceiptReview ||
     thread.sentQuoteReply || thread.activityId || !thread.reading?.complete ||
     !(thread.status==='reply'||thread.status==='review'&&thread.reason==='직접 답할 내용인지 확인해 주세요.'))return plain;
  const info=canon?shopNote(cakeOrder,thread.evidence||thread.request,{canon}):cakeOrder;
  const {summary,draft}=describe(info);
  return {...plain,reason:summary,replyDraft:draft,status:draft?'reply':'review'};
}
module.exports={cakeShop,cakeNote,fromMessage,caseNote,describe,projectOrder,stripUnitQuestions};
