// node --test experiences/synk-home-v2/owner-desk.test.mjs
// 테스트용 업무만 사용한다. 외부 전송이나 신청서 제출은 가로막는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { start } from './serve.mjs';

const pages = ['home','profile','order','leads','quote','cash','promo','site','grants','reviews','guide','care'];
const desk = '/ai/owners/desk/';
const shots = process.env.OWNER_DESK_SHOTS;
const live = process.env.OWNER_DESK_LIVE === '1';
async function capture(p, id) {
  if (!shots) return;
  fs.mkdirSync(shots,{recursive:true});
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({path:path.join(shots,id+'-'+p.viewportSize().width+'.png'), animations:'disabled'});
}

test('사장님 업무실', {timeout:200000}, async t => {
  let browser;
  try {browser=await chromium.launch({channel:'chrome'});}
  catch (chromeError) {
    try {browser=await chromium.launch();}
    catch (error) {
      // 신청서 시험과 같이, 브라우저가 없는 일꾼에서는 이 PC의 재시험으로 넘긴다.
      const missing = e => /not found|doesn.t exist|not installed|is not found/i.test(e.message);
      if (!live && missing(chromeError) && missing(error)) return t.skip('Chromium이 필요합니다.');
      throw error;
    }
  }
  t.after(()=>browser.close());
  const server = live ? null : await start(0);
  if(server) t.after(()=>server.close());
  const origin=live?'https://synk.im':'http://127.0.0.1:'+server.address().port;
  async function visit(t,width=390,id='home',init=null,hasTouch=false){
    const context=await browser.newContext({viewport:{width,height:width===1440?900:844},hasTouch,serviceWorkers:'block',
      reducedMotion:'reduce',timezoneId:'America/New_York',locale:'ko-KR',permissions:['clipboard-read','clipboard-write']});
    const p=await context.newPage();
    const errors=[];
    p.setDefaultTimeout(live?20000:6500);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    p.on('response',r=>{if(r.status()>=400)errors.push([r.url(),r.status()])});
    await context.route('**/*',route=>{
      const req=route.request(), u=new URL(req.url());
      if(['blob:','data:','file:'].includes(u.protocol))return route.continue();
      if(u.origin!==origin||req.method()!=='GET'||u.search.includes('OWNER_TEST')){
        errors.push([req.method(),u.pathname]);return route.abort();
      }
      return route.continue();
    });
    t.after(async()=>{await context.close();assert.deepEqual(errors,[]);});
    if(init)await p.addInitScript(init);
    if (id) await p.goto(origin+desk+'#'+id);
    else await p.goto(origin+'/ai/owners/');
    return p;
  }
  async function bounds(p, screen){
    await p.evaluate(()=>document.fonts.ready);
    const bad=await p.evaluate(()=>[...document.querySelectorAll('body,main,section,button,label,h1,h2,p,input,select,textarea,pre,.output')]
      .filter(n=>n.clientWidth&&!(n.id==='page-title'&&getComputedStyle(n.parentElement).clip!=='auto'&&n.parentElement.clientWidth===1)&&n.scrollWidth>n.clientWidth+3&&getComputedStyle(n).overflowX!=='auto'&&!n.matches('input,select,textarea'))
      .map(n=>[n.tagName,n.className,n.scrollWidth,n.clientWidth]));
    assert.deepEqual(bad,[],screen);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),p.viewportSize().width);
  }
  async function jump(p,id){
    await p.evaluate(id=>{location.hash=id;},id);
    await p.waitForFunction(id=>!!document.querySelector('h1')&&location.hash==='#'+id,id);
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  }
  for(const width of [1440,390]){
    await t.test('신청 페이지에서 들어와 열두 화면을 오간다 '+width,async t=>{
      const p=await visit(t,width,null);
      await capture(p,'entry');
      await p.locator('a[href="/ai/owners/desk/"]').first().click();
      await p.waitForURL(origin+desk+'*');
      const photo=p.locator('img[src="/assets/v13/img/path-cafe-vr.webp"]');
      await photo.waitFor({state:'visible'});
      assert.deepEqual(await photo.evaluate(async img=>{
        await img.decode();
        return [img.decoding,img.naturalWidth,img.naturalHeight];
      }),['sync',1920,1080], '업무실 대표 사진의 표시 시점과 원본 크기');
      const titles=new Set();
      for(const id of pages){
        await jump(p,id);
        titles.add(await p.locator('h1').first().innerText());
        await capture(p,id);
        await bounds(p,id);
      }
      assert.equal(titles.size,12);
      assert.equal(await p.evaluate(()=>localStorage.length),0);
    });
  }
  const action=(p,name)=>p.locator('[data-action="'+name+'"]').first();
  await t.test('지원사업 세 건의 일정과 조건, 공고를 바꾸면 결과 초기화', async t=>{
    const p=await visit(t,390,'grants');
    await action(p,'fill-sample').click();
    await action(p,'analyze').click();
    const result=p.locator('.result').first();
    assert.match(await result.innerText(),/예산 소진/);
    assert.match(await result.innerText(),/마포구/);
    await bounds(p,'지원사업 결과');
    await p.locator('#grants-raw').fill('지원대상 서울 소상공인\n접수기간은 2027년 2월 8일부터 시작합니다.');
    assert.equal(await action(p,'copy-result').isVisible(),false);
    await action(p,'analyze').click();
    assert.match(await result.innerText(),/미확인|확정 불가/);
  });
  await t.test('익명 리뷰 분석 후 입력을 바꾸면 이전 답장은 복사되지 않는다',async t=>{
    const p=await visit(t,1440,'reviews');
    await p.locator('#reviews-raw').fill('포장이 불편해요\n포장이 불편하고 너무 늦어요\n친절하고 맛있어요');
    await action(p,'analyze').click();
    const content=await p.locator('.result').first().innerText();
    assert.match(content,/포장/);
    await action(p,'copy-all').click();
    assert.match(await p.evaluate(()=>navigator.clipboard.readText()),/포장/);
    await p.locator('#reviews-raw').fill('');
    assert.equal(await action(p,'copy-all').isVisible(),false);
  });
  async function receive(p,locator) {
    const [d]=await Promise.all([p.waitForEvent('download'),locator.click()]);
    assert.equal(await d.failure(),null);
    return {name:d.suggestedFilename(),bytes:fs.readFileSync(await d.path())};
  }
  await t.test('직원 교육표를 체크하고 매뉴얼로 내려받는다',async t=>{
    const p=await visit(t,390,'guide');
    await action(p,'fill-sample').click();
    const title=await p.locator('#guide-title').inputValue();
    await action(p,'generate').click();
    const step=p.locator('.result input[type=checkbox]').first();
    await step.check();
    assert.ok(await step.isChecked());
    const d=await receive(p,action(p,'download-manual'));
    assert.match(d.name,/\.txt$/);
    assert.ok(d.bytes.toString().includes(title));
    await bounds(p,'직원 교육표');
  });
  await t.test('상품 사진 한 장과 다섯 채널 홍보글, 포스터 실물 크기, 수정 후 재생성',async t=>{
    const p=await visit(t,390,'promo');
    await p.locator('#p-fill-example').click();
    const pic=await p.locator('.brand-logo').first().screenshot();
    await p.locator('#p-photo').setInputFiles({name:'sample.png',mimeType:'image/png',buffer:pic});
    await p.locator('#p-photo-clear').waitFor({state:'visible'});
    await p.locator('#p-generate').click();
    await p.locator('#p-copy-all').click();
    const txt=await p.evaluate(()=>navigator.clipboard.readText());
    for(const re of [/인스타/,/블로그/,/당근/,/카카오/,/숏폼/])assert.match(txt,re);
    const d=await receive(p,p.locator('#p-download-poster'));
    assert.match(d.name,/\.png$/);
    assert.deepEqual([d.bytes.readUInt32BE(16),d.bytes.readUInt32BE(20)],[1080,1350]);
    await bounds(p,'홍보글');
    await p.locator('#p-price').fill('15000');
    assert.equal(await p.locator('#p-download-poster').isVisible(),false);
  });
  await t.test('가게 홈페이지를 저장하고 독립 파일에서 예약 요청을 만들되 보내지 않는다',async t=>{
    const p=await visit(t,1440,'site');
    await p.locator('#s-fill-example').click();
    await p.locator('#s-shop').fill('OWNER_TEST 가게');
    await p.locator('#s-url').fill('https://example.org/booking');
    await p.locator('#s-email').fill('shop@example.org');
    await p.locator('#s-confirm-public').check();
    await p.locator('#s-generate').click();
    const d=await receive(p,p.locator('#s-download'));
    assert.match(d.name,/\.html$/);
    const html=d.bytes.toString();
    assert.match(html,/OWNER_TEST 가게/);
    const q=await p.context().newPage();
    const errors=[];
    q.on('pageerror',err=>errors.push(err.message));
    await q.setContent(html);
    await q.locator('#res-guest').fill('연습 손님');
    await q.locator('#res-date').fill('2020-01-01');
    await q.locator('#res-build').click();
    assert.equal(await q.locator('#res-box').isVisible(),false);
    await q.locator('#res-date').fill('2099-11-22');
    await q.locator('#res-build').click();
    assert.match(await q.locator('#res-text').innerText(),/연습 손님/);
    assert.equal(await q.locator('#res-confirm').isChecked(),false);
    assert.deepEqual(errors,[]);
    await q.close();
    await p.locator('#s-shop').fill('변경');
    assert.equal(await p.locator('#s-download').isVisible(),false);
  });
  await t.test('잔량 8개와 초과 4개, 마감 시각부터 주문 제한', async t=>{
    const p=await visit(t,390,'order');
    await action(p,'fill-sample').click();
    await action(p,'check').click();
    const result=p.locator('.result').first();
    assert.match(await result.innerText(),/8\s*개/);
    assert.match(await result.innerText(),/4\s*개/);
    await action(p,'copy-reply').click();
    assert.match(await p.evaluate(()=>navigator.clipboard.readText()),/8\s*개/);
    await capture(p,'remainder');
    await p.locator('#ord-req').fill('1');
    await p.locator('#ord-inquired').fill('10:00');
    await action(p,'check').click();
    await action(p,'copy-reply').click();
    assert.match(await p.evaluate(()=>navigator.clipboard.readText()),/마감/);
    await p.locator('#ord-conf').fill('');
    await action(p,'check').click();
    assert.equal(await action(p,'copy-reply').isVisible(),false);
  });
  await t.test('견적 합계와 고객별 재확인 건을 연결하고 중복 없이 처리한다',async t=>{
    const p=await visit(t,1440,'quote');
    for(const [key,value] of [['name','도시락'],['qty','20'],['price','9000']]){
      await p.locator('input[data-field="'+key+'"]').first().fill(value);
    }
    await action(p,'calc').click();
    const d=await receive(p,action(p,'download-doc'));
    assert.match(d.bytes.toString(),/180,000/);
    await p.locator('#qt-lead-alias').fill('연습거래처');
    await p.locator('#qt-lead-follow').fill('2099-10-11');
    await action(p,'save-lead').click();
    await action(p,'go-leads').click();
    await p.locator('#ld-alias').waitFor();
    assert.match(await p.locator('main').innerText(),/연습거래처/);
    await p.locator('#ld-alias').fill('제외대상');
    await p.locator('#ld-follow').fill('2099-10-12');
    await p.locator('#ld-excluded').check();
    await action(p,'add-lead').click();
    assert.match(await p.locator('main').innerText(),/제외대상/);
    await p.reload();
    assert.doesNotMatch(await p.locator('main').innerText(),/연습거래처|제외대상/);
  });
  await t.test('지출 빈칸을 0원으로 간주하지 않고 실제 적자를 계산한다',async t=>{
    const p=await visit(t,390,'cash');
    await p.locator('#cs-sales').fill('38000');
    await p.locator('#cs-expense').fill('');
    await action(p,'save-cash').click();
    const result=p.locator('.result').first();
    assert.doesNotMatch(await result.innerText(),/38,000/);
    await p.locator('#cs-expense').fill('42000');
    await action(p,'save-cash').click();
    assert.match(await result.innerText(),/4,000/);
    assert.match(await result.innerText(),/적자|[-−]\s*4,000/);
  });
  await t.test('진단한 주제 복사와 세 가지 업무 추천, 선택한 도구로 바로 이동',async t=>{
    const p=await visit(t,390);
    if(await p.locator('#try-order').count())await p.locator('#try-order summary').click();
    await p.locator('#home-demo-qty').fill('11');
    const qs=p.locator('main select');
    assert.equal(await qs.count(),5);
    for(let i=0;i<5;i++)await qs.nth(i).selectOption({index:1});
    await p.locator('#home-submit').click();
    const tasks=p.locator('[data-go-task]');
    assert.equal(await tasks.count(),3);
    await p.locator('#home-copy-summary').click();
    const txt=await p.evaluate(()=>navigator.clipboard.readText());
    assert.ok(txt.length>5&&txt.length<=100);
    const go=await tasks.first().getAttribute('data-go-task');
    await tasks.first().click();
    await p.waitForURL(origin+desk+'#'+go);
  });
  await t.test('수업일 기준 한 달 점검과 3개 캘린더 일정은 개인정보 없이 가져간다',async t=>{
    const p=await visit(t,390,'care');
    await p.locator('#care-date').fill('2026-02-23');
    await p.locator('#care-task').selectOption({index:1});
    await p.locator('#care-count').fill('3');
    await p.locator('#care-before').fill('20');
    await p.locator('#care-after').fill('5');
    await p.locator('#care-save').click();
    const d=await receive(p,p.locator('#care-dl-ics'));
    const ics=d.bytes.toString();
    assert.equal(ics.match(/BEGIN:VEVENT/g)?.length,3);
    for(const day of ['20260302','20260309','20260325'])assert.ok(ics.includes(day));
    assert.match(await p.locator('main').innerText(),/45\s*분/);
    assert.match(ics,/VALARM/);
  });
  await t.test('가게 비서가 영업시간을 반영하며 솔리오 파일 2종을 분리한다',async t=>{
    const p=await visit(t,1440,'profile');
    await p.locator('#prof-shop').fill('테스트 꽃집');
    await p.locator('#prof-hours').fill('평일 10시부터 19시까지');
    await p.locator('#prof-rules').fill('매장 수령만 가능합니다.');
    await p.locator('#prof-save').click();
    await p.locator('#prof-inquiry').fill('영업시간이 어떻게 되나요?');
    await p.locator('#prof-run').click();
    await p.locator('#prof-copy-draft').click();
    assert.match(await p.evaluate(()=>navigator.clipboard.readText()),/19시/);
    const store=await receive(p,p.locator('#prof-dl-store'));
    const question=await receive(p,p.locator('#prof-dl-inq'));
    assert.equal(store.name,'가게정보.csv');
    assert.equal(question.name,'문의.csv');
    for(const [d,keys] of [[store,'출처,항목,내용,확인일'],[question,'문의번호,고객,날짜,방향,내용,동의,건번호']]){
      const header=d.bytes.toString().split(/\r?\n/)[0].replaceAll('"','').trim();
      assert.equal(header,keys);
    }
    assert.doesNotMatch(store.bytes.toString(),/어떻게/);
    assert.match(question.bytes.toString(),/시간/);
    assert.doesNotMatch(question.bytes.toString(),/영업시간이 어떻게/);
    assert.equal(await p.evaluate(()=>localStorage.length),0);
    await jump(p,'home');
    await jump(p,'profile');
    assert.equal(await p.locator('#prof-shop').inputValue(),'테스트 꽃집');
    assert.equal(await p.locator('#prof-inquiry').inputValue(),'');
  });
  await t.test('「확인 필요」라고 적은 말은 답장과 파일, 주문 답장, 홈페이지에 싣지 않고 어느 칸인지 알린다',async t=>{
    const p=await visit(t,1440,'profile');
    for(const [id,v] of [['shop','한올 수선'],['hours','9시~19시, 일요일은 확인 필요'],['service','바지 기장, 지퍼 갈기(값 확인 필요)'],['price','기장 5,000원, 지퍼 확인 필요'],['rules','환불: 확인 필요, 장부에서 찾기\n주차는 가게 앞 한 대']]) await p.locator('#prof-'+id).fill(v);
    assert.equal(await p.locator('#prof-unsure').isVisible(),false);
    await p.locator('#prof-save').click();
    assert.match(await p.locator('#prof-unsure').innerText(),/^영업시간과 휴무일, 주요 상품과 서비스, 대표 가격 안내, 예약과 배송 및 매장 규칙 칸에 「확인 필요」라고 적어 둔 내용은 .*빼 두었습니다/,'저장만 하고 견적으로 가셔도 빠지는 칸을 아신다');
    assert.equal(await p.locator('#prof-unsure').evaluate(el=>{ const b=el.getBoundingClientRect(); return document.elementFromPoint(b.left+b.width/2,b.bottom-3)===el; }),true,'스크롤하지 않아도 알림이 다 보인다');
    await p.locator('#prof-inquiry').fill('지퍼 얼마예요? 환불도 되나요?');
    await p.locator('#prof-run').click();
    const draft=await p.locator('#prof-draft-text').innerText(), gaps=await p.locator('#prof-out ul').innerText();
    await p.locator('#prof-ai').getByRole('button',{name:'요청문 복사',exact:true}).click();
    const ask=await p.evaluate(()=>navigator.clipboard.readText());
    assert.match(draft,/기장 5,000원입니다/); assert.match(draft,/주차는 가게 앞 한 대/); assert.match(draft,/확인해서|확인한 뒤|확인하는 대로|확인 후/);
    assert.doesNotMatch(draft,/확인 ?필요|장부|환불:/);
    assert.match(gaps,/영업시간과 휴무일, 주요 상품과 서비스, 대표 가격 안내, 예약과 배송 및 매장 규칙/);
    assert.match(ask,/대표 가격 기장 5,000원/); assert.doesNotMatch(ask.split('[점검에서 확인된 빠진 항목]')[0],/확인 ?필요|장부/);
    assert.doesNotMatch((await receive(p,p.locator('#prof-dl-store'))).bytes.toString(),/확인 ?필요|장부/);
    await p.locator('#prof-inquiry').fill('기장 얼마예요?'); await p.locator('#prof-run').click();
    assert.equal((await p.locator('#prof-draft-text').innerText()).split('\n\n').length,3,'아는 것만 물으셨으면 덧붙이지 않는다');
    await p.locator('#prof-inquiry').fill('기장 값은요?'); await p.locator('#prof-run').click();
    assert.match(await p.locator('#prof-draft-text').innerText(),/대표 가격 기준은 기장 5,000원입니다/,'「값」이라고 물어도 값을 답한다');
    await jump(p,'order');
    for(const [id,v] of [['item','바지 기장'],['cap','10'],['conf','2'],['req','3'],['cutoff','18:00'],['inquired','10:00']]) await p.locator('#ord-'+id).fill(v);
    await p.locator('.desk-root button.primary').first().click();
    const reply=await p.locator('.desk-root').innerText();
    assert.match(reply,/영업시간은 9시~19시입니다/); assert.match(reply,/주차는 가게 앞 한 대/); assert.doesNotMatch(reply,/확인 ?필요|장부/);
    await jump(p,'site'); await p.locator('#s-load-profile').click();
    assert.deepEqual([await p.locator('#s-hours').inputValue(),await p.locator('#s-intro').inputValue()],['9시~19시','바지 기장, 지퍼 갈기']);
    await jump(p,'profile');
    assert.equal(await p.locator('#prof-price').inputValue(),'기장 5,000원, 지퍼 확인 필요','칸에는 적은 그대로 남는다');
    await p.locator('#prof-save').click(); await p.locator('#prof-unsure').waitFor();
    await p.locator('#prof-inquiry').fill('주차 되나요?'); assert.equal(await p.locator('#prof-unsure').isVisible(),true,'문의를 적는 동안에는 그대로 둔다');
    for(const [id,v] of [['hours','9시~19시'],['service','바지 기장, 지퍼 갈기'],['price','기장 5,000원, 지퍼 8,000원'],['rules','주차는 가게 앞 한 대']]) await p.locator('#prof-'+id).fill(v);
    assert.equal(await p.locator('#prof-unsure').isVisible(),false,'칸을 고치면 알림을 거둔다');
    await p.locator('#prof-save').click();
    await p.getByText('가게 정보를 저장했습니다.').last().waitFor();
    assert.equal(await p.locator('#prof-unsure').isVisible(),false,'모르는 것이 없으면 알리지 않는다');
  });
  await t.test('개인 기기 저장 선택과 새로고침, 원문 제외, 되돌리기와 초기화',async t=>{
    const p=await visit(t,1440,'profile');
    await p.locator('#btn-storage').click();
    await p.locator('#btn-confirm-ok').click();
    await p.locator('#prof-shop').fill('OWNER_TEST 꽃집');
    await p.locator('#prof-inquiry').fill('원문저장금지');
    await p.locator('#prof-save').click();
    const disk=await p.evaluate(()=>JSON.stringify(localStorage));
    assert.ok(disk.includes('OWNER_TEST'));
    assert.ok(!disk.includes('원문저장금지'));
    await p.reload();
    assert.equal(await p.locator('#prof-shop').inputValue(),'OWNER_TEST 꽃집');
    await p.locator('#prof-shop').fill('변경 가게');
    await p.locator('#prof-save').click();
    await p.locator('#btn-undo').click();
    assert.equal(await p.locator('#prof-shop').inputValue(),'OWNER_TEST 꽃집');
    await p.locator('#btn-reset').click();
    await p.locator('#btn-confirm-ok').click();
    await p.waitForFunction(()=>localStorage.length===0);
    await p.reload();
    assert.ok(!(await p.locator('body').innerText()).includes('OWNER_TEST'));
  });
  await t.test('기기 AI가 없어도 원래 계산 결과와 요청문 복사는 유지한다',async t=>{
    const p=await visit(t,390,'order',()=>Object.defineProperty(window,'LanguageModel',{value:undefined}));
    await action(p,'fill-sample').click();
    await action(p,'check').click();
    await p.getByRole('button',{name:'AI로 다듬기'}).click();
    await p.locator('main a[href="/shift/solio/"]').first().waitFor();
    await p.getByRole('button',{name:'요청문 복사',exact:true}).first().click();
    assert.ok((await p.evaluate(()=>navigator.clipboard.readText())).length>25);
    assert.match(await p.locator('main').innerText(),/8\s*개/);
  });
  await t.test('빠른 이동, 우클릭 복사 주소와 기기 내 문장 다듬기 호출 계약',async t=>{
    const p=await visit(t,1440,'home',()=>{
      Object.defineProperty(window,'LanguageModel',{value:{
        async availability(options){window.aiTest=JSON.stringify(options);return 'available';},
        async create({signal,...options}){
          if(window.aiTest!==JSON.stringify(options))throw Error('설정 불일치');
          return {async prompt(text){if(!text)throw Error('빈 요청');return '기기 응답 모의 시험';},destroy(){window.aiDone=1;}};
        }
      }});
    });
    await p.locator('a[data-page="guide"]').click({button:'right'});
    await p.locator('#btn-ctx-copy').click();
    assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),origin+desk+'#guide');
    await p.keyboard.press('Control+k');
    await p.locator('#search-input').fill('주문');
    await p.keyboard.press('Enter');
    await action(p,'fill-sample').click();
    await action(p,'check').click();
    await p.getByRole('button',{name:'AI로 다듬기'}).click();
    await p.getByText('기기 응답 모의 시험',{exact:true}).waitFor();
    assert.equal(await p.evaluate(()=>window.aiDone),1);
  });
  await t.test('저장이 차단된 브라우저에서도 주문 계산을 계속한다',async t=>{
    const p=await visit(t,390,'order',()=>{
      Object.defineProperty(window,'localStorage',{get(){throw new DOMException('storage disabled','SecurityError');}});
    });
    await p.locator('#btn-storage').click();
    await p.locator('#btn-confirm-ok').click();
    assert.equal(await p.locator('#btn-storage').getAttribute('aria-pressed'),'false');
    await action(p,'fill-sample').click();
    await action(p,'check').click();
    assert.match(await p.locator('.result').first().innerText(),/8\s*개/);
  });
  await t.test('신청했다는 표시 없이 수량별 차이를 바로 미리 본다',async t=>{
    const p=await visit(t);
    if(await p.locator('#try-order').count())await p.locator('#try-order summary').click();
    await p.locator('[data-demo-qty="12"]').click();
    assert.match(await p.locator('#home-demo-big').innerText(),/4개/);
    await p.locator('[data-demo-qty="8"]').click();
    assert.match(await p.locator('#home-demo-detail').innerText(),/8개/);
    await p.locator('[data-demo-qty="5"]').click();
    assert.match(await p.locator('#home-demo-live').innerText(),/3개/);
  });
  await t.test('공개 예시는 동의하지 않은 상태이며 입력 변경 시 재확인을 받는다',async t=>{
    const p=await visit(t,390,'site');
    await p.locator('#s-fill-example').click();
    assert.equal(await p.locator('#s-confirm-public').isChecked(),false);
    await p.locator('#s-confirm-public').check();
    await p.locator('#s-shop').fill('테스트 가게');
    assert.equal(await p.locator('#s-confirm-public').isChecked(),false);
    await p.locator('#s-menus').fill('아메리카노 3,80원');
    await p.locator('#s-confirm-public').check();
    await p.locator('#s-generate').click();
    assert.equal(await p.locator('#s-download').isVisible(),false);
  });
  await t.test('총액과 단가, 포장 구성과 주문 수량을 혼동하지 않는다',async t=>{
    const p=await visit(t,1440,'quote');
    for(const [example,price,qty] of [
      ['도시락 10개 총 50,000원 (개당 5,000원)','5000','10'],
      ['도시락 2개 단가 1만원','10000','2'],
      ['쿠키 12개입 3박스 박스당 10,000원','10000','3']
    ]){
      await p.locator('#qt-inquiry').fill(example);
      await action(p,'extract').click();
      const amount=await p.locator('input[data-field=price]').first().inputValue();
      if (amount && amount!=='0') {
        assert.equal(amount,price,example);
        assert.equal(await p.locator('input[data-field=qty]').first().inputValue(),qty,example);
      } else {
        assert.ok((await p.locator('[data-role=extract-msg]').innerText()).trim() || await p.locator('main .error:visible').count());
      }
      await p.reload();
    }
  });
  await t.test('다른 탭에서 저장한 가게 기준은 이전 탭의 되돌리기로 없어지지 않는다',async t=>{
    const p=await visit(t,1440,'profile');
    await p.locator('#btn-storage').click();
    await p.locator('#btn-confirm-ok').click();
    await p.locator('#prof-shop').fill('첫 번째');
    await p.locator('#prof-save').click();
    const q=await p.context().newPage();
    await q.goto(origin+desk+'#profile');
    await q.locator('#prof-shop').fill('두 번째');
    await q.locator('#prof-save').click();
    await p.waitForFunction(()=>document.getElementById('prof-shop')?.value==='두 번째');
    assert.equal(await p.locator('#btn-undo').isDisabled(),true);
    await q.close();
  });
  await t.test('수업 진단 80자 제한과 각 과제의 연속성',async t=>{
    const p=await visit(t,390);
    const qs=p.locator('main select');
    const counts=await qs.evaluateAll(items=>items.map(s=>s.options.length-1));
    for(let n=0;n<Math.max(...counts);n++){
      for(let i=0;i<counts.length;i++){
        await qs.nth(i).selectOption({index:1+((n+i)%counts[i])});
      }
      await p.locator('#home-submit').click();
      const tasks=await p.locator('[data-go-task]').evaluateAll(items=>items.map(el=>el.dataset.goTask));
      assert.equal(new Set(tasks).size,3);
      assert.ok(tasks.every(k=>pages.includes(k)));
      await p.locator('#home-copy-summary').click();
      const txt=await p.evaluate(()=>navigator.clipboard.readText());
      assert.ok(txt.length<=80,txt);
    }
  });
  await t.test('교육 매뉴얼에서 소수점 계량 단위를 보존한다',async t=>{
    const p=await visit(t,390,'guide');
    await action(p,'fill-sample').click();
    await p.locator('#guide-steps').fill('0.5kg씩 나눠 담습니다\n중량을 확인합니다\n용기를 닫습니다');
    await action(p,'generate').click();
    const first=await p.locator('label[for="guide-chk-0"]').first().innerText();
    assert.match(first,/0\.5kg/);
  });
  await t.test('가게 정보 파일을 솔리오 사업 점검의 공식 판독기로 다시 읽는다',async t=>{
    const p=await visit(t,1440,'profile');
    await p.locator('#prof-shop').fill('연습 꽃집');
    await p.locator('#prof-hours').fill('10:00~18:00');
    await p.locator('#prof-price').fill('장미 5,000원\n튤립 4000원');
    await p.locator('#prof-run').click();
    const d=await receive(p,p.locator('#prof-dl-store'));
    const [head,...lines]=d.bytes.toString().trim().split(/\r?\n/);
    const fields=head.replaceAll('"','').split(',');
    const records=lines.map(line=>Object.fromEntries(line.replaceAll('"','').split(',').map((x,i)=>[fields[i],x])));
    const {collect}=await import('../../desktop/src/solio-ops-shop-source.cjs');
    const result=collect({tables:{가게정보:records},today:records[0].확인일});
    assert.equal(result.rows.length,records.length);
    assert.equal(result.rows.find(x=>x.field==='가격/장미')?.match,5000);
    assert.equal(result.rows.find(x=>x.field==='가격/튤립')?.match,4000);
    assert.ok(result.rows.find(x=>x.field==='영업시간'));
  });

  await t.test('개업 기간과 접수 일자를 구분하고 예시를 닫으면 원문이 돌아온다',async t=>{
    const p=await visit(t,390,'grants');
    const raw=p.locator('#grants-raw');
    const notice='신청 대상은 2025년 1월 1일 ~ 2025년 12월 31일 사이 개업한 소상공인\n신청기간은 2027.02.10부터 2027.02.28 18:00까지';
    await raw.fill(notice);
    await action(p,'fill-sample').click();
    await action(p,'reset-form').click();
    assert.equal(await raw.inputValue(),notice);
    await action(p,'analyze').click();
    const result=p.locator('.result').first();
    assert.match(await result.innerText(),/\[접수 마감\]\s+2027년 2월 28일 18시/);
    await raw.fill('신청 마감 2027년 2월 28일, 온라인 접수는 24시간 가능');
    await action(p,'analyze').click();
    assert.match(await result.innerText(),/\[접수 마감\].*시각 미상/);
    await raw.fill(Array(16).fill('전국 소상공인 지원 공고').join('\n===\n'));
    await action(p,'analyze').click();
    assert.match(await result.innerText(),/16건.*15건.*1건/);
  });


  await t.test('가게 비서를 아직 혼자 못 썼다면 첫 추천과 이동한 업무가 일치한다', async t=>{
    const p=await visit(t,390,'care');
    await p.locator('#care-date').fill('2026-02-23');
    await p.locator('#care-task').selectOption('profile');
    await p.locator('#care-count').fill('0');
    await p.locator('#care-before').fill('5');
    await p.locator('#care-after').fill('8');
    await p.locator('#care-calc').click();
    const follow=p.locator('[data-care-go]').first();
    assert.equal(await follow.getAttribute('data-care-go'),'order');
    assert.doesNotMatch(await p.locator('main').innerText(),/활용 안내/);
    await follow.click();
    await p.waitForURL('**/#order');
    assert.match(await p.locator('h1').innerText(),/주문/);
  });


  await t.test('긴 서비스명과 매장 규칙의 마지막 조건까지 주문 답장에 포함한다',async t=>{
    const p=await visit(t,390,'profile');
    await p.locator('#prof-shop').fill('테스트 꽃집');
    await p.locator('#prof-service').fill('기념일 꽃바구니와 생화 꽃다발, '.repeat(5)+'종이 포장 포함');
    await p.locator('#prof-rules').fill('예약 주문은 픽업 시간을 미리 알려주세요. '.repeat(7)+'배달은 어렵습니다.');
    await p.locator('#prof-save').click();
    await jump(p,'order');
    for(const [id,value] of Object.entries({cap:'30',conf:'22',req:'2',cutoff:'10:00',inquired:'09:30'}))await p.locator('#ord-'+id).fill(value);
    await action(p,'check').click();
    await action(p,'copy-reply').click();
    const result=await p.evaluate(()=>navigator.clipboard.readText());
    assert.match(result,/종이 포장 포함/);
    assert.match(result,/배달은 어렵습니다/);
  });

  await t.test('단추를 두 번 눌러도 둘째 누름은 그 자리에 방금 온 다른 것에 닿지 않는다',async t=>{
    for(const width of [390,1440]){
      const p=await visit(t,width),open=sel=>p.locator(sel).isVisible();
      const twice=async(sel,low=.5)=>{
        await p.waitForTimeout(620); // 앞에서 누른 것과 따로
        const at=p.locator(sel);await at.scrollIntoViewIfNeeded();
        const b=await at.boundingBox(),x=b.x+b.width/2,y=b.y+b.height*low;
        await p.mouse.click(x,y);await p.waitForTimeout(200);await p.mouse.click(x,y);await p.waitForTimeout(100);
      };
      await twice('#btn-search');
      assert.ok(await open('#search-modal'),width+' 업무 찾기');
      assert.equal(await p.evaluate(()=>document.activeElement.id),'search-input','적을 칸의 초점이 남는다');
      await p.mouse.click(4,4);
      assert.equal(await open('#search-modal'),false,'다른 자리의 바탕은 곧바로 눌러도 닫힌다');
      await twice('#btn-storage');
      assert.ok(await open('#confirm-modal'),width+' 이 기기에 저장');
      await p.keyboard.press('Escape');
      if(width===390){
        await twice('#btn-menu');
        assert.ok(await open('#sidebar.is-open'),'업무 목록');
        await p.waitForTimeout(620);await p.locator('#btn-drawer-close').click();
      }
      const form=p.locator('#home-form select'),read=()=>form.evaluateAll(all=>all.map(n=>n.value));
      for(let i=0;i<await form.count();i++)await form.nth(i).selectOption({index:1});
      const mine=await read();
      await twice('#home-submit',.85); // 결과가 뜨며 단추가 조금 올라가 그 자리에 「예시 채우기」가 온다
      assert.deepEqual(await read(),mine,width+' 고른 답이 예시로 바뀌거나 지워지지 않는다');
      assert.ok(await open('.today-plan'),width+' 맞춤 업무 3가지 보기');
      await twice('#home-sample');
      assert.ok(await open('.today-plan'),width+' 예시 채우기');
      assert.equal((await read())[0],'꽃집');
    }
  });

  await t.test('휴대폰에서는 조금 벌어진 두 번 누르기도 거르고, 바로 옆에 원래 있던 칸은 곧바로 이어 눌러도 듣는다',async t=>{
    const p=await visit(t,390,'promo',null,true),box=sel=>p.locator(sel).boundingBox();
    const s=await box('#btn-search'),at=[s.x+s.width/2-7,s.y+s.height/2-6];
    await p.mouse.click(...at);await p.waitForTimeout(150);await p.mouse.click(at[0]+14,at[1]+12);
    assert.ok(await p.locator('#search-modal').isVisible());
    await p.keyboard.press('Escape');await p.waitForTimeout(620);
    await p.locator('#p-product').scrollIntoViewIfNeeded();
    const a=await box('#p-shop'),b=await box('label[for="p-product"]');
    assert.ok(b.y+5-(a.y+a.height-3)<28,'두 자리가 손가락 하나 폭 안이다');
    await p.mouse.click(a.x+40,a.y+a.height-3);await p.waitForTimeout(100);await p.mouse.click(a.x+40,b.y+5);
    assert.equal(await p.evaluate(()=>document.activeElement.id),'p-product');
    const leads=await visit(t,390,'leads',null,true),open=leads.locator('[data-action=toggle-csv]');await open.scrollIntoViewIfNeeded();
    const o=await open.boundingBox(),same=[o.x+o.width/2,o.y+o.height/2];
    await leads.mouse.click(...same);assert.ok(await leads.locator('[data-role=csv-panel]').isVisible());
    await leads.waitForTimeout(150);await leads.mouse.click(...same);
    assert.equal(await leads.locator('[data-role=csv-panel]').isVisible(),false,'이름만 바뀌는 같은 단추는 거듭 눌러도 그대로 듣는다');
  });

  await t.test('지우거나 버리는 물음은 두 번 누르기나 Enter 두 번에 저절로 넘어가지 않는다',async t=>{
    const key='synk_owners_desk_v1',broken='{"v":1,"rev":7,"state":';
    const p=await visit(t,1440,'home',`localStorage.setItem('${key}','${broken}')`);
    const kept=()=>p.evaluate(k=>localStorage.getItem(k),key),title=()=>p.locator('#confirm-title').innerText();
    await p.locator('#btn-storage').click();await p.waitForTimeout(620);
    const b=await p.locator('#btn-confirm-ok').boundingBox(),at=[b.x+b.width/2,b.y+b.height/2];
    await p.mouse.click(...at);await p.waitForTimeout(200);await p.mouse.click(...at);
    assert.match(await title(),/읽을 수 없는 저장본/);
    assert.equal(await kept(),broken,'버릴지 읽고 고를 때까지 원래 저장본이 남는다');
    await p.waitForTimeout(620);await p.mouse.click(...at);
    await p.waitForFunction(([k,was])=>localStorage.getItem(k)!==was,[key,broken]);
    const saved=await kept();
    await p.locator('#btn-reset').focus();await p.keyboard.press('Enter');await p.keyboard.press('Enter');
    assert.match(await title(),/초기화/);
    assert.ok(await p.locator('#confirm-modal').isVisible());assert.equal(await kept(),saved);
    await p.waitForTimeout(620);await p.keyboard.press('Enter');
    await p.waitForFunction(k=>localStorage.getItem(k)===null,key);
  });

  await t.test('삭제를 두 번 눌러도 한 줄만 지워지고, 여는 단추에서 Enter를 두 번 누르거나 늦게 놓아도 연 창이 그대로 있다',async t=>{
    const p=await visit(t,1440,'cash'),days=()=>p.locator('.item strong').allTextContents();
    const month=(await p.inputValue('#cs-date')).slice(0,8);
    for(const day of ['01','02','03']){
      await p.fill('#cs-date',month+day);await p.fill('#cs-sales','10000');await p.fill('#cs-expense','1000');
      await p.locator('[data-action=save-cash]').click();
    }
    const all=await days();assert.equal(all.length,3);
    const remove=p.getByRole('button',{name:'삭제',exact:true}).first();await remove.scrollIntoViewIfNeeded();await p.waitForTimeout(620);
    const r=await remove.boundingBox(),at=[r.x+r.width/2,r.y+r.height/2];
    await p.mouse.click(...at);await p.waitForTimeout(150);await p.mouse.click(...at);
    assert.deepEqual(await days(),all.slice(1),'그 자리로 올라온 다음 날의 장부는 남는다');
    const enter=async(page,sel)=>{await page.locator(sel).focus();await page.keyboard.press('Enter');await page.waitForTimeout(130);await page.keyboard.press('Enter');};
    await enter(p,'#btn-storage');
    assert.ok(await p.locator('#confirm-modal').isVisible(),'개인 기기인지 읽고 고를 때까지 묻는 창이 남는다');
    assert.equal(await p.evaluate(()=>localStorage.getItem('synk_owners_desk_v1')),null);
    await p.keyboard.press('Escape');await enter(p,'#btn-search');
    assert.equal(await p.evaluate(()=>document.activeElement.id),'search-input');
    await p.keyboard.press('Escape');await p.waitForTimeout(620);
    const s=await p.locator('#btn-search').boundingBox(),mid=[s.x+s.width/2,s.y+s.height/2];
    await p.mouse.click(...mid);await p.waitForTimeout(330);await p.mouse.down();await p.waitForTimeout(330);await p.mouse.up();
    assert.ok(await p.locator('#search-modal').isVisible(),'누르기 시작할 때 거른 것은 놓을 때도 거른다');
    const phone=await visit(t,390);await enter(phone,'#btn-menu');
    assert.ok(await phone.locator('#sidebar.is-open').isVisible());
  });

});
