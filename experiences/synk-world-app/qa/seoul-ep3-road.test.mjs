// 내 길의 3화 칸과 3화 객석(장 261217-LIFE-seoul-drama-ep3-play 「누가 언제 3화를 여나」 열림 표 여섯 줄). 흉내 낸 방은 2화 칸의 시험과 같다(seoul-road-fixture.mjs).
// 칸 값을 정하는 셈은 season1-host-ep3.test.mjs, 부모 창의 다리는 seoul-ep2-entry.test.mjs, 실제 화면과 넘침은 seoul-ep3-road.browser.test.mjs가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import script from '../../drama/s1/ep03.mjs';
import {L,TEXT_TABLES} from '../../seoul-arrival/strings.mjs';
import {BOOTH,WRAP,IS,WAIT,GUEST3,ONE,TWO,EXAM,THREE,FOUR,NOW,road} from './seoul-road-fixture.mjs';

const NAMES=['첫 당번','사장님 나오셨습니다','냉장고 포스트잇','빈 연습실','한 번 더'];
const TOWN=/싱크타운|걸으며 말하는 마을/,PLAIN=['큰 goHome 학교로 가기','작은 startEp 1화 다시 하기'];

/* ── 열림 표 여섯 줄 ── */
test('열림 표 1: 손님의 3화 칸은 잠긴 채 「곧 열려요」이고 누를 것이 없다. 로그인은 2화 칸이 말한다',()=>{
 const f=road({cell:IS('login'),cell3:GUEST3}),three=f.spot(THREE);
 assert.ok(three.lock&&!three.now&&three.text.endsWith('곧 열려요'));assert.ok(!three.html.includes('<button'));assert.doesNotMatch(three.text,TOWN);
 assert.ok(f.spot(TWO).text.endsWith('로그인하면 2화가 이어져요'));assert.ok(!f.spot(FOUR).text.includes('곧 열려요'));assert.deepEqual(f.foot(),PLAIN);
});
test('열림 표 2: 2화를 마치지 않은 계정은 「2화를 마치면 열려요」이고 누를 것이 없다. 1화와 2화 칸, 맨 아래 묶음은 2화의 표대로다',()=>{
 for(const [cell,scenes] of [[IS('locked'),[BOOTH]],[IS('start'),[BOOTH,WRAP]],...[1,2,3,4,5].map(scene=>[IS('continue',scene),[BOOTH,WRAP]])]){
  const f=road({cell,cell3:IS('locked'),scenes}),old=road({cell,scenes}),three=f.spot(THREE);
  assert.ok(three.lock&&!three.now&&three.text.endsWith('2화를 마치면 열려요'),cell.state);assert.ok(!three.html.includes('<button'));assert.doesNotMatch(three.text,TOWN);
  for(const i of [ONE,TWO,EXAM,FOUR])assert.equal(f.spot(i).html,old.spot(i).html,'3화를 모르는 창과 같다');assert.deepEqual(f.foot(),old.foot());
 }
});
test('열림 표 3: 2화를 마치고 3화가 처음이면 3화 칸이 지금 여기이고 큰 단추가 「3화 시작」이다. 2화 칸은 「2화 끝」과 「다시 하기」 그대로다',()=>{
 for(const scenes of [[BOOTH,WRAP],[BOOTH]]){   // 이번 판의 기록에 1화 마침이 없어도(새 학생증을 받은 뒤) 표는 저장 통로의 답을 따른다
  const f=road({cell:IS('done'),cell3:IS('start'),scenes}),three=f.spot(THREE);
  assert.ok(three.now&&!three.lock&&three.text.includes(NOW)&&three.text.endsWith('3화 시작'));assert.doesNotMatch(three.text,TOWN);
  assert.ok(f.spot(TWO).text.endsWith('2화 끝|다시 하기')&&!f.spot(TWO).now&&!f.spot(TWO).lock);assert.ok(f.spot(ONE).text.endsWith('1화 끝')&&!f.spot(ONE).now&&!f.spot(ONE).lock);
  assert.equal(f.spots.filter(spot=>spot.outerHTML.includes(NOW)).length,1,'지금 여기는 하나다');assert.deepEqual([f.spot(EXAM).lock,f.spot(EXAM).text.includes('2화에서')],[false,false]);assert.ok(f.spot(FOUR).lock&&!f.spot(FOUR).text.includes('곧 열려요'));
  assert.deepEqual(f.foot(),['큰 startEp3 3화 시작','작은 goHome 학교로 가기','작은 startEp 1화 다시 하기']);
  f.$('#startEp3').click();f.$('#ep3Go').click();f.dot3.onclick();assert.deepEqual(f.log,Array(3).fill(['3화',IS('start')]),'큰 단추, 칸의 단추, 칸의 동그라미가 같은 일을 한다');
  f.log.length=0;f.$('#ep2Go').click();f.dot.onclick();assert.deepEqual(f.log,Array(2).fill(['2화',IS('done')]),'2화 칸은 2화를 다시 연다');
 }
});
test('열림 표 4: 3화를 하던 중이면 「이어 하기」와 멈춘 장면 이름이다',()=>{
 for(const [i,name] of NAMES.entries()){
  const f=road({cell:IS('done'),cell3:IS('continue',i+1)});assert.ok(f.spot(THREE).now&&f.spot(THREE).text.endsWith(`이어 하기|${name}`),name);assert.ok(!f.spot(FOUR).text.includes('곧 열려요'));
  assert.deepEqual(f.foot(),['큰 startEp3 이어 하기',`3화 · ${name}`,'작은 goHome 학교로 가기','작은 startEp 1화 다시 하기']);f.$('#startEp3').click();assert.deepEqual(f.log,[['3화',IS('continue',i+1)]]);
 }
});
test('열림 표 5: 3화를 마쳤으면 「3화 끝」과 「다시 하기」이고 4화 칸이 「곧 열려요」다. 다시 하는 중에는 4화 칸에 지난 글이 남지 않는다',()=>{
 const f=road({cell:IS('done'),cell3:IS('done')});assert.ok(f.spot(THREE).now&&f.spot(THREE).text.endsWith('3화 끝|다시 하기'));assert.doesNotMatch(f.spot(THREE).text,TOWN);
 assert.ok(f.spot(FOUR).lock&&!f.spot(FOUR).now&&f.spot(FOUR).text.endsWith('곧 열려요')&&!f.spot(FOUR).html.includes('<button'));assert.deepEqual(f.foot(),PLAIN);
 f.$('#ep3Go').click();assert.deepEqual(f.log,[['3화',IS('done')]]);f.cell3=IS('continue',2);f.ep2Refresh();assert.ok(!f.spot(FOUR).text.includes('곧 열려요'));assert.equal(f.spot(FOUR).html,road({cell:IS('done')}).spot(FOUR).html);
});
test('열림 표 6: 고를 것이 있거나 읽지 못했으면 2화 칸과 같은 글과 단추이고, 누르면 3화 다리로 고르기 창을 열거나 다시 불러온다',async()=>{
 const tail=(f,i)=>f.spot(i).html.replace(/<span class="dot"[\s\S]*$/,'').replace(/ep[23]Go/,'').match(/(?:<span class="town">[^<]*<\/span>)?<button class="ep2-go"[\s\S]*$/)[0].split('</button>')[0];
 for(const reason of ['고를것있음','읽지못함']){const f=road({cell:WAIT(reason),cell3:WAIT(reason)});assert.equal(tail(f,THREE),tail(f,TWO),reason);assert.ok(!f.spot(THREE).lock&&!f.spot(THREE).now);assert.doesNotMatch(f.spot(THREE).text,TOWN);assert.deepEqual(f.foot(),PLAIN);}
 const choose=road({cell:WAIT('고를것있음'),cell3:WAIT('고를것있음')});choose.calls.choose3=()=>true;choose.$('#ep3Go').click();assert.deepEqual(choose.log,[['choose3']]);
 for(const reason of ['고를것있음','읽지못함']){
  const f=road({cell:WAIT(reason),cell3:WAIT(reason)});let done;f.calls.choose3=()=>false;f.calls.recheck3=()=>new Promise(resolve=>{done=()=>{f.cell=IS('done');f.cell3=IS('start');resolve();};});
  f.$('#ep3Go').focus();f.$('#ep3Go').click();assert.ok(f.spot(THREE).text.endsWith('내 진도를 불러오고 있어요')&&f.spot(THREE).html.includes('aria-disabled="true"'));assert.equal(f.focused,f.$('#ep3Go'),'초점이 단추에 남는다');
  f.$('#ep3Go').click();f.$('#ep2Go').click();assert.deepEqual(f.log.filter(([name])=>name.startsWith('recheck')),[['recheck3']],'기록은 하나라 기다리는 동안에는 2화 칸을 눌러도 다시 묻지 않는다');
  done();await null;await null;await null;assert.ok(f.spot(THREE).text.endsWith('3화 시작')&&f.spot(THREE).now);assert.equal(f.focused,f.$('#ep3Go'));assert.deepEqual(f.foot()[0],'큰 startEp3 3화 시작');
 }
 const loading=road({cell:WAIT('불러오는중'),cell3:WAIT('불러오는중')});assert.ok(loading.spot(THREE).text.endsWith('내 진도를 불러오고 있어요')&&!loading.spot(THREE).html.includes('<button')&&loading.spot(THREE).lock);
});
test('저장하지 않는 판의 3화 칸은 「저장된 내 길에서 이어 보기」이고, 누르면 부모 창이 옮긴다. 서울행을 마친 것으로 적지 않는다',()=>{
 const f=road({cell:IS('saved'),cell3:IS('saved')});f.calls.saved3=()=>true;assert.ok(f.spot(THREE).text.endsWith('저장된 내 길에서 이어 보기')&&!f.spot(THREE).lock&&!f.spot(THREE).now);assert.deepEqual(f.foot(),PLAIN);
 f.$('#ep3Go').click();f.$('#ep2Go').click();f.$('#goHome').click();assert.deepEqual(f.log,[['saved3']],'옮기는 중에는 다른 단추도 움직이지 않는다');
});

