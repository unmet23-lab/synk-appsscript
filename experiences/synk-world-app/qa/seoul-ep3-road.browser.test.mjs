// 서울행 내 길의 3화 칸을 실제 브라우저에서 눌러 본다(장 261217-LIFE-seoul-drama-ep3-play 열림 표 여섯 줄): 390, 1440, 320 너비의 글과 단추, 넘침과 가림, 자판만으로, 다시 그릴 때의 초점, 객석, 내 팬.
//   node --test experiences/synk-world-app/qa/seoul-ep3-road.browser.test.mjs      (다른 자리의 Playwright는 SYNK_PLAYWRIGHT=<폴더>, 화면을 남기려면 SYNK_SHOTS=<폴더>)
// 부모 창은 SYNKSeoulHost만 흉내 낸다(seoul-road-browser-fixture.mjs). 칸 값을 정하는 셈은 season1-host-ep3.test.mjs가 본다. Playwright나 브라우저가 없는 자리에서는 건너뛴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {L} from '../../seoul-arrival/strings.mjs';
import {DONE,IS,WAIT,GUEST3,faded,look,none,road,shots} from './seoul-road-browser-fixture.mjs';

const PLAIN=['학교로 가기','1화 다시 하기'],ARRIVAL={...DONE,best:{...DONE.best,s1e02:{n:9,t2:true,tr:true}},lights:17};
// 줄마다 [이름, 여는 값, 3화 칸의 글, 맨 아래 묶음, 지금 여기인 칸, 3화 칸의 잠김, 4화 칸에 더한 글]. 장의 열림 표와 같은 차례다
const ROWS=[
 ['손님',{cell:IS('login'),cell3:GUEST3,arrival:DONE},['곧 열려요'],PLAIN,0,true,[]],
 ['2화전',{cell:IS('continue',4),cell3:IS('locked'),arrival:DONE},['2화를 마치면 열려요'],['이어 하기','2화 · 잘못 보낸 톡',...PLAIN],1,true,[]],
 ['3화시작',{cell:IS('done'),cell3:IS('start')},['3화 시작'],['3화 시작',...PLAIN],3,false,[]],
 ['3화하던중',{cell:IS('done'),cell3:IS('continue',3)},['이어 하기','냉장고 포스트잇'],['이어 하기','3화 · 냉장고 포스트잇',...PLAIN],3,false,[]],
 ['3화끝',{cell:IS('done'),cell3:IS('done')},['3화 끝','다시 하기'],PLAIN,3,false,['곧 열려요']],
 ['고를것있음',{cell:WAIT('고를것있음'),cell3:WAIT('고를것있음')},['이어 갈 기록을 골라 주세요'],PLAIN,0,false,[]],
 ['읽지못함',{cell:WAIT('읽지못함'),cell3:WAIT('읽지못함')},['내 진도를 불러오지 못했어요','다시 불러오기'],PLAIN,0,false,[]],
].map(([name,how,...rest])=>[name,{arrival:ARRIVAL,...how},...rest]);
/** 3화 칸을 화면 가운데로 옮겨 찍는다 */
const shootThree=async(f,name)=>{if(!shots)return;await f.frame.evaluate(()=>{const steps=document.querySelector('#road .steps').children;steps[3].scrollIntoView({block:'center',behavior:'instant'});});await f.shoot(name);};

