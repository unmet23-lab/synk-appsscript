// 갤럭시에서 쓸 재는 화면(?check)이 세 가지를 끝까지 재고 값을 적는지 본다. 기다리는 시간만 열두 배 빨리 돌린다.
//   node 재는화면.cjs <그림을 둘 폴더>
const http = require('http'), fs = require('fs'), path = require('path');
const HERE = path.resolve(__dirname, '../../시안'), MAIN = 'C:/Users/q1212/Documents/SYNK-appsscript', out = process.argv[2];
const { chromium } = require(require.resolve('playwright', { paths: [MAIN] }));
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm' };
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const server = http.createServer((q, r) => {
    const f = path.join(HERE, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    if (!f.startsWith(HERE) || !fs.existsSync(f)) { r.writeHead(204).end(); return; }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  });
  await new Promise((k) => server.listen(0, '127.0.0.1', k));
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage(), bad = [];
  page.on('pageerror', (e) => bad.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') bad.push(m.text()); });
  await page.addInitScript(() => {
    const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms >= 1000 ? ms / 12 : ms, ...a);
    let t = 0; setInterval(() => {                                  // 두 손의 잔떨림: 0.2헤르츠 0.3도와 9헤르츠 0.05도
      t += 1 / 60; const e = new Event('deviceorientation');
      Object.assign(e, { alpha: 0, beta: 38 + 0.3 * Math.sin(t * 1.3) + 0.05 * Math.sin(t * 56), gamma: 0.25 * Math.cos(t * 1.1) + 0.05 * Math.cos(t * 58) }); window.dispatchEvent(e);
    }, 16);
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/?check`);
  await page.waitForSelector('#check button', { timeout: 60000 });
  await page.touchscreen.tap(180, 120); await page.waitForTimeout(600); await page.screenshot({ path: `${out}/1_처음.png` });
  const done = async (name) => page.waitForFunction((n) => document.querySelector('#c-say').textContent.startsWith(n), name, { timeout: 90000 });
  const go = (k) => page.tap(`#check [data-go=${k}]`);
  await go('follow'); await page.waitForTimeout(500); await page.screenshot({ path: `${out}/2_재는중.png` }); await done('다 쟀어요');
  await go('shake'); await done('다 쟀어요');
  await go('last'); await page.waitForTimeout(6500); await page.tap('#check [data-go=stop]'); await done('다 쟀어요');
  await go('copy'); await done('복사했어요');
  const text = await page.evaluate(() => navigator.clipboard.readText()); console.log(text);
  await page.screenshot({ path: `${out}/3_끝.png` });
  for (const [what, ok] of [['따라오나를 적는다', /1\. 따라오나: 기울기 신호 1초에/.test(text)], ['떨림 셋을 적는다', /책상 떨림.*두 손 떨림.*배 위 떨림/.test(text)], ['버티나를 적는다', /3\. 버티나: .*분, 1초에 그린 장 \d+장/.test(text)], ['모름과 NaN이 없다', !/NaN/.test(text)], ['기기를 함께 적는다', /기기: /.test(text)], ['콘솔에 탈이 없다 ' + bad.join(' / '), !bad.length]]) console.log(ok ? '좋음' : '탈', what);
  await browser.close(); server.close(); process.exit(0);
})().catch((e) => { console.log('탈', e.message); process.exit(1); });
