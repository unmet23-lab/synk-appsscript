import {withBrowserTemp} from '../../../tests/lib/시험임시폴더.cjs';
// 앱 안 실전 모의 실제 브라우저 확인(12-18, 장 261217-LIFE-level-in-app-full-mock).
// 리허설 WORLD(합성 계정 player-a)에서 학교 화면이 여는 시트가 같은 출처 틀로 웹 시험장의 앱 안 입구(/korean/topik-mock/embed.html?embed=level, experiences/topik-mock/dist)를
// 띄운다. 320 · 390 · 1440과 세 말의 아홉 기기가 차례로 새 회를 끝까지 풀면 회마다 결과가 계정 놀이 기록 synk.level.full-mock.v1(응답의 extraRecords)에
// 한 줄씩 쌓이고, 익명 셈은 시작과 끝이 회마다 한 번씩만 나간다. 첫 회의 결과에서 「다음」을 누르면 시트가 닫히고 학교 화면이 4급 문제를 연다.
// 마지막에 새 기기가 같은 계정으로 들어와 지난 결과를 결과 보기로 열고, 이것은 세지도 사본을 적지도 않는다.
// 화면마다 시트 머리(넘침 · 잘림 · 화면 밖 · 가림 · 44px 단추)와 틀 안(시험장 화면확인.cjs의 probe)을 재고, 콘솔 오류 · 같은 출처 400 이상 · 바깥 주소 부름도 0이어야 한다.
// 「내 4급」 판의 실전 모의 줄은 school-front/school.browser.test.mjs가 같은 세 폭과 세 말로 잰다.
// 형제 저장소 SYNK-talk의 놀이 실행기가 이 열쇠를 받지 않거나(SYNK_TALK_ROOT로 가리킨다), Playwright가 없으면 건너뛴다. 시험장 빌드(dist)는 git에 없어서
// PC에서는 시작할 때 지금 원천으로 다시 짓고(build.mjs는 잠금과 한 번에 바꾸기라 함께 도는 시험이 반쯤 지은 폴더를 보지 않는다), CI(CI=1, 워크트리의 관련 시험 포함)에서는 짓지 않고 없으면 건너뛴다.
// SYNK_SHOTS=<폴더>면 검수묶음.mjs 준비 --캡처가 읽는 꼴(<폴더>/후/<폭>/<말>-<장면>.png · .txt)로 화면을 남긴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {spawn,spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {serverReady} from './server-ready.mjs';
import {pageReady} from './page-ready.mjs';
import {fullMockText,FULL_MOCK_EXAM_URL} from '../world-full-mock.mjs';
import { weakestArea } from '../../topik-mock/src/embed.mjs';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const require=createRequire(import.meta.url);
const {probe}=require('../../topik-mock/tools/화면확인.cjs');
let playwright=null;for(const name of [process.env.SYNK_PLAYWRIGHT,'playwright'].filter(Boolean)){try{playwright=require(name);break;}catch{/* 다음 자리 */}}
const KEY='synk.level.full-mock.v1';
const talkRoot=[process.env.SYNK_TALK_ROOT,path.resolve(root,'../SYNK-talk'),path.resolve(root.split(/[\\/]\.claude[\\/]worktrees[\\/]/)[0],'../SYNK-talk')]
 .filter(Boolean).map(p=>path.resolve(p)).find(p=>fs.existsSync(path.join(p,'lib/world-v1-server.js')));
