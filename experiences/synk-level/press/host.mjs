// 이 PC에서 화면을 내주는 서버 한 벌. 고치는 서버(dev.mjs)와 공개할 묶음을 열어 보는 서버가 함께 쓴다.
// 글은 공개 서버처럼 줄여 보내고(gzip), 영상은 휴대폰이 토막으로 달라고 하니 파일이든 만들어 낸 것이든 토막으로 내준다. 방문은 세지 않고, synk.im의 다른 쪽은 진짜 쪽으로 보낸다.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm' };

/** find(주소)는 파일 경로나 { type, body }나 { to: 옮겨 갈 주소 }나 null을 돌려준다 */
export function host(find, port) {
  return http.createServer((req, res) => {
    const say = (code, text) => { res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' }); res.end(text); };
    try {
      const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (url.startsWith('/assets/v10/visit-count')) { res.writeHead(200, { 'content-type': TYPES['.js'] }); res.end('export const send = () => false; export default {};'); return; }
      if (/^\/(reserve|korean|privacy|study-abroad|world)\//.test(url)) { res.writeHead(302, { location: `https://synk.im${req.url}` }); res.end(); return; }
      const hit = find(url); if (hit?.to) { res.writeHead(302, { location: hit.to + new URL(req.url, 'http://x').search }); res.end(); return; }
      const body = hit?.body === undefined ? null : Buffer.from(hit.body);
      if (!body && (!hit || hit.includes('..') || !fs.existsSync(hit) || !fs.statSync(hit).isFile())) { say(404, '없는 파일'); return; }
      const kind = TYPES[body ? hit.type : path.extname(hit)] ?? 'application/octet-stream';
      if (/^(text|application\/json|image\/svg)/.test(kind) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) { const small = gzipSync(body ?? fs.readFileSync(hit)); res.writeHead(200, { 'content-type': kind, 'cache-control': 'no-store', 'content-encoding': 'gzip', 'content-length': small.length }); res.end(small); return; }
      const size = body?.length ?? fs.statSync(hit).size, head = { 'content-type': kind, 'cache-control': 'no-store', 'accept-ranges': 'bytes' };
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? ''), from = range ? Number(range[1]) : 0, to = Math.min(range?.[2] ? Number(range[2]) : size - 1, size - 1);
      res.writeHead(range ? 206 : 200, { ...head, ...(range ? { 'content-range': `bytes ${from}-${to}/${size}` } : {}), 'content-length': Math.max(0, to - from + 1) });
      if (body) res.end(body.subarray(from, to + 1)); else if (size) fs.createReadStream(hit, { start: from, end: to }).pipe(res); else res.end();
    } catch (error) { say(500, String(error?.message ?? error)); }
  }).listen(port, '127.0.0.1', () => console.log(`열었다: http://127.0.0.1:${port}/`));
}
