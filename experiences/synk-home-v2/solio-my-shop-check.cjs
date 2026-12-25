// 솔리오 「내 상품으로 바꿔 보기」와 「맡기기」(public/shift/solio/my-shop.*, ask.mjs)를 실제 파일로 열어 눌러 본다.
// 쓰기: node experiences/synk-home-v2/solio-my-shop-check.cjs <지은 솔리오 html> <그림을 둘 폴더> [걸음,크기,집계]
//   html은 docs/디자인/첫손님길_20261222/시안/build.mjs로 짓는다. 공개된 뒤에는 public/shift/solio/index.html을 그대로 준다.
//   브라우저는 SYNK_PLAYWRIGHT_CHROMIUM의 경로나 설치된 Chrome을 쓴다. 집계는 SYNK_VISIT_ASSET(공개 visit-count.js 사본)이 있어야 돈다.
// 모든 요청은 브라우저 안에서 끝난다. 문의 폼으로 가는 것도 가로채 읽기만 하고 보내지 않는다.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const { solioQuote } = require('../../desktop/src/solio-launch.cjs');

const [, , PAGE, OUT, ONLY = '걸음,크기,집계'] = process.argv;
if (!PAGE || !OUT) { console.error('쓰기: node solio-my-shop-check.cjs <지은 솔리오 html> <그림을 둘 폴더> [걸음,크기,집계]'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const SITE = path.join(__dirname, 'public'), DRAFT = path.join(__dirname, '../../docs/디자인/synk.im_세페이지_20261222/시안'), VISIT = process.env.SYNK_VISIT_ASSET;
const ORIGIN = 'https://synk.im', HOME = '/shift/solio/', RECORD = 'entry.1246660192', BODY = 'entry.1372278933';
const BEFORE = '2027-01-03T23:50:00+09:00', AFTER = '2027-01-05T10:00:00+09:00'; // 상담 신청은 2027-01-04 0시부터 받는다
const TYPE = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.mp4': 'video/mp4' };
const good = [], bad = [];
const ok = (name, yes, seen) => { (yes ? good : bad).push(name); if (!yes) console.log('깨짐', name, typeof seen === 'string' ? seen : JSON.stringify(seen)); };
const file = (p) => {
  const own = p.startsWith(HOME) && p.slice(HOME.length); // 공개 폴더에 없으면 세 페이지 시안의 파일을 쓴다
  return [path.join(SITE, p), own && path.join(DRAFT, own)].find((f) => f && fs.existsSync(f) && !fs.statSync(f).isDirectory());
};

let browser;
const open = async (width, height, { url = HOME, fail = false, clip = true, touch = width < 600, count = false, plain = false, mac = false, at = AFTER } = {}) => {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce', serviceWorkers: 'block', ...(count ? { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36' } : {}) });
  await ctx.addInitScript(([works, counted, apple]) => {
    if (apple) { Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }); Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 0 }); }
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => (works ? Promise.resolve() : Promise.reject(new Error('막힘'))) } });
    if (counted) Object.defineProperty(navigator, 'webdriver', { get: () => false });
  }, [clip, count, mac]);
  await ctx.addInitScript((gap) => { const D = Date; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + gap); } static now() { return D.now() + gap; } }; }, Date.parse(at) - Date.now());
  const p = await ctx.newPage(); Object.assign(p, { errs: [], sent: [], acts: [], fail });
  p.on('pageerror', (e) => p.errs.push(String(e).slice(0, 200)));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) p.errs.push(m.text().slice(0, 200)); });
  await ctx.route('**/*', async (route) => {
    const q = route.request(), u = new URL(q.url()), at = decodeURIComponent(u.pathname);
    if (q.method() === 'POST') {
      const body = Object.fromEntries(new URLSearchParams(q.postData() || ''));
      if (body[RECORD]) { const d = JSON.parse(body[RECORD]); if (d.판 === 'action-v1') p.acts.push(d); return route.fulfill({ status: 204 }); }
      p.sent.push({ url: q.url(), body });
      if (p.fail) return route.abort();
      await new Promise((r) => setTimeout(r, 350));
      return route.fulfill({ status: 200, body: 'ok' });
    }
    if (u.origin !== ORIGIN) return route.fulfill({ status: 204 });
    if (at === HOME) return route.fulfill({ path: PAGE, contentType: 'text/html; charset=utf-8' });
    if (at === '/assets/v10/visit-count.js') return count ? route.fulfill({ path: VISIT, contentType: TYPE['.js'] }) : route.fulfill({ contentType: TYPE['.js'], body: '' });
    if (/concierge|social-conversion|client\.js/.test(at) || (!count && /daily\.js/.test(at))) return route.fulfill({ contentType: TYPE['.js'], body: '' });
    if (plain && /my-shop\.mjs/.test(at)) return route.fulfill({ contentType: TYPE['.js'], body: '' });
    const f = file(at);
    return f ? route.fulfill({ path: f, contentType: TYPE[path.extname(f)] || 'application/octet-stream' }) : route.fulfill({ status: 404 });
  });
  await p.goto(ORIGIN + url, { waitUntil: 'load' }); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
  p.end = async (name) => { ok(`${name}: 화면 오류 없음`, !p.errs.length, p.errs); await ctx.close(); };
  return p;
};
const app = (p) => p.getAttribute('[data-app]', 'href');
const read = async (p) => solioQuote(['app', await app(p)]);
const asks = (p) => p.evaluate(() => !document.querySelector('.q-with').hidden); // 상담에 견적을 함께 보낼지 묻는 줄
const fill = (p, name, v) => p.fill(`.q-vals [name=${name}]`, v);
const care = async (p) => { await p.locator('#solio-consult').scrollIntoViewIfNeeded(); await p.waitForTimeout(1700); }; // 연 지 2초 안의 누름은 받지 않는다
const done = (p) => p.waitForSelector('.q-got:not([hidden])');

