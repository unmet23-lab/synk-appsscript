// node experiences/topik-expiry/qa/screen.mjs
// 공개 사본(송신이 들어간 실제 공개 꼴)을 synk.im 주소처럼 열어 320 · 390 · 1440 너비 × 세 언어를 찍고 확인한다.
// 확인: 가로 넘침과 잘린 글 0, 콘솔 오류와 실패 요청 0, 390 첫 화면 안에 답이 다 들어오는지, 실제 그려진 글꼴,
// 달력 파일 받기, 행동 셋이 처음 한 번씩만 나가고 날짜가 어떤 요청과 링크에도 없는지, 앱 안 창, 끝난 성적, 미래 날짜, 몽골 시험장, 달력 못 읽음.
// 캡처와 결과는 .tmp/topik-expiry-qa/에 남긴다. 크롬 자리는 SYNK_PLAYWRIGHT_CHROMIUM으로 바꾼다(없으면 설치된 Chrome).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { files } from '../../play-common/me/build.mjs';
import { build } from '../build.mjs';
import { 공개사본 } from '../../../tools/사이트방문/공개사본.mjs';

const ROOT = path.resolve(import.meta.dirname, '../../..'), OUT = path.join(ROOT, '.tmp/topik-expiry-qa');
const PAGE = '/study-abroad/topik-expiry/', SITE = 'https://synk.im', PUBLIC = path.join(ROOT, 'experiences/synk-home-v2/public');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'scope.json'), JSON.stringify({ version: 1, measured: ['/'], excluded: [] }));
공개사본({ 원본: build(), 기준: path.join(OUT, 'scope.json'), 경로: PAGE, 출력: path.join(OUT, 'copy') });
const COPY = path.join(OUT, 'copy', PAGE);
const MIME = { '.html': 'text/html', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const VISIT = `export const FORM = { action: 'https://docs.google.com/forms/d/e/test/formResponse', record: 'entry.1' };
export const pageOf = href => new URL(href).pathname; export const counting = () => true;`;
const ME = files(); // SYNK 앱들이 함께 부르는 /assets/me/
const LOCALE = { ko: 'ko-KR', en: 'en-US', mn: 'mn-MN' };
const NOW = '2026-12-15T10:00:00+09:00', ISSUED = '2025-08-20';
const MN = { receiptStart: '2027-02-08', receiptEnd: '2027-02-19', exam: '2027-05-15', source: 'https://www.topik.go.kr/', checked: '2026-12-10' };

const browser = await chromium.launch({ ...(process.env.SYNK_PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.SYNK_PLAYWRIGHT_CHROMIUM } : { channel: 'chrome' }), args: process.platform === 'linux' ? ['--no-sandbox'] : [] });

async function open({ width = 390, lang = 'ko', hash = '', userAgent, calendar, now = NOW } = {}) {
  const phone = width < 800;
  const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone,
    locale: LOCALE[lang], timezoneId: 'Asia/Ulaanbaatar', reducedMotion: 'reduce', acceptDownloads: true, ...(userAgent ? { userAgent } : {}) });
  const page = await context.newPage(), errors = [], requests = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(`console ${m.text()} ${m.location().url}`); });
  page.on('pageerror', e => errors.push('pageerror ' + e.message));
  page.on('requestfailed', r => errors.push('requestfailed ' + r.url()));
  page.on('request', r => requests.push({ url: r.url(), body: r.postData() ?? '', headers: JSON.stringify(r.headers()) }));
  await page.clock.setFixedTime(new Date(now));
  await context.route('**/*', async route => {
    const url = new URL(route.request().url()), ok = (body, type) => route.fulfill({ status: 200, contentType: type, body });
    if (url.origin === 'https://docs.google.com' || url.pathname === '/favicon.ico') return route.fulfill({ status: 204 });
    if (url.origin !== SITE) return route.abort();
    if (url.pathname === '/assets/v10/visit-count.js') return ok(VISIT, 'text/javascript');
    if (url.pathname.startsWith('/assets/me/') && ME[path.basename(url.pathname)]) return ok(ME[path.basename(url.pathname)], MIME[path.extname(url.pathname)] ?? 'text/javascript');
    if (url.pathname === PAGE + 'topik-calendar.json' && calendar !== undefined) return calendar === null ? route.fulfill({ status: 200, contentType: 'application/json', body: '{' }) : ok(JSON.stringify(calendar), 'application/json');
    if (url.pathname === '/level/') { await new Promise(done => setTimeout(done, 120)); return ok('<!doctype html><title>level</title>', 'text/html'); } // 실제 왕복만큼 늦춘다
    const file = url.pathname.startsWith(PAGE) ? path.join(COPY, url.pathname.slice(PAGE.length) || 'index.html') : path.join(PUBLIC, url.pathname);
    if (!fs.existsSync(file)) { errors.push('없는 파일 ' + url.pathname); return route.fulfill({ status: 404, body: '' }); }
    return ok(fs.readFileSync(file), MIME[path.extname(file)] ?? 'application/octet-stream');
  });
  await page.goto(SITE + PAGE + hash, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  return { page, context, errors, requests };
}
const actions = requests => requests.filter(r => r.url.startsWith('https://docs.google.com')).map(r => JSON.parse(new URLSearchParams(r.body).get('entry.1')).행동);
const overflow = page => page.evaluate(() => {
  const out = [], wide = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > wide) out.push(`문서 ${document.documentElement.scrollWidth} > ${wide}`);
  for (const node of document.querySelectorAll('body *')) {
    if (node.closest('.vh') || !node.getClientRects().length) continue;
    const box = node.getBoundingClientRect();
    if (box.right > wide + .5 || box.left < -.5) out.push(`${node.tagName}.${node.className} ${Math.round(box.left)}~${Math.round(box.right)}`);
    if (node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).display !== 'inline' && node.tagName !== 'INPUT') out.push(`넘침 ${node.tagName}.${node.className} ${node.scrollWidth}>${node.clientWidth}`);
  }
  return out;
});
async function fonts(page) {
  const cdp = await page.context().newCDPSession(page), names = new Map();
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'h1 *, p, dd, dt, li *, h2, button' });
  for (const nodeId of nodeIds) for (const f of (await cdp.send('CSS.getPlatformFontsForNode', { nodeId })).fonts) names.set(`${f.familyName}${f.isCustomFont ? '' : '(기기)'}`, (names.get(`${f.familyName}${f.isCustomFont ? '' : '(기기)'}`) ?? 0) + f.glyphCount);
  return Object.fromEntries(names);
}
const results = [];

