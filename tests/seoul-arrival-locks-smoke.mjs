// 서울행 진도 잠금을 실제 화면으로 본다(그룹 합류 설계 3-2, 3-7, 3-8): 5화 합격 뒤 꿈 바꾸기, 지원서를 낸 뒤 부스, 「내 길」 이름.
// 진도 기록을 넣어 연 화면을 눌러 본다. 브라우저를 띄우므로 넓은 시험에 들지 않는 이름이고, 서울행을 고치면 따로 돌린다: node --test tests/seoul-arrival-locks-smoke.mjs
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const TYPES={'.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.mp3':'audio/mpeg','.json':'application/json'};
let server,browser,base,why='';
before(async()=>{
 try{const {chromium}=await import('playwright');browser=await chromium.launch({channel:'chrome',headless:true}).catch(()=>chromium.launch({headless:true}));}catch(e){why=`브라우저 없음: ${String(e.message).split('\n')[0]}`;return;}
 server=http.createServer((req,res)=>{
  const file=path.join(ROOT,decodeURIComponent(new URL(req.url,'http://x').pathname));
  if(!file.startsWith(path.join(ROOT,'experiences'))||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
  res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));base=`http://127.0.0.1:${server.address().port}/experiences/seoul-arrival/index.html?qa=road`;
});
after(async()=>{await browser?.close();server?.close();});

const BASE={version:1,stage:'left',dream:'idol',name:'민',call:'언니',momAnswer:'ok',momAt:1,issuedAt:1,scenes:[{id:'s1e01.wrap',at:1}]};
const JOINED={...BASE,team:'rivet',addr:'언니'};
async function open(t,arrival){
 if(!browser){t.skip(why);return null;}
 const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>page.close());
 const errors=[];page.on('pageerror',e=>errors.push(e.message));t.after(()=>assert.deepEqual(errors,[]));
 await page.goto(base);await page.waitForSelector('#s-path.on');
 await page.evaluate(a=>window.__seoulFrame.start({at:'road',arrival:a}),arrival);
 return page;
}
const text=(page,sel)=>page.locator(sel).textContent();
async function booth(page){
 await page.evaluate(()=>{window.boothCall=window.__seoulQA.callPart();});
 for(let i=0;i<60&&!(await page.locator('#panel.on [data-k]').count());i++){await page.locator('#vn').click({force:true}).catch(()=>{});await page.waitForTimeout(150);}
 return page.locator('#panel [data-k]').evaluateAll(els=>els.map(e=>e.dataset.k));
}

test('5화 합격 전: 꿈 바꾸기가 열리고, 고른 꿈이 다음 화면에 남는다',async t=>{
 const page=await open(t,JOINED);if(!page)return;
 assert.equal(await page.getAttribute('#s-path','aria-label'),'내 길');
 await page.click('#changeDream');await page.waitForSelector('#s-dream.on');
 await page.click('.dream[data-dream="actor"]');await page.waitForSelector('#sheet.on');
 assert.match(await text(page,'#sheetLine'),/출연진 방에 주연으로 들어가고/);
 await page.click('#goPath');await page.waitForSelector('#s-path.on');
 assert.equal(await text(page,'#dreamChip'),'배우의 꿈');
 assert.match(await text(page,'#road'),/첫 주연 드라마 상영[\s\S]*1화 상영 무대 인사[\s\S]*촬영하는 날/);
 assert.equal(await page.locator('#dreamLock').isVisible(),false);
});

for(const [door,name] of [['idol','그룹 활동 일정'],['actor','촬영 일정']])test(`5화 합격 뒤(${door}): 꿈 바꾸기는 열리지 않고 시즌 2 안내가 보이며, 「내 길」은 ${name}이 된다`,async t=>{
 const page=await open(t,{...JOINED,dream:door,door});if(!page)return;
 assert.equal(await page.getAttribute('#s-path','aria-label'),name);assert.equal(await text(page,'#backPath'),`${name}으로`);
 await page.click('#changeDream');await page.waitForTimeout(400);
 assert.equal(await page.locator('#s-dream').evaluate(e=>e.classList.contains('on')),false);
 assert.equal(await page.locator('#dreamLock').isVisible(),true);assert.equal(await text(page,'#dreamLock'),'시즌 2에서 다시 고를 수 있어요');
 await page.evaluate(()=>window.__seoulFrame.setLang('mn'));assert.notEqual(await page.getAttribute('#s-path','aria-label'),name);
 assert.equal(await text(page,'#dreamLock'),'2-р улиралд дахин сонгох боломжтой');
});

test('지원서를 낸 뒤 부스는 낸 말만 보이고, 내기 전에는 셋 가운데 고른다',async t=>{
 const page=await open(t,JOINED);if(!page)return;
 assert.deepEqual(await booth(page),['언니']);
 assert.equal(await text(page,'#panel .memo p'),'지원서에 쓴 대로 서하를 언니라고 불러요.');
 await page.click('#panel [data-k]');assert.equal(await page.evaluate(()=>window.boothCall),'언니');
 const free=await open(t,BASE);
 assert.deepEqual(await booth(free),['누나','언니','선배']);
 await free.click('#panel [data-k="선배"]');assert.equal(await free.evaluate(()=>window.boothCall),'선배');
});

test('새로 여는 판도 앞 기록(held)대로 부스가 잠긴다',async t=>{
 const page=await open(t,null);if(!page)return;
 await page.evaluate(a=>window.__seoulFrame.start({at:'title',held:a}),JOINED);
 assert.deepEqual(await booth(page),['언니']);
});
