#!/usr/bin/env node
'use strict';
/**
 * 사업계획서 원클릭 시안의 판마다 캡처를 뜨고 가로 넘침을 잰다.
 *   node docs/디자인/솔리오_사업계획서_원클릭_20261201/캡처.js <출력 폴더> [너비=1440] [높이=900] [전부]
 * 시안.html을 file://로 열고 주소 뒤 ?look=&state=로 판을 고른다. 글꼴이 다 받아진 뒤 찍는다.
 * 넷째 인자가 「전부」면 화면 높이 대신 방 전체 높이로 찍는다.
 */
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { 화면시험, 닫기 } = require(path.resolve(__dirname, '../../../tools/lib/화면시험.cjs'));
const [out, w = '1440', h = '900', 전부] = process.argv.slice(2);
const 판 = [
  ['놓기전', 'a', 'start'], ['처음놓을때', 'a', 'consent'], ['심사중', 'a', 'run'], ['한글파일', 'a', 'hwp'], ['무료다씀', 'a', 'nofree'], ['설정', 'a', 'result', 'side=1'],
  ['가_결과', 'a', 'result'], ['가_결과_미리보기', 'a', 'result', 'more=1'], ['가_받은뒤', 'a', 'saved'], ['가_다시심사뒤', 'a', 'again', 'table=신뢰성'], ['가_하나씩', 'a', 'one'],
  ['나_결과', 'b', 'result', 'table=신뢰성'], ['나_받은뒤', 'b', 'saved'], ['나_하나씩', 'b', 'one'],
  ['다_결과', 'c', 'result'], ['다_받은뒤', 'c', 'saved'], ['다_하나씩', 'c', 'one'],
];
화면시험({ 분: 6 }, async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => chromium.launch({ headless: true }));
  try {
    const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const file = 'file:///' + path.join(__dirname, '시안.html').replace(/\\/g, '/');
    for (const [이름, look, state, 더] of 판) {
      await page.goto(`${file}?look=${look}&state=${state}${더 ? '&' + 더 : ''}`);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(state === 'run' ? 1300 : 700);
      const 잼 = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const 넘침 = [...document.querySelectorAll('#stage *')].filter(e => {
          const r = e.getBoundingClientRect(); if (!r.width || getComputedStyle(e).position === 'fixed') return false;
          if (e.closest('.track,.refs-in .tw')) return false;
          return r.right > vw + 1 || (e.scrollWidth > e.clientWidth + 1 && !['auto', 'scroll', 'hidden'].includes(getComputedStyle(e).overflowX) && e.clientWidth > 0);
        }).map(e => (e.className && typeof e.className === 'string' ? e.className : e.tagName)).slice(0, 5);
        const room = document.getElementById('room');
        return { 넘침, 높이: room.scrollHeight + room.offsetTop + 60 };
      });
      if (전부 === '전부') await page.setViewportSize({ width: Number(w), height: Math.max(Number(h), 잼.높이) });
      const p = path.join(out, `${이름}_${w}.png`);
      await page.screenshot({ path: p });
      if (전부 === '전부') await page.setViewportSize({ width: Number(w), height: Number(h) });
      console.log(p, 잼.넘침.length ? '넘침 ' + JSON.stringify(잼.넘침) : '');
    }
    if (errors.length) console.log('오류', errors.slice(0, 5));
  } finally { await 닫기(browser); }
});
