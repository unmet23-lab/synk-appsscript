// AI 매뉴얼 웹북 브라우저 확인 — 크롬 · 파이어폭스 · 웹킷 × 375 · 390 · 768 · 1440 (설계 「시험 계획」).
//   node experiences/synk-ai-manual/build.mjs --시험자료 && node experiences/synk-ai-manual/qa/확인.mjs [--엔진 chromium] [--폭 390,1440] [--캡처 <폴더>]
//   --책판     build.mjs --책판으로 지은 qa/build-book(실제 자료의 본편)을 본다.
//   --사전예약 build.mjs로 지은 dist의 사전예약 판(사전예약 안내 · 구매자 입구 · 책 본문)을 본다. 언어 길도 함께 본다.
//   --영어     위 판 가운데 하나에 더해, 같은 판의 영어 쪽(en/)을 본다(시험 자료에는 영어 쪽이 없다).
//   --dist     PREORDER를 끈 뒤 build.mjs로 지은 dist(실제 자료의 책 판)를 본다(README 「매주 하는 일」 3).
// 서버는 스스로 띄운다(qa/serve.mjs). 구글 폼으로는 보내지 않는다 — 폼 주소를 가로채 받은 값만 견준다.
// 열람 코드: 저장소 밖 보관함의 평문 코드를 읽어 넣어 본다(없으면 그 흐름만 건너뛰고 저장 값에 해시를 넣어 연다). 코드는 출력하지 않는다.
// tools/lib/화면시험.cjs로 감싸 전체 한도 안에서 돌고, 어떻게 끝나든 브라우저까지 끈다(현장 노트 시험_화면확인, OPS-TST-03).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const require = createRequire(import.meta.url);
const { 화면시험, 닫기 } = require(path.join(REPO, 'tools/lib/화면시험.cjs'));
// Playwright는 이 폴더에서 위로 올라가며 찾는다(공용 작업본은 저장소 맨 위, 워크트리는 그 위 폴더의 연결 node_modules).
// 거기 없으면 git 공용 폴더의 주인 작업본(공용 작업본)에서 찾는다(설계 E24).
function findPlaywright() {
  try { return require('playwright'); } catch (e) { /* 아래 */ }
  const r = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: HERE, encoding: 'utf8' });
  const main = r.status === 0 && r.stdout.trim() ? path.dirname(r.stdout.trim()) : null;
  if (main) try { return createRequire(path.join(main, 'package.json'))('playwright'); } catch (e) { /* 아래 */ }
  return null;
}
const pw = findPlaywright();
if (!pw) {
  console.error('[멈춤] playwright를 찾지 못했어요. 이 폴더에서 위로 올라간 node_modules와 공용 작업본의 node_modules 어디에도 없다.');
  process.exit(2);
}
const KO = require(path.join(HERE, '../src/copy.js'));
const EN = process.argv.includes('--영어');
const C = EN ? { ...KO, ...JSON.parse(fs.readFileSync(path.join(HERE, '../src/copy.en.json'), 'utf8')), LANG: 'en' } : KO;
const M = require(path.join(HERE, '../src/manual.js'));
const T = C.T;
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const MODE = process.argv.includes('--사전예약') ? 'pre' : process.argv.includes('--책판') ? 'book' : process.argv.includes('--dist') ? 'dist' : 'test';
const ROOTDIR = { test: path.join(HERE, 'build'), book: path.join(HERE, 'build-book'), dist: path.join(HERE, '..', 'dist'), pre: path.join(HERE, '..', 'dist') }[MODE];
// 여러 번 나란히 돌릴 때는 --포트로 나눈다(같은 포트면 먼저 끝난 쪽이 서버를 끈다)
const PORT = Number(arg('--포트', { test: 4992, book: 4996, pre: 4997, dist: 4998 }[MODE] + (EN ? 10 : 0)));
const ENGINES = arg('--엔진', 'chromium,firefox,webkit').split(',');
const WIDTHS = arg('--폭', '375,390,768,1440').split(',').map(Number);
const SHOTS = arg('--캡처', path.join(HERE, 'shots', EN ? `${MODE}-en` : MODE));
const KOBASE = `http://localhost:${PORT}/ai/manual/`;
const BASE = EN ? `${KOBASE}en/` : KOBASE;
const VAULT = path.join(os.homedir(), 'Documents/SYNK-보관함/AI매뉴얼/열람코드.txt');
const CODE = fs.existsSync(VAULT) ? (/코드: ([2-9A-Z-]{14})/.exec(fs.readFileSync(VAULT, 'utf8')) || [])[1] : null;
if (EN && MODE === 'test') { console.error('[멈춤] 시험 자료에는 영어 쪽이 없어요. --사전예약 · --책판 · --dist 가운데 하나를 함께 준다.'); process.exit(1); }
const REAL = MODE !== 'test';
const readData = f => JSON.parse(fs.readFileSync(path.join(HERE, '..', REAL ? `src/data/${f}` : `test-fixtures/${f}`), 'utf8'));
const FIX = readData(EN ? 'patchnotes.en.json' : 'patchnotes.json');
const BOOK = readData(EN ? 'book.en.json' : 'book.json');

const PAGE = EN ? 'ai/manual/en' : 'ai/manual';
const INDEX = path.join(ROOTDIR, PAGE, 'index.html');
if (!fs.existsSync(INDEX)) {
  console.error(`[멈춤] 지은 쪽이 없어요: ${path.relative(REPO, INDEX)} — ${{ test: 'build.mjs --시험자료', book: 'build.mjs --책판', dist: 'build.mjs', pre: 'build.mjs' }[MODE]}로 먼저 짓는다`);
  process.exit(1);
}
const BUILT = fs.readFileSync(INDEX, 'utf8');
// 지은 쪽이 싣는 킷 글(첫 탭에 처음 펴는 파일의 글이 열리는지 견준다)
const KIT_JSON = path.join(ROOTDIR, PAGE, 'data/kit.json');
const KIT_FILES = fs.existsSync(KIT_JSON) ? (JSON.parse(fs.readFileSync(KIT_JSON, 'utf8')).files || []).map(f => ({ name: String(f.name).normalize('NFC'), text: f.text })) : [];
if (!EN && /id="pre-title"/.test(BUILT) !== (MODE === 'pre')) {
  console.error(`[멈춤] ${path.relative(REPO, INDEX)}는 ${MODE === 'pre' ? '사전예약 판이 아니에요' : '사전예약 판이에요 — --사전예약으로 보거나 맞는 판을 짓는다'}`);
  process.exit(1);
}
// 보충 글꼴(설계 E1) 범위의 한글 가운데 첫 글자. 쪽에 쓰인 글자는 범위에서 빠져 있어, 칸에 적어야만 manual-sans-x를 받는다.
const XCHAR = (() => {
  const m = /unicode-range:([^}]+)\}/.exec(BUILT);
  if (!m) return null;
  for (const part of m[1].split(',')) {
    const [a, b] = part.trim().replace(/^U\+/i, '').split('-').map(x => parseInt(x, 16));
    for (let c = a; c <= (b || a); c++) if (c >= 0xac00 && c <= 0xd7a3) return String.fromCodePoint(c);
  }
  return null;
})();

const results = [];
let failed = 0;
const ok = (eng, w, name, pass, note = '') => { results.push({ eng, w, name, pass: !!pass, note }); if (!pass) { failed++; console.log(`  ✗ ${eng} ${w} ${name} ${note}`); } };
const unlockedState = { h: C.READER.hashes[0], at: '2026-11-30' };

// 데스크톱 앱 안에서는 받은 파이어폭스가 spawn UNKNOWN으로 안 뜬다 — 앱 꾸러미의 실제 경로로 띄운다(현장 노트 시험_화면확인 「side-by-side 구성」 10-20)
async function launchFirefox() {
  try { return await pw.firefox.launch(); } catch (e) {
    const exe = path.join(process.env.LOCALAPPDATA || '', 'Packages', 'Claude_pzs8sxrjxfjjc', 'LocalCache', 'Local', 'ms-playwright', 'firefox-1555', 'firefox', 'firefox.exe');
    return pw.firefox.launch({ executablePath: exe });
  }
}
// 크롬은 이 PC에 깔린 크롬(channel: chrome)으로 띄운다 — Playwright가 기대하는 크로미엄 판이 깔려 있지 않을 수 있다
const launch = engName => engName === 'chromium' ? pw.chromium.launch({ channel: 'chrome' }).catch(() => pw.chromium.launch()) : engName === 'firefox' ? launchFirefox() : pw[engName].launch();

