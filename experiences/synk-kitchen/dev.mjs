// 부엌을 혼자 띄운다: node dev.mjs [포트=5561]. 이 PC에서만 열린다.
// 말 묶음의 녹음이 옆 폴더(../mongle-app 들)에 있어 experiences 폴더를 뿌리로 연다. /는 이 게임으로 온다.
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, '..'), NAME = HERE.split(sep).pop();
const TYPE = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.woff2': 'font/woff2', '.bin': 'application/octet-stream' };

export function serve(port = 5561) {
  const server = createServer((req, res) => {
    const bad = (code) => { res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' }); res.end(String(code)); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return bad(405);
    let path; try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return bad(400); }
    if (path === '/') { const q = req.url.indexOf('?'); res.writeHead(302, { location: `/${NAME}/${q < 0 ? '' : req.url.slice(q)}` }); return res.end(); }
    if (path.endsWith('/')) path += 'index.html';
    const file = resolve(join(ROOT, path)); if (!file.startsWith(ROOT + sep)) return bad(403);
    let st; try { st = statSync(file); } catch { return bad(404); } if (!st.isFile()) return bad(404);
    const head = { 'content-type': TYPE[extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-cache', 'accept-ranges': 'bytes', 'last-modified': st.mtime.toUTCString() };
    if (req.headers['if-modified-since'] === head['last-modified']) { res.writeHead(304, head); return res.end(); }
    // 아이폰은 소리를 조각으로 달라고 한다
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (m && (m[1] || m[2])) {
      const a = m[1] ? Number(m[1]) : Math.max(0, st.size - Number(m[2])), b = m[1] && m[2] ? Math.min(Number(m[2]), st.size - 1) : st.size - 1;
      if (a > b) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { ...head, 'content-range': `bytes ${a}-${b}/${st.size}`, 'content-length': b - a + 1 });
      return req.method === 'HEAD' ? res.end() : createReadStream(file, { start: a, end: b }).pipe(res);
    }
    res.writeHead(200, { ...head, 'content-length': st.size }); if (req.method === 'HEAD') return res.end(); createReadStream(file).pipe(res);
  });
  return new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', () => ok(server)); });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2]) || 5561; await serve(port); console.log(`부엌: http://127.0.0.1:${port}/`);
}