const walks = [async () => {
  const p = await open(1440, 900);
  ok('만지기 전에는 앱만 연다', (await app(p)) === 'synk-solio:open', await app(p));
  await p.click('.q-step button[data-d="1"]');
  ok('예시의 수량만 바꾸면 앱만 열고 상담에도 싣지 않는다', (await app(p)) === 'synk-solio:open' && !(await asks(p)), await app(p));
  await p.click('.q-kinds [data-kind=flower]'); let q = await read(p);
  ok('업종만 고르면 업종만 싣는다', q?.industry === 'flower' && q.product === '' && q.price === 0 && !(await asks(p)), q);
  await fill(p, 'product', '  수국\u200b 꽃다발 👩‍🍳 '); await fill(p, 'price', '38000'); await fill(p, 'option', '리본 포장'); await fill(p, 'extra', '2500'); q = await read(p);
  ok('손님 상품은 견적 한 건으로 싣고 앱이 읽는다', q?.product === '수국 꽃다발 👩🍳' && q.price === 38000 && q.option === '리본 포장' && q.extra === 2500 && (await asks(p)), q);
  await p.click('.q-kinds [data-kind=cup]'); ok('고치지 않은 업종으로 옮기면 상담에서 견적이 빠진다', !(await asks(p)));
  await p.click('.q-kinds [data-kind=flower]'); ok('돌아오면 넣던 값이 그대로다', (await asks(p)) && (await p.inputValue('.q-vals [name=price]')) === '38,000');
  await fill(p, 'product', '가'.repeat(60)); await fill(p, 'option', '나'.repeat(60)); const h = await app(p);
  ok('가장 긴 글도 앱의 한도 안에서 읽힌다', !!(await read(p)) && h.length <= 2048, h.length);
  await fill(p, 'option', ''); q = await read(p); ok('옵션을 지우면 추가금 없이 싣는다', q?.option === '' && q.extra === 0, q);
  await p.end('견적');
}, async () => {
  // 상담을 받기 전: 폼 대신 시작일이 보이고, 체험과 앱으로 이어진다
  const p = await open(1440, 900, { at: BEFORE });
  await p.click('#my-shop a[href="#solio-consult"] >> visible=true'); await p.waitForTimeout(400);
  const seen = await p.evaluate(() => { const s = document.getElementById('solio-consult'); return { top: Math.round(s.getBoundingClientRect().top), form: !!document.querySelector('.q-ask-in').getClientRects().length, text: document.querySelector('.q-soon').innerText.replace(/\s+/g, ' ') }; });
  ok('1월 4일 전에는 상담 칸이 시작일을 보인다', Math.abs(seen.top) < 3 && !seen.form && seen.text.includes('상담 신청은 2027년 1월 4일 월요일부터 받습니다.'), seen);
  await p.click('.q-soon a[href="#solio-trial"]'); await p.waitForTimeout(400);
  const to = await p.evaluate(() => Math.round(document.getElementById('solio-trial').getBoundingClientRect().top)); ok('무료 웹 체험으로 바로 간다', Math.abs(to) < 90, to);
  await p.click('#trial-reply'); await p.click('#trial-finish'); await p.waitForTimeout(200);
  const end = await p.evaluate(() => document.getElementById('trial-complete').innerText.replace(/\s+/g, ' '));
  ok('체험을 마친 안내도 시작일을 말하고 숨은 상담 칸을 말하지 않는다', end.includes('상담 신청은 2027년 1월 4일 월요일부터') && !/상담 칸|고른 업무|선택/.test(end), end);
  await p.click('#trial-complete a >> visible=true'); await p.waitForTimeout(400);
  const get = await p.evaluate(() => Math.round(document.getElementById('platform').getBoundingClientRect().top)); ok('체험을 마치면 PC 앱 받는 곳으로 간다', Math.abs(get) < 90, get);
  await p.click('#other-work > summary'); ok('메일 상담의 시작일도 보인다', await p.isVisible('#other-work [data-until]'));
  await p.end('상담을 받기 전');
  const q2 = await open(1440, 900, { at: '2027-01-04T00:00:00+09:00' });
  const now = await q2.evaluate(() => ({ form: !!document.querySelector('.q-ask-in').getClientRects().length, left: document.querySelectorAll('[data-until]').length, said: document.body.innerText.includes('1월 4일') }));
  ok('그날 0시부터는 폼이 열리고 안내가 걷힌다', now.form && !now.left && !now.said, now); await q2.end('상담을 받는 날');
}, async () => {
  const p = await open(1440, 900, { url: `${HOME}?from=book#solio-quote` });
  const top = await p.evaluate(() => Math.round(document.getElementById('my-shop').getBoundingClientRect().top));
  ok('책에서 온 손님은 첫 구역에 바로 닿는다', Math.abs(top) < 90, top);
  await care(p); const box = p.locator('#solio-consult'), fire = p.locator('.q-fire'), tall = () => box.evaluate((e) => e.offsetHeight), was = await tall();
  const told = () => p.textContent('.q-v.bad .q-fact').catch(() => '없음');
  await fire.click(); ok('이메일이 비면 그 칸에서 알린다', (await told()) === '이메일을 입력해야 합니다.' && (await p.evaluate(() => document.activeElement.id)) === 'ask-email', await told());
  await p.fill('#ask-email', 'owner@cake'); await fire.click(); ok('꼴이 틀리면 그 칸에서 알린다', (await told()) === '이메일 형식을 확인해야 합니다.', await told());
  await p.fill('#ask-email', 'owner@example.com'); await fire.click();
  ok('동의하지 않으면 보내지 않고 단추 위에서 알린다', !p.sent.length && (await p.textContent('[data-after]')) === '개인정보 이용에 동의해야 합니다.', await p.textContent('[data-after]'));
  ok('알림이 떠도 높이가 그대로다', (await tall()) === was, [was, await tall()]);
  await p.click('.q-yes label span'); await p.fill('#ask-memo', '카톡으로 오는 케이크 주문 정리');
  const click = fire.click(); await p.waitForTimeout(120); ok('보내는 동안 단추가 알린다', (await fire.textContent()) === '보내는 중', await fire.textContent());
  await fire.click({ force: true }); await click; await done(p); ok('두 번 눌러도 한 번만 보낸다', p.sent.length === 1, p.sent.length);
  const s = p.sent[0].body;
  ok('폼 주소와 칸이 맞다', p.sent[0].url.endsWith('/formResponse') && Object.keys(s).join() === `emailAddress,entry.1425474537,${BODY},entry.1000387687`, p.sent[0]);
  ok('본문이 맞다', s[BODY] === '[솔리오 맞춤 설정 상담]\n맡길 주문 업무: 카톡으로 오는 케이크 주문 정리\n들어온 곳: book · 화면 언어 한국어', s[BODY]);
  await p.screenshot({ path: `${OUT}/접수_1440.png` });
  await p.click('.q-again'); ok('다시 적을 때 동의를 새로 받는다', !(await p.isChecked('#ask-agree')) && (await p.inputValue('#ask-email')) === 'owner@example.com');
  await p.fill('#ask-email', 'boss@example.com'); await p.check('#ask-agree', { force: true }); await fire.click(); await done(p);
  ok('다시 보낸 표시가 있다', p.sent[1].body[BODY].endsWith('다시 신청: 앞서 owner@example.com로 보낸 신청을 고쳐 다시 보냄'), p.sent[1].body[BODY]);
  await p.end('상담');
}, async () => {
  const p = await open(1440, 900, { fail: true });
  await fill(p, 'product', '레몬 케이크 2호'); await fill(p, 'price', '52000'); await care(p);
  await p.fill('#ask-email', 'owner@example.com'); await p.check('#ask-agree', { force: true }); await p.click('.q-fire'); await p.waitForSelector('.q-after.bad');
  const mail = await p.evaluate(() => { const n = document.querySelector('[data-after]'), a = n.querySelector('a'); return { text: n.textContent, href: decodeURIComponent(a.href), thin: getComputedStyle(n).fontWeight, thick: getComputedStyle(a).fontWeight }; });
  ok('보내지 못하면 글이 남고 메일로 이어진다', /^보내지 못했고 내용은 그대로입니다\./.test(mail.text) && /레몬/.test(mail.href) && (await p.inputValue('#ask-email')) === 'owner@example.com', mail);
  ok('그 글에서 메일 주소만 굵다', mail.thin === '400' && mail.thick === '800', mail);
  await p.screenshot({ path: `${OUT}/실패_1440.png` });
  p.fail = false; await p.click('.q-fire'); await done(p);
  ok('다시 누르면 접수되고 견적이 실린다', p.sent[1].body[BODY].includes('\n함께 보낸 견적: 레몬 케이크 2호 1개, 토퍼 포함 53,000원\n'), p.sent[1].body[BODY]);
  await p.end('실패');
}, async () => {
  const p = await open(390, 844, { clip: false }); await fill(p, 'product', '초코 케이크'); await fill(p, 'price', '39000');
  ok('복사가 막히기 전에는 주소 칸이 없다', !(await p.isVisible('[data-url]')));
  await p.click('[data-send]'); const u = await p.inputValue('[data-url]'); ok('복사가 막히면 주소를 보인다', (await p.isVisible('[data-url]')) && u.includes(`${HOME}#q=`), u);
  await p.locator('[data-url]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${OUT}/복사막힘_390.png` });
  const pc = await open(1440, 900, { url: u.slice(ORIGIN.length) }), q = await read(pc);
  ok('그 주소를 PC에서 열면 값이 이어지고 앱으로 넘어간다', (await pc.inputValue('.q-vals [name=product]')) === '초코 케이크' && q?.product === '초코 케이크' && q.price === 39000, q);
  await fill(p, 'price', '40000'); ok('값을 바꾸면 옛 주소를 거둔다', !(await p.isVisible('[data-url]')));
  await p.end('휴대폰'); await pc.end('휴대폰에서 온 PC');
}, async () => {
  for (const [w, h] of [[844, 390], [1180, 820]]) {
    const p = await open(w, h, { touch: true });
    ok(`손에 든 기기는 넓어도 주소를 보내는 단추다(${w}×${h})`, !(await p.isVisible('[data-app]')) && (await p.isVisible('[data-send]'))); await p.end(`${w}×${h}`);
  }
  const p = await open(1180, 820); ok('같은 폭의 PC는 앱을 여는 단추다', (await p.isVisible('[data-app]')) && !(await p.isVisible('[data-send]'))); await p.end('좁은 PC');
}, async () => {
  const p = await open(1440, 900), memo = () => p.inputValue('#ask-memo');
  if (!(await p.evaluate(() => document.getElementById('trial-use')?.tagName === 'A'))) { console.log('건너뜀 체험에서 상담으로: 이 html은 두 구역을 합치기 전의 쪽이다'); return p.end('체험'); }
  await p.click('#trial-reply'); await p.click('#trial-finish'); await p.selectOption('#trial-topic', 'askB'); await p.click('#trial-use'); await p.waitForTimeout(300);
  const top = await p.evaluate(() => Math.round(document.getElementById('solio-consult').getBoundingClientRect().top));
  ok('체험에서 고른 업무가 상담 칸에 적히고 그 칸에 닿는다', (await memo()) === '견적 계산과 수금 확인' && Math.abs(top) < 3, [await memo(), top]);
  await p.fill('#ask-memo', '단체 주문이 많아요'); await p.selectOption('#trial-topic', 'askA'); await p.click('#trial-use');
  ok('직접 적은 글은 바꾸지 않는다', (await memo()) === '단체 주문이 많아요', await memo());
  await p.click('#other-work > summary'); ok('다른 업무 셋은 자주 묻는 질문에서 메일로 연다', (await p.locator('#other-work a.sc-link[href^="mailto:hello@synk.im"]:visible').count()) === 3);
  await p.end('체험에서 상담으로');
}, async () => {
  for (const [hash, id, kind] of [['#quote-nail', 'my-shop', '네일샵'], ['#own-quote', 'my-shop'], ['#solio-quote', 'my-shop'], ['#solio-workshop', 'solio-consult'], ['#solio-fit', 'solio-consult'], ['#solio-inquiry', 'solio-consult']]) {
    const p = await open(1440, 900, { url: `${HOME}${hash}` }), at = await p.evaluate((i) => Math.round(document.getElementById(i).getBoundingClientRect().top), id), on = await p.textContent('.q-kinds [aria-pressed=true]');
    ok(`옛 주소 ${hash}가 새 자리에 닿는다`, Math.abs(at) < 3 && (!kind || on === kind), [at, on]); await p.end(hash);
  }
}, async () => {
  const p = await open(1440, 900, { url: `${HOME}#quote-nail` }), on = () => p.textContent('.q-kinds [aria-pressed=true]');
  await p.click('.q-kinds [data-kind=flower]'); await fill(p, 'product', '수국 다발'); await fill(p, 'price', '48000');
  await p.click('.q-next p.q-app a'); await p.waitForTimeout(300); await p.goBack(); await p.waitForTimeout(300);
  ok('옛 주소로 들어와 고친 값은 다녀와도 그대로다', (await on()) === '꽃집' && (await p.inputValue('.q-vals [name=product]')) === '수국 다발' && (await p.inputValue('.q-vals [name=price]')) === '48,000', [await on(), await p.inputValue('.q-vals [name=product]')]);
  await p.end('다녀오기');
}, async () => {
  // 스크립트가 안 뜬 때: 문의 폼으로 바로 간다. 이메일과 동의가 없으면 브라우저가 막는다
  const p = await open(1440, 900, { plain: true }); await p.locator('#solio-consult').scrollIntoViewIfNeeded();
  await p.click('.q-fire'); await p.waitForTimeout(300); await p.fill('#ask-email', 'owner@example.com'); await p.click('.q-fire'); await p.waitForTimeout(500);
  ok('스크립트가 안 뜬 때도 동의 없이는 보내지 않는다', !p.sent.length, p.sent);
  if (!p.sent.length) { await p.check('#ask-agree', { force: true }); await p.click('.q-fire'); await p.waitForTimeout(700); ok('동의하면 문의 폼으로 간다', p.sent.length === 1 && p.sent[0].body.emailAddress === 'owner@example.com' && !!p.sent[0].body['entry.1000387687'], p.sent); }
  await p.end('스크립트가 안 뜬 때');
}, async () => {
  // 웹에서 넣은 값은 Windows 앱만 받는다. Mac에서는 앱을 받는 자리로 간다
  const p = await open(1440, 900, { mac: true }); await p.click('.q-kinds [data-kind=nail]'); await fill(p, 'product', '프렌치 젤'); await fill(p, 'price', '55000');
  ok('Mac에서는 열리지 않는 앱 주소를 걸지 않는다', (await app(p)) === '#platform' && (await p.textContent('[data-app]')) === 'Mac 앱 받기' && !(await p.locator('a[href^="synk-solio:"]').count()), [await app(p), await p.textContent('[data-app]')]);
  await p.locator('#my-shop').screenshot({ path: `${OUT}/Mac_1440.png` }); await p.click('[data-app]'); await p.waitForTimeout(400);
  const top = await p.evaluate(() => Math.round(document.getElementById('platform').getBoundingClientRect().top)); ok('누르면 앱을 받는 자리에 닿는다', Math.abs(top) < 90, top);
  await p.end('Mac');
}, async () => {
  // 긴 글: 적은 글이 칸 안에서 다 읽히고 이름표와 겹치지 않는다
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const p = await open(w, h);
    await fill(p, 'product', '겨울 한정 생딸기 듬뿍 올린 초콜릿 생크림 케이크 2호 선물 상자 포장과 손글씨 카드 세트');
    await p.fill('#ask-memo', '카톡으로 들어오는 주문 문의 답장과 견적 계산을 맡기고 싶어요. 하루에 스무 건쯤 옵니다.'); await p.waitForTimeout(200);
    const g = await p.evaluate(() => {
      const at = (e) => e.getBoundingClientRect(), memo = document.querySelector('#ask-memo'), row = memo.closest('.q-v'), name = document.querySelector('.q-vals [name=product]').closest('.q-v'), next = [...row.parentNode.children, row.parentNode.nextElementSibling].find((e, i, a) => i > a.indexOf(row) && at(e).height);
      return { 이름표까지: Math.round(at(name.querySelector('.q-fact')).left - at(name.querySelector('.q-mir')).right), 글자: parseFloat(getComputedStyle(memo).fontSize), 가려짐: memo.scrollHeight - memo.clientHeight, 아래여백: Math.round(at(row).bottom - at(memo).bottom), 다음칸: Math.round(at(next).top - at(row).bottom), 옆넘침: document.documentElement.scrollWidth - innerWidth };
    });
    ok(`긴 글도 칸 안에서 다 읽힌다 ${w}`, g.이름표까지 >= 0 && g.글자 > 17.5 && g.가려짐 <= 1 && g.아래여백 >= 8 && Math.abs(g.다음칸) <= 1 && g.옆넘침 <= 0, g);
    await p.locator('#solio-consult').screenshot({ path: `${OUT}/긴글_${w}.png` }); await p.locator('#my-shop').screenshot({ path: `${OUT}/긴상품명_${w}.png` });
    await p.fill('#ask-memo', '주문 답장'); await p.waitForTimeout(150);
    ok(`지우면 한 줄로 돌아온다 ${w}`, await p.evaluate(() => !document.querySelector('#ask-memo').closest('.q-v').classList.contains('long') && !document.querySelector('#ask-memo').style.height));
    await p.end('긴 글 ' + w);
  }
}];

