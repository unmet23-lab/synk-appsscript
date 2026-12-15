// 나의 서울 드라마 2화의 저장: 두 창, 두 기기, 갈린 기록 고르기, 끊김(장 261215-LIFE-seoul-drama-ep2-play 「이번 판에서 이룬 것」, 「저장한 뒤」).
// 창마다 진짜 생활 세션과 계정 저장 호스트를 붙인다. 같은 storage면 한 기기의 두 창이라 보낼 목록을 함께 쓰고, 다른 storage면 두 기기다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createLifeProgress,LIFE_PROGRESS_KEY} from '../life-progress.mjs';
import {createLifeProgressPort} from '../life-progress-port.mjs';
import {readSeason1} from '../season1-store.mjs';
import {불변식어김} from '../../drama/s1/진도기록.mjs';
import {accountServer,openWindow,memory,lagged,student,seed,split,settled,follow} from './season1-fixture.mjs';

const APPLIED=['world_apply_submit'],NOCTIN={call:'선배',picked:'noctin'},RIVET={call:'누나'};
const WAIT=reason=>({state:'wait',scene:null,reason}),IS=(state,scene=null)=>({state,scene,reason:null});
const mark=now=>({...now,later:'다른 기기'});
async function stage(t,{season=null,over={}}={}){
 const server=seed(accountServer(),over,season),clock={now:10000};
 return {server,saved:()=>server.record('acc-a'),async win(storage=memory(),device=storage){const win=await openWindow({server,storage,clock,device});t.after(()=>win.close());return win;}};
}
// 2화를 열어 정한 장면 앞까지 간다
async function upTo(win,scene,pick=NOCTIN){
 const story=win.season.story(),opened=await story.open();assert.equal(opened.ok,true,JSON.stringify(opened));
 for(let at=opened.run.scene;at<scene;at++)if(at===2&&!opened.application)assert.equal((await story.apply(pick)).result,'account');else assert.deepEqual(await story.sceneEnd({scene:at,dream:opened.run.dream,said:1}),{ok:true});
 return story;
}
const kept=storage=>[...storage.map.keys()].filter(key=>key.includes('season1.kept'));   // 기록에 적지 못해 이 기기에 적어 둔 것
const set=({season1,arrival})=>[season1?.team??null,season1?.addr??null,arrival?.call??null];

/* ── 두 창과 두 기기에서 따로 낸 지원서 ── */
test('두 창: 따로 내면 뒤에 닿은 창에 고르기 창이 뜨고, 고른 뒤 세 값이 한 벌로만 남는다',async t=>{
 for(const [where,same] of [['한 기기의 두 창',true],['두 기기',false]])for(const choice of ['remote','local']){
  const label=`${where}, ${choice}`,s=await stage(t,{over:{call:null}}),a=await s.win(),b=await s.win(same?a.storage:memory());
  const one=await upTo(a,2),two=await upTo(b,2);
  const mine=await one.apply(NOCTIN);assert.equal(mine.result,'account',label);
  const theirs=await two.apply(RIVET);assert.deepEqual(theirs,{result:'choose'},label);assert.deepEqual(b.calls.filter(call=>call!=='rebuilt'),['choose'],label);assert.deepEqual(b.sent,[],label);
  assert.deepEqual(set(s.saved()),[mine.application.team,mine.application.addr,'선배'],label);
  assert.deepEqual(await b.choose(choice),{ok:true},label);await b.port.flush();
  const left=set(s.saved()),[team,addr,call]=left;
  if(choice==='remote'){assert.deepEqual(left,[mine.application.team,mine.application.addr,'선배'],label);assert.deepEqual(b.sent,[],label);}
  else{assert.equal(call,'누나',label);assert.notEqual(addr,mine.application.addr,label);assert.ok(team,label);assert.deepEqual(b.sent,APPLIED,label);}
  // 두 창 모두 남은 한 벌로 이어 간다
  for(const win of [a,b]){const opened=await win.season.story().open();assert.equal(opened.ok,true,`${label} ${JSON.stringify(opened)}`);assert.deepEqual([opened.application.team,opened.application.addr,opened.application.call],left,label);assert.deepEqual(불변식어김(win.progress.arrival()),[]);}
 }
});
test('두 창: 한 창이 두 창의 몫을 모두 보내도, 낸 것이 서버에 있는 창은 계정에 저장함이고 다른 창은 고르기 창이다',async t=>{
 const s=await stage(t,{over:{call:null}}),a=await s.win(),b=await s.win(a.storage),one=await upTo(a,2),two=await upTo(b,2);
 const go=s.server.hold(),first=follow(one.apply(NOCTIN));await settled();const second=follow(two.apply(RIVET));await settled();
 assert.equal(a.port.status().pending>=2,true,'두 창의 쓰기가 한 목록에 있다');
 // 먼저 보내던 창이 잠금을 쥔 채 두 몫을 차례로 보낸다
 go();await Promise.all([first.end,second.end]);
 assert.equal(first.value?.result,'account');assert.deepEqual(a.sent,APPLIED);assert.deepEqual(second.value,{result:'choose'});assert.deepEqual(b.sent,[]);
 assert.deepEqual(a.season.cell(),WAIT('고를것있음'),'그 갈림은 내 길의 2화 칸에서 고른다');
 assert.deepEqual(await b.choose('remote'),{ok:true});assert.deepEqual(await a.season.recheck(),IS('continue',3),'다른 창에서 고르면 이 창도 이어진다');
 assert.deepEqual(set(s.saved()),[first.value.application.team,first.value.application.addr,'선배']);
});
test('두 창: 이번 값이 서버에 닿은 뒤 판단하기 바로 앞에 다른 창이 쓰거나 그 쓰기가 갈려도 계정에 저장함이다',async t=>{
 for(const how of ['다른 기기가 저장함','다른 창의 쓰기가 갈림','다른 창의 쓰기가 남음']){
  const s=await stage(t),a=await s.win(),b=await s.win(a.storage),story=await upTo(a,2);
  let once=false;
  s.server.gate=async({kind})=>{
   if(kind!=='load'||once||!s.saved().season1?.team)return;once=true;
   if(how==='다른 기기가 저장함')s.server.put('acc-a',mark);
   else b.progress.selectTutor('marin');   // 묵은 창의 쓰기. 앞값이 달라 갈린다
   if(how==='다른 창의 쓰기가 남음')s.server.down=true;
  };
  const {result}=await story.apply(NOCTIN);assert.equal(once,true,how);assert.equal(result,'account',how);assert.deepEqual(a.sent,APPLIED,how);assert.equal(s.saved().season1.team,'noctin',how);
  s.server.gate=null;s.server.down=false;
  if(how==='다른 기기가 저장함')assert.equal(s.saved().later,'다른 기기');
 }
});
test('두 창: 계정에 저장함으로 답한 뒤 옛 판의 창에서 묵은 기록을 골라 통째로 덮어도, 낸 지원서가 다시 적히고 또 세지 않는다',async t=>{
 const s=await stage(t),a=await s.win(),b=await s.win(a.storage),story=await upTo(a,2);let once=false;
 s.server.gate=async({kind})=>{if(kind!=='load'||once||!s.saved().season1?.team)return;once=true;b.progress.selectTutor('marin');};   // 판단 바로 앞에 묵은 창의 쓰기가 갈린다
 assert.equal((await story.apply(NOCTIN)).result,'account');s.server.gate=null;assert.equal(once,true);
 await b.port.retry().catch(()=>{});await b.port.resolve('local',{combine:chosen=>chosen});await b.port.flush();assert.equal(s.saved().season1,undefined,'옛 판은 고른 기록만 남긴다(합치지 않는 고르기)');
 assert.deepEqual(await a.season.recheck(),IS('continue',3));await a.port.flush();
 const saved=s.saved();assert.equal(saved.season1.team,'noctin');assert.equal(saved.tutor.selected,'marin');assert.deepEqual(a.sent,APPLIED);
});
test('두 창: 맞추는 사이 다른 창이 더 쓰면 그것까지 보내고 맞춰, 이어지는 저장이 갈리지 않는다',async t=>{
 const s=await stage(t),a=await s.win(),b=await s.win(a.storage),story=await upTo(a,2);await a.port.flush();await b.season.recheck();let once=false;
 s.server.gate=async({kind})=>{if(kind==='load'&&!once){once=true;b.progress.selectTutor('marin');}};
 assert.deepEqual(await a.season.recheck(),IS('continue',2));s.server.gate=null;assert.equal(once,true);assert.equal(a.progress.selectedTutor(),'marin');
 assert.equal((await story.apply(NOCTIN)).result,'account');const saved=s.saved();assert.deepEqual([saved.season1.team,saved.season1.run.day,saved.tutor.selected],['noctin',3,'marin']);
});
test('두 창: 다른 창과 다른 기기가 더한 기록은 맞춘 뒤에도 남고, 묵은 창의 쓰기가 그것을 덮지 않는다',async t=>{
 const s=await stage(t),a=await s.win(),b=await s.win();
 b.progress.selectTutor('mongle');await b.port.flush();s.server.put('acc-a',mark);
 const opened=await a.season.story().open();assert.equal(opened.ok,true);assert.deepEqual(a.calls,['rebuilt'],'기록을 다시 세웠다고 셸에 한 번 알린다');assert.equal(a.ready,1,'생활 세션을 새로 열지는 않는다');
 await a.port.flush();const saved=s.saved();assert.equal(saved.later,'다른 기기');assert.equal(saved.tutor.selected,'mongle');assert.equal(saved.season1.run.day,1);
 a.calls.length=0;await a.season.recheck();assert.deepEqual(a.calls,[],'받은 기록이 이 창의 기록과 같으면 그대로 둔다');
 // 다른 쪽이 띄어쓰기가 다른 글로 적었어도 같은 값이면 한 번만 다시 세운다
 s.server.put('acc-a',mark,value=>JSON.stringify(value,null,1));await a.season.recheck();assert.deepEqual(a.calls,['rebuilt']);await a.season.recheck();assert.deepEqual(a.calls,['rebuilt']);
});
test('두 창: 맞추는 사이 셸이 기록을 다시 세우면, 새로 선 기록에서 이어 저장한다',async t=>{
 const s=await stage(t),a=await s.win(),story=await upTo(a,2);let once=false;
 s.server.gate=async({kind})=>{if(kind==='load'&&!once){once=true;s.server.put('acc-a',mark);void a.life.reload();}};
 const {result}=await story.apply(NOCTIN);s.server.gate=null;
 assert.equal(once,true);assert.equal(result,'account');assert.equal(s.saved().season1.team,'noctin');assert.equal(s.saved().later,'다른 기기');assert.deepEqual(a.sent,APPLIED);
});