/* ── 2화를 다시 하는 중, 스위치, 옛 다리 ── */
test('2화를 다시 하는 중이어도 지금 할 화는 3화다: 큰 단추는 3화이고, 2화는 2화 칸의 「이어 하기」로 잇는다',()=>{
 const f=road({cell:IS('continue',2),cell3:IS('start')});assert.ok(f.spot(THREE).now&&!f.spot(TWO).now&&!f.spot(TWO).lock);assert.ok(f.spot(TWO).text.endsWith('이어 하기|동아리 박람회'));
 assert.deepEqual([f.spot(EXAM).lock,f.spot(EXAM).text.includes('2화에서')],[false,false],'첫 오디션은 이미 지났다');assert.equal(f.foot()[0],'큰 startEp3 3화 시작');
 f.$('#ep2Go').click();f.$('#startEp3').click();assert.deepEqual(f.log,[['2화',IS('continue',2)],['3화',IS('start')]]);
});
test('3화를 모르는 옛 다리와 3화 스위치가 닫힌 창은 지금 모양 그대로다. 다리가 던져도 같다',()=>{
 for(const cell of [IS('start'),IS('continue',4),IS('done'),IS('login'),WAIT('읽지못함')]){
  const old=road({cell});for(const ep3 of [undefined,{cell:undefined},{cell:()=>null},{cell(){throw Error('읽지 못함');}}]){const f=road({cell,host:{ep3}});assert.equal(f.spots.map(spot=>spot.outerHTML).join(''),old.spots.map(spot=>spot.outerHTML).join(''));assert.deepEqual(f.foot(),old.foot());assert.ok(!f.spot(THREE).html.includes('ep3'));}
  assert.ok(old.spot(THREE).text.endsWith('곧 열려요|싱크타운이 열려요|걸으며 말하는 마을')&&old.spot(THREE).lock);
 }
});

