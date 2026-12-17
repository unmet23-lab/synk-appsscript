'use strict';
// Same sender, conversation and open-task rules on the PC and the private reporter.
const {createHash}=require('node:crypto');
const {trial}=require('./solio-chief-mail.cjs');
const {fail}=require('./office-mail-http.cjs');
const digest=s=>createHash('sha256').update(s).digest('hex');
const hex=s=>typeof s==='string' && /^[0-9a-f]{64}$/.test(s);
function sender(row){
  if(row.folder!=='inbox'||trial(row.subject)||!['gmail','outlook'].includes(row.provider))return '';
  const from=row.from;
  if(typeof from!=='string'||from.length>=1000||/[\r\n\0]/.test(from))return '';
  // Quoted display names may contain punctuation. Reject lists and ambiguous addresses.
  const clean=from.trim();
  const form=/^([^<>]*)<([^<>\s]+)>$/u.exec(clean);
  const bare=!form&&/^(?:([^<>@]*)\s)?([^\s<>]+)$/u.exec(clean);
  if(!form&&!bare)return '';
  const [,display='',address]=form||bare;
  if(/[,:;"@<>]/u.test(display.replace(/"(?:[^"\\@<>]|\\["\\])*"/gu,''))||/[,;:]/u.test(address))return '';
  if(!address||address.length>254||!/^[^\s@<>"()[\]\\]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+$/u.test(address))return '';
  return digest(JSON.stringify([row.provider,address.toLowerCase()]));
}
const levels=['high','low','normal'];
function setPriority(state,id,level){
  const item=state.report?.items.find(i=>i.id===id);
  if(!item||trial(item.subject)||!hex(item.senderKey)||!levels.includes(level))throw fail('MAIL_NOT_FOUND');
  const rules=(state.priorities||[]).filter(p=>p.key!==item.senderKey);
  if(level!=='normal')rules.push({key:item.senderKey,level});
  if(rules.length>2000)throw fail('MAIL_STORAGE');
  state.priorities=rules;
}
const labels=r=>[r.status,...(r.tags||[])];
function rank(r){
  const types=labels(r);
  if(types.includes('긴급'))return 0;
  if(r.deadline||types.some(t=>['답장 필요','직접 처리','판단 보류'].includes(t)))return 1;
  return 2;
}
function decorate(state,projection,lookup){
  const rules=new Map((state.priorities||[]).map(p=>[p.key,p.level]));
  const {items}=projection;
  for(let i=0;i<items.length;i++){
    const source=state.report.items[i];
    if(!hex(source.senderKey)||trial(source.subject))continue;
    const level=lookup?lookup(source.senderKey):rules.get(source.senderKey);
    items[i].preference=levels.includes(level)?level:'normal';
  }
  const order=r=>r.preference==='high'?-1:r.preference==='low'?1:0;
  // Keep positions belonging to other urgency tiers, including already completed rows.
  for(const tier of new Set(items.filter(r=>order(r)).map(rank))){
    const positions=[];
    items.forEach((r,i)=>{if(rank(r)===tier)positions.push(i);});
    const sorted=positions.map(i=>items[i]).sort((a,b)=>order(a)-order(b));
    positions.forEach((i,k)=>{items[i]=sorted[k];});
  }
  return projection;
}
// Count each conversation at most once per metric, regardless of how many tasks it has.
// A completed action cannot hide another, later request in the same conversation.
function week(state,projection){
  const r=state.report;
  if(!r?.weekScope||!r.originals||r.partial||r.originals.read!==r.originals.total)return null;
  const rows=new Map(projection.items.map(row=>[row.id,row]));
  const byId=new Map(projection.followups.map(t=>[t.id,t]));
  const stale=new Set(state.work.filter(t=>t.stale).map(t=>t.id));
  const result={inquiries:0,replies:0,quotes:0,overdue:0,chase:0};
  for(const item of r.items){
    const current=rows.get(item.id);
    if(!current||trial(item.subject))continue;
    const open=(item.links||[]).map(l=>byId.get(l.id)).filter(t=>t&&!t.done);
    if(item.incomingRequest)result.inquiries++;
    if(labels(current).includes('답장 필요'))result.replies++;
    if(open.some(t=>t.sales==='견적 문의')||item.pendingQuote&&
      (!(item.links||[]).some(l=>l.kind==='후속 연락')||open.some(t=>t.chase)))result.quotes++;
    if(open.some(t=>t.remaining!=null&&t.remaining<0))result.overdue++;
    if(open.some(t=>t.chase&&!stale.has(t.id)))result.chase++;
  }
  return result;
}
module.exports={sender,setPriority,decorate,week,levels,digest,hex};
