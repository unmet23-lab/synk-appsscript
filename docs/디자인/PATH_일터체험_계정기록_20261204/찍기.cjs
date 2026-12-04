'use strict';
/* 시안 캡처: 저장소 뿌리를 잠깐 정적 서버로 열어(파일로 열면 브라우저가 글꼴을 막는다) 가 · 나 · 다의 화면을 390과 1440으로 찍는다.
 *   node docs/디자인/PATH_일터체험_계정기록_20261204/찍기.cjs                 모두
 *   node docs/디자인/PATH_일터체험_계정기록_20261204/찍기.cjs 가 1 2a         방향과 화면만 골라서
 * 390은 휴대폰 틀(&폰=1, 기기 배율 2), 1440은 900 높이 창(배율 1)이고 둘 다 쪽 전체를 찍는다.
 * 찍은 뒤 쪽마다 가로 넘침, 잘린 글(넘친 글 상자), 글꼴이 실제로 쓰였는지를 표로 남긴다(캡처/점검.json). */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const ROOT = path.resolve(__dirname, '../../..');
const { chromium } = require(path.join(ROOT, 'node_modules/playwright'));
const { 화면시험, 닫기 } = require(path.join(ROOT, 'tools/lib/화면시험.cjs'));
const OUT = path.join(__dirname, '캡처');
const DIRS = ['가', '나', '다'];
const SCREENS = ['1', '2', '2a', '2b', '3', '3a', '4', '4x'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };

function serve() {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

화면시험({ 분: 15 }, async () => {
  const args = process.argv.slice(2);
  const dirs = DIRS.filter((d) => !args.some((a) => DIRS.includes(a)) || args.includes(d));
  const screens = SCREENS.filter((n) => !args.some((a) => SCREENS.includes(a)) || args.includes(n));
  fs.mkdirSync(OUT, { recursive: true });
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}/docs/${encodeURIComponent('디자인')}/${encodeURIComponent('PATH_일터체험_계정기록_20261204')}/${encodeURIComponent('시안')}`;
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const report = fs.existsSync(path.join(OUT, '점검.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, '점검.json'), 'utf8')) : {};
  try {
    for (const width of [390, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: width === 390 ? 2 : 1, isMobile: width === 390, hasTouch: width === 390 });
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      for (const dir of dirs) for (const screen of screens) {
        const url = `${base}/${encodeURIComponent(dir)}.html?s=${screen}${width === 390 ? `&${encodeURIComponent('폰')}=1` : ''}`;
        const errors = [];
        page.removeAllListeners('pageerror'); page.on('pageerror', (e) => errors.push(String(e.message || e)));
        await page.goto(url, { waitUntil: 'networkidle' });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(250);
        const check = await page.evaluate(() => {
          const doc = document.documentElement;
          const overflowX = Math.max(doc.scrollWidth, document.body.scrollWidth) - window.innerWidth;
          const cut = [];
          for (const el of document.querySelectorAll('body *')) {
            if (!el.children.length && el.textContent.trim() && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible') cut.push(el.textContent.trim().slice(0, 40));
          }
          const fonts = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family} ${f.weight}`);
          return { overflowX, cut: cut.slice(0, 8), fonts: [...new Set(fonts)], height: doc.scrollHeight };
        });
        const name = `${dir}-${screen}-${width}.png`;
        // 쪽 전체를 찍을 때 창을 쪽 높이만큼 늘린다. 그래야 아래에 붙는 막대(앱 탭 · 남기기 줄)가 쪽 끝에 놓이고 가운데를 가리지 않는다.
        // 2b(물음 창)는 한 화면짜리라 그대로 찍는다.
        const tall = screen !== '2b';
        if (tall) for (let i = 0; i < 3; i++) {
          const h = await page.evaluate(() => document.documentElement.scrollHeight);
          const now = page.viewportSize().height;
          if (h <= now) break;
          await page.setViewportSize({ width, height: h });
          await page.waitForTimeout(150);
        }
        await page.screenshot({ path: path.join(OUT, name), fullPage: !tall });
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        report[name] = { ...check, errors };
        console.log(name, `높이 ${check.height}`, check.overflowX > 0 ? `가로 넘침 ${check.overflowX}px` : '', check.cut.length ? `잘림 ${check.cut.join(' | ')}` : '', errors.length ? `오류 ${errors.join(' | ')}` : '');
      }
      await context.close();
    }
  } finally {
    fs.writeFileSync(path.join(OUT, '점검.json'), JSON.stringify(report, null, 1));
    await 닫기(browser);
    server.close();
  }
});
