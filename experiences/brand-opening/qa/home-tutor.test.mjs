import test from 'node:test';
import assert from 'node:assert/strict';
import {homeTutorRecommendation,homeTutorPracticeRecommendation,homeTutorLine} from '../home-tutor-lines.mjs';
import {LESSONS,PACKS} from '../../synk-world-app/life-content.mjs';
import {createLifeProgress} from '../../synk-world-app/life-progress.mjs';
import {readFileSync} from 'node:fs';
import {createPressWait,createLearningHold} from '../home-tutor.mjs';

const DAY=86400000;
const greeting=LESSONS.find(l=>l.id==='greetings-expressions');
const cafe=LESSONS.find(l=>l.id==='cafe-apply');
function fixture({owner='home-tutor-test',packs=PACKS,lessons=LESSONS,phase=null,code=null,rejected=false,raw=null}={}){
 const values=new Map();let tick=1000000,sequence=0,writes=0;
 const storage={getItem:key=>values.get(key)??raw,setItem(key,value){writes++;values.set(key,String(value));}};
 const progress=createLifeProgress({storage,owner,now:()=>tick,uuid:()=>`home-attempt-${++sequence}`,
  ...(phase?{mode:'account',getSaveStatus:()=>({phase,code,rejected})}:{})});
 const input=()=>({owner,summary:progress.summary(packs,lessons),snapshot:progress.exportSnapshot(),lessons,now:tick});
 const recommend=extra=>homeTutorRecommendation({...input(),...extra});
 progress.summary(packs,lessons);
 return {owner,progress,input,recommend,advance:ms=>tick+=ms,writes:()=>writes,stored:()=>[...values]};
}
function answer(f,lesson,index,{correct=false,helped=false}={}){
 f.progress.startLesson(lesson);const q=lesson.questions[index];
 f.progress.recordAnswer({lessonId:lesson.id,questionId:q.id,correct,helped,
  choiceId:correct?q.answerId:q.choices.find(c=>c.id!==q.answerId).id});
 return q;
}
function freezeDeep(value){if(value&&typeof value==='object'){Object.freeze(value);for(const child of Object.values(value))freezeDeep(child);}return value;}

test('home waits for the same owner and does not turn unreadable or conflicted records into a new learner',()=>{
 const f=fixture(),input=f.input();
 assert.deepEqual(homeTutorRecommendation(),{kind:'loading'});
 assert.deepEqual(homeTutorRecommendation({...input,owner:'another-account'}),{kind:'loading'});
 assert.deepEqual(homeTutorRecommendation({...input,snapshot:{...input.snapshot,owner:'another-account'}}),{kind:'loading'});
 assert.deepEqual(homeTutorRecommendation({...input,summary:{...input.summary,owner:'another-account'}}),{kind:'loading'});
 // 같은 주인의 요약이 읽지 못함 · 맞지 않음이면 기록 사본이 없거나 다른 주인 것이어도 「내 계정」으로 안내한다(첫 세우기가 실패하면 사본이 오지 않는다).
 for(const phase of ['unreadable','conflict'])for(const snapshot of [undefined,null,{...input.snapshot,owner:'another-account'}])
  assert.deepEqual(homeTutorRecommendation({...input,snapshot,summary:{...input.summary,status:{phase}}}),{kind:'unavailable'},`${phase} · ${snapshot?.owner??snapshot}`);
 assert.deepEqual(fixture({phase:'loading'}).recommend(),{kind:'loading'});
 assert.deepEqual(fixture({phase:'conflict'}).recommend(),{kind:'unavailable'});
 assert.deepEqual(fixture({phase:'unsaved',code:'LIFE_PROGRESS_REJECTED'}).recommend(),{kind:'unavailable'});
 assert.equal(fixture({phase:'unsaved'}).recommend().kind,'start','a readable unsaved draft still belongs to this learner');
 const rejected=fixture({phase:'synced',rejected:true});
 assert.equal(rejected.progress.status().phase,'unsaved');
 assert.equal(rejected.progress.status().rejected,true);
 assert.deepEqual(rejected.recommend(),{kind:'unavailable'},'a rejected write blocks recommendations even without an error code');
 const unreadable=fixture({raw:'{"version":1'});
 assert.equal(unreadable.progress.status().phase,'unreadable');
 assert.deepEqual(unreadable.recommend(),{kind:'unavailable'});
 assert.equal(unreadable.writes(),0);
});

