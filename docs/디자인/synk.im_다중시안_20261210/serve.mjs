// synk.im 다중 시안 미리보기 서버 (의존성 없음)
// 실행: node docs/디자인/synk.im_다중시안_20261210/serve.mjs  → http://127.0.0.1:5388/
// PORT 환경변수로 포트를 바꿀 수 있다.
import http from 'node:http';
import https from 'node:https';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const PUBLIC = path.join(ROOT, 'experiences', 'synk-home-v2', 'public');
const PORT = Number(process.env.PORT) || 5388;
const HOST = '127.0.0.1';
const ORIGIN = 'https://synk.im';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp4': 'video/mp4', '.webm': 'video/webm', '.txt': 'text/plain; charset=utf-8'
};
const CURRENT = {
  '/current/artist/': path.join(PUBLIC, 'entertainment', 'artist', 'index.html'),
  '/current/solio/': path.join(PUBLIC, 'shift', 'solio', 'index.html')
};
// 시안 폴더에서 직접 내주는 파일(서버 코드 자신은 빼고)
const OWN = new Set(['/index.html', '/shared.css', '/shared.js', '/artist-a.html', '/artist-b.html', '/solio-a.html', '/solio-b.html']);

const cache = new Map(); // 원격 프록시 결과 메모리 보관
const MAX_CACHE = 200 * 1024 * 1024;
let cacheBytes = 0;

const inside = (base, p) => { const r = path.relative(base, p); return r && !r.startsWith('..') && !path.isAbsolute(r); };

async function tryFile(file) {
  try {
    let s = await stat(file);
    if (s.isDirectory()) { file = path.join(file, 'index.html'); s = await stat(file); }
    if (!s.isFile()) return null;
    return { file, body: await readFile(file) };
  } catch { return null; }
}

function fetchRemote(pathname, search, hops = 0) {
  return new Promise(resolve => {
    const url = new URL(pathname + (search || ''), ORIGIN);
    const req = https.get(url, { headers: { 'user-agent': 'synk-preview/1.0', accept: '*/*' }, timeout: 15000 }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && hops < 3) {
        res.resume();
        const next = new URL(res.headers.location, url);
        if (next.origin !== ORIGIN) return resolve(null);
        return resolve(fetchRemote(next.pathname, next.search, hops + 1));
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'] || 'application/octet-stream', body: Buffer.concat(chunks) }));
      res.on('error', () => resolve(null));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
  });
}

function send(res, status, type, body, extra = {}) {
  res.writeHead(status, { 'content-type': type, 'content-length': body.length, 'cache-control': 'no-store', ...extra });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, `http://${HOST}`);
    let p;
    try { p = decodeURIComponent(u.pathname); } catch { return send(res, 400, 'text/plain', Buffer.from('bad path')); }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'text/plain', Buffer.from('GET only'));

    // 현재 판 페이지
    if (p === '/current/artist' || p === '/current/solio') { res.writeHead(301, { location: p + '/' }); return res.end(); }
    if (CURRENT[p]) {
      const f = await tryFile(CURRENT[p]);
      if (f) return send(res, 200, TYPES['.html'], f.body);
    }

    // 시안 폴더
    if (p === '/') p = '/index.html';
    if (OWN.has(p)) {
      const f = await tryFile(path.join(HERE, p));
      if (f) return send(res, 200, TYPES[path.extname(p)] || 'application/octet-stream', f.body);
    }

    // 정적 자산: 저장소 public 먼저
    const local = path.join(PUBLIC, p);
    if (inside(PUBLIC, local)) {
      const f = await tryFile(local);
      if (f) return send(res, 200, TYPES[path.extname(f.file).toLowerCase()] || 'application/octet-stream', f.body);
    }

    // 없으면 synk.im에서 받아 메모리에 보관
    const key = p + u.search;
    let hit = cache.get(key);
    if (!hit) {
      const r = await fetchRemote(u.pathname, u.search);
      if (!r) return send(res, 502, 'text/plain; charset=utf-8', Buffer.from('원격 자산을 받지 못했습니다: ' + p));
      hit = r;
      if (r.status === 200 && cacheBytes + r.body.length < MAX_CACHE) { cache.set(key, r); cacheBytes += r.body.length; }
    }
    return send(res, hit.status, hit.type, hit.body, { 'x-preview-source': 'synk.im' });
  } catch (e) {
    send(res, 500, 'text/plain; charset=utf-8', Buffer.from(String(e && e.message || e)));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`synk.im 다중 시안 미리보기: http://${HOST}:${PORT}/`);
});