const runtime=talkRoot&&path.join(talkRoot,'supabase/functions/_shared/synk-play-runtime.js');
const takesKey=!!runtime&&fs.existsSync(runtime)&&fs.readFileSync(runtime,'utf8').includes(`"${KEY}"`);
const why=(!playwright&&'Playwright가 없다')||(!talkRoot&&'형제 저장소 SYNK-talk이 없다(SYNK_TALK_ROOT)')||(!takesKey&&`SYNK-talk 놀이 실행기가 ${KEY}를 받지 않는다(SYNK_TALK_ROOT)`);
if(!why&&!process.env.CI){
 const built=spawnSync(process.execPath,[path.join(root,'experiences/topik-mock/build.mjs')],{cwd:root,encoding:'utf8',timeout:600000});
 if(built.status!==0)throw Error(`시험장 빌드가 멈췄다: ${String(built.error?.message||built.stderr||built.stdout||'').slice(-1200)}`);
}
const examDist=path.join(root,'experiences/topik-mock/dist');
const embedBuilt=['embed.mjs','embed.html','vendor/level-full-mock.mjs'].every(f=>fs.existsSync(path.join(examDist,f)));
const shots=process.env.SYNK_SHOTS?path.resolve(process.env.SYNK_SHOTS):null;
const skip=why||(!embedBuilt&&'시험장 빌드(experiences/topik-mock/dist)에 앱 안 모드가 없다: node experiences/topik-mock/build.mjs');
// 소리 장치가 없거나 바쁜 PC에서 브라우저가 스스로 남기는 글이다. 화면의 잘못이 아니다.
const DEVICE=/AudioContext encountered an error from the audio device|play\(\) request was interrupted/;
// 공개 방문 셈 자산(visit-count.js)은 공개 사이트에만 있다. 시험에서는 같은 꼴의 가짜를 주고 보낸 행동만 모은다.
const VISIT_FAKE="export const FORM={action:'/qa-visit',record:'r'};export const counting=()=>true;export const pageOf=()=>'/world/';";
// 시험장 화면 흐름(화면흐름.cjs)과 같이 띠 · 아래 막대 · 답안지 판 · 확인 창 · 방송 표시가 덮는 것은 설계대로라 가림에서 뺀다.
const IGNORE_COVER='.strip, .bar, .sheet-wrap, .scrim, .onair';
const MATRIX=[320,390,1440].flatMap(width=>['ko','en','mn'].map(lang=>({width,height:width===1440?900:width===320?700:844,lang})));

async function launch(){
 for(const how of [process.env.SYNK_CHROMIUM?{executablePath:process.env.SYNK_CHROMIUM}:null,{},{channel:'chrome'},{channel:'msedge'}]){
  if(!how)continue;try{return await withBrowserTemp(env => playwright.chromium.launch({env, headless:true,timeout:30000,args:['--autoplay-policy=no-user-gesture-required'],...how}));}catch{/* 다음 브라우저 */}
 }
 throw Error('띄울 브라우저가 없다');
}

// 입장: 합성 계정 player-a로 로그인 → 학교가 열림(언어 고르기 · 한글 질문 · 튜터 고르기가 뜨면 지난다, world-speaking-browser.test.mjs와 같은 단계).
// 이 입장 길(opening=off&school=1)은 언어 고르기를 건너뛴다. 화면 말은 주소의 lang(저장하지 않는 미리 보기)으로 정한다. 어느 기기도 말을 저장하지 않아 계정에 화면 말이 없으므로 로그인 뒤에도 주소의 말이 그대로다.
async function enter(page,url,{lang,signal}){
 await pageReady(page,`${url}/mobile.html?opening=off&school=1&lang=${lang}`,{signal});
 await page.waitForFunction(()=>window.__synkWorld?.client);
 const leave=(name,selector)=>page.waitForFunction(s=>![...document.querySelectorAll(s)].some(n=>n.getClientRects().length>0),selector,{timeout:60000})
  .catch(e=>{throw Error(`입장 「${name}」 창이 물러나지 않았다: ${e.message.split('\n')[0]}`);});
 for(let i=0;i<200;i++){
  const state=await page.evaluate(()=>{const vis=s=>[...document.querySelectorAll(s)].some(n=>n.getClientRects().length>0);
   return vis('[data-lang-picker]')?'lang':vis('dialog[open] [data-world="device-records"][data-choice="keep"]')?'records':vis('dialog[open] [data-first-hangul="reads"]')?'hangul':vis('dialog[open] .tutor-option')?'tutor':vis('[data-world="guest"]')?'welcome'
    :window.__synkWorld.client.snapshot&&document.querySelector('dialog#school-layer[open]')?'ready':!window.__synkWorld.client.snapshot&&document.querySelector('.world-shell')?.dataset.entry==='ready'?'guest':'wait';});
  if(state==='ready')return;
  if(state==='lang'){await page.locator(`[data-lang-choice="${lang}"]`).click();await page.locator('[data-lang-confirm]').click();await leave(state,'[data-lang-picker]');}
  else if(state==='hangul'){await page.locator('dialog[open] [data-first-hangul="reads"]').click();await leave(state,'dialog[open] [data-first-hangul]');}
  else if(state==='records'){await page.locator('dialog[open] [data-world="device-records"][data-choice="keep"]').click();await leave(state,'dialog[open] [data-world="device-records"]');}
  else if(state==='tutor'){await page.locator('dialog[open] .tutor-option[data-tutor-id="mongle"]').click();await page.locator('.tutor-primary').click();await page.locator('.tutor-primary[data-tutor-action="finish"]').click();await leave(state,'dialog[open] :is(.tutor-option,[data-tutor-action])');}
  else if(state==='welcome'||state==='guest'){await page.evaluate(()=>{document.querySelector('#qa-login')?.remove();document.body.insertAdjacentHTML('beforeend','<button data-world="login-a" id="qa-login" hidden></button>');document.getElementById('qa-login').click();});await page.waitForFunction(()=>window.__synkWorld.client.snapshot!==null,null,{timeout:60000});}
  await page.waitForTimeout(250);
 }
 throw Error('입장 단계가 끝나지 않았다');
}

