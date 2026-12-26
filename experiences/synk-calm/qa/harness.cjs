// 시험 하나를 진짜 크롬에서 돌린다. 저장소 뿌리를 이 PC 안(127.0.0.1)에서만 여는 작은 서버도 함께 띄웠다가 끝나면 닫는다.
// 모두 한 번에 돌리려면 node qa/verify-calm.mjs
//   node qa/harness.cjs hands curtain keys …        손으로 하는 일(토막 이름은 hands.cjs)
//   node qa/harness.cjs pane phone sound …          유리창에서 하는 일(토막 이름은 pane.cjs)
//   node qa/harness.cjs layout home curtain …       마흔 가지 크기에서 겹침과 넘침
//   node qa/harness.cjs contrast pc-home ph-noya …  그림 위 글의 밝기 차이
// 그림은 OUT(없으면 시스템 임시 폴더의 synk-calm-shots)에 남는다. 흠이 있으면 끝 코드 1
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '../../..');
const HOME = '/' + path.relative(ROOT, path.resolve(__dirname, '..')).split(path.sep).join('/') + '/';
const OUT = process.env.OUT || path.join(os.tmpdir(), 'synk-calm-shots');
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg' };
const { chromium } = require(require.resolve('playwright', { paths: [ROOT] }));
const { 화면시험, 닫기 } = require(path.join(ROOT, 'tools/lib/화면시험.cjs')); // 어떻게 끝나든 띄운 크롬까지 함께 끝낸다

const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
  const { size } = fs.statSync(file);
  const head = { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store', 'accept-ranges': 'bytes' };
  const part = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''); // 영상은 토막으로 달라고 한다
  const [from, to] = part ? [Number(part[1]), Math.min(size - 1, part[2] ? Number(part[2]) : size - 1)] : [0, size - 1];
  res.writeHead(part ? 206 : 200, { ...head, 'content-length': to - from + 1, ...(part ? { 'content-range': `bytes ${from}-${to}/${size}` } : {}) });
  fs.createReadStream(file, { start: from, end: to }).on('error', () => res.destroy()).pipe(res);
});

/** 앱의 시계를 몇 배로 돌릴 수 있게 한다: __speed(8). 다른 앱에 다녀온 것처럼 화면을 숨길 수도 있다: __hide(true) */
const LEVERS = () => {
  let base = performance.now();
  let from = base;
  let rate = 1;
  const at = () => base + (performance.now() - from) * rate;
  Object.defineProperty(globalThis, '__synkCalmClock', { get: at });
  globalThis.__speed = (next) => { base = at(); from = performance.now(); rate = next; };
  let hidden = false;
  const held = [];
  const draw = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (fn) => (hidden ? (held.push(fn), 0) : draw(fn)); // 숨은 화면에서는 그림이 돌지 않는다
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
  globalThis.__hide = (on) => {
    hidden = on;
    document.dispatchEvent(new Event('visibilitychange'));
    if (!on) held.splice(0).forEach((fn) => draw(fn));
  };
};

화면시험({ 분: 12 }, async () => {
  const [name, ...parts] = process.argv.slice(2);
  if (!name) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n')); return; }
  fs.mkdirSync(OUT, { recursive: true });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const base = `http://127.0.0.1:${server.address().port}${encodeURI(HOME)}`;
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
  let bad = 0;
  const flaw = (line) => { bad += 1; console.log(line); };
  /**
   * query = 주소 값, init = 쪽이 열리기 전에 돌릴 일(여럿이면 배열), net = 막거나 늦출 요청 [무늬, 맡을 일], context = 이어 쓸 창(저장한 것이 남아 있다),
   * quiet = 일부러 낸 오류의 글
   */
  const open = async (query = '', w = 1440, h = 900, { scale = 1, phone = false, init = [], net = null, context = null, quiet = null, ...extra } = {}) => {
    const cx = context || await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale, isMobile: phone, hasTouch: phone, ...extra });
    if (!context) for (const fn of [LEVERS, ...[init].flat()]) await cx.addInitScript(fn);
    const pg = await cx.newPage();
    pg.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/AudioContext was not allowed|GPU stall due to ReadPixels/.test(m.text()) && !(net && /Failed to load resource/.test(m.text())) && !quiet?.test(m.text())) flaw(`흠   [${m.type()}] ${m.text().slice(0, 400)}`); });
    pg.on('pageerror', (e) => { if (!quiet?.test(String(e))) flaw(`흠   [오류] ${String(e.stack || e).slice(0, 800)}`); });
    if (net) await pg.route(...net);
    await pg.goto(`${base}index.html${query}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const direct = /[?&](?:room|mode|view)=/.test(query);
    await pg.waitForFunction((into) => window.__synkCalmDebug && (into ? document.querySelector('.calm').dataset.ready === 'true' && !document.querySelector('.cover') : document.querySelector('.calm').classList.contains('is-lit')), direct, { timeout: 30000 });
    return pg;
  };
  const test = require(path.join(__dirname, `${name}.cjs`));
  try { for (const part of parts.length ? parts : test.parts) await test.run(part, { open, flaw, base, out: (n) => path.join(OUT, n) }); }
  catch (e) { flaw(`흠   [시험이 멈춤] ${String(e.stack || e).slice(0, 1200)}`); }
  finally { await 닫기(browser); server.close(); }
  console.log(`${name}: 흠 ${bad}`);
  process.exitCode = bad ? 1 : 0;
});
