'use strict';
/* 하루 세 문제 관용구 마감 점검: 390×844 휴대폰 화면에서 잘린 글, 넘치는 줄, 겹침을 본다.
 *   node experiences/idiom-daily/qa/shoot.cjs
 * 찍는 그림(qa/): 1-first.png 첫 문제 · 2-answered.png 답한 뒤 · 3-done.png 끝 화면 · 4-q2.png · 5-q3.png · 6-blocked.png
 * 그리고 15문제 × 꼴 셋을 하나씩 열어 답까지 눌러 보며 넘침을 센다. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { 화면시험, 닫기 } = require('../../../tools/lib/화면시험.cjs');

const ROOT = path.resolve(__dirname, '..');
const OUT = __dirname;
const TODAY = '2026-12-02';
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' };
const SAY_OUT = path.join(__dirname, 'hear-and-say-20261205');
const KEY = 'synk.idiomDaily.v1';

async function serve() {
  const shared = (await import('../../play-common/me/build.mjs')).files(); // SYNK 앱들이 함께 부르는 /assets/me/
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    // synk.im 공용 방문 셈 태그는 이 폴더 밖에 있다. 시험 주소에서는 셈도 하지 않으니 빈 모듈로 답한다
    if (url === '/assets/v10/visit-count.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(''); return; }
    if (url.startsWith('/assets/me/') && shared[path.basename(url)]) { res.writeHead(200, { 'content-type': TYPES[path.extname(url)] || 'application/octet-stream' }); res.end(shared[path.basename(url)]); return; }
    const file = path.join(ROOT, url.endsWith('/') ? url + 'index.html' : url);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

// 넘침 · 잘림 · 겹침 셈
const MEASURE = () => {
  const out = [];
  const vw = window.visualViewport ? window.visualViewport.width : innerWidth;
  if (document.documentElement.scrollWidth > vw + 0.5) out.push(`가로 넘침 ${document.documentElement.scrollWidth} > ${vw}`);
  for (const el of document.querySelectorAll('main *')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (r.right > vw + 0.5 || r.left < -0.5) out.push(`화면 밖: ${el.className || el.tagName} ${Math.round(r.left)}~${Math.round(r.right)}`);
    const cs = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible' && el.tagName !== 'INPUT') out.push(`잘림(가로): ${el.className || el.tagName}`);
  }
  // 겹침: 글이 있는 잎 요소의 가운데를 다른 요소가 덮는지
  for (const el of document.querySelectorAll('main p, main h1, main h2, main .txt, main .mark, main .tile, main .w, main .m, main .again, main .tag, main .lbl, main .src')) {
    const r = el.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > innerHeight) continue;
    const x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 10);
    const hit = document.elementFromPoint(x, y);
    if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) out.push(`겹침: ${el.className || el.tagName} 위에 ${hit.className || hit.tagName}`);
  }
  return out;
};

async function newPage(browser, base, seed, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR' });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00`));
  if (opts.blockStorage) {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
    });
  } else if (seed) {
    await page.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [KEY, JSON.stringify(seed)]);
  }
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // 크롬이 따로 묻는 /favicon.ico 404는 이 쪽의 일이 아니다. 쪽이 부르는 파일의 실패는 아래 response에서 경로와 함께 센다
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page, errors };
}

// ── 듣기 · 천천히 · 내 목소리 녹음과 이어 듣기(가짜 마이크) ─────────────────
// getUserMedia를 감싸 받은 스트림을 모으고(살아 있는 트랙 셈), 허락을 늦추거나 거절하게 바꿔 끼운다.
// 크로미움 가짜 마이크에는 허락 창이 없으니, 허락을 5초 넘게 늦춘 경우는 getUserMedia를 늦게 답하게 바꿔 끼워 시험한다(설계 검토 P3 ②).
// __played에는 play()가 실제로 성공한 소리만 쌓는다(NotSupportedError 같은 실패는 __playFailed로 따로 센다).
// blockFirst가 참이면 첫 play() 한 번을 브라우저가 막은 것처럼 NotAllowedError로 거절한다.
const SAY_INIT = ({ delay, deny, noRecorder, blockFirst }) => {
  window.__played = [];
  window.__playFailed = [];
  window.__streams = [];
  window.__blockNext = !!blockFirst;
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function playSpy() {
    const src = this.src;
    if (window.__blockNext) {
      window.__blockNext = false;
      window.__playFailed.push({ src, name: 'NotAllowedError' });
      return Promise.reject(new DOMException('play() blocked', 'NotAllowedError'));
    }
    return play.call(this).then(
      (v) => { window.__played.push(src); return v; },
      (e) => { window.__playFailed.push({ src, name: e && e.name }); throw e; });
  };
  if (noRecorder) { delete window.MediaRecorder; window.MediaRecorder = undefined; }
  const md = navigator.mediaDevices;
  if (!md) return;
  const real = md.getUserMedia.bind(md);
  md.getUserMedia = async (c) => {
    if (delay) await new Promise((ok) => setTimeout(ok, delay));
    if (deny) throw new DOMException('Permission denied', 'NotAllowedError');
    const s = await real(c);
    window.__streams.push(s);
    return s;
  };
  window.__live = () => window.__streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === 'live').length;
};
const SAY_BANNED = /점수|정답|오답|틀렸|맞았|score|correct|wrong/i;

async function sayChecks(base, data, problems) {
  fs.mkdirSync(SAY_OUT, { recursive: true });
  const result = {};
  const launchArgs = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: launchArgs })
    .catch(() => chromium.launch({ channel: 'msedge', headless: true, args: launchArgs }));
  const open = async (name, init = {}, opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR', permissions: ['microphone'] });
    const page = await ctx.newPage();
    await page.addInitScript(SAY_INIT, init);
    if (opts.oldData) {
      await page.route('**/data.json*', async (route) => {
        const old = { ...data, items: data.items.map(({ example, ...rest }) => ({ ...rest, example: { ko: example.ko, say: example.say } })) };
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(old) });
      });
    }
    const errors = [], requests = [], audio = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    // 크롬이 따로 묻는 /favicon.ico 404만 거른다(위 newPage와 같은 까닭). 이 요청은 response로 오지 않고 콘솔에만 남는다.
    // 쪽이 부르는 소리 · 자산 · 스크립트의 실패는 아래 response에서 경로와 함께 세고, 그 밖의 콘솔 오류는 모두 센다
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const from = (m.location() && m.location().url) || '';
      if (m.text().startsWith('Failed to load resource') && /\/favicon\.ico(?:[?#]|$)/.test(from)) return;
      errors.push(m.text());
    });
    page.on('request', (r) => requests.push({ url: r.url(), method: r.method(), body: r.postDataBuffer() }));
    page.on('response', (r) => {
      const at = new URL(r.url()).pathname;
      if (r.url().includes('/assets/say/')) audio.push({ path: at, status: r.status() });
      if (r.status() >= 400) errors.push(`${r.status()} ${at}`);
    });
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const fail = (msg) => problems.push(`${name}: ${msg}`);
    return { ctx, page, errors, requests, audio, fail };
  };
  const answerFirst = async (page) => { await page.locator('.pick').first().click(); await page.waitForSelector('.after'); };
  const itemOf = async (page) => {
    const say = await page.textContent('.after .say');
    return data.items.find((x) => x.example.say === say);
  };
  try {
    // 1) 허락: 듣기 · 천천히 · 녹음 · 이어 듣기 · 트랙 닫힘 · 녹음 중 바깥 요청 0
    {
      const t = await open('허락');
      const { page, fail } = t;
      if (t.audio.length) fail('답하기 전에 소리 파일을 받았다');
      await answerFirst(page);
      const item = await itemOf(page);
      if (await page.evaluate(() => window.__played.length)) fail('누르기 전에 소리가 났다');
      await page.screenshot({ path: path.join(SAY_OUT, 'say-answered-390.png'), fullPage: true });
      problems.push(...(await page.evaluate(MEASURE)).map((p) => `허락 답한 뒤: ${p}`));
      await page.click('.hear');
      await page.waitForFunction(() => window.__played.length === 1);
      await page.waitForTimeout(300);
      const played1 = await page.evaluate(() => window.__played[0]);
      if (!played1.endsWith(item.example.audio.normal)) fail(`듣기가 다른 소리를 틀었다 ${played1}`);
      await page.click('.listen .slow');
      await page.waitForFunction(() => window.__played.length === 2);
      await page.waitForTimeout(300);
      const played2 = await page.evaluate(() => window.__played[1]);
      if (!played2.endsWith(item.example.audio.slow)) fail(`천천히가 다른 소리를 틀었다 ${played2}`);
      for (const want of [item.example.audio.normal, item.example.audio.slow]) {
        if (!t.audio.some((a) => a.path.endsWith(want) && (a.status === 200 || a.status === 206))) fail(`소리 요청 200이 없다 ${want} ${JSON.stringify(t.audio)}`);
      }
      if (!(await page.isVisible('text=녹음은 이 기기 밖으로 나가지 않아요'))) fail('기기 밖으로 나가지 않는다는 안내가 없다');
      const before = t.requests.length;
      await page.click('.rec-go');
      await page.waitForSelector('.rec-go.on');
      await page.waitForTimeout(1200);
      await page.screenshot({ path: path.join(SAY_OUT, 'say-recording-390.png'), fullPage: true });
      problems.push(...(await page.evaluate(MEASURE)).map((p) => `녹음 중: ${p}`));
      if ((await page.locator('.rec-bar').count()) !== 1) fail('녹음 중 막대가 하나가 아니다');
      await page.click('.rec-go.on');
      await page.waitForSelector('.rec-again');
      await page.waitForFunction(() => window.__played.length >= 4, null, { timeout: 15000 });
      const played = await page.evaluate(() => window.__played.slice(2));
      if (!(played[0].endsWith(item.example.audio.normal) && played[1].startsWith('blob:'))) fail(`이어 듣기 차례가 다르다 ${JSON.stringify(played)}`);
      await page.waitForTimeout(2500);
      const live = await page.evaluate(() => window.__live());
      if (live) fail(`녹음이 끝났는데 살아 있는 마이크 트랙 ${live}개`);
      const during = t.requests.slice(before);
      const outside = during.filter((r) => !r.url.startsWith('blob:') && !r.url.startsWith('data:') && !(r.url.startsWith(base) && new URL(r.url).pathname.startsWith('/assets/say/')));
      if (outside.length) fail(`녹음 뒤 새로 나간 요청 ${outside.map((r) => r.url).join(', ')}`);
      if (t.requests.some((r) => r.body && r.body.length)) fail('본문이 있는 요청이 있다');
      const sayText = await page.textContent('.after');
      const recText = (await page.textContent('.listen')) + (await page.textContent('.rec'));
      if (SAY_BANNED.test(recText)) fail(`듣기 · 녹음 칸에 판정 글이 있다: ${recText}`);
      await page.screenshot({ path: path.join(SAY_OUT, 'say-compared-390.png'), fullPage: true });
      problems.push(...(await page.evaluate(MEASURE)).map((p) => `견준 뒤: ${p}`));
      // 다음 문제 · 끝 화면의 작은 듣기
      await page.click('.q > .primary');
      for (let i = 0; i < 2; i += 1) {
        await page.waitForSelector('.pick:not([disabled])');
        await page.locator('.pick').first().click();
        await page.click('.q > .primary');
      }
      await page.waitForSelector('.done');
      await page.waitForTimeout(400);
      problems.push(...(await page.evaluate(MEASURE)).map((p) => `끝 화면: ${p}`));
      await page.screenshot({ path: path.join(SAY_OUT, 'say-done-390.png'), fullPage: true });
      const minis = await page.locator('.learned .mini').count();
      if (minis !== 3) fail(`끝 화면 듣기가 ${minis}개`);
      const n = await page.evaluate(() => window.__played.length);
      await page.locator('.learned .mini').nth(2).click();
      await page.waitForFunction((k) => window.__played.length === k + 1, n);
      t.errors.forEach((e) => fail(`오류 ${e}`));
      const failedPlays = await page.evaluate(() => window.__playFailed);
      if (failedPlays.length) fail(`재생에 실패한 소리 ${JSON.stringify(failedPlays)}`);
      result.허락 = { 소리요청: t.audio.length, 이어듣기: played.slice(0, 2).map((u) => (u.startsWith('blob:') ? 'blob(내 녹음)' : new URL(u).pathname)), 살아있는트랙: live, 녹음뒤바깥요청: outside.length, sayText: sayText.slice(0, 0) };
      await t.ctx.close();
    }
    // 1-2) 녹음 뒤 이어 듣기를 브라우저가 막음: 「견주어 듣기」가 보이고, 누르면 원어민 다음 내 녹음이 나오고 보통 단추로 돌아온다
    {
      const t = await open('이어 듣기 막힘');
      const { page, fail } = t;
      await answerFirst(page);
      const item = await itemOf(page);
      await page.click('.rec-go');
      await page.waitForSelector('.rec-go.on');
      await page.waitForTimeout(800);
      await page.evaluate(() => { window.__blockNext = true; });
      await page.click('.rec-go.on');
      await page.waitForSelector('.rec-again.blocked');
      const label = await page.textContent('.rec-again.blocked .rec-go');
      if (!label.includes('견주어 듣기')) fail(`막힌 뒤 단추 글이 다르다 ${label}`);
      if (await page.evaluate(() => window.__played.length)) fail('막혔는데 소리가 났다고 센다');
      await page.screenshot({ path: path.join(SAY_OUT, 'say-blocked-390.png'), fullPage: true });
      problems.push(...(await page.evaluate(MEASURE)).map((p) => `이어 듣기 막힘: ${p}`));
      await page.click('.rec-again.blocked .rec-go');
      await page.waitForFunction(() => window.__played.length >= 2, null, { timeout: 15000 });
      const played = await page.evaluate(() => window.__played.slice(0, 2));
      if (!(played[0].endsWith(item.example.audio.normal) && played[1].startsWith('blob:'))) fail(`다시 누른 뒤 이어 듣기 차례가 다르다 ${JSON.stringify(played)}`);
      await page.waitForSelector('.rec-again:not(.blocked) .slow', { timeout: 15000 });
      const failed = await page.evaluate(() => window.__playFailed.filter((x) => x.name !== 'NotAllowedError'));
      if (failed.length) fail(`재생에 실패한 소리 ${JSON.stringify(failed)}`);
      t.errors.forEach((e) => fail(`오류 ${e}`));
      result.이어듣기막힘 = { 견주어듣기단추: true, 다시누른뒤: played.map((u) => (u.startsWith('blob:') ? 'blob(내 녹음)' : new URL(u).pathname)), 보통단추로돌아옴: true };
      await t.ctx.close();
    }
    // 2) 거절: 안내 한 줄, 듣기는 그대로
    {
      const t = await open('거절', { deny: true });
      await answerFirst(t.page);
      await t.page.click('.rec-go');
      await t.page.waitForSelector('text=이 앱 안에서는 녹음이 안 돼요. 듣기는 그대로 돼요');
      if (await t.page.locator('.rec-go').count()) t.fail('거절 뒤에도 녹음 단추가 있다');
      await t.page.click('.hear');
      await t.page.waitForFunction(() => window.__played.length === 1);
      await t.page.screenshot({ path: path.join(SAY_OUT, 'say-denied-390.png'), fullPage: true });
      problems.push(...(await t.page.evaluate(MEASURE)).map((p) => `거절: ${p}`));
      t.errors.forEach((e) => t.fail(`오류 ${e}`));
      result.거절 = '안내 한 줄 · 듣기 됨';
      await t.ctx.close();
    }
    // 3) 허락을 6.5초 늦춤: 기다림 글, 5초 뒤 덧붙임, 그 뒤 녹음 시작
    {
      const t = await open('늦은 허락', { delay: 6500 });
      await answerFirst(t.page);
      await t.page.click('.rec-go');
      await t.page.waitForSelector('text=마이크 허락을 기다리고 있어요');
      await t.page.waitForSelector('text=이 앱 안에서 녹음이 안 되면 듣기만 해도 돼요', { timeout: 7000 });
      await t.page.screenshot({ path: path.join(SAY_OUT, 'say-waiting-390.png'), fullPage: true });
      problems.push(...(await t.page.evaluate(MEASURE)).map((p) => `기다림: ${p}`));
      await t.page.waitForSelector('.rec-go.on', { timeout: 5000 });
      await t.page.click('.rec-go.on');
      await t.page.waitForSelector('.rec-again');
      await t.page.waitForTimeout(800);
      const live = await t.page.evaluate(() => window.__live());
      if (live) t.fail(`살아 있는 트랙 ${live}개`);
      t.errors.forEach((e) => t.fail(`오류 ${e}`));
      result.늦은허락 = { 기다림글: true, 덧붙임: true, 녹음시작: true, 살아있는트랙: live };
      await t.ctx.close();
    }
    // 4) 허락이 오기 전에 다음 문제로: 받은 트랙을 곧바로 닫는다
    {
      const t = await open('허락 전 넘김', { delay: 2500 });
      await answerFirst(t.page);
      await t.page.click('.rec-go');
      await t.page.click('.q > .primary');
      await t.page.waitForSelector('.pick:not([disabled])');
      await t.page.waitForTimeout(3500);
      const got = await t.page.evaluate(() => window.__streams.length);
      const live = await t.page.evaluate(() => window.__live());
      if (live) t.fail(`살아 있는 트랙 ${live}개`);
      if (!got) t.fail('늦은 허락이 오지 않아 시험이 되지 않았다');
      t.errors.forEach((e) => t.fail(`오류 ${e}`));
      result.허락전넘김 = { 받은스트림: got, 살아있는트랙: live };
      await t.ctx.close();
    }
    // 5) 녹음을 지원하지 않는 브라우저: 녹음 단추가 없고 듣기는 된다
    {
      const t = await open('녹음 없음', { noRecorder: true });
      await answerFirst(t.page);
      if (await t.page.locator('.rec, .rec-go').count()) t.fail('녹음 단추가 보인다');
      if (!(await t.page.locator('.hear').count())) t.fail('듣기 단추가 없다');
      t.errors.forEach((e) => t.fail(`오류 ${e}`));
      result.녹음없음 = '녹음 단추 없음 · 듣기 있음';
      await t.ctx.close();
    }
    // 6) 소리 칸이 없는 옛 data.json: 글만 보이고 오류 없음, 세 문제 끝까지 누르기 6번
    {
      const t = await open('옛 자료', {}, { oldData: true });
      let clicks = 0;
      for (let i = 0; i < 3; i += 1) {
        await t.page.waitForSelector('.pick:not([disabled])');
        await t.page.locator('.pick').first().click(); clicks += 1;
        if (i === 0 && ((await t.page.locator('.hear').count()) || !(await t.page.locator('.after .say').count()))) t.fail('옛 자료에서 문장 또는 듣기 표시가 다르다');
        await t.page.click('.q > .primary'); clicks += 1;
      }
      await t.page.waitForSelector('.done');
      if (await t.page.locator('.learned .mini').count()) t.fail('옛 자료 끝 화면에 듣기가 있다');
      t.errors.forEach((e) => t.fail(`오류 ${e}`));
      result.옛자료 = { 세문제누르기: clicks };
      await t.ctx.close();
    }
  } finally {
    await browser.close();
  }
  return result;
}

