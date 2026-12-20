// 내 길의 4화와 5화 칸과 객석(장 261219-LIFE-seoul-drama-ep4-5-play 「누가 언제 여나」 열림 표). 흉내 낸 방은 2화와 3화 칸의 시험과 같다(seoul-road-fixture.mjs).
// 칸 값을 정하는 셈은 season1-host-ep45.test.mjs, 부모 창의 다리는 seoul-ep2-entry.test.mjs, 실제 화면과 넘침은 seoul-ep45-road.browser.test.mjs가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {L,TEXT_TABLES} from '../../seoul-arrival/strings.mjs';
import {IS,WAIT,GUEST3,ONE,TWO,EXAM,THREE,FOUR,EXAM2,FINAL,FIVE,SIX,NOW,road} from './seoul-road-fixture.mjs';

const NAMES4=['열','병원','2차 오디션','밤 연습실과 3시 14분','만두와 명단','한 번 더'];
const NAMES5=['노래방','최종 심사','두 「연기」','고향 음식 부스','공연장 입구','국제처 전화','그날 밤의 방','한 번 더'];
const PLAIN=['큰 goHome 학교로 가기','작은 startEp 1화 다시 하기'],DONE=IS('done');
// 3화까지 마친 계정
const after3=(cell4,cell5=IS('locked'),more={})=>road({cell:DONE,cell3:DONE,cell4,cell5,...more});
const only=(f,i)=>f.spots.filter(spot=>spot.outerHTML.includes(NOW)).length===1&&f.spot(i).now;

