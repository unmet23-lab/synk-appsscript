// 3판 캡처: 코드 넣기 전 · 연 뒤 × 어둡게 · 밝게 × 1440 · 390. 보는 띠는 숨기고 찍는다.
//   node "docs/디자인/synk.im_AI매뉴얼웹북_20261130/가3판/찍기.mjs" <가3판.html> <나갈 폴더>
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
for (const s of ['gate', 'open']) for (const m of ['dark', 'light']) for (const w of [1440, 1024, 390]) {
  const ctx = await b.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, deviceScaleFactor: w < 800 ? 2 : 1 });
  const pg = await ctx.newPage();
  const name = `${s}-${m}-${w}`;
  pg.on('pageerror', e => errors.push(`${name}: ${e}`));
  pg.on('console', x => { if (x.type() === 'error') errors.push(`${name}: ${x.text()}`); });
  await pg.goto(pathToFileURL(file).href + `?s=${s}&m=${m}&w=wide`);
  await pg.addStyleTag({ content: '.rv{display:none!important}' });
  await pg.evaluate(() => document.fonts.ready);
  await pg.waitForTimeout(700);
  if (await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) errors.push(`${name}: 가로 넘침`);
  await pg.screenshot({ path: path.join(out, `${name}.png`) });
  if (s === 'open' && w !== 1024) await pg.screenshot({ path: path.join(out, `${name}-전체.png`), fullPage: true });
  await ctx.close();
}
await b.close();
console.log(errors.length ? ['문제:', ...errors].join(String.fromCharCode(10)) : '오류 · 넘침 없음');
