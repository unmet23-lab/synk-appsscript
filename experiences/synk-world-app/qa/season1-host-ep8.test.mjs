// SYNK LEVEL 8화의 저장 통로(장 261220-LIFE-seoul-drama-ep6-8-play 「누가 언제 여나」, 「통로와 저장」).
// 7화까지는 season1-host-ep45, -ep6, -ep7 시험이 그대로 본다. 여기는 8화를 7화 마침 하나로 열기, 문의 모양, 여는 답의 멤버 색, 마침과 셈, 고친 대사 칸,
// 엄마에게 하는 말과 방 글이 기록에 남지 않는 것, 마친 뒤 내 길 이름이 「내 일정」인 것, 7화까지만 아는 옛 창이 이 화의 본 사실을 지우지 않는 것을 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {불변식어김,진도칸읽기,방장면줄,내길이름} from '../../drama/s1/진도기록.mjs';
import {ROOM5,ROOM6,roomModel} from '../season1-host.mjs';
import {accountServer,openWindow,seed,settled,follow} from './season1-fixture.mjs';

const EP7='s1e07',EP8='s1e08',DONE8=['world_ep8_done'];
const IS=(state,scene=null,reason=null)=>({state,scene,reason});
const lines=(room,at,cell)=>방장면줄(room).줄들.map(line=>({쪽:'일상',id:line.id,때:at,값:line.누가==='학생'?roomModel(room.줄.find(row=>row.id===line.id),cell):null}));
// 7화를 마친 학생. 급 시험 기록과 촬영 전 마침(preShoot)은 없다
const CELL={door:'actor',addr:'선배'},SEVEN={ep1DoneAt:2000,team:'noctin',addr:'선배',firstAudition:{dream:'actor',at:3500},runsOver:[2900],auditionDoor:'actor',door:'actor',roomInvite:9500,
 epOpen:{s1e02:3000,s1e03:5000,s1e04:7000,s1e05:9000,s1e06:10000,s1e07:12000},epDone:{s1e02:4000,s1e03:6000,s1e04:8000,s1e05:9900,s1e06:11000,s1e07:13000},
 roomScenes:{'s1e05.room':9600,'s1e06.room':10600},room:[...lines(ROOM5,9600,CELL),...lines(ROOM6,10600,CELL)]};
async function account(t,season=SEVEN,options={}){
 const server=seed(accountServer(),{},season),win=await openWindow({server,...options});t.after(()=>win.close());
 return Object.assign(win,{saved:()=>server.record('acc-a'),now:()=>진도칸읽기(win.progress.arrival())});
}
async function upTo(win,scene){
 const story=win.season.story(EP8),opened=await story.open();assert.equal(opened.ok,true,JSON.stringify(opened));
 for(let at=opened.run.scene;at<scene;at++)assert.deepEqual(await story.sceneEnd({scene:at}),{ok:true});
 return {...story,opened};
}

