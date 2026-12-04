// Atlas 단계 4-2 생활 — 셸(app-shell.mjs)의 진짜 문장을 떼어 돈다(셸은 node에서 못 올린다 — tests/lib/source-statements.cjs).
// ① 알림 입력(reminderInputs)의 세 갈래: 판정 없음(지금 판 — 진도의 dueAt) · 확인 중(복습 때 없음) · 엔진(판정의 때).
// ② 생활 배선(mountLifeLearning)을 깃발마다: 입구를 받는 수 · 생활 화면에 넘긴 learning 열쇠 · 홈 계획(createPlan)에 넘긴 due · 알림 입력.
// 입구(lazyAtlasNext) · 판정 감시(watchLifeDue) · 화면 · 학습 화면 · 알림은 가짜이고, 깃발 식(atlasNextOn · atlasNextGuestOn)과 입구를 줄지
// (atlasEntryFor — 신판 한 길 3단계, 유호님 12-04)는 셸 원문 그대로다.
// Fable 5.2 합친 끝 판 넘친 #11(atlas-redesign-stage4-acct-life-final-20261113 — 꺼진 판 갈래는 atlas-next-off.test.mjs도 본다).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
import {sourceStatements} from '../../../tests/lib/source-statements.cjs';

const DAY=86400000,NOW=Date.UTC(2026,10,13,3,0,0);
const statements=sourceStatements(fs.readFileSync(new URL('../app-shell.mjs',import.meta.url),'utf8'));
const reminderSource=statements.function('reminderInputs');
// 바깥 이름은 life · studyTimes 둘이다. 이 모듈의 Date(시험의 Date 흉내)로 돈다.
const reminderInputs=(life,studyTimes=()=>[])=>new Function('life','studyTimes',`'use strict';${reminderSource}\nreturn reminderInputs;`)(life,studyTimes)();
const plain=value=>JSON.parse(JSON.stringify(value));

test('셸 알림 입력(원문)의 세 갈래 — 판정 없음은 진도의 dueAt · 확인 중은 복습 때 없음 · 엔진은 판정의 때, 판정이 있으면 돌아올 것은 복습 기록이 있는가(Fable 5.2 합친 끝 판 넘친 #11)',t=>{
 t.mock.timers.enable({apis:['Date'],now:NOW});
 const reviews={'r-1':{dueAt:NOW+60000},'r-2':{dueAt:NOW-DAY},'r-3':{dueAt:null}},calls=[];
 const lifeDue=value=>({judge:(snapshot,now)=>{calls.push([snapshot,now]);return value;}});
 const life=(due,snapshot={reviews},education=null)=>({progress:{exportSnapshot:()=>snapshot},education,lifeDue:due});
 // (가) 판정 없음 — 입구가 없어 lifeDue가 없거나, 이 문서가 지금 판으로 정해져 판정이 null이다.
 for(const due of [null,undefined,lifeDue(null)]){
  const value=reminderInputs(life(due));
  assert.deepEqual([value.reviews,value.hasReturn],[[NOW+60000,NOW-DAY],true],'진도의 dueAt 그대로(수가 아닌 것만 뺀다)');
  assert.equal(reminderInputs(life(due,{reviews:{'r-3':reviews['r-3']}})).hasReturn,false,'때(dueAt)가 있는 복습이 없으면 돌아올 것이 없다');
 }
 // (나) 확인 중 — 복습 알림을 잡지 않는다(엔진이 되면 진도가 다시 부른다). 돌아올 것은 복습 기록이 있는가.
 const checking=reminderInputs(life(lifeDue({state:'checking',ids:[],times:[NOW+5]})));
 assert.deepEqual([checking.reviews,checking.hasReturn],[[],true],'확인 중에는 복습 때가 없다');
 // 4-8 §24-2: 확인 중의 빈 복습 때는 「아직 모른다」 — 2단 서버 요약으로 보내지 않게 표지를 단다. 엔진 · 지금 판은 표지가 거짓이다.
 assert.equal(checking.reviewsPending,true);
 for(const due of [null,lifeDue(null)])assert.equal(reminderInputs(life(due)).reviewsPending,false,'지금 판은 보낸다');
 assert.equal(reminderInputs(life(lifeDue({state:'engine',ids:[],times:[]}))).reviewsPending,false,'엔진 판정은 보낸다');
 assert.equal(reminderInputs(life(lifeDue({state:'checking'}),{reviews:{}})).hasReturn,false);
 assert.equal(reminderInputs(life(lifeDue({state:'checking'}),{reviews:{'r-3':reviews['r-3']}})).hasReturn,true,'판정이 있으면 복습 기록이 있는 것만으로 돌아올 것이 있다');
 // (다) 엔진 — 판정의 때(돌아온 것 · 앞으로 열릴 것) 그대로 · 진도의 dueAt은 읽지 않는다.
 const times=[NOW+3600000,NOW+2*DAY];
 const engine=reminderInputs(life(lifeDue({state:'engine',ids:['r-1'],times})));
 assert.deepEqual([engine.reviews,engine.hasReturn],[times,true]);
 assert.notEqual(engine.reviews,times,'판정의 배열을 그대로 넘기지 않는다(알림이 고쳐도 판정은 그대로)');
 assert.deepEqual(reminderInputs(life(lifeDue({state:'engine',ids:[],times:[]}),{reviews:{'r-3':reviews['r-3']}})).reviews,[]);
 // 판정은 진도의 지금 기록과 지금 시각으로 한 번 잰다.
 calls.length=0;
 const snapshot={reviews};
 reminderInputs(life(lifeDue({state:'engine',ids:[],times:[]}),snapshot));
 assert.equal(calls.length,1);
 assert.equal(calls[0][0],snapshot);
 assert.equal(calls[0][1],NOW);
 // 시험 날짜(YYYY-MM-DD)는 세 갈래 모두 돌아올 것이다.
 const exam={metrics:()=>({plan:{examPlan:{exam:{date:'2027-01-17'},goals:[]}}})};
 for(const due of [null,lifeDue({state:'checking'}),lifeDue({state:'engine',ids:[],times:[]})]){
  const value=reminderInputs(life(due,{reviews:{}},exam));
  assert.deepEqual([value.hasReturn,value.exam],[true,{date:'2027-01-17'}]);
 }
});