const frameAt=async(page,pathname,what)=>{
 for(let i=0;i<600;i++){const f=page.frames().find(x=>{try{return new URL(x.url()).pathname===pathname;}catch{return false;}});if(f)return f;await page.waitForTimeout(50);}
 throw Error(`${what} 틀이 없다`);
};
const schoolFrame=async page=>{const f=await frameAt(page,'/school/','학교');await f.waitForSelector('#home.on',{timeout:40000});return f;};
const examFrame=async page=>{await page.waitForSelector('dialog.fm-sheet[open] iframe.fm-frame',{timeout:30000});return frameAt(page,new URL(FULL_MOCK_EXAM_URL,'http://x').pathname,'시험장');};
const hostState=page=>page.evaluate(async()=>(await window.SYNKSchoolHost.state()).fullMock);
const until=async(page,what,ok,ms=30000)=>{
 const end=Date.now()+ms;let last;
 for(;;){last=await hostState(page);if(ok(last))return last;if(Date.now()>end)throw Error(`${what}: ${JSON.stringify(last)}`);await page.waitForTimeout(150);}
};
// 계정 놀이 기록에서 이 열쇠의 값(응답의 extraRecords)을 읽는다.
const accountRecord=page=>page.evaluate(async key=>{const c=window.__synkWorld.client;const reply=await c.request('full-mock-record',{},c.generation);
 return {keys:reply.recordKeys,inState:Object.hasOwn(reply.state?.records||{},key),text:reply.extraRecords?.[key]??null};},KEY);
