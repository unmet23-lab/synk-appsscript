// 내 길의 2화 칸과 객석(장 261215-LIFE-seoul-drama-ep2-play 「누가 언제 2화를 여나」 열림 표). 서울행 틀(seoul-arrival/app.mjs)은 통째로 부르면 화면을 세우므로
// 원문의 선언을 글자 그대로 떼어, 길의 요소만 흉내 낸 방에서 돌린다. 실제 화면, 자판, 넘침은 seoul-ep2-road.browser.test.mjs가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {sourceStatements} from '../../../tests/lib/source-statements.cjs';
import {THEATER,ARENA} from '../../seoul-arrival/data.mjs';
import {L,TEXT_TABLES} from '../../seoul-arrival/strings.mjs';

const read=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const statements=sourceStatements(read('../../seoul-arrival/app.mjs'));
const PARTS=['DREAM','ROAD','DOT_CROP','dotArt','roadMarks','SHOOT_TITLE','LOCK_SVG','examCard','roadNode','townLine','townOpen','roadStart','startShown','buildRoad','EP2','EP2_SCENES','ep2Shown','ep2Cell','ep2Now','ep2Opens','ep2Same','ep2Scene','ep2Words','paintEp2','ep2Refresh','restAt','roadSize','roadRest','restSpot','roadRolling','ep2Press',
 'leave','keep4Line','openKeep4','leaving2','playing','EP','episodeDone','NO_FANS','litPeople','litSeats','litCount','nextStage','seatOrder','HALLS'].map(statements.declaration).join('\n');
const BOOTH={id:'booth',at:1},WRAP={id:'s1e01.wrap',at:2};
const IS=(state,scene=null)=>({state,scene,reason:null}),WAIT=reason=>({state:'wait',scene:null,reason});

