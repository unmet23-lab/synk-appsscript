// 나의 서울 드라마 2화의 저장 통로(장 261215-LIFE-seoul-drama-ep2-play 「누가 언제 2화를 여나」, 「이번 판에서 이룬 것」, 「저장한 뒤」). 창 하나로 보는 것.
// 생활 세션, 생활 기록, 계정 저장 호스트는 진짜이고 서버만 흉내다(season1-fixture.mjs). 두 창, 두 기기, 끊김은 season1-windows.test.mjs가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readArrival} from '../seoul-record.mjs';
import {readSeason1} from '../season1-store.mjs';
import {LIFE_PROGRESS_KEY} from '../life-progress.mjs';
import {화열수있나,불변식어김} from '../../drama/s1/진도기록.mjs';
import {accountServer,openWindow,memory,student,seed,split,settled,follow} from './season1-fixture.mjs';

const APPLIED=['world_apply_submit'],RUN={ep:'s1e02',day:1,dream:'idol',again:false,at:5000};
const WAIT=reason=>({state:'wait',scene:null,reason}),IS=(state,scene=null)=>({state,scene,reason:null});
async function account(t,over={},season=null,options={}){
 const server=seed(accountServer(),over,season),win=await openWindow({server,...options});t.after(()=>win.close());
 return Object.assign(win,{saved:()=>server.record('acc-a')});
}
const NOCTIN={call:'선배',picked:'noctin'};
// 낸 지원서를 가진 학생의 시즌 1 칸. 팀과 부르는 말의 짝은 모듈이 정한 값을 쓴다.
async function applied(t){const win=await account(t),story=win.season.story();await story.open();await story.sceneEnd({scene:1});const {application}=await story.apply(NOCTIN);return {win,story,application};}

test('통로의 모양: 부모 창과 재생기가 부르는 이름을 모두 내고, 재생기에 주는 객체는 얼려 둔다',async t=>{
 const win=await account(t),story=win.season.story();
 assert.deepEqual(Object.keys(win.season).sort(),['begin','cell','drop','ep1Done','gather','lines','moveGuest','recheck','resolve','saw','settle','story']);   // saw는 셸이 생활 기록 통로의 상태 알림마다 부른다(3화 셈)
 assert.deepEqual(Object.keys(story).sort(),['apply','ep','finish','open','road','sceneEnd','version']);assert.deepEqual([story.version,story.ep],[1,'s1e02']);
 assert.ok(Object.isFrozen(win.season)&&Object.isFrozen(story));
});

/* ── 열림 표 ── */
test('열림 표: 계정의 2화 칸은 잠김, 시작, 이어 하기, 끝, 저장하지 않는 판으로 갈린다',async t=>{
 const cell=async(over,season,options={})=>(await account(t,over,season)).season.cell(options);
 const before={scenes:[{id:'booth',at:1000}]},done={epOpen:{s1e02:3000},epDone:{s1e02:4000}};
 assert.deepEqual(await cell(before,null),IS('locked'));
 assert.deepEqual(await cell(before,null,{keep:true}),IS('locked'),'1화 전이면 저장하지 않는 판이어도 잠긴다');
 assert.deepEqual(await cell({},null),IS('start'));
 assert.deepEqual(await cell(before,{ep1DoneAt:2000}),IS('start'),'새 학생증을 받은 뒤에도 1화 마침이 남아 있다');
 assert.deepEqual(await cell({},{run:RUN}),IS('continue',1));
 assert.deepEqual(await cell({},done),IS('done'));
 assert.deepEqual(await cell({},{...done,run:{...RUN,again:true}}),IS('continue',1),'다시 하던 판도 이어 한다');
 for(const season of [null,{run:RUN},done])assert.deepEqual(await cell({},season,{keep:true}),IS('saved'),'저장하지 않는 판은 하던 판과 끝보다 앞선다');
});
test('열림 표: 손님은 1화를 마치면 로그인이고, 스위치가 닫혀 있으면 누구에게나 null이다',async t=>{
 const win=await openWindow({server:accountServer(),owner:'guest'});t.after(()=>win.close());
 assert.deepEqual(win.season.cell(),IS('locked'));
 win.season.ep1Done();assert.equal(win.guest.done(),true);assert.deepEqual(win.season.cell(),IS('login'));
 assert.deepEqual(await win.season.recheck({keep:false}),IS('login'));
 win.on=false;assert.equal(win.season.cell(),null);assert.equal(await win.season.recheck(),null);
});
test('열림 표: 불러오는 중, 갈림, 받지 않은 기록, 읽지 못함은 까닭을 낸다',async t=>{
 const win=await account(t);
 const go=win.server.hold();win.signNow({generation:2});
 assert.deepEqual(win.season.cell(),WAIT('불러오는중'));assert.deepEqual(win.season.cell({keep:true}),WAIT('불러오는중'));
 go();await win.life.ready;assert.deepEqual(win.season.cell(),IS('start'));
 await split(win);assert.deepEqual(win.season.cell(),WAIT('고를것있음'));await win.choose('remote');assert.deepEqual(win.season.cell(),IS('start'));
 win.server.refuse='PLAY_DATA_TOO_LARGE';win.progress.selectTutor('kkamong');await win.port.flush();assert.deepEqual(win.season.cell(),WAIT('고를것있음'));win.server.refuse=null;
 const other=await account(t);other.server.down=true;await other.sign({generation:2});
 assert.equal(other.port,null);assert.deepEqual(other.season.cell(),WAIT('읽지못함'));
 assert.deepEqual(await other.season.recheck(),WAIT('읽지못함'),'아직 끊겨 있다');
 other.server.down=false;assert.deepEqual(await other.season.recheck({keep:false}),IS('start'),'다시 불러오면 열린다');
});