async function newPage(browser, w, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, acceptDownloads: true, locale: EN ? 'en-US' : 'ko-KR', reducedMotion: opts.reduce ? 'reduce' : 'no-preference', ...(opts.ctx || {}) });
  if (opts.unlocked) await ctx.addInitScript(s => { try { localStorage.setItem('synk.ai-manual.reader.v1', s); } catch (e) {} }, JSON.stringify(unlockedState));
  if (opts.noStorage) await ctx.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); });
  const page = await ctx.newPage();
  // PC가 바빠 브라우저가 한 박자 늦어도 실패로 세지 않게, 한 동작의 기다림을 20초로 둔다(SYNK_QA_STEP_MS로 바꾼다)
  page.setDefaultTimeout(Number(process.env.SYNK_QA_STEP_MS) || 20000);
  // 파이어폭스는 한 브라우저의 첫 새로 고침에서 받은 뒤 옛 쪽을 내리기까지 몇십 초를 멈출 때가 있다(요청은 모두 끝난 채). 쪽 이동만 60초까지 기다린다
  page.setDefaultNavigationTimeout(Number(process.env.SYNK_QA_NAV_MS) || 60000);
  const errors = [], reqs = [];
  // 방문 측정 태그(/assets/v10/visit-count.js, 12-07)는 받는 것까지만 본다. 시험이 실제 방문 기록을 보내지 않게 빈 모듈로 대신 준다
  await page.route(/\/assets\/v10\/visit-count\.js(\?|$)/, r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: '' }));
  // 일부러 막은 요청(allowFail)이 남기는 「Failed to load resource」는 오류로 세지 않는다
  page.on('console', m => { if (m.type() === 'error' && !(opts.allowFail && /Failed to load resource/.test(m.text()))) errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('request', r => reqs.push(r.url()));
  page.on('requestfailed', r => {
    const why = (r.failure() || {}).errorText || '';
    // 크롬의 전체 쪽 캡처는 찍는 동안 화면 크기를 잠깐 바꿔 <picture>의 다른 그림을 불렀다가 취소한다(사전예약 판 768 폭, 12-04 재현).
    // 독자 화면에서는 생기지 않으므로 캡처 도중의 취소(ABORTED)만 뺀다. 그 밖의 실패는 모두 센다.
    if (shooting.has(page) && /ABORTED/i.test(why)) return;
    if (opts.moves && /ABORTED|cancelled/i.test(why)) return;   // 다른 쪽으로 옮겨 가며 브라우저가 스스로 끊은 요청(언어 길)
    if (!opts.allowFail || !opts.allowFail.test(r.url())) errors.push(`요청 실패 ${r.url()} ${why}`);
  });
  page.on('response', r => { if (r.status() >= 400 && !(opts.allowFail && opts.allowFail.test(r.url()))) errors.push(`${r.status()} ${r.url()}`); });
  return { ctx, page, errors, reqs };
}
// 캡처: 찍는 동안과 찍은 뒤 잠깐은 위의 「캡처 도중 취소」를 오류로 세지 않는다
const shooting = new Set();
async function shot(target, page, file, opts = {}) {
  shooting.add(page);
  try { await target.screenshot({ path: file, ...opts }); await page.waitForTimeout(300); } finally { shooting.delete(page); }
}
const waitOpen = page => page.waitForSelector('#book:not([hidden]) #week-body .mn-verdict-h');
const waitKit = page => page.waitForSelector('#kit-body [role=tab]');
const liveHas = (page, text) => page.waitForFunction(t => ((document.querySelector('#mn-live') || {}).textContent || '').includes(t), text, { timeout: 10000 }).then(() => true, () => false);
// 부드럽게 굴린 뒤 멈출 때까지 기다린다
const settle = page => page.evaluate(() => new Promise(res => { let last = -1, same = 0; const t0 = performance.now(); const tick = () => { const y = scrollY; if (y === last) same++; else { same = 0; last = y; } if (same >= 6 || performance.now() - t0 > 2500) res(); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); }));

// 넘침 · 잘림: body는 overflow-x:clip이라 문서 폭만 보면 넘친 칸이 잘린 채 숨는다(현장 노트 OPS-TST-03). 보이는 칸마다 화면 폭(visualViewport) 안인지,
// 탭 단추 글이 단추 안에 드는지 본다. 스스로 굴리는 칸(탭 줄 · 글 상자) 안의 것과 화면 읽기 전용 글(mn-sr)은 뺀다.
const layoutIssues = page => page.evaluate(() => {
  const vw = Math.min(document.documentElement.clientWidth, window.visualViewport ? visualViewport.width : Infinity);
  const inner = el => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true; return false; };
  const name = el => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/)[0] : ''}`;
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('.mn-sr,.mn-offscreen,.mn-skip') || !el.getClientRects().length) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || inner(el)) continue;
    if (r.right > vw + 1 || r.left < -1) out.push(`${name(el)} ${Math.round(r.left)}~${Math.round(r.right)}/${Math.round(vw)}`);
  }
  for (const b of document.querySelectorAll('.tour-tabs button')) if (b.getClientRects().length && b.scrollWidth > b.clientWidth + 1) out.push(`탭 글 잘림 ${b.id} ${b.scrollWidth}>${b.clientWidth}`);
  for (const p of document.querySelectorAll('.mn-prompt,.mn-file')) if (p.getClientRects().length && p.scrollWidth > p.clientWidth + 1) out.push(`글 상자 가로 넘침 ${name(p)}`);
  return { doc: document.documentElement.scrollWidth > vw + 1, els: out.slice(0, 10) };
});
const noIssues = r => !r.doc && !r.els.length;
// 강의장 화면: 글이 화면 칸을 넘지 않는지, 강사 손(그림 좌표 x .645~.765, y .472~.518)에 글이 얹히지 않는지(시안 가5판 찍기.mjs와 같은 잣대)
const screenFit = page => page.evaluate(() => {
  const scr = document.querySelector('.mn-scr'); const m = document.querySelector('.mn-m');
  const R = m.getBoundingClientRect();
  const box = { l: R.left + R.width * .645, r: R.left + R.width * .765, t: R.top + R.height * .472, b: R.top + R.height * .518 };
  const hit = r => r.width && r.right > box.l && r.left < box.r && r.bottom > box.t && r.top < box.b;
  const hand = [];
  const walk = document.createTreeWalker(scr, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    if (!n.textContent.trim() || !n.parentElement.offsetParent) continue;
    const rg = document.createRange(); rg.selectNodeContents(n);
    // 말줄임으로 잘린 글은 보이는 칸까지만 잰다(글 조각의 네모는 잘린 뒤까지 잡힌다)
    const clip = getComputedStyle(n.parentElement).overflowX === 'hidden' ? n.parentElement.getBoundingClientRect() : null;
    for (const q of rg.getClientRects()) { const r = clip ? { left: q.left, right: Math.min(q.right, clip.right), top: q.top, bottom: Math.min(q.bottom, clip.bottom), width: q.width } : q; if (hit(r)) hand.push(n.textContent.trim().slice(0, 12)); }
  }
  for (const el of scr.querySelectorAll('input,button')) if (el.offsetParent && hit(el.getBoundingClientRect())) hand.push(el.tagName);
  for (const b of scr.querySelectorAll('.s-l b')) if (b.offsetParent && b.scrollWidth > b.clientWidth + 1) hand.push(`이름 넘침 ${b.textContent}`);
  return { over: scr.scrollHeight > scr.clientHeight + 1, hand };
});
// 가림: 칸 가운데를 눌렀을 때 그 칸이 잡히는지(elementFromPoint)
const notCovered = (page, sel) => page.evaluate(s => {
  const out = [];
  for (const el of document.querySelectorAll(s)) {
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    const hitEl = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!hitEl || !(hitEl === el || el.contains(hitEl))) out.push(el.id || el.textContent.trim().slice(0, 10));
  }
  return out;
}, sel);

/* ── 사전예약 판 ── */
async function preFlow(browser, engName) {
  for (const w of WIDTHS) {
    const { ctx, page, errors, reqs } = await newPage(browser, w);
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts && document.fonts.ready);
    ok(engName, w, '사전예약 글', (await page.textContent('#pre-title')).includes('출시'));
    ok(engName, w, '사전예약 안내와 구매자 입구가 함께 보이고 책 본문은 잠김', await page.isVisible('#pre-say') && await page.isVisible('#gate') && !(await page.isVisible('#book')) && !(await page.isVisible('#slides')));
    // 첫 화면(굴리지 않은 채)에 코드 칸이 다 들어온다
    { const r = await page.evaluate(() => { const x = document.querySelector('#code').getBoundingClientRect(); return { b: Math.round(x.bottom), h: innerHeight, y: scrollY }; }); const seen = w < 500 ? 664 : r.h; /* 휴대폰은 주소창과 도구 막대를 뺀 높이 */ ok(engName, w, '코드 칸이 첫 화면 안', r.y === 0 && r.b <= seen, JSON.stringify(r)); }
    { const r = await layoutIssues(page); ok(engName, w, '넘침 · 잘림 없음', noIssues(r), JSON.stringify(r)); }
    { const f = await screenFit(page); ok(engName, w, '강의장 글 맞음', !f.over && !f.hand.length, JSON.stringify(f)); }
    ok(engName, w, '잠긴 동안 보충 글꼴 · 킷 · 패치노트 파일을 받지 않음', !reqs.some(u => /manual-sans-x|\/data\/|\.zip/.test(u)), reqs.filter(u => /manual-sans-x|\/data\/|\.zip/.test(u)).join(' '));
    ok(engName, w, '방문 측정 태그를 한 번 받음', reqs.filter(u => /\/assets\/v10\/visit-count\.js\?v=[0-9a-f]{12}$/.test(u)).length === 1, reqs.filter(u => /visit-count/.test(u)).join(' '));
    await shot(page, page, path.join(SHOTS, `${engName}-${w}-첫화면.png`));
    await shot(page, page, path.join(SHOTS, `${engName}-${w}-사전예약.png`), { fullPage: true });
    if (CODE) {
      // 코드를 넣으면 사전예약 안내 · 입구가 걷히고, 맨 위 강의장 화면에 이번 주가 뜬다
      const tall = await page.evaluate(() => document.querySelector('.mn-stage').clientHeight);
      await page.fill('#code', CODE); await page.click('#code-go'); await waitOpen(page); await waitKit(page); await settle(page);
      await page.waitForFunction(() => (document.activeElement || {}).id === 'slides', null, { timeout: 10000 }).catch(() => {});   // 초점은 킷까지 그린 뒤 0.25초에 옮긴다
      const r = await page.evaluate(() => ({ locked: [...document.querySelectorAll('[data-locked]')].filter(x => x.getClientRects().length).length, y: scrollY, focus: (document.activeElement || {}).id, stage: document.querySelector('.mn-stage').clientHeight }));
      ok(engName, w, '열리면 잠긴 구역이 모두 걷히고 맨 위에서 이번 주', r.locked === 0 && r.y === 0 && r.focus === 'slides' && await page.isVisible('#slides .s-t') && r.stage >= tall, JSON.stringify(r));
      await shot(page, page, path.join(SHOTS, `${engName}-${w}-열린직후.png`));
    }
    ok(engName, w, '콘솔 · 요청 오류 없음', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  // 언어 길: 영어판 책의 QR도 이 주소를 연다
  const w = WIDTHS[0];
  const en = { ctx: { locale: 'en-US' }, moves: true };
  {
    const { ctx, page, errors } = await newPage(browser, w, en);
    await page.goto(BASE + '?from=qa'); await page.waitForURL(u => u.pathname === '/ai/manual/en/');
    ok(engName, w, '영어 브라우저는 영어 쪽으로', (await page.evaluate(() => document.documentElement.lang + location.search)) === 'en?from=qa' && await page.isVisible('#gate'));
    await page.waitForLoadState('networkidle');
    await page.click('.mn-nav .lang'); await page.waitForURL(u => u.pathname === '/ai/manual/');
    ok(engName, w, '영어 쪽에서 한국어판을 누르면 머문다', (await page.evaluate(() => document.documentElement.lang)) === 'ko' && await page.isVisible('#gate'));
    await page.waitForLoadState('networkidle');
    await page.click('.mn-nav .lang'); await page.waitForURL(u => u.pathname === '/ai/manual/en/'); await page.waitForLoadState('networkidle');
    ok(engName, w, '오류 없음(언어 길)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  if (CODE) {
    const { ctx, page } = await newPage(browser, w, en);
    await page.goto(BASE + '#k=' + encodeURIComponent(CODE)); await page.waitForURL(u => u.pathname === '/ai/manual/en/'); await waitOpen(page);
    ok(engName, w, 'QR 주소로 온 영어 독자는 영어 책 본문이 바로 열림', !(await page.evaluate(() => location.hash.includes('k='))) && (await page.evaluate(() => document.documentElement.lang)) === 'en');
    await ctx.close();
  }
}

/* ── 실습 칸 ── */
async function labBasics(page, engName, w) {
  const L = BOOK.lab, role0 = L.roles[0], t0 = L.tasks.find(t => t.role === role0.id);
  ok(engName, w, '실습 직무 탭', (await page.$$('#lab-body [role=tab]')).length === L.roles.length);
  ok(engName, w, '처음 직무 고름', (await page.getAttribute(`#lr-${role0.id}`, 'aria-selected')) === 'true' && (await page.getAttribute('#lab-panel', 'aria-labelledby')) === `lr-${role0.id}`);
  ok(engName, w, '그 직무의 일 넷', (await page.$$('#lab-body input[name=lab-task]')).length === L.tasks.filter(t => t.role === role0.id).length && await page.isChecked(`#lt-${t0.id}`));
  ok(engName, w, '칸 수', (await page.$$('#lab-body .mn-labfield input')).length === t0.fields.length);
  ok(engName, w, '처음 요청문', (await page.textContent('#lab-prompt')) === M.buildLab(BOOK, t0.id, {}));
  ok(engName, w, '할 순서 수', (await page.$$('#lab-body .mn-labsteps input[type=checkbox]')).length === t0.steps.length);
  ok(engName, w, '직무 탭이 가려지지 않음', (await notCovered(page, '#lab-body [role=tab]')).length === 0);
}

