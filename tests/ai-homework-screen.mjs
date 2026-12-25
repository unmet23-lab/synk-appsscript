// node tests/ai-homework-screen.mjs
// 7일 AI 숙제(experiences/synk-home-v2/public/shift/ai-homework/)를 실제 Chrome으로 하루씩 넘기며 연다.
// 공개 묶음에 싣지 않는 시험이다. 사이트는 https://synk.im 을 흉내 낸다: public/ 파일과 방문 셈 자산 대역만 내주고,
// 그 밖으로 나가는 요청은 막고 적는다. 서버로 가는 것이 행동 이름 일곱뿐인지, 브라우저당 한 번인지도 여기서 본다.
// 캡처와 결과는 .tmp/ai-homework-screen/<실행>/에 남는다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { COPY } from '../experiences/synk-home-v2/public/shift/ai-homework/data.mjs';
import { HOMEWORK_ACTIONS, HOMEWORK_PAGE } from '../experiences/synk-home-v2/public/shift/ai-homework/core-action.mjs';

const require = createRequire(import.meta.url);
const { 화면시험, 닫기 } = require('../tools/lib/화면시험.cjs');

const ROOT = path.resolve(import.meta.dirname, '..');
const PUBLIC = path.join(ROOT, 'experiences/synk-home-v2/public');
const SITE = 'https://synk.im';
const START = `${SITE}${HOMEWORK_PAGE}`;
const FORM_ACTION = 'https://docs.google.com/forms/d/e/screen-test/formResponse';
const VISIT_STUB = `export const FORM = { action: '${FORM_ACTION}', record: 'entry.1' };
export const counting = () => true;
export const pageOf = (href) => new URL(href).pathname;
`;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const KST = (s) => new Date(`${s}+09:00`);
const INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 360.0.0.0';

const out = path.join(ROOT, '.tmp/ai-homework-screen');
fs.mkdirSync(out, { recursive: true });
const run = fs.mkdtempSync(path.join(out, 'run-'));
const results = [];

async function open(browser, name, { width, height, blocked = false, ua, seed } = {}) {
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: 1, isMobile: width < 800, hasTouch: width < 800,
    serviceWorkers: 'block', reducedMotion: 'reduce', locale: 'ko-KR', timezoneId: 'Asia/Seoul', ...(ua ? { userAgent: ua } : {}),
  });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SITE });
  const log = { name, errors: [], unexpected: [], missing: [], actions: [], calendar: [], shots: [] };
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.href.startsWith(FORM_ACTION) && req.method() === 'POST') {
      log.actions.push(JSON.parse(new URLSearchParams(req.postData() || '').get('entry.1')));
      return route.fulfill({ status: 200, body: '' });
    }
    if (url.origin === 'https://calendar.google.com') {
      log.calendar.push(url.href);
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>calendar</title>' });
    }
    if (url.origin !== SITE || req.method() !== 'GET') { log.unexpected.push(`${req.method()} ${url.href}`); return route.abort(); }
    if (url.pathname === '/assets/v10/visit-count.js') return route.fulfill({ contentType: 'text/javascript', body: VISIT_STUB });
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(PUBLIC, rel);
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file)) { log.missing.push(rel); return route.fulfill({ status: 404, body: '' }); }
    return route.fulfill({ contentType: MIME[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await context.addInitScript(({ blocked, seed }) => {
    if (blocked) {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('저장 거부 시험', 'SecurityError'); } });
    } else if (seed && !sessionStorage.getItem('seeded')) {
      localStorage.setItem('synk-ai-homework-v1', JSON.stringify(seed));
      sessionStorage.setItem('seeded', '1');
    }
  }, { blocked, seed });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(e.message));
  results.push(log);
  return { context, page, log };
}

// 가로 넘침: 문서 폭과, 화면 밖으로 나간 요소
async function overflow(page) {
  return page.evaluate(() => {
    const vw = window.visualViewport?.width ?? innerWidth;
    const wide = [];
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('.vh') || el.tagName === 'TEXTAREA') continue;
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > vw + 1 || r.left < -1)) wide.push(`${el.tagName.toLowerCase()}.${el.className || ''} ${Math.round(r.left)}~${Math.round(r.right)}`);
    }
    return { doc: document.documentElement.scrollWidth, vw, wide: wide.slice(0, 8) };
  });
}

async function shot(page, log, label) {
  const o = await overflow(page);
  assert.ok(o.doc <= o.vw + 1 && o.wide.length === 0, `${log.name} ${label} 가로 넘침 ${JSON.stringify(o)}`);
  const file = path.join(run, `${log.name}-${label}.png`);
  await page.screenshot({ path: file, fullPage: true });
  log.shots.push(path.basename(file));
}

// 제목의 붙인 띄어쓰기(「한 장」)는 글로는 같은 띄어쓰기다
const h1 = async (page) => (await page.locator('h1').innerText()).replace(/\u00a0/g, ' ');
const flat = (s) => s.replace(/\s+/g, ' ').trim();

async function gotoDay(page, date, search = '?s=2026-12-17') {
  await page.clock.setFixedTime(KST(date));
  await page.goto(`${START}${search}`);
  await page.locator('h1').waitFor();
}

// 써 본 기록에 쌓인 줄
const row = (n, run, fix) => COPY.runs.row.replace('{n}', n).replace('{run}', run).replace('{fix}', fix);
const runRows = (page) => page.locator('.runs li span').allInnerTexts();

// 지금 초점이 있는 자리(없으면 body)
const focusAt = (page) => page.evaluate(() => { const e = document.activeElement; return e.closest('.runs') ? 'runs' : (e.id || e.tagName.toLowerCase()); });