/* ── 2화 열기와 이어 하기 ── */
test('2화를 열면 1화 마침, 처음 연 때, 1번 장면의 자리를 적고 학생과 판을 답한다',async t=>{
 const win=await account(t,{scenes:[{id:'s1e01.wrap',at:2000}]}),opened=await win.season.story().open();
 assert.deepEqual(opened,{ok:true,run:{scene:1,dream:'idol',again:false},student:{name:'사라',nameEn:'SARA',from:'몽골'},call:'선배',application:null,door:null,done:false});
 const season=win.progress.season1();
 assert.equal(season.ep1DoneAt,2000);assert.ok(season.epOpen.s1e02>0);assert.equal(season.run.day,1);assert.equal(season.run.ep,'s1e02');assert.equal(season.run.again,false);
 assert.deepEqual(win.season.cell(),IS('continue',1));
 await win.port.flush();assert.deepEqual(readSeason1(win.saved().season1),season,'계정에도 닿는다');
 assert.deepEqual(win.sent,[]);assert.deepEqual(win.calls,[]);
});
test('2화를 열지 못하면 까닭을 답하고 아무것도 적지 않는다',async t=>{
 const before=await account(t,{scenes:[]}),text=before.progress.savedText();
 assert.deepEqual(await before.season.story().open(),{ok:false,reason:'1화안마침'});assert.equal(before.progress.savedText(),text);
 before.season.ep1Done();assert.deepEqual([before.season.cell(),before.progress.season1().epOpen],[IS('start'),{}],'열지 못한 때가 2화를 처음 연 때로 남지 않는다');
 const torn=await account(t);await split(torn);assert.deepEqual(await torn.season.story().open(),{ok:false,reason:'고를것있음'});
 const down=await account(t);down.server.down=true;await down.sign({generation:2});assert.deepEqual(await down.season.story().open(),{ok:false,reason:'읽지못함'});
 const full=await account(t);full.storage.full=true;assert.deepEqual(await full.season.story().open(),{ok:false,reason:'저장못함'});
 assert.equal(full.progress.season1().run,null);full.storage.full=false;assert.equal((await full.season.story().open()).ok,true);
 const slow=await account(t),go=slow.server.hold();slow.signNow({generation:2});
 const opening=follow(slow.season.story().open());await settled();assert.equal(opening.done,false);slow.late();await opening.end;assert.deepEqual(opening.value,{ok:false,reason:'불러오는중'});
 go();
 const guest=await openWindow({server:accountServer(),owner:'guest'});t.after(()=>guest.close());guest.season.ep1Done();
 assert.deepEqual(await guest.season.story().open(),{ok:false,reason:'읽지못함'},'손님에게는 2화를 열지 않는다');
});
test('이어 하기: 장면마다 그 장면 처음부터이고, 오디션을 끝내고 쉬면 4번부터다',async t=>{
 const {win}=await applied(t),at=win.progress.season1().run.at;
 const come=async()=>{const next=await openWindow({server:win.server,clock:win.clock});t.after(()=>next.close());return next;};
 await win.port.flush();
 let next=await come(),story=next.season.story(),opened=await story.open();
 assert.equal(next.progress.revision(),win.saved().revision,'다시 열기만 해서는 새로 저장하지 않는다. 다른 기기에서 하던 창과 괜히 갈리지 않는다');
 assert.deepEqual(next.season.cell(),IS('continue',3));assert.equal(opened.run.scene,3,'3번 장면 가운데서 닫으면 3번 장면 처음부터');assert.equal(next.progress.season1().run.at,at,'이어 해도 판의 시작 때는 그대로다');
 assert.deepEqual(await story.sceneEnd({scene:3,dream:'idol',said:3}),{ok:true});assert.deepEqual(next.season.cell(),IS('continue',4),'쉬기를 누르기 전에 이미 옮겨져 있다');
 const first=next.progress.season1().firstAudition;assert.equal(first.dream,'idol');
 await next.port.flush();next=await come();story=next.season.story();opened=await story.open();assert.equal(opened.run.scene,4);
 await story.sceneEnd({scene:4,said:2});await next.port.flush();next=await come();opened=await next.season.story().open();assert.equal(opened.run.scene,5);
 assert.equal(opened.run.dream,'idol');assert.equal(opened.done,false);assert.deepEqual(opened.application,{call:'선배',team:'noctin',addr:opened.application.addr});
});
test('이어 하기: 꿈을 바꿔도 하던 판은 고른 꿈 그대로이고, 다음 판부터 새 꿈이다',async t=>{
 const {win,story}=await applied(t);win.progress.setArrival({dream:'actor'});
 assert.equal((await win.season.story().open()).run.dream,'idol');
 await story.sceneEnd({scene:3,dream:'idol'});await story.sceneEnd({scene:4});assert.equal((await story.finish({t2:true,tr:true})).result,'account');
 const next=await win.season.story().open();assert.deepEqual(next.run,{scene:1,dream:'actor',again:true});
 const again=win.season.story();await again.open();await again.sceneEnd({scene:1});await again.sceneEnd({scene:2});await again.sceneEnd({scene:3,dream:'actor'});
 assert.equal(win.progress.season1().firstAudition.dream,'idol','처음 마친 오디션은 그대로다');
});
test('이어 하기: 이미 낸 지원서에서 「다음으로」를 누르면 지원서는 그대로 두고 자리만 옮긴다',async t=>{
 const {win,application}=await applied(t);
 // 지원서는 적혔는데 자리를 못 옮긴 채 닫힌 기록
 win.server.put('acc-a',now=>({...now,season1:{...now.season1,run:{...now.season1.run,day:2}}}));
 const next=await openWindow({server:win.server,clock:win.clock});t.after(()=>next.close());
 const story=next.season.story(),opened=await story.open();
 assert.equal(opened.run.scene,2);assert.deepEqual(opened.application,application);assert.equal(opened.call,'선배');
 const before=JSON.stringify([next.progress.season1().team,next.progress.season1().addr]);
 assert.deepEqual(await story.sceneEnd({scene:2,said:7}),{ok:true});
 assert.deepEqual(next.season.cell(),IS('continue',3));assert.equal(JSON.stringify([next.progress.season1().team,next.progress.season1().addr]),before);assert.deepEqual(next.sent,[]);
});
test('이어 하기: 깨진 자리는 처음부터이고, 지원서 없이 3번 뒤에 멈춘 자리는 지원서를 내는 2번부터다. 낸 지원서는 그대로다',async t=>{
 for(const run of [{...RUN,day:99},{...RUN,day:6},{...RUN,dream:'singer'},'run']){
  const win=await account(t,{},{run});assert.deepEqual(win.season.cell(),IS('start'),JSON.stringify(run));
  assert.equal((await win.season.story().open()).run.scene,1);assert.equal(win.progress.season1().run.day,1);
 }
 const lost=await account(t,{},{run:{...RUN,day:4}});assert.deepEqual(lost.season.cell(),IS('continue',2));
 const story=lost.season.story(),opened=await story.open();assert.equal(opened.run.scene,2);assert.equal(lost.progress.season1().run.at,RUN.at);
 assert.equal((await story.apply(NOCTIN)).result,'account');assert.deepEqual(lost.season.cell(),IS('continue',3));
});

