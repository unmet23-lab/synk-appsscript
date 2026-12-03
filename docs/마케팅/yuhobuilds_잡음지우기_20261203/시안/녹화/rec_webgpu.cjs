// Voice Isolator 브라우저 판(mrfakename/voice-isolator-webgpu · Inworld 공개 모델을 브라우저에서 돌림)을 2배 해상도(1080×1920)로 찍는 녹화(12-03).
//   node rec_webgpu.cjs <나갈 폴더> <넣을 파일(소리 · 영상)> <크롬 사용자 폴더(모델 130MB 캐시)> [--찍지않음]
// 걸음마다 page.screenshot을 frames/에 두고 시각을 frames.json, 누른 곳과 때를 events.json, 결과 칸 글과 짜임을 result_dom.json에 둔다.
// 결과 소리는 페이지의 audio(blob) 주소를 페이지 안에서 읽어 out_<n>.wav로 둔다(도구가 낸 그대로).
const path = require('path');
const { chromium } = require(path.resolve(__dirname, '../../../../../node_modules/playwright'));
const fs = require('fs');
const args = process.argv.slice(2);
const [OUT, INP, UDIR] = args; const NOSHOT = args.includes('--찍지않음');
const URL0 = 'https://mrfakename-voice-isolator-webgpu.static.hf.space/index.html';
const FR = path.join(OUT, 'frames'); fs.mkdirSync(FR, { recursive: true });
const ev = []; const frames = []; let t0 = 0; let P = null;
const now = () => +((Date.now() - t0) / 1000).toFixed(3);
const log = (name, extra = {}) => { const e = { t: now(), name, at: new Date().toISOString(), frame: frames.length, ...extra }; ev.push(e); console.log(JSON.stringify(e)); fs.writeFileSync(path.join(OUT, 'events.json'), JSON.stringify(ev, null, 1)); };
const snap = async (tag = '') => { if (NOSHOT) return; const f = String(frames.length).padStart(5, '0') + '.jpg'; await P.screenshot({ path: path.join(FR, f), type: 'jpeg', quality: 92 }); frames.push({ f, t: now(), tag }); };
const burst = async (ms, tag) => { const end = Date.now() + ms; while (Date.now() < end) await snap(tag); if (NOSHOT) await P.waitForTimeout(ms); };
const rect = async (loc) => { const b = await loc.boundingBox().catch(() => null); return b ? { x: b.x, y: b.y, w: b.width, h: b.height, cx: b.x + b.width / 2, cy: b.y + b.height / 2 } : null; };
const saveFrames = () => fs.writeFileSync(path.join(OUT, 'frames.json'), JSON.stringify(frames));
(async () => {
  const ctx = await chromium.launchPersistentContext(UDIR, { channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=d3d11', '--force_high_performance_gpu'], viewport: { width: 540, height: 960 }, deviceScaleFactor: 2, locale: 'ko-KR', colorScheme: 'light' });
  try {
    t0 = Date.now();
    P = ctx.pages()[0] || await ctx.newPage(); log('page');
    await P.goto(URL0, { waitUntil: 'domcontentloaded', timeout: 120000 });
    const run = P.locator('#run');
    await run.waitFor({ timeout: 120000 });
    // 모델이 다 내려와 「Ready」가 뜰 때까지(첫 번은 130MB · 파일을 고르기 전에는 단추가 꺼져 있다)
    for (let i = 0; i < 900; i++) { const st = await P.evaluate(() => ({ dis: document.querySelector('#run').disabled, body: (document.body.innerText || '').match(/Downloading[^\n]*|Loading[^\n]*|Ready[^\n]*/)?.[0] || '' })); if (i % 20 === 0) log('model', st); if (/Ready/.test(st.body)) break; await P.waitForTimeout(500); }
    await P.waitForTimeout(800); log('loaded'); await burst(1500, '열림');
    log('upload-target', (await rect(P.locator('label:has(#file), #file').first())) || {});
    await P.locator('#file').setInputFiles(INP); log('uploaded');
    await P.waitForTimeout(400); await burst(1500, '올림');
    await run.scrollIntoViewIfNeeded(); await P.waitForTimeout(300); await burst(600, '단추');
    log('click', { box: await rect(run) });
    await run.click(); const t1 = Date.now(); let ok = false;
    for (let i = 0; i < 1200; i++) {
      await snap('기다림');
      const st = await P.evaluate(() => ({ n: [...document.querySelectorAll('a[download]')].length, txt: (document.body.innerText || '').match(/(Isolat|Process|Done|Finished|Took)[^\n]{0,80}/g) || [] }));
      if (i % 25 === 0) log('wait', st);
      if (st.n >= 1 && !(await P.locator('#run').isDisabled())) { ok = true; log('result', st); break; }
      if (NOSHOT) await P.waitForTimeout(250);
    }
    log('done', { ok, sec: +((Date.now() - t1) / 1000).toFixed(1) });
    if (ok) {
      await P.waitForTimeout(400); await burst(1000, '결과뜸');
      const dom = await P.evaluate(() => {
        const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
        return { body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 1500), audios: [...document.querySelectorAll('audio')].map((a) => { const r = a.getBoundingClientRect(); const box = a.closest('section, div'); return { src: (a.src || '').slice(0, 60), x: r.x, y: r.y, w: r.width, h: r.height, label: box ? (box.innerText || '').replace(/\s+/g, ' ').slice(0, 80) : '' }; }), links: [...document.querySelectorAll('a[download]')].filter(vis).map((a) => ({ text: a.innerText, dl: a.download })) };
      });
      fs.writeFileSync(path.join(OUT, 'result_dom.json'), JSON.stringify(dom, null, 1));
      const blobs = await P.evaluate(async () => { const out = []; for (const a of document.querySelectorAll('audio')) { if (!a.src.startsWith('blob:')) continue; const buf = await (await fetch(a.src)).arrayBuffer(); let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); out.push(btoa(s)); } return out; });
      blobs.forEach((b64, i) => fs.writeFileSync(path.join(OUT, `out_${i + 1}.wav`), Buffer.from(b64, 'base64')));
      log('saved', { n: blobs.length });
      const last = P.locator('audio').last(); await last.scrollIntoViewIfNeeded().catch(() => {}); await P.waitForTimeout(500); await burst(1500, '결과');
    }
    saveFrames(); log('end', { frames: frames.length });
  } finally { await ctx.close(); }
})().catch((e) => { console.error(e); saveFrames(); process.exit(1); });
