// BRIA RMBG 3.0 웹 데모를 한 걸음마다 2배 해상도(1080×1920)로 찍는 녹화 — Y97 rec_sr.cjs를 이 도구에 맞춘 판(12-02).
//   node rec_bg.cjs <나갈 폴더> <넣을 그림> [--토큰없이]
// 걸음마다 page.screenshot을 frames/에 두고 찍은 시각을 frames.json, 누른 곳과 때를 events.json에 둔다(커서는 편집에서 그린다).
// 허깅페이스 토큰(PRO 몫)은 이 Space 요청에만 싣는다. --토큰없이면 로그인 없는 몫으로 돈다(무료로 되는지 보는 시험).
const path = require('path');
const { chromium } = require(path.resolve(__dirname, '../../../../../node_modules/playwright'));
const fs = require('fs');
const args = process.argv.slice(2);
const OUT = args[0]; const IMG = args[1];
const NO_TOKEN = args.includes('--토큰없이');
const HOST = 'https://briaai-bria-rmbg-3-0.hf.space';
const FR = path.join(OUT, 'frames'); fs.mkdirSync(FR, { recursive: true });
const ev = []; const frames = []; let t0 = 0; let P = null;
const now = () => +((Date.now() - t0) / 1000).toFixed(3);
const log = (name, extra = {}) => { const e = { t: now(), name, at: new Date().toISOString(), frame: frames.length, ...extra }; ev.push(e); console.log(JSON.stringify(e)); fs.writeFileSync(path.join(OUT, 'events.json'), JSON.stringify(ev, null, 1)); };
const snap = async (tag = '') => { const f = String(frames.length).padStart(5, '0') + '.jpg'; await P.screenshot({ path: path.join(FR, f), type: 'jpeg', quality: 92 }); frames.push({ f, t: now(), tag }); };
const burst = async (ms, tag) => { const end = Date.now() + ms; while (Date.now() < end) await snap(tag); };
const box = async (sel) => { const b = await P.locator(sel).first().boundingBox(); return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b } : null; };
const saveFrames = () => fs.writeFileSync(path.join(OUT, 'frames.json'), JSON.stringify(frames));
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await b.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2, locale: 'ko-KR', colorScheme: 'light', acceptDownloads: true });
  if (!NO_TOKEN) {
    const TOKEN = fs.readFileSync(path.join(require('os').homedir(), '.cache/huggingface/token'), 'utf8').trim();
    await ctx.route(HOST + '/**', (route) => route.continue({ headers: { ...route.request().headers(), authorization: 'Bearer ' + TOKEN } }));
  }
  t0 = Date.now();
  P = await ctx.newPage(); log('page', { token: !NO_TOKEN });
  await P.goto(HOST + '/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  const btn = P.getByRole('button', { name: /Remove Background/ }).first();
  await btn.waitFor({ timeout: 120000 });
  await P.waitForTimeout(2500); log('loaded'); await burst(1500, '열림');
  const up = await box('.rmbg-in'); log('upload-target', up || {});
  await P.locator('.rmbg-in').first().scrollIntoViewIfNeeded(); await burst(700, '올릴자리');
  log('upload-target2', (await box('.rmbg-in')) || {});
  await P.locator('.rmbg-in input[type=file]').first().setInputFiles(IMG); log('uploaded');
  await P.locator('.rmbg-in img').first().waitFor({ timeout: 60000 }).catch(() => log('no-preview'));
  await burst(1500, '올림');
  await btn.scrollIntoViewIfNeeded(); await P.waitForTimeout(400); await burst(700, '단추');
  const bb = await btn.boundingBox(); log('click', { box: bb });
  await btn.click(); const t1 = Date.now(); let ok = false;
  for (let i = 0; i < 500; i++) {
    await snap('기다림');
    const n = await P.locator('#output-img img').count();
    const toast = await P.locator('.toast-body, .toast-wrap').allInnerTexts().catch(() => []);
    if (toast.join('').trim()) { log('toast', { text: toast.join(' | ').slice(0, 300) }); if (/quota|exceed|error/i.test(toast.join(' '))) break; }
    if (n >= 2) { ok = true; break; }
    await P.waitForTimeout(250);
  }
  log('done', { ok, sec: +((Date.now() - t1) / 1000).toFixed(1) });
  if (ok) {
    await P.waitForTimeout(600); await P.evaluate(() => document.querySelector('#output-img').scrollIntoView({ block: 'center' })); await P.waitForTimeout(700); await burst(1200, '결과');
    const o = await box('#output-img'); log('result-box', o || {});
    const inner = await P.evaluate(() => [...document.querySelectorAll('#output-img *')].map((e) => { const r = e.getBoundingClientRect(); return { tag: e.tagName, cls: String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).slice(0, 60), x: r.x, y: r.y, w: r.width, h: r.height, src: (e.currentSrc || '').slice(-60) }; }).filter((r) => r.w > 0));
    fs.writeFileSync(path.join(OUT, 'result_dom.json'), JSON.stringify(inner, null, 1));
    // 막대 끌기 — 가운데(slider_position 50)에서 왼쪽 → 오른쪽 → 가운데
    const im = inner.filter((r) => r.tag === 'IMG')[0];
    if (im) {
      const cy = im.y + im.h * 0.6; const x0 = im.x + im.w * 0.5; const L = im.x + im.w * 0.06, R = im.x + im.w * 0.94;
      await P.mouse.move(x0, cy); await P.mouse.down(); log('drag-down', { x: x0, y: cy });
      const xs = [];
      for (let k = 1; k <= 12; k++) xs.push(x0 + (L - x0) * k / 12);
      for (let k = 1; k <= 26; k++) xs.push(L + (R - L) * k / 26);
      for (let k = 1; k <= 12; k++) xs.push(R + (x0 - R) * k / 12);
      for (const x of xs) { await P.mouse.move(x, cy); await snap('끌기'); }
      await P.mouse.up(); log('drag-up'); await burst(500, '끌기끝');
    }
    const fl = P.locator('a[download]').last();
    if (await fl.count()) {
      await fl.scrollIntoViewIfNeeded(); await P.waitForTimeout(400); await burst(900, '파일');
      log('file-link', { box: await fl.boundingBox(), text: (await fl.innerText().catch(() => '')).slice(0, 80) });
      try { const [dl] = await Promise.all([P.waitForEvent('download', { timeout: 30000 }), fl.click()]); await dl.saveAs(path.join(OUT, 'download.png')); log('downloaded', { name: dl.suggestedFilename() }); } catch (e) { log('download-fail', { msg: String(e).slice(0, 160) }); }
      await burst(700, '받음');
    }
  }
  saveFrames(); log('end', { frames: frames.length });
  await b.close();
})().catch((e) => { console.error(e); saveFrames(); process.exit(1); });
