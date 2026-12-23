// 새 한국어 판을 사람처럼 끝까지 눌러 본다: node experiences/synk-ai-book/qa/ko-눌러보기.mjs [주소=http://127.0.0.1:8931/ai/book/] [--길 kmong|direct] [--출시 2027-02|now] [--구성표 <build.mjs에 준 구성.json>]
//   1440과 390(그리고 1024, 360)에서 넘침, 잘린 글, 콘솔 오류, 없는 파일을 보고, 책 속 넘기기, 주간 글, 복사, 목차의 미리보기, 작업 폴더, 구매 단추를 누른다.
import { createRequire } from 'node:module';
import fs from 'node:fs';

const at = ['C:/Users/q1212/Documents/SYNK-appsscript/package.json', import.meta.url].find((p) => { try { createRequire(p).resolve('playwright'); return true; } catch { return false; } });
if (!at) { console.error('playwright를 찾지 못했습니다'); process.exit(1); }
const { chromium } = createRequire(at)('playwright');
const args = process.argv.slice(2);
const URL0 = args.find((a) => a.startsWith('http')) || 'http://127.0.0.1:8931/ai/book/';
const ROUTE = args.includes('--길') ? args[args.indexOf('--길') + 1] : 'kmong';
const RELEASE = args.includes('--출시') ? args[args.indexOf('--출시') + 1] : 'now';
const { wordsFor, PLANS, SALE, planKind, UI } = await import('../src/ko/text.mjs');
const preview = args.includes('--구성표');
const plans = preview ? JSON.parse(fs.readFileSync(args[args.indexOf('--구성표') + 1], 'utf8')) : PLANS;
const YEAR = planKind(plans) === 'year';
const KMONG = 'https://kmong.com/gig/899460';
const weeks = JSON.parse(fs.readFileSync(new URL('../../synk-ai-manual/src/data/patchnotes.json', import.meta.url), 'utf8')).weeks.sort((a, b) => b.week.localeCompare(a.week)).slice(0, 4);
const LATEST = weeks[0];
if (YEAR) weeks.reverse();
const newest = weeks.indexOf(LATEST);
const results = [];
const ok = (w, name, cond, detail = '') => { results.push(Boolean(cond)); if (!cond) console.log(`✗ ${w} ${name} ${detail}`); };

const b = await chromium.launch({ channel: 'chrome' });
const stop = setTimeout(() => { console.error('85초를 넘겨 멈춥니다'); process.exit(2); }, 85000);

