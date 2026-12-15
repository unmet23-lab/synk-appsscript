// 소유자의 기존 읽기 권한만 사용한다. 문의 원문, 메일, 주소, 링크, 추천액은 내보내지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import workspace from '../작업실예약.js';
import {기본원장폴더,원장읽기} from '../문의답장/원장.mjs';
import {견적폴더} from '../문의답장/견적.mjs';
import {견적상품,권리행인가,묶음열쇠,행글지문,카드지문} from '../문의답장/핵심.mjs';
import {quoteFingerprint} from '../../docs/마케팅/온라인마케팅지도/engagement/company/inquiry-quote.mjs';
import {summarize} from './구매문의.mjs';
import {replies} from './견적회신.mjs';
import {performanceReport,publicSummary,sourceFor} from './성과.mjs';
import {digest} from './실습자료.mjs';
import {proposals} from './재주문.mjs';
const day=86400000;
const addr=r=>String(r?.email||'').trim().toLowerCase();
const consent=x=>x===true||x==='위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.';
const normal=r=>r&&!권리행인가(r)&&!r.salesPurpose?.suspected&&r.salesPurpose?.decision!=='privacy'&&consent(r.consent);
const live=r=>normal(r)&&r.salesPurpose?.decision!=='other'&&!r.classification?.isTest&&
  !['solio-app','test'].includes(r.classification?.category)&&r.source!=='solio-app'&&
  ['new','reviewing','replied'].includes(r.status)&&!r.registration?.waitlistOnly;
const check=b=>{if(!b)throw Error('INCOMPLETE')};
const validQuote=x=>typeof x==='string'&&/^SQ-[0-9A-F]{12}$/.test(x);
const folder=path.join(path.dirname(견적폴더),'후속관리');
const readJson=(file,fallback)=>fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')):fallback;
const baseStats=()=>({requests:0,withBudgetAndTiming:0,sent:0,accepted:0,unattributed:0});
const fingerprint=c=>quoteFingerprint(카드지문({refId:c.refId,test:c.test,rowIds:c.rowIds,subject:c.draft.subject,body:c.draft.body,n:c.n}),c.quote);

function confirmedDelivery(fp,c,rows,meta,now){
  const since=Date.parse(c.sentRecordAt||c.sentAt);
  if(!validQuote(c.quote?.number)||c.maybeSent||c.inFlight||!c.rowIds?.includes(c.sendRowId)||
    !Number.isFinite(since)||since>now||!rows.length||new Set(c.rowIds).size!==rows.length)return false;
  if(!rows.every(r=>{
    const m=meta[r.id];
    return live(r)&&addr(r)===addr(rows[0])&&c.refId===묶음열쇠(r.email)&&c.rowTexts?.[r.id]===행글지문(r)&&
      m?.replyDelivery==='relay'&&Date.parse(m.replySentAt)===since&&
      m.replySubject===String(c.draft?.subject||'').replace(/\s+/g,' ').trim().slice(0,120);
  }))return false;
  try{
    const types=rows.map(견적상품).filter(Boolean);
    return types.length>0&&isDeepStrictEqual(types,c.quote.lines.map(l=>l.kind))&&fingerprint(c)===fp;
  }catch{return false}
}

