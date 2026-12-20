// 나의 서울 드라마 3화의 저장 통로(장 261217-LIFE-seoul-drama-ep3-play 「누가 언제 3화를 여나」, 「저장」, 시험 계획의 「통로와 저장소」).
// 2화의 통로는 season1-host.test.mjs와 season1-windows.test.mjs가 그대로 본다. 여기는 3화를 열기, 장면 끝 저장, 마침의 결과 넷,
// 2화만 아는 옛 기기 기록, 다시 해도 바뀌지 않는 처음 연 때와 마친 때, 처음 마칠 때 한 번만 나가는 world_ep3_done을 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readSeason1} from '../season1-store.mjs';
import {불변식어김} from '../../drama/s1/진도기록.mjs';
import {createWorldPlayHost} from '../../play-common/account-host.mjs';
import {LIFE_PROGRESS_KEY} from '../life-progress.mjs';
import {accountServer,openWindow,memory,seed,split,settled,follow,holdReply,lagged} from './season1-fixture.mjs';

const EP3='s1e03',DONE=['world_ep3_done'];
const WAIT=reason=>({state:'wait',scene:null,reason}),IS=(state,scene=null,reason=null)=>({state,scene,reason});
const ep3=win=>win.season.cell({ep:EP3});
// 2화를 마친 학생의 시즌 1 칸. 지원서(선배, noctin), 첫 오디션의 꿈, 2화를 연 때와 마친 때가 있고 1급 응시 기록은 없다.
const EP2_DONE={ep1DoneAt:2000,team:'noctin',addr:'선배',epOpen:{s1e02:3000},epDone:{s1e02:4000},firstAudition:{dream:'idol',at:3500},runsOver:[2900]};
const kept=storage=>[...storage.map.keys()].filter(key=>key.includes('season1.kept'));
// 셈 표시: 셈 전 후보는 앞 열쇠에, 결정(셌음, 버림)은 끝에 ':end'를 붙인 열쇠에 있다. 결정이 있으면 그것을 본다(시즌 1 호스트의 markOf와 같은 차례)
const MARK='synk.world.season1.mark.v1:acc-a:s1e03';
const markOn=(storage,key=MARK)=>{const read=k=>{try{return JSON.parse(storage.getItem(k)??'null');}catch{return null;}};return read(key+':end')??read(key);};
async function account(t,over={},season=EP2_DONE,options={}){
 const server=seed(accountServer(),over,season),win=await openWindow({server,...options});t.after(()=>win.close());
 return Object.assign(win,{saved:()=>server.record('acc-a')});
}
/** 3화를 열고 정한 장면 앞까지 간다. */
async function upTo(win,scene=5,said=0){
 const story=win.season.story(EP3),opened=await story.open();assert.equal(opened.ok,true,JSON.stringify(opened));
 for(let at=opened.run.scene;at<scene;at++)assert.deepEqual(await story.sceneEnd({scene:at,said}),{ok:true});
 return story;
}

test('3화 통로의 모양: 2화 통로와 같은 이름에 지원서만 없고 얼려 둔다. 기본은 2화이고 모르는 화는 던진다',async t=>{
 const win=await account(t),story=win.season.story(EP3);
 assert.deepEqual(Object.keys(story).sort(),['ep','finish','open','road','sceneEnd','version']);assert.deepEqual([story.version,story.ep],[1,EP3]);assert.ok(Object.isFrozen(story));
 const second=win.season.story();assert.equal(second.ep,'s1e02');assert.equal(typeof second.apply,'function');
 for(const ep of ['s1e09','s1e01','x',null])assert.throws(()=>win.season.story(ep),TypeError,String(ep));
 assert.equal(win.season.cell({ep:'s1e09'}),null);
});

/* ── 열림 표 ── */
test('열림 표: 3화 칸은 1급 기록 없이 2화를 마치면 시작이고, 하던 판은 그 장면, 마치면 끝이다. 저장하지 않는 판은 2화 칸과 같다',async t=>{
 const cell=async(over,season,options={})=>(await account(t,over,season)).season.cell({ep:EP3,...options});
 const RUN3={ep:EP3,day:3,dream:'idol',again:false,at:7000};
 assert.deepEqual(await cell({scenes:[{id:'booth',at:1000}]},null),IS('locked'),'1화 전');
 assert.deepEqual(await cell({},null),IS('locked'),'1화만 마침');
 assert.deepEqual(await cell({},{...EP2_DONE,epDone:{}}),IS('locked'),'2화를 열고 지원서도 냈지만 마치지 않음');
 assert.deepEqual(await cell({},EP2_DONE),IS('start'));
 assert.deepEqual(await cell({},{...EP2_DONE,run:RUN3}),IS('continue',3));
 assert.deepEqual(await cell({},{...EP2_DONE,epOpen:{s1e02:3000,s1e03:7000},epDone:{s1e02:4000,s1e03:9000},runsOver:[7000,2900]}),IS('done'));
 assert.deepEqual(await cell({},{...EP2_DONE,epOpen:{s1e02:3000,s1e03:7000},epDone:{s1e02:4000,s1e03:9000},runsOver:[7000,2900],run:{...RUN3,at:9500,again:true}}),IS('continue',3),'다시 하던 판도 이어 한다');
 assert.deepEqual(await cell({},{...EP2_DONE,run:{...RUN3,ep:'s1e02'}}),IS('start'),'자리에 2화 판이 있으면 3화는 처음부터다');
 for(const season of [EP2_DONE,{...EP2_DONE,run:RUN3}])assert.deepEqual(await cell({},season,{keep:true}),IS('saved'));
 assert.deepEqual(await cell({},{...EP2_DONE,epDone:{}},{keep:true}),IS('locked'),'잠긴 칸은 저장하지 않는 판이어도 잠긴다');
 for(const day of [0,6,99])assert.deepEqual(await cell({},{...EP2_DONE,run:{...RUN3,day}}),IS('start'),`깨진 자리 ${day}`);
});
test('열림 표: 손님의 3화 칸은 손님이라는 까닭의 잠김이고, 3화 스위치가 닫혀 있으면 null이다',async t=>{
 const guest=await openWindow({server:accountServer(),owner:'guest'});t.after(()=>guest.close());
 assert.deepEqual(ep3(guest),IS('locked',null,'손님'));guest.season.ep1Done();
 assert.deepEqual(ep3(guest),IS('locked',null,'손님'),'1화를 마쳐도 3화는 로그인 안내가 아니다');assert.deepEqual(guest.season.cell(),IS('login'),'2화 칸은 그대로다');
 assert.deepEqual(await guest.season.recheck({ep:EP3}),IS('locked',null,'손님'));
 const win=await account(t);win.on=ep=>ep!==EP3;
 assert.equal(ep3(win),null);assert.equal(await win.season.recheck({ep:EP3}),null);assert.deepEqual(win.season.cell(),IS('done'),'2화 칸은 스위치가 따로다');
 win.on=true;assert.deepEqual(ep3(win),IS('start'));
});
test('열림 표: 불러오는 중, 갈림, 읽지 못함은 2화 칸과 같은 까닭이고, 다시 불러오면 열린다',async t=>{
 const win=await account(t);
 const go=win.server.hold();win.signNow({generation:2});
 assert.deepEqual(ep3(win),WAIT('불러오는중'));go();await win.life.ready;assert.deepEqual(ep3(win),IS('start'));
 await split(win);assert.deepEqual(ep3(win),WAIT('고를것있음'));await win.choose('remote');assert.deepEqual(ep3(win),IS('start'));
 const other=await account(t);other.server.down=true;await other.sign({generation:2});
 assert.deepEqual(ep3(other),WAIT('읽지못함'));assert.deepEqual(await other.season.recheck({ep:EP3}),WAIT('읽지못함'));
 other.server.down=false;assert.deepEqual(await other.season.recheck({ep:EP3,keep:false}),IS('start'));
});

/* ── 3화 열기 ── */
test('3화를 열면 처음 연 때와 1번 장면의 자리를 적고, 학생, 2화 지원서, 첫 오디션의 꿈으로 답한다. 1급 기록은 지어 적지 않는다',async t=>{
 const win=await account(t,{dream:'actor'}),opened=await win.season.story(EP3).open();
 assert.deepEqual(opened,{ok:true,run:{scene:1,dream:'idol',again:false},student:{name:'사라',nameEn:'SARA',from:'몽골'},call:'선배',application:{call:'선배',team:'noctin',addr:'선배'},door:null,done:false});
 const season=win.progress.season1();
 assert.ok(season.epOpen.s1e03>0);assert.deepEqual([season.epOpen.s1e02,season.epDone.s1e02,season.epDone.s1e03],[3000,4000,undefined],'2화의 때는 그대로다');
 assert.deepEqual([season.run.ep,season.run.day,season.run.dream,season.run.again],[EP3,1,'idol',false]);
 assert.deepEqual([season.auditions,season.auditionDoor],[[],null]);
 assert.deepEqual(ep3(win),IS('continue',1));assert.deepEqual(win.season.cell(),IS('done'),'2화 칸은 「2화 끝」 그대로다');
 await win.port.flush();assert.deepEqual(readSeason1(win.saved().season1),season,'계정에도 닿는다');
 assert.deepEqual(win.sent,[]);assert.deepEqual(win.calls,[]);assert.deepEqual(불변식어김(win.progress.arrival()),[]);
 // 첫 오디션이 없는 기록은 지금 고른 꿈이다
 const plain=await account(t,{dream:'actor'},{...EP2_DONE,firstAudition:null});assert.equal((await plain.season.story(EP3).open()).run.dream,'actor');
});
test('3화를 열지 못하면 까닭을 답하고 아무것도 적지 않는다. 열지 못한 때가 3화를 처음 연 때로 남지 않는다',async t=>{
 for(const [over,season] of [[{},{...EP2_DONE,epDone:{}}],[{},null],[{scenes:[]},null]]){
  const win=await account(t,over,season),text=win.progress.savedText();
  assert.deepEqual(await win.season.story(EP3).open(),{ok:false,reason:'앞화안마침'},JSON.stringify(season));
  assert.equal(win.progress.savedText(),text);assert.deepEqual(kept(win.storage),[]);assert.deepEqual(win.sent,[]);
 }
 // 2화를 마친 뒤에 열면 그때가 처음 연 때다
 const later=await account(t,{},{...EP2_DONE,epDone:{}});await later.season.story(EP3).open();
 const second=later.season.story(),run=await second.open();assert.equal(run.ok,true);for(const scene of [1,2,3,4])await second.sceneEnd({scene,dream:'idol'});
 assert.equal((await second.finish()).result,'account');const at=later.clock.now;
 assert.equal((await later.season.story(EP3).open()).ok,true);assert.ok(later.progress.season1().epOpen.s1e03>at,'열지 못했던 때가 남지 않았다');
 // 2화를 마쳤는데 적지 못하고 닫은 판이 이 기기에 남아 있으면, 그 마침을 먼저 적고 3화를 연다
 const held=await account(t,{},{...EP2_DONE,epDone:{},run:{ep:'s1e02',day:5,dream:'idol',again:false,at:3000}});
 held.storage.setItem('synk.world.season1.kept.v2:acc-a:closed',JSON.stringify({version:3,ep1:2000,made:null,opened:{s1e02:3000,s1e03:null},done:{s1e02:4100,s1e03:null},first:{dream:'idol',at:3500},run:null,over:[3000],dropped:[],application:null}));
 const reopened=await held.season.story(EP3).open();assert.equal(reopened.ok,true,JSON.stringify(reopened));
 await held.port.flush();assert.deepEqual(held.saved().season1.epDone,{s1e02:4100});assert.ok(held.saved().season1.epOpen.s1e03>0);assert.deepEqual(kept(held.storage),[]);
 const torn=await account(t);await split(torn);assert.deepEqual(await torn.season.story(EP3).open(),{ok:false,reason:'고를것있음'});
 const down=await account(t);down.server.down=true;await down.sign({generation:2});assert.deepEqual(await down.season.story(EP3).open(),{ok:false,reason:'읽지못함'});
 const full=await account(t);full.storage.full=true;assert.deepEqual(await full.season.story(EP3).open(),{ok:false,reason:'저장못함'});assert.equal(full.progress.season1().run,null);
 full.storage.full=false;assert.equal((await full.season.story(EP3).open()).ok,true);
 const slow=await account(t),go=slow.server.hold();slow.signNow({generation:2});
 const opening=follow(slow.season.story(EP3).open());await settled();assert.equal(opening.done,false);slow.late();await opening.end;assert.deepEqual(opening.value,{ok:false,reason:'불러오는중'});go();
 const guest=await openWindow({server:accountServer(),owner:'guest'});t.after(()=>guest.close());guest.season.ep1Done();
 assert.deepEqual(await guest.season.story(EP3).open(),{ok:false,reason:'읽지못함'},'손님에게는 3화를 열지 않는다');
});

/* ── 장면 끝과 이어 하기 ── */
test('이어 하기: 3화의 1번부터 4번 장면이 끝날 때마다 다음 자리를 적고, 닫았다 열면 그 장면 처음부터다',async t=>{
 const win=await account(t),story=win.season.story(EP3);await story.open();
 const at=win.progress.season1().run.at;
 for(const scene of [1,2,3,4]){
  assert.deepEqual(await story.sceneEnd({scene,said:1}),{ok:true});assert.deepEqual(ep3(win),IS('continue',scene+1),'쉬기를 누르기 전에 이미 옮겨져 있다');
  await win.port.flush();
  const next=await openWindow({server:win.server,clock:win.clock});t.after(()=>next.close());
  assert.deepEqual(next.season.cell({ep:EP3}),IS('continue',scene+1));
  const opened=await next.season.story(EP3).open();assert.equal(opened.run.scene,scene+1);assert.equal(next.progress.season1().run.at,at,'이어 해도 판의 시작 때는 그대로다');
  assert.equal(next.progress.revision(),win.saved().revision,'다시 열기만 해서는 새로 저장하지 않는다');
 }
 for(const scene of [0,5,6,1.5,'2',null,undefined])assert.deepEqual(await story.sceneEnd({scene}),{ok:false},String(scene));
 assert.deepEqual(win.progress.season1().firstAudition,{dream:'idol',at:3500},'3화의 장면은 첫 오디션을 적지 않는다');
 assert.deepEqual(await win.season.story(EP3).sceneEnd({scene:1}),{ok:false},'열지 않은 통로다');
});
test('이어 하기: 장면 끝은 끊겨 있어도 이 기기에 적히면 끝나고, 이미 지난 장면은 자리를 되돌리지 않는다',async t=>{
 const win=await account(t),story=win.season.story(EP3);await story.open();win.server.down=true;
 assert.deepEqual(await story.sceneEnd({scene:1}),{ok:true});assert.deepEqual(await story.sceneEnd({scene:2}),{ok:true});assert.equal(win.progress.season1().run.day,3);
 assert.deepEqual(await story.sceneEnd({scene:1}),{ok:true});assert.equal(win.progress.season1().run.day,3);
 win.server.down=false;await win.port.retry();assert.equal(win.saved().season1.run.day,3);
});
test('자리 한 칸: 3화를 하던 중에 끝낸 2화를 다시 해도 3화의 이어 하기 자리가 남고, 다시 하는 2화는 그 창에서만 이어진다',async t=>{
 const win=await account(t);await upTo(win,4);await win.port.flush();const seat3=win.saved().season1.run;assert.deepEqual(ep3(win),IS('continue',4));
 const second=win.season.story(),opened=await second.open();assert.deepEqual(opened.run,{scene:1,dream:'idol',again:true});
 assert.deepEqual([ep3(win),win.season.cell()],[IS('continue',4),IS('done')],'다시 하는 2화는 3화의 자리를 덮지 않는다');
 for(const scene of [1,2,3,4])assert.deepEqual(await second.sceneEnd({scene,dream:'idol'}),{ok:true},String(scene));
 assert.deepEqual(ep3(win),IS('continue',4));
 assert.deepEqual(await second.finish(),{result:'account'});await win.port.flush();
 assert.deepEqual(win.saved().season1.run,seat3,'계정의 자리도 3화 그대로다');assert.deepEqual([ep3(win),win.season.cell()],[IS('continue',4),IS('done')]);
 assert.deepEqual(win.sent,[]);assert.deepEqual(win.season.lines('s1e02'),{n:0,t2:false,tr:false},'다시 마친 2화의 객석은 그대로 낸다');
 const next=await openWindow({server:win.server,clock:win.clock});t.after(()=>next.close());
 assert.deepEqual(ep3(next),IS('continue',4),'새 창에서도 3화는 4번 장면부터다');assert.equal((await next.season.story(EP3).open()).run.scene,4);
});
test('자리 한 칸: 3화의 자리를 두고 다시 하는 2화는, 그사이 다른 기기가 그 3화를 마쳐 자리가 비어도 그 창에서만 이어진다',async t=>{
 const win=await account(t);await upTo(win,4);await win.port.flush();
 const second=win.season.story();assert.equal((await second.open()).ok,true);
 const other=await openWindow({server:win.server,clock:win.clock});t.after(()=>other.close());
 assert.deepEqual(await (await upTo(other)).finish(),{result:'account'});
 assert.deepEqual(await win.season.recheck({ep:EP3}),IS('done'));
 assert.deepEqual(await second.sceneEnd({scene:1,dream:'idol'}),{ok:true});await win.port.flush();
 assert.deepEqual([win.season.cell(),win.saved().season1.run??null],[IS('done'),null],'빈 자리에도 앉지 않는다');
});
test('자리 한 칸: 이미 마친 화를 다시 하던 판끼리는 나중에 연 판이 자리에 앉는다',async t=>{
 const win=await account(t);assert.deepEqual(await (await upTo(win)).finish(),{result:'account'});   // 3화까지 마쳤다
 const third=win.season.story(EP3);assert.deepEqual((await third.open()).run,{scene:1,dream:'idol',again:true});
 assert.deepEqual(await third.sceneEnd({scene:1}),{ok:true});assert.deepEqual(ep3(win),IS('continue',2));
 const second=win.season.story();assert.deepEqual((await second.open()).run,{scene:1,dream:'idol',again:true});
 assert.deepEqual([win.season.cell(),ep3(win)],[IS('continue',1),IS('done')],'다시 하던 3화는 놓이고 2화가 자리에 앉는다');
});
test('자리 한 칸: 끝낸 2화를 다시 하던 중에 3화를 열면 2화 다시 하기가 놓이고, 놓인 2화 통로는 3화의 자리를 빼앗지 않는다',async t=>{
 const win=await account(t),second=win.season.story();   // 2화를 마쳤고 3화는 아직 열지 않았다
 await second.open();await second.sceneEnd({scene:1});await second.sceneEnd({scene:2});assert.deepEqual(win.season.cell(),IS('continue',3));
 const third=win.season.story(EP3);assert.equal((await third.open()).run.scene,1);assert.deepEqual([win.season.cell(),ep3(win)],[IS('done'),IS('continue',1)]);
 assert.deepEqual(await second.sceneEnd({scene:3,dream:'idol'}),{ok:true});assert.deepEqual(ep3(win),IS('continue',1));assert.equal(win.progress.season1().run.ep,EP3);
});
test('자리 한 칸(고르기): 다른 기기가 3화를 하는 사이 맞추기 전에 끝낸 2화를 다시 연 기기가 갈려 어느 쪽을 골라도, 3화의 이어 하기 자리가 남고 그 판을 놓은 판에 넣지 않는다',async t=>{
 for(const choice of ['local','remote']){
  const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
  const b=await openWindow({server,clock});t.after(()=>b.close());   // 자리가 빈 기록을 받은 채 열려 있던 기기
  const a=await openWindow({server,clock});t.after(()=>a.close());
  await upTo(a,4);await a.port.flush();const seat3=server.record('acc-a').season1.run;assert.equal(seat3.ep,EP3);
  b.link.down=true;const second=b.season.story();assert.deepEqual((await second.open()).run,{scene:1,dream:'idol',again:true},choice);
  assert.equal(b.progress.season1().run.ep,'s1e02','맞추기 전이라 이 기기에서는 2화 다시 하기가 자리에 앉았다');
  assert.deepEqual(await second.sceneEnd({scene:1,dream:'idol',said:1}),{ok:true});
  b.link.down=false;await b.port.retry().catch(()=>{});assert.equal(b.port.status().phase,'conflict',choice);
  assert.deepEqual(await b.choose(choice),{ok:true},choice);await b.port.flush();
  const {run,runsDropped}=server.record('acc-a').season1;
  assert.deepEqual(run,seat3,`${choice}: 3화의 자리가 남는다`);assert.equal((runsDropped??[]).includes(seat3.at),false,`${choice}: 3화 판은 놓은 판이 아니다`);
  assert.deepEqual([ep3(b),b.season.cell()],[IS('continue',4),IS('done')],choice);
  assert.deepEqual(await second.sceneEnd({scene:2,dream:'idol'}),{ok:true},`${choice}: 다시 하던 2화는 그 창에서만 이어진다`);await b.port.flush();
  assert.deepEqual(server.record('acc-a').season1.run,seat3,choice);
  assert.deepEqual(await a.season.recheck({ep:EP3}),IS('continue',4),choice);assert.equal((await a.season.story(EP3).open()).run.scene,4,choice);
 }
});
test('자리 한 칸(고르기): 끊긴 채 3화를 하던 기기가 어느 쪽을 골라도, 그사이 다른 기기가 계정의 자리에 앉힌 2화 다시 하기보다 3화의 판이 남는다',async t=>{
 for(const choice of ['remote','local']){
  const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
  const a=await openWindow({server,clock});t.after(()=>a.close());a.link.down=true;
  const third=await upTo(a,4);const mine=a.progress.season1().run;assert.equal(mine.ep,EP3);
  const b=await openWindow({server,clock});t.after(()=>b.close());
  const second=b.season.story();assert.deepEqual((await second.open()).run,{scene:1,dream:'idol',again:true});await b.port.flush();
  assert.equal(server.record('acc-a').season1.run.ep,'s1e02','계정의 자리에는 다른 기기의 2화 다시 하기가 있다');
  a.link.down=false;await a.port.retry().catch(()=>{});
  assert.deepEqual(await a.choose(choice),{ok:true},choice);await a.port.flush();
  const {run}=server.record('acc-a').season1;assert.deepEqual([run.ep,run.at,run.day],[EP3,mine.at,4],`${choice}: 3화의 판이 남는다`);assert.deepEqual(ep3(a),IS('continue',4),choice);
  assert.deepEqual(await third.sceneEnd({scene:4}),{ok:true});await a.port.flush();assert.equal(server.record('acc-a').season1.run.day,5,choice);
  await b.season.recheck({ep:EP3});assert.deepEqual(await second.sceneEnd({scene:1,dream:'idol'}),{ok:true});await b.port.flush();
  assert.equal(server.record('acc-a').season1.run.ep,EP3,`${choice}: 밀려난 2화 다시 하기는 자리를 되찾지 않는다`);
 }
});
test('자리 한 칸(고르기): 끊긴 채 2화를 처음 하던 기기가 어느 쪽을 골라도, 그사이 다른 기기가 2화를 마치고 하던 3화의 판이 남는다(2화를 마친 것은 고르지 않은 쪽에만 있을 수 있다)',async t=>{
 for(const choice of ['local','remote']){
  const server=seed(accountServer(),{},{ep1DoneAt:2000}),clock={now:10000};
  const b=await openWindow({server,clock});t.after(()=>b.close());b.link.down=true;
  const mine=b.season.story();assert.equal((await mine.open()).ok,true,choice);assert.deepEqual(await mine.sceneEnd({scene:1}),{ok:true});
  assert.equal(b.progress.season1().run.ep,'s1e02','끊긴 기기는 2화를 처음 하던 중이다');
  const a=await openWindow({server,clock});t.after(()=>a.close());const second=a.season.story();
  assert.equal((await second.open()).ok,true);await second.sceneEnd({scene:1});await second.apply({call:'선배',picked:'noctin'});await second.sceneEnd({scene:3,dream:'idol'});await second.sceneEnd({scene:4});
  assert.deepEqual(await second.finish(),{result:'account'});await upTo(a,4);await a.port.flush();
  const seat3=server.record('acc-a').season1.run;assert.equal(seat3.ep,EP3);
  b.link.down=false;await b.port.retry().catch(()=>{});
  assert.deepEqual(await b.choose(choice),{ok:true},choice);await b.port.flush();
  const {run,runsDropped=[]}=server.record('acc-a').season1;
  assert.deepEqual(run,seat3,`${choice}: 3화의 판이 남는다`);assert.ok(!runsDropped.includes(seat3.at),`${choice}: 남는 판은 놓은 판에 적지 않는다`);
  assert.deepEqual(ep3(b),IS('continue',4),choice);assert.deepEqual(불변식어김(b.progress.arrival()),[]);
 }
});

