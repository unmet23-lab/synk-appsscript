// SYNK Filter 브라우저 확인
// 실행: node experiences/synk-filter/qa/verify.mjs [스크린샷 폴더]
// 1440px, 390px에서 목표 입력 → 고정 표본(가짜 메타 응답) 거르기 → 유용함 · 살리기 · 버리기 · 대본 · 복사 · 기록 남기기 · 기록 지우기를 돌리며
// 가로 넘침 0px, 콘솔 · 페이지 · 요청 오류 0건, 외부 요청 0건, 기기 음성 호출 0건, 기본 모드 localStorage 0바이트를 확인한다.
// r1 화면 고침: 열쇠말 · 빼 달라는 낱말 칸 이름표와 대비, 목표 고친 뒤 빈 넣기 재거르기, 고르기 창 취소 · Esc 탈출,
// early(EARLY_MS) 경로 뒤 상태 줄 · 진행 막대 소거, STORAGE_LOCKED 읽기 전용 잠금과 기록 모두 지우기 복구도 두 너비에서 확인한다.
// 브라우저는 CHROMIUM_PATH 또는 /usr/bin/chromium, 없으면 Playwright 기본.
import { chromium } from 'playwright';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import { createServer } from './serve.mjs';

const outDir = process.argv[2] || null;
if (outDir) mkdirSync(outDir, { recursive: true });
const exe = process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);

// Chromium 단일 소켓 경로 길이(유닉스 소켓 108바이트) 제한: TMPDIR이 길면 /tmp 아래 짧은 임시 폴더로 바꾼다.
let shortTmp = null;
if ((process.env.TMPDIR || '/tmp').length > 40) { shortTmp = mkdtempSync('/tmp/sfqa-'); process.env.TMPDIR = shortTmp; }

const server = createServer();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ executablePath: exe });

const problems = [];
const check = (cond, msg) => { if (!cond) problems.push(msg); };

// ── 고정 표본: 예약 도메인만, 합성 글 ──
const filler = '이번 발표는 업계 여러 팀이 함께 살핀 내용을 정리한 것으로, 실제 적용 범위와 일정은 회사 공지에서 확인할 수 있다고 담당자는 밝혔다. ';
const ARTICLES = {
  'https://news.example.com/billing/solio-api-open': { title: '구독 결제 API 공개, 유료 전환 도구 신청 시작', site: '예시 뉴스', body: ['솔리오 구독 전환을 높이려는 팀을 위한 새 결제 API가 공개되었습니다. 신청은 12월 12일까지 받습니다.', '구독 전환 도구는 무료 체험 뒤 유료 전환을 돕는 연동 기능을 담았습니다.', filler.repeat(5)] },
  'https://policy.example.test/ai-video-label-law': { title: 'AI 영상 표시 의무화 개정안 시행 예고', site: '정책 브리핑', body: ['AI 영상 표시 의무화 개정안이 12월 20일부터 시행됩니다. 위반 시 과징금이 부과됩니다.', 'AI 영상 정책 변화로 제작사는 표시 기준을 바꿔야 합니다.', filler.repeat(5)] },
  'https://research.example.com/subscription-conversion-survey': { title: '구독 서비스 유료 전환율 조사 보고서', site: '리서치 랩', body: ['구독 서비스 1,200곳을 조사한 보고서에 따르면 유료 전환율은 평균 4.2%였습니다.', '구독 전환 사례 연구는 첫 주 경험이 전환을 가른다고 정리했습니다.', filler.repeat(5)] },
  'https://invest.example.test/retail-risk-rule': { title: '개인 투자 리스크 관리 규제 강화 시행', site: '시장 노트', body: ['개인 투자자 리스크 관리 규제가 12월 15일부터 시행됩니다. 증권사는 위험 고지를 바꿔야 합니다.', '투자 리스크 관련 개정 내용은 공시 일정과 함께 공개되었습니다.', filler.repeat(5)] },
  'https://food.example.com/winter-soup-recipe': { title: '겨울 국물 요리 다섯 가지 소개', site: '푸드 매거진', body: ['겨울에 어울리는 국물 요리를 소개합니다. 무와 배추를 넣으면 맛이 깊어집니다.', '집에서 쉽게 끓이는 순서를 정리했습니다.', filler.repeat(5)] },
  'https://sports.example.test/league-final-recap': { title: '리그 결승전 다시 보기, 마지막 골 장면', site: '스포츠 데일리', body: ['어젯밤 결승전은 마지막 골로 승부가 갈렸습니다. 관중은 3만 명이 모였습니다.', '감독은 다음 시즌 준비를 시작한다고 말했습니다.', filler.repeat(5)] },
  'https://travel.example.com/island-trip-guide': { title: '섬 여행 준비물 정리', site: '여행 노트', body: ['섬 여행을 떠나기 전 챙길 준비물을 정리했습니다. 배 시간표를 먼저 확인하세요.', '날씨가 바뀌기 쉬워 겉옷을 챙기면 좋습니다.', filler.repeat(5)] },
};
const html = (a) => `<html><head><meta property="og:title" content="${a.title}"><meta property="og:site_name" content="${a.site}"><meta property="article:published_time" content="${new Date(Date.now() - 2 * 3600e3).toISOString()}"><meta name="author" content="기자"></head><body><article>${a.body.map((p) => `<p>${p}</p>`).join('')}</article></body></html>`;
const PAGES = Object.fromEntries(Object.entries(ARTICLES).map(([u, a]) => [u, html(a)]));
const DROP = [
  '결제 API 소식',
  'https://news.example.com/billing/solio-api-open?utm_source=kakao',
  'https://policy.example.test/ai-video-label-law',
  'https://research.example.com/subscription-conversion-survey',
  'https://invest.example.test/retail-risk-rule',
  'https://food.example.com/winter-soup-recipe',
  'https://sports.example.test/league-final-recap',
  'https://travel.example.com/island-trip-guide',
  'https://news.example.com/billing/solio-api-open',
  'http://169.254.169.254/latest/meta-data',
].join('\n');

