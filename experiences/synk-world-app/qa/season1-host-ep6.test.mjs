// SYNK LEVEL 6화의 저장 통로(장 261220-LIFE-seoul-drama-ep6-8-play 「통로와 저장」, 「고친 대사 칸」).
// 5화까지는 season1-host-ep45.test.mjs가 그대로 본다. 여기는 6화를 열기, 그날 밤의 방, 고친 대사 문, 마침의 차례와 셈, 모르는 화의 본 사실을 지우지 않는 것을 본다.
// 오리진 성과보고의 권한 확인 셋은 5화와 같은 통로라 ep45 시험의 「겹친 부름」, 「강제 중단」, 「시간 한도」가 보고, 여기서는 6화에서 다른 자리(방 줄을 먼저 요구하는 마침)만 다시 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {불변식어김,진도칸읽기,방장면줄} from '../../drama/s1/진도기록.mjs';
import {모범대사만들기,육화방} from '../../drama/s1/화면조각/본보기기록.mjs';
import {CALL_CELLS} from '../../../tools/lib/드라마판정.mjs';
import {ROOM5,ROOM6,roomModel} from '../season1-host.mjs';
import {accountServer,openWindow,seed,split,settled,follow} from './season1-fixture.mjs';

const EP5='s1e05',EP6='s1e06',DONE6=['world_ep6_done'];
const IS=(state,scene=null,reason=null)=>({state,scene,reason});
// 5화를 마친 학생. 1급, 2급, 3급 응시 기록은 없고, 첫 오디션의 꿈으로 합격한 아이돌 문이다.
const NO_JOIN={ep1DoneAt:2000,team:'noctin',addr:'선배',firstAudition:{dream:'idol',at:3500},runsOver:[2900],
 epOpen:{s1e02:3000,s1e03:5000,s1e04:7000,s1e05:9000},epDone:{s1e02:4000,s1e03:6000,s1e04:8000}};
const lines=(room,at,cell)=>방장면줄(room).줄들.map(line=>({쪽:'일상',id:line.id,때:at,값:line.누가==='학생'?roomModel(room.줄.find(row=>row.id===line.id),cell):null}));
const EP5_DONE={...NO_JOIN,epDone:{...NO_JOIN.epDone,s1e05:9900},auditionDoor:'idol',door:'idol',memberColor:'coral',roomInvite:9500,roomScenes:{'s1e05.room':9600},room:lines(ROOM5,9600,{door:'idol',addr:'선배'})};
async function account(t,over={},season=EP5_DONE,options={}){
 const server=seed(accountServer(),over,season),win=await openWindow({server,...options});t.after(()=>win.close());
 return Object.assign(win,{saved:()=>server.record('acc-a'),now:()=>진도칸읽기(win.progress.arrival())});
}
async function upTo(win,scene){
 const story=win.season.story(EP6),opened=await story.open();assert.equal(opened.ok,true,JSON.stringify(opened));
 for(let at=opened.run.scene;at<scene;at++){if(at===4)assert.deepEqual(await story.roomDone(),{ok:true});assert.deepEqual(await story.sceneEnd({scene:at}),{ok:true});}
 return {...story,opened};
}

test('본보기 칸: 5화를 마친 기록이 진도 기록의 불변식을 지킨다',async t=>{
 const win=await account(t);assert.deepEqual(불변식어김(win.progress.arrival()),[]);assert.deepEqual([win.now().door,win.now().room.length>0],['idol',true]);
});

test('통로의 모양: 6화에는 방을 적는 문과 고친 대사를 적는 문이 있고, 합격과 초대와 멤버 색 문은 없다',async t=>{
 const win=await account(t),six=win.season.story(EP6);
 assert.deepEqual(Object.keys(six).sort(),['ep','finish','open','ownLine','road','roomDone','sceneEnd','version']);assert.ok(Object.isFrozen(six));
 assert.throws(()=>win.season.story('s1e09'),TypeError);
});

