// SYNK LEVEL 4화와 5화의 저장 통로(장 261219-LIFE-seoul-drama-ep4-5-play 「누가 언제 여나」, 「통로와 저장」, 시험 계획의 「통로와 저장소」, 계약 3절).
// 3화까지의 통로는 season1-host.test.mjs, season1-host-ep3.test.mjs, season1-windows.test.mjs가 그대로 본다. 여기는 4화와 5화를 열기, 장면 끝 저장,
// 마침의 결과, 다시 해도 바뀌지 않는 처음 연 때와 마친 때, 처음 마칠 때 한 번만 나가는 world_ep4_done과 world_ep5_done, 5화 문 넷의 차례와 거절과 충돌을 본다.
// 오리진 성과보고의 권한 확인 셋:
//   (가) 저장 중의 두 번째 실행과 강제 중단 → 「겹친 부름」, 「강제 중단」 시험
//   (나) 완료 직전과 직후의 시간 한도 → 「시간 한도」 시험
//   (다) 경로 대소문자나 연결 폴더로 같은 기록을 두 번 처리하는 일 → 해당 없음. 이 통로의 기록은 파일 경로가 아니라 계정 id를 열쇠로 한
//        생활 기록(localStorage 한 칸과 계정 서버 한 줄)이라, 같은 기록에 이르는 다른 경로가 없다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {불변식어김,진도칸읽기,방장면줄,오화다음} from '../../drama/s1/진도기록.mjs';
import {고를멤버색} from '../../drama/s1/인물표.mjs';
import {모범대사만들기,오화방} from '../../drama/s1/화면조각/본보기기록.mjs';
import {CALL_CELLS} from '../../../tools/lib/드라마판정.mjs';
import {ROOM5,roomModel} from '../season1-host.mjs';
import {accountServer,openWindow,seed,split,settled,follow,holdReply,memory} from './season1-fixture.mjs';

const EP4='s1e04',EP5='s1e05',DONE4=['world_ep4_done'],DONE5=['world_ep5_done'];
const IS=(state,scene=null,reason=null)=>({state,scene,reason});
// 2화를 마친 학생(지원서 선배와 noctin, 첫 오디션 아이돌, 1급과 2급 응시 기록 없음)에 3화, 4화를 차례로 마친 칸.
const EP2_DONE={ep1DoneAt:2000,team:'noctin',addr:'선배',epOpen:{s1e02:3000},epDone:{s1e02:4000},firstAudition:{dream:'idol',at:3500},runsOver:[2900]};
const EP3_DONE={...EP2_DONE,epOpen:{...EP2_DONE.epOpen,s1e03:5000},epDone:{...EP2_DONE.epDone,s1e03:6000},runsOver:[4900,2900]};
const EP4_DONE={...EP3_DONE,epOpen:{...EP3_DONE.epOpen,s1e04:7000},epDone:{...EP3_DONE.epDone,s1e04:8000},runsOver:[6900,4900,2900]};
const kept=storage=>[...storage.map.keys()].filter(key=>key.includes('season1.kept'));
const joinOf=win=>{const s=진도칸읽기(win.progress.arrival());return {door:s.door,auditionDoor:s.auditionDoor,roomInvite:s.roomInvite,room:s.roomScenes['s1e05.room']??null,color:s.memberColor,lines:s.room.length,auditions:s.auditions.length};};
/** 5화의 때는 연 때, 방 초대, 방 첫 대화, 마침 차례다(아직 없는 것은 건너뛴다). */
const inOrder=(s,label)=>{const times=[s.epOpen.s1e05,s.roomInvite,s.roomScenes['s1e05.room'],s.epDone.s1e05].filter(at=>at!=null);assert.ok(times.length>2&&times.every((at,i)=>!i||times[i-1]<=at),`${label} ${times}`);};
async function account(t,over={},season=EP4_DONE,options={}){
 const server=seed(accountServer(),over,season),win=await openWindow({server,...options});t.after(()=>win.close());
 return Object.assign(win,{saved:()=>server.record('acc-a')});
}
/** 그 화를 열고 정한 장면 앞까지 간다. */
async function upTo(win,ep,scene){
 const story=win.season.story(ep),opened=await story.open();assert.equal(opened.ok,true,JSON.stringify(opened));
 for(let at=opened.run.scene;at<scene;at++)assert.deepEqual(await story.sceneEnd({scene:at}),{ok:true});
 return {...story,opened};   // 통로는 얼려 있어 펼친 사본에 연 답을 붙인다
}
/** 5화를 합격 전화(5번 장면)까지 가서 합격을 적고, 7번 장면의 방까지 마친다. 아이돌 문이면 멤버 색도 고른다. 8번 장면 앞에서 멈춘다. */
async function through7(win,{color=null}={}){
 const story=await upTo(win,EP5,5),passed=await story.pass();assert.equal(passed.ok,true,JSON.stringify(passed));
 for(const scene of [5,6])assert.deepEqual(await story.sceneEnd({scene}),{ok:true});
 assert.deepEqual(await story.roomInvite(),{ok:true});
 assert.deepEqual(await story.roomDone({model:{'s1e05-8':'받아 적은 답'}}),{ok:true});
 if(passed.door==='idol')assert.deepEqual(await story.memberColor(color??고를멤버색(진도칸읽기(win.progress.arrival()).team)[0].id),{ok:true});
 assert.deepEqual(await story.sceneEnd({scene:7}),{ok:true});
 return {...story,passed};
}

/* ── 모양 ── */
test('통로의 모양: 4화는 3화와 같은 이름이고, 5화에는 합격, 방 초대, 방 대화, 멤버 색, 고친 대사의 문 다섯이 더 있다. 없는 화는 모른다',async t=>{
 const win=await account(t);
 const four=win.season.story(EP4),five=win.season.story(EP5);
 assert.deepEqual(Object.keys(four).sort(),['ep','finish','open','road','sceneEnd','version']);
 assert.deepEqual(Object.keys(five).sort(),['ep','finish','memberColor','open','ownLine','pass','road','roomDone','roomInvite','sceneEnd','version']);
 assert.ok(Object.isFrozen(four)&&Object.isFrozen(five));assert.equal(typeof win.season.story('s1e03').pass,'undefined','3화에는 그 문이 없다');
 for(const ep of ['s1e09','after8'])assert.throws(()=>win.season.story(ep),TypeError,ep);
 assert.equal(win.season.cell({ep:'s1e09'}),null);
});

