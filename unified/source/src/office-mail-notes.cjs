'use strict';
const {createHash,createHmac,randomBytes}=require('node:crypto');
const {fail}=require('./office-mail-http.cjs');
const {reference}=require('./office-mail-progress.cjs');
const {trial}=require('./solio-chief-mail.cjs');
const {hasSecret}=require('./solio-member-file.cjs');
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const salt=randomBytes(32);
const ttl=30*86400000;
const alive=(note,at)=>Number.isFinite(note.at)&&at-note.at<ttl;
const stored=state=>Array.isArray(state.edits)?state.edits:[];
// Retain only a digest of the source. Each newly read report may assign a
// different UI id to the same mail. Edited text stays in the encrypted brief.
function capture(state,groups){
  // When a search omits the full body, retain the last digest for edited
  // provider messages only. Never replace a newer digest by an older edit.
  const sources=new Map(state.work.filter(i=>i.editHash).map(i=>[reference(i),i.editHash]));
  for(const n of stored(state))if(n.latest)sources.set(n.ref,n.latest);
  for(const g of groups)for(const row of g.items){
    if(typeof row.original==='string'&&row.original.trim()&&!row.uncertainHtml&&!row.truncated&&
       !row.clipped&&!row.missingContext&&reference(row)){
      sources.set(reference(row),hash([row.subject,row.original]));
    }
  }
  for(const n of stored(state)){
    if(n.longWait||!sources.has(n.ref))continue;
    n.latest=sources.get(n.ref);
    if(!n.base)n.base=n.latest;
  }
  for(const i of [...state.report.items,...state.work]){
    const h=sources.get(reference(i));
    if(h)i.editHash=h;
  }
}
function slots(state,context){
  const report=state.report;
  if(!report)return [];
  const result=[];
  const items=new Map(report.items.map(i=>[i.id,i]));
  const mail=new Map(report.items.map(i=>[reference(i),i]));
  const tasks=new Map(state.work.map(i=>[i.id,i]));
  const old=new Map((state.desk?.longWait?.items||[]).map(i=>[i.id,i]));
  function add(row,source,kind,proposal){
    const ref=reference(source);
    if(!ref||!row.id||row.done||trial(row.subject)||row.status==='처리'||
      typeof proposal!=='string'||!proposal.trim())return;
    // Older sent mail comes from a separate, immutable provider message.
    // Its key must not depend on that mail also appearing in a search.
    const original=kind==='longwait'?source:mail.get(ref)||source;
    const latest=kind==='longwait'?undefined:original.editHash||source.editHash;
    // Message identity and provenance are separate. Body availability
    // must never change the edit key, even on a first, incomplete scan.
    const key=hash([state.member,state.department,state.key,ref,kind,proposal]);
    const token=createHmac('sha256',salt).update(JSON.stringify([key,latest,report.at,report.items[0]?.id])).digest('hex');
    result.push({id:row.id,kind,key,ref,token,latest});
  }
  for(const row of context.items){
    const item=items.get(row.id);
    add(row,item,'suggestion',row.suggestion);
    add(row,item,'personal',row.personal);
    const hand=row.handoff;
    if(['quote','order'].includes(hand?.target))add(row,item,'handoff:'+hand.target,hand.draft);
  }
  for(const row of context.followups)add(row,tasks.get(row.id),'suggestion',row.suggestion);
  for(const row of context.longWait?.items||[])add(row,old.get(row.id),'longwait',row.suggestion);
  return result;
}
function view(state,context,at){
  try{return project(state,context,at);}catch{return [];}
}
function currentEdits(state,at){
  const stamp=hash([state.report.at,state.report.items[0]?.id]);
  const entries=stored(state).filter(n=>alive(n,at)&&(n.text!==undefined||n.stamp===stamp));
  return {stamp,entries};
}
function project(state,context,at){
  const saved=new Map(currentEdits(state,at).entries.map(n=>[n.key,n]));
  return slots(state,context).map(({key,id,kind,token,latest})=>{
    const n=saved.get(key);
    const slot={id,kind,token,version:n?.version||0};
    const current=latest||n?.latest;
    if(typeof n?.text==='string'&&(!n.base||!current||current===n.base))slot.text=n.text;
    return slot;
  });
}
function save(state,context,args,at){
  const {id,kind,token,version,text}=args;
  if(text!==null){
    if(typeof text!=='string'||text.length>4000||text.includes('\0'))throw fail('VALUE');
    if(hasSecret(text)||/(?:\bBearer\s+\S{8,}|(?:비밀번호|인증번호|password|api[_ -]?key|access[_ -]?token)\s*[:=]\s*\S+)/i.test(text))
      throw fail('SECRET_DETECTED');
  }
  const s=slots(state,context).find(n=>n.id===id&&n.kind===kind&&n.token===token);
  if(!s)throw fail('MAIL_CHANGED');
  const {entries,stamp}=currentEdits(state,at);
  const prior=entries.find(n=>n.key===s.key);
  if((prior?.version||0)!==version)throw fail('MAIL_CHANGED');
  // An old report cannot write to a new one (different UI session and
  // note tokens). Only its edits, never its cleared slots, need retaining.
  const next=entries.filter(n=>n.key!==s.key);
  // Keep the revision even after clearing. A late initial save must lose.
  const latest=s.latest||prior?.latest;
  const saved={key:s.key,ref:s.ref,base:latest,latest,longWait:kind==='longwait',
    version:version+1,at,stamp,...(text===null?{}:{text})};
  next.push(saved);
  if(next.filter(n=>n.text!==undefined).length>100||
    Buffer.byteLength(JSON.stringify(next))>1024*1024)throw fail('MAIL_LIMIT');
  state.edits=next;
  return {version:saved.version};
}
function prune(state,at){
  if(!stored(state).length)return;
  const done=new Set(state.work.filter(t=>t.done).map(reference));
  for(const task of state.work)if(!task.done)done.delete(reference(task));
  state.edits=stored(state).filter(n=>alive(n,at)).map(n=>{
    if(!done.has(n.ref)||n.text===undefined)return n;
    const {text,...rest}=n;
    return {...rest,stamp:hash([state.report?.at,state.report?.items?.[0]?.id]),version:n.version+1};
  });
}
module.exports={view,save,prune,capture};