/* ── 마침과 셈 ── */
test('마침: 3화를 마친 때를 적고 자리를 비우며 world_ep3_done을 한 번 보낸다. 다시 해도 처음 연 때와 마친 때가 바뀌지 않고 다시 보내지 않는다',async t=>{
 const win=await account(t),story=await upTo(win,5,2);assert.deepEqual(win.sent,[]);
 assert.deepEqual(await story.finish({t2:true,tr:false}),{result:'account'});
 const first=win.saved().season1;assert.ok(first.epDone.s1e03>=first.epOpen.s1e03);assert.equal(first.run,null);assert.deepEqual([first.epOpen.s1e02,first.epDone.s1e02],[3000,4000]);
 assert.deepEqual(ep3(win),IS('done'));assert.deepEqual(win.season.cell(),IS('done'));assert.deepEqual(불변식어김(win.progress.arrival()),[]);
 assert.deepEqual(win.sent,DONE,'행동 이름 하나만 넘긴다. 이름과 팀은 싣지 않는다');
 assert.deepEqual(win.season.lines(EP3),{n:8,t2:true,tr:false});assert.deepEqual(win.season.lines(),{n:8,t2:true,tr:false});assert.equal(win.season.lines('s1e02'),null,'다른 화의 객석으로 내지 않는다');
 // 다시 하기
 const again=win.season.story(EP3),opened=await again.open();assert.deepEqual(opened.run,{scene:1,dream:'idol',again:true});assert.equal(opened.done,true);
 for(const scene of [1,2,3,4])await again.sceneEnd({scene});
 assert.deepEqual(await again.finish(),{result:'account'});
 const second=win.saved().season1;assert.deepEqual([second.epOpen,second.epDone],[first.epOpen,first.epDone]);assert.deepEqual(second.runsOver.slice(1),first.runsOver,'끝낸 판은 새것이 앞에 더해진다');
 assert.deepEqual(win.sent,DONE,'다시 마친 것은 보내지 않는다');
 // 새 창에서 다시 마쳐도 보내지 않는다
 const next=await openWindow({server:win.server,clock:win.clock});t.after(()=>next.close());
 const third=await upTo(next);assert.equal((await third.finish()).result,'account');assert.deepEqual(next.sent,[]);assert.deepEqual(next.server.record('acc-a').season1.epDone,first.epDone);
});
test('마침: 저장하지 못하면 그 자리에 머물고 보내지 않으며, 다시 저장하면 끝나고 그때 한 번 보낸다. 닫았다 열면 마지막 장면부터다',async t=>{
 const win=await account(t),story=await upTo(win);await win.port.flush();
 win.storage.full=true;assert.deepEqual(await story.finish(),{result:'failed',reason:'저장못함'});assert.deepEqual(ep3(win),IS('continue',5));assert.deepEqual(win.sent,[]);assert.equal(win.season.lines(EP3),null);
 win.storage.full=false;assert.deepEqual(await story.finish(),{result:'account'});assert.deepEqual(ep3(win),IS('done'));assert.deepEqual(win.sent,DONE);
 const other=await account(t),theirs=await upTo(other);await other.port.flush();
 other.storage.full=true;await theirs.finish();other.storage.full=false;
 const again=other.season.story(EP3),opened=await again.open();assert.equal(opened.run.scene,5);assert.equal(opened.done,false);
 assert.deepEqual(await again.finish(),{result:'account'});assert.equal(other.saved().season1.run,null);assert.deepEqual(other.sent,DONE,'못 적은 첫 마침을 다시 끝내면 그때 한 번 보낸다');
 const none=await account(t);assert.deepEqual(await none.season.story(EP3).finish(),{result:'failed',reason:'저장못함'},'열지 않은 판은 끝낼 수 없다');assert.deepEqual(none.sent,[]);
});
test('마침: 8초 안에 서버 기록을 확인하지 못하면 이 기기에 저장함이고, 그때는 세지 않다가 계정이 같은 마친 때를 확인한 다음 기회에 한 번 센다',async t=>{
 const win=await account(t),story=await upTo(win);await win.port.flush();
 const go=win.server.hold(),ending=follow(story.finish());await settled();assert.equal(ending.done,false);assert.deepEqual(win.sent,[]);
 win.late();await ending.end;assert.deepEqual(ending.value,{result:'device'});assert.deepEqual(win.sent,[],'계정이 확인하기 전에는 세지 않는다');assert.equal(win.saved().season1.epDone.s1e03,undefined);
 go();await settled();await win.port.flush();assert.ok(win.saved().season1.epDone.s1e03>0);
 assert.deepEqual(await win.season.settle(),{ok:true});assert.deepEqual(win.sent,DONE,'다음 기회에 한 번 센다');
 assert.deepEqual(await win.season.recheck({ep:EP3}),IS('done'));assert.deepEqual(win.sent,DONE);
});
test('마침: 끊긴 채 끝내면 이 기기에 저장함이고, 기기에도 적지 못하면 저장하지 못함이다',async t=>{
 const one=await account(t),story=await upTo(one);await one.port.flush();one.link.down=true;
 assert.deepEqual(await story.finish(),{result:'device'});assert.deepEqual(ep3(one),IS('done'));assert.deepEqual(one.sent,[]);
 one.link.down=false;await one.port.retry();assert.ok(one.saved().season1.epDone.s1e03>0);
 await one.season.recheck({ep:EP3});assert.deepEqual(one.sent,DONE,'다시 이어져 계정이 그 때를 확인하면 한 번 센다');
 const two=await account(t),theirs=await upTo(two);await two.port.flush();two.link.down=true;two.storage.full=true;
 assert.deepEqual(await theirs.finish(),{result:'failed',reason:'저장못함'});assert.deepEqual(ep3(two),IS('continue',5));assert.deepEqual(two.sent,[]);
});
test('마침: 적기 전부터 갈려 있으면 고르기 창이고, 고른 뒤 적히며 계정이 그 마친 때를 확인하면 한 번 센다. 서버가 받지 않아도 고르기 창이고 적힌 척하지 않는다',async t=>{
 for(const choice of ['remote','local']){
  const win=await account(t),story=await upTo(win);await win.port.flush();await split(win);
  assert.deepEqual(await story.finish(),{result:'choose'},choice);assert.deepEqual(win.calls,['choose']);assert.deepEqual(win.sent,[]);
  assert.deepEqual(await win.choose(choice),{ok:true});
  await win.port.flush();await win.season.settle();assert.deepEqual(win.sent,DONE,choice);const {season1,later}=win.saved();assert.ok(season1.epDone.s1e03>0);assert.equal(season1.run,null);assert.deepEqual(ep3(win),IS('done'));
  assert.equal(later,choice==='remote'?'다른 기기':undefined);
 }
 const win=await account(t),story=await upTo(win);await win.port.flush();
 win.server.refuse='PLAY_DATA_TOO_LARGE';assert.deepEqual(await story.finish(),{result:'choose'});assert.deepEqual(win.sent,[]);assert.equal(win.saved().season1.epDone.s1e03,undefined);
 win.server.refuse=null;assert.deepEqual(await win.choose('local'),{ok:true});await win.port.flush();await win.season.settle();assert.ok(win.saved().season1.epDone.s1e03>0);assert.deepEqual(win.sent,DONE);
});
test('셈: 다른 기기가 먼저 3화를 마쳐 그 때가 남으면, 이 기기에서 늦게 마치고 어느 쪽을 골라도 계정의 마친 때는 그대로이고 다시 세지 않는다(설계 검토 재현 3: 둘째 회차 GA3)',async t=>{
 for(const choice of ['remote','local']){
  const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
  const a=await openWindow({server,clock});t.after(()=>a.close());const mine=await upTo(a);await a.port.flush();
  const b=await openWindow({server,clock});t.after(()=>b.close());   // 다른 기기(따로 둔 저장소)
  const theirs=await upTo(b);assert.deepEqual(await theirs.finish(),{result:'account'});assert.deepEqual(b.sent,DONE);const first=server.record('acc-a').season1.epDone.s1e03;
  assert.deepEqual(await mine.finish(),{result:'choose'},choice);assert.ok(a.progress.season1().epDone.s1e03>first,'이 기기의 마친 때가 늦다');
  assert.deepEqual(await a.choose(choice),{ok:true});await a.port.flush();await a.season.recheck({ep:EP3});await b.season.recheck({ep:EP3});
  assert.equal(server.record('acc-a').season1.epDone.s1e03,first,`${choice}: 계정에 먼저 닿은 마친 때가 남는다`);
  assert.deepEqual([a.sent,b.sent],[[],DONE],choice);assert.deepEqual(ep3(a),IS('done'));
 }
});
test('셈: 두 기기가 안 마친 3화를 따로 열고, 끊긴 기기가 늦게 마쳐 이 기기에 저장하면 세지 않는다. 먼저 계정에 저장한 기기의 한 번만 남고 고른 뒤에도 그렇다',async t=>{
 for(const choice of ['remote','local']){
  const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
  const a=await openWindow({server,clock});t.after(()=>a.close());a.link.down=true;const late=await upTo(a);
  const b=await openWindow({server,clock});t.after(()=>b.close());const first=await upTo(b);
  assert.notEqual(a.progress.season1().run.at,b.progress.season1().run.at,'두 기기가 판을 따로 열었다');
  assert.deepEqual(await first.finish(),{result:'account'});assert.deepEqual(b.sent,DONE);
  assert.deepEqual(await late.finish(),{result:'device'},choice);assert.deepEqual(a.sent,[],`${choice}: 늦게 마친 기기는 그 자리에서 세지 않는다`);
  a.link.down=false;await a.port.retry().catch(()=>{});
  assert.deepEqual(await a.choose(choice),{ok:true},choice);await a.port.flush();await a.season.settle();
  assert.deepEqual([a.sent,b.sent],[[],DONE],`${choice}: 고른 뒤에도 셈은 먼저 마친 기기의 한 번이다`);assert.deepEqual(ep3(a),IS('done'));
 }
});
const LATE_FINISH={'그대로':'choose','서버 기록을 받음':'account','끊김':'device'};   // 뒤에 마친 B의 마침 결과
test('셈: 두 기기가 같은 판을 이어 하다 A가 먼저, B가 뒤에 마치면 A의 한 번만 센다. B가 그사이 A의 마침이 든 서버 기록을 받았거나 끊긴 채 마쳐도 같다',async t=>{
 for(const how of ['그대로','서버 기록을 받음','끊김'])for(const choice of ['remote','local']){
  const server=seed(accountServer(),{},EP2_DONE),clock={now:10000},label=`${how}, ${choice}`;
  const a=await openWindow({server,clock});t.after(()=>a.close());const one=await upTo(a);await a.port.flush();
  const b=await openWindow({server,clock});t.after(()=>b.close());const two=b.season.story(EP3),opened=await two.open();
  assert.equal(opened.run.scene,5,label);assert.equal(b.progress.season1().run.at,a.progress.season1().run.at,'같은 판이다');
  assert.deepEqual(await one.finish(),{result:'account'});assert.deepEqual(a.sent,DONE);const first=server.record('acc-a').season1.epDone.s1e03;
  if(how==='서버 기록을 받음'){   // B는 A의 마침이 든 서버 기록을 받았다(GPT GB4: 마치기 전에 받았는지 본다)
   await b.port.retry().catch(()=>{});assert.equal(b.port.peek()?.season1?.epDone?.s1e03,first,`${label}: B가 마치기 전에 서버가 확인해 준 기록에 A의 마친 때가 있다`);
  }
  b.link.down=how==='끊김';
  const late=await two.finish();assert.deepEqual(late,{result:LATE_FINISH[how]},label);assert.deepEqual(b.sent,[],`${label}: 뒤에 마친 B는 세지 않는다`);
  b.link.down=false;await b.port.retry().catch(()=>{});
  if(b.port.status().phase==='conflict')assert.deepEqual(await b.choose(choice),{ok:true},label);
  await b.port.flush();await b.season.settle();
  assert.deepEqual([a.sent,b.sent],[DONE,[]],label);assert.equal(server.record('acc-a').season1.epDone.s1e03,first,`${label}: 고른 뒤에도 A의 마친 때 그대로다`);assert.deepEqual(ep3(b),IS('done'),label);
 }
});
test('셈: 먼저 마친 기기의 보낼 목록이 8초를 넘겨 계정에 닿으면 그 답이 온 자리에서 세고, 늦게 마친 기기가 어느 쪽을 골라도 계정에는 이른 연 때와 먼저 닿은 마친 때가 남고 셈은 먼저 마친 기기의 한 번이다',async t=>{
 for(const choice of ['local','remote']){
  const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
  const a=await openWindow({server,clock});t.after(()=>a.close());a.link.down=true;const late=await upTo(a);   // 끊긴 채 3화를 먼저 열었다
  const opened=a.progress.season1().epOpen.s1e03;
  const b=await openWindow({server,clock});t.after(()=>b.close());const first=await upTo(b);await b.port.flush();
  const go=server.hold(),ending=follow(first.finish());await settled();b.late();await ending.end;assert.deepEqual(ending.value,{result:'device'},choice);
  go();await settled();await b.port.flush();   // B의 보낼 목록은 서버에 닿았고 B는 아직 다시 맞추지 않았다
  const firstAt=server.record('acc-a').season1.epDone.s1e03;assert.ok(firstAt>0);assert.deepEqual(b.sent,DONE,`${choice}: B의 보낼 목록이 서버에 닿고 그 답이 오면 B가 그 자리에서 한 번 센다`);
  assert.deepEqual(await late.finish(),{result:'device'});assert.ok(a.progress.season1().epDone.s1e03>firstAt);
  a.link.down=false;await a.port.retry().catch(()=>{});assert.deepEqual(await a.choose(choice),{ok:true},choice);await a.port.flush();await a.season.settle();
  const {epOpen,epDone}=server.record('acc-a').season1;assert.deepEqual([epOpen.s1e03,epDone.s1e03],[opened,firstAt],`${choice}: 이른 연 때와 먼저 마친 때가 남는다`);
  await b.season.settle();await b.season.recheck({ep:EP3});await a.season.recheck({ep:EP3});
  assert.deepEqual([a.sent,b.sent],[[],DONE],`${choice}: 셈은 먼저 마친 기기의 한 번이다`);assert.deepEqual(불변식어김(a.progress.arrival()),[]);
 }
});
test('셈: 끊긴 기기가 먼저 마치고 다른 기기가 뒤에 마쳐 계정에 저장하고 센 뒤, 먼저 마친 기기가 어느 쪽을 골라도 계정에는 먼저 닿은 다른 기기의 마친 때가 남고(연 때는 이른 쪽) 다시 세지 않는다(설계 검토 4: 정의)',async t=>{
 for(const choice of ['local','remote']){
  const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
  const a=await openWindow({server,clock});t.after(()=>a.close());a.link.down=true;const early=await upTo(a);
  assert.deepEqual(await early.finish(),{result:'device'});const {epOpen:{s1e03:opened},epDone:{s1e03:done}}=a.progress.season1();
  const b=await openWindow({server,clock});t.after(()=>b.close());assert.deepEqual(await (await upTo(b)).finish(),{result:'account'});assert.deepEqual(b.sent,DONE);
  const theirs=server.record('acc-a').season1.epDone.s1e03;assert.ok(theirs>done);
  a.link.down=false;await a.port.retry().catch(()=>{});assert.deepEqual(await a.choose(choice),{ok:true},choice);await a.port.flush();await a.season.settle();await a.season.recheck({ep:EP3});
  const {epOpen,epDone}=server.record('acc-a').season1;assert.deepEqual([epOpen.s1e03,epDone.s1e03],[opened,theirs],choice);assert.deepEqual(불변식어김(a.progress.arrival()),[]);
  assert.deepEqual([a.sent,b.sent],[[],DONE],`${choice}: 계정에 먼저 닿아 센 기기의 한 번이다`);
  assert.equal(markOn(a.storage).state,'gone','다른 마친 때가 확인되어 A의 셈 표시는 버렸다');
  assert.deepEqual(kept(a.storage),[],`${choice}: 계정에 마친 때가 있으니 A가 든 이른 마친 때는 놓아 기기에 적어 둘 것이 남지 않는다`);
 }
});
test('셈: 같은 기기의 한 탭이 끊긴 채 3화를 마쳐 이 기기에만 저장하고 다른 탭이 갈린 기록을 골라도, 계정에는 먼저 닿은 마친 때가 남고 셈은 계정에 먼저 닿은 기기의 한 번이다',async t=>{
 for(const order of ['다른 기기가 먼저','이 기기가 먼저'])for(const choice of ['local','remote']){
  const server=seed(accountServer(),{},EP2_DONE),clock={now:10000},storage=memory(),label=`${order}, ${choice}`;
  const one=await openWindow({server,storage,clock});t.after(()=>one.close());one.link.down=true;const mine=await upTo(one);
  const other=await openWindow({server,clock});t.after(()=>other.close());const theirs=await upTo(other);
  if(order==='다른 기기가 먼저'){assert.deepEqual(await theirs.finish(),{result:'account'});assert.deepEqual(await mine.finish(),{result:'device'});}
  else{assert.deepEqual(await mine.finish(),{result:'device'});assert.deepEqual(await theirs.finish(),{result:'account'});}
  assert.deepEqual(other.sent,DONE,label);
  const want=server.record('acc-a').season1.epDone.s1e03;   // 끊긴 탭이 더 일찍 마쳤어도 계정에 먼저 닿은 것은 다른 기기의 마침이다
  const two=await openWindow({server,storage,clock});t.after(()=>two.close());   // 같은 기기의 다른 탭
  await two.port.retry().catch(()=>{});assert.equal(two.port.status().phase,'conflict',label);
  assert.deepEqual(await two.choose(choice),{ok:true},label);await two.port.flush();
  one.link.down=false;await one.season.recheck({ep:EP3});await one.season.settle();await two.season.settle();await two.season.recheck({ep:EP3});
  assert.equal(server.record('acc-a').season1.epDone.s1e03,want,`${label}: 계정에 먼저 닿은 마친 때가 남는다`);
  assert.deepEqual([other.sent,one.sent,two.sent],[DONE,[],[]],`${label}: 셈은 한 번이다`);
 }
});
test('셈: 같은 기기의 한 탭이 끊긴 채 먼저 마쳐 이 기기에만 저장하고 다른 기기가 뒤에 마쳐 센 뒤, 그동안 아무것도 보지 않은 채 열려 있던 다른 탭이 갈린 기록을 골라도 셈은 한 번이다',async t=>{
 for(const choice of ['local','remote']){
  const server=seed(accountServer(),{},EP2_DONE),clock={now:10000},storage=memory();
  const two=await openWindow({server,storage,clock});t.after(()=>two.close());two.link.down=true;   // 오래 열어 둔 다른 탭
  const one=await openWindow({server,storage,clock});t.after(()=>one.close());one.link.down=true;const mine=await upTo(one);
  const other=await openWindow({server,clock});t.after(()=>other.close());const theirs=await upTo(other);
  assert.deepEqual(await mine.finish(),{result:'device'});assert.deepEqual(await theirs.finish(),{result:'account'});assert.deepEqual(other.sent,DONE);
  const want=server.record('acc-a').season1.epDone.s1e03;assert.ok(one.progress.season1().epDone.s1e03<want);
  two.link.down=false;await two.port.retry().catch(()=>{});assert.equal(two.port.status().phase,'conflict',choice);
  assert.deepEqual(await two.choose(choice),{ok:true},choice);await two.port.flush();
  one.link.down=false;await one.season.recheck({ep:EP3});await one.season.settle();await two.season.settle();
  assert.equal(server.record('acc-a').season1.epDone.s1e03,want,`${choice}: 계정에 먼저 닿은 마친 때가 남는다`);
  assert.deepEqual([other.sent,one.sent,two.sent],[DONE,[],[]],`${choice}: 셈은 한 번이다`);
 }
});
test('셈: 기기에 본 사실을 적지 못해도(저장 공간이 찼다) 끊긴 기기가 먼저 마치고 다른 기기가 뒤에 마쳐 센 뒤 어느 쪽을 골라도 계정의 마친 때는 그대로이고 먼저 마친 기기는 세지 않는다',async t=>{
 for(const choice of ['local','remote']){
  const server=seed(accountServer(),{},EP2_DONE),clock={now:10000},storage=memory();storage.full='season1.seen';
  const a=await openWindow({server,storage,clock});t.after(()=>a.close());a.link.down=true;const early=await upTo(a);
  assert.deepEqual(await early.finish(),{result:'device'});const done=a.progress.season1().epDone.s1e03;
  const b=await openWindow({server,clock});t.after(()=>b.close());assert.deepEqual(await (await upTo(b)).finish(),{result:'account'});
  const theirs=server.record('acc-a').season1.epDone.s1e03;assert.ok(done<theirs);
  a.link.down=false;await a.port.retry().catch(()=>{});assert.deepEqual(await a.choose(choice),{ok:true},choice);await a.port.flush();await a.season.settle();await a.season.recheck({ep:EP3});
  assert.equal(server.record('acc-a').season1.epDone.s1e03,theirs,choice);assert.equal(storage.getItem('synk.world.season1.seen.v1:acc-a'),null,'본 사실은 적히지 않았다');
  assert.deepEqual([a.sent,b.sent],[[],DONE],`${choice}: 계정에 먼저 닿아 센 기기의 한 번이다`);
 }
});
// A가 끊긴 채 먼저, B의 첫 탭이 끊긴 채 뒤에 마치고, B의 다른 탭이 B의 보낼 목록을 먼저 올린다(계정에 처음 닿은 마침은 B의 첫 탭 것이다)
async function firstReachesLater(t){
 const server=seed(accountServer(),{},EP2_DONE),clock={now:10000},storage=memory();
 const a=await openWindow({server,clock});t.after(()=>a.close());a.link.down=true;const early=await upTo(a);
 const one=await openWindow({server,storage,clock});t.after(()=>one.close());one.link.down=true;const late=await upTo(one);
 assert.deepEqual(await early.finish(),{result:'device'});assert.deepEqual(await late.finish(),{result:'device'});
 const markA=a.progress.season1().epDone.s1e03,markB=one.progress.season1().epDone.s1e03;assert.ok(markA<markB);
 const two=await openWindow({server,storage,clock});t.after(()=>two.close());await two.port.retry().catch(()=>{});await two.port.flush();await two.season.settle();
 assert.equal(server.record('acc-a').season1.epDone.s1e03,markB,'계정에 처음 닿은 마침은 B의 첫 탭 것이다');assert.deepEqual([a.sent,one.sent],[[],[]]);
 assert.ok(two.statuses.some(seen=>seen.phase==='synced'&&seen.done===markB),'B의 다른 탭이 올린 쓰기의 답이 온 상태 알림에서 서버 확인 기록은 B의 마친 때다');
 return {server,storage,a,one,two,markA,markB};
}
// A가 다시 이어져 갈린 기록을 고른다. 어느 쪽을 골라도 계정에 먼저 닿은 마친 때(kept)가 그대로 남는다
async function chooseFromA(a,server,choice,kept){
 a.link.down=false;await a.port.retry().catch(()=>{});assert.equal(a.port.status().phase,'conflict',choice);
 assert.deepEqual(await a.choose(choice),{ok:true},choice);await a.port.flush();await a.season.settle();
 assert.equal(server.record('acc-a').season1.epDone.s1e03,kept,`${choice}: 계정에 먼저 닿은 마친 때가 남는다`);
}
test('셈: A가 끊긴 채 먼저, B의 첫 탭이 끊긴 채 뒤에 마치고 B의 다른 탭이 보낼 목록을 먼저 올리면, A가 어느 쪽을 골라도 계정에는 B의 마친 때가 남고 A는 보내지 않으며 B는 한 번 보낸다(설계 검토 재현 1: 셋째 회차 GPT GA1)',async t=>{
 for(const choice of ['remote','local']){
  const {server,a,one,two,markB}=await firstReachesLater(t);await chooseFromA(a,server,choice,markB);
  await two.season.recheck({ep:EP3});one.link.down=false;assert.deepEqual(await one.season.recheck({ep:EP3}),IS('done'),choice);await one.season.settle();await a.season.recheck({ep:EP3});
  assert.equal(server.record('acc-a').season1.epDone.s1e03,markB,choice);
  assert.deepEqual(a.sent,[],`${choice}: A는 보내지 않는다`);assert.deepEqual([...one.sent,...two.sent],DONE,`${choice}: B는 모두 합쳐 한 번 보낸다`);
  assert.deepEqual([one.sent,two.sent],[[],DONE],`${choice}: 셈 표시가 기기 공용이라 B의 보낼 목록을 올려 확인을 먼저 본 다른 탭이 센다`);
 }
});
test('셈: 같은 꼴에서 B의 첫 탭이 끊긴 채 다시 하기를 열어 스스로 갈린 기록을 어느 쪽으로 골라도, 계정에는 B의 마친 때가 남고 B의 셈은 한 번뿐이다(설계 검토 재현 1)',async t=>{
 for(const choice of ['remote','local']){
  const {server,a,one,two,markB}=await firstReachesLater(t);
  assert.equal((await one.season.story(EP3).open()).ok,true);   // 끊긴 채 다시 하기를 열어 이 탭에도 보낼 것이 생긴다
  await chooseFromA(a,server,choice,markB);await two.season.recheck({ep:EP3});
  one.link.down=false;await one.port.retry().catch(()=>{});assert.equal(one.port.status().phase,'conflict',choice);
  assert.deepEqual(await one.choose(choice),{ok:true},choice);await one.port.flush();await one.season.recheck({ep:EP3});await one.season.settle();await a.season.recheck({ep:EP3});
  assert.equal(server.record('acc-a').season1.epDone.s1e03,markB,choice);
  assert.deepEqual(a.sent,[],`${choice}: A는 보내지 않는다`);assert.deepEqual([...one.sent,...two.sent],DONE,`${choice}: B는 모두 합쳐 한 번 보낸다`);
  assert.deepEqual([one.sent,two.sent],[[],DONE],`${choice}: 스스로 고른 첫 탭은 다시 세지 않는다`);
 }
});
// 카본 둘째 회차의 꼴: 끊긴 A가 먼저(이른 때) 마쳐 기기에만 두고, B는 뒤에 마쳤는데 답이 늦어 이 기기에 저장함을 받았지만 B의 쓰기는 서버에 먼저 닿았다
async function lateAnswerFromB(t,label){
 const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
 const a=await openWindow({server,clock});t.after(()=>a.close());a.link.down=true;const early=await upTo(a);
 const b=await openWindow({server,clock});t.after(()=>b.close());const late=await upTo(b);await b.port.flush();
 assert.deepEqual(await early.finish(),{result:'device'});const markA=a.progress.season1().epDone.s1e03;
 const answer=holdReply(b),ending=follow(late.finish());await settled();b.late();await ending.end;assert.deepEqual(ending.value,{result:'device'},label);
 const markB=server.record('acc-a').season1.epDone.s1e03;assert.ok(markA<markB,`${label}: B의 쓰기는 답 없이 서버에 먼저 닿았다`);assert.deepEqual(b.sent,[]);
 return {server,a,b,markA,markB,answer};
}
// B가 보낸 목록의 끝을 다시 맞추고(뒤의 쓰기가 A의 당김과 갈렸으면 같은 쪽으로 고른다) 두 기기가 내 길을 다시 본다
async function settleBoth(a,b,choice,label){
 await b.port.retry().catch(()=>{});if(b.port.status().phase==='conflict')assert.deepEqual(await b.choose(choice),{ok:true},label);
 await b.season.recheck({ep:EP3});await b.season.settle();await a.season.recheck({ep:EP3});await b.season.recheck({ep:EP3});
}
test('셈: 끊긴 A가 먼저, B가 뒤에 마쳤는데 B의 답이 늦어 이 기기에 저장함을 받았어도 B의 쓰기가 서버에 먼저 닿았으면, A가 그 앞이나 뒤에 어느 쪽을 골라도 계정은 B의 마친 때이고 B는 다시 맞추거나 열지 않고 답이 온 순간의 상태 알림만으로 한 번 센다(설계 검토 재현 2: 셋째 회차 카본 A1)',async t=>{
 for(const when of ['답이 A의 고르기 앞','답이 A의 고르기 뒤'])for(const choice of ['remote','local']){
  const label=`${when}, ${choice}`,{server,a,b,markB,answer}=await lateAnswerFromB(t,label);let atArrival=null;
  const arrive=async()=>{
   const from=b.statuses.length;answer();await settled();
   assert.ok(b.statuses.slice(from).some(seen=>seen.done===markB),`${label}: B의 답이 온 순간의 상태 알림에서 서버 확인 기록은 B가 쓴 마친 때다`);
   atArrival=[...b.sent];
  };
  if(when==='답이 A의 고르기 앞')await arrive();
  await chooseFromA(a,server,choice,markB);
  if(when==='답이 A의 고르기 뒤'){assert.deepEqual(b.sent,[],'답이 오기 전에는 세지 않는다');await arrive();}
  await settleBoth(a,b,choice,label);
  assert.equal(server.record('acc-a').season1.epDone.s1e03,markB,`${label}: 계정에 먼저 닿은 B의 마친 때가 남는다`);
  assert.deepEqual({답이온순간:atArrival,A:a.sent,B:b.sent},{답이온순간:DONE,A:[],B:DONE},`${label}: 계정에 처음 닿은 마침을 만든 B가 답이 온 순간 한 번 센다`);
 }
});
test('셈: B의 쓰기가 서버에 닿았는데 답을 잃어도(끊김), 같은 쓰기를 다시 보내 받은 기록에 B의 마친 때가 그대로 있어 B가 한 번 센다. A가 그 앞이나 뒤에 어느 쪽을 골라도 같다',async t=>{
 for(const when of ['A가 고르기 전에 다시 보냄','A가 고른 뒤에 다시 보냄'])for(const choice of ['remote','local']){
  const label=`${when}, ${choice}`,{server,a,b,markB,answer}=await lateAnswerFromB(t,label);
  answer(true);await settled();assert.deepEqual(b.sent,[],`${label}: 답을 잃은 동안은 세지 않는다`);
  if(when==='A가 고른 뒤에 다시 보냄')await chooseFromA(a,server,choice,markB);
  await settleBoth(a,b,choice,label);
  if(when==='A가 고르기 전에 다시 보냄'){assert.deepEqual(b.sent,DONE,`${label}: 다시 보내 받은 기록에서 센다`);await chooseFromA(a,server,choice,markB);await settleBoth(a,b,choice,label);}
  assert.equal(server.record('acc-a').season1.epDone.s1e03,markB,label);
  assert.deepEqual([a.sent,b.sent],[[],DONE],label);
 }
});
test('셈: 끊긴 채 마친 B의 쓰기를 같은 기기의 게임 호스트가 올리면 시즌 통로는 그 답을 보지 못하지만, B의 창이 다음에 서버 기록을 볼 때 B의 마친 때가 그대로라 한 번 센다. A가 그 앞이나 뒤에 어느 쪽을 골라도 같다',async t=>{
 for(const when of ['A가 고르기 전에 봄','A가 고른 뒤에 봄'])for(const choice of ['remote','local']){
  const server=seed(accountServer(),{},EP2_DONE),clock={now:10000},storage=memory(),label=`${when}, ${choice}`;
  const a=await openWindow({server,clock});t.after(()=>a.close());a.link.down=true;const early=await upTo(a);
  const b=await openWindow({server,storage,clock});t.after(()=>b.close());const late=await upTo(b);await b.port.flush();b.link.down=true;
  assert.deepEqual(await early.finish(),{result:'device'});assert.deepEqual(await late.finish(),{result:'device'});
  const markA=a.progress.season1().epDone.s1e03,markB=b.progress.season1().epDone.s1e03;assert.ok(markA<markB);
  const game=createWorldPlayHost({accountId:'acc-a',client:server.client('acc-a'),guard(){},storage,locks:storage.locks});
  await game.ready();game.stop();assert.equal(server.record('acc-a').season1.epDone.s1e03,markB,`${label}: 게임 호스트가 B의 쓰기를 올렸다`);assert.deepEqual(b.sent,[]);
  if(when==='A가 고른 뒤에 봄')await chooseFromA(a,server,choice,markB);
  b.link.down=false;await settleBoth(a,b,choice,label);
  if(when==='A가 고르기 전에 봄'){assert.deepEqual(b.sent,DONE,label);await chooseFromA(a,server,choice,markB);await settleBoth(a,b,choice,label);}
  assert.equal(server.record('acc-a').season1.epDone.s1e03,markB,label);
  assert.deepEqual([a.sent,b.sent],[[],DONE],label);
 }
});
test('셈: 같은 기기의 한 탭이 끊긴 채 먼저 마치고 다른 기기가 뒤에 마쳐 센 뒤 같은 기기의 다른 탭이 갈린 기록을 골라도, 그 기기에 본 사실이나 셈 표시를 적지 못해도(저장 공간이 찼다) 계정에는 먼저 닿은 마친 때가 남고 셈은 한 번이다',async t=>{
 for(const full of ['season1.seen','season1'])for(const choice of ['local','remote']){
  const server=seed(accountServer(),{},EP2_DONE),clock={now:10000},storage=memory(),label=`${full}, ${choice}`;storage.full=full;
  const one=await openWindow({server,storage,clock});t.after(()=>one.close());one.link.down=true;const mine=await upTo(one);
  const other=await openWindow({server,clock});t.after(()=>other.close());const theirs=await upTo(other);
  assert.deepEqual(await mine.finish(),{result:'device'},label);assert.deepEqual(await theirs.finish(),{result:'account'});assert.deepEqual(other.sent,DONE);
  const want=server.record('acc-a').season1.epDone.s1e03;assert.ok(one.progress.season1().epDone.s1e03<want);
  const two=await openWindow({server,storage,clock});t.after(()=>two.close());await two.port.retry().catch(()=>{});assert.equal(two.port.status().phase,'conflict',label);
  assert.deepEqual(await two.choose(choice),{ok:true},label);await two.port.flush();
  one.link.down=false;await one.season.recheck({ep:EP3});await one.season.settle();await two.season.settle();await two.season.recheck({ep:EP3});
  assert.equal(server.record('acc-a').season1.epDone.s1e03,want,`${label}: 계정에 먼저 닿은 마친 때가 남는다`);
  assert.deepEqual([other.sent,one.sent,two.sent],[DONE,[],[]],`${label}: 셈은 한 번이다`);
 }
});
test('셈 표시: 기기에 셈 표시를 적지 못해도(저장 공간이 찼다) 같은 창에서는 계정이 그 마친 때를 확인한 뒤 한 번 센다. 확인 전에 그 창을 닫으면 그 셈은 빠진다(한계 C)',async t=>{
 const win=await account(t),story=await upTo(win);await win.port.flush();win.storage.full='season1.mark';win.link.down=true;
 assert.deepEqual(await story.finish(),{result:'device'});assert.deepEqual([win.storage.getItem(MARK),win.storage.getItem(MARK+':end')],[null,null],'기기에는 표시가 없다');
 win.link.down=false;await win.port.retry();assert.ok(win.saved().season1.epDone.s1e03>0);await win.season.recheck({ep:EP3});await win.season.settle();
 assert.deepEqual(win.sent,DONE,'같은 창은 확인 뒤 한 번 센다');
 // 한계 C: 표시를 기기에 못 적은 채 확인 전에 창을 닫으면, 같은 기기의 새 창은 그 마침을 세지 못한다
 const lost=await account(t),theirs=await upTo(lost);await lost.port.flush();lost.storage.full='season1.mark';lost.link.down=true;
 assert.deepEqual(await theirs.finish(),{result:'device'});lost.close();
 const next=await openWindow({server:lost.server,storage:lost.storage,clock:lost.clock});t.after(()=>next.close());
 assert.deepEqual(await next.season.recheck({ep:EP3}),IS('done'));assert.ok(lost.saved().season1.epDone.s1e03>0);assert.deepEqual([lost.sent,next.sent],[[],[]],'한계 C: 빠진다');
});
/* ── 처음 마친 때 고정과 셈 표시(저장 설계 검토 4절) ── */
const markIn=storage=>markOn(storage);
const seasonIn=body=>{try{return JSON.parse(body.changes.find(change=>change.key===LIFE_PROGRESS_KEY)?.value??'null')?.season1??null;}catch{return null;}};   // 쓰기에 실린 시즌 1 칸
const doneIn=body=>seasonIn(body)?.epDone?.s1e03??null;   // 쓰기에 실린 3화 마친 때
// 그 창이 보내는 쓰기 가운데 3화 마친 때가 처음 실린 것만 서버에 닿게 한 뒤 답을 붙잡는다(앞의 쓰기들은 바로 답한다). lose()를 부르면 그 답 대신 끊김이 간다
function loseDoneReply(win){
 let hold=null,reach;const reached=new Promise(resolve=>{reach=resolve;});
 win.link.reply=({body})=>hold||doneIn(body)===null?Promise.resolve():new Promise((resolve,reject)=>{hold={reject};reach();});
 return {reached,lose(){win.link.reply=null;hold.reject(Object.assign(Error('NETWORK'),{code:'NETWORK'}));}};
}
test('연 때와 마친 때(설계 검토 5): 계정에 연 때만 있으면 합친 뒤 이른 연 때와 이 기기의 마친 때이고, 계정에 연 때와 마친 때가 있으면 이른 연 때와 계정의 마친 때다. 어느 쪽을 골라도 같다',async t=>{
 for(const shape of ['계정에 연 때만','계정에 연 때와 마친 때'])for(const choice of ['remote','local']){
  const label=`${shape}, ${choice}`,server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
  const a=await openWindow({server,clock});t.after(()=>a.close());a.link.down=true;const story=await upTo(a);
  assert.deepEqual(await story.finish(),{result:'device'});const {epOpen:{s1e03:opened},epDone:{s1e03:done}}=a.progress.season1();
  const theirs={open:done+100,done:done+200};   // 다른 기기가 A가 마친 뒤에 열었고(마쳤고) 그 쓰기가 계정에 먼저 닿았다
  server.put('acc-a',now=>({...now,season1:{...now.season1,epOpen:{...now.season1.epOpen,s1e03:theirs.open},epDone:shape==='계정에 연 때만'?now.season1.epDone:{...now.season1.epDone,s1e03:theirs.done}}}));
  a.link.down=false;await a.port.retry().catch(()=>{});assert.equal(a.port.status().phase,'conflict',label);
  assert.deepEqual(await a.choose(choice),{ok:true},label);await a.port.flush();await a.season.settle();await a.season.recheck({ep:EP3});
  const {epOpen,epDone}=server.record('acc-a').season1;
  assert.deepEqual([epOpen.s1e03,epDone.s1e03],[opened,shape==='계정에 연 때만'?done:theirs.done],label);assert.ok(epOpen.s1e03<=epDone.s1e03,`${label}: 연 때가 마친 때보다 늦지 않다`);
  assert.deepEqual(불변식어김(a.progress.arrival()),[],label);
  assert.deepEqual(a.sent,shape==='계정에 연 때만'?DONE:[],`${label}: A의 마침이 계정에 처음 닿았을 때만 A가 센다`);
 }
});
test('순서 조합(설계 검토 6): 두 기기의 마친 차례, 계정에 닿는 차례, 먼저 닿은 기기가 그 답을 받았는지, 늦게 닿은 기기가 고르는 쪽을 모두 돌려도 모든 창이 다시 맞춘 뒤 셈의 합은 1이고 계정의 마친 때는 처음 적힌 값 그대로다',async t=>{
 let cases=0;
 for(const finish of ['A가 먼저 마침','B가 먼저 마침'])for(const reach of ['A가 먼저 닿음','B가 먼저 닿음'])for(const answer of ['답을 받음','답을 잃음'])for(const choice of ['remote','local']){
  const label=[finish,reach,answer,choice].join(', '),server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
  const a=await openWindow({server,clock});t.after(()=>a.close());a.link.down=true;const storyA=await upTo(a);
  const b=await openWindow({server,clock});t.after(()=>b.close());b.link.down=true;const storyB=await upTo(b);
  for(const story of finish==='A가 먼저 마침'?[storyA,storyB]:[storyB,storyA])assert.deepEqual(await story.finish(),{result:'device'},label);
  const at=new Map([[a,a.progress.season1().epDone.s1e03],[b,b.progress.season1().epDone.s1e03]]);assert.equal(at.get(a)<at.get(b),finish==='A가 먼저 마침',label);
  const [first,second]=reach==='A가 먼저 닿음'?[a,b]:[b,a];
  first.link.down=false;
  if(answer==='답을 잃음'){const reply=loseDoneReply(first),pushing=follow(first.port.retry());await reply.reached;reply.lose();await pushing.end;}
  else await first.port.retry().catch(()=>{});
  const written=server.record('acc-a').season1.epDone.s1e03;assert.equal(written,at.get(first),`${label}: 먼저 닿은 기기의 마친 때가 처음 적힌다`);
  assert.deepEqual(first.sent,answer==='답을 받음'?DONE:[],`${label}: 답을 받았으면 그 자리에서 세고, 잃었으면 아직 세지 않는다`);
  second.link.down=false;await second.port.retry().catch(()=>{});assert.equal(second.port.status().phase,'conflict',label);
  assert.deepEqual(await second.choose(choice),{ok:true},label);await second.port.flush();
  for(const win of [first,second,first,second])await win.season.recheck({ep:EP3});
  // 남은 갈림은 같은 쪽을 골라 마저 끝낸 뒤, 두 창 모두 다 맞췄는지 본다(GPT GB3: 갈림이나 보낼 것이 남지 않고, 각 창의 마친 때가 처음 적힌 값이다)
  for(const win of [first,second])if(win.port.status().phase==='conflict'){assert.deepEqual(await win.choose(choice),{ok:true},label);await win.port.flush();}
  for(const win of [first,second]){
   assert.deepEqual(await win.season.recheck({ep:EP3}),IS('done'),label);
   const {phase,pending,rejected}=win.port.status();assert.deepEqual({phase,pending,rejected},{phase:'synced',pending:0,rejected:0},`${label}: ${win===a?'A':'B'} 창이 다 맞췄다`);
   assert.equal(win.progress.season1().epDone.s1e03,written,`${label}: ${win===a?'A':'B'} 창의 마친 때가 처음 적힌 값이다`);
  }
  assert.equal(server.record('acc-a').season1.epDone.s1e03,written,`${label}: 처음 적힌 마친 때 그대로다`);
  assert.deepEqual([...a.sent,...b.sent],DONE,`${label}: 셈의 합은 1이다`);assert.deepEqual(first.sent,DONE,`${label}: 계정에 먼저 닿은 기기가 센다`);
  assert.deepEqual([불변식어김(a.progress.arrival()),불변식어김(b.progress.arrival())],[[],[]],label);
  cases++;
 }
 assert.equal(cases,16);
});
test('셈 표시(설계 검토 8): 이 기기에 저장함을 받고 창을 닫은 뒤 같은 기기의 새 창이 내 길을 열어 계정이 그 마친 때를 확인하면 한 번 세고, 그다음 창은 세지 않는다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
 const a=await openWindow({server,storage,clock});const story=await upTo(a);await a.port.flush();a.link.down=true;
 assert.deepEqual(await story.finish(),{result:'device'});const done=a.progress.season1().epDone.s1e03;a.close();assert.deepEqual(a.sent,[]);
 assert.deepEqual(markIn(storage),{at:[done],state:'wait'},'기기에 셈 표시가 남았다');
 const next=await openWindow({server,storage,clock});assert.deepEqual(await next.season.recheck({ep:EP3}),IS('done'));
 assert.equal(server.record('acc-a').season1.epDone.s1e03,done);assert.deepEqual(next.sent,DONE,'새 창이 한 번 센다');next.close();
 const third=await openWindow({server,storage,clock});t.after(()=>third.close());await third.season.recheck({ep:EP3});await third.season.settle();
 assert.deepEqual(third.sent,[],'그다음 창은 세지 않는다');assert.deepEqual(markIn(storage),{at:[done],state:'counted'});
});
test('셈 표시(설계 검토 9): 같은 기기의 두 창이 차례로 계정의 확인을 보아도 셈은 한 번이다(마친 창이 먼저 보든 다른 창이 먼저 보든)',async t=>{
 for(const order of ['마친 창이 먼저','다른 창이 먼저']){
  const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
  const one=await openWindow({server,storage,clock});t.after(()=>one.close());const story=await upTo(one);await one.port.flush();one.link.down=true;
  const two=await openWindow({server,storage,clock});t.after(()=>two.close());two.link.down=true;
  assert.deepEqual(await story.finish(),{result:'device'},order);
  const [x,y]=order==='마친 창이 먼저'?[one,two]:[two,one];
  x.link.down=false;await x.season.recheck({ep:EP3});assert.deepEqual(x.sent,DONE,`${order}: 먼저 본 창이 센다`);
  y.link.down=false;await y.season.recheck({ep:EP3});await y.season.settle();await x.season.settle();await x.season.recheck({ep:EP3});
  assert.deepEqual([...one.sent,...two.sent],DONE,`${order}: 합은 1이다`);
 }
});
test('셈 표시(설계 검토 10): 표시가 있는데 서버가 다른 마친 때를 확인해 주면 표시를 버리고, 그 뒤 다시 맞추기, 다시 하기, 상태 알림 어느 길로도 세지 않는다',async t=>{
 for(const choice of ['remote','local']){
  const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
  const a=await openWindow({server,storage,clock});t.after(()=>a.close());a.link.down=true;const story=await upTo(a);
  assert.deepEqual(await story.finish(),{result:'device'});const mine=a.progress.season1().epDone.s1e03;assert.deepEqual(markIn(storage),{at:[mine],state:'wait'});
  const b=await openWindow({server,clock});t.after(()=>b.close());assert.deepEqual(await (await upTo(b)).finish(),{result:'account'});assert.deepEqual(b.sent,DONE);
  a.link.down=false;await a.port.retry().catch(()=>{});assert.deepEqual(await a.choose(choice),{ok:true},choice);await a.port.flush();await a.season.settle();
  assert.deepEqual(markIn(storage),{at:[mine],state:'gone'},`${choice}: 다른 마친 때가 확인되어 표시를 버렸다`);
  const again=a.season.story(EP3);assert.equal((await again.open()).ok,true);for(const scene of [1,2,3,4])await again.sceneEnd({scene});assert.deepEqual(await again.finish(),{result:'account'});
  await a.season.recheck({ep:EP3});a.season.saw();
  server.put('acc-a',now=>({...now,season1:{...now.season1,epDone:{...now.season1.epDone,s1e03:mine}}}));   // 계정의 마친 때가 어떤 길로든 버린 표시의 때가 되어도
  await a.season.recheck({ep:EP3});a.season.saw();await a.season.settle();
  assert.deepEqual([a.sent,b.sent],[[],DONE],choice);assert.deepEqual(markIn(storage),{at:[mine],state:'gone'},choice);
 }
});
test('셈 표시(설계 검토 11): 표시를 기기에 적은 뒤 저장 공간이 차서 「셌음」을 적지 못하면 기기의 「셈 전」 표시를 지우고 그 창에서 한 번 센다. 같은 기기의 다른 창은 다시 세지 않는다',async t=>{
 const win=await account(t),story=await upTo(win);await win.port.flush();win.link.down=true;
 assert.deepEqual(await story.finish(),{result:'device'});const done=win.progress.season1().epDone.s1e03;assert.deepEqual(markIn(win.storage),{at:[done],state:'wait'});
 win.storage.full='season1.mark';
 win.link.down=false;await win.port.retry();await win.season.recheck({ep:EP3});
 assert.equal(win.server.record('acc-a').season1.epDone.s1e03,done);assert.deepEqual(win.sent,DONE,'적지 못해도 그 창에서 한 번 센다');
 assert.equal(markIn(win.storage),null,'기기에 「셈 전」을 남기지 않는다');
 const other=await openWindow({server:win.server,storage:win.storage,clock:win.clock});t.after(()=>other.close());   // 같은 기기의 다른 창
 await other.season.recheck({ep:EP3});await other.season.settle();other.season.saw();await win.season.recheck({ep:EP3});
 assert.deepEqual([win.sent,other.sent],[DONE,[]],'다른 창은 다시 세지 않는다');
});
test('셈 표시: 같은 기기의 두 탭이 끊긴 채 차례로 3화를 처음 마치면 기기의 표시에 두 탭의 마친 때가 후보로 남고, 어느 탭이 먼저 올리고 어느 쪽을 골라도 계정에는 앞 탭의 마친 때가 남아 셈은 한 번이다',async t=>{
 for(const order of ['앞 탭이 먼저 올림','뒤 탭이 먼저 올림'])for(const choice of ['local','remote']){
  const label=`${order}, ${choice}`,server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
  const one=await openWindow({server,storage,clock});t.after(()=>one.close());one.link.down=true;const first=await upTo(one);
  const two=await openWindow({server,storage,clock});t.after(()=>two.close());two.link.down=true;const second=await upTo(two);
  assert.deepEqual(await first.finish(),{result:'device'},label);assert.deepEqual(await second.finish(),{result:'device'},label);
  const done=one.progress.season1().epDone.s1e03;assert.ok(done<two.progress.season1().epDone.s1e03,label);
  assert.deepEqual(markIn(storage),{at:[done,two.progress.season1().epDone.s1e03],state:'wait'},`${label}: 뒤 탭의 마친 때는 같은 표시에 후보로 더한다`);
  for(const win of order==='앞 탭이 먼저 올림'?[one,two]:[two,one]){win.link.down=false;await win.port.retry().catch(()=>{});}   // 보낼 목록은 기기 공용이라 앞 탭의 쓰기가 먼저 간다
  for(const win of [one,two])if(win.port.status().phase==='conflict'){assert.deepEqual(await win.choose(choice),{ok:true},label);await win.port.flush();}
  for(const win of [one,two,one,two])await win.season.recheck({ep:EP3});
  assert.equal(server.record('acc-a').season1.epDone.s1e03,done,label);assert.deepEqual([...one.sent,...two.sent],DONE,`${label}: 합은 1이다`);
 }
});
test('셈 표시(store4-b 검수 GA2): 앞 탭이 기기에 셈 전 표시를 적은 뒤 뒤 탭이 제 마친 때를 후보로 더하다 저장 공간이 차서 적지 못하고 닫혀도, 기기의 앞 표시는 남아 앞 탭이 계정의 확인을 보면 한 번 센다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
 const one=await openWindow({server,storage,clock});t.after(()=>one.close());one.link.down=true;const first=await upTo(one);
 const two=await openWindow({server,storage,clock});t.after(()=>two.close());two.link.down=true;const second=await upTo(two);
 assert.deepEqual(await first.finish(),{result:'device'});const [done]=markAts(storage);assert.deepEqual(markIn(storage),{at:[done],state:'wait'},'앞 탭이 기기에 셈 전 표시를 적었다');
 storage.full='season1.mark';assert.deepEqual(await second.finish(),{result:'device'});storage.full=false;two.close();
 assert.deepEqual(markIn(storage),{at:[done],state:'wait'},'뒤 탭이 후보를 적지 못해도 기기의 앞 표시는 그대로다');
 one.link.down=false;await one.port.retry().catch(()=>{});if(one.port.status().phase==='conflict'){assert.deepEqual(await one.choose('remote'),{ok:true});await one.port.flush();}
 await one.season.recheck({ep:EP3});await one.season.settle();one.season.saw();
 assert.equal(server.record('acc-a').season1.epDone.s1e03,done,'계정에는 앞 탭의 마친 때가 남는다');
 assert.deepEqual([one.sent,two.sent],[DONE,[]],'앞 탭이 한 번 센다');assert.deepEqual(markIn(storage),{at:[done],state:'counted'});
});
test('셈 표시(store4-b 검수 GA3): 뒤 탭이 기기의 셈 전 표시를 늦게 본 채 제 마친 때를 후보로 더해 적어도, 앞 탭이 먼저 적은 「셌음」은 되돌려지지 않아 같은 확인을 다시 보아도 한 번만 센다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000},late=lagged(storage);
 const one=await openWindow({server,storage,clock});t.after(()=>one.close());one.link.down=true;const first=await upTo(one);
 const two=await openWindow({server,storage,clock,device:late});t.after(()=>two.close());two.link.down=true;const second=await upTo(two);
 assert.deepEqual(await first.finish(),{result:'device'});const [done]=markAts(storage);assert.deepEqual(markIn(storage),{at:[done],state:'wait'});
 late.freeze();   // 뒤 탭은 지금 본 기기 값(앞 탭의 마친 때 하나가 든 셈 전 표시)에 머문다
 one.link.down=false;await one.port.retry();await one.season.recheck({ep:EP3});
 assert.equal(server.record('acc-a').season1.epDone.s1e03,done);assert.deepEqual(one.sent,DONE,'앞 탭이 한 번 센다');
 assert.deepEqual(await second.finish(),{result:'device'});   // 늦게 본 셈 전 표시에 제 마친 때를 더해 기기에 적는다
 await one.season.recheck({ep:EP3});one.season.saw();await one.season.settle();
 assert.deepEqual(one.sent,DONE,'같은 확인을 다시 보아도 다시 세지 않는다');
 late.thaw();two.link.down=false;await two.port.retry().catch(()=>{});
 for(const win of [one,two])if(win.port.status().phase==='conflict'){assert.deepEqual(await win.choose('remote'),{ok:true});await win.port.flush();}
 for(const win of [two,one,two])await win.season.recheck({ep:EP3});
 assert.equal(server.record('acc-a').season1.epDone.s1e03,done);assert.deepEqual([...one.sent,...two.sent],DONE,'합은 1이다');
});
// 다시 마친 기기는 답을 잃은 쓰기를 같은 번호로 다시 보낸다. 서버가 지금 기록을 주면 원래 때를 보고 표시를 버리지만, 처음 받아 적은 그때의 답을 주면
// 제가 마친 때가 확인된 답을 보아 한 번 더 센다(장 한계 4 「그 사이 다시 마쳐 셈이 한 번 더 가는 경우」). 계정의 마친 때는 두 꼴 모두 원래 때다
const AGAIN_SENT={current:[],first:DONE};
test('셈 표시(store4-c 검수 GA1): 저장 공간이 차서 처음 마친 때를 그 창에만 둔 탭이 있고, 뒤에 마친 다른 탭이 기기에 적은 후보를 계정 확인과 견주어 버려도, 처음 마친 탭은 제 확인을 보면 한 번 센다(버림은 그 결정이 본 후보에만 걸린다)',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
 const one=await openWindow({server,storage,clock});t.after(()=>one.close());one.link.down=true;const first=await upTo(one);
 const two=await openWindow({server,storage,clock});t.after(()=>two.close());two.link.down=true;const second=await upTo(two);
 storage.full='season1.mark';assert.deepEqual(await first.finish(),{result:'device'});storage.full=false;   // 앞 탭은 처음 마친 때를 그 창에만 둔다
 assert.equal(markIn(storage),null,'기기에는 아직 후보가 없다');
 assert.deepEqual(await second.finish(),{result:'device'});const [other]=markAts(storage);   // 뒤 탭은 제 마친 때를 기기에 후보로 적는다
 two.link.down=false;await two.port.retry().catch(()=>{});if(two.port.status().phase==='conflict'){assert.deepEqual(await two.choose('remote'),{ok:true});await two.port.flush();}
 await two.season.recheck({ep:EP3});two.season.saw();await two.season.settle();
 const done=server.record('acc-a').season1.epDone.s1e03;assert.equal(typeof done,'number');assert.notEqual(done,other,'계정에는 앞 탭이 처음 마친 때가 남는다');
 assert.deepEqual(two.sent,[],'뒤 탭의 후보는 계정의 마친 때가 아니라 세지 않는다');assert.equal(markIn(storage)?.state,'gone','뒤 탭이 기기의 후보를 버렸다');
 one.link.down=false;await one.port.retry().catch(()=>{});if(one.port.status().phase==='conflict'){assert.deepEqual(await one.choose('remote'),{ok:true});await one.port.flush();}
 await one.season.recheck({ep:EP3});one.season.saw();await one.season.settle();
 assert.deepEqual([one.sent,two.sent],[DONE,[]],'앞 탭이 제 확인을 보고 한 번 센다');
 assert.deepEqual(markIn(storage),{at:[done],state:'counted'});
 await one.season.recheck({ep:EP3});one.season.saw();await two.season.recheck({ep:EP3});two.season.saw();
 assert.deepEqual([one.sent,two.sent],[DONE,[]],'다시 보아도 더 세지 않는다');
 assert.equal(server.record('acc-a').season1.epDone.s1e03,done,'계정의 처음 마친 때는 그대로다');
});
test('셈 표시(store4-b 검수 GA2 곁): 저장 공간이 차서 처음 마친 때를 기기에 적지 못한 창은 그 때를 이 창에 두고, 계정이 그 때를 확인하면 한 번 센다. 같은 기기의 다른 창은 세지 않는다',async t=>{
 const win=await account(t),story=await upTo(win);await win.port.flush();win.link.down=true;
 win.storage.full='season1.mark';assert.deepEqual(await story.finish(),{result:'device'});assert.equal(markIn(win.storage),null,'기기에는 표시를 적지 못했다');
 win.storage.full=false;const done=win.progress.season1().epDone.s1e03;
 const other=await openWindow({server:win.server,storage:win.storage,clock:win.clock});t.after(()=>other.close());   // 같은 기기의 다른 창
 win.link.down=false;await win.port.retry();await win.season.recheck({ep:EP3});await other.season.recheck({ep:EP3});other.season.saw();
 assert.equal(win.server.record('acc-a').season1.epDone.s1e03,done);assert.deepEqual([win.sent,other.sent],[DONE,[]],'제 마친 때를 든 창이 한 번 센다');
 assert.deepEqual(markIn(win.storage),{at:[done],state:'counted'},'결정은 기기에 적는다');
});
test('셈 표시(store4-b 검수 GA3 곁): 저장 공간이 차서 결정을 바로 적지 못하면 셈 전 후보를 지워 자리를 낸 뒤 결정을 한 번 더 적어 기기에 남기고, 늦게 본 후보가 다시 적혀도 어느 창도 다시 세지 않는다',async t=>{
 const win=await account(t),story=await upTo(win);await win.port.flush();win.link.down=true;
 assert.deepEqual(await story.finish(),{result:'device'});const [done]=markAts(win.storage);
 win.storage.full=key=>key===MARK+':end'&&win.storage.map.has(MARK);   // 셈 전 후보가 자리를 차지한 동안에는 결정을 적지 못한다
 win.link.down=false;await win.port.retry();await win.season.recheck({ep:EP3});
 assert.deepEqual(win.sent,DONE);assert.deepEqual(markIn(win.storage),{at:[done],state:'counted'},'후보를 지운 뒤 결정을 적었다');
 win.storage.full=false;win.storage.setItem(MARK,JSON.stringify({at:[done,done+1],state:'wait'}));   // 같은 기기의 뒤 탭이 늦게 본 후보를 다시 적었다
 await win.season.recheck({ep:EP3});win.season.saw();
 const other=await openWindow({server:win.server,storage:win.storage,clock:win.clock});t.after(()=>other.close());await other.season.recheck({ep:EP3});other.season.saw();
 assert.deepEqual([win.sent,other.sent],[DONE,[]],'다시 세지 않는다');
});
test('셈 표시: 저장 공간이 차서 결정을 끝내 기기에 적지 못한 창은 결정을 이 창에 두어, 같은 기기의 뒤 탭이 늦게 본 후보를 다시 적어도 그 창은 다시 세지 않는다(다른 창이 세는 것은 한계 잣대 2항의 저장 공간이 찬 두 탭)',async t=>{
 const win=await account(t),story=await upTo(win);await win.port.flush();win.link.down=true;
 assert.deepEqual(await story.finish(),{result:'device'});const [done]=markAts(win.storage);
 win.storage.full=key=>key===MARK+':end';
 win.link.down=false;await win.port.retry();await win.season.recheck({ep:EP3});
 assert.deepEqual(win.sent,DONE,'적지 못해도 그 창에서 한 번 센다');assert.equal(markIn(win.storage),null,'기기에 셈 전 후보를 남기지 않는다');
 win.storage.setItem(MARK,JSON.stringify({at:[done,done+1],state:'wait'}));   // 뒤 탭이 늦게 본 후보를 다시 적었다
 await win.season.recheck({ep:EP3});win.season.saw();await win.season.settle();
 assert.deepEqual(win.sent,DONE,'이 창은 제 결정을 보고 다시 세지 않는다');
});
test('옛 창이 지운 3화(설계 검토 15, 고르기): 다시 마친 기기가 확인을 받기 전에 본 기기가 갈린 기록에서 어느 쪽을 골라도 고르는 그 쓰기에서 원래 때로 되돌린다. 다시 마친 기기는 같은 번호로 다시 보낸 답이 지금 기록이면 세지 않고, 처음 답이면 한 번 더 센다(한계 4)',async t=>{
 for(const choice of ['local','remote'])for(const replay of ['current','first']){
  const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};server.replay=replay;
  const b=await openWindow({server,storage,clock});t.after(()=>b.close());const third=await upTo(b);assert.deepEqual(await third.finish(),{result:'account'});assert.deepEqual(b.sent,DONE);
  const {epOpen,epDone}=server.record('acc-a').season1;
  b.link.down=true;b.progress.selectTutor(b.progress.selectedTutor()==='yuzu'?'mongle':'yuzu');   // 본 기기에 끊긴 채 적은 것이 있다
  server.put('acc-a',now=>({...now,season1:{...now.season1,epOpen:{s1e02:epOpen.s1e02},epDone:{s1e02:epDone.s1e02}}}));   // 옛 창이 3화를 지웠다
  const elsewhere=await openWindow({server,clock});t.after(()=>elsewhere.close());const again=await upTo(elsewhere);await elsewhere.port.flush();
  const reply=loseDoneReply(elsewhere),ending=follow(again.finish());await reply.reached;reply.lose();elsewhere.late();await ending.end;
  assert.ok(server.record('acc-a').season1.epDone.s1e03>epDone.s1e03,`${choice}: 다시 마친 쓰기는 닿았다`);assert.deepEqual(elsewhere.sent,[],choice);
  b.link.down=false;await b.port.retry().catch(()=>{});assert.equal(b.port.status().phase,'conflict',choice);
  const {epoch}=b.life;await b.season.resolve(choice);
  const chosen=server.record('acc-a').season1;assert.deepEqual([chosen.epOpen.s1e03,chosen.epDone.s1e03],[epOpen.s1e03,epDone.s1e03],`${choice}: 고르는 쓰기에서 원래 때로 되돌린다`);
  await elsewhere.season.recheck({ep:EP3});   // 다시 마친 기기가 그 사이에 본다
  assert.ok(b.life.remount(epoch),choice);await b.season.settle();await b.port.flush();await elsewhere.season.recheck({ep:EP3});
  const now=server.record('acc-a').season1;assert.deepEqual([now.epOpen.s1e03,now.epDone.s1e03],[epOpen.s1e03,epDone.s1e03],`${choice}, ${replay}`);
  assert.deepEqual([b.sent,elsewhere.sent],[DONE,AGAIN_SENT[replay]],`${choice}, ${replay}: ${replay==='current'?'합은 1이다':'한계 4: 다시 마친 기기도 센다'}`);
 }
});
test('셈 표시: 셸이 상태 알림을 시즌 통로에 넘기지 않아도(saw 없음) 저장한 뒤, 다시 맞출 때, 새 창이 기록을 세운 뒤, 다시 하기를 여는 자리에서 서버가 확인해 준 기록을 보고 한 번 센다',async t=>{
 {const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
  const a=await openWindow({server,clock,seesStatus:false});t.after(()=>a.close());const story=await upTo(a);
  assert.deepEqual(await story.finish(),{result:'account'});assert.deepEqual(a.sent,DONE,'저장한 뒤 그 자리에서 센다');}
 {const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
  const a=await openWindow({server,clock,seesStatus:false});t.after(()=>a.close());const story=await upTo(a);await a.port.flush();a.link.down=true;
  assert.deepEqual(await story.finish(),{result:'device'});a.link.down=false;await a.port.retry();
  assert.ok(server.record('acc-a').season1.epDone.s1e03>0);assert.deepEqual(a.sent,[],'상태 알림을 넘기지 않으니 아직 세지 않는다');
  await a.season.recheck({ep:EP3});assert.deepEqual(a.sent,DONE,'다시 맞출 때 센다');}
 {const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
  const a=await openWindow({server,storage,clock,seesStatus:false});const story=await upTo(a);await a.port.flush();a.link.down=true;
  assert.deepEqual(await story.finish(),{result:'device'});a.close();
  const next=await openWindow({server,storage,clock,seesStatus:false});t.after(()=>next.close());await next.port.flush();
  assert.ok(server.record('acc-a').season1.epDone.s1e03>0);await next.season.settle();assert.deepEqual(next.sent,DONE,'새 창이 기록을 세운 뒤(settle) 센다');}
 {const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
  const a=await openWindow({server,clock,seesStatus:false});t.after(()=>a.close());const story=await upTo(a);await a.port.flush();a.link.down=true;
  assert.deepEqual(await story.finish(),{result:'device'});a.link.down=false;
  const again=a.season.story(EP3);assert.equal((await again.open()).ok,true);assert.deepEqual(a.sent,DONE,'다시 하기를 여는 자리에서 센다');}
});
// 마침의 쓰기들(3화 마친 때를 적고 자리를 비운다)은 바로 답하고 그 뒤의 첫 쓰기의 답만 붙잡는다. 마침은 확인됐는데 보낼 것이 아직 남은 때를 만든다.
// then은 3화 마친 때가 처음 실린 쓰기가 서버에 닿는 순간 부른다(그때 생긴 쓰기는 마침의 쓰기들 뒤에 간다)
function holdAfterDone(win,then=()=>{}){
 let step=0,held=null,reach;const reached=new Promise(resolve=>{reach=resolve;});
 win.link.reply=({body})=>{
  if(step===2){step=3;return new Promise(resolve=>{held=resolve;reach();});}
  if(step===0&&doneIn(body)!==null){step=1;then();}
  if(step===1&&doneIn(body)!==null&&seasonIn(body).run==null)step=2;
  return Promise.resolve();
 };
 return {reached,release(){win.link.reply=null;held?.();}};
}
test('셈 표시: 셸이 상태 알림을 넘기지 않고, 마침이 계정에 닿는 사이 다른 쓰기가 생겨 아직 보내지는 중이어도 계정이 마친 때를 확인했으면 저장한 그 자리에서 한 번 센다',async t=>{
 const win=await account(t,{},EP2_DONE,{seesStatus:false});const story=await upTo(win);await win.port.flush();
 const tutor=win.progress.selectedTutor()==='yuzu'?'mongle':'yuzu',hold=holdAfterDone(win,()=>win.progress.selectTutor(tutor));   // 마침이 닿는 사이 학생이 튜터를 바꿨다
 const ending=follow(story.finish());await hold.reached;win.late();await ending.end;
 assert.deepEqual(ending.value,{result:'account'});assert.ok(win.port.status().pending>0,'튜터를 바꾼 쓰기가 아직 보내지는 중이다');
 assert.deepEqual(win.sent,DONE,'저장한 그 자리에서 센다');
 hold.release();await win.port.flush();await win.season.recheck({ep:EP3});assert.deepEqual(win.sent,DONE,'다시 세지 않는다');
});
test('셈 표시: 셸이 상태 알림을 넘기지 않고, 이 기기에 저장한 마침이 다시 하기를 열 때 계정에 닿았는데 다른 쓰기가 아직 보내지는 중이어도 여는 그 자리에서 한 번 센다',async t=>{
 const win=await account(t,{},EP2_DONE,{seesStatus:false});const story=await upTo(win);await win.port.flush();win.link.down=true;
 assert.deepEqual(await story.finish(),{result:'device'});win.progress.selectTutor(win.progress.selectedTutor()==='yuzu'?'mongle':'yuzu');   // 끊긴 채 다른 것도 적었다
 win.link.down=false;const hold=holdAfterDone(win);
 const opening=follow(win.season.story(EP3).open());await hold.reached;win.late();await opening.end;
 assert.equal(opening.value?.ok,true,JSON.stringify(opening.value??opening.error?.message));assert.ok(win.port.status().pending>0,'보낼 것이 아직 남아 있다');
 assert.deepEqual(win.sent,DONE,'여는 그 자리에서 센다');
 hold.release();await win.port.flush();await win.season.recheck({ep:EP3});assert.deepEqual(win.sent,DONE,'다시 세지 않는다');
});
test('기기 칸: 기기 칸에 3화를 더 일찍 마친 때가 남아 있어도 계정에 마친 때가 이미 있으면 그 값을 두고(연 때만 이른 쪽으로 당긴다) 기기 칸을 비운다. 셈은 가지 않는다',async t=>{
 const storage=memory(),server=seed(accountServer(),{},{...EP2_DONE,epOpen:{...EP2_DONE.epOpen,s1e03:11000},epDone:{...EP2_DONE.epDone,s1e03:12000}});
 storage.setItem('synk.world.season1.kept.v2:acc-a:x',JSON.stringify({version:3,ep1:null,made:null,opened:{s1e03:8900},done:{s1e03:9000},first:null,run:null,over:[8800],dropped:[],application:null}));
 const win=await openWindow({server,storage});t.after(()=>win.close());await win.season.settle();await win.port.flush();await win.season.recheck({ep:EP3});
 const {epOpen,epDone}=server.record('acc-a').season1;
 assert.deepEqual([epOpen.s1e03,epDone.s1e03],[8900,12000],'마친 때는 계정의 것, 연 때는 이른 쪽이다');assert.deepEqual(불변식어김(win.progress.arrival()),[]);
 assert.deepEqual(kept(storage),[],'적을 것이 남지 않아 기기 칸을 비운다');assert.deepEqual(win.sent,[]);
});
test('한계 D(설계 검토 13): 두 기기가 같은 천분의 1초에 3화를 마치면 마친 때로 누구의 마침인지 가르지 못해 둘 다 센다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
 const a=await openWindow({server,clock});t.after(()=>a.close());a.link.down=true;const storyA=await upTo(a);
 const b=await openWindow({server,clock});t.after(()=>b.close());b.link.down=true;const storyB=await upTo(b);
 const same=clock.now+1000;
 clock.now=same-1;assert.deepEqual(await storyA.finish(),{result:'device'});clock.now=same-1;assert.deepEqual(await storyB.finish(),{result:'device'});
 assert.deepEqual([a.progress.season1().epDone.s1e03,b.progress.season1().epDone.s1e03],[same,same]);
 a.link.down=false;await a.port.retry().catch(()=>{});assert.deepEqual(a.sent,DONE);
 b.link.down=false;await b.port.retry().catch(()=>{});assert.equal(b.port.status().phase,'conflict');assert.deepEqual(await b.choose('remote'),{ok:true});await b.port.flush();
 await a.season.recheck({ep:EP3});await b.season.recheck({ep:EP3});
 assert.equal(server.record('acc-a').season1.epDone.s1e03,same);
 assert.deepEqual([a.sent,b.sent],[DONE,DONE],'한계 D: 두 번 간다');
});
test('옛 창이 지운 3화(설계 검토 15): 지운 뒤 다른 기기가 다시 마쳐 그 쓰기는 닿았지만 답을 잃은 사이 본 기기가 먼저 원래 때로 되돌리면, 다시 마친 기기는 같은 번호로 다시 보낸 답이 지금 기록이면 다른 때를 보고 표시를 버려 셈의 합은 1이고, 처음 답이면 한 번 더 센다(한계 4)',async t=>{
 for(const replay of ['current','first']){
 const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};server.replay=replay;
 const b=await openWindow({server,storage,clock});const third=await upTo(b);assert.deepEqual(await third.finish(),{result:'account'});assert.deepEqual(b.sent,DONE);
 const {epOpen,epDone}=server.record('acc-a').season1;b.close();
 server.put('acc-a',now=>({...now,season1:{...now.season1,epOpen:{s1e02:epOpen.s1e02},epDone:{s1e02:epDone.s1e02}}}));   // 옛 창이 3화를 지웠다
 const elsewhere=await openWindow({server,clock});t.after(()=>elsewhere.close());const again=await upTo(elsewhere);await elsewhere.port.flush();
 const lose=holdReply(elsewhere),ending=follow(again.finish());await settled();elsewhere.late();await ending.end;assert.deepEqual(ending.value,{result:'device'});
 lose(true);await settled();assert.ok(server.record('acc-a').season1.epDone.s1e03>epDone.s1e03,'다시 마친 쓰기는 닿았다');assert.deepEqual(elsewhere.sent,[]);
 const back=await openWindow({server,storage,clock});t.after(()=>back.close());await back.season.settle();await back.port.flush();
 const now=server.record('acc-a').season1;assert.deepEqual([now.epOpen.s1e03,now.epDone.s1e03],[epOpen.s1e03,epDone.s1e03],'본 기기가 원래 때로 되돌렸다');
 await elsewhere.season.recheck({ep:EP3});await elsewhere.season.settle();await elsewhere.season.recheck({ep:EP3});
 assert.equal(server.record('acc-a').season1.epDone.s1e03,epDone.s1e03,replay);
 assert.deepEqual([b.sent,back.sent,elsewhere.sent],[DONE,[],AGAIN_SENT[replay]],`${replay}: ${replay==='current'?'합은 1이다':'한계 4: 다시 마친 기기도 센다'}`);
 }
});
test('3화 스위치가 닫힌 새 창(설계 검토 16): 열린화에 3화가 없는 새 코드 창이 갈린 기록에서 어느 쪽을 골라도 계정의 3화 연 때와 마친 때가 남는다(지우는 쓰기가 나가지 않는다)',async t=>{
 for(const choice of ['local','remote']){
  const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
  const closed=await openWindow({server,clock,on:ep=>ep!==EP3});t.after(()=>closed.close());assert.equal(ep3(closed),null,'3화 칸이 없다');
  closed.link.down=true;closed.progress.selectTutor(closed.progress.selectedTutor()==='yuzu'?'mongle':'yuzu');   // 끊긴 채 이 기기에만 적은 것이 있다
  const b=await openWindow({server,clock});t.after(()=>b.close());assert.deepEqual(await (await upTo(b)).finish(),{result:'account'});
  const {epOpen,epDone}=server.record('acc-a').season1;
  closed.link.down=false;await closed.port.retry().catch(()=>{});assert.equal(closed.port.status().phase,'conflict',choice);
  // 고르기 시작부터 서버가 받는 쓰기마다 3화 연 때와 마친 때가 실려 있는지 보고, 고른 쓰기가 닿은 바로 뒤(든 것을 적어 되살리기 전)에도 본다(GPT GB1)
  const writes=[];server.gate=call=>{const s=call.kind==='mutate'?seasonIn(call.body):null;if(s)writes.push([s.epOpen?.s1e03,s.epDone?.s1e03]);};
  const {epoch}=closed.life;await closed.season.resolve(choice);
  let now=server.record('acc-a').season1;assert.deepEqual([now.epOpen.s1e03,now.epDone.s1e03],[epOpen.s1e03,epDone.s1e03],`${choice}: 고른 쓰기가 닿은 바로 뒤에도 남아 있다`);
  if(choice==='local')assert.ok(writes.length>0,`${choice}: 고른 쓰기가 나갔다`);   // 「계정」을 고르면 계정 기록에 더할 것이 없어 쓰기가 나가지 않는다
  assert.ok(closed.life.remount(epoch),choice);assert.deepEqual(await closed.season.settle(),{ok:true},choice);await closed.port.flush();await closed.season.settle();
  now=server.record('acc-a').season1;assert.deepEqual([now.epOpen.s1e03,now.epDone.s1e03],[epOpen.s1e03,epDone.s1e03],`${choice}: 3화 연 때와 마친 때가 남는다`);
  server.gate=null;assert.deepEqual(writes.filter(([open,done])=>open!==epOpen.s1e03||done!==epDone.s1e03),[],`${choice}: 3화를 빼거나 바꾼 쓰기가 한 번도 나가지 않았다`);
  assert.deepEqual([closed.sent,b.sent],[[],DONE],choice);
 }
});
test('마침: 이 기기에만 처음 마침을 저장한 뒤 다시 하기를 열 때 맞추며 계정이 그 마친 때를 확인하면, 연 그 자리에서 한 번 센다',async t=>{
 for(const ep of [EP3,'s1e02']){
  const win=await account(t),story=await upTo(win);await win.port.flush();win.link.down=true;
  assert.deepEqual(await story.finish(),{result:'device'});assert.deepEqual(win.sent,[]);
  win.link.down=false;assert.equal((await win.season.story(ep).open()).ok,true,ep);
  assert.ok(win.saved().season1.epDone.s1e03>0);assert.deepEqual(win.sent,DONE,`${ep}: 다시 하기를 열며 맞춘 자리에서 센다(그 판 도중 닫아도 빠지지 않는다)`);
  assert.deepEqual(await win.season.recheck({ep:EP3}),ep===EP3?IS('continue',1):IS('done'),ep);assert.deepEqual(win.sent,DONE,`${ep}: 다시 맞춰도 한 번이다`);
 }
});
test('끝낸 판 마흔 개: 3화를 쉬는 사이 그보다 늦게 시작한 판 마흔 개가 끝낸 판 목록을 채워도, 3화를 마치면 계정에 저장함이고 자리가 비며 끝이다. 서른아홉 개면 그 판의 시작 때가 목록에 남는다',async t=>{
 for(const many of [39,40]){
  const RUN3={ep:EP3,day:5,dream:'idol',again:false,at:5000},later=Array.from({length:many},(_,index)=>6000+index);
  const win=await account(t,{},{...EP2_DONE,epOpen:{s1e02:3000,s1e03:5000},run:RUN3,runsOver:later});
  const story=win.season.story(EP3),opened=await story.open();assert.equal(opened.run.scene,5,String(many));
  assert.deepEqual(await story.finish(),{result:'account'},String(many));await win.port.flush();
  const {run,runsOver,epDone}=win.saved().season1;assert.equal(run??null,null,`${many}: 자리가 빈다`);assert.ok(epDone.s1e03>0);
  assert.equal(runsOver.includes(5000),many<40,String(many));assert.equal(runsOver.length,40);
  assert.deepEqual(ep3(win),IS('done'),String(many));assert.deepEqual(win.sent,DONE,String(many));
  assert.deepEqual(win.season.lines(EP3),{n:0,t2:false,tr:false},`${many}: 마친 판의 객석 셈이 보인다`);
  assert.deepEqual(await story.finish(),{result:'account'},`${many}: 같은 판을 다시 끝내도 저장함이다`);assert.deepEqual(win.sent,DONE);
 }
});
test('갈림: 끊긴 채 2화와 3화를 이어서 마쳤는데 계정이 1화까지의 기록이면, 어느 쪽을 골라도 두 화를 연 때와 마친 때가 화 차례대로 함께 적힌다',async t=>{
 for(const choice of ['remote','local']){
  const win=await account(t,{},{ep1DoneAt:2000}),second=win.season.story();win.link.down=true;
  assert.equal((await second.open()).ok,true);await second.sceneEnd({scene:1});await second.apply({call:'선배',picked:'noctin'});await second.sceneEnd({scene:3,dream:'idol'});await second.sceneEnd({scene:4});
  assert.deepEqual(await second.finish(),{result:'device'});
  const third=await upTo(win);assert.deepEqual(await third.finish(),{result:'device'});
  const {epOpen,epDone}=win.progress.season1();assert.deepEqual(Object.keys(epDone).sort(),['s1e02','s1e03']);
  win.link.down=false;await split(win);assert.equal(win.saved().season1.epOpen?.s1e02,undefined,'계정에는 2화도 없다');
  assert.deepEqual(await win.choose(choice),{ok:true},choice);await win.port.flush();await win.season.settle();
  const {season1}=win.saved();assert.deepEqual([season1.epOpen,season1.epDone],[epOpen,epDone],choice);
  assert.deepEqual([win.season.cell(),ep3(win)],[IS('done'),IS('done')],choice);assert.deepEqual(불변식어김(win.progress.arrival()),[]);
  assert.deepEqual(win.sent,['world_apply_submit',...DONE],choice);
 }
});

