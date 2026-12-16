// synk.im/ai/ 강사진 구역 다시짓기 시안 미리보기 서버 (의존성 없음, 2026-12-16)
// 실행: node docs/디자인/AI강의_강사진_포트폴리오_20261216/serve.mjs  → http://127.0.0.1:5497/ai/#instructors
// /ai/         지금 강의 쪽에서 강사진 구역만 시안(in.html + 카본 문구)으로 갈아 끼운 판. 요청마다 새로 짓는다.
// /current/ai/ 지금 공개된 강의 쪽 그대로(견줌용)
// 그 밖의 경로: 저장소 public → 없으면 synk.im에서 받아 메모리에 보관
import http from 'node:http';
import https from 'node:https';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const PUBLIC = path.join(ROOT, 'experiences', 'synk-home-v2', 'public');
const PORT = Number(process.env.PORT) || 5497;
const HOST = '127.0.0.1';
const ORIGIN = 'https://synk.im';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp4': 'video/mp4', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8'
};

const cache = new Map();
let cacheBytes = 0;
const inside = (base, p) => { const r = path.relative(base, p); return r && !r.startsWith('..') && !path.isAbsolute(r); };

async function tryFile(file) {
  try {
    let s = await stat(file);
    if (s.isDirectory()) { file = path.join(file, 'index.html'); s = await stat(file); }
    if (!s.isFile()) return null;
    return { file, body: await readFile(file) };
  } catch { return null; }
}

function fetchRemote(pathname, search, hops = 0) {
  return new Promise(resolve => {
    const url = new URL(pathname + (search || ''), ORIGIN);
    const req = https.get(url, { headers: { 'user-agent': 'synk-preview/1.0', accept: '*/*' }, timeout: 20000 }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && hops < 3) {
        res.resume();
        const next = new URL(res.headers.location, url);
        if (next.origin !== ORIGIN) return resolve(null);
        return resolve(fetchRemote(next.pathname, next.search, hops + 1));
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'] || 'application/octet-stream', body: Buffer.concat(chunks) }));
      res.on('error', () => resolve(null));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
  });
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// in.html의 {{열쇠}} · {{열쇠.0}} · {{이름표.담당 과목}}을 카본 문구로 채운다. 빈 열쇠가 있으면 화면에 「[열쇠]」로 드러낸다.
function fill(tpl, copy) {
  return tpl.replace(/\{\{([^}]+)\}\}/g, (_, key) => {
    const v = key.split('.').reduce((o, k) => (o == null ? o : o[k]), copy);
    return v == null || v === '' ? `[${esc(key)}]` : esc(v);
  });
}

// ?사진=실사 이면 양유호 그림 자리에 강사 프로필 정본 실사(어깨 길이, 12-14)를 넣어 견준다.
// 정본 사진은 공개 저장소 밖(ego/profile-v2)에 있어 이 서버가 그 자리에서만 읽어 보낸다.
// 줄인 판(720px)은 git이 보지 않는 .tmp에 두고, 없으면 원본을 그대로 보낸다.
const REAL_YUHO = 'C:/Users/q1212/ego/profile-v2/img/hair/v2_T.jpg';
const REAL_YUHO_SMALL = path.join(ROOT, '.tmp', '강사진시안', 'yuho-720.jpg');
function realPhoto(html) {
  return html
    .replace(/<img src="\/assets\/v11\/d\/t-yuho\.webp" alt="([^"]*)" width="560" height="560"/g,
      (_, alt) => `<img src="/draft-photo/yuho.jpg" alt="${alt.replace('그림', '사진')}" width="720" height="960"`);
}

async function draftPage() {
  const live = await readFile(path.join(PUBLIC, 'ai', 'index.html'), 'utf8');
  const tpl = await readFile(path.join(HERE, 'in.html'), 'utf8');
  const copy = JSON.parse(await readFile(path.join(HERE, '카본_문구.json'), 'utf8'));
  const start = live.indexOf('<section class="band wh" id="instructors"');
  const end = live.indexOf('</section>', start);
  if (start < 0 || end < 0) throw new Error('지금 강의 쪽에서 강사진 구역을 찾지 못했습니다');
  const stamp = Date.now();
  const head = live.slice(0, start)
    .replace('<link rel="stylesheet" href="/assets/v13/first.css">', `$&\n<link rel="stylesheet" href="/draft/in.css?v=${stamp}">`);
  const tail = live.slice(end + '</section>'.length)
    .replace('</body>', `<script src="/draft/in.js?v=${stamp}"></script>\n</body>`);
  return head + fill(tpl, copy) + tail;
}

function send(res, status, type, body, extra = {}) {
  res.writeHead(status, { 'content-type': type, 'content-length': body.length, 'cache-control': 'no-store', ...extra });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, `http://${HOST}`);
    let p;
    try { p = decodeURIComponent(u.pathname); } catch { return send(res, 400, 'text/plain', Buffer.from('bad path')); }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'text/plain', Buffer.from('GET only'));

    if (p === '/' || p === '/ai') { res.writeHead(302, { location: '/ai/#instructors' }); return res.end(); }
    if (p === '/current/ai') { res.writeHead(301, { location: '/current/ai/' }); return res.end(); }
    if (p === '/ai/' || p === '/ai/index.html') {
      let html = await draftPage();
      if (u.searchParams.get('사진') === '실사') html = realPhoto(html);
      return send(res, 200, TYPES['.html'], Buffer.from(html));
    }
    if (p === '/draft-photo/yuho.jpg') {
      const f = await tryFile(REAL_YUHO_SMALL) || await tryFile(REAL_YUHO);
      if (f) return send(res, 200, TYPES['.jpg'], f.body);
      return send(res, 404, 'text/plain; charset=utf-8', Buffer.from('정본 사진 없음'));
    }
    if (p === '/current/ai/') {
      const f = await tryFile(path.join(PUBLIC, 'ai', 'index.html'));
      return send(res, 200, TYPES['.html'], f.body);
    }
    if (p.startsWith('/draft/')) {
      const own = path.join(HERE, p.slice('/draft/'.length));
      if (inside(HERE, own) && /\.(css|js|webp|png|jpg|mp4)$/i.test(own)) {
        const f = await tryFile(own);
        if (f) return send(res, 200, TYPES[path.extname(f.file).toLowerCase()] || 'application/octet-stream', f.body);
      }
      return send(res, 404, 'text/plain; charset=utf-8', Buffer.from('없음'));
    }

    const local = path.join(PUBLIC, p);
    if (inside(PUBLIC, local)) {
      const f = await tryFile(local);
      if (f) return send(res, 200, TYPES[path.extname(f.file).toLowerCase()] || 'application/octet-stream', f.body);
    }

    const key = p + u.search;
    let hit = cache.get(key);
    if (!hit) {
      const r = await fetchRemote(u.pathname, u.search);
      if (!r) return send(res, 502, 'text/plain; charset=utf-8', Buffer.from('원격 자산을 받지 못했습니다: ' + p));
      hit = r;
      if (r.status === 200 && cacheBytes + r.body.length < 300 * 1024 * 1024) { cache.set(key, r); cacheBytes += r.body.length; }
    }
    return send(res, hit.status, hit.type, hit.body, { 'x-preview-source': 'synk.im' });
  } catch (e) {
    send(res, 500, 'text/plain; charset=utf-8', Buffer.from(String(e && e.message || e)));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`강사진 시안 미리보기: http://${HOST}:${PORT}/ai/#instructors  (지금 판: /current/ai/)`);
});
