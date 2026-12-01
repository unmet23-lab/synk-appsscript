// AI 매뉴얼 웹북 브라우저 확인 — 크롬 · 파이어폭스 · 웹킷 × 375 · 390 · 768 · 1440 (설계 「시험 계획」).
//   node experiences/synk-ai-manual/build.mjs --시험자료 && node experiences/synk-ai-manual/qa/확인.mjs [--dist] [--엔진 chromium] [--캡처 <폴더>]
// 서버는 스스로 띄운다(qa/serve.mjs와 같은 길, 4992). 구글 폼으로는 보내지 않는다 — 폼 주소를 가로채 받은 값만 견준다.
// 열람 코드: 저장소 밖 보관함의 평문 코드를 읽어 넣어 본다(없으면 그 흐름만 건너뛰고 저장 값에 해시를 넣어 연다). 코드는 출력하지 않는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const require = createRequire(import.meta.url);
const pw = require(path.join(REPO, 'node_modules/playwright'));
const C = require(path.join(HERE, '../src/copy.js'));
const M = require(path.join(HERE, '../src/manual.js'));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const DIST = process.argv.includes('--dist');
const ENGINES = (arg('--엔진', 'chromium,firefox,webkit')).split(',');
const SHOTS = arg('--캡처', path.join(HERE, 'shots'));
const PORT = 4992;
const BASE = `http://localhost:${PORT}/ai/manual/`;
const VAULT = path.join(os.homedir(), 'Documents/SYNK-보관함/AI매뉴얼/열람코드.txt');
const CODE = fs.existsSync(VAULT) ? (/코드: ([2-9A-Z-]{14})/.exec(fs.readFileSync(VAULT, 'utf8')) || [])[1] : null;
const FIX = JSON.parse(fs.readFileSync(path.join(HERE, '..', DIST ? 'src/data/patchnotes.json' : 'test-fixtures/patchnotes.json'), 'utf8'));

fs.mkdirSync(SHOTS, { recursive: true });
const server = spawn(process.execPath, [path.join(HERE, 'serve.mjs'), '--port', String(PORT), ...(DIST ? ['--dist'] : [])], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 700));

// 데스크톱 앱 안에서는 받은 파이어폭스가 spawn UNKNOWN으로 안 뜬다 — 앱 꾸러미의 실제 경로로 띄운다(현장 노트 시험_화면확인 「side-by-side 구성」 10-20)
async function launchFirefox() {
  try { return await pw.firefox.launch(); } catch (e) {
    const exe = path.join(process.env.LOCALAPPDATA || '', 'Packages', 'Claude_pzs8sxrjxfjjc', 'LocalCache', 'Local', 'ms-playwright', 'firefox-1555', 'firefox', 'firefox.exe');
    return pw.firefox.launch({ executablePath: exe });
  }
}
const results = [];
let failed = 0;
const ok = (eng, w, name, pass, note = '') => { results.push({ eng, w, name, pass, note }); if (!pass) { failed++; console.log(`  ✗ ${eng} ${w} ${name} ${note}`); } };
const unlockedState = { h: C.READER.hashes[0], at: '2026-11-30' };

async function newPage(browser, w, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 800 ? 844 : 900 }, acceptDownloads: true, reducedMotion: opts.reduce ? 'reduce' : 'no-preference', ...(opts.ctx || {}) });
  if (opts.unlocked) await ctx.addInitScript(s => { try { localStorage.setItem('synk.ai-manual.reader.v1', s); } catch (e) {} }, JSON.stringify(unlockedState));
  if (opts.noStorage) await ctx.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); });
  const page = await ctx.newPage();
  const errors = [];
  // 일부러 막은 요청(allowFail)이 남기는 「Failed to load resource」는 오류로 세지 않는다
  page.on('console', m => { if (m.type() === 'error' && !(opts.allowFail && /Failed to load resource/.test(m.text()))) errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('requestfailed', r => { if (!opts.allowFail || !opts.allowFail.test(r.url())) errors.push('요청 실패 ' + r.url()); });
  page.on('response', r => { if (r.status() >= 400 && !(opts.allowFail && opts.allowFail.test(r.url()))) errors.push(`${r.status()} ${r.url()}`); });
  return { ctx, page, errors };
}
const waitOpen = page => page.waitForSelector('#book:not([hidden]) #week-body .mn-verdict-h', { timeout: 8000 });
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
    for (const r of rg.getClientRects()) if (hit(r)) hand.push(n.textContent.trim().slice(0, 12));
  }
  for (const el of scr.querySelectorAll('input,button')) if (el.offsetParent && hit(el.getBoundingClientRect())) hand.push(el.tagName);
  return { over: scr.scrollHeight > scr.clientHeight + 1, hand };
});