// 셸 한 벌 — mountLifeLearning을 그대로 돌린다. keep은 생활 세션처럼 조각을 이름으로 들고(life.lifeDue · life.education이 그것을 읽는다), 붙인 차례를 남긴다.
// marks는 이 기기의 표(열쇠 → 값), search는 문서 주소의 물음 글이다.
function shell({features={},owner='acct-1',operating=true,marks={},search=''}={}){
 const seen={entries:[],watches:[],life:[],education:[],plans:[],reminders:[],kept:[],judges:[],opens:0};
 const judged={state:'engine',ids:['r-1'],nextAt:null,times:[NOW+1],upcoming:[]};
 const progress={owner,exportSnapshot:()=>({reviews:{'r-1':{dueAt:NOW-DAY}}})};
 const parts=new Map(),releases=[];
 const keep=(name,value,dispose=v=>v?.dispose?.())=>{seen.kept.push(name);parts.set(name,value);releases.push(()=>dispose(value));return value;};
 const context={console,Promise,queueMicrotask,
  connection:{mode:operating?'account':'rehearsal',features},
  lazyAtlasNext:who=>{const entry={owner:who,lifeCoach:async()=>{seen.opens+=1;return null;},retired:()=>()=>{},reopened:()=>()=>{},note(){},dispose(){}};seen.entries.push(entry);return entry;},
  worldLearning:{life:{watchLifeDue:options=>{seen.watches.push(options);return {judge:(snapshot,now)=>{seen.judges.push([snapshot,now]);return judged;},state:()=>'engine',coach:()=>'coach',nextAt:id=>`at:${id}`,dispose(){}};}},engine:{createGame(){}},createLearningSync(){}},
  LESSONS:['레슨'],hangulMigrationPort:null,
  createLifeExperience:options=>{seen.life.push(options);return {start(){},reviewStart(){},dispose(){}};},
  home:{connectEducation(){},connectPlayLevel(){},connectReminders(){},toast(){}},
  life:{get progress(){return progress;},get lifeDue(){return parts.get('lifeDue')??null;},get education(){return parts.get('education')??null;},answers:null},
  worldUrl:value=>value,show(){},repaintWritingRow(){},writingRow:()=>'',speakingModule:null,
  createWorldLearningPlan:options=>{seen.plans.push(options);return {selected:null};},
  operating,client:{snapshot:owner==='guest'?null:{accountId:owner}},guestGames:()=>['hangul'],
  createWorldEducation:options=>{seen.education.push(options);return {dispose(){},metrics:()=>({plan:null}),townEvidence:()=>null};},
  worldPosition:{},responsesOn:false,account:{},launchGame(){},classworkThisWeek(){},writingReady:()=>false,writingCandidates:()=>[],
  localStorage:{getItem:key=>Object.hasOwn(marks,key)?marks[key]:null,setItem(){}},location:{search},URLSearchParams,writingOwnerId:()=>owner,openWriting(){},readWritingSummary:()=>({times:[]}),openSpeaking(){},prepareLearningHost(){},
  worldTownCheck:{topik2Near:()=>false},town(){},quietTownCheck(){},townEntry:null,window:{},
  createTrailTimes:()=>({read:()=>[],dispose(){}}),
  createWorldReminders:options=>{seen.reminders.push(options);return {schedule(){},dispose(){},askMarkup:()=>''};},
  studyTimes:()=>[],openReminder(){},repaintReminderCard(){},worldPush:null,pushOn:false,close(){},
 };
 vm.createContext(context);
 const run=text=>vm.runInContext(text,context);
 run(statements.declaration('atlasNextOn'));
 run(statements.declaration('atlasNextGuestOn'));
 run(statements.declaration('atlasEntryFor'));
 run(reminderSource);
 run(statements.function('mountLifeLearning'));
 run('mountLifeLearning')({owner,progress,keep});
 return {seen,judged,release:()=>{for(const release of releases.reverse())release();}};
}

