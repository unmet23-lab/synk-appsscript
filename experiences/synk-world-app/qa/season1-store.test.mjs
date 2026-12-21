// 나의 서울 드라마 시즌 1 저장 칸(장 261215-LIFE-seoul-drama-ep2-play 「1화를 마친 사실」, 「자료 약속」).
// 저장소의 두 문, 1화 마침이 적히는 자리, 손님, 옛 판, 서버가 확인한 기록 읽기(peek)를 본다. 2화의 통로는 season1-host.test.mjs, 두 창과 끊김은 season1-windows.test.mjs다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createLifeProgress,LIFE_PROGRESS_KEY} from '../life-progress.mjs';
import {createLifeProgressPort} from '../life-progress-port.mjs';
import {PROGRESS_FIELDS,readArrival} from '../seoul-record.mjs';
import {열린화,GUEST_SEASON1_KEY,ep2Open,ep3Open,ep4Open,ep5Open,ep6Open,ep7Open,ep8Open,readSeason1,readOver,ep1WrapAt,mergeArrival,createSeason1Store,createGuestSeason1} from '../season1-store.mjs';
import {validatePlayValue,emptyPlayState} from '../../play-common/play-data.mjs';
import {createWorldPlayHost} from '../../play-common/account-host.mjs';
import {화열수있나,화열기,지원서내기,화마침,적기,진도칸읽기,부스고정} from '../../drama/s1/진도기록.mjs';
import {memory,accountServer,student,settled,follow} from './season1-fixture.mjs';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const RUN={ep:'s1e02',day:1,dream:'idol',again:false,at:5000};
// 새 학생증이 나올 때 서울행이 쓰는 값(seoul-entry.mjs EMPTY_ARRIVAL처럼 앞 기록을 비운 뒤 이번 판의 값만 얹는다)
const freshCard=(over={})=>({...readArrival({version:1}),stage:'card',dream:'actor',name:'다른이름',call:'누나',look:'mn_m',issuedAt:9000,scenes:[{id:'booth',at:9000}],...over});
function record({storage=memory(),phase='synced',rejected=0,now=9000,owner='acc-a',guard=()=>{}}={}){
 const state={phase,rejected,now};
 const progress=createLifeProgress({storage,owner,mode:'account',guard,getSaveStatus:()=>({phase:state.phase,rejected:state.rejected}),now:()=>++state.now});
 return {progress,storage,state,store:createSeason1Store({progress:()=>progress}),saved:()=>JSON.parse(storage.getItem(LIFE_PROGRESS_KEY)??'null')};
}

test('스위치: 12-16에 2화를 열어 어느 주소에서나 열린다. 3화부터 7화도 열린 화에 있어 어느 주소에서나 열린다. 8화는 아직 닫혀 있다',()=>{
 assert.deepEqual([...열린화],['s1e02','s1e03','s1e04','s1e05','s1e06','s1e07'],'2화는 말하기 서버(운영 v54)와 진도 기록 회차 번호 재검수 뒤에, 3화와 4화, 5화는 대사가 라이브 은행에 있어 그대로, 6화와 7화는 새 대사 판을 받는 말하기 서버를 먼저 올린 뒤 연다');
 assert.ok(Object.isFrozen(열린화));
 for(const at of [{},{hostname:'synk.im'},{hostname:'synk.im',search:'?ep2=0'},{hostname:'localhost'}])assert.equal(ep2Open(at),true,JSON.stringify(at));
 for(const at of [{},{hostname:'synk.im'},{hostname:'synk.im',search:'?ep3=0'},{hostname:'localhost'}])assert.equal(ep3Open(at),true,JSON.stringify(at));
 for(const at of [{},{hostname:'synk.im'},{hostname:'synk.im',search:'?ep4=0'},{hostname:'localhost'}])assert.equal(ep4Open(at),true,JSON.stringify(at));
 for(const at of [{},{hostname:'synk.im'},{hostname:'synk.im',search:'?ep5=0'},{hostname:'localhost'}])assert.equal(ep5Open(at),true,JSON.stringify(at));
 for(const at of [{},{hostname:'synk.im'},{hostname:'synk.im',search:'?ep6=0'},{hostname:'localhost'}])assert.equal(ep6Open(at),true,JSON.stringify(at));
 for(const at of [{},{hostname:'synk.im'},{hostname:'synk.im',search:'?ep7=0'},{hostname:'localhost'}])assert.equal(ep7Open(at),true,JSON.stringify(at));
 for(const [open,name] of [[ep8Open,'ep8']])for(const at of [{},{hostname:'synk.im'},{hostname:'synk.im',search:`?${name}=1`},{hostname:'localhost'}])assert.equal(open(at),false,`${name} ${JSON.stringify(at)}`);
});

test('스위치: 6화부터 8화는 열린 화에 없으면 이 PC 주소에 제 글(ep6=1, ep7=1, ep8=1)을 붙인 때만 열리고, 다른 화의 글로는 열리지 않는다(장 261220-LIFE-seoul-drama-ep6-8-play)',()=>{
 for(const [open,mine] of [[ep6Open,'ep6'],[ep7Open,'ep7'],[ep8Open,'ep8']]){
  const rest=['s1e02','s1e03','s1e04','s1e05','s1e06','s1e07','s1e08'].filter(ep=>ep!==`s1e0${mine.at(-1)}`);
  for(const 열린 of [[],rest]){
   assert.equal(open({열린}),false,mine);assert.equal(open({hostname:'localhost',열린}),false,mine);
   for(const hostname of ['127.0.0.1','localhost'])assert.equal(open({search:`?${mine}=1`,hostname,열린}),true,hostname);
   for(const hostname of ['synk.im','world.example.test','localhost.example.test',''])assert.equal(open({search:`?${mine}=1`,hostname,열린}),false,hostname);
   for(const other of ['ep2','ep3','ep4','ep5','ep6','ep7','ep8'].filter(name=>name!==mine))assert.equal(open({search:`?${other}=1`,hostname:'localhost',열린}),false,`${mine}: ${other}`);
  }
  assert.equal(open({hostname:'synk.im',열린:[`s1e0${mine.at(-1)}`]}),true,mine);
 }
});

test('스위치: 4화와 5화는 열린 화에 없으면 이 PC 주소에 ep4=1, ep5=1을 붙인 때만 열리고, 다른 화의 글로는 열리지 않는다(장 261219-LIFE-seoul-drama-ep4-5-play)',()=>{
 for(const [open,mine,others] of [[ep4Open,'ep4',['ep2','ep3','ep5']],[ep5Open,'ep5',['ep2','ep3','ep4']]]){
  for(const 열린 of [[],['s1e02','s1e03'],[`s1e0${mine==='ep4'?5:4}`]]){
   assert.equal(open({열린}),false,mine);assert.equal(open({hostname:'localhost',열린}),false,mine);
   for(const hostname of ['127.0.0.1','localhost'])assert.equal(open({search:`?${mine}=1`,hostname,열린}),true,hostname);
   for(const hostname of ['synk.im','world.example.test','localhost.example.test',''])assert.equal(open({search:`?${mine}=1`,hostname,열린}),false,hostname);
   assert.equal(open({search:`?${mine}=0`,hostname:'localhost',열린}),false);
   for(const other of others)assert.equal(open({search:`?${other}=1`,hostname:'localhost',열린}),false,`${mine}: ${other}`);
  }
 }
 assert.equal(ep3Open({hostname:'synk.im',열린:['s1e04','s1e05']}),false,'4화와 5화가 열린 화에 있어도 3화 스위치는 따로다');
});

test('스위치: 3화는 열린 화에 없으면 이 PC 주소에 ep3=1을 붙인 때만 열리고, 2화의 ep2=1로는 열리지 않는다',()=>{
 for(const 열린 of [[],['s1e02']]){
  assert.equal(ep3Open({열린}),false);assert.equal(ep3Open({hostname:'localhost',열린}),false);
  for(const hostname of ['127.0.0.1','localhost'])assert.equal(ep3Open({search:'?ep3=1',hostname,열린}),true,hostname);
  for(const hostname of ['synk.im','world.example.test','localhost.example.test',''])assert.equal(ep3Open({search:'?ep3=1',hostname,열린}),false,hostname);
  assert.equal(ep3Open({search:'?ep3=0',hostname:'localhost',열린}),false);assert.equal(ep3Open({search:'?ep2=1',hostname:'localhost',열린}),false);
 }
 assert.equal(ep2Open({hostname:'synk.im',열린:['s1e03']}),false,'3화만 열린 화에 있어도 2화 스위치는 따로다');
});

test('스위치: 열린 화가 비어 있으면 이 PC 주소에 ep2=1을 붙인 때만 열린다',()=>{
 const 열린=[];
 assert.equal(ep2Open({열린}),false);assert.equal(ep2Open({hostname:'localhost',열린}),false);
 for(const hostname of ['127.0.0.1','localhost'])assert.equal(ep2Open({search:'?ep2=1',hostname,열린}),true,hostname);
 for(const hostname of ['synk.im','world.example.test','localhost.example.test',''])assert.equal(ep2Open({search:'?ep2=1',hostname,열린}),false,hostname);
 assert.equal(ep2Open({search:'?ep2=0',hostname:'localhost',열린}),false);
 assert.equal(ep2Open({hostname:'synk.im',열린:['s1e03']}),false,'다른 화만 열렸으면 2화는 닫혀 있다');
});

test('readSeason1: 없거나 깨진 값은 빈 칸이고 모르는 칸은 남는다',()=>{
 for(const broken of [undefined,null,3,'글',[],[{version:1}]]){
  const empty=readSeason1(broken);
  assert.equal(empty.version,1);assert.equal(empty.ep1DoneAt,null);assert.equal(empty.run,null);assert.deepEqual(empty.runsOver,[]);assert.equal(empty.firstAudition,null);
  for(const field of PROGRESS_FIELDS)assert.ok(field in empty,field);
 }
 const given={version:1,ep1DoneAt:7,team:'rivet',addr:'x',run:{...RUN,later:{deep:1}},firstAudition:{dream:'idol',at:8,note:'a'},later:{z:[1]}},read=readSeason1(given);
 assert.deepEqual(read.later,{z:[1]});assert.deepEqual(read.run.later,{deep:1});assert.equal(read.firstAudition.note,'a');
 read.later.z.push(2);assert.deepEqual(given.later,{z:[1]},'받은 값은 그대로다');
 for(const run of [{...RUN,ep:'s1e01'},{...RUN,ep:'s1e09'},{...RUN,day:0},{...RUN,day:21},{...RUN,day:1.5},{...RUN,day:'2'},{...RUN,dream:'singer'},{...RUN,at:-1},{...RUN,at:null},[],'run',5])assert.equal(readSeason1({run}).run,null,JSON.stringify(run));
 assert.equal(readSeason1({run:{...RUN,again:'yes'}}).run.again,false);
 assert.deepEqual(readSeason1({runsOver:[5,'7',3,5,null,-1,1.5]}).runsOver,[5,3]);for(const runsOver of ['5',{0:5},5])assert.deepEqual(readSeason1({runsOver}).runsOver,[]);
 for(const first of [{dream:'idol'},{dream:'x',at:1},{at:1},'idol'])assert.equal(readSeason1({firstAudition:first}).firstAudition,null);
 for(const at of [-1,1.5,'1',NaN])assert.equal(readSeason1({ep1DoneAt:at}).ep1DoneAt,null);
 assert.equal(readSeason1({ep1DoneAt:0}).ep1DoneAt,0,'0도 때다');
 assert.equal(readSeason1({version:2}).version,2,'뒤의 판이 올린 번호는 내리지 않는다');
});

