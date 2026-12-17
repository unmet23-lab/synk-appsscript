'use strict';
// 이 목록은 해당 부서의 암호화된 메일 보고 안에만 둔다. 원문이나 수신자, 본문 일부를 복제하지 않는다.
const {createHash}=require('node:crypto');
const {fail}=require('./office-mail-http.cjs');
const kinds=['답장 필요','직접 처리'];
const labels=r=>[r.status,...(r.tags||[])];
const trial=title=>/^(?:(?:re|fw|fwd|답장|전달)\s*:\s*)*\[(?:솔리오 시험|SOLIO TEST) (?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9][A-Z0-9-]{4,23}\](?:\s|$)/i.test((title||'').trim());
const pad=n=>String(n).padStart(2,'0');
const local=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
const days=(day,now)=>(Date.parse(day)-Date.parse(now))/86400000;
const stages=new Map([[3,'마감 3일 전'],[1,'마감 하루 전'],[0,'오늘 마감']]);
const months='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');

// 수신일과 마감일은 현지 달력으로 해석한다. 두 날짜의 차이는 서머타임과 무관하게 계산한다.
function calendar(value,received){
  if(!value)return '';
  const stamp=new Date(received);
  if(!Number.isFinite(+stamp))return '';
  const rel=new Map([['수신 당일',0],['오늘',0],['금일',0],['today',0],['내일',1],['tomorrow',1],['모레',2]]);
  const word=value.toLowerCase().trim();
  if(rel.has(word)){stamp.setDate(stamp.getDate()+rel.get(word));return local(stamp);}
  let y,m,d;
  const iso=/^(20\d\d)([-./])(\d\d?)\2(\d\d?)$/.exec(word);
  const kr=/^(?:(20\d\d)\s*년\s*)?(\d\d?)월\s*(\d\d?)일$/.exec(word);
  const en=/^([a-z]{3})[a-z]*\s+(\d\d?),?\s+(20\d\d)$/.exec(word);
  if(iso){y=+iso[1];m=+iso[3];d=+iso[4];}
  else if(kr){
    y=+kr[1]||stamp.getFullYear();m=+kr[2];d=+kr[3];
    if(!kr[1]&&stamp.getMonth()>=10&&m<=2)y++;
  }else if(en){y=+en[3];m=months.indexOf(en[1])+1;d=+en[2];}
  else return '';
  const date=new Date(y,m-1,d);
  return date.getFullYear()===y&&date.getMonth()===m-1&&date.getDate()===d?local(date):'';
}

