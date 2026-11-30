// 시안 셋 캡처: 가 · 나 · 다 × 코드 넣기 전 · 이번 주 × 1440 · 390. 보는 띠는 숨기고 찍는다.
//   node docs/디자인/synk.im_AI매뉴얼웹북_20261130/시안/찍기.mjs <시안.html> <나갈 폴더>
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
for (const v of ['a', 'b', 'c']) for (const s of ['gate', 'open']) for (const w of [1440, 390]) {
  const ctx = await b.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(`${v}-${s}-${w}: ${e}`));
  pg.on('console', m => { if (m.type() === 'error') errors.push(`${v}-${s}-${w}: ${m.text()}`); });
  await pg.goto(pathToFileURL(file).href + `?v=${v}&s=${s}`);
  await pg.addStyleTag({ content: '.rv{display:none!important}' });
  await pg.evaluate(() => document.fonts.ready);
  await pg.waitForTimeout(1300);
  const over = await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  if (over) errors.push(`${v}-${s}-${w}: 가로 넘침`);
  await pg.screenshot({ path: path.join(out, `${v}-${s}-${w}.png`) });
  await pg.screenshot({ path: path.join(out, `${v}-${s}-${w}-전체.png`), fullPage: true });
  await ctx.close();
}
await b.close();
console.log(errors.length ? '문제:\n' + errors.join('\n') : '오류 · 넘침 없음');