test('a first visit offers its real first lesson and an interrupted lesson keeps its own title and position',()=>{
 const f=fixture();
 assert.deepEqual(f.recommend(),{kind:'start',title:greeting.title,command:'learn',label:'오늘의 학습 시작'});
 const lesson=LESSONS.find(l=>l.id==='plans-story');f.progress.startLesson(lesson);
 f.progress.setStage(lesson.id,{phase:'story',sceneIndex:1,questionIndex:0});
 const before=f.progress.exportSnapshot();
 // 10-19: 열어 보기만 한 레슨(답한 문항 없음)은 다음 레슨으로 남지만(제목·자리 그대로) 「하던 학습」이 아니다 — 돌아온 복습을 가리지 않게.
 assert.deepEqual(f.recommend(),{kind:'start',title:lesson.title,command:'learn',label:'오늘의 학습 시작'});
 assert.deepEqual(f.progress.exportSnapshot(),before);
 assert.equal(f.progress.lessonState(lesson.id).stage.sceneIndex,1,'the opened lesson keeps its own position');
 answer(f,lesson,0,{correct:true});
 assert.deepEqual(f.recommend(),{kind:'resume',title:lesson.title,command:'learn',label:'하던 학습 이어 하기'});
});

test('a selected activity keeps its main action while actual difficulties remain available as guided help',()=>{
 const f=fixture(),q=answer(f,greeting,0),input=f.input();
 input.summary.education={selected:{label:'듣기 게임',route:'game'},reason:'다시 들어 볼 표현이 있어요.'};
 const before=structuredClone(input.snapshot),main=homeTutorRecommendation(input),practice=homeTutorPracticeRecommendation(input);
 assert.equal(main.title,'듣기 게임');assert.equal(main.command,'learn');assert.equal(main.reason,input.summary.education.reason);
 assert.equal(practice.id,q.id);assert.equal(practice.command,'practice');
 assert.deepEqual(input.snapshot,before,'offering guided help must not change the first answer or review schedule');
 assert.equal(homeTutorPracticeRecommendation({...input,owner:'another-account'}),null);
 assert.equal(homeTutorPracticeRecommendation({...input,summary:{...input.summary,status:{phase:'unreadable'}}}),null);
 assert.equal(homeTutorPracticeRecommendation({...input,practised:new Map([[q.id,practice.lastAt]])}),null);
});

test('an unavailable activity plan offers conditions instead of carrying a previous lesson forward',()=>{
 const f=fixture(),input=f.input();input.summary.education={status:'unavailable',selected:null};
 const result=homeTutorRecommendation(input);
 assert.equal(result.kind,'conditions');assert.equal(result.command,'study');assert.equal(result.label,'학습 조건 바꾸기');
 for(const id of ['marin','kkamong','mongle'])assert.match(homeTutorLine(id,result),/조건/);
 assert.deepEqual(homeTutorRecommendation({...input,summary:{...input.summary,status:{phase:'loading'}}}),{kind:'loading'});
});

test('scheduled expressions take precedence over another lesson without being called a mistake',()=>{
 const f=fixture(),q=answer(f,greeting,0,{correct:true});
 assert.equal(f.progress.exportSnapshot().reviews[q.review.id].lapses,0);
 assert.equal(f.recommend().kind,'resume');
 f.advance(DAY);
 assert.equal(f.recommend().kind,'review');assert.equal(f.recommend().command,'review');assert.equal(f.recommend().label,'오늘의 복습 열기');
 assert.equal(f.recommend().memory.kind,'independent');assert.equal(f.recommend().memory.when,'어제');
});

test('finishing the available canonical lessons offers the library until an actual review becomes due',()=>{
 const pack=PACKS.find(p=>p.id==='greetings'),lessons=LESSONS.filter(l=>l.packId===pack.id);
 const f=fixture({packs:[pack],lessons});
 for(const lesson of lessons){for(let index=0;index<lesson.questions.length;index++)answer(f,lesson,index,{correct:true});f.progress.finishLesson(lesson.id);}
 assert.equal(f.input().summary.allCompleted,true);
 assert.deepEqual(f.recommend(),{kind:'complete',command:'packs',label:'생활 팩 둘러보기'});
 f.advance(DAY);assert.equal(f.recommend().kind,'review');
});

