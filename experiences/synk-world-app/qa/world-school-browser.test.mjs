// 새솔대학교 학교 화면 × WORLD 본체 실제 브라우저 확인(12-04). 계정 모드 로컬 서버(임시 포트 · 임시 데이터 폴더)의 손님으로 세 입구를 연다:
//   ① /world/?school=1(서울행 기록 없음)
//   ② 서울행을 끝낸 손님(stage:'left')이 주소 없이 들어온 판 — 12-08부터 누구나 링크마다 첫 장면이라(seoul-entry.mjs seoulDecision) 오프닝 → 서울행 첫 장면(앞 기록 없이)을
//      지나고, 서울행을 마치면 앞 기록(left)이 그대로라 관문이 ?school=1 없이 학교를 홈으로 연다
//   ③ 엄마 쪽지를 「나중에」로 미룬 손님(?school=1) — 오늘의 하루의 쪽지 단추가 서울행 안의 실제 쪽지(#mom.on)를 연다
// 두 화면 크기(1440×900 · 390×844)에서 학교 틀이 실제 다리(SYNKSchoolHost, dev-host 아님)에 붙는지, 오늘의 하루 → 학생증 → 저녁 캠퍼스 → 자리(학생회관 · 도서관 · 국제처),
// 도서관의 4급 문형 풀이와 「TOPIK 쓰기」(WORLD 시트가 학교 위에 뜨고 닫으면 학교가 다시 읽음), 국제처의 「계정 · 로그아웃」(로그인 시트), 언어 · 꿈 바꾸기,
// 콘솔 · 페이지 오류 0, 같은 출처 HTTP 400+ 0, 가로 넘침 0을 본다. 형제 저장소 SYNK-talk과 Playwright가 없으면 건너뛴다.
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
const night=Date.parse('2026-12-01T12:00:00Z');
const LEFT={version:1,stage:'left',dream:'idol',name:'볼로르',nameEn:'Bolor',call:'언니',from:'몽골',look:'mn_f',best:{s1e01:{n:3,t2:true,tr:false}},scenes:[{id:'s1e01.wrap',at:night,lines:4}],momAnswer:'fix',momAt:night,updatedAt:night};
const CASES=[
 {tag:'force',query:'?school=1',arrival:null,full:true},
 // 서울행을 끝낸 손님: 주소 없이 들어와 오프닝 → 서울행 첫 장면 → 서울행을 마친 뒤 관문이 연 학교를 그대로 본다(linkFirst).
 {tag:'left',query:'',arrival:LEFT,full:false,linkFirst:true},
 // 「나중에」로 미룬 손님: 오늘의 하루의 엄마 쪽지 단추가 서울행 안의 실제 쪽지를 연다(F1). 이 손님은 쪽지까지만 본다.
 {tag:'later',query:'?school=1',arrival:{...LEFT,momAnswer:'later'},full:false,momOnly:true},
];
const VIEWPORTS=[{width:1440,height:900},{width:390,height:844}];

