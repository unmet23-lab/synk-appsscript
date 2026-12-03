// 4-3 WORLD 홈의 세 줄(단계4_계획 §20-10 「세 줄 장면 시험」 · §11 시험 8) — 진짜 엔진 코치(손님 · 메모리 포트)와 진짜 지도로 plan()을 돌려
// 세 줄을 본다. 가짜 plan()으로는 순위의 차이(할 것의 수 · 앞지르는 사실)를 못 잡는다(설계 검토 H14). 생활 판정은 진짜 lifeDue다.
// 진도는 꼴만 갖춘 가짜다(진도 요약의 다음 레슨 규칙은 life-progress.mjs의 일 — 여기서는 팩 차례의 첫 미완 레슨).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as atlas from '../../../packages/atlas/src/index.mjs';
import {pathToFileURL} from 'node:url';
// 변형 시험(qa/today-mutants.mjs)은 깬 사본을 SYNK_TODAY_MODULE로 넘긴다. 그 밖에는 원본이다.
const {createWorldTodayPlan,pickRow,reviewFact,watchHomePlan,todayKey,nextDayStart,todayRows,todayActivities,LIFE_REVIEW_ID}=await import(process.env.SYNK_TODAY_MODULE?pathToFileURL(process.env.SYNK_TODAY_MODULE).href:'../world-today.mjs');
import {lifeDue,lifeUnitsOf} from '../world-life-next.mjs';
import {PACKS,LESSONS} from '../life-content.mjs';
import {lifeTargets} from '../life-plan.mjs';
import {bankItems} from '../world-topik-items.mjs';
import {examWeek} from '../world-exam-plan.mjs';

const readJson=url=>JSON.parse(fs.readFileSync(new URL(url,import.meta.url),'utf8'));
const MAP_DATA={index:readJson('../../../packages/atlas/map/index.json'),units:readJson('../../../packages/atlas/map/units.json')};
const BANK=bankItems(readJson('../world-topik-items.json'));
// 낱말 표 — 앱의 코치는 낱말 이름을 실어 연다(world-atlas-next.mjs words: true). 낱말 단위의 이유 문장이 이름을 말하려면 든다.
const WORDS=readJson('../../../packages/atlas/map/words.json');
const MIN=60_000,HOUR=3_600_000,DAY=86_400_000;
const T0=Date.UTC(2026,10,16,1,0,0); // 11-16 10:00 KST
const ORDER=PACKS.flatMap(pack=>pack.lessons.map(lesson=>lesson.id));
const lessonOf=id=>LESSONS.find(lesson=>lesson.id===id);

let stores=0;
// 홈 코치 — 지도 전체(생활 · TOPIK 은행)를 안다. start: 코치의 시계가 시작하는 때(그 앞의 답을 지어 넣으려고 앞당긴다). words: 낱말 표를 싣는다.
async function homeCoach({start=T0,params=null,words=false}={}){
 stores+=1;let now=start;const time={now:()=>now,advance:ms=>{now+=ms;},at:value=>{now=value;},get t(){return now;}};
 const coach=atlas.createCoach({gameId:'world-home',mapData:words?{...MAP_DATA,words:WORDS}:MAP_DATA,dayOffset:540,...(params?{params:{...atlas.PARAMS,...params}}:{}),
  host:{guest:true,port:atlas.memoryPort(),key:`synk-atlas:world-home-test-${process.pid}-${stores}`,now:time.now}});
 await coach.ready;return {coach,time};
}
async function answer(coach,itemKey,correct){const pid=coach.present({itemKey});await coach.answer(pid,{correct,assessable:true}).stored;}
const mainKeys=id=>lifeTargets(lessonOf(id),lessonOf(id).questions).map(target=>target.itemKey);

function reviewOf(lessonId,index,{lapses=0,streak=0,lastAt=T0-DAY,dueAt=T0}={}){
 const lesson=lessonOf(lessonId),question=lesson.questions[index];
 return {id:question.review.id,lessonId,questionId:question.id,packId:lesson.packId,skillId:question.skillId,lapses,streak,lastAt,dueAt};
}
// 생활 진도의 꼴 — exportSnapshot()과 summary(PACKS, LESSONS)의 다음 레슨만.
function progressOf({completed=[],reviews=[],hangul=null,active=null,answers={}}={}){
 const lessons={};for(const id of completed)lessons[id]={completedAt:T0-2*DAY,startedAt:T0-2*DAY-MIN,answers:{}};
 if(active)lessons[active]={completedAt:null,startedAt:T0-10*MIN,answers,stage:{phase:'questions',sceneIndex:0,questionIndex:1}};
 const snapshot={owner:'guest',lessons,reviews:Object.fromEntries(reviews.map(review=>[review.id,review])),...(hangul?{hangul:{answer:hangul}}:{}),...(active?{activeLessonId:active}:{})};
 const next=active?lessonOf(active):ORDER.map(lessonOf).find(lesson=>!completed.includes(lesson.id))||null;
 return {exportSnapshot:()=>snapshot,summary:()=>({nextLesson:next?{...next}:null,resume:Boolean(active)&&Object.keys(answers).length>0})};
}
const judgeOf=(coach,progress,now)=>{const summary=coach.summary();return {state:'engine',...lifeDue({snapshot:progress.exportSnapshot(),lessons:LESSONS,unitsOf:lifeUnitsOf(coach,LESSONS),memory:summary.units,due:coach.due(),now})};};
function planOf({coach,progress,now,settings={},pool=[],opened=new Set(),lang='ko',openGames=null,judged,week=null}){
 const say=why=>atlas.renderReason(why,{lang});
 return createWorldTodayPlan({coach,progress,judged:judged===undefined?judgeOf(coach,progress,now):judged,settings,now,pool,opened,lang,openGames,say,labels:id=>id,week});
}
const kinds=plan=>plan.today.items.map(row=>row.kind);

test('첫날 — 목표 없음 · 「여행」 · 「시험」 · 체험이 남은 손님 모두 오늘 공부 줄이 첫 레슨이다(§11 시험 8 장면 넷 · 설계 검토 H14)',async()=>{
 const {coach,time}=await homeCoach();
 const progress=progressOf();
 for(const settings of [{},{reasons:['travel'],primaryReason:'travel'},{reasons:['exam'],primaryReason:'exam',examType:'topik1'}])
  for(const openGames of [null,['hangul']]){
   const plan=planOf({coach,progress,now:time.t,settings,openGames});
   assert.equal(plan.status,'ready');
   assert.deepEqual(kinds(plan),['new'],JSON.stringify(settings));
   assert.equal(plan.selected.lessonId,'greetings-expressions','바람길 · 시험 형식 연습이 아니라 첫 레슨(바뀌는 장면 — 시험 학생의 첫 줄)');
   assert.equal(plan.today.items[0].why.code,'unit.new');
   assert.match(plan.reason,/처음 만나요/);
   assert.ok(!plan.candidates.some(candidate=>['game','mock','position'].includes(candidate.route)),'게임 · 시험 형식은 후보가 아니고, 짧은 진단은 이번 주 계획(셸의 week)이 있을 때만이다(4-4b — qa/atlas-next-plan.test.mjs)');
   assert.equal(plan.examPlan,null,'이번 주 계획은 셸이 넘긴 week로만 싣는다 — 넘기지 않은 이 장면에는 없다(4-4b가 뒤집은 단정은 qa/atlas-next-plan.test.mjs가 본다)');
   assert.equal(plan.today.firstDay,true);
  }
 coach.dispose();
});

test('「인사 · 이야기」 뒤 — 다음 레슨 「인사 · 적용」이 채우기여도 오늘 공부 줄이고, 기록을 단정하지 않는 문장이다(설계 검토 H14 · H8)',async()=>{
 const {coach,time}=await homeCoach({start:T0-20*MIN});
 for(const key of [...mainKeys('greetings-expressions'),...mainKeys('greetings-story')])await answer(coach,key,true);
 time.at(T0);
 const progress=progressOf({completed:['greetings-expressions','greetings-story']});
 const plan=planOf({coach,progress,now:time.t});
 assert.deepEqual(kinds(plan),['new']);
 assert.equal(plan.selected.lessonId,'greetings-apply');
 assert.equal(plan.today.items[0].why.code,'host.next');
 assert.equal(plan.reason,'생활 팩의 다음 레슨이에요.');
 coach.dispose();
});

test('방금 놓친 복습(①) — 복습 줄이 오늘 공부보다 앞이고, 문장의 단위는 근거의 단위다 · 연 칸은 건너뛴다(§20-6의 5 · §20-8)',async()=>{
 const {coach,time}=await homeCoach({start:T0-3*MIN});
 await answer(coach,mainKeys('greetings-expressions')[0],false);
 time.at(T0);
 const progress=progressOf({completed:['greetings-expressions'],reviews:[reviewOf('greetings-expressions',0,{lapses:1,lastAt:T0-3*MIN,dueAt:T0-2*MIN})]});
 const judged=judgeOf(coach,progress,time.t);
 assert.equal(judged.items[0]?.why,'soon');
 assert.deepEqual(reviewFact(judged.items),{kind:'missed',unit:'ko.life.greet-hello'});
 const plan=planOf({coach,progress,now:time.t,judged});
 assert.deepEqual(kinds(plan),['again','new']);
 const [review]=plan.today.items;
 assert.equal(review.activityId,LIFE_REVIEW_ID);
 assert.equal(review.why.code,'host.missed');
 assert.equal(review.why.text,'놓친 「안녕하세요.」, 오늘은 다른 장면에서 다시 해 봐요.');
 assert.deepEqual(review.why.evidence,{fact:'review',review:'missed',unit:'ko.life.greet-hello'});
 assert.equal(plan.selected.route,'review');
 assert.deepEqual(plan.selected.reviewIds,['greetings-expressions-hello-transfer']);
 const later=planOf({coach,progress,now:time.t,judged,opened:new Set(['again'])});
 assert.equal(later.selected.lessonId,'greetings-story','복습 칸을 열었으면 단추는 오늘 공부를 연다');
 assert.equal(later.today.items[0].opened,true);
 const again=planOf({coach,progress,now:time.t,judged,opened:new Set(['again','new'])});
 assert.equal(again.selected.route,'review','다 열었으면 다시 첫 줄부터');
 coach.dispose();
});

test('생활 단위가 없는 놓친 복습은 이름 없는 문장으로 선다 — 지도에 생활 단위가 없는 진짜 복습 문항 모두(설계 주인 11-15 조건 2 · 카본 엔진급 끝 판 B6)',async()=>{
 assert.deepEqual(reviewFact([{id:'a',unit:null,why:'soon'}]),{kind:'missed'});
 assert.deepEqual(reviewFact([{id:'a',unit:null,why:'soon'},{id:'b',unit:'u',why:'soon'}]),{kind:'missed',unit:'u'});
 assert.deepEqual(reviewFact([{id:'b',unit:'u',why:'first'}]),{kind:'bridge',unit:'u'});
 assert.equal(reviewFact([{id:'c',unit:'u',why:'due'}]),null);
 // ②도 단위가 있는 첫 항목을 고르고, 빈 글 · 빈칸뿐인 단위는 단위가 아니다(5-3 ② m 검수 카본 W1)
 assert.deepEqual(reviewFact([{id:'a',why:'first'},{id:'b',unit:'u1',why:'first'}]),{kind:'bridge',unit:'u1'});
 assert.deepEqual(reviewFact([{id:'a',unit:'',why:'soon'},{id:'b',unit:'  ',why:'soon'}]),{kind:'missed'});
 assert.deepEqual(reviewFact([{id:'a',unit:'',why:'first'}]),{kind:'bridge'});
 // 단위를 덮어 지운 가짜가 아니라 진짜 문항마다 그 문항을 방금 놓친 날을 짓는다. 후보가 서지 않는 문항이 있으면 복습 줄이 통째로 빠지므로
 // 하나씩 본다. 이름 없는 사실은 생활 복습 활동에만 붙고, 다른 줄이 이 사실로 앞지르지 않는다(설계 주인 11-15 조건).
 const {coach:look}=await homeCoach();
 const unitsOf=lifeUnitsOf(look,LESSONS);
 const bare=LESSONS.flatMap(lesson=>lesson.questions.map((question,index)=>({lesson,index,question})))
  .filter(({question})=>question.review?.id&&!(unitsOf({id:question.review.id})??[]).length);
 look.dispose();
 assert.ok(bare.length>0,'생활 단위가 없는 복습 문항이 있다');
 for(const {lesson,index,question} of bare){
  const {coach,time}=await homeCoach();
  const progress=progressOf({completed:ORDER.slice(0,ORDER.indexOf(lesson.id)+1),reviews:[reviewOf(lesson.id,index,{lapses:1,lastAt:T0-3*MIN,dueAt:T0-2*MIN})]});
  const judged=judgeOf(coach,progress,time.t),label=question.review.id;
  assert.deepEqual(reviewFact(judged.items),{kind:'missed'},label);
  const plan=planOf({coach,progress,now:time.t,judged});
  const [first]=plan.today.items;
  assert.equal(first?.activityId,LIFE_REVIEW_ID,`${label}: 복습 줄이 맨 앞`);
  assert.equal(first.why.code,'host.missed',label);
  assert.equal(first.why.text,'놓친 표현을 오늘은 다른 장면에서 다시 해 봐요.',label);
  assert.deepEqual(first.why.evidence,{fact:'review',review:'missed'},label);
  assert.deepEqual(plan.today.items.filter(row=>row.why.code==='host.missed').map(row=>row.activityId),[LIFE_REVIEW_ID],label);
  coach.dispose();
 }
});

test('다리 복습(②) — 이유가 「처음 만나요」가 아니라 레슨 다음 날의 새 상황 복습이다(설계 검토 H2)',async()=>{
 const {coach,time}=await homeCoach();
 const progress=progressOf({completed:['greetings-expressions'],reviews:[reviewOf('greetings-expressions',0,{lastAt:T0-2*DAY,dueAt:T0-DAY})]});
 const judged=judgeOf(coach,progress,time.t);
 assert.equal(judged.items[0]?.why,'first');
 const plan=planOf({coach,progress,now:time.t,judged});
 assert.deepEqual(kinds(plan),['again','new']);
 assert.equal(plan.today.items[0].why.code,'host.bridge');
 assert.equal(plan.today.items[0].why.text,'레슨에서 만난 「안녕하세요.」, 오늘은 새 상황에서 다시 만나요.');
 coach.dispose();
});

test('돌아온 단위(③) — 복습 줄이고 이유는 엔진의 문장이다',async()=>{
 const {coach,time}=await homeCoach({start:T0-3*DAY});
 await answer(coach,mainKeys('greetings-expressions')[0],true);
 time.at(T0);
 const progress=progressOf({completed:['greetings-expressions'],reviews:[reviewOf('greetings-expressions',0,{streak:1,lastAt:T0-3*DAY,dueAt:T0})]});
 const judged=judgeOf(coach,progress,time.t);
 assert.equal(judged.items[0]?.why,'due');
 const plan=planOf({coach,progress,now:time.t,judged});
 assert.deepEqual(kinds(plan),['again','new']);
 assert.equal(plan.today.items[0].why.code,'unit.due');
 assert.match(plan.today.items[0].why.text,/「안녕하세요\.」/);
 coach.dispose();
});

test('돌아온 단위가 하나인 짧은 연습보다 돌아온 표현이 셋인 생활 복습이 복습 줄이다 — 짧은 연습은 돌아온 단위마다 문항 하나(§20-2 · 설계 검토 H14 넷째 장면)',async()=>{
 const {coach,time}=await homeCoach({start:T0-3*DAY});
 const one=BANK.find(item=>item.skillId.includes('.reading.')&&coach.itemUnits(item.itemKey).length===1);
 assert.ok(one,'단위가 하나인 읽기 문항');
 const pool=BANK.filter(item=>item.skillId===one.skillId);
 await answer(coach,one.itemKey,true);
 for(const key of mainKeys('greetings-expressions'))await answer(coach,key,true);
 time.at(T0);
 const reviews=[0,1,2].map(index=>reviewOf('greetings-expressions',index,{streak:1,lastAt:T0-3*DAY,dueAt:T0}));
 const progress=progressOf({completed:['greetings-expressions'],reviews});
 const plan=planOf({coach,progress,now:time.t,pool});
 const practice=plan.candidates.find(candidate=>candidate.route==='practice');
 assert.ok(practice,'돌아온 단위가 든 짧은 연습도 후보다');
 assert.equal(plan.today.items[0].activityId,LIFE_REVIEW_ID,'돌아온 것이 많은 생활 복습이 복습 줄');
 assert.deepEqual(kinds(plan),['again','new'],'칸마다 한 줄 — 짧은 연습은 같은 칸의 둘째라 줄이 아니다');
 coach.dispose();
});

test('하던 레슨과 돌아온 복습 — 하던 레슨이 먼저이고 단추는 하던 것을 건너뛰지 않는다(설계 검토 H4 · H7)',async()=>{
 const {coach,time}=await homeCoach({start:T0-3*DAY});
 await answer(coach,mainKeys('greetings-expressions')[0],true);
 time.at(T0);
 const progress=progressOf({completed:['greetings-expressions'],active:'greetings-story',answers:{'greetings-story-1':{correct:true,helped:false,at:T0-5*MIN}},
  reviews:[reviewOf('greetings-expressions',0,{streak:1,lastAt:T0-3*DAY,dueAt:T0})]});
 const plan=planOf({coach,progress,now:time.t,opened:new Set(['new'])});
 assert.deepEqual(kinds(plan),['new','again']);
 assert.equal(plan.today.items[0].why.code,'host.resume');
 assert.equal(plan.selected.lessonId,'greetings-story','연 칸이어도 하던 것은 먼저 잇는다');
 assert.ok(plan.resume,'하던 것');
 coach.dispose();
});

test('한글 먼저 — 열 수 있을 때만 오늘 공부 줄이고, 소리를 끈 학생 · 닫힌 게임이면 다음 레슨이다(설계 검토 H15)',async()=>{
 const {coach,time}=await homeCoach();
 const progress=progressOf({hangul:'new'});
 const plan=planOf({coach,progress,now:time.t});
 assert.deepEqual(kinds(plan),['new']);
 assert.equal(plan.selected.gameId,'hangul');
 assert.equal(plan.today.items[0].why.code,'host.prerequisite');
 const quiet=planOf({coach,progress,now:time.t,settings:{audio:'off'}});
 assert.equal(quiet.selected.lessonId,'greetings-expressions','소리를 끈 날은 한글 만나기를 권하지 않는다');
 const shut=planOf({coach,progress,now:time.t,openGames:[]});
 assert.equal(shut.selected.lessonId,'greetings-expressions','열 수 없는 한글 만나기는 잠김');
 coach.dispose();
});

test('시간 제한 — 정한 시간보다 긴 활동은 잠기고, 남는 줄이 없으면 조건을 바꾸라는 판이다',async()=>{
 const {coach,time}=await homeCoach();
 const plan=planOf({coach,progress:progressOf(),now:time.t,settings:{minutes:1}});
 assert.equal(plan.today.items.length,0);
 assert.equal(plan.status,'unavailable');
 // 다 한 날(done)이 아니다 — 빈 줄은 blocked이고 이유는 지금 판과 같은 조건 문장이다(홈이 tMessage로 화면 언어로 바꾼다).
 assert.deepEqual(plan.today.empty,{code:'blocked',text:null});
 assert.equal(plan.reason,'지금 조건에 맞는 활동이 없어요. 시간이나 소리 설정을 바꿔 볼 수 있어요.');
 coach.dispose();
});

// 읽기 문항 하나로 만난 낱말이 든 듣기 문항 — 듣기 답은 소리를 들려준 기록(delivery)이 있어야 근거라, 낱말은 읽기 답으로 돌아오게 한다.
function listeningPair(coach){
 const unitsOf=item=>coach.itemUnits(item.itemKey).map(row=>row.unit);
 const heard=BANK.filter(item=>item.skillId.split('.')[1]==='listening').map(item=>({item,units:new Set(unitsOf(item))}));
 for(const item of BANK){
  if(item.skillId.split('.')[1]!=='reading')continue;
  const units=unitsOf(item);
  if(units.length!==1||!units[0].startsWith('ko.word.'))continue;
  const other=heard.find(row=>row.units.has(units[0]));
  if(other)return {read:item,heard:other.item,unit:units[0]};
 }
 assert.fail('읽기로 만난 낱말이 든 듣기 문항');
}
test('소리를 끈 날 — 듣기 짧은 연습은 빠지지 않고 잠긴다 · 듣기 연습에만 돌아온 단위가 있으면 다 한 날이 아니라 조건에 걸린 날이다(카본 엔진급 끝 판 B1)',async()=>{
 // 읽기 문항으로 만난 낱말이 돌아왔고, 짧은 연습 풀에는 그 낱말이 든 듣기 문항의 항목만 있다. 레슨은 모두 마쳤다.
 const {coach,time}=await homeCoach({start:T0-3*DAY,words:true});
 const pair=listeningPair(coach);
 await answer(coach,pair.read.itemKey,true);
 time.at(T0);
 assert.deepEqual(coach.due().map(row=>row.unit),[pair.unit],'그 낱말이 돌아왔다');
 const pool=BANK.filter(item=>item.skillId===pair.heard.skillId);
 const progress=progressOf({completed:ORDER});
 const on=planOf({coach,progress,now:time.t,pool});
 assert.deepEqual(on.today.items.map(row=>[row.kind,row.route]),[['again','practice']],'소리를 켠 날은 듣기 짧은 연습이 복습 줄');
 assert.equal(on.today.items[0].why.code,'unit.due');
 const off=planOf({coach,progress,now:time.t,pool,settings:{audio:'off'}});
 assert.equal(off.today.items.length,0);
 assert.equal(off.status,'unavailable');
 assert.deepEqual(off.today.empty,{code:'blocked',text:null},'다 한 날(done)이 아니다');
 assert.equal(off.reason,'지금 조건에 맞는 활동이 없어요. 시간이나 소리 설정을 바꿔 볼 수 있어요.');
 assert.ok(off.candidates.some(candidate=>candidate.route==='practice'&&candidate.audioRequired),'잠긴 듣기 연습도 후보에 남는다');
 coach.dispose();
});

