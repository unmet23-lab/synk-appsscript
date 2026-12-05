// 캠퍼스 카페(experiences/campus-cafe)를 WORLD 게임 판에서 열 때의 다리다. 카페는 같은 출처 틀 안에서 부모 창의 SYNKCafeHost를 읽는다(ui/cafe-host.mjs).
// · 저장: 주인(계정 id)만 넘긴다. 카페가 그 주인 열쇠로 이 기기에 저장하므로 계정마다 따로 남는다. storage를 넘기지 않는 까닭은, 넘기면 저장이 막힌
//   기기를 카페가 스스로 알리지 못하고 다른 탭의 저장도 따라가지 못해서다.
// · 언어: 처음에는 앱 언어(영어, 몽골어, 한국어)로 연다. 손님이 카페 안에서 다른 말을 고르면 그 고름을 계정마다 이 기기에 남겨 다음에도 그 말로 열고,
//   앱 언어를 바꾸면 그 고름을 지우고 다시 앱 언어를 따른다. 카페가 닫혀 있던 사이에 바뀐 것은 앱이 설 때 건 followAppLang이 지운다.
//   가장 나중에 직접 고른 쪽이 앞선다(카페 README 「바깥 앱과의 약속」).
// · 학습 기록: 가게의 매일 연습은 학습 근거가 아니다(docs/WORLD_게임방향_재설계_20261031.md 5절). 공부한 시각은 이 기기에 남겨 알림이 읽고, 소리 내어
//   말한 대화는 말하기 · 쓰기 연습처럼 「채점 안 함」으로 학습 기록에 남긴다. 만든 문장을 보면서 말하므로 답을 본 도움이 함께 남는다.
// · 드라마: 측정 손님이 올 수 있는 날(이야기 당일 · 다시 보는 창 안)을 알려 「드라마에서 온 말」 칩을 비우게 한다(같은 문서 4-4).
import {JUDGED,scanPresentations} from './drama-lines.mjs';

const LOG_MAX=200,MINUTE=60000;
// 카페가 그릴 수 있는 화면 언어(campus-cafe/ui/cafe-i18n.mjs의 LANGS와 같다).
const CAFE_LANGS=Object.freeze(['en','mn','ko']);
const LOG_PREFIX='synk.world.campusCafe.v1:';
const logKey=owner=>`${LOG_PREFIX}${owner||'guest'}`;
const quiet=run=>{try{return run()??null;}catch{return null;}};
// 저장이 막힌 브라우저는 localStorage를 읽는 순간 던진다. 그때는 저장 없이 이어 간다.
const device=()=>quiet(()=>globalThis.localStorage);
const time=value=>Number.isFinite(value)&&value>0;
// 학습일: 기기 현지 새벽 4시에 바뀐다(world-today.mjs todayKey와 같은 셈). 날 사이를 세려고 수로 둔다.
const learningDay=value=>{const at=new Date(value);if(at.getHours()<4)at.setDate(at.getDate()-1);return Math.round(Date.UTC(at.getFullYear(),at.getMonth(),at.getDate())/864e5);};