test('wrong or assisted answers are remembered, but an independent successful transfer retires that difficulty',()=>{
 const f=fixture(),wrong=answer(f,greeting,0),right=answer(f,greeting,1,{correct:true});
 assert.equal(f.recommend().id,wrong.id);
 assert.equal(f.progress.exportSnapshot().reviews[right.review.id].lapses,0);
 f.advance(1);const assisted=answer(f,cafe,0,{correct:true,helped:true});
 assert.equal(f.recommend().id,assisted.id);
 f.advance(60000);const run=f.progress.startReview();
 for(const id of run.ids)f.progress.answerReview({id,runId:run.id,correct:true});
 for(const q of [wrong,assisted]){const record=f.progress.exportSnapshot().reviews[q.review.id];assert.equal(record.lapses,1);assert.equal(record.streak,1);}
 assert.equal(f.recommend().kind,'resume','historical lapses alone must not keep calling a solved expression difficult');
});

test('an already due difficulty precedes a more recent future one; within due expressions the latest comes first',()=>{
 const f=fixture(),older=answer(f,greeting,0);
 f.advance(60001);const newer=answer(f,cafe,0);
 assert.equal(f.recommend().id,older.id,'finish the earlier appointment before a not-yet-due difficulty');
 f.advance(60000);
 assert.equal(f.recommend().id,newer.id,'both are due, so the most recent unresolved expression is first');
 assert.equal(f.recommend().lastAt,f.progress.exportSnapshot().reviews[newer.review.id].lastAt);
});

test('guided practice suppresses only that exposure during this visit and a new difficult review brings it back',()=>{
 const f=fixture(),q=answer(f,greeting,0),first=f.progress.exportSnapshot().reviews[q.review.id];
 const practised=new Map([[q.id,first.lastAt]]);
 assert.equal(f.recommend({practised}).kind,'resume');
 f.advance(60000);
 assert.equal(f.recommend({practised}).kind,'review','guided work must not erase the scheduled review');
 const run=f.progress.startReview();f.progress.answerReview({id:q.review.id,runId:run.id,correct:false});
 const next=f.recommend({practised});
 assert.equal(next.kind,'difficult');assert.equal(next.id,q.id);assert.ok(next.lastAt>first.lastAt);
 assert.equal(practised.get(q.id),first.lastAt,'selection must not silently mark a newer exposure practised');
});

test('stored review IDs must map to the canonical lesson, original question and transfer before their wording is used',()=>{
 const f=fixture(),q=answer(f,cafe,0),input=f.input(),record=input.snapshot.reviews[q.review.id];
 for(const patch of [{lessonId:'missing-lesson'},{questionId:'missing-question'},{id:'missing-transfer'}]){
  const snapshot=structuredClone(input.snapshot);snapshot.reviews[q.review.id]={...record,...patch};
  assert.equal(homeTutorRecommendation({...input,snapshot}).kind,'resume');
 }
 const snapshot=structuredClone(input.snapshot);snapshot.reviews[q.review.id].title='untrusted stored expression';
 const recommendation=homeTutorRecommendation({...input,snapshot});
 assert.equal(recommendation.title,cafe.expressions.find(e=>e.id===q.expressionId).korean);
 assert.equal(recommendation.lessonTitle,cafe.title);assert.equal(recommendation.id,q.id);
 assert.doesNotMatch(JSON.stringify(recommendation),/untrusted/);
});

