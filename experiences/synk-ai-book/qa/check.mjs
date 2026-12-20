// SYNK 1호 도서 상점 크롬 실측 — 데스크톱 1440×900 · 결제 시트 · 모바일 390×844 · 다국어 KR/EN/MN × 1440 · 375.
//   node experiences/synk-ai-book/build-base.mjs && node experiences/synk-ai-book/qa/check.mjs [--캡처 <폴더>] [--번들]
//   --번들   설치된 Chrome 대신 Playwright 번들 Chromium으로 연다(Chrome이 없는 PC).
// 지은 dist-base/ai/book/을 이 스크립트 안의 작은 서버로 띄우고, 같은 서버가 /api/store/*를 흉내 낸다(실제 결제 서버 · PG는 부르지 않는다).
// 포트원 SDK는 page.route로 가짜를 넣는다. 바깥 주소로 나가는 요청은 모두 막고 센다.
// 검사: 콘솔 오류 0 · 요청 실패 0 · 가로 넘침 0 · 서체 적재 · 첫 화면 구성 · 시트 즉시 열림(스크롤 그대로) · Esc 닫힘 ·
//       입력 검사 · preorder_ready 예약 접수 · pg_live 결제 완료 · 서버 끊김 안내와 다시 시도 · ?open=checkout · ?orderId&token 영수증 ·
//       결제 안전장치(가격 확인 중 · 진행 중 닫힘 막기 · 영수증 다시 불러오기 · 토스 취소 복귀 · 가격 변경 · 확인 실패 잠금 · no-referrer).
// 캡처는 저장소 밖(기본 %TEMP%/synk-ai-book-qa)에 남는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const REPO = path.resolve(ROOT, '../..');
const DIST = path.join(ROOT, 'dist-base');
const require = createRequire(import.meta.url);
const { 화면시험, 닫기 } = require(path.join(REPO, 'tools/lib/화면시험.cjs'));

function findPlaywright() {
  try { return require('playwright'); } catch { /* 아래 */ }
  const r = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: HERE, encoding: 'utf8' });
  const main = r.status === 0 && r.stdout.trim() ? path.dirname(r.stdout.trim()) : null;
  if (main) try { return createRequire(path.join(main, 'package.json'))('playwright'); } catch { /* 아래 */ }
  return null;
}
const pw = findPlaywright();
if (!pw) { console.error('[멈춤] playwright를 찾지 못했어요(저장소 맨 위 node_modules).'); process.exit(2); }
if (!fs.existsSync(path.join(DIST, 'ai/book/index.html'))) { console.error('[멈춤] 먼저 짓는다: node experiences/synk-ai-book/build-base.mjs'); process.exit(1); }

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SHOTS = path.resolve(arg('--캡처', path.join(os.tmpdir(), 'synk-ai-book-qa')));
const BUNDLED = process.argv.includes('--번들');
fs.mkdirSync(SHOTS, { recursive: true });

const { COPY, UI } = await import(new URL('../src/copy.mjs', import.meta.url).href);
// 세 언어판 문구 묶음(흉내 서버 카탈로그와 다국어 검사가 쓴다)
const PACKS = {
  ko: await import(new URL('../src/copy.mjs', import.meta.url).href),
  en: await import(new URL('../src/copy_en.mjs', import.meta.url).href),
  mn: await import(new URL('../src/copy_mn.mjs', import.meta.url).href),
};
const CHANNELS_PATH = process.env.SYNK_CHANNELS_FILE ? path.resolve(process.env.SYNK_CHANNELS_FILE) : path.join(REPO, 'experiences/synk-ai-manual/src/data/channels.json');
const CHANNELS_DATA = JSON.parse(fs.readFileSync(CHANNELS_PATH, 'utf8'));
const expectedStoresOf = (lang) => CHANNELS_DATA.channels.filter((c) => c && c.externalMarket === true && c.status === 'approved' && c.lang === lang).map((c) => c.id);

/* ---------- 흉내 서버: 정적 파일 + /api/store/* ---------- */
const MOCK = { mode: 'preorder_ready', orders: new Map(), bodies: [], seq: 0, catalogHits: 0, catalogDelay: 0, orderDelay: 0, priceOverride: null };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const PLANS = Object.values(PACKS).flatMap(({ COPY: C, LOCALE: L }) => C.plans.map((p) => ({ productId: p.productId, name: p.name, subtitle: p.sub, price: p.price, supplyPrice: Math.round(p.price / 1.1), vat: p.price - Math.round(p.price / 1.1), bookId: L.bookId, currency: L.currency })));
const BOOKS = Object.values(PACKS).map(({ LOCALE: L }) => ({ bookId: L.bookId, currency: L.currency, plans: PLANS.filter((p) => p.bookId === L.bookId) }));
const sendJson = (res, status, data) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };
const publicOrder = (o) => {
  const out = { orderId: o.id, status: o.status, bookId: o.plan.bookId, productId: o.plan.productId, planName: o.plan.name, amount: o.amount, supplyPrice: o.plan.supplyPrice, vat: o.plan.vat, paymentMethod: o.method, mode: o.mode, webbookUrl: 'https://synk.im/ai/manual/' };
  if (o.status === 'PAID') { out.downloads = { pdf: 'pdf-token.sig', kit: 'kit-token.sig' }; out.accessCode = 'SYNK-QATE-ST23'; }
  if (o.status === 'RESERVED') out.payment = { provider: 'none', mode: 'preorder_ready' };
  if (o.status === 'PENDING_PAYMENT') out.payment = { mode: 'pg_live', provider: 'portone-v2', storeId: 'store-qa', channelKey: 'channel-qa', paymentId: o.id, orderId: o.id, orderName: `실전 AI & 바이브 코딩 매뉴얼 (${o.plan.name})`, amount: o.amount, currency: 'KRW' };
  return out;
};
async function api(req, res, url) {
  const p = url.pathname;
  if (p === '/api/store/books') { MOCK.catalogHits++; if (MOCK.catalogDelay) await wait(MOCK.catalogDelay); return sendJson(res, 200, { version: 1, mode: MOCK.mode, pg: { mode: MOCK.mode, provider: MOCK.mode === 'pg_live' ? 'portone-v2' : 'none' }, books: BOOKS }); }
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null;
  if (p === '/api/store/orders' && req.method === 'POST') {
    MOCK.bodies.push(body);
    if (MOCK.orderDelay) await wait(MOCK.orderDelay);
    const plan = PLANS.find((x) => x.productId === body.productId);
    if (!plan || body.consentAccepted !== true || 'amount' in body || 'price' in body) return sendJson(res, 400, { error: { code: 'INVALID_INPUT', message: '주문 내용을 확인해 주세요.', retryable: false } });
    const id = `SYNK-202612-QA${String(++MOCK.seq).padStart(4, '0')}`;
    // 서버 규칙 흉내: 국내 PG는 원화만 — 원화가 아닌 책은 pg_live여도 예약 접수
    const mode = plan.currency === 'KRW' ? MOCK.mode : 'preorder_ready';
    const o = { id, plan, amount: MOCK.priceOverride ?? plan.price, method: body.paymentMethod, mode, status: mode === 'pg_live' ? 'PENDING_PAYMENT' : 'RESERVED', token: `tok-${id}` };
    MOCK.orders.set(id, o);
    return sendJson(res, 201, { version: 1, order: publicOrder(o), receiptToken: o.token, duplicate: false });
  }
  const m = p.match(/^\/api\/store\/orders\/(SYNK-\d{6}-[A-Z0-9]{6})(\/confirm)?$/);
  const o = m && MOCK.orders.get(m[1]);
  if (m && m[2] && req.method === 'POST') {
    if (!o || body.receiptToken !== o.token || body.paymentId !== o.id) return sendJson(res, 402, { error: { code: 'PAYMENT_NOT_CONFIRMED', message: '결제가 확인되지 않았어요.', retryable: false } });
    o.status = 'PAID';
    return sendJson(res, 200, { version: 1, order: publicOrder(o), receiptToken: o.token, accessCode: 'SYNK-QATE-ST23', entitled: false, duplicate: false });
  }
  if (m && req.method === 'GET') {
    if (!o || url.searchParams.get('token') !== o.token) return sendJson(res, 404, { error: { code: 'NOT_FOUND', message: '주문을 찾을 수 없어요.', retryable: false } });
    return sendJson(res, 200, { version: 1, order: publicOrder(o) });
  }
  return sendJson(res, 404, { error: { code: 'NOT_FOUND' } });
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/store/')) return await api(req, res, url);
    let file = path.join(DIST, decodeURIComponent(url.pathname));
    if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;
const PAGE = `${ORIGIN}/ai/book/`;

/* ---------- 검사 틀 ---------- */
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: Boolean(ok), detail }); console.log(`${ok ? '  ✔' : '  ✘'} ${name}${detail ? ` — ${detail}` : ''}`); };
const FAKE_PORTONE = 'window.PortOne={requestPayment:async function(r){window.__portone=r;return {paymentId:r.paymentId,transactionType:"PAYMENT"};}};';