async function labFlow(page, engName, w, chromium) {
  const L = BOOK.lab, role0 = L.roles[0], role1 = L.roles[1];
  const t0 = L.tasks.find(t => t.role === role0.id), k0 = t0.fields[0].key;
  const prompt = () => page.textContent('#lab-prompt');
  // 적은 값은 [내 상황] 줄에 글자 그대로(꺾쇠 · {열쇠} 꼴도 태그나 칸이 되지 않는다)
  const v0 = '딸기잼 <b>굵게</b> {shop}';
  await page.fill(`#lf-${k0}`, v0);
  ok(engName, w, '적은 값이 요청문에', (await prompt()) === M.buildLab(BOOK, t0.id, { [k0]: v0 }));
  // 요청문 속 칸은 굵게 볼 소제목 줄(span.mn-ph)뿐이다. 적은 값의 <b>는 태그가 되지 않는다
  {
    const heads = M.promptParts(M.buildLab(BOOK, t0.id, { [k0]: v0 })).filter(p => p.head).map(p => p.text);
    const inside = await page.$$eval('#lab-prompt *', xs => xs.map(x => (x.tagName === 'SPAN' && x.className === 'mn-ph' && !x.children.length ? x.textContent : `!${x.tagName}`)));
    ok(engName, w, '요청문 속 칸은 소제목 줄뿐', heads.length === 3 && JSON.stringify(inside) === JSON.stringify(heads), JSON.stringify(inside));
  }
  if (chromium) {
    await page.click('#lab-body .mn-copy');
    await page.waitForFunction(() => ['done', 'fail'].includes(document.querySelector('#lab-body .mn-copy').dataset.state));
    const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
    ok(engName, w, '요청문 복사', clip !== null && clip.split('\r').join('') === M.buildLab(BOOK, t0.id, { [k0]: v0 }));
  }
  await page.click('#lab-body .mn-labsave');
  ok(engName, w, '저장 알림', await liveHas(page, T.labSaved));
  // 저장 결과는 단추 바로 아래에도 보인다(Fable F1). 다음에 무엇이든 바꾸면 걷는다
  ok(engName, w, '저장 결과가 단추 아래에 보임', await page.isVisible('#lab-body .mn-labmsg') && (await page.textContent('#lab-body .mn-labmsg')) === T.labSaved && !(await page.getAttribute('#lab-body .mn-labmsg', 'data-state')));
  ok(engName, w, '저장 목록 하나', (await page.$$('#lab-body .mn-labsavedrow')).length === 1);
  await page.check('#ls-0');
  ok(engName, w, '다음에 바꾸면 저장 결과 줄을 걷음', !(await page.isVisible('#lab-body .mn-labmsg')));
  ok(engName, w, '남은 순서', (await page.textContent('#lab-body .mn-labsteps + .mn-checkfoot .mn-remain')).includes(String(t0.steps.length - 1)));
  await waitKit(page);
  await page.reload(); await waitOpen(page); await waitKit(page);
  ok(engName, w, '새로 고쳐도 적은 값', (await page.inputValue(`#lf-${k0}`)) === v0);
  ok(engName, w, '새로 고쳐도 순서 체크', await page.isChecked('#ls-0'));
  ok(engName, w, '새로 고쳐도 저장 목록', (await page.$$('#lab-body .mn-labsavedrow')).length === 1);
  // 직무 바꾸기(방향키)
  await page.focus(`#lr-${role0.id}`);
  await page.keyboard.press('ArrowRight');
  const t1 = L.tasks.find(t => t.role === role1.id);
  ok(engName, w, '방향키로 직무 바꿈', (await page.getAttribute(`#lr-${role1.id}`, 'aria-selected')) === 'true' && await page.evaluate(id => document.activeElement.id === id, `lr-${role1.id}`));
  ok(engName, w, '직무 바꿈 알림', await liveHas(page, role1.name));
  ok(engName, w, '그 직무의 첫 일', await page.isChecked(`#lt-${t1.id}`) && (await prompt()) === M.buildLab(BOOK, t1.id, {}));
  const t1b = L.tasks.filter(t => t.role === role1.id)[1];
  await page.check(`#lt-${t1b.id}`);
  ok(engName, w, '일 바꾸면 요청문도', (await prompt()) === M.buildLab(BOOK, t1b.id, {}));
  // 불러오기
  await page.click('#lab-body [data-load="0"]');
  ok(engName, w, '불러옴 알림', await liveHas(page, t0.name));
  ok(engName, w, '불러오면 그 직무 · 일 · 값', (await page.getAttribute(`#lr-${role0.id}`, 'aria-selected')) === 'true' && await page.isChecked(`#lt-${t0.id}`) && (await page.inputValue(`#lf-${k0}`)) === M.cleanValue(v0));
  ok(engName, w, '불러온 뒤 요청문에 초점', await page.evaluate(() => document.activeElement && document.activeElement.id === 'lab-prompt'));
  // 지우기: 되돌릴 길이 없어 한 번은 묻고, 두 번째에 지운다(Fable F4) → 저장 단추로 초점
  const delBtn = '#lab-body .mn-labsavedact button[data-del]';
  await page.click(delBtn);
  ok(engName, w, '지우기 한 번은 묻기', (await page.textContent(delBtn)) === T.labDeleteConfirm && (await page.$$('#lab-body .mn-labsavedrow')).length === 1 && await liveHas(page, T.labDeleteAsk));
  await page.click(delBtn);
  ok(engName, w, '지움 알림', await liveHas(page, T.labDeleted));
  ok(engName, w, '빈 목록 안내', (await page.textContent('#lab-body .mn-labsaved')).includes(T.labEmptySaved));
  ok(engName, w, '지운 뒤 초점', await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('mn-labsave')));
  // 순서 안의 링크: 요청문 칸, 점검표 탭
  const pickTask = async t => { await page.click(`#lr-${t.role}`); await page.check(`#lt-${t.id}`); };
  const tSee = L.tasks.find(t => t.steps.some(s => s.see)), sw = tSee.steps.find(s => s.see).see;
  await pickTask(tSee);
  await page.click(`#lab-body a.mn-steplink[href="#sw-${sw}"]`);
  await page.waitForFunction(id => location.hash === '#sw-' + id && document.activeElement && !!document.activeElement.closest('#sw-' + id), sw);
  await settle(page);
  const r = await page.evaluate(id => { const b = document.getElementById('sw-' + id).getBoundingClientRect(); return { top: Math.round(b.top), h: innerHeight }; }, sw);
  ok(engName, w, '순서 링크 → 그 요청문', r.top > -2 && r.top < r.h * 0.6, JSON.stringify(r));
  await page.goBack();
  await page.evaluate(() => document.getElementById('lab').scrollIntoView());
  const tChk = L.tasks.find(t => t.steps.some(s => s.check)), cl = tChk.steps.find(s => s.check).check;
  await pickTask(tChk);
  await page.click(`#lab-body a.mn-steplink[href="#check-${cl}"]`);
  await page.waitForFunction(id => location.hash === '#check-' + id, cl);
  await settle(page);
  ok(engName, w, '순서 링크 → 그 점검표 탭', (await page.getAttribute(`#cl-${cl}`, 'aria-selected')) === 'true' && await page.evaluate(id => document.activeElement && document.activeElement.id === 'cl-' + id, cl));
  // 모두 지우기: 한 번은 묻고, 두 번째에 지운다
  await page.evaluate(() => document.getElementById('lab').scrollIntoView());
  await page.click('#lab-body .mn-labwipe');
  ok(engName, w, '모두 지우기 한 번은 묻기', (await page.textContent('#lab-body .mn-labwipe')) === T.labWipeConfirm);
  await page.click('#lab-body .mn-labwipe');
  ok(engName, w, '모두 지움 알림', await liveHas(page, T.labWiped));
  ok(engName, w, '모두 지움', (await page.evaluate(k => localStorage.getItem(k), C.STORE.lab)) === null && (await page.getAttribute(`#lr-${role0.id}`, 'aria-selected')) === 'true' && (await page.inputValue(`#lf-${k0}`)) === '' && (await page.$$('#lab-body .mn-labsavedrow')).length === 0);
  ok(engName, w, '열람 기억은 남음', (await page.evaluate(k => localStorage.getItem(k), C.STORE.reader)) !== null);
  // 순서 링크가 남긴 #check- 주소를 지워, 다음 흐름이 새로 고칠 때 그 탭으로 가지 않게 한다
  await page.evaluate(() => history.replaceState(null, '', location.pathname + location.search));
}