export function analyze({rows,meta,cards,accepted,metrics=[]},now=Date.now()){
  check(Array.isArray(rows)&&cards&&typeof cards==='object'&&!Array.isArray(cards)&&meta&&typeof meta==='object'&&!Array.isArray(meta));
  check(accepted?.error===false&&Number.isSafeInteger(accepted.total)&&accepted.total>=0&&Array.isArray(accepted.items));
  check(accepted.items.length===Math.min(accepted.total,50));
  const receipts=new Map();
  for(const item of accepted.items){
    check(validQuote(item.number)&&!receipts.has(item.number)&&Number.isFinite(Date.parse(item.acceptedAt))&&Date.parse(item.acceptedAt)<=now);
    receipts.set(item.number,Date.parse(item.acceptedAt));
  }
  let posts,metricsError=false;
  try{posts=performanceReport(metrics,now)}
  catch{posts=performanceReport([],now);metricsError=true}
  const byId=new Map(),blocked=new Set(),requests=new Map(),candidates=[];
  const stats={name:baseStats(),hotel:baseStats()};
  for(const r of rows){
    check(typeof r?.id==='string'&&r.id&&!byId.has(r.id));
    byId.set(r.id,r);
    if(!normal(r))blocked.add(addr(r));
  }
  for(const r of rows){
    const kind=견적상품(r);
    if(!kind||!live(r)||blocked.has(addr(r)))continue;
    const counts=summarize([r])[kind];
    if(!counts.requests)continue;
    const post=sourceFor(r,kind,posts);
    requests.set(r.id,{kind,post});
    stats[kind].requests++;
    stats[kind].withBudgetAndTiming+=counts.fieldsComplete;
    if(post)post.requests++;
    else stats[kind].unattributed++;
  }
  let hold=0,excluded=0;
  const seenRow=new Set(),seenNum=new Set(),collisions=new Set();
  const entries=Object.entries(cards).filter(([,c])=>c?.quote&&!c.test&&['sent','uncertain','sending'].includes(c.state));
  for(const [,c] of entries){
    for(const k of ['q:'+c.quote.number,...c.rowIds.map(i=>'r:'+i)]){
      if(seenRow.has(k))collisions.add(k);
      seenRow.add(k);
    }
  }
  const sentRows=new Set(),acceptedRows=new Set();
  for(const [fp,c] of entries){
    const selected=c.rowIds.map(id=>byId.get(id));
    if(!selected.some(r=>requests.has(r?.id))){excluded++;continue}
    const number=c.quote.number;
    if(c.state!=='sent'||collisions.has('q:'+number)||c.rowIds.some(id=>collisions.has('r:'+id))||
       !selected.every(r=>live(r)&&!blocked.has(addr(r)))||!confirmedDelivery(fp,c,selected,meta,now)){hold++;continue}
    const since=Date.parse(c.sentRecordAt||c.sentAt),acceptedAt=receipts.get(number);
    if(acceptedAt!=null&&acceptedAt<since){hold++;continue}
    if(acceptedAt!=null)seenNum.add(number);
    for(const id of c.rowIds){
      const x=requests.get(id);
      if(!x)continue;
      sentRows.add(id);
      if(acceptedAt!=null)acceptedRows.add(id);
    }
    candidates.push({number,since,email:addr(selected[0]),subject:c.draft.subject,acceptedAt,ids:c.rowIds,proof:fp,kinds:c.quote.lines.map(l=>l.kind)});
  }
  for(const id of sentRows){
    const {kind,post}=requests.get(id);
    stats[kind].sent++;
    if(post)post.sent++;
    if(acceptedRows.has(id)){
      stats[kind].accepted++;
      if(post)post.accepted++;
    }
  }
  // 여러 항목의 한 수락은 수락함에서 한 건. 발송 카드가 보존기간을 지나도 수락 알림은 유지한다.
  const board={scope:'currentOpenInquiries',metricsError,accepted:accepted.total,missingDetails:accepted.total-seenNum.size,hold,excluded,
    unconfirmed:[...requests.keys()].filter(id=>!sentRows.has(id)).length,stats,posts:metricsError?null:publicSummary(posts)};
  return {board,candidates,requests:[...requests.keys()].sort(),receipts:[...receipts.keys()].sort(),partial:accepted.total>accepted.items.length};
}

