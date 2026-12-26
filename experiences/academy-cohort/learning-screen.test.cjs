'use strict';
const test=require('node:test'),eq=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'../synk-home-v2/public'),base='https://synk.im/ai/owners/';
const cand=process.env.LEARN_CAND,out=process.env.LEARN_CAPTURE,live=process.env.COACH_LIVE==='1';
test('수업 코치. 외부 접수 없이 달력 복귀, 날짜별 기록 병합과 충돌 보존, 추천, 보충, 돌발 상황을 확인한다',async t=>{
 const missing=e=>/not found|doesn.t exist|not installed/i.test(e.message);
 let browser;
 try{browser=await chromium.launch({channel:'chrome'});}
 catch(e){
   if(!missing(e))throw e;
   try{browser=await chromium.launch();}
   catch(other){if(!live&&!out&&missing(other))return t.skip('Chrome이 있는 환경에서 실행');throw other;}
 }
 t.after(()=>browser.close());
 for(const width of [390,1440,320])await t.test(String(width),async()=>{
  const ctx=await browser.newContext({viewport:{width,height:width===1440?960:844},timezoneId:'Asia/Seoul',locale:'ko-KR',serviceWorkers:'block'});
  let before=false;
  const errors=[],sent=[];
  await ctx.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(req.method()==='POST'){
      sent.push([...new URLSearchParams(req.postData()).values()]);
      return route.fulfill({status:200,body:'local'});
    }
    if(u.origin!=='https://synk.im'||req.method()!=='GET')return route.abort();
    if(live)return route.continue();
    // 별도 홈페이지 저장소에서 배포하는 방문 모듈은 로컬에서는 전송 없이 대체한다.
    if(u.pathname==='/assets/v10/visit-count.js')return route.fulfill({contentType:'text/javascript',body:'export {}'});
    const rel=u.pathname.slice(1)+(u.pathname.endsWith('/')?'index.html':'');
    for(const folder of [cand&&path.resolve(cand,before?'.앞판':'.'),root].filter(Boolean)){
      const f=path.resolve(folder,rel);
      if(f.startsWith(folder+path.sep)&&fs.existsSync(f))return route.fulfill({path:f});
    }
    errors.push(u.pathname);return route.fulfill({status:404});
  });
  const p=await ctx.newPage();p.setDefaultTimeout(5000);
  let approve=true;
  p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>approve?d.accept():d.dismiss());
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  p.on('response',r=>{if(r.status()>=400)errors.push(r.url());});
  const at=Date.parse('2026-12-16T14:00+09:00');
  await p.clock.setFixedTime(at);
  const shot=async(name,sel)=>{
    const diff=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    if(!before)eq.ok(diff<=1,name+' 너비 '+diff);
    if(!out||width===320)return;
    const dir=path.join(out,live?'운영':before?'전':'후',String(width));fs.mkdirSync(dir,{recursive:true});
    await p.locator(sel).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await p.screenshot({path:path.join(dir,name+'.png'),animations:'disabled'});
  };
  const first=base+'first/?course=instructor&via=ig#apply-start',coach=base+'coach/?topic=3&date=2026-12-02&day=14#impact';
  if(out&&cand&&!live&&width!==320){
    before=true;
    await p.goto(coach);await shot('점검','#i-save');await shot('보충','#i-day');
    await p.click('a[href="#teacher"]');await shot('훈련','#t-start');
    await p.click('a[href="#owner"]');await shot('추천','#o-text');
    before=false;
  }
  // 옛 신청 주소로 와도 가입 없는 체험이 열린다. 신청서는 2026-12-26에 걷었다.
  await p.goto(first);eq.equal(await p.locator('form,#source-pick').count(),0);eq.ok(await p.isVisible('#trial-first'));
  await p.goto(base+'coach/?topic=3&date=2026-12-15&day=30#impact');
  eq.equal(await p.inputValue('#i-date'),'2026-12-15');eq.equal(await p.inputValue('#i-day'),'');
  eq.ok(await p.isDisabled('#i-save'));eq.match(await p.innerText('#i-status'),/2027-01-14/);
  await p.goto(coach);
  eq.equal(await p.inputValue('#topic'),'3');eq.equal(await p.inputValue('#i-date'),'2026-12-02');eq.equal(await p.inputValue('#i-day'),'14');
  await p.click('#g-help summary');await p.selectOption('#g-reason','0');eq.match(await p.innerText('#g-plan'),/5분/);
  eq.equal(await p.getAttribute('#g-help a[href="/ai/owners/"]','target'),'_blank');await shot('보충','#g-plan');
  await p.check('input[value="직접"]');await p.fill('#i-count','3');await p.fill('#i-before','15');await p.fill('#i-after','10');await p.click('#i-save');
  const stored=()=>p.evaluate(()=>JSON.stringify(localStorage));
  await p.click('#h-store');eq.equal(await stored(),'{}');
  await p.check('#h-keep');await p.click('#h-store');eq.match(await stored(),/2026-12-02/);
  eq.ok(!await p.isChecked('#h-keep'));await shot('점검','#h-store');
  await p.reload();approve=false;await p.click('#h-open');eq.match(await p.innerText('#h-note'),/불러오지|취소/);
  approve=true;await p.click('#h-open');eq.match(await p.innerText('#i-text'),/3회/);
  const days=()=>p.evaluate(()=>JSON.parse(Object.values(localStorage)[0]).rows.map(x=>[x.day,x.count]));
  const input=async(day,count)=>{
    await p.selectOption('#i-day',String(day));await p.check('input[value="직접"]');
    await p.fill('#i-count',String(count));await p.fill('#i-before','15');await p.fill('#i-after','10');await p.click('#i-save');
  };
  await input(7,2);await p.click('#h-open');
  eq.equal(await p.locator('#i-pick option').count(),2);
  eq.deepEqual(await days(),[[14,3]]);
  await p.reload();eq.match(await p.innerText('#h-note'),/보관|기록/);
  await input(7,2);await p.check('#h-keep');await p.click('#h-store');
  eq.deepEqual(await days(),[[7,2],[14,3]]);
  await p.reload();await input(14,1);await p.check('#h-keep');await p.click('#h-store');
  eq.deepEqual(await days(),[[7,2],[14,3]]);
  eq.equal(await p.locator('#i-pick option').count(),1);
  eq.match(await p.innerText('#h-note'),/7일.*14일.*새 탭/s);
  await p.check('input[value="미사용"]');await p.click('#i-save');await p.check('#h-keep');await p.click('#h-store');
  eq.match(await p.innerText('#h-note'),/7일.*14일.*새 탭/s);
  eq.deepEqual(await days(),[[7,2],[14,3]]);
  await p.click('#h-remove');eq.equal(await stored(),'{}');
  await p.reload();await input(7,2);await p.check('#h-keep');await p.click('#h-store');
  await p.reload();await input(14,5);await p.check('#h-keep');
  approve=false;await p.click('#h-store');eq.deepEqual(await days(),[[7,2]]);
  approve=true;await p.check('#h-keep');await p.click('#h-store');
  eq.deepEqual(await days(),[[7,2],[14,5]]);
  await p.click('#h-remove');eq.equal(await stored(),'{}');
  await p.click('a[href="#teacher"]');eq.ok(await p.locator('#g-case option').count()>=4);
  await p.click('#g-drill summary');await p.selectOption('#g-case','0');await p.locator('#g-opts button').first().click();
  eq.ok(await p.isVisible('#g-reply'));await shot('훈련','#g-opts');
  await p.selectOption('#g-case','3');await p.locator('#g-opts button').filter({hasText:'원본 장부를 그대로'}).click();
  eq.match(await p.innerText('#g-reply'),/그대로 올리면 안/);
  await p.click('a[href="#owner"]');eq.equal(await p.locator('#g-need option').count(),11);
  await p.click('#g-diag summary');for(let n=0;n<10;n++){await p.selectOption('#g-need',String(n));await p.click('#g-suggest');eq.ok(await p.isVisible('#g-advice'));}
  eq.ok(!await p.isVisible('#g-tip'));await shot('추천','#g-advice');await p.click('#g-start');eq.ok(await p.isVisible('#o-text'));
  eq.deepEqual(errors,[]);eq.equal(sent.length,0);
  await ctx.close();
 });
});
