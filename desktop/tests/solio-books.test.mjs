// 솔리오 「SYNK 서재」(renderer/solio-books.mjs · solio-books-view.mjs · src/solio-books.cjs). 자료는 모두 지어낸 것이다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { createSolioBooks as createModel, booksScene, booksRanked, booksCheckoutUrl, booksPlans, booksNotice, booksAccessCode, booksOrderId, booksDownloadUrl, won,
  BOOKS_COMMON, BOOKS_LEAD_BUY, BOOKS_LEAD_OWNED, BOOKS_CONSENT, BOOKS_TITLE, BOOKS_ENTRY, BOOKS_CLAIM_LINK, BOOKS_METHODS, BOOKS_PLANS } from '../renderer/solio-books.mjs';
import { mountSolioBooks } from '../renderer/solio-books-view.mjs';

const require = createRequire(import.meta.url);
const books = require('../src/solio-books.cjs');
const { createSolioBooks: createService, orderInput, claimInput, safeLink, checkoutLink } = books;
const ALICE = '11111111-1111-4111-8111-111111111111', BOB = '22222222-2222-4222-8222-222222222222';
const R = n => 'aaaaaaaa-aaaa-4aaa-8aaa-' + String(n).padStart(12, '0');
const source = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const TOKEN = 'eyJrIjoicGRmIn0.' + 'ab'.repeat(32);
const KIT = 'eyJrIjoia2l0In0.' + 'cd'.repeat(32);
const ORDER = 'SYNK-202612-ABCD23';
const CODE = 'SYNK-AB23-CD45';
const CATALOG = [{ bookId: 'ai-manual-v1', title: BOOKS_TITLE, plans: [
  { productId: 'ai-manual-12w', price: 39000, supplyPrice: 35455, vat: 3545 }, { productId: 'ai-manual-24w', price: 59000, supplyPrice: 53636, vat: 5364 }] }];
const OWNED = { orderId: ORDER, bookId: 'ai-manual-v1', productId: 'ai-manual-24w', weeks: 24, grantedAt: '2026-12-07T00:00:00.000Z', paidAt: '2026-12-07T00:00:00.000Z',
  updatesUntil: '2027-05-24T00:00:00.000Z', updatesActive: true, webbookUrl: 'https://synk.im/ai/manual/', downloads: { pdf: TOKEN, kit: KIT, expiresAt: '2027-01-06T00:00:00.000Z' } };

/* ── 본체(main) ── */
function service({ respond = () => ({ status: 200, body: { version: 1, mode: 'preorder_ready', catalog: CATALOG, owned: [], pendingOrders: [] } }), who = { id: ALICE, generation: 1 }, token = 'tok-123', ...rest } = {}) {
  const calls = [], opened = [];
  let login = who;
  const s = createService({
    current: () => login, getAccessToken: async () => (typeof token === 'function' ? token() : token), openExternal: async url => { opened.push(url); },
    fetcher: async (url, init) => { calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null }); const r = await respond(init, url); return { ok: r.status >= 200 && r.status < 300, status: r.status, text: async () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body)) }; },
    ...rest,
  });
  return { s, calls, opened, setLogin: v => { login = v; } };
}
const good = { productId: 'ai-manual-12w', paymentMethod: 'kakaopay', email: ' Reader@Example.com ', consentAccepted: true, requestId: R(1), account: ALICE };

test('서재 읽기: 고정 주소에 Bearer로만 묻고, 쿠키를 싣지 않고 이동을 따르지 않으며, 정해진 칸만 건넨다', async () => {
  const { s, calls } = service({ respond: () => ({ status: 200, body: { version: 1, mode: 'pg_live', pg: { mode: 'pg_live', storeId: 'store-x', secret: 'no' }, catalog: CATALOG,
    owned: [{ ...OWNED, email: 'leak@example.com', webbookUrl: 'https://evil.example/' }, { bookId: 'other', orderId: ORDER }], pendingOrders: [{ orderId: 'bad' }], extra: 'x' } }) });
  const snap = await s.snapshot();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://workspace.synk.im/api/native/solio/library');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.credentials, 'omit');
  assert.equal(calls[0].init.redirect, 'error');
  assert.ok(calls[0].init.signal);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok-123');
  assert.equal(snap.ok, true);
  assert.equal(snap.account, ALICE);
  assert.equal(snap.mode, 'pg_live');
  assert.deepEqual(snap.pg, { mode: 'pg_live' });
  assert.equal(snap.owned.length, 1);
  assert.equal(snap.owned[0].webbookUrl, 'https://synk.im/ai/manual/', '허용 밖 주소는 정한 웹북 주소로 바꾼다');
  assert.equal(snap.pendingOrders.length, 0);
  assert.doesNotMatch(JSON.stringify(snap), /leak@|evil|secret|extra|tok-123/);
  assert.deepEqual(snap.catalog[0].plans.map(p => p.price), [39000, 59000]);
});

test('서재 읽기: 서버에 닿지 못해도 정가표(39,000원 / 59,000원)와 offline을 돌려주고, 로그인이 없으면 까닭을 말한다', async () => {
  const off = service({ respond: () => { throw new Error('offline'); } });
  const a = await off.s.snapshot();
  assert.equal(a.offline, true);
  assert.equal(a.account, ALICE);
  assert.deepEqual(a.catalog[0].plans.map(p => [p.productId, p.price]), [['ai-manual-12w', 39000], ['ai-manual-24w', 59000]]);
  const down = service({ respond: () => ({ status: 503, body: { error: { code: 'TEMPORARY_UNAVAILABLE' } } }) });
  assert.equal((await down.s.snapshot()).offline, true);
  const out = service({ who: null, token: () => { throw new Error('none'); } });
  const b = await out.s.snapshot();
  assert.equal(b.ok, false);
  assert.equal(b.code, 'SIGN_IN_REQUIRED');
  assert.equal(b.catalog[0].plans[0].price, 39000);
  assert.equal(out.calls.length, 0);
  const denied = service({ respond: () => ({ status: 401, body: { error: { code: 'AUTH_REQUIRED' } } }) });
  assert.equal((await denied.s.snapshot()).code, 'LOGIN');
});

test('주문 입력은 정해진 칸만 다시 만들고, 금액은 받지 않는다', () => {
  const v = orderInput({ ...good, amount: 1, price: 1 });
  assert.deepEqual(v, { productId: 'ai-manual-12w', paymentMethod: 'kakaopay', email: 'reader@example.com', receiptType: 'cash', receiptNumber: '', consentAccepted: true, requestId: R(1), account: ALICE });
  for (const bad of [null, [], {}, { ...good, productId: 'ai-manual-99w' }, { ...good, paymentMethod: 'paypal' }, { ...good, email: 'no-at' }, { ...good, email: 'a@b' },
    { ...good, consentAccepted: 'true' }, { ...good, consentAccepted: false }, { ...good, requestId: 'x' }, { ...good, account: 'me' }, { ...good, receiptType: 'none', receiptNumber: '123' },
    { ...good, receiptNumber: 'abc' }, { ...good, email: 'a\n@example.com' }]) assert.equal(orderInput(bad), null, JSON.stringify(bad));
  for (const m of ['card', 'tosspay', 'kakaopay', 'naverpay', 'transfer']) assert.ok(orderInput({ ...good, paymentMethod: m }));
});

