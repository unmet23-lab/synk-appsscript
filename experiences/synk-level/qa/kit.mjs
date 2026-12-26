// 화면 점검이 함께 쓰는 도구: 묶음을 https://synk.im/level/ 주소처럼 열고, 넘침과 가림을 보고, 캡처를 남긴다.
// 바깥으로는 아무것도 나가지 않는다. 크롬 자리는 SYNK_PLAYWRIGHT_CHROMIUM으로 바꾼다(없으면 설치된 Chrome).
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { chromium } from 'playwright';
import { build as buildMe } from '../../play-common/me/build.mjs';
import { build } from '../tools/build-synk-level.mjs';

const { 화면시험, 닫기 } = createRequire(import.meta.url)('../../../tools/lib/화면시험.cjs');
const ROOT = path.resolve(import.meta.dirname, '../../..'), PUBLIC = path.join(ROOT, 'experiences/synk-home-v2/public');
export const SITE = 'https://synk.im', PAGE = '/level/', KEY = 'synk.level.v1';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.mp3': 'audio/mpeg' };
const VISIT = `export const FORM = { action: 'https://docs.google.com/forms/d/e/test/formResponse', record: 'entry.1' };
export const pageOf = (href) => new URL(href).pathname; export const counting = () => true;`;
const LOCALE = { ko: 'ko-KR', en: 'en-US', mn: 'mn-MN' };
const NOW = '2026-12-24T15:30:00+09:00';
export const UA = {
  android: 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0 Mobile Safari/537.36 Instagram 350.0.0.0 Android',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0',
  safari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', // 아이패드의 사파리도 이렇게 적는다
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
};
let browser, dist, me, OUT; // me는 synk.im의 앱들이 함께 부르는 /assets/me/
const opened = new AsyncLocalStorage(); // 지금 도는 장면이 연 창들. 장면 하나가 창을 여럿 열어도 오류를 빠뜨리지 않고 다 닫는다