test('6화 방 표는 대본(ep06 촬영일 6)과 방 줄의 차례, 꼴, id가 같고, 학생 줄 둘의 모범 대사는 여덟 칸 모두 판정기의 칸 펼치기와 같다',()=>{
 const kinds=day=>방장면줄(day).줄들.map(line=>[line.id,line.누가??line.글]);
 assert.deepEqual(kinds(ROOM6),kinds(육화방));
 const students=육화방.줄.filter(line=>line?.누가==='학생');assert.equal(students.length,2);
 for(const cell of CALL_CELLS){
  const model=모범대사만들기({team:cell.team,addr:cell.addr,door:cell.door});
  for(const line of students){
   const mine=ROOM6.줄.find(row=>row.id===line.id);
   assert.equal(roomModel(mine,cell),model(line),`${line.id} ${cell.door}.${cell.addr}.${cell.team}`);assert.ok(!roomModel(mine,cell).includes('{호칭}'));
  }
 }
});

test('열림 표: 6화 칸은 5화를 마치면 시작이고 오디션 기록을 보지 않는다. 여덟째 장면까지 이어 하고, 손님은 손님이라는 까닭으로 잠긴다',async t=>{
 const cell=async(season,options={})=>(await account(t,{},season)).season.cell({ep:EP6,...options});
 assert.deepEqual(await cell({...NO_JOIN,epOpen:{...NO_JOIN.epOpen}}),IS('locked'),'5화를 마치지 않음');
 assert.deepEqual(await cell(EP5_DONE),IS('start'));
 const run=day=>({...EP5_DONE,epOpen:{...EP5_DONE.epOpen,s1e06:10000},run:{ep:EP6,day,dream:'idol',again:false,at:10000}});
 assert.deepEqual(await cell(run(8)),IS('continue',8));assert.deepEqual(await cell(run(9)),IS('start'),'9번 장면은 없다');
 const guest=await openWindow({server:accountServer(),owner:'guest'});t.after(()=>guest.close());guest.season.ep1Done();assert.deepEqual(guest.season.cell({ep:EP6}),IS('locked',null,'손님'));
 const win=await account(t);win.on=ep=>ep!==EP6;assert.equal(win.season.cell({ep:EP6}),null);assert.deepEqual(win.season.cell({ep:EP5}),IS('done'));
});

test('6화 한 바퀴: 방을 지나야 마칠 수 있고, 방 줄에는 모범 대사가 남으며, 마침을 한 번만 세고 다시 해도 처음 때가 남는다',async t=>{
 for(const [door,team,addr,reply] of [['idol','noctin','선배','선배, 네, 먹었어요. 다 같이 먹고 왔어요.'],['actor','rivet','언니','언니, 네, 먹었어요. 다 같이 먹고 왔어요.']]){
  const season={...EP5_DONE,team,addr,door,auditionDoor:door,memberColor:door==='idol'?'coral':null,room:lines(ROOM5,9600,{door,addr})};
  const win=await account(t,{dream:door},season),early=win.season.story(EP6),opened=await early.open();
  assert.deepEqual([opened.run,opened.door,opened.ownLine],[{scene:1,dream:door,again:false},door,null],door);
  for(const scene of [1,2,3])assert.deepEqual(await early.sceneEnd({scene}),{ok:true});
  assert.deepEqual(await early.roomDone({model:{'s1e06-11':'받아 적은 답'}}),{ok:true});
  for(const scene of [4,5,6,7])assert.deepEqual(await early.sceneEnd({scene}),{ok:true});
  const done=await early.finish({t2:true,tr:true});assert.equal(done.result,'account',JSON.stringify(done));await win.port.flush();
  const all=win.now();assert.deepEqual(all.room.filter(line=>line.id==='s1e06-10'||line.id==='s1e06-11').map(line=>line.값),['지금 기숙사야. 방금 바다에서 돌아왔어.',reply],door);
  assert.ok(all.roomScenes['s1e06.room']<=all.epDone.s1e06&&all.epOpen.s1e06<=all.roomScenes['s1e06.room'],door);assert.deepEqual(불변식어김(win.progress.arrival()),[]);
  assert.deepEqual(win.sent,DONE6,door);const first=all.epDone.s1e06,saved=all.room.length;
  const again=await upTo(win,8);assert.equal(again.opened.run.again,true);assert.deepEqual(win.season.cell({ep:EP6,road:true}),{...IS('continue',8),again:true},'내 길은 다시 하는 중임을 안다');assert.equal((await again.finish()).result,'account');
  assert.deepEqual([win.now().epDone.s1e06,win.now().room.length,win.sent],[first,saved,DONE6],`${door}: 다시 해도 그대로다`);
 }
});