test('5화 방 표는 대본(ep05 촬영일 8)과 방 줄의 차례, 꼴, id가 같고, 학생 줄 넷의 모범 대사는 여덟 칸 모두 판정기의 칸 펼치기와 같다',()=>{
 const kinds=day=>방장면줄(day).줄들.map(line=>[line.id,line.누가??line.글]);
 assert.deepEqual(kinds(ROOM5),kinds(오화방));
 const students=오화방.줄.filter(line=>line?.누가==='학생');assert.equal(students.length,4);
 for(const cell of CALL_CELLS){
  const model=모범대사만들기({team:cell.team,addr:cell.addr,door:cell.door});
  for(const line of students){
   const mine=ROOM5.줄.find(row=>row.id===line.id);
   assert.equal(roomModel(mine,cell),model(line),`${line.id} ${cell.door}.${cell.addr}.${cell.team}`);
   assert.ok(!roomModel(mine,cell).includes('{호칭}'));
  }
 }
 assert.throws(()=>roomModel(ROOM5.줄.find(row=>row.id==='s1e05-8'),{door:'idol',addr:'오빠'}),TypeError,'표에 없는 칸은 던진다');
});

/* ── 열림 표 ── */
test('열림 표: 4화 칸은 3화를 마치면 시작, 하던 판은 그 장면, 마치면 끝이다. 5화 칸은 2급 기록 없이 4화를 마치면 시작이다',async t=>{
 const cell=async(ep,season,options={})=>(await account(t,{},season)).season.cell({ep,...options});
 assert.deepEqual(await cell(EP4,EP2_DONE),IS('locked'),'3화를 마치지 않음');
 assert.deepEqual(await cell(EP4,EP3_DONE),IS('start'));
 assert.deepEqual(await cell(EP4,{...EP3_DONE,epOpen:{...EP3_DONE.epOpen,s1e04:7000},run:{ep:EP4,day:4,dream:'idol',again:false,at:7000}}),IS('continue',4));
 assert.deepEqual(await cell(EP4,EP4_DONE),IS('done'));
 for(const day of [0,7])assert.deepEqual(await cell(EP4,{...EP3_DONE,run:{ep:EP4,day,dream:'idol',again:false,at:7000}}),IS('start'),`깨진 자리 ${day}`);
 assert.deepEqual(await cell(EP5,EP2_DONE),IS('locked'));assert.deepEqual(await cell(EP5,EP3_DONE),IS('locked'),'4화를 마치지 않음');
 assert.deepEqual(await cell(EP5,EP4_DONE),IS('start'),'2급 응시 기록 없이 열린다');
 assert.deepEqual(await cell(EP5,{...EP4_DONE,epOpen:{...EP4_DONE.epOpen,s1e05:9000},run:{ep:EP5,day:8,dream:'idol',again:false,at:9000}}),IS('continue',8),'8번 장면까지 있다');
 assert.deepEqual(await cell(EP5,{...EP4_DONE,run:{ep:EP5,day:9,dream:'idol',again:false,at:9000}}),IS('start'),'9번 장면은 없다');
 assert.deepEqual(await cell(EP5,EP4_DONE,{keep:true}),IS('saved'));
});
test('열림 표: 손님의 4화와 5화 칸은 손님이라는 까닭의 잠김이고, 스위치가 닫힌 화는 null이다',async t=>{
 const guest=await openWindow({server:accountServer(),owner:'guest'});t.after(()=>guest.close());guest.season.ep1Done();
 for(const ep of [EP4,EP5]){assert.deepEqual(guest.season.cell({ep}),IS('locked',null,'손님'),ep);assert.deepEqual(await guest.season.recheck({ep}),IS('locked',null,'손님'),ep);}
 assert.deepEqual(await guest.season.story(EP5).pass(),{ok:false,reason:'저장못함'},'열지 않은 판의 문은 적지 않는다');
 const win=await account(t);win.on=ep=>ep!==EP5;
 assert.equal(win.season.cell({ep:EP5}),null);assert.equal(await win.season.recheck({ep:EP5}),null);assert.deepEqual(win.season.cell({ep:EP4}),IS('done'),'4화 스위치는 따로다');
 win.on=true;assert.deepEqual(win.season.cell({ep:EP5}),IS('start'));
});

/* ── 4화 ── */
test('4화 열기: 3화를 마쳐야 열리고, 판의 꿈은 첫 오디션이 아니라 지금 꿈이며 door는 아직 null이다. 앞 화의 때는 그대로다',async t=>{
 const shut=await account(t,{},EP2_DONE);assert.deepEqual(await shut.season.story(EP4).open(),{ok:false,reason:'앞화안마침'});assert.equal(shut.progress.season1().epOpen.s1e04,undefined);
 const win=await account(t,{dream:'actor'},EP3_DONE),opened=await win.season.story(EP4).open();
 assert.deepEqual(opened,{ok:true,run:{scene:1,dream:'actor',again:false},student:{name:'사라',nameEn:'SARA',from:'몽골'},call:'선배',application:{call:'선배',team:'noctin',addr:'선배'},door:null,done:false});
 const season=win.progress.season1();assert.ok(season.epOpen.s1e04>0);assert.deepEqual(season.run,{ep:EP4,day:1,dream:'actor',again:false,at:season.epOpen.s1e04});
 assert.deepEqual([season.epOpen.s1e03,season.epDone.s1e03],[5000,6000]);
 const three=await win.season.story('s1e03').open();assert.equal(three.run.dream,'idol','3화는 그대로 첫 오디션의 꿈이다');
});
test('4화 장면 끝과 마침: 여섯 장면을 지나 마치면 마친 때를 적고 world_ep4_done을 한 번 보낸다. 다시 해도 때가 바뀌지 않고 다시 보내지 않는다. 객석은 4화 칸에 센다',async t=>{
 const win=await account(t,{},EP3_DONE),story=await upTo(win,EP4,1);
 for(const scene of [1,2,3,4,5])assert.deepEqual(await story.sceneEnd({scene,said:2}),{ok:true});
 assert.deepEqual(await story.sceneEnd({scene:6}),{ok:false},'6번은 마지막 장면이라 마침으로 끝난다');
 assert.equal(win.progress.season1().run.day,6);
 assert.ok(win.storage.getItem('synk.world.season1.said.v1:acc-a:s1e04'),'말한 줄 셈은 :s1e04 칸에 둔다');
 assert.deepEqual(await story.finish(),{result:'account'});
 const first=win.saved().season1;assert.ok(first.epDone.s1e04>=first.epOpen.s1e04);assert.equal(first.run,null);
 assert.deepEqual(win.sent,DONE4,'행동 이름 하나만 넘긴다. 이름과 팀은 싣지 않는다');assert.deepEqual(win.season.lines(EP4),{n:10,t2:false,tr:false});
 assert.deepEqual(win.season.cell({ep:EP4}),IS('done'));assert.deepEqual(win.season.cell({ep:EP5}),IS('start'));assert.deepEqual(win.season.cell({ep:'s1e03'}),IS('done'));
 const again=await upTo(win,EP4,6);assert.equal(again.opened.done,true);assert.deepEqual(await again.finish(),{result:'account'});
 const second=win.saved().season1;assert.deepEqual([second.epOpen,second.epDone],[first.epOpen,first.epDone]);assert.deepEqual(win.sent,DONE4,'다시 마친 것은 보내지 않는다');
 assert.deepEqual(불변식어김(win.progress.arrival()),[]);assert.deepEqual(kept(win.storage),[]);
});