test('셸 생활 배선(원문 mountLifeLearning) — 입구는 atlasNext가 켜지고, 손님이면 손님 깃발이 켜졌을 때, 계정이면 늘 받고(신판 한 길 3단계 — 유호님 12-04), 그때만 생활 화면에 next · 홈 계획에 due를 넘기며 알림이 판정을 읽는다(합친 끝 판 넘친 #11)',()=>{
 const SWITCH='synk.atlas.switch.acct-1',MARK='synk.atlas.next.acct-1';
 const OFF=['hangulMigration','ui','education','trail','reminders'],ON=['atlasNext','lifeDue',...OFF];
 for(const [label,options,on] of [
  ['꺼짐 · 계정',{features:{},owner:'acct-1'},false],
  ['꺼짐 · 손님',{features:{},owner:'guest'},false],
  ['손님 깃발만(atlasNext 없음 — 뜻 없음) · 손님',{features:{atlasNextGuest:true},owner:'guest'},false],
  ['atlasNext가 참(true)이 아닌 값 · 계정',{features:{atlasNext:'true',atlasNextGuest:true},owner:'acct-1'},false],
  ['켬 · 손님 깃발 끔 · 손님',{features:{atlasNext:true},owner:'guest'},false],
  // 계정 — 깃발이 켜지면 표 · 주소와 상관없이 늘 입구를 받는다(신판 한 길 3단계 — 켜짐은 입구가 서버 스위치에 물어 정한다).
  ['켬 · 계정 · 표 없음',{features:{atlasNext:true},owner:'acct-1'},true],
  ['켬 · 계정 · 꺼짐 답만',{features:{atlasNext:true},owner:'acct-1',marks:{[SWITCH]:'{"on":false}'}},true],
  ['켬 · 계정 · 다른 계정의 켜짐 답',{features:{atlasNext:true},owner:'acct-1',marks:{'synk.atlas.switch.acct-2':'{"on":true}','synk.atlas.next.acct-2':'{"went":true}'}},true],
  ['켬 · 계정 · 주소가 다른 값(?atlasnext=0)',{features:{atlasNext:true},owner:'acct-1',search:'?atlasnext=0'},true],
  ['켬 · 계정 · 켜짐 답',{features:{atlasNext:true},owner:'acct-1',marks:{[SWITCH]:'{"on":true}'}},true],
  ['켬 · 계정 · 간 적 있음(went) · 꺼짐 답',{features:{atlasNext:true},owner:'acct-1',marks:{[SWITCH]:'{"on":false}',[MARK]:'{"went":true,"off":true}'}},true],
  ['켬 · 계정 · 옛 켜는 주소(?atlasnext=1)',{features:{atlasNext:true},owner:'acct-1',search:'?opening=off&atlasnext=1'},true],
  ['꺼짐 · 계정 · 켜짐 답 · 옛 켜는 주소',{features:{},owner:'acct-1',marks:{[SWITCH]:'{"on":true}'},search:'?atlasnext=1'},false],
  ['켬 · 손님 깃발 끔 · 손님 · 옛 켜는 주소',{features:{atlasNext:true},owner:'guest',search:'?atlasnext=1'},false],
  ['켬 · 손님 깃발 켬 · 손님',{features:{atlasNext:true,atlasNextGuest:true},owner:'guest'},true],
  ['켬 · 손님 깃발 켬 · 계정(리허설) · 표 없음',{features:{atlasNext:true,atlasNextGuest:true},owner:'acct-1',operating:false},true],
 ]){
  const {seen,judged,release}=shell(options);
  try{
   // 입구 받기 · 판정 감시
   assert.deepEqual(seen.entries.map(entry=>entry.owner),on?[options.owner]:[],`${label}: 입구를 받는 수`);
   assert.equal(seen.watches.length,on?1:0,`${label}: 판정 감시`);
   assert.deepEqual(seen.kept,on?ON:OFF,`${label}: 붙인 조각과 차례(입구가 생활 화면보다 먼저)`);
   if(on){
    const [watch]=seen.watches;
    assert.deepEqual(watch.lessons,['레슨']);
    void watch.open();assert.equal(seen.opens,1,`${label}: 판정 감시가 여는 코치는 그 입구의 생활 코치`);
   }
   // 생활 화면에 넘긴 learning — 꺼진 판은 { coach · prepare · life } 그대로(4-2 앞), 켜진 판만 판 겉 입구(next)를 더한다.
   const learning=seen.life[0].learning;
   assert.deepEqual(Object.keys(learning),on?['coach','prepare','life','next']:['coach','prepare','life'],`${label}: learning 열쇠`);
   if(on)assert.deepEqual([learning.next.state(),learning.next.nextAt('r-1'),learning.next.coach()],['engine','at:r-1','coach'],`${label}: next는 그 판정 감시를 읽는다`);
   // 학습 화면의 입구 · 홈 계획의 판정(due)
   assert.equal(seen.education[0].atlasNext,on?seen.entries[0]:null,`${label}: 학습 화면의 입구`);
   const snapshot={reviews:{}};
   seen.education[0].createPlan({progress:snapshot,now:1234,settings:{}});
   assert.equal(Object.hasOwn(seen.plans[0],'due'),on,`${label}: 홈 계획에 due를 넘기는가`);
   if(on){
    assert.equal(seen.plans[0].due,judged,`${label}: due는 판정 감시가 잰 판정`);
    assert.deepEqual(seen.judges.at(-1),[snapshot,1234],`${label}: 계획이 준 진도 · 시각으로 잰다`);
    const before=Date.now();seen.education[0].createPlan({progress:snapshot,settings:{}});
    assert.ok(seen.judges.at(-1)[1]>=before&&seen.judges.at(-1)[1]<=Date.now(),`${label}: 시각이 없으면 지금`);
   }
   // 알림 입력은 같은 판정을 읽는다(켜진 판 — 엔진의 때) · 꺼진 판은 진도의 dueAt.
   assert.deepEqual(plain(seen.reminders[0].read()).reviews,on?[NOW+1]:[NOW-DAY],`${label}: 알림 입력의 복습 때`);
  }finally{release();}
 }
});