// 일곱 칸이 다 찬 기기: 적는 칸을 닫고 지우면 다시 연다. 카드가 나온 뒤 지우면 구간을 다시 고른다. 모두 지우면 시간을 다시 묻는다
async function fullRuns(browser) {
  const seed = { v: 1, s: '2026-12-11', time: '21:00', task: '가게 홍보 글', done: [1, 2, 3, 4, 5, 6], d1: { minutes: 30, perWeek: 3 }, runs: Array.from({ length: 6 }, () => ({ run: 2, fix: 5 })), path: 'calendar', answer: 'applied', band: '30plus' };
  const { context, page, log } = await open(browser, 'full-390', { width: 390, height: 844, seed });
  try {
    // 4일에 일곱째 칸을 적으면 단추가 사라지니 초점이 제목으로 간다. 그 칸을 지우고 7일로 간다
    await gotoDay(page, '2026-12-14T21:05:00', '?s=2026-12-11');
    await page.locator('#f-run').fill('2');
    await page.locator('#f-fix').fill('5');
    await page.getByRole('button', { name: COPY.runs.add }).click();
    assert.equal(await focusAt(page), 'q-runs');
    await page.locator('.runs button').nth(6).click();
    assert.equal(await focusAt(page), 'runs');
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('synk-ai-homework-v1')); localStorage.setItem('synk-ai-homework-v1', JSON.stringify({ ...s, answer: 'applied', band: '30plus' })); });

    await gotoDay(page, '2026-12-17T21:05:00', '?s=2026-12-11');
    await page.locator('.card').waitFor();
    await page.locator('#f-run').fill('2');
    await page.locator('#f-fix').fill('5');
    await page.getByRole('button', { name: COPY.runs.add }).click();
    await page.locator('.runs li').nth(6).waitFor();
    assert.equal(await page.locator('.runs-entry').isVisible(), false);
    // 화면을 다시 그려도 알림과 초점이 이어진다
    assert.equal(await page.locator('.runs-block > .status').innerText(), COPY.runs.full);
    assert.equal(await focusAt(page), 'q-runs');
    assert.equal(await page.locator('.card').count(), 0, '평균이 바뀌면 구간을 다시 고른 뒤 카드를 낸다');
    await shot(page, log, '7-full');
    for (let i = 7; i > 1; i--) {
      await page.locator('.runs button').first().click();
      assert.equal(await focusAt(page), 'runs', `${i}칸에서 하나 지운 뒤`);
    }
    assert.equal(await page.locator('.runs-entry').isVisible(), true);
    assert.equal((await runRows(page)).length, 1);
    // 「한 칸 적기」를 누르지 않고 아래 단추를 눌러도 적어 둔 시간이 남는다. 한쪽만 적었으면 그 칸에서 멈춘다
    await page.locator('#f-run').fill('3');
    await page.getByRole('button', { name: COPY.day7.applied }).click();
    assert.equal(await page.locator('.runs-block > .status').innerText(), COPY.runs.both);
    assert.equal(await focusAt(page), 'f-fix');
    assert.equal(await page.locator('#f-run').inputValue(), '3');
    await page.locator('#f-fix').fill('4');
    await page.getByRole('button', { name: COPY.day7.applied }).click();
    assert.deepEqual(await runRows(page), [row(1, '2분', '5분'), row(2, '3분', '4분')]);
    assert.equal(await focusAt(page), 'q-band');
    await page.locator('#f-run').fill('1');
    await page.locator('#f-fix').fill('1');
    // 구간을 고르며 한 칸이 늘면 앞 평균으로 고른 구간은 받지 않고 새 표시를 보여 준다
    await page.locator('.bands .calc').click();
    assert.equal((await runRows(page)).length, 3);
    assert.equal(await focusAt(page), 'q-band');
    assert.equal(await page.locator('.runs-block .status').innerText(), COPY.runs.saved.replace('{n}', 3));
    assert.equal(await page.locator('.card').count(), 0);
    await page.locator('.bands .calc').click();
    await page.locator('.card').waitFor();
    for (let i = 3; i > 1; i--) await page.locator('.runs button').first().click();
    await page.locator('.runs button').first().click();
    await page.locator('#q-times').waitFor();
    assert.equal(await focusAt(page), 'q-times');
    // 1일을 비우고 기록만 있으면, 몇 칸 적혀 있는지 말하고 1일 값만 묻는다
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('synk-ai-homework-v1')); localStorage.setItem('synk-ai-homework-v1', JSON.stringify({ ...s, d1: {}, runs: [{ run: 60.5, fix: 5 }] })); });
    await gotoDay(page, '2026-12-17T21:05:00', '?s=2026-12-11');
    assert.equal(await page.locator('#q-times').innerText(), COPY.day7.ask_times_runs.replace('{n}', 1));
    assert.equal(await page.locator('#t-run').count(), 0);
    await shot(page, log, '7-times-runs');
    // 앞 판에서 한쪽만 적은 4일 값은 4일과 7일의 빈 칸에 미리 채워져 있다
    await page.evaluate(() => { const { runs, half, ...s } = JSON.parse(localStorage.getItem('synk-ai-homework-v1')); localStorage.setItem('synk-ai-homework-v1', JSON.stringify({ ...s, d1: { minutes: 30, perWeek: 3 }, d4: { fix: 5 } })); });
    await gotoDay(page, '2026-12-17T21:05:00', '?s=2026-12-11');
    assert.equal(await page.locator('#t-fix').inputValue(), '5');
    assert.equal(await page.locator('#t-run').inputValue(), '');
    await gotoDay(page, '2026-12-14T21:05:00', '?s=2026-12-11');
    assert.equal(await page.locator('#f-fix').inputValue(), '5');
    await gotoDay(page, '2026-12-17T21:05:00', '?s=2026-12-11');
    assert.equal(await page.locator('#t-before').inputValue(), '30');
    assert.equal(await page.locator('#t-run').isVisible(), true);
  } finally { await 닫기(context); }
}

