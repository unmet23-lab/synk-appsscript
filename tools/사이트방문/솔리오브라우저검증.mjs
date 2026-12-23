// 현재 공개된 방문 모듈과 제품 HTML을 로컬에서만 결합한다. 모든 요청은 브라우저 안에서 끝난다.
// node --test tools/사이트방문/솔리오브라우저검증.mjs (SYNK_VISIT_ASSET에 visit-count.js 경로)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import 통계 from './솔리오.js';

const 경로 = ['/shift/solio/', '/en/shift/'];
const 폴더 = process.env.SOLIO_TEST_ROOT || fileURLToPath(new URL('../../experiences/synk-home-v2/public/', import.meta.url));
const 모듈 = fs.readFileSync(process.env.SYNK_VISIT_ASSET, 'utf8');
const 시작 = 'https://synk.im';
const 방문주소 = fs.readFileSync(path.join(폴더, 'shift/solio/daily.js'), 'utf8')
  .match(/from ['"](\/assets\/v10\/visit-count\.js\?v=[a-f0-9]+)['"]/)?.[1];
assert.ok(방문주소, '일별 모듈에서 기존 방문 모듈을 찾을 수 없습니다.');
for (const 쪽 of 경로) {
  const html = fs.readFileSync(path.join(폴더, 쪽, 'index.html'), 'utf8');
  const 주소 = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']*\/visit-count\.js[^"']*)["']/g)].map(m=>m[1]);
  assert.deepEqual(주소, [방문주소], 쪽+' 방문 모듈이 여러 번 실행되지 않도록 주소를 맞추세요.');
}
let chrome;
before(async () => {
  chrome = await chromium.launch(process.env.SYNK_PLAYWRIGHT_CHROMIUM
    ? { executablePath:process.env.SYNK_PLAYWRIGHT_CHROMIUM } : { channel:'chrome' });
});
after(() => chrome?.close());

async function 환경(t, { 모바일 = false, 자동 = false, 거부 = false, 차단 = false, 실패 = false } = {}) {
  const ctx = await chrome.newContext({ serviceWorkers:'block', isMobile:모바일, hasTouch:모바일,
    userAgent: 모바일 ? 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36'
      : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    viewport:모바일 ? {width:390,height:844} : {width:1440,height:900} });
  t.after(() => ctx.close());
  const 기록 = [], 오류 = [], 방문 = [], 접수 = [];
  await ctx.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (req.method() === 'POST' && u.hostname === 'docs.google.com' && u.pathname.endsWith('/formResponse')) {
      const body = new URLSearchParams(req.postData());
      const 줄 = body.get('entry.1246660192');
      if (줄 === null) { 접수.push(Object.fromEntries(body)); return route.fulfill({status:204}); }
      const data = JSON.parse(줄);
      if (data.판 === 'visit-v1') 방문.push(data);
      if (data.판 === 'action-v1') {
        if (실패 && data.행동 === 'solio_download') { 실패 = false; return route.abort(); }
        if (req.headers().referer || req.headers().cookie || [...body.keys()].length !== 1) 오류.push('extra data');
        기록.push(data);
      }
      return route.fulfill({status:204});
    }
    if (u.origin === 시작 && req.method() === 'GET') {
      if (경로.includes(u.pathname)) return route.fulfill({path:path.join(폴더,u.pathname,'index.html')});
      if (u.pathname === '/assets/v10/visit-count.js') return route.fulfill({contentType:'text/javascript',body:모듈});
      // 휴대폰에서 이미지가 원본 크기로 뻗어 버튼을 덮지 않도록 실제 제품 CSS를 읽는다.
      if (/^\/(?:assets\/v13\/(?:pages|shift|solio|office-live|first)|shift\/solio\/(?:workshop|my-shop))\.css$/.test(u.pathname)) {
        const css=path.join(폴더,u.pathname);
        if (fs.existsSync(css)) return route.fulfill({path:css,contentType:'text/css'});
      }
      // 접힌 줄은 fold.js가 연다(쪽 안의 링크).
      if (/^\/assets\/v13\/(?:fold|solio)\.js$/.test(u.pathname)) return route.fulfill({path:path.join(폴더,u.pathname),contentType:'text/javascript'});
      if (/^\/shift\/solio\/(?:workshop|my-shop|ask)\.mjs$/.test(u.pathname)) return route.fulfill({path:path.join(폴더,u.pathname),contentType:'text/javascript'});
      if (u.pathname === '/shift/solio/daily.js') return route.fulfill({path:path.join(폴더,u.pathname)});
    }
    return route.fulfill({status:204});
  });
  await ctx.addInitScript(({자동,거부,차단})=>{
    Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{async writeText(){}}});
    if (!자동) Object.defineProperty(navigator,'webdriver',{get:()=>false});
    if (거부) Object.defineProperty(navigator,'globalPrivacyControl',{get:()=>true});
    if (차단) Object.defineProperty(window,'localStorage',{get(){throw new Error('unavailable')}});
    for(const type of ['click','auxclick']) document.addEventListener(type,e=>{
      if(e.target.closest('a:not(#trial-use)')) e.preventDefault();
    },true);
  },{자동,거부,차단});
  async function 열기(주소, 고정시각) {
    const p = await ctx.newPage();
    p.on('pageerror',e=>오류.push(e.message));
    // 페이지가 방문 타이머를 등록하기 전에 같은 시계를 설치해야 취소도 같은 타이머에 적용된다.
    if (고정시각) await p.clock.setFixedTime(new Date(고정시각));
    await p.goto(시작+주소);
    return p;
  }
  const 누름 = async (p,sel,n=0) => {
    const l = p.locator(sel).nth(n);
    await (모바일 ? l.tap() : l.click());
  };
  // 한국어 쪽에서 메일로 여는 세 업무와 문의 양식은 자주 묻는 질문 속에 있다. 손님처럼 줄을 눌러 펼친다(이 누름은 세지 않는다).
  const 펼침 = (p,sel='#other-work') => 누름(p,sel+' > summary');
  return { 기록, 오류, 열기, 누름, 펼침, 방문, 접수 };
}

