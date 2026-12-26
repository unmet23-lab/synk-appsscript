// 홈 시작 단추의 기다림(B 전 묶음 15 · 한계 잣대 30) — 실제 브라우저에서 단추 · 글 · 모양을 본다.
// 누른 뒤 0.3초 안에 공부가 열리지 않으면 단추가 눌린 모양으로 「여는 중이에요」를 보인다. 열리거나(홈이 가려짐) 끝나면 되돌린다.
// 도는 표시(고리 꼴 스피너 · 도는 점)는 쓰지 않는다. 초점은 단추에 그대로 남는다.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import path from 'node:path';
import os from 'node:os';

const require=createRequire(import.meta.url);
const {chromium}=(()=>{try{return require('playwright');}catch{return require(path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));}})();
// 이 PC는 Edge로, Linux CI는 러너에 깔린 Chrome으로 띄운다.
const channel=process.platform==='win32'?'msedge':'chrome';
const root=path.resolve(fileURLToPath(new URL('../../../',import.meta.url)));
const TYPES={'.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8'};
const fixture=`<!doctype html><html lang="ko"><head><meta charset="utf-8"><link rel="stylesheet" href="/experiences/brand-opening/home.css"></head>
<body><section id="home-tutor"></section><script type="module">
import {createHomeTutor} from '/experiences/brand-opening/home-tutor.mjs';
import {LESSONS,PACKS} from '/experiences/synk-world-app/life-content.mjs';
import {createLifeProgress} from '/experiences/synk-world-app/life-progress.mjs';
window.setup=()=>{
 const values=new Map();let sequence=0,owner='wait-owner',tutor='mongle';
 const storage={getItem:key=>values.get(key)??null,setItem(key,value){values.set(key,String(value));}};
 const progress=createLifeProgress({storage,owner,now:()=>1000000,uuid:()=>'wait-attempt-'+(++sequence)});
 window.runs=[];window.presses=0;window.behave=null;window.setOwner=value=>{owner=value;};window.setTutor=value=>{tutor=value;};
 window.tutor=createHomeTutor({container:document.querySelector('#home-tutor'),getTutor:()=>({owner,tutor}),
  learn:command=>{window.presses++;return window.behave?.(command);},choose(){},profile(){},reduced:()=>true});
 window.feed=()=>window.tutor.update(progress.summary(PACKS,LESSONS),{snapshot:progress.exportSnapshot(),lessons:LESSONS});
 window.feed();
 // 단추가 기다림 표시를 단 때를 적는다(눌린 때부터 ms).
 window.seen=[];new MutationObserver(()=>{const button=document.querySelector('.home-tutor-action');if(button?.hasAttribute('data-waiting')&&window.pressedAt!=null&&!window.seen.length)window.seen.push(performance.now()-window.pressedAt);})
  .observe(document.querySelector('#home-tutor'),{subtree:true,attributes:true,attributeFilter:['data-waiting']});
};
// 누르는 길: 기다리는 길(풀기 · 거절을 쥔다) · 그 자리에서 여는 길 · 곧 끝나는 길.
window.pending=()=>{window.behave=()=>new Promise((ok,no)=>window.runs.push({ok,no}));};
window.opensAtOnce=()=>{window.behave=()=>{window.tutor.setActive(false);return new Promise(()=>{});};};
window.quick=()=>{window.behave=()=>new Promise(ok=>setTimeout(ok,100));};
window.press=()=>{const button=document.querySelector('.home-tutor-action');button.focus();window.pressedAt=performance.now();window.seen=[];button.click();};
window.look=()=>{const button=document.querySelector('.home-tutor-action'),style=getComputedStyle(button),after=getComputedStyle(button,'::after'),before=getComputedStyle(button,'::before');
 return {text:button.textContent,busy:button.getAttribute('aria-busy'),waiting:button.hasAttribute('data-waiting'),disabled:button.disabled,focused:document.activeElement===button,
  transform:style.transform,background:style.backgroundColor,color:style.color,shadow:style.boxShadow,cursor:style.cursor,arrow:after.display,animation:style.animationName,beforeContent:before.content,beforeAnimation:before.animationName,metrics:window.tutor.metrics().waiting};};
window.ready=true;
</script></body></html>`;
let server,browser,base;
before(async()=>{
 server=createServer(async(req,res)=>{try{
  if(req.url==='/fixture'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(fixture);return;}
  const name=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://fixture.invalid').pathname));
  if(!name.startsWith(root+path.sep))throw Error('outside fixture');
  res.setHeader('Content-Type',TYPES[path.extname(name)]||'application/octet-stream');res.end(await readFile(name));
 }catch{res.statusCode=404;res.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base=`http://127.0.0.1:${server.address().port}`;
 browser=await chromium.launch({channel,headless:true});
});
after(async()=>{await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));});
async function pageFor(t){
 const context=await browser.newContext({viewport:{width:390,height:844},locale:'ko-KR'});t.after(()=>context.close());const page=await context.newPage();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));t.after(()=>assert.deepEqual(errors,[],'화면 오류 없음'));
 await page.goto(base+'/fixture');await page.waitForFunction(()=>window.ready);await page.evaluate(()=>window.setup());
 await page.waitForFunction(()=>document.querySelector('.home-tutor-action')?.textContent==='오늘의 학습 시작');
 // 이제부터 화면의 시계는 시험이 돌린다. 진짜 시계로 재면 붐비는 기계에서 0.3초가 2초를 넘기도 한다
 await page.clock.install({time:0});await page.clock.pauseAt(60000);
 return page;
}
const look=page=>page.evaluate(()=>window.look());
// 단추의 전환(.12초)이 끝난 뒤에 잰다. 붐비는 기계에서는 정해 둔 시간보다 늦게 끝난다
const settled=page=>page.evaluate(()=>Promise.allSettled(document.querySelector('.home-tutor-action').getAnimations().filter(move=>move instanceof CSSTransition).map(move=>move.finished)));

