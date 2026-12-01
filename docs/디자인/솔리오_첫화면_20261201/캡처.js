#!/usr/bin/env node
'use strict';
/**
 * 첫 화면 시안의 판과 상태마다 캡처를 뜬다.
 *   node docs/디자인/솔리오_첫화면_20261201/캡처.js <출력 폴더> [너비=1440] [높이=900]
 * 시안.html을 file://로 열고 주소 끝 #<판>-<상태>로 고른다. ?bare는 시안 고르기 줄을 숨긴다.
 * 쪽이 가로로 넘치는지, 줄임표 없이 잘린 글이 있는지 함께 잰다.
 */
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const [out, w = '1440', h = '900'] = process.argv.slice(2);
const 판 = [['가_할일', 'ga-work'], ['나_할일', 'na-work'], ['다_할일', 'da-work'], ['가_다끝냄', 'ga-clear'], ['나_다끝냄', 'na-clear'], ['다_다끝냄', 'da-clear'], ['사무실보기', 'ga-office']];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => chromium.launch({ headless: true }));
  const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const file = 'file:///' + path.join(__dirname, '시안.html').replace(/\\/g, '/');
  for (const [이름, hash] of 판) {
    await page.goto(`${file}?bare&v=${이름}#${hash}`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(700);
    const 잰것 = await page.evaluate(() => {
      const 넘침 = document.documentElement.scrollWidth > innerWidth + 1;
      const 잘림 = [...document.querySelectorAll('#work *')].filter(e => {
        if (!e.clientWidth || e.children.length) return false;
        const cs = getComputedStyle(e);
        return e.scrollWidth > e.clientWidth + 1 && cs.textOverflow !== 'ellipsis' && cs.overflowX !== 'auto';
      }).map(e => (e.className || e.tagName) + ':' + e.textContent.slice(0, 20)).slice(0, 5);
      return { 넘침, 잘림 };
    });
    const p = path.join(out, `${이름}_${w}.png`);
    await page.screenshot({ path: p });
    console.log(p, 잰것.넘침 ? '가로 넘침' : '', 잰것.잘림.length ? '잘림 ' + JSON.stringify(잰것.잘림) : '');
  }
  // 할 일 하나를 끝내는 순간(구가 웃고 카드에 끝낸 말이 선다)
  await page.goto(`${file}?bare&v=move#ga-work`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  await page.click('[data-act="main"]');
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(out, `가_끝내는순간_${w}.png`) });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, `가_다음카드_${w}.png`) });
  await page.click('[data-act="alt"]');
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(out, `가_하나씩보기_${w}.png`) });
  console.log(errors.length ? '오류 ' + JSON.stringify(errors) : '콘솔 오류 없음');
  await browser.close();
})();
