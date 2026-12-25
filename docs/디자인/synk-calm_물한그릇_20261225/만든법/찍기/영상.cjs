// 정한 손짓을 넣어 소리까지 든 영상으로 뽑는다. 한 장씩 셈해 찍으므로 PC가 붐벼도 끊기지 않는다.
//   node 영상.cjs <나갈 mp4> <휴대폰|PC> [초=17] [빠르기=30]
const http = require('http'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const HERE = path.resolve(__dirname, '../../시안'), MAIN = 'C:/Users/q1212/Documents/SYNK-appsscript';
const { chromium } = require(require.resolve('playwright', { paths: [MAIN] }));
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm' };
const [out, kind = '휴대폰', ...rest] = process.argv.slice(2), opt = Object.fromEntries(rest.map((r) => r.split('=')));
const SEC = Number(opt.초 || 17), FPS = Number(opt.빠르기 || 30), SIZE = { 휴대폰: [390, 844, 2, true], PC: [1440, 900, 1, false] }[kind];
const HAND = require('./손.cjs');
(async () => {
  const server = http.createServer((q, r) => {
    const f = path.join(HERE, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    if (!f.startsWith(HERE) || !fs.existsSync(f)) { r.writeHead(f.endsWith('favicon.ico') ? 204 : 404).end(); return; }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  });
  await new Promise((k) => server.listen(0, '127.0.0.1', k));
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
  const [width, height, scale, phone] = SIZE, dir = out + '_장'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, isMobile: phone, hasTouch: phone }), page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[탈]', e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.__열림 || window.__탈, null, { timeout: 60000 });
  await page.evaluate(async ([sec, hand]) => {
    const w = window.__물; w.hold();
    window.__소리판 = new OfflineAudioContext(2, 44100 * sec, 44100);
    w.sound.now = () => Math.max(0, w.s.t - window.__처음);
    window.__처음 = 0; await w.sound.wire(window.__소리판); document.querySelector('.calm').dataset.sound = 'on';
    window.__손 = new Function('T', hand);
    document.getElementById('hint').style.display = 'none';
    w.begin(); window.__처음 = w.s.t;
  }, [SEC, HAND]);
  const n = SEC * FPS, t0 = Date.now();
  for (let i = 0; i < n; i++) {
    const r = await page.evaluate(([i, fps]) => { const from = i / fps; const o = window.__물.run(1 / fps, (t) => window.__손(from + t)); return [o.step, +o.stir.toFixed(3)]; }, [i, FPS]);
    await page.screenshot({ path: `${dir}/${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 94, scale: 'device' });   // 휴대폰 화면의 촘촘함 그대로 찍는다
    if (i % 30 === 0) console.log((i / FPS).toFixed(0) + '초', ...r);
  }
  const b64 = await page.evaluate(async () => {
    const b = await window.__소리판.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1), p = new Int16Array(b.length * 2);
    for (let i = 0; i < b.length; i++) { p[2 * i] = Math.max(-1, Math.min(1, L[i])) * 32767; p[2 * i + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
    const by = new Uint8Array(p.buffer); let s = ''; for (let i = 0; i < by.length; i += 32768) s += String.fromCharCode(...by.subarray(i, i + 32768)); return btoa(s);
  });
  fs.writeFileSync(`${dir}/소리.raw`, Buffer.from(b64, 'base64'));
  await browser.close(); server.close();
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', `${dir}/%04d.jpg`, '-f', 's16le', '-ar', '44100', '-ac', '2', '-i', `${dir}/소리.raw`, '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest', out]);
  console.log('다 됨', out, (fs.statSync(out).size / 1e6).toFixed(1) + 'MB', ((Date.now() - t0) / 1000).toFixed(0) + '초 걸림'); process.exit(0);
})().catch((e) => { console.log('[탈]', e.message); process.exit(1); });
