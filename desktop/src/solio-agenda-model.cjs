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
const clock=(ms,zone)=>{const [h,m]=at(ms,zone).split(':').map(Number);return (h<12?'오전 ':'오후 ')+(h%12||12)+'시'+(m?' '+m+'분':'');};
function when(ms,now,zone){
  const days=Math.round((Date.parse(dayKey(ms,zone))-Date.parse(dayKey(now,zone)))/DAY);
  return ({'-2':'그저께','-1':'어제',0:'오늘',1:'내일',2:'모레'}[days]??new Intl.DateTimeFormat('ko-KR',{timeZone:zone,month:'long',day:'numeric',weekday:'long'}).format(ms))+' '+clock(ms,zone);
}
/* 저녁달은 치과와 배달, 발주, 입금까지 같은 일정에 적는다(2026-12-26). 상담 준비를 붙이고 끝난 뒤를 묻는 것은 만나서 이야기하는 약속과 준비 메모를 적어 둔 약속뿐이다.
   이름이 만나는 말(TALK)로 끝나거나, 그 뒤가 함께 할 일과 차례, 만나는 이, 자리(STILL)일 때다. 「회의 자료」, 「상담료 입금」처럼 다른 말이 붙으면 심부름으로 본다. 모르는 말이면 견적 준비를 붙이지 않고 약속만 세운다.
   「안과 상담」처럼 진료를 받으러 가는 이름(CARE)도 아니다. 「다온치과 견적 상담」은 거래(DEAL)라서 맞다 */