async function newPage(browser, viewport, { mobile = false } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, locale: 'ko-KR', permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  const log = { errors: [], failed: [], outside: [] };
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(String(e)));
  page.on('requestfailed', (r) => log.failed.push(`${r.url()} ${r.failure()?.errorText || ''}`));
  await ctx.addInitScript((o) => { window.SYNK_BOOK_API_BASE = o; }, ORIGIN);
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(ORIGIN) || u.startsWith('data:')) return route.continue();
    if (u.startsWith('https://cdn.portone.io/')) return route.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_PORTONE });
    log.outside.push(u);
    return route.abort();
  });
  return { ctx, page, log };
}
const noOverflow = (page) => page.evaluate(() => ({ doc: document.documentElement.scrollWidth - innerWidth, sheet: (() => { const b = document.querySelector('[data-qa=sheet-body]'); return b.scrollWidth - b.clientWidth; })() }));
const sheetBox = (page) => page.evaluate(() => { const r = document.querySelector('#checkout').getBoundingClientRect(); return { x: Math.round(r.x), w: Math.round(r.width), right: Math.round(r.right), open: document.documentElement.dataset.sheet === '1', inert: document.querySelector('#checkout').inert }; });
const settle = (page, ms = 650) => page.waitForTimeout(ms);
async function ready(page) {
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1' && document.documentElement.dataset.catalog === '1');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => document.querySelector('.b-stage img').complete);
}
async function fillAndPay(page, email = 'reader@example.com') {
  await page.fill('[data-qa=email]', email);
  await page.check('[data-qa=agree]');
  await page.click('[data-qa=pay]');
}