// 이 기기의 사본(틀이 적고 부모는 읽기만 한다).
const deviceCopy=page=>page.evaluate(key=>{const id=window.__synkWorld.client.snapshot.accountId;const text=localStorage.getItem(`${key}:${encodeURIComponent(id)}:run`);return text?JSON.parse(text):null;},KEY);
// 시트 머리: 넘침 · 잘림 · 화면 밖 · 가림, 44px보다 작은 단추(다시 올리기 글 단추는 뺀다).
const sheetLook=page=>page.evaluate(()=>{
 const sheet=document.querySelector('dialog.fm-sheet[open]'),bad=[];if(!sheet)return ['시트가 없다'];
 const view=document.documentElement.clientWidth,name=el=>String(el.className?.baseVal??el.className)||el.tagName;
 if(document.documentElement.scrollWidth>view)bad.push(`가로 넘침 ${document.documentElement.scrollWidth-view}px`);
 for(const el of sheet.querySelectorAll('.fm-bar *')){
  if(el.closest('svg')||!el.getClientRects().length)continue;const r=el.getBoundingClientRect();
  if(r.left<-.5||r.right>view+.5)bad.push(`화면 밖 ${name(el)}`);
  if(el.scrollWidth>el.clientWidth+1)bad.push(`잘림 ${name(el)}`);
 }
 for(const el of sheet.querySelectorAll('button')){
  if(!el.getClientRects().length)continue;const r=el.getBoundingClientRect(),at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
  if(!at||!(el===at||el.contains(at)))bad.push(`가려짐 ${name(el)}`);
  if(r.height<44&&!el.matches('.fm-retry'))bad.push(`작은 단추 ${name(el)} ${Math.round(r.height)}px`);
 }
 return bad;
});
// 한 화면을 잰다: 시트 머리와 틀 안(시험장 검사기). SYNK_SHOTS면 검수 캡처 꼴로 남긴다.
async function look(page,exam,{width,lang,scene,problems}){
 await page.mouse.move(2,2);await page.waitForTimeout(200);
 // 시트 제목과 틀 안 문서가 그 기기의 말이다(틀은 init의 lang으로 말을 정한다).
 const said={title:await page.evaluate(()=>document.querySelector('dialog.fm-sheet[open] .fm-title')?.textContent.trim()),frame:await exam.evaluate(()=>document.documentElement.lang)};
 if(said.title!==fullMockText('title',lang)||said.frame!==lang)problems.push(`${width} ${lang} ${scene}: 말이 다르다 ${JSON.stringify(said)}`);
 const sheet=await sheetLook(page),inside=await exam.evaluate(probe,{ignoreCover:IGNORE_COVER});
 const found=[...sheet.map(p=>`머리 ${p}`),...(inside.overflow?[`틀 가로 넘침 ${inside.overflow}px`]:[]),...inside.clipped.map(c=>`틀 글 잘림 ${c}`),
  ...inside.offscreen.slice(0,8).map(c=>`틀 화면 밖 ${c}`),...inside.covered.map(c=>`틀 가림 ${c}`)];
 for(const p of found)problems.push(`${width} ${lang} ${scene}: ${p}`);
 if(!shots)return;
 const dir=path.join(shots,'후',String(width));fs.mkdirSync(dir,{recursive:true});
 const file=path.join(dir,`${lang}-${scene}`);
 await page.screenshot({path:`${file}.png`});
 const text=[await page.evaluate(()=>document.querySelector('dialog.fm-sheet[open] .fm-bar')?.innerText||''),await exam.evaluate(()=>document.body.innerText)].join('\n\n');
 fs.writeFileSync(`${file}.txt`,text);
}

