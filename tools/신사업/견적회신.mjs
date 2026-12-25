// 견적 관련 회사 수신함만 제한 검색. 메일 변경, 본문 저장과 외부 모델 호출은 없다.
import {기본읽기계정, TOKEN_URL, 자동발신자인가, 회신제목인가, 제목정규화} from '../영업자동화/lib/지메일.mjs';
import {권리요청의심,수신중단식} from '../문의답장/핵심.mjs';
const box='hello@synk.im';
const api='https://gmail.googleapis.com/gmail/v1/users/me/messages';
const valid=/^[a-z0-9][a-z0-9._%+-]{0,63}@[a-z0-9.-]+\.[a-z]{2,32}$/i;
const edit=/수정|변경|바꿔|재견적|다시 견적|조정|고쳐|\b(?:chang(?:e|es|ing)|edit|adjust|update|revis(?:e|ed|ion)|correction|discount|modify|instead)\b|өөрчил|засвар|солих|измен|исправ|коррект/iu;
const stop=/unsubscribe|stop (?:contact|email)|cancel|withdraw|delete|취소|철회|수신\s*거부|연락.{0,6}(?:마(?:세|십|시|라(?!톤)|요)|말(?:아|라|기|자|\s*것))|삭제|거절|татгалз|цуцал|отпис|отмен|удал/iu;
function check(ok){if(!ok)throw Error('MAIL_INCOMPLETE')}
async function json(fetcher,url,opts={}){
  const res=await fetcher(url,{...opts,signal:AbortSignal.timeout(16000),redirect:'error'});
  check(res.ok);
  return res.json();
}
function envelope(message,order){
  const headers=message.payload?.headers;
  check(Array.isArray(headers)&&Number.isSafeInteger(Number(message.internalDate)));
  const get=k=>headers.filter(h=>h.name?.toLowerCase()===k).map(h=>String(h.value)).join(', ');
  const from=get('from').trim(),subject=get('subject'),mark=get('message-id').trim();
  const addr=from.match(/^(?:(?:"(?:[^"\\]|\\.)*"|[^<>,"]*)\s*<([^<>,]+)>|([^<>,\s]+))$/);
  if(Number(message.internalDate)<=order.since)return {state:'prior'};
  if(자동발신자인가(from,get('auto-submitted'))||/^(?:out of office|automatic reply|자동 응답|부재중)/i.test(subject))return {state:'hold',mark};
  if(!addr||(addr[1]||addr[2]).trim().toLowerCase()!==order.email.trim().toLowerCase())return {state:'hold',mark};
  return {subject,mark};
}
// 서명 이미지나 첨부를 포함한 회신의 본문도 찾되 전달된 메일 파일 안은 읽지 않는다.
const maxDepth=6;
function fieldsForPart(depth){
  return 'mimeType,filename,body(data,size,attachmentId)'+(depth?',parts('+fieldsForPart(depth-1)+')':'');
}
const messageFields='internalDate,payload(headers,'+fieldsForPart(maxDepth)+')';
function currentText(payload){
  // 첨부파일을 따로 가져오지 않는다. 해석할 수 없는 회신은 담당자가 확인한다.
  const pieces=[];
  function visit(part,depth){
    if(part.filename||part.body?.attachmentId)return;
    const type=String(part.mimeType).toLowerCase();
    if(type==='text/plain')pieces.push(part);
    else if(type.startsWith('multipart/')){
      check(depth>0&&Array.isArray(part.parts)&&part.parts.length>0);
      for(const p of part.parts)visit(p,depth-1);
    }
  }
  visit(payload,maxDepth);
  if(pieces.length!==1)return '';
  const b=pieces[0].body;
  if(!b?.data||b.data.length>90000)return '';
  const buf=Buffer.from(b.data,'base64url');
  if(buf.length!==b.size||buf.length>65536)return '';
  const text=new TextDecoder('utf8',{fatal:true}).decode(buf);
  const lines=[];
  for(const line of text.split(/\r?\n/)){
    if(/^\s*(?:On .+wrote:|[-_]{3,}\s*(?:Original Message|원본 메시지|Forwarded message)|From:\s|보낸 사람:\s|\d{4}년.+님이 작성:)/i.test(line))break;
    if(!/^\s*>/.test(line))lines.push(line);
  }
  return lines.join('\n').trim();
}
export function classify(message,order){
  const {subject,state}=envelope(message,order);
  if(state)return state;
  const body=currentText(message.payload);
  const text=(subject+'\n'+body).normalize('NFKC');
  if(stop.test(text)||수신중단식.test(text.replace(/\s+/gu,' ').replace(/[‘’ʼ]/gu,"'")))return 'stop';
  // 이름, 주소나 자료를 고치거나 보내 달라는 말이다. 개인정보 요청일 수 있어 사람이 읽기 전에는 다음 제안을 멈추되, 그만두겠다는 말과 섞지 않는다.
  if(권리요청의심(text))return 'rights';
  const nums=new Set(text.match(/SQ-[0-9A-F]{12}/g)||[]);
  const exact=nums.size===1&&nums.has(order.number);
  if((nums.size&&!exact)||!body||(!exact&&(!회신제목인가(subject)||!제목정규화(subject)||제목정규화(subject)!==제목정규화(order.subject))))return 'hold';
  return edit.test(text)?'change':'reply';
}
async function scan(account,order,fetcher){
  const response=await json(fetcher,TOKEN_URL,{method:'POST',body:new URLSearchParams({
    client_id:account.clientId,client_secret:account.clientSecret,refresh_token:account.refreshToken,grant_type:'refresh_token'})});
  check(typeof response.access_token==='string'&&response.access_token);
  const opts={method:'GET',headers:{Authorization:'Bearer '+response.access_token}};
  const search=async(q,maxResults='20')=>{
    const params=new URLSearchParams({q,maxResults,includeSpamTrash:'true',fields:'messages/id,nextPageToken,resultSizeEstimate'});
    const list=await json(fetcher,api+'?'+params,opts);
    check((Array.isArray(list.messages)&&(list.messages.length||list.resultSizeEstimate===0))||(!list.messages&&list.resultSizeEstimate===0));
    return list;
  };
  const route=account.email===box||(await search('to:'+box+' -in:sent -in:drafts newer_than:180d','1')).messages?.length>0;
  const cutoff='after:'+(Math.floor(order.since/1000)-1)+' -in:sent -in:drafts';
  const list=await search(cutoff+' {to:'+box+' deliveredto:'+box+'} {from:'+order.email+' "'+order.number+'"}');
  const bounced=await search(cutoff+' {from:mailer-daemon from:postmaster} "'+order.email+'"','1');
  // 편지마다의 판정과 표. 같은 편지는 어느 계정에서 읽어도 Message-ID가 같다.
  const mails=list.nextPageToken?[{signal:'hold',id:'more '+order.number}]:[];
  if(bounced.messages?.length)mails.push({signal:'bounce',id:'bounce '+order.number});
  for(const {id} of list.messages||[]){
    check(/^[a-zA-Z0-9_-]{1,80}$/.test(id));
    const message=fields=>json(fetcher,api+'/'+id+'?fields='+encodeURIComponent(fields),opts);
    const mail={signal:'hold',id};
    try{
      const {state,mark}=envelope(await message('internalDate,payload/headers'),order);
      if(state==='prior')continue;
      mail.id=mark||id;
      mail.signal=state||classify(await message(messageFields),order);
    }catch{/* 읽지 못한 편지는 사람이 확인한다 */}
    mails.push(mail);
  }
  return {route,mails};
}
// 계정을 여는 데 30초 넘게 걸려 한 번 도는 동안 한 번만 연다.
let opened;
// signal은 견적의 지금 상태, unread는 메일함을 다 읽지 못했다는 뜻, mails는 아침 점검이 새 편지를 알아보는 표다. 본문과 주소는 담지 않는다.
export async function replies(order,{accounts=(opened??=기본읽기계정()),fetcher=globalThis.fetch}={}){
  if(!valid.test(order.email)||!/^SQ-[A-F0-9]{12}$/.test(order.number)||!Number.isSafeInteger(order.since)||order.since<=0)return {signal:'hold',unread:false,mails:[]};
  const responses=await Promise.allSettled(accounts.filter(a=>a.email!=='founder@synk.im').map(a=>scan(a,order,fetcher)));
  const unread=responses.some(x=>x.status==='rejected')||responses.filter(x=>x.value?.route).length<2;
  const mails=responses.flatMap(x=>x.value?.mails||[]),has=s=>mails.some(m=>m.signal===s);
  // 미조회와 본문 해석 실패가 있으면 기존 회신으로 확정하지 않는다.
  const signal=['stop','rights'].find(has)||(unread||has('hold')?'hold':['change','reply'].find(has)||(has('bounce')?'hold':'none'));
  return {signal,unread,mails};
}
