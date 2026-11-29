'use strict';
// 노랑 로비(내 홈 · 입구 · SYNK ID) 화면 확인: 합성 서버와 격리된 브라우저만 쓴다. 실제 로그인 · 원격 호출 없음.
// 쓰기: node experiences/synk-account/qa/lobby-20261128/run.cjs [playwright 폴더] [출력 폴더]
// 1440 · 390에서 가로 넘침, 콘솔 오류, 움직임 줄이기를 재고 캡처를 남긴다.
const path = require('node:path'), fs = require('node:fs/promises');
const { chromium } = require(process.argv[2] || path.resolve(__dirname, '../../../../node_modules/playwright'));
const dir = path.resolve(__dirname, '../..'), out = path.resolve(process.argv[3] || path.join(__dirname, 'out'));
const origin = 'https://platform.example.invalid';
// SYNK_QA_LIVE=<공개본 폴더>;<후보 폴더> 이면 공개 트리 꼴(account/ · id/)로 띄우고 후보 파일을 앞에 얹어 본다(공개 전 확인).
const LIVE = (process.env.SYNK_QA_LIVE || '').split(';').filter(Boolean).map(item => path.resolve(item));
const A = LIVE.length ? '/account' : '', ID = LIVE.length ? '/id/index.html' : '/index.html';
// SYNK_QA_LANG=en이면 영어 판(?lang=en)을 본다. 캡처 이름 앞에 en_이 붙는다.
const LANG = process.env.SYNK_QA_LANG === 'en' ? 'en' : 'ko', Q = LANG === 'en' ? '?lang=en' : '', PRE = LANG === 'en' ? 'en_' : '';
const config = { version: 1, supabaseUrl: 'https://account.example.invalid', supabasePublishableKey: 'sb_publishable_synthetic', portalUrl: origin + ID, learningUrl: origin + '/learning/', clients: { platform: { clientId: 'synthetic-platform', redirectUri: origin + A + '/client.html?product=platform' } } };
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json' };
const report = { checks: [], errors: [] };
const check = (name, ok) => { report.checks.push({ name, ok: !!ok }); if (!ok) console.log('FAIL', name); };
async function open(browser, { signedIn = false, width = 1440, height = 900, reduce = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: reduce ? 'reduce' : 'no-preference', isMobile: width < 600, hasTouch: width < 600, locale: 'ko-KR' });
  await context.addInitScript(({ signedIn, origin }) => { if (location.origin !== origin) return; if (signedIn) sessionStorage.setItem('synk.oauth.session.platform', JSON.stringify({ access_token: 'synthetic-access' })); }, { signedIn, origin });
  await context.route('**/*', async route => {
    const request = new URL(route.request().url());
    if (request.origin === 'https://account.example.invalid') return route.fulfill({ json: { ok: true, account: { synk_user_id: 'synthetic-user', profile: { display_name: '합성 사용자' } } } });
    if (request.origin !== origin) return route.abort();
    if (/(^|\/)config\.json$/.test(request.pathname)) return route.fulfill({ json: config });
    if (LIVE.length) { for (const root of [LIVE[1], LIVE[0]]) { const file = path.resolve(root, '.' + decodeURIComponent(request.pathname)); if (file.startsWith(root + path.sep)) { try { return route.fulfill({ body: await fs.readFile(file), contentType: types[path.extname(file)] || 'application/octet-stream' }); } catch { /* 다음 폴더 */ } } } return route.fulfill({ status: 404, body: '' }); }
    const target = path.resolve(dir, '.' + decodeURIComponent(request.pathname));
    if (!target.startsWith(dir + path.sep)) return route.fulfill({ status: 404, body: '' });
    try { return route.fulfill({ body: await fs.readFile(target), contentType: types[path.extname(target)] || 'application/octet-stream' }); } catch { return route.fulfill({ status: 404, body: '' }); }
  });
  const page = await context.newPage();
  page.on('pageerror', error => report.errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource|net::ERR_FAILED/.test(message.text())) report.errors.push(message.text()); });
  return page;
}
const over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const shot = (page, name, full = false) => page.screenshot({ path: path.join(out, PRE + name + '.png'), fullPage: full });
(async () => {
  await fs.mkdir(out, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const width of [1440, 390]) {
      const height = width < 600 ? 844 : 900;
      // 내 홈(회원)
      let page = await open(browser, { signedIn: true, width, height });
      await page.goto(origin + A + '/platform.html' + Q + '#home'); await page.locator('.deck-card[data-front]').waitFor({ timeout: 15000 }); await page.waitForTimeout(1500);
      check(`내 홈 회원 ${width} 가로 넘침 0`, await over(page) <= 0);
      if (LANG === 'en') check(`영어 내 홈 ${width} 남은 한글 0(이름 빼고)`, (await page.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), left = []; for (let n; (n = w.nextNode());) { const t = n.nodeValue.trim(); if (/[가-힣]/.test(t) && n.parentElement?.getClientRects().length && !/합성 사용자|^합$/.test(t)) left.push(t); } return left; })).length === 0);
      check(`내 홈 회원 ${width} 맨 앞 장은 솔리오`, await page.locator('.deck-card[data-front]').getAttribute('data-shortcut') === 'solio');
      check(`내 홈 회원 ${width} 인사 낱말`, (await page.locator('[data-deck-current]').innerText()) === (LANG === 'en' ? 'Solio' : '솔리오'));
      await shot(page, `내홈_회원_${width}`);
      await page.locator('.deck-card[data-shortcut="path"] .deck-strip').click(); await page.waitForTimeout(900);
      check(`내 홈 ${width} PATH를 고르면 맨 앞`, await page.locator('.deck-card[data-front]').getAttribute('data-shortcut') === 'path');
      check(`내 홈 ${width} 낱말이 PATH로`, (await page.locator('[data-deck-current]').innerText()) === 'PATH');
      check(`내 홈 ${width} 여는 길은 PATH 앱`, (await page.locator('.deck-card[data-front] a[data-web="path"]').getAttribute('href')) === 'https://synk.im/path/app/');
      check(`내 홈 ${width} 뒤 장 안쪽은 못 누름`, await page.locator('.deck-card[data-shortcut="solio"] .deck-body').evaluate(node => node.inert));
      await shot(page, `내홈_회원_${width}_PATH고름`);
      await page.locator('.deck-card[data-shortcut="world"] .deck-strip').click(); await page.waitForTimeout(900);
      check(`내 홈 ${width} WORLD 장에 여는 링크`, await page.locator('.deck-card[data-front] a[data-web="world"]').isVisible());
      check(`내 홈 ${width} WORLD 고른 뒤 가로 넘침 0`, await over(page) <= 0);
      await shot(page, `내홈_회원_${width}_WORLD고름`);
      if (width >= 600) {
        await page.locator('.main-nav [data-route="discover"]').click(); await page.waitForTimeout(800);
        check('둘러보기에서는 노랑이 아님', !(await page.evaluate(() => document.body.classList.contains('is-home'))));
        check('둘러보기 가로 넘침 0', await over(page) <= 0);
        await shot(page, `둘러보기_${width}`);
      }
      await page.context().close();
      // 입구(손님): 첫 화면부터 노랑, 출입증이 내려온다 → 방법 고르기(젤리 홈) → 초대코드
      page = await open(browser, { width, height });
      await page.goto(origin + A + '/platform.html' + Q + '#home'); await page.waitForTimeout(3500);
      check(`입구 ${width} 첫 화면이 노랑`, await page.evaluate(() => getComputedStyle(document.querySelector('#portal-entry')).backgroundColor) === 'rgb(254, 208, 39)');
      check(`입구 ${width} 검정 구는 안 보임`, !(await page.locator('#portal-entry .circle-portal').isVisible()));
      await shot(page, `입구_첫화면_${width}`);
      await page.locator('#portal-entry .lobby-go').waitFor({ timeout: 10000 });
      check(`입구 ${width} 가로 넘침 0`, await over(page) <= 0);
      check(`입구 ${width} 젤리 홈에 Google이 골라짐`, await page.locator('#portal-entry [data-lobby-method="google"]').getAttribute('aria-selected') === 'true');
      check(`입구 ${width} 원래 Google 단추는 살아 있고 감춰짐`, await page.locator('#portal-entry [data-portal-action="google"]').evaluate(node => !node.hidden && !node.getClientRects().length));
      await page.locator('#portal-entry [data-lobby-method="email"]').click(); await page.waitForTimeout(700);
      check(`입구 ${width} 이메일을 고르면 단추 글이 바뀜`, /이메일로 계속|Continue with email/.test(await page.locator('#portal-entry .lobby-go').innerText()));
      await shot(page, `입구_이메일고름_${width}`);
      await page.locator('#portal-entry [data-lobby-method="google"]').click(); await page.waitForTimeout(700);
      await shot(page, `입구_묻기_${width}`);
      await page.locator('#portal-entry [data-lobby-method="code"]').click(); await page.waitForTimeout(900);
      check(`입구 ${width} 초대코드 칸이 열림`, await page.locator('#portal-invite-input').isVisible());
      await page.locator('#portal-invite-input').focus(); await page.waitForTimeout(400);
      check(`입구 초대코드 ${width} 가로 넘침 0`, await over(page) <= 0);
      await shot(page, `입구_초대코드_${width}`);
      await page.context().close();
      // 손님 내 홈(로그인 없이 둘러보기)
      page = await open(browser, { width, height });
      await page.goto(origin + A + '/platform.html' + Q + '#home'); await page.locator('#portal-entry .lobby-go').waitFor({ timeout: 15000 }); await page.waitForTimeout(1200);
      await page.locator('#portal-entry [data-portal-action="browse"]').click();
      await page.locator('#portal-entry [data-portal-purpose="home"]').waitFor({ timeout: 10000 }); await page.waitForTimeout(900);
      check(`입구 서비스 고르기 ${width} 가로 넘침 0`, await over(page) <= 0); await shot(page, `입구_서비스고르기_${width}`);
      await page.locator('#portal-entry [data-portal-purpose="home"]').click();
      await page.locator('.deck-card[data-front]').waitFor({ timeout: 15000 }); await page.waitForTimeout(1500);
      check(`내 홈 손님 ${width} 가로 넘침 0`, await over(page) <= 0);
      check(`내 홈 손님 ${width} 로그인 링크`, await page.locator('.hello .who a').isVisible());
      await shot(page, `내홈_손님_${width}`);
      await page.context().close();
      // SYNK ID · 제품 연결 화면
      page = await open(browser, { width, height });
      await page.goto(origin + ID + Q); await page.waitForTimeout(3500);
      check(`SYNK ID ${width} 가로 넘침 0`, await over(page) <= 0); await shot(page, `SYNKID_${width}`, true);
      // 플랫폼 문맥의 SYNK ID 양식(겉만): 문맥 표식을 붙여 로그인 · 가입 · 비밀번호 찾기를 본다
      for (const [name, query] of [['로그인', ''], ['가입', '?view=signup'], ['찾기', '?view=recover']]) {
        await page.goto(origin + ID + (query || '?') + (LANG === 'en' ? '&lang=en' : '')); await page.waitForTimeout(2500);
        await page.evaluate(() => { document.body.classList.add('sid-platform-context'); document.body.dataset.platformContext = 'auth'; }); await page.waitForTimeout(1100);
        check(`SYNK ID 플랫폼 문맥 ${name} ${width} 가로 넘침 0`, await over(page) <= 0); await shot(page, `SYNKID_플랫폼문맥_${name}_${width}`, true);
      }
      await page.goto(origin + A + '/client.html?product=platform' + (LANG === 'en' ? '&lang=en' : '')); await page.waitForTimeout(2500);
      check(`제품 연결 ${width} 가로 넘침 0`, await over(page) <= 0); await shot(page, `제품연결_${width}`, true);
      await page.context().close();
    }
    // 움직임 띠(1440): 들어올 때 출입증이 내려오고, 로그인해 들어갈 때 이름과 도장이 찍힌 뒤 줄이 올라간다. 낱장은 움직임/ 에 둔다(띠.py가 잇는다)
    {
      const seq = path.join(out, '움직임'); await fs.mkdir(seq, { recursive: true });
      const frames = async (page, name, times) => { const t0 = Date.now(); for (const t of times) { const left = t - (Date.now() - t0); if (left > 0) await page.waitForTimeout(left); await page.screenshot({ path: path.join(seq, `${PRE}${name}_${String(t).padStart(4, '0')}.png`) }); } };
      let page = await open(browser, {});
      await page.goto(origin + A + '/platform.html' + Q + '#home'); await page.locator('#portal-entry .lobby-go').waitFor({ timeout: 15000 }); await page.waitForTimeout(800);
      await page.evaluate(() => { const card = document.querySelector('#portal-entry .portal-card'); card.style.animation = 'none'; void card.offsetWidth; card.style.animation = ''; });
      await frames(page, '입구_1들어옴', [80, 260, 480, 900]);
      await page.evaluate(() => document.querySelector('#portal-entry [data-lobby-method="email"]').click());
      await frames(page, '입구_2고름', [70, 170, 300, 620]);
      await page.context().close();
      page = await open(browser, { signedIn: true });
      await page.goto(origin + A + '/platform.html' + Q + '#home'); await page.locator('.lobby-exit').waitFor({ state: 'attached', timeout: 20000 });
      check('들어갈 때 인사 장이 뜸', true);
      await frames(page, '입구_3들어감', [120, 500, 1100, 1450, 1700]);
      await page.waitForTimeout(600); check('인사 장은 끝나면 사라짐', await page.locator('.lobby-exit').count() === 0);
      await page.reload(); await page.locator('.deck-card[data-front]').waitFor({ timeout: 15000 }); await page.waitForTimeout(1200);
      check('같은 탭에서 다시 열면 인사 장을 되풀이하지 않음', await page.locator('.lobby-exit').count() === 0);
      await page.context().close();
      page = await open(browser, { reduce: true });
      await page.goto(origin + A + '/platform.html' + Q + '#home'); await page.locator('#portal-entry .lobby-go').waitFor({ timeout: 15000 }); await page.waitForTimeout(300);
      check('움직임 줄이기: 입구에 도는 움직임 0', await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length) === 0);
      await shot(page, '줄이기_입구_1440'); await page.context().close();
    }
    // 움직임 줄이기: 들어온 뒤 도는 움직임이 없어야 한다
    const page = await open(browser, { signedIn: true, reduce: true });
    await page.goto(origin + A + '/platform.html' + Q + '#home'); await page.locator('.deck-card[data-front]').waitFor({ timeout: 15000 }); await page.waitForTimeout(400);
    check('움직임 줄이기: 인사 장을 띄우지 않음', await page.locator('.lobby-exit').count() === 0);
    check('움직임 줄이기: 내 홈에 도는 움직임 0', await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length) === 0);
    await shot(page, '줄이기_내홈_1440'); await page.context().close();
  } finally { await browser.close(); }
  check('콘솔 · 쪽 오류 0', report.errors.length === 0);
  await fs.writeFile(path.join(out, PRE + 'report.json'), JSON.stringify(report, null, 1));
  const failed = report.checks.filter(item => !item.ok);
  console.log(`${report.checks.length - failed.length}/${report.checks.length} 통과` + (report.errors.length ? `\n오류:\n${[...new Set(report.errors)].slice(0, 8).join('\n')}` : ''));
  process.exit(failed.length ? 1 : 0);
})().catch(error => { console.error(error); process.exit(1); });