/* ── 갈린 채 마침: 고른 뒤 이번 판에서 이룬 것이 한 벌로 남는다 ── */
test('갈린 채 마침: 3번 장면 뒤에 갈려 5번 장면 끝에서 어느 쪽을 골라도 첫 오디션과 2화 마침이 함께 남고 판은 끝나 있다',async t=>{
 for(const choice of ['remote','local']){
  const s=await stage(t),a=await s.win(),story=await upTo(a,3);await a.port.flush();
  // 다른 기기가 3번 장면 앞의 기록 위에 무언가 더했다. 이 창의 3번 장면 끝부터 갈린다
  s.server.put('acc-a',mark);assert.deepEqual(await story.sceneEnd({scene:3,dream:'idol',said:3}),{ok:true});await assert.rejects(a.port.flush(),{code:'REVISION_CONFLICT'});
  assert.deepEqual(await story.sceneEnd({scene:4,said:2}),{ok:false},'막혀도 이야기는 이어 간다');
  assert.deepEqual(await story.finish({t2:true,tr:true}),{result:'choose'});assert.equal(s.saved().season1.epDone,undefined);
  assert.deepEqual(await a.choose(choice),{ok:true},choice);await a.port.flush();
  const {season1,later}=s.saved();assert.equal(season1.firstAudition.dream,'idol',choice);assert.ok(season1.epDone.s1e02>0);assert.equal(season1.run,null);assert.deepEqual(a.season.cell(),IS('done'));
  assert.equal(later,choice==='remote'?'다른 기기':undefined);assert.deepEqual(a.season.lines(),{n:6,t2:true,tr:true},'고른 뒤에도 이번 판의 객석이 남는다');assert.deepEqual(불변식어김(a.progress.arrival()),[]);
 }
});
test('갈린 채 마침: 지원서가 없던 기록을 골라도 지원서와 2화 마침이 한 벌로 남는다',async t=>{
 const s=await stage(t),a=await s.win(),before=s.saved();const story=await upTo(a,2);
 // 지원서부터 끝까지 끊긴 채 하고, 그사이 다른 기기는 2화를 열기 전 기록 위에 더했다
 await a.port.flush();s.server.put('acc-a',()=>mark(before));s.server.down=true;
 const sent=await story.apply(NOCTIN);assert.equal(sent.result,'device');await story.sceneEnd({scene:3,dream:'idol'});await story.sceneEnd({scene:4});assert.deepEqual(await story.finish(),{result:'device'});
 s.server.down=false;assert.deepEqual(await a.season.recheck(),WAIT('고를것있음'));
 assert.deepEqual(await a.choose('remote'),{ok:true});await a.port.flush();
 const saved=s.saved();assert.deepEqual(set(saved),[sent.application.team,sent.application.addr,'선배']);assert.ok(saved.season1.epDone.s1e02>0);assert.ok(saved.season1.ep1DoneAt>0);assert.equal(saved.season1.firstAudition.dream,'idol');assert.equal(saved.later,'다른 기기');
 assert.deepEqual(a.season.cell(),IS('done'));assert.deepEqual(a.sent,APPLIED,'고른 기록에 다시 적어도 셈은 한 번이다');
});
test('갈린 채 마침: 이어서 연 새 창에서 끝내도, 고른 기록에 빠진 앞의 것이 처음 값 그대로 되살아나고 지원서는 다시 세지 않는다',async t=>{
 const s=await stage(t),a=await s.win(),before=s.saved();await upTo(a,4);await a.port.flush();const was=s.saved().season1;a.close();
 const b=await s.win(),story=await upTo(b,5);await b.port.flush();
 s.server.put('acc-a',()=>mark(before));   // 다른 기기에서 2화를 열기 전 기록을 골랐다
 assert.deepEqual(await story.finish(),{result:'choose'});assert.deepEqual(await b.choose('remote'),{ok:true});await b.port.flush();
 const {season1,later}=s.saved();assert.equal(later,'다른 기기');for(const field of ['ep1DoneAt','epOpen','team','addr','firstAudition'])assert.deepEqual(season1[field],was[field],field);
 assert.ok(season1.epDone.s1e02>0);assert.equal(season1.run??null,null);assert.deepEqual(b.season.cell(),IS('done'));assert.deepEqual(b.sent,[]);
});
test('갈린 채 마침: 고른 기록에 다른 지원서가 있으면 그것이 남고, 이번 판의 마침은 그 위에 적힌다',async t=>{
 const s=await stage(t,{over:{call:null}}),a=await s.win(),b=await s.win(),story=await upTo(a,2);await a.port.flush();const other=await upTo(b,2);
 a.link.down=true;assert.equal((await story.apply(NOCTIN)).result,'device');await story.sceneEnd({scene:3,dream:'idol'});await story.sceneEnd({scene:4});
 const theirs=await other.apply(RIVET);assert.equal(theirs.result,'account');a.link.down=false;
 assert.deepEqual(await story.finish({t2:true,tr:true}),{result:'choose'});assert.deepEqual(await a.choose('remote'),{ok:true});await a.port.flush();
 const saved=s.saved();assert.deepEqual(set(saved),[theirs.application.team,theirs.application.addr,'누나']);assert.ok(saved.season1.epDone.s1e02>0);assert.deepEqual(a.season.cell(),IS('done'));assert.deepEqual(불변식어김(a.progress.arrival()),[]);
});
test('갈린 채 마침: 이미 마친 2화를 다시 하다 끝낸 순간 갈리면 고르기 전에는 계정에 저장함이 아니고, 고른 뒤 「2화 끝」이다',async t=>{
 for(const choice of ['remote','local']){
  const s=await stage(t),a=await s.win();await (await upTo(a,5)).finish();const again=await upTo(a,5);await a.port.flush();
  s.server.put('acc-a',mark);assert.deepEqual(await again.finish({t2:true,tr:true}),{result:'choose'},choice);assert.equal(s.saved().season1.run.day,5);
  assert.deepEqual(await a.choose(choice),{ok:true});await a.port.flush();assert.equal(s.saved().season1.run,null);assert.deepEqual(a.season.cell(),IS('done'),choice);
 }
 // 고른 기록이 2화를 마치기 전 것이면 이번이 아니라 처음 마친 때로 되살아난다
 const s=await stage(t),a=await s.win(),story=await upTo(a,5);await a.port.flush();const before=s.saved();await story.finish();const {epDone}=s.saved().season1;
 const again=await upTo(a,5);await a.port.flush();s.server.put('acc-a',()=>mark(before));
 assert.deepEqual(await again.finish(),{result:'choose'});await a.choose('remote');await a.port.flush();assert.deepEqual(s.saved().season1.epDone,epDone);
});
/* ── 고르지 않은 쪽과 못 적은 것 ── */
const FACTS=['ep1DoneAt','epOpen','epDone','team','addr','firstAudition','run','runsOver'],facts=({season1})=>{const season=readSeason1(season1);return Object.fromEntries(FACTS.map(field=>[field,season[field]]));};
test('고르지 않은 쪽: 다른 기기가 계정에 저장한 것은 이 기기의 기록을 골라도 남고, 또 세지 않는다',async t=>{
 for(const [bare,to] of [[false,4],[true,4],[false,'끝'],[false,1],[false,'다시 2']]){
  const server=bare?accountServer():seed(accountServer()),clock={now:10000};if(bare)server.put('acc-a',now=>now);   // bare: 튜터도 학생증도 없던 계정
  const win=async()=>{const one=await openWindow({server,clock});t.after(()=>one.close());return one;};
  const b=await win(),a=await win();if(bare)a.progress.setArrival(student());
  const story=await upTo(a,typeof to==='string'?5:to);if(typeof to==='string')await story.finish();if(to==='다시 2')await upTo(a,2);await a.port.flush();const was=server.record('acc-a');
  b.progress.selectTutor('marin');await assert.rejects(b.port.flush(),{code:'REVISION_CONFLICT'});
  assert.deepEqual(await b.choose('local'),{ok:true});await b.port.flush();const now=server.record('acc-a'),name=`${bare?'빈 계정':'학생증 있는 계정'}, ${to}`;
  assert.equal(now.tutor.selected,'marin',name);assert.deepEqual(facts(now),facts(was),name);assert.deepEqual([now.arrival.stage,now.arrival.name,now.arrival.call],['card','사라','선배'],name);
  assert.deepEqual(b.season.cell(),to==='끝'?IS('done'):IS('continue',to==='다시 2'?2:to),name);assert.deepEqual(b.sent,[],name);assert.deepEqual(불변식어김(b.progress.arrival()),[]);
 }
});
test('고르지 않은 쪽: 끊긴 채 이 기기에만 저장하고 창을 닫은 것은, 다음에 계정의 기록을 골라도 남고 또 세지 않는다',async t=>{
 for(const saw of [false,true]){   // saw: 갈린 것을 본 뒤에 닫았다(못 적은 것이 이 기기에 적혀 있다)
  const s=await stage(t),storage=memory(),a=await s.win(storage),before=s.saved();a.link.down=true;
  const opened=a.season.story();assert.equal((await opened.open()).ok,true);await opened.sceneEnd({scene:1});assert.equal((await opened.apply(NOCTIN)).result,'device');await opened.sceneEnd({scene:3,dream:'actor'});assert.deepEqual(a.sent,APPLIED);const was=facts({season1:a.progress.season1()});
  s.server.put('acc-a',()=>mark(before));if(saw){a.link.down=false;assert.deepEqual(await a.season.recheck(),WAIT('고를것있음'));assert.equal(kept(storage).length,1);}a.close();
  const b=await s.win(storage);assert.deepEqual(b.season.cell(),WAIT('고를것있음'));assert.deepEqual(await b.choose('remote'),{ok:true});await b.port.flush();
  assert.deepEqual(facts(s.saved()),was);assert.equal(s.saved().later,'다른 기기');assert.deepEqual(b.season.cell(),IS('continue',4));assert.deepEqual(b.sent,[],String(saw));assert.deepEqual(kept(storage),[]);
 }
});
test('고르지 않은 쪽: 고르자마자 창을 닫아도, 고르지 않은 쪽에만 있던 것은 고른 값을 적는 한 번에 실려 있고 다음 창이 든 것을 정리한다',async t=>{
 const s=await stage(t),storage=memory(),a=await s.win(storage),before=s.saved();await upTo(a,4);await a.port.flush();const was=facts(s.saved());
 s.server.put('acc-a',()=>mark(before));await split(a,now=>now);
 await a.season.resolve('remote');a.close();assert.deepEqual(facts(s.saved()),was,'고른 계정 기록을 적는 한 번에 실렸다');assert.equal(s.saved().later,'다른 기기');assert.equal(kept(storage).length,1);
 const b=await s.win(storage);assert.deepEqual(await b.season.settle(),{ok:true});await b.port.flush();
 assert.deepEqual(facts(s.saved()),was);assert.deepEqual(b.season.cell(),IS('continue',4));assert.deepEqual(b.sent,[]);assert.deepEqual(kept(storage),[]);
});
test('고르지 않은 쪽: 갈린 채 1화와 2화를 다시 마쳤어도, 다른 쪽에서 먼저 마친 때와 먼저 본 오디션이 남는다',async t=>{
 const server=accountServer(),clock={now:10000};server.put('acc-a',now=>now);const a=await openWindow({server,clock});t.after(()=>a.close());
 // 이 기기에는 아무것도 없는데, 다른 기기가 1화와 2화를 모두 마쳐 계정에 저장했다
 const first={version:1,ep1DoneAt:2000,epOpen:{s1e02:3000},epDone:{s1e02:6000},team:'noctin',addr:'선배',firstAudition:{dream:'actor',at:5000},run:null,runsOver:[3000]};
 await split(a,now=>({...now,arrival:{version:1,...student()},season1:first}));
 a.season.begin();a.season.gather(student({issuedAt:8000,scenes:[]}));a.season.ep1Done();assert.deepEqual(await a.choose('local'),{ok:true});await a.port.flush();
 const {season1}=server.record('acc-a');assert.deepEqual([season1.ep1DoneAt,season1.epOpen.s1e02,season1.epDone.s1e02,season1.firstAudition],[2000,3000,6000,{dream:'actor',at:5000}]);assert.deepEqual(a.season.cell(),IS('done'));
 // 2화도 같다. 하던 사이 다른 기기가 먼저 끝냈고, 이 창은 갈린 채 다른 꿈의 오디션을 보고 끝까지 갔다
 const s=await stage(t),b=await s.win(),story=await upTo(b,3);await b.port.flush();const c=await s.win();await (await upTo(c,5)).finish();await c.port.flush();const was=s.saved().season1;
 b.progress.selectTutor('marin');await assert.rejects(b.port.flush(),{code:'REVISION_CONFLICT'});
 assert.deepEqual(await story.sceneEnd({scene:3,dream:'actor'}),{ok:false});assert.deepEqual(await story.sceneEnd({scene:4}),{ok:false});assert.deepEqual(await story.finish(),{result:'choose'});
 assert.deepEqual(await b.choose('local'),{ok:true});await b.port.flush();const now=s.saved();
 assert.equal(now.tutor.selected,'marin');assert.deepEqual([now.season1.epDone,now.season1.firstAudition],[was.epDone,was.firstAudition]);assert.equal(was.firstAudition.dream,'idol');assert.deepEqual(b.season.cell(),IS('done'));
});
test('고르지 않은 쪽: 갈린 채 낸 지원서는, 이 기기의 기록을 골라도 고르지 않은 계정 기록에 먼저 저장된 지원서를 이기지 못하고 세지 않는다',async t=>{
 const s=await stage(t,{over:{call:null}}),a=await s.win(),b=await s.win(memory()),one=await upTo(a,2),two=await upTo(b,2);
 const mine=await one.apply(NOCTIN);assert.equal(mine.result,'account');
 b.progress.selectTutor('marin');await assert.rejects(b.port.flush(),{code:'REVISION_CONFLICT'});   // b는 a의 지원서를 모른 채 갈렸다
 assert.deepEqual(await two.apply(RIVET),{result:'choose'});assert.deepEqual(b.sent,[]);
 assert.deepEqual(await b.choose('local'),{ok:true});await b.port.flush();
 const saved=s.saved();assert.deepEqual(set(saved),[mine.application.team,mine.application.addr,'선배'],'먼저 저장된 지원서가 남는다');assert.equal(saved.tutor.selected,'marin','고른 것은 이 기기의 기록이다');
 assert.deepEqual(b.sent,[],'먼저 낸 지원서는 a가 이미 셌다');assert.deepEqual((await b.season.story().open()).application,mine.application);assert.deepEqual(불변식어김(b.progress.arrival()),[]);
});
test('고르지 않은 쪽: 고른 뒤 기록을 다시 세우기 전의 옛 화면이 지원서를 다시 내도, 고른 쓰기에 실린 계정의 지원서를 덮지 못하고 갈린다',async t=>{
 const s=await stage(t,{over:{call:null}}),a=await s.win(),b=await s.win(memory()),one=await upTo(a,2),two=await upTo(b,2);
 const mine=await one.apply(NOCTIN);assert.equal(mine.result,'account');const want=[mine.application.team,mine.application.addr,'선배'];
 b.progress.selectTutor('marin');await assert.rejects(b.port.flush(),{code:'REVISION_CONFLICT'});
 await b.season.resolve('local');   // 셸이 기록을 다시 세우기 전이다
 assert.deepEqual(set(s.saved()),want,'고른 쓰기에 계정의 지원서가 실렸다');assert.equal(s.saved().tutor.selected,'marin');
 const again=await two.apply(RIVET);assert.equal(again.result,'account');assert.deepEqual(again.application,mine.application);   // 든 계정의 지원서를 알린다
 await assert.rejects(b.port.flush(),{code:'REVISION_CONFLICT'});assert.deepEqual(set(s.saved()),want,'고르기 전에 읽은 기록으로 쓰는 화면은 합친 기록을 덮지 못한다');
 assert.deepEqual(await b.choose('local'),{ok:true});await b.port.flush();
 assert.deepEqual(set(s.saved()),want);assert.equal(s.saved().tutor.selected,'marin');assert.deepEqual(b.sent,[]);
});
test('고르지 않은 쪽: 「이 기기」를 고르는 사이 창이 꺼져도, 덮는 쓰기 자체에 계정 기록의 지원서가 실려 다음 창에서도 남는다',async t=>{
 const s=await stage(t,{over:{call:null}}),a=await s.win(),one=await upTo(a,2);await a.port.flush();
 const disk=memory(),b=await s.win(disk),mine=await one.apply(NOCTIN);assert.equal(mine.result,'account');
 b.progress.selectTutor('marin');await assert.rejects(b.port.flush(),{code:'REVISION_CONFLICT'});
 // 서버가 덮어쓰기를 받는 바로 그때 창이 꺼졌다고 친다. 그때 이 기기에 있던 것과 서버가 받은 기록만 남는다
 let left=null,taken=null;
 s.server.gate=async({kind,body})=>{if(kind!=='mutate'||left)return;left=new Map(disk.map);taken=JSON.parse(body.changes.find(change=>change.key===LIFE_PROGRESS_KEY).value);};
 assert.deepEqual(await b.choose('local'),{ok:true});s.server.gate=null;b.close();assert.ok(left&&taken);
 s.server.put('acc-a',()=>taken);assert.deepEqual(set(s.saved()),[mine.application.team,mine.application.addr,'선배'],'덮는 쓰기 자체에 계정 기록의 지원서가 실려 있다');
 const c=await s.win(memory(left));await c.season.settle();await c.port.flush();
 assert.deepEqual(set(s.saved()),[mine.application.team,mine.application.addr,'선배']);assert.equal(s.saved().tutor.selected,'marin');assert.deepEqual(c.sent,[]);assert.deepEqual(kept(c.storage),[]);
});
test('고르지 않은 쪽: 한 창이 이 기기의 기록에 적은 지원서는, 그것을 읽지 않은 같은 기기의 다른 창이 갈린 채 다른 지원서를 내고 「계정」을 골라도 남는다',async t=>{
 const s=await stage(t,{over:{call:null}}),disk=memory(),one=await s.win(disk),two=await s.win(disk),first=await upTo(one,2);await one.port.flush();const second=await upTo(two,2);
 s.server.put('acc-a',mark);   // 다른 기기가 계정 기록을 바꿨다
 one.link.down=true;const mine=await first.apply(NOCTIN);assert.equal(mine.result,'device');assert.deepEqual(one.sent,APPLIED);   // 지원서 X는 이 기기의 보낼 목록에 있다
 await assert.rejects(two.port.flush(),{code:'REVISION_CONFLICT'});assert.equal(two.progress.season1().team,null,'two는 X를 읽지 않은 채 갈렸다');
 assert.deepEqual(await second.apply(RIVET),{result:'choose'});
 assert.deepEqual(await two.choose('remote'),{ok:true});await two.port.flush();
 assert.deepEqual(set(s.saved()),[mine.application.team,mine.application.addr,'선배'],'이 기기의 기록에 먼저 적힌 지원서가 남는다');assert.equal(s.saved().later,'다른 기기');
 assert.deepEqual(two.sent,[]);assert.deepEqual((await two.season.story().open()).application,mine.application);assert.deepEqual(불변식어김(two.progress.arrival()),[]);
});
test('못 적은 것: 갈린 채 마친 1화는 고르지 않고 창을 닫아도, 새로 연 창에서 어느 쪽을 고르든 학생증과 함께 남는다',async t=>{
 for(const choice of ['remote','local']){
  const server=accountServer(),storage=memory(),clock={now:10000};server.put('acc-a',now=>now);
  const a=await openWindow({server,storage,clock});await split(a);a.season.begin();a.season.gather({stage:'card',dream:'idol',name:'이번이름',call:'누나',issuedAt:7777,scenes:[{id:'booth',at:7777}]});a.season.ep1Done();a.close();
  const b=await openWindow({server,storage,clock});t.after(()=>b.close());assert.deepEqual(b.season.cell(),WAIT('고를것있음'));
  assert.deepEqual(await b.choose(choice),{ok:true},choice);assert.deepEqual(b.season.cell(),IS('start'),choice);await b.port.flush();
  const saved=server.record('acc-a');assert.ok(saved.season1.ep1DoneAt>0);assert.deepEqual([saved.arrival.stage,saved.arrival.name,saved.later??null],['card','이번이름',choice==='remote'?'다른 기기':null]);
  assert.deepEqual(kept(storage),[],'적고 나면 지운다');
 }
});
test('못 적은 것: 갈린 채 낸 지원서와 2화 마침도 새로 연 창에서 고른 뒤 남고, 셈은 한 번이며, 다른 계정에는 닿지 않는다',async t=>{
 const s=await stage(t),storage=memory(),a=await s.win(storage),story=await upTo(a,2);await a.port.flush();await split(a);
 assert.deepEqual(await story.apply(NOCTIN),{result:'choose'});await story.sceneEnd({scene:3,dream:'idol'});await story.sceneEnd({scene:4});assert.deepEqual(await story.finish(),{result:'choose'});assert.deepEqual(a.sent,[]);
 // 같은 기기에 다른 계정이 들어와도 그 계정에는 아무것도 적히지 않는다
 s.server.put('acc-b',now=>({...now,arrival:{version:1,...student({name:'다른학생',scenes:[]})}}));a.season.drop();await a.sign({owner:'acc-b',generation:2});await a.season.settle();await a.port.flush();assert.equal(s.server.record('acc-b').season1,undefined);assert.deepEqual(a.season.cell(),IS('locked'));a.close();
 const b=await s.win(storage);assert.deepEqual(await b.choose('remote'),{ok:true});await b.port.flush();const {season1,later}=s.saved();
 assert.equal(later,'다른 기기');assert.deepEqual([season1.team,season1.addr,season1.firstAudition.dream,season1.run??null],['noctin','선배','idol',null]);assert.ok(season1.epDone.s1e02>0);assert.deepEqual(b.season.cell(),IS('done'));assert.deepEqual(b.sent,APPLIED);
 const c=await s.win(storage);await c.season.settle();assert.deepEqual(c.sent,[]);
});
test('못 적은 것: 두 창이 저마다 못 적은 것은 한쪽이 다른 쪽을 지우지 않고, 나중에 고른 창이 모두 적는다',async t=>{
 const server=accountServer(),storage=memory(),clock={now:10000};seed(server,{scenes:[]});const win=async()=>{const one=await openWindow({server,storage,clock});t.after(()=>one.close());return one;};
 const a=await win(),b=await win();await split(a);await b.port.flush().catch(()=>{});a.season.ep1Done();
 const story=b.season.story();assert.equal((await story.open()).ok,false);b.season.ep1Done();a.close();b.close();
 const c=await win();assert.deepEqual(await c.choose('remote'),{ok:true});assert.deepEqual(c.season.cell(),IS('start'));
 // 먼저 떠 있어 아무것도 모르던 창에서 골라도, 그사이 닫힌 창이 적어 둔 것을 덮어쓰지 않는다
 const other=accountServer(),shared=memory();seed(other,{scenes:[]});const open=async()=>{const one=await openWindow({server:other,storage:shared,clock});t.after(()=>one.close());return one;};
 const d=await open(),e=await open();await split(d);await e.port.flush().catch(()=>{});d.season.ep1Done();d.close();assert.equal(kept(shared).length,1);
 assert.deepEqual(await e.choose('remote'),{ok:true});assert.deepEqual(e.season.cell(),IS('start'));assert.deepEqual(kept(shared),[]);
 // 저장 공간이 없어 한 창이 못 적은 지원서도, 다른 창이 제 것을 적으며 함께 적는다
 const s=await stage(t),disk=memory(),one=await s.win(disk),two=await s.win(disk),first=await upTo(one,2);await one.port.flush();
 disk.full='pending';assert.deepEqual(await first.apply(NOCTIN),{result:'failed',reason:'저장못함'});disk.full=false;one.close();
 await two.season.recheck();await two.port.flush();assert.equal(s.saved().season1.team,'noctin');assert.deepEqual(two.sent,APPLIED);
});
test('하던 판의 자리: 다시 하던 판이 계정에 닿은 뒤 다른 기기의 묵은 기록이 덮어 지워도, 하던 창에서 고르면 하던 자리부터 이어진다',async t=>{
 const s=await stage(t),a=await s.win();await (await upTo(a,5)).finish();await a.port.flush();const done=s.saved();
 const again=await upTo(a,2);await a.port.flush();assert.equal(s.saved().season1.run.day,2);
 s.server.put('acc-a',()=>mark(done));   // 다시 하기 전의 기록을 쥔 기기가 제 기록을 골랐다
 await again.sceneEnd({scene:2});assert.deepEqual(await a.season.recheck(),WAIT('고를것있음'));assert.deepEqual(await a.choose('remote'),{ok:true});
 assert.deepEqual(a.season.cell(),IS('continue',3));await again.sceneEnd({scene:3,dream:'idol'});await again.sceneEnd({scene:4});await a.port.flush();assert.equal(s.saved().season1.run.day,5);
 assert.deepEqual(await again.finish(),{result:'account'});assert.deepEqual(a.season.cell(),IS('done'));assert.equal(s.saved().season1.epDone.s1e02,done.season1.epDone.s1e02);
});
test('하던 판의 자리: 서버가 본 적 없는 다시 하기는 고른 기록에 마친 때가 있어도 이어지고, 서버에 닿았던 다시 하기를 다른 기기가 끝냈으면 되살리지 않는다',async t=>{
 const s=await stage(t),a=await s.win();await (await upTo(a,5)).finish();await a.port.flush();
 a.link.down=true;const again=a.season.story();assert.equal((await again.open()).run.again,true);await again.sceneEnd({scene:1});
 s.server.put('acc-a',mark);a.link.down=false;assert.deepEqual(await a.season.recheck(),WAIT('고를것있음'));assert.deepEqual(await a.choose('remote'),{ok:true});assert.deepEqual(a.season.cell(),IS('continue',2));
 // 이제 서버에 2번 자리가 있다. 다른 기기가 그 판을 끝낸 뒤, 끊긴 채 3번까지 갔던 이 창이 돌아온다
 await a.port.flush();assert.equal(s.saved().season1.run.day,2);const b=await s.win();a.link.down=true;await again.sceneEnd({scene:2});
 const last=b.season.story();assert.equal((await last.open()).run.scene,2);for(const scene of [2,3,4])await last.sceneEnd({scene,dream:'idol'});assert.equal((await last.finish()).result,'account');
 a.link.down=false;assert.deepEqual(await a.season.recheck(),WAIT('고를것있음'));assert.deepEqual(await a.choose('remote'),{ok:true});assert.deepEqual(a.season.cell(),IS('done'));assert.equal(s.saved().season1.run,null);
});
test('하던 판의 자리: 끊긴 채 끝내고 창을 닫은 뒤, 자리가 남은 계정의 기록을 골라도 「2화 끝」이고 다시 하면 첫 장면부터다',async t=>{
 for(const replay of [false,true]){
  const s=await stage(t),storage=memory(),a=await s.win(storage);if(replay)await (await upTo(a,5)).finish();const story=await upTo(a,5);await a.port.flush();
  a.link.down=true;assert.deepEqual(await story.finish(),{result:'device'});a.close();s.server.put('acc-a',mark);assert.equal(s.saved().season1.run.day,5);
  const b=await s.win(storage);assert.deepEqual(b.season.cell(),WAIT('고를것있음'));assert.deepEqual(await b.choose('remote'),{ok:true});
  assert.deepEqual(b.season.cell(),IS('done'));await b.port.flush();assert.ok(s.saved().season1.epDone.s1e02>0);assert.equal(s.saved().season1.run,null);assert.equal(s.saved().later,'다른 기기');
  const again=b.season.story();assert.deepEqual((await again.open()).run,{scene:1,dream:'idol',again:true});
 }
});
test('하던 판의 자리: 갈린 채 창을 닫아도, 다른 기기가 끝낸 다시 하기는 새 창에서 되살아나지 않는다',async t=>{
 const s=await stage(t),storage=memory(),a=await s.win(storage);await (await upTo(a,5)).finish();const again=await upTo(a,2);await a.port.flush();
 const b=await s.win(),last=await upTo(b,5);a.link.down=true;await again.sceneEnd({scene:2});assert.equal((await last.finish()).result,'account');
 a.link.down=false;assert.deepEqual(await a.season.recheck(),WAIT('고를것있음'));assert.deepEqual(await again.sceneEnd({scene:3,dream:'idol'}),{ok:false});a.close();
 const c=await s.win(storage);assert.deepEqual(await c.choose('remote'),{ok:true});assert.deepEqual(c.season.cell(),IS('done'));assert.equal(c.progress.season1().run,null);
});
test('하던 판의 자리: 끊긴 채 두 판을 끝낸 뒤 첫 판의 자리가 남은 기록을 골라도, 끝낸 판이 되살아나지 않는다',async t=>{
 const s=await stage(t),a=await s.win(),story=await upTo(a,5);await a.port.flush();a.link.down=true;
 assert.deepEqual(await story.finish(),{result:'device'});const again=await upTo(a,5);assert.deepEqual(await again.finish(),{result:'device'});assert.equal(s.saved().season1.run.day,5);
 s.server.put('acc-a',mark);a.link.down=false;assert.deepEqual(await a.season.recheck(),WAIT('고를것있음'));assert.deepEqual(await a.choose('remote'),{ok:true});
 assert.deepEqual(a.season.cell(),IS('done'));await a.port.flush();assert.equal(s.saved().season1.run,null);assert.ok(s.saved().season1.epDone.s1e02>0);
});