/* ── 열림 표 ── */
test('열림 표 1: 손님의 4화와 5화 칸은 잠긴 채 「곧 열려요」이고 누를 것이 없다',()=>{
 const f=road({cell:IS('login'),cell3:GUEST3,cell4:GUEST3,cell5:GUEST3});
 for(const i of [FOUR,FIVE]){const spot=f.spot(i);assert.ok(spot.lock&&!spot.now&&spot.text.endsWith('곧 열려요'),i);assert.ok(!spot.html.includes('<button'),i);}
 assert.ok(!f.spot(SIX).text.includes('곧 열려요'));assert.deepEqual(f.foot(),PLAIN);
});
test('열림 표 2: 3화를 마치지 않은 계정은 4화 칸이 「3화를 마치면 열려요」, 5화 칸이 「곧 열려요」다. 1화부터 3화 칸과 맨 아래 묶음은 4화를 모르는 창과 같다',()=>{
 for(const [cell,cell3] of [[IS('start'),IS('locked')],[DONE,IS('start')],[DONE,IS('continue',3)],[IS('continue',2),IS('locked')]]){
  const f=road({cell,cell3,cell4:IS('locked'),cell5:IS('locked')}),old=road({cell,cell3});
  assert.ok(f.spot(FOUR).lock&&f.spot(FOUR).text.endsWith('3화를 마치면 열려요')&&!f.spot(FOUR).html.includes('<button'),cell3.state);
  assert.ok(f.spot(FIVE).lock&&f.spot(FIVE).text.endsWith('곧 열려요')&&!f.spot(FIVE).html.includes('<button'),cell3.state);
  for(const i of [ONE,TWO,EXAM,THREE,EXAM2,FINAL,SIX])assert.equal(f.spot(i).html,old.spot(i).html,`${cell3.state} ${i}`);assert.deepEqual(f.foot(),old.foot());
 }
});
test('열림 표 3: 3화를 마치고 4화가 처음이면 4화 칸이 지금 여기이고 큰 단추가 「4화 시작」이다. 5화 칸은 「4화를 마치면 열려요」다',()=>{
 const f=after3(IS('start'));assert.ok(only(f,FOUR)&&!f.spot(FOUR).lock&&f.spot(FOUR).text.includes(NOW)&&f.spot(FOUR).text.endsWith('4화 시작'));
 assert.ok(f.spot(THREE).text.endsWith('3화 끝|다시 하기')&&!f.spot(THREE).now&&!f.spot(THREE).lock);
 assert.ok(f.spot(FIVE).lock&&f.spot(FIVE).text.endsWith('4화를 마치면 열려요')&&!f.spot(FIVE).html.includes('<button'));
 assert.ok(f.spot(EXAM2).lock&&f.spot(FINAL).lock,'2차 오디션과 최종 심사는 아직이다');
 assert.deepEqual(f.foot(),['큰 startEp4 4화 시작','작은 goHome 학교로 가기','작은 startEp 1화 다시 하기']);
 f.$('#startEp4').click();f.$('#ep4Go').click();f.dot4.onclick();assert.deepEqual(f.log,Array(3).fill(['4화',IS('start')]),'큰 단추, 칸의 단추, 칸의 동그라미가 같은 일을 한다');
 f.log.length=0;f.$('#ep3Go').click();assert.deepEqual(f.log,[['3화',DONE]],'3화 칸은 3화를 다시 연다');
});
test('열림 표 4: 4화를 하던 중이면 「이어 하기」와 멈춘 장면 이름이고, 2차 오디션(셋째 장면)을 지나면 그 칸이 잠기지 않는다',()=>{
 for(const [i,name] of NAMES4.entries()){
  const f=after3(IS('continue',i+1));assert.ok(only(f,FOUR)&&f.spot(FOUR).text.endsWith(`이어 하기|${name}`),name);assert.ok(f.spot(FIVE).text.endsWith('4화를 마치면 열려요'));
  assert.equal(f.spot(EXAM2).lock,i+1<=3,`${name}: 2차 오디션`);assert.ok(f.spot(FINAL).lock);
  assert.deepEqual(f.foot(),['큰 startEp4 이어 하기',`4화 · ${name}`,'작은 goHome 학교로 가기','작은 startEp 1화 다시 하기']);f.$('#startEp4').click();assert.deepEqual(f.log,[['4화',IS('continue',i+1)]]);
 }
});
test('열림 표 5: 4화를 마쳤으면 「4화 끝」과 「다시 하기」이고, 5화 칸이 지금 여기이며 큰 단추가 「5화 시작」이다',()=>{
 const f=after3(DONE,IS('start'));assert.ok(f.spot(FOUR).text.endsWith('4화 끝|다시 하기')&&!f.spot(FOUR).now&&!f.spot(FOUR).lock);
 assert.ok(only(f,FIVE)&&!f.spot(FIVE).lock&&f.spot(FIVE).text.endsWith('5화 시작'));assert.ok(!f.spot(EXAM2).lock&&!f.spot(FINAL).lock,'지금 칸 아래는 잠기지 않는다');
 assert.deepEqual(f.foot(),['큰 startEp5 5화 시작','작은 goHome 학교로 가기','작은 startEp 1화 다시 하기']);
 f.$('#startEp5').click();f.$('#ep5Go').click();f.dot5.onclick();f.$('#ep4Go').click();assert.deepEqual(f.log,[...Array(3).fill(['5화',IS('start')]),['4화',DONE]]);
});
test('열림 표 6: 5화를 하던 중이면 「이어 하기」와 멈춘 장면 이름이고, 4화 칸은 「4화 끝」과 「다시 하기」 그대로다',()=>{
 for(const [i,name] of NAMES5.entries()){
  const f=after3(DONE,IS('continue',i+1));assert.ok(only(f,FIVE)&&f.spot(FIVE).text.endsWith(`이어 하기|${name}`),name);assert.ok(f.spot(FOUR).text.endsWith('4화 끝|다시 하기'));
  assert.deepEqual(f.foot(),['큰 startEp5 이어 하기',`5화 · ${name}`,'작은 goHome 학교로 가기','작은 startEp 1화 다시 하기']);assert.ok(!f.spot(SIX).text.includes('곧 열려요'));
 }
});
test('열림 표 7: 5화를 마쳤으면 「5화 끝」과 「다시 하기」이고 6화 칸이 「곧 열려요」다. 다시 하는 중에는 6화 칸에 지난 글이 남지 않는다',()=>{
 const f=after3(DONE,DONE);assert.ok(only(f,FIVE)&&f.spot(FIVE).text.endsWith('5화 끝|다시 하기'));assert.ok(f.spot(FOUR).text.endsWith('4화 끝|다시 하기'));
 assert.ok(f.spot(SIX).lock&&!f.spot(SIX).now&&f.spot(SIX).text.endsWith('곧 열려요')&&!f.spot(SIX).html.includes('<button'));assert.deepEqual(f.foot(),PLAIN);
 f.cell5=IS('continue',2);f.ep2Refresh();assert.ok(!f.spot(SIX).text.includes('곧 열려요'));assert.equal(f.spot(SIX).html,road({cell:DONE}).spot(SIX).html);
});
test('다시 하는 판: 3화나 4화를 다시 하는 중이어도 지금 할 화는 가장 뒤의 화이고, 다시 하던 화는 그 칸의 「이어 하기」로 잇는다',()=>{
 const f=road({cell:DONE,cell3:IS('continue',2),cell4:IS('start'),cell5:IS('locked')});assert.ok(only(f,FOUR)&&f.spot(THREE).text.endsWith('이어 하기|사장님 나오셨습니다'));assert.equal(f.foot()[0],'큰 startEp4 4화 시작');
 const g=after3(IS('continue',5),IS('start'));assert.ok(only(g,FIVE)&&g.spot(FOUR).text.endsWith('이어 하기|만두와 명단'));assert.equal(g.foot()[0],'큰 startEp5 5화 시작');
 g.$('#ep4Go').click();g.$('#startEp5').click();assert.deepEqual(g.log,[['4화',IS('continue',5)],['5화',IS('start')]]);
});
test('고를 것이 있거나 읽지 못했으면 3화 칸과 같은 글과 단추이고, 누르면 그 화의 다리로 고르기 창을 열거나 다시 불러온다',async()=>{
 const tail=(f,i)=>f.spot(i).html.replace(/<span class="dot"[\s\S]*$/,'').replace(/ep[2-5]Go/,'').match(/(?:<span class="town">[^<]*<\/span>)?<button class="ep2-go"[\s\S]*$/)[0].split('</button>')[0];
 for(const reason of ['고를것있음','읽지못함']){const w=WAIT(reason),f=road({cell:w,cell3:w,cell4:w,cell5:w});for(const i of [FOUR,FIVE]){assert.equal(tail(f,i),tail(f,THREE),`${reason} ${i}`);assert.ok(!f.spot(i).lock&&!f.spot(i).now);}assert.deepEqual(f.foot(),PLAIN);}
 for(const n of [4,5]){
  const w=WAIT('고를것있음'),f=road({cell:w,cell3:w,cell4:w,cell5:w});f.calls[`choose${n}`]=()=>true;f.$(`#ep${n}Go`).click();assert.deepEqual(f.log,[[`choose${n}`]]);
  const g=road({cell:WAIT('읽지못함'),cell3:WAIT('읽지못함'),cell4:WAIT('읽지못함'),cell5:WAIT('읽지못함')});let done;g.calls[`recheck${n}`]=()=>new Promise(resolve=>{done=()=>{g.cell=g.cell3=DONE;g.cell4=n===4?IS('start'):DONE;g.cell5=n===4?IS('locked'):IS('start');resolve();};});
  g.$(`#ep${n}Go`).focus();g.$(`#ep${n}Go`).click();assert.ok(g.spot(n===4?FOUR:FIVE).text.endsWith('내 진도를 불러오고 있어요'));assert.equal(g.focused,g.$(`#ep${n}Go`));
  g.$('#ep3Go').click();assert.deepEqual(g.log.filter(([name])=>name.startsWith('recheck')),[[`recheck${n}`]],'기록은 하나라 기다리는 동안에는 다른 칸을 눌러도 다시 묻지 않는다');
  done();await null;await null;await null;assert.ok(only(g,n===4?FOUR:FIVE));assert.equal(g.focused,g.$(`#ep${n}Go`));assert.equal(g.foot()[0],`큰 startEp${n} ${n}화 시작`);
 }
 const loading=WAIT('불러오는중'),h=road({cell:loading,cell3:loading,cell4:loading,cell5:loading});for(const i of [FOUR,FIVE])assert.ok(h.spot(i).text.endsWith('내 진도를 불러오고 있어요')&&!h.spot(i).html.includes('<button')&&h.spot(i).lock);
});
test('저장하지 않는 판의 4화와 5화 칸은 「저장된 내 길에서 이어 보기」이고, 누르면 그 화의 다리로 옮긴다',()=>{
 for(const n of [4,5]){const s=IS('saved'),f=road({cell:s,cell3:s,cell4:s,cell5:s});f.calls[`saved${n}`]=()=>true;assert.ok(f.spot(n===4?FOUR:FIVE).text.endsWith('저장된 내 길에서 이어 보기'));
  f.$(`#ep${n}Go`).click();f.$('#ep3Go').click();assert.deepEqual(f.log,[[`saved${n}`]],'옮기는 중에는 다른 단추도 움직이지 않는다');}
});