/* ── 드라마와 이어진 날 ── */
// 화마다 이야기를 마친 표시(서울행 기록) · 그날의 새 상황 줄(B) · 며칠 뒤 다시 보는 줄(C). 새 화가 서면 한 줄을 더한다.
const CHECKS=Object.freeze([Object.freeze({wrap:'s1e01.wrap',same:'s1e01-t9',later:'s1e01-t6'})]);
// 다시 보는 줄이 나오는 날: 이야기 날부터 3일째(드라마 1화)에서 9일째까지(4-4의 창 끝).
const LATER_DAYS=Object.freeze([3,9]);
/** 카페가 묻는 오늘의 드라마 사정. scenes: 서울행 기록의 장면 [{id,at}] · events: 이 계정의 학습 기록 · complete: 그 기록을 다 읽었는가. */
export function dramaDay({scenes=null,events=null,complete=false,now=Date.now()}={}){
 const today=learningDay(now),seen=(Array.isArray(scenes)?scenes:[]).filter(scene=>typeof scene?.id==='string'&&time(scene.at));
 const shown=Array.isArray(events)?[...scanPresentations(events).values()].filter(row=>time(row.at)):[];
 const storyDay=seen.some(scene=>/^s\d+e\d+\./.test(scene.id)&&learningDay(scene.at)===today)
  ||shown.some(row=>(row.phase==='scene'||row.phase==='transfer')&&learningDay(row.at)===today);
 const cWindowUnmet=CHECKS.some(({wrap,same,later})=>{
  if(shown.some(row=>row.lineId===later))return false;
  // 날은 새 상황 줄에 처음 판정받은 때부터 센다. 기록을 다 읽지 못한 기기에서는 이야기를 마친 때로 센다.
  const judged=shown.filter(row=>row.lineId===same).flatMap(row=>row.attempts).filter(row=>JUDGED.includes(row.choice)).map(row=>row.at);
  const ended=complete?[]:seen.filter(scene=>scene.id===wrap).map(scene=>scene.at);
  const from=judged.length?judged:ended;if(!from.length)return false;
  const days=today-learningDay(Math.min(...from));return days>=LATER_DAYS[0]&&days<=LATER_DAYS[1];
 });
 return {storyDay,cWindowUnmet};
}

/* ── 이 기기의 기록 ── */
// {times: 공부한 시각(1분에 하나, 200개까지), arrivedAt: 카운터에서 기다리는 손님이 온 때, lang?: 카페 안에서 고른 말 {pick, app: 고를 때의 앱 언어}}
const chosenLang=value=>CAFE_LANGS.includes(value?.pick)&&typeof value?.app==='string'&&value.app?{pick:value.pick,app:value.app}:null;
function readLog(storage,owner){
 const value=quiet(()=>JSON.parse(storage?.getItem(logKey(owner))||'null'));
 return {times:Array.isArray(value?.times)?value.times.filter(time):[],arrivedAt:time(value?.arrivedAt)?value.arrivedAt:null,lang:chosenLang(value?.lang)};
}
function changeLog(storage,owner,change){
 const log=readLog(storage,owner);change(log);
 quiet(()=>storage?.setItem(logKey(owner),JSON.stringify({times:log.times.slice(-LOG_MAX),arrivedAt:log.arrivedAt,...(log.lang?{lang:log.lang}:{})})));
}
/** 카페에서 공부한 시각들(ms). 학습 알림이 「그날 이미 공부했는지」를 볼 때 읽는다. */
export const cafeTimes=({storage=device(),owner='guest'}={})=>readLog(storage,owner).times;
/** 연습 기록 비우기: 공부한 시각을 지운다. 카페의 진도 · 돈 · 꾸미기는 놀이 저장이라 그대로다. */
export function clearCafeTimes({storage=device(),owner='guest'}={}){if(readLog(storage,owner).times.length)changeLog(storage,owner,log=>{log.times=[];});}
/**
 * 앱 언어가 바뀌면 카페가 닫혀 있어도 이 기기의 모든 계정에서 카페 안 고름을 지운다(앱 언어는 기기에 하나다). 앱이 설 때 한 번 건다.
 * 그래서 닫힌 사이 앱 언어를 갔다가 되돌려도(몽골어 → 한국어 → 몽골어) 옛 고름이 되살아나지 않는다. 끊기 함수를 돌려준다.
 */
export function followAppLang({onLang,storage=device()}={}){
 return onLang?.(()=>{
  const owners=(quiet(()=>Array.from({length:storage.length},(_,index)=>storage.key(index)))||[]).filter(key=>key?.startsWith(LOG_PREFIX)).map(key=>key.slice(LOG_PREFIX.length));
  for(const owner of owners)if(readLog(storage,owner).lang)changeLog(storage,owner,log=>{log.lang=null;});
 })??null;
}

/**
 * 카페 판 하나의 호스트를 win.SYNKCafeHost에 건다. 판을 닫을 때 dispose()를 부른다.
 * lang(): 앱 언어 · onLang(듣기) → 끊기 · arrival(): 서울행 기록 · evidence(): {events, evidenceComplete} · coach(): 학습 코치나 null(release가 있으면 닫을 때 부른다) ·
 * measure: 말하기 측정 조회(worldLearning.speaking.measure).
 */