// 셸 입구 겉(lazyAtlasNext) 원문 — 입구 모듈 받기 자리(atlasEntryModule — 셸에서 입구를 부르는 단 하나의 동적 import, 미리 받기와 같이 쓴다)만
// 시험의 받기(loadEntry)로 바꿔 끼운다.
const lazySource=statements.function('lazyAtlasNext').replace('atlasEntryModule()','loadEntry()');
test('셸 입구 받기 자리 — 입구 모듈을 부르는 곳은 atlasEntryModule 하나이고, lazyAtlasNext와 미리 받기(warmAtlas)가 같이 쓴다(B 전 묶음 15 뿌리)',()=>{
 const shell=fs.readFileSync(new URL('../app-shell.mjs',import.meta.url),'utf8');
 assert.equal(shell.split("const atlasEntryModule=()=>import('./world-atlas-next.mjs');").length-1,1,'입구 모듈 받기는 한 자리');
 assert.equal(shell.split("import('./world-atlas-next.mjs')").length-1,1,'셸의 다른 곳은 입구 모듈을 직접 부르지 않는다');
 assert.equal(statements.function('lazyAtlasNext').split('atlasEntryModule()').length-1,1,'lazyAtlasNext는 그 자리로 받는다');
 assert.match(shell,/const warmAtlas=\(\)=>\{atlasWarm\?\?=atlasEntryModule\(\)\.then\(module=>module\.warmEngine\?\.\(\)\)\.catch\(\(\)=>\{\}\);\};/,'미리 받기도 같은 자리로 받고 엔진은 입구가 받는다');
});
function lazyShell({operating=true,loadEntry,client={generation:1,snapshot:{accountId:'acct-1'},accessToken:'tok',tabId:'tab',expire(){}},account={prepareAtlasTrail:()=>({})}}={}){
 return new Function('operating','account','client','currentLang','hasString','t','loadEntry',`'use strict';${lazySource}\nreturn lazyAtlasNext;`)(operating,account,client,()=>'ko',()=>false,key=>key,loadEntry);
}
function fakeEntry(){
 const seen={notes:[],options:null,trail:null,disposed:false};
 const entry={reopened(){},practiceCoach:async()=>'practice-coach',lifeCoach:async()=>'life-coach',note:(kind,outcome)=>seen.notes.push([kind,outcome?.code??null]),retired:()=>()=>{},guestMove:async()=>null,noteLogout:async()=>false,redecide(){},health:()=>null,dispose(){seen.disposed=true;}};
 return {seen,module:{createAtlasNext:options=>{seen.options=options;return entry;},rehearsalTrail:options=>{seen.trail=options;return {};}}};
}

test('셸 입구 겉(원문 lazyAtlasNext) — 입구 모듈을 한 번 못 받아 면에 지금 판을 준 뒤 다음에 받으면 판이 풀렸다고 한 번 알리고, 받기 전의 계기는 모았다가 흘려보낸다(Fable 5.2 합친 끝 판 F9)',async()=>{
 assert.ok(lazySource.includes('loadEntry()'),'입구 받기 자리를 바꿔 끼웠다');
 const {seen,module}=fakeEntry();let tries=0;
 const lazy=lazyShell({loadEntry:()=>++tries===1?Promise.reject(Error('모듈')):Promise.resolve(module)})('acct-1');
 const reopened=[];lazy.reopened(detail=>reopened.push(detail));
 lazy.note('save',{ok:false,code:'LIFE_NO_COACH'});
 await assert.rejects(lazy.lifeCoach(),/모듈/,'첫 받기 실패 — 생활 판정은 지금 판');
 assert.deepEqual(reopened,[]);
 assert.equal(await lazy.practiceCoach([]),'practice-coach','다음에 받으면 짧은 연습은 새 길');
 assert.deepEqual(reopened,[{reason:'loaded'}],'받기 실패로 지금 판을 준 뒤 받았으니 한 번 알린다(생활 판정이 다시 묻는다)');
 assert.deepEqual(seen.notes,[['save','LIFE_NO_COACH'],['load','ENTRY_IMPORT']],'받기 전의 계기를 흘려보낸다 — 입구 받기 실패도 계기에 한 번(설계 주인 11-23 조건 1)');
 assert.equal(await lazy.lifeCoach(),'life-coach');
 assert.equal(reopened.length,1,'한 번만');
 lazy.note('load',{ok:true});
 assert.equal(seen.notes.length,3,'받은 뒤에는 바로 넘긴다');
 lazy.dispose();lazy.note('save',{ok:false,code:'AFTER'});
 assert.equal(seen.notes.length,3,'닫은 뒤의 계기는 버린다');
 // 처음부터 받으면 알리지 않는다
 const fine=fakeEntry(),quiet=lazyShell({loadEntry:()=>Promise.resolve(fine.module)})('acct-1'),heard=[];quiet.reopened(d=>heard.push(d));
 await quiet.lifeCoach();assert.deepEqual(heard,[],'받기 실패가 없었으면 알림도 없다');
 // 받기 전 계기는 50개까지만 모은다
 const many=fakeEntry(),lots=lazyShell({loadEntry:()=>Promise.resolve(many.module)})('acct-1');
 for(let i=0;i<60;i+=1)lots.note('save',{ok:false,code:'EARLY'});
 await lots.lifeCoach();assert.equal(many.seen.notes.length,50);
});