test('mergeArrival: 서울행 칸에 진도와 1화 마침을 얹고, 지원서의 팀과 부르는 말은 섞지 않는다',()=>{
 assert.equal(mergeArrival(null,{ep1DoneAt:1}),null);assert.equal(mergeArrival(undefined,null),null);
 const plain=readArrival({...student(),version:1});assert.deepEqual(mergeArrival(plain,null),plain,'시즌 1 칸이 없으면 그대로다');
 const card=readArrival({version:1,...student({scenes:[{id:'booth',at:1}]})});
 const merged=mergeArrival(card,{ep1DoneAt:70,epOpen:{s1e02:80}});
 assert.deepEqual(merged.scenes,[{id:'booth',at:1},{id:'s1e01.wrap',at:70}]);assert.deepEqual(merged.epOpen,{s1e02:80});assert.equal(card.scenes.length,1,'받은 값은 그대로다');
 assert.deepEqual(mergeArrival(plain,{ep1DoneAt:70}).scenes,plain.scenes,'이미 있는 1화 마침은 바꾸지 않는다');
 // 앞 판이 서울행 칸에 남긴 진도는 시즌 1이 비었을 때만 보인다
 const old=readArrival({version:1,...student(),team:'noctin',addr:'hyung',epOpen:{s1e02:1}});
 assert.equal(mergeArrival(old,{}).team,'noctin');
 const both=mergeArrival(old,{team:'rivet',epDone:{s1e02:9}});
 assert.deepEqual([both.team,both.addr],['rivet',null],'한쪽 팀과 다른 쪽 부르는 말을 섞지 않는다');assert.deepEqual(both.epOpen,{s1e02:1});
 assert.equal(ep1WrapAt({scenes:[{id:'s1e01.wrap',at:9},{id:'s1e01.wrap',at:4},{id:'s1e01.wrap',at:'3'}]}),4);
 assert.equal(ep1WrapAt({scenes:[{id:'s1e01.1',at:9}]}),null);assert.equal(ep1WrapAt(null),null);
});

test('mergeArrival: 시즌 1에 적힌 목록은 비어 있어도 이긴다. 보낸 사건을 비운 뒤 서울행 칸에 남은 옛 사건이 되살아나지 않는다',()=>{
 const event={종류:'화열기',화:'s1e02',때:3000},arrival=readArrival({version:1,...student(),보낼사건:[event]});
 assert.deepEqual(mergeArrival(arrival,{version:1,보낼사건:[]}).보낼사건,[]);
 assert.deepEqual(mergeArrival(arrival,{version:1,ep1DoneAt:2000}).보낼사건,[event],'시즌 1에 아직 없는 칸은 서울행 칸의 것을 읽는다');
 const {progress,store}=record();progress.setArrival(arrival);store.쓰기({보낼사건:[]},{판:store.판()});
 assert.deepEqual(store.읽기().보낼사건,[]);assert.deepEqual(progress.arrival().보낼사건,[]);
});
test('모듈의 문: 진도 칸은 시즌 1로, call과 dream은 서울행 칸으로 나눠 한 번에 저장한다',()=>{
 const {progress,store,saved}=record();progress.setArrival(student({call:'누나'}));
 const before=saved();
 const sent=적기(store,지원서내기,{call:'선배',picked:'noctin'});
 assert.equal(sent.ok,true);assert.equal(sent.처음,true);
 const after=saved();
 assert.equal(after.revision,before.revision+1,'한 번의 저장이다');
 assert.equal(after.season1.team,sent.값.team);assert.equal(after.season1.addr,sent.값.addr);assert.equal(after.arrival.call,'선배');
 assert.equal('team' in after.arrival&&after.arrival.team!==null,false,'서울행 칸에는 팀을 적지 않는다');assert.equal('call' in after.season1,false);
 assert.deepEqual({call:부스고정(progress.arrival()),team:progress.arrival().team,addr:progress.arrival().addr},sent.값);
 assert.equal(validatePlayValue(LIFE_PROGRESS_KEY,JSON.stringify(after)),JSON.stringify(after),'서버 검사를 지난다');
 // 다시 내도 값이 그대로고 저장하지 않는다
 const again=적기(store,지원서내기,{call:'누나'});assert.equal(again.처음,false);assert.deepEqual(again.값,sent.값);assert.equal(saved().revision,after.revision);
});
test('모듈의 문: 자기 목록에 없는 칸이 오면 던지고 아무것도 적지 않는다',()=>{
 const {progress,store,storage}=record();progress.setArrival(student());const before=storage.getItem(LIFE_PROGRESS_KEY);
 for(const patch of [{run:RUN},{firstAudition:{dream:'idol',at:1}},{ep1DoneAt:1},{name:'x'},{team:'rivet',stage:'left'},null,[]])
  assert.throws(()=>store.쓰기(patch,{판:store.판()}),TypeError,JSON.stringify(patch));
 assert.equal(store.쓰기({},{판:store.판()}),true);assert.equal(storage.getItem(LIFE_PROGRESS_KEY),before);
});
test('자리의 문: run은 바꾸고 비우며, 첫 오디션과 1화 마침은 처음 한 번만 적히고, 여럿을 한 번에 적는다',()=>{
 const {progress,store,saved}=record();progress.setArrival(student({scenes:[]}));
 const start=saved().revision;
 assert.equal(store.자리적기({run:RUN,firstAudition:{dream:'idol',at:6000},ep1DoneAt:4000},store.판()),true);
 assert.equal(saved().revision,start+1,'셋이 한 번의 저장이다');
 assert.deepEqual(progress.season1().run,RUN);assert.deepEqual(progress.season1().firstAudition,{dream:'idol',at:6000});assert.equal(progress.season1().ep1DoneAt,4000);
 assert.equal(store.자리적기({run:{...RUN,day:4},firstAudition:{dream:'actor',at:7000},ep1DoneAt:1},store.판()),true);
 assert.equal(progress.season1().run.day,4);assert.deepEqual(progress.season1().firstAudition,{dream:'idol',at:6000});assert.equal(progress.season1().ep1DoneAt,4000);
 const same=saved().revision;assert.equal(store.자리적기({run:{...RUN,day:4},ep1DoneAt:9},store.판()),true);assert.equal(saved().revision,same,'바뀔 것이 없으면 저장하지 않는다');
 assert.equal(store.자리적기({run:null},store.판()),true);assert.equal(progress.season1().run,null);
 const before=JSON.stringify(saved());
 for(const bad of [{team:'rivet'},{epDone:{s1e02:1}},{call:'누나'},{run:{...RUN,day:0}},{run:'s1e02'},{firstAudition:null},{firstAudition:{dream:'x',at:1}},{ep1DoneAt:null},{ep1DoneAt:-1},{run:RUN,later:1}])
  assert.throws(()=>store.자리적기(bad,store.판()),error=>error instanceof TypeError&&/시즌 1 저장소/.test(error.message),JSON.stringify(bad));
 assert.equal(JSON.stringify(saved()),before);
});
test('자리의 문: 끝낸 판은 있던 것에 더해지고 새것이 앞이며, 이미 있으면 적지 않고, 꼴이 틀리면 던진다',()=>{
 const {progress,store,saved}=record();progress.setArrival(student());store.자리적기({run:RUN},store.판());
 store.자리적기({run:null,runsOver:[RUN.at]},store.판());assert.equal(progress.season1().run,null);assert.deepEqual(progress.season1().runsOver,[RUN.at]);
 store.자리적기({runsOver:[7000,RUN.at]},store.판());assert.deepEqual(progress.season1().runsOver,[7000,RUN.at]);
 const {revision}=saved();store.자리적기({runsOver:[RUN.at]},store.판());store.자리적기({runsOver:[]},store.판());assert.equal(saved().revision,revision);assert.deepEqual(progress.season1().runsOver,[7000,RUN.at]);
 for(const runsOver of [['7000'],[-1],7000,null,{}])assert.throws(()=>store.자리적기({runsOver},store.판()),TypeError,JSON.stringify(runsOver));
 store.자리적기({runsOver:Array.from({length:60},(_,n)=>9000+n)},store.판());assert.equal(progress.season1().runsOver.length,40);assert.equal(progress.season1().runsOver[0],9059,'늦게 시작한 판부터 둔다');
 // 마흔 개가 찬 목록에 더 이른 판을 더해도 밀려나 바뀌는 것이 없으면 적지 않는다(채울 때마다 같은 쓰기가 되풀이되지 않게)
 const full=saved().revision;store.자리적기({runsOver:[9000,8000]},store.판());assert.equal(saved().revision,full);assert.equal(progress.season1().runsOver.at(-1),9020);
});
test('판이 어긋나면 두 문 모두 아무것도 쓰지 않고 false다. 모듈은 다시 읽어 셈하고, 또 어긋나면 저장충돌이다',()=>{
 const {progress,store,storage}=record();progress.setArrival(student());
 const stale=store.판();progress.setArrival({lights:3});const before=storage.getItem(LIFE_PROGRESS_KEY);
 assert.equal(store.쓰기({team:'rivet'},{판:stale}),false);assert.equal(store.쓰기({team:'rivet'}),false,'판을 주지 않아도 쓰지 않는다');
 assert.equal(store.자리적기({run:RUN},stale),false);assert.equal(store.자리적기({run:RUN}),false);
 assert.equal(storage.getItem(LIFE_PROGRESS_KEY),before);
 // 읽은 뒤 쓰기 전에 다른 쓰기가 끼어든다: 한 번이면 다시 셈해 둘 다 남고, 늘 끼어들면 저장충돌이다
 const butting=times=>({판:store.판,쓰기:store.쓰기,읽기(){const now=store.읽기();if(times-->0)progress.setArrival({lights:now.lights+1});return now;}});
 const once=적기(butting(1),화열기,'s1e02',{때:100});
 assert.equal(once.ok,true);assert.deepEqual(progress.arrival().epOpen,{s1e02:100});assert.equal(progress.arrival().lights,4,'끼어든 쓰기도 남는다');
 const twice=적기(butting(9),지원서내기,{call:'누나'});
 assert.equal(twice.ok,false);assert.equal(twice.까닭,'저장충돌');assert.equal(progress.season1().team,null);
});