// 글과 칸이 화면 밖으로 나가거나 서로 겹치지 않는지 잰다. 글은 상자가 아니라 글자 자리로 잰다
const measure = (id) => {
  const s = document.getElementById(id), W = innerWidth, over = [], hit = [];
  for (const e of s.querySelectorAll('*')) {
    const c = getComputedStyle(e), x = e.getBoundingClientRect(); if (c.display === 'none' || c.visibility === 'hidden' || e.closest('.q-vh') || !x.width || !x.height) continue;
    const own = [...e.childNodes].some((k) => k.nodeType === 3 && k.data.trim()), r = document.createRange(); r.selectNodeContents(e); const at = own ? r.getBoundingClientRect() : x;
    if ((own || e.matches('a,button,input,textarea,img')) && (at.left < -1 || at.right > W + 1)) over.push(`${e.className || e.tagName}:${Math.round(at.left)}~${Math.round(at.right)}`);
    if (!e.children.length && e.textContent.trim() && c.overflow !== 'visible' && c.display !== 'inline' && e.scrollWidth > e.clientWidth + 2) over.push(`잘림 ${e.textContent.trim().slice(0, 20)}`);
  }
  const inner = 'h2,h3,p,a,button,li,.q-fact', box = [...s.querySelectorAll(`label span,${inner}`)].filter((e) => e.offsetParent && !e.closest('.q-vh') && e.textContent.trim() && !e.querySelector(inner)).map((e) => [e, e.getBoundingClientRect()]).filter(([, x]) => x.width && x.height);
  box.forEach(([E, A], i) => box.slice(i + 1).forEach(([F, B]) => { if (!E.contains(F) && !F.contains(E) && Math.min(A.right, B.right) - Math.max(A.left, B.left) > 2 && Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top) > 4) hit.push(`${E.textContent.trim().slice(0, 12)}×${F.textContent.trim().slice(0, 12)}`); }));
  return { wide: document.documentElement.scrollWidth - W, over, hit };
};
const sizes = [[1920, 1080], [1440, 900], [1024, 768], [1180, 820, true], [820, 1180, true], [844, 390, true], [390, 844, true], [360, 640, true], [320, 568, true]].flatMap((x) => [[...x.slice(0, 2), !!x[2], AFTER, ''], [...x.slice(0, 2), !!x[2], BEFORE, '_시작전']]).map(([w, h, touch, at, tag]) => async () => {
  const p = await open(w, h, { touch, at });
  for (const [id, name] of [['my-shop', '값'], ['solio-consult', '맡기기']]) {
    await p.evaluate((i) => { document.querySelector('.q-with').hidden = false; document.getElementById(i).scrollIntoView(); }, id); await p.waitForTimeout(400);
    const m = await p.evaluate(measure, id); await p.locator(`#${id}`).screenshot({ path: `${OUT}/${name}_${w}x${h}${tag}.png` });
    ok(`${name} ${w}×${h}${tag}: 넘침과 겹침 없음`, m.wide <= 0 && !m.over.length && !m.hit.length, m);
  }
  await p.end(`${w}×${h}`);
});

