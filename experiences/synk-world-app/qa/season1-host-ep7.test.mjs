// SYNK LEVEL 7화의 저장 통로(장 261220-LIFE-seoul-drama-ep6-8-play 「누가 언제 여나」, 「통로와 저장」).
// 5화까지는 season1-host-ep45.test.mjs, 6화는 season1-host-ep6.test.mjs가 그대로 본다. 여기는 7화를 6화 마침 하나로 열기, 문의 모양, 마침과 셈, 고친 대사 칸,
// 우리 방에 오간 글과 엄마에게 쓴 문자가 기록에 남지 않는 것, 6화까지만 아는 옛 창이 이 화의 본 사실을 지우지 않는 것을 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {불변식어김,진도칸읽기,방장면줄} from '../../drama/s1/진도기록.mjs';
import {ROOM5,ROOM6,roomModel} from '../season1-host.mjs';
import {accountServer,openWindow,seed,settled,follow} from './season1-fixture.mjs';

const EP6='s1e06',EP7='s1e07',DONE7=['world_ep7_done'];
const IS=(state,scene=null,reason=null)=>({state,scene,reason});
const lines=(room,at,cell)=>방장면줄(room).줄들.map(line=>({쪽:'일상',id:line.id,때:at,값:line.누가==='학생'?roomModel(room.줄.find(row=>row.id===line.id),cell):null}));
// 6화를 마친 학생. 급 시험 기록과 촬영 전 마침(preShoot)은 없다
const CELL={door:'actor',addr:'선배'},SIX={ep1DoneAt:2000,team:'noctin',addr:'선배',firstAudition:{dream:'actor',at:3500},runsOver:[2900],auditionDoor:'actor',door:'actor',roomInvite:9500,
 epOpen:{s1e02:3000,s1e03:5000,s1e04:7000,s1e05:9000,s1e06:10000},epDone:{s1e02:4000,s1e03:6000,s1e04:8000,s1e05:9900,s1e06:11000},
 roomScenes:{'s1e05.room':9600,'s1e06.room':10600},room:[...lines(ROOM5,9600,CELL),...lines(ROOM6,10600,CELL)]};
async function account(t,season=SIX,options={}){
 const server=seed(accountServer(),{},season),win=await openWindow({server,...options});t.after(()=>win.close());
 return Object.assign(win,{saved:()=>server.record('acc-a'),now:()=>진도칸읽기(win.progress.arrival())});
}
async function upTo(win,scene){
 const story=win.season.story(EP7),opened=await story.open();assert.equal(opened.ok,true,JSON.stringify(opened));
 for(let at=opened.run.scene;at<scene;at++)assert.deepEqual(await story.sceneEnd({scene:at}),{ok:true});
 return {...story,opened};
}