/* ---------- 데스크톱 1440×900 ---------- */
async function desktop(browser) {
  console.log('\n[데스크톱 1440×900]');
  const { ctx, page, log } = await newPage(browser, { width: 1440, height: 900 });
  try {
    MOCK.mode = 'preorder_ready';
    await page.goto(PAGE);
    await ready(page);
    const first = await page.evaluate(() => {
      const box = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) }; };
      const faces = [...document.fonts].map((f) => `${f.family.replace(/"/g, '')}:${f.status}`);
      return { h1: box('.b-h1'), cta: box('[data-qa=hero-buy]'), img: box('.b-stage img'), logoOk: document.querySelector('.b-logo img')?.naturalWidth > 0, note: box('.b-cta-sub'), faces, family: getComputedStyle(document.body).fontFamily, bg: getComputedStyle(document.body).backgroundColor, mode: document.documentElement.dataset.mode, pay: document.querySelector('[data-qa=pay-label]').textContent };
    });
    check('첫 화면: 제목 · 주 버튼 · 수령 안내가 900px 안', first.h1.top >= 0 && first.cta.bottom <= 900 && first.note.bottom <= 900, `버튼 아래 ${first.cta.bottom}px · 안내 아래 ${first.note.bottom}px`);
    check('첫 화면: 책 그림이 오른쪽 절반에 보인다', first.img.left >= 700 && first.img.w > 400 && first.img.top < 900, `왼쪽 ${first.img.left}px 폭 ${first.img.w}px`);
    check('바탕 순흑 바닥선 #0b0b0b · 블레이드 패싯 로고 적재', first.bg === 'rgb(11, 11, 11)' && first.logoOk, `${first.bg} · logoOk=${first.logoOk}`);
    check('본문 서체 SUIT Variable 적재', first.family.startsWith('"SUIT Variable"') && first.faces.includes('SUIT Variable:loaded'), first.faces.join(', '));
    check('숫자 서체 Inter Tight 적재', first.faces.some((f) => f.startsWith('Inter Tight:loaded')), '');
    check('서버 카탈로그 동기화(preorder_ready → 주문 예약하기)', MOCK.catalogHits > 0 && first.mode === 'preorder_ready' && first.pay === COPY.payPreorder.replace('{금액}', '39,000원'), first.pay);
    await page.screenshot({ path: path.join(SHOTS, 'desktop-1-hero.png') });

    // 상단 구매하기 → 스크롤 없이 오른쪽 480px 시트
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click('[data-qa=nav-buy]');
    await settle(page);
    let box = await sheetBox(page);
    const sy = await page.evaluate(() => scrollY);
    check('상단 구매하기 → 시트가 오른쪽에서 480px로 열린다', box.open && box.w === 480 && box.right === 1440 && box.x === 960 && !box.inert, JSON.stringify(box));
    check('시트를 열어도 페이지가 스크롤되지 않는다', sy === 0, `scrollY ${sy}`);
    const scrim = await page.evaluate(() => getComputedStyle(document.querySelector('[data-qa=scrim]')).opacity);
    check('뒤쪽은 어두운 막으로 덮인다', scrim === '1', `opacity ${scrim}`);
    const fit = await page.evaluate(() => { const b = document.querySelector('[data-qa=pay]').getBoundingClientRect(); return Math.round(b.bottom); });
    await page.screenshot({ path: path.join(SHOTS, 'desktop-2-sheet.png') });
    check('결제 시트 안 가로 넘침 0', (await noOverflow(page)).sheet <= 0);
    check('1440×900에서 결제 단추까지 시트 한 화면', fit <= 900, `결제 단추 아래 ${fit}px`);
    await page.keyboard.press('Escape');
    await settle(page);
    box = await sheetBox(page);
    check('Esc로 닫힌다', !box.open && box.x >= 1440 && box.inert, JSON.stringify(box));

    // 히어로 버튼 → 시트 · 닫기 버튼
    await page.click('[data-qa=hero-buy]');
    await settle(page);
    check('히어로 39,000원부터 구매하기 → 같은 시트', (await sheetBox(page)).open);
    await page.click('[data-qa=sheet-x]');
    await settle(page);
    check('닫기 버튼으로 닫힌다', !(await sheetBox(page)).open);

    // 하단 구매 버튼
    await page.locator('[data-qa=foot-buy]').scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => scrollY);
    await page.click('[data-qa=foot-buy]');
    await settle(page);
    check('하단 구매 버튼 → 같은 시트(스크롤 그대로)', (await sheetBox(page)).open && (await page.evaluate(() => scrollY)) === before);

    // 구성 바꾸기 → 금액 · 공급가액 · 부가세
    await page.click('[data-qa=opt][data-v=ai-manual-24w]');
    const sum = await page.evaluate(() => ['supply', 'vat', 'price', 'pay-label'].map((k) => document.querySelector(`[data-qa=${k}]`).textContent));
    check('24주 선택 → 공급가액 · 부가세 · 결제 금액 자동 계산', sum.join('|') === `53,636원|5,364원|59,000원|${COPY.payPreorder.replace('{금액}', '59,000원')}`, sum.join(' · '));
    await page.click('[data-qa=opt][data-v=ai-manual-12w]');

    // 입력 검사: 빈 이메일 · 동의 없음 → 요청 없음
    const sent = MOCK.bodies.length;
    await page.click('[data-qa=pay]');
    const errs = await page.evaluate(() => ({ email: !document.querySelector('[data-qa=err-email]').hidden, agree: !document.querySelector('[data-qa=err-agree]').hidden }));
    check('빈 이메일 · 미동의 → 인라인 오류, 주문 요청 없음', errs.email && errs.agree && MOCK.bodies.length === sent, JSON.stringify(errs));
    await page.fill('[data-qa=email]', 'not-an-email');
    await page.check('[data-qa=agree]');
    await page.click('[data-qa=pay]');
    check('형식 틀린 이메일 → 오류, 요청 없음', !(await page.locator('[data-qa=err-email]').isHidden()) && MOCK.bodies.length === sent);
    await page.screenshot({ path: path.join(SHOTS, 'desktop-3-errors.png') });

    // 서버 끊김 → 안내 + 다시 시도, 완료 화면 없음
    await page.route(`${ORIGIN}/api/store/orders`, (route) => route.abort('connectionrefused'));
    await fillAndPay(page);
    await page.waitForSelector('[data-qa=alert]:not([hidden])');
    const off = await page.evaluate(() => ({ text: document.querySelector('[data-qa=alert-text]').textContent, retry: !document.querySelector('[data-qa=retry]').hidden, result: !document.querySelector('[data-qa=result]').hidden }));
    check('서버 끊김 → 친절한 오류 + 다시 시도, 완료를 지어내지 않음', off.text === UI.errNetwork && off.retry && !off.result, off.text);
    await page.screenshot({ path: path.join(SHOTS, 'desktop-4-offline.png') });
    await page.unroute(`${ORIGIN}/api/store/orders`);
    const expectedFail = log.failed.length;
    log.errors = log.errors.filter((e) => !/ERR_CONNECTION_REFUSED|Failed to load resource/.test(e));

    // 다시 시도 → preorder_ready 예약 접수
    await page.click('[data-qa=retry]');
    await page.waitForSelector('[data-qa=reserved-title]');
    const body = MOCK.bodies.at(-1);
    const resv = await page.evaluate(() => ({ title: document.querySelector('[data-qa=reserved-title]').textContent, id: document.querySelector('[data-qa=order-id]').textContent, price: document.querySelector('[data-qa=reserved-price]').textContent, mail: document.querySelector('[data-qa=reserved-email]').textContent, url: location.search }));
    check('주문 요청에 금액 칸이 없다', body && !('amount' in body) && !('price' in body) && body.consentVersion === '2026-12-v1' && body.source === 'web' && /^[0-9a-f-]{36}$/.test(body.requestId), JSON.stringify(body));
    check('preorder_ready → 「주문 예약이 접수되었습니다」 + 서버 주문번호', resv.title === COPY.reservedTitle && /^SYNK-202612-QA\d{4}$/.test(resv.id) && resv.price === '39,000원' && resv.mail === 'reader@example.com', `${resv.id} · ${resv.price}`);
    check('예약 뒤 주소엔 주문번호만(영수증 열쇠는 탭 저장소)', /^\?orderId=SYNK-202612-QA\d{4}$/.test(resv.url), resv.url);
    await page.click('[data-qa=copy-order]');
    check('주문번호 복사', (await page.evaluate(() => navigator.clipboard.readText())) === resv.id);
    await settle(page, 1300); // 결과 화면은 0.7초 켜짐 + 티켓 0.15초 뒤 0.9초
    await page.screenshot({ path: path.join(SHOTS, 'desktop-5-reserved.png') });

    // 새로 열기: ?orderId&token → 서버 영수증 조회
    await page.goto(`${PAGE}${resv.url}`);
    await ready(page);
    await page.waitForSelector('[data-qa=reserved-title]');
    check('새로 고침(?orderId) → 탭 저장소 열쇠로 영수증 다시 조회', (await page.textContent('[data-qa=order-id]')) === resv.id && (await sheetBox(page)).open);
    await page.goto(`${PAGE}?orderId=${resv.id}&token=tok-${resv.id}`);
    await ready(page);
    await page.waitForSelector('[data-qa=reserved-title]');
    const direct = await page.evaluate(() => location.search);
    check('?orderId&token 직접 진입 → 영수증 조회 뒤 주소창에서 token을 걷는다', (await page.textContent('[data-qa=order-id]')) === resv.id && direct === `?orderId=${resv.id}`, direct);

    // pg_live + 포트원 v2(가짜 SDK) → 결제 확인 → 구매 완료
    MOCK.mode = 'pg_live';
    await page.goto(`${PAGE}?open=checkout`);
    await ready(page);
    await settle(page);
    check('?open=checkout → 시트가 바로 열린다', (await sheetBox(page)).open);
    await page.waitForFunction(() => document.documentElement.dataset.mode === 'pg_live');
    check('pg_live → 결제하기 단추', (await page.textContent('[data-qa=pay-label]')) === COPY.payLive.replace('{금액}', '39,000원'));
    await page.click('[data-qa=method][data-v=kakaopay]');
    await page.click('[data-qa=proof][data-v=biz]');
    await page.fill('[data-qa=proof-no]', '123-45-67890');
    await fillAndPay(page, 'buyer@example.com');
    await page.waitForSelector('[data-qa=paid-title]');
    const paid = await page.evaluate(() => ({ req: window.__portone, code: document.querySelector('[data-qa=access-code]')?.textContent, amount: document.querySelector('[data-qa=paid-amount]').textContent, pdf: document.querySelector('[data-qa=dl-pdf]')?.href, web: document.querySelector('[data-qa=open-webbook]')?.href }));
    check('포트원 requestPayment 금액은 서버 값 · 간편결제 매핑', paid.req && paid.req.totalAmount === 39000 && paid.req.payMethod === 'EASY_PAY' && paid.req.easyPay?.easyPayProvider === 'KAKAOPAY' && paid.req.storeId === 'store-qa', JSON.stringify(paid.req));
    check('confirm 뒤 「구매가 완료되었습니다」 · 비밀번호 · 내려받기 · 웹북', paid.code === 'SYNK-QATE-ST23' && paid.amount === '39,000원' && /\/api\/store\/downloads\/pdf\?token=/.test(paid.pdf) && paid.web === 'https://synk.im/ai/manual/', JSON.stringify(paid));
    check('증빙 번호가 주문에 실린다', MOCK.bodies.at(-1).receiptType === 'biz' && MOCK.bodies.at(-1).receiptNumber === '123-45-67890');
    await settle(page, 1300); // 결과 화면은 0.7초 켜짐 + 티켓 0.15초 뒤 0.9초
    await page.screenshot({ path: path.join(SHOTS, 'desktop-6-paid.png') });

    // 전체 페이지
    MOCK.mode = 'preorder_ready';
    await page.goto(PAGE);
    await ready(page);
    const ov = await noOverflow(page);
    check('데스크톱 가로 넘침 0', ov.doc <= 0, `${ov.doc}px`);
    const foot = await page.evaluate(() => ({ text: document.querySelector('[data-qa=foot]').textContent.replace(/\s+/g, ' ').trim(), links: [...document.querySelectorAll('[data-qa=foot] a')].map((a) => a.getAttribute('href')) }));
    check('푸터 법적 고지 · 깨지지 않는 링크', foot.text === 'SYNK | 문의 hello@synk.im | 개인정보 처리방침' && foot.links.join(' ') === 'mailto:hello@synk.im /privacy/', foot.text);
    await page.screenshot({ path: path.join(SHOTS, 'desktop-7-full.png'), fullPage: true });

    check('데스크톱 콘솔 오류 0', log.errors.length === 0, log.errors.slice(0, 3).join(' | '));
    check('데스크톱 요청 실패 0(일부러 끊은 1건 제외)', log.failed.length === expectedFail && expectedFail === 1, log.failed.join(' | '));
    check('바깥 주소 요청 0(포트원 SDK 가짜 제외)', log.outside.length === 0, log.outside.join(' | '));
  } finally { await ctx.close(); }
}