for (const lang of ['ko', 'en', 'mn']) for (const width of [320, 390, 1440]) {
  const { page, context, errors, requests } = await open({ width, lang });
  assert.equal(await page.getAttribute('html', 'lang'), lang);
  assert.equal(await page.isVisible('#next'), false, '결과 전에는 다음 시험 칸이 없다');
  const before = await overflow(page);
  await page.screenshot({ path: path.join(OUT, `${lang}-${width}-0처음.png`) });
  await page.fill('#date', ISSUED);
  await page.waitForSelector('.round');
  await page.evaluate(() => document.activeElement.blur());
  const bottom = await page.evaluate(() => Math.max(...[...document.querySelectorAll('#answer *')].map(n => n.getBoundingClientRect().bottom)));
  const height = page.viewportSize().height;
  await page.screenshot({ path: path.join(OUT, `${lang}-${width}-1결과.png`) });
  await page.screenshot({ path: path.join(OUT, `${lang}-${width}-2전체.png`), fullPage: true });
  const after = await overflow(page);
  assert.match(await page.innerText('.round'), /112/);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  const ics = fs.readFileSync(await download.path(), 'utf8');
  assert.equal(download.suggestedFilename(), 'topik.ics');
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 5);
  await page.click('#save');
  await page.fill('#date', '2025-05-29'); await page.fill('#date', ISSUED);
  const hrefs = await page.evaluate(() => [...document.querySelectorAll('[href]')].map(a => a.href));
  await page.click('#level'); await page.waitForURL('**/level/**');
  assert.equal(new URL(page.url()).search, `?lang=${lang}`);
  await page.waitForTimeout(100);
  assert.deepEqual(actions(requests).sort(), ['topik_expiry_calendar', 'topik_expiry_level', 'topik_expiry_result'], '행동은 처음 한 번씩');
  // 적은 날짜, 끝나는 날, 6개월 전 날이 어떤 꼴로도 요청과 링크에 없다
  const days = ['2025-08-20', '2027-08-19', '2027-02-19', '2025-05-29', '2027-05-28'], sent = JSON.stringify([requests, hrefs]);
  for (const day of days) for (const form of [day, day.replaceAll('-', ''), day.replaceAll('-', '.'), day.replaceAll('-', '%2F')]) assert.ok(!sent.includes(form), form);
  results.push({ lang, width, 답끝: Math.round(bottom), 화면높이: height, 넘침: [...before, ...after], 오류: errors});
  await context.close();
}
// 글꼴 조사는 따로 연 화면에서 한다. 크롬 개발자 도구가 스타일을 가로채기 밖에서 다시 물어 콘솔에 헛오류를 남긴다.
for (const lang of ['ko', 'en', 'mn']) {
  const { page, context } = await open({ lang });
  await page.fill('#date', ISSUED); await page.waitForSelector('.round');
  const used = await fonts(page);
  assert.ok(Object.keys(used).every(name => !name.includes('(기기)')), JSON.stringify(used));
  results.push({ lang, 글꼴: used, 넘침: [], 오류: [] });
  await context.close();
}

