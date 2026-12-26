// Chrome에서 공개 사본의 모든 요청을 가로채 기기 밖으로 보내지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { files } from '../../play-common/me/build.mjs';
import { build } from '../build.mjs';
import {
  GIFT_FORM_URL,
  GIFT_FORM_FIELDS,
  GIFT_FORM_TYPE_VALUE,
  GIFT_FORM_CONSENT_VALUE,
  buildGiftQuoteBody,
} from '../gift-form.mjs';
import source from '../../../tools/lib/몽골이름한글.js';
import { 공개사본 } from '../../../tools/사이트방문/공개사본.mjs';

const root = path.resolve(import.meta.dirname, '../../..');
const prefix = '/korean/name/', site = 'https://synk.im';
const tmp = path.join(root, '.tmp');
fs.mkdirSync(tmp, { recursive:true });
const out = fs.mkdtempSync(path.join(tmp, 'name-mn-'));
const copy = path.join(out, 'copy');
console.log('QA', path.relative(root, out));
공개사본({ 원본: build(path.join(out, 'dist')), 기준: path.join(root, 'tools/사이트방문/site-visit-scope.json'), 경로: prefix, 출력: copy });
const me = files(); // SYNK 앱들이 함께 부르는 /assets/me/
const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.mjs':'text/javascript', '.woff2':'font/woff2', '.webp':'image/webp' };
const sample = ['Анужин', 'Наран', 'Туул', 'Отгонбаясгалан', 'Мөнхнасанбаяржаргал'];
const visit = process.env.SYNK_VISIT_ASSET ? fs.readFileSync(process.env.SYNK_VISIT_ASSET,'utf8') :
  "export const FORM={action:'https://docs.google.com/forms/d/e/test/formResponse',record:'entry.1'};export const counting=()=>true;export const pageOf=href=>new URL(href).pathname;";
const browser = await chromium.launch(process.env.SYNK_PLAYWRIGHT_CHROMIUM ?
  {executablePath: process.env.SYNK_PLAYWRIGHT_CHROMIUM} : {channel:'chrome'});
try {
  for (const width of [390,1440]) {
    await check(width,true);
    await check(width,false);
  }
} finally { await browser.close(); }