test('all three tutors use distinct canonical speech and quote the actual recommended expression',()=>{
 const f=fixture();answer(f,cafe,0);const recommendation=f.recommend();
 for(const kind of ['loading','unavailable','difficult','review','resume','start','complete']){
  const r={...recommendation,kind};
  const marin=homeTutorLine('marin',r),kkamong=homeTutorLine('kkamong',r),mongle=homeTutorLine('mongle',r);
  assert.ok(marin);assert.doesNotMatch(marin,/[!?？！]/);assert.match(marin,/확인|기록|준비/);
  assert.match(kkamong,/이 몸|내가/);assert.match(mongle,/[!?]/);assert.equal(new Set([marin,kkamong,mongle]).size,3);
  if(['difficult','resume','start'].includes(kind))for(const text of [marin,kkamong,mongle])assert.ok(text.includes(`「${r.title}」`));
 }
 for(const id of ['marin','kkamong','mongle']){
  const text=homeTutorLine(id,recommendation,{completed:recommendation.id});
  assert.ok(text);assert.doesNotMatch(text,/숙달|완벽|독립 정답|모두 해결/);
  if(id==='marin')assert.doesNotMatch(text,/[!?？！]/);
 }
 assert.equal(homeTutorLine('unknown',recommendation),'');
});

test('recommendations and their dialogue never write progress, clear a first error, or move review appointments',()=>{
 const f=fixture(),q=answer(f,cafe,0);f.advance(60000);f.progress.startReview();
 const input=freezeDeep(f.input()),before=f.progress.exportSnapshot(),stored=f.stored(),writes=f.writes(),practised=new Map();
 for(let i=0;i<4;i++){
  const recommendation=homeTutorRecommendation({...input,practised});
  for(const id of ['marin','kkamong','mongle'])homeTutorLine(id,recommendation,{completed:i%2?q.id:''});
 }
 assert.deepEqual(f.progress.exportSnapshot(),before);assert.deepEqual(f.stored(),stored);assert.equal(f.writes(),writes);assert.equal(practised.size,0);
 assert.equal(before.lessons[cafe.id].answers[q.id].correct,false);
 assert.equal(before.reviews[q.review.id].dueAt,input.snapshot.reviews[q.review.id].dueAt);
});

test('a preferred due expression enters the first review slot even when it was outside the batch limit',()=>{
 const f=fixture();
 for(const lesson of LESSONS.slice(0,3))for(let index=0;index<lesson.questions.length;index++){answer(f,lesson,index);f.advance(1);}
 f.advance(60000);const due=f.progress.dueReviews(),preferred=due[8].id,before=f.progress.exportSnapshot();
 const run=f.progress.startReview(6,preferred);
 assert.deepEqual(run.ids,[preferred,...due.slice(0,5).map(r=>r.id)]);
 assert.equal(new Set(run.ids).size,6);
 assert.deepEqual(f.progress.exportSnapshot().reviews,before.reviews,'prioritizing an appointment must not change its timing or grade');
 assert.deepEqual(f.progress.exportSnapshot().lessons,before.lessons);
});

test('preferring another expression never replaces or reorders an unfinished review and its assistance',()=>{
 const f=fixture();for(let index=0;index<greeting.questions.length;index++)answer(f,greeting,index);
 f.advance(60000);const run=f.progress.startReview(2);
 f.progress.answerReview({id:run.ids[0],runId:run.id,correct:true});f.progress.markReviewHelp(run.ids[1]);
 const before=f.progress.exportSnapshot(),writes=f.writes(),outside=greeting.questions[2].review.id;
 assert.deepEqual(f.progress.startReview(6,outside),before.activeReview);
 assert.deepEqual(f.progress.exportSnapshot(),before);assert.equal(f.writes(),writes);
});

