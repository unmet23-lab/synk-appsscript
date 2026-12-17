'use strict';
const {fail,CONTROL,hasSecret}=require('./solio-member-file.cjs');
const {dayKey}=require('./solio-agenda-clock.cjs');
const MINUTE=60000, DAY=1440*MINUTE;
const hhmm=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const validInt=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
function plain(v,max,required=false){
  if(typeof v!=='string'||v.length>max||CONTROL.test(v.replace(/[\n\r]/g,''))||hasSecret(v)||(required&&!v.trim()))throw fail('VALUE');
  return v.trim();
}
const initial=()=>({v:1,revision:0,events:[],attempts:{},settings:{
  morning:'09:00',enabled:true,preference:'am',quietStart:'22:00',quietEnd:'08:00',pausedUntil:0
}});
function preferences(v){
  if(!v||![v.morning,v.quietStart,v.quietEnd].every(t=>typeof t==='string'&&hhmm.test(t))||
     !['am','pm'].includes(v.preference)||typeof v.enabled!=='boolean'||!validInt(v.pausedUntil,0,8640000000000000))throw fail('VALUE');
  const {morning,enabled,preference,quietStart,quietEnd,pausedUntil}=v;
  return {morning,enabled,preference,quietStart,quietEnd,pausedUntil};
}
function fields(input,zone,now){
  const {start,minutes=60,before=0,after=0}=input;
  if(!validInt(start,0,now+3660*DAY)||!validInt(minutes,1,1440)||!validInt(before,0,360)||!validInt(after,0,360))throw fail('VALUE');
  if(start<=now)throw fail('PAST');
  const title=plain(input.title,128,true);
  if(/[\n\r]/.test(title))throw fail('VALUE');
  return {title,start,end:start+minutes*MINUTE,before,after,minutes,zone,notes:plain(input.notes??'',2000)};
}
function interval(event){
  return {start:event.start-event.before*MINUTE,end:event.end+event.after*MINUTE};
}
function blocks(events,skipId,includePrep=true){
  const busy=[];
  for(const e of events){
    if(!e.cancelled&&e.id!==skipId){
      busy.push(interval(e));
      if(includePrep)for(const s of e.steps)if(!s.done&&s.start!==null)busy.push({start:s.start,end:s.end});
    }
    const remote=e.copy;
    if(remote&&remote.start!=null&&e.id!==skipId)busy.push({start:remote.start,end:remote.end});
  }
  return busy;
}
// 준비 시간은 실제 약속을 막지 않는다. 겹친 미완료 작업만 같은 날 뒤로 옮긴다.
// 다른 칸의 제목이나 메모는 받지 않는다. 빈 시간이 없으면 시간 부족으로 남긴다.
function reflow(events,external,now){
  // 저장된 원래 배정과 화면에 보일 시간을 구분해, 약속 취소 뒤에도 처음부터 같은 결과를 낸다.
  for(const event of events)for(const s of event.steps){
    if(s.done)continue;
    if(!s.assigned&&s.start)s.assigned={start:s.start,end:s.end};
    if(s.assigned){s.start=s.assigned.start;s.end=s.assigned.end;}
    if(external===null){s.start=null;s.end=null;}
  }
  if(external===null)return;
  const fixed=[...blocks(events,undefined,false),...external];
  const overlaps=(items,a,b)=>items.some(p=>p.start<b&&p.end>a);
  const free=[],moves=[];
  for(const event of events){
    if(event.cancelled||event.start<=now)continue;
    for(const [i,step] of event.steps.entries()){
      if(step.done||!step.start)continue;
      if(overlaps(fixed,step.start,step.end))moves.push({event,i,step});
      else free.push(step);
    }
  }
  for(const {event,i,step} of moves.sort((a,b)=>a.step.start-b.step.start)){
    const until=event.steps.slice(i+1).find(s=>!s.done&&s.start)?.start??interval(event).start;
    const duration=step.end-step.start,day=dayKey(step.start,event.zone);
    let time=step.start+5*MINUTE;
    const bound=Math.min(until,step.start+DAY);
    step.start=null;step.end=null;
    for(;time+duration<=bound;time+=5*MINUTE){
      if(overlaps(fixed,time,time+duration)||overlaps(free,time,time+duration))continue;
      const a=at(time,event.zone),b=at(time+duration,event.zone);
      if(dayKey(time+duration,event.zone)!==day||a>='18:00'||b>'18:00')break;
      if(a<'09:00'||a<'13:00'&&b>'12:00')continue;
      step.start=time;step.end=time+duration;free.push(step);break;
    }
  }
}
function at(ms,zone){
  return new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(ms);
}
function tasks(event,slots,previous=[],context=''){
  const note=event.notes||'등록한 상담 메모가 없습니다. 필요한 자료와 상대가 확인한 조건을 먼저 적어 주세요.';
  const when=dayKey(event.start,event.zone)+' '+at(event.start,event.zone);
  const texts={
    brief:['상담 내용 정리',event.title+'\n'+note+(context?'\n사업계획서에서 확인한 내용\n'+context:'')],
    quote:['제안과 견적 준비',event.title+' 제안 검토본\n'+note+'\n가격표와 수량, 수정 범위, 납기를 대조하세요. 합의 전 금액은 견적에 넣지 마세요.'],
    review:['미팅 전 확인',when+' '+event.title+'\n'+(event.before?'출발 '+at(interval(event).start,event.zone)+'\n':'')+'자료 사용 승인과 견적 조건, 참석 장소를 확인하세요.']
  };
  return slots.map(({key,start,end})=>{
    const [label,body]=texts[key];
    return {key,start,end,label,body,done:previous.some(s=>s.key===key&&s.done)};
  });
}
function draft(e){
  if(e.cancelled||e.declined||e.result!=='requested'||e.sync==='conflict')return '';
  return '안녕하세요. '+dayKey(e.start,e.zone)+' 미팅에서 요청하신 자료를 전달드립니다. 살펴보시고 추가로 필요한 내용이 있으면 알려 주세요. 감사합니다.';
}
function view(e,company){
  const {copy,history,...dto}=e;
  return {...dto,draft:company?draft(e):'',...(company&&copy?{remoteStart:copy.start,remoteEnd:copy.end}:{})};
}
function summary(data,now,zone,company){
  const today=dayKey(now,zone),current=data.events.filter(e=>!e.cancelled);
  const sameDay=t=>dayKey(t,zone)===today;
  const meetings=current.filter(e=>sameDay(e.start)&&e.end>now).sort((a,b)=>a.start-b.start);
  const pending=company?data.events.filter(e=>e.cancelled&&e.copy).map(e=>({
    id:e.id,at:now,title:'취소한 약속의 Google 사본 확인',detail:'Google 캘린더에서 사본을 유지할지 확인하세요.',urgent:false
  })):[];
  for(const e of current){
    if(e.sync==='conflict')pending.push({id:e.id,at:now,title:'Google 캘린더와 시간이 다릅니다',detail:'사본과 원래 일정을 대조하세요.',urgent:true});
    else if(e.sync==='pending'||e.sync==='error')pending.push({id:e.id,at:now,title:'캘린더 사본 확인 필요',detail:'외부 변경이 반영되었는지 확인하세요.',urgent:true});
    if(e.end<=now){
      if(company&&e.result==='pending')pending.push({id:e.id,at:e.end,title:e.title,detail:'미팅이 어떻게 끝났나요?',urgent:false});
      if(company&&draft(e))pending.push({id:e.id,at:e.end,title:e.title,detail:'요청받은 자료와 답장 초안을 검토하세요.',urgent:true});
      continue;
    }
    if(sameDay(e.start)||e.start-now<2*60*MINUTE){
      const leave=interval(e).start;
      pending.push({id:e.id,at:leave,title:e.title,detail:at(e.start,zone)+' 시작'+(e.before?', '+at(leave,zone)+' 출발':''),urgent:leave<=now+30*MINUTE});
    }
    if(e.start>now)for(const s of e.steps)if(!s.done&&(!s.start||s.start<=now||sameDay(s.start))){
      pending.push({id:e.id,at:s.start??now,title:e.title,detail:s.label+(s.start?' '+dayKey(s.start,zone)+' '+at(s.start,zone):' 시간 부족'),urgent:!s.start||s.start<=now});
    }
  }
  pending.sort((a,b)=>Number(b.urgent)-Number(a.urgent)||b.at<=now&&a.at<=now&&b.at-a.at||a.at-b.at);
  const first=pending[0], next=meetings[0];
  const briefing='오늘 남은 약속 '+meetings.length+'건'+(next?'  '+at(next.start,zone)+' '+next.title:'')+(first?'\n먼저 확인할 일  '+first.detail:'');
  const row=first?{...first,detail:first.detail+(pending.length>1?' 외 '+(pending.length-1)+'건':'')}:null;
  return {briefing,row};
}
function due(data,now,zone,company){
  const cfg=data.settings,clock=at(now,zone),day=dayKey(now,zone);
  const quiet=cfg.quietStart<cfg.quietEnd?clock>=cfg.quietStart&&clock<cfg.quietEnd:
    cfg.quietStart!==cfg.quietEnd&&(clock>=cfg.quietStart||clock<cfg.quietEnd);
  if(!cfg.enabled||cfg.pausedUntil>now||quiet)return [];
  const out=[];
  function add(key,kind){if(!Object.hasOwn(data.attempts,key))out.push({key,kind});}
  for(const e of data.events){
    if(e.cancelled||e.sync==='conflict'||e.end<=now)continue;
    const leave=interval(e).start;
    if(now>=leave&&now<Math.min(e.before?e.start:e.end,leave+15*MINUTE))add('leave:'+e.id+':'+leave,e.before?'departure':'start');
    if(e.start>now)for(const s of e.steps){
      if(!s.done&&s.start&&now>=s.start&&now<s.end)add('task:'+e.id+':'+s.key+':'+s.start,'task');
    }
  }
  if(clock>=cfg.morning&&summary(data,now,zone,company).row)add('morning:'+day,'morning');
  return out;
}
module.exports={MINUTE,DAY,initial,preferences,fields,plain,interval,blocks,reflow,tasks,summary,due,view,at};