/* ── 스위치와 옛 다리 ── */
test('4화나 5화를 모르는 옛 다리와 스위치가 닫힌 창은 그 칸이 지금 모양이다: 앞 화를 마쳤으면 「곧 열려요」뿐이다. 다리가 던져도 같다',()=>{
 for(const ep4 of [undefined,{cell:undefined},{cell:()=>null},{cell(){throw Error('읽지 못함');}}]){
  const f=road({cell:DONE,cell3:DONE,host:{ep4}});assert.ok(f.spot(FOUR).lock&&f.spot(FOUR).text.endsWith('곧 열려요')&&!f.spot(FOUR).html.includes('ep4'));assert.ok(!f.spot(FIVE).text.includes('곧 열려요'));assert.deepEqual(f.foot(),PLAIN);
 }
 for(const ep5 of [undefined,{cell:()=>null},{cell(){throw Error('읽지 못함');}}]){
  const f=road({cell:DONE,cell3:DONE,cell4:DONE,host:{ep5}});assert.ok(f.spot(FIVE).lock&&f.spot(FIVE).text.endsWith('곧 열려요')&&!f.spot(FIVE).html.includes('ep5'));assert.ok(only(f,FOUR));
 }
 // 4화 다리가 없는 창에 5화만 열려 있어도 지금 칸은 5화 하나다
 const lone=road({cell:DONE,cell3:DONE,cell5:IS('start'),host:{ep4:{cell:()=>null}}});assert.ok(only(lone,FIVE)&&!lone.spot(THREE).now);
 const old=road({cell:DONE,cell3:IS('start')}),none=road({cell:DONE,cell3:IS('start'),host:{ep4:{cell:()=>null},ep5:{cell:()=>null}}});assert.equal(none.spots.map(spot=>spot.outerHTML).join(''),old.spots.map(spot=>spot.outerHTML).join(''));
});