화면시험({ 분: 6 }, async () => {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}/`;
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data.json'), 'utf8'));
  const browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => chromium.launch({ channel: 'msedge', headless: true }));
  const problems = [];
  try {
    // 지난 이틀을 끝냈고, 어제 하나를 헷갈린 사람
    const core = await import(path.join(ROOT, 'core.mjs').replace(/\\/g, '/').replace(/^([A-Z]):/, 'file:///$1:'));
    let s = core.emptyState();
    for (const [d, res] of [['2026-11-29', [true, true, true]], ['2026-11-30', [true, false, true]], ['2026-12-01', [false, true, true]]]) {
      s = core.ensureToday(data.items, s, d);
      res.forEach((ok, i) => { s = core.answer(s, d, i, ok); });
    }
    const { ctx, page, errors } = await newPage(browser, base, s);
    const shot = async (name) => {
      problems.push(...(await page.evaluate(MEASURE)).map((p) => `${name}: ${p}`));
      await page.screenshot({ path: path.join(OUT, name), fullPage: true });
    };
    await shot('1-first.png');
    // 첫 문제는 일부러 틀린 답을 고른다(빨강 ✗와 초록 ✓가 함께 보이게)
    const wrong = await page.$$eval('.pick', (bs) => bs.length);
    const plan = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).days, KEY);
    const q0 = plan[TODAY].q[0];
    const item0 = data.items.find((x) => x.id === q0.id);
    const opts = core.choices(item0, q0.format, TODAY);
    await page.locator('.pick').nth(opts.findIndex((o) => !o.correct)).click();
    await page.waitForSelector('.after');
    await shot('2-answered.png');
    await page.click('.primary');
    await page.waitForSelector('.pick');
    await shot('4-q2.png');
    await page.locator('.pick').first().click();
    await page.click('.primary');
    await page.waitForSelector('.pick');
    await shot('5-q3.png');
    await page.locator('.pick').first().click();
    await page.click('.primary');
    await page.waitForSelector('.done');
    await page.waitForTimeout(400);
    await shot('3-done.png');
    // 다시 열면 끝 화면이 그대로 나온다
    await page.reload({ waitUntil: 'networkidle' });
    if (!(await page.$('.done'))) problems.push('다시 열었을 때 끝 화면이 아니다');
    problems.push(...errors.map((e) => `오류: ${e}`));
    await ctx.close();
    if (wrong < 2) problems.push('보기가 둘보다 적다');

    // 저장이 막힌 브라우저
    {
      const b = await newPage(browser, base, null, { blockStorage: true });
      for (let i = 0; i < 3; i += 1) {
        await b.page.locator('.pick').first().click();
        await b.page.click('.primary');
      }
      await b.page.waitForSelector('.done');
      await b.page.waitForTimeout(400);
      problems.push(...(await b.page.evaluate(MEASURE)).map((p) => `6-blocked: ${p}`));
      if (!(await b.page.textContent('.done')).includes('저장하지 못해요')) problems.push('저장 막힘 안내가 없다');
      await b.page.screenshot({ path: path.join(OUT, '6-blocked.png'), fullPage: true });
      problems.push(...b.errors.map((e) => `막힘 오류: ${e}`));
      await b.ctx.close();
    }

    // 15문제 × 꼴 셋: 첫 칸에 그 문제를 그 꼴로 세운 계획을 넣고 열어 답까지 누른다
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const page2 = await ctx2.newPage();
    await page2.clock.setFixedTime(new Date(`${TODAY}T09:00:00`));
    await page2.goto(base, { waitUntil: 'networkidle' });
    let checked = 0;
    for (const it of data.items) {
      for (const format of core.FORMATS) {
        const others = data.items.filter((x) => x.id !== it.id).slice(0, 2);
        const st = { v: 1, review: [], days: { [TODAY]: { q: [{ id: it.id, format, review: 'yesterday' }, ...others.map((o, i) => ({ id: o.id, format: core.FORMATS[(core.FORMATS.indexOf(format) + i + 1) % 3], review: null }))], a: [null, null, null] } } };
        await page2.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(st)]);
        await page2.reload({ waitUntil: 'networkidle' });
        problems.push(...(await page2.evaluate(MEASURE)).map((p) => `${it.idiom}/${format}: ${p}`));
        await page2.locator('.pick').first().click();
        await page2.waitForSelector('.after');
        problems.push(...(await page2.evaluate(MEASURE)).map((p) => `${it.idiom}/${format} 답한 뒤: ${p}`));
        checked += 1;
      }
    }
    await ctx2.close();
    const say = await sayChecks(base, data, problems);
    console.log(JSON.stringify({ 찍은그림: ['1-first.png', '2-answered.png', '3-done.png', '4-q2.png', '5-q3.png', '6-blocked.png'].map((f) => path.join(OUT, f)), 훑은화면: checked * 2, 듣기와녹음: say, 걸림: problems }, null, 1));
    if (problems.length) process.exitCode = 1;
  } finally {
    await 닫기(browser);
    server.close();
  }
});
