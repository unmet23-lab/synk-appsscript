// AI 매뉴얼 웹북 미리 보기 서버. 지은 쪽(qa/build 또는 dist)을 먼저 내고, 없는 길(/assets/v11/detail.css · 파비콘 · /ai/ 따위)은
// 공개본 git(SYNK_PUBLISH_GIT, 기본 ~/Documents/synk-vendor/synk-policy-publish.git의 origin/main)에서 꺼내 낸다.
//   node experiences/synk-ai-manual/qa/serve.mjs [--dist] [--port 4991]
// 구글 폼 주소로는 아무것도 보내지 않는다(쪽이 직접 부르는 곳이라 이 서버를 거치지 않는다 — 시험은 qa/확인.mjs가 가로챈다).
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.argv.includes('--dist') ? path.join(HERE, '..', 'dist') : path.join(HERE, 'build');
const port = Number((process.argv[process.argv.indexOf('--port') + 1] || '').match(/^\d+$/) ? process.argv[process.argv.indexOf('--port') + 1] : 4991);
const PUBLISH_GIT = process.env.SYNK_PUBLISH_GIT || path.join(os.homedir(), 'Documents/synk-vendor/synk-policy-publish.git');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.zip': 'application/zip', '.txt': 'text/plain; charset=utf-8', '.jpg': 'image/jpeg', '.ico': 'image/x-icon' };
const cache = new Map();
function fromPublish(rel) {
  if (cache.has(rel)) return cache.get(rel);
  const r = spawnSync('git', ['--git-dir', PUBLISH_GIT, 'show', `origin/main:${rel}`], { encoding: 'buffer', maxBuffer: 1 << 27, env: { ...process.env, GIT_NO_LAZY_FETCH: '1', MSYS_NO_PATHCONV: '1' } });
  const out = r.status === 0 ? r.stdout : null;
  cache.set(rel, out);
  return out;
}
http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '');
  if (rel === '' ) { res.writeHead(302, { Location: '/ai/manual/' }); res.end(); return; }
  if (rel.endsWith('/') || rel === 'ai/manual') rel = rel.replace(/\/?$/, '/') + 'index.html';
  if (rel.includes('..')) { res.writeHead(400); res.end(); return; }
  const local = path.join(ROOT, rel);
  let body = fs.existsSync(local) && fs.statSync(local).isFile() ? fs.readFileSync(local) : null;
  if (!body && !rel.startsWith('ai/manual/')) body = fromPublish(rel);
  if (!body) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('없음'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(rel).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(body);
}).listen(port, () => console.log(`AI 매뉴얼 웹북 미리 보기: http://localhost:${port}/ai/manual/  (${path.relative(process.cwd(), ROOT)})`));
