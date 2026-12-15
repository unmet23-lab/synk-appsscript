'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),{chromium}=require('playwright');
const base='https://synk.im/ai/owners/',publicDir=path.resolve(__dirname,'../synk-home-v2/public');
test('사장님 업종 체험과 강사 설명회에서 본인 신청과 경로가 유지된다',async t=>{
 let b;
 try{b=await chromium.launch({channel:'chrome'});}catch(e){
  if(!/doesn.t exist|not installed|not found/i.test(e.message))throw e;
  try{b=await chromium.launch();}catch(error){if(process.env.OPEN_LIVE||process.env.OPEN_CAPTURE||!/doesn.t exist|not installed|not found/i.test(error.message))throw error;return t.skip('Chromium 필요');}
 }
 t.after(()=>b.close());
 const live=!!process.env.OPEN_LIVE,cand=process.env.OPEN_CAND,shot=process.env.OPEN_CAPTURE;
 for(const width of [320,390,1440])await t.test('너비 '+width,async()=>{
  const c=await b.newContext({viewport:{width,height:width===1440?960:844},locale:'ko-KR',timezoneId:'Asia/Seoul',serviceWorkers:'block'});
  const errors=[],sent=[];let prior=false;
  await c.route('**/*',route=>{
   const req=route.request(),u=new URL(req.url());
   if(req.method()!=='GET'){sent.push(u.hostname);return route.abort();}
   if(u.origin!=='https://synk.im')return route.abort();
   if(live)return route.continue();
   const rel=u.pathname.slice(1)+(u.pathname.endsWith('/')?'index.html':'');
   for(const dir of [cand&&path.resolve(cand,prior?'.앞판':'.'),publicDir].filter(Boolean)){
    const f=path.resolve(dir,rel);
    if(!f.startsWith(dir+path.sep))throw Error('경로 확인');
    if(fs.existsSync(f))return route.fulfill({path:f});
   }
   // 방문 모듈은 홈페이지 별도 저장소가 배포한다. 로컬 동작 시험에서는 통신을 차단한다.
   if(rel==='assets/v10/visit-count.js')return route.fulfill({contentType:'text/javascript',body:'export {}'});
   return route.fulfill({status:404,body:''});
  });
  const page=await c.newPage();page.setDefaultTimeout(5500);
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,112));});
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url().split('?')[0]);});
  async function capture(name,el){
   const size=await page.evaluate(()=>document.documentElement.scrollWidth);
   assert.ok(size<=width+1,name+' '+size);
   if(!shot||width===320)return;
   const dir=path.join(shot,live?'운영':prior?'전':'후',String(width));fs.mkdirSync(dir,{recursive:true});
   await page.locator(el).first().evaluate(x=>x.scrollIntoView({block:'start',behavior:'instant'}));
   await page.evaluate(()=>document.fonts.ready);
   await page.screenshot({path:path.join(dir,name+'.png'),animations:'disabled'});
  }
  const link=base+'first/?course=instructor&via=yt&from=ac1-yt#brief';
  if(cand&&!live&&shot&&width!==320){
    prior=true;await page.goto(base);await capture('과정','.intro-copy');
    await page.goto(link);await capture('업종','#trial');await capture('설명회','#detail-instructor');
    if(process.env.OPEN_COACH){await page.goto(base+'coach/#teacher');await capture('면접','#g-drill');}
    prior=false;
  }
  await page.goto(base);assert.match(await page.innerText('.intro-copy'),/3회반/);await capture('과정','.intro-copy');
  await page.goto(link);
  assert.equal(await page.inputValue('#source-pick'),'유튜브');
  assert.equal(await page.isChecked('#consent'),false);assert.ok(await page.isVisible('#brief'));
  assert.equal(await page.isVisible('#brief .od-cta'),false);
  const steps=page.locator('#brief .od-step');
  assert.ok(await steps.count()>=5);
  assert.equal(await page.locator('script[type="module"][src*="/assets/v10/visit-count.js"]').count(),1);
  assert.equal(await page.locator('meta[name="synk-visit-scope"][content="excluded"]').count(),0);
  assert.match(await page.innerText('.privacy-copy'),/처음 들어온 경로/);
  if(width===1440)assert.equal(await steps.evaluateAll(l=>new Set(l.map(e=>Math.round(e.getBoundingClientRect().bottom))).size),1);
  const next=page.locator('#brief').getByRole('button',{name:'다음',exact:true});
  await next.focus();await page.keyboard.press('Enter');await capture('설명회','#brief');
  await steps.nth(2).click();assert.match(await page.innerText('#brief-panel'),/132/);
  await steps.last().click();await page.locator('#brief .od-cta').click();
  assert.ok(page.url().endsWith('#apply-start'));assert.equal(await page.inputValue('#source-pick'),'유튜브');
  const tests=page.locator('#try-shop [data-case]');assert.equal(await tests.count(),3);
  for(let i=0;i<3;i++){
    await tests.nth(i).click();assert.equal(await page.innerText('#shop-result'),'');
    assert.equal(await page.isVisible('#try-shop .od-after'),false);
    assert.ok(await page.locator('#shop-story').evaluate(x=>document.activeElement===x));
    const opts=page.locator('#try-shop [data-answer]');
    assert.equal(await opts.count(),3);
    const right=[1,2,0][i];await opts.nth((right+1)%3).click();assert.match(await page.innerText('#shop-result'),/다시/);
    await opts.nth(right).click();assert.match(await page.innerText('#shop-result'),/맞았/);
    if(i===1)await capture('업종','#try-shop');
    await page.locator('#try-shop').getByRole('button',{name:'다시 하기'}).click();
  }
  assert.equal(await page.isChecked('#consent'),false);
  assert.equal(await page.inputValue('#source-pick'),'유튜브');
  if(process.env.OPEN_COACH)await checkInterview(page,capture);
  assert.deepEqual(sent,[]);assert.deepEqual(errors,[]);await c.close();
 });
});

