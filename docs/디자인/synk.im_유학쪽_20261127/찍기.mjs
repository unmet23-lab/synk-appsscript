#!/usr/bin/env node
// 시안 네 쪽을 1440 · 390 폭에서 쪽 전체로 찍어 캡처/에 둔다(2026-11-27). 그림 · 글꼴 · CSS는 synk.im에서 받는다.
//   node docs/디자인/synk.im_유학쪽_20261127/찍기.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '캡처');
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
for (const name of ['study-abroad', 'en-study-abroad', 'korean', 'en-korean']) {
  for (const [w, h, dsf] of [[1440, 900, 1], [390, 844, 2]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, isMobile: w < 600, hasTouch: w < 600 });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    await page.goto(pathToFileURL(path.join(HERE, '시안', name + '.html')).href + '?still', { waitUntil: 'load', timeout: 90000 });
    await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
    await page.evaluate(async () => {
      await document.fonts.ready;
      document.querySelectorAll('img[loading=lazy]').forEach(i => { i.loading = 'eager'; });
      await Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
    });
    await page.waitForTimeout(500);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await page.screenshot({ path: path.join(OUT, `${name}_${w}.jpg`), fullPage: true, type: 'jpeg', quality: 84 });
    console.log(name, w, '가로 넘침', over, errs.length ? errs : '');
    await ctx.close();
  }
}
await browser.close();
