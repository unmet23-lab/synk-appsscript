// 첫날 끝 · 맞춤 앞면(1차)의 앱 쪽 다리. 구현 계획 docs/WORLD_첫날끝_1차_구현계획_20261119.md, 틀과의 약속 experiences/world-front/HOST.md.
// 서울행을 끝낸 학생(arrival.stage==='left')은 튜터 고르기 · 펠트 우리 동네 대신 이 틀을 홈으로 쓴다(결정 11-19 「심사 전으로 당겨」).
// 틀은 기록을 직접 읽거나 쓰지 않는다 — 이 다리가 서울행 기록 · 학습 계획 · 한글 답을 읽어 state를 짓고, 틀의 요청을 지금 앱 함수로 잇는다.
// 판별이 실패하거나 틀을 못 불러오면 조용히 물러나 지금 길(관문 · 튜터 · 동네)로 넘긴다 — 앞면이 앱 입구를 막으면 안 된다.
import {currentLang,onLang,t as worldText} from '../brand-opening/world-lang.mjs';
import {LOOK_FACES} from '../seoul-arrival/data.mjs';
import {lessonById} from './life-content.mjs';
import {createFrontClub} from './world-front-club.mjs';

// 스위치: 참이면 서울행을 끝낸 학생에게 앞면을 연다. 거짓이면 지금 길 그대로(로컬 확인은 ?frontAuto=1). 켜는 것도 끄는 것도 공개 한 번이다.
// 11-20 켬(유호님 11-19 「심사 전으로 당겨」 · 11-20 「지금 해봐」 — synk.im 선택 공개 f50ef5c7, 검수 world-front-공개2-20261120).
export const FRONT_AUTO=true;
const autoOn=(search=location.search)=>FRONT_AUTO||(['127.0.0.1','localhost'].includes(location.hostname)&&new URLSearchParams(search).get('frontAuto')==='1');
export const FRONT_MARK_KEY='synk.world.front.v1:';
const FRAME_WAIT_MS=15000;