export function openCampusCafe({win=globalThis.window,owner,lang=()=>'ko',onLang=null,arrival=()=>null,evidence=()=>null,coach=()=>null,measure=null,storage=device(),now=()=>Date.now()}){
 let api=null,spoke=false,closed=false;
 // 앱 언어를 카페 말로. 카페가 모르는 말이면 영어로 연다.
 const appLang=()=>{const value=lang();return CAFE_LANGS.includes(value)?value:'en';};
 // 카페에 보일 말: 손님이 카페 안에서 고른 말이 앞선다. 고를 때의 앱 언어가 지금과 다르면(그새 앱 언어를 바꿨으면) 그 고름을 지우고 앱 언어를 따른다.
 function pick(){
  const own=readLog(storage,owner).lang;
  if(!own)return appLang();
  if(own.app===lang())return own.pick;
  changeLog(storage,owner,log=>{log.lang=null;});
  return appLang();
 }
 // 대화 하나 = 한 판. 카페 대화는 손님과 묻고 답하는 일이라 말하기의 역할 수행 칸에 남긴다. 판이 코치에서 끝나 있으면 새 판으로 한 번 더 남긴다.
 function record(conv,retry=true){
  const span=quiet(()=>measure?.({type:2})),port=span&&quiet(coach);if(!port)return;
  try{
   const key=`campus-cafe.${conv}`,pid=port.present({id:`campus-cafe-${conv}`,itemKey:key,familyKey:key,...span});
   port.help(pid,'answer');port.answer(pid,{correct:null,assessable:false,attemptNo:1});
  }catch{if(retry)record(conv,false);}
 }
 function learned(event){
  if(closed||!event)return;
  const at=now();
  if(event.t==='arrive')changeLog(storage,owner,log=>{log.arrivedAt=at;});
  if(event.t==='greet'||event.t==='abandoned')changeLog(storage,owner,log=>{log.arrivedAt=null;});
  if(event.t==='answer'||event.t==='spoke'||event.t==='write')changeLog(storage,owner,log=>{if(!(at-log.times.at(-1)<MINUTE))log.times.push(at);});
  if(event.t==='greet')spoke=false;
  if(event.t==='spoke'&&event.how==='self')spoke=true;
  if(event.t==='convEnd'&&spoke){spoke=false;record(event.conv);}
 }
 const host=Object.freeze({
  owner,
  get lang(){return pick();},
  // 손님이 카페 안에서 말을 고르면 카페가 부른다. 앱 언어와 같은 말을 고르면 따로 남기지 않고 다시 앱을 따른다.
  pickLang(value){
   if(closed||!CAFE_LANGS.includes(value))return;
   const app=lang();
   changeLog(storage,owner,log=>{log.lang=value===appLang()?null:{pick:value,app};});
  },
  dramaContext(){
   const read=quiet(evidence);
   return dramaDay({scenes:quiet(arrival)?.scenes,events:read?.events,complete:read?.evidenceComplete===true,now:now()});
  },
  onLearningEvent:learned,
  // 맞이하지 않은 채 날이 바뀌면 그 손님은 돌아가고, 그 표현은 다른 날 다른 손님으로 온다(4-3). 언제 왔는지 모르면 기다리게 둔다.
  ready(value){
   if(closed)return;api=value;
   const {arrivedAt}=readLog(storage,owner);
   if(arrivedAt&&learningDay(arrivedAt)!==learningDay(now())&&api.state()?.phase==='arrival')api.abandonArrival();
  },
 });
 const off=onLang?.(()=>{if(!closed)quiet(()=>api?.setLang(pick()));});
 win.SYNKCafeHost=host;
 return {dispose(){
  if(closed)return;closed=true;api=null;off?.();quiet(()=>coach.release?.());
  if(win.SYNKCafeHost===host)delete win.SYNKCafeHost;
 }};
}
