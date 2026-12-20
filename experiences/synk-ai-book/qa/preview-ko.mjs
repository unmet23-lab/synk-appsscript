// 한국어 판의 두 출시 상태를 한 주소에서 눌러 본다: node experiences/synk-ai-book/qa/preview-ko.mjs [포트=8931] [폴더=dist]
//   /       사전예약(dist)   /now/   판매 중(dist-ko-now)   /old/   지금 공개된 판(synk.im으로 보낸다)
//   먼저 짓기: build.mjs, 그리고 build.mjs --출시 now --나갈곳 experiences/synk-ai-book/dist-ko-now
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.argv[2] || 8931);
const NEW = path.resolve(process.argv[3] || path.join(ROOT, 'dist'));
const LIVE = 'https://synk.im/ai/book/';
const NOW = path.join(ROOT, 'dist-ko-now');
const TYPE = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  const go = (to) => res.writeHead(302, { location: to }).end();
  if (p === '/') return go('/ai/book/');
  if (/^\/old(\/|$)/.test(p)) return go(LIVE);
  if (/^\/now\/?$/.test(p)) return go('/now/ai/book/');
  const now = p.startsWith('/now/');
  const base = now ? NOW : NEW;
  let file = path.normalize(path.join(base, now ? p.slice(4) : p));
  if (!file.startsWith(base + path.sep)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('이 시안에는 없는 쪽입니다'); return; }
  res.writeHead(200, { 'content-type': TYPE[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`사전예약   http://127.0.0.1:${PORT}/\n판매 중    http://127.0.0.1:${PORT}/now/\n지금 공개된 판    ${LIVE}`));
