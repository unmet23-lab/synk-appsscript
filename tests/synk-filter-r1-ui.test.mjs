// SYNK Filter r1 화면 시험 (검수 지적 CA1~CA17, A1~A7 화면 몫)
// 실제 Chromium으로 index.html을 열어 목표 칸 이름표, 고르기 창, 아래 알림 띠, 초점 되돌리기, 잠금, 읽기 실패, 지우기, 민감 목표 저장 제외를 본다.
// 브라우저가 없으면 건너뛴다(CHROMIUM_PATH, /usr/bin/chromium, Windows 기본 Chrome 설치 경로 순, 없으면 Playwright 기본).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { FILTER_COPY } from '../experiences/synk-filter/core/copy.mjs';

let chromium = null;
try { ({ chromium } = await import('playwright')); } catch { chromium = null; }
const BROWSER_CANDIDATES = [
  '/usr/bin/chromium',
  ...(process.platform === 'win32' ? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'] : []),
];
const exe = process.env.CHROMIUM_PATH || BROWSER_CANDIDATES.find((p) => existsSync(p));
const skip = !chromium ? 'playwright 없음' : false;

const ARTICLES = {
  'https://news.example.com/billing/solio-api-open': { title: '구독 결제 API 공개, 유료 전환 도구 신청 시작', site: '예시 뉴스', body: ['솔리오 구독 전환을 높이려는 팀을 위한 새 결제 API가 공개되었습니다. 신청은 12월 12일까지 받습니다.', '구독 전환 도구는 무료 체험 뒤 유료 전환을 돕는 연동 기능을 담았습니다.'] },
  'https://policy.example.test/ai-video-label-law': { title: 'AI 영상 표시 의무화 개정안 시행 예고', site: '정책 브리핑', body: ['AI 영상 표시 의무화 개정안이 12월 20일부터 시행됩니다. 위반 시 과징금이 부과됩니다.', 'AI 영상 정책 변화로 제작사는 표시 기준을 바꿔야 합니다.'] },
  'https://research.example.com/subscription-conversion-survey': { title: '구독 서비스 유료 전환율 조사 보고서', site: '리서치 랩', body: ['구독 서비스 1,200곳을 조사한 보고서에 따르면 유료 전환율은 평균 4.2%였습니다.', '구독 전환 사례 연구는 첫 주 경험이 전환을 가른다고 정리했습니다.'] },
  'https://invest.example.test/retail-risk-rule': { title: '개인 투자 리스크 관리 규제 강화 시행', site: '시장 노트', body: ['개인 투자자 리스크 관리 규제가 12월 15일부터 시행됩니다. 증권사는 위험 고지를 바꿔야 합니다.', '투자 리스크 관련 개정 내용은 공시 일정과 함께 공개되었습니다.'] },
  'https://food.example.com/winter-soup-recipe': { title: '겨울 국물 요리 다섯 가지 소개', site: '푸드 매거진', body: ['겨울에 어울리는 국물 요리를 소개합니다. 무와 배추를 넣으면 맛이 깊어집니다.', '집에서 쉽게 끓이는 순서를 정리했습니다.'] },
  'https://sports.example.test/league-final-recap': { title: '리그 결승전 다시 보기, 마지막 골 장면', site: '스포츠 데일리', body: ['어젯밤 결승전은 마지막 골로 승부가 갈렸습니다. 관중은 3만 명이 모였습니다.', '감독은 다음 시즌 준비를 시작한다고 말했습니다.'] },
};
const filler = '이번 발표는 업계 여러 팀이 함께 살핀 내용을 정리한 것으로, 실제 적용 범위와 일정은 회사 공지에서 확인할 수 있다고 담당자는 밝혔다. '.repeat(5);
const pageOf = (a) => `<html><head><meta property="og:title" content="${a.title}"><meta property="og:site_name" content="${a.site}"><meta property="article:published_time" content="${new Date(Date.now() - 2 * 3600e3).toISOString()}"></head><body><article>${[...a.body, filler].map((p) => `<p>${p}</p>`).join('')}</article></body></html>`;
const PAGES = Object.fromEntries(Object.entries(ARTICLES).map(([u, a]) => [u, pageOf(a)]));
const DROP = Object.keys(ARTICLES).join('\n');
const GOALS = [['솔리오 구독 전환 높이기', '구독 전환, 유료 전환'], ['AI 영상 정책 변화 대응', 'AI 영상, 정책'], ['개인 투자 리스크 관리', '투자, 리스크']];

const initScript = ({ mode = 'ok', lockMeta = false } = {}) => `
  window.__metrics = []; window.__persisted = 0;
  window.addEventListener('pageshow', (e) => { if (e.persisted) window.__persisted += 1; });
  ${lockMeta ? "try { localStorage.setItem('synk.filter.v1.meta', '{not json'); } catch (e) {}" : ''}
  const PAGES = ${JSON.stringify(PAGES)};
  const MODE = ${JSON.stringify(mode)};
  const ok = (body) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
  window.__SYNK_FILTER_TEST__ = {
    fetchImpl: async (url, opts) => {
      if (MODE === 'throw') throw new TypeError('network down');
      if (/\\/filter\\/meta-token$/.test(url)) return ok({ token: 'qa-token', expiresAt: new Date(Date.now() + 3600e3).toISOString() });
      if (/\\/filter\\/metrics$/.test(url)) { window.__metrics.push({ url, keepalive: opts.keepalive, events: JSON.parse(opts.body).events }); return ok({}); }
      if (/\\/filter\\/meta$/.test(url)) {
        if (window.__HOLD_META) await new Promise((r) => { (window.__held = window.__held || []).push(r); });
        const { extractFeatures } = await import(new URL('./core/extract.mjs', location.href).href);
        const { urls } = JSON.parse(opts.body);
        return ok({ results: urls.map((u) => {
          const page = PAGES[u];
          if (!page) return { url: u, fetchState: 'unreadable', reasonCode: 'fetch_failed', errorCode: 'FETCH_FAILED' };
          const x = extractFeatures({ html: page, url: u, kind: 'url', now: Date.now() });
          return { url: u, displayUrl: u, fetchState: 'ok', urlVerdict: 'safe', reasonCode: null, sensitivity: x.sensitivity, finalUrl: u, canonicalUrl: x.canonicalUrl, siteName: x.siteName, title: x.title, publishedAt: x.publishedAt, lede: x.lede, features: x.features, errorCode: null };
        }) });
      }
      return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) };
    },
  };
`;

test('r1 화면: 이름표 · 고르기 창 · 알림 띠 · 초점 · 잠금 · 읽기 실패 · 지우기 · 민감 목표 저장 제외', { skip, timeout: 120000 }, async (t) => {
  // 유닉스 소켓 경로는 108바이트까지라 긴 TMPDIR에서는 Chromium이 뜨지 않는다. 그때만 짧은 /tmp를 쓴다.
  const root = process.platform !== 'win32' && tmpdir().length > 40 ? '/tmp' : tmpdir();
  const tmp = mkdtempSync(path.join(root, 'sfui-'));
  const oldTmp = process.env.TMPDIR;
  const restoreTmp = () => { if (oldTmp === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = oldTmp; };
  process.env.TMPDIR = tmp; // Chromium 단일 소켓 경로 길이 제한 회피
  const { createServer } = await import('../experiences/synk-filter/qa/serve.mjs');
  const server = createServer();
  // 공용 PC의 최악 조건(no-cache라 bfcache가 켜진 배치)에서도 화면이 스스로 비워야 한다.
  server.prependListener('request', (req, res) => { const w = res.writeHead.bind(res); res.writeHead = (code, h) => w(code, h && h['cache-control'] ? { ...h, 'cache-control': 'no-cache' } : h); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  let browser;
  try {
    browser = await chromium.launch({ executablePath: exe, ignoreDefaultArgs: ['--disable-back-forward-cache'] });
  } catch (e) {
    server.close(); restoreTmp(); rmSync(tmp, { recursive: true, force: true });
    t.skip(`브라우저 실행 불가: ${String(e.message || e).split('\n')[0]}`);
    return;
  }
  const open = async (opts) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base.replace(/\/$/, '') });
    await context.addInitScript(initScript(opts));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    // 그림 파일만 따로 열면 크롬이 스스로 /favicon.ico를 찾는다(앱의 요청이 아니다)
    page.on('console', (m) => { if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(`${m.text()} ${m.location().url}`); });
    page.on('dialog', (d) => d.accept());
    if (opts?.clock) await page.clock.install();
    await page.goto(base, { waitUntil: 'networkidle' });
    return { context, page, errors };
  };
  const fillGoals = async (page) => {
    for (let i = 0; i < 3; i += 1) { await page.locator(`[data-goal="${i}"]`).fill(GOALS[i][0]); await page.locator(`[data-goal-kw="${i}"]`).fill(GOALS[i][1]); }
  };

  try {
    await t.test('목표 칸 이름표와 자리 글(CA4)', async () => {
      const { context, page, errors } = await open();
      for (let i = 0; i < 3; i += 1) {
        assert.equal(await page.locator(`[data-goal-kw="${i}"]`).getAttribute('placeholder'), '포함할 열쇠말(쉼표 구분)');
        assert.equal(await page.locator(`[data-goal-ex="${i}"]`).getAttribute('placeholder'), '뺄 낱말(쉼표 구분)');
        assert.equal(await page.locator(`[data-goal-kw="${i}"]`).getAttribute('aria-label'), `목표 ${i + 1} 열쇠말`);
        assert.equal(await page.locator(`[data-goal-ex="${i}"]`).getAttribute('aria-label'), `목표 ${i + 1} 빼 달라는 낱말`);
      }
      assert.ok(await page.locator('.goal-fields .field-hint').first().isVisible());
      const ph = await page.locator('[data-goal-kw="0"]').evaluate((el) => getComputedStyle(el, '::placeholder').color);
      assert.match(ph.replace(/\s/g, ''), /rgba\(255,255,255,0\.66\)/);
      assert.deepEqual(errors, []);
      await context.close();
    });

    await t.test('결과: 출처 줄, 알림 띠, 초점 되돌리기, 고르기 창(CA3 CA5 CA10 CA11)', async () => {
      const { context, page, errors } = await open();
      await fillGoals(page);
      await page.locator('[data-drop]').fill(DROP);
      await page.getByRole('button', { name: '자료 던져 넣기' }).click();
      await page.waitForSelector('[data-head]');
      // 넣기 칸에 초점이 있으면 칸 테두리 바깥에 흰 초점 선(A7 CA7)
      await page.locator('[data-drop]').focus();
      assert.equal(await page.locator('.drop').evaluate((el) => `${getComputedStyle(el).outlineStyle} ${getComputedStyle(el).outlineColor}`), 'solid rgb(255, 255, 255)');

      // 할 일 문장 복사 결과가 아래 알림 띠에 뜬다
      await page.locator('[data-card] [data-act="todo"]').first().click();
      const toast = page.locator('[data-toast]');
      await page.waitForFunction(() => document.querySelector('[data-toast]')?.textContent);
      assert.equal(await toast.getAttribute('role'), 'status');
      assert.equal(await toast.getAttribute('aria-live'), 'polite');
      assert.equal(await toast.textContent(), '할 일 문장을 복사했습니다.');
      assert.equal(await toast.evaluate((el) => getComputedStyle(el).position), 'fixed');

      // 유용함을 키보드로 누른 뒤에도 초점이 같은 단추에 남는다
      const useful = page.locator('[data-card] [data-act="useful"]').first();
      const key = await useful.getAttribute('data-focus-key');
      assert.ok(key);
      await useful.focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction((k) => document.activeElement?.getAttribute('data-focus-key') === k, key);

      // 걸러 낸 목록: 제목과 출처가 따로
      await page.locator('[data-act="drawer"]').click();
      await page.waitForFunction(() => document.activeElement?.getAttribute('data-focus-key') === 'drawer');
      const row = page.locator('[data-drawer] [data-row]').filter({ has: page.locator('.row-source') }).first();
      const src = await row.locator('.row-source').textContent();
      assert.ok(src && !(await row.locator('.row-title').textContent()).includes(src));

      // 관계 적은 글을 살리면 고르기 창이 뜬다(목표 고르기나 바꿀 카드 고르기)
      const target = page.locator('[data-group="off_goal"] [data-act="rescue"], [data-group="over_cap"] [data-act="rescue"]').first();
      await target.click();
      const dlg = page.locator('dialog.choose[open]');
      await dlg.waitFor({ state: 'visible', timeout: 3000 });
      assert.equal(await dlg.getAttribute('aria-labelledby'), 'choose-title');
      assert.ok((await page.locator('#choose-title').textContent()).length > 0);
      const choiceTexts = await dlg.locator('[data-choice]').allTextContents();
      if (choiceTexts.includes('이 목표 선택')) {
        assert.ok(choiceTexts.every((x) => x === '이 목표 선택'));
        const names = await dlg.locator('.choice p').allTextContents();
        assert.deepEqual(names, GOALS.map((g) => g[0]));
      }
      // 취소 단추로 닫힘
      await dlg.getByRole('button', { name: '취소' }).click();
      assert.equal(await page.locator('dialog.choose[open]').count(), 0);
      // 배경을 누르면 닫힘, 창 안쪽 여백은 닫지 않음
      await page.locator('[data-group="off_goal"] [data-act="rescue"], [data-group="over_cap"] [data-act="rescue"]').first().click();
      await dlg.waitFor({ state: 'visible', timeout: 3000 });
      const box = await dlg.boundingBox();
      await page.mouse.click(box.x + 4, box.y + 4);
      assert.equal(await page.locator('dialog.choose[open]').count(), 1, '창 안 여백');
      await page.mouse.click(5, 5);
      assert.equal(await page.locator('dialog.choose[open]').count(), 0, '배경');

      // 지우기: 목표, 상태 줄, 진행 막대, 결과가 모두 비워짐
      await page.locator('[data-act="wipe-foot"]').click();
      await page.waitForFunction(() => !document.querySelector('[data-card]'));
      assert.equal(await page.locator('[data-goal="0"]').inputValue(), '');
      assert.equal(await page.locator('.status').textContent(), '');
      assert.ok(['0', '0px'].includes(await page.locator('.progress i').evaluate((el) => el.style.width)));
      // 지운 뒤 목표 없이 넣으면 목표 없음 안내(지운 목표가 남아 있지 않음)
      await page.locator('[data-drop]').fill('직접 쓴 메모 한 줄');
      await page.getByRole('button', { name: '자료 던져 넣기' }).click();
      assert.equal(await page.locator('.status').textContent(), '목표를 한 줄 이상 적으면 거르기를 시작합니다.');
      assert.deepEqual(errors, []);
      await context.close();
    });

    await t.test('읽기가 통째로 실패해도 단추가 돌아오고 붙여 넣은 글은 걸러짐(CA2 A4)', async () => {
      const { context, page } = await open({ mode: 'throw' });
      await fillGoals(page);
      await page.locator('[data-drop]').fill(`${Object.keys(ARTICLES)[0]}\n솔리오 구독 전환을 높이는 유료 전환 도구 신청이 12월 12일까지 열립니다. 구독 전환 팀은 오늘 신청 조건을 확인해 보세요.`);
      await page.getByRole('button', { name: '자료 던져 넣기' }).click();
      await page.waitForSelector('[data-head]', { timeout: 15000 });
      await page.waitForFunction(() => !document.querySelector('.btn-primary').disabled, null, { timeout: 15000 });
      await page.waitForFunction(() => !/읽는 중/.test(document.querySelector('.status').textContent), null, { timeout: 15000 });
      await context.close();
    });

    await t.test('잠금이면 입력 · 피드백 · 기록 남기기를 막고 기록 모두 지우기로만 풀림(A6 CA15)', async () => {
      const { context, page } = await open({ lockMeta: true });
      assert.equal(await page.locator('.status').textContent(), FILTER_COPY.errors.STORAGE_LOCKED);
      for (const sel of ['[data-drop]', '.btn-primary', '[data-goal="0"]', '[data-goal-kw="0"]', '[data-persist]', '[data-mine]', '[data-act="edit-goals"]']) {
        assert.equal(await page.locator(sel).isDisabled(), true, sel);
      }
      assert.equal(await page.locator('[data-act="wipe-foot"]').isDisabled(), false);
      await page.locator('[data-act="wipe-foot"]').click();
      await page.waitForFunction(() => !document.querySelector('[data-drop]').disabled);
      assert.equal(await page.locator('.status').textContent(), '');
      assert.equal(await page.locator('[data-persist]').isDisabled(), false);
      await context.close();
    });

    await t.test('기록 남기기를 켜면 거르기 전 목표도 남기되 민감한 목표는 기기에 쓰지 않음(A5 CA1)', async () => {
      const { context, page } = await open();
      await page.locator('[data-goal="0"]').fill('솔리오 구독 전환 높이기');
      await page.locator('[data-goal="1"]').fill('병원 검진 결과 정리');
      await page.locator('[data-goal-sensitive="1"]').check();
      await page.locator('[data-persist]').check();
      await page.waitForTimeout(300);
      const dump = await page.evaluate(() => { const out = []; for (let i = 0; i < localStorage.length; i += 1) { const k = localStorage.key(i); if (k.startsWith('synk.filter.v1.')) out.push(localStorage.getItem(k)); } return out.join('\n'); });
      assert.ok(dump.includes('솔리오 구독 전환 높이기'), '민감하지 않은 목표는 남음');
      assert.ok(!dump.includes('병원 검진 결과 정리'), '민감한 목표는 기기에 쓰지 않음');
      await context.close();
    });
    const drop = async (page, text) => { await page.locator('[data-drop]').fill(text); await page.getByRole('button', { name: '자료 던져 넣기' }).click(); };
    const snapshot = (page) => page.evaluate(() => ({
      texts: [...document.querySelectorAll('input[type=text], textarea')].map((el) => el.value).join(''), checked: document.querySelectorAll('input:checked').length,
      result: document.querySelector('[data-result]').textContent, hidden: document.querySelector('[data-result]').hidden, dialog: document.querySelector('dialog').textContent,
      status: document.querySelector('.status').textContent, width: document.querySelector('.progress i').style.width,
    }));
    const BLANK = { texts: '', checked: 0, result: '', hidden: true, dialog: '', status: '', width: '0px' };

    await t.test('F1: no-cache + bfcache에서 뒤로 가도 기본 모드 화면은 완전히 비어 있음', async () => {
      const { context, page, errors } = await open();
      await fillGoals(page);
      await page.locator('[data-goal-ex="0"]').fill('뺄말');
      await page.locator('[data-goal-sensitive="1"]').check();
      await page.locator('[data-mine]').check();
      await drop(page, DROP);
      await page.waitForSelector('[data-card]');
      await page.locator('[data-drop]').fill('아직 넣지 않은 비밀 메모');
      await page.goto(`${base}assets/brand/favicon.svg`);
      await page.goBack({ waitUntil: 'commit' }); // bfcache 복원에는 load 사건이 없다
      await page.waitForSelector('.btn-primary');
      assert.equal(await page.evaluate(() => window.__persisted), 1, 'bfcache로 실제 복원된 화면');
      assert.deepEqual(await snapshot(page), BLANK);
      // 비운 화면은 그대로 다시 쓸 수 있고, 앞 사람의 목표가 메모리에 남아 있지 않다
      await drop(page, '메모 한 줄');
      assert.equal(await page.locator('.status').textContent(), FILTER_COPY.errors.NO_GOALS);
      assert.deepEqual(errors, []);
      await context.close();
    });

    await t.test('F1: 떠나는 순간(pagehide) 바로 비우고, 읽던 링크의 늦은 결과도 되살아나지 않음', async () => {
      const { context, page } = await open();
      await fillGoals(page);
      await page.evaluate(() => { window.__HOLD_META = true; });
      await drop(page, DROP);
      await page.waitForFunction(() => (window.__held || []).length > 0);
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
      assert.deepEqual(await snapshot(page), BLANK);
      await page.evaluate(() => { window.__HOLD_META = false; for (const r of window.__held.splice(0)) r(); });
      await page.waitForTimeout(300);
      assert.deepEqual(await snapshot(page), BLANK);
      assert.equal(await page.locator('.btn-primary').isDisabled(), false);
      await context.close();
    });

    await t.test('F1: 기록 남기기 모드는 뒤로 가면 저장본만 다시 그리고 민감한 목표는 빠짐', async () => {
      const { context, page } = await open();
      await page.locator('[data-goal="0"]').fill(GOALS[0][0]);
      await page.locator('[data-goal-kw="0"]').fill(GOALS[0][1]);
      await page.locator('[data-goal="1"]').fill('병원 검진 결과 정리');
      await page.locator('[data-goal-sensitive="1"]').check();
      await page.locator('[data-persist]').check();
      await drop(page, DROP);
      await page.waitForSelector('[data-card]');
      await page.waitForTimeout(200);
      await page.goto(`${base}assets/brand/favicon.svg`);
      await page.goBack({ waitUntil: 'commit' }); // bfcache 복원에는 load 사건이 없다
      await page.waitForSelector('[data-card]');
      assert.equal(await page.evaluate(() => window.__persisted), 1);
      assert.equal(await page.locator('[data-goal="0"]').inputValue(), GOALS[0][0]);
      assert.equal(await page.locator('[data-goal="1"]').inputValue(), '');
      assert.equal(await page.locator('[data-persist]').isChecked(), true);
      assert.ok(!(await page.locator('#app').textContent()).includes('병원 검진'));
      await context.close();
    });

    await t.test('F2 F5: 느린 링크를 읽는 동안 빈 결과 문구가 없고, 메모를 더 넣어도 읽는 중 표시가 이어짐', async () => {
      const { context, page } = await open({ clock: true });
      await fillGoals(page);
      await page.evaluate(() => { window.__HOLD_META = true; });
      await drop(page, DROP);
      for (let i = 0; i < 50 && !(await page.evaluate(() => (window.__held || []).length > 0)); i += 1) await page.clock.runFor(100);
      await page.clock.runFor(21000);
      const reading = `링크 ${Object.keys(ARTICLES).length}건 읽는 중`;
      await page.waitForFunction(() => !document.querySelector('.btn-primary').disabled);
      assert.equal(await page.locator('[data-head]').count(), 0, 'K = 0이면 결과 머리글 없음');
      assert.equal(await page.locator('.status').textContent(), reading);
      await page.locator('[data-mine]').check();
      await drop(page, '솔리오 구독 전환을 높이는 유료 전환 도구 신청이 12월 12일까지 열립니다. 구독 전환 팀은 오늘 신청 조건을 확인해 보세요. 유료 전환 도구는 결제 단계에서 생기는 이탈을 줄입니다.');
      await page.waitForSelector('[data-card]');
      assert.equal(await page.locator('.status').textContent(), reading, '메모를 넣어도 읽는 중');
      await page.evaluate(() => { window.__HOLD_META = false; for (const r of window.__held.splice(0)) r(); });
      for (let i = 0; i < 50 && (await page.locator('.status').textContent()); i += 1) await page.clock.runFor(100);
      assert.equal(await page.locator('.status').textContent(), '');
      assert.equal(await page.locator('.progress i').evaluate((el) => el.style.width), '0px');
      await context.close();
    });

    await t.test('F3 F4: 지표를 켜면 거르기 · 피드백 · 떠날 때 실제로 보내고, 취소 단추는 호버에서도 잉크색', async () => {
      const { context, page } = await open();
      await fillGoals(page);
      await drop(page, DROP);
      await page.waitForSelector('[data-card]');
      assert.equal(await page.evaluate(() => window.__metrics.length), 0, '기본은 꺼짐');
      await page.locator('[data-metrics]').check();
      const codes = () => page.evaluate(() => window.__metrics.flatMap((m) => m.events.map((e) => e.eventCode)));
      await page.locator('[data-act="useful"]').first().click();
      await page.waitForFunction(() => window.__metrics.length === 1);
      await page.locator('[data-act="brief"]').click();
      await page.waitForFunction(() => window.__metrics.length === 2);
      await page.locator('[data-drop]').fill('');
      await page.getByRole('button', { name: '자료 던져 넣기' }).click();
      await page.waitForFunction(() => window.__metrics.length === 3);
      assert.deepEqual(await codes(), ['card_useful', 'brief_open', 'session_summary']);
      assert.equal(await page.evaluate(() => window.__metrics.every((m) => m.keepalive === true && m.url === 'https://filter-meta.synk.im/filter/metrics')), true);
      await page.locator('[data-act="drawer"]').click();
      await page.locator('[data-group="off_goal"] [data-act="rescue"], [data-group="over_cap"] [data-act="rescue"]').first().click();
      const cancel = page.locator('[data-act="choose-cancel"]');
      await cancel.hover();
      const ink = await page.locator('dialog.choose').evaluate((el) => getComputedStyle(el).color);
      assert.deepEqual(await cancel.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).borderBottomColor]), [ink, ink]);
      await context.close();
    });
  } finally {
    await browser.close();
    server.close();
    restoreTmp();
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('Think 창은 noopener 없이 열고 연 뒤 opener를 끊는다(noopener면 open()이 null이라 늘 막힘으로 보임)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../experiences/synk-filter/app.mjs', import.meta.url), 'utf8');
  assert.ok(!/\.open\([^)]*noopener/.test(src), 'open()에 noopener 없음');
  assert.match(src, /\.opener\s*=\s*null/);
});