/* ── 장면 끝 ── */
test('이어 하기: 끝낸 판으로 적힌 자리가 기록에 남아 있어도 「2화 끝」이고, 다시 열면 첫 장면부터다',async t=>{
 const win=await account(t,{},{epOpen:{s1e02:3000},epDone:{s1e02:6000},team:'noctin',addr:'선배',firstAudition:{dream:'idol',at:5500},run:{...RUN,day:5},runsOver:[RUN.at]});
 assert.deepEqual(win.season.cell(),IS('done'));assert.deepEqual((await win.season.story().open()).run,{scene:1,dream:'idol',again:true});
});
test('이어 하기: 첫 오디션 없이 4번 뒤에 멈춘 깨진 자리는 오디션이 남는 3번부터 다시 하고, 끝내면 첫 오디션이 있다',async t=>{
 for(const day of [4,5]){
  const win=await account(t,{},{epOpen:{s1e02:3000},team:'noctin',addr:'선배',run:{...RUN,day}});assert.deepEqual(win.season.cell(),IS('continue',3),`${day}번`);
  const story=win.season.story();assert.equal((await story.open()).run.scene,3);await story.sceneEnd({scene:3,dream:'idol'});await story.sceneEnd({scene:4});assert.deepEqual(await story.finish(),{result:'account'});assert.equal(win.saved().season1.firstAudition.dream,'idol');
 }
});
test('장면 끝: 이 기기에 적히면 바로 답하고, 이미 지난 장면은 자리를 되돌리지 않는다',async t=>{
 const win=await account(t),story=win.season.story();
 assert.deepEqual(await story.sceneEnd({scene:1}),{ok:false},'열지 않은 판이다');
 await story.open();win.server.down=true;
 assert.deepEqual(await story.sceneEnd({scene:1,said:1}),{ok:true},'끊겨 있어도 기기에 적히면 끝난다');assert.equal(win.progress.season1().run.day,2);
 for(const scene of [0,5,6,1.5,'2',null,undefined])assert.deepEqual(await story.sceneEnd({scene}),{ok:false},String(scene));
 await story.apply(NOCTIN);assert.equal(win.progress.season1().run.day,3);
 assert.deepEqual(await story.sceneEnd({scene:1,said:1}),{ok:true});assert.equal(win.progress.season1().run.day,3);
});
test('장면 끝: 첫 오디션은 자리와 한 저장에 적히고, 한 번 막히면 다음 장면의 저장에, 그것도 막히면 2화 마침 앞에 함께 적힌다',async t=>{
 const {win,story}=await applied(t);await win.port.flush();
 const revision=win.progress.revision();assert.deepEqual(await story.sceneEnd({scene:3,dream:'idol',said:3}),{ok:true});
 assert.equal(win.progress.revision(),revision+1);assert.equal(win.progress.season1().run.day,4);assert.equal(win.progress.season1().firstAudition.dream,'idol');

 const later=await applied(t);later.win.storage.full=true;
 assert.deepEqual(await later.story.sceneEnd({scene:3,dream:'idol'}),{ok:false});assert.equal(later.win.progress.season1().firstAudition,null);
 later.win.storage.full=false;assert.deepEqual(await later.story.sceneEnd({scene:4}),{ok:true});
 assert.equal(later.win.progress.season1().firstAudition.dream,'idol');assert.equal(later.win.progress.season1().run.day,5);

 const last=await applied(t);last.win.storage.full=true;await last.story.sceneEnd({scene:3,dream:'idol'});await last.story.sceneEnd({scene:4});
 last.win.storage.full=false;assert.equal((await last.story.finish({t2:true,tr:true})).result,'account');
 const {season1}=last.win.saved();assert.equal(season1.firstAudition.dream,'idol');assert.ok(season1.epDone.s1e02>=season1.firstAudition.at);assert.equal(season1.run,null);
});
test('장면 끝: 꿈의 이름이 틀리면 이 판이 시작할 때 고른 꿈으로 적는다',async t=>{
 const {win,story}=await applied(t);await story.sceneEnd({scene:3,dream:'singer'});assert.equal(win.progress.season1().firstAudition.dream,'idol');
});
test('장면 끝: 기록을 다시 세우는 중이면 끝나기를 기다렸다 적고, 8초가 지나면 든 채로 이야기를 이어 간다',async t=>{
 const {win,story}=await applied(t);await win.port.flush();
 let go=win.server.hold();win.signNow({generation:2});
 const ending=follow(story.sceneEnd({scene:3,dream:'idol',said:3}));await settled();assert.equal(ending.done,false);
 go();await ending.end;assert.deepEqual(ending.value,{ok:true});assert.deepEqual(win.season.cell(),IS('continue',4));
 await win.port.flush();go=win.server.hold();win.signNow({generation:3});
 const next=follow(story.sceneEnd({scene:4}));await settled();win.late();await next.end;assert.deepEqual(next.value,{ok:false});
 go();await win.life.ready;await settled();assert.deepEqual(win.season.cell(),IS('continue',5),'기록이 서면 든 자리가 적힌다');
});