const INIT = `
  window.__speak = 0; window.__utter = 0;
  if (window.speechSynthesis) { try { window.speechSynthesis.speak = function () { window.__speak += 1; }; } catch (e) {} }
  if (window.SpeechSynthesisUtterance) { const U = window.SpeechSynthesisUtterance; window.SpeechSynthesisUtterance = function (...a) { window.__utter += 1; return new U(...a); }; }
  const PAGES = ${JSON.stringify(PAGES)};
  const ok = (body) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
  window.__SYNK_FILTER_TEST__ = {
    fetchImpl: async (url, opts) => {
      if (opts && opts.credentials !== 'omit' && /filter-meta/.test(url)) throw new Error('credentials');
      if (/\\/filter\\/meta-token$/.test(url)) return ok({ token: 'qa-token', expiresAt: new Date(Date.now() + 3600e3).toISOString() });
      if (/\\/filter\\/meta$/.test(url)) {
        if (window.__HOLD_META) await new Promise((r) => { (window.__held = window.__held || []).push(r); });
        const { extractFeatures } = await import(new URL('./core/extract.mjs', location.href).href);
        const { urls } = JSON.parse(opts.body);
        const results = urls.map((u) => {
          const page = PAGES[u];
          if (!page) return { url: u, fetchState: 'unreadable', reasonCode: 'fetch_failed', errorCode: 'FETCH_FAILED' };
          const x = extractFeatures({ html: page, url: u, kind: 'url', now: Date.now() });
          return { url: u, displayUrl: u, fetchState: 'ok', urlVerdict: 'safe', reasonCode: null, sensitivity: x.sensitivity, finalUrl: u, canonicalUrl: x.canonicalUrl, siteName: x.siteName, title: x.title, publishedAt: x.publishedAt, lede: x.lede, features: x.features, errorCode: null };
        });
        return ok({ results });
      }
      return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
    },
  };
`;

async function overflow(page) {
  return page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth);
}
async function shot(page, name) {
  if (!outDir) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(outDir, `${name}.png`), fullPage: true });
}
const appear = (loc) => loc.waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false);
const storageKeys = (page) => page.evaluate(() => { const out = []; for (let i = 0; i < localStorage.length; i += 1) out.push(localStorage.key(i)); return out.sort(); });

