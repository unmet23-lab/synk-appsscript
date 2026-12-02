// SYNK 지니 브라우저 자동 검증: 체험 모드 서버를 띄워 1440×900과 390×844에서 4막을 끝까지 걷는다.
// 콘솔 오류 0, 실패 요청 0, 가로 넘침 0, 깨진 그림 0, SUIT 글꼴 로드를 확인하고 단계별 PNG를 남긴다(뷰포트마다 16장, 모두 32장).
// 실행: node experiences/genie/qa/browser-verify.mjs   → .tmp/genie-qa/

import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guestRecord } from './guest-record.mjs';

process.env.GENIE_MODE = 'demo';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const { 화면시험, 닫기 } = require(path.join(REPO, 'tools', 'lib', '화면시험.cjs'));
const { createGenieServer } = await import('../server.mjs');

// Set GENIE_QA_OUTPUT to a new directory to retain earlier verification runs.
const customOutput = process.env.GENIE_QA_OUTPUT;
const OUT = customOutput ? path.resolve(customOutput) : path.join(REPO, '.tmp', 'genie-qa');
const SHOTS_PER_VIEWPORT = 16;

const VIEWPORTS = [
  { name: 'pc', width: 1440, height: 900, domain: 'work', titleRange: [34, 40], touch: false, speech: false, dilemmas: ['speed', 'teacher', 'single'] },
  { name: 'mobile', width: 390, height: 844, domain: 'creative', titleRange: [24, 28], touch: true, speech: true, dilemmas: ['quality', 'friend', 'compare'] },
];

const STEP_LABELS = ['1 지금 할 일', '2 내 결 찾기', '3 기준 세우기', '4 비교와 복사'];

/** 마이크 대역: 브라우저 음성 인식이 「말한」 결과를 돌려준다. */
const FAKE_SPEECH = `
  class FakeRecognition {
    start() { setTimeout(() => { this.onresult?.({ results: [[{ transcript: '유튜브 영상 대본 도입부 쓰기' }]] }); this.onend?.(); }, 80); }
    stop() { this.onend?.(); }
  }
  window.SpeechRecognition = FakeRecognition;
  window.webkitSpeechRecognition = FakeRecognition;
`;

/** 이 PC의 Playwright 내장 Chromium이 없으면 설치된 Chrome(같은 Chromium 엔진)을 쓴다. */
function launchOptions() {
  const chrome = process.env.GENIE_QA_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  try {
    if (existsSync(chromium.executablePath())) return { headless: true };
  } catch { /* 내장 브라우저 경로를 모른다 */ }
  return existsSync(chrome) ? { headless: true, executablePath: chrome } : { headless: true };
}

function check(cond, message, problems) {
  if (!cond) problems.push(message);
}

