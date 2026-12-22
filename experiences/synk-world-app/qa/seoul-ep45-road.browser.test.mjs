// 서울행 내 길의 4화와 5화 칸을 실제 브라우저에서 눌러 본다(장 261219-LIFE-seoul-drama-ep4-5-play 「누가 언제 여나」): 390, 1440, 320 너비의 글과 단추, 넘침과 가림, 장면 카드, 객석, 내 팬.
//   node --test experiences/synk-world-app/qa/seoul-ep45-road.browser.test.mjs      (다른 자리의 Playwright는 SYNK_PLAYWRIGHT=<폴더>, 화면을 남기려면 SYNK_SHOTS=<폴더>)
// 부모 창은 SYNKSeoulHost만 흉내 낸다(seoul-road-browser-fixture.mjs). 칸 값을 정하는 셈은 season1-host-ep45.test.mjs가 본다. Playwright나 브라우저가 없는 자리에서는 건너뛴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {L} from '../../seoul-arrival/strings.mjs';
import {DONE,IS,WAIT,GUEST3,faded,look,none,road,shots} from './seoul-road-browser-fixture.mjs';

const PLAIN=['학교로 가기','1화 다시 하기'],D=IS('done'),LOCK=IS('locked');
const ARRIVAL={...DONE,best:{...DONE.best,s1e02:{n:9,t2:true,tr:true},s1e03:{n:8,t2:true,tr:true}},lights:27};
// 줄마다 [이름, 여는 값, 4화 칸의 끝 글, 5화 칸의 끝 글, 맨 아래 묶음, 지금 여기인 칸, 6화 칸에 더한 글]. 장의 열림 표와 같은 차례다
const ROWS=[
 ['손님',{cell:IS('login'),cell3:GUEST3,cell4:GUEST3,cell5:GUEST3,arrival:DONE},['곧 열려요'],['곧 열려요'],PLAIN,0,[]],
 ['3화전',{cell:D,cell3:IS('start'),cell4:LOCK,cell5:LOCK},['3화를 마치면 열려요'],['곧 열려요'],['3화 시작',...PLAIN],3,[]],
 ['4화시작',{cell:D,cell3:D,cell4:IS('start'),cell5:LOCK},['4화 시작'],['4화를 마치면 열려요'],['4화 시작',...PLAIN],4,[]],
 ['4화하던중',{cell:D,cell3:D,cell4:IS('continue',4),cell5:LOCK},['이어 하기','밤 연습실과 3시 14분'],['4화를 마치면 열려요'],['이어 하기','4화 · 밤 연습실과 3시 14분',...PLAIN],4,[]],
 ['5화시작',{cell:D,cell3:D,cell4:D,cell5:IS('start')},['4화 끝','다시 하기'],['5화 시작'],['5화 시작',...PLAIN],7,[]],
 ['5화하던중',{cell:D,cell3:D,cell4:D,cell5:IS('continue',7)},['4화 끝','다시 하기'],['이어 하기','그날 밤의 방'],['이어 하기','5화 · 그날 밤의 방',...PLAIN],7,[]],
 ['5화끝',{cell:D,cell3:D,cell4:D,cell5:D},['4화 끝','다시 하기'],['5화 끝','다시 하기'],PLAIN,7,['곧 열려요']],
 ['고를것있음',{cell:WAIT('고를것있음'),cell3:WAIT('고를것있음'),cell4:WAIT('고를것있음'),cell5:WAIT('고를것있음')},['이어 갈 기록을 골라 주세요'],['이어 갈 기록을 골라 주세요'],PLAIN,0,[]],
 ['읽지못함',{cell:WAIT('읽지못함'),cell3:WAIT('읽지못함'),cell4:WAIT('읽지못함'),cell5:WAIT('읽지못함')},['내 진도를 불러오지 못했어요','다시 불러오기'],['내 진도를 불러오지 못했어요','다시 불러오기'],PLAIN,0,[]],
].map(([name,how,...rest])=>[name,{arrival:ARRIVAL,...how},...rest]);
/** 길의 한 칸(위에서 i번째)을 화면 가운데로 옮겨 찍는다 */
const shootAt=async(f,i,name)=>{if(!shots)return;await f.frame.evaluate(i=>{const steps=document.querySelector('#road .steps').children;steps[i].scrollIntoView({block:'center',behavior:'instant'});},i);await f.shoot(name);};