// ── r1 화면 고침 확인 ──
// 대비: WCAG 2.x 상대 휘도. 이름표 글(.field-hint)은 4.5:1 이상, 자리 글(::placeholder)은 3:1 이상을 요구한다.
// 배경이 투명하면 조상으로 올라가 첫 불투명 배경을 쓰고, 반투명 글자색은 그 배경 위에 섞어 계산한다.
// el의 글자색(pseudo가 있으면 그 의사 요소) 대 실제 배경의 대비. 함수 그대로 넘긴다(페이지 CSP는 eval을 막음).
const contrastOf = (el, pseudo) => {
  const parse = (c) => { const m = String(c).match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  let bg = { r: 255, g: 255, b: 255, a: 1 };
  for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { bg = c; break; } }
  const fg = parse(getComputedStyle(el, pseudo || null).color);
  if (!fg) return 0;
  const mix = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const x = lum(mix); const y = lum(bg);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

async function openCtx(vp, { extraInit = '', clock = false } = {}) {
  const context = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 1 });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base.replace(/\/$/, '') });
  if (extraInit) await context.addInitScript(extraInit);
  await context.addInitScript(INIT);
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()} ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('requestfailed', (r) => errors.push(`요청 실패 ${r.url()}`));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:')) errors.push(`외부 요청 ${u}`); });
  page.on('dialog', (d) => d.accept());
  if (clock) await page.clock.install();
  await page.goto(base, { waitUntil: 'networkidle' });
  return { context, page, errors };
}
const R1_GOALS = [['솔리오 구독 전환 높이기', '구독 전환, 유료 전환'], ['AI 영상 정책 변화 대응', 'AI 영상, 정책'], ['개인 투자 리스크 관리', '투자, 리스크']];
async function fillR1Goals(page) {
  for (let i = 0; i < 3; i += 1) { await page.locator(`[data-goal="${i}"]`).fill(R1_GOALS[i][0]); await page.locator(`[data-goal-kw="${i}"]`).fill(R1_GOALS[i][1]); }
}
const R1_DROP = Object.keys(ARTICLES).join('\n');
const cardTitles = (page) => page.locator('[data-card] h3').allTextContents();
const progressWidth = (page) => page.locator('.progress i').evaluate((el) => el.style.width);
const statusText = (page) => page.locator('.status').textContent();