async function run(vp, baseUrl) {
  const browser = await chromium.launch(launchOptions());
  const problems = [];
  const consoleErrors = [];
  const failedRequests = [];
  const shots = [];
  const audits = [];
  let n = 0;
  try {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
      hasTouch: vp.touch,
      isMobile: vp.touch,
      acceptDownloads: true,
      locale: 'ko-KR',
    });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseUrl });
    if (vp.speech) await context.addInitScript(FAKE_SPEECH);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
    page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));
    page.on('requestfailed', (req) => failedRequests.push(`${req.method()} ${req.url()} ${req.failure()?.errorText ?? ''}`));
    page.on('response', (res) => { if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.request().method()} ${res.url()}`); });

    const events = () => page.evaluate(guestRecord, {field:'events'});

    async function audit(step, { shot = true } = {}) {
      await page.waitForFunction(() => [...document.images].every((img) => img.complete));
      await page.evaluate(() => document.fonts.ready);
      const r = await page.evaluate(() => {
        const doc = document.documentElement;
        const visible = (el) => {
          const s = getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          return s.display !== 'none' && s.visibility !== 'hidden' && rect.width > 0 && rect.height > 0 && !el.closest('.visually-hidden') && !el.classList.contains('skip');
        };
        const broken = [...document.images].filter((img) => visible(img) && !(img.complete && img.naturalWidth > 0)).map((img) => img.src);
        const small = [...document.querySelectorAll('button, .toggle, a[href]')].filter(visible).filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.height < 44 || rect.width < 44;
        }).map((el) => `${el.textContent.trim().slice(0, 20)} ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`);
        const h1 = document.querySelector('#main h1');
        const suitLoaded = [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'SUIT Variable' && f.status === 'loaded');
        const steps = [...document.querySelectorAll('.step-name')].map((el) => ({ text: el.textContent, lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)), clipped: el.scrollWidth > el.clientWidth + 1 }));
        const unknownFonts = [...new Set([...document.querySelectorAll('body, .code, .title')].map((el) => getComputedStyle(el).fontFamily))].filter((f) => /DM Mono|Inter Tight/.test(f));
        return {
          scrollWidth: doc.scrollWidth,
          innerWidth: window.innerWidth,
          visualWidth: window.visualViewport ? window.visualViewport.width : window.innerWidth,
          broken,
          small,
          h1Size: h1 ? parseFloat(getComputedStyle(h1).fontSize) : null,
          suitLoaded,
          suitCheck: document.fonts.check('700 16px "SUIT Variable"'),
          steps,
          unknownFonts,
          spinner: document.querySelectorAll('[class*="spinner"], [class*="dots"]').length,
          underline: [...document.querySelectorAll('#main *, #drawer *')].filter((el) => visible(el) && getComputedStyle(el).textDecorationLine.includes('underline')).length,
        };
      });
      const label = `${vp.name}/${step}`;
      check(r.scrollWidth <= r.innerWidth, `${label}: 가로 넘침 ${r.scrollWidth} > ${r.innerWidth}`, problems);
      check(r.visualWidth >= r.innerWidth - 1, `${label}: 화면 폭이 줄어듦 ${r.visualWidth}`, problems);
      check(r.broken.length === 0, `${label}: 깨진 그림 ${r.broken.join(', ')}`, problems);
      check(r.suitLoaded && r.suitCheck, `${label}: SUIT 글꼴이 로드되지 않음`, problems);
      check(r.spinner === 0, `${label}: 도는 표시가 있음`, problems);
      check(r.underline === 0, `${label}: 밑줄 글자가 있음`, problems);
      check(r.unknownFonts.length === 0, `${label}: 없는 글꼴 지정 ${r.unknownFonts.join(', ')}`, problems);
      check(r.steps.map((s) => s.text).join('|') === STEP_LABELS.join('|'), `${label}: 단계 탭 이름이 다름 ${r.steps.map((s) => s.text).join('|')}`, problems);
      check(r.steps.every((s) => s.lines === 1 && !s.clipped), `${label}: 단계 탭이 한 줄이 아님`, problems);
      if (r.h1Size !== null) check(r.h1Size >= vp.titleRange[0] && r.h1Size <= vp.titleRange[1], `${label}: 제목 크기 ${r.h1Size}px`, problems);
      if (vp.touch) check(r.small.length === 0, `${label}: 44px 미만 단추 ${r.small.join(' / ')}`, problems);
      audits.push({ step, ...r, small: r.small.length, steps: undefined });
      if (!shot) return;
      await page.waitForTimeout(250);
      n += 1;
      const file = path.join(OUT, `${vp.name}-${String(n).padStart(2, '0')}-${step}.png`);
      await page.screenshot({ path: file, fullPage: true });
      shots.push(path.relative(REPO, file));
    }

    // ── 1막 ──
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-qa="act1"] h1');
    check((await page.textContent('#mode-badge')).includes('체험 모드'), `${vp.name}: 모드 배지가 체험 모드가 아님`, problems);
    await page.click('#mode-badge');
    check((await page.textContent('#mode-detail')).includes('컴퓨터 밖으로 나가지 않아요'), `${vp.name}: 배지 설명이 열리지 않음`, problems);
    await page.click('#mode-badge');
    check((await page.textContent('[data-qa="send-scope"]')).includes('체험 모드'), `${vp.name}: 전송 범위 안내가 없음`, problems);
    await page.click(`[data-qa="domain"] [data-id="${vp.domain}"]`);
    await page.waitForSelector(`[data-qa="domain"] [data-id="${vp.domain}"][aria-pressed="true"]`);
    const order = await page.evaluate(() => {
      const top = (sel) => document.querySelector(sel)?.getBoundingClientRect().top ?? -1;
      return { topic: top('[data-qa="topic"]'), example: top('[data-qa="example"]'), mic: top('[data-qa="mic"]'), frustration: top('[data-qa="frustration"]') };
    });
    check(order.topic < order.example && order.example < order.frustration, `${vp.name}: 예시 칩이 「지금 하는 일」 바로 아래가 아님`, problems);
    if (vp.speech) {
      await page.click('[data-qa="mic"]');
      await page.waitForFunction(() => document.querySelector('[data-qa="topic"]').value.includes('유튜브'));
      check((await page.textContent('[data-qa="mic-note"]')).includes('브라우저 음성 인식 서비스로 전송돼요'), `${vp.name}: 음성 전송 안내가 없음`, problems);
      const micBox = await page.locator('[data-qa="mic"]').boundingBox();
      check(micBox.width < vp.width / 2, `${vp.name}: 모바일 「말로 입력」이 너무 넓음 ${Math.round(micBox.width)}px`, problems);
      await page.fill('[data-qa="frustration"]', '처음 10초에 사람들이 나가서 막막해요');
    } else {
      await page.click('[data-qa="example"] >> nth=0');
      await page.waitForFunction(() => document.querySelector('[data-qa="topic"]').value.length > 0);
    }
    await audit('act1');
    await page.click('[data-qa="start"]');

    // ── 2막: 3라운드 ──
    for (let round = 1; round <= 3; round += 1) {
      await page.waitForSelector(`[data-qa="round-label"]:has-text("라운드 ${round} / 3")`);
      await page.waitForSelector('[data-qa="ab-card"]');
      check((await page.textContent('[data-qa="act2"] h1')) === 'AI가 어느 쪽처럼 답해 주면 좋겠어요?', `${vp.name}: 2막 제목이 다름`, problems);
      check(await page.locator('[data-qa="ab-card"]:visible').count() === 2, `${vp.name}: 두 글이 모두 보이지 않음`, problems);
      if (vp.touch) {
        const boxes = await page.$$eval('[data-qa="ab-card"]', (els) => els.map((e) => e.getBoundingClientRect().top));
        check(boxes[1] > boxes[0] + 50, `${vp.name}: 모바일에서 두 글이 위아래로 쌓이지 않음`, problems);
      }
      let idx = vp.name === 'pc' ? 0 : 1;
      let expectOutcome = null;
      let pick = null;
      if (round === 3) {
        check(await page.isVisible('[data-qa="envelope"]'), `${vp.name}: 3라운드 봉투가 없음`, problems);
        check((await page.textContent('[data-qa="round-hint"]')).includes('하나를 양보해야 해요'), `${vp.name}: 3라운드 안내 문구가 다름`, problems);
        const presented = (await events()).filter((e) => e.type === 'ab.presented').at(-1);
        pick = presented.payload.prediction.pick;
        if (pick === 'tie') {
          idx = 0;
          expectOutcome = 'tie';
        } else {
          const other = pick === 'A' ? 'B' : 'A';
          idx = presented.payload.displayOrder.indexOf(other);
          expectOutcome = 'miss';
        }
      }
      await audit(`round${round}`);
      const heads = await page.$$eval('[data-qa="ab-card"] .card-head', (els) => els.map((e) => e.getBoundingClientRect().height));
      await page.locator('[data-qa="ab-card"]').nth(idx).locator('[data-qa="ab-choose"]').click();
      await page.waitForSelector('[data-qa="reject-panel"]');
      const headsAfter = await page.$$eval('[data-qa="ab-card"] .card-head', (els) => els.map((e) => e.getBoundingClientRect().height));
      check(heads.every((hgt, i) => Math.abs(hgt - headsAfter[i]) < 1), `${vp.name}: 고른 글 칩 때문에 카드 머리 높이가 흔들림`, problems);
      const tag = ['too_long', 'too_vague', 'cliche_intro'][round - 1];
      await page.click(`[data-qa="reject-tag"][data-id="${tag}"]`);
      const chip = await page.$eval(`[data-qa="reject-tag"][data-id="${tag}"]`, (el) => ({ bg: getComputedStyle(el).backgroundColor, color: getComputedStyle(el).color, border: getComputedStyle(el).borderTopWidth }));
      check(chip.bg === 'rgb(0, 0, 0)' && chip.color === 'rgb(255, 255, 255)' && chip.border === '0px', `${vp.name}: 고른 기각 태그가 검정 바탕 흰 글씨가 아님`, problems);
      if (round === 1) await page.fill('[data-qa="reject-note"]', '첫 줄이 돌려 말해요');
      if (round === 3) {
        await page.waitForSelector(`[data-qa="envelope-${expectOutcome}"]`);
        const titleColor = await page.$eval(`[data-qa="envelope-${expectOutcome}"]`, (el) => getComputedStyle(el).color);
        if (expectOutcome !== 'hit') check(titleColor === 'rgb(0, 0, 0)', `${vp.name}: 빗나감 글씨가 검정이 아님(${titleColor})`, problems);
        check(await page.isVisible('[data-qa="envelope-reason"]'), `${vp.name}: 예측 이유가 보이지 않음`, problems);
        if (pick !== 'tie') check(await page.locator('[data-qa="predict-tag"]').count() === 1, `${vp.name}: 예측 꼬리표가 없음`, problems);
        if (expectOutcome === 'miss') {
          await page.fill('[data-qa="followup"]', '숫자가 들어간 쪽이 더 믿음이 갔어요');
          // 다른 태그를 눌러 다시 그려도 적던 이유가 남아야 한다.
          await page.click('[data-qa="reject-tag"][data-id="too_long"]');
          check((await page.inputValue('[data-qa="followup"]')).includes('숫자가'), `${vp.name}: 빗나감 이유 초안이 지워짐`, problems);
          await page.press('[data-qa="followup"]', 'Enter');
          await page.waitForSelector('[data-qa="envelope"] >> text=기억해 둘게요');
        }
        await audit('round3-envelope');
      }
      await page.click('[data-qa="next-round"]');
    }

    // ── 3막: 딜레마 셋 ──
    for (let i = 0; i < 3; i += 1) {
      await page.waitForSelector(`[data-qa="dilemma-label"]:has-text("질문 ${i + 1} / 3")`);
      await page.waitForSelector('[data-qa="dilemma-choice"]:not([disabled])');
      const scene = await page.textContent('[data-qa="scene"]');
      check(/(요\?|세요\?|요\.)$/.test(scene.trim()), `${vp.name}: 3막 질문이 존댓말이 아님(${scene})`, problems);
      if (i === 0) await audit('act3');
      await page.click(`[data-qa="dilemma-choice"][data-id="${vp.dilemmas[i]}"]`);
      if (i === 1) {
        await page.waitForSelector(`[data-qa="dilemma-label"]:has-text("질문 3 / 3")`);
        const mode = await page.textContent('#genie-mode');
        const want = vp.dilemmas[1] === 'teacher' ? '선생님' : '친구';
        check(mode.includes(want), `${vp.name}: 협업 답 뒤 몽글 모드가 ${want}가 아님(${mode})`, problems);
      }
    }

    // ── 4막: 블라인드 증명 ──
    await page.waitForSelector('[data-qa="proof"]');
    await page.waitForFunction(() => document.querySelector('[data-qa="proof-task"]')?.value.length > 0);
    check(/새 질문 1 \/ [34]/.test(await page.textContent('[data-qa="proof-count"]')), `${vp.name}: 과제 순환 수가 보이지 않음`, problems);
    await audit('proof-start');
    await page.click('[data-qa="proof-fetch"]');
    await page.waitForSelector('[data-qa="proof-card"] >> nth=1');
    const firstTask = await page.inputValue('[data-qa="proof-task"]');
    check((await page.textContent('[data-qa="proof-pair-task"]')).includes(firstTask), `${vp.name}: 답변 쌍에 생성 당시 질문이 없음`, problems);
    const blindCards = await page.$$eval('[data-qa="proof-card"]', (cards) => cards.map((c) => ({ border: getComputedStyle(c).borderColor, bg: getComputedStyle(c).backgroundColor, tags: c.querySelectorAll('[data-qa="proof-origin"]').length, text: c.querySelector('.card-text').textContent })));
    for (const c of blindCards) {
      check(c.tags === 0, `${vp.name}: 고르기 전에 이름표가 보임`, problems);
      check(!/249, 104, 89|174, 50, 42/.test(c.border + c.bg), `${vp.name}: 블라인드 카드에 코랄이 쓰임`, problems);
      check(!/좋은 질문이에요|^예시:/m.test(c.text), `${vp.name}: 일반 답에 허수아비 틀이 남음`, problems);
      check(/\n\n덧붙임: /.test(c.text), `${vp.name}: 결과물과 덧붙임이 나뉘지 않음`, problems);
    }
    await audit('proof-blind');
    await page.locator('[data-qa="proof-choose"]').first().click();
    await page.waitForSelector('[data-qa="proof-reveal"]');
    check(await page.locator('[data-qa="proof-origin"]').count() === 2, `${vp.name}: 공개 뒤 출처 표시가 둘이 아님`, problems);
    let ev = await events();
    const judged1 = ev.filter((e) => e.type === 'proof.judged').at(-1);
    check(judged1?.payload.blind === true && judged1?.payload.pairOrigin === 'demo' && Boolean(judged1?.payload.taskKey), `${vp.name}: proof.judged 기록(과제 키 포함)이 없음`, problems);
    await page.fill('[data-qa="proof-fix"]', '너무 길어요, 결론부터 말해 줘요');
    await page.press('[data-qa="proof-fix"]', 'Enter');
    await page.waitForSelector('[data-qa="correction-confirm"]');
    const understood = await page.$$eval('[data-qa="correction-confirm"] li strong', (els) => els.map((e) => e.textContent));
    check(understood.length === 2, `${vp.name}: 정정 두 절이 두 규칙으로 보이지 않음(${understood.length})`, problems);
    check((await events()).filter((e) => e.type === 'feedback.corrected').length === 0, `${vp.name}: 확인 전에 정정이 저장됨`, problems);
    check(await page.locator('.pill.primary:visible').count() === 1, `${vp.name}: 정정 확인 화면의 검정 주 단추가 하나가 아님`, problems);
    await audit('proof-confirm');
    await page.click('[data-qa="proof-fix-apply"]');
    await page.waitForSelector('[data-qa="proof-fix-saved"]');
    const savedWeight = await page.$eval('[data-qa="proof-fix-saved"] li strong', (el) => ({ w: getComputedStyle(el).fontWeight, c: getComputedStyle(el).color }));
    check(Number(savedWeight.w) >= 700 && savedWeight.c === 'rgb(0, 0, 0)', `${vp.name}: 반영한 규칙이 검정 굵은 글씨가 아님`, problems);
    check(await page.isVisible('[data-qa="proof-rerun"].primary'), `${vp.name}: 「같은 질문으로 다시 비교」 주 단추가 없음`, problems);
    ev = await events();
    const fixes = ev.filter((e) => e.type === 'feedback.corrected');
    check(fixes.length === 2, `${vp.name}: feedback.corrected가 두 건이 아님(${fixes.length})`, problems);
    check(fixes.every((e) => e.payload.proofEventId === judged1.id && e.payload.taskKey === judged1.payload.taskKey), `${vp.name}: 정정에 판정 id와 과제 키가 고정되지 않음`, problems);
    check(await page.locator('.pill.primary:visible').count() === 1, `${vp.name}: 반영 뒤 화면의 검정 주 단추가 하나가 아님`, problems);
    await audit('proof-fix-saved');
    await page.click('[data-qa="proof-rerun"]');
    await page.waitForFunction(() => document.querySelectorAll('[data-qa="proof-choose"]').length === 2);
    check((await page.inputValue('[data-qa="proof-task"]')) === firstTask, `${vp.name}: 다시 비교에서 질문이 바뀜`, problems);
    check((await page.textContent('[data-qa="proof-pair-task"]')).includes('고친 지침'), `${vp.name}: 다시 받은 비교라는 표시가 없음`, problems);
    await page.locator('[data-qa="proof-choose"]').nth(1).click();
    await page.waitForSelector('[data-qa="proof-reveal"]');
    ev = await events();
    const judged = ev.filter((e) => e.type === 'proof.judged');
    check(judged.length === 2, `${vp.name}: 두 번째 비교가 기록되지 않음(${judged.length})`, problems);
    check(judged[1]?.payload.revisionCount === 1, `${vp.name}: 두 번째 비교의 판정 전 정정 횟수가 1이 아님`, problems);
    await page.click('[data-qa="to-export"]');

    // ── 4막: 내보내기 ──
    await page.waitForSelector('[data-qa="export"]');
    const exported = {};
    for (const tab of ['genieMd', 'claude', 'chatgpt', 'gemini']) {
      await page.click(`[data-qa="export-tabs"] [data-id="${tab}"]`);
      await page.waitForSelector(`[data-qa="export-tabs"] [data-id="${tab}"][aria-selected="true"]`);
      const aria = await page.evaluate((t) => {
        const btn = document.querySelector(`[data-qa="export-tabs"] [data-id="${t}"]`);
        const panel = document.getElementById(btn.getAttribute('aria-controls'));
        return { panel: Boolean(panel), labelled: panel?.getAttribute('aria-labelledby') === btn.id };
      }, tab);
      check(aria.panel && aria.labelled, `${vp.name}: ${tab} 탭과 패널이 이어지지 않음`, problems);
      if (tab === 'chatgpt') {
        for (const box of ['chatgpt-about', 'chatgpt-how']) {
          const count = await page.textContent(`[data-qa="${box}-count"]`);
          const used = Number(count.split('/')[0].replace(/[^0-9]/g, ''));
          check(/\/ 1,400자/.test(count) && used <= 1400, `${vp.name}: ChatGPT 칸 글자 수 표시 이상(${count})`, problems);
          check(await page.isVisible(`[data-qa="${box}-copy"]`), `${vp.name}: ${box} 복사 단추 없음`, problems);
        }
        check(await page.locator('[data-qa="chatgpt-about-copy"].primary').count() === 1, `${vp.name}: 칸 1 복사가 처음 주 단추가 아님`, problems);
        check(await page.locator('.pill.primary:visible').count() === 1, `${vp.name}: chatgpt 화면의 검정 주 단추가 하나가 아님`, problems);
        await page.click('[data-qa="chatgpt-about-copy"]');
        await page.waitForSelector('[data-qa="chatgpt-about-copy"]:has-text("복사했어요")');
        // The success label stays visible for two seconds before the second button becomes primary.
        await page.waitForSelector('[data-qa="chatgpt-how-copy"].primary');
        check((await page.textContent('[data-qa="chatgpt-about-copy"]')).includes('칸 1 복사됨'), `${vp.name}: 칸 1 복사됨 표시가 없음`, problems);
        check(await page.locator('.pill.primary:visible').count() === 1, `${vp.name}: 칸 1 복사 뒤 주 단추가 하나가 아님`, problems);
        check(await page.isVisible('[data-qa="download"].text-link'), `${vp.name}: ChatGPT .md 내려받기가 보조 글 단추가 아님`, problems);
        exported[tab] = await page.textContent('[data-qa="chatgpt-how"] pre');
      } else {
        exported[tab] = await page.textContent('[data-qa="export-preview"]');
        const above = await page.evaluate(() => document.querySelector('[data-qa="copy"]').getBoundingClientRect().top < document.querySelector('[data-qa="export-preview"]').getBoundingClientRect().top);
        check(above, `${vp.name}: ${tab} 복사 단추가 미리보기 위에 없음`, problems);
        check(await page.locator('.pill.primary:visible').count() === 1, `${vp.name}: ${tab} 화면의 검정 주 단추가 하나가 아님`, problems);
      }
      if (vp.touch) {
        const clipped = await page.$$eval('.code', (els) => els.some((e) => e.scrollHeight > e.clientHeight + 1));
        check(!clipped, `${vp.name}: ${tab} 모바일 코드 칸 끝줄이 잘림`, problems);
      }
      await audit(`export-${tab}`);
    }
    for (const [tab, text] of Object.entries(exported)) {
      check(!/몽글|까몽|마린|우와|같이 해보자/.test(text), `${vp.name}: ${tab} 내보내기에 캐릭터 말투가 섞임`, problems);
    }
    check(exported.genieMd.startsWith('# GENIE.md'), `${vp.name}: GENIE.md 정본 머리가 없음`, problems);
    check(exported.claude.includes('<style_rules>'), `${vp.name}: Claude 출력에 XML 태그가 없음`, problems);
    check(!exported.genieMd.includes('지금 하는 일:'), `${vp.name}: 토글을 켜기 전에 일회성 과제가 들어감`, problems);
    await page.click('[data-qa="export-tabs"] [data-id="genieMd"]');
    check((await page.textContent('[data-qa="export-guide"]')).includes('GENIE.md를 읽고'), `${vp.name}: GENIE.md 안내에 읽어 달라는 단계가 없음`, problems);
    await page.click('.toggle');
    await page.waitForFunction(() => document.querySelector('[data-qa="export-preview"]').textContent.includes('지금 하는 일:'));
    await page.click('[data-qa="copy"]');
    await page.waitForSelector('[data-qa="copy"]:has-text("복사했어요")');
    check(await page.isHidden('#toast'), `${vp.name}: 복사 뒤 본문을 가리는 알림이 떴음`, problems);
    if (!vp.touch) {
      const clipText = await page.evaluate(() => navigator.clipboard.readText());
      check(clipText.startsWith('# GENIE.md') && clipText.includes('지금 하는 일:'), `${vp.name}: 복사한 글이 GENIE.md가 아님`, problems);
    }
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-qa="download"]')]);
    check(dl.suggestedFilename() === 'GENIE.md', `${vp.name}: 내려받은 파일 이름 ${dl.suggestedFilename()}`, problems);
    await audit('export-with-task', { shot: false });

    // ── 기억 서랍 ──
    await page.click('#open-drawer');
    await page.waitForSelector('#drawer:not([hidden]) [data-qa="memory-item"]');
    const lock = await page.evaluate(() => ({
      overflow: getComputedStyle(document.body).overflow,
      inert: document.querySelector('.layout').inert && document.querySelector('.top').inert,
      focus: document.activeElement?.id,
    }));
    check(lock.overflow === 'hidden' && lock.inert && lock.focus === 'close-drawer', `${vp.name}: 서랍이 배경을 잠그지 않음 ${JSON.stringify(lock)}`, problems);
    await page.keyboard.press('Shift+Tab');
    check(await page.evaluate(() => document.querySelector('#drawer').contains(document.activeElement)), `${vp.name}: Shift+Tab이 서랍 밖으로 나감`, problems);
    for (let i = 0; i < 6; i += 1) await page.keyboard.press('Tab');
    check(await page.evaluate(() => document.querySelector('#drawer').contains(document.activeElement)), `${vp.name}: Tab이 서랍 밖으로 나감`, problems);
    const statsText = await page.textContent('[data-qa="proof-stats"]');
    check(statsText.includes('체험: 2번 비교해') && statsText.includes('판정 전 정정'), `${vp.name}: 블라인드 통계가 체험으로 분리되지 않음(${statsText.trim()})`, problems);
    check(!statsText.includes('실제 AI'), `${vp.name}: 0건인 실제 AI 줄이 보임`, problems);
    const sources = await page.$$eval('[data-qa="memory-source"]', (els) => [...new Set(els.map((e) => e.textContent))]);
    for (const label of ['직접 말함', '선택 관찰', '직접 고침']) check(sources.includes(label), `${vp.name}: 출처 「${label}」 표기가 없음`, problems);
    await audit('drawer');
    const beforeCount = await page.locator('[data-qa="memory-item"]').count();
    const target = page.locator('[data-layer="styleRules"] [data-qa="memory-item"]').first();
    const targetKey = await target.getAttribute('data-key');
    await target.locator('[data-qa="memory-retract"]').click();
    await page.waitForFunction((k) => !document.querySelector(`[data-key="${k}"]`), targetKey);
    await page.waitForSelector('#toast [data-qa="toast-action"]');
    const toastStyle = await page.$eval('#toast', (el) => ({ bg: getComputedStyle(el).backgroundColor, color: getComputedStyle(el).color, radius: getComputedStyle(el).borderTopLeftRadius }));
    check(toastStyle.bg === 'rgb(0, 0, 0)' && toastStyle.color === 'rgb(255, 255, 255)' && toastStyle.radius === '16px', `${vp.name}: 하단 알림이 검정 바탕 흰 글씨가 아님 ${JSON.stringify(toastStyle)}`, problems);
    ev = await events();
    const [layer, ...rest] = targetKey.split('::');
    check(ev.some((e) => e.type === 'memory.retracted' && e.payload.targetLayer === layer && e.payload.canonicalKey === rest.join('::')), `${vp.name}: 철회 묘비가 원장에 없음`, problems);
    await audit('drawer-undo');
    await page.click('#toast [data-qa="toast-action"]');
    await page.waitForSelector(`[data-key="${targetKey}"]`);
    check(await page.locator('[data-qa="memory-item"]').count() === beforeCount, `${vp.name}: 되돌리기 뒤 항목 수가 다름`, problems);
    ev = await events();
    check(!ev.some((e) => e.type === 'memory.retracted' && e.payload.canonicalKey === rest.join('::')), `${vp.name}: 되돌린 뒤에도 묘비가 저장돼 있음`, problems);
    await page.locator(`[data-key="${targetKey}"] [data-qa="memory-retract"]`).click();
    await page.waitForFunction((k) => !document.querySelector(`[data-key="${k}"]`), targetKey);
    check(await page.locator('[data-qa="memory-item"]').count() === beforeCount - 1, `${vp.name}: 철회 뒤 항목 수가 줄지 않음`, problems);
    await audit('drawer-retracted', { shot: false });

    if (!vp.touch) {
      // 백업 받기(미개봉 봉투 가림)와 덮어쓰기 2단계 복원.
      const [backup] = await Promise.all([page.waitForEvent('download'), page.click('[data-qa="backup-download"]')]);
      check(backup.suggestedFilename() === 'synk-genie-backup.json', `${vp.name}: 백업 파일 이름 ${backup.suggestedFilename()}`, problems);
      const backupPath = path.join(OUT, `${vp.name}-backup.json`);
      await backup.saveAs(backupPath);
      const badPath = path.join(OUT, `${vp.name}-bad-backup.json`);
      await writeFile(badPath, JSON.stringify({ format: 'synk-genie-ledger', schemaVersion: 1, events: [{ id: 'x' }, { id: 'y', seq: 2 }] }));
      const countBefore = (await events()).length;
      let chooser;
      [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-qa="restore-replace"]')]);
      await chooser.setFiles(badPath);
      await page.waitForSelector('#toast >> text=쓸 수 있는 기록이 없어요');
      check((await events()).length === countBefore, `${vp.name}: 쓸 수 없는 백업이 원장을 바꿈`, problems);
      check(await page.locator('[data-qa="restore-confirm"]').count() === 0, `${vp.name}: 쓸 수 없는 백업에 확인 단계가 뜸`, problems);
      [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-qa="restore-replace"]')]);
      await chooser.setFiles(backupPath);
      await page.waitForSelector('[data-qa="restore-confirm"]');
      check((await page.textContent('[data-qa="restore-confirm"]')).includes('직전 백업은 자동으로 내려받아요'), `${vp.name}: 덮어쓰기 확인 문구가 다름`, problems);
      const [before] = await Promise.all([page.waitForEvent('download'), page.click('[data-qa="restore-confirm-yes"]')]);
      check(before.suggestedFilename().startsWith('synk-genie-before-restore-'), `${vp.name}: 직전 백업이 내려받아지지 않음(${before.suggestedFilename()})`, problems);
      const restored = JSON.parse(await readFile(backupPath, 'utf8')).events.length;
      await page.waitForFunction(guestRecord, {field:'matchesCount', expected:restored});
    }
    await page.click('#close-drawer');
    await page.waitForSelector('#drawer', { state: 'hidden' });
    check(await page.evaluate(() => document.activeElement?.id === 'open-drawer'), `${vp.name}: 서랍을 닫은 뒤 초점이 돌아오지 않음`, problems);

    if (!vp.touch) {
      // 두 탭: 다른 탭에서 지우면 이 탭이 따라오고, 이 탭이 저장해도 지운 원문이 되살아나지 않는다.
      const other = await context.newPage();
      other.on('pageerror', (err) => consoleErrors.push(`other pageerror: ${err.message}`));
      await other.goto(baseUrl, { waitUntil: 'networkidle' });
      await other.click('#open-drawer');
      await other.waitForSelector('#drawer:not([hidden]) [data-qa="memory-item"]');
      const victim = other.locator('[data-qa="memory-item"]').first();
      const victimKey = await victim.getAttribute('data-key');
      await victim.locator('[data-qa="memory-retract"]').click();
      await other.waitForFunction((k) => !document.querySelector(`[data-key="${k}"]`), victimKey);
      await page.click('#open-drawer');
      await page.waitForFunction((k) => !document.querySelector(`#drawer [data-key="${k}"]`), victimKey);
      await page.click('#close-drawer');
      await page.click('[data-qa="to-export"], [data-qa="skip-to-export"]').catch(() => {});
      await page.waitForSelector('.toggle');
      const baseVersion = await page.evaluate(guestRecord, {field:'version'});
      await other.evaluate(version => {
        window.toggleObserved = false;
        function observe(e) {
          if (e.key !== 'synk-genie:changed:v1' || Number(e.newValue) <= version) return;
          window.toggleObserved = true;
          removeEventListener('storage', observe);
        }
        addEventListener('storage', observe);
      }, baseVersion);
      await page.click('.toggle');
      await other.waitForFunction(() => window.toggleObserved);
      const stored = await events();
      const [vLayer, ...vRest] = victimKey.split('::');
      check(stored.some((e) => e.type === 'memory.retracted' && e.payload.targetLayer === vLayer && e.payload.canonicalKey === vRest.join('::')), `${vp.name}: 다른 탭의 철회가 이 탭 저장으로 사라짐`, problems);
      await other.click('[data-qa="reset-all"]');
      await other.click('[data-qa="reset-all"]');
      await page.waitForSelector('[data-qa="act1"]');
      check((await events()).length === 0, `${vp.name}: 다른 탭 초기화 뒤 기록이 남음`, problems);
      await other.close();
    }

    await context.close();
  } finally {
    await 닫기(browser);
  }
  check(shots.length === SHOTS_PER_VIEWPORT, `${vp.name}: 캡처 ${shots.length}장(기대 ${SHOTS_PER_VIEWPORT})`, problems);
  return { viewport: `${vp.width}x${vp.height}`, name: vp.name, problems, consoleErrors, failedRequests, shots, audits };
}