/** 내 길 하나. 칸(spots)과 맨 아래 묶음(start)은 글로만 들고, 단추는 그 글에 id가 있을 때만 있다. host를 null로 두면 다리가 없는 창이다 */
function road({cell=null,host={},scenes=[BOOTH,WRAP],best={},dream='idol',lang='ko'}={}){
 const log=[],calls={},buttons=new Map();let spots=[],focused=null,calm=0;
 const node=(extra={})=>({textContent:'',innerHTML:'',hidden:false,classList:{add(){},remove(){},toggle(){calm++;},contains:()=>false},setAttribute(){},querySelector:()=>null,...extra});
 const start=node(),steps={get children(){return spots;}};
 const html=()=>spots.map(spot=>spot.outerHTML).join('')+start.innerHTML;
 // 같은 글 안의 단추는 같은 것이고, 글을 갈아 끼우면 새것이다
 const button=id=>{if(!html().includes(`id="${id}"`))return null;const owner=[...spots,start].find(part=>(part.outerHTML??part.innerHTML).includes(`id="${id}"`)),text=owner.outerHTML??owner.innerHTML,was=buttons.get(id);
  if(was?.text===text)return was.node;const made={id,click(){this.onclick();},focus(){focused=made;}};buttons.set(id,{text,node:made});return made;};
 const box=node({scrollTop:0,getBoundingClientRect:()=>({top:0,bottom:500}),contains:el=>!!el&&button(el.id)===el,querySelector:sel=>sel==='.steps'?(spots.length?steps:null):sel==='.ep2'&&spots.some(spot=>spot.outerHTML.includes(' ep2'))?{getBoundingClientRect:()=>({top:view.ep2Top??100})}:null});
 Object.defineProperty(box,'scrollHeight',{get:()=>1000+html().length});   // 칸의 글이 길어지면 길도 길어진다
 Object.defineProperty(box,'innerHTML',{set(value){const [,rows,foot]=/<div class="steps">([\s\S]*)<\/div><div class="start">([\s\S]*)<\/div>$/.exec(value);spots=rows.split(/(?=<div class="(?:node|exam)[ "])/).map(text=>({outerHTML:text}));start.innerHTML=foot;}});
 const dot={},$=sel=>sel==='#road'?box:sel==='#road .steps'?(spots.length?steps:null):sel==='#road .start'?start:sel==='#road .ep2 .dot'?dot:['#ep2Go','#startEp2','#goHome','#startEp','#keep4Line'].includes(sel)?button(sel.slice(1)):node();
 const tell=name=>(...args)=>{log.push([name,...args]);return calls[name]?.(...args);};
 const HOST=host&&{school:()=>true,leave:tell('leave'),...host,...(cell===null&&!('ep2' in host)?{}:{ep2:{cell:()=>view.cell,saved:tell('saved'),login:tell('login'),choose:tell('choose'),recheck:tell('recheck'),...host.ep2}})};
 const state={dream,scenes,best,name:'볼로르',look:null,ringShown:false},view={cell,log,calls,$,state,box,dot,start,get spots(){return spots;},get focused(){return focused;}};
 const names=new Function('$','state','HOST','L','LANG','IMG','THEATER','ARENA','document','paintRoadName','paintFans','paintBadge','photoAt','askPhoto','clubCall','clubWanted','SND','save','playScene','playEp2','reduce','calm',
  `${PARTS}\nreturn {buildRoad,ep2Refresh,ep2Press,nextStage,litSeats,litCount,litPeople,HALLS,EP2_SCENES,ROAD,DREAM,ep2Words};`)(
  $,state,HOST,(key,vars)=>L(key,vars,lang),lang,{},THEATER,ARENA,{get activeElement(){return focused;}},()=>{},()=>{},()=>{},0,()=>{},()=>log.push(['clubCall']),()=>false,{stopAll(){}},patch=>log.push(['save',patch]),()=>log.push(['1화']),value=>log.push(['2화',value]),true,false);
 const text=part=>part.replace(/<span class="dot"[\s\S]*$/,'').replace(/(<button[^>]*>[^<]*)<span class="nw">([^<]*)<\/span>/,'$1$2').replace(/<[^>]+>/g,'|').replace(/\|+/g,'|').replace(/^\||\|$/g,'');
 // 칸 하나의 글과 표시. i는 길의 차례(아래에서 위로)다
 view.spot=i=>{const part=[...spots].reverse()[i].outerHTML,tag=/^<div class="([^"]+)"/.exec(part)[1].split(' ');return {now:tag.includes('now'),lock:tag.includes('locked'),text:text(part),html:part};};
 view.foot=()=>[...start.innerHTML.matchAll(/<button class="([^"]+)" id="([^"]+)" type="button">([^<]*)<\/button>|<p>([^<]*)<\/p>/g)].map(m=>m[2]?`${m[1]==='go-btn'?'큰':'작은'} ${m[2]} ${m[3]}`:m[4]);
 names.buildRoad();return Object.assign(view,names);
}
const ONE=0,TWO=1,EXAM=2,THREE=3,NOW='지금 여기';