test('하루 복습 상한 — 복습 줄이 없고 복습 칸 자리에 상한 문장, 오늘 공부는 선다 · 다 마친 학생은 빈 줄이 상한 문장이다(§20-3 · 설계 주인 11-15 조건 3)',async()=>{
 const {coach,time}=await homeCoach({start:T0-3*DAY,params:{reviewsPerDay:0}});
 await answer(coach,mainKeys('greetings-expressions')[0],true);
 time.at(T0);
 const reviews=[reviewOf('greetings-expressions',0,{streak:1,lastAt:T0-3*DAY,dueAt:T0})];
 const plan=planOf({coach,progress:progressOf({completed:['greetings-expressions'],reviews}),now:time.t});
 assert.equal(plan.today.capped,true);
 assert.deepEqual(kinds(plan),['new']);
 assert.equal(plan.today.cappedText,'오늘은 여기까지예요. 남은 것은 내일 만나요.');
 const done=planOf({coach,progress:progressOf({completed:ORDER,reviews}),now:time.t});
 assert.deepEqual(done.today.empty,{code:'day.capped',text:'오늘은 여기까지예요. 남은 것은 내일 만나요.'});
 coach.dispose();
});

test('상한 날의 빈 날 — 판 · 이유 · 빈 날 코드는 한 차례(확인 중 → 조건 → 상한 → 다 한 날)다 · 상한 날 걸린 복습 칸 활동은 조건이 아니다(Fable 엔진급 끝 판 F5)',async()=>{
 const {coach,time}=await homeCoach({start:T0-3*DAY,params:{reviewsPerDay:0},words:true});
 await answer(coach,mainKeys('greetings-expressions')[0],true);
 // 읽기로 만난 낱말도 돌아온다 — 짧은 연습 풀에는 그 낱말이 든 듣기 문항의 항목만 둔다(소리를 끄면 잠긴다)
 const pair=listeningPair(coach);
 await answer(coach,pair.read.itemKey,true);
 time.at(T0);
 const reviews=[reviewOf('greetings-expressions',0,{streak:1,lastAt:T0-3*DAY,dueAt:T0})];
 // 레슨이 정한 시간에 걸린 상한 날 — 시간을 늘리면 레슨이 줄이 되므로 조건에 걸린 날이고, 세 곳이 같은 까닭을 말한다
 const timed=planOf({coach,progress:progressOf({completed:['greetings-expressions'],reviews}),now:time.t,settings:{minutes:1}});
 assert.equal(timed.today.capped,true);
 assert.deepEqual([timed.status,timed.today.empty],['unavailable',{code:'blocked',text:null}]);
 assert.equal(timed.reason,'지금 조건에 맞는 활동이 없어요. 시간이나 소리 설정을 바꿔 볼 수 있어요.');
 // 레슨을 다 마친 상한 날에 복습 칸 활동(듣기 짧은 연습)만 걸렸으면 풀려도 줄이 아니다 — 빈 날은 상한이고 조건 문장을 쓰지 않는다
 const pool=BANK.filter(item=>item.skillId===pair.heard.skillId);
 const quiet=planOf({coach,progress:progressOf({completed:ORDER,reviews}),now:time.t,pool,settings:{audio:'off'}});
 assert.equal(quiet.today.capped,true,'상한을 읽을 항목(생활 복습)이 있다');
 assert.ok(quiet.candidates.some(candidate=>candidate.route==='practice'&&candidate.audioRequired),'듣기 짧은 연습은 잠긴 채 후보에 있다');
 assert.deepEqual([quiet.status,quiet.today.empty],['empty',{code:'day.capped',text:'오늘은 여기까지예요. 남은 것은 내일 만나요.'}]);
 assert.equal(quiet.reason,'');
 // 잠긴 활동을 풀어 한 번 더 셈하기가 실패해도(엔진이 그 활동만 못 셈) 상한 날 걸린 복습 칸 활동은 조건이 아니다 — 상한의 거름은 다시 셈한
 // 답에 기대지 않는다. 다시 셈하기가 성공하면 풀어도 줄이 서지 않는 활동으로 먼저 걸러져 이 거름이 보이지 않았다(5-3 ② 변형 시험)
 // 다시 셈하기만 실패한다 — 그 활동 하나를 넘기는 부름이다(홈 계획 · 대표 문항을 고르는 물음은 그대로 된다, 5-3 ② 여덟째 검수 GC4).
 let calls=0;
 const replan=list=>Array.isArray(list)&&list.length===1&&String(list[0]?.id).startsWith('world.practice.');
 const shaky=Object.create(coach,{plan:{value:(list,options)=>{if(replan(list)){calls+=1;throw new Error('REPLAN');}return coach.plan(list,options);}}});
 const unsure=planOf({coach:shaky,progress:progressOf({completed:ORDER,reviews}),now:time.t,pool,settings:{audio:'off'}});
 assert.ok(calls>0,'잠긴 활동을 풀어 한 번 더 셈한다');
 assert.deepEqual([unsure.status,unsure.today.empty],['empty',{code:'day.capped',text:'오늘은 여기까지예요. 남은 것은 내일 만나요.'}]);
 assert.equal(unsure.reason,'');
 coach.dispose();
});

test('레슨을 다 마친 상한 날에 소리를 끄면 잠긴 듣기 짧은 연습만 남아도 빈 날은 상한이다 — plan 머리의 상한(설계 주인 11-15 · §20-14)',async()=>{
 const {coach,time}=await homeCoach({start:T0-3*DAY,params:{reviewsPerDay:0},words:true});
 const pair=listeningPair(coach);
 await answer(coach,pair.read.itemKey,true);
 time.at(T0);
 const pool=BANK.filter(item=>item.skillId===pair.heard.skillId);
 const plan=planOf({coach,progress:progressOf({completed:ORDER}),now:time.t,pool,settings:{audio:'off'}});
 assert.equal(plan.today.capped,true,'후보를 넘긴 열린 활동이 없어도 상한을 읽는다');
 assert.deepEqual([plan.status,plan.today.empty],['empty',{code:'day.capped',text:'오늘은 여기까지예요. 남은 것은 내일 만나요.'}],'고치기 전에는 조건에 걸린 날이었다');
 assert.equal(plan.reason,'');
 // 홈은 plan 쪽 칸을 먼저 읽는다 — 항목이 상한을 모르는 꼴로 줘도 plan 쪽 칸이 상한이면 상한 날이다
 const told=Object.create(coach,{plan:{value:list=>Object.assign(list.map(act=>({id:act.id,locked:true,fact:-1,tier:9,todo:0,offered:0,capped:false})),{capped:true})}});
 assert.equal(planOf({coach:told,progress:progressOf({completed:ORDER}),now:time.t,pool,settings:{audio:'off'}}).today.capped,true);
 coach.dispose();
});

test('엔진 판에서 plan()이 실패하면 확인 중 판으로 내려 제품 사실 줄만 그린다 — 다음 레슨이 남았는데 다 한 날이 되지 않는다(Fable 엔진급 끝 판 F3)',async()=>{
 const {coach,time}=await homeCoach();
 // 코치는 얼린 객체라 Proxy로 못 덮는다 — 바탕으로 두고 plan()만 던지게 덮는다.
 const broken=Object.create(coach,{plan:{value:()=>{throw new Error('plan');}}});
 const progress=progressOf({completed:['greetings-expressions']});
 const plan=planOf({coach:broken,progress,now:time.t});
 assert.equal(plan.today.state,'checking');
 assert.deepEqual(kinds(plan),['new']);
 assert.equal(plan.today.items[0].why.code,'host.next');
 assert.equal(plan.selected.lessonId,'greetings-story');
 const all=planOf({coach:broken,progress:progressOf({completed:ORDER}),now:time.t});
 assert.deepEqual([all.status,all.today.empty],['checking',{code:'checking',text:null}],'다 마친 학생도 다 한 날이 아니라 확인 중이다');
 coach.dispose();
});

// 점검 칸 활동을 넘기는 이번 주 계획(셸 weekNext의 꼴) — 짧은 진단 · 시험 형식 · 쓰기 · 말하기의 이번 주 몫이 모두 남은 주.
const checkWeekOf=now=>{
 const area=(name,remaining)=>({area:name,planned:1,done:1-remaining,remaining,classwork:[]});
 return {examPlan:{week:examWeek(now),areas:[area('recheck',1),area('writing',1),area('speaking',1)],homework:[],next:{area:'recheck',skillId:null},notes:['start']},fresh:()=>false,diagnostic:{ready:true},
  mock:{minutes:26,audioRequired:false,done:false},writing:{label:'쓰기 연습 · 53',routeId:'writing:53',minutes:18,focus:'ending-53',need:null,needAt:null},
  speaking:{label:'말하기 연습',routeId:'speaking:3',minutes:4,type:'narrate',untried:2}};
};
const CHECK_IDS=['world.position.check','world.mock','topik2-writing-53','world.speaking.check'];
test('엔진 판에서 plan()이 실패해도 계획이 넘긴 점검 칸 활동은 확인 중 판의 「다음 레슨」 줄로 서지 않는다(Fable 끝 판 F10)',async()=>{
 const {coach,time}=await homeCoach();
 const progress=progressOf({completed:['greetings-expressions']});
 const settings={reasons:['exam'],primaryReason:'exam',examType:'topik2',speaking:true};
 const week=checkWeekOf(time.t);
 const live=planOf({coach,progress,now:time.t,settings,week});
 assert.ok(live.today.items.some(row=>CHECK_IDS.includes(row.activityId)),'장면의 전제 — 엔진 판에서는 점검 칸 줄이 선다');
 const broken=Object.create(coach,{plan:{value:()=>{throw new Error('plan');}}});
 const plan=planOf({coach:broken,progress,now:time.t,settings,week});
 assert.equal(plan.today.state,'checking');
 assert.ok(!plan.today.items.some(row=>CHECK_IDS.includes(row.activityId)),'계획이 넘긴 활동은 확인 중 판의 줄이 아니다');
 assert.deepEqual(kinds(plan),['new'],'생활의 다음 레슨 줄만');
 assert.equal(plan.today.items[0].why.code,'host.next');
 coach.dispose();
});

test('하루 새 단위 한도 — 다음 레슨은 줄이고, 막힌 다리 복습은 줄이 아니며 「다 만났어요」는 어디에도 없다(§20-3 · 설계 검토 H13)',async()=>{
 const {coach,time}=await homeCoach({params:{newPerDay:0}});
 const progress=progressOf({completed:['greetings-expressions'],reviews:[reviewOf('greetings-expressions',0,{lastAt:T0-2*DAY,dueAt:T0-DAY})]});
 const plan=planOf({coach,progress,now:time.t});
 assert.deepEqual(kinds(plan),['new']);
 assert.equal(plan.today.items[0].why.code,'host.next');
 assert.doesNotMatch(JSON.stringify(plan),/다 만났어요/);
 coach.dispose();
});

test('시간에 걸린 생활 복습도 풀어서 한 번 더 셈한다 — 새 단위 한도에 막혀 풀어도 줄이 서지 않으면 조건에 걸린 날이 아니라 다 한 날이고, 풀면 줄이 서면 조건에 걸린 날이다(5-3 ② 넷째 검수 GE2)',async()=>{
 // 생활 레슨을 다 마친 기록의 다리 복습 — 홈 코치는 이 단위를 아직 만나지 않아 새 단위 한도에 걸린다.
 const reviews=ORDER.slice(0,5).flatMap(id=>lessonOf(id).questions.map((question,index)=>question.review?reviewOf(id,index,{lastAt:T0-2*DAY,dueAt:T0-DAY}):null)).filter(Boolean);
 const progress=progressOf({completed:ORDER,reviews});
 for(const [params,code,status] of [[{newPerDay:0},'done','empty'],[null,'blocked','unavailable']]){
  const {coach,time}=await homeCoach(params?{params}:{});
  const open=planOf({coach,progress,now:time.t}).candidates.find(row=>row.id===LIFE_REVIEW_ID);
  assert.ok(open?.minutes>1,'장면의 전제 — 생활 복습 활동을 넘기고, 1분보다 길다');
  const plan=planOf({coach,progress,now:time.t,settings:{minutes:open.minutes-1}});
  assert.ok(!plan.today.items.some(row=>row.activityId===LIFE_REVIEW_ID),'시간에 걸린 생활 복습은 줄이 아니다');
  assert.equal(plan.today.empty?.code,code,params?'시간을 풀어도 새 단위 한도에 막혀 줄이 서지 않으면 조건에 걸린 날이 아니다':'시간을 풀면 줄이 서니 조건에 걸린 날');
  assert.equal(plan.status,status);
  assert.equal(planOf({coach,progress,now:time.t,settings:{minutes:open.minutes}}).today.items.some(row=>row.activityId===LIFE_REVIEW_ID),!params,'시간을 푼 판의 답과 같다');
  coach.dispose();
 }
});

test('시간에 걸린 다음 레슨은 두뇌가 낼 것이 없어도(새 단위 한도) 조건에 걸린 날이다 — 다음 레슨은 진도가 여는 줄이라 풀면 선다(5-3 ② 넷째 검수 GE2의 지킴)',async()=>{
 const {coach,time}=await homeCoach({params:{newPerDay:0}});
 const progress=progressOf({completed:['greetings-expressions']});
 const open=planOf({coach,progress,now:time.t}).candidates.find(row=>row.route==='lesson'&&!row.resume);
 assert.ok(open?.minutes>1&&open.targets?.length,'장면의 전제 — 다음 레슨 활동을 넘기고, 1분보다 길다');
 const [entry]=coach.plan([{id:open.id,candidates:open.targets.map(target=>({itemKey:target.itemKey})),facts:{}}],{lang:'ko'});
 assert.equal(entry.none,true,'장면의 전제 — 새 단위 한도에 막혀 두뇌가 낼 것이 없다');
 const plan=planOf({coach,progress,now:time.t,settings:{minutes:open.minutes-1}});
 assert.deepEqual(plan.today.items,[],'시간에 걸린 다음 레슨은 줄이 아니다');
 assert.equal(plan.today.empty?.code,'blocked','시간을 풀면 다음 레슨 줄이 서니 조건에 걸린 날');
 assert.equal(plan.status,'unavailable');
 assert.deepEqual(kinds(planOf({coach,progress,now:time.t,settings:{minutes:open.minutes}})),['new'],'시간을 풀면 다음 레슨 줄이 선다');
 coach.dispose();
});

test('다 한 날 — 줄이 없으면 빈 날은 done이다(Vellum idle 「다 만났어요」를 쓰지 않는다)',async()=>{
 const {coach,time}=await homeCoach();
 const plan=planOf({coach,progress:progressOf({completed:ORDER}),now:time.t});
 assert.equal(plan.status,'empty');
 assert.deepEqual(plan.today.empty,{code:'done',text:null});
 assert.equal(plan.selected,null);
 coach.dispose();
});

test('확인 중 — 엔진에 기대는 줄(생활 복습 · 짧은 연습)은 그리지 않고 제품 사실 줄만, 기록을 말하지 않는다(설계 검토 H8 · H12)',async()=>{
 const {coach,time}=await homeCoach({start:T0-3*MIN});
 await answer(coach,mainKeys('greetings-expressions')[0],false);
 time.at(T0);
 const progress=progressOf({completed:['greetings-expressions'],reviews:[reviewOf('greetings-expressions',0,{lapses:1,lastAt:T0-3*MIN,dueAt:T0-2*MIN})]});
 const judged=judgeOf(coach,progress,time.t);
 for(const [label,input] of [['홈 코치 없음',{coach:null,judged}],['생활 판정 확인 중',{coach,judged:{state:'checking'}}]]){
  const plan=planOf({progress,now:time.t,...input});
  assert.equal(plan.today.state,'checking',label);
  assert.deepEqual(kinds(plan),['new'],label);
  assert.equal(plan.today.items[0].why.code,'host.next',label);
  assert.equal(plan.reason,'생활 팩의 다음 레슨이에요.',label);
 }
 const empty=planOf({progress:progressOf({completed:ORDER}),now:time.t,coach:null,judged:null});
 assert.deepEqual(empty.today.empty,{code:'checking',text:null});
 assert.equal(empty.status,'checking');
 coach.dispose();
});

test('이유 문장이 없는 언어 — 줄이 아니다(Vellum은 언어를 물러서지 않는다)',async()=>{
 const {coach,time}=await homeCoach();
 const plan=planOf({coach,progress:progressOf(),now:time.t,lang:'fr'});
 assert.equal(plan.today.items.length,0);
 const en=planOf({coach,progress:progressOf(),now:time.t,lang:'en'});
 assert.match(en.reason,/for the first time/);
 coach.dispose();
});

test('단추의 차례 — 하던 것 → 열지 않은 칸의 첫 줄 → 다 열었으면 첫 줄',()=>{
 const row=(kind,resume=false)=>({kind,open:{id:kind,...(resume?{resume:true}:{})}});
 assert.equal(pickRow([row('again'),row('new')],new Set(['again'])).kind,'new');
 assert.equal(pickRow([row('new',true),row('again')],new Set(['new'])).kind,'new');
 assert.equal(pickRow([row('again'),row('new')],new Set(['again','new'])).kind,'again');
 assert.equal(pickRow([],new Set()),null);
});

// 시간대를 잠시 바꿔 본다 — Node는 process.env.TZ를 바꾸면 바로 따른다. 지우기만 하면 처음 시간대로 돌아가지 않아, 처음 시간대를 다시 넣은 뒤 지운다.
function inZone(zone,fn){
 const env=process.env.TZ,first=Intl.DateTimeFormat().resolvedOptions().timeZone;
 process.env.TZ=zone;
 try{return fn();}finally{process.env.TZ=first;if(env===undefined)delete process.env.TZ;else process.env.TZ=env;}
}
test('학습일 — 서머타임이 바뀌는 날에도 열쇠가 바뀌는 때와 다시 그리는 때가 같은 현지 새벽 4시다(카본 엔진급 끝 판 B5)',()=>{
 const first=Intl.DateTimeFormat().resolvedOptions().timeZone;
 inZone('America/New_York',()=>{
  assert.equal(new Date(Date.UTC(2026,2,8,8,0)).getHours(),4,'시간대를 바꿨다');
  // 3월 8일 새벽 2시에 시계가 3시로 뛴다 — 현지 4시(08:00 UTC)에 다시 그리면 열쇠도 그날이다
  const spring=Date.UTC(2026,2,8,8,0);
  assert.equal(nextDayStart(spring-MIN),spring);
  assert.equal(todayKey(spring-MIN),'2026-3-7');
  assert.equal(todayKey(spring),'2026-3-8');
  // 11월 1일 새벽 2시에 시계가 1시로 돌아간다 — 현지 3시(08:00 UTC)는 아직 전날이고, 현지 4시(09:00 UTC)에 바뀐다
  const fall=Date.UTC(2026,10,1,9,0);
  assert.equal(nextDayStart(fall-HOUR),fall);
  assert.equal(todayKey(fall-HOUR),'2026-10-31');
  assert.equal(todayKey(fall),'2026-11-1');
 });
 assert.equal(Intl.DateTimeFormat().resolvedOptions().timeZone,first,'처음 시간대로 돌아왔다');
});

test('학습일 — 기기 현지 새벽 4시가 경계다',()=>{
 const at=new Date(2026,10,16,3,59).getTime(),after=new Date(2026,10,16,4,1).getTime();
 assert.notEqual(todayKey(at),todayKey(after));
 assert.equal(todayKey(after),todayKey(new Date(2026,10,17,3,0).getTime()));
 assert.equal(nextDayStart(at),new Date(2026,10,16,4,0).getTime());
 assert.equal(nextDayStart(after),new Date(2026,10,17,4,0).getTime());
});

// 판 셋(§20-4) — 생활 판정의 판을 따르고, 홈 코치는 생활이 엔진일 때 연다. 홈 코치만 못 받으면 확인 중에 머물며 간격을 늘려 다시 연다.
function fakeTimers(){const list=[];return {list,setTimeout:(fn,ms)=>{const timer={fn,ms};list.push(timer);return timer;},clearTimeout:timer=>{const i=list.indexOf(timer);if(i>=0)list.splice(i,1);},
 run(){const timer=list.shift();timer?.fn();return timer;}};}
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
test('판 셋 — 생활이 지금 판이면 지금 판 · 확인 중이면 확인 중 · 엔진이면 홈 코치를 열고 자리를 잡으면 엔진, 닫히면 확인 중으로 돌아가 다시 연다',async()=>{
 let life='checking',opens=0,changes=0,settled=false,gone=null;const timers=fakeTimers();
 const made={plan:()=>[],summary:()=>({storage:{base:settled,waiting:false}})};
 const watch=watchHomePlan({open:async()=>{opens+=1;return made;},retired:(coach,fn)=>{gone=fn;return()=>{gone=null;};},lifeState:()=>life,onChange:()=>{changes+=1;},timers});
 assert.equal(watch.phase(),'checking');assert.equal(opens,0,'생활이 확인 중이면 홈 코치를 열지 않는다');
 life='old';assert.equal(watch.phase(),'old');
 life='engine';assert.equal(watch.phase(),'checking','열기 시작');await tick();
 assert.equal(opens,1);assert.equal(changes,1,'코치가 서면 다시 그린다');
 assert.equal(watch.phase(),'checking','요약이 자리를 잡기 전');assert.equal(watch.coach(),null);
 settled=true;timers.run();assert.equal(changes,2,'자리를 잡으면 다시 그린다');
 assert.equal(watch.phase(),'engine');assert.equal(watch.coach(),made);
 life='checking';assert.equal(watch.phase(),'checking','생활 판정이 다시 확인 중이면 홈도 확인 중이다(설계 검토 H12)');assert.equal(watch.coach(),null);
 life='engine';assert.equal(watch.phase(),'engine');
 gone();assert.equal(changes,3,'닫히면 다시 그린다');assert.equal(watch.phase(),'checking');await tick();assert.equal(opens,2,'다시 연다');
 watch.dispose();assert.equal(watch.phase(),'old');
});

