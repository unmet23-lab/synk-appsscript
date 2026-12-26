// 학교 화면과 WORLD 앱 사이의 다리. 약속은 HOST.md.
// 1) 부모 창의 SYNKSchoolHost(학교 전용) 2) 부모 창의 SYNKFrontHost(맞춤 앞면 — adaptFrontHost로 바꿔 쓴다) 3) 혼자 열리면 dev-host.
import {doneEpisodes} from './school-people-lines.mjs';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const list=value=>Array.isArray(value)?value:[];
const pick=(value,allowed,fallback)=>allowed.includes(value)?value:fallback;

// 호스트가 준 state를 화면이 믿고 쓸 꼴로 다듬는다. 없는 값은 비워 두고 지어내지 않는다.
export function normalizeState(raw){
 const s=object(raw)?raw:{},st=object(s.student)?s.student:{},a=object(s.arrival)?s.arrival:{},set=object(s.settings)?s.settings:{};
 const dream=pick(s.dream||a.dream,['idol','actor'],'idol');
 return {
  owner:typeof s.owner==='string'&&s.owner?s.owner:'guest',lang:pick(s.lang,['ko','en','mn'],'ko'),level:pick(s.level,['word','easy','normal'],'easy'),native:s.native===true,dream,
  student:{name:String(st.name||''),nameUi:String(st.nameUi||''),call:pick(st.call,['누나','언니','선배'],'선배'),face:typeof st.face==='string'?st.face:null},
  arrival:{stage:pick(a.stage,['prologue','dream','card','left'],'prologue'),scenes:list(a.scenes),epDone:doneEpisodes(a.epDone),dream,dreamLocked:a.dreamLocked===true},
  plan:object(s.plan)?s.plan:null,facts:object(s.facts)?s.facts:{},progress:object(s.progress)?s.progress:{},position:list(s.position),
  seenPlaces:list(s.seenPlaces),visited:list(s.visited),classroom:s.classroom===true,
  settings:{peopleEnabled:set.peopleEnabled!==false,mutedMoments:list(set.mutedMoments),sound:set.sound===true},
  day:object(s.day)?s.day:null,week:list(s.week),due:list(s.due),goal:object(s.goal)?s.goal:{},reminder:object(s.reminder)?s.reminder:{},
  topik4:{answers:list(s.topik4?.answers),announced:typeof s.topik4?.announced==='string'?s.topik4.announced:''},
  keep4:keep4State(s.keep4),fullMock:fullMockState(s.fullMock),
  reduced:s.reduced===true,now:Number.isFinite(s.now)?s.now:null,
 };
}
// 내 4급 스냅숏(HOST.md 7절). 읽기 상태가 준비됨이 아니면 칸과 물음을 싣지 않는다. 없으면 읽지 못함으로 본다(빈 칸으로 열지 않는다).
export function keep4State(raw){
 if(!object(raw))return null;
 const k=raw,readState=pick(k.readState,['loading','ready','conflict','unreadable'],'unreadable');
 const today=typeof k.today==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(k.today)?k.today:null;
 if(readState!=='ready'||!object(k.room))return {readState:readState==='ready'?'unreadable':readState,room:null,ask:null,today,open:k.open===true};
 const ask=object(k.ask)&&['device','guest'].includes(k.ask.kind)?k.ask:null;
 return {readState,room:k.room,ask,today,open:k.open===true};
}
// 앱 안 실전 모의(HOST.md 「앱 안 실전 모의」). 계정 학생에게만 싣고, 없으면 null이다(그때 「내 4급」은 웹 모의시험 줄을 낸다).
// device: 이 기기에서 푸는 회(낸 영역과 남은 시간), rows: 계정에 남은 끝난 회 줄(늦은 것부터), pending: 아직 계정에 못 올린 결과 수,
// phase: 계정 다리의 상태, accepts: 계정 서버가 이 기록을 받는가(false면 새 회를 앱 안에서 열지 않는다).
const AREAS=['listening','writing','reading'];
export function fullMockState(raw){
 if(!object(raw))return null;
 const area=v=>object(v)&&Number.isSafeInteger(v.correct)&&Number.isSafeInteger(v.total)&&v.total>0&&v.correct>=0&&v.correct<=v.total?{correct:v.correct,total:v.total}:null;
 const write=v=>object(v)&&Number.isFinite(v.points)&&Number.isFinite(v.max)&&v.max>0&&v.points>=0&&v.points<=v.max&&Number.isSafeInteger(v.scored)&&Number.isSafeInteger(v.total)&&v.total>0&&v.scored>=1&&v.scored<=v.total?{points:v.points,max:v.max,scored:v.scored,total:v.total}:null;
 const d=object(raw.device)&&typeof raw.device.run==='string'?raw.device:null;
 const order=d?list(d.order).filter(a=>AREAS.includes(a)):[];
 const device=d?{run:d.run,order:order.length?order:AREAS,closed:list(d.closed).filter(a=>AREAS.includes(a)),remainingMs:Number.isFinite(d.remainingMs)&&d.remainingMs>0?d.remainingMs:0}:null;
 const rows=list(raw.rows).filter(object).slice(0,12).map(r=>({endedAt:Number.isFinite(r.endedAt)?r.endedAt:0,listening:area(r.listening),reading:area(r.reading),writing:write(r.writing)}));
 return {device,rows,pending:Number.isSafeInteger(raw.pending)&&raw.pending>0?raw.pending:0,
  phase:pick(raw.phase,['idle','syncing','synced','waiting','held','unsupported','unreadable','stopped'],'idle'),accepts:raw.accepts===true?true:raw.accepts===false?false:null};
}
/** 화면이 바로 쓰는 값이 비어 있어도 서게 한다(목록은 빈 목록, 묶음은 빈 묶음). */
export function safeState(state){
 const s=object(state)?state:{},rows=value=>list(value).filter(object),set=object(s.settings)?s.settings:{};
 return {...s,student:object(s.student)?s.student:{},arrival:object(s.arrival)?s.arrival:{},facts:object(s.facts)?s.facts:{},progress:object(s.progress)?s.progress:{},goal:object(s.goal)?s.goal:{},reminder:object(s.reminder)?s.reminder:{},
  week:rows(s.week),due:rows(s.due),position:rows(s.position),seenPlaces:list(s.seenPlaces),visited:list(s.visited),
  settings:{...set,peopleEnabled:set.peopleEnabled!==false,mutedMoments:list(set.mutedMoments),sound:set.sound===true},
  topik4:{answers:list(s.topik4?.answers),announced:typeof s.topik4?.announced==='string'?s.topik4.announced:''},
  keep4:keep4State(s.keep4),fullMock:fullMockState(s.fullMock),
  day:object(s.day)?{...s.day,week:rows(s.day.week)}:null};
}
// 호스트에 없는 일은 { unavailable:true }로 돌아온다 — 화면은 막힌 단추 대신 그 자리 안내를 연다.
export const HOST_METHODS=Object.freeze(['open','setLang','setLevel','setDream','setPeopleEnabled','setMuted','setSound','markSeen','markVisited','saveGoal','skipDay','saveReminder','saveAnnounced','keep4Save','keep4NeedDates','keep4Choose','keep4ClearPlanned','keep4Answer','keep4Get4','keep4Recover','keep4Weekly','recordTopik4','answerExam','reviewDone','exit']);
export function wrapHost(host){
 const call=async(name,...args)=>{
  if(typeof host?.[name]!=='function')return {unavailable:true};
  try{const value=await host[name](...args);return object(value)?value:{ok:value!==false};}catch{return {error:true};}
 };
 return {...Object.fromEntries(HOST_METHODS.map(name=>[name,(...args)=>call(name,...args)])),
  kind:host?.kind||'school',storage:host?.storage||null,audioBase:typeof host?.audioBase==='string'?host.audioBase:'../topik-items/audio/',
  async state(){try{return normalizeState(await host.state());}catch{return normalizeState({facts:{readState:'unreadable'}});}},
  ready(api){try{host.ready?.(api);}catch{}},
  // 시작하다 깨졌다 — 앱이 기다리지 않고 다른 길로 넘기게 한다. 이 일이 없는 다리에서는 틀의 안내만 남는다.
  fail(){try{host.fail?.();}catch{}}};
}
// 맞춤 앞면의 다리(experiences/world-front/HOST.md)를 학교 꼴로. 앞면 다리에 없는 일은 앞면이 여는 큰 문으로 보낸다.
export function adaptFrontHost(front,{firstShowMs=3000}={}){
 let latest=null,resolveFirst;const first=new Promise(resolve=>{resolveFirst=resolve;}),screens=new Set();
 const api={show(state){latest=state;resolveFirst(state);screens.forEach(screen=>screen.show());},setLang(lang){if(latest)api.show({...latest,lang});},setSound(){},wake(){}};
 const toSchool=s=>({owner:s?.owner,lang:s?.lang,native:s?.who==='pc',dream:s?.dream,student:{name:s?.student?.name,nameUi:s?.lang==='mn'?s?.student?.nameCy||s?.student?.nameEn:s?.student?.nameEn,call:s?.student?.call,face:null},
  arrival:{stage:s?.who==='pc'?'prologue':'left',scenes:s?.record?.spoke||s?.record?.n||s?.record?.wrap?['s1e01.front']:[],dream:s?.dream},
  plan:s?.plan?{selected:{id:s.plan.token,token:s.plan.token,route:'front',label:s.plan.title,title:s.plan.title,titleUi:s.plan.titleUi},reason:s.plan.reason||'',reasons:[]}:null,facts:{readState:'ready'},reduced:s?.reduced});
 front.ready?.(api);
 return {kind:'front',// 3초 안에 첫 show가 없으면 「기록을 못 읽음」이다 — 기록이 없는 손님과 다르다.
  async state(){const s=latest||await Promise.race([first,wait(firstShowMs)]);return s?toSchool(s):{facts:{readState:'unreadable'}};},
  ready(schoolApi){screens.add(schoolApi);},
  async open(route){
   if(route?.token){if(typeof front.open!=='function')return {unavailable:true};return (await front.open(route.token))??{ok:true};}
   if(['road','drama'].includes(route?.kind)&&front.openStory){
    const next=await front.openStory();
    // 이야기를 마치면 앞면 다리가 새 state를 돌려준다 — 학교 화면도 바로 그 기록으로 바꾼다.
    if(!object(next)||next.unavailable||next.phoneOnly||next.error)return next??{ok:true};
    if(next.view||object(next.record)||object(next.student)){latest=next;resolveFirst(next);for(const screen of screens)await (screen.returned||screen.show).call(screen);}
    return {ok:true};
   }
   if(route?.kind==='position'&&front.openAll)return front.openAll();
   if(route?.kind==='game'&&front.openTab)return front.openTab('play');
   if(['lesson','review','cafe','speaking','writing'].includes(route?.kind)&&front.openTab)return front.openTab('learn');
   if(['settings','id'].includes(route?.kind)&&front.openMe)return front.openMe();
   return {unavailable:true};
  }};
}
function parentHost(){
 try{
  if(window.parent===window)return null;
  if(window.parent.SYNKSchoolHost)return wrapHost(window.parent.SYNKSchoolHost);
  if(window.parent.SYNKFrontHost)return wrapHost(adaptFrontHost(window.parent.SYNKFrontHost));
 }catch{/* 다른 출처의 틀 */}
 return null;
}
/** 틀 안이면 부모의 다리를 1.5초까지 기다린다. 없으면 null(화면이 「다시 열어 주세요」를 보인다). 혼자 열렸거나 ?dev=1이면 dev-host. */
export async function connectHost(){
 const dev=new URLSearchParams(location.search).get('dev')==='1';
 if(!dev&&window.parent!==window){
  for(let i=0;i<30;i++){const host=parentHost();if(host)return host;await wait(50);}
  return null;
 }
 const {createDevHost}=await import('./dev-host.mjs');
 return wrapHost(createDevHost());
}
