// 2화를 마친 학생의 학교를 실제 브라우저에서 눌러 본다: 연습실의 하린과 「꿈 장면」의 말.
//   node --test experiences/school-front/school-ep2.browser.test.mjs      (다른 자리의 Playwright는 SYNK_PLAYWRIGHT=<폴더>)
// Playwright나 브라우저가 없는 자리에서는 건너뛴다.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import path from 'node:path';

const require=createRequire(import.meta.url),root=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
const chromium=[process.env.SYNK_PLAYWRIGHT,'playwright',path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')].filter(Boolean).reduce((found,name)=>{if(found)return found;try{return require(name).chromium;}catch{return null;}},null);
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2','.mp3':'audio/mpeg','.mjs':'text/javascript','.json':'application/json'};
// 부모 창(WORLD 앱 자리): 시험이 arrival을 바꿔 끼운다. 하는 일은 모두 되었다고 답한다.
const HOST=`<!doctype html><meta charset="utf-8"><title>host</title><body><script>
window.st={owner:'a',lang:'ko',level:'easy',dream:'idol',student:{name:'볼로르',call:'언니'},arrival:{stage:'left',scenes:['s1e01.wrap']},plan:{selected:null,reason:'',reasons:[]},facts:{readState:'ready',tzOffset:540},position:[],seenPlaces:[],visited:[],settings:{peopleEnabled:true,mutedMoments:[],sound:false},day:{term:2,week:[]},week:[],due:[],topik4:{answers:[],announced:''}};
window.SYNKSchoolHost=new Proxy({kind:'school',state:()=>structuredClone(window.st),ready(api){window.api=api;}},{get(t,k){if(k in t)return t[k];if(['storage','audioBase','then'].includes(k))return undefined;return ()=>({ok:true});}});
</script></body>`;
let server,browser,base,none=chromium?null:'Playwright가 없다';
before(async()=>{
 if(none)return;
 for(const how of [process.env.SYNK_CHROMIUM?{executablePath:process.env.SYNK_CHROMIUM}:null,{},{channel:'chrome'},{channel:'msedge'}]){if(!how)continue;try{browser=await chromium.launch({headless:true,...how});break;}catch{/* 다음 브라우저를 찾는다 */}}
 if(!browser){none='띄울 브라우저가 없다';return;}
 server=createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://x').pathname);if(name==='/host'){res.setHeader('Content-Type',types['.html']);res.end(HOST);return;}
  const file=path.resolve(root,`.${name}`),rel=path.relative(root,file);if(!rel||rel.startsWith('..')||path.isAbsolute(rel))throw Error();const body=await readFile(file);res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(body);}catch{res.statusCode=404;res.end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));base=`http://127.0.0.1:${server.address().port}`;
});
after(async()=>{await browser?.close();await new Promise(r=>server?server.close(r):r());});