/* ---------- 결제 안전장치(교차 검수 14건) 1440×900 ---------- */
async function robust(browser) {
  console.log('\n[결제 안전장치]');
  const { ctx, page, log } = await newPage(browser, { width: 1440, height: 900 });
  let aborted = 0;
  const state = () => page.evaluate(() => ({
    open: document.documentElement.dataset.sheet === '1',
    alert: document.querySelector('[data-qa=alert]').hidden ? '' : document.querySelector('[data-qa=alert-text]').textContent,
    retry: document.querySelector('[data-qa=retry]').hidden ? '' : document.querySelector('[data-qa=retry]').textContent,
    pay: document.querySelector('[data-qa=pay]').disabled,
    email: document.querySelector('[data-qa=email]').disabled,
    opt: document.querySelector('[data-qa=opt]').disabled,
    search: location.search,
  }));
  try {
    // GB5: Referer 막기
    MOCK.mode = 'preorder_ready';
    MOCK.catalogDelay = 1500;
    await page.goto(`${PAGE}?open=checkout`);
    await page.waitForFunction(() => document.documentElement.dataset.ready === '1');
    const meta = await page.evaluate(() => document.querySelector('meta[name=referrer]').content);
    check('Referer 정책 no-referrer', meta === 'no-referrer', meta);

    // GB1: 카탈로그 전 가격 확인 중 · 제출 막힘
    const gate = await page.evaluate(() => ({ label: document.querySelector('[data-qa=pay-label]').textContent, disabled: document.querySelector('[data-qa=pay]').disabled }));
    check('카탈로그 받기 전: 「가격 확인 중…」 · 결제 단추 잠김', gate.label === UI.priceChecking && gate.disabled, JSON.stringify(gate));
    await ready(page);
    MOCK.catalogDelay = 0;
    const after = await page.evaluate(() => ({ label: document.querySelector('[data-qa=pay-label]').textContent, disabled: document.querySelector('[data-qa=pay]').disabled }));
    check('카탈로그 받은 뒤: 단추 풀림', after.label === COPY.payPreorder.replace('{금액}', '39,000원') && !after.disabled, JSON.stringify(after));

    // B4: 진행 중 Esc · 배경 · 닫기 막기
    MOCK.orderDelay = 1200;
    await fillAndPay(page, 'busy@example.com');
    await page.waitForFunction(() => document.querySelector('#ck').dataset.paying === '1');
    await page.keyboard.press('Escape');
    await page.evaluate(() => { document.querySelector('[data-qa=scrim]').click(); document.querySelector('[data-qa=sheet-x]').click(); });
    const mid = await state();
    await page.waitForSelector('[data-qa=reserved-title]');
    MOCK.orderDelay = 0;
    check('결제 중 Esc · 배경 · 닫기를 눌러도 시트가 남고 영수증이 그 안에 뜬다', mid.open && (await state()).open);

    // GB7: 영수증 조회가 끊기면 주소를 두고 다시 불러오기
    const id = (await page.textContent('[data-qa=order-id]')).trim();
    const block = (route) => (route.request().method() === 'GET' ? route.abort('internetdisconnected') : route.continue());
    await page.route(`${ORIGIN}/api/store/orders/${id}?*`, block);
    await page.goto(`${PAGE}?orderId=${id}&token=tok-${id}`);
    await ready(page);
    await page.waitForFunction(() => !document.querySelector('[data-qa=alert]').hidden);
    aborted++;
    const rf = await state();
    check('영수증 조회 끊김 → 안내 + 「다시 불러오기」, 주소의 열쇠 보존', rf.alert === UI.errReceiptNet && rf.retry === UI.reload && rf.search.includes('token='), JSON.stringify(rf));
    await page.screenshot({ path: path.join(SHOTS, 'robust-1-receipt-retry.png') });
    await page.unroute(`${ORIGIN}/api/store/orders/${id}?*`, block);
    await page.click('[data-qa=retry]');
    await page.waitForSelector('[data-qa=reserved-title]');
    check('다시 불러오기 → 영수증, 주소창에서 token 정리', (await page.evaluate(() => location.search)) === `?orderId=${id}`);

    // GB4 · B3: 토스 취소(주문번호 없이 돌아옴) → 시트 + 취소 안내 · 다시 시도는 이메일 칸으로
    await page.evaluate(() => sessionStorage.setItem('synk-book:form', JSON.stringify({ productId: 'ai-manual-24w', paymentMethod: 'tosspay', email: 'back@example.com', receiptType: 'none', receiptNumber: '' })));
    await page.goto(`${PAGE}?pg=toss-fail&code=PAY_PROCESS_CANCELED&message=${encodeURIComponent('사용자가 결제를 취소했습니다')}`);
    await ready(page);
    await page.waitForFunction(() => !document.querySelector('[data-qa=alert]').hidden);
    const cancel = await state();
    const restored = await page.evaluate(() => ({ email: document.querySelector('[data-qa=email]').value, plan: document.querySelector('[data-qa=opt][aria-pressed=true]').dataset.v, method: document.querySelector('[data-qa=method][aria-pressed=true]').dataset.v }));
    check('토스 취소 복귀(orderId 없음) → 시트 열림 · 취소 안내 · 주소 정리', cancel.open && cancel.alert === UI.errPgCanceled && cancel.search === '', JSON.stringify(cancel));
    check('리다이렉트 실패 복귀 → 고른 구성 · 수단 · 이메일 복원', restored.email === 'back@example.com' && restored.plan === 'ai-manual-24w' && restored.method === 'tosspay', JSON.stringify(restored));
    const sentBefore = MOCK.bodies.length;
    await page.click('[data-qa=retry]');
    const focus = await page.evaluate(() => document.activeElement?.dataset?.qa);
    check('다시 시도 → 빈 폼 제출 없이 이메일 칸 초점', focus === 'email' && MOCK.bodies.length === sentBefore && (await page.locator('[data-qa=err-email]').isHidden()), focus);

    // GB1: 서버 가격이 바뀌면 결제창을 열지 않고 화면 최신화
    MOCK.mode = 'pg_live';
    MOCK.priceOverride = 41000;
    await page.goto(`${PAGE}?open=checkout`);
    await ready(page);
    await fillAndPay(page, 'change@example.com');
    await page.waitForFunction(() => !document.querySelector('[data-qa=alert]').hidden);
    const ch = await page.evaluate(() => ({ text: document.querySelector('[data-qa=alert-text]').textContent, pg: Boolean(window.__portone), price: document.querySelector('[data-qa=price]').textContent, label: document.querySelector('[data-qa=pay-label]').textContent }));
    check('주문 금액이 화면과 다르면 결제창 없이 최신화 안내', ch.text === UI.errChanged && !ch.pg && ch.price === '41,000원' && ch.label === COPY.payLive.replace('{금액}', '41,000원'), JSON.stringify(ch));
    MOCK.priceOverride = null;

    // B2 · GB2 · GB8: 결제는 됐는데 확인만 실패 → 잠금, 새로 고쳐도 잠금, 다시 시도 → 완료 → 처음으로
    await page.goto(`${PAGE}?open=checkout`);
    await ready(page);
    const confirmRoute = `${ORIGIN}/api/store/orders/*/confirm`;
    const dead = (route) => route.abort('connectionrefused');
    await page.route(confirmRoute, dead);
    await fillAndPay(page, 'lock@example.com');
    await page.waitForFunction(() => !document.querySelector('[data-qa=retry]').hidden);
    aborted++;
    const lk = await state();
    const orderId = MOCK.orders.size ? [...MOCK.orders.keys()].at(-1) : '';
    check('확인 실패 → 결제 단추 · 입력 잠금, 「결제 확인 다시 시도」만', lk.pay && lk.email && lk.opt && lk.retry === UI.retryConfirm && lk.alert.includes(orderId), JSON.stringify(lk));
    const sent = MOCK.bodies.length;
    await page.locator('[data-qa=pay]').click({ force: true });
    check('잠긴 결제 단추를 눌러도 주문 · 결제창 없음', MOCK.bodies.length === sent);
    await page.screenshot({ path: path.join(SHOTS, 'robust-2-confirm-lock.png') });
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready === '1');
    await page.waitForFunction(() => !document.querySelector('[data-qa=retry]').hidden);
    aborted++;
    const lk2 = await state();
    const pg2 = await page.evaluate(() => Boolean(window.__portone));
    check('새로 고침 → 자동 재확인, 실패하면 잠금 화면 복원(결제창 다시 안 열림)', lk2.open && lk2.pay && lk2.retry === UI.retryConfirm && !pg2 && MOCK.bodies.length === sent, JSON.stringify(lk2));
    await page.unroute(confirmRoute, dead);
    await page.click('[data-qa=retry]');
    await page.waitForSelector('[data-qa=paid-title]');
    const left = await page.evaluate(() => sessionStorage.getItem('synk-book:confirm'));
    check('결제 확인 다시 시도 → 구매 완료, 확인 대기 지움', left === null && MOCK.orders.get(orderId)?.status === 'PAID', String(left));
    const noRef = await page.evaluate(() => [...document.querySelectorAll('[data-qa=result] a')].every((a) => a.rel === 'noopener noreferrer'));
    check('영수증 링크 모두 noopener noreferrer', noRef);
    await page.click('[data-qa=back]');
    const back = await state();
    check('구매 완료 화면의 「처음으로」 → 주문 양식(잠금 풀림)', !back.pay && !back.email && (await page.locator('[data-qa=checkout]').isVisible()) && back.search === '', JSON.stringify(back));

    log.errors = log.errors.filter((e) => !/ERR_CONNECTION_REFUSED|ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e));
    check('안전장치 콘솔 오류 0', log.errors.length === 0, log.errors.slice(0, 3).join(' | '));
    check(`안전장치 요청 실패 = 일부러 끊은 ${aborted}건`, log.failed.length === aborted, log.failed.join(' | '));
    check('안전장치 바깥 주소 요청 0(포트원 SDK 가짜 제외)', log.outside.length === 0, log.outside.join(' | '));
  } finally { MOCK.catalogDelay = 0; MOCK.orderDelay = 0; MOCK.priceOverride = null; MOCK.mode = 'preorder_ready'; await ctx.close(); }
}