for(const 모바일 of [false,true])test((모바일?'모바일':'PC')+' 게시물 링크로 연 체험에서 답장 접기와 반복 열기를 제외한다',async t=>{
  const {방문,오류,열기,누름}=await 환경(t,{모바일});
  const p=await 열기('/shift/solio/?from=m-blog-demo#solio-trial');
  await p.locator('#trial-reply').waitFor({timeout:5000});
  await p.locator('#trial-reply').evaluate(el=>el.click());
  if(!모바일){
    await p.locator('#trial-reply').click({button:'middle'});
    // Chromium may enter autoscroll mode until Escape or the next pointer click.
    await p.keyboard.press('Escape');
  }
  await p.waitForTimeout(250);
  assert.equal(await p.locator('#trial-thread').isVisible(),false);
  assert.equal(방문.filter(r=>r['누른 것']==='체험 열기').length,0);
  for(const open of [true,false,true]){
    await 누름(p,'#trial-reply');
    await p.locator('#trial-thread').waitFor({state:open?'visible':'hidden',timeout:3000});
    assert.equal(await p.locator('#trial-reply').getAttribute('aria-expanded'),String(open));
    await p.waitForTimeout(300);
    assert.equal(방문.filter(r=>r['누른 것']==='체험 열기').length,1);
  }
  const measured=방문.filter(r=>r['누른 것']==='체험 열기');
  assert.equal(measured.length,1,JSON.stringify(방문.map(x=>[x.판,x.기록,x.꼬리표,x['누른 것']])));
  assert.equal(measured[0].꼬리표,'m-blog-demo');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  assert.deepEqual(오류,[]);
});

test('답장을 펼쳐야 마감이 보이고, 주문을 마친 뒤 다시 여닫아도 답장 보기는 한 번만 센다',async t=>{
  const {방문,오류,열기,누름}=await 환경(t);
  const p=await 열기('/shift/solio/?from=m-order-end#solio-trial');
  await p.locator('#trial-reply').waitFor({timeout:5000});
  assert.equal(await p.locator('#trial-finish').isVisible(),false);
  await 누름(p,'#trial-reply');
  await 누름(p,'#trial-finish');
  await p.locator('#trial-complete').waitFor({state:'visible',timeout:3000});
  await 누름(p,'#trial-reply');
  await 누름(p,'#trial-reply');
  await p.waitForTimeout(300);
  assert.equal(방문.filter(r=>r['누른 것']==='체험 열기').length,1);
  assert.deepEqual(오류,[]);
});

