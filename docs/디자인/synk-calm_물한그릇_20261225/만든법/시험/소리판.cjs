// 정한 손짓에 난 소리를 파일로 뽑는다. 진짜 소리판과 같은 코드(lib/sound.mjs)를 미리 셈하는 소리판에 물린다.
//   node 소리판.cjs <나갈 폴더> <살살|세게|잔잔> [초] [{"rest":0.66,"loud":0.95}] [나갈 이름]
const http = require('http'), fs = require('fs'), path = require('path');
const HERE = path.resolve(__dirname, '../../시안'), MAIN = 'C:/Users/q1212/Documents/SYNK-appsscript';
const { chromium } = require(require.resolve('playwright', { paths: [MAIN] }));
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.mp3': 'audio/mpeg' };
const HAND = {
  살살: 'T < 1 ? [0,0] : T < 8 ? [0.09*Math.sin((T-1)*2.4), 0.06*Math.sin((T-1)*1.5)] : [0,0]',
  세게: 'T < 1 ? [0,0] : T < 6 ? [0.2*Math.sign(Math.sin((T-1)*2.2)), 0.1*Math.sin((T-1)*1.3)] : [0,0]',
  잔잔: '[0.012*Math.sin(T*1.1), 0.010*Math.sin(T*0.8)]',
};
(async () => {
  const [out, kind, sec = '14', feel = '{}', name = kind] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const server = http.createServer((q, r) => {
    const u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (u === '/') { r.writeHead(200, { 'content-type': TYPES['.html'] }).end('<!doctype html><title>소리</title>'); return; }
    const f = path.join(HERE, u);
    if (!f.startsWith(HERE) || !fs.existsSync(f)) { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  });
  await new Promise((k) => server.listen(0, '127.0.0.1', k));
  const browser = await chromium.launch({ channel: 'chrome' });
  const kill = setTimeout(() => { console.log('시간을 넘겨 닫는다'); process.exit(2); }, 100000);
  const page = await browser.newPage();
  await page.route('**/favicon.ico', (r) => r.fulfill({ status: 204 }));
  page.on('pageerror', (e) => console.log('[탈]', e.message)); page.on('console', (m) => { if (m.type() === 'error') console.log('[콘솔]', m.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const r = await page.evaluate(async ([body, sec, feel]) => {
    const { size } = await import('/lib/bowl.mjs'), { Water } = await import('/lib/water.mjs'), { Sound, Knock } = await import('/lib/sound.mjs'), { LEAN } = await import('/lib/hand.mjs');
    const ac = new OfflineAudioContext(2, 44100 * sec, 44100), sound = new Sound('/art/'), knock = new Knock(), water = new Water(size(390, 844));
    let T = 0; sound.now = () => T; Object.assign(sound.feel, feel);
    await sound.wire(ac);
    const hand = new Function('T', `return ${body}`), rows = [], hits = [], wait = [], reach = [[], []];
    let x = 0, y = 0, calmed = 0, rung = false;
    water.tilt(0.055, 0.020);
    for (let i = 0; i < sec * 60; i++) {
      T = i / 60; const [a, b] = hand(T), k = 1 - Math.exp(-1 / 60 / 0.03);
      x += (a - x) * k; y += (b - y) * k;
      water.flow(1 / 60, LEAN[0] * Math.tanh(x / 0.22), LEAN[1] * Math.tanh(y / 0.22));
      const got = knock.read(water, 1 / 60); sound.follow(knock.runs);
      for (const w of wait.splice(0)) { const f = w.axis ? water.flowY : water.flowX; if (Math.sign(f) !== w.sign) reach[w.axis].push(+(T - w.t).toFixed(3)); else wait.push(w); }
      for (const h of got) wait.push({ t: T, axis: h.axis, sign: Math.sign(h.axis ? water.flowY : water.flowX) });
      for (const h of got) hits.push([+T.toFixed(2), +h.speed.toFixed(3), h.axis ? '위아래' : h.way > 0 ? '오른쪽' : '왼쪽']);
      calmed = water.stir < 0.04 ? calmed + 1 / 60 : 0;
      if (!rung && T > 8 && calmed > 0.8) { sound.bell(); rung = +T.toFixed(2); }
      if (i % 6 === 0) rows.push([+T.toFixed(1), +water.stir.toFixed(4)]);
    }
    const b = await ac.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1), n = b.length;
    const pcm = new Int16Array(n * 2); let top = 0;
    for (let i = 0; i < n; i++) { top = Math.max(top, Math.abs(L[i]), Math.abs(R[i])); pcm[2 * i] = Math.max(-1, Math.min(1, L[i])) * 32767; pcm[2 * i + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
    let bin = ''; const by = new Uint8Array(pcm.buffer); for (let i = 0; i < by.length; i += 32768) bin += String.fromCharCode(...by.subarray(i, i + 32768));
    const level = rows.map(([t]) => { const a = Math.floor(t * 44100), z = Math.min(n, a + 4410); let e = 0; for (let i = a; i < z; i++) e += L[i] * L[i] + R[i] * R[i]; return +(10 * Math.log10(e / (2 * (z - a || 1)) + 1e-10)).toFixed(1); });
    return { b64: btoa(bin), rows, level, hits, rung, reach, top: +top.toFixed(3) };
  }, [HAND[kind], Number(sec), JSON.parse(feel)]);
  const data = Buffer.from(r.b64, 'base64'), head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22); head.writeUInt32LE(44100, 24); head.writeUInt32LE(176400, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40);
  fs.writeFileSync(`${out}/소리_${name}.wav`, Buffer.concat([head, data]));
  console.log(name, '가장 큰 값', r.top, '맑은 음', r.rung, '벽에 닿음', JSON.stringify(r.hits));
  console.log('0.5초마다 물살', r.rows.filter((_, i) => i % 5 === 0).map((v) => v[1]).join(' '));
  console.log('0.5초마다 크기', r.level.filter((_, i) => i % 5 === 0).join(' '));
  const mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
  console.log('벽에 다 오르기까지(소리의 정점이 와야 할 때)', '옆', mid(r.reach[0]), '위아래', mid(r.reach[1]), JSON.stringify(r.reach));
  clearTimeout(kill); await browser.close(); server.close(); process.exit(0);
})().catch((e) => { console.log('[탈]', e.message); process.exit(1); });