/* ── 알림과 누르는 사이 ── */
test('부모 창이 알리면 4화나 5화 값만 달라져도 다시 그리고, 자판 초점은 같은 화의 단추로 넘긴다',()=>{
 const f=after3(IS('start'));f.$('#startEp4').focus();const before=f.spots.map(spot=>spot.outerHTML);f.ep2Refresh();assert.deepEqual(f.spots.map(spot=>spot.outerHTML),before,'값이 그대로면 손대지 않는다');
 f.cell4=IS('continue',2);f.ep2Refresh();assert.ok(f.spot(FOUR).text.endsWith('이어 하기|병원'));assert.equal(f.focused,f.$('#startEp4'));
 f.cell4=DONE;f.ep2Refresh();assert.equal(f.focused,f.$('#ep4Go'),'큰 4화 단추가 없어졌으면 4화 칸의 단추로 넘긴다');
 const g=after3(DONE,IS('start'));g.$('#startEp5').focus();g.cell5=IS('continue',7);g.ep2Refresh();assert.ok(g.spot(FIVE).text.endsWith('이어 하기|그날 밤의 방'));g.cell5=DONE;g.ep2Refresh();assert.equal(g.focused,g.$('#ep5Go'));
});
test('누르는 사이 기록이 달라졌으면 움직이지 않고 지금 답을 보인다. 여는 값끼리는 그대로 연다',()=>{
 const f=after3(IS('start'));f.cell4=WAIT('고를것있음');f.$('#startEp4').click();assert.deepEqual(f.log,[]);assert.ok(f.spot(FOUR).text.endsWith('이어 갈 기록을 골라 주세요'));
 const g=after3(DONE,IS('start'));g.cell5=IS('continue',3);g.$('#startEp5').click();assert.deepEqual(g.log,[['5화',IS('continue',3)]]);
 const h=after3(DONE,DONE);h.cell=IS('login');h.cell3=h.cell4=h.cell5=GUEST3;h.$('#ep5Go').click();assert.deepEqual(h.log,[]);assert.ok(h.spot(FIVE).text.endsWith('곧 열려요')&&h.spot(FIVE).lock,'로그아웃했으면 손님의 칸이다');
});

