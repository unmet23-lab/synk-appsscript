// 경주의 사본(SITE)을 내주는 서버. html 머리에 eye.js를 끼우고, 쪽이 적어 보낸 모습을 onState에 건넨다
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const EYE = fs.readFileSync(new URL('./eye.js', import.meta.url), 'utf8');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg' };

export function serve({ site, port, onState = () => {} }) {
  const root = path.resolve(site), missing = new Set(), server = http.createServer((q, s) => {
    const url = new URL(q.url, 'http://x'), at = decodeURIComponent(url.pathname);
    if (at === '/state') { let b = ''; q.on('data', (d) => { b += d; }).on('end', () => { try { onState(JSON.parse(b)); } catch (e) { console.log('못 읽은 글', String(e).slice(0, 120)); } s.writeHead(204).end(); }); return; }
    if (at === '/') return s.writeHead(302, { location: `/synk-rally/${url.search}` }).end();
    const f = path.join(root, at.endsWith('/') ? `${at}index.html` : at); let b; try { if (!f.startsWith(root + path.sep)) throw new Error('밖'); b = fs.readFileSync(f); } catch { if (!/favicon|apple-touch/.test(at)) missing.add(at); return s.writeHead(404).end(); }
    if (f.endsWith('.html')) b = Buffer.from(String(b).replace(/<head[^>]*>/, (m) => `${m}<script>${EYE}</script>`));
    s.writeHead(200, { 'content-type': MIME[path.extname(f)] ?? 'application/octet-stream', 'content-length': b.length, 'cache-control': 'no-store' }).end(b);
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok({ missing, close: () => server.close() })));
}
