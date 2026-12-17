// node experiences/ai-one-task/qa/screen.mjs
// 실제 Chrome으로 원본을 읽고 단계별 PNG와 결과를 .tmp/measure-close에 남긴다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { TASKS } from '../data.mjs';

const source = path.resolve(import.meta.dirname, '..');
const output = path.resolve(source, '../../.tmp/measure-close');
const site = new URL('https://shift.test/shift/ai-one-task/');
const mimes = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml',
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
    await button('내 업무로 시작하기').click();
    await page.getByRole('radio', { name: '사무직' }).click();
    assert.equal(await page.locator('.task .chevron').count(), await page.locator('.task').count(), '일마다 꺾쇠 하나');
    await view('02-업무선택', 'h1');
    await page.getByRole('button', { name: /보고서 첫 초안/ }).click();
    // 확인할 것은 복사 전부터 복사 단추 바로 아래에 펼쳐져 있다.
    assert.ok(await page.locator('#check').isVisible(), '확인할 것이 복사 전에 보이지 않습니다.');
    const storageNote = page.locator('.storage-note');
    assert.equal(await storageNote.count(), storageBlocked ? 1 : 0, '저장 막힘 안내 개수');
    if (storageBlocked) assert.ok((await storageNote.innerText()).includes('저장 기능이 제한되어'));
    await button('프롬프트 복사하기').click();
    await page.locator('.copy-note.warn').waitFor();
    assert.equal(await page.locator(':focus').getAttribute('id'), 'f-topic');
    assert.ok(await page.locator('#f-topic + .copy-note.warn').isVisible());
    assert.equal(await page.locator('#after input').count(), 0);
    // 복사 전에도 복사 단추, ChatGPT 열기, 확인할 것이 이 차례로 보인다.
    const order = await Promise.all([button('프롬프트 복사하기'), page.getByRole('link', { name: /ChatGPT 열기/ }), page.locator('#check')]
      .map(async el => (await el.boundingBox()).y));
    assert.ok(order[0] < order[1] && order[1] < order[2], '복사 뒤 다음 행동의 차례 ' + order);
    await button('예시로 채우기').click();
    assert.equal(await page.locator('.copy-note.warn').count(), 0);
    assert.equal(await button('예시로 채우기').count(), 0);
    await button('입력 초기화').click();
    assert.deepEqual(await page.locator('.field input, .field textarea').evaluateAll(els => els.map(el => el.value).filter(Boolean)), []);
    await button('예시로 채우기').click();
    const expected = await page.locator('#prompt').textContent();
    const promptSize = await page.locator('#prompt').evaluate(el => [el.scrollHeight, el.clientHeight]);
    assert.ok(promptSize[0] <= promptSize[1] + 1, '요청문이 안에서 잘립니다 ' + promptSize);
    assert.ok(expected.includes('[확인 필요]'));
    const sample = page.locator('.tried-box');
    assert.equal(await sample.locator('summary').evaluate(el => getComputedStyle(el).display), 'list-item');
    await sample.locator('summary').click();
    const sampleText = sample.locator('.tried-text');
    assert.ok(await sampleText.isVisible());
    assert.ok((await sampleText.innerText()).trim(), '펼쳐 본 답의 예시가 비었습니다.');
    await sample.locator('summary').click();
    await view('03-요청문', 'h1');
    await button('프롬프트 복사하기').click();
    await page.getByText(/자동 복사가 제한됩니다/).waitFor();
    assert.equal(await page.evaluate(() => window.getSelection().toString()), expected);
    assert.deepEqual(await page.evaluate(() => window.qaCopies), []);
    await page.evaluate(() => { window.qaClipboardAvailable = true; });
    await button('프롬프트 복사하기').click();
    await page.locator('.copy-note.ok').waitFor();
    assert.deepEqual(await page.evaluate(() => window.qaCopies), [expected]);
    await page.evaluate(() => new Promise(requestAnimationFrame));
    const checkBox = await page.locator('#check').evaluate(el => {
      const read = selector => {
        const part = el.querySelector(selector);
        const { top, bottom } = part.getBoundingClientRect();
        return { top, bottom, text: part.innerText.trim(), visible: part.checkVisibility() };
      };
      return { height: innerHeight, head: read('.check-head'), text: read('.check-text') };
    });
    for (const part of ['head', 'text']) {
      const box = checkBox[part];
      assert.ok(box.visible && box.text && box.top >= 0 && box.bottom > box.top && box.bottom <= checkBox.height,
        '복사 뒤 확인할 것이 화면 안에 다 보이지 않습니다 ' + part + ' ' + JSON.stringify(checkBox));
    }
    assert.ok(checkBox.head.text.includes('확인 사항'));
    assert.equal(checkBox.text.text, TASKS.report.check);
    const copySeconds = (Date.now() - started) / 1000;
    assert.ok(copySeconds < 180, 'test flow did not reach copy within 3 minutes');
    assert.equal(await page.getByRole('link', { name: /ChatGPT 열기/ }).getAttribute('href'), 'https://chatgpt.com/');
    if (!storageBlocked) {
      await page.reload();
      await page.getByRole('button', { name: /이어서 하기/ }).click();
      assert.equal(await page.locator('#prompt').textContent(), expected);
      // 5분 전에 복사한 상태로 되돌린 뒤 다시 복사하면 이전 경과 안내만 사라지고 적던 숫자는 남는다.
      const backdated = await page.evaluate(() => {
        for (const key of Object.keys(localStorage)) {
          const saved = JSON.parse(localStorage.getItem(key));
          if (!saved?.draft?.copiedAt) continue;
          saved.draft.copiedAt = Date.now() - 5 * 60000 - 1000;
          localStorage.setItem(key, JSON.stringify(saved));
          return true;
        }
        return false;
      });
      assert.ok(backdated, '저장된 복사 시각을 찾지 못했습니다.');
      await page.reload();
      await page.getByRole('button', { name: /이어서 하기/ }).click();
      await page.getByText(/복사한 지 5분 지났습니다/).waitFor();
      assert.equal(await page.locator('#m-after').getAttribute('placeholder'), '예: 5');
      await page.locator('#m-before').fill('33');
      await page.locator('#m-after').fill('7');
      await page.evaluate(() => { window.qaClipboardAvailable = true; });
      await button('프롬프트 복사하기').click();
      await page.locator('.copy-note.ok').waitFor();
      await button('다시 복사하기').waitFor();
      assert.equal(await page.getByText(/복사한 지/).count(), 0, '다시 복사한 뒤 이전 경과 안내가 남았습니다.');
      assert.equal(await page.locator('#m-after').getAttribute('placeholder'), '예: 15');
      assert.equal(await page.locator('#m-before').inputValue(), '33');
      assert.equal(await page.locator('#m-after').inputValue(), '7');
      // 새로 열어도 시각은 마지막 복사부터 잰다.
      await page.reload();
      await page.getByRole('button', { name: /이어서 하기/ }).click();
      await page.locator('#m-before').waitFor();
      assert.equal(await page.getByText(/복사한 지/).count(), 0, '새로 연 뒤 이전 복사 시각이 남았습니다.');
    } else {
      // 저장이 막힌 채 복사한 뒤 새로 고침: 오류 없이 처음 화면이 뜨고 무엇을 다시 하면 되는지 보인다.
      await page.reload();
      await page.locator('h1').first().waitFor();
      assert.deepEqual(errors, [], '저장 막힘 새로 고침 뒤 오류');
      assert.ok((await page.locator('.storage-note').innerText()).includes('소요 시간 바로 입력하기'));
      assert.equal(await page.getByRole('button', { name: /이어서 하기/ }).count(), 0);
      await view('03b-저장막힘새로고침', 'h1');
      await button('내 업무로 시작하기').click();
      await page.getByRole('radio', { name: '사무직' }).click();
      await page.getByRole('button', { name: /보고서 첫 초안/ }).click();
      // 다시 복사하지 않고 시간 칸을 바로 연다.
      assert.equal(await page.locator('#m-before').count(), 0);
      await page.getByRole('button', { name: /소요 시간 바로 입력하기/ }).click();
      assert.equal(await page.locator(':focus').getAttribute('id'), 'm-before');
      assert.deepEqual(await page.evaluate(() => window.qaCopies), [], '시간을 적기 전에 다시 복사했습니다.');
    }
    await page.locator('#m-before').fill('601');
    await page.locator('#m-after').fill('15');
    await button('단축 시간 확인하기').click();
    await page.getByText(/1분에서 600분/).waitFor();
    await page.locator('#m-before').fill('40');
    assert.equal(await page.locator('#after .copy-note').textContent(), '');
    await view('04-시간입력', 'h1');
    await button('단축 시간 확인하기').click();
    await page.locator('section.done').waitFor();
    assert.equal(await page.locator('.big').innerText(), '25분');
    assert.ok((await page.locator('.lead').innerText()).includes('63%'));
    assert.deepEqual(await page.locator('.stats dd').allInnerTexts(), ['1회', '25분', '1일']);
    if (storageBlocked) await page.getByText(/기록 저장이 제한되어 있습니다/).waitFor();
    // 다음 날로 잇는 단추는 하나이고, 고른 일을 그대로 들고 7일 숙제로 간다.
    const homework = page.getByRole('link', { name: '7일 숙제로 이어 가기', exact: true });
    assert.equal(await homework.count(), 1, '이어 가기 단추 개수');
    assert.equal(await homework.getAttribute('href'), '/shift/ai-homework/?role=office&task=report');
    assert.equal(await page.getByText(/내일 같은 업무에/).count(), 0, '옛 안내 줄이 남았습니다.');
    await view('05-완료', '.big');
    if (!storageBlocked) {
      await page.reload();
      await page.getByText(/지금까지 1회 진행해 총 25분/).waitFor();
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