test('갈림: 고른 기록의 3화 연 때가 다른 쪽에서 연 때와 마친 때보다 늦어도, 합친 기록의 처음 연 때는 이른 쪽이라 마친 때가 연 때보다 앞서지 않는다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
 const x=await openWindow({server,clock});t.after(()=>x.close());x.link.down=true;
 const mine=await upTo(x);assert.deepEqual(await mine.finish(),{result:'device'});
 const {epOpen:{s1e03:opened},epDone:{s1e03:done}}=x.progress.season1();
 const y=await openWindow({server,clock});t.after(()=>y.close());assert.equal((await y.season.story(EP3).open()).ok,true);await y.port.flush();
 assert.ok(server.record('acc-a').season1.epOpen.s1e03>done,'계정에는 X가 마친 뒤에 연 때가 있다');
 x.link.down=false;await x.port.retry().catch(()=>{});
 assert.deepEqual(await x.choose('remote'),{ok:true});await x.port.flush();await x.season.settle();
 const {epOpen,epDone}=server.record('acc-a').season1;
 assert.deepEqual([epOpen.s1e03,epDone.s1e03],[opened,done],`연 때 ${epOpen.s1e03}, 마친 때 ${epDone.s1e03}`);assert.deepEqual(불변식어김(x.progress.arrival()),[]);
 assert.deepEqual([x.sent,y.sent],[DONE,[]],'처음 마친 것은 계정이 그 때를 확인한 뒤 한 번 센다');
});