test('하던 판의 자리: 고른 기록에 자리가 없으면 이번 자리를, 같은 판이면 더 나아간 쪽을 두고, 다른 판이면 건드리지 않는다',async t=>{
 const at=async change=>{
  const s=await stage(t),a=await s.win(),story=await upTo(a,4);await a.port.flush();
  s.server.put('acc-a',now=>mark({...now,season1:{...now.season1,run:change(now.season1.run)}}));
  await story.sceneEnd({scene:4});await story.sceneEnd({scene:2});   // 늦게 온 지난 장면의 끝은 든 자리를 되돌리지 않는다
  assert.deepEqual(await a.season.recheck(),WAIT('고를것있음'));await a.choose('remote');await a.port.flush();
  return {run:s.saved().season1.run,cell:a.season.cell()};
 };
 let got=await at(()=>null);assert.equal(got.run.day,5);assert.deepEqual(got.cell,IS('continue',5));
 got=await at(run=>({...run,day:2}));assert.equal(got.run.day,5,'같은 판이면 더 나아간 쪽');
 got=await at(run=>({...run,day:5,note:'그대로'}));assert.equal(got.run.note,'그대로');
 const other={ep:'s1e02',day:1,dream:'actor',again:false,at:777};got=await at(()=>other);assert.deepEqual(got.run,other,'다른 판은 그대로');assert.deepEqual(got.cell,IS('continue',1));
});
test('하던 판의 자리: 고르지 않은 계정 기록이 같은 판을 더 나아가 있으면, 이 기기의 기록을 골라도 더 나아간 자리가 남는다',async t=>{
 const s=await stage(t),a=await s.win(),b=await s.win(memory()),story=await upTo(a,1);await a.port.flush();
 await upTo(b,4);await b.port.flush();assert.equal(s.saved().season1.run.day,4,'b가 같은 판을 4번 장면까지 갔다');
 a.link.down=true;assert.deepEqual(await story.sceneEnd({scene:1}),{ok:true});a.link.down=false;   // a는 끊긴 채 2번 자리를 이 기기에만 적었다
 await assert.rejects(a.port.flush(),{code:'REVISION_CONFLICT'});
 assert.deepEqual(await a.choose('local'),{ok:true});await a.port.flush();
 const {season1}=s.saved();assert.equal(season1.run.day,4);assert.ok(season1.team);assert.equal(season1.firstAudition?.dream,'idol');assert.deepEqual(a.season.cell(),IS('continue',4));
});
test('하던 판의 자리: 고른 기록에 다른 판이 있으면 고르지 않은 쪽의 판은 놓아, 고른 판이 다른 곳에서 끝난 뒤에도 되살아나지 않는다',async t=>{
 const s=await stage(t),a=await s.win(),b=await s.win(memory());
 a.link.down=true;const mine=a.season.story();assert.equal((await mine.open()).ok,true);await mine.sceneEnd({scene:1});   // a는 끊긴 채 제 판을 열어 2번 자리까지 왔다
 const theirs=await upTo(b,2);await b.port.flush();   // b는 그사이 다른 판을 열었다
 a.link.down=false;await assert.rejects(a.port.flush(),{code:'REVISION_CONFLICT'});
 assert.deepEqual(await a.choose('remote'),{ok:true});assert.deepEqual(a.season.cell(),IS('continue',2));
 assert.equal((await theirs.apply(NOCTIN)).result,'account');for(const scene of [3,4])await theirs.sceneEnd({scene,dream:'idol'});assert.equal((await theirs.finish()).result,'account');
 assert.deepEqual(await a.season.recheck(),IS('done'));await a.port.flush();assert.equal(s.saved().season1.run,null);
});
test('고르다 끊김: 고른 값이 보낼 목록에 적힌 뒤 끊긴 오류에는 applied가 붙고, 서버 기록을 받다가 끊기면 붙지 않는다',async t=>{
 for(const when of ['load','mutate']){
  const s=await stage(t),a=await s.win(),before=s.saved();await upTo(a,2);await a.port.flush();const was=facts(s.saved());
  s.server.put('acc-a',()=>mark(before));await split(a,now=>now);
  s.server.gate=async({kind})=>{if(kind===when)throw Object.assign(Error('NETWORK'),{code:'NETWORK'});};
  const error=await a.season.resolve('local').then(()=>null,cause=>cause);s.server.gate=null;
  assert.ok(error,when);assert.equal(error.applied===true,when==='mutate',when);
  if(when==='mutate'){assert.ok(a.port.status().pending>0,'고른 값은 보낼 목록에 있다');await a.port.flush();assert.deepEqual(facts(s.saved()),was);}
 }
});
test('하던 판의 자리: 고르기에서 놓은 판은 같은 기기의 다른 창이 그 판을 든 채 열려 있어도 되살아나지 않는다',async t=>{
 const s=await stage(t),disk=memory(),a=await s.win(disk),b=await s.win(memory());
 a.link.down=true;const mine=a.season.story();assert.equal((await mine.open()).ok,true);await mine.sceneEnd({scene:1});   // a는 끊긴 채 제 판을 열었다
 const theirs=await upTo(b,2);await b.port.flush();   // b는 그사이 다른 판을 열었다
 a.link.down=false;await assert.rejects(a.port.flush(),{code:'REVISION_CONFLICT'});assert.deepEqual(await a.season.recheck(),WAIT('고를것있음'));
 const a2=await s.win(disk);assert.deepEqual(await a2.season.recheck(),WAIT('고를것있음'));   // 같은 기기의 다른 창이 a의 판을 든 채 열려 있다
 assert.deepEqual(await a.choose('remote'),{ok:true});
 assert.equal((await theirs.apply(NOCTIN)).result,'account');for(const scene of [3,4])await theirs.sceneEnd({scene,dream:'idol'});assert.equal((await theirs.finish()).result,'account');
 assert.deepEqual(await a2.season.recheck(),IS('done'));await a2.season.settle();await a2.port.flush();assert.equal(s.saved().season1.run,null);
 assert.deepEqual(await a.season.recheck(),IS('done'));await a.port.flush();assert.equal(s.saved().season1.run,null);
});
test('하던 판의 자리: 이 창이 든 판이 고른 이 기기의 기록에도 있는데 계정 기록에서는 그 판이 끝나고 새 판이 열려 있으면, 고른 뒤 자리는 새 판이다',async t=>{
 const s=await stage(t),a=await s.win(),b=await s.win(memory()),story=await upTo(a,3);await a.port.flush();const A=a.progress.season1().run;
 // 다른 기기가 그 판을 이어 끝내고 새 판을 열었다
 const theirs=b.season.story();assert.equal((await theirs.open()).run.scene,3);await theirs.sceneEnd({scene:3,dream:'idol'});await theirs.sceneEnd({scene:4});assert.equal((await theirs.finish()).result,'account');
 await upTo(b,2);await b.port.flush();const B=s.saved().season1.run;assert.deepEqual([s.saved().season1.runsOver,B.again,B.day],[[A.at],true,2]);
 // 판 A를 든 이 창은 그것을 모른 채 3번 장면을 마쳤고, 그 쓰기가 갈렸다
 assert.deepEqual(await story.sceneEnd({scene:3,dream:'idol'}),{ok:true});await assert.rejects(a.port.flush(),{code:'REVISION_CONFLICT'});assert.equal(a.progress.season1().run.at,A.at,'고를 이 기기의 기록에도 판 A가 있다');
 assert.deepEqual(await a.choose('local'),{ok:true});await a.port.flush();
 assert.equal(s.saved().season1.run?.at,B.at,'새 판이 사라지지 않는다');assert.deepEqual(s.saved().season1.runsOver,[A.at]);assert.deepEqual(a.season.cell(),IS('continue',2));
});
test('하던 판의 자리: 든 판이 이 기기에 적어 둔 칸에서 끝난 판이면 그 자리에서 놓고, 그 칸의 열린 판을 받아 적는다',async t=>{
 const s=await stage(t),disk=memory(),a=await s.win(disk);await upTo(a,4);const A=a.progress.season1().run;assert.ok(a.port.status().pending>0,'4번 자리는 아직 보내지 않았다');
 // 같은 기기의 다른 창이 판 A를 끝내고 새 판 B를 든 채, 기록에 적지 못한 것을 이 기기에 적어 두고 닫혔다
 const B={ep:'s1e02',day:2,dream:'idol',again:true,at:A.at+500};
 disk.setItem('synk.world.season1.kept.v2:acc-a:other',JSON.stringify({version:2,ep1:null,made:null,opened:null,done:A.at+400,first:null,run:B,over:[A.at],application:null}));
 assert.deepEqual(await a.season.settle(),{ok:true});await a.port.flush();
 const {season1}=s.saved();assert.deepEqual([season1.run?.at,season1.runsOver,season1.epDone.s1e02],[B.at,[A.at],A.at+400],'끝난 판은 놓고 새 판이 자리에 남는다');
 assert.deepEqual(a.season.cell(),IS('continue',2));assert.deepEqual(kept(disk),[]);
});
test('하던 판의 자리: 이 창과 고른 기록의 판이 남으면 계정 기록의 판은 이 기기의 놓은 판이 되어, 그 판을 든 같은 기기의 다른 창이 남은 판이 끝난 뒤에도 되살리지 않는다',async t=>{
 const s=await stage(t),disk=memory(),a=await s.win(disk),b=await s.win(disk);
 await upTo(b,2);await b.port.flush();const A=s.saved().season1.run;   // b가 판 A를 열어 계정에 닿았다
 a.link.down=true;const mine=a.season.story();assert.equal((await mine.open()).ok,true);await mine.sceneEnd({scene:1});   // a는 그 기록을 받기 전에 끊긴 채 판 B를 열었다
 const B=a.progress.season1().run;assert.notEqual(B.at,A.at);
 a.link.down=false;await assert.rejects(a.port.flush(),{code:'REVISION_CONFLICT'});
 assert.deepEqual(await a.choose('local'),{ok:true});await a.port.flush();assert.equal(s.saved().season1.run.at,B.at);
 assert.deepEqual(JSON.parse(disk.getItem('synk.world.season1.dropped.v1:acc-a')),[A.at],'계정 기록의 판 A는 이 기기의 놓은 판이다');
 assert.equal((await mine.apply(NOCTIN)).result,'account');for(const scene of [3,4])await mine.sceneEnd({scene,dream:'idol'});assert.equal((await mine.finish()).result,'account');
 // 판 A를 든 채 열려 있던 b가 다시 보아도 판 A를 되살리지 않는다
 assert.deepEqual(await b.season.recheck(),IS('done'));await b.season.settle();await b.port.flush();assert.equal(s.saved().season1.run,null);
});
// 기기 X가 계정의 판 R을 열어 하는 사이(R을 든 채 창이 열려 있고 보낼 것은 없다), 기기 Y는 끊긴 채 다른 판 S를 열어 갈린다
async function twoRuns(t){
 const s=await stage(t),x=await s.win(memory()),y=await s.win(memory());
 const theirs=await upTo(x,2);await x.port.flush();const R=s.saved().season1.run;
 y.link.down=true;const mine=y.season.story();assert.equal((await mine.open()).ok,true);await mine.sceneEnd({scene:1});const S=y.progress.season1().run;assert.notEqual(S.at,R.at);
 y.link.down=false;await assert.rejects(y.port.flush(),{code:'REVISION_CONFLICT'});
 return {s,x,y,theirs,mine,R,S};
}
test('하던 판의 자리: 다른 기기가 계정의 판을 든 채 열려 있을 때 「이 기기」를 고르면 놓은 그 판이 계정 기록에 적혀, 그 기기가 다시 받고 이어 적어도 되살아나지 않는다',async t=>{
 const {s,x,y,theirs,mine,R,S}=await twoRuns(t);
 assert.deepEqual(await y.choose('local'),{ok:true});await y.port.flush();
 assert.deepEqual([s.saved().season1.run?.at,s.saved().season1.runsDropped],[S.at,[R.at]],'놓은 판 R이 계정 기록에 적힌다');
 assert.equal((await mine.apply(NOCTIN)).result,'account');for(const scene of [3,4])await mine.sceneEnd({scene,dream:'idol'});assert.equal((await mine.finish()).result,'account');   // Y가 S를 끝냈다
 // R을 든 채 열려 있던 X가 기록을 다시 받고, 그 판을 이어 적으려 해도 R은 자리로 돌아오지 않는다
 assert.deepEqual(await x.season.recheck(),IS('done'));assert.deepEqual(await x.season.settle(),{ok:true});
 assert.deepEqual(await theirs.sceneEnd({scene:2}),{ok:true});await x.port.flush();
 assert.equal(s.saved().season1.run,null);assert.deepEqual(s.saved().season1.runsDropped,[R.at]);assert.deepEqual(x.season.cell(),IS('done'),'내 길의 2화 칸이 R을 이어 하기로 내지 않는다');
});
test('하던 판의 자리: 「계정」을 고르면 놓은 판을 계정 기록에 적지 않아, 고르기 때문에 계정 기록이 바뀌지 않는다',async t=>{
 const {s,y,R}=await twoRuns(t),before=JSON.stringify(s.saved());
 assert.deepEqual(await y.choose('remote'),{ok:true});await y.port.flush();
 assert.equal(JSON.stringify(s.saved()),before,'계정 기록에 아무것도 더 적지 않는다');assert.equal(s.saved().season1.runsDropped,undefined);
 assert.deepEqual(y.season.cell(),IS('continue',R.day),'Y는 계정의 판 R을 이어 한다');
});
test('하던 판의 자리: 「이 기기」를 골라 보내다 끊긴 뒤 「계정」을 다시 누르면, 앞 고르기가 놓은 계정의 판이 자리에 남고 놓은 판으로 적히지 않는다',async t=>{
 const {s,y,R,S}=await twoRuns(t),{epoch}=y.life;
 s.server.gate=async({kind})=>{if(kind==='mutate')throw Object.assign(Error('NETWORK'),{code:'NETWORK'});};
 const error=await y.season.resolve('local').then(()=>null,cause=>cause);s.server.gate=null;
 assert.equal(error?.applied,true,'판 R을 놓은 「이 기기」의 고른 값은 보낼 목록에 적힌 뒤 끊겼다');assert.equal(y.port.choosing(),true);
 assert.ok(y.life.remount(epoch));await y.season.settle();   // 셸처럼 고른 기록으로 다시 세운다
 assert.deepEqual(await y.choose('remote'),{ok:true});await y.port.flush();
 const {season1}=s.saved();assert.deepEqual([season1.run?.at,season1.runsDropped??[]],[R.at,[]],'계정의 판 R이 남고 놓은 판으로 적히지 않는다');
 assert.deepEqual(JSON.parse(y.storage.getItem('synk.world.season1.dropped.v1:acc-a')),[S.at],'이 기기에는 판 S만 놓는다');
 assert.deepEqual(y.season.cell(),IS('continue',R.day));
});
test('하던 판의 자리: 놓은 판이 열린 옛 화면의 기록을 다시 골라도 그 판은 자리로 돌아오지 않고, 내 길의 2화 칸도 그 판을 이어 하기로 내지 않는다',async t=>{
 const s=await stage(t),disk=memory(),a=await s.win(disk),b=await s.win(memory());
 a.link.down=true;const mine=a.season.story();assert.equal((await mine.open()).ok,true);await mine.sceneEnd({scene:1});   // a는 끊긴 채 판 A를 열었다
 const old=JSON.parse(a.progress.savedText()),A=old.season1.run;
 await upTo(b,2);await b.port.flush();const B=s.saved().season1.run;   // b는 그사이 판 B를 열었다
 a.link.down=false;await assert.rejects(a.port.flush(),{code:'REVISION_CONFLICT'});
 assert.deepEqual(await a.choose('remote'),{ok:true});assert.deepEqual(JSON.parse(disk.getItem('synk.world.season1.dropped.v1:acc-a')),[A.at],'판 A는 이 기기의 놓은 판이다');
 // 다른 기기의 옛 화면이 판 A가 열린 그 기록을 다시 골라 계정에 적었다
 s.server.put('acc-a',()=>mark(old));
 const c=await s.win(disk);assert.equal(c.progress.season1().run.at,A.at,'이 기기의 새 창이 읽은 기록에 판 A가 열려 있다');
 assert.deepEqual(c.season.cell(),IS('start'),'내 길의 2화 칸은 놓은 판을 이어 하기로 내지 않는다');
 // 이 기기에서도 그 기록을 다시 고른다
 a.progress.selectTutor('marin');await assert.rejects(a.port.flush(),{code:'REVISION_CONFLICT'});
 assert.deepEqual(await a.choose('remote'),{ok:true});await a.port.flush();
 assert.equal(s.saved().season1.run?.at,B.at,'놓은 판은 자리로 돌아오지 않는다');assert.deepEqual(a.season.cell(),IS('continue',2));
});
test('하던 판의 자리: 이 창이 든 판이 고른 기록에서 끝나 있고 같은 기기의 다른 창이 적어 둔 칸에 새 판이 있으면, 고른 뒤 자리는 그 새 판이다',async t=>{
 const s=await stage(t),disk=memory(),a=await s.win(disk),b=await s.win(memory());await upTo(a,4);await a.port.flush();const A=a.progress.season1().run;
 const theirs=b.season.story();assert.equal((await theirs.open()).run.scene,4);await theirs.sceneEnd({scene:4});assert.equal((await theirs.finish()).result,'account');   // 다른 기기가 그 판을 이어 끝냈다
 await split(a,now=>now);   // 판 A를 든 a의 쓰기가 갈렸다
 // 같은 기기의 다른 창은 새 판 B를 든 채, 기록에 적지 못한 것을 이 기기에 적어 두었다
 const B={ep:'s1e02',day:2,dream:'idol',again:true,at:A.at+500};
 disk.setItem('synk.world.season1.kept.v2:acc-a:other',JSON.stringify({version:2,ep1:null,made:null,opened:null,done:null,first:null,run:B,over:[],application:null}));
 assert.deepEqual(await a.choose('remote'),{ok:true});await a.port.flush();
 const {season1}=s.saved();assert.deepEqual([season1.run?.at,season1.runsOver],[B.at,[A.at]],'끝난 판은 놓고 새 판이 자리에 남는다');assert.deepEqual(a.season.cell(),IS('continue',2));assert.deepEqual(kept(disk),[]);
});
test('하던 판의 자리: 이 창이 든 판을 이 기기의 뒤 칸이 끝낸 판으로 적었으면, 앞 칸에 열린 새 판이 읽는 차례와 상관없이 고른 뒤 자리에 남는다',async t=>{
 const s=await stage(t),disk=memory(),a=await s.win(disk);await upTo(a,4);await a.port.flush();const A=a.progress.season1().run;   // a는 판 A를 들고 있다
 // 같은 기기의 다른 창들이 적어 둔 칸: 먼저 적힌 칸에는 새 판 B가 열려 있고, 뒤에 적힌 칸에는 판 A를 끝낸 것이 있다
 const entry=fields=>JSON.stringify({version:2,ep1:null,made:null,opened:null,done:null,first:null,run:null,over:[],application:null,...fields});
 const B={ep:'s1e02',day:2,dream:'idol',again:true,at:A.at+500};
 disk.setItem('synk.world.season1.kept.v2:acc-a:one',entry({run:B}));disk.setItem('synk.world.season1.kept.v2:acc-a:two',entry({over:[A.at],done:A.at+400}));
 await split(a);assert.deepEqual(await a.choose('remote'),{ok:true});await a.port.flush();
 const {season1}=s.saved();assert.deepEqual([season1.run?.at,season1.runsOver],[B.at,[A.at]],'끝난 판 A는 놓고 새 판 B가 자리에 남는다');assert.ok(season1.epDone?.s1e02>0);
 assert.deepEqual(a.season.cell(),IS('continue',2));assert.deepEqual(kept(disk),[]);
});
test('하던 판의 자리: 고르지 않은 쪽의 같은 판이 고른 기록보다 더 나아가 있으면, 이 창이 다른 판을 들고 있어도 그 판의 가장 나아간 장면이 자리로 남는다',async t=>{
 const s=await stage(t),disk=memory(),a=await s.win(disk),b=await s.win(disk);
 const theirs=await upTo(b,3);await b.port.flush();const R=s.saved().season1.run;assert.deepEqual([R.day,s.saved().season1.firstAudition??null],[3,null],'계정 기록: 판 R의 3번 자리, 지원서는 있고 첫 오디션은 없다');
 a.link.down=true;assert.equal((await a.season.story().open()).ok,true);const S=a.progress.season1().run;assert.notEqual(S.at,R.at);   // a는 그 기록을 받기 전에 끊긴 채 다른 판 S를 열었다
 b.link.down=true;await theirs.sceneEnd({scene:3,dream:'idol'});await theirs.sceneEnd({scene:4});   // b는 끊긴 채 판 R을 5번 자리까지 했다(이 기기의 기록)
 a.link.down=false;await assert.rejects(a.port.flush(),{code:'REVISION_CONFLICT'});
 assert.deepEqual(await a.choose('remote'),{ok:true});await a.port.flush();
 const {season1}=s.saved();assert.deepEqual([season1.run?.at,season1.run?.day,season1.firstAudition?.dream],[R.at,5,'idol'],'같은 판의 가장 나아간 장면이다');assert.deepEqual(a.season.cell(),IS('continue',5));
});
test('하던 판의 자리: 이 창이 다른 판을 들고 있어도, 이 기기의 칸에 고른 기록과 같은 판이 더 나아가 있으면 그 판의 가장 나아간 장면이 자리로 남는다',async t=>{
 const s=await stage(t),disk=memory(),a=await s.win(disk),b=await s.win(memory());
 await upTo(b,3);await b.port.flush();const R=s.saved().season1.run;assert.deepEqual([R.day,s.saved().season1.firstAudition??null],[3,null],'계정 기록: 판 R의 3번 자리, 첫 오디션은 없다');
 a.link.down=true;assert.equal((await a.season.story().open()).ok,true);const S=a.progress.season1().run;assert.notEqual(S.at,R.at);   // a는 그 기록을 받기 전에 끊긴 채 다른 판 S를 들었다
 // 같은 기기의 다른 창이 판 R을 5번 자리까지 하고 첫 오디션을 본 것을 이 기기에 적어 두었다
 disk.setItem('synk.world.season1.kept.v2:acc-a:other',JSON.stringify({version:2,ep1:null,made:null,opened:null,done:null,first:{dream:'idol',at:R.at+300},run:{...R,day:5},over:[],application:null}));
 a.link.down=false;await assert.rejects(a.port.flush(),{code:'REVISION_CONFLICT'});
 assert.deepEqual(await a.choose('remote'),{ok:true});await a.port.flush();
 const {season1}=s.saved();assert.deepEqual([season1.run?.at,season1.run?.day,season1.firstAudition?.dream],[R.at,5,'idol'],'칸에 적힌 판 R의 5번 자리다');assert.deepEqual(a.season.cell(),IS('continue',5));assert.deepEqual(kept(disk),[]);
});
test('하던 판의 자리: 고른 기록에 2화를 마친 때가 있으면, 자리가 비어 있어도 이번 자리를 되돌려 적지 않는다',async t=>{
 // 다른 기기가 같은 판을 먼저 끝냈다. 이 창은 4번 장면까지 하고 있었다
 const s=await stage(t),a=await s.win(),story=await upTo(a,4);await a.port.flush();
 const b=await s.win(),last=b.season.story();assert.equal((await last.open()).run.scene,4);await last.sceneEnd({scene:4});assert.equal((await last.finish()).result,'account');const done=s.saved().season1.epDone.s1e02;
 await story.sceneEnd({scene:4});assert.deepEqual(await a.season.recheck(),WAIT('고를것있음'));
 assert.deepEqual(await a.choose('remote'),{ok:true});await a.port.flush();
 assert.equal(s.saved().season1.run,null);assert.deepEqual(a.season.cell(),IS('done'),'끝낸 판이 「이어 하기」로 되살아나지 않는다');
 // 이 창이 마저 해 끝내도 처음 마친 때는 그대로다
 assert.deepEqual(await story.sceneEnd({scene:4}),{ok:true});assert.equal(s.saved().season1.run,null);assert.deepEqual(await story.finish(),{result:'account'});assert.equal(s.saved().season1.epDone.s1e02,done);
});
test('하던 판의 자리: 끊긴 채 끝낸 판을 곧바로 다시 하다 갈려도, 끝낸 판이 되살아나지 않고 다시 하던 판이 이어진다',async t=>{
 const s=await stage(t),a=await s.win(),story=await upTo(a,5);await a.port.flush();
 a.link.down=true;assert.deepEqual(await story.finish(),{result:'device'});
 const again=a.season.story();assert.deepEqual((await again.open()).run,{scene:1,dream:'idol',again:true});await again.sceneEnd({scene:1});
 s.server.put('acc-a',mark);a.link.down=false;assert.deepEqual(await a.season.recheck(),WAIT('고를것있음'));
 assert.deepEqual(await a.choose('remote'),{ok:true});assert.deepEqual(a.season.cell(),IS('continue',2));
 await a.port.flush();const {season1}=s.saved();assert.ok(season1.epDone.s1e02>0);assert.deepEqual([season1.run.again,season1.run.day],[true,2]);
});
test('든 것: 서버 기록에서 본 뒤에는 놓아, 다른 기기가 비운 자리를 되살리지 않는다',async t=>{
 const s=await stage(t),a=await s.win();await upTo(a,4);await a.port.flush();await a.season.recheck();
 s.server.put('acc-a',now=>mark({...now,season1:{...now.season1,run:null}}));
 assert.deepEqual(await a.season.recheck(),IS('start'));assert.deepEqual(await a.season.settle(),{ok:true});assert.equal(s.saved().season1.run,null);
 // 끝까지 마쳐 모두 서버에 닿았으면 남은 것이 없다. 그 뒤 계정의 기록이 비워져도 이 창이 되살리지 않고, 다른 까닭으로 갈려도 못 적은 것이 있다고 하지 않는다
 const u=await stage(t),b=await u.win(),blank=u.saved();await (await upTo(b,5)).finish();await b.port.flush();assert.deepEqual(await b.season.settle(),{ok:true});
 u.server.put('acc-a',()=>mark({...blank,arrival:null}));assert.deepEqual(await b.season.recheck(),IS('locked'));await b.port.flush();assert.deepEqual([u.saved().season1??null,u.saved().arrival??null],[null,null]);
 await split(b);assert.deepEqual(await b.season.settle(),{ok:true});assert.deepEqual(kept(b.storage),[]);
});

