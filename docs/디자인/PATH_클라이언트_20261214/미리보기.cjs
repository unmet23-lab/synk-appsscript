// PATH 클라이언트 시안 미리 보기 서버: 저장소 뿌리를 내준다(시안이 지금 앱의 자료 모듈을 그대로 불러 쓴다).
// node docs/디자인/PATH_클라이언트_20261214/미리보기.cjs [포트]  →  http://127.0.0.1:5411/docs/디자인/PATH_클라이언트_20261214/앱.html
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '../../..') + path.sep, port = +process.argv[2] || 5411;
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.txt': 'text/plain; charset=utf-8' };
http.createServer((req, res) => {
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  let t = path.resolve(root, '.' + p + (p.endsWith('/') ? 'index.html' : ''));
  if (!t.startsWith(root)) { res.writeHead(403).end(); return; }
  fs.stat(t, (e, st) => {
    if (!e && st.isDirectory()) t = path.join(t, 'index.html');
    fs.readFile(t, (err, data) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': mime[path.extname(t).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(data);
    });
  });
}).listen(port, '127.0.0.1', () => console.log(`PATH 시안 미리 보기: http://127.0.0.1:${port}/docs/디자인/PATH_클라이언트_20261214/앱.html`));
