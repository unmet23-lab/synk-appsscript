// 내 길의 8화 칸과 8화 안의 꿈 장면 둘(장 261220-LIFE-seoul-drama-ep6-8-play 「누가 언제 여나」). 4화부터의 칸이 함께 쓰는 값(고르기, 다시 불러오기, 저장된 내 길)은
// seoul-ep45-road.test.mjs가, 7화 칸은 seoul-ep7-road.test.mjs가 본다. 여기는 8화 칸의 열림, 인터뷰와 무대 인사가 잠기지 않는 때, 길의 끝(다음 무대 없음), 화를 마친 뒤 내 길로 돌아오는 것, 글 세 언어를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {sourceStatements} from '../../../tests/lib/source-statements.cjs';
import {L,TEXT_TABLES} from '../../seoul-arrival/strings.mjs';
import {내길이름} from '../../drama/s1/진도기록.mjs';
import {road,IS,WAIT,GUEST3,SEVEN,DINNER,MOVED,EIGHT,INTERVIEW,GREETING,NOW} from './seoul-road-fixture.mjs';

const DONE=IS('done'),NAMES8=['국제처','철거 유예','발표','출연자 입구와 인터뷰','한 번에','맨 앞 가운데 자리','무대 인사, 통역 없이','같이 먹자','한 번 더'];
const before=Object.fromEntries(['cell','cell3','cell4','cell5','cell6'].map(name=>[name,DONE]));
const after7=(cell8,options={})=>road({...before,cell7:DONE,cell8,...options});
const only=(f,i)=>f.spots.filter(spot=>spot.outerHTML.includes(NOW)).length===1&&f.spot(i).now;