/* ── 열림 표 일곱 줄 ── 다르게 보이는 네 칸(1화, 2화, 첫 오디션, 3화)과 맨 아래 묶음 */
test('열림 표: 계정과 손님의 1화 전은 잠긴 채 「1화를 마치면 열려요」이고, 1화가 그대로 지금 여기다',()=>{
 const f=road({cell:IS('locked'),scenes:[BOOTH]});
 assert.ok(f.spot(ONE).now&&f.spot(ONE).text.includes(NOW));assert.ok(f.spot(TWO).lock&&!f.spot(TWO).now);assert.ok(f.spot(TWO).text.endsWith('1화를 마치면 열려요'));assert.ok(!f.spot(TWO).html.includes('<button'));
 assert.deepEqual(f.foot(),['큰 startEp 1화 시작','한 장면 5분 남짓 · 상대가 먼저 말을 걸어요','작은 goHome 우리 동네 먼저 둘러보기']);
});
test('열림 표: 1화를 마친 계정은 2화가 지금 여기이고 큰 단추가 「2화 시작」이다. 학교로 가기와 1화 다시 하기는 그 아래 작은 단추다',()=>{
 for(const scenes of [[BOOTH,WRAP],[BOOTH]]){   // 이번 판의 기록에 1화 마침이 없어도(새 학생증을 받은 뒤) 표는 저장 통로의 답을 따른다
  const f=road({cell:IS('start'),scenes});
  assert.ok(f.spot(ONE).text.endsWith('1화 끝')&&!f.spot(ONE).now&&!f.spot(ONE).lock);assert.ok(f.spot(TWO).now&&!f.spot(TWO).lock&&f.spot(TWO).text.includes(NOW));assert.ok(f.spot(TWO).text.endsWith('2화 시작'));
  assert.deepEqual(f.foot(),['큰 startEp2 2화 시작','작은 goHome 학교로 가기','작은 startEp 1화 다시 하기']);
  f.$('#startEp2').click();f.$('#ep2Go').click();f.dot.onclick();assert.deepEqual(f.log,Array(3).fill(['2화',IS('start')]),'큰 단추, 칸의 단추, 칸의 동그라미가 같은 일을 한다');
 }
});
test('열림 표: 하던 판은 「이어 하기」와 멈춘 장면 이름이다. 첫 오디션은 거기를 지난 뒤에 「2화에서 만나요」를 거둔다',()=>{
 for(const [i,name] of ['밥 먹었어요?','동아리 박람회','1차 오디션','잘못 보낸 톡','한 번 더'].entries()){
  const f=road({cell:IS('continue',i+1)});assert.ok(f.spot(TWO).now&&f.spot(TWO).text.endsWith(`이어 하기|${name}`),name);
  assert.deepEqual(f.foot(),['큰 startEp2 이어 하기',`2화 · ${name}`,'작은 goHome 학교로 가기','작은 startEp 1화 다시 하기']);
  assert.deepEqual([f.spot(EXAM).lock,f.spot(EXAM).text.endsWith('2화에서 만나요')],i<3?[true,true]:[false,false],name);f.$('#startEp2').click();assert.deepEqual(f.log.pop(),['2화',IS('continue',i+1)]);
 }
});
test('열림 표: 2화를 마쳤으면 「2화 끝」과 「다시 하기」이고, 맨 아래는 1화를 마친 때의 묶음이다',()=>{
 const f=road({cell:IS('done')});assert.ok(f.spot(TWO).text.endsWith('2화 끝|다시 하기')&&f.spot(TWO).now);assert.deepEqual([f.spot(EXAM).lock,f.spot(EXAM).text.includes('2화에서')],[false,false]);
 assert.deepEqual(f.foot(),['큰 goHome 학교로 가기','작은 startEp 1화 다시 하기']);f.$('#ep2Go').click();assert.deepEqual(f.log,[['2화',IS('done')]]);
});
test('열림 표: 저장하지 않는 판은 「저장된 내 길에서 이어 보기」이고, 누르면 부모 창이 옮긴다. 서울행을 마친 것으로 적지 않는다',()=>{
 const f=road({cell:IS('saved')});f.calls.saved=()=>true;assert.ok(f.spot(TWO).text.endsWith('저장된 내 길에서 이어 보기')&&!f.spot(TWO).lock&&!f.spot(TWO).now);assert.ok(f.spot(ONE).now);
 f.$('#ep2Go').click();f.$('#ep2Go').click();f.$('#goHome').click();assert.deepEqual(f.log,[['saved']],'두 번 눌러도 한 번이고, 옮기는 중에는 「학교로 가기」도 움직이지 않는다');
});
test('열림 표: 1화를 마친 손님은 「로그인하면 2화가 이어져요」이고 로그인 판을 연다',()=>{
 const f=road({cell:IS('login')});assert.ok(f.spot(TWO).text.endsWith('로그인하면 2화가 이어져요')&&!f.spot(TWO).lock);f.$('#ep2Go').click();assert.deepEqual(f.log,[['login']]);
});
test('열림 표: 불러오는 중은 까닭만, 갈림과 거절은 고르기 창, 읽지 못함은 다시 불러오기다',async()=>{
 const loading=road({cell:WAIT('불러오는중')});assert.ok(loading.spot(TWO).text.endsWith('내 진도를 불러오고 있어요')&&!loading.spot(TWO).html.includes('<button'));assert.deepEqual(loading.foot(),['큰 goHome 학교로 가기','작은 startEp 1화 다시 하기']);
 const choose=road({cell:WAIT('고를것있음')});choose.calls.choose=()=>true;assert.ok(choose.spot(TWO).text.endsWith('이어 갈 기록을 골라 주세요'));choose.$('#ep2Go').click();assert.deepEqual(choose.log,[['choose']]);
 // 다른 창에서 이미 골라 고를 것이 없거나 읽지 못했으면 다시 불러온다. 기다리는 동안 단추는 자리를 지키고 두 번 눌리지 않으며, 온 답으로 다시 그린다
 for(const reason of ['고를것있음','읽지못함']){
  const f=road({cell:WAIT(reason)});let done;f.calls.choose=()=>false;f.calls.recheck=()=>new Promise(resolve=>{done=()=>{f.cell=IS('start');resolve();};});
  if(reason==='읽지못함')assert.ok(f.spot(TWO).text.endsWith('내 진도를 불러오지 못했어요|다시 불러오기'));
  f.$('#ep2Go').focus();f.$('#ep2Go').click();assert.ok(f.spot(TWO).text.endsWith('내 진도를 불러오고 있어요')&&f.spot(TWO).html.includes('aria-disabled="true"'));assert.equal(f.focused,f.$('#ep2Go'),'초점이 단추에 남는다');f.$('#ep2Go').click();
  assert.equal(f.log.filter(([name])=>name==='recheck').length,1);done();await null;await null;await null;
  assert.ok(f.spot(TWO).text.endsWith('2화 시작')&&f.spot(TWO).now);assert.equal(f.focused,f.$('#ep2Go'));
 }
});

