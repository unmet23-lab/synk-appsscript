// AI 매뉴얼 웹북의 개인 코드와 최신판 받기 확인(Playwright, 회사 서버는 흉내 낸 답으로 대신한다). 설계: ../설계_개인코드.md
//   node experiences/synk-ai-manual/build.mjs && node experiences/synk-ai-manual/qa/개인코드확인.mjs [--영어] [--엔진 chromium] [--폭 390,1440] [--캡처 <폴더>] [--포트 5021]
// dist/의 사전예약 판(과 en/)을 본다. 실제 회사 서버에는 아무것도 보내지 않는다(workspace.synk.im으로 가는 요청을 모두 가로챈다).
// 공용 코드(저장소 밖 보관함)는 「개인 코드 칸에 책 코드를 넣은 때」에만 쓰고 출력하지 않는다. 보관함이 없으면 그 줄만 건너뛴다.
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
function findPlaywright() {
  try { return require('playwright'); } catch (e) { /* 아래 */ }
  const r = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: HERE, encoding: 'utf8' });
  const main = r.status === 0 && r.stdout.trim() ? path.dirname(r.stdout.trim()) : null;
  if (main) try { return createRequire(path.join(main, 'package.json'))('playwright'); } catch (e) { /* 아래 */ }
  return null;
}
const pw = findPlaywright();
if (!pw) { console.error('[멈춤] playwright를 찾지 못했어요.'); process.exit(2); }

const EN = process.argv.includes('--영어');
const KO = require(path.join(HERE, '../src/copy.js'));
const enCopy = JSON.parse(fs.readFileSync(path.join(HERE, '../src/copy.en.json'), 'utf8'));
const M = require(path.join(HERE, '../src/manual.js'));
const P = require(path.join(HERE, '../src/personal.js'));
const C = EN ? { ...KO, ...enCopy, LANG: 'en' } : KO, T = C.T, LANG = EN ? 'en' : 'ko', OTHER = EN ? 'ko' : 'en';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('--포트', EN ? 5022 : 5021));
const ENGINES = arg('--엔진', 'chromium').split(','), WIDTHS = arg('--폭', '390,1440').split(',').map(Number);
const SHOTS = path.resolve(arg('--캡처', path.join(HERE, 'shots', `개인코드-${LANG}`)));
const ROOTDIR = path.join(HERE, '..', 'dist');
const KOBASE = `http://localhost:${PORT}/ai/manual/`, BASE = EN ? `${KOBASE}en/` : KOBASE;
const VAULT = path.join(os.homedir(), 'Documents/SYNK-보관함/AI매뉴얼/열람코드.txt');
const SHARED = fs.existsSync(VAULT) ? (/코드: ([2-9A-Z-]{14})/.exec(fs.readFileSync(VAULT, 'utf8')) || [])[1] : null;
const WEEKS = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'src/data', EN ? 'patchnotes.en.json' : 'patchnotes.json'), 'utf8')).weeks;

const ZIPBYTES = Number((/"zipBytes":(\d+)/.exec(fs.readFileSync(path.join(ROOTDIR, 'ai/manual', EN ? 'en' : '', 'index.html'), 'utf8')) || [])[1]);   // 쪽의 스타터 킷 크기
const CODE = 'SYNK-TLST-2345';   // 시험 꼴. 실제로 발급하지 않는다(L이 든 코드도 받는지 함께 본다)
const DAY = 86400000, now = Date.now();
const iso = t => new Date(t).toISOString();
const grant = (over = {}) => ({
  version: 1, bookId: 'ai-manual-v1', lang: LANG, channel: EN ? 'gumroad' : 'kmong', weeks: 24, startedAt: iso(now - 3 * DAY), updatesUntil: iso(now + 100 * DAY), active: true,
  session: 'rc_test.' + 'a'.repeat(64), newest: '1.4',
  current: { version: '1.4', releasedOn: '2026-12-18', files: { pdf: { size: 2401000 }, kit: { size: 24500 } } },
  releases: [
    { version: '1.4', releasedOn: '2026-12-18', changes: ['시험용 바뀐 점 하나. 긴 줄이 두 줄로 넘어가도 칸이 무너지지 않는지 본다.', '시험용 바뀐 점 둘.'] },
    { version: '1.3', releasedOn: '2026-12-10', changes: ['시험용 첫 판.'] },
  ],
  ...over,
});

