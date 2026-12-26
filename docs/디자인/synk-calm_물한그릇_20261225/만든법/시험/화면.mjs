// 시안을 이 PC의 크롬에 휴대폰 크기로 여는 곳. 빛끝과 소리끊김 시험이 함께 쓴다
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../시안');
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
let chromium;
try { ({ chromium } = createRequire('C:/Users/q1212/Documents/SYNK-appsscript/package.json')('playwright')); } catch { /* 다른 컴퓨터에서는 건너뛴다 */ }
export const only = { skip: !chromium && '크롬으로 여는 도구가 없다', timeout: 110000 };

/** 시안을 휴대폰 크기로 열어 look에 쪽을 넘긴다. 크롬이 안 떠도 서버는 꼭 닫는다 */
export async function phone(look, extra = {}, ask = '') {
  const server = http.createServer((q, r) => {
    const f = path.join(HERE, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    if (!f.startsWith(HERE) || !fs.existsSync(f)) { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  });
  let browser;
  try {
    await new Promise((k) => server.listen(0, '127.0.0.1', k));
    browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, ...extra })).newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/${ask}`);
    await page.waitForFunction(() => window.__열림 || window.__탈, null, { timeout: 40000 });
    return await look(page);
  } finally {
    try { await browser?.close(); } finally { server.close(); server.closeAllConnections(); }
  }
}