/** init은 [쪽에서 돌 함수, 넘길 값]. 앱이 켜지기 전에 돈다 */
/** linger를 켜면 알림이 4초 뒤에 걷히지 않는다. PC가 바빠 늦게 찍어도 알림과 글이 겹치는지 잰다 */
export async function open({ size = [390, 844], lang = 'ko', userAgent, now = NOW, hash = '', record = null, blocked = false, calm = true, audio = true, stop = null, linger = false, init = null } = {}) {
  const phone = size[0] < 900;
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone, locale: LOCALE[lang], timezoneId: 'Asia/Ulaanbaatar', reducedMotion: calm ? 'reduce' : 'no-preference', ...(userAgent ? { userAgent } : {}) });
  const page = await context.newPage(), errors = [], requests = [], state = { audio, stop };
  opened.getStore()?.push({ context, errors });
  page.setDefaultTimeout(30000); // 다른 일로 PC가 바쁘면 한 번 누르는 데 10초를 넘기도 한다
  page.on('console', (m) => { if (m.type() === 'error' && state.audio && !state.stop) errors.push(`콘솔 ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`오류 ${e.message}`));
  page.on('request', (r) => requests.push({ url: r.url(), body: r.postData() ?? '', referer: r.headers().referer ?? '' }));
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url()), ok = (body, type) => route.fulfill({ status: 200, contentType: type, body });
    if (url.origin === 'https://docs.google.com' || url.pathname === '/favicon.ico') return route.fulfill({ status: 204 });
    if (url.origin !== SITE || state.stop?.test(url.pathname)) return route.abort();
    if (url.pathname === '/assets/v10/visit-count.js') return ok(VISIT, 'text/javascript');
    if (url.pathname.endsWith('.mp3') && !state.audio) return route.abort();
    const inside = url.pathname.startsWith(PAGE), file = inside ? path.join(dist, url.pathname.slice(PAGE.length) || 'index.html') : url.pathname.startsWith('/assets/me/') ? path.join(me, url.pathname.slice(11)) : path.join(PUBLIC, url.pathname);
    if (!inside && !url.pathname.startsWith('/assets/')) return ok('<!doctype html><title>다른 쪽</title>', 'text/html');
    if (url.pathname.startsWith('/assets/favicon-synk-')) return route.fulfill({ status: 204 }); // 공개본에만 있는 그림이다
    // 공개된 서버처럼 이름이 꼭 같은 파일만 내준다. 윈도우는 크고 작은 글자와 끝의 빗금을 가리지 않고 있다고 답한다
    if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile() || path.basename(fs.realpathSync.native(file)) !== (url.pathname.split('/').pop() || 'index.html')) { errors.push(`없는 파일 ${url.pathname}`); return route.fulfill({ status: 404, body: '' }); }
    return ok(fs.readFileSync(file), MIME[path.extname(file)] ?? 'application/octet-stream');
  });
  await page.clock.setFixedTime(new Date(now));
  if (record || blocked) await page.addInitScript(([key, value, stop]) => {
    if (value && !sessionStorage.getItem('넣음')) { sessionStorage.setItem('넣음', '1'); localStorage.setItem(key, JSON.stringify(value)); }
    if (stop) Storage.prototype.setItem = () => { throw new DOMException('막힘', 'QuotaExceededError'); };
  }, [KEY, record, blocked]);
  if (linger) await page.addInitScript(() => { const real = window.setTimeout; window.setTimeout = (fn, ms, ...rest) => real(fn, ms === 4200 ? 120000 : ms, ...rest); });
  if (init) await page.addInitScript(...init);
  await page.goto(SITE + PAGE + hash, { waitUntil: 'networkidle' }); await awake(page);
  await page.evaluate(() => document.fonts.ready);
  return { page, context, errors, requests, state, size };
}
/** 앱이 다 켜졌다. PC가 바쁘면 받을 것을 다 받은 뒤에도 스크립트가 늦게 돈다 */
const awake = (page) => page.waitForSelector('html[data-ready]', { state: 'attached' });
export const again = async (page, waitUntil = 'networkidle') => { await page.reload({ waitUntil }); await awake(page); };
/** 넘침, 잘린 글, 하늘 글의 자리, 가려진 단추 */
export const look = (page) => page.evaluate(() => {
  const out = [], wide = Math.round(visualViewport.width), box = (el) => el.getBoundingClientRect(), shown = (el) => el && el.getClientRects().length > 0;
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('.vh, .shot') || !shown(el)) continue;
    const r = box(el);
    if (r.right > wide + 1 || r.left < -1) out.push(`넘침 ${el.tagName}.${el.className} ${Math.round(r.left)}~${Math.round(r.right)}`);
    if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible' && !el.matches('.url')) out.push(`잘림 ${el.tagName}.${el.className} ${el.scrollWidth}>${el.clientWidth}`);
  }
  const app = document.getElementById('app'), rise = app.hasAttribute('data-rise'), view = app.dataset.view, text = document.querySelector('#sky > .n, #sky > .q'), bar = box(document.getElementById('top')), pane = box(document.getElementById('pane'));
  // 밀려 올라오는 종이는 밀기 전에만 제목 아래에 있다
  if ((rise ? !document.getElementById('body').scrollTop : !app.hasAttribute('data-read')) && shown(text)) {
    const r = box(text), sheet = rise ? box(document.querySelector('.flat')) : pane;
    if (r.top < bar.bottom + 4) out.push(`하늘 글이 위 띠에 닿음 ${Math.round(r.top)} < ${Math.round(bar.bottom)}`);
    if (innerWidth < 900 ? r.bottom > sheet.top : r.right > pane.left) out.push('하늘 글이 판에 닿음');
  }
  // 큰 화면의 지면은 판과 떨어져 있고, 판 말고는 사진이 보인다. 휴대폰에는 서지 않는다
  const leaf = document.querySelector('.leaf');
  if (leaf && (innerWidth < 900 || box(leaf).right > pane.left - 24)) out.push(`지면이 판에 닿거나 작은 화면에 섬 ${Math.round(box(leaf).right)} > ${Math.round(pane.left)}`);
  // 사진 속 길의 표: 둘이 함께 보이고 서로, 하늘의 글, 판, 위 띠에 닿지 않는다
  const posts = [...document.querySelectorAll('.marks:not(.off) .flag')].filter(shown).map(box), hits = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  posts.forEach((r, i) => { if (posts.slice(0, i).some((p) => hits(p, r))) out.push('길의 표끼리 겹침'); if ([text && box(text), pane, bar].some((b) => b && hits(b, r))) out.push(`길의 표가 글이나 판에 닿음 ${i}`); });
  // 적힌 말끼리, 넣는 칸과 겹치지 않는지
  for (const note of document.querySelectorAll('.weak .note')) { const a = note.firstChild && (() => { const range = document.createRange(); range.selectNodeContents(note); return range.getBoundingClientRect(); })(), b = box(note.closest('.field').querySelector('input')); if (a && a.right > b.left - 2) out.push(`모자란 점수가 넣는 칸에 닿음 ${Math.round(a.right)} > ${Math.round(b.left)}`); }
  // 계단은 너비가 모두 같고 이름끼리 붙지 않는다
  const inked = (el) => { const range = document.createRange(); range.selectNodeContents(el); return range.getBoundingClientRect(); };
  const bars = [...document.querySelectorAll('.stairs i')].map((el) => box(el).width), names = [...document.querySelectorAll('.stairs span')].map(inked);
  if (bars.some((w) => Math.abs(w - bars[0]) > 1)) out.push(`계단 너비가 다름 ${bars.map(Math.round).join(' ')}`);
  names.forEach((r, i) => { if (i && r.left < names[i - 1].right + 2) out.push(`계단 이름이 붙음 ${i}`); });
  // 닫는 따옴표와 % 뒤의 조사는 앞말과 같은 줄에 선다. 마침표나 닫는 괄호로 시작하는 줄도, 「(」로 끝나는 줄도 없다
  for (const el of document.querySelectorAll('.q h1, .given, .why p, .para, .paper p')) {
    if (!shown(el)) continue;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), chars = [];
    while (walk.nextNode()) [...walk.currentNode.data].forEach((c, i) => { if (c !== '\u2060') chars.push([c, walk.currentNode, i]); });
    const top = (i) => { const range = document.createRange(), [, node, at] = chars[i]; range.setStart(node, at); range.setEnd(node, at + 1); const r = range.getBoundingClientRect(); return r.top + r.height / 2; };
    const solid = chars.map((_, i) => i).filter((i) => !/\s/.test(chars[i][0]));
    solid.forEach((i, n) => { const c = chars[i][0], prev = solid[n - 1], after = solid[n + 1], part = () => chars.slice(Math.max(0, i - 6), i + 5).map(([x]) => x).join(''); if (prev !== undefined && /[.,?!)」]/.test(c) && Math.abs(top(i) - top(prev)) > 9) out.push(`줄 첫머리에 부호가 섬 ${part()}`); if (after !== undefined && c === '(' && Math.abs(top(after) - top(i)) > 9) out.push(`괄호가 두 줄로 갈림 ${part()}`); });
    chars.forEach(([c], i) => { if (i && /[가-힣]/.test(chars[i + 1]?.[0] ?? '') && ((/[’”]/.test(c) && Math.abs(top(i) - top(i - 1)) > 9) || (/[’”%]/.test(c) && Math.abs(top(i + 1) - top(i)) > 9))) out.push(`줄 첫머리에 조사가 섬 ${chars.slice(Math.max(0, i - 6), i + 4).map(([x]) => x).join('')}`); });
  }
  const body = document.querySelector('#pane .body');
  // 답한 뒤에는 맞는 보기와 내가 고른 보기가 판 안에 보인다
  if (document.querySelector('.after .why')) for (const el of document.querySelectorAll('.choice.right, .choice.miss')) { if (!shown(el)) continue; const r = box(el), f = box(body); if (r.top < f.top - 1 || r.top > f.bottom - 24) out.push(`답한 보기가 판 밖에 있음 ${el.innerText.replace(/\s+/g, ' ').slice(0, 24)} ${Math.round(r.top)} (${Math.round(f.top)}~${Math.round(f.bottom)})`); }
  // 답한 뒤 풀이가 판의 첫 글이면 윗여백까지 다 보인다
  const first = body && [...body.querySelectorAll('.study > *, .study')].find((el) => el.classList.contains('after') && shown(el));
  if (first && innerWidth < 900 && body.scrollTop > 0 && box(first).top + body.scrollTop - box(body).top < 40) out.push(`판의 윗여백이 잘림 ${Math.round(body.scrollTop)}`);
  // 알림은 단추와 글을 가리지 않는다. 밀려 올라간 글은 판의 창 안에 보이는 만큼만 본다
  const tell = document.getElementById('toast');
  if (shown(tell)) {
    const t = box(tell), frame = box(body), wordy = (el) => el.matches('button, a, input, textarea') || [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
    const inner = [...body.querySelectorAll('*')].filter((el) => shown(el) && !el.closest('.vh') && wordy(el)).map((el) => [el, box(el)]).map(([el, r]) => [el, { left: r.left, right: r.right, top: Math.max(r.top, frame.top), bottom: Math.min(r.bottom, frame.bottom) }]).filter(([, r]) => r.bottom > r.top);
    for (const [el, r] of [...inner, ...[...document.querySelectorAll('#dock .btn, #sky > *')].filter((el) => shown(el) && !el.matches('.vh')).map((el) => [el, box(el)])]) if (hits(t, r)) out.push(`알림이 가림 ${(el.innerText || el.tagName).slice(0, 24)}`);
  }
  const room = document.querySelector('dialog[open]') ?? document.getElementById('dock');
  for (const el of room.querySelectorAll('.btn')) { const r = box(el), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!el.contains(hit)) out.push(`가려진 단추 ${el.textContent}`); }
  return out;
});
export async function shot(s, name, lang = 'ko') {
  await s.page.mouse.move(0, 0); // 앞에서 누른 자리에 마우스가 남아 있으면 단추가 눌린 색으로 찍힌다
  await s.page.waitForTimeout(120);
  await s.page.screenshot({ path: path.join(OUT, `${lang}-${s.size[0]}x${s.size[1]}-${name}.png`) });
  return (await look(s.page)).map((x) => `${name}: ${x}`);
}
export const view = (page) => page.getAttribute('#app', 'data-view');
/** 여러 자리를 한 번에 잰다. 따로 재면 그사이에 판이 움직인 값이 섞인다 */
export const boxes = (page, at) => page.evaluate(async (list) => { for (const _ of [0, 1]) await new Promise(requestAnimationFrame); return list.map((q) => { const { x, y, width, height } = document.querySelector(q).getBoundingClientRect(); return { x, y, width, height }; }); }, at);
/** 시계를 처음에서 ms만큼 간 때로 맞춘다. 점검의 시계는 서 있어서, 두 번 두드림처럼 사이를 재는 것은 이것으로 본다 */
export const clock = (page, from = NOW) => (ms) => page.clock.setFixedTime(new Date(Date.parse(from) + ms));
export const stored = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
/** 주소의 # 뒤. 창이 닫힌 다음에 떼므로, 바라는 꼴이 될 때까지 3초까지 기다렸다가 읽는다 */
export const hashOf = async (page, want = /^$/) => { await page.waitForFunction((w) => new RegExp(w).test(location.hash), want.source, { timeout: 3000 }).catch(() => {}); return page.evaluate(() => location.hash); };
export const actions = (requests) => requests.filter((r) => r.url.startsWith('https://docs.google.com')).map((r) => JSON.parse(new URLSearchParams(r.body).get('entry.1')));
/** 요청 하나의 주소, 본문, 보낸 곳을 푼 글로. 폼으로 나가는 글은 %로 두 번 적혀 있기도 하다 */
const plain = (text) => { try { return decodeURIComponent(text.replace(/\+/g, ' ')); } catch { return text.replace(/%[\da-f]{2}/gi, ' '); } };
export const saidIn = (r) => [r.url, r.body, r.referer].flatMap((x) => [plain(x), plain(plain(x))]);

/** 묶음을 지어 장면을 다섯씩 돌리고 걸린 것을 적는다. make는 build에 넘길 것(시험용 단원 따위) */
export const run = (scenes, { out, make, minutes = 15, only = process.argv.slice(2).find((x) => !x.startsWith('--'))?.split(',') ?? null }) => 화면시험({ 분: minutes }, async () => {
  const results = [];
  OUT = path.join(ROOT, out);
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  dist = build(path.join(OUT, 'dist'), make); me = buildMe(path.join(OUT, 'me'));
  browser = await chromium.launch({ ...(process.env.SYNK_PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.SYNK_PLAYWRIGHT_CHROMIUM } : { channel: 'chrome' }), args: ['--autoplay-policy=no-user-gesture-required', ...(process.platform === 'linux' ? ['--no-sandbox'] : [])] });
  try {
    const jobs = Object.entries(scenes).filter(([name]) => !only || only.some((x) => name.startsWith(x)));
    assert.ok(jobs.length, '그런 장면이 없다');
    await Promise.all(Array.from({ length: 5 }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const [name, scene] = job, all = [];
        try { const { s: _, bad, ...note } = await opened.run(all, scene); results.push({ 장면: name, 걸림: [...bad, ...all.flatMap((x) => x.errors)], ...note }); } catch (e) { results.push({ 장면: name, 걸림: [`멈춤 ${String(e.message).split('\n').slice(0, 6).join(' ')}`] }); }
        for (const { context } of all) await context.close().catch(() => {});
      }
    }));
  } finally { await 닫기(browser); }
  fs.writeFileSync(path.join(OUT, 'results.json'), `${JSON.stringify(results, null, 1)}\n`);
  const bad = results.filter((r) => r.걸림.length);
  for (const r of results) if (r.걸림.length || r.글꼴 || r.문항) console.log(JSON.stringify(r));
  console.log(bad.length ? `❌ 장면 ${results.length}개 가운데 걸림 ${bad.length}` : `✅ 장면 ${results.length}개, 걸림 0`);
  process.exitCode = bad.length ? 1 : 0;
});
export const file = (name) => JSON.parse(fs.readFileSync(path.join(dist, name), 'utf8'));