test('a preferred future or missing expression cannot become due or displace a real due appointment',()=>{
 for(const value of ['future','missing']){
  const f=fixture(),due=answer(f,greeting,0),future=answer(f,greeting,1,{correct:true});
  f.advance(60000);const preferred=value==='future'?future.review.id:'missing-transfer';
  assert.deepEqual(f.progress.startReview(1,preferred).ids,[due.review.id]);
 }
 const f=fixture(),future=answer(f,greeting,0,{correct:true}),before=f.progress.exportSnapshot();
 assert.equal(f.progress.startReview(6,future.review.id),null);
 assert.equal(f.progress.startReview(6,'missing-transfer'),null);
 assert.deepEqual(f.progress.exportSnapshot(),before);
});
// 시작 단추의 기다림(B 전 묶음 15 · 한계 잣대 30): 누른 뒤 0.3초 안에 공부가 열리지 않을 때만 기다림이 서고, 열리거나 끝나면 거둔다.
const settle=async()=>{for(let i=0;i<6;i++)await Promise.resolve();};
function waitFixture(t){
 t.mock.timers.enable({apis:['setTimeout']});
 const changes=[];const wait=createPressWait({onChange:()=>changes.push(wait.shown())});
 // 길마다 제 풀기 · 거절을 따로 쥔다(last는 마지막에 누른 길).
 let last=null;const run=()=>new Promise((ok,no)=>{last={ok,no};});
 return {wait,changes,run,last:()=>last,resolve:value=>last.ok(value),reject:error=>last.no(error),tick:ms=>t.mock.timers.tick(ms)};
}
test('시작 단추의 기다림은 0.3초가 지나도 열리지 않을 때만 서고, 길이 끝나면(풀림 · 거절) 거둔다(B 전 묶음 15)',async t=>{
 const f=waitFixture(t);
 f.wait.arm().follow(f.run());
 f.tick(299);await settle();
 assert.equal(f.wait.shown(),false,'0.3초 전에는 단추 그대로');assert.deepEqual(f.changes,[]);
 f.tick(1);
 assert.equal(f.wait.shown(),true,'0.3초에 기다림이 선다');assert.deepEqual(f.changes,[true]);
 f.resolve();await settle();
 assert.equal(f.wait.shown(),false,'길이 끝나면 거둔다');assert.deepEqual(f.changes,[true,false]);
 f.tick(1000);await settle();assert.deepEqual(f.changes,[true,false],'끝난 뒤에는 다시 서지 않는다');

 f.wait.arm().follow(f.run());f.tick(300);assert.equal(f.wait.shown(),true);
 f.reject(Error('열지 못함'));await settle();
 assert.equal(f.wait.shown(),false,'거절된 길도 거둔다');assert.deepEqual(f.changes,[true,false,true,false]);
});
test('0.3초 안에 끝나거나 그 자리에서 열린 길에는 기다림이 서지 않는다(B 전 묶음 15)',async t=>{
 const f=waitFixture(t);
 f.wait.arm().follow(f.run());f.tick(120);f.resolve();await settle();f.tick(500);
 assert.equal(f.wait.shown(),false,'0.3초 안에 끝난 길');
 f.wait.arm().follow(undefined);await settle();f.tick(500);
 assert.equal(f.wait.shown(),false,'약속이 아닌 값은 곧 끝난 길이다');
 // 누른 길이 그 자리에서 공부를 열면 홈이 가려져(setActive(false)) follow 전에 거둔다 — 길이 아직 안 끝나도 서지 않는다.
 const press=f.wait.arm();f.wait.stop();press.follow(f.run());f.tick(1000);await settle();
 assert.equal(f.wait.shown(),false,'그 자리에서 열린 길');
 f.resolve();await settle();
 // 누르는 길이 곧바로 던지면 drop으로 거둔다.
 f.wait.arm().drop();f.tick(1000);
 assert.equal(f.wait.shown(),false,'던진 길');
 assert.deepEqual(f.changes,[],'한 번도 서지 않았으니 다시 그리지도 않는다');
});
test('보이는 기다림은 홈이 가려지면(stop) 거두고, 다시 누르면 앞 길의 끝이 새 기다림을 거두지 않는다(B 전 묶음 15)',async t=>{
 const f=waitFixture(t);
 f.wait.arm().follow(f.run());const first=f.last().ok;f.tick(300);
 f.wait.stop();
 assert.equal(f.wait.shown(),false,'공부가 열려 홈이 가려지면 거둔다');assert.deepEqual(f.changes,[true,false]);
 f.wait.stop();assert.deepEqual(f.changes,[true,false],'거둔 뒤 다시 거둬도 다시 그리지 않는다');
 first();await settle();assert.deepEqual(f.changes,[true,false],'가려진 뒤 끝난 길은 아무것도 바꾸지 않는다');

 f.wait.arm().follow(f.run());const older=f.last().ok;f.tick(300);assert.equal(f.wait.shown(),true);
 f.wait.arm().follow(f.run());
 assert.equal(f.wait.shown(),false,'다시 누르면 새로 잰다');
 older();await settle();f.tick(299);
 assert.equal(f.wait.shown(),false,'앞 길이 끝나도 새 기다림은 그대로 잰다');
 f.tick(1);assert.equal(f.wait.shown(),true,'새 길의 0.3초에 다시 선다');
 f.resolve();await settle();assert.equal(f.wait.shown(),false);
 assert.deepEqual(f.changes,[true,false,true,false,true,false]);
});
test('홈은 시작 단추의 길 약속을 튜터 카드에 넘기고, 그 약속은 연 길이 끝날 때 풀린다(B 전 묶음 15)',()=>{
 const home=readFileSync(new URL('../home.mjs',import.meta.url),'utf8');
 assert.match(home,/learn:command=>callLearning\(command\),/,'홈이 약속을 버리지 않고 넘긴다');
 const call=home.slice(home.indexOf('async function callLearning(command){'),home.indexOf('async function callLearningReady(command){'));
 assert.match(call,/await openTutor\(\{then:\(\)=>\(ran=callLearningReady\(command\)\)\}\);/,'튜터 창이 곧바로 부른 길을 붙잡는다');
 assert.match(call,/await Promise\.resolve\(ran\)\.catch\(\(\)=>\{\}\);/,'그 길이 끝날 때 풀리고, 오류는 전처럼 알리지 않는다');
});