/* ── 점검표 넷 ── */
async function checkFlow(page, engName, w) {
  const lists = BOOK.checklists;
  const tabs = await page.$$('#check-body [role=tab]');
  ok(engName, w, '점검표 탭 넷', tabs.length === lists.length);
  ok(engName, w, '점검표 탭이 가려지지 않음', (await notCovered(page, '#check-body [role=tab]')).length === 0);
  await page.click(`#cl-${lists[0].id}`);
  const boxes = () => page.$$('#check-panel input[type=checkbox]');
  ok(engName, w, '첫 목록 항목 수 · 책 자리', (await boxes()).length === lists[0].items.length && (await page.textContent('#check-panel .mn-checkfrom')) === lists[0].from);
  let b = await boxes();
  await b[0].check(); await b[2].check();
  ok(engName, w, '남은 수', (await page.textContent('#check-panel .mn-remain')).includes(String(lists[0].items.length - 2)));
  await page.click(`#cl-${lists[1].id}`);
  b = await boxes();
  ok(engName, w, '둘째 목록으로', b.length === lists[1].items.length && (await page.getAttribute('#check-panel', 'aria-labelledby')) === `cl-${lists[1].id}`);
  for (const x of b) await x.check();
  ok(engName, w, '목록을 다 하면 알림', (await page.textContent('#check-panel .mn-remain')) === M.fill(T.allDone, { name: lists[1].name }));
  await waitKit(page);
  await page.reload(); await waitOpen(page); await waitKit(page);
  ok(engName, w, '새로 고치면 첫 목록', (await page.getAttribute(`#cl-${lists[0].id}`, 'aria-selected')) === 'true');
  ok(engName, w, '첫 목록 기억',(await page.$$eval('#check-panel input', xs => xs.map(x => x.checked))).join() === lists[0].items.map((_, i) => i === 0 || i === 2).join());
  await page.click(`#cl-${lists[1].id}`);
  ok(engName, w, '둘째 목록 기억', (await page.$$eval('#check-panel input:checked', xs => xs.length)) === lists[1].items.length);
  await page.click('#check-panel .mn-textbtn');
  ok(engName, w, '이 목록만 다시 하기', (await page.$$eval('#check-panel input:checked', xs => xs.length)) === 0);
  await page.click(`#cl-${lists[0].id}`);
  ok(engName, w, '다른 목록 체크는 남음', (await page.$$eval('#check-panel input:checked', xs => xs.length)) === 2);
}