test('본보기 칸: 7화를 마친 기록이 진도 기록의 불변식을 지킨다',async t=>{
 const win=await account(t);assert.deepEqual(불변식어김(win.progress.arrival()),[]);assert.deepEqual([win.now().door,win.now().room.length>0],['actor',true]);
});
test('돌아갈 길의 이름: 8화를 마친 기록에만 「내 일정」을 싣는다',async t=>{
 const fresh=await (await account(t)).season.story(EP8).open();assert.equal(Object.hasOwn(fresh,'road'),false);
 const win=await account(t,{...SEVEN,epOpen:{...SEVEN.epOpen,s1e08:14000},epDone:{...SEVEN.epDone,s1e08:15000}});
 for(const ep of [EP8,EP7])assert.equal((await win.season.story(ep).open()).road,'내 일정',ep);
});
test('통로의 모양: 고친 대사를 적는 문만 더 있고, 방과 합격과 초대와 멤버 색을 적는 문은 없다',async t=>{
 const win=await account(t),seven=win.season.story(EP8);assert.deepEqual(Object.keys(seven).sort(),['ep','finish','open','ownLine','road','sceneEnd','version']);assert.ok(Object.isFrozen(seven));
});
test('열림 표: 8화 칸은 7화 마침 하나로 시작이다. 급 시험과 촬영 전 마침을 보지 않는다. 아홉째 장면까지 이어 하고, 손님은 손님이라는 까닭으로 잠긴다',async t=>{
 const cell=async season=>(await account(t,season)).season.cell({ep:EP8}),{s1e07,...before}=SEVEN.epDone;
 assert.deepEqual(await cell({...SEVEN,epDone:before}),IS('locked'),'7화를 마치지 않음');assert.deepEqual(await cell(SEVEN),IS('start'));assert.deepEqual(await cell({...SEVEN,preShoot:14000}),IS('start'));
 const run=day=>({...SEVEN,epOpen:{...SEVEN.epOpen,s1e08:14000},run:{ep:EP8,day,dream:'actor',again:false,at:14000}});
 assert.deepEqual(await cell(run(9)),IS('continue',9));assert.deepEqual(await cell(run(10)),IS('start'),'10번 장면은 없다');
 const guest=await openWindow({server:accountServer(),owner:'guest'});t.after(()=>guest.close());guest.season.ep1Done();assert.deepEqual(guest.season.cell({ep:EP8}),IS('locked',null,'손님'));
 const win=await account(t);win.on=ep=>ep!==EP8;assert.equal(win.season.cell({ep:EP8}),null);assert.deepEqual(win.season.cell({ep:EP7}),IS('done'));
});
test('8화 한 바퀴: 방 줄을 요구하지 않고 마치며, 엄마에게 하는 말과 방 글은 기록에 남지 않는다. 마친 뒤 내 길 이름은 「내 일정」이다. 마침을 한 번만 세고 다시 해도 처음 때가 남는다',async t=>{
 const win=await account(t),asked=[],SAID='시험용 가족 이야기 8842';win.server.gate=async call=>{asked.push(JSON.stringify(call.body??null));};
 const story=win.season.story(EP8),opened=await story.open();assert.equal(opened.run.dream,'actor');
 for(let scene=opened.run.scene;scene<9;scene++)assert.deepEqual(await story.sceneEnd({scene,said:SAID,family:SAID,country:SAID,answer:{'s1e08-to-mom':SAID}}),{ok:true});
 assert.deepEqual(await story.finish({t2:true,tr:true,said:SAID,family:SAID,country:SAID}),{result:'account'});assert.deepEqual(win.sent,DONE8);
 assert.ok(asked.length>0);for(const body of [...asked,JSON.stringify(win.saved()),JSON.stringify(win.sent),...[...win.storage.map.values()]])assert.ok(!/시험용 가족|이야기 8842/u.test(body),'넘겨받은 말은 요청에도, 계정에도, 이 기기에도, 셈에도 없다');
 const saved=win.saved().season1,first=saved.epDone.s1e08;assert.ok(first>0);assert.deepEqual(win.season.cell({ep:EP8}),IS('done'));assert.equal(내길이름(win.progress.arrival()),'내 일정');
 assert.deepEqual(saved.room.map(line=>line.id),SEVEN.room.map(line=>line.id),'방 줄은 6화까지의 것 그대로다');assert.deepEqual(Object.keys(saved.roomScenes).sort(),['s1e05.room','s1e06.room']);
 assert.doesNotMatch(JSON.stringify(saved),/s1e08-(?:text|to-mom|once)|잘 먹었어요|밥 먹었어/,'엄마에게 하는 말과 방 글은 어디에도 적지 않는다');
 assert.deepEqual(불변식어김(win.progress.arrival()),[]);
 const again=await upTo(win,9);assert.equal(again.opened.run.again,true);assert.deepEqual(win.season.cell({ep:EP8,road:true}),{...IS('continue',9),again:true},'내 길은 다시 하는 중임을 안다');assert.deepEqual(await again.finish(),{result:'account'});assert.deepEqual(win.sent,DONE8);assert.equal(win.saved().season1.epDone.s1e08,first);
});
test('시간 한도: 서버 답이 오기 직전에 8초가 지나면 이 기기에 저장함이고, 답이 온 다음 기회에 8화를 한 번 센다',async t=>{
 const win=await account(t),story=await upTo(win,9);await win.port.flush();
 const go=win.server.hold(),ending=follow(story.finish());await settled();assert.equal(ending.done,false);win.late();await ending.end;
 assert.deepEqual(ending.value,{result:'device'});assert.deepEqual(win.sent,[]);go();await settled();await win.port.flush();await win.season.settle();
 assert.ok(win.saved().season1.epDone.s1e08>0);assert.deepEqual(win.sent,DONE8);
});
test('여는 답의 멤버 색: 8화만 5화에서 고른 색을 함께 돌려준다(끝의 응원봉 색). 고른 적이 없으면 null이고, 7화의 답에는 없다',async t=>{
 // 색은 아이돌 문에서만 고른다(진도기록.mjs). 배우 문의 기록에는 색이 없다
 const cell={door:'idol',addr:'선배'},IDOL={...SEVEN,firstAudition:{dream:'idol',at:3500},auditionDoor:'idol',door:'idol',memberColor:'coral',room:[...lines(ROOM5,9600,cell),...lines(ROOM6,10600,cell)]};
 const win=await account(t,IDOL);assert.deepEqual(불변식어김(win.progress.arrival()),[]);const opened=await win.season.story(EP8).open();assert.deepEqual([opened.door,opened.memberColor],['idol','coral']);assert.equal(Object.hasOwn(await win.season.story(EP7).open(),'memberColor'),false);
 const {memberColor,...plain}=IDOL;for(const season of [plain,SEVEN])assert.equal((await (await account(t,season)).season.story(EP8).open()).memberColor,null);
});
test('고친 대사 문: 앞 화에서 고른 줄을 열 때 돌려주고, 없으면 8화에서 물어 적는다. 셋이 아닌 값은 거절한다',async t=>{
 const win=await account(t,{...SEVEN,ownLine:'s1e05-a3-c3'});assert.equal((await win.season.story(EP8).open()).ownLine,'s1e05-a3-c3');
 const none=await account(t),story=none.season.story(EP8);assert.equal((await story.open()).ownLine??null,null);assert.deepEqual(await story.ownLine('s1e05-a3'),{ok:true});assert.equal((await story.ownLine('s1e08-2')).ok,false);assert.equal(none.now().ownLine,'s1e05-a3');
});
test('기기 칸: 8화까지 아는 7판으로 적고, 7화까지만 아는 6판 칸도 읽는다',async t=>{
 const storageKey=at=>`synk.world.season1.kept.v2:acc-a:${at}`,win=await account(t);
 const entry={version:6,ep1:2000,made:null,opened:{s1e02:3000,s1e03:5000,s1e04:7000,s1e05:9000,s1e06:10000,s1e07:12000},done:{s1e02:4000,s1e03:6000,s1e04:8000,s1e05:9900,s1e06:11000,s1e07:13000},first:{dream:'actor',at:3500},run:null,over:[],dropped:[],application:null};
 win.storage.setItem(storageKey('closed'),JSON.stringify(entry));
 const next=await openWindow({server:win.server,storage:win.storage});t.after(()=>next.close());await next.season.settle();
 assert.equal(next.storage.getItem(storageKey('closed')),null,'읽어서 적을 것이 없으면 칸을 치운다');assert.deepEqual(next.season.cell({ep:EP8}),IS('start'));
});
test('기기 칸: 6판에만 남은 7화 마침을 계정에 적어 8화가 열리고, 7판에만 남은 8화 마침도 계정에 적는다',async t=>{
 const storageKey=at=>`synk.world.season1.kept.v2:acc-a:${at}`,base={ep1:null,made:null,first:null,run:null,over:[],dropped:[],application:null};
 const {epDone,...rest}=SEVEN,five=Object.fromEntries(Object.entries(epDone).filter(([ep])=>ep!=='s1e07')),win=await account(t,{...rest,epDone:five});
 assert.deepEqual(win.season.cell({ep:EP8}),IS('locked'));
 win.storage.setItem(storageKey('old'),JSON.stringify({...base,version:6,opened:{},done:{s1e07:epDone.s1e07}}));
 const next=await openWindow({server:win.server,storage:win.storage});t.after(()=>next.close());await next.season.settle();await next.port.flush();
 assert.equal(win.saved().season1.epDone.s1e07,epDone.s1e07);assert.deepEqual(next.season.cell({ep:EP8}),IS('start'));
 const at=epDone.s1e07+5000;next.storage.setItem(storageKey('new'),JSON.stringify({...base,version:7,opened:{s1e08:at-1000},done:{s1e08:at}}));
 const last=await openWindow({server:win.server,storage:win.storage});t.after(()=>last.close());await last.season.settle();await last.port.flush();
 assert.equal(win.saved().season1.epDone.s1e08,at);assert.deepEqual(last.season.cell({ep:EP8}),IS('done'));
});
test('기기 칸 둘에 7화 다시 하기와 8화 이어 하기가 따로 남았으면, 계정에 있는 8화 판의 더 나아간 장면이 남는다',async t=>{
 const storageKey=at=>`synk.world.season1.kept.v2:acc-a:${at}`,win=await account(t);await upTo(win,2);await win.port.flush();
 const seat=win.saved().season1.run;assert.deepEqual([seat.ep,seat.day],['s1e08',2]);
 const base={ep1:null,made:null,opened:{},done:{},first:null,over:[],dropped:[],application:null};
 for(const order of [['a','b'],['b','a']]){
  const storage=win.storage;storage.setItem(storageKey(order[0]),JSON.stringify({...base,version:6,run:{...seat,ep:'s1e07',day:2,at:seat.at-500}}));storage.setItem(storageKey(order[1]),JSON.stringify({...base,version:7,run:{...seat,day:order[0]==='a'?4:5}}));
  const next=await openWindow({server:win.server,storage});t.after(()=>next.close());await next.season.settle();await next.port.flush();
  assert.deepEqual(next.season.cell({ep:EP8}),IS('continue',order[0]==='a'?4:5),order.join());assert.equal(win.saved().season1.run.at,seat.at);
 }
 // 마친 7화를 8화보다 나중에 다시 시작했어도, 마치지 않은 8화의 자리가 남는다. 두 칸을 읽는 차례를 바꿔도 같다
 for(const [order,day] of [[['c','d'],6],[['d','c'],7]]){
  const storage=win.storage;storage.setItem(storageKey(order[0]),JSON.stringify({...base,version:6,run:{...seat,ep:'s1e07',day:3,again:true,at:seat.at+500}}));storage.setItem(storageKey(order[1]),JSON.stringify({...base,version:7,run:{...seat,day}}));
  const next=await openWindow({server:win.server,storage});t.after(()=>next.close());await next.season.settle();await next.port.flush();
  assert.deepEqual(next.season.cell({ep:EP8}),IS('continue',day),order.join());assert.deepEqual([win.saved().season1.run.ep,win.saved().season1.run.at],['s1e08',seat.at]);
 }
});