/* ── 글 ── */
const lessonOf=ep=>JSON.parse(fs.readFileSync(new URL(`../../drama/pilot/world-lesson-${ep}.json`,import.meta.url),'utf8')).lesson;
const titlesOf=(file,n)=>{const text=fs.readFileSync(new URL(`../../drama/pilot/${file}`,import.meta.url),'utf8');return Array.from({length:n},(_,i)=>new RegExp(`'scene-${i+1}\\.title': \\['([^']+)', '([^']+)'\\]`).exec(text).slice(1));};
test('4화 장면 이름 여섯은 계약의 장면 나눔이고, 4화 강의 자료와 세 언어에서 같다',()=>{
 const f=road();assert.deepEqual(f.EP4_SCENES,NAMES4);const lesson=lessonOf('s1e04');
 assert.deepEqual(f.EP4_SCENES,lesson.scenes.map(scene=>scene.title.ko));for(const lang of ['en','mn'])assert.deepEqual(f.EP4_SCENES.map(name=>L(name,null,lang)),lesson.scenes.map(scene=>scene.title[lang]),lang);
});
test('5화 장면 이름 여덟은 계약의 장면 나눔이고, 5화 강의 원고와 한국어, 영어, 몽골어에서 같다(「최종 심사」는 꿈 장면과 같은 Final audition)',()=>{
 const f=road();assert.deepEqual(f.EP5_SCENES,NAMES5);
 const en=titlesOf('_src/content-ep05.mjs',8),mn=titlesOf('content-ep05-mn.mjs',8);
 assert.deepEqual(f.EP5_SCENES,en.map(([ko])=>ko));assert.deepEqual(f.EP5_SCENES,mn.map(([ko])=>ko));
 assert.deepEqual(f.EP5_SCENES.map(name=>L(name,null,'mn')),mn.map(([,text])=>text));
 for(const [i,name] of f.EP5_SCENES.entries())assert.equal(L(name,null,'en'),en[i][1],name);
});
test('4화와 5화 칸의 글이 모두 세 언어에 있고, 다른 언어에서 한국어가 섞이지 않는다(대본이 일부러 남긴 「연기」만 그대로다)',()=>{
 const f=road();
 const cells=[IS('start'),IS('done'),IS('saved'),IS('locked'),GUEST3,WAIT('불러오는중'),WAIT('고를것있음'),WAIT('읽지못함')];
 const words=[...cells,...NAMES4.map((_,i)=>IS('continue',i+1))].flatMap(c=>Object.values(f.laterWords(f.LATER[0],c))).concat([...cells,...NAMES5.map((_,i)=>IS('continue',i+1))].flatMap(c=>[...Object.values(f.laterWords(f.LATER[1],c)),...Object.values(f.laterWords(f.LATER[1],c,IS('start')))]));
 const extra=['4화','5화','아픈 날','봄 축제','4화에서 더 와요.','5화가 열리면 더 와요.','5화에서 더 와요.','6화가 열리면 더 와요.','시험 전날, 병원에 가기','고향 음식 부스 열고, 입구에서 표 확인하기','촬영하는 날'];
 for(const key of [...new Set([...words,...extra])])for(const lang of ['en','mn']){
  assert.ok(TEXT_TABLES.UI[lang][key],`${lang}: ${key}`);assert.doesNotMatch(TEXT_TABLES.UI[lang][key].replace('연기',''),/[가-힣]|(\d|\})-р/,`${key}: 좁은 칸에서 「4-」와 「р」로 갈라지지 않게 붙임표는 U+2011이다`);
 }
 for(const lang of ['en','mn'])for(const [cell4,cell5] of [[IS('start'),IS('locked')],[IS('continue',4),IS('locked')],[DONE,IS('start')],[DONE,IS('continue',2)],[DONE,DONE],[IS('locked'),IS('locked')],[GUEST3,GUEST3],[WAIT('읽지못함'),WAIT('읽지못함')]]){
  const g=road({cell:DONE,cell3:DONE,cell4,cell5,lang});for(const i of [FOUR,FIVE,SIX])assert.doesNotMatch(g.spot(i).text,/[가-힣]/,`${lang} ${cell4.state} ${cell5.state} ${i}`);
 }
});