for (const 쪽 of 경로) for (const 모바일 of [false,true]) {
  test(쪽 + (모바일 ? ' 모바일' : ' PC') + ' 반복 클릭, 링크 속 글자, 여러 설치 파일과 상담, 새로고침과 두 탭',async t=>{
    const {기록,오류,열기,누름,펼침}=await 환경(t,{모바일});
    const p=await 열기(쪽+'?utm_source=sample#solio-consult');
    await p.locator('a[href="#solio-consult"]').first().evaluate(a=>a.click());
    await p.waitForTimeout(120);
    assert.equal(기록.length,0);
    await 누름(p,'a[href="#platform"]');
    await 누름(p,'a[href="#platform"]');
    for (let i=0;i<3;i++) await 누름(p,'[data-platform-downloads] a',i);
    await 누름(p,'a[href="#solio-consult"]:visible');
    if (쪽===경로[0]) await 펼침(p);
    for(const i of [0,1,2,0]) await 누름(p,'.sc-link .sc-txt',i);
    await 누름(p,'.sc-alt a[href^="https://docs.google.com/forms/"]');
    await 누름(p,쪽===경로[0]?'#other-work a[href^="/privacy/"]':'.sc-alt a[href^="/privacy/"]');
    await p.reload();
    await 누름(p,'a[href="#platform"]');
    const autre=await 열기(쪽);
    if (쪽===경로[0]) await 펼침(autre);
    await 누름(autre,'.sc-link');
    await p.waitForTimeout(450);
    assert.deepEqual(오류,[]);
    const noms=['view','download','file','consult','task','contact','setup','marketing','company','form'];
    assert.deepEqual(기록.map(x=>x.행동).sort(),noms.map(n=>'solio_'+n).sort());
    for(const x of 기록) assert.deepEqual(x,{판:'action-v1',쪽,행동:x.행동});
    const now=Date.now();
    const rows=[['타임스탬프','기록'], ...기록.map(x=>[new Date(now).toISOString(),JSON.stringify(x)])];
    const data=통계.일별자료(rows,{measured:경로},new Date(now+100));
    const day = data.pages[경로.indexOf(쪽)].days[0];
    const expected = Object.fromEntries(noms.map(n=>[n,1]));
    if (쪽===경로[0]) for (const key of ['cake_try','cake_consult','cake_contact']) expected[key]=day.date<"2026-12-15"?null:0;
    if (쪽===경로[0]) expected.cake_finish=day.date<"2026-12-16"?null:0;
    assert.deepEqual(day.counts,expected);
  });
}

test('점검과 끄기, 개인정보 신호, 자동화, 저장 차단은 세지 않는다', async t=>{
  for (const [검색,옵션] of [['?from=qa',{}],['?from=self',{}],['?nocount=1',{}],['',{거부:true}],['',{자동:true}],['',{차단:true}]]) {
    const {열기,기록,오류,누름,펼침}=await 환경(t,옵션);
    const p=await 열기(경로[0]+검색);
    await 누름(p,'a[href="#platform"]');
    await p.goto(시작+경로[0]);
    await 펼침(p);
    await 누름(p,'.sc-link');
    await p.waitForTimeout(180);
    assert.deepEqual(기록,[],검색);
    assert.deepEqual(오류,[],검색);
  }
});

test('한 브라우저의 두 한국어 다운로드 버튼은 합치고 영어와 나눈다. 다른 탭의 끄기도 따른다', async t=>{
  const {열기,기록,누름,오류}=await 환경(t);
  const p=await 열기(경로[1]+'?nocount=0');
  await 누름(p,'a[href="#platform"]',0);
  const 한글=await 열기(경로[0]);
  await 누름(한글,'a[href="#platform"]',1);
  await 누름(한글,'a[href="#platform"]',0);
  await 열기(경로[0]+'?nocount=1');
  await 누름(p,'.sc-link');
  await p.waitForTimeout(350);
  assert.deepEqual(오류,[]);
  for(const 쪽 of 경로) {
    assert.deepEqual(기록.filter(x=>x.쪽===쪽).map(x=>x.행동).sort(),['solio_download','solio_view']);
  }
});