for(const width of [390,1440])test(`열림 표가 ${width} 너비에서 표대로 보인다: 4화와 5화 칸의 글, 잠김, 지금 여기, 맨 아래 묶음, 6화 칸. 넘치거나 잘리거나 가려진 것이 없다`,async t=>{
 if(none)return t.skip(none);
 for(const [name,how,four,five,foot,now,six] of ROWS){
  const f=await road(t,{...how,width});await f.shoot(`45틀-${name}-${width}`);const seen=await look(f.frame);
  assert.deepEqual(seen.bad,[],name);assert.deepEqual(await faded(f.frame),[],name);
  assert.deepEqual(seen.four.slice(-four.length),four,name);assert.deepEqual(seen.five.slice(-five.length),five,name);assert.deepEqual(seen.foot,foot,name);assert.equal(seen.now,now,name);
  assert.equal(seen.lock[4],!(now>=4||name==='고를것있음'||name==='읽지못함'),name+' 4화 칸의 잠김');assert.equal(seen.lock[7],!(now===7||name==='고를것있음'||name==='읽지못함'),name+' 5화 칸의 잠김');assert.equal(seen.lock[8],true,name);
  assert.deepEqual(seen.six.filter(text=>text==='곧 열려요'),six,name);
  assert.ok(seen.first>=16&&seen.gap>=11&&seen.gap<=seen.padding+1,name+' 아래 묶음이 흐림 밖이고 바닥에 12px 이상 남는다(반올림 1px 허용): '+seen.gap);
  if(now===7)assert.deepEqual([seen.lock[5],seen.lock[6]],[false,false],name+' 5화가 지금이면 그 아래 2차 오디션과 최종 심사도 잠기지 않는다');
  assert.deepEqual([seen.shown,seen.order],[true,true],name+' 지금 칸이 다 보이는 자리에서 열린다');
  await shootAt(f,now===7?7:4,`45칸-${name}-${width}`);
 }
});
test('320 너비와 영어, 몽골어에서도 넘치거나 잘리거나 가려진 것이 없고, 한국어가 섞이지 않는다',async t=>{
 if(none)return t.skip(none);
 const scenes=[...[1,3,6].map(scene=>[`4화장면${scene}`,{cell:D,cell3:D,cell4:IS('continue',scene),cell5:LOCK,arrival:ARRIVAL}]),...[1,2,6,7].map(scene=>[`5화장면${scene}`,{cell:D,cell3:D,cell4:D,cell5:IS('continue',scene),arrival:ARRIVAL}])];
 for(const [lang,width] of [['ko',320],['en',320],['mn',320],['en',390],['mn',390],['mn',1440]]){let f=null,of;
  for(const [name,how] of [...ROWS.map(([name,how])=>[name,how]),...scenes]){
   if(!f||of!==how.arrival)f=await road(t,{...how,width,height:width===320?568:undefined,lang});else await f.set(how.cell,how.cell3,how.cell4,how.cell5);of=how.arrival;
   const seen=await look(f.frame),tag=`${name} ${width} ${lang}`;
   assert.deepEqual(seen.bad,[],tag);if(lang!=='ko')assert.doesNotMatch([...seen.one,...seen.two,...seen.exam,...seen.three,...seen.four,...seen.exam2,...seen.five,...seen.six,...seen.foot].join(' '),/[가-힣]/,tag);
   if(width===320&&['4화하던중','5화하던중','5화끝'].includes(name))await shootAt(f,name.startsWith('4')?4:7,`45칸-${name}-${width}-${lang}`);
  }
 }
});
test('칸이 높아져도 멈춘 길의 위 끝에 글 줄이 반쯤 걸리지 않는다: 여러 화면 크기와 세 언어에서 같다',async t=>{
 if(none)return t.skip(none);
 const still=f=>f.frame.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))));
 for(const lang of ['ko','en','mn'])for(const [name,how] of ROWS.filter(([name])=>['4화시작','4화하던중','5화시작','5화하던중','5화끝'].includes(name))){
  const f=await road(t,{...how,lang});
  for(const [width,height] of [[360,640],[360,780],[375,667],[390,664],[390,844],[393,852],[412,915],[430,932],[1280,720],[1440,900],[1920,969]]){await f.page.setViewportSize({width,height});await still(f);assert.deepEqual(await faded(f.frame),[],`${lang} ${name} ${width}x${height}`);}
 }
});
test('8화까지 간 학생의 길도 지금 칸이 다 보이는 자리에서 열리고, 길 끝까지 내리면 데뷔 무대 칸의 「내 4급」이 떠 있는 단추에 가리지 않는다',async t=>{
 if(none)return t.skip(none);
 for(const [name,cells,at] of [['6화',{cell6:IS('start'),cell7:LOCK,cell8:LOCK},8],['7화',{cell6:D,cell7:IS('continue',2),cell8:LOCK},10],['8화',{cell6:D,cell7:D,cell8:IS('start')},13],['8화끝',{cell6:D,cell7:D,cell8:D},13]])for(const [width,height] of [[320,568],[390,664],[390,844],[1440,900],[1440,1400]])for(const lang of ['ko','mn']){
  const f=await road(t,{cell:D,cell3:D,cell4:D,cell5:D,...cells,arrival:ARRIVAL,width,height,lang}),seen=await look(f.frame),tag=`${name} ${width}x${height} ${lang}`;
  assert.deepEqual([seen.now,seen.shown,seen.order,seen.bad],[at,true,true,[]],tag);assert.deepEqual(await faded(f.frame),[],tag);await f.shoot(`뒤화-${tag.replaceAll(' ','-')}`);
  const clear=await f.frame.evaluate(()=>{const r=document.querySelector('#road');r.scrollTop=r.scrollHeight;return !!document.querySelector('#keep4Line')&&document.querySelector('#road .goal').getBoundingClientRect().bottom<=document.querySelector('#road .start').getBoundingClientRect().top+1;});assert.equal(clear,true,tag+' 길 끝');
  // 떠 있는 묶음의 불투명한 자리는 어디를 눌러도 뒤에 숨은 칸의 단추에 닿지 않는다(길을 끝까지 내려가며 잰다)
  const through=await f.frame.evaluate(()=>{const r=document.querySelector('#road'),bar=document.querySelector('#road .start').getBoundingClientRect(),hit=new Set();for(let y=0;y<=r.scrollHeight;y+=120){r.scrollTop=y;for(let py=bar.top+30;py<bar.bottom;py+=9)for(let px=bar.left+3;px<bar.right;px+=17){const at=document.elementFromPoint(px,py);if(!at?.closest('.start'))hit.add(at?.id||at?.className||'없음');}}r.scrollTop=r.scrollHeight;return [...hit];});assert.deepEqual(through,[],tag+' 묶음 뒤로 눌림');if(lang==='ko')await f.shoot(`길끝-${tag.replaceAll(' ','-')}`);
 }
});
test('좁은 폰의 몽골어도 작은 단추 둘이 한 줄이고, 홈 막대가 있으면 그 위에 서며, 가로로 돌린 폰에서는 큰 단추만 떠서 지금 칸이 보인다',async t=>{
 if(none)return t.skip(none);
 const FIVE={cell:D,cell3:D,cell4:D,cell5:IS('continue',7),cell6:LOCK,cell7:LOCK,cell8:LOCK,arrival:ARRIVAL};
 const read=frame=>frame.evaluate(()=>{const box=q=>document.querySelector(q)?.getBoundingClientRect(),road=box('#road'),now=box('#road .steps>.now'),go=box('#road .start .go-btn'),small=[...document.querySelectorAll('#road .start .back-btn')].map(e=>e.getBoundingClientRect());return {lines:new Set(small.map(b=>Math.round(b.top))).size,under:road.bottom-Math.max(...small.map(b=>b.bottom)),wide:Math.max(...small.map(b=>b.right))<=road.right&&Math.min(...small.map(b=>b.left))>=road.left,go:go.top>=road.top&&go.bottom<=road.bottom,shown:now.top>=road.top&&now.bottom<=go.top,fits:road.height-go.height-16>=now.height+20};});
 for(const [width,height] of [[360,640],[360,740],[375,667],[389,844]]){
  const f=await road(t,{...FIVE,width,height,lang:'mn'}),seen=await read(f.frame);assert.deepEqual([seen.lines,seen.wide,seen.go,seen.shown],[1,true,true,true],`${width}x${height} mn`);await f.shoot(`좁은몽골어-${width}x${height}`);
 }
 const bar=await road(t,FIVE);await bar.frame.evaluate(()=>document.documentElement.style.setProperty('--sab','34px'));assert.ok((await read(bar.frame)).under>=34,'홈 막대 위에 선다');
 for(const lang of ['ko','mn'])for(const [width,height] of [[667,375],[740,360],[844,390]]){
  const f=await road(t,{...FIVE,width,height,lang}),seen=await read(f.frame),tag=`${width}x${height} ${lang}`;assert.equal(seen.go,true,tag+' 큰 단추');if(seen.fits)assert.equal(seen.shown,true,tag+' 지금 칸');await f.shoot(`가로-${tag.replaceAll(' ','-')}`);
  const end=await f.frame.evaluate(()=>{const r=document.querySelector('#road');r.scrollTop=r.scrollHeight;const last=[...r.querySelectorAll('.start .back-btn')].at(-1).getBoundingClientRect(),line=document.querySelector('#keep4Line').getBoundingClientRect(),go=r.querySelector('.start .go-btn').getBoundingClientRect();return [last.bottom<=r.getBoundingClientRect().bottom+1,go.bottom<=last.top+1,line.bottom<=go.top];});assert.deepEqual(end,[true,true,true],tag+' 길 끝');
 }
});
test('4화는 큰 단추로 장면 카드와 4화가 열리고, 끝까지 하면 3화 사람들 다음 자리로 팬이 앉는다. 돌아오면 4화 끝과 5화 시작이고 다음 무대는 최종 심사다',async t=>{
 if(none)return t.skip(none);
 for(const width of [390,1440]){
  const f=await road(t,{...ROWS[2][1],width});await f.frame.click('#startEp4');await f.frame.waitForSelector('#s-scene.on');
  assert.deepEqual(await f.frame.evaluate(()=>['.ep','.lab','b'].map(q=>document.querySelector('#s-scene '+q).textContent).concat(document.querySelector('#sceneWhat').textContent)),['04','4화','아픈 날','시험 전날, 병원에 가기']);await f.shoot(`4화-장면카드-${width}`);
  await f.page.waitForFunction(()=>window.close2,null,{timeout:10000});assert.deepEqual(await f.log(),[['open','s1e04']]);
  await f.page.evaluate(()=>{window.cell4={state:'done',scene:null,reason:null};window.cell5={state:'start',scene:null,reason:null};window.close2({status:'wrap',ep:'s1e04',lines:{n:6,t2:true,tr:true}});});
  await f.frame.waitForSelector('#s-crowd.on #crowdFoot.on',{timeout:20000});
  assert.deepEqual(await f.frame.evaluate(()=>['#crowdLab','#plus','#crowdCount','#nextWhat','#nextLeft'].map(q=>document.querySelector(q).textContent)),['4화 끝','+8','팬 35명','최종 심사까지','4화 다음']);
  assert.deepEqual(await f.page.evaluate(()=>window.log.filter(([name])=>name==='save').map(([,patch])=>patch)),[{best:{...{s1e01:{n:4,t2:true,tr:true},s1e02:{n:9,t2:true,tr:true},s1e03:{n:8,t2:true,tr:true}},s1e04:{n:6,t2:true,tr:true}},lights:35}],'객석만 적는다. 장면 기록(scenes)에 4화를 더하지 않는다');
  if(shots){await f.page.waitForTimeout(300);await f.shoot(`4화-객석-${width}`);}
  await f.frame.click('#backPath');await f.frame.waitForSelector('#s-path.on');await f.frame.waitForFunction(()=>getComputedStyle(document.querySelector('#s-crowd')).visibility==='hidden');const seen=await look(f.frame);
  assert.deepEqual(seen.bad,[]);assert.deepEqual(seen.four.slice(-2),['4화 끝','다시 하기']);assert.deepEqual(seen.five.slice(-1),['5화 시작']);assert.deepEqual(seen.foot,['5화 시작',...PLAIN]);
 }
});
test('5화는 자판으로도 열리고, 끝나면 「5화 끝」 객석 뒤 다음 무대가 촬영하는 날이다. 내 팬 화면은 6화를 기다린다. 닫으면 그 장면의 「이어 하기」다',async t=>{
 if(none)return t.skip(none);
 const note=async f=>{await f.frame.click('#fansBtn');await f.frame.waitForSelector('#s-fans.on');const text=await f.frame.evaluate(()=>[document.querySelector('#fansT').textContent,document.querySelector('#goalT').textContent,document.querySelector('.fans-goal .gnote').textContent]);await f.frame.click('#fansBack');await f.frame.waitForSelector('#s-path.on');return text;};
 const arrival4={...ARRIVAL,best:{...ARRIVAL.best,s1e04:{n:6,t2:true,tr:true}},lights:35};
 for(const calm of [true,false]){
  const width=calm?390:1440,f=await road(t,{...ROWS[4][1],arrival:arrival4,calm,width});assert.deepEqual(await note(f),['팬 35명','최종 심사까지','5화에서 더 와요.']);
  await f.frame.focus('#startEp5');await f.page.keyboard.press('Enter');await f.frame.waitForSelector('#s-scene.on');
  assert.deepEqual(await f.frame.evaluate(()=>['.ep','.lab','b'].map(q=>document.querySelector('#s-scene '+q).textContent).concat(document.querySelector('#sceneWhat').textContent)),['05','5화','봄 축제','고향 음식 부스 열고, 입구에서 표 확인하기']);
  await f.page.waitForFunction(()=>window.close2,null,{timeout:10000});assert.deepEqual(await f.log(),[['open','s1e05']]);
  await f.page.evaluate(()=>{window.cell5={state:'continue',scene:4,reason:null};window.close2({status:'closed'});});await f.frame.waitForSelector('#s-path.on');
  assert.deepEqual((await look(f.frame)).foot.slice(0,2),['이어 하기','5화 · 고향 음식 부스']);
  // 앞 판의 닫기 함수가 남아 있으면 그것을 부르게 되니 비우고 다시 연다
  await f.page.evaluate(()=>{window.close2=null;});await f.frame.click('#startEp5');await f.frame.waitForSelector('#s-scene.on');assert.equal(await f.frame.evaluate(()=>document.querySelector('#sceneWhat').textContent),'고향 음식 부스');
  await f.page.waitForFunction(()=>window.close2,null,{timeout:10000});
  await f.page.evaluate(()=>{window.cell5={state:'done',scene:null,reason:null};window.close2({status:'wrap',ep:'s1e05',lines:{n:7,t2:false,tr:true}});});
  await f.frame.waitForSelector('#s-crowd.on #crowdFoot.on',{timeout:20000});
  assert.deepEqual(await f.frame.evaluate(()=>['#crowdLab','#plus','#crowdCount','#nextWhat','#nextLeft'].map(q=>document.querySelector(q).textContent)),['5화 끝','+8','팬 43명','촬영하는 날까지','6화 다음']);
  if(shots){await f.page.waitForTimeout(calm?300:1500);await f.shoot(`5화-객석-${width}`);}
  await f.frame.click('#backPath');await f.frame.waitForSelector('#s-path.on');await f.frame.waitForFunction(()=>getComputedStyle(document.querySelector('#s-crowd')).visibility==='hidden');const seen=await look(f.frame);
  assert.deepEqual(seen.bad,[]);assert.deepEqual(seen.five.slice(-2),['5화 끝','다시 하기']);assert.equal(seen.six.at(-1),'곧 열려요');assert.deepEqual(seen.foot,PLAIN);
  assert.deepEqual(await note(f),['팬 43명','촬영하는 날까지','6화가 열리면 더 와요.']);
 }
});
test('칸의 동그라미를 눌러도 단추와 같고, 저장된 내 길과 고르기는 그 화의 다리로 부모 창이 움직인다. 서울행을 마친 것으로 적지 않는다',async t=>{
 if(none)return t.skip(none);
 for(const n of [4,5])for(const [state,want] of [[IS('saved'),`saved${n}`],[WAIT('고를것있음'),`choose${n}`]])for(const at of [`#ep${n}Go`,`#road .ep${n} .dot`]){
  const f=await road(t,{cell:state,cell3:state,cell4:state,cell5:state});await f.page.evaluate(()=>{window.answer.choose=true;});await f.frame.click(at);assert.deepEqual(await f.log(),[[want]],`${n} ${at}`);assert.deepEqual(await f.page.evaluate(()=>window.log.filter(([name])=>name==='save')),[]);
 }
 const f=await road(t,ROWS[2][1]);await f.frame.click('#road .ep4 .dot');await f.frame.waitForSelector('#s-scene.on');await f.page.waitForFunction(()=>window.close2);assert.deepEqual(await f.log(),[['open','s1e04']]);
});
// 좁고 짧은 폰에서는 글이 길어져 관객 얼굴에 얹혔다(12-22). 겹치는 만큼만 사진을 내리고, 겹치지 않는 화면은 그대로 둔다
test('객석의 안내 글은 관객 사진 위에 얹히지 않는다: 320 너비의 세 언어, 두 꿈. 390 너비는 사진을 내리지 않는다',async t=>{
 if(none)return t.skip(none);
 for(const dream of ['idol','actor'])for(const lang of ['ko','en','mn']){
  const f=await road(t,{...ROWS[4][1],arrival:{...ARRIVAL,dream},lang,width:320,height:568});await f.frame.click('#startEp5');await f.page.waitForFunction(()=>window.close2,null,{timeout:15000});
  await f.page.evaluate(()=>window.close2({status:'wrap',ep:'s1e05',lines:{n:7,t2:true,tr:true}}));await f.frame.waitForSelector('#s-crowd.on #crowdFoot.on',{timeout:20000});
  const read=()=>f.frame.evaluate(async dream=>{const {THEATER,ARENA}=await import(new URL('data.mjs',document.querySelector('script[src*="app.mjs"]').src).href),S=dream==='actor'?THEATER:ARENA,c=document.querySelector('#cinema'),b=c.getBoundingClientRect(),k=Math.max(c.clientWidth/S.w,c.clientHeight/S.h);
   return {over:Math.round(document.querySelector('.crowd-copy').getBoundingClientRect().bottom-(b.top+c.clientHeight-S.h*k+Math.min(...S.seats.map(s=>s[1]))*k)),top:c.offsetTop};},dream);
  const small=await read();assert.ok(small.over<8,`${dream} ${lang} ${JSON.stringify(small)}`);
  await f.page.setViewportSize({width:390,height:844});await f.page.waitForTimeout(400);assert.equal((await read()).top,0,`${dream} ${lang} 390`);
 }
});
