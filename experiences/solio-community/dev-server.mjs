// 오프라인 QA용 개발 서버. 흉내 서버(mock)로 모든 화면 상태를 재현한다.
//   node experiences/solio-community/dev-server.mjs [--port 4317]
//   http://127.0.0.1:4317/solio/community/?mockUser=me&mockFail=read
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { bundleApp, SUIT_FONT } from './build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = '/solio/community/';
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', woff2: 'font/woff2' };

export function startDevServer({ port = 4317, host = '127.0.0.1' } = {}) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local');
    const send = (status, type, body) => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
    try {
      if (url.pathname === '/' || url.pathname === '/solio/community') { res.writeHead(302, { Location: BASE + url.search }); res.end(); return; }
      if (url.pathname === BASE || url.pathname === BASE + 'index.html') {
        const html = (await readFile(path.join(here, 'public/index.html'), 'utf8'))
          .replace('<!-- COMMUNITY_HOST_CONFIG -->', '<meta name="community-mode" content="mock">');
        return send(200, TYPES.html, html);
      }
      if (url.pathname === BASE + 'app.js') return send(200, TYPES.js, await bundleApp({ minify: false }));
      if (url.pathname === BASE + 'community.css') return send(200, TYPES.css, await readFile(path.join(here, 'public/community.css')));
      if (url.pathname === BASE + 'assets/fonts/SUIT-Variable.woff2') return send(200, TYPES.woff2, await readFile(SUIT_FONT));
      send(404, 'text/plain; charset=utf-8', 'not found');
    } catch (error) {
      send(500, 'text/plain; charset=utf-8', String(error?.message || error));
    }
  });
  return new Promise(resolve => server.listen(port, host, () => resolve(server)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { port: { type: 'string' } } });
  const server = await startDevServer({ port: Number(values.port) || 4317 });
  const { port } = server.address();
  console.log(`솔리오 커뮤니티 개발 화면: http://127.0.0.1:${port}${BASE}`);
  console.log('예: ?mockUser=me  ?mockEmpty=1  ?mockFail=read  ?mockFail=post:SANCTIONED:always  ?mockDelay=800');
}
