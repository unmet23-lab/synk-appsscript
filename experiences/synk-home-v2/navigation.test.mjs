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

  await t.test('강의 쪽 「회사의 하루」는 재생을 불러야 영상을 받는 아이폰에서도 시작해 하루를 한 바퀴 돈다', async t => {
    // 낮, 자정 바로 앞, 자정 바로 뒤. 마지막 것은 그림을 처음 한 번씩 받지 못한다
    for (const [start, minute, broken] of [['/ai/', 735, false], ['/en/ai/', 1435, false], ['/ai/', 5, true]]) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      page.setDefaultTimeout(20000);
      t.after(() => page.close());
      // 가짜 영상: 재생을 부르기 전에는 아무것도 받지 않고, 자리를 옮기는 사이에 앞 장(0.04초)이 한 번 스치고, 끝에 닿으면 되풀이하지 않고 멎는다
      await page.addInitScript(minute => {
        Date.now = () => Date.UTC(2026, 11, 26, -9, minute);
        const V = HTMLVideoElement.prototype, S = new WeakMap(), of = v => S.get(v) || (S.set(v, { t: 0, paused: true, ready: 0, seeking: false, rate: 1, calls: [] }), S.get(v));
        const put = (name, get, set) => Object.defineProperty(V, name, { configurable: true, get() { return get(of(this)); }, set(x) { set && set(of(this), x, this); } });
        const frame = (v, t) => { const s = of(v), c = s.calls; s.calls = []; c.forEach(f => f(0, { mediaTime: t })); };
        put('src', s => s.src || '', (s, x) => { s.src = x; s.ready = 0; });
        put('paused', s => s.paused); put('readyState', s => s.ready); put('seeking', s => s.seeking); put('error', () => null);
        put('playbackRate', s => s.rate, (s, x) => { s.rate = x; });
        put('currentTime', s => s.t, (s, x, v) => { s.seeking = true; frame(v, 0.04); setTimeout(() => { s.t = x; s.seeking = false; v.dispatchEvent(new Event('seeked')); }, 40); });
        V.requestVideoFrameCallback = function (f) { of(this).calls.push(f); return 1; };
        V.pause = function () { const s = of(this); clearInterval(s.run); if (!s.paused) { s.paused = true; setTimeout(() => this.dispatchEvent(new Event('pause')), 0); } };
        V.play = function () {
          const s = of(this);
          if (s.paused) {
            s.paused = false; clearInterval(s.run);
            s.run = setInterval(() => { if (s.seeking) return; s.t += 0.12; if (s.t >= 5.99) { s.t = 0; this.pause(); return; } frame(this, s.t); }, 30);
          }
          return new Promise(ok => setTimeout(() => { s.ready = 4; ok(); }, 60));
        };
        window.seenTimes = [];
      }, minute);
      const asked = new Set();
      await page.route('**/*', route => {
        const request = route.request(), url = new URL(request.url());
        if (request.isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: source(url.pathname.slice(1) + 'index.html') });
        const css = url.pathname.endsWith('.css');
        if (broken && url.pathname.endsWith('.webp') && !asked.has(url.pathname)) { asked.add(url.pathname); return route.fulfill({ status: 503, headers: { 'Cache-Control': 'no-store' } }); }
        if (/\/a[-\d]*day\/|\.webp$/.test(url.pathname) && url.origin !== origin) return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>' });
        if (url.origin !== origin || !(css || url.pathname === '/assets/v13/ai.js')) return route.abort();
        return route.fulfill({ contentType: css ? 'text/css' : 'text/javascript', body: source(url.pathname.slice(1)) });
      });
      await page.goto(origin + start, { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => {
        const clock = document.querySelector('.wall .cap time'), film = document.querySelector('.wall .sky video');
        new MutationObserver(() => { if (film.classList.contains('on')) window.seenTimes.push(clock.textContent); }).observe(clock, { childList: true, characterData: true, subtree: true });
        new MutationObserver(() => { if (film.classList.contains('on')) window.firstSlot ??= document.querySelector('.wall input').value; }).observe(film, { attributes: true, attributeFilter: ['class'] });
        document.querySelector('.wall').scrollIntoView({ block: 'center', behavior: 'instant' });
      });
      // 영상이 드러났다가, 하루를 다 돌고 지금 시각의 그림으로 돌아온다
      await page.waitForFunction(() => document.querySelector('.wall .sky video').classList.contains('on'));
      await page.waitForFunction(() => document.querySelector('.wall .sky video').paused && document.querySelector('.wall .sky img.now').naturalWidth > 0 && !document.querySelector('.wall .sky video').classList.contains('on'));
      assert.equal(+(await page.evaluate(() => window.firstSlot)), Math.floor(minute / 10), `${start}: 지금 시각의 칸에서 떠나지 않았다`);
      assert.equal(await page.evaluate(() => document.querySelector('.wall .cap time').textContent), String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0'), `${start}: 지금 시각으로 돌아오지 않았다`);
      const hours = new Set((await page.evaluate(() => window.seenTimes)).map(x => +x.slice(0, 2)));
      assert.ok(hours.size >= 20, `${start}: 하루의 스물네 시간 가운데 ${hours.size}시간만 지나갔다`);
    }
  });

  await t.test('강의 쪽의 붙어 내려오는 사진은 안내 줄을 덮지 않고, 영어 휴대폰의 「지금으로」는 긴 이름과 다른 줄에 선다', async t => {
    for (const [start, width, height] of [['/ai/', 1440, 900], ['/en/ai/', 1440, 900], ['/en/ai/', 390, 844]]) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
      t.after(() => page.close());
      await page.route('**/*', route => {
        const request = route.request(), url = new URL(request.url());
        if (request.isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: source(url.pathname.slice(1) + 'index.html') });
        const css = url.pathname.endsWith('.css');
        if (url.origin !== origin || !(css || url.pathname === '/assets/v13/ai.js')) return route.abort();
        return route.fulfill({ contentType: css ? 'text/css' : 'text/javascript', body: source(url.pathname.slice(1)) });
      });
      await page.goto(origin + start, { waitUntil: 'load' });
      const seen = await page.evaluate(() => {
        const note = document.querySelector('#curriculum .ex');
        note.scrollIntoView({ block: 'center', behavior: 'instant' });
        const box = note.getBoundingClientRect(), top = document.elementFromPoint(box.left + 60, box.top + box.height / 2);
        const bar = document.querySelector('.wall input');
        bar.value = 6; bar.dispatchEvent(new Event('input', { bubbles: true }));
        const name = document.querySelector('.wall .cap b').getBoundingClientRect(), back = document.querySelector('.wall .back').getBoundingClientRect();
        return { note: top === note, apart: back.height > 0 && (back.bottom <= name.top + 1 || back.left >= name.right) };
      });
      assert.ok(seen.note, `${start} ${width}: 안내 줄이 사진에 가려졌다`);
      assert.ok(seen.apart, `${start} ${width}: 단추가 일의 이름과 겹친다`);
    }
  });
});