test('주문: 서버 주소로 정해진 칸과 source solio-app만 보낸다. 예약 접수면 결제창을 열지 않는다', async () => {
  const { s, calls, opened } = service({ respond: () => ({ status: 201, body: { version: 1, order: { orderId: ORDER, status: 'RESERVED', productId: 'ai-manual-12w', amount: 39000, supplyPrice: 35455, vat: 3545,
    paymentMethod: 'kakaopay', mode: 'preorder_ready', webbookUrl: 'https://synk.im/ai/manual/', secretThing: 'x' }, receiptToken: 'rcpt_TOKEN-1234', duplicate: false } }) });
  const res = await s.createOrder(good);
  assert.equal(calls[0].url, 'https://workspace.synk.im/api/store/orders');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.credentials, 'omit');
  assert.equal(calls[0].init.redirect, 'error');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok-123');
  assert.deepEqual(calls[0].body, { bookId: 'ai-manual-v1', productId: 'ai-manual-12w', paymentMethod: 'kakaopay', email: 'reader@example.com', receiptType: 'cash', receiptNumber: '',
    consentAccepted: true, source: 'solio-app', requestId: R(1) });
  assert.equal(res.ok, true);
  assert.equal(res.mode, 'preorder_ready');
  assert.equal(res.order.orderId, ORDER);
  assert.equal(res.receiptToken, 'rcpt_TOKEN-1234');
  assert.equal(res.checkoutUrl, null);
  assert.equal(opened.length, 0);
  assert.ok(!('secretThing' in res.order));
});

test('주문: 실결제가 열려 있으면 검증된 synk.im/ai/book 결제창 주소만 브라우저로 연다', async () => {
  const { s, opened } = service({ respond: () => ({ status: 201, body: { version: 1, order: { orderId: ORDER, status: 'PENDING_PAYMENT', productId: 'ai-manual-24w', amount: 59000, mode: 'pg_live' }, receiptToken: 'rcpt.abc' } }) });
  const res = await s.createOrder({ ...good, productId: 'ai-manual-24w' });
  assert.equal(res.mode, 'pg_live');
  assert.equal(res.checkoutUrl, `https://synk.im/ai/book/?orderId=${ORDER}#receipt=rcpt.abc`);
  assert.deepEqual(opened, [res.checkoutUrl]);
  assert.equal(res.opened, true);
  assert.equal(checkoutLink('SYNK-1', 'x'), null);
  assert.equal(checkoutLink(ORDER, 'bad token with space'), `https://synk.im/ai/book/?orderId=${ORDER}`);
});

test('주문: 꼴이 틀리면 묻지 않고, 화면의 계정이 지금 로그인과 다르거나 토큰을 받는 사이 바뀌면 보내지 않는다', async () => {
  const a = service();
  assert.equal((await a.s.createOrder({ ...good, consentAccepted: false })).code, 'VALUE');
  assert.equal((await a.s.createOrder({ ...good, account: BOB })).code, 'ACCOUNT_CHANGED');
  assert.equal(a.calls.length, 0);
  let n = 0;
  const b = service({ token: () => { n += 1; if (n === 1) b.setLogin({ id: ALICE, generation: 2 }); return 'tok'; } });
  assert.equal((await b.s.createOrder(good)).code, 'ACCOUNT_CHANGED');
  assert.equal(b.calls.length, 0);
  for (const bad of ['', 'has space', 'x'.repeat(16385), 42]) {
    const c = service({ token: bad });
    assert.equal((await c.s.createOrder(good)).code, 'LOGIN', String(bad).slice(0, 10));
    assert.equal(c.calls.length, 0);
  }
  const d = service({ who: null, token: () => { throw new Error('none'); } });
  assert.equal((await d.s.createOrder(good)).code, 'LOGIN');
});

test('주문: 서버의 정해진 실패를 앱의 까닭으로 바꾸고, 누르는 사이 또 부르면 한 번만 나간다', async () => {
  const cases = [[400, 'INVALID_EMAIL', 'EMAIL'], [400, 'CONSENT_REQUIRED', 'CONSENT'], [409, 'REQUEST_CONFLICT', 'CONFLICT'], [429, 'RATE_LIMITED', 'RATE_LIMITED'],
    [401, 'AUTH_REQUIRED', 'LOGIN'], [500, 'WHAT', 'NETWORK'], [200, 'x', 'NETWORK']];
  for (const [status, code, want] of cases) {
    const { s } = service({ respond: () => ({ status, body: status === 200 ? 'not json' : { error: { code, message: '<원문>' } } }) });
    const res = await s.createOrder(good);
    assert.deepEqual(res, { ok: false, code: want }, code);
  }
  let release;
  const slow = service({ respond: () => new Promise(r => { release = () => r({ status: 201, body: { version: 1, order: { orderId: ORDER, status: 'RESERVED', productId: 'ai-manual-12w' } } }); }) });
  const first = slow.s.createOrder(good);
  await new Promise(r => setTimeout(r, 5));
  assert.equal((await slow.s.createOrder(good)).code, 'BUSY');
  release();
  assert.equal((await first).ok, true);
  assert.equal(slow.calls.length, 1);
});

test('홈페이지 주문 연결: 주문번호와 전용 웹북 비밀번호를 고른 꼴로 보내고, 성공하면 보유 줄을 돌려준다', async () => {
  assert.deepEqual(claimInput({ orderId: ' synk-202612-abcd23 ', accessCode: 'synk ab23 cd45', account: ALICE, extra: 1 }), { orderId: ORDER, accessCode: CODE, account: ALICE });
  for (const bad of [{ orderId: 'X', accessCode: CODE, account: ALICE }, { orderId: ORDER, accessCode: 'ABCD', account: ALICE }, { orderId: ORDER, accessCode: CODE, account: 'x' }]) assert.equal(claimInput(bad), null);
  const { s, calls } = service({ respond: () => ({ status: 200, body: { version: 1, orderId: ORDER, duplicate: false, owned: OWNED } }) });
  const res = await s.claimOrder({ orderId: ORDER.toLowerCase(), accessCode: 'SYNKAB23CD45', account: ALICE });
  assert.equal(calls[0].url, 'https://workspace.synk.im/api/native/solio/library/claim');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.credentials, 'omit');
  assert.deepEqual(calls[0].body, { orderId: ORDER, accessCode: CODE });
  assert.equal(res.ok, true);
  assert.equal(res.owned.weeks, 24);
  assert.equal((await s.claimOrder({ orderId: 'nope', accessCode: CODE, account: ALICE })).code, 'CODE');
  for (const [status, code, want] of [[400, 'INVALID_CODE', 'CODE'], [409, 'ALREADY_CLAIMED', 'ALREADY_CLAIMED']]) {
    const x = service({ respond: () => ({ status, body: { error: { code } } }) });
    assert.equal((await x.s.claimOrder({ orderId: ORDER, accessCode: CODE, account: ALICE })).code, want);
  }
  assert.equal((await service().s.claimOrder({ orderId: ORDER, accessCode: CODE, account: BOB })).code, 'ACCOUNT_CHANGED');
});

test('주소 열기: synk.im · workspace.synk.im의 https만, 정해진 종류로만 연다', async () => {
  const { s, opened } = service();
  for (const ok of ['https://synk.im/ai/manual/', 'https://workspace.synk.im/api/store/downloads/pdf?token=x', 'https://synk.im/ai/book/?orderId=' + ORDER])
    assert.deepEqual(await s.openLink('webbook', ok), { ok: true }, ok);
  for (const bad of ['http://synk.im/ai/manual/', 'https://evil.example/', 'https://synk.im.evil.example/', 'https://user:pw@synk.im/', 'https://synk.im:8443/', 'javascript:alert(1)',
    'file:///C:/x', 'https://www.synk.im/', 'https://synk.im/a b', 'https://synk.im\\@evil.example/', 42, null])
    assert.equal((await s.openLink('webbook', bad)).code, 'VALUE', String(bad));
  assert.equal((await s.openLink('shell', 'https://synk.im/')).code, 'VALUE');
  assert.equal(opened.length, 3);
  assert.equal(safeLink('https://SYNK.IM/ai/'), 'https://synk.im/ai/');
});

