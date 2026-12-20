// 내 길의 6화 칸과 6화 뒤의 자리(장 261220-LIFE-seoul-drama-ep6-8-play 「누가 언제 여나」). 4화와 5화 칸의 나머지 값(고르기, 다시 불러오기, 저장된 내 길)은 같은 코드라
// seoul-ep45-road.test.mjs가 본다. 여기는 6화 칸의 열림, 촬영하는 날 카드가 잠기지 않는 때, 7화 칸의 「곧 열려요」, 다음 무대의 이름, 객석 자리, 글 세 언어를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {L,TEXT_TABLES} from '../../seoul-arrival/strings.mjs';
import {road,IS,WAIT,GUEST3,FOUR,FIVE,FINAL,SIX,SHOOT,SEVEN,NOW} from './seoul-road-fixture.mjs';

const DONE=IS('done'),NAMES6=['첫 연습','답장은 「ㅇㅇ」','바다, 그리고 카페 문','그날 밤의 방','촬영 전','옥상, 첫 빈 줄','옥상, 진짜 이유','한 번 더'];
const after5=(cell6,options={})=>road({cell:DONE,cell3:DONE,cell4:DONE,cell5:DONE,cell6,...options});
const only=(f,i)=>f.spots.filter(spot=>spot.outerHTML.includes(NOW)).length===1&&f.spot(i).now;

