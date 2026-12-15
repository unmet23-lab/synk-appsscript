#!/usr/bin/env node
// PATH 앱 C 겉 시안의 일곱 화면을 1440과 390에서 하나씩 눌러 본다(2026-12-14 밤).
//   node docs/디자인/PATH_클라이언트_20261214/앱C_시험.mjs [http://127.0.0.1:5411] [--찍기]
// 미리 보기 서버(미리보기.cjs 5411)가 떠 있어야 한다. --찍기를 주면 캡처/앱C_* 그림도 새로 찍는다.
// 일자리 화면은 공개 앱과 같은 길로 실제 공고를 받으므로 인터넷이 있어야 끝까지 본다(못 받으면 실패 안내가 보이는지만 본다).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { 화면시험, 닫기 } = require('../../../tools/lib/화면시험.cjs');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const base = (process.argv.find((a) => a.startsWith('http')) || 'http://127.0.0.1:5411') + '/docs/디자인/PATH_클라이언트_20261214/앱C.html?shot';
const shoot = process.argv.includes('--찍기');
const OUT = path.join(HERE, '캡처');
const NAME = { today: '내길', programs: '대학', docs: '서류', practice: '연습', settle: '정착', jobs: '일자리', ask: '물어보기' };
let pass = 0, fail = 0;
const ok = (c, msg) => { c ? pass++ : (fail++, console.log('  실패:', msg)); };
// 캡처 폴더의 그림은 다른 프로그램(검사, git)이 잠깐 붙잡을 때가 있어 몇 번 다시 쓴다(12-15 Windows에서 open UNKNOWN -4094)
async function saveShot(f, buf) {
  for (let i = 0; ; i++) {
    try { fs.writeFileSync(f, buf); return; } catch (e) { if (i >= 8) throw e; await new Promise((r) => setTimeout(r, 500)); }
  }
}

async function settled(p) {
  await p.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => (i.loading = 'eager', i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; })))); });
  await p.waitForTimeout(450);
}
async function open(p, v) { await p.goto(`${base}#/${v}`, { waitUntil: 'networkidle' }); await settled(p); }
// 주소가 바뀌는 누르기(장면 고르기, ← →)는 다시 그려질 때까지 기다린다
const waitPh = (p, k) => p.waitForFunction((x) => document.querySelector('#stage img.on')?.dataset.ph === x, k, { timeout: 3000 }).catch(() => {});
const st = (p) => p.evaluate(() => ({
  view: document.body.dataset.view, ph: document.querySelector('#stage img.on')?.dataset.ph,
  cap: document.querySelector('#cap h2')?.childNodes[0]?.textContent || '', toast: document.querySelector('#toast.on')?.textContent || '',
  title: document.querySelector('#pane .title')?.childNodes[0]?.textContent || '', open: document.querySelector('.item.open')?.dataset.row || '',
  wide: document.querySelector('#pane').classList.contains('wide'),
}));
// 겉: 업무 도구 틀이 없고, 가로로 넘치지 않고, 넓은 화면에서는 사진 글과 아래 띠가 떠 있는 판에 가리지 않는다
async function frame(p, tag, w, phone) {
  const f = await p.evaluate(() => {
    const r = (s) => document.querySelector(s)?.getBoundingClientRect();
    const cap = r('#cap'), pane = r('#pane'), strip = r('#strip');
    const stripOn = !!document.querySelector('#strip')?.children.length;
    const cut = [...document.querySelectorAll('#pane .btn, #dock .btn, .tabs button, .seg button')].filter((b) => b.getClientRects().length && b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent.trim());
    return { side: !!document.querySelector('aside.side, .side, .find, .foot'), over: Math.max(document.documentElement.scrollWidth, Math.ceil(visualViewport.width)),
      capR: cap?.right, capB: cap?.bottom, paneL: pane?.left, stripT: stripOn ? strip?.top : null, cut };
  });
  ok(!f.side, `${tag}: 업무 도구 틀이 남았다`);
  ok(f.over <= w, `${tag}: 가로로 넘친다 ${f.over}`);
  ok(!f.cut.length, `${tag}: 글이 잘린 단추 ${f.cut.join(', ')}`);
  if (!phone) {
    ok(f.capR <= f.paneL - 16, `${tag}: 사진 글이 판에 닿는다 ${Math.round(f.capR)} ${Math.round(f.paneL)}`);
    if (f.stripT != null) ok(f.capB <= f.stripT - 12, `${tag}: 사진 글이 아래 띠에 닿는다 ${Math.round(f.capB)} ${Math.round(f.stripT)}`);
  }
}
// 화면 바꾸기는 주소(#)가 바뀐 뒤에 그려지므로, 그 화면이 그려질 때까지 기다린다
const nav = async (p, phone, v) => {
  if (!phone) await p.locator(`#nav [data-go="${v}"]`).click();
  else if (['today', 'programs', 'docs', 'practice'].includes(v)) await p.locator(`#tabbar [data-go="${v}"]`).click();
  else {
    await p.locator('#tabbar [data-act="more"]').click();
    await p.waitForTimeout(300);
    await p.locator(`#sheet [data-go="${v}"]`).click();
  }
  await p.waitForFunction((x) => document.body.dataset.view === x, v);
};

