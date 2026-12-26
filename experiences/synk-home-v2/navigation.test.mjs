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
      if (retryStyle && url.pathname.endsWith('/v13/shift.css')) {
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
      const ready = page.waitForRequest(req => req.resourceType() === 'fetch' && req.url().includes('/assets/v13/shift.css'), { timeout: 5000 });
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
        // 홈은 전용 스타일만 쓰므로, 다음 쪽이 쓰는 스타일(두 사업부와 솔리오 쪽의 공통 pages.css 등)도 이때 함께 받아 둔다
        assert.match(css, /^\/assets\/v13\/(?:pages|shift|apps|first)\.css(?:\?v=[\w-]+)?$/);
        assert.ok(html.includes('href="' + css + '"'));
      }
      assert.equal(page.url(), origin + start);
      assert.deepEqual(errors, []);
    }
  });

  await t.test('SHIFT에서 실제 하위 링크와 버전이 있는 솔리오 CSS를 찾는다', async t => {
    const { page, seen, errors } = await visit(t, { start: '/shift/' });
    // CSS 요청과 문서 수신 순서는 정해져 있지 않다. 각 문서가 route를 지난 뒤 횟수를 센다.
    const paths = ['/shift/solio/', '/shift/motif/', '/ai/'];
    const [css] = await Promise.all([
      page.waitForRequest(req => req.resourceType() === 'fetch' && req.url().includes('/assets/v13/solio.css')),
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
    const css = req => req.url().includes('/v13/shift.css');
    const failed = page.waitForEvent('requestfailed', css);
    await link.focus();
    await failed;
    await page.locator('#gnb a[href="/founder/"]').focus();
    await page.waitForTimeout(180);
    const attempts = () => seen.filter(entry => entry.url.includes('/v13/shift.css')).length;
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

  await t.test('상세 쪽 다섯의 차례 띠는 본문에서 붙어 있다가 맨 아래 네 칸에 닿으면 비켜 주고, 올라가면 돌아온다', async t => {
    for (const start of ['/studio/', '/ai/', '/shift/solio/', '/en/studio/', '/en/ai/']) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      page.setDefaultTimeout(20000);
      t.after(() => page.close());
      await page.route('**/*', route => {
        const request = route.request(), url = new URL(request.url());
        if (request.isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: source(url.pathname.slice(1) + 'index.html') });
        const css = url.pathname.endsWith('.css');
        if (url.origin !== origin || !(css || url.pathname === '/assets/v13/pagenav.js')) return route.abort();
        return route.fulfill({ contentType: css ? 'text/css' : 'text/javascript', body: source(url.pathname.slice(1)) });
      });
      await page.goto(origin + start, { waitUntil: 'domcontentloaded' });
      // 바닥글의 위 끝을 화면 위에서 gap만큼 떨어진 자리에 놓고, 띠가 바라는 상태가 될 때까지 기다린다
      const put = (gap, on) => page.waitForFunction(([gap, on]) => {
        const end = document.querySelector('footer.end').getBoundingClientRect().top;
        if (Math.abs(end - gap) > 1) scrollBy({ top: end - gap, behavior: 'instant' });
        return Math.abs(end - gap) <= 1 && document.querySelector('.pnav').classList.contains('on') === on;
      }, [gap, on]);
      await put(400, true);
      await put(0, false);
      await put(400, true);
    }
  });

  await t.test('휴대폰 글자를 1.3배로 키운 손님에게도 큰 문장이 화면 안에 서고, 크기를 되돌리면 처음 모습으로 돌아온다', async t => {
    const type = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', woff2: 'font/woff2' };
    const starts = ['/', '/shift/', '/entertainment/', '/entertainment/artist/', '/entertainment/contents/', '/founder/', '/study-abroad/', '/404.html'].flatMap(s => s === '/404.html' ? [s] : [s, '/en' + s]);
    const look = async start => {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
      page.setDefaultTimeout(20000);
      t.after(() => page.close());
      // 안드로이드의 글자 크기 설정과 같은 일을 하는 규칙을 문서가 열리자마자 넣는다
      await page.addInitScript(() => new MutationObserver((_, seen) => {
        if (!document.documentElement) return;
        seen.disconnect();
        const style = document.createElement('style');
        style.id = 'big-text';
        style.textContent = 'html{-webkit-text-size-adjust:130%!important;text-size-adjust:130%!important}';
        document.documentElement.append(style);
      }).observe(document, { childList: true }));
      await page.route('**/*', route => {
        const url = new URL(route.request().url()), name = url.pathname.slice(1) + (url.pathname.endsWith('/') ? 'index.html' : '');
        const kind = type[name.split('.').pop()], file = new URL(name, root);
        if (url.origin !== origin || !kind || (name.endsWith('.js') && !name.endsWith('/textscale.js')) || !fs.existsSync(file)) return route.abort();
        return route.fulfill({ contentType: kind, body: fs.readFileSync(file) });
      });
      await page.goto(origin + start);
      const seen = await page.evaluate(async () => {
        await document.fonts.ready;
        const box = node => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect(); };
        const cut = [], walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode, el = node.parentElement;
          if (!node.data.trim() || el.closest('.vh,.sr,script,style,noscript,dialog,[hidden]') || !el.checkVisibility({ visibilityProperty: true })) continue;
          const { left, right, width } = box(node);
          if (width <= 1 || left >= innerWidth || right <= innerWidth + 2) continue;
          // 옆으로 미는 칸의 다음 카드는 잘린 글이 아니다
          let up = el;
          while (up && !/auto|scroll/.test(getComputedStyle(up).overflowX)) up = up.parentElement;
          if (!up) cut.push(node.data.trim().slice(0, 20));
        }
        const what = document.querySelector('.duo .top .what'), lang = document.querySelector('.duo .top .lang');
        const a = what && box(what), b = lang && box(lang);
        return { cut, over: !!a && a.right > b.left && a.bottom > b.top && b.bottom > a.top, scale: document.documentElement.style.getPropertyValue('--tz') };
      });
      assert.ok(seen.scale > 1.25, start + ' 글자를 키운 화면이 흉내 나지 않았다: ' + seen.scale);
      assert.deepEqual(seen.cut, [], start + ' 화면 밖으로 나간 글');
      assert.equal(seen.over, false, start + ' 소개 한 줄이 말 고르기와 겹친다');
      await page.evaluate(() => document.getElementById('big-text').remove());
      await page.waitForFunction(() => !document.documentElement.style.getPropertyValue('--tz'));
      await page.close();
    };
    while (starts.length) await Promise.all(starts.splice(0, 4).map(look));
  });
});