test('길의 차례: 6화 다음이 촬영하는 날, 그다음이 7화다',()=>{
 const f=road();assert.ok(f.ROAD[SIX].t.startsWith('6화 ')&&f.ROAD[SHOOT].shoot&&f.ROAD[SEVEN].t.startsWith('7화 '));assert.deepEqual(f.LATER.slice(0,3).map(e=>[e.ep,e.n]),[['s1e04',4],['s1e05',5],['s1e06',6]]);
});
test('6화 칸: 손님과 5화가 열리지 않은 계정은 「곧 열려요」, 5화가 열린 계정은 「5화를 마치면 열려요」다',()=>{
 const spot=(cell5,cell6,cell4=DONE)=>road({cell:DONE,cell3:DONE,cell4,cell5,cell6}).spot(SIX);
 for(const [cell5,cell6,cell4,want] of [[GUEST3,GUEST3,GUEST3,'곧 열려요'],[IS('locked'),IS('locked'),IS('start'),'곧 열려요'],[IS('start'),IS('locked'),DONE,'5화를 마치면 열려요'],[IS('continue',3),IS('locked'),DONE,'5화를 마치면 열려요'],[DONE,IS('locked'),DONE,'5화를 마치면 열려요']]){
  const s=spot(cell5,cell6,cell4);assert.ok(s.text.endsWith(want)&&s.lock&&!s.now&&!s.html.includes('<button'),`${cell5.state} ${want}: ${s.text}`);
 }
});
test('5화를 마치면 6화 칸이 지금 여기이고 큰 단추가 「6화 시작」이다. 누르면 6화가 열린다',()=>{
 const f=after5(IS('start'));assert.ok(only(f,SIX)&&!f.spot(SIX).lock&&f.spot(SIX).text.endsWith('6화 시작'));assert.ok(f.spot(FIVE).text.endsWith('5화 끝|다시 하기')&&!f.spot(FIVE).lock&&!f.spot(FINAL).lock);
 assert.ok(f.spot(SHOOT).lock,'촬영하는 날은 아직 잠긴 채다');assert.deepEqual(f.foot(),['큰 startEp6 6화 시작','작은 goHome 학교로 가기','작은 startEp 1화 다시 하기']);
 f.$('#startEp6').click();f.$('#ep6Go').click();f.dot6.onclick();f.$('#ep5Go').click();assert.deepEqual(f.log,[...Array(3).fill(['6화',IS('start')]),['5화',DONE]]);
});
test('6화를 하던 중이면 멈춘 장면 이름이고, 촬영하는 날 카드는 다섯째 장면에 들어서면 잠기지 않는다',()=>{
 for(const [i,name] of NAMES6.entries()){
  const f=after5(IS('continue',i+1));assert.ok(only(f,SIX)&&f.spot(SIX).text.endsWith(`이어 하기|${name}`),name);assert.equal(f.spot(SHOOT).lock,i+1<=4,name);
  assert.deepEqual(f.foot().slice(0,2),['큰 startEp6 이어 하기',`6화 · ${name}`]);
 }
});
test('6화를 마쳤으면 「6화 끝」과 「다시 하기」이고 촬영하는 날은 잠기지 않으며 7화 칸이 「곧 열려요」다. 다시 하는 중에는 7화 칸에 지난 글이 남지 않는다',()=>{
 const f=after5(DONE);assert.ok(only(f,SIX)&&f.spot(SIX).text.endsWith('6화 끝|다시 하기')&&!f.spot(SHOOT).lock);assert.ok(f.spot(SEVEN).lock&&f.spot(SEVEN).text.endsWith('곧 열려요')&&!f.spot(SEVEN).html.includes('<button'));
 const other=after5({...IS('continue',2),again:true});assert.ok(!other.spot(SHOOT).lock,'다른 기기에서 마치고 이 기기에서 다시 시작해도 촬영하는 날은 잠기지 않는다');
 f.cell6=IS('continue',2);f.ep2Refresh();assert.ok(!f.spot(SEVEN).text.includes('곧 열려요'));assert.equal(f.spot(SEVEN).html,road({cell:DONE}).spot(SEVEN).html);
});
test('6화를 모르는 옛 다리와 스위치가 닫힌 창: 5화를 마쳤으면 6화 칸은 「곧 열려요」뿐이고 7화 칸은 말이 없다',()=>{
 for(const ep6 of [undefined,{cell:()=>null},{cell(){throw Error('읽지 못함');}}]){const f=after5(null,{host:{ep6}});assert.ok(f.spot(SIX).lock&&f.spot(SIX).text.endsWith('곧 열려요')&&!f.spot(SIX).html.includes('ep6')&&only(f,FIVE));assert.ok(!f.spot(SEVEN).text.includes('곧 열려요'));}
});
test('6화만 값이 달라져도 다시 그리고, 자판 초점은 6화의 단추로 넘긴다. 앞 화를 다시 하는 중이어도 큰 단추는 6화다',()=>{
 const f=after5(IS('start'));f.$('#startEp6').focus();f.cell6=IS('continue',6);f.ep2Refresh();assert.ok(f.spot(SIX).text.endsWith('이어 하기|옥상, 첫 빈 줄'));assert.equal(f.focused,f.$('#startEp6'));
 f.cell6=DONE;f.ep2Refresh();assert.equal(f.focused,f.$('#ep6Go'));
 const g=road({cell:DONE,cell3:DONE,cell4:IS('continue',5),cell5:DONE,cell6:IS('start')});assert.ok(only(g,SIX)&&g.spot(FOUR).text.endsWith('이어 하기|만두와 명단'));assert.equal(g.foot()[0],'큰 startEp6 6화 시작');
});
test('다음 무대: 6화가 열리면 촬영하는 날(6화 다음), 촬영하는 날을 지났거나 6화 객석을 봤으면 7화의 꿈 장면이다',()=>{
 const name=(f)=>{const stage=f.nextStage();return [f.stageName(stage),stage.when];};
 assert.deepEqual(name(after5(IS('start'))),['촬영하는 날','6화 다음']);assert.deepEqual(name(after5(IS('continue',7))),['촬영하는 날','6화 다음']);
 for(const f of [after5(IS('continue',8)),after5(DONE),after5(IS('start'),{best:{s1e06:{n:0,t2:false,tr:false}}})]){const stage=f.nextStage();assert.equal(stage.scene,3);assert.deepEqual([f.stageName(stage),stage.when],[f.DREAM.idol.scenes[3],'7화 다음']);}
 assert.deepEqual(name(road({cell:DONE,cell3:DONE,cell4:DONE,cell5:IS('continue',3),cell6:IS('locked')})),['촬영하는 날','6화 다음']);
});
test('객석: 6화에서 말한 줄과 한 번 더와 처음 보는 말이 앞 화 다음 자리에 사람으로 앉는다',()=>{
 const best={s1e05:{n:3,t2:true,tr:false}},f=after5(DONE,{best});assert.equal(f.litPeople(best),4);assert.equal(f.litPeople({...best,s1e06:{n:5,t2:true,tr:true}}),11);
 assert.equal(f.litCount({...best,s1e06:{n:5,t2:true,tr:true}}),11);
});
test('6화 칸의 글이 모두 세 언어에 있고, 다른 언어에서 한국어가 섞이지 않는다',()=>{
 const f=road(),six=f.LATER[2],cells=[IS('start'),DONE,IS('saved'),IS('locked'),GUEST3,WAIT('불러오는중'),WAIT('고를것있음'),WAIT('읽지못함'),...NAMES6.map((_,i)=>IS('continue',i+1))];
 assert.deepEqual(f.EP6_SCENES,NAMES6);
 const keys=new Set([...cells.flatMap(c=>[...Object.values(f.laterWords(six,c)),...Object.values(f.laterWords(six,c,IS('start')))]),'6화',six.title,six.what,f.ROAD[SIX].t,f.ROAD[SIX].goal,'6화에서 더 와요.','7화가 열리면 더 와요.']);
 for(const key of keys)for(const lang of ['en','mn']){assert.ok(TEXT_TABLES.UI[lang][key],`${lang}: ${key}`);assert.doesNotMatch(TEXT_TABLES.UI[lang][key],lang==='en'?/[가-힣]/:/[가-힣](?!»)/u,key);}
});
test('6화 장면 이름 여덟은 6화 강의 자료와 세 언어에서 같고, 촬영하는 날은 강의의 부분 카드가 서는 장면부터 열린다',()=>{
 const f=road(),{lesson}=JSON.parse(fs.readFileSync(new URL('../../drama/pilot/world-lesson-s1e06.json',import.meta.url),'utf8'));
 assert.deepEqual(f.EP6_SCENES,lesson.scenes.map(scene=>scene.title.ko));
 for(const lang of ['en','mn'])assert.deepEqual(f.EP6_SCENES.map(name=>L(name,null,lang)),lesson.scenes.map(scene=>scene.title[lang]),lang);
 const from=lesson.parts[0].from;for(const n of [from-1,from])assert.equal(after5(IS('continue',n)).spot(SHOOT).lock,n<from);
});
