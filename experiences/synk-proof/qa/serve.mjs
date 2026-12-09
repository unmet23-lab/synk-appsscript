// SYNK Proof 로컬 정적 확인 서버
// 실행: node experiences/synk-proof/qa/serve.mjs [포트]
// 앱 폴더(experiences/synk-proof/)만 내보낸다. 글꼴도 앱 폴더 안 사본을 쓰므로 저장소 뿌리를 열 필요가 없다. 이 PC 안(127.0.0.1)에서만 열린다.
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const APP_PATH = '/experiences/synk-proof/';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

export function createServer() {
  return http.createServer((req, res) => {
    let rel;
    try {
      rel = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (rel === '/' || rel === '' || rel === APP_PATH.slice(0, -1)) {
      res.writeHead(302, { location: APP_PATH }).end();
      return;
    }
    if (!rel.startsWith(APP_PATH)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('없는 파일입니다.');
      return;
    }
    let file = path.resolve(ROOT, `.${rel.slice(APP_PATH.length - 1)}`);
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      let st = statSync(file);
      if (st.isDirectory()) {
        file = path.join(file, 'index.html');
        st = statSync(file);
      }
      if (!st.isFile()) throw new Error('not a file');
      res.writeHead(200, {
        'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
        'content-length': st.size,
      });
      createReadStream(file).pipe(res);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('없는 파일입니다.');
    }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.argv[2]) || 5391;
  createServer().listen(port, '127.0.0.1', () => {
    console.log(`SYNK Proof: http://127.0.0.1:${port}${APP_PATH}`);
  });
}
