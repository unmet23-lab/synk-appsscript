// 새솔대학교 학교 화면(experiences/school-front/)의 앱 쪽 다리. 약속은 experiences/school-front/HOST.md, 설계는 docs/WORLD_학교프론트_설계_20261108.md.
// 서울행을 끝낸 학생(arrival.stage==='left')과 ?school=1은 튜터 고르기 · 펠트 우리 동네 · 맞춤 앞면 대신 이 학교 화면을 홈으로 쓴다.
// 맞춤 앞면(world-front-entry.mjs)과 달리 Atlas 신판 주인에게서도 꺼지지 않는다 — 신판 한 길의 홈이 이 학교 화면이다.
// 틀은 학습 기록을 직접 읽거나 쓰지 않는다. 이 다리가 서울행 기록 · 학습 계획 · 생활 진도를 읽어 state를 짓고, 틀의 요청을 지금 앱 함수로 잇는다.
// 판별이 실패하거나 틀을 못 불러오면 조용히 물러나 지금 길(관문 · 앞면 · 튜터 · 동네)로 넘긴다 — 학교가 앱 입구를 막으면 안 된다.
import {currentLang,onLang,setLang} from '../brand-opening/world-lang.mjs';
import {onPref,setPref,getPref} from '../brand-opening/world-sound.mjs';
import {homeTutorDays} from '../brand-opening/home-tutor-days.mjs';
import {LOOK_FACES} from '../seoul-arrival/data.mjs';
import {꿈바꾸기닫힘,진도칸읽기} from '../drama/s1/진도기록.mjs';
import {LESSONS} from './life-content.mjs';
import {lifeExpressionText} from './life-content-lang.mjs';
import {isCafeLesson,CAFE_COMPOSE_ID} from './cafe-activity.mjs';
import {REMINDER_POLICY,readReminderState,updateReminderSettings} from './world-reminders.mjs';
import {GOAL_REASONS,goalPatch} from './world-front-entry.mjs';
import {createKeep4Host} from './keep4/keep4-host.mjs';
import {keep4ProfileChange,keep4SkipLine} from './keep4/keep4-core.mjs';
import {sendWorldAction} from './world-core-action.mjs';

// 스위치: 참이면 서울행을 끝낸 학생에게 학교를 연다. 거짓이면 ?school=1만(로컬 확인은 ?schoolAuto=1). 켜는 것도 끄는 것도 공개 한 번이다.
export const SCHOOL_AUTO=true;
export const SCHOOL_PREFS_KEY='synk.world.school.prefs.v1:';
export const SCHOOL_TOPIK4_KEY='synk.world.school.topik4.v1:';
// 학교 사람의 말한 기록(school-people-lines.mjs SAID_PREFIX와 같은 열쇠). 내 기록 지우기 · 손님 사본 지우기에 넣는다(HOST.md 5절).
export const SCHOOL_SAID_KEY='synk.world.said.v1:';
const FRAME_WAIT_MS=15000,FRAME_SLOW_MS=45000,FRAME_STAND_MS=10000,FRAME_ASK_MS=500,FRAME_NOTE_MS=3000,REFRESH_MS=120;
const PHOTO_FRESH_MS=240000,PHOTO_RETRY_MS=60000,PHOTO_WAIT_MS=2500;
const DAY=86400000;
const LANGS=['ko','en','mn'],LEVELS=['word','easy','normal'],DREAMS=['idol','actor'],CALLS=['누나','언니','선배'];
// 학교 알림 종이의 선택지 = WORLD 알림 정책(world-reminders.mjs REMINDER_POLICY.hours) + 'auto'(알아서 · 최근 공부 시간대, 없으면 저녁 7시) + 0(안 받음).
// null은 'auto'로 받는다. 정책 밖 시각(19 · 21 같은 고정값)은 거절한다 — 학교가 WORLD가 지키지 못할 시각을 약속하지 않게.
const REMINDER_HOURS=Object.freeze([0,...REMINDER_POLICY.hours,'auto']);
const reminderChoice=hour=>hour===null?'auto':REMINDER_HOURS.includes(hour)?hour:undefined;
// Date가 나타낼 수 있는 끝(±8.64e15ms). 넘는 시각은 toISOString이 RangeError를 던져 학교 화면 전체가 읽기 실패로 떨어진다.
const MAX_DATE_MS=8640000000000000;
const SCHOOL_LABELS=Object.freeze({ko:'새솔대학교',en:'Saesol University',mn:'Сэсол их сургууль'});
// 학교를 기다리는 어두운 화면에 3초 뒤 뜨는 한 줄. 모양을 여기 두어 이 파일 하나만 새로 받아도 글이 제 모양으로 선다.
// 바탕을 깔아, 덜 그려진 학교 틀과 겹치지 않게 한다. 시작하다 깨진 학교는 host.fail()로 알려 바로 물러난다.
const WAIT_NOTES=Object.freeze({ko:'학교를 불러오고 있어요',en:'Loading your school…',mn:'Сургуулийг ачаалж байна…'});
const WAIT_NOTE_STYLE='position:absolute;inset:0;display:grid;place-content:center;margin:0;padding:32px;background:#05060c;color:rgba(250,250,249,.76);font-size:16px;font-weight:550;line-height:1.6;text-align:center;word-break:keep-all;text-wrap:balance';
const GAME_IDS=new Set(['runner','rhythm','hangul','order','entry','blank','snap','racing','rally','subway','board','drama']);
const PC_CLOSED=new Set(['speaking','drama']);
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const list=value=>Array.isArray(value)?value:[];
// 마친 화: 진도 기록 모듈이 읽은 epDone에서 회차 이름(s1e02 …)인 칸만. 8화 뒤 표시(after8)는 회차가 아니라 뺀다.
// 2화부터는 장면 이름이 scenes에 남지 않아, 학교는 이 칸으로 어느 회차를 봤고 누구를 만났는지 안다.
const doneEpisodes=arrival=>Object.fromEntries(Object.entries(진도칸읽기(arrival).epDone).filter(([id])=>/^s1e\d{2}$/.test(id)));
const text=(value,max=200)=>typeof value==='string'?value.trim().slice(0,max):'';
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const DATE_RE=/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const validDate=value=>typeof value==='string'&&DATE_RE.test(value)&&new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
const dateMs=value=>finite(value)&&value>0&&value<=MAX_DATE_MS;
const localKey=(at,tzOffset)=>{const v=at+(finite(tzOffset)?tzOffset:0)*60000;return new Date(Math.min(MAX_DATE_MS,Math.max(-MAX_DATE_MS,finite(v)?v:0))).toISOString().slice(0,10);};

/* ── 순수 함수(시험이 표로 본다) ── */
// 주소: ?school=1은 스위치와 상관없이 연다. ?school=0과 다른 바로가기(서울행 seoulMode의 bypass와 같은 목록)는 그 길 그대로 간다.
export function schoolMode(search=''){
 const q=new URLSearchParams(search);
 if(q.get('school')==='1')return 'force';
 // 내 4급 바로가기(/world/?keep4=1)도 ?school=1처럼 학교를 연다. 막힌 계정은 schoolEligible이 거른다.
 if(q.get('keep4')==='1')return 'force';
 if(q.get('school')==='0'||q.get('seoul')==='1'||q.get('drama')==='1'||q.get('me2')==='1'||q.get('cafe')==='1'||q.get('wardrobe')==='1'||q.has('exam')||q.has('tutor')||q.get('opening')==='off')return 'bypass';
 return null;
}
// 내 4급 바로가기의 표시(장 만들 것 8): 로그인은 전체 쪽 이동이라 돌아온 주소에 쿼리가 없어, 이 탭에 30분 동안 표시를 남긴다(DRAMA_PENDING과 같은 꼴).
export const KEEP4_PENDING='synk.world.keep4.pending';
export const KEEP4_PENDING_MS=30*60000;
/** 주소와 탭 표시를 읽는다 → {pending, strip(주소에서 keep4를 지울지), mark(새로 적을 시각 또는 null), drop(표시를 지울지)}. */
export function readKeep4Mark({search='',storedAt=null,now=Date.now()}={}){
 const q=new URLSearchParams(search),asked=q.get('keep4')==='1',strip=q.has('keep4');
 if(asked)return {pending:true,strip,mark:now,drop:false};
 // 주소가 다른 길(?school=1 · ?school=0, 서울행 · 드라마 · 제2의 나 · 카페 · 옷장 · 시험 · 튜터 바로가기, 알림 자리)을 부르면 그 길이 이기고 남은 표시는 지운다.
 // 로그인을 거쳐 돌아온 주소에는 쿼리가 없으니 그때는 표시를 지키고, 새로 연 다른 바로가기가 학교와 「내 4급」으로 덮이지 않게 한다.
 if(schoolMode(search)!==null||q.has('reminder'))return {pending:false,strip,mark:null,drop:storedAt!=null};
 const at=Number(storedAt);
 if(Number.isFinite(at)&&at>0&&now-at>=0&&now-at<KEEP4_PENDING_MS)return {pending:true,strip,mark:null,drop:false};
 return {pending:false,strip,mark:null,drop:storedAt!=null};
}
export function schoolEligible({auto=false,search='',arrival=null,blocked=false,keep4=false}={}){
 if(blocked)return false;
 // 내 4급 표시(바로가기, 내 길의 「내 4급」 줄)는 ?school=1처럼 학교를 연다. 막힌 계정은 위에서 거른다.
 if(keep4)return true;
 const mode=schoolMode(search);
 if(mode==='bypass')return false;
 if(mode==='force')return true;
 if(!auto)return false;
 return arrival?.stage==='left';
}
// Atlas 신판 홈 줄의 이유(why.code) → 학교 사람 말의 이유 코드(school-people-lines.mjs REASON_KIND). 표에 없는 코드는 넣지 않는다.
const WHY_REASON=Object.freeze({'host.resume':'progress.resume','host.prerequisite':'progress.prerequisite','host.homework':'plan.homework','goal.homework':'plan.homework',
 'host.recheck':'plan.recheck','host.start':'plan.recheck','host.form':'exam.form','goal.interest':'interest.declared','unit.shaky':'activity.retry','fact.missed':'activity.retry',
 'unit.new':'progress.next','host.next':'progress.next','host.writing':'progress.next','host.writing.start':'progress.next','host.speaking':'progress.next','host.speaking.again':'progress.next'});