async function checkInterview(page,capture){
  await page.goto(base+'coach/#teacher');
  await page.click('#interview summary');
  const opts=page.locator('#persona option');
  assert.equal(await opts.count(),5);
  for(let i=1;i<=4;i++){
    await page.selectOption('#persona',{index:i});
    const prompt=await page.inputValue('#role-prompt');
    assert.match(prompt,/4턴/);assert.ok(prompt.includes(await opts.nth(i).textContent()));
  }
  await page.fill('#my-line','첨부의 제외 조건을 직접 읽어 보시겠어요?');
  await page.click('#line-check');
  assert.ok((await page.innerText('#line-result')).length>5);
  await page.fill('#ai-mark','이름 등 원문');await page.click('#make-drill');
  assert.equal(await page.inputValue('#ai-mark'),'');
  await page.fill('#ai-mark','질문 1 / 확인 2 / 재시도 0');await page.click('#make-drill');
  assert.match(await page.innerText('#ai-next'),/재시도/);
  await capture('면접','#interview');
  await page.fill('#ai-mark','질문 2 / 확인 2 / 재시도 2');await page.click('#make-drill');
  assert.match(await page.innerText('#ai-next'),/다른 사장님/);
  assert.doesNotMatch(await page.innerText('#ai-next'),/위에서 다른 업종/);
  await page.evaluate(()=>{document.getElementById('h-keep').checked=false;});
  assert.equal(await page.inputValue('#ai-mark'),'질문 2 / 확인 2 / 재시도 2');
  assert.ok((await page.inputValue('#my-line')).length>0);
  await page.evaluate(()=>window.dispatchEvent(new Event('synk-coach-reset')));
  assert.equal(await page.inputValue('#my-line'),'');
  assert.equal(await page.inputValue('#ai-mark'),'');
  await page.selectOption('#persona',{index:1});assert.equal(await page.innerText('#ai-next'),'');
  await page.click('#clear-role');assert.equal(await page.inputValue('#role-prompt'),'');
}