/* ── 화면 모델 ── */
function model({ snap = { ok: true, account: ALICE, mode: 'preorder_ready', catalog: CATALOG, owned: [], pendingOrders: [] }, order = null, claim = null, copied = true } = {}) {
  const sent = { orders: [], claims: [], links: [], copies: [] };
  const api = {
    snapshot: async () => (typeof snap === 'function' ? snap() : snap),
    createOrder: async input => { sent.orders.push(input); return typeof order === 'function' ? order(input) : order ?? { ok: true, mode: 'preorder_ready', order: { orderId: ORDER, status: 'RESERVED', productId: input.productId, amount: input.productId === 'ai-manual-24w' ? 59000 : 39000, paymentMethod: input.paymentMethod } }; },
    claimOrder: async input => { sent.claims.push(input); return typeof claim === 'function' ? claim(input) : claim ?? { ok: true, orderId: ORDER, owned: OWNED }; },
    openLink: async (kind, url) => { sent.links.push([kind, url]); return { ok: true }; },
  };
  let n = 0, paints = 0;
  const m = createModel({ api, copy: async text => { sent.copies.push(text); return copied; }, uuid: () => R(++n), changed: () => { paints += 1; } });
  return { m, api, sent, paints: () => paints };
}

test('미보유 결제 화면: 확정 문구 · 구성 두 칸 · 결제 수단 다섯 · 공급가액과 부가세 · 동의 두 줄 · 흰 알약 하나', async () => {
  const { m } = model();
  await m.open();
  const sc = m.scene();
  assert.equal(sc.view, 'buy');
  assert.equal(sc.meta, 'SYNK 서재');
  assert.equal(sc.title, '실전 AI & 바이브 코딩 매뉴얼');
  assert.equal(sc.lead, '결제하면 이 서재에서 바로 열립니다. 개정 1.3판 정식 출시.');
  assert.equal(sc.common, '공통 포함: 84쪽 전자책 PDF, 바로 쓰는 AI 작업 폴더 11종');
  assert.deepEqual(sc.plans.map(p => [p.name, p.sub, p.price, p.on]), [
    ['12주 주간 업데이트 포함', '매주 월요일 AI 도구 추천 웹북 12주간 열람', '39,000원', true],
    ['24주 주간 업데이트 포함', '매주 월요일 AI 도구 추천 웹북 24주간 열람 (12주 추가, 19,000원 절약)', '59,000원', false]]);
  assert.deepEqual(sc.methods.map(x => x.label), ['신용·체크카드', '토스페이', '카카오페이', '네이버페이', '계좌이체']);
  assert.deepEqual(sc.sum.map(r => [r.k, r.v]), [['공급가액', '35,455원'], ['부가세', '3,545원'], ['합계', '39,000원']]);
  assert.deepEqual(sc.consent.lines, ['PDF를 내려받거나 전용 웹북 비밀번호로 로그인하면 환불이 제한됩니다.', '결제와 발송을 위한 개인정보 수집에 동의합니다.']);
  assert.equal(sc.main.label, '39,000원 주문 예약하기');
  assert.equal(sc.claimLink.label, '홈페이지에서 이미 구매하셨나요? 주문번호로 서재 연결');
  m.setPlan('ai-manual-24w');
  assert.deepEqual(m.scene().sum.map(r => r.v), ['53,636원', '5,364원', '59,000원']);
  assert.equal(m.scene().main.label, '59,000원 주문 예약하기');
  m.setMethod('tosspay');
  assert.equal(m.scene().methods.find(x => x.on).id, 'tosspay');
  m.setMethod('paypal'); m.setPlan('nope');
  assert.equal(m.scene().methods.find(x => x.on).id, 'tosspay');
  const live = model({ snap: { ok: true, account: ALICE, mode: 'pg_live', catalog: CATALOG, owned: [] } });
  await live.m.open();
  assert.equal(live.m.scene().main.label, '39,000원 결제하기');
});

test('주문: 이메일과 동의 없이는 보내지 않고, 보내는 값은 상품 번호 · 수단 · 이메일 · 동의 · 번호 · 계정뿐이며 영수증으로 넘어간다', async () => {
  const { m, sent } = model();
  await m.open();
  assert.equal(await m.order(), false);
  assert.equal(m.scene().notice, booksNotice('EMAIL'));
  m.setEmail('reader@example.com');
  assert.equal(await m.order(), false);
  assert.equal(m.scene().notice, booksNotice('CONSENT'));
  assert.equal(m.scene().alert, true);
  m.setConsent(true);
  m.setPlan('ai-manual-24w'); m.setMethod('naverpay');
  assert.equal(await m.order(), true);
  assert.deepEqual(sent.orders, [{ productId: 'ai-manual-24w', paymentMethod: 'naverpay', email: 'reader@example.com', receiptType: 'cash', receiptNumber: '', consentAccepted: true, requestId: R(1), account: ALICE }]);
  const sc = m.scene();
  assert.equal(sc.view, 'receipt');
  assert.equal(sc.say, '주문 접수');
  assert.deepEqual(sc.facts.map(f => [f.k, f.v]), [['주문번호', ORDER], ['구성', '24주 주간 업데이트 포함'], ['금액', '59,000원'], ['결제 수단', '네이버페이']]);
  assert.equal(sc.copy, null, '결제 전에는 비밀번호가 없다');
  assert.equal(sc.main.label, '닫기');
});

test('주문: 실패하면 같은 번호로 다시 보내고, 값을 고치면 새 번호다. 결제가 끝난 영수증은 비밀번호 복사와 서재로 이어진다', async () => {
  let answer = { ok: false, code: 'NETWORK' };
  const { m, sent } = model({ order: () => answer });
  await m.open();
  m.setEmail('reader@example.com'); m.setConsent(true);
  assert.equal(await m.order(), false);
  assert.equal(m.scene().notice, booksNotice('NETWORK'));
  await m.order();
  assert.equal(sent.orders[0].requestId, sent.orders[1].requestId);
  m.setMethod('card'); m.setMethod('transfer');
  await m.order();
  assert.notEqual(sent.orders[2].requestId, sent.orders[1].requestId);
  answer = { ok: true, mode: 'pg_live', opened: true, order: { orderId: ORDER, status: 'PAID', productId: 'ai-manual-12w', amount: 39000, paymentMethod: 'transfer', accessCode: CODE, downloads: { pdf: TOKEN, kit: KIT } } };
  assert.equal(await m.order(), true);
  let sc = m.scene();
  assert.equal(sc.say, '결제 완료');
  assert.equal(sc.facts.at(-1).v, CODE);
  assert.equal(sc.copy.label, '전용 웹북 비밀번호 복사');
  assert.equal(sc.notice, booksNotice('CHECKOUT_OPENED'));
  m.go('shelf');
  sc = m.scene();
  assert.equal(sc.view, 'owned', '결제가 끝난 주문은 서재에 곧장 오른다');
  assert.deepEqual(sc.badges, ['12주']);
});

