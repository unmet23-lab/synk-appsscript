'use strict';
// 젤리 유리 시안을 크롬으로 찍는다(2026-12-04). 쓰기: node 찍기.cjs [나갈 폴더] [이름 거르기]
// 콘솔 오류와 가로 넘침을 함께 센다. 기본 나갈 곳은 이 폴더의 캡처/.
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const REPO = path.resolve(__dirname, '../../..');
const { chromium } = require(path.join(REPO, 'node_modules/playwright'));
const { 화면시험, 닫기 } = require(path.join(REPO, 'tools/lib/화면시험.cjs'));
const OUT = path.resolve(process.argv[2] || path.join(__dirname, '캡처'));
const only = process.argv[3] ? new RegExp(process.argv[3]) : null;
fs.mkdirSync(OUT, { recursive: true });
const APP = pathToFileURL(path.join(__dirname, '앱.html')).href;
const T = '&t=0912&in=0902';
const DESK = { width: 1440, height: 900 }, SMALL = { width: 1280, height: 800 }, PHONE = { width: 390, height: 844 };
// [이름, 화면 크기, 주소 꼬리, 찍기 전 할 일]
const SHOTS = [
  ['01-로비', DESK, '?x=1' + T],
  ['02-도장', DESK, '?x=1' + T, async p => { await p.click('#enter'); await p.waitForTimeout(1250); }],
  ['03-날아감', DESK, '?x=1' + T, async p => { await p.click('#enter'); await p.waitForTimeout(1760); }],
  ['04-사무실', DESK, '?at=home' + T],
  ['05-처리중', DESK, '?at=home' + T, async p => { await p.click('.card.front .jb'); await p.waitForTimeout(330); }],
  ['06-세장끝', DESK, '?at=home&done=3' + T],
  ['07-방고름', DESK, '?at=home&room=lab' + T, async p => { await p.waitForTimeout(1400); }],
  ['08-고칠점', DESK, '?at=home&note=1' + T],
  ['09-사람', DESK, '?tab=people' + T, async p => { await p.waitForTimeout(1300); }],
  ['10-사람창', DESK, '?tab=people&sheet=u5' + T, async p => { await p.waitForTimeout(900); }],
  ['11-사람목록', DESK, '?tab=people&view=list' + T, async p => { await p.waitForTimeout(700); }],
  ['12-내사원증', DESK, '?at=home&pop=me' + T, async p => { await p.waitForTimeout(800); }],
  ['13-관리', DESK, '?at=home&pop=admin' + T, async p => { await p.waitForTimeout(800); }],
  ['14-찾기', DESK, '?at=home&pop=find' + T, async p => { await p.waitForTimeout(800); }],
  ['15-밤', DESK, '?at=home&bg=night&done=2' + T],
  ['16-종이', DESK, '?at=home&bg=paper&done=2' + T],
  ['17-우윳빛', DESK, '?at=home&mat=milk&done=2' + T],
  ['18-다끝', DESK, '?at=home&done=8' + T],
  ['20-작은화면', SMALL, '?at=home&done=1' + T],
  ['30-폰로비', PHONE, '?phone=1' + T],
  ['31-폰사무실', PHONE, '?phone=1&at=home' + T],
  ['32-폰아래', PHONE, '?phone=1&at=home&done=1' + T, async p => { await p.evaluate(() => (document.getElementById('scroller') || window).scrollTo(0, 560)); await p.waitForTimeout(500); }],
  ['33-폰사람', PHONE, '?phone=1&tab=people' + T, async p => { await p.waitForTimeout(1300); }],
  ['34-폰내사원증', PHONE, '?phone=1&at=home&pop=me' + T, async p => { await p.waitForTimeout(800); }],
  ['35-폰방고름', PHONE, '?phone=1&at=home&room=lab' + T, async p => { await p.evaluate(() => (document.getElementById('scroller') || window).scrollTo(0, 560)); await p.waitForTimeout(3400); }],
  // 보기 막대(시안을 보여 주는 틀)
  ['40-보기', DESK, '?demo=1&at=home' + T],
  ['41-보기폰', DESK, '?demo=1&phone=1&at=home' + T, async p => { await p.waitForTimeout(600); }],
  ['42-보기비교', DESK, '?demo=1&at=home' + T, async p => { await p.click('#demo [data-was]'); await p.waitForTimeout(500); }],
  ['43-보기참고', DESK, '?demo=1&at=home' + T, async p => { await p.click('#demo [data-refs]'); await p.waitForTimeout(800); }],
  ['44-보기폰사람', DESK, '?demo=1&phone=1&tab=people' + T, async p => { await p.waitForTimeout(1300); }],
  ['45-보기좁음', { width: 700, height: 900 }, '?demo=1&at=home' + T],
];
화면시험({ 분: 8 }, async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const report = [];
  try {
    for (const [name, vp, q, fn] of SHOTS) {
      if (only && !only.test(name)) continue;
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: vp.width < 500 ? 2 : 1, locale: 'ko-KR', reducedMotion: 'no-preference' });
      const page = await ctx.newPage();
      const errs = [];
      page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
      page.on('pageerror', e => errs.push(String(e)));
      await page.goto(APP + q, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(900);
      if (fn) await fn(page);
      await page.screenshot({ path: path.join(OUT, name + '.png') });
      const over = await page.evaluate(() => {
        const W = document.documentElement.clientWidth, bad = [];
        for (const el of document.querySelectorAll('body *')) {
          const r = el.getBoundingClientRect(); if (!r.width || getComputedStyle(el).visibility === 'hidden') continue;
          if (el.closest('.shelf,.rooms,#pop,.bead,.world,.tabbar,.pic,.demo,#pSeg')) continue;
          if (r.right > W + 1 && !el.closest('[hidden]')) bad.push((el.className || el.tagName).toString().slice(0, 40) + ' ' + Math.round(r.right));
        }
        const cut = [];
        for (const el of document.querySelectorAll('.card.front h2,.card.front .body,.card .t,.tag h3,.tag .role,.greet,.count,.room .lb,.dock-it b,.island span')) {
          if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).textOverflow !== 'ellipsis') cut.push(el.className + ':' + el.textContent.slice(0, 20));
        }
        return { bad: bad.slice(0, 6), cut: cut.slice(0, 6) };
      });
      report.push({ name, errs: errs.slice(0, 4), ...over });
      await ctx.close();
    }
  } finally { await 닫기(browser); }
  for (const r of report) console.log(r.name.padEnd(10), r.errs.length ? '오류 ' + r.errs.join(' | ') : '오류 0', r.bad.length ? '넘침 ' + r.bad.join(', ') : '', r.cut.length ? '잘림 ' + r.cut.join(', ') : '');
});