/* ── 기록이 바뀌었다는 알림 ── */
test('부모 창이 알리면 3화 값만 달라져도 다시 그리고, 자판 초점은 같은 화의 단추로 넘긴다',()=>{
 const f=road({cell:IS('done'),cell3:IS('start')});f.$('#startEp3').focus();const before=f.spots.map(spot=>spot.outerHTML);f.ep2Refresh();assert.deepEqual(f.spots.map(spot=>spot.outerHTML),before,'값이 그대로면 손대지 않는다');
 f.cell3=IS('continue',4);f.ep2Refresh();assert.ok(f.spot(THREE).text.endsWith('이어 하기|빈 연습실'));assert.equal(f.focused,f.$('#startEp3'));
 f.cell3=IS('done');f.ep2Refresh();assert.equal(f.focused,f.$('#ep3Go'),'큰 3화 단추가 없어졌으면 2화 칸이 아니라 3화 칸의 단추로 넘긴다');
 f.cell=IS('locked');f.cell3=IS('locked');f.ep2Refresh();assert.equal(f.focused,f.$('#goHome'),'두 화의 단추가 다 없어졌으면 맨 아래 묶음의 단추로 넘긴다');
 const g=road({cell:IS('start'),cell3:IS('locked')});g.$('#startEp2').focus();g.cell=IS('done');g.cell3=IS('start');g.ep2Refresh();assert.equal(g.focused,g.$('#ep2Go'),'2화 단추의 초점은 2화 칸에 남는다');
});
test('누르는 사이 기록이 달라졌으면 움직이지 않고 지금 답을 보인다. 여는 값끼리는 그대로 연다',()=>{
 const f=road({cell:IS('done'),cell3:IS('start')});f.cell=f.cell3=WAIT('고를것있음');f.$('#startEp3').click();assert.deepEqual(f.log,[]);assert.ok(f.spot(THREE).text.endsWith('이어 갈 기록을 골라 주세요'));
 const g=road({cell:IS('done'),cell3:IS('start')});g.cell3=IS('continue',3);g.$('#startEp3').click();assert.deepEqual(g.log,[['3화',IS('continue',3)]]);
 const h=road({cell:IS('done'),cell3:IS('done')});h.cell=IS('login');h.cell3=GUEST3;h.$('#ep3Go').click();assert.deepEqual(h.log,[]);assert.ok(h.spot(THREE).text.endsWith('곧 열려요')&&h.spot(THREE).lock,'로그아웃했으면 손님의 칸이다');
});