test('보유 서재: 배지와 네 가지 여는 줄. 웹북 · 내려받기는 정해진 주소로만, 비밀번호는 클립보드로', async () => {
  const { m, sent } = model({ snap: { ok: true, account: ALICE, mode: 'preorder_ready', catalog: CATALOG, owned: [{ ...OWNED, productId: 'ai-manual-12w', weeks: 12, orderId: 'SYNK-202612-ZZZZ22' }, { ...OWNED, accessCode: CODE }] } });
  await m.open();
  const sc = m.scene();
  assert.equal(sc.view, 'owned');
  assert.equal(sc.lead, '전자책 PDF, 바로 쓰는 작업 폴더 11종, 매주 갱신되는 웹북을 이 자리에서 엽니다.');
  assert.deepEqual(sc.badges, ['12주', '24주']);
  assert.deepEqual(sc.acts.map(a => a.label), ['독자 웹북 열기', '전용 웹북 비밀번호 복사', '전자책 PDF 내려받기', '작업 폴더 11종 내려받기']);
  await m.act('open-webbook'); await m.act('download-pdf'); await m.act('download-kit');
  assert.deepEqual(sent.links, [['webbook', 'https://synk.im/ai/manual/'], ['pdf', booksDownloadUrl('pdf', TOKEN)], ['kit', booksDownloadUrl('kit', KIT)]]);
  assert.ok(sent.links.every(([, u]) => u.startsWith('https://synk.im/') || u.startsWith('https://workspace.synk.im/')));
  assert.equal(await m.act('copy-code'), true);
  assert.deepEqual(sent.copies, [CODE]);
  assert.equal(m.scene().notice, booksNotice('COPIED'));
  assert.equal(booksDownloadUrl('pdf', 'bad token'), null);
  assert.equal(booksDownloadUrl('exe', TOKEN), null);
  const none = model({ snap: { ok: true, account: ALICE, owned: [{ ...OWNED, downloads: null }] } });
  await none.m.open();
  assert.equal(await none.m.act('copy-code'), false);
  assert.equal(none.m.scene().notice, booksNotice('NO_CODE'));
  assert.equal(await none.m.act('download-pdf'), false);
  assert.equal(none.m.scene().notice, booksNotice('NO_DOWNLOAD'));
});

test('웹 주문 연결: 꼴이 틀리면 묻지 않고, 연결되면 곧바로 보유 서재로 바뀐다', async () => {
  const { m, sent } = model();
  await m.open();
  m.go('claim');
  assert.equal(m.scene().view, 'claim');
  assert.deepEqual(m.scene().fields.map(f => f.label), ['주문번호', '전용 웹북 비밀번호']);
  assert.equal(m.scene().main.label, '서재에 연결하기');
  m.setClaim('claimId', 'SYNK-1'); m.setClaim('claimCode', CODE);
  assert.equal(await m.claim(), false);
  assert.equal(m.scene().notice, booksNotice('CODE'));
  assert.equal(sent.claims.length, 0);
  m.setClaim('claimId', ORDER.toLowerCase()); m.setClaim('claimCode', 'synk ab23 cd45');
  assert.equal(await m.claim(), true);
  assert.deepEqual(sent.claims, [{ orderId: ORDER, accessCode: CODE, account: ALICE }]);
  const sc = m.scene();
  assert.equal(sc.view, 'owned');
  assert.deepEqual(sc.badges, ['24주']);
  assert.equal(sc.notice, booksNotice('CLAIMED'));
  assert.equal(sc.acts.find(a => a.id === 'copy-code').ready, true, '방금 넣은 비밀번호는 창이 열린 동안 복사할 수 있다');
  const no = model({ claim: { ok: false, code: 'ALREADY_CLAIMED' } });
  await no.m.open(); no.m.go('claim'); no.m.setClaim('claimId', ORDER); no.m.setClaim('claimCode', CODE);
  assert.equal(await no.m.claim(), false);
  assert.equal(no.m.scene().notice, booksNotice('ALREADY_CLAIMED'));
});

test('오프라인 · 다리 없음 · 늦은 답: 창은 서고 정가표와 까닭을 말하며, 닫은 뒤 온 답은 버린다', async () => {
  const off = model({ snap: { ok: true, offline: true, code: 'NETWORK', account: ALICE, catalog: null, owned: [] } });
  await off.m.open();
  assert.equal(off.m.scene().view, 'buy');
  assert.match(off.m.scene().notice, /불러오지 못했습니다/);
  assert.deepEqual(off.m.scene().plans.map(p => p.price), ['39,000원', '59,000원']);
  const bare = createModel({ api: null });
  await bare.open();
  assert.equal(bare.scene().notice, booksNotice('CLOSED'));
  let release;
  const late = model({ snap: () => new Promise(r => { release = () => r({ ok: true, account: ALICE, owned: [OWNED] }); }) });
  const loading = late.m.open();
  assert.equal(late.m.scene().loading, true);
  late.m.setEmail('early@example.com');
  assert.equal(late.m.state().email, 'early@example.com', '읽는 동안 적은 이메일도 받는다');
  assert.equal(await late.m.order(), false, '읽기 전에는 주문이 나가지 않는다');
  assert.equal(late.sent.orders.length, 0);
  late.m.close();
  release(); await loading;
  assert.equal(late.m.isOpen(), false);
  assert.deepEqual(booksPlans({ catalog: [{ bookId: 'ai-manual-v1', plans: [{ productId: 'ai-manual-12w', price: 1, supplyPrice: 5, vat: 5 }] }] }).map(p => p.price), [39000, 59000], '합이 맞지 않는 값은 정가로 둔다');
  assert.equal(won(39000), '39,000원');
  assert.equal(booksAccessCode('synkab23cd45'), CODE);
  assert.equal(booksOrderId(' ' + ORDER.toLowerCase()), ORDER);
});

test('화면 문구에 금칙어가 없다', () => {
  const words = ['웹북 코드', '웹북 입장 코드', '하네스', '판결', '스타터 킷', '(체험)', '시안', '—'];
  const texts = [source('renderer/solio-books.mjs'), source('renderer/solio-books-view.mjs'), source('renderer/solio-books.css')];
  for (const t of texts) for (const w of words) assert.ok(!t.includes(w), w);
  const scenes = JSON.stringify([BOOKS_COMMON, BOOKS_LEAD_BUY, BOOKS_LEAD_OWNED, BOOKS_CONSENT, BOOKS_CLAIM_LINK, BOOKS_PLANS, BOOKS_METHODS, BOOKS_ENTRY]);
  for (const w of words) assert.ok(!scenes.includes(w), w);
  for (const code of ['LOADING', 'OFFLINE', 'NETWORK', 'LOGIN', 'EMAIL', 'CONSENT', 'CODE', 'ALREADY_CLAIMED', 'COPIED', 'NO_CODE']) for (const w of words) assert.ok(!booksNotice(code).includes(w));
  assert.ok(!booksScene({ phase: 'ready', view: 'shelf', snap: null, productId: 'ai-manual-12w', method: 'card', email: '', consent: false, notice: '' }).consent.lines.some(l => /✓/.test(l)));
});