/* ── 5화 ── */
test('5화 한 바퀴: 두 문과 부르는 말 칸 여덟 모두, 1급과 2급 기록 없이 첫판으로 합격하고 방 초대, 방 첫 대화(모범 대사), 멤버 색, 마침이 차례대로 남는다',async t=>{
 for(const cell of CALL_CELLS){
  const label=`${cell.door}.${cell.addr}.${cell.team}`;
  const win=await account(t,{dream:cell.door},{...EP4_DONE,team:cell.team,addr:cell.addr,firstAudition:{dream:cell.door,at:3500}});
  const story=await through7(win);
  assert.deepEqual(story.passed,{ok:true,door:cell.door,bridge:null},label);
  assert.deepEqual(await story.finish(),{result:'account'},label);
  const s=진도칸읽기({...win.saved().arrival,...win.saved().season1});
  assert.deepEqual([s.door,s.auditionDoor,s.auditions.length],[cell.door,cell.door,0],`${label}: 응시 기록은 지어 적지 않는다`);
  assert.ok(s.roomInvite>0&&s.roomScenes['s1e05.room']>=s.roomInvite&&s.epDone.s1e05>=s.roomScenes['s1e05.room'],label);
  assert.equal(s.memberColor,cell.door==='idol'?'coral':null,label);
  // 방 줄은 쪽 「합류」로 대본 차례대로 들어가고, 학생 줄의 값은 재생기가 넘긴 글이 아니라 그 칸의 모범 대사다
  const model=모범대사만들기({team:cell.team,addr:cell.addr,door:cell.door});
  assert.deepEqual(s.room.map(line=>line.id),방장면줄(오화방).줄들.map(line=>line.id),label);assert.ok(s.room.every(line=>line.쪽==='합류'),label);
  for(const line of 방장면줄(오화방).줄들.filter(line=>line.누가==='학생'))assert.equal(s.room.find(row=>row.id===line.id).값,model(line),`${label} ${line.id}`);
  assert.ok(!s.room.some(line=>line.값==='받아 적은 답'),label);
  assert.deepEqual(불변식어김({...win.saved().arrival,...win.saved().season1}),[],label);assert.deepEqual(win.sent,DONE5,label);
  assert.deepEqual(win.season.cell({ep:EP5}),IS('done'),label);
 }
});
test('5화 합격: 첫판은 2화 첫 오디션의 꿈이고 없으면 지금 꿈이다. 2화 뒤에 꿈을 바꿨으면 다리 방향을 내고, 다시 불러도 적힌 값 그대로다',async t=>{
 for(const [now,first,bridge] of [['actor','idol','배우로'],['idol','actor','아이돌로'],['actor',null,null],['idol',null,null]]){
  const label=`${now}/${first}`;
  const win=await account(t,{dream:now},{...EP4_DONE,firstAudition:first?{dream:first,at:3500}:null});
  const story=await upTo(win,EP5,5),passed=await story.pass();
  assert.deepEqual(passed,{ok:true,door:now,bridge},label);
  assert.deepEqual([joinOf(win).door,joinOf(win).auditionDoor],[now,first??now],label);
  const before=JSON.stringify(win.progress.season1());
  assert.deepEqual(await story.pass(),passed,`${label}: 다시 불러도 같다`);assert.equal(JSON.stringify(win.progress.season1()),before,`${label}: 다시 적지 않는다`);
  assert.deepEqual(불변식어김(win.progress.arrival()),[],label);
 }
 // 1급 합격 기록(auditionDoor)이 이미 있으면 첫판을 보지 않고 그것을 쓴다
 const win=await account(t,{dream:'actor'},{...EP4_DONE,auditionDoor:'actor',firstAudition:{dream:'idol',at:3500}}),story=await upTo(win,EP5,5);
 assert.deepEqual(await story.pass(),{ok:true,door:'actor',bridge:null});assert.equal(joinOf(win).auditionDoor,'actor');
});
test('5화 판의 꿈과 door: 합격 전 판의 꿈은 지금 꿈이고, 합격 뒤에 다시 열면 door로 답한다',async t=>{
 const win=await account(t,{dream:'actor'}),story=await upTo(win,EP5,1);
 assert.deepEqual([story.opened.run.dream,story.opened.door],['actor',null]);
 await through7(win);assert.deepEqual(await win.season.story(EP5).finish(),{result:'failed',reason:'저장못함'},'열지 않은 새 통로는 마치지 않는다');
 const reopened=await win.season.story(EP5).open();assert.deepEqual([reopened.run.scene,reopened.run.dream,reopened.door],[8,'actor','actor']);
});
test('하던 4화와 5화를 닫고 합격 전에 꿈을 바꾸면, 이어 할 때 바꾼 꿈으로 같은 장면에서 열린다',async t=>{
 for(const [ep,season] of [[EP4,EP3_DONE],[EP5,EP4_DONE]]){
  const win=await account(t,{dream:'idol'},season),story=await upTo(win,ep,3);assert.equal(story.opened.run.dream,'idol');await win.port.flush();
  win.server.put('acc-a',now=>({...now,arrival:{...now.arrival,dream:'actor'}}));
  const next=await openWindow({server:win.server,clock:win.clock});t.after(()=>next.close());
  const opened=await next.season.story(ep).open();assert.deepEqual([opened.run.scene,opened.run.dream,opened.door],[3,'actor',null],ep);
 }
});
test('5화 문의 차례: 합격 전 방 초대, 초대 전 방 첫 대화, 방 첫 대화 전 멤버 색, 그 넷 전 마침은 까닭으로 거절하고 아무것도 적지 않는다. 배우 문은 멤버 색을 고르지 않는다',async t=>{
 const win=await account(t),story=await upTo(win,EP5,5),before=JSON.stringify(win.progress.season1());
 assert.deepEqual(await story.roomInvite(),{ok:false,reason:'합격없음'});
 assert.deepEqual(await story.roomDone(),{ok:false,reason:'합격없음'});
 assert.deepEqual(await story.memberColor('coral'),{ok:false,reason:'합격없음'});
 assert.deepEqual(await story.finish(),{result:'failed',reason:'합격없음'});
 assert.equal(JSON.stringify(win.progress.season1()),before,'거절은 아무것도 적지 않는다');assert.deepEqual(win.sent,[]);
 await story.pass();
 assert.deepEqual(await story.roomDone(),{ok:false,reason:'초대없음'});assert.deepEqual(await story.finish(),{result:'failed',reason:'초대없음'});
 await story.roomInvite();
 assert.deepEqual(await story.memberColor('coral'),{ok:false,reason:'첫대화없음'});assert.deepEqual(await story.finish(),{result:'failed',reason:'첫대화없음'});
 await story.roomDone();
 assert.deepEqual(await story.finish(),{result:'failed',reason:'멤버색없음'});assert.equal(win.progress.season1().epDone.s1e05,undefined,'모자란 마침은 마친 때를 적지도 들지도 않는다');
 assert.deepEqual(await story.memberColor('violet'),{ok:false,reason:'모르는색'});
 assert.deepEqual(await story.memberColor('lime'),{ok:true});assert.deepEqual(await story.memberColor('lime'),{ok:true},'같은 색은 그대로다');
 assert.deepEqual(await story.memberColor('coral'),{ok:false,reason:'이미고름'});
 assert.equal(오화다음(win.progress.arrival()),'마침');
 for(const scene of [5,6,7])await story.sceneEnd({scene});
 assert.deepEqual(await story.finish(),{result:'account'});assert.deepEqual(win.sent,DONE5,'앞의 거절은 세지 않고 처음 마칠 때 한 번 보낸다');
 const actor=await account(t,{dream:'actor'}),theirs=await upTo(actor,EP5,5);await theirs.pass();await theirs.roomInvite();await theirs.roomDone();
 assert.deepEqual(await theirs.memberColor('coral'),{ok:false,reason:'배우문'});
 for(const scene of [5,6,7])await theirs.sceneEnd({scene});
 assert.deepEqual(await theirs.finish(),{result:'account'},'배우 문은 멤버 색 없이 마친다');assert.deepEqual(불변식어김(actor.progress.arrival()),[]);
});
test('5화 다시 하기: 이미 적힌 합격, 방 줄, 멤버 색을 다시 쓰지 않고, 처음 연 때와 마친 때가 그대로이며 다시 보내지 않는다',async t=>{
 const win=await account(t),story=await through7(win);assert.deepEqual(await story.finish(),{result:'account'});
 const first=win.saved().season1,join=joinOf(win);
 const again=await upTo(win,EP5,1);assert.deepEqual([again.opened.done,again.opened.door,again.opened.run.again],[true,'idol',true]);
 for(const scene of [1,2,3,4])await again.sceneEnd({scene});
 assert.deepEqual(await again.pass(),{ok:true,door:'idol',bridge:null});assert.deepEqual(await again.roomInvite(),{ok:true});
 assert.deepEqual(await again.roomDone({model:{'s1e05-8':'다른 글'}}),{ok:true});assert.deepEqual(await again.memberColor('coral'),{ok:true});
 for(const scene of [5,6,7])await again.sceneEnd({scene});
 assert.deepEqual(await again.finish(),{result:'account'});
 const second=win.saved().season1;assert.deepEqual([second.epOpen,second.epDone,second.roomInvite,second.roomScenes,second.room],[first.epOpen,first.epDone,first.roomInvite,first.roomScenes,first.room]);
 assert.deepEqual(joinOf(win),join);assert.deepEqual(win.sent,DONE5);
});
test('5화 문이 막힐 때: 갈렸으면 고를것있음, 저장 공간이 없으면 저장못함으로 답하고 적힌 척하지 않는다. 고르거나 공간이 나면 같은 문을 다시 불러 적는다',async t=>{
 const win=await account(t),story=await upTo(win,EP5,5);await win.port.flush();
 await split(win);
 assert.deepEqual(await story.pass(),{ok:false,reason:'고를것있음'});assert.equal(joinOf(win).door,null);
 assert.deepEqual(await win.choose('remote'),{ok:true});
 assert.deepEqual((await story.pass()).ok,true);assert.equal(joinOf(win).door,'idol');
 win.storage.full=true;
 assert.deepEqual(await story.roomInvite(),{ok:false,reason:'저장못함'});assert.equal(joinOf(win).roomInvite,null);
 win.storage.full=false;assert.deepEqual(await story.roomInvite(),{ok:true});assert.ok(joinOf(win).roomInvite>0);
});
test('고르기: 5화 합격, 방 초대, 방 첫 대화, 멤버 색이 고르지 않은 쪽에만 있어도 어느 쪽을 고르든 거기까지가 그대로 남고, 이어서 마칠 수 있다',async t=>{
 const steps=['pass','roomInvite','roomDone','memberColor'];
 for(const choice of ['remote','local'])for(let have=0;have<steps.length;have++){
  const label=`${choice} ${steps[have]}`,win=await account(t),story=await upTo(win,EP5,5);
  const go=async names=>{for(const name of names)assert.equal((await story[name](...(name==='memberColor'?['lemon']:[]))).ok,true,name);};
  await go(steps.slice(0,have));await win.port.flush();   // 여기까지는 계정에도 있다
  // 다른 기기가 먼저 계정을 바꾼 뒤 이 창에서 나머지를 적어 보내면 갈린다
  win.server.put('acc-a',now=>({...now,later:'다른 기기'}));
  await go(steps.slice(have));const mine=joinOf(win);
  await win.port.flush().then(()=>assert.fail('갈리지 않았다'),error=>assert.equal(error.code,'REVISION_CONFLICT'));
  assert.deepEqual(await win.choose(choice),{ok:true},label);await win.port.flush();
  assert.deepEqual(joinOf(win),mine,label);assert.deepEqual(불변식어김(win.progress.arrival()),[],label);
  if(have)continue;
  for(const scene of [5,6,7])await story.sceneEnd({scene});
  assert.deepEqual(await story.finish(),{result:'account'},label);assert.deepEqual(win.sent,DONE5,label);
 }
});
test('고르기: 두 기기가 서로 다른 꿈으로 합격했으면 고른 쪽의 문과 방과 마침만 한 벌로 남고, 다른 문의 마친 때가 옮겨 붙지 않는다',async t=>{
 for(const actorDone of [true,false])for(const choice of ['remote','local']){
  const label=`${choice} 배우 ${actorDone?'마침':'방까지'}`,server=seed(accountServer(),{},EP4_DONE),clock={now:10000};
  const a=await openWindow({server,clock});t.after(()=>a.close());
  const b=await openWindow({server,clock});t.after(()=>b.close());b.link.down=true;
  a.progress.setArrival({dream:'actor'});const there=await through7(a);assert.equal(there.passed.door,'actor');if(actorDone)await there.finish();await a.port.flush();
  clock.now+=50000;const here=await through7(b,{color:'lemon'});assert.equal(here.passed.door,'idol');if(actorDone)await here.finish();
  const [actor,idol]=[진도칸읽기(server.record('acc-a').season1),진도칸읽기(b.progress.arrival())];
  b.link.down=false;await b.port.retry().catch(()=>{});assert.equal(b.port.status().phase,'conflict',label);
  assert.deepEqual(await b.choose(choice),{ok:true},label);await b.port.flush();await b.season.settle();await b.port.flush();
  const is=진도칸읽기(server.record('acc-a').season1),want=choice==='remote'?actor:idol;
  for(const key of ['door','auditionDoor','memberColor','roomInvite','roomScenes','room','epDone'])assert.deepEqual(is[key],want[key],`${label} ${key}`);
  inOrder(is,label);
  assert.deepEqual(불변식어김(b.progress.arrival()),[],label);
  // 다시 열어도, 앞의 문을 본 기기가 돌아와도 그대로다
  await a.season.recheck({ep:EP5});await a.port.flush().catch(()=>{});assert.deepEqual(진도칸읽기(server.record('acc-a').season1).epDone,want.epDone,label);
  assert.deepEqual([a.sent,b.sent].flat(),actorDone?DONE5:[],`${label}: 처음 마친 것만 한 번 센다`);
 }
});
test('한쪽만 마친 채 문이 다르게 갈렸으면, 어느 쪽을 고르든 마친 쪽의 문과 방과 마침이 한 벌로 남는다',async t=>{
 for(const finished of ['account','device'])for(const choice of ['local','remote']){
  const label=`${finished} 마침, ${choice}`,server=seed(accountServer(),{},EP4_DONE),clock={now:10000};
  const a=await openWindow({server,clock});t.after(()=>a.close());const b=await openWindow({server,clock});t.after(()=>b.close());b.link.down=true;
  const idol=await through7(b,{color:'lemon'});if(finished==='device')await idol.finish();
  clock.now+=50000;a.progress.setArrival({dream:'actor'});const actor=await through7(a);if(finished==='account')await actor.finish();await a.port.flush();
  const want=진도칸읽기((finished==='account'?a:b).progress.arrival());
  b.link.down=false;await b.port.retry().catch(()=>{});assert.deepEqual(await b.choose(choice),{ok:true},label);await b.port.flush();await b.season.settle();await b.port.flush();
  const saved=server.record('acc-a'),is=진도칸읽기({...saved.arrival,...saved.season1});
  for(const key of ['door','auditionDoor','memberColor','roomInvite','roomScenes','room','epDone'])assert.deepEqual(is[key],want[key],`${label} ${key}`);
  assert.equal(saved.arrival.dream,want.door,label);inOrder(is,label);assert.deepEqual(불변식어김(b.progress.arrival()),[],label);
  assert.deepEqual([a.sent,b.sent].flat(),DONE5,label);
 }
});
test('옛 창이 다른 문으로 하던 중인 계정을 골라도, 이 창이 끊긴 채 마친 5화는 사라지지 않고 다음에 맞출 때 한 벌로 돌아온다',async t=>{
 const server=seed(accountServer(),{},EP4_DONE),clock={now:10000};
 const x=await openWindow({server,clock});t.after(()=>x.close());x.link.down=true;assert.deepEqual(await (await through7(x,{color:'lemon'})).finish(),{result:'device'});
 const was=joinOf(x),done=x.progress.season1().epDone.s1e05;
 const y=await openWindow({server,clock});t.after(()=>y.close());clock.now+=50000;y.progress.setArrival({dream:'actor'});await through7(y);await y.port.flush();
 x.link.down=false;await x.port.retry().catch(()=>{});assert.equal(x.port.status().phase,'conflict');
 const {epoch}=x.life;await x.life.port.resolve('remote',{combine:chosen=>chosen});assert.ok(x.life.remount(epoch));assert.equal(joinOf(x).door,'actor');
 await x.season.settle();await x.port.flush();await x.season.settle();
 assert.deepEqual(joinOf(x),was);assert.equal(server.record('acc-a').season1.epDone.s1e05,done);assert.deepEqual(불변식어김(x.progress.arrival()),[]);assert.deepEqual([x.sent,y.sent],[DONE5,[]]);
 // 다른 문으로 하던 기기가 돌아와도 마친 한 벌이 그대로다
 await y.port.retry().catch(()=>{});await y.season.recheck({ep:EP5});await y.port.flush().catch(()=>{});assert.equal(server.record('acc-a').season1.epDone.s1e05,done);assert.equal(server.record('acc-a').season1.door,'idol');
});
test('다른 문으로 갈린 것을 고른 뒤 그 쓰기가 닿기 전에 옛 창이 계정을 덮어 또 갈려도, 마친 때가 다른 문의 방 기록에 붙지 않는다',async t=>{
 for(const first of ['local','remote'])for(const second of ['local','remote']){
  const label=`${first} 뒤 ${second}`,server=seed(accountServer(),{dream:'actor'},EP4_DONE),clock={now:10000};
  const b=await openWindow({server,clock});t.after(()=>b.close());b.link.down=true;await (await through7(b)).finish();const want=진도칸읽기(b.progress.arrival());
  const a=await openWindow({server,clock});t.after(()=>a.close());clock.now+=50000;a.progress.setArrival({dream:'idol'});await through7(a,{color:'lemon'});await a.port.flush();
  b.link.down=false;await b.port.retry().catch(()=>{});assert.equal(b.port.status().phase,'conflict',label);
  b.link.down=true;await b.choose(first).catch(()=>{});server.put('acc-a',now=>({...now,arrival:{...now.arrival,dream:'idol'},season1:{...EP4_DONE}}));
  b.link.down=false;await b.port.retry().catch(()=>{});assert.equal(b.port.status().phase,'conflict',`${label}: 또 갈렸다`);
  assert.deepEqual(await b.choose(second),{ok:true},label);await b.port.flush();await b.season.settle();await b.port.flush();
  const saved=server.record('acc-a'),is=진도칸읽기({...saved.arrival,...saved.season1});
  for(const key of ['door','auditionDoor','memberColor','roomInvite','roomScenes','room','epDone'])assert.deepEqual(is[key],want[key],`${label} ${key}`);
  inOrder(is,label);assert.deepEqual(불변식어김(b.progress.arrival()),[],label);
 }
});
test('두 기기가 다른 문으로 모두 마친 뒤, 고른 글이 닿기 전에 옛 창이 계정을 덮고 셋째 기기가 이 기기의 문으로 하던 중이어도, 마친 때는 그 문의 것이라 첫 대화보다 앞서지 않는다',async t=>{
 for(const far of ['초대','첫대화'])for(const second of ['local','remote']){
  const label=`셋째 ${far}, ${second}`,server=seed(accountServer(),{},EP4_DONE),clock={now:10000};
  const a=await openWindow({server,clock});t.after(()=>a.close());const b=await openWindow({server,clock});t.after(()=>b.close());b.link.down=true;
  await (await through7(a,{color:'lemon'})).finish();await a.port.flush();
  clock.now+=50000;b.progress.setArrival({dream:'actor'});await (await through7(b)).finish();const want=진도칸읽기(b.progress.arrival());assert.equal(want.door,'actor');
  b.link.down=false;await b.port.retry().catch(()=>{});assert.equal(b.port.status().phase,'conflict',label);
  // 고른 글이 닿기 바로 앞에 옛 창이 계정을 덮고, 셋째 기기가 배우로 5화를 하던 중이다
  server.gate=async call=>{
   if(call.kind!=='mutate')return;server.gate=null;server.put('acc-a',now=>({...now,season1:{...EP4_DONE}}));clock.now+=50000;
   const c=await openWindow({server,clock});t.after(()=>c.close());c.progress.setArrival({dream:'actor'});
   if(far==='첫대화')await through7(c);else{const story=await upTo(c,EP5,5);await story.pass();await story.roomInvite();}
   await c.port.flush();
  };
  await assert.rejects(b.choose('local'),{code:'REVISION_CONFLICT'},label);assert.equal(진도칸읽기(server.record('acc-a').season1).door,'actor',label);
  assert.deepEqual(await b.choose(second),{ok:true},label);await b.port.flush();await b.season.settle();await b.port.flush();
  const is=진도칸읽기(server.record('acc-a').season1);inOrder(is,label);assert.equal(is.door,'actor',label);
  for(const key of ['auditionDoor','memberColor','roomInvite','roomScenes','room','epDone'])assert.deepEqual(is[key],want[key],`${label} ${key}`);
  assert.deepEqual(불변식어김(b.progress.arrival()),[],label);
 }
});
test('옛 창이 5화의 합격과 방과 마침이 없는 기록으로 계정을 덮어도, 계정에서 본 기기로 돌아오면 문과 방과 색과 때를 그대로 되살리고 다시 세지 않는다',async t=>{
 for(const [dream,color] of [['idol','lemon'],['actor',null]]){
  const win=await account(t,{dream}),story=await through7(win,{color});assert.deepEqual(await story.finish(),{result:'account'});await win.port.flush();
  const was=진도칸읽기({...win.saved().arrival,...win.saved().season1});assert.equal(was.memberColor,color);
  win.server.put('acc-a',now=>({...now,season1:{...EP4_DONE}}));
  const back=await openWindow({server:win.server,storage:win.storage,clock:win.clock});t.after(()=>back.close());
  assert.deepEqual(await back.season.settle(),{ok:true});await back.port.flush();
  const saved=back.server.record('acc-a'),is=진도칸읽기({...saved.arrival,...saved.season1});
  for(const key of ['door','auditionDoor','memberColor','roomInvite','roomScenes','epOpen','epDone','room'])assert.deepEqual(is[key],was[key],`${dream} ${key}`);
  assert.deepEqual(back.season.cell({ep:EP5}),IS('done'));assert.deepEqual([...win.sent,...back.sent],DONE5);assert.deepEqual(불변식어김(back.progress.arrival()),[]);
 }
 // 5화를 마치기 전에 덮였어도 거기까지(합격과 방 초대)가 돌아온다
 const win=await account(t),story=await upTo(win,EP5,5);await story.pass();await story.roomInvite();await win.port.flush();
 const was=joinOf(win);win.server.put('acc-a',now=>({...now,season1:{...EP4_DONE}}));
 const back=await openWindow({server:win.server,storage:win.storage,clock:win.clock});t.after(()=>back.close());
 assert.deepEqual(await back.season.settle(),{ok:true});assert.deepEqual(joinOf(back),was);
});
test('두 기기가 같은 5화 판을 따로 마치면, 늦은 기기를 골라도 방 초대와 방 첫 대화와 마침의 때는 먼저 닿은 기기의 것이 함께 남고 차례가 뒤집히지 않는다',async t=>{
 for(const choice of ['local','remote']){
  const server=seed(accountServer(),{},EP4_DONE),clock={now:10000};
  const a=await openWindow({server,clock});t.after(()=>a.close());await upTo(a,EP5,5);await a.port.flush();
  const b=await openWindow({server,clock});t.after(()=>b.close());assert.equal((await b.season.story(EP5).open()).run.scene,5);
  assert.deepEqual(await (await through7(a,{color:'lemon'})).finish(),{result:'account'});const first=진도칸읽기(server.record('acc-a').season1);
  clock.now+=50000;b.link.down=true;const late=await through7(b,{color:'lemon'});await late.finish();assert.ok(joinOf(b).room>first.epDone.s1e05);
  b.link.down=false;await b.port.retry().catch(()=>{});assert.equal(b.port.status().phase,'conflict');assert.deepEqual(await b.choose(choice),{ok:true},choice);
  await b.port.flush();await b.season.settle();await b.port.flush();
  const is=진도칸읽기(server.record('acc-a').season1);
  for(const key of ['door','roomInvite','roomScenes','memberColor','room'])assert.deepEqual(is[key],first[key],`${choice} ${key}`);
  assert.equal(is.epDone.s1e05,first.epDone.s1e05);assert.ok(is.roomInvite<=is.roomScenes['s1e05.room']&&is.roomScenes['s1e05.room']<=is.epDone.s1e05,choice);
  assert.deepEqual([a.sent,b.sent],[DONE5,[]],choice);
 }
});
test('두 기기가 따로 5화를 하다 한쪽은 초대까지만 닿았어도, 어느 쪽을 고르든 초대와 첫 대화와 마침의 때가 차례대로 남는다',async t=>{
 for(const choice of ['local','remote']){
  const server=seed(accountServer(),{},EP4_DONE),clock={now:10000};
  const a=await openWindow({server,clock});t.after(()=>a.close());await upTo(a,EP5,5);await a.port.flush();
  const b=await openWindow({server,clock});t.after(()=>b.close());b.link.down=true;
  const mine=await through7(b,{color:'lemon'});assert.deepEqual(await mine.finish(),{result:'device'});const was=진도칸읽기(b.progress.arrival());
  clock.now+=50000;const late=a.season.story(EP5);assert.equal((await late.open()).ok,true);await late.pass();await late.roomInvite();await a.port.flush();assert.ok(joinOf(a).roomInvite>was.epDone.s1e05,'계정의 초대가 이 기기의 마침보다 늦다');
  b.link.down=false;await b.port.retry().catch(()=>{});assert.equal(b.port.status().phase,'conflict');
  assert.deepEqual(await b.choose(choice),{ok:true},choice);await b.port.flush();await b.season.settle();await b.port.flush();
  const is=진도칸읽기(server.record('acc-a').season1);
  for(const key of ['door','roomInvite','roomScenes','memberColor','room'])assert.deepEqual(is[key],was[key],`${choice} ${key}`);
  assert.equal(is.epDone.s1e05,was.epDone.s1e05,choice);inOrder(is,choice);assert.deepEqual(불변식어김(b.progress.arrival()),[]);assert.deepEqual([a.sent,b.sent],[[],DONE5],choice);
 }
});
test('같은 기기의 옛 창이 5화를 모르는 고르기로 「계정」을 골라 이 창이 끊긴 채 한 합격과 방과 마침이 빠져도, 이 창이 다음에 맞출 때 그대로 다시 적고 한 번 센다',async t=>{
 for(const whole of [true,false]){
  const server=seed(accountServer(),{},EP4_DONE),clock={now:10000};
  const x=await openWindow({server,clock});t.after(()=>x.close());x.link.down=true;
  if(whole)assert.deepEqual(await (await through7(x,{color:'lemon'})).finish(),{result:'device'});else{const story=await upTo(x,EP5,5);await story.pass();await story.roomInvite();}
  const was=joinOf(x),done=x.progress.season1().epDone.s1e05;
  const y=await openWindow({server,clock});t.after(()=>y.close());assert.equal((await y.season.story(EP4).open()).ok,true);await y.port.flush();
  x.link.down=false;await x.port.retry().catch(()=>{});assert.equal(x.port.status().phase,'conflict');
  const {epoch}=x.life;await x.life.port.resolve('remote',{combine:chosen=>chosen});assert.ok(x.life.remount(epoch));   // 5화를 모르는 고르기: 고른 글에 5화의 것을 채우지 않는다
  assert.deepEqual([joinOf(x).door,x.progress.season1().epDone.s1e05],[null,undefined],'고른 기록에는 이 창의 5화가 없다');
  await x.season.settle();await x.port.flush();await x.season.settle();
  assert.deepEqual(joinOf(x),was);assert.equal(server.record('acc-a').season1.epDone.s1e05,done);assert.deepEqual(불변식어김(x.progress.arrival()),[]);
  assert.deepEqual([x.sent,y.sent],[whole?DONE5:[],[]]);
 }
});
test('옛 창이 5화가 없는 기록으로 계정을 덮고 꿈까지 바꿔도, 합격하면 꿈이 잠기므로 본 기기가 합격한 문으로 꿈과 방과 마침을 되살리고 다시 세지 않는다',async t=>{
 const win=await account(t),story=await through7(win,{color:'lemon'});assert.deepEqual(await story.finish(),{result:'account'});assert.deepEqual(win.sent,DONE5);
 const was=진도칸읽기({...win.saved().arrival,...win.saved().season1});
 win.server.put('acc-a',now=>({...now,arrival:{...now.arrival,dream:'actor'},season1:{...EP4_DONE}}));
 const back=await openWindow({server:win.server,storage:win.storage,clock:win.clock});t.after(()=>back.close());
 assert.deepEqual(await back.season.settle(),{ok:true});await back.port.flush();
 const saved=back.server.record('acc-a'),is=진도칸읽기({...saved.arrival,...saved.season1});assert.equal(saved.arrival.dream,'idol');
 for(const key of ['door','auditionDoor','memberColor','roomInvite','roomScenes','epDone','room'])assert.deepEqual(is[key],was[key],key);
 assert.deepEqual(back.season.cell({ep:EP5}),IS('done'));assert.deepEqual([...win.sent,...back.sent],DONE5);assert.deepEqual(불변식어김(back.progress.arrival()),[]);
});

