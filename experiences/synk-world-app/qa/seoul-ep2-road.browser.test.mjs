// 서울행 내 길의 2화 칸을 실제 브라우저에서 눌러 본다(장 261215-LIFE-seoul-drama-ep2-play 열림 표 일곱 줄): 390, 1440, 320 너비의 글과 단추, 넘침과 가림, 자판만으로, 다시 그릴 때의 자리, 객석.
//   node --test experiences/synk-world-app/qa/seoul-ep2-road.browser.test.mjs      (다른 자리의 Playwright는 SYNK_PLAYWRIGHT=<폴더>, 화면을 남기려면 SYNK_SHOTS=<폴더>)
// 부모 창은 SYNKSeoulHost만 흉내 낸다. 칸 값을 정하는 셈은 season1-host.test.mjs, 로그인과 옮겨 가기는 seoul-ep2-entry.test.mjs가 본다. Playwright나 브라우저가 없는 자리에서는 건너뛴다.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {L} from '../../seoul-arrival/strings.mjs';

const require=createRequire(import.meta.url),root=path.resolve(fileURLToPath(new URL('../../../',import.meta.url))),shots=process.env.SYNK_SHOTS;
const chromium=[process.env.SYNK_PLAYWRIGHT,'playwright',path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')].filter(Boolean).reduce((found,name)=>{if(found)return found;try{return require(name).chromium;}catch{return null;}},null);
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.mp3':'audio/mpeg','.mjs':'text/javascript','.json':'application/json'};
// 부모 창(WORLD 앱 자리). cell은 시험이 바꿔 끼우고, 부른 일은 log에 남긴다.
const HOST=`<!doctype html><html lang="ko"><meta charset="utf-8"><link rel="icon" href="data:,"><title>host</title><style>html,body{margin:0;height:100%;background:#050b1a}iframe{display:block;border:0;width:100%;height:100%}</style><body><script>
window.log=[];window.cell=null;window.answer={};
window.SYNKSeoulHost={ready(api){window.api=api;},reduced:()=>matchMedia('(prefers-reduced-motion: reduce)').matches,insets:()=>({sat:0,sab:0}),save:patch=>{log.push(['save',structuredClone(patch)]);},prepareEpisode:()=>({status:'ok'}),
 openEpisode:({ep='s1e01'}={})=>{log.push(['open',ep]);return new Promise(done=>{window.close2=done;});},front:()=>false,school:()=>true,leave(){log.push(['leave']);},
 ep2:{cell:()=>window.cell&&structuredClone(window.cell),saved:()=>{log.push(['saved']);return true;},login:()=>{log.push(['login']);},choose:()=>{log.push(['choose']);return !!window.answer.choose;},recheck:()=>{log.push(['recheck']);return new Promise(done=>{window.checked=cell=>{window.cell=cell;done(cell);};});}}};
</script></body></html>`;
let server,browser,base,none=chromium?null:'Playwright가 없다';
before(async()=>{
 if(none)return;
 for(const how of [process.env.SYNK_CHROMIUM?{executablePath:process.env.SYNK_CHROMIUM}:null,{},{channel:'chrome'},{channel:'msedge'}]){if(!how)continue;try{browser=await chromium.launch({headless:true,...how});break;}catch{/* 다음 브라우저를 찾는다 */}}
 if(!browser){none='띄울 브라우저가 없다';return;}
 server=createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://x').pathname);if(name==='/host'){res.setHeader('Content-Type',types['.html']);res.end(HOST);return;}
  const file=path.resolve(root,`.${name}`),rel=path.relative(root,file);if(!rel||rel.startsWith('..')||path.isAbsolute(rel))throw Error();const body=await readFile(file);res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(body);}catch{res.statusCode=404;res.end();}});
 await new Promise(done=>server.listen(0,'127.0.0.1',done));base=`http://127.0.0.1:${server.address().port}`;
});
after(async()=>{await browser?.close();await new Promise(done=>server?server.close(done):done());});

