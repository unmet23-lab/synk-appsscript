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
const {read:intake}=createRequire(import.meta.url)('../../tools/academy-cohort/intake.cjs');
const start='2026-12-15T14:00:00+09:00';
// 1기 마감은 아직 정하지 않아 화면의 data-close 값이 비어 있다. 마감 동작은 이 시각을 시험에서만 넣어 확인한다.
const ends=['2026-12-27T18:00:00+09:00','2026-12-30T18:00:00+09:00'];
const [close1,close2]=ends.map(x=>Date.parse(x));
function closing(html){
  const out=html.replace('data-close-instructor=""','data-close-instructor="'+ends[0]+'"').replace('data-close-owner=""','data-close-owner="'+ends[1]+'"');
  assert.equal(ends.filter(x=>out.includes('="'+x+'"')).length,2,'마감 값을 넣을 자리');
  return out;
}
// 바꾸기 전 일정이다. 화면과 신청 글에 다시 나오면 안 된다.
const old=/1월 (5|12|19|26)일|12월 (27|30)일|2월 (9|10|16|23)일|3월 (2|9|16|30)일|20\d\d-\d\d-\d\d/;
test('세 과정의 1기 사전 신청',async t=>{
  let browser;
  try {browser=await chromium.launch({channel:'chrome'});}
  catch{try{browser=await chromium.launch();}catch(e){
    if(/not found|doesn.t exist|not installed/i.test(e.message))return t.skip('Chromium이 필요합니다.');
    throw e;
  }}
  t.after(()=>browser.close());
  if(out)fs.mkdirSync(out,{recursive:true});
  async function visit(t,time=start,width=390,js=true,parent=false,close=false){
    const p=await browser.newPage({viewport:{width,height:width<=480?844:1000},timezoneId:'America/New_York',locale:'ko-KR',serviceWorkers:'block',javaScriptEnabled:js});
    const posts=[],errors=[];
    p.setDefaultTimeout(8500);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('response',res=>{if(res.status()>=400)errors.push(res.status()+' '+res.url())});
    p.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,125))});
    t.after(async()=>{await p.close();assert.deepEqual(errors,[])});
    await p.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      if(req.method()==='POST'){
        posts.push({url:req.url(),data:req.postData()});
        return route.fulfill({contentType:'text/html',body:'<title>test receipt</title>'});
      }
      if(url.origin!==base || req.method()!=='GET'){
        errors.push(url.origin);return route.abort();
      }
      const shut=close && url.origin+url.pathname===entry;
      if(live){
        if(!shut)return route.continue();
        const response=await route.fetch();
        return route.fulfill({response,body:closing(await response.text())});
      }
      const rel=url.pathname.slice(1)+(url.pathname.endsWith('/')?'index.html':'');
      let file=path.resolve(site||root,rel);
      if(!file.startsWith(path.resolve(site||root)+path.sep))return route.abort();
      // 방문 모듈만 공개 저장소에서 공급한다. 강사 그림은 검사 대상 사이트의 경로에서 직접 읽는다.
      // 공개판과 별도 사본은 실제 파일이 없으면 다른 자산처럼 실패해야 한다.
      if(!site && req.resourceType()==='script' && url.href===base+visitAsset && !fs.existsSync(file)){
        return route.fulfill({contentType:'text/javascript',body:'export {}'});
      }
      const candidate=['assets/v11/d/t-yuho.webp','ai/owners/index.html','ai/owners/first/index.html','ai/owners/first/app.js','ai/owners/first/style.css','ai/owners/first/prepare.js','ai/owners/first/prepare.css'].includes(rel);
      if(!fs.existsSync(file)&&!candidate)file=path.resolve(root,rel);
      if(!fs.existsSync(file)||(!file.startsWith(root)&&!file.startsWith(path.resolve(site||root)+path.sep))){
        errors.push(rel);return route.fulfill({status:404});
      }
      if(shut)return route.fulfill({contentType:'text/html; charset=utf-8',body:closing(fs.readFileSync(file,'utf8'))});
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
    assert.doesNotMatch(txt,old);
    // 화면이 보낸 글을 접수 도구가 그대로 읽어 날짜 없는 1기 신청으로 등록할 수 있어야 한다.
    const got=intake({id:'inq_check',responseId:'response-check',revision:1,status:'new',submittedAt:'2026-12-24T03:00:00Z',message:txt,email:'practice@example.invalid',
      type:fields.get('entry.1425474537'),consent:fields.get('entry.1000387687'),classification:{isTest:false,category:'shift-lecture',reviewNeeded:false}},Date.parse('2026-12-24T04:00:00Z'));
    assert.ok(got?.pre,'접수 도구가 읽지 못한 신청 글\n'+txt);
    assert.deepEqual([got.r.dates,got.r.date],[[],'']);
    return txt.replaceAll('\r','');
  }
  await t.test('마감을 정하기 전에는 언제 열어도 세 과정을 받고 옛 일정이 보이지 않는다',async t=>{
    for(const [time,width] of [[start,390],[close1,1440],[close2+1000,390],['2027-01-31T23:59:00+09:00',1440]]){
      const {p,posts}=await visit(t,time,width);
      assert.ok(await p.isVisible('#apply'));assert.ok(await p.isHidden('#all-closed-box'));
      assert.ok(await p.isHidden('#deadline-notice'));
      for(const kind of ['owner3','owner1','instructor']){
        await p.check('#pick-'+kind);
        assert.ok(await p.isEnabled('#submit-btn'),kind);
        // 공고 마감처럼 수업 내용에 나오는 말은 그대로 둔다.
        assert.doesNotMatch(await p.innerText('#detail-'+kind),/(신청|모집)[^.]{0,20}마감|마감(했|되었)습니다/);
        assert.doesNotMatch(await p.innerText('#course-summary'),old);
      }
      assert.doesNotMatch(await p.innerText('#pick-instructor-meta'),/마감/);
      assert.doesNotMatch(await p.innerText('.course-board'),/마감/);
      const words=(await p.locator('body').innerText()).replaceAll(/[ \u00a0]+/g,' ');
      assert.doesNotMatch(words,old);assert.doesNotMatch(words,/\[\[/);
      assert.match(await p.innerText('.board-sec'),/2027년 2월/);
      assert.equal(posts.length,0);
    }
  });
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
  for(const width of [320,390,1440])await t.test('강사 소개와 10문항, 업종별 과정 추천과 신청 보존 '+width,async t=>{
    const {p,posts}=await visit(t,start,width);
    const click=s=>p.locator(s).evaluate(e=>e.click());
    const goto=async id=>{
      await p.evaluate(v=>{location.hash=v},id);
      await p.waitForSelector('#'+id+'-show',{state:'visible'});
    };
    assert.match(await p.innerText('#mentor'),/양유호/);
    const profile=p.locator('#mentor img');
    await profile.scrollIntoViewIfNeeded();
    await profile.evaluate(img=>img.decode());
    assert.ok(await profile.isVisible(),'강사 그림이 표시되어야 합니다.');
    await goto('teacher-check');
    await click('#teacher-check-show');
    assert.equal(await p.locator('#teacher-check [data-missing]').count(),10);
    await click('#pr-t1-yes');
    assert.equal(await p.locator('#teacher-check [data-missing]').count(),9);
    assert.equal(await p.getAttribute('#pr-t10-yes','aria-invalid'),'true');
    assert.ok(await p.innerText('#teacher-check-error'));
    assert.match(await p.innerText('#teacher-check'),/기록과 결과물/);
    for(let i=2;i<=10;i++)await click('#pr-t'+i+'-yes');
    assert.equal(await p.innerText('#teacher-check-error'),'');
    await click('#pr-t10-no');
    await click('#teacher-check-show');
    const link=id=>p.locator('#'+id+'-check-result .pr-apply a');
    assert.equal(await link('teacher').getAttribute('data-course'),'instructor');
    const courseLink=async (id,kind)=>{
      const url=new URL(await link(id).getAttribute('href'),p.url());
      assert.equal(url.origin,base);
      assert.equal(url.hash,'#apply-start');
      assert.deepEqual(url.searchParams.getAll('course'),[kind]);
    };
    await courseLink('teacher','instructor');
    await shot(p,'teacher');
    await click('#pr-t1-no');
    await click('#teacher-check-show');
    assert.equal(await link('teacher').count(),0);
    await click('#teacher-check-reset');
    assert.equal(await p.locator('#teacher-check input:checked').count(),0);
    await goto('owner-check');
    const names=s=>p.locator(s+' option').evaluateAll(els=>els.slice(1).map(x=>x.textContent.trim()));
    assert.deepEqual(await names('#pr-shop'),await names('#o1-biz'));
    assert.deepEqual(await names('#pr-shop'),await names('#o3-biz'));
    await p.selectOption('#pr-shop','0');
    await p.selectOption('#pr-job','0');
    for(const k of ['working','willing','first','one','three'])await click('#pr-'+k+'-yes');
    const expect=async kind=>{
      await click('#owner-check-show');
      if(kind){
        assert.equal(await link('owner').getAttribute('data-course'),kind);
        await courseLink('owner',kind);
      }
      else assert.equal(await link('owner').count(),0);
    };
    await expect('owner1');
    await p.selectOption('#pr-shop','');await expect(null);
    assert.match(await p.innerText('#owner-check-error'),/목록|선택|골라/);
    await p.selectOption('#pr-shop','3');await expect('owner1');
    assert.match(await p.innerText('#owner-check-result'),/꽃집/);
    await shot(p,'owner');
    await click('#pr-first-no');await expect('owner3');
    await click('#pr-working-no');await expect(null);
    await click('#pr-working-yes');await click('#pr-first-yes');await click('#pr-three-no');
    for(const job of ['1','2','3','custom']){
      await p.selectOption('#pr-job',job);await expect(null);
    }
    await p.selectOption('#pr-job','0');await expect('owner1');
    const direct=await link('owner').getAttribute('href');
    await p.goto(new URL(direct,p.url()).href);
    assert.ok(await p.isChecked('#pick-owner1'));
    await p.goto(entry);
    await goto('owner-check');
    await p.selectOption('#pr-shop','0');await p.selectOption('#pr-job','0');
    for(const k of ['working','willing','first','one','three'])await click('#pr-'+k+'-yes');
    await expect('owner1');
    await p.fill('#o3-task','이전에 작성한 신청 내용');
    await p.check('#consent');
    await click('#owner-check-result .pr-apply a');
    assert.ok(await p.isChecked('#pick-owner3'));
    assert.ok(await p.isChecked('#consent'));
    assert.equal(await p.inputValue('#o3-task'),'이전에 작성한 신청 내용');
    assert.equal(posts.length,0);
  });
  await t.test('열어 둔 진단도 한국 시간 마감에 신청 권유와 링크를 거둔다',async t=>{
    const {p,posts}=await visit(t,start,390,true,false,true);
    await p.goto(entry+'#teacher-check');
    for(let i=1;i<=10;i++)await p.locator('#pr-t'+i+'-yes').evaluate(el=>el.click());
    await p.click('#teacher-check-show');
    const selector='#teacher-check-result';
    assert.equal(await p.locator(selector+' .pr-apply a').count(),1);
    await p.clock.setFixedTime(new Date(close1));
    await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
    assert.equal(await p.locator(selector+' .pr-apply a').count(),0);
    assert.doesNotMatch(await p.innerText(selector),/마감 전/);
    assert.match(await p.innerText(selector),/마감/);
    assert.equal(posts.length,0);
  });
  await t.test('휴대폰에서 진단으로 1회반 선택 후 합성 접수, 진단 답변은 전송 제외',async t=>{
    const {p,posts}=await visit(t);
    await p.goto(entry+'?via=agency&from=ac1-agency#owner-check');
    await p.selectOption('#pr-shop','2');await p.selectOption('#pr-job','0');
    for(const k of ['working','willing','first','one','three'])await p.locator('#pr-'+k+'-yes').evaluate(e=>e.click());
    await p.click('#owner-check-show');
    const dest=new URL(await p.getAttribute('#owner-check-result .pr-apply a','href'),p.url());
    assert.equal(dest.searchParams.get('via'),'agency');
    assert.equal(dest.searchParams.get('from'),'ac1-agency');
    await p.click('#owner-check-result .pr-apply a');
    assert.ok(await p.isChecked('#pick-owner1'));
    await p.selectOption('#o1-biz','꽃집');
    await p.fill('#o1-task','꽃다발 재고 대조');
    await p.selectOption('#o1-sched','불가');
    await p.check('#o1-confirm');await p.check('#waitlist');await answer(p);
    const txt=await send(p,posts);
    assert.equal(first4(txt).kind,'사장님1회');assert.ok(first4(txt).wait);
    assert.doesNotMatch(txt,/pr-shop|pr-job|pr-working|진단 결과/);
  });
  for(const width of [390,1440]) await t.test('3회반을 날짜 없이 사전 신청 '+width,async t=>{
    const {p,posts}=await visit(t,start,width);
    await p.selectOption('#o3-biz','카페');
    await p.fill('#o3-task','매주 주문 확인\n대기 미희망');
    await p.selectOption('#o3-sched','모름');
    for(const id of ['o3-confirm','waitlist'])await p.check('#'+id);
    await answer(p);
    await shot(p,'three');
    const txt=await send(p,posts);
    const r=first4(txt);
    assert.equal(r.kind,'사장님3회');
    assert.deepEqual(r.dates,[]);
    assert.equal(txt.split('\n')[1],'가능일 '+C.undated);
    assert.equal(r.wait,true);assert.equal(r.shop,'카페');
    assert.doesNotMatch(txt,/\n대기 미희망/);
    assert.throws(()=>C.parse(txt));
  });
  for(const width of [320,390,1440])await t.test('1회반으로 전환하면 앞 과정 자료는 보내지 않는다 '+width,async t=>{
    const {p,posts}=await visit(t,start,width);
    for(const id of ['waitlist','clean-check','consent'])await p.check('#'+id);
    await p.fill('#o3-task','이전과정만의문장');
    await p.check('#pick-instructor');
    for(const id of ['waitlist','clean-check','consent'])assert.ok(!await p.isChecked('#'+id));
    await p.fill('#inst-result','이전결과물');
    await p.check('#pick-owner1');
    await p.selectOption('#o1-biz','꽃집');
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
    assert.deepEqual(r.dates,[]);
    assert.equal(r.wait,false);
    assert.doesNotMatch(txt,/이전과정|이전결과|자동실행/);
  });
  for(const width of [390,1440])await t.test('강사 12주 조건 확인과 사전 신청 '+width,async t=>{
    const {p,posts}=await visit(t,close1-1,width);
    await p.check('#pick-instructor');
    for(const id of ['target','result','dates','fix','guide'])await p.fill('#inst-'+id,'가상 자료로 매주 정산표 맞추기');
    await answer(p);
    await p.click('#submit-btn');
    assert.ok(await p.isVisible('#form-error'));assert.ok(await p.isVisible('#err-inst-confirm'));
    assert.equal(posts.length,0);
    await p.check('#inst-confirm');
    await shot(p,'trainer');
    const txt=await send(p,posts);
    const form=first4(txt);
    assert.equal(form.kind,'강사1기');assert.equal(form.date,'');assert.deepEqual(form.dates,[]);
    assert.match(txt,/132만원 유료 과정 2027년 2월 시작/);
    assert.doesNotMatch(txt,/주간반복업무|2월9일|2월10일|시연희망/);
  });
  await t.test('신청 조건과 연락처 형식, 직접 동의 검증',async t=>{
    const {p,posts}=await visit(t);
    await p.click('#submit-btn');assert.ok(await p.isVisible('#form-error'));
    await p.selectOption('#o3-biz','기타');
    await p.fill('#o3-task','연락 010-0000-0000');
    await p.selectOption('#o3-sched','가능');
    for(const id of ['o3-confirm','clean-check'])await p.check('#'+id);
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
    const {p,posts}=await visit(t,close1-1,390,true,false,true);
    await p.check('#pick-instructor');
    await p.clock.setFixedTime(new Date(close1));
    await p.evaluate(()=>document.querySelector('#apply').requestSubmit());
    assert.ok(await p.isDisabled('#pick-instructor'));
    await p.check('#pick-owner1');assert.ok(await p.isEnabled('#submit-btn'));
    await p.clock.setFixedTime(new Date(close2));
    await p.evaluate(()=>document.querySelector('#apply').requestSubmit());
    assert.ok(await p.isHidden('#apply'));assert.ok(await p.isVisible('#all-closed-box'));
    assert.equal(posts.length,0);
    assert.ok(await (await visit(t,close2-1,390,true,false,true)).p.isVisible('#apply'));
    const closed=(await visit(t,close2,390,true,false,true)).p;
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
    await p.check('#o1-confirm');await p.check('#waitlist');
    await answer(p);
    await p.evaluate(()=>{
      window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
      window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
    });
    for (const id of ['email','o1-task','entry-body'])assert.equal(await p.inputValue('#'+id),'',id);
    for (const id of ['consent','clean-check','waitlist','o1-confirm'])assert.equal(await p.isChecked('#'+id),false,id);
    await p.click('#submit-btn');
    assert.equal(posts.length,0);
    assert.ok(await p.isVisible('#form-error'));
  });
  await t.test('처리방침을 별도 탭에서 확인해도 작성하던 내용은 남는다',async t=>{
    const {p,posts}=await visit(t);
    await p.check('#pick-instructor');
    await p.fill('#inst-guide','정산을 도와주는 예시');
    await p.selectOption('#source-pick','창업 모임');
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
    assert.equal(await p.inputValue('#source-pick'),'창업 모임');
    assert.equal(posts.length,0);
  });
  await t.test('입력 중 지연 표시와 복원 동작을 구분하고 제출 지연 시 중복 전송하지 않는다',async t=>{
    const {p,posts}=await visit(t);
    await p.check('#pick-owner1');
    await p.selectOption('#o1-biz','꽃집');
    await p.fill('#o1-task','일별 재고');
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
    const {p}=await visit(t,close1+1000,390,true,false,true);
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