/* ── 순수 함수(시험이 표로 본다) ── */
// 주소의 바로가기는 그 길 그대로 간다 — 서울행 seoulMode의 bypass와 같은 목록.
export function frontMode(search=''){
 const q=new URLSearchParams(search);
 if(q.get('school')==='1'||q.get('seoul')==='1'||q.get('drama')==='1'||q.get('me2')==='1'||q.get('cafe')==='1'||q.get('wardrobe')==='1'||q.has('exam')||q.has('tutor')||q.get('opening')==='off')return 'bypass';
 return null;
}
// Atlas 새 엔진(atlasNext)을 켠 주인은 계획이 새 엔진에서 나온다 — 앞면은 옛 계획을 읽으므로 그 주인은 새 엔진 입구로 보낸다(두 길 합치기는 Atlas 설계와 정한다).
export function frontEligible({auto=false,search='',arrival=null,blocked=false,newEngine=false}={}){
 if(!auto||blocked||newEngine||frontMode(search)==='bypass')return false;
 return arrival?.stage==='left';
}
// 하루는 새벽 4시에 바뀐다(밤늦게 1화를 끝낸 학생의 「오늘」이 자정에 끊기지 않게).
export const dayKey=at=>{const d=new Date(at-4*3600e3);return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;};
// 첫날부터 며칠째인가(첫날 = 1). 셋째 날부터는 「어제 · 둘째 날」 글을 쓰지 않는다.
export function dayIndex(arrival,now=Date.now(),first=firstDayAt(arrival)){
 if(!first)return 1;
 const a=new Date(first-4*3600e3),b=new Date(now-4*3600e3);
 const days=Math.round((Date.UTC(b.getFullYear(),b.getMonth(),b.getDate())-Date.UTC(a.getFullYear(),a.getMonth(),a.getDate()))/864e5);
 return Math.max(1,days+1);
}
export function firstDayAt(arrival){
 const scenes=Array.isArray(arrival?.scenes)?arrival.scenes:[];
 const wrap=scenes.find(s=>s.id==='s1e01.wrap')||scenes.find(s=>s.id==='day1.end');
 return wrap?.at||arrival?.updatedAt||null;
}
// 어느 화면으로 여나: 첫날은 끝 화면(끝을 본 뒤 다시 오면 첫날 맞춤), 둘째 날부터는 아침 한 번(목표) 뒤 맞춤.
// PC 창은 이야기가 없어 끝 화면 · 아침을 건너뛴다(첫날은 첫날 맞춤, 다음 날부터 맞춤).
// first: 첫날 시각. 기기 표에 처음 적은 값(mark.firstAt)이 있으면 그것과 기록 가운데 이른 쪽 — 서울행 기록이 나중에 바뀌어도(1화를 뒤늦게 봄 · 엄마 답) 날 수가 흔들리지 않게.
export function firstOf(arrival,mark={}){const a=firstDayAt(arrival),m=Number(mark?.firstAt)||null;return a&&m?Math.min(a,m):a||m;}
export function frontView({arrival=null,mark={},now=Date.now(),native=false}={}){
 const first=firstOf(arrival,mark),sameDay=!first||dayKey(first)===dayKey(now);
 if(native)return sameDay?'more':'front';
 if(sameDay)return mark.ended?'more':'end';
 return mark.day2?'front':'day2';
}
// 손님도 1화를 로그인 없이 한다(11-23 유호님 「1화까지는 열어두는거」) — 이 기기 손님 사본의 1화 기록도 그대로 센다.
export function recordOf(arrival){
 const b=arrival?.best?.s1e01||null,n=Math.min(3,b?.n||0),t2=!!b?.t2,tr=!!b?.tr;
 const scenes=Array.isArray(arrival?.scenes)?arrival.scenes:[];
 const mom=!!arrival?.momAnswer&&arrival.momAnswer!=='later';
 return {spoke:n+(t2?1:0)+(tr?1:0),n,t2,tr,mom,momAnswer:mom?(arrival.momAnswer==='ok'?'ok':'fix'):null,wrap:scenes.some(s=>s.id==='s1e01.wrap')};
}
// 내 사진 학생(arrival.photo==='me', 제2의 나 사진 시범)은 얼굴 원에 고른 사진을 쓴다. 주소(5분 서명)는 기록에 없어 다리가 그때그때 받아 photo로 넘긴다 — 못 받으면 얼굴 없이.
const ME_CROP={fx:.5,fy:.36,fw:.34,w:1152,h:1536};   // 서울행 app.mjs ME와 같은 값(기준 사진 세로 3:4)
export function studentOf(arrival,photo=null){
 const mine=arrival?.photo==='me',look=mine?null:arrival?.look||null,crop=look?LOOK_FACES[look]:null;
 const url=mine&&typeof photo==='string'&&/^https:\/\//.test(photo)?photo:null;
 return {name:arrival?.name||'',nameEn:arrival?.nameEn||'',nameCy:'',call:arrival?.call||'',from:arrival?.from||'',
  face:url||(look?`../seoul-arrival/assets/img/look-${look.replace('_','-')}.webp`:null),faceCrop:url?{...ME_CROP}:crop?{fx:crop.fx,fy:crop.fy,fw:crop.fw}:null,card:null};
}
// 할 일 하나 → 틀의 Item. 사진 · 다루는 것은 시안 10z6의 표(그 레슨이 실제로 가르치는 말), 표에 없는 것은 비워 둔다.
const PACK_PHOTO={greetings:'ph9-greet',cafe:'ph8-cafe',store:'ph6-store',directions:'ph3-way',plans:'ph3-plan',transit:'ph9-travel'};
const TOPIC={'greetings-expressions':'만남 · 감사 · 소개 · {m}분','cafe-expressions':'주문 · 매장 이용 · 포장 · {m}분','store-expressions':'가격 · 봉투 · 카드 결제 · {m}분',
 'directions-expressions':'위치 묻기 · 방향 · 주변 장소 · {m}분','plans-expressions':'약속 시간 · 장소 · 늦는 연락 · {m}분'};
const GAME={hangul:{photo:'ph9-hangul',topic:'소리 듣기 · 글자 고르기 · 따라 쓰기',kind:'한글 · {m}분',line:'한글부터 해요',lineTomorrow:'내일은 한글부터 해요'},
 rhythm:{photo:'ph3-rhythm',topic:'박자 맞춰 읽기'},runner:{photo:'ph3-rhythm',topic:'짧은 지시 듣기'}};