// 구판에 남은 날짜 중 시간과 함께 확인된 기한과 관리 콘솔의 조치 권고만 승계한다.
function legacyDue(row){
  const value=row.deadline||'';
  const date=row.summary==='조직의 설정을 검토하세요.'&&value.startsWith('메일에 적힌 날짜 ')?value.slice('메일에 적힌 날짜 '.length):
    /^(?:\d+월 \d+일 수신 기준 )?(오늘|금일|내일|모레|수신 당일|\d+월\s*\d+일|20\d\d[-./]\d+[-./]\d+)(?:\s|$)/.exec(value)?.[1];
  return calendar(date,row.date);
}
function identifier(state,source,kind){
  const original=source?.sourceId||source?.graphId;
  if(!original)return null;
  const seed=[state.member,state.department,state.key,source.provider,original,kind];
  const hex=createHash('sha256').update(JSON.stringify(seed)).digest('hex');
  return [hex.slice(0,8),hex.slice(8,12),'8'+hex.slice(13,16),'a'+hex.slice(17,20),hex.slice(20,32)].join('-');
}
const sourceOf=({provider,sourceId,graphId,webLink})=>({provider,sourceId,graphId,webLink});
function advice(row,hide=false){
  if(hide)return {};
  const {suggestion,sales,client,chase}=row;
  return {...(suggestion?{suggestion}:{}),...(sales?{sales,client}:{}),...(chase?{chase:true}:{})};
}
// Shared by incoming and outgoing jobs. Accept exactly one mailbox before
// interpreting any display text. Never choose a representative from a list.
function singleParty(raw){
  if(typeof raw!=='string'||raw.length>=1000||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(raw))return '';
  const value=raw.trim();
  const mailbox=/^(?:(?:"([^"\\<>]*)"|([^"<>,;:@\\()]*))\s*)?<([^<>\s]+)>$/u.exec(value);
  const addr=mailbox?mailbox[3]:value;
  const match=/^([^\s@<>"(),;:\[\]\\]+)@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+$/u.exec(addr);
  if(!match||addr.length>254)return '';
  const name=(mailbox?.[1]||mailbox?.[2]||'').trim();
  // The provider normally returns a decoded display name. Never put an
  // undecoded header or a display name containing an address in the job.
  if(name&&name.length<=70&&!/[@\uFF20]|=\?/u.test(name))return name;
  const local=Array.from(match[1]);
  return local.slice(0,local.length<=3?1:3).join('')+'…';
}
function partyOf(row){
  return singleParty(row.folder==='sent'?row.to:row.from);
}
function join(state,items,captured,add){
  if(add&&captured){
    for(const item of state.work)if(item.chase)item.stale=true;
    const withdrawn=new Set((captured.closed||[]).map(({row,kind})=>identifier(state,row,kind)));
    state.work=state.work.filter(item=>{
      if(!withdrawn.has(item.id)||item.done)return true;
      if(item.kind==='후속 연락'||item.kind==='영업 검토')return false;
      delete item.suggestion;
      item.replied=true;
      return true;
    });
  }
  const index=new Map(state.work.map(w=>[w.id,w]));
  for(const item of items){
    if(trial(item.subject))continue;
    // 구판은 다른 원문에서 가져온 '직접 처리'를 대표 행의 맨 뒤에 붙였다.
    // 직접 요청이 본문에 있으면 항상 '직접 처리'가 먼저다. 원문이 없는 꼬리표는
    // 엉뚱한 메일로 이관하지 않고 새 일반 보고에서 실제 원문을 확인한 뒤 추가한다.
    const primary=labels(item).find(s=>s!=='긴급');
    const legacy=kinds.filter(k=>labels(item).includes(k)&&(k!=='직접 처리'||primary===k));
    const mixed=primary!=='직접 처리'&&labels(item).includes('직접 처리');
    const parts=captured?.get(item.id)??legacy.map(kind=>({
      row:item,kind,due:mixed?'':legacyDue(item),label:mixed?'':item.deadline,pending:item.status==='판단 보류'
    }));
    item.links=[];
    for(const part of parts){
      const {row,kind,due,label,pending}=part;
      const source=sourceOf(row.source||row);
      const id=identifier(state,source,kind);
      if(!id||trial(row.subject))continue;
      item.links.push({kind,id});
      const existing=index.get(id);
      if(!add||pending)continue;
      if(existing){
        if(captured)existing.party=partyOf(row);
        if(!existing.done&&captured){
          if(existing.manual)existing.originalDue=due||'';
          else if(existing.due!==due){existing.due=due;delete existing.reminded;}
          existing.label=label||'';
          delete existing.stale;
          delete existing.replied;
          for(const k of ['suggestion','sales','client','chase'])delete existing[k];
          Object.assign(existing,advice(part));
        }
        continue;
      }
      const task={id,kind,source,party:partyOf(row),subject:(row.subject||'제목 없음').slice(0,320),date:row.date,
        canOpen:!!row.canOpen,due,label:label||'',done:false,...advice(part)};
      const entry=state.classifications?.find(c=>c.transfer?.kind===kind&&
        c.key===require('./office-mail-progress.cjs').reference(source));
      if(entry){
        const dates=entry.transfer;
        if(dates.due){
          task.originalDue=due||'';task.manual=true;task.due=dates.due;
          if(dates.reminded)task.reminded=dates.reminded;
        }
        if(dates.wake)task.wake=dates.wake;
        if(dates.woken)task.woken=dates.woken;
        delete entry.transfer;
      }
      state.work.push(task);
      index.set(id,task);
    }
  }
}
function restore(state,defaultPeriod){
  if(!Array.isArray(state.work)){
    state.work=[];
    const r=state.report;
    if(r)join(state,r.items,null,r.title==='메일 보고'&&r.period===defaultPeriod&&!!r.originals);
  }
  return state;
}
function update(state,report,captured,regular){
  join(state,report.items,captured,regular&&!!report.originals);
  // Proposals are transient, scoped to one original and a single later message.
  // An incomplete refresh or a new message must not leave old evidence visible.
  for(const item of state.work)delete item.proposal;
  if(regular&&report.originals&&!report.partial&&report.originals.read===report.originals.total){
    const tasks=new Map(state.work.map(t=>[t.id,t]));
    for(const hit of captured?.solved||[]){
      const task=tasks.get(identifier(state,hit.row,hit.kind));
      if(!task||task.done||task.dismissed===hit.proof||trial(task.subject))continue;
      task.party=partyOf(hit.row);
      task.proposal={proof:hit.proof,at:hit.at,sent:hit.sent,token:require('node:crypto').randomUUID()};
    }
  }
  state.report=report;
}
function setDone(state,id,done){
  const task=state.work.find(t=>t.id===id);
  if(!task)throw fail('MAIL_NOT_FOUND');
  task.done=done;
  if(task.proposal)task.dismissed=task.proposal.proof;
  delete task.proposal;
}
function dayValid(day){
  return typeof day==='string'&&/^20\d\d-\d\d-\d\d$/.test(day)&&Number.isFinite(Date.parse(day))&&
    new Date(day).toISOString().slice(0,10)===day;
}
function plan(state,{id,field,date,token},at){
  const task=state.work.find(t=>t.id===id&&!t.done);
  if(!task||trial(task.subject))throw fail('MAIL_NOT_FOUND');
  if(token){
    if(!task.proposal||task.proposal.token!==token)throw fail('MAIL_NOT_FOUND');
    task.dismissed=task.proposal.proof;
    delete task.proposal;
    return;
  }
  if(date!==''&&!dayValid(date))throw fail('VALUE');
  if(field==='wake'){
    if(date&&date<=local(new Date(at)))throw fail('VALUE');
    if(date)task.wake=date;else delete task.wake;
    delete task.woken;
    return;
  }
  if(field!=='due')throw fail('VALUE');
  if(date){
    if(!task.manual)task.originalDue=task.due||'';
    task.manual=true;
  }else if(!task.manual)return;
  const due=date||task.originalDue||'';
  if(task.due!==due)delete task.reminded;
  task.due=due;
  if(!date){delete task.manual;delete task.originalDue;}
}
function agenda(followups,at){
  const day=local(new Date(at));
  const order=t=>t.remaining===0?0:t.remaining<0?1:t.planning?.wake&&t.planning.wake<=day?2:
    t.remaining!=null&&t.remaining<=3?3:t.kind==='답장 필요'?4:t.kind==='직접 처리'?5:6;
  const pending=followups.filter(t=>!t.done&&(!t.planning?.wake||t.planning.wake<=day||t.remaining!=null&&t.remaining<=0));
  pending.sort((a,b)=>order(a)-order(b));
  return {day,ids:[...new Set(pending.map(t=>t.id))]};
}
function project(state,at){
  const now=local(new Date(at));
  const index=new Map(state.work.map(t=>[t.id,t]));
  const complete=new Set(state.work.filter(t=>t.done).map(t=>t.id));
  const seen=new Set();
  const items=(state.report?.items||[]).map(item=>{
    const {id,provider,subject,date,party,canOpen,category,summary,reason,deadline}=item;
    const row={id,provider,subject,date,party,canOpen,category,summary,reason,deadline};
    if(item.correction&&state.report.weekScope&&!state.report.partial)row.correction=item.correction;
    if(item.attachmentReview)row.attachmentReview=true;
    if(trial(subject))return {...row,status:'시험 메일',tags:[],summary:'솔리오 시험 메일입니다.',reason:'실제 업무에서 제외했습니다.',deadline:''};
    const links=item.links||[];
    const adjusted=links.map(l=>index.get(l.id)).filter(t=>t?.manual&&!t.done);
    if(adjusted.length)row.deadline=[...new Set(links.map(l=>index.get(l.id)).filter(t=>t&&!t.done)
      .map(t=>t.manual?t.due:t.label||t.due).filter(Boolean))].join(' / ');
    for(const l of links)seen.add(l.id);
    const cleared=[...kinds,'영업 검토','후속 연락'].filter(k=>links.some(l=>l.kind===k)&&links.every(l=>l.kind!==k||complete.has(l.id)));
    if(!cleared.length)return {...row,...advice(item,item.status==='판단 보류'),status:item.status,...(item.tags?{tags:item.tags}:{})};
    const left=labels(item).filter(s=>!cleared.includes(s));
    const unsolved=links.filter(l=>!complete.has(l.id));
    const open=[...new Set([...left.filter(s=>kinds.includes(s)),...unsolved.filter(l=>l.kind==='영업 검토'||l.kind==='후속 연락').map(l=>l.kind)])];
    const [status='처리',...tags]=left.filter(s=>s!=='긴급'||open.length);
    const active=unsolved.filter(l=>open.includes(l.kind)).map(l=>index.get(l.id)).filter(Boolean);
    const remaining=active.map(t=>t.manual?t.due:t?.label||t?.due).find(Boolean);
    const other=links.some(l=>complete.has(l.id)&&index.get(l.id)?.label===deadline);
    const same=active.filter(t=>t.source.provider===item.source?.provider&&
      (t.source.sourceId||t.source.graphId)===(item.source?.sourceId||item.source?.graphId));
    const remainingAdvice=same.find(t=>t.suggestion)||same.find(t=>t.sales);
    return {...row,...advice(remainingAdvice||{},!remainingAdvice||status==='판단 보류'),status,tags,deadline:open.length?(remaining||(!other?deadline:'')):'',summary:open.length?'남은 일은 '+open.join(', ')+'입니다.':'치프 할 일을 완료로 표시했습니다.',
      reason:status==='판단 보류'?reason:'완료한 일에서 다시 열 수 있습니다.'};
  });
  const followups=state.work.map(task=>{
    const {id,kind,source,subject,date,canOpen,due,label,done,stale,replied}=task;
    const remaining=due?days(due,now):null;
    const stage=done?'':remaining<0?'기한 지남':stages.get(remaining)||'';
    const planning={due:due||'',manual:!!task.manual,original:task.originalDue||'',wake:task.wake||'',today:now};
    const p=task.proposal;
    const completion=p?{reason:p.sent?'이 요청에 직접 보낸 답장에서 처리 근거를 찾았습니다.':'요청자가 같은 메일에 해결됐다고 회신했습니다.',
      at:p.at,token:p.token}:null;
    return {id,kind,...(done?{}:{planning,...(completion?{completion}:{})}),...(done?{}:{...advice(task),...(stale||replied||!seen.has(id)?{suggestion:''}:{})}),status:done?'완료한 일':'치프 할 일',done,carried:!seen.has(id),tags:[],subject,date,provider:source.provider,
      category:kind,party:task.party||'원문에서 확인',summary:done?'완료한 일입니다.':stale?'최근 답장 여부를 확인할 수 없습니다. 원문을 확인하세요.':replied?'이후 발신이 있습니다. 처리 결과를 확인하세요.':kind==='후속 연락'?'다른 대화로 회신이 왔는지 먼저 확인하세요.':kind==='영업 검토'?'제안 내용을 검토하고 회신할지 결정하세요.':kind==='답장 필요'?'메일로 답변을 보내세요.':'메일에 안내된 조치를 확인하세요.',
      deadline:[due||label,stage].filter(Boolean).join(' '),
      reason:done?'다시 처리하려면 완료를 취소하세요.':'원문을 확인하고 일을 마치면 완료로 표시하세요.',
      canOpen,canDraft:false,remaining};
  }).sort((a,b)=>(a.remaining??Infinity)-(b.remaining??Infinity)||Date.parse(b.date)-Date.parse(a.date));
  return {items,followups};
}
function counts(state,at){
  const now=local(new Date(at));
  const open=state.work.filter(t=>!t.done);
  const dates=open.filter(t=>t.due).map(t=>days(t.due,now));
  return {open:open.length,due:dates.filter(n=>n>=0&&n<=3).length,overdue:dates.filter(n=>n<0).length};
}
function reminders(state,at){
  const now=local(new Date(at));
  const alerts={today:0,tomorrow:0,three:0};
  for(const task of state.work){
    if(!task.done&&task.wake&&task.wake<=now&&task.woken!==task.wake){
      alerts.wake=(alerts.wake||0)+1;
      task.woken=task.wake;
    }
    if(task.done||!task.due||task.reminded===now)continue;
    const n=days(task.due,now);
    if(!stages.has(n))continue;
    alerts[n===0?'today':n===1?'tomorrow':'three']++;
    task.reminded=now;
  }
  return Object.values(alerts).some(Boolean)?alerts:null;
}
module.exports={identifier,trial,calendar,restore,update,setDone,project,counts,reminders,plan,agenda,dayValid};