test('판 셋 — 홈 코치만 못 받으면 지금 판으로 내려가지 않고 확인 중에 머물며, 간격을 늘려 다시 연다(설계 검토 H11 · H10)',async()=>{
 let opens=0;const timers=fakeTimers();
 const watch=watchHomePlan({open:async()=>{opens+=1;return null;},lifeState:()=>'engine',onChange:()=>{},timers,every:1000,most:4000});
 assert.equal(watch.phase(),'checking');await tick();assert.equal(opens,1);
 assert.equal(watch.phase(),'checking','다시 열 때를 기다리는 동안은 열지 않는다');await tick();assert.equal(opens,1);
 const waits=[];for(let i=0;i<4;i+=1){const timer=timers.run();waits.push(timer.ms);assert.equal(watch.phase(),'checking');await tick();}
 assert.deepEqual(waits,[1000,2000,4000,4000]);assert.equal(opens,5);
 watch.dispose();
});

test('판 셋 — reopen은 홈 코치를 내려놓고 다음 물음에서 새로 연다(은행이 늦게 온 때 — Fable 엔진급 끝 판 F2)',async()=>{
 let opens=0,changes=0;const timers=fakeTimers();
 const made=n=>({n,plan:()=>[],summary:()=>({storage:{base:true,waiting:false}})});
 const watch=watchHomePlan({open:async()=>made(opens+=1),lifeState:()=>'engine',onChange:()=>{changes+=1;},timers});
 assert.equal(watch.phase(),'checking');await tick();
 assert.equal(watch.phase(),'engine');assert.equal(watch.coach().n,1);assert.equal(changes,1);
 watch.reopen();assert.equal(changes,2,'내려놓으면 다시 그린다');
 assert.equal(watch.phase(),'checking','내려놓은 뒤에는 확인 중이고 새로 연다');await tick();
 assert.equal(opens,2);assert.equal(watch.phase(),'engine');assert.equal(watch.coach().n,2,'새로 연 코치');
 watch.dispose();watch.reopen();assert.equal(opens,2,'닫은 뒤에는 열지 않는다');
});

test('판 셋 — 요약이 자리를 잡기를 기다리는 동안은 받기 알림만 듣고 타이머를 두지 않는다 · 자리를 잡은 알림에 곧 다시 그리고 듣기를 그친다(받기 알림 설계 검토 D7 · 설계 주인 11-16 저녁 조건 4)',async()=>{
 let changes=0,settled=false;const timers=fakeTimers();const listeners=new Set();
 const made={plan:()=>[],summary:()=>({storage:{base:settled,waiting:false}}),watch:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}};
 const watch=watchHomePlan({open:async()=>made,lifeState:()=>'engine',onChange:()=>{changes+=1;},timers});
 assert.equal(watch.phase(),'checking');await tick();assert.equal(changes,1,'코치가 서면 다시 그린다');
 assert.equal(watch.phase(),'checking','요약이 자리를 잡기 전');assert.equal(listeners.size,1,'받은 코치의 받기 알림을 듣는다');
 assert.equal(timers.list.length,0,'받기 알림을 건 뒤에는 남은 타이머가 없다 — 길이 하나다');
 for(const fn of [...listeners])fn({kind:'receive'});
 assert.equal(changes,1,'자리를 잡지 않은 알림으로는 다시 그리지 않는다');assert.equal(timers.list.length,0);
 settled=true;for(const fn of [...listeners])fn({kind:'receive'});
 assert.equal(changes,1,'알림을 받은 자리에서는 그리지 않는다 — 다음 차례로 미룬다(셸의 받기 알림과 같은 규칙)');assert.equal(listeners.size,0,'자리를 잡으면 듣기를 그친다 — 그 뒤는 셸이 듣는다');
 await tick();assert.equal(changes,2,'자리를 잡은 알림에 곧 다시 그린다');assert.equal(timers.list.length,0,'미루기에도 타이머를 두지 않는다');
 assert.equal(watch.phase(),'engine');assert.equal(listeners.size,0,'자리를 잡은 코치에는 다시 걸지 않는다');
 settled=false;assert.equal(watch.phase(),'checking');assert.equal(listeners.size,1,'다시 기다리면 다시 듣는다');assert.equal(timers.list.length,0);
 watch.reopen();assert.equal(listeners.size,0,'코치를 내려놓으면 듣기를 되돌린다');
 watch.dispose();
});

// 요약이 자리를 잡은 것을 알림 · 타이머보다 먼저 물음이 보면 기다림을 거둔다 — 남기면 늦게 다시 그리기를 한 번 더 불렀다. 거둔 기다림의 빚 한 번은
// 다음 차례에 내고(B 전 묶음 13), 거둔 뒤의 받기 알림에는 감시가 다시 부르지 않는다. 코치를 내려놓으면 늘어난 기다림 간격도 처음으로 돌아간다(5-3 ②
// m 검수 카본 W5).
test('판 셋 — 알림보다 먼저 자리를 본 물음은 기다림(받기 알림 · 타이머)을 거두고, 코치를 내려놓으면 기다림 간격이 처음으로 돌아간다(m 검수 카본 W5)',async()=>{
 let changes=0,settled=false;const timers=fakeTimers();const listeners=new Set();
 const made={plan:()=>[],summary:()=>({storage:{base:settled,waiting:false}}),watch:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}};
 const watch=watchHomePlan({open:async()=>made,lifeState:()=>'engine',onChange:()=>{changes+=1;},timers});
 assert.equal(watch.phase(),'checking');await tick();
 assert.equal(watch.phase(),'checking');assert.equal(listeners.size,1,'받기 알림을 건다');
 settled=true;
 assert.equal(watch.phase(),'engine');
 assert.equal(listeners.size,0,'자리를 본 물음이 받기 알림을 거둔다');
 const before=changes;await tick();assert.equal(changes,before+1,'거둔 기다림의 빚 한 번(B 전 묶음 13)');
 for(const fn of [...listeners])fn();await tick();assert.equal(changes,before+1,'거둔 뒤의 받기 알림에는 감시가 다시 부르지 않는다');
 watch.dispose();
 // 받기 알림이 없는 코치 — 타이머 기다림이 두 배로 는 뒤 코치를 내려놓으면 새 코치의 첫 기다림은 처음 간격(3초)이다
 let ready=false;const t2=fakeTimers();
 const plain={plan:()=>[],summary:()=>({storage:{base:ready,waiting:false}})};
 const w2=watchHomePlan({open:async()=>plain,lifeState:()=>'engine',onChange:()=>{},timers:t2});
 assert.equal(w2.phase(),'checking');await tick();
 assert.equal(w2.phase(),'checking');assert.deepEqual(t2.list.map(timer=>timer.ms),[3000]);
 t2.run();assert.deepEqual(t2.list.map(timer=>timer.ms),[6000],'자리를 못 잡으면 두 배');
 t2.run();assert.deepEqual(t2.list.map(timer=>timer.ms),[12000]);
 w2.reopen();assert.equal(t2.list.length,0,'내려놓으면 기다림을 거둔다');
 assert.equal(w2.phase(),'checking');await tick();
 assert.equal(w2.phase(),'checking');assert.deepEqual(t2.list.map(timer=>timer.ms),[3000],'새 코치의 첫 기다림은 처음 간격');
 w2.dispose();
});

// 판이 확인 중에서 엔진으로 바뀔 때 onChange는 꼭 한 번 난다. 받기 알림이 새 요약을 실은 창에 홈을 다시 그리지 않는 물음(내 위치 열기 · 시험 형식
// 열기 · 「나」 · 길 표)이 먼저 자리를 보면, 기다림을 거두면서 그 한 번을 지웠다 — 홈이 다음 refresh까지 「기록 확인 중」이었다(B 전 묶음 13 · A 전
// 묶음 검수 Fable F1). 빚은 다음 차례에 한 번만, 세대와 코치가 그대로일 때만 낸다.
test('판 셋 — 홈이 아닌 물음이 먼저 자리를 봐도 onChange가 꼭 한 번 난다(B 전 묶음 13)',async()=>{
 // 받기 알림이 있는 코치
 let changes=0,settled=false;const timers=fakeTimers();const listeners=new Set();
 const made={plan:()=>[],summary:()=>({storage:{base:settled,waiting:false}}),watch:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}};
 const watch=watchHomePlan({open:async()=>made,lifeState:()=>'engine',onChange:()=>{changes+=1;},timers});
 assert.equal(watch.phase(),'checking');await tick();
 assert.equal(watch.phase(),'checking');assert.equal(listeners.size,1);
 const opened=changes;
 settled=true;
 assert.equal(watch.coach(),made,'홈이 아닌 물음이 먼저 자리를 본다');
 assert.equal(changes,opened,'거두는 자리에서 곧바로 부르지 않는다');
 await tick();assert.equal(changes,opened+1,'빚진 다시 그리기를 다음 차례에 한 번 낸다');
 assert.equal(watch.phase(),'engine');await tick();assert.equal(changes,opened+1,'기다림이 없으면 빚도 없다');
 watch.dispose();
 // 받기 알림이 없는 코치(타이머 기다림)도 같다
 let ready=false,c2=0;const t2=fakeTimers();
 const plain={plan:()=>[],summary:()=>({storage:{base:ready,waiting:false}})};
 const w2=watchHomePlan({open:async()=>plain,lifeState:()=>'engine',onChange:()=>{c2+=1;},timers:t2});
 assert.equal(w2.phase(),'checking');await tick();
 assert.equal(w2.phase(),'checking');assert.equal(t2.list.length,1);
 const o2=c2;ready=true;
 assert.equal(w2.phase(),'engine');assert.equal(t2.list.length,0,'타이머를 거둔다');
 await tick();assert.equal(c2,o2+1,'타이머 기다림을 거둔 빚도 한 번 낸다');
 w2.dispose();
 // 빚을 내기 전에 코치를 내려놓거나(세대가 바뀜) 감시를 버리면 내지 않는다
 for(const end of ['reopen','dispose']){
  let s3=false,c3=0;const ls3=new Set();
  const m3={plan:()=>[],summary:()=>({storage:{base:s3,waiting:false}}),watch:fn=>{ls3.add(fn);return()=>ls3.delete(fn);}};
  const w3=watchHomePlan({open:async()=>m3,lifeState:()=>'engine',onChange:()=>{c3+=1;},timers:fakeTimers()});
  assert.equal(w3.phase(),'checking');await tick();
  assert.equal(w3.phase(),'checking');
  s3=true;assert.equal(w3.phase(),'engine');
  const o3=c3;w3[end]();const own=end==='reopen'?1:0;
  await tick();assert.equal(c3,o3+own,`${end} 뒤에는 빚을 내지 않는다`);
  w3.dispose();
 }
});

// 어림 시간은 낼 수 있는 문항을 열쇠마다 한 번 센다. 분량으로 세는 것은 그 항목의 문항이 없을 때뿐이다(5-3 ② m 검수 카본 W2 · W3 · GPT GN1 · GW1).
test('짧은 연습 · 숙제 연습의 어림 시간 — 풀에 겹쳐 든 문항은 한 번 세고, 문항은 있는데 오늘 모두 막혔으면 최소치(2분)다(m 검수 카본 W2 · W3)',()=>{
 const skill='ko2.listening.intent';
 // 서로 다른 듣기 문항 여섯 가운데 하나가 겹쳐 일곱으로 든 풀(분량 7 · 5분)
 const doubled=[...Array.from({length:6},(_,i)=>({itemKey:`l${i}`,skillId:skill})),{itemKey:'l0',skillId:skill},...Array.from({length:8},(_,i)=>({itemKey:`r${i}`,skillId:'ko2.reading.other'}))];
 const practice=can=>todayActivities({pool:doubled,practiceLength:7,settings:{minutes:5},dueUnits:new Set(['U']),itemUnits:key=>(key.startsWith('l')?[{unit:'U'}]:[]),engine:true,labels:id=>id,...(can?{servable:can}:{})}).find(act=>act.open.skillId===skill);
 assert.equal(practice().open.minutes,5,'겹친 문항은 한 번 — 여섯 문항(6 × 0.8분을 올려 5분)');
 assert.equal(practice().blocked,null,'5분을 고른 학생에게 잠그지 않는다');
 const homework=can=>todayActivities({pool:doubled,practiceLength:7,settings:{minutes:5},dueUnits:new Set(),itemUnits:()=>[],engine:true,labels:id=>id,...(can?{servable:can}:{}),
  week:{examPlan:{homework:[{skillId:skill,domain:'listening'}]},fresh:()=>true}}).find(act=>act.role==='homework');
 assert.equal(homework().open.minutes,5,'숙제 연습도 같은 셈이다');
 assert.equal(homework().blocked,null);
 // 오늘 모두 막힌 풀 — 분량 전체(6분)로 부풀리지 않고 최소치다
 const shut=keys=>new Map(keys.map(key=>[key,false]));
 assert.equal(homework(shut).open.minutes,2,'문항은 있는데 오늘 낼 것이 없으면 최소치');
});

// 점검 칸의 차례는 실제로 설 줄만 세어 돌린다 — 이유 문장이 없어 빠질 후보까지 세면 같은 줄이 다시 나왔다(5-3 ② m 검수 GPT GW3).
test('점검 칸 돌리기 — 이유 문장이 없어 서지 못할 후보는 차례에 세지 않는다: 설 줄이 둘이면 밀린 날 3에는 둘째 줄이다(m 검수 GPT GW3)',()=>{
 const act=(id,route)=>({kind:'check',role:'check',plan:{id},open:{id,route,label:id,minutes:3}});
 const acts=[act('world.position.check','position'),act('world.mock','mock'),act('world.speaking.check','speaking')];
 const entry=(id,line)=>({id,locked:false,fact:-1,tier:1,offered:1,idle:false,none:false,capped:false,why:{code:'activity.check',slots:{},line}});
 const entries=[entry('world.position.check','짧은 진단의 이유'),entry('world.mock','시험 형식의 이유'),entry('world.speaking.check',null)];
 const shown=shift=>todayRows({entries,activities:acts,say:()=>null,shift,lang:'ko'}).rows.map(row=>row.activityId);
 assert.deepEqual(shown(0),['world.position.check']);
 assert.deepEqual(shown(3),['world.mock'],'설 줄 둘로 돌린다 — 밀린 날 3이면 둘째 줄(3 mod 2)');
 assert.deepEqual(shown(4),['world.position.check']);
});

// 줄이 없을 때의 안내는 걸린 까닭을 따른다 — 손님에게 닫힌 한글 만나기만 남은 날에 시간 · 소리를 바꾸라고 하지 않는다(5-3 ② l 검수 GPT GV1).
test('조건에 걸린 날의 안내 — 설정으로 풀 수 없는 까닭(손님에게 닫힌 한글 만나기)뿐이면 시간 · 소리를 바꾸라고 하지 않는다(l 검수 GPT GV1)',async()=>{
 const {coach,time}=await homeCoach();
 const progress=progressOf({completed:ORDER,hangul:'new'});
 assert.equal(planOf({coach,progress,now:time.t}).selected?.gameId,'hangul','장면의 전제 — 열면 한글 만나기만 남았다');
 const shut=planOf({coach,progress,now:time.t,openGames:[]});
 assert.equal(shut.status,'unavailable');
 assert.equal(shut.reason,'','두 설정을 바꿔도 풀리지 않는다 — 설정을 바꾸라고 하지 않는다');
 const timed=planOf({coach,progress,now:time.t,settings:{minutes:1}});
 assert.equal(timed.reason,'지금 조건에 맞는 활동이 없어요. 시간이나 소리 설정을 바꿔 볼 수 있어요.','시간에 걸린 날은 그대로다');
 coach.dispose();
});

test('다시 그리는 때 — 걸어 둔 때는 하나뿐이고 닫으면 지운다(설계 검토 H22)',()=>{
 let changes=0;const timers=fakeTimers();
 const watch=watchHomePlan({open:async()=>null,lifeState:()=>'old',onChange:()=>{changes+=1;},timers});
 watch.redrawAt(Date.now()+5000);watch.redrawAt(Date.now()+9000);
 assert.equal(timers.list.length,1);timers.run();assert.equal(changes,1);
 watch.redrawAt(Date.now()+5000);watch.dispose();assert.equal(timers.list.length,0);
});

// ── 변형 시험(qa/today-mutants.mjs)이 살아남은 변형으로 찾은 빈 곳 — 진짜 엔진으로는 만들기 어려운 줄 규칙은 todayRows · todayActivities를 바로 본다 ──
test('줄이 되는 규칙 — 상한 날의 생활 복습 · 돌아옴이 아닌 짧은 연습 · 채우기만 남은 생활 복습은 줄이 아니고, 다음 레슨은 새것의 엔진 문장 밖이면 다음 레슨 문장이다(§20-2 · §20-3)',()=>{
 const say=why=>atlas.renderReason(why,{lang:'ko'});
 const act=(kind,id,route,extra={})=>({kind,plan:{id},open:{id,route,label:id,minutes:3,...extra}});
 const lesson=act('new','world.life.01.greetings','lesson',{lessonId:'greetings-expressions'}),life=act('again',LIFE_REVIEW_ID,'review'),practice=act('again','world.practice.topik1.reading.x','practice',{skillId:'topik1.reading.x'});
 const entry=(id,extra)=>({id,locked:false,fact:-1,tier:2,offered:1,idle:false,none:false,capped:false,...extra});
 const rows=entries=>todayRows({entries,activities:[lesson,life,practice],say}).rows.map(row=>[row.kind,row.activityId,row.why.code]);
 // 상한 날 — 생활 복습에 낼 것이 있고(①이 새것이라 상한에 안 걸림) 사실이 있어도 줄이 아니다(설계 주인 11-15 조건 3)
 assert.deepEqual(rows([entry(LIFE_REVIEW_ID,{fact:2,capped:true,why:{code:'host.missed',line:'놓친 표현을 오늘은 다른 장면에서 다시 해 봐요.'}}),entry(lesson.plan.id,{why:{code:'unit.new',line:'「안녕하세요.」 처음 만나요.'}})]),[['new',lesson.plan.id,'unit.new']]);
 // 생활 복습 없이 짧은 연습만 상한에 걸린 날도 상한 날이다 — 상한은 엔진 전체의 값이라 어느 항목이든 같다(GPT 끝 판 GB1)
 const capOf=entries=>todayRows({entries,activities:[lesson,life,practice],say}).capped;
 assert.equal(capOf([entry(practice.plan.id,{capped:true,none:true,tier:9,why:{code:'day.capped',line:'오늘은 여기까지예요. 남은 것은 내일 만나요.'}})]),true,'짧은 연습만 상한');
 assert.equal(capOf([entry(lesson.plan.id,{capped:true,why:{code:'unit.new',line:'「안녕하세요.」 처음 만나요.'}})]),true,'다음 레슨 항목만 있어도 상한');
 assert.equal(capOf([entry(lesson.plan.id,{why:{code:'unit.new',line:'「안녕하세요.」 처음 만나요.'}})]),false);
 // plan 쪽 칸(plan 머리에서 한 번 센 상한)을 먼저 읽는다 — 항목의 capped는 옛 호출을 위해서만 남는다(설계 주인 11-15 · §20-14)
 const dayOf=(entries,dayCapped)=>todayRows({entries,activities:[lesson,life,practice],say,dayCapped}).capped;
 assert.equal(dayOf([entry(lesson.plan.id,{why:{code:'unit.new',line:'「안녕하세요.」 처음 만나요.'}})],true),true,'plan 쪽 칸이 상한');
 assert.equal(dayOf([entry(lesson.plan.id,{capped:true,why:{code:'unit.new',line:'「안녕하세요.」 처음 만나요.'}})],false),false,'plan 쪽 칸이 앞');
 // 짧은 연습은 돌아옴(층 1)일 때만 줄이다
 assert.deepEqual(rows([entry(practice.plan.id,{why:{code:'unit.new',line:'새 문항'}})]),[]);
 assert.deepEqual(rows([entry(practice.plan.id,{tier:1,why:{code:'unit.due',line:'돌아왔어요.'}})]),[['again',practice.plan.id,'unit.due']]);
 // 채우기만 남은 생활 복습(사실 없음 · 층 3)은 줄이 아니다 — 층 2 안쪽이면 줄이다
 assert.deepEqual(rows([entry(LIFE_REVIEW_ID,{tier:3,idle:true,why:{code:'idle',line:'가볍게 이어가요.'}})]),[]);
 assert.deepEqual(rows([entry(LIFE_REVIEW_ID,{tier:1,why:{code:'unit.due',line:'돌아왔어요.'}})]),[['again',LIFE_REVIEW_ID,'unit.due']]);
 // 다음 레슨 — 새것의 엔진 문장(unit.new)이 아니면 다음 레슨 문장이다. 관심 목표 문장은 4-3에서 상황 이름을 못 지어 쓰지 않는다(§20-13)
 assert.deepEqual(rows([entry(lesson.plan.id,{why:{code:'goal.match',line:'더 배우고 싶다고 알려 준 「인사」예요.'}})]),[['new',lesson.plan.id,'host.next']]);
 assert.deepEqual(rows([entry(lesson.plan.id,{tier:3,idle:true,why:{code:'idle',line:'가볍게 이어가요.'}})]),[['new',lesson.plan.id,'host.next']]);
});