// 설계 주인 11-23 조건 1: 깃발이 잘못 켜져 새 길 입구(world-atlas-next.mjs)가 없을 때(404). 부르는 곳(짧은 연습 · 시험 형식 · 게임 문 · 생활 판정 ·
// 홈)은 이 실패를 받아 지금 판으로 간다(world-learning-ui · app-shell의 catch — 브라우저 측정은 ③ 사슬 배경). 셸은 첫 실패만 계기에 남긴다.
test('셸 입구 겉(원문) — 입구가 없을 때(404) 부르는 곳마다 실패를 받아 지금 판으로 가고, 계기에는 첫 실패 한 번만 남는다(설계 주인 11-23 조건 1)',async()=>{
 let tries=0;
 const missing=()=>{tries+=1;return Promise.reject(new TypeError('Failed to fetch dynamically imported module'));};
 for(const owner of ['guest','acct-1']){
  tries=0;
  const lazy=lazyShell({loadEntry:missing})(owner);
  lazy.note('save',{ok:false,code:'EARLY'});
  assert.deepEqual(lazy.health(),{early:[{kind:'save',ok:false,code:'EARLY'}]},`${owner}: 받기 전 계기는 셸이 입구와 같은 꼴로 준다`);
  for(let round=0;round<3;round+=1){
   await assert.rejects(lazy.practiceCoach([]),/Failed to fetch/,`${owner}: 짧은 연습은 실패를 받는다(부르는 곳이 지금 판으로 간다)`);
   await assert.rejects(lazy.mockCoach([]),/Failed to fetch/);
   await assert.rejects(lazy.gameDoor('hangul'),/Failed to fetch/);
   await assert.rejects(lazy.lifeCoach(),/Failed to fetch/);
   await assert.rejects(lazy.homeCoach([]),/Failed to fetch/);
  }
  assert.equal(tries,15,`${owner}: 부를 때마다 다시 받아 본다(브라우저는 실패한 모듈을 문서 안에서 다시 받지 않는다)`);
  assert.deepEqual(lazy.health(),{early:[{kind:'save',ok:false,code:'EARLY'},{kind:'load',ok:false,code:'ENTRY_IMPORT'}]},`${owner}: 입구 실패는 계기에 한 번`);
  // 입구가 없으면 받기를 기다리지 않는 겉은 비어 있다
  assert.equal(lazy.planLog({}),null);assert.equal(lazy.lookbackOf({}),null);assert.equal(lazy.firstAnswersOf({}),null);
  assert.equal(await lazy.readResponses({}),null);assert.equal(await lazy.noteLogout(),false);
  const quit=lazy.retired({},()=>{});assert.equal(typeof quit,'function');lazy.redecide('account');
  lazy.dispose();
  assert.equal(await lazy.practiceCoach([]),null,`${owner}: 닫은 뒤에는 받지 않는다`);
  assert.equal(tries,15);
 }
 // 받는 사이에 닫혔으면 실패를 남기지 않는다(떠난 주인의 계기다)
 let fail;
 const closing=lazyShell({loadEntry:()=>new Promise((resolve,reject)=>{fail=reject;})})('acct-1');
 const pending=closing.lifeCoach();
 await Promise.resolve();
 closing.dispose();fail(new TypeError('Failed to fetch dynamically imported module'));
 await assert.rejects(pending,/Failed to fetch/);
 assert.deepEqual(closing.health(),{early:[]},'닫은 뒤의 받기 실패는 남기지 않는다');
});

test('셸 입구 겉(원문) — 리허설 나르개의 401은 그 나르개를 만든 로그인의 세대 · 주인일 때만 로그인으로 보낸다(Fable 5.2 합친 끝 판 넘친 #26 · #27 배선)',async()=>{
 const {seen,module}=fakeEntry();
 const client={generation:4,snapshot:{accountId:'acct-1'},accessToken:'tok',tabId:'tab',expired:0,expire(){this.expired+=1;}};
 const lazy=lazyShell({operating:false,client,loadEntry:()=>Promise.resolve(module)})('acct-1');
 await lazy.practiceCoach([]);
 const trail=seen.trail;assert.equal(typeof trail?.onAuth,'function','리허설은 나르개를 만든다');
 assert.deepEqual(trail.headers(),{Authorization:'Bearer tok','X-Synk-Rehearsal-Tab':'tab'});
 assert.equal(trail.owner(),'acct-1');
 trail.onAuth();assert.equal(client.expired,1,'같은 로그인의 401은 로그인으로(client.expire)');
 client.generation=5; // 로그아웃 뒤 같은 합성 계정으로 다시 들어온 새 로그인
 trail.onAuth();assert.equal(client.expired,1,'앞 로그인의 늦은 401은 새 로그인을 건드리지 않는다');
 client.generation=4;client.snapshot={accountId:'acct-2'};
 trail.onAuth();assert.equal(client.expired,1,'다른 계정이면 버린다');
 // 운영은 계정 길(prepareAtlasTrail), 손님은 나르개 없음
 const op=fakeEntry(),calls=[];
 const operated=lazyShell({operating:true,account:{prepareAtlasTrail:()=>calls.push('trail')},loadEntry:()=>Promise.resolve(op.module)})('acct-1');
 await operated.practiceCoach([]);op.seen.options.trail();assert.deepEqual(calls,['trail']);
 const guest=fakeEntry(),visitor=lazyShell({operating:false,loadEntry:()=>Promise.resolve(guest.module)})('guest');
 await visitor.practiceCoach([]);assert.equal(guest.seen.options.trail,null);
});

