// 같은 약속을 다시 보냈을 때와 자료 준비 중에 약속이 바뀌었을 때의 인메모리 실험.
// 권한 확인을 마친 가상의 PC 한 대만 가정한다. 계정 관리, 영구 저장과 전송을 하지 않는다.
import {options, transcript, workday, trip, followUp} from './한주.mjs';
import {project} from './가상자료.mjs';

function plan(day,time,input,previous=[]) {
  return [['상담',-4],['견적',-2],['검토',-1],['출발',0],['후속',1]].map(([kind,offset])=>{
    const old=previous.find(r=>r.kind===kind);
    const kept=old?.draft?{draft:old.draft}:{};
    const date=workday(day,offset,input.closed);
    const when=kind==='출발'?trip(time,input.before,0,false):null;
    const status=old?.draft?'다시 검토':kind==='후속'?'결과 대기':'예정';
    return {kind,date,when,status,...kept};
  });
}

export function lab() {
  const journal=new Map();
  const records=new Map();
  // 구획마다 한 건을 시험한다. 매 실험은 새 객체에서 시작한다.
  const storeKey=s=>JSON.stringify([s.member,s.compartment,s.epoch]);
  const read=s=>structuredClone(records.get(storeKey(s)) || {rev:0,status:'empty',tasks:[]});
  function apply(scope,key,revision,op,details) {
    const id=storeKey(scope), replay=JSON.stringify([id,key]);
    const signature=JSON.stringify([revision,op,details]);
    const prev=journal.get(replay);
    if(prev) return prev.signature===signature?{result:'replay',rev:prev.rev}:{result:'key-conflict'};
    const before=read(scope);
    if(before.rev!==revision)return {result:'stale'};
    const after={...before,rev:revision+1};
    if(op==='confirm'||op==='move'){
      if((op==='confirm' && before.status!=='empty') || (op==='move' && before.status!=='fixed'))return {result:'invalid'};
      if(details.approved!==true || details.fresh!==true || !options(details.source).includes(details.time))return {result:'check'};
      const date=transcript(details.source).date;
      Object.assign(after,{date,time:details.time,status:'fixed',
        tasks:plan(date,details.time,details.source,before.tasks)});
    } else if(before.status!=='fixed')return {result:'invalid'};
    else if(op==='cancel' && details.approved===true) {
      after.status='cancelled';
      after.tasks=before.tasks.map(t=>({...t,status:'중지'}));
    } else if(op==='draft') {
      const i=after.tasks.findIndex(t=>t.kind===details.kind);
      if(i<0 || i>=3 || !details.draft || details.fresh!==true ||
          after.tasks.slice(0,i).some(t=>t.status!=='확인'))return {result:'check'};
      after.tasks[i]={...after.tasks[i],draft:details.draft,status:'검토 대기'};
    } else if(op==='review' && details.approved===true) {
      const i=after.tasks.findIndex(t=>t.kind===details.kind && t.draft);
      if(i<0 || i>=3 || after.tasks.slice(0,i).some(t=>t.status!=='확인'))return {result:'check'};
      after.tasks[i].status='확인';
    } else if(op==='outcome') {
      const draft=followUp(details,project);
      after.tasks=after.tasks.map(t=>{
        if(t.kind==='후속')return {kind:t.kind,date:t.date,when:null,...(draft?
          {draft,status:'검토 대기'}:{status:details.outcome==='declined'?'중지':'연락 보류'})};
        return {...t,status:t.status==='확인'?t.status:'종료'};
      });
      after.status='finished';
    } else return {result:'invalid'};
    records.set(id,after);
    journal.set(replay,{signature,rev:after.rev});
    return {result:'saved',rev:after.rev};
  }
  return {apply,read};
}

// 연결을 바꿀 때마다 네트워크 응답과 동기화 위치가 함께 무효가 되는지 검사한다.
export function calendarMirror() {
  let generation=0, mode='off', snapshot=null;
  return {
    connect(next) {mode=next; snapshot=null; return ++generation;},
    commit(ticket,source,pages) {
      if(ticket!==generation || mode!=='write' || source!=='secondary' || !pages.length) return false;
      if(pages.some(p=>p.error===410)){snapshot=null;return false;}
      if(pages.at(-1).more || !pages.at(-1).token || pages[0].request) return false;
      const all=[];
      for(let i=0;i<pages.length;i++){
        const p=pages[i];
        if(p.error || !Array.isArray(p.items) || (i && (!pages[i-1].more || p.request!==pages[i-1].more)))return false;
        all.push(...p.items);
      }
      snapshot=structuredClone({items:all,token:pages.at(-1).token});
      return true;
    },
    read:()=>structuredClone(snapshot)
  };
}

// 단일 PC에서 두 거래가 같은 시각의 오래된 후보를 각각 선택하는 경우를 재현한다.
// now는 가상 단조 시계다. 조회한 점유는 저장 직전에 호출자가 다시 제공한다.
export function holds() {
  const held=new Map();
  return function reserve(id, fresh, time, now, until) {
    if(!id || !Number.isFinite(now) || !Number.isFinite(until) || now>=until || !fresh ||
        !Array.isArray(fresh.busy) || !options(fresh).includes(time))return false;
    const date=transcript(fresh).date;
    const [hour,min]=time.split(':').map(Number);
    const starts=hour*60+min;
    const from=starts-fresh.before, to=starts+fresh.minutes+fresh.after;
    for(const [key,item] of held){
      if(item.until<=now){held.delete(key);continue;}
      if(key!==id && date===item.date && item.from<to && from<item.to)return false;
    }
    held.set(id,{date,from,to,until});
    return true;
  };
}

// 전용 달력에 내보낸 뒤 로컬 취소, 복원과 재시도를 검증하기 위한 결정표.
export function restoreExport({approved,ownerMatches,epochMatches,knownId,remoteState}) {
  if(approved!==true || ownerMatches!==true || epochMatches!==true || !knownId)return 'hold';
  if(remoteState==='same')return 'update-existing';
  if(remoteState==='confirmed-deleted')return 'new-id';
  return 'hold';
}
