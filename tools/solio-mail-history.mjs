import progress from '../desktop/src/office-mail-progress.cjs';
import insights from '../desktop/src/office-mail-insights.cjs';
const valid=ok=>{if(!ok)throw Error('INVALID_HISTORY');};
const types=['답장 필요','직접 처리','영업 검토','후속 연락'];
function decode([id,ref,kind,due,done,wake='']){
  valid(insights.hex(id)&&insights.hex(ref)&&typeof done==='boolean'&&Number.isInteger(kind)&&types[kind]);
  valid(typeof due==='string'&&(!due||/^20\d\d-\d\d-\d\d$/.test(due)));
  valid(typeof wake==='string'&&(!wake||/^20\d\d-\d\d-\d\d$/.test(wake)&&Number.isFinite(Date.parse(wake))&&
    new Date(wake).toISOString().slice(0,10)===wake));
  return {id,ref,kind,due,done,wake};
}
// Work survives a moving search window. Only an explicit completion is a
// completion. A correction replaces tasks of that source, never its neighbours.
export function merge(profile,previous,work,closed,at){
  const {epoch,seq}=profile;
  if(!profile.registered||!previous||previous.epoch!==epoch)previous=null;
  if(previous){
    valid(previous.seq<=seq&&previous.at<=at&&Array.isArray(previous.jobs)&&Array.isArray(previous.rules));
  }
  const prior=previous?.jobs.map(decode)||[];
  const byId=new Map(prior.map(job=>[job.id,job]));
  const hidden=new Map((previous?.hidden||[]).map(decode).map(job=>[job.id,job]));
  const withdrawn=new Set(previous?.withdrawn||[]);
  for(const id of withdrawn)valid(insights.hex(id));
  const current=work.map(t=>decode(profile.task(t)));
  const observed=new Set(current.map(t=>t.id));
  const removed=new Set(closed.filter(c=>types.includes(c.kind)).map(c=>profile.task({source:c.row,kind:c.kind})[0]));
  const corrected=new Map(profile.rules);
  const former=new Map(previous?.rules||[]);
  const fromPC=profile.jobs.map(decode);
  const ruleSnapshot=profile.rules;
  const retired=new Set();
  for(const j of prior){
    if(removed.has(j.id)&&j.kind>=2&&!j.done)retired.add(j.id);
    if(j.kind<3&&corrected.has(j.ref)&&former.get(j.ref)!==corrected.get(j.ref))retired.add(j.id);
  }
  for(const id of retired){
    hidden.set(id,byId.get(id));
    byId.delete(id);
  }
  for(const id of removed)withdrawn.add(id);
  for(const id of observed)withdrawn.delete(id);
  for(const t of current){
    const old=byId.get(t.id);
    byId.set(t.id,{...t,done:old?.done||t.done});
  }
  for(const t of fromPC){
    if(t.kind>=2&&withdrawn.has(t.id)&&!t.done)continue;
    // PC completion and reopening are authoritative even for older due dates.
    byId.set(t.id,t);
  }
  const jobs=[...byId.values()];
  const past=[...prior,...hidden.values()];
  for(const id of byId.keys())hidden.delete(id);
  // Only an older PC snapshot can resurrect a withdrawn suggestion.
  const saved=new Set(fromPC.map(t=>t.id));
  for(const id of withdrawn)if(!saved.has(id))withdrawn.delete(id);
  valid(jobs.length+hidden.size<=24000);
  const rows=jobs.map(t=>({...t,carried:!observed.has(t.id)}));
  const asRules=rules=>rules.map(([key,code])=>({key,value:progress.choices[code]}));
  const before=previous?{at:previous.at,rows:past,rules:asRules(previous.rules)}:null;
  const {counts}=progress.compare(before,rows,at,asRules(ruleSnapshot));
  const today=new Date(at+9*3600000).toISOString().slice(0,10);
  const soon=new Date(at+9*3600000+3*86400000).toISOString().slice(0,10);
  const open=rows.filter(t=>!t.done);
  counts.overdue=open.filter(t=>t.due&&t.due<today).length;
  counts.due=open.filter(t=>t.due>=today&&t.due<=soon).length;
  counts.carriedReply=open.filter(t=>t.carried&&t.kind===0).length;
  counts.carriedDirect=open.filter(t=>t.carried&&t.kind===1).length;
  // A morning agenda counts each active job once. A scheduled reminder is
  // delivered on the first acknowledged slot on or after its requested day.
  const delivered=new Map(previous?.notified||[]);
  // Keep delivery receipts for hidden or temporarily closed jobs too.
  const agenda=open.filter(t=>!t.wake||t.wake<=today||t.due&&t.due<=today);
  counts.wake=0;
  for(const t of open){
    if(!t.wake||t.wake>today)continue;
    if(delivered.get(t.id)!==t.wake)counts.wake++;
    delivered.set(t.id,t.wake);
  }
  counts.today=agenda.filter(t=>t.due===today).length;
  counts.agenda=agenda.length;
  counts.agendaReply=agenda.filter(t=>t.kind===0).length;
  counts.agendaDirect=agenda.filter(t=>t.kind===1).length;
  const encode=t=>[t.id,t.ref,t.kind,t.due,t.done,...(t.wake?[t.wake]:[])];
  const notified=[...delivered].filter(([id])=>hidden.has(id)||byId.has(id));
  const history={at,seq,epoch,notified,jobs:jobs.map(encode),rules:ruleSnapshot,
    hidden:[...hidden.values()].map(encode),withdrawn:[...withdrawn]};
  return {counts,history};
}
export function summary(changes){
  const {since,added,completed,open,carried,reopened,reclassified,overdue,due,carriedReply,carriedDirect}=changes;
  valid(Object.values(changes).every(n=>Number.isSafeInteger(n)&&n>=0));
  const lines=['','남은 할 일 '+open+'건','이전 보고에서 이월 '+carried+'건',
    '이월 중 답장 '+carriedReply+'건, 직접 처리 '+carriedDirect+'건',
    '오늘부터 사흘 이내 마감 '+due+'건, 기한 경과 '+overdue+'건'];
  if(changes.wake)lines.push('다시 알림 '+changes.wake+'건');
  if(since)lines.push('지난 보고 이후 새 할 일 '+added+'건, 완료 '+completed+'건',
    '다시 연 일 '+reopened+'건, 재분류 '+reclassified+'건');
  else lines.push('다음 보고부터 변화를 비교합니다.');
  return '\n'+lines.join('\n');
}
