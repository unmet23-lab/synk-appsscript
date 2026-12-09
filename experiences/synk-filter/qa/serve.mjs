// SYNK Filter 로컬 확인 서버
// 실행: node experiences/synk-filter/qa/serve.mjs [포트]
// 앱 폴더 하나만 내보낸다(글꼴도 assets/fonts 안에 있다). 이 PC 안(127.0.0.1)에서만 열린다.
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const APP_ROOT = path.resolve(HERE, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

export function createServer() {
  return http.createServer((req, res) => {
    let rel;
    try {
      rel = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    } catch (_) {
      res.writeHead(400).end();
      return;
    }
    let file = path.resolve(APP_ROOT, `.${rel}`);
    if (file !== APP_ROOT && !file.startsWith(APP_ROOT + path.sep)) {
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
        'content-length': st.size,
        'x-content-type-options': 'nosniff',
      });
      createReadStream(file).pipe(res);
    } catch (_) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('없는 파일입니다.');
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2]) || 5392;
  createServer().listen(port, '127.0.0.1', () => {
    console.log(`SYNK Filter: http://127.0.0.1:${port}/`);
  });
}
