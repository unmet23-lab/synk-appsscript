// OmniVoice 웹 데모(Voice Clone)를 실제로 써 보는 화면 녹화(PRO 몫) — 사진3D 편 rec_pro.cjs 꼴.
// 12-12: recordVideo는 540×960 화면을 1080×1920 틀 왼쪽 위에 넣어(나머지 회색) 확대하면 흐리다 — 크롬 화면 송출(CDP Page.startScreencast)로
// 기기 해상도(2배) 프레임을 시각과 함께 frames/에 받고, frames.json으로 이어 붙인다(이음은 시안/녹화/frames_to_mp4.py).
// hf.space 요청에만 이 PC 허깅페이스 토큰을 싣는다(로그인 없는 몫은 12-12 「90s requested vs. 0s left」로 못 돈다). 부르는 쪽은 rec_omni.py(한도지키기).
// node rec_omni.cjs <나갈 폴더> <동화.txt> <목소리.wav> <목소리 글>
const { chromium } = require(require('path').resolve(__dirname, '../../../../../node_modules/playwright'));
const fs = require('fs'); const path = require('path');
const [OUT, TXT, WAV, REFTXT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const ev = []; let t0 = 0;
const log = (name, extra = {}) => { const e = { t: +((Date.now() - t0) / 1000).toFixed(2), name, at: new Date().toISOString(), ...extra }; ev.push(e); console.log(JSON.stringify(e)); fs.writeFileSync(path.join(OUT, 'events.json'), JSON.stringify(ev, null, 1)); };
const shot = async (p, n) => { await p.screenshot({ path: path.join(OUT, n + '.png') }); log('shot', { file: n + '.png' }); };
const centerOf = async (loc) => { const b = await loc.boundingBox(); return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b } : null; }; // 창 1080×1920 좌표(zoom 2 반영)
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await b.newContext({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1, locale: 'ko-KR', acceptDownloads: true, recordVideo: { dir: OUT, size: { width: 1080, height: 1920 } } });
  const TOKEN = fs.readFileSync(path.join(require('os').homedir(), '.cache/huggingface/token'), 'utf8').trim();
  await ctx.route('https://k2-fsa-omnivoice.hf.space/**', (route) => route.continue({ headers: { ...route.request().headers(), authorization: 'Bearer ' + TOKEN } }));
  t0 = Date.now();
  const p = await ctx.newPage();
  const FR = path.join(OUT, 'frames'); fs.mkdirSync(FR, { recursive: true }); const frames = [];
  const cdp = await ctx.newCDPSession(p);
  cdp.on('Page.screencastFrame', async (f) => { const i = frames.length; const file = String(i).padStart(5, '0') + '.jpg'; fs.writeFileSync(path.join(FR, file), Buffer.from(f.data, 'base64')); frames.push({ file, ts: f.metadata.timestamp, t: +((Date.now() - t0) / 1000).toFixed(3) }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1080, maxHeight: 1920, everyNthFrame: 1 });
  log('page');
  await p.goto('https://k2-fsa-omnivoice.hf.space/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.locator('button:has-text("Generate")').first().waitFor({ timeout: 120000 });
  // 휴대폰 배치(폭 540)를 그대로 두고 글자만 선명하게 — 창은 1080×1920, 페이지를 2배로 키운다(송출 프레임이 CSS 크기로 와서 기기 배율 2가 안 먹었다)
  await p.addStyleTag({ content: 'html { zoom: 2 !important; }' });
  log('loaded'); await p.waitForTimeout(2500); await shot(p, '01_열림');
  // 1) 동화 글 붙여 넣기
  const ta = p.locator('textarea').first(); await ta.scrollIntoViewIfNeeded();
  const tc = await centerOf(ta); log('text-target', tc || {});
  await ta.click(); await p.waitForTimeout(400);
  await ta.fill(fs.readFileSync(TXT, 'utf8').trim()); log('text-filled', { chars: fs.readFileSync(TXT, 'utf8').trim().length });
  await p.waitForTimeout(1500); await shot(p, '02_글');
  // 2) 목소리 8초 올리기
  const drop = p.locator('button:has-text("업로드"), button:has-text("Upload")').first();
  await drop.scrollIntoViewIfNeeded(); await p.waitForTimeout(800);
  const dc = await centerOf(drop); log('upload-target', dc || {});
  await p.locator('input[type=file]').first().setInputFiles(WAV); log('uploaded', dc || {});
  await p.waitForTimeout(2500); await shot(p, '03_목소리');
  // 3) 목소리 글(선택) 넣기
  const rt = p.locator('textarea').nth(1); await rt.scrollIntoViewIfNeeded(); await p.waitForTimeout(500);
  const rc = await centerOf(rt); await rt.fill(REFTXT); log('reftext-filled', rc || {});
  await p.waitForTimeout(1000);
  // 4) Generate
  const gen = p.locator('button:has-text("Generate")').first(); await gen.scrollIntoViewIfNeeded(); await p.waitForTimeout(1200);
  const gc = await centerOf(gen); await shot(p, '04_생성단추');
  await gen.click(); log('generate-click', gc || {});
  const t1 = Date.now(); let ok = false; let seenBusy = false; let idle = 0;
  // 「processing」 글이 떴다가 1초 넘게 사라질 때까지 기다린다(12-12 첫 두 녹화는 올린 목소리 파형 · 빈 결과 칸 이름을 결과로 잘못 알았다)
  for (let i = 0; i < 400; i++) {
    await p.waitForTimeout(250);
    const busy = await p.locator('text=/processing/').count().catch(() => 0);
    if (busy) seenBusy = true;
    if (seenBusy && !busy) { if (++idle >= 4) { ok = true; break; } } else idle = 0;
    const err = await p.locator('.toast-body, [data-testid=toast-body]').allInnerTexts().catch(() => []);
    if (err.join(' ').match(/quota|exceed|error|Error/i)) { log('error', { text: err.join(' | ').slice(0, 400) }); await shot(p, '99_오류'); break; }
    if (i % 8 === 0) log('waiting', { s: +((Date.now() - t1) / 1000).toFixed(1), busy });
  }
  log('generated', { ok, gen_s: +((Date.now() - t1) / 1000).toFixed(1) });
  await p.waitForTimeout(800);
  const outLabel = p.locator('text=Output Audio').first(); await outLabel.scrollIntoViewIfNeeded().catch(() => {});
  await p.mouse.wheel(0, 520); await p.waitForTimeout(1200);
  const ob = await outLabel.boundingBox().catch(() => null); log('output-label', { box: ob });
  await shot(p, '05_결과');
  // 결과 칸의 재생 단추(결과 칸 아래쪽 가운데)
  const plays = p.locator('button[aria-label*="Play"], button[aria-label*="play"], button[title*="Play"]');
  const n = await plays.count(); let best = null, bi = -1;
  for (let k = 0; k < n; k++) { const bb = await plays.nth(k).boundingBox().catch(() => null); if (bb && ob && bb.y > ob.y && (!best || bb.y < best.y)) { best = bb; bi = k; } }
  if (bi >= 0) { await plays.nth(bi).click().catch(() => {}); log('play-click', { x: best.x + best.width / 2, y: best.y + best.height / 2, box: best }); await p.waitForTimeout(7000); await shot(p, '06_재생'); }
  try {
    const dl = p.locator('a[download]').last(); const dlc = await centerOf(dl);
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), dl.click()]);
    const f = path.join(OUT, 'omnivoice_' + (d.suggestedFilename() || 'out.wav')); await d.saveAs(f);
    log('download', { ...(dlc || {}), file: path.basename(f), bytes: fs.statSync(f).size });
  } catch (e) { log('download-fail', { msg: String(e).slice(0, 200) }); }
  await p.waitForTimeout(1500); await shot(p, '07_끝');
  await cdp.send('Page.stopScreencast').catch(() => {}); fs.writeFileSync(path.join(OUT, 'frames.json'), JSON.stringify(frames)); log('frames', { n: frames.length });
  const v = p.video(); await ctx.close(); const vp = await v.path(); fs.renameSync(vp, path.join(OUT, '녹화.webm')); log('video', { file: '녹화.webm' });
  await b.close();
})().catch(e => { console.error(e); log('fatal', { msg: String(e).slice(0, 300) }); process.exit(1); });
