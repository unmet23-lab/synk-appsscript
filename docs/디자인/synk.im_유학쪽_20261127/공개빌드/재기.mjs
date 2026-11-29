#!/usr/bin/env node
// 공개 후보를 synk.im 주소로 열어 잰다(2026-11-28). 후보에 있는 파일은 후보에서, 나머지는 지금 공개본에서 받는다.
//   node 재기.mjs <출력 폴더> [--og] [--찍기 <폴더>]
// 재는 것: 네 쪽 × 1440 · 390에서 가로 넘침, 콘솔 오류, 깨진 자산(4xx · 5xx · 실패). GET이 아닌 요청(방문 집계)은 보내지 않는다.
// --og는 첫 화면을 1200×630으로 찍어 이 폴더 og/에 둔다. 그 뒤 짓기를 한 번 더 돌린다.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const OUT = path.resolve(args[0]);
const OG = args.includes('--og');
const SHOT = args.includes('--찍기') ? path.resolve(args[args.indexOf('--찍기') + 1]) : null;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.js': 'text/javascript; charset=utf-8' };
const PAGES = [['study-abroad-ko', '/study-abroad/'], ['study-abroad-en', '/en/study-abroad/'], ['korean-ko', '/korean/'], ['korean-en', '/en/korean/']];

const browser = await chromium.launch({ channel: 'chrome' });
let bad = 0;
async function open(url, w, h, dsf) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, isMobile: w < 600, hasTouch: w < 600 });
  const page = await ctx.newPage();
  const log = { console: [], broken: [], local: 0 };
  await page.route('**/*', route => {
    const req = route.request(), u = new URL(req.url());
    if (req.method() !== 'GET') return route.abort();
    if (u.hostname === 'synk.im') {
      let f = path.join(OUT, decodeURIComponent(u.pathname));
      if (u.pathname.endsWith('/')) f = path.join(f, 'index.html');
      if (fs.existsSync(f) && fs.statSync(f).isFile()) { log.local++; return route.fulfill({ body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' }); }
    }
    return route.continue();
  });
  page.on('console', m => { if (m.type() === 'error') log.console.push(m.text()); });
  page.on('pageerror', e => log.console.push(e.message));
  page.on('response', r => { if (r.status() >= 400) log.broken.push(r.status() + ' ' + r.url()); });
  page.on('requestfailed', r => { if (r.method() === 'GET') log.broken.push('실패 ' + (r.failure()?.errorText || '') + ' ' + r.url()); });
  await page.goto('https://synk.im' + url, { waitUntil: 'load', timeout: 90000 });
  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
  await page.evaluate(async () => {
    await document.fonts.ready;
    document.querySelectorAll('img[loading=lazy]').forEach(i => { i.loading = 'eager'; });
    await Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
  });
  await page.waitForTimeout(500);
  return { ctx, page, log };
}

for (const [name, url] of PAGES) {
  if (OG) {
    const { ctx, page } = await open(url + '?still', 1200, 630, 1);
    await page.evaluate(() => document.querySelectorAll('.synk-launch-notice,[data-launch-notice]').forEach(e => e.remove()));
    fs.mkdirSync(path.join(HERE, 'og'), { recursive: true });
    await page.screenshot({ path: path.join(HERE, 'og', name + '.jpg'), type: 'jpeg', quality: 86 });
    await ctx.close();
    console.log('공유 그림', name);
    continue;
  }
  for (const [w, h, dsf] of [[1440, 900, 1], [390, 844, 2]]) {
    const { ctx, page, log } = await open(url + '?still', w, h, dsf);
    const m = await page.evaluate(() => ({
      over: document.documentElement.scrollWidth - innerWidth,
      noimg: [...document.images].filter(i => !i.naturalWidth).map(i => i.currentSrc || i.src),
      fx: getComputedStyle(document.querySelector('.fx-row')).display,
      road: document.querySelector('.nav a[data-g=road]').getAttribute('href'),
      note: !!document.querySelector('.foot-note'),
      h1: document.querySelector('h1').textContent,
    }));
    if (SHOT) { fs.mkdirSync(SHOT, { recursive: true }); await page.screenshot({ path: path.join(SHOT, `${name}_${w}.jpg`), fullPage: true, type: 'jpeg', quality: 82 }); }
    const ok = m.over <= 0 && !log.console.length && !log.broken.length && !m.noimg.length && m.fx === 'grid' && !m.note;
    if (!ok) bad++;
    console.log(`${ok ? '통과' : '걸림'} ${url} ${w} | 가로 넘침 ${m.over} · 콘솔 오류 ${log.console.length} · 깨진 자산 ${log.broken.length + m.noimg.length} · 후보에서 받은 파일 ${log.local} · h1 「${m.h1}」 · 윗줄 ${m.road}`);
    for (const x of [...log.console, ...log.broken, ...m.noimg]) console.log('   ', x);
    await ctx.close();
  }
}
await browser.close();
process.exit(bad ? 1 : 0);
