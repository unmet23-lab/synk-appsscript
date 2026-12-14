#!/usr/bin/env node
// PATH 「내 길」 세 겉 시안을 1440과 390에서 하나씩 눌러 본다(2026-12-14 저녁).
//   node docs/디자인/PATH_클라이언트_20261214/내길_시험.mjs [http://127.0.0.1:5411] [--찍기]
// 미리 보기 서버(미리보기.cjs 5411)가 떠 있어야 한다. --찍기를 주면 캡처/내길_* 그림도 새로 찍는다.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const base = (process.argv.find((a) => a.startsWith('http')) || 'http://127.0.0.1:5411') + '/docs/디자인/PATH_클라이언트_20261214/내길.html?shot';
const shoot = process.argv.includes('--찍기');
const OUT = path.join(HERE, '캡처');
let pass = 0, fail = 0;
const ok = (c, msg) => { c ? pass++ : (fail++, console.log('  실패:', msg)); };

const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const [w, h, s] of [[1440, 900, 1], [390, 844, 2]]) {
    const phone = w < 500;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: s, isMobile: phone, hasTouch: phone });
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(String(e)));
    p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    for (const k of ['a', 'b', 'c']) {
      const tag = `${k} ${w}`;
      await p.goto(`${base}#${k}`, { waitUntil: 'networkidle' });
      await p.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => (i.loading = 'eager', i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; })))); });
      await p.waitForTimeout(500);
      const st = () => p.evaluate(() => ({
        left: document.querySelector('[data-left]')?.textContent, bar: document.querySelector('[data-bar]')?.style.width,
        on: document.querySelector('[data-ph].on')?.dataset.ph, toast: document.querySelector('#toast.on')?.textContent || '',
        done: [...document.querySelectorAll('.doc.done')].length, open: document.querySelector('.doc.open')?.dataset.doc || '',
        cap: (document.querySelector('[data-cap] h2') || document.querySelector('[data-cap2] h2'))?.textContent,
      }));
      // 틀: 업무 도구 틀이 없는지(왼쪽 메뉴, 검색창 머리, 상태줄)
      const frame = await p.evaluate(() => ({ side: !!document.querySelector('aside.side, .side'), find: !!document.querySelector('.find'), foot: !!document.querySelector('.foot'), over: document.documentElement.scrollWidth }));
      ok(!frame.side && !frame.find && !frame.foot, `${tag}: 업무 도구 틀이 남았다 ${JSON.stringify(frame)}`);
      ok(frame.over <= w, `${tag}: 가로로 넘친다 ${frame.over}`);
      let a = await st();
      ok(a.left === '7개 가운데 5개 남았어요' && a.done === 2, `${tag}: 처음 서류 수 ${a.left} ${a.done}`);
      ok(a.on === '1' && a.cap === '원서와 서류', `${tag}: 처음 사진이 지금 단계가 아니다 ${a.on} ${a.cap}`);
      // 서류 챙기기 → 수와 막대가 그 자리에서 바뀌고 되돌리기 알림
      const first = p.locator('.doc:not(.done) .ck').first();
      await first.scrollIntoViewIfNeeded(); await first.click();
      a = await st();
      ok(a.left === '7개 가운데 4개 남았어요' && a.done === 3 && /챙겼어요/.test(a.toast) && /되돌리기/.test(a.toast), `${tag}: 챙기기 뒤 ${JSON.stringify(a)}`);
      await p.keyboard.press('Control+z');
      a = await st();
      ok(a.left === '7개 가운데 5개 남았어요' && a.done === 2, `${tag}: Ctrl Z 뒤 ${a.left}`);
      // 챙긴 서류는 목록 끝 한 줄로 접혀 있다가 누르면 펼쳐진다
      const vis = () => p.evaluate(() => ({ tucked: [...document.querySelectorAll('.doc.tuck')].filter((x) => x.getClientRects().length).length, sum: document.querySelector('[data-tuckn]')?.textContent, more: document.querySelector('[data-act="tuck"] small')?.textContent }));
      let t = await vis();
      ok(t.tucked === 0 && t.sum === '챙긴 서류 2개' && t.more === '보기', `${tag}: 챙긴 서류가 접혀 있지 않다 ${JSON.stringify(t)}`);
      const sumBtn = p.locator('[data-act="tuck"]');
      await sumBtn.scrollIntoViewIfNeeded(); await sumBtn.click();
      t = await vis();
      ok(t.tucked === 2 && t.more === '접기', `${tag}: 챙긴 서류 펼치기 ${JSON.stringify(t)}`);
      await sumBtn.click();
      // 서류 자세히 열고 Esc로 닫기
      const row = p.locator('.doc .doc-row').nth(1);
      await row.click();
      a = await st();
      ok(!!a.open, `${tag}: 서류 자세히가 안 열린다`);
      const srcLink = await p.locator('.doc.open .src a').count();
      ok(srcLink === 1, `${tag}: 자세히에 모집요강 원문 링크가 없다`);
      if (shoot && k === 'a' && !phone) fs.writeFileSync(path.join(OUT, `내길_A_자세히_${w}.jpg`), await p.screenshot({ type: 'jpeg', quality: 86 }));
      await p.keyboard.press('Escape');
      a = await st();
      ok(!a.open, `${tag}: Esc로 안 닫힌다`);
      // 다섯 걸음: 누르면 사진과 글이 그 걸음으로, Esc면 지금 단계로
      if (phone && k !== 'b') {
        // 휴대폰 A와 C: 걸음 칸 대신 사진 위 진행선. 사진 오른쪽을 두 번 누르면 3번째 걸음
        const ph = p.locator('[data-photo]');
        const bb = await ph.boundingBox();
        for (let n = 0; n < 2; n++) await ph.tap({ position: { x: bb.width * 0.85, y: bb.height * 0.35 } });
        a = await st();
        const seg = await p.evaluate(() => document.querySelector('[data-seg].peek')?.dataset.seg);
        ok(a.on === '3' && a.cap === '도착 첫 72시간' && seg === '3', `${tag}: 사진 눌러 넘기기 뒤 ${a.on} ${a.cap} ${seg}`);
        await ph.tap({ position: { x: bb.width * 0.15, y: bb.height * 0.35 } });
        a = await st(); ok(a.on === '2', `${tag}: 사진 왼쪽 누르면 앞 걸음 ${a.on}`);
        const route = await p.evaluate(() => [...document.querySelectorAll('[data-stop]')].some((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden'));
        ok(!route, `${tag}: 휴대폰에 걸음 칸이 남았다`);
      } else {
        const stop = p.locator('[data-stop="3"]');
        await stop.scrollIntoViewIfNeeded(); await stop.click();
        a = await st();
        ok(a.on === '3' && a.cap === '도착 첫 72시간', `${tag}: 걸음 누르기 뒤 ${a.on} ${a.cap}`);
      }
      if (shoot && !phone) { await p.mouse.move(5, 5); await p.waitForTimeout(500); fs.writeFileSync(path.join(OUT, `내길_${k.toUpperCase()}_도착_${w}.jpg`), await p.screenshot({ type: 'jpeg', quality: 86 })); }
      await p.keyboard.press('Escape');
      a = await st();
      ok(a.on === '1', `${tag}: Esc 뒤 지금 단계로 안 돌아온다 ${a.on}`);
      if (!phone) {
        // 손 올리면 미리 보기, 떠나면 돌아오기
        await p.locator('[data-stop="2"]').hover(); await p.waitForTimeout(80);
        a = await st(); ok(a.on === '2', `${tag}: 손 올림 미리 보기 ${a.on}`);
        await p.mouse.move(300, 200); await p.waitForTimeout(80);
        a = await st(); ok(a.on === '1', `${tag}: 손 뗀 뒤 ${a.on}`);
        // 오른쪽 클릭 메뉴
        await p.locator('.doc .doc-row').first().click({ button: 'right' });
        const menu = await p.evaluate(() => [...document.querySelectorAll('#menu.on button span')].map((x) => x.textContent));
        ok(menu.includes('챙겼어요') || menu.includes('챙긴 표시 풀기'), `${tag}: 오른쪽 클릭 메뉴 ${menu}`);
        await p.keyboard.press('Escape');
        // 키보드: J로 서류에 들어가 X로 챙기기
        await p.locator('body').click({ position: { x: 3, y: h - 3 } });
        await p.keyboard.press('j'); await p.keyboard.press('x');
        a = await st(); ok(a.done === 3 || a.done === 1, `${tag}: J, X로 챙기기 ${a.done}`);
        await p.keyboard.press('Control+z');
        // 찾기
        await p.keyboard.press('Control+k');
        await p.keyboard.type('여권');
        const res = await p.evaluate(() => [...document.querySelectorAll('#cmd.on .it span')].map((x) => x.textContent));
        ok(res.some((x) => x.includes('여권')), `${tag}: 찾기 결과 ${res}`);
        await p.keyboard.press('Escape');
        // 물음표: 단축키 안내
        await p.keyboard.press('?');
        ok(await p.evaluate(() => document.querySelector('#keys').classList.contains('on')), `${tag}: ? 단축키 안내`);
        await p.keyboard.press('Escape');
      }
      if (shoot) {
        // 첫 화면은 새 쪽에서 찍는다: 같은 쪽에서 #만 바꾸면 다시 읽지 않아 시험 중 고른 걸음과 초점이 그대로 찍힌다(12-14)
        const q = await ctx.newPage();
        await q.goto(`${base}#${k}`, { waitUntil: 'networkidle' });
        await q.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => (i.loading = 'eager', i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; })))); });
        await q.waitForTimeout(500);
        fs.writeFileSync(path.join(OUT, `내길_${k.toUpperCase()}_${w}.jpg`), await q.screenshot({ type: 'jpeg', quality: 86 }));
        await q.close();
      }
    }
    ok(!errs.length, `${w}: 콘솔 오류 ${errs.join(' | ')}`);
    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log(`내 길 세 겉 시험: ${pass}개 통과, ${fail}개 실패`);
process.exit(fail ? 1 : 0);