test('기기 저장이 실패하면 두 문과 옮기기는 던지고, 메모리도 판 번호도 앞으로 가지 않는다. 다른 저장은 지금 그대로다',()=>{
 const {progress,store,storage}=record();progress.setArrival(student());const before=progress.exportSnapshot();
 storage.full=true;
 assert.throws(()=>적기(store,지원서내기,{call:'누나'}),{code:'LIFE_STORAGE_UNAVAILABLE'});
 assert.throws(()=>store.자리적기({run:RUN},store.판()),{code:'LIFE_STORAGE_UNAVAILABLE'});
 assert.throws(()=>progress.setArrival({name:'옮긴이름'},{strict:true}),{code:'LIFE_STORAGE_UNAVAILABLE'});
 assert.deepEqual(progress.exportSnapshot(),before);assert.equal(progress.arrival().team,null,'저장되지 않은 지원서가 낸 것으로 보이지 않는다');
 const kept=progress.setArrival({lights:5});assert.equal(kept.status.phase,'unsaved');assert.equal(progress.arrival().lights,5,'두 번째 인자가 없으면 이 창에서 이어 간다');
 storage.full=false;
 assert.equal(적기(store,지원서내기,{call:'누나'}).처음,true);assert.equal(progress.arrival().lights,5);
});

test('불러오는 중, 갈림, 받지 않은 기록, 읽지 못함, 계정이 바뀐 때: 두 문 모두 던지고 기록은 그대로다',()=>{
 const tries=store=>[()=>적기(store,지원서내기,{call:'누나'}),()=>store.자리적기({run:RUN},store.판())];
 for(const [change,code] of [[{phase:'loading'},'LIFE_PROGRESS_LOADING'],[{phase:'conflict'},'REVISION_CONFLICT'],[{rejected:1},'LIFE_PROGRESS_REJECTED']]){
  const {progress,store,storage,state}=record();progress.setArrival(student());const before=storage.getItem(LIFE_PROGRESS_KEY);
  Object.assign(state,change);
  for(const run of tries(store))assert.throws(run,{code});
  assert.equal(storage.getItem(LIFE_PROGRESS_KEY),before);
 }
 const broken=memory();broken.setItem(LIFE_PROGRESS_KEY,'{"version":1');
 for(const run of tries(record({storage:broken}).store))assert.throws(run);
 assert.equal(broken.getItem(LIFE_PROGRESS_KEY),'{"version":1','읽지 못한 원본은 지킨다');
 // 계정이 바뀌면 확인(guard)이 던진다
 let same=true;const gone=record({guard(){if(!same)throw Object.assign(Error('바뀜'),{code:'ACCOUNT_CHANGED'});}});gone.progress.setArrival(student());const before=gone.storage.getItem(LIFE_PROGRESS_KEY);
 same=false;for(const run of tries(gone.store))assert.throws(run,{code:'ACCOUNT_CHANGED'});
 assert.equal(gone.storage.getItem(LIFE_PROGRESS_KEY),before);
 // 기록을 다시 세우는 동안에는 생활 기록이 없다
 const none=createSeason1Store({progress:()=>null});for(const run of tries(none))assert.throws(run,{code:'LIFE_PROGRESS_LOADING'});
});

test('1화를 마친 사실: 새 학생증이 앞 기록을 비워도 같은 저장에 남고, 처음 마친 때는 바뀌지 않는다',()=>{
 const {progress,saved}=record();progress.setArrival(student({scenes:[{id:'booth',at:1000}]}));
 assert.equal(progress.season1().ep1DoneAt,null);assert.equal(화열수있나(progress.arrival(),'s1e02').ok,false);
 const before=saved().revision;
 progress.setArrival({scenes:[{id:'booth',at:1000},{id:'s1e01.wrap',at:2000}]});
 assert.equal(saved().revision,before+1);assert.equal(saved().season1.ep1DoneAt,2000,'1화 마침 장면과 한 번에 적힌다');
 progress.setArrival(freshCard());
 assert.equal(saved().arrival.scenes.some(scene=>scene.id==='s1e01.wrap'),false,'저장된 서울행 칸은 이번 판의 값뿐이다');
 assert.equal(progress.arrival().scenes.at(-1).at,2000,'읽을 때 채운다');assert.equal(화열수있나(progress.arrival(),'s1e02').ok,true);
 // 두 번째로 마쳐도 처음 마친 때다
 progress.setArrival({scenes:[{id:'booth',at:9000},{id:'s1e01.wrap',at:9500}]});assert.equal(progress.season1().ep1DoneAt,2000);
});
test('1화를 마친 사실: 이 칸이 생기기 전에 마친 계정도 새 학생증을 받는 그 저장에서 앞 기록의 때를 옮긴다',()=>{
 const storage=memory(),first=record({storage});first.progress.setArrival(student());
 const old=first.saved();delete old.season1;storage.setItem(LIFE_PROGRESS_KEY,JSON.stringify(old));
 const {progress,saved}=record({storage});
 assert.equal(progress.season1().ep1DoneAt,null);assert.equal(화열수있나(progress.arrival(),'s1e02').ok,true);
 progress.setArrival(freshCard());
 assert.equal(saved().season1.ep1DoneAt,2000);assert.equal(화열수있나(progress.arrival(),'s1e02').ok,true);
});
test('서울행이 저장하는 값에 진도 칸이 섞여 와도 시즌 1은 그대로이고, setArrival은 채운 값이 아니라 저장된 값 위에 고친다',()=>{
 const {progress,store,saved}=record();progress.setArrival(student({scenes:[]}));
 store.자리적기({ep1DoneAt:4000},store.판());const {값}=적기(store,지원서내기,{call:'언니'});적기(store,화열기,'s1e02',{때:4100});
 const season=JSON.stringify(saved().season1);
 progress.setArrival({...progress.arrival(),team:'noctin',addr:null,epOpen:{},epDone:{s1e02:1},lights:7});
 assert.equal(JSON.stringify(saved().season1),season);
 const now=progress.arrival();assert.deepEqual([now.team,now.addr,부스고정(now)],[값.team,값.addr,값.call]);assert.deepEqual(now.epOpen,{s1e02:4100});assert.equal(now.lights,7);
 progress.setArrival({scenes:[],team:null,epOpen:{}});progress.setArrival({lights:8});
 assert.deepEqual([saved().arrival.scenes,saved().arrival.team,saved().arrival.epOpen],[[],null,{}],'얹은 1화 마침과 진도가 서울행 칸에 적히지 않는다');assert.equal(화열수있나(progress.arrival(),'s1e02').ok,true);
});
test('2화의 객석 자료(best.s1e02)는 지금 읽기가 그대로 받는다',()=>{
 const {progress}=record();progress.setArrival(student({best:{s1e01:{n:6,t2:false,tr:true},s1e02:{n:14,t2:true,tr:true}}}));
 assert.deepEqual(progress.arrival().best.s1e02,{n:14,t2:true,tr:true});
});
test('다른 화면이 생활 기록을 저장해도 시즌 1 칸은 그대로 남는다',()=>{
 const {progress,store,saved}=record();progress.setArrival(student());적기(store,지원서내기,{call:'누나'});store.자리적기({run:RUN},store.판());
 const season=JSON.stringify(saved().season1);
 progress.selectTutor('yuzu');progress.setDisplayLanguage('en');progress.setKeep4Room({announced:'2025-12-01'});
 assert.equal(JSON.stringify(saved().season1),season);
});

test('손님의 1화 마침: 다른 열쇠에 한 번만 적히고, 새 학생증이 사본을 대신해도 남으며, 지우면 없다',()=>{
 const guestKey=/GUEST_ARRIVAL_KEY='([^']+)'/.exec(fs.readFileSync(new URL('../seoul-entry.mjs',import.meta.url),'utf8'))?.[1];
 assert.equal(guestKey,'synk.world.arrival.v1:guest');assert.equal(GUEST_SEASON1_KEY,'synk.world.season1.v1:guest');
 const storage=memory(),guest=createGuestSeason1({storage,now:()=>500});
 assert.equal(guest.done(),false);assert.equal(guest.merge(null),null);assert.deepEqual(guest.merge(readArrival({version:1,...student({scenes:[]})})).scenes,[]);
 assert.equal(guest.mark(),true);assert.equal(guest.done(),true);assert.deepEqual(JSON.parse(storage.getItem(GUEST_SEASON1_KEY)),{version:1,ep1DoneAt:500});
 guest.mark(900);assert.equal(JSON.parse(storage.getItem(GUEST_SEASON1_KEY)).ep1DoneAt,500);storage.full=true;assert.equal(guest.mark(),true,'이미 남아 있으면 다시 적지 않는다');storage.full=false;
 storage.setItem(guestKey,JSON.stringify(freshCard()));
 assert.equal(화열수있나(guest.merge(readArrival(freshCard())),'s1e02').ok,true);assert.equal(createGuestSeason1({storage}).done(),true,'다음에 다시 와도 있다');
 assert.equal(guest.clear(),true);assert.equal(guest.done(),false);assert.equal(storage.getItem(GUEST_SEASON1_KEY),null);
 // 이 칸이 생기기 전에 1화를 마친 손님은 사본의 장면에서 읽고, 적을 때도 그때를 옮긴다
 storage.setItem(guestKey,JSON.stringify({version:1,...student()}));assert.equal(guest.done(),true);guest.mark();assert.equal(JSON.parse(storage.getItem(GUEST_SEASON1_KEY)).ep1DoneAt,2000);
 // 사생활 창: 저장하지 못해도 이 창에서는 이어진다
 const closed=memory();closed.full=true;const shy=createGuestSeason1({storage:closed,now:()=>7});assert.equal(shy.mark(),false);assert.equal(shy.done(),true);
 const none=createGuestSeason1({storage:null});assert.equal(none.done(),false);none.mark(3);assert.equal(none.done(),true);none.clear();assert.equal(none.done(),false);
});

/* ── 옛 판 ── 시즌 1을 모르는 판은 서울행을 저장할 때 맨 위의 모르는 칸은 그대로 두고, 서울행 칸은 자기가 아는 값만 남겨 다시 쓴다.
 * 그 일만 하는 짧은 흉내는 어디서나 돈다. 커밋이 있는 사본에서는 라이브에 열려 있던 창의 파일(c20a4cfed2)을 꺼낸 것도 같은 차례를 지나고, 둘이 남긴 기록이 같아야 한다.
 * CI의 얕은 사본에는 그 커밋이 없어 흉내만 돈다. 건너뛰는 시험으로 두면 CI가 등록되지 않은 제외로 막는다. */