// k 검수 GPT L885의 차례를 셸까지 넣어 돈다(설계 주인 11-30 23시 10분 6-6) — 셸 원문 lazyAtlasNext가 진짜 rehearsalTrail로 나르개를 짓고, 받기는
// globalThis.fetch 흉내다. 리허설 나르개는 주인(계정 id)만 견주므로 같은 계정으로 다시 들어온 뒤의 늦은 401도 onAuth를 부른다. 그 401을 버리는
// 것은 셸의 onAuth다 — 나르개를 지은 로그인의 세대(client.generation)와 주인이 지금과 같을 때만 로그인으로 보낸다(합친 끝 판 넘친 #26).
test('셸까지 넣은 차례(원문 lazyAtlasNext + 진짜 rehearsalTrail) — 같은 로그인의 401은 로그인으로 보내고, 같은 계정으로 다시 로그인한 뒤 앞 로그인 요청의 늦은 401은 새 로그인을 건드리지 않는다(k 검수 GPT L885 · 설계 주인 11-30 23시 10분 6-6)',async()=>{
 const real=await import(process.env.SYNK_ATLAS_NEXT_MODULE?pathToFileURL(process.env.SYNK_ATLAS_NEXT_MODULE).href:'../world-atlas-next.mjs');
 const fetches=[],original=globalThis.fetch;
 globalThis.fetch=(url,init)=>new Promise(resolve=>fetches.push({url,init,resolve}));
 try{
  const {seen,module}=fakeEntry();
  module.rehearsalTrail=real.rehearsalTrail;
  const client={generation:4,snapshot:{accountId:'acct-1'},accessToken:'tok-4',tabId:'tab',expired:0,expire(){this.expired+=1;}};
  const lazy=lazyShell({operating:false,client,loadEntry:()=>Promise.resolve(module)})('acct-1');
  await lazy.practiceCoach([]);
  const read=seen.options.trail;
  assert.equal(typeof read,'function','리허설은 진짜 나르개를 짓는다');
  const deny=at=>fetches[at].resolve({ok:false,status:401,json:async()=>({ok:false,error:'UNAUTHORIZED'})});
  // ① 같은 로그인의 401 — 로그인으로(client.expire 한 번)
  const first=read();
  assert.equal(fetches.length,1);
  assert.match(fetches[0].url,/rehearsal\/trail-account$/);
  assert.equal(fetches[0].init.headers.Authorization,'Bearer tok-4');
  deny(0);
  await assert.rejects(first,error=>error.status===401);
  assert.equal(client.expired,1,'같은 로그인의 401은 로그인으로');
  // ② 앞 로그인(세대 4)의 요청이 떠난 뒤 로그아웃하고 같은 계정으로 다시 들어온다(세대 5 · 새 토큰). 그 뒤 앞 요청이 401로 돌아온다.
  const late=read();
  assert.equal(fetches[1].init.headers.Authorization,'Bearer tok-4','앞 로그인의 토큰으로 떠났다');
  client.generation=5;client.accessToken='tok-5';
  deny(1);
  await assert.rejects(late,error=>error.status===401,'그 요청은 실패로 끝난다');
  assert.equal(client.expired,1,'앞 로그인의 늦은 401은 새 로그인을 로그인 화면으로 돌리지 않는다');
 }finally{globalThis.fetch=original;}
});

