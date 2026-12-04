// 사전예약 판의 「예시 화면」 그림을 찍는다(2026-12-01). 시험 자료로 지은 웹북(qa/build)을 열린 상태로 열어
// 이번 주 칸(판결 · 헛돈 경보 · 레시피)을 컴퓨터 폭과 휴대폰 폭으로 찍고, art.py peek으로 흐리게 해 src/assets/peek-*.webp에 둔다.
//   node experiences/synk-ai-manual/build.mjs --시험자료 && node experiences/synk-ai-manual/qa/엿보기.mjs
// 시험 자료는 예시 글이다. 흐린 그림만 공개하고 시험 자료 글은 공개 쪽에 싣지 않는다.
// 다시 찍으면 사전예약 판의 그림이 바뀐다 — 사전예약 판을 고칠 때만 돌린다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const require = createRequire(import.meta.url);
const { 화면시험, 닫기 } = require(path.join(REPO, 'tools/lib/화면시험.cjs'));
// Playwright는 이 폴더에서 위로 올라가며 찾고, 없으면 공용 작업본에서 찾는다(확인.mjs와 같다)
function findPlaywright() {
  try { return require('playwright'); } catch (e) { /* 아래 */ }
  const r = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: HERE, encoding: 'utf8' });
  const main = r.status === 0 && r.stdout.trim() ? path.dirname(r.stdout.trim()) : null;
  if (main) try { return createRequire(path.join(main, 'package.json'))('playwright'); } catch (e) { /* 아래 */ }
  return null;
}
const pw = findPlaywright();
if (!pw) { console.error('[멈춤] playwright를 찾지 못했어요. 이 폴더에서 위로 올라간 node_modules와 공용 작업본의 node_modules 어디에도 없다.'); process.exit(2); }
const C = require(path.join(HERE, '../src/copy.js'));
const PORT = 4993;
const ASSETS = path.join(HERE, '../src/assets');

if (!fs.existsSync(path.join(HERE, 'build/ai/manual/index.html'))) { console.error('[멈춤] 먼저 build.mjs --시험자료로 짓는다'); process.exit(1); }

화면시험({ 분: 5 }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-manual-peek-'));
  const server = spawn(process.execPath, [path.join(HERE, 'serve.mjs'), '--port', String(PORT)], { stdio: 'ignore' });
  let browser = null;
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { try { up = (await fetch(`http://localhost:${PORT}/ai/manual/`)).ok; } catch (e) { await new Promise(r => setTimeout(r, 100)); } }
    if (!up) throw new Error('미리 보기 서버가 뜨지 않았어요');
    // 이 PC에 깔린 크롬으로 띄운다(확인.mjs와 같은 까닭 — Playwright가 기대하는 크로미엄 판이 없을 수 있다)
    browser = await pw.chromium.launch({ channel: 'chrome' }).catch(() => pw.chromium.launch());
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
      const r = spawnSync('python', ['-X', 'utf8', path.join(HERE, '../art.py'), 'peek', png, path.join(ASSETS, `peek-${name}.webp`), String(name === 'wide' ? 1100 : 780), String(name === 'wide' ? 90 : 60)], { encoding: 'utf8' });
      if (r.status) throw new Error(r.stderr || r.stdout);
      process.stdout.write(r.stdout);
      await ctx.close();
    }
  } finally {
    if (browser) await 닫기(browser);
    server.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