test('단순 방문과 자정, 키보드 선택, 통신 실패 후 재시도', async t=>{
  const {열기,기록,누름,오류}=await 환경(t,{실패:true});
  const p=await 열기(경로[0], '2026-12-14T14:59:58Z');
  await p.waitForTimeout(4400);
  assert.deepEqual(기록.map(x=>x.행동),['solio_view']);
  await 누름(p,'a[href="#platform"]');
  await p.waitForTimeout(300);
  await p.locator('a[href="#platform"]').first().press('Enter');
  await p.waitForTimeout(300);
  await p.clock.setFixedTime(new Date('2026-12-14T15:00:02Z'));
  await p.locator('a[href="#platform"]').first().press('Enter');
  await p.waitForTimeout(400);
  assert.deepEqual(기록.map(x=>x.행동).sort(),['solio_download','solio_download','solio_view','solio_view']);
  assert.deepEqual(오류,[]);
});

test('열어둔 탭에서 다음 날 통신만 돌아오면 다시 세지 않고 실제 조작은 센다', async t=>{
  const {열기,기록,누름,오류}=await 환경(t);
  const p=await 열기(경로[0], '2026-12-14T14:59:56Z');
  await 누름(p,'a[href="#platform"]');
  await p.waitForTimeout(350);
  await p.clock.setFixedTime(new Date('2026-12-14T15:01:00Z'));
  await p.evaluate(()=>window.dispatchEvent(new Event('online')));
  await p.waitForTimeout(4400);
  assert.deepEqual(기록.map(x=>x.행동).sort(),['solio_download','solio_view']);
  await 누름(p,'a[href="#solio-consult"]');
  await p.waitForTimeout(350);
  assert.deepEqual(기록.map(x=>x.행동).sort(),['solio_consult','solio_download','solio_view','solio_view']);
  assert.deepEqual(오류,[]);
});

for (const 모바일 of [false,true]) {
  test((모바일?'모바일':'PC')+' 공방 체험, 상담과 접수를 구분하고 입력 정보는 집계로 보내지 않는다',async t=>{
    const {기록,오류,열기,누름,접수}=await 환경(t,{모바일});
    const p=await 열기('/shift/solio/');
    const 이름=()=>기록.map(x=>x.행동).sort();
    await p.locator('#trial-units').waitFor();
    await p.locator('#trial-paid').evaluate(x=>x.dispatchEvent(new Event('input',{bubbles:true})));
    assert.equal(기록.length,0);
    await 누름(p,'#trial-topper');
    await 누름(p,'#trial-reply');
    await p.locator('#trial-paid').fill('27186');
    await 누름(p,'a[href="#solio-trial"]');
    await p.waitForTimeout(220);
    assert.deepEqual(이름(),['solio_cake_try','solio_view']);
    await 누름(p,'.cw-next a[href="#solio-inquiry"]');
    await p.waitForTimeout(220);
    assert.deepEqual(이름(),['solio_cake_consult','solio_cake_try','solio_view']);
    await p.waitForTimeout(1800);
    await 누름(p,'.q-fire');
    await p.locator('#ask-email').fill('owner@example.com');
    await 누름(p,'.q-fire');
    await p.waitForTimeout(220);
    assert.deepEqual([이름(),접수.length],[['solio_cake_consult','solio_cake_try','solio_view'],0],'덜 채운 신청은 보내지도 세지도 않는다');
    await 누름(p,'.q-yes label span');
    await 누름(p,'.q-fire');
    await p.locator('.q-got:not([hidden])').waitFor();
    await p.waitForTimeout(300);
    assert.deepEqual(오류,[]);
    assert.equal(접수.length,1);
    assert.deepEqual(이름(),['solio_cake_consult','solio_cake_contact','solio_cake_try','solio_contact','solio_form','solio_view']);
    for(const data of 기록)assert.deepEqual(data,{판:'action-v1',쪽:경로[0],행동:data.행동});
  });
}
test('공방 활동은 방문 통계를 끈 경우 기록하지 않는다',async t=>{
  const {기록,오류,열기,누름}=await 환경(t,{거부:true});
  const p=await 열기('/shift/solio/');
  await 누름(p,'#trial-topper');
  await 누름(p,'#trial-reply');
  await 누름(p,'#trial-finish');
  await 누름(p,'#trial-use');
  await p.locator('#ask-memo').fill('주문 정리');
  await p.waitForTimeout(200);
  assert.deepEqual(오류,[]);
  assert.deepEqual(기록,[]);
});