async function r1Checks(vp) {
  const t = `${vp.tag} r1`;

  // 1) 열쇠말 · 빼 달라는 낱말 칸: 보이는 이름표 + 자리 글, 대비
  {
    const { context, page, errors } = await openCtx(vp);
    await page.evaluate(() => document.fonts.ready);
    for (const [attr, label, hint] of [['data-goal-kw', '열쇠말', '포함할 열쇠말(쉼표 구분)'], ['data-goal-ex', '빼 달라는 낱말', '뺄 낱말(쉼표 구분)']]) {
      for (let i = 0; i < 3; i += 1) {
        const input = page.locator(`[${attr}="${i}"]`);
        check(await input.isVisible(), `${t}: ${attr}=${i} 칸 보임`);
        check((await input.getAttribute('placeholder')) === hint, `${t}: ${attr}=${i} 자리 글 "${await input.getAttribute('placeholder')}"`);
        check(((await input.getAttribute('aria-label')) || '').includes(label), `${t}: ${attr}=${i} aria-label`);
        const lab = input.locator('xpath=ancestor::label[1]//*[contains(@class,"field-hint")]');
        const labVisible = (await lab.count()) === 1 && (await lab.isVisible());
        check(labVisible, `${t}: ${attr}=${i} 보이는 이름표(.field-hint)`);
        if (labVisible) {
          check((await lab.textContent()) === label, `${t}: ${attr}=${i} 이름표 글 "${await lab.textContent()}"`);
          const labRatio = await lab.evaluate(contrastOf, '');
          check(labRatio >= 4.5, `${t}: ${attr}=${i} 이름표 대비 ${labRatio.toFixed(2)}:1 < 4.5:1`);
        }
        const phRatio = await input.evaluate(contrastOf, '::placeholder');
        check(phRatio >= 3, `${t}: ${attr}=${i} 자리 글 대비 ${phRatio.toFixed(2)}:1 < 3:1`);
        const box = await input.boundingBox();
        check(box && box.width >= 120 && box.x >= 0 && box.x + box.width <= vp.w, `${t}: ${attr}=${i} 칸 너비/위치 ${JSON.stringify(box)}`);
      }
    }
    await shot(page, `${vp.tag}-r1-1-labels`);

    // 세 번째 목표는 처음엔 표본과 무관한 목표로 둔다(투자 글은 카드가 되지 않아야 함). 2)에서 투자 목표로 고친다.
    await fillR1Goals(page);
    await page.locator('[data-goal="2"]').fill('사내 동호회 일정 정리');
    await page.locator('[data-goal-kw="2"]').fill('동호회, 모임 일정');
    await page.locator('[data-drop]').fill(R1_DROP);
    await page.getByRole('button', { name: '자료 던져 넣기' }).click();
    await page.waitForSelector('[data-head]');
    // 3) 고르기 창: 취소 단추와 Esc로 탈출, 배경 · 초점 남지 않음
    await page.locator('[data-act="drawer"]').click();
    const rescueSel = '[data-group="off_goal"] [data-act="rescue"], [data-group="over_cap"] [data-act="rescue"]';
    const dlg = page.locator('dialog.choose');
    for (const how of ['cancel', 'escape']) {
      const btn = page.locator(rescueSel).first();
      if (!(await btn.count())) { check(false, `${t}: 고르기 창을 열 살리기 단추 없음`); break; }
      const key = await btn.getAttribute('data-focus-key');
      await btn.click();
      const opened = await appear(page.locator('dialog.choose[open]'));
      check(opened, `${t}: 고르기 창 열림(${how})`);
      if (!opened) break;
      const box = await dlg.boundingBox();
      check(box && box.x >= 0 && box.x + box.width <= vp.w && box.y >= 0 && box.y + box.height <= vp.h, `${t}: 고르기 창이 화면 안 ${JSON.stringify(box)}`);
      const cancel = dlg.locator('[data-act="choose-cancel"]');
      check(await cancel.isVisible(), `${t}: 취소 단추 보임`);
      const cb = await cancel.boundingBox();
      check(cb && cb.y + cb.height <= vp.h && cb.height >= 24, `${t}: 취소 단추가 화면 안 ${JSON.stringify(cb)}`);
      if (how === 'escape') check(await dlg.evaluate((d) => d.contains(document.activeElement)), `${t}: 열린 창 안 초점`);
      if (how === 'cancel') { await shot(page, `${vp.tag}-r1-3-choose`); await cancel.click(); } else await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      check((await page.locator('dialog.choose[open]').count()) === 0, `${t}: ${how}로 창 닫힘`);
      const st = await page.evaluate(() => {
        const d = document.querySelector('dialog.choose');
        const a = document.activeElement;
        const hit = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
        return { modal: d.matches(':modal'), inDialog: d.contains(a), body: a === document.body || !a, key: a && a.getAttribute('data-focus-key'), hitDialog: !!(hit && d.contains(hit)) };
      });
      check(!st.modal && !st.hitDialog, `${t}: ${how} 뒤 배경 · 창 남음 ${JSON.stringify(st)}`);
      check(!st.inDialog && !st.body, `${t}: ${how} 뒤 초점이 문서로 돌아옴 ${JSON.stringify(st)}`);
      check(st.key === key, `${t}: ${how} 뒤 초점이 연 단추(${key})로 ${st.key}`);
      // 닫은 뒤 화면을 그대로 쓸 수 있다(버림함 단추가 눌림)
      await page.locator('[data-act="drawer"]').click({ timeout: 2000 }).catch(() => check(false, `${t}: ${how} 뒤 화면 누름 막힘`));
      await page.locator('[data-act="drawer"]').click({ timeout: 2000 }).catch(() => null);
    }
    await page.locator('[data-act="drawer"]').click();
    // 2) 목표 고친 뒤 빈 넣기로 다시 거르면 고친 목표가 반영된다
    const before = await cardTitles(page);
    check(before.length >= 1 && !before.some((x) => x.includes('투자')), `${t}: 고치기 전 투자 카드 없음 ${before}`);
    check((await page.locator('[data-drop]').inputValue()) === '', `${t}: 넣은 뒤 넣기 칸 비움`);
    await page.locator('[data-goal="2"]').fill(R1_GOALS[2][0]);
    await page.locator('[data-goal-kw="2"]').fill(R1_GOALS[2][1]);
    await page.getByRole('button', { name: '자료 던져 넣기' }).click();
    const reflected = await page.waitForFunction(() => [...document.querySelectorAll('[data-card] h3')].some((h) => h.textContent.includes('투자')), null, { timeout: 5000 }).then(() => true, () => false);
    const after = await cardTitles(page);
    check(reflected, `${t}: 빈 넣기 재거르기에 고친 목표 반영(투자 카드) ${after}`);
    // 목표를 하나만 남기면 다른 목표의 카드는 빠져야 한다
    await page.locator('[data-goal="0"]').fill('');
    await page.locator('[data-goal-kw="0"]').fill('');
    await page.locator('[data-goal="1"]').fill('');
    await page.locator('[data-goal-kw="1"]').fill('');
    await page.getByRole('button', { name: '자료 던져 넣기' }).click();
    const narrowed = await page.waitForFunction(() => { const hs = [...document.querySelectorAll('[data-card] h3')].map((h) => h.textContent); return hs.length > 0 && hs.every((x) => x.includes('투자')); }, null, { timeout: 5000 }).then(() => true, () => false);
    const only = await cardTitles(page);
    check(narrowed, `${t}: 목표를 줄이면 지운 목표의 카드가 빠짐 ${only}`);
    const head2 = await page.locator('[data-head]').innerText();
    const nums2 = (head2.match(/\d+/g) || []).map(Number);
    check(nums2.length === 3 && nums2[0] === nums2[1] + nums2[2] && nums2[2] === only.length, `${t}: 재거르기 머리줄 N = D + K "${head2}"`);
    check(!(await statusText(page)), `${t}: 재거르기 뒤 상태 줄 "${await statusText(page)}"`);
    check((await overflow(page)) <= 0, `${t}: 재거르기 뒤 가로 넘침`);
    await shot(page, `${vp.tag}-r1-2-regoal`);

    check(errors.length === 0, `${t}: 오류 ${errors.join(' | ')}`);
    await context.close();
  }

  // 4) early 경로: EARLY_MS(20초) 안에 링크 읽기가 끝나지 않으면 먼저 거르고, 늦게 끝나면 상태 줄 · 진행 막대를 비운다
  {
    const { context, page, errors } = await openCtx(vp, { extraInit: 'window.__HOLD_META = true;', clock: true });
    await fillR1Goals(page);
    await page.locator('[data-drop]').fill(`${R1_DROP}\n솔리오 구독 전환을 높이는 유료 전환 도구 신청이 12월 12일까지 열립니다. 구독 전환 팀은 오늘 신청 조건을 확인해 보세요.`);
    await page.getByRole('button', { name: '자료 던져 넣기' }).click();
    const held = await (async () => { for (let i = 0; i < 50; i += 1) { if (await page.evaluate(() => (window.__held || []).length > 0)) return true; await page.clock.runFor(100); } return false; })();
    check(held, `${t}: early 읽기 붙잡기`);
    const n = Object.keys(ARTICLES).length;
    check((await statusText(page)) === `링크 ${n}건 읽는 중`, `${t}: 읽는 중 상태 "${await statusText(page)}"`);
    await page.clock.runFor(21000);
    check((await page.locator('[data-head]').count()) === 0, `${t}: early 뒤 남긴 글이 없으면 빈 결과 문구를 띄우지 않음`);
    check((await statusText(page)) === `링크 ${n}건 읽는 중`, `${t}: early 뒤 읽는 중 상태 유지 "${await statusText(page)}"`);
    check(!(await page.locator('.btn-primary').isDisabled()), `${t}: early 뒤 던져 넣기 단추 돌아옴`);
    // 읽는 사이 메모를 더 넣으면 그 메모로 먼저 거르고, 읽는 중 표시는 끊기지 않는다
    await page.locator('[data-drop]').fill('솔리오 구독 전환을 높이는 유료 전환 도구 신청이 12월 12일까지 열립니다. 구독 전환 팀은 오늘 신청 조건을 확인해 보세요. 유료 전환 도구는 무료 체험 뒤 결제 단계에서 생기는 이탈을 줄이는 기능을 담았습니다.');
    await page.getByRole('button', { name: '자료 던져 넣기' }).click();
    await page.waitForSelector('[data-head]', { timeout: 5000 }).catch(() => null);
    check((await page.locator('[data-card]').count()) === 1, `${t}: 읽는 사이 넣은 메모로 먼저 거른 결과`);
    check((await statusText(page)) === `링크 ${n}건 읽는 중`, `${t}: 메모를 더 넣어도 읽는 중 상태 유지 "${await statusText(page)}"`);
    await shot(page, `${vp.tag}-r1-4-early`);
    await page.evaluate(() => { window.__HOLD_META = false; for (const r of window.__held.splice(0)) r(); });
    let cleared = false;
    for (let i = 0; i < 50 && !cleared; i += 1) {
      await page.clock.runFor(100);
      cleared = (await statusText(page)) === '' && ['0', '0px', '0%', ''].includes(await progressWidth(page)) && (await page.locator('[data-card] h3').count()) > 0;
    }
    check((await statusText(page)) === '', `${t}: 읽기 끝난 뒤 상태 줄 소거 "${await statusText(page)}"`);
    check(['0', '0px', '0%', ''].includes(await progressWidth(page)), `${t}: 읽기 끝난 뒤 진행 막대 소거 "${await progressWidth(page)}"`);
    const titles = await cardTitles(page);
    check(titles.some((x) => Object.values(ARTICLES).some((a) => a.title === x)), `${t}: 늦게 읽은 링크로 다시 거름 ${titles}`);
    check(errors.length === 0, `${t}: early 오류 ${errors.join(' | ')}`);
    await shot(page, `${vp.tag}-r1-5-early-done`);
    await context.close();
  }

  // 5) STORAGE_LOCKED: 손상된 synk.filter.v1.meta → 읽기 전용 잠금, 기록 모두 지우기로 복구, 다른 체험 열쇠 무훼손
  {
    const seed = "try { localStorage.setItem('synk.filter.v1.meta', '{not json'); localStorage.setItem('synk-think:v1:weekly', '{\"keep\":1}'); } catch (e) {}";
    const { context, page, errors } = await openCtx(vp, { extraInit: seed });
    const LOCKED = '저장된 기록을 읽지 못해 지금은 보기만 할 수 있습니다. 기록 모두 지우기로 새로 시작할 수 있습니다.';
    check((await statusText(page)) === LOCKED, `${t}: 잠금 안내 "${await statusText(page)}"`);
    check(await page.locator('.status').isVisible(), `${t}: 잠금 안내 보임`);
    for (const sel of ['[data-drop]', '.btn-primary', '[data-goal="0"]', '[data-goal-kw="0"]', '[data-goal-ex="0"]', '[data-persist]', '[data-mine]', '[data-act="edit-goals"]']) {
      check(await page.locator(sel).isDisabled(), `${t}: 잠금 중 ${sel} 막힘`);
    }
    check(!(await page.locator('[data-act="wipe-foot"]').isDisabled()) && !(await page.locator('[data-act="wipe-top"]').isDisabled()), `${t}: 잠금 중 기록 모두 지우기 열림`);
    check((await page.evaluate(() => localStorage.getItem('synk.filter.v1.meta'))) === '{not json', `${t}: 잠금 중 손상 기록 덮어쓰지 않음`);
    check((await overflow(page)) <= 0, `${t}: 잠금 화면 가로 넘침`);
    await shot(page, `${vp.tag}-r1-6-locked`);
    await page.locator(vp.w < 720 ? '[data-act="wipe-top"]' : '[data-act="wipe-foot"]').click();
    const unlocked = await page.waitForFunction(() => !document.querySelector('[data-drop]').disabled, null, { timeout: 3000 }).then(() => true, () => false);
    check(unlocked, `${t}: 지운 뒤 잠금 풀림`);
    check((await statusText(page)) === '', `${t}: 지운 뒤 잠금 안내 사라짐 "${await statusText(page)}"`);
    for (const sel of ['[data-drop]', '.btn-primary', '[data-goal="0"]', '[data-persist]', '[data-mine]', '[data-act="edit-goals"]']) {
      check(!(await page.locator(sel).isDisabled()), `${t}: 지운 뒤 ${sel} 열림`);
    }
    const keys = await storageKeys(page);
    check(!keys.some((k) => k.startsWith('synk.filter')), `${t}: 지운 뒤 손상 Filter 열쇠 남음 ${keys}`);
    check((await page.evaluate(() => localStorage.getItem('synk-think:v1:weekly'))) === '{"keep":1}', `${t}: 잠금 지우기 뒤 다른 체험 열쇠 무훼손`);
    await fillR1Goals(page);
    await page.locator('[data-drop]').fill(R1_DROP);
    await page.getByRole('button', { name: '자료 던져 넣기' }).click();
    const usable = await page.waitForSelector('[data-card]', { timeout: 5000 }).then(() => true, () => false);
    check(usable, `${t}: 지운 뒤 거르기 동작`);
    if (usable) {
      const card = page.locator('[data-card]').first();
      await card.locator('[data-act="useful"]').click();
      await page.waitForTimeout(150);
      check((await page.locator(`[data-card="${await card.getAttribute('data-card')}"] [data-act="useful"]`).getAttribute('aria-pressed')) === 'true', `${t}: 지운 뒤 피드백 동작`);
    }
    check((await page.evaluate(() => localStorage.getItem('synk-think:v1:weekly'))) === '{"keep":1}', `${t}: 거른 뒤 다른 체험 열쇠 무훼손`);
    check(!(await storageKeys(page)).some((k) => k.startsWith('synk.filter')), `${t}: 복구 뒤 기본 모드 Filter 열쇠 0`);
    check(errors.length === 0, `${t}: 잠금 오류 ${errors.join(' | ')}`);
    await shot(page, `${vp.tag}-r1-7-unlocked`);
    await context.close();
  }
}

