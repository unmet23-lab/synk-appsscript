// 「내 4급」 호스트 함수(학교 화면이 부르는 저장, 옮기기, 지우기). world-school-entry.mjs가 잇고 꼴은 experiences/school-front/HOST.md 「내 4급」 절.
// 저장소, 진도 기록, 주인, 보내기는 모두 인자로 받는다. 계정 쓰기가 불러오는 중이나 충돌로 막히면 그 안내를 그대로 돌려주고 썼다고 말하지 않는다.
import {readGuestKeep4,writeGuestKeep4,clearGuestAnnounced,clearGuestRecords,emptyGuestAfterImport,announcedPatch,plannedPatch,clearPlannedPatch,needDatesPatch,
 keep4MoveDecision,deviceMovePatch,guestImportPatch,clearDeviceAnnounced,deviceAnnouncedOf,dropStalePlanned,normalizeKeep4Room,emptyKeep4Room,clearRecordsPatch,KEEP4_TYPO_DAYS,pickCheckRound,finishCheckRound} from './keep4-core.mjs';
import {kstToday,cleanNeedDates} from '../../school-front/keep4-plan.mjs';
import {keepInput} from '../../school-front/school-topik4.mjs';

/**
 * 진도 기록의 상태 → 'loading' | 'ready' | 'conflict' | 'unreadable'. 손님은 늘 'ready'.
 * loading: 생활 세션이 기록을 세우는 중인가(life.loading). 창으로 돌아와 다시 읽는 몇 초 동안 progress가 비는 것은 읽지 못한 것이 아니다.
 * 계정 통로에 묶이지 않은 기록(계정 진도를 불러오지 못해 이 기기의 기록으로 이어 가는 동안, scoped가 참이 아님)은 계정 칸이 아니다.
 * 준비됨으로 보면 이미 발표일이 있는 학생에게 다시 묻고 새 날짜가 이 기기에만 남으므로, 묻지도 쓰지도 옮기지도 않는다.
 */
export function keep4ReadState(progress,who,{loading=false}={}){
 if(who==='guest')return 'ready';
 if(!progress)return loading?'loading':'unreadable';
 let s=null;try{s=progress.status?.();}catch{return 'unreadable';}
 const phase=s?.phase||'';
 if(phase==='loading')return 'loading';
 if(phase==='conflict'||s?.rejected)return 'conflict';
 if(phase==='unreadable'||phase==='stopped'||s?.scoped!==true)return 'unreadable';
 return 'ready';
}
const failOf=error=>({ok:false,error:true,code:error?.code||'KEEP4_SAVE_FAILED',message:error?.message||''});