// 엔진 문장이 그 화면 언어에 아직 없으면(null — 지금은 몽골어 다시 배우기) 숙제 연습 · 생활 복습 · 짧은 연습 줄은 이유 아랫줄 없이 선다. 문장이 없으면
// WORLD가 줄을 세우고, 줄은 B 켜기 전 원어민 확인으로 채운다(설계 주인 11-26 · 엔진 고침 검수 GA2). 그 밖의 줄은 이유 문장이 없으면 줄이 아니다.
test('영어 · 몽골어에서 숙제 · 생활 복습 · 짧은 연습 줄이 선다 — 다시 배우기의 몽골어 줄이 없어도 이유 아랫줄 없이 서고, 그 밖의 줄(게임)은 서지 않는다(설계 주인 11-26 (다) · 5-3 ② 다섯째 검수 E1)',()=>{
 const label=id=>`이름:${id}`;
 const relearn={code:'unit.new',slots:{unit:'u1',relearn:true}};
 assert.equal(atlas.renderReason(relearn,{lang:'mn',label}),null,'몽골어 다시 배우기 줄은 아직 없다');
 assert.match(atlas.renderReason(relearn,{lang:'en',label}),/from scratch/);
 const act=(kind,id,route,extra={})=>({kind,plan:{id},open:{id,route,label:id,minutes:3,...extra}});
 const homework={...act('new','world.homework.ko.reading.detail','practice',{skillId:'ko.reading.detail'}),role:'homework'};
 const life=act('again',LIFE_REVIEW_ID,'review'),practice=act('again','world.practice.topik1.reading.x','practice',{skillId:'topik1.reading.x'}),game=act('again','world.play.runner','game',{gameId:'runner'});
 const entry=(id,extra)=>({id,locked:false,fact:-1,tier:1,offered:1,idle:false,none:false,capped:false,...extra});
 for(const lang of ['en','mn']){
  const say=why=>atlas.renderReason(why,{lang,label});
  const why={...relearn,line:say(relearn)};
  const rows=(entries,activities)=>todayRows({entries,activities,say,lang}).rows.map(row=>[row.kind,row.activityId,row.why.code,row.why.text]);
  assert.deepEqual(rows([entry(homework.plan.id,{why}),entry(LIFE_REVIEW_ID,{why})],[homework,life]),[['new',homework.plan.id,'unit.new',why.line],['again',LIFE_REVIEW_ID,'unit.new',why.line]],`${lang} 숙제 연습 · 생활 복습`);
  assert.deepEqual(rows([entry(practice.plan.id,{why})],[practice]),[['again',practice.plan.id,'unit.new',why.line]],`${lang} 짧은 연습도 문장이 없으면 이유 아랫줄 없이 선다(설계 주인 11-26 (다))`);
  assert.deepEqual(rows([entry(game.plan.id,{why})],[game]),lang==='mn'?[]:[['again',game.plan.id,'unit.new',why.line]],`${lang} 그 밖의 줄(게임)은 문장이 없으면 줄이 아니다`);
 }
 // 서지 않을 날(낼 것 없음 · 잠김)은 rowWhy가 먼저 거른다 — 문장이 없다고 그런 줄이 서지 않는다
 const say=why=>atlas.renderReason(why,{lang:'mn',label});
 const bare={...relearn,line:null};
 assert.deepEqual(todayRows({entries:[entry(homework.plan.id,{none:true,why:bare}),entry(LIFE_REVIEW_ID,{locked:true,why:bare})],activities:[homework,life],say,lang:'mn'}).rows,[]);
 // 빈 문장('')도 문장이 없는 것이다 — 숙제 연습 · 생활 복습 · 짧은 연습은 이유 아랫줄 없이 선다(5-3 ② m 검수 카본 W4)
 const empty={...relearn,line:''};
 assert.deepEqual(todayRows({entries:[entry(homework.plan.id,{why:empty}),entry(LIFE_REVIEW_ID,{why:empty}),entry(practice.plan.id,{why:empty})],activities:[homework,life,practice],say,lang:'mn'}).rows.map(row=>[row.activityId,row.why.text]),
  [[homework.plan.id,null],[LIFE_REVIEW_ID,null]],'빈 문장의 숙제 연습 · 생활 복습이 선다(짧은 연습은 생활 복습과 같은 칸이라 한 줄)');
});

test('짧은 연습 후보 — 항목마다 하나, 그 항목에서 돌아온 단위마다 문항 하나다 · 돌아온 단위가 없는 문항과 항목은 넘기지 않는다(§20-2)',()=>{
 const units={a1:['U'],a2:['U','V'],a3:['V'],b1:['W']};
 const pool=[['a1','topik1.reading.x'],['a2','topik1.reading.x'],['a3','topik1.reading.x'],['b1','topik1.reading.y']].map(([itemKey,skillId])=>({itemKey,skillId}));
 const acts=todayActivities({pool,dueUnits:new Set(['U']),itemUnits:key=>(units[key]||[]).map(unit=>({unit})),engine:true,labels:id=>id});
 const practice=acts.filter(act=>act.open.route==='practice');
 assert.deepEqual(practice.map(act=>[act.open.skillId,act.plan.candidates.map(item=>item.itemKey)]),[['topik1.reading.x',['a1']]]);
});

test('짧은 연습 · 숙제 연습의 어림 시간은 분량과 그 항목의 문항 수 가운데 작은 수로 센다 — 6문항으로 끝날 판을 7문항의 시간으로 잠그지 않는다(5-3 ② 다섯째 검수 E2)',()=>{
 const skill='ko2.listening.intent';
 // 그 항목의 듣기 문항 n개와 다른 항목의 문항 여덟 — 다른 항목의 문항은 세지 않는다
 const pool=n=>[...Array.from({length:n},(_,i)=>({itemKey:`l${i}`,skillId:skill})),...Array.from({length:8},(_,i)=>({itemKey:`r${i}`,skillId:'ko2.reading.other'}))];
 const practice=n=>todayActivities({pool:pool(n),practiceLength:7,settings:{minutes:5},dueUnits:new Set(['U']),itemUnits:key=>(key.startsWith('l')?[{unit:'U'}]:[]),engine:true,labels:id=>id}).find(act=>act.open.skillId===skill);
 assert.equal(practice(6).open.minutes,5,'듣기 6문항 — 6 × 0.8분을 올려 5분');
 assert.equal(practice(6).blocked,null,'5분을 고른 학생에게 잠그지 않는다');
 assert.equal(practice(7).open.minutes,6,'7문항이면 분량(7) 그대로 6분');
 assert.equal(practice(7).blocked,'time.limit');
 const homework=n=>todayActivities({pool:pool(n),practiceLength:7,settings:{minutes:5},dueUnits:new Set(),itemUnits:()=>[],engine:true,labels:id=>id,
  week:{examPlan:{homework:[{skillId:skill,domain:'listening'}]},fresh:()=>true}}).find(act=>act.role==='homework');
 assert.equal(homework(6).open.minutes,5,'숙제 연습도 같은 셈이다');
 assert.equal(homework(6).blocked,null);
 assert.equal(homework(7).open.minutes,6);
 assert.equal(homework(7).blocked,'time.limit');
});

// 짧은 연습 · 숙제 연습의 어림 시간은 대표와 같은 「오늘 낼 수 있는가」 표로 센다. 풀 수로만 세면 하루 새 단위 한도로 여섯 문항만 낼 수 있는
// 날에도 7문항의 시간(6분)으로 잡아 5분을 고른 학생의 줄을 잠갔다(5-3 ② j 검수 H122 · j 설계 검토 B).
test('짧은 연습 · 숙제 연습의 어림 시간은 그 능력 풀에서 두뇌가 오늘 낼 수 있는 문항 수로 센다 — 여섯 문항만 낼 수 있는 날 5분을 고른 학생의 줄을 잠그지 않는다(j 검수 H122)',()=>{
 const skill='ko2.listening.intent';
 const pool=[...Array.from({length:8},(_,i)=>({itemKey:`l${i}`,skillId:skill})),...Array.from({length:8},(_,i)=>({itemKey:`r${i}`,skillId:'ko2.reading.other'}))];
 // 오늘 낼 수 있는 듣기 문항은 여섯이다(l6 · l7은 하루 새 단위 한도에 막혔다)
 const servable=keys=>new Map(keys.map(key=>[key,!['l6','l7'].includes(key)]));
 const practice=can=>todayActivities({pool,practiceLength:7,settings:{minutes:5},dueUnits:new Set(['U']),itemUnits:key=>(key.startsWith('l')?[{unit:'U'}]:[]),engine:true,labels:id=>id,servable:can}).find(act=>act.open.skillId===skill);
 assert.equal(practice(servable).open.minutes,5,'오늘 낼 수 있는 여섯 문항 — 6 × 0.8분을 올려 5분');
 assert.equal(practice(servable).blocked,null,'5분을 고른 학생에게 잠그지 않는다');
 assert.equal(practice(null).open.minutes,6,'낼 수 있는지 모르면 지금처럼 풀 수 — 분량(7) 그대로 6분');
 const homework=can=>todayActivities({pool,practiceLength:7,settings:{minutes:5},dueUnits:new Set(),itemUnits:()=>[],engine:true,labels:id=>id,servable:can,
  week:{examPlan:{homework:[{skillId:skill,domain:'listening'}]},fresh:()=>true}}).find(act=>act.role==='homework');
 assert.equal(homework(servable).open.minutes,5,'숙제 연습도 같은 표로 센다');
 assert.equal(homework(servable).blocked,null);
 assert.equal(homework(null).open.minutes,6,'낼 수 있는지 모르면 지금 값 그대로다');
});

test('숙제 연습의 어림 시간 — 홈에 넘긴 풀에 그 항목의 문항이 없으면(셸이 시험 급수로 거른 풀 밖의 숙제 · 풀을 빼고 부름) 분량으로 센다 — 2분으로 세지 않는다(5-3 ② 여섯째 검수 F1)',()=>{
 const skill='ko2.listening.intent';
 const items=Array.from({length:7},(_,i)=>({itemKey:`l${i}`,skillId:skill}));
 // 길 표는 셸이 거르지 않은 전체 풀로 짓는다 — 그 숙제의 문항을 싣는다. 홈에 넘긴 풀(시험 급수로 거른 것)에는 그 항목이 없다.
 const routes={reader:()=>id=>(id===skill?{route:'practice',practice:items}:null)};
 const homework=pool=>todayActivities({...(pool?{pool}:{}),practiceLength:7,settings:{minutes:5},dueUnits:new Set(),itemUnits:()=>[],engine:true,labels:id=>id,
  week:{examPlan:{homework:[{skillId:skill,domain:'listening'}]},routes}}).find(act=>act.role==='homework');
 const other=[{itemKey:'r0',skillId:'ko.reading.other'}];
 assert.equal(homework(other).open.minutes,6,'급수 밖 숙제 — 분량(7) 그대로 6분');
 assert.equal(homework(other).blocked,'time.limit','5분을 고른 학생에게는 잠근다');
 assert.equal(homework(undefined).open.minutes,6,'풀을 빼고 불러도 분량으로 센다');
});

// 어림 시간은 실제 판이 받는 풀로 센다 — 셸(runPracticeNext)은 짧은 연습 풀 전체(길 표의 pools.practice)에서 그 능력의 문항을 판에 넘긴다. 홈의 급수
// 풀로 세면 급수 풀에 6문항 · 전체 풀에 7문항인 듣기 능력(분량 7)을 5분으로 잡아, 실제로 6분인 판의 줄을 5분을 고른 학생에게 세웠다(k 검수 R124 ·
// 설계 주인 12-01 0시 30분). 「오늘 낼 수 있는가」 표는 그 풀의 문항과 급수 풀 문항(복습 줄의 대표 고르기가 읽는다)을 함께 묻는다.
test('짧은 연습 · 숙제 연습의 어림 시간은 실제 판이 받는 풀(길 표의 짧은 연습 풀 전체)에서 센다 — 급수 풀 6 · 전체 풀 7 · 분량 7인 듣기 능력은 6분이라 5분을 고른 학생에게 잠근다(k 검수 R124 · 설계 주인 12-01 0시 30분)',()=>{
 const skill='ko2.listening.intent';
 const full=[...Array.from({length:7},(_,i)=>({itemKey:`l${i}`,skillId:skill})),...Array.from({length:8},(_,i)=>({itemKey:`r${i}`,skillId:'ko2.reading.other'}))];
 // 홈에 넘긴 급수 풀에는 그 능력의 문항이 여섯이다 — l6은 실제 판이 받는 풀에만 있다. l6은 이미 본 문항이라 길의 처음 보는 문항(routeKeys)에도 없다.
 const pool=full.filter(item=>item.itemKey!=='l6');
 const fresh=full.filter(item=>item.skillId===skill&&item.itemKey!=='l6');
 const route={skillId:skill,route:'practice',practice:fresh,practiceFree:fresh,games:[]};
 const routes={pools:{practice:full},reader:()=>id=>(id===skill?route:null)};
 const homeworkPlan={homework:[{skillId:skill,domain:'listening'}]};
 const acts=(servable=null,week={examPlan:homeworkPlan,routes})=>todayActivities({pool,practiceLength:7,settings:{minutes:5},dueUnits:new Set(['U']),
  itemUnits:key=>(key.startsWith('l')?[{unit:'U'}]:[]),engine:true,labels:id=>id,servable,week});
 const review=list=>list.find(act=>act.open.id===`world.practice.${skill}`);
 const homework=list=>list.find(act=>act.role==='homework');
 const now=acts();
 assert.equal(review(now).open.minutes,6,'복습 줄 — 실제 판의 7문항, 7 × 0.8분을 올려 6분');
 assert.equal(review(now).blocked,'time.limit','5분을 고른 학생에게 잠근다');
 assert.equal(homework(now).open.minutes,6,'숙제 줄도 같은 셈');
 assert.equal(homework(now).blocked,'time.limit');
 // 「오늘 낼 수 있는가」 표는 실제 판의 풀에만 있는 문항(l6)과 급수 풀 문항을 함께 묻는다 — l6이 막힌 날은 여섯 문항이라 5분이다.
 const asked=[];
 const blocked=keys=>(asked.push(...keys),new Map(keys.map(key=>[key,key!=='l6'])));
 const held=acts(blocked);
 assert.ok(asked.includes('l6'),'실제 판의 풀에만 있는 문항도 묻는다');
 assert.ok(pool.filter(item=>item.skillId===skill).every(item=>asked.includes(item.itemKey)),'급수 풀 문항도 묻는다');
 assert.equal(review(held).open.minutes,5);
 assert.equal(review(held).blocked,null);
 assert.equal(homework(held).open.minutes,5);
 assert.equal(homework(held).blocked,null);
 // 길 표가 없는 앞 공개판 셸 짝(week.fresh만 넘긴다)은 급수 풀로 센다 — 그 셸의 규칙 그대로다.
 const old=acts(null,{examPlan:homeworkPlan,fresh:()=>true});
 assert.equal(review(old).open.minutes,5);
 assert.equal(homework(old).open.minutes,5);
});

// 급수 밖 숙제(홈에 넘긴 급수 풀에 그 능력의 문항이 없다)도 실제 판이 받는 풀로 센다 — 길 표의 전체 풀에 오늘 낼 수 있는 문항이 여섯이면 5분이다.
// 급수 풀에 그 능력이 없을 때 분량으로 세면 6분이 되어 5분을 고른 학생에게 잠긴다. 위 두 시험은 이 갈래를 가르지 못했다 — 하나는 길 표에 전체 풀이
// 없고, 하나는 급수 풀에도 그 능력의 문항이 있다(l 검수 GPT B 650).
test('급수 밖 숙제의 어림 시간도 실제 판의 풀(길 표의 짧은 연습 풀 전체)에서 센다 — 급수 풀에 없고 전체 풀에 여섯 문항이면 5분이다(l 검수 GPT B 650)',()=>{
 const skill='ko2.listening.intent';
 const full=[...Array.from({length:6},(_,i)=>({itemKey:`l${i}`,skillId:skill})),...Array.from({length:8},(_,i)=>({itemKey:`r${i}`,skillId:'ko2.reading.other'}))];
 const pool=full.filter(item=>item.skillId!==skill); // 시험 급수로 거른 홈 풀에는 그 능력이 없다
 const fresh=full.filter(item=>item.skillId===skill);
 const route={skillId:skill,route:'practice',practice:fresh,practiceFree:fresh,games:[]};
 const routes={pools:{practice:full},reader:()=>id=>(id===skill?route:null)};
 const homework=(servable=null)=>todayActivities({pool,practiceLength:7,settings:{minutes:5},dueUnits:new Set(),itemUnits:()=>[],engine:true,labels:id=>id,servable,
  week:{examPlan:{homework:[{skillId:skill,domain:'listening'}]},routes}}).find(act=>act.role==='homework');
 assert.equal(homework().open.minutes,5,'전체 풀의 여섯 문항 — 6 × 0.8분을 올려 5분(분량 7로 세면 6분)');
 assert.equal(homework().blocked,null,'5분을 고른 학생에게 잠그지 않는다');
 const asked=[];
 const can=keys=>(asked.push(...keys),new Map(keys.map(key=>[key,key!=='l5'])));
 const held=homework(can);
 assert.ok(fresh.every(item=>asked.includes(item.itemKey)),'표는 전체 풀의 그 능력 문항을 묻는다');
 assert.equal(held.open.minutes,4,'하나가 막힌 날은 다섯 문항 — 5 × 0.8분 = 4분');
 assert.equal(held.blocked,null);
});

// 길 표의 읽개는 숙제가 있을 때 한 번만 받고, 받다 던지면 숙제 줄만 빠진다 — 홈 계산 전체가 멈추지 않는다(l 검수 아르곤 V1 · GPT GV3).
test('길 표의 읽개는 숙제가 있을 때 한 번만 받고, 받다 던지면 숙제 줄 없이 홈 계산을 마친다(l 검수 아르곤 V1 · GPT GV3)',()=>{
 let calls=0;
 const routes={pools:{practice:[]},reader:()=>{calls+=1;throw Error('reader failed');}};
 const run=homework=>todayActivities({pool:[],practiceLength:5,settings:{minutes:10},dueUnits:new Set(),itemUnits:()=>[],engine:true,labels:id=>id,servable:keys=>new Map(keys.map(key=>[key,true])),week:{examPlan:{homework},routes}});
 const acts=run([{skillId:'ko2.listening.intent',domain:'listening'}]);
 assert.ok(Array.isArray(acts),'홈 계산이 끝난다');
 assert.equal(acts.filter(act=>act.role==='homework').length,0,'숙제 줄만 빠진다');
 assert.equal(calls,1,'읽개는 한 번만 받는다');
 calls=0;
 run([]);
 assert.equal(calls,0,'숙제가 없으면 읽개를 받지 않는다');
});

// 배열이 아닌 풀도 홈 계산을 멈추지 않는다(l 검수 GPT GV2).
test('배열이 아닌 풀은 빈 풀이다 — 낼 수 있는가를 물을 때도 홈 계산이 멈추지 않는다(l 검수 GPT GV2)',()=>{
 assert.doesNotThrow(()=>todayActivities({pool:{},practiceLength:5,settings:{minutes:10},dueUnits:new Set(['U1']),itemUnits:()=>[],engine:true,labels:id=>id,servable:keys=>new Map(keys.map(key=>[key,true]))}));
});

// 같은 능력 · 같은 문항 열쇠는 한 항목이다 — 겹쳐 든 항목이 복습 후보에 두 번 들지 않는다(l 검수 GPT GM1).
test('복습 줄 — 풀에 같은 능력 · 같은 문항 열쇠가 겹쳐 들어도 그 문항은 후보에 한 번이다(l 검수 GPT GM1)',()=>{
 const pool=[{itemKey:'k1',skillId:'ko.reading.a'},{itemKey:'k1',skillId:'ko.reading.a'}];
 const acts=todayActivities({pool,practiceLength:5,settings:{minutes:10},dueUnits:new Set(['U1','U2']),itemUnits:()=>[{unit:'U1'},{unit:'U2'}],engine:true,labels:id=>id});
 const again=acts.find(act=>act.open?.id==='world.practice.ko.reading.a');
 assert.ok(again,'복습 줄이 선다');
 assert.deepEqual(again.plan.candidates.map(row=>row.itemKey),['k1'],'같은 문항은 후보에 한 번');
});

test('확인 중의 차례 — 하던 것이 한글 먼저보다 앞이다(같은 오늘 공부 칸이라 하던 레슨이 줄이다, 두뇌 PLAN_FACTS의 차례)',()=>{
 const progress=progressOf({active:'greetings-story',answers:{q:{choiceId:'a'}},hangul:'new'});
 const plan=planOf({coach:null,progress,now:T0,judged:null});
 assert.equal(plan.today.state,'checking');
 assert.deepEqual(kinds(plan),['new']);
 assert.equal(plan.selected.resume,true);assert.equal(plan.selected.lessonId,'greetings-story');
});

test('다시 그리는 때 — 생활 판정이 아는 앞으로 열릴 때 가운데 가장 이른 것(①이 열림 · 열린 복습이 있어도), 없으면 다음 학습일이다(설계 검토 H22)',async()=>{
 const {coach,time}=await homeCoach();
 const soon=progressOf({completed:['greetings-expressions'],reviews:[reviewOf('greetings-expressions',0,{lapses:1,lastAt:T0-30_000,dueAt:T0+30_000})]});
 const judged=judgeOf(coach,soon,time.t);
 assert.equal(judged.nextAt,T0+30_000,'①은 마지막 답 1분 뒤에 열린다');
 assert.equal(planOf({coach,progress:soon,now:time.t,judged}).today.redrawAt,T0+30_000);
 // 열린 복습이 있어 nextAt이 비어도 앞으로 열릴 때(times)로 다시 그린다
 assert.equal(planOf({coach,progress:soon,now:time.t,judged:{...judged,nextAt:null,times:[T0-MIN,T0+5*MIN,T0+2*MIN]}}).today.redrawAt,T0+2*MIN);
 assert.equal(planOf({coach,progress:progressOf(),now:time.t}).today.redrawAt,Math.min(nextDayStart(time.t),time.t+HOUR),'없으면 다음 학습일과 한 시간 뒤 가운데 이른 때(넷째 검수 GE1)');
 coach.dispose();
});