// 한 사람이 1일부터 7일까지 걷는다
async function walk(browser, name, width, height) {
  const { context, page, log } = await open(browser, name, { width, height });
  try {
    await page.clock.setFixedTime(KST('2026-12-17T08:00:00'));
    await page.goto(`${START}?role=shop&task=promo`);
    await page.getByRole('button', { name: COPY.start.today_start }).waitFor();
    assert.equal(flat(await h1(page)), flat(COPY.start.title));
    assert.match(await page.locator('.task-line').innerText(), /가게 홍보 글/);
    const ics = decodeURIComponent((await page.getByRole('link', { name: COPY.start.ics_button }).getAttribute('href')).replace(/^data:text\/calendar;charset=utf-8,/, ''));
    for (const part of ['RRULE:FREQ=DAILY;COUNT=7', 'TRIGGER:PT0M', 'DTSTART:20261217T090000', 'DTEND:20261217T091500', `URL:${START}?s=2026-12-17`]) {
      assert.ok(ics.includes(part), `.ics에 ${part}`);
    }
    await shot(page, log, '0-start');

    const [popup] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: COPY.start.google_button }).click()]);
    await popup.close();
    const g = new URL(log.calendar[0]);
    assert.equal(g.searchParams.get('action'), 'TEMPLATE');
    assert.equal(g.searchParams.get('recur'), 'RRULE:FREQ=DAILY;COUNT=7');
    assert.equal(g.searchParams.get('dates'), '20261217T090000/20261217T091500');
    assert.equal(g.searchParams.get('ctz'), 'Asia/Seoul');
    assert.ok(g.searchParams.get('details').includes(`${START}?s=2026-12-17`));
    await page.locator('.confirm').waitFor();
    // Google 단추는 저장 전 창을 열 뿐이다. 넣었다고 하지 않고 울리는 시각도 약속하지 않는다
    assert.equal(await page.locator('.confirm').innerText(), COPY.start.google_opened);
    assert.equal(new URL(page.url()).search, '?s=2026-12-17');
    await shot(page, log, '0-start-added');

    // 1일: 넘어온 일 이름이 채워져 있고, 시간을 적고 「다 했어요」
    await page.getByRole('link', { name: COPY.start.open_day1 }).click();
    assert.equal(await h1(page), COPY.days[0].title);
    assert.equal(await page.locator('#f-task').inputValue(), '가게 홍보 글');
    await page.locator('#f-task').fill('');
    await page.getByRole('button', { name: COPY.common.done }).click();
    assert.equal(await page.locator('.done-row .status').innerText(), `${COPY.common.time_missing} ${COPY.common.done_after}`, '빈칸이면 적어 두었다고 하지 않는다');
    await page.locator('#f-task').fill('가게 홍보 글');
    await page.locator('#f-per').fill('3');
    await page.locator('#f-min').fill('abc');
    await page.getByRole('button', { name: COPY.common.done }).click();
    assert.equal(await page.locator('.done-row .status').innerText(), COPY.common.number_error);
    await page.locator('#f-min').fill('30');
    await page.locator('#f-won').fill('500');
    await page.getByRole('button', { name: COPY.common.done }).click();
    assert.equal(await page.locator('.done-row .status').innerText(), COPY.common.won_error);
    await page.locator('#f-won').fill('20,000');
    await page.getByRole('button', { name: COPY.common.done }).click();
    // 달력에 알림을 넣고 시작했으니 내일 알림을 누르라고 한다
    assert.equal(await page.locator('.done-row .status').innerText(), `${COPY.common.saved_line} ${COPY.common.done_after}`);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('synk-ai-homework-v1')));
    assert.deepEqual(saved.d1, { perWeek: 3, minutes: 30, hourly: 20000 });
    await shot(page, log, '1');

    for (let n = 2; n <= 6; n++) {
      await gotoDay(page, `2026-12-${16 + n}T09:05:00`);
      assert.equal(await h1(page), COPY.days[n - 1].title, `${n}일 제목`);
      assert.equal(await page.locator('.where').innerText(), `${n}일째 / 7일`);
      // F3: 좁은 화면에서도 「한 장」이 두 줄로 갈리지 않는다
      if (n === 2 || n === 3) assert.ok((await page.locator('h1').textContent()).includes('한\u00a0장'), `${n}일 제목의 「한 장」을 붙여 둔다`);
      if (n === 2) {
        await page.getByRole('button', { name: COPY.common.copy }).click();
        await page.getByText(COPY.common.copied).waitFor();
        // Windows 클립보드는 줄바꿈을 CRLF로 돌려준다
        assert.equal((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n'), COPY.days[1].template);
      }
      if (n === 3) {
        // 지난 숙제로 1일을 열고 오늘로 돌아온다
        await page.locator('.past').getByRole('link', { name: '1일' }).click();
        assert.equal(await h1(page), COPY.days[0].title);
        assert.match(await page.locator('.hero .task-line').innerText(), /지난 1일째/);
        assert.equal(await page.locator('#f-min').inputValue(), '30');
        await page.getByRole('link', { name: COPY.common.today_link }).click();
        assert.equal(await h1(page), COPY.days[2].title);
      }
      if (n === 4) {
        assert.equal(await page.locator('.runs').isVisible(), false, '적기 전에는 빈 줄을 띄우지 않는다');
        await page.locator('#f-run').fill('2');
        await page.getByRole('button', { name: COPY.runs.add }).click();
        assert.equal(await page.locator('.runs-block > .status').innerText(), COPY.runs.both);
        await page.locator('#f-fix').fill('700');
        await page.getByRole('button', { name: COPY.common.done }).click();
        assert.equal(await page.locator('.done-row .status').innerText(), COPY.runs.minutes_error);
        // 「한 칸 적기」를 누르지 않고 「다 했어요」만 눌러도 칸에 적어 둔 것이 한 줄로 남는다
        await page.locator('#f-fix').fill('5');
      }
      if (n === 5) {
        assert.deepEqual(await runRows(page), [row(1, '2분', '5분')], '4일에 적은 줄이 이어진다');
        await page.locator('#f-run').fill('3');
        await page.locator('#f-fix').fill('4.5');
        await page.getByRole('button', { name: COPY.runs.add }).click();
        assert.equal(await page.locator('.runs-block > .status').innerText(), COPY.runs.saved.replace('{n}', '2'));
        assert.deepEqual(await runRows(page), [row(1, '2분', '5분'), row(2, '3분', '4.5분')]);
        assert.equal(await page.locator('#f-run').inputValue(), '');
      }
      if (n === 6) {
        await page.getByRole('button', { name: COPY.days[5].choose_scheduled }).click();
        await page.getByText(COPY.days[5].chosen).waitFor();
        await page.locator('#f-run').fill('2.5');
        await page.locator('#f-fix').fill('4');
      }
      await page.getByRole('button', { name: COPY.common.done }).click();
      if (n >= 4) {
        assert.equal((await runRows(page)).length, n - 3, `${n}일까지 쌓인 줄`);
        assert.equal(await page.locator('.runs-block > .status.warn').count(), 0, '적고 나면 앞선 경고가 남지 않는다');
      }
      await shot(page, log, String(n));
    }

    // 7일: 빵집 예시가 마지막 날에도 있다. 예약 길 질문, 썼어요, 계산 구간(30분 이상), 기록 카드, 솔리오 한 걸음
    await gotoDay(page, '2026-12-23T09:05:00');
    assert.equal(await h1(page), COPY.day7.title);
    assert.ok((await page.locator('.dk .row-head').first().innerText()).includes(COPY.example_shop));
    // F3: 지난 숙제의 일곱 날이 어느 폭에서나 한 줄에 선다(마지막 날 하나만 떨어지지 않는다)
    const tops = await page.locator('.past a').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    assert.equal(tops.length, 7);
    assert.equal(new Set(tops).size, 1, `${name} 지난 숙제 일곱 날 ${JSON.stringify(tops)}`);
    assert.equal(await page.locator('#q-ask').innerText(), COPY.day7.q_scheduled);
    // 7일에도 한 칸 더 적고, 잘못 적은 줄은 지운다
    await page.locator('#f-run').fill('60');
    await page.locator('#f-fix').fill('60');
    await page.getByRole('button', { name: COPY.runs.add }).click();
    assert.equal((await runRows(page)).length, 4);
    await page.locator('.runs button').nth(3).click();
    assert.deepEqual(await runRows(page), [row(1, '2분', '5분'), row(2, '3분', '4.5분'), row(3, '2.5분', '4분')]);
    await shot(page, log, '7-runs');
    await page.getByRole('button', { name: COPY.day7.applied }).click();
    const calc = page.locator('.bands .calc');
    assert.match(await calc.innerText(), new RegExp(COPY.day7.band_30plus));
    await calc.click();
    const card = page.locator('.card');
    await card.waitFor();
    const text = flat(await card.innerText());
    for (const part of ['가게 홍보 글', '1시간 9분', '4시간 36분', '92,000원', '3번 써 본 평균', '전 30분에서 돌린 2.5분, 고치고 확인한 4.5분', COPY.day7.card_month_note]) assert.ok(text.includes(part), `카드에 ${part}: ${text}`);
    assert.equal(await page.getByRole('link', { name: COPY.day7.next_solio_button }).getAttribute('href'), '/shift/solio/');
    assert.equal(await page.getByRole('link', { name: COPY.day7.next_lecture_button }).count(), 0);
    assert.equal(await page.getByRole('link', { name: COPY.day7.next_sheet_link }).getAttribute('href'), '/ai/owners/sheet/?from=homework');
    assert.equal(await page.locator('.card .few').count(), 0, '세 칸이 차면 적다는 말을 붙이지 않는다');
    await shot(page, log, '7-card');

    // 다시 열어도, 8일째에 열어도 7일 쪽이고 행동은 다시 나가지 않는다
    await gotoDay(page, '2026-12-25T21:00:00');
    assert.equal(await h1(page), COPY.day7.title);
    await page.locator('.card').waitFor();
    await page.waitForTimeout(300);
    assert.deepEqual(log.actions.map((a) => a.행동), ['ai_homework_calendar', 'ai_homework_day7', 'ai_homework_applied', 'ai_homework_saved_30plus']);
  } finally { await 닫기(context); }
  return log;
}