export function reasonOfWhy(code,route){
 if(code==='unit.due'||code==='fact.bridge')return route==='review'?'review.due':'practice.review';
 return WHY_REASON[code]||null;
}
// Atlas 신판 홈 줄의 이유(why.code) → 학교 첫 화면 이유 한 줄(세 언어). 코드가 있으면 이 글을 쓴다 — 한국어 원문을 en · mn 칸에 베끼지 않게(교차 검수 12-04 P2).
const REASON_CODE=Object.freeze({
 'host.resume':{ko:'하다 만 것을 이어서 해요.',en:'Pick up where you left off.',mn:'Дутуу үлдсэнээ үргэлжлүүлье.'},
 'host.prerequisite':{ko:'다음으로 가기 전에 꼭 필요한 것부터 해요.',en:'First, what you need before moving on.',mn:'Цааш явахаас өмнө хэрэгтэйгээс нь эхэлье.'},
 'host.homework':{ko:'오늘 할 숙제예요.',en:'This is today’s homework.',mn:'Энэ бол өнөөдрийн гэрийн даалгавар.'},
 'goal.homework':{ko:'오늘 할 숙제예요.',en:'This is today’s homework.',mn:'Энэ бол өнөөдрийн гэрийн даалгавар.'},
 'host.recheck':{ko:'지금 어디쯤인지 짧게 확인해요.',en:'A short check of where you are now.',mn:'Одоо хаана явааг тань товч шалгая.'},
 'host.start':{ko:'지금 어디쯤인지 짧게 확인해요.',en:'A short check of where you are now.',mn:'Одоо хаана явааг тань товч шалгая.'},
 'host.form':{ko:'시험 문제 모양에 익숙해지는 연습이에요.',en:'Practice to get used to how the exam looks.',mn:'Шалгалтын даалгаврын хэлбэрт дасах дасгал.'},
 'goal.interest':{ko:'좋아한다고 한 것으로 골랐어요.',en:'Picked from what you said you like.',mn:'Таны дуртай гэснээс сонголоо.'},
 'unit.shaky':{ko:'지난번에 헷갈린 것을 다시 해 봐요.',en:'Another go at what tripped you up last time.',mn:'Өмнө нь андуурснаа дахин хийж үзье.'},
 'fact.missed':{ko:'지난번에 헷갈린 것을 다시 해 봐요.',en:'Another go at what tripped you up last time.',mn:'Өмнө нь андуурснаа дахин хийж үзье.'},
 'unit.new':{ko:'다음으로 배울 차례예요.',en:'This is what you learn next.',mn:'Дараа нь сурах зүйл энэ.'},
 'host.next':{ko:'다음으로 배울 차례예요.',en:'This is what you learn next.',mn:'Дараа нь сурах зүйл энэ.'},
 'host.writing':{ko:'오늘은 써 보는 차례예요.',en:'Today it’s time to try writing.',mn:'Өнөөдөр бичиж үзэх ээлж.'},
 'host.writing.start':{ko:'오늘은 써 보는 차례예요.',en:'Today it’s time to try writing.',mn:'Өнөөдөр бичиж үзэх ээлж.'},
 'host.speaking':{ko:'오늘은 말해 보는 차례예요.',en:'Today it’s time to try speaking.',mn:'Өнөөдөр ярьж үзэх ээлж.'},
 'host.speaking.again':{ko:'오늘은 말해 보는 차례예요.',en:'Today it’s time to try speaking.',mn:'Өнөөдөр ярьж үзэх ээлж.'},
 'unit.due':{ko:'잊기 전에 다시 볼 때가 됐어요.',en:'Time to look again before you forget.',mn:'Мартахаас өмнө дахин харах цаг боллоо.'},
 'fact.bridge':{ko:'잊기 전에 다시 볼 때가 됐어요.',en:'Time to look again before you forget.',mn:'Мартахаас өмнө дахин харах цаг боллоо.'},
});
const HANGUL_RE=/[가-힣]/;
const rowId=row=>row?.open?.id||row?.activityId||row?.id||null;
// education.metrics().plan(신판 createWorldTodayPlan · 구판 createWorldLearningPlan) → HOST.md 3절의 plan. 없는 값은 비워 둔다.
export function mapAtlasPlanToSchool(rawPlan,{lang='ko',label=null,today=null}={}){
 const raw=object(rawPlan)?rawPlan:{},selected=object(raw.selected)?raw.selected:null;
 if(!selected)return {selected:null,reason:typeof raw.reason==='string'?raw.reason:'',reasons:[]};
 const title=text(selected.title)||text(selected.label).split(' · ')[0]||'';
 let localized='';if(typeof label==='function'){try{localized=text(label(selected));}catch{localized='';}}
 localized=localized.split(' · ')[0];
 const minutes=Number(selected.minutes);
 const out={id:selected.id||null,token:selected.id||null,route:typeof selected.route==='string'?selected.route:'lesson',
  lessonId:selected.lessonId||null,packId:selected.packId||null,gameId:selected.gameId||null,skillId:selected.skillId||null,routeId:selected.routeId||null,
  reviewIds:list(selected.reviewIds).filter(id=>typeof id==='string'),label:text(selected.label)||title,title,
  ...(localized&&localized!==title?{titleUi:{[lang]:localized}}:{}),minutes:Number.isFinite(minutes)&&minutes>0?minutes:null,resume:!!selected.resume};
 const reasons=list(raw.reasons).filter(code=>typeof code==='string');
 const rows=list((object(today)?today:raw.today)?.items);
 const match=rows.find(row=>rowId(row)===selected.id)||null;
 const code=match?.why?.code,mapped=typeof code==='string'?reasonOfWhy(code,selected.route):null;
 if(mapped&&!reasons.includes(mapped))reasons.push(mapped);
 const plan={selected:out,reasons};
 const unit=typeof match?.why?.slots?.unit==='string'?match.why.slots.unit:null,focus=selected.skillId||unit||null;
 if(focus){
  plan.focusSkillId=focus;
  if(typeof label==='function'){let name='';try{name=text(label({...selected,skillId:focus,unit:focus}));}catch{name='';}if(name&&name!==title)plan.labels={[focus]:name};}
 }
 // 이유 줄: 코드 사전이 있으면 세 언어 글, 없으면 원문 하나. 한국어 원문은 reason에만 두고, 한글이 없는 화면 언어 원문만 그 언어 칸에 둔다.
 const entry=typeof code==='string'&&Object.hasOwn(REASON_CODE,code)?REASON_CODE[code]:null;
 if(entry){plan.reason=entry.ko;plan.reasonUi={en:entry.en,mn:entry.mn};}
 else if(typeof raw.reason==='string'&&raw.reason){plan.reason=raw.reason;if(!HANGUL_RE.test(raw.reason)&&lang!=='ko')plan.reasonUi={[lang]:raw.reason};}
 else plan.reason='';
 if(raw.resume)plan.resume=raw.resume;
 if(typeof raw.state==='string')plan.state=raw.state;
 return plan;
}
// 신판 education.me()({shaky, clear, said}) → HOST.md 3절 position. 없으면 빈 목록(지어내지 않는다).
export function mapPositionToSchool(me,{max=24}={}){
 if(!object(me))return [];
 const out=[],seen=new Set();
 const add=(rows,status)=>{for(const row of list(rows)){if(out.length>=max)return;const name=text(typeof row==='string'?row:row?.label||row?.name,80);if(!name||seen.has(name))continue;seen.add(name);out.push({name,status});}};
 // said는 학생이 「이미 알아요」라고 직접 표시한 말이다 — 풀어서 혼자 해낸 기록(recent-independent)과 섞지 않는다.
 add(me.shaky,'practice');add(me.clear,'recent-independent');add(me.said,'claimed');
 return out;
}
const expressionOf=(lessons,lessonId,questionId,expressionId)=>{
 const lesson=list(lessons).find(row=>row?.id===lessonId);if(!lesson)return null;
 const id=expressionId||list(lesson.questions).find(q=>q?.id===questionId)?.expressionId;
 return list(lesson.expressions).find(e=>e?.id===id)||null;
};
// 그 표현의 화면 언어 설명. 번역이 없으면(한국어 원문이 그대로 오면) 비워 둔다.
const glossOf=(expression,lang,langText)=>{let v='';try{v=text(langText(expression,lang),300);}catch{v='';}return v&&v!==expression?.meaning?v:'';};
// 돌아온 생활 복습(life.progress.dueReviews()) → 학교의 다시 볼 말 [{ko,en,mn,reviewId,lessonId}]. 같은 말은 한 번만.
export function buildDueExpressions(reviews,lessons=LESSONS,langText=lifeExpressionText){
 const out=[],seen=new Set();
 for(const review of list(reviews)){
  if(!object(review))continue;
  const expression=expressionOf(lessons,review.lessonId,review.questionId,review.expressionId),ko=text(expression?.korean,120);
  if(!ko||seen.has(ko))continue;seen.add(ko);
  out.push({ko,en:glossOf(expression,'en',langText),mn:glossOf(expression,'mn',langText),reviewId:review.id||null,lessonId:review.lessonId||null});
 }
 return out;
}
export function buildSchoolStudent(arrival,{lang='ko',photo=null,worldUrl=p=>p}={}){
 const a=object(arrival)?arrival:{};
 let face=null;
 if(a.photo==='me')face=typeof photo==='string'&&/^https:\/\//.test(photo)?photo:null;
 else if(typeof a.look==='string'&&Object.hasOwn(LOOK_FACES,a.look))face=worldUrl(`seoul-arrival/assets/img/look-${a.look.replace('_','-')}.webp`);
 return {name:text(a.name,40),nameUi:text(lang==='mn'?(a.nameCy||a.nameEn):a.nameEn,40),call:CALLS.includes(a.call)?a.call:'선배',face};
}
const sceneId=s=>typeof s==='string'?s:s?.id;
// 학기 첫날: 1화를 마친 때 → 학생증을 받은 때 → (둘 다 없을 때만) 마지막으로 고친 때. updatedAt은 꿈만 바꿔도 새로 적히므로 맨 뒤다.
function firstDayOf(arrival){
 const wrap=list(arrival?.scenes).find(s=>sceneId(s)==='s1e01.wrap');
 return [wrap?.at,arrival?.issuedAt,arrival?.updatedAt].find(dateMs)??null;
}
export function buildSchoolDay({arrival=null,now=Date.now(),tzOffset=-new Date(now).getTimezoneOffset(),days=null,due=[],lang='ko',lessons=LESSONS,langText=lifeExpressionText}={}){
 const scenes=list(arrival?.scenes);
 let term=null;
 if(arrival?.stage==='left'||scenes.length>0){
  const first=firstDayOf(arrival);
  term=first?Math.max(1,Math.round((Date.parse(localKey(now,tzOffset))-Date.parse(localKey(first,tzOffset)))/DAY)+1):1;
 }
 const local=new Date(now+tzOffset*60000),monday=Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate())-((local.getUTCDay()+6)%7)*DAY,todayKey=local.toISOString().slice(0,10);
 const week=Array.from({length:7},(_,i)=>{const d=new Date(monday+i*DAY);return {day:d.getUTCDay(),date:d.getUTCDate(),today:d.toISOString().slice(0,10)===todayKey};});
 let line=null;
 const first=list(due)[0];
 if(first?.ko)line={before:'',mark:first.ko,after:'',en:first.en||'',mn:first.mn||''};
 else{
  const item=list(days?.today?.items)[0]||list(days?.previous?.items)[0];
  if(item){
   const expression=expressionOf(lessons,item.lessonId,item.id,item.expressionId),ko=text(expression?.korean,120)||text(item.title,120);
   if(ko)line={before:'',mark:ko,after:'',en:expression?glossOf(expression,'en',langText):'',mn:expression?glossOf(expression,'mn',langText):''};
  }
 }
 // 「엄마 쪽지가 왔어요」는 서울행 1화를 마치고 아직 답하지 않았거나 「나중에」를 고른 학생에게만 띄운다 — 이미 답한 학생에게는 열 쪽지가 없다.
 const mom=scenes.some(s=>sceneId(s)==='s1e01.wrap')&&(!arrival?.momAnswer||arrival.momAnswer==='later');
 return {term,week,line,mom};
}
const AREA_NAMES=Object.freeze({recheck:{ko:'다시 확인',en:'Recheck',mn:'Дахин шалгах'},reading:{ko:'읽기',en:'Reading',mn:'Уншлага'},listening:{ko:'듣기',en:'Listening',mn:'Сонсгол'},
 writing:{ko:'쓰기',en:'Writing',mn:'Бичих'},speaking:{ko:'말하기',en:'Speaking',mn:'Ярих'},life:{ko:'생활 한국어',en:'Everyday Korean',mn:'Өдөр тутмын солонгос хэл'},mock:{ko:'시험처럼 풀기',en:'Timed practice',mn:'Шалгалт шиг бөглөх'}});