test('갈림: 같은 기기의 옛 창이 3화를 모르는 고르기로 「계정」을 골라 이 창이 끊긴 채 연 3화와 마친 것이 빠져도, 이 창이 다음에 맞출 때 이른 연 때와 마친 때를 차례대로 다시 적고 한 번 센다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
 const x=await openWindow({server,clock});t.after(()=>x.close());x.link.down=true;
 const mine=await upTo(x);assert.deepEqual(await mine.finish(),{result:'device'});
 const {epOpen:{s1e03:opened},epDone:{s1e03:done}}=x.progress.season1();
 const y=await openWindow({server,clock});t.after(()=>y.close());assert.equal((await y.season.story(EP3).open()).ok,true);await y.port.flush();
 x.link.down=false;await x.port.retry().catch(()=>{});assert.equal(x.port.status().phase,'conflict');
 const {epoch}=x.life;await x.life.port.resolve('remote',{combine:chosen=>chosen});assert.ok(x.life.remount(epoch));   // 3화를 모르는 고르기: 고른 글에 3화의 것을 채우지 않는다
 assert.equal(x.progress.season1().epDone.s1e03,undefined,'고른 기록에는 이 창의 3화 마침이 없다');
 await x.season.settle();await x.port.flush();await x.season.settle();
 const {epOpen,epDone}=server.record('acc-a').season1;
 assert.deepEqual([epOpen.s1e03,epDone.s1e03],[opened,done],`연 때 ${epOpen.s1e03}, 마친 때 ${epDone.s1e03}`);assert.deepEqual(불변식어김(x.progress.arrival()),[]);
 assert.deepEqual([x.sent,y.sent],[DONE,[]]);
});
test('갈림: 다른 기기가 뒤에 3화를 마쳐 센 뒤, 같은 기기의 옛 창이 3화를 모르는 고르기로 「계정」을 골라 이 창이 끊긴 채 먼저 연 3화와 먼저 마친 것이 빠져도, 이 창이 다음에 맞출 때 연 때는 이른 쪽으로 당기고 마친 때는 계정에 먼저 닿은 것을 두며 다시 세지 않는다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
 const x=await openWindow({server,clock});t.after(()=>x.close());x.link.down=true;
 const mine=await upTo(x);assert.deepEqual(await mine.finish(),{result:'device'});
 const {epOpen:{s1e03:opened},epDone:{s1e03:done}}=x.progress.season1();
 const y=await openWindow({server,clock});t.after(()=>y.close());assert.deepEqual(await (await upTo(y)).finish(),{result:'account'});assert.deepEqual(y.sent,DONE);
 const theirs=server.record('acc-a').season1.epDone.s1e03;assert.ok(theirs>done);
 x.link.down=false;await x.port.retry().catch(()=>{});assert.equal(x.port.status().phase,'conflict');
 const {epoch}=x.life;await x.life.port.resolve('remote',{combine:chosen=>chosen});assert.ok(x.life.remount(epoch));
 await x.season.settle();await x.port.flush();await x.season.settle();
 const {epOpen,epDone}=server.record('acc-a').season1;
 assert.deepEqual([epOpen.s1e03,epDone.s1e03],[opened,theirs],'연 때는 이른 쪽으로 당기고, 마친 때는 계정에 먼저 닿은 것이 남는다');assert.deepEqual(불변식어김(x.progress.arrival()),[]);
 assert.deepEqual([x.sent,y.sent],[[],DONE],'계정에 먼저 닿아 센 기기의 한 번이다');
});