test('본보기 칸: 6화를 마친 기록이 진도 기록의 불변식을 지킨다',async t=>{
 const win=await account(t);assert.deepEqual(불변식어김(win.progress.arrival()),[]);assert.deepEqual([win.now().door,win.now().room.length>0],['actor',true]);
});
test('통로의 모양: 고친 대사를 적는 문만 더 있고, 방과 합격과 초대와 멤버 색을 적는 문은 없다',async t=>{
 const win=await account(t),seven=win.season.story(EP7);assert.deepEqual(Object.keys(seven).sort(),['ep','finish','open','ownLine','road','sceneEnd','version']);assert.ok(Object.isFrozen(seven));
});
test('열림 표: 7화 칸은 6화 마침 하나로 시작이다. 급 시험과 촬영 전 마침을 보지 않는다. 여덟째 장면까지 이어 하고, 손님은 손님이라는 까닭으로 잠긴다',async t=>{
 const cell=async season=>(await account(t,season)).season.cell({ep:EP7}),{s1e06,...before}=SIX.epDone;
 assert.deepEqual(await cell({...SIX,epDone:before}),IS('locked'),'6화를 마치지 않음');assert.deepEqual(await cell(SIX),IS('start'));assert.deepEqual(await cell({...SIX,preShoot:12000}),IS('start'));
 const run=day=>({...SIX,epOpen:{...SIX.epOpen,s1e07:12000},run:{ep:EP7,day,dream:'actor',again:false,at:12000}});
 assert.deepEqual(await cell(run(8)),IS('continue',8));assert.deepEqual(await cell(run(9)),IS('start'),'9번 장면은 없다');
 const guest=await openWindow({server:accountServer(),owner:'guest'});t.after(()=>guest.close());guest.season.ep1Done();assert.deepEqual(guest.season.cell({ep:EP7}),IS('locked',null,'손님'));
 const win=await account(t);win.on=ep=>ep!==EP7;assert.equal(win.season.cell({ep:EP7}),null);assert.deepEqual(win.season.cell({ep:EP6}),IS('done'));
});
test('7화 한 바퀴: 방 줄을 요구하지 않고 마치며, 오간 글과 엄마에게 쓴 문자는 기록에 남지 않는다. 마침을 한 번만 세고 다시 해도 처음 때가 남는다',async t=>{
 const win=await account(t),asked=[],SAID='시험용 엄마 문자 칠칠삼일';win.server.gate=async call=>{asked.push(JSON.stringify(call.body??null));};
 const story=win.season.story(EP7),opened=await story.open();assert.equal(opened.run.dream,'actor');
 for(let scene=opened.run.scene;scene<8;scene++)assert.deepEqual(await story.sceneEnd({scene,said:SAID,text:SAID,answer:{'s1e07-text-mom':SAID}}),{ok:true});
 assert.deepEqual(await story.finish({t2:true,tr:true,said:SAID,text:SAID}),{result:'account'});assert.deepEqual(win.sent,DONE7);
 assert.ok(asked.length>0);for(const body of [...asked,JSON.stringify(win.saved()),JSON.stringify(win.sent),...[...win.storage.map.values()]])assert.ok(!body.includes('칠칠삼일'),'넘겨받은 말은 요청에도, 계정에도, 이 기기에도, 셈에도 없다');
 const saved=win.saved().season1,first=saved.epDone.s1e07;assert.ok(first>0);assert.deepEqual(win.season.cell({ep:EP7}),IS('done'));
 assert.deepEqual(saved.room.map(line=>line.id),SIX.room.map(line=>line.id),'방 줄은 6화까지의 것 그대로다');assert.deepEqual(Object.keys(saved.roomScenes).sort(),['s1e05.room','s1e06.room']);
 assert.doesNotMatch(JSON.stringify(saved),/s1e07-(?:r\d|text)|합격자는 나야|밥 먹었어/,'보낸 글과 문자는 어디에도 적지 않는다');
 assert.deepEqual(불변식어김(win.progress.arrival()),[]);
 const again=await upTo(win,8);assert.equal(again.opened.run.again,true);assert.deepEqual(win.season.cell({ep:EP7,road:true}),{...IS('continue',8),again:true},'내 길은 다시 하는 중임을 안다');assert.deepEqual(await again.finish(),{result:'account'});assert.deepEqual(win.sent,DONE7);assert.equal(win.saved().season1.epDone.s1e07,first);
});
test('시간 한도: 서버 답이 오기 직전에 8초가 지나면 이 기기에 저장함이고, 답이 온 다음 기회에 7화를 한 번 센다',async t=>{
 const win=await account(t),story=await upTo(win,8);await win.port.flush();
 const go=win.server.hold(),ending=follow(story.finish());await settled();assert.equal(ending.done,false);win.late();await ending.end;
 assert.deepEqual(ending.value,{result:'device'});assert.deepEqual(win.sent,[]);go();await settled();await win.port.flush();await win.season.settle();
 assert.ok(win.saved().season1.epDone.s1e07>0);assert.deepEqual(win.sent,DONE7);
});
test('고친 대사 문: 앞 화에서 고른 줄을 열 때 돌려주고, 없으면 7화에서 물어 적는다. 셋이 아닌 값은 거절한다',async t=>{
 const win=await account(t,{...SIX,ownLine:'s1e05-a3-c3'});assert.equal((await win.season.story(EP7).open()).ownLine,'s1e05-a3-c3');
 const none=await account(t),story=none.season.story(EP7);assert.equal((await story.open()).ownLine??null,null);assert.deepEqual(await story.ownLine('s1e05-a3'),{ok:true});assert.equal((await story.ownLine('s1e07-2')).ok,false);assert.equal(none.now().ownLine,'s1e05-a3');
});
test('기기 칸: 7화까지 아는 6판으로 적고, 6화까지만 아는 5판 칸도 읽는다',async t=>{
 const storageKey=at=>`synk.world.season1.kept.v2:acc-a:${at}`,win=await account(t);
 const entry={version:5,ep1:2000,made:null,opened:{s1e02:3000,s1e03:5000,s1e04:7000,s1e05:9000,s1e06:10000},done:{s1e02:4000,s1e03:6000,s1e04:8000,s1e05:9900,s1e06:11000},first:{dream:'actor',at:3500},run:null,over:[],dropped:[],application:null};
 win.storage.setItem(storageKey('closed'),JSON.stringify(entry));
 const next=await openWindow({server:win.server,storage:win.storage});t.after(()=>next.close());await next.season.settle();
 assert.equal(next.storage.getItem(storageKey('closed')),null,'읽어서 적을 것이 없으면 칸을 치운다');assert.deepEqual(next.season.cell({ep:EP7}),IS('start'));
});
test('기기 칸: 5판에만 남은 6화 마침을 계정에 적어 7화가 열리고, 6판에만 남은 7화 마침도 계정에 적는다',async t=>{
 const storageKey=at=>`synk.world.season1.kept.v2:acc-a:${at}`,base={ep1:null,made:null,first:null,run:null,over:[],dropped:[],application:null};
 const {epDone,...rest}=SIX,five=Object.fromEntries(Object.entries(epDone).filter(([ep])=>ep!=='s1e06'));
 const revive=async season=>{
  const win=await account(t,season);assert.deepEqual(win.season.cell({ep:EP7}),IS('locked'));
  win.storage.setItem(storageKey('old'),JSON.stringify({...base,version:5,opened:{},done:{s1e06:epDone.s1e06}}));
  win.storage.setItem('synk.world.season1.mark.v1:acc-a:s1e06',JSON.stringify({at:[epDone.s1e06],state:'wait'}));   // 마칠 때 함께 남는 셈 표시
  const next=await openWindow({server:win.server,storage:win.storage});t.after(()=>next.close());await next.season.settle();await next.port.flush();
  const saved=win.saved().season1;assert.equal(saved.epDone.s1e06,epDone.s1e06);assert.deepEqual(next.season.cell({ep:EP7}),IS('start'));
  assert.equal(saved.room.filter(line=>line.id.startsWith('s1e06-')).length,7);assert.ok(saved.roomScenes['s1e06.room']>0&&saved.roomScenes['s1e06.room']<=saved.epDone.s1e06);assert.deepEqual(불변식어김(next.progress.arrival()),[]);
  return {win,next,sent:[...next.sent]};
 };
 const {win,next,sent}=await revive({...rest,epDone:five});
 // 계정에 6화 방 줄도 때도 없이 이 기기에 마침만 남은 꼴. 마침을 되살리며 방도 함께 채운다
 const bare=await revive({...rest,epDone:five,roomScenes:{'s1e05.room':9600},room:SIX.room.filter(line=>!line.id.startsWith('s1e06-'))});assert.deepEqual(bare.sent,sent);assert.deepEqual(sent,['world_ep6_done']);
 const at=epDone.s1e06+5000;next.storage.setItem(storageKey('new'),JSON.stringify({...base,version:6,opened:{s1e07:at-1000},done:{s1e07:at}}));
 const last=await openWindow({server:win.server,storage:win.storage});t.after(()=>last.close());await last.season.settle();await last.port.flush();
 assert.equal(win.saved().season1.epDone.s1e07,at);assert.deepEqual(last.season.cell({ep:EP7}),IS('done'));
});
test('기기 칸 둘에 6화 다시 하기와 7화 이어 하기가 따로 남았으면, 계정에 있는 7화 판의 더 나아간 장면이 남는다',async t=>{
 const storageKey=at=>`synk.world.season1.kept.v2:acc-a:${at}`,win=await account(t);await upTo(win,2);await win.port.flush();
 const seat=win.saved().season1.run;assert.deepEqual([seat.ep,seat.day],['s1e07',2]);
 const base={ep1:null,made:null,opened:{},done:{},first:null,over:[],dropped:[],application:null};
 for(const order of [['a','b'],['b','a']]){
  const storage=win.storage;storage.setItem(storageKey(order[0]),JSON.stringify({...base,version:5,run:{...seat,ep:'s1e06',day:2,at:seat.at-500}}));storage.setItem(storageKey(order[1]),JSON.stringify({...base,version:6,run:{...seat,day:order[0]==='a'?4:5}}));
  const next=await openWindow({server:win.server,storage});t.after(()=>next.close());await next.season.settle();await next.port.flush();
  assert.deepEqual(next.season.cell({ep:EP7}),IS('continue',order[0]==='a'?4:5),order.join());assert.equal(win.saved().season1.run.at,seat.at);
 }
 // 마친 6화를 7화보다 나중에 다시 시작했어도, 마치지 않은 7화의 자리가 남는다. 두 칸을 읽는 차례를 바꿔도 같다
 for(const [order,day] of [[['c','d'],6],[['d','c'],7]]){
  const storage=win.storage;storage.setItem(storageKey(order[0]),JSON.stringify({...base,version:5,run:{...seat,ep:'s1e06',day:3,again:true,at:seat.at+500}}));storage.setItem(storageKey(order[1]),JSON.stringify({...base,version:6,run:{...seat,day}}));
  const next=await openWindow({server:win.server,storage});t.after(()=>next.close());await next.season.settle();await next.port.flush();
  assert.deepEqual(next.season.cell({ep:EP7}),IS('continue',day),order.join());assert.deepEqual([win.saved().season1.run.ep,win.saved().season1.run.at],['s1e07',seat.at]);
 }
});
