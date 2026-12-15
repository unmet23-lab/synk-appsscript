'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path');
const eq=require('node:assert/strict'),test=require('node:test');
const root=path.resolve(__dirname,'../synk-home-v2/public'),base='https://synk.im/ai/owners/';
const out=process.env.COACH_CAPTURE,live=process.env.COACH_LIVE==='1';
const route='https://synk.im/ai/owners/coach/';
test('수업 코치 브라우저. 외부 전송 차단, 기기 저장, 복습, 재시연과 점검',async t=>{
 let b;
 const missing=e=>/not found|doesn.t exist|not installed/i.test(e.message);
 try{b=await chromium.launch({channel:'chrome'});}
 catch(e){
   if(!missing(e))throw e;
   try{b=await chromium.launch();}
   catch(other){
     if(!live&&!out&&missing(other))return t.skip('Chrome 또는 Chromium을 설치한 환경에서 실행합니다.');
     throw other;
   }
 }
 t.after(()=>b.close());
 for(const width of [390,1440,320])await t.test(String(width),async()=>{
   const ctx=await b.newContext({viewport:{width,height:width===1440?990:844},timezoneId:'Asia/Seoul',locale:'ko-KR'});
   let before=false;
   const errors=[],sent=[];
   await ctx.route('**/*',async r=>{
     const q=r.request(),u=new URL(q.url());
     if(q.method()==='POST'){sent.push([q.url(),Object.fromEntries(new URLSearchParams(q.postData()))]);return r.fulfill({status:200,body:'local'});}
     if(u.origin!=='https://synk.im'||q.method()!=='GET'){errors.push(u.origin);return r.abort();}
     if(live)return r.continue();
    // 별도 홈페이지 저장소에서 배포하는 방문 모듈은 로컬에서는 전송 없이 대체한다.
    if(u.pathname==='/assets/v10/visit-count.js')return r.fulfill({contentType:'text/javascript',body:'export {}'});
     let f=path.resolve(root,u.pathname.slice(1)+(u.pathname.endsWith('/')?'index.html':''));
     if(before&&out&&process.env.COACH_BEFORE&&u.pathname.endsWith('/first/'))f=path.resolve(process.env.COACH_BEFORE);
     if(!f.startsWith(root+path.sep)&&f!==path.resolve(process.env.COACH_BEFORE||'.'))throw Error('unexpected file');
     if(!fs.existsSync(f)){errors.push(u.pathname);return r.fulfill({status:404});}
     return r.fulfill({path:f});
   });
   const p=await ctx.newPage();p.setDefaultTimeout(4200);
   let approve=true;p.on('dialog',d=>approve?d.accept():d.dismiss());p.on('pageerror',e=>errors.push(e.message));
   p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
   p.on('response',r=>{if(r.status()>=400)errors.push(r.url());});
   const capture=async name=>{
     eq.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' 너비');
     if(out&&width!==320){
       const dir=path.join(out,live?'운영':before?'전':'후',String(width));fs.mkdirSync(dir,{recursive:true});
       await p.screenshot({path:path.join(dir,name+'.png'),animations:'disabled'});
     }
   };
   if(!live&&out&&process.env.COACH_BEFORE){
     before=true;await p.goto(base+'first/');await capture('first');before=false;
   }
   await p.goto(base+'first/');await capture('first');
   await p.click('a[href="/ai/owners/coach/"]');
   await p.waitForURL(route);await p.waitForSelector('#topic option:nth-child(10)',{state:'attached'});
   eq.equal(await p.inputValue('#topic'),'1');
   eq.match(await p.inputValue('#o-text'),/운영 기간/);
   await capture('owner');
   eq.equal(await p.evaluate(()=>localStorage.length),0);
   await p.evaluate(()=>localStorage.setItem('preserved','before'));await p.fill('#o-text','가상 가게 전용 비공개 시험 문장');
   eq.equal(await p.evaluate(()=>localStorage.getItem('synk-coach-forms-v1')),null);await p.click('#o-save');
   await p.reload();await p.click('#o-list button:first-child');
   eq.equal(await p.inputValue('#o-text'),'가상 가게 전용 비공개 시험 문장');
   approve=false;await p.fill('#o-text','덮어쓰지 않을 예시');await p.click('#o-save');
   const stored=()=>p.evaluate(()=>localStorage.getItem('synk-coach-forms-v1'));
   eq.doesNotMatch(await stored(),/덮어쓰지/);eq.match(await stored(),/비공개/);
   await p.click('#o-list button:last-child');eq.match(await stored(),/비공개/);
   approve=true;await p.click('#o-list button:last-child');eq.doesNotMatch(await stored()||'',/비공개/);
   await p.reload();eq.equal(await p.locator('#o-list button').count(),0);
   eq.equal(await p.evaluate(()=>localStorage.getItem('preserved')),'before');
   await p.selectOption('#topic','3');eq.match(await p.inputValue('#o-text'),/배송비/);
   await p.click('a[href="#review"]');await p.click('#r-fill');await p.click('#r-ask');await p.waitForSelector('#r-known');
   await p.fill('#r-q','화요일 서울 날씨 private-test');await p.click('#r-ask');await p.waitForSelector('#r-unknown');
   await p.click('#r-prep');await capture('review');
   const submit=async (id,index)=>{
     const f=p.locator('#'+id+' form');eq.equal(await f.evaluate(x=>x.checkValidity()),false);
     eq.equal(await f.locator('a[href*="website-contact"]').getAttribute('target'),'_blank');
     const consent=await f.locator('label.check').innerText();
     if(id==='i-send'){eq.match(consent,/성과/);eq.match(await f.innerText(),/익명/);}
     else eq.doesNotMatch(consent,/성과/);
     await f.locator('[type=email]').fill('probe@example.invalid');
     eq.equal(await f.evaluate(x=>x.checkValidity()),false);
     await f.locator('[type=checkbox]').check();
     const ready=ctx.waitForEvent('page',{timeout:4400});
     await f.locator('[type=submit]').click();const tab=await ready;await tab.waitForLoadState();await tab.close();
     const [url,body]=sent[index];eq.match(url,/^https:\/\/docs.google.com\/forms\/.*\/formResponse$/);
     eq.equal(Object.keys(body).length,4);eq.equal(body.emailAddress,'probe@example.invalid');
     eq.doesNotMatch(JSON.stringify(body),/private-test|비공개/);
     return body['entry.1372278933'].replaceAll('\r','');
   };
   eq.match(await submit('r-send',0),/^\[수업 복습 문의\]\n업무 견적서\n카페 추가설명$/);
   await p.fill('#r-q','새 질문');eq.equal(await p.locator('#r-send form').count(),0);
   await p.click('a[href="#teacher"]');await p.click('#t-start');
   for(const s of ['어디에서 막히셨나요?','빠진 것을 확인해 볼까요?']){
     await p.fill('#t-say',s);await p.click('#t-send');
   }
   eq.match(await p.innerText('#t-chat'),/28만/);
   await capture('teacher');await p.click('#t-import');await p.click('#t-analyze');
   eq.equal(await p.isVisible('#t-result'),false);
   await p.check('#t-consent');await p.click('#t-analyze');await p.waitForSelector('#t-result');
   eq.match(await p.innerText('#t-rtext'),/미측정/);eq.equal(await p.isChecked('#t-consent'),false);
   await p.fill('#t-secs','22');await p.check('#t-consent');await p.click('#t-analyze');
   eq.match(await p.innerText('#t-cmp'),/미측정 →/);await capture('again');
   await p.click('a[href="#impact"]');eq.ok(await p.isDisabled('#i-save'));
   await p.fill('#i-date','2024-01-01');await p.locator('#i-date').blur();
   await p.selectOption('#i-day','7');await p.check('input[value="직접"]');
   await p.fill('#i-count','3');await p.fill('#i-before','7.5');await p.fill('#i-after','10');await p.click('#i-save');
   eq.match(await p.innerText('#i-text'),/2.5분 증가/);
   await p.click('#i-prep');await capture('impact');
   eq.equal(await submit('i-send',1),'[수업 성과 회신]\n업무 견적서\n2024-01-01 7 직접 3 7.5 10');
   await p.fill('#i-count','4');eq.equal(await p.locator('#i-send form').count(),0);
   const down=p.waitForEvent('download');await p.click('#i-ics');const file=await down;eq.match(file.suggestedFilename(),/\.ics$/);
   await p.goto(route+'?topic=3#impact');eq.equal(await p.inputValue('#topic'),'3');eq.ok(await p.isVisible('#impact'));
   await p.goto(route+'?topic=22#impact');eq.equal(await p.inputValue('#topic'),'1');
   await p.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new DOMException('denied','SecurityError');}}));
   await p.goto(route+'?probe=storage#owner');await p.click('#o-save');
   eq.match(await p.innerText('#o-status'),/저장 공간/);await p.click('a[href="#review"]');await p.click('#r-fill');await p.click('#r-ask');await p.waitForSelector('#r-known');
   eq.equal(sent.length,2);eq.deepEqual(errors,[]);
   await ctx.close();
 });
});