test('다시 그리는 때 — 이번 주 계획이 있으면 계획의 주가 바뀌는 때(한국 시각 월요일 0시)에도 다시 그린다: 로스앤젤레스 일요일 06:50에는 다음 학습일(월요일 04:00)이 아니라 07:00이다(5-3 전 고침 GI1)',async()=>{
 const at=Date.UTC(2026,10,22,14,50); // 로스앤젤레스 일요일 06:50(PST) · 한국 일요일 23:50
 const {coach}=await homeCoach({start:at});
 const progress=progressOf({completed:['greetings-expressions']});
 const settings={reasons:['exam'],primaryReason:'exam',examType:'topik2',speaking:true};
 const week=checkWeekOf(at);
 assert.equal(week.examPlan.week.end,Date.UTC(2026,10,22,15,0),'계획의 주는 한국 시각 월요일 0시 — 로스앤젤레스 일요일 07:00에 바뀐다');
 inZone('America/Los_Angeles',()=>{
  assert.equal(new Date(at).getHours(),6,'시간대를 바꿨다');
  assert.equal(nextDayStart(at),Date.UTC(2026,10,23,12,0),'다음 학습일은 월요일 04:00(PST)');
  assert.equal(planOf({coach,progress,now:at,settings,week}).today.redrawAt,week.examPlan.week.end,'새 주가 시작되는 때 다시 그린다');
  assert.equal(planOf({coach,progress,now:at,settings}).today.redrawAt,Math.min(nextDayStart(at),at+HOUR),'계획이 없으면 다음 학습일과 한 시간 뒤 가운데 이른 때(넷째 검수 GE1)');
 });
 // 한국 기기에서는 월요일 0시가 다음 학습일(04:00)보다 이르다 — 그때 계획의 주가 바뀌므로 그때 다시 그린다.
 inZone('Asia/Seoul',()=>assert.equal(planOf({coach,progress,now:at,settings,week}).today.redrawAt,week.examPlan.week.end));
 coach.dispose();
});

test('다시 그리는 때 — 엔진 판 홈은 한 시간 안에 다시 그린다: 짧은 연습 · 게임 문항의 단위가 돌아오는 때는 생활 판정이 몰라, TOPIK 복습은 열린 뒤 최대 한 시간 늦게 선다 · 확인 중 판은 그대로 · 계획이 실패한 판은 한 시간 뒤 한 번만(5-3 ② 넷째 검수 GE1 · 설계 주인 11-26 (나) · 여섯째 검수 GA3 · GF2)',async()=>{
 const {coach,time}=await homeCoach();
 const progress=progressOf({completed:['greetings-expressions']});
 assert.ok(nextDayStart(time.t)>time.t+HOUR,'장면의 전제 — 다음 학습일은 한 시간보다 멀다');
 const live=planOf({coach,progress,now:time.t});
 assert.equal(live.today.state,'engine');
 assert.equal(live.today.redrawAt,time.t+HOUR,'앞으로 열릴 생활 복습이 없어도 한 시간 뒤에 다시 그린다');
 const checking=planOf({coach:null,progress,now:time.t,judged:null});
 assert.equal(checking.today.state,'checking');
 assert.equal(checking.today.redrawAt,nextDayStart(time.t),'확인 중 판은 판 감시가 판이 서면 다시 그린다 — 한 시간 예약을 걸지 않는다');
 // 엔진 판인데 plan()이 실패해 확인 중으로 내려간 판은 첫 실패의 한 시간 뒤에 한 번만 다시 그린다(5-3 ② 여섯째 검수 GA3 · GF2 · 설계 주인 11-27).
 // 그때도 실패하면 더 걸지 않는다(다섯째 검수 A4 — 실패가 이어지는 판에 한 시간 예약을 되풀이하지 않는다). 계획이 서면 지워 다음 실패에 다시 한 번 건다.
 // 생활 판정의 때(times)는 비워 한 시간 다시 그리기만 본다 — 남는 때는 다음 학습일이다.
 let broken=true;
 const down={...coach,plan(...args){if(broken)throw Error('plan down');return coach.plan(...args);}};
 const fallenAt=at=>planOf({coach:down,progress,now:at,judged:{...judgeOf(coach,progress,at),times:[]}});
 const retryAt=(at,first)=>first>at?Math.min(nextDayStart(at),first):nextDayStart(at);
 assert.ok(nextDayStart(time.t+HOUR)>time.t+2*HOUR&&nextDayStart(time.t+3*HOUR)>time.t+4*HOUR,'장면의 전제 — 다음 학습일은 두 시험 때의 한 시간 뒤보다 멀다');
 const fallen=fallenAt(time.t);
 assert.equal(fallen.today.state,'checking');
 assert.equal(fallen.today.redrawAt,retryAt(time.t,time.t+HOUR),'계획이 처음 실패한 판은 한 시간 뒤에 다시 그린다');
 assert.equal(fallenAt(time.t+10*MIN).today.redrawAt,retryAt(time.t+10*MIN,time.t+HOUR),'그 사이 다시 그려도 다시 그리는 때는 첫 실패의 한 시간 뒤다 — 밀리지 않는다');
 const again=fallenAt(time.t+HOUR);
 // 한 시간 뒤의 다시 그리기를 한 번 돌았으면 기기 시계를 그 앞으로 되돌려도 다시 걸지 않는다(l 검수 GPT GM2).
 assert.equal(fallenAt(time.t+HOUR-MIN).today.redrawAt,nextDayStart(time.t+HOUR-MIN),'돈 다시 그리기는 시계를 되돌려도 다시 걸지 않는다');
 assert.equal(again.today.state,'checking');
 assert.equal(again.today.redrawAt,nextDayStart(time.t+HOUR),'한 시간 뒤에도 실패하면 한 시간 예약을 더 걸지 않는다 — 다음 학습일이다');
 broken=false;
 assert.equal(fallenAt(time.t+2*HOUR).today.state,'engine','계획이 서면 엔진 판이다');
 broken=true;
 assert.equal(fallenAt(time.t+3*HOUR).today.redrawAt,retryAt(time.t+3*HOUR,time.t+4*HOUR),'계획이 선 뒤 다시 실패하면 다시 한 번 한 시간 뒤에 그린다');
 assert.equal(fallenAt(time.t+4*HOUR).today.redrawAt,nextDayStart(time.t+4*HOUR),'그 한 번 뒤에는 더 걸지 않는다');
 // 예약한 다시 그리기가 돌았는지는 단조 시계로도 잰다 — 예약 뒤 기기 시계를 되돌리면 울린 다시 그리기가 기기 시각으로는 그때 앞이라 그 한 번을
 // 적지 못하고 또 걸었다(5-3 ② m 검수 GPT GW4).
 const realMono=performance.now;
 let mono=0;
 performance.now=()=>mono;
 try{
  const rolled={...down};
  assert.equal(planOf({coach:rolled,progress,now:time.t,judged:{...judgeOf(coach,progress,time.t),times:[]}}).today.redrawAt,retryAt(time.t,time.t+HOUR),'첫 실패 — 한 시간 뒤 예약');
  mono+=HOUR; // 한 시간이 지나 예약이 울렸다 — 그사이 기기 시계를 30분 되돌려 기기 시각은 30분 뒤다
  assert.equal(planOf({coach:rolled,progress,now:time.t+30*MIN,judged:{...judgeOf(coach,progress,time.t+30*MIN),times:[]}}).today.redrawAt,nextDayStart(time.t+30*MIN),'울린 예약은 한 번으로 적고 또 걸지 않는다');
 }finally{
  performance.now=realMono;
 }
 // 다른 홈 코치(판을 다시 연 코치)는 제 첫 실패부터 센다
 const other={...down};
 assert.equal(planOf({coach:other,progress,now:time.t+4*HOUR,judged:{...judgeOf(coach,progress,time.t+4*HOUR),times:[]}}).today.redrawAt,retryAt(time.t+4*HOUR,time.t+5*HOUR),'새 코치는 제 첫 실패의 한 시간 뒤에 다시 그린다');
 coach.dispose();
});

/* ── 4-6e-1 복습 칸의 게임(단계4_계획 §25-1 · §25-2) ── */

// 변형 시험(qa/today-mutants.mjs)은 게임 목록의 깬 사본을 SYNK_HOME_GAMES_MODULE로도 넘긴다(홈 사본이 같은 사본을 부른다).
const HG=await import(process.env.SYNK_HOME_GAMES_MODULE?pathToFileURL(process.env.SYNK_HOME_GAMES_MODULE).href:'../world-home-games.mjs');
const {songItems}=await import('../../korean-rhythm/atlas-next-play.mjs');
const {practiceStarts}=await import('../../subway-rush/journeys.mjs');
const {decisionMeta}=await import('../../subway-rush/learning.mjs');
const {startLevel}=await import('../../subway-rush/level.mjs');
const {RACING_CANDIDATES,racingItem}=await import('../../korean-racing/personalization.js');
const {worldPosition}=await import('../world-position-kit.mjs');
// 그 학생의 짧은 연습 풀(셸 practiceFor와 같은 TOPIK I 몫) — 빈칸 베기 · 공개 TOPIK 은행.
const POOL=[...worldPosition.practice.pool,...BANK].filter(item=>!/^ko2\./.test(item.skillId));
// TOPIK II 학생의 짧은 연습 풀(셸 practiceFor의 topik2 — TOPIK II 문항이 있는 영역은 TOPIK II 문항, 없는 영역은 TOPIK I 문항).
const examOf=item=>(/^ko2./.test(item.skillId)?'topik2':'topik1');
const TWO=new Set([...worldPosition.practice.pool,...BANK].filter(item=>examOf(item)==='topik2').map(item=>item.modality));
const POOL2=[...worldPosition.practice.pool,...BANK].filter(item=>(TWO.has(item.modality)?examOf(item)==='topik2':examOf(item)==='topik1'));
const RUNNER_ONLY='korean-runner.listening-check.check-middle-left.v1'; // 단위 S340 · w0609 — w0609는 짧은 연습 · 생활에 없다(S340은 공개 TOPIK 은행에 있다)
// 소리가 드는 문항(게임 문항)은 전달을 마친 뒤 답한다 — 전달이 없으면 접기가 그 답을 쓰지 않는다.
async function heard(coach,itemKey,correct=true){const pid=coach.present({itemKey});coach.delivery(pid,{audio:'completed'});await coach.answer(pid,{correct,assessable:true}).stored;}
const storageOf=(values={})=>({getItem:key=>Object.hasOwn(values,key)?values[key]:null});
// 게임 목록을 직접 볼 때는 이 시험의 사본(HG)으로 짓는다 — 저장한 환승 난도는 넘긴 저장소에서 읽는다. 홈 계획 장면(gamePlan)은 셸과 같은 길로
// 돈다 — 게임 목록을 넣지 않고 홈이 homeGames를 스스로 부르며, 시험은 저장한 환승 난도를 읽을 저장소만 넘긴다(변형 시험의 게임 목록 사본은 홈
// 사본의 import가 가리킨다).
const gamesOf=({progress,settings={},openGames=null,storage=storageOf()})=>HG.homeGames({progress:progress.exportSnapshot(),settings,now:T0,openGames,storage});
// say는 셸(world-atlas-next.mjs homePlanner.say)과 같은 꼴이다 — 둘째 인자(단위 → 이름)가 오면 그것을 먼저 쓰고, 없으면 셸 이름표(능력 이름)다.
const shellSay=(lang='ko')=>(why,names)=>atlas.renderReason(why,{lang,label:id=>(typeof names==='function'?names(id):null)??null});
function gamePlan({coach,progress,now,settings={},pool=[],openGames=null,judged,storage,lang='ko'}){
 return createWorldTodayPlan({coach,progress,judged:judged===undefined?judgeOf(coach,progress,now):judged,settings,now,pool,opened:new Set(),lang,openGames,
  say:shellSay(lang),labels:id=>id,gameStorage:storage??storageOf()});
}
const gameActs=plan=>plan.candidates.filter(candidate=>candidate.route==='game');
const againRow=plan=>plan.today.items.find(row=>row.kind==='again')??null;

test('바람길에만 있는 단위가 돌아온 날 — 복습 줄이 바람길이고 이유는 unit.due다 · 목표를 싣지 않는다 · 오늘 공부 칸에는 게임 줄이 없다(§25-1)',async()=>{
 const {coach,time}=await homeCoach({start:T0-3*DAY,words:true});
 await heard(coach,RUNNER_ONLY);
 time.at(T0);
 const progress=progressOf({completed:ORDER});
 // S340이 든 짧은 연습 문항을 뺀 풀 — 돌아온 단위 둘을 모두 바람길이 맡는다.
 const pool=POOL.filter(item=>!coach.itemUnits(item.itemKey).some(r=>r.unit==='ko.grammar.S340'));
 const plan=gamePlan({coach,progress,now:time.t,pool});
 const row=againRow(plan);
 assert.equal(row?.activityId,'world.play.runner');
 assert.equal(row.why.code,'unit.due');
 assert.equal(row.open.gameId,'runner','단추는 셸의 짧은 이름으로 연다');
 assert.deepEqual(kinds(plan),['again'],'다음 레슨 · 숙제가 없는 날 오늘 공부 칸에 자유 게임 줄이 없다');
 const acts=todayActivities({snapshot:progress.exportSnapshot(),settings:{},now:time.t,pool:POOL,dueUnits:new Set(coach.due().map(r=>r.unit)),itemUnits:key=>coach.itemUnits(key),engine:true,labels:id=>id,games:gamesOf({progress})});
 const runner=acts.find(act=>act.plan.id==='world.play.runner');
 assert.ok(acts.some(act=>act.open.route==='practice'),'풀 전체면 S340은 짧은 연습이 맡는다');
 assert.equal(runner.kind,'again');
 assert.equal(runner.plan.facts.goals,undefined,'목표를 넘기지 않는다');
 assert.deepEqual(runner.plan.candidates,[{itemKey:RUNNER_ONLY}],'S340은 짧은 연습 풀이 맡고 w0609만 바람길이 맡는다 — 문항 하나');
 assert.ok(!acts.some(act=>act.kind==='new'&&act.open.route==='game'),'자유 게임은 오늘 공부 칸에 넘기지 않는다');
 coach.dispose();
});

test('게임 줄의 이유는 그 줄이 맡은 단위로만 짓는다 — TOPIK II 3분: 짧은 연습이 시간으로 잠긴 날 바람길 줄은 짧은 연습 몫 S340(「-은 다음에」)이 아니라 맡은 w0609를 말한다(설계 주인 11-23 GB2 결정)',async()=>{
 const {coach,time}=await homeCoach({start:T0-3*DAY,words:true});
 await heard(coach,RUNNER_ONLY);
 time.at(T0);
 const progress=progressOf({completed:ORDER});
 const S340=coach.itemUnits(RUNNER_ONLY).find(row=>row.unit==='ko.grammar.S340');
 const W0609=coach.itemUnits(RUNNER_ONLY).find(row=>row.unit==='ko.word.w0609');
 assert.equal(S340.label,'-은 다음에');
 assert.ok(W0609.label,'w0609에는 보일 이름이 있다');
 const settings={minutes:3,reasons:['exam'],primaryReason:'exam',examType:'topik2'};
 const plan=gamePlan({coach,progress,now:time.t,pool:POOL2,settings});
 const acts=todayActivities({snapshot:progress.exportSnapshot(),settings,now:time.t,pool:POOL2,dueUnits:new Set(coach.due().map(r=>r.unit)),itemUnits:key=>coach.itemUnits(key),engine:true,labels:id=>id,games:gamesOf({progress,settings})});
 const practice=acts.filter(act=>act.open.route==='practice'&&act.role!=='homework');
 assert.ok(POOL2.some(item=>item.skillId==='ko2.listening.main'&&coach.itemUnits(item.itemKey).some(r=>r.unit==='ko.grammar.S340')),'TOPIK II 풀에 S340이 든 듣기 문항이 있다');
 assert.ok(practice.length&&practice.every(act=>act.blocked==='time.limit'),'S340을 맡은 짧은 연습(듣기 4분)은 3분 설정에서 잠긴다');
 const runner=acts.find(act=>act.plan.id==='world.play.runner');
 assert.deepEqual(runner.plan.candidates,[{itemKey:RUNNER_ONLY}],'w0609만 실은 바람길 문항이 없어 S340을 함께 실은 문항을 낸다(문항 고르기는 그대로)');
 assert.deepEqual(runner.assigned.map(row=>row.unit),['ko.word.w0609'],'바람길이 맡은 단위는 w0609뿐이다');
 // 두뇌의 이유는 S340을 가리킨다(두뇌는 문항의 모든 단위로 짓는다) — 줄은 그것을 쓰지 않는다.
 const brain=coach.plan([runner.plan],{lang:'ko'})[0];
 assert.equal(brain.why.slots.unit,'ko.grammar.S340','이 장면의 두뇌 이유는 짧은 연습 몫이다(옛 코드는 이것을 그대로 보였다)');
 const row=againRow(plan);
 assert.equal(row?.activityId,'world.play.runner');
 assert.equal(row.why.code,'unit.due');
 assert.equal(row.why.slots.unit,'ko.word.w0609');
 assert.equal(row.why.slots.days,3);
 assert.ok(!row.why.text.includes('-은 다음에'),row.why.text);
 assert.ok(row.why.text.includes(`「${W0609.label}」`),row.why.text);
 assert.equal(row.why.text,atlas.renderReason({code:'unit.due',slots:{unit:'ko.word.w0609',days:3}},{lang:'ko',label:()=>W0609.label}));
 // 다른 화면 언어도 맡은 단위로 짓는다.
 for(const lang of ['en','mn']){
  const other=againRow(gamePlan({coach,progress,now:time.t,pool:POOL2,settings,lang}));
  assert.equal(other.why.slots.unit,'ko.word.w0609');
  assert.ok(other.why.text.includes(W0609.label)&&!other.why.text.includes('-은 다음에'),other.why.text);
 }
 coach.dispose();
});

test('게임 줄 — 맡은 단위에 보일 이름이 없으면 단위 이름 없는 줄이고 다른 활동 몫의 이름을 빌리지 않는다 · 놓친 적이 있으면 unit.shaky · 두뇌의 이유가 맡은 단위면 그대로(GB2 결정 2)',async()=>{
 const runnerOpen={id:'world.play.runner',route:'game',gameId:'runner',label:'바람길',minutes:3,audioRequired:true};
 const acts=todayActivities({pool:[{itemKey:'pp',skillId:'topik1.reading.x'}],dueUnits:new Set(['P','W']),
  itemUnits:key=>(key==='pp'?[{unit:'P',label:'짧은 연습 몫'}]:key==='g'?[{unit:'P',label:'짧은 연습 몫'},{unit:'W',label:null}]:[]),engine:true,
  games:[{id:'world.play.runner',gameId:'runner',open:runnerOpen,items:[{itemKey:'g'}]}]});
 const runner=acts.find(act=>act.plan.id==='world.play.runner');
 assert.deepEqual(runner.assigned,[{unit:'W',label:null,ready:true}]);
 const due=new Map([['W',{unit:'W',days:2,lapses:0,sittings:1}],['P',{unit:'P',days:2,lapses:0,sittings:1}]]);
 const borrowed={id:'world.play.runner',locked:false,fact:-1,tier:1,none:false,why:{code:'unit.due',slots:{unit:'P',days:2},line:'「짧은 연습 몫」 본 지 2일 됐어요.'}};
 const say=shellSay('ko');
 const nameless=todayRows({entries:[borrowed],activities:[runner],say,due,lang:'ko'}).rows[0];
 assert.equal(nameless.why.code,'unit.due');
 assert.equal(nameless.why.slots.unit,'W');
 assert.ok(!nameless.why.text.includes('짧은 연습 몫'),nameless.why.text);
 assert.equal(nameless.why.text,'게임에서 만난 말이 돌아왔어요. 잊기 전에 한 번 더 만나요.');
 assert.ok(!todayRows({entries:[borrowed],activities:[runner],say,due,lang:'en'}).rows[0].why.text.includes('짧은'));
 // 이름이 있고 놓친 적이 있으면 unit.shaky
 const named={...runner,assigned:[{unit:'W',label:'왼쪽'}]};
 const shaky=todayRows({entries:[borrowed],activities:[named],say,due:new Map([['W',{unit:'W',days:2,lapses:1,sittings:3}]]),lang:'ko'}).rows[0];
 assert.equal(shaky.why.code,'unit.shaky');
 assert.deepEqual(shaky.why.slots,{unit:'W',misses:1,reviews:3,days:2});
 assert.ok(shaky.why.text.includes('「왼쪽」'),shaky.why.text);
 // 두뇌의 이유가 맡은 단위를 가리키면 두뇌의 문장 그대로
 const own={...borrowed,why:{code:'unit.due',slots:{unit:'W',days:2},line:'두뇌의 문장'}};
 assert.equal(todayRows({entries:[own],activities:[named],say,due,lang:'ko'}).rows[0].why.text,'두뇌의 문장');
});

