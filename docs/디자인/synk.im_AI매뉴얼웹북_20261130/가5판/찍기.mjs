// 5판 캡처: 세 판 × 코드 넣기 전 · 연 뒤 × 1440 · 1024 · 390. 보는 띠는 숨기고 찍는다.
//   node "docs/디자인/synk.im_AI매뉴얼웹북_20261130/가5판/찍기.mjs" <가5판.html> <나갈 폴더>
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
const shots = [];
for (const v of ['hall', 'white', 'yellow']) for (const s of ['gate', 'open']) for (const w of [1440, 1024, 390]) {
  const extra = v === 'hall' && s === 'open' ? ['', '&i=1', '&i=3', '&i=4'] : v === 'yellow' && s === 'open' ? ['', '&p=3'] : [''];
  for (const x of extra) {
    const ctx = await b.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, deviceScaleFactor: w < 800 ? 2 : 1 });
    const pg = await ctx.newPage();
    const name = `${v}-${s}-${w}${x.replace(/[&=]/g, '')}`;
    pg.on('pageerror', e => errors.push(`${name}: ${e}`));
    pg.on('console', m => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
    await pg.goto(pathToFileURL(file).href + `?v=${v}&s=${s}${x}`);
    await pg.addStyleTag({ content: '.rv{display:none!important}' });
    await pg.evaluate(() => document.fonts.ready);
    await pg.waitForTimeout(600);
    const chk = await pg.evaluate(() => {
      const wide = document.documentElement.scrollWidth > innerWidth + 1;
      // 글자가 들어갈 칸보다 넘치는 곳(화면 글 자리 포함)
      const over = [...document.querySelectorAll('.h-scr, .s-t, .s-d, h1, h2, .y-clock, .w-it h2, .go, .btn')].filter(el => !el.classList.contains('vh')).filter(el => el.scrollWidth > el.clientWidth + 1 || (el.classList.contains('h-scr') && el.scrollHeight > el.clientHeight + 1)).map(el => el.className || el.tagName);
      // 강사의 손(그림 좌표 x .645~.765, y .472~.518)에 화면 글이 얹히는지 — 글 한 줄씩 잰다
      const m = document.querySelector('.h-m');
      const hand = [];
      if (m) {
        const R = m.getBoundingClientRect();
        const box = { l: R.left + R.width * .645, r: R.left + R.width * .765, t: R.top + R.height * .472, b: R.top + R.height * .518 };
        const walk = document.createTreeWalker(m.querySelector('.h-scr'), NodeFilter.SHOW_TEXT);
        for (let n; (n = walk.nextNode());) {
          if (!n.textContent.trim() || !n.parentElement.offsetParent) continue;
          const rg = document.createRange(); rg.selectNodeContents(n);
          for (const r of rg.getClientRects()) if (r.right > box.l && r.left < box.r && r.bottom > box.t && r.top < box.b) hand.push(n.textContent.trim().slice(0, 12));
        }
        for (const el of m.querySelectorAll('input,button')) { const r = el.getBoundingClientRect(); if (r.width && r.right > box.l && r.left < box.r && r.bottom > box.t && r.top < box.b) hand.push(el.tagName); }
      }
      const fonts = [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, ''));
      return { wide, over, hand, fonts: [...new Set(fonts)] };
    });
    if (chk.wide) errors.push(`${name}: 가로 넘침`);
    if (chk.over.length) errors.push(`${name}: 칸 넘침 ${chk.over.join(', ')}`);
    if (chk.hand.length) errors.push(`${name}: 강사 손에 글 얹힘 ${chk.hand.join(' | ')}`);
    await pg.screenshot({ path: path.join(out, `${name}.png`) });
    if (w !== 1024 && x === '') await pg.screenshot({ path: path.join(out, `${name}-전체.png`), fullPage: true });
    shots.push(`${name} 글꼴 ${chk.fonts.join('/')}`);
    await ctx.close();
  }
}
await b.close();
console.log(shots.slice(0, 3).join('\n'));
console.log(errors.length ? ['문제:', ...errors].join(String.fromCharCode(10)) : '오류 · 넘침 없음');
