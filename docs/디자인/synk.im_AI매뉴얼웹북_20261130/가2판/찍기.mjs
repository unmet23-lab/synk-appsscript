// 가 2판 캡처: 코드 넣기 전 · 이번 주(판결 셋) × 1440 · 390. 보는 띠는 숨기고 찍는다. 띠지가 둘러지는 순간도 0.25초 간격으로 찍는다.
//   node "docs/디자인/synk.im_AI매뉴얼웹북_20261130/가2판/찍기.mjs" <가2판.html> <나갈 폴더>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const pw = require('C:/Users/q1212/Documents/SYNK-appsscript/node_modules/playwright');
const [file, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await pw.chromium.launch({ channel: 'chrome' }).catch(() => pw.chromium.launch());
const errors = [];
const shots = [['gate', 'watch'], ['open', 'watch'], ['open', 'change'], ['open', 'keep']];
for (const [s, l] of shots) for (const w of [1440, 390]) {
  const ctx = await b.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, deviceScaleFactor: w < 800 ? 2 : 1 });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(`${s}-${l}-${w}: ${e}`));
  pg.on('console', m => { if (m.type() === 'error') errors.push(`${s}-${l}-${w}: ${m.text()}`); });
  await pg.goto(pathToFileURL(file).href + `?s=${s}&l=${l}&w=wide`);
  await pg.addStyleTag({ content: '.rv{display:none!important}' });
  await pg.evaluate(() => document.fonts.ready);
  await pg.waitForTimeout(900);
  if (await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) errors.push(`${s}-${l}-${w}: 가로 넘침`);
  const name = `${s}-${l}-${w}`;
  await pg.screenshot({ path: path.join(out, `${name}.png`) });
  if (s === 'open' && l === 'watch') await pg.screenshot({ path: path.join(out, `${name}-전체.png`), fullPage: true });
  await ctx.close();
}
// 띠지가 둘러지는 순간: 코드 넣기 전에서 「열기」를 누르고 0.25초마다
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const pg = await ctx.newPage();
await pg.goto(pathToFileURL(file).href + '?s=gate&l=watch&w=wide');
await pg.addStyleTag({ content: '.rv{display:none!important}' });
await pg.evaluate(() => document.fonts.ready);
await pg.click('[data-open]');
for (let i = 0; i < 6; i++) { await pg.screenshot({ path: path.join(out, `wrap-${i}.png`), clip: { x: 0, y: 0, width: 1440, height: 810 } }); await pg.waitForTimeout(250); }
await ctx.close();
await b.close();
console.log(errors.length ? '문제:\n' + errors.join('\n') : '오류 · 넘침 없음');