// 저장이 막힌 브라우저: 달력 없이 오늘부터 시작, 7일째에 길과 시간을 다시 묻고, 줄지 않은 카드와 출강 한 걸음
async function blockedStorage(browser) {
  const { context, page, log } = await open(browser, 'blocked-390', { width: 390, height: 844, blocked: true });
  try {
    await page.clock.setFixedTime(KST('2026-12-17T10:00:00'));
    await page.goto(START);
    const before = await page.evaluate(() => history.length);
    await page.getByRole('button', { name: COPY.start.today_start }).click();
    assert.equal(await h1(page), COPY.days[0].title);
    assert.equal(await page.evaluate(() => history.length), before, '「오늘부터 시작」은 이력을 쌓지 않는다');
    await page.getByRole('link', { name: COPY.start.calendar_head }).click();
    await page.getByRole('link', { name: COPY.start.google_button }).waitFor();
    assert.equal(new URL(page.url()).search, '?s=2026-12-17&cal=1');
    await page.goBack();
    assert.equal(await h1(page), COPY.days[0].title);
    await page.getByText(COPY.common.storage_note).waitFor();
    await page.getByRole('button', { name: COPY.common.done }).click();
    // 달력 없이 시작했으니 알림 대신 이 주소를 다시 열라고 한다
    assert.equal(await page.locator('.done-row .status').innerText(), `${COPY.common.time_missing} ${COPY.common.done_after_nocal}`);
    await shot(page, log, '1');

    await gotoDay(page, '2026-12-17T10:00:00', '?s=2026-12-11');
    assert.equal(await h1(page), COPY.day7.title);
    await page.getByRole('button', { name: COPY.day7.path_calendar }).click();
    await page.locator('#t-before').fill('10');
    await page.locator('#t-per').fill('2');
    await page.locator('#t-run').fill('5');
    await page.locator('#t-fix').fill('8');
    await page.getByRole('button', { name: COPY.day7.times_save }).click();
    assert.equal(await page.locator('#q-ask').innerText(), COPY.day7.q_calendar);
    await page.getByRole('button', { name: COPY.day7.applied }).click();
    await page.locator('.bands .calc').click();
    await page.locator('.card .zero').waitFor();
    assert.equal(await page.locator('.card .zero').innerText(), COPY.day7.card_zero);
    assert.equal(await page.locator('.card .few').innerText(), COPY.day7.few.replace('{n}', '1'));
    assert.equal(await page.getByRole('link', { name: COPY.day7.card_zero_link }).getAttribute('href'), '/shift/ai-homework/?s=2026-12-11&d=5');
    assert.equal(await page.getByRole('link', { name: COPY.day7.next_lecture_button }).getAttribute('href'), '/ai/#ask');
    await shot(page, log, '7-zero');
    await page.waitForTimeout(300);
    assert.deepEqual(log.actions.map((a) => a.행동), ['ai_homework_day7', 'ai_homework_applied', 'ai_homework_saved_none']);
  } finally { await 닫기(context); }
  return log;
}

