// 첫 화면을 여는 동안 파일 하나를 놓친 판을 실제 브라우저로 연다(world-bootstrap.js 지킴이 · app-shell.mjs · 학교 틀 한 번 더).
// 계정 모드 로컬 서버(임시 포트)의 손님이 ?school=1로 들어오고, 고른 파일만 503을 받는다. 한 번 놓치면 스스로 학교까지 가고,
// 계속 놓치면 안내와 단추가 보이며 누르면 다시 연다. 느린 파일은 실패로 보지 않는다. 형제 저장소 SYNK-talk과 Playwright가 없으면 건너뛴다.
// 학습 엔진(/atlas/)은 따로 공개하는 묶음이라 로컬 서버에 없을 수 있어 그 오류는 세지 않는다.
// SYNK_REOPEN_PUBLIC=<공개 빌드 폴더>를 주면 같은 판을 공개 빌드로 본다. SYNK_REOPEN_SHOTS=<폴더>면 안내 화면을 찍어 둔다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {serverReady} from './server-ready.mjs';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const require=createRequire(import.meta.url);let playwright;try{playwright=require('playwright');if(!playwright.chromium)throw Error('no chromium');}catch{playwright=null;}
const talkRoot=[process.env.SYNK_TALK_ROOT,path.resolve(root,'../SYNK-talk'),path.resolve(root.split(/[\\/]\.claude[\\/]worktrees[\\/]/)[0],'../SYNK-talk')]
 .filter(Boolean).map(p=>path.resolve(p)).find(p=>fs.existsSync(path.join(p,'lib/world-v1-server.js')));
const config={version:1,supabaseUrl:'https://identity.example.test',supabasePublishableKey:'sb_publishable_browser_fixture',accountApiUrl:'https://identity.example.test',portalUrl:'https://identity.example.test/',
 clients:{world:{clientId:'world-browser',redirectUri:'https://world.example.test/world/'}}};
const built=process.env.SYNK_REOPEN_PUBLIC||'',shots=process.env.SYNK_REOPEN_SHOTS||'';
const TYPE={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',mjs:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',json:'application/json; charset=utf-8',svg:'image/svg+xml',webp:'image/webp',png:'image/png',jpg:'image/jpeg',woff2:'font/woff2',mp3:'audio/mpeg',mp4:'video/mp4',glb:'model/gltf-binary',wasm:'application/wasm'};
const SHELL=/\/app-shell\.mjs$/;
// loads: 첫 쪽을 연 횟수, asked: 그 파일을 부른 횟수
const CASES=[
 {name:'정상',loads:1},
 {name:'정상 컴퓨터',loads:1,width:1440},
 {name:'껍데기 모듈',hit:SHELL,loads:2,asked:2},
 {name:'독립 쪽의 껍데기 모듈',page:'mobile.html',hit:SHELL,loads:2,asked:2},
 {name:'껍데기가 부르는 모듈',hit:/\/world\/seoul-entry\.mjs$/,loads:2,asked:2},
 {name:'첫 화면 모듈',hit:/\/brand-opening\/home\.mjs$/,loads:2,asked:2},
 {name:'첫 화면이 부르는 모듈',hit:/\/brand-opening\/world-motion\.mjs$/,loads:2},
 {name:'설정 스크립트',hit:/\/world-bootstrap\.js$/,loads:1,asked:1},
 {name:'학교 모듈',hit:/\/school\/school-app\.mjs$/,loads:1,asked:2},
 {name:'학교가 부르는 모듈',hit:/\/school\/keep4-view\.mjs$/,loads:1,asked:2},
 {name:'학교 쪽',hit:/\/world\/school\/$/,loads:1,asked:2},
 {name:'15초 넘게 느린 학교 모듈',hit:/\/school\/school-app\.mjs$/,slow:20000,loads:1,asked:1,note:'학교를 불러오고 있어요'},
 {name:'느린 학교 모듈 영어 컴퓨터',hit:/\/school\/school-app\.mjs$/,slow:9000,loads:1,asked:1,lang:'en',width:1440,note:'Loading your school…'},
 {name:'느린 학교 모듈 몽골어',hit:/\/school\/school-app\.mjs$/,slow:9000,loads:1,asked:1,lang:'mn',width:320,note:'Сургуулийг ачаалж байна…'},
 {name:'시작하다 깨진 학교',broken:true,loads:1},
 {name:'느린 껍데기',hit:SHELL,slow:9000,loads:1,asked:1},
 {name:'계속 놓침 한국어',hit:SHELL,always:true,lang:'ko',loads:2},
 {name:'계속 놓침 영어 컴퓨터',hit:SHELL,always:true,lang:'en',loads:2,width:1440},
 {name:'계속 놓침 몽골어',hit:/\/brand-opening\/home\.mjs$/,always:true,lang:'mn',loads:2},
];