test('못 적은 것: 한 기기의 두 창이 서로 적어 둔 것을 늦게 보아도, 한쪽이 다른 쪽을 덮거나 지우지 않는다',async t=>{
 const s=await stage(t),disk=memory(),one=lagged(disk),two=lagged(disk),a=await s.win(disk,one),b=await s.win(disk,two),story=await upTo(a,4);await a.port.flush();
 await split(a);two.freeze();   // 이제 b는 a가 이 기기에 적는 것을 보지 못한다
 assert.deepEqual(await story.finish(),{result:'choose'});assert.equal(kept(disk).length,1,'a는 기록에 적지 못한 2화 마침을 이 기기에 적어 두었다');
 b.season.ep1Done();assert.equal(kept(disk).filter(key=>!kept(two).includes(key)).length,1,'b는 a의 칸을 보지 못한 채 제 것을 적거나 지웠다');
 two.thaw();a.close();b.close();
 const c=await s.win(disk);assert.deepEqual(await c.choose('remote'),{ok:true});await c.port.flush();
 const {season1}=s.saved();assert.ok(season1.epDone?.s1e02>0,'a가 적어 둔 2화 마침이 남는다');assert.equal(season1.run??null,null);assert.deepEqual(c.season.cell(),IS('done'));assert.deepEqual(kept(disk),[]);
});
test('못 적은 것: 이 기기에 적어 둔 칸이 여럿이면, 2화를 처음 연 때는 읽는 차례와 상관없이 이른 쪽이 남는다',async t=>{
 const s=await stage(t),storage=memory(),entry=opened=>JSON.stringify({version:2,ep1:null,made:null,opened,done:null,first:null,run:null,over:[],application:null});
 storage.setItem('synk.world.season1.kept.v2:acc-a:later',entry(9000));storage.setItem('synk.world.season1.kept.v2:acc-a:earlier',entry(7000));
 const a=await s.win(storage);assert.deepEqual(await a.season.settle(),{ok:true});await a.port.flush();
 assert.equal(s.saved().season1.epOpen.s1e02,7000);assert.deepEqual(kept(storage),[]);
});
test('못 적은 것: 이 기기의 칸에 적힌 놓은 판이 계정 기록의 놓은 판 마흔 개 밖이면 들지 않아, 갈린 동안에도 못 적은 것으로 남지 않는다',async t=>{
 const s=await stage(t,{season:{ep1DoneAt:2000,runsDropped:Array.from({length:40},(_,n)=>90000+n)}}),disk=memory();
 disk.setItem('synk.world.season1.kept.v2:acc-a:old',JSON.stringify({version:2,ep1:null,made:null,opened:null,done:null,first:null,run:null,over:[],dropped:[5000],application:null}));   // 마흔 개보다 오래된 놓은 판
 const a=await s.win(disk);assert.deepEqual(kept(disk),[],'창을 열며 칸을 읽고 지웠다');
 await split(a);assert.deepEqual(await a.season.settle(),{ok:true},'곧바로 갈려도 적지 못한 것이 없다');assert.deepEqual(kept(disk),[]);
 assert.equal(s.saved().season1.runsDropped.includes(5000),false);
});
test('못 적은 것: 갈린 채 낸 지원서는 부르는 말까지 새로 연 창에서 그대로 적힌다',async t=>{
 const s=await stage(t,{over:{call:null}}),storage=memory(),a=await s.win(storage),story=await upTo(a,2);await a.port.flush();await split(a);
 assert.deepEqual(await story.apply(RIVET),{result:'choose'});a.close();
 const b=await s.win(storage);assert.deepEqual(await b.choose('remote'),{ok:true});await b.port.flush();
 const [team,addr,call]=set(s.saved());assert.equal(call,'누나');assert.ok(team&&addr);assert.deepEqual(b.sent,APPLIED);
});
test('못 적은 것: 끝냈지만 마침을 적지 못해 자리에 남은 판은, 같은 기기의 다른 창이 그 기록으로 열면 마친 때를 적지 않고 마지막 장면부터 다시 연다',async t=>{
 const s=await stage(t),disk=memory(),a=await s.win(disk),b=await s.win(disk),story=await upTo(a,5);await a.port.flush();
 disk.full='pending';assert.deepEqual(await story.finish({t2:true,tr:true}),{result:'failed',reason:'저장못함'});disk.full=false;
 assert.equal(kept(disk).length,1,'끝낸 것은 이 기기에 적어 두었다');assert.deepEqual(a.season.cell(),IS('continue',5));a.close();
 const last=b.season.story(),opened=await last.open();
 assert.deepEqual([opened.run.scene,opened.done],[5,false],'마지막 장면부터 다시 연다');assert.equal(b.progress.season1().epDone.s1e02,undefined,'마친 때만 적히지 않는다');
 assert.deepEqual(b.season.cell(),IS('continue',5));await b.port.flush();assert.deepEqual([s.saved().season1.epDone?.s1e02,s.saved().season1.run.day],[undefined,5]);
 assert.deepEqual(await last.finish(),{result:'account'});const {season1}=s.saved();assert.ok(season1.epDone.s1e02>0);assert.equal(season1.run,null);assert.deepEqual(b.season.cell(),IS('done'));assert.deepEqual(kept(disk),[]);
});
test('객석: 같은 기기의 두 창이 같은 판을 이어 하며 말한 줄은, 마치는 창이 장면마다 큰 쪽으로 모두 센다',async t=>{
 const s=await stage(t),disk=memory(),a=await s.win(disk),mine=a.season.story();assert.equal((await mine.open()).ok,true);
 assert.deepEqual(await mine.sceneEnd({scene:1,said:2}),{ok:true});await a.port.flush();   // a가 1번 장면에서 두 줄
 const b=await s.win(disk),theirs=b.season.story();assert.equal((await theirs.open()).run.scene,2);   // 같은 기기의 b가 같은 판을 이어 한다
 assert.equal((await theirs.apply(NOCTIN)).result,'account');await theirs.sceneEnd({scene:3,dream:'idol',said:4});await theirs.sceneEnd({scene:4,said:3});await b.port.flush();
 assert.equal((await mine.finish({t2:true,tr:true})).result,'account');assert.deepEqual(a.season.lines(),{n:9,t2:true,tr:true},'두 창이 말한 줄이 모두 앉는다');
});
/* ── 끊김 ── */
test('끊김: 서버 기록에 첫 오디션이나 마친 때가 빠진 채 끊기면 계정에 저장함이라고 하지 않고, 다시 이으면 채운다',async t=>{
 for(const [what,lose] of [['첫 오디션',season1=>({...season1,firstAudition:null})],['마친 때',season1=>({...season1,epDone:{}})]]){
  const s=await stage(t),a=await s.win(),story=await upTo(a,5);await a.port.flush();let once=false;
  s.server.gate=async({kind})=>{if(once)a.link.down=true;else if(kind==='load'&&s.saved().season1.epDone?.s1e02){once=true;s.server.put('acc-a',now=>mark({...now,season1:lose(now.season1)}));}};
  assert.deepEqual(await story.finish({t2:true,tr:true}),{result:'device'},what);assert.equal(once,true);s.server.gate=null;a.link.down=false;
  assert.deepEqual(await a.season.recheck(),IS('done'));const {season1,later}=s.saved();assert.equal(season1.firstAudition.dream,'idol',what);assert.ok(season1.epDone.s1e02>0,what);assert.equal(later,'다른 기기');
 }
});
test('끊김: 끊긴 채 열고 끝까지 해도 이 기기 기록으로 떨어지지 않고, 다시 이으면 모두 계정에 닿는다',async t=>{
 const s=await stage(t),a=await s.win(),{port}=a;s.server.down=true;
 const story=a.season.story(),opened=await story.open();assert.equal(opened.ok,true,'끊겨 있으면 이 창의 기록으로 연다');
 await story.sceneEnd({scene:1,said:1});assert.equal((await story.apply(NOCTIN)).result,'device');await story.sceneEnd({scene:3,dream:'idol',said:3});await story.sceneEnd({scene:4,said:2});assert.deepEqual(await story.finish({t2:true,tr:true}),{result:'device'});
 assert.equal(a.port,port,'통로가 그대로다');assert.equal(a.progress.status().scoped,true);assert.equal(a.ready,1);assert.deepEqual(a.calls,[]);assert.equal(s.saved().season1,undefined);
 assert.deepEqual(a.season.cell(),IS('done'));assert.deepEqual(a.season.lines(),{n:6,t2:true,tr:true});assert.ok(a.port.status().pending>0);
 s.server.down=false;assert.deepEqual(await a.season.recheck(),IS('done'));
 const {season1}=s.saved();assert.equal(season1.team,'noctin');assert.ok(season1.epDone.s1e02>0);assert.equal(season1.firstAudition.dream,'idol');assert.equal(season1.run,null);assert.equal(season1.ep1DoneAt,2000);assert.deepEqual(a.sent,APPLIED);
});
test('끊김: 셸이 받아 둔 새 기록이 있어도 끊긴 동안에는 다시 세우지 않고, 다시 이은 뒤에 맞춘다',async t=>{
 const s=await stage(t),a=await s.win();s.server.put('acc-a',mark);await a.port.retry();   // 창을 다시 볼 때 셸이 받기만 했다
 s.server.down=true;assert.deepEqual(await a.season.recheck(),IS('start'));assert.deepEqual(a.calls,[]);
 s.server.down=false;await a.season.recheck();assert.deepEqual(a.calls,['rebuilt']);assert.equal(a.progress.exportSnapshot().later,'다른 기기');
});
test('끊김: 로그인 확인이 어긋나 통로가 멎으면 고를 것이 아니라 저장하지 못함이고, 다시 저장하거나 내 길에서 다시 불러오면 계정 기록을 다시 열어 보낸다',async t=>{
 for(const how of ['다시 저장하기','다시 불러오기']){
  const s=await stage(t),a=await s.win(),story=await upTo(a,2);await a.port.flush();const {port}=a;
  s.server.refuse='UNAUTHORIZED';assert.deepEqual(await story.apply(NOCTIN),{result:'failed',reason:'읽지못함'});
  assert.deepEqual([a.season.cell(),a.calls,a.sent],[WAIT('읽지못함'),[],[]]);s.server.refuse=null;
  if(how==='다시 저장하기')assert.equal((await story.apply(NOCTIN)).result,'account');else assert.deepEqual(await a.season.recheck(),IS('continue',3));
  assert.notEqual(a.port,port,how);const {season1}=s.saved();assert.equal(season1.team,'noctin');assert.equal(season1.run.day,3);assert.deepEqual(a.sent,APPLIED,how);
 }
});
test('끊김: 끊긴 채 내고 창을 닫아도 보낼 목록이 남아, 다음에 열면 계정에 닿는다',async t=>{
 const s=await stage(t),a=await s.win(),story=await upTo(a,2);await a.port.flush();s.server.down=true;assert.equal((await story.apply(NOCTIN)).result,'device');a.close();
 s.server.down=false;const b=await s.win(a.storage);assert.equal(s.saved().season1.team,'noctin');assert.deepEqual(b.season.cell(),IS('continue',3));assert.equal((await b.season.story().open()).application.team,'noctin');
});
test('끊김: 이미 이 기기 기록으로 떨어져 있으면 열지도 냈다고도 하지 않고, 다시 이으면 계정 기록으로 이어진다',async t=>{
 const s=await stage(t),a=await s.win(),story=await upTo(a,4);await a.port.flush();s.server.down=true;await a.sign({generation:2});
 assert.equal(a.port,null);assert.equal(a.progress.status().scoped,false);assert.deepEqual(a.season.cell(),WAIT('읽지못함'));
 assert.deepEqual(await a.season.story().open(),{ok:false,reason:'읽지못함'});assert.deepEqual(await story.finish(),{result:'failed',reason:'읽지못함'});assert.deepEqual(await a.season.settle(),{ok:false});assert.equal(a.season.lines(),null,'저장하지 못한 마침은 객석에 앉히지 않는다');
 assert.equal(a.progress.season1().epDone.s1e02,undefined,'떨어진 기록에 적지 않는다');
 s.server.down=false;assert.deepEqual(await story.sceneEnd({scene:4}),{ok:false},'장면 끝은 다시 잇기를 기다리지 않는다');
 assert.deepEqual(await story.finish({t2:true,tr:true}),{result:'account'});const {season1}=s.saved();assert.equal(season1.run,null);assert.ok(season1.epDone.s1e02>0);assert.equal(a.progress.status().scoped,true);
});
test('늦은 거절: 8초가 지나 이 기기에 저장함으로 넘어간 뒤 거절이나 갈림이 오면, 마침과 내 길의 2화 칸에서 고르기 창으로 간다',async t=>{
 for(const how of ['거절','갈림']){
  const s=await stage(t),a=await s.win(),story=await upTo(a,2);await a.port.flush();
  const go=s.server.hold(),applying=follow(story.apply(NOCTIN));await settled();a.late();await applying.end;
  assert.equal(applying.value.result,'device',how);assert.deepEqual(a.sent,APPLIED);
  if(how==='거절')s.server.refuse='PLAY_DATA_TOO_LARGE';else s.server.put('acc-a',mark);
  go();await settled();
  assert.deepEqual(a.season.cell(),WAIT('고를것있음'),how);s.server.refuse=null;
  await story.sceneEnd({scene:3,dream:'idol'});await story.sceneEnd({scene:4});assert.deepEqual(await story.finish({t2:true,tr:true}),{result:'choose'},how);assert.deepEqual(a.calls,['choose'],how);
  assert.deepEqual(await a.choose('local'),{ok:true});await a.port.flush();const {season1}=s.saved();assert.equal(season1.team,'noctin',how);assert.ok(season1.epDone.s1e02>0);assert.equal(season1.run,null);assert.deepEqual(a.sent,APPLIED);
 }
});
test('고르기: 같은 기기의 다른 창이 갈림을 고르고 다 보낸 뒤 묵은 창에서 누르면 한 번에 풀려, 같은 고르기 창이 다시 뜨지 않는다',async t=>{
 const s=await stage(t),disk=memory(),a=await s.win(disk),b=await s.win(disk);
 await split(a);await assert.rejects(b.port.flush(),{code:'REVISION_CONFLICT'});   // 두 창이 함께 갈렸다
 assert.deepEqual(await b.choose('remote'),{ok:true});await b.port.flush();
 assert.deepEqual([a.port.status().phase,a.port.status().pending],['conflict',0],'a는 생활 초안이 없는데 아직 갈림을 보고 있다');assert.deepEqual(a.season.cell(),WAIT('고를것있음'));
 assert.deepEqual(await a.choose('remote'),{ok:true});
 assert.equal(a.port.status().phase,'synced');assert.deepEqual(a.season.cell(),IS('start'),'고르기 창이 다시 뜨지 않는다');
});
test('고르기: 계정 기록이 크기 제한에 닿아 합친 글에 남길 판의 자리나 끝낸 판을 적지 못하면, 고르지 않고 멈춰 계정 기록이 그대로다',async t=>{
 // 다른 기기가 계정 기록을 크기 제한(50만 자) 가까이 채웠다. 놀이 기록의 글 한 칸은 3만 2천 자까지라 3만 자씩 나눠 담고, 쓴 뒤의 길이를 꼭 맞춘다
 const crowd=(s,length,change)=>{
  const now=s.saved(),size=pad=>JSON.stringify({...change(now),pad,revision:now.revision+1}).length,pad=[];
  while(size(pad)<length-30010)pad.push('x'.repeat(30000));pad.push('');pad[pad.length-1]='x'.repeat(length-size(pad));
  s.server.put('acc-a',was=>({...change(was),pad}));assert.equal(JSON.stringify(s.saved()).length,length);
 };
 for(const lost of ['자리','끝낸 판']){
  const s=await stage(t),y=await s.win();await (await upTo(y,5)).finish();
  let R2,R3=null;
  if(lost==='자리'){y.link.down=true;await upTo(y,2);R2=y.progress.season1().run;crowd(s,499980,now=>({...now,later:'다른 기기'}));}   // 끊긴 채 다시 하는 판 R2를 열었다
  else{
   const story=await upTo(y,2);await y.port.flush();R2=s.saved().season1.run;   // 다시 하는 판 R2가 계정에 닿은 뒤
   y.link.down=true;for(const scene of [2,3,4])await story.sceneEnd({scene,dream:'idol'});assert.deepEqual(await story.finish(),{result:'device'});   // 끊긴 채 R2를 끝냈다
   R3={...R2,day:3,at:R2.at+500};crowd(s,499998,now=>({...now,later:'다른 기기',season1:{...now.season1,run:R3}}));   // 다른 기기는 새 판 R3을 열었다
  }
  y.link.down=false;await assert.rejects(y.port.flush(),{code:'REVISION_CONFLICT'});
  const before=JSON.stringify(s.saved());
  await assert.rejects(y.choose('remote'),{code:'SEASON1_FOLD_FAILED'},lost);assert.equal(JSON.stringify(s.saved()),before,`${lost}: 계정 기록이 그대로다`);
  // 반대쪽은 적을 수 있다
  assert.deepEqual(await y.choose('local'),{ok:true},lost);await y.port.flush();const {season1}=s.saved();
  if(lost==='자리'){assert.equal(season1.run?.at,R2.at);assert.deepEqual(y.season.cell(),IS('continue',2));}
  else{assert.deepEqual([season1.run?.at,season1.runsOver.includes(R2.at)],[R3.at,true]);assert.deepEqual(y.season.cell(),IS('continue',3));}
 }
});
test('다른 창에서 이미 골라 고를 것이 없으면 묻지 않고 마저 저장한다',async t=>{
 const s=await stage(t),a=await s.win(),story=await upTo(a,4),b=await s.win(a.storage);await a.port.flush();
 s.server.put('acc-a',mark);assert.deepEqual(await story.sceneEnd({scene:4}),{ok:true});await assert.rejects(a.port.flush(),{code:'REVISION_CONFLICT'});assert.deepEqual(a.season.cell(),WAIT('고를것있음'));
 await b.port.retry().catch(()=>{});await b.choose('remote');
 assert.deepEqual(await story.finish({t2:true,tr:true}),{result:'account'});assert.equal(a.calls.includes('choose'),false);assert.equal(a.calls.includes('choose:없음'),false);
 const saved=s.saved();assert.equal(saved.later,'다른 기기');assert.equal(saved.season1.run,null);assert.ok(saved.season1.epDone.s1e02>0);
});