// 게임 줄의 말은 그 게임이 오늘 낼 수 있는 문항에서 맡은 단위로만 짓는다. 막힌 문항(둘째 걸음)에서 맡은 단위는 오늘 그 게임에 나오지 않는데,
// 두뇌의 이유가 다른 활동 몫을 가리켜 버려진 날 그 단위의 이름을 줄의 말로 골랐다(5-3 ② j 검수 N265).
test('게임 줄 — 두뇌의 이유를 버린 뒤에는 낼 수 있는 문항에서 맡은 단위로만 말한다 · 막힌 문항에서 맡은 이름 있는 단위를 고르지 않는다(j 검수 N265)',()=>{
 const runnerOpen={id:'world.play.runner',route:'game',gameId:'runner',label:'바람길',minutes:3,audioRequired:true};
 const units={pp:[{unit:'A',label:'짧은 연습 몫'}],g1:[{unit:'A',label:'짧은 연습 몫'},{unit:'B',label:null}],g2:[{unit:'C',label:'막힌 말'}]};
 const acts=todayActivities({pool:[{itemKey:'pp',skillId:'topik1.reading.x'}],dueUnits:new Set(['A','B','C']),itemUnits:key=>units[key]??[],engine:true,
  servable:keys=>new Map(keys.map(key=>[key,key!=='g2'])),
  games:[{id:'world.play.runner',gameId:'runner',open:runnerOpen,items:[{itemKey:'g1'},{itemKey:'g2'}]}]});
 const runner=acts.find(act=>act.plan.id==='world.play.runner');
 assert.deepEqual(runner.plan.candidates,[{itemKey:'g1'},{itemKey:'g2'}],'장면의 전제 — 낼 수 있는 g1이 B를, 막힌 g2가 C를 맡는다');
 assert.deepEqual(runner.assigned.map(row=>row.unit),['B','C']);
 assert.deepEqual(runner.assigned.map(row=>row.ready),[true,false],'맡은 단위는 낼 수 있는 문항에서 맡았는지를 든다');
 const due=new Map(['A','B','C'].map(unit=>[unit,{unit,days:2,lapses:0,sittings:1}]));
 const borrowed={id:'world.play.runner',locked:false,fact:-1,tier:1,none:false,why:{code:'unit.due',slots:{unit:'A',days:2},line:'「짧은 연습 몫」 본 지 2일 됐어요.'}};
 for(const lang of ['ko','en','mn']){
  const row=todayRows({entries:[borrowed],activities:[runner],say:shellSay(lang),due,lang}).rows[0];
  assert.equal(row.why.slots.unit,'B',`${lang} — 줄의 말은 낼 수 있는 g1이 맡은 B다`);
  assert.ok(!row.why.text.includes('막힌 말')&&!row.why.text.includes('짧은 연습 몫'),row.why.text);
 }
 assert.equal(todayRows({entries:[borrowed],activities:[runner],say:shellSay('ko'),due,lang:'ko'}).rows[0].why.text,'게임에서 만난 말이 돌아왔어요. 잊기 전에 한 번 더 만나요.');
 // 낼 수 있는지 모르면(servable 없음) 모든 문항이 첫 걸음이다 — 지금처럼 이름 있는 단위를 말한다
 const unknown=todayActivities({pool:[{itemKey:'pp',skillId:'topik1.reading.x'}],dueUnits:new Set(['A','B','C']),itemUnits:key=>units[key]??[],engine:true,
  games:[{id:'world.play.runner',gameId:'runner',open:runnerOpen,items:[{itemKey:'g1'},{itemKey:'g2'}]}]}).find(act=>act.plan.id==='world.play.runner');
 assert.deepEqual(unknown.assigned.map(row=>row.ready),[true,true]);
 assert.ok(todayRows({entries:[borrowed],activities:[unknown],say:shellSay('ko'),due,lang:'ko'}).rows[0].why.text.includes('「막힌 말」'),'낼 수 있는지 모르는 날은 맡은 단위 모두가 후보다');
});

test('같은 단위가 짧은 연습 풀에도 있으면 복습 줄은 짧은 연습이고 게임 활동은 넘기지 않는다 · 생활 복습이 실은 단위도 게임이 맡지 않는다(§25-1 단위 맡기)',async()=>{
 const {coach,time}=await homeCoach({start:T0-3*DAY,words:true});
 await heard(coach,'korean-runner.listening-check.check-star-middle.v1'); // 단위 G211 — 공개 TOPIK 은행에 있다
 time.at(T0);
 const plan=gamePlan({coach,progress:progressOf({completed:ORDER}),now:time.t,pool:POOL});
 assert.equal(againRow(plan)?.route,'practice');
 assert.deepEqual(gameActs(plan),[],'바람길 활동은 넘기지 않는다');
 // 생활 복습이 실은 단위(w0609 — 그날 생활 복습 문항 「길 · 적용」 돌기의 새 상황 문항)와 짧은 연습 풀의 단위(S340)만 돌아온 날 — 바람길
 // 「가운데 · 왼쪽」(S340 · w0609)이 맡을 단위가 없다.
 const second=await homeCoach({start:T0-3*DAY,words:true});
 await answer(second.coach,'life.directions-apply-turn-transfer',true); // 단위 w0609 · ko.life.directions-right
 await heard(second.coach,RUNNER_ONLY);
 second.time.at(T0);
 const progress=progressOf({completed:ORDER,reviews:[reviewOf('directions-apply',1,{streak:1,lastAt:T0-3*DAY,dueAt:T0})]});
 const life=gamePlan({coach:second.coach,progress,now:second.time.t,pool:POOL});
 assert.ok(life.candidates.some(candidate=>candidate.id===LIFE_REVIEW_ID),'그날 생활 복습이 선다');
 assert.deepEqual(gameActs(life),[],'생활 복습이 실은 단위 · 짧은 연습 풀의 단위는 게임 후보가 아니다');
 assert.notEqual(againRow(life)?.route,'game');
 coach.dispose();second.coach.dispose();
});

test('생활 하나 · 게임 하나(서로 다른 단위)면 생활 복습, 짧은 연습 하나 · 게임 하나면 짧은 연습이 복습 줄이다 · 생활 단위 둘과 바람길 단위 하나도 생활 복습이다(§25-1 · 25-0의 잰 장면)',async()=>{
 // 생활 하나 + 바람길 하나
 const a=await homeCoach({start:T0-3*DAY,words:true});
 await answer(a.coach,mainKeys('greetings-expressions')[0],true);
 await heard(a.coach,RUNNER_ONLY);
 a.time.at(T0);
 const oneLife=gamePlan({coach:a.coach,progress:progressOf({completed:ORDER,reviews:[reviewOf('greetings-expressions',0,{streak:1,lastAt:T0-3*DAY,dueAt:T0})]}),now:a.time.t,pool:[]});
 assert.ok(gameActs(oneLife).some(act=>act.id==='world.play.runner'),'게임 활동도 넘어간다');
 assert.equal(againRow(oneLife)?.activityId,LIFE_REVIEW_ID);
 // 생활 둘 + 바람길 하나(바람길 문항은 단위 둘 — 할 것의 수로는 겨루지 않는다)
 const b=await homeCoach({start:T0-3*DAY,words:true});
 for(const key of mainKeys('greetings-expressions').slice(0,2))await heard(b.coach,key);
 await heard(b.coach,RUNNER_ONLY);
 b.time.at(T0);
 const twoLife=gamePlan({coach:b.coach,progress:progressOf({completed:ORDER,reviews:[0,1].map(i=>reviewOf('greetings-expressions',i,{streak:1,lastAt:T0-3*DAY,dueAt:T0}))}),now:b.time.t,pool:[]});
 assert.equal(againRow(twoLife)?.activityId,LIFE_REVIEW_ID);
 // 짧은 연습 하나 + 바람길 하나
 const c=await homeCoach({start:T0-3*DAY,words:true});
 const one=BANK.find(item=>item.skillId.includes('.reading.')&&c.coach.itemUnits(item.itemKey).length===1);
 await answer(c.coach,one.itemKey,true);
 await heard(c.coach,RUNNER_ONLY);
 c.time.at(T0);
 const pool=BANK.filter(item=>item.skillId===one.skillId);
 const practice=gamePlan({coach:c.coach,progress:progressOf({completed:ORDER}),now:c.time.t,pool});
 assert.ok(gameActs(practice).some(act=>act.id==='world.play.runner'));
 assert.equal(againRow(practice)?.route,'practice');
 for(const x of [a,b,c])x.coach.dispose();
});

test('게임이 맡은 단위가 더 많아도 같은 층이면 뒤로 간다 — 바람길 단위 셋과 생활 하나는 생활 복습, 빈칸 베기 한 문항(단위 둘)과 환승 출구 둘은 짧은 연습(실제 은행)',async()=>{
 const a=await homeCoach({start:T0-3*DAY,words:true});
 await answer(a.coach,mainKeys('greetings-expressions')[0],true);
 for(const key of [RUNNER_ONLY,'korean-runner.listening-check.check-left-run.v1'])await heard(a.coach,key); // S340 · w0609 · w1199
 a.time.at(T0);
 const plan=gamePlan({coach:a.coach,progress:progressOf({completed:ORDER,reviews:[reviewOf('greetings-expressions',0,{streak:1,lastAt:T0-3*DAY,dueAt:T0})]}),now:a.time.t,pool:[]});
 const runner=todayActivities({snapshot:{},settings:{},pool:[],dueUnits:new Set(a.coach.due().map(r=>r.unit)),itemUnits:key=>a.coach.itemUnits(key),engine:true,games:gamesOf({progress:progressOf()})}).find(act=>act.plan.id==='world.play.runner');
 assert.equal(runner.plan.candidates.length,2,'단위 셋을 문항 둘이 덮는다');
 assert.equal(againRow(plan)?.activityId,LIFE_REVIEW_ID,'할 것의 수가 많은 게임이 생활 복습을 앞지르지 않는다');
 // 빈칸 베기 v03(단위 둘)과 환승 출구 문항 둘(짧은 연습 풀에 없는 단위)
 const b=await homeCoach({start:T0-3*DAY,words:true});
 const poolUnits=new Set(POOL.flatMap(item=>b.coach.itemUnits(item.itemKey).map(r=>r.unit)));
 const exits=HG.SUBWAY_ITEMS.basic.filter(item=>/\.exit\.\d\.v1$/.test(item.itemKey)&&b.coach.itemUnits(item.itemKey).every(r=>!poolUnits.has(r.unit))).slice(0,2);
 assert.equal(exits.length,2,'짧은 연습 풀에 없는 단위의 출구 문항 둘');
 assert.equal(b.coach.itemUnits('blank-slice.v03.v1').length,2);
 for(const key of ['blank-slice.v03.v1',...exits.map(item=>item.itemKey)])await heard(b.coach,key);
 b.time.at(T0);
 const progress=progressOf({completed:['greetings-expressions']});
 const rush=gamePlan({coach:b.coach,progress,now:b.time.t,pool:POOL});
 const subway=gameActs(rush).find(act=>act.id==='world.play.subway');
 assert.ok(subway,'환승 활동이 넘어간다');
 assert.equal(againRow(rush)?.route,'practice','짧은 연습이 복습 줄');
 a.coach.dispose();b.coach.dispose();
});

test('생활 은행에 있으나 그날 생활 복습이 싣지 않은 단위는 게임 후보다 — 학생이 아직 그 레슨을 하지 않았으면 게임이 맡는다(§25-1)',async()=>{
 const {coach,time}=await homeCoach({start:T0-3*DAY,words:true});
 await heard(coach,'korean-runner.listening-check.check-not-middle.v1'); // S226 · w0618(생활 은행의 낱말)
 time.at(T0);
 const progress=progressOf();
 const pool=POOL.filter(item=>!coach.itemUnits(item.itemKey).some(r=>r.unit==='ko.grammar.S226'));
 const acts=todayActivities({snapshot:progress.exportSnapshot(),settings:{},now:time.t,pool,dueUnits:new Set(coach.due().map(r=>r.unit)),itemUnits:key=>coach.itemUnits(key),engine:true,labels:id=>id,games:gamesOf({progress})});
 const runner=acts.find(act=>act.plan.id==='world.play.runner');
 assert.ok(runner?.plan.candidates.some(item=>item.itemKey==='korean-runner.listening-check.check-not-middle.v1'),'w0618 · S226을 바람길이 맡는다');
 coach.dispose();
});

test('상한 날에는 게임 줄이 없다 · 소리를 끈 날 게임에만 돌아온 단위가 있으면 조건에 걸린 날이다 · 손님에게 닫힌 게임은 후보가 아니고 그날을 조건에 걸린 날로 만들지 않는다(§25-1)',async()=>{
 const capped=await homeCoach({start:T0-3*DAY,words:true,params:{reviewsPerDay:0}});
 await heard(capped.coach,RUNNER_ONLY);
 capped.time.at(T0);
 const plan=gamePlan({coach:capped.coach,progress:progressOf({completed:ORDER}),now:capped.time.t,pool:[]});
 assert.equal(plan.today.capped,true);
 assert.equal(againRow(plan),null,'상한 날에는 게임 줄이 없다');
 const {coach,time}=await homeCoach({start:T0-3*DAY,words:true});
 await heard(coach,RUNNER_ONLY);
 time.at(T0);
 const progress=progressOf({completed:ORDER});
 const quiet=gamePlan({coach,progress,now:time.t,pool:[],settings:{audio:'off'}});
 assert.equal(quiet.today.items.length,0);
 assert.equal(quiet.status,'unavailable');
 assert.deepEqual(quiet.today.empty,{code:'blocked',text:null},'소리를 끈 날 게임은 빼지 않고 잠근다');
 assert.ok(gameActs(quiet).some(act=>act.id==='world.play.runner'));
 const guest=gamePlan({coach,progress,now:time.t,pool:[],openGames:['hangul']});
 assert.deepEqual(gameActs(guest),[],'손님에게 닫힌 게임은 후보가 아니다');
 assert.equal(guest.status,'empty');
 assert.deepEqual(guest.today.empty,{code:'done',text:null},'닫힌 게임이 그날을 조건에 걸린 날로 만들지 않는다');
 capped.coach.dispose();coach.dispose();
});

test('게임 코치의 복습 제시가 같은 호스트의 오늘 복습 수에 들어 상한에 닿은 날 — 홈은 상한 문장을 두고 복습 줄을 세우지 않으며 다음 레슨 줄은 선다(§25-2)',async()=>{
 stores+=1;let now=T0-3*DAY;const port=atlas.memoryPort(),key=`synk-atlas:world-home-cap-${process.pid}-${stores}`;
 const host=()=>({guest:true,port,key,now:()=>now});
 const params={...atlas.PARAMS,reviewsPerDay:3};
 const race=atlas.createCoach({gameId:'korean-racing',mapData:MAP_DATA,dayOffset:540,params,host:host()});
 const home=atlas.createCoach({gameId:'world-home',mapData:MAP_DATA,dayOffset:540,params,host:host()});
 await Promise.all([race.ready,home.ready]);
 const metas=RACING_CANDIDATES.slice(0,6).map(row=>racingItem(row.item));
 for(const meta of metas){const pid=race.present(meta);if(meta.audioRequired)race.delivery(pid,{audio:'completed'});await race.answer(pid,{correct:true,assessable:true}).stored;}
 now=T0;
 const progress=progressOf({completed:['greetings-expressions']});
 const before=planOf({coach:home,progress,now});
 assert.equal(before.today.capped,false);
 let reviews=0;
 for(let i=0;i<metas.length&&reviews<3;i+=1){
  const pick=race.recommend(metas,{audio:true});
  if(pick.status==='none')break;
  const pid=race.present(pick.selected);
  if(pick.selected.audioRequired)race.delivery(pid,{audio:'completed'});
  await race.answer(pid,{correct:true,assessable:true}).stored;
  if(pick.tier===1)reviews+=1;
 }
 assert.equal(reviews,3,'레이싱이 돌아온 단위 셋을 복습으로 냈다');
 const after=planOf({coach:home,progress,now});
 assert.equal(after.today.capped,true,'게임의 복습 제시가 홈의 오늘 복습 수에 든다');
 assert.equal(after.today.cappedText,'오늘은 여기까지예요. 남은 것은 내일 만나요.');
 assert.deepEqual(kinds(after),['new'],'복습 줄 없이 다음 레슨 줄만');
 race.dispose();home.dispose();
});

test('게임 목록 — 손님에게 닫힌 게임 · 해금 전 환승은 넣지 않는다, 환승은 그 난도에서 게임이 내는 결정만 싣는다(저장한 난도가 목표 급보다 먼저)(§25-1)',()=>{
 const ids=list=>list.map(game=>game.id);
 assert.deepEqual(ids(gamesOf({progress:progressOf()})),['world.play.runner','world.play.rhythm'],'해금 전 환승은 넣지 않는다');
 assert.deepEqual(ids(gamesOf({progress:progressOf(),openGames:['hangul']})),[],'손님에게 닫힌 게임은 잠그지 않고 뺀다');
 const done=progressOf({completed:['greetings-expressions']});
 const subway=(settings,storage)=>gamesOf({progress:done,settings,storage}).find(game=>game.id==='world.play.subway');
 const keys=game=>game.items.map(item=>item.itemKey);
 const upper=subway({targetGrade:3},storageOf());
 assert.ok(keys(upper).some(key=>/\.busy\./.test(key)),'저장한 난도가 없는 목표 3급 학생은 바쁜 아침');
 assert.ok(upper.items.some(item=>item.skillId.startsWith('ko2.')),'ko2 문항을 싣는다');
 const basic=subway({targetGrade:3},storageOf({[HG.SUBWAY_LEVEL_KEY]:'basic'}));
 assert.ok(!basic.items.some(item=>item.skillId.startsWith('ko2.')),'첫 등굣길을 저장한 목표 3급 학생의 후보에는 ko2가 없다');
 assert.equal(basic.items.length,25);
 for(const gone of ['subway-rush.fork.cheongnyangni.jonggak.v1','subway-rush.stop.jonggak.off.left.v1','subway-rush.stop.jonggak.off.right.v1','subway-rush.stop.euljiro3.off.left.v1','subway-rush.stop.euljiro3.off.right.v1'])
  assert.ok(!keys(basic).includes(gone),`첫 등굣길에는 ${gone}가 없다`);
 const busy=subway({},storageOf({[HG.SUBWAY_LEVEL_KEY]:'busy'}));
 assert.equal(busy.items.length,30);
 for(const key of keys(busy)){
  assert.doesNotMatch(key,/^subway-rush\.exit\.\d\.v1$/,'바쁜 아침에는 출구 1~8이 없다');
  assert.doesNotMatch(key,/dongdaemun/,'동대문 갈래와 하차가 없다');
  assert.doesNotMatch(key,/euljiro3\.pass/,'을지로3가 통과가 없다');
 }
 const runner=gamesOf({progress:done}).find(game=>game.id==='world.play.runner');
 assert.equal(runner.items.length,12,'바람길은 듣기 확인 12');
 assert.equal(runner.open.route,'game');
 assert.deepEqual(runner.open.targets,[],'옛 겨눔은 싣지 않는다');
});

test('홈 목록의 표 — 리듬 표는 songItems()의 같은 칸과 깊이 같고 다시 묻기 문항이 없다, 환승 표는 난도마다 practiceStarts(level)의 결정 문항과 깊이 같다(§25-1)',()=>{
 const cells=row=>({itemKey:row.itemKey,familyKey:row.familyKey,skillId:row.skillId,modality:row.modality,audioRequired:row.audioRequired});
 assert.deepEqual(HG.RHYTHM_ITEMS.map(cells),songItems().map(cells));
 assert.ok(!HG.RHYTHM_ITEMS.some(row=>/r$|:recall/.test(row.itemKey)),'다시 묻기 문항이 없다');
 for(const level of ['basic','busy'])
  assert.deepEqual(HG.SUBWAY_ITEMS[level].map(cells),[...practiceStarts(level).values()].map(start=>cells(decisionMeta(start.decision))),level);
});

test('원문 — 짧은 이름과 은행의 짝이 셸 games 표의 주소 폴더와 같고, 환승 난도 규칙 · 열쇠가 subway-rush의 startLevel · app.mjs와 같다 · 새 모듈은 리허설 서버와 공개 묶음의 새 길 목록에 있다',()=>{
 const shell=fs.readFileSync(new URL('../app-shell.mjs',import.meta.url),'utf8');
 const table=shell.slice(shell.indexOf('const games={'),shell.indexOf('\n',shell.indexOf("subway:{get title()",shell.indexOf('const games={'))));
 for(const [short,bank] of Object.entries(HG.GAME_BANK)){
  const at=table.indexOf(`${short}:{`);
  assert.ok(at>=0,`셸 games 표에 ${short}`);
  assert.match(table.slice(at,table.indexOf('}}',at)+2),new RegExp(`['\`]${bank}/`),`${short} → ${bank}`);
 }
 assert.deepEqual([...HG.HOME_GAME_BANKS],Object.values(HG.GAME_BANK).sort());
 const subwayApp=fs.readFileSync(new URL('../../subway-rush/app.mjs',import.meta.url),'utf8');
 assert.ok(subwayApp.includes(`localStorage.getItem('${HG.SUBWAY_LEVEL_KEY}')`)&&subwayApp.includes(`localStorage.setItem('${HG.SUBWAY_LEVEL_KEY}'`),'환승 난도 열쇠가 게임이 읽고 쓰는 열쇠와 같다');
 for(const saved of [null,'basic','busy','이상한 값'])for(const grade of [null,'1','2','3','6','x'])
  assert.equal(HG.subwayLevel({saved,grade}),startLevel({saved,grade}),`${saved} · ${grade}`);
 const server=fs.readFileSync(new URL('../server.mjs',import.meta.url),'utf8');
 const build=fs.readFileSync(new URL('../../../tools/build-world-app-public.mjs',import.meta.url),'utf8');
 assert.ok(server.includes("'/world-home-games.mjs'"),'리허설 서버가 낸다');
 assert.ok(build.includes("'world-home-games.mjs'"),'공개 묶음이 싣는다');
});