export function createKeep4Host({storage=globalThis.localStorage,progress=()=>null,loading=()=>false,owner=()=>'guest',now=()=>Date.now(),uuid=()=>crypto.randomUUID(),send=()=>{}}={}){
 const today=()=>kstToday(now());
 const readOf=who=>keep4ReadState(progress(),who,{loading:loading()===true});
 let last=null;   // 마지막으로 준비됨이던 스냅숏 {who, snap}. 같은 학생의 기록을 다시 읽는 동안만 쓴다.
 function room(who=owner()){
  if(who==='guest')return readGuestKeep4(storage,{now:now(),uuid}).room;
  const p=progress();try{return p?.keep4Room?.()??emptyKeep4Room();}catch{return null;}
 }
 // 계정 또는 손님 칸에 patch를 쓴다. 다른 주기의 고른 회차는 쓴 뒤의 칸으로 보고 함께 지운다(만들 것 3, 손님과 계정 같은 규칙).
 function write(who,patch){
  if(!patch)return {ok:true};
  if(who==='guest'){const {room:r}=readGuestKeep4(storage,{now:now(),uuid});const next={...r,...patch};return writeGuestKeep4(storage,{...next,...(dropStalePlanned(next)||{})});}
  const p=progress();if(!p?.setKeep4Room)return {ok:false,error:true,code:'LIFE_PROGRESS_UNREADABLE'};
  const stale=dropStalePlanned({...(room(who)||{}),...patch});
  // 이 기기에 남기지 못한 쓰기(저장 공간이 참)는 setKeep4Room이 던지고 칸은 쓰기 전 그대로다. 그래서 같은 값으로 다시 눌러도
  // 처음과 같은 길(새 주기와 행동, 옮긴 사본 비우기)을 지난다. 남지 않은 것을 썼다고 말하지 않는다.
  try{const out=p.setKeep4Room({...patch,...(stale||{})});void Promise.resolve(p.flush?.()).catch(()=>{});return {ok:true,room:out.keep4Room};}catch(error){return failOf(error);}
 }
 const ready=who=>readOf(who)==='ready';
 const notReady=who=>({ok:false,error:true,code:'KEEP4_NOT_READY',readState:readOf(who)});
 /**
  * 스냅숏: {readState, room(준비됨일 때만), ask(물음 또는 null), today}. 준비됨 전에는 room과 ask를 싣지 않는다.
  * 한 번 준비됨이던 학생의 기록을 다시 읽는 동안에는 직전 스냅숏을 그대로 준다 — 성적표를 보러 나갔다 돌아온 학생의 홈 칸과 적던 날짜가
  * 몇 초 동안 사라졌다 돌아오지 않게. 그동안 쓰는 함수는 모두 막혀 있다(notReady, readState 'loading').
  */
 function snapshot(){
  const who=owner(),readState=readOf(who);
  if(readState==='loading'&&last?.who===who)return {...last.snap,today:today()};
  // 충돌이나 읽지 못함을 지난 뒤의 「불러오는 중」에는 그 앞의 칸을 다시 보이지 않는다.
  if(readState!=='ready'){last=null;return {readState,room:null,ask:null,today:today()};}
  const r=room(who);if(!r){last=null;return {readState:'unreadable',room:null,ask:null,today:today()};}
  let ask=null;
  if(who!=='guest'){
   const d=keep4MoveDecision({readState,accountRoom:r,deviceAnnounced:deviceAnnouncedOf(storage,who),guestRoom:readGuestKeep4(storage,{now:now(),uuid}).room});
   if(d.kind==='askDevice')ask={kind:'device',device:d.device,account:d.account};
   else if(d.kind==='askGuest')ask={kind:'guest',date:d.date};
  }
  const snap={readState,room:r,ask,today:today()};last={who,snap};
  return snap;
 }
 /** 준비됨일 때 묻지 않고 하는 옮기기(이력 없는 계정의 기기 사본, 같은 날짜인 기기 사본 비우기). 셸이 스냅숏 전에 부른다. */
 function settle(){
  const who=owner();if(who==='guest'||!ready(who))return {ok:true,moved:false};
  const r=room(who);if(!r)return {ok:false,error:true};
  const d=keep4MoveDecision({readState:'ready',accountRoom:r,deviceAnnounced:deviceAnnouncedOf(storage,who),guestRoom:null});
  if(d.kind==='clearDevice'){clearDeviceAnnounced(storage,who);return {ok:true,moved:false};}   // 계정 칸은 남은 것만 보이므로(write) 같은 날짜면 기기 사본은 없어도 된다
  if(d.kind!=='moveDevice')return {ok:true,moved:false};
  const {patch}=deviceMovePatch(r,d.date,{now:now(),uuid,today:today()});
  const out=write(who,patch);if(!out.ok)return out;
  clearDeviceAnnounced(storage,who);return {ok:true,moved:true};
 }
 /**
  * 물음의 답. kind 'device': answer 'device'|'account'. kind 'guest': answer 'yes'|'no'.
  * seen: 화면이 물을 때 보인 날짜({device, account} 또는 {date}). 물음이 뜬 뒤 다른 탭이나 기기에서 칸이 바뀌었으면(이력이 생김, 날짜가 바뀜)
  * 쓰지도 비우지도 않고 {ok:true, stale:true}를 돌려준다. 화면은 다시 읽어 지금 칸으로 그리고, 아직 물을 일이면 새 날짜로 다시 묻는다.
  */
 function answer(kind,value,seen=null){
  const who=owner();if(who==='guest'||!ready(who))return notReady(who);
  if(kind==='device'&&!['device','account'].includes(value)||kind==='guest'&&!['yes','no'].includes(value)||!['device','guest'].includes(kind))return {ok:false,error:true};
  const r=room(who);if(!r)return {ok:false,error:true};
  const guest=readGuestKeep4(storage,{now:now(),uuid}).room;
  const d=keep4MoveDecision({readState:'ready',accountRoom:r,deviceAnnounced:deviceAnnouncedOf(storage,who),guestRoom:guest});
  const same=(a,b)=>(a||'')===(b||'');
  if(kind==='device'){
   if(d.kind!=='askDevice'||seen&&(!same(seen.device,d.device)||!same(seen.account,d.account)))return {ok:true,stale:true};
   if(value==='device'){const out=write(who,deviceMovePatch(r,d.device,{now:now(),uuid,today:today()}).patch);if(!out.ok)return out;}
   clearDeviceAnnounced(storage,who);return {ok:true};
  }
  if(d.kind!=='askGuest'||seen&&!same(seen.date,d.date))return {ok:true,stale:true};
  const out=write(who,guestImportPatch(guest,value,{now:now()}));if(!out.ok)return out;
  if(value==='yes')emptyGuestAfterImport(storage,{now:now()});
  return {ok:true};
 }
 /** 발표일 저장. date '' = 지우기. choice: 'auto'|'fix'|'new'|'resume'. 새 주기면 world_keep4_date(그리고 앞 성적이 유효하면 world_keep4_renew)를 보낸다. */
 let cleared=null;
 function saveAnnounced(date,{choice='auto',resumeCycleId=null}={}){
  const who=owner();if(!ready(who))return notReady(who);
  // 발표일은 2010-01-01부터 오늘까지만 받는다(만들 것 2). 화면이 거른 값만 오지만 호스트도 같은 검사를 해 잘못된 날짜와 행동을 보내지 않는다.
  if(date&&keepInput(date,today())!=='ok')return {ok:false,error:true,code:'KEEP4_BAD_DATE'};
  const r=room(who);if(!r)return {ok:false,error:true};
  // 방금 지운 날짜를 (7일 안의 차이로) 다시 적으면 앞 주기를 잇는다 — 같은 성적을 새 주기로 세지 않고 회차 배정도 끊기지 않는다.
  if(choice==='auto'&&!r.announced&&cleared?.who===who&&cleared.cycleId===r.cycleId&&date&&Math.abs(Date.parse(date)-Date.parse(cleared.date))<=KEEP4_TYPO_DAYS*86400000){choice='resume';resumeCycleId=cleared.cycleId;}
  let made;try{made=announcedPatch(r,date,{choice,resumeCycleId,now:now(),today:today(),uuid});}catch{return {ok:false,error:true};}
  const out=write(who,made.patch);if(!out.ok)return out;
  cleared=!date&&r.announced&&r.cycleId?{who,date:r.announced,cycleId:r.cycleId}:date?null:cleared;
  if(made.action)try{send(made.action);if(made.renew)send('world_keep4_renew');}catch{}
  return {ok:true,newCycle:made.newCycle};
 }
 function saveNeedDates(list){
  const who=owner();if(!ready(who))return notReady(who);
  return write(who,needDatesPatch(cleanNeedDates(list,today())));
 }
 /** 「이 회차로 준비하기」 row: keep4Plan의 회차 줄({round, exam, announce}). */
 function choosePlanned(row){
  const who=owner();if(!ready(who))return notReady(who);
  const r=room(who),had=r?.plannedRound;
  // 이 주기에서 이미 고른 그 회차면 다시 적지도 세지도 않는다(단추를 빠르게 두 번 누름).
  if(had&&row&&had.cycleId===r.cycleId&&had.round===row.round&&had.exam===row.exam&&had.announce===row.announce)return {ok:true};
  let patch;try{patch=plannedPatch(r,row,{now:now()});}catch{return {ok:false,error:true};}
  const out=write(who,patch);if(out.ok)try{send('world_keep4_plan');}catch{}
  return out;
 }
 function clearPlanned(reason){
  const who=owner();if(!ready(who))return notReady(who);
  let patch;try{patch=clearPlannedPatch(reason);}catch{return {ok:false,error:true};}
  return write(who,patch);
 }
 function get4(){try{send('world_keep4_get4');}catch{}return {ok:true};}
 /** 점검 자리(점검 틀 장이 쓴다). 「내 4급」에서 부를 때는 5화 다음 날 하한을 걸지 않는다. */
 function openCheck({cycleId,slot}){
  const who=owner();if(!ready(who))return notReady(who);
  let pick;try{pick=pickCheckRound(room(who),{cycleId,slot,now:now()});}catch{return {ok:false,error:true};}
  if(pick.patch){const out=write(who,pick.patch);if(!out.ok)return out;}
  return {ok:true,round:pick.round,reused:pick.reused,reopened:pick.reopened,done:pick.done,epoch:0};
 }
 function finishCheck({cycleId,slot}){const who=owner();if(!ready(who))return notReady(who);return write(who,finishCheckRound(room(who),{cycleId,slot}));}
 /** 내 기록 지우기의 「내 4급」 몫. 계정은 setKeep4Room({monthlyChecks:[]}), 손님은 옛 열쇠의 답과 새 열쇠의 monthlyChecks. */
 function clearRecords(who=owner()){
  if(who==='guest')return clearGuestRecords(storage,{now:now()});
  // 서버의 답을 기다리는 사이 로그인이 바뀌었으면 쓰지 않는다. 지금 열린 진도 기록은 다른 학생의 것이다.
  if(who!==owner())return {ok:false,error:true,code:'KEEP4_OWNER_CHANGED'};
  if(!ready(who))return notReady(who);
  return write(who,clearRecordsPatch());
 }
 function clearGuestDate(){return clearGuestAnnounced(storage,{now:now()});}
 return Object.freeze({readState:()=>readOf(owner()),snapshot,settle,answer,saveAnnounced,saveNeedDates,choosePlanned,clearPlanned,get4,openCheck,finishCheck,clearRecords,clearGuestDate,room:()=>normalizeKeep4Room(room())});
}
