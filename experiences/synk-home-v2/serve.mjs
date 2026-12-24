// synk.im SYNK 2.0 로컬 미리보기 서버. node experiences/synk-home-v2/serve.mjs → http://127.0.0.1:5379/
// 1) /diagnosis/, /en/diagnosis/, /studio/fit/, /en/studio/fit/, /shift/ai-one-task/, /calm/ 은 저장소의 experiences/ 원본을 그대로 서빙한다.
// 2) 그 밖의 주소는 public/(synk.im 뿌리에 올라갈 판)을 먼저 찾는다.
// 3) public/에 없는 주소(/assets/v10/, /assets/v11/, /assets/v12/, /assets/yuhak-v1/, /assets/founder-v1/, /desktop/releases/,
//    /ai/files/, /social-conversion.js, /world/ 같은 기존 라이브 쪽)는 https://synk.im 에서 받아 그대로 넘긴다.
// 4) /path/app/home-feed.json(유학 안내 홈이 읽는 과정 자료)은 앱 공개 묶음과 같은 함수로 저장소 자료에서 지어 준다.
//    라이브의 앱 묶음에 아직 없거나 옛 판일 때도 홈을 지금 작업본 자료로 볼 수 있다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
export const PUBLIC = path.join(HERE, 'public');
export const LIVE = 'https://synk.im';
// 앞에서부터 맞는 첫 묶음을 쓴다
export const MOUNTS = [
  ['/diagnosis/', path.join(REPO, 'experiences/boss-diagnosis')],
  ['/en/diagnosis/', path.join(REPO, 'experiences/boss-diagnosis-en')],
  ['/studio/fit/', path.join(REPO, 'experiences/studio-fit')],
  ['/en/studio/fit/', path.join(REPO, 'experiences/studio-fit-en')],
  ['/shift/ai-one-task/', path.join(REPO, 'experiences/ai-one-task')],
  ['/calm/', path.join(REPO, 'experiences/synk-calm')],
];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.cjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif',
  '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.webmanifest': 'application/manifest+json',
};

// 요청 경로를 뿌리 폴더 안의 실제 파일로 바꾼다. 뿌리 밖이면 null
function inside(root, rel) {
  const target = path.resolve(root, '.' + path.posix.normalize('/' + rel));
  return target === root || target.startsWith(root + path.sep) ? target : null;
}

/** 로컬 파일을 찾는다. { file } | { redirect } | null */
export function localFile(pathname) {
  let root = PUBLIC, rel = pathname;
  for (const [prefix, dir] of MOUNTS) {
    if (pathname === prefix.slice(0, -1)) return { redirect: prefix };
    if (pathname.startsWith(prefix)) { root = dir; rel = pathname.slice(prefix.length - 1); break; }
  }
  let file = inside(root, rel);
  if (!file) return null;
  try {
    let st = fs.statSync(file);
    if (st.isDirectory()) {
      if (!pathname.endsWith('/')) return fs.existsSync(path.join(file, 'index.html')) ? { redirect: pathname + '/' } : null;
      file = path.join(file, 'index.html');
      st = fs.statSync(file);
    }
    if (!st.isFile()) return null;
    // 심볼릭 링크로 뿌리 밖을 가리키는 것도 막는다
    const real = fs.realpathSync(file), realRoot = fs.realpathSync(root);
    if (!real.startsWith(realRoot + path.sep)) return null;
    return { file, size: st.size, mounted: root !== PUBLIC };
  } catch {
    return null;
  }
}

export const HOME_FEED = '/path/app/home-feed.json';
/** 앱 공개 묶음(tools/prepare-path-app-public.mjs)이 싣는 것과 같은 홈 자료 한 장 */
export async function homeFeedJson() {
  const [{ homeFeed }, { PROGRAMS, programsFor }] = await Promise.all([
    import(pathToFileURL(path.join(REPO, 'experiences/path-app/home-feed.mjs')).href),
    import(pathToFileURL(path.join(REPO, 'experiences/path-app/study-data.mjs')).href),
  ]);
  return JSON.stringify(homeFeed(programsFor(PROGRAMS, true))) + '\n';
}