test('게임 줄 규칙 — 숙제가 아닌 게임은 맨 앞 층이 1일 때만 줄이고, 잠김 · 사실 · 층이 같으면 목표 수 · 할 것의 수와 상관없이 생활 복습 · 짧은 연습 뒤로 간다(§25-1)',()=>{
 const say=why=>atlas.renderReason(why,{lang:'ko'});
 const act=(kind,id,route,extra={})=>({kind,plan:{id},open:{id,route,label:id,minutes:3,...extra}});
 const life=act('again',LIFE_REVIEW_ID,'review'),practice=act('again','world.practice.topik1.reading.x','practice',{skillId:'topik1.reading.x'}),runner=act('again','world.play.runner','game',{gameId:'runner'}),lesson=act('new','world.life.01.greetings','lesson',{lessonId:'greetings-expressions'});
 const entry=(id,extra)=>({id,locked:false,fact:-1,tier:1,offered:1,idle:false,none:false,capped:false,goals:0,todo:1,why:{code:'unit.due',line:'돌아왔어요.'},...extra});
 const rows=(entries,dayCapped)=>todayRows({entries,activities:[life,practice,runner,lesson],say,dayCapped}).rows.map(row=>[row.kind,row.activityId]);
 assert.deepEqual(rows([entry(runner.plan.id)]),[['again','world.play.runner']],'층 1이면 줄');
 assert.deepEqual(rows([entry(runner.plan.id,{tier:2,why:{code:'unit.new',line:'처음 만나요.'}})]),[],'층 2는 줄이 아니다');
 assert.deepEqual(rows([entry(runner.plan.id,{none:true})]),[],'낼 것이 없으면 줄이 아니다');
 assert.deepEqual(rows([entry(runner.plan.id)],true),[],'상한 날에는 줄이 아니다');
 // 두뇌 차례가 게임 → 생활 복습(할 것 셋 · 목표 하나가 더 많다)이어도 같은 층이면 생활 복습이 앞이다.
 assert.deepEqual(rows([entry(runner.plan.id,{todo:3,goals:1}),entry(LIFE_REVIEW_ID),entry(lesson.plan.id,{tier:2,why:{code:'unit.new',line:'처음 만나요.'}})]),[['again',LIFE_REVIEW_ID],['new',lesson.plan.id]]);
 assert.deepEqual(rows([entry(runner.plan.id,{todo:2}),entry(practice.plan.id)]),[['again',practice.plan.id]]);
 // 층이 다르면 두뇌 차례 그대로 — 게임이 층 1이고 생활 복습이 층 2면 게임이 앞이다. 생활 복습과 짧은 연습 사이의 차례는 그대로다.
 assert.deepEqual(rows([entry(runner.plan.id),entry(LIFE_REVIEW_ID,{tier:2,fact:2,why:{code:'host.bridge',line:'다리.'}})]),[['again','world.play.runner']]);
 assert.deepEqual(todayRows({entries:[entry(practice.plan.id),entry(runner.plan.id),entry(LIFE_REVIEW_ID)],activities:[life,practice,runner],say}).rows.map(row=>row.activityId),[practice.plan.id]);
 // 단위마다 하나 — 돌아온 단위 하나(G211)를 덮는 바람길 문항이 다섯이어도 후보는 하나다.
 const units={a:['G211'],b:['G211'],c:['G211','X'],d:['Y']};
 const game={id:'world.play.runner',gameId:'runner',open:runner.open,items:['a','b','c','d'].map(itemKey=>({itemKey}))};
 const acts=todayActivities({pool:[],dueUnits:new Set(['G211','X']),itemUnits:key=>(units[key]||[]).map(unit=>({unit})),engine:true,games:[game]});
 assert.deepEqual(acts.find(one=>one.plan.id==='world.play.runner').plan.candidates,[{itemKey:'a'},{itemKey:'c'}]);
 // 게임 사이에서도 단위 하나는 한 활동만 — 앞 게임(바람길)이 맡은 W를 뒤 게임(환승)이 다시 세지 않는다. 다른 활동(짧은 연습)이 맡은 P를 함께 실은
 // 문항(p)보다 W만 실은 문항(w)을 먼저 고른다.
 const two={a:['P','W'],w:['W'],s1:['W'],s2:['Z']};
 const runnerRows=['a','w'].map(itemKey=>({itemKey})),subwayRows=['s1','s2'].map(itemKey=>({itemKey}));
 const subwayOpen={id:'world.play.subway',route:'game',gameId:'subway',label:'환승',minutes:3,audioRequired:true};
 const both=todayActivities({pool:[{itemKey:'pp',skillId:'topik1.reading.x'}],dueUnits:new Set(['P','W','Z']),itemUnits:key=>(key==='pp'?['P']:two[key]||[]).map(unit=>({unit})),engine:true,
  games:[{id:'world.play.runner',gameId:'runner',open:runner.open,items:runnerRows},{id:'world.play.subway',gameId:'subway',open:subwayOpen,items:subwayRows}]});
 assert.deepEqual(both.find(one=>one.plan.id==='world.play.runner').plan.candidates,[{itemKey:'w'}],'짧은 연습이 맡은 P를 실은 문항보다 W만 실은 문항');
 assert.deepEqual(both.find(one=>one.plan.id==='world.play.subway').plan.candidates,[{itemKey:'s2'}],'바람길이 맡은 W를 환승이 다시 세지 않는다');
 // 같은 게임이 앞에서 맡은 단위(A)는 다른 활동 몫이 아니다 — A · B를 실은 문항(ab)이 첫 훑기에서 B를 맡고, 짧은 연습 몫 P를 실은 문항(pb)은 고르지 않는다.
 const three={a:['A'],ab:['A','B'],pb:['P','B']};
 const one=todayActivities({pool:[{itemKey:'pp',skillId:'topik1.reading.x'}],dueUnits:new Set(['A','B','P']),itemUnits:key=>(key==='pp'?['P']:three[key]||[]).map(unit=>({unit})),engine:true,
  games:[{id:'world.play.runner',gameId:'runner',open:runner.open,items:['a','pb','ab'].map(itemKey=>({itemKey}))}]});
 assert.deepEqual(one.find(act=>act.plan.id==='world.play.runner').plan.candidates,[{itemKey:'a'},{itemKey:'ab'}],'같은 게임이 맡은 단위를 함께 실은 문항도 첫 훑기에서 고른다');
});

test('홈 은행에 게임 셋이 든다 — 짧은 연습 풀의 은행만으로는 바람길 · 환승이 빠진다, 홈 은행 조각만 받은 코치로도 바람길 복습 줄이 선다(4-6e 첫 묶음 Fable F1)',async()=>{
 const {homeBanksOf}=await import('../world-atlas-next.mjs');
 const {sliceOf}=await import('../../../packages/atlas/tools/map-ship.mjs');
 const banks=homeBanksOf(worldPosition.practice.pool);
 for(const bank of HG.HOME_GAME_BANKS)assert.ok(banks.includes(bank),`홈 은행에 ${bank}`);
 stores+=1;let now=T0-3*DAY;
 const coach=atlas.createCoach({gameId:'world-home',mapData:{index:banks.map(bank=>sliceOf(MAP_DATA.index,bank,WORDS)),units:MAP_DATA.units,words:WORDS},dayOffset:540,
  host:{guest:true,port:atlas.memoryPort(),key:`synk-atlas:world-home-banks-${process.pid}-${stores}`,now:()=>now}});
 await coach.ready;
 await heard(coach,RUNNER_ONLY);
 now=T0;
 const progress=progressOf({completed:ORDER});
 const pool=POOL.filter(item=>!coach.itemUnits(item.itemKey).some(r=>r.unit==='ko.grammar.S340'));
 const plan=gamePlan({coach,progress,now,pool});
 assert.equal(againRow(plan)?.activityId,'world.play.runner','조각만 받은 코치가 바람길 문항의 단위를 안다');
 coach.dispose();
});

test('실제 은행 — 바람길과 환승에 함께 든 돌아온 낱말(왼쪽 w0609)은 앞 게임인 바람길만 센다(4-6e 첫 묶음 GA1 · GB1)',async()=>{
 const {coach,time}=await homeCoach({start:T0-3*DAY,words:true});
 const both=HG.SUBWAY_ITEMS.basic.find(item=>item.itemKey==='subway-rush.stop.cityhall.off.left.v1');
 const dueOf=key=>coach.itemUnits(key).map(r=>r.unit);
 assert.ok(both&&dueOf(both.itemKey).includes('ko.word.w0609'),'환승 시청 왼쪽 하차 문항에 w0609가 든다');
 for(const key of [RUNNER_ONLY,both.itemKey,'subway-rush.exit.3.v1'])await heard(coach,key);
 time.at(T0);
 const progress=progressOf({completed:['greetings-expressions']});
 const acts=todayActivities({snapshot:progress.exportSnapshot(),settings:{},now:time.t,pool:[],dueUnits:new Set(coach.due().map(r=>r.unit)),itemUnits:key=>coach.itemUnits(key),engine:true,labels:id=>id,games:gamesOf({progress})});
 const keys=id=>acts.find(act=>act.plan.id===id)?.plan.candidates.map(item=>item.itemKey)??[];
 assert.ok(keys('world.play.runner').includes(RUNNER_ONLY));
 const subway=keys('world.play.subway');
 assert.ok(subway.some(key=>dueOf(key).some(unit=>dueOf('subway-rush.exit.3.v1').includes(unit))),'출구 3의 단위는 환승이 맡는다');
 // 바람길이 맡은 w0609를 실은 환승 문항(시청 왼쪽 하차 등)은 환승 후보가 아니다 — w0263은 w0609가 없는 문항으로 맡는다.
 assert.deepEqual(subway.filter(key=>dueOf(key).includes('ko.word.w0609')),[],'환승이 바람길 몫 w0609를 다시 세지 않는다');
 assert.ok(!subway.includes(both.itemKey));
 assert.ok(subway.some(key=>dueOf(key).includes('ko.word.w0263')),'w0263은 환승이 다른 문항으로 맡는다');
 coach.dispose();
});

test('태그 없는 TOPIK 문항(표시 이름이 없는 문항 계열)이 돌아온 날 짧은 연습 줄이 이유 아랫줄 없이 서고 홈이 다 한 날로 보이지 않는다 — 영어 · 몽골어 화면도 같다(설계 주인 11-26 (다) · 5-3 ② 다섯째 검수 E1)',async()=>{
 const KEY='topik-items.ti-l-e-007.v1';
 const {coach,time}=await homeCoach({start:T0-3*DAY});
 assert.deepEqual(coach.itemUnits(KEY).map(row=>[row.kind,row.label]),[['family',null]],'장면의 전제 — 단위는 표시 이름이 없는 문항 계열 하나다');
 await heard(coach,KEY,false);
 time.at(T0);
 const progress=progressOf({completed:ORDER});
 for(const lang of ['ko','en','mn']){
  const plan=planOf({coach,progress,now:time.t,pool:POOL,lang});
  assert.deepEqual(plan.today.items.map(row=>[row.kind,row.activityId,row.why.text]),[['again','world.practice.ko.listening.main',null]],`${lang} — 짧은 연습 줄이 선다`);
  assert.equal(plan.status,'ready',`${lang} — 다 한 날이 아니다`);
 }
 coach.dispose();
});
test('짧은 연습의 대표 문항 — 돌아온 단위만 묻는 문항을 먼저 고른다: 하루 새 단위 한도를 다 쓴 날에도 짧은 연습 줄이 선다(5-3 ② 여섯째 검수 GF1)',async()=>{
 const BOTH='topik-items.ti-l-c-006.v1',ONLY='topik-items.ti-l-c-013.v2';
 // 하루 새 단위 한도 0 — 기억이 없는 단위가 든 문항은 오늘 내지 않는다(한도를 다 쓴 날과 같다).
 const {coach,time}=await homeCoach({start:T0-3*DAY,params:{newPerDay:0}});
 assert.deepEqual(coach.itemUnits(BOTH).map(row=>row.unit),['ko.grammar.G402','ko.grammar.G311'],'장면의 전제 — 앞 문항은 새 단위 G402도 싣는다');
 assert.deepEqual(coach.itemUnits(ONLY).map(row=>row.unit),['ko.grammar.G311']);
 await heard(coach,ONLY,false); // G311이 기억에 든다(놓침 — 곧 돌아온다)
 time.at(T0);
 assert.ok(coach.due().some(row=>row.unit==='ko.grammar.G311'),'장면의 전제 — G311이 돌아왔다');
 const progress=progressOf({completed:ORDER});
 // 두 문항만 든 풀 — 새 단위가 든 문항이 앞이다. 풀 차례로만 고르면 그 문항이 G311의 대표가 되어 한도에 걸리고 줄이 사라진다.
 const pool=POOL.filter(item=>[BOTH,ONLY].includes(item.itemKey)).sort((a,b)=>(a.itemKey===BOTH?-1:b.itemKey===BOTH?1:0));
 assert.deepEqual(pool.map(item=>item.itemKey),[BOTH,ONLY],'장면의 전제 — 두 문항이 풀에 있다');
 const plan=planOf({coach,progress,now:time.t,pool});
 const row=plan.today.items.find(item=>String(item.activityId).startsWith('world.practice.'));
 assert.ok(row,'짧은 연습 줄이 선다');
 assert.equal(row.kind,'again');
 coach.dispose();
});
test('짧은 연습의 대표 문항 — 둘째 훑기는 기억이 없는 단위가 적은 문항부터 고른다: 하루 새 단위 한도에 하나만 남은 날, 새 단위가 둘 든 문항이 풀 앞에 있어도 짧은 연습 줄이 선다(5-3 ② 일곱째 검수 GG1)',async()=>{
 const TWO_NEW='topik-items.ti-l-c-034.v1',ONE_NEW='topik-items.ti-l-c-033.v1',SOLO='topik-items.ti-l-b-002.v1';
 // 하루 새 단위 한도 1 — 새 단위가 둘 든 문항은 오늘 내지 않고 하나 든 문항은 낸다(한도에 하나만 남은 날과 같다).
 const {coach,time}=await homeCoach({start:T0-3*DAY,params:{newPerDay:1}});
 assert.deepEqual(coach.itemUnits(TWO_NEW).map(row=>row.unit),['ko.grammar.G306','ko.word.w0279','ko.word.w0187'],'장면의 전제 — 앞 문항은 새 단위 둘을 함께 싣는다');
 assert.deepEqual(coach.itemUnits(ONE_NEW).map(row=>row.unit),['ko.grammar.G306','ko.word.w0357']);
 assert.deepEqual(coach.itemUnits(SOLO).map(row=>row.unit),['ko.grammar.G306']);
 await heard(coach,SOLO,false); // G306이 기억에 든다(놓침 — 곧 돌아온다). 두 문항의 다른 단위는 기억에 없다
 time.at(T0);
 assert.ok(coach.due().some(row=>row.unit==='ko.grammar.G306'),'장면의 전제 — G306이 돌아왔다');
 const progress=progressOf({completed:ORDER});
 // 두 문항만 든 풀 — 새 단위가 둘 든 문항이 앞이다. 풀 차례로 고르면 그 문항이 G306의 대표가 되어 한도에 걸리고 줄이 사라진다.
 const pool=[TWO_NEW,ONE_NEW].map(key=>POOL.find(item=>item.itemKey===key));
 assert.ok(pool.every(Boolean)&&pool[0].skillId===pool[1].skillId,'장면의 전제 — 두 문항이 같은 항목으로 풀에 있다');
 const plan=planOf({coach,progress,now:time.t,pool});
 const row=plan.today.items.find(item=>String(item.activityId).startsWith('world.practice.'));
 assert.ok(row,'짧은 연습 줄이 선다');
 assert.equal(row.kind,'again');
 coach.dispose();
});
test('짧은 연습의 대표 문항 — 두뇌가 지금 낼 수 있는 문항부터 고른다: 오늘 이미 내고 건너뛴 단위는 하루 새 단위 한도에 다시 세지 않아, 기억이 없는 단위가 더 많은 문항도 대표가 된다(5-3 ② 여덟째 검수 GC4)',async()=>{
 const TWO_NEW='topik-items.ti-l-c-034.v1',ONE_NEW='topik-items.ti-l-c-033.v1',SOLO='topik-items.ti-l-b-002.v1';
 // 하루 새 단위 한도 1 — 오늘 TWO_NEW를 내고 건너뛰어 그 새 단위 둘(w0279 · w0187)을 이미 냈다. ONE_NEW의 w0357은 오늘 처음이라 한도에 걸린다.
 const {coach,time}=await homeCoach({start:T0-3*DAY,params:{newPerDay:1}});
 await heard(coach,SOLO,false); // G306이 기억에 든다(놓침 — 곧 돌아온다)
 time.at(T0);
 coach.present({itemKey:TWO_NEW}); // 오늘 내고 답하지 않았다(건너뜀)
 assert.ok(coach.due().some(row=>row.unit==='ko.grammar.G306'),'장면의 전제 — G306이 돌아왔다');
 const known=new Set(coach.summary().units.map(row=>row.unit));
 assert.ok(!known.has('ko.word.w0279')&&!known.has('ko.word.w0357'),'장면의 전제 — 두 문항의 새 단위는 기억에 없다');
 // 판을 짓기 전에 두 문항의 낼 수 있음이 갈렸는지 본다 — 오늘 낸 TWO_NEW는 내고, 오늘 처음인 w0357이 든 ONE_NEW만 한도에 막힌다. 제시가 남지
 // 않았으면 ONE_NEW로도 줄이 섰다(5-3 ② m 검수 GPT GB3).
 const can=new Map(coach.plan([TWO_NEW,ONE_NEW].map(id=>({id,candidates:[{itemKey:id}],facts:{}}))).map(entry=>[entry.id,entry.none!==true]));
 assert.deepEqual([can.get(TWO_NEW),can.get(ONE_NEW)],[true,false],'장면의 전제 — TWO_NEW만 오늘 낼 수 있다');
 // 기억 수로는 ONE_NEW(새 단위 하나)가 앞이다 — 그 문항을 대표로 넘기면 두뇌가 한도로 막아 줄이 사라졌다
 const pool=[ONE_NEW,TWO_NEW].map(key=>POOL.find(item=>item.itemKey===key));
 const asked=[];
 const watching={...coach,plan(entries,...rest){if(Array.isArray(entries))for(const entry of entries)if(String(entry?.id).startsWith('world.practice.'))asked.push((entry.candidates??[]).map(item=>item?.itemKey));return coach.plan(entries,...rest);}};
 const plan=planOf({coach:watching,progress:progressOf({completed:ORDER}),now:time.t,pool});
 const row=plan.today.items.find(item=>String(item.activityId).startsWith('world.practice.'));
 assert.ok(row,'짧은 연습 줄이 선다');
 assert.equal(row.kind,'again');
 assert.deepEqual(asked.at(-1),[TWO_NEW],'대표는 오늘 낼 수 있는 TWO_NEW다');
 coach.dispose();
});
test('게임 줄의 대표 문항 — 두뇌가 지금 낼 수 있는 문항부터 고른다: 하루 새 단위 한도를 채운 날 막힌 문항이 앞에 있어도 낼 수 있는 문항이 돌아온 단위를 맡는다(GC4와 같은 종류 — 아홉째 검수 준비의 같은 종류 훑기)',()=>{
 const units={I1:['U','N'],I2:['U','K'],I9:['Z']};
 const itemUnits=key=>(units[key]??[]).map(unit=>({unit,label:unit}));
 const game={id:'world.play.subway',gameId:'subway',open:{id:'world.play.subway',label:'환승',route:'game',gameId:'subway',minutes:3,audioRequired:false,targets:[]},items:[{itemKey:'I1'},{itemKey:'I9'},{itemKey:'I2'}]};
 const asked=[];
 const servable=keys=>(asked.push(keys),new Map(keys.map(key=>[key,key!=='I1'])));
 const gameRow=can=>todayActivities({engine:true,settings:{},pool:[],dueUnits:new Set(['U']),itemUnits,servable:can,games:[game]}).find(act=>act.plan.id==='world.play.subway');
 assert.deepEqual(gameRow(servable).plan.candidates,[{itemKey:'I2'}],'막힌 I1 대신 낼 수 있는 I2가 돌아온 단위 U를 맡는다');
 assert.deepEqual(asked.filter(keys=>keys.length),[['I1','I2']],'게임은 돌아온 단위가 든 문항만 한 번에 묻는다(빈 짧은 연습 풀의 빈 물음은 계획을 부르지 않는다)');
 assert.deepEqual(gameRow(null).plan.candidates,[{itemKey:'I1'}],'낼 수 있는지 모르면 전과 같이 문항 차례다');
});

test('짧은 연습은 오늘 낼 수 있는 문항이 있을 때만 단위를 쥔다 — 그 단위의 짧은 연습 문항이 모두 막힌 날에는 같은 단위를 실은 낼 수 있는 게임 문항이 맡고, 낼 수 있는지 모르면 전과 같이 짧은 연습이 쥔다(아홉째 검수 준비 P2 · 설계 주인 11-30)',()=>{
 const units={P1:['U'],P2:['U','V'],G1:['U']};
 const itemUnits=key=>(units[key]??[]).map(unit=>({unit,label:unit}));
 const pool=[{itemKey:'P1',skillId:'ko.reading.x'},{itemKey:'P2',skillId:'ko.reading.x'}];
 const game={id:'world.play.subway',gameId:'subway',open:{id:'world.play.subway',label:'환승',route:'game',gameId:'subway',minutes:3,audioRequired:false,targets:[]},items:[{itemKey:'G1'}]};
 const gameRow=servable=>todayActivities({engine:true,settings:{},pool,dueUnits:new Set(['U']),itemUnits,servable,games:[game]}).find(act=>act.plan.id==='world.play.subway');
 const blocked=keys=>new Map(keys.map(key=>[key,!key.startsWith('P')])); // 짧은 연습 문항은 모두 막혔고(하루 새 단위 한도) 게임 문항은 낼 수 있다
 assert.deepEqual(gameRow(blocked)?.plan.candidates,[{itemKey:'G1'}],'짧은 연습이 낼 수 없는 단위 U는 게임이 맡는다');
 assert.equal(gameRow(keys=>new Map(keys.map(key=>[key,true]))),undefined,'짧은 연습이 낼 수 있으면 U는 짧은 연습이 쥔다');
 assert.equal(gameRow(null),undefined,'낼 수 있는지 모르면 전과 같이 짧은 연습이 쥔다');
});