test('길의 차례: 8화 다음이 인터뷰와 무대 인사이고 그것이 길의 끝이다',()=>{
 const f=road();assert.ok(f.ROAD[EIGHT].t.startsWith('8화 ')&&f.ROAD[INTERVIEW].dream===5&&f.ROAD[GREETING].dream===6&&f.ROAD[GREETING].exam===4);assert.equal(f.ROAD.length,GREETING+1);
 assert.deepEqual(f.LATER.map(e=>e.ep),['s1e04','s1e05','s1e06','s1e07','s1e08']);
});
test('8화 칸: 7화 마침 하나로 열린다. 손님과 7화가 열리지 않은 계정은 「곧 열려요」, 7화가 열린 계정은 「7화를 마치면 열려요」다',()=>{
 for(const [cell7,cell8,want] of [[GUEST3,GUEST3,'곧 열려요'],[IS('locked'),IS('locked'),'곧 열려요'],[IS('start'),IS('locked'),'7화를 마치면 열려요'],[IS('continue',8),IS('locked'),'7화를 마치면 열려요']]){
  const s=road({...before,cell7,cell8}).spot(EIGHT);assert.ok(s.text.endsWith(want)&&s.lock&&!s.now&&!s.html.includes('<button'),`${cell7.state} ${want}: ${s.text}`);
 }
 const f=after7(IS('start'));assert.ok(only(f,EIGHT)&&!f.spot(EIGHT).lock&&f.spot(EIGHT).text.endsWith('8화 시작'));assert.ok(f.spot(SEVEN).text.endsWith('7화 끝|다시 하기')&&!f.spot(DINNER).lock&&!f.spot(MOVED).lock);
 assert.ok(f.spot(INTERVIEW).lock&&f.spot(GREETING).lock,'8화의 꿈 장면은 아직 잠긴 채다');assert.deepEqual(f.foot(),['큰 startEp8 8화 시작','작은 goHome 학교로 가기','작은 startEp 1화 다시 하기']);
 f.$('#startEp8').click();f.$('#ep8Go').click();f.dot8.onclick();f.$('#ep7Go').click();assert.deepEqual(f.log,[...Array(3).fill(['8화',IS('start')]),['7화',DONE]]);
});
test('8화를 하던 중이면 멈춘 장면 이름이고, 인터뷰는 넷째 장면을, 무대 인사는 일곱째 장면을 지나면 잠기지 않는다',()=>{
 for(const [i,name] of NAMES8.entries()){
  const f=after7(IS('continue',i+1));assert.ok(only(f,EIGHT)&&f.spot(EIGHT).text.endsWith(`이어 하기|${name}`),name);assert.deepEqual([f.spot(INTERVIEW).lock,f.spot(GREETING).lock],[i+1<=4,i+1<=7],name);
  assert.deepEqual(f.foot().slice(0,2),['큰 startEp8 이어 하기',`8화 · ${name}`]);
 }
});
test('8화를 마쳤으면 길이 끝까지 열려 있다. 다시 하는 중에도 한 번 지난 꿈 장면은 잠기지 않는다',()=>{
 const f=after7(DONE);assert.ok(only(f,EIGHT)&&f.spot(EIGHT).text.endsWith('8화 끝|다시 하기')&&!f.spot(INTERVIEW).lock&&!f.spot(GREETING).lock);assert.ok(!f.spots.some(spot=>spot.outerHTML.includes('곧 열려요')),'9화를 기다린다는 말이 없다');
 const redo=after7(IS('continue',1),{best:{s1e08:{n:5,t2:false,tr:false}}});assert.ok(!redo.spot(INTERVIEW).lock&&!redo.spot(GREETING).lock);
 const other=after7({...IS('continue',1),again:true});assert.ok(!other.spot(INTERVIEW).lock&&!other.spot(GREETING).lock,'다른 기기에서 마치고 이 기기에서 다시 시작해도 같다');
});
test('8화를 모르는 옛 다리와 스위치가 닫힌 창: 7화를 마쳤으면 8화 칸은 「곧 열려요」뿐이고 꿈 장면은 말없이 잠긴 채다',()=>{
 for(const ep8 of [undefined,{cell:()=>null},{cell(){throw Error('읽지 못함');}}]){const f=after7(null,{host:{ep8}});assert.ok(f.spot(EIGHT).lock&&f.spot(EIGHT).text.endsWith('곧 열려요')&&!f.spot(EIGHT).html.includes('ep8')&&only(f,SEVEN));assert.ok(f.spot(INTERVIEW).lock&&f.spot(GREETING).lock);assert.ok(!f.spot(INTERVIEW).text.includes('곧 열려요'));}
});
test('다음 무대: 넷째 장면 전에는 인터뷰, 그 뒤로는 무대 인사이고, 무대 인사까지 지났거나 8화를 마쳤으면 다음 무대가 없다',()=>{
 const at=f=>{const stage=f.nextStage();return stage&&[stage.scene,stage.when];};
 for(const [cell8,want] of [[IS('start'),[5,'8화 다음']],[IS('continue',4),[5,'8화 다음']],[IS('continue',5),[6,'8화 다음']],[IS('continue',7),[6,'8화 다음']],[IS('continue',8),null],[DONE,null]])assert.deepEqual(at(after7(cell8)),want,JSON.stringify(cell8));
 assert.equal(at(after7(IS('start'),{best:{s1e08:{n:0,t2:false,tr:false}}})),null,'8화 객석을 본 기기');
});
test('마치고 닫으면 객석을 다시 열지 않고 내 길로 돌아온다. 말한 줄만 내 팬에 더해 적고, 도중에 닫은 판은 적지 않는다. 7화까지는 객석이 선다. 마치면 이 판의 앞 기록에도 8화 마침이 맞춰져 길 이름이 「내 일정」이 된다',async()=>{
 const statements=sourceStatements(fs.readFileSync(new URL('../../seoul-arrival/app.mjs',import.meta.url),'utf8').replace(/\r\n/g,'\n'));
 const log=[],people=Array.from({length:40},(_,i)=>i),later=n=>({open:async()=>log.push(`${n}화 창`)});let answer;
 const state={dream:'idol',best:{s1e08:{n:3,t2:true,tr:false}},lights:0,held:{door:'idol',epDone:{s1e05:1,s1e07:2}}};
 const context=vm.createContext({state,HALLS:{idol:{data:{people}}},HOST:{},save:patch=>log.push(['save',JSON.parse(JSON.stringify(patch))]),litCount:()=>7,held:()=>state.held||{},backToRoad:()=>log.push('내 길'),crowdScene:(_,ep)=>log.push(['객석',ep]),answer:()=>answer,console});
 for(const name of ['NO_FANS','EP8','seatFans'])vm.runInContext(statements.declaration(name),context);
 const source=statements.declaration('playLater'),tail=source.slice(source.indexOf("if(out?.status!=='wrap')"));assert.ok(tail.length>40,'마친 뒤의 갈래를 찾지 못했다');
 const finish=vm.runInContext(`(async(ep,out)=>{${tail}`.replace(/\}\s*$/,'})'),context);
 await finish('s1e08',{status:'wrap',lines:{n:6,t2:false,tr:true}});assert.deepEqual(log.splice(0),[['save',{best:{s1e08:{n:6,t2:true,tr:true}},lights:7}],'내 길']);
 assert.ok(Number.isFinite(state.held.epDone.s1e08)&&state.held.epDone.s1e05===1&&state.held.epDone.s1e07===2&&state.held.door==='idol',JSON.stringify(state.held));
 assert.equal(내길이름(state.held),'내 일정');
 state.held={door:'idol',epDone:{s1e07:2}};
 await finish('s1e08',{status:'closed'});await finish('s1e08',undefined);assert.deepEqual(log.splice(0),['내 길','내 길']);assert.deepEqual(state.held,{door:'idol',epDone:{s1e07:2}},'도중에 닫으면 앞 기록을 건드리지 않는다');
 await finish('s1e07',{status:'wrap',lines:{n:2}});assert.deepEqual(log,[['객석','s1e07']]);
});
test('2화부터 7화를 열고 돌아온 판의 길 이름은 틀을 연 뒤의 합격도 안다. 부모 창이 모르거나 낡은 이름을 주면 앞 기록의 이름 그대로다',()=>{
 const statements=sourceStatements(fs.readFileSync(new URL('../../seoul-arrival/app.mjs',import.meta.url),'utf8').replace(/\r\n/g,'\n'));
 const name=(had,HOST,roadNow=true)=>{const context=vm.createContext({HOST,held:()=>had,내길이름,roadNow});for(const part of ['ROAD_NAMES','roadNames'])vm.runInContext(statements.declaration(part),context);return vm.runInContext('roadNames()[0]',context);};
 const joined={door:'idol',epDone:{s1e05:1}},eight={door:'actor',epDone:{s1e08:1}},says=value=>({roadName:()=>value});
 assert.equal(name({},says('촬영 일정')),'촬영 일정','같은 판에서 5화를 합격한 판');
 assert.equal(name({},says('촬영 일정'),false),'내 길','아직 화를 열지 않은 판은 앞 기록대로');
 assert.equal(name(joined,says('모르는 이름')),'그룹 활동 일정');
 assert.match(statements.declaration('playLater'),/if\(ep!==EP8\)\{roadNow=true;paintRoadName\(\);\}/u);
 for(const play of ['playEp2','playEp3'])assert.match(statements.declaration(play),/playing=false;roadNow=true;paintRoadName\(\);/u);
 assert.equal(name(joined,says('내 일정')),'내 일정');
 assert.equal(name(eight,says('촬영 일정')),'내 일정','8화를 막 마친 판을 되돌리지 않는다');
 for(const host of [undefined,{},says(null),says('내 길'),says('모르는 이름'),{roadName(){throw new Error('끊김');}}])assert.equal(name({},host),'내 길');
 assert.equal(name(joined,says('내 길')),'그룹 활동 일정');
});
test('8화 칸의 글이 모두 세 언어에 있고, 다른 언어에서 한국어가 섞이지 않는다. 장면 이름 아홉은 8화 강의 자료와 세 언어에서 같다',()=>{
 const f=road(),eight=f.LATER.find(e=>e.n===8),cells=[IS('start'),DONE,IS('saved'),IS('locked'),GUEST3,WAIT('불러오는중'),WAIT('고를것있음'),WAIT('읽지못함'),...NAMES8.map((_,i)=>IS('continue',i+1))];
 assert.deepEqual(f.EP8_SCENES,NAMES8);
 const keys=new Set([...cells.flatMap(c=>[...Object.values(f.laterWords(eight,c)),...Object.values(f.laterWords(eight,c,IS('start')))]),'8화',eight.title,eight.what,f.ROAD[EIGHT].t,f.ROAD[EIGHT].goal,f.ROAD[INTERVIEW].goal,f.ROAD[GREETING].goal,'8화에서 더 와요.']);
 for(const key of keys)for(const lang of ['en','mn']){assert.ok(TEXT_TABLES.UI[lang][key],`${lang}: ${key}`);assert.doesNotMatch(TEXT_TABLES.UI[lang][key],lang==='en'?/[가-힣]/:/[가-힣](?!»)/u,key);}
 const {lesson}=JSON.parse(fs.readFileSync(new URL('../../drama/pilot/world-lesson-s1e08.json',import.meta.url),'utf8'));
 assert.deepEqual(f.EP8_SCENES,lesson.scenes.map(scene=>scene.title.ko));
 for(const lang of ['en','mn'])assert.deepEqual(f.EP8_SCENES.map(name=>L(name,null,lang)),lesson.scenes.map(scene=>scene.title[lang]),lang);
});
