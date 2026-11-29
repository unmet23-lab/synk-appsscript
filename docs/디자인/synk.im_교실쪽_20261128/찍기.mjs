#!/usr/bin/env node
// 교실 쪽 시안(한 · 영)을 1440 · 390에서 찍는다(2026-11-28). 그림 · 글꼴은 synk.im에서 받는다.
//   node docs/디자인/synk.im_교실쪽_20261128/찍기.mjs
// 전체 쪽은 ?still(움직임 없는 판)로 찍고, 걸린 카드 줄의 넷째 칸(영어 수업)은 ?still&hang=3으로 따로 찍는다.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '캡처');
fs.mkdirSync(OUT, { recursive: true });
const JPG = { type: 'jpeg', quality: 84 };
const browser = await chromium.launch({ channel: 'chrome' });
const report = [];
for (const [file, lang] of [['classroom.html', 'ko'], ['en-classroom.html', 'en']]) {
  for (const [w, h, dsf] of [[1440, 900, 1], [390, 844, 1.5]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, isMobile: w < 600, hasTouch: w < 600 });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    const go = async q => {
      await page.goto(pathToFileURL(path.join(HERE, '시안', file)).href + q, { waitUntil: 'load', timeout: 90000 });
      await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(async () => { for (const m of document.images) { m.loading = 'eager'; } await Promise.all([...document.images].map(m => m.decode().catch(() => {}))); });
      await page.addStyleTag({ content: '#synk-launch-notice,.synk-launch-notice{position:absolute!important}' }).catch(() => {});
      await page.waitForTimeout(500);
    };
    await go('?still');
    await page.screenshot({ path: path.join(OUT, `${lang}_${w}_전체.jpg`), fullPage: true, ...JPG });
    await page.addStyleTag({ content: '.nav{position:absolute!important}' });
    for (const [sel, name] of [['.edge li.e.first', '말하기세단계'], ['#year', '1년과정']]) {
      await page.locator(sel).screenshot({ path: path.join(OUT, `${lang}_${w}_${name}.jpg`), ...JPG });
    }
    await go('?still&hang=3');
    await page.addStyleTag({ content: '.nav{position:absolute!important}' });
    await page.locator('[data-hang]').screenshot({ path: path.join(OUT, `${lang}_${w}_영어수업.jpg`), ...JPG });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    report.push(`${lang} ${w}: 가로 넘침 ${over}px, 오류 ${errs.length}${errs.length ? ' ' + errs.join(' | ') : ''}`);
    await ctx.close();
  }
}
await browser.close();
console.log(report.join('\n'));