/* ── 지원서와 결과 넷 ── */
test('지원서: 기다리는 동안 셈이 없고, 서버 기록에서 세 값을 본 뒤 계정에 저장함이며, 셈은 한 번이다',async t=>{
 const win=await account(t,{call:'누나'}),story=win.season.story();await story.open();await story.sceneEnd({scene:1});
 const go=win.server.hold(),applying=follow(story.apply(NOCTIN));await settled();
 assert.equal(applying.done,false);assert.deepEqual(win.sent,[]);assert.deepEqual(win.calls,[]);
 assert.deepEqual(await win.season.settle(),{ok:true});assert.deepEqual(win.sent,[],'그사이 셸이 든 것을 적게 해도 정해지기 전에는 세지 않는다');
 go();await applying.end;
 const {result,application}=applying.value;assert.equal(result,'account');assert.equal(application.call,'선배');assert.equal(application.team,'noctin');
 const saved=win.saved();assert.equal(saved.season1.team,'noctin');assert.equal(saved.season1.addr,application.addr);assert.equal(saved.arrival.call,'선배');assert.equal(saved.season1.run.day,3);
 assert.deepEqual(win.sent,APPLIED,'이름과 팀, 부르는 말은 실리지 않는다');
 // 같은 지원서를 다시 내거나 끝까지 해도 다시 세지 않는다
 assert.deepEqual(await story.apply(NOCTIN),{result:'account',application});await story.sceneEnd({scene:3,dream:'idol'});await story.sceneEnd({scene:4});await story.finish();
 assert.deepEqual(win.sent,APPLIED);
});
test('지원서: 낼 수 없는 고름은 까닭을 답하고 자리도 셈도 그대로다',async t=>{
 const win=await account(t),story=win.season.story();await story.open();await story.sceneEnd({scene:1});
 for(const pick of [{},{call:'선배'},{call:'오빠',picked:'rivet'},{call:'선배',picked:'other'},undefined])assert.deepEqual(await story.apply(pick),{result:'failed',reason:'낼수없음'},JSON.stringify(pick));
 assert.deepEqual(win.season.cell(),IS('continue',2));assert.deepEqual(win.sent,[]);assert.equal(win.progress.season1().team,null);
});
test('지원서: 열지 않은 판에서 부르면 저장하지 못함이고, 그 고름이 뒤에 저절로 들어가지 않는다',async t=>{
 const win=await account(t,{scenes:[]}),story=win.season.story();assert.equal((await story.open()).ok,false);assert.deepEqual(await story.apply(NOCTIN),{result:'failed',reason:'저장못함'});
 win.season.ep1Done();await win.season.settle();await win.port.flush();assert.ok(win.saved().season1.ep1DoneAt>0);assert.equal(win.saved().season1.team,undefined);assert.deepEqual(win.sent,[]);
});
test('지원서: 이미 낸 계정에서 다른 고름으로 다시 불러도 처음 낸 것이 남고, 창을 닫거나 또 세지 않는다',async t=>{
 const {win,story,application}=await applied(t),again=await story.apply({call:'누나'});
 assert.equal(again.result,'account');assert.deepEqual(again.application,application);assert.deepEqual(win.calls.filter(call=>call!=='rebuilt'),[]);assert.deepEqual(win.sent,APPLIED);assert.equal(win.saved().season1.team,application.team);
});
test('지원서: 기기에도 적지 못하면 저장하지 못함이고, 고른 것을 바꿔 다시 내면 새로 고른 값이 남는다',async t=>{
 const win=await account(t),story=win.season.story();await story.open();await story.sceneEnd({scene:1});
 win.storage.full=true;assert.deepEqual(await story.apply(NOCTIN),{result:'failed',reason:'저장못함'});assert.deepEqual(win.sent,[]);
 assert.equal(win.progress.season1().team,null,'저장되지 않은 지원서가 낸 것으로 보이지 않는다');
 win.storage.full=false;const again=await story.apply({call:'선배',picked:'rivet'});
 assert.equal(again.result,'account');assert.equal(again.application.team,'rivet');assert.equal(win.saved().season1.team,'rivet');assert.deepEqual(win.sent,APPLIED);
});
test('지원서: 8초 안에 확인하지 못하면 이 기기에 저장함이고, 다시 이으면 계정에 닿으며 다시 세지 않는다',async t=>{
 const win=await account(t),story=win.season.story();await story.open();await story.sceneEnd({scene:1});await win.port.flush();
 const go=win.server.hold(),applying=follow(story.apply(NOCTIN));await settled();assert.equal(applying.done,false);assert.equal(win.waiting>0,true);
 win.late();await applying.end;assert.equal(applying.value.result,'device');assert.equal(applying.value.application.team,'noctin');assert.deepEqual(win.sent,APPLIED);
 assert.equal(win.saved().season1.team,undefined);
 go();await settled();await win.port.flush();assert.equal(win.saved().season1.team,'noctin');
 assert.deepEqual(await win.season.settle(),{ok:true});assert.deepEqual(win.sent,APPLIED);
});
test('지원서: 적기 전부터 갈려 있으면 고르기 창으로 바꾸고, 고른 뒤 적히며 그때 한 번 센다',async t=>{
 for(const choice of ['remote','local']){
  const win=await account(t),story=win.season.story();await story.open();await story.sceneEnd({scene:1});await win.port.flush();await split(win);
  const answer=await story.apply(NOCTIN);assert.deepEqual(answer,{result:'choose'},choice);assert.deepEqual(win.calls,['choose']);assert.deepEqual(win.sent,[]);
  assert.deepEqual(await win.choose(choice),{ok:true});assert.deepEqual(win.sent,APPLIED,choice);
  await win.port.flush();const {season1}=win.saved();assert.equal(season1.team,'noctin');assert.equal(season1.run.day,3);
  assert.equal(win.saved().later,choice==='remote'?'다른 기기':undefined);
 }
});
test('지원서: 서버가 받지 않으면 고르기 창이고, 적힌 척하지 않는다',async t=>{
 const win=await account(t),story=win.season.story();await story.open();await story.sceneEnd({scene:1});await win.port.flush();
 win.server.refuse='PLAY_DATA_TOO_LARGE';assert.deepEqual(await story.apply(NOCTIN),{result:'choose'});assert.deepEqual(win.calls,['choose']);assert.deepEqual(win.sent,[]);assert.equal(win.saved().season1.team,undefined);
 win.server.refuse=null;assert.deepEqual(await win.choose('local'),{ok:true});await win.port.flush();assert.equal(win.saved().season1.team,'noctin');assert.deepEqual(win.sent,APPLIED);
});
test('지원서: 저장을 기다리는 사이 창을 닫고 다시 열었으면, 앞 창의 늦은 결과가 새 창을 고르기 창으로 바꾸지 않는다',async t=>{
 const win=await account(t),story=win.season.story();await story.open();await story.sceneEnd({scene:1});await win.port.flush();
 const go=win.server.hold(),applying=follow(story.apply(NOCTIN));await settled();win.season.story();
 win.server.put('acc-a',now=>({...now,later:'다른 기기'}));go();await applying.end;
 assert.equal(applying.value.result,'choose');assert.deepEqual(win.calls,[]);assert.deepEqual(win.season.cell(),WAIT('고를것있음'),'까닭과 고르기는 내 길의 2화 칸에 있다');
 await win.choose('remote');assert.deepEqual(win.sent,APPLIED);assert.deepEqual(win.season.cell(),IS('continue',3));
});
test('지원서: 저장을 기다리는 사이 창을 닫고 다시 열어도, 셈은 결과가 정해진 뒤 한 번이다',async t=>{
 const win=await account(t),story=win.season.story();await story.open();await story.sceneEnd({scene:1});await win.port.flush();
 let go=null;win.server.gate=async({kind})=>{if(kind==='load'&&!go)await new Promise(resolve=>{go=resolve;});};
 const applying=follow(story.apply(NOCTIN));await settled();assert.equal(applying.done,false);
 const opened=await win.season.story().open();assert.deepEqual([opened.run.scene,opened.application.team],[3,'noctin']);assert.deepEqual(win.sent,[]);
 go();await applying.end;assert.equal(applying.value.result,'account');assert.deepEqual(win.sent,APPLIED);
});
test('지원서: 다른 기기가 먼저 낸 지원서가 있고 고를 것이 없으면 저장된 내 길을 열고, 세지 않는다',async t=>{
 const win=await account(t),story=win.season.story();await story.open();await story.sceneEnd({scene:1});await win.port.flush();
 const other=await openWindow({server:win.server,clock:win.clock});t.after(()=>other.close());const theirs=other.season.story();await theirs.open();const first=await theirs.apply({call:'선배',picked:'rivet'});assert.equal(first.result,'account');
 // 이 창은 끊긴 사이 이 기기 기록으로 떨어져 있었다. 다시 이으면 갈린 쓰기 없이 다른 기기의 지원서를 만난다.
 win.server.down=true;await win.sign({generation:2});win.server.down=false;
 assert.deepEqual(await story.apply(NOCTIN),{result:'choose'});
 assert.deepEqual(win.calls,['choose:없음','toRoad']);assert.deepEqual(win.sent,[]);
 const saved=win.saved();assert.deepEqual([saved.season1.team,saved.season1.addr],[first.application.team,first.application.addr]);assert.equal((await win.season.story().open()).application.team,'rivet');
});
test('지원서: 계정 기록을 열지 못해 떨어져 있으면 적지 않고 저장하지 못함이며, 다시 이은 뒤 다시 저장하면 계정에 닿는다',async t=>{
 const win=await account(t),story=win.season.story();await story.open();await story.sceneEnd({scene:1});await win.port.flush();
 win.server.down=true;await win.sign({generation:2});assert.equal(win.port,null);
 assert.deepEqual(await story.apply(NOCTIN),{result:'failed',reason:'읽지못함'});assert.deepEqual(win.sent,[]);
 assert.equal([...win.storage.map].some(([key,value])=>key.startsWith(LIFE_PROGRESS_KEY)&&value.includes('noctin')),false,'이 기기 기록에 적지 않는다');
 win.server.down=false;const again=await story.apply(NOCTIN);assert.equal(again.result,'account');assert.equal(win.saved().season1.team,'noctin');assert.equal(win.saved().season1.run.day,3);assert.deepEqual(win.sent,APPLIED);
});