test('학교 화면이 WORLD 본체에 붙어 돈다(?school=1 · 서울행 끝낸 손님 × 1440 · 390)',{timeout:900000,skip:(!talkRoot&&'형제 저장소 SYNK-talk이 없다(SYNK_TALK_ROOT)')||(!playwright&&'Playwright가 없다')},async t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'synk-world-school-'));fs.writeFileSync(path.join(directory,'config.json'),JSON.stringify(config));
 const socket=net.createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));const port=socket.address().port;await new Promise(r=>socket.close(r));
 const server=spawn(process.execPath,[path.join(root,'experiences/synk-world-app/server.mjs')],{cwd:root,stdio:'pipe',env:{...process.env,SYNK_TALK_ROOT:talkRoot,SYNK_WORLD_PORT:String(port),
  SYNK_WORLD_MODE:'account',SYNK_WORLD_BASE_PATH:'/world/',SYNK_WORLD_ACCOUNT_CONFIG:path.join(directory,'config.json'),SYNK_WORLD_DATA_DIR:path.join(directory,'data')}});
 let serverOutput='';server.stderr.on('data',c=>serverOutput+=c);server.stdout.on('data',c=>serverOutput+=c);
 const url=`http://127.0.0.1:${port}`,problems=[];
 let browser;
 t.signal.addEventListener('abort',()=>{server.kill('SIGKILL');},{once:true});
 try{
  await serverReady(url+'/world/health',{signal:t.signal,exited:()=>server.exitCode!==null,output:()=>serverOutput});
  // 학교 폴더의 시험 · 약속 문서는 로컬 서버도 내주지 않는다(공개 빌드와 같은 제외 규칙).
  for(const file of ['HOST.md','school.test.mjs','school.browser.test.mjs','qa/x.json'])assert.equal((await fetch(`${url}/world/school/${file}`)).status,404,`/school/${file}`);
  assert.equal((await fetch(`${url}/world/school/school-app.mjs`)).status,200);
  browser=await playwright.chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true,timeout:30000});
  for(const viewport of VIEWPORTS)for(const c of CASES){
   const tag=`${viewport.width}-${c.tag}`;
   const context=await browser.newContext({viewport,locale:'ko-KR',timezoneId:'Asia/Seoul',reducedMotion:'reduce'});context.setDefaultTimeout(25000);
   await context.route('**/*',route=>new URL(route.request().url()).origin===url?route.continue():route.abort('blockedbyclient'));
   await context.addInitScript(({arrival})=>{
    try{sessionStorage.setItem('synk.brand-opening.v1.seen','1');}catch{}
    if(window.top!==window||localStorage.getItem('qa.seeded'))return;
    localStorage.setItem('synk.world.lang','ko');
    if(arrival)localStorage.setItem('synk.world.arrival.v1:guest',JSON.stringify(arrival));
    localStorage.setItem('qa.seeded','1');
   },{arrival:c.arrival});
   const page=await context.newPage();
   page.on('pageerror',e=>problems.push(`${tag} pageerror: ${e.message}`));
   page.on('console',m=>{if(m.type()==='error')problems.push(`${tag} console: ${m.text()}`);});
   page.on('response',r=>{if(new URL(r.url()).origin===url&&r.status()>=400)problems.push(`${tag} HTTP ${r.status()} ${r.url()}`);});
   if(c.linkFirst){
    // 주소 없이 연 판: 이 탭에서 오프닝을 본 손님(초기 스크립트의 seen)이어도 오프닝이 다시 뜨고, 누르면 학교가 아니라 서울행이 앞 기록 없이 첫 장면부터 뜬다
    await page.goto(url+'/world/'+c.query,{waitUntil:'domcontentloaded'});
    await page.waitForSelector('dialog.synk-opening[open][data-stage="title"]',{timeout:40000});
    assert.equal(await page.evaluate(()=>!!document.querySelector('dialog#school-layer[open]')),false,`${tag}: 오프닝 동안 학교가 열리지 않는다`);
    // 실제 앱처럼 타이틀 아래에 미리 받은 서울행 틀이 준비된 뒤 누른다 — 누름(seoul-entry tap)이 곧바로 첫 장면을 잇는 길
    await page.waitForFunction(()=>[...document.querySelectorAll('#seoul-layer iframe')].some(i=>i.contentWindow?.__seoulFrame),null,{timeout:40000});
    await page.click('dialog.synk-opening .opening-enter');
    await page.waitForFunction(()=>document.querySelector('#seoul-layer')?.matches(':modal'),null,{timeout:40000});
    const seoulFirst=await (async()=>{for(let i=0;i<200;i++){const f=page.frames().find(x=>new URL(x.url(),url).pathname==='/world/seoul-arrival/');if(f)return f;await page.waitForTimeout(50);}throw Error(`${tag}: 서울행 틀이 없다`);})();
    await seoulFirst.waitForFunction(()=>!!window.__seoulQA);
    const first=await seoulFirst.evaluate(()=>({name:window.__seoulQA.state.name,dreamPicked:window.__seoulQA.state.dreamPicked,replay:!!window.__seoulQA.state.replayOf,path:document.querySelector('#s-path').classList.contains('on')}));
    assert.deepEqual(first,{name:null,dreamPicked:false,replay:false,path:false},`${tag}: 서울행은 다시 보기나 내 길이 아니라 앞 기록 없이 첫 장면부터`);
    assert.equal(await page.evaluate(()=>!!document.querySelector('dialog#school-layer[open]')),false,`${tag}: 서울행 동안 학교가 열리지 않는다`);
    // 새 학생증 전 저장(꿈 고르기 · 이름)을 한 뒤 서울행을 마친다(틀이 부르는 부모 통로의 save · leave와 같은 길).
    // 이 판은 새 학생증 전에 끝나 끝낸 손님 사본(left)이 그대로이고, 관문이 ?school=1 없이 학교를 홈으로 연다.
    await page.evaluate(()=>{window.SYNKSeoulHost.save({stage:'dream',dream:'actor',name:'가'});window.SYNKSeoulHost.leave();});
   }else{
    await page.goto(url+'/world/'+c.query,{waitUntil:'domcontentloaded'});
   }
   await page.waitForSelector('dialog#school-layer[open]',{timeout:40000});
   if(c.linkFirst){
    const kept=await page.evaluate(()=>{const g=JSON.parse(localStorage.getItem('synk.world.arrival.v1:guest')||'null');return {stage:g?.stage,name:g?.name,dream:g?.dream};});
    assert.deepEqual(kept,{stage:'left',name:'볼로르',dream:'idol'},`${tag}: 서울행을 다시 지나도 새 학생증 전 저장은 앞 기록에 섞이지 않는다`);
   }
   const frame=await (async()=>{for(let i=0;i<200;i++){const f=page.frames().find(x=>new URL(x.url(),url).pathname==='/world/school/');if(f)return f;await page.waitForTimeout(50);}throw Error(`${tag}: 학교 틀이 없다`);})();
   await frame.waitForSelector('#home.on');
   const linked=await frame.evaluate(()=>({kind:window.parent.SYNKSchoolHost?.kind,frozen:Object.isFrozen(window.parent.SYNKSchoolHost),audio:window.parent.SYNKSchoolHost?.audioBase}));
   assert.equal(linked.kind,'school',`${tag}: dev-host가 아닌 앱 다리`);
   assert.equal(linked.audio,`${url}/world/topik-items/audio/`);
   // 학교 화면이 손님 정보를 다리에서 받았다(서울행을 끝낸 손님은 학생증 이름).
   if(c.arrival)assert.equal(await frame.$eval('#idc strong',e=>e.textContent),'볼로르',`${tag}: 학생증 이름`);
   const overflow=async where=>{
    const a=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),b=await frame.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    assert.ok(a<=0&&b<=0,`${tag} ${where}: 가로 넘침(앱 ${a} · 학교 ${b})`);
   };
   await overflow('오늘의 하루');
   assert.equal(await page.$eval('dialog#school-layer',e=>e.getAttribute('aria-label')),'새솔대학교',`${tag}: 학교 틀의 이름`);
   // 엄마 쪽지에 이미 답한 학생(momAnswer 'fix')에게는 열 쪽지가 없으니 오늘의 하루에 쪽지 단추 자체가 없다.
   if(c.arrival&&c.arrival.momAnswer==='fix')assert.equal(await frame.evaluate(()=>{const b=document.querySelector('#mom');return !!b&&b.offsetParent!==null;}),false,`${tag}: 답한 학생에게 엄마 쪽지 단추가 없다`);
   // 「나중에」로 미룬 학생(momAt 있음 → 서울행은 momSeen): 단추를 누르면 서울행 틀이 열리고 그 안에서 엄마 손글씨 쪽지가 실제로 뜬다.
   if(c.momOnly){
    await frame.waitForSelector('#mom',{state:'visible'});
    await frame.click('#mom');
    await page.waitForSelector('dialog#seoul-layer[open]');
    const seoul=await (async()=>{for(let i=0;i<200;i++){const f=page.frames().find(x=>new URL(x.url(),url).pathname==='/world/seoul-arrival/');if(f)return f;await page.waitForTimeout(50);}throw Error(`${tag}: 서울행 틀이 없다`);})();
    await seoul.waitForSelector('#s-path.on',{timeout:20000});
    await seoul.waitForSelector('#mom.on',{timeout:10000});
    assert.equal(await seoul.$eval('#momCard',e=>e.offsetParent!==null&&e.getBoundingClientRect().height>0),true,`${tag}: 엄마 쪽지 카드가 보인다`);
    assert.equal(await frame.evaluate(()=>document.querySelector('#paper').classList.contains('on')),false,`${tag}: 학교 안 쪽지 안내는 열지 않는다`);
    await context.close();
    continue;
   }
   // 오늘의 하루 → 학생증을 찍고 저녁 캠퍼스로
   await frame.click('#door');
   await frame.waitForFunction(()=>document.querySelector('#campus.on')&&!document.querySelector('#home').classList.contains('on'));
   await overflow('캠퍼스');
   const enter=async (index,name)=>{
    await frame.evaluate(i=>document.querySelectorAll('#crail .ri')[i].click(),index);
    await frame.waitForSelector('#room.on .r-back');
    assert.match(await frame.$eval('#room .r-back b',e=>e.textContent),name,`${tag}: ${name}`);
    await overflow(String(name));
   };
   const leave=async()=>{await frame.click('#room .r-back');await frame.waitForFunction(()=>!document.querySelector('#room').classList.contains('on'));};
   const panelOnTop=()=>page.evaluate(()=>{const p=document.querySelector('#world-panel');if(!p?.open)return false;const r=p.getBoundingClientRect(),el=document.elementFromPoint(r.left+r.width/2,r.top+Math.min(r.height/2,200));return !!el?.closest('#world-panel');});
   // 학교가 기록을 다시 읽는지: 다리는 state()마다 학습 계획(education.metrics)을 읽는다 — 그 수를 센다.
   await page.evaluate(()=>{const ed=window.__synkEducation;if(!ed||ed.__qaWrapped)return;const m=ed.metrics;window.__qaReads=0;ed.metrics=(...a)=>{window.__qaReads++;return m.apply(ed,a);};ed.__qaWrapped=true;});
   const closePanelAndReturn=async what=>{
    const before=await page.evaluate(()=>window.__qaReads||0);
    await page.evaluate(()=>{const b=document.querySelector('#world-panel #panel-close');if(b)b.click();else document.querySelector('#world-panel').close();});
    await page.waitForFunction(()=>!document.querySelector('#world-panel').open);
    await page.waitForFunction(n=>(window.__qaReads||0)>n,before,{timeout:8000}).catch(()=>{throw Error(`${tag}: ${what}을 닫은 뒤 학교가 다시 읽지 않았다`);});
    assert.equal(await page.evaluate(()=>document.querySelector('#school-layer').open),true,`${tag}: 학교 틀이 남아 있다`);
   };
   if(c.full){await enter(0,/학생회관/);await leave();}
   // 도서관: 4급 문형 한 문제(학교 안 종이) → 쓰기(WORLD 시트)
   await enter(1,/도서관/);
   if(c.full){
    await frame.evaluate(()=>document.querySelectorAll('#rrail .ri')[0].click());
    await frame.waitForSelector('#paper.on');
    await frame.waitForSelector('#ppbody .form, #ppbody .q-ask',{timeout:15000});
    if(!await frame.$('#ppbody .q-ask')){await frame.click('#ppbody .form');await frame.waitForSelector('#ppbody .q-ask');}
    await frame.click('#ppbody .q-choices button');
    await frame.waitForFunction(()=>document.querySelector('#ppbody .q-choices')?.dataset.done==='1');
    const answers=await page.evaluate(()=>JSON.parse(localStorage.getItem('synk.world.school.topik4.v1:guest')||'{}').answers?.length||0);
    assert.equal(answers,1,`${tag}: 4급 답이 다리 저장소에 남는다`);
    await overflow('4급 문형');
    // 4급 종이의 뒤로는 문제 → 목록 → 자리 순으로 한 겹씩 닫는다.
    for(let i=0;i<4&&await frame.evaluate(()=>document.querySelector('#paper').classList.contains('on'));i++){await frame.click('#ppback');await page.waitForTimeout(400);}
    assert.equal(await frame.evaluate(()=>document.querySelector('#paper').classList.contains('on')),false,`${tag}: 4급 종이를 닫았다`);
   }
   await frame.evaluate(()=>document.querySelectorAll('#rrail .ri')[3].click());
   await page.waitForFunction(()=>document.querySelector('#world-panel')?.open&&document.querySelector('#world-panel').classList.contains('panel-dialog'));
   await page.waitForTimeout(200);
   assert.equal(await panelOnTop(),true,`${tag}: 쓰기 시트가 학교 틀 위에 뜬다`);
   await overflow('쓰기 시트');
   await closePanelAndReturn('쓰기');
   await leave();
   if(c.full){
    // 국제처 → 언어 · 설정
    await enter(2,/국제처/);
    await frame.evaluate(()=>document.querySelectorAll('#rrail .ri')[0].click());
    await frame.waitForSelector('#paper.on [data-set="account"]');
    // 언어
    for(const lang of ['en','mn','ko']){
     await frame.click(`#ppbody [data-set="lang"][data-v="${lang}"]`);
     await page.waitForFunction(l=>document.documentElement.lang===l,lang);
     assert.equal(await page.evaluate(()=>localStorage.getItem('synk.world.lang')),lang,`${tag}: 앱 언어 ${lang}`);
     assert.equal(await page.$eval('dialog#school-layer',e=>e.getAttribute('aria-label')),{ko:'새솔대학교',en:'Saesol University',mn:'Сэсол их сургууль'}[lang],`${tag}: 학교 틀 이름 ${lang}`);
    }
    // 꿈
    for(const dream of ['actor','idol']){
     await frame.click(`#ppbody [data-set="dream"][data-v="${dream}"]`);
     await page.waitForFunction(d=>JSON.parse(localStorage.getItem('synk.world.school.prefs.v1:guest')||'{}').dream===d,dream);
    }
    await overflow('설정 종이');
    // 계정 · 로그아웃 → 손님은 로그인 시트
    await frame.click('#ppbody [data-set="account"]');
    await page.waitForFunction(()=>document.querySelector('#world-panel')?.open);
    await page.waitForTimeout(200);
    assert.equal(await panelOnTop(),true,`${tag}: 계정 시트가 학교 틀 위에 뜬다`);
    assert.ok(await page.evaluate(()=>!!document.querySelector('#world-panel [data-world="account-login"], #world-panel [data-world="sign-in"], #world-panel [data-world="guest"], #world-panel .ws-me')),`${tag}: 로그인 · 계정 시트`);
    await closePanelAndReturn('계정 시트');
    assert.equal(await frame.evaluate(()=>document.querySelector('#paper').classList.contains('on')),true,`${tag}: 설정 종이로 돌아온다`);
    for(let i=0;i<3&&await frame.evaluate(()=>document.querySelector('#paper').classList.contains('on'));i++){await frame.click('#ppback');await page.waitForTimeout(400);}
    await leave();
    // 게시판 「알림 받기」: 학교 안 종이 대신 WORLD 설정 시트(학습 알림 묶음 — 권한 묻기 · 앱을 닫아도 받기)가 학교 위에 뜬다.
    await enter(3,/게시판/);
    await frame.evaluate(()=>document.querySelectorAll('#rrail .ri')[3].click());
    await page.waitForFunction(()=>document.querySelector('#world-panel')?.open&&document.querySelector('#world-panel [data-reminder-settings]'));
    await page.waitForTimeout(200);
    assert.equal(await panelOnTop(),true,`${tag}: 알림 설정 시트가 학교 틀 위에 뜬다`);
    assert.equal(await frame.evaluate(()=>document.querySelector('#paper').classList.contains('on')),false,`${tag}: 학교 안 알림 종이는 열지 않는다`);
    await closePanelAndReturn('알림 설정');
    await leave();
   }
   await overflow('끝');
   await context.close();
  }
  assert.deepEqual(problems,[],'콘솔 · 페이지 오류와 HTTP 400+가 없다');
 }finally{
  await browser?.close();server.kill();
  fs.rmSync(directory,{recursive:true,force:true});
 }
});