test('첫 화면 파일 하나를 놓쳐도 다시 열리고, 계속 놓치면 단추가 보인다',{timeout:300000,skip:(!talkRoot&&'형제 저장소 SYNK-talk이 없다(SYNK_TALK_ROOT)')||(!playwright&&'Playwright가 없다')},async t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'synk-world-reopen-'));fs.writeFileSync(path.join(directory,'config.json'),JSON.stringify(config));
 const socket=net.createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));const port=socket.address().port;await new Promise(r=>socket.close(r));
 const server=spawn(process.execPath,[path.join(root,'experiences/synk-world-app/server.mjs')],{cwd:root,stdio:'pipe',env:{...process.env,SYNK_TALK_ROOT:talkRoot,SYNK_WORLD_PORT:String(port),
  SYNK_WORLD_MODE:'account',SYNK_WORLD_BASE_PATH:'/world/',SYNK_WORLD_ACCOUNT_CONFIG:path.join(directory,'config.json'),SYNK_WORLD_DATA_DIR:path.join(directory,'data')}});
 let output='';server.stderr.on('data',c=>output+=c);server.stdout.on('data',c=>output+=c);
 t.signal.addEventListener('abort',()=>{server.kill('SIGKILL');},{once:true});
 const url=`http://127.0.0.1:${port}`;let browser;
 const run=async c=>{
  const context=await browser.newContext({viewport:{width:c.width||390,height:c.width?900:844},locale:'ko-KR',timezoneId:'Asia/Seoul',reducedMotion:'reduce'});
  try{
   let loads=0,asked=0,healed=false,requests=0;const problems=[];
   await context.route('**/*',async route=>{
    const at=new URL(route.request().url());if(at.origin!==url)return route.abort('blockedbyclient');
    requests++;if(at.pathname==='/world/'+(c.page||'')&&route.request().isNavigationRequest())loads++;
    if(c.hit?.test(at.pathname)){asked++;
     if(c.slow)await new Promise(r=>setTimeout(r,c.slow));
     else if(!healed&&(c.always||asked===1))return route.fulfill({status:503,contentType:'text/html',body:'busy'});}
    if(built&&at.pathname.startsWith('/world/')){
     let rel=decodeURIComponent(at.pathname.slice(7));if(!rel||rel.endsWith('/'))rel+='index.html';
     const file=path.join(built,rel);
     if(fs.existsSync(file))return route.fulfill({status:200,contentType:TYPE[file.split('.').pop()]||'application/octet-stream',body:fs.readFileSync(file)});
    }
    return route.continue().catch(()=>{});
   });
   await context.addInitScript(lang=>{try{sessionStorage.setItem('synk.brand-opening.v1.seen','1');localStorage.setItem('synk.world.lang',lang);}catch{}},c.lang||'ko');
   // 학교 틀이 화면을 짓는 도중(Esc 단추를 잇는 줄)에 깨뜨리고, 기다림 안내가 한 번이라도 떴는지 적어 둔다.
   if(c.broken)await context.addInitScript(()=>{
    if(location.pathname.endsWith('/school/')){const add=window.addEventListener;window.addEventListener=function(type,...rest){if(type==='keydown'){parent.brokenAt=parent.performance.now();throw Error('시험으로 깨뜨림');}return add.call(this,type,...rest);};return;}
    if(window.parent!==window)return;
    new MutationObserver(()=>{const layer=document.querySelector('#school-layer');if(layer?.querySelector(':scope>p')?.textContent)window.noteSeen=true;if(!layer&&window.brokenAt&&!window.leftAt)window.leftAt=performance.now();}).observe(document,{childList:true,subtree:true,characterData:true});
   });
   const page=await context.newPage();page.on('pageerror',e=>problems.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/ERR_BLOCKED_BY_CLIENT/.test(m.text())&&!(built?/^(?!.*\/world\/)/:/\/atlas\//).test(m.location().url))problems.push(m.text()+' '+m.location().url);});
   const school=()=>page.waitForFunction(()=>{const d=document.querySelector('#school-layer iframe')?.contentDocument;return !!d?.querySelector('#home.on')&&!d.documentElement.classList.contains('pre');},null,{timeout:90000}).catch(async error=>{throw Error(`${error.message.split('\n')[0]} · 첫 쪽 ${loads}번 · ${JSON.stringify(await page.evaluate(()=>({학교틀:!!document.querySelector('#school-layer'),글:document.body.innerText.replace(/\s+/g,' ').slice(0,120)})))}`);});
   const wide=()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   await page.goto(url+'/world/'+(c.page||'')+'?school=1',{waitUntil:'commit'});
   if(c.broken){
    await page.waitForFunction(()=>window.leftAt,null,{timeout:60000});await page.waitForTimeout(3500);
    const end=await page.evaluate(()=>({took:window.leftAt-window.brokenAt,note:!!window.noteSeen,school:!!document.querySelector('#school-layer'),text:document.body.innerText.trim().length}));
    assert.ok(end.took<2000,`${c.name}: 깨진 뒤 ${Math.round(end.took)}ms 만에 물러난다`);assert.equal(end.school,false,c.name);assert.ok(end.text>0,`${c.name}: 다음 화면이 보인다`);assert.equal(loads,c.loads);
    assert.deepEqual(problems.filter(p=>!p.includes('시험으로 깨뜨림')),[],`${c.name}: 일부러 낸 것 말고 다른 오류가 없다`);
    assert.ok(await wide()<=0,`${c.name}: 가로 넘침`);t.diagnostic(`${c.name}: ${Math.round(end.took)}ms · 안내 ${end.note?'뜸':'안 뜸'}`);
    if(shots){fs.mkdirSync(shots,{recursive:true});await page.screenshot({path:path.join(shots,'깨진학교.png')});}
    return;
   }
   if(c.always){
    const button=page.locator('.home-entry-status button');await button.waitFor({timeout:60000});await page.waitForTimeout(2500);
    assert.equal(loads,c.loads,`${c.name}: 고리에 빠지지 않는다`);
    const look=await button.evaluate(b=>{const s=getComputedStyle(b),r=b.getBoundingClientRect(),top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {radius:s.borderRadius,shadow:s.boxShadow,line:s.textDecorationLine,color:s.backgroundColor,high:r.height,seen:top===b};});
    assert.deepEqual({...look,high:look.high>=44},{radius:'8px',shadow:'none',line:'none',color:'rgb(255, 255, 255)',high:true,seen:true},c.name);
    assert.ok(await wide()<=0,`${c.name}: 가로 넘침`);
    if(shots){fs.mkdirSync(shots,{recursive:true});await page.screenshot({path:path.join(shots,`안내-${c.lang}-${c.width||390}.png`)});}
    healed=true;await button.click();await school();assert.equal(loads,c.loads+1,`${c.name}: 누르면 다시 연다`);
   }else{
    if(c.note){
     const note=page.locator('#school-layer>p[role=status]',{hasText:c.note});await note.waitFor({timeout:40000});
     const look=await note.evaluate(n=>{const range=document.createRange();range.selectNodeContents(n);const r=range.getBoundingClientRect(),at=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {seen:at===n,inside:r.left>=16&&r.right<=innerWidth-16,middle:Math.abs(r.y+r.height/2-innerHeight/2)<4,size:getComputedStyle(n).fontSize};});
     assert.deepEqual(look,{seen:true,inside:true,middle:true,size:'16px'},c.name);
     if(shots){fs.mkdirSync(shots,{recursive:true});await page.screenshot({path:path.join(shots,`기다림-${c.lang||'ko'}-${c.width||390}.png`)});}
    }
    await school();assert.equal(await page.locator('#school-layer>p').count(),0,`${c.name}: 학교가 서면 안내를 치운다`);assert.equal(loads,c.loads,`${c.name}: 연 횟수`);if(c.asked)assert.equal(asked,c.asked,`${c.name}: 부른 횟수`);
    assert.ok(await wide()<=0,`${c.name}: 가로 넘침`);
    if(!c.hit){assert.deepEqual(problems,[],c.name);if(shots){fs.mkdirSync(shots,{recursive:true});await page.screenshot({path:path.join(shots,`정상-${c.width||390}.png`)});}}
   }
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('synk.world.reopened.v1')),null,`${c.name}: 다 열리면 표시를 지운다`);
   t.diagnostic(`${c.name}: 첫 쪽 ${loads}번 · 그 파일 ${asked}번 · 요청 ${requests}개`);
  }finally{await context.close();}
 };
 try{
  await serverReady(url+'/world/health',{signal:t.signal,exited:()=>server.exitCode!==null,output:()=>output});
  browser=await playwright.chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true,timeout:30000});
  const queue=[...CASES],failures=[];
  await Promise.all(Array.from({length:4},async()=>{for(let c;(c=queue.shift());)try{await run(c);}catch(error){failures.push(`${c.name}: ${error.message}`);}}));
  assert.deepEqual(failures,[]);
 }finally{
  await browser?.close().catch(()=>{});server.kill();
  fs.rmSync(directory,{recursive:true,force:true,maxRetries:5,retryDelay:200});
 }
});