// 인스타그램 안: .ics 대신 안내와 주소 복사. 7일째 「아직이에요」는 4일로 돌아가는 한 줄만
async function inApp(browser) {
  const seed = { v: 1, s: '2026-12-11', time: '21:00', task: '', done: [1, 2, 3, 4, 5, 6], d1: { minutes: 30, perWeek: 3 }, d4: { run: 2, fix: 5 }, path: 'calendar', answer: null, band: null };
  const { context, page, log } = await open(browser, 'instagram-390', { width: 390, height: 844, ua: INSTAGRAM });
  try {
    await page.clock.setFixedTime(KST('2026-12-17T08:00:00'));
    await page.goto(START);
    await page.getByText(COPY.start.inapp_note).waitFor();
    assert.equal(await page.getByRole('link', { name: COPY.start.ics_button }).count(), 0);
    await page.getByRole('button', { name: COPY.start.copy_link }).click();
    await page.getByText(COPY.start.copied).waitFor();
    await shot(page, log, '0-start');
    await page.evaluate(() => {
      Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: () => Promise.reject(new Error('막힘')) });
      document.execCommand = () => false;
    });
    await page.getByRole('button', { name: COPY.start.copy_link }).click();
    await page.getByText(COPY.common.copy_fail).waitFor();
    assert.equal(await page.locator('.url-box').innerText(), `${START}?cal=1`);
    assert.equal(await page.locator('.cal .status.warn').evaluate((el) => getComputedStyle(el).color), 'rgb(255, 138, 138)');
    await shot(page, log, '0-start-copy-fail');
  } finally { await 닫기(context); }

  const second = await open(browser, 'not-yet-1440', { width: 1440, height: 900, seed });
  try {
    await gotoDay(second.page, '2026-12-17T21:05:00', '?s=2026-12-11');
    assert.deepEqual(await runRows(second.page), [row(1, '2분', '5분')], '앞 판에서 4일에 잰 값이 첫 줄로 옮겨진다');
    await second.page.getByRole('button', { name: COPY.day7.not_yet }).click();
    await second.page.getByText(COPY.day7.not_yet_line).waitFor();
    assert.equal(await second.page.getByRole('link', { name: COPY.day7.next_sheet_link }).count(), 0, '아직 써 보지 않은 분께는 다음 걸음을 권하지 않는다');
    assert.equal(await second.page.getByRole('link', { name: COPY.day7.not_yet_link }).getAttribute('href'), '/shift/ai-homework/?s=2026-12-11&d=4');
    assert.equal(await second.page.locator('.bands').count(), 0);
    await shot(second.page, second.log, '7-not-yet');
    await second.page.waitForTimeout(300);
    assert.deepEqual(second.log.actions.map((a) => a.행동), ['ai_homework_day7', 'ai_homework_not_yet']);
    await second.page.getByRole('link', { name: '3일' }).click();
    assert.equal(await h1(second.page), COPY.days[2].title);
    assert.equal(await second.page.locator('.done-row .status').innerText(), COPY.common.done_past);
    await shot(second.page, second.log, '3-past');
  } finally { await 닫기(second.context); }

  // 과정이 끝난 브라우저로 「내 일 하나」에서 새 일을 들고 다시 오면 시작 쪽에서 새 과정을 연다
  const third = await open(browser, 'again-390', { width: 390, height: 844, seed: { ...seed, task: '지난 일' } });
  try {
    await third.page.clock.setFixedTime(KST('2026-12-30T10:00:00'));
    await third.page.goto(`${START}?role=shop&task=promo`);
    await third.page.getByRole('button', { name: COPY.start.today_start }).waitFor();
    assert.match(await third.page.locator('.task-line').innerText(), /가게 홍보 글/);
    assert.equal(await third.page.locator('.old-cal').innerText(), COPY.start.old_calendar_note);
    await shot(third.page, third.log, '0-again-start');
    await third.page.getByRole('button', { name: COPY.start.today_start }).click();
    assert.equal(await h1(third.page), COPY.days[0].title);
    assert.equal(new URL(third.page.url()).search, '?s=2026-12-30');
    assert.equal(await third.page.locator('#f-task').inputValue(), '가게 홍보 글');
    assert.equal(await third.page.locator('.done-row .btn').getAttribute('aria-pressed'), 'false');
    const kept = await third.page.evaluate(() => JSON.parse(localStorage.getItem('synk-ai-homework-v1')));
    assert.deepEqual([kept.s, kept.time, kept.done, kept.d1, kept.path], ['2026-12-30', null, [], {}, null]);
    await shot(third.page, third.log, '0-again');
    await third.page.getByRole('button', { name: COPY.common.done }).click();
    assert.equal(await third.page.locator('.done-row .status').innerText(), `${COPY.common.saved_line} ${COPY.common.time_missing} ${COPY.common.done_after_nocal}`);
    // F3: 1일째 바닥에서 다시 연 시작 쪽은 그사이 날이 바뀌어도 하던 과정의 시작일로 달력을 넣고 기록을 지킨다
    await third.page.getByRole('link', { name: COPY.start.calendar_head }).click();
    await third.page.clock.setFixedTime(KST('2026-12-31T00:10:00'));
    const [pop] = await Promise.all([third.context.waitForEvent('page'), third.page.getByRole('link', { name: COPY.start.google_button }).click()]);
    await pop.close();
    assert.equal(new URL(third.log.calendar.at(-1)).searchParams.get('dates'), '20261230T090000/20261230T091500');
    await third.page.waitForFunction((t) => document.querySelector('h1')?.innerText.replace(/\u00a0/g, ' ') === t, COPY.days[1].title);
    const kept2 = await third.page.evaluate(() => JSON.parse(localStorage.getItem('synk-ai-homework-v1')));
    assert.deepEqual([kept2.s, kept2.time, kept2.done], ['2026-12-30', '09:00', [1]]);
    // FA2: 1일째 바닥에서 다시 연 시작 쪽의 「오늘부터 시작」도 날이 바뀌었으면 하던 과정으로 돌아간다
    await third.page.goto(`${START}?s=2026-12-30&cal=1`);
    assert.equal(await third.page.locator('.old-cal').count(), 0);
    await third.page.getByRole('button', { name: COPY.start.today_start }).click();
    await third.page.waitForFunction((t) => document.querySelector('h1')?.innerText.replace(/\u00a0/g, ' ') === t, COPY.days[1].title);
    const kept3 = await third.page.evaluate(() => JSON.parse(localStorage.getItem('synk-ai-homework-v1')));
    assert.deepEqual([kept3.s, kept3.time, kept3.done], ['2026-12-30', '09:00', [1]]);
    // FA1: 다시 시작하기 전의 옛 알림(앞선 시작일)은 이 기기 과정을 열고 기록을 지킨다
    await third.page.goto(`${START}?s=2026-12-11`);
    await third.page.waitForFunction((t) => document.querySelector('h1')?.innerText.replace(/\u00a0/g, ' ') === t, COPY.days[1].title);
    assert.equal(new URL(third.page.url()).search, '?s=2026-12-30');
    const kept4 = await third.page.evaluate(() => JSON.parse(localStorage.getItem('synk-ai-homework-v1')));
    assert.deepEqual([kept4.s, kept4.time, kept4.done], ['2026-12-30', '09:00', [1]]);
    // 옛 알림의 시작 쪽 주소(cal=1)도 이 기기 과정의 시작일로 달력을 넣는다
    await third.page.goto(`${START}?s=2026-12-11&cal=1`);
    const [pop2] = await Promise.all([third.context.waitForEvent('page'), third.page.getByRole('link', { name: COPY.start.google_button }).click()]);
    await pop2.close();
    assert.equal(new URL(third.log.calendar.at(-1)).searchParams.get('dates'), '20261230T090000/20261230T091500');
    const kept5 = await third.page.evaluate(() => JSON.parse(localStorage.getItem('synk-ai-homework-v1')));
    assert.deepEqual([kept5.s, kept5.done], ['2026-12-30', [1]]);
    // 이 기기 과정보다 늦은 시작일(다른 곳에서 새로 시작한 과정)은 지난 기록을 섞지 않고 비운다
    await third.page.goto(`${START}?s=2026-12-31`);
    await third.page.waitForFunction((t) => document.querySelector('h1')?.innerText.replace(/\u00a0/g, ' ') === t, COPY.days[0].title);
    const other = await third.page.evaluate(() => JSON.parse(localStorage.getItem('synk-ai-homework-v1')));
    assert.deepEqual([other.s, other.done, other.task], ['2026-12-31', [], '']);
  } finally { await 닫기(third.context); }

  // F5: 과정 중에 「내 일 하나」에서 다른 일을 들고 오면 하던 숙제를 잇고, 새 일로 다시 시작할 수 있다
  const fourth = await open(browser, 'switch-390', { width: 390, height: 844, seed: { ...seed, s: '2026-12-15', done: [1], task: '지난 일' } });
  try {
    await fourth.page.clock.setFixedTime(KST('2026-12-17T10:00:00'));
    await fourth.page.goto(`${START}?role=shop&task=promo`);
    assert.equal(await h1(fourth.page), COPY.days[2].title);
    await fourth.page.locator('.entry-note').waitFor();
    assert.match(await fourth.page.locator('.entry-note').innerText(), /「가게 홍보 글」/);
    await shot(fourth.page, fourth.log, '3-switch');
    // 터치 기기에서는 누른 단추에 hover 노란색이 남지 않는다
    assert.equal(await fourth.page.evaluate(() => matchMedia('(hover: hover)').matches), false);
    await fourth.page.getByRole('button', { name: COPY.common.entry_restart }).click();
    await fourth.page.getByRole('button', { name: COPY.start.today_start }).waitFor();
    assert.equal(await fourth.page.locator('.old-cal').innerText(), COPY.start.old_calendar_note);
    await shot(fourth.page, fourth.log, '0-restart');
    assert.match(await fourth.page.locator('.task-line').innerText(), /가게 홍보 글/);
    const fresh = await fourth.page.evaluate(() => JSON.parse(localStorage.getItem('synk-ai-homework-v1')));
    assert.deepEqual([fresh.s, fresh.done, fresh.task], [null, [], '가게 홍보 글']);
  } finally { await 닫기(fourth.context); }

  // A1: 1일째를 하던 중에 다른 일을 들고 와 잇기만 하고 바닥의 달력 넣기를 열면, 시작 쪽은 새 일 이름을 띄우지 않고 하던 일로 이어 간다
  const fifth = await open(browser, 'keep-entry-390', { width: 390, height: 844, seed: { ...seed, s: '2026-12-17', time: null, done: [], task: '보고서 첫 초안', d1: {}, d4: {}, path: null } });
  try {
    await fifth.page.clock.setFixedTime(KST('2026-12-17T10:00:00'));
    await fifth.page.goto(`${START}?role=shop&task=promo`);
    assert.equal(await h1(fifth.page), COPY.days[0].title);
    await fifth.page.locator('.entry-note').waitFor();
    assert.equal(await fifth.page.locator('#f-task').inputValue(), '보고서 첫 초안');
    await fifth.page.getByRole('link', { name: COPY.start.calendar_head }).click();
    await fifth.page.getByRole('button', { name: COPY.start.today_start }).waitFor();
    assert.equal(await fifth.page.locator('.task-line').count(), 0, '잇는 과정의 시작 쪽에 새 일 이름을 띄우지 않는다');
    await shot(fifth.page, fifth.log, '0-keep-entry');
    await fifth.page.getByRole('button', { name: COPY.start.today_start }).click();
    assert.equal(await h1(fifth.page), COPY.days[0].title);
    assert.equal(await fifth.page.locator('#f-task').inputValue(), '보고서 첫 초안');
    const kept = await fifth.page.evaluate(() => JSON.parse(localStorage.getItem('synk-ai-homework-v1')));
    assert.deepEqual([kept.s, kept.task], ['2026-12-17', '보고서 첫 초안']);
  } finally { await 닫기(fifth.context); }

  // B1: 들고 온 일로 시작한 뒤 1일째 일 칸을 비워 저장하면, 바닥의 달력 넣기와 다시 그린 1일째가 그 칸을 다시 채우지 않는다
  const sixth = await open(browser, 'clear-task-390', { width: 390, height: 844 });
  try {
    await sixth.page.clock.setFixedTime(KST('2026-12-17T10:00:00'));
    await sixth.page.goto(`${START}?role=shop&task=promo`);
    assert.match(await sixth.page.locator('.task-line').innerText(), /가게 홍보 글/);
    await sixth.page.getByRole('button', { name: COPY.start.today_start }).click();
    assert.equal(await sixth.page.locator('#f-task').inputValue(), '가게 홍보 글');
    await sixth.page.locator('#f-task').fill('');
    await sixth.page.locator('#f-per').fill('3');
    await sixth.page.getByRole('button', { name: COPY.common.done }).click();
    await sixth.page.getByRole('link', { name: COPY.start.calendar_head }).click();
    await sixth.page.getByRole('button', { name: COPY.start.today_start }).waitFor();
    assert.equal(await sixth.page.locator('.task-line').count(), 0, '비워 둔 과정의 시작 쪽에 옛 일 이름을 띄우지 않는다');
    await sixth.page.getByRole('button', { name: COPY.start.today_start }).click();
    assert.equal(await h1(sixth.page), COPY.days[0].title);
    assert.equal(await sixth.page.locator('#f-task').inputValue(), '');
    const cleared = await sixth.page.evaluate(() => JSON.parse(localStorage.getItem('synk-ai-homework-v1')));
    assert.deepEqual([cleared.s, cleared.task, cleared.d1], ['2026-12-17', '', { perWeek: 3 }]);
  } finally { await 닫기(sixth.context); }

  // C1: 쪽을 쓰는 도중에 저장 공간이 차면 「잘 적어 두었어요」를 붙이지 않고 바닥 안내를 그 자리에서 드러낸다
  const seventh = await open(browser, 'quota-390', { width: 390, height: 844, seed: { ...seed, s: '2026-12-17', time: null, done: [], task: '', d1: {}, d4: {}, path: null } });
  try {
    await seventh.context.addInitScript(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === 'synk-ai-homework-v1') throw new DOMException('가득 참', 'QuotaExceededError');
        return set.call(this, k, v);
      };
    });
    await seventh.page.clock.setFixedTime(KST('2026-12-17T10:00:00'));
    await seventh.page.goto(START);
    assert.equal(await h1(seventh.page), COPY.days[0].title);
    assert.equal(await seventh.page.locator('.storage-note').isVisible(), false);
    await seventh.page.locator('#f-per').fill('3');
    await seventh.page.getByRole('button', { name: COPY.common.done }).click();
    await seventh.page.getByText(COPY.common.storage_note).waitFor();
    assert.ok(!(await seventh.page.locator('.done-row .status').innerText()).includes(COPY.common.saved_line));
    await shot(seventh.page, seventh.log, '1-quota');
  } finally { await 닫기(seventh.context); }

  // 다시 시작해 둔 일(아직 시작 전)이 있어도 「내 일 하나」에서 새로 들고 온 일이 앞선다
  const eighth = await open(browser, 'pending-entry-390', { width: 390, height: 844, seed: { ...seed, s: null, time: null, done: [], task: '보고서 첫 초안', d1: {}, d4: {}, path: null } });
  try {
    await eighth.page.clock.setFixedTime(KST('2026-12-17T10:00:00'));
    await eighth.page.goto(`${START}?role=shop&task=promo`);
    assert.match(await eighth.page.locator('.task-line').innerText(), /가게 홍보 글/);
    await eighth.page.getByRole('button', { name: COPY.start.today_start }).click();
    assert.equal(await eighth.page.locator('#f-task').inputValue(), '가게 홍보 글');
  } finally { await 닫기(eighth.context); }
}