/* ---------- 모바일 390×844 ---------- */
async function mobile(browser) {
  console.log('\n[모바일 390×844]');
  const { ctx, page, log } = await newPage(browser, { width: 390, height: 844 }, { mobile: true });
  try {
    MOCK.mode = 'preorder_ready';
    await page.goto(PAGE);
    await ready(page);
    let ov = await noOverflow(page);
    check('모바일 가로 넘침 0', ov.doc <= 0, `${ov.doc}px`);
    await page.screenshot({ path: path.join(SHOTS, 'mobile-1-hero.png') });
    await page.screenshot({ path: path.join(SHOTS, 'mobile-2-full.png'), fullPage: true });
    await page.click('[data-qa=hero-buy]');
    await settle(page);
    const box = await sheetBox(page);
    check('모바일 시트는 전폭', box.open && box.x === 0 && box.w === 390, JSON.stringify(box));
    ov = await noOverflow(page);
    check('모바일 시트 안 가로 넘침 0', ov.sheet <= 0 && ov.doc <= 0, JSON.stringify(ov));
    const tiles = await page.evaluate(() => [...document.querySelectorAll('.ck-m,.ck-pf,.ck-opt')].every((b) => b.scrollWidth <= b.clientWidth + 1));
    check('타일 글자가 칸을 넘지 않는다', tiles);
    await page.screenshot({ path: path.join(SHOTS, 'mobile-3-sheet.png') });
    await fillAndPay(page, 'mobile@example.com');
    await page.waitForSelector('[data-qa=reserved-title]');
    ov = await noOverflow(page);
    check('모바일 예약 접수 화면 넘침 0', ov.sheet <= 0, JSON.stringify(ov));
    await settle(page, 1300); // 결과 화면은 0.7초 켜짐 + 티켓 0.15초 뒤 0.9초
    await page.screenshot({ path: path.join(SHOTS, 'mobile-4-reserved.png') });
    check('모바일 콘솔 오류 0', log.errors.length === 0, log.errors.slice(0, 3).join(' | '));
    check('모바일 요청 실패 0', log.failed.length === 0, log.failed.join(' | '));
    check('모바일 바깥 주소 요청 0', log.outside.length === 0, log.outside.join(' | '));
  } finally { await ctx.close(); }
}