for (const engName of ENGINES) {
  // 크롬은 이 PC에 깔린 크롬(channel: chrome)으로 띄운다 — Playwright가 기대하는 크로미엄 판이 깔려 있지 않을 수 있다(파이어폭스 · 웹킷은 맞는 판이 있다)
  const browser = engName === 'chromium' ? await pw.chromium.launch({ channel: 'chrome' }).catch(() => pw.chromium.launch()) : engName === 'firefox' ? await launchFirefox() : await pw[engName].launch();
  console.log(`[${engName}]`);
  for (const w of [375, 390, 768, 1440]) {
    // 1) 문턱 화면 · 넘침 · 캡처
    {
      const { ctx, page, errors } = await newPage(browser, w);
      await page.goto(BASE);
      await page.waitForSelector('#code');
      ok(engName, w, '문턱 보임', await page.isVisible('#gate') && !(await page.isVisible('#book')));
      ok(engName, w, '문턱 넘침 없음', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await page.evaluate(() => document.fonts && document.fonts.ready);
      { const f = await screenFit(page); ok(engName, w, '문턱 화면 글 맞음', !f.over && !f.hand.length, JSON.stringify(f)); }
      await page.screenshot({ path: path.join(SHOTS, `${engName}-${w}-문턱.png`), fullPage: true });
      // 틀린 꼴 · 틀린 코드
      await page.fill('#code', 'AB'); await page.click('#code-go');
      ok(engName, w, '짧은 코드 안내', (await page.textContent('#code-err')).includes('12자'));
      await page.fill('#code', 'ABCD-EFGH-JKMO'); await page.click('#code-go');
      ok(engName, w, '없는 글자 안내', (await page.textContent('#code-err')).includes('O'));
      await page.fill('#code', 'ABCD-EFGH-JKMN'); await page.click('#code-go');
      await page.waitForFunction(() => document.querySelector('#code-err').textContent.length > 0);
      ok(engName, w, '틀린 코드 안내', (await page.textContent('#code-err')).includes('맞지 않아요'));
      ok(engName, w, '틀린 코드면 안 열림', !(await page.isVisible('#book')));
      // 맞는 코드(소문자 · 띄어쓰기도 받는다)
      if (CODE) {
        await page.fill('#code', CODE.toLowerCase().replace(/-/g, ' '));
        await page.click('#code-go');
        await waitOpen(page);
        ok(engName, w, '맞는 코드로 열림', await page.isVisible('#week-body'));
        ok(engName, w, '기억함', await page.evaluate(k => !!localStorage.getItem(k), C.STORE.reader));
        await page.waitForSelector('#kit-body [role=tab]');   // 킷 파일을 받는 중에 새로 고치면 그 요청이 끊긴 것으로 잡힌다
        await page.reload(); await waitOpen(page);
        ok(engName, w, '다시 열면 묻지 않음', !(await page.isVisible('#gate')));
      }
      ok(engName, w, '콘솔 · 요청 오류 없음(문턱)', errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
    // 2) 열린 화면: 넘침 · 캡처 · 흐름
    {
      const { ctx, page, errors } = await newPage(browser, w, { unlocked: true, ctx: engName === 'chromium' ? { permissions: ['clipboard-read', 'clipboard-write'] } : {} });
      await page.goto(BASE); await waitOpen(page);
      await page.waitForSelector('#kit-body [role=tab]');
      await page.evaluate(() => document.fonts && document.fonts.ready);
      ok(engName, w, '열린 화면 넘침 없음', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      ok(engName, w, '이번 주 = 맨 앞 주', (await page.textContent('.mn-verdict-h')) === FIX.weeks[0].verdict.headline);
      ok(engName, w, '고침 줄', FIX.weeks[0].revised ? await page.isVisible('#week-body .mn-revised') : true);
      ok(engName, w, '지시문 꺾쇠가 글자로', (await page.textContent('#week-body .mn-prompt')) === FIX.weeks[0].recipe.prompt);
      // 강의장 화면: 한눈에 → 판결 → 헛돈 경보 → 레시피
      const W0 = FIX.weeks[0];
      const scrT = () => page.textContent('#slides .s-t');
      ok(engName, w, '화면 한눈에 = 주차 제목', (await scrT()) === M.weekTitle(W0.week), await scrT());
      const fits = [await screenFit(page)];
      for (const want of [W0.verdict.headline, W0.waste.name, W0.recipe.title]) { await page.click('#slide-ctl [data-go="1"]'); ok(engName, w, `화면 넘김 → ${want.slice(0, 8)}`, (await scrT()) === want); fits.push(await screenFit(page)); }
      ok(engName, w, '마지막 장에서 다음 꺼짐', await page.isDisabled('#slide-ctl [data-go="1"]'));
      ok(engName, w, '화면 글 맞음(네 장)', fits.every(f => !f.over && !f.hand.length), JSON.stringify(fits.filter(f => f.over || f.hand.length)));
      await page.click('#slide-ctl [data-go="-1"]'); await page.click('#slide-ctl [data-go="-1"]'); await page.click('#slide-ctl [data-go="-1"]');
      ok(engName, w, '처음으로 돌아옴', (await page.textContent('#slide-pos')) === C.T.slideAll);
      if (await page.isVisible('#slides [data-to="3"]')) { await page.click('#slides [data-to="3"]'); ok(engName, w, '화면 속 줄 누르면 그 장', (await scrT()) === W0.recipe.title); await page.click('#slide-ctl [data-go="-1"]'); await page.click('#slide-ctl [data-go="-1"]'); await page.click('#slide-ctl [data-go="-1"]'); }
      await page.screenshot({ path: path.join(SHOTS, `${engName}-${w}-열림.png`), fullPage: true });
      // 검색과 펼치기
      const past = FIX.weeks.length - 1;
      ok(engName, w, '지난 주 수', (await page.$$('#archive-list .mn-row')).length === past);
      await page.fill('#archive-q', '규칙 파일');
      ok(engName, w, '검색 거름', (await page.$$('#archive-list .mn-row')).length === 1 && (await page.$$('#archive-list .mn-row-h b')).length > 0);
      await page.fill('#archive-q', '없는낱말쿄쿄');
      ok(engName, w, '검색 없음 안내', (await page.textContent('#archive-list')).includes('맞는 주가 없어요'));
      await page.fill('#archive-q', '');
      await page.click('#archive-list .mn-row-btn');
      ok(engName, w, '펼치기', (await page.getAttribute('#archive-list .mn-row-btn', 'aria-expanded')) === 'true' && await page.isVisible('#archive-list .mn-detail'));
      ok(engName, w, '</script> 글 그대로', (await page.textContent('#archive-list .mn-detail .mn-prompt')).includes('</script>'));
      // 킷 탭
      const tabs = await page.$$('#kit-body [role=tab]');
      ok(engName, w, '킷 탭 여섯', tabs.length === 6);
      await tabs[1].click();
      const t1 = await page.evaluate(() => document.querySelector('#kit-body [role=tab][aria-selected=true]').textContent);
      ok(engName, w, '탭 누르면 바뀜', t1 === (await tabs[1].textContent()));
      await page.keyboard.press('ArrowRight');
      ok(engName, w, '방향키로 옮김', (await page.evaluate(() => document.activeElement.getAttribute('aria-selected'))) === 'true' && (await page.evaluate(() => document.activeElement.id)) === 'kt-2');
      // 복사
      const btn = page.locator('#week-body .mn-copy');
      await btn.click();
      await page.waitForFunction(() => ['done', 'fail'].includes(document.querySelector('#week-body .mn-copy').dataset.state));
      const state = await btn.getAttribute('data-state');
      if (engName === 'chromium') {
        const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
        // 윈도 클립보드는 읽을 때 줄끝을 CRLF로 돌려준다
        ok(engName, w, '복사됨', state === 'done' && clip !== null && clip.split("\r").join('') === FIX.weeks[0].recipe.prompt, `state=${state}`);
      } else ok(engName, w, '복사 단추가 결과를 알림', state === 'done' || state === 'fail', `state=${state}`);
      // 점검표
      const boxes = await page.$$('#check-body input[type=checkbox]');
      ok(engName, w, '점검표 넷', boxes.length === 4);
      await boxes[0].check(); await boxes[2].check();
      ok(engName, w, '남은 수', (await page.textContent('#check-body .mn-remain')).includes('2'));
      await page.reload(); await waitOpen(page);
      ok(engName, w, '점검표 기억', (await page.$$eval('#check-body input', xs => xs.map(x => x.checked))).join() === 'true,false,true,false');
      await page.click('#check-body .mn-textbtn');
      ok(engName, w, '다시 하기', (await page.$$eval('#check-body input:checked', xs => xs.length)) === 0);
      // 메일은 꺼져 있다
      ok(engName, w, '메일 칸 꺼짐', !(await page.$('#mail-body form')) && (await page.textContent('#mail-body')).includes('준비 중'));
      // ZIP 받기
      if (w === 1440) {
        const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#kit-zip')]);
        ok(engName, w, 'ZIP 이름', dl.suggestedFilename() === C.KIT.downloadName, dl.suggestedFilename());
      }
      ok(engName, w, '콘솔 · 요청 오류 없음(열림)', errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
  }
  // 3) 한 폭(390)에서만 보는 흐름
  const w = 390;
  if (CODE) {
    const { ctx, page, errors } = await newPage(browser, w);
    await page.goto(BASE + '#k=' + encodeURIComponent(CODE)); await waitOpen(page);
    ok(engName, w, '#k= 링크로 열림', true);
    ok(engName, w, '주소에서 코드 지움', !(await page.evaluate(() => location.hash.includes('k='))));
    ok(engName, w, '오류 없음(#k=)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  if (CODE) {
    const { ctx, page } = await newPage(browser, w, { noStorage: true });
    await page.goto(BASE); await page.fill('#code', CODE); await page.click('#code-go'); await waitOpen(page);
    ok(engName, w, '저장 막힘 안내', (await page.textContent('#week-body')).includes('기억하지 못해'));
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await newPage(browser, w, { unlocked: true, allowFail: /patchnotes\.json/ });
    await page.route(/data\/patchnotes\.json/, r => r.abort());
    await page.goto(BASE); await waitOpen(page);
    ok(engName, w, 'JSON 막힘 → 폴백', (await page.textContent('.mn-verdict-h')) === FIX.weeks[0].verdict.headline && (await page.textContent('#week-body')).includes('불러오지 못했어요'));
    ok(engName, w, '오류 없음(폴백)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  {
    const { ctx, page } = await newPage(browser, w, { unlocked: true });
    const old = { ...FIX, weeks: FIX.weeks.slice(1) };
    await page.route(/data\/patchnotes\.json/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(old) }));
    await page.goto(BASE); await waitOpen(page);
    ok(engName, w, '옛 JSON이면 폴백이 앞', (await page.textContent('.mn-verdict-h')) === FIX.weeks[0].verdict.headline && (await page.$$('#archive-list .mn-row')).length === FIX.weeks.length - 1);
    await ctx.close();
  }
  {
    // 메일 칸을 켠 판: 보낸 값을 가로채 견준다
    const { ctx, page, errors } = await newPage(browser, w, { unlocked: true });
    await page.route(/\/ai\/manual\/copy\.js/, async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace('const MAIL = { open: false };', 'const MAIL = { open: true };') }); });
    let sent = null;
    await page.route(/docs\.google\.com\/forms/, async r => { sent = r.request().postData(); await r.fulfill({ status: 200, body: '' }); });
    await page.goto(BASE + '?from=qa-test'); await waitOpen(page);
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
    const { ctx, page, errors } = await newPage(browser, w, { unlocked: true, reduce: true });
    await page.goto(BASE); await waitOpen(page); await page.waitForSelector('#kit-body [role=tab]');
    await (await page.$$('#kit-body [role=tab]'))[3].click();
    ok(engName, w, '움직임 줄이기 오류 없음', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  await browser.close();
}
server.kill();
const passed = results.filter(r => r.pass).length;
console.log(`\n확인 ${passed}/${results.length} 통과${CODE ? '' : ' (보관함 코드가 없어 코드 넣기 흐름은 건너뜀)'} · 캡처 ${path.relative(REPO, SHOTS)}`);
fs.writeFileSync(path.join(SHOTS, '결과.json'), JSON.stringify({ at: new Date().toISOString(), passed, total: results.length, results }, null, 1));
process.exit(failed ? 1 : 0);
