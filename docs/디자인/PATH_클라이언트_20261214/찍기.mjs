#!/usr/bin/env node
// PATH 앱 · 홈을 지금 공개본과 시안 두 쪽에서 같은 크기로 찍어 캡처/에 둔다(2026-12-14).
//   node docs/디자인/PATH_클라이언트_20261214/찍기.mjs 지금
//   node docs/디자인/PATH_클라이언트_20261214/찍기.mjs 시안 [http://127.0.0.1:5411]
// 시안은 저장소 뿌리를 내주는 정적 서버(node docs/디자인/PATH_클라이언트_20261214/미리보기.cjs 5411)가 떠 있어야 한다.
// 홈의 앱 그림이 시안 앱 캡처를 쓰므로 앱을 먼저 찍고 홈을 찍는다.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '캡처');
fs.mkdirSync(OUT, { recursive: true });
const mode = process.argv[2] || '지금';
const base = process.argv[3] || 'http://127.0.0.1:5411';
const DIR = '/docs/디자인/PATH_클라이언트_20261214';

const sizes = [[1440, 900, 1], [390, 844, 2]];

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
  await page.evaluate(async () => {
    await document.fonts.ready;
    document.querySelectorAll('img[loading=lazy]').forEach(i => { i.loading = 'eager'; });
    await Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
  });
  await page.waitForTimeout(700);
}

// Windows에서 방금 읽힌 캡처 파일을 검색 색인이나 백신이 잠깐 잡고 있으면 쓰기가 UNKNOWN(-4094)으로 멈춘다(12-14). 잠깐 기다렸다 다시 쓴다
async function save(file, buf) {
  for (let i = 0; ; i++) {
    try { fs.writeFileSync(file, buf); return; } catch (e) { if (i >= 8) throw e; await new Promise(r => setTimeout(r, 400 * (i + 1))); }
  }
}

async function shoot(page, name, w) {
  await settle(page);
  // 휴대폰 흉내에서는 넘치면 창 폭도 같이 늘어 innerWidth와 비교하면 늘 0이다. 정한 폭과 비교한다
  const over = (await page.evaluate(() => document.documentElement.scrollWidth)) - w;
  const file = path.join(OUT, `${mode}_${name}_${w}.jpg`);
  await save(file, await page.screenshot({ type: 'jpeg', quality: 86 }));
  console.log(mode, name, w, '가로 넘침', over);
}

const browser = await chromium.launch({ channel: 'chrome' });
for (const [w, h, dsf] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, isMobile: w < 600, hasTouch: w < 600, locale: 'ko-KR' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });

  if (mode === '지금') {
    await page.goto('https://synk.im/study-abroad/', { waitUntil: 'load', timeout: 90000 });
    await shoot(page, '홈', w);
    await page.goto('https://synk.im/path/app/', { waitUntil: 'load', timeout: 90000 });
    await shoot(page, '앱첫화면', w);
    await page.getByRole('radio', { name: /한국 유학 준비/ }).first().click();
    await page.getByRole('button', { name: '시작하기' }).first().click();
    await shoot(page, '앱오늘', w);
    await page.getByRole('button', { name: '대학', exact: true }).first().click();
    await shoot(page, '앱대학', w);
  } else {
    await page.goto(base + DIR + '/앱.html#/today', { waitUntil: 'load', timeout: 90000 });
    await shoot(page, '앱오늘', w);
    // 홈 첫 화면 아래에 넣는 앱 그림: 제목줄과 사이드바를 빼고 「내 길」 카드와 할 일만 잘라 크게 보인다(12-14 맹검 [K58])
    // 「내 길」 카드 모서리에서 잘라 흰 여백 테가 생기지 않게 하고, 홈에서 키워 보이므로 두 배 밀도로 찍는다(12-14 맹검 [C016])
    if (w >= 1200) {
      const c2 = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, locale: 'ko-KR' });
      const p2 = await c2.newPage();
      await p2.goto(base + DIR + '/앱.html#/today', { waitUntil: 'load', timeout: 90000 });
      await settle(p2);
      const r = await p2.evaluate(() => { const b = document.querySelector('.road').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width }; });
      await save(path.join(OUT, '시안_홈그림_1440.jpg'), await p2.screenshot({ type: 'jpeg', quality: 86, clip: { x: r.x, y: r.y, width: r.w, height: 600 } }));
      await c2.close();
    }
    await page.goto(base + DIR + '/앱.html#/programs', { waitUntil: 'load', timeout: 90000 });
    await shoot(page, '앱대학', w);
    await page.goto(base + DIR + '/앱.html#/docs', { waitUntil: 'load', timeout: 90000 });
    await shoot(page, '앱서류', w);
    // 다듬기(12-14 오후): 연습, 일자리(공개 앱과 같은 길로 받은 실제 공고), 도착과 정착, 소식
    await page.goto(base + DIR + '/앱.html#/practice', { waitUntil: 'load', timeout: 90000 });
    await shoot(page, '앱연습', w);
    await page.goto(base + DIR + '/앱.html#/jobs', { waitUntil: 'load', timeout: 90000 });
    await page.waitForSelector('.jrow', { timeout: 20000 }).catch(() => console.log('공고를 받지 못하고 찍음'));
    await shoot(page, '앱일자리', w);
    await page.goto(base + DIR + '/앱.html#/settle', { waitUntil: 'load', timeout: 90000 });
    await shoot(page, '앱정착', w);
    await page.goto(base + DIR + '/앱.html#/news', { waitUntil: 'load', timeout: 90000 });
    await shoot(page, '앱소식', w);
    await page.goto(base + DIR + '/앱.html#/ask', { waitUntil: 'load', timeout: 90000 });
    await settle(page);
    await page.locator('[data-askq]').nth(3).click();
    await shoot(page, '앱물어보기', w);
    await page.goto(base + DIR + '/앱.html?new#/today', { waitUntil: 'load', timeout: 90000 });
    await shoot(page, '앱처음', w);
    await page.goto(base + DIR + '/홈.html', { waitUntil: 'load', timeout: 90000 });
    await shoot(page, '홈', w);
  }
  if (errs.length) console.log('오류', w, errs.slice(0, 5));
  await ctx.close();
}
await browser.close();