// 읽기 · 듣기는 학교의 4급 문형 종이(topik4)가 TOPIK II 4급 목표 학생에게만 맞다. 다른 학생은 WORLD 계획의 그 영역 활동이나 WORLD 이번 주 계획으로 간다.
// mock은 먼저 WORLD의 자기 급수 모의고사(ed.mock)를 열고, 열 곳이 없을 때만 학교 안 모의고사 종이(panel 'mock')를 연다.
const AREA_ROUTES=Object.freeze({recheck:[{kind:'diagnostic'},'position'],writing:[{kind:'writing'},null],speaking:[{kind:'speaking'},null],life:[{kind:'lesson',mode:'learn'},null],mock:[{kind:'mock'},'mock']});
const SKILL_AREAS=new Set(['reading','listening']);
// WORLD 계획의 활동 중 그 영역(읽기 · 듣기)인 첫 줄. 기술 id(ko2.reading.grammar)나 modality로 가린다.
function areaEntry(rawPlan,area){
 const rows=[rawPlan?.selected,...list(rawPlan?.alternatives),...list(rawPlan?.candidates),...list(rawPlan?.today?.items).map(row=>object(row?.open)?{...row.open,modality:row.open.modality??row.modality,skillId:row.open.skillId??row.skillId}:null)].filter(object);
 return rows.find(row=>typeof row.id==='string'&&row.id&&(row.modality===area||(typeof row.skillId==='string'&&row.skillId.split('.').includes(area))))||null;
}
// 이번 주 계획: 시험을 고른 학생은 그 주의 영역, 아니면 오늘 줄. 둘 다 없으면 빈 목록.
export function buildSchoolWeek(rawPlan,{dueCount=0,examType=null,targetGrade=null,lang='ko',label=null}={}){
 const areas=list(rawPlan?.examPlan?.areas);
 if(areas.length){
  const next=rawPlan.examPlan.next?.area||null,grade4=examType==='topik2'&&Number(targetGrade)===4;
  return areas.filter(row=>object(row)&&(AREA_ROUTES[row.area]||SKILL_AREAS.has(row.area))).map(row=>{
   let route,panel=null;
   if(SKILL_AREAS.has(row.area)){
    if(grade4){route={kind:'topik4',section:row.area};panel='topik4';}
    else{const hit=areaEntry(rawPlan,row.area);route=hit?{kind:'plan',token:hit.id}:{kind:'week',from:'week'};}
   }else{const [r,p]=AREA_ROUTES[row.area];route={...r};panel=p;}
   return {name:{...AREA_NAMES[row.area]},route,...(panel?{panel}:{}),...(row.area===next||(row.area==='life'&&dueCount>0&&Number(row.remaining)>0)?{today:true}:{})};
  });
 }
 return list(rawPlan?.today?.items).filter(object).map(row=>{
  const ko=text(row.title)||text(row.open?.label).split(' · ')[0];
  if(!ko)return null;
  // 화면 언어 이름은 계획 이름표(home.planLabel)가 번역을 줄 때만 둔다 — 한국어 원문을 en · mn 칸에 베끼지 않는다.
  let ui='';if(lang!=='ko'&&typeof label==='function'){try{ui=text(label(row.open)||'').split(' · ')[0];}catch{ui='';}}
  return {name:ui&&ui!==ko?{ko,[lang]:ui}:{ko},route:{kind:'plan',token:rowId(row)},today:true};
 }).filter(Boolean);
}
export function computeSchoolProgress({snapshot=null,writingTimes=[],topik4Answers=[],me=null,counts=null}={}){
 const lessons=Object.entries(object(snapshot?.lessons)?snapshot.lessons:{}).filter(([,l])=>Number.isFinite(l?.completedAt));
 const orders=Object.values(object(snapshot?.lessons?.[CAFE_COMPOSE_ID]?.answers)?snapshot.lessons[CAFE_COMPOSE_ID].answers:{}).length;
 const units=object(me)?[...list(me.shaky),...list(me.clear),...list(me.said)].map(row=>String(row?.unit||'')):[];
 const c=object(counts)?counts:{},n=value=>Math.max(0,Number(value)||0);
 return {lessons:lessons.length,cafeVisits:lessons.filter(([id])=>isCafeLesson(id)).length,orders,
  reading:n(c.reading)||units.filter(u=>/reading/.test(u)).length,listening:n(c.listening)||units.filter(u=>/listening/.test(u)).length,
  writing:list(writingTimes).length,blank:n(c.blank),boardDecode:n(c.boardDecode),topik4:list(topik4Answers).length};
}
const ROOM_RE=/^[a-z0-9-]{1,30}$/,ITEM_RE=/^[a-z0-9-]{1,40}$/,MOMENT_RE=/^[A-Za-z0-9._-]{1,20}$/,ITEMID_RE=/^[A-Za-z0-9._:-]{1,80}$/;
const uniq=(rows,re,max)=>[...new Set(list(rows).filter(v=>typeof v==='string'&&re.test(v)))].slice(-max);
export function sanitizeSchoolPrefs(raw){
 const p=object(raw)?raw:{},out={};
 if(LEVELS.includes(p.level))out.level=p.level;
 if(DREAMS.includes(p.dream))out.dream=p.dream;
 if(typeof p.peopleEnabled==='boolean')out.peopleEnabled=p.peopleEnabled;
 if(typeof p.sound==='boolean')out.sound=p.sound;
 out.mutedMoments=uniq(p.mutedMoments,MOMENT_RE,30);
 out.seenPlaces=uniq(p.seenPlaces,ROOM_RE,30);
 out.visited=uniq(p.visited,ITEM_RE,80);
 if(object(p.goal)){const goal={};if(Object.hasOwn(GOAL_REASONS,p.goal.goal))goal.goal=p.goal.goal;if(validDate(p.goal.examDate))goal.examDate=p.goal.examDate;if(Object.keys(goal).length)out.goal=goal;}
 if(object(p.reminder)&&reminderChoice(p.reminder.hour)!==undefined)out.reminder={hour:reminderChoice(p.reminder.hour)};
 return out;
}
export function sanitizeTopik4Row(row){
 if(!object(row)||typeof row.itemId!=='string'||!ITEMID_RE.test(row.itemId)||!Number.isInteger(row.choice)||row.choice<0||row.choice>9||!dateMs(row.at))return null;
 return {itemId:row.itemId,choice:row.choice,at:row.at,aided:row.aided===true,day:validDate(row.day)?row.day:new Date(row.at).toISOString().slice(0,10)};
}
export function sanitizeTopik4Store(raw){
 const s=object(raw)?raw:{};
 return {answers:list(s.answers).map(sanitizeTopik4Row).filter(Boolean).slice(-600),announced:validDate(s.announced)?s.announced:''};
}

