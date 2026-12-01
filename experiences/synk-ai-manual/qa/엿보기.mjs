// 사전예약 판의 「예시 화면」 그림을 찍는다(2026-12-01). 시험 자료로 지은 웹북(qa/build)을 열린 상태로 열어
// 이번 주 칸(판결 · 헛돈 경보 · 레시피)을 컴퓨터 폭과 휴대폰 폭으로 찍고, art.py peek으로 흐리게 해 src/assets/peek-*.webp에 둔다.
//   node experiences/synk-ai-manual/build.mjs --시험자료 && node experiences/synk-ai-manual/qa/엿보기.mjs
// 시험 자료는 예시 글이다. 흐린 그림만 공개하고 시험 자료 글은 공개 쪽에 싣지 않는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const require = createRequire(import.meta.url);
const pw = require(path.join(REPO, 'node_modules/playwright'));
const C = require(path.join(HERE, '../src/copy.js'));
const PORT = 4993;
const ASSETS = path.join(HERE, '../src/assets');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-manual-peek-'));

if (!fs.existsSync(path.join(HERE, 'build/ai/manual/index.html'))) { console.error('[멈춤] 먼저 build.mjs --시험자료로 짓는다'); process.exit(1); }
const server = spawn(process.execPath, [path.join(HERE, 'serve.mjs'), '--port', String(PORT)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 700));
// 이 PC에 깔린 크롬으로 띄운다(확인.mjs와 같은 까닭 — Playwright가 기대하는 크로미엄 판이 없을 수 있다)
const browser = await pw.chromium.launch({ channel: 'chrome' }).catch(() => pw.chromium.launch());
try {
  for (const [name, width, scale] of [['wide', 1100, 1], ['tall', 390, 2]]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: scale, reducedMotion: 'reduce' });
    await ctx.addInitScript(s => { try { localStorage.setItem('synk.ai-manual.reader.v1', s); } catch (e) {} }, JSON.stringify({ h: C.READER.hashes[0], at: '2026-12-01' }));
    const page = await ctx.newPage();
    await page.goto(`http://localhost:${PORT}/ai/manual/`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#book:not([hidden]) #week-body .mn-verdict-h');
    await page.waitForSelector('#kit-body [role=tab]');
    const top = await page.evaluate(() => document.querySelector('#week').getBoundingClientRect().top + scrollY);
    const bottom = await page.evaluate(() => { const k = document.querySelector('#week'); return k.getBoundingClientRect().bottom + scrollY; });
    const h = Math.min(bottom - top, name === 'wide' ? 860 : 600);
    const png = path.join(tmp, `${name}.png`);
    await page.screenshot({ path: png, clip: { x: 0, y: top, width, height: h }, fullPage: true });
    const r = spawnSync('python', ['-X', 'utf8', path.join(HERE, '../art.py'), 'peek', png, path.join(ASSETS, `peek-${name}.webp`), String(name === 'wide' ? 1100 : 780), String(name === 'wide' ? 150 : 60)], { encoding: 'utf8' });
    if (r.status) throw new Error(r.stderr || r.stdout);
    process.stdout.write(r.stdout);
    await ctx.close();
  }
} finally {
  await browser.close();
  server.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
}
