#!/usr/bin/env node
'use strict';
/**
 * 오픈소스 시안의 판마다 캡처를 뜬다. 맹검과 유호님께 보이는 그림이다.
 *   node docs/디자인/솔리오_사무실_20261119/오픈소스_시안/캡처.js <출력 폴더> [너비=1440] [높이=900]
 * 시안.html을 file://로 열고 주소 뒤 ?look=&state=로 판을 고른다. 글꼴이 다 받아진 뒤 찍는다.
 */
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const [out, w = '1440', h = '900'] = process.argv.slice(2);
const 판 = [['가_결과', 'a', 'result'], ['나_결과', 'b', 'result'], ['다_결과', 'c', 'result'], ['시작전', 'a', 'start'], ['조사중', 'a', 'run'], ['새로없음', 'a', 'none']];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => chromium.launch({ headless: true }));
  const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const file = 'file:///' + path.join(__dirname, '시안.html').replace(/\\/g, '/');
  for (const [이름, look, state] of 판) {
    await page.goto(`${file}?look=${look}&state=${state}`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    const 넘침 = await page.evaluate(() => [...document.querySelectorAll('#room *')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'auto' && !['TEXTAREA'].includes(e.tagName) && e.clientWidth > 0).map(e => e.className || e.tagName).slice(0, 5));
    const p = path.join(out, `${이름}_${w}.png`);
    await page.screenshot({ path: p });
    console.log(p, 넘침.length ? '넘침 ' + JSON.stringify(넘침) : '');
  }
  await browser.close();
  if (errors.length) console.log('오류', errors.slice(0, 5));
})();
