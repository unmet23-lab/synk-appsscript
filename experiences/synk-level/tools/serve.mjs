#!/usr/bin/env node
// 이 PC에서 눌러 보는 서버: node experiences/synk-level/tools/serve.mjs [포트=5521] [--미리] [--짓지않음]
// --미리는 아직 열지 않은 단원까지 .tmp/synk-level-미리에 지어 낸다. 공개할 dist는 건드리지 않는다. 한글을 못 받는 터미널에서는 --draft, --no-build로 적는다.
// dist를 synk.im처럼 /level/에 내고, 홈페이지가 함께 쓰는 글꼴과 로고(/assets/)는 홈페이지 폴더에서 읽는다.
// 방문을 세는 파일은 아무것도 세지 않는 대역이라 여기서 눌러 본 것은 어디에도 남지 않는다.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, DIST } from './build-synk-level.mjs';

const ROOT = path.resolve(import.meta.dirname, '../../..'), ASSETS = path.join(ROOT, 'experiences/synk-home-v2/public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8' };

export function serve({ port = 0, dist = DIST } = {}) {
  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    const say = (code, text, type = 'text/plain; charset=utf-8') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(text); };
    if (pathname === '/' || pathname === '/level') { res.writeHead(302, { location: '/level/' }); res.end(); return; }
    if (pathname.startsWith('/assets/v10/visit-count')) { say(200, 'export const send = () => false; export default {};', TYPES['.js']); return; }
    const [base, rel] = pathname.startsWith('/level/') ? [dist, pathname.slice(7) || 'index.html'] : pathname.startsWith('/assets/') ? [ASSETS, pathname.slice(1)] : [null, ''];
    if (!base) { say(200, `이 PC에서는 여기까지예요. 공개되면 synk.im${pathname} 으로 가요.`); return; }
    const file = path.resolve(base, decodeURIComponent(rel));
    if (!file.startsWith(path.resolve(base) + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { say(404, '없는 파일'); return; }
    const size = fs.statSync(file).size, head = { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store', 'accept-ranges': 'bytes' };
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    if (range) { // 사파리는 소리를 조각으로만 받는다
      const from = Number(range[1]), to = Math.min(range[2] ? Number(range[2]) : size - 1, size - 1);
      if (from > to) { res.writeHead(416, { 'content-range': `bytes */${size}` }); res.end(); return; }
      res.writeHead(206, { ...head, 'content-range': `bytes ${from}-${to}/${size}`, 'content-length': to - from + 1 });
      fs.createReadStream(file, { start: from, end: to }).pipe(res); return;
    }
    res.writeHead(200, { ...head, 'content-length': size });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/level/` })); });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const has = (...names) => names.some((x) => process.argv.includes(x)), draft = has('--미리', '--draft'), dist = draft ? path.join(ROOT, '.tmp/synk-level-미리') : DIST;
  if (!has('--짓지않음', '--no-build')) build(dist, { draft });
  const { url } = await serve({ dist, port: Number(process.argv.slice(2).find((x) => /^\d+$/.test(x)) ?? 5521) });
  console.log(`열었다: ${url}`);
}