for(const width of [390,1440])test(`열림 표 여섯 줄이 ${width} 너비에서 표대로 보인다: 글, 잠김, 지금 여기, 맨 아래 묶음, 4화 칸. 넘치거나 잘리거나 가려진 것이 없다`,async t=>{
 if(none)return t.skip(none);
 for(const [name,how,three,foot,now,lock,four] of ROWS){
  const f=await road(t,{...how,width});await f.shoot(`3화틀-${name}-${width}`);const seen=await look(f.frame);
  assert.deepEqual(seen.bad,[],name);assert.deepEqual(await faded(f.frame),[],name);
  assert.deepEqual(seen.three.slice(-three.length),three,name);assert.doesNotMatch(seen.three.join(' '),/싱크타운|걸으며/,name);assert.deepEqual(seen.foot,foot,name);assert.equal(seen.now,now,name);assert.equal(seen.lock[3],lock,name);
  assert.equal(seen.lock[4],true,name);assert.deepEqual(seen.four.filter(text=>text==='곧 열려요'),four,name);assert.equal(await f.frame.locator('#road .ep3 .dot').evaluate(el=>getComputedStyle(el).cursor),lock?'auto':'pointer',name);
  assert.ok(seen.first>=16&&seen.gap>=11&&seen.gap<=seen.padding+1,name+' 아래 묶음이 흐림 밖이고 바닥에 12px 이상 남는다(반올림 1px 허용): '+seen.gap);
  if(now===3)assert.deepEqual(seen.two.slice(-2),['2화 끝','다시 하기'],name+' 2화 칸은 그대로다');
  await shootThree(f,`3화칸-${name}-${width}`);
 }
});
test('320 너비와 영어, 몽골어에서도 넘치거나 잘리거나 가려진 것이 없고, 한국어가 섞이지 않는다',async t=>{
 if(none)return t.skip(none);
 for(const [lang,width] of [['ko',320],['en',320],['mn',320],['en',390],['mn',390],['mn',1440]]){let f=null,of;
  for(const [name,how,three] of [...ROWS,...[1,2,4,5].map(scene=>[`장면${scene}`,{cell:IS('done'),cell3:IS('continue',scene),arrival:ARRIVAL},['이어 하기',['첫 당번','사장님 나오셨습니다','냉장고 포스트잇','빈 연습실','한 번 더'][scene-1]]])]){
   // 같은 학생의 칸은 쪽을 새로 열지 않고 값만 바꿔 다시 그린다
   if(!f||of!==how.arrival)f=await road(t,{...how,width,height:width===320?568:undefined,lang});else await f.set(how.cell,how.cell3);of=how.arrival;
   const seen=await look(f.frame),tag=`${name} ${width} ${lang}`;
   assert.deepEqual(seen.bad,[],tag);assert.deepEqual(seen.three.slice(-three.length),three.map(key=>L(key,null,lang)),tag);if(lang!=='ko')assert.doesNotMatch([...seen.one,...seen.two,...seen.exam,...seen.three,...seen.four,...seen.foot].join(' '),/[가-힣]/,tag);
   if(width===320&&['3화하던중','3화끝','장면2'].includes(name))await shootThree(f,`3화칸-${name}-${width}-${lang}`);
  }
 }
});
test('3화 칸이 높아져도 멈춘 길의 위 끝에 글 줄이 반쯤 걸리지 않는다: 여러 화면 크기와 세 언어에서 같고, 자리가 있으면 3화 칸이 통째로 보인다',async t=>{
 if(none)return t.skip(none);
 const still=f=>f.frame.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))));
 for(const lang of ['ko','en','mn'])for(const [name,how] of ROWS.filter(([name])=>['2화전','3화시작','3화하던중','3화끝'].includes(name))){
  const f=await road(t,{...how,lang});
  for(const [width,height] of [[360,640],[360,780],[375,667],[390,664],[390,844],[393,852],[412,915],[430,932],[1280,720],[1440,900],[1920,969]]){await f.page.setViewportSize({width,height});await still(f);assert.deepEqual(await faded(f.frame),[],`${lang} ${name} ${width}x${height}`);}
 }
 const whole=f=>f.frame.evaluate(()=>{const road=document.querySelector('#road').getBoundingClientRect(),cell=document.querySelector('#road .ep3 .txt').getBoundingClientRect(),foot=document.querySelector('#road .start').getBoundingClientRect();return cell.top-road.top>=15&&cell.bottom<=foot.top+1&&foot.bottom<=road.bottom+1;});
 for(const [row,width] of [[2,1440],[3,1440],[4,1440],[4,390]]){const f=await road(t,{...ROWS[row][1],width});assert.equal(await whole(f),true,`${ROWS[row][0]} ${width}`);}
 // 로그인, 고르기, 다시 불러오기는 그 칸의 단추로만 한다(맨 아래 묶음에 없다). 칸을 숨겨 자리를 만들지 않는다
 const own=f=>f.frame.evaluate(()=>{const road=document.querySelector('#road').getBoundingClientRect(),go=document.querySelector('#ep2Go').getBoundingClientRect(),foot=document.querySelector('#road .start').getBoundingClientRect();return Math.min(go.bottom,foot.top)-Math.max(go.top,road.top+16)>=go.height/2;});
 for(const lang of ['ko','en','mn'])for(const row of [0,5,6]){const f=await road(t,{...ROWS[row][1],lang});for(const [width,height] of [[360,740],[390,664],[390,844]]){await f.page.setViewportSize({width,height});await still(f);assert.equal(await own(f),true,`${lang} ${ROWS[row][0]} ${width}x${height}`);}}
});
test('자판만으로 3화를 연다: 처음 닿는 큰 단추가 「3화 시작」이고 초점이 보이며, Enter로 장면 카드와 3화가 열린다. 닫으면 그 장면의 「이어 하기」로 돌아온다',async t=>{
 if(none)return t.skip(none);
 for(const width of [390,1440]){
  const f=await road(t,{...ROWS[2][1],width});let seen=[];
  for(let i=0;i<40;i++){await f.page.keyboard.press('Tab');const id=await f.frame.evaluate(()=>document.activeElement?.id??'');seen.push(id);if(/^ep\dGo$/.test(id))assert.ok(await f.frame.evaluate(()=>{const r=document.activeElement.getBoundingClientRect();return r.top>=document.querySelector('#road').getBoundingClientRect().top+15&&r.bottom<=document.querySelector('#road .start').getBoundingClientRect().top+1;}),`${id} 초점이 떠 있는 단추 묶음에 가리지 않는다`);if(id==='startEp3')break;}
  assert.equal(seen.at(-1),'startEp3',seen.join(' '));assert.ok(seen.indexOf('ep2Go')>=0&&seen.indexOf('ep2Go')<seen.indexOf('ep3Go')&&!seen.includes('goHome')&&!seen.includes('startEp'),'길의 차례대로 2화 칸, 3화 칸, 큰 단추이고, 작은 단추는 그 뒤다');
  const ring=await f.frame.evaluate(()=>{const el=document.activeElement,style=getComputedStyle(el),r=el.getBoundingClientRect();return {shown:(style.outlineStyle!=='none'&&parseFloat(style.outlineWidth)>0)||style.boxShadow!=='none',inside:r.top>=0&&r.bottom<=innerHeight};});assert.deepEqual(ring,{shown:true,inside:true});
  await f.page.keyboard.press('Enter');await f.frame.waitForSelector('#s-scene.on');
  assert.deepEqual(await f.frame.evaluate(()=>['.ep','.lab','b'].map(q=>document.querySelector('#s-scene '+q).textContent).concat(document.querySelector('#sceneWhat').textContent)),['03','3화','첫 당번','동아리 카페에서 주문 받기']);await f.shoot(`3화-장면카드-${width}`);
  await f.page.waitForFunction(()=>window.close2);assert.deepEqual(await f.log(),[['open','s1e03']]);
  await f.page.evaluate(()=>{window.cell3={state:'continue',scene:2,reason:null};window.close2({status:'closed'});});await f.frame.waitForSelector('#s-path.on');
  assert.deepEqual((await look(f.frame)).foot.slice(0,2),['이어 하기','3화 · 사장님 나오셨습니다']);
 }
});
test('값이 바뀌었다는 알림에 다시 그려도 자판 초점이 3화 단추에 남고, 다시 불러오는 동안 두 칸의 단추가 사라지지 않는다',async t=>{
 if(none)return t.skip(none);
 const f=await road(t,ROWS[2][1]),spot=()=>f.frame.evaluate(()=>({id:document.activeElement.id,top:Math.round(document.activeElement.getBoundingClientRect().top)}));
 await f.frame.focus('#startEp3');const at=await spot();await f.set(IS('done'),IS('continue',3));const next=await spot();assert.equal(next.id,'startEp3');assert.ok(Math.abs(next.top-at.top)<=40,`${at.top} ${next.top}`);
 await f.set(IS('done'),IS('done'));assert.equal((await spot()).id,'ep3Go');
 const g=await road(t,ROWS[6][1]);await g.frame.focus('#ep3Go');await g.page.keyboard.press('Enter');await g.page.waitForFunction(()=>window.checked);
 assert.deepEqual(await g.frame.evaluate(()=>[document.activeElement.id,...['#ep3Go','#ep2Go'].flatMap(q=>[document.querySelector(q).getAttribute('aria-disabled'),document.querySelector(q).textContent])]),['ep3Go','true','내 진도를 불러오고 있어요','true','내 진도를 불러오고 있어요']);
 await g.page.keyboard.press('Enter');assert.deepEqual(await g.log(),[['recheck3']]);await g.page.evaluate(()=>window.checked({state:'done',scene:null,reason:null},{state:'start',scene:null,reason:null}));await g.frame.waitForSelector('#startEp3');assert.equal(await g.frame.evaluate(()=>document.activeElement.id),'ep3Go');
});
test('칸의 동그라미를 눌러도 단추와 같고, 저장된 내 길과 고르기는 부모 창이 움직인다. 서울행을 마친 것으로 적지 않는다',async t=>{
 if(none)return t.skip(none);
 for(const [cell,cell3,want] of [[IS('saved'),IS('saved'),['saved3']],[WAIT('고를것있음'),WAIT('고를것있음'),['choose3']]])for(const at of ['#ep3Go','#road .ep3 .dot']){
  const f=await road(t,{cell,cell3});await f.page.evaluate(()=>{window.answer.choose=true;});await f.frame.click(at);assert.deepEqual(await f.log(),[want]);assert.deepEqual(await f.page.evaluate(()=>window.log.filter(([name])=>name==='save')),[]);
 }
 const f=await road(t,ROWS[2][1]);await f.frame.click('#road .ep3 .dot');await f.frame.waitForSelector('#s-scene.on');await f.page.waitForFunction(()=>window.close2);assert.deepEqual(await f.log(),[['open','s1e03']]);
});
test('3화가 끝나면 2화 사람들 다음 자리로 팬이 이어 앉고, 내 길로 돌아오면 3화 끝과 4화의 「곧 열려요」다. 내 팬 화면도 같은 말을 한다. 움직임을 줄이지 않아도 같다',async t=>{
 if(none)return t.skip(none);
 const note=async f=>{await f.frame.click('#fansBtn');await f.frame.waitForSelector('#s-fans.on');const text=await f.frame.evaluate(()=>[document.querySelector('#fansT').textContent,document.querySelector('#goalT').textContent,document.querySelector('.fans-goal .gnote').textContent]);await f.frame.click('#fansBack');await f.frame.waitForSelector('#s-path.on');return text;};
 for(const calm of [true,false]){
  const width=calm?390:1440,f=await road(t,{...ROWS[2][1],calm,width});assert.deepEqual(await note(f),['팬 17명','2차 오디션까지','3화에서 더 와요.']);
  await f.frame.click('#startEp3');await f.page.waitForFunction(()=>window.close2,null,{timeout:10000});
  await f.page.evaluate(()=>{window.cell3={state:'done',scene:null,reason:null};window.close2({status:'wrap',ep:'s1e03',lines:{n:8,t2:true,tr:true}});});
  await f.frame.waitForSelector('#s-crowd.on #crowdFoot.on',{timeout:20000});
  // 2화까지 열일곱이 앉았고 3화에서 열(말한 여덟 줄, 한 번 더, 처음 보는 말)이 더 온다
  assert.deepEqual(await f.frame.evaluate(()=>[document.querySelector('#crowdLab').textContent,document.querySelector('#plus').textContent,document.querySelector('#crowdCount').textContent,document.querySelector('#nextWhat').textContent,document.querySelector('#nextLeft').textContent,document.querySelector('#cc').hidden]),['3화 끝','+10','팬 27명','2차 오디션까지','4화 다음',true]);
  assert.deepEqual(await f.page.evaluate(()=>window.log.filter(([name])=>name==='save').map(([,patch])=>patch)),[{best:{s1e01:{n:4,t2:true,tr:true},s1e02:{n:9,t2:true,tr:true},s1e03:{n:8,t2:true,tr:true}},lights:27}],'객석만 적는다. 장면 기록(scenes)에 3화를 더하지 않는다');
  if(shots){await f.page.waitForTimeout(calm?300:1500);await f.shoot(`3화-객석-${width}`);}
  await f.frame.click('#backPath');await f.frame.waitForSelector('#s-path.on');await f.frame.waitForFunction(()=>getComputedStyle(document.querySelector('#s-crowd')).visibility==='hidden');const seen=await look(f.frame);
  assert.deepEqual(seen.bad,[]);assert.deepEqual(seen.three.slice(-2),['3화 끝','다시 하기']);assert.equal(seen.four.at(-1),'곧 열려요');assert.deepEqual(seen.foot,PLAIN);assert.deepEqual(await note(f),['팬 27명','2차 오디션까지','4화가 열리면 더 와요.']);
  // 3화를 다시 하다 장면 2에서 닫거나 기록을 불러오는 중이어도 3화 객석을 본 기기는 4화를 기다린다(되돌아가 「3화에서 더 와요」라 하지 않는다)
  for(const cell3 of [{state:'continue',scene:2,reason:null},{state:'wait',scene:null,reason:'불러오는중'}]){
   await f.page.evaluate(c=>{window.cell3=c;window.api.refresh();},cell3);
   assert.deepEqual(await note(f),['팬 27명','2차 오디션까지','4화가 열리면 더 와요.'],cell3.state);
  }
 }
});
