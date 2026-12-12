'use strict';
/* SYNK PARK 시안 화면 캡처(2026-12-12)
 * 1440×900과 390×844에서 세 결의 입구, 구역 안내판, 캐릭터 인사, 시안 설명 쪽을 찍고
 * 가로 넘침(visualViewport 기준), 가려진 단추(elementFromPoint), 잘린 글, 콘솔 오류를 잰다.
 *
 *   node experiences/synk-park/tools/화면캡처.cjs [--주소 http://127.0.0.1:4310/] [--출력 <폴더>]
 *
 * 서버(experiences/synk-park/server.mjs)가 먼저 떠 있어야 한다. 캡처는 검수 증거라 Git에 넣지 않는다(기본 출력은 임시 폴더). */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { 화면시험, 닫기 } = require('../../../tools/lib/화면시험.cjs');

const argv = process.argv.slice(2);
const 값 = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const 주소 = 값('--주소', 'http://127.0.0.1:4310/').replace(/\/?$/, '/');
const 출력 = path.resolve(값('--출력', path.join(os.tmpdir(), 'synk-park-qa')));
const 크롬 = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const 화면들 = [
  { 이름: '1440', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  { 이름: '390', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
];

async function 열림기다리기(page) {
  await page.waitForFunction(() => {
    const f = document.getElementById('fade');
    return f && !f.classList.contains('is-on') && getComputedStyle(f).opacity === '0';
  }, null, { timeout: 30000 });
  await page.waitForTimeout(450);
}

function 재기(page) {
  return page.evaluate(() => {
    const vw = window.visualViewport ? visualViewport.width : innerWidth;
    const 넘침 = Math.round(document.documentElement.scrollWidth - vw);
    const 가림 = [];
    for (const el of document.querySelectorAll('.top a, .top button, .hud button, #card button, #card a')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      // 안내판 안에서 스크롤로 아직 안 보이는 단추는 가림이 아니다
      const 판 = el.closest('#card');
      if (판) { const pr = 판.getBoundingClientRect(); if (y < pr.top || y > pr.bottom) continue; }
      const hit = document.elementFromPoint(x, y);
      if (hit && !el.contains(hit) && !hit.contains(el)) {
        가림.push(`${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 16)} ← ${hit.id || hit.className || hit.tagName}`);
      }
    }
    const 잘림 = [];
    for (const el of document.querySelectorAll('.top *, .hud *, #card *, .tag-box *')) {
      if (el.children.length || !el.textContent.trim()) continue;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden') continue;
      if (el.scrollWidth > el.clientWidth + 1 && s.overflow !== 'visible') 잘림.push(el.textContent.trim().slice(0, 20));
    }
    return { vw, 넘침, 가림, 잘림 };
  });
}

화면시험({ 분: 8 }, async () => {
  fs.mkdirSync(출력, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    executablePath: 크롬,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required']
  });
  const 결과 = [];
  try {
    for (const v of 화면들) {
      const ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: v.deviceScaleFactor, isMobile: !!v.isMobile, hasTouch: !!v.hasTouch });
      const page = await ctx.newPage();
      const 오류 = [];
      page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') 오류.push(`${m.type()}: ${m.text().slice(0, 300)}`); });
      page.on('pageerror', (e) => 오류.push(`pageerror: ${e.message}`));
      page.on('requestfailed', (r) => 오류.push(`requestfailed: ${r.url()}`));
      page.on('response', (r) => { if (r.status() >= 400) 오류.push(`${r.status()}: ${r.url()}`); });

      for (const 결 of ['A', 'B', 'C']) {
        await page.goto(`${주소}?look=${결}`, { waitUntil: 'load' });
        await 열림기다리기(page);
        const 파일 = path.join(출력, `${v.이름}_${결}_입구.png`);
        await page.screenshot({ path: 파일 });
        결과.push({ 화면: v.이름, 결, 파일, ...(await 재기(page)) });
      }

      for (const 구역 of ['work', 'village']) {
        await page.goto(`${주소}?look=A`, { waitUntil: 'load' });
        await 열림기다리기(page);
        await page.click(`#lands button[data-land="${구역}"]`);
        await page.waitForTimeout(700);
        await 열림기다리기(page);
        const 파일 = path.join(출력, `${v.이름}_A_${구역}.png`);
        await page.screenshot({ path: 파일 });
        결과.push({ 화면: v.이름, 결: 'A', 구역, 파일, ...(await 재기(page)) });
      }

      // 캐릭터 인사: 처음 화면 가운데 아래(노야 자리)를 누르면 이름 말풍선이 떠야 한다
      await page.goto(`${주소}?look=A`, { waitUntil: 'load' });
      await 열림기다리기(page);
      const 자리 = await page.evaluate(() => [innerWidth / 2, innerHeight * (innerWidth > 760 ? 0.66 : 0.62)]);
      if (v.hasTouch) await page.touchscreen.tap(자리[0], 자리[1]); else await page.mouse.click(자리[0], 자리[1]);
      await page.waitForTimeout(500);
      const 말풍선 = await page.evaluate(() => [...document.querySelectorAll('.bubble')].filter((b) => getComputedStyle(b).opacity !== '0' && !b.hidden).map((b) => b.textContent.trim()));
      const 인사파일 = path.join(출력, `${v.이름}_A_인사.png`);
      await page.screenshot({ path: 인사파일 });
      결과.push({ 화면: v.이름, 결: 'A', 인사: 말풍선, 파일: 인사파일 });

      // 시안 설명 쪽은 너비 미디어 질의만 쓰므로 모바일 흉내 없이 1배로 찍는다(모바일 흉내의 긴 쪽 전체 캡처가 앞부분을 되풀이해 찍었다)
      const 설명ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: 1 });
      const 설명쪽 = await 설명ctx.newPage();
      설명쪽.on('console', (m) => { if (m.type() === 'error') 오류.push(`설명 ${m.type()}: ${m.text().slice(0, 300)}`); });
      설명쪽.on('response', (r) => { if (r.status() >= 400) 오류.push(`설명 ${r.status()}: ${r.url()}`); });
      await 설명쪽.goto(`${주소}brief.html`, { waitUntil: 'load' });
      await 설명쪽.evaluate(async () => { for (const i of document.images) i.loading = 'eager'; await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); });
      await 설명쪽.waitForTimeout(400);
      const 설명파일 = path.join(출력, `${v.이름}_설명.png`);
      await 설명쪽.screenshot({ path: 설명파일, fullPage: true });
      // 전체 캡처는 높이 8192px을 넘으면 앞부분을 되풀이해 찍으므로(그림 한 장의 최대 크기), 끝부분은 내려가서 따로 찍는다
      await 설명쪽.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await 설명쪽.waitForTimeout(200);
      await 설명쪽.screenshot({ path: path.join(출력, `${v.이름}_설명_끝.png`) });
      const 설명 = await 설명쪽.evaluate(() => ({
        넘침: Math.round(document.documentElement.scrollWidth - (window.visualViewport ? visualViewport.width : innerWidth)),
        높이: document.documentElement.scrollHeight,
        안뜬그림: [...document.images].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.getAttribute('src'))
      }));
      결과.push({ 화면: v.이름, 쪽: '설명', 파일: 설명파일, ...설명 });
      결과.push({ 화면: v.이름, 오류 });
      await 설명ctx.close();
      await ctx.close();
    }
  } finally {
    await 닫기(browser);
  }
  fs.writeFileSync(path.join(출력, '결과.json'), JSON.stringify(결과, null, 2));
  console.log(JSON.stringify(결과, null, 2));
});
