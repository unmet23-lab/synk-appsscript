// node --test experiences/synk-home-v2/first.test.mjs
// 공개용 HTML과 체험 모듈만 실행한다. 분석, 광고, 외부 설문에 요청을 보내지 않는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright';

const publicRoot = new URL('./public/', import.meta.url);
const routes = {
  solio: ['shift/solio', 'en/shift'],
  artist: ['entertainment/artist', 'en/entertainment/artist'],
  gift: ['korean', 'en/korean'],
  hotel: ['ai', 'en/ai']
};
const origin = 'https://synk.test';

test('첫 체험과 원래 경로', async t => {
  let browser;
  for (const channel of ['chrome', 'msedge', undefined]) {
    try { browser = await chromium.launch({ channel }); break; }
    catch (e) { if (!/not found|doesn.t exist|not installed|is not available/i.test(e.message)) throw e; }
  }
  if (!browser) return t.skip('Chromium 계열 브라우저 필요');
  t.after(() => browser.close());
  for (const [kind, pages] of Object.entries(routes)) for (const route of pages) {
    await t.test(route, async tt => {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      tt.after(() => page.close());
      page.setDefaultTimeout(3500);
      const errors = [], outbound = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => {
        window.copies = [];
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => window.copies.push(text) } });
      });
      await page.route('**/*', r => {
        const req = r.request(), url = new URL(req.url());
        if (req.method() !== 'GET' || ['xhr','fetch','ping'].includes(req.resourceType())) outbound.push(req.method());
        if (url.origin === origin && url.pathname === '/' + route + '/') {
          return r.fulfill({ contentType: 'text/html; charset=utf-8', body: fs.readFileSync(new URL(route + '/index.html', publicRoot)) });
        }
        if (url.origin === origin && /^\/assets\/v13\/first(-[a-z]+)?\.(css|js)$/.test(url.pathname)) {
          return r.fulfill({ contentType: url.pathname.endsWith('.js') ? 'application/javascript' : 'text/css',
            body: fs.readFileSync(new URL(url.pathname.slice(1), publicRoot)) });
        }
        return r.fulfill({ status: 200, body: '', contentType: req.resourceType() === 'stylesheet' ? 'text/css' : 'application/javascript' });
      });
      await page.goto(origin + '/' + route + '/', { waitUntil: 'domcontentloaded' });
      const root = page.locator('#sf-' + kind);
      const click = s => root.locator(s).first().click();
      assert.equal(await root.count(), 1);
      assert.equal(await root.locator('form,input[type=email],input[type=tel]').count(), 0);
      // 2026-12-23부터 솔리오의 주문 응대 체험은, 2026-12-25부터 강의 쪽(한영)의 호텔 응대 체험도 줄을 눌러 펼친다
      const fold = page.locator('details:has(#sf-' + kind + ')');
      if (kind === 'solio' || kind === 'hotel') {
        assert.equal(await fold.count(), 1);
        assert.equal(await root.isVisible(), false);
        await fold.locator('> summary').click();
        assert.equal(await root.isVisible(), true);
      }
      if (kind === 'solio' || kind === 'hotel') {
        const shop = kind === 'solio';
        const choose = value => click('[data-choice="' + value + '"]');
        await choose(shop ? 'date' : 'charge_first');
        assert.equal(await root.locator('[data-next]:visible').count(), 0);
        await choose(shop ? 'time' : 'hold_and_verify');
        assert.equal(await page.evaluate(() => window.copies.length), 0);
        await click('[data-next]');
        await choose(shop ? 'quantity' : 'separate_clear_handover');
        assert.ok(await root.locator('details:visible').count());
        if (shop) {
          assert.ok(await page.locator('a[href="/shift/ai-one-task/"]').count());
          assert.equal(await page.locator('[data-holds~="sf-solio"]').count(), 1, '옛 자리표 #sf-solio로 들어와도 이 줄이 펼쳐진다');
          await root.getByRole('button', { name: /답장 초안 복사|Copy reply draft/i }).click();
          const copied = await page.evaluate(() => window.copies[0]);
          assert.match(copied, /수량|몇 개|how many|quantity/i);
          assert.match(copied, /확정|confirm/i);
        }
        else {
          assert.ok(await page.locator('#hotel-team a[href*="forms"]').count());
          await choose('lump_together');
          assert.equal(await root.locator('[data-reset]:visible').count(), 0);
          await choose('separate_clear_handover');
        }
      } else if (kind === 'artist') {
        for (const group of ['noctin', 'rivet']) {
          await click('[data-group="' + group + '"]');
          const members = root.locator('[data-member]');
          assert.equal(await members.count(), 4);
          await members.last().click();
          await click('[data-episode="1"]');
          const first = await root.innerText();
          await click('[data-episode="2"]');
          assert.notEqual(await root.innerText(), first);
          assert.equal(await members.last().getAttribute('aria-pressed'), 'true');
        }
      } else {
        assert.ok(await page.locator('#name-gift a[href*="forms"]').count());
        await click('[data-name="naran"]');
        for (const name of ['나란','나랑']) {
          await click('[data-spelling="' + name + '"]');
          assert.equal(await root.locator('[data-active-spelling="' + name + '"]').count(), 2);
        }
        await click('[data-lang=mn]');
        assert.match(await root.innerText(), /[өӨүҮ]/);
        await click('[data-name="anujin"]');
        assert.equal(await root.locator('[data-active-spelling="아누진"]').count(), 2);
      }
      {
        const feedback = root.locator('details').last();
        await feedback.locator('summary').click();
        const groups = feedback.locator('[role=group]');
        const timing = groups.nth(0).locator('button');
        const moment = groups.nth(1).locator('button');
        const later = groups.nth(2).locator('button');
        assert.equal(await later.count(), 4);
        assert.match(await feedback.innerText(), /가장 즐거웠나요|most enjoyable/);
        await timing.first().click();
        await moment.first().click();
        assert.ok(await later.first().isDisabled());
        await later.last().click();
        assert.ok((await feedback.innerText()).includes('SYNK1|' + kind + '|A|U'));
        assert.equal(await page.evaluate(() => localStorage.length), 0);
        await timing.last().click();
        await later.nth(2).click();
        assert.ok((await feedback.innerText()).includes('SYNK1|' + kind + '|A|X'));
        assert.equal(await page.evaluate(() => window.copies.length), kind === 'solio' ? 1 : 0);
        await timing.first().click();
        await feedback.getByRole('button', { name: /동의 후|Agree & save/ }).click();
        assert.ok(await timing.last().isDisabled());
        const key = 'synk_ref_1_' + kind;
        const note = await page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
        assert.deepEqual(Object.keys(note).sort(), ['d','m']);
        assert.equal(note.m, 'A');
        if (kind === 'gift' || kind === 'artist') {
          const advanceDays = async days => {
            await page.clock.setFixedTime(new Date(note.d + days * 86400000));
            await page.reload({ waitUntil: 'domcontentloaded' });
          };
          await advanceDays(7);
          await feedback.locator('summary').click();
          assert.equal(await moment.first().getAttribute('aria-pressed'), 'true');
          await timing.last().click();
          await later.first().click();
          assert.ok((await feedback.innerText()).includes('SYNK1|' + kind + '|A|Y'));
          await advanceDays(30);
          assert.equal(await page.evaluate(k => localStorage.getItem(k), key), null);
          await feedback.locator('summary').click();
          await page.evaluate(() => {
            Storage.prototype.setItem = () => { throw new DOMException('quota', 'QuotaExceededError'); };
          });
          await timing.first().click();
          await moment.first().click();
          await feedback.getByRole('button', { name: /동의 후|Agree & save/ }).click();
          assert.equal(await page.evaluate(k => localStorage.getItem(k), key), null);
          assert.ok(await timing.last().isEnabled(), '저장하지 못하면 수동 후기는 계속 열려 있어야 한다');
          await timing.last().click();
          await later.nth(1).click();
          assert.ok((await feedback.innerText()).includes('SYNK1|' + kind + '|A|N'));
        } else {
          await feedback.getByRole('button', { name: /저장 기록 지우기|Clear saved note/ }).click();
          assert.equal(await page.evaluate(k => localStorage.getItem(k), key), null);
          await click('[data-reset]');
          assert.equal(await root.locator('[data-next]:visible').count(), 0);
          await page.evaluate(({ key, note }) => localStorage.setItem(key, JSON.stringify(note)), { key, note });
          await page.clock.setFixedTime(new Date(note.d + 7 * 86400000));
          await page.reload({ waitUntil: 'domcontentloaded' });
          if (kind === 'solio') assert.ok(await fold.evaluate(d => d.open), '다시 물을 후기가 있으면 접힌 줄이 열려 있다');
          assert.equal(await root.locator('details:visible').count(), 1, '7일 뒤에는 연습을 다시 풀지 않고 확인');
          await feedback.locator('summary').click();
          assert.equal(await moment.first().getAttribute('aria-pressed'), 'true');
          await timing.last().click();
          await later.first().click();
          assert.ok((await feedback.innerText()).includes('SYNK1|' + kind + '|A|Y'));
          const shop = kind === 'solio';
          await click(shop ? '[data-choice="time"]' : '[data-choice="hold_and_verify"]');
          await click('[data-next]');
          await click(shop ? '[data-choice="quantity"]' : '[data-choice="separate_clear_handover"]');
          assert.equal(await root.locator('details:visible').count(), 1, '완료해도 후기는 하나');
          assert.ok((await feedback.innerText()).includes('SYNK1|' + kind + '|A|Y'));
        }
      }
      assert.deepEqual(errors, []);
      assert.deepEqual(outbound, []);
    });
  }
});