async function check(width,rapid) {
  const phone = width === 390;
  const ctx = await browser.newContext({viewport:{width,height:phone?844:900}, isMobile:phone, hasTouch:phone,
    // 실제 방문 모듈은 headless를 제외한다. 아래 route가 모든 전송을 로컬에서 소비한다.
    userAgent: phone ? 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36' :
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    locale:'mn-MN', timezoneId:'Asia/Ulaanbaatar', serviceWorkers:'block', acceptDownloads:true});
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors=[], logs=[], posts=[], requests=[], quotes=[], giftPosts=[];
  let failGiftSubmit = false;
  let giftDelayMs = 0;
  let abortedGiftCount = 0;
  let expectedConsoleNetErrors = 0;
  let abortedConsoleNetCount = 0;
  let quoteDate = '';
  let quoteSecrets = ['buyer-test@example.com', '50000', '50,000'];
  page.on('console', m => {
    const msg = m.text();
    logs.push(msg);
    if (m.type() === 'error') {
      if (expectedConsoleNetErrors > 0 && msg.startsWith('Failed to load resource: net::ERR_FAILED')) {
        expectedConsoleNetErrors -= 1;
        abortedConsoleNetCount += 1;
        return;
      }
      errors.push(msg);
    }
  });
  page.on('pageerror', e => errors.push(e.message));
  page.on('requestfailed', r => {
    if (failGiftSubmit && r.url() === GIFT_FORM_URL) {
      abortedGiftCount += 1;
      return;
    }
    errors.push(r.url());
  });
  ctx.on('request', r => requests.push([r.url(), r.postData(), r.headers()]));
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', {get:()=>false});
    // 관찰만 한다. 글자가 실제로 카드의 경계 안쪽에 찍히는지 확인한다.
    window.drawn = [];
    const text = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(value,x,y,...rest) {
      if (this.canvas.width===1080 && this.canvas.height===1350) {
        const m = this.measureText(value);
        window.drawn.push({value, left:x-m.actualBoundingBoxLeft,right:x+m.actualBoundingBoxRight,
          top:y-m.actualBoundingBoxAscent,bottom:y+m.actualBoundingBoxDescent});
      }
      return text.call(this,value,x,y,...rest);
    };
  });
  await ctx.route('**/*', async route => {
    const req=route.request(), url=new URL(req.url()), send=(body,contentType)=>route.fulfill({status:200,body,contentType});
    if (req.url() === GIFT_FORM_URL) {
      if (failGiftSubmit) {
        return route.abort('failed');
      }
      if (giftDelayMs > 0) {
        await new Promise(r => setTimeout(r, giftDelayMs));
      }
      giftPosts.push({
        method: req.method(),
        contentType: req.headers()['content-type'] || '',
        rawBody: req.postData() || '',
        params: [...new URLSearchParams(req.postData() || '').entries()],
      });
      return send('', 'text/plain');
    }
    if (url.origin==='https://docs.google.com' && url.pathname.endsWith('/formResponse')) {
      posts.push(...[...new URLSearchParams(req.postData()).values()].map(s=>JSON.parse(s)));
      return route.fulfill({status:204});
    }
    if (url.origin==='https://docs.google.com' && url.pathname.endsWith('/viewform')) {
      quotes.push({ method:req.method(), referer:req.headers().referer, url:req.url() });
      return send('<!doctype html><title>Quote test</title>','text/html');
    }
    if(url.origin===site) {
      if(url.pathname==='/assets/v10/visit-count.js') return send(visit,'text/javascript');
      if(url.pathname.startsWith('/assets/me/') && me[path.basename(url.pathname)]) return send(me[path.basename(url.pathname)],mime[path.extname(url.pathname)]);
      if(url.pathname==='/reserve/') return send('<!doctype html><title>OK</title>','text/html');
      if(url.pathname==='/favicon.ico') return route.fulfill({status:204});
      if(rapid && url.pathname===prefix+'core-action.mjs') await new Promise(r=>setTimeout(r,550));
      if(url.pathname.startsWith(prefix)) {
        const f=path.join(copy,url.pathname===prefix?prefix+'index.html':url.pathname);
        if(fs.existsSync(f)) return send(fs.readFileSync(f),mime[path.extname(f)]);
      }
    }
    errors.push('unexpected '+url.pathname);
    return route.abort();
  });
  // 고르신 이름은 이 기기의 상자(synk.me.v1)에 한 줄만 남는다. 그 줄을 뺀 저장 칸과 주소 어디에도 이름이 없어야 한다
  async function storageState() {
    return page.evaluate(()=>{
      const kept={...localStorage}, box=JSON.parse(kept['synk.me.v1']??'null');
      if(box) {
        for(const row of Object.keys(box.rows)) if(row.startsWith('name|name|')) delete box.rows[row];
        kept['synk.me.v1']=JSON.stringify(box);
      }
      return JSON.stringify([kept,sessionStorage,location.href]);
    });
  }
  async function checkData(before='') {
    const after=await storageState();
    const evidence=JSON.stringify([requests,posts,logs,before,after]);
    for (const value of [...sample,...sample.flatMap(n=>source.변환하기(n,{이름게시물:true}).후보)]) {
      assert.ok(!evidence.includes(value) && !evidence.includes(encodeURIComponent(value)), '입력값 노출');
    }
    const nonGiftEvidence=JSON.stringify([requests.filter(([u])=>u!==GIFT_FORM_URL),posts,logs,before,after]);
    for (const secret of quoteSecrets) {
      assert.ok(
        !nonGiftEvidence.includes(secret) && !nonGiftEvidence.includes(encodeURIComponent(secret)),
        '견적 입력값이 양식 외 경로에 노출됨: '+secret,
      );
    }
  }
  const $=id=>page.locator('#'+id);
  const choices=$('choices').locator('button');
  const actions=()=>posts.filter(r=>r.판==='action-v1');
  const shot=label=>page.screenshot({path:path.join(out,width+'-'+label+'.png'),fullPage:true});
  async function layout() {
    const issues=await page.evaluate(()=>{
      const bad = [...document.querySelectorAll('body *')].filter(el=> {
        if(!el.getClientRects().length || el.tagName==='INPUT') return false;
        const rect=el.getBoundingClientRect(), s=getComputedStyle(el);
        return rect.right>innerWidth+1 || rect.left < -1 || (el.clientWidth && el.scrollWidth>el.clientWidth+1) ||
          (s.overflowY==='hidden' && el.scrollHeight>el.clientHeight+1) ||
          (el.tagName==='IMG' && !el.naturalWidth);
      }).map(e=>e.id||e.className||e.tagName);
      if (document.documentElement.scrollWidth>innerWidth) bad.push('viewport');
      return bad;
    });
    assert.deepEqual(issues,[]);
    const contrast=await page.locator('#demo figcaption').evaluateAll(els=>els.every(e=>{
      const rgb=getComputedStyle(e).color.match(/[\d.]+/g).map(Number);
      return rgb[0]*(rgb[3]??1)>128;
    }));
    assert.ok(contrast,'검은 바탕 위 자모 대비');
  }
  await page.goto(site+prefix);
  quoteDate = await page.evaluate(() => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + 14);
    const y = String(d.getFullYear()).padStart(4, '0');
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  });
  quoteSecrets = ['buyer-test@example.com', '50000', '50,000', quoteDate];
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.locator('html').getAttribute('lang'),'mn');
  assert.equal(await page.locator('.gift-notes').count(),0);
  const gift=$('gift'), quote=$('gift-quote'), preview=gift.locator('img');
  const fixedURL=await quote.getAttribute('href');
  assert.equal(await gift.isVisible(),false);
  assert.equal(await preview.getAttribute('loading'),'lazy');
  assert.ok(!requests.some(([url])=>url.endsWith('/gift.webp')));
  assert.ok(await $('name').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
  if (rapid) {
    // 링크는 저장 전에는 숨겨져 있다. 첫 카드가 뜨는 즉시 같은 탭에서 예약으로 이동한다.
    await $('name').fill(sample[0]);
    await choices.first().click();
    assert.equal(await $('reserve').isVisible(),false);
    await $('save').click();
    await $('reserve').click();
    await page.waitForURL(site+'/reserve/?from=name-hangul&lang=mn');
    await page.waitForLoadState('networkidle');
    // 서버 도착 순서는 요청 개시 순서와 다를 수 있다.
    assert.deepEqual(actions().map(r=>r.행동).sort(),['name_hangul_card_save','name_hangul_to_reserve']);
    await checkData();
    assert.deepEqual(errors,[]);
    console.log(width,'송신 모듈 550ms 지연, 카드 저장 직후 예약 이동, 행동 각 1건');
    await ctx.close();
    return;
  }
  await layout(); await shot('start');
  const blocked=async()=>{
    assert.equal(await $('practice').isVisible(),false);
    assert.equal(await $('save').isVisible(),false);
    assert.equal(await $('card').isVisible(),false);
    assert.equal(await gift.isVisible(),false);
  };
  await blocked();
  const all = [...Object.keys(source.정본사전),'Bat','Anujin','Saruul','Bolor','Tungalag','Дэлгэртуяа','Номинцэцэг','Мөнхгэрэлт','Батишиг','Gerelsuvd','Tsagaantsetseg','Батмөрөн','Мөнхнасанбаяржаргал','Туул','Отгонбаясгалан'];
  const actual = await $('name').evaluate((input,names)=>names.map(n=>{
    input.value=n;
    input.dispatchEvent(new Event('input',{bubbles:true}));
    return document.querySelector('#choices button .ko')?.textContent.replace(/\s/g,'');
  }),all);
  assert.deepEqual(actual,all.map(n=>source.변환하기(n,{이름게시물:true}).한글));
  const messages=new Set();
  for(const group of [['Б.Анужин','Батболд Анужин','Bat Erdene'],['','Г','☀','漢字','Чингис','Jennie']]){
    const results=new Set();
    for(const name of group){
      await $('name').fill(name); await blocked();
      assert.equal(await choices.count(),0);
      const error=await $('error').innerText();
      assert.ok(error.trim()); results.add(error); messages.add(error);
    }
    assert.equal(results.size,1);
  }
  assert.equal(messages.size,2);
  assert.deepEqual(actions(),[]);
  // 같은 후보를 다시 고르거나 화면 방향만 바꿔도 필기가 손상되면 안 된다.
  const issues=[];
  const check=(ok,label)=>{ if(!ok) issues.push(label); };
  const inkBounds=()=>$('trace').evaluate(c=>{
    const {width:w,height:h}=c, data=c.getContext('2d').getImageData(0,0,w,h).data;
    let x0=w,x1=-1,y0=h,y1=-1;
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      const pos=(y*w+x)*4;
      if(data[pos+3]<180||data[pos]>60) continue;
      x0=Math.min(x0,x); x1=Math.max(x1,x); y0=Math.min(y0,y); y1=Math.max(y1,y);
    }
    return {w,h,x:x0-w/2,y:y0-h/2,dx:x1-x0+1,dy:y1-y0+1};
  });
  const focusOnWhite=async el=>{
    await page.keyboard.press('Tab');
    await el.focus();
    return el.evaluate(e=>{
      const s=getComputedStyle(e), rgb=s.outlineColor.match(/[\d.]+/g).map(Number);
      return e.matches(':focus-visible') && s.outlineStyle!=='none' && rgb[0]<145 && parseFloat(s.outlineWidth)>=1;
    });
  };
  const shade=await $('name').evaluate(e=>{
    const s=getComputedStyle(e,'::placeholder'),rgb=s.color.match(/[\d.]+/g).map(Number);
    return 255-(255-rgb[0])*(rgb[3]??1)*Number(s.opacity);
  });
  check(shade<=118,'입력 예시 대비');
  let inked;
  for(const [i,name] of sample.entries()){
    const expected=source.변환하기(name,{이름게시물:true}).후보, word=expected.at(-1);
    await $('name').fill(name); await blocked();
    assert.equal(await choices.count(),expected.length);
    await layout();
    await choices.last().click();
    assert.equal((await $('chosen').textContent()).replace(/\s/g,''),word);
    assert.equal(await $('chosen').locator('br').count(),word.length>8?1:0);
    assert.equal(await $('demo').locator('canvas').count(),word.length);
    assert.equal(await $('demo').locator('figcaption').count(),word.length);
    await $('replay').click();
    await $('trace').scrollIntoViewIfNeeded();
    const rows=await $('demo').locator('figure').evaluateAll(els=>[...new Set(els.map(e=>Math.round(e.getBoundingClientRect().top)))].length);
    check(rows===(word.length>8?2:1),'시범 줄 수 '+word.length+'자 '+rows+'줄');
    if (i===0) {
      check(await focusOnWhite(choices.last()),'선택한 표기 초점');
      check(await focusOnWhite($('save')),'저장 초점');
      const shade=await $('trace').evaluate(c=>{
        const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        let darkest=255;
        for(let p=0;p<a.length;p+=4) darkest=Math.min(darkest,255-(255-a[p])*a[p+3]/255);
        return darkest;
      });
      check(shade>60 && shade<=148,'연습판 본 대비 '+shade);
    }
    if (i===2 && phone) {
      const box=await $('trace').boundingBox();
      await page.mouse.move(box.x+box.width/2-65,box.y+box.height/2-48);
      await page.mouse.down();
      await page.mouse.move(box.x+box.width/2+42,box.y+box.height/2+57,{steps:20});
      await page.mouse.up();
      const before=await inkBounds();
      assert.ok(before.dx>90 && before.dy>90);
      for (const [w,h] of [[844,390],[390,844]]) {
        const prev=await inkBounds();
        await page.setViewportSize({width:w,height:h});
        await page.waitForFunction(old=>document.querySelector('#trace').width!==old,prev.w);
        const now=await inkBounds();
        check(['x','y','dx','dy'].every(k=>Math.abs(now[k]-before[k])<=3),
          '회전 전후 필기 범위 '+JSON.stringify({before,now}));
        await layout();
      }
      await $('clear').click();
    }
    if(i===0) {
      const box=await $('trace').boundingBox();
      const point=(x,y)=>[box.x+x*box.width,box.y+y*box.height];
      await page.mouse.move(...point(.12,.27));
      await page.mouse.down(); await page.mouse.move(...point(.21,.7),{steps:14}); await page.mouse.up();
      if(phone) await page.touchscreen.tap(...point(.35,.5));
    }
    await page.evaluate(()=>window.drawn=[]);
    const download=phone?null:page.waitForEvent('download');
    await $('save').click();
    await $('card').waitFor();
    await $('card').evaluate(img=>img.decode());
    // 보이는 상태인지만 보면 카드가 화면 위로 밀려나도 통과한다. 화면이 멈춘 뒤 카드가 통째로 안에 있는지 잰다.
    const spot=await $('card').evaluate(img=>new Promise(done=>{
      let still=0, last=null;
      const look=()=>{
        still=scrollY===last?still+1:0; last=scrollY;
        if(still<8) return requestAnimationFrame(look);
        const {top,bottom}=img.getBoundingClientRect();
        done({top:Math.round(top),bottom:Math.round(bottom),high:innerHeight});
      };
      look();
    }));
    check(spot.top>=0 && spot.bottom<=spot.high,'만든 카드가 화면 밖 '+JSON.stringify(spot));
    assert.ok(await gift.isVisible());
    assert.equal(await quote.getAttribute('href'),fixedURL);
    await preview.scrollIntoViewIfNeeded();
    await preview.evaluate(img=>img.decode());
    assert.deepEqual(await preview.evaluate(img=>[img.naturalWidth,img.naturalHeight]),[1760,1400]);
    const box=await preview.boundingBox();
    assert.ok(Math.abs(box.width/box.height - 1760/1400)<0.01);
    assert.ok(await $('result').evaluate(result=>{
      const elements=['#card','.save-guide','#gift img','#gift figcaption','#gift-quote','#reserve','#level']
        .map(s=>result.querySelector(s).getBoundingClientRect());
      return elements.every((rect,i)=>i===0 || rect.top>=elements[i-1].bottom-1);
    }));
    const png=await $('card').evaluate(img=>img.src);
    assert.match(png,/^data:image\/png;base64,/);
    const bytes=Buffer.from(png.split(',')[1],'base64');
    assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[1080,1350]);
    fs.writeFileSync(path.join(out,width+'-card-'+i+'.png'),bytes);
    if(download) assert.deepEqual(fs.readFileSync(await (await download).path()),bytes);
    const text=await page.evaluate(()=>window.drawn);
    assert.ok(text.some(t=>t.value===name));
    assert.equal(text.filter(t=>/^[가-힣]+$/.test(t.value)).map(t=>t.value).join(''),word);
    assert.equal(text.filter(t=>/^[가-힣]+$/.test(t.value)).length,word.length>8?2:1);
    assert.ok(text.every(t=>t.left>=0 && t.right<=1080 && t.top>=0 && t.bottom<=1350));
    await layout(); await shot('result-'+i);
    if(i===0){
      assert.equal(await page.locator('.gift-notes').count(),0);
      assert.equal(await $('gift-panel').isVisible(),false);
      assert.equal(await quote.getAttribute('aria-expanded'),'false');
      await gift.screenshot({path:path.join(out,width+'-gift.png')});
      check(await focusOnWhite(quote),'견적 링크 초점');

      const before=await inkBounds();
      await choices.last().click();
      check(await $('card').isVisible() && await $('card').getAttribute('src')===png,'같은 후보의 카드 유지');
      check(JSON.stringify(await inkBounds())===JSON.stringify(before),'같은 후보의 손글씨 유지');
      inked=png;

      let openedPopup=false;
      const onPopup=()=>{ openedPopup=true; };
      page.on('popup', onPopup);
      await quote.click();
      assert.equal(openedPopup,false,'견적 단추 클릭 시 새 탭이 열리면 안 됨');
      assert.deepEqual(quotes,[],'견적 설문지 viewform 요청이 가면 안 됨');
      assert.equal(await $('gift-panel').isVisible(),true);
      assert.equal(await quote.getAttribute('aria-expanded'),'true');
      assert.equal(await page.evaluate(()=>document.activeElement?.id),'gift-email');
      await layout();

      // 이미 펼쳐진 상태에서 다시 눌러도 접히지 않고 이메일 칸으로 초점이 이동하며 행동은 한 번만 간다.
      await $('gift-budget').focus();
      await quote.click();
      assert.equal(openedPopup,false);
      assert.equal(await $('gift-panel').isVisible(),true);
      assert.equal(await page.evaluate(()=>document.activeElement?.id),'gift-email');
      for (let t=0; t<40 && !actions().some(r=>r.행동==='name_hangul_gift_quote'); t++) {
        await new Promise(r=>setTimeout(r,25));
      }
      assert.equal(actions().filter(r=>r.행동==='name_hangul_gift_quote').length,1);
      page.off('popup', onPopup);

      assert.equal(await $('gift-email').getAttribute('type'),'email');
      assert.equal(await $('gift-email').getAttribute('inputmode'),'email');
      assert.equal(await $('gift-email').getAttribute('autocomplete'),'email');
      assert.equal(await $('gift-budget').getAttribute('inputmode'),'numeric');

      if (phone) {
        for (const sel of ['#gift-quote','#gift-email','#gift-budget','#gift-currency','#gift-date','.gift-consent-row','#gift-consent','#gift-submit']) {
          const rect = await page.locator(sel).boundingBox();
          assert.ok(rect && rect.height >= 44, `${sel} 터치 높이 44px 미만: ${rect?.height}`);
        }
        await page.setViewportSize({ width: 390, height: 420 });
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        for (const [controlSel, labelSel] of [
          ['#gift-email', 'label[for="gift-email"]'],
          ['#gift-budget', 'label[for="gift-budget"]'],
          ['#gift-currency', 'label[for="gift-budget"]'],
          ['#gift-date', 'label[for="gift-date"]'],
          ['#gift-consent', 'label[for="gift-consent"]'],
        ]) {
          await page.locator(controlSel).focus();
          const fit = await page.evaluate(([cSel, lSel]) => {
            const c = document.querySelector(cSel).getBoundingClientRect();
            const l = document.querySelector(lSel).getBoundingClientRect();
            return { top: Math.min(c.top, l.top), bottom: Math.max(c.bottom, l.bottom), vh: window.innerHeight };
          }, [controlSel, labelSel]);
          assert.ok(fit.top >= 0 && fit.bottom <= fit.vh, `390x420 초점 가시 범위 밖 (${controlSel}): ${JSON.stringify(fit)}`);
        }
        await page.setViewportSize({ width: 390, height: 844 });
        await layout();
      }

      // 잘못된 값(빈 이메일, 깨진 도메인 이메일, 예산 0, 예산 소수점, 빈 날짜, 미동의)마다 요청 0건과 칸 아래 몽골어 알림 및 가시 범위 확인
      await $('gift-submit').click();
      assert.equal(giftPosts.length,0);
      for (const errId of ['gift-email-error','gift-budget-error','gift-date-error','gift-consent-error']) {
        assert.equal(await $(errId).isVisible(),true,errId);
        assert.match(await $(errId).innerText(),/[А-ЯЁӨҮа-яёөү]/);
      }
      assert.equal(await page.evaluate(()=>document.activeElement?.id),'gift-email');
      const emailErrFit = await page.evaluate(() => {
        const l = document.querySelector('label[for="gift-email"]').getBoundingClientRect();
        const e = document.getElementById('gift-email-error').getBoundingClientRect();
        return { top: l.top, bottom: e.bottom, vh: window.innerHeight };
      });
      assert.ok(emailErrFit.top >= 0 && emailErrFit.bottom <= emailErrFit.vh, `이메일 오류 가시 범위 밖: ${JSON.stringify(emailErrFit)}`);

      await $('gift-email').fill('buyer@example..com');
      await $('gift-submit').click();
      assert.equal(giftPosts.length,0);
      assert.equal(await $('gift-email-error').isVisible(),true);

      await $('gift-email').fill('buyer-test@example.com');
      await $('gift-budget').fill('0');
      await $('gift-submit').click();
      assert.equal(giftPosts.length,0);
      assert.equal(await $('gift-email-error').isVisible(),false);
      assert.equal(await $('gift-budget-error').isVisible(),true);
      assert.equal(await page.evaluate(()=>document.activeElement?.id),'gift-budget');

      await $('gift-budget').fill('50000.5');
      await $('gift-submit').click();
      assert.equal(giftPosts.length,0);
      assert.equal(await $('gift-budget-error').isVisible(),true);

      await $('gift-budget').fill('50,000');
      assert.equal(await $('gift-budget-preview').innerText(),'50,000 MNT');
      await $('gift-submit').click();
      assert.equal(giftPosts.length,0);
      assert.equal(await $('gift-budget-error').isVisible(),false);
      assert.equal(await $('gift-date-error').isVisible(),true);
      assert.equal(await page.evaluate(()=>document.activeElement?.id),'gift-date');

      await $('gift-date').fill(quoteDate);
      await $('gift-submit').click();
      assert.equal(giftPosts.length,0);
      assert.equal(await $('gift-date-error').isVisible(),false);
      assert.equal(await $('gift-consent-error').isVisible(),true);
      assert.equal(await page.evaluate(()=>document.activeElement?.id),'gift-consent');

      await $('gift-consent').check();

      // 값을 적다가 글씨를 지우고 카드를 다시 만들어도 적던 값과 펼친 상태가 그대로 유지된다.
      await $('clear').click();
      assert.equal(await gift.isVisible(),false);
      await $('save').click();
      await page.waitForFunction(old=>document.querySelector('#card').src.startsWith('data:image/png')&&document.querySelector('#card').src!==old, inked);
      assert.equal(await $('gift-panel').isVisible(),true);
      assert.equal(await $('gift-email').inputValue(),'buyer-test@example.com');
      assert.equal(await $('gift-budget').inputValue(),'50,000');
      assert.equal(await $('gift-currency').inputValue(),'MNT');
      assert.equal(await $('gift-date').inputValue(),quoteDate);
      assert.equal(await $('gift-consent').isChecked(),true);

      // 네트워크 오류 시 입력 값 보존 및 hello@synk.im 알림 가시 범위 노출
      failGiftSubmit = true;
      expectedConsoleNetErrors = 1;
      await $('gift-submit').click();
      await $('gift-submit-error').waitFor({ state: 'visible' });
      assert.equal(abortedGiftCount,1);
      assert.match(await $('gift-submit-error').innerText(),/hello@synk\.im/);
      const submitErrFit = await $('gift-submit-error').evaluate(el => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, vh: window.innerHeight };
      });
      assert.ok(submitErrFit.top >= 0 && submitErrFit.bottom <= submitErrFit.vh, `전송 실패 안내 가시 범위 밖: ${JSON.stringify(submitErrFit)}`);
      assert.equal(giftPosts.length,0);
      assert.equal(await $('gift-email').inputValue(),'buyer-test@example.com');
      assert.equal(await $('gift-budget').inputValue(),'50,000');
      assert.equal(await $('gift-date').inputValue(),quoteDate);
      failGiftSubmit = false;

      // 정상 제출: 보내는 동안 잠겨 두 번 눌러도 요청 1건, 키 6개, 본문 일치, 접수 글 표시
      giftDelayMs = 120;
      const submitPromise = $('gift-submit').click();
      await page.waitForFunction(()=>document.getElementById('gift-submit')?.disabled === true);
      await page.evaluate(()=>document.getElementById('gift-submit')?.click());
      await submitPromise;
      await $('gift-sent').waitFor({ state: 'visible' });
      giftDelayMs = 0;

      // 접수 직후 350ms 동안은 다시 적기 단추가 비활성화되어 연속 탭으로 눌리지 않는다.
      assert.equal(await $('gift-edit-again').evaluate(el => el.disabled),true);
      await page.evaluate(()=>document.getElementById('gift-edit-again')?.click());
      assert.equal(await $('gift-sent').isVisible(),true);
      assert.equal(await $('gift-form').isVisible(),false);

      assert.equal(giftPosts.length,1);
      assert.equal(giftPosts[0].method,'POST');
      const expectedBody = buildGiftQuoteBody({ budget: '50000', currency: 'MNT', date: quoteDate });
      assert.deepEqual(giftPosts[0].params, [
        [GIFT_FORM_FIELDS.email, 'buyer-test@example.com'],
        [GIFT_FORM_FIELDS.type, GIFT_FORM_TYPE_VALUE],
        [GIFT_FORM_FIELDS.body, expectedBody],
        [GIFT_FORM_FIELDS.consent, GIFT_FORM_CONSENT_VALUE],
        [GIFT_FORM_FIELDS.fvv, '1'],
        [GIFT_FORM_FIELDS.pageHistory, '0'],
      ]);
      assert.equal(await $('gift-form').isVisible(),false);
      assert.equal(await $('gift-sent-email').innerText(),'buyer-test@example.com');
      const sentNoticeText = await $('gift-sent').evaluate(el => {
        const clone = el.cloneNode(true);
        clone.querySelector('#gift-sent-email')?.remove();
        return clone.textContent.replace(/\s+/g, ' ').trim();
      });
      assert.doesNotMatch(sentNoticeText, /\d|₮|₩|\$|MNT|KRW|USD|цаг|хоног|минут|маргааш|өнөөдөр/i);
      if (phone) {
        const againRect = await $('gift-edit-again').boundingBox();
        assert.ok(againRect && againRect.height >= 44, `다시 적기 단추 높이 44px 미만: ${againRect?.height}`);
      }
      await layout();

      for (let t=0; t<40 && !actions().some(r=>r.행동==='name_hangul_gift_sent'); t++) {
        await new Promise(r=>setTimeout(r,25));
      }
      assert.equal(actions().filter(r=>r.행동==='name_hangul_gift_sent').length,1);

      // 보낸 뒤 카드를 다시 만들어도 접수 글이 그대로 유지되고 요청이 더 가지 않는다.
      await $('trace').scrollIntoViewIfNeeded();
      const tbox = await $('trace').boundingBox();
      await page.mouse.move(tbox.x + tbox.width * 0.48, tbox.y + tbox.height * 0.32);
      await page.mouse.down();
      await page.mouse.move(tbox.x + tbox.width * 0.54, tbox.y + tbox.height * 0.62, { steps: 8 });
      await page.mouse.up();
      assert.equal(await gift.isVisible(),false);
      await $('save').click();
      await $('card').waitFor({ state: 'visible' });
      await $('card').evaluate(img=>img.decode());
      assert.equal(await $('gift-sent').isVisible(),true);
      assert.equal(await $('gift-form').isVisible(),false);
      assert.equal(giftPosts.length,1);
      assert.equal(actions().filter(r=>r.행동==='name_hangul_gift_sent').length,1);

      // 350ms 잠금이 풀리면 단추가 활성화되고, 다시 적기를 누르면 적었던 값이 남은 채 입력 칸이 다시 열린다.
      await page.waitForFunction(()=>document.getElementById('gift-edit-again')?.disabled === false);
      await $('gift-edit-again').click();
      assert.equal(await $('gift-form').isVisible(),true);
      assert.equal(await $('gift-sent').isVisible(),false);
      assert.equal(await $('gift-email').inputValue(),'buyer-test@example.com');
      assert.equal(await $('gift-budget').inputValue(),'50,000');
      assert.equal(await page.evaluate(()=>document.activeElement?.id),'gift-email');
      await shot('gift-open');
    }
  }
  const storage=await storageState();
  await $('reserve').click();
  await page.waitForURL(site+'/reserve/?from=name-hangul&lang=mn');
  await page.waitForLoadState('networkidle');
  assert.deepEqual(actions(),['name_hangul_card_save','name_hangul_gift_quote','name_hangul_gift_sent','name_hangul_to_reserve'].map(행동=>({판:'action-v1',쪽:prefix,행동})));
  await checkData(storage);
  assert.equal(abortedConsoleNetCount,1);
  assert.equal(expectedConsoleNetErrors,0);
  assert.deepEqual(errors,[]);
  assert.deepEqual(issues,[]);
  console.log(width,all.length,'개 표기, 거절 9개, 카드 5개, 행동 4종, 화면 안 견적 전송과 저장소 확인');
  await ctx.close();
}
