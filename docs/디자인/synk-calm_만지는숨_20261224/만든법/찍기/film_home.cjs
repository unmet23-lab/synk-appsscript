// 첫 화면에 빛이 드는 순간을 한 장씩 찍는다: node film_home.cjs <첫 쪽 주소> <나갈 폴더> <너비x높이@배율> <초> [초당 장수]
const fs = require('fs'), path = require('path'); const { chromium } = require('playwright');
(async () => {
  const [url, out, size, secs, fps = '30'] = process.argv.slice(2); const [, w, h, d] = size.match(/(\d+)x(\d+)@([\d.]+)/).map(Number); const F = Number(fps), N = Math.round(Number(secs) * F);
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: d, hasTouch: w < 800, isMobile: w < 800 }); p.on('pageerror', (e) => console.log('[오류]', e.message.slice(0, 200)));
    await p.goto(url, { waitUntil: 'load' }); await p.evaluate(() => document.fonts.ready);
    await p.evaluate(async () => { const v = [...document.querySelectorAll('.room video')]; await Promise.all(v.map((x) => x.readyState > 2 ? 0 : new Promise((r) => { x.oncanplaythrough = r; setTimeout(r, 6000); }))); v.forEach((x) => { x.removeAttribute('autoplay'); x.pause(); x.play = () => Promise.resolve(); }); document.getAnimations().forEach((a) => a.pause()); });
    for (let i = 0; i < N; i += 1) {
      await p.evaluate(async (t) => { document.getAnimations().forEach((a) => { a.currentTime = t * 1000; }); await Promise.all([...document.querySelectorAll('.room video')].map((v) => new Promise((r) => { const to = (t + .4) % v.duration; if (Math.abs(v.currentTime - to) < 1e-3) { r(); return; } v.onseeked = r; v.currentTime = to; setTimeout(r, 1500); }))); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }, i / F);
      await p.screenshot({ path: path.join(out, `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 95 });
    }
    console.log('찍음', N, '장'); await p.close();
  } finally { await b.close(); }
})().catch((e) => { console.error(e.message.slice(0, 400)); process.exit(1); });
