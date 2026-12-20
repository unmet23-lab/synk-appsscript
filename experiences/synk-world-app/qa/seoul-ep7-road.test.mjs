// 내 길의 7화 칸과 7화 안의 꿈 장면 둘(장 261220-LIFE-seoul-drama-ep6-8-play 「누가 언제 여나」). 4화부터의 칸이 함께 쓰는 값(고르기, 다시 불러오기, 저장된 내 길)은
// seoul-ep45-road.test.mjs가, 6화 칸과 촬영하는 날은 seoul-ep6-road.test.mjs가 본다. 여기는 7화 칸의 열림, 저녁 자리와 바뀐 일정이 잠기지 않는 때, 8화 칸의 「곧 열려요」, 다음 무대, 객석, 글 세 언어를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {L,TEXT_TABLES} from '../../seoul-arrival/strings.mjs';
import {road,IS,WAIT,GUEST3,SIX,SHOOT,SEVEN,DINNER,MOVED,EIGHT,NOW} from './seoul-road-fixture.mjs';

const DONE=IS('done'),NAMES7=['아침 전화와 저녁 자리','바뀐 일정','한 번만 더','세 번 빠지면','연습실 문 앞, 그리고 사유서','바보야','문 닫은 식당','한 번 더'];
const after6=(cell7,options={})=>road({cell:DONE,cell3:DONE,cell4:DONE,cell5:DONE,cell6:DONE,cell7,...options});
const only=(f,i)=>f.spots.filter(spot=>spot.outerHTML.includes(NOW)).length===1&&f.spot(i).now;

