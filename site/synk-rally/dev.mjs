// 혼자 열어 보는 서버. node dev.mjs 5551 → http://127.0.0.1:5551/
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url)), ROOT = join(HERE, '..');
const TYPE = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.bin': 'application/octet-stream' };

/** 주소를 파일 자리로 바꾼다. 이 폴더와, 말 묶음과 녹음이 있는 이웃 폴더만 연다. */
export function find(url) {
  let path; try { path = decodeURIComponent(new URL(url, 'http://x').pathname); } catch { return null; }
  if (path === '/') return { go: '/synk-rally/' };
  const file = normalize(join(ROOT, path)), open = ['synk-rally', 'synk-games', 'mongle-app', 'synk-level'].some((d) => file === join(ROOT, d) || file.startsWith(join(ROOT, d) + sep));
  return open ? { file: path.endsWith('/') ? join(file, 'index.html') : file } : null;
}

export const serve = (port, host = '127.0.0.1') => createServer((q, r) => {
  const f = find(q.url); if (f?.go) return r.writeHead(302, { location: f.go + (q.url.split('?')[1] ? '?' + q.url.split('?')[1] : '') }).end();
  let s; try { s = f && statSync(f.file); } catch { /* 없는 파일 */ } if (!s?.isFile()) return r.writeHead(404).end('없다');
  const head = { 'content-type': TYPE[extname(f.file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-cache', 'accept-ranges': 'bytes' }, m = /bytes=(\d*)-(\d*)/.exec(q.headers.range ?? '');
  if (m) { const a = m[1] ? +m[1] : s.size - +m[2], b = m[1] && m[2] ? Math.min(+m[2], s.size - 1) : s.size - 1; r.writeHead(206, { ...head, 'content-range': `bytes ${a}-${b}/${s.size}`, 'content-length': b - a + 1 }); return createReadStream(f.file, { start: a, end: b }).pipe(r); }
  r.writeHead(200, { ...head, 'content-length': s.size }); if (q.method === 'HEAD') r.end(); else createReadStream(f.file).pipe(r);
}).listen(port, host);

if (process.argv[1] === fileURLToPath(import.meta.url)) { const port = Number(process.argv[2]) || 5551; serve(port).on('listening', () => console.log(`http://127.0.0.1:${port}/`)); }