// 두뇌에 낼 수 있는지 묻지 못한 날의 코치 — 문항마다 후보 하나인 계획(servableItems)만 던진다. 홈 계획의 다른 물음은 진짜 코치가 답한다.
const blindPlan=coach=>({...coach,plan(entries,...rest){
 if(Array.isArray(entries)&&entries.length&&entries.every(row=>row?.candidates?.length===1&&row.candidates[0].itemKey===row.id))throw Error('PLAN');
 return coach.plan(entries,...rest);
}});
test('짧은 연습의 대표 문항 — 두뇌에 낼 수 있는지 묻지 못한 날(계획이 던짐)에는 기억이 없는 단위가 적은 문항부터 고른다: 여섯째 GF1 · 일곱째 GG1 장면에서도 짧은 연습 줄이 선다(5-3 ② 여덟째 검수 GC4)',async()=>{
 {
  const BOTH='topik-items.ti-l-c-006.v1',ONLY='topik-items.ti-l-c-013.v2';
  const {coach,time}=await homeCoach({start:T0-3*DAY,params:{newPerDay:0}});
  await heard(coach,ONLY,false); // G311이 기억에 든다. 앞 문항의 G402는 기억에 없다
  time.at(T0);
  const pool=[BOTH,ONLY].map(key=>POOL.find(item=>item.itemKey===key));
  const plan=planOf({coach:blindPlan(coach),progress:progressOf({completed:ORDER}),now:time.t,pool});
  assert.ok(plan.today.items.some(item=>String(item.activityId).startsWith('world.practice.')),'GF1 — 기억에 있는 단위만 든 문항이 대표라 짧은 연습 줄이 선다');
  coach.dispose();
 }
 {
  const TWO_NEW='topik-items.ti-l-c-034.v1',ONE_NEW='topik-items.ti-l-c-033.v1',SOLO='topik-items.ti-l-b-002.v1';
  const {coach,time}=await homeCoach({start:T0-3*DAY,params:{newPerDay:1}});
  await heard(coach,SOLO,false); // G306이 기억에 든다. 두 문항의 다른 단위는 기억에 없다
  time.at(T0);
  const pool=[TWO_NEW,ONE_NEW].map(key=>POOL.find(item=>item.itemKey===key));
  const plan=planOf({coach:blindPlan(coach),progress:progressOf({completed:ORDER}),now:time.t,pool});
  assert.ok(plan.today.items.some(item=>String(item.activityId).startsWith('world.practice.')),'GG1 — 새 단위가 하나 든 문항이 대표라 짧은 연습 줄이 선다');
  coach.dispose();
 }
});
test('짧은 연습의 대표 문항 — 문항 하나는 돌아온 단위 하나만 맡는다: 두 단위가 함께 든 문항이 앞이어도 한 단위만 든 문항이 그 단위의 대표로 함께 넘어가, 할 것이 돌아온 단위 수만큼이다(5-3 ② 여덟째 검수 GH3)',()=>{
 const units={ab:['A','B'],ab2:['A','B'],a:['A'],b:['B'],ac:['A','C'],x:['X']};
 const itemUnits=key=>(units[key]??[]).map(unit=>({unit}));
 const skill='topik1.reading.x';
 const ofSkill=acts=>acts.find(act=>act.plan.id===`world.practice.${skill}`)?.plan.candidates.map(row=>row.itemKey);
 const run=(keys,due)=>ofSkill(todayActivities({engine:true,pool:keys.map(itemKey=>({itemKey,skillId:skill})),dueUnits:new Set(due),itemUnits,knownUnits:new Set(['A','B','C','X']),labels:id=>id}));
 assert.deepEqual(run(['ab','b'],['A','B']),['ab','b'],'AB 문항이 A를, B 문항이 B를 맡는다 — 후보는 문항 차례 그대로');
 assert.deepEqual(run(['ab'],['A','B']),['ab'],'단위를 맡을 다른 문항이 없으면 하나다');
 assert.deepEqual(run(['ab','ac','b'],['A','B','C']),['ab','ac','b'],'단위 셋에 문항 셋');
 assert.deepEqual(run(['ab','x'],['A']),['ab'],'돌아온 단위가 없는 문항은 넘기지 않는다');
 assert.deepEqual(run(['ab','ab2'],['A','B']),['ab','ab2'],'두 단위가 든 문항 둘은 저마다 한 단위를 맡는다 — 앞 문항이 두 단위를 함께 맡지 않는다');
 assert.deepEqual(run(['ab','a'],['A','B']),['ab','a'],'한 단위만 든 문항이 먼저 그 단위(A)를 맡고, AB 문항은 남은 B를 맡는다');
});
test('짧은 연습 · 숙제 연습 줄의 제목 — 능력 이름을 모르면(labels 없음 · 이름 없음) 이름 없이 쓴다: 내부 능력 id를 제목에 넣지 않는다(5-3 ② 여덟째 검수 GH5)',()=>{
 const skill='ko.reading.content';
 const base={engine:true,pool:[{itemKey:'p1',skillId:skill}],dueUnits:new Set(['A']),itemUnits:key=>(key==='p1'?[{unit:'A'}]:[]),
  week:{examPlan:{homework:[{skillId:skill,domain:'reading'}]},fresh:()=>true}};
 const titles=acts=>acts.filter(act=>/^world\.(practice|homework)\./.test(act.plan.id)).map(act=>[act.plan.id,act.open.label]);
 assert.deepEqual(titles(todayActivities(base)),[[`world.practice.${skill}`,'읽기 짧은 연습'],[`world.homework.${skill}`,'읽기 짧은 연습']]);
 assert.deepEqual(titles(todayActivities({...base,labels:()=>null})),[[`world.practice.${skill}`,'읽기 짧은 연습'],[`world.homework.${skill}`,'읽기 짧은 연습']]);
 assert.deepEqual(titles(todayActivities({...base,labels:id=>(id===skill?'내용 파악':null)})),[[`world.practice.${skill}`,'읽기 짧은 연습 · 내용 파악'],[`world.homework.${skill}`,'읽기 짧은 연습 · 내용 파악']]);
});

/* ── 대표 문항 넣기와 게임 두 걸음(설계 주인 11-30 10시 — i 검수 GH170 · GH173 · GH233 · GH236 · O249) ── */

// 짧은 연습의 대표 문항 — 풀(문항 열쇠)과 돌아온 단위로 홈 활동을 지어, 항목을 받으면 그 항목의 후보 열쇠를 돌려준다. can은 오늘 낼 수 있는
// 문항 열쇠다(주지 않으면 낼 수 있는지 묻지 못한 날). known은 기억이 있는 단위다.
const practiceReps=({units,pool,due,can=null,known=null,skillOf=()=>'topik1.reading.x'})=>{
 const acts=todayActivities({engine:true,labels:id=>id,pool:pool.map(itemKey=>({itemKey,skillId:skillOf(itemKey)})),dueUnits:new Set(due),
  itemUnits:key=>(units[key]??[]).map(unit=>({unit})),knownUnits:known?new Set(known):null,servable:can?keys=>new Map(keys.map(key=>[key,can.includes(key)])):null});
 return (skill='topik1.reading.x')=>acts.find(act=>act.plan.id===`world.practice.${skill}`)?.plan.candidates.map(row=>row.itemKey)??[];
};
test('짧은 연습의 대표 문항 — 막힌 문항이 낼 수 있는 문항의 단위를 먼저 가져가지 않는다: 돌아온 단위 둘을 실은 낼 수 있는 문항이 막힌 문항 둘에 밀려 빠지면 그 항목에 낼 것이 없어 줄이 사라졌다(i 검수 GH170)',()=>{
 // 돌아온 단위는 U1 · U2다. A는 둘을 함께 싣고 오늘 낼 수 있다. B · C는 돌아온 단위 하나와 새 단위(N1 · N2)를 함께 실어 하루 새 단위 한도에 막혔다.
 const units={A:['U1','U2'],B:['U1','N1'],C:['U2','N2']};
 assert.deepEqual(practiceReps({units,pool:['B','C','A'],due:['U1','U2'],can:['A'],known:['U1','U2']})(),['A','B'],'A가 맡은 U1을 B에게 내주고 U2로 옮긴다 — 자리가 없는 C는 넣지 않는다');
});
test('짧은 연습의 대표 문항 — 한 단위만 든 막힌 문항이 두 단위를 실은 낼 수 있는 문항을 밀어내지 않는다: 낼 수 있는 대표 수는 낼 수 있는 문항만으로 얻는 가장 많은 수다(i 검수 GH170)',()=>{
 // A는 U1 · U2를 싣고 오늘 낼 수 있다. B(U1)와 C(U2)는 한 단위만 들었고 막혔다. 한 단위만 든 문항부터 맡기면 B · C가 두 단위를 모두 가져가 A가 빠진다.
 assert.deepEqual(practiceReps({units:{A:['U1','U2'],B:['U1'],C:['U2']},pool:['A','B','C'],due:['U1','U2'],can:['A']})(),['A','B'],'막힌 B · C만 남으면 낼 것이 없어 줄이 사라진다 — A가 대표로 남는다');
 // D(U2)도 낼 수 있으면 A · D가 두 단위를 맡는다. 막힌 B가 U1을 가져가면 낼 수 있는 대표가 하나로 준다.
 assert.deepEqual(practiceReps({units:{A:['U1','U2'],D:['U2'],B:['U1']},pool:['A','D','B'],due:['U1','U2'],can:['A','D']})(),['A','D'],'낼 수 있는 대표가 둘이다 — 막힌 B는 넣지 않는다');
});
test('짧은 연습의 대표 문항 — 대표 수가 가장 많다: 앞 문항이 맡은 단위를 그 문항의 다른 돌아온 단위로 옮겨 자리를 내고, 앞 문항은 빠지지 않는다(i 검수 GH173)',()=>{
 // AC · BC · AB 차례로 빈 단위만 맡기면 AB의 자리가 없어 대표가 둘뿐이다. AC가 C로 옮기면 셋이다.
 assert.deepEqual(practiceReps({units:{ac:['A','C'],bc:['B','C'],ab:['A','B']},pool:['ac','bc','ab'],due:['A','B','C']})(),['ac','bc','ab'],'셋이 모두 대표다');
 // 두 번 옮기는 길 — a가 들어오면 ab가 B로, bc가 C로 옮긴다.
 assert.deepEqual(practiceReps({units:{ab:['A','B'],bc:['B','C'],a:['A']},pool:['ab','bc','a'],due:['A','B','C']})(),['ab','bc','a'],'두 번 옮겨 셋이다');
 // 자리가 없으면 뒤 문항을 넣지 않는다. a · b 둘도 대표 둘이지만 그러려면 앞 문항 ab를 빼야 한다.
 assert.deepEqual(practiceReps({units:{ab:['A','B'],a:['A'],b:['B']},pool:['ab','a','b'],due:['A','B']})(),['ab','a'],'앞 문항은 빠지지 않는다');
});
test('짧은 연습의 대표 문항 — 무작위 작은 판(문항 여섯 · 단위 여섯까지, 항목 둘)에서 모든 경우를 세어 본 답과 같다: 대표 수가 가장 많고, 낼 수 있는 대표 수가 낼 수 있는 문항만으로 얻는 가장 많은 수이며, 뒤 문항 때문에 앞 문항이 빠지지 않는다(설계 주인 11-30)',()=>{
 // 씨앗을 둔 의사 난수(mulberry32)다. 떨어지면 단정의 글에 적힌 판으로 같은 장면을 다시 지을 수 있다.
 let seed=0x20261130;
 const rand=()=>{seed=(seed+0x6d2b79f5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};
 const some=(list,p)=>list.filter(()=>rand()<p);
 // 문항들이 저마다 다른 돌아온 단위 하나씩을 맡을 수 있나 — 맡기는 길을 모두 센다.
 const fits=(keys,dueOf,used=new Set())=>!keys.length||dueOf(keys[0]).some(unit=>!used.has(unit)&&fits(keys.slice(1),dueOf,new Set([...used,unit])));
 // 문항들 가운데 대표가 될 수 있는 가장 많은 수 — 부분 집합을 모두 센다.
 const most=(keys,dueOf)=>{let best=0;for(let mask=0;mask<1<<keys.length;mask+=1){const set=keys.filter((_,at)=>(mask>>at)&1);if(set.length>best&&fits(set,dueOf))best=set.length;}return best;};
 const SKILLS=['topik1.reading.x','topik1.listening.y'];
 // 대표는 항목 안에서 고른다 — 같은 돌아온 단위 U를 읽기 문항 r과 듣기 문항 l이 저마다 맡는다.
 const both=practiceReps({units:{r:['U'],l:['U']},pool:['r','l'],due:['U'],skillOf:key=>(key==='l'?SKILLS[1]:SKILLS[0])});
 assert.deepEqual(SKILLS.map(skill=>both(skill)),[['r'],['l']],'항목마다 따로 맡는다');
 let reassigned=0;
 for(let board=0;board<1000;board+=1){
  const names=Array.from({length:1+Math.floor(rand()*6)},(_,at)=>`U${at}`);
  const keys=Array.from({length:1+Math.floor(rand()*6)},(_,at)=>`i${at}`);
  const units=Object.fromEntries(keys.map(key=>[key,some(names,0.5)]));
  const skillOf=Object.fromEntries(keys.map(key=>[key,SKILLS[rand()<0.75?0:1]]));
  const due=some(names,0.7),known=some(names,0.5),can=rand()<0.15?null:some(keys,0.6);
  const label=JSON.stringify({units,skillOf,due,known,can});
  const dueOf=key=>units[key].filter(unit=>due.includes(unit));
  const servable=key=>!can||can.includes(key);
  // 넣는 차례 — 낼 수 있는 문항, 기억이 없는 단위가 적은 문항, 풀 차례다.
  const unknown=key=>units[key].filter(unit=>!known.includes(unit)).length;
  const order=keys.filter(key=>dueOf(key).length).map((key,at)=>({key,at}))
   .sort((a,b)=>Number(!servable(a.key))-Number(!servable(b.key))||unknown(a.key)-unknown(b.key)||a.at-b.at).map(row=>row.key);
  const reps=practiceReps({units,pool:keys,due,can,known,skillOf:key=>skillOf[key]});
  for(const skill of SKILLS){
   const mine=order.filter(key=>skillOf[key]===skill);
   const got=reps(skill);
   // 결정 그대로의 셈 — 차례대로 넣고, 지금까지 넣은 문항과 함께 저마다 다른 단위를 맡을 수 있을 때만 넣는다. 후보는 넣는 차례다.
   const want=mine.reduce((chosen,key)=>(fits([...chosen,key],dueOf)?[...chosen,key]:chosen),[]);
   assert.deepEqual(got,want,`넣는 셈 ${skill} ${label}`);
   assert.ok(fits(got,dueOf),`대표마다 다른 돌아온 단위를 맡는다 ${skill} ${label}`);
   assert.equal(got.length,most(mine,dueOf),`(1) 대표 수가 가장 많다 ${skill} ${label}`);
   assert.equal(got.filter(servable).length,most(mine.filter(servable),dueOf),`(2) 낼 수 있는 대표 수가 가장 많다 ${skill} ${label}`);
   // 빈 단위만 차례대로 맡기면 모자라는 판 — 이 시험이 옮기는 길을 실제로 거치는지 센다.
   const greedy=mine.reduce((taken,key)=>{const unit=dueOf(key).find(one=>!taken.has(one));return unit===undefined?taken:new Set([...taken,unit]);},new Set());
   if(greedy.size<got.length)reassigned+=1;
  }
  // (3) 뒤 문항 때문에 앞 문항이 빠지지 않는다 — 넣는 차례의 앞 k개만 풀에 두고 하나씩 늘려도 앞에서 대표였던 문항은 대표로 남는다.
  const before=new Map(SKILLS.map(skill=>[skill,[]]));
  for(let k=1;k<=order.length;k+=1){
   const now=practiceReps({units,pool:order.slice(0,k),due,can,known,skillOf:key=>skillOf[key]});
   for(const skill of SKILLS){
    const got=now(skill);
    assert.ok(before.get(skill).every(key=>got.includes(key)),`(3) 앞 문항이 빠지지 않는다 ${skill} k=${k} ${label}`);
    before.set(skill,got);
   }
  }
 }
 assert.ok(reassigned>=40,`장면의 전제 — 빈 단위만 맡기면 모자라는 판이 충분하다(${reassigned})`);
});

// 게임 줄 — 게임 목록([게임, 문항 열쇠들])과 돌아온 단위로 홈 활동을 지어, 게임을 받으면 [후보 열쇠들, 맡은 단위들]을 돌려준다(활동이 없으면 null).
// blocked는 오늘 낼 수 없는 문항 열쇠, unasked는 그 문항이 든 물음이 던지는(낼 수 있는지 묻지 못한) 문항 열쇠다. pool은 짧은 연습 풀이고 모두 낼 수 있다.
// 돌려주는 함수의 ids는 넘긴 게임 활동의 차례다.
const gameReps=({units,due,games,blocked=[],unasked=[],pool=[]})=>{
 const servable=keys=>{if(keys.some(key=>unasked.includes(key)))throw Error('ask');return new Map(keys.map(key=>[key,!blocked.includes(key)]));};
 const acts=todayActivities({engine:true,settings:{},labels:id=>id,pool:pool.map(itemKey=>({itemKey,skillId:'topik1.reading.x'})),dueUnits:new Set(due),
  itemUnits:key=>(units[key]??[]).map(unit=>({unit,label:unit})),servable,
  games:games.map(([gameId,keys])=>({id:`world.play.${gameId}`,gameId,items:keys.map(itemKey=>({itemKey})),
   open:{id:`world.play.${gameId}`,label:gameId,route:'game',gameId,minutes:3,audioRequired:false,targets:[]}}))});
 const of=gameId=>{
  const act=acts.find(one=>one.plan.id===`world.play.${gameId}`);
  return act?[act.plan.candidates.map(row=>row.itemKey),act.assigned.map(row=>row.unit)]:null;
 };
 of.ids=acts.filter(act=>act.open.route==='game').map(act=>act.plan.id);
 return of;
};
test('게임 두 걸음 — 모든 게임의 낼 수 있는 문항이 먼저 단위를 맡고, 막힌 문항은 아직 아무도 맡지 않은 단위만 맡는다: 앞 게임의 막힌 문항이 뒤 게임의 낼 수 있는 문항보다 먼저 단위를 가져가 두 게임 줄이 모두 그 단위를 잃었다(i 검수 GH236 · O249 · 설계 주인 11-30 (나))',()=>{
 // 바람길의 R1은 막혔고 환승의 S1은 낼 수 있다. 둘 다 돌아온 단위 A만 싣는다.
 const one=gameReps({units:{R1:['A'],S1:['A']},due:['A'],games:[['runner',['R1']],['subway',['S1']]],blocked:['R1']});
 assert.deepEqual(one('subway'),[['S1'],['A']],'뒤 게임의 낼 수 있는 S1이 A를 맡는다');
 assert.equal(one('runner'),null,'막힌 R1은 남은 단위가 없어 바람길 활동이 없다');
 // 둘째 걸음의 다른 활동 몫에는 다른 게임이 맡은 단위가 모두 든다. 뒤 게임(환승)이 첫 걸음에서 맡은 X를 실은 막힌 R1보다 Y만 실은 막힌 R2가 Y를 맡는다.
 const later=gameReps({units:{R1:['X','Y'],R2:['Y'],S1:['X']},due:['X','Y'],games:[['runner',['R1','R2']],['subway',['S1']]],blocked:['R1','R2']});
 assert.deepEqual(later('runner'),[['R2'],['Y']],'뒤 게임 몫 X를 실은 R1은 첫 훑기에서 고르지 않는다');
 assert.deepEqual(later('subway'),[['S1'],['X']]);
 assert.deepEqual(later.ids,['world.play.runner','world.play.subway'],'활동은 목록 차례다 — 환승이 첫 걸음에서 먼저 맡아도 바람길이 앞이다');
 // 앞 게임이 맡은 단위도 같다. 환승의 막힌 문항 가운데 바람길 몫 X를 실은 S1보다 Y만 실은 S2가 Y를 맡는다.
 const earlier=gameReps({units:{R1:['X'],S1:['X','Y'],S2:['Y']},due:['X','Y'],games:[['runner',['R1']],['subway',['S1','S2']]],blocked:['S1','S2']});
 assert.deepEqual(earlier('subway'),[['S2'],['Y']]);
 // 낼 수 있는지 묻지 못한 게임(물음이 던짐)의 문항은 모두 첫 걸음이다. 목록 차례로 바람길 R1이 A를 맡는다.
 const unasked=gameReps({units:{R1:['A'],S1:['A']},due:['A'],games:[['runner',['R1']],['subway',['S1']]],unasked:['R1']});
 assert.deepEqual(unasked('runner'),[['R1'],['A']]);
 assert.equal(unasked('subway'),null);
});
test('게임 두 걸음 — 게임 안에서도 낼 수 있는 문항이 먼저다: 다른 활동 몫을 함께 실은 낼 수 있는 문항이 첫 훑기에서 밀린 사이 막힌 문항이 그 게임의 단위를 가져가지 않는다(i 검수 GH233)',()=>{
 // 짧은 연습이 UO를 쥔다(풀의 P). 환승의 S는 UO · UG를 함께 싣고 오늘 낼 수 있다. B는 UG와 새 단위 N1을 실어 막혔다.
 const one=gameReps({units:{P:['UO'],S:['UO','UG'],B:['UG','N1']},due:['UO','UG'],games:[['subway',['B','S']]],blocked:['B'],pool:['P']});
 assert.deepEqual(one('subway'),[['S'],['UG']],'S가 둘째 훑기에서 UG를 맡는다 — 막힌 B는 남은 단위가 없다');
 // 후보와 맡은 단위는 맡은 차례다. 낼 수 있는 S1이 X를 맡은 뒤 막힌 B1이 아무도 맡지 않은 Y를 맡는다.
 const two=gameReps({units:{B1:['Y'],S1:['X']},due:['X','Y'],games:[['subway',['B1','S1']]],blocked:['B1']});
 assert.deepEqual(two('subway'),[['S1','B1'],['X','Y']]);
});