const counts = [async () => {
  if (!VISIT) { console.log('건너뜀 집계: SYNK_VISIT_ASSET에 공개 visit-count.js 사본의 경로를 준다'); return; }
  if (!fs.readFileSync(file(`${HOME}daily.js`), 'utf8').includes('solio:asked')) { console.log('건너뜀 집계: daily.js에 docs/디자인/첫손님길_20261222/시안/조각/집계.part를 아직 더하지 않았다'); return; }
  const p = await open(1440, 900, { count: true, fail: true });
  const tags = await p.evaluate(() => [...document.scripts].filter((s) => /\/(?:daily|visit-count)\.js/.test(s.src)).length);
  if (tags < 2) { console.log('알림: 이 html은 방문 집계 두 파일을 부르지 않는다. 공개할 쪽에는 visit-count.js와 daily.js를 부르는 줄이 있어야 한다'); await p.addScriptTag({ url: `${ORIGIN}${HOME}daily.js`, type: 'module' }); }
  await care(p); const names = () => p.acts.map((x) => x.행동).filter((x) => /solio_(?:form|contact|cake_contact)/.test(x)).sort().join();
  const press = async () => { await p.click('.q-fire'); await p.waitForTimeout(700); };
  await p.locator('#ask-memo').pressSequentially('답장'); await p.waitForTimeout(400); ok('맡길 업무만 적어도 상담을 시작한 것으로 센다', p.acts.some((x) => x.행동 === 'solio_cake_consult'), p.acts); await p.fill('#ask-memo', '');
  await press(); await p.fill('#ask-email', 'owner@example.com'); await p.check('#ask-agree', { force: true }); await press();
  ok('칸이 비었거나 보내지 못한 때는 상담으로 세지 않는다', names() === '' && p.sent.length === 1, [names(), p.sent.length]);
  p.fail = false; await press(); await done(p); ok('접수되면 문의 양식과 상담을 한 번씩 센다', names() === 'solio_cake_contact,solio_contact,solio_form', p.acts);
  await p.click('.q-again'); await p.check('#ask-agree', { force: true }); await press(); await done(p);
  ok('같은 날 다시 신청해도 더 세지 않는다', names() === 'solio_cake_contact,solio_contact,solio_form' && p.sent.length === 3, [names(), p.sent.length]);
  ok('집계에는 적은 글이 실리지 않는다', p.acts.every((x) => x.쪽 === HOME && Object.keys(x).length === 3), p.acts);
  await p.end('집계');
}, async () => {
  if (!VISIT) return;
  const p = await open(1440, 900, { count: true, url: `${HOME}?from=p-lab-instagram` });
  if (!(await p.evaluate(() => [...document.scripts].some((x) => /\/visit-count\.js/.test(x.src))))) { await p.addScriptTag({ url: `${ORIGIN}/assets/v10/visit-count.js`, type: 'module' }); await p.waitForTimeout(300); }
  await care(p); await p.fill('#ask-email', 'owner@example.com'); await p.check('#ask-agree', { force: true }); await p.click('.q-fire'); await done(p);
  ok('SNS 계정 링크로 들어온 신청에는 그 계정이 실린다', p.sent[0]?.body[BODY].endsWith('\n[SYNK SNS p-lab-instagram]'), p.sent[0]?.body[BODY]);
  await p.end('SNS 출처');
}];

(async () => {
  const exe = process.env.SYNK_PLAYWRIGHT_CHROMIUM;
  browser = await chromium.launch(exe ? { executablePath: exe, args: ['--no-sandbox'] } : { channel: 'chrome' });
  const jobs = Object.entries({ 걸음: walks, 크기: sizes, 집계: counts }).filter(([k]) => ONLY.includes(k)).flatMap(([, v]) => v);
  try { await Promise.all(jobs.map((job) => job().catch((e) => { bad.push('멈춤'); console.log('멈춤', String(e.stack || e).slice(0, 500)); }))); }
  finally { await browser.close(); }
  console.log(`맞음 ${good.length} 깨짐 ${bad.length}`); process.exitCode = bad.length ? 1 : 0;
})();