/* ── 옛 판과 기기 칸 ── */
test('옛 판의 기기 기록: 2화만 알던 판이 이 기기에 적어 둔 칸은 처음 연 때와 마친 때를 2화의 것으로 읽어 적고, 그 뒤 3화가 열린다',async t=>{
 const storage=memory(),server=seed(accountServer(),{},{ep1DoneAt:2000,team:'noctin',addr:'선배',epOpen:{s1e02:3000},firstAudition:{dream:'actor',at:3500}});
 // 2화를 마쳤는데 기록에 적지 못하고 이 기기에 적어 둔 옛 판의 칸(장 261215 「이번 판에서 이룬 것」의 2판 꼴)
 storage.setItem('synk.world.season1.kept.v2:acc-a:old',JSON.stringify({version:2,ep1:2000,made:null,opened:3000,done:4000,first:{dream:'actor',at:3500},run:null,over:[],dropped:[],application:{call:'선배',team:'noctin',addr:'선배',from:'here',counted:true,stored:true}}));
 const win=await openWindow({server,storage});t.after(()=>win.close());
 assert.deepEqual(await win.season.recheck({ep:EP3}),IS('start'),'옛 칸의 2화 마침이 적혀 3화가 열린다');
 await win.port.flush();const {season1}=server.record('acc-a');assert.deepEqual([season1.epOpen,season1.epDone],[{s1e02:3000},{s1e02:4000}],'옛 칸의 때는 3화의 것이 되지 않는다');
 assert.deepEqual(kept(storage),[],'적고 나면 지운다');assert.deepEqual(win.sent,[]);
 const opened=await win.season.story(EP3).open();assert.equal(opened.ok,true);assert.equal(opened.run.dream,'actor');
});
test('기기 칸: 기록에 적지 못한 3화의 것은 화마다 나눈 3판 칸으로 적고, 창을 닫았다 연 새 창이 읽어 마저 적으며 셈은 그 마친 때를 계정에서 본 새 창이 기기의 몫으로 한 번 한다',async t=>{
 const win=await account(t),story=await upTo(win);await win.port.flush();await split(win);
 assert.deepEqual(await story.finish(),{result:'choose'});
 const keys=kept(win.storage);assert.equal(keys.length,1);
 const entry=JSON.parse(win.storage.getItem(keys[0]));assert.equal(entry.version,7);assert.deepEqual(Object.keys(entry.opened).sort(),['s1e02','s1e03','s1e04','s1e05','s1e06','s1e07','s1e08']);assert.deepEqual(Object.keys(entry.done).sort(),['s1e02','s1e03','s1e04','s1e05','s1e06','s1e07','s1e08']);assert.ok(entry.done.s1e03>0);
 win.close();
 const next=await openWindow({server:win.server,storage:win.storage,clock:win.clock});t.after(()=>next.close());
 assert.deepEqual(ep3(next),WAIT('고를것있음'));assert.deepEqual(await next.choose('remote'),{ok:true});await next.port.flush();
 assert.equal(next.server.record('acc-a').season1.epDone.s1e03,entry.done.s1e03,'닫힌 창이 정한 마친 때가 남는다');assert.deepEqual(ep3(next),IS('done'));assert.deepEqual(kept(next.storage),[]);
 assert.deepEqual(next.sent,DONE,'닫힌 창이 이 기기에서 처음 마친 것을 계정에 올려 그 마친 때를 본 새 창이 기기의 몫으로 한 번 센다');
});
test('기기 칸: 3화 칸의 마친 때가 연 때보다 이르거나(기기 시계가 뒤로 갔다) 연 때가 빠져 있어도, 연 때를 마친 때 이하로 먼저 적고 마침과 뒤의 것을 적는다',async t=>{
 for(const [label,opened] of [['연 때가 마친 때보다 늦음',{s1e03:9500}],['연 때가 빠짐',{}]]){
  const storage=memory(),server=seed(accountServer(),{},EP2_DONE);
  storage.setItem('synk.world.season1.kept.v2:acc-a:x',JSON.stringify({version:3,ep1:null,made:null,opened,done:{s1e03:9000},first:null,run:null,over:[8800],dropped:[],application:null}));
  const win=await openWindow({server,storage});t.after(()=>win.close());await win.season.settle();await win.port.flush();
  const {epOpen,epDone,runsOver}=server.record('acc-a').season1;
  assert.deepEqual([epOpen.s1e03,epDone.s1e03,runsOver.includes(8800)],[9000,9000,true],label);assert.deepEqual(불변식어김(win.progress.arrival()),[]);
  assert.deepEqual(kept(storage),[],label);assert.deepEqual(ep3(win),IS('done'),label);assert.deepEqual(win.sent,[]);
 }
});
test('옛 창이 지운 3화: 열려 있던 옛 창이 3화를 모르는 기록으로 계정을 덮어도, 3화를 마친 기기로 돌아오면 연 때와 마친 때를 되살려 적고 셈은 다시 보내지 않는다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
 const b=await openWindow({server,storage,clock});const third=await upTo(b);assert.deepEqual(await third.finish(),{result:'account'});assert.deepEqual(b.sent,DONE);
 const {epOpen,epDone,runsOver}=server.record('acc-a').season1;b.close();
 // 옛 창(2화만 아는 판)이 「이 기기」를 골라 덮은 것과 같은 기록: 2화의 것과 끝낸 판은 남고 3화의 연 때와 마친 때가 없다
 server.put('acc-a',now=>({...now,season1:{...now.season1,epOpen:{s1e02:epOpen.s1e02},epDone:{s1e02:epDone.s1e02}}}));
 const elsewhere=await openWindow({server,clock});t.after(()=>elsewhere.close());assert.deepEqual(ep3(elsewhere),IS('start'),'3화를 하지 않은 기기는 되살리지 못한다');
 const back=await openWindow({server,storage,clock});t.after(()=>back.close());await back.season.settle();await back.port.flush();
 const now=server.record('acc-a').season1;assert.deepEqual([now.epOpen,now.epDone,now.runsOver],[epOpen,epDone,runsOver],'3화를 마친 기기로 돌아오면 되살아난다');
 assert.deepEqual(ep3(back),IS('done'));assert.deepEqual(back.sent,[],'되살린 마침은 다시 세지 않는다');assert.deepEqual(불변식어김(back.progress.arrival()),[]);
 assert.deepEqual(await elsewhere.season.recheck({ep:EP3}),IS('done'),'다른 기기도 다시 불러오면 끝으로 본다');assert.deepEqual(elsewhere.sent,[]);
});
test('옛 창이 지운 3화: 3화를 마친 기기로 돌아오기 전에 다른 기기에서 3화를 다시 열고 마치면 그 마침을 한 번 더 세고(한계 B), 돌아온 기기는 처음 연 때와 마친 때를 서버가 전에 확인해 준 원래 때로 되돌리며 다시 세지 않는다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
 const b=await openWindow({server,storage,clock});const third=await upTo(b);assert.deepEqual(await third.finish(),{result:'account'});
 const {epOpen,epDone}=server.record('acc-a').season1;b.close();
 server.put('acc-a',now=>({...now,season1:{...now.season1,epOpen:{s1e02:epOpen.s1e02},epDone:{s1e02:epDone.s1e02}}}));
 const elsewhere=await openWindow({server,clock});t.after(()=>elsewhere.close());const again=await upTo(elsewhere);assert.deepEqual(await again.finish(),{result:'account'});
 assert.deepEqual(elsewhere.sent,DONE,'지워진 뒤 처음 마친 것으로 센다(한계)');const {epOpen:{s1e03:reopened},epDone:{s1e03:redone}}=server.record('acc-a').season1;assert.ok(redone>epDone.s1e03);
 const back=await openWindow({server,storage,clock});t.after(()=>back.close());await back.season.settle();await back.port.flush();
 const now=server.record('acc-a').season1;assert.ok(reopened>epOpen.s1e03);
 assert.deepEqual([now.epOpen.s1e03,now.epDone.s1e03],[epOpen.s1e03,epDone.s1e03],'원래 때로 되돌린다(처음 마친 때가 바뀌는 단 하나의 경우)');assert.deepEqual([back.sent,elsewhere.sent],[[],DONE]);assert.deepEqual(불변식어김(back.progress.arrival()),[]);
});
test('한계(store4-b 검수 GA1, 한계 잣대 4항): 옛 창이 3화를 지운 뒤 시계가 뒤처진 다른 기기가 3화를 다시 열고 마치면, 처음 마친 기기로 돌아와도 처음 연 때와 마친 때는 다시 마친 이른 값으로 남는다(본 사실을 가장 이른 값으로 합쳐야 기기들이 한 값으로 모인다). 2화 기록과 3화의 열림은 그대로이고 셈은 다시 마친 기기에서 한 번 더 간다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
 const b=await openWindow({server,storage,clock});const third=await upTo(b);assert.deepEqual(await third.finish(),{result:'account'});assert.deepEqual(b.sent,DONE);
 const {epOpen,epDone}=server.record('acc-a').season1;b.close();
 server.put('acc-a',now=>({...now,season1:{...now.season1,epOpen:{s1e02:epOpen.s1e02},epDone:{s1e02:epDone.s1e02}}}));
 const behind={now:epOpen.s1e03-3000};   // 시계가 3초 뒤처진 다른 기기
 const elsewhere=await openWindow({server,clock:behind});t.after(()=>elsewhere.close());const again=await upTo(elsewhere);assert.deepEqual(await again.finish(),{result:'account'});
 const {epOpen:{s1e03:reopened},epDone:{s1e03:redone}}=server.record('acc-a').season1;assert.ok(reopened<epOpen.s1e03&&redone<epDone.s1e03,'다시 연 때와 마친 때가 원래 때보다 이르다');
 const back=await openWindow({server,storage,clock});t.after(()=>back.close());await back.season.settle();await back.port.flush();
 const now=server.record('acc-a').season1;
 assert.deepEqual([now.epOpen.s1e03,now.epDone.s1e03],[reopened,redone],'한계: 원래 때로 되돌리지 못하고 다시 연 이른 값이 남는다');
 assert.deepEqual([now.epOpen.s1e02,now.epDone.s1e02,now.team],[epOpen.s1e02,epDone.s1e02,'noctin'],'2화 기록은 그대로다');
 assert.deepEqual(ep3(back),IS('done'));assert.deepEqual([back.sent,elsewhere.sent],[[],DONE]);assert.deepEqual(불변식어김(back.progress.arrival()),[]);
});
test('옛 창이 지운 3화: 다른 기기가 3화를 다시 열어 하던 중에 3화를 마친 기기로 돌아오면, 마친 때를 되살리며 처음 연 때도 함께 앞으로 당기고, 그 기기가 판을 마쳐도 다시 세지 않는다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
 const b=await openWindow({server,storage,clock});const third=await upTo(b);assert.deepEqual(await third.finish(),{result:'account'});
 const {epOpen,epDone}=server.record('acc-a').season1;b.close();
 server.put('acc-a',now=>({...now,season1:{...now.season1,epOpen:{s1e02:epOpen.s1e02},epDone:{s1e02:epDone.s1e02}}}));
 const elsewhere=await openWindow({server,clock});t.after(()=>elsewhere.close());const again=await upTo(elsewhere,3);await elsewhere.port.flush();
 assert.ok(server.record('acc-a').season1.epOpen.s1e03>epDone.s1e03,'다른 기기가 3화를 다시 열었다');
 const back=await openWindow({server,storage,clock});t.after(()=>back.close());await back.season.settle();await back.port.flush();
 const now=server.record('acc-a').season1;assert.deepEqual([now.epOpen.s1e03,now.epDone.s1e03],[epOpen.s1e03,epDone.s1e03]);assert.deepEqual(불변식어김(back.progress.arrival()),[]);
 await elsewhere.season.recheck({ep:EP3});for(const scene of [3,4])assert.deepEqual(await again.sceneEnd({scene}),{ok:true});
 assert.deepEqual(await again.finish(),{result:'account'});assert.deepEqual([elsewhere.sent,back.sent],[[],[]],'되살린 마침이 있어 다시 마친 판이라 세지 않는다');
 assert.equal(server.record('acc-a').season1.epDone.s1e03,epDone.s1e03);
});
test('옛 창이 지운 3화: 계정 기록에 2화 마침까지 없으면 본 3화를 되살리지 않아, 2화를 열고 장면을 저장하는 일이 막히지 않는다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
 const b=await openWindow({server,storage,clock});const third=await upTo(b);assert.deepEqual(await third.finish(),{result:'account'});b.close();
 server.put('acc-a',now=>({...now,season1:{version:1,ep1DoneAt:2000}}));
 const back=await openWindow({server,storage,clock});t.after(()=>back.close());
 assert.deepEqual(await back.season.settle(),{ok:true});assert.deepEqual(ep3(back),IS('locked'));
 const second=back.season.story(),opened=await second.open();assert.equal(opened.ok,true,JSON.stringify(opened));
 assert.deepEqual(await second.sceneEnd({scene:1}),{ok:true});await back.port.flush();
 const now=server.record('acc-a').season1;assert.deepEqual([now.epOpen?.s1e03,now.epDone?.s1e03,now.run?.ep],[undefined,undefined,'s1e02']);
});
test('옛 창이 지운 3화: 자리에 다시 하던 3화 판이 남아 있으면, 본 사실이 없는 기기에서도 그 판을 이어 하고 장면 끝을 적는다',async t=>{
 const win=await account(t);assert.deepEqual(await (await upTo(win)).finish(),{result:'account'});
 const again=win.season.story(EP3);await again.open();assert.deepEqual(await again.sceneEnd({scene:1}),{ok:true});await win.port.flush();
 const {epOpen,epDone}=win.saved().season1;
 win.server.put('acc-a',now=>({...now,season1:{...now.season1,epOpen:{s1e02:epOpen.s1e02},epDone:{s1e02:epDone.s1e02}}}));
 const other=await openWindow({server:win.server,clock:win.clock});t.after(()=>other.close());
 const third=other.season.story(EP3),opened=await third.open();assert.deepEqual(opened.run,{scene:2,dream:'idol',again:true});
 assert.deepEqual(await third.sceneEnd({scene:2}),{ok:true});await other.port.flush();
 assert.deepEqual(ep3(other),IS('continue',3));assert.equal(win.saved().season1.run.day,3);
});
test('옛 창이 지운 3화: 3화를 계정에 저장한 창을 닫지 않은 채 계정이 2화 마침까지 없는 기록으로 바뀌어도, 같은 창에서 다시 맞추면 2화를 열고 장면을 저장할 수 있다(되살림이 다른 쓰기를 막지 않는다)',async t=>{
 const win=await account(t);assert.deepEqual(await (await upTo(win)).finish(),{result:'account'});
 assert.deepEqual(await win.season.settle(),{ok:true});assert.deepEqual(await win.season.settle(),{ok:true});   // 저장한 뒤에도 몇 번 더 맞춘다
 win.server.put('acc-a',now=>({...now,season1:{version:1,ep1DoneAt:2000}}));
 assert.deepEqual(await win.season.recheck(),IS('start'),'같은 창에서 다시 맞추면 2화부터다');assert.deepEqual(ep3(win),IS('locked'));
 const second=win.season.story(),opened=await second.open();assert.equal(opened.ok,true,JSON.stringify(opened));
 assert.deepEqual(await second.sceneEnd({scene:1}),{ok:true});await win.port.flush();
 const now=win.saved().season1;assert.deepEqual([now.epOpen?.s1e03,now.epDone?.s1e03,now.run?.ep],[undefined,undefined,'s1e02']);
 assert.deepEqual(await win.season.settle(),{ok:true});assert.deepEqual(kept(win.storage),[],'본 사실을 기기 칸에 옮겨 적지 않는다');
});
test('옛 창이 지운 3화: 3화를 마친 기록을 내 길에서 읽기만 한 기기도 본 사실을 남겨, 옛 창이 계정을 덮은 뒤 같은 창에서 다시 맞추거나 새 창을 열면 되살려 적는다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
 const b=await openWindow({server,clock});assert.deepEqual(await (await upTo(b)).finish(),{result:'account'});b.close();
 const {epOpen,epDone}=server.record('acc-a').season1,erase=()=>server.put('acc-a',now=>({...now,season1:{...now.season1,epOpen:{s1e02:epOpen.s1e02},epDone:{s1e02:epDone.s1e02}}}));
 const storage=memory(),reader=await openWindow({server,storage,clock});t.after(()=>reader.close());   // 3화를 하지 않고 내 길만 본 기기
 assert.deepEqual(ep3(reader),IS('done'));
 erase();assert.deepEqual(await reader.season.recheck({ep:EP3}),IS('done'),'같은 창에서 다시 맞추면 되살린다');await reader.port.flush();
 let now=server.record('acc-a').season1;assert.deepEqual([now.epOpen,now.epDone],[epOpen,epDone]);
 reader.close();erase();
 const again=await openWindow({server,storage,clock});t.after(()=>again.close());await again.season.settle();await again.port.flush();
 now=server.record('acc-a').season1;assert.deepEqual([now.epOpen,now.epDone],[epOpen,epDone],'새 창도 되살린다');
 assert.deepEqual([reader.sent,again.sent],[[],[]]);assert.deepEqual(불변식어김(again.progress.arrival()),[]);
 // 다른 기기(따로 쓰는 저장 공간)에서 내 길의 마침을 읽기만 하고 곧바로 닫았다. 그 창은 되살려 적은 적이 없다(GPT GB2)
 again.close();const glancing=memory(),glance=await openWindow({server,storage:glancing,clock});assert.deepEqual(ep3(glance),IS('done'));glance.close();
 erase();
 const fresh=await openWindow({server,storage:glancing,clock});t.after(()=>fresh.close());await fresh.season.settle();await fresh.port.flush();
 now=server.record('acc-a').season1;assert.deepEqual([now.epOpen,now.epDone],[epOpen,epDone],'읽기만 하고 곧바로 닫은 기기의 새 창도 되살린다');
 assert.deepEqual([glance.sent,fresh.sent],[[],[]],'되살려도 세지 않는다');assert.deepEqual(ep3(fresh),IS('done'));
});
test('옛 창이 지운 3화: 이 기기에만 마침을 저장하고 창을 닫은 뒤 새 창이 계정에 올려 맞추면 그 마친 때를 본 사실로 남겨, 옛 창이 계정을 덮어도 되살린다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
 const a=await openWindow({server,storage,clock});const story=await upTo(a);await a.port.flush();a.link.down=true;
 assert.deepEqual(await story.finish(),{result:'device'});const {epOpen:{s1e03:opened},epDone:{s1e03:done}}=a.progress.season1();a.close();
 const next=await openWindow({server,storage,clock});t.after(()=>next.close());
 assert.deepEqual(await next.season.recheck({ep:EP3}),IS('done'));await next.port.flush();assert.equal(server.record('acc-a').season1.epDone.s1e03,done,'새 창이 보낼 목록을 올렸다');
 server.put('acc-a',now=>({...now,season1:{...now.season1,epOpen:{s1e02:3000},epDone:{s1e02:4000}}}));
 assert.deepEqual(await next.season.recheck({ep:EP3}),IS('done'));await next.port.flush();
 const now=server.record('acc-a').season1;assert.deepEqual([now.epOpen.s1e03,now.epDone.s1e03],[opened,done]);
 assert.deepEqual(next.sent,DONE,'닫힌 창이 처음 마친 것을 계정에 올려 그 마친 때를 본 새 창이 한 번 세고, 되살려 적어도 다시 세지 않는다');
});
test('옛 창이 지운 3화: 다른 기기가 3화를 마치기 전부터 열려 있던 기기도 내 길을 다시 볼 때 본 사실을 남겨, 옛 창이 계정을 덮은 뒤 다시 맞추면 되살린다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
 const reader=await openWindow({server,storage:memory(),clock});t.after(()=>reader.close());assert.deepEqual(ep3(reader),IS('start'),'3화를 마치기 전에 열었다');
 const b=await openWindow({server,clock});assert.deepEqual(await (await upTo(b)).finish(),{result:'account'});b.close();
 const {epOpen,epDone}=server.record('acc-a').season1;
 assert.deepEqual(await reader.season.recheck({ep:EP3}),IS('done'),'내 길을 다시 보면 끝이다');
 server.put('acc-a',now=>({...now,season1:{...now.season1,epOpen:{s1e02:epOpen.s1e02},epDone:{s1e02:epDone.s1e02}}}));
 assert.deepEqual(await reader.season.recheck({ep:EP3}),IS('done'),'옛 창이 덮은 뒤 다시 맞추면 되살린다');await reader.port.flush();
 const now=server.record('acc-a').season1;assert.deepEqual([now.epOpen,now.epDone],[epOpen,epDone]);assert.deepEqual(reader.sent,[]);
});
test('되살릴 것: 본 사실이 계정 기록과 같으면 갈린 동안 기록을 다시 세워도 적을 것이 없고, 기기 칸을 만들지 않는다',async t=>{
 const win=await account(t);assert.deepEqual(await (await upTo(win)).finish(),{result:'account'});assert.deepEqual(await win.season.settle(),{ok:true});
 await split(win);assert.equal(win.port.status().phase,'conflict');
 assert.deepEqual(await win.season.settle(),{ok:true},'든 것도 되살릴 것도 없다');assert.deepEqual(kept(win.storage),[]);
});
/* ── 말한 줄 셈 ── */
test('말한 줄 셈: 3화를 쉬는 사이 끝낸 2화를 다시 하며 말해도 3화의 앞 장면 셈이 남아, 3화를 마치면 모든 장면의 줄을 센다. 2화의 셈은 앞 판과 같은 칸이다',async t=>{
 const win=await account(t);await upTo(win,4,2);   // 3화 1~3번 장면에서 두 줄씩
 const second=win.season.story();assert.equal((await second.open()).ok,true);assert.deepEqual(await second.sceneEnd({scene:1,dream:'idol',said:1}),{ok:true});
 const third=win.season.story(EP3);assert.equal((await third.open()).run.scene,4);assert.deepEqual(await third.sceneEnd({scene:4,said:2}),{ok:true});
 assert.deepEqual(await third.finish({t2:true}),{result:'account'});assert.deepEqual(win.season.lines(EP3),{n:8,t2:true,tr:false});
 assert.deepEqual(JSON.parse(win.storage.getItem('synk.world.season1.said.v1:acc-a')).said,{1:1},'2화 다시 하기의 셈은 앞 판과 같은 칸에 있다');
});
test('말한 줄 셈: 3화 1번 장면에서 세 줄을 말하고 닫은 뒤 새 창에서 2화를 다시 하며 한 줄, 3화 2번 장면부터 세 줄, 0줄, 두 줄이면 객석은 여덟이다',async t=>{
 const win=await account(t);await upTo(win,2,3);win.close();
 const next=await openWindow({server:win.server,storage:win.storage,clock:win.clock});t.after(()=>next.close());
 const second=next.season.story();assert.equal((await second.open()).ok,true);assert.deepEqual(await second.sceneEnd({scene:1,dream:'idol',said:1}),{ok:true});
 const third=next.season.story(EP3);assert.equal((await third.open()).run.scene,2);
 for(const [scene,said] of [[2,3],[3,0],[4,2]])assert.deepEqual(await third.sceneEnd({scene,said}),{ok:true});
 assert.deepEqual(await third.finish(),{result:'account'});assert.deepEqual(next.season.lines(EP3),{n:8,t2:false,tr:false});
});
test('말한 줄 셈: 앞 판이 이 기기에 남긴 2화의 셈은 그대로 읽어 이어 센다',async t=>{
 const RUN2={ep:'s1e02',day:3,dream:'idol',again:true,at:7000},storage=memory();
 storage.setItem('synk.world.season1.said.v1:acc-a',JSON.stringify({at:7000,said:{1:2,2:3}}));
 const win=await account(t,{},{...EP2_DONE,run:RUN2},{storage}),story=win.season.story();assert.equal((await story.open()).run.scene,3);
 assert.deepEqual(await story.sceneEnd({scene:3,dream:'idol',said:1}),{ok:true});assert.deepEqual(await story.sceneEnd({scene:4}),{ok:true});
 assert.deepEqual(await story.finish(),{result:'account'});assert.deepEqual(win.season.lines('s1e02'),{n:6,t2:false,tr:false});
});

