// node --test experiences/synk-home-v2/first-class.test.mjs
// 혼자 해 보는 체험 화면(/ai/owners/first/). 2026-12-26에 1기 신청서를 걷고 체험 두 가지만 남겼다.
// 공개판을 볼 때(ACADEMY_CHECK_ROOT=live)도 모든 POST를 브라우저에서 가로챈다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('./public/',import.meta.url));
const live=process.env.ACADEMY_CHECK_ROOT==='live';
const base=live?'https://synk.im':'https://synk.test';
const entry=base+'/ai/owners/first/';
const visitAsset='/assets/v10/visit-count.js';
const read=x=>fs.readFileSync(path.join(root,'ai/owners/first/',x),'utf8');
test('가입 없이 혼자 해 보는 체험',async t=>{
  let browser;
  try {browser=await chromium.launch({channel:'chrome'});}
  catch{try{browser=await chromium.launch();}catch(e){
    if(/not found|doesn.t exist|not installed/i.test(e.message))return t.skip('Chromium이 필요합니다.');
    throw e;
  }}
  t.after(()=>browser.close());
  async function visit(t,{width=390,js=true,url=entry,slow=false}={}){
    const p=await browser.newPage({viewport:{width,height:width<=480?844:1000},locale:'ko-KR',serviceWorkers:'block',javaScriptEnabled:js});
    const errors=[],asked=[],scripts=[];
    let free;const freed=new Promise(done=>{free=done});
    p.setDefaultTimeout(8500);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,125))});
    p.on('dialog',async d=>{asked.push(d.type());await d.dismiss().catch(()=>{})});
    t.after(async()=>{await p.close();assert.deepEqual(errors,[])});
    await p.route('**/*',async route=>{
      const req=route.request(),at=new URL(req.url());
      if(req.method()!=='GET'||at.origin!==base){errors.push(req.method()+' '+req.url());return route.abort();}
      if(at.pathname===visitAsset){scripts.push(at.pathname);if(slow)await freed;}
      // 다음 화면은 다른 시험이 본다. 여기서는 그리로 갔는지만 확인한다.
      if(req.isNavigationRequest()&&at.pathname!=='/ai/owners/first/')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<title>'+at.pathname+'</title>'});
      if(live)return route.continue();
      const file=path.join(root,at.pathname.slice(1)+(at.pathname.endsWith('/')?'index.html':''));
      if(at.pathname===visitAsset&&!fs.existsSync(file))return route.fulfill({contentType:'text/javascript',body:'export {}'});
      if(!fs.existsSync(file)){errors.push('없는 파일 '+at.pathname);return route.fulfill({status:404});}
      return route.fulfill({path:file});
    });
    await p.goto(url,{waitUntil:slow?'commit':'load'});
    if(slow)await p.waitForSelector('#try-shop h2');
    else if(js)await p.evaluate(()=>document.fonts.ready);
    return {p,asked,scripts,free};
  }
  async function fits(p,label){
    const seen=await p.evaluate(()=>({
      doc:document.documentElement.scrollWidth-innerWidth,
      storage:localStorage.length+sessionStorage.length,
      outside:[...document.querySelectorAll('h1,h2,button,label,textarea,pre,a')].filter(el=>{
        const r=el.getBoundingClientRect();return !el.matches('.skip-link:not(:focus)')&&r.width>4&&(r.left<-1||r.right>innerWidth+1);
      }).map(el=>el.tagName+' '+el.textContent.trim().slice(0,20))
    }));
    assert.ok(seen.doc<=1,label+' 가로로 '+seen.doc);
    assert.deepEqual(seen.outside,[],label);
    assert.equal(seen.storage,0,label);
  }
  for(const width of [320,390,1440])await t.test('신청서 없이 체험 두 가지로 바로 간다 '+width,async t=>{
    const {p,scripts}=await visit(t,{width});
    assert.equal(await p.locator('form,input,select,button[type=submit]').count(),0);
    const words=await p.locator('body').innerText();
    assert.doesNotMatch(words,/1기|모집|회반|강사|신청서|마감일이 정해지면|\[\[|undefined/);
    assert.match(await p.innerText('h1'),/\S+\s+\S+/);
    assert.ok(await p.isVisible('#try-shop'));
    for(const id of ['trial','try-shop']){
      await p.locator('.hero a[href="#'+id+'"]').click();
      assert.equal(new URL(p.url()).hash,'#'+id);
      await p.waitForFunction(id=>{const y=document.getElementById(id).getBoundingClientRect().top;return y>-60&&y<innerHeight/2},id);
    }
    await fits(p,'첫 화면 '+width);
    assert.deepEqual(scripts,[visitAsset]);
  });
  await t.test('방문은 세고 적은 글은 어디에도 두지 않는다',()=>{
    const scope=JSON.parse(fs.readFileSync(path.join(root,'site-visit-scope.json'),'utf8'));
    assert.ok(scope.measured.includes('/ai/owners/first/'));
    assert.ok(!scope.excluded.includes('/ai/owners/first/'));
    assert.doesNotMatch(read('index.html'),/content="excluded"/);
    for(const file of ['app.js','open-day.js'])assert.doesNotMatch(read(file),/localStorage|sessionStorage|sendBeacon|fetch\(|innerHTML/,file);
  });
  await t.test('업종별 체험은 틀리면 까닭을 알려 주고 맞으면 30분 체험으로 잇는다',async t=>{
    const {p}=await visit(t);
    const cases=p.locator('#try-shop .od-cases button');
    assert.equal(await cases.count(),3);
    for(const [i,right] of [[0,1],[1,2],[2,0]]){
      await cases.nth(i).click();
      const options=p.locator('#shop-play button[data-answer]');
      assert.equal(await options.count(),3);
      await options.nth((right+1)%3).click();
      assert.match(await p.innerText('#shop-result'),/다시 골라 보세요\s+\S/);
      assert.ok(await p.isHidden('#try-shop .od-link'));
      await options.nth(right).click();
      assert.match(await p.innerText('#shop-result'),/맞았어요\s+\S/);
      assert.ok(await p.locator('#try-shop .od-link').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight),'답과 다음 단추가 화면 안에 있다');
      assert.equal(await p.getAttribute('#try-shop .od-link','href'),'#trial');
      await fits(p,'업종 '+i);
    }
    await p.click('#try-shop .od-link');
    assert.equal(new URL(p.url()).hash,'#trial');
  });
  for(const width of [390,1440])await t.test('30분 체험은 예시 답을 접어 두고 요청문까지 남긴다 '+width,async t=>{
    const {p}=await visit(t,{width,url:entry+'#trial'});
    assert.equal(await p.locator('#trial textarea').count(),2);
    assert.equal(await p.locator('#trial textarea[name]').count(),0);
    assert.equal(await p.locator('#trial details[open]').count(),0);
    assert.match(await p.innerText('#trial'),/가상/);
    const retry=p.locator('#trial li').filter({has:p.locator('#trial-again')});
    assert.doesNotMatch(await retry.locator('details').first().textContent(),/검토 후보/);
    assert.match(await retry.locator('details').last().textContent(),/검토 후보/);
    assert.match(await p.innerText('#trial'),/개인 메모에 직접 복사/);
    assert.match(await p.innerText('.trial-prompt'),/\[지역\], \[업종\], \[업력\]/);
    await p.locator('#trial summary').first().click();
    await fits(p,'30분 체험 '+width);
  });
  await t.test('적던 글이 있으면 닫기 전에 묻고, 다음 단추로 갈 때는 묻지 않는다',async t=>{
    for(const [first,to] of [[true,'/ai/owners/desk/'],[false,'/ai/owners/']]){
      const {p,asked}=await visit(t);
      await p.locator('#trial-first').click();
      await p.keyboard.type('확인한 조건을 적었습니다');
      await p.locator('.site-header a[href="/ai/owners/"]').click();
      await p.waitForTimeout(300);
      assert.deepEqual(asked,['beforeunload']);
      assert.equal(p.url(),entry,'묻고 나서 그대로 머문다');
      assert.equal(await p.inputValue('#trial-first'),'확인한 조건을 적었습니다');
      const links=p.locator('.trial-links a');
      assert.equal(await links.count(),2);
      await (first?links.first():links.last()).click();
      await p.waitForURL(base+to);
      assert.deepEqual(asked,['beforeunload']);
    }
  });
  await t.test('다음 화면을 새 탭으로 열었거나 방문 집계 파일이 늦어도 적던 글을 지킨다',async t=>{
    const {p,asked}=await visit(t,{width:1440});
    await p.locator('#trial-first').click();
    await p.keyboard.type('새 탭으로 열어도 남을 글');
    const other=p.context().waitForEvent('page');
    await p.locator('.trial-links a').first().click({modifiers:['ControlOrMeta']});
    await (await other).close();
    assert.equal(p.url(),entry);
    await p.locator('.site-header a[href="/ai/owners/"]').click();
    await p.waitForTimeout(300);
    assert.deepEqual(asked,['beforeunload']);
    assert.equal(await p.inputValue('#trial-first'),'새 탭으로 열어도 남을 글');
    const late=(await visit(t,{slow:true}));
    await late.p.locator('#trial-first').click();
    await late.p.keyboard.type('집계보다 먼저 쓴 글');
    await late.p.locator('.site-header a[href="/ai/owners/"]').click({noWaitAfter:true});
    await late.p.waitForTimeout(300);
    assert.deepEqual(late.asked,['beforeunload']);
    late.free();
  });
  await t.test('예전 신청 주소로 와도 체험이 열린다',async t=>{
    for(const tail of ['?course=owner3#apply-start','?course=instructor#apply-start','#mentor']){
      const {p}=await visit(t,{url:entry+tail});
      assert.ok(await p.isVisible('h1'));
      assert.ok(await p.isVisible('#trial'));
    }
  });
  await t.test('스크립트가 꺼져도 30분 체험은 할 수 있다',async t=>{
    const {p}=await visit(t,{width:320,js:false});
    assert.ok(await p.isVisible('#trial-first'));
    assert.ok(await p.isHidden('#try-shop'));
    assert.equal(await p.locator('.hero a[href="#try-shop"]:visible').count(),0);
  });
});