/* ── (가) 저장 중 두 번째 실행과 강제 중단 ── */
test('두 기기가 계정에서 빠진 마친 때를 저마다 같은 값으로 되살리면, 늦게 이어진 기기도 고르지 않고 저장되고 그 화가 다시 열린다',async t=>{
 for(const ep of [EP4,EP5])for(const reopen of [false,true]){
  const label=`${ep} ${reopen?'막힌 채 닫았다 다시 연 창':'다시 이어진 창'}`,server=seed(accountServer(),{},ep===EP4?EP3_DONE:EP4_DONE),clock={now:10000};
  const a=await openWindow({server,clock});let b=await openWindow({server,clock});t.after(()=>{a.close();b.close();});
  assert.deepEqual(await (ep===EP4?await upTo(a,EP4,6):await through7(a)).finish(),{result:'account'},label);
  const done=server.record('acc-a').season1.epDone[ep];await b.season.recheck({ep});await b.port.flush();assert.deepEqual(b.season.cell({ep}),IS('done'),label);
  // 그 화를 모르는 옛 창이 계정의 마친 때를 지웠다. B는 되살릴 초안을 만든 채 끊기고, 그사이 A가 글자까지 같은 값을 먼저 보낸다
  server.put('acc-a',now=>{const epDone={...now.season1.epDone};delete epDone[ep];return {...now,season1:{...now.season1,epDone}};});
  await b.season.recheck({ep});b.link.down=true;assert.equal(b.port.status().pending,1,label);
  await a.season.recheck({ep});await a.port.flush();assert.equal(server.record('acc-a').season1.epDone[ep],done,label);
  const before=server.record('acc-a');b.link.down=false;
  if(reopen){const {storage}=b;b.close();b=await openWindow({server,clock,storage});}else await b.port.retry();
  assert.equal(b.port.status().phase,'synced',label);assert.equal(b.port.status().pending,0,label);assert.equal(b.port.lifeConflict(),false,label);assert.equal(b.calls.includes('choose'),false,label);
  assert.deepEqual(server.record('acc-a'),before,`${label}: 계정 기록을 다시 적지 않는다`);assert.deepEqual(b.season.cell({ep}),IS('done'),label);
  const opened=await b.season.story(ep).open();assert.equal(opened.ok,true,`${label} ${JSON.stringify(opened)}`);assert.equal(opened.done,true,label);assert.deepEqual(b.sent,[],label);
 }
});

