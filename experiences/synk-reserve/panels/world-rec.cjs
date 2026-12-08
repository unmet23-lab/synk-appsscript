// 사전예약 WORLD 칸 영상의 프레임: 「오늘의 하루」 3D 장면(experiences/school-front/today3d)을 화면 장치 없이 한 프레임씩 그려 PNG로 받는다.
//   node experiences/synk-reserve/panels/world-rec.cjs <프레임 폴더> ['{"secs":8.6,...}']
// 기본값이 12-07 판이다: 「어디에서 만날까요」(where-shall-we-meet) 두 줄, 540×675 × 2배 = 1080×1350, 30fps 8.6초,
// 8초마다 1.0초부터 0.18초 간격으로 한 글자씩 켜고 5.6초에 끈다, 카메라는 8초에 한 번 좌우로 아주 작게 흔든다.
// 이어서 world-loop.py가 이음매 없는 8초 고리로 잇는다(README.md).
'use strict';
const path = require('path'), fs = require('fs');
const HERE = __dirname;
const REPO = path.resolve(HERE, '../../..');
const { chromium } = require(path.join(REPO, 'node_modules/playwright'));
const ROOT = path.join(REPO, 'experiences/school-front');
const [, , outDir = path.join(require('os').tmpdir(), 'synk-reserve-world-frames'), optsJson = '{}'] = process.argv;
const O = Object.assign({ w: 540, h: 675, fps: 30, secs: 8.6, pre: 8, pack: 'where-shall-we-meet', kind: 'phone', top: 0.36, bottom: 0.95, fw: 0.9, onAt: 1.0, gap: 0.18, holdTo: 5.6, sway: 0.10, period: 8, shotsOnly: '' }, JSON.parse(optsJson));
const TYPE = { html: 'text/html; charset=utf-8', mjs: 'text/javascript', js: 'text/javascript', json: 'application/json', webp: 'image/webp', bin: 'application/octet-stream' };
(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: O.w, height: O.h }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.on('pageerror', e => console.log('오류', String(e).slice(0, 400)));
    page.on('console', m => { if (m.type() === 'error') console.log('콘솔', m.text().slice(0, 300)); });
    await page.route('http://world.test/**', r => {
      const u = decodeURIComponent(new URL(r.request().url()).pathname).slice(1);
      const f = u === 'rec.html' ? path.join(HERE, 'world-rec.html') : path.join(ROOT, u);
      if (!fs.existsSync(f)) { console.log('없음', u); return r.fulfill({ status: 404, body: '' }); }
      return r.fulfill({ body: fs.readFileSync(f), headers: { 'content-type': TYPE[path.extname(f).slice(1)] || 'application/octet-stream' } });
    });
    const qs = new URLSearchParams({ w: O.w, h: O.h, pack: O.pack, kind: O.kind, top: O.top, bottom: O.bottom, fw: O.fw });
    await page.goto('http://world.test/rec.html?' + qs, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__ready || window.__err, null, { timeout: 120000 });
    const err = await page.evaluate(() => window.__err); if (err) throw new Error(err);
    const n = await page.evaluate(() => window.__scene.n);
    console.log('글자 수', n);
    // 시간표: 앞 pre초는 흔들림 용수철을 고르게 하려고 그리기만 하고 버린다
    const dt = 1 / O.fps, total = Math.round(O.secs * O.fps), pre = Math.round(O.pre * O.fps);
    await page.evaluate((O) => {
      const s = window.__scene; window.__t = -O.pre; window.__lit = new Array(s.n).fill(false);
      for (let i = 0; i < s.n; i++) s.light(i, 0, 'amber');
    }, O);
    const shots = O.shotsOnly ? O.shotsOnly.split(',').map(Number) : null;
    for (let k = -pre; k < total; k++) {
      await page.evaluate(({ O, dt }) => {
        const s = window.__scene, t = window.__t; const ph = ((t % O.period) + O.period) % O.period;
        s.look(O.sway * Math.sin(2 * Math.PI * t / O.period), 0);
        if (t >= 0) {
          for (let i = 0; i < s.n; i++) {
            const on = ph >= O.onAt + i * O.gap && ph < O.holdTo;
            if (on && !window.__lit[i]) { window.__lit[i] = true; s.light(i, 1, 'amber'); s.press(i, -2.6); }
            if (!on && window.__lit[i]) { window.__lit[i] = false; s.light(i, 0, 'amber'); }
          }
        }
        window.__step(dt); window.__t = t + dt;
      }, { O, dt });
      if (k >= 0 && (!shots || shots.includes(k))) {
        const b64 = await page.evaluate(() => document.getElementById('c').toDataURL('image/png').split(',')[1]);
        fs.writeFileSync(path.join(outDir, `f${String(k).padStart(4, '0')}.png`), Buffer.from(b64, 'base64'));
      }
    }
    console.log('프레임', total, outDir);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