/* ── 2화 마침과 객석 ── */
test('마침: 2화를 마친 때를 적고 자리를 비우며, 다시 해도 처음 연 때와 마친 때, 지원서가 바뀌지 않는다',async t=>{
 const {win,story,application}=await applied(t);await story.sceneEnd({scene:3,dream:'idol'});await story.sceneEnd({scene:4});
 assert.deepEqual(await story.finish({t2:true,tr:true}),{result:'account'});
 const first=win.saved().season1;assert.ok(first.epDone.s1e02>first.epOpen.s1e02);assert.equal(first.run,null);assert.deepEqual(win.season.cell(),IS('done'));assert.deepEqual(불변식어김(win.progress.arrival()),[]);
 assert.deepEqual([first.auditions??[],first.firstAudition.dream],[[],'idol'],'응시 기록은 남기지 않고 어느 꿈의 판이었는지만 남는다');
 const again=win.season.story(),opened=await again.open();assert.deepEqual(opened.run,{scene:1,dream:'idol',again:true});assert.equal(opened.done,true);assert.deepEqual(opened.application,application);
 await again.sceneEnd({scene:1});await again.sceneEnd({scene:2});await again.sceneEnd({scene:3,dream:'idol'});assert.deepEqual(win.season.cell(),IS('continue',4),'다시 하던 판도 오디션 뒤는 4번부터다');
 await again.sceneEnd({scene:4});assert.deepEqual(await again.finish({t2:false,tr:true}),{result:'account'});
 const second=win.saved().season1;assert.deepEqual(second,{...first,run:null,runsOver:second.runsOver});assert.deepEqual(second.runsOver.slice(1),first.runsOver,'끝낸 판은 새것이 앞에 더해진다');assert.equal(second.runsOver.length,2);assert.deepEqual(win.season.cell(),IS('done'));assert.deepEqual(win.sent,APPLIED);assert.deepEqual(불변식어김(win.progress.arrival()),[]);
});
test('마침: 저장하지 못하면 그 자리에 머물고, 다시 저장하면 끝난다. 닫았다 열면 마지막 장면부터 이어진다',async t=>{
 const {win,story}=await applied(t);await story.sceneEnd({scene:3,dream:'idol'});await story.sceneEnd({scene:4});await win.port.flush();
 win.storage.full=true;assert.deepEqual(await story.finish(),{result:'failed',reason:'저장못함'});assert.deepEqual(win.season.cell(),IS('continue',5));assert.equal(win.season.lines(),null,'마친 때가 없으면 객석도 없다');
 win.storage.full=false;assert.equal((await story.finish()).result,'account');assert.deepEqual(win.season.cell(),IS('done'));

 const other=await applied(t);await other.story.sceneEnd({scene:3,dream:'idol'});await other.story.sceneEnd({scene:4});await other.win.port.flush();
 other.win.storage.full=true;await other.story.finish();other.win.storage.full=false;
 const again=other.win.season.story(),opened=await again.open();assert.equal(opened.run.scene,5);assert.equal((await again.finish()).result,'account');assert.equal(other.win.saved().season1.run,null);
});
test('마침: 서버가 본 적 없는 다시 하기를 끊긴 채 끝내면 계정이 아니라 이 기기에 저장함이고, 기기에도 적지 못하면 저장하지 못함이다',async t=>{
 const replay=async()=>{const {win,story}=await applied(t);await story.sceneEnd({scene:3,dream:'idol'});await story.sceneEnd({scene:4});assert.deepEqual(await story.finish(),{result:'account'});await win.port.flush();
  win.link.down=true;const again=win.season.story();assert.equal((await again.open()).run.again,true);for(const scene of [1,2,3,4])await again.sceneEnd({scene,dream:'idol'});return {win,again};};
 const one=await replay();assert.deepEqual(await one.again.finish(),{result:'device'});assert.deepEqual(one.win.season.cell(),IS('done'));
 one.win.link.down=false;await one.win.port.retry();assert.equal(one.win.saved().season1.run,null);assert.deepEqual(await one.again.finish(),{result:'account'},'보낼 것이 없으면 계정에 저장함이다');
 const two=await replay();two.win.storage.full=true;assert.deepEqual(await two.again.finish(),{result:'failed',reason:'저장못함'});assert.deepEqual(two.win.season.cell(),IS('continue',5),'끝낸 판의 자리가 아직 기기에 남아 있다');
 two.win.storage.full=false;assert.deepEqual(await two.again.finish(),{result:'device'});assert.deepEqual(two.win.season.cell(),IS('done'));
});
test('마침: 지원서가 없으면 적지 않고 까닭을 답한다. 열지 않은 판도 끝낼 수 없다',async t=>{
 const win=await account(t),story=win.season.story();assert.deepEqual(await story.finish(),{result:'failed',reason:'저장못함'});
 await story.open();assert.deepEqual(await story.finish(),{result:'failed',reason:'지원서없음'});assert.deepEqual(win.progress.season1().epDone,{});assert.equal(win.progress.season1().run.day,1,'자리도 그대로다');
});
test('마침: 마친 때가 전부터 있어도 이번 판의 자리가 서버에서 비기 전에는 계정에 저장함이 아니다',async t=>{
 const {win,story}=await applied(t);await story.sceneEnd({scene:3,dream:'idol'});await story.sceneEnd({scene:4});await story.finish();
 const again=win.season.story();await again.open();for(const scene of [1,2,3,4])await again.sceneEnd({scene,dream:'idol'});await win.port.flush();
 win.server.down=true;assert.deepEqual(await again.finish(),{result:'device'});assert.equal(win.saved().season1.run.day,5);
 win.server.down=false;await win.port.retry();assert.equal(win.saved().season1.run,null);
});
test('객석: 끝까지 한 판의 말한 줄을 내고, 새로 열거나 새 통로를 내면 비운다',async t=>{
 const win=await account(t);let story=win.season.story();assert.equal(win.season.lines(),null);
 await story.open();await story.sceneEnd({scene:1,said:1});await story.sceneEnd({scene:1,said:1});assert.equal(win.season.lines(),null);
 await story.apply(NOCTIN);for(const said of [7,2,0,NaN,-3,1.5,'9',null])await story.sceneEnd({scene:2,said});await story.sceneEnd({scene:3,dream:'idol',said:3});await story.sceneEnd({scene:4,said:2});
 await story.finish({t2:true,tr:false});assert.deepEqual(win.season.lines(),{n:13,t2:true,tr:false});assert.deepEqual(win.season.lines(),{n:13,t2:true,tr:false},'읽어도 비지 않는다');
 // 새 통로를 내면 비고, 앞 판의 수가 새 판에 더해지지 않는다
 story=win.season.story();assert.equal(win.season.lines(),null,'끝까지 한 다음 새로 열면 null이다');
 await story.open();await story.sceneEnd({scene:1,said:1});for(const scene of [2,3,4])await story.sceneEnd({scene,dream:'idol',said:0});await story.finish({t2:true,tr:true});assert.deepEqual(win.season.lines(),{n:1,t2:true,tr:true});
 await story.open();assert.equal(win.season.lines(),null,'같은 통로로 판을 다시 열어도 비운다');
});
test('객석: 마친 때까지만 적히고 판을 끝내지 못했으면 아직 앉히지 않고, 다시 저장하면 앉힌다',async t=>{
 const {win,story}=await applied(t);await story.sceneEnd({scene:3,dream:'idol',said:3});await story.sceneEnd({scene:4});await win.port.flush();
 const write=win.storage.setItem;let left=1;win.storage.setItem=function(...args){if(left--<=0)throw Error('QUOTA');return write.apply(this,args);};
 assert.deepEqual(await story.finish({t2:true,tr:true}),{result:'failed',reason:'저장못함'});assert.ok(win.progress.season1().epDone.s1e02>0);assert.equal(win.season.lines(),null);
 win.storage.setItem=write;assert.deepEqual(await story.finish({t2:true,tr:true}),{result:'account'});assert.deepEqual(win.season.lines(),{n:3,t2:true,tr:true});
});
test('객석: 쉬었다 와도 앞 장면의 말한 줄이 남고, 말한 글이나 이름은 기기에 두지 않으며, 못 적어도 이야기는 이어진다',async t=>{
 const {win,story}=await applied(t);await story.sceneEnd({scene:1,said:1});await story.sceneEnd({scene:2,said:7});await story.sceneEnd({scene:3,dream:'idol',said:3});await win.port.flush();
 assert.equal(win.storage.getItem('synk.world.season1.said.v1'),null,'계정마다 따로 둔다');const kept=win.storage.getItem('synk.world.season1.said.v1:acc-a');assert.deepEqual(JSON.parse(kept),{at:win.progress.season1().run.at,said:{1:1,2:7,3:3}});
 const next=await openWindow({server:win.server,storage:win.storage,clock:win.clock});t.after(()=>next.close());
 const later=next.season.story();assert.equal((await later.open()).run.scene,4);await later.sceneEnd({scene:4,said:999});await later.finish({t2:true,tr:true});assert.deepEqual(next.season.lines(),{n:200,t2:true,tr:true},'한 장면이 터무니없이 커도 200까지다');
 const other=await applied(t);other.win.storage.full='said';assert.deepEqual(await other.story.sceneEnd({scene:3,dream:'idol',said:3}),{ok:true});
});
test('객석: 말한 줄 셈은 계정마다 따로라, 같은 기기에서 다른 계정이 제 판을 하며 말해도 앞 계정의 셈이 덮이지 않는다',async t=>{
 const server=seed(seed(accountServer()),{},null,'acc-b'),storage=memory(),clock={now:10000};
 const open=async owner=>{const win=await openWindow({server,storage,owner,clock});t.after(()=>win.close());return win;};
 const a=await open('acc-a');let story=a.season.story();await story.open();await story.sceneEnd({scene:1,said:1});await story.apply(NOCTIN);await story.sceneEnd({scene:2,said:7});await story.sceneEnd({scene:3,dream:'idol',said:3});await a.port.flush();a.close();
 // 같은 기기에서 다른 계정이 제 판을 열어 말했다
 const b=await open('acc-b'),theirs=b.season.story();assert.equal((await theirs.open()).ok,true);assert.deepEqual(await theirs.sceneEnd({scene:1,said:5}),{ok:true});await b.port.flush();b.close();
 const again=await open('acc-a');story=again.season.story();assert.equal((await story.open()).run.scene,4);await story.sceneEnd({scene:4,said:2});
 assert.equal((await story.finish({t2:true,tr:true})).result,'account');assert.deepEqual(again.season.lines(),{n:13,t2:true,tr:true},'앞 계정이 말한 줄이 그대로 남는다');
});
test('내 길로: 2화 창만 닫고, 저장된 내 길을 새로 열지 않는다',async t=>{
 const {win,story}=await applied(t);assert.equal(story.road(),undefined);assert.deepEqual(win.calls,['leave']);
});

