// SYNK PARK 입구 시안을 이 PC에서 바로 여는 정적 서버(2026-12-12).
//   node experiences/synk-park/server.mjs [--port 4310]
// 이 폴더 밖 파일은 내주지 않는다. 127.0.0.1에만 연다.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)));
const at = process.argv.indexOf('--port');
const port = Number(at > -1 ? process.argv[at + 1] : process.env.PORT || 4310);
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg',
  '.bin': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8'
};

http.createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = normalize(join(root, path));
    if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
    if ((await stat(file).catch(() => null))?.isDirectory()) file = join(file, 'index.html');
    // Windows 파일 이름은 대소문자를 가리지 않으므로 /TOOLS/로 돌아 들어오는 길도 막는다
    if (/[\\/](tools|_원본)[\\/]/i.test(file.slice(root.length))) { res.writeHead(404).end(); return; }
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('없는 파일');
  }
}).listen(port, '127.0.0.1', () => console.log(`SYNK PARK 시안: http://127.0.0.1:${port}/`));