/* ── 다리 ── */
export function createSchoolEntry({client,life,home={},worldUrl,launchGame,openLife,signIn,profile,openStory,openWriting,openSpeaking,openTown=null,selectLanguage=null,openSettings=null,
 native=()=>false,guestArrival=()=>null,saveGuestArrival=()=>false,blocked=()=>false,bypass=()=>false,me2Photo=async()=>null,classroom=()=>false,close=null,learnSoon=()=>null,
 studyTimes=()=>[],writingTimes=()=>[],followups=()=>[],storage=globalThis.localStorage,now=()=>Date.now(),keep4Pending=()=>false,clearKeep4Pending=()=>{},keep4Stamp=()=>null,openRecovery=null,
 openFullMock=null,fullMock=()=>null}){
 const owner=()=>client().snapshot?.accountId||'guest';
 let session=null,shot=null;
 // 내 4급(HOST.md 「내 4급」 절): 계정 학생은 진도 기록의 keep4Room, 손님은 SCHOOL_KEEP4_KEY의 손님 열쇠.
 const keep4=createKeep4Host({storage,progress:()=>life.progress||null,loading:()=>life.loading===true,owner,now,send:action=>void Promise.resolve(sendWorldAction(action)).catch(()=>{})});
 const k4pending=()=>{try{return !!keep4Pending();}catch{return false;}};
 // 바로가기 표시를 한 번 쓰면(자세히를 열면) 계정 학생은 표시를 지운다. 손님은 로그인을 거쳐 돌아올 때를 위해 표시를 남기되,
 // 이 쪽에서는 같은 표시(같은 시각)로 두 번 열지 않는다. 내 길의 「내 4급」 줄을 다시 누르면 새 시각이 적혀 다시 연다.
 let k4used=null;
 const k4stamp=()=>{try{const v=keep4Stamp();return v==null?'':String(v);}catch{return '';}};
 const k4fresh=()=>k4pending()&&(owner()!=='guest'||k4stamp()!==k4used);
 const k4consume=()=>{if(owner()!=='guest'){try{clearKeep4Pending();}catch{}}else k4used=k4stamp();};
 // open: 바로가기나 내 길 줄로 왔으면 학교가 첫 장면 위에 「내 4급」 자세히를 연다. 틀은 부팅하며 처음 읽는 스냅숏에서만 open을 읽으므로
 // 부팅 중(아직 ready 전)일 때만 싣고 표시를 쓴다. 부팅 뒤의 다시 읽기(활동에서 돌아옴, 기록 변경)는 표시를 건드리지 않고, 열린 틀은 enter()가 연다.
 function keep4Of(){
  let snap;try{keep4.settle();}catch{}try{snap=keep4.snapshot();}catch{snap={readState:'unreadable',room:null,ask:null,today:null};}
  if(!session?.api&&k4fresh()){snap={...snap,open:true};k4consume();}
  return snap;
 }
 const on=(search=location.search)=>SCHOOL_AUTO||(['127.0.0.1','localhost'].includes(location.hostname)&&new URLSearchParams(search).get('schoolAuto')==='1');
 const accountArrival=()=>{try{return life.progress?.arrival?.()??null;}catch{return null;}};
 const arrivalOf=who=>{if(who==='guest'){try{return guestArrival()||null;}catch{return null;}}return accountArrival();};
 const education=()=>life.education||null;
 const isBlocked=()=>{try{return !!blocked();}catch{return true;}};
 // 서울행 도중(아직 left가 아님)에 「끝나면 학교로 가나」 — 서울행 끝 단추 글을 고를 때 쓴다(자격에서 서울행 단계만 뺀 것).
 // 학교가 막힌 계정이면 내 4급 표시를 지우고 보통 흐름으로 간다(장 만들 것 8).
 const keep4Flag=()=>{const p=k4pending();if(p&&isBlocked())try{clearKeep4Pending();}catch{}return p;};
 function soon(){try{if(bypass())return false;return schoolEligible({auto:on(),search:location.search,arrival:{stage:'left'},blocked:isBlocked(),keep4:keep4Flag()});}catch{return false;}}
 // 열려 있는 학교는 그 주인의 홈이다. 내 4급 표시는 자세히를 연 뒤 지우므로, 서울행을 마치지 않은 학생도 학교가 열려 있는 동안은 학교 학생으로 본다
 // (안 그러면 학교 안에서 놀이를 열 때 튜터 고르기가 먼저 뜬다). 서울행 기록은 건드리지 않아, 다음에 새로 들어오면 서울행이 이어진다.
 const standing=()=>!!session?.dialog&&!session.closing&&session.owner===owner();
 function free(){try{if(bypass())return false;if(standing()&&!isBlocked())return true;return schoolEligible({auto:on(),search:location.search,arrival:arrivalOf(owner()),blocked:isBlocked(),keep4:keep4Flag()});}catch{return false;}}

 /* 저장소 — 주인마다 한 칸. 못 읽으면 빈 값, 못 쓰면 { ok:false } */
 const readJson=key=>{try{return JSON.parse(storage?.getItem(key)||'null');}catch{return null;}};
 const writeJson=(key,value)=>{try{storage.setItem(key,JSON.stringify(value));return true;}catch{return false;}};
 const readPrefs=who=>sanitizeSchoolPrefs(readJson(SCHOOL_PREFS_KEY+who));
 const writePrefs=(who,patch)=>writeJson(SCHOOL_PREFS_KEY+who,sanitizeSchoolPrefs({...readPrefs(who),...patch}))?{ok:true}:{ok:false,error:true};
 const readTopik4=who=>sanitizeTopik4Store(readJson(SCHOOL_TOPIK4_KEY+who));
 const reminderKey=who=>`synk.world.reminders.v1.${who}`;

 // 내 사진 주소: 4분 안에 받은 것은 다시 쓰고(서명 주소는 5분), 못 받았으면 1분 뒤에 다시 묻는다(맞춤 앞면 photoOf와 같은 규칙).
 function photoOf(who){
  const s=shot;
  if(s?.who===who&&(s.ask||now()-s.at<(s.url?PHOTO_FRESH_MS:PHOTO_RETRY_MS)))return s.ask||Promise.resolve(s.url);
  const next={who,url:null,at:0,ask:null,late:false};shot=next;
  next.ask=Promise.resolve().then(()=>me2Photo()).then(u=>typeof u==='string'&&/^https:\/\//.test(u)?u:null,()=>null).then(u=>{next.url=u;next.at=now();next.ask=null;return u;});
  return next.ask;
 }
 async function facePhoto(who,arrival){
  if(who==='guest'||arrival?.photo!=='me')return null;
  const ask=photoOf(who),cur=shot;
  if(cur?.late&&cur.ask)return null;
  const got=await Promise.race([ask,new Promise(res=>setTimeout(()=>res(undefined),PHOTO_WAIT_MS))]);
  if(got===undefined){if(cur?.ask)cur.late=true;return null;}
  return got;
 }
 function peekPlan(){try{return education()?.metrics?.().plan||null;}catch{return null;}}
 function currentPlan(){try{education()?.refresh?.();return education()?.metrics?.().plan||null;}catch{return null;}}
 function profileOf(){try{return life.progress?.learningProfile?.()?.profile||null;}catch{return null;}}
 function profileValues(){try{return life.progress?.learningProfileValues?.()||{};}catch{return {};}}
 const planLabel=entry=>{try{return home.planLabel?.(entry)||'';}catch{return '';}};
 // 학교에 보이는 시험 날(date). 학습 목표 저장에 동의한 계정은 계정의 시험일이 정본이다 — 다른 기기에서 지웠으면 이 기기의 옛 날짜로 되살리지 않는다. 달만 정하셨어도 이미 답하신 것(set)이다.
 function examDayOf(who,prefs){
  const v=profileValues().examDate,own=who!=='guest'&&profileOf()?.consent===true,date=own?(validDate(v)?v:null):[v,prefs.goal?.examDate].find(validDate)||null;
  return {date,set:!!(date||v)};
 }
 function readState(){
  let phase='';try{phase=life.progress?.status?.()?.phase||'';}catch{phase='unreadable';}
  if(!life.progress)return 'unreadable';
  return phase==='conflict'?'conflict':phase==='unreadable'?'unreadable':'ready';
 }
 function dueOf(snapshot){
  let judged=null;try{judged=life.lifeDue?.judge?.(snapshot,now())??null;}catch{judged={state:'checking'};}
  let reviews=[];try{reviews=life.progress?.dueReviews?.()||[];}catch{reviews=[];}
  const count=judged?.state==='engine'?list(judged.ids).length:judged?undefined:reviews.length;
  return {count,reviews};
 }
 // 다시 그릴지 견주는 짧은 표지 — 활동 · 이유 · 기록 상태 · 복습 수 · 서울행 단계 · 꿈이 같으면 다시 그리지 않는다.
 // 내 4급은 읽기 상태(불러오는 중, 준비됨, 충돌, 읽지 못함)나 칸이 바뀌어도 다시 읽힌다. 표시를 쓰지 않게 keep4Of가 아니라 snapshot으로 본다.
 // 오늘도 본다: 자정을 넘겨 창으로 돌아오면 기록이 그대로여도 접수 마감, 시험까지 남은 날, 「오늘 시험이에요」가 새 날짜로 다시 그려진다.
 const k4sig=()=>{try{const {readState:r,room,ask,today}=keep4.snapshot();return [r,room,ask,today];}catch{return null;}};
 // 앱 안 실전 모의(HOST.md 「앱 안 실전 모의」): 계정 학생에게만 싣는다. 이 기기의 푸는 회나 계정 줄이 바뀌면 「내 4급」을 다시 그린다.
 const fullMockOf=who=>{if(who==='guest')return null;try{const v=fullMock();return object(v)?v:null;}catch{return null;}};
 // 학습 설정의 시험 칸도 본다: 다른 탭이나 기기에서 주간 계획만 바뀌어 추천 활동이 그대로여도 홈 칸의 할 일과 이번 주 종이가 새 계획을 말하게.
 const examSig=()=>{const v=profileValues();return [v.examType||null,v.examDate||null,v.targetGrade??null,v.weeklyMinutes??null];};
 // 2화를 마쳤는지도 본다: 학교를 연 채 다른 기기에서 2화를 마쳐도 하린이 바로 나온다.
 const sigOf=(who,plan,state,count,arrival)=>JSON.stringify([k4sig(),fullMockOf(who),examSig(),who,plan?.selected?.id||null,typeof plan?.reason==='string'?plan.reason:'',state,count??null,arrival?.stage||null,arrival?.dream||null,Object.hasOwn(doneEpisodes(arrival),'s1e02')]);
 function signature(){
  const who=owner();let snapshot=null;try{snapshot=life.progress?.exportSnapshot?.()||null;}catch{snapshot=null;}
  return sigOf(who,peekPlan(),readState(),dueOf(snapshot).count,arrivalOf(who));
 }
 // 알림 종이에 보일 값: WORLD 알림 기기(life.reminders.metrics)의 실제 상태만 — 설정 시트의 「학습 알림」 스위치와 같은 판정이다.
 // 이 기기에서 알림이 울릴 수 없으면(꺼짐 · 권한 없음 · 2단 미구독) 0, 켜져 있으면 고른 시각(알아서는 'auto'). 학교가 따로 둔 값은 겹치지 않는다.
 function reminderOf(who){
  let m=null;try{m=life.reminders?.metrics?.()||null;}catch{m=null;}
  const mine=object(m)&&m.owner===who;
  const saved=readReminderState(mine&&object(m.state)?m.state:readJson(reminderKey(who)));
  const on=mine&&object(m.support)?(saved.enabled&&m.support.supported===true&&m.support.permission==='granted')||m.push?.device?.subscribed===true:saved.enabled;
  if(!on)return {hour:0};
  return {hour:REMINDER_POLICY.hours.includes(saved.hour)?saved.hour:'auto'};
 }
 function accountGoal(){
  const p=profileOf();if(!p?.consent)return '';
  const v=p.values||{},r=v.primaryReason||(Array.isArray(v.reasons)&&v.reasons.length===1?v.reasons[0]:null);
  return Object.keys(GOAL_REASONS).find(k=>GOAL_REASONS[k]===r)||'';
 }
 async function stateOf(){
  const who=owner(),arrival=arrivalOf(who),prefs=readPrefs(who),lang=currentLang(),t=now(),tzOffset=-new Date(t).getTimezoneOffset();
  const photo=await facePhoto(who,arrival);
  let snapshot=null;try{snapshot=life.progress?.exportSnapshot?.()||null;}catch{snapshot=null;}
  const raw=currentPlan();
  const plan=mapAtlasPlanToSchool(raw,{lang,label:planLabel});
  const {count,reviews}=dueOf(snapshot);
  const values=profileValues(),exam=examDayOf(who,prefs),examDate=exam.date;
  // 도서관의 4급 문형 · 4급 모의고사에 「오늘」을 찍어도 되는 학생인가(TOPIK II 4급 목표). 아니면 자리까지만 안내한다(school-data itemOfRoute).
  if(plan.selected)plan.selected.topik4=values.examType==='topik2'&&Number(values.targetGrade)===4;
  const due=buildDueExpressions(reviews);
  let days=null;try{days=snapshot?homeTutorDays(snapshot,LESSONS,t):null;}catch{days=null;}
  let times=[];try{times=list(studyTimes(snapshot)).filter(finite);}catch{times=[];}
  let rows=[];try{rows=list(followups()).filter(row=>object(row)&&typeof row.id==='string'&&(row.status!=='observed'||finite(row.observedAt)));}catch{rows=[];}
  // 시험 날을 아직 적지 않으셨으면 다른 SYNK 앱에서 정하신 날을 곁에 보인다. 누르셔야 적힌다.
  const known=exam.set?null:window.__synkWorldMe?.me.seat('시험일')??null;
  let me=null;try{me=education()?.me?.()||null;}catch{me=null;}
  const k4=keep4Of(),topik4={...readTopik4(who),announced:k4.room?.announced||''};
  let writes=[];try{writes=list(writingTimes());}catch{writes=[];}
  const dream=DREAMS.includes(arrival?.dream)?arrival.dream:prefs.dream||'idol';
  const facts={owner:who,readState:readState(),tzOffset,...(days?{days:{today:days.today,previous:days.previous}}:{}),studyTimes:times,...(count===undefined?{}:{dueCount:count}),
   followups:rows,examDate,dDay:!!examDate&&examDate===localKey(t,tzOffset),unchosenDays:0};
  if(session&&session.owner===who)session.sig=sigOf(who,raw,facts.readState,count,arrival);
  return {owner:who,lang,level:prefs.level||'easy',native:!!native(),dream,
   student:buildSchoolStudent(arrival,{lang,photo,worldUrl}),
   arrival:{stage:arrival?.stage||(schoolMode(location.search)==='force'?'left':'prologue'),scenes:list(arrival?.scenes),epDone:doneEpisodes(arrival),dream,dreamLocked:!!arrival&&꿈바꾸기닫힘(arrival)},
   plan,facts,position:mapPositionToSchool(me),
   progress:computeSchoolProgress({snapshot,writingTimes:writes,topik4Answers:topik4.answers,me}),
   seenPlaces:prefs.seenPlaces,visited:prefs.visited,classroom:(()=>{try{return who!=='guest'&&!!classroom();}catch{return false;}})(),
   settings:{peopleEnabled:prefs.peopleEnabled!==false,mutedMoments:prefs.mutedMoments,sound:prefs.sound===true&&getPref('sound')!==false},
   day:buildSchoolDay({arrival,now:t,tzOffset,days,due,lang}),week:buildSchoolWeek(raw,{dueCount:count||0,examType:values.examType||null,targetGrade:values.targetGrade??null,lang,label:planLabel}),due:due.map(({ko,en,mn})=>({ko,en,mn})),
   goal:{...(prefs.goal?.goal||accountGoal()?{goal:prefs.goal?.goal||accountGoal()}:{}),...(examDate?{examDate}:{}),...(known?{known:{day:known.value,say:known.why(currentLang())}}:{})},reminder:reminderOf(who),topik4,keep4:k4,fullMock:fullMockOf(who),reduced:!!home.state?.reduced,now:t};
 }

 /* ── 틀 ── 서울행 · 앞면과 같은 전체 화면 dialog. 레슨 · 게임 · 계정 시트(#world-panel)는 그 위에 모달로 뜨고, 닫히면 학교가 기록을 다시 읽는다 */
 function mount(){
  if(session?.dialog)return session;
  const dialog=document.createElement('dialog');dialog.id='school-layer';dialog.className='seoul-layer school-layer';
  dialog.setAttribute('aria-label',SCHOOL_LABELS[currentLang()]||SCHOOL_LABELS.ko);
  const frame=document.createElement('iframe');frame.title='새솔대학교';frame.setAttribute('allow','autoplay');frame.className='seoul-frame';
  // 빈 상태 칸을 먼저 두고 글은 나중에 넣는다 — 그래야 화면 낭독기도 읽는다.
  const note=document.createElement('p');note.setAttribute('role','status');
  dialog.append(frame,note);document.body.append(dialog);
  const s={dialog,frame,api:null,owner:owner(),closing:false,sig:null,timer:null,offs:[]};session=s;
  s.ready=new Promise(res=>{s.markReady=res;});
  // 틀이 처음 읽을 때 다리가 있어야 한다 — 주소를 넣기 전에 둔다.
  window.SYNKSchoolHost=host;
  // 틀을 다 받았는데 학교가 state를 한 번도 읽지 않았으면 파일 하나를 놓친 것이다 — 한 번만 다시 받고, 또 그러면 기다리지 않고 물러난다.
  // load는 받을 것이 끝난 뒤에 오므로 느린 연결은 여기 걸리지 않는다(그때는 아래 기다림 한도가 정한다).
  // 15초까지는 늘 기다린다. 그 뒤에는 아직 받는 중이거나 다 받은 지 10초가 안 됐을 때만 더 기다린다. 다시 받는 시간까지 모두 합쳐 45초를 넘기지 않는다.
  const giveUp=()=>s.markReady(null);
  const say=()=>{note.setAttribute('style',WAIT_NOTE_STYLE);note.lang=currentLang();note.textContent=WAIT_NOTES[currentLang()]||WAIT_NOTES.ko;};
  s.wait=()=>{s.slow=setTimeout(()=>{s.noted=true;say();},FRAME_NOTE_MS);s.late=setTimeout(()=>{s.past=true;if(s.loaded&&!s.standing)giveUp();},FRAME_WAIT_MS);s.cap=setTimeout(giveUp,FRAME_SLOW_MS);};
  s.calm=()=>{for(const timer of [s.slow,s.late,s.cap,s.stand])clearTimeout(timer);s.noted=false;note.remove();};
  frame.addEventListener('load',()=>{
   try{if(frame.contentWindow.location.href==='about:blank')return;}catch{/* 못 받은 틀은 브라우저 오류 쪽이라 주소를 읽지 못한다 */}
   if(session!==s||s.api)return;
   s.loaded=s.standing=true;clearTimeout(s.stand);s.stand=setTimeout(()=>{s.standing=false;if(s.past)giveUp();},FRAME_STAND_MS);
   setTimeout(()=>{
    if(session!==s||s.asked||s.api)return;
    if(s.again){giveUp();return;}
    s.again=true;s.loaded=false;clearTimeout(s.stand);frame.src=worldUrl('school/');
   },FRAME_ASK_MS);
  });
  frame.src=worldUrl('school/');
  dialog.addEventListener('cancel',event=>event.preventDefault());
  dialog.addEventListener('close',()=>{if(!s.closing&&dialog.isConnected)try{dialog.showModal();}catch{}});
  try{dialog.showModal();}catch{dialog.show?.();}
  const panel=document.querySelector('#world-panel');
  s.panel=panel;
  s.onPanelClose=()=>setTimeout(()=>{if(session!==s||s.owner!==owner()||panel?.open)return;try{s.api?.returned?.();}catch{}},0);
  panel?.addEventListener('close',s.onPanelClose);
  s.offs.push(onLang(code=>{dialog.setAttribute('aria-label',SCHOOL_LABELS[code]||SCHOOL_LABELS.ko);if(s.noted)say();try{session?.api?.setLang?.(code);}catch{}}));
  // 앱의 소리 설정을 끄면 학교 배경음도 끈다(켜기는 학교 안에서 학생이 고른다).
  s.offs.push(onPref((name,value)=>{if(name!=='sound'||value!==false||session!==s)return;writePrefs(s.owner,{sound:false});try{s.api?.setSound?.(false);}catch{}}));
  return s;
 }
 function drop(){
  const s=session;if(!s)return;session=null;s.closing=true;clearTimeout(s.timer);s.calm();s.markReady(null);
  s.panel?.removeEventListener('close',s.onPanelClose);
  for(const off of s.offs.splice(0))try{off?.();}catch{}
  try{s.dialog.close();}catch{}s.dialog.remove();
  if(window.SYNKSchoolHost===host)delete window.SYNKSchoolHost;
 }
 // 관문을 지난 뒤(onEnter) 부른다. 학교 학생이면 틀을 올리고 참을 돌려준다. 틀이 시작하다 깨졌다고 알리거나 기다림 한도(15초, 받는 중이면 길어도 45초) 안에 서지 않거나 주인이 바뀌면 물러난다.
 async function enter(){
  onIdentity();
  if(!free())return false;
  const who=owner(),had=!!session?.dialog,s=mount();if(!s.api&&!s.late)s.wait();
  const api=await s.ready;
  if(!api||session!==s||owner()!==who){if(session===s)drop();return false;}
  // 학교가 이미 열려 있던 채로 내 길의 「내 4급」 줄을 눌렀다 — 틀은 부팅 때만 표시를 읽으므로 여기서 연다.
  // 쓴 표시는 지운다(손님은 이 쪽에서 쓴 것으로만 적는다). 그래야 닫은 자세히가 다음 enter()에서 다시 열리지 않는다.
  if(had&&k4fresh()){try{api.openKeep4?.();}catch{}k4consume();}
  return true;
 }
 function onIdentity(){if(session&&session.owner!==owner()){drop();return true;}return false;}
 // 기록이 바뀌었을 때(셸의 refreshLife · 학습 계획이 늦게 섬) — 학교가 열려 있고 활동 시트가 닫혀 있을 때, 표지가 달라졌으면 한 번만 다시 읽힌다.
 function refresh(){
  const s=session;if(!s?.api?.returned)return;
  clearTimeout(s.timer);
  s.timer=setTimeout(()=>{
   if(session!==s||s.owner!==owner()||s.panel?.open)return;
   // 창으로 돌아와 계정 진도를 다시 읽는 몇 초 동안은 기록이 비어 있다. 빈 기록으로 학교를 다시 그리지 않는다 — 다 읽으면 셸이 refresh를 다시 부른다.
   if(life.loading===true)return;
   let sig='';try{sig=signature();}catch{return;}
   if(sig===s.sig)return;
   s.sig=sig;try{s.api.returned();}catch{}
  },REFRESH_MS);
 }
 // #world-panel이 이미 열려 있거나 닫히는 중이면 학교 틀 아래에 깔린다 — 바로 닫아, 새로 여는 시트가 showModal로 맨 위에 서게 한다(seoul-entry openPhoto와 같다).
 function ensurePanelOnTop(){
  const panel=document.querySelector('#world-panel');
  if(!panel||!(panel.open||panel.classList?.contains?.('is-closing')))return;
  try{close?.();}catch{}
  try{if(panel.open)panel.close();}catch{}
 }
 const same=()=>!!session&&session.owner===owner();
 const run=async task=>{ensurePanelOnTop();try{const value=await task();return object(value)&&(value.unavailable||value.phoneOnly||value.error)?value:{ok:true};}catch{return {error:true};}};
 function launch(entry){
  const ed=education();
  if(entry.route==='game')return GAME_IDS.has(entry.gameId)?launchGame(entry.gameId):{unavailable:true};
  if(entry.route==='review')return openLife('reviewStart',entry.lessonId,entry.reviewIds);
  if(entry.route==='practice')return ed?.practice?ed.practice(entry.skillId):{unavailable:true};
  if(entry.route==='position')return ed?.position?ed.position({start:true}):{unavailable:true};
  if(entry.route==='mock')return ed?.mock?ed.mock():{unavailable:true};
  if(entry.route==='writing')return openWriting({dataset:{writingRoute:entry.routeId||'writing'}});
  if(entry.route==='speaking')return openSpeaking({dataset:{speakingRoute:entry.routeId||'speaking'}});
  return entry.lessonId?openLife('start',entry.lessonId):openLife('next');
 }
 const planToken=route=>route.token||route.selected?.id||route.selected?.token||null;
 // 학교가 고른 줄(token)을 지금 계획에서 찾는다. 그사이 계획이 바뀌어 없으면 null — 다른 추천을 몰래 대신 열지 않는다. token이 없을 때만 오늘 추천.
 function planEntry(route){
  const plan=currentPlan(),token=planToken(route);
  if(!token)return plan?.selected||null;
  const rows=[plan?.selected,...list(plan?.alternatives),...list(plan?.candidates),...list(plan?.today?.items).map(row=>row?.open)].filter(object);
  return rows.find(row=>row.id===token)||null;
 }
 const signedIn=()=>!!client().snapshot;
 // 공개본 「준비 중 · 2027년 2월」(world-learn-soon LEARN_SOON, 유호님 11-24 · 12-04 확정): 켜져 있으면 안내를 띄우는 함수, 꺼져 있으면(로컬 data-learn-soon="off") null.
 function soonOf(){try{const show=learnSoon();return typeof show==='function'?show:null;}catch{return null;}}
 const soonNow=show=>{try{show();}catch{return {error:true};}return {ok:true};};
 // 준비 중일 때 학교에서 바로 여는 것: 1화 · 내 길 · 설정 · 계정 · 알림 · 목표. 내 위치 · 이번 주 계획은 학교 안 종이(4급 요약 · 이번 주)로 넘긴다.
 // 모의고사와 계획의 문형 연습 · 모의고사는 TOPIK II 4급 목표일 때만 학교 4급 종이로 넘기고, 다른 급수(TOPIK I 등)는 준비 중 안내를 띄운다.
 const SOON_PAPER=new Set(['position','week']),SOON_BLOCKED=new Set(['lesson','cafe','review','hangul','writing','speaking','town','diagnostic']);
 const isGrade4=()=>{const v=profileValues();return v.examType==='topik2'&&Number(v.targetGrade)===4;};
 async function open(route){
  if(!same())return {error:true};
  const r=object(route)?route:{},pc=!!native(),ed=education(),showSoon=soonOf();
  if(showSoon){
   // 이번 주 계획 종이의 읽기 · 듣기 줄(from:'week')은 이미 이번 주 종이 안이다 — 같은 종이로 돌려보내지 않고 준비 중 안내를 띄운다.
   if(r.kind==='week'&&r.from==='week')return soonNow(showSoon);
   if(SOON_PAPER.has(r.kind))return {unavailable:true};
   if(r.kind==='mock')return isGrade4()?{unavailable:true}:soonNow(showSoon);
   if(r.kind==='speaking'&&pc)return {phoneOnly:true};
   if(SOON_BLOCKED.has(r.kind))return soonNow(showSoon);
   if(r.kind==='game'&&GAME_IDS.has(r.gameId)&&r.gameId!=='drama')return soonNow(showSoon);
  }
  switch(r.kind){
   case 'plan':{
    const entry=planEntry(r);
    if(!entry){
     // 사라진 줄: 학교 화면을 지금 계획으로 바로 다시 그리게 하고, 옛 추천의 자리 물건도 열지 않게 stale로 알린다(HOST.md 4절).
     if(planToken(r)){const s=session;if(s?.api?.returned)try{s.api.returned();}catch{}return {unavailable:true,stale:true};}
     return {unavailable:true};
    }
    if(pc&&(PC_CLOSED.has(entry.route)||entry.gameId==='drama'))return {phoneOnly:true};
    if(showSoon&&!(entry.route==='game'&&entry.gameId==='drama')){
     // 추천이 내 위치인 날도 추천이 아닌 날(SOON_PAPER)과 같이 학교 안 내 위치 종이를 연다.
     if(entry.route==='position')return {unavailable:true};
     // TOPIK II 4급 목표의 문형 연습 · 모의고사는 학교 안 4급 문형 · 4급 모의고사 종이로 넘긴다(학교 4급은 공개본에서도 연다). 다른 급수나 옛 활동은 준비 중 안내.
     if(isGrade4()&&(entry.route==='practice'||entry.route==='mock'))return {unavailable:true};
     return soonNow(showSoon);
    }
    return run(()=>launch(entry));
   }
   case 'lesson':return run(()=>openLife(r.mode==='packs'?'packs':'next'));
   case 'cafe':return run(()=>openLife('cafe'));
   case 'review':return run(()=>openLife('review'));
   case 'game':
    if(!GAME_IDS.has(r.gameId))return {unavailable:true};
    if(r.gameId==='drama'&&pc)return {phoneOnly:true};
    return run(()=>launchGame(r.gameId));
   case 'hangul':return run(()=>launchGame('hangul'));
   case 'drama':if(pc)return {phoneOnly:true};return run(()=>launchGame('drama',{seoul:true}));
   case 'speaking':if(pc)return {phoneOnly:true};if(typeof openSpeaking!=='function')return {unavailable:true};return run(()=>openSpeaking({dataset:{speakingRoute:'speaking'}}));
   case 'writing':if(typeof openWriting!=='function')return {unavailable:true};return run(()=>openWriting({dataset:{writingRoute:'writing'}}));
   // 앱 안 실전 모의: 시트는 월드 틀이 띄운다. 어느 줄(실전 모의 · 이어 풀기 · 지난 결과)인지와 8주 구간인지를 넘긴다. 계정 학생만.
   case 'fullMock':if(typeof openFullMock!=='function'||!signedIn())return {unavailable:true};
    return run(()=>openFullMock({from:['mock','resume','result'].includes(r.from)?r.from:'mock',canNew:r.canNew===true}));
   case 'road':{
    if(pc)return {phoneOnly:true};
    // 서울행 기록이 없는 주인(?school=1로 바로 온 학생)은 내 길이 없다 — 학교 안 안내판을 연다.
    const arrival=arrivalOf(owner());
    if(!arrival||typeof openStory!=='function')return {unavailable:true};
    const mom=r.part==='mom';
    // 엄마 쪽지는 서울행이 1화를 마치고 아직 답하지 않았거나(「나중에」 포함) 할 때만 내 길에서 저절로 뜬다(seoul-arrival momMaybe).
    // 이미 답한 학생에게 내 길만 열면 쪽지가 보이지 않으니, 그때는 학교 안 쪽지 안내를 연다.
    if(mom&&!(list(arrival.scenes).some(x=>sceneId(x)==='s1e01.wrap')&&(!arrival.momAnswer||arrival.momAnswer==='later')))return {unavailable:true};
    const s=session;
    try{await (mom?openStory({part:'mom'}):openStory());}catch{return {error:true};}
    if(session===s&&same())try{s.api?.returned?.();}catch{}
    return {ok:true};
   }
   case 'town':if(typeof openTown!=='function')return {unavailable:true};return run(()=>openTown(r.place));
   case 'position':if(!ed?.position)return {unavailable:true};return run(()=>ed.position());
   case 'diagnostic':if(!ed?.position)return {unavailable:true};return run(()=>ed.position({start:true}));
   case 'mock':if(!ed?.mock)return {unavailable:true};return run(()=>ed.mock());
   // 알림: WORLD 설정 시트(1단 · 2단 「학습 알림」 묶음 — 권한 묻기 · 앱을 닫아도 받기 동의가 있는 곳)를 학교 위에 연다. 없으면 학교 안 알림 종이.
   case 'reminder':if(typeof openSettings!=='function')return {unavailable:true};return run(()=>openSettings()===false?{unavailable:true}:undefined);
   case 'week':if(!ed?.plan||!currentPlan()?.examPlan)return {unavailable:true};return run(()=>ed.plan());
   case 'goal':if(!ed?.open)return {unavailable:true};return run(()=>ed.open());
   case 'settings':case 'classroom':return run(()=>signedIn()?profile():signIn());
   default:return {unavailable:true};   // id · topik4 · 모르는 것 — 학교 안 종이가 연다
  }
 }
 // 학습 목표: 이 기기에는 늘 둔다. 학습 목표 저장에 이미 동의한 학생은 계정 목표도 바꾼다 — 시험 정보가 있는 학생의 시험 밖 목표는
 // 시험 칸이 보이는 학습 목표 창이 맡으므로(goalPatch) 몰래 지우지 않는다. 틀은 바뀐 칸만 보낸다: goal만 오면 날짜는 건드리지 않고,
 // examDate가 오면(null · ''은 지우기) 시험 목표인 계정에 그 날짜를 쓴다(examType을 아직 안 골랐어도 — 코어가 날짜 단독 저장을 받는다).
 function saveGoal(value){
  if(!same())return {error:true};
  const v=object(value)?value:{},who=owner();
  const hasGoal=Object.hasOwn(v,'goal'),hasDate=Object.hasOwn(v,'examDate'),clearDate=hasDate&&(v.examDate==null||v.examDate==='');
  if(hasGoal&&v.goal!=null&&!Object.hasOwn(GOAL_REASONS,v.goal))return {ok:false,error:true};
  if(hasDate&&!clearDate&&!validDate(v.examDate))return {ok:false,error:true};
  const progress=life.progress,profile=profileOf(),consented=who!=='guest'&&profile?.consent===true;
  const goal={...(readPrefs(who).goal||{})};
  if(hasGoal&&v.goal!=null)goal.goal=v.goal;
  if(hasDate){if(clearDate)delete goal.examDate;else goal.examDate=v.examDate;}
  // 동의한 계정에서 목표만 고쳤으면 이 기기 날짜를 계정 날짜에 맞춘다 — 계정에서 지운 날짜가 이 기기에 남아 다음에 되살아나지 않게.
  else if(consented){const acct=profileValues().examDate;if(validDate(acct))goal.examDate=acct;else delete goal.examDate;}
  // 손님도 이 기기의 학습 목표에 시험을 적어 두셨으면 날은 그 한 곳에만 둔다. 두 곳에 적으면 학교에 보이는 날과 다른 SYNK 앱이 아는 날이 어긋난다.
  if(who==='guest'&&hasDate&&profile?.consent===true&&list(profile.values?.reasons).includes('exam')&&typeof progress?.updateLearningProfile==='function'){
   try{progress.updateLearningProfile({consent:true,expectedRevision:profile.revision,values:{...profile.values,examDate:clearDate?null:v.examDate}});}catch{return {ok:false,error:true};}
   void Promise.resolve(progress.flush?.()).catch(()=>{});delete goal.examDate;
  }
  if(!consented||!progress||typeof progress.updateLearningProfile!=='function')return writePrefs(who,{goal});
  // 동의한 계정: 계정에 쓸 수 있는 변경만 이 기기에도 적는다. 계정에 못 쓴 값을 「적어 뒀어요」로 보이면 다음 읽기에서 말없이 사라진다(교차 검수 12-04 P2).
  let values={...(profile.values||{})};
  if(hasGoal&&v.goal!=null){
   const patch=goalPatch(values,GOAL_REASONS[v.goal]);
   // 시험 정보가 있는 계정의 시험 밖 목표는 시험 칸이 보이는 WORLD 학습 목표 창이 맡는다 — 창을 학교 위에 연다. 열 창이 없으면 실패.
   if(patch.window){
    const ed=education();if(typeof ed?.open!=='function')return {ok:false,error:true};
    ensurePanelOnTop();try{ed.open();}catch{return {ok:false,error:true};}
    // 아직 저장한 것이 아니다 — 학교 종이는 「적어 뒀어요」를 띄우지 않고, 창이 닫힌 뒤 returned()가 계정 상태를 다시 그린다.
    return {ok:true,opened:true};
   }
   values=patch.values;
  }
  // Core(world-learning-profile-core examFits)는 reasons에 'exam'이 있을 때만 examDate를 받는다(examType은 없어도 된다). 시험 목표가 아닌 계정의 날짜는 거절한다.
  const hasExamReason=Array.isArray(values.reasons)&&values.reasons.includes('exam');
  if(hasDate&&!clearDate&&!hasExamReason)return {ok:false,error:true};
  if(hasDate&&hasExamReason){if(!clearDate)values={...values,examDate:v.examDate};else if(values.examDate!=null)values={...values,examDate:null};}
  if(JSON.stringify(values)!==JSON.stringify(profile.values||{})){
   if(!Number.isInteger(profile.revision)&&profile.revision!=null)return {ok:false,error:true};
   try{progress.updateLearningProfile({consent:true,expectedRevision:profile.revision,values});}catch{return {ok:false,error:true};}
   void Promise.resolve(progress.flush?.()).catch(()=>{});
  }
  return writePrefs(who,{goal});
 }
 // 종이에서 「시험」을 고르셨는데 날이 비어 있고 다른 SYNK 앱에 정하신 날이 있으면, 여기서도 쓸지 한 번 여쭙는다. 전에 답하셨으면 카드는 나오지 않는다.
 function offerDay(){
  const s=session,who=owner();
  window.__synkWorldMe?.me.invite?.({lang:currentLang,foot:'set',slots:{'시험일':()=>session===s&&same()&&!examDayOf(who,readPrefs(who)).set},done(yes){if(yes&&session===s)returned();}});
 }
 // 알림 시각: WORLD 알림 기기(world-reminder-device applyChoice)가 실제로 권한을 청하고 · 2단 서버 구독을 끄고 · 서버 설정을 맞춘 결과를 그대로 돌려준다.
 // 권한을 못 받았거나 켤 길이 없으면(휴대폰에서 2단 동의 전 · 차단) 실패다 — 학교 종이에 「저장했어요」를 거짓으로 띄우지 않는다.
 async function saveReminder(value){
  if(!same())return {error:true};
  const hour=reminderChoice(object(value)?value.hour:undefined);if(hour===undefined)return {ok:false,error:true};
  const choice=hour===0?{enabled:false}:{enabled:true,hour:hour==='auto'?null:hour},device=life.reminders;
  if(typeof device?.applyChoice==='function'){
   let result=null;try{result=await device.applyChoice(choice);}catch{return {ok:false,error:true};}
   return result?.ok===true?{ok:true}:{ok:false,error:true};
  }
  // 알림 기기가 없는 셸(시험 목업 · 옛 셸): 이 기기 알림 저장소만 고친다.
  const who=owner(),next=updateReminderSettings(readReminderState(readJson(reminderKey(who))),choice,now());
  if(!writeJson(reminderKey(who),next))return {ok:false,error:true};
  try{device?.schedule?.();}catch{}
  return {ok:true};
 }
 function setDream(dream){
  if(!same()||!DREAMS.includes(dream))return {error:true};
  const who=owner(),held=arrivalOf(who);
  // 5화 최종 심사에 붙은 뒤에는 서울행과 똑같이 꿈을 바꾸지 않는다(그룹 합류 설계 3-3).
  if(held&&held.dream!==dream&&꿈바꾸기닫힘(held))return {ok:false,locked:true};
  const saved=writePrefs(who,{dream});if(!saved.ok)return saved;
  // 서울행 기록이 있을 때만 그 기록의 꿈을 바꾼다 — 없는 기록을 꿈 하나로 새로 만들면 서울행 판별이 어긋난다.
  const cur=arrivalOf(who);if(!cur)return {ok:true};
  // 학기 첫날 기준(issuedAt)이 없던 옛 기록은 지금까지의 updatedAt을 첫날로 남긴다 — 꿈만 바꿔도 학기 날수가 1일째로 돌아가지 않게(손님 사본은 셸 saveGuestArrival이 같은 일을 한다).
  const first=dateMs(cur.issuedAt)?{}:dateMs(cur.updatedAt)?{issuedAt:cur.updatedAt}:{};
  try{if(who==='guest'){if(saveGuestArrival({dream})===false)return {ok:false,error:true};}else if(life.progress?.setArrival?.({...first,dream})===false)return {ok:false,error:true};}catch{return {ok:false,error:true};}
  return {ok:true};
 }
 const host=Object.freeze({
  kind:'school',
  get audioBase(){return worldUrl('topik-items/audio/');},
  get storage(){return storage||null;},
  ready(api){const s=session;if(!s)return;s.api=api;s.calm();s.markReady(api);},
  // 학교가 시작하다 깨졌다고 알리면 남은 한도를 기다리지 않고 바로 물러난다 — 안내 글이 틀의 고장 글을 덮지 않게.
  fail(){const s=session;if(s&&!s.api)s.markReady(null);},
  state:()=>{if(session)session.asked=true;return stateOf();},
  open,
  setLang(lang){
   if(!same()||!LANGS.includes(lang))return {error:true};
   try{setLang(lang);}catch{return {error:true};}
   try{void Promise.resolve(selectLanguage?.(lang)).catch(()=>{});}catch{}
   return {ok:true};
  },
  setLevel(level){if(!same()||!LEVELS.includes(level))return {error:true};return writePrefs(owner(),{level});},
  setDream,
  setPeopleEnabled(on){if(!same()||typeof on!=='boolean')return {error:true};return writePrefs(owner(),{peopleEnabled:on});},
  setMuted(rows){if(!same()||!Array.isArray(rows))return {error:true};return writePrefs(owner(),{mutedMoments:rows});},
  setSound(on){
   if(!same()||typeof on!=='boolean')return {error:true};
   const saved=writePrefs(owner(),{sound:on});
   if(on&&saved.ok)try{setPref('sound',true);}catch{}
   if(saved.ok)window.__synkWorldMe?.me.pick('sound',on); // 켜신 것도 끄신 것도 다른 SYNK 앱에 이어진다
   return saved;
  },
  markSeen(roomId){if(!same()||typeof roomId!=='string'||!ROOM_RE.test(roomId))return {error:true};const who=owner(),p=readPrefs(who);return p.seenPlaces.includes(roomId)?{ok:true}:writePrefs(who,{seenPlaces:[...p.seenPlaces,roomId]});},
  markVisited(key){if(!same()||typeof key!=='string'||!ITEM_RE.test(key))return {error:true};const who=owner(),p=readPrefs(who);return p.visited.includes(key)?{ok:true}:writePrefs(who,{visited:[...p.visited,key]});},
  // 저장한 목표와 시험 날은 SYNK 앱들이 함께 쓰는 상자에도 적는다(world-me.js). 지우신 날은 상자에서도 비운다.
  saveGoal(value){
   const saved=saveGoal(value),me=window.__synkWorldMe?.me;if(!me||!saved?.ok||saved.opened)return saved;
   if(value?.goal)me.pick('aim',GOAL_REASONS[value.goal]);if(Object.hasOwn(value??{},'examDate'))me.pick('exam',value.examDate||null);
   if(value?.goal==='exam')offerDay();
   return saved;
  },
  skipDay(){window.__synkWorldMe?.me.seat('시험일')?.undo();return {ok:true};}, // 다른 앱에서 정하신 날을 여기서는 쓰지 않으신다
  saveReminder,
  // 발표일은 이제 내 4급 칸에 적는다(계정은 keep4Room, 손님은 새 열쇠와 옛 열쇠의 날짜). 지우면 null 또는 ''.
  saveAnnounced(date,options={}){
   if(!same()||!(date===''||date==null||validDate(date)))return {ok:false,error:true};
   return keep4.saveAnnounced(date||'',options);
  },
  keep4Save(date,options={}){if(!same()||!(date===''||date==null||validDate(date)))return {ok:false,error:true};return keep4.saveAnnounced(date||'',options);},
  keep4NeedDates(list){if(!same()||!Array.isArray(list))return {ok:false,error:true};return keep4.saveNeedDates(list);},
  keep4Choose(row){if(!same())return {ok:false,error:true};return keep4.choosePlanned(row);},
  keep4ClearPlanned(reason){if(!same())return {ok:false,error:true};return keep4.clearPlanned(reason);},
  // seen: 학생이 본 물음의 날짜({device,account} 또는 {date}). 그사이 다른 탭이나 기기가 칸을 바꿨으면 쓰지 않고 {ok:true, stale:true}로 돌려준다.
  keep4Answer(kind,value,seen=null){if(!same())return {ok:false,error:true};return keep4.answer(kind,value,seen);},
  keep4Get4(){if(!same())return {ok:false,error:true};return keep4.get4();},
  // 두 기기의 기록이 갈렸을 때 이어 갈 기록을 고르는 창(셸의 저장 확인 창)을 학교 위에 연다. 고르고 닫으면 학교가 기록을 다시 읽는다.
  keep4Recover(){if(!same()||typeof openRecovery!=='function')return {ok:false,error:true};return run(openRecovery);},
  // 주간 계획(장 만들 것 3): 학습 설정 한 곳의 값으로만 센다. 손님과 동의하지 않은 계정은 시험 칸을 쓸 수 없어 unavailable.
  keep4Weekly({planned,skip=false,apply=false,keepWeekly=false,swapReason=null}={}){
   if(!same()||!object(planned)||!validDate(planned.exam))return {ok:false,error:true};
   // 계정 기록이 준비되지 않았으면 학습 설정도 계정의 것이 아니다(다시 읽는 중이거나 이 기기의 기록으로 이어 가는 중).
   const read=keep4.readState();if(read!=='ready')return {ok:false,error:true,readState:read};
   const profile=profileOf(),values=profileValues();
   if(skip)return {ok:true,skip:keep4SkipLine(values,planned)};
   if(owner()==='guest'||profile?.consent!==true||typeof life.progress?.updateLearningProfile!=='function')return {ok:false,unavailable:true};
   const preview=keep4ProfileChange(values,planned,{keepWeekly,swapReason});
   if(!apply)return {ok:true,preview,reasons:Array.isArray(values.reasons)?values.reasons:[]};
   if(preview.reasonsFull)return {ok:false,error:true};
   if(!preview.changes.length)return {ok:true};
   const next={...(profile.values||{}),...preview.next};
   // 바꾼 이유가 으뜸 이유였으면 으뜸도 걷는다 — 고른 이유 밖의 으뜸은 학습 설정이 거절한다.
   if(next.primaryReason&&!list(next.reasons).includes(next.primaryReason))delete next.primaryReason;
   try{life.progress.updateLearningProfile({consent:true,expectedRevision:profile.revision,values:next});}catch{return {ok:false,error:true};}
   void Promise.resolve(life.progress.flush?.()).catch(()=>{});
   return {ok:true};
  },
  keep4OpenCheck(slot){if(!same())return {ok:false,error:true};return keep4.openCheck(slot||{});},
  recordTopik4(row){
   if(!same())return {ok:false,error:true};
   const clean=sanitizeTopik4Row(row);if(!clean)return {ok:false,error:true};
   const who=owner(),store=readTopik4(who);
   return writeJson(SCHOOL_TOPIK4_KEY+who,{...store,answers:[...store.answers,clean].slice(-600)})?{ok:true}:{ok:false,error:true};
  },
  // 시험 날의 「어땠어요?」 답 — 평가에 쓰지 않는다.
  answerExam:()=>({ok:true}),
  // 학교 안 「다시 볼 말」 종이의 「알았어요」: 앱은 여기서 복습을 적지 않는다(진짜 복습은 open({kind:'review'})가 여는 생활 복습이 적는다).
  // 적지 않은 것을 적었다고 하지 않는다 — 여는 곳 없음으로 돌려준다.
  reviewDone(){if(!same())return {ok:false,error:true};return {unavailable:true};},
  exit(){drop();return {ok:true};},
 });
 // 내 기록 지우기(셸 clearPracticeNow): 학교 사람이 말한 기록과 4급 문형 답을 이 기기에서 지운다. 성적 발표일은 학습 기록이 아니라 학생이 적은 일정이라 남긴다.
 function clearLocal(who){
  if(typeof who!=='string'||!who)return;
  try{storage?.removeItem(SCHOOL_SAID_KEY+who);}catch{}
  // 내 4급: 답과 점검 기록만 지우고 날짜, 필요한 날, 주기, 고른 회차, 회차 배정은 남긴다. 옛 열쇠는 지우지 않고 답만 비워
  // 손님 날짜(옛 판이 읽는 announced)와 계정의 기기 사본(아직 옮기지 않은 날짜)이 사라지지 않게 한다.
  const raw=readJson(SCHOOL_TOPIK4_KEY+who);
  try{if(raw&&typeof raw==='object')storage?.setItem(SCHOOL_TOPIK4_KEY+who,JSON.stringify({...raw,answers:[]}));}catch{}
  try{return keep4.clearRecords(who);}catch{return {ok:false,error:true};}
 }
 // 앱 안 실전 모의 시트가 닫혔다: 학교가 「내 4급」을 다시 읽는다.
 function returned(){const s=session;if(s&&same())try{s.api?.returned?.();}catch{}}
 // 실전 모의 결과의 다음 단추가 지금 열 수 있는 영역: 공개본에서 쓰기 연습이 준비 중이면 쓰기를 뺀다(틀이 읽기와 듣기 가운데 약한 쪽으로 잇는다).
 function nextAreas(){return soonOf()&&SOON_BLOCKED.has('writing')?['listening','reading']:['listening','reading','writing'];}
 // 실전 모의 결과의 다음 단추: 쓰기는 쓰기 연습(준비 중이면 그 안내), 읽기와 듣기는 학교 화면의 4급 문제를 그 영역 거름을 켠 채 연다.
 async function openArea(area){
  if(area==='writing')return open({kind:'writing'});
  const s=session;
  if(!['reading','listening'].includes(area)||!same()||typeof s?.api?.openTopik4!=='function')return {unavailable:true};
  try{await s.api.openTopik4(area);}catch{return {error:true};}
  return {ok:true};
 }
 return Object.freeze({on,soon,free,enter,drop,onIdentity,refresh,returned,openArea,nextAreas,clearLocal,active:()=>!!session,host,ensurePanelOnTop});
}
