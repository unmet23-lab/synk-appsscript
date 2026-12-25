#!/usr/bin/env node
// 이 PC에서 눌러 보는 서버: node experiences/synk-beat/dev.mjs [포트=5541]. 묶지 않고 있는 파일을 그대로 낸다.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const HERE = import.meta.dirname, ROOT = path.resolve(HERE, '../..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav' };
const FONTS = { 'SUIT.woff2': 'experiences/synk-home-v2/public/assets/v13/fonts/SUIT.woff2', 'InterTight.woff2': 'docs/브랜드_폰트/InterTight/InterTight-Variable.woff2' };
const inside = (base, rel) => { const p = path.resolve(base, `.${path.posix.normalize(`/${rel}`)}`); return p.startsWith(base + path.sep) ? p : null; };

export function find(url) {
  if (url === '/') return path.join(HERE, 'index.html');
  if (url.startsWith('/fonts/')) return FONTS[url.slice(7)] ? path.join(ROOT, FONTS[url.slice(7)]) : null;
  if (url === '/synk-home-v2/public/assets/v13/fonts/SUIT.woff2') return path.join(ROOT, FONTS['SUIT.woff2']);      // index.html이 부르는 제자리. 파일로 열어도, 서버로 열어도 같은 서체다
  if (url.startsWith('/synk-games/')) return inside(path.join(ROOT, 'experiences/synk-games'), url.slice(11));
  if (url === '/qa-robot.mjs') return path.join(HERE, 'qa/robot.mjs');
  if (/^\/(build|qa|tests)\//.test(url)) return null;
  return inside(HERE, url);
}
export function serve(port) {
  return http.createServer((req, res) => {
    let file = null; try { file = find(decodeURIComponent(new URL(req.url, 'http://x').pathname)); } catch { /* 이상한 주소 */ }
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('없는 파일'); return; }
    const size = fs.statSync(file).size, head = { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store', 'accept-ranges': 'bytes' }, range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    if (range) { const a = Number(range[1]), b = Math.min(range[2] ? Number(range[2]) : size - 1, size - 1); res.writeHead(206, { ...head, 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1 }); fs.createReadStream(file, { start: a, end: b }).pipe(res); return; }
    res.writeHead(200, { ...head, 'content-length': size }); fs.createReadStream(file).pipe(res);
  }).listen(port, '127.0.0.1', () => console.log(`열었다: http://127.0.0.1:${port}/`));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) serve(Number(process.argv[2] ?? 5541));