/* ── 스위치 ── */
test('스위치가 닫혀 있으면 내 길에 2화의 새 글도 단추도 없다: 2화와 첫 오디션이 「곧 열려요」다. 다리가 없는 창과 옛 다리도 같다',()=>{
 for(const scenes of [[BOOTH],[BOOTH,WRAP]]){
  const all=[road({scenes,host:null}),road({scenes}),road({scenes,cell:null,host:{ep2:undefined}}),road({scenes,cell:null,host:{ep2:{}}}),road({scenes,host:{ep2:{cell(){throw Error('읽지 못함');}}}})].map(f=>({html:f.spots.map(spot=>spot.outerHTML).join(''),stage:f.nextStage(),two:f.spot(TWO),exam:f.spot(EXAM),three:f.spot(THREE)}));
  for(const f of all){assert.equal(f.html,all[0].html);assert.ok(f.two.text.endsWith('곧 열려요')&&f.two.lock&&!f.html.includes('ep2'));assert.ok(f.exam.text.endsWith('곧 열려요')&&f.exam.lock);assert.ok(!f.three.text.includes('곧 열려요'));assert.deepEqual(f.stage,{scene:0,when:'2화 다음'});}
 }
 const f=road({scenes:[BOOTH,WRAP]});f.ep2Refresh();void f.ep2Press();assert.deepEqual(f.log,[]);assert.deepEqual(f.foot(),['큰 goHome 학교로 가기','작은 startEp 1화 다시 하기']);
});
test('3화 칸은 2화를 열었을 때만 「곧 열려요」이고 싱크타운 줄과 그 풀이 줄은 그대로다',()=>{
 for(const cell of [IS('locked'),IS('start'),IS('done'),IS('login'),WAIT('읽지못함')]){const f=road({cell});assert.ok(f.spot(THREE).text.endsWith('곧 열려요|싱크타운이 열려요|걸으며 말하는 마을')&&f.spot(THREE).lock,cell.state);}
});

/* ── 기록이 바뀌었다는 알림 ── */
test('부모 창이 알리면 값이 달라졌을 때만 다시 그리고, 자판 초점과 보던 자리를 지킨다',()=>{
 const f=road({cell:IS('start')});f.$('#startEp2').focus();f.box.scrollTop=700;const before=f.spots.map(spot=>spot.outerHTML);
 f.ep2Refresh();assert.deepEqual(f.spots.map(spot=>spot.outerHTML),before);assert.equal(f.box.scrollTop,700);
 f.cell=IS('continue',2);let rest=f.box.scrollHeight-f.box.scrollTop;f.ep2Refresh();assert.equal(f.focused,f.$('#startEp2'));assert.equal(f.box.scrollHeight-f.box.scrollTop,rest,'2화 칸 아래를 보고 있으면 바닥에서 잰 자리다');
 f.ep2Top=900;f.box.scrollTop=40;f.cell=IS('done');f.ep2Refresh();assert.equal(f.box.scrollTop,40,'그보다 위를 보고 있으면 위에서 잰 자리다');assert.equal(f.focused,f.$('#ep2Go'),'큰 2화 단추가 없어졌으면 2화 칸의 단추로 넘긴다');
});
test('누르는 사이 기록이 달라졌으면 움직이지 않고 지금 답을 보인다. 여는 값끼리는 그대로 연다',()=>{
 const f=road({cell:IS('start')});f.cell=WAIT('고를것있음');f.$('#startEp2').click();assert.deepEqual(f.log,[]);assert.ok(f.spot(TWO).text.endsWith('이어 갈 기록을 골라 주세요'));
 const g=road({cell:IS('start')});g.cell=IS('continue',3);g.$('#startEp2').click();assert.deepEqual(g.log,[['2화',IS('continue',3)]]);
 const h=road({cell:IS('login')});h.cell=IS('locked');h.$('#ep2Go').click();assert.deepEqual(h.log,[]);
});