test('겹친 부름: 합격과 방 첫 대화를 겹쳐 불러도 기록은 한 벌이고, 5화 마침을 겹쳐 불러도 마친 때 하나와 셈 하나만 남는다',async t=>{
 const win=await account(t),story=await upTo(win,EP5,5);
 const passes=await Promise.all([story.pass(),story.pass()]);assert.deepEqual(passes,[{ok:true,door:'idol',bridge:null},{ok:true,door:'idol',bridge:null}]);
 for(const scene of [5,6])await story.sceneEnd({scene});
 assert.deepEqual(await Promise.all([story.roomInvite(),story.roomInvite()]),[{ok:true},{ok:true}]);
 assert.deepEqual(await Promise.all([story.roomDone(),story.roomDone()]),[{ok:true},{ok:true}]);
 const s=진도칸읽기(win.progress.arrival());assert.equal(s.room.length,방장면줄(오화방).줄들.length,'방 줄은 한 번만 들어간다');
 assert.deepEqual(s.보낼사건.map(e=>`${e.종류}:${e.화}`).filter(name=>name!=='화열기:s1e05'),['방초대:s1e05','방첫대화:s1e05'],'사건도 한 번씩이다');
 await story.memberColor('coral');await story.sceneEnd({scene:7});
 const [one,two]=await Promise.all([story.finish(),story.finish()]);
 assert.deepEqual([one.result,two.result],['account','account']);await settled();
 const season=win.saved().season1;assert.ok(season.epDone.s1e05>0);assert.equal(season.run,null);
 assert.equal(new Set(season.runsOver).size,season.runsOver.length,'끝낸 판이 두 번 들지 않는다');
 assert.deepEqual(win.sent,DONE5,'겹친 마침도 한 번만 센다');assert.deepEqual(kept(win.storage),[]);
});
test('강제 중단: 5화를 마치며 저장을 기다리는 사이 창을 닫아도, 같은 기기의 새 창이 그 마친 때를 한 번만 적고 한 번만 센다',async t=>{
 const win=await account(t),story=await through7(win);await win.port.flush();
 const go=win.server.hold(),ending=follow(story.finish());await settled();assert.equal(ending.done,false);
 win.close();go();await ending.end;await settled();
 const next=await openWindow({server:win.server,storage:win.storage,clock:win.clock});t.after(()=>next.close());
 await next.season.settle();await next.port.flush();await next.season.recheck({ep:EP5});
 const season=next.server.record('acc-a').season1;assert.ok(season.epDone.s1e05>0);assert.equal(season.run,null);
 assert.deepEqual([...win.sent,...next.sent],DONE5,'닫힌 창과 새 창을 합쳐 한 번 센다');assert.deepEqual(next.season.cell({ep:EP5}),IS('done'));
 assert.deepEqual(kept(next.storage),[]);assert.deepEqual(불변식어김(next.progress.arrival()),[]);
 // 다시 열어 마쳐도 때와 셈은 그대로다
 const again=await upTo(next,EP5,8);assert.deepEqual(await again.finish(),{result:'account'});
 assert.equal(next.server.record('acc-a').season1.epDone.s1e05,season.epDone.s1e05);assert.deepEqual([...win.sent,...next.sent],DONE5);
});