/* ── 1화를 마친 사실 ── */
test('1화 마침: 저장하지 않는 판에서도 그 사실 하나는 적히고 학생증은 그대로다',async t=>{
 const win=await account(t,{stage:'left',scenes:[{id:'booth',at:1}],name:'앞이름'}),before=win.progress.arrival();
 win.season.begin();win.season.gather({name:'이번이름',stage:'card',issuedAt:9999});win.season.ep1Done();
 const {scenes,...rest}=win.progress.arrival(),{scenes:was,updatedAt,...same}=before;void updatedAt;void was;
 assert.equal(scenes.at(-1).id,'s1e01.wrap');for(const [field,value] of Object.entries(same))assert.deepEqual(rest[field],value,field);
 assert.deepEqual(win.season.cell({keep:true}),IS('saved'));assert.deepEqual(win.season.cell(),IS('start'));
 const at=win.progress.season1().ep1DoneAt;win.season.ep1Done();assert.equal(win.progress.season1().ep1DoneAt,at,'두 번째로 마쳐도 처음 마친 때다');
 await win.port.flush();assert.equal(win.saved().season1.ep1DoneAt,at);
});
test('1화 마침: 튜터만 고른 계정과 꿈만 고르고 멈춘 계정도, 이번 판의 학생증과 1화가 저장되면 2화가 열린다',async t=>{
 for(const start of [{},{arrival:{version:1,stage:'prologue'}},{arrival:{version:1,stage:'dream',dream:'actor'}}]){
  const server=accountServer();server.put('acc-a',now=>({...now,tutor:{version:1,selected:'mongle'},...start}));const win=await openWindow({server});t.after(()=>win.close());
  assert.deepEqual(win.season.cell(),IS('locked'));
  // 서울행 틀이 저장하는 차례 그대로: 새 학생증, 1화의 끝, 마지막 장면의 기록
  const card={stage:'card',dream:'idol',name:'이번이름',call:'누나',issuedAt:7000,scenes:[{id:'booth',at:7000}]},last={scenes:[{id:'booth',at:7000},{id:'s1e01.wrap',at:8000,lines:5}]};
  win.season.begin();for(const patch of [card,last]){win.season.gather(patch);if(patch===last)win.season.ep1Done();win.progress.setArrival(patch);}
  assert.deepEqual(win.season.cell(),IS('start'),JSON.stringify(start));await win.port.flush();
  const saved=server.record('acc-a');assert.ok(saved.season1.ep1DoneAt>0);assert.deepEqual([saved.arrival.stage,saved.arrival.name,saved.tutor.selected],['card','이번이름','mongle']);
 }
});
test('1화 마침: 기록을 불러오는 중이면 들고 있다가 준비되는 대로 적는다',async t=>{
 const win=await account(t,{scenes:[]}),go=win.server.hold();win.signNow({generation:2});
 win.season.ep1Done();assert.deepEqual(win.season.cell(),WAIT('불러오는중'));
 go();await win.life.ready;await settled();
 assert.deepEqual(win.season.cell(),IS('start'));await win.port.flush();assert.ok(win.saved().season1.ep1DoneAt>0);
});
test('1화 마침: 갈린 채 마쳐도 어느 쪽을 고르든 2화가 열리고, 고른 기록에 학생증이 있으면 그 학생증 그대로다',async t=>{
 for(const choice of ['remote','local']){
  const win=await account(t,{scenes:[],name:'계정이름'});await split(win);
  win.season.begin();win.season.gather({stage:'card',name:'이번이름',issuedAt:7777,scenes:[{id:'booth',at:7777}]});win.season.ep1Done();
  assert.deepEqual(win.season.cell(),WAIT('고를것있음'));assert.equal(win.progress.season1().ep1DoneAt,null);
  assert.deepEqual(await win.choose(choice),{ok:true});assert.deepEqual(win.season.cell(),IS('start'),choice);assert.equal(win.progress.arrival().name,'계정이름');
  await win.port.flush();assert.ok(win.saved().season1.ep1DoneAt>0);
 }
});
test('1화 마침: 전에 마친 학생이 다시 마치다 갈려 1화 전의 기록을 골라도, 처음 마친 때로 되살아난다',async t=>{
 const win=await account(t);win.season.begin();win.season.ep1Done();assert.equal(win.progress.season1().ep1DoneAt,2000);
 await split(win,now=>({...now,arrival:{...now.arrival,scenes:[]},season1:undefined}));await win.choose('remote');
 assert.equal(win.progress.season1().ep1DoneAt,2000);assert.deepEqual(win.season.cell(),IS('start'));
});
test('1화 마침: 갈린 채 마쳤는데 고른 기록에 학생증이 없으면 이번 판의 학생증도 함께 들어간다',async t=>{
 for(const choice of ['remote','local']){
  const server=accountServer();server.put('acc-a',now=>({...now,tutor:{version:1,selected:'mongle'}}));
  const win=await openWindow({server});t.after(()=>win.close());await split(win);
  win.season.begin();win.season.gather({dream:'actor'});win.season.gather({stage:'card',name:'이번이름',nameEn:'NEW',from:'베트남',call:'누나',look:'vn_f',issuedAt:7777,scenes:[{id:'booth',at:7777}]});win.season.gather({scenes:[{id:'booth',at:7777},{id:'s1e01.wrap',at:8888,lines:5}]});win.season.ep1Done();
  assert.deepEqual(await win.choose(choice),{ok:true});
  const now=win.progress.arrival();assert.deepEqual([now.stage,now.name,now.dream,now.call,now.look],['card','이번이름','actor','누나','vn_f'],choice);assert.equal(화열수있나(now,'s1e02').ok,true);assert.deepEqual(win.season.cell(),IS('start'));
  await win.port.flush();const saved=server.record('acc-a');assert.equal(saved.arrival.name,'이번이름');assert.equal(saved.later,choice==='remote'?'다른 기기':undefined);
 }
});
test('1화 마침: 고른 기록에 1화 마침만 있고 학생증이 없어도 이번 판의 학생증이 들어가고, 마침은 먼저 있던 때 그대로다',async t=>{
 const server=accountServer();server.put('acc-a',now=>now);const win=await openWindow({server});t.after(()=>win.close());
 server.put('acc-a',now=>({...now,season1:{version:1,ep1DoneAt:1500}}));   // 다른 기기가 손님의 1화 마침만 옮겼다
 win.season.begin();win.season.gather({stage:'card',dream:'idol',name:'이번이름',call:'누나',issuedAt:7777,scenes:[{id:'booth',at:7777},{id:'s1e01.wrap',at:8888}]});win.season.ep1Done();
 await assert.rejects(win.port.flush(),{code:'REVISION_CONFLICT'});assert.deepEqual(await win.choose('remote'),{ok:true});await win.port.flush();
 const saved=server.record('acc-a');assert.deepEqual([saved.arrival?.stage,saved.arrival?.name,saved.season1.ep1DoneAt],['card','이번이름',1500]);assert.deepEqual(win.season.cell(),IS('start'));
});
test('1화 마침: 고르지 않은 쪽의 학생증을 옮길 때 진도는 서울행 칸에 따라가지 않고 시즌 1 칸에만 되살아난다',async t=>{
 const win=await account(t,{scenes:[{id:'booth',at:1}]},{ep1DoneAt:2000,team:'noctin',addr:'선배',epOpen:{s1e02:3000},epDone:{s1e02:4000}});
 await split(win,now=>({...now,arrival:{version:1,stage:'dream'},season1:undefined}));
 win.season.begin();win.season.gather({scenes:[{id:'booth',at:1},{id:'s1e01.wrap',at:6000}]});win.season.ep1Done();await win.choose('remote');
 const {arrival}=win.progress.exportSnapshot();assert.deepEqual([arrival.stage,arrival.name],['card','사라']);
 assert.deepEqual([arrival.team??null,arrival.addr??null,arrival.epOpen??{},arrival.epDone??{}],[null,null,{},{}],'진도의 자리는 시즌 1 칸 하나다');
 const {season1}=win.progress.exportSnapshot();assert.deepEqual([season1.ep1DoneAt,season1.team,season1.addr,season1.epOpen.s1e02,season1.epDone.s1e02],[2000,'noctin','선배',3000,4000]);assert.deepEqual(win.season.cell(),IS('done'));
});
test('1화 마침: 앞 학생증을 새로 받은 판이면 이번 판의 값만, 이어 온 판이면 앞 값에 더한 값이 들어간다',async t=>{
 const empty=now=>({...now,arrival:{version:1,stage:'dream',dream:'idol'}});
 const fresh=await account(t,{name:'앞이름',from:'몽골',scenes:[{id:'old',at:1}]});await split(fresh,empty);
 fresh.season.begin();fresh.season.gather({stage:'card',name:'앞판이름',from:'베트남',issuedAt:6000});   // 먼저 띄웠다 닫은 판
 fresh.season.begin();fresh.season.gather({stage:'card',name:'새이름',call:'누나',issuedAt:7777,scenes:[{id:'booth',at:7777}]});fresh.season.ep1Done();await fresh.choose('remote');
 assert.deepEqual([fresh.progress.arrival().name,fresh.progress.arrival().from],['새이름',null],'앞 학생이나 앞 판의 나라가 섞이지 않는다');assert.equal(fresh.progress.arrival().scenes.some(scene=>scene.id==='old'),false);
 const going=await account(t,{name:'앞이름',from:'몽골',scenes:[{id:'booth',at:1}]});await split(going,empty);
 going.season.begin();going.season.gather({scenes:[{id:'booth',at:1},{id:'s1e01.wrap',at:6000}]});going.season.ep1Done();await going.choose('remote');
 assert.deepEqual([going.progress.arrival().stage,going.progress.arrival().name,going.progress.arrival().from],['card','앞이름','몽골']);
});
test('1화 마침: 고른 옛 기록에 시즌 1 칸 없이 1화 마침 장면만 있으면, 고르지 않은 쪽의 나중 때가 아니라 그 이른 때가 처음 마친 때로 남는다',async t=>{
 const win=await account(t,{scenes:[{id:'booth',at:50},{id:'s1e01.wrap',at:100}]});assert.equal(win.saved().season1,undefined,'시즌 1 칸이 생기기 전의 기록이다');
 await split(win,now=>({...now,season1:{version:1,ep1DoneAt:200}}));   // 다른 기기는 1화를 마친 때를 나중 때로 적었다
 assert.deepEqual(await win.choose('local'),{ok:true});await win.port.flush();
 assert.equal(win.saved().season1.ep1DoneAt,100);assert.equal(win.progress.season1().ep1DoneAt,100);assert.deepEqual(win.season.cell(),IS('start'));
});
test('고르지 않은 쪽: 채우다 막혀 고르지 않은 쪽에만 있던 2화 마친 때가 합친 글에 빠지면, 고르기를 멈추고 아무것도 적지 않는다',async t=>{
 const win=await account(t);
 // 다른 기기가 2화를 마친 기록을 저장했는데 지원서의 짝(team과 addr)이 어긋나 지원서로 읽히지 않는다. 이 기기의 기록을 고르면 마친 때를 적을 지원서가 없어 채우다 막힌다
 await split(win,now=>({...now,season1:{version:1,ep1DoneAt:2000,epOpen:{s1e02:3000},firstAudition:{dream:'idol',at:3500},epDone:{s1e02:4000},team:'rivet',addr:'형'}}));
 const before=JSON.stringify(win.saved());
 await assert.rejects(win.choose('local'),{code:'SEASON1_FOLD_FAILED'});
 assert.equal(JSON.stringify(win.saved()),before,'계정 기록은 그대로다');assert.deepEqual(win.season.cell(),WAIT('고를것있음'),'갈림이 남아 다시 고를 수 있다');
 assert.deepEqual(await win.choose('remote'),{ok:true});await win.port.flush();assert.equal(win.saved().season1.epDone.s1e02,4000);
});

