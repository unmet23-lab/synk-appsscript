// 첫 손님 길 시안을 이 컴퓨터에서 본다: node serve.mjs (PORT로 바꿀 수 있다)
//   /            껍데기(칸 안에서 열리면 새 홈)      /now/…   지금 공개된 판(비교용)
//   그림, 서체, 영상은 원본 자리에서 그대로 읽고, 방문 집계와 상담 창 코드는 빈 파일로 답한다. 화면에서 밖으로 보내는 요청은 막는다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../..');
const MADE = path.join(HERE, '..', '_지음');
const NEW = path.join(MADE, '새');
const BOOK = path.join(MADE, '책/ai/book');
const SITE = path.join(REPO, 'experiences/synk-home-v2/public');
const SUB = path.join(MADE, '바탕'); // 지을 때 떠 둔 세 페이지 시안
const PORT = Number(process.env.PORT || 5481);
const TYPE = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webm': 'video/webm' };
const QUIET = new Set(['/assets/v10/visit-count.js', '/social-conversion.js', '/assets/v12/concierge-widget.js', '/shift/solio/daily.js', '/desktop/releases/client.js']);
const CSP = "connect-src 'self'; form-action 'self'";

const inside = (text) => text
  .replace(/href="solio\.html/g, 'href="/shift/solio/').replace(/href="shift\.html/g, 'href="/shift/').replace(/href="ent\.html/g, 'href="/entertainment/')
  .replace(/href="https:\/\/synk\.im\//g, 'href="/');

/** 주소 하나가 어느 폴더의 어느 파일인지. [바탕 폴더, 그 안의 자리] */
function where(p, frame) {
  if (p.startsWith('/now/')) { const q = p.slice(4); return q.startsWith('/ai/book/') ? [BOOK, q.slice(9)] : [SITE, q]; }
  if (p === '/' || p === '/index.html') return frame ? [NEW, 'index.html'] : [HERE, 'index.html'];
  if (p === '/home/') return [NEW, 'index.html'];
  if (p.startsWith('/_/')) return [path.join(HERE, '겉'), p.slice(3)];
  if (p.startsWith('/app/')) return [path.join(HERE, '앱'), p.slice(5)];
  if (p === '/ai/book/') return [NEW, 'ai/book/index.html'];
  if (p.startsWith('/ai/book/')) return [BOOK, p.slice(9)];
  if (p === '/shift/solio/') return [NEW, 'shift/solio/index.html'];
  if (p === '/shift/') return [SUB, 'shift.html'];
  if (p === '/entertainment/') return [SUB, 'ent.html'];
  const own = /^\/(?:shift\/solio|shift|entertainment)\/((?:img|fonts|media)\/.+|base\.(?:css|js))$/.exec(p);
  if (own && fs.existsSync(path.join(SUB, own[1]))) return [SUB, own[1]];
  return [SITE, p];
}

http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); url.p = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end(); return; }
  const p = url.p, dest = req.headers['sec-fetch-dest'] || '';
  if (QUIET.has(p)) { res.writeHead(200, { 'content-type': TYPE['.js'] }).end('/* 시안에서는 부르지 않는다 */'); return; }
  // 지금 판을 보다가 누른 링크는 지금 판 안에서 이어진다
  if (/^(iframe|document)$/.test(dest) && !p.startsWith('/now/')) {
    let from = ''; try { from = new URL(req.headers.referer || '').pathname; } catch { /* 없으면 그대로 */ }
    if (from.startsWith('/now/')) { res.writeHead(302, { location: `/now${url.pathname}${url.search}` }).end(); return; }
  }
  const [base, rel] = where(p, dest === 'iframe');
  let file = path.normalize(path.join(base, rel || 'index.html'));
  if (file !== path.normalize(base) && !file.startsWith(path.normalize(base) + path.sep)) { res.writeHead(403).end(); return; }
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) { file = path.join(file, 'index.html'); st = fs.existsSync(file) ? fs.statSync(file) : null; }
    if (err || !st) {
      // 이 시안에 없는 쪽은 공개된 곳을 연다
      if (/^(iframe|document)$/.test(dest)) { res.writeHead(302, { location: `https://synk.im${url.pathname.replace(/^\/now/, '')}${url.search}` }).end(); return; }
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('없는 주소입니다'); return;
    }
    const ext = path.extname(file).toLowerCase();
    const head = { 'content-type': TYPE[ext] || 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'no-cache' };
    if (ext === '.html') {
      let text = fs.readFileSync(file, 'utf8');
      if (base === SUB) text = inside(text);
      const body = Buffer.from(text);
      res.writeHead(200, { ...head, 'content-security-policy': CSP, 'content-length': body.length });
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {
      const start = m[1] ? Number(m[1]) : Math.max(0, st.size - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), st.size - 1) : st.size - 1;
      if (start > end || start >= st.size) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }).end(); return; }
      res.writeHead(206, { ...head, 'content-range': `bytes ${start}-${end}/${st.size}`, 'content-length': end - start + 1 });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
      return;
    }
    res.writeHead(200, { ...head, 'content-length': st.size });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}/`));