const OLD='c20a4cfed2ad93ff14780677ca5c603ff8c1030b',OLD_FILES=['life-progress','cafe-activity','life-content','seoul-record','world-learning-profile','world-learning-profile-core'].map(name=>`experiences/synk-world-app/${name}.mjs`);
// 그 커밋에서 life-progress.mjs와 그것이 부르는 파일 모두. 하나라도 이 사본에 없으면 null이다(없는 글을 받으러 나가지 않는다).
function oldFiles(){
 try{
  const out=execFileSync('git',['-C',root,'cat-file','--batch'],{input:OLD_FILES.map(file=>`${OLD}:${file}\n`).join(''),maxBuffer:64*1024*1024,stdio:['pipe','pipe','ignore'],env:{...process.env,GIT_NO_LAZY_FETCH:'1'}});
  let at=0;
  return OLD_FILES.map(file=>{const from=out.indexOf(10,at)+1,size=Number(/ blob (\d+)\n$/.exec(out.toString('utf8',at,from))[1]);at=from+size+1;return [file,out.subarray(from,from+size)];});
 }catch{return null;}
}
const copiedOld=storage=>({setArrival(patch){
 const now=JSON.parse(storage.getItem(LIFE_PROGRESS_KEY)),arrival=readArrival({...now.arrival,...patch,version:1});for(const field of PROGRESS_FIELDS)delete arrival[field];
 storage.setItem(LIFE_PROGRESS_KEY,JSON.stringify({...now,revision:now.revision+1,arrival}));
}});
test('옛 판이 서울행을 새로 쓴 뒤에도 시즌 1이 남아 2화가 열리고, call만 바꿔도 낸 지원서의 세 값이 같다',async t=>{
 const writers=[copiedOld],left=[],files=oldFiles();
 if(files){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-season1-old-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  for(const [file,text] of files){const to=path.join(dir,file);fs.mkdirSync(path.dirname(to),{recursive:true});fs.writeFileSync(to,text);}
  const old=await import(pathToFileURL(path.join(dir,OLD_FILES[0])).href);
  writers.push(storage=>old.createLifeProgress({storage,owner:'acc-a',mode:'account',getSaveStatus:()=>({phase:'synced'})}));
 }
 t.diagnostic(files?'라이브에 열려 있던 창의 파일로도 보았다':'이 사본에 옛 커밋이 없어 흉내로만 보았다');
 for(const open of writers){
  const {progress,store,storage,saved}=record();progress.setArrival(student({call:'누나'}));
  const {값}=적기(store,지원서내기,{call:'선배',picked:'noctin'});적기(store,화열기,'s1e02',{때:100});store.자리적기({run:{...RUN,day:4},firstAudition:{dream:'idol',at:200}},store.판());
  const season=JSON.stringify(saved().season1),before=open(storage);
  assert.equal(typeof before.season1,'undefined','정말 이 칸을 모르는 판이다');
  before.setArrival({call:'언니'});
  assert.equal(JSON.stringify(saved().season1),season);
  let now=record({storage}).progress.arrival();
  assert.deepEqual({call:부스고정(now),team:now.team,addr:now.addr},값,'부스가 call만 바꿔도 낸 지원서는 그대로다');
  // 링크로 다시 들어온 옛 판이 새 학생증으로 앞 기록을 비운다
  before.setArrival(freshCard());
  assert.equal(JSON.stringify(saved().season1),season);assert.equal(saved().arrival.scenes.some(scene=>scene.id==='s1e01.wrap'),false);
  left.push({...saved(),arrival:{...saved().arrival,updatedAt:null}});
  const after=record({storage});now=after.progress.arrival();
  assert.equal(화열수있나(now,'s1e02').ok,true);assert.equal(now.name,'다른이름');assert.deepEqual({call:부스고정(now),team:now.team,addr:now.addr},값);
  assert.equal(after.progress.season1().run.day,4);assert.equal(적기(after.store,화마침,'s1e02',{때:300}).ok,true);assert.deepEqual(진도칸읽기(after.progress.arrival()).epDone,{s1e02:300});
 }
 for(const kept of left)assert.deepEqual(kept,left[0],'흉내와 진짜 옛 판이 남긴 기록이 같다');
});

