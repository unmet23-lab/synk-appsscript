// node tools/문의발송점검.mjs  — 아침 점검에서도 실행. 읽기만 하며 고객별 정보는 출력하지 않는다.
import {pathToFileURL} from 'node:url';
import {connect} from './작업실예약.js';
import actions from './lib/텔레그램액션.js';
import {발송기록,버스읽기,카드맞음} from './문의답장/실행.mjs';
import {기본원장폴더,원장읽기} from './문의답장/원장.mjs';
import {행글지문,언어짐작} from './문의답장/핵심.mjs';
import {inquiryKind,inquiryLanguage,textLanguage} from '../docs/마케팅/온라인마케팅지도/engagement/company/inquiry-routing.mjs';
import {계정묶음} from './자동화서버/메일연결.mjs';
import {건수만계정} from './자동화서버/bin/메일훑기.mjs';

const DAY=86400000;
const add=(counts,key)=>{counts[key]=(counts[key]||0)+1;};
// 메일함에 반송 안내가 있는지만 조회한다. 제목, 본문, 주소 검색 없이 건수만 읽는다.
// 연결 계정 전체의 의심 신호이므로 특정 고객의 반송으로 단정하거나 재발송하지 않는다.
export async function 반송신호({since,accounts,client,fetchImpl=fetch}){
  const stat={checked:0,failed:0,suspected:0,truncated:false};
  const queue=[...accounts];
  if(!accounts.some(a=>a.email.toLowerCase()===건수만계정))stat.failed++;
  const request=async(url,options)=>{
    const res=await fetchImpl(url,{...options,redirect:'error',signal:AbortSignal.timeout(6000)});
    if(!res.ok)throw Error('mail check');
    return res.json();
  };
  async function scan(){
    while(queue.length){
      const a=queue.shift();
      try{
        const token=await request('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({
          client_id:client.id,client_secret:client.secret,refresh_token:a.refreshToken,grant_type:'refresh_token'})});
        if(!token?.access_token)throw Error('mail auth');
        const headers={Authorization:'Bearer '+token.access_token};
        const base='https://gmail.googleapis.com/gmail/v1/users/me/';
        const profile=await request(base+'profile?fields=emailAddress',{headers});
        if(profile?.emailAddress?.toLowerCase()!==a.email.toLowerCase())throw Error('mail identity');
        const params=new URLSearchParams({q:'from:(mailer-daemon OR postmaster) after:'+Math.floor(since/1000),
          fields:'messages(id),nextPageToken,resultSizeEstimate',includeSpamTrash:'true',maxResults:'500'});
        const page=await request(base+'messages?'+params,{headers});
        if(!Array.isArray(page?.messages)&&page?.resultSizeEstimate!==0)throw Error('mail shape');
        stat.suspected+=page.messages?.length||0;
        if(page.nextPageToken)stat.truncated=true;
        stat.checked++;
      }catch{stat.failed++;}
    }
  }
  await Promise.all(Array.from({length:4},scan));
  return stat;
}

