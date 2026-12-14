'use strict';
/* SYNK PARK 시안 화면 캡처(2026-12-12)
 * 1440×900과 390×844에서 입구(12-13부터 볕 드는 공원 한 결), 구역 안내판과 되돌리기, 캐릭터 인사, 바로 가기 창과 메뉴, 시안 설명 쪽을 찍고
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
  // 폰은 실제 폰처럼 4K만 받는다(park.mjs bigTextureOK) — 사용자 에이전트까지 폰으로 흉내 내야 증거가 폰 화면과 같다(12-13 Fable 검수)
  { 이름: '390', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, 폰: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' }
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
      const ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: v.deviceScaleFactor, isMobile: !!v.isMobile, hasTouch: !!v.hasTouch, ...(v.userAgent ? { userAgent: v.userAgent } : {}) });
      const page = await ctx.newPage();
      const 오류 = [];
      page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') 오류.push(`${m.type()}: ${m.text().slice(0, 300)}`); });
      page.on('pageerror', (e) => 오류.push(`pageerror: ${e.message}`));
      page.on('requestfailed', (r) => 오류.push(`requestfailed: ${r.url()}`));
      page.on('response', (r) => { if (r.status() >= 400) 오류.push(`${r.status()}: ${r.url()}`); });

      for (const 결 of ['A']) {
        await page.goto(`${주소}?look=${결}`, { waitUntil: 'load' });
        await 열림기다리기(page);
        // 받쳐 주는 기기에서는 4K를 먼저 보인 뒤 8K로 바꾼다. 바뀐 뒤를 찍되, 못 바뀌어도 4K 그대로 찍는다. 폰은 잠깐 기다려 4K에 머무는지 본다
        const 큰그림 = v.폰
          ? await page.waitForTimeout(2500).then(() => page.evaluate(() => document.documentElement.dataset.tex === 'hi'))
          : await page.waitForFunction(() => document.documentElement.dataset.tex === 'hi', null, { timeout: 45000 }).then(() => true, () => false);
        if (v.폰 && 큰그림) 오류.push('폰 흉내에서 큰 그림(8K)을 받았다 — park.mjs bigTextureOK를 본다');
        const 파일 = path.join(출력, `${v.이름}_${결}_입구.png`);
        await page.screenshot({ path: 파일 });
        결과.push({ 화면: v.이름, 결, 큰그림, 파일, ...(await 재기(page)) });
      }

      for (const 구역 of ['work', 'village']) {
        await page.goto(`${주소}?look=A`, { waitUntil: 'load' });
        await 열림기다리기(page);
        await page.click(`#lands button[data-land="${구역}"]`);
        // 되돌리기 알림은 6초 뒤 닫힌다. 컴퓨터가 바빠 기다리고 찍는 데 그보다 오래 걸리면 단추를 누르기 전에 닫혔다(12-13 qa13).
        // 사람이 알림에 손을 올린 것처럼 닫힘 시계를 멈춘다(park.mjs가 pointerenter에서 멈춘다)
        await page.evaluate(() => { const t = document.getElementById('toast'); if (!t.hidden) t.dispatchEvent(new PointerEvent('pointerenter')); });
        await page.waitForTimeout(700);
        await 열림기다리기(page);
        // 안내판 사진이 다 뜬 뒤에 찍는다(빈 틀을 찍은 판이 있었다, 12-14 qa16)
        await page.waitForFunction(() => [...document.querySelectorAll('#card img')].every((i) => i.complete && i.naturalWidth), null, { timeout: 8000 }).catch(() => 오류.push(`${구역} 안내판 사진이 8초 안에 다 뜨지 않았다`));
        const 파일 = path.join(출력, `${v.이름}_A_${구역}.png`);
        await page.screenshot({ path: 파일 });
        // 구역을 옮기면 「되돌리기」가 붙은 알림이 뜨고, 일터 거리에서는 장면 속 가게 간판이 보여야 한다
        const 옮김 = await page.evaluate(() => ({
          알림: document.getElementById('toast').hidden ? null : document.getElementById('toast-text').textContent,
          되돌리기단추: !document.getElementById('toast-undo').hidden,
          간판: [...document.querySelectorAll('.shop')].filter((s) => !s.hidden).map((s) => s.textContent.trim())
        }));
        let 되돌림 = null;
        if (옮김.되돌리기단추) {
          await page.click('#toast-undo');
          await page.waitForTimeout(700);
          await 열림기다리기(page);
          되돌림 = await page.evaluate(() => ({
            안내판닫힘: document.getElementById('card').hidden,
            지금구역: [...document.querySelectorAll('#lands button')].filter((b) => b.hasAttribute('aria-current')).map((b) => `${b.textContent.trim()}:${b.getAttribute('aria-current')}`)
          }));
        }
        결과.push({ 화면: v.이름, 결: 'A', 구역, 파일, ...옮김, 되돌림, ...(await 재기(page)) });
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

      // 바로 가기 창(Ctrl K)은 넓은 화면에서, 누른 것에 맞는 메뉴는 오른쪽 클릭(폰은 길게 누르기)으로 연다
      await page.goto(`${주소}?look=A`, { waitUntil: 'load' });
      await 열림기다리기(page);
      if (!v.폰) {
        await page.keyboard.press('Control+K');
        await page.waitForTimeout(250);
        await page.keyboard.type('일터');
        await page.waitForTimeout(250);
        const 창 = await page.evaluate(() => ({
          열림: !document.getElementById('palette').hidden,
          초점: document.activeElement.id,
          항목: [...document.querySelectorAll('.palette-item')].map((i) => i.firstChild.textContent.trim()),
          고른것: document.querySelector('.palette-item[aria-selected="true"]')?.firstChild.textContent.trim() || null
        }));
        const 창파일 = path.join(출력, `${v.이름}_A_바로가기.png`);
        await page.screenshot({ path: 창파일 });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);
        결과.push({ 화면: v.이름, 결: 'A', 바로가기: 창, 닫힘: await page.evaluate(() => document.getElementById('palette').hidden), 파일: 창파일 });
      }
      const 메뉴자리 = await page.evaluate(() => [innerWidth / 2, innerHeight * (innerWidth > 760 ? 0.66 : 0.62)]);
      if (v.hasTouch) {
        // 길게 누르기: 손가락을 0.75초 대고 있다가 뗀다. 뗀 손가락이 인사로 이어지면 안 된다
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 메뉴자리[0], y: 메뉴자리[1] }] });
        await page.waitForTimeout(750);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await page.mouse.click(메뉴자리[0], 메뉴자리[1], { button: 'right' });
      }
      await page.waitForTimeout(350);
      const 메뉴 = await page.evaluate(() => {
        const m = document.getElementById('menu'), b = document.getElementById('bubble');
        return { 항목: m.hidden ? null : [...m.children].map((c) => c.textContent.trim()), 인사뜸: !b.hidden && getComputedStyle(b).opacity !== '0' };
      });
      const 메뉴파일 = path.join(출력, `${v.이름}_A_메뉴.png`);
      await page.screenshot({ path: 메뉴파일 });
      결과.push({ 화면: v.이름, 결: 'A', 메뉴, 파일: 메뉴파일 });

      // 시안 설명 쪽은 너비 미디어 질의만 쓰므로 모바일 흉내 없이 1배로 찍는다(모바일 흉내의 긴 쪽 전체 캡처가 앞부분을 되풀이해 찍었다)
      const 설명ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: 1 });
      const 설명쪽 = await 설명ctx.newPage();
      설명쪽.on('console', (m) => { if (m.type() === 'error') 오류.push(`설명 ${m.type()}: ${m.text().slice(0, 300)}`); });
      설명쪽.on('response', (r) => { if (r.status() >= 400) 오류.push(`설명 ${r.status()}: ${r.url()}`); });
      await 설명쪽.goto(`${주소}brief.html`, { waitUntil: 'load' });
      await 설명쪽.evaluate(async () => { for (const i of document.images) i.loading = 'eager'; await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); });
      // 지도와 배웅 사진은 뜬 뒤 0.6초에 걸쳐 나타나므로(brief.css img.is-wait) 다 나타난 뒤에 찍는다
      await 설명쪽.waitForTimeout(900);
      const 설명파일 = path.join(출력, `${v.이름}_설명.png`);
      await 설명쪽.screenshot({ path: 설명파일, fullPage: true });
      await 설명쪽.screenshot({ path: path.join(출력, `${v.이름}_설명_첫화면.png`) });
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