for (const vp of [{ w: 1440, h: 900, tag: '1440' }, { w: 390, h: 844, tag: '390' }]) {
  const context = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 1 });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base.replace(/\/$/, '') });
  await context.addInitScript(INIT);
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()} ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('requestfailed', (r) => errors.push(`요청 실패 ${r.url()}`));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:')) errors.push(`외부 요청 ${u}`); });
  page.on('dialog', (d) => d.accept());

  await page.goto(base, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  check(await page.getByText('오늘 안 읽어도 될 글부터 먼저 걸러 냅니다.').first().isVisible(), `${vp.tag}: 첫 화면 제목`);
  check(await page.evaluate(() => document.fonts.check('16px "SUIT Variable"')), `${vp.tag}: SUIT 글꼴`);
  check((await overflow(page)) <= 0, `${vp.tag}: 첫 화면 가로 넘침`);
  await shot(page, `${vp.tag}-1-idle`);

  // 목표 없이 넣으면 NO_GOALS 안내
  await page.locator('[data-drop]').fill(DROP);
  await page.getByRole('button', { name: '자료 던져 넣기' }).click();
  check(await page.getByText('목표를 한 줄 이상 적으면 거르기를 시작합니다.').isVisible(), `${vp.tag}: 목표 없음 안내`);

  // 목표 3개
  const goals = [['솔리오 구독 전환 높이기', '구독 전환, 유료 전환'], ['AI 영상 정책 변화 대응', 'AI 영상, 정책'], ['개인 투자 리스크 관리', '투자, 리스크']];
  for (let i = 0; i < 3; i += 1) { await page.locator(`[data-goal="${i}"]`).fill(goals[i][0]); await page.locator(`[data-goal-kw="${i}"]`).fill(goals[i][1]); }
  await page.getByRole('button', { name: '자료 던져 넣기' }).click();
  await page.waitForSelector('[data-head]');
  const cardCount = await page.locator('[data-card]').count();
  check(cardCount >= 1 && cardCount <= 3, `${vp.tag}: 카드 수 ${cardCount}`);
  const head = await page.locator('[data-head]').innerText();
  const nums = (head.match(/\d+/g) || []).map(Number);
  check(nums.length === 3 && nums[0] === nums[1] + nums[2] && nums[2] === cardCount, `${vp.tag}: 머리줄 N = D + K "${head}"`);
  check((await overflow(page)) <= 0, `${vp.tag}: 결과 가로 넘침`);
  await shot(page, `${vp.tag}-2-result`);

  // 대본
  await page.locator('[data-act="brief"]').click();
  check(await page.locator('[data-brief]').isVisible(), `${vp.tag}: 대본 펼침`);
  check(await page.getByText('들으면 약', { exact: false }).isVisible(), `${vp.tag}: 대본 어림`);
  await shot(page, `${vp.tag}-3-brief`);

  // 할 일 문장 복사, Think 복사 폴백
  await page.locator('[data-card] [data-act="todo"]').first().click();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  check(clip.length > 10 && clip.includes('보세요'), `${vp.tag}: 할 일 문장 복사 "${clip}"`);
  await page.locator('[data-card] [data-act="think"]').first().click();
  check(await appear(page.getByText('정리할 내용을 복사했습니다. Think에서 바로 붙여 넣어 주세요.')), `${vp.tag}: Think 복사 폴백 안내`);

  // 유용함
  const firstCard = page.locator('[data-card]').first();
  const firstId = await firstCard.getAttribute('data-card');
  await firstCard.locator('[data-act="useful"]').click();
  await page.waitForTimeout(150);
  check((await page.locator(`[data-card="${firstId}"] [data-act="useful"]`).getAttribute('aria-pressed')) === 'true', `${vp.tag}: 유용함 표시`);

  // 살리기: 버림함 펼치고 아깝게 밀린 글(없으면 관계 적은 글) 하나를 살린다. 고르기 창이 뜨면 고른다.
  await page.locator('[data-act="drawer"]').click();
  check(await page.locator('[data-drawer]').isVisible(), `${vp.tag}: 버림함 펼침`);
  check((await page.locator('[data-group="blocked"] .row-url').first().innerText()).includes('[보안상 가려진 경로]'), `${vp.tag}: 막은 주소 마스킹`);
  check((await page.locator('[data-group="blocked"] [data-act="rescue"]').count()) === 0, `${vp.tag}: 막은 주소 살리기 없음`);
  await shot(page, `${vp.tag}-4-drawer`);
  const target = page.locator('[data-group="over_cap"] [data-row], [data-group="off_goal"] [data-row]').first();
  const rescueId = await target.getAttribute('data-row');
  await target.locator('[data-act="rescue"]').click();
  let sawChooser = false;
  for (let i = 0; i < 3; i += 1) {
    if (!(await page.locator('dialog.choose[open]').count())) break;
    sawChooser = true;
    if (i === 0) await shot(page, `${vp.tag}-5-choose`);
    await page.locator('dialog.choose[open] [data-choice]').first().click();
  }
  check(sawChooser || cardCount < 3, `${vp.tag}: 3장 가득일 때 고르기 창`);
  check((await page.locator(`[data-card="${rescueId}"]`).count()) === 1, `${vp.tag}: 살린 글이 카드로`);
  check((await page.locator('[data-card]').count()) <= 3, `${vp.tag}: 살린 뒤 3장 이하`);

  // 버리기
  const before = await page.locator('[data-card]').count();
  await page.locator('[data-card]').last().locator('[data-act="discard"]').click();
  check(await appear(page.getByText('카드 한 장을 치웠습니다. 걸러 낸 목록에서 다른 글을 살릴 수 있습니다.')), `${vp.tag}: 버린 뒤 안내`);
  check((await page.locator('[data-card]').count()) === before - 1, `${vp.tag}: 버린 뒤 빈자리 자동 채움 없음`);
  check((await overflow(page)) <= 0, `${vp.tag}: 피드백 뒤 가로 넘침`);
  await shot(page, `${vp.tag}-6-after`);

  // 기본 모드 저장소 0바이트
  check((await storageKeys(page)).length === 0, `${vp.tag}: 기본 모드 localStorage 0바이트`);
  check((await page.evaluate(() => sessionStorage.length)) === 0, `${vp.tag}: sessionStorage 0`);

  // Opt-in: 다른 체험 열쇠를 심어 두고 켠다
  await page.evaluate(() => localStorage.setItem('synk-think:v1:weekly', '{"keep":1}'));
  await page.locator('[data-persist]').check();
  await page.waitForTimeout(200);
  const optKeys = (await storageKeys(page)).filter((k) => k !== 'synk-think:v1:weekly');
  check(optKeys.length >= 1 && optKeys.every((k) => k.startsWith('synk.filter.v1.')), `${vp.tag}: Opt-in 열쇠 ${optKeys}`);

  // 기록 모두 지우기
  await page.locator('[data-act="wipe-foot"]').click();
  await page.waitForTimeout(200);
  const after = await storageKeys(page);
  check(after.filter((k) => k.startsWith('synk.filter')).length === 0, `${vp.tag}: 지운 뒤 Filter 열쇠 ${after}`);
  check((await page.evaluate(() => localStorage.getItem('synk-think:v1:weekly'))) === '{"keep":1}', `${vp.tag}: 다른 체험 열쇠 무훼손`);
  check((await page.locator('[data-card]').count()) === 0, `${vp.tag}: 지운 뒤 카드 0`);
  await page.evaluate(() => localStorage.removeItem('synk-think:v1:weekly'));

  check((await page.evaluate(() => window.__speak + window.__utter)) === 0, `${vp.tag}: 기기 음성 호출`);
  check((await overflow(page)) <= 0, `${vp.tag}: 마지막 가로 넘침`);
  check(errors.length === 0, `${vp.tag}: 오류 ${errors.join(' | ')}`);
  await context.close();
  await r1Checks(vp);
}

await browser.close();
server.close();
if (shortTmp) rmSync(shortTmp, { recursive: true, force: true });
if (problems.length) {
  for (const p of problems) process.stdout.write(`문제: ${p}\n`);
  process.exit(1);
}
process.stdout.write('SYNK Filter 브라우저 확인 통과 (1440px, 390px)\n');