/* ── 실습 · 점검표 · 주소의 더 깊은 흐름(GPT C 12-04): 저장본마다 체크, 덮기 전 묻기, 이모지 길이, 한글 조합, 두 탭, 킷을 기다리는 사이의 이동 ── */
async function labMore(browser, engName, chromium) {
  const nw = Math.min(...WIDTHS);
  const L = BOOK.lab, t0 = L.tasks.find(t => t.role === L.roles[0].id), k0 = t0.fields[0].key;
  const inp = `#lf-${k0}`;
  const steps = page => page.$$eval('#lab-body .mn-labsteps input', xs => xs.map(x => x.checked));
  const loadBtn = (page, item) => page.locator('#lab-body .mn-labsavedrow', { hasText: item }).locator('button[data-load]');
  const seen = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 10000 }).then(() => true, () => false);
  {
    const { ctx, page, errors } = await newPage(browser, nw, { unlocked: true });
    await page.goto(BASE); await waitOpen(page); await waitKit(page);
    // 저장본마다 체크(C4): a · b를 저장하고 b에서 첫 순서를 체크한 뒤 a를 불러오면 a는 빈 순서다
    await page.fill(inp, '가게 a'); await page.click('#lab-body .mn-labsave');
    await page.fill(inp, '가게 b'); await page.click('#lab-body .mn-labsave');
    await page.check('#ls-0');
    await loadBtn(page, '가게 a').click();
    ok(engName, nw, '저장본 a를 불러오면 a의 값과 빈 순서', (await page.inputValue(inp)) === '가게 a' && !(await steps(page)).some(Boolean));
    await page.check('#ls-1');
    await loadBtn(page, '가게 b').click();
    let c = await steps(page);
    ok(engName, nw, '저장본 b로 돌아오면 b의 체크', (await page.inputValue(inp)) === '가게 b' && c[0] && !c[1], JSON.stringify(c));
    await loadBtn(page, '가게 a').click();
    c = await steps(page);
    ok(engName, nw, '저장본 a의 체크도 따로 기억', !c[0] && c[1], JSON.stringify(c));
    // 덮기 전 묻기(C3): 저장하지 않은 값이 있으면 한 번은 묻고 적던 값을 지킨다
    await page.fill(inp, '가게 c');
    const lb = loadBtn(page, '가게 b');
    await lb.click();
    ok(engName, nw, '저장하지 않은 값이면 한 번 묻기', (await lb.textContent()) === T.labLoadConfirm && (await page.inputValue(inp)) === '가게 c' && await liveHas(page, M.fill(T.labLoadAsk, { name: t0.name })));
    { const r = await layoutIssues(page); ok(engName, nw, '묻는 단추 넘침 · 잘림 없음', noIssues(r), JSON.stringify(r)); }
    await shot(page.locator('#lab-body .mn-labsaved'), page, path.join(SHOTS, `${engName}-${nw}-실습-묻기.png`));
    if ((await lb.textContent()) !== T.labLoadConfirm) await lb.click();   // 바쁜 PC에서 재는 데 5초를 넘겨 묻기가 걷혔으면 다시 묻는다
    await lb.click();
    ok(engName, nw, '한 번 더 누르면 불러옴', (await page.inputValue(inp)) === '가게 b');
    await page.fill(inp, '가게 d');
    await lb.click();
    await page.waitForTimeout(5600);
    ok(engName, nw, '5초가 지나면 묻기를 거둠', (await lb.textContent()) === T.labLoad && (await page.inputValue(inp)) === '가게 d');
    // 저장 줄은 적은 값을 칸 순서대로 모두 보인다(Fable F2): 첫 칸이 같고 둘째 칸만 다른 저장본 둘이 줄과 단추 이름에서 가려진다
    const k1 = t0.fields[1].key;
    await page.fill(inp, '같은 가게'); await page.fill(`#lf-${k1}`, '레몬청'); await page.click('#lab-body .mn-labsave');
    await page.fill(`#lf-${k1}`, '자몽청'); await page.click('#lab-body .mn-labsave');
    {
      const rows = (await page.$$eval('#lab-body .mn-labsavedmain', xs => xs.map(x => x.textContent))).filter(x => x.includes('같은 가게'));
      const labels = await page.$$eval('#lab-body .mn-labsavedrow button[data-load]', xs => xs.map(x => x.getAttribute('aria-label')));
      ok(engName, nw, '첫 칸이 같은 저장본 둘이 줄에서 가려짐', rows.length === 2 && rows[0] !== rows[1] && rows.some(x => x.includes('레몬청')) && rows.some(x => x.includes('자몽청')), JSON.stringify(rows));
      ok(engName, nw, '불러오기 단추 이름에도 적은 값 모두', labels.some(x => x.includes('같은 가게, 레몬청')) && labels.some(x => x.includes('같은 가게, 자몽청')), JSON.stringify(labels));
    }
    // 저장본 지우기도 두 번 누른다(Fable F4). 한 번 누르면 묻고, 다시 누르면 그 저장본만 지운다. 불러오기 · 지우기는 44px 높이
    {
      const rowsN = () => page.$$eval('#lab-body .mn-labsavedrow', xs => xs.length);
      const n0 = await rowsN();
      const del = page.locator('#lab-body .mn-labsavedrow', { hasText: '자몽청' }).locator('button[data-del]');
      await del.click();
      ok(engName, nw, '저장본 지우기 한 번은 묻기', (await del.textContent()) === T.labDeleteConfirm && (await rowsN()) === n0 && await liveHas(page, T.labDeleteAsk));
      await del.click();
      const list = await page.textContent('#lab-body .mn-labsaved');
      ok(engName, nw, '한 번 더 누르면 그 저장본만 지움', (await rowsN()) === n0 - 1 && !list.includes('자몽청') && list.includes('레몬청'));
      const hs = await page.$$eval('#lab-body .mn-labsavedact button', xs => xs.map(x => Math.round(x.getBoundingClientRect().height)));
      ok(engName, nw, '불러오기 · 지우기 단추 높이 44px 이상', hs.length > 0 && hs.every(v => v >= 44), JSON.stringify(hs));
      // 캡처: 남은 줄의 지우기를 한 번 눌러 묻는 상태를 찍는다. 다른 단추를 누르면 묻던 단추는 처음 글로 돌아온다
      const del2 = page.locator('#lab-body .mn-labsavedrow', { hasText: '레몬청' }).locator('button[data-del]');
      await del2.click();
      { const r = await layoutIssues(page); ok(engName, nw, '지우기 묻는 단추 넘침 · 잘림 없음', noIssues(r), JSON.stringify(r)); }
      await shot(page.locator('#lab-body .mn-labsaved'), page, path.join(SHOTS, `${engName}-${nw}-실습-지우기묻기.png`));
      await loadBtn(page, '레몬청').click();
      ok(engName, nw, '다른 단추를 누르면 지우기 묻기를 거둠', (await del2.textContent()) === T.labDelete && (await rowsN()) === n0 - 1);
    }
    // 이모지가 섞여도 코드 포인트 120자까지 받는다(C6). 브라우저 maxlength는 UTF-16 단위라 120이면 여기서 막혔다
    const emo = '가'.repeat(117) + '😊😊';
    await page.fill(inp, emo);
    ok(engName, nw, '이모지 섞인 119자는 다 들어감', (await page.inputValue(inp)) === emo && (await page.textContent('#lab-prompt')).includes(`: ${emo}\n`));
    // 한글 조합 중에는 자르지 않고, 조합이 끝나면 120자로 자른다(크롬만: CDP로 조합을 흉내 낸다)
    if (chromium) {
      await page.fill(inp, '가'.repeat(120));
      await page.focus(inp);
      await page.$eval(inp, x => x.setSelectionRange(x.value.length, x.value.length));
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Input.imeSetComposition', { text: 'ㄴ', selectionStart: 1, selectionEnd: 1 });
      await cdp.send('Input.imeSetComposition', { text: '나', selectionStart: 1, selectionEnd: 1 });
      const mid = await page.inputValue(inp);
      await cdp.send('Input.insertText', { text: '나' });
      const end = await page.inputValue(inp);
      ok(engName, nw, '한글 조합 중에는 그대로, 끝나면 120자', Array.from(mid).length === 121 && end === '가'.repeat(120), `${Array.from(mid).length} → ${Array.from(end).length}`);
    }
    ok(engName, nw, '오류 없음(저장본 · 묻기 · 이모지)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  // 저장소는 열려 있지만 쓰기가 실패하는 브라우저(저장 공간이 참)에서도 적던 글이 사라지지 않는다(Fable F5).
  // 실습 열쇠의 쓰기만 실패하게 바꾼 뒤 두 칸을 차례로 적고 저장한다. 쓰기가 다시 되면 이 탭의 값을 그대로 쓴다
  {
    const { ctx, page, errors } = await newPage(browser, nw, { unlocked: true });
    await page.goto(BASE); await waitOpen(page); await waitKit(page);
    const k1 = t0.fields[1].key;
    const rowsN = p => p.$$eval('#lab-body .mn-labsavedrow', xs => xs.length);
    // 쓰기가 되는 동안 저장본 하나를 남겨 둔다(아래에서 다른 탭이 모두 지운다)
    await page.fill(inp, '남길 가게'); await page.click('#lab-body .mn-labsave');
    await page.evaluate(k => {
      const set = Storage.prototype.setItem;
      window.__full = true;
      Storage.prototype.setItem = function (key, v) { if (window.__full && key === k) throw new DOMException('가득 참', 'QuotaExceededError'); return set.call(this, key, v); };
    }, C.STORE.lab);
    await page.fill(inp, '첫 칸 글');
    await page.fill(`#lf-${k1}`, '둘째 칸 글');
    ok(engName, nw, '쓰기가 막혀도 적던 글이 남음', (await page.inputValue(inp)) === '첫 칸 글' && (await page.inputValue(`#lf-${k1}`)) === '둘째 칸 글' && (await page.textContent('#lab-prompt')).includes('첫 칸 글'));
    ok(engName, nw, '쓰기가 막히면 칸 아래와 맨 아래 안내', await page.isVisible('#lab-body .mn-labwarn') && (await page.textContent('#lab-body .mn-labfoot')).includes(T.labNoStore) && await liveHas(page, T.labNoStore));
    await page.click('#lab-body .mn-labsave');
    ok(engName, nw, '쓰기가 막히면 저장 결과 줄이 굵게 알림', (await page.getAttribute('#lab-body .mn-labmsg', 'data-state')) === 'fail' && (await page.textContent('#lab-body .mn-labmsg')) === T.labNoStore && (await rowsN(page)) === 2);
    { const r = await layoutIssues(page); ok(engName, nw, '저장 막힘 안내 넘침 · 잘림 없음', noIssues(r), JSON.stringify(r)); }
    // 쓰기가 막힌 채 지우면 이 화면에서만 지웠다고 알린다(Fable r2 FA3)
    const del = page.locator('#lab-body .mn-labsavedrow', { hasText: '첫 칸 글' }).locator('button[data-del]');
    await del.click(); await del.click();
    ok(engName, nw, '쓰기가 막힌 채 지우면 이 화면에서만 지웠다고 알림', await liveHas(page, T.labDeleteFail) && (await rowsN(page)) === 1);
    // 같은 글이 저장 목록 안, 지운 그 줄 자리에도 보인다(Fable r3 · r4). 남은 줄이 있으면 초점은 그 줄에 있다
    const dm = '#lab-body .mn-labdelmsg';
    ok(engName, nw, '지우기 안내가 지운 자리에 보임', await page.isVisible(dm) && (await page.textContent(dm)) === T.labDeleteFail && (await page.getAttribute(dm, 'data-state')) === 'fail'
      && await page.evaluate(s => document.querySelector(s).parentElement.classList.contains('mn-labsaved') && !!document.activeElement.closest('.mn-labsavedrow'), dm));
    { const r = await layoutIssues(page); ok(engName, nw, '지우기 안내 넘침 · 잘림 없음', noIssues(r), JSON.stringify(r)); }
    await shot(page.locator('#lab-body .mn-labblock', { has: page.locator('.mn-labsaved') }), page, path.join(SHOTS, `${engName}-${nw}-실습-지우기안내.png`));
    // 쓰기가 막힌 동안 다른 탭이 모두 지우면 이 탭도 받고, 쓰기가 다시 되어도 지운 저장본을 되살리지 않는다(Fable r2 FA2)
    const b = await ctx.newPage();
    b.setDefaultTimeout(Number(process.env.SYNK_QA_STEP_MS) || 20000);
    b.setDefaultNavigationTimeout(Number(process.env.SYNK_QA_NAV_MS) || 60000);
    b.on('pageerror', e => errors.push(`둘째 탭 ${e}`));
    b.on('console', m => { if (m.type() === 'error') errors.push(`둘째 탭 ${m.text()}`); });
    await b.goto(BASE); await waitOpen(b); await waitKit(b);
    // 다른 탭이 그냥 적는 것은 막힌 탭이 받지 않으므로 목록을 다시 그리지 않고, 지우기 안내도 그대로 남는다(Fable r5)
    await b.fill(inp, '둘째 탭 글'); await page.waitForTimeout(400);
    ok(engName, nw, '다른 탭이 적어도 막힌 탭의 지우기 안내는 남음', await page.isVisible(dm) && (await page.inputValue(inp)) === '첫 칸 글');
    await b.click('#lab-body .mn-labwipe'); await b.click('#lab-body .mn-labwipe');
    ok(engName, nw, '쓰기가 막힌 탭도 다른 탭의 모두 지우기를 받음', await seen(page, s => !document.querySelector('#lab-body .mn-labsavedrow') && document.querySelector(s).value === '', inp));
    ok(engName, nw, '다른 탭이 모두 지우면 지우기 안내도 걷음', !(await page.isVisible(dm)));
    // 마지막 저장본까지 지우면 목록이 비어 초점이 갈 줄이 없다. 초점과 화면이 안내 줄에 머문다
    await page.fill(inp, '막힌 가게'); await page.click('#lab-body .mn-labsave');
    const last = page.locator('#lab-body .mn-labsavedrow button[data-del]');
    await last.click(); await last.click();
    if (await rowsN(page)) await last.click();
    const at = await page.evaluate(s => { const p = document.querySelector(s), r = p.getBoundingClientRect(); return { focus: document.activeElement === p, top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight }; }, dm);
    ok(engName, nw, '마지막 저장본을 지우면 안내 줄이 화면 안에서 초점을 받음', (await rowsN(page)) === 0 && at.focus && at.top >= 0 && at.bottom <= at.h && (await page.textContent(dm)) === T.labDeleteFail, JSON.stringify(at));
    // 저장본 여섯 가운데 첫 줄을 지워도 안내가 화면 안에 있다(r4). 목록 맨 아래에 두면 휴대폰 화면 밖이다
    await page.evaluate(() => { window.__full = false; });
    for (let i = 1; i <= 6; i++) { await page.fill(inp, `가게 ${i}`); await page.click('#lab-body .mn-labsave'); }
    await page.evaluate(() => { window.__full = true; });
    { const first = page.locator('#lab-body .mn-labsavedrow button[data-del]').first();
      await first.evaluate(b => b.scrollIntoView({ block: 'center' }));
      await first.click(); await first.click();
      const at6 = await page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight, rows: document.querySelectorAll('#lab-body .mn-labsavedrow').length }; }, dm);
      ok(engName, nw, '저장본 여섯 가운데 첫 줄을 지워도 안내가 화면 안에 보임', at6.rows === 5 && at6.top >= 0 && at6.bottom <= at6.h && await page.isVisible(dm), JSON.stringify(at6)); }
    for (let i = 0; i < 15 && await rowsN(page); i++) await page.locator('#lab-body .mn-labsavedrow button[data-del]').first().click();
    await page.evaluate(() => { window.__full = false; });
    await page.fill(`#lf-${k1}`, '다시 적은 글');
    ok(engName, nw, '다음에 바꾸면 지우기 안내를 걷음', !(await page.isVisible(dm)));
    const kept = await page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), C.STORE.lab);
    const drafts = kept ? Object.values(kept.drafts || {}).flatMap(d => Object.values(d)) : [];
    ok(engName, nw, '쓰기가 다시 되면 이 탭의 값을 쓰고 지운 저장본은 되살리지 않음', !(await page.isVisible('#lab-body .mn-labwarn')) && (await page.textContent('#lab-body .mn-labfoot')).includes(T.labLocal) && !!kept && kept.saved.length === 0 && drafts.includes('다시 적은 글') && !drafts.includes('첫 칸 글') && (await rowsN(page)) === 0, JSON.stringify(kept).slice(0, 200));
    ok(engName, nw, '오류 없음(쓰기 막힘)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  // 두 탭(C1 · C2): 한쪽이 적거나 체크하거나 모두 지우면 다른 쪽도 맞추고, 서로의 것을 덮거나 지운 것을 되살리지 않는다
  {
    const { ctx, page: a, errors } = await newPage(browser, nw, { unlocked: true });
    const b = await ctx.newPage();
    b.setDefaultTimeout(Number(process.env.SYNK_QA_STEP_MS) || 20000);
    b.setDefaultNavigationTimeout(Number(process.env.SYNK_QA_NAV_MS) || 60000);
    b.on('pageerror', e => errors.push(`둘째 탭 ${e}`));
    b.on('console', m => { if (m.type() === 'error') errors.push(`둘째 탭 ${m.text()}`); });
    for (const p of [a, b]) { await p.goto(BASE); await waitOpen(p); await waitKit(p); }
    await a.fill(inp, '두 탭 값');
    ok(engName, nw, '두 탭: 다른 탭이 적은 값이 보임', await seen(b, ([s, v]) => document.querySelector(s).value === v, [inp, '두 탭 값']));
    await b.check('#ls-0');
    ok(engName, nw, '두 탭: 다른 탭의 체크가 보임', await seen(a, () => document.querySelector('#ls-0').checked));
    await a.reload(); await waitOpen(a); await waitKit(a);
    ok(engName, nw, '두 탭: 다른 탭이 체크해도 적은 값이 남음', (await a.inputValue(inp)) === '두 탭 값' && await a.isChecked('#ls-0'));
    await a.click('#lab-body .mn-labwipe'); await a.click('#lab-body .mn-labwipe');
    ok(engName, nw, '두 탭: 모두 지우면 다른 탭도 비움', await seen(b, s => document.querySelector(s).value === '' && !document.querySelector('#ls-0').checked, inp));
    await b.check('#ls-1');
    await a.reload(); await waitOpen(a); await waitKit(a);
    ok(engName, nw, '두 탭: 지운 값을 되살리지 않음', (await a.inputValue(inp)) === '' && !(await a.isChecked('#ls-0')) && await a.isChecked('#ls-1'));
    const lists = BOOK.checklists, c0 = `ck-${lists[0].items[0].id}`;
    await a.click(`#cl-${lists[0].id}`); await b.click(`#cl-${lists[0].id}`);
    await a.check('#' + c0);
    ok(engName, nw, '두 탭: 다른 탭의 점검표 체크가 보임', await seen(b, id => document.getElementById(id).checked, c0));
    await b.click(`#cl-${lists[3].id}`); await b.click('#check-panel .mn-textbtn');
    await a.reload(); await waitOpen(a); await waitKit(a);
    await a.click(`#cl-${lists[0].id}`);
    ok(engName, nw, '두 탭: 다른 목록 다시 하기가 이 체크를 지우지 않음', await a.isChecked('#' + c0));
    ok(engName, nw, '오류 없음(두 탭)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  // 킷을 기다리는 사이에 독자가 옮기면 처음 주소로 끌고 가지 않는다(C5). 킷 자료를 2.5초 늦게 준다
  {
    const { ctx, page, errors } = await newPage(browser, 1440, { unlocked: true });
    await page.route(/kit\.json/, async r => { await new Promise(res => setTimeout(res, 2500)); await r.continue(); });
    const tSee = L.tasks.find(t => t.steps.some(s => s.see)), sw = tSee.steps.find(s => s.see).see;
    await page.goto(BASE + `#check-${BOOK.checklists[3].id}`); await waitOpen(page);
    await page.click(`#lr-${tSee.role}`); await page.check(`#lt-${tSee.id}`);
    await page.click(`#lab-body a.mn-steplink[href="#sw-${sw}"]`);
    await waitKit(page); await page.waitForTimeout(400); await settle(page);
    const r = await page.evaluate(id => { const b = document.getElementById('sw-' + id).getBoundingClientRect(); return { hash: location.hash, top: Math.round(b.top), h: innerHeight, inside: !!(document.activeElement && document.activeElement.closest('#sw-' + id)) }; }, sw);
    ok(engName, 1440, '킷을 기다리는 사이 옮긴 곳에 머묾', r.hash === `#sw-${sw}` && r.inside && r.top > -2 && r.top < r.h * 0.6, JSON.stringify(r));
    ok(engName, 1440, '오류 없음(킷 기다림)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
}

/* ── 책 판(문턱 · 열린 화면 · 한 폭 흐름) ── */
async function fullFlow(browser, engName) {
  const chromium = engName === 'chromium';
  for (const w of WIDTHS) {
    // 1) 문턱 화면 · 넘침 · 캡처
    {
      const { ctx, page, errors } = await newPage(browser, w);
      await page.goto(BASE);
      await page.waitForSelector('#code');
      ok(engName, w, '문턱 보임', await page.isVisible('#gate') && !(await page.isVisible('#book')));
      await page.evaluate(() => document.fonts && document.fonts.ready);
      { const r = await layoutIssues(page); ok(engName, w, '문턱 넘침 · 잘림 없음', noIssues(r), JSON.stringify(r)); }
      { const f = await screenFit(page); ok(engName, w, '문턱 화면 글 맞음', !f.over && !f.hand.length, JSON.stringify(f)); }
      await shot(page, page, path.join(SHOTS, `${engName}-${w}-문턱.png`), { fullPage: true });
      await page.fill('#code', 'AB'); await page.click('#code-go');
      ok(engName, w, '짧은 코드 안내', (await page.textContent('#code-err')) === M.fill(T.codeShort, { n: 2 }));
      await page.fill('#code', 'ABCD-EFGH-JKMO'); await page.click('#code-go');
      ok(engName, w, '없는 글자 안내', (await page.textContent('#code-err')) === M.fill(T.codeBadChar, { ch: 'O' }));
      await page.fill('#code', 'ABCD-EFGH-JKMN'); await page.click('#code-go');
      await page.waitForFunction(() => document.querySelector('#code-err').textContent.length > 0);
      ok(engName, w, '틀린 코드 안내', (await page.textContent('#code-err')) === T.codeWrong);
      ok(engName, w, '틀린 코드면 안 열림', !(await page.isVisible('#book')));
      if (CODE) {
        await page.fill('#code', CODE.toLowerCase().replace(/-/g, ' '));
        await page.click('#code-go');
        await waitOpen(page);
        ok(engName, w, '맞는 코드로 열림', await page.isVisible('#week-body'));
        ok(engName, w, '기억함', await page.evaluate(k => !!localStorage.getItem(k), C.STORE.reader));
        await waitKit(page);   // 킷 파일을 받는 중에 새로 고치면 그 요청이 끊긴 것으로 잡힌다
        await page.reload(); await waitOpen(page);
        ok(engName, w, '다시 열면 묻지 않음', !(await page.isVisible('#gate')));
        await waitKit(page);
      }
      ok(engName, w, '콘솔 · 요청 오류 없음(문턱)', errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
    // 2) 열린 화면
    {
      const { ctx, page, errors, reqs } = await newPage(browser, w, { unlocked: true, ctx: chromium ? { permissions: ['clipboard-read', 'clipboard-write'] } : {} });
      await page.goto(BASE); await waitOpen(page); await waitKit(page);
      await page.evaluate(() => document.fonts && document.fonts.ready);
      { const r = await layoutIssues(page); ok(engName, w, '열린 화면 넘침 · 잘림 없음', noIssues(r), JSON.stringify(r)); }
      ok(engName, w, '보충 글꼴은 아직 받지 않음', !reqs.some(u => /manual-sans-x/.test(u)));
      ok(engName, w, '이번 주 = 맨 앞 주', (await page.textContent('.mn-verdict-h')) === FIX.weeks[0].verdict.headline);
      ok(engName, w, '고침 줄', FIX.weeks[0].revised ? await page.isVisible('#week-body .mn-revised') : true);
      ok(engName, w, '레시피 글 그대로', (await page.textContent('#week-body .mn-prompt')) === FIX.weeks[0].recipe.prompt);
      // 강의장 화면: 한눈에 → 판결 → 헛돈 경보 → 레시피
      const W0 = FIX.weeks[0];
      const scrT = () => page.textContent('#slides .s-t');
      ok(engName, w, '화면 한눈에 = 주차 제목', (await scrT()) === M.weekTitle(W0.week, T, C.LANG), await scrT());
      const fits = [await screenFit(page)];
      for (const want of [W0.verdict.headline, W0.waste.name, W0.recipe.title]) { await page.click('#slide-ctl [data-go="1"]'); ok(engName, w, `화면 넘김 → ${want.slice(0, 8)}`, (await scrT()) === want); fits.push(await screenFit(page)); }
      ok(engName, w, '마지막 장에서 다음 꺼짐', await page.isDisabled('#slide-ctl [data-go="1"]'));
      ok(engName, w, '화면 글 맞음(네 장)', fits.every(f => !f.over && !f.hand.length), JSON.stringify(fits.filter(f => f.over || f.hand.length)));
      for (let i = 0; i < 3; i++) await page.click('#slide-ctl [data-go="-1"]');
      ok(engName, w, '처음으로 돌아옴', (await page.textContent('#slide-pos')) === T.slideAll);
      await shot(page, page, path.join(SHOTS, `${engName}-${w}-열림.png`), { fullPage: true });
      // 지난 주
      const past = FIX.weeks.slice(1);
      if (past.length) {
        ok(engName, w, '지난 주 수', (await page.$$('#archive-list .mn-row')).length === past.length);
        await page.fill('#archive-q', '없는낱말쿄쿄');
        ok(engName, w, '검색 없음 안내', (await page.textContent('#archive-list')).includes(T.noMatch));
        await page.fill('#archive-q', '');
        await page.click('#archive-list .mn-row-btn');
        ok(engName, w, '펼치기', (await page.getAttribute('#archive-list .mn-row-btn', 'aria-expanded')) === 'true' && await page.isVisible('#archive-list .mn-detail'));
      } else ok(engName, w, '지난 주가 없으면 안내', (await page.textContent('#archive-list')).includes(T.empty));
      // 킷 탭 · 파일 설명
      const tabs = await page.$$('#kit-body [role=tab]');
      ok(engName, w, '킷 탭 열하나(폴더 넷과 맨 위 파일)', tabs.length === BOOK.kit.files.length && tabs.length === 11, String(tabs.length));
      ok(engName, w, '하위 폴더 파일 탭', (await Promise.all(tabs.map(t => t.textContent()))).map(x => x.normalize('NFC')).includes('02_rules/anti_patterns.md'));
      // 처음 펴는 파일(책 자료의 첫 파일, 작업실안내.md)이 첫 탭이고 처음 열린 글이다(Fable F3)
      {
        const first = BOOK.kit.files[0].name.normalize('NFC');
        const kf = KIT_FILES.find(f => f.name === first);
        ok(engName, w, '처음 탭은 처음 펴는 파일', (await tabs[0].textContent()).normalize('NFC') === first && (await page.getAttribute('#kt-0', 'aria-selected')) === 'true' && !!kf && (await page.textContent('#kit-panel .mn-file')) === kf.text);
      }
      await tabs[1].click();
      const name1 = (await tabs[1].textContent()).normalize('NFC');
      ok(engName, w, '탭 누르면 바뀜', (await page.evaluate(() => document.querySelector('#kit-body [role=tab][aria-selected=true]').textContent)).normalize('NFC') === name1);
      ok(engName, w, '파일 설명', (await page.textContent('#kit-role')) === (BOOK.kit.files.find(f => f.name.normalize('NFC') === name1) || {}).role);
      await page.keyboard.press('ArrowRight');
      ok(engName, w, '방향키로 옮김', (await page.evaluate(() => document.activeElement.id)) === 'kt-2');
      // 요청문 열둘
      ok(engName, w, '요청문 열둘', (await page.$$('#switches-body .mn-switch')).length === 12);
      const s0 = BOOK.switches[0];
      ok(engName, w, '요청문 칸 글', (await page.textContent(`#sw-${s0.id} h4`)) === s0.name && (await page.textContent(`#sw-${s0.id} .mn-guard`)).includes(s0.guard) && (await page.textContent(`#sw-${s0.id} .mn-prompt`)) === s0.prompt);
      // 바로 쓰는 요청문과 실습 요청문은 굴리지 않아도 끝까지 보인다(상자 높이에 잘린 줄이 없다). 킷 파일 미리 보기만 굴리는 상자다.
      { const cut = await page.$$eval('#switches-body .mn-prompt, #lab-prompt', xs => xs.filter(p => p.scrollHeight > p.clientHeight + 1).map(p => (p.closest('[id]') || p).id)); ok(engName, w, '요청문 상자 잘림 없음', cut.length === 0, cut.join(' ')); }
      // 복사(이번 주 레시피)
      await page.click('#week-body .mn-copy');
      await page.waitForFunction(() => ['done', 'fail'].includes(document.querySelector('#week-body .mn-copy').dataset.state));
      const state = await page.getAttribute('#week-body .mn-copy', 'data-state');
      if (chromium) {
        const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
        // 윈도 클립보드는 읽을 때 줄끝을 CRLF로 돌려준다
        ok(engName, w, '복사됨', state === 'done' && clip !== null && clip.split('\r').join('') === FIX.weeks[0].recipe.prompt, `state=${state}`);
      } else ok(engName, w, '복사 단추가 결과를 알림', state === 'done' || state === 'fail', `state=${state}`);
      // 실습 칸
      await labBasics(page, engName, w);
      if (w === 390 || w === 1440) await labFlow(page, engName, w, chromium);
      // 점검표 넷
      await checkFlow(page, engName, w);
      ok(engName, w, '메일 칸 꺼짐', EN ? !(await page.$('#mail')) : !(await page.$('#mail-body form')) && (await page.textContent('#mail-body')).includes(T.mailOff));
      if (w === 1440) {
        const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#kit-zip')]);
        ok(engName, w, 'ZIP 이름', dl.suggestedFilename() === C.KIT.downloadName, dl.suggestedFilename());
      }
      { const r = await layoutIssues(page); ok(engName, w, '흐름 뒤 넘침 · 잘림 없음', noIssues(r), JSON.stringify(r)); }
      ok(engName, w, '콘솔 · 요청 오류 없음(열림)', errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
  }

  // 3) 한 폭에서만 보는 흐름
  const w = WIDTHS.includes(390) ? 390 : WIDTHS[0];
  // 구역 주소로 바로 열기(설계 E12)
  for (const [hash, want] of [[`#sw-${BOOK.switches[3].id}`, 'sw'], [`#check-${BOOK.checklists[3].id}`, 'check'], ['#lab', 'lab']]) {
    const { ctx, page, errors } = await newPage(browser, w, { unlocked: true });
    await page.goto(BASE + hash); await waitOpen(page); await waitKit(page);
    const okFocus = await page.waitForFunction(([h, k]) => {
      const a = document.activeElement;
      if (!a) return false;
      if (k === 'sw') return !!a.closest(h);
      if (k === 'check') return a.id === 'cl-' + h.slice(7) && a.getAttribute('aria-selected') === 'true';
      return a.id === 'lab-title';
    }, [hash, want], { timeout: 10000 }).then(() => true, () => false);
    await settle(page);
    const top = await page.evaluate(([h, k]) => (k === 'check' ? document.getElementById('check') : document.querySelector(h)).getBoundingClientRect().top, [hash, want]);
    ok(engName, w, `${hash}로 바로 열면 그 자리에 초점`, okFocus && top > -2 && top < 400, `top=${Math.round(top)}`);
    if (want === 'check') {
      await page.evaluate(id => { location.hash = '#check-' + id; }, BOOK.checklists[1].id);
      ok(engName, w, '주소만 바꿔도 그 점검표 탭', await page.waitForFunction(id => document.getElementById('cl-' + id).getAttribute('aria-selected') === 'true', BOOK.checklists[1].id).then(() => true, () => false));
    }
    ok(engName, w, `오류 없음(${hash})`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  // 글꼴이 늦게 와서 위쪽 글의 높이가 바뀌어도 연 자리와 초점을 지킨다(느린 연결). 그 사이에 독자가 내렸으면 끌어올리지 않는다
  for (const moved of [false, true]) {
    const { ctx, page } = await newPage(browser, w, { unlocked: true });
    let release;
    const held = new Promise(r => { release = r; });
    await page.route(/\.woff2(\?|$)/, async r => { await held; await r.continue().catch(() => {}); });
    await page.goto(BASE + '#lab', { waitUntil: 'commit' }); await waitOpen(page); await waitKit(page);
    const early = await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'lab-title', null, { timeout: 10000 }).then(() => true, () => false);
    await settle(page);
    if (moved) { await page.mouse.wheel(0, 900); await page.waitForTimeout(400); await settle(page); }
    release();
    await page.waitForLoadState('load');
    await page.evaluate(() => document.fonts && document.fonts.ready.then(() => true));
    await page.waitForTimeout(300); await settle(page);
    const r = await page.evaluate(() => ({ top: Math.round(document.getElementById('lab').getBoundingClientRect().top), id: (document.activeElement || {}).id }));
    if (moved) ok(engName, w, '글꼴을 기다리는 사이에 내렸으면 끌어올리지 않음', r.top < -300, `top=${r.top}`);
    else ok(engName, w, '글꼴이 늦게 와도 #lab 자리와 초점을 지킴', early && r.id === 'lab-title' && r.top > -2 && r.top < 60, `top=${r.top} 초점=${r.id}`);
    await ctx.close();
  }
  // 긴 값 · 저장 여섯 · 보충 글꼴(375 폭)
  {
    const nw = WIDTHS.includes(375) ? 375 : w;
    const { ctx, page, errors, reqs } = await newPage(browser, nw, { unlocked: true });
    await page.goto(BASE); await waitOpen(page); await waitKit(page);
    await page.evaluate(() => document.fonts && document.fonts.ready);
    const t0 = BOOK.lab.tasks.find(t => t.role === BOOK.lab.roles[0].id);
    if (EN) ok(engName, nw, '영어 쪽은 한글 보충 글꼴을 싣지 않음', !XCHAR);
    else if (XCHAR) {
      const xs = () => page.evaluate(() => [...document.fonts].filter(f => f.family.replace(/["']/g, '') === 'SYNK Sans' && !/^U\+0-10FFFF$/i.test(String(f.unicodeRange).trim())).map(f => f.status));
      const before = await xs();
      ok(engName, nw, '보충 글꼴은 처음에 받지 않음', before.length === 1 && before[0] === 'unloaded' && !reqs.some(u => /manual-sans-x/.test(u)), JSON.stringify(before));
      await page.fill(`#lf-${t0.fields[0].key}`, XCHAR.repeat(3));
      const loaded = await page.waitForFunction(() => [...document.fonts].some(f => f.family.replace(/["']/g, '') === 'SYNK Sans' && !/^U\+0-10FFFF$/i.test(String(f.unicodeRange).trim()) && f.status === 'loaded'), null, { timeout: 15000 }).then(() => true, () => false);
      ok(engName, nw, '쪽에 없는 한글을 적으면 보충 글꼴을 받음', loaded && reqs.some(u => /manual-sans-x\.woff2\?v=/.test(u)));
    } else ok(engName, nw, '보충 글꼴 범위', false, 'index.html에 unicode-range가 없다');
    // 120자를 넘는 151자를 넣는다. 칸이 120자에서 멈추고 요청문에도 120자만 들어가야 한다
    const long = '가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허'.repeat(5);
    for (let i = 0; i < 7; i++) {
      for (const f of t0.fields) await page.fill(`#lf-${f.key}`, String(i) + long);
      await page.click('#lab-body .mn-labsave');
    }
    ok(engName, nw, '일곱째는 가장 옛것을 빼고 알림', await liveHas(page, T.labSavedDropped) && (await page.textContent('#lab-body .mn-labmsg')) === T.labSavedDropped);
    ok(engName, nw, '저장은 여섯까지 · 안내', (await page.$$('#lab-body .mn-labsavedrow')).length === 6 && await page.isVisible('#lab-body .mn-labfull'));
    {
      const want = Array.from('6' + long).slice(0, 120).join('');
      const got = await page.inputValue(`#lf-${t0.fields[0].key}`);
      ok(engName, nw, '151자를 넣어도 120자에서 멈춤', Array.from('6' + long).length > 120 && got === want && (await page.textContent('#lab-prompt')).includes(`- ${t0.fields[0].label}: ${want}\n`), `${Array.from(got).length}자`);
    }
    const rows = await page.$$eval('#lab-body .mn-labsavedrow', xs => xs.filter(x => x.scrollWidth > x.clientWidth + 1).length);
    ok(engName, nw, '저장 줄이 넘치지 않음', rows === 0);
    { const r = await layoutIssues(page); ok(engName, nw, '긴 값 · 여섯 줄에도 넘침 · 잘림 없음', noIssues(r), JSON.stringify(r)); }
    await page.evaluate(() => document.getElementById('lab').scrollIntoView());
    await shot(page.locator('#lab'), page, path.join(SHOTS, `${engName}-${nw}-실습-여섯.png`));
    ok(engName, nw, '오류 없음(긴 값)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  // 실습 칸과 점검표 칸 캡처(교차 검수용, 처음 상태)
  for (const cw of WIDTHS.filter(x => x === 390 || x === 1440)) {
    const { ctx, page } = await newPage(browser, cw, { unlocked: true, reduce: true });
    await page.goto(BASE); await waitOpen(page); await waitKit(page);
    await page.evaluate(() => document.fonts && document.fonts.ready);
    for (const id of ['lab', 'switches', 'check', 'kit']) await shot(page.locator('#' + id), page, path.join(SHOTS, `${engName}-${cw}-칸-${id}.png`));
    await ctx.close();
  }
  if (CODE) {
    const { ctx, page, errors } = await newPage(browser, w);
    await page.goto(BASE + '#k=' + encodeURIComponent(CODE)); await waitOpen(page);
    ok(engName, w, '#k= 링크로 열림', true);
    ok(engName, w, '주소에서 코드 지움', !(await page.evaluate(() => location.hash.includes('k='))));
    await waitKit(page);
    ok(engName, w, '오류 없음(#k=)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  if (CODE) {
    const { ctx, page } = await newPage(browser, w, { noStorage: true });
    await page.goto(BASE); await page.fill('#code', CODE); await page.click('#code-go'); await waitOpen(page);
    ok(engName, w, '저장 막힘 안내', (await page.textContent('#week-body')).includes(T.noStore));
    ok(engName, w, '실습 저장 막힘 안내', (await page.textContent('#lab-body .mn-labfoot')).includes(T.labNoStore) && await page.isVisible('#lab-body .mn-labwarn'));
    await page.click('#lab-body .mn-labsave');
    ok(engName, w, '저장이 막혀도 이 화면에는 남음', (await liveHas(page, T.labNoStore)) && (await page.$$('#lab-body .mn-labsavedrow')).length === 1 && (await page.getAttribute('#lab-body .mn-labmsg', 'data-state')) === 'fail');
    await waitKit(page);
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await newPage(browser, w, { unlocked: true, allowFail: /patchnotes\.json/ });
    await page.route(/data\/patchnotes\.json/, r => r.abort());
    await page.goto(BASE); await waitOpen(page); await waitKit(page);
    ok(engName, w, 'JSON 막힘 → 폴백', (await page.textContent('.mn-verdict-h')) === FIX.weeks[0].verdict.headline && (await page.textContent('#week-body')).includes(T.stale));
    ok(engName, w, '오류 없음(폴백)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  if (FIX.weeks.length > 1) {
    const { ctx, page } = await newPage(browser, w, { unlocked: true });
    const old = { ...FIX, weeks: FIX.weeks.slice(1) };
    await page.route(/data\/patchnotes\.json/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(old) }));
    await page.goto(BASE); await waitOpen(page); await waitKit(page);
    ok(engName, w, '옛 JSON이면 폴백이 앞', (await page.textContent('.mn-verdict-h')) === FIX.weeks[0].verdict.headline && (await page.$$('#archive-list .mn-row')).length === FIX.weeks.length - 1);
    await ctx.close();
  }
  if (!EN) {
    // 메일 칸을 켠 판: 보낸 값을 가로채 견준다
    const { ctx, page, errors } = await newPage(browser, w, { unlocked: true });
    await page.route(/\/ai\/manual\/copy\.js/, async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace('"MAIL":{"open":false}', '"MAIL":{"open":true}') }); });
    let sent = null;
    await page.route(/docs\.google\.com\/forms/, async r => { sent = r.request().postData(); await r.fulfill({ status: 200, body: '' }); });
    await page.goto(BASE + '?from=qa-test'); await waitOpen(page); await waitKit(page);
    await page.fill('#mail-email', 'not-an-email'); await page.click('#mail-body button[type=submit]');
    ok(engName, w, '메일 틀림 막힘', (await page.textContent('#mail-err')).includes('이메일') && sent === null);
    await page.fill('#mail-email', 'reader@example.com'); await page.click('#mail-body button[type=submit]');
    ok(engName, w, '동의 없으면 막힘', (await page.textContent('#mail-err')).includes('동의') && sent === null);
    await page.check('#mail-consent'); await page.click('#mail-body button[type=submit]');
    await page.waitForSelector('#mail-body .mn-done');
    const p = new URLSearchParams(sent || '');
    ok(engName, w, '보낸 값', p.get(C.FORM.email) === 'reader@example.com' && p.get(C.FORM.type) === C.FORM.typeValue && p.get(C.FORM.consent) === C.FORM.consentValue && p.get(C.FORM.body) === `${C.FORM.marker}\n${C.FORM.consentLine}\n들어온 곳: qa-test · 화면 언어 한국어`, sent);
    ok(engName, w, '오류 없음(메일)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  {
    // 칸 열쇠가 constructor여도 빈 칸 · 저장 목록 · 저장 값에 함수 글이 들지 않는다(설계 E13, 카본 C1 12-04). 쪽 속 책 자료의 첫 칸 열쇠만 바꿔 띄운다
    const { ctx, page, errors } = await newPage(browser, w, { unlocked: true });
    const B2 = JSON.parse(JSON.stringify(BOOK));
    B2.lab.tasks[0].fields[0].key = 'constructor';
    await page.route(u => u.href === BASE, async r => {
      const res = await r.fetch();
      const body = (await res.text()).replace(/(<script type="application\/json" id="book-data">)([\s\S]*?)(<\/script>)/, (_, a, j, c) => {
        const b = JSON.parse(j);
        b.lab.tasks[0].fields[0].key = 'constructor';
        return a + JSON.stringify(b).replace(/</g, '\\u003c') + c;
      });
      await r.fulfill({ response: res, body });
    });
    const fn = s => /native code|function Object/.test(s || '');
    await page.goto(BASE); await waitOpen(page); await waitKit(page);
    const t0 = B2.lab.tasks[0];
    ok(engName, w, 'constructor 칸: 빈 칸과 요청문', (await page.inputValue('#lf-constructor')) === '' && (await page.textContent('#lab-prompt')) === M.buildLab(B2, t0.id, {}));
    await page.click('#lab-body .mn-labsave');
    await page.fill('#lf-constructor', '딸기잼');
    await page.click('#lab-body .mn-labsave');
    const list = await page.textContent('#lab-body .mn-labsaved');
    const store = await page.evaluate(k => localStorage.getItem(k), C.STORE.lab);
    ok(engName, w, 'constructor 칸: 저장 목록과 저장 값', !fn(list) && !fn(store) && list.includes('딸기잼') && (await page.$$('#lab-body .mn-labsavedrow')).length === 2, `${list.replace(/\s+/g, ' ').slice(0, 120)} | ${String(store).slice(0, 160)}`);
    await page.reload(); await waitOpen(page); await waitKit(page);
    ok(engName, w, 'constructor 칸: 새로 고친 뒤', (await page.inputValue('#lf-constructor')) === '딸기잼' && (await page.textContent('#lab-prompt')) === M.buildLab(B2, t0.id, { constructor: '딸기잼' }));
    ok(engName, w, '오류 없음(constructor 칸)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  await labMore(browser, engName, chromium);
  {
    const { ctx, page, errors } = await newPage(browser, w, { unlocked: true, reduce: true });
    await page.goto(BASE); await waitOpen(page); await waitKit(page);
    await (await page.$$('#kit-body [role=tab]'))[3].click();
    await page.click(`#lr-${BOOK.lab.roles[2].id}`);
    await page.click(`#cl-${BOOK.checklists[2].id}`);
    ok(engName, w, '움직임 줄이기 오류 없음', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  // 다시 온 독자가 움직임 줄이기를 켰고 manual.js를 받지 못해도, 가려 둔 입구가 5초 뒤에는 보인다
  {
    const { ctx, page } = await newPage(browser, w, { unlocked: true, reduce: true, allowFail: /manual\.js/ });
    await page.route(/\/manual\.js(\?|$)/, r => r.abort());
    await page.goto(BASE);
    const seen = await page.waitForFunction(() => getComputedStyle(document.querySelector('#gate')).visibility === 'visible', null, { timeout: 9000 }).then(() => true, () => false);
    ok(engName, w, '스크립트를 못 받아도 입구가 다시 보임(움직임 줄이기)', seen);
    await ctx.close();
  }
}

화면시험({ 분: 30 }, async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = spawn(process.execPath, [path.join(HERE, 'serve.mjs'), '--port', String(PORT), '--root', ROOTDIR], { stdio: 'ignore' });
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { try { up = (await fetch(BASE)).ok; } catch (e) { await new Promise(r => setTimeout(r, 100)); } }
    if (!up) throw new Error(`미리 보기 서버가 뜨지 않았어요(${BASE})`);
    for (const engName of ENGINES) {
      const browser = await launch(engName);
      console.log(`[${engName}]`);
      try { if (MODE === 'pre' && !EN) await preFlow(browser, engName); await fullFlow(browser, engName); } finally { await 닫기(browser); }
    }
  } finally { server.kill(); }
  const passed = results.filter(r => r.pass).length;
  console.log(`\n확인(${{ test: '시험 자료', book: '책판', dist: 'dist', pre: '사전예약 판' }[MODE]}${EN ? ' 영어 쪽' : ''}) ${passed}/${results.length} 통과${CODE ? '' : ' (보관함 코드가 없어 코드 넣기 흐름은 건너뜀)'} · 캡처 ${path.relative(REPO, SHOTS)}`);
  fs.writeFileSync(path.join(SHOTS, '결과.json'), JSON.stringify({ at: new Date().toISOString(), mode: MODE, passed, total: results.length, results }, null, 1));
  process.exitCode = failed ? 1 : 0;
});
