// 견적 수락은 송금이나 주문이 아니다. 발송한 메일 한 통에 대해 최초 수락 시각만 남긴다.
import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {isWorkspaceOwner,workspaceOwner} from './workspace-owner.mjs';
import {quoteClaims,quoteGrants,quoteHash} from './inquiry-quote.mjs';
import {customerQuote,withQuoteLink} from './inquiry-quote-pdf.mjs';
import {customerCopy} from './inquiry-acceptance-copy.mjs';

const links='inquiryQuoteLinks',linkDuration=30*86400000,proofDuration=15*60000;
const digest=token=>createHash('sha256').update(token).digest('hex');
const sign=(store,purpose,value)=>createHmac('sha256',store.key)
  .update('synk/quote-acceptance/v1/'+purpose+'\0').update(JSON.stringify(value)).digest('hex');
const matches=(a,b)=>typeof a==='string'&&/^[a-f0-9]{64}$/.test(a)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const address=r=>String(r.email||'').trim().toLowerCase();
const blocked=r=>r.classification?.category==='privacy'||r.classification?.reviewNeeded||
  r.salesPurpose?.decision==='privacy'||r.salesPurpose?.suspected;
const allowed=r=>!blocked(r)&&!r.classification?.isTest&&r.classification?.category!=='test'&&
  r.salesPurpose?.decision!=='other'&&r.source!=='solio-app'&&['replied','reviewing','new'].includes(r.status)&&
  [true,'위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.'].includes(r.consent);
const eligible=(store,r)=>r&&allowed(r)&&!store.get('websiteInquiryErasures',r.id)&&
  !store.get('websiteInquiries',r.id)?.salesFinalized;
function clockMs(clock=Date.now){
  const value=clock(),ms=typeof value==='number'?value:Date.parse(value);
  if(!Number.isSafeInteger(ms))throw new Error('Invalid quote clock');
  return ms;
}
const validTime=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;

function provenance(store,grant,rows){
  // 발송 직후 상태/초안과 revision은 바뀐다. 고객의 원문과 승인된 표시 내용만 고정한다.
  return sign(store,'source',[grant.decisionId,grant.decidedBy,grant.dispatchedAt,grant.startedAt,
    grant.fingerprint,grant.mailHash,grant.proof,grant.amounts,customerQuote(grant),
    rows.map(r=>[r.id,address(r),r.message,r.type,r.source,r.consent,r.name,r.importedAt])]);
}

import {replyProblem} from './inquiry-routing.mjs';

export function openInvitation(store,grant,rows,body){
  if(!rows.every(r=>eligible(store,r)))return null;
  // 견적 명세와 승인된 본문의 언어도 담당자가 검토한 언어와 같아야 한다.
  if(rows.some(r=>r.responseId&&replyProblem(r,body,grant.quote.lang)))return null;
  const token=randomBytes(32).toString('hex'),id=digest(token);
  const link={id,decisionId:grant.decisionId,rowIds:rows.map(r=>r.id),source:provenance(store,grant,rows)};
  return {wire:withQuoteLink(body,token),link};
}

function persist(store,link){
  store.put(links,link.id,{...link,seal:sign(store,'receipt',link)});
}

// CRM 발송 증거와 같은 트랜잭션이다. 전송 결과가 불명확하면 이 함수를 부르지 않는다.
export function confirmInvitation(store,link,sentAt){
  const grant=store.get(quoteGrants,link.decisionId);
  if(!grant?.startedAt||grant.sentAt||grant.linkId||store.get(links,link.id))throw new Error('Duplicate quote receipt');
  // 고친 답장 글은 다 썼다. 나간 글은 문의의 답변 칸에 있고 문의를 지우면 함께 지워진다. 승인 기록에 남기면 지운 뒤에도 손님 글이 남는다
  const {reply,...kept}=grant;
  store.put(quoteGrants,link.decisionId,{...kept,sentAt,linkId:link.id});
  persist(store,{...link,sentAt,acceptedAt:null});
}