test('길의 차례: 7화 다음이 저녁 자리와 바뀐 일정, 그다음이 8화다',()=>{
 const f=road();assert.ok(f.ROAD[SEVEN].t.startsWith('7화 ')&&f.ROAD[DINNER].dream===3&&f.ROAD[MOVED].dream===4&&f.ROAD[EIGHT].t.startsWith('8화 '));
 assert.deepEqual(f.LATER.find(e=>e.n===7).ep,'s1e07');
});
test('7화 칸: 6화 마침 하나로 열린다. 손님과 6화가 열리지 않은 계정은 「곧 열려요」, 6화가 열린 계정은 「6화를 마치면 열려요」다',()=>{
 for(const [cell6,cell7,want] of [[GUEST3,GUEST3,'곧 열려요'],[IS('locked'),IS('locked'),'곧 열려요'],[IS('start'),IS('locked'),'6화를 마치면 열려요'],[IS('continue',8),IS('locked'),'6화를 마치면 열려요']]){
  const s=road({cell:DONE,cell3:DONE,cell4:DONE,cell5:DONE,cell6,cell7}).spot(SEVEN);assert.ok(s.text.endsWith(want)&&s.lock&&!s.now&&!s.html.includes('<button'),`${cell6.state} ${want}: ${s.text}`);
 }
 const f=after6(IS('start'));assert.ok(only(f,SEVEN)&&!f.spot(SEVEN).lock&&f.spot(SEVEN).text.endsWith('7화 시작'));assert.ok(f.spot(SIX).text.endsWith('6화 끝|다시 하기')&&!f.spot(SIX).lock&&!f.spot(SHOOT).lock);
 assert.ok(f.spot(DINNER).lock&&f.spot(MOVED).lock,'7화의 꿈 장면은 아직 잠긴 채다');assert.deepEqual(f.foot(),['큰 startEp7 7화 시작','작은 goHome 학교로 가기','작은 startEp 1화 다시 하기']);
 f.$('#startEp7').click();f.$('#ep7Go').click();f.dot7.onclick();f.$('#ep6Go').click();assert.deepEqual(f.log,[...Array(3).fill(['7화',IS('start')]),['6화',DONE]]);
});
test('7화를 하던 중이면 멈춘 장면 이름이고, 저녁 자리는 첫째 장면을, 바뀐 일정은 둘째 장면을 지나면 잠기지 않는다',()=>{
 for(const [i,name] of NAMES7.entries()){
  const f=after6(IS('continue',i+1));assert.ok(only(f,SEVEN)&&f.spot(SEVEN).text.endsWith(`이어 하기|${name}`),name);assert.deepEqual([f.spot(DINNER).lock,f.spot(MOVED).lock],[i+1<=1,i+1<=2],name);
  assert.deepEqual(f.foot().slice(0,2),['큰 startEp7 이어 하기',`7화 · ${name}`]);
 }
});
test('7화를 마쳤으면 「7화 끝」과 「다시 하기」이고 꿈 장면 둘은 잠기지 않으며 8화 칸이 「곧 열려요」다. 다시 하는 중에는 8화 칸에 지난 글이 남지 않는다',()=>{
 const f=after6(DONE);assert.ok(only(f,SEVEN)&&f.spot(SEVEN).text.endsWith('7화 끝|다시 하기')&&!f.spot(DINNER).lock&&!f.spot(MOVED).lock);assert.ok(f.spot(EIGHT).lock&&f.spot(EIGHT).text.endsWith('곧 열려요')&&!f.spot(EIGHT).html.includes('<button'));
 const redo=after6(IS('continue',1),{best:{s1e07:{n:5,t2:false,tr:false}}});assert.ok(!redo.spot(DINNER).lock&&!redo.spot(MOVED).lock,'다시 하는 동안에도 한 번 지난 꿈 장면은 잠기지 않는다');
 const other=after6({...IS('continue',1),again:true});assert.ok(!other.spot(DINNER).lock&&!other.spot(MOVED).lock,'다른 기기에서 마치고 이 기기에서 다시 시작해도 같다');
 f.cell7=IS('continue',2);f.ep2Refresh();assert.ok(!f.spot(EIGHT).text.includes('곧 열려요'));assert.equal(f.spot(EIGHT).html,road({cell:DONE}).spot(EIGHT).html);
});
test('7화를 모르는 옛 다리와 스위치가 닫힌 창: 6화를 마쳤으면 7화 칸은 「곧 열려요」뿐이고 꿈 장면과 8화 칸은 말이 없다',()=>{
 for(const ep7 of [undefined,{cell:()=>null},{cell(){throw Error('읽지 못함');}}]){const f=after6(null,{host:{ep7}});assert.ok(f.spot(SEVEN).lock&&f.spot(SEVEN).text.endsWith('곧 열려요')&&!f.spot(SEVEN).html.includes('ep7')&&only(f,SIX));assert.ok(f.spot(DINNER).lock&&f.spot(MOVED).lock&&!f.spot(EIGHT).text.includes('곧 열려요'));}
});
test('다음 무대: 7화가 열리면 저녁 자리, 첫째 장면을 지나면 바뀐 일정, 둘째 장면을 지났거나 7화 객석을 봤으면 8화의 꿈 장면이다',()=>{
 const at=f=>{const stage=f.nextStage();return [stage.scene,stage.when];};
 for(const [cell7,want] of [[IS('start'),[3,'7화 다음']],[IS('continue',1),[3,'7화 다음']],[IS('continue',2),[4,'7화 다음']],[IS('continue',3),[5,'8화 다음']],[DONE,[5,'8화 다음']]])assert.deepEqual(at(after6(cell7)),want,JSON.stringify(cell7));
 assert.deepEqual(at(after6(IS('start'),{best:{s1e07:{n:0,t2:false,tr:false}}})),[5,'8화 다음']);
});
test('객석: 7화에서 말한 줄과 한 번 더와 처음 보는 말이 앞 화 다음 자리에 사람으로 앉는다',()=>{
 const best={s1e06:{n:3,t2:true,tr:false}},f=after6(DONE,{best});assert.equal(f.litPeople({...best,s1e07:{n:5,t2:true,tr:true}}),11);
});
test('7화 칸의 글이 모두 세 언어에 있고, 다른 언어에서 한국어가 섞이지 않는다. 장면 이름 여덟은 7화 강의 자료와 세 언어에서 같다',()=>{
 const f=road(),seven=f.LATER.find(e=>e.n===7),cells=[IS('start'),DONE,IS('saved'),IS('locked'),GUEST3,WAIT('불러오는중'),WAIT('고를것있음'),WAIT('읽지못함'),...NAMES7.map((_,i)=>IS('continue',i+1))];
 assert.deepEqual(f.EP7_SCENES,NAMES7);
 const keys=new Set([...cells.flatMap(c=>[...Object.values(f.laterWords(seven,c)),...Object.values(f.laterWords(seven,c,IS('start')))]),'7화',seven.title,seven.what,f.ROAD[SEVEN].t,f.ROAD[SEVEN].goal,f.ROAD[DINNER].goal,f.ROAD[MOVED].goal,'7화에서 더 와요.','8화가 열리면 더 와요.']);
 for(const key of keys)for(const lang of ['en','mn']){assert.ok(TEXT_TABLES.UI[lang][key],`${lang}: ${key}`);assert.doesNotMatch(TEXT_TABLES.UI[lang][key],lang==='en'?/[가-힣]/:/[가-힣](?!»)/u,key);}
 const {lesson}=JSON.parse(fs.readFileSync(new URL('../../drama/pilot/world-lesson-s1e07.json',import.meta.url),'utf8'));
 assert.deepEqual(f.EP7_SCENES,lesson.scenes.map(scene=>scene.title.ko));
 for(const lang of ['en','mn'])assert.deepEqual(f.EP7_SCENES.map(name=>L(name,null,lang)),lesson.scenes.map(scene=>scene.title[lang]),lang);
});
