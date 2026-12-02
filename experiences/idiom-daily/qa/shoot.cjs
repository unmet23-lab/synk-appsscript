'use strict';
/* 하루 세 문제 관용구 마감 점검: 390×844 휴대폰 화면에서 잘린 글, 넘치는 줄, 겹침을 본다.
 *   node experiences/idiom-daily/qa/shoot.cjs
 * 찍는 그림(qa/): 1-first.png 첫 문제 · 2-answered.png 답한 뒤 · 3-done.png 끝 화면 · 4-q2.png · 5-q3.png · 6-blocked.png
 * 그리고 15문제 × 꼴 셋을 하나씩 열어 답까지 눌러 보며 넘침을 센다. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { 화면시험, 닫기 } = require('../../../tools/lib/화면시험.cjs');

const ROOT = path.resolve(__dirname, '..');
const OUT = __dirname;
const TODAY = '2026-12-02';
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2' };
const KEY = 'synk.idiomDaily.v1';

function serve() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    // synk.im 공용 방문 셈 태그는 이 폴더 밖에 있다. 시험 주소에서는 셈도 하지 않으니 빈 모듈로 답한다
    if (url === '/assets/v10/visit-count.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(''); return; }
    const file = path.join(ROOT, url.endsWith('/') ? url + 'index.html' : url);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

// 넘침 · 잘림 · 겹침 셈
const MEASURE = () => {
  const out = [];
  const vw = window.visualViewport ? window.visualViewport.width : innerWidth;
  if (document.documentElement.scrollWidth > vw + 0.5) out.push(`가로 넘침 ${document.documentElement.scrollWidth} > ${vw}`);
  for (const el of document.querySelectorAll('main *')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (r.right > vw + 0.5 || r.left < -0.5) out.push(`화면 밖: ${el.className || el.tagName} ${Math.round(r.left)}~${Math.round(r.right)}`);
    const cs = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible' && el.tagName !== 'INPUT') out.push(`잘림(가로): ${el.className || el.tagName}`);
  }
  // 겹침: 글이 있는 잎 요소의 가운데를 다른 요소가 덮는지
  for (const el of document.querySelectorAll('main p, main h1, main h2, main .txt, main .mark, main .tile, main .w, main .m, main .again, main .tag, main .lbl, main .src')) {
    const r = el.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > innerHeight) continue;
    const x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 10);
    const hit = document.elementFromPoint(x, y);
    if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) out.push(`겹침: ${el.className || el.tagName} 위에 ${hit.className || hit.tagName}`);
  }
  return out;
};

async function newPage(browser, base, seed, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR' });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00`));
  if (opts.blockStorage) {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
    });
  } else if (seed) {
    await page.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [KEY, JSON.stringify(seed)]);
  }
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // 크롬이 따로 묻는 /favicon.ico 404는 이 쪽의 일이 아니다. 쪽이 부르는 파일의 실패는 아래 response에서 경로와 함께 센다
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page, errors };
}

화면시험({ 분: 6 }, async () => {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}/`;
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data.json'), 'utf8'));
  const browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => chromium.launch({ channel: 'msedge', headless: true }));
  const problems = [];
  try {
    // 지난 이틀을 끝냈고, 어제 하나를 헷갈린 사람
    const core = await import(path.join(ROOT, 'core.mjs').replace(/\\/g, '/').replace(/^([A-Z]):/, 'file:///$1:'));
    let s = core.emptyState();
    for (const [d, res] of [['2026-11-29', [true, true, true]], ['2026-11-30', [true, false, true]], ['2026-12-01', [false, true, true]]]) {
      s = core.ensureToday(data.items, s, d);
      res.forEach((ok, i) => { s = core.answer(s, d, i, ok); });
    }
    const { ctx, page, errors } = await newPage(browser, base, s);
    const shot = async (name) => {
      problems.push(...(await page.evaluate(MEASURE)).map((p) => `${name}: ${p}`));
      await page.screenshot({ path: path.join(OUT, name), fullPage: true });
    };
    await shot('1-first.png');
    // 첫 문제는 일부러 틀린 답을 고른다(빨강 ✗와 초록 ✓가 함께 보이게)
    const wrong = await page.$$eval('.pick', (bs) => bs.length);
    const plan = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).days, KEY);
    const q0 = plan[TODAY].q[0];
    const item0 = data.items.find((x) => x.id === q0.id);
    const opts = core.choices(item0, q0.format, TODAY);
    await page.locator('.pick').nth(opts.findIndex((o) => !o.correct)).click();
    await page.waitForSelector('.after');
    await shot('2-answered.png');
    await page.click('.primary');
    await page.waitForSelector('.pick');
    await shot('4-q2.png');
    await page.locator('.pick').first().click();
    await page.click('.primary');
    await page.waitForSelector('.pick');
    await shot('5-q3.png');
    await page.locator('.pick').first().click();
    await page.click('.primary');
    await page.waitForSelector('.done');
    await page.waitForTimeout(400);
    await shot('3-done.png');
    // 다시 열면 끝 화면이 그대로 나온다
    await page.reload({ waitUntil: 'networkidle' });
    if (!(await page.$('.done'))) problems.push('다시 열었을 때 끝 화면이 아니다');
    problems.push(...errors.map((e) => `오류: ${e}`));
    await ctx.close();
    if (wrong < 2) problems.push('보기가 둘보다 적다');

    // 저장이 막힌 브라우저
    {
      const b = await newPage(browser, base, null, { blockStorage: true });
      for (let i = 0; i < 3; i += 1) {
        await b.page.locator('.pick').first().click();
        await b.page.click('.primary');
      }
      await b.page.waitForSelector('.done');
      await b.page.waitForTimeout(400);
      problems.push(...(await b.page.evaluate(MEASURE)).map((p) => `6-blocked: ${p}`));
      if (!(await b.page.textContent('.done')).includes('저장하지 못해요')) problems.push('저장 막힘 안내가 없다');
      await b.page.screenshot({ path: path.join(OUT, '6-blocked.png'), fullPage: true });
      problems.push(...b.errors.map((e) => `막힘 오류: ${e}`));
      await b.ctx.close();
    }

    // 15문제 × 꼴 셋: 첫 칸에 그 문제를 그 꼴로 세운 계획을 넣고 열어 답까지 누른다
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const page2 = await ctx2.newPage();
    await page2.clock.setFixedTime(new Date(`${TODAY}T09:00:00`));
    await page2.goto(base, { waitUntil: 'networkidle' });
    let checked = 0;
    for (const it of data.items) {
      for (const format of core.FORMATS) {
        const others = data.items.filter((x) => x.id !== it.id).slice(0, 2);
        const st = { v: 1, review: [], days: { [TODAY]: { q: [{ id: it.id, format, review: 'yesterday' }, ...others.map((o, i) => ({ id: o.id, format: core.FORMATS[(core.FORMATS.indexOf(format) + i + 1) % 3], review: null }))], a: [null, null, null] } } };
        await page2.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(st)]);
        await page2.reload({ waitUntil: 'networkidle' });
        problems.push(...(await page2.evaluate(MEASURE)).map((p) => `${it.idiom}/${format}: ${p}`));
        await page2.locator('.pick').first().click();
        await page2.waitForSelector('.after');
        problems.push(...(await page2.evaluate(MEASURE)).map((p) => `${it.idiom}/${format} 답한 뒤: ${p}`));
        checked += 1;
      }
    }
    await ctx2.close();
    console.log(JSON.stringify({ 찍은그림: ['1-first.png', '2-answered.png', '3-done.png', '4-q2.png', '5-q3.png', '6-blocked.png'].map((f) => path.join(OUT, f)), 훑은화면: checked * 2, 걸림: problems }, null, 1));
    if (problems.length) process.exitCode = 1;
  } finally {
    await 닫기(browser);
    server.close();
  }
});
