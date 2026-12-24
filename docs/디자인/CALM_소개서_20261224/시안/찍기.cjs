'use strict';
// node 찍기.cjs <A|B|C> [쪽,쪽…]  → 쪽/<안>-NN.png. 넘친 글과 못 받은 파일도 센다.
const path = require('path');
const fs = require('fs');
const R = path.join(__dirname, '../../../../');
const { chromium } = require(R + 'node_modules/playwright');
const { 화면시험, 닫기 } = require(R + 'tools/lib/화면시험.cjs');
const v = process.argv[2];
const only = (process.argv[3] || '').split(',').filter(Boolean).map(Number);
fs.mkdirSync(path.join(__dirname, '쪽'), { recursive: true });

화면시험({ 분: 2 }, async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
    const errs = [];
    p.on('requestfailed', (q) => errs.push(decodeURIComponent(q.url()).slice(-70)));
    p.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 140)));
    await p.goto('file:///' + path.join(__dirname, v + '.html').replace(/\\/g, '/'));
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(250);
    const n = await p.locator('.sl').count();
    for (let i = 1; i <= n; i++) {
      if (only.length && !only.includes(i)) continue;
      await p.locator('.sl').nth(i - 1).screenshot({ path: path.join(__dirname, '쪽', `${v}-${String(i).padStart(2, '0')}.png`) });
    }
    const 재기 = await p.evaluate(() => [...document.querySelectorAll('.sl')].map((s, i) => {
      const Q = s.getBoundingClientRect(); const o = []; let 작은 = 99;
      for (const e of s.querySelectorAll('[data-t]')) {
        const r = document.createRange(); r.selectNodeContents(e); const q = r.getBoundingClientRect();
        if (!q.width) continue;
        const f = parseFloat(getComputedStyle(e).fontSize); 작은 = Math.min(작은, f);
        const 잘림허용 = e.dataset.t === 'bleed';
        if (!잘림허용 && (q.right > Q.right - 16 || q.left < Q.left + 16 || q.bottom > Q.bottom - 14 || q.top < Q.top + 14)) o.push(`가장자리 ${e.innerText.slice(0, 16)}`);
        if (e.dataset.n && Math.round(q.height / parseFloat(getComputedStyle(e).lineHeight)) > +e.dataset.n) o.push(`줄 수 ${e.innerText.slice(0, 16)}`);
      }
      return { 쪽: i + 1, 작은글: 작은, 걸림: o };
    }));
    console.log(v, n + '쪽', errs.length ? errs : '오류 0');
    for (const q of 재기) if (q.걸림.length || q.작은글 < 16) console.log(q.쪽, q.작은글, q.걸림.join(' / '));
  } finally { await 닫기(b); }
});