/* ---------- 다국어 KR · EN · MN × 1440×900 · 375×812 ---------- */
const LANG_PATH = { ko: '/ai/book/', en: '/ai/book/en/', mn: '/ai/book/mn/' };
const fmtPrice = (n, cur) => (cur === 'USD' ? `$${n.toLocaleString('en-US')}` : cur === 'MNT' ? `₮${n.toLocaleString('en-US')}` : `${n.toLocaleString('ko-KR')}원`);
async function locales(browser) {
  const VIEWS = [{ name: '데스크톱 1440', viewport: { width: 1440, height: 900 }, mobile: false }, { name: '모바일 375', viewport: { width: 375, height: 812 }, mobile: true }];
  for (const V of VIEWS) {
    for (const lang of ['ko', 'en', 'mn']) {
      const { COPY: C, UI: U, LOCALE: L } = PACKS[lang];
      const tag = `[${lang.toUpperCase()} ${V.name}]`;
      console.log(`\n${tag}`);
      const { ctx, page, log } = await newPage(browser, V.viewport, { mobile: V.mobile });
      try {
        // 원화가 아닌 판은 서버(흉내)가 pg_live여도 예약 접수로 보여야 한다
        MOCK.mode = lang === 'ko' ? 'preorder_ready' : 'pg_live';
        await page.goto(`${ORIGIN}${LANG_PATH[lang]}`);
        await ready(page);
        const head = await page.evaluate(() => {
          const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
          const buy = document.querySelector('[data-qa=nav-buy]');
          const range = document.createRange(); range.selectNodeContents(buy);
          return {
            lang: document.documentElement.lang, title: document.title, family: getComputedStyle(document.body).fontFamily,
            faces: [...document.fonts].map((f) => `${f.family.replace(/"/g, '')}:${f.status}`),
            logo: r(document.querySelector('.b-logo')), nav: r(document.querySelector('.b-lang')), buy: r(buy), buyLines: range.getClientRects().length,
            links: [...document.querySelectorAll('.b-lang a')].map((a) => ({ label: a.textContent, path: new URL(a.href).pathname, current: a.getAttribute('aria-current'), color: getComputedStyle(a).color, box: r(a) })),
            pay: document.querySelector('[data-qa=pay-label]').textContent, mode: document.documentElement.dataset.mode,
            hero: document.querySelector('[data-qa=hero-buy]').textContent, foot: document.querySelector('[data-qa=foot]').textContent.replace(/\s+/g, ' ').trim(),
            cover: document.querySelector('.b-stage img').currentSrc, coverOk: document.querySelector('.b-stage img').naturalWidth > 0,
          };
        });
        check(`${tag} html lang="${lang}" · 제목`, head.lang === lang && head.title === U.title, head.title);
        if (lang === 'ko') check(`${tag} 본문 SUIT Variable`, head.family.startsWith('"SUIT Variable"') && head.faces.includes('SUIT Variable:loaded'), head.family);
        else {
          check(`${tag} 본문 Inter Tight Variable 적재`, head.family.startsWith('"Inter Tight Variable"') && head.faces.includes('Inter Tight Variable:loaded'), head.faces.join(', '));
          // 글리프가 서체 안에 있으면 뒤의 대체 서체가 무엇이든 폭이 같다(대체 서체로 떨어지면 monospace · serif에 따라 달라진다)
          const glyphs = await page.evaluate(() => {
            const c = document.createElement('canvas').getContext('2d');
            const w = (font, ch) => { c.font = font; return c.measureText(ch).width; };
            return [...'ӨөҮү₮'].map((ch) => {
              const a = w('80px "Inter Tight Variable", monospace', ch), b = w('80px "Inter Tight Variable", serif', ch);
              return [ch, a === b && (a !== w('80px monospace', ch) || b !== w('80px serif', ch))];
            });
          });
          check(`${tag} 키릴 Ө ө Ү ү · ₮을 Inter Tight Variable이 직접 그린다`, glyphs.every(([, own]) => own), glyphs.map(([ch, own]) => `${ch}${own ? '✓' : '✗'}`).join(' '));
        }
        const wantPaths = { KR: LANG_PATH.ko, EN: LANG_PATH.en, MN: LANG_PATH.mn };
        check(`${tag} 언어 전환 KR · EN · MN 주소`, head.links.map((a) => a.label).join() === 'KR,EN,MN' && head.links.every((a) => a.path === wantPaths[a.label]), head.links.map((a) => `${a.label}→${a.path}`).join(' '));
        const cur = head.links.find((a) => a.current === 'page');
        check(`${tag} 지금 언어만 aria-current · 밝은 색`, cur && cur.path === LANG_PATH[lang] && head.links.filter((a) => a.current).length === 1 && head.links.filter((a) => !a.current).every((a) => a.color !== cur.color), `${cur?.label} ${cur?.color}`);
        const navRow = head.logo.r < head.nav.l && head.nav.r <= head.buy.l && head.buy.r <= V.viewport.width && [head.logo, head.nav, head.buy].every((b) => b.t >= 0 && b.b <= 64) && head.buyLines === 1;
        check(`${tag} 머리 한 줄: 로고 · KR EN MN · 구매 단추가 겹치지 않음`, navRow, `로고 ${Math.round(head.logo.r)} | 언어 ${Math.round(head.nav.l)}–${Math.round(head.nav.r)} | 구매 ${Math.round(head.buy.l)}–${Math.round(head.buy.r)} · 줄 ${head.buyLines}`);
        check(`${tag} 표지 그림(${L.coverAsset.split('/').pop()})`, head.coverOk && head.cover.includes(L.coverAsset.split('/').pop()), head.cover.replace(ORIGIN, ''));
        const label0 = C.payPreorder.replace('{금액}', fmtPrice(C.plans[0].price, L.currency));
        check(`${tag} 카탈로그 → 예약 접수 단추(${lang === 'ko' ? 'preorder_ready' : '서버 pg_live여도 비원화는 예약'})`, head.mode === 'preorder_ready' && head.pay === label0, head.pay);
        check(`${tag} 히어로 · 푸터 문구`, head.hero === C.cta && head.foot === `${C.footBrand} | ${C.footSupportLabel || '문의'} ${C.footEmail} | ${C.footPrivacy}`, head.foot);
        const wantIds = expectedStoresOf(lang);
        const stores = await page.evaluate(() => ({
          hero: [...document.querySelectorAll('[data-qa=hero-stores] [data-qa=store-link]')].map((a) => ({ id: a.dataset.store, href: a.getAttribute('href'), rel: a.getAttribute('rel') })),
          sheet: [...document.querySelectorAll('[data-qa=sheet-stores] [data-qa=store-link]')].map((a) => ({ id: a.dataset.store, href: a.getAttribute('href'), rel: a.getAttribute('rel') })),
          foot: [...document.querySelectorAll('[data-qa=external-stores] [data-qa=store-link]')].map((a) => ({ id: a.dataset.store, href: a.getAttribute('href'), rel: a.getAttribute('rel') })),
        }));
        const okList = (arr) => arr.map((s) => s.id).join(',') === wantIds.join(',') && arr.every((s) => /^https:\/\//.test(s.href) && s.rel === 'noopener noreferrer');
        check(`${tag} 외부 판매처 원장 연동(${wantIds.length ? wantIds.join(',') : '없음'})`, okList(stores.hero) && okList(stores.sheet) && okList(stores.foot), JSON.stringify(stores));
        let ov = await noOverflow(page);
        check(`${tag} 페이지 가로 넘침 0`, ov.doc <= 0, `${ov.doc}px`);
        await page.screenshot({ path: path.join(SHOTS, `i18n-${lang}-${V.viewport.width}-1-hero.png`) });
        await page.screenshot({ path: path.join(SHOTS, `i18n-${lang}-${V.viewport.width}-0-full.png`), fullPage: true });

        // 결제 시트
        await page.click('[data-qa=nav-buy]');
        await settle(page);
        const sheet = await page.evaluate(() => ({
          methods: [...document.querySelectorAll('[data-qa=method]')].map((b) => b.dataset.v),
          proofHidden: document.querySelector('.ck-proof').hidden || getComputedStyle(document.querySelector('.ck-proof')).display === 'none',
          tax: Boolean(document.querySelector('[data-qa=supply]')), price: document.querySelector('[data-qa=price]').textContent,
          tiles: [...document.querySelectorAll('.ck-m,.ck-pf,.ck-opt')].filter((b) => b.offsetParent).every((b) => b.scrollWidth <= b.clientWidth + 1),
          rows: (() => { const t = [...document.querySelectorAll('[data-qa=method]')].map((b) => Math.round(b.getBoundingClientRect().top)); return new Set(t).size; })(),
        }));
        check(`${tag} 결제 수단 ${C.methods.length}개 (${C.methods.map((m) => m.v).join(' · ')})`, sheet.methods.join() === C.methods.map((m) => m.v).join() && sheet.rows === Math.ceil(C.methods.length / (C.methods.length === 5 ? 3 : 2)), `${sheet.rows}줄`);
        check(`${tag} 증빙 ${L.showProof ? '보임' : '숨김'} · 공급가액/부가세 ${L.showTaxSplit ? '보임' : '숨김'} · 총액 ${fmtPrice(C.plans[0].price, L.currency)}`, sheet.proofHidden === !L.showProof && sheet.tax === L.showTaxSplit && sheet.price === fmtPrice(C.plans[0].price, L.currency), JSON.stringify({ proofHidden: sheet.proofHidden, tax: sheet.tax, price: sheet.price }));
        ov = await noOverflow(page);
        check(`${tag} 시트 넘침 0 · 타일 글자 칸 안`, ov.sheet <= 0 && ov.doc <= 0 && sheet.tiles, JSON.stringify(ov));
        if (wantIds.length) {
          const sheetStoresVis = await page.evaluate(() => {
            const el = document.querySelector('[data-qa=sheet-stores]');
            if (!el) return null;
            const prev = document.documentElement.dataset.mode;
            const pre = getComputedStyle(el).display;
            document.documentElement.dataset.mode = 'pg_live';
            const live = getComputedStyle(el).display;
            document.documentElement.dataset.mode = prev;
            return { pre, live };
          });
          check(`${tag} 시트 외부 판매처: preorder_ready 보임 · pg_live 숨김`, sheetStoresVis && sheetStoresVis.pre !== 'none' && sheetStoresVis.live === 'none', JSON.stringify(sheetStoresVis));
        }
        await page.screenshot({ path: path.join(SHOTS, `i18n-${lang}-${V.viewport.width}-2-sheet.png`) });
        // 둘째 구성 · 마지막 결제 수단으로 예약
        await page.click(`[data-qa=opt][data-v="${C.plans[1].productId}"]`);
        await page.click(`[data-qa=method][data-v="${C.methods.at(-1).v}"]`);
        await fillAndPay(page, `${lang}@example.com`);
        await page.waitForSelector('[data-qa=reserved-title]');
        const body = MOCK.bodies.at(-1);
        const resv = await page.evaluate(() => ({ title: document.querySelector('[data-qa=reserved-title]').textContent, price: document.querySelector('[data-qa=reserved-price]').textContent, id: document.querySelector('[data-qa=order-id]').textContent, copy: document.querySelector('[data-qa=copy-order]').textContent }));
        check(`${tag} 주문 본문: ${C.plans[1].productId} · ${C.methods.at(-1).v} · 증빙 ${L.showProof ? 'cash' : 'none'} · 금액 칸 없음`, body.productId === C.plans[1].productId && body.paymentMethod === C.methods.at(-1).v && body.receiptType === (L.showProof ? 'cash' : 'none') && !('amount' in body) && !('price' in body), JSON.stringify(body));
        check(`${tag} 예약 접수 영수증 「${C.reservedTitle}」 · ${fmtPrice(C.plans[1].price, L.currency)}`, resv.title === C.reservedTitle && resv.price === fmtPrice(C.plans[1].price, L.currency) && /^SYNK-202612-QA\d{4}$/.test(resv.id) && resv.copy === U.copy, `${resv.id} · ${resv.price}`);
        ov = await noOverflow(page);
        check(`${tag} 영수증 넘침 0`, ov.sheet <= 0, JSON.stringify(ov));
        await settle(page, 1300);
        await page.screenshot({ path: path.join(SHOTS, `i18n-${lang}-${V.viewport.width}-3-reserved.png`) });

        // 언어 전환 클릭: ko→en, en→mn, mn→ko (세 페이지의 링크가 실제로 이어지는지)
        const next = { ko: 'en', en: 'mn', mn: 'ko' }[lang];
        await page.goto(`${ORIGIN}${LANG_PATH[lang]}`);
        await ready(page);
        await Promise.all([page.waitForURL(`${ORIGIN}${LANG_PATH[next]}`), page.click(`[data-qa=lang-${next}]`)]);
        await page.waitForFunction(() => document.documentElement.dataset.ready === '1');
        const moved = await page.evaluate(() => ({ path: location.pathname, lang: document.documentElement.lang, pay: document.querySelector('[data-qa=pay-label]').textContent }));
        check(`${tag} ${next.toUpperCase()} 링크 클릭 → ${LANG_PATH[next]}`, moved.path === LANG_PATH[next] && moved.lang === next, JSON.stringify(moved));

        check(`${tag} 콘솔 오류 0`, log.errors.length === 0, log.errors.slice(0, 3).join(' | '));
        check(`${tag} 요청 실패 0 · 바깥 주소 0`, log.failed.length === 0 && log.outside.length === 0, [...log.failed, ...log.outside].join(' | '));
      } finally { MOCK.mode = 'preorder_ready'; await ctx.close(); }
    }
  }
}

/* ---------- A1 · GA1: 언어판 문구 묶음 적재 실패 → 결제 잠금 / GA2: 로컬 ?api= 언어 전환 유지 ---------- */
const LOAD_FAIL = {
  en: { text: 'Could not load checkout module. Please reload the page.', reload: 'Reload' },
  mn: { text: 'Төлбөрийн модулийг ачаалж чадсангүй. Хуудсыг дахин ачаална уу.', reload: 'Дахин ачаалах' },
};
async function localeGuards(browser) {
  for (const lang of ['en', 'mn']) {
    const { COPY: C, LOCALE: L } = PACKS[lang];
    const tag = `[${lang.toUpperCase()} 문구 묶음 적재 실패]`;
    console.log(`\n${tag}`);
    const { ctx, page } = await newPage(browser, { width: 1440, height: 900 });
    try {
      const blocked = `${ORIGIN}/ai/book/copy_${lang}.mjs*`;
      const block = (route) => route.abort('connectionrefused');
      await page.route(blocked, block);
      const before = { bodies: MOCK.bodies.length, catalog: MOCK.catalogHits };
      await page.goto(`${ORIGIN}${LANG_PATH[lang]}`);
      await page.waitForFunction(() => document.documentElement.dataset.localeError === '1');
      await page.click('[data-qa=nav-buy]');
      await settle(page);
      const s = await page.evaluate(() => {
        const form = document.querySelector('.ck');
        return {
          ready: document.documentElement.dataset.ready || '', sheet: document.documentElement.dataset.sheet,
          locked: form.dataset.locked, enabled: [...form.querySelectorAll('input,button,select,textarea')].filter((el) => !el.disabled).map((el) => el.dataset.qa || el.tagName),
          pay: document.querySelector('.ck-pay').disabled, alertShown: !document.querySelector('.ck-alert').hidden,
          alert: document.querySelector('[data-qa=alert-text]').textContent, retry: document.querySelector('[data-qa=retry]').textContent,
          price: document.querySelector('[data-qa=price]').textContent, payLabel: document.querySelector('[data-qa=pay-label]').textContent,
          tiles: [...document.querySelectorAll('[data-price]')].map((el) => el.textContent).join(' '),
        };
      });
      check(`${tag} boot() 미실행 · 시트는 열림`, s.ready === '' && s.sheet === '1', JSON.stringify({ ready: s.ready, sheet: s.sheet }));
      check(`${tag} 폼 data-locked="1" · 결제 단추 막힘 · 살아 있는 건 다시 불러오기뿐`, s.locked === '1' && s.pay === true && s.enabled.join() === 'retry', s.enabled.join());
      check(`${tag} 고정 안내 「${LOAD_FAIL[lang].text}」 · [${LOAD_FAIL[lang].reload}]`, s.alertShown && s.alert === LOAD_FAIL[lang].text && s.retry === LOAD_FAIL[lang].reload, `${s.alert} / ${s.retry}`);
      const want = fmtPrice(C.plans[0].price, L.currency);
      check(`${tag} 가격 · 합계를 원화로 덮지 않음(${want})`, s.price === want && !/원|[가-힣]/.test(`${s.price} ${s.payLabel} ${s.tiles}`), `${s.price} · ${s.payLabel} · ${s.tiles}`);
      await page.click('[data-qa=pay]', { force: true }).catch(() => {});
      await settle(page, 300);
      check(`${tag} 주문 · 카탈로그 요청 0`, MOCK.bodies.length === before.bodies && MOCK.catalogHits === before.catalog, `주문 ${MOCK.bodies.length - before.bodies} · 카탈로그 ${MOCK.catalogHits - before.catalog}`);
      // 다시 불러오기: 막힘을 풀면 정상으로 돈다
      await page.unroute(blocked, block);
      await Promise.all([page.waitForEvent('load'), page.click('[data-qa=retry]')]);
      await ready(page);
      const after = await page.evaluate(() => ({ err: document.documentElement.dataset.localeError || '', pay: document.querySelector('[data-qa=pay-label]').textContent }));
      check(`${tag} [${LOAD_FAIL[lang].reload}] → 새로 고쳐 정상 시작`, after.err === '' && after.pay === C.payPreorder.replace('{금액}', want), after.pay);
    } finally { await ctx.close(); }
  }

  console.log('\n[로컬 ?api= 언어 전환 유지]');
  const { ctx, page, log } = await newPage(browser, { width: 1440, height: 900 });
  try {
    const api = ORIGIN;
    await page.goto(`${ORIGIN}${LANG_PATH.en}?api=${encodeURIComponent(api)}`);
    await ready(page);
    const links = await page.evaluate(() => [...document.querySelectorAll('.b-lang a')].map((a) => ({ label: a.textContent, path: new URL(a.href).pathname, api: new URL(a.href).searchParams.get('api') })));
    const paths = { KR: LANG_PATH.ko, EN: LANG_PATH.en, MN: LANG_PATH.mn };
    check('[GA2] 127.0.0.1 + ?api= → KR · EN · MN 링크 모두 api 유지', links.length === 3 && links.every((a) => a.api === api && a.path === paths[a.label]), links.map((a) => `${a.label}→${a.path}?api=${a.api}`).join(' '));
    await Promise.all([page.waitForURL((u) => u.pathname === LANG_PATH.mn), page.click('[data-qa=lang-mn]')]);
    await ready(page);
    const moved = await page.evaluate(() => ({ lang: document.documentElement.lang, api: new URLSearchParams(location.search).get('api'), ko: new URL(document.querySelector('[data-qa=lang-ko]').href).searchParams.get('api') }));
    check('[GA2] EN → MN 이동 뒤에도 ?api= 유지 · 다음 링크도 이어 감', moved.lang === 'mn' && moved.api === api && moved.ko === api, JSON.stringify(moved));
    await page.goto(`${ORIGIN}${LANG_PATH.mn}`);
    await ready(page);
    const plain = await page.evaluate(() => [...document.querySelectorAll('.b-lang a')].map((a) => a.getAttribute('href')));
    check('[GA2] ?api= 없으면 링크는 빌드 그대로(../ · ../en/ · ./)', plain.join() === '../,../en/,./', plain.join());
    check('[GA2] 콘솔 오류 0 · 요청 실패 0', log.errors.length === 0 && log.failed.length === 0, [...log.errors, ...log.failed].slice(0, 3).join(' | '));
  } finally { await ctx.close(); }
}

화면시험({ 분: 14 }, async () => {
  let browser;
  try { browser = await pw.chromium.launch(BUNDLED ? {} : { channel: 'chrome' }); } catch (e) {
    console.log(`(설치된 Chrome을 열지 못해 번들 Chromium으로 연다: ${String(e.message).split('\n')[0]})`);
    browser = await pw.chromium.launch();
  }
  try {
    console.log(`브라우저 ${browser.version()} · ${PAGE}`);
    await desktop(browser);
    await robust(browser);
    await mobile(browser);
    await locales(browser);
    await localeGuards(browser);
  } finally { await 닫기(browser); server.close(); }
  const bad = results.filter((r) => !r.ok);
  console.log(`\n결과: ${results.length - bad.length}/${results.length} 통과 · 캡처 ${SHOTS}`);
  if (bad.length) process.exitCode = 1;
});