async function fresh(t,viewport={width:390,height:844}){
 const context=await browser.newContext({viewport,reducedMotion:'reduce'});t.after(()=>context.close());
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));t.after(()=>assert.deepEqual(errors,[]));
 return page;
}
// 학교 화면을 혼자 연 때(dev-host). met=day2는 1화까지 본 학생, met=all은 2화를 마친 뒤의 학생이다.
async function alone(t,query,viewport){const page=await fresh(t,viewport);await page.goto(`${base}/experiences/school-front/index.html?reset=1&still=1&${query}`);await page.waitForSelector('#room.on');return page;}
// WORLD 앱이 연 때. arrival은 앱의 다리가 넘기는 꼴이다.
async function inApp(t,query,arrival,more={}){
 const page=await fresh(t);await page.goto(`${base}/host`);
 await page.evaluate(([q,arrival,more])=>{Object.assign(window.st,more,{arrival});const f=document.createElement('iframe');f.src=`/experiences/school-front/index.html?${q}`;f.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0';document.body.style.margin=0;document.body.append(f);},[query,arrival,more]);
 await page.waitForFunction(()=>window.api,null,{timeout:8000});
 return page.frames().find(x=>x.url().includes('school-front'));
}
const room=f=>f.evaluate(()=>({who:document.querySelector('#room .nm')?.textContent??null,face:!!document.querySelector('#room .say img'),say:document.querySelector('#room .say-t').textContent.trim()}));
const DREAMS=['idol','actor'],BEFORE='축제 신인 오디션 공고 봤어? 네 장면은 여기서 다시 봐.',AFTER='축제 신인 오디션, 우리 같이 봤잖아. 네 장면은 여기서 다시 봐.';

test('학교를 혼자 연 때: 안내판의 「꿈 장면」은 하린을 만나기 전이면 공고를 알리는 글, 2화를 마친 뒤면 같이 오디션을 본 말이다',async t=>{
 if(none)return t.skip(none);
 for(const dream of DREAMS)for(const [met,want] of [['day2',BEFORE],['none',BEFORE],['all',AFTER]]){
  const page=await alone(t,`view=room&room=stage&i=0&lang=ko&dream=${dream}&met=${met}`),tag=`${dream} ${met}`,seen=await room(page);
  // 만나기 전에는 하린이 없고 물건 이름만 보인다. 새 말이 하린의 목소리로 새지 않는다.
  assert.deepEqual(seen,met==='all'?{who:'하린',face:true,say:AFTER}:{who:null,face:false,say:'꿈 장면'},tag);
  await page.click('#room .start');await page.waitForSelector('#paper.on .brief');
  assert.equal(await page.$eval('#paper .k-why',e=>e.textContent),want,tag);
 }
});
test('학교를 혼자 연 때: 영어와 몽골어 안내판도 만나기 전과 뒤의 글이 갈린다',async t=>{
 if(none)return t.skip(none);
 for(const [lang,before,after] of [['en',/^Seen the poster/,/^We did the festival/],['mn',/зарыг харсан уу\?/,/шүү дээ\./]])for(const [met,want] of [['day2',before],['all',after]]){
  const page=await alone(t,`view=room&room=stage&i=0&lang=${lang}&met=${met}`);await page.click('#room .start');await page.waitForSelector('#paper.on .brief');
  assert.match(await page.$eval('#paper .brief .k-why + *',e=>e.textContent.trim()),want,`${lang} ${met}`);
 }
});
test('앱 안: 2화를 마친 때(epDone.s1e02)가 오면 연습실에 하린이 있고, 게시판의 지호는 결과를 말한다',async t=>{
 if(none)return t.skip(none);
 const done={stage:'left',scenes:['s1e01.wrap'],epDone:{s1e02:1796292000000}};
 for(const dream of DREAMS){
  assert.deepEqual(await room(await inApp(t,'view=room&room=stage',done,{dream})),{who:'하린',face:true,say:'말하기는 여기서 해. 아무 데나 앉아.'},`${dream} 처음`);
  assert.deepEqual(await room(await inApp(t,'view=room&room=stage',done,{dream,seenPlaces:['stage']})),{who:'하린',face:true,say:'웬일로 내가 먼저 왔네.'},`${dream} 다시`);
  assert.deepEqual(await room(await inApp(t,'view=room&room=stage&i=0',done,{dream})),{who:'하린',face:true,say:AFTER},`${dream} 꿈 장면`);
 }
 assert.deepEqual(await room(await inApp(t,'view=room&room=board',done,{seenPlaces:['board']})),{who:'지호',face:true,say:'오디션 결과는 일주일 동안 붙어 있습니다.'});
});
test('앱 안: 2화를 마치지 않은 학생의 연습실에는 하린이 없다. 학교를 연 채 마치면 바로 나온다',async t=>{
 if(none)return t.skip(none);
 for(const arrival of [{stage:'left',scenes:['s1e01.wrap']},{stage:'left',scenes:['s1e01.wrap'],epDone:{}},{stage:'left',scenes:['s1e01.wrap'],epDone:{s1e02:null,after8:1}}])
  assert.deepEqual(await room(await inApp(t,'view=room&room=stage',arrival)),{who:null,face:false,say:'말하기를 연습하는 방이에요.'},JSON.stringify(arrival));
 const f=await inApp(t,'view=room&room=stage',{stage:'left',scenes:['s1e01.wrap']});
 await f.evaluate(()=>{window.parent.st.arrival.epDone={s1e02:1796292000000};window.parent.api.returned();});
 await f.waitForFunction(()=>document.querySelector('#room .nm')?.textContent==='하린',null,{timeout:5000});
});