// 조용히 다시 읽기(12-05): 같은 주인의 계정 기록을 다시 세우는 동안 홈은 앞 계획을 그대로 두고, 새 계획이 서면 한 번에 바꿔 그린다.
function holdFixture(options={}){
 const painted=[],timers={pending:new Map(),next:1,setTimeout(fn){const id=this.next++;this.pending.set(id,fn);return id;},clearTimeout(id){this.pending.delete(id);},fire(){for(const [id,fn] of [...this.pending]){this.pending.delete(id);fn();}}};
 const hold=createLearningHold({paintLearning:(summary,details)=>painted.push(['learning',summary,details]),paintStudy:plan=>painted.push(['study',plan]),timers,...options});
 return {hold,painted,timers};
}
const heldSummary=(owner,phase='synced',extra={})=>({owner,completed:2,total:22,status:{phase,...extra}});
const heldPlan=state=>({selected:state==='engine'?{id:'a'}:null,today:{items:[],state}});

test('조용히 다시 읽기 — 쥐지 않았으면 아무것도 삼키지 않는다',async()=>{
 const {hold,painted}=holdFixture();
 assert.equal(hold.active(),false);
 assert.equal(hold.learning(heldSummary('a','loading')),false);
 assert.equal(hold.study(heldPlan('checking')),false);
 assert.equal(hold.release(),false);
 await hold.wait();
 assert.deepEqual(painted,[]);
});

test('조용히 다시 읽기 — 불러오는 중 요약과 확인 중 계획은 그리지 않고, 새 계획이 서면 쥔 요약을 먼저 그리고 놓는다',async()=>{
 const {hold,painted,timers}=holdFixture();
 assert.equal(hold.start('a'),true);
 assert.equal(hold.learning(heldSummary('a','loading')),true,'불러오는 중은 삼킨다');
 assert.equal(hold.study(null),true,'통로가 서기 전의 빈 계획도 삼킨다');
 const summary=heldSummary('a'),details={snapshot:{owner:'a',revision:3}};
 assert.equal(hold.learning(summary,details),true,'새 기록의 요약은 쥔다');
 assert.equal(hold.study(heldPlan('checking')),true,'확인 중 계획은 쥔다');
 assert.deepEqual(painted,[],'그사이 홈은 그대로다');
 let opened=false;const waiting=hold.wait().then(()=>{opened=true;});
 await Promise.resolve();assert.equal(opened,false,'그사이 누른 길은 기다린다');
 assert.equal(hold.study(heldPlan('engine')),false,'선 계획은 부른 쪽이 그린다');
 assert.deepEqual(painted,[['learning',summary,details]],'쥔 요약을 먼저 그린다 — 쥔 확인 중 계획은 버린다');
 assert.equal(hold.active(),false);
 await waiting;assert.equal(opened,true,'새 계획이 서면 누른 길이 열린다');
 assert.equal(timers.pending.size,0,'한도 시계를 거둔다');
 assert.equal(hold.learning(heldSummary('a','loading')),false,'놓은 뒤에는 삼키지 않는다');
});