test('말한 줄 셈: 기기에 셈을 적지 못해도(저장 공간이 찼다) 같은 창에서는 3화를 쉬는 사이 2화를 다시 하며 말해도 3화의 앞 장면 셈이 남는다',async t=>{
 const storage=memory();storage.full='season1.said';
 const win=await account(t,{},EP2_DONE,{storage});await upTo(win,4,2);
 const second=win.season.story();assert.equal((await second.open()).ok,true);assert.deepEqual(await second.sceneEnd({scene:1,dream:'idol',said:1}),{ok:true});
 const third=win.season.story(EP3);assert.equal((await third.open()).run.scene,4);assert.deepEqual(await third.sceneEnd({scene:4,said:2}),{ok:true});
 assert.deepEqual(await third.finish(),{result:'account'});assert.deepEqual(win.season.lines(EP3),{n:8,t2:false,tr:false});
 assert.equal(storage.getItem('synk.world.season1.said.v1:acc-a:s1e03'),null,'셈은 기기에 적히지 않았다');
});
test('2화 통로는 3화가 열린 뒤에도 그대로다: 2화를 마칠 때 world_ep3_done을 보내지 않고, 2화 칸과 객석은 2화의 것이다',async t=>{
 const win=await account(t,{},{ep1DoneAt:2000}),story=win.season.story(),opened=await story.open();assert.equal(opened.ok,true);
 assert.deepEqual(ep3(win),IS('locked'),'2화를 마치기 전에는 3화가 잠겨 있다');
 await story.sceneEnd({scene:1,said:1});await story.apply({call:'선배',picked:'noctin'});await story.sceneEnd({scene:3,dream:'idol',said:2});await story.sceneEnd({scene:4});
 assert.deepEqual(await story.finish({t2:true,tr:true}),{result:'account'});assert.deepEqual(win.sent,['world_apply_submit']);
 assert.deepEqual(win.season.lines('s1e02'),{n:3,t2:true,tr:true});assert.equal(win.season.lines(EP3),null);
 assert.deepEqual(ep3(win),IS('start'),'2화를 마치면 1급 기록 없이 3화가 열린다');assert.deepEqual(win.progress.season1().auditions,[]);
});

