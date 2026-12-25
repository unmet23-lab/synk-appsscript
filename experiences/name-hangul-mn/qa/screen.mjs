// Chrome에서 공개 사본의 모든 요청을 가로채 기기 밖으로 보내지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { build } from '../build.mjs';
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
const mime = { '.html':'text/html', '.css':'text/css', '.mjs':'text/javascript', '.woff2':'font/woff2', '.webp':'image/webp' };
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
  const errors=[], logs=[], posts=[], requests=[], quotes=[];
  page.on('console', m => { logs.push(m.text()); if (m.type()==='error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  page.on('requestfailed', r => errors.push(r.url()));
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
  async function storageState() {
    return page.evaluate(()=>JSON.stringify([localStorage,sessionStorage,location.href]));
  }
  async function checkData(before='') {
    const after=await storageState();
    const evidence=JSON.stringify([requests,posts,logs,before,after]);
    for (const value of [...sample,...sample.flatMap(n=>source.변환하기(n,{이름게시물:true}).후보)]) {
      assert.ok(!evidence.includes(value) && !evidence.includes(encodeURIComponent(value)), '입력값 노출');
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
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.locator('html').getAttribute('lang'),'mn');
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
      await gift.screenshot({path:path.join(out,width+'-gift.png')});
      check(await focusOnWhite(quote),'견적 링크 초점');
      const popup=page.waitForEvent('popup');
      await quote.click();
      const form=await popup;
      await form.waitForLoadState();
      assert.equal(await form.title(),'Quote test');
      assert.equal(await form.evaluate(()=>window.opener),null);
      assert.deepEqual(quotes,[{ method:'GET',referer:undefined,url:fixedURL }]);
      await form.close();
      assert.equal(await $('card').getAttribute('src'),png);
      const before=await inkBounds();
      await choices.last().click();
      check(await $('card').isVisible() && await $('card').getAttribute('src')===png,'같은 후보의 카드 유지');
      check(JSON.stringify(await inkBounds())===JSON.stringify(before),'같은 후보의 손글씨 유지');
      inked=png;
      await $('clear').click();
      await $('save').click();
      await page.waitForFunction(old=>document.querySelector('#card').src.startsWith('data:image/png')&&document.querySelector('#card').src!==old, inked);
    }
  }
  const storage=await storageState();
  await $('reserve').click();
  await page.waitForURL(site+'/reserve/?from=name-hangul&lang=mn');
  await page.waitForLoadState('networkidle');
  assert.deepEqual(actions(),['name_hangul_card_save','name_hangul_gift_quote','name_hangul_to_reserve'].map(행동=>({판:'action-v1',쪽:prefix,행동})));
  await checkData(storage);
  assert.deepEqual(errors,[]);
  assert.deepEqual(issues,[]);
  console.log(width,all.length,'개 표기, 거절 9개, 카드 5개, 행동 3종, 견본과 새 탭, 요청과 저장소 확인');
  await ctx.close();
}
