// SYNK Calm 로컬 미리보기 서버
// 실행: node experiences/synk-calm/qa/serve.mjs [포트]
// 저장소 뿌리를 내보내야 브랜드 폰트(../../docs/브랜드_폰트/)가 열린다. 이 PC 안(127.0.0.1)에서만 열린다.
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const APP_PATH = '/experiences/synk-calm/';
const port = Number(process.argv[2]) || 5390;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
};

const server = http.createServer((req, res) => {
  let rel;
  try {
    rel = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
  } catch (_) {
    res.writeHead(400).end();
    return;
  }
  if (rel === '/' || rel === '') {
    res.writeHead(302, { location: APP_PATH }).end();
    return;
  }
  let file = path.resolve(ROOT, `.${rel}`);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  try {
    let st = statSync(file);
    if (st.isDirectory()) {
      if (!rel.endsWith('/')) {
        res.writeHead(301, { location: `${rel}/` }).end();
        return;
      }
      file = path.join(file, 'index.html');
      st = statSync(file);
    }
    if (!st.isFile()) throw new Error('not a file');
    res.writeHead(200, {
      'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-store',
      'content-length': st.size,
    });
    createReadStream(file).pipe(res);
  } catch (_) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('없는 파일입니다.');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`SYNK Calm: http://127.0.0.1:${port}${APP_PATH}`);
});