// 경로마다 새 브라우저 저장소에서 첫 행동을 본다. 같은 날의 앞선 기록이 다음 시험을 가리지 않는다.
for (const [대상,행동] of [
  ['a[href="#solio-trial"]','try'], ['#trial-paid','try'], ['#trial-topper','try'],
  ['.cw-next a[href="#solio-inquiry"]','consult'], ['#ask-email','consult'], ['#ask-memo','consult'], ['.q-yes label span','consult'],
]) {
  test('공방 첫 행동을 따로 확인한다 ' + 대상, async t=>{
    const {기록,오류,열기,누름}=await 환경(t);
    const p=await 열기(경로[0]);
    const 열림=p.locator(대상).first();
    // 이 자리만 따로 보려고 답장은 누르지 않고 펼친 상태만 흉내 낸다
    if (/trial-paid|solio-inquiry/.test(대상)) await p.locator('#trial-thread').evaluate(x=>{x.hidden=false});
    await p.waitForTimeout(250);
    assert.equal(기록.filter(x=>x.행동!=='solio_view').length,0,'펼치는 것만으로는 세지 않는다');
    if (대상==='#trial-paid') await 열림.fill('27186');
    else if (대상.startsWith('#ask-')) await 열림.fill('owner@example.com');
    else await 누름(p,대상);
    await p.waitForTimeout(300);
    assert.deepEqual(오류,[]);
    const 입력=['solio_view','solio_cake_'+행동];
    assert.deepEqual(기록.map(x=>x.행동).sort(),입력.sort());
    for(const data of 기록) assert.deepEqual(data,{판:'action-v1',쪽:경로[0],행동:data.행동});
  });
}

for (const 모바일 of [false,true]) {
  test((모바일?'모바일':'PC')+' 가상 주문 완료와 상담 연결은 직접 조작한 때만 각각 하루 한 번 센다',async t=>{
    const {기록,오류,열기,누름}=await 환경(t,{모바일});
    const p=await 열기(경로[0]);
    const 완료=()=>기록.filter(x=>x.행동==='solio_cake_finish');
    await p.locator('#trial-finish').evaluate(el=>el.click());
    await 누름(p,'#trial-reply');
    await 누름(p,'#trial-done');
    await p.locator('#trial-paid').fill('-3');
    await p.waitForTimeout(200);
    assert.equal(완료().length,0);
    assert(!await p.locator('#trial-complete').isVisible());
    await p.locator('#trial-paid').fill('27186');
    await 누름(p,'#trial-finish');
    await p.locator('#trial-complete').waitFor();
    await p.waitForTimeout(300);
    assert.deepEqual(기록.map(x=>x.행동).sort(),['solio_cake_finish','solio_cake_try','solio_view']);
    await p.locator('#trial-topic').selectOption('askB');
    await 누름(p,'#trial-use');
    assert.equal(p.context().pages().length,1);
    await p.waitForFunction(()=>location.hash==='#solio-inquiry');
    assert.equal(await p.locator('#ask-memo').inputValue(),'견적 계산과 수금 확인');
    await p.reload();
    await 누름(p,'#trial-reply');
    await 누름(p,'#trial-finish');
    await p.waitForTimeout(300);
    assert.deepEqual(오류,[]);
    assert.deepEqual(기록.map(x=>x.행동).sort(),['solio_cake_consult','solio_cake_finish','solio_cake_try','solio_view']);
    for(const data of 기록)assert.deepEqual(data,{판:'action-v1',쪽:경로[0],행동:data.행동});
  });
}