export function 대조({rows,book,bus,sent,now=Date.now()}){
  const out={total:0,kinds:{},languages:{},receipts:{},replies:{},issues:{},attention:0};
  const byId=new Map(rows.map(r=>[r.id,r]));
  const cards=new Map(),covered=new Map();
  function replyLanguage(c,r){
    if(!c)return inquiryLanguage(r).language;
    const group=c.rowIds.map(id=>byId.get(id)).filter(Boolean);
    if(group.length!==c.rowIds.length||group.some(row=>c.rowTexts?.[row.id]!==행글지문(row)))return 'review';
    return 언어짐작({rows:group.sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt)||a.id.localeCompare(b.id))});
  }
  for(const [fp,c] of Object.entries(book.cards)){
    if(!c||c.test||!카드맞음(fp,c))continue;
    const primary=byId.get(c.sendRowId);
    const proof=c.state==='sent'&&primary&&sent.get(primary.id);
    for(const id of c.rowIds){
      const r=byId.get(id);
      if(!r)continue;
      if(proof&&proof.at>=Date.parse(c.createdAt)&&c.rowTexts?.[id]===행글지문(r)&&
        primary.email.trim().toLowerCase()===r.email.trim().toLowerCase()&&primary.replyDraft?.trim()===c.draft.body.trim())covered.set(id,c);
      if(book.groups[c.refId]?.fingerprint===fp)cards.set(id,{c,status:bus?.get(fp)?.status});
    }
  }
  for(const r of rows){
    if(r.source==='solio-app'||Date.parse(r.createdAt)<now-30*DAY)continue;
    const kind=inquiryKind(r),receipt=r.routing?.receipt,proof=sent.get(r.id);
    out.total++;add(out.kinds,kind==='waitlist'&&r.registration?.productId==='ub-consult'?'consultRegistration':kind);
    const issues=new Set();
    if(['test','waitlist'].includes(kind)){
      if(receipt?.status==='sent'||proof)issues.add('unexpectedMail');
    }else{
      const {language}=inquiryLanguage(r);
      add(out.languages,language);
      const {c,status}=cards.get(r.id)||{};
      const open=['new','reviewing'].includes(r.status);
      const due=now-Date.parse(r.createdAt)>=2*3600000;
      let stage='unassigned';
      if(proof||covered.has(r.id)){
        const body=covered.get(r.id)?.draft.body||r.replyDraft;
        stage=proof?'sent':'combined';
        if(open)issues.add('verifyOpenAfterSend');
        const expected=replyLanguage(covered.get(r.id),r);
        if(!body||expected==='review'&&!r.draftEdited||expected!=='review'&&textLanguage(body)!==expected)issues.add('verifyReplyLanguage');
      }else if(c?.maybeSent||['uncertain','sent'].includes(c?.state))stage='uncertain';
      else if(!open)stage=r.status==='replied'?'missingEvidence':'closed';
      else if(['approved','executing'].includes(status))stage='approved';
      else if(['rejected','done_rejected'].includes(status))stage='rejected';
      else if(c?.draft)stage=status==='pending'?'pending':'draft';
      if(['missingEvidence','uncertain'].includes(stage))issues.add(stage);
      if(open&&due&&stage!=='pending')issues.add('checkOwner');
      if(open&&c?.draft&&(replyLanguage(c,r)!==c.draft.language||textLanguage(c.draft.body)!==c.draft.language))issues.add('draftLanguage');
      if(open&&language==='review')issues.add('languageReview');
      if(receipt?.status==='sent'&&receipt.language!==language)issues.add('receiptLanguage');
      else if(!receipt||!['sent','template_only'].includes(receipt.status)||receipt.status==='template_only'&&
        ['ko','mn','en'].includes(language)&&kind!=='registration-review')issues.add('verifyReceipt');
      const receiptStatus=receipt?.status;
      add(out.receipts,['sent','template_only','relay_upgrade_needed','relay_off','failed','queued','sending','rate_limited','test_disabled'].includes(receiptStatus)?receiptStatus:'missing');
      add(out.replies,stage);
    }
    if(issues.size)out.attention++;
    for(const issue of issues)add(out.issues,issue);
  }
  return out;
}

const number=value=>Number.isSafeInteger(value)&&value>=0?value:0;
export function 출시집계(launch){
  if(!Array.isArray(launch?.products))return null;
  return {review:number(launch.review),corrected:number(launch.corrected),products:launch.products
    .filter(p=>['mongle','world','solio','ai-manual-season1'].includes(p?.product)).map(p=>({
      product:p.product,unique:number(p.unique),duplicates:number(p.duplicates),ready:number(p.ready),
      blocked:number(p.blocked),sent:number(p.sent),languages:{ko:number(p.languages?.ko),mn:number(p.languages?.mn),en:number(p.languages?.en)}
    }))};
}

export async function 운영점검({ws,dir=기본원장폴더(),액션=actions,now=Date.now(),반송}={}){
  if(process.env.NODE_TEST_CONTEXT&&(!ws||!반송||액션===actions||dir===기본원장폴더()))throw Error('test isolation');
  const client=ws||await connect();
  const snapshot=await client.get('/api/website-inquiries');
  const rows=snapshot.items,sent=await 발송기록(client);
  if(!Array.isArray(rows))throw Error('inquiry shape');
  const bus=버스읽기(액션,{지금:now}),book=원장읽기(dir);
  const report=대조({rows,book,bus,sent,now});
  let bounces;
  try{bounces=반송?await 반송():await 반송신호({...계정묶음(),since:now-30*DAY});}
  catch{bounces={checked:0,failed:1,suspected:0,truncated:false};}
  const launch=출시집계(snapshot.launch);
  const ok=!!bus&&!!launch&&rows.every(r=>r.source==='solio-app'||Date.parse(r.createdAt)<now-30*DAY||r.routing)&&
    snapshot.followUpFailed===0&&bounces.checked>0&&!bounces.failed&&!bounces.truncated;
  return {ok,...report,followUpFailed:number(snapshot.followUpFailed),bounces,approvalReadable:!!bus,launch};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{const r=await 운영점검();console.log(JSON.stringify(r,null,2));if(!r.ok)process.exitCode=1;}
  catch{console.error('문의 발송 점검 실패. 문의함, 승인함과 원장 연결을 확인해 주세요.');process.exitCode=1;}
}
