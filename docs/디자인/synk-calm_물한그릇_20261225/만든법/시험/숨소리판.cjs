// 숨을 따라가는 2분의 소리를 파일로 뽑고, 숨이 갈린 때와 그때 물소리가 정말 커지고 잦아드는지를 적는다. 방의 코드를 그대로 돌리고 소리판만 미리 셈하는 것으로 바꾼다.
//   node 숨소리판.cjs <나갈 wav> [따라옴|먼저|듣기만] [이끄는 초=100]
const http = require('http'), fs = require('fs'), path = require('path');
const HERE = path.resolve(__dirname, '../../시안'), MAIN = 'C:/Users/q1212/Documents/SYNK-appsscript';
const { chromium } = require(require.resolve('playwright', { paths: [MAIN] }));
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm' };
const [out, how = '따라옴', total = '100'] = process.argv.slice(2);
(async () => {
  const server = http.createServer((q, r) => {
    const f = path.join(HERE, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    if (!f.startsWith(HERE) || !fs.existsSync(f)) { r.writeHead(f.endsWith('favicon.ico') ? 204 : 404).end(); return; }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  });
  await new Promise((k) => server.listen(0, '127.0.0.1', k));
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
  const kill = setTimeout(() => { console.log('시간을 넘겨 닫는다'); process.exit(2); }, 110000);
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  page.on('pageerror', (e) => console.log('[탈]', e.message)); page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('[콘솔]', m.text().slice(0, 300)); });
  await page.goto(`http://127.0.0.1:${server.address().port}/?숨=${total}`);
  await page.waitForFunction(() => window.__열림 || window.__탈, null, { timeout: 60000 });
  const r = await page.evaluate(async ([src, how, total]) => {
    const w = window.__물, sec = total + 46; w.hold();
    const ac = new OfflineAudioContext(2, 44100 * sec, 44100); let t0 = 0; Object.defineProperty(w.sound, 'flowing', { value: true });      // 미리 셈하는 소리판은 다 셈하기 전에는 멎어 있다고 말한다
    w.run(12, () => [0, 0]); w.s.step = 'whole'; w.s.at = 3.8; t0 = w.s.t;      // 앞의 12초는 소리 없이 넘긴다
    w.sound.now = () => w.s.t - t0; await w.sound.wire(ac); document.querySelector('.calm').dataset.sound = 'on'; await w.sound.sea();
    const hand = new Function('return ' + src)()(w, how), turns = []; let last = null;
    for (let i = 0; i < (sec - 1) * 60; i++) {
      w.run(1 / 60, hand); const b = w.breath, key = b && b.step !== 'wait' ? (b.step === 'over' ? 'over' : `${b.n}${b.rising}`) : null;
      if (key !== last) { last = key; if (key) turns.push([+(w.s.t - t0).toFixed(2), key === 'over' ? '끝' : b.rising ? '들숨' : '날숨', +b.len.toFixed(1), b.by]); }
      if (w.s.step === 'rest' && w.s.at > 2) break;
    }
    const end = Math.min(sec, w.s.t - t0 + 1), b = await ac.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1), n = Math.floor(end * 44100), pcm = new Int16Array(n * 2); let top = 0;
    for (let i = 0; i < n; i++) { top = Math.max(top, Math.abs(L[i]), Math.abs(R[i])); pcm[2 * i] = Math.max(-1, Math.min(1, L[i])) * 32767; pcm[2 * i + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
    const level = []; for (let i = 0; i < n; i += 11025) { let e = 0; const z = Math.min(n, i + 11025); for (let j = i; j < z; j++) e += L[j] * L[j] + R[j] * R[j]; level.push(+(10 * Math.log10(e / (2 * (z - i)) + 1e-10)).toFixed(1)); }
    let bin = ''; const by = new Uint8Array(pcm.buffer); for (let i = 0; i < by.length; i += 32768) bin += String.fromCharCode(...by.subarray(i, i + 32768));
    return { b64: btoa(bin), turns, level, top: +top.toFixed(2), tides: w.sound.tides, say: document.getElementById('say').textContent };
  }, [require('../찍기/숨손.cjs'), how, Number(total)]);
  const data = Buffer.from(r.b64, 'base64'), head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22); head.writeUInt32LE(44100, 24); head.writeUInt32LE(176400, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40);
  fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, Buffer.concat([head, data]));
  const at = (t) => r.level[Math.max(0, Math.min(r.level.length - 1, Math.floor(t * 4)))], mean = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1);
  const crest = r.turns.filter((v) => v[1] === '날숨').map(([t]) => at(t)), rest = r.turns.filter((v, i) => i > 2 && (v[1] === '들숨' || v[1] === '끝')).map(([t]) => at(t - 0.3));
  console.log(how, '가장 큰 값', r.top, '새 물결', r.tides, '끝의 글', r.say);
  console.log('숨이 갈린 때', r.turns.map((v) => `${v[0]}${v[1]}${v[3] === 'hand' ? '(손)' : ''}`).join(' '));
  console.log(`물마루의 크기 ${mean(crest).toFixed(1)}dB(${Math.min(...crest)}~${Math.max(...crest)}), 숨 끝의 크기 ${mean(rest).toFixed(1)}dB(${Math.min(...rest)}~${Math.max(...rest)})`);
  console.log('0.5초마다 크기', r.level.filter((_, i) => i % 2 === 0).join(' '));
  clearTimeout(kill); await browser.close(); server.close(); process.exit(0);
})().catch((e) => { console.log('[탈]', e.message); process.exit(1); });
