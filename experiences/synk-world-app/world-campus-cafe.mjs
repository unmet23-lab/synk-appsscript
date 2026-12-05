// 캠퍼스 카페(experiences/campus-cafe)를 WORLD 게임 판에서 열 때의 다리다. 카페는 같은 출처 틀 안에서 부모 창의 SYNKCafeHost를 읽는다(ui/cafe-host.mjs).
// · 저장: 주인(계정 id)만 넘긴다. 카페가 그 주인 열쇠로 이 기기에 저장하므로 계정마다 따로 남는다. storage를 넘기지 않는 까닭은, 넘기면 저장이 막힌
//   기기를 카페가 스스로 알리지 못하고 다른 탭의 저장도 따라가지 못해서다. 계정 기록과의 맞추기는 아래 createCafeSync가 부모 창에서 한다.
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

/* ── 계정 기록과 맞추기 ── */
// 카페는 이 기기 localStorage에 직접 저장한다(본판과 예비본 .prev, 카페 core/cafe-store.mjs). 이 다리가 부모 창에서 그 본판(D)을 계정 기록(R, synk-play의
// synk.campusCafe.v1 — 값은 카페 봉투 글 그대로)과 맞춘다. 여러 게임이 함께 쓰는 outbox(play-common/account-host.mjs)는 거치지 않고 열쇠 하나만 직접
// 읽고 쓴다. 카페는 행동마다 저장해 409가 잦은데, outbox에 남은 카페 409는 생활 진도 화면에 충돌 안내를 띄우기 때문이다.
// 기억(M): 이 기기와 계정이 마지막으로 같았다고 확인한 글. 공부 시각 기록과 다른 열쇠에 두어 답할 때마다 지워지지 않게 한다.
// 진 글: 두 기기가 서로 다르게 이어 간 때 고르지 않은 쪽 글 하나를 이 기기에 남긴다(덮어쓴다).
export const CAFE_RECORD_KEY='synk.campusCafe.v1';
const CAFE_SAVE_PREFIX='synk.campusCafe.v1',PUSH_MS=15000,LOCK_MS=20000,VISIBLE_MS=5000,REJECT_MS=12*3600000,CONFLICT_MAX=3,RUN_GAP=1000;
const fnv=text=>{let h=0x811c9dc5;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),0x01000193)>>>0;return h.toString(36);};
/** 카페 core/cafe-store.mjs saveKeyFor와 같은 열쇠. 배우기가 준비 중인 동안 공개 묶음은 카페 폴더를 싣지 않아 import하지 않는다(시험이 같은지 본다). */
export function cafeSaveKey(owner){
 if(typeof owner!=='string'||!owner.trim())return `${CAFE_SAVE_PREFIX}:local`;
 let enc=encodeURIComponent(owner).replace(/[.!'()*~]/g,c=>`%${c.charCodeAt(0).toString(16).toUpperCase()}`);
 if(enc.length>96)enc=`${enc.slice(0,80)}~${fnv(enc)}`;
 return `${CAFE_SAVE_PREFIX}:u:${enc}`;
}
const syncKey=owner=>`synk.world.campusCafe.sync.v1:${encodeURIComponent(owner)}`;
const keptKey=owner=>`synk.world.campusCafe.kept.v1:${encodeURIComponent(owner)}`;
const mark=text=>typeof text==='string'?`${text.length}:${fnv(text)}`:null;
/** 다리가 견줄 만큼만 읽은 카페 봉투({v:1, savedAt, contentVersion, state:{v:1, seed, day, logSeq}}). 꼴이 다르면 null — 더 새 판의 앱이 쓴 글로 보고 건드리지 않는다. */
export function readCafeEnvelope(text){
 const env=typeof text==='string'?quiet(()=>JSON.parse(text)):null,state=env?.state,logSeq=state?.logSeq??0;
 if(!env||typeof env!=='object'||env.v!==1||!Number.isFinite(env.savedAt)||!state||typeof state!=='object'||state.v!==1)return null;
 if(!Number.isInteger(state.seed)||!Number.isInteger(state.day)||state.day<1||!Number.isInteger(logSeq)||logSeq<0)return null;
 return {seed:state.seed>>>0,day:state.day,logSeq,savedAt:env.savedAt};
}
/**
 * a가 b보다 더 나아간 판인가(같으면 아니다). 「처음부터 다시 하기」는 씨앗을 1 올린 새 판을 1일째부터 연다(카페 엔진 reduce restart) — 한 주를 마친
 * 손님이 다음 주로 가는 길이라, 다시 하기로 이어진 뒷주는 날이 작아도 앞선다. 같은 판끼리는 날과 기록 번호로, 서로 모르는 판(새 기기의 빈 판과 계정의
 * 긴 판)은 날 · 기록 번호 · 저장 시각으로 견준다.
 */
export function laterCafe(a,b){
 if(a.seed!==b.seed){if(((a.seed-b.seed)>>>0)<=RUN_GAP)return true;if(((b.seed-a.seed)>>>0)<=RUN_GAP)return false;}
 return a.day!==b.day?a.day>b.day:a.logSeq!==b.logSeq?a.logSeq>b.logSeq:a.savedAt>b.savedAt;
}
/**
 * 맞추기 규칙(열 때 · 409 뒤 · 다시 보일 때 같은 함수). device: 이 기기 본판 글 · account: 계정 글 · base: 기억(M).
 * hold 손대지 않음 · same 같음 · wait 기다림(둘 다 없음) · upload 올림(previous: 계정의 지금 글) · receive 받음. keep: 진 쪽(이 기기에 남긴다).
 */
export function decideCafe({device=null,account=null,base=null}={}){
 const d=readCafeEnvelope(device),r=readCafeEnvelope(account);
 if(account!==null&&!r)return {act:'hold',why:'account-unreadable'};                       // 1. 이 앱이 읽지 못하는 계정 글은 덮지 않는다
 if(device!==null&&device===account)return {act:'same'};                                       // 2
 if(account===null)return d?{act:'upload',previous:null}:{act:'wait'};                     // 3. 이 기기 기록을 계정으로 옮긴다
 if(!d)return {act:'receive',keep:device===null?null:'device'};                            // 4. 읽지 못하는 본판은 남긴 뒤 계정 글로
 if(base!==null&&device===base)return {act:'receive'};                                      // 5. 계정만 움직였다
 if(base!==null&&account===base)return {act:'upload',previous:account};                     // 6. 이 기기만 움직였다
 return laterCafe(d,r)?{act:'upload',previous:account,keep:'account'}:{act:'receive',keep:'device'}; // 7. 둘 다 움직였다
}
const writable=storage=>{try{const probe=`${CAFE_SAVE_PREFIX}.world-probe`;storage.setItem(probe,'1');storage.removeItem(probe);return true;}catch{return false;}};
const readKeys=value=>Array.isArray(value)&&value.every(key=>typeof key==='string'&&key.length>0&&key.length<=200)?value:null;
const fault=code=>Object.assign(Error(code),{code});
// 로그인이 끝났거나 계정이 바뀌었다 — 이 다리는 멈춘다. 다시 보내도 같은 거절 — 이번 접속은 이 기기에만 저장한다.
const STOP=new Set(['AUTH_REQUIRED','AUTH_SESSION_MISSING','SESSION_REVOKED','UNAUTHORIZED','ACCOUNT_UNAVAILABLE','PRODUCT_FORBIDDEN','PLATFORM_ACCOUNT_MISMATCH','ACCOUNT_CHANGED','ACCOUNT_MISMATCH','STALE_RESPONSE','PLAY_SESSION_ENDED']);
const HOLD=new Set(['INVALID_PLAY_STATE','PLAY_DATA_TOO_LARGE','PAYLOAD_TOO_LARGE','COMMAND_ID_CONFLICT','INVALID_PLAY_COMMAND','INVALID_PLAY_REQUEST','INVALID_JSON','JSON_REQUIRED','INVALID_REQUEST','INVALID_RESPONSE','PLAY_ACCOUNT_MISMATCH','PLAY_NOT_READY','PLAY_UNAVAILABLE']);
// 이번 접속에서 다리가 멈춘 계정. 까닭은 가리지 않는다(받지 않는 서버, 읽지 못하는 계정 글, 카페가 들이지 않은 글, 되돌아온 거절, 꽉 찬 저장소). 받는 서버와 다시 맞추면 지운다.
const deviceOnly=new Set();
/** 싱크타운 시트가 말할 카페 저장 자리: account(계정) · device(이번 접속에서 다리가 멈춰 이 기기에만 저장한다) · none(이 브라우저는 저장이 막혔다). */
export const cafeSaving=({owner,storage=device()}={})=>!storage||!writable(storage)?'none':deviceOnly.has(owner)?'device':'account';

/**
 * 카페 판 하나의 계정 맞추기. 판을 열기 전에 start()를 기다리고(앱 셸은 5초까지), 틀을 연 바로 뒤 attach(), 카페가 붙으면 ready(api), 닫을 때 close().
 * prepare(): {load(), mutate(body)} — 계정이 감싼 synk-play 통로(account.prepareCafeRecord, 리허설은 cafe-record 길). guard(): 계정이 바뀌었으면 던진다.
 * reopen(): 열린 카페 틀을 새 틀로 바꾼다(옛 카페 문서는 그 자리에서 닫힌다). 다른 기기의 기록을 받을 때 쓴다. notify('received'): 그때 알림.
 */
export function createCafeSync({owner,prepare,guard=()=>{},storage=device(),win=globalThis.window,locks=globalThis.navigator?.locks,uuid=()=>globalThis.crypto.randomUUID(),now=()=>Date.now(),reopen=()=>false,notify=()=>{},pushMs=PUSH_MS,lockMs=LOCK_MS}){
 const dKey=cafeSaveKey(owner),sKey=syncKey(owner),kKey=keptKey(owner),lockName=`synk.world.campusCafe:${encodeURIComponent(owner)}`;
 const usable=typeof owner==='string'&&!!owner&&typeof prepare==='function'&&!!storage&&writable(storage);
 let phase=usable?'idle':'local',why=usable?null:'no-storage',port=null,closed=false,stopped=false,attached=false,adopting=null,readied=false,timer=null,running=null,queued=null,conflicts=0,lastSync=-Infinity;
 const read=key=>quiet(()=>storage.getItem(key));
 const put=(key,value)=>{try{storage.setItem(key,value);return true;}catch{return false;}};
 function memo(){
  const value=quiet(()=>JSON.parse(storage.getItem(sKey)||'null')),sending=value?.sending,rejected=value?.rejected;
  return {base:typeof value?.base==='string'?value.base:null,
   sending:typeof sending?.id==='string'&&typeof sending.text==='string'?{id:sending.id,prev:typeof sending.prev==='string'?sending.prev:null,text:sending.text}:null,
   rejected:typeof rejected?.mark==='string'&&Number.isFinite(rejected.at)?{mark:rejected.mark,at:rejected.at}:null};
 }
 const remember=change=>put(sKey,JSON.stringify({v:1,...memo(),...change}));
 const refused=text=>{const {rejected}=memo();return text!==null&&rejected?.mark===mark(text)&&now()-rejected.at<REJECT_MS;};
 // 진 쪽 글 하나를 이 기기에 남긴다. 남기지 못하면 덮지 않는다.
 const keep=(from,text,extra={})=>text===null||put(kKey,JSON.stringify({v:1,at:now(),from,text,...extra}));
 function live(){if(stopped)throw fault('PLAY_SESSION_ENDED');guard();}
 // 응답이 이 계정 것인지 본다(공유 호스트의 accept와 같은 검사). 다른 계정의 글은 이 기기에 쓰지도, 올리지도 않는다.
 function accept(value){
  live();const records=value?.state?.records,extra=value?.extraRecords;
  if(value?.ok!==true||value.scope!=='synk-play'||value.accountId!==owner||!Number.isSafeInteger(value.revision)||value.revision<0||!records||typeof records!=='object'||Array.isArray(records))throw fault('PLAY_ACCOUNT_MISMATCH');
  // 카페 칸은 서버가 state 밖 extraRecords로 따로 보낸다. 받은 state 전체를 검사하는 옛 탭이 모르는 칸 때문에 계정 기록 전체를 거절하지 않게 하려는 것이다.
  // 받는 열쇠에 카페가 있어도 extraRecords가 없는 응답은 받지 않는 서버처럼 보고 이 기기에만 둔다.
  const accepts=!!readKeys(value.recordKeys)?.includes(CAFE_RECORD_KEY)&&!!extra&&typeof extra==='object'&&!Array.isArray(extra);
  const text=accepts&&Object.hasOwn(extra,CAFE_RECORD_KEY)?extra[CAFE_RECORD_KEY]:null;
  if(text!==null&&typeof text!=='string')throw fault('PLAY_ACCOUNT_MISMATCH');
  return {text,accepts};
 }
 function fine(){if(!stopped&&phase!=='local'){phase='synced';why=null;}}
 function hold(reason){if(stopped)return;phase='local';why=reason;clearTimeout(timer);timer=null;deviceOnly.add(owner);}
 function stop(){stopped=true;closed=true;phase='stopped';clearTimeout(timer);timer=null;unlisten();}
 function fail(error){
  if(stopped)return;const code=error?.code;
  if(STOP.has(code)){stop();return;}
  if(HOLD.has(code)||error?.status===400||error?.status===413){hold(code||'rejected');return;}
  if(phase!=='local'){phase='offline';why=code||'NETWORK_UNAVAILABLE';}
 }
 async function connect(){
  live();
  if(!port){const next=await prepare();live();if(typeof next?.load!=='function'||typeof next?.mutate!=='function')throw fault('PLAY_NOT_READY');port=next;}
  return port;
 }
 // 같은 계정의 탭끼리 차례를 지킨다. 잠금이 없는 브라우저는 그대로 하고(409가 정리한다), 잠금을 쥔 탭이 멈춰 있으면 기다리다 이번 차례를 넘긴다.
 async function serial(task){
  if(typeof locks?.request!=='function')return task();
  const giveUp=new AbortController(),wait=setTimeout(()=>giveUp.abort(),lockMs);
  try{return await locks.request(lockName,{signal:giveUp.signal},()=>{clearTimeout(wait);return task();});}
  catch(error){if(error?.name==='AbortError'&&giveUp.signal.aborted)throw fault('CAFE_LOCK_BUSY');throw error;}
  finally{clearTimeout(wait);}
 }
 async function syncLocked(){
  const answer=accept(await (await connect()).load());
  if(!answer.accepts){hold('unsupported');return;}
  deviceOnly.delete(owner);lastSync=now();
  await settle(answer.text);
 }
 // 계정 글을 안 뒤의 맞추기. 이 기기 글을 읽고 · 견주고 · 쓰는 사이에 기다림이 없어 그 사이 카페가 저장하지 못한다.
 async function settle(account){
  live();let {base,sending}=memo();
  // 답만 잃은 올리기: 보낸 글이 계정에 있으면 그것이 기억이다.
  if(sending){if(sending.text===account)base=account;remember({base,sending:null});}
  // 받은 글을 카페가 아직 확인하지 않았다(ready). 확인 전에는 기억을 바꾸지 않는다.
  if(adopting!==null){fine();return;}
  if(refused(account)){hold('cafe-rejected');return;}
  const device=read(dKey),plan=decideCafe({device,account,base});
  if(plan.act==='hold'){hold(plan.why);return;}
  if(plan.act==='same'){
   // 본판이 계정 글과 같은데 기억은 다르다: 앞 접속이 받아 본판에 쓴 뒤 카페가 들였는지 확인하기 전에 닫혔을 수 있다.
   // 이 판의 카페가 아직 ready를 알리지 않았으면 그 확인을 맡긴다(들이지 않은 글이면 덮지 않고 이 기기에만 둔다).
   // 이미 붙어 ready를 알린 카페에는 걸지 않는다 — 그 카페는 ready를 다시 부르지 않아 올리기가 막힌다.
   if(base!==account&&!readied){adopting=account;fine();return;}
   remember({base:account});fine();return;
  }
  if(plan.act==='wait'){fine();return;}
  if(plan.act==='receive'){await receive(account,device,plan);return;}
  await upload(device,plan.previous,plan.keep==='account'?account:null);
 }
 async function receive(account,device,plan){
  live();
  // 판을 닫은 뒤(마지막 올리기가 409를 만난 때)에는 받지 않는다. 다음에 열 때 맞춘다.
  if(closed)return;
  if(attached){
   // 열린 카페는 틀째 새로 연다(옛 카페 문서는 그 자리에서 닫힌다). 닫히기 직전에 카페가 저장했을 수 있어 그때의 본판으로 다시 정한다.
   if(!reopen()){hold('frame');return;}
   const fresh=read(dKey);
   if(fresh!==device){
    device=fresh;plan=decideCafe({device,account,base:memo().base});
    if(plan.act==='upload'){await upload(device,plan.previous,plan.keep==='account'?account:null);return;}
    if(plan.act==='hold'){hold(plan.why);return;}
    if(plan.act==='same'){adopting=account;fine();return;}
   }
  }
  if(plan.keep==='device'&&!keep('device',device,readCafeEnvelope(device)?{}:{prev:read(`${dKey}.prev`)})){hold('storage-full');return;}
  if(!put(dKey,account)){hold('storage-full');return;}
  adopting=account;fine();
  if(attached)quiet(()=>notify('received'));
 }
 async function upload(device,previous,lost){
  live();
  if(adopting!==null)return;
  // 이 기기 카페가 읽지 못한 계정 글은 덮지 않는다(다른 탭의 카페가 거절한 때도).
  if(refused(previous)){hold('cafe-rejected');return;}
  if(lost!==null&&!keep('account',lost)){hold('storage-full');return;}
  const {sending}=memo(),prev=mark(previous),id=sending&&sending.text===device&&sending.prev===prev?sending.id:uuid();
  remember({sending:{id,prev,text:device}});
  let answer;
  try{answer=accept(await port.mutate({action:'progress',id,changes:[{key:CAFE_RECORD_KEY,previous,value:device}]}));}
  catch(error){
   if(error?.code!=='REVISION_CONFLICT'||stopped)throw error;
   // 다른 기기가 먼저 올렸다. 계정 글을 다시 읽어 맞춘다(끝없이 엇갈리면 이번 차례를 넘긴다).
   if(++conflicts>CONFLICT_MAX){conflicts=0;throw fault('CAFE_BUSY');}
   return syncLocked();
  }
  conflicts=0;
  // 계정은 방금 이 글이 되었다. 그사이 다른 기기가 더 올렸으면(같은 명령을 다시 보낸 답) 그 글과 다시 맞춘다.
  remember({base:device,sending:null});fine();
  if(answer.text!==device)await settle(answer.text);
 }
 async function pushLocked(){
  live();
  if(!['synced','offline'].includes(phase)||adopting!==null)return;
  const device=read(dKey),{base,sending}=memo();
  if(device===null||device===base||!readCafeEnvelope(device))return;
  // 답만 잃은 올리기가 남았는데 그 뒤로 더 저장했다. 그 올리기가 계정에 들어갔는지 먼저 읽어 맞춘 뒤 올린다.
  // 바로 올리면 그 기록을 새 올리기로 덮어, 계정에 들어간 제 글을 다른 기기의 변경으로 보고 남겨 둔 판을 덮는다.
  if(sending&&sending.text!==device){await syncLocked();return;}
  await connect();await upload(device,base,null);
 }
 // 한 번에 하나씩. 도는 동안 온 일은 하나로 모아 끝난 뒤에 한다(맞추기가 올리기를 품는다).
 function run(kind){
  if(stopped||phase==='local'||closed)return running||Promise.resolve();
  if(running){queued=queued==='sync'||kind==='sync'?'sync':'push';return running;}
  running=serial(()=>kind==='sync'?syncLocked():pushLocked()).catch(fail).finally(()=>{
   running=null;const next=queued;queued=null;
   // 못 올린 저장이 남았거나 연결이 끊겼으면 조금 뒤 다시 한다.
   if(next)void run(next);else if(phase==='offline'||phase==='synced'&&adopting===null&&read(dKey)!==memo().base)schedule();
  });
  return running;
 }
 function schedule(){if(closed||timer||!['synced','offline'].includes(phase))return;timer=setTimeout(()=>{timer=null;void run(phase==='offline'?'sync':'push');},pushMs);}
 const onStorage=event=>{if(!closed&&event?.key===dKey)schedule();};
 // 가려지면 덜 올린 저장을 바로 올리고, 다시 보이면 다른 기기에서 이어 논 기록이 있는지 읽는다.
 const onVisible=()=>{if(closed)return;if(win?.document?.visibilityState==='hidden'){clearTimeout(timer);timer=null;void run('push');}else if(now()-lastSync>=VISIBLE_MS)void run('sync');};
 const onHide=()=>{if(!closed)void run('push');};
 const onOnline=()=>{if(!closed&&phase==='offline')void run('sync');};
 const listen=()=>{win?.addEventListener?.('storage',onStorage);win?.addEventListener?.('pagehide',onHide);win?.addEventListener?.('online',onOnline);win?.document?.addEventListener?.('visibilitychange',onVisible);};
 function unlisten(){win?.removeEventListener?.('storage',onStorage);win?.removeEventListener?.('pagehide',onHide);win?.removeEventListener?.('online',onOnline);win?.document?.removeEventListener?.('visibilitychange',onVisible);}
 const status=()=>({phase,why,unsupported:why==='unsupported'});
 return Object.freeze({
  status,
  start(){if(phase!=='idle')return Promise.resolve(status());phase='loading';listen();return run('sync').then(()=>{if(phase==='loading')fine();return status();});},
  attach(){attached=true;},
  /** 카페가 붙었다. 받은 글이 있으면 카페가 그 판을 실제로 들였는지 본 뒤에만 기억을 그 글로 둔다. */
  ready(api){
   readied=true;
   if(closed||adopting===null)return;
   const text=adopting,want=readCafeEnvelope(text),state=quiet(()=>api?.state?.()),seq=Number.isInteger(state?.logSeq)?state.logSeq:0;adopting=null;
   // 내용 판이 바뀐 글은 카페가 그날 아침으로 되감으며 기록 한 줄(repaired)을 더한다. 날과 씨앗은 그대로다.
   if(want&&Number.isInteger(state?.seed)&&(state.seed>>>0)===want.seed&&state.day===want.day&&seq>=want.logSeq&&seq<=want.logSeq+1){remember({base:text});schedule();return;}
   // 그 글이 본판에 그대로인데 카페가 들이지 않았다 — 카페가 거절한 글이다. 그 글로 다시 덮지 않고, 이번 접속은 이 기기에만 저장한다.
   if(read(dKey)===text){remember({rejected:{mark:mark(text),at:now()}});hold('cafe-rejected');return;}
   void run('sync');
  },
  close(){
   if(closed)return;closed=true;unlisten();clearTimeout(timer);timer=null;
   if(stopped||phase==='local')return;
   // 덜 올린 저장을 마지막으로 한 번 보낸다(기다리지 않는다). 못 보낸 것은 다음에 열 때 올라간다.
   const last=()=>serial(pushLocked).catch(()=>{});void (running?running.then(last):last());
  },
  // 시험 · 진단용: 지금 맞추기나 올리기를 하고 끝날 때까지 기다린다.
  sync:()=>run('sync'),
  push:()=>run('push'),
 });
}

/**
 * 카페 판 하나의 호스트를 win.SYNKCafeHost에 건다. 판을 닫을 때 dispose()를 부른다.
 * lang(): 앱 언어 · onLang(듣기) → 끊기 · arrival(): 서울행 기록 · evidence(): {events, evidenceComplete} · coach(): 학습 코치나 null(release가 있으면 닫을 때 부른다) ·
 * measure: 말하기 측정 조회(worldLearning.speaking.measure) · sync: 이 판의 계정 맞추기(createCafeSync). 카페가 붙으면 ready를 먼저 알리고, 닫을 때 함께 닫는다.
 */
export function openCampusCafe({win=globalThis.window,owner,lang=()=>'ko',onLang=null,arrival=()=>null,evidence=()=>null,coach=()=>null,measure=null,storage=device(),now=()=>Date.now(),sync=null}){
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
  // 카페가 새 틀로 다시 열리면(다른 기기의 기록을 받을 때) 다시 불린다. 받은 판을 들였는지는 카페가 무엇이든 저장하기 전에 본다.
  ready(value){
   if(closed)return;api=value;
   quiet(()=>sync?.ready(value));
   const {arrivedAt}=readLog(storage,owner);
   if(arrivedAt&&learningDay(arrivedAt)!==learningDay(now())&&api.state()?.phase==='arrival')api.abandonArrival();
  },
 });
 const off=onLang?.(()=>{if(!closed)quiet(()=>api?.setLang(pick()));});
 win.SYNKCafeHost=host;
 return {dispose(){
  if(closed)return;closed=true;api=null;off?.();quiet(()=>coach.release?.());quiet(()=>sync?.close());
  if(win.SYNKCafeHost===host)delete win.SYNKCafeHost;
 }};
}
