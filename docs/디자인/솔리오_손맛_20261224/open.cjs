'use strict';
/* 시안을 연다: node docs/디자인/솔리오_손맛_20261224/open.cjs [포트]
     http://127.0.0.1:<포트>/     새 손맛
     그 옆 포트(<포트>+1)에는 지금 앱의 화면(desktop/tools/solio-day-preview.cjs)이 함께 떠서, 머리줄의 「지금 판」으로 견줘 본다.
   이 PC 안에서만 열린다. 바깥으로 나가는 요청은 없다 */
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), { spawn } = require('node:child_process');
const HERE = __dirname, REPO = path.resolve(HERE, '..', '..', '..'), PORT = Number(process.argv[2] || 5640);
const KIND = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.flac': 'audio/flac' };
const FONT = path.join(REPO, 'desktop', 'assets', 'launcher');

http.createServer((q, r) => {
  let p;
  try { p = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { r.writeHead(400).end(); return; }
  if (p === '/') p = '/index.html';
  if (p === '/favicon.ico') { r.writeHead(204).end(); return; }
  const base = p.startsWith('/글꼴/') ? FONT : HERE, file = path.resolve(base, p.startsWith('/글꼴/') ? p.slice(4) : p.slice(1)), kind = KIND[path.extname(file)];
  if (!kind || path.relative(base, file).startsWith('..')) { r.writeHead(404).end(); return; }
  fs.readFile(file, (e, b) => {
    if (e) { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'content-type': kind, 'cache-control': 'no-store', 'content-length': b.length }).end(b);
  });
}).listen(PORT, '127.0.0.1', () => console.log(`솔리오 편지 건네기  http://127.0.0.1:${PORT}/`));

const now = path.join(process.env.SOLIO_NOW || path.join(REPO, 'desktop'), 'tools', 'solio-day-preview.cjs');
if (fs.existsSync(now)) {
  const kid = spawn(process.execPath, [now, String(PORT + 1)], { stdio: 'ignore', windowsHide: true });
  for (const s of ['exit', 'SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { try { kid.kill(); } catch { /* 이미 끝났다 */ } if (s !== 'exit') process.exit(); });
}
