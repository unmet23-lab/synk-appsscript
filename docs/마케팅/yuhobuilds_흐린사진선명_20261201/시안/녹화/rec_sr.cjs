// Kandinsky ImageSR 2.0 웹 데모(스튜디오 화면)를 한 걸음마다 2배 해상도(1080×1920)로 찍는 녹화 — Y92 rec_step.cjs를 이 도구에 맞춘 판(12-01).
//   node rec_sr.cjs <나갈 폴더> <넣을 그림> [--토큰없이] [--창의성 8] [--만]
// 걸음마다 page.screenshot(배율 2)을 frames/에 두고 찍은 시각을 frames.json, 누른 곳과 때를 events.json에 둔다(커서는 편집에서 그린다).
// 허깅페이스 토큰(PRO 몫)은 이 Space 요청에만 싣는다. --토큰없이면 로그인 없는 몫으로 돈다(무료로 되는지 보는 시험).
// --창의성 N이면 첫 판을 기본값(4)으로 돌린 뒤 막대를 N까지 끌어 한 번 더 돌린다. --만이면 기본 판만 돌린다.
const path = require('path');
const { chromium } = require(path.resolve(__dirname, '../../../../../node_modules/playwright'));
const fs = require('fs');
const args = process.argv.slice(2);
const OUT = args[0]; const IMG = args[1];
const NO_TOKEN = args.includes('--토큰없이');
const ONLY = args.includes('--만');
const ci = args.indexOf('--창의성'); const C2 = ci >= 0 ? Number(args[ci + 1]) : 8;
const HOST = 'https://kandinskylab-kandinsky-imagesr-2-0-demo.hf.space';
const FR = path.join(OUT, 'frames'); fs.mkdirSync(FR, { recursive: true });
const ev = []; const frames = []; let t0 = 0; let P = null;
const now = () => +((Date.now() - t0) / 1000).toFixed(3);
const log = (name, extra = {}) => { const e = { t: now(), name, at: new Date().toISOString(), frame: frames.length, ...extra }; ev.push(e); console.log(JSON.stringify(e)); fs.writeFileSync(path.join(OUT, 'events.json'), JSON.stringify(ev, null, 1)); };
const snap = async (tag = '') => { const f = String(frames.length).padStart(5, '0') + '.jpg'; await P.screenshot({ path: path.join(FR, f), type: 'jpeg', quality: 92 }); frames.push({ f, t: now(), tag }); };
const burst = async (ms, tag) => { const end = Date.now() + ms; while (Date.now() < end) await snap(tag); };
const box = async (sel) => { const b = await P.locator(sel).first().boundingBox(); return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b } : null; };
const saveFrames = () => fs.writeFileSync(path.join(OUT, 'frames.json'), JSON.stringify(frames));
async function runOnce(label) {
  await P.locator('#run-btn').scrollIntoViewIfNeeded(); await P.waitForTimeout(400);
  await burst(700, label + '단추');
  const rc = await box('#run-btn');
  await P.locator('#run-btn').click(); log(label + '-click', rc || {});
  const t1 = Date.now(); let ok = false;
  for (let i = 0; i < 300; i++) {
    await snap(label + '기다림');
    const busy = await P.locator('#processing').isVisible().catch(() => false);
    const st = await P.locator('#status').innerText().catch(() => '');
    if (!busy && i > 2 && await P.locator('#result-img').isVisible().catch(() => false) && !/Enhancing|Uploading|Queue|queue/i.test(st)) { ok = true; break; }
    if (/quota|exceed|error|Error|failed/i.test(st)) { log(label + '-error', { status: st }); break; }
    await P.waitForTimeout(250);
  }
  const st = await P.locator('#status').innerText().catch(() => '');
  const info = await P.locator('#canvas-info').innerText().catch(() => '');
  log(label + '-done', { ok, sec: +((Date.now() - t1) / 1000).toFixed(1), status: st, info });
  await burst(1200, label + '결과');
  return ok;
}
async function dragCompare(label) {
  const h = await box('#compare-handle'); const fr = await box('#image-frame');
  if (!h || !fr) { log(label + '-nohandle'); return; }
  const y = h.y; const L = fr.box.x + fr.box.width * 0.12; const R = fr.box.x + fr.box.width * 0.88;
  await P.mouse.move(h.x, y); await P.mouse.down(); log(label + '-down', { x: h.x, y });
  const path1 = [];
  for (let k = 1; k <= 14; k++) path1.push(h.x + (L - h.x) * k / 14);
  for (let k = 1; k <= 24; k++) path1.push(L + (R - L) * k / 24);
  for (let k = 1; k <= 12; k++) path1.push(R + (h.x - R) * k / 12);
  for (const x of path1) { await P.mouse.move(x, y); await snap(label + '끌기'); }
  await P.mouse.up(); log(label + '-up');
  await burst(600, label + '끌기끝');
}
async function inspect(label) {
  const ib = await box('#inspect-details');
  if (!ib) return;
  await P.locator('#inspect-details').scrollIntoViewIfNeeded();
  await P.locator('#inspect-details').click(); log(label + '-inspect', ib);
  await P.waitForTimeout(500); await burst(900, label + '돋보기');
  // 메뉴판(그림 위 왼쪽 가운데)으로 네모를 옮긴다 — 위쪽 overview의 첫 번째(Reference)에서 끈다
  const ov = P.locator('#studio-crop-dialog [data-overview]').first();
  const ob = await ov.boundingBox(); const sq = await P.locator('#studio-crop-dialog .detail-square').first().boundingBox();
  if (ob && sq) {
    const sx = sq.x + sq.width / 2, sy = sq.y + sq.height / 2;
    const tx = ob.x + ob.width * 0.42, ty = ob.y + ob.height * 0.13;
    await P.mouse.move(sx, sy); await P.mouse.down();
    for (let k = 1; k <= 16; k++) { await P.mouse.move(sx + (tx - sx) * k / 16, sy + (ty - sy) * k / 16); await snap(label + '돋보기끌기'); }
    await P.mouse.up(); log(label + '-inspect-moved', { tx, ty });
  }
  await burst(1500, label + '돋보기메뉴');
  await P.locator('#close-crop-inspector').click().catch(() => {}); log(label + '-inspect-close');
  await burst(500, label + '돋보기닫음');
}
async function dragCreativity(to) {
  const r = await box('#creativity'); if (!r) return;
  const val = Number(await P.locator('#creativity').inputValue());
  const x0 = r.box.x + r.box.width * (val / 8); const x1 = r.box.x + r.box.width * (to / 8) - (to === 8 ? 2 : 0);
  await P.locator('#creativity').scrollIntoViewIfNeeded(); await P.waitForTimeout(300);
  const r2 = await box('#creativity'); const y = r2.y;
  const xa = r2.box.x + r2.box.width * (val / 8), xb = r2.box.x + r2.box.width * (to / 8) - (to === 8 ? 2 : 0);
  await P.mouse.move(xa, y); await P.mouse.down(); log('creativity-down', { from: val, x: xa, y });
  for (let k = 1; k <= 14; k++) { await P.mouse.move(xa + (xb - xa) * k / 14, y); await snap('창의성끌기'); }
  await P.mouse.up();
  log('creativity-up', { value: await P.locator('#creativity').inputValue(), shown: await P.locator('#creativity-value').innerText() });
  await burst(600, '창의성');
  void x0; void x1;
}
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await b.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2, locale: 'ko-KR', isMobile: false, hasTouch: false });
  if (!NO_TOKEN) {
    const TOKEN = fs.readFileSync(path.join(require('os').homedir(), '.cache/huggingface/token'), 'utf8').trim();
    await ctx.route(HOST + '/**', (route) => route.continue({ headers: { ...route.request().headers(), authorization: 'Bearer ' + TOKEN } }));
  }
  t0 = Date.now();
  P = await ctx.newPage(); log('page', { token: !NO_TOKEN });
  await P.goto(HOST + '/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await P.locator('#tool-upload').waitFor({ timeout: 120000 });
  await P.waitForTimeout(1500); log('loaded'); await burst(1500, '열림');
  const up = await box('#tool-upload'); log('upload-target', up || {});
  await P.locator('#file-input').setInputFiles(IMG); log('uploaded');
  for (let i = 0; i < 80; i++) { await snap('올림'); const st = await P.locator('#status').innerText().catch(() => ''); if (/Ready to enhance/i.test(st)) break; await P.waitForTimeout(200); }
  log('upload-ready', { status: await P.locator('#status').innerText().catch(() => '') }); await burst(1200, '올림');
  // 크기 단추 둘러보기: ×1 → ×2 → ×4(기능 ① 「크기」 칸에 쓴다)
  for (const s of ['1', '2', '4']) {
    const bb = await box(`.scale-option[data-scale="${s}"]`);
    await P.locator(`.scale-option[data-scale="${s}"]`).click(); log('scale-' + s, bb || {});
    await burst(700, '크기' + s);
  }
  const ok = await runOnce('c4');
  log('result-src-c4', { src: await P.locator('#result-img').getAttribute('src').catch(() => null) });
  if (ok) {
    await dragCompare('c4');
    if (!ONLY) {
      await dragCreativity(C2);
      const ok2 = await runOnce('c' + C2);
      log('result-src-c' + C2, { src: await P.locator('#result-img').getAttribute('src').catch(() => null) });
      if (ok2) await dragCompare('c' + C2);
    }
  }
  saveFrames(); log('end', { frames: frames.length });
  await b.close();
})().catch((e) => { console.error(e); saveFrames(); process.exit(1); });
