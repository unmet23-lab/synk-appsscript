'use strict';
// Local state is inside the existing encrypted, mailbox-specific brief. Only the
// HMAC version of these keys leaves the paired installation.
const {createHash}=require('node:crypto');
const {fail}=require('./office-mail-http.cjs');
const choices=['auto','reply','direct','note'];
const labels={reply:'답장 필요',direct:'직접 처리',note:'참고'};
const kinds=['답장 필요','직접 처리','영업 검토'];
function reference(row){
  const src=row?.source||row;
  const id=src?.provider==='gmail'?src.sourceId:src?.provider==='outlook'?src.graphId:null;
  return id?createHash('sha256').update(JSON.stringify([src.provider,id])).digest('hex'):'';
}
function rules(state){
  const values=new Map((state.classifications||[]).map(c=>[c.key,c.value]));
  return source=>values.get(reference(source))||'auto';
}
function adjust(auto,value){
  if(!labels[value])return auto;
  const kind=labels[value];
  const urgent=auto.status==='긴급'||auto.tags.includes('긴급');
  return {...auto,...(value==='note'?{deadline:'',dueDay:''}:{}),status:urgent?'긴급':kind,tags:urgent?[kind]:[],
    summary:'직접 분류한 메일입니다.',reason:'이 메일을 ‘'+kind+'’로 분류했습니다.'};
}
// Preserve the original jobs (including done flags) separately, so selecting
// automatic classification never turns a correction into a completion.
function change(state,row,value,at=state.report?.at){
  const key=reference(row);
  if(!key||!choices.includes(value))throw fail('VALUE');
  let list=state.classifications||[];
  // Each snapshot is a full replacement. Old explicit restorations may be
  // dropped once a new entry needs space, not the still-active user choices.
  if(list.length>=2000)list=list.filter(c=>c.value!=='auto'||c.history?.length||c.key===key);
  const old=list.find(c=>c.key===key);
  if(!old&&list.length>=2000)throw fail('MAIL_STORAGE');
  if(value===(old?.value||'auto'))return;
  const same=t=>reference(t)===key&&kinds.includes(t.kind);
  const current=state.work.filter(same);
  const retained=state.work.filter(t=>!same(t));
  const history=new Map((old?.history||[]).map(t=>[t.kind,t]));
  for(const task of current)history.set(task.kind,task);
  const original=old&&old.value!=='auto'?old.original:current.map(t=>t.kind);
  const wanted=value==='auto'?original:[labels[value]];
  for(const kind of wanted)if(history.has(kind))retained.push(history.get(kind));
  state.work=retained;
  const entry={key,value,provider:row.source.provider,original,history:
    [...history.values()].filter(t=>!wanted.includes(t.kind)).map(({suggestion,client,proposal,...job})=>job)};
  // Only carry explicit dates when one active job changes to a new kind.
  const [task]=current,[kind]=wanted;
  if(current.length===1&&!task.done&&wanted.length===1&&kinds.includes(kind)&&kind!==task.kind){
    const dest=history.get(kind);
    if(!dest){
      if(task.manual||task.wake)
        entry.transfer={kind,due:task.manual?task.due:'',wake:task.wake,woken:task.woken,reminded:task.reminded};
    }else if(!dest.done){
      // On a one-to-one return use the most recent plan, including a cleared reminder.
      const base=dest.manual?dest.originalDue:dest.due;
      dest.due=task.manual?task.due:base||'';
      if(task.manual){dest.manual=true;dest.originalDue=base||'';}
      else{delete dest.manual;delete dest.originalDue;}
      for(const field of ['wake','woken','reminded']){
        if(task[field]&&(field!=='reminded'||dest.due===task.due))dest[field]=task[field];
        else delete dest[field];
      }
    }
  }
  if(value!=='auto'&&row.learning&&Number.isFinite(at))entry.learn={...row.learning,changed:at};
  state.classifications=[...list.filter(c=>c.key!==key),entry];
}
// Derive recommendations from current explicit choices only. Resetting an
// original also withdraws its vote. Never rewrite an automatic classification.
function recommend(state,rows){
  const report=state.report;
  if(!report?.weekScope||report.partial||!report.originals||report.originals.read!==report.originals.total)return;
  const groups=new Map();
  for(const c of state.classifications||[]){
    if(!c.learn||!labels[c.value])continue;
    const {group,thread,changed}=c.learn;
    if(!groups.has(group))groups.set(group,{choices:new Set(),threads:new Map()});
    const g=groups.get(group);
    g.choices.add(c.value);g.threads.set(thread,Math.min(g.threads.get(thread)??Infinity,changed));
  }
  for(const [i,src] of report.items.entries()){
    const meta=src.learning,g=meta&&groups.get(meta.group),row=rows[i];
    if(!g||g.choices.size!==1||g.threads.size<3||g.threads.has(meta.thread)||
      row.correction!=='auto'||row.status==='처리'||row.status==='판단 보류'||row.attachmentReview)continue;
    const count=[...g.threads.values()].filter(at=>meta.at>at).length;
    if(count<3)continue;
    const [value]=g.choices,types=[src.status,...(src.tags||[])];
    if(types.includes(labels[value])||types.includes('긴급')||types.includes('답장 필요')&&types.includes('직접 처리'))continue;
    row.recommendation={value,count};
  }
}
function compare(previous,rows,at,rules=[]){
  const before=new Map((previous?.rows||[]).map(t=>[t.id,t]));
  const bySource=new Set([...before.values()].map(t=>t.ref));
  const current=new Map(rules.map(r=>[r.key,r.value]));
  const prior=new Map((previous?.rules||[]).map(r=>[r.key,r.value]));
  const changed=new Set();
  if(previous)for(const [key,value] of current)if(value!==(prior.get(key)||'auto'))changed.add(key);
  const counts={since:previous?.at||0,added:0,completed:0,open:0,carried:0,reopened:0,reclassified:0};
  for(const t of rows){
    if(!t.done){counts.open++;if(t.carried)counts.carried++;}
    if(!previous)continue;
    const was=before.get(t.id);
    if(was){
      if(was.done&&!t.done)counts.reopened++;
      if(!was.done&&t.done)counts.completed++;
    }else{
      if(t.done)counts.completed++;
      if(!changed.has(t.ref)){
        if(bySource.has(t.ref))changed.add(t.ref);
        else counts.added++;
      }
    }
  }
  counts.reclassified=changed.size;
  return {counts,baseline:{at,rows:rows.map(({id,ref,done})=>({id,ref,done})),rules:rules.map(({key,value})=>({key,value}))}};
}
function remember(state,at,refresh=false){
  const report=state.report;
  if(!report.weekScope||report.partial||!report.originals||report.originals.total!==report.originals.read)return;
  const live=new Set(report.items.flatMap(row=>(row.links||[]).map(t=>t.id)));
  const rows=state.work.map(t=>({id:t.id,ref:reference(t),done:!!t.done,carried:!live.has(t.id)}));
  if(!refresh)state.comparedTo=state.baseline||null;
  const {counts,baseline}=compare(state.comparedTo,rows,at,state.classifications);
  if(!refresh){
    // A correction can hide an already reported completion for many rounds.
    // Keep only identifiers and flags for comparison, never count them as open.
    const ids=new Set(baseline.rows.map(t=>t.id));
    for(const c of state.classifications||[])for(const t of c.history||[]){
      if(!ids.has(t.id))baseline.rows.push({id:t.id,ref:c.key,done:!!t.done});
    }
    state.baseline=baseline;
  }
  report.changes=counts;
}
module.exports={choices,reference,rules,adjust,change,recommend,compare,remember};
