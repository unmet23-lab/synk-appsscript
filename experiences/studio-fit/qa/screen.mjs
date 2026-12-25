// node experiences/studio-fit/qa/screen.mjs
// 실제 Chrome으로 원본을 읽어 320 · 390 · 1440 · 390(저장 거부) 네 경우를 돌리고 화면별 PNG와 결과를 .tmp/studio-fit-qa/<run>/에 남긴다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { REQUEST_URL, WARNINGS } from '../data.mjs';

const source = path.resolve(import.meta.dirname, '..');
const output = path.resolve(source, '../../.tmp/studio-fit-qa');
const site = new URL('https://synk.test/studio/fit/');
const mimes = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.woff2': 'font/woff2',
};
fs.mkdirSync(output, { recursive: true });
const evidence = fs.mkdtempSync(path.join(output, 'run-'));
process.env.TMP = process.env.TEMP = process.env.TMPDIR = evidence;
const browser = await chromium.launch(process.env.SYNK_PLAYWRIGHT_CHROMIUM
  ? { executablePath: process.env.SYNK_PLAYWRIGHT_CHROMIUM } : { channel: 'chrome' });
const results = [];

async function verify(width, height, storageBlocked = false) {
  const name = width + (storageBlocked ? '-저장거부' : '');
  const shots = path.join(evidence, name);
  fs.mkdirSync(shots);
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: 1, isMobile: width < 800, hasTouch: width < 800,
    serviceWorkers: 'block', reducedMotion: 'reduce', locale: 'ko-KR', timezoneId: 'Asia/Seoul',
  });
  const errors = []; const loads = new Set(); const fonts = {}; const views = [];
  const page = await context.newPage();
  context.on('page', (p) => { errors.push('새 탭이 열림 ' + p.url()); });
  page.setDefaultTimeout(7000);
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('requestfailed', (req) => errors.push('실패 요청 ' + req.url() + ' ' + req.failure()?.errorText));
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() !== 'GET' || url.origin !== site.origin || !url.pathname.startsWith(site.pathname)) {
      errors.push('예상 밖 요청 ' + req.method() + ' ' + url.origin + url.pathname);
      return route.abort();
    }
    const relative = url.pathname.slice(site.pathname.length) || 'index.html';
    const file = path.join(source, relative);
    const mime = mimes[path.extname(file)];
    if (!mime || !/^[\w./-]+$/.test(relative) || relative.includes('..') || !fs.existsSync(file)) {
      errors.push('알 수 없는 화면 자산 ' + relative);
      return route.fulfill({ status: 404 });
    }
    loads.add(relative);
    return route.fulfill({ contentType: mime, body: fs.readFileSync(file) });
  });
  await page.addInitScript((blocked) => {
    if (blocked) {
      Object.defineProperty(window, 'sessionStorage', {
        get() { throw new DOMException('저장 거부 시험', 'SecurityError'); },
      });
    }
    window.qaCopies = [];
    window.qaClipboardAvailable = false;
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(value) {
          if (!window.qaClipboardAvailable) throw new DOMException('복사 거부 시험', 'NotAllowedError');
          window.qaCopies.push(value);
        },
      },
    });
    document.execCommand = () => false;
    // 의뢰서 링크의 새 탭은 시험에서만 막는다. 앱의 클릭 처리(복사)는 그대로 돈다.
    document.addEventListener('click', (e) => { if (e.target.closest?.('a.request')) e.preventDefault(); }, true);
  }, storageBlocked);

  const client = await context.newCDPSession(page);
  await client.send('DOM.enable');
  await client.send('CSS.enable');
  async function fontOf(selector) {
    const { root } = await client.send('DOM.getDocument', { depth: -1 });
    const { nodeId } = await client.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    assert.ok(nodeId, selector + ' 노드를 찾지 못했습니다.');
    const { fonts: actual } = await client.send('CSS.getPlatformFontsForNode', { nodeId });
    return actual.filter((f) => f.isCustomFont && f.glyphCount > 0).map((f) => f.familyName);
  }
  async function view(stage, checks) {
    await page.evaluate(async () => { await document.fonts.ready; await new Promise(requestAnimationFrame); });
    const layout = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const out = [];
      for (const el of document.querySelectorAll('#app *')) {
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height || !el.checkVisibility() || el.closest('.sr-only')) continue;
        // 옆으로 미는 줄은 없다. 모든 칸이 화면 안에 있고, 칸 글자는 칸 밖으로 나가지 않아야 한다.
        if (rect.left < -1 || rect.right > vw + 1) out.push('넘침 ' + el.tagName + '.' + el.className);
        const style = getComputedStyle(el);
        if (['auto', 'scroll'].includes(style.overflowX) && !el.matches('.memo')) out.push('옆으로 미는 줄 ' + el.tagName + '.' + el.className);
        if (!el.matches('.memo') && ['hidden', 'clip', 'auto', 'scroll'].includes(style.overflowX)
          && el.scrollWidth > el.clientWidth + 2) out.push('잘림 ' + el.tagName + '.' + el.className);
        if (el.matches('.opt-label')) {
          const box = el.closest('.opt').getBoundingClientRect();
          if (rect.left < box.left - 1 || rect.right > box.right + 1 || el.scrollWidth > el.clientWidth + 1) out.push('칸 글자 잘림 ' + el.textContent);
        }
        if (style.maskImage && style.maskImage !== 'none') out.push('흐림 가림 ' + el.className);
        if (style.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) out.push('말줄임 ' + el.className);
      }
      return { vw, pageWidth: document.documentElement.scrollWidth, out };
    });
    const used = {};
    for (const [label, selector] of Object.entries(checks)) {
      used[label] = await fontOf(selector);
      for (const f of used[label]) fonts[f] = true;
    }
    const shot = path.join(name, stage + '.png');
    await page.screenshot({ path: path.join(evidence, shot), fullPage: true, animations: 'disabled' });
    views.push({ stage, layout, fonts: used, screenshot: shot });
    assert.equal(layout.vw, width, stage + ' 뷰포트 너비');
    assert.ok(layout.pageWidth <= width + 1, stage + ' 페이지 너비 ' + layout.pageWidth);
    assert.deepEqual(layout.out, [], stage + ' 넘침과 잘림');
    return used;
  }
  const radio = (key) => page.locator(`[data-key="${key}"]`).first();
  const checked = (key) => radio(key).getAttribute('aria-checked');
  const button = (text) => page.getByRole('button', { name: text, exact: true });
  try {
    const started = Date.now();
    await page.goto(site.href, { waitUntil: 'load' });
    await page.locator('h1').waitFor();
    assert.equal(await page.locator('header.top .brand').getAttribute('href'), '/studio/');
    assert.equal((await page.locator('header.top .meta').innerText()).trim(), '로그인 없이 바로 확인');
    // 윗줄 · 제목 위 꼬리표 · 제목에 같은 말이 겹치지 않는다(60초는 제목에 한 번만)
    assert.equal(await page.locator('.tag').count(), 0, '제목 위 꼬리표 없음');
    assert.equal((await page.evaluate(() => document.querySelector('header.top').innerText + document.querySelector('.pick-intro').innerText)).split('60초').length - 1, 1, '윗줄과 안내 열의 60초는 제목에 한 번만');
    assert.deepEqual(await page.locator('.q-title .no').allInnerTexts(), ['01', '02', '03', '04']);
    assert.equal((await page.locator('.intro h1').innerText()).replace(/\s+/g, ' ').trim(), '내 가게에 맞는 광고, 60초면 예상 비용까지 보여요');
    assert.equal((await page.locator('.intro .lead').innerText()).trim(), '네 가지만 고르면 추천 구성과 의뢰서 준비 메모를 한 장에 정리해 드려요.');
    // 제목은 쉼표 앞뒤 정확히 두 줄(셋째 줄로 떨어지는 고아 낱말이 없다)
    await page.evaluate(async () => { await document.fonts.ready; });
    assert.equal(await page.locator('.intro h1').evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight))), 2, '1화면 제목 두 줄');
    assert.equal((await page.locator('.progress-text').textContent()).trim(), '0 / 4 고름');
    // 진행 표시는 한 가지만: 넓은 화면은 큰 숫자 지표, 좁은 화면은 막대 진행 표시
    assert.equal(await page.locator('.progress').isVisible(), width < 960, '진행 표시 중복 없음');
    assert.equal(await page.locator('.editorial-count').isVisible(), width >= 960, '큰 숫자 지표는 넓은 화면에만');
    assert.equal(await page.locator('.step-guide').count(), 0, '왼쪽 열에 오른쪽 01~04를 되풀이하는 목차 없음');
    // 아직 고르지 않은 첫 물음만 지금 고를 자리로 드러난다
    assert.deepEqual(await page.locator('.questions > .q').evaluateAll((els) => els.map((el) => el.className)), ['q is-next', 'q', 'q', 'q']);
    assert.equal(await page.locator('.q-next-cue').count(), 0, '남은 물음이 여럿이면 즉시 결과 안내 없음');
    // 03 예산 감각: 숫자와 단위를 나눠 숫자는 굵고 크게, 단위는 가볍고 옅게(칸 글은 원문 그대로)
    assert.deepEqual(await page.locator('.g-budget .opt-label').allTextContents(), ['9.9만원부터', '29만원부터', '59만원부터', '129만원부터', '250만원부터', '아직 잘 모르겠어요']);
    assert.deepEqual(await page.locator('.g-budget .opt-num').allTextContents(), ['9.9', '29', '59', '149', '250']);
    assert.deepEqual(await page.locator('.g-budget .opt-unit').allTextContents(), Array(5).fill('만원부터'));
    assert.deepEqual(await page.evaluate(() => ['.g-budget .opt-num', '.g-budget .opt-unit'].map((s) => { const c = getComputedStyle(document.querySelector(s)); return [c.fontSize, c.fontWeight, c.color]; })),
      [['19px', '800', 'rgb(11, 27, 48)'], ['13.5px', '500', 'rgba(11, 27, 48, 0.64)']]);
    if (width >= 1000) assert.ok(await page.locator('.questions').evaluate((el) => el.getBoundingClientRect().width) <= 721, '1화면 본문 폭 720px');
    if (width >= 960) {
      // 넓은 화면: 왼쪽 고정 안내 열 + 오른쪽 선택 열
      const [intro, qs] = await page.evaluate(() => ['.pick-intro', '.questions'].map((sel) => document.querySelector(sel).getBoundingClientRect().toJSON()));
      assert.ok(intro.right <= qs.left && Math.abs(intro.width - (width >= 1200 ? 384 : 340)) <= 1, '두 단 구성 ' + JSON.stringify([intro, qs]));
      assert.equal(await page.locator('.pick-intro').evaluate((el) => getComputedStyle(el).position), 'sticky');
      // 저장 안내는 오른쪽 선택 열 바로 아래에 같은 왼쪽 선으로 붙는다
      const [qsBox, foot] = await page.evaluate(() => ['.questions', '.foot-note'].map((sel) => document.querySelector(sel).getBoundingClientRect().toJSON()));
      assert.ok(Math.abs(foot.left - qsBox.left) < 1 && foot.top > qsBox.bottom, '저장 안내 위치 ' + JSON.stringify([qsBox, foot]));
    }
    // 홈은 바깥 테두리 없는 맑고 옅은 중립 회색 단일 홈이다(지금 고를 01번만 옅은 남색 틴트라 02번으로 본다)
    assert.deepEqual(await page.locator('.g-place').evaluate((el) => { const c = getComputedStyle(el); return [c.borderTopWidth, c.backgroundColor, c.boxShadow]; }),
      ['0px', 'rgba(11, 27, 48, 0.075)', 'rgba(11, 27, 48, 0.04) 0px 1px 1px 0px inset']);
    // 02 올릴 곳은 모든 너비에서 2×2이고 이름과 설명이 각각 한 줄에 들어간다
    const place = await page.locator('.g-place .opt').evaluateAll((els) => els.map((el) => {
      const lines = (sel) => { const t = el.querySelector(sel); return Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)); };
      return { ...el.getBoundingClientRect().toJSON(), label: lines('.opt-label'), sub: lines('.opt-sub') };
    }));
    assert.ok(place[0].top === place[1].top && place[2].top === place[3].top && place[0].top < place[2].top, '올릴 곳 2×2 ' + JSON.stringify(place));
    if (width >= 960) assert.ok(place.every((b) => b.label === 1 && b.sub === 1), '올릴 곳 한 줄 ' + JSON.stringify(place));
    for (const t of ['무엇을 알리시나요?', '어디에 주로 올리시나요?', '예산 감각은 어느 쪽인가요?', '보고 나서 어떤 느낌이 남길 바라시나요?']) {
      assert.equal(await page.getByRole('heading', { name: new RegExp(t.replace('?', '\\?')) }).count(), 1, t);
    }
    assert.equal(await page.getByRole('button', { name: /결과 보기/ }).count(), 0, '별도 결과 보기 단추가 없어야 합니다');
    assert.equal(await page.locator('#memo').count(), 0);

    // 제품 외 갈래에서는 사진 예산 칸이 흐리지만 고를 수 있고, 고르면 제품 전용임을 알린다.
    await radio('cat:space').click();
    assert.ok((await radio('budget:b99').getAttribute('class')).includes('dim'));
    // 흐린 칸도 글자는 읽힐 만큼 짙다(설명 0.66, 이름 0.68)
    assert.deepEqual(await radio('budget:b99').evaluate((el) => ['.opt-label', '.opt-sub'].map((s) => getComputedStyle(el.querySelector(s)).color)),
      ['rgba(11, 27, 48, 0.68)', 'rgba(11, 27, 48, 0.66)']);
    // 고른 칸 하나만 홈과 갈리는 얇은 접촉 경계를 가진 흰 알약이다
    assert.equal(await radio('cat:space').evaluate((el) => getComputedStyle(el).boxShadow),
      'rgba(11, 27, 48, 0.16) 0px 0px 0px 1px, rgba(11, 27, 48, 0.08) 0px 1px 2px 0px, rgba(11, 27, 48, 0.06) 0px 2px 6px 0px');
    assert.equal(await page.locator('.opt.on').count(), 1, '고른 칸만 흰 알약');
    await radio('budget:b99').click();
    assert.equal(await checked('budget:b99'), 'true');
    await page.locator('.hint').getByText('제품 광고 전용').waitFor();
    assert.equal(await button('처음부터').count(), 0, '1화면에는 다시 고르기 단추가 없다');
    await page.reload();
    await page.locator('h1').waitFor();
    if (!storageBlocked) {
      assert.equal(await checked('cat:space'), 'true', '새로 고침 뒤 고른 값이 남아 있어야 합니다');
    }
    // 처음부터: 저장 상태와 상관없이 비운 상태에서 네 번 고르기
    await page.evaluate(() => { try { sessionStorage.clear(); } catch { /* 저장 거부 */ } });
    await page.reload();
    await page.locator('h1').waitFor();
    assert.equal(await page.locator('.opt.on').count(), 0);
    // 고르는 줄 키보드: 화살표 · Home · End는 같은 홈 안에서 초점만 순환해 옮기고, 고르기는 Enter나 Space로 한다
    const focusedKey = () => page.evaluate(() => document.activeElement?.dataset?.key || null);
    await radio('cat:product').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await focusedKey(), 'cat:space');
    await page.keyboard.press('ArrowDown');
    assert.equal(await focusedKey(), 'cat:app');
    await page.keyboard.press('End');
    assert.equal(await focusedKey(), 'cat:brand');
    await page.keyboard.press('ArrowRight');
    assert.equal(await focusedKey(), 'cat:product', '끝에서 처음으로 순환');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await focusedKey(), 'cat:brand', '처음에서 끝으로 순환');
    await page.keyboard.press('ArrowUp');
    assert.equal(await focusedKey(), 'cat:app');
    await page.keyboard.press('Home');
    assert.equal(await focusedKey(), 'cat:product');
    assert.equal(await page.locator('.opt.on').count(), 0, '화살표만으로는 고르지 않는다');
    await radio('feel:story').focus();
    await page.keyboard.press('ArrowLeft');
    assert.equal(await focusedKey(), 'feel:ask', '다른 홈으로 넘어가지 않는다');
    await radio('cat:product').focus();

    // 고르기 1: 제품 광고 → 업종 칩 넷이 펼쳐지고 기타가 미리 골라져 있다
    await radio('cat:product').click();
    assert.equal(await page.locator('.g-ind .opt').count(), 4);
    // 제품 종류는 01번 물음 안쪽의 작은 보조 칸이다(따로 번호가 붙은 다섯째 물음이 아니다)
    assert.equal(await page.locator('.q').first().locator('.sub-pick .g-ind').count(), 1);
    assert.equal((await page.locator('.sub-pick .sub-title').innerText()).trim(), '제품 종류');
    assert.equal(await page.locator('.sub-pick').evaluate((el) => getComputedStyle(el).borderLeftWidth), '0px', '제품 종류 세로선 없음');
    assert.equal(await page.locator('.q-title').count(), 4);
    assert.equal(await checked('ind:etc'), 'true');
    // 제품 종류 칸은 좁은 화면 2×2, 넓은 화면 4칸 한 줄로 열 기준선이 맞는다
    const ind = await page.locator('.g-ind .opt').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
    if (width < 760) {
      assert.ok(ind[0].top === ind[1].top && ind[2].top === ind[3].top && ind[0].top < ind[2].top, '제품 종류 2×2 줄');
      assert.ok(Math.abs(ind[0].left - ind[2].left) < 1 && Math.abs(ind[1].right - ind[3].right) < 1, '제품 종류 열 기준선');
    } else {
      assert.ok(ind.every((b) => b.top === ind[0].top), '제품 종류 4칸 한 줄');
    }
    assert.ok(!(await radio('budget:b99').getAttribute('class')).includes('dim'));
    // 고르기 2, 3
    await radio('place:short').click();
    await radio('budget:b29').click();
    assert.equal((await page.locator('.progress-text').textContent()).trim(), '3 / 4 고름');
    assert.equal(await page.locator('.live-spec').count(), 0, '왼쪽 열 요약 흰 카드 없음');
    assert.equal(await page.locator('.progress-next').isVisible(), width < 960);
    assert.equal((await page.locator('.progress-next').textContent()).trim(), '04 남길 느낌을 고르면 바로 결과가 열려요');
    // 고른 예산 칸의 단위는 조금 더 짙어진다
    assert.equal(await page.locator('.g-budget .opt.on .opt-unit').evaluate((el) => getComputedStyle(el).color), 'rgba(11, 27, 48, 0.72)');
    // 지금 고를 04: 번호는 목차의 남색 다음 단계와 같은 색, 홈은 옅은 남색 틴트, 제목 바로 아래 즉시 결과 안내
    const nextQ = page.locator('.questions > .q.is-next');
    assert.equal(await nextQ.count(), 1);
    assert.equal((await nextQ.locator('.no').innerText()).trim(), '04');
    assert.deepEqual(await nextQ.locator('.no').evaluate((el) => { const c = getComputedStyle(el); return [c.color, c.fontWeight]; }), ['rgb(29, 79, 145)', '700']);
    assert.deepEqual(await nextQ.locator('.groove').evaluate((el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.boxShadow]; }),
      ['rgba(29, 79, 145, 0.07)', 'rgba(29, 79, 145, 0.22) 0px 0px 0px 1px inset']);
    assert.equal((await nextQ.locator('.q-next-cue').innerText()).trim(), '하나를 고르면 바로 결과가 열려요');
    assert.deepEqual(await nextQ.evaluate((el) => [...el.children].map((c) => c.className.split(' ')[0])), ['q-title', 'q-next-cue', 'groove']);
    assert.deepEqual(await nextQ.locator('.q-next-cue').evaluate((el) => { const c = getComputedStyle(el); return [c.color, c.fontSize, c.fontWeight]; }), ['rgb(29, 79, 145)', '13.5px', '600']);
    // 고르지 않은 칸 사이에 테두리 알약을 늘어놓지 않는다
    assert.ok(await nextQ.locator('.opt').evaluateAll((els) => els.every((el) => getComputedStyle(el).borderTopWidth === '0px')), '04 칸 테두리 없음');
    if (width >= 960) {
      // 넓은 화면: 카드 · 테두리 없는 큰 숫자 지표. 번호 목록 없이 고른 개수와 다음 한 줄만 말한다
      const count = page.locator('.editorial-count');
      assert.deepEqual(await count.evaluate((el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.boxShadow, c.borderTopWidth]; }), ['rgba(0, 0, 0, 0)', 'none', '0px']);
      assert.equal((await page.locator('.count-now').innerText()).trim(), '3');
      assert.equal((await page.locator('.count-total').innerText()).trim(), '/ 4');
      // 큰 숫자는 화면 읽기에서 숨기고, 같은 문단 안의 숨은 글로 「4개 중 3개 고름」을 읽어 준다
      assert.equal(await page.locator('.count-figure').getAttribute('aria-label'), null);
      assert.equal((await page.locator('.count-figure .sr-only').textContent()).trim(), '4개 중 3개 고름');
      assert.deepEqual(await page.locator('.count-figure .sr-only').evaluate((el) => { const c = getComputedStyle(el); return [c.position, c.width, c.height, c.overflow]; }), ['absolute', '1px', '1px', 'hidden']);
      assert.deepEqual(await page.evaluate(() => ['.count-now', '.count-total', '.count-next'].map((s) => { const c = getComputedStyle(document.querySelector(s)); return [c.fontSize, c.fontWeight, c.color]; })),
        [['64px', '800', 'rgb(11, 27, 48)'], ['26px', '600', 'rgba(11, 27, 48, 0.56)'], ['14.5px', '600', 'rgb(29, 79, 145)']]);
      assert.deepEqual(await page.locator('.count-bar span').evaluateAll((els) => els.map((el) => el.className)), ['on', 'on', 'on', '']);
      assert.equal((await page.locator('.count-next').innerText()).trim(), '04 남길 느낌을 고르면 바로 결과가 열려요');
      assert.ok(!/\b0[1-4]\b.*\b0[1-4]\b/s.test(await count.innerText()), '왼쪽 열은 단계 번호를 나열하지 않는다');
      assert.ok(!/숏폼|29만원/.test(await count.innerText()), '지표가 오른쪽 선택 값을 되풀이하지 않는다');
      assert.deepEqual(await page.locator('.pick-intro h1').evaluate((el) => { const c = getComputedStyle(el); return [c.fontSize, c.lineHeight, c.letterSpacing]; }), ['34px', '42.16px', '-1.36px']);
    }
    // 짧은 선택지는 알약 홈, 설명이 붙는 칸은 단정한 모서리
    const radii = await page.evaluate(() => ['.g-cat', '.g-feel', '.g-place', '.g-budget'].map((s) => parseFloat(getComputedStyle(document.querySelector(s)).borderTopLeftRadius)));
    assert.ok(radii[0] >= 28 && radii[1] >= 28 && radii[2] === 16 && radii[3] === 16, '홈 모서리 ' + radii);
    // 제품 종류는 왼쪽 정렬, 01번 선택지와 같은 글자 시작선, 상위 홈보다 좁은 보조 띠
    const [catLabelLeft, indLabelLeft, catW, indW, indAlign] = await page.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      return [r('.g-cat .opt .opt-label').left, r('.g-ind .opt .opt-label').left, r('.g-cat').width, r('.g-ind').width, getComputedStyle(document.querySelector('.g-ind .opt')).textAlign];
    });
    assert.equal(indAlign, 'left');
    assert.ok(Math.abs(catLabelLeft - indLabelLeft) < 1.5, '제품 종류 글자 시작선 ' + [catLabelLeft, indLabelLeft]);
    const [catBox, indBox] = await page.evaluate(() => ['.g-cat', '.g-ind'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()));
    assert.ok(Math.abs(catBox.left - indBox.left) < 1 && Math.abs(catBox.right - indBox.right) < 1, '제품 종류 홈 좌우 끝선이 01번 홈과 같다 ' + [indW, catW]);
    // 고른 물음의 빈칸은 투명 바탕, 지금 고를 04번 빈칸은 선 없는 반투명 흰 면, 고른 칸만 순백 젤리 알약으로 뜬다
    const optBg = await page.evaluate(() => [...document.querySelectorAll('.g-feel .opt'), document.querySelector('.g-cat .opt.on'), document.querySelector('.g-cat .opt:not(.on)')].map((el) => getComputedStyle(el).backgroundColor));
    assert.ok(optBg.slice(0, 4).every((c) => c === 'rgba(255, 255, 255, 0.64)') && optBg[4] === 'rgb(255, 255, 255)' && optBg[5] === 'rgba(0, 0, 0, 0)', '칸 면 ' + optBg);
    assert.equal(await page.locator('.g-feel').evaluate((el) => getComputedStyle(el).gap), '5px', '04 칸 사이 5px 틈');
    assert.equal(await page.locator('body').evaluate((el) => getComputedStyle(el).backgroundImage), 'linear-gradient(rgb(217, 232, 247) 0%, rgb(238, 244, 250) 460px, rgb(246, 248, 251) 100%)');
    assert.equal(await page.locator('.g-feel .opt').first().evaluate((el) => getComputedStyle(el).color), 'rgba(11, 27, 48, 0.78)');
    const pickFonts = await view('01-선택', { 제목: '.intro h1', 번호: '.q-title .no', 이름: 'header.top .brand' });
    assert.ok(pickFonts.제목.some((f) => f.startsWith('SYNK Studio Fit Sans')), '제목 글꼴 ' + pickFonts.제목);
    assert.ok(pickFonts.번호.some((f) => /DM Mono/.test(f)), '번호 글꼴 ' + pickFonts.번호);
    assert.ok(pickFonts.이름.some((f) => /Inter Tight/.test(f)), '이름 글꼴 ' + pickFonts.이름);
    assert.equal(await page.locator('#memo').count(), 0);
    // 고르기 4: 넷째를 고르는 순간 결과 화면이 열린다
    await radio('feel:hook').click();
    await page.locator('#memo').waitFor({ state: 'attached' });
    assert.equal((await page.locator('h1').innerText()).trim(), '제품 광고 맞춤 진단 결과');
    assert.equal(await page.locator('.main-name').innerText(), '15초 세로 광고');
    assert.equal(await page.locator('.price').innerText(), '29만원부터');
    assert.ok((await page.locator('.facts').innerText()).includes('제품 광고 사진 5장'));
    assert.ok((await page.locator('.facts').innerText()).includes('첫 컷에 제품이 쓰이는 장면을 크게 보여 주고 마지막에 제품 이름을 또렷하게 남기는 구성'));
    assert.ok(!(await page.locator('.facts').innerText()).includes('의뢰서 느낌'), '화면에는 의뢰서용 괄호 문구가 없다');
    assert.ok((await page.locator('#memo').textContent()).includes('추천 연출 방향: 첫 3초 시각 임팩트 중심 구성(의뢰서 느낌: 「와」 하게)'), '메모에는 의뢰서용 원문');
    assert.equal(await page.locator('.reason').innerText(), '짧은 세로 영상 한 편으로 SNS 피드에서 제품 핵심 장점을 빠르게 전하는 구성이에요.');
    assert.ok(!(await page.locator('.pick-card').innerText()).includes('첫 3초'), '카드 설명과 연출 방향이 첫 3초를 되풀이하지 않는다');
    // 제목은 대상만, 구성 이름과 정가는 카드에서 처음 나온다
    assert.ok(!(await page.locator('h1').innerText()).includes('15초'), '제목과 카드 이름이 겹치지 않는다');
    // 정가 고지는 카드 맨 아래, 비교 칸 뒤의 얇은 선 아래에 놓인다
    assert.equal(await page.evaluate(() => document.querySelector('.pick-card').lastElementChild.className), 'price-note');
    assert.equal(await page.evaluate(() => document.querySelector('.price-note').previousElementSibling.className), 'facts');
    // 마지막 비교 칸과 정가 고지 사이가 넓게 벌어지지 않는다
    assert.deepEqual(await page.evaluate(() => [getComputedStyle(document.querySelector('.facts div:last-child')).paddingBottom,
      ...['marginTop', 'paddingTop'].map((k) => getComputedStyle(document.querySelector('.price-note'))[k])]), ['10px', '4px', '12px']);
    // 주 단추는 꽉 찬 진남색, 의뢰서 열기는 테두리 · 밑줄 없는 연한 남색 틴트 면
    assert.deepEqual(await page.locator('#copy-btn').evaluate((el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.marginTop]; }), ['rgb(11, 27, 48)', '20px']);
    assert.deepEqual(await page.locator('a.request').evaluate((el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.color, c.marginTop, c.paddingTop, c.paddingLeft, c.borderTopWidth, c.textDecorationLine, c.borderTopLeftRadius]; }),
      ['rgba(29, 79, 145, 0.07)', 'rgb(22, 63, 117)', '14px', '11px', '16px', '0px', 'none', '12px']);
    // 결과 묶음은 중간 감싸개 없이 세 칸: 좁은 화면은 추천 구성 → 준비물과 복사 → 알아 둘 것, 넓은 화면은 행동 열이 오른쪽
    assert.deepEqual(await page.evaluate(() => [...document.querySelector('.result-grid').children].map((el) => el.className)), ['pick-card', 'memo-panel', 'warn-section']);
    const tops = await page.evaluate(() => ['.pick-card', '#copy-btn', '.warn-section', '.memo-panel'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()));
    if (width >= 1000) {
      // 넓은 화면: 왼쪽은 추천 카드 한 장, 오른쪽은 준비물과 복사 아래로 알아 둘 것이 같은 열에서 잇는다
      assert.ok(tops[3].left >= tops[0].right + 50, '넓은 화면 두 열 ' + JSON.stringify(tops));
      assert.ok(Math.abs(tops[2].left - tops[3].left) < 1 && tops[2].top > tops[3].bottom, '알아 둘 것은 오른쪽 행동 열 아래 ' + JSON.stringify(tops));
      assert.equal(await page.locator('.pick-card').evaluate((el) => getComputedStyle(el).position), 'sticky');
      assert.equal(await page.locator('.memo-panel').evaluate((el) => getComputedStyle(el).position), 'static');
    } else {
      assert.ok(tops[0].bottom < tops[1].top && tops[1].bottom < tops[2].top, '좁은 화면은 복사 단추가 알아 둘 것보다 먼저 ' + JSON.stringify(tops));
    }
    // 준비물 표시는 검은 숫자 동그라미가 아닌 배경 없는 얇은 체크
    assert.deepEqual(await page.locator('.mats li').first().evaluate((el) => { const c = getComputedStyle(el, '::before'); return [c.content, c.backgroundColor, c.borderRadius]; }), ['""', 'rgba(0, 0, 0, 0)', '0px']);
    // 첫인상: 제목 바로 아래 한 줄 요약, 그 아래 추천 구성. 조건 칸은 접혀 있다.
    assert.deepEqual(await page.locator('.change-sum .sum-item').allInnerTexts(), ['제품 광고(기타)', '숏폼 9:16', '29만원부터', '한눈에 시선 끌게']);
    // 조각 사이에는 구분 기호 · 배경 알약 · 테두리가 없어 줄이 바뀌어도 기호가 홀로 남지 않는다
    assert.ok(!(await page.locator('.change-sum').textContent()).includes('·'), '조건 요약에 가운뎃점 없음');
    assert.ok(await page.locator('.change-sum .sum-item').evaluateAll((els) => els.every((el) => { const c = getComputedStyle(el); const b = getComputedStyle(el, '::before');
      return c.whiteSpace === 'nowrap' && c.backgroundColor === 'rgba(0, 0, 0, 0)' && c.borderLeftWidth === '0px' && b.content === 'none'; })), '조건 조각 모양');
    // 추천 연출 방향은 옅은 하늘 종이 면, 대안은 선 없는 보조 한 줄
    assert.deepEqual(await page.evaluate(() => ['.fact-dir', '.fact-alt'].map((s) => { const c = getComputedStyle(document.querySelector(s)); return [c.backgroundColor, c.borderTopWidth, c.borderTopLeftRadius, c.padding, c.marginTop]; })),
      [['rgb(244, 248, 252)', '0px', '14px', '15px 18px', '18px'], ['rgba(0, 0, 0, 0)', '0px', '0px', '16px 2px 10px', '0px']]);
    assert.equal(await page.locator('#change-panel').isVisible(), false);
    assert.equal(await page.locator('#change-toggle').getAttribute('aria-expanded'), 'false');
    const order = await page.evaluate(() => ['.change-sum', '.pick-card', '.memo-panel'].map((s) => document.querySelector(s).getBoundingClientRect().top));
    assert.ok(order[0] < order[1], '요약 띠가 추천 구성보다 위');
    if (width >= 1000) assert.ok(order[1] < 900, '1440에서는 추천 구성이 첫 화면 안');
    // 오른쪽 구역: 준비물 → 복사 단추 → 보조 링크 → 접힌 원문 차례, 원문은 처음에 접혀 있다
    const panel = await page.evaluate(() => ['.mats', '#copy-btn', 'a.request', '#memo-details'].map((s) => document.querySelector(s).getBoundingClientRect().top));
    assert.ok(panel[0] < panel[1] && panel[1] < panel[2] && panel[2] < panel[3], '오른쪽 구역 차례 ' + panel);
    assert.equal(await page.locator('#memo-details').evaluate((el) => el.open), false, '메모 원문은 처음에 접혀 있다');
    assert.equal(await page.locator('#memo').isVisible(), false);
    // 아래 세 동작이 모두 「복사」로 시작하지 않는다
    assert.equal((await page.locator('#memo-details summary').innerText()).trim(), '메모 원문 미리 보기');
    if (width >= 1000) assert.ok(await page.locator('#copy-btn').evaluate((el) => el.getBoundingClientRect().bottom) < 900, '1440에서는 복사 단추가 첫 화면 안');
    // 세 층이 서로 다르다: 흰 종이 카드는 추천 구성 하나뿐이고 나머지는 그림자가 없다
    const layers = await page.evaluate(() => ['.pick-card', '.warn-section', '.memo-panel', '.change-box'].map((s) => {
      const c = getComputedStyle(document.querySelector(s));
      return { bg: c.backgroundColor, shadow: c.boxShadow };
    }));
    assert.equal(layers[0].bg, 'rgb(255, 255, 255)');
    assert.notEqual(layers[0].shadow, 'none');
    assert.deepEqual(layers.slice(1).map((l) => l.shadow), ['none', 'none', 'none'], '그림자 ' + JSON.stringify(layers));
    // 조건 띠는 카드 없이 하늘 위 얇은 아래 선만, 추천 카드는 윗줄 띠 없는 순백 종이
    assert.equal(layers[3].bg, 'rgba(0, 0, 0, 0)');
    assert.deepEqual(await page.locator('.change-box').evaluate((el) => { const c = getComputedStyle(el); return [c.borderTopWidth, c.borderBottomWidth, c.borderTopLeftRadius]; }), ['0px', '1px', '0px']);
    assert.equal(await page.locator('.pick-card').evaluate((el) => getComputedStyle(el).borderTopWidth), '1px', '추천 카드 윗줄 띠 없음');
    // 조건 바꾸기는 은은한 알약, 처음부터는 배경 없는 글자 단추
    assert.notEqual(await button('조건 바꾸기').evaluate((el) => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
    assert.equal(await button('처음부터').evaluate((el) => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
    assert.equal(layers[1].bg, 'rgba(0, 0, 0, 0)');
    assert.equal(layers[2].bg, 'rgba(0, 0, 0, 0)', '오른쪽 행동 열은 카드 바탕 없음');
    assert.deepEqual(await page.locator('.memo-panel').evaluate((el) => { const c = getComputedStyle(el); return [c.borderTopWidth, c.borderTopLeftRadius]; }), ['0px', '0px']);
    assert.equal((await page.locator('#memo-title').innerText()).trim(), '의뢰 전에 챙길 준비물');
    // 흰 둥근 카드 + 그림자는 결과 화면에 추천 카드 하나뿐
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('#app *')].filter((el) => {
      const c = getComputedStyle(el); return c.backgroundColor === 'rgb(255, 255, 255)' && c.boxShadow !== 'none' && !el.matches('.opt');
    }).length), 1, '흰 그림자 카드는 하나');
    assert.equal(await page.locator('.card').count(), 0, '공용 카드 틀이 없다');
    assert.deepEqual(await page.locator('.mats li').allInnerTexts(),
      ['제품 실물 사진(앞·옆·뒤, 밝은 곳에서)', '로고 원본 파일(배경 없는 큰 이미지)', '꼭 넣을 제품 설명 한 줄과 판매 주소']);
    assert.ok(!(await page.locator('#memo').textContent()).includes('알아 둘 것'), '메모가 주의 카드를 되풀이하지 않는다');
    assert.equal(await page.locator('.price-note').innerText(), '예상 정가 범위이며 지금은 결제하지 않습니다. 최종 금액과 일정은 의뢰서 확인 뒤 담당자가 안내합니다.');
    assert.equal(await page.locator('.warns li').count(), 4);

    // 조건 바꾸기: 펼친 뒤 고르면 그 자리에서 다시 계산된다
    await button('조건 바꾸기').click();
    assert.equal(await page.locator('#change-panel').isVisible(), true);
    assert.equal(await page.locator('#change-toggle').getAttribute('aria-expanded'), 'true');
    assert.equal(await page.locator('.change .change-row').count(), 5);
    await page.locator('.change [data-key="ind:food"]').click();
    assert.equal(await page.locator('.warns li').count(), 5);
    assert.equal(await page.locator('.warns li').last().locator('.warn-main').innerText(), '식품·건강기능식품은 가상 전문가가 보증하거나 추천하는 표현을 쓸 수 없습니다.');
    assert.equal(await page.locator('.warns li').last().locator('.warn-ref').innerText(), '2026-11-27 시행 식품표시광고법 개정');
    assert.ok(WARNINGS.food.includes('(2026-11-27 시행 식품표시광고법 개정)'));
    const [mainColor, refColor] = await page.evaluate(() => ['.warn-main', '.warn-ref'].map((s) => getComputedStyle(document.querySelector(s)).color));
    assert.equal(mainColor, 'rgb(11, 27, 48)');
    assert.notEqual(refColor, mainColor);
    assert.ok((await page.locator('#memo').textContent()).includes('식품/건강기능식품'));
    await page.locator('.change [data-key="budget:b59"]').click();
    assert.equal(await page.locator('.price').innerText(), '59만원부터');
    assert.equal((await page.locator('h1').innerText()).trim(), '제품 광고 맞춤 진단 결과');
    await page.locator('.change [data-key="place:photo"]').click();
    await page.locator('.notice').getByText('영상과 사진 안을 함께').waitFor();
    assert.ok((await page.locator('.facts').innerText()).includes('제품 광고 사진 5장'));
    await page.locator('.change [data-key="cat:app"]').click();
    assert.equal(await page.locator('#change-panel').isVisible(), true, '다시 계산해도 펼침 유지');
    assert.equal(await page.locator('.change .g-ind').count(), 0);
    assert.equal(await page.locator('.warns li').count(), 4);
    await page.locator('.change [data-key="budget:b99"]').click();
    await page.locator('.reason').getByText('제품 광고 전용').waitFor();
    assert.equal(await page.locator('.notice').count(), 0, '제품 전용 안내는 설명 한 줄로만(되풀이 없음)');
    assert.equal(await page.locator('.price').innerText(), '29만원부터');
    assert.equal((await page.locator('h1').innerText()).trim(), '앱/웹 서비스 맞춤 진단 결과');
    assert.equal(await page.locator('.reason').innerText(), '제품 광고 사진 5장은 제품 광고 전용이라, 영상으로 가장 가볍게 시작하는 15초 세로 광고를 골랐어요.');
    await page.locator('.change [data-key="cat:product"]').click();
    await page.locator('.change [data-key="ind:food"]').click();
    await page.locator('.change [data-key="budget:b29"]').click();
    await page.locator('.change [data-key="place:short"]').click();
    assert.equal(await page.locator('.price').innerText(), '29만원부터');
    assert.equal(await page.locator('.warns li').count(), 5);
    assert.deepEqual(await page.locator('.change-sum .sum-item').allInnerTexts(), ['제품 광고(식품/건강기능식품)', '숏폼 9:16', '29만원부터', '한눈에 시선 끌게']);
    // 펼친 상태에서도 모든 칸 글자가 다 보이고 옆으로 밀거나 넘치지 않는다
    await page.evaluate(() => window.scrollTo(0, 0));
    await view('02-조건펼침', { 칸: '.change .opt-label' });
    await button('조건 바꾸기').click();
    assert.equal(await page.locator('#change-panel').isVisible(), false);
    await page.evaluate(() => window.scrollTo(0, 0));
    const resultFonts = await view('02-결과', { 정가: '.price', 메모: '#memo' });
    assert.ok(resultFonts.정가.some((f) => /Inter Tight/.test(f)) && resultFonts.정가.some((f) => f.startsWith('SYNK Studio Fit Sans')), '정가 글꼴 ' + resultFonts.정가);

    // 복사 실패: 메모를 골라 두고 손으로 복사하라고 알린다. 행동은 없다.
    const memoText = await page.locator('#memo').textContent();
    assert.ok(memoText.startsWith('광고 준비 메모') && memoText.includes(REQUEST_URL));
    await button('준비 메모 복사하기').click();
    await page.locator('.copy-note.warn').waitFor();
    assert.equal((await page.locator('.copy-note.warn').innerText()).trim(), '이 브라우저는 바로 복사가 막혀 있어요. 아래 메모 원문을 펼쳐 골라 두었으니 길게 누르거나 Ctrl+C 또는 Command+C로 복사해 주세요.');
    // 복사가 막히면 원문 상자가 저절로 펼쳐지고 메모 전체가 골라진다
    assert.equal(await page.locator('#memo-details').evaluate((el) => el.open), true, '복사 실패 시 원문 펼침');
    assert.equal(await page.locator('#memo').isVisible(), true);
    assert.equal(await page.evaluate(() => window.getSelection().toString()), memoText);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'memo');
    assert.deepEqual(await page.evaluate(() => window.qaCopies), []);
    // 복사 성공
    await page.evaluate(() => { window.qaClipboardAvailable = true; });
    await button('준비 메모 복사하기').click();
    await page.locator('.copy-note.ok').waitFor();
    assert.deepEqual(await page.evaluate(() => window.qaCopies), [memoText]);
    const copySeconds = (Date.now() - started) / 1000;
    // 보조 링크: 새 탭 속성 그대로, 누르면 복사도 함께
    const link = page.getByRole('link', { name: '준비 메모 복사하고 의뢰서 열기' });
    assert.equal(await link.getAttribute('href'), REQUEST_URL);
    assert.equal(await link.getAttribute('target'), '_blank');
    assert.equal(await link.getAttribute('rel'), 'noopener');
    await link.click();
    await page.waitForFunction(() => window.qaCopies.length === 2);
    assert.equal(page.url(), site.href);
    await view('03-복사뒤', { 단추: '.primary', 메모: '#memo' });

    // 새로 고침: 저장이 되면 결과 화면이 그대로, 막히면 오류 없이 첫 화면
    await page.reload();
    await page.locator('h1').waitFor();
    if (storageBlocked) {
      assert.equal(await page.locator('#memo').count(), 0);
      assert.ok((await page.locator('.foot-note').innerText()).includes('저장이 막혀'));
      await view('04-저장막힘새로고침', { 제목: '.intro h1' });
      // 저장이 막혀도 네 번 고르면 결과와 복사가 된다
      for (const k of ['cat:brand', 'place:wide', 'budget:unknown', 'feel:ask']) await radio(k).click();
      await page.locator('#memo').waitFor({ state: 'attached' });
      assert.equal(await page.locator('.main-name').innerText(), '기업 홍보영상 30~60초와 편집본');
      assert.equal((await page.locator('h1').innerText()).trim(), '회사/브랜드 영상 맞춤 진단 결과');
      await page.evaluate(() => { window.qaClipboardAvailable = true; });
      await button('준비 메모 복사하기').click();
      await page.locator('.copy-note.ok').waitFor();
    } else {
      await page.locator('#memo').waitFor({ state: 'attached' });
      assert.equal(await page.locator('#memo').textContent(), memoText);
      await button('처음부터').click();
      assert.equal(await page.locator('#memo').count(), 0);
      // 처음부터: 사라진 단추 대신 1화면 제목으로 키보드 초점이 옮겨 간다
      assert.equal(await page.evaluate(() => document.activeElement.id), 'pick-title');
      assert.equal(await page.locator('.opt.on').count(), 0);
    }
    assert.ok(['index.html', 'app.js', 'core.mjs', 'data.mjs', 'style.css', 'assets/suit-studio-fit.woff2',
      'assets/inter-tight-studio-fit.woff2', 'assets/dm-mono-studio-fit.woff2'].every((f) => loads.has(f)), [...loads].join(','));
    assert.deepEqual(errors, []);
    return { width, height, storageBlocked, copySeconds, loads: [...loads], fonts: Object.keys(fonts), errors, views, passed: true };
  } catch (error) {
    return { width, height, storageBlocked, errors, views, passed: false, failure: error.stack };
  } finally {
    await context.close();
  }
}

try {
  for (const size of [[320, 740], [390, 844], [1440, 900], [390, 844, true]]) {
    results.push(await verify(...size));
  }
  fs.writeFileSync(path.join(evidence, 'result.json'), JSON.stringify(results, null, 2) + '\n');
  for (const r of results) console.log(r.width, r.storageBlocked ? '저장거부' : '저장허용', r.passed ? 'PASS' : r.failure);
  console.log(evidence);
  if (results.some((r) => !r.passed)) process.exitCode = 1;
} finally {
  await browser.close();
}
