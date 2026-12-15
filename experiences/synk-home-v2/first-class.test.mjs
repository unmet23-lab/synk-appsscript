// 외부 신청을 만들지 않는다. 공개판 검사도 모든 POST를 브라우저에서 가로챈다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('./public/',import.meta.url));
const site=process.env.ACADEMY_CHECK_ROOT;
const out=process.env.ACADEMY_CHECK_SHOTS;
const live=site==='live';
const base=live?'https://synk.im':'https://synk.test';
const entry=base+'/ai/owners/first/';
const visitAsset='/assets/v10/visit-count.js';
const action='https://docs.google.com/forms/d/e/1FAIpQLSc4Z1BdhPxMi0bWP7enSganI4xCIsTcCxRJ8EpxiWRxyVfsIg/formResponse';
const read=x=>fs.readFileSync(path.join(root,'ai/owners/first/',x),'utf8');
const C=createRequire(import.meta.url)('../academy-cohort/core.js');
const start='2026-12-15T14:00:00+09:00';
const close1=Date.parse('2026-12-27T18:00:00+09:00');
const close2=Date.parse('2026-12-30T18:00:00+09:00');
test('세 과정의 1기 사전 신청',async t=>{
  let browser;
  try {browser=await chromium.launch({channel:'chrome'});}
  catch{try{browser=await chromium.launch();}catch(e){
    if(/not found|doesn.t exist|not installed/i.test(e.message))return t.skip('Chromium이 필요합니다.');
    throw e;
  }}
  t.after(()=>browser.close());
  if(out)fs.mkdirSync(out,{recursive:true});
  async function visit(t,time=start,width=390,js=true,parent=false){
    const p=await browser.newPage({viewport:{width,height:width<=480?844:1000},timezoneId:'America/New_York',locale:'ko-KR',serviceWorkers:'block',javaScriptEnabled:js});
    const posts=[],errors=[];
    p.setDefaultTimeout(8500);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('response',res=>{if(res.status()>=400)errors.push(res.status()+' '+res.url())});
    p.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,125))});
    t.after(async()=>{await p.close();assert.deepEqual(errors,[])});
    await p.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url());
      if(req.method()==='POST'){
        posts.push({url:req.url(),data:req.postData()});
        return route.fulfill({contentType:'text/html',body:'<title>test receipt</title>'});
      }
      if(url.origin!==base || req.method()!=='GET'){
        errors.push(url.origin);return route.abort();
      }
      if(live)return route.continue();
      const rel=url.pathname.slice(1)+(url.pathname.endsWith('/')?'index.html':'');
      let file=path.resolve(site||root,rel);
      if(!file.startsWith(path.resolve(site||root)+path.sep))return route.abort();
      // 방문 모듈은 공개 저장소에서 공급한다. 원고만 검사할 때만 이 한 파일을 대신한다.
      // 공개판과 별도 사본은 실제 파일이 없으면 다른 자산처럼 실패해야 한다.
      if(!site && req.resourceType()==='script' && url.href===base+visitAsset && !fs.existsSync(file)){
        return route.fulfill({contentType:'text/javascript',body:'export {}'});
      }
      const candidate=['ai/owners/index.html','ai/owners/first/index.html','ai/owners/first/app.js','ai/owners/first/style.css'].includes(rel);
      if(!fs.existsSync(file)&&!candidate)file=path.resolve(root,rel);
      if(!fs.existsSync(file)||(!file.startsWith(root)&&!file.startsWith(path.resolve(site||root)+path.sep))){
        errors.push(rel);return route.fulfill({status:404});
      }
      return route.fulfill({path:file});
    });
    if(js)await p.clock.setFixedTime(new Date(time));
    await p.goto(parent?base+'/ai/owners/':entry);
    if(js)await p.evaluate(()=>document.fonts.ready);
    return {p,posts};
  }
  async function shot(p,label){
    const width=p.viewportSize().width;
    const result=await p.evaluate(()=>({
      doc:document.documentElement.scrollWidth,
      storage:localStorage.length+sessionStorage.length,
      outside:[...document.querySelectorAll('h1,h2,button,label,input,select,textarea,article,a')].filter(el=>{
        const r=el.getBoundingClientRect();return !el.matches(".skip-link:not(:focus)") && r.width>4 && (r.left< -1 || r.right>innerWidth+1);
      }).map(el=>el.tagName+' '+el.id)
    }));
    assert.ok(result.doc<=width+1,label+': '+result.doc);
    assert.deepEqual(result.outside,[]);
    assert.equal(result.storage,0);
    if(out&&[1440,390].includes(width))await p.screenshot({path:path.join(out,width+'-'+label+'.png'),animations:'disabled',fullPage:true});
  }
  async function send(p,posts,mail='practice@example.invalid'){
    await Promise.all([p.waitForURL(action),p.locator('button[type=submit]:visible').click()]);
    assert.equal(posts.length,1);
    assert.equal(posts[0].url,action);
    const fields=new URLSearchParams(posts[0].data);
    assert.deepEqual([...fields.keys()].sort(),['emailAddress','entry.1000387687','entry.1372278933','entry.1425474537']);
    assert.equal(fields.get('entry.1425474537'),'SHIFT · 학교·기업·기관 AI 강의');
    assert.equal(fields.get('entry.1000387687'),'위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.');
    assert.equal(fields.get('emailAddress'),mail);
    const txt=fields.get('entry.1372278933');
    assert.doesNotMatch(txt,/undefined|null|example\.invalid/);
    return txt.replaceAll('\r','');
  }
  await t.test('기존 신청 화면에서 찾고 2월 신청은 개방하지 않는다',async t=>{
    for(const width of [390,1440]){
      const {p,posts}=await visit(t,start,width,true,true);
      await shot(p,'owners');
      assert.ok(await p.isHidden('#apply'));
      assert.equal(await p.locator('meta[name="synk-visit-scope"]').getAttribute('content'),'excluded');
      const [loaded]=await Promise.all([
        p.waitForResponse(r=>r.url()===base+visitAsset && r.request().resourceType()==='script'),
        p.locator('a[href="/ai/owners/first/"]').first().click(),
      ]);
      await p.waitForURL(entry);
      assert.ok(loaded.ok());
      assert.equal(await p.locator(`script[type="module"][src="${visitAsset}"]`).count(),1);
      assert.equal(await p.locator('meta[name="synk-visit-scope"][content="excluded"]').count(),0);
      assert.deepEqual(posts,[], '신청 전에는 브라우저 검사에서 어떤 내용도 전송하지 않는다');
      await shot(p,'first');
    }
    const scope=JSON.parse(fs.readFileSync(path.join(root,'site-visit-scope.json'),'utf8'));
    assert.ok(scope.measured.includes('/ai/owners/first/'));
    assert.ok(!scope.excluded.includes('/ai/owners/first/'));
    assert.doesNotMatch(read('app.js'),/localStorage|sessionStorage|sendBeacon|fetch\(|innerHTML\s*=\s*[^'"]/);
  });
  async function answer(p) {
    await p.fill('#email','practice@example.invalid');
    await p.check('#clean-check');
    assert.equal(await p.isChecked('#consent'),false);
    await p.check('#consent');
  }
  const first4=txt=>C.parse(txt.split('\n').slice(0,4).join('\n'));
  for(const width of [390,1440]) await t.test('3회반 희망일 여러 개와 대체일 안내 '+width,async t=>{
    const {p,posts}=await visit(t,start,width);
    await p.selectOption('#o3-biz','카페');
    await p.check('#o3-d210');
    assert.ok(await p.isVisible('#o3-alt-only'));
    await p.check('#o3-d216');
    assert.ok(await p.isHidden('#o3-alt-only'));
    await p.fill('#o3-task','매주 주문 확인\n대기 미희망');
    await p.selectOption('#o3-sched','모름');
    for(const id of ['o3-reqdates','o3-confirm','waitlist'])await p.check('#'+id);
    await answer(p);
    await shot(p,'three');
    const txt=await send(p,posts);
    const r=first4(txt);
    assert.equal(r.kind,'사장님3회');
    assert.deepEqual(r.dates,['2027-02-10','2027-02-16']);
    assert.equal(r.wait,true);assert.equal(r.shop,'카페');
    assert.doesNotMatch(txt,/\n대기 미희망/);
    assert.throws(()=>C.parse(txt));
  });
  for(const width of [320,390,1440])await t.test('1회반으로 전환하면 앞 과정 자료는 보내지 않는다 '+width,async t=>{
    const {p,posts}=await visit(t,start,width);
    for(const id of ['waitlist','clean-check','consent'])await p.check('#'+id);
    await p.fill('#o3-task','이전과정만의문장');
    await p.check('#o3-d209');
    await p.check('#pick-instructor');
    for(const id of ['waitlist','clean-check','consent'])assert.ok(!await p.isChecked('#'+id));
    await p.fill('#inst-result','이전결과물');
    await p.check('#pick-owner1');
    await p.selectOption('#o1-biz','꽃집');
    await p.check('#o1-d223');await p.check('#o1-d316');
    await p.fill('#o1-task','꽃다발 재고 대조');
    await p.selectOption('#o1-sched','불가');
    await p.check('#o1-confirm');
    await answer(p);
    const mail="o'connor@example.invalid";
    await p.fill('#email',mail);
    await shot(p,'once');
    const txt=await send(p,posts,mail);
    const r=first4(txt);
    assert.equal(r.kind,'사장님1회');
    assert.deepEqual(r.dates,['2027-02-23','2027-03-16']);
    assert.equal(r.wait,false);
    assert.doesNotMatch(txt,/이전과정|이전결과|2027-02-09|자동실행/);
  });
  for(const width of [390,1440])await t.test('강사 12주 조건과 2월 대체일 구분 '+width,async t=>{
    const {p,posts}=await visit(t,close1-1,width);
    await p.check('#pick-instructor');
    for(const id of ['target','result','dates','fix','guide'])await p.fill('#inst-'+id,'가상 자료로 매주 정산표 맞추기');
    await p.selectOption('#inst-feb9','가능');await p.selectOption('#inst-feb10','조율필요');
    await p.check('#inst-confirm');await answer(p);
    await p.selectOption('#inst-feb9','불가');await p.selectOption('#inst-feb10','불가');
    await p.click('#submit-btn');
    assert.ok(await p.isVisible('#form-error'));
    assert.equal(posts.length,0);
    await p.selectOption('#inst-feb9','가능');await p.selectOption('#inst-feb10','조율필요');
    assert.ok(await p.isHidden('#err-inst-feb10'));
    assert.notEqual(await p.getAttribute('#inst-feb9','aria-invalid'),'true');
    await shot(p,'trainer');
    const txt=await send(p,posts);
    const form=first4(txt);
    assert.equal(form.kind,'강사1기');assert.equal(form.date,'2027-01-12');
    assert.equal(form.f9,'가능');assert.equal(form.f10,'조율필요');
    assert.match(txt,/132만원/);assert.match(txt,/2월10일대체 조율필요/);
    assert.doesNotMatch(txt,/주간반복업무/);
  });
  await t.test('신청 조건과 연락처 형식, 직접 동의 검증',async t=>{
    const {p,posts}=await visit(t);
    await p.click('#submit-btn');assert.ok(await p.isVisible('#form-error'));
    await p.selectOption('#o3-biz','기타');await p.check('#o3-d209');
    await p.fill('#o3-task','연락 010-0000-0000');
    await p.selectOption('#o3-sched','가능');
    for(const id of ['o3-reqdates','o3-confirm','clean-check'])await p.check('#'+id);
    await p.fill('#email','practice@example.invalid');
    for(const v of ['연락 010-0000-0000','고객 연락 010 - 1234 - 5678','02-1234-5678 상담','010.1234.5678 주문 확인','a@example.invalid 주소']){
      await p.fill('#o3-task',v);await p.click('#submit-btn');
      assert.ok(await p.isVisible('#err-o3-task'),v);
    }
    await p.fill('#o3-task','매주 고객 문의 검토');
    await p.click('#submit-btn');
    assert.ok(await p.isVisible('#err-consent'));
    assert.ok((await p.textContent('label[for=consent]')).includes(await p.inputValue('#consent')));
    await p.check('#consent');
    for(const email of ['owner@example..com','owner@example.com,']){
      await p.fill('#email',email);await p.click('#submit-btn');
      assert.ok(await p.isVisible('#err-email'));
    }
    assert.equal(posts.length,0);
  });
  await t.test('한국 시각 기준 마감 시각과 신청 도중 마감',async t=>{
    const {p,posts}=await visit(t,close1-1);
    await p.check('#pick-instructor');
    await p.clock.setFixedTime(new Date(close1));
    await p.evaluate(()=>document.querySelector('#apply').requestSubmit());
    assert.ok(await p.isDisabled('#pick-instructor'));
    await p.check('#pick-owner1');assert.ok(await p.isEnabled('#submit-btn'));
    await p.clock.setFixedTime(new Date(close2));
    await p.evaluate(()=>document.querySelector('#apply').requestSubmit());
    assert.ok(await p.isHidden('#apply'));assert.ok(await p.isVisible('#all-closed-box'));
    assert.equal(posts.length,0);
    assert.ok(await (await visit(t,close2-1)).p.isVisible('#apply'));
    const closed=(await visit(t,close2)).p;
    assert.ok(await closed.isHidden('#apply'));
    for (const id of ['owner3','owner1','instructor'])assert.ok(await closed.isVisible('#detail-'+id));
  });
  await t.test('자바스크립트가 꺼지면 안내만 표시',async t=>{
    const {p}=await visit(t,start,320,false);
    assert.ok(await p.isHidden('#apply'));
    assert.ok(await p.isDisabled('#submit-btn'));
  });
  await t.test('뒤로 돌아오면 앞 신청자의 주소와 답변, 대기와 동의를 지운다',async t=>{
    const {p,posts}=await visit(t);
    await p.check('#pick-owner1');
    await p.selectOption('#o1-biz','카페');
    await p.fill('#o1-task','가상 답변');
    await p.check('#o1-confirm');await p.check('#o1-d223');await p.check('#waitlist');
    await answer(p);
    await p.evaluate(()=>{
      window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
      window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
    });
    for (const id of ['email','o1-task','entry-body'])assert.equal(await p.inputValue('#'+id),'',id);
    for (const id of ['consent','clean-check','waitlist','o1-confirm','o1-d223'])assert.equal(await p.isChecked('#'+id),false,id);
    await p.click('#submit-btn');
    assert.equal(posts.length,0);
    assert.ok(await p.isVisible('#form-error'));
  });
  await t.test('처리방침을 별도 탭에서 확인해도 작성하던 내용과 일정은 남는다',async t=>{
    const {p,posts}=await visit(t);
    await p.check('#pick-instructor');
    await p.fill('#inst-guide','정산을 도와주는 예시');
    await p.selectOption('#inst-feb9','가능');
    const link=p.locator('a[href="/privacy/#website-contact"]').first();
    assert.equal(await link.getAttribute('target'),'_blank');
    assert.match(await link.getAttribute('rel'),/noopener/);
    await p.context().route('**/privacy/**',route=>route.fulfill({contentType:'text/html',body:'<title>개인정보 처리방침</title>'}));
    const other=p.context().waitForEvent('page',{timeout:6000});
    await link.click();
    const policy=await other;await policy.waitForLoadState('domcontentloaded');
    assert.equal(await policy.evaluate(()=>window.opener),null);
    await policy.close();
    assert.equal(await p.inputValue('#inst-guide'),'정산을 도와주는 예시');
    assert.equal(await p.inputValue('#inst-feb9'),'가능');
    assert.equal(posts.length,0);
  });
  await t.test('입력 중 지연 표시와 복원 동작을 구분하고 제출 지연 시 중복 전송하지 않는다',async t=>{
    const {p,posts}=await visit(t);
    await p.check('#pick-owner1');
    await p.selectOption('#o1-biz','꽃집');
    await p.check('#o1-d223');await p.fill('#o1-task','일별 재고');
    await p.selectOption('#o1-sched','가능');
    await p.check('#o1-confirm');await p.check('#waitlist');await answer(p);
    await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:false})));
    assert.ok(await p.isChecked('#waitlist'));assert.ok(await p.isChecked('#consent'));
    await p.evaluate(()=>{
      const timeout=window.setTimeout.bind(window);
      window.setTimeout=(fn,n,...args)=>timeout(fn,n===9000?1:n,...args);
      window.testCount=0;
      HTMLFormElement.prototype.submit=function(){window.testCount++};
    });
    await p.click('#submit-btn');
    await p.waitForFunction(()=>!document.querySelector('#form-error').hidden);
    assert.ok(await p.isDisabled('#submit-btn'));
    await p.evaluate(()=>document.querySelector('#apply').requestSubmit());
    assert.equal(await p.evaluate(()=>window.testCount),1);
    assert.equal(posts.length,0);
  });
  await t.test('세 직행 주소는 다른 과정의 응답이나 동의를 담지 않는다', async t=>{
    const {p,posts}=await visit(t);
    for (const [query,expected] of [['owner1','owner1'],['instructor','instructor'],['owner3','owner3'],['constructor','owner3'],['instructor&course=owner1','owner3']]){
      await p.goto(entry+'?course='+query+'#apply-start');
      assert.equal(await p.locator('input[name=ui_course]:checked').inputValue(),expected);
      assert.equal(await p.isChecked('#consent'),false);
      assert.equal(await p.inputValue('#email'),'');
      assert.equal(await p.inputValue('#entry-body'),'');
    }
    assert.equal(posts.length,0);
  });
  await t.test('마감한 강사 직행 주소에서 사장님 신청서로 바꾸지 않는다',async t=>{
    const {p}=await visit(t,close1+1000);
    await p.goto(entry+'?course=instructor#apply-start');
    assert.ok(await p.isChecked('#pick-instructor'));
    assert.ok(await p.isDisabled('#submit-btn'));
    assert.ok(await p.isVisible('#deadline-notice'));
    await p.check('#pick-owner1');
    assert.ok(await p.isEnabled('#submit-btn'));
  });
  for(const width of [390,1440])await t.test('가입 없는 30분 체험과 신청 분리 '+width,async t=>{
    const {p,posts}=await visit(t,start,width);
    await p.goto(entry+'#trial');
    assert.equal(await p.locator('#trial textarea').count(),2);
    assert.equal(await p.locator('#trial textarea[name], #apply textarea[id^=trial-]').count(),0);
    assert.equal(await p.locator('#trial details[open]').count(),0);
    assert.match(await p.locator('#trial').innerText(),/가상/);
    const retry=p.locator('#trial li').filter({has:p.locator('#trial-again')});
    assert.doesNotMatch(await retry.locator('details').first().textContent(),/검토 후보/);
    assert.match(await retry.locator('details').last().textContent(),/검토 후보/);
    assert.match(await p.locator('#trial').innerText(),/개인 메모에 직접 복사/);
    assert.equal(await p.locator('.trial-prompt[tabindex], .trial-prompt[aria-labelledby]').count(),0);
    await p.fill('#trial-first','체험 내용은 보내지 않습니다');
    await p.locator('#trial summary').first().click();
    await shot(p,'trial');
    const prior=p.url();
    for(const modifier of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},{button:1}]){
      // 기본 탐색만 마지막에 막고, 체험 화면 자체가 새 탭 요청을 가로챘는지 확인한다.
      const handled=await p.locator('#trial a[href*="course=instructor"]').evaluate((link,modifier)=>{
        let blocked;
        window.addEventListener('click',e=>{blocked=e.defaultPrevented;e.preventDefault()},{once:true});
        link.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,...modifier}));
        return blocked;
      },modifier);
      assert.equal(handled,false);
      assert.equal(p.url(),prior);
    }
    await p.locator('#trial a[href*="course=instructor"]').click();
    assert.ok(await p.isChecked('#pick-instructor'));
    assert.ok(!await p.isChecked('#consent'));
    assert.equal(await p.inputValue('#trial-first'),'체험 내용은 보내지 않습니다');
    assert.equal(posts.length,0);
  });
});