/* ── 글 ── */
test('장면 이름 다섯은 2화 강의 자료와 세 언어에서 같고, 2화 칸의 글이 모두 세 언어에 있다',()=>{
 const {lesson}=JSON.parse(read('../../drama/pilot/world-lesson-s1e02.json')),f=road();
 assert.deepEqual(f.EP2_SCENES,lesson.scenes.map(scene=>scene.title.ko));for(const lang of ['en','mn'])assert.deepEqual(f.EP2_SCENES.map(name=>L(name,null,lang)),lesson.scenes.map(scene=>scene.title[lang]),lang);
 const words=[IS('start'),IS('done'),IS('saved'),IS('login'),IS('locked'),WAIT('불러오는중'),WAIT('고를것있음'),WAIT('읽지못함'),...[1,2,3,4,5].map(scene=>IS('continue',scene))].flatMap(cell=>Object.values(f.ep2Words(cell)));
 for(const key of [...new Set([...words,'2화에서 만나요','2화에서','{n}화 다음','2화에서 더 와요.','3화가 열리면 더 와요.','2화'])])for(const lang of ['en','mn']){assert.ok(TEXT_TABLES.UI[lang][key],`${lang}: ${key}`);assert.doesNotMatch(TEXT_TABLES.UI[lang][key],/(\d|\})-р/,`${key}: 좁은 칸에서 「1-」와 「р」로 갈라지지 않게 붙임표는 U+2011이다`);}
 for(const lang of ['en','mn'])for(const cell of [IS('start'),IS('continue',4),IS('done'),IS('saved'),WAIT('읽지못함')])assert.doesNotMatch(road({cell,lang}).spot(TWO).text,/[가-힣]/,`${lang} ${cell.state}`);
});

/* ── 객석 ── */
test('객석: 2화의 팬은 1화 사람들 다음 자리부터 이어 앉고, 겹치거나 빠지는 자리가 없다',()=>{
 for(const dream of ['idol','actor']){
  const f=road({dream}),H=f.HALLS[dream],{people,friendSeats}=H.data,one={n:5,t2:true,tr:true},two={n:9,t2:true,tr:true};
  assert.deepEqual(f.litSeats(H,{s1e01:one}),[...people.slice(0,5),friendSeats[0],friendSeats[1]],'1화만 본 학생의 객석은 지금과 같다');
  const both=f.litSeats(H,{s1e01:one,s1e02:two});assert.deepEqual(both,[...people.slice(0,15),friendSeats[0],friendSeats[1],friendSeats[2]]);assert.equal(new Set(both).size,both.length);
  assert.equal(f.litCount({s1e01:one,s1e02:two}),both.length,'「팬 n명」과 앉은 수가 같다');assert.equal(f.litCount({s1e02:two}),f.litSeats(H,{s1e02:two}).length);assert.deepEqual(f.litSeats(H,{}),[]);
 }
});
test('객석의 다음 무대: 2화를 열면 첫 오디션이 「2화에서」이고, 2화를 마치면 길의 차례로 2차 오디션이다',()=>{
 assert.deepEqual(road({cell:IS('start')}).nextStage(),{scene:0,when:'2화에서'});assert.deepEqual(road({cell:IS('login')}).nextStage(),{scene:0,when:'2화에서'});
 for(const f of [road({cell:IS('done')}),road({cell:IS('continue',1),best:{s1e02:{n:1,t2:false,tr:false}}})])assert.deepEqual(f.nextStage(),{scene:1,when:'4화 다음'});
 const at=road().ROAD;assert.equal(at[at.findIndex(r=>r.dream===1)-1].t.slice(0,2),'4화');assert.equal(road().DREAM.idol.scenes[1],'2차 오디션');
});