const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('synk-ai-homework-v1')));
const done = (page) => page.getByRole('button', { name: COPY.common.done }).click();
const values = (page) => page.locator('.fields input').evaluateAll((list) => list.map((i) => i.value));
// 다른 날로 넘어간 탭으로 돌아온다
const comeBack = async (page, date) => {
  await page.clock.setFixedTime(KST(date));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
};

// 달력 알림은 날마다 새 탭을 연다. 옛 탭에서 이어 눌러도 다른 탭에서 적은 것이 남는다
async function twoTabs(browser) {
  const { context, page: old, log } = await open(browser, 'two-tabs-390', { width: 390, height: 844 });
  try {
    await gotoDay(old, '2026-12-17T23:50:00');
    await old.locator('#f-per').fill('3');
    // 1일에 적다 만 칸은 2일에 자리가 없으니, 자정을 넘겨 돌아오면 1일을 지난 숙제로 열어 둔다
    await comeBack(old, '2026-12-18T00:05:00');
    assert.deepEqual([await h1(old), await old.locator('#f-per').inputValue()], [COPY.days[0].title, '3']);
    await old.locator('#f-min').fill('30');
    await done(old);
    await old.getByRole('link', { name: COPY.common.today_link }).click();
    assert.equal(await h1(old), COPY.days[1].title);
    const fresh = await context.newPage();
    await gotoDay(fresh, '2026-12-20T09:05:00');
    await fresh.locator('#f-run').fill('2');
    await fresh.locator('#f-fix').fill('5');
    await done(fresh);
    await comeBack(old, '2026-12-22T09:05:00');
    assert.equal(await h1(old), COPY.days[5].title);
    assert.deepEqual(await runRows(old), [row(1, '2분', '5분')], '돌아온 탭에 다른 탭에서 적은 줄이 보인다');
    await old.getByRole('button', { name: COPY.days[5].choose_scheduled }).click();
    const s = await stored(old);
    assert.deepEqual([s.path, s.d1, s.runs, s.done], ['scheduled', { perWeek: 3, minutes: 30 }, [{ run: 2, fix: 5 }], [1, 4]]);

    // 지난 1일을 따로 열어 두고 오늘 한 칸을 더 적은 뒤, 1일의 횟수만 바꿔 저장한다
    const past = await context.newPage();
    await gotoDay(past, '2026-12-22T09:05:00', '?s=2026-12-17&d=1');
    await past.locator('#f-per').fill('5');
    await old.locator('#f-run').fill('3');
    await old.locator('#f-fix').fill('4');
    await old.getByRole('button', { name: COPY.runs.add }).click();
    // 적는 중인 탭은 다시 그려도 적던 칸이 남는다
    await past.waitForTimeout(200);
    assert.equal(await past.locator('#f-per').inputValue(), '5');
    await done(past);
    const t = await stored(past);
    assert.deepEqual([t.d1, t.runs.length, t.path], [{ perWeek: 5, minutes: 30 }, 2, 'scheduled']);
    await shot(old, log, '6-back');

    // 6일에 적다 만 칸은 날이 바뀐 뒤 돌아온 7일째 칸에 그대로 있다
    await past.close();
    await old.locator('#f-run').fill('1.5');
    await comeBack(old, '2026-12-23T00:05:00');
    assert.deepEqual([await h1(old), await old.locator('#f-run').inputValue()], [COPY.day7.title, '1.5']);
    // 7일째에 적던 탭에서 계산해도 다른 탭에서 고친 1일 값은 남고, 화면의 계산도 새 값으로 바뀐다
    await old.locator('.runs button').first().click();
    await old.locator('#f-run').fill('4');
    await old.locator('#f-fix').fill('6');
    await old.locator('.runs button').first().click();
    assert.deepEqual([await old.locator('#t-run').inputValue(), await old.locator('#t-fix').inputValue()], ['4', '6'], '마지막 줄을 지워도 적던 두 칸이 남는다');
    const won = await context.newPage();
    await gotoDay(won, '2026-12-23T00:06:00', '?s=2026-12-17&d=1');
    await won.locator('#f-min').fill('45');
    await won.locator('#f-won').fill('20000');
    await done(won);
    await old.waitForFunction(() => document.querySelector('#t-before')?.value === '45');
    await old.getByRole('button', { name: COPY.day7.times_save }).click();
    const u = await stored(old);
    assert.deepEqual([u.d1, u.runs], [{ perWeek: 5, minutes: 45, hourly: 20000 }, [{ run: 4, fix: 6 }]]);
    assert.equal(await old.locator('#f-run').inputValue(), '', '적어 둔 칸을 새 칸에 다시 옮기지 않는다');

    // 7일째에 한 시간의 값을 적는 사이 다른 탭에서 1일 시간을 채워도 그 칸이 남고, 누르면 함께 저장된다
    await won.evaluate((s) => localStorage.setItem('synk-ai-homework-v1', JSON.stringify(s)), { ...u, d1: {} });
    await old.reload();
    await old.locator('#t-won').fill('25000');
    await won.reload();
    await won.locator('#f-per').fill('2');
    await won.locator('#f-min').fill('20');
    await done(won);
    await old.waitForFunction(() => document.querySelector('#t-before')?.value === '20');
    assert.equal(await old.locator('#t-won').inputValue(), '25000');
    await old.getByRole('button', { name: COPY.day7.times_save }).click();
    assert.deepEqual((await stored(old)).d1, { perWeek: 2, minutes: 20, hourly: 25000 });
    await old.getByRole('button', { name: COPY.day7.applied }).waitFor();
  } finally { await 닫기(context); }
}

