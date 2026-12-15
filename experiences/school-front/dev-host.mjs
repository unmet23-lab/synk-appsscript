// 혼자 열린 학교 화면의 가짜 host. 화면을 눌러 보고 시험할 때만 쓴다.
//   ?view=home|campus|room|people|library|topik4|keep4|mock|settings  room=union|cafe|…  i=물건 차례  p=사람  f=문형 id(S411)
//   k4=loading|conflict|unreadable(내 4급 읽기 상태)  k4today=YYYY-MM-DD(내 4급의 오늘)  k4date=YYYY-MM-DD(손님 발표일을 이 값으로 적고 시작)  k4need=YYYY-MM-DD,…
//   dream=idol|actor  lang=ko|en|mn  level=word|easy|normal  met=day2|all|none  people=on|off  class=1  pc=1  day=memory|back|solo|recheck|closed|exam|dday|new  still=1  reset=1
// 고른 값은 이 기기에 남는다(synk.school.dev.v1). 주소에 적은 값이 앞선다.
import {dayKey} from './school-people-lines.mjs';
import {createKeep4Host} from '../synk-world-app/keep4/keep4-host.mjs';
import {keep4ProfileChange,keep4SkipLine} from '../synk-world-app/keep4/keep4-core.mjs';

const KEY='synk.school.dev.v1',DAY=86400000;
const EP=n=>({id:`s1e0${n}.end`,at:1});
const SCENES={none:[],day2:[EP(1)],all:[1,2,3,4,5,6,7,8].map(EP)};
// 혼자 열렸을 때 학교 밖 기능이 있는 자리(같은 저장소의 다른 화면). 없는 것은 안내판을 연다.
const GAMES={order:'order-rush',rally:'talk-rally',blank:'blank-slice',rhythm:'korean-rhythm',board:'board-decode',entry:'entry-check',snap:'snap-words',racing:'korean-racing',subway:'subway-rush',runner:'korean-runner',hangul:'hangul-stage'};
const DUE=[{ko:'어디에 있는지 아세요?',en:'Do you know where it is?',mn:'Хаана байдгийг мэдэх үү?'},{ko:'이쪽으로 가면 돼요.',en:'You can go this way.',mn:'Ийшээ явбал болно.'},{ko:'도서관 옆에 있어요.',en:'It’s next to the library.',mn:'Номын сангийн хажууд байгаа.'}];
const ROUTES={road:'seoul-arrival',hangul:'hangul-stage'};
export function createDevHost({search=location.search,storage=window.localStorage,now=()=>Date.now()}={}){
 const q=new URLSearchParams(search);
 const read=()=>{try{const v=JSON.parse(storage.getItem(KEY)||'{}');return v&&typeof v==='object'?v:{};}catch{return {};}};
 const write=patch=>{const next={...read(),...patch};try{storage.setItem(KEY,JSON.stringify(next));return {ok:true};}catch{return {ok:false,error:true};}};
 if(q.get('reset')==='1')try{storage.removeItem(KEY);}catch{}
 // 주소에 적은 값은 저장값으로 한 번 옮긴다 — 그 뒤 화면 안에서 바꾸면 바꾼 값이 남는다.
 const start={};
 for(const [param,key,allowed] of [['lang','lang',['ko','en','mn']],['dream','dream',['idol','actor']],['level','level',['word','easy','normal']]])if(allowed.includes(q.get(param)))start[key]=q.get(param);
 if(['on','off'].includes(q.get('people')))start.peopleEnabled=q.get('people')==='on';
 if(Object.keys(start).length)write(start);
 // 내 4급: 손님 칸(이 기기)에 둔다. k4today로 날을 옮겨 구간을 본다.
 const k4today=/^\d{4}-\d{2}-\d{2}$/.test(q.get('k4today')||'')?q.get('k4today'):null,k4now=()=>k4today?Date.parse(k4today+'T03:00:00Z'):now();
 const keep4=createKeep4Host({storage,owner:()=>'guest',now:k4now});
 if(/^\d{4}-\d{2}-\d{2}$/.test(q.get('k4date')||'')){try{storage.removeItem('synk.world.keep4.v1:guest');storage.removeItem('synk.world.school.topik4.v1:guest');}catch{}keep4.saveAnnounced(q.get('k4date'),{choice:'new'});if(q.get('k4need'))keep4.saveNeedDates(q.get('k4need').split(','));}
 const k4read=['loading','conflict','unreadable'].includes(q.get('k4'))?q.get('k4'):null;
 const keep4Of=()=>{const snap=keep4.snapshot();return k4read?{readState:k4read,room:null,ask:null,today:snap.today}:snap;};
 const met=['day2','all','none'].includes(q.get('met'))?q.get('met'):'day2',pc=q.get('pc')==='1',scene=q.get('day')||'memory';
 const ago=n=>dayKey(now()-n*DAY);
 const expr={title:'어디에 있는지',expressionId:'directions.where-is'};
 const due=()=>scene==='new'?[]:DUE.filter((_,i)=>!(read().reviewed||[]).includes(i));
 const dayFacts=()=>{
  const base={tzOffset:-new Date(now()).getTimezoneOffset(),readState:'ready',dueCount:due().length,examDate:read().goal?.examDate||null};
  const previous={date:ago(1),items:[{...expr,kind:'retry'}]};
  switch(scene){
   case 'new':return base;
   case 'back':return {...base,studyTimes:[now()-5*DAY]};
   case 'solo':return {...base,days:{today:{count:1,items:[{...expr,kind:'independent'}]},previous},studyTimes:[now()]};
   case 'recheck':return {...base,followups:[{id:'ko.grammar.where',window:'d7',status:'observed',outcome:'independent-correct',label:'-는지',targetAt:now()}],studyTimes:[now()]};
   case 'closed':return {...base,days:{today:{count:3,items:[{...expr,kind:'retry'}],closed:true},previous},studyTimes:[now()]};
   case 'exam':return {...base,examDate:ago(2),studyTimes:[now()]};
   case 'dday':return {...base,dDay:true};
   default:return {...base,days:{previous},studyTimes:[now()-DAY],followups:[{id:'ko.grammar.where',window:'d1',status:'due',available:true,route:'practice'}]};
  }
 };
 const plan=()=>scene==='new'?{selected:null,reason:'',reasons:[]}:{selected:{id:'dev.reading',route:'practice',skillId:'ko2.reading.grammar',label:'TOPIK 읽기',title:'TOPIK 읽기',titleUi:{en:'TOPIK reading',mn:'TOPIK уншлага'},minutes:8},
  focusSkillId:'ko.grammar.where',labels:{'ko.grammar.where':'-는지'},state:'practice',reasons:['practice.practice'],resume:met==='none'?null:{route:'lesson',lessonId:'cafe-order',startedAt:now()-3*3600000},
  reason:'어제 다시 보기로 한 ‘-는지’가 들어 있는 짧은 연습이에요.',reasonUi:{en:'A short practice with ‘-는지’, which you chose to see again yesterday.',mn:'Өчигдөр дахин үзэхээр болсон «-는지» орсон товч дасгал.'}};
 const state=()=>{
  const s=read(),d=new Date(now()),monday=new Date(now()-((d.getDay()+6)%7)*DAY);
  return {owner:'dev',lang:s.lang||'ko',level:s.level||'easy',native:pc,dream:s.dream||'idol',student:{name:'볼로르',nameUi:s.lang==='mn'?'Болор':'Bolor',call:'언니',face:'assets/my-face.webp'},
   arrival:{stage:met==='none'?'card':'left',scenes:SCENES[met]},plan:plan(),facts:dayFacts(),progress:{lessons:met==='none'?0:1,topik4:(s.answers||[]).length},
   position:scene==='new'?[]:[{name:'어디에 있어요?',nameUi:{en:'Where is it?',mn:'Хаана байна вэ?'},status:'recent-independent'},{name:'-(으)러 가요',status:'recent-independent'},{name:'-는지',status:'practice'}],
   seenPlaces:s.seenPlaces||(met==='all'?['office']:[]),visited:s.visited||[],classroom:q.get('class')==='1',
   settings:{peopleEnabled:s.peopleEnabled!==false,mutedMoments:s.muted||[],sound:s.sound===true},
   day:{term:2,episode:met==='none'?1:2,week:Array.from({length:7},(_,i)=>{const one=new Date(monday.getTime()+i*DAY);return {day:one.getDay(),date:one.getDate(),today:one.toDateString()===d.toDateString()};}),
    line:{before:'도서관이 ',mark:'어디에 있는지',after:' 아세요?',en:'Do you know where the library is?',mn:'Номын сан хаана байдгийг мэдэх үү?'},mom:met!=='none'},
   week:[{name:{ko:'다시 보기',en:'Review',mn:'Давталт'},route:{kind:'review'},panel:'review',today:true},{name:{ko:'4급 문형 다섯 개',en:'Five level 4 patterns',mn:'4-р түвшний таван дүрэм'},route:{kind:'topik4'},panel:'topik4',today:true},{name:{ko:'시험처럼 열 문제',en:'Ten timed questions',mn:'Хугацаатай арван асуулт'},route:{kind:'mock'},panel:'mock'}],
   due:due(),
   goal:{...(s.goal||{}),...(s.profile?.examDate?{examDate:s.profile.examDate}:{})},reminder:s.reminder||{},topik4:{answers:s.answers||[],announced:keep4.room()?.announced||''},keep4:keep4Of(),reduced:q.get('still')==='1'};
 };
 const add=(key,value)=>{const rows=read()[key]||[];return rows.includes(value)?{ok:true}:write({[key]:[...rows,value]});};
 return {kind:'dev',storage,state,ready(){},
  open(route){
   if(pc&&['speaking','drama'].includes(route.kind))return {phoneOnly:true};
   const place=route.kind==='game'?GAMES[route.gameId]:ROUTES[route.kind];
   if(!place)return {unavailable:true};
   const tab=window.open(`../${place}/index.html`,'_blank');
   if(tab)tab.opener=null;
   return tab?{ok:true}:{unavailable:true};
  },
  setLang:lang=>write({lang}),setLevel:level=>write({level}),setDream:dream=>write({dream}),setPeopleEnabled:on=>write({peopleEnabled:on===true}),setMuted:rows=>write({muted:rows}),setSound:on=>write({sound:on===true}),
  markSeen:room=>add('seenPlaces',room),markVisited:key=>add('visited',key),saveGoal:goal=>write({goal}),saveReminder:reminder=>write({reminder}),saveAnnounced:date=>keep4.saveAnnounced(date||''),
  keep4Save:(date,o)=>keep4.saveAnnounced(date||'',o),keep4NeedDates:list=>keep4.saveNeedDates(list),keep4Choose:row=>keep4.choosePlanned(row),keep4ClearPlanned:r=>keep4.clearPlanned(r),
  keep4Answer:(k,v,shown)=>keep4.answer(k,v,shown),keep4Get4:()=>keep4.get4(),keep4Recover:()=>({ok:true}),
  keep4Weekly:({planned,skip,apply,keepWeekly,swapReason}={})=>{const v=read().profile||{reasons:['life']};if(skip)return {ok:true,skip:keep4SkipLine(v,planned)};const preview=keep4ProfileChange(v,planned,{keepWeekly,swapReason});if(apply){write({profile:{...v,...preview.next}});return {ok:true};}return {ok:true,preview,reasons:v.reasons||[]};},
  recordTopik4:row=>write({answers:[...(read().answers||[]),row].slice(-600)}),answerExam:()=>({ok:true}),
  reviewDone:ko=>{const i=DUE.findIndex(row=>row.ko===ko);return i<0?{ok:false}:add('reviewed',i);},
  exit:()=>({unavailable:true})};
}
