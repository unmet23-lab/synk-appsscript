// WORLD 앞면을 로컬에서 띄워 휴대폰 화면으로 찍는다. 그림 몇 장은 다른 파일로 바꿔 끼운다(결 비교용, 2026-12-04).
//   node render.cjs <출력폴더> <이름> "<쿼리>" [바꿀주소=파일 ...]
//   예) node render.cjs out more_photo "v=more&lang=mn" assets/ph/ph9-greet.webp=C:/.../greet_photo.png
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('C:/Users/q1212/Documents/SYNK-appsscript/node_modules/playwright');
const { 화면시험, 닫기 } = require('C:/Users/q1212/Documents/SYNK-appsscript/tools/lib/화면시험.cjs');

const ROOT = path.resolve('C:/Users/q1212/Documents/SYNK-appsscript/experiences');
const MIME = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.woff': 'font/woff', '.otf': 'font/otf', '.ttf': 'font/ttf', '.json': 'application/json', '.svg': 'image/svg+xml' };
const [OUT, NAME, QUERY, ...SWAPS] = process.argv.slice(2);
const swap = Object.fromEntries(SWAPS.map(s => { const i = s.indexOf('='); return [s.slice(0, i), s.slice(i + 1)]; }));

화면시험({ 분: 4 }, async () => {
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const rel = u.replace(/^\/world-front\//, '');
    const sw = swap[rel];
    const file = sw ? path.resolve(sw) : path.resolve(path.join(ROOT, u));
    if (!file.startsWith(ROOT) && !sw) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (e, buf) => {
      if (e) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(buf);
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'mn-MN', reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.goto(`http://127.0.0.1:${port}/world-front/index.html?${QUERY}`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForTimeout(4500);
    await page.evaluate(() => document.fonts.ready);
    fs.mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: path.join(OUT, `${NAME}.png`) });
    const box = await page.evaluate(() => { const r = document.querySelector('.jhero .pcard, .night .ph'); if (!r) return null; const b = r.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
    console.log(NAME, 'hero', JSON.stringify(box), 'errs', JSON.stringify(errs));
  } finally {
    await 닫기(browser);
    server.close();
  }
});