// 열어 둔 시작 쪽에서 시작하거나 새 일로 비워도 다른 탭에서 하던 과정은 남고, 비운 과정은 옛 탭이 되살리지 않는다
async function keepOthers(browser) {
  const { context, page: landing, log } = await open(browser, 'keep-others-390', { width: 390, height: 844 });
  try {
    await gotoDay(landing, '2026-12-20T08:30:00', '');
    const alarm = await context.newPage();
    await gotoDay(alarm, '2026-12-20T09:00:00');
    await alarm.locator('#f-run').fill('2');
    await alarm.locator('#f-fix').fill('5');
    await done(alarm);
    await landing.getByRole('button', { name: COPY.start.today_start }).click();
    assert.equal(await h1(landing), COPY.days[0].title);
    await alarm.reload();
    assert.deepEqual([await h1(alarm), await runRows(alarm)], [COPY.days[3].title, [row(1, '2분', '5분')]]);

    // 12-17 과정이 지금 과정일 때 새 일을 들고 와 비운다. 12-20 과정은 남고, 열려 있던 12-17 탭은 시작 쪽으로 간다
    const other = await context.newPage();
    await gotoDay(other, '2026-12-20T09:09:00', '?s=2026-12-17&d=1');
    await other.locator('#f-task').fill('재고 조사');
    await done(other);
    await gotoDay(other, '2026-12-20T09:10:00', '?role=shop&task=reply');
    await other.getByRole('button', { name: COPY.common.entry_restart }).click();
    await other.getByRole('button', { name: COPY.start.today_start }).waitFor();
    await alarm.getByRole('button', { name: COPY.start.today_start }).waitFor();
    const s = await stored(other);
    assert.deepEqual([s.s, s.task], [null, '자주 오는 문의 답장']);
    await gotoDay(other, '2026-12-20T09:20:00', '?s=2026-12-20');
    assert.equal(await h1(other), COPY.days[0].title);
    await shot(other, log, '1-kept');
  } finally { await 닫기(context); }
}

// 다른 시작일의 주소를 열어도 두 과정이 섞이지 않고, 지난 과정의 카드는 그 주소에 남는다. 시작일을 잘못 적은 주소는 시작 쪽을 연다
async function otherStarts(browser) {
  const seed = { v: 1, s: '2026-12-10', time: null, task: '지난주 주문 정리', done: [1, 7], d1: { minutes: 30, perWeek: 3 }, runs: [{ run: 2, fix: 5 }], path: 'scheduled', answer: 'applied', band: '30plus' };
  const { context, page, log } = await open(browser, 'other-start-390', { width: 390, height: 844, seed });
  try {
    await gotoDay(page, '2026-12-23T09:00:00', '?s=2026-12-17');
    assert.equal(await page.locator('.card').count(), 0);
    await page.getByRole('button', { name: COPY.day7.path_calendar }).click();
    await gotoDay(page, '2026-12-23T09:00:00', '?s=2026-12-10');
    assert.match(await page.locator('.card').innerText(), /지난주 주문 정리/);
    await gotoDay(page, '2026-12-23T09:00:00', '?s=2026-12-17');
    assert.deepEqual([(await stored(page)).path, await page.locator('.card').count()], ['calendar', 0]);
    // 하던 과정이 있는 기기에서 끝에 마침표가 붙은 주소를 열면 시작 쪽이 나오고, 거기서 시작해도 하던 기록을 비우지 않는다
    await gotoDay(page, '2026-12-23T09:00:00', '?s=2026-12-17.');
    assert.equal(flat(await h1(page)), flat(COPY.start.title));
    await shot(page, log, '0-bad-start');
    await page.getByRole('button', { name: COPY.start.today_start }).click();
    const s = await stored(page);
    assert.deepEqual([s.s, s.path], ['2026-12-17', 'calendar']);
    // 다른 과정의 달력 넣기 주소에서 시작해도 끝난 과정의 카드는 그 주소에 남는다
    await gotoDay(page, '2026-12-23T09:00:00', '?s=2026-12-10');
    await gotoDay(page, '2026-12-23T09:00:00', '?s=2026-12-20&cal=1');
    await page.getByRole('button', { name: COPY.start.today_start }).click();
    assert.equal((await stored(page)).s, '2026-12-20');
    await gotoDay(page, '2026-12-23T09:00:00', '?s=2026-12-10');
    assert.match(await page.locator('.card').innerText(), /지난주 주문 정리/);
  } finally { await 닫기(context); }
}