/* ── 서버가 확인한 기록(peek) ── */
const portOf=(server,storage=memory(),owner='acc-a')=>createLifeProgressPort({accountId:owner,client:server.client(owner),guard(){},storage,target:{navigator:{locks:storage.locks}}});
const progressOf=(port,owner='acc-a')=>createLifeProgress({storage:port.storage,owner,mode:'account',guard:port.guard,save:port.flush,getSaveStatus:port.status});
test('peek: 받은 적이 없으면 null이고, 아직 보내지 못한 쓰기는 담지 않으며, 보낸 뒤에는 서버의 기록과 같다',async t=>{
 const server=accountServer(),port=await portOf(server);t.after(()=>port.dispose());const progress=progressOf(port);
 assert.equal(port.peek(),null);
 progress.setArrival(student());assert.equal(port.peek(),null,'보낼 목록에만 있다');assert.equal(port.status().pending,1);
 await port.flush();assert.deepEqual(port.peek(),server.record('acc-a'));assert.equal(JSON.stringify(port.peek()),progress.savedText());
 port.peek().arrival.name='바꾼이름';assert.equal(port.peek().arrival.name,'사라','읽은 값을 고쳐도 다음 읽기는 그대로다');
 server.put('acc-a',now=>({...now,later:1}));assert.equal(port.peek().later,undefined);
 await port.retry();assert.equal(port.peek().later,1,'다시 받으면 새 기록이다');
 server.down=true;progress.setArrival({lights:2});await assert.rejects(port.flush());assert.equal(port.peek().later,1);assert.equal(port.peek().arrival.lights,0);
});
test('peek: 갈린 채 다시 보내기가 이어지며 서버 기록이 거듭 바뀌어도, 고르기 전에는 호스트가 받아들인 판의 기록 그대로다',async t=>{
 const server=accountServer();server.put('acc-a',now=>({...now,later:1}));const port=await portOf(server);t.after(()=>port.dispose());const progress=progressOf(port),{revision}=port.status();
 progress.setArrival(student());
 for(const later of [2,3,4]){server.put('acc-a',now=>({...now,later}));await assert.rejects(port.retry(),{code:'REVISION_CONFLICT'});assert.equal(port.status().phase,'conflict');assert.equal(port.status().revision,revision);assert.equal(port.peek()?.later,1,String(later));}
 await port.resolve('remote',{combine:chosen=>chosen});assert.equal(port.status().phase,'synced');assert.equal(port.peek().later,4);
});
test('보내거나 갈림을 확인하는 사이 로그인이 끝나면 통로는 로그인이 끝났다고 하고, 원본이 깨졌다거나 받지 않은 기록이 있다고 하지 않는다',async t=>{
 for(const where of ['mutate','load']){
  const server=accountServer();server.put('acc-a',now=>now);const real=server.client('acc-a'),storage=memory(),seen=[];let ended=false;
  const call=kind=>async body=>{if(ended&&kind===where)throw Object.assign(Error('SESSION_REVOKED'),{code:'SESSION_REVOKED'});return real[kind](body);};
  const port=await createLifeProgressPort({accountId:'acc-a',storage,guard(){},target:{},onStatus:status=>seen.push([status.phase,status.rejected]),client:{load:call('load'),mutate:call('mutate')}});t.after(()=>port.dispose());const progress=progressOf(port);
  server.put('acc-a',now=>({...now,later:1}));progress.setArrival(student());ended=true;seen.length=0;await assert.rejects(port.flush(),{code:'SESSION_REVOKED'});
  const {phase,rejected,code}=port.status();assert.deepEqual([phase,rejected,code],['stopped',0,'SESSION_REVOKED'],where);assert.deepEqual(seen.at(-1),['stopped',0]);assert.ok([...storage.map.keys()].some(key=>key.includes(':pending:')),'보내지 못한 초안은 이 기기에 남는다');
 }
});
test('peek: 먼저 떠난 읽기의 답이 그 뒤의 갈림보다 늦게 와도, 호스트가 받아들였으면 그 판의 기록을 낸다',async t=>{
 const server=accountServer();server.put('acc-a',now=>({...now,later:1}));const real=server.client('acc-a'),storage=memory();let arrive=null,slow=false;
 const port=await createLifeProgressPort({accountId:'acc-a',storage,guard(){},target:{},client:{mutate:body=>real.mutate(body),load:async()=>{const value=await real.load();if(slow){slow=false;await new Promise(resolve=>{arrive=resolve;});}return value;}}});t.after(()=>port.dispose());const progress=progressOf(port);
 server.put('acc-a',now=>({...now,later:2}));slow=true;const late=port.retry();await settled();assert.ok(arrive);const {revision}=port.status();
 progress.setArrival(student());for(const later of [3,4]){server.put('acc-a',now=>({...now,later}));await assert.rejects(port.flush(),{code:'REVISION_CONFLICT'});assert.equal(port.peek().later,1,String(later));}
 arrive();await late;assert.equal(port.status().revision,revision+1);assert.equal(port.peek()?.later,2);
});
test('peek: 호스트가 받아들이지 않은 답(다른 자리, 다른 계정, 깨진 기록)은 확인한 기록을 바꾸지도 밀어내지도 않는다',async t=>{
 const forged=value=>{const life=JSON.parse(value.state.records[LIFE_PROGRESS_KEY]);return {...value,state:{...value.state,records:{...value.state.records,[LIFE_PROGRESS_KEY]:JSON.stringify({...life,later:'거짓'})}}};};
 const open=async()=>{
  const server=accountServer();server.put('acc-a',now=>({...now,later:1}));const real=server.client('acc-a'),at={bend:null};
  at.port=await createLifeProgressPort({accountId:'acc-a',storage:memory(),guard:()=>{},target:{},client:{mutate:body=>real.mutate(body),load:async()=>{const value=await real.load();return at.bend?at.bend(value):value;}}});t.after(()=>at.port.dispose());
  return Object.assign(at,{server});
 };
 // 계정이나 자리가 다른 답에는 호스트가 통로를 멈춘다
 for(const bend of [value=>({...forged(value),scope:'다른자리'}),value=>({...forged(value),accountId:'acc-b'})]){const at=await open();at.bend=bend;await assert.rejects(at.port.retry(),{code:'PLAY_ACCOUNT_MISMATCH'});assert.equal(at.port.peek().later,1);}
 // 꼴이 깨진 답은 버리고 이어 간다. 더 새로운 판 번호로 여러 번 와도 받아들인 기록을 밀어내지 않는다
 const at=await open();
 for(const bend of [value=>({...forged(value),state:{...forged(value).state,wallet:null}}),...[1,2,3].map(step=>value=>({...value,revision:value.revision+step,state:null}))]){at.bend=bend;await assert.rejects(at.port.retry());assert.equal(at.port.peek().later,1);}
 at.bend=null;at.server.put('acc-a',now=>({...now,later:2}));await at.port.retry();assert.equal(at.port.peek().later,2);
});
test('고르지 않은 쪽: 고르기는 고른 글과 고르지 않은 글을 한 번 넘기고 받은 글을 고른 값 대신 한 번에 적으며, 받는 쪽이 던지면 아무것도 적지 않는다',async t=>{
 const server=accountServer(),storage=memory();server.put('acc-a',now=>({...now,later:'서버'}));
 const open=async()=>{const port=await createLifeProgressPort({accountId:'acc-a',storage,guard:()=>{},target:{},client:server.client('acc-a')});t.after(()=>port.dispose());return {port,progress:createLifeProgress({storage:port.storage,owner:'acc-a',mode:'account',getSaveStatus:port.status})};};
 const got=[],combine=(chosen,other)=>{got.push({chosen:JSON.parse(chosen),other:JSON.parse(other),server:server.record('acc-a')});return JSON.stringify({...JSON.parse(chosen),folded:got.length});};
 const a=await open();server.put('acc-a',now=>({...now,later:'서버 둘'}));a.progress.selectTutor('yuzu');await assert.rejects(a.port.flush(),{code:'REVISION_CONFLICT'});
 await assert.rejects(a.port.resolve('local',{combine:()=>{throw Error('받는 쪽의 실패');}}),/받는 쪽의 실패/);
 assert.equal(a.port.status().phase,'conflict','받는 쪽이 던지면 갈림이 그대로 남아 다시 고를 수 있다');assert.equal(server.record('acc-a').later,'서버 둘');
 await a.port.resolve('local',{combine});assert.equal(got.length,1);
 assert.equal(got[0].chosen.tutor.selected,'yuzu','이 기기를 고르면 고른 글은 이 기기의 기록이다');assert.equal(got[0].other.later,'서버 둘','고르지 않은 글은 덮이는 계정 기록이다');assert.notEqual(got[0].server.tutor?.selected,'yuzu','적기 앞에 부른다');
 assert.deepEqual([server.record('acc-a').tutor.selected,server.record('acc-a').folded],['yuzu',1],'받은 글이 고른 값 대신 한 번에 적힌다');
 await a.port.resolve('remote',{combine});assert.equal(got.length,1,'고를 것이 없으면 부르지 않는다');
 const b=await open();server.put('acc-a',now=>({...now,later:'서버 셋'}));b.progress.selectTutor('noya');await assert.rejects(b.port.flush(),{code:'REVISION_CONFLICT'});
 await b.port.resolve('remote',{combine});assert.equal(got.length,2);
 assert.equal(got[1].chosen.later,'서버 셋');assert.equal(got[1].other.tutor.selected,'noya','계정을 고르면 고르지 않은 글은 버리는 이 기기의 기록이다');assert.deepEqual([server.record('acc-a').later,server.record('acc-a').folded],['서버 셋',2]);
 // 서버가 받지 않아 남은 기록을 고를 때도 같다. 받은 글을 적고 받지 않은 기록은 정리된다
 const c=await open();server.refuse='PLAY_DATA_TOO_LARGE';c.progress.selectTutor('mongle');await c.port.flush();server.refuse=null;assert.equal(c.port.status().rejected,1);
 await c.port.resolve('remote',{combine});assert.equal(got.length,3);assert.equal(got[2].other.tutor.selected,'mongle');assert.equal(server.record('acc-a').folded,3);assert.equal(c.port.status().rejected,0);
});
test('고르지 않은 쪽: 합치는 쪽 없이 고르면 갈린 기록도 받지 않은 기록도 PLAY_CHOICE_IN_WORLD로 받지 않고 아무것도 적지 않는다',async t=>{
 const open=async()=>{
  const server=accountServer(),storage=memory();server.put('acc-a',now=>({...now,later:'서버'}));
  const port=await createLifeProgressPort({accountId:'acc-a',storage,guard:()=>{},target:{},client:server.client('acc-a')});t.after(()=>port.dispose());
  return {server,storage,port,progress:createLifeProgress({storage:port.storage,owner:'acc-a',mode:'account',getSaveStatus:port.status})};
 };
 const refused=async({server,storage,port},status)=>{
  const before=JSON.stringify([...storage.map]),saved=JSON.stringify(server.record('acc-a'));
  for(const choice of ['local','remote'])for(const options of [undefined,{},{combine:null},{combine:'글'}])await assert.rejects(port.resolve(choice,options),{code:'PLAY_CHOICE_IN_WORLD'},`${choice} ${JSON.stringify(options)}`);
  assert.equal(JSON.stringify([...storage.map]),before,'이 기기에 아무것도 적거나 지우지 않는다');assert.equal(JSON.stringify(server.record('acc-a')),saved,'계정 기록도 그대로다');
  assert.deepEqual([port.status().phase,port.status().pending,port.status().rejected],status,'고를 것이 그대로 남는다');
 };
 // 갈린 기록
 const torn=await open();torn.server.put('acc-a',now=>({...now,later:'서버 둘'}));torn.progress.selectTutor('yuzu');await assert.rejects(torn.port.retry(),{code:'REVISION_CONFLICT'});
 await refused(torn,['conflict',1,0]);
 await torn.port.resolve('local',{combine:chosen=>chosen});assert.equal(torn.server.record('acc-a').tutor.selected,'yuzu','합치는 쪽을 주면 고른다');
 // 받지 않은 기록
 const kept=await open();kept.server.refuse='PLAY_DATA_TOO_LARGE';kept.progress.selectTutor('mongle');await kept.port.retry();kept.server.refuse=null;
 await refused(kept,['unsaved',0,1]);
 await kept.port.resolve('remote',{combine:chosen=>chosen});assert.equal(kept.port.status().rejected,0);
});
test('끝낸 판: 겹침 없이 늦게 시작한 판부터 마흔 개만 두어, 합친 차례와 상관없이 방금 끝낸 판이 남는다',()=>{
 const old=Array.from({length:40},(_,n)=>1000+n),kept=[5000,...old.slice(1).reverse()];
 assert.deepEqual(readOver([...old,5000]),kept);assert.deepEqual(readOver([5000,...old]),kept);assert.deepEqual(readOver([...old,5000,1039,5000]),kept);
});
test('고르다 끊김: 고르는 순간 끊겨도, 다시 이은 뒤 마지막에 고른 쪽으로 정해진다',async t=>{
 // 계정의 기록은 다시 받는 순간 정해진다. 보내다가 끊길 일이 있는 것은 이 기기의 기록뿐이다
 for(const [first,second,when] of [['remote','remote','고르자마자'],['local','local','고르자마자'],['local','remote','고르자마자'],['remote','local','고르자마자'],['local','local','보내다가'],['local','remote','보내다가']]){
  const server=accountServer(),storage=memory();server.put('acc-a',now=>now);
  const port=await createLifeProgressPort({accountId:'acc-a',storage,guard:()=>{},target:{},client:server.client('acc-a')});t.after(()=>port.dispose());
  const progress=createLifeProgress({storage:port.storage,owner:'acc-a',mode:'account',getSaveStatus:port.status});
  server.put('acc-a',now=>({...now,later:'다른 기기'}));progress.selectTutor('yuzu');await assert.rejects(port.flush(),{code:'REVISION_CONFLICT'});
  server.gate=async({kind})=>{if(when==='고르자마자'||kind==='mutate')throw Object.assign(Error('NETWORK'),{code:'NETWORK'});};
  await port.resolve(first,{combine:chosen=>chosen}).catch(()=>{});server.gate=null;
  await port.resolve(second,{combine:chosen=>chosen});await port.flush();
  const saved=server.record('acc-a'),name=`${first} → ${second} (${when})`;
  assert.deepEqual([saved.tutor?.selected??null,saved.later??null],second==='local'?['yuzu',null]:[null,'다른 기기'],name);assert.equal(port.status().pending,0,name);
 }
});
test('고르다 끊김: 서버 기록을 받다가 끊겨 아무것도 고르지 못한 사이 같은 기기의 다른 통로가 고르고 튜터를 또 바꿨으면, 다시 「계정」을 눌러도 그 새 초안을 지우지 않고 보낸다',async t=>{
 const server=accountServer(),storage=memory();server.put('acc-a',now=>now);
 const open=async()=>{const port=await createLifeProgressPort({accountId:'acc-a',storage,guard:()=>{},target:{navigator:{locks:storage.locks}},client:server.client('acc-a')});t.after(()=>port.dispose());return {port,progress:createLifeProgress({storage:port.storage,owner:'acc-a',mode:'account',getSaveStatus:port.status})};};
 const a=await open(),b=await open(),combine=chosen=>chosen;
 server.put('acc-a',now=>({...now,later:'다른 기기'}));a.progress.selectTutor('yuzu');await assert.rejects(a.port.retry(),{code:'REVISION_CONFLICT'});
 server.gate=async({kind})=>{if(kind==='load')throw Object.assign(Error('NETWORK'),{code:'NETWORK'});};
 await assert.rejects(a.port.resolve('remote',{combine}),{code:'NETWORK'});server.gate=null;
 assert.equal(a.port.status().pending,1,'아무것도 고르지 못했다');assert.equal(server.record('acc-a').tutor?.selected??null,null);
 // 같은 기기의 다른 통로가 그 갈림을 고르고, 고른 기록을 다시 세운 화면에서 튜터를 또 바꿨다(보낼 목록에 새 초안이 있다)
 await assert.rejects(b.port.retry(),{code:'REVISION_CONFLICT'});await b.port.resolve('remote',{combine});
 const fresh=createLifeProgress({storage:b.port.storage,owner:'acc-a',mode:'account',getSaveStatus:b.port.status});fresh.selectTutor('noya');assert.equal(a.port.status().pending,1);
 assert.equal((await a.port.resolve('remote',{combine})).pending,0);
 const saved=server.record('acc-a');assert.deepEqual([saved.tutor?.selected,saved.later],['noya','다른 기기'],'다른 통로의 새 초안이 그대로 계정에 닿는다');
});
test('고르다 끊김: 「이 기기」를 누르고 서버 기록을 기다리는 사이 같은 기기의 다른 통로가 갈림을 고르고 다음 진도까지 보냈으면, 옛 초안을 되살려 그 진도를 덮지 않는다',async t=>{
 const server=accountServer(),storage=memory();server.put('acc-a',now=>now);
 let wait=null;const real=server.client('acc-a'),slow={mutate:body=>real.mutate(body),load:async()=>{if(wait)await wait.promise;return real.load();}};
 const open=async client=>{const port=await createLifeProgressPort({accountId:'acc-a',storage,guard:()=>{},target:{navigator:{locks:storage.locks}},client});t.after(()=>port.dispose());return {port,progress:createLifeProgress({storage:port.storage,owner:'acc-a',mode:'account',getSaveStatus:port.status})};};
 const a=await open(slow),b=await open(real),combine=chosen=>chosen;
 server.put('acc-a',now=>({...now,later:'다른 기기'}));a.progress.selectTutor('yuzu');await assert.rejects(a.port.retry(),{code:'REVISION_CONFLICT'});   // 옛 초안
 wait=Promise.withResolvers();const picking=follow(a.port.resolve('local',{combine}));await settled();assert.equal(picking.done,false,'a는 서버 기록을 기다린다');
 // 그사이 같은 기기의 b가 그 갈림을 고르고, 고른 기록을 다시 세운 화면에서 다음 진도를 보냈다
 await assert.rejects(b.port.retry(),{code:'REVISION_CONFLICT'});await b.port.resolve('remote',{combine});
 createLifeProgress({storage:b.port.storage,owner:'acc-a',mode:'account',getSaveStatus:b.port.status}).selectTutor('noya');await b.port.flush();
 const answer=wait;wait=null;answer.resolve();await picking.end;assert.equal(picking.error,null);await a.port.flush();
 const saved=server.record('acc-a');assert.deepEqual([saved.tutor?.selected,saved.later],['noya','다른 기기'],'옛 초안이 다음 진도를 덮지 않는다');assert.equal(a.port.status().pending,0);
});
test('고르다 끊김: 고른 값이 계정에 닿은 뒤 이어 보내다 끊겼고 그사이 같은 기기의 다른 창이 새 초안을 남겼으면, 다시 「계정」을 눌러도 그 새 초안을 고르기로 덮지 않고 보낸다',async t=>{
 const server=accountServer(),storage=memory();server.put('acc-a',now=>now);
 const open=async()=>{const port=await createLifeProgressPort({accountId:'acc-a',storage,guard:()=>{},target:{navigator:{locks:storage.locks}},client:server.client('acc-a')});t.after(()=>port.dispose());return {port,progress:createLifeProgress({storage:port.storage,owner:'acc-a',mode:'account',getSaveStatus:port.status})};};
 const a=await open(),b=await open(),combine=chosen=>chosen;
 server.put('acc-a',now=>({...now,later:'다른 기기'}));a.progress.selectTutor('yuzu');await assert.rejects(a.port.retry(),{code:'REVISION_CONFLICT'});
 // a가 고른 값 C를 보내는 동안 같은 기기의 b 화면이 튜터를 또 바꾸고(새 초안 N) 닫혔다. C는 계정에 닿고, 이어 N을 보내다 끊긴다
 let go=null,sends=0;server.gate=async({kind})=>{if(kind!=='mutate')return;sends++;if(sends===1)await new Promise(resolve=>{go=resolve;});else if(sends===2)throw Object.assign(Error('NETWORK'),{code:'NETWORK'});};
 const picking=follow(a.port.resolve('local',{combine}));await settled();assert.equal(picking.done,false,'a는 고른 값을 보내는 중이다');
 createLifeProgress({storage:b.port.storage,owner:'acc-a',mode:'account',getSaveStatus:b.port.status}).selectTutor('noya');b.port.dispose();
 go();await picking.end;server.gate=null;assert.equal(picking.error?.code,'NETWORK','a의 보내기는 끊겼다');assert.equal(server.record('acc-a').tutor.selected,'yuzu','고른 값 C는 계정에 닿았다');
 assert.equal((await a.port.resolve('remote',{combine})).pending,0);
 assert.equal(server.record('acc-a').tutor.selected,'noya','다른 창의 새 초안이 그대로 계정에 닿는다');
});
test('고르지 않은 쪽: 합칠 것 없이 「계정」을 골라도, 고르기 전에 읽은 초안 위에 쓰는 화면은 계정 기록의 지원서를 덮지 못하고 갈린다',async t=>{
 const server=accountServer(),storage=memory();server.put('acc-a',now=>now);
 const port=await createLifeProgressPort({accountId:'acc-a',storage,guard:()=>{},target:{},client:server.client('acc-a')});t.after(()=>port.dispose());
 const screen=createLifeProgress({storage:port.storage,owner:'acc-a',mode:'account',getSaveStatus:port.status});   // 다시 세우기 전까지 떠 있는 화면
 server.put('acc-a',now=>({...now,season1:{version:1,ep1DoneAt:2000,team:'noctin',addr:'선배'}}));   // 다른 기기가 지원서를 냈다
 screen.selectTutor('yuzu');await assert.rejects(port.retry(),{code:'REVISION_CONFLICT'});   // 이 화면은 지원서 없는 초안을 적었다
 await port.resolve('remote',{combine:chosen=>chosen});assert.equal(server.record('acc-a').season1?.team,'noctin');   // 합칠 것이 없다
 screen.setDisplayLanguage('en');await assert.rejects(port.retry(),{code:'REVISION_CONFLICT'},'고르기 전에 읽은 초안 위에 쓴 것은 갈린다');
 const saved=server.record('acc-a');assert.deepEqual([saved.season1?.team,saved.display?.language??null],['noctin',null],'계정 기록의 지원서가 남는다');
});
test('받지 않은 기록: 다른 놀이의 초안 때문에 갈려 있으면 생활 기록 고르기는 REVISION_CONFLICT로 멈추고 그 놀이 초안을 건드리지 않는다',async t=>{
 const server=accountServer(),storage=memory();server.put('acc-a',now=>({...now,later:'서버'}));
 const port=await createLifeProgressPort({accountId:'acc-a',storage,guard:()=>{},target:{},client:server.client('acc-a')});t.after(()=>port.dispose());
 const progress=createLifeProgress({storage:port.storage,owner:'acc-a',mode:'account',getSaveStatus:port.status});
 server.refuse='PLAY_DATA_TOO_LARGE';progress.selectTutor('mongle');await port.retry();server.refuse=null;assert.equal(port.status().rejected,1);
 // 같은 기기의 바람 달리기가 묵은 앞값으로 제 기록을 적었는데, 그사이 다른 기기가 그 기록을 바꿨다
 const WIND='synk.windrun.best',game=createWorldPlayHost({accountId:'acc-a',client:server.client('acc-a'),guard(){},storage});t.after(()=>game.stop());await game.ready();
 await server.client('acc-a').mutate({id:'other-device',action:'progress',changes:[{key:WIND,previous:null,value:'{"best":9}'}]});
 game.storage().setItem(WIND,'{"best":3}');await assert.rejects(port.retry(),{code:'REVISION_CONFLICT'});
 assert.deepEqual([port.status().pending,port.status().rejected],[0,1],'생활 기록 초안은 없고 받지 않은 기록만 있다');
 const before=JSON.stringify([...storage.map]),saved=JSON.stringify(server.record('acc-a'));
 let calls=0;const combine=chosen=>{calls++;return chosen;},stored=()=>{calls++;};
 for(const choice of ['remote','local'])await assert.rejects(port.resolve(choice,{combine,stored}),{code:'REVISION_CONFLICT'},choice);
 assert.equal(calls,0,'합치거나 적지 않는다');assert.equal(JSON.stringify([...storage.map]),before,'그 놀이 초안도 받지 않은 기록도 그대로다');
 assert.equal(JSON.stringify(server.record('acc-a')),saved);assert.equal(port.status().rejected,1);
 // 그 놀이에서 먼저 고르면 생활 기록을 고를 수 있다
 await game.resolve('remote');await port.retry();await port.resolve('remote',{combine,stored});assert.equal(port.status().rejected,0);assert.equal(calls,2);
});
test('받지 않은 기록: 고른 뒤 다시 세우기 전의 옛 화면이 옛 상태를 저장해도 합친 글을 덮지 못하고 갈린다',async t=>{
 for(const choice of ['local','remote']){
  const server=accountServer(),storage=memory();server.put('acc-a',now=>({...now,later:'서버'}));
  const port=await createLifeProgressPort({accountId:'acc-a',storage,guard:()=>{},target:{},client:server.client('acc-a')});t.after(()=>port.dispose());
  const screen=createLifeProgress({storage:port.storage,owner:'acc-a',mode:'account',getSaveStatus:port.status});   // 고르기 전부터 떠 있던 화면
  server.refuse='PLAY_DATA_TOO_LARGE';screen.selectTutor('mongle');await port.retry();server.refuse=null;assert.equal(port.status().rejected,1,choice);
  await port.resolve(choice,{combine:chosen=>JSON.stringify({...JSON.parse(chosen),folded:choice})});
  assert.equal(server.record('acc-a').folded,choice,'합친 글이 계정에 닿았다');assert.equal(port.status().rejected,0,choice);
  screen.setDisplayLanguage('en');   // 그 화면은 고르기 전에 읽은 기록 위에 저장한다
  await assert.rejects(port.retry(),{code:'REVISION_CONFLICT'},choice);
  assert.equal(server.record('acc-a').folded,choice,'합친 글을 덮지 못한다');assert.equal(port.status().phase,'conflict',choice);
 }
});
test('받지 않은 기록: 정리 열쇠를 적지 못하면 아무것도 적지 않고 stored도 부르지 않으며, 고른 값을 적지 못하면 정리 열쇠를 되돌린다',async t=>{
 const server=accountServer(),storage=memory();server.put('acc-a',now=>({...now,later:'서버'}));
 const port=await createLifeProgressPort({accountId:'acc-a',storage,guard:()=>{},target:{},client:server.client('acc-a')});t.after(()=>port.dispose());
 const progress=createLifeProgress({storage:port.storage,owner:'acc-a',mode:'account',getSaveStatus:port.status});
 server.refuse='PLAY_DATA_TOO_LARGE';progress.selectTutor('mongle');await port.retry();server.refuse=null;assert.equal(port.status().rejected,1);
 const resolvedKey=`${LIFE_PROGRESS_KEY}:resolved:acc-a`,drafts=()=>[...storage.map.keys()].filter(key=>key.includes(':pending:')),saved=JSON.stringify(server.record('acc-a'));
 let stored=0;const options={combine:chosen=>JSON.stringify({...JSON.parse(chosen),folded:true}),stored:()=>{stored++;}};
 for(const choice of ['local','remote'])for(const [where,full] of [['정리 열쇠',':resolved:'],['고른 값',':pending:']]){
  const name=`${choice}, ${where}에서 막힘`;
  storage.full=full;await assert.rejects(port.resolve(choice,options),{code:'QUOTA'},name);storage.full=false;
  assert.deepEqual(drafts(),[],`${name}: 고른 값이 보낼 목록에 남지 않는다`);assert.equal(storage.getItem(resolvedKey),null,`${name}: 정리 열쇠가 남지 않는다`);
  assert.equal(stored,0,name);assert.equal(port.status().rejected,1,name);assert.equal(JSON.stringify(server.record('acc-a')),saved,name);
 }
 await port.resolve('local',options);assert.equal(stored,1);assert.equal(port.status().rejected,0);assert.deepEqual([server.record('acc-a').tutor.selected,server.record('acc-a').folded],['mongle',true]);
});
/* ── 고르기는 서버 기록을 받은 뒤 호스트가 정한다(통로 설계 검토 C, E2~E6) ── */
// 한 기기(같은 저장소와 잠금)의 생활 기록 통로. client를 주면 그 통로만 그것으로 서버와 말한다
const onDevice=(t,server,storage)=>async(client=server.client('acc-a'))=>{
 const port=await createLifeProgressPort({accountId:'acc-a',storage,guard:()=>{},target:{navigator:{locks:storage.locks}},client});t.after(()=>port.dispose());
 return {port,progress:createLifeProgress({storage:port.storage,owner:'acc-a',mode:'account',getSaveStatus:port.status})};
};
// 같은 기기의 다른 창 b가 갈림을 「계정」으로 고르고, 고른 기록을 다시 세운 화면에서 튜터를 바꿔 새 초안 N을 남긴 채 보내기 전에 닫힌다
async function pickAndLeave(b){
 await assert.rejects(b.port.retry(),{code:'REVISION_CONFLICT'});await b.port.resolve('remote',{combine:chosen=>chosen});
 createLifeProgress({storage:b.port.storage,owner:'acc-a',mode:'account',getSaveStatus:b.port.status}).selectTutor('noya');b.port.dispose();
}
test('고르기: 다른 창이 갈림을 고른 뒤 남긴 새 초안이 첫 누름 전부터 있으면, 「계정」을 눌러도 그 초안은 고르지 않고 보낸다',async t=>{
 const server=accountServer(),storage=memory();server.put('acc-a',now=>now);const open=onDevice(t,server,storage),a=await open(),b=await open();
 server.put('acc-a',now=>({...now,later:'다른 기기'}));a.progress.selectTutor('yuzu');await assert.rejects(a.port.retry(),{code:'REVISION_CONFLICT'});   // a와 b가 초안 L로 갈렸다
 await pickAndLeave(b);assert.deepEqual([a.port.status().phase,a.port.status().pending],['conflict',1],'a는 아직 갈림을 보고 있고 보낼 목록에는 N이 있다');
 assert.equal((await a.port.resolve('remote',{combine:chosen=>chosen})).pending,0);
 assert.deepEqual([server.record('acc-a').tutor?.selected,server.record('acc-a').later],['noya','다른 기기'],'N이 그대로 계정에 닿는다');
});
test('고르기: 「계정」을 누르고 서버 기록을 기다리는 사이 다른 창이 갈림을 풀고 새 초안을 남겼으면(아직 보내지 않음), 그 초안을 지우지 않고 보낸다',async t=>{
 const server=accountServer(),storage=memory();server.put('acc-a',now=>now);const open=onDevice(t,server,storage);
 let wait=null;const real=server.client('acc-a'),a=await open({mutate:body=>real.mutate(body),load:async()=>{if(wait)await wait.promise;return real.load();}}),b=await open();
 server.put('acc-a',now=>({...now,later:'다른 기기'}));a.progress.selectTutor('yuzu');await assert.rejects(a.port.retry(),{code:'REVISION_CONFLICT'});
 wait=Promise.withResolvers();const picking=follow(a.port.resolve('remote',{combine:chosen=>chosen}));await settled();assert.equal(picking.done,false,'a는 서버 기록을 기다린다');
 await pickAndLeave(b);
 const answer=wait;wait=null;answer.resolve();await picking.end;assert.equal(picking.error,null);
 assert.deepEqual([server.record('acc-a').tutor?.selected,server.record('acc-a').later],['noya','다른 기기'],'기다리는 사이 생긴 N이 그대로 계정에 닿는다');assert.equal(a.port.status().pending,0);
});
test('고르기: 「계정」을 골라 합친 값 C를 보내다 끊긴 뒤 다른 창이 C 위에 새 초안을 남겼으면, 다시 「계정」을 눌러 C와 그 초안이 함께 보내진다',async t=>{
 const server=accountServer(),storage=memory();server.put('acc-a',now=>now);const open=onDevice(t,server,storage),a=await open(),b=await open(),combine=chosen=>JSON.stringify({...JSON.parse(chosen),folded:true});
 server.put('acc-a',now=>({...now,later:'다른 기기'}));a.progress.selectTutor('yuzu');await assert.rejects(a.port.retry(),{code:'REVISION_CONFLICT'});
 server.gate=async({kind})=>{if(kind==='mutate'){server.gate=null;throw Object.assign(Error('NETWORK'),{code:'NETWORK'});}};
 await assert.rejects(a.port.resolve('remote',{combine}),{code:'NETWORK'});assert.equal(server.record('acc-a').folded,undefined,'합친 값 C는 아직 계정에 닿지 않았다');
 createLifeProgress({storage:b.port.storage,owner:'acc-a',mode:'account',getSaveStatus:b.port.status}).selectTutor('noya');b.port.dispose();   // b가 C를 읽고 튜터를 바꿔 N을 남기고 닫혔다
 assert.equal((await a.port.resolve('remote',{combine})).pending,0);
 const saved=server.record('acc-a');assert.deepEqual([saved.folded,saved.tutor?.selected,saved.later],[true,'noya','다른 기기'],'C와 N이 함께 닿는다');
});
test('고르기: 끊긴 사이 쌓인 다른 놀이 기록만 갈리면, 생활 기록 창의 고르기는 그 놀이 초안을 건드리지 않고 알리며 생활 초안을 남기고, 놀이 판의 고르기는 그 놀이 초안만 골라 생활 초안을 보낸다',async t=>{
 const WIND='synk.windrun.best',server=accountServer(),storage=memory();server.put('acc-a',now=>now);const link={down:false},a=await onDevice(t,server,storage)(server.client('acc-a',link));
 const game=createWorldPlayHost({accountId:'acc-a',client:server.client('acc-a',link),guard(){},storage,locks:storage.locks});t.after(()=>game.stop());await game.ready();
 link.down=true;game.storage().setItem(WIND,'{"best":3}');a.progress.selectTutor('yuzu');   // 끊긴 채 바람 달리기 기록 W와 생활 초안 N이 차례로 쌓였다
 await server.client('acc-a').mutate({id:'other-device',action:'progress',changes:[{key:WIND,previous:null,value:'{"best":9}'}]});   // 그사이 다른 기기가 바람 달리기 기록을 바꿨다
 link.down=false;await assert.rejects(a.port.retry(),{code:'REVISION_CONFLICT'});assert.equal(a.port.status().pending,1,'생활 초안 N은 이어진다');
 const drafts=()=>JSON.stringify([...storage.map].filter(([key])=>key.includes(':pending:'))),before=drafts();
 await assert.rejects(a.port.resolve('remote',{combine:chosen=>chosen}),{code:'REVISION_CONFLICT',message:/다른 놀이의 기록이 갈려 있어요/});
 assert.equal(drafts(),before,'생활 기록 창의 고르기는 W도 N도 건드리지 않는다');assert.equal(server.record('acc-a').tutor?.selected??null,null);
 await game.resolve('remote');
 assert.equal(server.record('acc-a').tutor?.selected,'yuzu','놀이 판에서 W만 고르고 N은 그대로 보낸다');assert.equal(JSON.parse(drafts()).length,0);
});
test('고르기: 호스트 길에서 보낸 초안을 서버가 그 자리에서 받지 않으면, 그 고름을 새로 받지 않은 기록에 쓰지 않고 그 기록이 그대로 남는다',async t=>{
 const server=accountServer(),storage=memory();server.put('acc-a',now=>now);const open=onDevice(t,server,storage),a=await open(),b=await open();
 server.put('acc-a',now=>({...now,later:'다른 기기'}));a.progress.selectTutor('yuzu');await assert.rejects(a.port.retry(),{code:'REVISION_CONFLICT'});   // a는 갈림을 보고 있다
 await pickAndLeave(b);server.refuse='PLAY_DATA_TOO_LARGE';let calls=0;
 const status=await a.port.resolve('remote',{combine:chosen=>{calls++;return chosen;},stored:()=>{calls++;}});server.refuse=null;
 assert.equal(status.rejected,1,'방금 받지 않은 기록이 그대로 남아 학생이 다시 고른다');assert.equal(calls,0,'그 기록에 고름을 쓰지 않는다');
 assert.equal(storage.getItem(`${LIFE_PROGRESS_KEY}:resolved:acc-a`),null);assert.equal(server.record('acc-a').tutor?.selected??null,null);
});
/* ── 여섯째 검수: 어느 초안을 고르나 ── */
const WIND='synk.windrun.best',TALK='synk.talk-rally.v1';
const gameOn=async(t,server,storage,client=server.client('acc-a'))=>{const game=createWorldPlayHost({accountId:'acc-a',client,guard(){},storage,locks:storage.locks});t.after(()=>game.stop());await game.ready().catch(()=>{});return game;};
const otherDevice=(server,key,previous,value)=>server.client('acc-a').mutate({id:`other-${key}-${value}`,action:'progress',changes:[{key,previous,value}]});
const nowAt=async(server,key)=>(await server.client('acc-a').load()).state.records[key]??null;
test('고르기: 다른 놀이 갈림으로 막힌 사이 두 창이 같은 서버 값에서 생활 기록을 저마다 고쳤으면, 「이 기기」를 골라 모두 고를 때 둘을 함께 골라 고른 값이 저장된다',async t=>{
 const server=accountServer(),storage=memory();server.put('acc-a',now=>now);const open=onDevice(t,server,storage),a=await open(),b=await open(),game=await gameOn(t,server,storage);   // 두 창이 같은 서버 값 A를 읽었다
 await otherDevice(server,WIND,null,'{"best":9}');
 game.storage().setItem(WIND,'{"best":3}');a.progress.selectTutor('yuzu');b.progress.selectTutor('noya');   // 다른 놀이의 묵은 초안 W 뒤에 A→B, A→C가 쌓였다
 await assert.rejects(a.port.retry(),{code:'REVISION_CONFLICT'});   // W가 갈려 보낼 목록이 막혔다
 assert.equal((await a.port.resolve('local',{combine:chosen=>chosen,all:true})).pending,0,'고른 쓰기가 다시 갈리지 않는다');
 assert.equal(server.record('acc-a').tutor.selected,'noya','고른 값(이 기기의 마지막 값)이 저장된다');assert.equal(await nowAt(server,WIND),'{"best":3}');
});
test('고르기: 서버 값 A 위에 A→B 초안이 있는데 다른 창의 묵은 초안이 X에서 A로 쓰면, 그 묵은 초안은 이미 닿은 것이 아니라 갈린 초안이다',async t=>{
 const server=accountServer(),storage=memory();
 await otherDevice(server,WIND,null,'{"best":0}');await otherDevice(server,TALK,null,'{"n":0}');   // 서버 값 X
 const stale=await gameOn(t,server,storage),old=stale.storage();old.getItem(WIND);old.getItem(TALK);   // 묵은 창이 X를 읽었다
 await otherDevice(server,WIND,'{"best":0}','{"best":1}');await otherDevice(server,TALK,'{"n":0}','{"n":1}');   // 다른 기기가 A로 바꿨다
 const fresh=await gameOn(t,server,storage);
 old.setItem(TALK,'{"n":5}');fresh.storage().setItem(WIND,'{"best":2}');old.setItem(WIND,'{"best":1}');   // 묵은 창의 갈린 초안이 보낼 목록을 막는 사이 A→B와 묵은 창의 X→A가 쌓였다
 await assert.rejects(fresh.retry(),{code:'REVISION_CONFLICT'});
 assert.deepEqual(fresh.conflicts().sort(),[TALK,WIND].sort(),'X→A도 갈린 초안이다');
 await fresh.resolve('remote');assert.equal(fresh.status().phase,'synced','고른 뒤 다시 갈리지 않는다');assert.equal(await nowAt(server,WIND),'{"best":1}');
});
test('고르다 끊김: 고른 값 W1을 보내다 끊기고 그 위에 다른 창의 초안 N1이 쌓인 뒤 반대쪽을 누르면, W1과 N1을 함께 다시 골라 다시 갈리지 않는다',async t=>{
 const server=accountServer(),storage=memory();server.put('acc-a',now=>now);const open=onDevice(t,server,storage),a=await open(),b=await open(),combine=chosen=>chosen;
 server.put('acc-a',now=>({...now,later:'다른 기기'}));a.progress.selectTutor('yuzu');await assert.rejects(a.port.retry(),{code:'REVISION_CONFLICT'});
 server.gate=async({kind})=>{if(kind==='mutate'){server.gate=null;throw Object.assign(Error('NETWORK'),{code:'NETWORK'});}};
 await assert.rejects(a.port.resolve('local',{combine}),{code:'NETWORK'});   // 「이 기기」의 쓰기 W1을 보내다 끊겼다
 createLifeProgress({storage:b.port.storage,owner:'acc-a',mode:'account',getSaveStatus:b.port.status}).selectTutor('noya');b.port.dispose();   // 그 위에 같은 기기의 다른 창이 N1을 남기고 닫혔다
 const status=await a.port.resolve('remote',{combine});
 assert.deepEqual([status.phase,status.pending],['synced',0],'다시 갈리지 않는다');
 const saved=server.record('acc-a');assert.deepEqual([saved.tutor?.selected??null,saved.later],[null,'다른 기기'],'마지막에 고른 계정 기록이 남는다');
});
test('고르다 끊김: 모두 고르다 끊긴 뒤 생활 기록 창에서 반대쪽을 누르면, 앞서 고른 다른 놀이의 쓰기는 다시 고르지 않고 그대로 보낸다',async t=>{
 const server=accountServer(),storage=memory();server.put('acc-a',now=>now);const a=await onDevice(t,server,storage)(),game=await gameOn(t,server,storage),combine=chosen=>chosen;
 await otherDevice(server,WIND,null,'{"best":9}');server.put('acc-a',now=>({...now,later:'다른 기기'}));   // 다른 기기가 두 기록을 모두 바꿨다
 game.storage().setItem(WIND,'{"best":3}');a.progress.selectTutor('yuzu');await assert.rejects(a.port.retry(),{code:'REVISION_CONFLICT'});   // 이 기기의 두 초안이 모두 갈렸다
 server.gate=async({kind})=>{if(kind==='mutate'){server.gate=null;throw Object.assign(Error('NETWORK'),{code:'NETWORK'});}};
 await assert.rejects(a.port.resolve('local',{combine,all:true}),{code:'NETWORK'});assert.equal(a.port.choosing(),true,'놀이 판에서 「이 기기」로 모두 골라 보내다 끊겼다');
 await a.port.resolve('remote',{combine});   // 생활 기록 창에서 반대쪽을 누른다
 assert.deepEqual([server.record('acc-a').tutor?.selected??null,server.record('acc-a').later],[null,'다른 기기'],'생활 기록은 마지막에 고른 계정 기록이다');
 assert.equal(await nowAt(server,WIND),'{"best":3}','앞서 고른 바람 달리기 기록은 그대로 보낸다');
});
test('고르기: 다른 놀이의 가져오기 초안이 보낼 목록에 있어도, 생활 기록 창에서 「이 기기」를 고르면 가져오기 때문에 막히지 않고 생활 기록만 고른다',async t=>{
 const server=accountServer(),storage=memory();server.put('acc-a',now=>now);
 const real=server.client('acc-a'),client={load:()=>real.load(),mutate:async body=>{if(body.action==='import')throw Object.assign(Error('IMPORT_CONFLICT'),{code:'IMPORT_CONFLICT'});return real.mutate(body);}};   // 계정에 이미 기록이 있어 가져오기는 받지 않는다
 const a=await onDevice(t,server,storage)(client),combine=chosen=>chosen;
 storage.setItem('synk.play.account.v1:acc-a:pending:import-1',JSON.stringify({accountId:'acc-a',at:1,body:{id:'import-1',action:'import',expected_revision:0,state:{wallet:emptyPlayState().wallet,records:{}}}}));   // 생활 기록 창이 떠 있는 사이 놀이가 손님 때의 기록을 가져오려고 적은 초안
 server.put('acc-a',now=>({...now,later:'다른 기기'}));a.progress.selectTutor('yuzu');await assert.rejects(a.port.retry(),{code:'IMPORT_CONFLICT'});
 await assert.rejects(a.port.resolve('local',{combine}),{code:'IMPORT_CONFLICT'},'고른 값은 적혔고, 보내기는 앞선 가져오기에서 막힌다');
 assert.equal(a.port.choosing(),true,'생활 기록의 「이 기기」 고름이 적혔다');
 const game=await gameOn(t,server,storage,client);await game.resolve('remote');   // 가져오기는 그 놀이에서 고른다
 assert.equal(server.record('acc-a').tutor?.selected,'yuzu','생활 기록에서 고른 값이 계정에 닿는다');
});
/* ── 「계정」으로 쓰기 없이 지운 이 기기 값(카본 store-e3 A1①) ── */
// 놀이 열쇠 K(바람 달리기)의 서버 값은 S인데 이 기기 초안 S0→L이 갈렸고, 그 뒤에 다른 열쇠(말 주고받기)의 보낼 초안이 하나 있다
async function tornGame(t){
 const server=accountServer(),storage=memory();
 await otherDevice(server,WIND,null,'{"best":0}');const game=await gameOn(t,server,storage);   // 이 기기는 S0을 읽었다
 await otherDevice(server,WIND,'{"best":0}','{"best":9}');   // 다른 기기가 S로 바꿨다
 const own=game.storage();own.setItem(WIND,'{"best":3}');own.setItem(TALK,'{"n":1}');
 await assert.rejects(game.flush(),{code:'REVISION_CONFLICT'});assert.equal(game.status().pending,2);
 return {server,game,own};
}
const cutNextSend=server=>{server.gate=async({kind})=>{if(kind==='mutate'){server.gate=null;throw Object.assign(Error('NETWORK'),{code:'NETWORK'});}};};
test('고르다 끊김: 「계정」을 골라 쓰기 없이 이 기기 초안을 지운 뒤 보내다 끊기면, 「이 기기」를 다시 눌러 그 값이 계정에 닿는다',async t=>{
 const {server,game}=await tornGame(t);cutNextSend(server);
 await assert.rejects(game.resolve('remote'),{code:'NETWORK'});
 assert.deepEqual([game.status().pending,game.choosing()],[1,true],'K의 초안은 쓰기 없이 지웠고 다른 열쇠의 초안을 보내다 끊겼다. 고르기는 아직 끝나지 않았다');
 await game.resolve('local');
 assert.deepEqual([await nowAt(server,WIND),await nowAt(server,TALK)],['{"best":3}','{"n":1}'],'마지막에 고른 이 기기 값 L이 계정에 닿는다');
 assert.deepEqual([game.status().pending,game.choosing()],[0,false]);
});
test('고르다 끊김: 「계정」을 고른 뒤 그 열쇠에 새 초안이 쌓였으면, 「이 기기」를 눌러도 지운 값을 되살리지 않고 새 초안이 이어 간다',async t=>{
 const {server,game,own}=await tornGame(t);cutNextSend(server);
 await assert.rejects(game.resolve('remote'),{code:'NETWORK'});
 own.setItem(WIND,'{"best":5}');   // 같은 화면이 고른 계정 값 S 위에 새 기록 N을 적었다
 await game.resolve('local');
 assert.equal(await nowAt(server,WIND),'{"best":5}','새 초안이 이어 가고 지운 값 L은 되살아나지 않는다');assert.deepEqual([game.status().phase,game.status().pending,game.choosing()],['synced',0,false]);
});
test('고르기: 「계정」을 고른 뒤 보낼 목록을 끝까지 보냈으면, 「이 기기」를 눌러도 지운 값을 되살리지 않고 고르는 중도 아니다',async t=>{
 const {server,game}=await tornGame(t);
 assert.equal((await game.resolve('remote')).pending,0);assert.equal(game.choosing(),false,'고르기가 끝났다');
 await game.resolve('local');
 assert.deepEqual([await nowAt(server,WIND),await nowAt(server,TALK)],['{"best":9}','{"n":1}'],'계정 값 S가 그대로다');assert.equal(game.choosing(),false);
});
test('peek은 견줄 앞값을 옮기지 않는다: 본 뒤에도 묵은 창의 쓰기는 다른 기기의 기록을 덮지 못하고 갈린다',async t=>{
 const server=accountServer(),port=await portOf(server);t.after(()=>port.dispose());const progress=progressOf(port);
 progress.setArrival(student());await port.flush();
 server.put('acc-a',now=>({...now,later:'다른 기기'}));await port.retry();
 assert.equal(port.peek().later,'다른 기기');
 progress.setArrival({lights:9});await assert.rejects(port.flush(),{code:'REVISION_CONFLICT'});
 assert.equal(port.status().phase,'conflict');assert.equal(server.record('acc-a').later,'다른 기기');
 await settled();
});