/* ── (나) 완료 직전과 직후의 시간 한도 ── */
test('시간 한도: 서버 답이 오기 직전에 8초가 지나면 이 기기에 저장함이고 실패 기록이 남지 않으며, 답이 온 다음 기회에 한 번 센다',async t=>{
 for(const ep of [EP4,EP5]){
  const win=await account(t,{},ep===EP4?EP3_DONE:EP4_DONE),story=ep===EP4?await upTo(win,EP4,6):await through7(win);await win.port.flush();
  const go=win.server.hold(),ending=follow(story.finish());await settled();assert.equal(ending.done,false,ep);
  win.late();await ending.end;assert.deepEqual(ending.value,{result:'device'},ep);assert.deepEqual(win.sent,[],`${ep}: 계정이 확인하기 전에는 세지 않는다`);
  assert.deepEqual(kept(win.storage),[],`${ep}: 이 기기 기록에 적혔으므로 따로 들고 있는 칸이 없다`);
  go();await settled();await win.port.flush();assert.deepEqual(await win.season.settle(),{ok:true});
  const season=win.saved().season1;assert.ok(season.epDone[ep]>0,ep);assert.equal(season.run,null,ep);
  assert.deepEqual(win.sent,ep===EP4?DONE4:DONE5,`${ep}: 한 번 센다`);
  await win.season.recheck({ep});assert.deepEqual(win.sent,ep===EP4?DONE4:DONE5,`${ep}: 다시 보아도 한 번이다`);
 }
});
test('시간 한도: 서버가 받아 적은 직후 답이 늦어 8초가 지나도, 답을 잃어도 마친 때는 하나이고 셈은 한 번이다',async t=>{
 for(const lost of [false,true]){
  const label=lost?'답을 잃음':'답이 늦음';
  const win=await account(t),story=await through7(win);await win.port.flush();
  const answer=holdReply(win),ending=follow(story.finish());await settled();
  win.late();await ending.end;assert.equal(['account','device'].includes(ending.value?.result),true,`${label}: ${JSON.stringify(ending.value)}`);
  answer(lost);await settled();await win.port.retry().catch(()=>{});await win.port.flush().catch(()=>{});await win.season.recheck({ep:EP5});
  const season=win.saved().season1;assert.ok(season.epDone.s1e05>0,label);assert.equal(season.run,null,label);
  assert.deepEqual(win.sent,DONE5,`${label}: 한 번 센다`);assert.deepEqual(kept(win.storage),[],label);
  assert.equal(new Set(season.runsOver).size,season.runsOver.length,label);
 }
});

