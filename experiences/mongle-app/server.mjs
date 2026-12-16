// 미리 서울을 이 컴퓨터에서 여는 작은 서버 (2026-12-10)
//   node experiences/mongle-app/server.mjs [--port 5413] [--atlas <엔진을 지은 폴더>]
// 엔진 폴더는 node packages/atlas/tools/build.mjs --out <빈 폴더>로 짓는다. 주지 않으면 엔진 없이 열리고, 수업은 그대로 된다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const PORT = Number(arg('--port', process.env.PORT || 5413));
const ATLAS = arg('--atlas', null);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2' };

// 첫 화면은 사이트의 공개 방문 셈 자산(/assets/v10/visit-count.js)을 표준 태그로 부른다. 그 파일은 synk.im에만 있고 synk.im 밖에서는 어차피
// 세지 않으니, 이 서버는 같은 자리에 아무것도 세지 않는 대역을 낸다. 걷기 시험이 없는 파일 요청을 오류로 잡지 않게 한다
const VISIT_STANDIN = "export const counting = () => false;\nexport const pageOf = () => '';\nexport const FORM = {};\n";

http.createServer((req, res) => {
  let name;
  try { name = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (name === '/assets/v10/visit-count.js') { res.writeHead(200, { 'content-type': TYPES['.js'], 'cache-control': 'no-store' }); res.end(VISIT_STANDIN); return; }
  const [root, rest] = name.startsWith('/atlas/') ? [ATLAS && path.resolve(ATLAS), name.slice(7)] : [HERE, name === '/' ? 'index.html' : name.slice(1)];
  const file = root && path.resolve(root, rest);
  if (!file || !file.startsWith(root + path.sep) || !TYPES[path.extname(file)] || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)], 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}/`));