function resolve(store,record,owner,readRows,now,internal){
  const {seal,...link}=record;
  if(!matches(seal,sign(store,'receipt',link)))return null;
  const {id,decisionId,rowIds,source,sentAt,acceptedAt}=link;
  const age=now-Date.parse(sentAt);
  if(!Number.isFinite(age)||age<0||(!internal&&age>=linkDuration)||!validTime(sentAt)||
    (acceptedAt!==null&&(!validTime(acceptedAt)||acceptedAt<sentAt||Date.parse(acceptedAt)>now)))return null;
  const grant=store.get(quoteGrants,decisionId);
  if(!owner||grant?.decidedBy!==owner.id||grant.decisionId!==decisionId||grant.sentAt!==sentAt||
    grant.linkId!==id||!grant.dispatchedAt||!grant.startedAt)return null;
  const all=readRows(),rows=rowIds.map(key=>all.byId.get(key));
  for(const r of rows){
    if(!eligible(store,r))return null;
    const claim=store.get(quoteClaims,quoteHash(['v1',r.id])),meta=store.get('crmInquiryMeta',r.id);
    if(claim?.decisionId!==decisionId||claim.startedAt!==grant.startedAt||
      meta?.replySentAt!==sentAt||meta.replyDelivery!=='relay')return null;
  }
  if(!rows.length||all.blocked.has(address(rows[0]))||!matches(source,provenance(store,grant,rows)))return null;
  return {quote:{...customerQuote(grant),acceptedAt},link};
}

function rowReader(inquiries,owner){
  let cache;
  return ()=>{
    if(!cache){
      const {items}=inquiries.workspace(owner);
      cache={byId:new Map(items.map(r=>[r.id,r])),blocked:new Set(items.filter(blocked).map(address))};
    }
    return cache;
  };
}

export function listQuoteAcceptances({store,websiteInquiries,clock},user){
  if(!isWorkspaceOwner(store,user))return;
  const read=rowReader(websiteInquiries,user),now=clockMs(clock);
  const items=[];
  let error=false;
  for(const record of store.all(links)){
    if(!record?.acceptedAt)continue;
    try{
      const result=resolve(store,record,user,read,now,true);
      if(!result)continue;
      const q=result.quote,c=customerCopy[q.lang];
      const notice=c.notice.replace('{number}',q.number).replace('{amount}',q.total)+'\n'+
        q.lines.map(l=>l.title+' ('+l.scope+')  '+l.price).join('\n');
      items.push({...q,notice,guidance:c.guidance});
    }catch{error=true;}
  }
  items.sort((a,b)=>b.acceptedAt.localeCompare(a.acceptedAt));
  return {total:items.length,items:items.slice(0,50),error};
}

function challenge(store,link,issued){
  return sign(store,'agree',[link.id,link.source,link.sentAt,issued]);
}

// 클라이언트에서 금액, 상태, 수신자, 견적 번호를 받지 않는다. 수락 뒤 같은 요청은 첫 결과를 읽는다.
export function answerQuote({store,websiteInquiries,clock},input,accept){
  const keys=accept?['token','proof','agree']:['token'];
  if(!input||typeof input!=='object'||Object.keys(input).length!==keys.length||!keys.every(k=>Object.hasOwn(input,k))||
    typeof input.token!=='string'||!/^[0-9a-f]{64}$/.test(input.token)||
    (accept&&(input.agree!==true||typeof input.proof!=='string'||!/^\d{13}\.[a-f0-9]{64}$/.test(input.proof))))return null;
  const id=digest(input.token);
  return store.transaction(()=>{
    const record=store.get(links,id);
    if(record?.id!==id)return null;
    const owner=workspaceOwner(store),now=clockMs(clock);
    const result=resolve(store,record,owner,rowReader(websiteInquiries,owner),now,false);
    if(!result)return null;
    const {link,quote}=result;
    if(accept){
      const [issued,mac]=input.proof.split('.'),age=now-Number(issued);
      if(age<0||age>=proofDuration||!matches(mac,challenge(store,link,issued)))return null;
      if(!link.acceptedAt){
        quote.acceptedAt=new Date(now).toISOString();
        persist(store,{...link,acceptedAt:quote.acceptedAt});
      }
    }
    return {ok:true,quote,proof:quote.acceptedAt?null:now+'.'+challenge(store,link,String(now))};
  });
}