test('방 저장이 막힌 채 마쳐도: 마침을 적을 때 방 줄을 함께 적어 6화를 마친 사실이 사라지지 않는다',async t=>{
 const win=await account(t),story=win.season.story(EP6);assert.equal((await story.open()).ok,true);
 // 재생기는 방 문의 거절을 이야기로 막지 않는다. 방 문을 한 번도 부르지 않은 꼴이 가장 나쁜 경우다
 for(const scene of [1,2,3,4,5,6,7])assert.deepEqual(await story.sceneEnd({scene}),{ok:true});
 assert.equal((await story.finish()).result,'account');
 const now=win.now();assert.ok(now.epDone.s1e06>0);assert.equal(now.roomScenes['s1e06.room'],now.epDone.s1e06);assert.equal(now.room.filter(line=>line.id.startsWith('s1e06-')).length,7);assert.deepEqual(불변식어김(win.progress.arrival()),[]);assert.deepEqual(win.sent,DONE6);
});

test('갈린 기록에서 고르기: 방을 지나고 마친 것이 고르지 않은 쪽에만 있어도, 어느 쪽을 고르든 방과 마침이 함께 남고 한 번 센다',async t=>{
 for(const pick of ['local','remote']){
  const win=await account(t),story=await upTo(win,8);await win.port.flush();await split(win);
  assert.deepEqual(await story.finish(),{result:'choose'},pick);
  assert.deepEqual(await win.choose(pick),{ok:true},pick);await win.port.flush();await settled();await win.season.recheck({ep:EP6});
  const now=win.now();assert.ok(now.epDone.s1e06>0&&now.roomScenes['s1e06.room']>0,pick);assert.deepEqual(불변식어김(win.progress.arrival()),[],pick);assert.deepEqual(win.sent,DONE6,pick);
 }
});

test('갈린 기록에서 고르기: 양쪽 기록에 방 줄이 하나도 없어도, 이 기기에만 남은 마침을 적을 때 방의 줄과 때를 함께 채우고 한 번 센다',async t=>{
 for(const pick of ['local','remote']){
  const win=await account(t),story=win.season.story(EP6);assert.equal((await story.open()).ok,true);
  for(const scene of [1,2,3,4,5,6,7])assert.deepEqual(await story.sceneEnd({scene}),{ok:true});   // 방 문을 한 번도 부르지 않았다
  await win.port.flush();assert.equal(win.saved().season1.room.some(line=>line.id.startsWith('s1e06-')),false);await split(win);
  assert.equal(win.saved().season1.room.some(line=>line.id.startsWith('s1e06-')),false,'계정에도 없다');
  assert.deepEqual(await story.finish(),{result:'choose'},pick);assert.deepEqual(await win.choose(pick),{ok:true},pick);await win.port.flush();await settled();await win.season.recheck({ep:EP6});
  const saved=win.saved().season1;assert.ok(saved.epDone.s1e06>0,pick);assert.equal(saved.roomScenes['s1e06.room'],saved.epDone.s1e06,pick);assert.equal(saved.room.filter(line=>line.id.startsWith('s1e06-')).length,7,pick);
  assert.deepEqual(불변식어김(win.progress.arrival()),[],pick);assert.deepEqual(win.sent,DONE6,pick);
 }
});