화면시험({ 분: 12 }, async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const [w, h, s] of [[1440, 900, 1], [390, 844, 2]]) {
      const phone = w < 500;
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: s, isMobile: phone, hasTouch: phone });
      const p = await ctx.newPage();
      const errs = [];
      p.on('pageerror', (e) => errs.push(String(e)));
      p.on('console', (m) => { if (m.type() === 'error' && !/synk-path|config\.json|Failed to load resource/.test(m.text())) errs.push(m.text()); });
      const click = async (sel) => { const l = p.locator(sel).first(); await l.scrollIntoViewIfNeeded(); await l.click(); };

      // ── 내 길 ──
      let tag = `내 길 ${w}`;
      await open(p, 'today');
      await frame(p, tag, w, phone);
      let a = await st(p);
      ok(a.ph === 'docs' && a.cap === '원서와 서류', `${tag}: 처음 사진이 지금 단계가 아니다 ${a.ph} ${a.cap}`);
      ok(await p.locator('[data-left]').textContent() === '7개 가운데 5개 남았어요', `${tag}: 처음 서류 수`);
      await click('.item.doc:not(.done) .ck');
      a = await st(p);
      ok(/챙겼어요\. 4개 남았어요/.test(a.toast) && /되돌리기/.test(a.toast), `${tag}: 챙기기 알림 ${a.toast}`);
      ok(await p.locator('[data-left]').textContent() === '7개 가운데 4개 남았어요', `${tag}: 챙긴 뒤 수`);
      await p.keyboard.press('Control+z');
      ok(await p.locator('[data-left]').textContent() === '7개 가운데 5개 남았어요', `${tag}: Ctrl Z 뒤 수`);
      if (phone) {
        const ph = p.locator('#stage'); const bb = await ph.boundingBox();
        for (let n = 0; n < 2; n++) await ph.tap({ position: { x: bb.width * 0.85, y: bb.height * 0.5 } });
        a = await st(p);
        ok(a.ph === 'airport' && a.cap === '도착 첫 72시간', `${tag}: 사진 눌러 넘기기 ${a.ph} ${a.cap}`);
        await ph.tap({ position: { x: bb.width * 0.15, y: bb.height * 0.5 } });
        ok((await st(p)).ph === 'interview', `${tag}: 사진 왼쪽 누르면 앞 걸음`);
      } else {
        await click('[data-stop="3"]');
        a = await st(p); ok(a.ph === 'airport' && a.cap === '도착 첫 72시간', `${tag}: 걸음 누르기 ${a.ph} ${a.cap}`);
        await p.keyboard.press('Escape');
        ok((await st(p)).ph === 'docs', `${tag}: Esc 뒤 지금 단계로`);
        await p.locator('[data-stop="2"]').hover(); await p.waitForTimeout(80);
        ok((await st(p)).ph === 'interview', `${tag}: 손 올려 미리 보기`);
        // 첫 걸음(대학 고르기)은 내가 고른 과정의 대학 캠퍼스 사진이다
        await p.locator('[data-stop="0"]').hover(); await p.waitForTimeout(80);
        ok((await st(p)).ph === 'uni-wku', `${tag}: 첫 걸음은 고른 대학의 캠퍼스 ${(await st(p)).ph}`);
        await p.mouse.move(300, 300); await p.waitForTimeout(80);
        ok((await st(p)).ph === 'docs', `${tag}: 손 뗀 뒤 돌아오기`);
        await p.locator('.item.doc .item-h').first().click({ button: 'right' });
        const menu = await p.evaluate(() => [...document.querySelectorAll('#menu.on button span')].map((x) => x.textContent));
        ok(menu.includes('챙겼어요') && menu.includes('공식 원문 열기'), `${tag}: 오른쪽 클릭 메뉴 ${menu}`);
        await p.keyboard.press('Escape');
        await p.mouse.click(300, 300);
        await p.keyboard.press('j'); await p.keyboard.press('x');
        ok(await p.locator('[data-left]').textContent() === '7개 가운데 4개 남았어요', `${tag}: J, X로 챙기기`);
        await p.keyboard.press('Control+z');
        await p.waitForTimeout(300); // 되돌리기로 판이 다시 그려진 뒤에 누른다
        await click('#cap .cap-go');
        ok((await st(p)).view === 'docs', `${tag}: 사진 글 단추로 서류 화면`);
        await p.keyboard.press('1');
        await p.waitForFunction(() => document.body.dataset.view === 'today', null, { timeout: 2000 }).catch(() => {}); // 주소가 바뀐 뒤 그려질 때까지
        ok((await st(p)).view === 'today', `${tag}: 숫자 1로 내 길`);
      }
      // 소식 줄은 그 자리에서 펼친다
      await click('.item.news .item-h');
      ok(await p.locator('.item.news.open .src a').count() === 1, `${tag}: 소식 자세히와 원문`);

      // ── 대학과 과정 ──
      tag = `대학 ${w}`;
      await nav(p, phone, 'programs');
      await p.waitForTimeout(450);
      await frame(p, tag, w, phone);
      a = await st(p);
      ok(a.view === 'programs' && a.ph === 'uni-wku' && a.cap === '원광대학교' && a.open === '', `${tag}: 처음 고른 과정(줄은 모두 접혀 있다, 사진은 원광대 실제 캠퍼스) ${JSON.stringify(a)}`);
      // 대학 사진 셋은 모두 읽혀 있다(실제 캠퍼스를 바탕으로 다시 뽑은 사진)
      ok(await p.evaluate(() => { const im = [...document.querySelectorAll('#stage img[data-ph^="uni-"]')]; return im.length === 3 && im.every((i) => i.complete && i.naturalWidth >= 1600); }), `${tag}: 대학 사진 셋이 읽혔다`);
      ok(await p.locator('.seg').count() === 0 && /^내 한국어능력시험 급수/.test(await p.locator('.cs-h').textContent()) && (await p.locator('.cond-say p').textContent()) === 'TOPIK 3급이면 다섯 과정 모두 급수가 맞아요.', `${tag}: 내 한국어는 맞는 과정 수를 말하는 한 문장`);
      // 목록 위에는 제목과 그 한 문장뿐(출처 줄, 시험 설명, 거르기 탭이 없다)이고, 줄은 등록금과 마감 두 칸에 비교 단추가 없다
      ok(await p.locator('#pane .over').evaluate((e) => !e.textContent.trim()) && await p.locator('#pane .tabs, #pane .cond-n, .item.prog .pk, .item.prog .item-h button').count() === 0, `${tag}: 목록 위가 가볍다`);
      ok(await p.locator('.item.prog .fee').count() === 5 && await p.locator('.item.prog .du').count() === 5 && await p.locator('.prog-h .ch').count() === 2 && await p.locator('.item.prog .chev').count() === 5 && await p.locator('.item.prog .lack').count() === 0, `${tag}: 등록금과 마감 두 칸, 칸 이름은 한 번, 조건이 맞으면 줄에 적지 않는다`);
      const al = await p.evaluate(() => { const r = (e) => Math.round(e.getBoundingClientRect().right); const u = (s) => [...new Set([...document.querySelectorAll(s)].map(r))]; return { fee: u('.item.prog .fee'), due: u('.item.prog .du'), ch: [...document.querySelectorAll('.prog-h .ch')].map(r) }; });
      ok(al.fee.length === 1 && al.due.length === 1 && al.fee[0] === al.ch[0] && al.due[0] === al.ch[1], `${tag}: 칸이 세로로 맞는다 ${JSON.stringify(al)}`);
      ok(await p.locator('.item.prog').count() === 5, `${tag}: 과정 다섯`);
      // 내가 고른 과정은 맨 위 「내가 고른 과정」 아래에 따로 있다
      ok(await p.locator('.item.prog').first().getAttribute('data-row') === 'wku-ug' && (await p.locator('.sub-h.first > span').first().textContent()).trim() === '내가 고른 과정' && /^다른 과정/.test((await p.locator('.sub-h:not(.first)').textContent()).trim()), `${tag}: 내가 고른 과정이 맨 위`);
      await click('.item.prog:not(.mine) .item-h');
      a = await st(p);
      ok(a.open && a.open !== 'wku-ug' && a.cap !== '원광대학교', `${tag}: 다른 과정을 열면 사진 글도 바뀐다 ${a.open} ${a.cap}`);
      ok(a.ph === `uni-${a.open.split('-')[0]}`, `${tag}: 다른 과정을 열면 사진도 그 대학 캠퍼스로 바뀐다 ${a.open} ${a.ph}`);
      const other = a.open;
      ok(await p.locator('.item.open .fit > div').count() === 3 && await p.locator('.item.open .src a').count() === 1, `${tag}: 자세히의 조건 맞춰 보기와 원문`);
      await click('[data-act="cond"]');
      ok(await p.locator('.seg button').count() === 8 && await p.locator('.cond .cond-n').count() === 1, `${tag}: 급수 바꾸기를 누르면 급수 고르기와 시험 설명이 열린다`);
      await click('[data-topik="1"]');
      ok(/TOPIK 1급으로 바꿨어요/.test((await st(p)).toast), `${tag}: 급수 바꾸기 알림`);
      const say1 = await p.locator('.cond-say').textContent(), miss1 = await p.locator('.item.prog.lack').count();
      ok(/곳만|아직 없어요/.test(say1) && miss1 > 0 && /필요$/.test((await p.locator('.item.prog.lack .sub b').first().textContent()).trim()), `${tag}: 급수가 모자란 과정은 줄에 적는다 ${say1} ${miss1}`);
      await p.keyboard.press('Control+z');
      ok(await p.locator('[data-topik="3"]').getAttribute('aria-pressed') === 'true', `${tag}: 급수 되돌리기`);
      ok(await p.locator('.item.prog.lack').count() === 0 && /모두/.test(await p.locator('.cond-say').textContent()), `${tag}: 급수에 따라 맞는 과정 수가 바뀐다`);
      await click('[data-act="cond"]');
      ok(await p.locator('.seg').count() === 0, `${tag}: 급수 고르기 접기`);
      // 비교: 비교에 넣기는 펼친 자세히의 단추와 X 키로 한다. 넣은 줄에는 작은 표시가 붙고, 둘을 고르면 판이 넓어지고 표가 나온다
      if ((await st(p)).open !== other) await click(`.item.prog[data-row="${other}"] .item-h`);
      await click(`.item.prog[data-row="${other}"] .item-more [data-act="pick"]`);
      ok(await p.locator(`.item.prog[data-row="${other}"] .pkd`).count() === 1, `${tag}: 비교에 넣은 줄 표시`);
      await p.locator('.item.prog[data-row="wku-ug"] .item-h').focus();
      await p.keyboard.press('x');
      ok(await p.locator('.item.prog[data-row="wku-ug"] .pkd').count() === 1, `${tag}: X 키로 비교에 넣기`);
      await click('#dock [data-act="compare"]');
      a = await st(p);
      ok(a.wide && await p.locator('.cmp thead th').count() === 3, `${tag}: 비교 표 ${a.wide}`);
      ok(/^uni-/.test(a.ph), `${tag}: 비교할 때 사진은 덜 드는 곳의 캠퍼스 ${a.ph}`);
      await p.waitForTimeout(400); // 판이 넓어지는 움직임이 끝난 뒤에 잰다
      await frame(p, `${tag} 나란히`, w, phone);
      ok(await p.locator('.cmp tr.key th').textContent() === '첫해 합계' && /만 원$/.test((await p.locator('.cmp tr.key td').first().textContent()).trim()), `${tag}: 비교 표 맨 위는 첫해 합계(만 원 꼴)`);
      ok(await p.locator('.cmp tr.grp').count() === 3 && /덜 들어요/.test(await p.locator('#cap p').textContent()), `${tag}: 표는 세 묶음, 사진 글은 얼마나 덜 드는지`);
      // 알림은 몇 초 뒤 사라지므로 찍을 때는 걷어 낸 화면을 찍는다
      if (shoot) { await p.evaluate(() => document.querySelector('#toast').classList.remove('on')); await p.waitForTimeout(300); await saveShot(path.join(OUT, `앱C_대학_나란히_${w}.jpg`), await p.screenshot({ type: 'jpeg', quality: 86 })); }
      await p.keyboard.press('Escape');
      ok(!(await st(p)).wide, `${tag}: Esc로 비교 닫기`);
      await click('#dock [data-act="pickclear"]');
      ok(await p.locator('#dock').isHidden(), `${tag}: 비우기`);
      // 다른 과정으로 내 길 바꾸기와 되돌리기
      await click(`.item.prog[data-row="${other}"] .item-h`);
      if (!(await st(p)).open) await click(`.item.prog[data-row="${other}"] .item-h`);
      await click('.item.open [data-act="choose"]');
      ok(/내 길을 바꿨어요/.test((await st(p)).toast), `${tag}: 과정 고르기 알림`);
      await p.keyboard.press('Control+z');
      await nav(p, phone, 'today');
      ok((await st(p)).title === '원광대학교', `${tag}: 되돌린 뒤 내 길 과정`);

      // ── 서류 ──
      tag = `서류 ${w}`;
      await nav(p, phone, 'docs');
      await p.waitForTimeout(450);
      await frame(p, tag, w, phone);
      a = await st(p);
      ok(a.ph === 'docsClose' && a.cap === '접수할 때 함께 내요' && await p.locator('section[data-grp]').count() === 3, `${tag}: 세 묶음 ${a.cap}`);
      ok((await p.locator('[data-count]').textContent()).startsWith('5') && (await p.locator('[data-count-what]').textContent()) === '남았어요', `${tag}: 남은 서류 크게`);
      // 기준선은 글 끝에 높이 0인 표시를 넣어 잰다(글자 상자의 아래 끝은 글자 크기마다 달라 기준선이 아니다)
      { const [n, w] = await p.evaluate(() => [document.querySelector('[data-count]'), document.querySelector('[data-count-what]')].map((e) => { const i = document.createElement('i'); i.style.cssText = 'display:inline-block;width:0;height:0'; e.append(i); const y = i.getBoundingClientRect().top; i.remove(); return y; }));
        ok(Math.abs(n - w) < 2, `${tag}: 큰 숫자와 「남았어요」가 한 기준선 ${Math.round(n)} ${Math.round(w)}`); }
      ok(await p.locator('section[data-grp="0"] .done-sum').count() === 1 && await p.locator('section[data-grp="0"] .item.doc.tuck').count() === 2, `${tag}: 챙긴 서류는 한 줄 아래로 접힌다`);
      const visaLeft = await p.locator('[data-gleft="2"]').textContent();
      await click('section[data-grp="2"] .item.doc:not(.done) .ck');
      ok(visaLeft !== await p.locator('[data-gleft="2"]').textContent(), `${tag}: 비자 서류 챙기면 그 묶음 수가 바뀐다`);
      await p.keyboard.press('Control+z');
      if (!phone) {
        await click('[data-stop="2"]');
        a = await st(p); ok(a.cap === '비자 신청 때 내요' && a.ph === 'visa', `${tag}: 묶음 띠 누르면 글과 사진이 비자로 ${a.cap} ${a.ph}`);
      }
      await click('section[data-grp="0"] .item.doc .item-h');
      ok(await p.locator('.item.open .src a').count() === 1 && await p.locator('.item.open dt').count() >= 1, `${tag}: 서류 자세히`);

      // ── 연습 ──
      tag = `연습 ${w}`;
      await nav(p, phone, 'practice');
      await p.waitForTimeout(450);
      await frame(p, tag, w, phone);
      a = await st(p);
      ok(a.ph === 'scene-interview' && a.cap === '입학 면접' && await p.locator('.scene-row').count() === 8, `${tag}: 처음 장면 ${a.ph} ${a.cap}`);
      ok(await p.locator('.qs li').count() >= 3, `${tag}: 면접 첫 질문`);
      await click('[data-scene="hotel"]');
      await waitPh(p, 'scene-hotel');
      a = await st(p);
      ok(a.ph === 'scene-hotel' && a.cap === '호텔 프런트' && /^https:\/\/synk\.im\//.test(await p.locator('#dock a').getAttribute('href')), `${tag}: 장면 고르기 ${a.ph}`);
      if (!phone) { await p.mouse.click(300, 300); await p.keyboard.press('ArrowRight'); await waitPh(p, 'scene-trade'); ok((await st(p)).ph === 'scene-trade', `${tag}: → 다음 장면`); }

      // ── 정착 ──
      tag = `정착 ${w}`;
      await nav(p, phone, 'settle');
      await p.waitForTimeout(450);
      await frame(p, tag, w, phone);
      a = await st(p);
      ok(a.view === 'settle' && a.ph === 'airport' && await p.locator('section[data-grp]').count() === 4, `${tag}: 네 묶음`);
      await p.locator('[data-arrive]').fill('2027-02-20');
      await p.locator('[data-arrive]').dispatchEvent('change');
      a = await st(p);
      ok(/도착으로 기한을 셌어요/.test(a.toast) && await p.locator('[data-count]').count() === 1, `${tag}: 도착 날짜 넣기 ${a.toast}`);
      ok(/2027년 2월 20일 토요일/.test(await p.locator('.dp b').textContent()), `${tag}: 도착 날짜를 큰 글로`);
      if (shoot) {
        await p.evaluate(() => { document.querySelector('#toast').classList.remove('on'); document.querySelector('#pane .scroll').scrollTop = 0; document.querySelector('#main').scrollTop = 0; });
        await p.waitForTimeout(400);
        await saveShot(path.join(OUT, `앱C_정착_날짜_${w}.jpg`), await p.screenshot({ type: 'jpeg', quality: 86 }));
      }
      await click('section[data-grp="1"] .item.doc .item-h');
      ok(await p.locator('.item.open dd b').count() >= 1, `${tag}: 법정 기한에 내 날짜와 남은 날`);
      await click('[data-act="arrive-clear"]');
      ok(await p.locator('[data-count]').count() === 0, `${tag}: 날짜 지우기`);

      // ── 일자리(실제 공고를 받는다) ──
      tag = `일자리 ${w}`;
      await nav(p, phone, 'jobs');
      await p.waitForFunction(() => !/받는 중/.test(document.querySelector('[data-jobs]')?.textContent || '받는 중'), null, { timeout: 20000 }).catch(() => {});
      await frame(p, tag, w, phone);
      const jobsN = await p.locator('.item.job').count();
      if (jobsN) {
        await click('.item.job .item-h');
        ok(/^https:\/\//.test(await p.locator('.item.job.open a.btn').getAttribute('href')), `${tag}: 원문 공고 링크`);
        await click('.item.job.open [data-act="save"]');
        ok(/저장했어요/.test((await st(p)).toast) && await p.locator('[data-jtab="saved"]').count() >= 1, `${tag}: 공고 저장`);
        await p.keyboard.press('Control+z');
        ok(await p.locator('.item.job .co').count() === jobsN && !(await p.locator('.item.job .jt').allTextContents()).some((x) => x.trim().startsWith('[')), `${tag}: 회사 줄과 대괄호 없는 공고 이름`);
        ok(await p.locator('.item.job a.jo[href^="https://"]').count() === jobsN, `${tag}: 줄마다 원문 단서`);
        const word = (await p.locator('.item.job .jt').first().textContent()).trim().split(/\s+/)[0];
        await p.locator('[data-jobq]').fill(word);
        const n2 = await p.locator('.item.job').count();
        ok(n2 >= 1 && n2 <= jobsN, `${tag}: 거르기 ${word} ${n2}/${jobsN}`);
        await p.locator('[data-jobq]').fill('');
      } else ok(await p.locator('[data-act="jobsretry"]').count() === 1, `${tag}: 공고를 못 받았을 때 다시 받기 단추`);

      // ── 물어보기 ──
      tag = `물어보기 ${w}`;
      await nav(p, phone, 'ask');
      await p.waitForTimeout(450);
      await frame(p, tag, w, phone);
      ok((await st(p)).ph === 'ask' && await p.locator('[data-askq]').count() === 4, `${tag}: 예시 넷`);
      await click('[data-askq]');
      ok(await p.locator('.ans .lead-hit').count() === 1 && await p.locator('.ans a[href^="http"]').count() >= 1, `${tag}: 가장 가까운 문장과 원문`);
      ok(/^원광대학교 학부 신입학은/.test(await p.locator('#askq').inputValue()) && await p.locator('.ans .aq').count() === 0, `${tag}: 예시의 「이 과정」은 고른 과정 이름으로, 질문을 다시 크게 쓰지 않는다`);
      ok(await p.locator('.lead-hit .hm .go a').count() === 1, `${tag}: 첫 근거 아래 누를 곳 줄`);
      ok(await p.locator('.ans .ai').count() === 0 && await p.locator('.ans .ai-line [data-act="me"]').count() === 1 && await p.locator('.more-hits:not([open])').count() <= 1 && !/가장 가까운/.test(await p.locator('.ans').textContent()), `${tag}: 다른 근거는 접고 AI 안내는 한 줄`);
      ok(await p.locator('[data-askpick]').count() === 0, `${tag}: 하나만 물었으면 기록을 따로 보이지 않는다`);
      await click(phone ? '.sos-go.in-pane' : '#strip .sos-go');
      ok(await p.locator('.sos a[href^="tel:"]').count() >= 6, `${tag}: 긴급 번호`);
      await p.keyboard.press('Escape');
      ok(await p.locator('.sos').count() === 0, `${tag}: Esc로 긴급 번호 닫기`);
      await p.locator('#askq').fill('외국에 있으면 면접은 어떻게 봐요?');
      await p.locator('#askq').press('Enter');
      ok(await p.locator('[data-askpick]').count() === 2, `${tag}: 칸에 써서 묻기`);

      // ── 찾기 ──
      if (!phone) {
        await p.mouse.click(300, 300);
        await p.keyboard.press('Control+k');
        await p.keyboard.type('여권');
        const res = await p.evaluate(() => [...document.querySelectorAll('#cmd.on .it span')].map((x) => x.textContent));
        ok(res.some((x) => x.includes('여권')) && res.at(-1).includes('물어보기'), `${tag}: 찾기 결과 ${res.slice(0, 3)} … ${res.at(-1)}`);
        await p.keyboard.press('Escape');
        await p.keyboard.press('?');
        ok(await p.evaluate(() => document.querySelector('#keys').classList.contains('on')), `${tag}: ? 단축키 안내`);
        await p.keyboard.press('Escape');
      }
      ok(!errs.length, `${w}: 콘솔 오류 ${errs.join(' | ')}`);

      if (shoot) {
        for (const v of Object.keys(NAME)) {
          const q = await ctx.newPage();
          await open(q, v);
          if (v === 'jobs') await q.waitForFunction(() => !/받는 중/.test(document.querySelector('[data-jobs]')?.textContent || '받는 중'), null, { timeout: 20000 }).catch(() => {});
          await saveShot(path.join(OUT, `앱C_${NAME[v]}_${w}.jpg`), await q.screenshot({ type: 'jpeg', quality: 86 }));
          if (v === 'ask') {
            await q.locator('[data-askq]').first().click(); await q.waitForTimeout(300);
            await q.evaluate(() => { document.querySelector('#main').scrollTop = 0; });
            await saveShot(path.join(OUT, `앱C_물어보기_답_${w}.jpg`), await q.screenshot({ type: 'jpeg', quality: 86 }));
          }
          await q.close();
        }
      }
      await ctx.close();
    }
  } finally {
    await 닫기(browser);
  }
  console.log(`PATH 앱 C 시험: ${pass}개 통과, ${fail}개 실패`);
  process.exitCode = fail ? 1 : 0;
});
