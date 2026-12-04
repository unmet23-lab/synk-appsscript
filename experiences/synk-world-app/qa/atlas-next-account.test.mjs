// Atlas 재설계 단계 4 ④ — WORLD 새 길 입구(world-atlas-next.mjs)의 계정 판 정하기(단계4_계획 §18-2 1 · §18-5-5 B4 · F6 · G4 · F7),
// 셸 알림(onAccount)에 따른 다시 정하기, 손님 → 계정 옮기기 물음(§18-5-3), 리허설 나르개.
// 앞쪽은 가짜 코치로 갈래를 하나씩 돌고, 끝의 한 바퀴는 진짜 엔진 코치 + 리허설 trail(rehearsal-trail.mjs)로 돈다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as atlas from '../../../packages/atlas/src/index.mjs';
import {pathToFileURL} from 'node:url';
// 변형 시험(qa/position-mutants.mjs의 entry)은 깬 입구 사본을 SYNK_ATLAS_NEXT_MODULE로 넘긴다. 그 밖에는 원본이다.
const {createAtlasNext,createAccountView,rehearsalTrail,NEXT_MARK,SEEN_MARK,CLEARED_MARK,PATH_READ_MARK}=await import(process.env.SYNK_ATLAS_NEXT_MODULE?pathToFileURL(process.env.SYNK_ATLAS_NEXT_MODULE).href:'../world-atlas-next.mjs');
import {createRehearsalTrail} from '../rehearsal-trail.mjs';
import {createPracticeNextSession} from '../world-practice-next.mjs';
import {watchLifeDue,createLifeNext} from '../world-life-next.mjs';
import {bankItems} from '../world-topik-items.mjs';
import {allowedPlays,nextPlay} from '../world-exam-form.mjs';
import {LESSONS} from '../life-content.mjs';
import {lifeItem} from '../life-items.mjs';
import {lessonSlot} from '../life-trail.mjs';

const POOL=[{itemKey:'topik-items.x1'}];
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
async function until(check,ms=8000){const end=Date.now()+ms;for(;;){const value=await check();if(value)return value;if(Date.now()>end)throw Error('기다린 일이 오지 않았다');await new Promise(resolve=>setTimeout(resolve,20));}}

function memoryStorage(entries=[]){
 const map=new Map(entries);
 return {map,getItem:key=>map.get(key)??null,setItem:(key,value)=>{map.set(key,String(value));},removeItem:key=>{map.delete(key);}};
}
const markOf=(storage,owner)=>JSON.parse(storage.getItem(NEXT_MARK+owner)??'{}');

// 가짜 계정 길 — 셸의 trail()처럼 부를 때마다 지금 값을 돌려준다. get(since, revision)은 state.get이 정한다.
// lookback(offset, revision)을 주면 나르개에 30일째 문장의 돌아보기 읽기가 있다(계정 클라이언트 trail.lookback — §21-22).
// responses(revision)를 주면 판 응답 읽기가 있다(계정 클라이언트 trail.responses — §22-5).
function accountLine({enabled=true,revision=1,learningSync=true,get=async()=>({summary:null,serverTime:0}),lookback=null,firstAnswers=null,responses=null}={}){
 const state={enabled,revision,learningSync,get,lookback,firstAnswers,responses,reads:0,gets:[],lookbacks:[],firsts:[],responseReads:[]};
 state.trail=async()=>{
  state.reads+=1;
  return {learning:{enabled:state.enabled,revision:state.revision},learningSync:state.learningSync,
   transport:at=>({get:since=>{state.gets.push({at,since});return state.get(since,at);},post:async()=>({accepted:[],clamped:[],summary:null,serverTime:0}),
    ...(state.lookback?{lookback:offset=>{state.lookbacks.push({at,offset});return state.lookback(offset,at);}}:{}),
    ...(state.firstAnswers?{firstAnswers:query=>{state.firsts.push({at,query});return state.firstAnswers(query,at);}}:{}),
    ...(state.responses?{responses:()=>{state.responseReads.push(at);return state.responses(at);}}:{})})};
 };
 return state;
}
const fail=(status,code,extra={})=>Object.assign(Error(code),{status,code,...extra});

// 가짜 코치 · 로더 — 엔진 모듈(SynkAtlas.load)은 storeName · createHealth만. 입구는 연 코치를 기록이 바뀐 셈의 겉(createWriteCount — 4-6e-2)으로 내므로
// 받은 코치가 그 가짜 코치인지는 options(가짜 코치마다 하나)로 견준다.
function fakeCoach({base=false,synced={ok:true,base:true},ready=Promise.resolve(),guestRecords=async()=>null}={}){
 const made={options:null,disposed:0,syncedCalls:0,ready,summary:()=>({storage:{base}}),synced:async()=>{made.syncedCalls+=1;return synced;},
  guestRecords:async options=>guestRecords(options),dispose(){made.disposed+=1;}};
 return made;
}
function fakeLoader(make=()=>fakeCoach(),{health=null}={}){
 const opened=[];
 const engine={storeName:atlas.storeName,...(health?{createHealth:()=>health}:{})};
 return {opened,load:async()=>({coach:options=>{const made=make(options);made.options=options;opened.push(made);return made;},SynkAtlas:{load:async()=>engine}})};
}
function recorder(){const notes=[];return {notes,note:(kind,outcome)=>notes.push([kind,outcome]),snapshot:()=>({notes:notes.length})};}

test('홈 플래너의 say는 셋째 인자(단위 → 이름)를 셸 이름표보다 먼저 쓴다 — 게임 줄이 맡은 단위의 이름을 넘긴다(4-6e-1 GB2 결정)',async()=>{
 const load=async()=>({coach:()=>fakeCoach(),SynkAtlas:{load:async()=>({storeName:atlas.storeName,renderReason:atlas.renderReason})}});
 const next=createAtlasNext({owner:'guest',storage:null,load,health:recorder(),label:id=>(id==='topik1.reading.x'?'읽기':null)});
 const planner=await next.homePlanner();
 const why={code:'unit.due',slots:{unit:'ko.word.w0609',days:3}};
 assert.equal(planner.say(why,'ko'),null,'셸 이름표는 단위 이름을 모른다');
 const names=id=>(id==='ko.word.w0609'?'왼쪽':null);
 assert.equal(planner.say(why,'ko',names),atlas.renderReason(why,{lang:'ko',label:names}));
 assert.ok(planner.say(why,'ko',names).includes('「왼쪽」'));
 assert.ok(planner.say(why,'en',names).includes('왼쪽'),'화면 언어를 따른다');
 // 이름표가 모르는 것은 셸 이름표로 물러선다(능력 이름).
 const skill={code:'skill.ease',slots:{skill:'topik1.reading.x',unit:'topik1.reading.x',from:3,to:2}};
 assert.equal(planner.say(skill,'ko',names),atlas.renderReason(skill,{lang:'ko',label:()=>'읽기'}));
 next.dispose();
});

test('처음인 기기 — 첫 받기가 요약(빈 요약 포함)을 받으면 새 길이고 「새 길 간 적 있음」을 남긴다, 다음 연습은 연 코치를 다시 쓴다',async()=>{
 const storage=memoryStorage(),line=accountLine(),{opened,load}=fakeLoader(),health=recorder();
 const next=createAtlasNext({owner:'acct-1',storage,trail:line.trail,load,health});
 const coach=await next.practiceCoach(POOL);
 assert.equal(coach.options,opened[0].options);
 const host=coach.options.host;
 assert.equal(host.account,'acct-1');assert.equal(host.revision,1);assert.equal(host.guest,undefined);assert.equal(host.legacy,undefined);
 assert.equal(typeof host.transport.get,'function');assert.equal(typeof host.onAccount,'function');assert.equal(host.health,health);
 assert.equal(coach.syncedCalls,1,'처음인 기기는 첫 받기를 기다린다');
 assert.deepEqual(markOf(storage,'acct-1'),{went:true,path:'upload',revision:1},'마지막으로 정한 길 · 판도 적는다(F1)');
 assert.equal(await next.practiceCoach(POOL),coach);assert.equal(opened.length,1);
 assert.deepEqual(health.notes.at(-1),['load',{ok:true}]);
 next.dispose();
});

test('처음인 기기 — 첫 받기가 안 되면 못 열고(까닭은 계기와 failure()에), 다음 누름이 코치를 다시 열어 받으면 연다',async()=>{
 for(const [label,synced] of [['NETWORK',{ok:false,kind:'offline',code:'NETWORK'}],['FEATURE_DISABLED',{ok:false,kind:'switch',code:'FEATURE_DISABLED'}],['FIRST_SYNC',{ok:true,base:false}]]){
  const storage=memoryStorage(),line=accountLine(),health=recorder();let down=true;
  const {opened,load}=fakeLoader(()=>fakeCoach({synced:down?synced:{ok:true,base:true}}));
  const next=createAtlasNext({owner:'acct-2',storage,trail:line.trail,load,health});
  assert.equal(next.failure(),null,'아직 묻지 않았다');
  assert.equal(await next.practiceCoach(POOL),null);
  assert.deepEqual(next.failure(),{code:label});
  assert.equal(opened[0].disposed,1,'연 코치를 닫는다');
  assert.deepEqual(health.notes.at(-1),['load',{ok:false,code:`PATH_${label}`}]);
  assert.equal(await next.practiceCoach(POOL),null);
  assert.equal(opened.length,2,'다음 누름은 코치를 다시 연다');
  assert.deepEqual(markOf(storage,'acct-2'),{});
  down=false;
  assert.ok(await next.practiceCoach(POOL),'받으면 연다');assert.equal(next.failure(),null,'코치를 주면 까닭이 없다');
  next.dispose();assert.equal(next.failure(),null);
 }
});

test('계정을 못 읽은 실패(네트워크 · 인증)는 붙들지 않는다 — 이번 연습은 못 열고, 다음 연습에서 다시 읽는다',async()=>{
 const line=accountLine();let down=true;const real=line.trail;
 line.trail=async()=>{if(down)throw Object.assign(Error('NETWORK'),{code:'NETWORK'});return real();};
 const health=recorder(),{load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-19',storage:memoryStorage(),trail:()=>line.trail(),load,health});
 assert.equal(await next.practiceCoach(POOL),null);
 assert.deepEqual(health.notes.at(-1),['load',{ok:false,code:'PATH_NETWORK'}]);assert.deepEqual(next.failure(),{code:'NETWORK'});
 down=false;
 assert.ok(await next.practiceCoach(POOL),'다음 연습에서 다시 읽어 새 길');assert.equal(next.failure(),null);
 next.dispose();
});

test('새 길에 다녀간 계정이 오프라인으로 다시 열면(계정 읽기 실패) 표지의 마지막 길 · 판으로 새 길 — 인증 실패 · 표지 없는 계정 · 다른 주인은 열지 않는다(Fable 5.2 끝 판 F1)',async()=>{
 const storage=memoryStorage([[NEXT_MARK+'acct-f1',JSON.stringify({went:true,path:'upload',revision:5})]]);
 const line=accountLine({revision:5});const real=line.trail;let down=true;
 line.trail=async()=>{if(down)throw Object.assign(Error('NETWORK'),{code:'NETWORK',retryable:true});return real();};
 const {opened,load}=fakeLoader(()=>fakeCoach({synced:{ok:false,kind:'offline',code:'NETWORK'}}));
 const next=createAtlasNext({owner:'acct-f1',storage,trail:()=>line.trail(),load,health:recorder()});
 const coach=await next.practiceCoach(POOL);
 assert.equal(coach.options,opened[0].options,'오프라인이어도 새 길');assert.equal(coach.options.host.revision,5,'표지의 판으로');
 assert.equal(coach.syncedCalls,0,'첫 받기를 기다리지 않는다');
 await assert.rejects(coach.options.host.transport.get(null),{code:'NETWORK'},'나르개는 부를 때 계정을 다시 읽는다 — 못 닿으면 그 실패');
 assert.deepEqual(await next.guestMove({watermarks:{}}),{failed:true},'계정을 못 읽은 채 연 판은 옮기기를 세지 않는다');
 down=false;
 await coach.options.host.transport.get(null);
 assert.deepEqual(line.gets.map(row=>row.at),[5],'닿으면 표지의 판으로 부른다(판이 달랐으면 서버가 409)');
 // 읽힌 계정이 그 판 그대로면 줄을 채워 미확인을 푼다 — 문서 내내 「못 셈」으로 남지 않는다(카본 끝 판 둘째 C)
 const readsAfter=line.reads;
 assert.equal(await next.practiceCoach(POOL),coach,'같은 코치 그대로');
 assert.equal(line.reads,readsAfter,'풀린 판은 연습마다 다시 읽지 않는다');
 assert.equal((await next.guestMove({watermarks:{}})).none,true,'다시 읽은 뒤에는 센다(이 기기엔 옮길 것 없음)');
 next.dispose();
 // 판을 다시 정한 뒤(앞 세대)에 그 코치의 나르개가 불리면 그 판의 나르개를 짓지 않고 PLAN_CHANGED로 던진다 — 물러진 판의 요청이 나가지
 // 않는다(j 검수 F1467 · j 설계 검토 A2 — 옛 F5 ③의 「표지의 판으로 부른다」를 걷었다)
 const s4=memoryStorage([[NEXT_MARK+'acct-f1s',JSON.stringify({went:true,path:'upload',revision:5})]]);
 const l4=accountLine({revision:6});let off4=true;
 const n4=createAtlasNext({owner:'acct-f1s',storage:s4,trail:async()=>{if(off4)throw fail(0,'NETWORK',{retryable:true});return l4.trail();},load:fakeLoader().load,health:recorder()});
 const c4=await n4.practiceCoach(POOL);assert.equal(c4.options.host.revision,5);
 n4.redecide('account');off4=false;
 await assert.rejects(c4.options.host.transport.get(null),{code:'PLAN_CHANGED'},'앞 세대 판의 나르개는 짓지 않는다');
 assert.deepEqual(l4.gets,[],'받기 요청이 나가지 않았다');
 n4.dispose();
 // 다시 읽은 계정의 쓰기 문이 닫혔으면(받기는 200으로 지나간다) 판을 다시 정한다
 const s5=memoryStorage([[NEXT_MARK+'acct-f1c',JSON.stringify({went:true,path:'upload',revision:5})]]);
 const l5=accountLine({revision:5});let off5=true;
 const n5=createAtlasNext({owner:'acct-f1c',storage:s5,trail:async()=>{if(off5)throw fail(0,'NETWORK',{retryable:true});return l5.trail();},load:fakeLoader().load,health:recorder()});
 const c5=await n5.practiceCoach(POOL);
 off5=false;l5.learningSync=false;
 await assert.rejects(c5.options.host.transport.get(null),{code:'PLAN_CHANGED'},'달라진 판으로는 부르지 않는다');
 await until(()=>c5.disposed===1);
 assert.equal((await n5.practiceCoach(POOL)).options.host.guest,true,'다시 정해 기기 길로');
 n5.dispose();
 // 쓰기 · 그 밖 알림의 다시 확인으로 읽혀도 풀린다
 const s6=memoryStorage([[NEXT_MARK+'acct-f1d',JSON.stringify({went:true,path:'upload',revision:5})]]);
 const l6=accountLine({revision:5});let off6=true;
 const n6=createAtlasNext({owner:'acct-f1d',storage:s6,trail:async()=>{if(off6)throw fail(0,'NETWORK',{retryable:true});return l6.trail();},load:fakeLoader().load,health:recorder()});
 const c6=await n6.practiceCoach(POOL);
 off6=false;const r6=l6.reads;
 c6.options.host.onAccount({kind:'other',code:'CONTRACT_UNSUPPORTED',status:426});
 await until(()=>l6.reads>r6);await tick();await tick();
 assert.equal(c6.disposed,0);
 const r6b=l6.reads;
 assert.equal((await n6.guestMove({watermarks:{}})).none,true,'다시 확인으로 읽힌 판도 센다');
 assert.equal(l6.reads,r6b,'다시 확인이 이미 풀었다 — 물음이 또 읽지 않는다');
 n6.dispose();
 // 나르개 · 다시 확인 없이 곧바로 물음이 읽어도 풀린다
 const s7=memoryStorage([[NEXT_MARK+'acct-f1e',JSON.stringify({went:true,path:'upload',revision:5})]]);
 const l7=accountLine({revision:5});let off7=true;
 const n7=createAtlasNext({owner:'acct-f1e',storage:s7,trail:async()=>{if(off7)throw fail(0,'NETWORK',{retryable:true});return l7.trail();},load:fakeLoader().load,health:recorder()});
 assert.deepEqual(await n7.guestMove({watermarks:{}}),{failed:true});
 off7=false;
 assert.equal((await n7.guestMove({watermarks:{}})).none,true,'다시 읽어 그 판 그대로면 센다');
 n7.dispose();
 // 인증 실패는 그 값으로 열지 않는다 · 표지 없는 계정은 못 연다 · 꼴에 안 맞는 계정 줄은 붙들지 않는다
 const denied=createAtlasNext({owner:'acct-f1',storage,trail:async()=>{throw Object.assign(Error('AUTH_REQUIRED'),{code:'AUTH_REQUIRED',status:401});},load,health:recorder()});
 assert.equal(await denied.practiceCoach(POOL),null,'인증 실패는 못 연다');denied.dispose();
 // 재시도 표시가 붙어도 인증 실패 · 주인 바뀜 · 그 밖의 거절은 표지로 열지 않는다(시험이 그 줄을 지키게 — Fable 5.2 끝 판 둘째 F5 ①)
 for(const error of [fail(401,'AUTH_REQUIRED',{retryable:true}),fail(undefined,'ACCOUNT_CHANGED',{retryable:true}),fail(403,'ACCOUNT_UNAVAILABLE',{retryable:false}),fail(503,'TRAIL_NOT_READY',{retryable:false})]){
  const kind=createAtlasNext({owner:'acct-f1',storage,trail:async()=>{throw error;},load:fakeLoader().load,health:recorder()});
  assert.equal(await kind.practiceCoach(POOL),null,`${error.code}(${error.status}) — 표지가 있어도 못 연다`);kind.dispose();
 }
 // 꼴에 안 맞는 표지(판 0 · 음수 · 글자 · 길 없음)는 열지 않는다(F5 ⑥)
 for(const mark of [{went:true,path:'upload',revision:0},{went:true,path:'upload',revision:-3},{went:true,path:'upload',revision:'5'},{went:true,revision:5},{went:true,path:'cloud',revision:5}]){
  const odd=createAtlasNext({owner:'acct-f1m',storage:memoryStorage([[NEXT_MARK+'acct-f1m',JSON.stringify(mark)]]),trail:async()=>{throw fail(0,'NETWORK',{retryable:true});},load:fakeLoader().load,health:recorder()});
  assert.equal(await odd.practiceCoach(POOL),null,`표지 ${JSON.stringify(mark)}는 열지 않는다`);odd.dispose();
 }
 const other=createAtlasNext({owner:'acct-f1-other',storage,trail:async()=>{throw Object.assign(Error('NETWORK'),{code:'NETWORK',retryable:true});},load,health:recorder()});
 assert.equal(await other.practiceCoach(POOL),null,'표지는 계정마다 — 다른 주인은 열지 않는다');other.dispose();
 let shape=false;const odd=createAtlasNext({owner:'acct-f1b',storage:memoryStorage(),trail:async()=>shape?real():({learning:null}),load:fakeLoader().load,health:recorder()});
 assert.equal(await odd.practiceCoach(POOL),null,'꼴에 안 맞는 계정 줄은 이번 연습만 못 연다');
 shape=true;assert.ok(await odd.practiceCoach(POOL),'다음 연습에서 다시 읽는다(ACCOUNT_UNREAD를 붙들지 않는다)');odd.dispose();
});

test('거절을 받은 뒤 다음 계정 읽기가 망 오류여도 표지로 그 판을 다시 열지 않는다 — 읽기가 한 번 성공하면 다시 표지를 쓴다(5-3 ② 넷째 검수 GA1)',async()=>{
 // 거절 셋 — 읽기의 인증 실패 · 주인 바뀜, 읽은 줄의 주인이 다른 계정.
 for(const [label,step] of [['401',fail(401,'AUTH_REQUIRED',{retryable:true})],['ACCOUNT_CHANGED',fail(undefined,'ACCOUNT_CHANGED',{retryable:true})],['다른 계정의 줄',{account:'acct-other',learning:{enabled:true,revision:5},learningSync:true}]]){
  const storage=memoryStorage([[NEXT_MARK+'acct-ga1x',JSON.stringify({went:true,path:'upload',revision:5})]]);
  const net=fail(0,'NETWORK',{retryable:true});let script=[net];
  const next=createAtlasNext({owner:'acct-ga1x',storage,trail:async()=>{const now=script.length>1?script.shift():script[0];if(now instanceof Error)throw now;return now;},load:fakeLoader().load,health:recorder()});
  assert.ok(await next.practiceCoach(POOL),'오프라인이면 표지의 판으로 새 길을 연다(미확인)');
  script=[step,net];
  assert.equal(await next.practiceCoach(POOL),null,`${label} 뒤 망 오류 — 표지 판을 다시 열지 않는다`);
  assert.equal(await next.practiceCoach(POOL),null,`${label} 뒤 다음 연습도 망 오류면 못 연다`);
  next.dispose();
 }
 const storage=memoryStorage([[NEXT_MARK+'acct-ga1y',JSON.stringify({went:true,path:'upload',revision:5})]]);
 const line=accountLine({revision:5});let mode='net';
 const next=createAtlasNext({owner:'acct-ga1y',storage,trail:async()=>{if(mode==='net')throw fail(0,'NETWORK',{retryable:true});if(mode==='auth'){mode='net';throw fail(401,'AUTH_REQUIRED',{retryable:true});}return line.trail();},load:fakeLoader().load,health:recorder()});
 assert.ok(await next.practiceCoach(POOL));
 mode='auth';assert.equal(await next.practiceCoach(POOL),null,'거절 뒤 망 오류면 못 연다');
 mode='ok';assert.ok(await next.practiceCoach(POOL),'계정을 읽으면 그 판으로 다시 연다');
 mode='net';next.redecide();assert.ok(await next.practiceCoach(POOL),'읽기가 한 번 성공한 뒤 다시 정할 때의 망 오류는 다시 표지(그 판)로 간다');
 next.dispose();
});

test('표지로 연 미확인 판을 다음 연습이 다시 읽다 인증 실패 · 주인 바뀜 · 그 밖의 거절이 나면 그 판을 다시 쓰지 않는다 — 일시 실패만 그대로 간다(5-3 ② 셋째 검수 B1)',async()=>{
 for(const error of [fail(401,'AUTH_REQUIRED',{retryable:true}),fail(undefined,'ACCOUNT_CHANGED',{retryable:true}),fail(403,'ACCOUNT_UNAVAILABLE',{retryable:false})]){
  const storage=memoryStorage([[NEXT_MARK+'acct-b1',JSON.stringify({went:true,path:'upload',revision:5})]]);
  let now=fail(0,'NETWORK',{retryable:true});
  const next=createAtlasNext({owner:'acct-b1',storage,trail:async()=>{throw now;},load:fakeLoader().load,health:recorder()});
  assert.ok(await next.practiceCoach(POOL),'오프라인이면 표지의 판으로 새 길을 연다(미확인)');
  now=error;
  assert.equal(await next.practiceCoach(POOL),null,`${error.code}(${error.status}) — 앞 판(미확인)의 코치를 다시 주지 않는다`);
  next.dispose();
 }
 const storage=memoryStorage([[NEXT_MARK+'acct-b1t',JSON.stringify({went:true,path:'upload',revision:5})]]);
 const next=createAtlasNext({owner:'acct-b1t',storage,trail:async()=>{throw fail(0,'NETWORK',{retryable:true});},load:fakeLoader().load,health:recorder()});
 const first=await next.practiceCoach(POOL);assert.ok(first);
 assert.equal(await next.practiceCoach(POOL),first,'일시 실패는 그 판 그대로 간다');
 next.dispose();
});

test('표지로 연 미확인 판의 나르개가 거절을 받은 뒤 다음 연습의 다시 읽기가 망 오류면 그 판의 코치를 다시 주지 않는다 · 알림 뒤 다시 확인도 재시도 표시가 붙은 거절이면 판을 버린다(5-3 ② 다섯째 검수 GA1 · B1)',async()=>{
 // 나르개(미확인 판의 transport)의 계정 읽기가 거절을 받는다 — 그 밖의 거절 · 재시도 표시가 붙은 인증 실패 · 주인 바뀜
 for(const refusal of [fail(403,'ACCOUNT_UNAVAILABLE',{retryable:false}),fail(401,'AUTH_REQUIRED',{retryable:true}),fail(undefined,'ACCOUNT_CHANGED',{retryable:true})]){
  const storage=memoryStorage([[NEXT_MARK+'acct-ga1e',JSON.stringify({went:true,path:'upload',revision:5})]]);
  const net=fail(0,'NETWORK',{retryable:true});let now=net;
  const next=createAtlasNext({owner:'acct-ga1e',storage,trail:async()=>{throw now;},load:fakeLoader().load,health:recorder()});
  const coach=await next.practiceCoach(POOL);assert.ok(coach,'오프라인이면 표지의 판으로 새 길을 연다(미확인)');
  now=refusal;
  await assert.rejects(coach.options.host.transport.get(null),{code:refusal.code},'나르개의 계정 읽기가 거절을 받는다');
  now=net;
  assert.equal(await next.practiceCoach(POOL),null,`${refusal.code} 뒤 다시 읽기가 망 오류 — 그 판(미확인)의 코치를 다시 주지 않는다`);
  await until(()=>coach.disposed===1);
  next.dispose();
 }
 // 알림 뒤 다시 확인 — 확인된 올리는 길에서 재시도 표시가 붙은 인증 실패를 받으면 일시 실패로 두지 않고 판을 다시 정한다
 const line=accountLine({revision:5});let refuse=false,reads=0;
 const next=createAtlasNext({owner:'acct-b1e',storage:memoryStorage(),trail:async()=>{reads+=1;if(refuse)throw fail(401,'AUTH_REQUIRED',{retryable:true});return line.trail();},load:fakeLoader().load,health:recorder()});
 const coach=await next.practiceCoach(POOL);assert.ok(coach);
 refuse=true;const before=reads;
 coach.options.host.onAccount({kind:'other',code:'CONTRACT_UNSUPPORTED',status:426});
 await until(()=>reads>before);await tick();await tick();
 assert.equal(coach.disposed,1,'거절이면 재시도 표시가 있어도 그 판의 코치를 닫는다');
 next.dispose();
});

test('거절 뒤 꼴이 맞지 않는 계정 줄(판 · 나르개가 없음)을 읽어도 거절 표를 지우지 않는다 — 다음 망 오류에 표지 판을 열지 않는다(5-3 ② 다섯째 검수 B2)',async()=>{
 const transport=()=>({get:async()=>({summary:null,serverTime:0}),post:async()=>({})});
 for(const [label,odd] of [['learning 없음',{learning:null,transport}],['판 0',{learning:{enabled:true,revision:0},learningSync:true,transport}],['판이 글자',{learning:{enabled:true,revision:'5'},learningSync:true,transport}],['나르개 없음',{learning:{enabled:true,revision:5},learningSync:true}]]){
  const storage=memoryStorage([[NEXT_MARK+'acct-b2e',JSON.stringify({went:true,path:'upload',revision:5})]]);
  let now=fail(403,'ACCOUNT_UNAVAILABLE',{retryable:false});
  const next=createAtlasNext({owner:'acct-b2e',storage,trail:async()=>{if(now instanceof Error)throw now;return now;},load:fakeLoader().load,health:recorder()});
  assert.equal(await next.practiceCoach(POOL),null,'거절은 못 연다');
  now=odd;
  assert.equal(await next.practiceCoach(POOL),null,`${label} — 꼴이 맞지 않는 줄은 이번 연습만 못 연다`);
  now=fail(0,'NETWORK',{retryable:true});
  assert.equal(await next.practiceCoach(POOL),null,`${label} 뒤 망 오류 — 거절 표가 남아 표지 판을 열지 않는다`);
  next.dispose();
 }
});

test('30일째 문장의 돌아보기 읽기(lookbackOf) — 오프라인으로 다시 연 올리는 길도 다시 닿으면 표지의 판 나르개로 묻는다 · 다시 읽은 나르개에 읽기가 없으면 그 실패 · 바로 읽힌 길은 그 판으로, 읽기가 없으면 null(4-4c 끝 판 GPT GA1)',async()=>{
 const storage=memoryStorage([[NEXT_MARK+'acct-ga1',JSON.stringify({went:true,path:'upload',revision:5})]]);
 const line=accountLine({revision:5,lookback:async(offset,at)=>({ok:true,complete:true,offset,at})});const real=line.trail;let down=true;
 line.trail=async()=>{if(down)throw Object.assign(Error('NETWORK'),{code:'NETWORK',retryable:true});return real();};
 const {opened,load}=fakeLoader(()=>fakeCoach({synced:{ok:false,kind:'offline',code:'NETWORK'}}));
 const next=createAtlasNext({owner:'acct-ga1',storage,trail:()=>line.trail(),load,health:recorder()});
 const coach=await next.practiceCoach(POOL);
 assert.equal(coach.options,opened[0].options,'오프라인이어도 새 길');
 const reader=next.lookbackOf(coach);
 assert.ok(reader,'오프라인으로 연 올리는 길에도 돌아보기 읽기를 준다');
 assert.equal(reader.revision,5,'표지의 판으로');
 await assert.rejects(reader.ask(540),{code:'NETWORK'},'못 닿으면 그 실패(셸은 같은 기기 자리에서 다시 묻지 않는다)');
 down=false;
 assert.deepEqual(await reader.ask(540),{ok:true,complete:true,offset:540,at:5},'다시 닿으면 표지의 판 나르개로 묻는다');
 assert.deepEqual(line.lookbacks,[{at:5,offset:540}]);
 assert.ok(next.lookbackOf(coach),'다시 닿은 뒤에도 그대로 준다');
 next.dispose();
 // 다시 읽은 계정 클라이언트에 읽기가 없으면(옛 판) 그 실패로 — 읽기를 지어내지 않는다
 const s2=memoryStorage([[NEXT_MARK+'acct-ga1b',JSON.stringify({went:true,path:'upload',revision:5})]]);
 const l2=accountLine({revision:5});let off2=true;
 const n2=createAtlasNext({owner:'acct-ga1b',storage:s2,trail:async()=>{if(off2)throw fail(0,'NETWORK',{retryable:true});return l2.trail();},load:fakeLoader().load,health:recorder()});
 const c2=await n2.practiceCoach(POOL);
 off2=false;
 await assert.rejects(n2.lookbackOf(c2).ask(540),{code:'LOOKBACK_UNAVAILABLE'});
 n2.dispose();
 // 바로 읽힌 올리는 길 — 나르개에 읽기가 있으면 그 판으로 묻고, 없으면 null(문장 없이 그린다)
 const l3=accountLine({revision:3,lookback:async(offset,at)=>({offset,at})});
 const n3=createAtlasNext({owner:'acct-ga1c',storage:memoryStorage(),trail:()=>l3.trail(),load:fakeLoader().load,health:recorder()});
 assert.deepEqual(await n3.lookbackOf(await n3.practiceCoach(POOL)).ask(-60),{offset:-60,at:3});
 n3.dispose();
 const l4=accountLine({revision:3});
 const n4=createAtlasNext({owner:'acct-ga1d',storage:memoryStorage(),trail:()=>l4.trail(),load:fakeLoader().load,health:recorder()});
 assert.equal(n4.lookbackOf(await n4.practiceCoach(POOL)),null,'읽기가 없는 나르개면 null');
 n4.dispose();
});

test('셸 알림 — 그 밖(426 등)은 계정을 다시 읽어 그대로면 코치를 두고 달라졌으면 닫는다, 저장소 닫힘(store)은 닫는다, 셸이 동의를 바꾸면 다시 정한다(넘친 #7 · F5 · #18)',async()=>{
 const line=accountLine();const {opened,load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-f7',storage:memoryStorage(),trail:line.trail,load,health:recorder()});
 const coach=await next.practiceCoach(POOL);
 const reads=line.reads;
 coach.options.host.onAccount({kind:'other',code:'CONTRACT_UNSUPPORTED',status:426});
 await until(()=>line.reads>reads);await tick();await tick();
 assert.equal(coach.disposed,0,'판 · 동의 · 쓰기 문이 그대로면 코치를 둔다');
 line.revision=2;
 coach.options.host.onAccount({kind:'other',code:'CONTRACT_UNSUPPORTED',status:426});
 await until(()=>coach.disposed===1);
 const second=await next.practiceCoach(POOL);assert.equal(second.options.host.revision,2);
 const closed=[];next.retired(second,detail=>closed.push(detail.reason));
 second.options.host.onAccount({kind:'store',code:'STORE_CLOSED'});
 // 기기 길 코치도 저장소 닫힘을 받는다(서버와 오가지 않아 알림은 그것뿐 — F5 · 설계 주인 11-13)
 const deviceLine=accountLine({enabled:false,learningSync:false,revision:4});
 const devicePath=createAtlasNext({owner:'acct-f7d',storage:memoryStorage(),trail:deviceLine.trail,load:fakeLoader().load,health:recorder()});
 const deviceCoach=await devicePath.practiceCoach(POOL);
 assert.equal(deviceCoach.options.host.guest,true,'기기 길');assert.equal(typeof deviceCoach.options.host.onAccount,'function','기기 길 호스트에도 알림 통로');
 deviceCoach.options.host.onAccount({kind:'store',code:'STORE_CLOSED'});
 await until(()=>deviceCoach.disposed===1);devicePath.dispose();
 await until(()=>second.disposed===1);assert.deepEqual(closed,['store'],'저장소가 닫히면 닫는다');
 const third=await next.practiceCoach(POOL);
 next.redecide('account');
 await until(()=>third.disposed===1);
 assert.equal(opened.length,3);
 next.dispose();
});

test('못 연 뒤 풀리면 알린다 — 계정을 못 읽은 일시 실패 뒤 다시 읽어 새 길 · 첫 받기를 놓친 판을 다른 코치가 확인 · 엔진을 못 받은 뒤 됨(계정 · 손님) — 알린 뒤 다시 물어 새 길을 받으면 또 알리지 않는다(§19-3 7 · Fable 5.2 끝 판 둘째 F2)',async()=>{
 // ㉠ 표지 없는 계정이 계정을 못 읽으면 이번은 못 연다 — 다음에 다시 읽어 새 길로 정해지면 알린다
 const line=accountLine();const real=line.trail;let down=true;
 line.trail=async()=>{if(down)throw fail(0,'NETWORK',{retryable:true});return real();};
 const a=createAtlasNext({owner:'acct-r1',storage:memoryStorage(),trail:()=>line.trail(),load:fakeLoader().load,health:recorder()});
 const heardA=[];const stop=a.reopened(detail=>heardA.push(detail.reason));
 assert.equal(await a.practiceCoach(POOL),null);assert.deepEqual(heardA,[],'못 연 때는 알리지 않는다');
 down=false;assert.ok(await a.practiceCoach(POOL));
 assert.deepEqual(heardA,['decided'],'못 연 뒤 새 길로 정해지면 알린다');
 stop();a.redecide('account');assert.ok(await a.practiceCoach(POOL));assert.deepEqual(heardA,['decided'],'끊은 뒤 · 새 길 → 새 길은 알리지 않는다');
 a.dispose();
 // ㉡ 처음인 기기 — 연습 코치는 첫 받기를 못 해 못 열고, 같이 열던 생활 코치가 그 뒤 요약을 받으면 알린다
 let release=null;const late=new Promise(resolve=>{release=resolve;});
 const loader=fakeLoader(options=>options.banks.includes('world-life')?fakeCoach({synced:late}):fakeCoach({synced:{ok:false,kind:'offline',code:'NETWORK'}}));
 const c=createAtlasNext({owner:'acct-r3',storage:memoryStorage(),trail:accountLine().trail,load:loader.load,health:recorder()});
 const heardC=[];c.reopened(detail=>heardC.push(detail.reason));
 const life=c.lifeCoach();
 assert.equal(await c.practiceCoach(POOL),null,'첫 받기를 못 한 연습은 못 연다');
 release({ok:true,base:true});
 assert.ok(await life,'생활 코치는 요약을 받아 새 길');
 assert.deepEqual(heardC,['confirmed'],'새 길이 확인되면 알린다');
 assert.ok(await c.practiceCoach(POOL),'다시 묻는 연습은 새 길');assert.deepEqual(heardC,['confirmed'],'새 길을 준 뒤 새 길은 알리지 않는다');
 c.dispose();
 assert.equal(typeof c.reopened(()=>{}),'function','닫은 뒤에도 끊는 함수를 돌려준다');
 // ㉢ 새 길로 정해진 판(표지 went)도 그 연습에서 엔진을 못 받으면 못 연다 — 다음 연습에서 코치를 열면 알린다(갈래를 세지 않는다)
 let broken=true;const working=fakeLoader();const hD=recorder();
 const flaky=async()=>{if(broken)return {coach:()=>{throw Error('엔진 없음');},SynkAtlas:{load:async()=>{throw Error('offline');}}};return working.load();};
 const d=createAtlasNext({owner:'acct-r4',storage:memoryStorage([[NEXT_MARK+'acct-r4',JSON.stringify({went:true,path:'upload',revision:1})]]),trail:accountLine().trail,load:flaky,health:hD});
 const heardD=[];d.reopened(detail=>heardD.push(detail.reason));
 assert.equal(await d.lifeCoach(),null,'엔진을 못 받은 생활 코치는 못 연다');
 assert.ok(hD.notes.some(([kind,outcome])=>kind==='load'&&outcome.code==='PATH_ENGINE'),'까닭(PATH_ENGINE)은 계기에');
 broken=false;assert.ok(await d.practiceCoach(POOL),'다음 연습은 새 길');
 assert.deepEqual(heardD,['opened'],'못 연 뒤 새 길 코치를 주면 알린다');
 assert.ok(await d.lifeCoach());assert.deepEqual(heardD,['opened'],'그 뒤 다시 물어 받은 새 길은 또 알리지 않는다');
 d.dispose();
 // ㉣ 손님도 같다 — 판을 정하지 않아도 못 연 뒤 새 길이면 알린다
 broken=true;
 const e=createAtlasNext({owner:'guest',storage:memoryStorage(),load:flaky,health:recorder()});
 const heardE=[];e.reopened(detail=>heardE.push(detail.reason));
 assert.equal(await e.practiceCoach(POOL),null);assert.deepEqual(heardE,[],'못 연 때는 알리지 않는다');assert.deepEqual(e.failure(),{code:'ENGINE'});
 broken=false;assert.ok(await e.lifeCoach());assert.deepEqual(heardE,['opened']);assert.equal(e.failure(),null);
 e.dispose();
});

test('표지의 판은 새 판으로 적는다 — 판이 오른 계정을 새 판으로 연 코치가 확인되면 표지도 새 판(F5 ④ — 오프라인 재개가 지워진 앞 판을 열지 않게)',async()=>{
 const storage=memoryStorage([[NEXT_MARK+'acct-m6',JSON.stringify({went:true,path:'upload',revision:1})]]);
 const next=createAtlasNext({owner:'acct-m6',storage,trail:accountLine({revision:2}).trail,load:fakeLoader().load,health:recorder()});
 assert.ok(await next.practiceCoach(POOL));
 assert.deepEqual(markOf(storage,'acct-m6'),{went:true,path:'upload',revision:2});
 next.dispose();
});

test('새 길 간 적 있는 기기 — 판이 오른 직후 그 판의 요약이 없고 받기가 실패해도 새 길 그대로(B4)',async()=>{
 const storage=memoryStorage([[NEXT_MARK+'acct-3',JSON.stringify({went:true})]]),line=accountLine({revision:4});
 const {opened,load}=fakeLoader(()=>fakeCoach({synced:{ok:false,kind:'offline',code:'NETWORK'}}));
 const next=createAtlasNext({owner:'acct-3',storage,trail:line.trail,load,health:recorder()});
 const coach=await next.practiceCoach(POOL);
 assert.equal(coach.options,opened[0].options);assert.equal(coach.options.host.revision,4);
 assert.equal(coach.syncedCalls,0,'받기를 기다리지 않는다');
 next.dispose();
});

test('기기 길로 확인된 계정이 엔진만 못 받으면 옮기기 물음은 학습 줄 없음(null)이고, 판은 붙들지 않아 다음 연습에서 기기 길로 연다(카본 다시 A2)',async()=>{
 const storage=memoryStorage(),line=accountLine({enabled:false,revision:3});
 let broken=true;const working=fakeLoader();
 const load=async()=>{if(broken)return {coach:()=>{throw Error('엔진 없음');},SynkAtlas:{load:async()=>{throw Error('offline');}}};return working.load();};
 const health=recorder();
 const next=createAtlasNext({owner:'acct-a2',storage,trail:line.trail,load,health});
 assert.equal(await next.guestMove({watermarks:{}}),null,'기기 길은 손님 기록을 올리지 않는다 — 못 셈({failed})이 아니다');
 assert.equal(await next.practiceCoach(POOL),null,'이번 연습은 못 연다');assert.deepEqual(next.failure(),{code:'DEVICE_UNLOADED'});
 assert.ok(health.notes.some(([kind,outcome])=>kind==='load'&&outcome.code==='PATH_DEVICE_UNLOADED'),'까닭은 계기에');
 broken=false;
 const coach=await next.practiceCoach(POOL);
 assert.ok(coach,'다음 연습에서 다시 정해 기기 길로');
 assert.equal(coach.options.host.guest,true);
 next.dispose();
});

test('동의 꺼진 계정 — 서버에 더 묻지 않고 그 계정 · 그 판의 기기 저장소로, 나르개 없이(F6 · E1 · E2)',async()=>{
 const storage=memoryStorage(),line=accountLine({enabled:false,revision:3});
 const {opened,load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-5',storage,trail:line.trail,load,health:recorder()});
 const coach=await next.practiceCoach(POOL);
 assert.equal(coach.options,opened[0].options);
 const host=coach.options.host;
 assert.deepEqual({guest:host.guest,account:host.account,revision:host.revision,key:host.key},
  {guest:true,account:'acct-5',revision:3,key:atlas.storeName({account:'acct-5',revision:3,local:true})});
 assert.equal(host.legacy,undefined);assert.equal(host.transport,undefined);
 assert.equal(typeof host.onAccount,'function','알림 통로는 준다 — 서버와 오가지 않아 오는 것은 저장소 닫힘뿐(F5 · 설계 주인 11-13)');
 assert.equal(coach.syncedCalls,0);assert.deepEqual(line.gets,[],'받기를 보내지 않는다');
 assert.deepEqual(markOf(storage,'acct-5'),{went:true,path:'device',revision:3});
 next.dispose();
});

test('쓰기 문만 닫힌 계정(learningSync 거짓)도 처음부터 올리지 않는 기기 길',async()=>{
 const line=accountLine({learningSync:false,revision:2});
 const {load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-9',storage:memoryStorage(),trail:line.trail,load,health:recorder()});
 const coach=await next.practiceCoach(POOL);
 assert.equal(coach.options.host.key,atlas.storeName({account:'acct-9',revision:2,local:true}));
 next.dispose();
});

test('판 · 동의 알림(onAccount account) — 연 코치를 닫고(그 코치의 연습 화면에 먼저 알림) 다음 연습은 계정을 다시 읽어 오른 판의 저장소로 연다',async()=>{
 const storage=memoryStorage(),line=accountLine(),{opened,load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-10',storage,trail:line.trail,load,health:recorder()});
 const coach=await next.practiceCoach(POOL);
 const seen=[];
 next.retired(coach,detail=>seen.push([detail.reason,coach.disposed]));
 line.revision=2;
 coach.options.host.onAccount({kind:'account',code:'REVISION_CONFLICT',status:409,revision:2});
 await until(()=>coach.disposed===1);
 assert.deepEqual(seen,[['account',0]],'닫기 전에 화면에 알린다');
 const again=await next.practiceCoach(POOL);
 assert.notEqual(again,coach);assert.equal(again.options.host.revision,2);
 assert.equal(again.syncedCalls,0,'새 길 간 적이 있어 오른 판도 바로 연다');
 assert.equal(line.reads,2);assert.equal(opened.length,2);
 next.dispose();
});

test('알림 갈래 — 쓰기만 막힘은 계정을 다시 읽어 문이 열려 있으면 그대로 · 닫혔으면 다시 정함, 인증은 셸에 맡김, 받기 닫힘(switch)이 되풀이돼도 계정이 그대로면 코치를 둔다',async()=>{
 const storage=memoryStorage(),line=accountLine(),{load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-11',storage,trail:line.trail,load,health:recorder()});
 let coach=await next.practiceCoach(POOL);
 coach.options.host.onAccount({kind:'auth',code:'AUTH_REQUIRED',status:401});
 coach.options.host.onAccount({kind:'writes',code:'WRITES_DISABLED',status:403});
 await until(()=>line.reads>=2);await tick();
 assert.equal(coach.disposed,0,'인증 · 문이 열린 쓰기 막힘은 닫지 않는다');
 line.learningSync=false;
 coach.options.host.onAccount({kind:'writes',code:'WRITES_DISABLED',status:403});
 await until(()=>coach.disposed===1);
 coach=await next.practiceCoach(POOL);
 assert.equal(coach.options.host.guest,true,'쓰기 문이 닫혔으면 기기 길로');
 line.learningSync=true;
 next.dispose();
 const n2=createAtlasNext({owner:'acct-12',storage,trail:line.trail,load,health:recorder()});
 const up=await n2.practiceCoach(POOL),closed=[];n2.retired(up,detail=>closed.push(detail.reason));
 for(let i=0;i<3;i+=1){
  const before=line.reads;
  up.options.host.onAccount({kind:'switch',code:'FEATURE_DISABLED',status:403});
  await until(()=>line.reads>before);await tick();
 }
 assert.equal(await n2.practiceCoach(POOL),up,'다음 연습도 그 코치');
 assert.deepEqual([closed,up.disposed],[[],0],'서버가 새 길을 멈춘 동안 닫고 다시 열기를 되풀이하지 않는다 — 답은 기기에 쌓인다');
 assert.deepEqual(markOf(storage,'acct-12'),{went:true,path:'upload',revision:1});
 n2.dispose();
});

test('여는 사이에 판을 다시 정하면 앞 판에서 열던 코치는 돌려주지 않고 닫는다 — 그 면은 한 번 다시 정해 그 판의 코치를 받는다(null로 떨어지지 않는다, 카본 합친 끝 판 C1)',async()=>{
 let release;const slow=new Promise(resolve=>{release=resolve;});
 const line=accountLine();
 const {opened,load}=fakeLoader(options=>fakeCoach({ready:options.banks.includes('entry-check')?slow:Promise.resolve()}));
 const next=createAtlasNext({owner:'acct-13',storage:memoryStorage([[NEXT_MARK+'acct-13','{"went":true}']]),trail:line.trail,load,health:recorder()});
 const first=await next.practiceCoach(POOL);
 const pending=next.practiceCoach([{itemKey:'entry-check.x1'}]);
 await until(()=>true);await tick();
 first.options.host.onAccount({kind:'account',code:'LEARNING_DISABLED',status:403});
 release();
 const got=await pending;
 const checks=opened.filter(made=>made.options.banks.includes('entry-check'));
 assert.equal(checks.length,2,'다시 정한 판으로 한 번 더 열었다');
 assert.equal(checks[0].disposed,1,'앞 판에서 열던 코치는 닫았다');
 assert.equal(got.options,checks[1].options,'앞 판 코치가 아니라 다시 정한 판의 코치');
 assert.equal(got.disposed,0);
 next.dispose();
});

test('옮기기 물음 — 손님 저장소 목록을 묻는 사이 입구가 닫히면 null, 판을 다시 정했으면 「못 셈」 — 0건으로 정하지 않는다(5-3 ② 넷째 검수 GA2)',async()=>{
 const realIdb=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');
 try{
  for(const how of ['dispose','redecide']){
   let asked=0,release;const gate=new Promise(resolve=>{release=resolve;});
   Object.defineProperty(globalThis,'indexedDB',{configurable:true,writable:true,value:{databases:async()=>{asked+=1;await gate;return [];}}});
   const next=createAtlasNext({owner:'acct-ga2',storage:memoryStorage(),trail:accountLine().trail,load:fakeLoader().load,health:recorder()});
   const moving=next.guestMove({watermarks:{}});
   await until(()=>asked>0);
   if(how==='dispose')next.dispose();else next.redecide();
   release();
   assert.deepEqual(await moving,how==='dispose'?null:{failed:true},`${how} — 손님 저장소가 없어도 0건으로 정하지 않는다`);
   next.dispose();
  }
 }finally{if(realIdb)Object.defineProperty(globalThis,'indexedDB',realIdb);else delete globalThis.indexedDB;}
});

test('옮기기 물음 — 손님 저장소를 옆으로 여는 사이 · 옮길 몫을 읽는 사이 입구가 닫히면 그 저장소를 닫고 null, 판을 다시 정했으면 닫고 「못 셈」(5-3 ② 셋째 검수 C1)',async()=>{
 for(const step of ['records','plan'])for(const how of ['dispose','redecide']){
  const storage=memoryStorage();
  const line=accountLine(),calls=[];let release;const gate=new Promise(resolve=>{release=resolve;});
  const aside={plan:async()=>{calls.push('plan');if(step==='plan')await gate;return {legacy:[],current:[],until:1,touches:new Map()};},
   move:async()=>({ok:true}),keep:async()=>1,note:async()=>true,close:()=>calls.push('close')};
  const {load}=fakeLoader(()=>fakeCoach({guestRecords:async()=>{calls.push('records');if(step==='records')await gate;return aside;}}));
  const next=createAtlasNext({owner:'acct-c1',storage,trail:line.trail,load,health:recorder()});
  const moving=next.guestMove({watermarks:{}});
  await until(()=>calls.includes(step));
  if(how==='dispose')next.dispose();else next.redecide();
  release();
  const got=await moving;
  assert.deepEqual(got,how==='dispose'?null:{failed:true},`${step} 뒤 ${how} — 닫힌 입구는 null, 다시 정한 판은 「못 셈」`);
  assert.ok(calls.includes('close'),`${step} 뒤 ${how} — 옆으로 연 손님 저장소를 닫았다`);
  if(step==='records')assert.ok(!calls.includes('plan'),`${how} — 닫힌 뒤에는 옮길 몫을 읽지 않는다`);
  next.dispose();
 }
});

test('옮기기 물음 — 올리는 길이면 손님 저장소를 옆으로(만들지 않음) 열어 2판 사건만 센다, 남은 옛 꼴은 올리지 않고 표지만 넘긴다',async()=>{
 const storage=memoryStorage(),line=accountLine(),calls=[];
 const legacy=[{id:'p1',type:'practice.presented'},{id:'a1',type:'practice.attempted',attemptNo:1}];
 const current=[{id:'c1',type:'practice.presented'},{id:'c2',type:'practice.attempted',attemptNo:1},{id:'c3',type:'practice.attempted',attemptNo:2}];
 const aside={
  plan:async watermarks=>{calls.push(['plan',watermarks]);return {legacy,current,until:9,touches:new Map()};},
  move:async how=>{calls.push(['move',how.watermarks]);const sent=await how.postLegacy(legacy);calls.push(['sent',sent]);return {ok:sent?.ok===true,legacy:legacy.length,current:current.length,until:9};},
  keep:async()=>{calls.push(['keep']);return 10;},note:async mark=>{calls.push(['note',mark]);return true;},close:()=>calls.push(['close']),
 };
 let asked=null;
 const {load}=fakeLoader(()=>fakeCoach({guestRecords:async options=>{asked=options;return aside;}}));
 const next=createAtlasNext({owner:'acct-14',storage,trail:line.trail,load,health:recorder()});
 const watermarks={others:5,all:7};
 const found=await next.guestMove({watermarks,pick:()=>assert.fail('옛 기록을 고르지 않는다')});
 assert.deepEqual(asked,{create:false});
 assert.deepEqual(calls[0],['plan',watermarks]);
 assert.equal(found.attempts,1,'2판의 첫 답만');assert.equal(found.events,3);
 assert.equal((await found.move()).ok,true);
 assert.deepEqual(calls.slice(1),[['move',watermarks],['sent',{ok:true,ids:[]}]]);
 await found.note('visited');await found.keep();found.close();
 assert.deepEqual(calls.slice(3),[['note','visited'],['keep'],['close']]);
 // 손님 저장소가 없으면 만들지 않고 0, 엔진을 못 열면 failed
 const none=createAtlasNext({owner:'acct-15',storage,trail:line.trail,load:fakeLoader(()=>fakeCoach()).load,health:recorder()});
 assert.deepEqual((({attempts,events,none:empty})=>({attempts,events,empty}))(await none.guestMove({watermarks})),{attempts:0,events:0,empty:true});
 const broken=createAtlasNext({owner:'acct-17',storage:memoryStorage([[NEXT_MARK+'acct-17','{"went":true}']]),trail:line.trail,
  load:async()=>{throw Object.assign(Error('offline'),{reason:'IMPORT'});},health:recorder()});
 assert.deepEqual(await broken.guestMove({watermarks}),{failed:true});
 assert.equal(await createAtlasNext({owner:'guest',storage,load,health:recorder()}).guestMove({watermarks}),null,'손님에게는 옮길 계정이 없다');
 assert.equal(await createAtlasNext({owner:'acct-16',storage,load,health:recorder()}).guestMove({watermarks}),null,'길을 받지 않은 셸은 학습 줄 없이 묻는다');
 next.dispose();none.dispose();broken.dispose();
});

test('옮기기 물음 — 손님 저장소가 없으면 계정 코치를 열지 않고, 있으면 만들지 않고 열어 센다(R7)',async()=>{
 const line=accountLine();
 const watermarks={others:0,all:0};
 const realIdb=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');
 let names=[];
 Object.defineProperty(globalThis,'indexedDB',{value:{databases:async()=>names.map(name=>({name}))},configurable:true,writable:true});
 try{
  // ① 손님 저장소가 없다 — 입장마다 계정 코치(지도 · 저장소 · 첫 받기)를 열지 않는다
  const empty=fakeLoader();
  const a=createAtlasNext({owner:'acct-30',storage:memoryStorage(),trail:line.trail,load:empty.load,health:recorder()});
  const none=await a.guestMove({watermarks});
  assert.equal(none.none,true);assert.equal(none.attempts,0);
  assert.equal(empty.opened.length,0,'계정 코치를 열지 않았다');
  assert.equal(await none.note('visited'),false,'다녀감 표지도 쓰지 않는다');
  // ② 손님 저장소가 있으면 열어 센다(만들지 않음)
  names=[atlas.storeName({})];
  let asked=null;
  const some=fakeLoader(()=>fakeCoach({guestRecords:async options=>{asked=options;return null;}}));
  const c=createAtlasNext({owner:'acct-32',storage:memoryStorage(),trail:line.trail,load:some.load,health:recorder()});
  assert.equal((await c.guestMove({watermarks})).none,true);
  assert.equal(some.opened.length,1);assert.equal(asked.create,false);
  for(const x of [a,c])x.dispose();
 }finally{
  if(realIdb)Object.defineProperty(globalThis,'indexedDB',realIdb);else delete globalThis.indexedDB;
 }
});

test('끝 판 B — 엔진을 한 번 못 받아도 문서 내내 굳지 않는다(기기 길은 다음 연습에서 다시 정한다)',async()=>{
 const line=accountLine({enabled:false});
 let fails=1;
 const engine={storeName:atlas.storeName};
 const opened=[];
 const load=async()=>({coach:options=>{const made=fakeCoach();made.options=options;opened.push(made);return made;},
  SynkAtlas:{load:async()=>{if(fails-->0)throw Object.assign(Error('offline'),{reason:'IMPORT'});return engine;}}});
 const next=createAtlasNext({owner:'acct-40',storage:memoryStorage(),trail:line.trail,load,health:recorder()});
 assert.equal(await next.practiceCoach(POOL),null,'이번 연습은 못 연다');
 const made=await next.practiceCoach(POOL);
 assert.ok(made,'다음 연습은 엔진을 다시 받아 기기 길');
 assert.equal(made.options.host.key,atlas.storeName({account:'acct-40',revision:1,local:true}));
 next.dispose();
});

test('끝 판 B — 이미 새 길로 간 계정이 계정을 못 읽으면(일시 실패) 옮기기 물음은 「못 셈」이고, 다시 읽으면 센다',async()=>{
 const storage=memoryStorage([[NEXT_MARK+'acct-41','{"went":true}']]);
 let broken=true;
 const line=accountLine();
 const trail=async()=>{if(broken)throw Object.assign(Error('net'),{code:'NETWORK',retryable:true});return line.trail();};
 const {load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-41',storage,trail,load,health:recorder()});
 assert.deepEqual(await next.guestMove({watermarks:{others:0,all:0}}),{failed:true},'기준 시각을 올리지 않게 못 셈');
 broken=false;
 const later=await next.guestMove({watermarks:{others:0,all:0}});
 assert.equal(later.none,true,'다시 읽으면 새 길로 센다(이 기기엔 옮길 것 없음)');
 next.dispose();
});

test('끝 판 B — 앞 판 코치의 늦은 알림 · 늦게 끝난 쓰기 다시 확인은 새 판의 코치를 닫지 않고, 같은 판의 겹친 쓰기 알림은 한 번만 읽는다',async()=>{
 const line=accountLine();
 let hold=false,release=()=>{};
 // 다음 한 번의 계정 읽기만 붙든다(쓰기 다시 확인) — 그사이 새 판의 코치를 연다
 const trail=async()=>{if(hold){hold=false;await new Promise(resolve=>{release=resolve;});}return line.trail();};
 const {load,opened}=fakeLoader();
 const next=createAtlasNext({owner:'acct-43',storage:memoryStorage([[NEXT_MARK+'acct-43','{"went":true}']]),trail,load,health:recorder()});
 const a=await next.practiceCoach(POOL);
 const notifyA=a.options.host.onAccount;
 const reads=line.reads;
 hold=true;
 notifyA({kind:'writes'});notifyA({kind:'writes'}); // 겹친 쓰기 알림
 notifyA({kind:'account'}); // 그사이 판 알림 — 다시 정하고 앞 코치를 닫는다
 await tick();
 assert.ok(a.disposed>0,'앞 코치는 닫힌다');
 const b=await next.practiceCoach(POOL);
 assert.ok(b&&b!==a,'새 판의 코치');
 // 붙든 쓰기 다시 확인이 이제 끝난다 — 쓰기 문이 닫힌 것으로 읽혀도 앞 판의 확인이라 새 코치를 닫지 않는다
 line.learningSync=false;release();
 for(let i=0;i<5;i++)await tick();
 line.learningSync=true;
 assert.equal(b.disposed,0,'늦게 끝난 앞 판의 쓰기 확인이 새 코치를 닫지 않는다');
 assert.equal(line.reads-reads,2,'겹친 쓰기 알림은 계정을 한 번만 다시 읽는다(+ 새 판 정하기 한 번)');
 // 앞 판 코치의 늦은 알림(판 · 쓰기)도 새 코치를 닫지 않는다
 notifyA({kind:'account'});notifyA({kind:'writes'});
 for(let i=0;i<5;i++)await tick();
 assert.equal(b.disposed,0,'새 판의 코치는 그대로');
 assert.equal(await next.practiceCoach(POOL),b,'다음 연습도 같은 코치');
 assert.equal(opened.length,2);
 next.dispose();
});

test('끝 판 B — 처음인 기기에서 같은 판의 두 코치가 겹치면, 한쪽이 첫 받기를 놓쳐도 다른 쪽이 새 길을 확인하면 다음 연습은 새 길',async()=>{
 const storage=memoryStorage();
 const line=accountLine();
 const POOL2=[{itemKey:'blank-slice.x1'}];
 // 은행 조합마다 다른 코치 — topik-items는 첫 받기를 놓치고(먼저), blank-slice는 받는다(뒤)
 const make=options=>fakeCoach({synced:options.banks.includes('topik-items')
  ? new Promise(resolve=>setTimeout(()=>resolve({ok:false,code:'TIMEOUT'}),20))
  : new Promise(resolve=>setTimeout(()=>resolve({ok:true,base:true}),60))});
 const loader=fakeLoader(options=>{const made=make(options);const synced=made.synced;made.synced=async()=>synced();return made;});
 const next=createAtlasNext({owner:'acct-44',storage,trail:line.trail,load:loader.load,health:recorder()});
 const [a,b]=await Promise.all([next.practiceCoach(POOL),next.practiceCoach(POOL2)]);
 assert.equal(a,null,'놓친 쪽은 이번에 못 연다');
 assert.ok(b,'받은 쪽은 새 길');
 assert.equal(markOf(storage,'acct-44').went,true);
 // 열린 코치에 그 밖 알림 — 계정이 그대로면 코치를 둔다(알린 코치의 판으로 견준다 — Fable 5.2 넘친 #21)
 const reads=line.reads;
 b.options.host.onAccount({kind:'other',code:'UPGRADE_REQUIRED',status:426});
 await until(()=>line.reads>reads);await tick();await tick();
 assert.equal(b.disposed,0,'계정이 그대로면 코치를 둔다');
 assert.ok(await next.practiceCoach(POOL),'놓친 쪽도 다음 연습은 새 길');
 // 반대 차례: 받은 쪽이 먼저 끝나면 놓친 쪽도 그대로 새 길
 const storage2=memoryStorage();
 const make2=options=>fakeCoach({synced:options.banks.includes('topik-items')
  ? new Promise(resolve=>setTimeout(()=>resolve({ok:false,code:'TIMEOUT'}),60))
  : new Promise(resolve=>setTimeout(()=>resolve({ok:true,base:true}),20))});
 const loader2=fakeLoader(options=>{const made=make2(options);const synced=made.synced;made.synced=async()=>synced();return made;});
 const next2=createAtlasNext({owner:'acct-45',storage:storage2,trail:line.trail,load:loader2.load,health:recorder()});
 const [c,d]=await Promise.all([next2.practiceCoach(POOL),next2.practiceCoach(POOL2)]);
 assert.ok(c&&d,'둘 다 새 길');
 next.dispose();next2.dispose();
});

test('로그아웃 표지 — 이미 연 계정 코치가 있고 손님 저장소가 있을 때만 쓴다(되는 만큼만)',async()=>{
 const line=accountLine(),marks=[];
 const aside={note:async mark=>{marks.push(mark);return true;},close(){marks.push('close');}};
 const {load}=fakeLoader(()=>fakeCoach({guestRecords:async options=>options.create===false?aside:null}));
 const next=createAtlasNext({owner:'acct-18',storage:memoryStorage(),trail:line.trail,load,health:recorder()});
 assert.equal(await next.noteLogout(),false,'연 코치가 없으면 쓰지 않는다');
 await next.practiceCoach(POOL);
 assert.equal(await next.noteLogout(),true);
 assert.deepEqual(marks,['logout','close']);
 next.dispose();
});

test('계기(F7) — 셸이 계기를 주지 않으면 엔진을 받은 뒤 엔진의 계기를 만들고, 그전 실패(저장소 막힘)를 옮겨 호스트에 건다',async()=>{
 const before=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Object.assign(Error('insecure'),{name:'SecurityError'});}});
 try{
  const made=recorder();
  const {load}=fakeLoader(()=>fakeCoach(),{health:made});
  const next=createAtlasNext({owner:'guest',load});
  assert.deepEqual(next.health(),{early:[{kind:'save',ok:false,code:'LEGACY_STORAGE'}]});
  const coach=await next.practiceCoach(POOL);
  assert.equal(coach.options.host.health,made);
  assert.deepEqual(made.notes,[['save',{ok:false,code:'LEGACY_STORAGE'}],['load',{ok:true}]]);
  next.dispose();
 }finally{if(before)Object.defineProperty(globalThis,'localStorage',before);else delete globalThis.localStorage;}
});

test('리허설 나르개 — 운영 계정 클라이언트와 같은 꼴(머리말 · since 쿼리 · 본문), 오류는 { code, status, retryable, revision?, ids? }',async()=>{
 const calls=[];
 const replies=[
  {status:200,body:{ok:true,learning:{enabled:true,revision:3},capabilities:{learningSync:true}}},
  {status:200,body:{ok:true,summary:null,serverTime:1}},
  {status:409,body:{ok:false,error:{code:'EVENT_CONFLICT'},ids:['e1']}},
  {status:503,body:{ok:false,error:{code:'REHEARSAL_UNAVAILABLE'}}},
 ];
 const fetcher=async(url,init)=>{calls.push([url,init]);const reply=replies.shift();return {ok:reply.status<400,status:reply.status,json:async()=>reply.body};};
 const line=await rehearsalTrail({fetcher,headers:()=>({Authorization:'Bearer t','X-Synk-Rehearsal-Tab':'tab-1'})})();
 assert.deepEqual(line.learning,{enabled:true,revision:3});assert.equal(line.learningSync,true);
 const carrier=line.transport(3);
 await carrier.get({edition:'params-1+index-3',seq:4,gen:'1794441600000.abcdefgh'});
 assert.equal(calls[1][0],'/api/world/rehearsal/trail?revision=3&edition=params-1%2Bindex-3&since=4&gen=1794441600000.abcdefgh');
 assert.equal(calls[1][1].headers['X-Synk-Contract'],'1');assert.equal(calls[1][1].headers['X-Synk-Product'],'world');
 assert.equal(calls[1][1].headers.Authorization,'Bearer t');assert.equal(calls[1][1].headers['X-Synk-Rehearsal-Tab'],'tab-1');
 await assert.rejects(carrier.post([{id:'e1'}],null),e=>e.code==='EVENT_CONFLICT'&&e.status===409&&e.ids.join()==='e1'&&!e.retryable);
 assert.deepEqual(JSON.parse(calls[2][1].body),{revision:3,events:[{id:'e1'}]},'since가 없으면 싣지 않는다');
 await assert.rejects(carrier.get(null),e=>e.status===503&&e.retryable===true);

 const lost=rehearsalTrail({fetcher:async()=>{throw TypeError('fetch failed');}});
 await assert.rejects(lost(),e=>e.code==='NETWORK'&&e.retryable===true&&e.status===undefined);
 // 401 — 셸이 받는다(운영 나르개가 세션을 닫는 것과 같은 자리, Fable 5.2 끝 판 둘째 넘친 #9). 그 밖의 거절에는 부르지 않는다.
 let expired=0;
 const ended=rehearsalTrail({fetcher:async()=>({ok:false,status:401,json:async()=>({ok:false,error:{code:'AUTH_REQUIRED'}})}),onAuth:()=>{expired+=1;}});
 await assert.rejects(ended(),e=>e.code==='AUTH_REQUIRED'&&e.status===401);
 assert.equal(expired,1,'401이면 셸에 알린다');
 const refused=rehearsalTrail({fetcher:async()=>({ok:false,status:403,json:async()=>({ok:false,error:{code:'PRODUCT_FORBIDDEN'}})}),onAuth:()=>{expired+=1;}});
 await assert.rejects(refused());assert.equal(expired,1,'그 밖의 거절에는 알리지 않는다');
});

// 리허설 받기(GET)의 200 응답은 본문이 객체여야 한다 — 본문을 못 읽은 200(j 검수 I921)과 객체가 아닌 JSON을 끝난 받기로 치지 않는다.
test('리허설 나르개 — 받기(GET)의 200 응답 본문이 객체가 아니면 BAD_RESPONSE로 던진다(j 검수 I921 · l 검수 GPT GO1)',async()=>{
 for(const body of [undefined,false,0,'ok']){
  const replies=[{status:200,body:{ok:true,learning:{enabled:true,revision:1},capabilities:{learningSync:true}}},{status:200,body}];
  const fetcher=async()=>{const reply=replies.shift();return {ok:reply.status<400,status:reply.status,json:async()=>{if(reply.body===undefined)throw SyntaxError('본문 없음');return reply.body;}};};
  const line=await rehearsalTrail({fetcher})();
  await assert.rejects(line.transport(1).get(null),error=>error.code==='BAD_RESPONSE',`본문 ${String(body)}`);
 }
});

test('리허설 나르개 — 비우기 · 판 응답 읽기는 그 판으로, 마지막 비우기 읽기는 판 없이 줄에서(운영 계정 클라이언트 trail.clear · responses · lastClear와 같은 꼴 — 4-5 §22-4 · §22-5)',async()=>{
 const calls=[];
 const replies=[
  {status:200,body:{ok:true,learning:{enabled:true,revision:3},capabilities:{learningSync:true}}},
  {status:200,body:{ok:true,revision:3,complete:true,responses:[]}},
  {status:200,body:{ok:true,learning:{enabled:true,revision:4},revision:4,removed:2,kept:0}},
  {status:200,body:{ok:true,revision:4,lastClear:{revision:4,at:5}}},
 ];
 const fetcher=async(url,init)=>{calls.push([url,init]);const reply=replies.shift();return {ok:reply.status<400,status:reply.status,json:async()=>reply.body};};
 const line=await rehearsalTrail({fetcher})();
 const carrier=line.transport(3);
 assert.equal((await carrier.responses()).complete,true);
 assert.equal(calls[1][0],'/api/world/rehearsal/trail-responses?revision=3');assert.equal(calls[1][1].method,'GET');assert.equal(calls[1][1].body,undefined);
 assert.equal((await carrier.clear()).revision,4);
 assert.equal(calls[2][0],'/api/world/rehearsal/trail-clear');assert.equal(calls[2][1].method,'POST');assert.deepEqual(JSON.parse(calls[2][1].body),{revision:3});
 assert.deepEqual((await line.lastClear()).lastClear,{revision:4,at:5});
 assert.equal(calls[3][0],'/api/world/rehearsal/trail-clear');assert.equal(calls[3][1].method,'GET');assert.equal(calls[3][1].body,undefined);
});

test('판 응답 읽기(readResponses) — 올리는 길은 그 판 나르개로 서버를 읽어 코치에 넘기고, 못 읽으면 계기에 남긴 채 코치 목록 · 기기 길은 서버를 읽지 않는다 · 오프라인으로 연 길은 다시 닿으면 표지의 판으로 · 이 입구 코치가 아니면 null(4-5 — §22-5)',async()=>{
 const withResponses=calls=>()=>{const made=fakeCoach();made.responses=input=>{calls.push(input);return {complete:false,rows:[]};};return made;};
 const calls=[];let broken=null;
 const line=accountLine({revision:4,responses:async at=>{if(broken)throw broken;return {ok:true,revision:at,complete:true,responses:[]};}});
 const health=recorder();
 const next=createAtlasNext({owner:'acct-r1',storage:memoryStorage(),trail:()=>line.trail(),load:fakeLoader(withResponses(calls)).load,health});
 const coach=await next.practiceCoach(POOL);
 assert.deepEqual(await next.readResponses(coach),{complete:false,rows:[]});
 assert.deepEqual(calls,[{server:{ok:true,revision:4,complete:true,responses:[]}}],'그 판 나르개의 답을 코치에 넘긴다');
 assert.deepEqual(line.responseReads,[4]);
 broken=fail(503,'SERVICE_UNAVAILABLE',{retryable:true});calls.length=0;
 assert.deepEqual(await next.readResponses(coach),{complete:false,rows:[]},'못 읽어도 코치의 목록');
 assert.deepEqual(calls,[{}],'서버 값 없이');
 assert.ok(health.notes.some(([kind,outcome])=>kind==='load'&&outcome.code==='RESPONSES_SERVICE_UNAVAILABLE'),JSON.stringify(health.notes));
 assert.equal(await next.readResponses({responses:()=>({})}),null,'이 입구가 연 코치가 아니면 null');
 next.dispose();
 assert.equal(await next.readResponses(coach),null,'닫은 입구는 null');
 // 기기 길(쓰기 문 닫힘) — 서버를 읽지 않고 코치의 목록
 const deviceCalls=[];
 const l2=accountLine({revision:2,learningSync:false,responses:async()=>assert.fail('기기 길은 서버를 읽지 않는다')});
 const n2=createAtlasNext({owner:'acct-r2',storage:memoryStorage(),trail:()=>l2.trail(),load:fakeLoader(withResponses(deviceCalls)).load,health:recorder()});
 const c2=await n2.practiceCoach(POOL);
 assert.deepEqual(await n2.readResponses(c2),{complete:false,rows:[]});
 assert.deepEqual(deviceCalls,[{}]);assert.deepEqual(l2.responseReads,[]);
 n2.dispose();
 // 오프라인으로 다시 연 올리는 길 — 못 닿으면 계기, 다시 닿으면 표지의 판 나르개로 읽는다. 다시 읽은 나르개에 읽기가 없으면 그 실패를 계기에.
 const s3=memoryStorage([[NEXT_MARK+'acct-r3',JSON.stringify({went:true,path:'upload',revision:6})]]);
 const l3=accountLine({revision:6,responses:async at=>({ok:true,revision:at,complete:true,responses:[]})});let down=true;
 const h3=recorder(),c3calls=[];
 const n3=createAtlasNext({owner:'acct-r3',storage:s3,trail:async()=>{if(down)throw fail(0,'NETWORK',{retryable:true});return l3.trail();},
  load:fakeLoader(()=>{const made=withResponses(c3calls)();made.synced=async()=>({ok:false,kind:'offline',code:'NETWORK'});return made;}).load,health:h3});
 const c3=await n3.practiceCoach(POOL);
 await n3.readResponses(c3);
 assert.deepEqual(c3calls,[{}]);assert.ok(h3.notes.some(([kind,outcome])=>kind==='load'&&outcome.code==='RESPONSES_NETWORK'),JSON.stringify(h3.notes));
 down=false;c3calls.length=0;
 await n3.readResponses(c3);
 assert.deepEqual(c3calls,[{server:{ok:true,revision:6,complete:true,responses:[]}}]);assert.deepEqual(l3.responseReads,[6]);
 n3.dispose();
 const s4=memoryStorage([[NEXT_MARK+'acct-r4',JSON.stringify({went:true,path:'upload',revision:6})]]);
 const l4=accountLine({revision:6});let off4=true;const h4=recorder();
 const n4=createAtlasNext({owner:'acct-r4',storage:s4,trail:async()=>{if(off4)throw fail(0,'NETWORK',{retryable:true});return l4.trail();},
  load:fakeLoader(()=>{const made=withResponses([])();made.synced=async()=>({ok:false,kind:'offline',code:'NETWORK'});return made;}).load,health:h4});
 const c4=await n4.practiceCoach(POOL);off4=false;
 await n4.readResponses(c4);
 assert.ok(h4.notes.some(([kind,outcome])=>kind==='load'&&outcome.code==='RESPONSES_UNAVAILABLE'),JSON.stringify(h4.notes));
 n4.dispose();
});

test('판 응답 읽기 둘이 같은 차례에 끝나면 — 뒤 읽기의 409로 판을 다시 정한 뒤에는 앞 읽기의 200 답도 앞 판의 목록을 주지 않는다(4-5 코드 다시 검수 GPT GA6)',async()=>{
 const pending=[];
 const line=accountLine({revision:4,responses:()=>new Promise((resolve,reject)=>pending.push({resolve,reject}))});
 const calls=[];
 const load=fakeLoader(()=>{const made=fakeCoach();made.responses=input=>{calls.push(input);return {complete:true,rows:[{id:'stale'}]};};return made;}).load;
 const next=createAtlasNext({owner:'acct-race',storage:memoryStorage(),trail:()=>line.trail(),load,health:recorder()});
 const coach=await next.practiceCoach(POOL);
 const first=next.readResponses(coach);
 const second=next.readResponses(coach);
 await until(()=>pending.length===2);
 pending[1].reject(fail(409,'REVISION_CONFLICT',{revision:5}));
 pending[0].resolve({ok:true,revision:4,complete:true,responses:[]});
 assert.equal(await second,null,'409를 받은 읽기는 앞 판의 목록을 주지 않는다');
 assert.equal(await first,null,'같은 차례에 끝난 앞 읽기도 앞 판의 목록을 주지 않는다');
 assert.deepEqual(calls,[],'닫힌 판의 코치 목록을 읽지 않는다');
 next.dispose();
});

test('판 응답 읽기가 판 울타리(409 REVISION_CONFLICT) · 동의 꺼짐(403 LEARNING_DISABLED)을 받으면 판을 다시 정하고 앞 판의 목록을 주지 않는다(4-5 코드 검수 GPT)',async()=>{
 for(const error of [fail(409,'REVISION_CONFLICT',{revision:5}),fail(403,'LEARNING_DISABLED')]){
  const calls=[];const line=accountLine({revision:4,responses:async()=>{throw error;}});const health=recorder();
  const load=fakeLoader(()=>{const made=fakeCoach();made.responses=input=>{calls.push(input);return {complete:true,rows:[{id:'stale'}]};};return made;}).load;
  const next=createAtlasNext({owner:'acct-rf',storage:memoryStorage(),trail:()=>line.trail(),load,health});
  const coach=await next.practiceCoach(POOL);const reasons=[];next.retired(coach,detail=>reasons.push(detail.reason));
  assert.equal(await next.readResponses(coach),null,`${error.code} — 앞 판의 목록을 주지 않는다`);
  assert.deepEqual(calls,[],'코치의 목록을 읽지 않는다');
  await until(()=>reasons.length);
  assert.deepEqual(reasons,['account'],'판을 다시 정해 그 코치를 닫는다');
  assert.ok(health.notes.some(([kind,outcome])=>kind==='load'&&outcome.code===`RESPONSES_${error.code}`.slice(0,40)),JSON.stringify(health.notes));
  assert.notEqual(await next.practiceCoach(POOL),coach,'다음 연습은 다시 정한 판의 코치');
  next.dispose();
 }
});

// ── 진짜 엔진 코치 + 리허설 trail 한 바퀴 ─────────────────────────────────────────────────────
const readJson=url=>JSON.parse(fs.readFileSync(new URL(url,import.meta.url),'utf8'));
const MAP_DATA={index:readJson('../../../packages/atlas/map/index.json'),units:readJson('../../../packages/atlas/map/units.json')};
const BANK=bankItems(readJson('../world-topik-items.json'));
const READING=(()=>{const by=new Map();for(const item of BANK){if(!by.has(item.skillId))by.set(item.skillId,[]);by.get(item.skillId).push(item);}
 return [...by].filter(([id,items])=>id.includes('.reading.')&&items.length>=8).sort((a,b)=>b[1].length-a[1].length)[0][1];})();
const A_ID='33333333-3333-4333-8333-333333333333';

test('한 바퀴 — 손님 연습 → 계정 첫 받기로 새 길 → 손님 기록 옮기기 → 서버 접기, 판이 오르면 닫고 새 판으로, 동의를 끄면 기기 길',{timeout:60_000},async()=>{
 let now=Date.UTC(2026,10,12,1,0,0);
 const time={now:()=>now,advance:ms=>{now+=ms;}};
 const index=atlas.openMap({index:MAP_DATA.index}).foldIndex;
 const server=createRehearsalTrail({atlas,index,now:time.now,warn:()=>{}});
 const account={id:A_ID};
 const fetcher=async(url,init={})=>{
  const u=new URL(url,'http://local');
  const reply=await server.handle({account,path:u.pathname.replace('/api/world/rehearsal/',''),method:init.method??'GET',query:u.searchParams,
   body:init.body?Buffer.from(init.body):undefined,headers:new Headers(init.headers)});
  return {ok:reply.status<400,status:reply.status,json:async()=>reply.body};
 };
 const control=body=>fetcher('/api/world/rehearsal/trail-control',{method:'POST',body:JSON.stringify(body),headers:{'x-synk-contract':'1','x-synk-product':'world'}});
 const ports=new Map(),portOf=key=>{if(!ports.has(key))ports.set(key,atlas.memoryPort());return ports.get(key);};
 const keyOf=host=>host.key??(host.guest?atlas.storeName({}):atlas.storeName({account:host.account,revision:host.revision}));
 const load=async()=>({SynkAtlas:{load:async()=>atlas},coach:options=>{
  const made=atlas.createCoach({...options,mapData:MAP_DATA,dayOffset:540,host:{...options.host,port:portOf(keyOf(options.host)),now:time.now}});
  // 코치는 얼린 객체라 같은 메서드를 보통 객체에 옮기고, 손님 저장소 옆으로 열기에만 시험 포트를 준다(브라우저는 IndexedDB에서 찾는다).
  const wrapped=Object.fromEntries(Object.entries(made).map(([name,value])=>[name,typeof value==='function'?value.bind(made):value]));
  wrapped.guestRecords=opts=>made.guestRecords({...opts,...(ports.has(atlas.storeName({}))?{port:ports.get(atlas.storeName({}))}:{})});
  return wrapped;
 }});
 const storage=memoryStorage();
 const plays={allowedPlays,nextPlay};
 async function practise(coach,length=3){
  const session=createPracticeNextSession({plays,coach,pool:READING,length});
  while(session.next()){if(!session.current.heard)session.delivery('completed');session.answer(session.current.item.correctId);time.advance(30_000);}
  return session.settled();
 }
 // 손님 연습 셋
 const guest=createAtlasNext({owner:'guest',storage,load,health:recorder()});
 const guestCoach=await guest.practiceCoach(READING);
 assert.equal((await practise(guestCoach)).length,3);
 guest.dispose();
 // 계정: 처음인 기기 — 첫 받기(빈 요약)로 새 길
 const health=recorder();
 const next=createAtlasNext({owner:A_ID,storage,trail:rehearsalTrail({fetcher}),load,health});
 const coach=await next.practiceCoach(READING);
 assert.ok(coach,`새 길 — ${JSON.stringify(health.notes)}`);
 assert.deepEqual(markOf(storage,A_ID),{went:true,path:'upload',revision:1});
 // 손님 → 계정 옮기기
 const found=await next.guestMove({watermarks:{others:0,all:0},pick:events=>events});
 assert.equal(found.attempts,3);
 const moved=await found.move();
 assert.equal(moved.ok,true);assert.ok(moved.current>=6,`옮긴 2판 사건 ${moved.current}`);
 found.close();
 const folded=await until(async()=>{const reply=await fetcher('/api/world/rehearsal/trail?revision=1',{headers:{'x-synk-contract':'1','x-synk-product':'world'}});
  const summary=(await reply.json()).summary;return summary&&summary.foldedUntil>=moved.current?summary:null;},15_000);
 assert.ok(folded.lines.length>0,'서버가 옮긴 기록을 접었다');
 // 다른 기기가 비움 · 동의 왕복 — 판이 오른다 → 다음 올리기가 REVISION_CONFLICT → 셸에 알림 → 코치를 닫는다
 const closed=[];next.retired(coach,detail=>closed.push(detail.reason));
 await control({action:'revision'});
 await practise(coach,1);
 await until(()=>closed.length,15_000);
 assert.deepEqual(closed,['account']);
 const second=await next.practiceCoach(READING);
 assert.equal(second.summary().storage.guest,false);
 assert.notEqual(second,coach);
 // 동의를 끄면(판이 또 오른다) 그 판의 기기 저장소 — 올리지 않는다
 const closedAgain=[];next.retired(second,detail=>closedAgain.push(detail.reason));
 await control({action:'consent',enabled:false});
 await practise(second,1);
 await until(()=>closedAgain.length,15_000);
 const device=await next.practiceCoach(READING);
 assert.equal(device.summary().storage.guest,true,'동의 꺼진 계정은 기기 길');
 assert.ok(ports.has(atlas.storeName({account:A_ID,revision:3,local:true})),'그 계정 · 그 판의 기기 저장소');
 next.dispose();
});

test('판 응답 한 바퀴 — 한 기기에서 남긴 응답이 올라가면 다른 기기가 「내 계정」을 열 때 서버에서 읽어 판 종류째 보이고, 그 기기에서 빼면 바로 빠지며, 처음 기기도 다시 읽으면 뺀 응답이 되살아나지 않는다(4-5 — §22-5)',{timeout:60_000},async()=>{
 let now=Date.UTC(2026,10,12,1,0,0);
 const time={now:()=>now,advance:ms=>{now+=ms;}};
 const index=atlas.openMap({index:MAP_DATA.index}).foldIndex;
 const server=createRehearsalTrail({atlas,index,now:time.now,warn:()=>{}});
 const account={id:A_ID},headers={'x-synk-contract':'1','x-synk-product':'world'};
 const fetcher=async(url,init={})=>{
  const u=new URL(url,'http://local');
  const reply=await server.handle({account,path:u.pathname.replace('/api/world/rehearsal/',''),method:init.method??'GET',query:u.searchParams,
   body:init.body?Buffer.from(init.body):undefined,headers:new Headers(init.headers)});
  return {ok:reply.status<400,status:reply.status,json:async()=>reply.body};
 };
 // 기기마다 제 저장소(포트)와 제 창(scope — 호스트 등록부)을 둔다. 한 프로세스에서는 같은 열쇠의 호스트를 나눠 써 두 기기가 한 기록을 본다.
 let devices=0;
 const loadFor=()=>{
  const ports=new Map(),portOf=key=>{if(!ports.has(key))ports.set(key,atlas.memoryPort());return ports.get(key);};
  const keyOf=host=>host.key??(host.guest?atlas.storeName({}):atlas.storeName({account:host.account,revision:host.revision}));
  devices+=1;
  const scope={location:{origin:`https://device-${devices}.test`},addEventListener(){},removeEventListener(){}};
  scope.parent=scope;
  return async()=>({SynkAtlas:{load:async()=>atlas},coach:options=>atlas.createCoach({...options,scope,mapData:MAP_DATA,dayOffset:540,host:{...options.host,port:portOf(keyOf(options.host)),now:time.now}})});
 };
 const plays={allowedPlays,nextPlay};
 async function practise(coach,length=2){
  const session=createPracticeNextSession({plays,coach,pool:READING,length});
  while(session.next()){if(!session.current.heard)session.delivery('completed');session.answer(session.current.item.correctId);time.advance(30_000);}
  return session.settled();
 }
 const serverRows=async()=>(await (await fetcher('/api/world/rehearsal/trail-responses?revision=1',{headers})).json()).responses;
 // 처음 기기 — 짧은 연습 한 판을 마치고 「많았어요」
 const one=createAtlasNext({owner:A_ID,storage:memoryStorage(),trail:rehearsalTrail({fetcher}),load:loadFor(),health:recorder()});
 const first=await one.practiceCoach(READING);
 await practise(first);
 const set=first.finishSet({kind:'short'});
 assert.ok(set.completionId,'판 기록을 남겼다');
 await set.folded;
 time.advance(1000);
 const given=first.feedback(set,'too_much');
 assert.deepEqual(first.responses().rows.map(row=>[row.id,row.kind,row.value]),[[given.id,'short','too_much']],'저장 중인 내 응답도 바로 든다');
 // 올라갈 때까지(쓴 뒤 UPLOAD_DELAY_MS 뒤에 올린다)
 const up=await until(async()=>{const rows=await serverRows();return rows.length?rows:null;},15_000);
 assert.deepEqual(up.map(row=>[row.id,row.variant,row.value]),[[given.id,'short','too_much']]);
 // 다른 기기 — 처음엔 비었고, 「내 계정」을 열면(readResponses) 서버에서 읽어 판 종류째 보인다
 const two=createAtlasNext({owner:A_ID,storage:memoryStorage(),trail:rehearsalTrail({fetcher}),load:loadFor(),health:recorder()});
 const second=await two.practiceCoach(READING);
 assert.deepEqual(second.responses().rows,[]);
 const read=await two.readResponses(second);
 assert.equal(read.complete,true);
 assert.deepEqual(read.rows.map(row=>[row.id,row.kind,row.value]),[[given.id,'short','too_much']]);
 // 그 기기에서 빼면 바로 빠지고(서버 줄에도 듣는다), 올라가면 서버 목록에서도 빠진다
 second.excludeResponse(given.id);
 assert.deepEqual(second.responses().rows,[],'뺀 응답은 바로 빠진다');
 await until(async()=>(await serverRows()).length===0,15_000);
 // 처음 기기는 그 응답을 든 채다 — 다시 읽으면 서버가 이미 센 내 응답이라 서버 줄을 따라 빠진다
 assert.deepEqual(first.responses().rows.map(row=>row.id),[given.id],'다시 읽기 전에는 든 사건으로 보인다');
 const again=await one.readResponses(first);
 assert.deepEqual(again.rows,[],'다른 기기에서 뺀 응답이 되살아나지 않는다');
 one.dispose();two.dispose();
});

test('생활 코치를 여는 사이 판을 다시 정하면 앞 판 코치는 닫고 한 번만 다시 정해 새 판 코치를 준다 — 이번 생활이 null로 떨어지지 않는다(GPT · 카본 합친 끝 판 GC2 · C1)',async()=>{
 let release;const gate=new Promise(resolve=>{release=resolve;});
 const line=accountLine(),{opened,load}=fakeLoader(()=>fakeCoach({ready:opened.length?Promise.resolve():gate}));
 const next=createAtlasNext({owner:'acct-gc2o',storage:memoryStorage(),trail:line.trail,load,health:recorder()});
 const asking=next.lifeCoach();
 await until(()=>opened.length===1);
 next.redecide('account'); // 여는 사이 — 설정 토글 등
 release();
 const coach=await asking;
 assert.ok(coach,'null로 떨어지지 않는다');
 assert.equal(coach.options,opened[1].options,'다시 정한 판의 코치');
 assert.equal(opened[0].disposed,1,'앞 판 코치는 닫혔다');
 assert.equal(line.reads,2,'다시 정하기는 한 번');
 next.dispose();
});

test('옮기기 물음 — 표지로 연 판을 다시 읽는 사이 판을 다시 정하면 앞 판(미확인)으로 「못 셈」하지 않고 다시 정해 센다(GPT 끝 판 둘째 GC2 · 합친 끝 판 C1)',async()=>{
 const storage=memoryStorage([[NEXT_MARK+'acct-gm',JSON.stringify({went:true,path:'upload',revision:3})]]);
 const line=accountLine({revision:3});const real=line.trail;let down=true,gate=null,release=()=>{};
 line.trail=async()=>{if(down)throw Object.assign(Error('NETWORK'),{code:'NETWORK',retryable:true});if(gate)await gate;return real();};
 const next=createAtlasNext({owner:'acct-gm',storage,trail:()=>line.trail(),load:fakeLoader().load,health:recorder()});
 assert.ok(await next.practiceCoach(POOL),'오프라인 — 표지의 판으로 새 길(미확인)');
 down=false;gate=new Promise(resolve=>{release=()=>{gate=null;resolve();};});
 const asking=next.guestMove({watermarks:{}});
 await tick();await tick();
 next.redecide('account'); // 다시 읽는 사이 — 설정 토글 등
 release();
 const answer=await asking;
 assert.notDeepEqual(answer,{failed:true},'앞 판(미확인)으로 「못 셈」하지 않는다');
 assert.equal(answer?.none,true,'다시 정한 판으로 센다(이 기기엔 옮길 것 없음)');
 next.dispose();
});

test('판을 다시 정해 이미 닫은 코치에 건 retired도 울린다 — 닫히기 직전에 그 코치를 받은 면이 닫힌 코치를 붙들지 않는다(카본 합친 끝 판 C2)',async()=>{
 const line=accountLine(),{opened,load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-c2',storage:memoryStorage(),trail:line.trail,load,health:recorder()});
 const coach=await next.lifeCoach();
 assert.equal(coach.options,opened[0].options);
 next.redecide('account');
 await tick();
 assert.equal(coach.disposed,1,'판을 다시 정해 닫았다');
 const heard=[];
 next.retired(coach,detail=>heard.push(detail.reason));
 const off=next.retired(coach,()=>heard.push('끊음'));off();
 await tick();
 assert.deepEqual(heard,['account'],'닫은 뒤에 건 알림도 그 까닭으로 울리고, 끊은 알림은 울리지 않는다');
 next.dispose();
});

test('생활 코치를 받은 직후 판을 다시 정해도 판정은 닫힌 코치를 붙들지 않고 새 판 코치로 간다(GPT · 카본 합친 끝 판 GC2 · C1 · C2)',async()=>{
 const line=accountLine();
 const {opened,load}=fakeLoader(()=>{const made=fakeCoach({base:true});made.summary=()=>{if(made.disposed)throw Object.assign(Error('DISPOSED'),{code:'DISPOSED'});return {storage:{base:true}};};made.due=()=>[];made.itemUnits=()=>[];return made;});
 const next=createAtlasNext({owner:'acct-gc2',storage:memoryStorage(),trail:line.trail,load,health:recorder()});
 let first=true;
 const w=watchLifeDue({open:()=>next.lifeCoach().then(made=>{if(first&&made){first=false;next.redecide('account');}return made;}),
  retired:(made,fn)=>next.retired(made,fn),reopened:fn=>next.reopened(fn),progress:{setDueSource(){}},lessons:[]});
 const coach=await until(async()=>{const made=await w.coach();return made&&made.options!==opened[0].options?made:null;},3000);
 assert.equal(opened[0].disposed,1,'앞 판 코치는 닫혔다');
 assert.equal(coach.disposed,0,'새 판 코치');
 assert.equal(w.state(),'engine');
 w.dispose();next.dispose();
});

test('리허설 나르개의 늦은 401은 주인이 그대로일 때만 셸에 알린다 — 앞 계정의 늦은 요청이 새 세션을 로그인으로 돌리지 않는다(GPT · 카본 합친 끝 판 GC1 · C5)',async()=>{
 let who='acct-a',auths=0,release;const gate=new Promise(resolve=>{release=resolve;});
 const account={ok:true,status:200,json:async()=>({learning:{enabled:true,revision:1},capabilities:{learningSync:true}})};
 const denied=()=>({ok:false,status:401,json:async()=>({error:'AUTH_REQUIRED'})});
 const fetcher=async url=>{if(String(url).includes('trail-account'))return account;await gate;return denied();};
 const line=await rehearsalTrail({fetcher,owner:()=>who,onAuth:()=>{auths+=1;}})();
 const late=line.transport(1).get(null);
 who='acct-b';release();
 await assert.rejects(late,{code:'ACCOUNT_CHANGED'},'주인이 바뀌었으면 그 답은 버린다');
 assert.equal(auths,0,'앞 계정의 늦은 401은 셸에 알리지 않는다');
 const same=rehearsalTrail({fetcher:async()=>denied(),owner:()=>who,onAuth:()=>{auths+=1;}});
 await assert.rejects(same(),{status:401});
 assert.equal(auths,1,'주인이 그대로인 401은 셸에 알린다(로그인으로)');
});

test('면이 판을 묻는 사이 판이 풀렸으면(다른 면이 null 뒤 새 길을 받음) 그 면이 null을 준 직후 다시 알린다(카본 합친 끝 판 C3 ②)',async()=>{
 const line=accountLine();const real=line.trail;let down=true;
 line.trail=async()=>{if(down)throw Object.assign(Error('NETWORK'),{code:'NETWORK',retryable:true});return real();};
 let fail;const lifeReady=new Promise((resolve,reject)=>{fail=reject;});lifeReady.catch(()=>{});
 const {load}=fakeLoader(options=>fakeCoach(options.gameId==='world-life'?{ready:lifeReady}:{}));
 const next=createAtlasNext({owner:'acct-c3',storage:memoryStorage(),trail:()=>line.trail(),load,health:recorder()});
 const heard=[];next.reopened(detail=>heard.push(detail.reason));
 assert.equal(await next.practiceCoach(POOL),null,'계정을 못 읽어 못 연다');
 down=false;
 const life=next.lifeCoach(); // 생활 은행이 늦게 실패한다
 await until(()=>line.reads>=1); // 생활이 판을 정했다(은행은 아직)
 await tick();
 assert.ok(await next.practiceCoach(POOL),'짧은 연습은 새 길');
 assert.deepEqual(heard,['decided'],'null 뒤 새 길로 정해진 순간 한 번 알렸다(그 뒤 새 길 코치는 또 알리지 않는다)');
 fail(Object.assign(Error('bank'),{code:'BANK'}));
 assert.equal(await life,null,'생활은 은행을 못 받아 이번은 못 연다');assert.deepEqual(next.failure(),{code:'BANK'});
 assert.deepEqual(heard,['decided','loosened'],'생활이 묻는 사이 판이 풀렸으니 null을 준 직후 다시 알린다');
 next.dispose();
});

test('문서 시작 — 면이 판을 묻는 사이 다른 면이 새 길 코치를 처음 받았으면(null을 준 적 없음) 그 면이 null을 준 직후 알린다(카본 처리 판 A2)',async()=>{
 const line=accountLine();
 let fail;const lifeReady=new Promise((resolve,reject)=>{fail=reject;});lifeReady.catch(()=>{});
 const {load}=fakeLoader(options=>fakeCoach(options.gameId==='world-life'?{ready:lifeReady}:{}));
 const next=createAtlasNext({owner:'acct-a2',storage:memoryStorage(),trail:()=>line.trail(),load,health:recorder()});
 const heard=[];next.reopened(detail=>heard.push(detail.reason));
 try{
  const life=next.lifeCoach(); // 문서 시작 때 미리 연 생활 코치 — 은행이 늦게 실패한다
  await until(()=>line.reads>=1);
  await tick();
  assert.ok(await next.practiceCoach(POOL),'짧은 연습은 처음 정한 새 길');
  assert.deepEqual(heard,[],'처음 정한 새 길은 알릴 일이 아니다');
  fail(Object.assign(Error('bank'),{code:'BANK'}));
  assert.equal(await life,null,'생활은 은행을 못 받아 이번은 못 연다');
  assert.deepEqual(heard,['loosened'],'생활이 묻는 사이 다른 면이 새 길을 받았으니 null을 준 직후 알린다 — 짧은 연습만 열리고 생활 판정이 알림 없이 멈춰 남지 않게');
 }finally{next.dispose();} // 단정이 실패해도 입구를 닫는다(변형 실행에서 열린 채 남아 시험 프로세스가 멈췄다)
});

test('한 바퀴 — 켠 계정이 오프라인으로 다시 열어도 새 길이고 어제 단위가 보인다 · 푼 답은 그 판 저장소에 쌓였다가 온라인이면 올라가고, 판이 올랐으면 다시 정한다(계획 §6 시험 문장 · Fable 5.2 끝 판 둘째 F5)',{timeout:60_000},async()=>{
 let now=Date.UTC(2026,10,12,1,0,0);
 const time={now:()=>now,advance:ms=>{now+=ms;}};
 const index=atlas.openMap({index:MAP_DATA.index}).foldIndex;
 const server=createRehearsalTrail({atlas,index,now:time.now,warn:()=>{}});
 const account={id:A_ID};
 const fetcher=async(url,init={})=>{
  const u=new URL(url,'http://local');
  const reply=await server.handle({account,path:u.pathname.replace('/api/world/rehearsal/',''),method:init.method??'GET',query:u.searchParams,
   body:init.body?Buffer.from(init.body):undefined,headers:new Headers(init.headers)});
  return {ok:reply.status<400,status:reply.status,json:async()=>reply.body};
 };
 const control=body=>fetcher('/api/world/rehearsal/trail-control',{method:'POST',body:JSON.stringify(body),headers:{'x-synk-contract':'1','x-synk-product':'world'}});
 const ports=new Map(),portOf=key=>{if(!ports.has(key))ports.set(key,atlas.memoryPort());return ports.get(key);};
 const keyOf=host=>host.key??(host.guest?atlas.storeName({}):atlas.storeName({account:host.account,revision:host.revision}));
 const load=async()=>({SynkAtlas:{load:async()=>atlas},coach:options=>atlas.createCoach({...options,mapData:MAP_DATA,dayOffset:540,host:{...options.host,port:portOf(keyOf(options.host)),now:time.now}})});
 const storage=memoryStorage();
 const plays={allowedPlays,nextPlay};
 async function practise(coach,length){
  const session=createPracticeNextSession({plays,coach,pool:READING,length});
  while(session.next()){if(!session.current.heard)session.delivery('completed');session.answer(session.current.item.correctId);time.advance(30_000);}
  return session.settled();
 }
 const served=async()=>(await (await fetcher('/api/world/rehearsal/trail?revision=1',{headers:{'x-synk-contract':'1','x-synk-product':'world'}})).json()).summary;
 // 첫날 — 온라인으로 새 길(첫 받기), 연습 셋이 서버에 오른다
 const first=createAtlasNext({owner:A_ID,storage,trail:rehearsalTrail({fetcher}),load,health:recorder()});
 const day1=await first.practiceCoach(READING);
 assert.ok(day1);
 await practise(day1,3);
 await until(()=>day1.summary().storage.unsent===0,15_000);
 const yesterday=day1.summary().units.map(row=>row.unit);
 assert.ok(yesterday.length>0);
 first.dispose();
 // 다음 날 — 오프라인으로 다시 연다
 time.advance(20*3_600_000);
 let down=true;
 const line=rehearsalTrail({fetcher});
 const trail=async()=>{if(down)throw Object.assign(Error('NETWORK'),{code:'NETWORK',retryable:true});return line();};
 const second=createAtlasNext({owner:A_ID,storage,trail,load,health:recorder()});
 const day2=await second.practiceCoach(READING);
 assert.ok(day2,'오프라인으로 다시 열어도 새 길');
 assert.equal(day2.summary().storage.guest,false);
 for(const unit of yesterday)assert.ok(day2.summary().units.some(row=>row.unit===unit),`어제 단위 ${unit}가 보인다`);
 await practise(day2,2);
 assert.ok(day2.summary().storage.unsent>0,'오프라인 — 그 판 저장소에 쌓였다');
 down=false;
 await until(()=>day2.summary().storage.unsent===0,20_000);
 const after=await until(async()=>{const summary=await served();return summary&&summary.lines.length?summary:null;},15_000);
 assert.ok(after.lines.length>0,'온라인이면 그 판으로 올라갔다');
 second.dispose();
 // 오프라인인 사이 판이 올랐으면(다른 기기의 비움 · 동의 왕복) 온라인이 될 때 다시 정한다
 down=true;
 const third=createAtlasNext({owner:A_ID,storage,trail,load,health:recorder()});
 const day3=await third.practiceCoach(READING);
 assert.ok(day3);
 const closed=[];third.retired(day3,detail=>closed.push(detail.reason));
 await control({action:'revision'});
 await practise(day3,1);
 down=false;
 await until(()=>closed.length,20_000);
 assert.deepEqual(closed,['account'],'판이 달라졌다 — 앞 판 코치를 닫는다');
 const fresh=await third.practiceCoach(READING);
 assert.ok(fresh);assert.notEqual(fresh,day3);
 assert.ok(ports.has(atlas.storeName({account:A_ID,revision:2})),'오른 판의 저장소로 연다');
 assert.deepEqual(markOf(storage,A_ID),{went:true,path:'upload',revision:2});
 third.dispose();
});

test('기기 길은 연습을 열 때마다 계정을 다시 읽어 — 동의를 다시 켜 판이 오르면 올리는 길로, 그대로면 연 기기 코치를 다시 쓴다',async()=>{
 const line=accountLine({enabled:false,revision:3});
 const {opened,load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-20',storage:memoryStorage(),trail:line.trail,load,health:recorder()});
 const device=await next.practiceCoach(POOL);
 assert.equal(device.options.host.guest,true);
 assert.equal(await next.practiceCoach(POOL),device,'그대로면 다시 쓴다');
 line.enabled=true;line.revision=4;
 const upload=await next.practiceCoach(POOL);
 assert.equal(device.disposed,1,'앞 판의 기기 코치를 닫는다');
 assert.equal(upload.options.host.revision,4);assert.equal(upload.options.host.guest,undefined);
 assert.equal(opened.length,2);
 next.dispose();
});

test('리허설 나르개 — 받은 때의 주인과 지금 주인이 다르면 요청 앞뒤에서 ACCOUNT_CHANGED로 던진다(운영 check와 같은 꼴 — 넘친 #19)',async()=>{
 let who='player-a';const seen=[];
 const answer={ok:true,learning:{enabled:true,revision:1},capabilities:{learningSync:true},summary:null,serverTime:0};
 const line=await rehearsalTrail({fetcher:async url=>{seen.push(url);return {ok:true,status:200,json:async()=>answer};},owner:()=>who})();
 const transport=line.transport(1);
 await transport.get(null);
 who='player-b';
 await assert.rejects(transport.get(null),{code:'ACCOUNT_CHANGED'});
 assert.equal(seen.length,2,'바뀐 뒤에는 보내지 않는다');
 who='player-a';
 const slow=rehearsalTrail({fetcher:async()=>{who='player-b';return {ok:true,status:200,json:async()=>answer};},owner:()=>who});
 await assert.rejects(slow(),{code:'ACCOUNT_CHANGED'},'답이 오는 사이 바뀌어도 그 답을 버린다');
});

test('끝 판 둘째 GC1 — 늦게 준비된 앞 판 코치는 표지를 앞 판으로 되돌리지 않는다',async()=>{
 const storage=memoryStorage([[NEXT_MARK+'acct-g1',JSON.stringify({went:true,path:'upload',revision:1})]]);
 const line=accountLine({revision:1});
 let release;const slow=new Promise(resolve=>{release=resolve;});let first=true;
 const {opened,load}=fakeLoader(()=>{const made=fakeCoach({ready:first?slow:Promise.resolve()});first=false;return made;});
 const next=createAtlasNext({owner:'acct-g1',storage,trail:line.trail,load,health:recorder()});
 const pending=next.practiceCoach(POOL);
 await until(()=>opened.length===1);
 line.revision=2;next.redecide('account');
 const second=await next.practiceCoach(POOL);
 assert.equal(second.options.host.revision,2);
 assert.deepEqual(markOf(storage,'acct-g1'),{went:true,path:'upload',revision:2});
 release();
 assert.equal(await pending,second,'앞 판 코치는 돌려주지 않고, 한 번 다시 정해 판 2 코치를 준다(카본 합친 끝 판 C1)');
 assert.equal(opened[0].disposed,1);
 assert.deepEqual(markOf(storage,'acct-g1'),{went:true,path:'upload',revision:2},'표지는 판 2 그대로');
 // 처음인 기기의 앞 판 코치가 첫 받기에서 늦게 실패해도 다시 정한 판의 코치를 준다 — 앞 판의 실패는 까닭으로 남지 않는다
 const s2=memoryStorage(),l2=accountLine({revision:1});
 let done;const late=new Promise(resolve=>{done=resolve;});let made2=0;
 const n2=createAtlasNext({owner:'acct-g1b',storage:s2,trail:l2.trail,load:fakeLoader(()=>fakeCoach({synced:made2++===0?late:{ok:true,base:true}})).load,health:recorder()});
 const waiting=n2.practiceCoach(POOL);
 await until(()=>l2.reads===1);await tick();
 n2.redecide('account');done({ok:false,kind:'switch',code:'FEATURE_DISABLED'});
 assert.ok(await waiting,'다시 정한 판의 코치를 준다');assert.equal(n2.failure(),null);
 assert.deepEqual(markOf(s2,'acct-g1b'),{went:true,path:'upload',revision:1});
 // 기기 길 — 계정을 다시 읽는 사이 판을 다시 정하면 앞 판은 표지를 쓰지 않는다
 const s3=memoryStorage(),l3=accountLine({enabled:false,revision:1});let reads3=0,held=null;
 const trail3=async()=>{reads3+=1;const value=await l3.trail();if(reads3===2)await new Promise(resolve=>{held=resolve;});return value;};
 const n3=createAtlasNext({owner:'acct-g1c',storage:s3,trail:trail3,load:fakeLoader().load,health:recorder()});
 const first3=n3.practiceCoach(POOL);
 await until(()=>held);
 l3.revision=2;n3.redecide('account');
 const now3=await n3.practiceCoach(POOL);
 assert.equal(now3.options.host.revision,2);
 assert.deepEqual(markOf(s3,'acct-g1c'),{went:true,path:'device',revision:2});
 held();
 assert.equal(await first3,now3,'늦게 온 앞 판은 지금 세대의 판으로');
 assert.deepEqual(markOf(s3,'acct-g1c'),{went:true,path:'device',revision:2},'앞 판의 늦은 읽기는 표지를 바꾸지 않는다');
 next.dispose();n2.dispose();n3.dispose();
});

test('끝 판 둘째 GC2 — 계정을 읽는 사이 판을 다시 정하면 늦게 온 앞 판으로 열지 않고 지금 판으로',async()=>{
 const line=accountLine({revision:1});
 let hold=true,go=()=>{};
 const trail=async()=>{const value=await line.trail();if(hold){hold=false;await new Promise(resolve=>{go=resolve;});}return value;};
 const {opened,load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-g2',storage:memoryStorage([[NEXT_MARK+'acct-g2','{"went":true}']]),trail,load,health:recorder()});
 const late=next.practiceCoach(POOL);
 await until(()=>line.reads===1);
 line.revision=2;next.redecide('account');
 const now=await next.practiceCoach(POOL);
 assert.equal(now.options.host.revision,2);
 go();
 assert.equal(await late,now,'늦게 온 판 1은 버리고 지금 판의 코치');
 assert.equal(opened.length,1,'판 1 코치는 열지 않는다');
 // 옮기기 물음도 같은 길 — 기다리는 사이 판이 바뀌면 지금 판으로 센다
 let hold2=true,go2=()=>{};
 const trail2=async()=>{const value=await line.trail();if(hold2){hold2=false;await new Promise(resolve=>{go2=resolve;});}return value;};
 const n2=createAtlasNext({owner:'acct-g2b',storage:memoryStorage([[NEXT_MARK+'acct-g2b','{"went":true}']]),trail:trail2,load:fakeLoader().load,health:recorder()});
 const asking=n2.guestMove({watermarks:{}});
 await until(()=>!hold2);
 line.revision=3;n2.redecide('account');go2();
 assert.equal((await asking).none,true,'판 3으로 다시 정해 센다');
 next.dispose();n2.dispose();
});

test('끝 판 둘째 GC3 — 표지로 연 기기 길(계정을 못 읽음)도 미확인: 옮기기 물음은 못 셈, 읽히면 처음부터 다시 정한다',async()=>{
 const storage=memoryStorage([[NEXT_MARK+'acct-g3',JSON.stringify({went:true,path:'device',revision:7})]]);
 const line=accountLine({enabled:false,revision:7});
 let down=true;
 const {opened,load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-g3',storage,trail:async()=>{if(down)throw fail(0,'NETWORK',{retryable:true});return line.trail();},load,health:recorder()});
 assert.deepEqual(await next.guestMove({watermarks:{}}),{failed:true},'표지로 연 기기 길은 못 셈');
 const offline=await next.practiceCoach(POOL);
 assert.equal(offline.options.host.key,atlas.storeName({account:'acct-g3',revision:7,local:true}),'오프라인이면 표지의 기기 길');
 down=false;
 const fresh=await next.practiceCoach(POOL);
 assert.equal(offline.disposed,1,'읽히면 처음부터 다시 정한다');
 assert.equal(fresh.options.host.revision,7);assert.equal(opened.length,2);
 assert.equal(await next.guestMove({watermarks:{}}),null,'확인된 기기 길은 학습 줄 없이 묻는다');
 next.dispose();
});

test('끝 판 둘째 GC3 — 표지로 연 기기 길이 엔진까지 못 받으면 옮기기 물음은 못 셈이다(기기 길로 확인된 계정의 학습 줄 없음과 가른다 — 설계 주인 11-13)',async()=>{
 const storage=memoryStorage([[NEXT_MARK+'acct-g3b',JSON.stringify({went:true,path:'device',revision:7})]]);
 let broken=true;const working=fakeLoader();
 const load=async()=>{if(broken)return {coach:()=>{throw Error('엔진 없음');},SynkAtlas:{load:async()=>{throw Error('offline');}}};return working.load();};
 const health=recorder();
 const next=createAtlasNext({owner:'acct-g3b',storage,trail:async()=>{throw fail(0,'NETWORK',{retryable:true});},load,health});
 assert.deepEqual(await next.guestMove({watermarks:{}}),{failed:true},'계정 판을 확인하지 못했다 — 못 셈');
 assert.equal(await next.practiceCoach(POOL),null,'이번 연습은 못 연다');assert.deepEqual(next.failure(),{code:'DEVICE_UNREAD'});
 assert.ok(health.notes.some(([kind,outcome])=>kind==='load'&&outcome.code==='PATH_DEVICE_UNREAD'),'까닭은 확인된 기기 길(PATH_DEVICE_UNLOADED)과 따로');
 assert.equal(health.notes.some(([kind,outcome])=>kind==='load'&&outcome.code==='PATH_DEVICE_UNLOADED'),false);
 broken=false;
 const offline=await next.practiceCoach(POOL);
 assert.equal(offline.options.host.key,atlas.storeName({account:'acct-g3b',revision:7,local:true}),'엔진을 받으면 표지의 기기 길(판은 붙들지 않는다)');
 next.dispose();
});

test('끝 판 둘째 카본 C — 처음인 기기의 첫 받기가 실패하면(받기 닫힘 · 망 오류) 옮기기 물음은 「못 셈」이고 표지를 적지 않는다 — 셸 알림이 첫 받기 결과보다 먼저 와도 같다',async()=>{
 const off={ok:false,kind:'switch',code:'FEATURE_DISABLED'};
 for(const [name,synced,notice] of [['받기 닫힘',off,null],['알림 먼저',off,{kind:'switch',code:'FEATURE_DISABLED',status:403}],['망 오류',{ok:false,kind:'offline',code:'NETWORK'},null]]){
  const storage=memoryStorage(),line=accountLine();
  const next=createAtlasNext({owner:'acct-g4',storage,trail:line.trail,load:fakeLoader(()=>{
   const made=fakeCoach({synced});const plain=made.synced;
   made.synced=async ms=>{if(notice)made.options.host.onAccount(notice);return plain(ms);};
   return made;}).load,health:recorder()});
  assert.deepEqual(await next.guestMove({watermarks:{}}),{failed:true},name);
  assert.deepEqual(markOf(storage,'acct-g4'),{},name);
  next.dispose();
 }
});

test('끝 판 둘째 카본 C — 쓰기 · 그 밖 알림 뒤 계정을 못 읽으면(일시 실패) 코치는 두되 다음 연습이 다시 읽어 정하고, 인증 실패 등은 곧 다시 정한다',async()=>{
 const line=accountLine();let down=false;
 const {load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-g6',storage:memoryStorage([[NEXT_MARK+'acct-g6','{"went":true}']]),trail:async()=>{if(down)throw fail(0,'NETWORK',{retryable:true});return line.trail();},load,health:recorder()});
 const coach=await next.practiceCoach(POOL);
 down=true;
 coach.options.host.onAccount({kind:'writes',code:'WRITES_DISABLED',status:403});
 for(let i=0;i<5;i++)await tick();
 assert.equal(coach.disposed,0,'못 읽은 동안은 코치를 둔다');
 assert.equal(await next.practiceCoach(POOL),coach,'아직 못 읽으면 그대로');
 down=false;line.learningSync=false;
 const after=await next.practiceCoach(POOL);
 assert.equal(coach.disposed,1,'다음 연습이 다시 읽어 쓰기 문이 닫혔으면 다시 정한다');
 assert.equal(after.options.host.guest,true);
 line.learningSync=true;
 // 다시 읽어 그대로면 표시를 풀고 그 뒤로는 읽지 않는다
 const l2=accountLine();let down2=false;
 const n2=createAtlasNext({owner:'acct-g6b',storage:memoryStorage([[NEXT_MARK+'acct-g6b','{"went":true}']]),trail:async()=>{if(down2)throw fail(0,'NETWORK',{retryable:true});return l2.trail();},load,health:recorder()});
 const c2=await n2.practiceCoach(POOL);
 down2=true;c2.options.host.onAccount({kind:'other',code:'CONTRACT_UNSUPPORTED',status:426});
 for(let i=0;i<5;i++)await tick();
 down2=false;const r2=l2.reads;
 assert.equal(await n2.practiceCoach(POOL),c2);assert.equal(l2.reads,r2+1,'한 번 다시 읽는다');
 assert.equal(await n2.practiceCoach(POOL),c2);assert.equal(l2.reads,r2+1,'그대로면 표시를 푼다');
 // 일시 실패가 아니면(인증 등) 곧 다시 정한다
 const l3=accountLine();let deny=false;
 const n3=createAtlasNext({owner:'acct-g6c',storage:memoryStorage([[NEXT_MARK+'acct-g6c','{"went":true}']]),trail:async()=>{if(deny)throw fail(401,'AUTH_REQUIRED');return l3.trail();},load,health:recorder()});
 const c3=await n3.practiceCoach(POOL);
 deny=true;c3.options.host.onAccount({kind:'other',code:'CONTRACT_UNSUPPORTED',status:426});
 await until(()=>c3.disposed===1);
 next.dispose();n2.dispose();n3.dispose();
});

test('끝 판 둘째 카본 C — 계정 줄의 주인이 입구의 주인과 다르면 쓰지 않고(표지 · 판 없이), 리허설 나르개는 손님 세션에서 묻지 않는다',async()=>{
 let who='guest';const seen=[];
 const answer={ok:true,learning:{enabled:true,revision:1},capabilities:{learningSync:true},summary:null,serverTime:0};
 const trail=rehearsalTrail({fetcher:async url=>{seen.push(url);return {ok:true,status:200,json:async()=>answer};},owner:()=>who});
 await assert.rejects(trail(),{code:'ACCOUNT_CHANGED'});assert.equal(seen.length,0,'손님 세션에서는 계정 줄을 읽지 않는다');
 who='player-b';
 assert.equal((await trail()).account,'player-b','줄에 주인을 싣는다');
 const storage=memoryStorage(),health=recorder(),{opened,load}=fakeLoader();
 const next=createAtlasNext({owner:'player-a',storage,trail,load,health});
 assert.equal(await next.practiceCoach(POOL),null,'다른 주인의 줄로는 열지 않는다');
 assert.equal(opened.length,0);assert.deepEqual(markOf(storage,'player-a'),{});
 assert.deepEqual(health.notes.at(-1),['load',{ok:false,code:'PATH_ACCOUNT_CHANGED'}]);
 who='player-a';
 assert.ok(await next.practiceCoach(POOL),'붙들지 않는다 — 주인이 맞으면 다음 연습에서 연다');
 next.dispose();
 // 주인을 모르는 나르개(owner 없음)는 줄에 주인을 싣지 않는다 — 견주지 않는다
 const plain=await rehearsalTrail({fetcher:async()=>({ok:true,status:200,json:async()=>answer})})();
 assert.equal('account' in plain,false);
});

test('끝 판 둘째 GC2 — 기기 길을 다시 읽는 사이 판을 다시 정하면 지금 판으로 열고, 옮기기 물음이 저장소를 보는 사이 판이 바뀌면 앞 판의 코치를 열지 않고 못 셈',async()=>{
 const line=accountLine({enabled:false,revision:3});
 let hold=false,go=()=>{};
 const trail=async()=>{const value=await line.trail();if(hold){hold=false;await new Promise(resolve=>{go=resolve;});}return value;};
 const {opened,load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-g2c',storage:memoryStorage(),trail,load,health:recorder()});
 const device=await next.practiceCoach(POOL);
 assert.equal(device.options.host.guest,true);
 hold=true;
 const again=next.practiceCoach(POOL); // 기기 길은 연습마다 계정을 다시 읽는다 — 그 읽기를 붙든다
 await until(()=>!hold);
 line.revision=4;next.redecide('account');
 go();
 const now=await again;
 assert.ok(now,'다시 읽는 사이 바뀐 판의 코치');
 assert.equal(now.options.host.revision,4);
 assert.equal(device.disposed,1);assert.equal(opened.length,2);
 next.dispose();
 // 옮기기 물음 — 손님 저장소가 있는지 보는 사이 판이 바뀐다
 const realIdb=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');
 let called=false,release=()=>{};
 Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:{databases:()=>{called=true;return new Promise(resolve=>{release=()=>resolve([{name:atlas.storeName({})}]);});}}});
 try{
  const l2=accountLine();
  const {opened:o2,load:load2}=fakeLoader();
  const n2=createAtlasNext({owner:'acct-g2d',storage:memoryStorage([[NEXT_MARK+'acct-g2d','{"went":true}']]),trail:l2.trail,load:load2,health:recorder()});
  const asking=n2.guestMove({watermarks:{}});
  await until(()=>called);
  n2.redecide('account');release();
  assert.deepEqual(await asking,{failed:true},'판이 바뀐 물음은 못 셈(기준 시각을 올리지 않는다)');
  assert.equal(o2.length,0,'앞 판의 코치는 열지 않는다');
  n2.dispose();
 }finally{
  if(realIdb)Object.defineProperty(globalThis,'indexedDB',realIdb);else delete globalThis.indexedDB;
 }
});

// ── Fable 5.2 합친 끝 판 넘친 지적의 시험 빈자리(#1 · #2 · #8 · #22 · #23 · #24) ─────────────────────────────────────
// 은행이 늘 실패하는 코치(생활 은행 등) — ready가 거절된다(만들 때만 거절을 만들어 처리 안 된 거절로 남지 않게).
const refusedCoach=()=>{const ready=Promise.reject(Object.assign(Error('bank'),{code:'BANK'}));ready.catch(()=>{});return fakeCoach({ready});};

test('입구를 닫으면 받은 코치를 닫고, ready가 거절된 코치 · 여는 사이에 닫은 코치도 한 번씩 닫는다(Fable 5.2 합친 끝 판 넘친 #1)',async()=>{
 // ① 받은 코치(짧은 연습 · 생활) — 셸이 입구를 버리면(주인 바뀜) 떠난 주인의 코치 · 호스트가 열린 채 남지 않는다
 const {opened,load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-d1',storage:memoryStorage(),trail:accountLine().trail,load,health:recorder()});
 const practice=await next.practiceCoach(POOL),life=await next.lifeCoach();
 assert.ok(practice&&life&&practice!==life);
 next.dispose();await tick();
 assert.deepEqual(opened.map(made=>made.disposed),[1,1],'입구를 닫으면 받은 코치를 닫는다');
 // ② ready가 거절되는 코치(은행 실패) — 이번은 못 열고 그 코치는 닫는다
 const failing=fakeLoader(refusedCoach);
 const n2=createAtlasNext({owner:'acct-d2',storage:memoryStorage(),trail:accountLine().trail,load:failing.load,health:recorder()});
 assert.equal(await n2.practiceCoach(POOL),null);
 assert.equal(failing.opened[0].disposed,1,'준비를 못 한 코치를 닫는다');
 n2.dispose();await tick();
 assert.equal(failing.opened[0].disposed,1,'두 번 닫지 않는다');
 // ③ 코치가 열리는 사이(ready를 붙든 채) 입구를 닫는다 — 풀린 뒤 그 코치는 닫히고 면은 받지 않는다(손님 · 올리는 길)
 for(const owner of ['guest','acct-d3']){
  let release;const gate=new Promise(resolve=>{release=resolve;});
  const slow=fakeLoader(()=>fakeCoach({ready:gate}));
  const n3=createAtlasNext({owner,storage:memoryStorage([[NEXT_MARK+'acct-d3','{"went":true}']]),trail:accountLine().trail,load:slow.load,health:recorder()});
  const asking=n3.practiceCoach(POOL);
  await until(()=>slow.opened.length===1);
  n3.dispose();release();
  assert.equal(await asking,null,`${owner}: 닫은 입구는 코치를 돌려주지 않는다`);
  await tick();
  assert.equal(slow.opened[0].disposed,1,`${owner}: 여는 사이에 닫은 코치는 풀린 뒤 한 번 닫는다`);
 }
});

test('알림을 받고 다시 물어 또 null을 받은 면도 그 뒤의 새 길을 듣는다 — null을 줄 때마다 알림 표시를 되돌린다(Fable 5.2 합친 끝 판 넘친 #2 ①)',async()=>{
 const line=accountLine();const real=line.trail;let down=true;
 line.trail=async()=>{if(down)throw fail(0,'NETWORK',{retryable:true});return real();};
 let release;const held=new Promise(resolve=>{release=resolve;});
 // 생활 은행은 늘 실패한다 · 짧은 연습 코치는 준비를 붙든다 — 「정해짐」 알림이 생활에 먼저 닿는다
 const {load}=fakeLoader(options=>options.gameId==='world-life'?refusedCoach():fakeCoach({ready:held}));
 const next=createAtlasNext({owner:'acct-n06',storage:memoryStorage(),trail:()=>line.trail(),load,health:recorder()});
 const heard=[];next.reopened(detail=>heard.push(detail.reason));
 try{
  assert.equal(await next.practiceCoach(POOL),null,'계정을 못 읽어 못 연다');
  down=false;
  const practice=next.practiceCoach(POOL); // 계정이 읽혀 새 길로 정해진다 — 코치는 아직 준비 중
  await until(()=>heard.length===1);
  assert.deepEqual(heard,['decided']);
  assert.equal(await next.lifeCoach(),null,'알림을 받은 생활이 다시 물어 또 null(은행 실패)');
  assert.deepEqual(heard,['decided'],'묻는 사이 더 풀린 것이 없으면 알리지 않는다');
  release();
  assert.ok(await practice,'짧은 연습은 새 길');
  assert.deepEqual(heard,['decided','opened'],'null을 다시 받은 면이 있으니 새 길 코치에 또 알린다');
  // 다시 정한 뒤에도 같다
  assert.equal(await next.lifeCoach(),null);
  next.redecide('account');
  assert.ok(await next.practiceCoach(POOL));
  assert.deepEqual(heard,['decided','opened','opened'],'다시 정한 뒤의 새 길도 알린다');
 }finally{next.dispose();}
});

test('생활을 여는 사이 판이 두 번 바뀌어 null을 준 면도 적어 두어 그 뒤의 새 길 코치에 알리고, 까닭은 계기(PATH_CHANGING)에 남긴다(Fable 5.2 합친 끝 판 넘친 #2 ② · #24)',async()=>{
 const gates=[];
 const {opened,load}=fakeLoader(options=>options.gameId==='world-life'?fakeCoach({ready:new Promise(resolve=>gates.push(resolve))}):fakeCoach());
 const health=recorder();
 const next=createAtlasNext({owner:'acct-g27',storage:memoryStorage(),trail:accountLine().trail,load,health});
 const heard=[];next.reopened(detail=>heard.push(detail.reason));
 try{
  const life=next.lifeCoach();
  for(let i=0;i<2;i+=1){await until(()=>gates.length===i+1);next.redecide('account');gates[i]();}
  assert.equal(await life,null,'두 번 다 여는 사이 판이 바뀌어 이번은 못 연다(한 번만 다시 정한다)');
  assert.deepEqual(opened.map(made=>made.disposed),[1,1],'앞 판 코치 둘은 닫았다');
  assert.ok(health.notes.some(([kind,outcome])=>kind==='load'&&outcome.code==='PATH_CHANGING'),'까닭은 계기에');assert.deepEqual(next.failure(),{code:'PATH_CHANGING'});
  assert.deepEqual(heard,[]);
  assert.ok(await next.practiceCoach(POOL),'짧은 연습은 새 길');
  assert.deepEqual(heard,['opened'],'null을 준 면이 있으니 새 길 코치에 알린다');
 }finally{next.dispose();}
});

test('면이 판을 묻는 사이 다른 면이 새 길을 받고 그 면은 다시 정한 판을 못 열면(거절) 준 직후 알린다(Fable 5.2 합친 끝 판 넘친 #2 ③)',async()=>{
 const line=accountLine();let denied=false;
 const trail=async()=>{if(denied)throw fail(401,'AUTH_REQUIRED');return line.trail();};
 const gates=[];
 const {load}=fakeLoader(options=>options.gameId==='world-life'?fakeCoach({ready:new Promise(resolve=>gates.push(resolve))}):fakeCoach());
 const next=createAtlasNext({owner:'acct-n12',storage:memoryStorage(),trail,load,health:recorder()});
 const heard=[];next.reopened(detail=>heard.push(detail.reason));
 try{
  const life=next.lifeCoach(); // 생활이 판을 묻는다 — 코치 준비를 붙든다
  await until(()=>gates.length===1);
  assert.ok(await next.practiceCoach(POOL),'짧은 연습은 처음 정한 새 길');
  assert.deepEqual(heard,[],'처음 정한 새 길은 알릴 일이 아니다');
  denied=true;next.redecide('account'); // 판을 다시 정한다 — 이제 계정 읽기가 거절된다
  gates[0]();
  assert.equal(await life,null,'다시 정한 판은 거절이라 못 연다');assert.deepEqual(next.failure(),{code:'AUTH_REQUIRED'});
  assert.deepEqual(heard,['loosened'],'묻는 사이 다른 면이 새 길을 받았으니 null을 준 직후 알린다');
 }finally{next.dispose();}
});

test('판이 거듭 바뀌어 판을 못 정하면 — 연습은 이번만 못 열고(계기 PATH_CHANGING), 옮기기 물음은 「못 셈」(Fable 5.2 합친 끝 판 넘친 #24 · #22 ⑤)',async()=>{
 const line=accountLine();let holds=0;const gates=[];
 const trail=async()=>{if(holds>0){holds-=1;await new Promise(resolve=>gates.push(resolve));}return line.trail();};
 const health=recorder(),{opened,load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-ch',storage:memoryStorage(),trail,load,health});
 // 계정을 읽는 사이마다 판을 다시 정한다(세 번 — 정하기는 세 번까지)
 const churn=async start=>{gates.length=0;holds=3;const asking=start();for(let i=0;i<3;i+=1){await until(()=>gates.length===i+1);next.redecide('account');gates[i]();}return asking;};
 try{
  assert.equal(await churn(()=>next.practiceCoach(POOL)),null,'정하는 사이 판이 거듭 바뀌면 이번은 못 연다');assert.deepEqual(next.failure(),{code:'PATH_CHANGING'});
  assert.ok(health.notes.some(([kind,outcome])=>kind==='load'&&outcome.code==='PATH_CHANGING'),'까닭은 계기에');
  assert.equal(opened.length,0,'코치는 열지 않았다');
  assert.deepEqual(await churn(()=>next.guestMove({watermarks:{}})),{failed:true},'옮기기 물음은 못 셈 — 기준 시각을 올리지 않는다');
  assert.ok(await next.practiceCoach(POOL),'판이 가라앉으면 새 길');
 }finally{next.dispose();}
});

test('앞 세대의 다시 확인이 늦게 일시 실패(망 오류)로 끝나면 새 판의 코치를 닫지 않는다(합친 끝 판 넘친 #22 ①)',async()=>{
 const line=accountLine();let hold=false,release=()=>{};
 const trail=async()=>{if(hold){hold=false;await new Promise(resolve=>{release=resolve;});throw fail(0,'NETWORK',{retryable:true});}return line.trail();};
 const {load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-g15',storage:memoryStorage([[NEXT_MARK+'acct-g15','{"went":true}']]),trail,load,health:recorder()});
 try{
  const a=await next.practiceCoach(POOL);
  hold=true;
  a.options.host.onAccount({kind:'writes',code:'WRITES_DISABLED',status:403}); // 쓰기 다시 확인 — 계정 읽기를 붙든다
  line.revision=2;a.options.host.onAccount({kind:'account',code:'REVISION_CONFLICT',status:409,revision:2}); // 그사이 판이 올랐다 — 다시 정한다
  await until(()=>a.disposed===1);
  const b=await next.practiceCoach(POOL);
  assert.ok(b&&b!==a,'새 판의 코치');assert.equal(b.options.host.revision,2);
  release(); // 붙든 앞 세대의 다시 확인이 이제 망 오류로 끝난다
  for(let i=0;i<5;i++)await tick();
  assert.equal(b.disposed,0,'앞 세대의 늦은 일시 실패는 새 판의 코치를 닫지 않는다');
  assert.equal(await next.practiceCoach(POOL),b);
 }finally{next.dispose();}
});

// 거절은 떠난 차례를 묻지 않고 도착하면 선다(설계 검토 F4) — 운영의 401은 세션이 닫히는 쪽이라 되돌아오지 않는다. 그래서 앞 세대의 다시 확인이
// 늦게 받은 401도 새 판의 코치를 무르고, 거절 뒤에 떠난 읽기가 줄을 받아야 다시 연다(위 장면을 거절 규칙으로 옮겼다).
test('앞 세대의 다시 확인이 늦게 인증 실패(401)로 끝나면 거절이다 — 새 판의 코치도 닫고, 다음 연습은 계정을 다시 읽어 연다(합친 끝 판 넘친 #22 ①을 설계 검토 F4로 옮김)',async()=>{
 const line=accountLine();let hold=false,release=()=>{};
 const trail=async()=>{if(hold){hold=false;await new Promise(resolve=>{release=resolve;});throw fail(401,'AUTH_REQUIRED');}return line.trail();};
 const {load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-g15b',storage:memoryStorage([[NEXT_MARK+'acct-g15b','{"went":true}']]),trail,load,health:recorder()});
 try{
  const a=await next.practiceCoach(POOL);
  hold=true;
  a.options.host.onAccount({kind:'writes',code:'WRITES_DISABLED',status:403});
  line.revision=2;a.options.host.onAccount({kind:'account',code:'REVISION_CONFLICT',status:409,revision:2});
  await until(()=>a.disposed===1);
  const b=await next.practiceCoach(POOL);
  assert.ok(b&&b!==a,'새 판의 코치');
  release(); // 붙든 앞 세대의 다시 확인이 이제 인증 실패로 끝난다
  for(let i=0;i<5;i++)await tick();
  assert.equal(b.disposed,1,'늦게 온 거절도 선다 — 새 판의 코치를 무른다');
  const reads=line.reads;
  const c=await next.practiceCoach(POOL);
  assert.ok(line.reads>reads,'다음 연습은 계정을 다시 읽는다');
  assert.ok(c&&c!==b,'거절 뒤에 떠난 읽기가 줄을 받으면 다시 연다');assert.equal(c.options.host.revision,2);
 }finally{next.dispose();}
});

test('앞 세대의 늦은 판 정하기는 새 세대의 길을 건드리지 않는다 — 계정이 아직 안 읽히는 동안 「풀렸다」고 알리지 않는다(Fable 5.2 합친 끝 판 넘친 #22 ②)',async()=>{
 const line=accountLine();const real=line.trail;let down=true,hold=false,release=()=>{};
 line.trail=async()=>{if(hold){hold=false;await new Promise(resolve=>{release=resolve;});return real();}if(down)throw fail(0,'NETWORK',{retryable:true});return real();};
 const {load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-g17',storage:memoryStorage(),trail:()=>line.trail(),load,health:recorder()});
 const heard=[];next.reopened(detail=>heard.push(detail.reason));
 try{
  assert.equal(await next.practiceCoach(POOL),null,'계정을 못 읽어 못 연다');
  hold=true;
  const late=next.practiceCoach(POOL); // 이 읽기는 붙들린 채 늦게 새 길로 읽힌다(앞 세대가 된다)
  await until(()=>!hold);
  next.redecide('account');
  assert.equal(await next.lifeCoach(),null,'새 세대도 아직 계정을 못 읽어 못 연다');
  release();
  assert.equal(await late,null,'늦게 온 앞 세대의 판은 버리고 지금 세대로 — 아직 못 연다');
  assert.deepEqual(heard,[],'계정이 아직 안 읽히는 동안 알리지 않는다');
  down=false;
  assert.ok(await next.practiceCoach(POOL),'계정이 읽히면 새 길');
  assert.deepEqual(heard,['decided'],'그때 한 번 알린다');
 }finally{next.dispose();}
});

test('앞 세대의 늦게 실패한 판 정하기는 새 세대의 정한 판을 비우지 않는다 — 다음 연습이 계정을 또 읽지 않는다(Fable 5.2 합친 끝 판 넘친 #22 ③)',async()=>{
 const line=accountLine();let hold=false,release=()=>{};
 const trail=async()=>{if(hold){hold=false;await new Promise(resolve=>{release=resolve;});throw fail(0,'NETWORK',{retryable:true});}return line.trail();};
 const {opened,load}=fakeLoader();
 const next=createAtlasNext({owner:'acct-g18',storage:memoryStorage([[NEXT_MARK+'acct-g18','{"went":true}']]),trail,load,health:recorder()});
 try{
  hold=true;
  const late=next.practiceCoach(POOL); // 이 판 정하기는 늦게 실패한다(앞 세대가 된다)
  await until(()=>!hold);
  next.redecide('account');
  const coach=await next.practiceCoach(POOL);
  assert.ok(coach,'새 세대는 새 길');
  const reads=line.reads;
  release();
  assert.equal(await late,coach,'늦게 실패한 앞 세대 대신 지금 세대의 코치');
  assert.equal(await next.practiceCoach(POOL),coach);
  assert.equal(line.reads,reads,'정한 판을 그대로 쓴다 — 늦은 실패가 비우지 않았다');
  assert.equal(opened.length,1);
 }finally{next.dispose();}
});

test('손님 생활 코치는 경험 world-life · 은행 world-life로 연다 — 판 번호 · 도움 contentRef · 단계 5 판 비교가 읽는다(Fable 5.2 합친 끝 판 넘친 #22 ⑥)',async()=>{
 const {load}=fakeLoader();
 const guest=createAtlasNext({owner:'guest',storage:memoryStorage(),load,health:recorder()});
 try{
  const life=await guest.lifeCoach(),practice=await guest.practiceCoach(POOL);
  assert.equal(life.options.gameId,'world-life');assert.deepEqual(life.options.banks,['world-life']);
  assert.equal(life.options.host.guest,true);
  assert.equal(practice.options.gameId,'world-practice');assert.notEqual(life,practice);
 }finally{guest.dispose();}
});

test('첫 받기가 판 · 동의 갈래로 실패하면(진짜 호스트처럼 셸 알림이 먼저) 한 번 다시 정해 오른 판의 코치를 주고 표지도 오른 판이다(Fable 5.2 합친 끝 판 넘친 #22 ⑦)',async()=>{
 // 계정을 읽은 직후 다른 기기가 판을 올렸다(409) · 동의를 껐다(판이 함께 오른다 — 기기 길로)
 for(const [name,change,code,path] of [['판 오름',line=>{line.revision=2;},'REVISION_CONFLICT','upload'],['동의 끔',line=>{line.enabled=false;line.revision=2;},'LEARNING_DISABLED','device']]){
  const storage=memoryStorage(),line=accountLine(),health=recorder();
  let first=true;
  const {opened,load}=fakeLoader(()=>{
   const made=fakeCoach();const plain=made.synced;
   made.synced=async ms=>{
    if(!first)return plain(ms);
    first=false;made.syncedCalls+=1;change(line);
    made.options.host.onAccount({kind:'account',code,status:code==='LEARNING_DISABLED'?403:409,revision:2});
    return {ok:false,kind:'account',code};
   };
   return made;});
  const next=createAtlasNext({owner:'acct-fp',storage,trail:line.trail,load,health});
  try{
   const coach=await next.practiceCoach(POOL);
   assert.ok(coach,`${name}: null로 떨어지지 않는다`);
   assert.deepEqual(opened.map(made=>[made.options.host.revision,made.disposed]),[[1,1],[2,0]],`${name}: 앞 판 코치는 닫고 오른 판의 코치를 준다`);
   assert.equal(coach.options,opened[1].options);
   assert.equal(coach.options.host.guest,path==='device'?true:undefined,`${name}: ${path} 길`);
   assert.deepEqual(markOf(storage,'acct-fp'),{went:true,path,revision:2},`${name}: 표지도 오른 판`);
   assert.equal(health.notes.some(([kind,outcome])=>kind==='load'&&outcome.ok===false),false,`${name}: 앞 판 첫 받기의 실패는 다시 정한 판의 계기가 아니다`);
  }finally{next.dispose();}
 }
});

test('옮기기 물음 — 생활 경험(world-life)의 답 · 사건은 따로 센다: 새 길에서 생활 레슨만 한 손님의 짧은 진단 · 연습 답은 0이고, 짧은 연습을 더 하면 그 답만 짧은 진단 · 연습 몫(Fable 5.2 합친 끝 판 넘친 #8)',{timeout:60_000},async()=>{
 let now=Date.UTC(2026,10,12,1,0,0);
 const time={now:()=>now,advance:ms=>{now+=ms;}};
 const index=atlas.openMap({index:MAP_DATA.index}).foldIndex;
 const server=createRehearsalTrail({atlas,index,now:time.now,warn:()=>{}});
 const fetcher=async(url,init={})=>{
  const u=new URL(url,'http://local');
  const reply=await server.handle({account:{id:A_ID},path:u.pathname.replace('/api/world/rehearsal/',''),method:init.method??'GET',query:u.searchParams,
   body:init.body?Buffer.from(init.body):undefined,headers:new Headers(init.headers)});
  return {ok:reply.status<400,status:reply.status,json:async()=>reply.body};
 };
 const ports=new Map(),portOf=key=>{if(!ports.has(key))ports.set(key,atlas.memoryPort());return ports.get(key);};
 const keyOf=host=>host.key??(host.guest?atlas.storeName({}):atlas.storeName({account:host.account,revision:host.revision}));
 const load=async()=>({SynkAtlas:{load:async()=>atlas},coach:options=>{
  const made=atlas.createCoach({...options,mapData:MAP_DATA,dayOffset:540,host:{...options.host,port:portOf(keyOf(options.host)),now:time.now}});
  const wrapped=Object.fromEntries(Object.entries(made).map(([name,value])=>[name,typeof value==='function'?value.bind(made):value]));
  wrapped.guestRecords=opts=>made.guestRecords({...opts,...(ports.has(atlas.storeName({}))?{port:ports.get(atlas.storeName({}))}:{})});
  return wrapped;
 }});
 const storage=memoryStorage();
 // 손님: 새 길 생활 코치(판 겉)로 첫 레슨의 문항을 푼다 — 짧은 진단 · 짧은 연습은 하지 않는다
 const guest=createAtlasNext({owner:'guest',storage,load,health:recorder()});
 const surface=createLifeNext({coach:()=>guest.lifeCoach(),watch:(made,fn)=>guest.retired(made,fn)});
 const lesson=LESSONS[0];
 for(const question of lesson.questions){
  const slot=lessonSlot('attempt-1',question.id);
  surface.shown(slot,lifeItem({lesson,question}));time.advance(8_000);
  surface.answer(slot,{correct:true,choiceId:question.answerId,correctId:question.answerId});time.advance(8_000);
 }
 await until(()=>surface.metrics().answered===lesson.questions.length&&surface.metrics().queued===0);
 const firstTries=async()=>(await portOf(atlas.storeName({})).read()).filter(row=>row.value?.kind==='event'&&row.value.event.type==='practice.attempted').length;
 await until(async()=>await firstTries()===lesson.questions.length);
 surface.dispose();guest.dispose();
 const asked=async()=>{
  const next=createAtlasNext({owner:A_ID,storage,trail:rehearsalTrail({fetcher}),load,health:recorder()});
  try{
   const found=await next.guestMove({watermarks:{others:0,all:0},pick:events=>events});
   found.close();
   return {attempts:found.attempts,events:found.events,life:found.life};
  }finally{next.dispose();}
 };
 const lifeOnly=await asked();
 assert.equal(lifeOnly.attempts,0,'짧은 진단 · 연습의 답은 없다');
 assert.deepEqual(lifeOnly.life,{attempts:lesson.questions.length,events:lifeOnly.events},'생활 레슨의 답 · 사건은 모두 생활 몫');
 // 손님이 짧은 연습 둘을 더 한다 — 그 답만 짧은 진단 · 연습 몫이고 생활 몫은 그대로
 const again=createAtlasNext({owner:'guest',storage,load,health:recorder()});
 const coach=await again.practiceCoach(READING);
 const session=createPracticeNextSession({plays:{allowedPlays,nextPlay},coach,pool:READING,length:2});
 while(session.next()){if(!session.current.heard)session.delivery('completed');session.answer(session.current.item.correctId);time.advance(30_000);}
 await session.settled();
 again.dispose();
 const mixed=await asked();
 assert.equal(mixed.attempts,2,'짧은 연습의 첫 답만');
 assert.deepEqual(mixed.life,lifeOnly.life,'생활 몫은 그대로');
 assert.ok(mixed.events>lifeOnly.events,'옮길 사건 전체는 둘을 합친다');
});

test('옮기기 물음 — 생활 몫은 판 번호(set.world-life.…) · 판 결정(world-life.set)에서 부모를 따라 가리고, 남은 옛 꼴은 세지 않는다(Fable 5.2 합친 끝 판 넘친 #8)',async()=>{
 const legacy=[{id:'ld1',type:'decision.made',experienceId:'world-life'},{id:'lp1',type:'practice.presented',decisionId:'ld1'},{id:'la1',type:'practice.attempted',presentationId:'lp1',attemptNo:1}];
 const current=[
  {id:'c1',type:'practice.presented',setId:'set.world-life.1.t.1'},{id:'c2',type:'practice.attempted',presentationId:'c1',attemptNo:1},
  {id:'c3',type:'practice.helped',presentationId:'c1'},{id:'c4',type:'record.excluded',targetId:'c2'},
  {id:'c5',type:'decision.made',experienceId:'world-life.set',setId:'set.world-life.1.t.1'},{id:'c6',type:'experience.completed',decisionId:'c5',experienceId:'world-life.set'},
  {id:'c7',type:'practice.presented',setId:'set.world-practice.2.t.1'},{id:'c8',type:'practice.attempted',presentationId:'c7',attemptNo:1},
  {id:'c9',type:'practice.attempted',presentationId:'c7',attemptNo:2},{id:'c10',type:'unit.stated',unit:'u-1',say:'known'},
 ];
 const aside={plan:async()=>({legacy,current,until:9,touches:new Map()}),move:async()=>({ok:true}),keep:async()=>1,note:async()=>true,close(){}};
 const {load}=fakeLoader(()=>fakeCoach({guestRecords:async()=>aside}));
 const next=createAtlasNext({owner:'acct-life8',storage:memoryStorage(),trail:accountLine().trail,load,health:recorder()});
 try{
  const found=await next.guestMove({watermarks:{}});
  assert.deepEqual(found.life,{attempts:1,events:6},'생활 몫 — 판 사건 여섯(도움 · 제외 · 판 결정 · 마침 포함)');
  assert.equal(found.attempts,1,'짧은 진단 · 연습의 첫 답만(둘째 시도는 세지 않는다)');
  assert.equal(found.events,10,'옮길 사건은 모두');
  found.close();
 }finally{next.dispose();}
});

test('예상 급수의 근거 읽기(firstAnswersOf — 4-4d §21-23의 2) — 돌아보기 읽기와 같은 규칙: 오프라인으로 연 올리는 길도 다시 닿으면 표지의 판 나르개로 묻고, 다시 읽은 나르개에 읽기가 없으면 그 실패, 읽기가 없는 나르개면 null',async()=>{
 const query={game:'world-mock',days:90};
 const storage=memoryStorage([[NEXT_MARK+'acct-fa1',JSON.stringify({went:true,path:'upload',revision:5})]]);
 const line=accountLine({revision:5,firstAnswers:async(asked,at)=>({ok:true,complete:true,asked,at})});const real=line.trail;let down=true;
 line.trail=async()=>{if(down)throw Object.assign(Error('NETWORK'),{code:'NETWORK',retryable:true});return real();};
 const {opened,load}=fakeLoader(()=>fakeCoach({synced:{ok:false,kind:'offline',code:'NETWORK'}}));
 const next=createAtlasNext({owner:'acct-fa1',storage,trail:()=>line.trail(),load,health:recorder()});
 const coach=await next.practiceCoach(POOL);
 assert.equal(coach.options,opened[0].options);
 const reader=next.firstAnswersOf(coach);
 assert.ok(reader,'오프라인으로 연 올리는 길에도 근거 읽기를 준다');
 assert.equal(reader.revision,5,'표지의 판으로');
 await assert.rejects(reader.ask(query),{code:'NETWORK'});
 down=false;
 assert.deepEqual(await reader.ask(query),{ok:true,complete:true,asked:query,at:5},'다시 닿으면 표지의 판 나르개로 묻는다(물은 값 그대로)');
 assert.deepEqual(line.firsts,[{at:5,query}]);
 assert.equal(next.firstAnswersOf({}),null,'이 입구가 연 코치가 아니면 null');
 next.dispose();
 assert.equal(next.firstAnswersOf(coach),null,'닫은 입구는 null');
 const s2=memoryStorage([[NEXT_MARK+'acct-fa1b',JSON.stringify({went:true,path:'upload',revision:5})]]);
 const l2=accountLine({revision:5});let off2=true;
 const n2=createAtlasNext({owner:'acct-fa1b',storage:s2,trail:async()=>{if(off2)throw fail(0,'NETWORK',{retryable:true});return l2.trail();},load:fakeLoader().load,health:recorder()});
 const c2=await n2.practiceCoach(POOL);
 off2=false;
 await assert.rejects(n2.firstAnswersOf(c2).ask(query),{code:'FIRST_ANSWERS_UNAVAILABLE'});
 n2.dispose();
 const l3=accountLine({revision:3,firstAnswers:async(asked,at)=>({asked,at})});
 const n3=createAtlasNext({owner:'acct-fa1c',storage:memoryStorage(),trail:()=>l3.trail(),load:fakeLoader().load,health:recorder()});
 assert.deepEqual(await n3.firstAnswersOf(await n3.practiceCoach(POOL)).ask(query),{asked:query,at:3});
 n3.dispose();
 const l4=accountLine({revision:3});
 const n4=createAtlasNext({owner:'acct-fa1d',storage:memoryStorage(),trail:()=>l4.trail(),load:fakeLoader().load,health:recorder()});
 assert.equal(n4.firstAnswersOf(await n4.practiceCoach(POOL)),null,'읽기가 없는 나르개면 null');
 n4.dispose();
 // 손님 — 근거는 코치가 센다
 const n5=createAtlasNext({owner:'guest',storage:memoryStorage(),trail:()=>l3.trail(),load:fakeLoader().load,health:recorder()});
 assert.equal(n5.firstAnswersOf(await n5.practiceCoach(POOL)),null,'손님은 null');
 n5.dispose();
});

// ── 처음 로그인한 계정의 옮기기 물음 · 같은 판의 길 바꾸기(5-3 전 고침 E1 · GE1 · GE2) ─────────────────────────────
// 기기의 IndexedDB 목록(indexedDB.databases)을 흉내 낸다 — 옮기기 물음은 새 길 손님 저장소가 있는지만 본다.
async function withDatabases(names,work){
 const was=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');
 Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:{databases:async()=>names().map(name=>({name}))}});
 try{return await work();}finally{if(was)Object.defineProperty(globalThis,'indexedDB',was);else delete globalThis.indexedDB;}
}

test('옮기기 물음 한 바퀴 — 손님이 새 길에서 답 셋 → 이 기기에서 처음 로그인(첫 받기 0.3초 늦음) → 물음에 「짧은 진단·연습 · 답 3개」가 선다(5-3 전 고침 E1 · GE1)',{timeout:60_000},async()=>{
 const {createDeviceRecordsOffer}=await import('../device-records.mjs');
 const B_ID='66666666-6666-4666-8666-666666666666';
 let now=Date.UTC(2026,10,25,1,0,0);
 const time={now:()=>now,advance:ms=>{now+=ms;}};
 const index=atlas.openMap({index:MAP_DATA.index}).foldIndex;
 const server=createRehearsalTrail({atlas,index,now:time.now,warn:()=>{}});
 let late=null; // 첫 받기(trail GET)만 늦춘다
 const fetcher=async(url,init={})=>{
  const u=new URL(url,'http://local'),path=u.pathname.replace('/api/world/rehearsal/',''),method=init.method??'GET';
  if(path==='trail'&&method==='GET'&&late)await late;
  const reply=await server.handle({account:{id:B_ID},path,method,query:u.searchParams,body:init.body?Buffer.from(init.body):undefined,headers:new Headers(init.headers)});
  return {ok:reply.status<400,status:reply.status,json:async()=>reply.body};
 };
 const ports=new Map(),portOf=key=>{if(!ports.has(key))ports.set(key,atlas.memoryPort());return ports.get(key);};
 const keyOf=host=>host.key??(host.guest?atlas.storeName({}):atlas.storeName({account:host.account,revision:host.revision}));
 const load=async()=>({SynkAtlas:{load:async()=>atlas},coach:options=>{
  const made=atlas.createCoach({...options,mapData:MAP_DATA,dayOffset:540,host:{...options.host,port:portOf(keyOf(options.host)),now:time.now}});
  const wrapped=Object.fromEntries(Object.entries(made).map(([name,value])=>[name,typeof value==='function'?value.bind(made):value]));
  wrapped.guestRecords=opts=>made.guestRecords({...opts,...(ports.has(atlas.storeName({}))?{port:ports.get(atlas.storeName({}))}:{})});
  return wrapped;
 }});
 const storage=memoryStorage();
 await withDatabases(()=>[...ports.keys()],async()=>{
  const guest=createAtlasNext({owner:'guest',storage,load,health:recorder()});
  const session=createPracticeNextSession({plays:{allowedPlays,nextPlay},coach:await guest.practiceCoach(READING),pool:READING,length:3});
  while(session.next()){if(!session.current.heard)session.delivery('completed');session.answer(session.current.item.correctId);time.advance(30_000);}
  assert.equal((await session.settled()).length,3);
  guest.dispose();
  late=new Promise(resolve=>setTimeout(resolve,300));
  const next=createAtlasNext({owner:B_ID,storage,trail:rehearsalTrail({fetcher}),load,health:recorder()});
  let html=null;
  const offer=createDeviceRecordsOffer({storage,learningStatus:()=>({accountKey:B_ID,revision:1}),present:view=>{html=view.html;},close(){},now:time.now,defer:fn=>fn(),toast(){},accountOwner:()=>B_ID});
  const asked=offer.offer({owner:B_ID,generation:1},{atlas:input=>next.guestMove(input)});
  await until(()=>html,6000);
  late=null;
  assert.ok(html.includes('짧은 진단·연습 · 답 3개'),`물음: ${html}`);
  await offer.choose('keep',{owner:B_ID});
  await asked;
  next.dispose();
 });
});

test('같은 판에서 쓰기 문이 열려 기기 길이 올리는 길이 되면 요약을 받기 전에는 표지가 기기 길 그대로다 — 오프라인 재개는 그 판의 기기 저장소를 열고, 요약을 받으면 올리는 길로 옮긴다(5-3 전 고침 GE2)',async()=>{
 const owner='acct-ge2';
 const storage=memoryStorage([[NEXT_MARK+owner,JSON.stringify({went:true,path:'device',revision:1})]]);
 let online=true;
 const line=accountLine();
 const trail=async()=>{if(!online)throw fail(0,'NETWORK',{retryable:true});return line.trail();};
 let base=false,heard=null;
 const {load}=fakeLoader(()=>({...fakeCoach(),summary:()=>({storage:{base}}),watch:listener=>{heard=listener;return ()=>{heard=null;};}}));
 const a=createAtlasNext({owner,storage,trail,load,health:recorder()});
 const coach=await a.practiceCoach(POOL);
 assert.equal(typeof coach?.options.host.transport?.get,'function','새 길에 간 적이 있어 요약 없이도 올리는 길(B4)');
 assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1},'요약을 받기 전에는 같은 판의 길을 바꾸지 않는다');
 online=false;
 const b=createAtlasNext({owner,storage,trail,load,health:recorder()});
 assert.equal((await b.practiceCoach(POOL))?.options.host.key,atlas.storeName({account:owner,revision:1,local:true}),'오프라인 재개는 그 판의 기기 저장소');
 b.dispose();
 base=true;
 heard?.({kind:'receive'});
 assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:1},'요약을 받으면 올리는 길로 옮긴다');
 a.dispose();
});

test('판이 오른 기기 길 표지(판 1 → 계정 판 2)는 요약이 없어도 곧 올리는 길 판 2로 옮긴다(5-3 전 고침 GE2의 지킴 · B4)',async()=>{
 const owner='acct-b4';
 const storage=memoryStorage([[NEXT_MARK+owner,JSON.stringify({went:true,path:'device',revision:1})]]);
 const next=createAtlasNext({owner,storage,trail:accountLine({revision:2}).trail,load:fakeLoader().load,health:recorder()});
 assert.ok(await next.practiceCoach(POOL));
 assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:2});
 next.dispose();
});

// ── 계정 보기와 문(설계 검토 물음 1 · 5 — 5-3 ② 일곱째 다시 짓기) ──────────────────────────────────────────
// 보기(createAccountView)는 I/O 없는 덩이라 도착 차례를 모두 돌린다(전수). 입구 장면 표는 5-3 ② 검수 사슬의 P1 열둘을 지적표의 재현 차례대로
// 한 줄씩 돌고(장면이 둘인 셋은 두 줄), 설계 검토가 더한 장면과 받아들인 한계의 세 조건을 잇는다. 무작위 시험은 잡아 둔 약속과 씨앗을 고정한
// 난수로 동작을 섞고, 기다림 감싸개 시험은 범위 안의 맨 await 수를 센다.

// 떠남(D)은 차례대로, 도착(A)은 제 떠남 뒤 아무 때나 — 짝이 n개면 (2n-1)!!가지다.
function* arrivalOrders(n){
 function* walk(sent,open,seq){
  if(sent===n&&!open.length){yield seq;return;}
  if(sent<n)yield* walk(sent+1,[...open,sent],[...seq,['D',sent]]);
  for(const i of open)yield* walk(sent,open.filter(j=>j!==i),[...seq,['A',i]]);
 }
 yield* walk(0,[],[]);
}
function* choices(options,n){if(!n){yield [];return;}for(const head of options)for(const rest of choices(options,n-1))yield [head,...rest];}
const viewLine=revision=>({learning:{enabled:true,revision},learningSync:true,transport:()=>({})});
const BAD_LINES=[{learning:{enabled:true,revision:0},transport:()=>({})},{learning:{enabled:true,revision:2}},{learning:null}];

// 참조 모형은 보기의 차례 수 대신 차례열의 자리로 센다 — 거절은 그 도착 자리, 푸는 줄은 그 읽기가 떠난 자리가 거절의 도착 자리보다 뒤일 때다.
test('계정 보기 전수 — 읽기 넷까지 × 답 다섯(판 1 줄 · 판 2 줄 · 거절 · 망 오류 · 꼴 틀린 줄) × 마지막 비우기 답 하나의 도착 순열 모두: 거절 뒤에는 그 뒤에 떠난 읽기가 꼴 맞는 줄을 받을 때까지 표지로 열지 않고, 가장 새 판은 본 판의 최댓값이며 내려가지 않는다(설계 검토 물음 5의 1)',()=>{
 const ANSWERS=['line1','line2','refuse','net','bad'];
 let runs=0;
 for(let n=1;n<=4;n+=1){
  const orders=[...arrivalOrders(n)];
  for(const answers of choices(ANSWERS,n))for(const order of orders)for(let at=-1;at<=order.length;at+=1){
   runs+=1;
   const view=createAccountView(),ticket=[],departedAt=[];
   const events=at<0?order:[...order.slice(0,at),['N',-1],...order.slice(at)];
   let refusedAt=-1,open=true,newest=0,last=0;
   const check=(ok,what,k)=>{if(!ok)assert.fail(`${what} — ${events.slice(0,k+1).map(([kind,i])=>kind==='N'?'비우기 답(판 3)':kind==='D'?`떠남${i}`:`도착${i}:${answers[i]}`).join(' → ')}`);};
   for(let k=0;k<events.length;k+=1){
    const [kind,i]=events[k];
    if(kind==='D'){ticket[i]=view.depart();departedAt[i]=k;}
    else if(kind==='N'){view.notice({revision:3});newest=Math.max(newest,3);}
    else if(answers[i]==='refuse'){view.refuse();refusedAt=k;open=false;}
    else if(answers[i]==='bad')check(view.line(ticket[i],BAD_LINES[i%BAD_LINES.length])===false,'꼴 틀린 줄은 세지 않는다',k);
    else if(answers[i]!=='net'){
     const revision=answers[i]==='line1'?1:2;
     view.line(ticket[i],viewLine(revision));newest=Math.max(newest,revision);
     if(refusedAt>=0&&departedAt[i]>refusedAt)open=true;
    }
    check(view.refused()===!open,'거절이 선 동안',k);
    check(view.keepable({path:'upload',revision:Math.max(newest,1)})===open,'표지로 열기',k);
    if(newest>1)check(view.keepable({path:'upload',revision:newest-1})===false,'가장 새 판보다 앞선 표지는 열지 않는다',k);
    check(view.newest()===newest,'가장 새 판은 본 판의 최댓값',k);
    check(view.newest()>=last,'가장 새 판은 내려가지 않는다',k);last=view.newest();
   }
  }
 }
 assert.equal(runs,20+450+15000+656250,'모든 도착 순열을 돌았다');
});

test('계정 보기 — 물린 판 · 길은 그 표지만 막고, 이 기기가 본 판(floor)보다 앞선 표지도 막는다 · 못 읽은 판 표시는 그 세대만 지운다(설계 검토 F2 · F3)',()=>{
 const view=createAccountView();
 assert.equal(view.notice({fence:{path:'upload',revision:1}}),false,'물린 판만 알리면 가장 새 판은 그대로');
 assert.equal(view.keepable({path:'upload',revision:1}),false);
 assert.equal(view.keepable({path:'device',revision:1}),true,'물린 것은 그 길 · 판뿐');
 assert.equal(view.fenced('upload',1),true);
 assert.equal(view.keepable({path:'device',revision:1},2),false,'이 기기가 본 판(2)보다 앞선 표지는 열지 않는다');
 assert.equal(view.keepable({path:'device',revision:2},2),true);
 assert.equal(view.notice({revision:2.5}),false,'정수가 아닌 판은 세지 않는다');assert.equal(view.newest(),0);
 // 「못 읽음」 표시의 때는 문서 안 차례다(설계 주인 11-30 23시 10분 6-4). 두 차례를 모두 알고 지우는 읽기가 더 늦게 떠났을 때만 지운다.
 view.markUnsure(3,10);view.clearUnsure(2,11);assert.equal(view.unsure(),3,'다른 세대는 지우지 않는다');
 view.clearUnsure(3,10);assert.equal(view.unsure(),3,'같은 차례에 떠난 읽기는 지우지 않는다');
 view.clearUnsure(3);assert.equal(view.unsure(),3,'지우는 읽기의 차례를 모르면 지우지 않는다(k 검수 L1074)');
 view.clearUnsure(3,11);assert.equal(view.unsure(),null,'더 늦게 떠난 읽기가 지운다');
 view.markUnsure(4);view.clearUnsure(4,99);assert.equal(view.unsure(),4,'세운 읽기의 차례를 모르면 지우지 않는다 — 다음 연습이 한 번 더 읽을 뿐이다');
 const zero=createAccountView();zero.markUnsure(1,0);zero.clearUnsure(1,0);assert.equal(zero.unsure(),1,'차례 0도 적는다(k 검수 L1066)');
 zero.clearUnsure(1,1);assert.equal(zero.unsure(),null);
 // 같은 세대에 차례를 아는 표시와 모르는 표시가 섞이면 지우지 않는다(l 검수 아르곤 O1 · GPT GO2).
 const mixed=createAccountView();mixed.markUnsure(1,2);mixed.markUnsure(1);mixed.clearUnsure(1,3);assert.equal(mixed.unsure(),1,'차례를 아는 표시 뒤의 차례 모르는 표시를 앞 차례로 지우지 않는다');
 const blind=createAccountView();blind.markUnsure(1);blind.markUnsure(1,1);blind.clearUnsure(1,2);assert.equal(blind.unsure(),1,'차례 모르는 표시 뒤에 닿은 앞선 실패의 차례로 지우지 않는다');
 blind.markUnsure(2,5);blind.clearUnsure(2,6);assert.equal(blind.unsure(),null,'새 세대는 처음부터 센다');
 // 길 · 판이 없는 빈 표지는 열지 않는다(k 검수 L1084).
 assert.equal(createAccountView().keepable({went:true,path:null,revision:null}),false);
 assert.equal(createAccountView().keepable({went:true,path:'upload',revision:0}),false,'판 0은 표지가 아니다');
});

// ── 입구 장면 표(설계 검토 물음 5의 2) ──────────────────────────────────────────
const NET=()=>fail(0,'NETWORK',{retryable:true});
const AUTH=()=>fail(401,'AUTH_REQUIRED',{retryable:true});
const CHANGED=()=>fail(undefined,'ACCOUNT_CHANGED',{retryable:true});
const UNAVAILABLE=()=>fail(403,'ACCOUNT_UNAVAILABLE',{retryable:false});
const markAt=(owner,path,revision)=>[NEXT_MARK+owner,JSON.stringify({went:true,path,revision})];
// 올리는 길 코치인지 본다 — 코치를 냈는지부터 본다. 「?.」로 읽은 손님 칸만 undefined와 견주면 코치가 null이어도 지나갔다(j 검수 아르곤 D-3).
const uploadCoach=(coach,message)=>{
 assert.ok(coach,`${message} — 코치를 냈다`);
 assert.equal(coach.options.host.guest,undefined,message);
 assert.equal(typeof coach.options.host.transport?.get,'function',`${message} — 올리는 길 나르개를 받았다`);
 return coach;
};
function gate(){let resolve,reject;const promise=new Promise((ok,no)=>{resolve=ok;reject=no;});return {promise,resolve,reject};}
async function settle(rounds=12){for(let i=0;i<rounds;i+=1)await new Promise(resolve=>setImmediate(resolve));}
// 마지막 비우기 읽기의 답 — revision은 읽은 때의 계정 판, cleared는 마지막 비우기가 올린 판(없으면 비운 이력 없음).
const lastClearAnswer=(revision,cleared=revision)=>async()=>({ok:true,revision,lastClear:cleared?{revision:cleared,at:Date.now()-60_000}:null,serverTime:Date.now()});
// 장면의 계정 길 — 읽기마다 script의 앞 답을 쓴다(마지막 답은 남겨 이어 쓴다). 'line'은 line(accountLine)의 그때 값에 extra를 얹은 줄, 'hold'는
// 그 읽기를 붙든다(release로 놓으면 그때의 답을 준다), Error는 그 실패, 그 밖의 값은 그대로 줄이다.
function scriptedTrail(line,script=['line'],extra={}){
 const state={script,held:[],reads:0};
 const answer=async step=>{if(step==='line')return {...await line.trail(),...extra};if(step instanceof Error)throw step;return step;};
 state.trail=()=>{
  state.reads+=1;
  const step=state.script.length>1?state.script.shift():state.script[0];
  if(step!=='hold')return answer(step);
  const held=gate();state.held.push(held);return held.promise;
 };
 state.release=(step='line')=>{const held=state.held.shift();answer(step).then(held.resolve,held.reject);};
 return state;
}
async function withListing(list,work){
 const was=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');
 Object.defineProperty(globalThis,'indexedDB',{configurable:true,writable:true,value:{databases:list}});
 try{return await work();}finally{if(was)Object.defineProperty(globalThis,'indexedDB',was);else delete globalThis.indexedDB;}
}

// 같은 판에서 올리는 길이 닫힌 것을 보는 세 자리(설계 주인 11-30 조건 1 — 세 자리를 같은 틀로 돌린다). 판 5의 올리는 길로 연 뒤 서버가 쓰기 문만
// 닫는다(판은 그대로). 그 자리가 계정을 다시 읽어 닫힘을 보면 셋 모두 같은 울타리를 넣고 무른다 — 그 뒤 다음 연습의 계정
// 읽기가 망 오류여도 표지의 판 5 올리는 길을 다시 열지 않는다(그 답이 방금 확인한 기기 길의 저장소에 들지 않았다 — 여덟째 검수 GE2).
// unread: 그 자리는 표지로 연(미확인) 판에서만 돈다 · see: 그 자리가 계정을 다시 읽게 한다(a 코치 · next 입구).
const CLOSED_UPLOAD_SITES=[
 ['셸 알림의 다시 읽기(recheckLine — 여덟째 검수 GE2)',{unread:false,see:async({a})=>{a.options.host.onAccount({kind:'writes',code:'WRITES_DISABLED',status:403});}}],
 ['표지로 연 나르개(unreadTransport)',{unread:true,see:async({a})=>{await assert.rejects(a.options.host.transport.get(null),error=>error.code==='PLAN_CHANGED');}}],
 ['표지로 연 판의 다시 보기(lookAgain)',{unread:true,see:async({next})=>{assert.equal(await next.practiceCoach(POOL),null);}}],
];
async function closedUploadAt(index,{unread,see}){
 const owner=`acct-sc-i-a${index}`,storage=memoryStorage(unread?[markAt(owner,'upload',5)]:[]),line=accountLine({revision:5});
 const t=scriptedTrail(line,[unread?NET():'line']);
 const {opened,load}=fakeLoader(()=>fakeCoach({base:true}));
 const next=createAtlasNext({owner,storage,trail:t.trail,load,health:recorder()});
 try{
  const a=await next.practiceCoach(POOL);
  uploadCoach(a,unread?'망 오류 — 표지의 판 5 올리는 길로 연다(미확인)':'판 5의 올리는 길');
  line.learningSync=false;t.script=['line',NET()]; // 서버가 쓰기 문만 닫았다(판은 그대로) — 그 자리의 다시 읽기는 닿고, 그 뒤 읽기는 망 오류다
  await see({a,next});
  await until(()=>a.disposed===1,2000);
  assert.equal(await next.practiceCoach(POOL),null,'표지의 판 5 올리는 길을 다시 열지 않는다 — 그 답이 기기 길의 저장소에 들지 않는다');
  assert.equal(opened.length,1);
 }finally{next.dispose();}
}

const SCENES=[
 ['c-B1 — 다시 읽어 볼 판(기기 길 · 표지로 연 미확인 판 · 알림 뒤 못 읽은 판)을 다시 읽다 인증 실패가 나면 그 판을 그대로 주지 않고 연 코치를 닫는다',async()=>{
  for(const kind of ['device','unread','unsure']){
   const owner=`acct-sc-b1-${kind}`,storage=memoryStorage(kind==='unread'?[markAt(owner,'upload',5)]:[]);
   const t=scriptedTrail(accountLine({revision:5,enabled:kind!=='device'}),[kind==='unread'?NET():'line']);
   const next=createAtlasNext({owner,storage,trail:t.trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder()});
   try{
    const a=await next.practiceCoach(POOL);assert.ok(a,`${kind} — 판을 연다`);
    if(kind==='unsure'){
     t.script=[NET()];a.options.host.onAccount({kind:'other',code:'CONTRACT_UNSUPPORTED',status:426});
     await settle();assert.equal(a.disposed,0,'알림 뒤 다시 확인의 일시 실패는 코치를 둔다');
    }
    t.script=[AUTH()];
    assert.equal(await next.practiceCoach(POOL),null,`${kind} — 다시 읽기의 인증 실패 뒤 그 판을 주지 않는다`);
    await settle();assert.equal(a.disposed,1,`${kind} — 거절이 연 코치를 무른다`);
   }finally{next.dispose();}
  }
 }],
 ['d-GA1 — 표지로 연 판을 다시 읽어 거절(인증 실패 · 주인 바뀜)을 받은 뒤 다음 읽기가 망 오류여도 같은 계정의 표지 판을 다시 열지 않는다',async()=>{
  for(const refusal of [AUTH(),CHANGED()]){
   const owner='acct-sc-ga1d',storage=memoryStorage([markAt(owner,'upload',5)]);
   const t=scriptedTrail(accountLine({revision:5}),[NET()]),{opened,load}=fakeLoader(),health=recorder();
   const next=createAtlasNext({owner,storage,trail:t.trail,load,health});
   try{
    assert.ok(await next.practiceCoach(POOL),'오프라인이면 표지의 판 5로 연다');
    t.script=[refusal,NET()];
    assert.equal(await next.practiceCoach(POOL),null,`${refusal.code} 뒤 망 오류 — 표지 판을 다시 열지 않는다`);
    assert.equal(await next.practiceCoach(POOL),null,'다음 연습도 망 오류면 못 연다');
    assert.equal(opened.length,1,'표지 판으로 코치를 다시 열지 않았다');
    // 표지로 열기가 막는다 — 열고 나서 그물이 무르기를 되풀이하면 판이 거듭 바뀐 것(PATH_CHANGING)으로 끝나 이번 까닭(망 오류)을 잃는다.
    const codes=health.notes.map(([,outcome])=>outcome.code);
    assert.ok(codes.includes('PATH_NETWORK'),'이번은 망 오류로 못 연다');assert.ok(!codes.includes('PATH_CHANGING'));
   }finally{next.dispose();}
  }
 }],
 ['d-GA2 — 옮기기 물음이 손님 저장소 목록을 묻는 사이 판을 다시 정하면 「못 셈」이다 — 0건으로 정하지 않는다',async()=>{
  const held=gate();let asked=0;
  await withListing(async()=>{asked+=1;await held.promise;return [];},async()=>{
   const next=createAtlasNext({owner:'acct-sc-ga2d',storage:memoryStorage(),trail:accountLine().trail,load:fakeLoader().load,health:recorder()});
   try{
    const moving=next.guestMove({watermarks:{}});
    await until(()=>asked>0);next.redecide();held.resolve();
    assert.deepEqual(await moving,{failed:true});
   }finally{next.dispose();}
  });
 }],
 ['e-B1 · GA1 — 표지로 연 판의 나르개가 거절을 받으면 그 코치를 닫고, 다음 연습의 다시 읽기가 망 오류여도 같은 코치를 다시 주지 않는다',async()=>{
  for(const refusal of [UNAVAILABLE(),AUTH()]){
   const owner='acct-sc-b1e',storage=memoryStorage([markAt(owner,'upload',5)]);
   const t=scriptedTrail(accountLine({revision:5}),[NET()]);
   const next=createAtlasNext({owner,storage,trail:t.trail,load:fakeLoader().load,health:recorder()});
   try{
    const a=await next.practiceCoach(POOL);assert.ok(a);
    t.script=[refusal,NET()];
    await assert.rejects(a.options.host.transport.get(null),{code:refusal.code},'나르개의 계정 읽기가 거절을 받는다');
    await settle();assert.equal(a.disposed,1,`${refusal.code} — 그 판의 코치를 무른다`);
    assert.equal(await next.practiceCoach(POOL),null,'다시 읽기가 망 오류여도 그 판을 다시 주지 않는다');
   }finally{next.dispose();}
  }
 }],
 ['f-GA1 ① — 거절보다 먼저 떠난 홈의 다시 읽기가 늦게 성공해도 거절을 풀지 않는다: 그 홈 · 다음 연습이 망 오류면 표지 판을 열지 않는다',async()=>{
  const owner='acct-sc-ga1a',storage=memoryStorage([markAt(owner,'upload',5)]);
  const t=scriptedTrail(accountLine({revision:5}),[NET()]),{opened,load}=fakeLoader();
  const next=createAtlasNext({owner,storage,trail:t.trail,load,health:recorder()});
  try{
   const a=await next.practiceCoach(POOL);assert.ok(a,'오프라인이면 표지의 판으로 연다(미확인)');
   t.script=['hold',UNAVAILABLE(),NET()];
   const home=next.homeCoach(POOL); // 홈의 다시 읽기를 붙든다 — 거절보다 먼저 떠났다
   await until(()=>t.held.length===1);
   await assert.rejects(a.options.host.transport.get(null),{code:'ACCOUNT_UNAVAILABLE'},'연습 코치의 계정 읽기가 거절을 받는다');
   await settle();assert.equal(a.disposed,1,'거절이 연 코치를 무른다');
   t.release('line'); // 거절보다 먼저 떠난 읽기의 성공이 늦게 온다
   assert.equal(await home,null,'거절이 서 있다 — 다시 정하는 읽기의 망 오류에 표지 판을 열지 않는다');
   assert.equal(await next.practiceCoach(POOL),null,'다음 연습도 계정을 다시 읽고, 망 오류면 못 연다');
   assert.equal(opened.length,1);
  }finally{next.dispose();}
 }],
 ['f-GA1 ② — 홈 코치가 준비되는 사이 거절이 오면 앞 판의 홈 코치를 주지 않는다',async()=>{
  const owner='acct-sc-ga1b',storage=memoryStorage([markAt(owner,'upload',5)]);
  const t=scriptedTrail(accountLine({revision:5}),[NET()]),ready=gate();let made=0;
  const {opened,load}=fakeLoader(()=>fakeCoach({ready:++made===2?ready.promise:Promise.resolve()}));
  const next=createAtlasNext({owner,storage,trail:t.trail,load,health:recorder()});
  try{
   const a=await next.practiceCoach(POOL);assert.ok(a);
   const home=next.homeCoach(POOL);
   await until(()=>opened.length===2); // 홈 코치가 준비되는 중이다
   t.script=[UNAVAILABLE(),NET()];
   await assert.rejects(a.options.host.transport.get(null),{code:'ACCOUNT_UNAVAILABLE'});
   ready.resolve();
   assert.equal(await home,null,'거절 뒤에 준비된 앞 판의 홈 코치를 주지 않는다');
   await settle();assert.equal(a.disposed,1);assert.equal(opened[1].disposed,1,'준비되던 홈 코치도 닫는다');
  }finally{next.dispose();}
 }],
 ['f-C1 ① — 다른 기기에서 비워 판이 오른 계정의 판 견줌(본인 값 옮기기 뒤 계정 읽기)이 거절을 받으면 거절된 계정의 올리는 길 코치를 주지 않는다',async()=>{
  const owner='acct-sc-c1a',storage=memoryStorage([markAt(owner,'upload',1)]);
  const t=scriptedTrail(accountLine({revision:2}),['line',AUTH()],{lastClear:lastClearAnswer(2)});
  const {opened,load}=fakeLoader();
  const next=createAtlasNext({owner,storage,trail:t.trail,load,health:recorder()});
  try{
   assert.equal(await next.practiceCoach(POOL),null,'판 견줌의 계정 읽기가 거절 — 이번은 못 연다');
   assert.equal(opened.length,0,'거절된 계정의 코치를 열지 않았다');
  }finally{next.dispose();}
 }],
 ['f-C1 ② — 판 견줌의 마지막 비우기 읽기가 일시 실패한 뒤, 비우기 실패의 맞추기(본인 값 옮기기 뒤 계정 읽기)가 거절을 받으면 연 코치를 닫는다',async()=>{
  const owner='acct-sc-c1b',storage=memoryStorage([markAt(owner,'upload',2)]);let down=true,refuse=false,lastReads=0,sent=0,resets=0;
  // 마지막 비우기의 첫 읽기는 비우기의 판 정하기가 다시 건 판 견줌이다(판 2 — 그대로 받는다). 비우기 실패 뒤의 읽기는 판 3으로 비워진 것을 보고 맞추기를
  // 한다 — 거절은 그 뒤의 계정 읽기부터다. 앞의 계정 읽기에 거절을 주면 비우기 전에 코치를 닫아도 단언 셋이 섰다(m 검수 GPT GD2).
  const lastClear=async()=>{if(down)throw NET();lastReads+=1;if(lastReads>=2)refuse=true;return lastClearAnswer(lastReads>=2?3:2)();};
  // 서버 비우기 요청은 닿지 못한다(결과 모름) — 엔진 reset처럼 받은 clear(입구의 서버 비우기를 보내는 문)로 보낸다(A 전 묶음 ③).
  const transport=()=>({get:async()=>({summary:null,serverTime:0}),post:async()=>({accepted:[],clamped:[],summary:null,serverTime:0}),clear:async()=>{sent+=1;throw NET();}});
  const t=scriptedTrail(accountLine({revision:2}),['line'],{lastClear,transport});
  const trail=()=>(refuse?Promise.reject(AUTH()):t.trail());
  const reset=async given=>{if(given?.settle)return {ok:true,path:'upload',settled:given.settle,guest:{ok:true,dropped:0,legacy:'none'}};resets+=1;try{await given.clear();}catch(error){return {ok:false,path:'upload',step:'clear',code:error?.code??'CLEAR_FAILED',known:error?.code!=='NETWORK'};}return {ok:false,path:'upload',step:'clear',code:'UNEXPECTED',known:true};};
  const {load}=fakeLoader(()=>Object.assign(fakeCoach({base:true}),{reset}));
  const next=createAtlasNext({owner,storage,trail,load,health:recorder()});
  try{
   const a=await next.practiceCoach(POOL);assert.ok(a,'마지막 비우기를 못 읽어도 연다');
   down=false;
   const done=await next.clearPractice();
   assert.equal(done.ok,false,'비웠다고 하지 않는다');
   assert.deepEqual([resets,sent,lastReads],[1,1,2],'엔진 reset이 문으로 서버 비우기를 한 번 보냈고, 결과를 모르는 실패 뒤 마지막 비우기를 읽었다');
   await settle();assert.equal(a.disposed,1,'맞추기의 계정 읽기가 받은 거절이 연 코치를 무른다');
   assert.equal(await next.practiceCoach(POOL),null,'다음 연습은 계정을 다시 읽어 거절을 본다');
  }finally{next.dispose();}
 }],
 ['f-GC1 — 비우기 뒤 맞추기의 계정 읽기가 주인 바뀜(ACCOUNT_CHANGED)을 받으면 앞 계정의 판 2 기기 저장소로 코치를 열지 않는다',async()=>{
  const owner='acct-sc-gc1',storage=memoryStorage();
  const t=scriptedTrail(accountLine({enabled:false,revision:2}),['line','line',CHANGED()],{lastClear:lastClearAnswer(2)});
  const {opened,load}=fakeLoader();
  const next=createAtlasNext({owner,storage,trail:t.trail,load,health:recorder()});
  try{
   assert.equal(await next.practiceCoach(POOL),null);
   assert.equal(opened.length,0,'판 2 기기 저장소로 코치를 열지 않았다');
  }finally{next.dispose();}
 }],
 ['f-GC2 — 기기 길에서 다시 읽기가 판 2를 알린 직후 다음 읽기가 망 오류면 디스크 표지의 판 1을 다시 열지 않는다',async()=>{
  const owner='acct-sc-gc2',storage=memoryStorage(),line=accountLine({enabled:false,revision:1});
  const t=scriptedTrail(line,['line']),{opened,load}=fakeLoader();
  const next=createAtlasNext({owner,storage,trail:t.trail,load,health:recorder()});
  try{
   const a=await next.practiceCoach(POOL);assert.equal(a.options.host.revision,1,'판 1 기기 길');
   line.revision=2;t.script=['line',NET()]; // 다른 기기의 비우기로 판이 올랐다
   assert.equal(await next.practiceCoach(POOL),null,'판 2를 본 뒤의 망 오류 — 표지의 판 1을 다시 열지 않는다');
   await settle();assert.equal(a.disposed,1);
   assert.equal(opened.length,1,'판 1 저장소로 새 코치를 열지 않았다');
  }finally{next.dispose();}
 }],
 ['f-GC3 — 마지막 비우기 답이 더 새 계정 판(2)을 알리면 비운 이력이 없어도 판 1 기기 저장소를 열지 않는다(계기 PATH_BEHIND)',async()=>{
  const owner='acct-sc-gc3',storage=memoryStorage(),health=recorder();
  const t=scriptedTrail(accountLine({enabled:false,revision:1}),['line'],{lastClear:lastClearAnswer(2,0)});
  const {opened,load}=fakeLoader();
  const next=createAtlasNext({owner,storage,trail:t.trail,load,health});
  try{
   assert.equal(await next.practiceCoach(POOL),null);
   assert.equal(opened.length,0,'판 1 기기 저장소를 열지 않았다');
   const codes=health.notes.map(([,outcome])=>outcome.code);
   assert.ok(codes.includes('PATH_BEHIND'),'앞선 줄을 버린 까닭은 PATH_BEHIND');assert.ok(!codes.includes('PATH_CHANGING'));
  }finally{next.dispose();}
 }],
 ['g-D2 — 받은 줄로 묻는 마지막 비우기 읽기의 거절(주인 바뀜 · 인증 실패)도 거절 문을 지난다: 그 판의 코치를 열지 않고, 다음 읽기가 망 오류여도 표지를 열지 않는다',async()=>{
  for(const refusal of [CHANGED(),AUTH()]){
   const owner=`acct-sc-d2-${refusal.code}`,storage=memoryStorage([markAt(owner,'upload',1)]);
   // 이 기기가 물은 판(asked)이 없어 판 견줌이 마지막 비우기를 받은 줄로 묻는다 — 그 물음이 거절을 받는다
   // 거절은 마지막 비우기 읽기(lastClear)에서만 낸다 — 계정 읽기 목록에 거절을 두면 둘째 연습이 망 오류 대신 새 거절을 받아, 앞선 거절을
   // 기억하지 않아도 지나갔다(l 검수 아르곤 D1 · GPT GD2).
   const t=scriptedTrail(accountLine({revision:1}),['line',NET()],{lastClear:async()=>{throw refusal;}});
   const {opened,load}=fakeLoader(()=>fakeCoach({base:true}));
   const next=createAtlasNext({owner,storage,trail:t.trail,load,health:recorder()});
   try{
    assert.equal(await next.practiceCoach(POOL),null,`${refusal.code} — 마지막 비우기 읽기의 거절 뒤 그 판의 코치를 주지 않는다`);
    assert.equal(await next.practiceCoach(POOL),null,`${refusal.code} 뒤 망 오류 — 표지 판을 열지 않는다`);
    assert.equal(opened.length,0);
   }finally{next.dispose();}
  }
 }],
 ['F3 — 판 2를 읽은 뒤 새 판의 표지를 적기 전에 망이 끊기고 문서를 닫아도, 다시 연 문서가 오프라인으로 표지의 판 1을 열지 않는다',async()=>{
  const owner='acct-sc-f3',storage=memoryStorage(),line=accountLine({enabled:false,revision:1});
  const t=scriptedTrail(line,['line']);
  const before=createAtlasNext({owner,storage,trail:t.trail,load:fakeLoader().load,health:recorder()});
  const a=await before.practiceCoach(POOL);assert.equal(a.options.host.revision,1);
  line.revision=2;t.script=['line',NET()];
  assert.equal(await before.practiceCoach(POOL),null,'판 2를 본 뒤의 망 오류 — 이번은 못 연다');
  before.dispose(); // 새 판의 표지를 적기 전에 문서를 닫았다
  assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1},'표지는 판 1에 남았다');
  assert.equal(JSON.parse(storage.getItem(SEEN_MARK+owner)).seen,2,'이 기기가 본 판은 디스크에 오른다');
  const {opened,load}=fakeLoader(),health=recorder();
  const after=createAtlasNext({owner,storage,trail:async()=>{throw NET();},load,health});
  try{
   assert.equal(await after.practiceCoach(POOL),null,'다시 연 문서의 오프라인 시작이 표지의 판 1을 열지 않는다');
   assert.equal(opened.length,0);
   // 표지로 열기가 막는다 — 열고 나서 끝 그물(다른 탭이 본 판 — 5-3 ② 여덟째 검수 GE3)이 무르기를 되풀이하면 판이 거듭 바뀐 것(PATH_CHANGING)으로
   // 끝나 이번 까닭(망 오류)을 잃는다.
   const codes=health.notes.map(([,outcome])=>outcome.code);
   assert.ok(codes.includes('PATH_NETWORK'),'이번은 망 오류로 못 연다');assert.ok(!codes.includes('PATH_CHANGING'));
  }finally{after.dispose();}
 }],
 ['F2 — 올리는 길에서 판 · 동의 알림(409 · 403 동의 꺼짐) 뒤 다음 읽기가 망 오류면 물린 판 1의 표지를 다시 열지 않는다',async()=>{
  for(const [label,notice] of [['409 판 실음',{kind:'account',code:'REVISION_CONFLICT',status:409,revision:2}],['409 판 없음',{kind:'account',code:'REVISION_CONFLICT',status:409}],['403 동의 꺼짐',{kind:'account',code:'LEARNING_DISABLED',status:403}]]){
   const owner='acct-sc-f2',storage=memoryStorage(),t=scriptedTrail(accountLine({revision:1}),['line']);
   const {opened,load}=fakeLoader(()=>fakeCoach({base:true}));
   const next=createAtlasNext({owner,storage,trail:t.trail,load,health:recorder()});
   try{
    const a=await next.practiceCoach(POOL);assert.equal(a.options.host.revision,1);
    assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:1});
    t.script=[NET()];
    a.options.host.onAccount(notice);
    await settle();assert.equal(a.disposed,1,`${label} — 알린 코치를 닫는다`);
    assert.equal(await next.practiceCoach(POOL),null,`${label} 뒤 망 오류 — 물린 판 1의 표지를 다시 열지 않는다`);
    assert.equal(opened.length,1);
   }finally{next.dispose();}
  }
 }],
 ['F5 — 거절이 판을 정하는 읽기 자신에게 오면 무를 것이 없다: 한 번 읽고 그 거절 코드로 못 연다(PATH_CHANGING이 아니다)',async()=>{
  const health=recorder();let reads=0;
  const next=createAtlasNext({owner:'acct-sc-f5',storage:memoryStorage(),trail:async()=>{reads+=1;throw AUTH();},load:fakeLoader().load,health});
  try{
   assert.equal(await next.practiceCoach(POOL),null);
   assert.equal(reads,1,'세대를 올리지 않아 한 번 읽는다');
   const codes=health.notes.map(([,outcome])=>outcome.code);
   assert.ok(codes.includes('PATH_AUTH_REQUIRED'),'그 거절 코드로 못 연다');assert.ok(!codes.includes('PATH_CHANGING'));
  }finally{next.dispose();}
 }],
 ['거절 기억 한계 (가) — 거절 뒤 새로고침해 오프라인으로 열면 표지로 연다(문서 안 기억). 연 표지는 그 문서 주인의 것이고, 다른 주인의 문서는 열지 않는다',async()=>{
  const owner='acct-sc-lim',storage=memoryStorage([markAt(owner,'upload',3)]);
  const before=createAtlasNext({owner,storage,trail:async()=>{throw AUTH();},load:fakeLoader().load,health:recorder()});
  assert.equal(await before.practiceCoach(POOL),null,'거절은 못 연다');before.dispose();
  const after=createAtlasNext({owner,storage,trail:async()=>{throw NET();},load:fakeLoader().load,health:recorder()});
  try{
   const coach=await after.practiceCoach(POOL);
   assert.ok(coach,'다시 연 문서는 표지로 연다(받아들인 한계 — 계획 §6 오프라인 재개)');
   assert.equal(coach.options.host.account,owner,'연 표지는 이 문서 주인의 것');assert.equal(coach.options.host.revision,3);
  }finally{after.dispose();}
  const stranger=createAtlasNext({owner:'acct-sc-lim-other',storage,trail:async()=>{throw NET();},load:fakeLoader().load,health:recorder()});
  try{assert.equal(await stranger.practiceCoach(POOL),null,'표지는 계정마다 — 다른 주인의 문서는 이 표지를 열지 않는다');}
  finally{stranger.dispose();}
 }],
 ['거절 기억 한계 (나) — 세션이 다른 계정으로 바뀌면 그 줄은 주인 바뀜(ACCOUNT_CHANGED) 거절이다: 표지를 열지 않고, 다른 계정의 판을 이 계정의 표지에 적지 않는다',async()=>{
  const owner='acct-sc-lim2',storage=memoryStorage([markAt(owner,'upload',3)]);
  const foreign={account:'acct-sc-lim2-other',learning:{enabled:true,revision:7},learningSync:true,transport:()=>({get:async()=>({summary:null,serverTime:0}),post:async()=>({})})};
  const t=scriptedTrail(accountLine({revision:3}),[foreign,NET()]),{opened,load}=fakeLoader();
  const next=createAtlasNext({owner,storage,trail:t.trail,load,health:recorder()});
  try{
   assert.equal(await next.practiceCoach(POOL),null,'다른 계정의 줄 — 표지를 열지 않는다');
   assert.equal(await next.practiceCoach(POOL),null,'이어진 망 오류에도 표지를 열지 않는다');
   assert.equal(opened.length,0);
   assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:3},'다른 계정의 판(7)을 적지 않는다');
  }finally{next.dispose();}
 }],
 ['거절 기억 한계 (다) — 표지로 연 판은 망이 이어지면 첫 계정 읽기(나르개 · 다음 연습의 다시 읽기)가 거절을 다시 세워 그 판을 무른다',async()=>{
  for(const via of ['transport','practice']){
   const owner='acct-sc-lim3',storage=memoryStorage([markAt(owner,'upload',3)]);
   const t=scriptedTrail(accountLine({revision:3}),[NET()]);
   const next=createAtlasNext({owner,storage,trail:t.trail,load:fakeLoader().load,health:recorder()});
   try{
    const coach=await next.practiceCoach(POOL);assert.ok(coach,'오프라인이면 표지 판으로 연다');
    t.script=[AUTH()]; // 망이 이어졌고 세션은 닫혀 있다
    if(via==='transport')await assert.rejects(coach.options.host.transport.get(null),{code:'AUTH_REQUIRED'});
    else assert.equal(await next.practiceCoach(POOL),null);
    await settle();assert.equal(coach.disposed,1,`${via} — 첫 계정 읽기의 거절이 표지로 연 판을 무른다`);
    assert.equal(await next.practiceCoach(POOL),null);
   }finally{next.dispose();}
  }
 }],
 ['그물 — 무를 것이 없던 때 도착한 늦은 거절(앞 세대의 다시 확인)도, 거절보다 먼저 떠난 읽기로 정한 판의 코치를 주지 않는다',async()=>{
  const owner='acct-sc-net',storage=memoryStorage(),t=scriptedTrail(accountLine({revision:1}),['line']);
  const {opened,load}=fakeLoader(()=>fakeCoach({base:true}));
  const next=createAtlasNext({owner,storage,trail:t.trail,load,health:recorder()});
  try{
   const a=await next.practiceCoach(POOL);assert.ok(a);
   t.script=['hold','hold',AUTH()];
   a.options.host.onAccount({kind:'writes',code:'WRITES_DISABLED',status:403}); // 앞 세대의 다시 확인 — 읽기를 붙든다
   await until(()=>t.held.length===1);
   next.redecide(); // 판을 다시 정한다 — 정한 판 · 연 코치가 없다
   const opening=next.practiceCoach(POOL); // 새 판 정하기의 읽기도 붙든다(거절보다 먼저 떠난다)
   await until(()=>t.held.length===2);
   t.release(AUTH()); // 앞 세대의 다시 확인이 늦게 거절로 끝난다 — 그때 무를 것이 없다
   await settle();
   t.release('line'); // 거절보다 먼저 떠난 읽기가 줄을 받는다
   assert.equal(await opening,null,'그 줄로 정한 판의 코치를 주지 않는다');
   assert.equal(opened.length,1,'새 코치를 열지 않았다');
  }finally{next.dispose();}
 }],
 ['이 기기가 본 판을 디스크에 못 적어도(저장소 가득) 문서 안의 가장 새 판이 표지의 앞 판을 막는다',async()=>{
  const owner='acct-sc-seen',storage=memoryStorage(),setItem=storage.setItem;
  storage.setItem=(key,value)=>{if(key.startsWith(SEEN_MARK))throw Error('QuotaExceededError');setItem(key,value);};
  const line=accountLine({enabled:false,revision:1}),t=scriptedTrail(line,['line']),{opened,load}=fakeLoader(),health=recorder();
  const next=createAtlasNext({owner,storage,trail:t.trail,load,health});
  try{
   assert.ok(await next.practiceCoach(POOL));
   line.revision=2;t.script=['line',NET()];
   assert.equal(await next.practiceCoach(POOL),null,'판 2를 본 뒤의 망 오류 — 표지의 판 1을 열지 않는다');
   // 표지로 열기가 막는다 — 열고 나서 그물이 무르기를 되풀이하면 판이 거듭 바뀐 것(PATH_CHANGING)으로 끝나 이번 까닭(망 오류)을 잃는다.
   const codes=health.notes.map(([,outcome])=>outcome.code);
   assert.ok(codes.includes('PATH_NETWORK'),'이번은 망 오류로 못 연다');assert.ok(!codes.includes('PATH_CHANGING'));
   assert.equal(storage.getItem(SEEN_MARK+owner),null,'디스크에는 못 적었다');
   assert.equal(opened.length,1);
  }finally{next.dispose();}
 }],
 ['h-E1 · GC1 — 끝 그물이 무른 기기 길 판은 다녀간 판으로 적지 않는다: 판을 정해 계정을 다시 읽는 사이 같은 기기의 다른 탭이 판 2를 읽으면, 판 1의 코치를 열지 않고 「새 길 간 적 있음」도 판 1로 적지 않는다',async()=>{
  // 처음 가는 계정(다녀간 표지 없음)의 기기 길 — 판 정하기의 읽기는 판 1, 다시 읽기는 붙든다. 그 사이 다른 탭이 판 2를 읽어 본 판을 적었다(이
  // 문서의 문은 그 읽기를 듣지 못했다 — 끝 그물이 디스크의 본 판으로 본다)
  const owner='acct-sc-h-e1-net',storage=memoryStorage();
  const t=scriptedTrail(accountLine({enabled:false,revision:1}),['line','hold','line']);
  const {opened,load}=fakeLoader(()=>fakeCoach({base:true}));
  const next=createAtlasNext({owner,storage,trail:t.trail,load,health:recorder()});
  try{
   const asked=next.practiceCoach(POOL);
   for(let i=0;i<200&&!t.held.length;i+=1)await settle(1);
   assert.equal(t.held.length,1,'기기 길 판을 정한 뒤 계정을 다시 읽는다');
   storage.setItem(SEEN_MARK+owner,JSON.stringify({account:owner,seen:2}));
   t.release();
   assert.equal(await asked,null,'더 새 판을 본 끝 그물이 그 판의 코치를 주지 않는다');
   assert.equal(opened.length,0);
   assert.notEqual(markOf(storage,owner).went,true,'끝 그물이 무른 판은 다녀간 판으로 적지 않는다(판 정하기 · 그물 앞에서 적으면 물린 판도 적혔다)');
  }finally{next.dispose();}
 }],
 ...CLOSED_UPLOAD_SITES.map(([where,site],index)=>[`i-A — 같은 판에서 올리는 길이 닫힌 것을 본 자리는 모두 같은 울타리를 넣는다 · ${where}: 다음 연습의 계정 읽기가 망 오류여도 그 판의 올리는 길을 다시 열지 않는다(GE2와 같은 종류 · 설계 주인 11-30 조건 1)`,()=>closedUploadAt(index,site)]),
 ['h-GE3 — 표지로 연 판(미확인)은 내주기 직전 다른 탭이 그사이 본 판(디스크 seen)도 본다: 탭 B가 판 2를 본 뒤면 표지의 판 1 코치를 주지 않는다',async()=>{
  const owner='acct-sc-h-ge3',storage=memoryStorage([markAt(owner,'upload',1)]);
  const t=scriptedTrail(accountLine({revision:1}),[NET(),'hold',NET()]);
  const {opened,load}=fakeLoader(()=>fakeCoach({base:true}));
  const next=createAtlasNext({owner,storage,trail:t.trail,load,health:recorder()});
  try{
   const asking=next.practiceCoach(POOL);
   await until(()=>t.held.length===1); // 표지의 판 1을 고른 뒤 계정을 다시 읽는 중
   storage.setItem(SEEN_MARK+owner,JSON.stringify({account:owner,seen:2})); // 그사이 다른 탭이 판 2를 읽었다
   t.release(NET());
   assert.equal(await asking,null,'표지의 판 1 코치를 주지 않는다 — 그 답이 판 2에 보이지 않는다');
   assert.equal(opened.length,0);
  }finally{next.dispose();}
 }],
 ['h-GE4 — 표지로 연 판(미확인)이 같은 세대에서 확인되면 판 견줌을 다시 건다: 마지막 비우기를 읽어 본인 값을 옮기고 두 수를 올린다',async()=>{
  const owner='acct-sc-h-ge4',zone=revision=>`synk.account.${owner}.r${revision}.hangul-stage.v1`;
  const storage=memoryStorage([markAt(owner,'upload',2),[CLEARED_MARK+owner,JSON.stringify({account:owner,settled:0,asked:1})],[zone(1),'{"stage":3}']]);
  const t=scriptedTrail(accountLine({revision:2}),[NET(),NET(),'line'],{lastClear:lastClearAnswer(2)});
  const {load}=fakeLoader(()=>fakeCoach({base:true}));
  const next=createAtlasNext({owner,storage,trail:t.trail,load,health:recorder()});
  try{
   const a=await next.practiceCoach(POOL);assert.ok(a,'망 오류 — 표지의 판 2로 연다(미확인)');
   assert.equal(JSON.parse(storage.getItem(CLEARED_MARK+owner)).asked,1,'미확인 판은 마지막 비우기를 묻지 않았다');
   await a.options.host.transport.get(null); // 다시 이어졌다 — 나르개가 계정을 다시 읽어 판 2 그대로다
   await until(()=>JSON.parse(storage.getItem(CLEARED_MARK+owner)).settled===2,2000);
   assert.equal(JSON.parse(storage.getItem(CLEARED_MARK+owner)).asked,2);
   assert.equal(storage.getItem(zone(2)),'{"stage":3}','본인 값(한글 진도)을 새 판으로 옮겼다');
  }finally{next.dispose();}
 }],
 ['i-B2 — 올리는 길 나르개의 받기나 올리기가 주인 바뀜(ACCOUNT_CHANGED)으로 실패하면 거절의 문으로 넣는다: 앞 계정의 코치를 닫고, 다음 연습의 계정 읽기가 망 오류여도 디스크에 남은 그 표지로 열지 않으며, 망이 돌아오면 계정을 다시 읽어 새 코치를 연다(E2 · GE1과 같은 종류 · i 검수 GPT C3323 · 카본 C3320)',async()=>{
  for(const way of ['get','post']){
   const owner=`acct-sc-i-b2-${way}`,storage=memoryStorage(),changed=CHANGED();let mode='on';
   const line=accountLine({revision:1});
   // 받기(get)나 올리기(post)가 주인 바뀜으로 실패한다 — 계정 클라이언트의 주인 확인 감싸개가 앞 계정의 답을 ACCOUNT_CHANGED로 던진다. 계정 읽기는
   // mode가 offline이면 망 오류다.
   const answer=ok=>async()=>{if(mode==='changed')throw changed;return ok;};
   const trail=async()=>{if(mode==='offline')throw NET();return {...await line.trail(),transport:()=>({get:answer({summary:null,serverTime:0}),post:answer({accepted:[],clamped:[],summary:null,serverTime:0})})};};
   const {opened,load}=fakeLoader(()=>fakeCoach({base:true}));
   const next=createAtlasNext({owner,storage,trail,load,health:recorder()});
   try{
    const a=await next.practiceCoach(POOL);
    assert.equal(typeof a?.options.host.transport?.get,'function',`${way}: 올리는 길 코치`);
    assert.equal(markOf(storage,owner).path,'upload',`${way}: 디스크에 이 계정의 올리는 길 표지가 있다`);
    mode='changed'; // 세션이 다른 계정으로 바뀌었다
    const call=way==='get'?a.options.host.transport.get(null):a.options.host.transport.post([],0);
    assert.strictEqual(await call.catch(error=>error),changed,`${way}: 감싸개는 그 오류를 그대로 던진다`);
    await until(()=>a.disposed===1,2000);
    mode='offline';
    assert.equal(await next.practiceCoach(POOL),null,`${way}: 거절 뒤 계정 읽기가 망 오류 — 남은 표지로 열지 않는다`);
    assert.equal(markOf(storage,owner).path,'upload',`${way}: 표지는 남아 있다 — 열지 않은 것은 거절 기억 때문이다`);
    assert.equal(opened.length,1);
    mode='on';
    const reads=line.reads;
    const again=await next.practiceCoach(POOL);
    assert.ok(line.reads>reads,`${way}: 망이 돌아오면 계정을 다시 읽는다`);
    assert.equal(typeof again?.options.host.transport?.get,'function',`${way}: 다시 읽은 줄로 올리는 길 코치를 연다`);
    assert.notEqual(again.options,a.options,`${way}: 새 코치다`);
    assert.equal(opened.length,2);
   }finally{next.dispose();}
  }
 }],
 ['i-E — 마지막 비우기 읽기가 일시 실패로 끝난 판 견줌 자리는 면이 다시 부를 때 다시 건다: 걸린 읽기가 끝나기 전에는 새로 걸지 않고, 입구가 스스로 다시 부르지 않으며, 다시 건 자리는 그사이 새 판 구역에 쓴 진도를 앞 판 값으로 덮지 않고 새 판에 없던 본인 값만 옮긴다(GE4와 같은 종류 · 설계 주인 11-30 고침 4)',async()=>{
  const owner='acct-sc-i-e',zone=revision=>`synk.account.${owner}.r${revision}.`,view='synk.atlas.learning.v1.device.presentation';
  const storage=memoryStorage([markAt(owner,'upload',2),[CLEARED_MARK+owner,JSON.stringify({account:owner,settled:0,asked:1})],
   [zone(1)+'hangul-stage.v1','{"stage":3}'],[zone(1)+view,'{"font":"large"}']]);
  const held=gate();let reads=0;
  const lastClear=async()=>{reads+=1;if(reads===1){await held.promise;throw NET();}return lastClearAnswer(2)();};
  const t=scriptedTrail(accountLine({revision:2}),['line'],{lastClear});
  const {load}=fakeLoader(()=>fakeCoach({base:true}));
  const next=createAtlasNext({owner,storage,trail:t.trail,load,health:recorder()});
  try{
   const first=next.practiceCoach(POOL),second=next.practiceCoach(POOL); // 두 면이 함께 부른다 — 판 견줌의 첫 읽기가 걸려 있다
   await until(()=>reads===1);
   await settle();
   assert.equal(reads,1,'걸린 읽기가 끝나기 전에는 새로 걸지 않는다');
   held.resolve(); // 첫 읽기가 망 오류로 끝난다
   const a=await first;
   assert.ok(a,'판 견줌을 못 해도 코치는 연다');
   assert.equal((await second)?.options,a.options);
   assert.equal(JSON.parse(storage.getItem(CLEARED_MARK+owner)).asked,1,'못 읽었으니 수를 올리지 않는다');
   await new Promise(resolve=>setTimeout(resolve,60));
   assert.equal(reads,1,'입구는 스스로 다시 부르지 않는다');
   storage.setItem(zone(2)+'hangul-stage.v1','{"stage":4}'); // 그사이 새 판(판 2) 구역에 진도가 쓰였다
   assert.ok(await next.practiceCoach(POOL),'다음 부름');
   assert.equal(reads,2,'면이 다시 부를 때 그 자리를 다시 건다');
   const cleared=JSON.parse(storage.getItem(CLEARED_MARK+owner));
   assert.deepEqual([cleared.settled,cleared.asked],[2,2],'몫을 마치고 두 수를 올린다');
   assert.equal(storage.getItem(zone(2)+'hangul-stage.v1'),'{"stage":4}','새 판에 쓴 진도를 앞 판 값이 덮지 않는다');
   assert.equal(storage.getItem(zone(2)+view),'{"font":"large"}','새 판에 없던 본인 값은 옮긴다');
   assert.ok(await next.practiceCoach(POOL));
   assert.equal(reads,2,'읽어 마친 자리는 다시 걸지 않는다');
  }finally{next.dispose();}
 }],
 ['i-F1 — 같은 판에서 쓰기 문만 닫힐 때 두 탭: 닫히기 전에 계정을 읽은 탭 A의 늦은 판은, 닫힌 뒤 읽은 탭 B가 적은 기기 길 표지를 올리는 길로 덮지 않는다 — 끝 그물이 길 표에서 B의 더 늦은 기기 길 읽기를 보고 A의 판을 코치를 열기 전에 물러 다시 읽는다. 다음 오프라인 재개는 그 판의 기기 저장소를 연다(덮으면 그 답이 올리는 길 저장소에 들어 기기 길에서 보이지 않았다 — 아홉째 검수 준비 P3 · 설계 주인 11-30 · 끝 그물의 길 표 — 설계 주인 11-30 21시 20분)',async()=>{
  let clock=Date.parse('2026-11-30T10:00:00+09:00');
  const owner='acct-sc-i-f1',storage=memoryStorage([markAt(owner,'upload',1)]),line=accountLine({revision:1});
  const tA=scriptedTrail(line,['hold','line']);
  const loaderA=fakeLoader();
  const tabA=createAtlasNext({owner,storage,trail:tA.trail,load:loaderA.load,health:recorder(),now:()=>clock});
  const tabB=createAtlasNext({owner,storage,trail:line.trail,load:fakeLoader().load,health:recorder(),now:()=>clock});
  try{
   const asking=tabA.practiceCoach(POOL); // A의 계정 읽기가 떠난다(쓰기 문이 열려 있다)
   await until(()=>tA.held.length===1);
   const before=await line.trail(); // 그 읽기가 받을 답 — 올리는 길 판 1
   clock+=1000;
   line.learningSync=false; // 서버가 쓰기 문만 닫았다(판은 그대로)
   assert.equal((await tabB.practiceCoach(POOL))?.options.host.guest,true,'B는 닫힌 뒤 읽어 기기 길');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1});
   assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:1,sent:clock,path:'device'},'그 길을 정한 읽기가 떠난 때와 길을 표에 남긴다');
   clock+=1000;
   tA.release(before); // A의 앞선 읽기가 이제 온다 — 올리는 길 판 1
   // A의 앞선 읽기의 올리는 길 판은 끝 그물이 길 표에서 B의 더 늦은 기기 길 읽기에 져 코치를 열기 전에 무르고, 같은 연습 안에서 다시 읽어
   // 기기 길이다(앞 기대: 코치를 연 뒤 「간 적 있음」으로 미루기 전에 길 표에 져 무름 — j 검수 F1875 · j 설계 검토 A4. 끝 상태는 같고 무르는
   // 자리만 끝 그물로 앞당겨졌다 — 설계 주인 11-30 21시 20분).
   const a=await asking;
   assert.equal(a?.options.host.guest,true,'A는 앞선 읽기의 올리는 길 코치를 내주지 않고 다시 읽어 기기 길이다');
   assert.deepEqual(loaderA.opened.map(made=>made.options.host.guest===true),[true],'앞선 읽기의 올리는 길 코치는 열지 않았다 — 연 것은 다시 읽은 기기 길 코치 하나다');
   assert.equal(markOf(storage,owner).path,'device','앞선 읽기의 확인은 더 늦게 떠난 읽기가 적은 같은 판의 길을 덮지 않는다');
   assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:1,sent:clock,path:'device'},'표지가 이미 같은 길이라 다시 읽은 A는 ①만 해 표를 맡는다');
   const offline=createAtlasNext({owner,storage,trail:async()=>{throw NET();},load:fakeLoader().load,health:recorder(),now:()=>clock});
   try{
    assert.equal((await offline.practiceCoach(POOL))?.options.host.key,atlas.storeName({account:owner,revision:1,local:true}),'오프라인 재개는 그 판의 기기 저장소 — 그 답이 기기 길에서 보인다');
   }finally{offline.dispose();}
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['i-F2 — 같은 판에서 쓰기 문이 열릴 때 두 탭: 열리기 전에 계정을 읽은 탭 A의 늦은 기기 길 표지가, 열린 뒤 읽어 요약까지 받은 탭 B의 올리는 길 표지를 덮지 않고 A는 다시 읽어 올리는 길로 간다 — 다음 오프라인 재개는 그 판의 올리는 길을 연다(아홉째 검수 준비 P3 · 설계 주인 11-30)',async()=>{
  let clock=Date.parse('2026-11-30T10:00:00+09:00');
  const owner='acct-sc-i-f2',storage=memoryStorage([markAt(owner,'device',1),[CLEARED_MARK+owner,JSON.stringify({account:owner,settled:0,asked:0})]]);
  const held=gate();let clears=0;
  const line=accountLine({revision:1,learningSync:false});
  const tA=scriptedTrail(line,['line'],{lastClear:async()=>{clears+=1;await held.promise;return lastClearAnswer(1,0)();}});
  const tabA=createAtlasNext({owner,storage,trail:tA.trail,load:fakeLoader().load,health:recorder(),now:()=>clock});
  const tabB=createAtlasNext({owner,storage,trail:line.trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
  try{
   const asking=tabA.practiceCoach(POOL); // A는 쓰기 문이 닫혀 있을 때 읽어 기기 길 — 판 견줌(마지막 비우기 읽기)이 늦는다
   await until(()=>clears===1);
   clock+=1000;
   line.learningSync=true; // 서버가 쓰기 문을 열었다(판은 그대로)
   uploadCoach(await tabB.practiceCoach(POOL),'B는 열린 뒤 읽어 올리는 길');
   assert.equal(markOf(storage,owner).path,'upload','B가 요약을 받아 올리는 길 표지를 적는다');
   clock+=1000;
   held.resolve(); // A의 판 견줌이 끝나 기기 길 판을 내주려 한다
   const a=await asking;
   assert.ok(a,'A는 코치를 낸다 — 다시 읽기에 실패해 null이면 여기서 떨어진다(i 검수 GPT D3417)');
   assert.equal(a.options.host.guest,undefined,'A는 지난 읽기의 기기 길을 버리고 다시 읽어 올리는 길로 간다');
   assert.equal(typeof a.options.host.transport?.get,'function','A의 코치는 올리는 길 나르개를 받았다');
   assert.equal(markOf(storage,owner).path,'upload','앞선 읽기의 기기 길은 더 늦게 떠난 읽기가 적은 같은 판의 길을 덮지 않는다');
   const offline=createAtlasNext({owner,storage,trail:async()=>{throw NET();},load:fakeLoader().load,health:recorder(),now:()=>clock});
   try{
    assert.equal(typeof (await offline.practiceCoach(POOL))?.options.host.transport?.get,'function','오프라인 재개는 그 판의 올리는 길');
   }finally{offline.dispose();}
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['i-F3 — 같은 판의 길을 정한 읽기의 때가 지금보다 뒤면(기기 시계를 되돌림) 믿지 않는다: 그 기록 때문에 지금 읽은 길을 막지 않는다(newerSwitch와 같은 규칙 — 아홉째 검수 준비 P3)',async()=>{
  const clock=Date.parse('2026-11-30T10:00:00+09:00');
  const owner='acct-sc-i-f3',storage=memoryStorage([markAt(owner,'device',1),[PATH_READ_MARK+owner,JSON.stringify({revision:1,sent:clock+60_000,path:'device'})]]);
  const next=createAtlasNext({owner,storage,trail:accountLine({revision:1}).trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
  try{
   uploadCoach(await next.practiceCoach(POOL),'지금 읽은 올리는 길');
   assert.equal(markOf(storage,owner).path,'upload','앞날의 때가 적힌 읽기는 믿지 않고 지금 읽은 길을 적는다');
   assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:1,sent:clock,path:'upload'},'믿지 않는 값은 없는 것과 같아 지금 읽기가 표를 맡는다');
  }finally{next.dispose();}
 }],
 ['i-F4 — 두 탭이 같은 순간에 ①을 엇갈려 써 앞선 읽기가 더 새 읽기의 표 값을 덮으면, 더 새 읽기를 한 탭은 ②에서 그것을 보고 ④로 표지를 두고 코치를 물러 한 번 다시 읽는다 — 다시 읽은 읽기가 표를 맡아, 앞선 읽기가 적은 기기 길 표지를 올리는 길로 바로잡는다(쓰는 차례 · 설계 주인 11-30 04시 반)',async()=>{
  let clock=Date.parse('2026-11-30T10:00:00+09:00');
  const owner='acct-sc-i-f4',storage=memoryStorage([markAt(owner,'device',1)]),line=accountLine({revision:1});
  const early=clock-500;let crossed=0;
  const setItem=storage.setItem;
  storage.setItem=(key,value)=>{
   setItem(key,value);
   // 이 탭(B)의 ① 쓰기 바로 뒤에 앞서 읽은 탭 A의 ① 쓰기가 든다 — A는 B가 적기 전에 표를 읽었다. A는 제 값을 다시 읽어 ③으로 기기 길 표지를 적는다.
   if(key===PATH_READ_MARK+owner&&crossed===0){crossed+=1;setItem(key,JSON.stringify({revision:1,sent:early,path:'device'}));setItem(NEXT_MARK+owner,JSON.stringify({went:true,path:'device',revision:1}));clock+=1000;}
  };
  const loader=fakeLoader(()=>fakeCoach({base:true}));
  const tabB=createAtlasNext({owner,storage,trail:line.trail,load:loader.load,health:recorder(),now:()=>clock});
  try{
   const b=await tabB.practiceCoach(POOL);
   assert.equal(crossed,1,'B의 ① 쓰기와 ② 다시 읽기 사이에 A의 앞선 값이 들었다');
   assert.equal(line.reads,2,'④ — 표지를 두고 한 번 다시 읽었다');
   assert.equal(loader.opened[0].disposed,1,'앞 읽기의 코치는 물렀다');
   assert.equal(b?.options,loader.opened[1].options,'다시 읽은 코치를 내준다');
   assert.equal(b.options.host.guest,undefined,'B는 올리는 길');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:1},'다시 읽은 읽기가 표지를 올리는 길로 바로잡는다');
   assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:1,sent:clock,path:'upload'},'표는 다시 읽은 읽기가 맡는다');
  }finally{tabB.dispose();}
 }],
 ['i-F5 — 표를 못 읽거나 못 쓰면 전과 같이 길 표지를 적는다: 표 때문에 표지를 못 적어 새 길이 안 열리는 일은 없다(쓰는 차례 · 설계 주인 11-30 04시 반)',async()=>{
  for(const broken of ['getItem','setItem']){
   // 표에는 앞선 읽기가 있다 — 못 쓴 ①을 쓴 것으로 치면 ②가 그 값을 보고 물러선다.
   const owner=`acct-sc-i-f5-${broken}`,storage=memoryStorage([markAt(owner,'device',1),[PATH_READ_MARK+owner,JSON.stringify({revision:1,sent:1,path:'device'})]]),line=accountLine({revision:1});
   const real=storage[broken];
   storage[broken]=(key,...rest)=>{if(key===PATH_READ_MARK+owner)throw Error('SecurityError');return real(key,...rest);};
   const loader=fakeLoader(()=>fakeCoach({base:true}));
   const next=createAtlasNext({owner,storage,trail:line.trail,load:loader.load,health:recorder()});
   try{
    uploadCoach(await next.practiceCoach(POOL),`${broken} — 올리는 길`);
    assert.deepEqual([line.reads,loader.opened[0].disposed],[1,0],`${broken} — 물러서지 않았다`);
    assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:1},`${broken} — 표지를 적는다`);
   }finally{next.dispose();}
  }
 }],
 ['i-F6 — 표의 차례는 판을 함께 본다: 더 새 판의 읽기가 적혀 있으면 더 늦게 떠난 앞 판의 읽기는 표지를 두고 물러 다시 읽고, 더 새 판의 읽기는 먼저 떠났어도 앞 판의 읽기를 이긴다(view.newest 규칙 그대로 — 설계 주인 11-30 04시 반)',async()=>{
  let clock=Date.parse('2026-11-30T10:00:00+09:00');
  {
   // 늦게 떠난 앞 판 읽기 — 표에는 먼저 떠난 판 2의 읽기가 있다. 첫 읽기만 판 1을 받는다.
   const owner='acct-sc-i-f6a',storage=memoryStorage([markAt(owner,'upload',2),[PATH_READ_MARK+owner,JSON.stringify({revision:2,sent:clock-5000,path:'upload'})]]);
   const line=accountLine({revision:2});let reads=0;
   const trail=async()=>{reads+=1;const got=await line.trail();return reads===1?{...got,learning:{...got.learning,revision:1}}:got;};
   const loader=fakeLoader(()=>fakeCoach({base:true}));
   const next=createAtlasNext({owner,storage,trail,load:loader.load,health:recorder(),now:()=>clock});
   try{
    const coach=await next.practiceCoach(POOL);
    assert.equal(reads,2,'판 1을 받은 늦은 읽기는 판 2의 읽기에 져 표지를 두고 한 번 다시 읽었다');
    // 앞 기대: 판 1 코치를 연 뒤 길 표지의 문(③)에서 져 물렀다. 끝 그물이 길 표를 읽어 코치를 열기 전에 무른다 — 끝 상태는 같다(설계 주인
    // 11-30 21시 20분).
    assert.equal(loader.opened.length,1,'판 1 코치는 열지 않았다');
    assert.equal(coach?.options,loader.opened[0].options,'다시 읽은 판 2의 코치를 내준다');
    assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:2});
    assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:2,sent:clock,path:'upload'},'같은 판 2에서는 더 늦게 떠난 다시 읽기가 표를 맡는다');
   }finally{next.dispose();}
  }
  {
   // 먼저 떠난 새 판 읽기 — 그 읽기가 오는 사이 판 1을 받은 더 늦은 읽기가 표에 적혔다.
   const owner='acct-sc-i-f6b',storage=memoryStorage([markAt(owner,'device',1)]),line=accountLine({revision:2});
   const tB=scriptedTrail(line,['hold','line']);
   const next=createAtlasNext({owner,storage,trail:tB.trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
   try{
    const sent=clock;
    const asking=next.practiceCoach(POOL);
    await until(()=>tB.held.length===1);
    clock+=2000;
    storage.setItem(PATH_READ_MARK+owner,JSON.stringify({revision:1,sent:sent+1000,path:'device'}));
    tB.release();
    uploadCoach(await asking,'판 2의 올리는 길');
    assert.equal(tB.reads,1,'물러서지 않았다');
    assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:2});
    assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:2,sent,path:'upload'},'판 2의 읽기가 표를 맡는다');
   }finally{next.dispose();}
  }
 }],
 ['i-F7 — 앞선 읽기를 한 탭의 ③이, 그 탭의 ②와 ③ 사이에 닿은 더 새 탭의 표지를 덮으면 ⑤가 표를 다시 보고 표지를 그 판 · 그 길로 되돌린 뒤 코치를 무른다. 되돌림은 망 없이 그 자리에서 해, 다시 정할 때 망이 끊겨 있어도 표지가 맞는다(⑤ · 설계 주인 11-30 05시 50분)',async()=>{
  let clock=Date.parse('2026-11-30T10:00:00+09:00');
  const owner='acct-sc-i-f7',storage=memoryStorage([markAt(owner,'upload',1)]);
  // A는 쓰기 문이 닫혀 있을 때 읽어 기기 길이다. 판을 정한 뒤의 읽기부터는 망이 끊겼다.
  const lineA=accountLine({revision:1,learningSync:false}),tA=scriptedTrail(lineA,['line',NET()]);
  let crossed=0;
  const getItem=storage.getItem;
  storage.getItem=key=>{
   const value=getItem(key);
   // A의 ① 쓰기 뒤 첫 표 읽기(②)에 A는 제 값을 본다. 그 바로 뒤, A의 ③보다 먼저 더 새 탭 B의 ① 쓰기와 ③이 닿는다(B는 쓰기 문이 열린 뒤 읽어 올리는 길).
   if(key===PATH_READ_MARK+owner&&value&&crossed===0){crossed+=1;clock+=1000;storage.setItem(key,JSON.stringify({revision:1,sent:clock,path:'upload'}));storage.setItem(NEXT_MARK+owner,JSON.stringify({went:true,path:'upload',revision:1}));}
   return value;
  };
  const loader=fakeLoader(()=>fakeCoach({base:true}));
  const tabA=createAtlasNext({owner,storage,trail:tA.trail,load:loader.load,health:recorder(),now:()=>clock});
  try{
   const a=await tabA.practiceCoach(POOL);
   assert.equal(crossed,1,'A의 ②와 ③ 사이에 B의 표지가 닿았다');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:1},'⑤가 A의 ③이 덮은 표지를 B의 판 · 길로 되돌렸다');
   // A는 같은 판의 올리는 길이 닫힌 줄을 읽었다(울타리). 망이 끊긴 채 다시 정하면 되돌린 표지로도 그 판의 올리는 길을 열지 않는다 — 이번 연습은
   // 못 열고, 다음 온라인 읽기에서 B가 읽은 열림을 따른다(i 검수 F1363 · 설계 주인 11-30 10시 반).
   assert.equal(loader.opened.length,0,'A는 코치를 열지 않았다 — 기기 길 코치도, 올리는 길 코치도');
   assert.equal(a,null,'A의 이번 연습은 못 연다');
   assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:1,sent:clock,path:'upload'},'표는 더 새 읽기 그대로다');
   const offline=createAtlasNext({owner,storage,trail:async()=>{throw NET();},load:fakeLoader().load,health:recorder(),now:()=>clock});
   try{
    assert.equal(typeof (await offline.practiceCoach(POOL))?.options.host.transport?.get,'function','오프라인 재개도 그 판의 올리는 길');
   }finally{offline.dispose();}
   clock+=1000;lineA.learningSync=true;tA.script=['line']; // 망이 돌아왔다 — A의 다음 읽기는 B가 읽은 열림을 본다
   const again=await tabA.practiceCoach(POOL);
   assert.equal(typeof again?.options.host.transport?.get,'function','A의 다음 온라인 연습은 그 판의 올리는 길로 연다');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:1},'표지는 그대로 그 판의 올리는 길이다');
  }finally{tabA.dispose();}
  // 올리는 길 — A의 첫 받기 확인(①~③)이 ②와 ③ 사이에 닿은 더 새 탭 B의 기기 길 표지를 덮으면, ⑤가 표지를 B의 판 · 길로 되돌리고 A의 코치를 무른다.
  {
   let clock=Date.parse('2026-11-30T10:00:00+09:00');
   const owner='acct-sc-i-f7-up',storage=memoryStorage([markAt(owner,'device',1)]),line=accountLine({revision:1});
   let base=false,heard=null,crossed=0;
   const slow=()=>{const made={...fakeCoach(),summary:()=>({storage:{base}}),watch:listener=>{heard=listener;return ()=>{heard=null;};}};made.dispose=()=>{made.disposed+=1;};return made;};
   const getItem=storage.getItem;
   storage.getItem=key=>{const value=getItem(key);if(key===PATH_READ_MARK+owner&&value&&crossed===0){crossed+=1;clock+=1000;storage.setItem(key,JSON.stringify({revision:1,sent:clock,path:'device'}));storage.setItem(NEXT_MARK+owner,JSON.stringify({went:true,path:'device',revision:1}));}return value;};
   const tabA=createAtlasNext({owner,storage,trail:line.trail,load:fakeLoader(slow).load,health:recorder(),now:()=>clock});
   try{
    const a=await tabA.practiceCoach(POOL);
    uploadCoach(a,'올리는 길 — A는 쓰기 문이 열려 있을 때 읽었다');
    assert.equal(crossed,0,'올리는 길 — 판을 정할 때는 표지를 적지 않는다');
    base=true;heard?.({kind:'receive'}); // A의 첫 받기가 요약을 받는다
    assert.equal(crossed,1,'올리는 길 — A의 ②와 ③ 사이에 B의 표지가 닿았다');
    assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1},'올리는 길 — ⑤가 A의 ③이 덮은 표지를 B의 판 · 길로 되돌렸다');
    await until(()=>a.disposed===1,2000); // ⑤가 A의 코치를 무른다
    assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:1,sent:clock,path:'device'},'올리는 길 — 표는 더 새 읽기 그대로다');
    const offline=createAtlasNext({owner,storage,trail:async()=>{throw NET();},load:fakeLoader().load,health:recorder(),now:()=>clock});
    try{
     assert.equal((await offline.practiceCoach(POOL))?.options.host.key,atlas.storeName({account:owner,revision:1,local:true}),'올리는 길 — 오프라인 재개는 그 판의 기기 저장소');
    }finally{offline.dispose();}
   }finally{tabA.dispose();}
  }
 }],
 ['i-F10 — 계정을 못 읽어 표지로 연 미확인 판은 같은 판의 계정 읽기가 표에 있으면 바뀐 표지를 제 길로 덮지 않고 물러 다시 정한다: 표지로 올리는 길을 연 사이 다른 탭이 읽어 기기 길로 적었으면 그 표지를 따른다(쓰는 차례 · 설계 주인 11-30 04시 반)',async()=>{
  const owner='acct-sc-i-f10',storage=memoryStorage([markAt(owner,'upload',1)]);
  // B가 적은 뒤의 표지 쓰기를 모두 적는다 — ⑤가 끝에 되돌려도, 그 전에 덮은 한순간을 본다.
  const marks=[];
  let watching=false;
  const setItem=storage.setItem;
  storage.setItem=(key,value)=>{if(watching&&key===NEXT_MARK+owner)marks.push(JSON.parse(value));setItem(key,value);};
  const held=gate();
  const loaderA=fakeLoader(()=>fakeCoach({base:true,ready:held.promise}));
  const tabA=createAtlasNext({owner,storage,trail:async()=>{throw NET();},load:loaderA.load,health:recorder()});
  const tabB=createAtlasNext({owner,storage,trail:accountLine({revision:1,learningSync:false}).trail,load:fakeLoader().load,health:recorder()});
  try{
   const asking=tabA.practiceCoach(POOL); // A는 계정을 못 읽어 표지의 올리는 길(판 1)을 연다 — 코치 준비가 늦는다
   await until(()=>loaderA.opened.length===1);
   assert.equal((await tabB.practiceCoach(POOL))?.options.host.guest,true,'B는 읽어 기기 길');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1});
   watching=true;
   held.resolve(); // A의 코치가 서고 첫 받기 확인이 표지를 적으려 한다
   const a=await asking;
   assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1},'읽기를 모르는 판은 계정 읽기가 적은 같은 판의 길을 덮지 않는다');
   assert.ok(marks.every(mark=>mark.path!=='upload'),'한순간도 덮지 않는다 — ⑤가 되돌리기 전에도(쓰는 차례가 먼저 막는다)');
   assert.equal(loaderA.opened[0].disposed,1,'표지로 연 올리는 길 코치는 물렀다');
   assert.equal(a?.options.host.key,atlas.storeName({account:owner,revision:1,local:true}),'다시 정해 표지의 기기 길을 연다');
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['i-F8 — 같은 길로 정한 두 탭(올리는 길 · 기기 길): 앞서 읽은 탭의 늦은 확인은 표지가 이미 같은 판의 같은 길이라 ①만 하고 물러서지 않는다. 표의 더 늦은 값도 덮지 않는다(쓰는 차례 · 설계 주인 11-30 04시 반)',async()=>{
  // 기기 길은 판을 내주기 전에 계정을 한 번 더 읽는다(lookAgain) — A의 읽기는 올리는 길 하나, 기기 길 둘이다.
  for(const [path,learningSync,reads,before] of [['upload',true,1,'device'],['device',false,2,'upload']]){
   let clock=Date.parse('2026-11-30T10:00:00+09:00');
   const owner=`acct-sc-i-f8-${path}`,storage=memoryStorage([markAt(owner,before,1)]),line=accountLine({revision:1,learningSync});
   const tA=scriptedTrail(line,['hold','line']);
   const loaderA=fakeLoader(()=>fakeCoach({base:true}));
   const tabA=createAtlasNext({owner,storage,trail:tA.trail,load:loaderA.load,health:recorder(),now:()=>clock});
   const tabB=createAtlasNext({owner,storage,trail:line.trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
   const guest=path==='device'?true:undefined;
   try{
    const asking=tabA.practiceCoach(POOL); // A의 계정 읽기가 떠난다
    await until(()=>tA.held.length===1);
    clock+=1000;
    const sentB=clock;
    const b=await tabB.practiceCoach(POOL);
    assert.ok(b,`${path} — B가 코치를 냈다(j 검수 아르곤 D-3)`);assert.equal(b.options.host.guest,guest,`${path} — B가 그 길로 표지를 적는다`);
    assert.deepEqual(markOf(storage,owner),{went:true,path,revision:1});
    clock+=1000;
    tA.release();
    const a=await asking;
    assert.ok(a,`${path} — A가 코치를 냈다`);assert.equal(a.options.host.guest,guest,`${path} — A도 같은 길`);
    assert.deepEqual([tA.reads,loaderA.opened.length,loaderA.opened[0].disposed],[reads,1,0],`${path} — 표지가 이미 같은 길이라 물러서지 않았다`);
    // 앞선 첫 읽기는 표의 더 늦은 값을 덮지 않는다. 기기 길은 A가 판을 내주기 전의 다시 보기가 B보다 늦게 떠나 그 읽기가 표를 맡는다(j 설계 검토 A3)
    assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:1,sent:path==='device'?clock:sentB,path},`${path} — 앞선 읽기는 표의 더 늦은 값을 덮지 않는다`);
   }finally{tabA.dispose();tabB.dispose();}
  }
  // ⑤ — A의 ②와 ③ 사이에 같은 판 같은 길로 정한 더 새 읽기가 닿아도, A의 ③은 같은 표지를 적을 뿐이라 되돌릴 것도 무를 것도 없다.
  {
   let clock=Date.parse('2026-11-30T10:00:00+09:00');
   const owner='acct-sc-i-f8-five',storage=memoryStorage([markAt(owner,'upload',1)]),line=accountLine({revision:1,learningSync:false});
   let crossed=0;
   const getItem=storage.getItem;
   storage.getItem=key=>{const value=getItem(key);if(key===PATH_READ_MARK+owner&&value&&crossed===0){crossed+=1;clock+=1000;storage.setItem(key,JSON.stringify({revision:1,sent:clock,path:'device'}));storage.setItem(NEXT_MARK+owner,JSON.stringify({went:true,path:'device',revision:1}));}return value;};
   const next=createAtlasNext({owner,storage,trail:line.trail,load:fakeLoader().load,health:recorder(),now:()=>clock});
   try{
    assert.equal((await next.practiceCoach(POOL))?.options.host.guest,true,'⑤ — 기기 길');
    assert.deepEqual([crossed,line.reads],[1,2],'⑤ — 판 정하기와 다시 보기의 두 읽기뿐이다(무르지 않았다)');
    assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1});
    assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:1,sent:clock,path:'device'},'⑤ — 더 새 읽기의 값이 표에 남는다');
   }finally{next.dispose();}
  }
 }],
 ['i-F9 — 판이 다른 짝: 앞선 판의 읽기를 한 탭의 ②와 ③ 사이에 더 새 판의 탭이 끼면, 앞선 판의 ③은 표지의 판을 내리지 못하고(끝 판 둘째 C와 같은 막이) ⑤가 더 새 판을 보고 코치를 물러 다시 읽는다 — 더 새 판의 읽기는 먼저 떠났어도 이긴다. 길이 같아도 앞선 판의 계획은 묵었으니 물러 더 새 판을 다시 읽는다(⑤ · 설계 주인 11-30 05시 50분)',async()=>{
  let clock=Date.parse('2026-11-30T10:00:00+09:00');
  const owner='acct-sc-i-f9',storage=memoryStorage([markAt(owner,'upload',1)]),line=accountLine({revision:1,learningSync:false});
  let crossed=0;
  const marks=[];
  const getItem=storage.getItem,setItem=storage.setItem;
  storage.setItem=(key,value)=>{if(key===NEXT_MARK+owner&&crossed)marks.push(JSON.parse(value));setItem(key,value);};
  storage.getItem=key=>{
   const value=getItem(key);
   // A의 ②(판 1 · 기기 길) 바로 뒤에 더 새 판(2)의 탭 B가 표와 표지를 적는다 — B의 읽기는 A보다 먼저 떠났다. 계정은 판 2의 올리는 길로 간다.
   if(key===PATH_READ_MARK+owner&&value&&crossed===0){crossed+=1;setItem(key,JSON.stringify({revision:2,sent:clock-500,path:'upload'}));setItem(NEXT_MARK+owner,JSON.stringify({went:true,path:'upload',revision:2}));line.revision=2;line.learningSync=true;clock+=1000;}
   return value;
  };
  const loader=fakeLoader(()=>fakeCoach({base:true}));
  const next=createAtlasNext({owner,storage,trail:line.trail,load:loader.load,health:recorder(),now:()=>clock});
  try{
   const coach=await next.practiceCoach(POOL);
   assert.equal(crossed,1,'A의 ②와 ③ 사이에 판 2의 표지가 닿았다');
   assert.ok(marks.length>0&&marks.every(mark=>mark.revision===2&&mark.path==='upload'),'앞선 판의 ③ · ⑤가 적은 표지도 판 2의 올리는 길이다 — 판을 내리지 않는다');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:2});
   assert.equal(loader.opened.length,1,'판 1의 기기 길 코치는 열지 않았다');
   assert.equal(coach?.options,loader.opened[0].options,'다시 읽어 판 2의 올리는 길 코치를 연다');
   assert.equal(coach.options.host.guest,undefined);
   assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:2,sent:clock,path:'upload'},'판 2의 다시 읽기가 표를 맡는다');
  }finally{next.dispose();}
  // 같은 길 — 판 2의 탭도 기기 길이다. 되돌림은 같은 표지라 아무것도 바꾸지 않지만, 판 1의 계획은 묵었으니 물러 판 2를 다시 읽는다.
  {
   let clock=Date.parse('2026-11-30T10:00:00+09:00');
   const owner='acct-sc-i-f9-same',storage=memoryStorage([markAt(owner,'upload',1)]),line=accountLine({revision:1,learningSync:false});
   let crossed=0;
   const marks=[];
   const getItem=storage.getItem,setItem=storage.setItem;
   storage.setItem=(key,value)=>{if(key===NEXT_MARK+owner&&crossed)marks.push(JSON.parse(value));setItem(key,value);};
   storage.getItem=key=>{const value=getItem(key);if(key===PATH_READ_MARK+owner&&value&&crossed===0){crossed+=1;setItem(key,JSON.stringify({revision:2,sent:clock-500,path:'device'}));setItem(NEXT_MARK+owner,JSON.stringify({went:true,path:'device',revision:2}));line.revision=2;clock+=1000;}return value;};
   const next=createAtlasNext({owner,storage,trail:line.trail,load:fakeLoader().load,health:recorder(),now:()=>clock});
   try{
    const coach=await next.practiceCoach(POOL);
    assert.equal(crossed,1,'같은 길 — A의 ②와 ③ 사이에 판 2의 표지가 닿았다');
    assert.ok(marks.length>0&&marks.every(mark=>mark.revision===2&&mark.path==='device'),'같은 길 — 앞선 판의 ③ · ⑤도 판 2의 기기 길을 적는다');
    assert.equal(coach?.options.host.key,atlas.storeName({account:owner,revision:2,local:true}),'같은 길 — 판 1의 코치를 두지 않고 판 2를 다시 읽어 연다');
    assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:2,sent:clock,path:'device'},'같은 길 — 판 2의 다시 읽기가 표를 맡는다');
   }finally{next.dispose();}
  }
 }],
 ['i-F11 — ⑤의 다시 적기(두 방향 · 설계 주인 11-30 06시 10분): 더 새 읽기를 한 탭 B의 ③ 뒤 ⑤의 읽기 전에, 앞선 읽기를 한 탭 A가 ①을 엇갈려 써 표와 표지를 앞선 값으로 바꾸면 B의 ⑤가 표가 앞선 것을 보고 제 값을 다시 적는다 — 표 먼저, 표지 다음, 한 번. 다시 적기는 망 없이 그 자리에서 해 오프라인 재개도 B의 길이다. 엇갈림이 없으면 ⑤는 아무것도 적지 않는다(기기 길 · 올리는 길). 앞선 탭 A는 그 뒤 ②나 ⑤에서 표가 저보다 새것을 보고 물러나 B의 길을 다시 읽는다',async()=>{
  for(const way of ['device','upload'])for(const cross of [true,false]){
   const clock=Date.parse('2026-11-30T10:00:00+09:00');
   const other=way==='device'?'upload':'device',label=cross?way:`${way} · 엇갈림 없음`;
   const owner=`acct-sc-i-f11-${way}-${cross}`,storage=memoryStorage([markAt(owner,other,1)]),line=accountLine({revision:1,learningSync:way==='upload'});
   let base=false,heard=null,marked=false;
   const slow=()=>{const made={...fakeCoach(),summary:()=>({storage:{base}}),watch:listener=>{heard=listener;return ()=>{heard=null;};}};made.dispose=()=>{made.disposed+=1;};return made;};
   const after=[];
   const setItem=storage.setItem;
   storage.setItem=(key,value)=>{
    const name=key===PATH_READ_MARK+owner?'표':key===NEXT_MARK+owner?'표지':null;
    if(name&&marked)after.push([name,JSON.parse(value)]);
    setItem(key,value);
    if(name==='표지'&&!marked&&JSON.parse(value).path===way){
     marked=true; // B의 ③
     // ⑤의 읽기 전에 A의 ①쓰기와 ③이 닿는다 — A는 B보다 1초 먼저 떠난 읽기로 다른 길을 정했다.
     if(cross){setItem(PATH_READ_MARK+owner,JSON.stringify({revision:1,sent:clock-1000,path:other}));setItem(NEXT_MARK+owner,JSON.stringify({went:true,path:other,revision:1}));}
    }
   };
   const tabB=createAtlasNext({owner,storage,trail:line.trail,load:fakeLoader(slow).load,health:recorder(),now:()=>clock});
   try{
    const b=await tabB.practiceCoach(POOL);
    if(way==='upload'){base=true;heard?.({kind:'receive'});} // 올리는 길은 첫 받기가 표지를 적는다
    assert.equal(marked,true,`${label} — B가 ③을 지났다`);
    assert.deepEqual(after,cross?[['표',{revision:1,sent:clock,path:way}],['표지',{went:true,path:way,revision:1}]]:[],`${label} — ⑤는 앞선 값을 보면 표 먼저 표지 다음으로 한 번 다시 적고, 제 값이면 아무것도 적지 않는다`);
    assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:1,sent:clock,path:way},`${label} — 표는 B의 읽기다`);
    assert.deepEqual(markOf(storage,owner),{went:true,path:way,revision:1},`${label} — 표지는 B의 길이다`);
    await new Promise(resolve=>setTimeout(resolve,30));
    assert.equal(b.disposed,0,`${label} — B는 코치를 무르지 않는다`);
    const offline=createAtlasNext({owner,storage,trail:async()=>{throw NET();},load:fakeLoader().load,health:recorder(),now:()=>clock});
    try{
     const kept=await offline.practiceCoach(POOL);
     if(way==='device')assert.equal(kept?.options.host.key,atlas.storeName({account:owner,revision:1,local:true}),`${label} — 오프라인 재개는 B의 기기 저장소`);
     else assert.equal(typeof kept?.options.host.transport?.get,'function',`${label} — 오프라인 재개는 B의 올리는 길`);
    }finally{offline.dispose();}
   }finally{tabB.dispose();}
  }
  // 앞선 탭 A의 갈래 — A의 늦은 ①쓰기가 B의 항목을 덮고 B의 ⑤가 다시 적으면, A는 ②나 ⑤에서 표가 저보다 새것을 보고 물러나 B의 길을 다시 읽는다.
  // A는 쓰기 문이 닫혔을 때 읽어 기기 길이다. B는 쓰기 문이 열린 뒤 1초 늦게 읽어 올리는 길이고, B의 걸음은 A의 저장소 걸음 사이에 넣는다.
  // 그물 갈래 — B의 걸음이 A의 끝 그물이 길 표를 읽기 전에 닿으면 A는 그물에서 물러나 쓰는 차례에 들지 않는다(끝 그물의 길 표 — 설계 주인
  // 11-30 21시 20분). 끝 그물이 표를 먼저 읽으므로 ② · ⑤ 갈래는 A의 ①읽기(stampPath)를 짚어 B를 넣는다(앞에는 A의 첫 표 읽기가 ①이었다).
  for(const at of ['그물','②','⑤']){
   let clock=Date.parse('2026-11-30T10:00:00+09:00');
   const owner=`acct-sc-i-f11-a${at==='그물'?'n':at==='②'?2:5}`,storage=memoryStorage([markAt(owner,'upload',1)]),line=accountLine({revision:1,learningSync:false});
   const tableB=JSON.stringify({revision:1,sent:clock+1000,path:'upload'}),markB=JSON.stringify({went:true,path:'upload',revision:1});
   const getItem=storage.getItem,setItem=storage.setItem;
   const writeB=()=>{setItem(PATH_READ_MARK+owner,tableB);setItem(NEXT_MARK+owner,markB);};
   let step=0;
   const marks=[];
   storage.getItem=key=>{
    // 그물: A의 첫 표 읽기(끝 그물) 바로 앞에 쓰기 문이 열리고 B가 ①~③을 마친다.
    if(key===PATH_READ_MARK+owner&&step===0&&at==='그물'){step=1;line.learningSync=true;clock+=1000;writeB();return getItem(key);}
    const value=getItem(key);
    // ② · ⑤: A의 ①읽기 바로 뒤 — 쓰기 문이 열리고, B가 ①을 쓰고 ②를 지나 ③으로 표지를 적는다.
    if(key===PATH_READ_MARK+owner&&step===0&&at!=='그물'&&new Error().stack.includes('stampPath')){step=1;line.learningSync=true;clock+=1000;writeB();}
    return value;
   };
   storage.setItem=(key,value)=>{
    if(key===NEXT_MARK+owner)marks.push(JSON.parse(value).path);
    setItem(key,value);
    // B의 ⑤ — A의 ①쓰기(②에서 물러나는 갈래)나 ③(⑤에서 물러나는 갈래) 뒤에, B가 표를 다시 읽어 앞선 값을 보고 제 값을 다시 적는다.
    const after=at==='②'?key===PATH_READ_MARK+owner:key===NEXT_MARK+owner&&JSON.parse(value).path==='device';
    if(step===1&&after){step=2;writeB();}
   };
   const loader=fakeLoader(()=>fakeCoach({base:true}));
   const tabA=createAtlasNext({owner,storage,trail:line.trail,load:loader.load,health:recorder(),now:()=>clock});
   try{
    const a=await tabA.practiceCoach(POOL);
    assert.equal(step,at==='그물'?1:2,at==='그물'?'A 그물 — B의 ①~③이 A의 끝 그물 앞에 들었다':`A ${at} — B의 ①~③과 ⑤가 A의 걸음 사이에 들었다`);
    if(at==='그물')assert.deepEqual(marks,[],'A 그물 — 끝 그물에서 물러나 표지를 적지 않는다');
    else if(at==='②')assert.ok(!marks.includes('device'),'A ② — ②에서 B의 값을 보고 물러나 기기 길 표지를 적지 않는다');
    else assert.ok(marks[0]==='device'&&marks.length>1&&marks.slice(1).every(path=>path==='upload'),`A ⑤ — ③에서 적은 기기 길 표지를 ⑤에서 B의 길로 되돌린다: ${marks.join(' → ')}`);
    assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:1},`A ${at} — 표지는 B의 길이다`);
    assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),JSON.parse(tableB),`A ${at} — 표는 B의 읽기다`);
    assert.equal(loader.opened.length,1,`A ${at} — 기기 길 코치는 열지 않았다`);
    assert.equal(typeof a?.options.host.transport?.get,'function',`A ${at} — 물러 다시 읽어 B의 올리는 길을 연다`);
   }finally{tabA.dispose();}
  }
 }],
 ['j-1 — 표지로 연 미확인 판을 뒤의 계정 읽기가 확인하면 그 읽기의 떠난 때로 쓰는 차례를 곧바로 밟는다: 앞서 읽고 판 견줌을 기다리던 탭의 기기 길이 그 뒤에 표지를 차지하지 못한다 — 확인하는 세 자리(표지로 연 나르개 · 셸 알림의 다시 읽기 · 다음 연습의 다시 보기)를 한 틀로 돈다(F1485 · 5-3 ② i 검수 GPT 묶음 F · 설계 주인 11-30 08시 반 뿌리 다)',async()=>{
  for(const way of ['carrier','notice','look']){
   let clock=Date.parse('2026-11-30T10:00:00+09:00');
   const owner=`acct-sc-j-1-${way}`,storage=memoryStorage([markAt(owner,'upload',1)]),line=accountLine({revision:1,learningSync:false}),held=gate();
   // A — 쓰기 문이 닫혔을 때 읽어 기기 길이고, 판 견줌(마지막 비우기 읽기)에서 멈춘다.
   const trailA=async()=>({...(await line.trail()),lastClear:async()=>{await held.promise;return lastClearAnswer(1,0)();}});
   const tabA=createAtlasNext({owner,storage,trail:trailA,load:fakeLoader().load,health:recorder(),now:()=>clock});
   // B — 첫 계정 읽기가 망 오류라 표지의 올리는 길(미확인)을 연다. 그 뒤 확인하는 자리 하나가 계정을 다시 읽어 그 판을 확인한다.
   let downB=true;
   // 확인 읽기가 도는 사이 시계가 간다 — 표에는 도착한 때가 아니라 떠난 때가 들어야 한다(j 검수 아르곤 D-2)
   const trailB=async()=>{if(downB)throw NET();const got=await line.trail();clock+=500;return got;};
   const tabB=createAtlasNext({owner,storage,trail:trailB,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
   try{
    const asking=tabA.practiceCoach(POOL);
    await until(()=>line.reads>=2); // A의 판 정하기 읽기와 다시 보기 읽기
    clock+=1000;
    const b=await tabB.practiceCoach(POOL);
    assert.equal(typeof b?.options.host.transport?.get,'function',`${way}: B는 표지의 올리는 길(미확인)을 연다`);
    clock+=1000;line.learningSync=true;downB=false; // 서버가 쓰기 문을 열고, B가 다시 닿는다
    const reads=line.reads,left=clock;
    if(way==='carrier')await b.options.host.transport.get(0); // B의 나르개가 계정을 다시 읽어 판을 확인한다
    else if(way==='notice'){ // 셸 알림의 다시 읽기가 판을 확인한다
     b.options.host.onAccount({kind:'other'});
     await until(()=>line.reads>reads);await settle();
    }else assert.equal(typeof (await tabB.practiceCoach(POOL))?.options.host.transport?.get,'function','look: 다음 연습의 다시 보기가 판을 확인하고 올리는 길 그대로다');
    assert.ok(clock>left,`${way}: 확인 읽기가 도는 사이 시계가 갔다`);
    assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)??'null'),{revision:1,sent:left,path:'upload'},`${way}: 확인한 읽기의 떠난 때(도착한 때가 아니다)가 표에 든다`);
    held.resolve(); // A의 판 견줌이 끝나 쓰는 차례를 밟는다
    const a=await asking;
    assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:1},`${way}: 앞서 읽은 A의 기기 길이 표지를 차지하지 않는다`);
    assert.equal(typeof a?.options.host.transport?.get,'function',`${way}: A는 물러 다시 읽어 올리는 길로 간다`);
   }finally{tabA.dispose();tabB.dispose();}
  }
 }],
 ['j-2 — 같은 밀리초에 떠난 두 읽기가 길만 다르면 내 읽기가 아니다: ③에서 표가 같은 판 · 같은 때 · 다른 길이면 물러서고, ⑤에서 그 값을 보면 표가 이겨 표지를 표의 길로 두고 무른다 — 다시 적기 갈래로 떨어지지 않는다(F1816 · 5-3 ② i 검수 GPT 묶음 F · 설계 주인 11-30 08시 반 뿌리 나)',async()=>{
  for(const at of ['③','⑤']){
   const clock=Date.parse('2026-11-30T10:00:00+09:00');
   const owner=`acct-sc-j-2-${at==='③'?3:5}`,storage=memoryStorage([markAt(owner,'upload',1)]),line=accountLine({revision:1,learningSync:false});
   const tableB=JSON.stringify({revision:1,sent:clock,path:'upload'}),markB=JSON.stringify({went:true,path:'upload',revision:1});
   const setItem=storage.setItem;
   let step=0;
   const marks=[];
   storage.setItem=(key,value)=>{
    if(key===NEXT_MARK+owner)marks.push(JSON.parse(value).path);
    setItem(key,value);
    // B — A와 같은 밀리초에 떠난 읽기가 올리는 길을 정해, A의 ①쓰기(③ 갈래)나 ③(⑤ 갈래) 뒤에 표와 표지를 적는다.
    const after=at==='③'?key===PATH_READ_MARK+owner:key===NEXT_MARK+owner&&JSON.parse(value).path==='device';
    if(step===0&&after){step=1;setItem(PATH_READ_MARK+owner,tableB);setItem(NEXT_MARK+owner,markB);line.learningSync=true;}
   };
   const tabA=createAtlasNext({owner,storage,trail:line.trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
   try{
    const a=await tabA.practiceCoach(POOL);
    assert.equal(step,1,`${at} — B의 표와 표지가 닿았다`);
    assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:1},`${at} — 표지는 B의 길이다`);
    assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),JSON.parse(tableB),`${at} — 표는 B의 값 그대로다(다시 적기로 덮지 않는다)`);
    if(at==='③')assert.ok(!marks.includes('device'),'③ — A는 같은 때의 다른 길을 제 읽기로 보지 않아 기기 길 표지를 적지 않는다');
    assert.equal(typeof a?.options.host.transport?.get,'function',`${at} — A는 물러 다시 읽어 올리는 길로 간다`);
   }finally{tabA.dispose();}
  }
 }],
 ['j-8 — 판을 내줄 때마다 이 문서가 본 가장 새 판으로 본 판(seen)을 다시 올린다: 다른 탭의 앞선 쓰기가 seen을 덮어 내렸어도 다음 연습에서 되살린다 — 남는 창은 한계 잣대 15(F438 · 5-3 ② i 검수 GPT 묶음 F · 설계 주인 11-30 08시 반 뿌리 나)',async()=>{
  const owner='acct-sc-j-8',storage=memoryStorage([markAt(owner,'upload',2)]);
  const next=createAtlasNext({owner,storage,trail:accountLine({revision:2}).trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder()});
  try{
   assert.ok(await next.practiceCoach(POOL),'판 2의 올리는 길');
   assert.equal(JSON.parse(storage.getItem(SEEN_MARK+owner)).seen,2,'판 2를 본 판으로 적었다');
   storage.setItem(SEEN_MARK+owner,JSON.stringify({account:owner,seen:1})); // 다른 탭이 앞서 읽은 판 1로 덮었다
   await next.practiceCoach(POOL);
   assert.equal(JSON.parse(storage.getItem(SEEN_MARK+owner)).seen,2,'다음 연습에서 이 문서가 본 판 2로 되살린다');
  }finally{next.dispose();}
 }],
 ['j-13 — 판 정하기가 계정 읽기를 기다리는 사이 다른 탭이 같은 판의 다른 길을 확인하면, 그 읽기가 망 오류로 끝난 뒤 앞서 읽은 표지가 아니라 지금 표지로 연다(i 검수 GI1352 · 같은 종류 훑기 셋째 (가))',async()=>{
  let clock=Date.parse('2026-11-30T11:00:00+09:00');
  const owner='acct-sc-j-13',storage=memoryStorage([markAt(owner,'device',1)]),line=accountLine({revision:1,learningSync:false}),held=gate();
  // A — 표지(기기 길 판 1)를 읽고 계정 읽기를 기다린다. 그 읽기와 뒤의 읽기는 망 오류다.
  let readsA=0;
  const trailA=async()=>{readsA+=1;if(readsA===1)await held.promise;throw NET();};
  const tabA=createAtlasNext({owner,storage,trail:trailA,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
  const tabB=createAtlasNext({owner,storage,trail:line.trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
  try{
   const asking=tabA.practiceCoach(POOL);
   await until(()=>readsA===1);
   clock+=1000;line.learningSync=true; // 서버가 같은 판의 쓰기 문을 열었다
   const b=await tabB.practiceCoach(POOL);
   assert.equal(typeof b?.options.host.transport?.get,'function','B는 열린 뒤 읽어 올리는 길');
   assert.equal(markOf(storage,owner).path,'upload','B가 같은 판의 올리는 길 표지를 적었다');
   held.resolve(); // A의 읽기가 망 오류로 끝난다
   const a=await asking;
   assert.notEqual(a?.options.host.guest,true,'A는 앞서 읽은 기기 길 표지로 열지 않는다');
   assert.equal(typeof a?.options.host.transport?.get,'function','A는 지금 표지(같은 판의 올리는 길)로 연다');
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['j-14 — 올리는 길의 첫 받기를 기다리는 사이 다른 탭이 같은 판의 기기 길로 「새 길 간 적 있음」을 적었으면, 첫 받기가 요약을 못 받아도 그 표지를 올리는 길로 덮지 않는다: 새 길에 간 계정의 규칙대로 요약을 받은 뒤에 옮긴다(같은 종류 훑기 셋째 (나) · GE2 규칙)',async()=>{
  let clock=Date.parse('2026-11-30T11:00:00+09:00');
  const owner='acct-sc-j-14',storage=memoryStorage(),gB=gate(),gA=gate();let readsB=0,startedA=false;
  const lineA=accountLine({revision:1,learningSync:false});
  const lineB=accountLine({revision:1,learningSync:false});
  // B의 다시 보기 읽기(둘째)를 붙든다 — B의 두 읽기 모두 서버가 쓰기 문을 열기 전에 떠난다(다시 보기도 길 표에 든다 — j 설계 검토 A3)
  const trailB=async()=>{readsB+=1;const got=await lineB.trail();if(readsB===2)await gB.promise;return got;};
  const tabB=createAtlasNext({owner,storage,trail:trailB,load:fakeLoader().load,health:recorder(),now:()=>clock});
  // A의 코치 — 첫 받기를 붙들었다가 요약을 못 받는다(새 길 계정 저장소가 아직 비었다)
  const syncing=()=>{const made=fakeCoach({base:false});made.synced=async()=>{startedA=true;await gA.promise;return {ok:false};};return made;};
  const tabA=createAtlasNext({owner,storage,trail:lineA.trail,load:fakeLoader(syncing).load,health:recorder(),now:()=>clock});
  try{
   const askingB=tabB.practiceCoach(POOL); // B가 먼저 읽어 기기 길 — 다시 보기 읽기를 붙든다
   await until(()=>readsB===2);
   clock+=1000;lineA.learningSync=true; // 서버가 같은 판의 쓰기 문을 열었다 — B의 읽기(판 정하기 · 다시 보기)는 그 전에 떠났다
   const askingA=tabA.practiceCoach(POOL); // A는 더 늦게 읽어 올리는 길 — 표지에 「간 적 있음」이 아직 없어 첫 받기를 기다린다
   await until(()=>startedA);
   gB.resolve();
   assert.equal((await askingB)?.options.host.guest,true,'B는 기기 길');
   assert.equal(markOf(storage,owner).path,'device','B가 같은 판의 기기 길로 「새 길 간 적 있음」을 적었다');
   gA.resolve(); // A의 첫 받기가 요약을 못 받는다
   const a=await askingA;
   assert.equal(typeof a?.options.host.transport?.get,'function','A는 새 길에 간 계정이라 요약 없이도 올리는 길로 연다');
   assert.equal(markOf(storage,owner).path,'device','요약을 받기 전에는 같은 판의 기기 길 표지를 올리는 길로 덮지 않는다');
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['j-16 — 판 정하기가 같은 판의 닫힌 올리는 길 줄을 직접 읽으면 그 판의 올리는 길을 울타리로 넣는다: 기기 길 표지를 적기 전에 멈추고 다음 계정 읽기가 망 오류여도 표지의 올리는 길로 열지 않는다(GE2 고침 1의 넷째 자리 · 카본 F1363)',async()=>{
  const owner='acct-sc-j-16',storage=memoryStorage([markAt(owner,'upload',1)]);
  let offline=false,tries=0;
  const line=accountLine({revision:1,learningSync:false}); // 같은 판에서 쓰기 문이 닫혔다 — 기기 길이다
  const trail=async()=>{tries+=1;if(offline)throw NET();return line.trail();};
  // 엔진(기기 길 저장소 이름)을 처음 한 번 못 받는다 — 기기 길 표지를 적기 전에 판 정하기가 멈춘다. 그 뒤로는 받는다.
  const ok=fakeLoader(()=>fakeCoach({base:true}));let loads=0;
  const load=async(...args)=>{loads+=1;if(loads===1)throw Object.assign(Error('offline'),{reason:'IMPORT'});return ok.load(...args);};
  const next=createAtlasNext({owner,storage,trail,load,health:recorder()});
  try{
   // 거부를 삼키지 않는다 — 연습 길은 엔진을 못 받거나 망 오류여도 예외 없이 null로 풀린다(j 검수 GPT D-2 · 아르곤 D-4)
   assert.equal(await next.practiceCoach(POOL),null,'엔진을 못 받아 이번은 못 연다');
   assert.deepEqual([line.reads,loads],[1,1],'닫힌 올리는 길 줄을 읽고 엔진 받기에서 멈췄다');
   assert.equal(markOf(storage,owner).path,'upload','기기 길 표지를 적지 못했다 — 표지는 앞의 올리는 길이다');
   offline=true;
   const before=tries;
   assert.equal(await next.practiceCoach(POOL),null,'이 문서가 같은 판의 올리는 길이 닫힌 것을 보았다 — 망 오류여도 표지의 올리는 길로 열지 않는다');
   assert.ok(tries>before,'둘째 연습은 계정을 다시 읽으려다 망 오류를 받았다');
   assert.equal(ok.opened.length,0,'코치를 열지 않았다');
  }finally{next.dispose();}
 }],
 ['j-13b — 표지로 기기 길을 여는 판 정하기가 엔진을 기다리는 사이 다른 탭이 표지를 같은 판의 올리는 길로 바꾸면, 기다린 뒤의 표지로 다시 고른다(같은 종류 훑기 셋째 (가))',async()=>{
  const owner='acct-sc-j-13b',storage=memoryStorage([markAt(owner,'device',1)]),held=gate();
  let loads=0;
  const ok=fakeLoader(()=>fakeCoach({base:true}));
  // 계정은 늘 망 오류다 — 표지로 연다. 엔진 받기는 처음 한 번 붙든다.
  const load=async(...args)=>{loads+=1;if(loads===1)await held.promise;return ok.load(...args);};
  const next=createAtlasNext({owner,storage,trail:async()=>{throw NET();},load,health:recorder()});
  try{
   const asking=next.practiceCoach(POOL);
   await until(()=>loads===1);
   storage.setItem(NEXT_MARK+owner,JSON.stringify({went:true,path:'upload',revision:1})); // 다른 탭이 같은 판의 올리는 길을 확인했다
   held.resolve();
   const a=await asking;
   assert.notEqual(a?.options.host.guest,true,'앞서 읽은 기기 길 표지로 열지 않는다');
   assert.equal(typeof a?.options.host.transport?.get,'function','기다린 뒤의 표지(같은 판의 올리는 길)로 연다');
  }finally{next.dispose();}
 }],
 ['j-14b — 판을 정한 뒤 코치를 준비하는 사이 다른 탭이 같은 판의 기기 길로 「새 길 간 적 있음」을 적었으면, 첫 받기를 기다리지 않고 새 길에 간 계정의 규칙으로 연다(같은 종류 훑기 셋째 (나))',async()=>{
  const owner='acct-sc-j-14b',storage=memoryStorage(),ready=gate();
  const line=accountLine({revision:1});
  const made=fakeCoach({base:false,ready:ready.promise,synced:{ok:false,kind:'offline',code:'NETWORK'}});
  const loader=fakeLoader(()=>made);
  const next=createAtlasNext({owner,storage,trail:line.trail,load:loader.load,health:recorder()});
  try{
   const asking=next.practiceCoach(POOL);
   await until(()=>loader.opened.length===1); // 올리는 길 코치를 짓고 준비를 기다린다
   storage.setItem(NEXT_MARK+owner,JSON.stringify({went:true,path:'device',revision:1})); // 다른 탭이 같은 판의 기기 길로 적었다
   ready.resolve();
   const a=await asking;
   assert.equal(typeof a?.options.host.transport?.get,'function','새 길에 간 계정이라 요약 없이도 올리는 길로 연다');
   assert.equal(made.syncedCalls,0,'첫 받기를 기다리지 않는다');
   assert.equal(markOf(storage,owner).path,'device','요약을 받기 전에는 같은 판의 기기 길 표지를 덮지 않는다');
  }finally{next.dispose();}
 }],
 ['j-13c — 판 정하기가 앞서 읽은 표지가 올리는 길이고, 계정 읽기를 기다리는 사이 다른 탭이 같은 판의 기기 길을 확인하면, 그 읽기가 망 오류로 끝난 뒤 지금 표지(같은 판의 기기 길)로 연다: 표지의 올리는 길 갈래는 엔진을 기다리지 않아 뒤의 다시 읽기가 없다. 그래서 계정 읽기가 실패한 뒤의 표지로 여는 고침만 이 방향을 지킨다(i 검수 GI1352 · 같은 종류 훑기 셋째 (가) — j-13의 반대 방향)',async()=>{
  let clock=Date.parse('2026-11-30T11:00:00+09:00');
  const owner='acct-sc-j-13c',storage=memoryStorage([markAt(owner,'upload',1)]),line=accountLine({revision:1,learningSync:false}),held=gate();
  // A — 표지(올리는 길 판 1)를 읽고 계정 읽기를 기다린다. 그 읽기와 뒤의 읽기는 망 오류다. A의 코치는 아직 요약이 없다 — 요약이 있으면 길 표지의
  // 문(takePath)이 앞서 읽은 올리는 길을 물러 다시 정해 이 고침 없이도 기기 길에 닿는다. 요약이 없으면 같은 판의 기기 길 표지는 요약을 기다려
  // 옮기므로(wentBefore), 앞서 읽은 표지로 연 A는 그 올리는 길에 남는다.
  let readsA=0;
  const trailA=async()=>{readsA+=1;if(readsA===1)await held.promise;throw NET();};
  const loaderA=fakeLoader(()=>fakeCoach({base:false}));
  const tabA=createAtlasNext({owner,storage,trail:trailA,load:loaderA.load,health:recorder(),now:()=>clock});
  const tabB=createAtlasNext({owner,storage,trail:line.trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
  try{
   const asking=tabA.practiceCoach(POOL);
   await until(()=>readsA===1);
   clock+=1000; // 서버는 이 판의 쓰기 문이 닫혔다 — B는 더 늦게 읽어 같은 판의 기기 길이다
   const b=await tabB.practiceCoach(POOL);
   assert.equal(b?.options.host.guest,true,'B는 같은 판의 기기 길');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1},'B가 같은 판의 기기 길 표지를 적었다');
   held.resolve(); // A의 읽기가 망 오류로 끝난다
   const a=await asking;
   assert.equal(a?.options.host.guest,true,'A는 지금 표지(같은 판의 기기 길)로 연다');
   assert.notEqual(typeof a?.options.host.transport?.get,'function','A는 앞서 읽은 올리는 길 표지로 열지 않는다');
   // 마지막 코치만 보면 앞서 읽은 올리는 길 코치를 열었다가 무르고 기기 길을 돌려줘도 지난다 — 로더가 연 목록을 본다(k 검수 GPT D).
   assert.deepEqual(loaderA.opened.map(made=>(made.options.host.guest===true?'device':'upload')),['device'],'A는 올리는 길 코치를 연 적이 없다');
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['j-20 — 확인한 판도 끝 그물에서 디스크의 본 판(seen)과 견준다: 확인한 기기 길 판 1이 판 견줌을 기다리는 사이 다른 탭이 판 2를 읽어 seen을 올리면 판 1 코치를 내주지 않는다(j 검수 J648)',async()=>{
  const owner='acct-sc-j-20',storage=memoryStorage(),held=gate();let clears=0;
  const line=accountLine({revision:1,learningSync:false}); // 쓰기 문이 닫혔다 — 기기 길이다
  const trail=async()=>({...(await line.trail()),lastClear:async()=>{clears+=1;if(clears===1)await held.promise;return lastClearAnswer(1,0)();}});
  const loader=fakeLoader();
  const next=createAtlasNext({owner,storage,trail,load:loader.load,health:recorder()});
  try{
   const asking=next.practiceCoach(POOL);
   await until(()=>clears===1); // 판 1을 읽어 확인하고 판 견줌(마지막 비우기 읽기)을 기다린다
   storage.setItem(SEEN_MARK+owner,JSON.stringify({account:owner,seen:2})); // 그사이 다른 탭이 판 2를 읽었다
   held.resolve();
   assert.equal(await asking,null,'판 2보다 앞선 판 1의 코치를 내주지 않는다 — 이번은 못 연다');
   assert.equal(loader.opened.filter(coach=>!coach.disposed).length,0,'열린 판 1 코치가 남지 않는다');
  }finally{next.dispose();}
 }],
 ['j-21 — 「간 적 있음」 규칙으로 여는 올리는 길이 같은 판의 기기 길 표지 때문에 표지 쓰기를 미루기 전에 길 표를 본다: 코치 준비를 기다리는 사이 다른 탭이 더 늦은 읽기로 기기 길을 확인했으면 무르고 그 코치를 내주지 않는다(j 검수 F1875)',async()=>{
  let clock=Date.parse('2026-11-30T11:00:00+09:00');
  const owner='acct-sc-j-21',storage=memoryStorage(),ready=gate();
  const lineA=accountLine({revision:1}),lineB=accountLine({revision:1,learningSync:false});
  let first=null;
  const loaderA=fakeLoader(()=>{const coach=fakeCoach({base:false,ready:first?undefined:ready.promise,synced:{ok:false,kind:'offline',code:'NETWORK'}});first??=coach;return coach;});
  const tabA=createAtlasNext({owner,storage,trail:lineA.trail,load:loaderA.load,health:recorder(),now:()=>clock});
  const tabB=createAtlasNext({owner,storage,trail:lineB.trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
  try{
   const askingA=tabA.practiceCoach(POOL); // T0: A가 읽어 올리는 길 — 코치 준비를 붙든다
   await until(()=>first!==null);await settle();
   clock+=1000;
   assert.equal((await tabB.practiceCoach(POOL))?.options.host.guest,true,'T1: B는 같은 판의 기기 길(쓰기 문 닫힘)을 확인해 표와 표지를 적는다');
   ready.resolve();
   const a=await askingA;
   assert.equal(first.disposed,1,'A의 올리는 길 코치는 물렀다');
   assert.ok(a===null||a.options!==first.options,'A는 더 늦은 기기 길 읽기에 진 코치를 내주지 않는다');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1},'표지는 B가 확인한 기기 길 그대로다');
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['j-21b — 첫 받기가 실패한 뒤 「간 적 있음」을 보고 여는 갈래도 같다: 첫 받기를 기다리는 사이 다른 탭이 더 늦은 읽기로 같은 판의 기기 길을 확인했으면 무르고 그 코치를 내주지 않는다(j 검수 F1863)',async()=>{
  let clock=Date.parse('2026-11-30T11:00:00+09:00');
  const owner='acct-sc-j-21b',storage=memoryStorage(),held=gate();
  const lineA=accountLine({revision:1}),lineB=accountLine({revision:1,learningSync:false});
  let first=null;
  const loaderA=fakeLoader(()=>{const coach=fakeCoach({base:false,synced:{ok:false,kind:'offline',code:'NETWORK'}});if(!first){first=coach;coach.synced=async()=>{coach.syncedCalls+=1;await held.promise;return {ok:false,kind:'offline',code:'NETWORK'};};}return coach;});
  const tabA=createAtlasNext({owner,storage,trail:lineA.trail,load:loaderA.load,health:recorder(),now:()=>clock});
  const tabB=createAtlasNext({owner,storage,trail:lineB.trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
  try{
   const askingA=tabA.practiceCoach(POOL); // T0: A가 읽어 올리는 길 — 첫 받기를 붙든다
   await until(()=>first?.syncedCalls===1);
   clock+=1000;
   assert.equal((await tabB.practiceCoach(POOL))?.options.host.guest,true,'T1: B는 같은 판의 기기 길을 확인해 표와 표지를 적는다');
   held.resolve(); // A의 첫 받기가 망 오류로 끝난다 — 「간 적 있음」(B의 표지)을 보고 여는 갈래로 간다
   const a=await askingA;
   assert.equal(first.disposed,1,'A의 올리는 길 코치는 물렀다');
   assert.ok(a===null||a.options!==first.options,'A는 그 코치를 내주지 않는다');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1},'표지는 B가 확인한 기기 길 그대로다');
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['j-22 — 표지로 연 올리는 길 나르개의 확인 읽기는 하나다: 받기와 올리기가 겹쳐 불러도 계정을 한 번 읽어 함께 기다리고, 확인한 뒤의 부름은 다시 읽지 않는다(j 검수 F1468 · I1468)',async()=>{
  const owner='acct-sc-j-22',storage=memoryStorage([markAt(owner,'upload',1)]),held=gate();
  const open=accountLine({revision:1});
  let n=0;
  const trail=async()=>{n+=1;if(n<=2)throw NET();await held.promise;return open.trail();};
  const next=createAtlasNext({owner,storage,trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder()});
  try{
   const a=await next.practiceCoach(POOL);
   assert.equal(typeof a?.options.host.transport?.get,'function','표지의 올리는 길(미확인)을 연다');
   const got=a.options.host.transport.get(null);
   const sent=a.options.host.transport.post([],0);
   await until(()=>n===3);await settle();
   assert.equal(n,3,'받기와 올리기가 겹쳐도 계정 읽기는 하나다');
   held.resolve();
   await got;await sent;
   await a.options.host.transport.get(null);
   assert.equal(n,3,'확인한 뒤의 부름은 다시 읽지 않는다');
   assert.equal(a.disposed,0);
  }finally{next.dispose();}
 }],
 ['j-23 — 다시 보기가 표지로 연 올리는 길을 확인한 뒤에도 나르개의 확인 읽기는 같은 판의 닫힘을 본다: 울타리에 넣고 무르고 PLAN_CHANGED로 던지며 받기를 보내지 않는다(j 검수 F1467 · 10시 반 「네 자리가 같다」)',async()=>{
  const owner='acct-sc-j-23',storage=memoryStorage([markAt(owner,'upload',1)]);
  const open=accountLine({revision:1}),closed=accountLine({revision:1,learningSync:false});
  let n=0;
  const trail=async()=>{n+=1;if(n<=2)throw NET();return (n===3?open:closed).trail();};
  const next=createAtlasNext({owner,storage,trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder()});
  try{
   const a=await next.practiceCoach(POOL); // 판 정하기와 다시 보기가 망 오류 — 표지의 올리는 길(미확인)
   assert.equal(typeof a?.options.host.transport?.get,'function');
   assert.equal((await next.practiceCoach(POOL))?.options,a.options,'다음 연습의 다시 보기가 열린 줄을 읽어 그 판을 확인한다 — 같은 코치다');
   assert.equal(n,3);
   const code=await a.options.host.transport.get(null).then(()=>'ok',error=>error?.code); // 나르개의 확인 읽기 — 같은 판의 쓰기 문이 닫혔다
   assert.equal(code,'PLAN_CHANGED');
   assert.equal(closed.gets.length,0,'받기를 보내지 않았다');
   await until(()=>a.disposed===1,2000);
  }finally{next.dispose();}
 }],
 ['j-24 — 표지로 연 올리는 길 나르개의 확인 읽기가 더 새 판의 줄을 받으면 물러진 판 1의 나르개를 짓지 않는다: PLAN_CHANGED로 던지고 올리기 요청은 0이다(j 검수 F1467)',async()=>{
  const owner='acct-sc-j-24',storage=memoryStorage([markAt(owner,'upload',1)]);
  const posts=[];let n=0;
  const line={learning:{enabled:true,revision:2},learningSync:true,transport:at=>({get:async()=>({summary:null,serverTime:0}),post:async events=>{posts.push({at,events});return {accepted:[],clamped:[],summary:null,serverTime:0};}})};
  const trail=async()=>{n+=1;if(n<=2)throw NET();return line;};
  const next=createAtlasNext({owner,storage,trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder()});
  try{
   const a=await next.practiceCoach(POOL);
   const code=await a.options.host.transport.post([{id:'e1'}],0).then(()=>'ok',error=>error?.code);
   assert.equal(code,'PLAN_CHANGED','판 2를 읽은 확인은 판 1 나르개를 짓지 않는다');
   assert.deepEqual(posts,[],'올리기 요청이 나가지 않았다');
  }finally{next.dispose();}
 }],
 ['j-25 — 표지로 연 올리는 길 나르개의 확인 읽기를 기다리는 사이 입구가 닫히면 나르개를 짓지 않는다: 받기 요청은 0이다(j 검수 F1467)',async()=>{
  const owner='acct-sc-j-25',storage=memoryStorage([markAt(owner,'upload',1)]),held=gate();
  const open=accountLine({revision:1});
  let n=0;
  const trail=async()=>{n+=1;if(n<=2)throw NET();await held.promise;return open.trail();};
  const next=createAtlasNext({owner,storage,trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder()});
  const a=await next.practiceCoach(POOL);
  const got=a.options.host.transport.get(null).then(()=>'ok',error=>error?.code);
  await until(()=>n===3);
  next.dispose(); // 확인 읽기를 기다리는 사이 입구가 닫혔다
  held.resolve();
  assert.notEqual(await got,'ok','닫힌 입구의 나르개는 받기를 보내지 않는다');
  assert.equal(open.gets.length,0,'받기 요청은 0이다');
 }],
 ['j-26 — 셸 알림의 다시 읽기가 확인한 판을 다시 확인하면 그 읽기가 떠난 때로 길 표지의 문을 밟는다: 앞서 닫힌 줄을 읽고 다시 보기를 기다리던 다른 탭의 기기 길이 그 뒤에 표지를 차지하지 못한다(j 검수 F1714)',async()=>{
  let clock=Date.parse('2026-11-30T11:00:00+09:00');
  const owner='acct-sc-j-26',storage=memoryStorage();
  const lineA=accountLine({revision:1});
  // B의 다시 보기는 T1에 떠나 늦게 닿는다 — 그 뒤의 읽기는 망 오류다.
  const tB=scriptedTrail(accountLine({revision:1,learningSync:false}),['line','hold',NET()]);
  const tabA=createAtlasNext({owner,storage,trail:lineA.trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
  const tabB=createAtlasNext({owner,storage,trail:tB.trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
  try{
   const a=uploadCoach(await tabA.practiceCoach(POOL),'T0: A는 올리는 길로 확인한다');
   clock+=1000;
   const askingB=tabB.practiceCoach(POOL); // T1: B는 닫힌 줄 — 기기 길, 다시 보기를 붙든다
   await until(()=>tB.held.length===1);
   clock+=1000;
   const reads=lineA.reads;
   a.options.host.onAccount({kind:'writes'}); // T2: A의 셸 알림 — 다시 읽어 열린 올리는 길을 확인한다
   await until(()=>lineA.reads>reads);await settle();
   assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:1,sent:clock,path:'upload'},'A의 다시 읽기가 떠난 때가 표에 든다');
   tB.release();
   const b=await askingB;
   assert.ok(b===null||b.options.host.guest!==true,'B는 앞선 읽기의 기기 길 코치를 내주지 않는다');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:1},'표지는 올리는 길 그대로다');
   assert.equal(a.disposed,0,'A의 코치는 그대로다');
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['j-27 — 다음 연습의 다시 보기가 기기 길 판을 그대로라고 보면 그 읽기가 떠난 때로 길 표지의 문을 밟는다: 그보다 앞서 올리는 길을 읽고 코치 준비를 기다리던 다른 탭이 그 뒤에 표지를 올리는 길로 바꾸지 못한다(j 검수 J694)',async()=>{
  let clock=Date.parse('2026-11-30T11:00:00+09:00');
  const owner='acct-sc-j-27',storage=memoryStorage(),ready=gate();
  const lineA=accountLine({revision:1,learningSync:false}),lineB=accountLine({revision:1});
  let first=null;
  const loaderB=fakeLoader(()=>{const coach=fakeCoach({base:true,ready:first?undefined:ready.promise});first??=coach;return coach;});
  const tabA=createAtlasNext({owner,storage,trail:lineA.trail,load:fakeLoader().load,health:recorder(),now:()=>clock});
  const tabB=createAtlasNext({owner,storage,trail:lineB.trail,load:loaderB.load,health:recorder(),now:()=>clock});
  try{
   const a=await tabA.practiceCoach(POOL);
   assert.equal(a?.options.host.guest,true,'T0: A는 기기 길 표지를 적는다');
   clock+=1000;
   const askingB=tabB.practiceCoach(POOL); // T1: B는 올리는 길 — 코치 준비를 붙든다
   await until(()=>first!==null);await settle();
   clock+=1000;
   assert.equal((await tabA.practiceCoach(POOL))?.options,a.options,'T2: A의 다시 보기가 기기 길을 다시 확인한다');
   assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:1,sent:clock,path:'device'},'A의 다시 보기가 떠난 때가 표에 든다');
   ready.resolve();
   const b=await askingB;
   assert.equal(first.disposed,1,'B의 앞선 올리는 길 코치는 물렀다');
   assert.ok(b===null||b.options!==first.options,'B는 그 코치를 내주지 않는다');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1},'표지는 기기 길 그대로다');
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['j-28 — 다시 보기의 읽기가 늦게 닿는 사이 다른 탭이 더 늦은 읽기로 같은 판의 올리는 길 표지를 적었으면, 늦게 닿은 기기 길 확인은 표에 져서 무른다(j 검수 카본 J-3의 1)',async()=>{
  let clock=Date.parse('2026-11-30T11:00:00+09:00');
  const owner='acct-sc-j-28',storage=memoryStorage(),held=gate();
  const lineA=accountLine({revision:1,learningSync:false}),lineB=accountLine({revision:1});
  let hold=false,readsA=0;
  const trailA=async()=>{readsA+=1;const got=await lineA.trail();if(hold){hold=false;await held.promise;}return got;};
  const tabA=createAtlasNext({owner,storage,trail:trailA,load:fakeLoader().load,health:recorder(),now:()=>clock});
  const tabB=createAtlasNext({owner,storage,trail:lineB.trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
  try{
   const a=await tabA.practiceCoach(POOL);
   assert.equal(a?.options.host.guest,true,'T0: A는 기기 길');
   clock+=1000;
   hold=true;const reads=readsA;
   const asking=tabA.practiceCoach(POOL); // T1: A의 다시 보기 읽기가 떠나고 늦는다
   await until(()=>readsA>reads);
   clock+=1000;
   uploadCoach(await tabB.practiceCoach(POOL),'T2: B는 열린 줄을 읽어 올리는 길 표지를 적는다');
   held.resolve();
   const again=await asking;
   assert.equal(a.disposed,1,'늦게 닿은 A의 기기 길 확인은 표에 져서 A의 코치를 무른다');
   assert.ok(again===null||again.options.host.guest!==true,'A는 기기 길 코치를 내주지 않는다');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:1},'표지는 B의 올리는 길 그대로다');
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['j-29 — 다른 탭이 올리는 길 표지를 적은 뒤 쓰기 문이 닫히고 다시 보기가 기기 길을 확인하면, 더 늦게 떠난 그 읽기로 표지를 기기 길로 되찾는다 — 다음 오프라인 재개가 방금 확인한 기기 길을 연다(j 검수 카본 J-3의 2)',async()=>{
  let clock=Date.parse('2026-11-30T11:00:00+09:00');
  const owner='acct-sc-j-29',storage=memoryStorage();
  const lineA=accountLine({revision:1,learningSync:false}),lineB=accountLine({revision:1});
  const tabA=createAtlasNext({owner,storage,trail:lineA.trail,load:fakeLoader().load,health:recorder(),now:()=>clock});
  const tabB=createAtlasNext({owner,storage,trail:lineB.trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
  try{
   const a=await tabA.practiceCoach(POOL);
   assert.equal(a?.options.host.guest,true,'T0: A는 기기 길');
   clock+=1000;
   uploadCoach(await tabB.practiceCoach(POOL),'T1: B는 열린 줄을 읽어 올리는 길 표지를 적는다');
   assert.equal(markOf(storage,owner).path,'upload');
   clock+=1000;
   assert.equal((await tabA.practiceCoach(POOL))?.options,a.options,'T2: 쓰기 문이 다시 닫혔다 — A의 다시 보기가 기기 길을 확인한다');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1},'더 늦게 떠난 A의 확인이 표지를 기기 길로 되찾는다');
   assert.equal(a.disposed,0);
   // 같은 기기의 다음 오프라인 재개가 그 표지로 기기 길을 연다(l 검수 GPT GF1).
   const offline=createAtlasNext({owner,storage,trail:async()=>{throw NET();},load:fakeLoader().load,health:recorder(),now:()=>clock});
   try{assert.equal((await offline.practiceCoach(POOL))?.options.host.guest,true,'다음 오프라인 재개는 기기 길을 연다');}finally{offline.dispose();}
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['j-30 — 요약 전 올리는 길 판의 셸 알림 다시 읽기는 read만 올리고 같은 판의 기기 길 표지를 바꾸지 않는다 — 표지는 첫 받기 · 요약이 확인한 뒤에 바꾼다(GE2 지킴 · j 설계 검토 A3)',async()=>{
  const owner='acct-sc-j-30',storage=memoryStorage([markAt(owner,'device',1)]);
  const line=accountLine({revision:1});
  const next=createAtlasNext({owner,storage,trail:line.trail,load:fakeLoader(()=>fakeCoach({base:false})).load,health:recorder()});
  try{
   const a=uploadCoach(await next.practiceCoach(POOL),'요약 없는 올리는 길 — 같은 판의 기기 길 표지는 요약 뒤에 옮긴다');
   assert.equal(markOf(storage,owner).path,'device');
   const reads=line.reads;
   a.options.host.onAccount({kind:'writes'}); // 셸 알림 — 다시 읽어 그대로다
   await until(()=>line.reads>reads);await settle();
   assert.equal(a.disposed,0,'그대로라 코치를 둔다');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1},'다시 읽기만으로 같은 판의 기기 길 표지를 바꾸지 않는다');
  }finally{next.dispose();}
 }],
 ['j-31 — 셸 알림의 다시 읽기가 떠 있는 동안 온 알림을 버리지 않는다: 첫 읽기가 그대로로 끝나도 그 알림 때문에 한 번 더 읽어, 닫힌 쓰기 문을 울타리에 넣고 무른다(j 검수 J210)',async()=>{
  const owner='acct-sc-j-31',storage=memoryStorage(),held=gate();
  const line=accountLine({revision:1});
  let holdNext=false,reads=0;
  const trail=async()=>{reads+=1;const got=await line.trail();if(holdNext){holdNext=false;await held.promise;}return got;};
  const next=createAtlasNext({owner,storage,trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder()});
  try{
   const a=uploadCoach(await next.practiceCoach(POOL),'올리는 길');
   const before=reads;holdNext=true;
   a.options.host.onAccount({kind:'writes'}); // 첫 알림 — 다시 읽기가 열린 줄을 실은 채 늦는다
   await until(()=>reads===before+1);
   line.learningSync=false; // 그사이 쓰기 문이 닫혔다
   a.options.host.onAccount({kind:'writes'}); // 읽기가 떠 있는 동안 온 알림
   held.resolve();
   await until(()=>a.disposed===1,2000);
   assert.equal(reads,before+2,'첫 읽기가 그대로로 끝난 뒤 한 번 더 읽었다');
  }finally{next.dispose();}
 }],
 ['j-31b — 둘째 다시 읽기가 떠 있는 동안 온 셋째 알림도 버리지 않는다 — 표시가 남는 동안 다시 읽는다(j 검수 J210 · 한 번으로 자르지 않는다)',async()=>{
  const owner='acct-sc-j-31b',storage=memoryStorage(),gates=[gate(),gate()];
  const line=accountLine({revision:1});
  let holds=0,reads=0;
  const trail=async()=>{reads+=1;const got=await line.trail();if(holds>0){const g=gates[2-holds];holds-=1;await g.promise;}return got;};
  const next=createAtlasNext({owner,storage,trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder()});
  try{
   const a=uploadCoach(await next.practiceCoach(POOL),'올리는 길');
   const before=reads;holds=2;
   a.options.host.onAccount({kind:'writes'}); // 첫 알림 — 첫 읽기가 늦는다(열림)
   await until(()=>reads===before+1);
   a.options.host.onAccount({kind:'writes'}); // 둘째 알림 — 첫 읽기가 떠 있는 동안
   gates[0].resolve(); // 첫 읽기가 그대로로 끝난다 — 둘째 읽기가 떠나고 늦는다(열림)
   await until(()=>reads===before+2);
   line.learningSync=false; // 그사이 쓰기 문이 닫혔다
   a.options.host.onAccount({kind:'writes'}); // 셋째 알림 — 둘째 읽기가 떠 있는 동안
   gates[1].resolve();
   await until(()=>a.disposed===1,2000);
   assert.equal(reads,before+3,'셋째 읽기가 닫힘을 읽었다');
  }finally{next.dispose();}
 }],
 ['j-32 — 표지로 기기 길을 여는 판 정하기가 엔진을 기다리는 사이 다른 탭이 판 2를 읽어 seen만 올리면, 끝 그물이 디스크 seen과 견줘 판 1 기기 길을 열지 않는다 — 이번은 못 연다(j 검수 F1448 재현안됨 · 회귀)',async()=>{
  const owner='acct-sc-j-32',storage=memoryStorage([markAt(owner,'device',1)]),held=gate();
  let loads=0;
  const ok=fakeLoader(()=>fakeCoach({base:true}));
  const load=async(...args)=>{loads+=1;if(loads===1)await held.promise;return ok.load(...args);};
  const next=createAtlasNext({owner,storage,trail:async()=>{throw NET();},load,health:recorder()});
  try{
   const asking=next.practiceCoach(POOL);
   await until(()=>loads===1);
   storage.setItem(SEEN_MARK+owner,JSON.stringify({account:owner,seen:2})); // 그사이 다른 탭이 판 2를 읽었다
   held.resolve();
   assert.equal(await asking,null,'판 2보다 앞선 판 1의 기기 길을 열지 않는다');
   assert.equal(ok.opened.length,0,'판 1 기기 길 열쇠의 코치를 열지 않았다');
  }finally{next.dispose();}
 }],
 ['k-1 — 앞 세대 나르개의 늦은 확인 읽기가 같은 판 올리는 길의 닫힘을 읽어 울타리만 넣은 뒤에는, 새 세대 판 정하기가 그 판을 표지로 열었어도 끝 그물이 울타리를 보고 내주지 않는다 — 이번은 못 연다(같은 종류 훑기 넷째 ①)',async()=>{
  const owner='acct-sc-k-1',storage=memoryStorage([markAt(owner,'upload',1)]),g3=gate(),g5=gate();
  const closed=accountLine({revision:1,learningSync:false});
  let n=0;
  const trail=async()=>{n+=1;const k=n;if(k===3){await g3.promise;return closed.trail();}if(k===5)await g5.promise;throw NET();};
  const next=createAtlasNext({owner,storage,trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder()});
  try{
   const a=await next.practiceCoach(POOL); // 판 정하기와 다시 보기가 망 오류 — 표지의 올리는 길(미확인)
   assert.equal(typeof a?.options.host.transport?.get,'function','장면의 전제 — 표지로 연 올리는 길');
   const got=a.options.host.transport.get(null).then(()=>'ok',error=>error?.code); // 나르개의 확인 읽기(셋째 읽기)가 늦는다
   await until(()=>n===3);
   next.redecide(); // 그사이 판을 다시 정한다 — 세대가 바뀐다
   const b=next.practiceCoach(POOL); // 새 세대의 판 정하기(넷째 읽기)가 망 오류라 표지의 올리는 길이고, 다시 보기(다섯째 읽기)가 늦는다
   await until(()=>n===5);
   g3.resolve(); // 앞 세대의 확인 읽기가 같은 판 올리는 길의 닫힘을 받는다 — 울타리만 넣고 무르지 않는다(세대가 지났다)
   assert.equal(await got,'PLAN_CHANGED');
   g5.resolve(); // 새 세대의 다시 보기는 망 오류다 — 그대로 끝 그물로 간다
   assert.equal(await b,null,'울타리를 본 문서는 그 판의 올리는 길을 표지로 내주지 않는다 — 이번은 못 연다');
  }finally{next.dispose();}
 }],
 ['k-2 — 다시 보기의 「그대로」는 그 읽기가 떠난 뒤에 선 「못 읽음」 표시를 지우지 않는다: 다시 보기 읽기가 떠 있는 사이 셸 알림의 다시 읽기가 망 오류로 끝나면, 다음 연습이 계정을 다시 읽는다(같은 종류 훑기 넷째 ②)',async()=>{
  const owner='acct-sc-k-2',storage=memoryStorage(),g3=gate();
  const line=accountLine({revision:1});
  let reads=0;
  const trail=async()=>{reads+=1;const k=reads;if(k===2||k===4)throw NET();if(k===3)await g3.promise;return line.trail();};
  const next=createAtlasNext({owner,storage,trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder()});
  try{
   const a=uploadCoach(await next.practiceCoach(POOL),'올리는 길');
   a.options.host.onAccount({kind:'writes'}); // 셸 알림의 다시 읽기(둘째 읽기)가 망 오류 — 「못 읽음」 표시가 선다
   await until(()=>reads===2);
   await new Promise(resolve=>setTimeout(resolve,20));
   const b=next.practiceCoach(POOL); // 「못 읽음」이라 다음 연습이 다시 본다 — 셋째 읽기가 늦는다
   await until(()=>reads===3);
   a.options.host.onAccount({kind:'writes'}); // 다시 보기 읽기가 떠 있는 사이 온 알림의 다시 읽기(넷째 읽기)도 망 오류다
   await until(()=>reads===4);
   await new Promise(resolve=>setTimeout(resolve,20));
   g3.resolve(); // 앞서 떠난 다시 보기 읽기가 「그대로」로 온다
   assert.ok(await b,'그대로인 판의 코치를 준다');
   const before=reads;
   await next.practiceCoach(POOL);
   assert.equal(reads,before+1,'뒤에 선 「못 읽음」은 남아, 다음 연습이 계정을 다시 읽는다');
  }finally{next.dispose();}
 }],
 ['k-3 — 끝 그물은 코치를 내주는 끝(coachFor)에서도 본다: 표지로 연 올리는 길 판 1의 코치를 여는 사이(준비) 다른 탭이 판 2를 읽어 본 판을 올리면 판 1 코치를 내주지 않는다(같은 종류 훑기 넷째 물음 · 설계 주인 11-30 18시 (가))',async()=>{
  const owner='acct-sc-k-3',storage=memoryStorage([markAt(owner,'upload',1)]),ready=gate();
  const {opened,load}=fakeLoader(()=>fakeCoach({base:true,ready:ready.promise}));
  const next=createAtlasNext({owner,storage,trail:async()=>{throw NET();},load,health:recorder()});
  try{
   const asking=next.practiceCoach(POOL); // 계정 읽기 · 다시 보기가 망 오류 — 그물을 지나 표지의 판 1 코치를 연다
   await until(()=>opened.length===1);
   storage.setItem(SEEN_MARK+owner,JSON.stringify({account:owner,seen:2})); // 코치를 여는 사이 다른 탭이 판 2를 읽었다
   ready.resolve();
   assert.equal(await asking,null,'판 1 코치를 내주지 않는다 — 그 답이 판 2에 보이지 않는다');
   await until(()=>opened[0].disposed>0);
  }finally{next.dispose();}
 }],
 ['k-4 — 끝 그물은 비운 판도 코치를 내주는 끝에서 본다: 처음인 기기가 확인한 올리는 길 판 1의 첫 받기를 기다리는 사이 다른 탭이 판 2로 비우기를 따라 하면 판 1 코치를 내주지 않는다(같은 종류 훑기 넷째 물음 · 설계 주인 11-30 18시 (가))',async()=>{
  const owner='acct-sc-k-4',storage=memoryStorage(),first=gate(),line=accountLine({revision:1});
  const {opened,load}=fakeLoader(()=>fakeCoach({synced:first.promise}));
  const next=createAtlasNext({owner,storage,trail:line.trail,load,health:recorder()});
  try{
   const asking=next.practiceCoach(POOL);
   await until(()=>opened.length===1&&opened[0].syncedCalls===1); // 그물을 지나 첫 받기를 기다린다
   line.revision=2;
   storage.setItem(CLEARED_MARK+owner,JSON.stringify({account:owner,settled:2,asked:2})); // 그사이 다른 탭이 비웠고(판 2) 이 기기의 판 견줌을 올렸다
   first.resolve({ok:true,base:true});
   const got=await asking;
   assert.notEqual(got?.options,opened[0].options,'판 1 코치를 내주지 않는다 — 비운 판에 답이 쌓이지 않는다');
   await until(()=>opened[0].disposed>0);
  }finally{next.dispose();}
 }],
 ['k-6 — 끝 그물은 다시 쓰는 코치도 지난다: 둘째 연습이 첫째가 여는 표지의 판 1 코치를 다시 쓰는 사이 다른 탭이 판 2를 읽으면 둘 다 판 1 코치를 받지 않는다(같은 종류 훑기 넷째 물음 · 설계 주인 11-30 18시 (가))',async()=>{
  const owner='acct-sc-k-6',storage=memoryStorage([markAt(owner,'upload',1)]),ready=gate();
  let reads=0;
  const {opened,load}=fakeLoader(()=>fakeCoach({base:true,ready:ready.promise}));
  const next=createAtlasNext({owner,storage,trail:async()=>{reads+=1;throw NET();},load,health:recorder()});
  try{
   const first=next.practiceCoach(POOL);
   await until(()=>opened.length===1);
   const before=reads;
   const second=next.practiceCoach(POOL); // 같은 판 · 같은 은행 — 첫째가 여는 코치를 다시 쓴다
   await until(()=>reads>before); // 둘째의 다시 보기(망 오류)가 지나 그물 · 다시 쓰기로 간다
   await new Promise(resolve=>setTimeout(resolve,20));
   storage.setItem(SEEN_MARK+owner,JSON.stringify({account:owner,seen:2})); // 그사이 다른 탭이 판 2를 읽었다
   ready.resolve();
   assert.deepEqual([await first,await second],[null,null],'둘 다 판 1 코치를 받지 않는다');
   assert.equal(opened.length,1,'둘째는 새로 열지 않고 첫째가 여는 코치를 다시 썼다');
  }finally{next.dispose();}
 }],
 ['k-7 — 옮기기 물음도 끝 그물을 지난다: 올리는 길 판 1의 옮기기 코치를 여는 사이(첫 받기) 다른 탭이 판 2를 읽으면 판 1 코치로 세지 않고 「못 셈」이다(같은 종류 훑기 넷째 물음 · 설계 주인 11-30 18시 (가))',async()=>{
  const owner='acct-sc-k-7',storage=memoryStorage(),first=gate(),line=accountLine({revision:1});
  let records=0;
  const {opened,load}=fakeLoader(()=>fakeCoach({synced:first.promise,guestRecords:async()=>{records+=1;return null;}}));
  const next=createAtlasNext({owner,storage,trail:line.trail,load,health:recorder()});
  try{
   const moving=next.guestMove({watermarks:{}});
   await until(()=>opened.length===1&&opened[0].syncedCalls===1); // 옮기기 코치의 첫 받기를 기다린다
   storage.setItem(SEEN_MARK+owner,JSON.stringify({account:owner,seen:2})); // 그사이 다른 탭이 판 2를 읽었다
   first.resolve({ok:true,base:true});
   assert.deepEqual(await moving,{failed:true},'판 1 코치로 세지 않는다 — 「못 셈」');
   assert.equal(records,0,'판 1 코치로 손님 저장소를 열지 않았다');
   await until(()=>opened[0].disposed>0);
  }finally{next.dispose();}
 }],
 ['k-8 — 길 표 견줌은 같은 때에 떠난 다른 길의 읽기도 진 것으로 본다: B가 A와 같은 때 같은 판의 기기 길을 확인했으면, 「간 적 있음」으로 여는 A의 올리는 길은 무르고 그 코치를 내주지 않는다(같은 때 · 다른 길이면 표가 이긴다 — 대체 설계 검토 A4, j-21의 같은 때 갈래)',async()=>{
  const clock=Date.parse('2026-11-30T11:00:00+09:00');
  const owner='acct-sc-k-8',storage=memoryStorage(),ready=gate();
  const lineA=accountLine({revision:1}),lineB=accountLine({revision:1,learningSync:false});
  let first=null;
  const loaderA=fakeLoader(()=>{const coach=fakeCoach({base:false,ready:first?undefined:ready.promise,synced:{ok:false,kind:'offline',code:'NETWORK'}});first??=coach;return coach;});
  const tabA=createAtlasNext({owner,storage,trail:lineA.trail,load:loaderA.load,health:recorder(),now:()=>clock});
  const tabB=createAtlasNext({owner,storage,trail:lineB.trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
  try{
   const askingA=tabA.practiceCoach(POOL); // A가 읽어 올리는 길 — 코치 준비를 붙든다
   await until(()=>first!==null);await settle();
   assert.equal((await tabB.practiceCoach(POOL))?.options.host.guest,true,'B는 A와 같은 때 같은 판의 기기 길을 확인해 표와 표지를 적는다');
   assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:1,sent:clock,path:'device'},'장면의 전제 — 표의 읽기는 A의 읽기와 같은 때다');
   ready.resolve();
   const a=await askingA;
   assert.equal(first.disposed,1,'A의 올리는 길 코치는 물렀다');
   assert.ok(a===null||a.options!==first.options,'같은 때 · 다른 길이면 표가 이긴다 — A는 그 코치를 내주지 않는다');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1},'표지는 B가 확인한 기기 길 그대로다');
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['k-9 — 같은 길로 정한 두 탭의 기기 길: A의 다시 보기가 B의 읽기보다 먼저 떠나 표에 더 새 읽기가 있어도, 표지가 이미 같은 판의 같은 길이면 ①만 하고 물러서지 않는다 — 다시 읽지 않는다(P3 ①만 · 설계 주인 11-30 04시 반. i-F8의 기기 길 갈래는 대체 설계 검토 A3 뒤로 A의 다시 보기가 B보다 늦게 떠나 이 차례가 서지 않는다)',async()=>{
  const start=Date.parse('2026-11-30T10:00:00+09:00');
  let clock=start;
  const owner='acct-sc-k-9',storage=memoryStorage(),line=accountLine({revision:1,learningSync:false});
  const tA=scriptedTrail(line,['line','hold','line']);
  const loaderA=fakeLoader(()=>fakeCoach({base:true}));
  const tabA=createAtlasNext({owner,storage,trail:tA.trail,load:loaderA.load,health:recorder(),now:()=>clock});
  const tabB=createAtlasNext({owner,storage,trail:line.trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
  try{
   const asking=tabA.practiceCoach(POOL); // A가 읽어 기기 길 — 판을 내주기 전의 다시 보기 읽기(둘째)를 붙든다
   await until(()=>tA.held.length===1);
   clock+=1000;
   const b=await tabB.practiceCoach(POOL); // B가 더 늦게 읽어 같은 판의 기기 길로 표와 표지를 적는다
   assert.equal(b?.options.host.guest,true,'B는 기기 길');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1});
   const sentB=JSON.parse(storage.getItem(PATH_READ_MARK+owner)).sent;
   assert.ok(sentB>start,'장면의 전제 — 표의 읽기는 A의 다시 보기보다 늦게 떠났다');
   clock+=1000;
   tA.release();
   const a=await asking;
   assert.equal(a?.options.host.guest,true,'A도 기기 길');
   assert.deepEqual([tA.reads,loaderA.opened.length,loaderA.opened[0].disposed],[2,1,0],'표지가 이미 같은 판의 같은 길이라 물러서지 않았다 — 판 정하기와 다시 보기의 두 읽기뿐이다');
   assert.equal(JSON.parse(storage.getItem(PATH_READ_MARK+owner)).sent,sentB,'앞선 다시 보기는 표의 더 늦은 값을 덮지 않는다');
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['k-10 — 셸 알림의 다시 읽기가 떠 있는 사이 셸이 판을 다시 정해도(redecide), 그 읽기가 받은 같은 판의 닫힘은 울타리에 든다: 다음 오프라인 연습은 표지대로 판 1 올리는 길을 열지 않는다(k 검수 G1760 · 뿌리 마 — 설계 주인 11-30 21시)',async()=>{
  let clock=Date.parse('2026-11-30T12:00:00+09:00');
  const owner='acct-sc-k-10',storage=memoryStorage();
  const line=accountLine({revision:1});
  let held=null,offline=false,reads=0;
  const trail=async()=>{reads+=1;if(held){const h=held;held=null;await h.promise;}if(offline)throw NET();return line.trail();};
  const next=createAtlasNext({owner,storage,trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
  try{
   const a=await next.practiceCoach(POOL);
   assert.equal(typeof a?.options.host.transport?.get,'function','판 1 올리는 길(확인됨)');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:1});
   clock+=1000;
   held=gate();const h=held,before=reads;
   a.options.host.onAccount({kind:'writes',status:403,code:'WRITES_CLOSED',revision:1}); // 셸 알림 — 다시 읽기가 떠 있다
   await until(()=>reads>before);
   clock+=1000;
   next.redecide(); // 셸이 판을 다시 정한다 — 그 읽기는 이제 앞 세대의 것이다
   line.learningSync=false; // 서버가 이 판의 올리는 길을 닫았다 — 떠 있던 다시 읽기가 그 줄을 받는다
   h.resolve();
   await settle();
   offline=true;
   const b=await next.practiceCoach(POOL);
   assert.notEqual(typeof b?.options.host.transport?.get,'function','닫힘을 읽은 문서는 표지로 그 판의 올리는 길을 열지 않는다(한계 잣대 17)');
  }finally{next.dispose();}
 }],
 ['k-14 — 앞 세대 코치가 늦게 알린 판 알림도 판 문에 든다: 다시 정한 판이 그 알림의 판보다 앞서면 다음 연습이 그 코치를 무르고 알림의 판으로 연다. 앞서지 않으면 그 코치는 남는다(세대 검사보다 문을 먼저 — 설계 주인 11-30 21시 50분 지을 것 2)',async()=>{
  for(const older of [true,false]){
   const owner=`acct-sc-k-14${older?'a':'b'}`,storage=memoryStorage();
   const line=accountLine({revision:1});
   const {opened,load}=fakeLoader(()=>fakeCoach({base:true}));
   const next=createAtlasNext({owner,storage,trail:line.trail,load,health:recorder()});
   try{
    const first=await next.practiceCoach(POOL); // 판 1 — 앞 세대가 될 코치
    if(!older)line.revision=2;
    next.redecide('account');
    const second=await next.practiceCoach(POOL); // 다시 정한 판(older면 판 1 · 아니면 판 2)
    assert.equal(second.options.host.revision,older?1:2);
    line.revision=2;
    first.options.host.onAccount({kind:'account',code:'REVISION_CONFLICT',status:409,revision:2}); // 앞 세대 코치가 늦게 알린 판 2
    await settle();
    const third=await next.practiceCoach(POOL);
    const opener=opened.find(made=>made.options===second.options);
    if(older){
     assert.equal(third?.options.host.revision,2,'다시 정한 판 1이 알림의 판 2보다 앞선다 — 그 코치를 무르고 판 2로 연다');
     assert.equal(opener.disposed,1);
    }else{
     assert.equal(third?.options,second.options,'다시 정한 판 2는 알림의 판보다 앞서지 않는다 — 그 코치가 남는다');
     assert.equal(opener.disposed,0);
    }
   }finally{next.dispose();}
  }
 }],
 ['k-15 — 기기 길 코치를 준비하는 사이 같은 기기의 다른 탭이 같은 판의 올리는 길을 더 늦게 확인하면, 끝 그물이 길 표를 읽어 기기 길 코치를 내주지 않고 다시 읽어 올리는 길로 연다(끝 그물의 길 표 — 설계 주인 11-30 21시 20분)',async()=>{
  let clock=Date.parse('2026-11-30T13:00:00+09:00');
  const owner='acct-sc-k-15',storage=memoryStorage(),ready=gate();
  const line=accountLine({revision:1,learningSync:false}); // 쓰기 문이 닫힌 판 1 — A는 기기 길
  let first=null;
  const loaderA=fakeLoader(()=>{const coach=fakeCoach({base:true,ready:first?undefined:ready.promise});first??=coach;return coach;});
  const tabA=createAtlasNext({owner,storage,trail:line.trail,load:loaderA.load,health:recorder(),now:()=>clock});
  const tabB=createAtlasNext({owner,storage,trail:line.trail,load:fakeLoader(()=>fakeCoach({base:true})).load,health:recorder(),now:()=>clock});
  try{
   const asking=tabA.practiceCoach(POOL); // A가 읽어 기기 길 — 코치 준비를 붙든다
   await until(()=>first!==null);await settle();
   assert.equal(first.options.host.guest,true,'A는 기기 길 코치를 준비한다');
   clock+=1000;
   line.learningSync=true; // 서버가 이 판의 쓰기 문을 열었다
   const b=await tabB.practiceCoach(POOL);
   assert.equal(typeof b?.options.host.transport?.get,'function','B는 더 늦게 읽어 올리는 길');
   assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:1,sent:clock,path:'upload'},'길 표는 B의 읽기다');
   ready.resolve();
   const a=await asking;
   assert.equal(typeof a?.options.host.transport?.get,'function','A는 기기 길 코치를 내주지 않고 다시 읽어 올리는 길로 연다');
   assert.equal(first.disposed,1,'준비한 기기 길 코치는 물렀다');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:1},'표지는 B의 길이다');
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['k-16 — 표지로 여는 자리도 길 표를 읽는다: 계정을 못 읽은 채 표지의 판 · 길로 열려 할 때 그 판의 다른 길이나 더 새 판을 적은 읽기가 길 표에 있으면, 표지로 열지 않고 이번은 못 연다 — 그물에서 진 미확인 판을 같은 표지로 세 번 다시 정해 PATH_CHANGING으로 끝나지 않는다(설계 주인 11-30 21시 20분)',async()=>{
  const clock=Date.parse('2026-11-30T13:30:00+09:00');
  for(const [path,table] of [['device',{revision:1,path:'upload'}],['upload',{revision:1,path:'device'}],['device',{revision:2,path:'device'}]]){
   const owner=`acct-sc-k-16-${path}-${table.path}-${table.revision}`,health=recorder();
   const storage=memoryStorage([markAt(owner,path,1),[PATH_READ_MARK+owner,JSON.stringify({...table,sent:clock-1000})]]);
   const {opened,load}=fakeLoader(()=>fakeCoach({base:true}));
   const next=createAtlasNext({owner,storage,trail:async()=>{throw NET();},load,health,now:()=>clock});
   try{
    assert.equal(await next.practiceCoach(POOL),null,`표지 ${path} 판 1 · 길 표 ${table.path} 판 ${table.revision} — 이번은 못 연다`);
    assert.equal(opened.length,0,'표지의 저장소로 코치를 열지 않았다');
    assert.ok(!health.notes.some(([,outcome])=>outcome?.code==='PATH_CHANGING'),'같은 표지로 다시 정하지 않는다');
   }finally{next.dispose();}
  }
 }],
 ['k-17 — 요약을 기다리는 올리는 길 판의 코치를 다시 쓸 때도 길 표를 읽는다: 같은 판의 기기 길 표지가 있어 요약을 기다리는 사이 다른 탭이 그 판의 기기 길을 더 늦게 확인하면, 다음 연습은 그 코치를 다시 내주지 않고 무른 뒤 다시 읽어 기기 길이다(끝 그물의 길 표 — 설계 주인 11-30 21시 20분)',async()=>{
  let clock=Date.parse('2026-11-30T14:00:00+09:00');
  const owner='acct-sc-k-17';
  const storage=memoryStorage([markAt(owner,'device',1),[PATH_READ_MARK+owner,JSON.stringify({revision:1,sent:clock-1000,path:'device'})]]);
  const line=accountLine({revision:1}); // 쓰기 문이 열린 판 1 — A는 올리는 길
  const {opened,load}=fakeLoader(()=>fakeCoach()); // 요약이 아직 없다 — 표지는 요약을 받은 뒤에 옮긴다
  const next=createAtlasNext({owner,storage,trail:line.trail,load,health:recorder(),now:()=>clock});
  try{
   const up=await next.practiceCoach(POOL);
   assert.equal(typeof up?.options.host.transport?.get,'function','A는 올리는 길 코치를 내준다 — 요약을 기다린다');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1},'표지는 아직 기기 길이다');
   clock+=1000;
   line.learningSync=false; // 쓰기 문이 닫혔고, 다른 탭 B가 더 늦게 읽어 같은 판의 기기 길을 확인했다
   storage.setItem(PATH_READ_MARK+owner,JSON.stringify({revision:1,sent:clock,path:'device'}));
   const again=await next.practiceCoach(POOL);
   assert.equal(again?.options.host.guest,true,'다음 연습은 그 코치를 다시 내주지 않고 무른 뒤 다시 읽어 기기 길이다');
   assert.equal(opened[0].disposed,1,'요약을 기다리던 올리는 길 코치는 물렀다');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1});
  }finally{next.dispose();}
 }],
 ['k-18 — 한계 잣대 20의 동작(설계 주인 12-01 0시 50분): 판 1 기기 길 표지가 있는 기기에서 B가 쓰기 문이 닫혔을 때 떠난 읽기가 늦게 오는 사이 A가 쓰기 문이 열린 뒤 읽어 요약을 기다리는 올리는 길을 열고, B의 다시 보기가 일시 실패하면, A의 확인 전 읽기는 길 표에 없어 B는 제 읽기의 기기 길로 연다. A가 요약을 받아 표에 적은 뒤에는 B의 다음 코치 청함이 끝 그물에서 그 코치를 무르고 올리는 길로 간다',async()=>{
  let clock=Date.parse('2026-11-30T15:00:00+09:00');
  const owner='acct-sc-k-18',storage=memoryStorage([markAt(owner,'device',1)]);
  const line=accountLine({revision:1,learningSync:false}); // 판 1 — 쓰기 문이 닫혀 있다
  // B의 첫 계정 읽기는 떠날 때의 서버 사실(쓰기 문 닫힘)로 답을 정해 두고 늦게 놓는다. 그 뒤 읽기는 fails가 남은 만큼 일시 실패다.
  const held=gate();
  let late=true,fails=0;
  const trailB=async()=>{if(late){late=false;const answer=await line.trail();await held.promise;return answer;}if(fails>0){fails-=1;throw NET();}return line.trail();};
  let base=false,heard=null;
  const slow=()=>{const made={...fakeCoach(),summary:()=>({storage:{base}}),watch:listener=>{heard=listener;return ()=>{heard=null;};}};made.dispose=()=>{made.disposed+=1;};return made;};
  const loaderB=fakeLoader(()=>fakeCoach({base:true}));
  const tabA=createAtlasNext({owner,storage,trail:line.trail,load:fakeLoader(slow).load,health:recorder(),now:()=>clock});
  const tabB=createAtlasNext({owner,storage,trail:trailB,load:loaderB.load,health:recorder(),now:()=>clock});
  try{
   const sentB=clock;
   const asking=tabB.practiceCoach(POOL); // B가 쓰기 문이 닫힌 때 읽기를 띄운다 — 답이 늦다
   await settle();
   clock+=1000;
   line.learningSync=true; // 서버가 판 1의 쓰기 문을 열었다
   const a=await tabA.practiceCoach(POOL);
   assert.equal(typeof a?.options.host.transport?.get,'function','A는 더 늦게 읽어 올리는 길 — 요약을 기다린다');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'device',revision:1},'요약을 받기 전에는 표지가 기기 길 그대로다');
   assert.equal(storage.getItem(PATH_READ_MARK+owner),null,'A의 확인 전 읽기는 길 표에 적지 않는다(j 검수 F1875 · F1863)');
   fails=1; // B의 다시 보기는 일시 실패한다 — 기기 길은 기기가 원천이라 그대로 간다
   held.resolve();
   const b=await asking;
   assert.equal(b?.options.host.guest,true,'B는 제 읽기의 기기 길로 연다 — 한계 잣대 20');
   assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:1,sent:sentB,path:'device'},'길 표는 B의 읽기다');
   fails=1; // 다음 청함의 다시 보기도 일시 실패한다 — 다시 보기가 읽으면 열린 쓰기 문을 보고 무른다(다음 연습의 다시 보기가 거른다)
   assert.equal(await tabB.practiceCoach(POOL),b,'A가 표에 적기 전에는 B의 다음 청함도 그 코치다');
   clock+=1000;
   base=true;heard?.({kind:'receive'}); // A의 첫 받기가 요약을 받는다
   assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:1},'A가 요약을 받아 올리는 길 표지를 적는다');
   assert.deepEqual(JSON.parse(storage.getItem(PATH_READ_MARK+owner)),{revision:1,sent:sentB+1000,path:'upload'},'길 표는 A의 확인된 읽기다');
   fails=1; // 이번에도 다시 보기는 실패한다 — 무르는 것은 끝 그물이 읽은 길 표다
   const again=await tabB.practiceCoach(POOL);
   assert.notEqual(again,b,'B의 다음 코치 청함은 그 기기 길 코치를 내주지 않는다');
   assert.equal(loaderB.opened[0].disposed,1,'B의 기기 길 코치는 끝 그물에서 물렀다');
   assert.notEqual(again?.options.host.guest,true,'기기 길로 다시 열지 않는다');
   assert.equal(typeof again?.options.host.transport?.get,'function','물린 뒤 다시 읽어 올리는 길로 간다');
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['k-19 — 확인 읽기의 문은 꼴이 맞지 않는 줄(나르개 함수가 없거나 판이 1 이상의 정수가 아님)을 확인으로 치지 않는다: 기기 길 판 1의 셸 다시 확인이 그런 줄을 받아도 판의 read와 길 표를 올리지 않고 코치를 무르지도 않는다 — 다음 읽기가 정한다(k 검수 G1561)',async()=>{
  let clock=Date.parse('2026-11-30T16:00:00+09:00');
  const owner='acct-sc-k-19',storage=memoryStorage();
  const line=accountLine({revision:1,learningSync:false}); // 쓰기 문이 닫힌 판 1 — 기기 길
  let broken=null,served=0;
  const trail=async()=>{if(broken){served+=1;return broken;}return line.trail();};
  const {opened,load}=fakeLoader(()=>fakeCoach({base:true}));
  const next=createAtlasNext({owner,storage,trail,load,health:recorder(),now:()=>clock});
  try{
   const coach=await next.practiceCoach(POOL);
   assert.equal(coach?.options.host.guest,true,'기기 길 판 1');
   const table=storage.getItem(PATH_READ_MARK+owner);
   assert.ok(table,'길 표가 적혔다');
   const bad=[{learning:{enabled:true,revision:1},learningSync:false},{learning:{enabled:true,revision:0},learningSync:false,transport:line.trail}];
   for(const [i,row] of bad.entries()){
    clock+=1000;
    broken=row;
    coach.options.host.onAccount({kind:'other',code:'CONTRACT_UNSUPPORTED',status:426});
    await settle();
    assert.equal(served,i+1,'그 알림의 계정 읽기가 그 줄을 받았다(l 검수 GPT GF2)');
    assert.equal(storage.getItem(PATH_READ_MARK+owner),table,i===0?'나르개가 없는 줄의 때로 길 표를 올리지 않는다':'판 0 줄도 확인으로 치지 않는다');
    assert.equal(opened[0].disposed,0,'무르지도 않는다 — 다음 읽기가 정한다');
   }
   broken=null;
   assert.equal(await next.practiceCoach(POOL),coach,'다음 연습의 다시 보기가 제대로 된 줄을 읽어 그 코치 그대로다');
  }finally{next.dispose();}
 }],
 ['k-20 — 표지로 연 올리는 길의 나르개는 확인한 나르개를 채운 뒤에 떠 있는 확인을 비운다: 첫 확인이 풀린 뒤 어느 틈에 겹쳐 불러도 계정을 다시 읽지 않고 같은 나르개를 쓴다 — 다시 읽기가 실패해도 그 부름이 실패하지 않는다(k 검수 M67)',async()=>{
  const clock=Date.parse('2026-11-30T16:30:00+09:00');
  const owner='acct-sc-k-20',storage=memoryStorage([markAt(owner,'upload',1)]);
  const line=accountLine({revision:1});
  let mode='offline';const held=gate();
  let reads=0;
  const trail=async()=>{reads+=1;if(mode==='held'){mode='fail';const answer=await line.trail();await held.promise;return answer;}throw NET();};
  const {load}=fakeLoader(()=>fakeCoach({base:true}));
  const next=createAtlasNext({owner,storage,trail,load,health:recorder(),now:()=>clock});
  try{
   const coach=await next.practiceCoach(POOL);
   const transport=coach?.options.host.transport;
   assert.equal(typeof transport?.get,'function','계정을 못 읽어 표지로 연 올리는 길(미확인)');
   mode='held'; // 첫 확인 읽기만 늦게 풀리고, 그 뒤 읽기는 모두 실패한다
   let done=false;
   const first=transport.get(null).finally(()=>{done=true;});
   await settle(2);
   held.resolve();
   const late=[];
   const readsAtRelease=reads; // 첫 확인을 푸는 때의 계정 읽기 수(l 검수 GPT GF3)
   for(let i=0;i<400&&!done;i+=1){await Promise.resolve();late.push(transport.get(null));}
   for(let i=0;i<5;i+=1){await Promise.resolve();late.push(transport.get(null));}
   await first;
   const results=await Promise.allSettled(late);
   assert.ok(late.length>5,'첫 확인이 풀리는 사이에도 불렀다');
   assert.deepEqual(results.filter(row=>row.status==='rejected').map(row=>row.reason?.code??String(row.reason)),[],'겹친 부름이 계정을 다시 읽지 않아 실패하지 않는다');
   assert.equal(reads,readsAtRelease,'겹친 부름은 계정을 다시 읽지 않았다');
  }finally{next.dispose();}
 }],
 ['k-22 — 셸 다시 확인이 떠 있는 사이 온 알림의 차례도 「못 읽음」에 싣는다: 그 읽기가 일시 실패하면 「못 읽음」을 읽기와 알림 가운데 늦은 차례로 세워, 알림보다 먼저 떠난 연습의 다시 보기가 「그대로」여도 지우지 않는다 — 다음 연습이 한 번 더 읽는다(k 검수 아르곤 M recheckLine)',async()=>{
  let clock=Date.parse('2026-11-30T17:00:00+09:00');
  const owner='acct-sc-k-22',storage=memoryStorage();
  const line=accountLine({revision:1});
  let auto=true,reads=0;const queue=[];
  const trail=()=>{reads+=1;if(auto)return line.trail();return new Promise((resolve,reject)=>queue.push({resolve,reject}));};
  const {load}=fakeLoader(()=>fakeCoach({base:true}));
  const next=createAtlasNext({owner,storage,trail,load,health:recorder(),now:()=>clock});
  try{
   const coach=await next.practiceCoach(POOL);
   assert.equal(typeof coach?.options.host.transport?.get,'function','올리는 길(확인됨)');
   const notice=()=>coach.options.host.onAccount({kind:'other',code:'CONTRACT_UNSUPPORTED',status:426});
   auto=false;
   // 알림 0 — 다시 확인이 일시 실패해 「못 읽음」이 선다.
   clock+=1000;notice();await settle();
   assert.equal(queue.length,1);queue.shift().reject(NET());await settle();
   // 알림 1 — 다시 확인 R1이 떠 있다.
   clock+=1000;notice();await settle();
   assert.equal(queue.length,1,'R1이 떠 있다');
   const r1=queue.shift();
   // 연습 — 「못 읽음」이라 다시 보기 L이 떠난다(R1보다 늦고 알림 2보다 먼저).
   clock+=1000;const asking=next.practiceCoach(POOL);await settle();
   assert.equal(queue.length,1,'다시 보기 L이 떠 있다');
   const look=queue.shift();
   // 알림 2 — R1이 떠 있어 합쳐진다.
   clock+=1000;notice();await settle();
   assert.equal(queue.length,0,'겹친 알림은 읽기를 더 띄우지 않는다');
   r1.reject(NET());await settle(); // R1 일시 실패 — 「못 읽음」은 알림 2의 차례로 선다
   look.resolve(await line.trail());
   assert.equal(await asking,coach,'다시 보기는 그대로 — 그 코치다');
   auto=true;
   const before=reads;
   assert.equal(await next.practiceCoach(POOL),coach);
   assert.equal(reads-before,1,'알림 2보다 먼저 떠난 다시 보기는 「못 읽음」을 지우지 않아 다음 연습이 한 번 더 읽는다');
  }finally{next.dispose();}
 }],
 ['k-23 — 판 정하기의 다시 보기는 세대마다 한 번이다: 다시 보기를 기다리는 사이 판을 다시 정해 다른 부름이 새 세대의 기기 길 판을 정해 두면, 이 부름은 그 판(캐시)을 다시 읽어 그사이 열린 쓰기 문을 보고 기기 길 코치를 내주지 않는다(k 검수 아르곤 M planNow)',async()=>{
  let clock=Date.parse('2026-11-30T17:30:00+09:00');
  const owner='acct-sc-k-23',storage=memoryStorage();
  const line=accountLine({revision:1,learningSync:false}); // 쓰기 문이 닫힌 판 1 — 기기 길
  let calls=0;const held=gate();
  // 둘째 읽기 — A의 다시 보기 L1 — 를 붙든다. 답은 떠날 때의 서버 사실(쓰기 문 닫힘)로 정해 둔다 — 문이 열린 뒤의 답을 실으면 앞 세대 다시 보기가
  // 열린 쓰기 문으로 무르는 회귀도 지나갔다(l 검수 아르곤 G2 · GPT GG1).
  const trail=async()=>{calls+=1;if(calls===2){const answer=await line.trail();await held.promise;return answer;}return line.trail();};
  const {load}=fakeLoader(()=>fakeCoach({base:true}));
  const next=createAtlasNext({owner,storage,trail,load,health:recorder(),now:()=>clock});
  try{
   const a=next.practiceCoach(POOL); // 부름 A — 판 정하기(첫 읽기) 뒤 다시 보기 L1이 떠 있다
   await until(()=>calls>=2);
   next.redecide('account'); // 판을 다시 정한다 — 세대가 오른다
   const b=await next.practiceCoach(POOL); // 부름 B가 새 세대의 기기 길 판을 정해 둔다(쓰기 문이 아직 닫혔다)
   assert.equal(b?.options.host.guest,true,'B는 새 세대의 기기 길');
   clock+=1000;line.learningSync=true; // 쓰기 문이 열린다
   held.resolve(); // A의 다시 보기 L1이 닫힌 줄로 풀린다 — 앞 세대라 A는 새 세대의 판(B가 정해 둔 캐시)으로 간다
   const got=await a;
   assert.notEqual(got?.options.host.guest,true,'A는 새 세대의 판을 다시 읽어 열린 쓰기 문을 보고 기기 길 코치를 내주지 않는다');
   assert.equal(typeof got?.options.host.transport?.get,'function','A는 다시 정해 올리는 길로 간다');
   assert.equal(calls,6,'A의 판 정하기 · L1 · B의 판 정하기 · B의 다시 보기 · A의 새 세대 다시 보기(열린 쓰기 문) · 다시 정하기');
  }finally{next.dispose();}
 }],
 ['k-24 — 아르곤 M이 적은 차례 그대로(설계 주인 12-01 1시 10분 — 재현 안 됨): 판 1 기기 길 표지가 있는 기기에서 B가 쓰기 문이 닫혔을 때 떠난 읽기가 늦게 오는 사이 A가 쓰기 문이 열린 뒤 읽어 요약을 기다리는 올리는 길을 열어도, B는 판을 정한 뒤 계정을 한 번 다시 읽어 열린 쓰기 문을 보고 그 기기 길 판을 무른다 — 기기 길 코치를 열지 않고 다시 읽어 올리는 길로 간다',async()=>{
  let clock=Date.parse('2026-11-30T15:30:00+09:00');
  const owner='acct-sc-k-24',storage=memoryStorage([markAt(owner,'device',1)]);
  const line=accountLine({revision:1,learningSync:false}); // 판 1 — 쓰기 문이 닫혀 있다
  // B의 첫 계정 읽기는 떠날 때의 서버 사실(쓰기 문 닫힘)로 답을 정해 두고 늦게 놓는다. 그 뒤 읽기(다시 보기)는 바로 답한다.
  const held=gate();
  let late=true;
  const trailB=async()=>{if(late){late=false;const answer=await line.trail();await held.promise;return answer;}return line.trail();};
  const slow=()=>{const made={...fakeCoach(),summary:()=>({storage:{base:false}}),watch:()=>()=>{}};made.dispose=()=>{made.disposed+=1;};return made;};
  const loaderB=fakeLoader(()=>fakeCoach({base:true}));
  const tabA=createAtlasNext({owner,storage,trail:line.trail,load:fakeLoader(slow).load,health:recorder(),now:()=>clock});
  const tabB=createAtlasNext({owner,storage,trail:trailB,load:loaderB.load,health:recorder(),now:()=>clock});
  try{
   const asking=tabB.practiceCoach(POOL); // B가 쓰기 문이 닫힌 때 읽기를 띄운다 — 답이 늦다
   await settle();
   clock+=1000;
   line.learningSync=true; // 서버가 판 1의 쓰기 문을 열었다
   const a=await tabA.practiceCoach(POOL);
   assert.equal(typeof a?.options.host.transport?.get,'function','A는 더 늦게 읽어 올리는 길 — 요약을 기다린다');
   assert.equal(storage.getItem(PATH_READ_MARK+owner),null,'A의 확인 전 읽기는 길 표에 없다');
   held.resolve();
   const b=await asking;
   assert.notEqual(b?.options.host.guest,true,'B는 판을 정한 뒤의 다시 보기에서 열린 쓰기 문을 보고 기기 길 판을 무른다');
   assert.equal(typeof b?.options.host.transport?.get,'function','B는 다시 읽어 올리는 길로 간다');
   assert.deepEqual(loaderB.opened.map(made=>(made.options.host.guest===true?'device':'upload')),['upload'],'B는 기기 길 코치를 연 적이 없다');
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['k-25 — ⑤는 판도 본다: 앞 판의 올리는 길을 정한 탭 A의 첫 받기 확인에서 ②와 ③ 사이에 더 새 판의 같은 길 읽기(탭 B)가 표와 표지에 닿으면, A의 ③이 덮은 앞 판 표지를 ⑤가 더 새 판으로 되돌리고 A의 코치를 무른다 — 길이 같아도 앞 판 표지를 남기지 않아 오프라인 재개가 더 새 판의 올리는 길을 연다(P3 ⑤ · 설계 주인 11-30 05시 50분 · 끝 그물이 길 표를 읽은 뒤로 이 줄을 잡던 차례가 그물에서 먼저 물러 첫 받기 확인의 차례로 세움)',async()=>{
  let clock=Date.parse('2026-12-01T01:00:00+09:00');
  const owner='acct-sc-k-25',storage=memoryStorage([markAt(owner,'device',1)]),line=accountLine({revision:1});
  let base=false,heard=null,crossed=0;
  const slow=()=>{const made={...fakeCoach(),summary:()=>({storage:{base}}),watch:listener=>{heard=listener;return ()=>{heard=null;};}};made.dispose=()=>{made.disposed+=1;};return made;};
  const getItem=storage.getItem;
  // A의 ①쓰기 뒤 첫 표 읽기(②) 바로 뒤, A의 ③보다 먼저 서버 판이 2로 오르고 탭 B가 판 2의 같은 길(올리는 길)을 표와 표지에 적는다.
  storage.getItem=key=>{const value=getItem(key);if(key===PATH_READ_MARK+owner&&value&&crossed===0){crossed+=1;clock+=1000;line.revision=2;storage.setItem(key,JSON.stringify({revision:2,sent:clock,path:'upload'}));storage.setItem(NEXT_MARK+owner,JSON.stringify({went:true,path:'upload',revision:2}));}return value;};
  const loader=fakeLoader(slow);
  const tabA=createAtlasNext({owner,storage,trail:line.trail,load:loader.load,health:recorder(),now:()=>clock});
  try{
   const a=await tabA.practiceCoach(POOL);
   uploadCoach(a,'A는 판 1의 올리는 길 — 같은 판의 기기 길 표지는 요약을 받은 뒤에 옮긴다');
   assert.equal(a.options.host.revision,1);
   assert.equal(crossed,0,'판을 정할 때는 표지를 적지 않는다');
   base=true;heard?.({kind:'receive'}); // A의 첫 받기가 요약을 받는다 — 길 표지의 문
   assert.equal(crossed,1,'A의 ②와 ③ 사이에 B의 판 2가 닿았다');
   assert.deepEqual(markOf(storage,owner),{went:true,path:'upload',revision:2},'⑤가 A의 ③이 덮은 판 1 표지를 판 2로 되돌렸다 — 길이 같아도');
   await until(()=>a.disposed===1,2000); // ⑤가 A의 판 1 코치를 무른다
   const offline=createAtlasNext({owner,storage,trail:async()=>{throw NET();},load:fakeLoader().load,health:recorder(),now:()=>clock});
   try{
    const kept=await offline.practiceCoach(POOL);
    assert.equal(typeof kept?.options.host.transport?.get,'function','오프라인 재개는 올리는 길');
    assert.equal(kept.options.host.revision,2,'오프라인 재개는 판 2 — 앞 판 1이 아니다');
   }finally{offline.dispose();}
   const again=await tabA.practiceCoach(POOL);
   assert.equal(typeof again?.options.host.transport?.get,'function','A의 다음 연습은 다시 읽어 올리는 길');
   assert.equal(again.options.host.revision,2,'A의 다음 연습은 판 2');
  }finally{tabA.dispose();}
 }],
 ['l-1 — 다시 보기는 세대마다 한 번, 누가 정했든 본다(설계 주인 12-01 12시 40분 · l 검수 K1 · GK2 · GP1): 판 1 기기 길 표지가 있는 기기에서 B의 첫 다시 보기가 판이 2로 오른 것을 보고 물러 B가 새 세대의 판을 직접 정한다. 그 읽기가 쓰기 문이 닫혔을 때 떠나 늦게 오는 사이 A가 쓰기 문이 열린 뒤 읽어 요약을 기다리는 올리는 길을 열어도, B는 새 세대에서도 한 번 다시 읽어 열린 쓰기 문을 보고 그 기기 길 판을 무른다 — 기기 길 코치를 열지 않고 다시 읽어 올리는 길로 간다',async()=>{
  let clock=Date.parse('2026-12-01T14:00:00+09:00');
  const owner='acct-sc-l-1',storage=memoryStorage([markAt(owner,'device',1)]);
  const line=accountLine({revision:1,learningSync:false}); // 판 1 — 쓰기 문이 닫혀 있다
  // B의 둘째 읽기(첫 다시 보기) 앞에 판이 2로 오르고, 다른 탭 C가 쓰기 문이 닫힌 판 2를 기기 길로 읽어 길 표와 표지에 적는다. B의 셋째
  // 읽기(새 세대의 판 정하기)는 떠날 때의 서버 사실(쓰기 문 닫힘)로 답을 정해 두고 늦게 놓는다. 그 뒤 읽기는 바로 답한다.
  const held=gate();
  let readsB=0;
  const trailB=async()=>{
   readsB+=1;
   if(readsB===2){line.revision=2;storage.setItem(PATH_READ_MARK+owner,JSON.stringify({revision:2,sent:clock,path:'device'}));storage.setItem(NEXT_MARK+owner,JSON.stringify({went:true,path:'device',revision:2}));}
   if(readsB===3){const answer=await line.trail();await held.promise;return answer;}
   return line.trail();
  };
  const slow=()=>{const made={...fakeCoach(),summary:()=>({storage:{base:false}}),watch:()=>()=>{}};made.dispose=()=>{made.disposed+=1;};return made;};
  const loaderB=fakeLoader(()=>fakeCoach({base:true}));
  const tabA=createAtlasNext({owner,storage,trail:line.trail,load:fakeLoader(slow).load,health:recorder(),now:()=>clock});
  const tabB=createAtlasNext({owner,storage,trail:trailB,load:loaderB.load,health:recorder(),now:()=>clock});
  try{
   const asking=tabB.practiceCoach(POOL);
   await until(()=>readsB===3); // B가 새 세대의 판을 쓰기 문이 닫힌 때 읽었다 — 답이 늦다
   clock+=1000;
   line.learningSync=true; // 서버가 판 2의 쓰기 문을 열었다
   const a=await tabA.practiceCoach(POOL);
   assert.equal(typeof a?.options.host.transport?.get,'function','A는 더 늦게 읽어 올리는 길 — 요약을 기다린다');
   assert.equal(a.options.host.revision,2);
   assert.equal(JSON.parse(storage.getItem(PATH_READ_MARK+owner)).path,'device','A의 확인 전 읽기는 길 표에 없다 — 표는 C가 적은 판 2의 기기 길 그대로');
   held.resolve();
   const b=await asking;
   assert.notEqual(b?.options.host.guest,true,'B는 새 세대에서도 다시 보아 열린 쓰기 문을 보고 기기 길 판을 무른다');
   assert.equal(typeof b?.options.host.transport?.get,'function','B는 다시 읽어 올리는 길로 간다');
   assert.equal(b.options.host.revision,2);
   assert.deepEqual(loaderB.opened.map(made=>(made.options.host.guest===true?'device':'upload')),['upload'],'B는 기기 길 코치를 연 적이 없다');
   assert.equal(readsB,5,'판 정하기 · 다시 보기(판이 올랐다) · 새 세대 판 정하기 · 새 세대 다시 보기(쓰기 문이 열렸다) · 다시 정하기');
  }finally{tabA.dispose();tabB.dispose();}
 }],
 ['l-2 — 셸 다시 확인이 꼴이 틀린 줄을 받는 사이 겹친 알림이 있으면 다시 읽는다: 둘째 읽기가 닫힌 쓰기 문이면 올리는 길 판을 무른다(l 검수 아르곤 J1 · P1 · GPT GJ2)',async()=>{
  const owner='acct-sc-l-2',storage=memoryStorage();
  const line=accountLine({revision:1});
  const steps=[]; // 다음 읽기들이 할 일 — 비면 서버 줄
  const trail=async()=>{const step=steps.shift();return step?step():line.trail();};
  const {opened,load}=fakeLoader(()=>fakeCoach({base:true}));
  const next=createAtlasNext({owner,storage,trail,load,health:recorder()});
  try{
   const coach=await next.practiceCoach(POOL);
   assert.equal(typeof coach?.options.host.transport?.get,'function','올리는 길 판 1');
   const held=gate();
   let read=false;
   steps.push(async()=>{read=true;await held.promise;return {learning:{enabled:true,revision:1},learningSync:true};}); // 꼴이 틀린 줄(나르개 없음)
   coach.options.host.onAccount({kind:'other',code:'CONTRACT_UNSUPPORTED',status:426});
   await until(()=>read);
   coach.options.host.onAccount({kind:'other',code:'CONTRACT_UNSUPPORTED',status:426}); // 읽기가 떠 있는 동안 겹친 알림
   line.learningSync=false; // 서버가 쓰기 문을 닫았다
   held.resolve();
   await until(()=>opened[0].disposed===1,2000); // 다시 읽은 줄이 닫힌 쓰기 문 — 올리는 길 판을 무른다
  }finally{next.dispose();}
 }],
 ['l-3 — 셸 다시 확인이 꼴이 틀린 줄만 받고 겹친 알림이 없으면 「못 읽음」을 세운다: 다음 연습이 계정을 다시 읽어 닫힌 쓰기 문을 보고 다시 정한다(l 검수 아르곤 J1 · P1 · GPT GJ2 · GP3)',async()=>{
  const owner='acct-sc-l-3',storage=memoryStorage();
  const line=accountLine({revision:1});
  let bad=false,reads=0;
  const trail=async()=>{reads+=1;if(bad){bad=false;return {learning:{enabled:true,revision:1},learningSync:true};}return line.trail();};
  const {opened,load}=fakeLoader(()=>fakeCoach({base:true}));
  const next=createAtlasNext({owner,storage,trail,load,health:recorder()});
  try{
   const coach=await next.practiceCoach(POOL);
   assert.equal(typeof coach?.options.host.transport?.get,'function','올리는 길 판 1');
   bad=true;
   coach.options.host.onAccount({kind:'other',code:'CONTRACT_UNSUPPORTED',status:426});
   await until(()=>!bad);
   await settle();
   assert.equal(opened[0].disposed,0,'꼴이 틀린 줄로는 무르지 않는다');
   line.learningSync=false; // 그사이 서버가 쓰기 문을 닫았다
   const before=reads;
   const again=await next.practiceCoach(POOL);
   assert.ok(reads>before,'「못 읽음」이 서서 다음 연습이 계정을 다시 읽는다');
   assert.notEqual(again,coach,'다시 읽어 닫힌 쓰기 문을 보고 다시 정했다');
  }finally{next.dispose();}
 }],
 ['l-4 — 다음 연습의 다시 보기가 꼴이 틀린 줄을 받으면 판을 무르지 않는다: 확인하지 못한 읽기는 일시 실패처럼 그대로 간다(l 검수 아르곤 P1 · GPT GK3 · GP3)',async()=>{
  const owner='acct-sc-l-4',storage=memoryStorage();
  const line=accountLine({revision:1,learningSync:false}); // 쓰기 문이 닫힌 판 1 — 기기 길
  let bad=null;
  const trail=async()=>{if(bad){const row=bad;bad=null;return row;}return line.trail();};
  const {opened,load}=fakeLoader(()=>fakeCoach({base:true}));
  const next=createAtlasNext({owner,storage,trail,load,health:recorder()});
  try{
   const coach=await next.practiceCoach(POOL);
   assert.equal(coach?.options.host.guest,true,'기기 길 판 1');
   for(const row of [{learning:{enabled:false,revision:0},learningSync:false,transport:line.trail},{learning:{enabled:false,revision:1},learningSync:false}]){
    bad=row;
    assert.equal(await next.practiceCoach(POOL),coach,'꼴이 틀린 줄로는 무르지 않는다 — 그 코치 그대로');
    assert.equal(bad,null,'다시 보기가 그 줄을 읽었다');
    assert.equal(opened[0].disposed,0);
   }
  }finally{next.dispose();}
 }],
 ['l-5 — 기기 길 비우기의 확인 읽기가 꼴이 틀린 줄을 받으면 판을 무르지 않고 이번 비우기만 멈춘다(l 검수 GPT GQ4)',async()=>{
  const owner='acct-sc-l-5',storage=memoryStorage();
  const line=accountLine({revision:1,learningSync:false}); // 쓰기 문이 닫힌 판 1 — 기기 길
  let reads=0,badAt=Infinity;
  const trail=async()=>{reads+=1;if(reads===badAt)return {learning:{enabled:false,revision:1},learningSync:false};return line.trail();};
  const {opened,load}=fakeLoader(()=>fakeCoach({base:true}));
  const next=createAtlasNext({owner,storage,trail,load,health:recorder()});
  try{
   const coach=await next.practiceCoach(POOL);
   assert.equal(coach?.options.host.guest,true,'기기 길 판 1');
   badAt=reads+2; // 비우기의 다시 보기 다음 — 서버 비우기 앞의 확인 읽기
   assert.deepEqual(await next.clearPractice(),{ok:false,path:'device',step:'clear',code:'ACCOUNT_UNREAD',known:true});
   assert.equal(reads,badAt,'확인 읽기가 꼴이 틀린 줄을 받았다');
   assert.equal(opened[0].disposed,0,'판을 무르지 않았다');
  }finally{next.dispose();}
 }],
];
for(const [name,run] of SCENES)test(`입구 장면 표 ${name}`,run);

// ── 입구 무작위 시험(설계 검토 물음 5의 3) ──────────────────────────────────────────
function mulberry32(seed){return ()=>{seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};}
// 가짜 서버와 잡아 둔 약속. 계정 읽기 · 마지막 비우기는 떠난 때의 서버 사실로 답을 정해 두고 놓을 때 준다. 코치 준비도 잡아 둔다.
// 참조 모형(ref)은 놓인 답에서 센다 — 도착한 답이 알린 가장 새 판(문서 안 · 모든 문서), 거절이 도착한 때까지 떠난 읽기 수(water — 그 뒤에
// 떠난 읽기가 줄을 받으면 푼다). 다시 열기는 앞 문서의 잡아 둔 답을 버린다(닫힌 탭의 요청은 오지 않는다).
// seenFails면 이 기기가 본 판을 디스크에 못 적는다 — 그때 표지로 열기를 막는 것은 문서 안의 가장 새 판뿐이다.
async function randomRun(seed,{steps=40,seenFails=false,device=false}={}){
 const rand=mulberry32(seed),pick=list=>list[Math.floor(rand()*list.length)];
 const owner='acct-rnd',storage=memoryStorage(),log=[],fails=[];
 if(seenFails){const setItem=storage.setItem;storage.setItem=(key,value)=>{if(key.startsWith(SEEN_MARK))throw Error('QuotaExceededError');setItem(key,value);};}
 let clock=Date.parse('2026-11-27T09:00:00+09:00'),auto=false,doc=0;
 const server={revision:1,enabled:!device,sync:true,takes:true,session:'own',net:true,cleared:null};
 const ref={all:0,inDoc:0,water:null,reads:0,deviceEver:false};
 let pending=[];
 const note=text=>log.push(`${log.length+1}. ${text}`);
 const heard=revision=>{ref.all=Math.max(ref.all,revision);ref.inDoc=Math.max(ref.inDoc,revision);};
 function pend(label,answer,arrive){
  const held=gate();
  const entry={label,release(){const at=pending.indexOf(entry);if(at<0)return;pending.splice(at,1);arrive?.();if(answer&&'error' in answer)held.reject(answer.error);else held.resolve(answer?.value);}};
  pending.push(entry);
  if(auto)queueMicrotask(()=>entry.release());
  return held.promise;
 }
 // 서버 비우기 요청의 답 — 입구의 문(clearDoor)이 나르개로 보낸다. 망이 끊겼거나 세션이 이 계정이 아니면 닿지 못한다(결과 모름).
 const serverClear=()=>{
  if(!server.net||server.session!=='own')throw NET();
  server.revision+=1;server.cleared={revision:server.revision,at:clock};heard(server.revision);
  return {ok:true,revision:server.revision};
 };
 const transportOf=()=>({
  get:async()=>({summary:null,serverTime:clock}),
  post:async()=>({accepted:[],clamped:[],summary:null,serverTime:clock}),
  clear:async()=>serverClear(),
 });
 const lastClear=()=>{
  const snap={...server},answer=snap.net?{value:{ok:true,revision:snap.revision,lastClear:snap.cleared,serverTime:clock}}:{error:NET()};
  return pend(`마지막 비우기(판 ${snap.revision}${snap.net?'':' · 망 오류'})`,answer,()=>{if(snap.net)heard(Math.max(snap.revision,snap.cleared?.revision??0));});
 };
 const trail=()=>{
  ref.reads+=1;const departed=ref.reads,snap={...server};
  const account=snap.session==='other'?'acct-rnd-other':owner;
  const answer=!snap.net?{error:NET()}:snap.session==='closed'?{error:AUTH()}:{value:{account,learning:{enabled:snap.enabled,revision:snap.revision},learningSync:snap.sync,transport:transportOf,lastClear}};
  const what=!snap.net?'망 오류':snap.session==='closed'?'인증 실패':snap.session==='other'?'다른 계정':`판 ${snap.revision} ${snap.enabled&&snap.sync?'올리는 길':'기기 길'}`;
  return pend(`계정 읽기 ${departed}(${what})`,answer,()=>{
   if(!snap.net)return;
   if(snap.session!=='own'){ref.water=ref.reads;return;}
   heard(snap.revision);
   if(ref.water!==null&&departed>ref.water)ref.water=null;
  });
 };
 const coach=options=>{
  const ready=gate();
  const made={options,disposed:0,ready:ready.promise,summary:()=>({storage:{base:true}}),synced:async()=>({ok:true,base:true}),guestRecords:async()=>null,
   // 남은 걸음(settle)의 reset은 서버를 비우지 않는다 — 손님 저장소의 걸음만 한다. 새 비우기는 엔진 reset처럼 받은 clear(입구의 서버 비우기를 보내는
   // 문)로만 서버를 비우고 그 답으로 결과를 짓는다 — 문을 건너뛰면 코치 준비를 기다리는 사이 더 새 판 · 거절이 닿아 문이 막아야 할 차례에도 서버
   // 판을 올렸다(5-3 ② m 검수 G1 · GG1 — A 전 묶음).
   reset:async given=>{
    const path=options.host.guest?'device':'upload';
    if(given?.settle)return {ok:true,path,settled:given.settle,guest:{ok:true,dropped:0,legacy:'none'}};
    if(typeof given?.clear!=='function')return {ok:false,path,step:'clear',code:'NO_CLEAR',known:true};
    try{const answer=await given.clear();return {ok:true,path,revision:answer.revision,guest:{ok:true,dropped:0,legacy:'none'}};}
    catch(error){return {ok:false,path,step:'clear',code:error?.code??'CLEAR_FAILED',known:error?.code!=='NETWORK'};}
   },
   dispose(){made.disposed+=1;}};
  const entry={label:`코치 준비(${options.gameId})`,release(){const at=pending.indexOf(entry);if(at<0)return;pending.splice(at,1);ready.resolve();}};
  pending.push(entry);if(auto)queueMicrotask(()=>entry.release());
  return made;
 };
 const load=async()=>({coach,SynkAtlas:{load:async()=>({storeName:atlas.storeName})}});
 const make=()=>createAtlasNext({owner,storage,trail,load,health:recorder(),now:()=>clock,firstSyncMs:600_000});
 let next=make(),faces=[];
 const open=(kind,promise)=>{
  const at=doc;note(`${kind} 열기`);
  promise.then(made=>{
   if(!made||at!==doc)return;
   const host=made.options.host,rec={kind,made,revision:host.revision,path:host.guest?'device':'upload',notified:false,blocked:ref.water!==null};
   faces.push(rec);next.retired(made,()=>{rec.notified=true;});
   note(`  → ${kind}에 ${rec.path==='device'?'기기 길':'올리는 길'} 판 ${rec.revision} 코치`);
  },error=>fails.push(`${kind} 열기가 던졌다: ${error?.message}`));
 };
 const actions=[
  [3,()=>open('연습',next.practiceCoach(POOL))],
  [2,()=>open('홈',next.homeCoach(POOL))],
  [2,()=>open('생활',next.lifeCoach())],
  [2,()=>{const at=doc;note('옮기기 물음');next.guestMove({watermarks:{}}).then(result=>{
   if(at!==doc)return;
   note(`  → 옮기기 물음 ${result===null?'학습 줄 없음':result.failed?'못 셈':'셈'}`);
   if(result===null&&!ref.deviceEver)fails.push('(iv) 기기 길인 적이 없는데 옮기기 물음이 학습 줄 없음(null)이다');
  },error=>fails.push(`옮기기 물음이 던졌다: ${error?.message}`));}],
  [1,()=>{const at=doc;note('비우기');next.clearPractice().then(result=>{if(at===doc)note(`  → 비우기 ${result.ok?`됨(판 ${result.revision})`:result.code}`);});}],
  [1,()=>{note('다시 정하기(redecide)');next.redecide();}],
  // 셸 알림 — 살아 있는 올리는 길 코치의 호스트가 서버 답을 알린다: 받기 닫힘(403 — 다시 확인 읽기) · 판 울타리(409, 서버 판이 그 코치보다 뒤일
  // 때) · 쓰기 문 닫힘 · 그 밖(426 — 다시 확인 읽기). 표지로 연 판의 나르개는 받기 때 계정을 다시 읽는다.
  [2,()=>{
   const rec=pick(faces.filter(face=>!face.notified&&face.path==='upload'));if(!rec)return note('알릴 코치 없음');
   const host=rec.made.options.host;
   if(!server.takes){note(`알림: ${rec.kind} 코치에 받기 닫힘`);host.onAccount({kind:'switch',code:'FEATURE_DISABLED',status:403});return;}
   if(server.revision>rec.revision){heard(server.revision);note(`알림: ${rec.kind} 코치에 판 울타리(판 ${server.revision})`);host.onAccount({kind:'account',code:'REVISION_CONFLICT',status:409,revision:server.revision});return;}
   note(`알림: ${rec.kind} 코치에 ${server.sync?'그 밖(426)':'쓰기 문 닫힘'}`);
   host.onAccount(server.sync?{kind:'other',code:'CONTRACT_UNSUPPORTED',status:426}:{kind:'writes',code:'WRITES_DISABLED',status:403});
  }],
  [1,()=>{
   const rec=pick(faces.filter(face=>!face.notified&&face.path==='upload'&&typeof face.made.options.host.transport?.lookback==='function'));
   if(!rec)return note('나르개로 받을 코치 없음');
   note(`${rec.kind} 코치의 나르개 받기(표지로 연 판 — 계정을 다시 읽는다)`);rec.made.options.host.transport.get('sync').catch(()=>{});
  }],
  [12,()=>{if(!pending.length)return note('놓을 답 없음');const entry=pick(pending);note(`놓기: ${entry.label}`);entry.release();}],
  [1,()=>{server.revision+=1;server.cleared={revision:server.revision,at:clock};note(`서버: 다른 기기가 비움 — 판 ${server.revision}`);}],
  [1,()=>{server.revision+=1;server.enabled=!server.enabled;note(`서버: 동의 ${server.enabled?'켬':'끔'} — 판 ${server.revision}`);}],
  [1,()=>{server.sync=!server.sync;note(`서버: 쓰기 문 ${server.sync?'열림':'닫힘'}`);}],
  [2,()=>{server.session=pick(['own','other','closed'].filter(s=>s!==server.session));note(`서버: 세션 ${server.session}`);}],
  [1,()=>{server.takes=!server.takes;note(`서버: 받기 ${server.takes?'열림':'닫힘'}`);}],
  [2,()=>{server.net=!server.net;note(`서버: 망 ${server.net?'이어짐':'끊김'}`);}],
  [2,()=>{clock+=60_000;note('시계: 1분이 지남');}],
  [1,()=>{note('다시 열기(새로고침) — 앞 문서의 잡아 둔 답은 오지 않는다');next.dispose();pending=[];faces=[];ref.water=null;ref.inDoc=0;doc+=1;next=make();}],
 ];
 const total=actions.reduce((sum,[weight])=>sum+weight,0);
 const disk=()=>{
  const mark=markOf(storage,owner),cleared=JSON.parse(storage.getItem(CLEARED_MARK+owner)??'{}'),seen=JSON.parse(storage.getItem(SEEN_MARK+owner)??'{}');
  return {mark:mark.revision??null,settled:cleared.settled??0,asked:cleared.asked??0,seen:seen.seen??0};
 };
 let was=disk();
 const verify=()=>{
  const live=faces.filter(rec=>!rec.notified),floor=seenFails?ref.inDoc:ref.all;
  for(const rec of live)if(rec.revision<floor)fails.push(`(i) 면에 준 ${rec.kind} 코치(판 ${rec.revision})가 도착한 답이 알린 가장 새 판 ${floor}보다 앞선 채 살아 있다`);
  if(ref.water!==null)for(const rec of live)fails.push(`(ii) 거절 뒤 그 뒤에 떠난 읽기가 성공하기 전인데 ${rec.kind} 코치(판 ${rec.revision})가 살아 있다`);
  for(const rec of faces){
   if(rec.blocked&&!rec.notified)fails.push(`(ii) 거절이 선 동안 ${rec.kind} 코치를 주었다`);
   if(rec.notified&&!rec.made.disposed)fails.push(`(iii) 닫힘을 알린 ${rec.kind} 코치를 닫지 않았다`);
   if(!rec.notified&&rec.made.disposed)fails.push(`(iii) 닫은 ${rec.kind} 코치에 닫힘을 알리지 않았다`);
  }
  const now=disk();
  if(was.mark!==null&&!(now.mark>=was.mark))fails.push(`(v) 표지의 판이 내려갔다(${was.mark} → ${now.mark})`);
  for(const name of ['settled','asked','seen'])if(now[name]<was[name])fails.push(`(v) 디스크의 ${name}이 내려갔다(${was[name]} → ${now[name]})`);
  was=now;
 };
 for(let k=0;k<steps&&!fails.length;k+=1){
  let roll=rand()*total;
  for(const [weight,run] of actions){roll-=weight;if(roll<0){run();break;}}
  if(!(server.enabled&&server.sync))ref.deviceEver=true;
  await settle(6);verify();
 }
 if(!fails.length){
  // 살아 있음(vi) — 잡아 둔 답을 모두 풀고 서버를 멀쩡하게 한 뒤(하루가 지난다), 같은 문서를 다시 정한 다음 열기와 다시 연 문서의 열기가 서버의
  // 판 · 길의 코치를 준다(끝없는 PATH_CHANGING · 못 엶 굳음이 없다).
  note('끝: 잡아 둔 답을 모두 풀고 서버를 멀쩡하게 한다(하루가 지난다)');
  Object.assign(server,{net:true,session:'own',takes:true});clock+=24*60*60*1000;auto=true;
  for(let round=0;round<100&&pending.length;round+=1){for(const entry of [...pending])entry.release();await settle(3);}
  await settle();verify();
  const device=!(server.enabled&&server.sync);
  const healthy=async(entry,label)=>{
   let host=null;
   for(let tries=0;tries<3;tries+=1){
    host=(await entry.practiceCoach(POOL))?.options.host??null;await settle();
    if(host&&host.revision===server.revision&&(host.guest===true)===device)return;
   }
   fails.push(`(vi) 살아 있음(${label}): 서버가 판 ${server.revision} · ${device?'기기 길':'올리는 길'}인데 세 번 열어도 그 코치를 주지 않는다(${host?`판 ${host.revision} ${host.guest?'기기 길':'올리는 길'}`:'못 엶'})`);
  };
  if(!fails.length){next.redecide();await healthy(next,'같은 문서를 다시 정한 뒤');}
  next.dispose();
  if(!fails.length){const again=make();await healthy(again,'다시 연 문서');again.dispose();}
 }else next.dispose();
 return {fails,log};
}
// 씨앗 수는 11-27에 정한 대로 넉넉하게 둔다. 보기 규칙의 변형을 처음 잡는 씨앗은 거절 물높이 33 · 거절이 무름 21 · 마지막 비우기의 지금 판
// 16이다(12-04에 잼). 다시 연 문서의 디스크 seen은 이 시험에서 드러나지 않고 장면 표(F3)가 잡는다.
// 표지로 열기의 가장 새 판은 판 정하기 끝의 그물이 코치를 열기 전에 무르므로 코치에서 드러나지 않는다 — 장면 표가 계기 코드(PATH_NETWORK)로
// 잡는다. 짝수 씨앗은 본 판 쓰기가 실패하는 저장소로, 네 씨앗마다 둘은 기기 길로 시작한다. 다시 잴 때는 두 환경 값으로 씨앗 · 걸음 수를 바꾼다.
const RANDOM_SEED_COUNT=1478;
// 씨앗 수 · 걸음 수의 환경값은 양의 정수만 받는다 — -1 같은 값이면 장면을 한 번도 돌리지 않고 지나갔다(l 검수 GPT GG2). 틀린 값이면 떨어진다.
const positiveEnv=(name,fallback)=>{
 const raw=process.env[name];
 if(raw===undefined||raw==='')return fallback;
 const value=Number(raw);
 if(!Number.isSafeInteger(value)||value<1)throw Error(`${name}는 양의 정수여야 한다: ${raw}`);
 return value;
};
const RANDOM_SEEDS=positiveEnv('SYNK_ATLAS_RANDOM_SEEDS',RANDOM_SEED_COUNT);
const RANDOM_STEPS=positiveEnv('SYNK_ATLAS_RANDOM_STEPS',40);
test('입구 무작위 — 씨앗을 고정한 난수로 열기(연습 · 홈 · 생활) · 옮기기 물음 · 비우기 · 다시 정하기 · 잡아 둔 답 풀기 · 서버 사실 바꾸기 · 다시 열기를 40걸음 섞고 걸음마다 불변식을 본다 · 끝에 모든 답을 풀면 서버의 판 · 길로 연다(설계 검토 물음 5의 3)',{timeout:300_000},async()=>{
 for(let seed=1;seed<=RANDOM_SEEDS;seed+=1){
  const seenFails=seed%2===0,device=Math.floor(seed/2)%2===1,{fails,log}=await randomRun(seed,{seenFails,device,steps:RANDOM_STEPS});
  if(fails.length)assert.fail(`씨앗 ${seed}(${device?'기기 길로 시작':'올리는 길로 시작'}${seenFails?' · 본 판 쓰기 실패':''})\n${fails.slice(0,4).join('\n')}\n동작:\n${log.join('\n')}`);
 }
});

// ── 기다림 감싸개(설계 검토 F8) ──────────────────────────────────────────
// 함수 몸(머리의 매개변수 뒤 여는 괄호부터 짝 맞는 닫는 괄호까지)에서 주석 · 글을 걷고, 안에 든 async 함수의 몸도 걷은 글 — 맨 await를 셀 때
// 주석 속 낱말이나 나중에 도는 안쪽 함수의 기다림을 세지 않게.
function bodyOf(source,head){
 const start=source.indexOf(head);
 assert.ok(start>=0&&source.indexOf(head,start+1)<0,`${head}는 원문에 한 번 있어야 한다`);
 let i=source.indexOf('(',start),depth=0,out='';
 for(;;i+=1){const c=source[i];if(c==='(')depth+=1;else if(c===')'&&!--depth)break;}
 i=source.indexOf('{',i);
 // 코드를 읽어 주석 · 글을 걷고 짝 맞는 닫는 중괄호에서 멈춘다. 백틱 글은 글 조각만 걷고 ${…} 안의 식은 코드로 남긴다 — 그 안의 맨 await도
 // 세고, 식 안에 든 백틱이 바깥 글을 일찍 닫아 뒤 코드를 글로 삼키지 않게(j 검수 아르곤 D-5). inside는 ${ 뒤에서 시작해 짝 맞는 }에서 멈춘다.
 const code=(k,inside)=>{
  let text='',level=0;
  for(;k<source.length;k+=1){
   const c=source[k],d=source[k+1];
   if(c==='/'&&d==='/'){k=source.indexOf('\n',k)-1;continue;}
   // 블록 주석은 공백 하나로 바꾼다 — 그냥 걷으면 await/* … */read()가 awaitread()로 붙어 기다림 세기를 지났다(5-3 ② m 검수 GPT GG3).
   if(c==='/'&&d==='*'){k=source.indexOf('*/',k)+1;text+=' ';continue;}
   if(c==='"'||c==="'"){for(k+=1;source[k]!==c;k+=1)if(source[k]==='\\')k+=1;text+='""';continue;}
   if(c==='`'){
    text+='""';
    for(k+=1;source[k]!=='`';k+=1){
     if(source[k]==='\\'){k+=1;continue;}
     if(source[k]==='$'&&source[k+1]==='{'){const part=code(k+2,true);text+=` ${part.text} `;k=part.end;}
    }
    continue;
   }
   if(inside&&c==='}'&&level===0)return {text,end:k};
   text+=c;
   if(c==='{')level+=1;
   else if(c==='}'&&!--level&&!inside)return {text,end:k};
  }
  return {text,end:k};
 };
 out=code(i,false).text;
 const inner=/\basync\s*(?:function\b[^{]*|\([^)]*\)\s*=>\s*|[A-Za-z_$][\w$]*\s*=>\s*)\{/g;
 for(let found;(found=inner.exec(out));){
  let j=found.index+found[0].length-1,level=0;
  for(;j<out.length;j+=1){if(out[j]==='{')level+=1;else if(out[j]==='}'&&!--level)break;}
  out=out.slice(0,found.index)+out.slice(j+1);inner.lastIndex=found.index;
 }
 return out;
}
test('몸 걷기(bodyOf) — 백틱 글의 ${…} 안 식은 코드로 남아 그 안의 맨 await를 세고, 식 안의 백틱 · 글 속 닫는 중괄호가 몸을 일찍 끝내거나 뒤 함수를 삼키지 않는다(j 검수 아르곤 D-5)',()=>{
 const sample=['async function probeBody(a){',' const label=`앞 ${await a} 뒤 ${a?`안 ${1}`:`밖`} 끝`;',' if(a){return `}`;}',' await a;','}','async function after(){ await nothing; }',''].join('\n');
 const body=bodyOf(sample,'async function probeBody(');
 assert.equal((body.match(/\bawait\s/g)??[]).length,2,'보간식 안의 await와 몸의 await를 센다');
 assert.ok(body.trimEnd().endsWith('}')&&!body.includes('nothing'),'짝 맞는 닫는 중괄호에서 멈춘다 — 뒤 함수를 삼키지 않는다');
});
test('기다림 감싸개(설계 검토 F8) — 면의 코치 · 옮기기 물음 · 판 견줌의 기다림은 모두 감싸개(hold)를 지나고, 판 정하기(planNow)와 비우기(clearAccount)의 맨 await 수는 정한 그대로다 — 새 기다림이 세대 검사 없이 들어오지 못한다',()=>{
 const file=process.env.SYNK_ATLAS_NEXT_MODULE??new URL('../world-atlas-next.mjs',import.meta.url);
 const source=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
 const bare=text=>(text.match(/\bawait\b(?!\s*hold\()/g)??[]).length;
 // planNow의 셋은 판 정하기 · 다시 읽기 · 판 견줌이다 — 그 뒤 그물 → 표지 쓰기 → 돌려주기 사이에는 기다림이 없다(F1). clearAccount의 일곱은 세대를
 // 손으로 보는 기다림이다(비우기는 서버에 닿은 뒤 세대와 무관하게 마친다).
 const expected={'async function faceCoach(':0,'    async guestMove(':0,'async function settleOnce(':0,'async function planNow(':3,'async function clearAccount(':7};
 for(const [head,count] of Object.entries(expected))assert.equal(bare(bodyOf(source,head)),count,`${head.trim()} … 의 맨 await 수`);
 assert.ok(/\bawait\s+hold\(/.test(bodyOf(source,'    async guestMove(')),'옮기기 물음은 감싸개로 기다린다');
});
// 확인 읽기의 문은 하나다(j 설계 검토 뿌리 라). 판을 다시 읽어 확인하는 자리마다 결과를 따로 받아 갈렸다(j 검수 F1468 · F1714 · J694) — 미확인 풀기(adopt)는
// 그 문 안에서만, 길 표지의 문(takePath)은 그 문 · markWent · planNow에서만 부르는지 원문으로 센다. 점 뒤의 같은 이름(기록부의 .adopt())은 다른 함수다.
test('확인 읽기의 문은 하나다 — adopt는 그 문(confirmRead) 안에서만, takePath는 그 문 · markWent · planNow에서만 부른다(j 설계 검토 뿌리 라)',()=>{
 const file=process.env.SYNK_ATLAS_NEXT_MODULE??new URL('../world-atlas-next.mjs',import.meta.url);
 const source=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
 const code=source.split('\n').filter(line=>!line.trim().startsWith('//')).join('\n');
 const calls=(text,name)=>[...text.matchAll(new RegExp(`(?<![.\\w$])${name}\\s*\\(`,'g'))].length-[...text.matchAll(new RegExp(`\\bfunction ${name}\\s*\\(`,'g'))].length;
 assert.equal(calls(code,'adopt'),1,'adopt를 부르는 곳은 하나다');
 assert.equal(calls(bodyOf(source,'function confirmRead('),'adopt'),1,'그 하나는 확인 읽기의 문 안이다');
 assert.equal(calls(code,'takePath'),3,'takePath를 부르는 곳은 셋이다');
 for(const head of ['function confirmRead(','function markWent(','async function planNow('])assert.equal(calls(bodyOf(source,head),'takePath'),1,`${head} … 안에 하나다`);
});
// 끝 그물은 하나다(같은 종류 훑기 넷째 물음 · 설계 주인 11-30 18시 (가)). 코치를 내주기 직전의 검사(거절 · 더 새 판 · 본 판 · 비운 판 · 길 표 · 표지로
// 연 판의 울타리)는 staleWhy 한 함수에 두고, 부르는 자리는 planNow의 그물, coachFor가 코치를 돌려주는 끝, 서버 비우기를 보내는 문 셋이다. 자리마다 검사를 다시 적다가 하나가
// 빠지지 않게 부르는 수를 원문으로 센다. coachFor에는 기다림이 없다 — 끝의 검사와 돌려주기 사이에 다른 탭의 쓰기가 끼지 않게(planNow의 기다림 수는
// 「기다림 감싸개」 시험이 센다).
// 셋째 자리는 서버 비우기를 보내는 문(clearDoor)이다 — 엔진 reset이 대기열을 올린 뒤 부르는 문 안에서 닫힘 · 세대 · 끝 그물을 읽고 곧바로
// 보낸다. 앞은 clearAccount가 reset 앞에서 읽어 올리는 사이의 변화를 지나쳤다(설계 주인 12-01 12시 40분 — l 검수 GPT GK1 · GQ1).
test('끝 그물은 하나다 — staleWhy를 부르는 곳은 planNow의 그물 · coachFor의 끝 · 서버 비우기를 보내는 문 셋이고, coachFor에는 기다림이 없고 문은 검사와 서버 비우기 요청 사이에 기다림이 없다(설계 주인 11-30 18시 · 23시 10분 · 12-01 12시 40분)',()=>{
 const file=process.env.SYNK_ATLAS_NEXT_MODULE??new URL('../world-atlas-next.mjs',import.meta.url);
 const source=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
 const code=source.split('\n').filter(line=>!line.trim().startsWith('//')).join('\n');
 const calls=(text,name)=>[...text.matchAll(new RegExp(`(?<![.\\w$])${name}\\s*\\(`,'g'))].length-[...text.matchAll(new RegExp(`\\bfunction ${name}\\s*\\(`,'g'))].length;
 assert.equal(calls(code,'staleWhy'),3,'끝 그물을 부르는 곳은 셋이다');
 for(const head of ['async function planNow(','function coachFor(','async function clearDoor('])assert.equal(calls(bodyOf(source,head),'staleWhy'),1,`${head} … 안에 하나다`);
 assert.equal(calls(bodyOf(source,'async function clearAccount('),'staleWhy'),0,'비우기는 reset 앞에서 끝 그물을 읽지 않는다 — 문이 읽는다');
 const door=bodyOf(source,'async function clearDoor(').split('\n').filter(line=>!line.trim().startsWith('//')).join('\n');
 const check=door.indexOf('disposed ?'),send=door.indexOf('return to.clear()');
 assert.ok(check>=0&&send>check&&door.indexOf('staleWhy(')>check&&door.indexOf('staleWhy(')<send,'문은 닫힘 · 세대 · 끝 그물을 읽은 뒤 서버 비우기를 보낸다');
 // 세대 견줌도 보내기 앞의 막는 조건에 든다 — 위 단언은 세 자리의 차례만 보아 세대 견줌을 지워도 지났다(5-3 ② m 검수 GPT GG5).
 assert.match(door.slice(check,send),/\bat\s*!==\s*generation\b/,'보내기 앞의 막는 조건에 세대 견줌이 든다');
 // 보낸 때는 문이 막는 조건을 지난 뒤 · 요청 바로 앞에 적는다 — 비우기의 사실은 문 하나가 적는다(설계 주인 12-01 19시 — m 검수 GPT GR1 · A 전 묶음).
 const stamp=door.indexOf('gate.sent = Date.now()');
 assert.ok(stamp>door.indexOf('if (gate.blocked)')&&stamp<send,'보낸 때는 막는 조건 뒤 · 요청 바로 앞에 적는다');
 assert.doesNotMatch(bodyOf(source,'async function clearAccount('),/\.sent\s*=(?!=)/,'보낸 때를 문 밖에서 적지 않는다');
 assert.equal((door.slice(check,send).match(/\bawait\b/g)??[]).length,0,'검사와 서버 비우기 요청 사이에 기다림이 없다');
 assert.equal((door.match(/\.clear\(\)/g)??[]).length,1,'문은 서버 비우기를 한 번 보낸다');
 assert.equal((code.match(/\bto\.clear\(\)|transport\.clear\(\)/g)??[]).length,1,'서버 비우기 요청을 보내는 곳은 문 하나다');
 assert.equal(calls(bodyOf(source,'async function clearAccount('),'clearDoor'),1,'두 길 모두 엔진 reset에 문을 넘긴다');
 const start=code.indexOf('  function coachFor(');
 const whole=code.slice(start,code.indexOf('\n  }\n',start));
 assert.ok(start>=0&&whole.includes('staleWhy('),'coachFor의 몸을 찾았다');
 assert.equal((whole.match(/\b(?:await|async)\b/g)??[]).length,0,'coachFor에는 기다림이 없다');
});

// 코치의 살아 있음은 술어 하나(alive — 그 코치를 연 세대가 지금 세대인가)로 읽는다. 닫은 코치 표(gone)는 은퇴의 다음 차례에 적혀 같은 차례의
// 무르기를 놓쳤다 — gone은 무른 까닭을 전하는 retired만 읽는다(뿌리 바 — 설계 주인 12-01 12시 40분 · l 검수 GPT GQ3).
test('코치의 살아 있음은 술어 하나다 — 맨 gone.has( 는 무른 까닭을 전하는 retired 하나뿐이고, 판 끝 · 돌아보기 · 첫 답 · 판 응답 읽기는 alive를 읽는다(뿌리 바 — l 검수 GPT GQ3)',()=>{
 const file=process.env.SYNK_ATLAS_NEXT_MODULE??new URL('../world-atlas-next.mjs',import.meta.url);
 const source=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
 const code=source.split('\n').filter(line=>!line.trim().startsWith('//')).join('\n');
 const bare=text=>(text.match(/(?<![.\w$])gone\.has\(/g)??[]).length;
 assert.equal(bare(code),1,'맨 gone.has( 는 하나다');
 assert.equal(bare(bodyOf(source,'retired(made, fn) {')),1,'그 하나는 무른 까닭을 전하는 retired에 있다');
 const alive=text=>(text.match(/(?<![.\w$])alive\(made\)/g)??[]).length;
 assert.equal(alive(bodyOf(source,'async function gameEnded(')),2,'판 끝은 셈을 기다리기 앞뒤로 살아 있음을 읽는다');
 for(const head of ['lookbackOf(made) {','firstAnswersOf(made) {'])assert.equal(alive(bodyOf(source,head)),1,`${head} … 살아 있음을 읽는다`);
 assert.equal(alive(bodyOf(source,'async readResponses(made) {')),3,'판 응답 읽기는 시작 · 거절 · 끝에서 살아 있음을 읽는다');
 assert.ok(/openedAt\.set\(made, at\)/.test(bodyOf(source,'async function open(')),'코치를 연 세대를 연 자리에서 적는다');
});

test('줄에서 울타리를 넣는 자리는 하나다 — 계정 줄을 읽는 문(view.line)이 닫힌 줄의 올리는 길 울타리를 넣고, 판 정하기 · 확인 읽기의 문은 따로 넣지 않는다(뿌리 마 — 설계 주인 11-30 21시 지을 것 1)',()=>{
 const file=process.env.SYNK_ATLAS_NEXT_MODULE??new URL('../world-atlas-next.mjs',import.meta.url);
 const source=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
 const code=source.split('\n').filter(line=>!line.trim().startsWith('//')).join('\n');
 const view=bodyOf(source,'export function createAccountView(');
 assert.equal((view.match(/\bfences\.add\s*\(/g)??[]).length,2,'보기에서 울타리를 넣는 곳은 줄 읽음 · 판 알림 둘이다');
 assert.equal((code.match(/\bfences\.add\s*\(/g)??[]).length,2,'입구 전체에서도 둘이다');
 assert.equal((code.match(/fence:\s*\{\s*path:\s*'upload'/g)??[]).length,0,'입구가 닫힌 줄의 울타리를 판 알림으로 따로 넣지 않는다');
 assert.equal((code.match(/\bfenceClosedUpload\b/g)??[]).length,0,'확인 읽기의 문이 울타리를 따로 넣지 않는다');
 // 주석을 걷은 원문에서 찾는다 — 주석에 남긴 같은 줄로 자리 검사를 지나지 않게(l 검수 GPT GG3).
 const plain=source.split('\n').map(line=>(line.trim().startsWith('//')?'':line)).join('\n');
 const at=plain.indexOf('if (!(line.learning.enabled === true && line.learningSync === true)) fences.add(`upload:${revision}`);');
 assert.ok(at>plain.indexOf('    line(ticket, line) {')&&at<plain.indexOf('    refuse() {')&&plain.indexOf('    line(ticket, line) {')>plain.indexOf('export function createAccountView('),'줄 읽음의 문(view.line) 안에 있다');
 assert.ok(source.includes('if (!(line.learning.enabled === true && line.learningSync === true)) fences.add(`upload:${revision}`);'),'줄 읽음의 문이 닫힌 줄의 울타리를 넣는다');
});
