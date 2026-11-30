// 3D보기.py가 띄운 Gradio 3D 보기를 2배 해상도로 걸음마다 찍는다 — node 3D돌려찍기.cjs <주소> <나갈 폴더> [걸음 수]
// 웹 데모와 같은 540×960 화면(배율 2)에서 캔버스를 끌어 한 바퀴 넘게 돌리고, 걸음마다 캔버스만 찍어 frames/에 둔다(frames.json은 장잇기.py가 읽는 꼴).
const { chromium } = require(require('path').resolve(__dirname, '../../../../../node_modules/playwright'));
const fs = require('fs'); const path = require('path');
const URL = process.argv[2]; const OUT = process.argv[3]; const STEPS = +(process.argv[4] || 240);
const FR = path.join(OUT, 'frames'); fs.mkdirSync(FR, { recursive: true });
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await b.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  await p.goto(URL, { waitUntil: 'domcontentloaded' });
  const cv = p.locator('canvas').first();
  await cv.waitFor({ timeout: 120000 });
  await p.waitForTimeout(6000);
  await cv.scrollIntoViewIfNeeded();
  const cb = await cv.boundingBox();
  const frames = []; const t0 = Date.now();
  const snap = async (tag) => { const f = String(frames.length).padStart(5, '0') + '.jpg'; await p.screenshot({ path: path.join(FR, f), type: 'jpeg', quality: 94, clip: cb }); frames.push({ f, t: (Date.now() - t0) / 1000, tag }); };
  // ZOOM=<바퀴 눈금>이면 캔버스 가운데에서 바퀴를 굴려 다가간다(보는 사람이 손가락으로 키우는 것과 같다)
  if (process.env.ZOOM) { await p.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2); for (let i = 0; i < +process.env.ZOOM; i++) { await p.mouse.wheel(0, -120); await p.waitForTimeout(60); } await p.waitForTimeout(1500); }
  for (let i = 0; i < 8; i++) await snap('정지');
  const cy = cb.y + cb.height / 2;
  // 왼쪽에서 오른쪽으로 짧게 여러 번 끈다(한 번에 캔버스 폭의 60%) — 걸음마다 한 장
  const per = 60; const passes = Math.ceil(STEPS / per);
  for (let pass = 0; pass < passes; pass++) {
    let x = cb.x + cb.width * 0.2; await p.mouse.move(x, cy); await p.mouse.down();
    for (let k = 0; k <= per; k++) { x = cb.x + cb.width * (0.2 + 0.6 * k / per); await p.mouse.move(x, cy); await snap('돌림' + pass); }
    await p.mouse.up();
    for (let i = 0; i < 6; i++) await snap('관성' + pass);
  }
  fs.writeFileSync(path.join(OUT, 'frames.json'), JSON.stringify(frames));
  fs.writeFileSync(path.join(OUT, 'canvas.json'), JSON.stringify({ box: cb, dpr: 2 }));
  console.log(JSON.stringify({ n: frames.length, box: cb }));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