/* ── 손님 기록 옮기기(저장 쪽) ── */
test('옮기기: 서울행 기록과 1화 마침이 계정에 적히고, 1화만 옮길 때는 계정의 학생증이 그대로다',async t=>{
 const server=accountServer(),win=await openWindow({server});t.after(()=>win.close());win.guest.mark(2500);
 assert.deepEqual(win.season.moveGuest({arrival:readArrival({version:1,...student({scenes:[{id:'booth',at:1}]})})}),{ok:true});
 assert.equal(win.progress.arrival().name,'사라');assert.equal(win.progress.season1().ep1DoneAt,2500);assert.deepEqual(win.season.cell(),IS('start'));
 await win.port.flush();assert.equal(server.record('acc-a').season1.ep1DoneAt,2500);
 const card=await account(t,{name:'계정이름',scenes:[]});card.guest.mark(2600);
 assert.deepEqual(card.season.moveGuest({}),{ok:true});assert.equal(card.progress.arrival().name,'계정이름');assert.equal(card.progress.season1().ep1DoneAt,2600);
 // 1화 전의 손님 사본은 서울행 기록만 옮긴다
 const half=await openWindow({server:accountServer()});t.after(()=>half.close());assert.deepEqual(half.season.moveGuest({arrival:readArrival({version:1,...student({scenes:[]})})}),{ok:true});assert.equal(half.progress.season1().ep1DoneAt,null);assert.deepEqual(half.season.cell(),IS('locked'));
});
test('옮기기: 새 학생증으로 1화를 다시 마친 손님은 처음 마친 때로 들어가고, 계정에 마친 때가 있으면 그대로다',async t=>{
 const arrival=readArrival({version:1,...student({scenes:[{id:'booth',at:150},{id:'s1e01.wrap',at:200}]})});
 const win=await openWindow({server:accountServer(),guestStorage:memory()});t.after(()=>win.close());win.guest.mark(100);
 assert.deepEqual(win.season.moveGuest({arrival}),{ok:true});assert.equal(win.progress.season1().ep1DoneAt,100);await win.port.flush();assert.equal(win.server.record('acc-a').season1.ep1DoneAt,100);
 for(const [over,season,at] of [[{scenes:[]},{ep1DoneAt:50},50],[{scenes:[{id:'s1e01.wrap',at:70}]},null,70]]){
  const had=await account(t,over,season,{guestStorage:memory()});had.guest.mark(100);assert.deepEqual(had.season.moveGuest({arrival}),{ok:true});assert.equal(had.progress.season1().ep1DoneAt,at);
 }
});
test('옮기기: 기기 저장이 실패하거나 기록이 준비되지 않았으면 옮기지 않았다고 답하고, 손님 기록은 남는다',async t=>{
 const win=await openWindow({server:accountServer(),guestStorage:memory()});t.after(()=>win.close());win.guest.mark(2500);const arrival=readArrival({version:1,...student()});
 win.storage.full=true;assert.deepEqual(win.season.moveGuest({arrival}),{ok:false});assert.equal(win.progress.arrival(),null,'메모리에도 남지 않는다');assert.equal(win.guest.done(),true);
 win.storage.full=false;assert.deepEqual(win.season.moveGuest({arrival}),{ok:true},'다음에 다시 물으면 옮겨진다');
 await win.port.flush();await split(win);assert.deepEqual(win.season.moveGuest({arrival}),{ok:false});
 const guest=await openWindow({server:accountServer(),owner:'guest'});t.after(()=>guest.close());assert.deepEqual(guest.season.moveGuest({arrival}),{ok:false});
 // 계정 기록을 열지 못해 이 기기 기록으로 떨어져 있으면, 적을 수는 있어도 계정에 닿지 않는다
 const down=await openWindow({server:accountServer()});t.after(()=>down.close());down.server.down=true;await down.sign({generation:2});assert.deepEqual(down.season.moveGuest({arrival}),{ok:false});assert.equal(down.progress.arrival(),null);
});
test('옮기기: 옮긴 바로 뒤 갈려 학생증 없는 쪽을 골라도 옮긴 학생증과 1화 마침이 남는다',async t=>{
 const server=accountServer();server.put('acc-a',now=>now);const win=await openWindow({server});t.after(()=>win.close());win.guest.mark(2500);
 server.put('acc-a',now=>({...now,later:'다른 기기'}));assert.deepEqual(win.season.moveGuest({arrival:readArrival({version:1,...student()})}),{ok:true});win.guest.clear();
 await assert.rejects(win.port.flush(),{code:'REVISION_CONFLICT'});assert.deepEqual(await win.choose('remote'),{ok:true});
 assert.equal(win.progress.arrival().name,'사라');assert.equal(win.progress.season1().ep1DoneAt,2000);assert.deepEqual(win.season.cell(),IS('start'));assert.equal(win.progress.exportSnapshot().later,'다른 기기');
});

