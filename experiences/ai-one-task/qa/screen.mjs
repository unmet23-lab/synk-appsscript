// node experiences/ai-one-task/qa/screen.mjs
// 실제 Chrome으로 원본을 읽고 단계별 PNG와 결과를 .tmp/measure-close에 남긴다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const source = path.resolve(import.meta.dirname, '..');
const output = path.resolve(source, '../../.tmp/measure-close');
const site = new URL('https://shift.test/shift/ai-one-task/');
const mimes = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.woff2': 'font/woff2',
};
fs.mkdirSync(output, { recursive: true });
const evidence = fs.mkdtempSync(path.join(output, 'shift-screen-'));
process.env.TMP = process.env.TEMP = process.env.TMPDIR = evidence;
const browser = await chromium.launch(process.env.SYNK_PLAYWRIGHT_CHROMIUM
  ? { executablePath: process.env.SYNK_PLAYWRIGHT_CHROMIUM } : { channel: 'chrome' });
const results = [];

async function verify(width, height, storageBlocked = false) {
  const name = width + (storageBlocked ? '-저장거부' : '');
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: 1, isMobile: width < 800, hasTouch: width < 800,
    serviceWorkers: 'block', reducedMotion: 'reduce', locale: 'ko-KR', timezoneId: 'Asia/Seoul',
  });
  const errors = [], loads = new Set(), fonts = new Set(), views = [];
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', req => {
    const cause = req.failure()?.errorText;
    if (cause !== 'net::ERR_ABORTED') errors.push(req.url() + ' ' + cause);
  });
  await context.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    // 가상의 사이트로 온 요청만 원본 파일로 처리한다.
    if (req.method() !== 'GET' || url.origin !== site.origin || !url.pathname.startsWith(site.pathname)) {
      errors.push('unexpected request ' + req.method() + ' ' + url.origin + url.pathname);
      return route.abort();
    }
    const relative = url.pathname.slice(site.pathname.length) || 'index.html';
    const file = path.join(source, relative);
    const mime = mimes[path.extname(file)];
    if (!mime || !/^[\w./-]+$/.test(relative) || !fs.existsSync(file)) {
      errors.push('알 수 없는 화면 자산 ' + relative);
      return route.fulfill({ status: 404 });
    }
    loads.add(relative);
    return route.fulfill({ contentType: mime, body: fs.readFileSync(file) });
  });
  await page.addInitScript(blocked => {
    if (blocked) Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('저장 거부 시험', 'SecurityError'); },
    });
    window.qaCopies = [];
    window.qaClipboardAvailable = false;
    Object.defineProperty(navigator, 'clipboard', {
      value: { async writeText(value) {
        if (!window.qaClipboardAvailable) throw new DOMException('복사 거부 시험', 'NotAllowedError');
        window.qaCopies.push(value);
      } },
    });
    document.execCommand = () => false;
  }, storageBlocked);

  const client = await context.newCDPSession(page);
  await client.send('DOM.enable');
  await client.send('CSS.enable');
  async function view(stage, headline) {
    await page.locator(headline).first().waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(requestAnimationFrame);
    });
    const layout = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const out = [];
      for (const el of document.querySelectorAll('#app *')) {
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height || !el.checkVisibility()) continue;
        if (rect.left < -1 || rect.right > width + 1) out.push(el.tagName + '.' + el.className);
        const style = getComputedStyle(el);
        if (['hidden', 'clip'].includes(style.overflowX) && el.scrollWidth > el.clientWidth + 2
          && !['INPUT', 'TEXTAREA'].includes(el.tagName)) out.push('잘림 ' + el.tagName + '.' + el.className);
      }
      return { width, pageWidth: document.documentElement.scrollWidth, out };
    });
    const { root } = await client.send('DOM.getDocument');
    const { nodeId } = await client.send('DOM.querySelector', { nodeId: root.nodeId, selector: headline });
    const { fonts: actual } = await client.send('CSS.getPlatformFontsForNode', { nodeId });
    const rendered = actual.filter(font => font.isCustomFont && font.glyphCount > 0);
    for (const font of rendered) fonts.add(font.familyName);
    const shot = name + '-' + stage + '.png';
    await page.screenshot({ path: path.join(evidence, shot), fullPage: true, animations: 'disabled' });
    views.push({ stage, layout, fonts: actual, screenshot: shot });
    assert.equal(layout.width, width, stage + ' 뷰포트 너비');
    assert.ok(layout.pageWidth <= width + 1, stage + ' 페이지 너비 ' + layout.pageWidth);
    assert.deepEqual(layout.out, [], stage + ' 가로 넘침');
    assert.ok(rendered.length, stage + ' 사용 글꼴 ' + JSON.stringify(actual));
  }
  const button = text => page.getByRole('button', { name: text, exact: true });
  try {
    const started = Date.now();
    await page.goto(site.href, { waitUntil: 'load' });
    await view('01-시작', 'h1');
    for (const kind of ['bad', 'good']) {
      for (const part of ['ask', 'got']) {
        const example = page.locator('.case.' + kind + ' .' + part);
        assert.ok((await example.innerText()).trim(), kind + ' ' + part + ' 예시가 비었습니다.');
      }
    }
    await button('내 일로 해 보기').click();
    await page.getByRole('radio', { name: '사무직' }).click();
    await view('02-업무선택', 'h1');
    await page.getByRole('button', { name: /보고서 첫 초안/ }).click();
    await button('요청문 복사하기').click();
    await page.locator('.copy-note.warn').waitFor();
    assert.equal(await page.locator(':focus').getAttribute('id'), 'f-topic');
    assert.ok(await page.locator('#f-topic + .copy-note.warn').isVisible());
    assert.equal(await page.locator('#after input').count(), 0);
    await button('예시로 채워 보기').click();
    assert.equal(await page.locator('.copy-note.warn').count(), 0);
    const expected = await page.locator('#prompt').textContent();
    assert.ok(expected.includes('[확인 필요]'));
    const sample = page.locator('.tried-box');
    assert.equal(await sample.locator('summary').evaluate(el => getComputedStyle(el).display), 'list-item');
    await sample.locator('summary').click();
    const sampleText = sample.locator('.tried-text');
    assert.ok(await sampleText.isVisible());
    assert.ok((await sampleText.innerText()).trim(), '펼쳐 본 답의 예시가 비었습니다.');
    await sample.locator('summary').click();
    await view('03-요청문', 'h1');
    await button('요청문 복사하기').click();
    await page.getByText(/바로 복사가 막혀/).waitFor();
    assert.equal(await page.evaluate(() => window.getSelection().toString()), expected);
    assert.deepEqual(await page.evaluate(() => window.qaCopies), []);
    await page.evaluate(() => { window.qaClipboardAvailable = true; });
    await button('요청문 복사하기').click();
    await page.locator('.copy-note.ok').waitFor();
    assert.deepEqual(await page.evaluate(() => window.qaCopies), [expected]);
    const copySeconds = (Date.now() - started) / 1000;
    assert.ok(copySeconds < 180, 'test flow did not reach copy within 3 minutes');
    assert.equal(await page.getByRole('link', { name: /ChatGPT 열기/ }).getAttribute('href'), 'https://chatgpt.com/');
    if (!storageBlocked) {
      await page.reload();
      await page.getByRole('button', { name: /이어서 하기/ }).click();
      assert.equal(await page.locator('#prompt').textContent(), expected);
    }
    await page.locator('#m-before').fill('601');
    await page.locator('#m-after').fill('15');
    await button('줄인 시간 보기').click();
    await page.getByText(/1분에서 600분/).waitFor();
    await page.locator('#m-before').fill('40');
    assert.equal(await page.locator('#after .copy-note').textContent(), '');
    await view('04-시간입력', 'h1');
    await button('줄인 시간 보기').click();
    await page.locator('section.done').waitFor();
    assert.equal(await page.locator('.big').innerText(), '25분');
    assert.ok((await page.locator('.lead').innerText()).includes('63%'));
    assert.deepEqual(await page.locator('.stats dd').allInnerTexts(), ['1번', '25분', '1일째']);
    if (storageBlocked) await page.getByText(/기록을 저장하지 못해요/).waitFor();
    await view('05-완료', '.big');
    if (!storageBlocked) {
      await page.reload();
      await page.getByText(/지금까지 1번 해서 25분/).waitFor();
    }
    assert.ok(loads.has('assets/suit-one-task.woff2'));
    assert.deepEqual(errors, []);
    return { width, height, storageBlocked, copySeconds, loads: [...loads], fonts: [...fonts], errors, views, passed: true };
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
  if (results.some(r => !r.passed)) process.exitCode = 1;
} finally {
  await browser.close();
}
