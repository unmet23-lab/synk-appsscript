// node --test experiences/synk-home-v2/navigation.test.mjs
// 실제 홈과 공용 스크립트만 로컬에서 읽고, 이동할 문서와 CSS 요청은 브라우저에서 기록한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('./public/', import.meta.url);
const source = name => fs.readFileSync(new URL(name, root), 'utf8');
const origin = 'https://synk.test';

test('홈페이지 이동 준비', async t => {
  let browser;
  try { browser = await chromium.launch({ channel: 'chrome' }); }
  catch { try { browser = await chromium.launch(); }
    catch (error) {
      if (/not found|doesn.t exist|not installed/i.test(error.message)) return t.skip('Chrome 또는 Chromium 필요');
      throw error;
    }
  }
  t.after(() => browser.close());

  async function visit(t, { start = '/', network = {}, fail = false, retryStyle = false } = {}) {
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    t.after(() => page.close());
    const seen = [], errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(settings => {
      window.requestIdleCallback = callback => { window.runIdle = callback; return 1; };
      Object.defineProperty(navigator, 'connection', { value: { effectiveType: '4g', ...settings } });
    }, network);
    await page.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (request.isNavigationRequest()) {
        return route.fulfill({ contentType: 'text/html', body: source(url.pathname.slice(1) + 'index.html') });
      }
      if (url.pathname === '/assets/v13/site.js') {
        return route.fulfill({ contentType: 'text/javascript', body: source('assets/v13/site.js') });
      }
      if (request.resourceType() !== 'fetch') return route.abort();
      seen.push({ url: url.href, method: request.method() });
      if (fail) return route.abort();
      if (retryStyle && url.pathname.endsWith('/divisions.css')) {
        retryStyle = false;
        return route.abort();
      }
      if (url.pathname.endsWith('.css')) return route.fulfill({ contentType: 'text/css', body: '' });
      if (url.origin !== origin || !/^\/(?:en\/)?(?:[a-z0-9-]+\/)*$/.test(url.pathname)) return route.abort();
      return route.fulfill({ contentType: 'text/html', body: source(url.pathname.slice(1) + 'index.html') });
    });
    await page.goto(origin + start);
    return { page, seen, errors };
  }

  await t.test('두 언어의 공개 안내와 버전이 붙은 전용 CSS만 중복 없이 받는다', async t => {
    for (const start of ['/', '/en/']) {
      const { page, seen, errors } = await visit(t, { start });
      const ready = page.waitForRequest(req => req.resourceType() === 'fetch' && req.url().includes('/assets/v13/divisions.css'), { timeout: 5000 });
      const shift = page.locator('#gnb a[href="' + start + 'shift/"]');
      await shift.focus();
      await shift.hover();
      await ready;
      await page.waitForTimeout(350);
      const urls = seen.map(entry => entry.url);
      assert.ok(urls.includes(origin + start + 'shift/'));
      assert.equal(urls.length, new Set(urls).size);
      assert.ok(seen.every(entry => entry.method === 'GET' && entry.url.startsWith(origin + '/')));
      const html = source(start.slice(1) + 'shift/index.html');
      for (const url of urls) {
        if (url === origin + start + 'shift/') continue;
        const css = url.slice(origin.length);
        // 홈은 전용 스타일만 쓰므로, 다음 쪽이 쓰는 공통 스타일(lando.css)도 이때 함께 받아 둔다
        assert.match(css, /^\/(?:assets\/v13\/(?:lando|apps|divisions|first)|shift\/solio\/consult)\.css(?:\?v=[\w-]+)?$/);
        assert.ok(html.includes('href="' + css + '"'));
      }
      assert.equal(page.url(), origin + start);
      assert.deepEqual(errors, []);
    }
  });

  await t.test('SHIFT에서 실제 하위 링크와 버전이 있는 상담 CSS를 찾는다', async t => {
    const { page, seen, errors } = await visit(t, { start: '/shift/' });
    // CSS 요청과 문서 수신 순서는 정해져 있지 않다. 각 문서가 route를 지난 뒤 횟수를 센다.
    const paths = ['/shift/solio/', '/shift/motif/', '/ai/'];
    const [css] = await Promise.all([
      page.waitForRequest(req => req.resourceType() === 'fetch' && req.url().includes('/shift/solio/consult.css')),
      ...paths.map(path => page.waitForResponse(origin + path)),
      page.evaluate(() => window.runIdle()),
    ]);
    assert.ok(source('shift/solio/index.html').includes('href="' + css.url().slice(origin.length) + '"'));
    for (const path of paths) {
      assert.equal(seen.filter(entry => entry.url === origin + path).length, 1, path);
    }
    assert.ok(!seen.some(entry => entry.url.includes('/shift/ai-one-task/')));
    assert.deepEqual(errors, []);
  });

  await t.test('예약, 계정, 외부 링크와 내려받기에는 포커스를 줘도 요청하지 않는다', async t => {
    const { page, seen, errors } = await visit(t, { start: '/founder/' });
    await page.evaluate(() => {
      for (const [href, option] of [['/reserve/'], ['/account/'], ['https://other.test/ai/'],
        ['/korean/?from=mail'], ['/studio/#film'], ['/shift/solio/', 'download'], ['/ai/', 'target']]) {
        const a = document.createElement('a');
        a.href = href;
        if (option) a.setAttribute(option, '_blank');
        document.body.append(a);
        a.focus();
      }
    });
    await page.waitForTimeout(350);
    assert.ok(seen.every(({ url }) => url.startsWith(origin + '/') && !/reserve|account|[?#]|shift\/solio|\/ai\//.test(url)));
    assert.deepEqual(errors, []);
  });

  await t.test('데이터 절약 중이거나 느린 연결에서는 미리 받지 않는다', async t => {
    await Promise.all([{ saveData: true }, { effectiveType: '3g' }].map(async network => {
      const { page, seen, errors } = await visit(t, { network });
      await page.locator('#gnb a[href="/shift/"]').hover();
      await page.evaluate(() => window.runIdle?.());
      await page.waitForTimeout(300);
      assert.deepEqual(seen, []);
      assert.deepEqual(errors, []);
    }));
  });

  await t.test('손가락으로 화면을 스크롤할 때 링크를 미리 읽지 않는다', async t => {
    const { page, seen, errors } = await visit(t);
    const link = page.locator('#gnb a[href="/founder/"]');
    for (const type of ['pointerdown', 'pointercancel']) {
      await link.dispatchEvent(type, { pointerType: 'touch', bubbles: true });
    }
    await page.waitForTimeout(160);
    assert.deepEqual(seen, []);
    const ready = page.waitForRequest(origin + '/founder/');
    for (const type of ['pointerdown', 'pointerup']) {
      await link.dispatchEvent(type, { pointerType: 'touch', bubbles: true });
    }
    await ready;
    assert.deepEqual(errors, []);
  });

  await t.test('스타일을 받지 못하면 다음에 링크를 선택했을 때만 다시 시도한다', async t => {
    const { page, seen, errors } = await visit(t, { retryStyle: true });
    const link = page.locator('#gnb a[href="/shift/"]');
    const css = req => req.url().includes('/divisions.css');
    const failed = page.waitForEvent('requestfailed', css);
    await link.focus();
    await failed;
    await page.locator('#gnb a[href="/founder/"]').focus();
    await page.waitForTimeout(180);
    const attempts = () => seen.filter(entry => entry.url.includes('/divisions.css')).length;
    assert.equal(attempts(), 1);
    const retry = page.waitForResponse(css);
    await link.focus();
    await retry;
    assert.equal(attempts(), 2);
    assert.deepEqual(errors, []);
  });

  await t.test('미리 받기에 실패해도 기본 링크와 뒤로가기가 동작한다', async t => {
    const { page, seen, errors } = await visit(t, { fail: true });
    const a = page.locator('#gnb a[href="/shift/"]');
    await a.focus();
    await a.hover();
    await page.waitForTimeout(260);
    assert.ok(seen.some(entry => entry.url === origin + '/shift/'));
    await a.click();
    await page.waitForURL(origin + '/shift/');
    await page.goBack();
    assert.equal(page.url(), origin + '/');
    assert.deepEqual(errors, []);
  });
});