// 학습 기록 토글(원문 change 듣개) — 저장이 실패하면 계정을 한 번 다시 읽고, 다시 읽기가 끝날 때까지 토글을 잠근다(먼저 풀면 옛 체크 · 판 번호로
// 다시 눌러 또 실패했다 — 카본 Fable 처리 다시 검수 A1). 다시 읽기가 끝나면 프로필을 다시 그린다(넘친 #12).
test('학습 기록 토글 실패 — 계정 다시 읽기가 끝날 때까지 토글을 잠그고, 끝나면 풀고 프로필을 다시 그린다(셸 원문 change 듣개 · 카본 A1 · 넘친 #12)',async()=>{
 const shell=fs.readFileSync(new URL('../app-shell.mjs',import.meta.url),'utf8');
 const head="document.addEventListener('change',";
 const start=shell.indexOf(head);
 assert.ok(start>0,'change 듣개');
 const end=shell.indexOf('\n',shell.indexOf("control.disabled=false;});});",start));
 const body=shell.slice(start+head.length,shell.lastIndexOf(');',end));
 let release;
 const refreshed=new Promise(resolve=>{release=resolve;});
 const calls=[];
 const account={
  setLearning:async()=>{throw Object.assign(new Error('뒤 확인 실패'),{code:'NETWORK'});},
  refreshLearning:()=>{calls.push('refresh');return refreshed;},
 };
 const control={checked:true,disabled:false,dataset:{revision:'3'},matches:selector=>selector==='[data-world-learning]'};
 // 듣개 몸이 쓰는 셸의 이름(학습일 답 지우기와 그 저장소)도 넘긴다 — 실패한 갈래에서도 그 계정의 학습일 답을 지운다(4-4c 끝 판 Fable F3).
 const cleared=[];
 const listen=new Function('account','life','client','home','errorText','profile','town','screen','clearMonthAnswer','localStorage',`'use strict';return (${body});`)(
  account,{owner:'acct-1',atlasNext:{redecide:()=>calls.push('redecide')}},{snapshot:{accountId:'acct-1'}},
  {toast:()=>calls.push('toast')},error=>error.message,()=>calls.push('profile'),()=>{},'world-profile',
  (storage,accountId)=>cleared.push([storage,accountId]),'local-storage');
 listen({target:control});
 assert.equal(control.disabled,true,'누르면 잠근다');
 for(let i=0;i<5;i+=1)await Promise.resolve();
 assert.deepEqual(calls,['toast','redecide','refresh'],'실패를 알리고 판을 다시 정하고 계정을 다시 읽는다');
 assert.deepEqual(cleared,[['local-storage','acct-1']],'실패한 갈래에서도 그 계정의 학습일 답을 지운다');
 assert.equal(control.checked,false,'되돌린 값');
 assert.equal(control.disabled,true,'다시 읽기가 끝나기 전에는 잠근 채');
 release({enabled:false,revision:4});
 for(let i=0;i<5;i+=1)await Promise.resolve();
 assert.equal(control.disabled,false,'다시 읽은 뒤 푼다');
 assert.deepEqual(calls.slice(3),['profile'],'서버 값으로 프로필을 다시 그린다');
});

// 검수 s3e2 GA1 · GA2: 공개 직후의 옛 계정 묶음에는 refreshLearning이 없다 — 그때는 restore()로 다시 읽는다. 기다리는 사이 다른 계정으로 바뀌면
// 누른 계정의 학습일 답만 지우고, 판을 다시 정하는 것은 생활 기록의 주인이 그 계정일 때만이다.
test('학습 기록 토글 — refreshLearning이 없으면 restore()로 다시 읽고, 기다리는 사이 계정이 바뀌어도 누른 계정의 학습일 답만 지운다(검수 s3e2 GA1 · GA2)',async()=>{
 const shell=fs.readFileSync(new URL('../app-shell.mjs',import.meta.url),'utf8');
 const head="document.addEventListener('change',";
 const start=shell.indexOf(head);
 const end=shell.indexOf('\n',shell.indexOf("control.disabled=false;});});",start));
 const body=shell.slice(start+head.length,shell.lastIndexOf(');',end));
 let fail,release;
 const restored=new Promise(resolve=>{release=resolve;});
 const calls=[],cleared=[];
 const account={setLearning:()=>new Promise((resolve,reject)=>{fail=reject;}),restore:()=>{calls.push('restore');return restored;}};
 const client={snapshot:{accountId:'acct-1'}};
 const life={owner:'acct-1',atlasNext:{redecide:()=>calls.push('redecide')}};
 const control={checked:true,disabled:false,dataset:{revision:'3'},matches:selector=>selector==='[data-world-learning]'};
 const listen=new Function('account','life','client','home','errorText','profile','town','screen','clearMonthAnswer','localStorage',`'use strict';return (${body});`)(
  account,life,client,{toast:()=>calls.push('toast')},error=>error.message,()=>calls.push('profile'),()=>{},'world-profile',
  (storage,accountId)=>cleared.push(accountId),'local-storage');
 listen({target:control});
 client.snapshot={accountId:'acct-2'};life.owner='acct-2';
 fail(Object.assign(new Error('충돌'),{code:'REVISION_CONFLICT'}));
 for(let i=0;i<8;i+=1)await Promise.resolve();
 assert.deepEqual(cleared,['acct-1'],'누른 계정의 학습일 답만 지운다 — 바뀐 계정의 답은 남는다');
 assert.deepEqual(calls,['toast','restore'],'생활 기록의 주인이 바뀌어 판은 다시 정하지 않고, refreshLearning이 없으니 restore로 다시 읽는다');
 assert.equal(control.disabled,true,'다시 읽기가 끝나기 전에는 잠근 채');
 release(true);
 for(let i=0;i<8;i+=1)await Promise.resolve();
 assert.equal(control.disabled,false,'다시 읽은 뒤 푼다');
 assert.deepEqual(calls.slice(2),['profile'],'다시 읽은 값으로 프로필을 다시 그린다');
});