/** 서버 연결이 끊겼을 때와 서버가 새로 시작돼 토큰이 바뀌었을 때의 안내(일부러 실패시키므로 따로 센다). */
async function runEdgeCases(baseUrl) {
  const browser = await chromium.launch(launchOptions());
  const problems = [];
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR' });
    const page = await context.newPage();
    await page.route('**/api/health', (route) => route.abort());
    await page.goto(baseUrl);
    await page.waitForSelector('#mode-badge[data-mode="offline"]');
    check((await page.textContent('#mode-badge')).includes('서버 연결 확인 필요'), 'edge: 연결 실패가 체험 모드로 보임', problems);
    check(await page.isVisible('[data-qa="banner-offline"] [data-qa="reload"]'), 'edge: 연결 실패 안내에 새로 고침 단추가 없음', problems);
    await page.unroute('**/api/health');

    const stale = await context.newPage();
    await stale.route(`${baseUrl}/`, async (route) => {
      const res = await route.fetch();
      const body = (await res.text()).replace(/(<meta name="genie-token" content=")[0-9a-f]+/, '$1' + 'f'.repeat(64));
      await route.fulfill({ response: res, body });
    });
    await stale.goto(baseUrl);
    await stale.fill('[data-qa="topic"]', '주간 보고서');
    await stale.click('[data-qa="start"]');
    await stale.waitForSelector('[data-qa="banner-token"] [data-qa="reload"]');
    check((await stale.textContent('[data-qa="banner-token"]')).includes('새로 고침해 주세요'), 'edge: 토큰 오류 안내 문구가 다름', problems);
    await context.close();
  } finally {
    await 닫기(browser);
  }
  return { name: 'edge', viewport: '390x844', problems, consoleErrors: [], failedRequests: [], shots: [], audits: [] };
}

/**
 * 최종 마감 패치 회귀: 다른 탭 삭제로 취소된 요청이 단추를 멈추지 않고(P2-1), 저장 충돌로 버려진 사건을
 * 화면에 얹지 않으며(P2-3), 서랍에서 지운 딜레마에 3막에서 다시 답하면 4막으로 넘어간다(P1-A).
 */
async function runRegressionCases(baseUrl) {
  const browser = await chromium.launch(launchOptions());
  const problems = [];
  const consoleErrors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ko-KR' });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', (err) => consoleErrors.push(`regress pageerror: ${err.message}`));
    const events = () => page.evaluate(guestRecord, {field:'events'});
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.fill('[data-qa="topic"]', '주간 업무 보고 메일 쓰기');
    await page.click('[data-qa="start"]');
    await page.waitForSelector('[data-qa="round-label"]:has-text("라운드 1 / 3")');
    await page.locator('[data-qa="ab-choose"]').first().click();
    await page.waitForSelector('[data-qa="next-round"]');

    // P2-1: 2라운드를 받아 오는 동안 다른 탭이 기억을 지워 요청이 취소돼도 같은 화면의 단추가 멈추지 않는다.
    let release;
    const held = new Promise((r) => { release = r; });
    await page.route('**/api/generate-ab', async (route) => {
      await held;
      await route.continue().catch(() => {});
    });
    await page.click('[data-qa="next-round"]');
    await page.waitForSelector('[data-qa="act2"] [data-qa="round-label"]', { state: 'detached' });
    const other = await context.newPage();
    other.on('pageerror', (err) => consoleErrors.push(`regress other pageerror: ${err.message}`));
    await other.goto(baseUrl, { waitUntil: 'networkidle' });
    await other.click('#open-drawer');
    await other.waitForSelector('#drawer:not([hidden]) [data-key="context::skill"]');
    await other.locator('[data-key="context::skill"] [data-qa="memory-retract"]').click();
    await other.waitForFunction(() => !document.querySelector('[data-key="context::skill"]'));
    const unstuck = await page.waitForSelector('[data-qa="round-label"]:has-text("라운드 1 / 3")', { timeout: 5000 }).then(() => true, () => false);
    check(unstuck, 'regress: 다른 탭 삭제로 요청이 취소된 뒤 「글을 준비하고 있어요」에 멈춤', problems);
    check(await page.isVisible('[data-qa="next-round"]'), 'regress: 취소 뒤 「다음 라운드」 단추가 다시 열리지 않음', problems);
    release();
    await page.unroute('**/api/generate-ab');
    await other.close();

    // P2-3: 저장이 다른 탭과 부딪혀 기록이 그 판으로 맞춰지면, 버려진 선택과 라운드를 화면에 얹지 않는다.
    await page.evaluate(guestRecord, {field:'advanceRev'});
    await page.click('[data-qa="next-round"]');
    await page.waitForSelector('#toast >> text=다른 탭에서 먼저 바뀐 기록');
    const stayed = await page.waitForSelector('[data-qa="round-label"]:has-text("라운드 1 / 3")', { timeout: 5000 }).then(() => true, () => false);
    check(stayed, 'regress: 저장 충돌로 버려진 라운드가 화면에 올라감', problems);
    check(!(await events()).some((e) => e.type === 'ab.chosen'), 'regress: 저장 충돌로 버려진 선택이 원장에 남음', problems);
    await page.click('[data-qa="next-round"]');
    await page.waitForSelector('[data-qa="round-label"]:has-text("라운드 2 / 3")');
    let ev = await events();
    const r1 = ev.find((e) => e.type === 'ab.presented' && e.payload.roundIndex === 1);
    check(ev.filter((e) => e.type === 'ab.chosen' && e.payload.roundId === r1?.payload.roundId).length === 1, 'regress: 다시 누른 뒤 1라운드 선택이 한 번 저장되지 않음', problems);
    check(ev.some((e) => e.type === 'ab.presented' && e.payload.roundIndex === 2), 'regress: 다시 누른 뒤 2라운드가 원장에 없음', problems);
    for (const round of [2, 3]) {
      await page.waitForSelector(`[data-qa="round-label"]:has-text("라운드 ${round} / 3")`);
      await page.locator('[data-qa="ab-choose"]').first().click();
      await page.waitForSelector('[data-qa="next-round"]');
      await page.click('[data-qa="next-round"]');
    }

    // P1-A: 3막에서 첫 딜레마에 답하고 서랍에서 지운 뒤, 다시 물을 때 답하면 4막으로 넘어간다.
    await page.waitForSelector('[data-qa="dilemma-label"]:has-text("질문 1 / 3")');
    await page.locator('[data-qa="dilemma-choice"]:not([disabled])').first().click();
    await page.waitForSelector('[data-qa="dilemma-label"]:has-text("질문 2 / 3")');
    const firstId = (await events()).find((e) => e.type === 'dilemma.answered').payload.dilemmaId;
    await page.click('#open-drawer');
    const row = page.locator(`#drawer [data-key$="::dilemma:${firstId}"]`);
    await row.waitFor();
    await row.locator('[data-qa="memory-retract"]').click();
    await page.waitForFunction((id) => !document.querySelector(`#drawer [data-key$="::dilemma:${id}"]`), firstId);
    await page.click('#close-drawer');
    // 남은 질문(지운 첫 질문 포함)에 차례로 답한다. 고치기 전에는 첫 질문이 끝없이 다시 나왔다.
    let reached = false;
    let firstAsked = 0;
    for (let i = 0; i < 6 && !reached; i += 1) {
      await page.waitForSelector('[data-qa="proof"], [data-qa="dilemma-choice"]:not([disabled])');
      if (await page.locator('[data-qa="proof"]').count()) { reached = true; break; }
      if ((await page.textContent('[data-qa="dilemma-label"]')).includes('질문 1 / 3')) firstAsked += 1;
      const label = await page.textContent('[data-qa="dilemma-label"]');
      await page.locator('[data-qa="dilemma-choice"]:not([disabled])').first().click();
      await page.waitForFunction((l) => document.querySelector('[data-qa="proof"]')
        || (document.querySelector('[data-qa="dilemma-label"]')?.textContent !== l && document.querySelector('[data-qa="dilemma-choice"]:not([disabled])')), label, { timeout: 5000 }).catch(() => {});
    }
    if (!reached) reached = await page.waitForSelector('[data-qa="proof"]', { timeout: 5000 }).then(() => true, () => false);
    check(firstAsked === 1, `regress: 지운 첫 질문을 ${firstAsked}번 물음(기대 1번)`, problems);
    check(reached, 'regress: 지운 딜레마에 다시 답해도 3막이 같은 질문을 되풀이함', problems);
    ev = await events();
    check(ev.some((e) => e.type === 'memory.revived' && e.payload.canonicalKey === `dilemma:${firstId}`), 'regress: 다시 답한 딜레마의 복구 사건이 없음', problems);
    await context.close();
  } finally {
    await 닫기(browser);
  }
  return { name: 'regress', viewport: '1440x900', problems, consoleErrors, failedRequests: [], shots: [], audits: [] };
}