// 앞면에는 마스코트 이름이 든 말을 보이지 않는다(생활 원고의 마스코트 대사는 2단에서 고친다 — 구현 계획 7절).
// 12-17 튜터가 노야 · 유주로 바뀌었다. 퇴역한 옛 이름이 남은 원고도 앞면에 오르지 않게 함께 거른다.
const MASCOT=/몽글|노야|유주|까몽|마린/;
export function itemOf(entry,{label=e=>e?.label||''}={}){
 if(!entry)return null;
 const route=entry.route||'lesson',lesson=entry.lessonId?lessonById(entry.lessonId):null,game=route==='game'?GAME[entry.gameId]||null:null;
 const raw=String(entry.label||lesson?.title||'').trim(),title=route==='lesson'||route==='review'?raw:raw.split(' · ')[0];
 const kind=route==='game'?(game?.kind||'놀이 · {m}분'):route==='position'?'짧은 진단 · {m}분':route==='practice'?'짧은 연습 · {m}분':route==='mock'?'시험 형식 연습 · {m}분':'생활 한국어 · {m}분';
 const photo=lesson?PACK_PHOTO[lesson.packId]:route==='review'?PACK_PHOTO[entry.packId]:game?game.photo:route==='practice'?'ph3-read':['position','mock'].includes(route)?'ph6-exam':'ph3-read';
 const topic=TOPIC[entry.lessonId]||game?.topic||(route==='position'?'시작점 확인':route==='practice'?'짧은 글 읽기':null);
 let says=null;
 if(lesson&&route==='lesson'){const list=(lesson.expressions||[]).map(e=>e?.korean).filter(s=>typeof s==='string'&&s&&!MASCOT.test(s)).slice(0,3);says=list.length===3?list:null;}
 let ui='';try{ui=label(entry)||'';}catch{ui='';}
 return {token:entry.id||null,title,titleUi:ui&&ui!==raw?ui.split(' · ')[0]:title,kind,min:Number(entry.minutes)||null,reason:null,
  line:route==='position'?'처음 보는 문제로 짧게 확인해요.':game?.line||null,lineTomorrow:game?.lineTomorrow||null,photo,topic,says};
}
// 계획의 이유 코드 → 앞면 문장(시안 10z6과 같은 말). 표에 없는 코드는 엔진 문장 그대로.
const REASON_ORDER=[['plan.recheck','시험 목표에 맞춰 짧은 진단으로 시작점을 먼저 확인해요.'],['progress.prerequisite','한글부터 만나요. 소리를 듣고 글자를 고르며 읽는 법을 익혀요.'],
 ['progress.next','마친 레슨 바로 다음이에요. 처음 보는 표현이 나와요.'],['goal.declared','직접 고른 목표와 이어지는 활동이에요. 짧게 시작해 봐요.'],['practice.unseen','아직 안 해 본 것부터 해요.']];
export function reasonOf(plan){
 const codes=new Set(Array.isArray(plan?.reasons)?plan.reasons:[]);
 for(const [code,text] of REASON_ORDER)if(codes.has(code))return text;
 return typeof plan?.reason==='string'?plan.reason:'';
}
export function planState(plan,{label}={}){
 if(!plan?.selected)return {plan:null,alts:[]};
 const main=itemOf(plan.selected,{label});if(main)main.reason=reasonOf(plan);
 const alts=(Array.isArray(plan.alternatives)?plan.alternatives:[]).filter(e=>e&&e.id!==plan.selected.id).slice(0,2).map(e=>itemOf(e,{label}));
 return {plan:main,alts};
}
// 둘째 날 목표 → 학습 목표의 이유 값(학습 목표 창과 같은 값, world-learning-plan REASON_BROAD_GOAL 열쇠).
export const GOAL_REASONS=Object.freeze({travel:'travel',people:'people',life:'life',work:'work',culture:'culture',exam:'exam'});
// 둘째 날 목표 저장 규칙: 이유만 바꾸고 나머지(도움 방식 · 설명 길이 · 화면 설정)는 그대로 둔다. 시험 정보(종류 · 급 · 날짜 · 방식 · 주당 시간)가
// 저장된 학생이 시험 밖 목표를 고르면 코어 규칙상 시험 정보를 지워야 저장되므로, 앞면은 저장하지 않고 학습 목표 창으로 넘긴다({window:true}).
const EXAM_FIELDS=['examType','targetGrade','examDate','examMode','weeklyMinutes'];
export function goalPatch(saved,reason){
 const v=saved&&typeof saved==='object'?saved:{};
 if(reason!=='exam'&&EXAM_FIELDS.some(k=>v[k]!=null))return {window:true};
 return {values:{...v,reasons:[reason],primaryReason:reason,goal:null}};
}