// 화면과 같은 규칙: 끝나는 날이 올해가 아니면 해를 붙인다
const endText = g => { const d = P.kstDay(g.updatesUntil), y = d.slice(0, 4), s = M.fmtDate(d, LANG); return y === P.kstDay(Date.now()).slice(0, 4) ? s : EN ? `${s}, ${y}` : `${y}년 ${s}`; };
const results = []; let failed = 0;
const ok = (eng, w, name, pass, note = '') => { results.push({ eng, w, name, pass: !!pass }); if (!pass) { failed++; console.log(`  ✗ ${eng} ${w} ${name} ${note}`); } };
const launch = async name => {
  if (name === 'chromium') return pw.chromium.launch({ channel: 'chrome' }).catch(() => pw.chromium.launch());
  if (name !== 'firefox') return pw[name].launch();
  try { return await pw.firefox.launch(); } catch (e) {
    return pw.firefox.launch({ executablePath: path.join(process.env.LOCALAPPDATA || '', 'Packages', 'Claude_pzs8sxrjxfjjc', 'LocalCache', 'Local', 'ms-playwright', 'firefox-1555', 'firefox', 'firefox.exe') });
  }
};
/** 새 쪽. server(what, body) → { status, body } | 'dead'. 서버로 간 본문은 asked에 남는다. */
async function open(browser, w, { server, store = {}, locale } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, acceptDownloads: true, locale: locale || (EN ? 'en-US' : 'ko-KR'), reducedMotion: 'reduce' });
  if (Object.keys(store).length) await ctx.addInitScript(s => { try { if (!sessionStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.setItem('__seeded', '1'); } } catch (e) {} }, store);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const errors = [], asked = [];
  let serve = server || (() => ({ status: 200, body: grant() }));
  await page.route(/\/assets\/v10\/visit-count\.js(\?|$)/, r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: '' }));
  await page.route('https://workspace.synk.im/**', async r => {
    const q = r.request(), u = new URL(q.url());
    const cors = { 'access-control-allow-origin': q.headers().origin || '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    if (u.pathname.startsWith('/api/store/reader/files/') && browser.browserType().name() === 'webkit') return r.fulfill({ status: 204 });
    if (u.pathname.startsWith('/api/store/reader/files/')) return r.fulfill({ status: 200, headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="SYNK_test.pdf"' }, body: '%PDF-1.4 test' });
    const what = u.pathname.replace('/api/store/reader/', ''), body = JSON.parse(q.postData() || '{}');
    asked.push({ what, body, url: q.url() });
    const a = serve(what, body);
    if (a === 'dead') return r.abort('connectionfailed');
    return r.fulfill({ status: a.status, headers: { ...cors, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(a.body) });
  });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|CORS|NetworkError|Cross-Origin|access control/i.test(m.text())) errors.push(m.text()); });
  return { ctx, page, errors, asked, setServer: f => { serve = f; } };
}
/** 받기 단추를 누르고 받은 파일을 돌려준다. 웹킷은 흉내 낸 답을 첨부로 다루지 못해(진짜 서버로는 받아진다, 12-19 실측) 그 주소로 나간 요청을 본다. */
async function takeFile(page, eng, sel) {
  if (eng !== 'webkit') return (await Promise.all([page.waitForEvent('download'), page.click(sel)]))[0];
  const [q] = await Promise.all([page.waitForRequest(/\/api\/store\/reader\/files\//), page.click(sel)]);
  await page.waitForTimeout(200);
  return { suggestedFilename: () => (q.isNavigationRequest() ? 'SYNK_test.pdf' : '') };
}
const fault = (status, code) => ({ status, body: { error: { code, message: code, retryable: false } } });
const waitOpen = page => page.waitForSelector('#book:not([hidden]) #latest-body > *');
const key = (page, k) => page.evaluate(x => localStorage.getItem(x), k);
const layout = page => page.evaluate(() => {
  const vw = document.documentElement.clientWidth, out = [];
  for (const el of document.querySelectorAll('#latest *,#week *,#gate *')) { if (!el.getClientRects().length || el.closest('.mn-sr')) continue; const r = el.getBoundingClientRect(); if (r.width && (r.right > vw + 1 || r.left < -1)) out.push(`${el.tagName}.${el.className} ${Math.round(r.right)}/${vw}`); }
  return out.slice(0, 6);
});
const shot = async (page, sel, name) => { const el = await page.$(sel); await el.scrollIntoViewIfNeeded(); await el.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
const gateOpen = async page => { await page.waitForSelector('#code'); await page.fill('#code', CODE.toLowerCase()); await page.click('#code-go'); };
const PKEY = KO.STORE.personal, RKEY = KO.STORE.reader;
const sharedStore = { [RKEY]: JSON.stringify({ h: KO.READER.hashes[0], at: '2026-12-01' }) };
const stored = g => ({ [PKEY]: P.grantJSON(P.cleanGrant(g), '2026-12-19') });

async function flow(browser, eng, w) {
  const tag = `${eng}-${w}`;
  { // 1) 첫 화면에서 개인 코드로 열고, 받고, 다시 연다
    const { ctx, page, errors, asked } = await open(browser, w, { server: what => ({ status: 200, body: what === 'open' ? grant() : { version: 1, url: 'https://workspace.synk.im/api/store/reader/files/pdf?token=x', fileName: 'SYNK_test.pdf', size: 13, releaseVersion: '1.4', expiresAt: iso(now + 600000) } }) });
    await page.goto(BASE); await gateOpen(page); await waitOpen(page);
    const end = endText(grant());
    ok(eng, w, '개인 코드로 열림 · 기간과 남은 날', (await page.textContent('.mn-period')) === M.fill(T.period, { end, n: 100 }), await page.textContent('.mn-period'));
    ok(eng, w, '받을 판과 두 단추', (await page.textContent('.mn-edition h3')).includes('1.4') && (await page.$$('.mn-get')).length === 2);
    ok(eng, w, '판이 다른 작업 폴더에는 같은 파일 안내가 없음', !(await page.isVisible('#kit-same')));
    ok(eng, w, '바뀐 점 두 판', (await page.$$('.mn-changes ol > li')).length === 2);
    ok(eng, w, '코드는 본문으로만, 주소에 없음', asked[0].what === 'open' && !/TLST/.test(asked[0].url) && /SYNK.?TLST/.test(asked[0].body.code));
    const saved = await key(page, PKEY);
    ok(eng, w, '브라우저에 코드 원문을 남기지 않음', !!saved && !/TLST/.test(saved) && !(await key(page, RKEY)));
    ok(eng, w, '넘침 없음(개인 코드)', (await layout(page)).length === 0, JSON.stringify(await layout(page)));
    await shot(page, '#latest', `${tag}-개인코드`);
    const dl = await takeFile(page, eng, '.mn-get[data-kind=pdf]');
    ok(eng, w, 'PDF가 첨부로 내려오고 쪽은 그대로', dl.suggestedFilename() === 'SYNK_test.pdf' && page.url().startsWith(BASE) && (await page.textContent('.mn-getmsg')) === T.started);
    ok(eng, w, '받을 때는 열람 표만 보냄', asked.at(-1).what === 'download' && asked.at(-1).body.kind === 'pdf' && !asked.at(-1).body.code && !!asked.at(-1).body.session);
    const n = asked.length;
    await page.reload(); await waitOpen(page); await page.waitForTimeout(400);
    ok(eng, w, '다시 열면 묻지 않고, 표로 다시 확인', !(await page.isVisible('#gate')) && asked.slice(n).some(a => a.what === 'open' && a.body.session && !a.body.code));
    // 이 브라우저에서 지우기: 두 번 눌러야 지운다
    await page.click('.mn-forget'); ok(eng, w, '지우기는 한 번 더 묻는다', (await page.textContent('.mn-forget')) === T.forgetConfirm && !!(await key(page, PKEY)));
    await Promise.all([page.waitForEvent('load'), page.click('.mn-forget')]);
    await page.waitForSelector('#code');
    ok(eng, w, '지우면 첫 화면과 안내 한 줄', await page.isVisible('#gate') && (await page.textContent('#code-err')) === T.forgotten && !(await key(page, PKEY)) && !(await key(page, RKEY)));
    ok(eng, w, '오류 없음(개인 코드)', !errors.length, errors.join(' | '));
    await ctx.close();
  }
  { // 1-1) 쪽의 스타터 킷과 받을 작업 폴더가 같은 파일이면 한 곳에서만 받으면 된다고 알린다. 다른 말의 코드면 알리지 않는다
    const same = { current: { version: '1.4', releasedOn: '2026-12-18', files: { pdf: { size: 2401000 }, kit: { size: ZIPBYTES } } } };
    for (const [이름, g, 보임] of [['같은 파일', grant(same), true], ['다른 말의 판', grant({ ...same, lang: OTHER }), false]]) {
      const { ctx, page } = await open(browser, w, { store: stored(g), server: () => ({ status: 200, body: g }) });
      await page.goto(BASE); await waitOpen(page);
      ok(eng, w, `작업 폴더 안내: ${이름}`, ZIPBYTES > 0 && (await page.isVisible('#kit-same')) === 보임);
      if (보임) await shot(page, '#kit', `${tag}-스타터킷`);
      await ctx.close();
    }
  }
  { // 2) 책 코드로 연 독자가 개인 코드로 바꾸기
    const { ctx, page, errors, asked, setServer } = await open(browser, w, { store: sharedStore, server: () => fault(404, 'READER_CODE_INVALID') });
    await page.goto(BASE); await waitOpen(page);
    ok(eng, w, '책 코드 독자에게는 같은 파일 안내가 없음', !(await page.isVisible('#kit-same')));
    ok(eng, w, '책 코드 독자: 개인 코드 칸과 안내', await page.isVisible('#personal') && (await page.textContent('#latest-body')).includes(T.personalHelp) && !asked.length);
    ok(eng, w, '넘침 없음(책 코드)', (await layout(page)).length === 0, JSON.stringify(await layout(page)));
    await shot(page, '#latest', `${tag}-책코드`);
    const put = async v => { await page.fill('#personal', v); await page.click('.mn-latest form button'); await page.waitForFunction(() => document.querySelector('#personal-err').textContent.length > 0); return page.textContent('#personal-err'); };
    if (SHARED) { ok(eng, w, '책 코드를 다시 넣으면 알려 주고 서버로 안 보냄', (await put(SHARED)) === T.personalSameAsBook && !asked.length); }
    ok(eng, w, '공용 코드 꼴의 틀린 코드는 서버로 안 보냄', (await put('ABCD-EFGH-JKMN')) === T.codeWrong && !asked.length);
    ok(eng, w, '없는 개인 코드', (await put(CODE)) === T.codeWrong && asked.length === 1);
    setServer(() => fault(429, 'RATE_LIMITED')); ok(eng, w, '너무 여러 번', (await put(CODE)) === T.codeTooMany);
    setServer(() => 'dead'); ok(eng, w, '서버에 닿지 못함', (await put(CODE)) === T.codeServer);
    await shot(page, '#latest', `${tag}-책코드-오류`);
    setServer(() => ({ status: 200, body: grant() }));
    await page.fill('#personal', CODE); await page.click('.mn-latest form button'); await page.waitForSelector('.mn-period');
    ok(eng, w, '그 자리에서 개인 코드로 바뀜', (await page.$$('.mn-get')).length === 2 && !!(await key(page, PKEY)));
    ok(eng, w, '오류 없음(책 코드)', !errors.length, errors.join(' | '));
    await ctx.close();
  }
  { // 3) 링크: 이미 책 코드로 열린 브라우저에서도 개인 코드로 연다
    const { ctx, page } = await open(browser, w, { store: sharedStore });
    await page.goto(`${BASE}?from=qa#k=${CODE}`); await page.waitForSelector('.mn-period');
    ok(eng, w, '링크로 열고 주소에서 코드를 지움', !page.url().includes('k=') && !/TLST/.test(page.url()));
    await page.evaluate(c => { location.hash = '#k=' + c; }, CODE); await page.waitForFunction(() => !location.hash.includes('k=') && document.querySelector('.mn-period'));
    ok(eng, w, '열린 탭에 붙여 넣은 링크도 다시 연다', !/TLST/.test(page.url()));
    await ctx.close();
  }
  { // 4) 링크가 안 열려도 전에 연 기록으로 연다
    const { ctx, page } = await open(browser, w, { store: sharedStore, server: () => 'dead' });
    await page.goto(`${BASE}#k=${CODE}`); await waitOpen(page);
    ok(eng, w, '링크 확인 실패: 책 코드 상태로 열고 까닭을 보임', (await page.textContent('.mn-opennote')) === T.codeServer && await page.isVisible('#personal'));
    await ctx.close();
  }
  { // 5) 기간이 끝난 독자
    const old = grant({ updatesUntil: WEEKS.length > 1 ? `${WEEKS[1].published}T03:00:00.000Z` : iso(now - 30 * DAY), startedAt: iso(now - 200 * DAY), active: false, current: { version: '1.3', releasedOn: '2026-12-10', files: { pdf: { size: 2401000 }, kit: { size: 24500 } } }, releases: [{ version: '1.3', releasedOn: '2026-12-10', changes: ['시험용 첫 판.'] }] });
    const { ctx, page, errors, setServer } = await open(browser, w, { store: stored(old), server: () => ({ status: 200, body: old }) });
    await page.goto(BASE); await waitOpen(page);
    const end = endText(old), shown = P.weeksFor(WEEKS, old);
    ok(eng, w, '끝난 안내가 이번 주 위에', (await page.textContent('.mn-ended h3')) === M.fill(T.endedTitle, { end }) && (await page.textContent('.mn-ended')).includes(T.endedBody));
    ok(eng, w, '끝난 날까지의 주만 보임', shown.length < WEEKS.length && (await page.textContent('.mn-verdict-h')) === shown[0].verdict.headline && (await page.$$('#archive-list .mn-row')).length === shown.length - 1 && (await page.textContent('#archive-list')).includes(M.fill(T.endedWeeks, { end })));
    ok(eng, w, '끝나도 자기 기간의 판은 받는다', (await page.$$('.mn-get')).length === 2 && (await page.textContent('.mn-edition h3')).includes('1.3'));
    ok(eng, w, '넘침 없음(끝남)', (await layout(page)).length === 0, JSON.stringify(await layout(page)));
    ok(eng, w, '끝난 독자의 맨 위 주는 이번 주라고 부르지 않음', (await page.textContent('a[href="#week"]')) === T.endedWeekNav && (await page.textContent('#week-title')) === T.endedWeekNav && (await page.textContent('#week-body .mn-recipe .mn-lbl')) === T.endedRecipe && !(await page.textContent('#slides')).includes(T.recipe));
    await shot(page, '#week', `${tag}-끝남-이번주`); await shot(page, '#latest', `${tag}-끝남`);
    // 기간을 다시 산 독자: 지금 코드를 지우지 않고 새 코드로 바꾼다
    ok(eng, w, '끝난 독자의 구역 설명', (await page.textContent('#latest .mn-sub')) === T.endedSub && (await page.textContent('#latest-body')).includes(T.renewLead) && (await page.textContent('.mn-ended')).includes(T.endedRenew));
    const before = await key(page, PKEY);
    const put = async () => { await page.fill('#personal', CODE); await page.click('.mn-latest form button'); await page.waitForFunction(() => document.querySelector('#personal-err').textContent.length > 0); return page.textContent('#personal-err'); };
    ok(eng, w, '끝난 코드를 다시 넣으면 알려 주고 그대로', (await put()) === T.personalEnded && (await key(page, PKEY)) === before && (await page.$$('.mn-get')).length === 2);
    setServer(() => fault(404, 'READER_CODE_INVALID'));
    ok(eng, w, '틀린 새 코드를 넣어도 지금 코드는 남음', (await put()) === T.codeWrong && (await key(page, PKEY)) === before);
    await shot(page, '#latest', `${tag}-끝남-새코드오류`);
    setServer(() => ({ status: 200, body: grant() }));
    await page.fill('#personal', CODE); await page.click('.mn-latest form button'); await page.waitForFunction(() => !document.querySelector('.mn-ended') && !document.querySelector('#personal'));
    ok(eng, w, '새 코드가 맞으면 그 자리에서 업데이트가 이어짐', (await page.textContent('.mn-period')) === M.fill(T.period, { end: endText(grant()), n: 100 }) && (await page.textContent('#latest .mn-sub')) !== T.endedSub && (await page.textContent('.mn-verdict-h')) === WEEKS[0].verdict.headline);
    ok(eng, w, '오류 없음(끝남)', !errors.length, errors.join(' | '));
    await ctx.close();
  }
  { // 6) 거둔 코드
    const a = await open(browser, w, { store: stored(grant()), server: () => fault(410, 'READER_CODE_REVOKED') });
    await a.page.goto(BASE); await a.page.waitForFunction(t => document.querySelector('#code-err').textContent === t && !document.querySelector('#book:not([hidden])'), T.revoked);
    ok(eng, w, '거둔 코드: 저장값을 지우고 첫 화면', !(await key(a.page, PKEY)) && await a.page.isVisible('#gate'));
    await a.ctx.close();
    const b = await open(browser, w, { store: { ...stored(grant()), ...sharedStore }, server: () => fault(410, 'READER_CODE_REVOKED') });
    await b.page.goto(BASE); await b.page.waitForSelector('#personal');
    ok(eng, w, '거둔 코드라도 책 코드로 연 기록이 있으면 웹북은 열림', (await b.page.textContent('#personal-err')) === T.revoked && await b.page.isVisible('#week-body .mn-verdict-h'));
    await b.ctx.close();
  }
  { // 7) 서버가 죽었거나 다른 오류면 저장값을 지우지 않는다
    for (const [name, server] of [['닿지 못함', () => 'dead'], ['503', () => fault(503, 'UNAVAILABLE')], ['길 없는 404', () => fault(404, 'NOT_FOUND')]]) {
      const { ctx, page } = await open(browser, w, { store: stored(grant()), server });
      await page.goto(BASE); await page.waitForSelector('.mn-offline');
      ok(eng, w, `서버 오류(${name})에도 마지막 기간으로 열어 둠`, !!(await key(page, PKEY)) && (await page.$$('.mn-get')).length === 2);
      if (name === '닿지 못함') { await page.click('.mn-get[data-kind=kit]'); await page.waitForFunction(t => document.querySelector('.mn-getmsg').textContent === t, T.getFail); ok(eng, w, '못 받았을 때 한 줄', (await page.textContent('.mn-get[data-kind=kit] .mn-get-t')) === T.getKit); }
      await ctx.close();
    }
  }
  for (const 끝남 of [false, true]) { // 7-1) 저장된 열람 표가 더는 통하지 않을 때: 열어 둔 채 코드를 다시 묻는다
    const g = 끝남 ? grant({ updatesUntil: iso(now - 2 * DAY), active: false }) : grant(), 이름 = 끝남 ? '끝난 독자' : '기간 안';
    const { ctx, page, errors } = await open(browser, w, { store: stored(g), server: (what, body) => (body.session ? fault(401, 'READER_SESSION_INVALID') : { status: 200, body: g }) });
    await page.goto(BASE); await page.waitForSelector('.mn-renew.is-again #personal');
    ok(eng, w, `표가 안 통하면 코드 칸을 보이고 저장값은 둠(${이름})`, (await page.textContent('.mn-renew')).includes(T.personalAgain) && !!(await key(page, PKEY)) && (await page.$$('#personal')).length === 1 && !(await page.$('.mn-offline')));
    if (!끝남) await shot(page, '#latest', `${tag}-다시넣기`);
    await page.fill('#personal', CODE); await page.click('.mn-latest form button'); await page.waitForFunction(() => !document.querySelector('.is-again'));
    ok(eng, w, `메뉴 이름(${이름})`, ((await page.textContent('a[href="#week"]')) === T.endedWeekNav) === 끝남);
    ok(eng, w, `다시 넣으면 이어서 쓴다(${이름})`, (await page.$$('.mn-get')).length === 2 && !errors.length, errors.join(' | '));
    await ctx.close();
  }
  { // 8) 판을 아직 올리지 않았을 때, 마지막 날
    const g = grant({ current: null, releases: [], newest: null, updatesUntil: iso(Date.now() + 60000) });   // 엔진을 여럿 돌려도 지나지 않게 그 자리에서 잡는다
    const { ctx, page } = await open(browser, w, { store: stored(g), server: () => ({ status: 200, body: g }) });
    await page.goto(BASE); await waitOpen(page);
    ok(eng, w, '올린 판이 없을 때', (await page.textContent('#latest-body')).includes(T.notReady) && !(await page.$('.mn-get')));
    ok(eng, w, '마지막 날 글', [T.periodLast, M.fill(T.periodOne, { end: endText(g) })].includes(await page.textContent('.mn-period')), await page.textContent('.mn-period'));
    await ctx.close();
  }
  { // 9) 다른 언어 판의 코드
    const { ctx, page } = await open(browser, w, { server: () => ({ status: 200, body: grant({ lang: OTHER }) }) });
    await page.goto(BASE); await gateOpen(page);
    await page.waitForURL(u => u.pathname === (EN ? '/ai/manual/' : '/ai/manual/en/')); await waitOpen(page);
    ok(eng, w, '다른 언어 판 코드는 그 언어 쪽에서 바로 열림', (await page.evaluate(() => document.documentElement.lang)) === OTHER && await page.isVisible('.mn-period'));
    await ctx.close();
  }
}

화면시험({ 분: 12 }, async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = spawn(process.execPath, [path.join(HERE, 'serve.mjs'), '--port', String(PORT), '--root', ROOTDIR], { stdio: 'ignore' });
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { try { up = (await fetch(BASE)).ok; } catch (e) { await new Promise(r => setTimeout(r, 100)); } }
    if (!up) throw new Error(`미리 보기 서버가 뜨지 않았어요(${BASE})`);
    for (const eng of ENGINES) {
      const browser = await launch(eng);
      try { await Promise.all(WIDTHS.map(w => flow(browser, eng, w))); } finally { await 닫기(browser); }
    }
  } finally { server.kill(); }
  console.log(`개인 코드 확인(${EN ? '영어' : '한국어'}) ${results.length - failed}/${results.length} 통과${SHARED ? '' : ' (보관함 코드 없음: 책 코드 줄 건너뜀)'} · 캡처 ${SHOTS}`);
  process.exitCode = failed ? 1 : 0;
});
