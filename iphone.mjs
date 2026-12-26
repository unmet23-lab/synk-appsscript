// 깃허브의 맥에 가상 아이폰(옛 iOS)을 띄워 앱을 연다. 지금 공개된 앱과 고친 앱을 같은 자리(127.0.0.1)에서 차례로 열고, 쪽 안의 walk.js가 스스로 눌러 간다.
//   IOS=15.5 DEVICES="iPhone 7,iPhone SE (1st generation)" node iphone.mjs   ·  DRY=1이면 PC에서 서버와 걸음만 본다(node iphone.mjs 뒤 브라우저로 연다)
import http from 'node:http'; import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const OUT = process.env.OUT || 'out', IOS = process.env.IOS || '15.5', DRY = process.env.DRY === '1', ALL = { live: 8123, fixed: 8124, oldcss: 8125 }, PORTS = Object.fromEntries((process.env.KINDS || 'live').split(' ').map((k) => [k, ALL[k]])), T0 = Date.now(); fs.mkdirSync(OUT, { recursive: true });
const log = (...a) => { const t = `${((Date.now() - T0) / 1000).toFixed(0).padStart(4)}초 ` + a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); console.log(t.slice(0, 1800)); fs.appendFileSync(`${OUT}/log.txt`, t + '\n'); };
const sim = (...args) => execFileSync('xcrun', ['simctl', ...args], { encoding: 'utf8', timeout: 240000, maxBuffer: 64 << 20 }), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cache = new Map(), fixed = fs.readFileSync('site/app.mjs'), css = fs.readFileSync('site/styles.css'), walk = fs.readFileSync('walk.js'); let udid = null, now = null;
async function live(path) { if (!cache.has(path)) { const r = await fetch('https://synk.im' + path); cache.set(path, { status: r.status, type: r.headers.get('content-type') || 'application/octet-stream', body: Buffer.from(await r.arrayBuffer()) }); } return cache.get(path); }
for (const [kind, port] of Object.entries(PORTS)) http.createServer(async (req, res) => { try {
  const { pathname } = new URL(req.url, 'http://x');
  if (req.method === 'POST' && pathname === '/__said') { let b = ''; for await (const c of req) b += c; const s = JSON.parse(b); if (now && now.kind === kind) { now.said.push(s); log(`[${now.device} ${kind}] ${s.step}`, { 글자: s.text.length, 크기: `${s.w}x${s.h}`, 넘침: s.over, ...(s.knows ? { 뒤돌아보기: s.knows, 감쌈: s.wrapped, 기기: s.ua } : {}), ...(s.ms !== undefined ? { ms: s.ms } : {}), ...(s.tall ? { 높이: s.tall } : {}), ...(s.container !== undefined ? { container를아나: s.container } : {}), ...(s.changed !== undefined ? { 화면바뀜: s.changed } : {}), 오류: s.bad });
      if (!DRY && s.step !== '끝') try { sim('io', udid, 'screenshot', `${OUT}/${now.name}_${kind}_${s.step}.png`); } catch (e) { log('못 찍음', String(e.message).slice(0, 200)); } if (s.step === '끝') now.done(); } res.writeHead(200).end('ok'); return; }
  if (req.method !== 'GET') { res.writeHead(405).end(); return; }
  if (pathname === '/__walk.js') { res.writeHead(200, { 'content-type': 'text/javascript' }).end(walk); return; }
  if (kind === 'fixed' && pathname === '/path/app/styles.css') { res.writeHead(200, { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-store' }).end(css); return; }
  if (kind !== 'live' && pathname === '/path/app/app.mjs') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }).end(fixed); return; }
  const f = await live(pathname); let body = f.body; if (pathname === '/path/app/') body = Buffer.from(String(body).replace('<head>', '<head>\n<script src="/__walk.js"></script>')); // 맨 앞에 두어 문법 오류까지 받는다
  res.writeHead(f.status, { 'content-type': f.type, 'cache-control': 'no-store' }).end(body);
} catch (e) { res.writeHead(502).end(String(e)); } }).listen(port, '127.0.0.1');
if (DRY) { now = { kind: Object.keys(PORTS)[0], device: 'PC', name: 'pc', said: [], done: () => { fs.writeFileSync(`${OUT}/pc.json`, JSON.stringify(now.said, null, 1)); log('끝'); process.exit(0); } }; if (process.env.KIND) now.kind = process.env.KIND; log('서버', PORTS); }
else (async () => {
  const runtime = JSON.parse(sim('list', 'runtimes', '-j')).runtimes.find((r) => r.version.startsWith(IOS) && /iOS/.test(r.name)); log('실행판', runtime ? { 이름: runtime.name, 빌드: runtime.buildversion, 쓸수있음: runtime.isAvailable, 까닭: runtime.availabilityError } : '없음'); if (!runtime) process.exit(2);
  const all = [];
  for (const device of (process.env.DEVICES || 'iPhone 7').split(',').map((x) => x.trim())) { try {
    const type = JSON.parse(sim('list', 'devicetypes', '-j')).devicetypes.find((d) => d.name === device); if (!type) { log('기기 없음', device); continue; }
    udid = sim('create', `old ${device}`, type.identifier, runtime.identifier).trim(); log('만듦', device, udid); sim('boot', udid); try { execFileSync('xcrun', ['simctl', 'bootstatus', udid, '-b'], { timeout: 420000, encoding: 'utf8' }); } catch (e) { log('켜짐 기다리다 넘김', String(e.message).slice(0, 160)); } log('켜짐'); await sleep(20000);
    for (const kind of Object.keys(PORTS)) { const name = `${device.replace(/[^\w가-힣]+/g, '')}`; let done; const ended = new Promise((r) => { done = r; }); now = { kind, device, name, said: [], done }; let opened = false;
      for (let i = 0; i < 4 && !opened; i++) try { sim('openurl', udid, `http://127.0.0.1:${PORTS[kind]}/path/app/`); opened = true; } catch (e) { log('열기 다시', String(e.message).slice(0, 200)); await sleep(20000); }
      const r = await Promise.race([ended.then(() => '끝까지'), sleep(8 * 60000).then(() => '시간 넘김')]); try { sim('io', udid, 'screenshot', `${OUT}/${name}_${kind}_마지막.png`); } catch { /* 찍지 못해도 이어 간다 */ } log(`[${device} ${kind}]`, r, '걸음', now.said.length); all.push({ device, kind, r, said: now.said }); fs.writeFileSync(`${OUT}/said.json`, JSON.stringify(all, null, 1)); }
    sim('shutdown', udid);
  } catch (e) { log('기기 멈춤', device, String(e.message).slice(0, 600)); } }
  process.exit(0);
})();
