'use strict';
// This module runs on the Windows mail desk only. Its derived data stays in
// the existing encrypted brief, outside the signed server projection.
const {briefPlan,buildReport}=require('./office-mail-brief.cjs');
const {identifier,trial,project}=require('./solio-chief-mail.cjs');
const {reference}=require('./office-mail-progress.cjs');
const {prohibited}=require('./solio-chief-planner.cjs');
const {fail}=require('./office-mail-http.cjs');
const coach=()=>require('./office-mail-coach.cjs');
const withheld=()=>({partial:true,items:[]});
function history(groups,at){
  const plan=briefPlan('최근30일',at), cap=new Map(), rows=[];
  const report=buildReport(plan,groups,at,cap);
  if(report.partial||!report.originals||groups.length!==2||
    !['inbox','sent'].every(folder=>groups.some(g=>g.folder===folder&&g.provider==='gmail'&&g.originals)))return withheld();
  const boundary=new Date(briefPlan('',at).after+'T00:00:00').getTime();
  const messages=groups.flatMap(g=>g.items);
  if(messages.some(m=>m.missingContext))return withheld();
  for(const tasks of cap.values())for(const part of tasks){
    const m=part.row;
    if(part.kind!=='후속 연락'||!part.chase||m.folder!=='sent'||!m.thread||m.provider!=='gmail'||
       !m.sourceId||!m.to||m.bulk||m.autoReply||m.uncertainHtml||!m.original||trial(m.subject)||
       !(Date.parse(m.date)<boundary)||at-Date.parse(m.date)<72*3600000)continue;
    // A later message, even an ambiguous one, suppresses a new recommendation.
    if(messages.some(x=>x.thread===m.thread&&x!==m&&(!x.original||x.uncertainHtml||
        !Number.isFinite(Date.parse(x.date))||Date.parse(x.date)>=Date.parse(m.date))))continue;
    const source={sourceId:m.sourceId,provider:m.provider};
    rows.push({id:m.id,source,subject:(m.subject||'제목 없음').slice(0,320),date:m.date,
      party:m.to.slice(0,240),canOpen:!!m.canOpen,suggestion:part.suggestion||''});
  }
  return {partial:false,items:rows.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date))};
}
const viable=(row)=>row?.folder==='inbox'&&!!row.original&&!row.autoReply&&!row.uncertainHtml&&!row.bulk&&
  !row.missingContext&&!trial(row.subject)&&!!reference(row);
async function analyze(scope,state,report,groups,at,check){
  const input={},local={input};
  const paired=scope.singleGmail&&groups.fileCheck===true;
  if(!report.originals||report.partial)return null;
  const bySource=new Map(groups.flatMap(g=>g.items).filter(viable).map(m=>[reference(m),m]));
  for(const item of report.items){
    const m=bySource.get(reference(item));
    if(m&&m.inquiry&&['답장 필요','직접 처리','회신 선택','긴급'].some(v=>item.status===v||item.tags?.includes(v))){
      // No headers, account identifiers or attachment data go to the assistants.
      const hash=require('node:crypto').createHash('sha256').update(JSON.stringify([m.subject,m.original])).digest('hex');
      input[item.id]={key:reference(m),hash,body:m.original.slice(0,4000)};
    }
  }
  if(state.coachOn===true||state.coachOn===undefined&&groups.fileCheck===true){
    if(state.coachOn===undefined)local.first=true;
    try{local.profile=coach().profile(groups)||null;}catch{local.profile=null;}
  }
  if(paired){
    const long=briefPlan('최근30일',at);
    try{
      const prior=await scope.collect({...long,mode:'history',before:briefPlan('',at).after});
      check();
      local.longWait=history(prior,at);
    }catch(e){
      check();
      if(['MAIL_CHANGED','AUTH_CHANGED','NOT_ALLOWED','MAIL_CONNECT'].includes(e.code))throw e;
      local.longWait=withheld();
    }
  }
  return local;
}
function apply(state,local){
  // A search can replace the visible report. Keep only the prior review and
  // its digest until the next successful weekly read, never the old input.
  const saved=new Map(Object.values(state.desk?.input||{}).filter(x=>x.handoff&&x.hash)
    .map(({key,hash,handoff})=>[key,{key,hash,handoff}]));
  delete state.desk;
  if(!local){
    if(saved.size)state.desk={input:Object.fromEntries(saved)};
    return;
  }
  const rows=new Map(Object.values(local.input).map(x=>[x.key,x]));
  local.input={};
  for(const item of state.report?.items||[]){
    const key=reference(item),row=rows.get(key),prev=saved.get(key);
    if(!row)continue;
    if(prev&&prev.hash===row.hash)row.handoff=prev.handoff;
    local.input[item.id]=row;
  }
  if(local.first&&state.coachOn===undefined)state.coachOn=true;
  if(state.coachOn&&local.profile)state.replyProfile=local.profile;
  // No raw sent examples survive the analysis.
  state.desk={input:local.input,longWait:local.longWait};
}
function permitted(dept,target){
  return !prohibited(dept,'auto-reply','mail-brief-delegate')&&!prohibited(dept,'auto-reply','draft-create')&&
    !prohibited(dept,target,'review')&&(target!=='quote'||!prohibited(dept,'estimate','review'));
}
function eligible(state,item){
  const entry=state.desk?.input?.[item?.id];
  return entry?.body&&state.report?.weekScope&&!state.report.partial&&!state.error&&
    item.status!=='처리'&&item.status!=='시험 메일'&&item.status!=='판단 보류'&&entry;
}
function delegate(state,dept,args,at){
  if(!permitted(dept,args.target))throw fail('NOT_ALLOWED');
  const src=state.report?.items.find(i=>i.id===args.id);
  const row=src&&project(state,at).items.find(i=>i.id===args.id);
  const entry=row&&eligible(state,row);
  if(!entry||entry.key!==reference(src)||trial(src.subject))throw fail('MAIL_NOT_FOUND');
  if(entry.handoff?.target===args.target)return;
  const result=coach().prepare(args.target,{subject:src.subject,body:entry.body,date:at});
  if(!result)throw fail('MAIL_NOT_FOUND');
  entry.handoff={...result,target:args.target};
}
function visibleWait(state){
  const list=state.desk?.longWait;
  if(!list)return;
  if(state.error||list.partial)return withheld();
  const done=new Set(state.work.filter(w=>w.done).map(w=>w.id));
  return {partial:false,items:list.items.filter(i=>!done.has(identifier(state,i.source,'후속 연락')))};
}
function findOld(state,id){return visibleWait(state)?.items.find(i=>i.id===id);}
function view(state,items,dept){
  const p=state.coachOn&&state.replyProfile;
  const extra={coach:{on:!!state.coachOn,samples:p?.samples||0,summary:p?.summary||''}};
  const old=visibleWait(state);
  if(old)extra.longWait={partial:old.partial,items:old.items.map(({source,...row})=>row)};
  for(const item of items){
    const entry=eligible(state,item);
    if(!entry)continue;
    const targets=['quote','order'].filter(target=>permitted(dept,target));
    if(targets.length){item.delegate=true;item.targets=targets;}
    if(entry.handoff&&permitted(dept,entry.handoff.target))item.handoff=entry.handoff;
    if(p&&item.suggestion&&item.status!=='긴급'&&!item.tags?.includes('긴급')){
      const alt=coach().adapt(p,item.suggestion);
      if(alt&&alt!==item.suggestion)item.personal=alt;
    }
  }
  return extra;
}
module.exports={analyze,apply,view,delegate,findOld,history};
