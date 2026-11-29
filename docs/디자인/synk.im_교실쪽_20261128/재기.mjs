#!/usr/bin/env node
// 교실 쪽 공개 후보를 로컬에서 띄워 한 · 영 1440 · 390에서 잰다(2026-11-28).
//   node docs/디자인/synk.im_교실쪽_20261128/재기.mjs <후보 out 폴더> <공개본 스냅샷 폴더> <캡처 폴더>
// out을 먼저, 없으면 스냅샷을 내준다. 바깥 주소로 가는 요청은 막는다(방문 집계가 세어지지 않게).
// 재는 것: 가로 넘침, 콘솔 오류, 깨진 자산(로컬 404 · 실패), 그림 깨짐. 전체 캡처는 ?still 판이다.
// 넘침과 잘림은 첫 칸 판과, 넷째 칸을 열고 참고 줄을 펼친 판(?still&hang=3) 둘 다에서 잰다.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const [OUT, LIVE, SHOTS] = process.argv.slice(2).map(p => path.resolve(p));
fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  for (const root of [OUT, LIVE]) {
    const f = path.join(root, p);
    if (f.startsWith(root) && fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); return fs.createReadStream(f).pipe(res); }
  }
  res.writeHead(404); res.end('없음');
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ channel: 'chrome' });
const JPG = { type: 'jpeg', quality: 84 };
let bad = 0;
for (const [url, lang] of [['/classroom/', 'ko'], ['/en/classroom/', 'en']]) {
  for (const [w, h, dsf] of [[1440, 900, 1], [390, 844, 1.5]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, isMobile: w < 600, hasTouch: w < 600 });
    const page = await ctx.newPage();
    const errs = [], broken = [], outside = new Set();
    await page.route('**/*', r => { const u = r.request().url(); if (u.startsWith(ORIGIN) || u.startsWith('data:')) return r.continue(); outside.add(new URL(u).host); return r.abort(); });
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to fetch/.test(m.text())) errs.push(m.text()); });
    page.on('response', r => { if (r.url().startsWith(ORIGIN) && r.status() >= 400) broken.push(`${r.status()} ${r.url().slice(ORIGIN.length)}`); });
    page.on('requestfailed', r => { if (r.url().startsWith(ORIGIN)) broken.push(`실패 ${r.url().slice(ORIGIN.length)}`); });
    const go = async q => {
      await page.goto(ORIGIN + url + q, { waitUntil: 'load' });
      await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(async () => { for (const m of document.images) m.loading = 'eager'; await Promise.all([...document.images].map(m => m.decode().catch(() => {}))); });
      await page.waitForTimeout(400);
    };
    // 움직이는 판: 끝까지 내려가며 네 칸을 모두 눌러 오류를 본다.
    await go('');
    for (let y = 0, H = await page.evaluate(() => document.documentElement.scrollHeight); y < H; y += h * .8) { await page.evaluate(v => scrollTo(0, v), y); await page.waitForTimeout(120); }
    for (const row of await page.locator('[data-hang] .lines li').all()) { await row.scrollIntoViewIfNeeded(); await row.click(); await page.waitForTimeout(250); }
    await page.locator('details.refs summary').click();
    // 멈춘 판: 재고 찍는다.
    await go('?still');
    const m = await page.evaluate(() => ({
      over: document.documentElement.scrollWidth - innerWidth,
      imgs: [...document.images].filter(i => !i.naturalWidth).map(i => i.getAttribute('src')),
      clipped: [...document.querySelectorAll('.bar90 i, .say3 b, .five h3, .years li')].filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > e.parentElement.getBoundingClientRect().right + 1).map(e => e.textContent.slice(0, 24)),
      nav: document.querySelector('.nav ul a').getAttribute('href'),
    }));
    await page.screenshot({ path: path.join(SHOTS, `${lang}_${w}_전체.jpg`), fullPage: true, ...JPG });
    await page.addStyleTag({ content: '.nav{position:absolute!important}' });
    await page.locator('.edge li.e.first').screenshot({ path: path.join(SHOTS, `${lang}_${w}_말하기.jpg`), ...JPG });
    // 넷째 칸(영어 수업)을 연 판과 참고 줄을 펼친 판도 잰다.
    await go('?still&hang=3');
    await page.locator('details.refs').evaluate(d => { d.open = true; });
    await page.waitForTimeout(200);
    const m2 = await page.evaluate(() => ({
      over: document.documentElement.scrollWidth - innerWidth,
      on: document.querySelector('[data-hang] .lines li.on .no')?.textContent,
      clipped: [...document.querySelectorAll('.refs p, .refs a, .hang-pane.on .hc-list b, .hang-pane.on .hc-top, .hang-pane.on .hang-foot')].filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1).map(e => e.textContent.slice(0, 24)),
    }));
    if (m2.on !== '04') m2.clipped.push(`넷째 칸이 열리지 않음(${m2.on})`);
    m.over = Math.max(m.over, m2.over); m.clipped.push(...m2.clipped);
    await page.locator('[data-hang]').screenshot({ path: path.join(SHOTS, `${lang}_${w}_영어수업_참고.jpg`), ...JPG });
    await page.locator('details.refs').screenshot({ path: path.join(SHOTS, `${lang}_${w}_참고줄.jpg`), ...JPG });
    const fail = m.over > 0 || errs.length || broken.length || m.imgs.length || m.clipped.length; if (fail) bad++;
    console.log(`${lang} ${w}: 가로 넘침 ${m.over}px · 콘솔 오류 ${errs.length} · 깨진 자산 ${broken.length} · 깨진 그림 ${m.imgs.length} · 잘린 글자 ${m.clipped.length} · 윗줄 첫 링크 ${m.nav} · 막은 바깥 주소 ${[...outside].join(', ') || '없음'}`);
    for (const x of [...errs, ...broken, ...m.imgs, ...m.clipped]) console.log('   ', x);
    await ctx.close();
  }
}
await browser.close(); server.close();
process.exit(bad ? 1 : 0);
