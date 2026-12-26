// node experiences/study-cost-check/qa/screen.mjs
// 실제 Chrome(channel: 'chrome')으로 원본을 synk.im 주소처럼 열어 320 · 390 · 1440px × 한국어 · 영어 · 몽골어를 확인한다.
// 확인: 가로 넘침과 글 잘림 0, 콘솔 오류와 실패 요청 0, 실제 그려진 글꼴(한글 · 키릴 · ₮에 DM Mono 없음),
// 브라우저 언어 자동 감지, 고르기 3번 + 복사 1번, 복사 실패 때 수동 복사 칸, 저장 거부 뒤 다시 들어오기,
// 좁은 화면의 조건 접기(조건 바꾸기), 바깥 링크 ↗ 줄바꿈 없음, 환율 오류 때 앞 환율 해제, 수동 복사 칸의 필터 동기화,
// 칩과 직접 입력 동기화, 「null」 글자 없음, 90일 경과 장학금 미차감.
// 3차: 평면 언어 탭, 고른 과정 칩만 주 타일, 직접 입력 안내가 입력칸 위, 결과 위 뒤로가기 없음, 판 아래 라벨 항목,
// 넓은 화면 위 2열 + 아래 카드 열 수(1 · 2 · 3) + 붙어 따라오는 패널 없음, 최대 금액(20000) 넘침 0, 몽골어 영어 요강 인용 상자와 용어 풀이,
// 칩 → 직접 입력 → 과정 변경 때 적은 금액 유지, 늦게 실패한 복사가 최신 조건표로 수동 칸을 채움, 만료일 뒤에도 깨지지 않는 표지.
// 4차: 늦게 거절된 복사의 대체 복사가 최신 클립보드를 덮지 않음, 결과 화면 자금 비우기(금액 입력 필요 · 복사 막힘 · 재정 확인 필요),
// 만료 시험 날짜를 정본 확인일 + 120일로 계산, 검정 판 밖 몽골 서류 · 예정 안내, 대학 카드 세로 띠 없음 · 3열 align-items: start.
// r9: 다른 과정 기준은 밑줄 없는 보조 알약, 좁은 화면 조건 바꾸기는 연한 카드 바, 넓은 화면 검정 판 빈 띠 없음(왼쪽 열 자연 높이),
// 대학 카드 상자 · 칩 · 회색 비용 상자 없음, 상세 보기 줄 가로 정렬, 안내 소제목 13.5px, ₩ 기호만 작게.
// 캡처와 결과는 .tmp/study-cost-check-qa/에 남긴다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { files } from '../../play-common/me/build.mjs';
import { syncStudyData } from '../sync-data.mjs';

syncStudyData();
const { evaluate, fundChips, buildSummary, hiddenText, dataNoteText, conditionsLine, glossaryText, hasConditionalScholarship, hasNextPublishedSchedule, MAX_FUNDS_MANWON, RULES, PROGRAMS } = await import('../core.mjs');
const { t, formatGap } = await import('../i18n.mjs');

const source = path.resolve(import.meta.dirname, '..');
const output = path.resolve(source, '../../.tmp/study-cost-check-qa');
const site = new URL('https://synk.im/study-abroad/check/');
const mimes = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const ME = files(); // SYNK 앱들이 함께 부르는 /assets/me/
const LOCALES = { ko: 'ko-KR', en: 'en-US', mn: 'mn-MN' };
fs.mkdirSync(output, { recursive: true });
for (const f of fs.readdirSync(output)) if (/\.(png|json)$/.test(f)) fs.rmSync(path.join(output, f));

const browser = await chromium.launch(process.env.SYNK_PLAYWRIGHT_CHROMIUM
  ? { executablePath: process.env.SYNK_PLAYWRIGHT_CHROMIUM } : { channel: 'chrome' });
const results = [];

async function open({ width, locale, storageBlocked = false, clipboard = false }) {
  const height = width < 800 ? 844 : 900;
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: 1, isMobile: width < 800, hasTouch: width < 800,
    serviceWorkers: 'block', reducedMotion: 'reduce', locale, timezoneId: 'Asia/Ulaanbaatar'
  });
  const errors = [];
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  page.on('requestfailed', (r) => errors.push('requestfailed ' + r.url() + ' ' + r.failure()?.errorText));
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const shared = url.origin === site.origin && url.pathname.startsWith('/assets/me/') && ME[path.basename(url.pathname)];
    if (shared) return route.fulfill({ contentType: mimes[path.extname(url.pathname)], body: shared });
    // 공개 사본 생성기가 붙이는 방문 송신 파일은 원본에 없다. 이 화면이 직접 부르는 자산만 원본에서 낸다.
    if (req.method() !== 'GET' || url.origin !== site.origin || !url.pathname.startsWith(site.pathname)) {
      errors.push('unexpected request ' + req.method() + ' ' + url.href);
      return route.abort();
    }
    const rel = url.pathname.slice(site.pathname.length) || 'index.html';
    const file = path.join(source, rel);
    const mime = mimes[path.extname(file)];
    if (!mime || !/^[\w./-]+$/.test(rel) || rel.includes('..') || !fs.existsSync(file)) {
      errors.push('missing asset ' + rel);
      return route.fulfill({ status: 404, body: '' });
    }
    return route.fulfill({ contentType: mime, body: fs.readFileSync(file) });
  });
  await page.addInitScript(({ blocked, allow }) => {
    if (blocked) {
      Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('저장 거부 시험', 'SecurityError'); } });
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('저장 거부 시험', 'SecurityError'); } });
    }
    window.qaCopies = [];
    window.qaClipboard = allow;
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(v) {
          // qaHold가 있으면 시험이 qaRelease()를 부를 때까지 복사 응답을 늦춘다(늦은 응답 경쟁 시험).
          if (window.qaHold) await new Promise((done) => { window.qaRelease = done; });
          if (!window.qaClipboard) throw new DOMException('복사 거부 시험', 'NotAllowedError');
          window.qaCopies.push(v);
        }
      }
    });
    // 옛 방식 대체 복사. qaExecOk가 참이면 붙인 임시 글상자의 글을 복사한 것으로 남긴다(늦은 대체 복사 경쟁 시험).
    window.qaExecCalls = 0;
    window.qaExecOk = false;
    document.execCommand = (cmd) => {
      window.qaExecCalls++;
      if (cmd !== 'copy' || !window.qaExecOk) return false;
      const area = [...document.body.querySelectorAll(':scope > textarea')].at(-1);
      window.qaCopies.push(area ? area.value : '');
      return true;
    };
    window.qaClicks = 0;
    window.qaKeys = 0;
    addEventListener('click', () => { window.qaClicks++; }, true);
    addEventListener('keydown', () => { window.qaKeys++; }, true);
  }, { blocked: storageBlocked, allow: clipboard });
  const client = await context.newCDPSession(page);
  await client.send('DOM.enable');
  await client.send('CSS.enable');
  return { context, page, client, errors };
}

/** 실제로 그려진 글꼴 이름(웹 글꼴만). */
async function fontsOf(client, selector) {
  const { root } = await client.send('DOM.getDocument', { depth: -1 });
  const { nodeIds } = await client.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector });
  const names = new Set();
  for (const nodeId of nodeIds.slice(0, 6)) {
    const { fonts } = await client.send('CSS.getPlatformFontsForNode', { nodeId });
    for (const f of fonts) if (f.glyphCount > 0) names.add((f.isCustomFont ? '' : 'system:') + f.familyName);
  }
  return [...names];
}

async function layoutCheck(page, stage) {
  await page.evaluate(async () => { await document.fonts.ready; await new Promise(requestAnimationFrame); });
  const layout = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const out = [];
    for (const el of document.querySelectorAll('#app *')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || !el.checkVisibility()) continue;
      // 화면 읽기 전용 글(.vh)은 일부러 1px로 잘라 둔다.
      if (el.classList.contains('vh')) continue;
      const name = el.tagName + '.' + el.className;
      if (r.left < -1 || r.right > width + 1) out.push('넘침 ' + name);
      if (['INPUT', 'TEXTAREA', 'svg', 'path'].includes(el.tagName)) continue;
      // 한 줄로 두는 글(큰 숫자, 날짜, 금액)이 제 상자를 넘으면 잘림이다.
      if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).whiteSpace === 'nowrap') out.push('잘림 ' + name + ' ' + el.textContent.slice(0, 30));
      const p = el.parentElement;
      if (p && p.id !== 'app') {
        const pr = p.getBoundingClientRect();
        if (r.right > pr.right + 1.5 && getComputedStyle(p).overflow !== 'visible') out.push('부모 밖 ' + name);
      }
    }
    return { width, pageWidth: document.documentElement.scrollWidth, out };
  });
  assert.ok(layout.pageWidth <= layout.width + 1, stage + ' 페이지 너비 ' + layout.pageWidth + ' > ' + layout.width);
  assert.deepEqual(layout.out, [], stage + ' 가로 넘침 또는 잘림');
  return layout;
}

/** 입력칸의 안내 글(placeholder)이 칸 안에 다 들어가는지. 그려질 글꼴로 너비를 잰다. */
async function placeholderCheck(page, stage) {
  await page.evaluate(async () => { await document.fonts.ready; });
  const cut = await page.evaluate(() => {
    const ctx = document.createElement('canvas').getContext('2d');
    const out = [];
    for (const input of document.querySelectorAll('input[placeholder]')) {
      if (!input.checkVisibility()) continue;
      const cs = getComputedStyle(input);
      ctx.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
      const room = input.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const need = ctx.measureText(input.placeholder).width;
      if (need > room + 1) out.push(input.id + ' ' + input.placeholder + ' ' + Math.round(need) + '>' + Math.round(room));
    }
    return out;
  });
  assert.deepEqual(cut, [], stage + ' 입력칸 안내 글 잘림');
}

/** 차액이 있으면 .hero-num의 값을, 만료일 뒤처럼 없으면 대체 표지(.hero-status · 복사 단추)를 본다. */
async function heroGapOrStatus(page, expected, stage) {
  if (expected.hero.gap !== null) {
    assert.equal(await page.locator('.hero .hero-num').getAttribute('data-gap'), String(expected.hero.gap), stage);
  } else {
    assert.equal(await page.locator('.hero .hero-num').count(), 0, stage);
    assert.equal(await page.locator('.hero .hero-status').count(), 1, stage);
    assert.equal(await page.locator('#btn-copy').count(), 1, stage);
  }
}