await Promise.all([[1440, 900], [1024, 768], [390, 844], [360, 740]].map(async ([w, h]) => {
  const phone = w < 500, narrow = w <= 900;
  const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await c.newPage();
  const err = [];
  const catalogs = [];
  let visits = 0;
  // 방문 기록 파일은 사이트 공용이라 이 빌드에 없다. 부르는지만 세고, 시험이 실제 방문을 보내지 않게 빈 모듈로 대신 준다
  await p.route(/\/assets\/v10\/visit-count\.js(\?|$)/, (r) => { visits++; return r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: '' }); });
  p.on('request', (r) => { if (new URL(r.url()).pathname === '/api/store/books') catalogs.push(r.url()); });
  p.on('console', (m) => m.type() === 'error' && err.push(m.text()));
  p.on('pageerror', (e) => err.push(String(e)));
  p.on('response', (r) => r.status() >= 400 && err.push(`${r.status()} ${r.url()}`));
  await p.goto(URL0, { waitUntil: 'load' });
  await p.evaluate(() => document.fonts.ready);
  const wide = async (name) => {
    const bad = await p.evaluate(() => {
      const W = document.documentElement.clientWidth, out = [];
      if (document.documentElement.scrollWidth > W) out.push(`가로 ${document.documentElement.scrollWidth}>${W}`);
      for (const el of document.querySelectorAll('body *')) {
        if (el.closest('.sheet,.hero-bg,.skip,script') || !el.getClientRects().length) continue;
        const r = el.getBoundingClientRect();
        if (r.right > W + 1 || r.left < -1) out.push(`${el.tagName}.${el.className}`);
        const s = getComputedStyle(el);
        if (!el.children.length && s.display !== 'inline' && el.textContent.trim() && (el.scrollWidth > el.clientWidth + 1 || (s.overflowY === 'hidden' && el.scrollHeight > el.clientHeight + 1))) out.push(`잘림 ${el.className || el.tagName}: ${el.textContent.slice(0, 24)}`);
      }
      return out.slice(0, 5);
    });
    ok(w, `넘침 없음(${name})`, !bad.length, bad.join(' | '));
  };
  await wide('처음');
  ok(w, '구성에 맞는 화면', (await p.locator('body').getAttribute('data-pack') === 'year') === YEAR);
  ok(w, '구성표 후보만 검색 제외', await p.locator('meta[name="robots"][content*="noindex"]').count() === Number(preview));
  ok(w, '방문 기록은 공개하는 판에서만 한 번', visits === Number(!preview), String(visits));
  ok(w, '가격과 구매', await p.locator('.top-buy[href="#buy"]').textContent() === '가격과 구매');
  if (YEAR) ok(w, '태블릿 사진', await p.locator('.hero-bg').evaluate((im, file) => im.currentSrc.includes(file) && im.naturalWidth > 0, narrow ? 'hero-year-tall.webp' : 'hero-year-wide.webp'));

  // 첫 화면: 사는 단추와 책 속 단추가 스크롤 없이 보인다
  const fold = await p.evaluate(() => ['.hero .btn', '.hero .more', '.hero h1'].map((s) => document.querySelector(s).getBoundingClientRect().bottom));
  ok(w, '첫 화면에 제목, 사는 단추, 책 속 단추', fold.every((y) => y <= h), JSON.stringify(fold));
  const small = await p.evaluate(() => [...document.querySelectorAll('main a,main button,header a,.bar a')].filter((e) => e.getClientRects().length).map((e) => [e.textContent.trim().slice(0, 14), Math.round(e.getBoundingClientRect().height)]).filter(([, y]) => y < 24));
  ok(w, '누르는 자리 24px 이상', !small.length, JSON.stringify(small.slice(0, 4)));

  // 책 속: 다섯 질문을 하나씩 누르면 그 쪽이 열리고 그림이 실제로 받아진다
  const tabs = p.locator('.peek-q button');
  ok(w, '질문 다섯', await tabs.count() === 5);
  for (let i = 0; i < 5; i++) {
    await tabs.nth(i).click();
    ok(w, `질문 ${i + 1} 열림`, await p.locator('.spread:not([hidden])').count() === 1 && await p.locator(`#sp${i}`).isVisible());
    if (!narrow) {
      await p.locator(`#sp${i} .pg-img`).first().scrollIntoViewIfNeeded();
      await p.waitForFunction((k) => [...document.querySelectorAll(`#sp${k} .pg-img`)].every((im) => im.complete && im.naturalWidth > 1000), i, { timeout: 8000 }).then(() => ok(w, '쪽 그림', true), () => ok(w, `질문 ${i + 1} 쪽 그림`, false));
    } else ok(w, `질문 ${i + 1} 글`, await p.locator(`#sp${i} .pg:visible .pg-txt`).isVisible());
    await wide(`책 속 ${i + 1}`);
  }
  await tabs.nth(0).click();
  const step = narrow ? p.locator('.peek-more [data-step="1"]') : p.locator('.peek-ctl [data-step="1"]');
  const seen = [];
  for (let i = 0; i < (narrow ? 10 : 5); i++) { seen.push(await p.locator('[data-now]').first().textContent()); await step.click(); }
  ok(w, '끝까지 넘기면 처음으로', new Set(seen).size === (narrow ? 10 : 5) && await p.locator('[data-now]').first().textContent() === seen[0], seen.join(' '));
  await tabs.nth(0).focus(); await p.keyboard.press('ArrowRight');
  ok(w, '오른쪽 키', await tabs.nth(1).getAttribute('aria-selected') === 'true' && await p.evaluate(() => document.activeElement.id) === 'pt1');
  await p.locator('[data-view-toggle]').click();
  ok(w, '글과 그림 바꾸기', narrow ? await p.locator('.pg-img:visible').count() === 1 : await p.locator('.pg-txt:visible').count() === 2);
  await wide('바꿔 보기');
  await p.locator('[data-view-toggle]').click();

  // 주간 글: 지난 글을 열고, 요청 문장을 복사한다
  const issues = p.locator('.issues button');
  const dates = await issues.locator('time').evaluateAll((els) => els.map((el) => el.dateTime));
  ok(w, '최근 네 편 이내 날짜순', JSON.stringify(dates) === JSON.stringify(weeks.map((x) => x.week)), dates.join(', '));
  ok(w, '처음에 최신 글 열림', await issues.nth(newest).getAttribute('aria-selected') === 'true' && await p.locator(`#wk${newest}`).isVisible());
  for (const [i, issue] of weeks.entries()) {
    if (i === newest) continue;
    await issues.nth(i).click();
    ok(w, issue.week, await p.locator('.issue:visible').count() === 1 && await p.locator('.issue:visible h3').textContent() === issue.verdict.headline);
    await wide(issue.week);
  }
  await issues.nth(newest).click();
  await p.locator(`#wk${newest} [data-copy]`).click();
  // 클립보드는 PC 전체가 함께 써서 다른 프로그램이 쥔 순간에는 비어 읽힌다. 1.5초까지 다시 읽는다
  const want = await p.locator(`#wk${newest} [data-prompt]`).evaluate((e) => e.textContent);
  let clip = '', on = null;
  for (let i = 0; i < 10 && !(clip === want && on !== null); i++) {
    if (i) await p.waitForTimeout(150);
    clip = (await p.evaluate(() => navigator.clipboard.readText()).catch(() => '')).replace(/\r\n/g, '\n');
    on = await p.locator(`#wk${newest} [data-copy]`).getAttribute('data-on');
  }
  ok(w, '요청 문장 복사', clip === want && on !== null, `글 ${clip.length}/${want.length}자, 단추 「${await p.locator(`#wk${newest} [data-copy]`).textContent()}」`);

  // 목차에서 미리보기로
  await p.locator('[data-goto="38"]').click();
  ok(w, '목차의 미리보기', await p.locator('#sp3').isVisible() && await p.locator('.pg[data-p="38"]').isVisible());

  // 작업 폴더 열한 개
  const files = p.locator('[data-kit] .kf>button');
  ok(w, '파일 열한 개', await files.count() === 11);
  for (let i = 0; i < 11; i++) {
    if (narrow && await files.nth(i).getAttribute('aria-expanded') === 'true') continue;
    await files.nth(i).click();
    const t = await p.locator(`#kp${i} .md`).innerText();
    ok(w, `파일 ${i + 1}`, await p.locator('.kp:not([hidden])').count() === 1 && t.length > 40, t.slice(0, 30));
  }
  await wide('작업 폴더');

  // 눈금 하나가 월요일 글 한 편이다: 폭이 좁아 잘리면 개수가 틀려진다
  const ticks = await p.evaluate(() => [...document.querySelectorAll('.weeks')].map((e) => [Number(e.style.getPropertyValue('--n')), Math.round((e.getBoundingClientRect().width - 2) / parseFloat(getComputedStyle(e).getPropertyValue('--u'))) + 1]));
  ok(w, '구성과 값이 표 그대로', JSON.stringify(await p.locator('.plan .price').allTextContents()) === JSON.stringify(plans.map((x) => (x.price ? `${x.price.toLocaleString('ko-KR')}${UI.won}` : UI.priceOpen))), JSON.stringify(await p.locator('.plan .price').allTextContents()));
  if (!YEAR) ok(w, '기간 눈금 수', ticks.length === 3 && ticks.every(([n, m]) => n === m), JSON.stringify(ticks));
  else {
    // 값 칸의 눈금은 쉰두 개가 저마다 다른 자리에 선다
    const lines = await p.evaluate(() => new Set([...document.querySelector('.duo .lines').children].map((i) => i.getBoundingClientRect().left.toFixed(1))).size);
    ok(w, '1년 눈금 쉰두 개', lines === 52, String(lines));
    const rows = await p.evaluate(() => [...document.querySelectorAll('.duo .plan')].map((el) => [...el.children].map((c) => c.getBoundingClientRect().top)));
    ok(w, '값 칸은 이름, 값, 한 주 값, 눈금, 글, 단추 순서', rows.every((r) => r.every((y, i) => !i || y >= r[i - 1])), JSON.stringify(rows));
    const fee = await p.locator('.duo + .terms > div:first-child').evaluate((el) => ({
      gap: el.querySelector('dd').getBoundingClientRect().top - document.querySelector('.duo').getBoundingClientRect().bottom,
      text: el.querySelector('dd').textContent,
    }));
    ok(w, '가격표 바로 아래 크몽 수수료', fee.gap >= 0 && fee.gap <= 24 && fee.text.includes('4.5%'), JSON.stringify(fee));
    // 끝나는 날은 오늘부터 52주 뒤의 한국 날짜다
    const end = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' }).format(Date.now() + 364 * 864e5);
    ok(w, '오늘 사면 끝나는 날', (await p.locator('[data-today]').textContent()).replace(/\u00a0/g, ' ').includes(end), end);
    ok(w, '처음 온 사람이 모를 파일 이름이 글에 없음', !/\w_\w+\.md/.test(await p.locator('#weekly').textContent()));
    const order = await p.evaluate(() => ['weekly', 'peek', 'toc', 'fit', 'buy'].map((i) => document.getElementById(i).getBoundingClientRect().top));
    ok(w, '주간 글이 책 속보다 먼저', order.every((y, i) => !i || y > order[i - 1]));
  }

  // 바깥에서 자리 주소로 바로 열어도 그 구역의 처음이 보인다(움직임을 끄지 않은 보통 사람의 화면으로)
  const c2 = await b.newContext({ viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone });
  for (const id of ['weekly', 'buy']) {
    const q = await c2.newPage();
    await q.goto(`${URL0}#${id}`, { waitUntil: 'load' });
    await q.evaluate(() => document.fonts.ready);
    await q.waitForTimeout(250);
    const y = await q.evaluate((i) => Math.round(document.getElementById(i).getBoundingClientRect().top), id);
    ok(w, `주소 #${id}로 바로 열기`, y >= 40 && y <= 100, `${y}px`);
    await q.close();
  }
  await c2.close();

  // 출시 값에 따라 바뀌는 줄이 모두 그 상태의 글이고 다른 상태의 글은 남지 않는다
  const said = await p.evaluate(() => ({ release: document.body.dataset.release, note: document.querySelector('.hero-note').textContent, spec: document.querySelector('.spec div:last-child dd').textContent, weekly: document.querySelector('#weekly .lead').textContent, faq: [...document.querySelectorAll('#faq dd')].map((e) => e.textContent.replace(/\u00a0/g, ' ')), fine: [...document.querySelectorAll('.fine li, .terms dd')].map((e) => e.textContent) }));
  const W = wordsFor(RELEASE, plans), O = wordsFor(RELEASE === 'now' ? '2027-02' : 'now', plans);
  ok(w, '출시 상태', said.release === RELEASE && said.spec === (YEAR ? W.spec[2][1] : W.spec_update) && said.weekly === W.weekly_lead && W.hero_note !== O.hero_note, JSON.stringify(said).slice(0, 200));
  if (ROUTE === 'kmong') ok(w, '출시 상태의 안내와 답', said.note === W.hero_note && [...W.faq, ...(W.faq_update ? [W.faq_update] : [])].every((x) => said.faq.includes(`${x.s} ${x.a}`)) && said.faq.length === W.faq.length + (W.faq_update ? 1 : 0) && W.faq[4].s !== O.faq[4].s, said.note);
  ok(w, '값 아래 안내', said.fine.includes(wordsFor('2027-02').buy_note) === (RELEASE === '2027-02') && said.fine.includes(W.buy_period), said.fine.join(' / '));
  // 산 사람이 2027년 2월까지 기다려야 한다고 읽히는 말이 남지 않는다
  const all = await p.evaluate(() => document.querySelector('main').textContent);
  ok(w, '기다리라는 말 없음', !/2월부터|2월 [가-힣 ]*(열리|열립|올라오|올라옵)|그때부터/.test(all));
  // 지난 글을 읽고 최신 글을 다시 선택한 상태다
  ok(w, '최신 주간 글', await issues.nth(newest).locator('time').getAttribute('datetime') === LATEST.week && await issues.nth(newest).getAttribute('aria-selected') === 'true' && (await p.locator(`#wk${newest} h3`).textContent()) === LATEST.verdict.headline, await issues.nth(newest).textContent());

  // 사는 단추
  const hrefs = await p.evaluate(() => ['.hero .btn', '.bar .btn', '.plan .btn'].flatMap((s) => [...document.querySelectorAll(s)].map((e) => [s, e.getAttribute('href'), e.target, e.rel])));
  if (ROUTE === 'kmong') {
    if (YEAR) ok(w, '홈페이지 상품 목록 요청 없음', !catalogs.length, catalogs.join(', '));
    ok(w, '사는 단추는 모두 크몽', hrefs.length === plans.length + 2 && hrefs.every(([, u, t, r]) => u === KMONG && t === '_blank' && /noopener/.test(r)), JSON.stringify(hrefs));
    ok(w, '결제 시트는 닫혀 있다', await p.evaluate(() => document.querySelector('#checkout').inert));
  } else {
    ok(w, '홈페이지 결제가 첫 단추', hrefs.filter(([, u]) => u === '#checkout').length === 4 && hrefs.filter(([, u]) => u === KMONG).length === 1, JSON.stringify(hrefs));
    await p.locator('.plan .btn').nth(1).click();
    ok(w, '24주를 고르면 시트가 24주로 열린다', await p.evaluate(() => document.documentElement.dataset.sheet === '1' && document.querySelector('#checkout [data-qa=opt][aria-pressed=true]').dataset.v === 'ai-manual-24w'));
    await p.keyboard.press('Escape');
    ok(w, 'Esc로 닫힌다', await p.evaluate(() => document.documentElement.dataset.sheet === '0'));
  }
  // 아래 띠: 첫 화면에는 없고, 가운데에서 보이고, 구성표에서 사라진다(좁은 화면)
  if (narrow) {
    const bar = async (s) => { await p.evaluate((q) => { q ? document.querySelector(q).scrollIntoView({ behavior: 'instant' }) : scrollTo(0, 0); dispatchEvent(new Event('scroll')); }, s); await p.waitForTimeout(80); return p.locator('[data-bar]').isVisible(); };
    ok(w, '아래 띠', !(await bar(null)) && await bar('#weekly') && !(await bar('#buy')));
  }
  // 질문에 답하기 시작하는 때까지만 보이는 안내: 그 1분 앞에는 있고, 그때부터는 걷힌다. 앞뒤 모두 칸이 넘치지 않는다
  const starts = YEAR && RELEASE === 'now' && plans.some((x) => x.share);
  for (const [ms, n] of [[-60000, Number(starts)], [0, 0]]) {
    await p.clock.setFixedTime(Date.parse(SALE.answersFrom) + ms);
    await p.reload({ waitUntil: 'load' });
    const line = p.locator('.terms [data-until]');
    ok(w, `답변 시작 안내(${ms ? '앞' : '뒤'})`, await line.count() === n && (!n || await line.isVisible()));
    await wide(`답변 시작 ${ms ? '앞' : '뒤'}`);
  }
  ok(w, '콘솔 오류 없음', !err.length, err.slice(0, 3).join(' | '));
  await c.close();
}));
clearTimeout(stop);
await b.close();
const bad = results.filter((x) => !x).length;
console.log(`${results.length - bad}/${results.length} 통과 (${URL0}, 먼저 사는 곳 ${ROUTE})`);
process.exit(bad ? 1 : 0);