test('조용히 다시 읽기 — 읽지 못함 · 맞지 않음 · 거절 · 다른 주인의 요약이 오면 쥔 것을 버리고 그 요약을 그대로 그리게 한다',async()=>{
 for(const next of [heldSummary('a','unreadable'),heldSummary('a','conflict'),heldSummary('a','unsaved',{rejected:1}),heldSummary('a','offline',{code:'LIFE_PROGRESS_REJECTED'}),heldSummary('b','loading'),heldSummary('guest')]){
  const {hold,painted}=holdFixture();
  hold.start('a');hold.learning(heldSummary('a'),{snapshot:{owner:'a'}});hold.study(heldPlan('checking'));
  const waiting=hold.wait();
  assert.equal(hold.learning(next),false,JSON.stringify(next.status)+' '+next.owner);
  assert.deepEqual(painted,[],'쥔 것은 그리지 않는다');
  assert.equal(hold.active(),false);
  await waiting;
 }
});

test('조용히 다시 읽기 — 다시 세우기가 겹치면 앞 기록의 것을 버리고, 한도가 지나면 쥔 것을 요약 → 계획 차례로 그리고 놓는다',async()=>{
 const {hold,painted,timers}=holdFixture();
 hold.start('a');
 hold.learning(heldSummary('a'),{snapshot:{owner:'a',revision:1}});hold.study(heldPlan('checking'));
 assert.equal(hold.start('a'),true,'같은 주인을 다시 쥐어도 하나다');
 assert.equal(timers.pending.size,1);
 assert.equal(hold.learning(heldSummary('a','loading')),true);
 timers.fire();
 assert.deepEqual(painted,[],'새 기록이 서기 시작하면 앞 기록의 요약 · 계획은 버린다');
 assert.equal(hold.active(),false);
 hold.start('a');
 const summary=heldSummary('a'),plan=heldPlan('checking');
 hold.learning(summary,undefined);hold.study(plan);
 const waiting=hold.wait();
 timers.fire();
 assert.deepEqual(painted,[['learning',summary,undefined],['study',plan]]);
 await waiting;
 // 다른 주인으로 다시 쥐면 앞 것을 놓는다.
 hold.start('a');const first=hold.wait();hold.start('b');await first;assert.equal(hold.active(),true);
 assert.equal(hold.learning(heldSummary('a')),false,'앞 주인의 요약은 쥐지 않는다');
 assert.equal(hold.active(),false);
});

test('조용히 다시 읽기 — 홈이 요약 · 계획을 그리기 전에 묻고, 학습 길은 쥔 동안 기다렸다 연다(고정)',()=>{
 const home=readFileSync(new URL('../home.mjs',import.meta.url),'utf8');
 assert.match(home,/function updateLearning\(summary,details\)\{\r?\n if\(learningHold\.learning\(summary,details\)\)return;/);
 assert.match(home,/function updateStudy\(plan\)\{\r?\n if\(learningHold\.study\(plan\)\)return;/);
 assert.match(home,/if\(command!=='initialize'&&learningHold\.active\(\)\)await learningHold\.wait\(\);\r?\n if\(command==='learn'&&education\)return education\.next\(\);/);
 assert.match(home,/updateAccount,updateLearning,updateStudy,holdLearning,/);
 // 이름 없이 꺼내 쓴다 — 공개 직후 캐시에 옛 home-tutor.mjs가 남아 있어도 홈이 뜨고 그동안은 쥐지 않는다.
 assert.ok(home.includes("import * as homeTutorKit from './home-tutor.mjs';"));
 assert.doesNotMatch(home,/import \{[^}]*createLearningHold[^}]*\} from/);
 assert.ok(home.includes('const learningHold=(homeTutorKit.createLearningHold||(()=>({start:()=>false,learning:()=>false,study:()=>false,active:()=>false,wait:()=>Promise.resolve()})))('));
 // 앞 계획이 서 있을 때만 쥔다 — 불러오는 중이거나 읽지 못한 홈은 전처럼 그린다.
 assert.match(home,/if\(!summary\|\|summary\.owner!==owner\|\|summary\.status\?\.phase==='loading'\|\|\['loading','unavailable'\]\.includes\(homeTutor\?\.metrics\(\)\.recommendation\.kind\)\)return false;/);
});
