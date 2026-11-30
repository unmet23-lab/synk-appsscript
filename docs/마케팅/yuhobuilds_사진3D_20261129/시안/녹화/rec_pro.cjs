// TRELLIS.2 웹 데모를 실제로 써 보는 화면 녹화(PRO 몫) — rec.cjs에 두 가지를 더했다: hf.space 요청에만 이 PC의 허깅페이스 토큰을 실어 PRO ZeroGPU 몫으로 돌고(로그인 없는 몫은 12-01에 「120s requested vs. 180s left」로 한 번도 못 돈다), 올린 그림의 배경 지우기가 끝날 때까지 기다린다. 부르는 쪽은 rec_pro.py(한도지키기). node rec_pro.cjs <나갈 폴더> <넣을 그림> (저장소 뿌리의 node_modules/playwright · 설치된 크롬). 누른 곳 · 때를 events.json에, 화면은 녹화.webm과 단계별 PNG로 남긴다.
const { chromium } = require(require('path').resolve(__dirname, '../../../../../node_modules/playwright'));
const fs = require('fs'); const path = require('path');
const OUT = process.argv[2]; const IMG = process.argv[3];
fs.mkdirSync(OUT, { recursive: true });
const ev = []; let t0 = 0;
const log = (name, extra = {}) => { const e = { t: +((Date.now() - t0) / 1000).toFixed(2), name, at: new Date().toISOString(), ...extra }; ev.push(e); console.log(JSON.stringify(e)); fs.writeFileSync(path.join(OUT, 'events.json'), JSON.stringify(ev, null, 1)); };
const shot = async (p, n) => { await p.screenshot({ path: path.join(OUT, n + '.png') }); log('shot', { file: n + '.png' }); };
const centerOf = async (loc) => { const b = await loc.boundingBox(); return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b } : null; };
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await b.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2, locale: 'ko-KR', acceptDownloads: true, recordVideo: { dir: OUT, size: { width: 1080, height: 1920 } } });
  const TOKEN = fs.readFileSync(path.join(require('os').homedir(), '.cache/huggingface/token'), 'utf8').trim();
  await ctx.route('https://microsoft-trellis-2.hf.space/**', (route) => route.continue({ headers: { ...route.request().headers(), authorization: 'Bearer ' + TOKEN } }));
  t0 = Date.now();
  const p = await ctx.newPage();
  log('page');
  await p.goto('https://microsoft-trellis-2.hf.space/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.locator('button:has-text("Generate")').waitFor({ timeout: 120000 });
  log('loaded');
  await p.waitForTimeout(2500); await shot(p, '01_열림');
  const drop = p.locator('button:has-text("업로드")').first();
  const dc = await centerOf(drop); log('upload-target', dc || {});
  await p.waitForTimeout(1200);
  await p.locator('input[type=file]').first().setInputFiles(IMG);
  log('uploaded', dc || {});
  for (let i = 0; i < 120; i++) { await p.waitForTimeout(500); const busy = await p.locator('text=/processing/').count(); if (!busy && i > 3) break; }
  log('upload-ready');
  await p.waitForTimeout(1500); await shot(p, '02_올림');
  const gen = p.locator('button:has-text("Generate")');
  await gen.scrollIntoViewIfNeeded(); await p.waitForTimeout(1200);
  const gc = await centerOf(gen); await shot(p, '03_생성단추');
  await gen.click(); log('generate-click', gc || {});
  const t1 = Date.now();
  // 미리보기 그림이 뜨거나 오류가 뜰 때까지
  let ok = false;
  for (let i = 0; i < 600; i++) {
    await p.waitForTimeout(1000);
    const n = await p.locator('#view-m0-s0, .previewer-main-image').count();
    if (n > 0) { ok = true; break; }
    const err = await p.locator('.toast-body, .error, [data-testid=toast-body]').allInnerTexts().catch(() => []);
    if (err.join(' ').match(/quota|exceed|error|오류|Error/i)) { log('error', { text: err.join(' | ').slice(0, 400) }); await shot(p, '99_오류'); break; }
    if (i % 30 === 0) log('waiting', { s: Math.round((Date.now() - t1) / 1000) });
  }
  log('preview', { ok, gen_s: +((Date.now() - t1) / 1000).toFixed(1) });
  if (!ok) { await ctx.close(); await b.close(); return; }
  await p.waitForTimeout(1500);
  const pv = p.locator('.previewer-container').first();
  await pv.scrollIntoViewIfNeeded(); await p.waitForTimeout(1000); await shot(p, '04_미리보기');
  fs.writeFileSync(path.join(OUT, 'previewer.html'), await pv.evaluate(e => e.outerHTML.replace(/src="data:[^"]+"/g, 'src="…"')));
  // 각도 막대를 천천히 끈다
  const rng = pv.locator('input[type=range]').first();
  if (await rng.count()) {
    const rb = await rng.boundingBox(); log('angle-slider', { box: rb });
    const y = rb.y + rb.height / 2; let x = rb.x + 4;
    await p.mouse.move(x, y); await p.mouse.down(); log('drag-start', { x, y });
    for (let k = 0; k <= 40; k++) { x = rb.x + 4 + (rb.width - 8) * k / 40; await p.mouse.move(x, y); await p.waitForTimeout(60); }
    await p.mouse.up(); log('drag-end', { x, y }); await shot(p, '05_각도');
  }
  // 보는 방식 단추
  const modes = pv.locator('.mode-btn, .render-mode, [class*=mode] button, button[class*=mode], div[class*=mode-button]');
  const mc = await modes.count(); log('modes', { count: mc });
  for (let k = 0; k < Math.min(mc, 6); k++) { const c = await centerOf(modes.nth(k)); if (!c) continue; await modes.nth(k).click().catch(() => {}); log('mode-click', { k, ...c }); await p.waitForTimeout(900); }
  await shot(p, '06_방식');
  // 3D 파일 뽑기
  const ex = p.locator('button:has-text("Extract GLB")');
  await ex.scrollIntoViewIfNeeded(); await p.waitForTimeout(1000);
  const ec = await centerOf(ex); await ex.click(); log('extract-click', ec || {});
  const t2 = Date.now(); let glbok = false;
  for (let i = 0; i < 600; i++) {
    await p.waitForTimeout(1000);
    if (await p.locator('canvas').count() > 0) { glbok = true; break; }
    if (i % 30 === 0) log('waiting-glb', { s: Math.round((Date.now() - t2) / 1000) });
  }
  log('glb', { ok: glbok, glb_s: +((Date.now() - t2) / 1000).toFixed(1) });
  await p.waitForTimeout(3000);
  const cv = p.locator('canvas').first();
  await cv.scrollIntoViewIfNeeded(); await p.waitForTimeout(1500); await shot(p, '07_3D');
  const cb = await cv.boundingBox(); log('canvas', { box: cb });
  if (cb) {
    const cy = cb.y + cb.height / 2;
    for (let pass = 0; pass < 2; pass++) {
      let x = cb.x + cb.width * 0.25; await p.mouse.move(x, cy); await p.mouse.down(); log('rotate-start', { x, y: cy, pass });
      for (let k = 0; k <= 60; k++) { x = cb.x + cb.width * (0.25 + 0.5 * k / 60); await p.mouse.move(x, cy); await p.waitForTimeout(40); }
      await p.mouse.up(); log('rotate-end', { x, y: cy, pass }); await p.waitForTimeout(800);
    }
    await shot(p, '08_돌림');
  }
  // 받기
  try {
    const dl = p.locator('a[download], button[aria-label*="ownload"], a:has-text("Download"), button:has-text("Download")').first();
    const dlc = await centerOf(dl);
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), dl.click()]);
    const f = path.join(OUT, 'trellis_' + (d.suggestedFilename() || 'model.glb')); await d.saveAs(f);
    log('download', { ...(dlc || {}), file: path.basename(f), bytes: fs.statSync(f).size });
  } catch (e) { log('download-fail', { msg: String(e).slice(0, 200) }); }
  await p.waitForTimeout(1500); await shot(p, '09_끝');
  const v = p.video(); await ctx.close(); const vp = await v.path(); fs.renameSync(vp, path.join(OUT, '녹화.webm')); log('video', { file: '녹화.webm' });
  await b.close();
})().catch(e => { console.error(e); log('fatal', { msg: String(e).slice(0, 300) }); process.exit(1); });
