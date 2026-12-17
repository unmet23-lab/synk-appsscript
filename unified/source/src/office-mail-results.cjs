'use strict';
// Only the report's public row ids appear in customer groups. An address is
// a matching key for a single scan, never an instruction to merge customers.
const {createHash,randomUUID}=require('node:crypto');
const {fail}=require('./office-mail-http.cjs');
const {reference}=require('./office-mail-progress.cjs');
const {trial,setDone}=require('./solio-chief-mail.cjs');
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const complete=r=>r?.weekScope&&!r.partial&&!!r.originals&&r.originals.read===r.originals.total;
const real=m=>!!m&&!!reference(m)&&!trial(m.subject)&&!m.missingContext&&!!m.original&&!m.uncertainHtml&&!m.bulk;
function address(raw){
  if(typeof raw!=='string'||raw.length>=1000||/[\x00-\x1f\u007f\u202a-\u202e\u2066-\u2069]/.test(raw))return '';
  const s=raw.trim(), match=/^(?:"[^"@<>\\]+"|[^"@,:;<>\\]*)\s*<([^<>]+)>$/u.exec(s);
  const a=match?match[1]:s;
  const v=/^([^\s@<>(),;:"[\]\\]+)@([\p{L}\d-]+(?:\.[\p{L}\d-]+)+)$/u.exec(a);
  return v&&a.length<=254?v[1]+'@'+v[2].toLowerCase():'';
}
function party(row){
  if(!real(row)||!['gmail','outlook'].includes(row.provider)||!['inbox','sent'].includes(row.folder))return '';
  const who=address(row.folder==='sent'?row.to:row.from);
  return who&&(!row.replyTo||row.folder==='sent'||address(row.replyTo)===who)?who:'';
}
function personal(who){
  return !/(?:^|[._+-])(?:no[._-]?reply|do[._-]?not[._-]?reply|notifications?|alerts?|update[s]?|support|helpdesk|info|admin|contact|sales|service|team|mailer-daemon|postmaster|bot|robot|billing|news(?:letter)?|notify|automated)(?:$|[._+-])/i.test(who.split('@')[0]);
}
function contacts(items,byRef,own){
  const mine=new Set(own.map(v=>address(v).toLowerCase()).filter(Boolean));
  const groups=new Map();
  for(const item of items){
    const row=byRef.get(reference(item)), who=party(row);
    if(!who||mine.has(who.toLowerCase())||row.autoReply||!personal(who)||trial(item.subject))continue;
    const key=row.provider+'|'+who;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(item.id);
  }
  return Array.from(groups.values()).filter(ids=>ids.length>1);
}
const stamp=r=>r&&Date.parse(r.date);
const jobPattern=/(?:접수|요청|신청|주문|심사|등록|사건|티켓|\brequest|\bcase|\bticket|\border|\bapplication)\s*(?:번호|id(?=\b|\d)|no(?=\b|\d)\.?|#|number(?=\b|\d))\s*[:#-]?\s*([a-z\d][a-z\d-]{1,34}[a-z\d])(?![a-z\d]|-[a-z\d])(?:[ \t]*[:\-–—])?/gi;
const jobNumber=text=>[...String(text||'').matchAll(jobPattern)].map(m=>m[1]);
function receipt(original,last){
  if(!real(original)||!real(last)||original.folder!=='inbox'||last.folder!=='inbox'||original.provider!==last.provider||
    !original.thread||original.thread!==last.thread||!(stamp(last)>stamp(original))||!party(original)||party(original)!==party(last))return false;
  if(last.autoReply||original.autoReply)return false;
  const prefix=m=>String(m.original||'').slice(0,1200).split(/(?:^|\n)\s*(?:>|On .+ wrote:|From:|보낸 *사람|[- ]*Original Message)/i)[0].trim();
  const text=prefix(last);
  const number=m=>new Set(jobNumber(String(m.subject||'')+'\n'+prefix(m)));
  const a=number(original),b=number(last);
  if(a.size!==1||b.size!==1||![...a].every(k=>b.has(k)&&/\d/.test(k)))return false;
  const statement=text.replace(jobPattern,'').trim();
  // Require a positive standalone statement, not a quoted string or a future promise.
  if(!text||text.length>900||/거절|보류|불가|취소|미완|반려|오류|실패|아니|않|예정|재제출|다시|검토 중|필요|해 주세요|추가|미처리|않은|[?？]|pending|please|failed|cancel|reject|\b(?:need|not|no|if|unless|will)\b/i.test(statement))return false;
  return /(?:^|[\n.!。])\s*(?:(?:요청|신청|등록|심사|접수|주문|티켓)\s*(?:번호|ID|#)\s*[:#-]?\s*[a-z\d-]+\s*[:\-]?\s*)?(?:(?:신청|요청|등록|서류|자료|심사|처리|제출)(?:이|가|을|를|건이)?\s*)?(?:정상적으로\s*)?(?:승인|접수|처리|등록|완료|제출)\s*(?:완료)?(?:되었습니다|됐습니다|했습니다|하였습니다|완료)(?:[.!。]|$)|(?:^|[\n.!])\s*(?:your |the )?(?:request|case|application|submission|registration)\s+(?:has been |was |is )(?:approved|completed|resolved|received)(?:[.!]|$)/im.test(statement);
}
function proofFor(task,source,thread,at){
  if(task.done||task.kind!=='직접 처리'||!source||!thread?.length)return;
  const last=thread[thread.length-1];
  if(!receipt(source,last)||stamp(last)>at||task.dismissed===reference(last))return;
  if(thread.filter(r=>stamp(r)>=stamp(source)&&r!==last&&r!==source).length)return;
  const {provider,sourceId,graphId,webLink}=last;
  return {task:task.id,id:randomUUID(),at:stamp(last),source:{provider,sourceId,graphId,webLink}};
}
function capture(state,groups,at,own=[]){
  delete state.mailResults;
  const report=state.report;
  if(!complete(report))return;
  const all=groups.flatMap(g=>g.items);
  own=[...own,...new Set(all.map(m=>m.address).filter(Boolean))];
  const rows=all.filter(r=>!trial(r.subject)&&reference(r));
  const byRef=new Map(rows.map(r=>[reference(r),r]));
  const threads=new Map();
  const key=m=>m.provider+':'+m.thread;
  for(const row of rows){
    if(!row.thread)continue;
    const id=key(row);
    if(!threads.has(id))threads.set(id,[]);
    threads.get(id).push(row);
  }
  for(const list of threads.values())list.sort((a,b)=>stamp(a)-stamp(b));
  const proofs=[];
  for(const task of state.work){
    if(task.kind!=='직접 처리'||task.done)continue;
    const source=byRef.get(reference(task.source));
    if(!source?.thread)continue;
    const p=proofFor(task,source,threads.get(key(source)),at);
    if(p&&proofs.length<120)proofs.push(p);
  }
  // A manual measurement belongs to the selected seven-day period. A new
  // incoming message during that period must not erase it.
  const metric=digest([report.period]);
  state.mailResults={at:report.at,metric,proofs,groups:contacts(report.items,byRef,own)};
  if(state.mailTiming?.metric!==metric)delete state.mailTiming;
}
function current(state){
  return !state.error&&complete(state.report)&&state.report.at===state.mailResults?.at?state.mailResults:null;
}
function resolve(state,id){
  const p=current(state)?.proofs.find(r=>r.id===id);
  return p&&state.work.some(t=>t.id===p.task&&!t.done&&t.kind==='직접 처리')?p.source:null;
}
function mark(state,id,method,at){
  if(!['site','app','phone','elsewhere'].includes(method))throw fail('VALUE');
  const task=state.work.find(t=>t.id===id&&t.kind==='직접 처리'&&!t.done&&!trial(t.subject));
  if(!task)throw fail('MAIL_NOT_FOUND');
  setDone(state,id,true);
  task.checkedOutside={method,at};
}
function clearMark(state,id){
  const task=state.work.find(t=>t.id===id);
  if(task)delete task.checkedOutside;
}
function measure(state,manual,assisted,at){
  const info=current(state);
  if(!info)throw fail('MAIL_CHANGED');
  if(manual===null&&assisted===null){delete state.mailTiming;return;}
  if(![manual,assisted].every(x=>Number.isInteger(x)&&x>0&&x<=1440))throw fail('VALUE');
  state.mailTiming={metric:info.metric,manual,assisted,at};
}
function evaluation(state){
  const r=state.report, info=current(state);
  const unread=r?.originals?Math.max(0,r.originals.total-r.originals.read):null;
  if(!r?.weekScope)return;
  const result={partial:!info,unread,missed:0,corrected:0,manual:null,assisted:null,advice:''};
  if(!info)return result;
  const originals=new Set([...r.items,...(r.hiddenCorrections||[])].filter(i=>!trial(i.subject)).map(reference));
  for(const e of state.classifications||[]){
    if(e.value==='auto'||!originals.has(e.key)||!Array.isArray(e.original))continue;
    const initial=e.original.filter(x=>x==='답장 필요'||x==='직접 처리');
    const chosen={direct:'직접 처리',reply:'답장 필요',note:'참고'}[e.value];
    if(!chosen||initial.length===1&&chosen===initial[0]||chosen==='참고'&&!e.original.length)continue;
    if(!initial.length&&e.original.length===0&&chosen!=='참고')result.missed++;
    else result.corrected++;
  }
  const timing=state.mailTiming;
  if(timing?.metric===info.metric){result.manual=timing.manual;result.assisted=timing.assisted;}
  result.advice=result.missed?'할 일로 다시 분류한 메일이 있습니다. 같은 발신자의 다른 메일도 확인해 보세요.':
    result.corrected?'수정한 분류와 추천 내용을 비교해 보세요.':'직접 수정한 분류가 없습니다. 이번 주에 빠진 요청이 있으면 원문에서 분류를 바꿀 수 있습니다.';
  return result;
}
function view(state,context){
  const info=current(state), rows=new Map(context.items.map(i=>[i.id,i]));
  const contacts=[];
  for(const ids of info?.groups||[]){
    const members=ids.filter(id=>rows.has(id));
    if(members.length>1)contacts.push({party:rows.get(members[0]).party||'상대방',ids:members});
  }
  const proofs=new Map((info?.proofs||[]).map(p=>[p.task,p]));
  const checks=[];
  for(const task of state.work){
    if(task.kind!=='직접 처리'||trial(task.subject))continue;
    const proof=proofs.get(task.id);
    checks.push({id:task.id,...(task.done?task.checkedOutside:{}),...(!task.done&&proof?{
      proof:{id:proof.id,at:proof.at,reason:'같은 발신자와 요청 번호의 후속 메일에 처리 결과가 있습니다. 원문에서 확인하세요.'}
    }:{})});
  }
  return {contacts,checks,evaluation:evaluation(state)};
}
module.exports={capture,view,mark,measure,clearMark,resolve};
