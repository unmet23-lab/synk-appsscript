// LTX-2.5 공식 웹 데모(허깅페이스 스페이스)를 한 걸음마다 2배 해상도(1080×1920)로 찍는 녹화 — Y100 rec_bg.cjs를 이 도구에 맞춘 판(12-06).
//   node rec_ltx.cjs <나갈 폴더> <넣을 사진> "<한 줄>" [--토큰없이] [--초 4]
// 걸음마다 page.screenshot을 frames/에 두고 찍은 시각을 frames.json, 누른 곳과 때를 events.json에 둔다(커서는 편집에서 그린다).
// 허깅페이스 토큰(PRO 몫)은 이 Space 요청에만 싣는다. --토큰없이면 로그인 없는 몫으로 돈다(무료로 몇 번 되는지 보는 시험).
// 결과 영상은 <나갈 폴더>/result.mp4로 받는다(소리 포함).
const path = require('path');
const fs = require('fs');
const { chromium } = require(path.resolve(__dirname, '../../../../../node_modules/playwright'));
const args = process.argv.slice(2);
const OUT = args[0]; const IMG = args[1]; const PROMPT = args[2];
const NO_TOKEN = args.includes('--토큰없이');
const si = args.indexOf('--초'); const SEC = si >= 0 ? Number(args[si + 1]) : null;
const HOST = 'https://lightricks-ltx-2-5.hf.space';
const FR = path.join(OUT, 'frames'); fs.mkdirSync(FR, { recursive: true });
const ev = []; const frames = []; let t0 = 0; let P = null;
const now = () => +((Date.now() - t0) / 1000).toFixed(3);
const log = (name, extra = {}) => { const e = { t: now(), name, at: new Date().toISOString(), frame: frames.length, ...extra }; ev.push(e); console.log(JSON.stringify(e)); fs.writeFileSync(path.join(OUT, 'events.json'), JSON.stringify(ev, null, 1)); };
const snap = async (tag = '') => { const f = String(frames.length).padStart(5, '0') + '.jpg'; await P.screenshot({ path: path.join(FR, f), type: 'jpeg', quality: 92 }); frames.push({ f, t: now(), tag }); };
const burst = async (ms, tag) => { const end = Date.now() + ms; while (Date.now() < end) await snap(tag); };
const bbox = async (loc) => { const b = await loc.boundingBox(); return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b } : null; };
const saveFrames = () => fs.writeFileSync(path.join(OUT, 'frames.json'), JSON.stringify(frames));
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await b.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2, locale: 'ko-KR', colorScheme: 'light', acceptDownloads: true });
  if (!NO_TOKEN) {
    const TOKEN = fs.readFileSync(path.join(require('os').homedir(), '.cache/huggingface/token'), 'utf8').trim();
    await ctx.route(HOST + '/**', (route) => route.continue({ headers: { ...route.request().headers(), authorization: 'Bearer ' + TOKEN } }));
  }
  t0 = Date.now();
  P = await ctx.newPage(); log('page', { token: !NO_TOKEN, prompt: PROMPT });
  await P.goto(HOST + '/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  const gen = P.getByRole('button', { name: /^Generate$/ }).first();
  await gen.waitFor({ timeout: 120000 });
  await P.waitForTimeout(2500); log('loaded'); await burst(1500, '열림');
  const drop = P.locator('button', { hasText: '클릭하여 업로드' }).first();
  log('upload-target', (await bbox(drop)) || {});
  await burst(500, '올릴자리');
  await P.locator('input[type=file]').first().setInputFiles(IMG); log('uploaded');
  // 12-06 a1: 「Uploading 1 file…」만 찍히고 미리보기 전에 글을 쳤다 — 올린 사진이 칸에 뜰 때까지 찍으며 기다린다
  for (let i = 0; i < 150; i++) {
    await snap('올리는중');
    const shown = await P.evaluate(() => [...document.querySelectorAll('img')].some((e) => { const r = e.getBoundingClientRect(); return r.width > 150 && r.top < 900 && e.complete && e.naturalWidth > 0 && !/svg|logo|avatar/i.test(e.src); }));
    if (shown) { log('preview'); break; }
    await P.waitForTimeout(150);
  }
  await burst(1500, '올림');
  const ta = P.locator('textarea').first();
  await ta.scrollIntoViewIfNeeded(); await P.waitForTimeout(300);
  log('prompt-box', (await bbox(ta)) || {});
  await ta.click(); await burst(300, '글칸');
  // 한 글자씩 치는 모습을 찍는다(편집에서 빨리 감는다)
  for (const ch of [...PROMPT]) { await ta.type(ch); await snap('치기'); }
  log('typed'); await burst(600, '친뒤');
  if (SEC) {
    const st = P.getByRole('button', { name: /Settings/ }).first();
    await st.click(); await P.waitForTimeout(600); await burst(500, '설정');
    const dur = P.locator('input[type=number]').nth(2);
    log('settings-open', { inputs: await P.locator('input[type=number]').count() });
    const labels = await P.evaluate(() => [...document.querySelectorAll('input[type=number]')].map((e) => { const l = e.closest('.block, .form, div')?.innerText || ''; return { v: e.value, l: l.slice(0, 60) }; }));
    log('number-inputs', { labels });
    // 12-06 첫 녹화: 숫자 칸 여섯(높이 1472 · 너비 832 · 길이 2 · 걸음 11 · 시드 42 · 쓴 시드) — 이름표가 「↺」뿐이라 셋째 칸이 길이(초)다
    let idx = labels.findIndex((x) => /Duration|duration|초|sec/i.test(x.l));
    if (idx < 0 && labels[2] && labels[2].v === '2') idx = 2;
    if (idx >= 0) { const d = P.locator('input[type=number]').nth(idx); await d.fill(String(SEC)); await d.press('Enter'); log('duration-set', { idx, sec: SEC }); }
    await burst(500, '설정끝');
  }
  await gen.scrollIntoViewIfNeeded(); await P.waitForTimeout(300); await burst(500, '단추');
  log('click', { box: await gen.boundingBox() });
  await gen.click(); const t1 = Date.now(); let ok = false; let src = '';
  for (let i = 0; i < 900; i++) {
    await snap('기다림');
    src = await P.evaluate(() => { const v = [...document.querySelectorAll('video')].find((e) => e.currentSrc || e.src); return v ? (v.currentSrc || v.src) : ''; });
    const toast = await P.locator('.toast-body, .toast-wrap, .error').allInnerTexts().catch(() => []);
    if (toast.join('').trim()) { log('toast', { text: toast.join(' | ').slice(0, 400) }); if (/quota|exceed|error|GPU|limit/i.test(toast.join(' '))) break; }
    if (src) { ok = true; break; }
    await P.waitForTimeout(200);
  }
  log('done', { ok, sec: +((Date.now() - t1) / 1000).toFixed(1), src: src.slice(-80) });
  if (ok) {
    const v = P.locator('video').first();
    await v.scrollIntoViewIfNeeded(); await P.waitForTimeout(500);
    log('result-box', (await bbox(v)) || {});
    await burst(4500, '결과');
    try {
      const buf = await P.evaluate(async (u) => { const r = await fetch(u); const a = new Uint8Array(await r.arrayBuffer()); return Array.from(a); }, src);
      fs.writeFileSync(path.join(OUT, 'result.mp4'), Buffer.from(buf)); log('saved', { bytes: buf.length });
    } catch (e) { log('save-fail', { msg: String(e).slice(0, 200) }); }
  }
  saveFrames(); log('end', { frames: frames.length });
  await b.close();
})().catch((e) => { console.error(e); saveFrames(); process.exit(1); });
