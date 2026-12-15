#!/usr/bin/env node
// 솔리오 오프닝 업그레이드 비교 시안의 로컬 서버(2026-12-15).
// 저장소 루트를 기준으로 시안이 실제로 읽는 네 갈래(폰트, 구 모듈, 12-09 정본 로고, 이 시안 폴더)만 내준다.
// 쓰는 법: node docs/디자인/솔리오_오프닝업그레이드_20261215/serve.cjs [--port 4815]
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const HERE = 'docs/디자인/솔리오_오프닝업그레이드_20261215';
const INDEX = path.join(ROOT, HERE, 'index.html');

/* 내줄 수 있는 갈래. 이 앞머리로 시작하는 경로만 연다 */
const ALLOW = [
  '/desktop/assets/',
  '/desktop/renderer/',
  '/docs/디자인/브랜드로고_정본_20261209/svg/',
  `/${HERE}/`,
];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
};

function portArg(argv) {
  const i = argv.indexOf('--port');
  const raw = i >= 0 ? argv[i + 1] : (argv.find(a => a.startsWith('--port=')) || '').slice(7);
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : 4815;
}

function send(res, code, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}

/* 요청 경로를 저장소 안의 실제 파일로 바꾼다. 허락하지 않은 경로, 상위 탈출, 모르는 확장자는 null */
function resolve(urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath); } catch { return null; }
  if (p === '/' || p === '/index.html') return INDEX;
  if (p.includes('\0') || p.includes('\\')) return null;
  if (p.split('/').some(seg => seg === '..' || seg === '.')) return null;
  if (!ALLOW.some(prefix => p.startsWith(prefix))) return null;
  if (!MIME[path.extname(p).toLowerCase()]) return null;
  const file = path.resolve(ROOT, '.' + p);
  const rel = path.relative(ROOT, file);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return file;
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed');
  const urlPath = (req.url || '/').split('?')[0].split('#')[0];
  const file = resolve(urlPath);
  if (!file) return send(res, 404, 'not found');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'not found');
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()],
      'Content-Length': st.size,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
});

const port = portArg(process.argv.slice(2));
server.listen(port, '127.0.0.1', () => {
  process.stdout.write(`READY http://127.0.0.1:${port}/\n`);
});
