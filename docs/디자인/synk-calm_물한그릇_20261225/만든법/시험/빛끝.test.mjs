// 휴대폰을 빠르게 기울이는 4초 동안, 물속 빛 띠의 끝이 칼로 자른 듯 계단지지 않는지 본다. 이 PC의 크롬으로만 돈다
//   node 빛끝.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../시안');
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
let chromium;
try { ({ chromium } = createRequire('C:/Users/q1212/Documents/SYNK-appsscript/package.json')('playwright')); } catch { /* 다른 컴퓨터에서는 건너뛴다 */ }

test('빠르게 기울였다 되돌아서는 순간에도 빛 띠의 끝이 부드럽다', { skip: !chromium && '크롬으로 여는 도구가 없다', timeout: 90000 }, async () => {
  const server = http.createServer((q, r) => {
    const f = path.join(HERE, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    if (!f.startsWith(HERE) || !fs.existsSync(f)) { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  });
  await new Promise((k) => server.listen(0, '127.0.0.1', k));
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
  try {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })).newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => window.__열림 || window.__탈, null, { timeout: 40000 });
    const cut = await page.evaluate(() => {
      // 달, 가지, 글을 빼고, 빛무늬가 있는 그림에서 고른 빛만 있는 그림을 뺀다. 물가의 흰 테는 상쇄되고 빛무늬의 끝만 남는다
      __물.hold(); const p = __물.pic, gl = p.gl, { width: W, height: H } = p.canvas, a = new Uint8Array(W * H * 4), b = new Uint8Array(W * H * 4);
      p.put = () => {}; p.pics = { moon: p.black, twig: p.white, a: p.empty, b: p.empty }; p.stale = true;
      const flat = p.tex(gl.R16F, 1, 1, gl.RED, gl.HALF_FLOAT, new Uint16Array([0x3c00]), gl.LINEAR), look = (o) => gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, o);
      __물.begin(); __물.run(4, () => [0, 0]); const bad = [];
      for (let i = 0; i < 80; i++) {
        __물.run(1 / 20, (t) => [0.20 * Math.sin(4.4 * (i / 20 + t)), -0.06 * Math.sin(3.2 * (i / 20 + t))]); look(a);
        const light = p.lightTex; p.lightTex = flat; __물.draw(); look(b); p.lightTex = light;
        let n = 0; for (let y = 2; y < H - 2; y += 2) for (let x = 2, k = y * W + 2; x < W - 2; x++, k++) if (Math.abs(a[4 * k + 5] - b[4 * k + 5] - a[4 * k + 1] + b[4 * k + 1]) > 7) n++;
        if (n > 25) bad.push(`${(i / 20).toFixed(2)}초 ${n}곳`);
      }
      return bad;
    });
    assert.ok(cut.length <= 4, `80장 가운데 ${cut.length}장에서 빛 띠의 끝이 계단졌다: ${cut.join(', ')}`);
    console.log(`계단진 장 ${cut.length}/80${cut.length ? ` (${cut.join(', ')})` : ''}`);
  } finally { await browser.close(); server.close(); }
});