// B 전 묶음 13 ③ · 23(설계 주인 12-04 02시 35분): 생활 기록을 다시 세울 때(창으로 돌아옴 · 게임 뒤 · 다시 잇기) 같은 주인이면 홈은 앞 요약 그대로
// 확인 중이다 — 레슨 수가 줄지 않는다. 주인이 바뀌면 빈 요약으로 비워 앞 주인의 수가 보이지 않는다. 세우기가 실패하면 읽지 못한 상태다.
test('B 전 묶음 13 ③ · 23 — 같은 주인을 다시 세우면 앞 요약에 확인 중만 더하고, 주인이 바뀌면 비우고, 세우기가 실패하면 읽지 못한 상태다(원문 onLoading · onError)',()=>{
 const options=statements.declarationNode('life').declarations[0].init.arguments[0].properties;
 const prop=name=>statements.text(options.find(item=>item.key?.name===name).value);
 const make=new Function('home','worldPush','LESSONS','PACKS','life',`'use strict';${statements.declaration('homeLife')}\n${statements.declaration('lifeHomeSummary')}\nreturn {onLoading:${prop('onLoading')},onError:${prop('onError')},drawn:value=>{homeLife=value;}};`);
 const painted=[],toasts=[],pushed=[],life={owner:'acct-1'};
 const shell=make({updateLearning:value=>painted.push(value),toast:message=>toasts.push(message)},{setAccount:owner=>pushed.push(owner)},new Array(22).fill(null),[{id:'p'}],life);
 const empty=owner=>({owner,completed:0,total:22,packs:[{id:'p'}],nextLesson:null,resume:false,dueCount:0,status:{phase:'loading'}});
 shell.onLoading({owner:'acct-1'});
 assert.deepEqual(painted.at(-1),empty('acct-1'),'처음 세우기 — 앞 요약이 없으면 빈 요약');
 const drawn={owner:'acct-1',completed:5,total:22,nextLesson:{id:'cafe-1',title:'카페'},resume:false,dueCount:2,packs:[{id:'p',completed:3,total:7}],status:{phase:'synced',saved:true}};
 shell.drawn(drawn);
 shell.onLoading({owner:'acct-1'});
 assert.deepEqual(painted.at(-1),{...drawn,status:{phase:'loading'}},'같은 주인 — 레슨 수 · 다음 레슨 · 팩 수는 그대로이고 상태만 확인 중');
 shell.onError(new Error('생활 진도를 확인하지 못했어요.'));
 assert.deepEqual(painted.at(-1),{...drawn,status:{phase:'unreadable'}},'세우기 실패 — 앞 요약 그대로 읽지 못한 상태(확인 중을 거둔다)');
 assert.deepEqual(toasts,['생활 진도를 확인하지 못했어요.']);
 life.owner='acct-2';
 shell.onLoading({owner:'acct-2'});
 assert.deepEqual(painted.at(-1),empty('acct-2'),'주인이 바뀌면 빈 요약 — 앞 주인의 수가 보이지 않는다');
 life.owner='acct-1';
 shell.onLoading({owner:'acct-1'});
 assert.deepEqual(painted.at(-1),empty('acct-1'),'버린 요약은 돌아온 앞 주인에게도 다시 쓰지 않는다');
 shell.onError(new Error(''));
 assert.deepEqual(painted.at(-1),{...empty('acct-1'),status:{phase:'unreadable'}},'처음 세우기가 실패해도 읽지 못한 상태');
 // 기록을 이미 세운 뒤(onReady 안)의 실패는 알림만 띄우고 그림을 덧칠하지 않는다(openLife가 다시 세우지 않는 선 기록이다).
 const paintedBefore=painted.length;life.mounted=true;
 shell.onError(new Error('알림 한 줄'));
 assert.equal(painted.length,paintedBefore,'선 기록 위에는 읽지 못한 그림을 그리지 않는다');
 assert.equal(toasts.at(-1),'알림 한 줄');
 assert.deepEqual(pushed,['acct-1','acct-1','acct-2','acct-1']);
 assert.ok(statements.function('mountLifeLearning').includes('onSummary:value=>{if(value?.owner===owner)homeLife=value;'),'홈에 그린 요약은 그 기록의 주인 것만 둔다');
});

test('B 전 묶음 13 ③ — 세우기가 실패한 기록에서 생활을 열면 한 번 다시 세우고 열고, 다시 실패하면 열지 않는다(원문 openLife)',async()=>{
 const make=new Function('life','lifeBlocked','showLifeRecovery',`'use strict';${statements.function('openLife')}\nreturn openLife;`);
 let epoch=1,mounted=false,reloads=0,fails=false;
 const opened=[],ui={next:()=>opened.push('next')};
 const life={ensure:()=>Promise.resolve(),closed:false,get epoch(){return epoch;},get mounted(){return mounted;},get ui(){return mounted?ui:null;},
  reload(){reloads+=1;epoch+=1;mounted=!fails;return Promise.resolve();}};
 const openLife=make(life,()=>false,()=>{});
 await openLife('next');
 assert.deepEqual([reloads,opened],[1,['next']],'실패한 기록 — 한 번 다시 세우고 연다');
 await openLife('next');
 assert.deepEqual([reloads,opened],[1,['next','next']],'선 기록은 다시 세우지 않는다');
 mounted=false;fails=true;
 await openLife('next');
 assert.deepEqual([reloads,opened],[2,['next','next']],'다시 세워도 실패하면 열지 않는다');
 life.closed=true;
 await openLife('next');
 assert.equal(reloads,2,'닫힌 문서에서는 다시 세우지 않는다');
});