test('0.3초 안에 열리지 않으면 단추가 눌린 모양으로 「여는 중이에요」를 보이고, 길이 끝나면 되돌린다 — 도는 표시 없이 초점은 단추에 남는다',async t=>{
 const page=await pageFor(t);const normal=await look(page);
 assert.equal(normal.waiting,false);assert.equal(normal.busy,null);assert.equal(normal.transform,'none');assert.notEqual(normal.arrow,'none','평소에는 화살표가 있다');
 await page.evaluate(()=>{window.pending();window.press();});
 await page.clock.runFor(299);
 assert.equal((await look(page)).text,'오늘의 학습 시작','0.3초 전에는 단추 그대로');
 await page.clock.runFor(1);
 assert.deepEqual(await page.evaluate(()=>window.seen),[300],'누르고 0.3초에 기다림이 선다');
 await settled(page);
 const held=await look(page);
 assert.equal(held.text,'여는 중이에요');assert.equal(held.busy,'true');assert.equal(held.metrics,true);
 assert.equal(held.disabled,false,'막지 않는다 — 초점이 그대로 남는다');assert.equal(held.focused,true);
 assert.match(held.transform,/^matrix\(0\.98, 0, 0, 0\.98/,'눌린 크기');assert.notEqual(held.background,normal.background,'눌린 색');
 assert.equal(held.cursor,'default','고리 커서(progress · wait)를 쓰지 않는다');assert.equal(held.arrow,'none','화살표를 거둔다');
 assert.equal(held.animation,'none');assert.equal(held.beforeAnimation,'none');assert.ok(['none','normal'].includes(held.beforeContent),'도는 점 · 고리를 그리지 않는다');
 await page.evaluate(()=>window.feed());
 assert.equal((await look(page)).text,'여는 중이에요','기록이 새로 와 다시 그려도 기다림은 그대로');
 await page.evaluate(()=>window.runs[0].ok());
 await page.waitForFunction(()=>!document.querySelector('.home-tutor-action').hasAttribute('data-waiting'));
 await settled(page);
 const back=await look(page);
 assert.equal(back.text,'오늘의 학습 시작');assert.equal(back.busy,null);assert.equal(back.metrics,false);assert.equal(back.transform,'none');assert.equal(back.background,normal.background);
 assert.equal(await page.evaluate(()=>window.presses),1);
});

test('그 자리에서 열리거나 0.3초 안에 끝난 길에는 기다림이 서지 않는다',async t=>{
 const page=await pageFor(t);
 await page.evaluate(()=>{window.opensAtOnce();window.press();});
 await page.clock.runFor(700);
 assert.deepEqual(await page.evaluate(()=>window.seen),[],'공부가 열려 홈이 가려지면 서지 않는다');
 await page.evaluate(()=>window.tutor.setActive(true));await page.clock.runFor(400);
 assert.equal((await look(page)).text,'오늘의 학습 시작','홈으로 돌아와도 단추 그대로');
 await page.evaluate(()=>{window.quick();window.press();});
 await page.clock.runFor(700);
 assert.deepEqual(await page.evaluate(()=>window.seen),[],'0.3초 안에 끝난 길');
 assert.equal((await look(page)).text,'오늘의 학습 시작');
});

test('보이는 기다림은 공부가 열리거나(홈이 가려짐) · 계정이 바뀌거나 · 길이 실패하면 되돌린다',async t=>{
 const page=await pageFor(t);
 const shown=async()=>{await page.evaluate(()=>{window.pending();window.press();});await page.clock.runFor(300);assert.deepEqual(await page.evaluate(()=>window.seen),[300]);};
 await shown();
 await page.evaluate(()=>window.tutor.setActive(false));
 assert.equal((await look(page)).waiting,false,'홈이 가려지면 거둔다');
 await page.evaluate(()=>{window.tutor.setActive(true);window.runs.at(-1).ok();});await page.clock.runFor(50);
 assert.equal((await look(page)).text,'오늘의 학습 시작','가려진 뒤 끝난 길은 아무것도 바꾸지 않는다');

 await shown();
 await page.evaluate(()=>window.runs.at(-1).no(Error('열지 못함')));
 await page.waitForFunction(()=>!document.querySelector('.home-tutor-action').hasAttribute('data-waiting'));
 assert.equal((await look(page)).text,'오늘의 학습 시작','실패한 길도 되돌린다');

 // 같은 계정에서 튜터만 바뀌어도(다른 기기에서 고른 튜터를 되살림) 새 카드에 앞 기다림이 남지 않는다. 기록은 그대로라 단추는 바로 그린다.
 await shown();
 await page.evaluate(()=>{window.setTutor('yuzu');window.tutor.refresh();});
 const swapped=await look(page);
 assert.equal(swapped.waiting,false,'튜터가 바뀐 카드');assert.equal(swapped.text,'오늘의 학습 시작');assert.equal(swapped.metrics,false);
 await page.evaluate(()=>window.runs.at(-1).ok());

 await shown();
 await page.evaluate(()=>{window.setOwner('another-owner');window.tutor.refresh();});
 const other=await page.evaluate(()=>({waiting:!!document.querySelector('[data-waiting]'),busy:!!document.querySelector('[aria-busy]'),metrics:window.tutor.metrics().waiting}));
 assert.deepEqual(other,{waiting:false,busy:false,metrics:false},'다른 계정의 카드에는 앞 사람의 기다림이 남지 않는다');
});

// 막힌 단추(B 전 묶음 15 뿌리): 기록을 확인하는 동안(「기록 확인 중」) 단추는 막혀 있다. 눌릴 것처럼 보이지 않게 채움 · 화살표 · 누름 모양을
// 거두고 얇은 테두리 안의 흐린 글만 둔다. 고리 커서(wait · progress)도 쓰지 않는다. 기록이 오면 평소 단추로 돌아온다.
test('막힌 단추(「기록 확인 중」)는 눌릴 것처럼 보이지 않는다 — 채움 · 화살표 · 누름 모양 없이 얇은 테두리의 흐린 글이고 고리 커서도 없다',async t=>{
 const page=await pageFor(t);const normal=await look(page);
 await page.evaluate(()=>window.tutor.update({owner:'wait-owner',status:{phase:'loading'}},{}));
 const held=await look(page);
 assert.equal(held.text,'기록 확인 중');assert.equal(held.disabled,true,'막혀 있다');
 assert.equal(held.background,'rgba(0, 0, 0, 0)','채움이 없다');assert.notEqual(held.color,normal.color,'흐린 글');
 assert.match(held.shadow,/inset/,'얇은 테두리');assert.equal(held.arrow,'none','화살표가 없다');
 assert.equal(held.cursor,'default','고리 커서(wait · progress)를 쓰지 않는다');assert.equal(held.transform,'none','누름 모양이 없다');
 assert.equal(held.animation,'none');assert.equal(held.beforeAnimation,'none');assert.ok(['none','normal'].includes(held.beforeContent),'도는 점 · 고리를 그리지 않는다');
 await page.evaluate(()=>{document.querySelector('.home-tutor-action').click();});
 assert.equal(await page.evaluate(()=>window.presses),0,'막힌 단추는 길을 부르지 않는다');
 await page.evaluate(()=>window.feed());
 const back=await look(page);
 assert.equal(back.text,'오늘의 학습 시작');assert.equal(back.disabled,false);assert.equal(back.background,normal.background);assert.equal(back.color,normal.color);assert.notEqual(back.arrow,'none','평소 단추로 돌아온다');
});
