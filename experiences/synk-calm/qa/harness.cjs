// 시험 하나를 진짜 크롬에서 돌린다. 저장소 뿌리를 이 PC 안(127.0.0.1)에서만 여는 작은 서버도 함께 띄웠다가 끝나면 닫는다.
// 모두 한 번에 돌리려면 node qa/verify-calm.mjs
//   node qa/harness.cjs hands keys sound …          손으로 하는 일(토막 이름은 hands.cjs)
//   node qa/harness.cjs layout a b c d              서른여섯 크기에서 겹침과 넘침
//   node qa/harness.cjs contrast pc m               젤리 위 글의 밝기 차이
//   node qa/harness.cjs ridge-words                 끝 화면으로 넘어가는 동안 글이 능선에 닿는지
//   node qa/harness.cjs film pc:home m:session …    1초 60장씩 한 토막을 그림으로 남긴다
// 그림은 OUT(없으면 시스템 임시 폴더의 synk-calm-shots)에 남는다. 흠이 있으면 끝 코드 1
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '../../..');
const HOME = '/' + path.relative(ROOT, path.resolve(__dirname, '..')).split(path.sep).join('/') + '/';
const OUT = process.env.OUT || path.join(os.tmpdir(), 'synk-calm-shots');
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const { chromium } = require(require.resolve('playwright', { paths: [ROOT] }));
const { 화면시험, 닫기 } = require(path.join(ROOT, 'tools/lib/화면시험.cjs')); // 어떻게 끝나든 띄운 크롬까지 함께 끝낸다

const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});

화면시험({ 분: 12 }, async () => {
  const [name, ...parts] = process.argv.slice(2);
  if (!name) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n')); return; }
  fs.mkdirSync(OUT, { recursive: true });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const base = `http://127.0.0.1:${server.address().port}${encodeURI(HOME)}`;
  const browser = await chromium.launch({ channel: 'chrome', args: ['--ignore-gpu-blocklist', '--enable-gpu'] });
  let bad = 0;
  const flaw = (line) => { bad += 1; console.log(line); };
  /** init = 쪽이 열리기 전에 돌릴 일, net = 구운 그림의 요청을 맡는 일(막거나 보낸다), until = 어디까지 열리기를 기다릴지(그림을 붙들어 두면 load가 오지 않는다) */
  const open = async (query, w, h, scale = 1, { init = null, net = null, until = 'load', ...extra } = {}) => {
    const cx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale, ...extra });
    if (init) await cx.addInitScript(init);
    const pg = await cx.newPage();
    pg.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/AudioContext was not allowed/.test(m.text()) && !(net && /Failed to load resource/.test(m.text()))) flaw(`흠   [${m.type()}] ${m.text().slice(0, 400)}`); });
    pg.on('pageerror', (e) => flaw(`흠   [오류] ${String(e.stack || e).slice(0, 800)}`));
    if (net) await pg.route('**/assets/jelly/*.webp', net);
    await pg.goto(`${base}index.html${query || ''}`, { waitUntil: until, timeout: 20000 });
    await pg.waitForFunction('window.__synkCalmDebug && window.__synkCalmDebug.getFrameCount() > 0', null, { timeout: 12000 });
    return pg;
  };
  const test = require(path.join(__dirname, `${name}.cjs`));
  try { for (const part of parts.length ? parts : test.parts) await test.run(part, { open, flaw, out: (n) => path.join(OUT, n) }); }
  catch (e) { flaw(`흠   [시험이 멈춤] ${String(e.stack || e).slice(0, 1200)}`); }
  finally { await 닫기(browser); server.close(); }
  console.log(`${name}: 흠 ${bad}`);
  process.exitCode = bad ? 1 : 0;
});
