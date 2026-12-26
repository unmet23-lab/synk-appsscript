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

test('「SYNK LEVEL」 단추는 한국어 앱(/level/)을 열고, 드라마로 말하는 체험(/world/)은 앱 이름으로 부르지 않는다', () => {
  const 말 = html => html.replace(/<i\b[^>]*>.*?<\/i>/gs, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const 어긋남 = [];
  let 본것 = 0;
  for (const 쪽 of fs.readdirSync(root, { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => f.endsWith('index.html'))) {
    for (const [, 곳, 안] of source(쪽).matchAll(/<a\b[^>]*href="(?:https:\/\/synk\.im)?(\/(?:level|world)\/[^"]*)"[^>]*>(.*?)<\/a>/gs)) {
      const 이름 = 말(안);
      본것++;
      if (이름 === 'SYNK LEVEL' ? !곳.startsWith('/level/') : /^(?:Try )?SYNK LEVEL (?:말하기|회화 체험|speaking)$/.test(이름)) 어긋남.push(`${쪽}: ${이름} → ${곳}`);
    }
  }
  assert.ok(본것 > 10, `단추를 ${본것}개만 찾았다`);
  assert.deepEqual(어긋남, []);
});

test('화면에 들어왔는지 지켜보는 자리는, 알림이 겹쳐 오면 마지막 것을 지금 모습으로 읽는다', () => {
  const 쪽들 = fs.readdirSync(root, { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => /\.(?:html|m?js)$/.test(f));
  assert.deepEqual(쪽들.filter(f => /IntersectionObserver\(\s*\(\[/.test(source(f))), [], '첫 알림만 꺼내 쓰면, 바쁜 화면에서 「멀다」와 「가깝다」가 겹쳐 왔을 때 옛것만 읽고 그림이나 움직임이 끝내 오지 않는다');
});

// 브라우저 하나로 여러 화면을 이어 보는 묶음이라 다 더하면 2분을 넘는다. 시험마다 거는 120초 제한에 걸리지 않게 묶음에 제 시간을 준다
test('홈페이지 이동 준비', { timeout: 360_000 }, async t => {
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

  await t.test('글자를 1.5배로 키운 짧은 휴대폰에서 SHIFT 모티프 칸은 글만큼 길어져 두 문장과 이름표, 단추가 겹치지 않는다', async t => {
    const type = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', woff2: 'font/woff2' };
    await Promise.all(['/shift/', '/en/shift/'].map(async start => {
      const page = await browser.newPage({ viewport: { width: 360, height: 600 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
      page.setDefaultTimeout(20000);
      t.after(() => page.close());
      await page.route('**/*', route => {
        const url = new URL(route.request().url()), name = url.pathname.slice(1) + (url.pathname.endsWith('/') ? 'index.html' : '');
        const kind = type[name.split('.').pop()], file = new URL(name, root);
        if (url.origin !== origin || !kind || (name.endsWith('.js') && !name.endsWith('/textscale.js')) || !fs.existsSync(file)) return route.abort();
        return route.fulfill({ contentType: kind, body: fs.readFileSync(file) });
      });
      await page.goto(origin + start);
      const gaps = () => page.evaluate(async () => {
        await document.fonts.ready;
        const box = document.querySelector('.motif'), at = q => box.querySelector(q).getBoundingClientRect(), end = box.getBoundingClientRect().bottom;
        return [at('.two').top - at('.hd p').bottom, at('.pick .fact').top - at('.two').bottom, end - at('.pick button:last-child').bottom].map(Math.round);
      });
      const before = await gaps();
      assert.ok(Math.min(...before) >= 0, start + ' 키우지 않은 화면 ' + before);
      await page.evaluate(() => document.documentElement.append(Object.assign(document.createElement('style'), { textContent: 'html{-webkit-text-size-adjust:150%!important;text-size-adjust:150%!important}' })));
      await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--tz') > 1.4);
      const big = await gaps();
      assert.ok(big[0] >= 20 && big[1] >= 20 && big[2] >= 0, start + ' 문장과 설명, 문장과 이름표, 단추와 칸 바닥 사이 ' + big);
    }));
  });

  await t.test('강의 쪽 「회사의 하루」는 재생을 불러야 영상을 받는 아이폰에서도 시작해 하루를 한 바퀴 돈다', async t => {
    // 낮, 자정 바로 앞, 자정 바로 뒤(그림을 처음 한 번씩 받지 못한다), 도는 사이에 영상이 말없이 끊긴 때,
    // 가려 둔 영상의 장을 알려 주지 않는 브라우저, 떠날 칸의 장 알림을 놓치고 재생 위치도 알려 주지 않는 때,
    // 장 알림이 반 바퀴 넘게 빈 때, 도는 사이에 기기를 돌린 때
    for (const [start, minute, how] of [['/ai/', 735], ['/en/ai/', 1435], ['/ai/', 5, 'noPicture'], ['/ai/', 735, 'cut'], ['/en/ai/', 245, 'quiet'], ['/ai/', 930, 'late'], ['/ai/', 65, 'gap'], ['/ai/', 735, 'turn']]) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      page.setDefaultTimeout(20000);
      t.after(() => page.close());
      // 가짜 영상: 재생을 부르기 전에는 아무것도 받지 않고, 자리를 옮기는 사이에 앞 장(0.04초)이 한 번 스치고, 끝에 닿으면 되풀이하지 않고 멎는다
      await page.addInitScript(({ minute, how }) => {
        Date.now = () => Date.UTC(2026, 11, 26, -9, minute);
        const V = HTMLVideoElement.prototype, S = new WeakMap(), of = v => S.get(v) || (S.set(v, { t: 0, paused: true, ready: 0, seeking: false, rate: 1, calls: [] }), S.get(v));
        const put = (name, get, set) => Object.defineProperty(V, name, { configurable: true, get() { return get(of(this)); }, set(x) { set && set(of(this), x, this); } });
        const frame = (v, t) => { const s = of(v), c = s.calls; s.calls = []; c.forEach(f => f(0, { mediaTime: t })); };
        put('src', s => s.src || '', (s, x) => { s.src = x; s.ready = 0; });
        put('paused', s => s.paused); put('readyState', s => s.ready); put('seeking', s => s.seeking); put('error', () => null);
        put('playbackRate', s => s.rate, (s, x) => { s.rate = x; });
        put('currentTime', s => s.t, (s, x, v) => { s.t = x; s.seeking = true; frame(v, 0.04); setTimeout(() => { s.seeking = false; v.dispatchEvent(new Event('seeked')); }, 40); });
        V.requestVideoFrameCallback = function (f) { of(this).calls.push(f); return 1; };
        V.pause = function () { const s = of(this); clearInterval(s.run); if (!s.paused) { s.paused = true; setTimeout(() => this.dispatchEvent(new Event('pause')), 0); } };
        V.play = function () {
          const s = of(this);
          if (s.paused) {
            s.paused = false; clearInterval(s.run);
            s.run = setInterval(() => {
              if (s.seeking) return;
              s.t += 0.12; s.n = (s.n || 0) + 1;
              if (s.t >= 5.99) { s.t = 0; this.pause(); return; }
              if (!(how === 'quiet' && !this.classList.contains('on') || how === 'gap' && s.t > 1 && s.t < 4.5)) frame(this, s.t);
              if (how !== 'late' && s.n % 2 === 0) this.dispatchEvent(new Event('timeupdate'));
            }, 30);
          }
          return new Promise(ok => setTimeout(() => { s.ready = 4; ok(); }, 60));
        };
        window.cutFilm = v => clearInterval(of(v).run);
        window.seenTimes = [];
      }, { minute, how });
      const asked = new Set();
      await page.route('**/*', route => {
        const request = route.request(), url = new URL(request.url());
        if (request.isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: source(url.pathname.slice(1) + 'index.html') });
        const css = url.pathname.endsWith('.css');
        if (how === 'noPicture' && url.pathname.endsWith('.webp') && !asked.has(url.pathname)) { asked.add(url.pathname); return route.fulfill({ status: 503, headers: { 'Cache-Control': 'no-store' } }); }
        if (/\/a[-\d]*day\/|\.webp$/.test(url.pathname) && url.origin !== origin) return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>' });
        if (url.origin !== origin || !(css || url.pathname === '/assets/v13/ai.js')) return route.abort();
        return route.fulfill({ contentType: css ? 'text/css' : 'text/javascript', body: source(url.pathname.slice(1)) });
      });
      await page.goto(origin + start, { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => {
        const clock = document.querySelector('.wall .cap time'), film = document.querySelector('.wall .sky video');
        new MutationObserver(() => { if (film.classList.contains('on')) window.seenTimes.push(clock.textContent); }).observe(clock, { childList: true, characterData: true, subtree: true });
        new MutationObserver(() => { if (film.classList.contains('on')) window.firstSlot ??= [+document.querySelector('.wall input').value, Math.floor(film.currentTime * 24)].join(); }).observe(film, { attributes: true, attributeFilter: ['class'] });
        document.querySelector('.wall').scrollIntoView({ block: 'center', behavior: 'instant' });
      });
      // 영상이 드러났다가, 하루를 다 돌고 지금 시각의 그림으로 돌아온다
      await page.waitForFunction(() => document.querySelector('.wall .sky video').classList.contains('on'));
      if (how === 'cut') {
        await page.waitForFunction(() => window.seenTimes.length > 6);
        await page.evaluate(() => window.cutFilm(document.querySelector('.wall .sky video')));
      }
      if (how === 'turn') {
        // 처음 몇 시간만 보고 돌렸으니 새 비율의 영상으로 다시 돈다
        await page.waitForFunction(() => window.seenTimes.length > 4);
        await page.setViewportSize({ width: 844, height: 390 });
        await page.evaluate(() => document.querySelector('.wall').scrollIntoView({ block: 'center', behavior: 'instant' }));
        await page.waitForFunction(() => window.seenTimes.length > 20);
      }
      await page.waitForFunction(() => document.querySelector('.wall .sky video').paused && document.querySelector('.wall .sky img.now').naturalWidth > 0 && !document.querySelector('.wall .sky video').classList.contains('on'));
      assert.equal(await page.evaluate(() => window.firstSlot), [Math.floor(minute / 10), Math.floor(minute / 10)].join(), `${start} ${how || ''}: 지금 시각의 칸에서 떠나지 않았다`);
      assert.equal(await page.evaluate(() => document.querySelector('.wall .cap time').textContent), String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0'), `${start} ${how || ''}: 지금 시각으로 돌아오지 않았다`);
      if (how === 'cut') continue;
      const hours = new Set((await page.evaluate(() => window.seenTimes)).map(x => +x.slice(0, 2)));
      assert.ok(hours.size >= 20, `${start} ${how || ''}: 하루의 스물네 시간 가운데 ${hours.size}시간만 지나갔다`);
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

  await t.test('스튜디오의 무료 초안에서 먼저 고른 칸은, 뒤늦게 시작하려는 자동 시연에 지워지지 않는다', async t => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(20000);
    t.after(() => page.close());
    await page.route('**/*', route => {
      const request = route.request(), url = new URL(request.url()), css = url.pathname.endsWith('.css');
      if (request.isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: source(url.pathname.slice(1) + 'index.html') });
      if (url.origin !== origin || !(css || url.pathname === '/assets/v13/studio.js')) return route.abort();
      return route.fulfill({ contentType: css ? 'text/css' : 'text/javascript', body: source(url.pathname.slice(1)) });
    });
    for (const [how, press, want] of [['칸', '.cells [data-c="3"]', '3'], ['소리', '.sound', '5']]) {
      await page.goto(origin + '/studio/', { waitUntil: 'domcontentloaded' });
      // 초안에 닿자마자, 화면에 들어왔다는 알림보다 먼저 누른다
      assert.deepEqual(await page.evaluate(async press => {
        const draft = document.querySelector('.draft'), on = () => draft.querySelector('.cells .on')?.dataset.c;
        draft.scrollIntoView({ block: 'center', behavior: 'instant' }); draft.querySelector(press).click();
        const first = on(); await new Promise(ok => setTimeout(ok, 700));
        return [first, on(), draft.querySelector('.cells').classList.contains('wait')];
      }, press), [want, want, false], `${how}: 고른 것이 자동 시연에 지워졌다`);
    }
  });

  await t.test('하루의 눈금은 누른 자리의 시각을 고르고, 뒤로 돌아와도 보이는 시각과 어긋나지 않는다', async t => {
    for (const [start, width, height] of [['/ai/', 390, 664], ['/en/ai/', 1440, 900]]) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
      await page.clock.setFixedTime(new Date('2026-12-26T12:00:00+09:00'));     // 밤 23시 50분부터는 지금이 마지막 칸이라, 「끝으로」를 눌러도 고른 것이 되지 않는다
      page.setDefaultTimeout(20000);
      t.after(() => page.close());
      await page.route('**/*', route => {
        const request = route.request(), url = new URL(request.url());
        if (request.isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: source(url.pathname.slice(1) + 'index.html') });
        const css = url.pathname.endsWith('.css');
        if (url.origin !== origin || !(css || url.pathname === '/assets/v13/ai.js')) return route.abort();
        return route.fulfill({ contentType: css ? 'text/css' : 'text/javascript', body: source(url.pathname.slice(1)) });
      });
      await page.goto(origin + start, { waitUntil: 'load' });
      const bar = page.locator('.wall input');
      await bar.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const marks = await page.evaluate(() => [...document.querySelectorAll('.wall .ticks i')].map(i => { const r = i.getBoundingClientRect(); return [Math.floor(+i.dataset.t / 10), r.left + r.width / 2, r.top + r.height / 2]; }));
      assert.ok(marks.length > 20);
      for (const [slot, x, y] of marks) {
        await page.mouse.click(x, y);
        assert.equal(+(await bar.inputValue()), slot, `${start} ${width}: 눌러 고른 시각이 눈금과 다르다`);
      }
      // 아이폰은 줄을 눌러도 값을 옮겨 주지 않고 손가락 신호만 보낸다. 쪽을 밀다가 뗀 손가락에는 시각이 그대로다
      const finger = (slot, dy) => bar.evaluate((el, [slot, dy]) => {
        const r = document.querySelector('.wall .day').getBoundingClientRect(), at = { bubbles: true, pointerType: 'touch', clientX: r.left + r.width * slot / 144 };
        el.dispatchEvent(new PointerEvent('pointerdown', { ...at, clientY: r.top + 20 })); el.dispatchEvent(new PointerEvent('pointerup', { ...at, clientY: r.top + 20 + dy }));
        return +el.value;
      }, [slot, dy]);
      assert.equal(await finger(30, 0), 30, `${start} ${width}: 손가락으로 누른 시각이 골라지지 않는다`);
      assert.equal(await finger(100, -60), 30, `${start} ${width}: 쪽을 미는 손가락에 시각이 바뀐다`);
      await bar.press('End');
      await page.goto(origin + (start === '/ai/' ? '/en/ai/' : '/ai/'), { waitUntil: 'load' });
      await page.goBack({ waitUntil: 'load' });
      const [value, clock] = await page.evaluate(() => [+document.querySelector('.wall input').value, document.querySelector('.wall .cap time').textContent]);
      assert.equal(value, Math.floor((+clock.slice(0, 2) * 60 + +clock.slice(3)) / 10), `${start} ${width}: 뒤로 돌아오니 눈금이 ${clock}과 다른 자리에 있다`);
      // 사파리는 간직해 둔 쪽으로 돌아올 때 눈금 값만 한 박자 늦게 처음으로 되돌린다
      await bar.press('End');
      assert.equal(await page.evaluate(async () => {
        const bar = document.querySelector('.wall input');
        setTimeout(() => { bar.value = 0; }); dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        await new Promise(ok => setTimeout(ok, 400));
        return bar.value + '칸 ' + document.querySelector('.wall .cap time').textContent;
      }), '143칸 23:50', `${start} ${width}: 사파리에서 돌아오니 눈금만 처음으로 갔다`);
    }
  });

  await t.test('솔리오 소개는 달을 누르면 그달의 날짜와 예상 금액을 보이고, 홍보 밑그림을 닫으면 단추로 돌아온다', async t => {
    const dues = {
      1: '1월 25일까지 142만 원 부가세', 2: '2월 낼 세금 없음 다음 납부까지 여유 있습니다.', 3: '3월 낼 세금 없음 다음 납부까지 여유 있습니다.',
      4: '4월 26일까지 92만 원 부가세 예정고지', 5: '5월 31일까지 323만 원 종합소득세와 지방소득세', 6: '6월 낼 세금 없음 다음 납부까지 여유 있습니다.',
      7: '7월 26일까지 아직 계산 전 부가세', 8: '8월 낼 세금 없음 다음 납부까지 여유 있습니다.', 9: '9월 낼 세금 없음 다음 납부까지 여유 있습니다.',
      10: '10월 25일까지 아직 계산 전 부가세 예정고지', 11: '11월 30일까지 147만 원 종합소득세 중간예납', 12: '12월 낼 세금 없음 다음 납부까지 여유 있습니다.',
    };
    // 동전이 다 쌓인 뒤에 고르는 손님, 쌓이는 도중에 다른 달이나 짚고 있던 1월을 누르는 손님, 동전 그림을 기다리는 동안 5월을 누르는 손님, 보는 도중에 움직임 줄이기를 켠 손님, 그림을 받지 못한 손님
    const early = { other: 11, same: 1 };
    for (const [width, height, how] of [[1440, 900, ''], [390, 664, ''], [820, 1106, ''], [390, 664, 'other'], [1440, 900, 'same'], [390, 664, 'waiting'], [1440, 900, 'calm'], [1440, 900, 'noPicture']]) {
      let asked = 0, offline = how === 'noPicture', coins;     // 15초 시안을 받으러 간 횟수, 그림이 끊긴 동안, 늦게 오는 동전 그림
      const late = new Promise(done => { coins = done; });
      const tag = `${width} ${how}`, page = await browser.newPage({ viewport: { width, height } });
      page.setDefaultTimeout(20000);
      t.after(() => page.close());
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      // 세운 태블릿에서는 바쁜 화면처럼 「가깝다」 앞에 밀려 있던 「멀다」를 붙여 한 묶음으로 건넨다. 동전 그림 둘이 브라우저가 미리 받는 거리(1250px) 밖이라, 첫 알림만 읽으면 끝내 오지 않는다
      if (width === 820) await page.addInitScript(() => {
        const Watch = IntersectionObserver;
        window.IntersectionObserver = class extends Watch {
          constructor(tell, options) { super((es, io) => tell(es.flatMap(e => e.isIntersecting ? [{ target: e.target, isIntersecting: false, intersectionRatio: 0 }, e] : [e]), io), options); }
        };
      });
      await page.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url()), css = url.pathname.endsWith('.css');
        if (request.isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: source(url.pathname.slice(1) + 'index.html') });
        if (url.pathname.endsWith('/draft.mp4')) asked++;
        if (url.origin !== origin) return route.abort();
        if (css || url.pathname === '/assets/v13/solio-story.js') return route.fulfill({ contentType: css ? 'text/css' : 'text/javascript', body: source(url.pathname.slice(1)) });
        if (url.pathname.endsWith('.woff2')) return route.fulfill({ contentType: 'font/woff2', body: fs.readFileSync(new URL(url.pathname.slice(1), root)) });
        if (how === 'waiting' && url.pathname.includes('/year-bare')) await late;
        if (/\/solio-story\/.+\.webp$/.test(url.pathname) && !offline) return route.fulfill({ contentType: 'image/webp', body: fs.readFileSync(new URL(url.pathname.slice(1), root)) });
        return route.abort();
      });
      await page.goto(origin + '/shift/solio/', { waitUntil: 'domcontentloaded' });
      const wall = () => page.evaluate(() => ['[data-by]', '.y-won', '[data-tax]'].map(q => document.querySelector('.year .wall ' + q).textContent).join(' '));
      const read = month => page.waitForFunction(want => ['[data-by]', '.y-won', '[data-tax]'].map(q => document.querySelector('.year .wall ' + q).textContent).join(' ') === want, dues[month], { timeout: 4000 })
        .catch(async () => assert.fail(`${tag}: ${month}월을 골랐는데 벽에는 「${await wall()}」`));
      // 달 조각의 가운데를 정말로 누른다. 유주나 말풍선이 덮고 있으면 다른 것이 눌린다
      const pick = async month => {
        const [x, y] = await page.evaluate(m => { const r = document.querySelector(`.mon input[value="${m}"]`).getBoundingClientRect(); return [r.left + r.width / 2, r.bottom - 12]; }, month);
        await page.mouse.click(x, y);
        assert.equal(await page.evaluate(() => document.querySelector('.mon input:checked').value), String(month), `${tag}: ${month}월 조각이 눌리지 않는다`);
      };
      // 손님처럼 그 앞에서부터 내려온다. 장면에 닿기 전에 그림을 다 받는다
      await page.evaluate(async () => { await document.fonts.ready; scrollTo({ top: document.querySelector('.year').getBoundingClientRect().top + scrollY - innerHeight * 1.5, behavior: 'instant' }); });
      if (how !== 'noPicture') await page.waitForFunction(n => [...document.querySelectorAll('.year .stage img')].slice(0, n).every(i => i.complete && i.naturalWidth), how === 'waiting' ? 1 : 99);
      if (how === 'calm') await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.evaluate(() => document.querySelector('.year .stage').scrollIntoView({ block: 'center', behavior: 'instant' }));
      if (how === 'waiting') {                                 // 처음부터 5월이 골라져 있어 눌러도 값은 그대로다. 그래도 고른 것으로 쳐서 움직임을 시작하지 않는다
        await pick(5); coins();
        const seen = await page.evaluate(async () => { const months = new Set(), end = performance.now() + 2600; while (performance.now() < end) { months.add(document.querySelector('.mon input:checked').value); await new Promise(requestAnimationFrame); } return [...months]; });
        assert.deepEqual(seen, ['5'], `${tag}: 5월을 누른 뒤에 지나간 달`);
        continue;
      }
      if (early[how]) {
        await page.waitForFunction(() => document.querySelector('.year').classList.contains('begun'));
        await pick(early[how]);
        await page.waitForTimeout(3200);                       // 1월, 4월, 5월을 차례로 짚던 움직임이 다시 5월로 데려가면 안 된다
        await read(early[how]);
        continue;
      }
      await page.waitForFunction(() => !document.querySelector('.year').classList.contains('wait'));
      assert.equal(await page.evaluate(() => document.querySelector('.year').classList.contains('begun')), !how, `${tag}: 동전을 쌓는 움직임`);
      await read(5);
      if (how === 'calm') continue;
      for (const month of [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 5]) {
        await pick(month); await read(month);
        // 유주의 말풍선이 다른 달의 금액을 덮지 않는다
        await page.waitForFunction(() => document.querySelector('.year .talk').classList.contains('say-it'));
        assert.deepEqual(await page.evaluate(() => {
          const talk = document.querySelector('.year .talk'); talk.getAnimations().forEach(a => a.finish());
          const a = talk.getBoundingClientRect();
          return [...document.querySelectorAll('.mon:not(:has(input:checked)) b')].filter(x => { const b = x.getBoundingClientRect(); return b.width && Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top); }).map(x => x.textContent);
        }), [], `${tag}: ${month}월을 고르면 말풍선이 덮는 금액`);
      }
      if (width === 1440 && !how) {                            // 세는 도중에 멈추면 바로 끝난 금액으로 선다
        await pick(2); await pick(5); await page.waitForTimeout(120);
        await page.locator('.year .pause').click();
        assert.deepEqual(await page.evaluate(() => [document.querySelector('.y-won').textContent, document.querySelector('.bare[data-m="5"]').getAnimations().length]), ['323만 원', 0], `${tag}: 멈춘 뒤의 금액과 동전`);
      }
      // 단추로 열든 벽에 붙은 포스터로 열든, 닫으면 단추로 돌아온다
      const open = () => page.evaluate(() => document.querySelector('.drafts').open), back = message => page.waitForFunction(() => document.activeElement === document.querySelector('#noya .cta[data-drafts]'), null, { timeout: 4000 }).catch(() => assert.fail(message));
      await page.locator('#noya .cta[data-drafts]').click();
      assert.equal(await open(), true, `${tag}: 밑그림 창이 열리지 않는다`);
      // 시안을 못 받았으면 재생을 누를 때 새로 받으러 간다
      const key = page.locator('.drafts .pause'), failed = () => page.waitForFunction(() => document.querySelector('.drafts video').error && document.querySelector('.drafts .pause').classList.contains('held'));
      if (await key.evaluate(k => k.classList.contains('held') && !document.querySelector('.drafts video').error)) await key.click();   // 움직임을 멈춰 둔 손님에게는 저절로 틀지 않는다
      await failed();
      const before = asked;
      await key.click(); await failed();
      assert.ok(asked > before, `${tag}: 시안을 다시 받지 않는다`);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.drafts').open);
      await back(`${tag}: 닫은 뒤 초점이 단추로 돌아오지 않는다`);
      offline = false;                                         // 연결이 돌아온 뒤 다시 열면 처음에 못 받은 카드도 채워진다
      await page.locator('#noya .hot[data-drafts]').click();
      assert.equal(await open(), true, `${tag}: 벽의 포스터로 밑그림 창이 열리지 않는다`);
      await page.waitForFunction(() => [...document.querySelectorAll('.drafts .cards img')].every(i => i.naturalWidth), null, { timeout: 6000 }).catch(() => assert.fail(`${tag}: 다시 열어도 카드가 비어 있다`));
      await page.locator('.drafts .x').click();
      await page.waitForFunction(() => !document.querySelector('.drafts').open);
      await back(`${tag}: 포스터로 열었다 닫은 뒤 초점이 단추에 없다`);
      assert.deepEqual(errors, []);
    }
  });

  await t.test('주소창이 보이는 짧은 휴대폰과 태블릿에서도 큰 시각이 그림 속 글과, 케이크가 금액과, 광고 제목이 병뚜껑과 겹치지 않는다', async t => {
    for (const [width, height] of [[375, 547], [390, 664], [430, 739], [768, 954], [820, 1106]]) {
      for (const start of width < 561 ? ['/ai/', '/en/ai/', '/shift/solio/', '/studio/', '/en/studio/'] : ['/studio/', '/en/studio/']) {
        const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
        t.after(() => page.close());
        await page.route('**/*', route => {
          const request = route.request(), url = new URL(request.url());
          if (request.isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: source(url.pathname.slice(1) + 'index.html') });
          // 글꼴도 내준다: 막으면 깃허브의 리눅스에서는 더 넓은 대체 글꼴로 영어 제목이 한 줄 더 접힌다
          if (url.origin === origin && url.pathname.endsWith('.woff2')) return route.fulfill({ contentType: 'font/woff2', body: fs.readFileSync(new URL(url.pathname.slice(1), root)) });
          if (url.origin !== origin || !url.pathname.endsWith('.css')) return route.abort();
          return route.fulfill({ contentType: 'text/css', body: source(url.pathname.slice(1)) });
        });
        await page.goto(origin + start, { waitUntil: 'load' });
        await page.evaluate(() => document.fonts.ready.then(() => {}));
        const gap = await page.evaluate(path => {
          const box = q => document.querySelector(q).getBoundingClientRect();
          if (path.includes('studio')) {
            // 세로 사진은 1080×1920이고 검은 병뚜껑은 위에서 1258에 시작한다
            const pic = box('.one .pic'), high = pic.width * 1920 / 1080, down = parseFloat(getComputedStyle(document.querySelector('.one .w img')).objectPosition.split(' ')[1]) / 100;
            return pic.top + (pic.height - high) * down + high * 1258 / 1920 - box('.one h1').bottom;
          }
          if (path.includes('solio')) return box('#solio-trial .cakes').top - box('#solio-trial .sum').bottom;
          // 그림은 1080×1740이고 앞 모니터의 글은 폭의 1.1225배 높이에서 끝난다. 시각의 글자는 제 칸의 위쪽 15%쯤에서 시작한다
          const sky = box('.wall .sky'), time = box('.wall .cap time'), W = sky.width, rest = sky.height - W * 1740 / 1080;
          const lift = getComputedStyle(document.querySelector('.wall .sky img')).objectPosition.match(/100% \+ ([\d.]+)px/), top = Math.min(rest / 2, lift ? rest + +lift[1] : rest / 2);
          return time.top + time.height * 0.15 - (sky.top + top + W * 1.1225);
        }, start);
        assert.ok(gap > 0, `${start} ${width}×${height}: 서로 ${Math.round(-gap)}px 겹친다`);
      }
    }
  });

  for (const [name, width, height, zoom] of [['2배로 키운 휴대폰', 360, 651, 200], ['1.5배로 키운 눕힌 태블릿', 1180, 820, 150]]) await t.test(`글자를 ${name}에서도 상세 쪽 다섯은 옆으로 넓어지지 않고, 줄마다 이름과 설명, 금액이 겹치지 않는다`, async t => {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    t.after(() => context.close());
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url()), file = url.pathname.slice(1);
      if (request.isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: source(file + 'index.html') });
      if (url.origin !== origin) return route.abort();
      if (file.endsWith('.woff2')) return route.fulfill({ contentType: 'font/woff2', body: fs.readFileSync(new URL(file, root)) });
      if (file.endsWith('/pagenav.js')) return route.fulfill({ contentType: 'text/javascript', body: source(file) });
      // 기기의 글자 크기 설정처럼 글자만 키운다
      if (file.endsWith('.css')) return route.fulfill({ contentType: 'text/css', body: source(file) + (file.endsWith('/pages.css') ? `\nhtml{-webkit-text-size-adjust:${zoom}%!important;text-size-adjust:${zoom}%!important}` : '') });
      return route.abort();
    });
    for (const start of ['/shift/solio/', '/studio/', '/en/studio/', '/ai/', '/en/ai/']) {
      const page = await context.newPage();
      await page.goto(origin + start, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready.then(() => {}));
      assert.ok(await page.evaluate(() => document.documentElement.classList.contains('big')), `${start}: 키운 글자를 알아보지 못한다`);
      // 배율을 알아본 뒤 글이 다시 자리 잡고 나서 쪽 폭이 맞춰진다
      await page.waitForFunction(want => innerWidth === want, width, { timeout: 4000 })
        .catch(async () => assert.fail(`${start}: 화면보다 넓은 글이 있어 쪽이 ${await page.evaluate(() => innerWidth)}px로 넓어진다`));
      assert.deepEqual(await page.evaluate(() => {
        const lines = [...document.querySelectorAll('main :is(.line,.slot,.rates li) :is(b,.fact,.d,.h,p,small),main :is(.q-sum,.q-big2,.won)')].filter(e => e.checkVisibility({ visibilityProperty: true })).flatMap(e => {
          const r = document.createRange(); r.selectNodeContents(e);
          return [...r.getClientRects()].filter(q => q.width > 3).map(q => ({ e, l: q.left, r: q.right, t: q.top + q.height * 0.16, b: q.bottom - q.height * 0.16 }));
        });
        return [...new Set(lines.flatMap((x, i) => lines.slice(i + 1).filter(y => !x.e.contains(y.e) && !y.e.contains(x.e) && Math.min(x.r, y.r) - Math.max(x.l, y.l) > 4 && Math.min(x.b, y.b) - Math.max(x.t, y.t) > 3).map(y => `${x.e.textContent.trim().slice(0, 20)} × ${y.e.textContent.trim().slice(0, 20)}`)))];
      }), [], `${start}: 겹친 글`);
      await page.close();
    }
  });
});