/* ── 글 ── */
test('장면 이름 다섯은 3화 대본의 촬영일 이름이고, 3화 강의 자료와 세 언어에서 같다',()=>{
 const f=road();assert.deepEqual(f.EP3_SCENES,NAMES);assert.deepEqual(script.촬영일.slice(1,5).map(day=>day.이름.replace(/^장면 \d+: /,'')),NAMES.slice(0,4));
 const {lesson}=JSON.parse(fs.readFileSync(new URL('../../drama/pilot/world-lesson-s1e03.json',import.meta.url),'utf8'));
 assert.deepEqual(f.EP3_SCENES,lesson.scenes.map(scene=>scene.title.ko));for(const lang of ['en','mn'])assert.deepEqual(f.EP3_SCENES.map(name=>L(name,null,lang)),lesson.scenes.map(scene=>scene.title[lang]),lang);
});
test('3화 칸의 글이 모두 세 언어에 있고, 다른 언어에서 한국어가 섞이지 않는다',()=>{
 const f=road();
 const words=[IS('start'),IS('done'),IS('saved'),IS('locked'),GUEST3,WAIT('불러오는중'),WAIT('고를것있음'),WAIT('읽지못함'),...[1,2,3,4,5].map(scene=>IS('continue',scene))].flatMap(cell=>Object.values(f.ep3Words(cell)));
 for(const key of [...new Set([...words,'3화','3화에서 더 와요.','4화가 열리면 더 와요.'])])for(const lang of ['en','mn']){assert.ok(TEXT_TABLES.UI[lang][key],`${lang}: ${key}`);assert.doesNotMatch(TEXT_TABLES.UI[lang][key],/[가-힣]|(\d|\})-р/,`${key}: 좁은 칸에서 「1-」와 「р」로 갈라지지 않게 붙임표는 U+2011이다`);}
 for(const lang of ['en','mn'])for(const cell3 of [IS('start'),IS('continue',4),IS('done'),IS('saved'),IS('locked'),GUEST3,WAIT('읽지못함')])assert.doesNotMatch(road({cell:IS('done'),cell3,lang}).spot(THREE).text,/[가-힣]/,`${lang} ${cell3.state}`);
});

/* ── 객석 ── */
test('객석: 3화의 팬은 2화 사람들 다음 자리부터 이어 앉고, 1화와 2화의 자리는 그대로다. 겹치거나 빠지는 자리가 없다',()=>{
 for(const dream of ['idol','actor']){
  const f=road({dream}),H=f.HALLS[dream],{people,friendSeats}=H.data,one={n:5,t2:true,tr:true},two={n:9,t2:true,tr:true},three={n:8,t2:true,tr:true};
  const before=f.litSeats(H,{s1e01:one,s1e02:two}),all=f.litSeats(H,{s1e01:one,s1e02:two,s1e03:three});
  assert.deepEqual(all,[...people.slice(0,25),friendSeats[0],friendSeats[1],friendSeats[2]],'말한 여덟 줄, 한 번 더, 처음 보는 말이 모두 사람 자리다');assert.equal(new Set(all).size,all.length);assert.ok(before.every(seat=>all.includes(seat)));
  assert.equal(f.litCount({s1e01:one,s1e02:two,s1e03:three}),all.length,'「팬 n명」과 앉은 수가 같다');assert.equal(all.length-before.length,10);
  for(const c of [{n:8,t2:false,tr:false},{n:0,t2:true,tr:false},{n:3,t2:false,tr:true}])assert.equal(f.litCount({s1e03:c}),f.litSeats(H,{s1e03:c}).length);
 }
});
test('객석의 다음 무대: 3화가 열렸으면 2차 오디션이고 4화 다음이다. 2화를 다시 하는 중이거나 2화 객석을 못 보고 닫았어도 첫 오디션을 다시 말하지 않는다',()=>{
 for(const cell3 of [IS('start'),IS('continue',2),IS('done')])for(const cell of [IS('done'),IS('continue',1)])assert.deepEqual(road({cell,cell3}).nextStage(),{scene:1,when:'4화 다음'});
 assert.deepEqual(road({cell:IS('start'),cell3:IS('locked')}).nextStage(),{scene:0,when:'2화에서'});assert.deepEqual(road({cell:IS('login'),cell3:GUEST3}).nextStage(),{scene:0,when:'2화에서'});
});