async function scene(name, options, run) {
  const s = await open(options);
  const note = await run(s.page, s);
  await s.page.evaluate(() => document.activeElement.blur());
  await s.page.screenshot({ path: path.join(OUT, `장면-${name}.png`), fullPage: true });
  const { width, height } = s.page.viewportSize();
  results.push({ 장면: name, width, 화면높이: height, 넘침: await overflow(s.page), 오류: s.errors, ...(note ?? {}) });
  await s.context.close();
}
await scene('조각mn-기기ko', { hash: '#mn' }, async page => { assert.equal(await page.getAttribute('html', 'lang'), 'mn'); await page.click('[data-lang=en]'); assert.equal(new URL(page.url()).hash, '#en'); assert.equal(await page.getAttribute('html', 'lang'), 'en'); });
await scene('끝난성적', {}, async page => {
  await page.fill('#date', '2024-05-30');
  assert.match(await page.innerText('#answer'), /새 성적이 필요해요/);
  for (const id of ['#keep', '#next', '.round', '#sites']) assert.equal(await page.isVisible(id), false, id);
});
await scene('오늘끝남', {}, async page => { await page.fill('#date', '2024-12-16'); assert.match(await page.innerText('#answer'), /오늘까지 쓸 수 있어요\./); assert.doesNotMatch(await page.innerText('#answer'), /가까워/); assert.equal(await page.isVisible('#keep'), false); });
await scene('공고전', {}, async page => { await page.fill('#date', '2026-08-20'); assert.match(await page.innerText('#answer'), /아직 발표되지 않았어요/); });
await scene('종이시험없음', {}, async page => { await page.fill('#date', '2025-05-20'); const text = await page.innerText('#answer'); assert.match(text, /종이 시험은[\s\S]*IBT/); assert.doesNotMatch(text, /정할 때|준비할 때/); });
await scene('미래', {}, async page => { await page.fill('#date', '2027-01-05'); assert.match(await page.innerText('#error'), /아직 오지 않은/); assert.equal(await page.isVisible('#next'), false); });
await scene('덜적음', { width: 1440 }, async page => {
  await page.fill('#date', ISSUED); await page.waitForSelector('.round');
  await page.focus('#date'); await page.keyboard.press('Backspace');
  assert.equal(await page.isVisible('.round'), false, '날짜를 지우면 앞 결과가 남지 않는다');
  await page.evaluate(() => document.activeElement.blur());
  assert.match(await page.innerText('#error'), /네 자리/);
});
await scene('앱안창', { userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36 Instagram 350.0' }, async page => {
  await page.fill('#date', ISSUED); await page.waitForSelector('.round');
  assert.equal(await page.isVisible('#save'), false); assert.match(await page.innerText('#keep'), /직접 적거나[\s\S]*2027년 8월 19일/);
});
await scene('달력못읽음', { calendar: null }, async page => { await page.fill('#date', ISSUED); assert.match(await page.innerText('#answer'), /2027년\s*8월 19일[\s\S]*불러오지 못했어요/); });
const withMN = JSON.parse(fs.readFileSync(path.join(COPY, 'topik-calendar.json'), 'utf8'));
withMN.pbt.find(r => r.round === 112).abroad = { MN };
await scene('몽골시험장', { lang: 'mn', calendar: withMN }, async page => {
  assert.equal(await page.isVisible('#sites'), false);
  await page.fill('#date', ISSUED); await page.waitForSelector('#sites:not([hidden])');
  assert.match(await page.innerText('.rows'), /3-р сарын 9/);
  await page.click('#sites label:nth-of-type(2)');
  assert.match(await page.innerText('.rows'), /2-р сарын 8/); assert.match(await page.innerText('#answer'), /12-р сарын 10/);
  const bottom = await page.evaluate(() => Math.max(...[...document.querySelectorAll('#answer *')].map(n => n.getBoundingClientRect().bottom)));
  return { 답끝: Math.round(bottom) };
});
await browser.close();
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
for (const r of results) console.log(JSON.stringify(r));
const bad = results.filter(r => r.넘침.length || r.오류.length || (r.width === 390 && r.답끝 > r.화면높이));
console.log(bad.length ? `❌ 걸림 ${bad.length}` : '✅ 걸림 0');
process.exitCode = bad.length ? 1 : 0;