/* ── 다리(preload)와 본체 배선 ── */
test('다리(preload)는 네 가지만 얼려 건네고, 정해진 칸만 다시 만든다. 본체는 IPC 네 길을 서재 서비스로 잇는다', async () => {
  const preload = source('src/preload.cjs').replace(/\r\n/g, '\n'), at = preload.indexOf('  solioBooks:(()=>{'), end = preload.indexOf('\n  })(),', at) + 7;
  assert.ok(at > 0 && end > at);
  const sent = [];
  const bridge = vm.runInNewContext('({' + preload.slice(at, end) + '})', { Object, Promise, ipcRenderer: { invoke: (...args) => { sent.push(JSON.parse(JSON.stringify(args))); return Promise.resolve({ ok: true }); } } }).solioBooks;
  assert.ok(Object.isFrozen(bridge));
  assert.deepEqual(Object.keys(bridge), ['snapshot', 'createOrder', 'claimOrder', 'openLink']);
  await bridge.snapshot();
  await bridge.createOrder({ ...good, amount: 1, price: 0 });
  await bridge.claimOrder({ orderId: ORDER, accessCode: CODE, account: ALICE, extra: 1 });
  await bridge.openLink('webbook', 'https://synk.im/ai/manual/');
  assert.deepEqual(sent, [['synk:solio-books-snapshot'], ['synk:solio-books-order', { ...good, receiptType: 'cash', receiptNumber: '' }],
    ['synk:solio-books-claim', { orderId: ORDER, accessCode: CODE, account: ALICE }], ['synk:solio-books-open', 'webbook', 'https://synk.im/ai/manual/']]);
  for (const bad of [null, {}, { ...good, consentAccepted: 'yes' }, { ...good, email: 1 }]) assert.equal((await bridge.createOrder(bad)).code, 'VALUE');
  assert.equal((await bridge.claimOrder({ orderId: 1 })).code, 'CODE');
  assert.equal((await bridge.openLink('webbook', 'x'.repeat(3000))).code, 'VALUE');
  assert.equal(sent.length, 4);
  const main = source('src/main.cjs');
  assert.match(main, /const \{createSolioBooks\}=require\('\.\/solio-books\.cjs'\);/);
  assert.match(main, /'synk:solio-books-snapshot':\(\)=>solioBooksCall\(service=>service\.snapshot\(\)\)/);
  assert.match(main, /'synk:solio-books-order':input=>solioBooksCall\(service=>service\.createOrder\(input\)\)/);
  assert.match(main, /'synk:solio-books-claim':input=>solioBooksCall\(service=>service\.claimOrder\(input\)\)/);
  assert.match(main, /'synk:solio-books-open':\(kind,url\)=>solioBooksCall\(service=>service\.openLink\(kind,url\)\)/);
  assert.match(main, /createSolioBooks\(\{getAccessToken:\(\)=>auth\.getAccessToken\(\)/);
  assert.match(main, /function solioBooksCall\(work\)\{return runtime\.clientId!=='platform'\|\|smoke\?\{ok:false,code:'LAUNCHER_ONLY'\}/);
});

test('얼굴 화면 배선: 서재 길이 주어질 때만 「SYNK 서재」가 「피드백 · 문의」 옆에 서고, 창은 피드백과 같은 차례로 여닫는다', () => {
  const face = source('renderer/orb-face.mjs'), view = source('renderer/orb-face-view.mjs'), launcher = source('renderer/launcher.mjs'), html = source('renderer/index.html');
  assert.ok(face.includes("const shelf = shelfable(state) ? [{ action: 'books', label: 'SYNK 서재' }] : [];"));
  assert.ok(face.includes("...talk, ...shelf, { action: 'logout', label: '로그아웃' }"));
  assert.ok(face.includes("function shelfable(state) { return typeof options.solioBooks?.snapshot === 'function' && windowable(state); }"));
  assert.ok(face.includes("if (action === 'books') { openTalk('books'); return; }"));
  assert.ok(face.includes("view.closeBooks?.();"));
  assert.ok(view.includes("import { mountSolioBooks } from './solio-books-view.mjs';"));
  assert.ok(view.includes("sbView = mountSolioBooks({ doc, api: options.solioBooks, onClose: () => onAction('feedback-closed') });"));
  assert.ok(view.includes('closeBooks() { sbView?.close(); },'));
  assert.ok(view.includes('sbView?.dispose();'));
  assert.ok(launcher.includes('solioBooks:bridge?.solioBooks||null'));
  assert.ok(html.includes('<link rel="stylesheet" href="./solio-books.css">'));
  assert.ok(fs.statSync(new URL('../renderer/assets/book_obsidian.webp', import.meta.url)).size > 40000);
  const css = source('renderer/solio-books.css');
  for (const c of ['#000000', '#0A0A0B', '#F96859', '#242428', '#1A1A1E', 'border-radius:999px', 'border-radius:8px']) assert.ok(css.includes(c), c);
});

/* ── 창(<dialog>) ── 가벼운 가짜 DOM */
function fakeDom() {
  const camel = k => k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  const kebab = k => k.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
  const match = (el, sel) => {
    const m = sel.match(/^([a-z]+)?(?:\.([\w-]+))?(?:\[([\w-]+)(?:="([^"]*)")?\])?$/);
    if (!m) return false;
    const [, tag, cls, attr, val] = m;
    if (tag && el.tagName !== tag.toUpperCase()) return false;
    if (cls && !el.className.split(/\s+/).includes(cls)) return false;
    if (attr && (!el.attrs.has(attr) || (val !== undefined && el.attrs.get(attr) !== val))) return false;
    return !!(tag || cls || attr);
  };
  class El {
    constructor(tag) { this.tagName = tag.toUpperCase(); this.attrs = new Map(); this.children = []; this.parentNode = null; this.className = ''; this._text = ''; this.listeners = {}; this.value = ''; this.checked = false; this.readOnly = false; this.disabled = false; this.open = false; this.nodeType = 1;
      const self = this;
      this.dataset = new Proxy({}, { get: (_, k) => self.attrs.get('data-' + kebab(String(k))), set: (_, k, v) => { self.attrs.set('data-' + kebab(String(k)), String(v)); return true; }, has: (_, k) => self.attrs.has('data-' + kebab(String(k))) });
      this.classList = { add: c => { if (!self.className.split(' ').includes(c)) self.className = (self.className + ' ' + c).trim(); }, toggle: (c, on) => { const list = self.className.split(' ').filter(x => x && x !== c); if (on) list.push(c); self.className = list.join(' '); }, contains: c => self.className.split(' ').includes(c) };
      this.style = {};
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    removeAttribute(k) { this.attrs.delete(k); }
    toggleAttribute(k, on) { if (on) this.attrs.set(k, ''); else this.attrs.delete(k); }
    append(...kids) { for (const k of kids) { const node = typeof k === 'string' ? doc.createTextNode(k) : k; node.parentNode?.children && (node.parentNode.children = node.parentNode.children.filter(x => x !== node)); node.parentNode = this; this.children.push(node); } }
    replaceChildren(...kids) { for (const c of this.children) c.parentNode = null; this.children = []; this.append(...kids); }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(x => x !== this); this.parentNode = null; }
    get textContent() { return this.children.length ? this.children.map(c => c.textContent).join('') : this._text; }
    set textContent(v) { this.children = []; this._text = String(v); }
    get isConnected() { let n = this; while (n) { if (n === doc.body) return true; n = n.parentNode; } return false; }
    all() { const out = []; for (const c of this.children) if (c.nodeType === 1) { out.push(c, ...c.all()); } return out; }
    querySelectorAll(sel) { return sel.includes(' ') ? [] : this.all().filter(e => match(e, sel)); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    closest(sel) { let n = this; while (n && n.nodeType === 1) { if (match(n, sel)) return n; n = n.parentNode; } return null; }
    matches(sel) { return match(this, sel); }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter(f => f !== fn); }
    focus() { doc.activeElement = this; }
    showModal() { this.open = true; }
    close() { this.open = false; }
    get offsetWidth() { return 0; }
  }
  const doc = {
    createElement: tag => new El(tag),
    createTextNode: t => ({ nodeType: 3, textContent: String(t), parentNode: null }),
    activeElement: null,
    defaultView: { navigator: {} },
  };
  doc.body = new El('body'); doc.activeElement = doc.body;
  doc.querySelectorAll = sel => doc.body.querySelectorAll(sel);
  doc.querySelector = sel => doc.body.querySelector(sel);
  const fire = (el, type, extra = {}) => { let n = el; const e = { target: el, preventDefault() { this.prevented = true; }, ...extra }; while (n) { for (const fn of n.listeners?.[type] || []) fn(e); n = n.parentNode; } return e; };
  return { doc, fire };
}
const tick = () => new Promise(r => setTimeout(r, 0));

test('창: body에 data-solio-books 대화상자로 서고, 고르기 · 이메일 · 동의 · 주문 · Esc가 장면을 따라간다', async () => {
  const { doc, fire } = fakeDom();
  const sent = [];
  let closed = 0;
  const api = { snapshot: async () => ({ ok: true, account: ALICE, mode: 'pg_live', catalog: CATALOG, owned: [] }),
    createOrder: async input => { sent.push(input); return { ok: true, mode: 'pg_live', opened: true, order: { orderId: ORDER, status: 'PENDING_PAYMENT', productId: input.productId, amount: 59000, paymentMethod: input.paymentMethod } }; },
    claimOrder: async () => ({ ok: false, code: 'CODE' }), openLink: async () => ({ ok: true }) };
  const v = mountSolioBooks({ doc, api, uuid: () => R(7), onClose: () => { closed += 1; } });
  assert.equal(v.open(), true);
  const dialog = doc.querySelector('dialog');
  assert.ok(dialog && dialog.className === 'sb' && dialog.attrs.has('data-solio-books'));
  assert.equal(dialog.open, true);
  assert.equal(dialog.querySelector('img').getAttribute('src'), './assets/book_obsidian.webp');
  await tick();
  assert.equal(dialog.dataset.view, 'buy');
  const $ = s => dialog.querySelector(s);
  assert.equal($('[data-sb-head]').textContent, '실전 AI & 바이브 코딩 매뉴얼');
  assert.equal($('[data-sb-main]').textContent, '39,000원 결제하기');
  assert.equal(dialog.querySelectorAll('[data-sb-method]').length, 5);
  assert.equal(dialog.querySelectorAll('.sb-pay').length, 1, '꽉 찬 단추는 하나');
  fire($('[data-sb-plan="ai-manual-24w"]'), 'click');
  assert.equal($('[data-sb-plan="ai-manual-24w"]').getAttribute('aria-pressed'), 'true');
  assert.equal($('[data-sb-main]').textContent, '59,000원 결제하기');
  assert.equal([...dialog.querySelectorAll('[data-sb-v]')].find(x => x.dataset.sbV === '부가세').textContent, '5,364원');
  fire($('[data-sb-method="kakaopay"]'), 'click');
  const email = $('[data-sb-email]');
  const kept = email;
  email.value = 'reader@example.com'; fire(email, 'input');
  assert.equal($('[data-sb-email]'), kept, '글 칸은 다시 그리지 않는다');
  fire($('[data-sb-main]'), 'click'); await tick();
  assert.match($('[data-sb-notice]').textContent, /동의/);
  const box = $('[data-sb-consent]'); box.checked = true; fire(box, 'change');
  fire($('[data-sb-main]'), 'click'); await tick(); await tick();
  assert.deepEqual(sent, [{ productId: 'ai-manual-24w', paymentMethod: 'kakaopay', email: 'reader@example.com', receiptType: 'cash', receiptNumber: '', consentAccepted: true, requestId: R(7), account: ALICE }]);
  assert.equal(dialog.dataset.view, 'receipt');
  assert.equal($('[data-sb-head]').textContent, '주문 접수');
  assert.match($('[data-sb-notice]').textContent, /브라우저에서 결제창을 열었습니다/);
  const esc = fire(dialog, 'cancel');
  assert.equal(esc.prevented, true);
  assert.equal(dialog.open, false);
  assert.equal(closed, 1);
  assert.equal(v.isOpen(), false);
  v.dispose();
  assert.equal(doc.querySelector('dialog'), null);
});

test('창: 보유 서재의 여는 줄과 주문 연결 화면이 그려지고, 다른 계정으로 바뀌면 닫힌다', async () => {
  const { doc, fire } = fakeDom();
  const links = [], claims = [];
  const api = { snapshot: async () => ({ ok: true, account: ALICE, catalog: CATALOG, owned: [] }), createOrder: async () => ({ ok: false }),
    claimOrder: async input => { claims.push(input); return { ok: true, orderId: ORDER, owned: OWNED }; }, openLink: async (k, u) => { links.push([k, u]); return { ok: true }; } };
  const v = mountSolioBooks({ doc, api, copy: async () => true });
  v.open(); await tick();
  const dialog = doc.querySelector('dialog'), $ = s => dialog.querySelector(s);
  fire($('[data-sb="to-claim"]'), 'click');
  assert.equal(dialog.dataset.view, 'claim');
  const [id, code] = dialog.querySelectorAll('[data-sb-claim]');
  id.value = ORDER; fire(id, 'input'); code.value = CODE; fire(code, 'input');
  fire($('[data-sb-main]'), 'click'); await tick(); await tick();
  assert.deepEqual(claims, [{ orderId: ORDER, accessCode: CODE, account: ALICE }]);
  assert.equal(dialog.dataset.view, 'owned');
  assert.deepEqual(dialog.querySelectorAll('.sb-badge').map(b => b.textContent), ['24주']);
  assert.deepEqual(dialog.querySelectorAll('[data-sb-act]').map(b => b.textContent), ['독자 웹북 열기', '전용 웹북 비밀번호 복사', '전자책 PDF 내려받기', '작업 폴더 11종 내려받기']);
  fire($('[data-sb-act="open-webbook"]'), 'click'); await tick();
  assert.deepEqual(links, [['webbook', 'https://synk.im/ai/manual/']]);
  fire($('[data-sb-act="copy-code"]'), 'click'); await tick();
  assert.equal($('[data-sb-notice]').textContent, booksNotice('COPIED'));
  v.sync(ALICE);
  assert.equal(v.isOpen(), true);
  v.sync(BOB);
  assert.equal(v.isOpen(), false);
});

/* ── 교차 검수(ai-book-checkout-20261207) 회귀 ── */
const ORDER2 = 'SYNK-202612-ZZZZ99', CODE2 = 'SYNK-ZZ99-YY88';
const TOKEN2 = 'eyJrIjoibmV3In0.' + 'ef'.repeat(32), KIT2 = 'eyJrIjoia2l0MiJ9.' + '12'.repeat(32);
function winDom() {
  const d = fakeDom(), listeners = {};
  d.doc.defaultView = { navigator: {}, addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn); }, removeEventListener: (t, fn) => { listeners[t] = (listeners[t] || []).filter(f => f !== fn); } };
  d.focusWin = () => { for (const fn of listeners.focus || []) fn({}); };
  d.listeners = listeners;
  return d;
}

test('A3: 오프라인 정가표 화면에서는 주문 · 연결이 막히고, 다시 불러오기로 서버 값을 읽으면 풀린다', async () => {
  let online = false;
  const t = model({ snap: () => (online ? { ok: true, account: ALICE, mode: 'pg_live', catalog: CATALOG, owned: [], pendingOrders: [] } : { ok: true, offline: true, code: 'NETWORK', account: ALICE, owned: [] }) });
  await t.m.open();
  let sc = t.m.scene();
  assert.equal(sc.offline, true);
  assert.equal(sc.main.off, true, '주문 단추가 꺼진다');
  assert.deepEqual(sc.extra.map(x => [x.id, x.label]), [['reload', '다시 불러오기']]);
  t.m.setEmail('reader@example.com'); t.m.setConsent(true);
  assert.equal(await t.m.order(), false);
  assert.equal(t.sent.orders.length, 0);
  assert.equal(t.m.scene().notice, booksNotice('OFFLINE'));
  t.m.go('claim'); t.m.setClaim('claimId', ORDER); t.m.setClaim('claimCode', CODE);
  assert.equal(t.m.scene().main.off, true);
  assert.deepEqual(t.m.scene().extra.map(x => x.id), ['reload']);
  assert.equal(await t.m.claim(), false);
  assert.equal(t.sent.claims.length, 0, '오프라인에서는 연결도 보내지 않는다');
  t.m.go('shelf');
  online = true;
  await t.m.act('reload');
  sc = t.m.scene();
  assert.equal(sc.offline, false);
  assert.equal(sc.main.off, false);
  assert.equal(sc.main.label, '39,000원 결제하기', '다시 읽은 결제 모드가 보인다');
  assert.deepEqual(sc.extra, []);
  assert.equal(t.m.state().email, 'reader@example.com', '적던 값은 남는다');
  assert.equal(await t.m.order(), true);
  assert.equal(t.sent.orders.length, 1);
  // 창: 꺼진 주문 단추와 다시 불러오기 단추
  const { doc, fire } = fakeDom();
  let up = false, reads = 0;
  const v = mountSolioBooks({ doc, api: { snapshot: async () => { reads += 1; return up ? { ok: true, account: ALICE, catalog: CATALOG, owned: [] } : { ok: true, offline: true, code: 'NETWORK', account: ALICE }; }, createOrder: async () => ({ ok: false }), claimOrder: async () => ({ ok: false }), openLink: async () => ({ ok: true }) } });
  v.open(); await tick();
  const dialog = doc.querySelector('dialog'), $ = s => dialog.querySelector(s);
  assert.equal($('[data-sb-main]').getAttribute('aria-disabled'), 'true');
  assert.ok($('[data-sb-main]').attrs.has('data-off'));
  assert.equal($('[data-sb="reload"]').textContent, '다시 불러오기');
  up = true;
  fire($('[data-sb="reload"]'), 'click'); await tick(); await tick();
  assert.equal(reads, 2);
  assert.equal($('[data-sb-main]').getAttribute('aria-disabled'), null);
  assert.equal($('[data-sb="reload"]'), null);
  v.dispose();
});

test('A4 · GA13: 브라우저 결제 뒤 결제 완료 확인 · 결제창 다시 열기, 앱으로 돌아오면 한 번 다시 읽어 보유 서재로 바뀐다', async () => {
  const checkoutUrl = `https://synk.im/ai/book/?orderId=${ORDER}#receipt=rcpt.abcdefgh`;
  let paid = false;
  const t = model({ snap: () => (paid ? { ok: true, account: ALICE, mode: 'pg_live', catalog: CATALOG, owned: [OWNED], pendingOrders: [] }
    : { ok: true, account: ALICE, mode: 'pg_live', catalog: CATALOG, owned: [], pendingOrders: [] }),
  order: input => ({ ok: true, mode: 'pg_live', opened: false, checkoutUrl, receiptToken: 'rcpt.abcdefgh', order: { orderId: ORDER, status: 'PENDING_PAYMENT', productId: input.productId, amount: 39000, paymentMethod: input.paymentMethod, mode: 'pg_live' } }) });
  await t.m.open();
  t.m.setEmail('reader@example.com'); t.m.setConsent(true);
  assert.equal(await t.m.order(), true);
  let sc = t.m.scene();
  assert.equal(sc.view, 'receipt');
  assert.deepEqual(sc.extra.map(x => [x.id, x.label]), [['refresh', '결제 완료 확인'], ['reopen-checkout', '결제창 다시 열기']]);
  assert.equal(await t.m.act('reopen-checkout'), true);
  assert.deepEqual(t.sent.links, [['checkout', checkoutUrl]]);
  assert.deepEqual(t.m.scene().extra.map(x => x.id), ['refresh'], '열린 뒤에는 다시 열기 단추를 거둔다');
  assert.equal(await t.m.act('refresh'), false);
  assert.equal(t.m.scene().view, 'receipt');
  assert.equal(t.m.scene().notice, booksNotice('NOT_PAID_YET'));
  paid = true;
  assert.equal(await t.m.act('refresh'), true);
  sc = t.m.scene();
  assert.equal(sc.view, 'owned');
  assert.equal(sc.notice, booksNotice('PAID_DONE'));
  assert.equal(sc.alert, false);
  // 창: 결제를 기다리는 동안 앱으로 돌아오면(focus) 한 번 다시 읽는다
  const { doc, focusWin, listeners } = winDom();
  let done = false, reads = 0;
  const api = { snapshot: async () => { reads += 1; return { ok: true, account: ALICE, mode: 'pg_live', catalog: CATALOG, owned: done ? [OWNED] : [], pendingOrders: [] }; },
    createOrder: async input => ({ ok: true, mode: 'pg_live', opened: true, checkoutUrl, order: { orderId: ORDER, status: 'PENDING_PAYMENT', productId: input.productId, amount: 39000, paymentMethod: input.paymentMethod, mode: 'pg_live' } }),
    claimOrder: async () => ({ ok: false }), openLink: async () => ({ ok: true }) };
  const v = mountSolioBooks({ doc, api, uuid: () => R(9) });
  assert.equal(listeners.focus.length, 1);
  v.open(); await tick();
  focusWin(); await tick();
  assert.equal(reads, 1, '결제를 기다리지 않으면 돌아와도 다시 읽지 않는다');
  const dialog = doc.querySelector('dialog'), $ = s => dialog.querySelector(s);
  const { fire } = { fire: (el, type) => { let n = el; while (n) { for (const fn of n.listeners?.[type] || []) fn({ target: el, preventDefault() {} }); n = n.parentNode; } } };
  const email = $('[data-sb-email]'); email.value = 'reader@example.com'; fire(email, 'input');
  const box = $('[data-sb-consent]'); box.checked = true; fire(box, 'change');
  fire($('[data-sb-main]'), 'click'); await tick(); await tick();
  assert.equal(dialog.dataset.view, 'receipt');
  assert.equal($('[data-sb="refresh"]').textContent, '결제 완료 확인');
  assert.equal($('[data-sb="reopen-checkout"]'), null, '결제창이 열렸으면 다시 열기는 없다');
  done = true;
  focusWin(); await tick(); await tick();
  assert.equal(reads, 2);
  assert.equal(dialog.dataset.view, 'owned', '결제가 끝났으면 곧바로 보유 서재');
  focusWin(); await tick();
  assert.equal(reads, 2, '보유 서재에서는 다시 읽지 않는다');
  v.dispose();
  assert.equal(listeners.focus.length, 0);
});

test('A9 · GA6: 주문 답을 기다리는 사이 계정이 바뀌면 이전 계정의 주문을 건네지 않고, 창은 첫 읽기 전에도 닫힌다', async () => {
  const svc = service({ respond: () => { svc.setLogin({ id: BOB, generation: 1 }); return { status: 201, body: { version: 1, order: { orderId: ORDER, status: 'PENDING_PAYMENT', productId: 'ai-manual-12w', mode: 'pg_live' }, receiptToken: 'rcpt.abcdefgh' } }; } });
  const res = await svc.s.createOrder(good);
  assert.deepEqual(res, { ok: false, code: 'ACCOUNT_CHANGED' });
  assert.equal(svc.opened.length, 0, '결제창도 열지 않는다');
  const gen = service({ respond: () => { gen.setLogin({ id: ALICE, generation: 2 }); return { status: 201, body: { version: 1, order: { orderId: ORDER, status: 'RESERVED', productId: 'ai-manual-12w' } } }; } });
  assert.deepEqual(await gen.s.createOrder(good), { ok: false, code: 'ACCOUNT_CHANGED' });
  assert.match(source('src/solio-books.cjs'), /await call\('\/api\/store\/orders'[\s\S]*?\}\}\);\n\s*\/\/[^\n]*\n\s*if\(!same\(t\.who\)\)return \{ok:false,code:'ACCOUNT_CHANGED'\};/);
  // 창: 첫 읽기가 끝나기 전 계정 전환 · 로그아웃
  const pending = () => { const { doc } = fakeDom(); let release; const v = mountSolioBooks({ doc, api: { snapshot: () => new Promise(r => { release = r; }), createOrder: async () => ({ ok: false }), claimOrder: async () => ({ ok: false }), openLink: async () => ({ ok: true }) } }); return { v, release: x => release(x) }; };
  const a = pending();
  a.v.open(); a.v.sync(ALICE);
  assert.equal(a.v.isOpen(), true);
  a.v.sync(BOB);
  assert.equal(a.v.isOpen(), false, '첫 서재 읽기 전이라도 다른 계정이면 닫는다');
  a.release({ ok: true, account: ALICE, owned: [] }); await tick();
  assert.equal(a.v.isOpen(), false);
  const b = pending();
  b.v.open(ALICE); b.v.sync(null);
  assert.equal(b.v.isOpen(), false, '로그아웃이면 닫는다');
  const c = pending();
  c.v.open(ALICE);
  c.release({ ok: true, account: BOB, owned: [OWNED] }); await tick();
  assert.equal(c.v.isOpen(), false, '연 때의 계정과 다른 서재 답은 그리지 않고 닫는다');
  const d = pending();
  d.v.open(ALICE);
  d.release({ ok: true, account: ALICE, owned: [] }); await tick();
  assert.equal(d.v.isOpen(), true);
  d.v.sync(BOB);
  assert.equal(d.v.isOpen(), false);
});

test('GA12: 결제를 기다리는 기존 주문이 있으면 기존 주문 결제 이어하기로 같은 주문의 결제창을 다시 연다', async () => {
  const svc = service({ respond: () => ({ status: 200, body: { version: 1, mode: 'pg_live', catalog: CATALOG, owned: [], pendingOrders: [
    { orderId: ORDER, status: 'PENDING_PAYMENT', productId: 'ai-manual-24w', mode: 'pg_live', receiptToken: 'rcpt.abcdefgh' }, { orderId: ORDER2, status: 'RESERVED', productId: 'ai-manual-12w', receiptToken: 'rcpt.zzzzzzzz' }] } }) });
  const snap = await svc.s.snapshot();
  assert.equal(snap.pendingOrders[0].receiptToken, 'rcpt.abcdefgh');
  assert.ok(!('receiptToken' in snap.pendingOrders[1]), '결제 대기가 아닌 주문에는 싣지 않는다');
  const t = model({ snap });
  await t.m.open();
  const sc = t.m.scene();
  assert.match(sc.pending, new RegExp(`결제를 기다리는 주문 ${ORDER}`));
  assert.deepEqual(sc.extra.map(x => [x.id, x.label]), [['resume-checkout', '기존 주문 결제 이어하기'], ['refresh', '결제 완료 확인']]);
  assert.equal(await t.m.act('resume-checkout'), true);
  const want = `https://synk.im/ai/book/?orderId=${ORDER}#receipt=rcpt.abcdefgh`;
  assert.deepEqual(t.sent.links, [['checkout', want]]);
  assert.equal(booksCheckoutUrl(ORDER, 'rcpt.abcdefgh'), books.checkoutLink(ORDER, 'rcpt.abcdefgh'), '본체와 같은 꼴');
  assert.equal(booksCheckoutUrl('SYNK-1', 'x'), null);
  assert.equal(t.m.scene().notice, booksNotice('CHECKOUT_OPENED'));
  assert.equal(t.sent.orders.length, 0, '새 주문은 나가지 않는다');
  // 예약 접수만 있으면 이어하기 단추는 없다
  const r = model({ snap: { ok: true, account: ALICE, catalog: CATALOG, owned: [], pendingOrders: [{ orderId: ORDER2, status: 'RESERVED', productId: 'ai-manual-12w' }] } });
  await r.m.open();
  assert.deepEqual(r.m.scene().extra, []);
  assert.equal(await r.m.act('resume-checkout'), false);
  // 창: 단추가 그려지고 누르면 결제창을 연다
  const { doc, fire } = fakeDom();
  const links = [];
  const v = mountSolioBooks({ doc, api: { snapshot: async () => snap, createOrder: async () => ({ ok: false }), claimOrder: async () => ({ ok: false }), openLink: async (k, u) => { links.push([k, u]); return { ok: true }; } } });
  v.open(); await tick();
  const btn = doc.querySelector('dialog').querySelector('[data-sb="resume-checkout"]');
  assert.equal(btn.textContent, '기존 주문 결제 이어하기');
  fire(btn, 'click'); await tick();
  assert.deepEqual(links, [['checkout', want]]);
  v.dispose();
});

test('GA14: 보유 서재에서도 다른 주문번호로 서재 연결을 열어 추가 주문을 잇는다', async () => {
  const { doc, fire } = fakeDom();
  const claims = [];
  const old12 = { ...OWNED, orderId: ORDER2, productId: 'ai-manual-12w', weeks: 12, accessCode: CODE2 };
  const api = { snapshot: async () => ({ ok: true, account: ALICE, catalog: CATALOG, owned: [old12] }), createOrder: async () => ({ ok: false }),
    claimOrder: async input => { claims.push(input); return { ok: true, orderId: ORDER, owned: OWNED }; }, openLink: async () => ({ ok: true }) };
  const v = mountSolioBooks({ doc, api });
  v.open(); await tick();
  const dialog = doc.querySelector('dialog'), $ = s => dialog.querySelector(s);
  assert.equal(dialog.dataset.view, 'owned');
  assert.equal($('[data-sb="open-claim"]').textContent, '다른 주문번호로 서재 연결');
  fire($('[data-sb="open-claim"]'), 'click');
  assert.equal(dialog.dataset.view, 'claim');
  const [id, code] = dialog.querySelectorAll('[data-sb-claim]');
  id.value = ORDER; fire(id, 'input'); code.value = CODE; fire(code, 'input');
  fire($('[data-sb-main]'), 'click'); await tick(); await tick();
  assert.deepEqual(claims, [{ orderId: ORDER, accessCode: CODE, account: ALICE }]);
  assert.equal(dialog.dataset.view, 'owned');
  assert.deepEqual(dialog.querySelectorAll('.sb-badge').map(b => b.textContent), ['12주', '24주']);
  const sc = booksScene({ phase: 'ready', view: 'shelf', snap: { owned: [old12] }, productId: 'ai-manual-12w', method: 'card', email: '', consent: false, notice: '' });
  assert.deepEqual(sc.claimLink, { id: 'open-claim', label: '다른 주문번호로 서재 연결' });
  v.dispose();
});

test('GA15: 이용권이 여럿이면 활성 · 만료가 늦은 이용권의 비밀번호와 내려받기를 쓴다', async () => {
  const oldOne = { ...OWNED, orderId: ORDER2, productId: 'ai-manual-12w', weeks: 12, updatesActive: false, updatesUntil: '2026-03-01T00:00:00.000Z', paidAt: '2025-12-01T00:00:00.000Z', accessCode: CODE2 };
  const newOne = { ...OWNED, accessCode: CODE, updatesActive: true, updatesUntil: '2027-05-24T00:00:00.000Z', downloads: { pdf: TOKEN2, kit: KIT2, expiresAt: '2027-01-06T00:00:00.000Z' } };
  const activeShort = { ...OWNED, orderId: 'SYNK-202611-SHORT1', updatesActive: true, updatesUntil: '2027-01-01T00:00:00.000Z', accessCode: 'SYNK-SH01-RT22' };
  assert.deepEqual(booksRanked({ owned: [oldOne, activeShort, newOne] }).map(o => o.orderId), [ORDER, 'SYNK-202611-SHORT1', ORDER2]);
  const t = model({ snap: { ok: true, account: ALICE, catalog: CATALOG, owned: [oldOne, activeShort, newOne] } });
  await t.m.open();
  assert.equal(t.m.scene().view, 'owned');
  await t.m.act('copy-code');
  assert.deepEqual(t.sent.copies, [CODE], '오래된 만료 이용권이 아니라 활성 최신 이용권의 비밀번호');
  await t.m.act('download-pdf'); await t.m.act('download-kit');
  assert.deepEqual(t.sent.links, [['pdf', booksDownloadUrl('pdf', TOKEN2)], ['kit', booksDownloadUrl('kit', KIT2)]]);
  // 만료일이 같으면 최근 결제가 앞선다
  const a = { ...OWNED, orderId: 'SYNK-202601-AAAAAA', updatesUntil: '2027-01-01T00:00:00.000Z', paidAt: '2026-01-01T00:00:00.000Z' };
  const b = { ...OWNED, orderId: 'SYNK-202602-BBBBBB', updatesUntil: '2027-01-01T00:00:00.000Z', paidAt: '2026-02-01T00:00:00.000Z' };
  assert.equal(booksRanked({ owned: [a, b] })[0].orderId, 'SYNK-202602-BBBBBB');
});