test('갈린 기록에서 고르기: 방만 지나고 아직 마치지 않은 기록이 다른 기기에 있으면, 이 기기를 골라도 방의 줄과 때가 남는다',async t=>{
 const room=at=>lines(ROOM6,at,{door:'idol',addr:'선배'}).map(line=>({...line,쪽:'합류'}));
 for(const [pick,ended] of [['local',null],['remote',null],['local',10300]]){
  const win=await account(t),story=await upTo(win,3);await win.port.flush();
  const at=win.saved().season1.run.at,night=at+200,end=ended===null?null:at+ended;
  // 다른 기기는 같은 판을 이어 방을 마치고 다섯째 장면까지 갔다(셋째 줄은 화까지 마쳤다). 이 기기는 방을 지나기 전이다
  await split(win,now=>({...now,season1:{...now.season1,roomScenes:{...now.season1.roomScenes,'s1e06.room':night},room:[...now.season1.room,...room(night)],run:{...now.season1.run,day:5},
   ...(end===null?{}:{epDone:{...now.season1.epDone,s1e06:end}})}}));
  assert.deepEqual(await win.choose(pick),{ok:true},pick);await win.port.flush();await settled();await win.season.recheck({ep:EP6});
  const now=win.now(),mine=now.room.filter(line=>line.id.startsWith('s1e06-')),label=`${pick} ${ended}`;
  assert.equal(now.roomScenes['s1e06.room'],night,label);assert.deepEqual(mine,room(night),label);assert.equal(now.epDone.s1e06??null,end,label);
  assert.deepEqual(불변식어김(win.progress.arrival()),[],label);assert.equal(win.saved().season1.roomScenes['s1e06.room'],night,label);
 }
});

test('시간 한도: 서버 답이 오기 직전에 8초가 지나면 이 기기에 저장함이고, 답이 온 다음 기회에 6화를 한 번 센다',async t=>{
 const win=await account(t),story=await upTo(win,8);await win.port.flush();
 const go=win.server.hold(),ending=follow(story.finish());await settled();assert.equal(ending.done,false);win.late();await ending.end;
 assert.deepEqual(ending.value,{result:'device'});assert.deepEqual(win.sent,[]);go();await settled();await win.port.flush();await win.season.settle();
 assert.ok(win.saved().season1.epDone.s1e06>0);assert.deepEqual(win.sent,DONE6);
});

test('고친 대사 문: 5화와 6화에서 줄 id 하나를 적고, 열 때 그 값을 돌려준다. 셋이 아닌 값과 열지 않은 판은 거절하고, 다시 고르면 바뀐다',async t=>{
 const win=await account(t),story=win.season.story(EP6);
 assert.deepEqual(await story.ownLine('s1e05-a3'),{ok:false,reason:'저장못함'},'열지 않은 판');
 await story.open();assert.deepEqual(await story.ownLine('s1e05-a3-c2'),{ok:true});assert.equal(win.now().ownLine,'s1e05-a3-c2');
 for(const bad of ['s1e06-a2','내가 쓴 대사',null,undefined])assert.equal((await story.ownLine(bad)).ok,false,String(bad));
 assert.equal(win.now().ownLine,'s1e05-a3-c2');await win.port.flush();assert.equal(win.saved().season1.ownLine,'s1e05-a3-c2','서버에도 줄 id 하나로 남는다');
 assert.equal((await win.season.story(EP6).open()).ownLine,'s1e05-a3-c2');
 const five=win.season.story(EP5);assert.equal((await five.open()).ownLine,'s1e05-a3-c2');assert.deepEqual(await five.ownLine('s1e05-a3-c3'),{ok:true});assert.equal(win.now().ownLine,'s1e05-a3-c3');
 assert.equal('ownLine' in await win.season.story('s1e04').open(),false,'4화에는 없다');
});