async function proxy(req, res, url) {
  const headers = {};
  for (const h of ['accept', 'accept-language', 'range', 'if-none-match', 'if-modified-since']) if (req.headers[h]) headers[h] = req.headers[h];
  let upstream;
  try {
    upstream = await fetch(LIVE + url.pathname + url.search, { method: req.method, headers, redirect: 'manual', signal: AbortSignal.timeout(20000) });
  } catch (e) {
    res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end('라이브 synk.im에 닿지 못했습니다: ' + e.message);
  }
  const out = { 'Cache-Control': 'no-store', 'X-Synk-Preview': 'proxied' };
  for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']) {
    const v = upstream.headers.get(h);
    if (v) out[h] = v;
  }
  const loc = upstream.headers.get('location');
  if (loc) out.location = loc.replace(/^https:\/\/synk\.im(?=\/|$)/, '') || '/';
  if (upstream.headers.get('content-encoding')) delete out['content-length'];
  res.writeHead(upstream.status, out);
  if (req.method === 'HEAD' || !upstream.body) return res.end();
  const reader = upstream.body.getReader();
  try {
    for (;;) { const { done, value } = await reader.read(); if (done) break; res.write(value); }
  } catch { /* 끊긴 응답은 그대로 닫는다 */ }
  res.end();
}

export function createServer() {
  return http.createServer(async (req, res) => {
    const send = (code, body) => { res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(body); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'Method Not Allowed');
    let url;
    try { url = new URL(req.url, 'http://local'); decodeURIComponent(url.pathname); } catch { return send(400, 'Bad Request'); }
    const pathname = decodeURIComponent(url.pathname);
    if (pathname.includes('\0')) return send(400, 'Bad Request');
    if (pathname === HOME_FEED) {
      let body;
      try { body = Buffer.from(await homeFeedJson()); } catch (e) { return send(500, '홈 자료를 짓지 못했습니다: ' + e.message); }
      res.writeHead(200, { 'Content-Type': MIME['.json'], 'Content-Length': body.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      return res.end(req.method === 'HEAD' ? undefined : body);
    }
    const hit = localFile(pathname);
    if (hit && hit.redirect) { res.writeHead(301, { Location: hit.redirect + url.search, 'Cache-Control': 'no-store' }); return res.end(); }
    if (hit) {
      const type = MIME[path.extname(hit.file).toLowerCase()] || 'application/octet-stream';
      const head = { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes' };
      // 실제 사이트처럼 파일의 중간부터도 준다. 이것이 없으면 크롬이 영상의 시각을 옮기지 못하고 늘 0초로 되돌린다
      const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      if (r && (r[1] || r[2]) && !(r[1] && r[2] && Number(r[2]) < Number(r[1]))) {
        const from = r[1] ? Number(r[1]) : Math.max(0, hit.size - Number(r[2])), to = r[1] && r[2] ? Math.min(Number(r[2]), hit.size - 1) : hit.size - 1;
        if (from > to) { res.writeHead(416, { ...head, 'Content-Range': `bytes */${hit.size}` }); return res.end(); }
        res.writeHead(206, { ...head, 'Content-Range': `bytes ${from}-${to}/${hit.size}`, 'Content-Length': to - from + 1 });
        if (req.method === 'HEAD') return res.end();
        return fs.createReadStream(hit.file, { start: from, end: to }).pipe(res);
      }
      res.writeHead(200, { ...head, 'Content-Length': hit.size });
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(hit.file).pipe(res);
    }
    return proxy(req, res, url);
  });
}

export function start(port = Number(process.env.PORT || 5379), host = '127.0.0.1') {
  return new Promise((ok, fail) => {
    const server = createServer();
    server.once('error', fail);
    server.listen(port, host, () => ok(server));
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const server = await start();
  const { port } = server.address();
  console.log(`SYNK 2.0 synk.im 미리보기: http://127.0.0.1:${port}/  (영어 /en/)`);
  console.log('public/에 없는 주소는 https://synk.im 에서 받아 보여 줍니다.');
}