/* ── 진짜 계정 서버 ── 형제 저장소의 놀이 계정 함수와 표를 그대로 세운다(life-progress-store.test.mjs와 같은 무대). 그 저장소가 없는 곳에서는 건너뛴다 */
const TALK=fileURLToPath(new URL('../../../../SYNK-talk/tests/lib/play-fixture.js',import.meta.url));
test('진짜 계정 서버: 한 기기에서 낸 지원서와 2화 마침이 다른 기기에서 같고, 두 기기가 갈려도 한 벌로 남는다',{skip:fs.existsSync(TALK)?false:'형제 저장소 SYNK-talk의 서버 무대가 없다'},async t=>{
 const {createPlayFixture}=createRequire(import.meta.url)(TALK);
 const fixture=await createPlayFixture();t.after(()=>fixture.close());
 const actor=await fixture.actor(),owner=(await actor.call()).accountId;
 const call=async body=>{const data=await actor.call(body);if(data.status!==200)throw Object.assign(Error(data.error.code),data.error,{status:data.status});return data;};
 const server={client:()=>({load:()=>call(),mutate:body=>call(body)})},clock={now:10000};
 const open=async()=>{const win=await openWindow({server,owner,clock});t.after(()=>win.close());return win;};
 const a=await open();a.progress.setArrival(student());await a.port.flush();
 const story=await upTo(a,5);assert.deepEqual(await story.finish({t2:true,tr:true}),{result:'account'});
 const b=await open();assert.deepEqual(b.season.cell(),IS('done'));assert.deepEqual(b.progress.season1(),a.progress.season1());
 const again=await upTo(b,5);assert.equal(b.progress.season1().run.again,true);await b.port.flush();
 // 다시 하던 판을 끝내는 순간 다른 기기의 쓰기와 갈린다
 await a.port.retry();a.life.remount(a.life.epoch);a.progress.selectTutor('marin');await a.port.flush();
 assert.deepEqual(await again.finish(),{result:'choose'});assert.deepEqual(await b.choose('remote'),{ok:true});await b.port.flush();
 const row=JSON.parse((await call()).state.records['synk.life-korean.progress.v1']);assert.equal(row.tutor.selected,'marin');assert.equal(row.season1.run,null);assert.equal(row.season1.team,'noctin');assert.deepEqual(불변식어김(b.progress.arrival()),[]);
 const port=await createLifeProgressPort({accountId:owner,client:server.client(),guard(){},storage:memory(),target:{}});t.after(()=>port.dispose());
 assert.deepEqual(port.peek(),row);assert.deepEqual(createLifeProgress({storage:port.storage,owner,mode:'account',getSaveStatus:port.status}).season1(),b.progress.season1());
});