// 남은 시간(초). 시계 글은 「분:초」나 「시:분:초」다.
const clockLeft=async exam=>{const parts=(await exam.locator('[data-clock]').first().textContent()).trim().split(':').map(Number);return parts.reduce((sum,n)=>sum*60+n,0);};
// 한 회를 끝까지: 안내 → 듣기 준비 → 듣기(한 문항 고르고 내기) → 쓰기(51번 한 칸 쓰고 내기) → 쉬는 시간 → 읽기(한 문항 고르고 내기) → 결과.
// at.reopen(exam, n0)이 있으면 듣기에서 답을 고른 뒤 부르고, 돌려준 새 틀로 잇는다(시트를 닫았다 다시 연 경우).
async function playRun(page,first,at){
 let exam=first;
 const click=async selector=>{await exam.locator(selector).first().click();};
 const submit=async()=>{await click('[data-key="submit"]');await exam.waitForSelector('.dialog');await click('.dialog .go.small');await exam.waitForSelector('[data-key="closed-go"]');};
 await exam.waitForSelector('[data-key="guide-go"], [data-key="ready-go"]',{timeout:60000});
 if(await exam.locator('[data-key="guide-go"]').count()){await look(page,exam,{...at,scene:'guide'});await click('[data-key="guide-go"]');}
 await exam.waitForSelector('[data-key="ready-go"]:not([disabled])',{timeout:60000});await look(page,exam,{...at,scene:'ready-listening'});await click('[data-key="ready-go"]');
 await exam.waitForSelector('.q[data-item]');
 const n0=Number(await exam.locator('.q[data-item]').first().getAttribute('data-item'));
 await click(`[data-key="choice-${n0}-1"]`);
 await look(page,exam,{...at,scene:'listening'});
 if(at.reopen)exam=await at.reopen(exam,n0);
 await submit();
 await click('[data-key="closed-go"]');
 await exam.waitForSelector('[data-key="ready-go"]:not([disabled])');await click('[data-key="ready-go"]');
 await exam.waitForSelector('.wdesk');
 await exam.locator('[data-key="w-51-a"]').fill('시간을 바꿀 수 있을까요');
 await look(page,exam,{...at,scene:'writing'});
 await submit();
 await click('[data-key="closed-go"]');
 await exam.waitForSelector('[data-key="break-go"]');await look(page,exam,{...at,scene:'break'});await click('[data-key="break-go"]');
 await exam.waitForSelector('[data-key="ready-go"]:not([disabled])');await click('[data-key="ready-go"]');
 await exam.waitForSelector('.q[data-item]');
 const r0=Number(await exam.locator('.q[data-item]').first().getAttribute('data-item'));
 await click(`[data-key="choice-${r0}-2"]`);
 await look(page,exam,{...at,scene:'reading'});
 await submit();
 await click('[data-key="closed-go"]');
 await exam.waitForSelector('.result',{timeout:30000});
 await look(page,exam,{...at,scene:'result'});
 return exam;
}
// 같은 기기에서 시트를 닫았다 다시 연다: 닫을 때 시계를 멈추고 이 기기에 저장하고(「내 4급」에 이어 풀기가 선다), 다시 열면 고른 답과 남은 시간이 그대로다.
const reopenOn=page=>async(exam,n0)=>{
 const left=await clockLeft(exam),closedAt=Date.now();
 await page.locator('dialog.fm-sheet[open] .fm-back').click();
 await page.waitForFunction(()=>!document.querySelector('dialog.fm-sheet'),null,{timeout:15000});
 const mid=await until(page,'닫은 회가 이 기기의 이어 풀기로 남는다',s=>!!s?.device?.run);
 assert.deepEqual(mid.device.closed,[],'아직 낸 영역이 없다');
 // 「내 4급」의 남은 시간은 아직 내지 않은 영역의 남은 시간 합이다(level-full-mock.mjs readRunCopy): 듣기에 남은 시간 + 쓰기 50분 + 읽기 70분(TOPIK II).
 assert.ok(Math.abs(mid.device.remainingMs-(left*1000+120*60000))<=3000,`남은 시간 ${mid.device.remainingMs}ms, 닫을 때 듣기 ${left}초`);
 // 6초를 밖에 있는다: 닫힌 동안 시계가 흐르면 6초 넘게 줄어 아래 3초 잣대에 걸린다.
 await page.waitForTimeout(6000);
 assert.deepEqual(await page.evaluate(()=>window.SYNKSchoolHost.open({kind:'fullMock',from:'resume',canNew:true})),{ok:true});
 const again=await examFrame(page);
 await again.waitForSelector(`[data-key="choice-${n0}-1"][aria-pressed="true"]`,{timeout:60000});
 const now=await clockLeft(again),away=(Date.now()-closedAt)/1000;
 assert.ok(away>=6&&now<=left&&left-now<=3,`닫은 동안 시계가 멈춘다: ${left}초 → ${now}초(밖에 있던 ${Math.round(away)}초)`);
 return again;
};