const CARD={version:1,stage:'card',dream:'idol',name:'볼로르',from:'몽골',issuedAt:1},DONE={...CARD,stage:'left',call:'언니',momAnswer:'ok',momAt:2,scenes:[{id:'s1e01.booth',at:1},{id:'s1e01.wrap',at:2,lines:4}],best:{s1e01:{n:4,t2:true,tr:true}},lights:6};
const IS=(state,scene=null)=>({state,scene,reason:null}),WAIT=reason=>({state:'wait',scene:null,reason});
// 소리 장치가 없거나 바쁜 PC에서 브라우저가 스스로 남기는 글이다. 화면의 잘못이 아니다.
const DEVICE=/AudioContext encountered an error from the audio device/;
/** 내 길 하나를 연다. 쪽 오류, 콘솔 오류, 없는 주소는 시험 끝에서 0이어야 한다 */
async function road(t,{cell=null,arrival=DONE,width=390,height=width<1000?844:900,lang='ko',calm=true}={}){
 const context=await browser.newContext({viewport:{width,height},reducedMotion:calm?'reduce':'no-preference',deviceScaleFactor:1});t.after(()=>context.close());
 const page=await context.newPage(),wrong=[];page.on('pageerror',error=>wrong.push(String(error)));page.on('console',message=>{if(message.type()==='error'&&!DEVICE.test(message.text()))wrong.push(message.text());});page.on('response',reply=>{if(reply.status()>=400)wrong.push(`${reply.status()} ${reply.url()}`);});t.after(()=>assert.deepEqual(wrong,[]));
 await page.goto(`${base}/host`);await page.evaluate(([cell])=>{window.cell=cell;const frame=document.createElement('iframe');frame.src='/experiences/seoul-arrival/index.html';document.body.append(frame);},[cell]);
 await page.waitForFunction(()=>window.api,null,{timeout:15000});const frame=page.frames().find(f=>f.url().includes('/seoul-arrival/'));
 await frame.evaluate(([arrival,lang])=>{const api=window.__seoulFrame;api.setLang(lang);api.start({at:'road',arrival});},[arrival,lang]);await frame.waitForSelector('#s-path.on #road .steps');
 await frame.evaluate(()=>document.fonts.ready);
 return {page,frame,log:()=>page.evaluate(()=>window.log.filter(([name])=>name!=='save')),set:cell=>page.evaluate(value=>{window.cell=value;window.api.refresh();},cell)};
}
/** 보이는 그대로: 2화 칸과 맨 아래 묶음의 글, 넘침, 잘림, 가림, 깨진 그림 */
const look=frame=>frame.evaluate(async()=>{
 const road=document.querySelector('#road'),steps=[...road.querySelector('.steps').children].reverse(),view=visualViewport.width,bad=[];
 const name=el=>el.id?'#'+el.id:`${el.className||el.tagName}: ${el.textContent.trim().slice(0,24)}`,words=el=>[...el.children].flatMap(part=>part.matches('.tags')?[...part.children]:[part]).flatMap(part=>part.matches('button')&&part.querySelector('small')?[part.firstChild.textContent,part.querySelector('small').textContent]:[part.textContent]).map(text=>text.trim()).filter(Boolean);
 if(document.documentElement.scrollWidth>view||road.scrollWidth>road.clientWidth)bad.push('가로 넘침');
 for(const el of road.querySelectorAll('.node,.txt,.txt *,.ex-card,.ex-txt,.ex-txt *,.goal-copy *,.start *')){const r=el.getBoundingClientRect();if(!r.width||getComputedStyle(el).visibility==='hidden'||el.closest('svg'))continue;
  if(r.left<-.5||r.right>view+.5)bad.push('화면 밖 '+name(el));if(el.scrollWidth>el.clientWidth+1&&getComputedStyle(el).display!=='inline')bad.push('잘림 '+name(el));}
 for(const img of road.querySelectorAll('img'))if(img.complete&&!img.naturalWidth)bad.push('깨진 그림 '+img.src);
 // 단추를 하나씩 화면 가운데로 옮기기 전에, 처음 열린 자리에서 아래 묶음 전체를 잰다.
 const keep=road.scrollTop,edge=road.getBoundingClientRect(),bottom=road.scrollHeight-road.clientHeight-keep;
 const controls=[...road.querySelectorAll('.start>*')].map(el=>el.getBoundingClientRect()).filter(r=>r.height);
 const gap=edge.bottom-Math.max(...controls.map(r=>r.bottom)),first=Math.min(...controls.map(r=>r.top))-edge.top;
 const padding=parseFloat(getComputedStyle(road).paddingBottom);
 // 위쪽 16px 흐림에 글이나 칸이 걸릴 때만 바닥에서 물러날 수 있다. 끝까지 숨은 것만 가려진 것으로 본다.
 const atBottomClipped=[...road.querySelectorAll('.goal,.txt>:not(.tags),.tags>*,.dot,.ex-card,.start>*')].some(el=>{
  const r=el.getBoundingClientRect();
  return r.height>0&&r.top-edge.top-bottom<16&&r.bottom-edge.top-bottom>0;
 });
 for(const el of road.querySelectorAll('button')){el.scrollIntoView({block:'center',behavior:'instant'});const r=el.getBoundingClientRect(),at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);if(!at||!el.contains(at))bad.push('가려짐 '+name(el));if(r.height<44)bad.push(`작은 단추 ${name(el)} ${r.height}`);}
 road.scrollTop=keep;
 return {bad,one:words(steps[0].querySelector('.txt')),two:words(steps[1].querySelector('.txt')),exam:words(steps[2].querySelector('.ex-txt')),three:words(steps[3].querySelector('.txt')),lock:steps.slice(0,4).map(el=>el.classList.contains('locked')),now:steps.findIndex(el=>el.classList.contains('now')),foot:words(road.querySelector('.start')),bottom,gap,first,padding,atBottomClipped};
});
/** 위 가장자리의 흐림(style.css .road의 16px)에 반쯤 걸린 글 줄. 한글 획은 줄 상자 가운데에서 글자 크기의 위아래 0.46 안에 든다 */
const faded=frame=>frame.evaluate(()=>{
 const road=document.querySelector('#road'),from=road.getBoundingClientRect().top,walk=document.createTreeWalker(road,NodeFilter.SHOW_TEXT),cut=[];
 for(let node;node=walk.nextNode();){if(!node.data.trim())continue;const range=document.createRange(),half=parseFloat(getComputedStyle(node.parentElement).fontSize)*.46;range.selectNodeContents(node);
  for(const r of range.getClientRects()){const mid=(r.top+r.bottom)/2-from;if(mid+half>.5&&mid-half<15.5)cut.push(`${node.data.trim().slice(0,16)} ${Math.round(mid)}`);}}
 return cut;
});
const ROWS=[
 ['1화전',{cell:IS('locked'),arrival:CARD},['1화를 마치면 열려요'],['1화 시작','한 장면 5분 남짓 · 상대가 먼저 말을 걸어요','우리 동네 먼저 둘러보기'],0,true],
 ['2화시작',{cell:IS('start')},['2화 시작'],['2화 시작','학교로 가기','1화 다시 하기'],1,false],
 ['이어하기',{cell:IS('continue',4)},['이어 하기','잘못 보낸 톡'],['이어 하기','2화 · 잘못 보낸 톡','학교로 가기','1화 다시 하기'],1,false],
 ['2화끝',{cell:IS('done')},['2화 끝','다시 하기'],['학교로 가기','1화 다시 하기'],1,false],
 ['저장하지않는판',{cell:IS('saved')},['저장된 내 길에서 이어 보기'],['학교로 가기','1화 다시 하기'],0,false],
 ['손님',{cell:IS('login')},['로그인하면 2화가 이어져요'],['학교로 가기','1화 다시 하기'],0,false],
 ['불러오는중',{cell:WAIT('불러오는중')},['내 진도를 불러오고 있어요'],['학교로 가기','1화 다시 하기'],0,true],
 ['고를것있음',{cell:WAIT('고를것있음')},['이어 갈 기록을 골라 주세요'],['학교로 가기','1화 다시 하기'],0,false],
 ['읽지못함',{cell:WAIT('읽지못함')},['내 진도를 불러오지 못했어요','다시 불러오기'],['학교로 가기','1화 다시 하기'],0,false],
];
for(const width of [390,1440])test(`열림 표가 ${width} 너비에서 표대로 보인다: 글, 잠김, 지금 여기, 맨 아래 묶음. 넘치거나 잘리거나 가려진 것이 없다`,async t=>{
 if(none)return t.skip(none);
 for(const [name,how,two,foot,now,lock] of ROWS){
  const f=await road(t,{...how,width}),seen=await look(f.frame);
  if(shots){fs.mkdirSync(shots,{recursive:true});await f.page.screenshot({path:path.join(shots,`틀-${name}-${width}.png`)});}
  assert.deepEqual(seen.bad,[],name);
  assert.deepEqual(seen.two.slice(-two.length),two,name);assert.deepEqual(seen.foot,foot,name);assert.equal(seen.now,now,name);assert.equal(seen.lock[1],lock,name);
  assert.ok(seen.first>=16&&seen.gap>=11&&seen.gap<=seen.padding+1,name+' 아래 묶음이 흐림 밖이고 바닥에 12px 이상 남는다(반올림 1px 허용): '+seen.gap);
  assert.ok(Math.abs(seen.bottom)<=1||seen.atBottomClipped,name+' 위쪽에 걸리는 칸이 없으면 맨 아래에서 열린다: '+seen.bottom);
  assert.deepEqual(seen.three.slice(-3),['곧 열려요','싱크타운이 열려요','걸으며 말하는 마을'],name);assert.equal(seen.exam.at(-1),['이어하기','2화끝'].includes(name)?L('자기소개 하기'):'2화에서 만나요',name);
 }
});
test('320 너비와 영어, 몽골어에서도 넘치거나 잘리거나 가려진 것이 없고, 한국어가 섞이지 않는다',async t=>{
 if(none)return t.skip(none);
 for(const [lang,width] of [['ko',320],['en',320],['mn',320],['en',390],['mn',390],['mn',1440]]){let f=null,of;for(const [name,how,two] of ROWS){
  // 같은 학생의 칸은 쪽을 새로 열지 않고 값만 바꿔 다시 그린다
  if(!f||of!==how.arrival)f=await road(t,{...how,width,height:width===320?568:undefined,lang});else await f.set(how.cell);of=how.arrival;
  const seen=await look(f.frame),tag=`${name} ${width} ${lang}`;
  if(shots&&width===320&&(lang==='mn'||name==='이어하기')){fs.mkdirSync(shots,{recursive:true});await f.page.screenshot({path:path.join(shots,`틀-${name}-${width}-${lang}.png`)});}
  assert.deepEqual(seen.bad,[],tag);
  assert.deepEqual(seen.two.slice(-two.length),two.map(key=>L(key,null,lang)),tag);if(lang!=='ko')assert.doesNotMatch([...seen.one,...seen.two,...seen.exam,...seen.three,...seen.foot].join(' '),/[가-힣]/,tag);
 }}
});
test('자판만으로 2화를 연다: 처음 닿는 큰 단추가 「2화 시작」이고, 초점이 보이며, Enter로 장면 카드와 2화가 열린다. 닫으면 내 길로 돌아온다',async t=>{
 if(none)return t.skip(none);
 for(const width of [390,1440]){
  const f=await road(t,{cell:IS('start'),width});let seen=[];
  for(let i=0;i<40;i++){await f.page.keyboard.press('Tab');const id=await f.frame.evaluate(()=>document.activeElement?.id??'');seen.push(id);if(id==='startEp2')break;}
  assert.equal(seen.at(-1),'startEp2',seen.join(' '));assert.ok(seen.indexOf('ep2Go')>=0&&!seen.includes('goHome')&&!seen.includes('startEp'),'칸의 단추 다음이 큰 단추이고, 작은 단추는 그 뒤다');
  const ring=await f.frame.evaluate(()=>{const el=document.activeElement,style=getComputedStyle(el),r=el.getBoundingClientRect();return {shown:(style.outlineStyle!=='none'&&parseFloat(style.outlineWidth)>0)||style.boxShadow!=='none',inside:r.top>=0&&r.bottom<=innerHeight};});assert.deepEqual(ring,{shown:true,inside:true});
  await f.page.keyboard.press('Enter');await f.frame.waitForSelector('#s-scene.on');
  assert.deepEqual(await f.frame.evaluate(()=>['.ep','.lab','b'].map(q=>document.querySelector('#s-scene '+q).textContent).concat(document.querySelector('#sceneWhat').textContent)),['02','2화','동아리 박람회','동갑 친구와 말 놓기']);
  await f.page.waitForFunction(()=>window.close2);assert.deepEqual(await f.log(),[['open','s1e02']]);
  await f.page.evaluate(()=>{window.cell={state:'continue',scene:2,reason:null};window.close2({status:'closed'});});await f.frame.waitForSelector('#s-path.on');
  assert.deepEqual((await look(f.frame)).foot.slice(0,2),['이어 하기','2화 · 동아리 박람회']);
 }
});
test('값이 바뀌었다는 알림에 다시 그려도 자판 초점과 보던 자리가 그대로이고, 다시 불러오는 동안 단추가 사라지지 않는다',async t=>{
 if(none)return t.skip(none);
 const f=await road(t,{cell:IS('start')}),spot=()=>f.frame.evaluate(()=>({id:document.activeElement.id,top:Math.round(document.querySelector('#startEp2,#ep2Go').getBoundingClientRect().top)}));
 await f.frame.focus('#startEp2');const at=await spot();await f.set(IS('continue',3));const next=await spot();assert.equal(next.id,'startEp2');assert.ok(Math.abs(next.top-at.top)<=40,`${at.top} ${next.top}`);
 const g=await road(t,{cell:WAIT('읽지못함')});await g.frame.focus('#ep2Go');await g.page.keyboard.press('Enter');await g.page.waitForFunction(()=>window.checked);
 assert.deepEqual(await g.frame.evaluate(()=>[document.activeElement.id,document.querySelector('#ep2Go').getAttribute('aria-disabled'),document.querySelector('#ep2Go').textContent]),['ep2Go','true','내 진도를 불러오고 있어요']);
 await g.page.keyboard.press('Enter');assert.deepEqual(await g.log(),[['recheck']]);await g.page.evaluate(()=>window.checked({state:'start',scene:null,reason:null}));await g.frame.waitForSelector('#startEp2');assert.equal(await g.frame.evaluate(()=>document.activeElement.id),'ep2Go');
});
test('멈춘 길의 위 끝에 글 줄이 반쯤 걸리지 않는다. 꿈 바꾸기를 열었다 닫거나 창 크기가 바뀌어도 같고, 학생이 움직인 자리는 그대로 둔다',async t=>{
 if(none)return t.skip(none);
 const top=f=>f.frame.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(Math.round(document.querySelector('#road').scrollTop))))));
 const dream=async f=>{await f.frame.click('#changeDream');await f.frame.waitForSelector('#s-dream.on');await f.frame.click('#closeDream');await f.frame.waitForSelector('#s-path.on');};
 for(const width of [390,1440])for(const [name,how] of ROWS.filter(([name])=>['1화전','2화시작','손님'].includes(name))){
  const f=await road(t,{...how,width}),tag=`${name} ${width}`,at=await top(f);assert.deepEqual(await faded(f.frame),[],tag);
  await dream(f);assert.equal(await top(f),at,`${tag} 꿈 바꾸기를 닫은 뒤`);assert.deepEqual(await faded(f.frame),[],`${tag} 꿈 바꾸기를 닫은 뒤`);
  await f.page.setViewportSize({width:width-30,height:(width<1000?844:900)-48});await top(f);assert.deepEqual(await faded(f.frame),[],`${tag} 창 크기가 바뀐 뒤`);
  // 학생이 길을 거슬러 올라간 뒤에는 꿈 바꾸기를 닫아도, 창 크기가 바뀌어도 보던 자리다(줄 높이가 달라지면 브라우저가 보던 글을 따라 조금 옮긴다)
  await f.frame.evaluate(()=>{document.querySelector('#road').scrollTop=600;});assert.equal(await top(f),600);await dream(f);assert.equal(await top(f),600,`${tag} 움직인 뒤 꿈 바꾸기`);
  await f.page.setViewportSize({width,height:width<1000?844:900});const now=await top(f);assert.ok(Math.abs(now-600)<=40,`${tag} 움직인 뒤 창 크기: 600에서 ${now}`);
  // 움직인 채로 길 크기가 달라지면 옛 멈출 자리 곁을 지나가도 멈춘 것이 되지 않는다. 그 뒤에 꿈 바꾸기를 닫아도 보던 자리다
  await dream(f);await f.page.setViewportSize({width:width-30,height:(width<1000?844:900)-48});await top(f);
  for(const y of [at,400]){await f.frame.evaluate(y=>{document.querySelector('#road').scrollTop=y;},y);assert.equal(await top(f),y,tag);}
  await dream(f);assert.equal(await top(f),400,`${tag} 길 크기가 달라진 뒤 옛 멈출 자리를 지나 움직였을 때`);
 }
});
test('저장된 내 길, 로그인, 고르기는 눌러서 부모 창이 움직이고, 서울행을 마친 것으로 적지 않는다',async t=>{
 if(none)return t.skip(none);
 for(const [cell,want] of [[IS('saved'),['saved']],[IS('login'),['login']],[WAIT('고를것있음'),['choose']]]){
  const f=await road(t,{cell});await f.page.evaluate(()=>{window.answer.choose=true;});await f.frame.click('#ep2Go');assert.deepEqual(await f.log(),[want]);assert.deepEqual(await f.page.evaluate(()=>window.log.filter(([name])=>name==='save')),[]);
  // 칸의 동그라미를 눌러도 같다
  const g=await road(t,{cell});await g.page.evaluate(()=>{window.answer.choose=true;});await g.frame.click('#road .ep2 .dot');assert.deepEqual(await g.log(),[want]);
 }
});
test('2화가 끝나면 1화 사람들 옆으로 팬이 이어 앉고, 내 길로 돌아오면 2화 끝이다. 움직임을 줄이지 않아도 같다',async t=>{
 if(none)return t.skip(none);
 for(const calm of [true,false]){
  const f=await road(t,{cell:IS('start'),calm,width:calm?390:1440});await f.frame.click('#startEp2');await f.page.waitForFunction(()=>window.close2,null,{timeout:10000});
  await f.page.evaluate(()=>{window.cell={state:'done',scene:null,reason:null};window.close2({status:'wrap',ep:'s1e02',lines:{n:9,t2:true,tr:true}});});
  await f.frame.waitForSelector('#s-crowd.on #crowdFoot.on',{timeout:20000});
  // 1화에서 여섯(사람 넷, 친구 둘)이 앉았고 2화에서 열하나(사람 열, 셋째 친구)가 더 온다
  assert.deepEqual(await f.frame.evaluate(()=>[document.querySelector('#crowdLab').textContent,document.querySelector('#plus').textContent,document.querySelector('#crowdCount').textContent,document.querySelector('#nextWhat').textContent,document.querySelector('#nextLeft').textContent,document.querySelector('#cc').hidden]),['2화 끝','+11','팬 17명','2차 오디션까지','4화 다음',true]);
  assert.deepEqual(await f.page.evaluate(()=>window.log.filter(([name])=>name==='save').map(([,patch])=>patch)),[{best:{s1e01:{n:4,t2:true,tr:true},s1e02:{n:9,t2:true,tr:true}},lights:17}],'객석만 적는다. 장면 기록(scenes)에 2화를 더하지 않는다');
  if(shots){fs.mkdirSync(shots,{recursive:true});await f.page.waitForTimeout(calm?300:1500);await f.page.screenshot({path:path.join(shots,`틀-객석-${calm?390:1440}.png`)});}
  await f.frame.click('#backPath');await f.frame.waitForSelector('#s-path.on');await f.frame.waitForFunction(()=>getComputedStyle(document.querySelector('#s-crowd')).visibility==='hidden');const seen=await look(f.frame);assert.deepEqual(seen.bad,[]);assert.deepEqual(seen.two.slice(-2),['2화 끝','다시 하기']);assert.deepEqual(seen.foot,['학교로 가기','1화 다시 하기']);
 }
});