/* ── 객석 ── */
test('객석: 4화와 5화의 팬은 3화 사람들 다음 자리부터 이어 앉고, 앞 화의 자리는 그대로다. 겹치거나 빠지는 자리가 없다',()=>{
 for(const dream of ['idol','actor']){
  const f=road({dream}),H=f.HALLS[dream],{people,friendSeats}=H.data,one={n:5,t2:true,tr:true},two={n:9,t2:true,tr:true},three={n:8,t2:true,tr:true},four={n:7,t2:true,tr:false},five={n:6,t2:false,tr:true};
  const upTo3={s1e01:one,s1e02:two,s1e03:three},upTo4={...upTo3,s1e04:four},all={...upTo4,s1e05:five};
  const seats3=f.litSeats(H,upTo3),seats4=f.litSeats(H,upTo4),seats5=f.litSeats(H,all);
  assert.deepEqual(seats5,[...people.slice(0,25+8+7),...friendSeats],'4화의 여덟과 5화의 일곱이 모두 사람 자리다');assert.equal(new Set(seats5).size,seats5.length);
  assert.ok(seats3.every(seat=>seats4.includes(seat))&&seats4.every(seat=>seats5.includes(seat)));assert.deepEqual([seats4.length-seats3.length,seats5.length-seats4.length],[8,7]);
  assert.equal(f.litCount(all),seats5.length,'「팬 n명」과 앉은 수가 같다');
 }
});
test('객석의 다음 무대: 4화에서 2차 오디션을 지나면 최종 심사(4화 다음), 5화에서 최종 심사를 지나면 촬영하는 날(6화 다음)이다',()=>{
 const at=(cell4,cell5,best={})=>road({cell:DONE,cell3:DONE,cell4,cell5,best}).nextStage();
 for(const c of [IS('start'),IS('continue',3)])assert.deepEqual(at(c,IS('locked')),{scene:1,when:'4화 다음'},'2차 오디션 전');
 for(const [c4,c5] of [[IS('continue',4),IS('locked')],[DONE,IS('start')],[DONE,IS('continue',2)]])assert.deepEqual(at(c4,c5),{scene:2,when:'4화 다음'},`${c4.state} ${c5.state}`);
 for(const [c4,c5,best] of [[DONE,IS('continue',3),{}],[DONE,DONE,{}],[DONE,IS('continue',1),{s1e05:{n:3,t2:false,tr:false}}]])assert.deepEqual(at(c4,c5,best),{scene:7,when:'6화 다음'},`${c5.state}`);
 assert.deepEqual(at(IS('start'),IS('locked'),{s1e04:{n:2,t2:false,tr:false}}),{scene:2,when:'4화 다음'},'이 기기에서 4화 객석을 봤으면 2차 오디션을 지났다');
 const f=road();assert.equal(f.stageName({scene:7}),'촬영하는 날');assert.equal(f.stageName({scene:2}),f.DREAM.idol.scenes[2]);
 assert.deepEqual(road({cell:DONE,cell3:IS('start')}).nextStage(),{scene:1,when:'4화 다음'},'4화를 모르는 창은 3화 때 그대로다');
});