화면시험({ 분: 8 }, async () => {
  if (customOutput) {
    await mkdir(path.dirname(OUT), {recursive:true});
    await mkdir(OUT);
  } else {
    await rm(OUT, { recursive: true, force: true });
    await mkdir(OUT, { recursive: true });
  }
  const app = createGenieServer({ port: 0, mode: 'demo' });
  const { url } = await app.listen(0);
  const results = [];
  try {
    for (const vp of VIEWPORTS) results.push(await run(vp, url));
    results.push(await runEdgeCases(url));
    results.push(await runRegressionCases(url));
  } finally {
    await app.close();
  }
  await writeFile(path.join(OUT, 'result.json'), `${JSON.stringify(results, null, 2)}\n`);
  let failed = false;
  let total = 0;
  for (const r of results) {
    const bad = r.problems.length + r.consoleErrors.length + r.failedRequests.length;
    if (bad) failed = true;
    total += r.shots.length;
    process.stdout.write(`${r.name} ${r.viewport}: 문제 ${r.problems.length}, 콘솔 오류 ${r.consoleErrors.length}, 실패 요청 ${r.failedRequests.length}, 캡처 ${r.shots.length}장\n`);
    for (const p of [...r.problems, ...r.consoleErrors, ...r.failedRequests]) process.stdout.write(`  - ${p}\n`);
  }
  process.stdout.write(`캡처 모두 ${total}장: ${path.relative(REPO, OUT)}\n`);
  process.stdout.write(failed ? '결과: 실패\n' : '결과: 모두 통과\n');
  process.exitCode = failed ? 1 : 0;
});