/* ── 기기 칸 ── */
test('기기 칸: 4화와 5화의 것은 지금 판(7판) 칸으로 화마다 적고, 3판 칸(3화까지 아는 판)도 읽는다',async t=>{
 const win=await account(t,{},EP3_DONE),story=await upTo(win,EP4,6);await win.port.flush();await split(win);
 assert.deepEqual(await story.finish(),{result:'choose'});
 const keys=kept(win.storage);assert.equal(keys.length,1);
 const entry=JSON.parse(win.storage.getItem(keys[0]));assert.equal(entry.version,7);assert.deepEqual(Object.keys(entry.done).sort(),['s1e02','s1e03','s1e04','s1e05','s1e06','s1e07','s1e08']);assert.ok(entry.done.s1e04>0);
 win.close();
 const next=await openWindow({server:win.server,storage:win.storage,clock:win.clock});t.after(()=>next.close());
 assert.deepEqual(await next.choose('remote'),{ok:true});await next.port.flush();
 assert.equal(next.server.record('acc-a').season1.epDone.s1e04,entry.done.s1e04,'닫힌 창이 정한 마친 때가 남는다');assert.deepEqual(next.sent,DONE4);
 const storage=memory(),server=seed(accountServer(),{},EP2_DONE);
 storage.setItem('synk.world.season1.kept.v2:acc-a:old',JSON.stringify({version:3,ep1:null,made:null,opened:{s1e03:8900},done:{s1e03:9000},first:null,run:null,over:[8800],dropped:[],application:null}));
 const old=await openWindow({server,storage});t.after(()=>old.close());await old.season.settle();await old.port.flush();
 assert.equal(server.record('acc-a').season1.epDone.s1e03,9000,'3판 칸의 3화 마침이 적힌다');assert.deepEqual(old.season.cell({ep:EP4}),IS('start'));
});