/* ── 다섯째 판(store4 검수) ── */
const markAts=(storage,key=MARK)=>{const at=markOn(storage,key)?.at??null;return Array.isArray(at)?at:at===null?[]:[at];};   // 셈 표시의 후보 때들
const seen3=(storage,owner='acc-a')=>{const value=JSON.parse(storage.getItem(`synk.world.season1.seen.v1:${owner}`)??'null');return [value?.opened?.s1e03??null,value?.done?.s1e03??null];};   // 그 계정의 본 사실(3화 연 때와 마친 때)
const B3={...EP2_DONE,epOpen:{s1e02:3000,s1e03:7000},epDone:{s1e02:4000,s1e03:9000},runsOver:[7000,2900]};   // 3화를 마친 다른 계정 B의 시즌 1 칸
const erase3=(server,owner='acc-a')=>server.put(owner,now=>({...now,season1:{...now.season1,epOpen:{s1e02:now.season1.epOpen.s1e02},epDone:{s1e02:now.season1.epDone.s1e02}}}));   // 2화만 아는 옛 창이 3화를 지운 기록
test('본 사실(store4 검수 1): 늦게 온 확인을 상태 알림으로만 보고 곧바로 창을 닫아도 3화의 처음 연 때와 마친 때를 본 사실로 남겨, 옛 창이 3화를 지운 뒤 같은 기기로 돌아오면 둘 다 되살리고 다시 세지 않는다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
 const a=await openWindow({server,storage,clock});const story=await upTo(a);await a.port.flush();
 const go=server.hold(),ending=follow(story.finish());await settled();a.late();await ending.end;assert.deepEqual(ending.value,{result:'device'});
 go();await settled();await a.port.flush();assert.deepEqual(a.sent,DONE,'확인이 온 상태 알림에서 센다');
 const {epOpen,epDone}=server.record('acc-a').season1,noted=seen3(storage);a.close();   // 다시 맞추거나 열지 않고 닫는다
 erase3(server);
 const back=await openWindow({server,storage,clock});t.after(()=>back.close());await back.season.settle();await back.port.flush();
 const now=server.record('acc-a').season1;assert.deepEqual([now.epOpen.s1e03,now.epDone.s1e03],[epOpen.s1e03,epDone.s1e03],'둘 다 되살린다');
 assert.deepEqual(noted,[epOpen.s1e03,epDone.s1e03],'상태 알림에서 본 것을 본 사실로 남겼다');
 assert.deepEqual(ep3(back),IS('done'));assert.deepEqual([a.sent,back.sent],[DONE,[]],'되살린 마침은 다시 세지 않는다');
});
test('처음 마친 때(store4 검수 2): 끊긴 A가 먼저 마쳤지만 B의 마침이 계정에 먼저 닿은 뒤, A가 고른 쓰기가 닿기 직전에 옛 창이 3화를 지워 A가 다시 고르면 어느 쪽을 골라도 B의 마친 때로 되살린다. 기기에 본 사실을 적지 못해도 같다(A가 든 진 마친 때를 적지 않는다)',async t=>{
 for(const full of [false,'season1.seen'])for(const choice of ['remote','local']){
  const label=`${full||'본 사실 적음'}, ${choice}`,server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
  const a=await openWindow({server,storage,clock});t.after(()=>a.close());a.link.down=true;const early=await upTo(a);
  assert.deepEqual(await early.finish(),{result:'device'},label);const {epOpen:{s1e03:opened},epDone:{s1e03:lost}}=a.progress.season1();
  const b=await openWindow({server,clock});t.after(()=>b.close());assert.deepEqual(await (await upTo(b)).finish(),{result:'account'},label);
  const theirs=server.record('acc-a').season1.epDone.s1e03;assert.ok(lost<theirs,label);
  storage.full=full;a.link.down=false;await a.port.retry().catch(()=>{});assert.equal(a.port.status().phase,'conflict',label);
  server.gate=call=>{if(call.kind!=='mutate'||doneIn(call.body)===null)return;server.gate=null;erase3(server);};   // 고른 쓰기가 서버에 닿기 직전에 옛 창이 3화를 지운다
  const {epoch}=a.life;await a.season.resolve(choice).then(()=>assert.fail(`${label}: 갈리지 않았다`),error=>assert.equal(error.applied,true,`${label}: ${error.message}`));
  assert.ok(a.life.remount(epoch),label);await a.season.settle();assert.equal(a.port.status().phase,'conflict',`${label}: 고른 쓰기도 갈렸다`);
  assert.deepEqual(await a.choose(choice),{ok:true},label);await a.port.flush();await a.season.settle();await a.season.recheck({ep:EP3});
  const now=server.record('acc-a').season1;
  assert.deepEqual([now.epOpen.s1e03,now.epDone.s1e03],[opened,theirs],`${label}: 연 때는 이른 쪽, 마친 때는 계정에 먼저 닿았던 B의 것이다`);
  assert.deepEqual(불변식어김(a.progress.arrival()),[],label);assert.deepEqual([a.sent,b.sent],[[],DONE],label);
 }
});
test('계정 바꿈(store4 검수 3, GPT GA1): A의 다시 맞추기가 서버 기록을 기다리는 사이 3화를 마친 B로 바꾸고 8초가 지나도, B의 기록을 A의 본 사실로 남기지 않아 A로 돌아와 B의 3화를 A의 계정에 적지 않는다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};seed(server,{},B3,'acc-b');
 const a=await openWindow({server,storage,clock});t.after(()=>a.close());assert.deepEqual(ep3(a),IS('start'));
 let reach,release;const reached=new Promise(resolve=>{reach=resolve;});
 server.gate=call=>{if(call.kind!=='load')return;server.gate=null;reach();return new Promise(resolve=>{release=resolve;});};   // A의 다시 맞추기가 받으려는 서버 기록을 붙잡는다
 const checking=follow(a.season.recheck({ep:EP3}));await reached;
 a.signNow({owner:'acc-b'});await a.life.ready;await settled();assert.deepEqual(ep3(a),IS('done'),'B는 3화를 마쳤다');
 a.late();await checking.end;release();await settled();
 assert.deepEqual(seen3(storage,'acc-b'),[7000,9000],'B의 본 사실은 B의 칸에 있다');
 await a.sign({owner:'acc-a'});await a.port.flush();await a.season.recheck({ep:EP3});await a.port.flush();
 const mine=server.record('acc-a').season1;assert.deepEqual([mine.epOpen.s1e03,mine.epDone.s1e03],[undefined,undefined],'A의 계정에 B의 3화를 적지 않는다');
 assert.deepEqual(seen3(storage),[null,null],'A의 본 사실에 B의 기록이 없다');assert.deepEqual(ep3(a),IS('start'));assert.deepEqual(a.sent,[]);
});
test('계정 바꿈(store4 검수 3, GPT GB5): A가 3화를 마친 답을 붙잡은 사이(다시 맞추기도 기다린다) 3화를 마친 B로 바꾸고 8초 뒤 답을 풀어도 두 계정의 셈 표시와 본 사실이 섞이지 않고, A로 돌아왔을 때만 A의 마침을 한 번 센다. 다시 바꿔 다녀와도 더 세지 않는다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};seed(server,{},B3,'acc-b');
 const a=await openWindow({server,storage,clock});t.after(()=>a.close());const story=await upTo(a);await a.port.flush();
 const answer=holdReply(a),ending=follow(story.finish());await settled();
 const done=server.record('acc-a').season1.epDone.s1e03;assert.ok(done>9000,'A의 마침은 서버에 닿았고 답만 붙잡혔다');assert.deepEqual(markAts(storage),[done]);
 const checking=follow(a.season.recheck({ep:EP3}));await settled();   // 내 길도 다시 맞추며 같은 답을 기다린다
 a.signNow({owner:'acc-b'});await a.life.ready;await settled();
 a.late();await ending.end;await checking.end;assert.equal(ending.error?.code,'ACCOUNT_CHANGED',JSON.stringify(ending.value));
 answer();await settled();
 await a.season.recheck({ep:EP3});a.season.saw();await a.season.settle();
 assert.deepEqual(a.sent,[],'B로 있는 동안에는 A의 마침을 세지 않는다');
 assert.deepEqual([markOn(storage).state,markAts(storage),markOn(storage,'synk.world.season1.mark.v1:acc-b:s1e03')],['wait',[done],null],'A의 셈 표시는 그대로이고 B에는 표시가 없다');
 assert.deepEqual(seen3(storage,'acc-b'),[7000,9000]);assert.notEqual(seen3(storage)[1],9000,'A의 본 사실에 B의 마친 때가 없다');
 await a.sign({owner:'acc-a'});assert.deepEqual(a.sent,DONE,'A로 돌아와 A의 마침을 한 번 센다');
 await a.sign({owner:'acc-b'});await a.sign({owner:'acc-a'});await a.season.recheck({ep:EP3});
 assert.deepEqual(a.sent,DONE,'다시 다녀와도 더 세지 않는다');assert.equal(server.record('acc-a').season1.epDone.s1e03,done,'A의 마친 때는 그대로다');
 assert.deepEqual(server.record('acc-b').season1.epDone,B3.epDone,'B의 기록은 그대로다');
});
test('셈 표시(store4 검수 4, GPT GA3): 같은 기기의 두 탭이 차례로 3화를 처음 마쳤는데 앞 탭의 쓰기가 닿기 전에 뒤 탭의 쓰기가 먼저 서버에 닿으면, 뒤 탭의 마친 때도 기기의 처음 마침 후보라 한 번 센다',async t=>{
 // 두 탭이 서로의 보낼 목록을 아직 보지 못한 사이(창 사이에 쓴 것은 늦게 보인다) 뒤 탭의 쓰기가 먼저 닿는 때를,
 // 보낼 목록은 따로 두고 시즌 1 칸(셈 표시와 본 사실)만 기기에서 함께 보는 두 창으로 흉내 낸다
 for(const choice of ['remote','local']){
  const server=seed(accountServer(),{},EP2_DONE),clock={now:10000},device=memory();
  const one=await openWindow({server,storage:memory(),device,clock});t.after(()=>one.close());const first=await upTo(one);await one.port.flush();
  const two=await openWindow({server,storage:memory(),device,clock});t.after(()=>two.close());const second=two.season.story(EP3);assert.equal((await second.open()).run.scene,5,choice);
  let release=null,reach;const reached=new Promise(resolve=>{reach=resolve;});
  server.gate=call=>{if(call.kind!=='mutate'||doneIn(call.body)===null||release)return;return new Promise(resolve=>{release=resolve;reach();});};   // 앞 탭의 마침 쓰기를 서버에 닿기 전에 붙잡는다
  const ending=follow(first.finish());await reached;const t1=one.progress.season1().epDone.s1e03;
  assert.deepEqual(await second.finish(),{result:'account'},choice);const t2=server.record('acc-a').season1.epDone.s1e03;assert.ok(t1<t2,`${choice}: 뒤 탭의 마침이 먼저 닿았다`);
  server.gate=null;release();one.late();await ending.end;
  if(one.port.status().phase==='conflict'){assert.deepEqual(await one.choose(choice),{ok:true},choice);await one.port.flush();}
  for(const win of [one,two,one,two])await win.season.recheck({ep:EP3});
  assert.equal(server.record('acc-a').season1.epDone.s1e03,t2,`${choice}: 먼저 닿은 뒤 탭의 마친 때가 남는다`);
  assert.deepEqual([...one.sent,...two.sent],DONE,`${choice}: 같은 기기의 처음 마침이 먼저 닿았으니 한 번 센다`);
 }
});
test('셈 표시(store4 검수 8, GPT GC4): 셈 표시만 기기에 적히고 마침과 기기 칸은 저장 공간이 차 적지 못한 채 창을 닫은 뒤, 다시 열어 마치면 그 마친 때도 처음 마침 후보라 한 번 센다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
 const a=await openWindow({server,storage,clock});const story=await upTo(a);await a.port.flush();
 storage.full=key=>!key.includes('season1.mark');   // 작은 셈 표시만 적히는 용량
 assert.deepEqual(await story.finish(),{result:'failed',reason:'저장못함'});const [t1]=markAts(storage);assert.ok(t1>0,'셈 표시는 적혔다');assert.deepEqual(kept(storage),[],'기기 칸은 적지 못했다');
 a.close();storage.full=false;
 const b=await openWindow({server,storage,clock});t.after(()=>b.close());const again=b.season.story(EP3),opened=await again.open();assert.deepEqual([opened.run.scene,opened.done],[5,false]);
 assert.deepEqual(await again.finish(),{result:'account'});const t2=server.record('acc-a').season1.epDone.s1e03;assert.ok(t2>t1);
 assert.deepEqual([a.sent,b.sent],[[],DONE],'다시 마친 것이 이 기기의 처음 마침이라 한 번 센다');
 await b.season.recheck({ep:EP3});assert.deepEqual(b.sent,DONE);
});
test('끝낸 판(store4 검수 7, GPT GC3): 3화를 아직 마치지 않았으면 다른 기기의 2화 다시 하기 판이 천분의 1초까지 같은 때에 시작해 끝나도 3화의 이어 하기 자리가 남는다. 처음 연 때와 2화의 것은 그대로이며 마친 기록과 셈은 생기지 않는다. 끊긴 채 끝내고 어느 쪽을 골라도, 이어진 채 끝내도 같고, 1밀리초 달라도 같다',async t=>{
 for(const gap of [0,1])for(const how of ['끊김, remote','끊김, local','이어짐']){
  const label=`${gap}ms, ${how}`,server=seed(accountServer(),{},EP2_DONE),clock={now:10000},T=20000,offline=how!=='이어짐';
  const early=offline?await openWindow({server,clock}):null;if(early){t.after(()=>early.close());early.link.down=true;}   // 3화 판이 열리기 전에 받은 기록으로 끊긴 다른 기기
  const a=await openWindow({server,clock});t.after(()=>a.close());
  clock.now=T-1;const third=a.season.story(EP3);assert.equal((await third.open()).ok,true,label);assert.equal(a.progress.season1().run.at,T,label);
  for(const scene of [1,2,3])assert.deepEqual(await third.sceneEnd({scene}),{ok:true},label);await a.port.flush();
  const b=early??await openWindow({server,clock});if(!early)t.after(()=>b.close());   // 이어진 기기는 3화 자리가 든 기록을 받아 2화를 다시 하는 판을 그 창에서만 든다
  clock.now=T-1+gap;const second=b.season.story();assert.equal((await second.open()).ok,true,label);
  if(offline)assert.deepEqual([b.progress.season1().run.ep,b.progress.season1().run.at],['s1e02',T+gap],label);
  for(const scene of [1,2,3,4])await second.sceneEnd({scene,dream:'idol'});assert.deepEqual(await second.finish(),{result:offline?'device':'account'},label);
  if(offline){
   b.link.down=false;await b.port.retry().catch(()=>{});assert.equal(b.port.status().phase,'conflict',label);
   assert.deepEqual(await b.choose(how.endsWith('local')?'local':'remote'),{ok:true},label);await b.port.flush();await b.season.settle();
  }
  const fresh=await openWindow({server,clock});t.after(()=>fresh.close());   // 3화를 해 본 적 없는 새 기기는 계정 쪽 기록만 본다
  assert.deepEqual(ep3(fresh),IS('continue',4),`${label}: 새 기기에서도 3화 이어 하기 자리가 보인다`);
  assert.deepEqual(await a.season.recheck({ep:EP3}),IS('continue',4),`${label}: 3화 이어 하기 자리가 남는다`);
  const now=server.record('acc-a').season1;
  assert.deepEqual([now.epOpen.s1e03,now.epDone.s1e03,now.epOpen.s1e02,now.epDone.s1e02,now.team],[T,undefined,3000,4000,'noctin'],`${label}: 처음 연 때와 2화의 것은 그대로이고 마친 기록은 생기지 않는다`);
  assert.deepEqual([a.sent,b.sent],[[],[]],label);
 }
});
test('같은 때의 다른 화 판(store4-b 검수 A1, GA4 곁): 다른 기기에서 천분의 1초까지 같은 때에 시작한 2화 다시 하기 판이 마치지 않은 채 있어도, 어느 기기가 끊겼든 갈린 기록에서 어느 쪽을 고르든 3화의 이어 하기 자리가 계정에 남는다. 판은 화와 시작 때로 알아본다',async t=>{
 for(const who of ['2화를 다시 하는 기기가 끊김','3화를 하는 기기가 끊김'])for(const choice of ['remote','local'])for(const upto of [3,5]){
  const label=`${who}, ${choice}, 2화 ${upto}번 장면까지`,server=seed(accountServer(),{},EP2_DONE),clock={now:10000},T=20000,replayOff=who.startsWith('2화');
  const off=await openWindow({server,clock});t.after(()=>off.close());off.link.down=true;   // 3화 판이 열리기 전에 받은 기록으로 끊긴 기기
  const on=await openWindow({server,clock});t.after(()=>on.close());
  const [a,b]=replayOff?[on,off]:[off,on];   // a는 3화를 하는 기기, b는 2화를 다시 하는 기기
  clock.now=T-1;const third=a.season.story(EP3);assert.equal((await third.open()).ok,true,label);
  for(const scene of [1,2,3])assert.deepEqual(await third.sceneEnd({scene}),{ok:true},label);
  if(replayOff)await a.port.flush();
  clock.now=T-1;const again=b.season.story();assert.equal((await again.open()).ok,true,label);
  for(let scene=1;scene<upto;scene++)await again.sceneEnd({scene,dream:'idol'});
  if(!replayOff)await b.port.flush();   // 이어진 기기의 2화 다시 하기는 비어 있던 계정 자리에 앉는다
  assert.deepEqual([a.progress.season1().run.ep,a.progress.season1().run.at,b.progress.season1().run.ep,b.progress.season1().run.at],[EP3,T,'s1e02',T],`${label}: 두 판이 천분의 1초까지 같은 때에 시작했다`);
  off.link.down=false;await off.port.retry().catch(()=>{});assert.equal(off.port.status().phase,'conflict',label);
  assert.deepEqual(await off.choose(choice),{ok:true},label);await off.port.flush();await off.season.settle();
  const fresh=await openWindow({server,clock});t.after(()=>fresh.close());
  assert.deepEqual(ep3(fresh),IS('continue',4),`${label}: 새 기기에서 3화 이어 하기 자리가 보인다`);
  assert.deepEqual(await a.season.recheck({ep:EP3}),IS('continue',4),`${label}: 3화를 하던 기기에서도 남는다`);
  const now=server.record('acc-a').season1;
  assert.deepEqual([now.run?.ep,now.run?.at,now.run?.day,now.epOpen.s1e03,now.epDone.s1e03,now.epOpen.s1e02,now.epDone.s1e02,now.team],[EP3,T,4,T,undefined,3000,4000,'noctin'],`${label}: 3화 자리와 연 때, 2화의 것이 그대로다`);
  // 2화를 다시 하던 기기가 이어서 한 장면 더 하거나 그 판을 마쳐도 3화 자리는 그대로다(이미 마친 화를 다시 하는 판은 아직 마치지 않은 화의 자리를 덮지 않는다)
  const step=upto<5?await again.sceneEnd({scene:upto,dream:'idol'}):await again.finish();
  assert.deepEqual(upto<5?step:step.result==='failed',upto<5?{ok:true}:false,`${label}: 2화를 다시 하던 판이 이어진다 ${JSON.stringify(step)}`);
  await b.port.flush().catch(error=>{if(error.code!=='REVISION_CONFLICT')throw error;});if(b.port.status().phase==='conflict'){assert.deepEqual(await b.choose(choice),{ok:true},label);await b.port.flush();}await b.season.settle();   // 이어진 기기는 고른 쓰기와 갈리면 같은 쪽을 고른다
  const later=await openWindow({server,clock});t.after(()=>later.close());
  assert.deepEqual(ep3(later),IS('continue',4),`${label}: 2화를 다시 하던 기기가 이어 가도 새 기기에서 3화 자리가 보인다`);
  assert.deepEqual([server.record('acc-a').season1.run?.ep,server.record('acc-a').season1.run?.at],[EP3,T],label);
  assert.deepEqual([a.sent,b.sent],[[],[]],label);
 }
});
test('같은 요청 번호(store4 검수 6, GPT GA4): 3화 마침의 답을 잃은 사이 다른 기기가 튜터를 바꾸고 이 창이 같은 번호로 다시 보내면 서버는 처음 받아 적은 그때의 답을 다시 준다. 이 창은 그 답의 마친 때로 한 번 세고, 갈린 기록에서 어느 쪽을 골라도 계정의 마친 때는 그대로다',async t=>{
 for(const choice of ['remote','local']){
  const server=seed(accountServer(),{},EP2_DONE),clock={now:10000};
  const b=await openWindow({server,clock});t.after(()=>b.close());const story=await upTo(b);await b.port.flush();
  const reply=loseDoneReply(b),waiting=b.link.reply;let body=null;
  b.link.reply=call=>{if(!body&&doneIn(call.body)!==null)body=call.body;return waiting(call);};
  const ending=follow(story.finish());await reply.reached;
  const first=server.record('acc-a'),mine=first.season1.epDone.s1e03,mineTutor=b.progress.selectedTutor(),theirs=mineTutor==='yuzu'?'mongle':'yuzu';
  const other=await openWindow({server,clock});t.after(()=>other.close());other.progress.selectTutor(theirs);await other.port.flush();   // 그사이 다른 기기가 튜터를 바꿨다
  assert.equal(server.record('acc-a').tutor?.selected,theirs,choice);
  const again=await server.client('acc-a').mutate(body),replayed=JSON.parse(again.state.records[LIFE_PROGRESS_KEY]);   // 같은 번호로 다시 오면
  assert.deepEqual([again.duplicate,replayed.season1.epDone.s1e03,replayed.tutor?.selected??null],[true,mine,first.tutor?.selected??null],`${choice}: 처음 받아 적은 그때의 답이다`);
  reply.lose();b.late();await ending.end;assert.deepEqual(ending.value,{result:'device'},choice);assert.deepEqual(b.sent,[],choice);
  await b.port.retry().catch(()=>{});
  assert.equal(b.port.peek()?.season1?.epDone?.s1e03,mine,choice);assert.deepEqual(b.sent,DONE,`${choice}: 다시 보내 받은 처음 답의 마친 때로 센다`);
  if(b.port.status().phase==='conflict'){assert.deepEqual(await b.choose(choice),{ok:true},choice);await b.port.flush();}
  for(const win of [b,other,b])await win.season.recheck({ep:EP3});
  const now=server.record('acc-a');assert.equal(now.season1.epDone.s1e03,mine,`${choice}: 계정의 마친 때는 그대로다`);
  assert.equal(now.tutor?.selected??null,choice==='remote'?theirs:mineTutor,`${choice}: 고른 쪽의 튜터다`);
  assert.deepEqual([b.sent,other.sent],[DONE,[]],`${choice}: 한 번 센다`);assert.deepEqual(불변식어김(b.progress.arrival()),[],choice);
 }
});
test('처음 마친 때(store4 검수 2): 이 기기 칸에 계정에 먼저 닿지 못한 이른 마친 때가 남은 채 옛 창이 3화를 지우면, 새 창은 그 이른 때가 아니라 본 사실(계정에 먼저 닿은 마친 때)로 되돌린다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
 const a=await openWindow({server,storage,clock});const story=await upTo(a);await a.port.flush();
 storage.full=key=>!key.startsWith('synk.world.season1.');   // 생활 기록에는 적지 못하고 시즌 1 칸(기기 칸과 셈 표시)에만 적힌다
 assert.deepEqual(await story.finish(),{result:'failed',reason:'저장못함'});const [lost]=markAts(storage);assert.equal(kept(storage).length,1,'기기 칸에 이른 마친 때가 남았다');
 const b=await openWindow({server,clock});t.after(()=>b.close());assert.deepEqual(await (await upTo(b)).finish(),{result:'account'});
 const theirs=server.record('acc-a').season1.epDone.s1e03;assert.ok(lost<theirs);
 storage.full=false;await a.port.retry().catch(()=>{});assert.equal(seen3(storage)[1],theirs,'서버 기록을 받아 계정의 마친 때를 본 사실로 남겼다');
 a.close();assert.equal(kept(storage).length,1,'채우기 전에 닫아 이른 마친 때가 기기 칸에 남는다');
 erase3(server);
 const c=await openWindow({server,storage,clock});t.after(()=>c.close());await c.season.settle();await c.port.flush();
 assert.equal(server.record('acc-a').season1.epDone.s1e03,theirs,'이른 기기 칸의 때가 아니라 본 사실로 되돌린다');
 assert.deepEqual([a.sent,b.sent,c.sent],[[],DONE,[]]);assert.deepEqual(불변식어김(c.progress.arrival()),[]);
});
test('셈 표시: 같은 기기의 다른 탭이 마침을 저장하지 못하고 그 판을 다시 열면 그 탭의 마친 때만 후보에서 거두고, 앞 탭의 후보는 남아 그 쓰기가 닿으면 한 번 센다',async t=>{
 const server=seed(accountServer(),{},EP2_DONE),clock={now:10000},device=memory();
 const one=await openWindow({server,storage:memory(),device,clock});t.after(()=>one.close());const first=await upTo(one);await one.port.flush();one.link.down=true;
 assert.deepEqual(await first.finish(),{result:'device'});const t1=one.progress.season1().epDone.s1e03;
 const room=memory(),two=await openWindow({server,storage:room,device,clock});t.after(()=>two.close());
 const second=two.season.story(EP3);assert.equal((await second.open()).run.scene,5);
 room.full=true;assert.deepEqual(await second.finish(),{result:'failed',reason:'저장못함'});const [,t2]=markAts(device);assert.ok(t2>t1,'뒤 탭의 마친 때가 후보로 더해졌다');
 room.full=false;two.link.down=true;const reopened=await two.season.story(EP3).open();assert.deepEqual([reopened.ok,reopened.run?.scene],[true,5],JSON.stringify(reopened));
 assert.deepEqual(markIn(device),{at:[t1],state:'wait'},'다시 연 탭의 마친 때만 거둔다');
 one.link.down=false;await one.port.retry().catch(()=>{});
 assert.equal(server.record('acc-a').season1.epDone.s1e03,t1);assert.deepEqual([one.sent,two.sent],[DONE,[]],'앞 탭의 마침을 한 번 센다');assert.deepEqual(markIn(device),{at:[t1],state:'counted'});
});
test('셈 표시: 셈 전 표시의 후보는 마흔까지 둔다. 다 찬 뒤에 처음 마친 때는 후보에 더하지 않아 그 쓰기가 계정에 먼저 닿아도 세지 않고 표시를 버린다(한계)',async t=>{
 for(const count of [39,40]){
  const server=seed(accountServer(),{},EP2_DONE),storage=memory(),clock={now:10000};
  storage.setItem('synk.world.season1.mark.v1:acc-a:s1e03',JSON.stringify({at:Array.from({length:count},(_,i)=>i+1),state:'wait'}));   // 이 기기에서 계정에 닿지 못한 처음 마침이 쌓였다
  const a=await openWindow({server,storage,clock});t.after(()=>a.close());assert.deepEqual(await (await upTo(a)).finish(),{result:'account'},String(count));
  const done=server.record('acc-a').season1.epDone.s1e03,mark=markIn(storage);
  assert.deepEqual([a.sent,mark.state,mark.at.includes(done),mark.at.length],count===39?[DONE,'counted',true,1]:[[],'gone',false,40],String(count));
 }
});