test('맞추기: 계정 기록을 다시 여는 사이 셸이 한 번 더 세워도, 새로 선 기록까지 기다렸다 연다',async t=>{
 const win=await account(t);win.server.down=true;await win.sign({generation:2});assert.equal(win.port,null);win.server.down=false;
 const go=win.server.hold(),story=win.season.story(),opening=follow(story.open());await settled();void win.life.reload();await settled();assert.equal(opening.done,false);
 go();await opening.end;assert.equal(opening.error,null);assert.equal(opening.value.ok,true,JSON.stringify(opening.value));
});

/* ── 계정이 바뀜 ── */
test('계정이 바뀌면 통로의 어느 부름이든 던지고, 든 것은 새 계정에 한 글자도 적히지 않는다',async t=>{
 const {win,story}=await applied(t);win.storage.full=true;await story.sceneEnd({scene:3,dream:'idol'});win.storage.full=false;
 win.server.put('acc-b',now=>({...now,arrival:{version:1,...student({name:'다른학생',scenes:[]})}}));
 await win.sign({owner:'acc-b',generation:2});
 for(const call of [()=>story.open(),()=>story.sceneEnd({scene:3}),()=>story.apply(NOCTIN),()=>story.finish()])await assert.rejects(call,{code:'ACCOUNT_CHANGED'});
 assert.throws(()=>story.road(),{code:'ACCOUNT_CHANGED'});assert.deepEqual(win.calls,[]);
 assert.deepEqual(await win.season.settle(),{ok:true});await win.season.recheck();await win.port.flush();
 const other=win.server.record('acc-b');assert.equal(other.season1,undefined);assert.equal(other.arrival.name,'다른학생');assert.deepEqual(win.season.cell(),IS('locked'));assert.equal(win.season.lines(),null);
 win.season.drop();await win.sign({owner:'acc-a',generation:3});assert.equal((await win.season.story().open()).run.scene,3,'버린 뒤에는 저장된 것만 있다');assert.equal(win.progress.season1().firstAudition,null);
});
test('계정이 바뀌면 앞 계정에서 모은 이번 판의 서울행 값도 새 계정의 1화 마침에 섞이지 않는다',async t=>{
 const win=await account(t,{scenes:[]});win.server.put('acc-b',now=>({...now,arrival:{version:1,stage:'dream',dream:'idol'}}));
 win.season.begin();win.season.gather({stage:'card',name:'앞계정',issuedAt:5000,scenes:[{id:'s1e01.wrap',at:6000}]});
 await win.sign({owner:'acc-b',generation:2});win.season.ep1Done();await win.port.flush();
 const {arrival,season1}=win.server.record('acc-b');assert.deepEqual([arrival.stage,arrival.name??null],['dream',null]);assert.ok(season1.ep1DoneAt>6000);
});
test('계정이 기다리는 사이 바뀌어도 던지고, 늦게 온 답으로 새 계정에 적지 않는다',async t=>{
 const win=await account(t),story=win.season.story();await story.open();await story.sceneEnd({scene:1});await win.port.flush();
 const go=win.server.hold(),applying=follow(story.apply(NOCTIN));await settled();
 win.signNow({owner:'acc-b',generation:2});go();await settled();win.late();await applying.end;
 assert.equal(applying.error?.code,'ACCOUNT_CHANGED');assert.deepEqual(win.sent,[]);await win.life.ready;assert.equal(win.server.record('acc-b')?.season1,undefined);
});
test('같은 계정의 로그인이 새로 된 뒤에도 같은 통로로 이어 적는다',async t=>{
 const {win,story}=await applied(t);await win.sign({generation:2});
 assert.deepEqual(await story.sceneEnd({scene:3,dream:'idol',said:3}),{ok:true});await win.sign({generation:3});await story.sceneEnd({scene:4,said:2});
 assert.deepEqual(await story.finish({t2:true,tr:true}),{result:'account'});assert.equal(win.saved().season1.run,null);assert.ok(win.saved().season1.epDone.s1e02>0);assert.equal(win.season.lines().n,5);
});