/** 「내 조건」 패널: 고른 자금 칩은 검정 바탕, 2번 질문은 제목과 시험 이름 부제 두 줄. */
async function mineLook(page, name, lang) {
  const m = await page.evaluate(() => {
    const on = document.querySelector('.mine-in .seg.is-chips button[aria-pressed=true]');
    const label = [...document.querySelectorAll('.mine-in .label')].find((n) => n.querySelector('.label-sub'));
    return {
      borderWidth: on ? getComputedStyle(on).borderTopWidth : null, bg: on ? getComputedStyle(on).backgroundColor : null,
      title: label ? [...label.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('') : null,
      sub: label?.querySelector('.label-sub').textContent, subDisplay: label ? getComputedStyle(label.querySelector('.label-sub')).display : null
    };
  });
  assert.deepEqual(m, { borderWidth: '1px', bg: 'rgb(11, 11, 11)', title: t(lang, 'q2'), sub: t(lang, 'q2Hint'), subDisplay: 'block' }, name + ' 내 조건 모양');
}

const isSuit = (n) => /^SUIT/i.test(n);
const isInter = (n) => /^Inter Tight/i.test(n);
const isMono = (n) => /^DM Mono/i.test(n);

async function shot(page, name) {
  const file = name + '.png';
  await page.screenshot({ path: path.join(output, file), fullPage: true, animations: 'disabled' });
  return file;
}

/** 바깥 링크의 ↗가 마지막 낱말과 한 줄에 묶여 있는지(혼자 다음 줄로 떨어지지 않는지). */
async function arrowCheck(page, stage) {
  const bad = await page.evaluate(() => {
    const out = [];
    for (const a of document.querySelectorAll('#app a[target=_blank]')) {
      if (!a.checkVisibility()) continue;
      const tail = a.querySelector('.nowrap');
      if (!tail || !tail.textContent.endsWith('↗')) { out.push('묶음 없음 ' + a.textContent.slice(0, 30)); continue; }
      if (getComputedStyle(tail).whiteSpace !== 'nowrap') out.push('nowrap 아님 ' + a.textContent.slice(0, 30));
      // 묶음 상자가 한 줄(사각형 하나)이면 ↗는 앞 낱말과 같은 줄이다.
      if (tail.getClientRects().length !== 1) out.push('↗ 줄바꿈 ' + a.textContent.slice(0, 30));
      if ((a.textContent.match(/↗/g) || []).length !== 1) out.push('↗ 개수 ' + a.textContent.slice(0, 30));
    }
    return out;
  });
  assert.deepEqual(bad, [], stage + ' 바깥 링크 ↗');
}

/** 화면 어디에도 「null」 · 「undefined」 글자가 찍히지 않았는지. */
async function nullCheck(page, stage) {
  const text = await page.locator('#app').innerText();
  assert.doesNotMatch(text, /\bnull\b|\bundefined\b/, stage + ' null 글자');
}

/** 모든 카드의 첫 줄이 접수 상태 표지인지. */
async function statusCheck(page, stage) {
  const bad = await page.locator('.pg-in').evaluateAll((list) => list.filter((n) => !n.firstElementChild?.classList.contains('status')).length);
  assert.equal(bad, 0, stage + ' 접수 상태 자리');
}

async function flow({ width, lang, clipboard }) {
  const name = width + '-' + lang;
  const { context, page, client, errors } = await open({ width, locale: LOCALES[lang], clipboard });
  const record = { name, width, lang, shots: [], fonts: {} };
  try {
    await page.goto(site.href, { waitUntil: 'load' });
    await page.locator('h1.h1').waitFor();
    // 브라우저 언어로 자동으로 열린다(주소에 언어를 붙이지 않는다).
    assert.equal(await page.evaluate(() => document.documentElement.lang), lang, name + ' 자동 언어');
    assert.equal(new URL(page.url()).search, '');
    assert.equal(await page.locator('h1.h1').innerText(), t(lang, 'title'));
    assert.equal(await page.locator('[data-notice]').innerText(), t(lang, 'notice'));
    // 1화면: 과정을 고르면 칩이 그 비자 기준 둘을 맨 앞에 둔다.
    await page.locator('[data-key="track:undergraduate"]').click();
    await page.locator('[data-key="topik:3"]').click();
    const chipTexts = await page.locator('.seg.is-chips button').allInnerTexts();
    assert.equal(chipTexts.length, 4);
    assert.deepEqual(await page.locator('.seg.is-chips button').evaluateAll((b) => b.map((x) => x.getAttribute('data-key'))),
      fundChips(undefined, 'undergraduate').map((c) => 'chip:' + c.manwon));
    // 고른 과정(D-2)의 칩 둘만 큰 주 타일이고, 다른 과정(D-4) 둘은 아래 작은 보조 단추다.
    const tiers = await page.evaluate(() => {
      const keys = (sel) => [...document.querySelectorAll(sel)].map((b) => ({ visa: b.querySelector('.code').textContent, h: b.getBoundingClientRect().height, top: b.getBoundingClientRect().top }));
      return { main: keys('.seg.is-chips:not(.is-other) button'), other: keys('.seg.is-chips.is-other button'), otherH: document.querySelector('.chips-other-h')?.textContent };
    });
    assert.deepEqual(tiers.main.map((x) => x.visa), ['D-2', 'D-2'], name + ' 주 타일');
    assert.deepEqual(tiers.other.map((x) => x.visa), ['D-4', 'D-4'], name + ' 보조 단추');
    assert.equal(tiers.otherH, t(lang, 'chipOther'));
    // [6차 01] 다른 과정 기준 단추는 「금액 · D-4 지역」 한 줄 글 하나(밑줄이 두 조각으로 갈라지지 않는다).
    const otherLines = await page.locator('.seg.is-chips.is-other button').evaluateAll((list) => list.map((b) => ({
      kids: b.children.length, line: b.firstElementChild?.className, rects: b.firstElementChild?.getClientRects().length, text: b.textContent
    })));
    for (const o of otherLines) {
      assert.deepEqual([o.kids, o.line, o.rects], [1, 'chip-line', 1], name + ' 보조 단추 한 줄 ' + JSON.stringify(o));
      assert.match(o.text, / · D-4 /, name + ' 보조 단추 글 ' + o.text);
    }
    assert.ok(Math.min(...tiers.main.map((x) => x.h)) > Math.max(...tiers.other.map((x) => x.h)) + 8, name + ' 주 타일이 더 크다');
    assert.ok(Math.min(...tiers.other.map((x) => x.top)) > Math.max(...tiers.main.map((x) => x.top)), name + ' 보조 단추가 아래');
    // 「직접 적기」 안내는 입력칸 바로 위(검정 단추 아래가 아니다).
    const labelPos = await page.evaluate(() => {
      const label = document.querySelector('label[for=funds]');
      return { next: label.nextElementSibling?.classList.contains('row'), gap: document.querySelector('#funds').getBoundingClientRect().top - label.getBoundingClientRect().bottom };
    });
    assert.equal(labelPos.next, true, name + ' 안내 다음이 입력 줄');
    assert.ok(labelPos.gap >= 0 && labelPos.gap < 24, name + ' 안내와 입력칸 사이 ' + labelPos.gap);
    // 언어 전환은 평면 글자 탭(회색 홈 · 입체 알약 없음).
    const tabs = await page.evaluate(() => {
      const bar = document.querySelector('.langs');
      const on = bar.querySelector('[aria-pressed=true]');
      const cs = getComputedStyle(on);
      return { seg: bar.classList.contains('seg'), barBg: getComputedStyle(bar).backgroundColor, img: cs.backgroundImage, n: bar.querySelectorAll('button').length };
    });
    assert.deepEqual(tabs, { seg: false, barBg: 'rgba(0, 0, 0, 0)', img: 'none', n: 3 }, name + ' 평면 언어 탭');
    // 고른 과정은 검정 바탕, 질문은 상자와 선 없이 30px 여백으로 나누고, 다른 과정 기준은 밑줄 없이 1px 테두리를 두른 연회색 단추다.
    const look = await page.evaluate(() => {
      const on = document.querySelector('.seg:not(.is-chips) button[aria-pressed=true]');
      const cs = getComputedStyle(on);
      const cards = [...document.querySelectorAll('.wrap > .card')].map((n) => {
        const c = getComputedStyle(n);
        return [c.borderTopLeftRadius, c.borderLeftWidth, c.borderTopWidth, c.borderTopColor].join(' ');
      });
      const other = getComputedStyle(document.querySelector('.seg.is-chips.is-other button'));
      const more = getComputedStyle(document.querySelector('.wrap > details.more'));
      const qs = [...document.querySelectorAll('.wrap > .card')].map((n) => n.getBoundingClientRect());
      const mine = document.querySelector('#funds').closest('.field');
      const q2 = document.querySelector('#q2');
      return { segImg: cs.backgroundImage, segBg: cs.backgroundColor, segInset: /inset/.test(cs.boxShadow), cards: [...new Set(cards)],
        otherBorder: other.borderTopWidth, otherBg: other.backgroundColor, otherLine: other.textDecorationLine, otherRadius: other.borderTopLeftRadius, otherColor: other.color, moreLine: more.borderTopWidth,
        qGaps: [...new Set(qs.slice(1).map((r, i) => Math.round(r.top - qs[i].bottom)))], fieldBorder: getComputedStyle(mine).borderTopColor, q2Title: [...q2.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(''),
        q2Sub: q2.querySelector('small')?.textContent };
    });
    assert.deepEqual(look, {
      segImg: 'none', segBg: 'rgb(11, 11, 11)', segInset: false, cards: ['0px 0px 0px rgb(11, 11, 11)'],
      otherBorder: '1px', otherBg: 'rgb(242, 242, 242)', otherLine: 'none', otherRadius: '6px', otherColor: 'rgb(58, 58, 58)', moreLine: '1px', qGaps: [30], fieldBorder: 'rgba(0, 0, 0, 0.18)', q2Title: t(lang, 'q2'), q2Sub: t(lang, 'q2Hint')
    }, name + ' 1화면 모양');
    if (lang === 'mn') assert.equal(look.q2Title, 'Одоо солонгос хэлний түвшин хэд вэ?');
    // 다른 과정 기준 단추 사이는 6px이고 속 글자에도 밑줄이 없다.
    const otherGap = await page.evaluate(() => {
      const box = document.querySelector('.seg.is-chips.is-other');
      const inner = [...box.querySelectorAll('*')].some((n) => getComputedStyle(n).textDecorationLine !== 'none');
      return { gap: getComputedStyle(box).columnGap, inner };
    });
    assert.deepEqual(otherGap, { gap: '6px', inner: false }, name + ' 보조 알약 간격');
    await layoutCheck(page, name + ' 1화면');
    await placeholderCheck(page, name + ' 1화면');
    record.fonts.title = await fontsOf(client, 'h1.h1');
    record.fonts.code = await fontsOf(client, '.seg .code');
    record.shots.push(await shot(page, name + '-1-조건'));
    // 칩을 고르는 순간 결과 화면이 열린다(별도 「결과 보기」 없음).
    await page.locator('.seg.is-chips button').first().click();
    // 결과가 열린 표지는 자료가 90일을 넘어도 늘 있는 복사 단추로 기다린다(차액 .hero-num은 그때 없다).
    await page.locator('#btn-copy').waitFor();
    const expected = evaluate({ track: 'undergraduate', topik: 3, fundsManwon: fundChips(undefined, 'undergraduate')[0].manwon });
    if (expected.hero.gap !== null) assert.equal(await page.locator('.hero .hero-num').getAttribute('data-gap'), String(expected.hero.gap));
    else assert.equal(await page.locator('.hero .hero-num').count(), 0);
    assert.equal(await page.locator('.pg').count(), expected.programs.length);
    assert.equal(await page.locator('[data-closed]').count(), expected.closedCount);
    assert.equal(await page.locator('[data-missing]').count(), expected.programs.filter((x) => x.costs.missing.length).length);
    assert.equal(await page.locator('[data-notice]').innerText(), t(lang, 'notice'));
    assert.equal(await page.locator('a.cta-2[data-app]').getAttribute('href'), 'https://synk.im/path/app/');
    const note = dataNoteText(expected, lang);
    assert.equal(await page.locator('[data-data-note]').count(), note ? 1 : 0);
    if (note) assert.equal(await page.locator('[data-data-note]').innerText(), note);
    if (lang === 'en') assert.equal(note, 'TOPIK = Korean proficiency test · KIIP = Korea Immigration & Integration Program');
    if (lang === 'mn') {
      assert.equal(note, 'Их сургуулиудын нийтэлсэн мэдээллийг англиар хураангуйлан үзүүлэв. (TOPIK: Солонгос хэлний шалгалт · KIIP: Солонгосын нийгэмд дасан зохицох хөтөлбөр)');
      assert.equal(await page.locator('.pg-nm').first().getAttribute('lang'), 'en');
      assert.match(await page.locator('.pg-nm').first().innerText(), /University/);
    }
    for (const p of expected.programs) {
      const card = page.locator(`[data-program="${p.id}"]`);
      assert.equal(await card.locator('[data-total]').getAttribute('data-total'), String(p.costs.total));
    }
    await layoutCheck(page, name + ' 2화면');
    await arrowCheck(page, name + ' 2화면');
    await nullCheck(page, name + ' 2화면');
    await statusCheck(page, name + ' 2화면');
    // 조건을 고치는 곳은 「내 조건」 한 곳이다(결과 위 뒤로가기 단추 없음).
    assert.equal(await page.locator('[data-key="back"], .back').count(), 0, name + ' 뒤로가기 없음');
    // 검정 판 안에는 한 줄 출처만, 몽골 서류 · 예정 안내는 판과 복사 단추 아래 밝은 안내 줄(위쪽 전체 폭 소제목)이다.
    assert.equal(await page.locator('.hero [data-meta="source"]').count(), expected.hero.rule || expected.hero.staleRule ? 1 : 0, name + ' 판 안 출처');
    assert.equal(await page.locator('.hero [data-note], .hero .hero-meta').count(), 0, name + ' 판 안에 서류 · 예정 안내 없음');
    const noteWant = [];
    if (expected.proof) noteWant.push(t(lang, 'proofLabel'));
    for (const _ of expected.waivers) noteWant.push(t(lang, 'planLabel'));
    // [6차 02] 좁은 화면: 몽골 서류 · 예정 안내는 핵심 요약 한 줄이 보이는 접이식 안내로 접혀 있고, 누르면 전문과 KVAC 링크가 열린다.
    // 넓은 화면: 요약 줄 없이 늘 펼친 가로 2열 띠.
    const foldTitles = [];
    if (expected.proof) foldTitles.push(t(lang, 'proofLabel'));
    if (expected.waivers.length) foldTitles.push(t(lang, 'planLabel'));
    const foldSub = expected.proof ? t(lang, 'foldProof', { issued: expected.proof.issuedWithinDays, held: expected.proof.heldDays }) : '';
    const fold = page.locator('details[data-policy-fold]');
    assert.equal(await fold.count(), foldTitles.length ? 1 : 0, name + ' 접이식 안내');
    if (foldTitles.length && width < 1024) {
      assert.equal(await fold.evaluate((d) => d.open), false, name + ' 안내 접힘');
      assert.equal(await page.locator('.policy-title').innerText(), foldTitles.join(' · '), name + ' 안내 제목 줄');
      if (foldSub) assert.equal(await page.locator('.policy-sub').innerText(), foldSub, name + ' 안내 부제 줄');
      if (expected.proof) assert.equal(await page.locator('[data-note="proofLabel"] a.ext').isVisible(), false, name + ' 접힌 동안 KVAC 링크 숨김');
      await page.locator('[data-key="policy"]').click();
      assert.equal(await fold.evaluate((d) => d.open), true, name + ' 안내 펼침');
      if (expected.proof) assert.equal(await page.locator('[data-note="proofLabel"] a.ext').isVisible(), true, name + ' 펼친 뒤 KVAC 링크');
    } else if (foldTitles.length) {
      assert.equal(await fold.evaluate((d) => d.open), true, name + ' 넓은 화면 안내 펼침');
      assert.equal(await page.locator('[data-key="policy"]').isVisible(), false, name + ' 넓은 화면 요약 줄 숨김');
    }
    assert.deepEqual(await page.locator('.side-notes .side-note-h').allInnerTexts(), noteWant, name + ' 판 아래 안내 소제목');
    const noteHeads = await page.locator('.side-note-h').evaluateAll((list) => list.map((h) => {
      const r = document.createRange(); r.selectNodeContents(h);
      const lines = new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
      return { text: h.textContent, lines, w: h.getBoundingClientRect().width, side: h.closest('.side-note').getBoundingClientRect().width - 4 };
    }));
    // 안내 줄 속 날짜는 한 줄로 묶여 있다(「2026-10-」 / 「07」로 쪼개지지 않는다).
    const splitDates = await page.locator('.side-note .nobr').evaluateAll((list) => list.filter((n) => n.getClientRects().length !== 1).map((n) => n.textContent));
    assert.deepEqual(splitDates, [], name + ' 안내 날짜 쪼개짐');
    if (expected.waivers.length) assert.ok(await page.locator('[data-note="planLabel"] .nobr').count() > 0, name + ' 예정 안내 날짜 묶음');
    for (const h of noteHeads) {
      assert.equal(h.lines, 1, name + ' 소제목 한 줄 ' + JSON.stringify(h));
      assert.ok(h.w >= h.side - 8, name + ' 소제목 전체 폭 ' + JSON.stringify(h));
    }
    if (foldTitles.length && width < 1024) {
      await page.locator('[data-key="policy"]').click();
      assert.equal(await fold.evaluate((d) => d.open), false, name + ' 안내 다시 접힘');
      // 펼침 · 접힘 두 번은 점검용이라 「고르기 3번 + 복사 1번」 셈에서 뺀다.
      await page.evaluate(() => { window.qaClicks -= 2; });
    }
    // 판 아래 안내 줄은 밝은 바탕(검정 판 밖)이고, 수도권 토글은 위 비교 칸과 14px 이상 떨어진다.
    const heroLook = await page.evaluate(() => {
      const t = document.querySelector('.hero [data-key="metro"]');
      const prev = t.previousElementSibling;
      const notes = document.querySelector('.side-notes');
      return { gap: t.getBoundingClientRect().top - prev.getBoundingClientRect().bottom, notesBg: getComputedStyle(notes).backgroundColor, inHero: Boolean(notes.closest('.hero')) };
    });
    assert.ok(heroLook.gap >= 13.5, name + ' 수도권 토글 위 간격 ' + heroLook.gap);
    // [r9 C016] 검정 판은 내용만 감싼다: 수도권 토글과 출처 줄 사이, 출처 줄과 판 바닥 사이에 빈 검은 띠가 없다.
    const band = await page.evaluate(() => {
      const hero = document.querySelector('.hero');
      const tg = hero.querySelector('[data-key="metro"]').getBoundingClientRect();
      const src = hero.querySelector('.hero-src');
      const last = (src || hero.querySelector('[data-key="metro"]')).getBoundingClientRect();
      return { above: src ? src.getBoundingClientRect().top - tg.bottom : 0, below: hero.getBoundingClientRect().bottom - last.bottom - parseFloat(getComputedStyle(hero).paddingBottom) };
    });
    assert.ok(band.above <= 44 && band.below <= 2, name + ' 검정 판 빈 띠 ' + JSON.stringify(band));
    // [r9 04] 큰 숫자의 ₩만 작고 가벼운 기호 조각이고, 글 전체는 formatGap 그대로다.
    if (expected.hero.gap !== null) {
      const cur = await page.evaluate(() => {
        const num = document.querySelector('.hero .hero-num');
        const c = num.querySelector('.hero-cur');
        return { text: num.textContent, curs: num.querySelectorAll('.hero-cur').length, curText: c?.textContent ?? null,
          kids: [...num.children].every((k) => k.classList.contains('hero-cur')),
          smaller: c ? parseFloat(getComputedStyle(c).fontSize) < parseFloat(getComputedStyle(num).fontSize) : null,
          lighter: c ? Number(getComputedStyle(c).fontWeight) < Number(getComputedStyle(num).fontWeight) : null,
          mono: /Mono/.test(getComputedStyle(c || num).fontFamily) };
      });
      const want = formatGap(expected.hero.gap, lang);
      const n = (want.match(/₩/g) || []).length;
      assert.deepEqual(cur, { text: want, curs: n, curText: n ? '₩' : null, kids: true, smaller: n ? true : null, lighter: n ? true : null, mono: false }, name + ' 원화 기호 ' + JSON.stringify(cur));
    }
    assert.equal(heroLook.inHero, false);
    assert.equal(heroLook.notesBg, 'rgba(0, 0, 0, 0)');
    // 대학 카드: 왼쪽 세로 띠 없음, 「합계에 빠진 항목」은 상자 없이 글씨만.
    const cardLook = await page.evaluate(() => {
      const pg = document.querySelector('.pg');
      const miss = document.querySelector('.miss');
      return { before: getComputedStyle(pg, '::before').content, bl: getComputedStyle(pg).borderLeftWidth,
        missBg: miss ? getComputedStyle(miss).backgroundColor : 'rgba(0, 0, 0, 0)', missColor: miss ? getComputedStyle(miss.querySelector('b')).color : 'rgb(154, 52, 18)',
        align: [...document.querySelectorAll('.pgs')].map((n) => [n.classList.contains('is-n1') ? 1 : 2, getComputedStyle(n).alignItems]),
        radius: getComputedStyle(pg).borderTopLeftRadius, shadow: getComputedStyle(pg).boxShadow, top: getComputedStyle(pg).borderTopStyle,
        costBg: getComputedStyle(document.querySelector('.cost')).backgroundColor, costRadius: getComputedStyle(document.querySelector('.cost')).borderTopLeftRadius,
        chipBg: [...new Set([...document.querySelectorAll('.status-chip')].map((c) => getComputedStyle(c).backgroundColor + ' ' + getComputedStyle(c).paddingLeft))] };
    });
    // [r9 K58] 대학 카드: 둥근 외곽선 · 그림자 · 회색 비용 상자 · 상태 칩 바탕 없이 위쪽 먹색 선과 가는 선만.
    const alignWant = cardLook.align.map(([k]) => [k, 'start']);
    assert.deepEqual(cardLook, { before: 'none', bl: '0px', missBg: 'rgba(0, 0, 0, 0)', missColor: 'rgb(154, 52, 18)', align: alignWant,
      radius: '0px', shadow: 'none', top: 'solid', costBg: 'rgba(0, 0, 0, 0)', costRadius: '0px', chipBg: ['rgba(0, 0, 0, 0) 0px'] }, name + ' 카드 모양');
    // [5차 미학] 「합계에 빠진 항목」 라벨은 콜론으로 끝나고, 몽골 서류의 기한 · 예치 · 출금 조건은 굵은 글자 노드다.
    if (expected.programs.some((x) => x.costs.missing.length)) assert.equal(await page.locator('.miss b').first().innerText(), t(lang, 'missing') + ':');
    if (expected.proof) {
      const strong = await page.locator('[data-note="proofLabel"] p strong').evaluateAll((l) => l.map((n) => n.textContent));
      assert.equal(strong.length, 3, name + ' 몽골 서류 굵은 조건 ' + strong);
      assert.ok(strong[0].includes(String(expected.proof.issuedWithinDays)) && strong[1].includes(String(expected.proof.heldDays)), name + ' 굵은 숫자 ' + strong);
    }
    // [6차 04] 마감 배지는 짧은 한 줄, 「다음 학기 요강 대기」는 배지 밖 작은 보조 글씨.
    const closedLook = await page.locator('.status.is-closed').evaluateAll((list) => list.map((p) => {
      const chip = p.querySelector('.status-chip');
      // 글자 줄 수: 숨김 라벨(.vh)을 뺀 배지 높이를 한 줄 높이로 나눈다.
      const cs = getComputedStyle(chip);
      const inner = chip.getBoundingClientRect().height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const pid = p.closest('[data-program]')?.getAttribute('data-program') || '';
      return { pid, chip: chip.textContent, sub: p.querySelector('.status-sub')?.textContent, lines: Math.round(inner / parseFloat(cs.lineHeight)),
        subSize: parseFloat(getComputedStyle(p.querySelector('.status-sub')).fontSize), nameSize: parseFloat(getComputedStyle(p.closest('.pg-in').querySelector('.pg-nm')).fontSize) };
    }));
    for (const c of closedLook) {
      const prog = expected.programs.find((x) => x.id === c.pid)?.program;
      assert.equal(c.chip, t(lang, 'statusLabel') + ': ' + t(lang, 'closedShort'), name + ' 마감 배지 글');
      assert.equal(c.sub, t(lang, hasNextPublishedSchedule(prog) ? 'closedSeeSchedule' : 'closedNext'), name + ' 마감 보조 글');
      assert.equal(c.lines, 1, name + ' 마감 배지 한 줄 ' + JSON.stringify(c));
      assert.ok(c.subSize < c.nameSize, name + ' 보조 글씨가 대학명보다 작다');
    }
    // [6차 03] 장학금 감면이 없는 카드(만료 · 확인 대기 과정 제외)는 조용한 「장학금 | 해당 없음(또는 조건부 확인)」 줄을 둔다.
    for (const p of expected.programs) {
      const want = !p.stale && !p.costs.scholarshipPending && !p.costs.lines.some((x) => x.key === 'scholarship');
      const none = page.locator(`[data-program="${p.id}"] [data-scholarship-none]`);
      assert.equal(await none.count(), want ? 1 : 0, name + ' ' + p.id + ' 장학금 해당 없음 줄');
      if (want) assert.equal(await page.locator(`[data-program="${p.id}"] dd.is-none`).innerText(), t(lang, hasConditionalScholarship(p.program) ? 'scholarshipConditional' : 'scholarshipNone'));
    }
    // [6차 06] 지원 조건 · 비용 안내는 작은 인라인 라벨의 차분한 본문(12.5px, 비용 합계보다 작고 옅다).
    const brief = await page.evaluate(() => {
      const dd = document.querySelector('.notes.is-brief dd');
      const sum = document.querySelector('dd.sum');
      if (!dd) return null;
      const c = getComputedStyle(dd);
      const dt = getComputedStyle(document.querySelector('.notes.is-brief dt'));
      const two = document.querySelector('.notes.is-brief .brief + .brief');
      const quote = document.querySelector('.en-quote');
      return { size: c.fontSize, color: c.color, dtDisplay: dt.display, smaller: parseFloat(c.fontSize) < parseFloat(getComputedStyle(sum).fontSize),
        dtSize: dt.fontSize, dtBigger: parseFloat(dt.fontSize) > parseFloat(c.fontSize), dtWeight: dt.fontWeight,
        split: two ? [getComputedStyle(two).borderTopWidth, getComputedStyle(two).paddingTop] : null,
        quoteLeft: quote ? getComputedStyle(quote).borderLeftWidth : '0px' };
    });
    // [r9 C129] 지원 조건 · 비용 안내 소제목은 본문(12.5px)보다 큰 13.5px, 두 구역은 가는 가로선과 여백으로 갈리고 몽골어 인용에 세로선이 없다.
    if (brief) assert.deepEqual(brief, { size: '12.5px', color: 'rgb(58, 58, 58)', dtDisplay: 'block', smaller: true,
      dtSize: '14.5px', dtBigger: true, dtWeight: '800', split: brief.split ? ['1px', '16px'] : null, quoteLeft: '0px' }, name + ' 안내 본문 위계');
    // 넓은 화면 여러 열 카드: 같은 줄 카드의 대학명 · 비용 상자 · 합계가 같은 높이(1px 안)에 있다.
    if (width >= 1024) {
      const rows = await page.evaluate(() => {
        const out = [];
        for (const list of document.querySelectorAll('.pgs.is-n2, .pgs.is-n3')) {
          const top = (pg, sel) => pg.querySelector(sel).getBoundingClientRect().top;
          const byRow = new Map();
          for (const pg of list.querySelectorAll(':scope > .pg')) {
            const k = Math.round(pg.getBoundingClientRect().top);
            if (!byRow.has(k)) byRow.set(k, []);
            const more = pg.querySelector('details.card-more');
            byRow.get(k).push([top(pg, '.pg-nm'), top(pg, '.cost'), top(pg, 'dd.sum'), more ? more.getBoundingClientRect().top : null]);
          }
          for (const row of byRow.values()) {
            if (row.length < 2) continue;
            const mores = row.map((r) => r[3]).filter((x) => x !== null);
            out.push([0, 1, 2].map((i) => Math.max(...row.map((r) => r[i])) - Math.min(...row.map((r) => r[i])))
              .concat(mores.length > 1 ? [Math.max(...mores) - Math.min(...mores)] : []));
          }
        }
        return out;
      });
      for (const d of rows) assert.ok(d.every((x) => x <= 0.5), name + ' 카드 기준선 ' + JSON.stringify(rows));
      record.cardRows = rows;
    }
    if (lang === 'mn') {
      // 영어 요강은 「대학 공식 영어 요강 인용」 상자 하나로 묶고, 그 카드에 나오는 용어만 풀이한다.
      assert.equal(await page.locator('.en-quote').count(), expected.programs.length, name + ' 인용 상자');
      assert.equal(await page.locator('.en-quote-h').first().innerText(), t('mn', 'enQuoteLabel'));
      for (const p of expected.programs) {
        const g = glossaryText(p.program, 'mn');
        const loc = page.locator(`[data-program="${p.id}"] [data-gloss]`);
        assert.equal(await loc.count(), g ? 1 : 0, p.id + ' 용어 풀이');
        if (g) assert.equal(await loc.innerText(), g);
      }
      // 영어 안내는 색 상자 대신 목록 제목 아래 부제 한 줄이다.
      assert.equal(await page.locator('[data-data-note]').evaluate((n) => getComputedStyle(n).backgroundColor), 'rgba(0, 0, 0, 0)');
    } else {
      assert.equal(await page.locator('.en-quote').count(), 0);
    }
    // 좁은 화면은 「내 조건」을 한 줄로 접어 첫 대학 카드가 바로 이어지고, 넓은 화면은 펼친 채 둔다.
    const mine = page.locator('details[data-mine]');
    if (width < 1024) {
      assert.equal(await mine.evaluate((d) => d.open), false, name + ' 조건 접힘');
      assert.equal(await page.locator('.mine-val').innerText(), conditionsLine(expected.state, lang));
      // [6차 02] 요약 줄의 비자 코드(D-2)는 「D-」와 「2」로 갈라지지 않는다.
      const visaSplit = await page.locator('.mine-val .nobr').evaluateAll((list) => list.map((n) => [n.textContent, n.getClientRects().length]));
      assert.ok(visaSplit.length > 0 && visaSplit.every(([, n]) => n === 1), name + ' D-2 줄바꿈 ' + JSON.stringify(visaSplit));
      assert.equal(await page.locator('#funds').isVisible(), false);
      const gap = await page.evaluate(() => {
        const m = document.querySelector('details[data-mine]').getBoundingClientRect();
        const first = document.querySelector('.pg').getBoundingClientRect();
        return { mineH: Math.round(m.height), between: Math.round(first.top - m.bottom), firstTop: Math.round(first.top + scrollY) };
      });
      record.firstCardTop = gap.firstTop;
      assert.ok(gap.mineH < 110, name + ' 접힌 조건 높이 ' + gap.mineH);
      // 몽골 서류 접이 줄과 조건 바꾸기는 같은 바탕과 둥글기의 짝이고, 아래 8px 띠로 대학 목록과 나눈다.
      const bar = await page.evaluate(() => {
        const m = getComputedStyle(document.querySelector('details[data-mine]'));
        const e = getComputedStyle(document.querySelector('.mine-edit'));
        return { border: m.borderTopWidth + ' ' + m.borderTopColor, radius: m.borderTopLeftRadius, bg: m.backgroundColor, mt: m.marginTop,
          edit: [e.backgroundColor, e.borderTopWidth, e.borderTopColor, e.borderTopLeftRadius, e.fontWeight], line: getComputedStyle(document.querySelector('.mine-line')).color };
      });
      assert.deepEqual(bar, { border: '1px rgba(0, 0, 0, 0.1)', radius: '8px', bg: 'rgb(250, 250, 250)', mt: '8px',
        edit: ['rgba(0, 0, 0, 0)', '0px', 'rgb(11, 11, 11)', '0px', '700'], line: 'rgb(11, 11, 11)' }, name + ' 조건 바꾸기 바');
      // 조건 바와 첫 카드 사이에는 목록 제목 · 안내 · 접수 중 토글 · 묶음 제목만 있다(입력 폼 없음).
      const between = await page.evaluate(() => {
        const side = document.querySelector('.side');
        const list = document.querySelector('.list');
        const before = [];
        for (const n of list.children) { if (n.querySelector('.pg') || n.classList.contains('pg')) break; before.push(n.className.split(' ')[0]); }
        return { mineNext: side.nextElementSibling?.matches('.mine-col') && Boolean(side.nextElementSibling.querySelector('details[data-mine]')), before };
      });
      assert.equal(between.mineNext, true, name + ' 조건 바가 판 · 복사 · 고지 다음');
      assert.deepEqual(between.before.filter((c) => !['list-h', 'preface', 'data-note', 'filter', 'sec', 'empty'].includes(c)), [], name + ' 첫 카드 앞 ' + between.before);
      assert.ok(gap.between < 480, name + ' 조건 바와 첫 카드 사이 ' + gap.between);
      // 좁은 화면 조작부: 복사 · PATH 앱 · 내 조건 · 접수 중 필터가 같은 전폭이다.
      const edges = await page.evaluate(() => ['#btn-copy', '.cta-2', 'details.mine > summary', '.filter .toggle'].map((sel) => {
        const r = document.querySelector(sel).getBoundingClientRect();
        return [sel, Math.round(r.left), Math.round(r.right)];
      }));
      for (const [sel, l, r] of edges) assert.ok(Math.abs(l - edges[0][1]) <= 3 && Math.abs(r - edges[0][2]) <= 3, name + ' 조작부 전폭 ' + JSON.stringify(edges) + ' ' + sel);
      await page.locator('[data-key="mine"]').click();
      assert.equal(await mine.evaluate((d) => d.open), true, name + ' 조건 바꾸기 펼침');
      assert.equal(await page.locator('#funds').isVisible(), true);
      await mineLook(page, name, lang);
      await layoutCheck(page, name + ' 조건 펼침');
      await page.locator('[data-key="mine"]').click();
      assert.equal(await mine.evaluate((d) => d.open), false, name + ' 조건 다시 접힘');
      // 위 펼침 · 접힘 두 번은 점검용이라 「고르기 3번 + 복사 1번」 셈에서 뺀다.
      await page.evaluate(() => { window.qaClicks -= 2; });
    } else {
      assert.equal(await mine.evaluate((d) => d.open), true, name + ' 넓은 화면 조건 펼침');
      assert.equal(await page.locator('[data-key="mine"]').isVisible(), false);
      assert.equal(await page.locator('#funds').isVisible(), true);
      await mineLook(page, name, lang);
      // 카드 묶음은 카드 수대로 열을 나눈다(3개 3열, 2개 2열, 1개는 560px 이하 한 장). 빈 열이 없다.
      const groups = await page.locator('.pgs').evaluateAll((list) => list.map((n) => ({
        n: n.children.length, cols: getComputedStyle(n).gridTemplateColumns.split(' ').length, w: n.getBoundingClientRect().width,
        tops: [...new Set([...n.children].map((c) => Math.round(c.getBoundingClientRect().top)))].length
      })));
      assert.ok(groups.length > 0);
      for (const g of groups) {
        assert.equal(g.cols, Math.min(g.n, 3), name + ' 열 수 ' + JSON.stringify(g));
        if (g.n === 1) assert.ok(g.w <= 561, name + ' 1장 폭 ' + g.w);
        if (g.n <= 3) assert.equal(g.tops, 1, name + ' 카드가 한 줄');
      }
      record.groups = groups;
      // 위 2열(왼쪽 판, 오른쪽 내 조건) + 아래 전체 폭 목록. 붙어 따라오는 패널이 없다.
      const lay = await page.evaluate(() => {
        const r = (sel) => document.querySelector(sel).getBoundingClientRect();
        return {
          sticky: [...document.querySelectorAll('.side, .mine-col, details.mine')].some((n) => getComputedStyle(n).position === 'sticky'),
          heroW: r('.hero').width, heroTop: r('.hero').top, mineTop: r('.mine-col').top, mineLeft: r('.mine-col').left, heroRight: r('.hero').right,
          mainW: r('.main').width, gridW: r('.grid').width, mainTop: r('.main').top, sideBottom: Math.max(r('.acts').bottom, r('.mine-col').bottom, r('.side-notes').bottom),
          copy: [r('#btn-copy').top, r('#btn-copy').width, r('#btn-copy').height], app: [r('.cta-2').top, r('.cta-2').width, r('.cta-2').height],
          leftBottom: r('.acts').bottom, rightBottom: r('.mine-col').bottom, actsBottom: r('.acts').bottom,
          strip: document.querySelector('.side-notes:not(:empty)') ? [r('.side-notes').top, r('.side-notes').right, r('.side-notes').bottom] : null,
          noticeTop: r('[data-notice]').top, heroBottom: r('.hero').bottom, actsTop: r('.acts').top,
          policyCols: document.querySelector('.policy-in') ? getComputedStyle(document.querySelector('.policy-in')).gridTemplateColumns.split(' ').length : 1,
          funds: r('#funds').bottom, extras: r('.mine-col details.more summary').bottom, vh: innerHeight
        };
      });
      assert.equal(lay.sticky, false, name + ' sticky 없음');
      assert.ok(Math.abs(lay.heroTop - lay.mineTop) < 2 && lay.mineLeft > lay.heroRight, name + ' 위 2열 ' + JSON.stringify(lay));
      assert.ok(lay.heroW >= 460, name + ' 판 폭 ' + lay.heroW);
      // [6차 03] 복사 · PATH 앱 단추는 한 줄에 나란히(같은 높이 · 같은 폭).
      assert.ok(Math.abs(lay.copy[0] - lay.app[0]) < 1 && Math.abs(lay.copy[1] - lay.app[1]) < 2 && Math.abs(lay.copy[2] - lay.app[2]) < 1, name + ' 단추 한 줄 ' + JSON.stringify(lay));
      // [r9 C016] 왼쪽은 판(내용 높이) → 복사 단추, 오른쪽은 내 조건, 그 아래 전체 폭 가로 2열 안내 띠 → 고지 → 목록 순.
      assert.ok(lay.actsTop >= lay.heroBottom && lay.noticeTop >= lay.actsBottom, name + ' 위 2열 순서 ' + JSON.stringify(lay));
      if (lay.strip) {
        assert.ok(lay.strip[0] >= Math.max(lay.actsBottom, lay.rightBottom) - 1 && lay.strip[2] <= lay.mainTop, name + ' 안내가 두 열 아래 전체 폭 ' + JSON.stringify(lay));
        assert.equal(lay.policyCols, 2, name + ' 안내 2열');
      }
      // 두 열의 높이 차가 크지 않다(한쪽만 길게 비지 않는다).
      record.columnGap = Math.round(lay.rightBottom - lay.leftBottom);
      assert.ok(Math.abs(record.columnGap) <= 100, name + ' 두 열 높이 균형 ' + record.columnGap);
      assert.ok(Math.abs(lay.mainW - lay.gridW) < 2 && lay.mainTop >= lay.sideBottom, name + ' 아래 전체 폭 목록');
      assert.ok(lay.funds < lay.vh && lay.extras < lay.vh, name + ' 자금 · 환율 칸이 첫 화면 안 ' + lay.funds + ' ' + lay.extras);
      record.desktop = lay;
    }
    // 단일 고지는 결과 화면에 한 번, 상단 판과 복사 영역 바로 다음에 있다.
    assert.equal(await page.locator('[data-notice]').count(), 1);
    assert.equal(await page.locator('.acts + .side-notes + [data-notice]').count(), 1, name + ' 고지 자리');
    record.noticeTop = await page.locator('[data-notice]').evaluate((n) => Math.round(n.getBoundingClientRect().top));
    record.actsTop = await page.locator('.acts').evaluate((n) => Math.round(n.getBoundingClientRect().top));
    // 폰 첫 화면(높이 844) 안에서 고지가 보이기 시작한다.
    if (width < 800) assert.ok(record.noticeTop < 844, name + ' 고지가 첫 화면 밖 ' + record.noticeTop);
    // 만료일 뒤처럼 차액(.hero-num)이 숨겨진 날에는 글꼴 검사를 대체 표지(.hero-status)로 한다.
    record.heroNumShown = (await page.locator('.hero-num').count()) > 0;
    record.fonts.heroNum = await fontsOf(client, record.heroNumShown ? '.hero-num, .hero-cur' : '.hero-status');
    record.fonts.date = await fontsOf(client, '.date');
    record.fonts.cardText = await fontsOf(client, '.notes dd');
    record.shots.push(await shot(page, name + '-2-결과'));

    // 복사: 처음 4번 안에 끝내는 경로(390) 또는 실패 뒤 수동 칸 → 성공(320 · 1440).
    const copyBtn = page.locator('[data-copy]');
    if (clipboard) {
      await copyBtn.click();
      await page.locator('.copy-note.ok').waitFor();
      const clicks = await page.evaluate(() => window.qaClicks);
      const keys = await page.evaluate(() => window.qaKeys);
      assert.equal(clicks, 4, name + ' 누른 횟수');
      assert.equal(keys, 0, name + ' 타이핑 없음');
      record.clicksToCopy = clicks;
    } else {
      await copyBtn.click();
      await page.locator('.copy-note.warn').waitFor();
      const manual = page.locator('textarea#manual');
      await manual.waitFor();
      assert.equal(await manual.inputValue(), buildSummary(expected, lang));
      assert.deepEqual(await page.evaluate(() => window.qaCopies), []);
      await layoutCheck(page, name + ' 복사 실패');
      record.shots.push(await shot(page, name + '-3-복사실패'));
      // 수동 복사 칸이 열린 채 필터를 바꾸면 칸의 조건표도 바로 바뀐다.
      await page.locator('[data-key="openOnly"]').click();
      assert.equal(await page.locator('textarea#manual').inputValue(), buildSummary(evaluate({ ...expected.state, openOnly: true }), lang), name + ' 수동 칸 필터 동기화');
      await page.locator('[data-key="openOnly"]').click();
      assert.equal(await page.locator('textarea#manual').inputValue(), buildSummary(expected, lang));
      await page.evaluate(() => { window.qaClipboard = true; });
      await copyBtn.click();
      await page.locator('.copy-note.ok').waitFor();
      assert.equal(await page.locator('textarea#manual').count(), 0);
    }
    const copied = await page.evaluate(() => window.qaCopies);
    assert.equal(copied.length, 1);
    assert.equal(copied[0], buildSummary(expected, lang));
    assert.ok(copied[0].includes(t(lang, 'notice')));

    // 수도권 전환과 접수 중만 보기: 그 자리에서 다시 계산한다.
    await page.locator('[data-key="metro"]').click();
    const metro = evaluate({ ...expected.state, region: 'metro' });
    if (metro.hero.gap !== null) assert.equal(await page.locator('.hero .hero-num').getAttribute('data-gap'), String(metro.hero.gap));
    await page.locator('[data-key="openOnly"]').click();
    const onlyOpen = evaluate({ ...expected.state, region: 'metro', openOnly: true });
    // 접수 중(open)인 과정만 남고, 마감과 접수 전 과정은 모두 숨긴다. 복사표도 같은 목록이다.
    assert.equal(await page.locator('.pg').count(), expected.programs.filter((x) => x.window.state === 'open').length);
    assert.equal(await page.locator('[data-closed]').count(), 0);
    if (onlyOpen.hidden.total) assert.equal(await page.locator('[data-hidden]').innerText(), hiddenText(onlyOpen, lang));
    await page.evaluate(() => { window.qaCopies = []; window.qaClipboard = true; });
    await copyBtn.click();
    await page.locator('.copy-note.ok').waitFor();
    assert.equal((await page.evaluate(() => window.qaCopies))[0], buildSummary(onlyOpen, lang));
    await page.locator('[data-key="openOnly"]').click();
    await page.locator('[data-key="metro"]').click();
    const errorsBefore = errors.length;
    assert.equal(errorsBefore, 0, name + ' 오류 ' + errors.join(' | '));
    await context.close();
    results.push({ ...record, errors });
  } catch (e) {
    await shot(page, name + '-실패').catch(() => {});
    await context.close();
    throw e;
  }
}

function fontAsserts(r) {
  const { lang, fonts } = r;
  const all = (k) => fonts[k] || [];
  const noSystem = (k) => assert.ok(!all(k).some((n) => n.startsWith('system:')), r.name + ' ' + k + ' 시스템 글꼴로 내려앉음 ' + all(k));
  for (const k of ['title', 'heroNum', 'cardText']) {
    noSystem(k);
    assert.ok(!all(k).some(isMono), r.name + ' ' + k + '에 DM Mono ' + all(k));
  }
  if (lang === 'ko') assert.ok(all('title').some(isSuit), r.name + ' 한글 제목 SUIT ' + all('title'));
  if (lang === 'mn') assert.ok(all('title').some(isInter) && !all('title').some(isSuit), r.name + ' 키릴 제목 Inter Tight ' + all('title'));
  if (lang === 'en') assert.ok(all('title').some(isInter), r.name + ' 영어 제목 Inter Tight ' + all('title'));
  if (r.heroNumShown) assert.ok(all('heroNum').some(isInter), r.name + ' 큰 숫자 ' + all('heroNum'));
  else assert.ok(all('heroNum').length > 0, r.name + ' 대체 표지 글꼴 ' + all('heroNum'));
  assert.deepEqual(all('date').filter((n) => !isMono(n)), [], r.name + ' 날짜는 DM Mono만 ' + all('date'));
  assert.ok(all('date').some(isMono), r.name + ' 날짜 DM Mono');
  assert.ok(all('code').some(isMono), r.name + ' 비자 코드 DM Mono');
}

try {
  for (const width of [320, 390, 1440]) {
    for (const lang of ['ko', 'en', 'mn']) {
      await flow({ width, lang, clipboard: width === 390 });
      fontAsserts(results.at(-1));
      console.log('통과', width, lang, results.at(-1).clicksToCopy ? '누르기 ' + results.at(-1).clicksToCopy + '번에 복사' : '복사 실패 → 수동 칸 → 성공');
    }
  }

  // 그 밖의 브라우저 언어는 영어, 한국어 브라우저에서 몽골어로 바꾸면 이 탭에 남는다.
  {
    const { context, page, errors } = await open({ width: 390, locale: 'vi-VN' });
    await page.goto(site.href);
    await page.locator('h1.h1').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
    assert.equal(errors.length, 0, errors.join(' | '));
    await context.close();
    console.log('통과 vi-VN 브라우저 → 영어');
  }
  {
    const { context, page, client, errors } = await open({ width: 390, locale: 'ko-KR', clipboard: true });
    await page.goto(site.href);
    await page.locator('[data-key="lang:mn"]').click();
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'mn');
    const saved = await page.evaluate(() => JSON.parse(sessionStorage.getItem('synk.studyCostCheck.v1')));
    assert.equal(saved.lang, 'mn');
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith('synk.me.'))), [], '회원 이해가 함께 기억하는 것 말고는 남기지 않는다');
    await page.locator('[data-key="track:undergraduate"]').click();
    await page.locator('[data-key="topik:2"]').click();
    await page.locator('.seg.is-chips button').nth(1).click();
    await page.locator('#btn-copy').waitFor();
    // 좁은 화면: 「조건 바꾸기」로 펼친 뒤 고친다.
    await page.locator('[data-key="mine"]').click();
    // 직접 적은 금액이 칩과 다르면 칩 눌림이 바로 풀리고, 원화 환산이 따라온다.
    assert.equal(await page.locator('.seg.is-chips button[aria-pressed=true]').count(), 1);
    await page.locator('#funds').fill('1800');
    assert.equal(await page.locator('.seg.is-chips button[aria-pressed=true]').count(), 0, '직접 입력 뒤 칩 풀림');
    assert.equal(await page.locator('#funds-echo').innerText(), '= ₩18,000,000');
    assert.equal(await page.locator('.mine-val').innerText(), conditionsLine({ track: 'undergraduate', topik: 2, fundsManwon: 1800 }, 'mn'));
    await page.locator('#funds').fill('2000');
    assert.equal(await page.locator('.seg.is-chips button[aria-pressed=true]').getAttribute('data-key'), 'chip:2000');
    await nullCheck(page, '390-mn 직접 입력 뒤');
    // 접힌 칸: 생활비와 내 환율(1,000원당 MNT)을 넣으면 따로 줄과 ₮ 참고값이 붙는다.
    await page.locator('.mine-col details.more summary').click();
    await page.locator('#living').fill('80');
    await page.locator('[data-key="cur:MNT"]').click();
    await page.locator('.mine-col details.more summary').evaluate((s) => { if (!s.parentElement.open) s.click(); });
    await page.locator('#fx').fill('2.4');
    await page.locator('.living').first().waitFor();
    await placeholderCheck(page, '390-mn 접힌 칸');
    assert.equal(await page.locator('.living').count(), await page.locator('.pg').count());
    assert.match(await page.locator('.fx').first().innerText(), /₮ \(Миний оруулсан ханшаар тооцсон лавлах дүн\)/);
    const tugrik = await fontsOf(client, '.fx');
    assert.ok(tugrik.some(isInter) && !tugrik.some(isMono) && !tugrik.some((n) => n.startsWith('system:')), '₮ 글꼴 ' + tugrik);
    await layoutCheck(page, '390-mn 환산');
    const file = await shot(page, '390-mn-4-생활비환율');
    // 통화를 바꾸면 앞 통화의 환율을 비우고 환산값을 지운다.
    await page.locator('[data-key="cur:USD"]').click();
    assert.equal(await page.locator('#fx').inputValue(), '');
    assert.equal(await page.locator('.fx').count(), 0);
    // 천 단위가 아닌 쉼표는 거절하고 안내한다. 마침표 소수는 받는다.
    await page.locator('.mine-col details.more summary').evaluate((s) => { if (!s.parentElement.open) s.click(); });
    await page.locator('#fx').fill('0,68');
    assert.equal(await page.locator('#fx ~ .err, .field:has(#fx) + .err').first().isVisible(), true);
    assert.equal(await page.locator('.fx').count(), 0);
    await page.locator('#fx').fill('0.68');
    await page.locator('.fx').first().waitFor();
    assert.match(await page.locator('.fx').first().innerText(), /^≈ \$\d/);
    // 맞는 환율 뒤에 틀린 값(0,68 · 0,680)으로 고치면 앞 환율을 바로 비운다(화면과 복사표 모두).
    for (const bad of ['0,68', '0,680']) {
      await page.locator('#fx').fill(bad);
      assert.equal(await page.locator('.fx').count(), 0, bad + ' 뒤 옛 환산값');
      assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('synk.studyCostCheck.v1')).fxRate), null, bad + ' 뒤 저장된 환율');
      await page.evaluate(() => { window.qaCopies = []; });
      await page.locator('[data-copy]').click();
      await page.locator('.copy-note.ok').waitFor();
      assert.doesNotMatch((await page.evaluate(() => window.qaCopies))[0], /0\.68 USD|≈ \$/, bad + ' 뒤 복사표');
      await page.locator('#fx').fill('0.68');
      await page.locator('.fx').first().waitFor();
    }
    await nullCheck(page, '390-mn 환율 오류 뒤');
    await page.locator('[data-key="cur:MNT"]').click();
    await page.locator('.mine-col details.more summary').evaluate((s) => { if (!s.parentElement.open) s.click(); });
    await page.locator('#fx').fill('2.4');
    await page.locator('.fx').first().waitFor();
    // 월 생활비 0은 0원으로 반영한다(빈칸과 다르다).
    await page.locator('#living').fill('0');
    assert.equal(await page.locator('.living').count(), await page.locator('.pg').count(), '생활비 0');
    // 다시 들어와도 고른 언어와 결과가 남고, 생활비 칸에 0이 그대로 있다(sessionStorage).
    await page.reload();
    await page.locator('#btn-copy').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'mn');
    assert.equal(await page.locator('.living').count(), await page.locator('.pg').count());
    assert.equal(await page.locator('#living').inputValue(), '0');
    // 결과 위 뒤로가기 단추는 없다. 브라우저 뒤로 가기로는 1화면으로 돌아온다.
    assert.equal(await page.locator('[data-key="back"]').count(), 0);
    await page.goBack();
    await page.locator('h1.h1').waitFor();
    assert.equal(errors.length, 0, errors.join(' | '));
    results.push({ name: '390-ko→mn 전환과 환산', shots: [file], fonts: { tugrik }, errors });
    await context.close();
    console.log('통과 언어 전환 보관, 생활비 따로 줄, ₮ 글꼴', tugrik.join(', '));
  }

  // 저장을 거부한 브라우저: 결과와 복사가 되고, 다시 들어오면 처음부터 자동 언어로 연다.
  {
    const { context, page, errors } = await open({ width: 390, locale: 'mn-MN', storageBlocked: true });
    await page.goto(site.href);
    await page.locator('[data-key="track:language"]').click();
    await page.locator('[data-key="topik:0"]').click();
    await page.locator('.seg.is-chips button').first().click();
    await page.locator('#btn-copy').waitFor();
    await page.locator('[data-copy]').click();
    await page.locator('textarea#manual').waitFor();
    const file = await shot(page, '390-mn-5-저장거부-복사실패');
    await page.evaluate(() => { window.qaClipboard = true; });
    await page.locator('[data-copy]').click();
    await page.locator('.copy-note.ok').waitFor();
    await page.reload();
    await page.locator('h1.h1').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'mn');
    await page.locator('[data-key="track:language"]').click();
    await page.locator('[data-key="topik:1"]').click();
    await page.locator('#funds').fill('900');
    assert.equal(await page.locator('#funds-echo').innerText(), '= ₩9,000,000');
    await page.locator('[data-key="go"]').click();
    await page.locator('#btn-copy').waitFor();
    await heroGapOrStatus(page, evaluate({ track: 'language', topik: 1, fundsManwon: 900 }), '저장 거부 직접 입력');
    assert.equal(errors.length, 0, errors.join(' | '));
    results.push({ name: '390-mn 저장 거부', shots: [file], errors });
    await context.close();
    console.log('통과 저장 거부 → 메모리로 결과와 복사, 다시 들어오기, 직접 입력 확인 단추');
  }

  // 자료 확인일이 90일을 넘은 날: 상단 차액(.hero-num) 없이 복사 단추로 결과가 열리고, 카드에 「맞음」이 없다.
  {
    const { context, page, client, errors } = await open({ width: 390, locale: 'ko-KR', clipboard: true });
    // [4차 P2-1] 정본(RULES · PROGRAMS)의 가장 최근 확인일 + 120일. 확인일이 미래로 갱신돼도 늘 90일을 넘긴 날이다.
    const latest = [...RULES, ...PROGRAMS].map((x) => x.checkedAt).filter(Boolean).sort().at(-1);
    const later = new Date(Date.parse(latest + 'T03:00:00Z') + 120 * 86400000);
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(latest), '정본 확인일 ' + latest);
    await page.clock.setFixedTime(later);
    await page.goto(site.href);
    await page.locator('[data-key="track:undergraduate"]').click();
    await page.locator('[data-key="topik:3"]').click();
    await page.locator('#funds').fill('1600');
    await page.locator('[data-key="go"]').click();
    await page.locator('button[data-copy]').waitFor();
    assert.equal(await page.locator('.hero-num').count(), 0);
    assert.equal(await page.locator('.hero-status').count(), 1, '만료일 뒤 대체 표지');
    const tugrikless = await fontsOf(client, '.hero-status');
    assert.ok(tugrikless.length > 0 && !tugrikless.some((n) => n.startsWith('system:')), '만료일 뒤 표지 글꼴 ' + tugrikless);
    const cards = (await page.locator('.conds').allInnerTexts()).join('\n');
    assert.doesNotMatch(cards, /맞음|조건 없음/);
    assert.match(cards, /한국어 조건 확인 필요\(90일 경과\)/);
    // 90일 경과 과정은 장학금을 합계에서 빼지 않고 확인 필요로만 알린다.
    const staleResult = evaluate({ track: 'undergraduate', topik: 3, fundsManwon: 1600 }, { now: later });
    assert.equal(await page.locator('[data-pending]').count(), staleResult.programs.filter((x) => x.costs.scholarshipPending).length);
    assert.ok(await page.locator('[data-pending]').count() > 0);
    for (const x of staleResult.programs) {
      assert.equal(await page.locator(`[data-program="${x.id}"] [data-total]`).getAttribute('data-total'), String(x.costs.total));
      assert.ok(!x.costs.lines.some((l) => l.key === 'scholarship'), x.id);
    }
    await page.locator('[data-key="mine"]').click();
    assert.equal(await page.locator('#funds').isVisible(), true);
    await page.locator('button[data-copy]').click();
    await page.locator('.copy-note.ok').waitFor();
    const copied = (await page.evaluate(() => window.qaCopies))[0];
    assert.equal(copied, buildSummary(evaluate({ track: 'undergraduate', topik: 3, fundsManwon: 1600 }, { now: later }), 'ko'));
    assert.doesNotMatch(copied, /조건 맞음|재정 기준 맞음/);
    await layoutCheck(page, '390-ko 90일 경과');
    const file = await shot(page, '390-ko-6-90일경과');
    assert.equal(errors.length, 0, errors.join(' | '));
    results.push({ name: '390-ko 90일 경과', shots: [file], errors });
    await context.close();
    console.log('통과 90일 경과 → 차액 없이 복사 단추로 결과, 카드와 복사표에 맞음 없음');
  }

  // 직접 입력: 틀린 숫자는 결과를 열지 않고 고칠 말을 보인다.
  {
    const { context, page, errors } = await open({ width: 320, locale: 'ko-KR' });
    await page.goto(site.href);
    await page.locator('#funds').fill('abc');
    await page.locator('[data-key="go"]').click();
    await page.locator('#funds-err').waitFor();
    assert.equal(await page.locator('.hero').count(), 0);
    await page.locator('#funds').fill('1800');
    await page.locator('#funds').press('Enter');
    await page.locator('.err[role=alert]').filter({ hasText: '먼저 선택' }).waitFor();
    await page.locator('[data-key="track:undergraduate"]').click();
    await page.locator('[data-key="topik:4"]').click();
    await page.locator('#btn-copy').waitFor();
    await heroGapOrStatus(page, evaluate({ track: 'undergraduate', topik: 4, fundsManwon: 1800 }), '직접 입력');
    assert.equal(errors.length, 0, errors.join(' | '));
    await context.close();
    console.log('통과 직접 입력 확인 동작과 순서 안내');
  }

  // [3차 P1-3] 칩을 누른 뒤 직접 적은 금액은 과정 · 급수를 바꿔도 그대로다(앞 칩 금액으로 열리지 않는다).
  {
    const { context, page, errors } = await open({ width: 390, locale: 'ko-KR', clipboard: true });
    await page.goto(site.href);
    await page.locator('[data-key="track:undergraduate"]').click();
    await page.locator('[data-key="chip:1600"]').click();
    await page.locator('.err[role=alert]').filter({ hasText: '먼저 선택' }).waitFor();
    await page.locator('#funds').fill('1800');
    assert.equal(await page.locator('.seg.is-chips button[aria-pressed=true]').count(), 0, '직접 입력 뒤 칩 풀림');
    assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('synk.studyCostCheck.v1')).fundsManwon), 1800, '적는 즉시 자금 값');
    await page.locator('[data-key="topik:3"]').click();
    await page.locator('#btn-copy').waitFor();
    await heroGapOrStatus(page, evaluate({ track: 'undergraduate', topik: 3, fundsManwon: 1800 }), '칩 → 직접 입력 → 급수');
    assert.equal(await page.locator('.mine-val').innerText(), conditionsLine({ track: 'undergraduate', topik: 3, fundsManwon: 1800 }, 'ko'));
    // 1화면으로 돌아와 다른 금액을 적고(확인 단추 없이) 과정 · 급수를 바꿔도 적은 글과 자금 값이 남는다.
    await page.goBack();
    await page.locator('h1.h1').waitFor();
    assert.equal(await page.locator('#funds').inputValue(), '1800');
    await page.locator('#funds').fill('2100');
    await page.locator('[data-key="track:language"]').click();
    assert.equal(await page.locator('#funds').inputValue(), '2100', '과정 변경 뒤 입력 유지');
    await page.locator('[data-key="topik:2"]').click();
    assert.equal(await page.locator('#funds').inputValue(), '2100', '급수 변경 뒤 입력 유지');
    assert.equal(await page.locator('#funds-echo').innerText(), '= 21,000,000원');
    assert.equal(await page.locator('.seg.is-chips button[aria-pressed=true]').count(), 0);
    // 틀린 글은 지우지 않고 자금 값만 비운다.
    await page.locator('#funds').fill('abc');
    await page.locator('[data-key="track:undergraduate"]').click();
    assert.equal(await page.locator('#funds').inputValue(), 'abc');
    assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem('synk.studyCostCheck.v1')).fundsManwon), null);
    await page.locator('#funds').fill('2100');
    await page.locator('[data-key="go"]').click();
    await page.locator('#btn-copy').waitFor();
    await heroGapOrStatus(page, evaluate({ track: 'undergraduate', topik: 2, fundsManwon: 2100 }), '확인 단추');
    assert.equal(errors.length, 0, errors.join(' | '));
    await context.close();
    console.log('통과 칩 → 직접 입력 → 과정 · 급수 변경에도 적은 금액 유지');
  }

  // [3차 P1-2] 복사 응답이 늦게 실패해도 수동 칸은 실패 시점의 최신 조건표다. 더 새 복사가 끝났으면 옛 실패가 덮지 않는다.
  {
    const { context, page, errors } = await open({ width: 390, locale: 'en-US' });
    await page.goto(site.href);
    await page.locator('[data-key="track:undergraduate"]').click();
    await page.locator('[data-key="topik:3"]').click();
    await page.locator('.seg.is-chips button').first().click();
    await page.locator('#btn-copy').waitFor();
    const base = { track: 'undergraduate', topik: 3, fundsManwon: fundChips(undefined, 'undergraduate')[0].manwon };
    await page.evaluate(() => { window.qaHold = true; });
    await page.locator('[data-copy]').click();
    await page.locator('[data-key="openOnly"]').click();
    await page.evaluate(() => { window.qaHold = false; window.qaRelease(); });
    await page.locator('textarea#manual').waitFor();
    assert.equal(await page.locator('textarea#manual').inputValue(), buildSummary(evaluate({ ...base, openOnly: true }), 'en'), '늦은 실패 → 최신 조건표');
    // 옛 복사(A)가 기다리는 동안 새 복사(B)가 성공하면, 뒤늦은 A의 실패는 화면을 바꾸지 않는다.
    await page.evaluate(() => { window.qaHold = true; });
    await page.locator('[data-copy]').click();
    await page.evaluate(() => { window.qaHold = false; window.qaClipboard = true; });
    await page.locator('[data-copy]').click();
    await page.locator('.copy-note.ok').waitFor();
    await page.evaluate(() => { window.qaClipboard = false; window.qaRelease(); });
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.copy-note.ok').count(), 1, '새 성공 유지');
    assert.equal(await page.locator('textarea#manual').count(), 0, '옛 실패가 수동 칸을 다시 열지 않음');
    // 성공 응답이 늦는 사이 조건이 바뀌면 옛 조건표를 「복사했어요」로 알리지 않는다.
    await page.evaluate(() => { window.qaHold = true; window.qaClipboard = true; });
    await page.locator('[data-copy]').click();
    await page.locator('[data-key="metro"]').click();
    await page.evaluate(() => { window.qaHold = false; window.qaRelease(); });
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.copy-note:not(.card-note)').count(), 0, '바뀐 조건에 옛 복사 안내 없음');
    assert.equal(errors.length, 0, errors.join(' | '));
    await context.close();
    console.log('통과 늦은 복사 응답 경쟁 없음');
  }

  // [4차 P1-2] 첫 복사(A)의 새 방식이 늦게 거절되고 대체 복사가 성공할 수 있어도, 그 사이 더 새 복사(B)가 시작됐으면
  // A는 대체 복사(execCommand)를 하지 않아 B가 넣은 최신 클립보드를 덮지 않는다. 더 새 복사가 없으면 대체 복사는 그대로 쓴다.
  {
    const { context, page, errors } = await open({ width: 390, locale: 'ko-KR' });
    await page.goto(site.href);
    await page.locator('[data-key="track:undergraduate"]').click();
    await page.locator('[data-key="topik:3"]').click();
    await page.locator('.seg.is-chips button').first().click();
    await page.locator('#btn-copy').waitFor();
    const base = { track: 'undergraduate', topik: 3, fundsManwon: fundChips(undefined, 'undergraduate')[0].manwon };
    // 더 새 복사가 없을 때: 늦게 거절돼도 대체 복사가 최신 조건표를 넣고 「복사했어요」.
    await page.evaluate(() => { window.qaHold = true; window.qaClipboard = false; window.qaExecOk = true; window.qaCopies = []; window.qaExecCalls = 0; });
    await page.locator('[data-copy]').click();
    await page.evaluate(() => { window.qaHold = false; window.qaRelease(); });
    await page.locator('.copy-note.ok').waitFor();
    assert.deepEqual(await page.evaluate(() => ({ calls: window.qaExecCalls, copies: window.qaCopies })), { calls: 1, copies: [buildSummary(evaluate(base), 'ko')] }, '대체 복사 정상');
    // A(늦은 거절 + 대체 복사 가능) → 조건 바꿈 → B(새 방식 성공) → A 거절 풀림: 클립보드 마지막은 B, 대체 복사 0번.
    await page.evaluate(() => { window.qaHold = true; window.qaClipboard = false; window.qaCopies = []; window.qaExecCalls = 0; });
    await page.locator('[data-copy]').click();
    await page.locator('[data-key="metro"]').click();
    await page.evaluate(() => { window.qaHold = false; window.qaClipboard = true; window.qaHoldA = window.qaRelease; });
    await page.locator('[data-copy]').click();
    await page.locator('.copy-note.ok').waitFor();
    await page.evaluate(() => { window.qaClipboard = false; window.qaHoldA(); });
    await page.waitForTimeout(200);
    const metroSummary = buildSummary(evaluate({ ...base, region: 'metro' }), 'ko');
    const race = await page.evaluate(() => ({ calls: window.qaExecCalls, copies: window.qaCopies }));
    assert.equal(race.calls, 0, '늦은 거절 뒤 대체 복사 안 함');
    assert.deepEqual(race.copies, [metroSummary], '최신 클립보드는 B');
    assert.equal(await page.locator('.copy-note.ok').count(), 1, 'B 성공 안내 유지');
    assert.equal(await page.locator('textarea#manual').count(), 0);
    // 조건만 바뀐 경우(더 새 복사 없음)에도 옛 조건표로 대체 복사하지 않는다.
    await page.evaluate(() => { window.qaHold = true; window.qaClipboard = false; window.qaCopies = []; window.qaExecCalls = 0; });
    await page.locator('[data-copy]').click();
    await page.locator('[data-key="metro"]').click();
    await page.evaluate(() => { window.qaHold = false; window.qaRelease(); });
    await page.locator('textarea#manual').waitFor();
    assert.deepEqual(await page.evaluate(() => ({ calls: window.qaExecCalls, copies: window.qaCopies })), { calls: 0, copies: [] }, '조건 바뀐 뒤 대체 복사 안 함');
    assert.equal(await page.locator('textarea#manual').inputValue(), buildSummary(evaluate(base), 'ko'), '수동 칸은 최신 조건표');
    assert.equal(errors.length, 0, errors.join(' | '));
    await context.close();
    console.log('통과 늦게 거절된 복사의 대체 복사가 최신 클립보드를 덮지 않음');
  }

  // [4차 P1-3] 결과 화면에서 자금을 지우거나 틀리게 고치면 이전 금액 판정과 복사를 바로 멈추고, 맞는 숫자를 다시 넣으면 돌아온다.
  for (const width of [390, 1440]) {
    const { context, page, errors } = await open({ width, locale: 'ko-KR', clipboard: true });
    await page.goto(site.href);
    await page.locator('[data-key="track:undergraduate"]').click();
    await page.locator('[data-key="topik:3"]').click();
    await page.locator('#funds').fill('2000');
    await page.locator('[data-key="go"]').click();
    await page.locator('#btn-copy').waitFor();
    if (width < 1024) await page.locator('[data-key="mine"]').click();
    const full = evaluate({ track: 'undergraduate', topik: 3, fundsManwon: 2000 });
    await heroGapOrStatus(page, full, width + ' 2000');
    // 복사 성공 응답을 붙잡아 둔 채 금액을 지운다: 늦게 온 성공도 「복사했어요」로 알리지 않는다.
    await page.evaluate(() => { window.qaHold = true; window.qaCopies = []; });
    await page.locator('[data-copy]').click();
    for (const bad of ['', 'abc']) {
      await page.locator('#funds').fill(bad);
      // 이미 브라우저에 넘긴 쓰기는 거둘 수 없으니, 늦게 끝난 성공을 「복사했어요」로 알리지 않는지만 보고 그 뒤 새 복사는 0건이어야 한다.
      if (bad === '') { await page.evaluate(() => { window.qaHold = false; window.qaRelease(); }); await page.waitForTimeout(150); await page.evaluate(() => { window.qaCopies = []; }); }
      const st = await page.evaluate(() => ({
        status: document.querySelector('.hero [data-hero-status]')?.getAttribute('data-hero-status'),
        statusText: document.querySelector('.hero .hero-status')?.textContent,
        num: document.querySelectorAll('.hero .hero-num').length,
        disabled: document.querySelector('#btn-copy').disabled,
        need: document.querySelector('[data-copy-need]')?.textContent,
        ok: document.querySelectorAll('.copy-note.ok').length, manual: document.querySelectorAll('#manual').length,
        fit: document.querySelectorAll('.pgs[data-group="groupFit"] .pg').length,
        saved: JSON.parse(sessionStorage.getItem('synk.studyCostCheck.v1')),
        input: document.querySelector('#funds').value
      }));
      assert.deepEqual({ ...st, saved: { funds: st.saved.fundsManwon, screen: st.saved.screen } }, {
        status: 'funds', statusText: t('ko', 'fundsNeeded'), num: 0, disabled: true, need: t('ko', 'copyNeedsFunds'), ok: 0, manual: 0, fit: 0,
        saved: { funds: null, screen: 'result' }, input: bad
      }, width + ' 자금 「' + bad + '」');
      const conds = (await page.locator('.conds').allInnerTexts()).join('\n');
      assert.doesNotMatch(conds, /재정 기준 맞음|부족/, width + ' 재정 판정 내림');
      assert.match(conds, /재정 기준 확인 필요/);
      await page.locator('#btn-copy').click({ force: true });
      await page.waitForTimeout(80);
      assert.equal(await page.locator('.copy-note.ok').count(), 0, width + ' 막힌 복사');
      await layoutCheck(page, width + ' 자금 비움');
      await nullCheck(page, width + ' 자금 비움');
    }
    // 금액을 비운 채 과정을 바꿔도(전체 다시 그리기) 결과 화면에 남고 칸에 이전 금액이 되살아나지 않는다.
    await page.locator('.mine-in [data-key="topik:4"]').click();
    assert.equal(await page.locator('#funds').inputValue(), 'abc');
    assert.equal(await page.locator('#btn-copy').isDisabled(), true);
    if (width === 390) await shot(page, '390-ko-8-자금비움');
    assert.deepEqual(await page.evaluate(() => window.qaCopies), [], width + ' 이전 금액 복사 없음');
    await page.locator('#funds').fill('2000');
    const back = evaluate({ track: 'undergraduate', topik: 4, fundsManwon: 2000 });
    await heroGapOrStatus(page, back, width + ' 다시 2000');
    assert.equal(await page.locator('#btn-copy').isDisabled(), false);
    assert.equal(await page.locator('[data-copy-need]').count(), 0);
    await page.locator('[data-copy]').click();
    await page.locator('.copy-note.ok').waitFor();
    assert.equal((await page.evaluate(() => window.qaCopies)).at(-1), buildSummary(back, 'ko'));
    assert.equal(errors.length, 0, errors.join(' | '));
    await context.close();
  }
  console.log('통과 결과 화면 자금 비우기 → 금액 입력 필요 · 복사 막힘 · 재정 확인 필요, 다시 넣으면 복구');

  // [3차 P2-3] 최대 금액(20000만 원 → 차액 +₩184,000,000)도 320 · 390 · 1440px 검정 판 안에 들어간다.
  assert.equal(MAX_FUNDS_MANWON, 20000);
  for (const width of [320, 390, 1440]) {
    for (const lang of ['ko', 'en', 'mn']) {
      const { context, page, errors } = await open({ width, locale: LOCALES[lang] });
      await page.goto(site.href);
      await page.locator('[data-key="track:undergraduate"]').click();
      await page.locator('[data-key="topik:3"]').click();
      await page.locator('#funds').fill(String(MAX_FUNDS_MANWON));
      await page.locator('[data-key="go"]').click();
      await page.locator('#btn-copy').waitFor();
      const r = evaluate({ track: 'undergraduate', topik: 3, fundsManwon: MAX_FUNDS_MANWON });
      await heroGapOrStatus(page, r, width + '-' + lang + ' 최대 금액');
      if (r.hero.gap !== null) {
        if (lang !== 'ko') assert.equal(await page.locator('.hero-num').innerText(), '+₩184,000,000');
        const fit = await page.evaluate(() => {
          const hero = document.querySelector('.hero');
          const num = document.querySelector('.hero-num');
          const cs = getComputedStyle(hero);
          const inner = hero.getBoundingClientRect().right - parseFloat(cs.paddingRight);
          return { right: num.getBoundingClientRect().right, inner, scroll: num.scrollWidth, client: num.clientWidth };
        });
        assert.ok(fit.right <= fit.inner + 0.5 && fit.scroll <= fit.client + 1, width + '-' + lang + ' 최대 금액 넘침 ' + JSON.stringify(fit));
      }
      await layoutCheck(page, width + '-' + lang + ' 최대 금액');
      if (width === 1440 && lang !== 'ko') await shot(page, width + '-' + lang + '-7-최대금액');
      assert.equal(errors.length, 0, errors.join(' | '));
      await context.close();
    }
  }
  console.log('통과 최대 금액 +₩184,000,000 넘침 0 (320 · 390 · 1440 × ko · en · mn)');

  // 금액을 두 번 누른 손님의 둘째 누름은 같은 자리에 뜬 결과의 단추에 닿지 않고, 잠시 뒤에 누르거나 다른 자리를 바로 누른 것은 그대로 듣는다.
  for (const lang of ['ko', 'en', 'mn']) {
    const { context, page, errors } = await open({ width: 390, locale: LOCALES[lang], clipboard: true });
    await page.goto(site.href);
    await page.locator('[data-key="track:undergraduate"]').click();
    await page.locator('[data-key="topik:3"]').click();
    const chip = page.locator('[data-key="chip:1600"]');
    await chip.scrollIntoViewIfNeeded();
    const box = await chip.boundingBox();
    // 결과의 어느 단추가 그 자리에 오는지는 글꼴과 언어마다 다르다. 카드 저장 단추를 바로 그 자리로 옮겨 놓고 본다.
    await page.addStyleTag({ content: '#btn-card{position:fixed;z-index:9;left:' + box.x + 'px;top:' + box.y + 'px;width:' + box.width + 'px;height:' + box.height + 'px}' });
    await page.evaluate(() => { window.qaSaves = 0; document.addEventListener('click', (e) => { if (e.target.closest?.('#btn-card')) window.qaSaves++; }); });
    const at = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.click(...at);
    await page.locator('#btn-card').waitFor();
    await page.mouse.click(...at);
    assert.equal(await page.evaluate(() => window.qaSaves), 0, lang + ' 둘째 누름은 결과의 단추에 닿지 않는다');
    await page.locator('#btn-copy').click();
    await page.locator('.copy-note.ok').waitFor();
    await page.waitForTimeout(650);
    await page.mouse.click(...at);
    assert.equal(await page.evaluate(() => window.qaSaves), 1, lang + ' 잠시 뒤에 누르면 듣는다');
    assert.equal(errors.length, 0, errors.join(' | '));
    await context.close();
  }
  console.log('통과 금액을 두 번 눌러도 결과의 단추가 함께 눌리지 않음 (ko · en · mn)');

  fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
  console.log('모두 통과. 캡처와 결과: ' + output);
} finally {
  await browser.close();
}