export async function follow(snapshot,readMail=replies,now=Date.now()){
  const {candidates,requests,receipts,board,partial}=analyze(snapshot,now);
  const status={change:0,reply:0,week:0,waiting:0,expired:0,stop:0,hold:board.hold};
  const changes=[],ambiguous=new Map();
  for(const c of candidates){
    const multi=candidates.some(other=>other!==c&&other.email===c.email);
    const more=c.acceptedAt==null&&snapshot.rows.some(r=>live(r)&&['new','reviewing'].includes(r.status)&&addr(r)===c.email&&!c.ids.includes(r.id)&&Date.parse(r.submittedAt)>c.since);
    let signal='hold';
    try{signal=await readMail(c)}catch{/* 조회 실패는 보류 */}
    let state;
    if(signal==='stop')state='stop';
    else if(!['change','reply','none'].includes(signal))state='hold';
    else if(c.acceptedAt!=null&&signal!=='change')state='accepted';
    else if(multi&&(['change','reply'].includes(signal)||more)){
      if(ambiguous.get(c.email)!=='change')ambiguous.set(c.email,signal==='change'?'change':'reply');
      state='hold';
    }
    else if(signal==='change'||signal==='reply')state=signal;
    else if(more)state='reply';
    else if(multi||partial)state='hold';
    else if(now-c.since>=30*day)state='expired';
    else state=now-c.since>=7*day?'week':'waiting';
    if(state!=='accepted')status[state]++;
    c.state=state;
    changes.push([c.number,state]);
  }
  const drafts=await proposals(candidates,now);
  const report={...board,...status,ambiguousChange:[...ambiguous.values()].filter(x=>x==='change').length,
    ambiguousReply:[...ambiguous.values()].filter(x=>x==='reply').length,automatedPayments:false,delivered:null,repeatDrafts:drafts.length};
  return {report,signature:digest([requests,receipts,changes.sort(),report])};
}
async function inputs(ws){
  const [a,b,c]=await Promise.all(['/api/website-inquiries','/api/crm/inquiry-meta','/api/ops-approvals'].map(u=>ws.get(u)));
  const dir=기본원장폴더();
  check(fs.existsSync(path.join(dir,'원장.json')));
  for(const data of [a,b]) check(!data.nextPageToken&&!data.hasMore&&!data.truncated);
  if(Number.isInteger(a.total))check(a.total===a.items.length);
  if(Number.isInteger(b.total))check(b.total===Object.keys(b.byId).length);
  let metrics;
  try{metrics=readJson(path.join(folder,'게시관측.json'),[])}catch{metrics=null}
  return {rows:a.items,meta:b.byId,accepted:c.quoteAcceptances,cards:원장읽기(dir).cards,metrics};
}
export async function monitor({get,readMail,now,record=false,dir=folder}={}){
  if(!get){const ws=await workspace.connect();get=()=>inputs(ws)}
  const before=await get();
  now??=Date.now();
  const result=await follow(before,readMail,now);
  // 메일 조회 도중 종결·철회·수락이 일어난 경우 낡은 결과를 내지 않는다.
  if(result.report.accepted||result.report.stats.name.requests||result.report.stats.hotel.requests){
    check(isDeepStrictEqual(analyze(before,now),analyze(await get(),now)));
  }
  const last=path.join(dir,'최근.json'),prev=readJson(last,null);
  const changed=prev?.signature!==result.signature;
  const output={at:new Date(now).toISOString(),changed,...result};
  if(record){
    fs.mkdirSync(dir,{recursive:true});
    const tmp=path.join(dir,randomUUID()+'.tmp');
    fs.writeFileSync(tmp,JSON.stringify(output,null,2)+'\n',{flag:'wx'});
    fs.renameSync(tmp,last);
    if(changed)fs.appendFileSync(path.join(dir,'변경.jsonl'),JSON.stringify({at:output.at,...result.report})+'\n');
  }
  return output;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{
    check(process.argv.slice(2).every(a=>a==='--기록'));
    console.log(JSON.stringify(await monitor({record:process.argv.includes('--기록')})));
  }catch{
    console.error('접수, 발송, 수락 또는 관측 자료를 확인하지 못했습니다. 직전 결과를 유지합니다.');
    process.exitCode=1;
  }
}
