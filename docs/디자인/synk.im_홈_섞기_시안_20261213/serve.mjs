// synk.im 홈 첫 화면 섞기 시안 미리보기 서버 (의존성 없음, 2026-12-13)
// 실행: node docs/디자인/synk.im_홈_섞기_시안_20261213/serve.mjs  → http://127.0.0.1:5396/
//   /        비교 보기(시안 / 지금 홈 / 앞 판 홈, PC와 휴대폰)
//   /mix/    섞은 시안(build-mix.mjs가 지금 홈에서 만든 mix.html)
//   /now/    지금 홈(저장소 public/index.html)
//   /v12/    12-08까지 공개했던 앞 판 홈(공개 저장소의 그때 커밋을 git으로 바로 읽는다)
// 방문 측정과 상담 위젯 스크립트는 빈 파일로 돌려 미리보기가 숫자를 남기지 않게 한다.
// synk.im에서 아무것도 받아 오지 않는다(공개 전 새 ?v= 주소를 부르면 CDN이 옛 내용을 묶는다).
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const PUBLIC = path.join(ROOT, 'experiences', 'synk-home-v2', 'public');
const PUBLISH_GIT = process.env.SYNK_PUBLISH_GIT || path.resolve(ROOT, '..', 'synk-vendor', 'synk-policy-publish.git');
const V12_COMMIT = 'f4e9db2de5145d67887ff075cd6c348d1830d50d'; // 12-08 19:23, 두 줄기 홈(9dc3eca8) 바로 앞
const PORT = Number(process.env.PORT) || 5396;
const HOST = '127.0.0.1';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp4': 'video/mp4', '.webm': 'video/webm', '.txt': 'text/plain; charset=utf-8'
};
const TEXT = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt']);
const QUIET = /(?:visit-count|social-conversion|concierge-widget)\.js$/;

const inside = (base, p) => { const r = path.relative(base, p); return r && !r.startsWith('..') && !path.isAbsolute(r); };
const typeOf = (f) => TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream';

async function tryFile(file) {
  try {
    let s = await stat(file);
    if (s.isDirectory()) { file = path.join(file, 'index.html'); s = await stat(file); }
    if (!s.isFile()) return null;
    return { file, body: await readFile(file) };
  } catch { return null; }
}

// 앞 판: 공개 저장소의 그때 커밋에서 파일을 읽는다
const oldCache = new Map();
function gitShow(rel) {
  if (oldCache.has(rel)) return Promise.resolve(oldCache.get(rel));
  return new Promise((resolve) => {
    execFile('git', ['--git-dir', PUBLISH_GIT, 'show', `${V12_COMMIT}:${rel}`], { encoding: 'buffer', maxBuffer: 64 << 20 }, (err, out) => {
      const v = err ? null : out;
      if (v) oldCache.set(rel, v);
      resolve(v);
    });
  });
}
// 앞 판이 부르는 /assets/… 를 /v12/assets/… 로 돌린다(지금 저장소에는 v10, v12 자산이 없다)
const toV12 = (buf) => Buffer.from(buf.toString('utf8').replace(/(["'(=])\/(assets|desktop)\//g, '$1/v12/$2/'));

function send(res, status, type, body, extra = {}) {
  res.writeHead(status, { 'content-type': type, 'content-length': body.length, 'cache-control': 'no-store', ...extra });
  res.end(body);
}

const ROUTES = { '/now/': path.join(PUBLIC, 'index.html'), '/mix/': path.join(HERE, 'mix.html'), '/mix1/': path.join(HERE, 'mix-v1.html') };

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, `http://${HOST}`);
    let p;
    try { p = decodeURIComponent(u.pathname); } catch { return send(res, 400, 'text/plain', Buffer.from('bad path')); }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'text/plain', Buffer.from('GET only'));
    if (QUIET.test(p)) return send(res, 200, TYPES['.js'], Buffer.from('/* 미리보기에서는 쉰다 */'));
    if (['/now', '/mix', '/mix1', '/v12'].includes(p)) { res.writeHead(301, { location: p + '/' }); return res.end(); }

    if (ROUTES[p]) {
      const f = await tryFile(ROUTES[p]);
      return f ? send(res, 200, TYPES['.html'], f.body) : send(res, 404, 'text/plain; charset=utf-8', Buffer.from('mix.html이 없습니다. build-mix.mjs를 먼저 돌리세요.'));
    }

    if (p === '/v12/' || p.startsWith('/v12/')) {
      let rel = p.slice('/v12/'.length) || 'index.html';
      if (rel.endsWith('/')) rel += 'index.html';
      if (rel.split('/').includes('..')) return send(res, 400, 'text/plain', Buffer.from('bad path'));
      if (QUIET.test(rel)) return send(res, 200, TYPES['.js'], Buffer.from('/* 미리보기에서는 쉰다 */'));
      const body = await gitShow(rel);
      if (!body) return send(res, 404, 'text/plain; charset=utf-8', Buffer.from('앞 판에 없는 파일: ' + rel));
      const ext = path.extname(rel).toLowerCase();
      return send(res, 200, typeOf(rel), TEXT.has(ext) ? toV12(body) : body);
    }

    // 비교 보기와 시안 파일(서버와 빌드 코드는 빼고)
    if (p === '/') p = '/index.html';
    const own = path.join(HERE, p);
    if (inside(HERE, own) && !/\.(mjs)$/.test(own)) {
      const f = await tryFile(own);
      if (f) return send(res, 200, typeOf(f.file), f.body);
    }

    // 지금 홈과 시안이 쓰는 자산: 저장소 public
    const local = path.join(PUBLIC, p);
    if (inside(PUBLIC, local)) {
      const f = await tryFile(local);
      if (f) return send(res, 200, typeOf(f.file), f.body);
    }
    return send(res, 404, 'text/plain; charset=utf-8', Buffer.from('없음: ' + p));
  } catch (e) {
    send(res, 500, 'text/plain; charset=utf-8', Buffer.from(String((e && e.message) || e)));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`synk.im 홈 섞기 시안 미리보기: http://${HOST}:${PORT}/`);
});