test('앱 안 실전 모의: 아홉 기기(320 · 390 · 1440 × 한 · 영 · 몽)가 학교 화면에서 연 시트로 한 회씩 끝내면 계정에 줄이 쌓이고, 다음 단추는 4급 문제로, 새 기기는 결과 보기로 연다(리허설 · 실제 브라우저)',{timeout:2400000,skip},async t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'synk-world-full-mock-'));
 const socket=net.createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));const port=socket.address().port;await new Promise(r=>socket.close(r));
 const server=spawn(process.execPath,[path.join(root,'experiences/synk-world-app/server.mjs')],{cwd:root,stdio:'pipe',env:{...process.env,SYNK_TALK_ROOT:talkRoot,SYNK_WORLD_PORT:String(port),SYNK_WORLD_DATA_DIR:path.join(directory,'db')}});
 let serverOutput='';server.stderr.on('data',c=>serverOutput+=c);server.stdout.on('data',c=>serverOutput+=c);
 t.signal.addEventListener('abort',()=>server.kill('SIGKILL'),{once:true});
 const url=`http://127.0.0.1:${port}`,wrong=[],external=[],actions=[],problems=[];
 let browser;
 const device=async(tag,viewport)=>{
  const context=await browser.newContext({viewport,locale:'ko-KR',timezoneId:'Asia/Seoul',reducedMotion:'reduce'});
  context.setDefaultTimeout(30000);
  await context.route('**/*',route=>{if(new URL(route.request().url()).origin===url)return route.continue();external.push(route.request().url());return route.abort('blockedbyclient');});
  await context.route('**/assets/v10/visit-count.js*',route=>route.fulfill({status:200,contentType:'text/javascript',body:VISIT_FAKE}));
  await context.route('**/qa-visit',route=>{try{actions.push(`${tag}:${JSON.parse(new URLSearchParams(route.request().postData()||'').get('r')).행동}`);}catch{actions.push(`${tag}:?`);}return route.fulfill({status:204,body:''});});
  const page=await context.newPage();
  page.on('pageerror',e=>wrong.push(`${tag} 쪽 오류: ${e.message}`));
  page.on('console',m=>{if(m.type()==='error'&&!DEVICE.test(m.text()))wrong.push(`${tag} 콘솔: ${m.text()}`);});
  page.on('response',r=>{const at=new URL(r.url());if(at.origin===url&&r.status()>=400)wrong.push(`${tag} ${r.status()} ${at.pathname}`);});
  return {page,context};
 };
 try{
  await serverReady(url+'/health',{signal:t.signal,exited:()=>server.exitCode!==null,output:()=>serverOutput});
  browser=await launch();
  const runs=[];
  for(const [i,{width,height,lang}] of MATRIX.entries()){
   const tag=`${width}-${lang}`,{page,context}=await device(tag,{width,height});
   await enter(page,url,{lang,signal:t.signal});
   await schoolFrame(page);
   const before=await until(page,`${tag}: 계정이 이 열쇠를 받고 앞 회 줄을 읽는다`,s=>s?.phase==='synced'&&s.rows.length===i);
   assert.deepEqual({device:before.device,pending:before.pending,accepts:before.accepts},{device:null,pending:0,accepts:true},tag);
   assert.deepEqual(await page.evaluate(()=>window.SYNKSchoolHost.open({kind:'fullMock',from:'mock',canNew:true})),{ok:true},tag);
   // 둘째 기기는 듣기 도중에 시트를 닫았다 이어 푼다.
   const exam=await playRun(page,await examFrame(page),{width,lang,problems,...(i===1?{reopen:reopenOn(page)}:{})});
   const after=await until(page,`${tag}: 끝낸 회 줄이 계정에 올라가고 올릴 결과를 지운다`,s=>s?.rows?.length===i+1&&s.pending===0,60000);
   assert.equal(after.device,null,`${tag}: 끝낸 회는 이어 풀기로 남지 않는다`);
   const record=await accountRecord(page),parsed=JSON.parse(record.text);
   assert.ok(record.keys.includes(KEY),`${tag}: 계정 서버가 이 열쇠를 받는다`);
   assert.equal(record.inState,false,`${tag}: 이 열쇠는 응답의 state 밖(extraRecords)으로만 온다`);
   assert.equal(parsed.rows.length,i+1,`${tag}: 앞 회 줄이 사라지지 않는다`);
   // 이 기기가 푼 회는 가장 최근 회(결과 상태가 함께 남는 회)이고 앞 기기들의 회 번호와 다르다. 이 기기의 사본은 계정에 확인되면 비우거나 결과 단계로만 남는다.
   const newest=parsed.last?.row,copy=await deviceCopy(page),mine=parsed.rows.find(r=>r.run===newest?.run);
   assert.ok(mine&&!runs.includes(mine.run),`${tag}: 이 기기가 푼 회가 가장 최근 회로 계정에 남는다 ${JSON.stringify({newest,copy:copy&&{run:copy.run,stage:copy.stage}})}`);
   assert.ok(copy===null||copy.run===mine.run&&copy.stage==='result',`${tag}: 사본은 비었거나 이 회의 결과 단계다 ${JSON.stringify(copy&&{run:copy.run,stage:copy.stage})}`);
   assert.ok(mine.listening.correct<=1&&mine.reading.correct<=1,`${tag}: 한 문항씩만 골랐다 ${JSON.stringify(mine)}`);
   runs.push(mine.run);
   assert.deepEqual(actions.filter(a=>a.startsWith(`${tag}:`)),[`${tag}:world_keep4_full_mock_start`,`${tag}:world_keep4_full_mock`],`${tag}: 시작과 끝을 회마다 한 번씩 센다`);
   if(i===0){
    // 결과의 「다음」: 시트가 닫히고 학교 화면이 4급 문제를 연다(듣기 · 읽기 가운데 약한 영역, 쓰기는 매기기 전이라 고르지 않는다).
    const want=weakestArea(mine);
    assert.ok(['listening','reading'].includes(want),`${tag}: 쓰기는 매기기 전이라 듣기 · 읽기에서 고른다(${want})`);
    await exam.locator('[data-key="next-area"]').first().click();
    await page.waitForFunction(()=>!document.querySelector('dialog.fm-sheet'),null,{timeout:15000});
    const school=await schoolFrame(page).catch(()=>frameAt(page,'/school/','학교'));
    await school.waitForSelector('#paper.on',{timeout:15000});
    // 결과가 고른 영역의 거름을 켠 채 4급 문제가 열린다
    await school.waitForSelector('#ppbody.pp-topik4',{timeout:15000});
    await school.waitForSelector(`#ppbody button.tab[data-act="section"][data-v="${want}"][aria-pressed="true"]`,{timeout:20000});
   }else{
    await page.locator('dialog.fm-sheet[open] .fm-back').click();
    await page.waitForFunction(()=>!document.querySelector('dialog.fm-sheet'),null,{timeout:15000});
   }
   await context.close();
  }
  assert.equal(new Set(runs).size,MATRIX.length,'기기마다 새 회 번호');
  // 새 기기(1440 · 한국어): 지난 결과 줄을 읽고 결과 보기로 연다. 결과 보기는 세지 않고 이 기기에 사본을 적지 않는다.
  const counted=actions.length;
  const {page:view,context}=await device('view',{width:1440,height:900});
  await enter(view,url,{lang:'ko',signal:t.signal});
  await schoolFrame(view);
  const seen=await until(view,'새 기기도 계정의 끝난 회 줄을 읽는다',s=>s?.rows?.length===MATRIX.length);
  assert.equal(seen.device,null,'새 기기에는 푸는 회가 없다');
  assert.deepEqual(await view.evaluate(()=>window.SYNKSchoolHost.open({kind:'fullMock',from:'result',canNew:false})),{ok:true});
  const shown=await examFrame(view);
  await shown.waitForSelector('.result',{timeout:60000});
  await look(view,shown,{width:1440,lang:'ko',scene:'view',problems});
  assert.equal(await deviceCopy(view),null,'결과 보기는 이 기기에 사본을 적지 않는다');
  await view.locator('dialog.fm-sheet[open] .fm-back').click();
  await view.waitForFunction(()=>!document.querySelector('dialog.fm-sheet'),null,{timeout:15000});
  await context.close();
  assert.equal(actions.length,counted,'결과 보기는 세지 않는다');
  assert.deepEqual(problems,[],'시트 머리와 틀 안의 넘침 · 잘림 · 화면 밖 · 가림');
  assert.deepEqual(wrong,[],'쪽 오류 · 콘솔 오류 · 같은 출처 400 이상');
  assert.deepEqual(external,[],'바깥 주소를 부르지 않는다');
 }finally{
  await browser?.close();server.kill();await new Promise(r=>server.exitCode!==null?r():server.once('close',r));
  fs.rmSync(directory,{recursive:true,force:true});
 }
});