test('6화부터의 본 사실은 5화까지만 아는 옛 창이 다시 쓰지 않는 칸에 있고, 더 새 판이 적은 것(이 판이 모르는 화의 때)도 지우지 않는다',async t=>{
 const old='synk.world.season1.seen.v1:acc-a',more='synk.world.season1.seen.more.v1:acc-a',win=await account(t);await win.season.settle();
 const read=key=>JSON.parse(win.storage.getItem(key)||'{"version":1,"opened":{},"done":{}}');
 const had=read(more);win.storage.setItem(more,JSON.stringify({...had,opened:{...had.opened,s1e09:12000},done:{...had.done,s1e09:13000}}));
 const story=await upTo(win,8);await story.finish();await win.port.flush();await win.season.recheck({ep:EP6});
 const after=read(more);assert.deepEqual([after.opened.s1e09,after.done.s1e09],[12000,13000]);assert.ok(after.done.s1e06>0,'6화의 때는 새로 적는다');
 assert.deepEqual([Object.keys(read(old).done).sort(),'s1e06' in read(old).opened],[['s1e03','s1e04','s1e05'],false],'옛 칸의 꼴은 그대로다');
 // 옛 창이 제 화만 담아 앞 칸을 통째로 다시 쓴다
 const five=read(old);win.storage.setItem(old,JSON.stringify({version:1,opened:{...five.opened,s1e05:five.opened.s1e05-1},done:five.done,join:five.join}));
 assert.deepEqual(read(more),after,'6화의 본 사실은 남는다');
});
test('방을 지난 뒤 화를 마치기 전에, 6화를 모르는 옛 창이 방 없는 기록으로 계정을 덮어도 이 기기로 돌아오면 같은 때와 같은 줄로 되살린다',async t=>{
 const win=await account(t),story=await upTo(win,3);await win.port.flush();const before=win.saved().season1;
 await upTo(win,5);await win.port.flush();await win.season.recheck({ep:EP6});
 const had=win.saved().season1,night=had.roomScenes['s1e06.room'];assert.ok(night>0);assert.equal(had.epDone.s1e06??null,null);assert.equal(story.opened.ok,true);
 assert.equal(JSON.parse(win.storage.getItem('synk.world.season1.seen.more.v1:acc-a')).nights.s1e06,night);
 win.server.put('acc-a',now=>({...now,season1:{...now.season1,roomScenes:before.roomScenes,room:before.room}}));
 const next=await openWindow({server:win.server,storage:win.storage});t.after(()=>next.close());await next.season.settle();await next.port.flush();
 const back=win.saved().season1;assert.equal(back.roomScenes['s1e06.room'],night);assert.deepEqual(back.room.filter(line=>line.id.startsWith('s1e06-')),had.room.filter(line=>line.id.startsWith('s1e06-')));
 assert.equal(back.epDone.s1e06??null,null,'마침을 지어 적지 않는다');assert.deepEqual(next.sent.filter(name=>name==='world_ep6_done'),[]);
 // 5화의 방이 없는 기록에는 차례가 맞지 않으므로 적으려 하지 않고, 다른 쓰기도 막지 않는다
 assert.deepEqual(불변식어김(next.progress.arrival()),[]);
});

test('계정의 자리에 5화 다시 하기가 있고 이 기기의 두 칸에 6화 이어 하기와 그 5화의 더 나아간 장면이 있으면, 마치지 않은 6화가 남는다',async t=>{
 const storageKey=at=>`synk.world.season1.kept.v2:acc-a:${at}`,base={ep1:null,made:null,opened:{},done:{},first:null,over:[],dropped:[],application:null};
 const again={ep:EP5,day:2,dream:'idol',at:10500,again:true},six={ep:EP6,day:4,dream:'idol',at:10200,again:false};
 for(const order of [['a','b'],['b','a']]){
  const win=await account(t,{},{...EP5_DONE,epOpen:{...EP5_DONE.epOpen,s1e06:10200},run:again});
  win.storage.setItem(storageKey(order[0]),JSON.stringify({...base,version:5,run:six}));win.storage.setItem(storageKey(order[1]),JSON.stringify({...base,version:5,run:{...again,day:3}}));
  const next=await openWindow({server:win.server,storage:win.storage});t.after(()=>next.close());await next.season.settle();await next.port.flush();
  assert.deepEqual(next.season.cell({ep:EP6}),IS('continue',4),order.join());assert.equal(win.saved().season1.run.at,six.at,order.join());
 }
});