// 공개본 「준비 중 · 2027년 2월」(LEARN_SOON, 유호님 11-24 · 12-04 확정) 시뮬레이션: SYNK_WORLD_LEARN_SOON=1이면 로컬 서버가 data-learn-soon="off"를 넣지 않는다.
// 학교 본체(오늘의 하루 · 캠퍼스 · 도서관 4급 문형)는 열리고, 「생활 다섯 묶음」과 옛 WORLD 게임(주문 폭주)은 학교 틀 위에 준비 중 안내가 뜨고 닫힌다.
// 사라진 계획 토큰(stale)은 아무것도 대신 열지 않는다.
test('공개본 준비 중: 학교 본체는 열고 옛 레슨 · 게임은 학교 위에 준비 중 안내(SYNK_WORLD_LEARN_SOON=1 · 390)',{timeout:600000,skip:(!talkRoot&&'형제 저장소 SYNK-talk이 없다(SYNK_TALK_ROOT)')||(!playwright&&'Playwright가 없다')},async t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'synk-world-school-soon-'));fs.writeFileSync(path.join(directory,'config.json'),JSON.stringify(config));
 const socket=net.createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));const port=socket.address().port;await new Promise(r=>socket.close(r));
 const server=spawn(process.execPath,[path.join(root,'experiences/synk-world-app/server.mjs')],{cwd:root,stdio:'pipe',env:{...process.env,SYNK_TALK_ROOT:talkRoot,SYNK_WORLD_PORT:String(port),SYNK_WORLD_LEARN_SOON:'1',
  SYNK_WORLD_MODE:'account',SYNK_WORLD_BASE_PATH:'/world/',SYNK_WORLD_ACCOUNT_CONFIG:path.join(directory,'config.json'),SYNK_WORLD_DATA_DIR:path.join(directory,'data')}});
 let serverOutput='';server.stderr.on('data',c=>serverOutput+=c);server.stdout.on('data',c=>serverOutput+=c);
 const url=`http://127.0.0.1:${port}`,problems=[];
 let browser;
 t.signal.addEventListener('abort',()=>{server.kill('SIGKILL');},{once:true});
 try{
  await serverReady(url+'/world/health',{signal:t.signal,exited:()=>server.exitCode!==null,output:()=>serverOutput});
  browser=await playwright.chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true,timeout:30000});
  const tag='soon-390';
  const context=await browser.newContext({viewport:{width:390,height:844},locale:'ko-KR',timezoneId:'Asia/Seoul',reducedMotion:'reduce'});context.setDefaultTimeout(25000);
  await context.route('**/*',route=>new URL(route.request().url()).origin===url?route.continue():route.abort('blockedbyclient'));
  await context.addInitScript(()=>{
   try{sessionStorage.setItem('synk.brand-opening.v1.seen','1');}catch{}
   if(window.top!==window||localStorage.getItem('qa.seeded'))return;
   localStorage.setItem('synk.world.lang','ko');localStorage.setItem('qa.seeded','1');
  });
  const page=await context.newPage();
  page.on('pageerror',e=>problems.push(`${tag} pageerror: ${e.message}`));
  page.on('console',m=>{if(m.type()==='error')problems.push(`${tag} console: ${m.text()}`);});
  page.on('response',r=>{if(new URL(r.url()).origin===url&&r.status()>=400)problems.push(`${tag} HTTP ${r.status()} ${r.url()}`);});
  await page.goto(url+'/world/?school=1',{waitUntil:'domcontentloaded'});
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.learnSoon??null),null,`${tag}: 공개본처럼 준비 중 안내가 켜져 있다`);
  await page.waitForSelector('dialog#school-layer[open]',{timeout:40000});
  const frame=await (async()=>{for(let i=0;i<200;i++){const f=page.frames().find(x=>new URL(x.url(),url).pathname==='/world/school/');if(f)return f;await page.waitForTimeout(50);}throw Error(`${tag}: 학교 틀이 없다`);})();
  // 학교 본체: 오늘의 하루 → 캠퍼스
  await frame.waitForSelector('#home.on');
  await frame.click('#door');
  await frame.waitForFunction(()=>document.querySelector('#campus.on')&&!document.querySelector('#home').classList.contains('on'));
  const enter=async name=>{
   const at=await frame.evaluate(n=>[...document.querySelectorAll('#crail .ri')].findIndex(b=>b.querySelector('b')?.textContent.includes(n)),name);
   assert.ok(at>=0,`${tag}: 캠퍼스에 ${name}`);
   await frame.evaluate(i=>document.querySelectorAll('#crail .ri')[i].click(),at);
   await frame.waitForSelector('#room.on .r-back');
   assert.match(await frame.$eval('#room .r-back b',e=>e.textContent),new RegExp(name),`${tag}: ${name}`);
  };
  const leave=async()=>{await frame.click('#room .r-back');await frame.waitForFunction(()=>!document.querySelector('#room').classList.contains('on'));};
  const pick=i=>frame.evaluate(k=>document.querySelectorAll('#rrail .ri')[k].click(),i);
  const soonShown=async what=>{
   await page.waitForSelector('dialog.learn-soon[open]',{timeout:8000}).catch(()=>{throw Error(`${tag}: ${what} — 준비 중 안내가 뜨지 않았다`);});
   const seen=await page.evaluate(()=>{const d=document.querySelector('dialog.learn-soon');const r=d.getBoundingClientRect(),el=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return {text:d.textContent,top:!!el?.closest('dialog.learn-soon'),panel:!!document.querySelector('#world-panel')?.open,hub:!!document.querySelector('#world-panel .life-hub'),school:document.querySelector('#school-layer').open};});
   assert.match(seen.text,/준비 중이에요/,`${tag}: ${what} 제목`);
   assert.match(seen.text,/2027년 2월에 만나요/,`${tag}: ${what} 안내`);
   assert.equal(seen.top,true,`${tag}: ${what} — 안내가 학교 틀 위에 선다`);
   assert.equal(seen.panel,false,`${tag}: ${what} — WORLD 시트를 열지 않는다`);
   assert.equal(seen.hub,false,`${tag}: ${what} — 배우기 판을 열지 않는다`);
   assert.equal(seen.school,true,`${tag}: ${what} — 학교 틀은 그대로`);
   await page.click('dialog.learn-soon [data-learn-soon-close]');
   await page.waitForFunction(()=>!document.querySelector('dialog.learn-soon')?.open);
   assert.equal(await frame.evaluate(()=>document.querySelector('#paper').classList.contains('on')),false,`${tag}: ${what} — 학교 안 종이도 열지 않는다`);
  };
  // 학생회관 「생활 다섯 묶음」: 두 번 눌러도 매번 맨 위에 뜬다.
  await enter('학생회관');
  await pick(2);await soonShown('생활 다섯 묶음');
  await pick(2);await soonShown('생활 다섯 묶음 다시');
  await leave();
  // 동아리 카페 「주문 폭주」(옛 WORLD 게임)
  await enter('동아리 카페');
  await pick(2);await soonShown('주문 폭주');
  await leave();
  // 도서관 「TOPIK 읽기」: 학교 4급 문형 종이는 그대로 열린다.
  await enter('도서관');
  await pick(0);
  await frame.waitForSelector('#paper.on');
  await frame.waitForSelector('#ppbody .form, #ppbody .q-ask',{timeout:15000});
  assert.equal(await page.evaluate(()=>!!document.querySelector('dialog.learn-soon')?.open),false,`${tag}: 4급 문형에는 안내가 뜨지 않는다`);
  for(let i=0;i<4&&await frame.evaluate(()=>document.querySelector('#paper').classList.contains('on'));i++){await frame.click('#ppback');await page.waitForTimeout(300);}
  await leave();
  // 사라진 계획 토큰: stale — 안내 · WORLD 시트 · 학교 종이 모두 열지 않는다.
  const stale=await frame.evaluate(()=>window.parent.SYNKSchoolHost.open({kind:'plan',token:'qa-gone-token',selected:{id:'qa-gone-token',route:'lesson'}}));
  assert.deepEqual(stale,{unavailable:true,stale:true},`${tag}: 사라진 토큰`);
  await page.waitForTimeout(500);
  const after=await page.evaluate(()=>({soon:!!document.querySelector('dialog.learn-soon')?.open,panel:!!document.querySelector('#world-panel')?.open,school:document.querySelector('#school-layer').open}));
  assert.deepEqual(after,{soon:false,panel:false,school:true},`${tag}: 사라진 토큰은 아무것도 대신 열지 않는다`);
  assert.equal(await frame.evaluate(()=>document.querySelector('#paper').classList.contains('on')||document.querySelector('#room').classList.contains('on')),false,`${tag}: 학교 안에서도 대신 열지 않는다`);
  await context.close();
  assert.deepEqual(problems,[],'콘솔 · 페이지 오류와 HTTP 400+가 없다');
 }finally{
  await browser?.close();server.kill();
  fs.rmSync(directory,{recursive:true,force:true});
 }
});