/* ── 다리 ── */
// 둘째 날 목표 저장 값: 처음 동의하면 동의 전에 고른 동아리 튜터의 스타일(도움 방식 · 설명 길이)을 함께 넣고, 이미 동의한 학생의 값은 덮지 않는다
export function consentValues(profile,values,tutor){return profile?.consent?values:{...values,...(tutor&&typeof tutor==='object'?tutor:{})};}
export function createFrontEntry({client,life,home,worldUrl,launchGame,openLife,signIn,openStory,profile,storage=globalThis.localStorage,
 native=()=>false,guestArrival=()=>null,blocked=()=>false,newEngine=()=>false,bypass=()=>false,openSettings=null,hangulReading,setHangulReading,goalConsent=()=>({needed:true,label:'',note:''}),me2Photo=async()=>null,schoolOn=()=>false}){
 const owner=()=>client().snapshot?.accountId||'guest';
 let session=null;
 // 내 사진 주소: 4분 안에 받은 것은 다시 쓰고(서명 주소는 5분), 못 받았으면 1분 뒤에 다시 묻는다. late = 이 요청을 이미 2.5초 기다렸다.
 const PHOTO_FRESH_MS=240000,PHOTO_RETRY_MS=60000,PHOTO_WAIT_MS=2500;
 let shot=null;
 function photoOf(who){
  const s=shot;
  if(s?.who===who&&(s.ask||Date.now()-s.at<(s.url?PHOTO_FRESH_MS:PHOTO_RETRY_MS)))return s.ask||Promise.resolve(s.url);
  const next={who,url:null,at:0,ask:null,late:false};shot=next;
  next.ask=Promise.resolve().then(()=>me2Photo()).then(u=>typeof u==='string'&&/^https:\/\//.test(u)?u:null,()=>null).then(u=>{next.url=u;next.at=Date.now();next.ask=null;return u;});
  return next.ask;
 }
 const accountArrival=()=>{try{return life.progress?.arrival?.()??null;}catch{return null;}};
 const arrivalOf=who=>who==='guest'?guestArrival():accountArrival();
 const markKey=who=>`${FRONT_MARK_KEY}${who}`;
 function readMark(who){try{const v=JSON.parse(storage.getItem(markKey(who))||'null');return v&&typeof v==='object'?v:{};}catch{return {};}}
 function writeMark(who,patch){try{storage.setItem(markKey(who),JSON.stringify({...readMark(who),...patch}));}catch{/* 사생활 창: 이번에는 화면만 넘어간다 */}}
 const on=()=>autoOn();
 // 학교(world-school-entry)가 홈이 되는 주인에게는 앞면도 동아리장 알림도 없다 — 서울행 내 길에 아무도 받지 않는 「답하기」가 남지 않게(교차 검수 12-04 P1).
 const school=()=>{try{return !!schoolOn();}catch{return false;}};
 // 서울행 도중(아직 stage가 left가 아님)에 「끝나면 앞면으로 가나」 — 서울행 끝 단추 글을 고를 때 쓴다(자격에서 서울행 단계만 뺀 것).
 function soon(){
  try{if(bypass()||school())return false;return frontEligible({auto:on(),search:location.search,arrival:{stage:'left'},blocked:!!blocked(),newEngine:!!newEngine(owner())});}catch{return false;}
 }
 function free(){
  // 로그인을 다녀온 바로가기(드라마 · 제2의 나 · 옷장 · 시험)는 주소에 없고 앱의 표에만 남는다 — 그것도 지금 길로 보낸다.
  try{if(bypass()||school())return false;return frontEligible({auto:on(),search:location.search,arrival:arrivalOf(owner()),blocked:!!blocked(),newEngine:!!newEngine(owner())});}catch{return false;}
 }
 const education=()=>life.education||null;
 function profileOf(){try{return life.progress?.learningProfile?.()?.profile||null;}catch{return null;}}
 // 계정에 저장된 목표(다른 기기나 학습 목표 창에서 고른 것) → 앞면 목표 열쇠. 기기 표에 목표가 없을 때 쓴다.
 function accountGoal(){
  const p=profileOf();if(!p?.consent)return '';
  const v=p.values||{},r=v.primaryReason||(Array.isArray(v.reasons)&&v.reasons.length===1?v.reasons[0]:null);
  return Object.keys(GOAL_REASONS).find(k=>GOAL_REASONS[k]===r)||'';
 }
 function currentPlan(){try{education()?.refresh?.();return education()?.metrics?.().plan||null;}catch{return null;}}
 // 동아리장 알림 → 튜터 → 실력 파악(world-front-club.mjs, 11-24). 서울행 내 길은 부모 창의 SYNKFrontClub에 알림을 띄울지 묻고 「답하기」를 남긴다(asked).
 let asked=null;
 const viewAfter=who=>{const mark=readMark(who);let v=frontView({arrival:arrivalOf(who),mark,native:!!native()});if(v==='day2'&&!mark.goal&&accountGoal())v='front';return v;};
 const club=createFrontClub({same:()=>same(),owner,readMark,writeMark,education,progress:()=>life.progress,lang:currentLang,openPlan:token=>host.open(token),
  plan:()=>{const raw=currentPlan(),{plan:main}=planState(raw,{label:entry=>home.planLabel?.(entry)||entry?.label||''});return main?{...main,route:raw?.selected?.route||null,gameId:raw?.selected?.gameId||null}:null;},
  stateOf:async()=>{const v=viewAfter(owner());if(session)session.view=v;return await stateOf(v);}});
 const withClub=state=>state&&({...state,club:{tutor:club.tutorOf(owner()),answer:club.answerOf(owner()),note:['more','front'].includes(state.view)?club.noteOf(owner(),state.plan,state.hangul):null}});
 // 새 길 주인(newEngine)에게는 앞면이 열리지 않는다. 그 주인에게 알림을 띄우면 서울행 내 길에 아무도 받지 않는 「답하기」가
 // 남으므로, 앞면 자격(frontEligible)과 같은 판정으로 알림도 띄우지 않는다(B 전 묶음 18).
 if(typeof window!=='undefined')window.SYNKFrontClub=Object.freeze({needed:()=>{try{return !!on()&&!school()&&!newEngine(owner())&&!club.doneOf(owner());}catch{return false;}},ask:()=>{asked='club';},
  note:()=>{try{return club.road.note(owner());}catch{return null;}},dropped:()=>{try{return club.road.dropped(owner());}catch{return false;}},drop:()=>{try{club.road.drop(owner());}catch{/* 못 적으면 다음에 또 내려온다 */}}});
 // 앞면에 주는 state는 모두 여기를 거쳐 동아리 · 튜터 줄(club)을 얹는다(맞춤 화면으로 가는 길이 여럿이라 한 곳에서)
 async function stateOf(view){return withClub(await stateBase(view));}
 async function stateBase(view){
  const who=owner(),arrival=arrivalOf(who),guest=who==='guest',pc=!!native();
  // 앞면은 사진을 오래 기다리지 않는다. 2.5초 안에 못 받으면 얼굴 없이 그리고, 받은 사진은 다음에 화면을 지을 때 들어간다.
  // 늦게 온 사진으로 화면을 다시 그리지 않는다 — 틀이 화면 안에서 넘긴 단계 · 열린 판 · 동아리 대화가 처음으로 돌아가기 때문이다.
  // 한 요청은 한 번만 기다린다. 이미 2.5초를 넘긴 요청이 아직 걸려 있으면 바로 얼굴 없이 그린다.
  let photo=null;
  if(!guest&&arrival?.photo==='me'){
   const ask=photoOf(who),cur=shot;
   if(!cur?.late||!cur.ask){photo=await Promise.race([ask,new Promise(res=>setTimeout(()=>res(undefined),PHOTO_WAIT_MS))]);if(photo===undefined){photo=null;if(cur?.ask)cur.late=true;}}
  }
  let hangul='ask';try{const answer=await hangulReading(who);hangul=answer?.answer==='new'?'new':answer?.answer==='reads'?'reads':'ask';}catch{hangul='ask';}
  const mark=readMark(who);
  const {plan,alts}=planState(currentPlan(),{label:entry=>home.planLabel?.(entry)||entry?.label||''});
  let consent={needed:true,label:'',note:''};try{consent={...consent,...(goalConsent()||{})};}catch{}
  // 이미 학습 목표 저장에 동의한 학생에게는 체크 상자를 다시 그리지 않는다(학습 목표 창과 같다).
  if(profileOf()?.consent)consent={...consent,needed:false};
  return {view,lang:currentLang(),who:pc?'pc':guest?'guest':'login',dream:arrival?.dream||'idol',student:studentOf(arrival,photo),record:recordOf(arrival),
   day:dayIndex(arrival,Date.now(),firstOf(arrival,mark)),recordToday:wrapToday(arrival),hangul,after:!!mark.after,goal:view==='front'?(accountGoal()||mark.goal||''):'',step:'',plan,alts,today:todayOf(arrival,mark,{guest,pc,view}),position:null,consent,reduced:!!home.state?.reduced};
 }
 // 「오늘 한 것」: 있는 사실만. card · lines · heard · mom은 틀이 세 언어 글로 쓰고, practice는 그 활동의 화면 언어 이름을 그대로 쓴다.
 // 1화를 오늘 봤나(둘째 날 이후 「이야기」로 1화를 보고 돌아온 학생은 그 기록을 「오늘 한 것」으로)
 function wrapToday(arrival){const w=(Array.isArray(arrival?.scenes)?arrival.scenes:[]).find(x=>x.id==='s1e01.wrap');return !!w?.at&&dayKey(w.at)===dayKey(Date.now());}
 function todayOf(arrival,mark,{guest,pc,view}){
  const rows=[];
  if(arrival?.name&&!pc)rows.push({key:'card',label:'학생증'});
  const r=recordOf(arrival);
  if(r.spoke>0)rows.push({key:'lines',label:`1화 · ${r.spoke}줄`});
  else if(r.wrap)rows.push({key:'heard',label:'1화 끝까지 들음'});
  if(r.mom)rows.push({key:'mom',label:'엄마에게 답장'});
  if(mark.after&&mark.afterEntry&&view!=='front'){let label='';try{label=home.planLabel?.(mark.afterEntry)||'';}catch{}rows.push({key:'practice',label:(label||mark.afterEntry.label||'').split(' · ')[0]});}
  return rows;
 }
 // 첫 연습을 「마쳤나」: 레슨은 연 뒤에 끝낸 기록이 있어야 하고, 그 밖의 활동은 엔진이 다음 추천으로 넘어갔어야 한다(연 것만으로는 적지 않는다).
 function finished(pending){
  const {entry,at}=pending;
  if(entry.route==='lesson'&&entry.lessonId){try{const done=life.progress?.lessonState?.(entry.lessonId)?.completedAt,t=typeof done==='number'?done:Date.parse(done);return Number.isFinite(t)&&t>=at-1000;}catch{return false;}}
  // 레슨이 아닌 활동(놀이 · 짧은 연습 · 진단 · 복습 · 시험 형식)은 끝낸 기록을 따로 읽지 못한다 — 연 뒤에 엔진의 추천이 바뀌었을 때만 마친 것으로 본다.
  const now=currentPlan()?.selected?.id||null;
  return !!pending.before&&!!now&&now!==pending.before;
 }
 async function show(view){
  const s=session;if(!s?.api)return;
  const who=owner();s.view=view;
  try{const next=await stateOf(view);if(session===s&&s.view===view&&owner()===who&&s.owner===who)s.api.show(next);}catch(error){console.warn('Front state failed',error);}
 }

 /* ── 틀 ── 서울행과 같은 전체 화면 dialog. 레슨 · 게임 시트(#world-panel)는 그 위에 모달로 뜨고, 닫히면 앞면을 다시 그린다 */
 function mount(){
  if(session?.dialog)return session;
  const dialog=document.createElement('dialog');dialog.id='front-layer';dialog.className='seoul-layer front-layer';
  const frame=document.createElement('iframe');frame.title=worldText('app.name');frame.setAttribute('allow','autoplay');frame.className='seoul-frame';frame.src=worldUrl('world-front/');
  dialog.append(frame);document.body.append(dialog);
  const s={dialog,frame,api:null,owner:owner(),view:null,closing:false};session=s;
  s.ready=new Promise(res=>{s.markReady=res;});
  dialog.addEventListener('cancel',event=>event.preventDefault());
  dialog.addEventListener('close',()=>{if(!s.closing&&dialog.isConnected)try{dialog.showModal();}catch{}});
  try{dialog.showModal();}catch{dialog.show();}
  window.SYNKFrontHost=host;
  const panel=document.querySelector('#world-panel');
  s.onPanelClose=()=>setTimeout(()=>{
   if(session!==s||panel?.open)return;
   s.settings=false;
   const pending=s.pending;s.pending=null;
   const mine=!!pending&&s.owner===owner();
   if(mine&&['end','more','off'].includes(pending.view)&&!readMark(s.owner).after&&finished(pending))
    writeMark(s.owner,{after:true,afterEntry:{id:pending.entry.id,label:pending.entry.label||'',route:pending.entry.route,lessonId:pending.entry.lessonId||null,gameId:pending.entry.gameId||null,skillId:pending.entry.skillId||null}});
   // 앞면에서 연 활동을 닫고 왔을 때만 첫날 끝 → 첫날 맞춤, 둘째 날 아침 → 맞춤으로 넘긴다. 다른 시트(기록 옮기기 · 로그인 · 알림)가 닫히면 같은 화면을 다시 그린다.
   // 학습 목표 창(시험 정보가 있는 학생이 목표를 바꿀 때 연다)에서 목표를 저장하고 닫았으면 둘째 날 질문을 끝낸 것으로 본다.
   if(!pending&&s.view==='day2'&&accountGoal()){writeMark(s.owner,{day2:true});s.view='front';}
   if(mine&&(s.view==='end'||s.view==='off'))writeMark(s.owner,{ended:true});
   if(mine&&s.view==='day2')writeMark(s.owner,{day2:true});
   void show(pending?(s.view==='end'||s.view==='off'?'more':s.view==='day2'?'front':s.view):s.view);
  },0);
  panel?.addEventListener('close',s.onPanelClose);
  return s;
 }
 function drop(){
  const s=session;if(!s)return;session=null;s.closing=true;club.stop();
  document.querySelector('#world-panel')?.removeEventListener('close',s.onPanelClose);
  try{s.dialog.close();}catch{}s.dialog.remove();
  if(window.SYNKFrontHost===host)delete window.SYNKFrontHost;
 }
 // 관문을 지난 뒤(onEnter) 부른다. 앞면 학생이면 틀을 올리고 참을 돌려준다.
 async function enter(){
  onIdentity();
  if(!free())return false;
  const who=owner(),mark=readMark(who),arrival=arrivalOf(who);
  if(!mark.firstAt){const at=firstDayAt(arrival)||Date.now();writeMark(who,{firstAt:at});mark.firstAt=at;}
  let view=frontView({arrival,mark,native:!!native()});
  // 다른 기기에서 이미 목표를 골랐으면 둘째 날 아침의 목표 질문을 다시 하지 않는다.
  if(view==='day2'&&!mark.goal&&accountGoal())view='front';
  if(asked==='club'&&!club.doneOf(who))view='club';asked=null;
  const s=mount();
  const api=await Promise.race([s.ready,new Promise(res=>setTimeout(()=>res(null),FRAME_WAIT_MS))]);
  if(!api||session!==s||owner()!==who){if(session===s)drop();return false;}
  await show(view);
  return true;
 }
 // 주인이 바뀌었으면 틀을 내리고 참을 돌려준다(앱은 그때 관문 뒤 갈 곳을 다시 정한다).
 function onIdentity(){if(session&&session.owner!==owner()){drop();return true;}return false;}
 onLang(code=>{
  try{session?.api?.setLang(code);}catch{}if(session?.frame)session.frame.title=worldText('app.name',undefined,code);
  // 「나」로 연 설정에서 언어를 바꾸면 홈이 설정을 튜터 판으로 다시 그린다 — 앞면의 설정(내 계정 단추 · 튜터 단추 없음)으로 다시 연다.
  const s=session;if(s?.settings&&typeof openSettings==='function')setTimeout(()=>{if(session===s&&s.settings&&document.querySelector('#world-panel')?.open&&document.querySelector('#world-panel input[name="world-lang"]')){try{openSettings();}catch{}}},0);
 });

 /* ── 부모 통로 ── 틀(같은 출처)이 부른다. 요청한 때의 주인이 지금 주인일 때만 쓴다 */
 const same=()=>!!session&&session.owner===owner();
 const host=Object.freeze({
  ready(api){const s=session;if(!s)return;s.api=api;try{api.setLang(currentLang());}catch{}s.markReady(api);},
  ...club.host,
  async answerHangul(value){
   // 관문의 한글 질문과 같은 질문이라 출처 값도 'question'이다(학습 기록이 받는 값만 쓴다).
   if(!same()||!['reads','new'].includes(value))return null;
   const s=session,who=owner();
   // 실패 알림은 틀이 띄운다(앱 알림은 앞면 모달 아래에 가린다).
   try{await setHangulReading(value,who,{via:'question'});}catch(error){return {error:error?.message||'save'};}
   if(session!==s||!same()||owner()!==who)return null;
   return stateOf(s.view);
  },
  async chooseGoal(goal,{consent=false}={}){
   if(!same())return null;
   const who=owner();
   if(goal==='later_'){writeMark(who,{day2:true,goal:'later_'});session.view='front';return stateOf('front');}
   const reason=GOAL_REASONS[goal];if(!reason)return null;
   const progress=life.progress;
   let profile=null;try{profile=progress?.learningProfile?.()?.profile||null;}catch{profile=null;}
   if(!consent&&!profile?.consent)return {error:'needConsent'};
   // 앞면에는 시험 칸이 안 보이므로 시험 정보를 몰래 지우지 않고, 시험 칸이 보이는 학습 목표 창을 연다(goalPatch). 창이 실제로 떴을 때만 goalWindow.
   const patch=goalPatch(profile?.values,reason);
   if(patch.window){try{education()?.open?.();}catch{}return document.querySelector('#world-panel')?.open?{error:'goalWindow'}:{error:'save'};}
   // 처음 동의하면 동의 전에 고른 동아리 튜터의 스타일(도움 방식 · 설명 길이)도 함께 저장한다(world-front-club.mjs valuesOf)
   try{progress.updateLearningProfile({consent:true,expectedRevision:profile?.revision,values:consentValues(profile,patch.values,club.valuesOf(who))});}
   catch(error){return {error:error?.message||'save'};}
   window.__synkWorldMe?.me.pick('aim',reason); // SYNK 앱들이 함께 쓰는 상자(world-me.js)
   writeMark(who,{day2:true,goal});session.view='front';
   return stateOf('front');
  },
  async bye(){if(!same())return null;writeMark(owner(),{ended:true});session.view='off';return null;},
  async more(){if(!same())return null;writeMark(owner(),{ended:true});session.view='more';return stateOf('more');},
  async seen(key){if(!same())return null;if(key==='day2')writeMark(owner(),{day2:true});return null;},
  async open(token){
   if(!same())return null;
   const plan=currentPlan(),entry=[plan?.selected,...(plan?.alternatives||[])].find(e=>e?.id===token);
   if(!entry)return null;
   const s=session;s.pending={entry,at:Date.now(),view:s.view,before:plan?.selected?.id||null};
   try{await launch(entry);}catch(error){if(s.pending?.entry===entry)s.pending=null;throw error;}
   // 시트가 뜨지 않았으면(준비 실패 · 취소) 남긴 기록을 지운다 — 다른 시트가 닫힐 때 첫날 끝을 넘기지 않게.
   if(s.pending?.entry===entry&&!document.querySelector('#world-panel')?.open)s.pending=null;
   return null;
  },
  // 「이야기」는 서울행 자기 창을 띄운다(#world-panel이 아니다) — 닫히면 1화 기록 · 엄마 답이 바뀌었을 수 있어 새 state를 돌려준다.
  async openStory(){
   if(!same()||native())return null;
   const s=session,who=owner();s.pending=null;
   try{await openStory?.();}catch{}
   if(session!==s||owner()!==who)return null;
   if(asked==='club'&&!club.doneOf(who)){asked=null;s.view='club';return await stateOf('club');}asked=null;
   return stateOf(s.view);
  },
  async openTab(tab){if(!same())return null;session.pending=null;if(tab==='learn')return openLife('packs');if(tab==='play')return home.showPlay?.();return null;},
  async openAll(){if(!same())return null;session.pending=null;try{return education()?.position?.();}catch{return null;}},
  // 「나」: 설정(화면 언어 · 소리 · 움직임)을 열고 그 아래에 내 계정(로그인했으면) 또는 로그인 단추를 둔다. 설정을 못 열면 내 계정.
  async openMe(){if(!same())return null;const s=session;s.pending=null;if(typeof openSettings==='function'){try{if(openSettings()){s.settings=true;return null;}}catch{}}return profile?.();},
  async signIn(){if(session)session.pending=null;return signIn?.();}
 });
 // 고른 활동 열기 — 학습 화면 launch(world-learning-ui.mjs)와 같은 갈래. 첫날에는 목표 창을 거치지 않는다(네 갈래 검토 12절 ③).
 function launch(entry){
  const ed=education();
  if(entry.route==='game')return launchGame(entry.gameId);
  if(entry.route==='review')return openLife('reviewStart',entry.lessonId,entry.reviewIds);
  if(entry.route==='practice')return ed?.practice?.(entry.skillId);
  if(entry.route==='position')return ed?.position?.({start:true});
  if(entry.route==='mock')return ed?.mock?.();
  return openLife('start',entry.lessonId);
 }
 return Object.freeze({on,soon,free,enter,drop,onIdentity,active:()=>!!session,host});
}
