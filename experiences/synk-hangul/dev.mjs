#!/usr/bin/env node
// 이 PC에서 눌러 보는 서버: node experiences/synk-hangul/dev.mjs [포트=5571]. 고칠 때마다 새로 묶는다.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { buildSync } from 'esbuild';

const HERE = import.meta.dirname;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.avif': 'image/avif', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.bin': 'application/octet-stream' };
/** 놀이 셋과 말 묶음은 저마다의 폴더에 통째로 있다. 골목에서는 /games/ 아래에 놓인 것처럼 부른다 */
const GAME = /^\/games\/(synk-(?:kitchen|rally|beat|games))(\/.+)$/;
const bundle = () => buildSync({ entryPoints: [path.join(HERE, 'app/main.mjs')], bundle: true, minify: true, write: false, format: 'esm', target: ['es2022', 'safari16'], charset: 'utf8', loader: { '.json': 'json' } }).outputFiles[0].text;
function find(url) {
  if (url === '/') return path.join(HERE, 'index.html');
  if (url === '/app.js') return { type: '.js', body: bundle() };
  for (const dir of ['art', 'sound', 'fonts']) if (url.startsWith(`/${dir}/`)) { const p = path.join(HERE, url); return p.startsWith(path.join(HERE, dir) + path.sep) ? p : null; }      // 이 셋 밖으로는 나가지 않는다
  const game = GAME.exec(url); if (game) { const home = path.join(HERE, '..', game[1]), p = path.join(home, game[2]); return p.startsWith(home + path.sep) ? p : null; }
  return null;
}
const port = Number(process.argv[2] ?? 5571);
http.createServer((req, res) => {
  try {
    const hit = find(decodeURIComponent(new URL(req.url, 'http://x').pathname)), text = hit?.body ?? (/\.(?:html|json|m?js|css)$/.test(hit ?? '') && fs.existsSync(hit) ? fs.readFileSync(hit) : undefined);      // 글은 진짜 서버처럼 줄여 보낸다
    if (text !== undefined) { const zip = /\bgzip\b/.test(req.headers['accept-encoding'] ?? ''); res.writeHead(200, { 'content-type': TYPES[hit.type ?? path.extname(hit)], 'cache-control': 'no-store', ...(zip ? { 'content-encoding': 'gzip' } : {}) }); res.end(zip ? gzipSync(text) : text); return; }
    if (!hit || !fs.existsSync(hit) || !fs.statSync(hit).isFile()) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('없는 파일'); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(hit)] ?? 'application/octet-stream', 'cache-control': 'no-cache', 'content-length': fs.statSync(hit).size });
    fs.createReadStream(hit).pipe(res);
  } catch (e) { console.error(e); res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }); res.end(String(e?.message ?? e)); }
}).listen(port, '127.0.0.1', () => console.log(`열었다: http://127.0.0.1:${port}/`));