// 앱 안에서 Google 창을 닫고 주소를 복사해 Safari로 옮기면, 달력 파일 단추와 들고 온 일이 그대로 있다
async function inAppMove(browser) {
  const { context, page } = await open(browser, 'kakao-move-390', { width: 390, height: 844, ua: INSTAGRAM });
  let url;
  try {
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.copied = t; } } }));
    await gotoDay(page, '2026-12-17T08:00:00', '?role=shop&task=reply');
    const [popup] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: COPY.start.google_button }).click()]);
    await popup.close();
    await page.getByRole('button', { name: COPY.start.copy_link }).click();
    await page.getByText(COPY.start.copied).waitFor();
    url = await page.evaluate(() => window.copied);
    assert.equal(new URL(page.url()).search, '?role=shop&task=reply', '메뉴로 다른 브라우저를 열어도 시작 쪽이다');
    await page.getByRole('link', { name: COPY.start.open_day1 }).click();
    assert.equal(await h1(page), COPY.days[0].title);
  } finally { await 닫기(context); }
  // 받는 브라우저에 어제 시작한 다른 과정이 있어도 달력 단추가 나온다
  const safari = await open(browser, 'safari-move-390', { width: 390, height: 844, ua: SAFARI, seed: { v: 1, s: '2026-12-16', time: null, task: '재고 조사', done: [1], d1: {}, runs: [] } });
  try {
    await gotoDay(safari.page, '2026-12-17T08:03:00', new URL(url).search);
    assert.match(await safari.page.locator('.task-line').innerText(), /자주 오는 문의 답장/);
    assert.equal(new URL(safari.page.url()).search, '?role=shop&task=reply', '즐겨찾기해도 다음 날 그날 숙제가 열리는 주소다');
    // 달력 파일도 열기만 한 것이라 넣었다고 하지 않는다
    await safari.page.evaluate(() => document.addEventListener('click', (e) => { if (e.target.closest('a[download]')) e.preventDefault(); }, true));
    await safari.page.getByRole('link', { name: COPY.start.ics_button }).click();
    assert.equal(await safari.page.locator('.confirm').innerText(), COPY.start.ics_opened.replace('{time}', '오늘 오전 9:00'));
    await shot(safari.page, safari.log, '0-ics');
  } finally { await 닫기(safari.context); }
}

// 문의 답장을 고른 사장님의 4일 요청문, 새 기기에서 연 7일째의 줄일 일과 적다 만 칸, 시간을 고친 뒤의 구간
async function ownTask(browser) {
  const { context, page, log } = await open(browser, 'own-task-390', { width: 390, height: 844, seed: { v: 1, s: '2026-12-17', time: null, task: '자주 오는 문의 답장', done: [1], d1: { minutes: 30, perWeek: 3 }, runs: [] } });
  try {
    await gotoDay(page, '2026-12-20T09:00:00');
    assert.equal(await page.locator('.sheet .frame').textContent(), COPY.days[3].template_any.replace('{task}', '자주 오는 문의 답장'));
    await done(page);
    assert.equal(await page.locator('.done-row .status').innerText(), `${COPY.common.time_missing} ${COPY.common.done_after_nocal}`);
    await shot(page, log, '4-own-task');

    await page.evaluate(() => localStorage.clear());
    await gotoDay(page, '2026-12-23T09:00:00');
    await page.getByRole('button', { name: COPY.day7.path_calendar }).click();
    const typed = ['재입고 문의 답장', '10', '3', '5', '5', '20,000'];
    for (const [i, id] of ['t-task', 't-before', 't-per', 't-run', 't-fix', 't-won'].entries()) await page.locator(`#${id}`).fill(typed[i]);
    await page.getByRole('button', { name: COPY.day7.path_calendar }).click();
    await page.getByRole('button', { name: COPY.day7.path_scheduled }).click();
    assert.deepEqual(await values(page), typed, '길을 다시 골라도 적던 칸이 남는다');
    await shot(page, log, '7-times');
    await page.getByRole('button', { name: COPY.day7.times_save }).click();
    await page.getByRole('button', { name: COPY.day7.applied }).click();
    await page.locator('.bands .calc').click();
    assert.match(await page.locator('.card').innerText(), /재입고 문의 답장[\s\S]*아직 줄지 않았어요/);
    // 1일로 돌아가 전에 걸리던 시간을 바로잡으면, 옛 계산을 보고 고른 구간은 비우고 다시 묻는다
    await page.locator('.past').getByRole('link', { name: '1일' }).click();
    await page.locator('#f-min').fill('30');
    await done(page);
    await page.getByRole('link', { name: COPY.common.today_link }).click();
    assert.equal(await page.locator('.bands [aria-pressed="true"]').count(), 0);
    assert.equal(await page.locator('.card').count(), 0);
    assert.match(await page.locator('.bands .calc').innerText(), new RegExp(COPY.day7.band_30plus));
  } finally { await 닫기(context); }
}

화면시험({ 분: 8 }, async () => {
  const browser = await chromium.launch(process.env.SYNK_PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.SYNK_PLAYWRIGHT_CHROMIUM } : { channel: 'chrome' });
  try {
    // 서로 다른 브라우저 자리라 두 줄로 함께 걷는다. 진짜 클립보드를 쓰는 것은 앞줄에만 둔다. 이름을 주면 그 걸음만 걷는다
    const only = process.argv.slice(2);
    const line = async (steps) => { for (const [name, step] of steps) if (!only.length || only.includes(name)) await step(); };
    const lines = await Promise.allSettled([
      line([['walk-1440', () => walk(browser, 'walk-1440', 1440, 900)], ['walk-390', () => walk(browser, 'walk-390', 390, 844)], ['walk-320', () => walk(browser, 'walk-320', 320, 640)], ['inApp', () => inApp(browser)]]),
      line([['blocked', () => blockedStorage(browser)], ['fullRuns', () => fullRuns(browser)], ['twoTabs', () => twoTabs(browser)], ['keepOthers', () => keepOthers(browser)], ['otherStarts', () => otherStarts(browser)], ['inAppMove', () => inAppMove(browser)], ['ownTask', () => ownTask(browser)]]),
    ]);
    const broken = lines.filter((l) => l.status === 'rejected').map((l) => l.reason);
    if (broken.length) throw broken.length === 1 ? broken[0] : new AggregateError(broken, broken.map((e) => e.stack).join('\n'));
  } finally {
    fs.writeFileSync(path.join(run, 'result.json'), JSON.stringify(results, null, 2));
    await 닫기(browser);
  }
  for (const log of results) {
    assert.deepEqual(log.errors, [], `${log.name} 콘솔 오류`);
    assert.deepEqual(log.unexpected, [], `${log.name} 바깥 요청`);
    assert.deepEqual(log.missing, [], `${log.name} 없는 파일`);
    for (const a of log.actions) {
      assert.deepEqual(Object.keys(a), ['판', '쪽', '행동']);
      assert.equal(a.판, 'action-v1');
      assert.equal(a.쪽, HOMEWORK_PAGE);
      assert.ok(HOMEWORK_ACTIONS.includes(a.행동));
    }
  }
  console.log(`통과: ${results.length}벌, 캡처 ${results.reduce((n, l) => n + l.shots.length, 0)}장 → ${path.relative(ROOT, run)}`);
});
