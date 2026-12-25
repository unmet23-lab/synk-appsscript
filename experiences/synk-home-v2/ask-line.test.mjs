// node --test experiences/synk-home-v2/ask-line.test.mjs
// AI 상담 단추(assets/v12/concierge-widget.js): 꼬리말 문의 줄에 들어가고, 본문 위에 떠 있지 않는다.
// 바깥 상담 스크립트는 부르지 않고 가짜로 바꿔 끼운다(진짜 상담을 시작하지 않는다).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('./public/', import.meta.url));
const source = name => fs.readFileSync(path.join(root, name), 'utf8');
const origin = 'https://synk.test';
const EMBED = 'https://unpkg.com/@elevenlabs/convai-widget-embed';
const FAKE = 'customElements.define("elevenlabs-convai", class extends HTMLElement {})';

test('상담 스크립트를 부르는 쪽은 홈 두 장을 빼고 모두 꼬리말 문의 줄이 있다', () => {
  const pages = fs.readdirSync(root, { recursive: true }).map(name => name.replaceAll('\\', '/'))
    .filter(name => name.endsWith('index.html') && source(name).includes('concierge-widget.js'));
  assert.ok(pages.length > 10, `상담 스크립트를 부르는 쪽 ${pages.length}장`);
  const 줄없음 = pages.filter(name => !/<footer class="foot[\s\S]*?class="ask[\s\S]*?class="go"/.test(source(name)));
  assert.deepEqual(줄없음.filter(name => !['index.html', 'en/index.html'].includes(name)), []);
});

test('꼬리말 상담 단추', async t => {
  const { chromium } = createRequire(import.meta.url)('playwright');
  let browser;
  try { browser = await chromium.launch({ channel: 'chrome' }); }
  catch { try { browser = await chromium.launch(); }
    catch (error) {
      if (/not found|doesn.t exist|not installed/i.test(error.message)) return t.skip('Chrome 또는 Chromium 필요');
      throw error;
    }
  }
  t.after(() => browser.close());

  async function visit(t, start, state) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(8000);
    t.after(() => page.close());
    if (state.stall) await page.clock.install();
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin + url.pathname === EMBED) {
        state.asked = (state.asked || 0) + 1;
        if (state.stall) return; // 답이 오지 않는 통신망
        return state.fail ? route.abort() : route.fulfill({ contentType: 'text/javascript', body: FAKE });
      }
      if (url.origin !== origin) return route.abort();
      if (route.request().isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: source(url.pathname.slice(1) + 'index.html') });
      if (url.pathname === '/assets/v12/concierge-widget.js') return route.fulfill({ contentType: 'text/javascript', body: source('assets/v12/concierge-widget.js') });
      if (url.pathname === '/assets/v13/home-daynight.css') return route.fulfill({ contentType: 'text/css', body: source('assets/v13/home-daynight.css') });
      return route.abort();
    });
    await page.goto(origin + start, { waitUntil: 'domcontentloaded' });
    return page;
  }

  await t.test('문의 줄 맨 앞에 단추 하나가 서고 떠 있는 구슬은 없다', async t => {
    for (const [start, words] of [['/korean/', 'AI에게 지금 물어보기'], ['/en/korean/', 'Ask our AI now']]) {
      const state = {};
      const page = await visit(t, start, state);
      const ask = page.locator('.foot .ask .go > :first-child');
      assert.equal(await ask.textContent(), words);
      assert.equal(await ask.getAttribute('data-measure'), 'AI 컨시어지 열기');
      assert.equal(await page.locator('#synk-ai-concierge-root').count(), 0);
      assert.equal(state.asked || 0, 0, '누르기 전에는 바깥 스크립트를 부르지 않는다');
    }
  });

  await t.test('못 불러오면 다른 문의 길을 보이고, 다시 시도하면 새로 받아 연다', async t => {
    const state = { fail: true };
    const page = await visit(t, '/korean/', state);
    const ask = page.locator('[data-synk-ask]');
    await ask.focus();
    await page.keyboard.press('Enter');
    const box = page.locator('#synk-ai-concierge-root .fallback');
    await box.waitFor();
    assert.equal(await box.getAttribute('aria-label'), await page.locator('#synk-ai-concierge-root .fb-title').textContent());
    assert.equal(await ask.textContent(), 'AI에게 지금 물어보기');
    await page.locator('#synk-ai-concierge-root .fb-x').click();
    assert.equal(await page.locator('#synk-ai-concierge-root').count(), 0);
    assert.ok(await page.evaluate(() => document.activeElement.hasAttribute('data-synk-ask')), '닫으면 단추로 돌아온다');
    await ask.click();
    await box.waitFor();
    state.fail = false;
    await page.locator('#synk-ai-concierge-root .fb-btn.primary').click();
    await page.locator('elevenlabs-convai').waitFor({ state: 'attached' });
    assert.equal(state.asked, 3);
    assert.equal(await page.locator('[data-synk-ask], #synk-ai-concierge-root').count(), 0);
  });

  await t.test('답이 멈춰 시간이 다 돼도 다시 시도하면 멈춘 요청을 기다리지 않고 새로 받아 연다', async t => {
    const state = { stall: true };
    const page = await visit(t, '/korean/', state);
    await page.locator('[data-synk-ask]').click();
    await page.clock.runFor(12500);
    const retry = page.locator('#synk-ai-concierge-root .fb-btn.primary');
    await retry.waitFor();
    state.stall = false;
    await retry.click();
    await page.locator('elevenlabs-convai').waitFor({ state: 'attached' });
    assert.equal(state.asked, 2);
    assert.equal(await page.locator('[data-synk-ask], #synk-ai-concierge-root').count(), 0);
  });

  await t.test('누르면 휴대폰에서도 펼쳐진 채 뜨고 닫을 수 있으며, 앞서 뜬 안내 상자는 치운다', async t => {
    const state = { fail: true };
    const page = await visit(t, '/korean/', state);
    const ask = page.locator('[data-synk-ask]');
    await ask.click();
    await page.locator('#synk-ai-concierge-root .fallback').waitFor();
    state.fail = false;
    await ask.evaluate(el => el.click());
    const talk = page.locator('elevenlabs-convai');
    await talk.waitFor({ state: 'attached' });
    assert.deepEqual(await talk.evaluate(el => ['default-expanded', 'start-collapsed', 'dismissible'].map(k => el.getAttribute(k))), ['true', 'never', 'true']);
    assert.equal(await page.locator('[data-synk-ask], #synk-ai-concierge-root').count(), 0);
  });

  await t.test('상담을 연 뒤 다른 쪽으로 가면 상담 창이 이어지고 단추는 다시 서지 않는다', async t => {
    const page = await visit(t, '/korean/', {});
    await page.locator('[data-synk-ask]').click();
    await page.locator('elevenlabs-convai').waitFor({ state: 'attached' });
    await page.goto(origin + '/founder/', { waitUntil: 'domcontentloaded' });
    await page.locator('elevenlabs-convai').waitFor({ state: 'attached' });
    assert.equal(await page.locator('elevenlabs-convai').getAttribute('default-expanded'), null, '옮겨 간 쪽에서는 저절로 펼치지 않는다');
    assert.equal(await page.locator('[data-synk-ask], #synk-ai-concierge-root').count(), 0);
    await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
    await page.locator('elevenlabs-convai').waitFor({ state: 'attached' });
    // 홈에서는 첫 화면의 멈춤 단추를 가리지 않게 숨긴다
    await page.waitForFunction(() => getComputedStyle(document.querySelector('elevenlabs-convai')).display === 'none');
  });
});
