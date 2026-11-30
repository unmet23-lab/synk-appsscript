// TRELLIS.2 웹 데모를 한 걸음마다 2배 해상도(1080×1920)로 찍는 녹화(PRO 몫) — node rec_step.cjs <나갈 폴더> <넣을 그림>
// 12-01: playwright 녹화(webm)와 CDP 화면 전송은 540×960으로만 와서 영상에 쓰기엔 작았다(r2~r6). 그래서 page.screenshot(배율 2)을
// 걸음마다 찍어 frames/에 두고, frames.json에 찍은 시각을 적는다. 막대 끌기 · 3D 돌리기는 작은 걸음으로 나눠 걸음마다 한 장이라
// 초당 30장으로 이으면(장잇기.py --걸음) 실제 도구 화면이 매끄럽게 돈다. 누른 곳과 때는 events.json에 둔다(커서는 편집에서 그린다).
// 허깅페이스 토큰은 이 Space 요청에만 싣는다(rec_pro.cjs와 같다). QUICK=1이면 올린 뒤 몇 초 만에 Generate를 누른다.
const { chromium } = require(require('path').resolve(__dirname, '../../../../../node_modules/playwright'));
const fs = require('fs'); const path = require('path');
const OUT = process.argv[2]; const IMG = process.argv[3];
const FR = path.join(OUT, 'frames'); fs.mkdirSync(FR, { recursive: true });
const ev = []; const frames = []; let t0 = 0;
const now = () => +((Date.now() - t0) / 1000).toFixed(3);
const log = (name, extra = {}) => { const e = { t: now(), name, at: new Date().toISOString(), frame: frames.length, ...extra }; ev.push(e); console.log(JSON.stringify(e)); fs.writeFileSync(path.join(OUT, 'events.json'), JSON.stringify(ev, null, 1)); };
let P = null;
const snap = async (tag = '') => { const f = String(frames.length).padStart(5, '0') + '.jpg'; await P.screenshot({ path: path.join(FR, f), type: 'jpeg', quality: 92 }); frames.push({ f, t: now(), tag }); };
const burst = async (ms, tag) => { const end = Date.now() + ms; while (Date.now() < end) await snap(tag); };
const centerOf = async (loc) => { const b = await loc.boundingBox(); return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b } : null; };
const saveFrames = () => fs.writeFileSync(path.join(OUT, 'frames.json'), JSON.stringify(frames));
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await b.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2, locale: 'ko-KR', acceptDownloads: true });
  const TOKEN = fs.readFileSync(path.join(require('os').homedir(), '.cache/huggingface/token'), 'utf8').trim();
  await ctx.route('https://microsoft-trellis-2.hf.space/**', (route) => route.continue({ headers: { ...route.request().headers(), authorization: 'Bearer ' + TOKEN } }));
  t0 = Date.now();
  const p = await ctx.newPage(); P = p;
  log('page');
  await p.goto('https://microsoft-trellis-2.hf.space/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.locator('button:has-text("Generate")').waitFor({ timeout: 120000 });
  await p.waitForTimeout(2500);
  log('loaded'); await burst(1500, '열림');
  const drop = p.locator('button:has-text("업로드")').first();
  const dc = await centerOf(drop); log('upload-target', dc || {});
  await p.locator('input[type=file]').first().setInputFiles(IMG);
  log('uploaded', dc || {});
  if (process.env.QUICK === '1') {
    const end = Date.now() + 3500; while (Date.now() < end) await snap('올림');
  } else {
    let calm = 0;
    for (let i = 0; calm < 4 && i < 200; i++) { await snap('올림'); const busy = await p.locator('text=/processing|Uploading/i').count(); calm = busy ? 0 : calm + 1; }
  }
  log('upload-ready'); await burst(1200, '올림');
  // SEED=<수>면 「Randomize Seed」를 끄고 그 시드를 넣는다(12-01 r4의 855066986이 코랄 판이었다 — 같은 판을 고화질로 다시 찍으려고)
  if (process.env.SEED) {
    const rnd = p.getByLabel('Randomize Seed');
    if (await rnd.count()) { if (await rnd.isChecked()) await rnd.uncheck(); }
    const seedBox = p.locator('input[aria-label="Seed"]').first();
    const sb = (await seedBox.count()) ? seedBox : p.locator('input[type=number]').first();
    await sb.fill(String(process.env.SEED)); await sb.press('Tab');
    log('seed', { seed: process.env.SEED, value: await sb.inputValue() });
    await burst(600, '시드');
  }
  const gen = p.locator('button:has-text("Generate")');
  await gen.scrollIntoViewIfNeeded(); await p.waitForTimeout(600); await burst(800, '생성단추');
  const gc = await centerOf(gen);
  await gen.click(); log('generate-click', gc || {});
  const t1 = Date.now(); let ok = false;
  for (let i = 0; i < 400; i++) {
    await snap('기다림'); await p.waitForTimeout(700);
    if (await p.locator('#view-m0-s0, .previewer-main-image').count() > 0) { ok = true; break; }
    const err = await p.locator('.toast-body, [data-testid=toast-body]').allInnerTexts().catch(() => []);
    if (err.join(' ').match(/quota|exceed|error|오류/i)) { log('error', { text: err.join(' | ').slice(0, 400) }); break; }
  }
  log('preview', { ok, gen_s: +((Date.now() - t1) / 1000).toFixed(1) });
  if (!ok) { saveFrames(); await ctx.close(); await b.close(); return; }
  await p.waitForTimeout(1500);
  const pv = p.locator('.previewer-container').first();
  await pv.scrollIntoViewIfNeeded(); await p.waitForTimeout(800); await burst(1500, '미리보기');
  { const PI = path.join(OUT, 'preview_img'); fs.mkdirSync(PI, { recursive: true }); const srcs = await pv.evaluate(e => [...e.querySelectorAll('img')].map(i => ({ id: i.id || '', src: i.src }))); srcs.forEach((x, k) => { const m = /^data:image\/(\w+);base64,(.*)$/.exec(x.src); if (m) fs.writeFileSync(path.join(PI, String(k).padStart(2, '0') + '_' + (x.id || 'img') + '.' + m[1]), Buffer.from(m[2], 'base64')); }); log('preview-images', { n: srcs.length }); }
  // 각도 막대 — 걸음마다 한 장
  const rng = pv.locator('input[type=range]').first();
  if (await rng.count()) {
    const rb = await rng.boundingBox(); const y = rb.y + rb.height / 2;
    const val = await rng.evaluate(e => [+e.value, +e.min, +e.max]); log('angle-slider', { box: rb, val });
    let x = rb.x + 4 + (rb.width - 8) * ((val[0] - val[1]) / ((val[2] - val[1]) || 1));
    await p.mouse.move(x, y); await p.mouse.down(); log('drag-start', { x, y });
    const xs = [];
    for (let k = 0; k <= 36; k++) xs.push(x + (rb.x + rb.width - 4 - x) * k / 36);
    for (let k = 0; k <= 72; k++) xs.push(rb.x + rb.width - 4 - (rb.width - 8) * k / 72);
    for (const xx of xs) { await p.mouse.move(xx, y); await snap('막대'); }
    await p.mouse.up(); log('drag-end', {}); await burst(600, '막대');
  }
  // 보는 방식 단추
  const modes = pv.locator('.mode-btn, .render-mode, [class*=mode] button, button[class*=mode], div[class*=mode-button]');
  const mc = await modes.count(); log('modes', { count: mc });
  for (let k = 0; k < Math.min(mc, 6); k++) { const c = await centerOf(modes.nth(k)); if (!c) continue; await modes.nth(k).click().catch(() => {}); log('mode-click', { k, ...c }); await burst(700, '방식' + k); }
  // 3D 파일 뽑기
  const ex = p.locator('button:has-text("Extract GLB")');
  await ex.scrollIntoViewIfNeeded(); await p.waitForTimeout(600); await burst(700, '뽑기단추');
  const ec = await centerOf(ex); await ex.click(); log('extract-click', ec || {});
  const t2 = Date.now(); let glbok = false;
  for (let i = 0; i < 400; i++) {
    await snap('뽑기기다림'); await p.waitForTimeout(800);
    if (await p.locator('canvas').count() > 0) { glbok = true; break; }
    const bad = await p.locator('text=/^오류$|^Error$/').count();
    if (bad && i > 5) { log('glb-error'); break; }
  }
  log('glb', { ok: glbok, glb_s: +((Date.now() - t2) / 1000).toFixed(1) });
  if (glbok) {
    await p.waitForTimeout(3500);
    const cv = p.locator('canvas').first();
    await cv.scrollIntoViewIfNeeded(); await p.waitForTimeout(1500); await burst(1000, '3D');
    const cb = await cv.boundingBox(); log('canvas', { box: cb });
    if (cb) {
      const cy = cb.y + cb.height / 2;
      // 한 바퀴 넘게 천천히 — 걸음마다 한 장(관성이 있어 걸음 사이도 돈다)
      for (let pass = 0; pass < 3; pass++) {
        let x = cb.x + cb.width * 0.2; await p.mouse.move(x, cy); await p.mouse.down(); log('rotate-start', { x, y: cy, pass });
        for (let k = 0; k <= 90; k++) { x = cb.x + cb.width * (0.2 + 0.6 * k / 90); await p.mouse.move(x, cy); await snap('돌림' + pass); }
        await p.mouse.up(); log('rotate-end', { x, y: cy, pass }); await burst(900, '돌림' + pass);
      }
    }
    try {
      const dl = p.locator('a[download], button[aria-label*="ownload"], a:has-text("Download"), button:has-text("Download")').first();
      const dlc = await centerOf(dl);
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), dl.click()]);
      const f = path.join(OUT, 'trellis_' + (d.suggestedFilename() || 'model.glb')); await d.saveAs(f);
      log('download', { ...(dlc || {}), file: path.basename(f), bytes: fs.statSync(f).size });
    } catch (e) { log('download-fail', { msg: String(e).slice(0, 200) }); }
  }
  // 쓴 시드 칸
  const seed = await p.locator('input[type=number]').evaluateAll(es => es.map(e => e.value)).catch(() => []);
  log('end', { numbers: seed });
  await burst(800, '끝'); saveFrames(); log('frames', { n: frames.length });
  await ctx.close(); await b.close();
})().catch(e => { console.error(e); try { saveFrames(); } catch {} log('fatal', { msg: String(e).slice(0, 300) }); process.exit(1); });