const TALK=/미팅|(?<![교학국협총호창녀람악])회의|상담|면담|협의|간담회|컨설팅|인터뷰/g;
const CARE=/병원|(?<![구시군도회])의원|치과|[내외]과(?![정제장목])|(?<![제방대현초보치도시])안과|이비인후과|산부인과|정신과|정신건강|신경과|피부과|소아과|청소년과|의학과|비뇨|재활의학|주치의|한방|보건소|클리닉|검진|진료|수술|시술|입원|임플란트|라식|라섹/;
const DEAL=/견적|제안|계약|거래|납품|입점|광고|홍보|공급|단가|제휴|협력/;
const MEET=/만나|만남|뵙/,FIRM=/대표|사장|실장|팀장|부장|과장|차장|대리(?![점운기])|이사님|원장|점장|소장|국장|담당|거래처|업체|고객|손님|바이어|세무사|법무사|변호사|노무사|회계사|중개사|설계사|건축사|매니저|투자사?|상점|상사|회사/;
const STILL=new RegExp('^(?:[\\s.!~]*$|\\s*(?:겸|및|후(?![가-힣])|[-–,·:;&+/|\\]])|(?:과|와|하고|이랑)\\s|\\s*(?:예약|약속|일정|예정|참석|진행|있음|하기|가기|건|\\d+ ?(?:차|건|시간?|명|분|팀|층)?)\\s*$|\\s.*(?:'+FIRM.source+'|님|씨|역|본사|사무실|매장|온라인|줌)\\s*$)');
/* 그 이름에서 만나는 일을 부르는 말. 만나서 이야기하는 약속이 아니면 빈 글이다 */
function talkOf(title){
  const t=title.replace(/\([^)]*\)/g,' ').trim(),m=[...t.matchAll(TALK)].at(-1);
  if(!m)return MEET.test(t)&&FIRM.test(t)?'미팅':'';
  if(!STILL.test(t.slice(m.index+m[0].length)))return '';
  return /상담|면담/.test(m[0])&&CARE.test(t)&&!DEAL.test(t)?'':m[0];
}
const talks=e=>!!e.notes||!!talkOf(e.title);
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
  const day=new Intl.DateTimeFormat('ko-KR',{timeZone:e.zone,month:'long',day:'numeric'}).format(e.start);
  return '안녕하세요. '+day+' '+(talkOf(e.title)||'미팅')+'에서 요청하신 자료를 전달드립니다. 살펴보시고 추가로 필요한 내용이 있으면 알려 주세요. 감사합니다.';
}
function view(e,company){
  const {copy,history,...dto}=e;
  return {...dto,draft:company?draft(e):'',...(company&&copy?{remoteStart:copy.start,remoteEnd:copy.end}:{})};
}
/* 「오늘」에 세울 줄. 오늘 약속(go)은 한 줄에 모으고 뒤의 약속은 then에 싣는다. 준비(prep), 결과(result), 답장 초안(reply), 캘린더(sync)처럼 따로 할 일은 약속마다 하나씩 뒤에 선다 */
const LEFT={brief:'상담 내용을 정리해 두면 됩니다.',quote:'제안과 견적을 준비해 두면 됩니다.',review:'자료와 장소를 확인해 두면 됩니다.'};
function summary(data,now,zone,company){
  const today=dayKey(now,zone),current=data.events.filter(e=>!e.cancelled);
  const sameDay=t=>dayKey(t,zone)===today,on=e=>e.end>now&&!e.declined&&e.result!=='completed';
  const step=e=>e.start>now?e.steps.find(s=>!s.done&&(!s.start||s.start<=now||sameDay(s.start))):null;
  // 자정을 넘기는 약속도 두 시간 안이면 오늘 약속에 넣는다
  const ahead=current.filter(e=>on(e)&&(sameDay(e.start)||e.start-now<2*60*MINUTE)).sort((a,b)=>a.start-b.start);
  // 이미 시작한 약속이 곧 올 약속을 가리지 않는다
  const up=ahead.filter(e=>e.start>now),go=up[0]??ahead[0];
  const rest=[],add=(e,kind,at,detail,urgent,more)=>rest.push({id:e.id,kind,title:e.title,start:e.start,at,detail,urgent,...more});
  if(company)for(const e of data.events)if(e.cancelled&&e.copy)add(e,'sync',now,'Google 캘린더에서 사본을 유지할지 확인하세요.',false,{title:'취소한 약속의 Google 사본 확인'});
  for(const e of current){
    if(e.sync==='conflict')add(e,'sync',now,'사본과 원래 일정을 대조하세요.',true,{title:'Google 캘린더와 시간이 다릅니다'});
    else if(e.sync==='pending'||e.sync==='error')add(e,'sync',now,'외부 변경이 반영되었는지 확인하세요.',true,{title:'캘린더 사본 확인 필요'});
    if(e.end<=now){
      // 사흘이 지나도 답이 없으면 더 묻지 않는다. 결과는 일정에서 언제든 적을 수 있다
      if(company&&e.result==='pending'&&talks(e)&&now-e.end<3*DAY)add(e,'result',e.end,when(e.start,now,zone)+' 약속이었습니다. 어떻게 끝났나요?',false);
      if(company&&draft(e))add(e,'reply',e.end,'보내기로 한 자료가 있습니다. 함께 보낼 글은 써 두었습니다.',true,{draft:draft(e)});
      continue;
    }
    const s=on(e)&&e!==go?step(e):null;
    if(s)add(e,'prep',s.start??now,when(e.start,now,zone)+' 약속입니다. '+(s.start&&!sameDay(e.start)?'오늘 ':'그 전에 ')+LEFT[s.key],false,{step:s.key});
  }
  rest.sort((a,b)=>Number(b.urgent)-Number(a.urgent)||b.at<=now&&a.at<=now&&b.at-a.at||a.at-b.at);
  const rows=[...rest];
  if(go){
    const {id,title,start,before}=go,leave=interval(go).start,s=step(go);
    rows.unshift({id,kind:'go',title,start,at:start,...(before?{leave}:{}),urgent:leave<=now+30*MINUTE,then:up.slice(1).map(({title,start})=>({title,start})),
      detail:(start<=now?clock(start,zone)+'에 시작했습니다.':when(start,now,zone)+'입니다.')+(before&&leave>now?' '+clock(leave,zone)+'에 나서면 됩니다.':'')+(s?' 그 전에 '+LEFT[s.key]:'')});
  }
  const left=up.filter(e=>sameDay(e.start));
  const briefing=(left.length?'오늘 남은 약속은 '+left.length+'건이고, 다음은 '+clock(left[0].start,zone)+' '+left[0].title+'입니다.':'오늘 남은 약속은 없습니다.')
    +(rest[0]?'\n'+rest[0].title+', '+rest[0].detail:'');
  // 셋까지만 세우는 것은 화면이 한다. 여기서 자르면 오늘은 넘긴 줄이 자리를 차지해 뒤의 일이 서지 못한다
  return {briefing,row:rows[0]??null,rows:rows.slice(0,12)};
}
function due(data,now,zone,company){
  const cfg=data.settings,clock=at(now,zone),day=dayKey(now,zone);
  const quiet=cfg.quietStart<cfg.quietEnd?clock>=cfg.quietStart&&clock<cfg.quietEnd:
    cfg.quietStart!==cfg.quietEnd&&(clock>=cfg.quietStart||clock<cfg.quietEnd);
  if(!cfg.enabled||cfg.pausedUntil>now||quiet)return [];
  const out=[];
  function add(key,kind){if(!Object.hasOwn(data.attempts,key))out.push({key,kind});}
  for(const e of data.events){
    // 거절하셨거나 이미 마쳤다고 적은 약속은 울리지 않는다
    if(e.cancelled||e.declined||e.result==='completed'||e.sync==='conflict'||e.end<=now)continue;
    const leave=interval(e).start;
    if(now>=leave&&now<Math.min(e.before?e.start:e.end,leave+15*MINUTE))add('leave:'+e.id+':'+leave,e.before?'departure':'start');
    // 나설 시각을 적지 않은 약속은 시작할 때만 울리면 늦다. 30분 앞에 한 번 먼저 알린다
    if(!e.before&&now>=leave-30*MINUTE&&now<leave-15*MINUTE)add('soon:'+e.id+':'+leave,'soon');
    if(e.start>now)for(const s of e.steps){
      if(!s.done&&s.start&&now>=s.start&&now<s.end)add('task:'+e.id+':'+s.key+':'+s.start,'task');
    }
  }
  if(clock>=cfg.morning&&summary(data,now,zone,company).row)add('morning:'+day,'morning');
  return out;
}
module.exports={MINUTE,DAY,initial,preferences,fields,plain,interval,blocks,reflow,talks,tasks,summary,due,view,at};
