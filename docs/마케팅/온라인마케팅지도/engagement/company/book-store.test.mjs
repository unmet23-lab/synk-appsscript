import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { get as httpGet } from 'node:http';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { createHmac, randomBytes, createHash } from 'node:crypto';
import { Store } from './store.mjs';
import { createCompanyApp } from './server.mjs';
import { NATIVE_ENTRY_IDENTITY, PORTAL_ENTRY_IDENTITY } from './entry-destinations.mjs';
import { bookDownloadFile, isBookStorePath } from './book-store-routes.mjs';
import { BOOK_CATALOG, BOOK_KINDS, PAYMENT_METHODS, createBookStore as openBookStore, resolvePgConfig, publicPg, verifyPortoneWebhook, verifyPgPayment, cancelPgPayment, normalizeAccessCode, publicCatalog, TOSS_CONFIRM_TIMEOUT_MS } from './book-store.mjs';

// 결제, 환불, 서재 시험은 예전 한국어 구성으로 만든 주문을 쓴다. 지금은 팔지 않는 구성이라 이 시험들에서만 설정으로 다시 판다. 설정이 없을 때는 맨 아래 [한국어판 판매 종료] 시험이 본다
const sellsOldPlans = env => ({ ...env, SYNK_BOOK_SELL_RETIRED_PLANS: '1' });
const createBookStore = ({ env = process.env, ...options }) => openBookStore({ ...options, env: sellsOldPlans(env) });
const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';
const REQ = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NOW = '2026-12-07T03:00:00.000Z';
const PORTONE_ENV = { SYNK_BOOK_PG_PROVIDER: 'portone-v2', PORTONE_API_SECRET: 'portone-secret-fixture-XYZ', PORTONE_STORE_ID: 'store-fixture-1', PORTONE_CHANNEL_KEY: 'channel-key-fixture', PORTONE_WEBHOOK_SECRET: 'whsec_' + Buffer.from('webhook-secret-fixture-0123456789').toString('base64') };
const TOSS_ENV = { SYNK_BOOK_PG_PROVIDER: 'toss', TOSS_SECRET_KEY: 'test_sk_toss_fixture_SECRET', TOSS_CLIENT_KEY: 'test_ck_toss_fixture' };
const order = (extra = {}) => ({ productId: 'ai-manual-12w', paymentMethod: 'card', email: 'reader@example.test', consentAccepted: true, ...extra });
const days = (iso, n) => new Date(Date.parse(iso) + n * 86400000).toISOString();

async function tempStore(t) {
  const directory = await mkdtemp(join(tmpdir(), 'synk-book-store-'));
  const store = new Store(directory);
  t.after(async () => { store.close(); assert.ok(basename(directory).startsWith('synk-book-store-')); await rm(directory, { recursive: true, force: true }); });
  return store;
}

/* PG 흉내: 포트원 결제 조회 · 취소와 토스 승인 · 취소. 금액과 상태를 시험마다 바꾼다 */
/* state로 시험 중에 바꾸는 칸: status(포트원 조회 상태) · cancellations(포트원 진행 중 취소) · tossLookupStatus(토스 조회 상태) · lookupThrows(조회 연결 끊김)
   · tossConfirm(body) → { http, code } | null(토스 승인 응답을 오류로 바꾼다). 토스 승인이 성공하면 paymentKey별로 tossPayments에 남아 조회에 쓰인다
   · [R3] cancelThrows(취소 연결 끊김, 생성 값보다 우선) · tossCancel(init) → { http, code } | null(토스 취소 응답을 오류로) · tossLookup(paymentKey) → { http, code } | { body } | null(토스 조회 오류 · 칸 덧씌움)
     · portoneCancelStatus(포트원 취소 응답 상태, 생성 값보다 우선) · portoneAmount(포트원 조회 amount 칸) */
function pgMock({ total, status, tossStatus = 'DONE', tossCurrency, channelType, cancelHttp = 200, cancelThrows = false, portoneCancelStatus = 'SUCCEEDED', cancelId, tossCancelStatus = 'CANCELED', tossKey = TOSS_ENV.TOSS_SECRET_KEY } = {}) {
  const calls = [];
  const state = { status, cancellations: undefined, tossLookupStatus: undefined, lookupThrows: false, tossConfirm: null, tossPayments: new Map(),
    cancelThrows: undefined, tossCancel: null, tossLookup: null, portoneCancelStatus: undefined, portoneAmount: undefined };
  const throwsOnCancel = () => state.cancelThrows ?? cancelThrows;
  const tossAuthorized = init => init.headers.Authorization === 'Basic ' + Buffer.from(tossKey + ':').toString('base64');
  const fetcher = async (url, init = {}) => {
    calls.push({ url, init });
    const parsed = new URL(url);
    if (parsed.origin === 'https://api.portone.io' && parsed.pathname.startsWith('/payments/')) {
      if (init.headers.Authorization !== 'PortOne ' + PORTONE_ENV.PORTONE_API_SECRET) return new Response('{}', { status: 401 });
      const rest = parsed.pathname.slice('/payments/'.length);
      if (rest.endsWith('/cancel')) {
        if (init.method !== 'POST') return new Response('{}', { status: 405 });
        if (throwsOnCancel()) throw new TypeError('network');
        if (cancelHttp !== 200) return Response.json({ type: 'CANCEL_REJECTED' }, { status: cancelHttp });
        return Response.json({ cancellation: { status: state.portoneCancelStatus ?? portoneCancelStatus, totalAmount: total ?? 39000, ...(cancelId ? { id: cancelId } : {}) } });
      }
      if (state.lookupThrows) throw new TypeError('network');
      // 하위 상점에서도 조회되게 storeId 쿼리가 있어야 한다
      if (parsed.searchParams.get('storeId') !== PORTONE_ENV.PORTONE_STORE_ID) return new Response('{}', { status: 404 });
      const id = decodeURIComponent(rest);
      return Response.json({ id, status: state.status ?? 'PAID', currency: 'KRW', amount: state.portoneAmount ?? { total: total ?? 39000, cancelled: 0 },...(channelType ? { channel: { type: channelType } } : {}), ...(state.cancellations ? { cancellations: state.cancellations } : {}) });
    }
    if (url === 'https://api.tosspayments.com/v1/payments/confirm') {
      if (!tossAuthorized(init)) return new Response('{}', { status: 401 });
      const body = JSON.parse(init.body);
      const override = state.tossConfirm?.(body);
      if (override) return Response.json({ code: override.code, message: 'fixture' }, { status: override.http });
      const payment = { paymentKey: body.paymentKey, orderId: body.orderId, status: typeof tossStatus === 'function' ? tossStatus(body) : tossStatus, currency: tossCurrency ?? 'KRW', totalAmount: total ?? body.amount };
      if (payment.status === 'DONE') state.tossPayments.set(body.paymentKey, payment);
      return Response.json(payment);
    }
    if (parsed.origin === 'https://api.tosspayments.com' && parsed.pathname.endsWith('/cancel')) {
      if (!tossAuthorized(init)) return new Response('{}', { status: 401 });
      // [GB7] 취소는 POST만
      if (init.method !== 'POST') return new Response('{}', { status: 405 });
      if (throwsOnCancel()) throw new TypeError('network');
      const override = state.tossCancel?.(init);
      if (override) return Response.json({ code: override.code, message: 'fixture' }, { status: override.http });
      if (cancelHttp !== 200) return Response.json({ code: 'REJECT' }, { status: cancelHttp });
      return Response.json({ status: tossCancelStatus });
    }
    if (parsed.origin === 'https://api.tosspayments.com' && parsed.pathname.startsWith('/v1/payments/') && init.method === 'GET') {
      if (!tossAuthorized(init)) return new Response('{}', { status: 401 });
      if (state.lookupThrows) throw new TypeError('network');
      const paymentKey = decodeURIComponent(parsed.pathname.slice('/v1/payments/'.length));
      const override = state.tossLookup?.(paymentKey);
      if (override?.http) return Response.json({ code: override.code, message: 'fixture' }, { status: override.http });
      const known = state.tossPayments.get(paymentKey);
      if (!known) return Response.json({ code: 'NOT_FOUND_PAYMENT' }, { status: 404 });
      return Response.json({ ...known, status: state.tossLookupStatus ?? known.status, ...(override?.body || {}) });
    }
    return new Response('{}', { status: 404 });
  };
  return { fetcher, calls, state };
}

function signWebhook(body, { secret = PORTONE_ENV.PORTONE_WEBHOOK_SECRET, id = 'msg_' + randomBytes(6).toString('hex'), timestamp = Math.floor(Date.parse(NOW) / 1000) } = {}) {
  const key = Buffer.from(secret.slice(6), 'base64');
  const signature = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64');
  return { 'webhook-id': id, 'webhook-timestamp': String(timestamp), 'webhook-signature': 'v1,' + signature };
}

test('1. 원장 정가와 PG 모드 판별, 공개 응답에 시크릿이 없다', () => {
  const book = BOOK_CATALOG['ai-manual-v1'];
  assert.equal(book.title, '실전 AI & 바이브 코딩 매뉴얼');
  assert.equal(book.edition, '개정 1.3판');
  assert.equal(book.pages, 84);
  assert.equal(book.kitCount, 11);
  assert.equal(book.plans['ai-manual-12w'].price, 39000);
  assert.equal(book.plans['ai-manual-24w'].price, 59000);
  for (const plan of Object.values(book.plans)) assert.equal(plan.supplyPrice + plan.vat, plan.price);
  assert.throws(() => { book.plans['ai-manual-12w'].price = 1; });
  assert.equal(resolvePgConfig({}).mode, 'preorder_ready');
  assert.equal(resolvePgConfig({ PORTONE_API_SECRET: 'x', PORTONE_STORE_ID: 'y' }).mode, 'preorder_ready');
  assert.equal(resolvePgConfig({ ...PORTONE_ENV, SYNK_BOOK_PG_PROVIDER: 'none' }).mode, 'preorder_ready');
  // [GA8] 웹훅 시크릿 없이는 pg_live로 열리지 않는다
  assert.deepEqual([resolvePgConfig({ ...PORTONE_ENV, PORTONE_WEBHOOK_SECRET: '' }).mode, resolvePgConfig({ ...PORTONE_ENV, PORTONE_WEBHOOK_SECRET: '', SYNK_BOOK_PG_PROVIDER: '' }).mode], ['preorder_ready', 'preorder_ready']);
  const portone = resolvePgConfig(PORTONE_ENV), toss = resolvePgConfig(TOSS_ENV), auto = resolvePgConfig({ ...TOSS_ENV, SYNK_BOOK_PG_PROVIDER: '' });
  assert.deepEqual([portone.mode, portone.provider, toss.provider, auto.provider], ['pg_live', 'portone-v2', 'toss', 'toss']);
  const shown = JSON.stringify([portone, toss, publicPg(portone), publicPg(toss)]);
  for (const secret of [PORTONE_ENV.PORTONE_API_SECRET, PORTONE_ENV.PORTONE_WEBHOOK_SECRET, TOSS_ENV.TOSS_SECRET_KEY]) assert.ok(!shown.includes(secret));
  assert.deepEqual(publicPg(portone), { mode: 'pg_live', provider: 'portone-v2', storeId: 'store-fixture-1', channelKey: 'channel-key-fixture' });
  assert.deepEqual(publicPg(toss), { mode: 'pg_live', provider: 'toss', clientKey: 'test_ck_toss_fixture' });
});

test('2. 금액 조작 · 동의 없음 · 이메일 오류 · 모르는 칸은 거부한다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {} });
  const code = fn => { try { fn(); return 'OK'; } catch (error) { return `${error.status} ${error.code}`; } };
  assert.equal(code(() => books.createOrder(order({ amount: 100 }), { now: NOW })), '400 INVALID_INPUT');
  assert.equal(code(() => books.createOrder(order({ price: 100 }), { now: NOW })), '400 INVALID_INPUT');
  assert.equal(code(() => books.createOrder(order({ consentAccepted: false }), { now: NOW })), '400 CONSENT_REQUIRED');
  assert.equal(code(() => books.createOrder(order({ consentAccepted: 'true' }), { now: NOW })), '400 CONSENT_REQUIRED');
  for (const email of ['nope', 'a@b', 'a b@example.test', 'x@example.test\n', 'a'.repeat(250) + '@e.io']) assert.equal(code(() => books.createOrder(order({ email }), { now: NOW })), '400 INVALID_EMAIL', email);
  assert.equal(code(() => books.createOrder(order({ productId: 'free' }), { now: NOW })), '400 INVALID_INPUT');
  assert.equal(code(() => books.createOrder(order({ paymentMethod: 'bitcoin' }), { now: NOW })), '400 INVALID_INPUT');
  assert.equal(code(() => books.createOrder(order({ receiptType: 'paper' }), { now: NOW })), '400 INVALID_INPUT');
  assert.equal(code(() => books.createOrder(order({ receiptNumber: '010-12ab' }), { now: NOW })), '400 INVALID_INPUT');
  assert.equal(code(() => books.createOrder(order({ receiptNumber: '1'.repeat(33) }), { now: NOW })), '400 INVALID_INPUT');
  assert.equal(code(() => books.createOrder(order({ source: 'evil' }), { now: NOW })), '400 INVALID_INPUT');
  assert.equal(code(() => books.createOrder(order({ requestId: 'not-uuid' }), { now: NOW })), '400 INVALID_INPUT');
  assert.equal(store.count(BOOK_KINDS.orders), 0);
});

test('3. 예약 모드 주문과 requestId 멱등 재요청, 민감 정보는 암호화돼 있다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {} });
  const first = books.createOrder(order({ requestId: REQ, receiptNumber: '010-1234-5678', productId: 'ai-manual-24w' }), { now: NOW });
  assert.match(first.order.orderId, /^SYNK-202612-[A-Z0-9]{6}$/);
  assert.equal(first.order.status, 'RESERVED');
  assert.equal(first.order.amount, 59000);
  assert.equal(first.order.payment.provider, 'none');
  assert.equal(first.duplicate, false);
  const again = books.createOrder(order({ requestId: REQ, receiptNumber: '010-1234-5678', productId: 'ai-manual-24w' }), { now: NOW });
  assert.equal(again.order.orderId, first.order.orderId);
  assert.equal(again.receiptToken, first.receiptToken);
  assert.equal(again.duplicate, true);
  assert.throws(() => books.createOrder(order({ requestId: REQ }), { now: NOW }), error => error.code === 'REQUEST_CONFLICT');
  const other = books.createOrder(order({ requestId: REQ, email: 'other@example.test', productId: 'ai-manual-24w' }), { now: NOW });
  assert.notEqual(other.order.orderId, first.order.orderId);
  assert.equal(store.count(BOOK_KINDS.orders), 2);
  const raw = store.db.prepare('SELECT body FROM documents WHERE kind LIKE ?').all('book%').map(row => row.body).join('\n');
  assert.ok(!raw.includes('reader@example.test') && !raw.includes('010-1234-5678'));
  const stored = store.get(BOOK_KINDS.orders, first.order.orderId);
  assert.equal(store.decrypt(stored.secret).email, 'reader@example.test');
  assert.equal(first.receiptToken, createHmac('sha256', store.key).update('book-receipt\0' + first.order.orderId).digest('hex'));
  assert.ok(books.verifyReceiptToken(first.order.orderId, first.receiptToken));
  assert.ok(!books.verifyReceiptToken(first.order.orderId, '0'.repeat(64)));
  // 예약 모드에서는 온라인 결제 확인을 받지 않는다
  await assert.rejects(books.confirmOrder(first.order.orderId, first.receiptToken, {}), error => error.code === 'PG_NOT_READY');
});

test('[1218d GA1] 포트원이 결제됨이라고 해도 취소가 접수됐거나 취소된 금액이 있으면 확정하지 않고 특전도 주지 않는다', async t => {
  const store = await tempStore(t), mock = pgMock({ channelType: 'LIVE' });
  const books = createBookStore({ store, env: PORTONE_ENV, fetcher: mock.fetcher });
  const made = books.createOrder(order(), { accountId: ALICE, now: NOW });
  const id = made.order.orderId;
  for (const [cancellations, amount] of [[[{ id: 'c1', status: 'REQUESTED', totalAmount: 39000 }], undefined], [[{ id: 'c1', status: 'SUCCEEDED', totalAmount: 1000 }], undefined],
    [undefined, { total: 39000, cancelled: 1000 }], ['x', undefined], [[{ id: 'c1', status: 'WEIRD', totalAmount: 39000 }], undefined],
    // [1218e GA4] 필수 칸인 취소 누계가 빠졌거나 0으로 읽히지 않으면, 또 취소된 면세액이 있거나 읽을 수 없으면 확정하지 않는다
    [[], { total: 39000, cancelled: null }], [[], { total: 39000 }], [[], { total: 39000, cancelled: '0' }],
    [[], { total: 39000, cancelled: 0, cancelledTaxFree: 1000 }], [[], { total: 39000, cancelled: 0, cancelledTaxFree: '0' }]]) {
    Object.assign(mock.state, { cancellations, portoneAmount: amount });
    await assert.rejects(books.confirmOrder(id, made.receiptToken, { paymentId: id }, { now: NOW }), error => error.status === 409 && error.code === 'PAYMENT_CANCELLING', JSON.stringify(cancellations));
    assert.deepEqual([store.get(BOOK_KINDS.orders, id).status, store.count(BOOK_KINDS.entitlements), books.perkUntil(ALICE, NOW)], ['PENDING_PAYMENT', 0, null]);
  }
  // 결제사가 취소를 거절한(FAILED) 결제는 그대로 확정되고, 실제 채널의 결제라 특전도 켜진다
  Object.assign(mock.state, { cancellations: [{ id: 'c1', status: 'FAILED', totalAmount: 39000 }], portoneAmount: { total: 39000, cancelled: 0, cancelledTaxFree: 0 } });
  const paid = await books.confirmOrder(id, made.receiptToken, { paymentId: id }, { now: NOW });
  assert.deepEqual([paid.order.status, books.perkUntil(ALICE, NOW)], ['PAID', days(NOW, 30)]);
  // [1218d GA3] 서재의 직접 구매 줄도 받은 시각 전에는 특전이 꺼져 있다
  const direct = when => books.library(ALICE, { now: when }).owned.find(row => row.source === 'direct').perk.active;
  assert.deepEqual([direct(days(NOW, -1)), direct(NOW)], [false, true]);
});

test('4-a. 포트원 v2: 승인하면 코드 · 내려받기 토큰 · 서재 권한이 한 번에 나오고, 금액 불일치는 거부, 다시 불러도 같다', async t => {
  const store = await tempStore(t), mock = pgMock();
  const books = createBookStore({ store, env: PORTONE_ENV, fetcher: mock.fetcher });
  const made = books.createOrder(order(), { accountId: ALICE, now: NOW });
  assert.equal(made.order.status, 'PENDING_PAYMENT');
  assert.equal(made.order.payment.provider, 'portone-v2');
  assert.equal(made.order.payment.paymentId, made.order.orderId);
  assert.equal(made.order.payment.amount, 39000);
  assert.ok(!JSON.stringify(made).includes(PORTONE_ENV.PORTONE_API_SECRET));
  const id = made.order.orderId;
  // 다른 결제 번호를 붙이려 하면 거부
  await assert.rejects(books.confirmOrder(id, made.receiptToken, { paymentId: 'SYNK-202612-ZZZZZZ' }), error => error.code === 'PAYMENT_MISMATCH');
  // 결제사가 100원이라고 하면 거부
  const cheap = createBookStore({ store, env: PORTONE_ENV, fetcher: pgMock({ total: 100 }).fetcher });
  await assert.rejects(cheap.confirmOrder(id, made.receiptToken, {}), error => error.code === 'AMOUNT_MISMATCH');
  const unpaid = createBookStore({ store, env: PORTONE_ENV, fetcher: pgMock({ status: 'READY' }).fetcher });
  await assert.rejects(unpaid.confirmOrder(id, made.receiptToken, {}), error => error.code === 'PAYMENT_NOT_CONFIRMED');
  // [GA4] 온라인 결제창으로 연 주문은 관리자 수동 입금 확인으로 확정하지 못한다
  assert.throws(() => books.settleOrderPaid(id, { pgProvider: 'manual', paidAmount: 39000, now: NOW }), error => error.status === 409 && error.code === 'ONLINE_PG_ORDER_MANUAL_FORBIDDEN');
  assert.equal(store.get(BOOK_KINDS.orders, id).status, 'PENDING_PAYMENT');
  assert.equal(store.count(BOOK_KINDS.codes), 0);
  // [GB1] 토큰 만료 판정이 오늘 날짜가 아니라 NOW 기준이 되게 같은 시각으로 확정한다
  const paid = await books.confirmOrder(id, made.receiptToken, { paymentId: id }, { now: NOW });
  assert.equal(paid.order.status, 'PAID');
  assert.match(paid.accessCode, /^SYNK-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.equal(paid.order.accessCode, paid.accessCode);
  assert.ok(paid.order.downloads.pdf && paid.order.downloads.kit);
  assert.equal(paid.entitled, true);
  const call = mock.calls.at(-1);
  // [GA10] 단건 조회에 storeId 쿼리
  assert.equal(call.url, `https://api.portone.io/payments/${encodeURIComponent(id)}?storeId=${encodeURIComponent(PORTONE_ENV.PORTONE_STORE_ID)}`);
  assert.equal(call.init.headers.Authorization, 'PortOne ' + PORTONE_ENV.PORTONE_API_SECRET);
  const row = store.get(BOOK_KINDS.orders, id);
  assert.equal(row.accessCodeHash, createHash('sha256').update(paid.accessCode).digest('hex'));
  assert.equal(store.decrypt(row.accessCodeSecret).code, paid.accessCode);
  assert.ok(!JSON.stringify(row).includes(paid.accessCode));
  assert.ok(store.get(BOOK_KINDS.codes, row.accessCodeHash));
  assert.equal(store.get(BOOK_KINDS.entitlements, id).revokedAt, null);
  assert.equal(books.verifyDownloadToken(paid.order.downloads.pdf, { now: NOW }).kind, 'pdf');
  assert.equal(books.verifyDownloadToken(paid.order.downloads.pdf + 'x', { now: NOW }), null);
  assert.equal(books.verifyDownloadToken(paid.order.downloads.kit, { now: days(NOW, 40) }), null);
  // 다시 불러도 같은 코드, 새 코드나 권한을 만들지 않는다
  const again = await books.confirmOrder(id, made.receiptToken, {}, { now: NOW });
  const settledAgain = books.settleOrderPaid(id, { pgProvider: 'manual', paidAmount: 39000 });
  assert.equal(again.duplicate, true);
  assert.equal(settledAgain.duplicate, true);
  // [A6] 중복 정산 응답도 최초와 같은 모양
  assert.equal(settledAgain.accessCode, paid.accessCode);
  assert.equal(settledAgain.entitled, true);
  assert.equal(again.accessCode, paid.accessCode);
  assert.equal(again.entitled, true);
  assert.equal(again.order.accessCode, paid.accessCode);
  assert.equal(store.count(BOOK_KINDS.codes), 1);
  assert.equal(store.count(BOOK_KINDS.entitlements), 1);
  assert.equal(books.library(ALICE, { now: NOW }).owned.length, 1);
  assert.equal(books.library(BOB, { now: NOW }).owned.length, 0);
  // 같은 결제 번호로 다른 주문을 정산하지 못한다
  const second = books.createOrder(order(), { now: NOW });
  assert.throws(() => books.settleOrderPaid(second.order.orderId, { pgProvider: 'portone-v2', pgPaymentId: id, paidAmount: 39000, payProof: null }), error => error.code === 'PAYMENT_REUSED');
});

test('4-b. 토스페이먼츠: 승인 API를 서버 금액으로 부르고, 금액이 다르면 거부한다', async t => {
  const store = await tempStore(t), mock = pgMock();
  const books = createBookStore({ store, env: TOSS_ENV, fetcher: mock.fetcher });
  const made = books.createOrder(order({ productId: 'ai-manual-24w', paymentMethod: 'tosspay' }), { now: NOW });
  assert.equal(made.order.payment.provider, 'toss');
  assert.equal(made.order.payment.clientKey, 'test_ck_toss_fixture');
  const id = made.order.orderId;
  await assert.rejects(books.confirmOrder(id, made.receiptToken, { paymentKey: 'pk_1', amount: 100 }), error => error.code === 'AMOUNT_MISMATCH');
  const cheap = createBookStore({ store, env: TOSS_ENV, fetcher: pgMock({ total: 1000 }).fetcher });
  await assert.rejects(cheap.confirmOrder(id, made.receiptToken, { paymentKey: 'pk_1' }), error => error.code === 'AMOUNT_MISMATCH');
  await assert.rejects(createBookStore({ store, env: TOSS_ENV, fetcher: pgMock({ tossStatus: 'ABORTED' }).fetcher }).confirmOrder(id, made.receiptToken, { paymentKey: 'pk_1' }), error => error.code === 'PAYMENT_NOT_CONFIRMED');
  const paid = await books.confirmOrder(id, made.receiptToken, { paymentKey: 'pk_1', amount: 59000 });
  assert.equal(paid.order.status, 'PAID');
  assert.equal(paid.entitled, false);
  const call = mock.calls.at(-1);
  assert.equal(call.url, 'https://api.tosspayments.com/v1/payments/confirm');
  assert.equal(call.init.method, 'POST');
  assert.deepEqual(JSON.parse(call.init.body), { paymentKey: 'pk_1', orderId: id, amount: 59000 });
  assert.equal(store.get(BOOK_KINDS.orders, id).pgPaymentId, 'pk_1');
  // verifyPgPayment는 주입한 fetcher만 쓴다
  const direct = await verifyPgPayment({ id, amount: 59000 }, { paymentKey: 'pk_2' }, { fetcher: mock.fetcher, pgConfig: resolvePgConfig(TOSS_ENV) });
  // 시험 키(test_)로 한 승인이라 실제 돈의 증거는 없다
  assert.deepEqual(direct, { pgProvider: 'toss', pgPaymentId: 'pk_2', paidAmount: 59000, payProof: null });
});

test('5. 포트원 웹훅 서명: 정상은 받고 위조 · 오래된 서명은 거부한다', () => {
  const body = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: 'SYNK-202612-ABCDEF', storeId: 'store-fixture-1' } });
  const now = Date.parse(NOW), secret = PORTONE_ENV.PORTONE_WEBHOOK_SECRET;
  const headers = signWebhook(body);
  assert.equal(verifyPortoneWebhook(body, headers, secret, { now }), true);
  assert.equal(verifyPortoneWebhook(Buffer.from(body), headers, secret, { now }), true);
  assert.equal(verifyPortoneWebhook(body.replace('ABCDEF', 'ABCDEG'), headers, secret, { now }), false);
  assert.equal(verifyPortoneWebhook(body, signWebhook(body, { secret: 'whsec_' + Buffer.from('other').toString('base64') }), secret, { now }), false);
  assert.equal(verifyPortoneWebhook(body, { ...headers, 'webhook-signature': 'v1,AAAA' }, secret, { now }), false);
  assert.equal(verifyPortoneWebhook(body, signWebhook(body, { timestamp: Math.floor(now / 1000) - 3600 }), secret, { now }), false);
  assert.equal(verifyPortoneWebhook(body, { ...headers, 'webhook-signature': 'v0,x ' + headers['webhook-signature'] }, secret, { now }), true);
  assert.equal(verifyPortoneWebhook(body, {}, secret, { now }), false);
  assert.equal(verifyPortoneWebhook(body, headers, '', { now }), false);
});

test('8-a. 환불 가드: 7일 · 내려받기 · 코드 사용이면 제한, force면 환불하고 코드와 권한을 거둔다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {} });
  const fresh = () => { const made = books.createOrder(order({ paymentMethod: 'transfer' }), { accountId: ALICE, now: NOW }); books.settleOrderPaid(made.order.orderId, { pgProvider: 'manual', paidAmount: 39000, now: NOW, actor: 'admin' }); return made.order.orderId; };
  const ok = fresh();
  assert.equal(books.perkUntil(ALICE, NOW), days(NOW, 30));
  const refunded = await books.refundOrder(ok, { now: days(NOW, 3) });
  assert.equal(refunded.canRefund, true);
  assert.equal(refunded.order.status, 'REFUNDED');
  assert.ok(store.get(BOOK_KINDS.entitlements, ok).revokedAt);
  assert.ok(store.get(BOOK_KINDS.codes, store.get(BOOK_KINDS.orders, ok).accessCodeHash).revokedAt);
  assert.equal(books.library(ALICE, { now: NOW }).owned.length, 0);
  // 환불이 끝나 환불 중 표시가 지워진 뒤에도 환불된 주문과 거둔 권한의 특전은 요금제에 다시 살아나지 않는다
  assert.equal(store.get(BOOK_KINDS.orders, ok).refundingAt, null);
  assert.equal(books.perkUntil(ALICE, NOW), null);
  assert.throws(() => books.settleOrderPaid(ok, { pgProvider: 'manual', paidAmount: 39000 }), error => error.code === 'ORDER_REFUNDED');
  assert.equal((await books.refundOrder(ok, { now: NOW })).duplicate, true);
  const late = fresh();
  await assert.rejects(books.refundOrder(late, { now: days(NOW, 8) }), error => error.code === 'REFUND_RESTRICTED' && error.reasons.includes('WINDOW_EXPIRED'));
  const downloaded = fresh();
  assert.equal(books.recordUsage(downloaded, 'download', NOW).first, true);
  assert.equal(books.recordUsage(downloaded, 'download', days(NOW, 1)).first, false);
  await assert.rejects(books.refundOrder(downloaded, { now: NOW }), error => error.code === 'REFUND_RESTRICTED' && error.reasons.includes('DOWNLOADED'));
  const activated = fresh();
  books.recordUsage(activated, 'code_activate', NOW);
  await assert.rejects(books.refundOrder(activated, { now: NOW }), error => error.reasons.includes('CODE_ACTIVATED'));
  const forced = await books.refundOrder(activated, { force: true, reason: '고객 요청', now: NOW });
  assert.equal(forced.forced, true);
  assert.equal(forced.order.status, 'REFUNDED');
  assert.throws(() => books.recordUsage(activated, 'other', NOW), error => error.status === 400);
});

test('normalizeAccessCode는 소문자 · 붙여 쓴 코드를 받아 같은 모양으로 맞춘다', () => {
  assert.equal(normalizeAccessCode('synk-abcd-efgh'), 'SYNK-ABCD-EFGH');
  assert.equal(normalizeAccessCode('SYNKABCDEFGH'), 'SYNK-ABCD-EFGH');
  assert.equal(normalizeAccessCode('XXXX-ABCD-EFGH'), null);
  assert.equal(normalizeAccessCode(42), null);
});

/* ---- 실제 회사 서버 ---- */
async function companyServer(t, { env = {}, fetcher, current = false } = {}) {
  const origin = 'https://company.example.test', issuer = NATIVE_ENTRY_IDENTITY.issuer, sessionId = '33333333-3333-4333-8333-333333333333', subject = '44444444-4444-4444-8444-444444444444';
  const config = { issuer, accountApiUrl: issuer + '/functions/v1/synk-account', publishableKey: 'sb_publishable_synthetic_fixture', clientId: 'customer-browser-fixture', redirectUri: origin + '/api/customer/synk-id/callback' };
  const directory = await mkdtemp(join(tmpdir(), 'synk-book-store-http-')), stamp = Date.now();
  const token = (owner, extra = {}) => 'synthetic.' + Buffer.from(JSON.stringify({ iss: issuer + '/auth/v1', client_id: NATIVE_ENTRY_IDENTITY.clientId, sub: subject, session_id: sessionId,
    iat: Math.floor(stamp / 1000) - 1, exp: Math.floor(stamp / 1000) + 3600, fixtureOwner: owner, ...extra })).toString('base64url') + '.fixture';
  const identityFetch = async (url, init) => {
    const access = init.headers.Authorization.slice(7);
    if (!access.endsWith('.fixture')) return new Response(null, { status: 401 });
    const claims = JSON.parse(Buffer.from(access.split('.')[1], 'base64url'));
    return Response.json({ ok: true, account: { synk_user_id: claims.fixtureOwner, status: 'active' }, sessions: [{ id: sessionId, current: true, revoked: false, product: 'platform' }] });
  };
  const app = createCompanyApp({ dataDir: directory, messengerDataDir: join(directory, 'messenger'), port: 0, host: '127.0.0.1', origin, allowTestHost: true, platformUrl: origin + '/platform/', schedule: false,
    workNotificationsEnabled: false, deviceNotificationsEnabled: false, synkIdentityConfig: null, synkCustomerIdentityConfig: config, synkCustomerIdentityFetch: identityFetch, synkEntryIdentityFetch: identityFetch,
    messengerIdentityLinks: [], messengerDriveStorage: { active: async () => null, status: async () => ({ provider: 'local' }) }, bookStoreEnv: current ? env : sellsOldPlans(env), bookStorePgFetcher: fetcher });
  t.after(async () => { await app.stop(); assert.ok(basename(directory).startsWith('synk-book-store-http-')); await rm(directory, { recursive: true, force: true }); });
  const address = await app.start(), base = 'http://127.0.0.1:' + address.port;
  const call = async (method, path, { json, raw, bearer, headers = {} } = {}) => {
    const response = await fetch(base + path, { method, headers: { ...(json !== undefined || raw !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}), ...headers },
      body: raw ?? (json !== undefined ? JSON.stringify(json) : undefined) });
    const text = await response.text();
    const isJson = (response.headers.get('content-type') || '').includes('json');
    return { status: response.status, headers: response.headers, text, data: text && isJson ? JSON.parse(text) : null };
  };
  const staff = role => { const user = app.store.createUser({ name: '합성 ' + role, email: role + '@book.example.test', role }); const csrf = 'csrf-' + role; return { user, csrf, cookie: 'synk_company_session=' + app.store.mint('session', user.id, { csrfToken: csrf }, 10) }; };
  return { app, origin, base, call, token, staff };
}

test('HTTP 1 · 9: 카탈로그 정가, 시크릿 비노출, CORS 허용 · 거부, no-store', async t => {
  const { call } = await companyServer(t, { env: PORTONE_ENV, fetcher: pgMock().fetcher });
  const res = await call('GET', '/api/store/books', { headers: { Origin: 'https://synk.im' } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.books[0].plans.map(plan => plan.price), [39000, 59000]);
  assert.equal(res.data.mode, 'pg_live');
  assert.equal(res.data.pg.storeId, 'store-fixture-1');
  for (const secret of [PORTONE_ENV.PORTONE_API_SECRET, PORTONE_ENV.PORTONE_WEBHOOK_SECRET]) assert.ok(!res.text.includes(secret));
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://synk.im');
  assert.match(res.headers.get('vary') || '', /Origin/);
  const pre = await call('OPTIONS', '/api/store/orders', { headers: { Origin: 'https://www.synk.im', 'Access-Control-Request-Method': 'POST' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), 'https://www.synk.im');
  assert.equal(pre.headers.get('access-control-allow-methods'), 'GET, POST, OPTIONS');
  assert.equal(pre.headers.get('access-control-allow-headers'), 'Content-Type, Authorization, X-Receipt-Token, X-CSRF-Token');
  const local = await call('GET', '/api/store/books', { headers: { Origin: 'http://localhost:5173' } });
  assert.equal(local.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  const evil = await call('GET', '/api/store/books', { headers: { Origin: 'https://evil.example' } });
  assert.equal(evil.headers.get('access-control-allow-origin'), null);
  for (const bad of ['https://synk.im.evil.example', 'http://synk.im', 'http://127.0.0.1.evil.example']) assert.equal((await call('GET', '/api/store/books', { headers: { Origin: bad } })).headers.get('access-control-allow-origin'), null, bad);
  assert.equal((await call('OPTIONS', '/api/store/orders', { headers: { Origin: 'https://evil.example' } })).status, 403);
});

test('HTTP 2 · 3 · 6: 금액 조작 거부, 예약 주문 멱등, 영수증 토큰 확인', async t => {
  const { call, app } = await companyServer(t);
  assert.equal((await call('POST', '/api/store/orders', { json: order({ amount: 100 }) })).data.error.code, 'INVALID_INPUT');
  assert.equal((await call('POST', '/api/store/orders', { json: order({ consentAccepted: false }) })).data.error.code, 'CONSENT_REQUIRED');
  assert.equal((await call('POST', '/api/store/orders', { json: order({ email: 'bad' }) })).data.error.code, 'INVALID_EMAIL');
  assert.equal((await call('POST', '/api/store/orders', { raw: '{' })).status, 400);
  assert.equal((await call('POST', '/api/store/orders', { json: order(), bearer: 'stolen' })).status, 401);
  const first = await call('POST', '/api/store/orders', { json: order({ requestId: REQ, source: 'web' }) });
  assert.equal(first.status, 201);
  assert.equal(first.data.order.status, 'RESERVED');
  assert.equal(first.data.order.amount, 39000);
  const again = await call('POST', '/api/store/orders', { json: order({ requestId: REQ, source: 'web' }) });
  assert.equal(again.status, 200);
  assert.equal(again.data.order.orderId, first.data.order.orderId);
  assert.equal(again.data.receiptToken, first.data.receiptToken);
  assert.equal(app.store.count(BOOK_KINDS.orders), 1);
  const id = first.data.order.orderId;
  assert.equal((await call('GET', `/api/store/orders/${id}?token=${first.data.receiptToken}`)).data.order.orderId, id);
  assert.equal((await call('GET', `/api/store/orders/${id}`, { headers: { 'X-Receipt-Token': first.data.receiptToken } })).status, 200);
  assert.equal((await call('GET', `/api/store/orders/${id}?token=${'0'.repeat(64)}`)).status, 403);
  assert.equal((await call('GET', `/api/store/orders/${id}?token=short`)).status, 403);
  assert.equal((await call('GET', `/api/store/orders/${id}`)).status, 403);
  assert.equal((await call('GET', `/api/store/orders/${id}?token=${first.data.receiptToken}&x=1`)).status, 400);
  assert.equal((await call('POST', `/api/store/orders/${id}/confirm`, { json: { receiptToken: first.data.receiptToken } })).data.error.code, 'PG_NOT_READY');
});

test('HTTP 4 · 5 · 7: 포트원 승인 · 웹훅 · 솔리오 서재 연결(정상, 오코드, 타 계정 선점)', async t => {
  const mock = pgMock();
  const { call, app, token } = await companyServer(t, { env: PORTONE_ENV, fetcher: mock.fetcher });
  // 솔리오 앱에서 로그인한 채로 주문 → 승인하면 바로 서재에 있다
  const made = await call('POST', '/api/store/orders', { json: order({ source: 'solio-app' }), bearer: token(ALICE) });
  assert.equal(made.status, 201);
  assert.equal(made.data.order.linkedToAccount, true);
  const pending = await call('GET', '/api/native/solio/library', { bearer: token(ALICE) });
  assert.equal(pending.data.pendingOrders.length, 1);
  assert.equal(pending.data.owned.length, 0);
  const id = made.data.order.orderId;
  assert.equal((await call('POST', `/api/store/orders/${id}/confirm`, { json: { receiptToken: '0'.repeat(64) } })).status, 403);
  assert.equal((await call('POST', `/api/store/orders/${id}/confirm`, { json: { receiptToken: made.data.receiptToken, amount: 100 } })).data.error.code, 'AMOUNT_MISMATCH');
  const confirmed = await call('POST', `/api/store/orders/${id}/confirm`, { json: { receiptToken: made.data.receiptToken, paymentId: id } });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.data.order.status, 'PAID');
  assert.equal(confirmed.data.entitled, true);
  const library = await call('GET', '/api/native/solio/library', { bearer: token(ALICE) });
  assert.equal(library.data.version, 1);
  assert.equal(library.data.mode, 'pg_live');
  assert.equal(library.data.owned[0].orderId, id);
  assert.ok(library.data.owned[0].downloads.pdf);
  assert.equal(library.data.catalog[0].bookId, 'ai-manual-v1');
  assert.ok(!library.text.includes(PORTONE_ENV.PORTONE_API_SECRET));
  assert.equal((await call('GET', '/api/native/solio/library')).status, 401);

  // 비회원 웹 구매 → 웹훅으로 결제 확정 → 코드로 서재 연결
  const guest = await call('POST', '/api/store/orders', { json: order({ productId: 'ai-manual-24w' }), headers: { Origin: 'https://synk.im' } });
  const guestId = guest.data.order.orderId;
  const event = JSON.stringify({ type: 'Transaction.Paid', timestamp: NOW, data: { paymentId: guestId, storeId: 'store-fixture-1', transactionId: 'tx-1' } });
  const forged = await call('POST', '/api/store/webhooks/portone', { raw: event, headers: { ...signWebhook(event, { secret: 'whsec_' + Buffer.from('forged').toString('base64'), timestamp: Math.floor(Date.now() / 1000) }) } });
  assert.equal(forged.status, 401);
  assert.equal(app.store.get(BOOK_KINDS.orders, guestId).status, 'PENDING_PAYMENT');
  const cheapEvent = await call('POST', '/api/store/webhooks/portone', { raw: event, headers: signWebhook(event, { timestamp: Math.floor(Date.now() / 1000) }) });
  // 흉내 PG는 39000원이라고 답한다 → 59000원 주문은 승인하지 않는다
  assert.equal(cheapEvent.data.error.code, 'AMOUNT_MISMATCH');
  assert.equal(app.store.get(BOOK_KINDS.orders, guestId).status, 'PENDING_PAYMENT');
  const okMock = pgMock({ total: 59000 });
  // 같은 서버에서 금액이 맞는 결제사 응답으로 다시 보낸다
  mock.calls.length = 0;
  const paidServer = await companyServer(t, { env: PORTONE_ENV, fetcher: okMock.fetcher });
  const guest2 = await paidServer.call('POST', '/api/store/orders', { json: order({ productId: 'ai-manual-24w' }) });
  const guest2Id = guest2.data.order.orderId;
  const event2 = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: guest2Id, storeId: 'store-fixture-1' } });
  const hook = await paidServer.call('POST', '/api/store/webhooks/portone', { raw: event2, headers: signWebhook(event2, { timestamp: Math.floor(Date.now() / 1000) }) });
  assert.equal(hook.status, 200);
  assert.equal(hook.data.status, 'PAID');
  const hookAgain = await paidServer.call('POST', '/api/store/webhooks/portone', { raw: event2, headers: signWebhook(event2, { timestamp: Math.floor(Date.now() / 1000) }) });
  assert.equal(hookAgain.data.duplicate, true);
  assert.equal(paidServer.app.store.count(BOOK_KINDS.codes), 1);
  const receipt = await paidServer.call('GET', `/api/store/orders/${guest2Id}`, { headers: { 'X-Receipt-Token': guest2.data.receiptToken } });
  const accessCode = receipt.data.order.accessCode;
  assert.match(accessCode, /^SYNK-/);
  // 오코드 거부
  const wrong = await paidServer.call('POST', '/api/native/solio/library/claim', { json: { orderId: guest2Id, accessCode: 'SYNK-AAAA-BBBB' }, bearer: paidServer.token(BOB) });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.data.error.code, 'INVALID_CODE');
  assert.equal((await paidServer.call('POST', '/api/native/solio/library/claim', { json: { orderId: guest2Id, accessCode }, })).status, 401);
  assert.equal((await paidServer.call('POST', '/api/native/solio/library/claim', { json: { orderId: guest2Id, accessCode, accountId: ALICE }, bearer: paidServer.token(BOB) })).status, 400);
  // 정상 연결 + 멱등
  const claimed = await paidServer.call('POST', '/api/native/solio/library/claim', { json: { orderId: guest2Id, accessCode: accessCode.toLowerCase() }, bearer: paidServer.token(BOB) });
  assert.equal(claimed.status, 200);
  assert.equal(claimed.data.duplicate, false);
  assert.equal(claimed.data.owned.orderId, guest2Id);
  assert.equal((await paidServer.call('POST', '/api/native/solio/library/claim', { json: { orderId: guest2Id, accessCode }, bearer: paidServer.token(BOB) })).data.duplicate, true);
  // 다른 계정이 같은 코드로 가져가려 하면 409
  const stolen = await paidServer.call('POST', '/api/native/solio/library/claim', { json: { orderId: guest2Id, accessCode }, bearer: paidServer.token(ALICE) });
  assert.equal(stolen.status, 409);
  assert.equal(stolen.data.error.code, 'ALREADY_CLAIMED');
  assert.equal((await paidServer.call('GET', '/api/native/solio/library', { bearer: paidServer.token(BOB) })).data.owned.length, 1);
  assert.equal((await paidServer.call('GET', '/api/native/solio/library', { bearer: paidServer.token(ALICE) })).data.owned.length, 0);
  // [A8] 코드로 서재에 연결만 해서는 웹북 활성화가 아니다. 7일 환불 가능 상태를 유지한다
  assert.equal(paidServer.app.store.get(BOOK_KINDS.orders, guest2Id).codeActivatedAt, undefined);
  // DB 어디에도 원문 코드 · 이메일이 평문으로 없다
  const raw = paidServer.app.store.db.prepare('SELECT body FROM documents WHERE kind LIKE ?').all('book%').map(row => row.body).join('\n');
  assert.ok(!raw.includes(accessCode) && !raw.includes('reader@example.test'));
});

test('HTTP 8: 관리자 mark-paid와 환불 가드(REFUND_RESTRICTED, force)', async t => {
  const { call, staff, origin, app } = await companyServer(t);
  const admin = staff('admin'), member = staff('member');
  const made = await call('POST', '/api/store/orders', { json: order({ paymentMethod: 'transfer', receiptType: 'biz', receiptNumber: '123-45-67890' }) });
  const id = made.data.order.orderId;
  const adminHeaders = who => ({ Cookie: who.cookie, Origin: origin, 'X-CSRF-Token': who.csrf });
  assert.equal((await call('GET', '/api/admin/book-orders')).status, 401);
  assert.equal((await call('GET', '/api/admin/book-orders', { headers: { Cookie: member.cookie } })).status, 403);
  const list = await call('GET', '/api/admin/book-orders', { headers: { Cookie: admin.cookie } });
  assert.equal(list.status, 200);
  assert.equal(list.data.orders[0].email, 'reader@example.test');
  assert.equal(list.data.orders[0].receiptNumber, '123-45-67890');
  assert.equal((await call('POST', `/api/admin/book-orders/${id}/mark-paid`, { json: { paidAmount: 39000 }, headers: { Cookie: admin.cookie, Origin: origin } })).status, 403);
  assert.equal((await call('POST', `/api/admin/book-orders/${id}/mark-paid`, { json: { paidAmount: 39000 }, headers: { ...adminHeaders(admin), Origin: 'https://synk.im' } })).status, 403);
  assert.equal((await call('POST', `/api/admin/book-orders/${id}/mark-paid`, { json: { paidAmount: 39000 }, headers: adminHeaders(member) })).status, 403);
  assert.equal((await call('POST', `/api/admin/book-orders/${id}/mark-paid`, { json: { paidAmount: 100 }, headers: adminHeaders(admin) })).data.error.code, 'AMOUNT_MISMATCH');
  const paid = await call('POST', `/api/admin/book-orders/${id}/mark-paid`, { json: { paidAmount: 39000 }, headers: adminHeaders(admin) });
  assert.equal(paid.status, 200);
  assert.equal(paid.data.order.status, 'PAID');
  assert.ok(paid.data.accessCode);
  assert.equal((await call('POST', `/api/admin/book-orders/${id}/mark-paid`, { json: { paidAmount: 39000 }, headers: adminHeaders(admin) })).data.duplicate, true);
  assert.ok(app.store.all('audit').some(row => row.action === 'book-order-marked-paid' && row.subject === id));
  // 내려받으면 환불 제한, force로만 환불
  const books = createBookStore({ store: app.store, env: {} });
  books.recordUsage(id, 'download');
  const restricted = await call('POST', `/api/admin/book-orders/${id}/refund`, { json: { reason: '단순 변심' }, headers: adminHeaders(admin) });
  assert.equal(restricted.status, 409);
  assert.equal(restricted.data.error.code, 'REFUND_RESTRICTED');
  assert.deepEqual(restricted.data.error.reasons, ['DOWNLOADED']);
  assert.equal((await call('POST', `/api/admin/book-orders/${id}/refund`, { json: { force: 'yes' }, headers: adminHeaders(admin) })).status, 400);
  const forced = await call('POST', `/api/admin/book-orders/${id}/refund`, { json: { force: true, reason: '파일 오류' }, headers: adminHeaders(admin) });
  assert.equal(forced.status, 200);
  assert.equal(forced.data.order.status, 'REFUNDED');
  assert.equal(forced.data.forced, true);
  // 미사용 주문은 force 없이 환불
  const second = await call('POST', '/api/store/orders', { json: order() });
  const secondId = second.data.order.orderId;
  await call('POST', `/api/admin/book-orders/${secondId}/mark-paid`, { json: { paidAmount: 39000 }, headers: adminHeaders(admin) });
  const refund = await call('POST', `/api/admin/book-orders/${secondId}/refund`, { json: {}, headers: adminHeaders(admin) });
  assert.equal(refund.status, 200);
  assert.equal(refund.data.canRefund, true);
  assert.equal((await call('GET', `/api/store/orders/${secondId}`, { headers: { 'X-Receipt-Token': second.data.receiptToken } })).data.order.status, 'REFUNDED');
});

test('HTTP: 주문 생성 분당 20회 제한', async t => {
  const { call } = await companyServer(t);
  const statuses = [];
  for (let i = 0; i < 22; i++) statuses.push((await call('POST', '/api/store/orders', { json: order({ consentAccepted: false }) })).status);
  assert.equal(statuses.filter(status => status === 400).length, 20);
  assert.deepEqual(statuses.slice(20), [429, 429]);
});

test('HTTP 10: consentVersion 수락, 내려받기 토큰 검증·환불 제한 자동 기록, 서재 비밀번호 반환', async t => {
  // [GB2] 호스트에 파일 길 환경 변수가 있어도 결정적으로 '파일 없음' 경로를 탄다
  withEnv(t, { SYNK_BOOK_PDF_PATH: '', SYNK_BOOK_KIT_PATH: '' });
  const { call, staff, token, origin } = await companyServer(t);
  const admin = staff('admin');
  const adminHeaders = { Cookie: admin.cookie, Origin: origin, 'X-CSRF-Token': admin.csrf };
  const made = await call('POST', '/api/store/orders', { json: order({ consentVersion: '2026-12-v1', source: 'solio-app' }), bearer: token(ALICE) });
  assert.equal(made.status, 201);
  const id = made.data.order.orderId;
  const paid = await call('POST', `/api/admin/book-orders/${id}/mark-paid`, { json: { paidAmount: 39000 }, headers: adminHeaders });
  assert.equal(paid.status, 200);
  const lib = await call('GET', '/api/native/solio/library', { bearer: token(ALICE) });
  assert.equal(lib.status, 200);
  assert.equal(lib.data.owned[0].accessCode, paid.data.accessCode);
  const pdfTok = lib.data.owned[0].downloads.pdf;
  assert.equal((await call('GET', '/api/store/downloads/pdf?token=bad')).status, 403);
  assert.equal((await call('GET', `/api/store/downloads/kit?token=${encodeURIComponent(pdfTok)}`)).status, 403);
  const dl = await call('GET', `/api/store/downloads/pdf?token=${encodeURIComponent(pdfTok)}`);
  assert.equal(dl.status, 200);
  assert.equal(dl.data.orderId, id);
  assert.equal(dl.data.ready, false);
  // [A1] 파일이 없어 내려받지 못했으면 환불 제한(downloadedAt)을 남기지 않는다
  const listed = await call('GET', '/api/admin/book-orders', { headers: { Cookie: admin.cookie } });
  assert.equal(listed.data.orders.find(row => row.orderId === id).downloadedAt, null);
  assert.equal(listed.data.orders.find(row => row.orderId === id).refund.canRefund, true);
});

/* ---- 교차 검수 ai-book-checkout-20261207 회귀 시험 ---- */
const sha = value => createHash('sha256').update(value).digest('hex');
async function paidPortone(t, { env = PORTONE_ENV, mock = pgMock(), accountId = ALICE } = {}) {
  const store = await tempStore(t), books = createBookStore({ store, env, fetcher: mock.fetcher });
  const made = books.createOrder(order(), { accountId, now: NOW });
  const paid = await books.confirmOrder(made.order.orderId, made.receiptToken, {}, { now: NOW });
  return { store, books, mock, id: made.order.orderId, made, paid };
}

test('[A2] 토스 승인 Idempotency-Key는 paymentKey마다 다르다(첫 카드 실패 뒤 다른 카드 재결제)', async t => {
  const store = await tempStore(t);
  const mock = pgMock({ tossStatus: body => body.paymentKey === 'pk_declined' ? 'ABORTED' : 'DONE' });
  const books = createBookStore({ store, env: TOSS_ENV, fetcher: mock.fetcher });
  const made = books.createOrder(order(), { now: NOW });
  const id = made.order.orderId;
  await assert.rejects(books.confirmOrder(id, made.receiptToken, { paymentKey: 'pk_declined' }), error => error.code === 'PAYMENT_NOT_CONFIRMED');
  const paid = await books.confirmOrder(id, made.receiptToken, { paymentKey: 'pk_second_card' });
  assert.equal(paid.order.status, 'PAID');
  const keys = mock.calls.map(call => call.init.headers['Idempotency-Key']);
  assert.deepEqual(keys, [`${id}:${sha('pk_declined').slice(0, 24)}`, `${id}:${sha('pk_second_card').slice(0, 24)}`]);
  assert.notEqual(keys[0], keys[1]);
  assert.ok(!keys.some(key => key.includes('pk_')));
});

test('[A6] settleOrderPaid 중복 응답에 accessCode · entitled가 최상위에 있다(서재 미연결 · 회수 후 포함)', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {} });
  const made = books.createOrder(order({ paymentMethod: 'transfer' }), { now: NOW });
  const first = books.settleOrderPaid(made.order.orderId, { pgProvider: 'manual', paidAmount: 39000, now: NOW });
  const again = books.settleOrderPaid(made.order.orderId, { pgProvider: 'manual', paidAmount: 39000, now: NOW });
  assert.equal(again.duplicate, true);
  assert.equal(again.accessCode, first.accessCode);
  assert.equal(again.entitled, false);
  assert.deepEqual(Object.keys(again).sort(), Object.keys(first).sort());
  books.claimOrderForAccount(BOB, { orderId: made.order.orderId, accessCode: first.accessCode }, NOW);
  assert.equal(books.settleOrderPaid(made.order.orderId, { pgProvider: 'manual', now: NOW }).entitled, true);
});

test('[A7] requestId 재전송은 이메일 · 증빙 종류 · 증빙 번호까지 같아야 한다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {} });
  const base = order({ requestId: REQ, receiptType: 'cash', receiptNumber: '010-1234-5678' });
  const first = books.createOrder(base, { accountId: ALICE, now: NOW });
  assert.equal(books.createOrder({ ...base, email: 'READER@example.test' }, { accountId: ALICE, now: NOW }).order.orderId, first.order.orderId);
  for (const change of [{ email: 'other@example.test' }, { receiptType: 'biz' }, { receiptNumber: '010-0000-0000' }, { receiptType: 'none', receiptNumber: '' }, { productId: 'ai-manual-24w' }, { paymentMethod: 'transfer' }])
    assert.throws(() => books.createOrder({ ...base, ...change }, { accountId: ALICE, now: NOW }), error => error.status === 409 && error.code === 'REQUEST_CONFLICT', JSON.stringify(change));
  assert.equal(store.count(BOOK_KINDS.orders), 1);
});

test('[A8] 서재 연결은 codeActivatedAt을 남기지 않고 7일 환불이 가능하다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {} });
  const made = books.createOrder(order({ paymentMethod: 'transfer' }), { now: NOW });
  const paid = books.settleOrderPaid(made.order.orderId, { pgProvider: 'manual', paidAmount: 39000, now: NOW });
  books.claimOrderForAccount(ALICE, { orderId: made.order.orderId, accessCode: paid.accessCode }, NOW);
  const row = store.get(BOOK_KINDS.orders, made.order.orderId);
  assert.equal(row.codeActivatedAt, undefined);
  assert.deepEqual(books.refundEligibility(row, NOW), { canRefund: true, reasons: [] });
  // 실제 웹북 로그인 기록이 남으면 그때부터 제한
  books.recordUsage(made.order.orderId, 'code_activate', NOW);
  assert.deepEqual(books.refundEligibility(store.get(BOOK_KINDS.orders, made.order.orderId), NOW).reasons, ['CODE_ACTIVATED']);
});

test('[GA1] 포트원 환불: 결제사 취소가 실패하면 PAID 유지, 성공해야 REFUNDED, pgCancelRequired는 주문에 남는다', async t => {
  const failing = await paidPortone(t, { mock: pgMock({ cancelHttp: 400 }) });
  await assert.rejects(failing.books.refundOrder(failing.id, { reason: '단순 변심', now: NOW }), error => error.status === 502 && error.code === 'PG_CANCEL_FAILED');
  assert.equal(failing.store.get(BOOK_KINDS.orders, failing.id).status, 'PAID');
  assert.equal(failing.store.get(BOOK_KINDS.entitlements, failing.id).revokedAt, null);
  const offline = await paidPortone(t, { mock: pgMock({ cancelThrows: true }) });
  // [GA2] 연결 끊김은 결과 모름: 결제사 조회로 대조해 아직 PAID(취소 안 됨)면 잠금을 걷고 502(다시 시도 가능)
  await assert.rejects(offline.books.refundOrder(offline.id, { now: NOW }), error => error.status === 502 && error.code === 'PG_CANCEL_FAILED' && error.retryable === true);
  assert.equal(offline.store.get(BOOK_KINDS.orders, offline.id).refundingAt, null);
  assert.equal(offline.store.get(BOOK_KINDS.orders, offline.id).status, 'PAID');
  const refusedBody = await paidPortone(t, { mock: pgMock({ portoneCancelStatus: 'FAILED' }) });
  await assert.rejects(refusedBody.books.refundOrder(refusedBody.id, { now: NOW }), error => error.code === 'PG_CANCEL_FAILED');

  const ok = await paidPortone(t);
  const result = await ok.books.refundOrder(ok.id, { reason: '단순 변심', now: NOW });
  assert.equal(result.order.status, 'REFUNDED');
  assert.equal(result.pgCancelRequired, true);
  assert.equal(result.pgCancelled, true);
  const cancel = ok.mock.calls.at(-1);
  assert.equal(cancel.url, `https://api.portone.io/payments/${encodeURIComponent(ok.id)}/cancel`);
  assert.equal(cancel.init.method, 'POST');
  assert.deepEqual(JSON.parse(cancel.init.body), { storeId: PORTONE_ENV.PORTONE_STORE_ID, reason: '단순 변심' });
  const stored = ok.store.get(BOOK_KINDS.orders, ok.id);
  assert.equal(stored.pgCancelRequired, true);
  assert.ok(stored.pgCancelledAt);
  assert.ok(ok.store.get(BOOK_KINDS.entitlements, ok.id).revokedAt);
  const calls = ok.mock.calls.length;
  const retry = await ok.books.refundOrder(ok.id, { now: NOW });
  assert.equal(retry.duplicate, true);
  assert.equal(retry.pgCancelRequired, true);
  assert.equal(ok.mock.calls.length, calls);

  // 관리자가 결제사 화면에서 이미 취소: 외부 호출 없이 환불, pgCancelRequired=false가 재시도에도 유지
  const skipped = await paidPortone(t);
  const before = skipped.mock.calls.length;
  const skip = await skipped.books.refundOrder(skipped.id, { skipPgCancel: true, now: NOW });
  assert.equal(skip.order.status, 'REFUNDED');
  assert.equal(skip.pgCancelRequired, false);
  assert.equal(skipped.mock.calls.length, before);
  assert.equal(skipped.store.get(BOOK_KINDS.orders, skipped.id).pgCancelRequired, false);
  assert.equal((await skipped.books.refundOrder(skipped.id, { now: NOW })).pgCancelRequired, false);
  await assert.rejects(skipped.books.refundOrder(skipped.id, { skipPgCancel: 'yes', now: NOW }), error => error.code === 'INVALID_INPUT');
});

test('[GA1] 토스 환불은 토스 취소 API, 수동 정산은 외부 호출 없이 pgCancelRequired=false', async t => {
  const store = await tempStore(t), mock = pgMock();
  const books = createBookStore({ store, env: TOSS_ENV, fetcher: mock.fetcher });
  const made = books.createOrder(order(), { now: NOW });
  await books.confirmOrder(made.order.orderId, made.receiptToken, { paymentKey: 'pk_toss/1' }, { now: NOW });
  const result = await books.refundOrder(made.order.orderId, { now: NOW });
  assert.equal(result.order.status, 'REFUNDED');
  const cancel = mock.calls.at(-1);
  assert.equal(cancel.url, `https://api.tosspayments.com/v1/payments/${encodeURIComponent('pk_toss/1')}/cancel`);
  assert.deepEqual(Object.keys(JSON.parse(cancel.init.body)), ['cancelReason']);
  assert.ok(JSON.parse(cancel.init.body).cancelReason);
  const failing = createBookStore({ store, env: TOSS_ENV, fetcher: pgMock({ cancelHttp: 403 }).fetcher });
  const second = books.createOrder(order(), { now: NOW });
  await books.confirmOrder(second.order.orderId, second.receiptToken, { paymentKey: 'pk_toss_2' }, { now: NOW });
  await assert.rejects(failing.refundOrder(second.order.orderId, { now: NOW }), error => error.code === 'PG_CANCEL_FAILED');
  assert.equal(store.get(BOOK_KINDS.orders, second.order.orderId).status, 'PAID');
  // 수동 정산(국내 PG가 꺼져 있을 때 받은 예약 접수 주문)
  const manual = createBookStore({ store, env: {} }).createOrder(order({ paymentMethod: 'transfer' }), { now: NOW });
  books.settleOrderPaid(manual.order.orderId, { pgProvider: 'manual', paidAmount: 39000, now: NOW });
  const calls = mock.calls.length;
  const manualRefund = await books.refundOrder(manual.order.orderId, { now: NOW });
  assert.equal(manualRefund.pgCancelRequired, false);
  assert.equal(mock.calls.length, calls);
  // cancelPgPayment 단독: 키가 없으면 503
  await assert.rejects(cancelPgPayment({ id: 'SYNK-202612-AAAAAA', pgProvider: 'portone-v2', pgPaymentId: 'SYNK-202612-AAAAAA' }, '', { fetcher: mock.fetcher, pgConfig: resolvePgConfig({}) }), error => error.status === 503 && error.code === 'PG_CANCEL_FAILED');
});

test('[GA2] 포트원 Transaction.Cancelled 웹훅: 조회로 CANCELLED 확인 뒤 환불 · 코드 · 서재 권한 회수, 멱등', async t => {
  const { store, books, mock, id } = await paidPortone(t);
  const event = JSON.stringify({ type: 'Transaction.Cancelled', data: { paymentId: id, storeId: PORTONE_ENV.PORTONE_STORE_ID } });
  // 결제사가 아직 PAID라고 하면 웹훅만 믿고 환불하지 않는다
  const early = await books.handlePortoneWebhook(event, signWebhook(event), { now: NOW });
  assert.equal(early.ignored, true);
  assert.equal(store.get(BOOK_KINDS.orders, id).status, 'PAID');
  mock.state.status = 'CANCELLED';
  const done = await books.handlePortoneWebhook(event, signWebhook(event), { now: NOW });
  assert.deepEqual([done.status, done.duplicate], ['REFUNDED', false]);
  const lookup = mock.calls.at(-1);
  assert.equal(lookup.url, `https://api.portone.io/payments/${encodeURIComponent(id)}?storeId=${encodeURIComponent(PORTONE_ENV.PORTONE_STORE_ID)}`);
  const row = store.get(BOOK_KINDS.orders, id);
  assert.equal(row.status, 'REFUNDED');
  assert.equal(row.accessCodeSecret, null);
  assert.equal(row.pgCancelRequired, false);
  assert.ok(store.get(BOOK_KINDS.codes, row.accessCodeHash).revokedAt);
  assert.ok(store.get(BOOK_KINDS.entitlements, id).revokedAt);
  assert.equal(books.library(ALICE, { now: NOW }).owned.length, 0);
  const again = await books.handlePortoneWebhook(event, signWebhook(event), { now: NOW });
  assert.equal(again.duplicate, true);
  const forged = JSON.stringify({ type: 'Transaction.Cancelled', data: { paymentId: id } });
  await assert.rejects(books.handlePortoneWebhook(forged, signWebhook(forged, { secret: 'whsec_' + Buffer.from('x').toString('base64') }), { now: NOW }), error => error.code === 'INVALID_SIGNATURE');
});

test('[GA3] 포트원 TEST 채널 결제는 거부, SYNK_BOOK_ALLOW_TEST_CHANNEL=1일 때만 허용', async t => {
  const store = await tempStore(t), mock = pgMock({ channelType: 'TEST' });
  const books = createBookStore({ store, env: PORTONE_ENV, fetcher: mock.fetcher });
  assert.equal(books.pgConfig.allowTestChannel, false);
  const made = books.createOrder(order(), { now: NOW });
  await assert.rejects(books.confirmOrder(made.order.orderId, made.receiptToken, {}), error => error.status === 402 && error.code === 'TEST_PAYMENT_REJECTED');
  assert.equal(store.get(BOOK_KINDS.orders, made.order.orderId).status, 'PENDING_PAYMENT');
  assert.equal(store.count(BOOK_KINDS.codes), 0);
  const allowed = createBookStore({ store, env: { ...PORTONE_ENV, SYNK_BOOK_ALLOW_TEST_CHANNEL: '1' }, fetcher: mock.fetcher });
  assert.equal((await allowed.confirmOrder(made.order.orderId, made.receiptToken, {})).order.status, 'PAID');
  const live = await verifyPgPayment({ id: 'SYNK-202612-LIVE22', amount: 39000 }, {}, { fetcher: pgMock({ channelType: 'LIVE' }).fetcher, pgConfig: resolvePgConfig(PORTONE_ENV) });
  assert.equal(live.paidAmount, 39000);
});

test('[GA9] 결제사 전환 중: 주문을 연 결제사 키가 남아 있으면 확인된다', async t => {
  const store = await tempStore(t), mock = pgMock();
  const portoneOrder = createBookStore({ store, env: PORTONE_ENV, fetcher: mock.fetcher }).createOrder(order(), { now: NOW });
  const tossOrder = createBookStore({ store, env: TOSS_ENV, fetcher: mock.fetcher }).createOrder(order(), { now: NOW });
  // 기본 결제사를 토스로 바꿨지만 포트원 키는 남아 있다
  const switched = createBookStore({ store, env: { ...PORTONE_ENV, ...TOSS_ENV, SYNK_BOOK_PG_PROVIDER: 'toss' }, fetcher: mock.fetcher });
  assert.equal(switched.pgConfig.provider, 'toss');
  const paid = await switched.confirmOrder(portoneOrder.order.orderId, portoneOrder.receiptToken, {});
  assert.equal(paid.order.status, 'PAID');
  assert.equal(store.get(BOOK_KINDS.orders, portoneOrder.order.orderId).pgProvider, 'portone-v2');
  // 반대로 포트원으로 바꿨어도 토스 시크릿이 있으면 토스 주문 확인
  const back = createBookStore({ store, env: { ...PORTONE_ENV, TOSS_SECRET_KEY: TOSS_ENV.TOSS_SECRET_KEY }, fetcher: mock.fetcher });
  assert.equal(back.pgConfig.provider, 'portone-v2');
  assert.equal((await back.confirmOrder(tossOrder.order.orderId, tossOrder.receiptToken, { paymentKey: 'pk_switch' })).order.status, 'PAID');
  // 해당 결제사 키가 아예 없으면 PG_NOT_READY
  const third = createBookStore({ store, env: TOSS_ENV, fetcher: mock.fetcher }).createOrder(order(), { now: NOW });
  await assert.rejects(createBookStore({ store, env: PORTONE_ENV, fetcher: mock.fetcher }).confirmOrder(third.order.orderId, third.receiptToken, { paymentKey: 'pk_x' }), error => error.code === 'PG_NOT_READY');
});

test('[GA7] 솔리오 서재 · 연결은 웹 토큰 폴백을 받지 않고, 공개 주문 접수만 받는다', async t => {
  const { call, token } = await companyServer(t, { env: PORTONE_ENV, fetcher: pgMock().fetcher });
  const web = token(ALICE, { client_id: PORTAL_ENTRY_IDENTITY.clientId });
  const headers = { Origin: 'https://synk.im' };
  const made = await call('POST', '/api/store/orders', { json: order(), bearer: web, headers });
  assert.equal(made.status, 201);
  assert.equal(made.data.order.linkedToAccount, true);
  const library = await call('GET', '/api/native/solio/library', { bearer: web, headers });
  assert.equal(library.status, 403);
  assert.equal(library.data.error.code, 'CLIENT_FORBIDDEN');
  const claim = await call('POST', '/api/native/solio/library/claim', { json: { orderId: made.data.order.orderId, accessCode: 'SYNK-AAAA-BBBB' }, bearer: web, headers });
  assert.equal(claim.status, 403);
  assert.equal(claim.data.error.code, 'CLIENT_FORBIDDEN');
  assert.equal((await call('GET', '/api/native/solio/library', { bearer: token(ALICE) })).status, 200);
});

test('[GA1] HTTP 관리자 환불: 결제사 취소 실패는 502 PG_CANCEL_FAILED, skipPgCancel만 외부 호출 생략', async t => {
  const mock = pgMock({ cancelHttp: 500 });
  const { call, staff, origin, app } = await companyServer(t, { env: PORTONE_ENV, fetcher: mock.fetcher });
  const admin = staff('admin'), headers = { Cookie: admin.cookie, Origin: origin, 'X-CSRF-Token': admin.csrf };
  const made = await call('POST', '/api/store/orders', { json: order() });
  const id = made.data.order.orderId;
  assert.equal((await call('POST', `/api/store/orders/${id}/confirm`, { json: { receiptToken: made.data.receiptToken } })).data.order.status, 'PAID');
  const failed = await call('POST', `/api/admin/book-orders/${id}/refund`, { json: { reason: '변심' }, headers });
  assert.equal(failed.status, 502);
  assert.equal(failed.data.error.code, 'PG_CANCEL_FAILED');
  assert.equal(app.store.get(BOOK_KINDS.orders, id).status, 'PAID');
  assert.equal((await call('POST', `/api/admin/book-orders/${id}/refund`, { json: { skipPgCancel: 'true' }, headers })).status, 400);
  const skipped = await call('POST', `/api/admin/book-orders/${id}/refund`, { json: { skipPgCancel: true, reason: '콘솔에서 취소함' }, headers });
  assert.equal(skipped.status, 200);
  assert.equal(skipped.data.order.status, 'REFUNDED');
  assert.equal(skipped.data.pgCancelRequired, false);
  const retry = await call('POST', `/api/admin/book-orders/${id}/refund`, { json: {}, headers });
  assert.equal(retry.data.duplicate, true);
  assert.equal(retry.data.pgCancelRequired, false);
  assert.ok(app.store.all('audit').some(row => row.action === 'book-order-refunded' && row.subject === id));
});

/* 내려받기: 관리자 정산 → 서재 토큰 → 파일 길 바꿔 가며 */
async function downloadFixture(t, envPath) {
  const server = await companyServer(t);
  const admin = server.staff('admin'), headers = { Cookie: admin.cookie, Origin: server.origin, 'X-CSRF-Token': admin.csrf };
  const made = await server.call('POST', '/api/store/orders', { json: order({ source: 'solio-app' }), bearer: server.token(ALICE) });
  const id = made.data.order.orderId;
  await server.call('POST', `/api/admin/book-orders/${id}/mark-paid`, { json: { paidAmount: 39000 }, headers });
  const lib = await server.call('GET', '/api/native/solio/library', { bearer: server.token(ALICE) });
  const previous = process.env.SYNK_BOOK_PDF_PATH;
  if (envPath === undefined) delete process.env.SYNK_BOOK_PDF_PATH; else process.env.SYNK_BOOK_PDF_PATH = envPath;
  t.after(() => { if (previous === undefined) delete process.env.SYNK_BOOK_PDF_PATH; else process.env.SYNK_BOOK_PDF_PATH = previous; });
  const downloadedAt = () => server.app.store.get(BOOK_KINDS.orders, id).downloadedAt;
  return { ...server, id, pdf: lib.data.owned[0].downloads.pdf, downloadedAt, adminHeaders: headers };
}

test('[A1] 파일 경로가 없거나 파일이 없으면 ready:false이고 downloadedAt을 남기지 않는다, 파일을 연 뒤에만 기록', async t => {
  const unset = await downloadFixture(t, undefined);
  const none = await unset.call('GET', `/api/store/downloads/pdf?token=${encodeURIComponent(unset.pdf)}`);
  assert.deepEqual([none.status, none.data.ready], [200, false]);
  assert.equal(unset.downloadedAt(), undefined);
  const directory = await mkdtemp(join(tmpdir(), 'synk-book-file-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  process.env.SYNK_BOOK_PDF_PATH = join(directory, 'missing.pdf');
  const missing = await unset.call('GET', `/api/store/downloads/pdf?token=${encodeURIComponent(unset.pdf)}`);
  assert.deepEqual([missing.status, missing.data.ready], [200, false]);
  assert.equal(unset.downloadedAt(), undefined);
  const file = join(directory, 'manual.pdf');
  await writeFile(file, '%PDF-fixture');
  process.env.SYNK_BOOK_PDF_PATH = file;
  const ok = await unset.call('GET', `/api/store/downloads/pdf?token=${encodeURIComponent(unset.pdf)}`);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-type'), 'application/pdf');
  assert.equal(ok.text, '%PDF-fixture');
  assert.ok(unset.downloadedAt());
});

// 중간에 끊는 요청은 별도 소켓에서 첫 바이트만 읽는다. fetch의 취소 처리와 연결 풀에 의존하지 않는다.
async function interruptPdf(fixture, whilePaused) {
  const req = httpGet(fixture.base + `/api/store/downloads/pdf?token=${encodeURIComponent(fixture.pdf)}`, { agent: false });
  try {
    const [res] = await once(req, 'response');
    assert.equal(res.statusCode, 200);
    if (!res.readableLength) await once(res, 'readable');
    assert.equal(res.read(1)?.length, 1);
    assert.equal(res.complete, false);
    if (whilePaused) await whilePaused();
  } finally {
    req.destroy();
  }
}

test('[A5] 파일 열기 실패는 200 전에 503, 받는 중 끊기면 파일 스트림을 닫는다', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'synk-book-file-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'big.pdf');
  await writeFile(file, Buffer.alloc(32 * 1024 * 1024, 7));
  const fixture = await downloadFixture(t, file);
  const original = fs.createReadStream, opened = [];
  t.after(() => { fs.createReadStream = original; });
  // 열기 실패(EACCES)를 흉내 낸다
  fs.createReadStream = () => { const stream = new Readable({ read() {} }); queueMicrotask(() => stream.destroy(Object.assign(new Error('denied'), { code: 'EACCES' }))); return stream; };
  const denied = await fixture.call('GET', `/api/store/downloads/pdf?token=${encodeURIComponent(fixture.pdf)}`);
  assert.equal(denied.status, 503);
  assert.equal(denied.data.error.code, 'DOWNLOAD_UNAVAILABLE');
  assert.equal(fixture.downloadedAt(), undefined);
  // 실제 파일로 받다가 끊는다
  fs.createReadStream = (...args) => { const stream = original(...args); opened.push(stream); return stream; };
  await interruptPdf(fixture);
  for (let i = 0; i < 100 && !opened[0]?.destroyed; i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(opened.length, 1);
  assert.equal(opened[0].destroyed, true);
  // [GA5] 끝까지 받지 못하고 끊겼으면 내려받음(환불 제한)으로 기록하지 않는다
  assert.equal(fixture.downloadedAt(), undefined);
  // 서버는 계속 응답한다
  assert.equal((await fixture.call('GET', '/api/store/books')).status, 200);
});

/* ---- 다국어 · 다중통화(영어판 USD · 몽골어판 MNT). 원화가 아닌 주문은 예약 접수 뒤 관리자 수동 정산 ---- */
// 예전에 넣어 둔 Polar 환경 변수가 서버에 남아 있어도 아무 길도 열리지 않아야 한다
const STALE_POLAR_ENV = { POLAR_WEBHOOK_SECRET: 'polar_whs_fixture_secret_0123456789', POLAR_ACCESS_TOKEN: 'polar_oat_fixture_TOKEN', POLAR_CHECKOUT_URL_EN_12W: 'https://buy.polar.sh/polar_cl_en12',
  POLAR_CHECKOUT_URL_MN_12W: 'https://buy.polar.sh/polar_cl_mn12', POLAR_CHECKOUT_URLS: JSON.stringify({ 'ai-manual-en-24w': 'https://buy.polar.sh/polar_cl_en24' }) };
const GLOBAL_PREORDER = { mode: 'preorder_ready', provider: 'none' };
const enOrder = (extra = {}) => order({ productId: 'ai-manual-en-12w', ...extra });
const mnOrder = (extra = {}) => order({ productId: 'ai-manual-mn-12w', ...extra });
const failing = () => { const calls = []; return { calls, fetcher: async url => { calls.push(url); throw new Error('외부 호출 금지'); } }; };

test('[I18N-1] 영어판 · 몽골어판 원장 문구 · 금액, 한국어판은 lang만 추가되고 그대로다', () => {
  const ko = BOOK_CATALOG['ai-manual-v1'], en = BOOK_CATALOG['ai-manual-en-v1'], mn = BOOK_CATALOG['ai-manual-mn-v1'];
  assert.deepEqual(PAYMENT_METHODS, ['card', 'tosspay', 'kakaopay', 'naverpay', 'transfer', 'polar']);
  assert.deepEqual([ko.lang, ko.currency, ko.title, ko.plans['ai-manual-12w'].price, ko.plans['ai-manual-24w'].vat], ['ko', 'KRW', '실전 AI & 바이브 코딩 매뉴얼', 39000, 5364]);
  assert.deepEqual({ ...en, plans: undefined }, { bookId: 'ai-manual-en-v1', lang: 'en', title: 'Practical AI & Vibe Coding Manual', edition: 'English Edition Rev 1.3', author: 'Yuho', pages: 84, kitCount: 11, webbookUrl: 'https://synk.im/ai/manual/', currency: 'USD', plans: undefined });
  assert.deepEqual(en.plans['ai-manual-en-12w'], { productId: 'ai-manual-en-12w', name: '12 Weeks of Live Updates', subtitle: 'Monday AI Tool Radar & Live Webbook for 12 weeks', weeks: 12, price: 29, supplyPrice: 29, vat: 0 });
  assert.deepEqual(en.plans['ai-manual-en-24w'], { productId: 'ai-manual-en-24w', name: '24 Weeks of Live Updates', subtitle: 'Monday AI Tool Radar & Live Webbook for 24 weeks (+12 weeks, save $9)', weeks: 24, price: 49, supplyPrice: 49, vat: 0 });
  assert.deepEqual([mn.lang, mn.currency, mn.title, mn.edition, mn.author], ['mn', 'MNT', 'Практик AI & Вайб Кодинг Гарын Авлага', 'Монгол хэвлэл 1.3', 'Юүхо (Yuho)']);
  assert.deepEqual(mn.plans['ai-manual-mn-12w'], { productId: 'ai-manual-mn-12w', name: '12 долоо хоногийн шинэчлэлтэй', subtitle: 'Даваа гараг бүр AI хэрэгслийн зөвлөмжийн вэб ном 12 долоо хоног (₩22,000 / $15)', weeks: 12, price: 49000, supplyPrice: 49000, vat: 0, krwEquivalent: 22000, usdEquivalent: 15 });
  assert.deepEqual(mn.plans['ai-manual-mn-24w'], { productId: 'ai-manual-mn-24w', name: '24 долоо хоногийн шинэчлэлтэй', subtitle: 'Даваа гараг бүр AI зөвлөмжийн вэб ном 24 долоо хоног (+12 долоо хоног, ₮19,000 хэмнэнэ)', weeks: 24, price: 79000, supplyPrice: 79000, vat: 0, krwEquivalent: 35000, usdEquivalent: 25 });
  for (const book of [en, mn]) for (const plan of Object.values(book.plans)) assert.equal(plan.supplyPrice + plan.vat, plan.price);
  assert.throws(() => { en.plans['ai-manual-en-12w'].price = 1; });
  assert.deepEqual(publicCatalog().map(book => [book.bookId, book.lang, book.currency]), [['ai-manual-v1', 'ko', 'KRW'], ['ai-manual-en-v1', 'en', 'USD'], ['ai-manual-mn-v1', 'mn', 'MNT']]);
});

test('[I18N-2] 통화 격리: 포트원 · 토스가 켜져 있어도 USD · MNT 주문은 국내 PG 결제창을 열지 않고 예약 접수다', async t => {
  for (const env of [PORTONE_ENV, TOSS_ENV]) {
    const store = await tempStore(t), mock = failing(), books = createBookStore({ store, env, fetcher: mock.fetcher });
    const ko = books.createOrder(order(), { now: NOW });
    assert.deepEqual([ko.order.status, ko.order.currency, ko.order.lang, ko.order.payment.provider, ko.order.payment.currency], ['PENDING_PAYMENT', 'KRW', 'ko', env.SYNK_BOOK_PG_PROVIDER, 'KRW']);
    for (const [input, currency, lang, amount] of [[enOrder(), 'USD', 'en', 29], [mnOrder({ productId: 'ai-manual-mn-24w' }), 'MNT', 'mn', 79000]]) {
      const made = books.createOrder(input, { now: NOW });
      assert.deepEqual([made.order.status, made.order.mode, made.order.currency, made.order.lang, made.order.amount, made.order.vat], ['RESERVED', 'preorder_ready', currency, lang, amount, 0]);
      assert.deepEqual(made.order.payment, { provider: 'none', mode: 'preorder_ready', message: made.order.payment.message });
      const row = store.get(BOOK_KINDS.orders, made.order.orderId);
      assert.deepEqual([row.pgProvider, row.currency, row.lang], [null, currency, lang]);
      for (const key of ['storeId', 'channelKey', 'clientKey', 'paymentId']) assert.ok(!(key in made.order.payment), key);
      await assert.rejects(books.confirmOrder(made.order.orderId, made.receiptToken, { paymentKey: 'pk_x' }), error => error.code === 'PG_NOT_READY');
    }
    assert.equal(mock.calls.length, 0);
  }
});

test('[I18N-3] verifyPgPayment: 포트원 · 토스는 원화가 아닌 주문을 400 CURRENCY_MISMATCH로 막고 결제사를 부르지 않는다(변조된 줄 포함)', async t => {
  const store = await tempStore(t), mock = failing();
  const books = createBookStore({ store, env: PORTONE_ENV, fetcher: mock.fetcher });
  const made = books.createOrder(enOrder(), { now: NOW });
  const row = store.get(BOOK_KINDS.orders, made.order.orderId);
  for (const [env, pgProvider] of [[PORTONE_ENV, 'portone-v2'], [TOSS_ENV, 'toss']]) {
    const pgConfig = resolvePgConfig(env);
    await assert.rejects(verifyPgPayment({ ...row, status: 'PENDING_PAYMENT', pgProvider }, { paymentId: row.id, paymentKey: 'pk_x' }, { fetcher: mock.fetcher, pgConfig }), error => error.status === 400 && error.code === 'CURRENCY_MISMATCH');
    // 결제사 기록이 없는 주문도 기본 결제사(국내)로 가면 막힌다
    await assert.rejects(verifyPgPayment({ ...row, pgProvider: null }, { paymentId: row.id, paymentKey: 'pk_x' }, { fetcher: mock.fetcher, pgConfig }), error => error.code === 'CURRENCY_MISMATCH');
  }
  // 저장된 줄이 국내 PG로 변조돼도 결제창 정보가 나가지 않고, 확인 · 웹훅 모두 통화에서 멈춘다
  store.put(BOOK_KINDS.orders, row.id, { ...row, status: 'PENDING_PAYMENT', pgProvider: 'portone-v2', mode: 'pg_live' });
  assert.equal(books.readOrder(row.id, made.receiptToken, { now: NOW }).payment, undefined);
  await assert.rejects(books.confirmOrder(row.id, made.receiptToken, { paymentId: row.id }), error => error.code === 'CURRENCY_MISMATCH');
  const body = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: row.id, storeId: PORTONE_ENV.PORTONE_STORE_ID } });
  await assert.rejects(books.handlePortoneWebhook(body, signWebhook(body), { now: NOW }), error => error.code === 'CURRENCY_MISMATCH');
  assert.equal(store.get(BOOK_KINDS.orders, row.id).status, 'PENDING_PAYMENT');
  assert.equal(mock.calls.length, 0);
});

test('[I18N-4] 결제 수단 격리: 원화 주문은 polar 불가, USD는 card·polar, MNT는 card·polar·tosspay·transfer, 증빙 기본값은 none', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {} });
  const code = fn => { try { fn(); return 'OK'; } catch (error) { return `${error.status} ${error.code}`; } };
  assert.equal(code(() => books.createOrder(order({ paymentMethod: 'polar' }), { now: NOW })), '400 INVALID_INPUT');
  for (const paymentMethod of ['tosspay', 'kakaopay', 'naverpay', 'transfer']) assert.equal(code(() => books.createOrder(enOrder({ paymentMethod }), { now: NOW })), '400 INVALID_INPUT', paymentMethod);
  for (const paymentMethod of ['kakaopay', 'naverpay']) assert.equal(code(() => books.createOrder(mnOrder({ paymentMethod }), { now: NOW })), '400 INVALID_INPUT', paymentMethod);
  for (const paymentMethod of ['card', 'polar', 'tosspay', 'transfer']) assert.equal(code(() => books.createOrder(mnOrder({ paymentMethod }), { now: NOW })), 'OK', paymentMethod);
  assert.equal(code(() => books.createOrder(enOrder({ bookId: 'ai-manual-v1' }), { now: NOW })), '400 INVALID_INPUT');
  assert.equal(code(() => books.createOrder(mnOrder({ amount: 1 }), { now: NOW })), '400 INVALID_INPUT');
  const en = books.createOrder(enOrder({ paymentMethod: 'polar', bookId: 'ai-manual-en-v1' }), { now: NOW }), mn = books.createOrder(mnOrder(), { now: NOW });
  assert.deepEqual([en.order.receiptType, mn.order.receiptType, books.createOrder(order(), { now: NOW }).order.receiptType], ['none', 'none', 'cash']);
  assert.equal(store.get(BOOK_KINDS.orders, mn.order.orderId).usdEquivalent, 15);
});

test('[I18N-5] 예전 Polar 환경 변수가 남아 있어도 원화가 아닌 주문은 예약 접수, globalPg는 preorder_ready, 시크릿 · 링크는 어디에도 없다', async t => {
  for (const env of [STALE_POLAR_ENV, { ...PORTONE_ENV, ...STALE_POLAR_ENV }, { ...TOSS_ENV, ...STALE_POLAR_ENV }]) {
    const config = resolvePgConfig(env);
    assert.equal('globalPg' in config, false);
    assert.deepEqual(Object.keys(config.secrets).filter(key => /polar/i.test(key)), []);
    const store = await tempStore(t), mock = failing(), books = createBookStore({ store, env, fetcher: mock.fetcher });
    assert.equal('handlePolarWebhook' in books, false);
    const view = books.catalogView();
    assert.deepEqual(view.globalPg, GLOBAL_PREORDER);
    for (const input of [enOrder({ paymentMethod: 'polar' }), enOrder({ paymentMethod: 'card' }), enOrder({ productId: 'ai-manual-en-24w', paymentMethod: 'polar' }), mnOrder({ paymentMethod: 'card' }), mnOrder({ paymentMethod: 'polar' }), mnOrder({ paymentMethod: 'tosspay' }), mnOrder({ paymentMethod: 'transfer' })]) {
      const made = books.createOrder(input, { accountId: ALICE, now: NOW });
      assert.deepEqual([made.order.status, made.order.mode, made.order.payment], ['RESERVED', 'preorder_ready', { provider: 'none', mode: 'preorder_ready', message: made.order.payment.message }], JSON.stringify(input));
      assert.equal(store.get(BOOK_KINDS.orders, made.order.orderId).pgProvider, null);
      await assert.rejects(books.confirmOrder(made.order.orderId, made.receiptToken, {}, { now: NOW }), error => error.code === 'PG_NOT_READY');
    }
    const shown = JSON.stringify([config, { ...config }, view, books.library(ALICE, { now: NOW }), books.adminList({ now: NOW })]);
    for (const value of Object.values(STALE_POLAR_ENV)) assert.ok(!shown.includes(value));
    assert.ok(!shown.includes('buy.polar.sh'));
    assert.equal(mock.calls.length, 0);
  }
});

test('[I18N-MARK-PAID] 관리자 수동 정산: USD · MNT 주문은 주문 통화 · 금액으로 정산하고 서재에 lang · currency, 집계는 통화별로 따로 센다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: PORTONE_ENV, fetcher: failing().fetcher });
  // [GA4] 원화 주문은 국내 PG가 꺼져 있을 때 받은 예약 접수 주문이어야 수동 정산된다(온라인 결제 대기 주문은 수동 확정 금지)
  const ko = createBookStore({ store, env: {}, fetcher: failing().fetcher }).createOrder(order({ paymentMethod: 'transfer' }), { accountId: ALICE, now: NOW }).order.orderId;
  const en = books.createOrder(enOrder({ productId: 'ai-manual-en-24w' }), { accountId: ALICE, now: NOW }).order.orderId;
  const mn = books.createOrder(mnOrder({ paymentMethod: 'transfer' }), { accountId: ALICE, now: NOW }).order.orderId;
  assert.throws(() => books.settleOrderPaid(en, { pgProvider: 'manual', paidAmount: 29, now: NOW }), error => error.code === 'AMOUNT_MISMATCH');
  assert.throws(() => books.settleOrderPaid(mn, { pgProvider: 'manual', paidAmount: 15, now: NOW }), error => error.code === 'AMOUNT_MISMATCH');
  for (const [id, paidAmount] of [[ko, 39000], [en, 49], [mn, 49000]]) {
    const paid = books.settleOrderPaid(id, { pgProvider: 'manual', paidAmount, now: NOW, actor: 'admin:test' });
    assert.deepEqual([paid.order.status, paid.entitled, typeof paid.accessCode], ['PAID', true, 'string']);
  }
  const rows = [ko, en, mn].map(id => store.get(BOOK_KINDS.orders, id));
  assert.deepEqual(rows.map(row => [row.pgProvider, row.currency, row.paidAmount, row.settledCurrency, row.settledAmount]),
    [['manual', 'KRW', 39000, 'KRW', 39000], ['manual', 'USD', 49, 'USD', 49], ['manual', 'MNT', 49000, 'MNT', 49000]]);
  const owned = books.library(ALICE, { now: NOW }).owned;
  assert.deepEqual(owned.map(item => [item.lang, item.currency, item.productId]), [['ko', 'KRW', 'ai-manual-12w'], ['en', 'USD', 'ai-manual-en-24w'], ['mn', 'MNT', 'ai-manual-mn-12w']]);
  for (const item of owned) assert.equal(books.verifyDownloadToken(item.downloads.pdf, { now: NOW }).lang, item.lang);
  const admin = books.adminList({ now: NOW });
  assert.deepEqual([admin.totals.paidAmount, admin.totals.paidAmountByCurrency, admin.globalPg], [39000, { KRW: 39000, USD: 49, MNT: 49000 }, GLOBAL_PREORDER]);
  assert.deepEqual(admin.orders.find(row => row.orderId === mn).settledCurrency, 'MNT');
  // 수동 정산 주문 환불은 결제사 취소 없이 마감된다
  const refunded = await books.refundOrder(en, { now: NOW });
  assert.deepEqual([refunded.order.status, refunded.pgCancelRequired, refunded.pgCancelled], ['REFUNDED', false, false]);
  assert.deepEqual(books.adminList({ now: NOW }).totals.paidAmountByCurrency, { KRW: 39000, MNT: 49000 });
});

test('[REFUND-FLAG] 수동 정산 주문 환불은 pgCancelRequired=false, 정산 통화 · 금액은 주문 통화 · 결제 금액', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {}, fetcher: failing().fetcher });
  const id = books.createOrder(order(), { now: NOW }).order.orderId;
  books.settleOrderPaid(id, { pgProvider: 'manual', paidAmount: 39000, now: NOW });
  const manual = await books.refundOrder(id, { now: NOW });
  assert.equal(manual.pgCancelRequired, false);
  const row = store.get(BOOK_KINDS.orders, id);
  assert.deepEqual([row.settledCurrency, row.settledAmount], ['KRW', 39000]);
});

test('[SETTLE] settleOrderPaid: 정산 통화 · 금액은 언제나 주문 통화 · 결제 금액이고, 통화별 집계는 정산 칸이 없는 예전 줄도 같게 센다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {}, fetcher: failing().fetcher });
  const a = books.createOrder(mnOrder(), { now: NOW }).order.orderId;
  books.settleOrderPaid(a, { pgProvider: 'manual', paidAmount: 49000, now: NOW });
  assert.deepEqual([store.get(BOOK_KINDS.orders, a).settledCurrency, store.get(BOOK_KINDS.orders, a).settledAmount], ['MNT', 49000]);
  // 호출하는 쪽이 다른 정산 통화 · 금액을 넣어도 주문 통화 · 금액으로 남는다
  const b = books.createOrder(enOrder(), { now: NOW }).order.orderId;
  books.settleOrderPaid(b, { pgProvider: 'manual', paidAmount: 29, settledCurrency: 'MNT', settledAmount: 1, now: NOW });
  assert.deepEqual([store.get(BOOK_KINDS.orders, b).settledCurrency, store.get(BOOK_KINDS.orders, b).settledAmount], ['USD', 29]);
  assert.deepEqual(books.adminList({ now: NOW }).totals.paidAmountByCurrency, { MNT: 49000, USD: 29 });
  // 정산 칸이 없는 예전 줄, 엉뚱한 정산 칸이 남은 줄도 주문 통화 · paidAmount로 센다
  const { settledCurrency, settledAmount, ...legacy } = store.get(BOOK_KINDS.orders, a);
  store.put(BOOK_KINDS.orders, a, legacy);
  store.put(BOOK_KINDS.orders, b, { ...store.get(BOOK_KINDS.orders, b), settledCurrency: 'KRW', settledAmount: 99999 });
  const totals = books.adminList({ now: NOW }).totals;
  assert.deepEqual([totals.paidAmount, totals.paidAmountByCurrency], [0, { MNT: 49000, USD: 29 }]);
});

/* HTTP: 언어별 내려받기 파일 · 관리자 수동 정산 길 */
function withEnv(t, values) {
  const previous = {};
  for (const [key, value] of Object.entries(values)) { previous[key] = process.env[key]; if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  t.after(() => { for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
}

test('[HTTP-I18N] 관리자 mark-paid로 USD · MNT 정산 → 서재 · 주문 요약에 lang, 영어판 · 몽골어판은 자기 파일만 내려준다', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'synk-book-file-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const files = {};
  for (const name of ['ko.pdf', 'ko.zip', 'en.pdf', 'en.zip', 'mn.pdf', 'mn.zip']) { files[name] = join(directory, name); await writeFile(files[name], 'fixture-' + name); }
  // 영어판 파일 길은 아직 비워 둔다. 한국어 파일로 대신 나가면 안 된다
  withEnv(t, { SYNK_BOOK_PDF_PATH: files['ko.pdf'], SYNK_BOOK_KIT_PATH: files['ko.zip'], SYNK_BOOK_PDF_PATH_EN: undefined, SYNK_BOOK_KIT_PATH_EN: undefined, SYNK_BOOK_PDF_PATH_MN: files['mn.pdf'], SYNK_BOOK_KIT_PATH_MN: files['mn.zip'] });
  const server = await companyServer(t, { env: { ...PORTONE_ENV, ...STALE_POLAR_ENV }, fetcher: failing().fetcher });
  const { call, token, origin } = server, admin = server.staff('admin');
  const adminHeaders = { Cookie: admin.cookie, Origin: origin, 'X-CSRF-Token': admin.csrf };
  const books = await call('GET', '/api/store/books');
  assert.deepEqual(books.data.books.map(book => [book.bookId, book.lang, book.currency]), [['ai-manual-v1', 'ko', 'KRW'], ['ai-manual-en-v1', 'en', 'USD'], ['ai-manual-mn-v1', 'mn', 'MNT']]);
  assert.deepEqual([books.data.mode, books.data.pg.provider, books.data.globalPg], ['pg_live', 'portone-v2', GLOBAL_PREORDER]);
  for (const value of Object.values(STALE_POLAR_ENV)) assert.ok(!books.text.includes(value));
  // 걷어낸 Polar 웹훅 길은 도서 길이 아니다(도서 라우터가 받지 않고 서버 공통 인증 · 출처 확인에서 멈춘다)
  assert.equal(isBookStorePath('/api/store/webhooks/polar'), false);
  for (const [method, status] of [['GET', 401], ['POST', 403]]) assert.equal((await call(method, '/api/store/webhooks/polar', method === 'POST' ? { raw: '{}' } : {})).status, status, method);
  const en = await call('POST', '/api/store/orders', { json: enOrder({ source: 'solio-app', paymentMethod: 'polar' }), bearer: token(ALICE) });
  const mn = await call('POST', '/api/store/orders', { json: mnOrder({ source: 'solio-app', paymentMethod: 'tosspay' }), bearer: token(ALICE) });
  for (const [made, lang, currency] of [[en, 'en', 'USD'], [mn, 'mn', 'MNT']]) {
    assert.deepEqual([made.status, made.data.order.status, made.data.order.lang, made.data.order.currency, made.data.order.payment.provider], [201, 'RESERVED', lang, currency, 'none']);
  }
  const pending = await call('GET', '/api/native/solio/library', { bearer: token(ALICE) });
  assert.deepEqual(pending.data.pendingOrders.map(item => item.lang).sort(), ['en', 'mn']);
  assert.deepEqual(pending.data.globalPg, GLOBAL_PREORDER);
  const markPaid = (orderId, paidAmount, extra = {}) => call('POST', `/api/admin/book-orders/${orderId}/mark-paid`, { json: { paidAmount, ...extra }, headers: adminHeaders });
  // 정산 통화 · 금액을 따로 받지 않는다. 주문 통화 금액이 아니면 거부한다
  assert.equal((await markPaid(mn.data.order.orderId, 49000, { settledCurrency: 'USD' })).data.error.code, 'INVALID_INPUT');
  assert.equal((await markPaid(mn.data.order.orderId, 15)).data.error.code, 'AMOUNT_MISMATCH');
  assert.equal((await markPaid(en.data.order.orderId, 29000)).data.error.code, 'AMOUNT_MISMATCH');
  const paidEn = await markPaid(en.data.order.orderId, 29, { pgPaymentId: 'bank-en-1' });
  assert.deepEqual([paidEn.status, paidEn.data.order.status, paidEn.data.order.currency, paidEn.data.entitled], [200, 'PAID', 'USD', true]);
  assert.equal((await markPaid(mn.data.order.orderId, 49000)).data.order.status, 'PAID');
  const list = await call('GET', '/api/admin/book-orders', { headers: { Cookie: admin.cookie } });
  assert.deepEqual([list.data.totals.paidAmount, list.data.totals.paidAmountByCurrency], [0, { USD: 29, MNT: 49000 }]);
  assert.deepEqual(list.data.orders.map(row => [row.currency, row.settledCurrency, row.settledAmount, row.pgProvider]).sort(), [['MNT', 'MNT', 49000, 'manual'], ['USD', 'USD', 29, 'manual']]);
  const receipt = await call('GET', `/api/store/orders/${en.data.order.orderId}?token=${en.data.receiptToken}`);
  assert.deepEqual([receipt.data.order.lang, receipt.data.order.currency, receipt.data.order.amount], ['en', 'USD', 29]);
  const library = await call('GET', '/api/native/solio/library', { bearer: token(ALICE) });
  const byLang = Object.fromEntries(library.data.owned.map(item => [item.lang, item]));
  assert.deepEqual(Object.keys(byLang).sort(), ['en', 'mn']);
  const get = (kind, tok) => call('GET', `/api/store/downloads/${kind}?token=${encodeURIComponent(tok)}`);
  const enPdf = await get('pdf', byLang.en.downloads.pdf);
  assert.deepEqual([enPdf.status, enPdf.data.ready, enPdf.data.lang], [200, false, 'en']);
  assert.equal(server.app.store.get(BOOK_KINDS.orders, byLang.en.orderId).downloadedAt, undefined);
  const mnPdf = await get('pdf', byLang.mn.downloads.pdf), mnKit = await get('kit', byLang.mn.downloads.kit);
  assert.deepEqual([mnPdf.status, mnPdf.text, mnPdf.headers.get('content-disposition')], [200, 'fixture-mn.pdf', 'attachment; filename="SYNK_Practical_AI_Vibe_Coding_Manual_v1.3_MN.pdf"']);
  assert.deepEqual([mnKit.text, mnKit.headers.get('content-type'), mnKit.headers.get('content-disposition')], ['fixture-mn.zip', 'application/zip', 'attachment; filename="AI_Workspace_Kit_v1.3_MN.zip"']);
  // 영어판 파일 길을 열면 영어판 이름으로 내려준다
  process.env.SYNK_BOOK_PDF_PATH_EN = files['en.pdf']; process.env.SYNK_BOOK_KIT_PATH_EN = files['en.zip'];
  const enPdf2 = await get('pdf', byLang.en.downloads.pdf), enKit = await get('kit', byLang.en.downloads.kit);
  assert.deepEqual([enPdf2.text, enPdf2.headers.get('content-disposition')], ['fixture-en.pdf', 'attachment; filename="SYNK_Practical_AI_Vibe_Coding_Manual_v1.3_EN.pdf"']);
  assert.deepEqual([enKit.text, enKit.headers.get('content-disposition')], ['fixture-en.zip', 'attachment; filename="AI_Workspace_Kit_v1.3_EN.zip"']);
  assert.ok(server.app.store.get(BOOK_KINDS.orders, byLang.en.orderId).downloadedAt);
});

test('[HTTP-I18N-KO] 한국어판 내려받기는 기존 환경 변수 · 파일 이름 그대로, 판본 lang은 ko', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'synk-book-file-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const kit = join(directory, 'kit.zip');
  await writeFile(kit, 'fixture-ko-kit');
  withEnv(t, { SYNK_BOOK_KIT_PATH: kit, SYNK_BOOK_KIT_PATH_EN: join(directory, 'wrong.zip'), SYNK_BOOK_KIT_PATH_MN: join(directory, 'wrong.zip') });
  const fixture = await downloadFixture(t, undefined);
  const lib = await fixture.call('GET', '/api/native/solio/library', { bearer: fixture.token(ALICE) });
  assert.deepEqual([lib.data.owned[0].lang, lib.data.owned[0].currency], ['ko', 'KRW']);
  const res = await fixture.call('GET', `/api/store/downloads/kit?token=${encodeURIComponent(lib.data.owned[0].downloads.kit)}`);
  assert.deepEqual([res.status, res.text, res.headers.get('content-disposition')], [200, 'fixture-ko-kit', 'attachment; filename="SYNK_AI_Workspace_Kit_v1.3.zip"']);
});

test('[I18N-LEGACY] 다국어 이전 주문 줄(currency · lang 칸 없음)은 KRW · ko로 읽히고 국내 PG로 그대로 확정된다', async t => {
  const store = await tempStore(t), mock = pgMock();
  const books = createBookStore({ store, env: PORTONE_ENV, fetcher: mock.fetcher });
  const made = books.createOrder(order(), { accountId: ALICE, now: NOW }), id = made.order.orderId;
  const { currency, lang, ...legacy } = store.get(BOOK_KINDS.orders, id);
  assert.deepEqual([currency, lang], ['KRW', 'ko']);
  store.put(BOOK_KINDS.orders, id, legacy);
  const view = books.readOrder(id, made.receiptToken, { now: NOW });
  assert.deepEqual([view.currency, view.lang, view.payment.provider, view.payment.currency], ['KRW', 'ko', 'portone-v2', 'KRW']);
  const paid = await books.confirmOrder(id, made.receiptToken, {}, { now: NOW });
  assert.equal(paid.order.status, 'PAID');
  assert.equal(books.verifyDownloadToken(paid.order.downloads.pdf, { now: NOW }).lang, 'ko');
  assert.equal(books.adminList({ now: NOW }).totals.paidAmount, 39000);
});

test('[A6] bookDownloadFile: 상속 키(toString · __proto__ · constructor)는 null, 정상 키만 파일을 돌려준다', () => {
  assert.deepEqual(bookDownloadFile('en', 'pdf'), { envName: 'SYNK_BOOK_PDF_PATH_EN', fileName: 'SYNK_Practical_AI_Vibe_Coding_Manual_v1.3_EN.pdf' });
  assert.deepEqual(bookDownloadFile('ko', 'kit'), { envName: 'SYNK_BOOK_KIT_PATH', fileName: 'SYNK_AI_Workspace_Kit_v1.3.zip' });
  for (const [lang, kind] of [['ko', 'toString'], ['en', '__proto__'], ['mn', 'constructor'], ['ko', 'hasOwnProperty'], ['toString', 'pdf'], ['__proto__', 'pdf'], ['constructor', 'kit'], ['fr', 'pdf'], ['ko', 'epub'], [undefined, 'pdf'], ['ko', undefined]]) {
    assert.equal(bookDownloadFile(lang, kind), null, `${lang}/${kind}`);
  }
});

/* 결제사 취소 응답을 붙잡아 두는 흉내: 취소 호출이 들어오면 entered가 풀리고, release(ok)로 응답을 돌려준다 */
function gatedCancelMock(base = pgMock()) {
  let enter, release;
  const entered = new Promise(resolve => { enter = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const fetcher = async (url, init = {}) => {
    if (!new URL(url).pathname.endsWith('/cancel')) return base.fetcher(url, init);
    base.calls.push({ url, init });
    enter();
    const ok = await gate;
    return ok ? Response.json({ cancellation: { status: 'SUCCEEDED', totalAmount: 39000 } }) : Response.json({ type: 'INTERNAL' }, { status: 500 });
  };
  return { fetcher, calls: base.calls, entered, release };
}

test('[FABLE-P1] 결제사 취소 응답 대기 중 내려받기는 막히고, 취소 성공이면 REFUNDED · 회수, 실패면 PAID로 깔끔히 복구', async t => {
  // 성공 흐름
  const ok = await paidPortone(t, { mock: gatedCancelMock() });
  const dlToken = ok.paid.order.downloads.pdf;
  assert.ok(ok.books.verifyDownloadToken(dlToken, { now: NOW }));
  const codeHash = ok.store.get(BOOK_KINDS.orders, ok.id).accessCodeHash;
  const pending = ok.books.refundOrder(ok.id, { reason: '단순 변심', now: NOW });
  await ok.mock.entered;
  assert.equal(ok.store.get(BOOK_KINDS.orders, ok.id).refundingAt, NOW);
  assert.throws(() => ok.books.recordUsage(ok.id, 'download', NOW), error => error.status === 409 && error.code === 'REFUND_IN_PROGRESS');
  assert.equal(ok.books.verifyDownloadToken(dlToken, { now: NOW }), null);
  await assert.rejects(ok.books.refundOrder(ok.id, { now: NOW }), error => error.code === 'REFUND_IN_PROGRESS');
  assert.equal(ok.books.adminList({ now: NOW }).orders.find(row => row.orderId === ok.id).refundingAt, NOW);
  ok.mock.release(true);
  const result = await pending;
  assert.equal(result.order.status, 'REFUNDED');
  assert.equal(result.pgCancelled, true);
  assert.equal(result.forced, false);
  const stored = ok.store.get(BOOK_KINDS.orders, ok.id);
  assert.deepEqual([stored.status, stored.refundingAt, stored.downloadedAt, stored.pgCancelRequired, stored.pgCancelledAt], ['REFUNDED', null, undefined, true, NOW]);
  assert.ok(ok.store.get(BOOK_KINDS.entitlements, ok.id).revokedAt);
  assert.ok(ok.store.get(BOOK_KINDS.codes, codeHash).revokedAt);
  assert.equal(ok.books.library(ALICE, { now: NOW }).owned.length, 0);
  assert.equal(ok.books.verifyDownloadToken(dlToken, { now: NOW }), null);
  assert.equal(ok.books.adminList({ now: NOW }).orders.find(row => row.orderId === ok.id).refundingAt, null);

  // 실패 흐름(500)
  const bad = await paidPortone(t, { mock: gatedCancelMock() });
  const badToken = bad.paid.order.downloads.pdf;
  const failing = bad.books.refundOrder(bad.id, { now: NOW });
  await bad.mock.entered;
  assert.equal(bad.books.verifyDownloadToken(badToken, { now: NOW }), null);
  bad.mock.release(false);
  await assert.rejects(failing, error => error.status === 502 && error.code === 'PG_CANCEL_FAILED');
  const after = bad.store.get(BOOK_KINDS.orders, bad.id);
  assert.deepEqual([after.status, after.refundingAt], ['PAID', null]);
  assert.equal(bad.store.get(BOOK_KINDS.entitlements, bad.id).revokedAt, null);
  assert.equal(bad.books.verifyDownloadToken(badToken, { now: NOW }).orderId, bad.id);
  assert.equal(bad.books.recordUsage(bad.id, 'download', NOW).first, true);
});

/* ---- GPT 6.2 검수(book-store-r129) 회귀 시험 ---- */
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const waitFor = async (check, label, tries = 150) => { for (let i = 0; i < tries; i++) { if (await check()) return; await sleep(20); } assert.fail('기다림 시간 초과: ' + label); };
const store_decrypt = (store, value) => store.decrypt(value).reason;
const portoneEvent = (type, paymentId) => JSON.stringify({ type, data: { paymentId, storeId: PORTONE_ENV.PORTONE_STORE_ID } });

test('[GA1-REQUESTED] 포트원 비동기 취소(REQUESTED)는 202 · pending, 주문은 PAID · 코드 · 서재 유지, 내려받기만 잠그고 웹훅 · 재조회로 CANCELLED가 확인돼야 REFUNDED', async t => {
  const mock = pgMock({ portoneCancelStatus: 'REQUESTED', cancelId: 'c_1' });
  const { call, staff, origin, app, token } = await companyServer(t, { env: PORTONE_ENV, fetcher: mock.fetcher });
  const admin = staff('admin'), headers = { Cookie: admin.cookie, Origin: origin, 'X-CSRF-Token': admin.csrf };
  const books = createBookStore({ store: app.store, env: PORTONE_ENV, fetcher: mock.fetcher });
  const paidOrder = async () => {
    const made = await call('POST', '/api/store/orders', { json: order({ source: 'solio-app' }), bearer: token(ALICE) });
    const id = made.data.order.orderId;
    const confirmed = await call('POST', `/api/store/orders/${id}/confirm`, { json: { receiptToken: made.data.receiptToken } });
    assert.equal(confirmed.data.order.status, 'PAID');
    return { id, pdf: confirmed.data.order.downloads.pdf };
  };
  const first = await paidOrder(), second = await paidOrder();
  const requested = await call('POST', `/api/admin/book-orders/${first.id}/refund`, { json: { reason: '단순 변심' }, headers });
  assert.equal(requested.status, 202);
  // 결제사 조회에도 진행 중인 취소(REQUESTED)가 보인다
  mock.state.cancellations = [{ status: 'REQUESTED', id: 'c_1' }];
  assert.deepEqual([requested.data.pending, requested.data.pgCancelStatus, requested.data.pgCancelId, requested.data.order.status, requested.data.pgCancelled, requested.data.duplicate], [true, 'REQUESTED', 'c_1', 'PAID', false, false]);
  const row = app.store.get(BOOK_KINDS.orders, first.id);
  assert.deepEqual([row.status, row.pgCancelRequestedId, Boolean(row.refundingAt), row.pendingRefund.via, row.pendingRefund.forced], ['PAID', 'c_1', true, 'admin', false]);
  assert.equal(store_decrypt(app.store, row.pendingRefund.reasonEnc), '단순 변심');
  assert.match(row.pendingRefund.actor, /^admin:/);
  // 코드 · 서재 권한은 그대로, 내려받기만 막힌다
  assert.equal(app.store.get(BOOK_KINDS.codes, row.accessCodeHash).revokedAt, null);
  assert.equal(app.store.get(BOOK_KINDS.entitlements, first.id).revokedAt, null);
  assert.equal(books.verifyDownloadToken(first.pdf, { now: new Date().toISOString() }), null);
  // 내려받기 길의 잠금 대조도 진행 중 취소를 보고 잠금을 유지한다
  assert.equal((await call('GET', `/api/store/downloads/pdf?token=${encodeURIComponent(first.pdf)}`)).status, 403);
  assert.ok(app.store.get(BOOK_KINDS.orders, first.id).refundingAt);
  assert.ok(app.store.all('audit').some(item => item.action === 'book-order-refund-requested' && item.subject === first.id));
  assert.ok(!app.store.all('audit').some(item => item.action === 'book-order-refunded' && item.subject === first.id));
  // 결제사가 아직 취소 진행 중이면 다시 불러도 새 취소를 부르지 않고 202
  const cancelCalls = () => mock.calls.filter(item => item.url.endsWith('/cancel')).length;
  const before = cancelCalls();
  const again = await call('POST', `/api/admin/book-orders/${first.id}/refund`, { json: {}, headers });
  assert.deepEqual([again.status, again.data.pending, cancelCalls()], [202, true, before]);
  assert.equal((await call('POST', `/api/admin/book-orders/${second.id}/refund`, { json: {}, headers })).status, 202);
  const stillRequested = await call('POST', `/api/admin/book-orders/${second.id}/reconcile`, { json: {}, headers });
  assert.deepEqual([stillRequested.status, stillRequested.data.state, stillRequested.data.reconciled], [200, 'REQUESTED', false]);
  // 결제사가 취소를 끝냈다: 웹훅(첫 주문) · 수동 재조회(둘째 주문)로 REFUNDED
  mock.state.status = 'CANCELLED'; mock.state.cancellations = undefined;
  const event = portoneEvent('Transaction.Cancelled', first.id);
  const hook = await call('POST', '/api/store/webhooks/portone', { raw: event, headers: signWebhook(event, { timestamp: Math.floor(Date.now() / 1000) }) });
  assert.deepEqual([hook.status, hook.data.status, hook.data.duplicate], [200, 'REFUNDED', false]);
  const done = app.store.get(BOOK_KINDS.orders, first.id);
  assert.deepEqual([done.status, done.refundingAt, done.pendingRefund, done.refundVia, done.refundForced, done.pgCancelRequired], ['REFUNDED', null, null, 'admin', false, true]);
  assert.equal(store_decrypt(app.store, done.refundReason), '단순 변심');
  assert.ok(app.store.get(BOOK_KINDS.codes, done.accessCodeHash).revokedAt);
  assert.ok(app.store.get(BOOK_KINDS.entitlements, first.id).revokedAt);
  const reconciled = await call('POST', `/api/admin/book-orders/${second.id}/reconcile`, { json: {}, headers });
  assert.deepEqual([reconciled.data.state, reconciled.data.reconciled, reconciled.data.order.status], ['REFUNDED', true, 'REFUNDED']);
  assert.ok(app.store.get(BOOK_KINDS.entitlements, second.id).revokedAt);
  assert.equal((await call('POST', `/api/admin/book-orders/${second.id}/reconcile`, { json: { x: 1 }, headers })).status, 400);
  // 공개 cancelPgPayment도 접수(REQUESTED)를 성공으로 오인하지 않게 status로 알려 준다
  const direct = await cancelPgPayment({ id: second.id, pgProvider: 'portone-v2', pgPaymentId: second.id }, '', { fetcher: mock.fetcher, pgConfig: resolvePgConfig(PORTONE_ENV) });
  assert.deepEqual([direct.status, direct.outcome, direct.cancelId], ['REQUESTED', 'REQUESTED', 'c_1']);
});

test('[GA2-RECONCILE] (a) 토스 취소 응답 유실: 조회로 CANCELED면 REFUNDED, 조회까지 실패하면 잠금 유지(503 PG_CANCEL_UNKNOWN) · 재시도도 새 취소 없이 대조부터', async t => {
  const store = await tempStore(t), mock = pgMock({ cancelThrows: true });
  const books = createBookStore({ store, env: TOSS_ENV, fetcher: mock.fetcher });
  const paid = async paymentKey => { const made = books.createOrder(order(), { now: NOW }); const result = await books.confirmOrder(made.order.orderId, made.receiptToken, { paymentKey }, { now: NOW }); return { id: made.order.orderId, pdf: result.order.downloads.pdf }; };
  const lost = await paid('pk_lost');
  // 토스는 실제로 취소했지만 응답이 끊겼다
  mock.state.tossLookupStatus = 'CANCELED';
  const refunded = await books.refundOrder(lost.id, { now: NOW });
  assert.deepEqual([refunded.order.status, refunded.pgCancelled, refunded.duplicate], ['REFUNDED', true, false]);
  const lookup = mock.calls.at(-1);
  assert.deepEqual([lookup.url, lookup.init.method], [`https://api.tosspayments.com/v1/payments/${encodeURIComponent('pk_lost')}`, 'GET']);
  assert.ok(store.get(BOOK_KINDS.orders, lost.id).pgCancelledAt);
  // 응답도 조회도 끊겼다: 돈이 돌아갔을 수 있으니 잠금을 유지한다
  mock.state.tossLookupStatus = undefined;
  const dark = await paid('pk_dark');
  mock.state.lookupThrows = true;
  await assert.rejects(books.refundOrder(dark.id, { now: NOW }), error => error.status === 503 && error.code === 'PG_CANCEL_UNKNOWN' && error.retryable === true);
  const locked = store.get(BOOK_KINDS.orders, dark.id);
  assert.deepEqual([locked.status, locked.refundingAt, Boolean(locked.pendingRefund)], ['PAID', NOW, true]);
  assert.equal(books.verifyDownloadToken(dark.pdf, { now: NOW }), null);
  assert.throws(() => books.recordUsage(dark.id, 'download', NOW), error => error.code === 'REFUND_IN_PROGRESS');
  assert.throws(() => books.beginDownload(dark.id), error => error.code === 'REFUND_IN_PROGRESS');
  // 다시 불러도 결제사 상태부터 대조한다(조회가 계속 실패하면 새 취소를 부르지 않고 503)
  const cancels = () => mock.calls.filter(item => item.url.endsWith('/cancel')).length, before = cancels();
  await assert.rejects(books.refundOrder(dark.id, { now: days(NOW, 1) }), error => error.code === 'PG_CANCEL_UNKNOWN');
  assert.equal(cancels(), before);
  assert.equal(store.get(BOOK_KINDS.orders, dark.id).refundingAt, NOW);
  // [R3-GA1] 조회가 돌아왔고 토스는 DONE: 취소 처리 중일 수 있으니 조회만으로는 풀지 않는다. 같은 멱등키 재전송도 결과 모름이면 잠금 유지
  mock.state.lookupThrows = false;
  const kept = await books.reconcileOrder(dark.id, { now: NOW });
  assert.deepEqual([kept.state, kept.reconciled], ['UNKNOWN', false]);
  assert.equal(store.get(BOOK_KINDS.orders, dark.id).refundingAt, NOW);
  // 같은 시도(같은 멱등키)를 토스가 명시적으로 거절했다: 이때만 잠금이 풀리고 다시 내려받을 수 있다
  mock.state.cancelThrows = false;
  mock.state.tossCancel = () => ({ http: 403, code: 'NOT_CANCELABLE_PAYMENT' });
  const cleared = await books.reconcileOrder(dark.id, { now: NOW });
  const resent = mock.calls.filter(item => item.url.endsWith('/cancel') && item.url.includes('pk_dark')).map(item => item.init.headers['Idempotency-Key']);
  assert.ok(resent.length >= 2 && resent.every(key => key === `${dark.id}:cancel:1`), JSON.stringify(resent));
  assert.deepEqual([cleared.state, cleared.reconciled, cleared.cleared], ['PAID', true, true]);
  const after = store.get(BOOK_KINDS.orders, dark.id);
  assert.deepEqual([after.status, after.refundingAt, after.pendingRefund], ['PAID', null, null]);
  assert.equal(books.verifyDownloadToken(dark.pdf, { now: NOW }).orderId, dark.id);
  assert.deepEqual(await books.reconcileOrder(dark.id, { now: NOW }), { state: 'PAID', reconciled: false });
});

test('[GA2-RECONCILE] (b) 취소 응답을 기다리다 서버가 재시작됨: 새 인스턴스의 내려받기 길이 결제사를 대조해 같은 취소 시도가 명시적으로 거절됐으면 잠금을 풀고 내려주고, CANCELED면 REFUNDED로 막는다', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'synk-book-file-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'manual.pdf');
  await writeFile(file, '%PDF-restart');
  withEnv(t, { SYNK_BOOK_PDF_PATH: file });
  const mock = pgMock();
  const { call, app } = await companyServer(t, { env: TOSS_ENV, fetcher: mock.fetcher });
  const paid = async paymentKey => {
    const made = await call('POST', '/api/store/orders', { json: order() });
    const id = made.data.order.orderId;
    const confirmed = await call('POST', `/api/store/orders/${id}/confirm`, { json: { receiptToken: made.data.receiptToken, paymentKey } });
    assert.equal(confirmed.data.order.status, 'PAID');
    return { id, pdf: confirmed.data.order.downloads.pdf };
  };
  // 재시작 전 프로세스: 취소 요청을 보낸 채 응답을 받지 못하고 멈췄다
  const dying = createBookStore({ store: app.store, env: TOSS_ENV, fetcher: (url, init) => new URL(url).pathname.endsWith('/cancel') ? new Promise(() => {}) : mock.fetcher(url, init) });
  const alive = await paid('pk_restart');
  dying.refundOrder(alive.id, { now: NOW }).catch(() => {});
  assert.equal(app.store.get(BOOK_KINDS.orders, alive.id).refundingAt, NOW);
  // [R3-GA1] 토스 조회는 DONE이다. 같은 멱등키로 다시 물었더니 토스가 그 취소를 명시적으로 거절했다(4xx): 그때만 잠금이 풀린다
  mock.state.tossCancel = () => ({ http: 403, code: 'NOT_CANCELABLE_PAYMENT' });
  const download = await call('GET', `/api/store/downloads/pdf?token=${encodeURIComponent(alive.pdf)}`);
  assert.deepEqual([download.status, download.text], [200, '%PDF-restart']);
  const row = app.store.get(BOOK_KINDS.orders, alive.id);
  assert.deepEqual([row.status, row.refundingAt, Boolean(row.downloadedAt)], ['PAID', null, true]);
  // 토스가 실제로는 취소를 끝냈다면 내려받기 길이 REFUNDED로 마감하고 403
  const gone = await paid('pk_cancelled');
  dying.refundOrder(gone.id, { now: NOW }).catch(() => {});
  mock.state.tossCancel = null;
  mock.state.tossLookupStatus = 'CANCELED';
  const blocked = await call('GET', `/api/store/downloads/pdf?token=${encodeURIComponent(gone.pdf)}`);
  assert.equal(blocked.status, 403);
  const refunded = app.store.get(BOOK_KINDS.orders, gone.id);
  assert.deepEqual([refunded.status, refunded.refundingAt, refunded.downloadedAt, refunded.pgCancelRequired], ['REFUNDED', null, undefined, true]);
});

test('[GA3-PENDING-CANCEL] 결제 대기 포트원 주문에 Transaction.Cancelled가 승인 확인보다 먼저 오면 REFUNDED, 뒤이은 확인은 ORDER_REFUNDED로 막힌다', async t => {
  const store = await tempStore(t), mock = pgMock({ status: 'CANCELLED' });
  const books = createBookStore({ store, env: PORTONE_ENV, fetcher: mock.fetcher });
  const made = books.createOrder(order(), { accountId: ALICE, now: NOW }), id = made.order.orderId;
  assert.equal(store.get(BOOK_KINDS.orders, id).pgPaymentId, undefined);
  const event = portoneEvent('Transaction.Cancelled', id);
  const hook = await books.handlePortoneWebhook(event, signWebhook(event), { now: NOW });
  assert.deepEqual([hook.status, hook.duplicate], ['REFUNDED', false]);
  const row = store.get(BOOK_KINDS.orders, id);
  assert.deepEqual([row.status, row.pgPaymentId, row.pgCancelledAt, row.refundVia, row.paidAt], ['REFUNDED', id, NOW, 'pg:webhook', undefined]);
  // 결제사가 PAID라고 답하는 늦은 승인 확인 · Paid 웹훅도 PAID나 내려받기를 내지 못한다
  mock.state.status = 'PAID';
  await assert.rejects(books.confirmOrder(id, made.receiptToken, {}, { now: NOW }), error => error.status === 409 && error.code === 'ORDER_REFUNDED');
  const paidEvent = portoneEvent('Transaction.Paid', id);
  assert.equal((await books.handlePortoneWebhook(paidEvent, signWebhook(paidEvent), { now: NOW })).ignored, true);
  assert.throws(() => books.settleOrderPaid(id, { pgProvider: 'portone-v2', pgPaymentId: id, paidAmount: 39000, now: NOW }), error => error.code === 'ORDER_REFUNDED');
  assert.equal(store.get(BOOK_KINDS.orders, id).status, 'REFUNDED');
  assert.equal(books.readOrder(id, made.receiptToken, { now: NOW }).downloads, undefined);
  assert.deepEqual([store.count(BOOK_KINDS.codes), store.count(BOOK_KINDS.entitlements)], [0, 0]);
});

test('[GA4-MANUAL-RACE] 온라인 결제 대기 주문은 mark-paid 금지, 결제 확인 중 수동 정산은 409, 수동 확정 주문에 다른 PG 결제가 오면 pgConflicts · 409', async t => {
  const mock = pgMock();
  const { call, staff, origin } = await companyServer(t, { env: PORTONE_ENV, fetcher: mock.fetcher });
  const admin = staff('admin'), headers = { Cookie: admin.cookie, Origin: origin, 'X-CSRF-Token': admin.csrf };
  const made = await call('POST', '/api/store/orders', { json: order({ paymentMethod: 'transfer' }) });
  assert.equal(made.data.order.status, 'PENDING_PAYMENT');
  const forbidden = await call('POST', `/api/admin/book-orders/${made.data.order.orderId}/mark-paid`, { json: { paidAmount: 39000 }, headers });
  assert.deepEqual([forbidden.status, forbidden.data.error.code], [409, 'ONLINE_PG_ORDER_MANUAL_FORBIDDEN']);

  // 결제 확인(결제사 조회)이 진행 중일 때 들어온 수동 정산
  const store = await tempStore(t);
  let enter, release;
  const entered = new Promise(resolve => { enter = resolve; }), gate = new Promise(resolve => { release = resolve; });
  const slow = async (url, init) => { if (new URL(url).origin === 'https://api.portone.io') { enter(); await gate; } return mock.fetcher(url, init); };
  const books = createBookStore({ store, env: PORTONE_ENV, fetcher: slow });
  const pending = books.createOrder(order(), { now: NOW }), id = pending.order.orderId;
  const confirming = books.confirmOrder(id, pending.receiptToken, {}, { now: NOW });
  await entered;
  assert.throws(() => books.settleOrderPaid(id, { pgProvider: 'manual', paidAmount: 39000, now: NOW, actor: 'admin:x' }), error => error.status === 409 && error.code === 'PAYMENT_IN_PROGRESS' && error.retryable === true);
  release();
  assert.equal((await confirming).order.status, 'PAID');
  assert.equal(books.settleOrderPaid(id, { pgProvider: 'manual', paidAmount: 39000, now: NOW }).duplicate, true);
  assert.equal((await books.confirmOrder(id, pending.receiptToken, {}, { now: NOW })).duplicate, true);

  // 예약 접수 → 수동 입금 확인으로 확정된 주문에 실제 온라인 결제가 또 들어왔다(이중 결제).
  // 결제사 확인을 거친 실제 경로처럼 결제사 이름과 그 결제사의 증거를 함께 준다
  const reserved = createBookStore({ store, env: {} }).createOrder(order({ paymentMethod: 'transfer' }), { now: NOW }).order.orderId;
  assert.equal(books.settleOrderPaid(reserved, { pgProvider: 'manual', paidAmount: 39000, now: NOW, actor: 'admin:x' }).order.status, 'PAID');
  assert.throws(() => books.settleOrderPaid(reserved, { pgProvider: 'toss', pgPaymentId: 'pk_double', paidAmount: 39000, payProof: 'toss-live', now: NOW }), error => error.status === 409 && error.code === 'PAYMENT_CONFLICT');
  const row = store.get(BOOK_KINDS.orders, reserved);
  assert.deepEqual([row.status, row.pgProvider, row.pgConflicts], ['PAID', 'manual', [{ pgProvider: 'toss', pgPaymentId: 'pk_double', paidAmount: 39000, detectedAt: NOW }]]);
  // 같은 PG 결제라도 다른 결제 번호면 충돌로 남는다
  assert.throws(() => books.settleOrderPaid(id, { pgProvider: 'portone-v2', pgPaymentId: 'OTHER-PAYMENT', paidAmount: 39000, payProof: null, now: NOW }), error => error.code === 'PAYMENT_CONFLICT');
  const listed = books.adminList({ now: NOW }).orders;
  assert.equal(listed.find(item => item.orderId === reserved).pgConflicts.length, 1);
  assert.equal(listed.find(item => item.orderId === id).pgConflicts[0].pgPaymentId, 'OTHER-PAYMENT');
});

test('[GA5-ABORT-0B] 파일을 열기 전 끊긴 내려받기는 downloadedAt을 남기지 않고, 끝까지 받으면 기록, 전송 중 환불은 409 DOWNLOAD_IN_PROGRESS', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'synk-book-file-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const small = join(directory, 'small.pdf'), big = join(directory, 'big.pdf');
  await writeFile(small, '%PDF-small');
  await writeFile(big, Buffer.alloc(32 * 1024 * 1024, 7));
  const fixture = await downloadFixture(t, small);
  const original = fs.createReadStream;
  t.after(() => { fs.createReadStream = original; });
  // (a) 파일 열림(open)을 붙잡아 둔 사이 고객이 끊는다
  let opened, releaseOpen;
  const openGate = new Promise(resolve => { releaseOpen = resolve; });
  fs.createReadStream = (...args) => {
    const stream = original(...args), emit = stream.emit;
    stream.emit = function (name, ...rest) { if (name === 'open') { openGate.then(() => emit.call(stream, name, ...rest)); return true; } return emit.call(stream, name, ...rest); };
    opened = stream;
    return stream;
  };
  const controller = new AbortController();
  const request = fetch(fixture.base + `/api/store/downloads/pdf?token=${encodeURIComponent(fixture.pdf)}`, { signal: controller.signal }).catch(error => error);
  await waitFor(() => opened, '파일 열기 시작');
  controller.abort();
  await request;
  await sleep(150);
  releaseOpen();
  await waitFor(() => opened.destroyed, '파일 스트림 닫힘');
  await sleep(50);
  assert.equal(fixture.downloadedAt(), undefined);
  const books = createBookStore({ store: fixture.app.store, env: {} });
  assert.deepEqual(books.refundEligibility(fixture.app.store.get(BOOK_KINDS.orders, fixture.id), new Date().toISOString()), { canRefund: true, reasons: [] });
  // (b) 끝까지 받으면 그때 기록한다
  fs.createReadStream = original;
  const ok = await fixture.call('GET', `/api/store/downloads/pdf?token=${encodeURIComponent(fixture.pdf)}`);
  assert.deepEqual([ok.status, ok.text, ok.headers.get('content-length')], [200, '%PDF-small', String('%PDF-small'.length)]);
  assert.ok(fixture.downloadedAt());

  // (c) 큰 파일을 받는 중에는 환불하지 않는다. 끊기면 기록 없이 풀리고 그 뒤 환불된다
  const busy = await downloadFixture(t, big);
  const refund = () => busy.call('POST', `/api/admin/book-orders/${busy.id}/refund`, { json: {}, headers: busy.adminHeaders });
  await interruptPdf(busy, async () => {
    const blocked = await refund();
    assert.deepEqual([blocked.status, blocked.data.error.code, blocked.data.error.retryable], [409, 'DOWNLOAD_IN_PROGRESS', true]);
  });
  let refunded;
  await waitFor(async () => { refunded = await refund(); return refunded.status !== 409; }, '전송 잠금 해제');
  assert.deepEqual([refunded.status, refunded.data.order.status, refunded.data.canRefund], [200, 'REFUNDED', true]);
  assert.equal(busy.downloadedAt(), undefined);
});

test('[GA6-TOSS-CURRENCY] 토스 승인 응답 통화가 KRW가 아니면(금액 숫자는 같아도) 400 CURRENCY_MISMATCH, 주문은 결제 대기 · 관리자 목록에 pgMismatch', async t => {
  const store = await tempStore(t), mock = pgMock({ tossCurrency: 'JPY' });
  const books = createBookStore({ store, env: TOSS_ENV, fetcher: mock.fetcher });
  const made = books.createOrder(order(), { now: NOW }), id = made.order.orderId;
  await assert.rejects(books.confirmOrder(id, made.receiptToken, { paymentKey: 'pk_jpy' }, { now: NOW }), error => error.status === 400 && error.code === 'CURRENCY_MISMATCH');
  assert.equal(store.get(BOOK_KINDS.orders, id).status, 'PENDING_PAYMENT');
  assert.equal(store.count(BOOK_KINDS.codes), 0);
  const listed = books.adminList({ now: NOW }).orders.find(item => item.orderId === id);
  assert.deepEqual(listed.pgMismatch, { pgProvider: 'toss', pgPaymentId: 'pk_jpy', pgCurrency: 'JPY', pgAmount: 39000, detectedAt: NOW });
  // 통화 칸이 빠진 응답도 받지 않는다(포트원 · 토스 모두)
  const missing = async (url, init) => { const response = await pgMock().fetcher(url, init); const body = await response.json(); delete body.currency; return Response.json(body, { status: response.status }); };
  await assert.rejects(verifyPgPayment({ id, amount: 39000 }, { paymentKey: 'pk_none' }, { fetcher: missing, pgConfig: resolvePgConfig(TOSS_ENV) }), error => error.code === 'CURRENCY_MISMATCH' && error.pgMismatch.pgCurrency === null);
  await assert.rejects(verifyPgPayment({ id: 'SYNK-202612-NOCUR2', amount: 39000 }, {}, { fetcher: missing, pgConfig: resolvePgConfig(PORTONE_ENV) }), error => error.code === 'CURRENCY_MISMATCH' && error.pgMismatch.pgProvider === 'portone-v2');
});

test('[GA7-TOSS-TIMEOUT] 토스 승인: 처리 중(409 IDEMPOTENT_REQUEST_PROCESSING) · 5xx는 503 PG_CONFIRM_PROCESSING, 시간 초과 뒤 ALREADY_PROCESSED_PAYMENT는 조회로 PAID 복구', async t => {
  const store = await tempStore(t), mock = pgMock();
  let stall = true;
  const fetcher = (url, init) => {
    if (stall && url === 'https://api.tosspayments.com/v1/payments/confirm') return new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
    return mock.fetcher(url, init);
  };
  const books = createBookStore({ store, env: TOSS_ENV, fetcher, confirmTimeoutMs: 50 });
  const made = books.createOrder(order(), { now: NOW }), id = made.order.orderId;
  // 시간 초과: 단건 조회로 대조했는데 아직 결제가 없다(404) → 결과를 모르니 재시도 가능한 503
  await assert.rejects(books.confirmOrder(id, made.receiptToken, { paymentKey: 'pk_slow' }, { now: NOW }), error => error.status === 503 && error.code === 'PG_CONFIRM_PROCESSING' && error.retryable === true);
  stall = false;
  mock.state.tossConfirm = () => ({ http: 409, code: 'IDEMPOTENT_REQUEST_PROCESSING' });
  await assert.rejects(books.confirmOrder(id, made.receiptToken, { paymentKey: 'pk_slow' }, { now: NOW }), error => error.status === 503 && error.code === 'PG_CONFIRM_PROCESSING' && error.retryable === true);
  for (const http of [429, 500, 502]) {
    mock.state.tossConfirm = () => ({ http, code: 'PROVIDER_ERROR' });
    await assert.rejects(books.confirmOrder(id, made.receiptToken, { paymentKey: 'pk_slow' }, { now: NOW }), error => error.code === 'PG_CONFIRM_PROCESSING', String(http));
  }
  mock.state.tossConfirm = () => ({ http: 403, code: 'REJECT_CARD_COMPANY' });
  await assert.rejects(books.confirmOrder(id, made.receiptToken, { paymentKey: 'pk_slow' }, { now: NOW }), error => error.status === 402 && error.code === 'PAYMENT_NOT_CONFIRMED' && error.retryable === false);
  assert.equal(store.get(BOOK_KINDS.orders, id).status, 'PENDING_PAYMENT');
  // 시간 초과된 첫 승인이 실제로는 끝났다: 같은 paymentKey 재시도에 토스가 ALREADY_PROCESSED_PAYMENT → 단건 조회로 확인
  mock.state.tossPayments.set('pk_slow', { paymentKey: 'pk_slow', orderId: id, status: 'DONE', currency: 'KRW', totalAmount: 39000 });
  mock.state.tossConfirm = () => ({ http: 400, code: 'ALREADY_PROCESSED_PAYMENT' });
  const paid = await books.confirmOrder(id, made.receiptToken, { paymentKey: 'pk_slow' }, { now: NOW });
  assert.deepEqual([paid.order.status, paid.duplicate, store.get(BOOK_KINDS.orders, id).pgPaymentId], ['PAID', false, 'pk_slow']);
  const lookup = mock.calls.at(-1);
  assert.deepEqual([lookup.url, lookup.init.method], ['https://api.tosspayments.com/v1/payments/pk_slow', 'GET']);
  // 조회한 결제가 다른 주문 · 다른 금액이면 확정하지 않는다
  const other = books.createOrder(order(), { now: NOW });
  await assert.rejects(books.confirmOrder(other.order.orderId, other.receiptToken, { paymentKey: 'pk_slow' }, { now: NOW }), error => error.code === 'PAYMENT_MISMATCH');
  mock.state.tossPayments.set('pk_cheap', { paymentKey: 'pk_cheap', orderId: other.order.orderId, status: 'DONE', currency: 'KRW', totalAmount: 100 });
  await assert.rejects(books.confirmOrder(other.order.orderId, other.receiptToken, { paymentKey: 'pk_cheap' }, { now: NOW }), error => error.code === 'AMOUNT_MISMATCH');
  assert.equal(store.get(BOOK_KINDS.orders, other.order.orderId).status, 'PENDING_PAYMENT');
});

test('[GA8-WEBHOOK-META] 강제 환불 중 포트원 취소 웹훅이 먼저 끝나도 사유 · 강제 여부 · 관리자가 남고, 관리자 호출은 duplicate:false', async t => {
  const base = pgMock(), mock = gatedCancelMock(base);
  const { store, books, id } = await paidPortone(t, { mock });
  books.recordUsage(id, 'download', NOW);
  await assert.rejects(books.refundOrder(id, { reason: '파일 손상', now: NOW }), error => error.code === 'REFUND_RESTRICTED');
  const pending = books.refundOrder(id, { force: true, reason: '파일 손상', now: NOW, actor: 'admin:fixture' });
  await mock.entered;
  base.state.status = 'CANCELLED';
  const event = portoneEvent('Transaction.Cancelled', id);
  const hook = await books.handlePortoneWebhook(event, signWebhook(event), { now: days(NOW, 0.001) });
  assert.deepEqual([hook.status, hook.duplicate], ['REFUNDED', false]);
  const row = store.get(BOOK_KINDS.orders, id);
  assert.deepEqual([row.refundForced, row.refundVia, row.refundRequestStamp, row.refundedBy, row.pgCancelRequired, row.pendingRefund], [true, 'admin', NOW, 'admin:fixture', true, null]);
  assert.equal(store.decrypt(row.refundReason).reason, '파일 손상');
  mock.release(true);
  const result = await pending;
  assert.deepEqual([result.order.status, result.duplicate, result.forced, result.pgCancelled], ['REFUNDED', false, true, true]);
  // 나중에 따로 부르면 중복
  assert.equal((await books.refundOrder(id, { now: days(NOW, 1) })).duplicate, true);
});

/* ---- GPT 6.2 델타 재검수(book-store-r129-r2) 회귀 시험 ---- */
const cancelKeys = (mock, paymentKey) => mock.calls.filter(item => item.url.endsWith('/cancel') && item.url.includes(encodeURIComponent(paymentKey))).map(item => item.init.headers['Idempotency-Key']);
const secondAdmin = app => {
  const user = app.store.createUser({ name: '합성 admin2', email: 'admin2@book.example.test', role: 'admin' }), csrf = 'csrf-admin2';
  return { user, csrf, cookie: 'synk_company_session=' + app.store.mint('session', user.id, { csrfToken: csrf }, 10) };
};

test('[R3-GA1-TOSS-LOCK] 토스 취소 처리 중(409) · 재시작 뒤 조회 DONE만으로는 잠금을 풀지 않고, 같은 멱등키 재확인으로 CANCELED면 REFUNDED · 명시적 거절일 때만 PAID', async t => {
  const mock = pgMock();
  const { call, staff, origin, app } = await companyServer(t, { env: TOSS_ENV, fetcher: mock.fetcher });
  const admin = staff('admin'), headers = { Cookie: admin.cookie, Origin: origin, 'X-CSRF-Token': admin.csrf };
  const paid = async paymentKey => {
    const made = await call('POST', '/api/store/orders', { json: order() });
    const id = made.data.order.orderId;
    const confirmed = await call('POST', `/api/store/orders/${id}/confirm`, { json: { receiptToken: made.data.receiptToken, paymentKey } });
    assert.equal(confirmed.data.order.status, 'PAID');
    return { id, pdf: confirmed.data.order.downloads.pdf };
  };
  const row = id => app.store.get(BOOK_KINDS.orders, id);
  const books = createBookStore({ store: app.store, env: TOSS_ENV, fetcher: mock.fetcher });

  // (a) 토스가 같은 취소를 아직 처리 중(409 IDEMPOTENT_REQUEST_PROCESSING): 202 pending, 잠금 유지(내려받기 차단)
  const busy = await paid('pk_busy');
  mock.state.tossCancel = () => ({ http: 409, code: 'IDEMPOTENT_REQUEST_PROCESSING' });
  const accepted = await call('POST', `/api/admin/book-orders/${busy.id}/refund`, { json: { reason: '단순 변심' }, headers });
  assert.deepEqual([accepted.status, accepted.data.pending, accepted.data.duplicate, accepted.data.order.status], [202, true, false, 'PAID']);
  const locked = row(busy.id);
  assert.ok(locked.refundingAt);
  assert.deepEqual([locked.cancelAttemptCount, locked.pendingRefund.idempotencyKey], [1, `${busy.id}:cancel:1`]);
  assert.deepEqual(cancelKeys(mock, 'pk_busy'), [`${busy.id}:cancel:1`]);
  assert.equal(books.verifyDownloadToken(busy.pdf, { now: new Date().toISOString() }), null);
  assert.throws(() => books.beginDownload(busy.id), error => error.code === 'REFUND_IN_PROGRESS');
  // 그동안 토스 조회는 DONE이다. 내려받기 길의 대조도 잠금을 풀지 않는다
  assert.equal((await call('GET', `/api/store/downloads/pdf?token=${encodeURIComponent(busy.pdf)}`)).status, 403);
  assert.ok(row(busy.id).refundingAt);
  // 결과 모름(타임아웃 · 5xx) 뒤 조회 DONE이어도 잠금 유지(503 PG_CANCEL_UNKNOWN)
  const unsure = await paid('pk_unsure');
  mock.state.tossCancel = () => ({ http: 500, code: 'PROVIDER_ERROR' });
  await assert.rejects(books.refundOrder(unsure.id, { now: NOW }), error => error.status === 503 && error.code === 'PG_CANCEL_UNKNOWN' && error.retryable === true);
  assert.equal(row(unsure.id).refundingAt, NOW);

  // (b) 취소 응답을 기다리다 서버가 재시작됐다
  mock.state.tossCancel = null;
  const dying = createBookStore({ store: app.store, env: TOSS_ENV, fetcher: (url, init) => new URL(url).pathname.endsWith('/cancel') ? new Promise(() => {}) : mock.fetcher(url, init) });
  const restart = await paid('pk_restart');
  dying.refundOrder(restart.id, { reason: '재시작', now: NOW }).catch(() => {});
  const key = `${restart.id}:cancel:1`;
  assert.deepEqual([row(restart.id).refundingAt, row(restart.id).pendingRefund.idempotencyKey], [NOW, key]);
  const fresh = createBookStore({ store: app.store, env: TOSS_ENV, fetcher: mock.fetcher });
  // 조회는 DONE, 같은 멱등키로 다시 물었더니 아직 처리 중(409): 잠금 유지
  mock.state.tossCancel = () => ({ http: 409, code: 'IDEMPOTENT_REQUEST_PROCESSING' });
  const processing = await fresh.reconcileOrder(restart.id, { now: NOW });
  assert.deepEqual([processing.state, processing.reconciled, processing.pending, processing.duplicate], ['REQUESTED', false, true, true]);
  assert.equal(row(restart.id).refundingAt, NOW);
  assert.deepEqual(cancelKeys(mock, 'pk_restart'), [key]);
  // 관리자가 다시 환불을 눌러도 새 시도(새 키)를 만들지 않고 같은 키로 재확인, 202 duplicate
  const again = await call('POST', `/api/admin/book-orders/${restart.id}/refund`, { json: {}, headers });
  assert.deepEqual([again.status, again.data.pending, again.data.duplicate], [202, true, true]);
  assert.deepEqual(cancelKeys(mock, 'pk_restart'), [key, key]);
  assert.equal(row(restart.id).cancelAttemptCount, 1);
  // 같은 키 재확인도 결과 모름(연결 끊김)이면 잠금 유지
  mock.state.cancelThrows = true;
  const dark = await fresh.reconcileOrder(restart.id, { now: NOW });
  assert.deepEqual([dark.state, dark.reconciled], ['UNKNOWN', false]);
  assert.equal(row(restart.id).refundingAt, NOW);
  // 토스가 취소를 끝냈다: CANCELED → REFUNDED
  mock.state.cancelThrows = undefined; mock.state.tossCancel = null;
  mock.state.tossLookupStatus = 'CANCELED';
  const done = await fresh.reconcileOrder(restart.id, { now: NOW });
  assert.deepEqual([done.state, done.reconciled, done.order.status], ['REFUNDED', true, 'REFUNDED']);
  const refunded = row(restart.id);
  assert.deepEqual([refunded.status, refunded.refundingAt, refunded.pgCancelRequired, refunded.refundVia], ['REFUNDED', null, true, 'admin']);
  assert.equal(store_decrypt(app.store, refunded.refundReason), '재시작');
  mock.state.tossLookupStatus = undefined;

  // 명시적 4xx 거절이 확인될 때만 잠금이 풀린다(PAID)
  const rejected = await paid('pk_rejected');
  dying.refundOrder(rejected.id, { reason: '거절 확인', now: NOW }).catch(() => {});
  mock.state.tossCancel = () => ({ http: 403, code: 'NOT_CANCELABLE_PAYMENT' });
  const cleared = await fresh.reconcileOrder(rejected.id, { now: NOW });
  assert.deepEqual([cleared.state, cleared.reconciled, cleared.cleared, cleared.order.status], ['PAID', true, true, 'PAID']);
  assert.deepEqual(cancelKeys(mock, 'pk_rejected'), [`${rejected.id}:cancel:1`]);
  assert.deepEqual([row(rejected.id).refundingAt, row(rejected.id).pendingRefund], [null, null]);
  assert.equal(fresh.verifyDownloadToken(rejected.pdf, { now: new Date().toISOString() }).orderId, rejected.id);
  // 다음 환불은 새 시도 번호 · 새 멱등키로 보낸다
  mock.state.tossCancel = null;
  const retried = await fresh.refundOrder(rejected.id, { now: NOW });
  assert.equal(retried.order.status, 'REFUNDED');
  assert.deepEqual(cancelKeys(mock, 'pk_rejected').at(-1), `${rejected.id}:cancel:2`);
});

test('[R3-GA2-PARTIAL] 포트원 PARTIAL_CANCELLED에서 잔액 취소 ID가 FAILED면 잠금이 풀려 내려받기 · 잔액 취소 재시도가 되고, 토스 PARTIAL_CANCELED도 잔액으로 대조한다', async t => {
  // 포트원: 앞선 부분 취소(c_old) 뒤 잔액 취소(c_bal)가 비동기로 접수됐다
  const { store, books, mock, id, paid } = await paidPortone(t, { mock: pgMock({ portoneCancelStatus: 'REQUESTED', cancelId: 'c_bal' }) });
  const pending = await books.refundOrder(id, { reason: '잔액 환불', now: NOW });
  assert.deepEqual([pending.pending, pending.pgCancelId, store.get(BOOK_KINDS.orders, id).pgCancelRequestedId], [true, 'c_bal', 'c_bal']);
  mock.state.status = 'PARTIAL_CANCELLED';
  mock.state.portoneAmount = { total: 39000, cancelled: 9000 };
  mock.state.cancellations = [{ id: 'c_old', status: 'SUCCEEDED' }, { id: 'c_bal', status: 'REQUESTED' }];
  assert.deepEqual(await books.reconcileOrder(id, { now: NOW }), { state: 'REQUESTED', reconciled: false });
  assert.ok(store.get(BOOK_KINDS.orders, id).refundingAt);
  // 잔액 취소가 명시적으로 실패했다: 잠금이 풀린다
  mock.state.cancellations = [{ id: 'c_old', status: 'SUCCEEDED' }, { id: 'c_bal', status: 'FAILED' }];
  const cleared = await books.reconcileOrder(id, { now: NOW });
  assert.deepEqual([cleared.state, cleared.reconciled, cleared.cleared, cleared.order.status], ['PAID', true, true, 'PAID']);
  assert.deepEqual([store.get(BOOK_KINDS.orders, id).refundingAt, store.get(BOOK_KINDS.orders, id).pgCancelRequestedId], [null, null]);
  // 내려받기가 다시 열린다(끝까지 보내지 않고 끊김 → 기록 없음)
  assert.equal(books.verifyDownloadToken(paid.order.downloads.pdf, { now: NOW }).orderId, id);
  const dl = books.beginDownload(id, NOW);
  assert.ok(store.get(BOOK_KINDS.orders, id).downloadPendingAt);
  dl.release();
  assert.equal(store.get(BOOK_KINDS.orders, id).downloadPendingAt, null);
  // 관리자 잔액 취소 재시도: 새 취소를 보내고, 이번 취소(c_bal) SUCCEEDED + 누적 취소액이 전액이면 CANCELLED → REFUNDED
  const before = mock.calls.filter(item => item.url.endsWith('/cancel')).length;
  const retry = await books.refundOrder(id, { reason: '잔액 환불 재시도', now: NOW });
  assert.equal(retry.pending, true);
  assert.equal(mock.calls.filter(item => item.url.endsWith('/cancel')).length, before + 1);
  mock.state.cancellations = [{ id: 'c_old', status: 'SUCCEEDED' }, { id: 'c_bal', status: 'SUCCEEDED' }];
  mock.state.portoneAmount = { total: 39000, cancelled: 20000 };
  // 이 취소는 성공했지만 잔액이 남았다: 전액 환불이 아니므로 잠금만 풀린다
  assert.deepEqual((await books.reconcileOrder(id, { now: NOW })).state, 'PAID');
  await books.refundOrder(id, { now: NOW });
  mock.state.portoneAmount = { total: 39000, cancelled: 39000 };
  const done = await books.reconcileOrder(id, { now: NOW });
  assert.deepEqual([done.state, done.order.status], ['REFUNDED', 'REFUNDED']);

  // 토스: 잔액이 남은 PARTIAL_CANCELED는 OPEN(조회만으로는 잠금 유지), 잔액 0이면 CANCELLED
  const tossStore = await tempStore(t), toss = pgMock();
  const tossBooks = createBookStore({ store: tossStore, env: TOSS_ENV, fetcher: toss.fetcher });
  const tossPaid = async paymentKey => { const made = tossBooks.createOrder(order(), { now: NOW }); await tossBooks.confirmOrder(made.order.orderId, made.receiptToken, { paymentKey }, { now: NOW }); return made.order.orderId; };
  const partial = await tossPaid('pk_partial');
  toss.state.tossCancel = () => ({ http: 409, code: 'IDEMPOTENT_REQUEST_PROCESSING' });
  assert.equal((await tossBooks.refundOrder(partial, { now: NOW })).pending, true);
  toss.state.tossLookup = () => ({ body: { status: 'PARTIAL_CANCELED', balanceAmount: 10000 } });
  const open = await tossBooks.reconcileOrder(partial, { now: NOW });
  assert.deepEqual([open.state, open.reconciled], ['REQUESTED', false]);
  assert.ok(tossStore.get(BOOK_KINDS.orders, partial).refundingAt);
  toss.state.tossCancel = () => ({ http: 403, code: 'NOT_CANCELABLE_PAYMENT' });
  assert.deepEqual((await tossBooks.reconcileOrder(partial, { now: NOW })).state, 'PAID');
  assert.equal(tossStore.get(BOOK_KINDS.orders, partial).refundingAt, null);
  toss.state.tossCancel = () => ({ http: 409, code: 'IDEMPOTENT_REQUEST_PROCESSING' });
  assert.equal((await tossBooks.refundOrder(partial, { now: NOW })).pending, true);
  toss.state.tossLookup = () => ({ body: { status: 'PARTIAL_CANCELED', balanceAmount: 0 } });
  const whole = await tossBooks.reconcileOrder(partial, { now: NOW });
  assert.deepEqual([whole.state, whole.order.status], ['REFUNDED', 'REFUNDED']);
});

test('[R3-GA3-GA8-TOSS-CONFIRM] 토스 승인 기본 60초, 시간 초과 · 처리 중이면 단건 조회로 DONE 복구, 조회 500은 503 재시도 가능', async t => {
  // (a) 기본 승인 대기 시간은 60초(createBookStore · verifyPgPayment 모두)
  assert.equal(TOSS_CONFIRM_TIMEOUT_MS, 60000);
  const original = AbortSignal.timeout, seen = [];
  AbortSignal.timeout = ms => { seen.push(ms); return original.call(AbortSignal, ms); };
  t.after(() => { AbortSignal.timeout = original; });
  const store = await tempStore(t), mock = pgMock();
  const confirmTimeout = () => { const index = mock.calls.findIndex(item => item.url.endsWith('/confirm')); return seen[index]; };
  const plain = createBookStore({ store, env: TOSS_ENV, fetcher: mock.fetcher });
  const first = plain.createOrder(order(), { now: NOW });
  assert.equal((await plain.confirmOrder(first.order.orderId, first.receiptToken, { paymentKey: 'pk_default' }, { now: NOW })).order.status, 'PAID');
  assert.equal(confirmTimeout(), 60000);
  seen.length = 0; mock.calls.length = 0;
  await verifyPgPayment({ id: 'SYNK-202612-DEFAUL', amount: 39000 }, { paymentKey: 'pk_direct' }, { fetcher: mock.fetcher, pgConfig: resolvePgConfig(TOSS_ENV) });
  assert.equal(confirmTimeout(), 60000);
  AbortSignal.timeout = original;

  // (b) 승인 응답이 시간 초과됐지만 토스는 승인을 끝냈다: 단건 조회 DONE으로 바로 PAID
  let stall = true;
  const fetcher = (url, init) => {
    if (stall && url === 'https://api.tosspayments.com/v1/payments/confirm') return new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
    return mock.fetcher(url, init);
  };
  const books = createBookStore({ store, env: TOSS_ENV, fetcher, confirmTimeoutMs: 50 });
  const late = books.createOrder(order(), { now: NOW });
  mock.state.tossPayments.set('pk_late', { paymentKey: 'pk_late', orderId: late.order.orderId, status: 'DONE', currency: 'KRW', totalAmount: 39000 });
  const recovered = await books.confirmOrder(late.order.orderId, late.receiptToken, { paymentKey: 'pk_late' }, { now: NOW });
  assert.deepEqual([recovered.order.status, store.get(BOOK_KINDS.orders, late.order.orderId).pgPaymentId], ['PAID', 'pk_late']);
  assert.deepEqual([mock.calls.at(-1).url, mock.calls.at(-1).init.method], ['https://api.tosspayments.com/v1/payments/pk_late', 'GET']);
  // 처리 중(409) 응답도 조회로 대조: 아직 IN_PROGRESS면 503 PG_CONFIRM_PROCESSING, 조회한 결제 금액이 다르면 400 그대로
  stall = false;
  const busy = books.createOrder(order(), { now: NOW });
  mock.state.tossConfirm = () => ({ http: 409, code: 'IDEMPOTENT_REQUEST_PROCESSING' });
  mock.state.tossPayments.set('pk_busy', { paymentKey: 'pk_busy', orderId: busy.order.orderId, status: 'IN_PROGRESS', currency: 'KRW', totalAmount: 39000 });
  await assert.rejects(books.confirmOrder(busy.order.orderId, busy.receiptToken, { paymentKey: 'pk_busy' }, { now: NOW }), error => error.status === 503 && error.code === 'PG_CONFIRM_PROCESSING' && error.retryable === true);
  mock.state.tossPayments.set('pk_busy', { paymentKey: 'pk_busy', orderId: busy.order.orderId, status: 'DONE', currency: 'KRW', totalAmount: 100 });
  await assert.rejects(books.confirmOrder(busy.order.orderId, busy.receiptToken, { paymentKey: 'pk_busy' }, { now: NOW }), error => error.status === 400 && error.code === 'AMOUNT_MISMATCH');
  mock.state.tossPayments.set('pk_busy', { paymentKey: 'pk_busy', orderId: busy.order.orderId, status: 'DONE', currency: 'KRW', totalAmount: 39000 });
  assert.equal((await books.confirmOrder(busy.order.orderId, busy.receiptToken, { paymentKey: 'pk_busy' }, { now: NOW })).order.status, 'PAID');

  // (c) ALREADY_PROCESSED_PAYMENT 뒤 조회가 500(FAILED_PAYMENT_INTERNAL_SYSTEM_PROCESSING): 402가 아니라 503 재시도 가능, 다음 조회 DONE이면 PAID
  const again = books.createOrder(order(), { now: NOW });
  mock.state.tossConfirm = () => ({ http: 400, code: 'ALREADY_PROCESSED_PAYMENT' });
  mock.state.tossPayments.set('pk_again', { paymentKey: 'pk_again', orderId: again.order.orderId, status: 'DONE', currency: 'KRW', totalAmount: 39000 });
  mock.state.tossLookup = () => ({ http: 500, code: 'FAILED_PAYMENT_INTERNAL_SYSTEM_PROCESSING' });
  await assert.rejects(books.confirmOrder(again.order.orderId, again.receiptToken, { paymentKey: 'pk_again' }, { now: NOW }), error => error.status === 503 && error.code === 'PG_UNAVAILABLE' && error.retryable === true);
  assert.equal(store.get(BOOK_KINDS.orders, again.order.orderId).status, 'PENDING_PAYMENT');
  mock.state.tossLookup = null;
  assert.equal((await books.confirmOrder(again.order.orderId, again.receiptToken, { paymentKey: 'pk_again' }, { now: NOW })).order.status, 'PAID');
  // 포트원 조회의 일시 오류(500 · 429)도 503 재시도 가능
  for (const http of [500, 429]) {
    await assert.rejects(verifyPgPayment({ id: 'SYNK-202612-PORTNE', amount: 39000 }, {}, { fetcher: async () => Response.json({ type: 'INTERNAL' }, { status: http }), pgConfig: resolvePgConfig(PORTONE_ENV) }),
      error => error.status === 503 && error.code === 'PG_UNAVAILABLE' && error.retryable === true, String(http));
  }
});

test('[R3-GA4-DOWNLOAD-BUSY] 전체 파일 전송 뒤 내려받기 기록이 SQLITE_BUSY로 실패해도 일반 환불이 막히고, DB 복구 뒤 downloadedAt이 원장에 반영된다', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'synk-book-file-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'manual.pdf');
  await writeFile(file, '%PDF-busy');
  withEnv(t, { SYNK_BOOK_PDF_PATH: file });
  const mock = pgMock();
  const { call, staff, origin, app } = await companyServer(t, { env: PORTONE_ENV, fetcher: mock.fetcher });
  const admin = staff('admin'), headers = { Cookie: admin.cookie, Origin: origin, 'X-CSRF-Token': admin.csrf };
  const made = await call('POST', '/api/store/orders', { json: order() });
  const id = made.data.order.orderId;
  const confirmed = await call('POST', `/api/store/orders/${id}/confirm`, { json: { receiptToken: made.data.receiptToken } });
  assert.equal(confirmed.data.order.status, 'PAID');
  // 내려받기 완료 기록(downloadedAt 쓰기)만 SQLITE_BUSY로 실패하게 한다
  let busy = true;
  const originalPut = app.store.put;
  app.store.put = function (kind, key, body) {
    if (busy && kind === BOOK_KINDS.orders && body?.downloadedAt) throw Object.assign(new Error('database is locked'), { code: 'ERR_SQLITE_ERROR', errstr: 'SQLITE_BUSY' });
    return originalPut.call(this, kind, key, body);
  };
  t.after(() => { app.store.put = originalPut; });
  const download = await call('GET', `/api/store/downloads/pdf?token=${encodeURIComponent(confirmed.data.order.downloads.pdf)}`);
  assert.deepEqual([download.status, download.text], [200, '%PDF-busy']);
  const row = () => app.store.get(BOOK_KINDS.orders, id);
  assert.equal(row().downloadedAt, undefined);
  assert.ok(row().downloadPendingAt);
  const cancels = () => mock.calls.filter(item => item.url.endsWith('/cancel')).length;
  // DB가 아직 바쁘다: 보관된 완료 기록 때문에 일반 환불은 막힌다(전송 잠금이 풀릴 때까지 기다린다)
  let blocked;
  await waitFor(async () => { blocked = await call('POST', `/api/admin/book-orders/${id}/refund`, { json: {}, headers }); return blocked.data.error?.code !== 'DOWNLOAD_IN_PROGRESS'; }, '전송 잠금 해제');
  assert.deepEqual([blocked.status, blocked.data.error.code], [409, 'REFUND_RESTRICTED']);
  assert.ok(blocked.data.error.reasons.includes('DOWNLOADED'));
  // 재시작한 인스턴스(보관 기록 없음)도 원장의 downloadPendingAt으로 일반 환불을 보류한다
  const restarted = createBookStore({ store: app.store, env: PORTONE_ENV, fetcher: mock.fetcher });
  assert.ok(restarted.refundEligibility(row(), NOW).reasons.includes('DOWNLOAD_PENDING_VERIFICATION'));
  await assert.rejects(restarted.refundOrder(id, { now: NOW }), error => error.status === 409 && error.code === 'REFUND_RESTRICTED' && error.reasons.includes('DOWNLOAD_PENDING_VERIFICATION'));
  // DB 복구 뒤 일반 환불: 먼저 완료 기록을 다시 써서 downloadedAt이 확정되고, PG 취소 없이 409
  busy = false;
  const after = await call('POST', `/api/admin/book-orders/${id}/refund`, { json: {}, headers });
  assert.deepEqual([after.status, after.data.error.code], [409, 'REFUND_RESTRICTED']);
  assert.deepEqual(after.data.error.reasons, ['DOWNLOADED']);
  assert.ok(row().downloadedAt);
  assert.deepEqual([row().downloadPendingAt, row().status, row().refundingAt ?? null], [null, 'PAID', null]);
  assert.equal(cancels(), 0);
  assert.deepEqual(restarted.refundEligibility(row(), NOW).reasons, ['DOWNLOADED']);
});

test('[R3-GA5-RECONCILE-CONSISTENCY] 포트원 조회가 PAID를 돌려준 사이 취소 웹훅이 REFUNDED로 바꾸면 reconcile 응답은 state · cleared · order.status가 서로 맞는다', async t => {
  const base = pgMock();
  const { store, id } = await paidPortone(t, { mock: base });
  const dying = createBookStore({ store, env: PORTONE_ENV, fetcher: (url, init) => new URL(url).pathname.endsWith('/cancel') ? new Promise(() => {}) : base.fetcher(url, init) });
  dying.refundOrder(id, { reason: '경합', now: NOW }).catch(() => {});
  assert.equal(store.get(BOOK_KINDS.orders, id).refundingAt, NOW);
  // 웹훅을 받는 쪽은 결제사가 CANCELLED라고 답한다
  const hookBooks = createBookStore({ store, env: PORTONE_ENV, fetcher: pgMock({ status: 'CANCELLED' }).fetcher });
  let raced = null;
  const racing = async (url, init) => {
    const response = await base.fetcher(url, init);
    if (!raced && init.method === 'GET') { const event = portoneEvent('Transaction.Cancelled', id); raced = await hookBooks.handlePortoneWebhook(event, signWebhook(event), { now: NOW }); }
    return response;
  };
  const books = createBookStore({ store, env: PORTONE_ENV, fetcher: racing });
  const result = await books.reconcileOrder(id, { now: NOW });
  assert.deepEqual([raced.status, raced.duplicate], ['REFUNDED', false]);
  assert.deepEqual([result.state, result.reconciled, result.cleared, result.order.status], ['REFUNDED', false, false, 'REFUNDED']);
  const row = store.get(BOOK_KINDS.orders, id);
  assert.deepEqual([row.status, row.refundingAt, row.refundVia, row.refundRequestStamp], ['REFUNDED', null, 'admin', NOW]);
});

test('[R3-GA6-AUDIT-ONCE] 두 관리자가 같은 REQUESTED 주문에 차례로 환불해도 접수 감사 기록은 1회, 두 번째 응답은 duplicate:true', async t => {
  const mock = pgMock({ portoneCancelStatus: 'REQUESTED', cancelId: 'c_1' });
  const { call, staff, origin, app } = await companyServer(t, { env: PORTONE_ENV, fetcher: mock.fetcher });
  const first = staff('admin'), second = secondAdmin(app);
  const headersOf = who => ({ Cookie: who.cookie, Origin: origin, 'X-CSRF-Token': who.csrf });
  const made = await call('POST', '/api/store/orders', { json: order() });
  const id = made.data.order.orderId;
  assert.equal((await call('POST', `/api/store/orders/${id}/confirm`, { json: { receiptToken: made.data.receiptToken } })).data.order.status, 'PAID');
  const one = await call('POST', `/api/admin/book-orders/${id}/refund`, { json: { reason: '변심' }, headers: headersOf(first) });
  assert.deepEqual([one.status, one.data.pending, one.data.duplicate], [202, true, false]);
  mock.state.cancellations = [{ id: 'c_1', status: 'REQUESTED' }];
  const two = await call('POST', `/api/admin/book-orders/${id}/refund`, { json: {}, headers: headersOf(second) });
  assert.deepEqual([two.status, two.data.pending, two.data.duplicate, two.data.pgCancelId], [202, true, true, 'c_1']);
  const requested = app.store.all('audit').filter(item => item.action === 'book-order-refund-requested' && item.subject === id);
  assert.equal(requested.length, 1);
  assert.equal(mock.calls.filter(item => item.url.endsWith('/cancel')).length, 1);
});

/* ---- 외부 판매처 독자 코드 · 독자 특전 · 인앱 주간 업데이트 ---- */
// 시험용 가짜 공용 코드. 실제 부록 2 코드가 아니며, 해시는 환경 변수로만 더한다
const READER_FIXTURE = 'TEST-RDR2-FIX9';
const readerHash = (code, salt = 'synk-ai-manual-v1:') => createHash('sha256').update(salt + code.normalize('NFKC').toUpperCase().replace(/[^0-9A-Z]/g, '')).digest('hex');
const READER_ENV = { SYNK_BOOK_READER_CODE_HASHES: ' ' + readerHash(READER_FIXTURE) + ',not-a-hash' };
const PATCHNOTES = { version: 1, season: { name: '시즌 1 (12주)' }, weeks: [
  { week: '2026-12-07', published: '2026-12-07', verdict: { light: 'change', headline: '합성 판결', body: '합성 판결 풀이' }, waste: { name: '합성 헛돈', why: '합성 까닭', instead: '합성 대안' }, recipe: { title: '합성 레시피', when: '합성 상황', prompt: '합성 요청문' }, summary: ['합성 요약'] },
  { week: '2026-11-30', published: '2026-12-04', verdict: { light: 'keep', headline: '이전 주 판결', body: '이전 주 풀이' }, waste: { name: '이전 헛돈', why: '이전 까닭', instead: '이전 대안' }, recipe: { title: '이전 레시피', when: '이전 상황', prompt: '이전 요청문' }, summary: ['이전 요약'] } ] };
async function patchnotesFile(t, body = PATCHNOTES) {
  const directory = await mkdtemp(join(tmpdir(), 'synk-book-patchnotes-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'patchnotes.json');
  await writeFile(file, typeof body === 'string' ? body : JSON.stringify(body));
  return file;
}

test('[READER-0] 독자 코드 정규화 · 기본 해시 · salt 덮어쓰기, 저장소 코드에 평문이 없다', async () => {
  const { normalizeReaderCode, hashReaderCode, resolveReaderCodeConfig, READER_CODE_HASHES, READER_CHANNELS, READER_PERK_DAYS } = await import('./book-store.mjs');
  assert.deepEqual(Object.keys(BOOK_KINDS), ['orders', 'requests', 'entitlements', 'codes', 'readerCodes', 'releases']);
  assert.equal(BOOK_KINDS.readerCodes, 'bookReaderCodes');
  assert.deepEqual(READER_CHANNELS, ['kmong', 'taling', 'kdp', 'gumroad', 'whop', 'mbook', 'polar', 'ridi', 'direct', 'external']);
  assert.ok(Object.isFrozen(READER_CHANNELS));
  assert.equal(READER_PERK_DAYS, 30);
  assert.equal(normalizeReaderCode('test-rdr2-fix9'), 'TESTRDR2FIX9');
  assert.equal(normalizeReaderCode('ＴＥＳＴ－ＲＤＲ２－ＦＩＸ９'), 'TESTRDR2FIX9');
  assert.equal(normalizeReaderCode('ABCD EFGH JKLM'), 'ABCDEFGHJKLM');
  for (const bad of ['ABCD-EFGH', 'ABCD-EFGH-JKLM-N', 'x'.repeat(41), 42, null]) assert.equal(normalizeReaderCode(bad), null);
  assert.equal(normalizeAccessCode('XXXX-ABCD-EFGH'), null);
  assert.equal(hashReaderCode('TESTRDR2FIX9'), readerHash(READER_FIXTURE));
  assert.deepEqual(READER_CODE_HASHES, ['a0f820ca2e314e85abec78342b1f3df5481fbed6bc4fbc497c3dfab27895bc4e']);
  const config = resolveReaderCodeConfig(READER_ENV);
  assert.deepEqual(config.hashes, [READER_CODE_HASHES[0], readerHash(READER_FIXTURE)]);
  assert.equal(resolveReaderCodeConfig({}).salt, 'synk-ai-manual-v1:');
  assert.equal(resolveReaderCodeConfig({ SYNK_BOOK_READER_CODE_SALT: 'other:' }).salt, 'other:');
  // 회사 서버 격리 패키지(최상위 release-manifest.json 존재)가 아닌 전체 저장소에서는 웹북 원천과 같은 기본 해시를 반드시 대조한다
  const inReleaseCandidate = fs.existsSync(new URL('../../../../../release-manifest.json', import.meta.url));
  if (!inReleaseCandidate) {
    const copy = fs.readFileSync(new URL('../../../../../experiences/synk-ai-manual/src/copy.js', import.meta.url), 'utf8');
    assert.ok(copy.includes(READER_CODE_HASHES[0]));
    assert.ok(copy.includes("salt: 'synk-ai-manual-v1:'"));
  }
});

test('[READER-1] 부록 2 공용 코드: 연결 · 같은 계정 멱등 · 다른 계정 독립 연결, 서재에 owned · 30일 특전, 주문 원장은 그대로', async t => {
  const READER_EN_1 = 'TEST-RDR2-EN19';
  const store = await tempStore(t), books = createBookStore({ store, env: { ...READER_ENV, SYNK_BOOK_READER_CODE_HASHES_EN: readerHash(READER_EN_1) } });
  const first = books.claimReaderCodeForAccount(ALICE, { accessCode: 'test rdr2 fix9', channel: ' KMONG ' }, NOW);
  assert.equal(first.duplicate, false);
  assert.equal(first.owned.source, 'reader_code');
  assert.equal(first.owned.channel, 'kmong');
  assert.equal(first.owned.productId, 'ai-manual-12w');
  assert.equal(first.owned.planName, '서점 구매 독자 인증');
  assert.equal(first.owned.downloads, null);
  assert.equal(first.owned.updatesUntil, days(NOW, 84));
  assert.equal(first.owned.updatesActive, true);
  assert.deepEqual(first.perk, { kind: 'solio_reader_trial', days: 30, grantedAt: NOW, expiresAt: days(NOW, 30), active: true });
  const again = books.claimReaderCodeForAccount(ALICE, { accessCode: READER_FIXTURE }, days(NOW, 1));
  assert.equal(again.duplicate, true);
  assert.equal(again.owned.grantedAt, NOW);
  assert.equal(again.owned.channel, 'kmong');
  const bob = books.claimReaderCodeForAccount(BOB, { accessCode: READER_EN_1, bookId: 'ai-manual-en-v1', channel: 'kdp' }, NOW);
  assert.equal(bob.duplicate, false);
  assert.deepEqual([bob.owned.productId, bob.owned.lang, bob.owned.currency], ['ai-manual-en-12w', 'en', 'USD']);
  const lib = books.library(ALICE, { now: days(NOW, 2) });
  assert.equal(lib.owned.length, 1);
  assert.match(lib.owned[0].orderId, /^reader:edition:[0-9a-f]{16}:/);
  assert.equal(lib.owned[0].orderId, first.owned.orderId);
  // [GA3] 같은 공용 코드로 만료 뒤 다시 넣어도 기간 · 특전이 리셋되지 않고, 다른 판본(bookId) 교차 등록은 400 INVALID_CODE로 차단한다
  const resetTry = books.claimReaderCodeForAccount(ALICE, { accessCode: READER_FIXTURE, bookId: 'ai-manual-v1', channel: 'kmong' }, days(NOW, 90));
  assert.equal(resetTry.duplicate, true);
  assert.equal(resetTry.owned.orderId, first.owned.orderId);
  assert.equal(resetTry.owned.updatesActive, false);
  assert.equal(resetTry.perk.active, false);
  assert.throws(() => books.claimReaderCodeForAccount(ALICE, { accessCode: READER_FIXTURE, bookId: 'ai-manual-en-v1', channel: 'kdp' }, days(NOW, 90)), error => error.status === 400 && error.code === 'INVALID_CODE');
  assert.deepEqual(lib.readerPerk, { kind: 'solio_reader_trial', days: 30, grantedAt: NOW, expiresAt: days(NOW, 30), active: true });
  assert.equal(books.library(ALICE, { now: days(NOW, 31) }).readerPerk.active, false);
  // [1218d GA3] 특전을 받기 전 시각에는 서재의 특전 표시도 꺼져 있다(요금제의 perkUntil과 같은 답)
  const early = books.library(ALICE, { now: days(NOW, -1) });
  assert.deepEqual([early.readerPerk?.active, books.perkUntil(ALICE, days(NOW, -1))], [false, null]);
  assert.equal(books.library('33333333-3333-4333-8333-333333333333', { now: NOW }).readerPerk, null);
  assert.equal(store.count(BOOK_KINDS.orders), 0);
  assert.equal(store.count(BOOK_KINDS.entitlements), 2);
  // 계정 번호 원문은 원장에 없다
  assert.ok(!JSON.stringify(store.all(BOOK_KINDS.entitlements)).includes(ALICE));
  // 기본 env(웹북 기본 해시만)에서는 시험 코드가 통하지 않는다
  const plain = createBookStore({ store, env: {} });
  assert.throws(() => plain.claimReaderCodeForAccount(ALICE, { accessCode: 'ZZZZ-ZZZZ-ZZZZ' }, NOW), error => error.status === 400 && error.code === 'INVALID_CODE');
  // salt를 바꾸면 그 salt로 만든 해시만 맞는다
  const salted = createBookStore({ store, env: { SYNK_BOOK_READER_CODE_SALT: 'synk-ai-manual-v2:', SYNK_BOOK_READER_CODE_HASHES: readerHash(READER_FIXTURE, 'synk-ai-manual-v2:') } });
  assert.equal(salted.claimReaderCodeForAccount('55555555-5555-4555-8555-555555555555', { accessCode: READER_FIXTURE }, NOW).duplicate, false);
  // [1218d GA2] 소금을 바꿔 같은 코드의 해시를 다시 등록해도 이미 연결한 계정은 같은 행을 찾는다. 특전과 기간이 다시 시작되지 않는다
  const rows = store.count(BOOK_KINDS.entitlements);
  const relinked = salted.claimReaderCodeForAccount(ALICE, { accessCode: READER_FIXTURE }, days(NOW, 10));
  assert.deepEqual([relinked.duplicate, relinked.perk.expiresAt, store.count(BOOK_KINDS.entitlements)], [true, days(NOW, 30), rows]);
  assert.equal(salted.perkUntil(ALICE, days(NOW, 10)), days(NOW, 30));
  // [1218e 카본 A1] 소금과 상관없는 열쇠가 생기기 전에 만든 옛 행(열쇠 없음)도 기본 소금의 해시로 찾는다. 특전과 기간이 다시 시작되지 않는다
  const aliceRow = store.get(BOOK_KINDS.entitlements, first.owned.orderId);
  assert.ok(aliceRow?.codeKey, '지금 판이 만든 행은 열쇠를 지닌다');
  const oldRow = { ...aliceRow };
  delete oldRow.codeKey;
  store.put(BOOK_KINDS.entitlements, first.owned.orderId, oldRow);
  const relinkedOld = salted.claimReaderCodeForAccount(ALICE, { accessCode: READER_FIXTURE }, days(NOW, 11));
  assert.deepEqual([relinkedOld.duplicate, relinkedOld.perk.expiresAt, store.count(BOOK_KINDS.entitlements)], [true, days(NOW, 30), rows]);
  // [1218e GA2] 찾은 김에 열쇠를 다시 적는다
  assert.equal(store.get(BOOK_KINDS.entitlements, first.owned.orderId).codeKey, aliceRow.codeKey);
  // 새 소금으로 만든 행은 소금과 상관없는 열쇠를 지녀, 소금을 또 바꿔도 같은 행을 찾는다
  const third = createBookStore({ store, env: { SYNK_BOOK_READER_CODE_SALT: 'synk-ai-manual-v3:', SYNK_BOOK_READER_CODE_HASHES: readerHash(READER_FIXTURE, 'synk-ai-manual-v3:') } });
  const again5 = third.claimReaderCodeForAccount('55555555-5555-4555-8555-555555555555', { accessCode: READER_FIXTURE }, days(NOW, 5));
  assert.deepEqual([again5.duplicate, again5.perk.expiresAt, store.count(BOOK_KINDS.entitlements)], [true, days(NOW, 30), rows]);
  // [1218e GA2] 앞 판이 기본값이 아닌 소금(v2)으로 연결해 열쇠가 없는 행도, 소금을 v3로 바꿀 때 앞 소금을 남겨 두면 같은 행을 찾는다
  const v2Row = store.get(BOOK_KINDS.entitlements, again5.owned.orderId);
  assert.ok(v2Row?.codeKey);
  const bare = { ...v2Row };
  delete bare.codeKey;
  store.put(BOOK_KINDS.entitlements, v2Row.id, bare);
  const kept = createBookStore({ store, env: { SYNK_BOOK_READER_CODE_SALT: 'synk-ai-manual-v3:', SYNK_BOOK_READER_CODE_SALT_PREVIOUS: ' synk-ai-manual-v2: , ', SYNK_BOOK_READER_CODE_HASHES: readerHash(READER_FIXTURE, 'synk-ai-manual-v3:') } });
  const again6 = kept.claimReaderCodeForAccount('55555555-5555-4555-8555-555555555555', { accessCode: READER_FIXTURE }, days(NOW, 6));
  assert.deepEqual([again6.duplicate, again6.perk.expiresAt, store.count(BOOK_KINDS.entitlements)], [true, days(NOW, 30), rows]);
  // 찾은 김에 열쇠를 적어, 그 뒤에는 앞 소금을 남기지 않아도 같은 행을 찾는다
  assert.equal(store.get(BOOK_KINDS.entitlements, v2Row.id).codeKey, v2Row.codeKey);
  const again7 = third.claimReaderCodeForAccount('55555555-5555-4555-8555-555555555555', { accessCode: READER_FIXTURE }, days(NOW, 7));
  assert.deepEqual([again7.duplicate, again7.perk.expiresAt, store.count(BOOK_KINDS.entitlements)], [true, days(NOW, 30), rows]);
  // [1218f GA2] 쉼표가 든 앞 소금도 찾는다. 하나면 그대로 적고, 여럿이면 JSON 배열로 적는다
  const COMMA = 'synk-ai-manual,v4:', CAROL = '66666666-6666-4666-8666-666666666666';
  const comma = createBookStore({ store, env: { SYNK_BOOK_READER_CODE_SALT: COMMA, SYNK_BOOK_READER_CODE_HASHES: readerHash(READER_FIXTURE, COMMA) } });
  const carol = comma.claimReaderCodeForAccount(CAROL, { accessCode: READER_FIXTURE }, NOW);
  assert.equal(carol.duplicate, false);
  const all = store.count(BOOK_KINDS.entitlements);
  const carolRow = store.get(BOOK_KINDS.entitlements, carol.owned.orderId);
  assert.ok(carolRow?.codeKey);
  const later = previous => createBookStore({ store, env: { SYNK_BOOK_READER_CODE_SALT: 'synk-ai-manual-v5:', SYNK_BOOK_READER_CODE_SALT_PREVIOUS: previous, SYNK_BOOK_READER_CODE_HASHES: readerHash(READER_FIXTURE, 'synk-ai-manual-v5:') } });
  for (const [previous, at] of [[COMMA, 3], [JSON.stringify(['synk-ai-manual-v2:', COMMA]), 4]]) {
    const row = { ...store.get(BOOK_KINDS.entitlements, carolRow.id) };
    delete row.codeKey;
    store.put(BOOK_KINDS.entitlements, carolRow.id, row);
    const back = later(previous).claimReaderCodeForAccount(CAROL, { accessCode: READER_FIXTURE }, days(NOW, at));
    assert.deepEqual([previous, back.duplicate, back.owned.orderId, back.perk.expiresAt, store.count(BOOK_KINDS.entitlements)], [previous, true, carolRow.id, days(NOW, 30), all]);
    assert.equal(store.get(BOOK_KINDS.entitlements, carolRow.id).codeKey, carolRow.codeKey);
  }
  assert.throws(() => books.claimReaderCodeForAccount('not-a-uuid', { accessCode: READER_FIXTURE }, NOW), error => error.status === 401);
});

test('[READER-2] 잘못된 코드 · 모르는 판매처 · 모르는 도서 · 모르는 JSON 칸은 400, 연결은 분당 10회 제한(429)', async t => {
  const { call, token, app } = await companyServer(t, { env: READER_ENV });
  const path = '/api/native/solio/library/claim-reader';
  assert.equal(isBookStorePath(path), true);
  assert.equal(isBookStorePath('/api/native/solio/library/updates'), true);
  assert.equal(isBookStorePath('/api/admin/book-orders/reader-codes'), true);
  assert.equal((await call('POST', path, { json: { accessCode: READER_FIXTURE } })).status, 401);
  assert.equal((await call('GET', path, { bearer: token(ALICE) })).status, 405);
  const bad = await call('POST', path, { json: { accessCode: 'AAAA-BBBB-CCCC' }, bearer: token(ALICE) });
  assert.deepEqual([bad.status, bad.data.error.code, bad.data.error.message], [400, 'INVALID_CODE', '독자 코드를 확인해 주세요. 책 부록 2에 적힌 코드를 그대로 입력해 주세요.']);
  assert.equal((await call('POST', path, { json: { accessCode: 'short' }, bearer: token(ALICE) })).data.error.code, 'INVALID_CODE');
  assert.equal((await call('POST', path, { json: { accessCode: READER_FIXTURE, channel: 'amazon' }, bearer: token(ALICE) })).data.error.code, 'INVALID_INPUT');
  assert.equal((await call('POST', path, { json: { accessCode: READER_FIXTURE, channel: 7 }, bearer: token(ALICE) })).data.error.code, 'INVALID_INPUT');
  assert.equal((await call('POST', path, { json: { accessCode: READER_FIXTURE, bookId: 'toString' }, bearer: token(ALICE) })).data.error.code, 'INVALID_INPUT');
  assert.equal((await call('POST', path, { json: { accessCode: READER_FIXTURE, accountId: BOB }, bearer: token(ALICE) })).data.error.code, 'INVALID_INPUT');
  assert.equal((await call('POST', path + '?x=1', { json: { accessCode: READER_FIXTURE }, bearer: token(ALICE) })).status, 400);
  assert.equal(app.store.count(BOOK_KINDS.entitlements), 0);
  // 여기까지 6회 셌다(로그인 · 메서드 · 쿼리 거부는 세지 않는다). 7번째 정상 연결, 8~10번째 멱등 재연결, 11번째는 429
  const ok = await call('POST', path, { json: { accessCode: READER_FIXTURE.toLowerCase(), channel: 'taling' }, bearer: token(ALICE) });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.version, 1);
  assert.equal(ok.data.owned.channel, 'taling');
  for (let i = 0; i < 3; i++) assert.equal((await call('POST', path, { json: { accessCode: READER_FIXTURE }, bearer: token(ALICE) })).data.duplicate, true);
  const limited = await call('POST', path, { json: { accessCode: READER_FIXTURE }, bearer: token(ALICE) });
  assert.equal(limited.status, 429);
  assert.equal(limited.data.error.code, 'RATE_LIMITED');
  assert.equal(limited.headers.get('retry-after'), '60');
  // 다른 계정은 따로 센다
  assert.equal((await call('POST', path, { json: { accessCode: READER_FIXTURE }, bearer: token(BOB) })).status, 200);
});

test('[READER-3] 관리자 1회용 초대코드: 발급 → ALICE 연결 → BOB 409 → 회수하면 ALICE 서재에서 바로 빠진다', async t => {
  const { call, token, staff, origin, app } = await companyServer(t, { env: READER_ENV });
  const admin = staff('admin'), member = staff('member');
  const adminHeaders = who => ({ Cookie: who.cookie, Origin: origin, 'X-CSRF-Token': who.csrf });
  const codesPath = '/api/admin/book-orders/reader-codes';
  assert.equal((await call('GET', codesPath)).status, 401);
  assert.equal((await call('GET', codesPath, { headers: { Cookie: member.cookie } })).status, 403);
  assert.equal((await call('POST', codesPath, { json: { channel: 'kmong' }, headers: { Cookie: admin.cookie, Origin: origin } })).status, 403);
  assert.equal((await call('POST', codesPath, { json: { channel: 'kmong' }, headers: adminHeaders(member) })).status, 403);
  assert.equal((await call('POST', codesPath, { json: { channel: 'kmong', price: 1 }, headers: adminHeaders(admin) })).data.error.code, 'INVALID_INPUT');
  assert.equal((await call('POST', codesPath, { json: { channel: 'amazon' }, headers: adminHeaders(admin) })).data.error.code, 'INVALID_INPUT');
  assert.equal((await call('POST', codesPath, { json: { weeks: 0 }, headers: adminHeaders(admin) })).data.error.code, 'INVALID_INPUT');
  const issued = await call('POST', codesPath, { json: { channel: 'kmong', weeks: 24, perkDays: 45, note: '크몽 12월 묶음' }, headers: adminHeaders(admin) });
  assert.equal(issued.status, 201);
  assert.match(issued.data.accessCode, /^SYNK-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.match(issued.data.codeId, /^rc_[0-9a-f]{24}$/);
  assert.deepEqual([issued.data.bookId, issued.data.channel, issued.data.weeks, issued.data.perkDays], ['ai-manual-v1', 'kmong', 24, 45]);
  const code = issued.data.accessCode;
  // 원장 · 감사 기록에 원문 코드가 없다
  const raw = JSON.stringify([app.store.all(BOOK_KINDS.readerCodes), app.store.all('audit')]);
  assert.ok(!raw.includes(code) && !raw.includes(code.replace(/-/g, '')));
  assert.ok(app.store.all('audit').some(row => row.action === 'book-reader-code-issued' && row.subject === issued.data.codeId));
  const listed = await call('GET', codesPath, { headers: { Cookie: admin.cookie } });
  assert.equal(listed.status, 200);
  assert.deepEqual([listed.data.codes[0].code, listed.data.codes[0].status], ['SYNK-****-' + code.slice(-4), 'available']);
  assert.ok(!listed.text.includes(code));
  const claim = who => call('POST', '/api/native/solio/library/claim-reader', { json: { accessCode: code }, bearer: token(who) });
  const alice = await claim(ALICE);
  assert.equal(alice.status, 200);
  assert.equal(alice.data.duplicate, false);
  assert.deepEqual([alice.data.owned.source, alice.data.owned.channel, alice.data.owned.weeks, alice.data.perk.days], ['reader_code', 'kmong', 24, 45]);
  assert.equal((await claim(ALICE)).data.duplicate, true);
  const bob = await claim(BOB);
  assert.deepEqual([bob.status, bob.data.error.code, bob.data.error.message], [409, 'ALREADY_CLAIMED', '이미 다른 계정에 연결된 초대코드입니다. hello@synk.im으로 알려 주세요.']);
  assert.equal((await call('GET', '/api/native/solio/library', { bearer: token(BOB) })).data.owned.length, 0);
  assert.equal((await call('GET', codesPath, { headers: { Cookie: admin.cookie } })).data.codes[0].status, 'claimed');
  assert.equal((await call('GET', '/api/native/solio/library', { bearer: token(ALICE) })).data.owned.length, 1);
  // 회수
  const revokePath = `${codesPath}/${issued.data.codeId}/revoke`;
  assert.equal((await call('POST', revokePath, { json: {}, headers: { Cookie: admin.cookie, Origin: origin } })).status, 403);
  assert.equal((await call('POST', `${codesPath}/rc_${'0'.repeat(24)}/revoke`, { json: {}, headers: adminHeaders(admin) })).status, 404);
  const revoked = await call('POST', revokePath, { json: {}, headers: adminHeaders(admin) });
  assert.equal(revoked.status, 200);
  assert.deepEqual([revoked.data.status, revoked.data.entitlementRevoked, revoked.data.duplicate], ['revoked', true, false]);
  assert.equal((await call('POST', revokePath, { json: {}, headers: adminHeaders(admin) })).data.duplicate, true);
  const after = await call('GET', '/api/native/solio/library', { bearer: token(ALICE) });
  assert.deepEqual([after.data.owned.length, after.data.readerPerk], [0, null]);
  assert.equal((await claim(ALICE)).data.error.code, 'INVALID_CODE');
  assert.equal((await call('GET', codesPath, { headers: { Cookie: admin.cookie } })).data.codes[0].status, 'revoked');
  assert.equal(app.store.all('audit').filter(row => row.action === 'book-reader-code-revoked').length, 1);
});

test('[READER-4] 자체결제 열람 코드를 주문 번호 없이 연결: codeActivatedAt을 쓰지 않아 7일 환불 유지, 다른 계정은 409', async t => {
  const { call, token, app } = await companyServer(t, { env: READER_ENV });
  const books = createBookStore({ store: app.store, env: {} });
  const made = books.createOrder(order({ paymentMethod: 'transfer' }), { now: NOW });
  const paid = books.settleOrderPaid(made.order.orderId, { pgProvider: 'manual', paidAmount: 39000, now: NOW });
  const path = '/api/native/solio/library/claim-reader';
  const claimed = await call('POST', path, { json: { accessCode: paid.accessCode.toLowerCase() }, bearer: token(ALICE) });
  assert.equal(claimed.status, 200);
  assert.equal(claimed.data.duplicate, false);
  assert.equal(claimed.data.owned.orderId, made.order.orderId);
  assert.equal(claimed.data.owned.source, 'direct');
  assert.equal(claimed.data.perk.days, 30);
  const row = app.store.get(BOOK_KINDS.orders, made.order.orderId);
  assert.equal(row.codeActivatedAt, undefined);
  assert.equal(row.status, 'PAID');
  assert.deepEqual(books.refundEligibility(row, NOW), { canRefund: true, reasons: [] });
  assert.equal((await call('POST', path, { json: { accessCode: paid.accessCode }, bearer: token(ALICE) })).data.duplicate, true);
  const stolen = await call('POST', path, { json: { accessCode: paid.accessCode }, bearer: token(BOB) });
  assert.deepEqual([stolen.status, stolen.data.error.code], [409, 'ALREADY_CLAIMED']);
  assert.equal(app.store.get(BOOK_KINDS.orders, made.order.orderId).accountKey, row.accountKey);
  // 환불된 주문의 코드는 통하지 않는다
  const other = books.createOrder(order({ paymentMethod: 'transfer' }), { now: NOW });
  const otherPaid = books.settleOrderPaid(other.order.orderId, { pgProvider: 'manual', paidAmount: 39000, now: NOW });
  await books.refundOrder(other.order.orderId, { now: NOW });
  assert.equal((await call('POST', path, { json: { accessCode: otherPaid.accessCode }, bearer: token(BOB) })).data.error.code, 'INVALID_CODE');
});

test('[READER-5] GET /library/updates: 미인증 401, 미보유 403 BOOK_REQUIRED, 기간 만료 403 UPDATES_EXPIRED, 보유 계정 200 + 패치노트', async t => {
  const file = await patchnotesFile(t);
  const { call, token, app } = await companyServer(t, { env: { ...READER_ENV, SYNK_BOOK_PATCHNOTES_PATH: file } });
  const path = '/api/native/solio/library/updates';
  const CAROL = '55555555-5555-4555-8555-555555555555', DAVE = '66666666-6666-4666-8666-666666666666';
  assert.equal((await call('GET', path)).status, 401);
  assert.equal((await call('POST', path, { bearer: token(ALICE) })).status, 405);
  assert.equal((await call('GET', path + '?week=1', { bearer: token(ALICE) })).status, 400);
  const none = await call('GET', path, { bearer: token(ALICE) });
  assert.deepEqual([none.status, none.data.error.code, none.data.error.message], [403, 'BOOK_REQUIRED', '보유한 도서가 확인된 계정에서만 주간 업데이트를 볼 수 있어요.']);
  const books = createBookStore({ store: app.store, env: READER_ENV });
  books.claimReaderCodeForAccount(BOB, { accessCode: READER_FIXTURE }, '2025-01-01T00:00:00.000Z');
  const expired = await call('GET', path, { bearer: token(BOB) });
  assert.deepEqual([expired.status, expired.data.error.code, expired.data.error.message], [403, 'UPDATES_EXPIRED', '주간 업데이트 열람 기간이 끝났어요.']);
  // 외부 독자 코드 보유
  assert.equal((await call('POST', '/api/native/solio/library/claim-reader', { json: { accessCode: READER_FIXTURE }, bearer: token(CAROL) })).status, 200);
  const reader = await call('GET', path, { bearer: token(CAROL) });
  assert.equal(reader.status, 200);
  assert.deepEqual(reader.data, { version: 1, bookId: 'ai-manual-v1', season: PATCHNOTES.season, weeks: PATCHNOTES.weeks, latestWeek: '2026-12-07' });
  assert.equal(reader.headers.get('cache-control'), 'no-store');
  // 자체결제 보유
  const made = books.createOrder(order({ paymentMethod: 'transfer' }), { now: new Date().toISOString() });
  const paid = books.settleOrderPaid(made.order.orderId, { pgProvider: 'manual', paidAmount: 39000, now: new Date().toISOString() });
  books.claimOrderForAccount(DAVE, { orderId: made.order.orderId, accessCode: paid.accessCode }, new Date().toISOString());
  const direct = await call('GET', path, { bearer: token(DAVE) });
  assert.equal(direct.status, 200);
  assert.equal(direct.data.latestWeek, '2026-12-07');
  // 웹 로그인 토큰 폴백은 받지 않는다
  const web = token(DAVE, { client_id: PORTAL_ENTRY_IDENTITY.clientId });
  assert.equal((await call('GET', path, { bearer: web, headers: { Origin: 'https://synk.im' } })).data.error.code, 'CLIENT_FORBIDDEN');
});

test('[READER-6] 패치노트 파일이 없거나 형식이 깨지면 503 UPDATES_UNAVAILABLE, 권한 원장은 그대로', async t => {
  const store = await tempStore(t);
  const reader = extra => createBookStore({ store, env: READER_ENV, ...extra });
  reader().claimReaderCodeForAccount(ALICE, { accessCode: READER_FIXTURE }, NOW);
  const before = JSON.stringify(store.all(BOOK_KINDS.entitlements));
  assert.equal(reader({ readPatchnotes: () => PATCHNOTES }).readUpdatesForAccount(ALICE, { now: NOW }).weeks.length, 2);
  for (const broken of [{ readPatchnotes: () => { throw Object.assign(new Error('missing'), { code: 'ENOENT' }); } }, { patchnotesPath: join(tmpdir(), 'synk-missing-' + randomBytes(4).toString('hex') + '.json') },
    { patchnotesPath: await patchnotesFile(t, '{not json') }, { readPatchnotes: () => ({ version: 2, weeks: [] }) }, { readPatchnotes: () => ({ version: 1, weeks: [{ week: '2026-12-07' }] }) }]) {
    assert.throws(() => reader(broken).readUpdatesForAccount(ALICE, { now: NOW }), error => error.status === 503 && error.code === 'UPDATES_UNAVAILABLE');
  }
  assert.throws(() => reader({ readPatchnotes: () => PATCHNOTES }).readUpdatesForAccount(ALICE, { now: days(NOW, 85) }), error => error.code === 'UPDATES_EXPIRED');
  assert.throws(() => reader({ readPatchnotes: () => PATCHNOTES }).readUpdatesForAccount(BOB, { now: NOW }), error => error.code === 'BOOK_REQUIRED');
  assert.equal(JSON.stringify(store.all(BOOK_KINDS.entitlements)), before);
  // 기본 경로는 웹북 패치노트(experiences/synk-ai-manual/src/data/patchnotes.json)를 읽는다
  assert.equal(reader().readUpdatesForAccount(ALICE, { now: NOW }).version, 1);
});

test('[READER-7] 자체결제 서재 줄은 기존 칸을 그대로 두고 source · perk만 더한다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {} });
  const made = books.createOrder(order({ paymentMethod: 'transfer' }), { now: NOW });
  const paid = books.settleOrderPaid(made.order.orderId, { pgProvider: 'manual', paidAmount: 39000, now: NOW });
  books.claimOrderForAccount(ALICE, { orderId: made.order.orderId, accessCode: paid.accessCode }, NOW);
  const lib = books.library(ALICE, { now: NOW });
  const row = lib.owned[0];
  for (const key of ['orderId', 'bookId', 'lang', 'currency', 'productId', 'title', 'edition', 'planName', 'weeks', 'grantedAt', 'paidAt', 'updatesUntil', 'updatesActive', 'webbookUrl', 'downloads', 'accessCode']) assert.ok(Object.hasOwn(row, key), key);
  assert.equal(row.source, 'direct');
  assert.deepEqual(row.perk, { kind: 'solio_reader_trial', days: 30, grantedAt: NOW, expiresAt: days(NOW, 30), active: true });
  assert.deepEqual(lib.readerPerk, row.perk);
});

test('[READER-8] 회사 서버 패키징 book-patchnotes.json이 웹북 원천과 같고 Dockerfile에 실린다', () => {
  const packaged = fs.readFileSync(new URL('./book-patchnotes.json', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const parsed = JSON.parse(packaged);
  assert.equal(parsed.version, 1);
  assert.ok(Array.isArray(parsed.weeks) && parsed.weeks.length > 0);
  const inReleaseCandidate = fs.existsSync(new URL('../../../../../release-manifest.json', import.meta.url));
  if (!inReleaseCandidate) {
    const source = fs.readFileSync(new URL('../../../../../experiences/synk-ai-manual/src/data/patchnotes.json', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(packaged, source);
  }
  const docker = fs.readFileSync(new URL('./Dockerfile', import.meta.url), 'utf8');
  const ignore = fs.readFileSync(new URL('./Dockerfile.dockerignore', import.meta.url), 'utf8');
  assert.match(docker, /docs\/마케팅\/온라인마케팅지도\/engagement\/company\/book-patchnotes\.json/);
  assert.match(ignore, /^!docs\/마케팅\/온라인마케팅지도\/engagement\/company\/book-patchnotes\.json$/m);
});

test('[READER-GA2] 자체결제 주문으로 인앱 업데이트를 읽으면 codeActivatedAt이 기록되어 일반 환불이 막히고, refundingAt 주문은 열람 차단된다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {}, readPatchnotes: () => PATCHNOTES });
  const made = books.createOrder(order({ paymentMethod: 'transfer' }), { now: NOW });
  const paid = books.settleOrderPaid(made.order.orderId, { pgProvider: 'manual', paidAmount: 39000, now: NOW });
  books.claimOrderForAccount(ALICE, { orderId: made.order.orderId, accessCode: paid.accessCode }, NOW);
  // 연결만 했을 때는 아직 환불 가능
  assert.equal(books.refundEligibility(books.getOrder(made.order.orderId), days(NOW, 1)).canRefund, true);
  // 인앱 업데이트 본문을 받으면 codeActivatedAt이 기록돼 7일 일반 환불 제한
  const res = books.readUpdatesForAccount(ALICE, { now: days(NOW, 1) });
  assert.equal(res.latestWeek, '2026-12-07');
  const after = books.getOrder(made.order.orderId);
  assert.equal(after.codeActivatedAt, days(NOW, 1));
  const elig = books.refundEligibility(after, days(NOW, 1));
  assert.equal(elig.canRefund, false);
  assert.ok(elig.reasons.includes('CODE_ACTIVATED'));
  // refundingAt 잠금이 걸린 주문은 updatesActive=false 및 409 REFUND_IN_PROGRESS로 차단된다(r2 GA2)
  store.put(BOOK_KINDS.orders, after.id, { ...after, refundingAt: days(NOW, 2) });
  assert.equal(books.library(ALICE, { now: days(NOW, 2) }).owned[0].updatesActive, false);
  assert.throws(() => books.readUpdatesForAccount(ALICE, { now: days(NOW, 2) }), error => error.status === 409 && error.code === 'REFUND_IN_PROGRESS');
});

test('[READER-R2-GA1-GA3] 환불 기한이 지난 활성 주문이 있으면 신규 미사용 주문에 codeActivatedAt을 쓰지 않고, 서로 다른 공용 코드는 독립 연결된다', async t => {
  const READER_FIXTURE_B = 'TEST-RDR2-SEC8';
  const multiEnv = { SYNK_BOOK_READER_CODE_HASHES_KO: readerHash(READER_FIXTURE), SYNK_BOOK_READER_CODE_HASHES_EN: readerHash(READER_FIXTURE_B) };
  const store = await tempStore(t), books = createBookStore({ store, env: multiEnv, readPatchnotes: () => PATCHNOTES });
  // r3 GA1: 일반 환불 기간(7일)이 지난 미사용 24주 주문이 활성인 계정에 최근 산 미사용 12주 주문을 추가하고 읽어도 12주 주문 환불이 유지된다
  const o24 = books.createOrder(order({ productId: 'ai-manual-24w', paymentMethod: 'transfer' }), { now: NOW });
  const p24 = books.settleOrderPaid(o24.order.orderId, { pgProvider: 'manual', paidAmount: 59000, now: NOW });
  books.claimOrderForAccount(ALICE, { orderId: o24.order.orderId, accessCode: p24.accessCode }, NOW);
  const o12 = books.createOrder(order({ productId: 'ai-manual-12w', paymentMethod: 'transfer' }), { now: days(NOW, 10) });
  const p12 = books.settleOrderPaid(o12.order.orderId, { pgProvider: 'manual', paidAmount: 39000, now: days(NOW, 10) });
  books.claimOrderForAccount(ALICE, { orderId: o12.order.orderId, accessCode: p12.accessCode }, days(NOW, 10));
  books.readUpdatesForAccount(ALICE, { now: days(NOW, 11) });
  assert.equal(books.getOrder(o12.order.orderId).codeActivatedAt ?? null, null);
  assert.equal(books.refundEligibility(books.getOrder(o12.order.orderId), days(NOW, 11)).canRefund, true);
  // r3 GA3: 공용 코드 A가 만료된 계정도 서로 다른 판본의 공용 코드 B는 독립적으로 새 권한을 받는다(같은 코드 A의 재등록 리셋 · 판본 교차 등록 차단)
  const firstA = books.claimReaderCodeForAccount(BOB, { accessCode: READER_FIXTURE, bookId: 'ai-manual-v1' }, NOW);
  const retryA = books.claimReaderCodeForAccount(BOB, { accessCode: READER_FIXTURE, bookId: 'ai-manual-v1' }, days(NOW, 90));
  assert.equal(retryA.duplicate, true);
  assert.equal(retryA.owned.orderId, firstA.owned.orderId);
  assert.equal(retryA.owned.updatesActive, false);
  assert.throws(() => books.claimReaderCodeForAccount(BOB, { accessCode: READER_FIXTURE, bookId: 'ai-manual-en-v1' }, days(NOW, 90)), error => error.status === 400 && error.code === 'INVALID_CODE');
  const secondB = books.claimReaderCodeForAccount(BOB, { accessCode: READER_FIXTURE_B, bookId: 'ai-manual-en-v1', channel: 'kdp' }, days(NOW, 90));
  assert.equal(secondB.duplicate, false);
  assert.notEqual(secondB.owned.orderId, firstA.owned.orderId);
  assert.equal(secondB.owned.updatesActive, true);
});

test('[READER-GA7] 빈 weeks 배열이나 본문·요청문이 비어 있는 패치노트는 503 UPDATES_UNAVAILABLE로 막는다', async t => {
  const store = await tempStore(t);
  const setup = readPatchnotes => createBookStore({ store, env: READER_ENV, readPatchnotes });
  setup(() => PATCHNOTES).claimReaderCodeForAccount(ALICE, { accessCode: READER_FIXTURE }, NOW);
  for (const bad of [
    { version: 1, weeks: [] },
    { version: 1, weeks: [{ week: '2026-12-07', published: '2026-12-07', verdict: {}, waste: {}, recipe: {}, summary: [] }] },
    { version: 1, weeks: [{ ...PATCHNOTES.weeks[0], verdict: { light: 'invalid', headline: 'h', body: 'b' } }] },
    { version: 1, weeks: [{ ...PATCHNOTES.weeks[0], recipe: { title: 't', when: 'w', prompt: '   ' } }] },
  ]) {
    assert.throws(() => setup(() => bad).readUpdatesForAccount(ALICE, { now: NOW }), error => error.status === 503 && error.code === 'UPDATES_UNAVAILABLE');
  }
});

test('[READER-GA8] 감사 기록(onCommit)이 실패하면 초대코드 발급 · 회수가 원장과 함께 통째로 롤백된다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {} });
  assert.throws(() => books.issueReaderCode({ channel: 'kmong' }, { now: NOW, onCommit: () => { throw new Error('audit-boom'); } }), /audit-boom/);
  assert.equal(store.count(BOOK_KINDS.readerCodes), 0);
  const issued = books.issueReaderCode({ channel: 'kmong' }, { now: NOW });
  assert.throws(() => books.revokeReaderCode(issued.codeId, { now: NOW, onCommit: () => { throw new Error('audit-boom'); } }), /audit-boom/);
  assert.equal(books.listReaderCodes({ now: NOW })[0].status, 'available');
});

test('[READER-GA1] HTTP claim-reader: 본문 도착 직전 PC 세션이 바뀌면 401로 막고 1회용 코드를 소비하지 않는다', async t => {
  const { createBookStoreRoutes } = await import('./book-store-routes.mjs');
  const store = await tempStore(t), books = createBookStore({ store, env: {} });
  const issued = books.issueReaderCode({ channel: 'kmong' }, { now: NOW });
  let calls = 0;
  const routes = createBookStoreRoutes({
    books,
    identity: async () => { calls += 1; return calls === 1 ? ALICE : BOB; },
    origin: 'https://workspace.synk.im',
    send: (res, status, body) => { res.status = status; res.body = body; res.writableEnded = true; },
  });
  const payload = Buffer.from(JSON.stringify({ accessCode: issued.accessCode, channel: 'kmong' }));
  const req = {
    method: 'POST', headers: { authorization: 'Bearer tok', 'content-type': 'application/json' },
    socket: { remoteAddress: '127.0.0.1' },
    iterator: async function* () { yield payload; },
  };
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, writableEnded: false, headersSent: false };
  await routes(req, res, new URL('https://workspace.synk.im/api/native/solio/library/claim-reader'));
  assert.equal(res.status, 401);
  assert.equal(calls, 2);
  assert.equal(books.listReaderCodes({ now: NOW })[0].status, 'available');
});

test('[READER-FABLE-P1A] 서재 owned의 updatesActivated는 미사용 7일 이내 자체결제만 false, 열람·7일 경과·독자 코드는 true다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: READER_ENV, readPatchnotes: () => PATCHNOTES });
  const o = books.createOrder(order({ productId: 'ai-manual-12w', paymentMethod: 'transfer' }), { now: NOW });
  const p = books.settleOrderPaid(o.order.orderId, { pgProvider: 'manual', paidAmount: 39000, now: NOW });
  books.claimOrderForAccount(ALICE, { orderId: o.order.orderId, accessCode: p.accessCode }, NOW);
  assert.equal(books.library(ALICE, { now: NOW }).owned[0].updatesActivated, false, '서재 연결 직후 미사용 7일 이내 주문은 false');
  assert.equal(books.library(ALICE, { now: days(NOW, 8) }).owned[0].updatesActivated, true, '7일 경과 뒤에는 true');
  books.readUpdatesForAccount(ALICE, { now: NOW });
  assert.equal(books.library(ALICE, { now: NOW }).owned[0].updatesActivated, true, '업데이트 열람 뒤에는 true');
  books.claimReaderCodeForAccount(BOB, { accessCode: READER_FIXTURE, channel: 'kmong' }, NOW);
  assert.equal(books.library(BOB, { now: NOW }).owned[0].updatesActivated, true, '외부 독자 코드는 처음부터 true');
});

test('[READER-EN-1] 영어판(ai-manual-en-v1) 독자 코드 연결 · ?bookId=ai-manual-en-v1 영문 패치노트 조회 · 판본 격리 · 쿼리 fail-closed', async t => {
  const READER_EN_FIXTURE = 'TEST-EN13-CODE';
  const READER_BOTH_ENV = { ...READER_ENV, SYNK_BOOK_READER_CODE_HASHES_EN: readerHash(READER_EN_FIXTURE) };
  const { call, token, app } = await companyServer(t, { env: READER_BOTH_ENV });
  const path = '/api/native/solio/library/updates';
  const CAROL = '55555555-5555-4555-8555-555555555555', DAVE = '66666666-6666-4666-8666-666666666666';
  // 쿼리 fail-closed: 지원하지 않는 판본 · 빈 값 · 중복 키 · 알 수 없는 키 모두 400 INVALID_INPUT
  for (const qs of ['?bookId=ai-manual-mn-v1', '?bookId=other', '?bookId=', '?foo=1', '?bookId=ai-manual-v1&bookId=ai-manual-en-v1', '?bookId=ai-manual-en-v1&foo=1']) {
    const bad = await call('GET', path + qs, { bearer: token(ALICE) });
    assert.deepEqual([bad.status, bad.data.error.code], [400, 'INVALID_INPUT'], qs);
  }
  // 판본 접두사 없는 환경 변수(SYNK_BOOK_READER_CODE_HASHES) 해시는 기본 한국어판 전용이므로 영어판 등록을 400 INVALID_CODE로 차단한다
  const bareCross = await call('POST', '/api/native/solio/library/claim-reader', { json: { accessCode: READER_FIXTURE, channel: 'gumroad', bookId: 'ai-manual-en-v1' }, bearer: token(ALICE) });
  assert.deepEqual([bareCross.status, bareCross.data.error.code], [400, 'INVALID_CODE']);
  // 영어판(Gumroad) 전용 부록 2 코드 연결
  const enClaim = await call('POST', '/api/native/solio/library/claim-reader', { json: { accessCode: READER_EN_FIXTURE, channel: 'gumroad', bookId: 'ai-manual-en-v1' }, bearer: token(ALICE) });
  assert.equal(enClaim.status, 200);
  assert.deepEqual([enClaim.data.owned.bookId, enClaim.data.owned.channel, enClaim.data.owned.source], ['ai-manual-en-v1', 'gumroad', 'reader_code']);
  const EN_PACKAGED = JSON.parse(fs.readFileSync(new URL('./book-patchnotes.en.json', import.meta.url), 'utf8'));
  // ?bookId=ai-manual-en-v1 → 영문 패치노트 반환(주차·제목은 현재 영문 원천 첫 항목과 대조해 다음 주 갱신에도 깨지지 않음)
  const enUpdates = await call('GET', path + '?bookId=ai-manual-en-v1', { bearer: token(ALICE) });
  assert.equal(enUpdates.status, 200);
  assert.equal(enUpdates.data.bookId, 'ai-manual-en-v1');
  assert.equal(enUpdates.data.latestWeek, EN_PACKAGED.weeks[0].week);
  assert.equal(enUpdates.data.weeks[0].verdict.headline, EN_PACKAGED.weeks[0].verdict.headline);
  assert.ok(!/[가-힣]/.test(JSON.stringify(enUpdates.data.weeks)), '영문 패치노트에 한글이 섞이지 않는다');
  // 영어판만 보유한 계정이 ?bookId 없이 호출해도 영문 패치노트를 돌려준다(구버전 호환)
  const fallback = await call('GET', path, { bearer: token(ALICE) });
  assert.deepEqual([fallback.status, fallback.data.bookId], [200, 'ai-manual-en-v1']);
  // 영어판만 보유한 계정이 한국어판(?bookId=ai-manual-v1)을 요청하면 403 BOOK_REQUIRED
  const crossKo = await call('GET', path + '?bookId=ai-manual-v1', { bearer: token(ALICE) });
  assert.deepEqual([crossKo.status, crossKo.data.error.code], [403, 'BOOK_REQUIRED']);

  // 한국어판만 보유한 계정이 영어판(?bookId=ai-manual-en-v1)을 요청하면 403 BOOK_REQUIRED
  const books = createBookStore({ store: app.store, env: READER_ENV });
  const koCode = books.issueReaderCode({ bookId: 'ai-manual-v1', channel: 'kmong' }, { now: new Date().toISOString() });
  assert.equal((await call('POST', '/api/native/solio/library/claim-reader', { json: { accessCode: koCode.accessCode, channel: 'kmong', bookId: 'ai-manual-v1' }, bearer: token(BOB) })).status, 200);
  assert.deepEqual([(await call('GET', path + '?bookId=ai-manual-en-v1', { bearer: token(BOB) })).status, (await call('GET', path + '?bookId=ai-manual-en-v1', { bearer: token(BOB) })).data.error.code], [403, 'BOOK_REQUIRED']);

  // 판본 간 7일 환불 보호 격리: CAROL은 한국어판 미사용 자체결제 주문 + 영어판 1회용 초대코드를 함께 보유
  const nowIso = new Date().toISOString();
  const koDirect = books.createOrder(order({ productId: 'ai-manual-12w', paymentMethod: 'transfer' }), { now: nowIso });
  const koPaid = books.settleOrderPaid(koDirect.order.orderId, { pgProvider: 'manual', paidAmount: 39000, now: nowIso });
  books.claimOrderForAccount(CAROL, { orderId: koDirect.order.orderId, accessCode: koPaid.accessCode }, nowIso);
  const enSingle = books.issueReaderCode({ bookId: 'ai-manual-en-v1', channel: 'whop' }, { now: nowIso });
  books.claimReaderCodeForAccount(CAROL, { accessCode: enSingle.accessCode, channel: 'whop', bookId: 'ai-manual-en-v1' }, nowIso);
  // 영어판 업데이트를 열어도 한국어판 미사용 자체결제 주문에 codeActivatedAt이 찍히지 않는다
  const carolEn = await call('GET', path + '?bookId=ai-manual-en-v1', { bearer: token(CAROL) });
  assert.deepEqual([carolEn.status, carolEn.data.bookId], [200, 'ai-manual-en-v1']);
  assert.equal(books.getOrder(koDirect.order.orderId).codeActivatedAt ?? null, null);
  assert.equal(books.refundEligibility(books.getOrder(koDirect.order.orderId), nowIso).canRefund, true);

  // 한국어판 만료 + 영어판 활성 혼합: ?bookId=ai-manual-v1은 403 UPDATES_EXPIRED, ?bookId=ai-manual-en-v1은 200
  const oldKo = books.issueReaderCode({ bookId: 'ai-manual-v1', channel: 'kmong', weeks: 12 }, { now: '2025-01-01T00:00:00.000Z' });
  books.claimReaderCodeForAccount(DAVE, { accessCode: oldKo.accessCode, channel: 'kmong', bookId: 'ai-manual-v1' }, '2025-01-01T00:00:00.000Z');
  const activeEn = books.issueReaderCode({ bookId: 'ai-manual-en-v1', channel: 'gumroad', weeks: 12 }, { now: nowIso });
  books.claimReaderCodeForAccount(DAVE, { accessCode: activeEn.accessCode, channel: 'gumroad', bookId: 'ai-manual-en-v1' }, nowIso);
  const daveKo = await call('GET', path + '?bookId=ai-manual-v1', { bearer: token(DAVE) });
  assert.deepEqual([daveKo.status, daveKo.data.error.code], [403, 'UPDATES_EXPIRED']);
  const daveEn = await call('GET', path + '?bookId=ai-manual-en-v1', { bearer: token(DAVE) });
  assert.deepEqual([daveEn.status, daveEn.data.bookId], [200, 'ai-manual-en-v1']);
  const daveDefault = await call('GET', path, { bearer: token(DAVE) });
  assert.deepEqual([daveDefault.status, daveDefault.data.bookId], [200, 'ai-manual-en-v1']);

  // 카본 A2 보강: 한·영 모두 미사용 자체결제(direct) 보유 시 영어판 열람은 영어판 주문에만 codeActivatedAt을 찍고 한국어판 환불을 보존한다.
  // 또한 CAROL(한국어 direct + 영어 reader_code)이 한국어판을 열람하면 영어 reader_code에 가려지지 않고 한국어 direct 주문에 codeActivatedAt이 찍힌다.
  const EVE = '77777777-7777-4777-8777-777777777777';
  const eveKo = books.createOrder(order({ productId: 'ai-manual-12w', paymentMethod: 'transfer' }), { now: nowIso });
  const eveKoPaid = books.settleOrderPaid(eveKo.order.orderId, { pgProvider: 'manual', paidAmount: 39000, now: nowIso });
  books.claimOrderForAccount(EVE, { orderId: eveKo.order.orderId, accessCode: eveKoPaid.accessCode }, nowIso);
  const eveEn = books.createOrder(order({ bookId: 'ai-manual-en-v1', productId: 'ai-manual-en-12w', paymentMethod: 'card', receiptType: 'none' }), { now: nowIso });
  const eveEnPaid = books.settleOrderPaid(eveEn.order.orderId, { pgProvider: 'manual', paidAmount: 29, now: nowIso });
  books.claimOrderForAccount(EVE, { orderId: eveEn.order.orderId, accessCode: eveEnPaid.accessCode }, nowIso);
  const eveEnUpdates = await call('GET', path + '?bookId=ai-manual-en-v1', { bearer: token(EVE) });
  assert.deepEqual([eveEnUpdates.status, eveEnUpdates.data.bookId], [200, 'ai-manual-en-v1']);
  assert.ok(books.getOrder(eveEn.order.orderId).codeActivatedAt, '영어판 자체결제 주문에만 codeActivatedAt 기록');
  assert.equal(books.getOrder(eveKo.order.orderId).codeActivatedAt ?? null, null, '한국어판 미사용 자체결제 주문은 환불 보호 유지');
  assert.equal(books.refundEligibility(books.getOrder(eveKo.order.orderId), nowIso).canRefund, true);
  // CAROL 반대 방향: 영어 reader_code가 있어도 한국어판 조회 시 한국어 direct 주문에 codeActivatedAt 정상 기록
  const carolKo = await call('GET', path + '?bookId=ai-manual-v1', { bearer: token(CAROL) });
  assert.deepEqual([carolKo.status, carolKo.data.bookId], [200, 'ai-manual-v1']);
  assert.ok(books.getOrder(koDirect.order.orderId).codeActivatedAt, '영어 reader_code에 가려지지 않고 한국어 자체결제 주문에 기록');

  // 카본 A3 보강: ① 몽골어판 단독 보유 계정의 무쿼리 조회 → 403 BOOK_REQUIRED(한국어판 누출 차단)
  const FRANK = '88888888-8888-4888-8888-888888888888';
  const mnCode = books.issueReaderCode({ bookId: 'ai-manual-mn-v1', channel: 'mbook', weeks: 12 }, { now: nowIso });
  books.claimReaderCodeForAccount(FRANK, { accessCode: mnCode.accessCode, channel: 'mbook', bookId: 'ai-manual-mn-v1' }, nowIso);
  const frankDefault = await call('GET', path, { bearer: token(FRANK) });
  assert.deepEqual([frankDefault.status, frankDefault.data.error.code], [403, 'BOOK_REQUIRED']);

  // 카본 A3 보강: ② 판본별 환불 잠금(refundingAt) 격리 — 한국어판 환불 진행 중 → 한국어 409, 영어판 200
  const eveKoRow = app.store.get(BOOK_KINDS.orders, eveKo.order.orderId);
  app.store.put(BOOK_KINDS.orders, eveKoRow.id, { ...eveKoRow, refundingAt: nowIso });
  const eveKoLocked = await call('GET', path + '?bookId=ai-manual-v1', { bearer: token(EVE) });
  assert.deepEqual([eveKoLocked.status, eveKoLocked.data.error.code], [409, 'REFUND_IN_PROGRESS']);
  const eveEnStillOk = await call('GET', path + '?bookId=ai-manual-en-v1', { bearer: token(EVE) });
  assert.deepEqual([eveEnStillOk.status, eveEnStillOk.data.bookId], [200, 'ai-manual-en-v1']);

  // 카본 A3 보강: ③ 영문 패치노트 손상/누락 및 아스트라 GA2(잘못된 날짜 "TBD" · 달력 밖 "2026-02-30") 시 503 차단 + 미사용 자체결제 환불 보호 유지
  const brokenEnStore = createBookStore({ store: app.store, env: READER_ENV, readPatchnotesEn: () => ({ version: 1, weeks: [] }) });
  assert.throws(() => brokenEnStore.readUpdatesForAccount(ALICE, { now: nowIso, bookId: 'ai-manual-en-v1' }), error => error.status === 503 && error.code === 'UPDATES_UNAVAILABLE');
  const missingEnStore = createBookStore({ store: app.store, env: READER_ENV, patchnotesEnPath: join(tmpdir(), 'synk-missing-en-' + randomBytes(4).toString('hex') + '.json') });
  assert.throws(() => missingEnStore.readUpdatesForAccount(ALICE, { now: nowIso, bookId: 'ai-manual-en-v1' }), error => error.status === 503 && error.code === 'UPDATES_UNAVAILABLE');

  const GRACE = '99999999-9999-4999-8999-999999999999';
  const graceOrder = books.createOrder(order({ bookId: 'ai-manual-en-v1', productId: 'ai-manual-en-12w', paymentMethod: 'card', receiptType: 'none' }), { now: nowIso });
  const gracePaid = books.settleOrderPaid(graceOrder.order.orderId, { pgProvider: 'manual', paidAmount: 29, now: nowIso });
  books.claimOrderForAccount(GRACE, { orderId: graceOrder.order.orderId, accessCode: gracePaid.accessCode }, nowIso);
  for (const badWeek of [{ ...EN_PACKAGED.weeks[0], week: 'TBD' }, { ...EN_PACKAGED.weeks[0], published: '2026-02-30' }]) {
    const badDateStore = createBookStore({ store: app.store, env: READER_ENV, readPatchnotesEn: () => ({ version: 1, season: EN_PACKAGED.season, weeks: [badWeek] }) });
    assert.throws(() => badDateStore.readUpdatesForAccount(GRACE, { now: nowIso, bookId: 'ai-manual-en-v1' }), error => error.status === 503 && error.code === 'UPDATES_UNAVAILABLE');
  }
  assert.equal(books.getOrder(graceOrder.order.orderId).codeActivatedAt ?? null, null, 'GA2: 잘못된 날짜 503 차단 시 codeActivatedAt을 찍지 않아 7일 환불 자격 유지');
  assert.equal(books.refundEligibility(books.getOrder(graceOrder.order.orderId), nowIso).canRefund, true);

  // 아스트라 GA1 · r2 GA1 · r2 GA2 보강: 판본 고정 공용 코드, 충돌 차단(fail-closed), 기존 저장 권한 정정, 내장 Rev 1.3 한·영 한정
  const { resolveReaderCodeConfig, READER_CODE_HASHES } = await import('./book-store.mjs');
  const defaultCfg = resolveReaderCodeConfig(READER_ENV);
  assert.deepEqual(defaultCfg.entries.find(e => e.hash === READER_CODE_HASHES[0])?.allowedBookIds, ['ai-manual-v1', 'ai-manual-en-v1']);
  assert.deepEqual(defaultCfg.entries.find(e => e.hash === readerHash(READER_FIXTURE))?.allowedBookIds, ['ai-manual-v1']);

  const KO_ONLY_CODE = 'TEST-KOON-LY11', EN_ONLY_CODE = 'TEST-ENON-LY22';
  const boundStore = createBookStore({ store: app.store, env: { SYNK_BOOK_READER_CODE_HASHES_KO: readerHash(KO_ONLY_CODE), SYNK_BOOK_READER_CODE_HASHES_EN: readerHash(EN_ONLY_CODE) } });
  const HANK = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  assert.throws(() => boundStore.claimReaderCodeForAccount(HANK, { accessCode: KO_ONLY_CODE, channel: 'gumroad', bookId: 'ai-manual-en-v1' }, nowIso), error => error.status === 400 && error.code === 'INVALID_CODE');
  assert.throws(() => boundStore.claimReaderCodeForAccount(HANK, { accessCode: EN_ONLY_CODE, channel: 'kmong', bookId: 'ai-manual-v1' }, nowIso), error => error.status === 400 && error.code === 'INVALID_CODE');
  const hankEn = boundStore.claimReaderCodeForAccount(HANK, { accessCode: EN_ONLY_CODE, channel: 'gumroad', bookId: 'ai-manual-en-v1' }, nowIso);
  assert.deepEqual([hankEn.duplicate, hankEn.owned.bookId, hankEn.owned.channel], [false, 'ai-manual-en-v1', 'gumroad']);
  assert.throws(() => boundStore.readUpdatesForAccount(HANK, { now: nowIso, bookId: 'ai-manual-v1' }), error => error.status === 403 && error.code === 'BOOK_REQUIRED');
  assert.equal(boundStore.readUpdatesForAccount(HANK, { now: nowIso, bookId: 'ai-manual-en-v1' }).bookId, 'ai-manual-en-v1');

  // r2 GA1: 예전 방식으로 같은 해시에 영어판 권한이 저장된 계정이 있을 때, 그 해시를 한국어판(_KO)에 고정하면
  // 조회(library · updates)와 재등록(claim) 모두 한국어판으로 정정되며 기존 만료일·특전은 리셋되지 않는다
  const IVAN = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const LEGACY_CODE = 'TEST-LEGA-CY33';
  const legacyEnStore = createBookStore({ store: app.store, env: { SYNK_BOOK_READER_CODE_HASHES_EN: readerHash(LEGACY_CODE) } });
  const ivanLegacy = legacyEnStore.claimReaderCodeForAccount(IVAN, { accessCode: LEGACY_CODE, channel: 'gumroad', bookId: 'ai-manual-en-v1' }, nowIso);
  assert.equal(ivanLegacy.owned.bookId, 'ai-manual-en-v1');
  const laterIso = days(nowIso, 10);
  const pinnedKoStore = createBookStore({ store: app.store, env: { SYNK_BOOK_READER_CODE_HASHES_KO: readerHash(LEGACY_CODE) } });
  assert.deepEqual(pinnedKoStore.library(IVAN, { now: laterIso }).owned.map(r => [r.bookId, r.productId]), [['ai-manual-v1', 'ai-manual-12w']]);
  assert.throws(() => pinnedKoStore.readUpdatesForAccount(IVAN, { now: laterIso, bookId: 'ai-manual-en-v1' }), error => error.status === 403 && error.code === 'BOOK_REQUIRED');
  assert.equal(pinnedKoStore.readUpdatesForAccount(IVAN, { now: laterIso, bookId: 'ai-manual-v1' }).bookId, 'ai-manual-v1');
  const ivanFixed = pinnedKoStore.claimReaderCodeForAccount(IVAN, { accessCode: LEGACY_CODE, channel: 'kmong', bookId: 'ai-manual-v1' }, laterIso);
  assert.deepEqual([ivanFixed.duplicate, ivanFixed.owned.bookId, ivanFixed.owned.productId], [true, 'ai-manual-v1', 'ai-manual-12w']);
  assert.equal(ivanFixed.owned.grantedAt, ivanLegacy.owned.grantedAt, '기존 권한 정정 시 grantedAt · 만료일 리셋 금지');
  assert.equal(ivanFixed.owned.updatesUntil, ivanLegacy.owned.updatesUntil);
  assert.equal(ivanFixed.perk.expiresAt, ivanLegacy.perk.expiresAt);
  assert.throws(() => pinnedKoStore.claimReaderCodeForAccount(IVAN, { accessCode: LEGACY_CODE, channel: 'gumroad', bookId: 'ai-manual-en-v1' }, laterIso), error => error.status === 400 && error.code === 'INVALID_CODE');

  // r2 GA2: 같은 해시에 서로 다른 판본(_KO · _EN 또는 bare + _EN)이 중복 지정되면 설정 충돌로 해당 해시 발급을 전면 차단하고 경고를 남긴다
  const CLASH_CODE = 'TEST-CLAS-H444', clashHash = readerHash(CLASH_CODE);
  for (const conflictEnv of [
    { SYNK_BOOK_READER_CODE_HASHES_KO: clashHash, SYNK_BOOK_READER_CODE_HASHES_EN: clashHash },
    { SYNK_BOOK_READER_CODE_HASHES: `ai-manual-v1:${clashHash},ai-manual-en-v1:${clashHash}` },
    { SYNK_BOOK_READER_CODE_HASHES: clashHash, SYNK_BOOK_READER_CODE_HASHES_EN: clashHash },
  ]) {
    const cfg = resolveReaderCodeConfig(conflictEnv);
    assert.ok(cfg.conflicts.includes(clashHash) && !cfg.hashes.includes(clashHash));
    const warnings = [];
    const conflictStore = createBookStore({ store: app.store, env: conflictEnv, warn: msg => warnings.push(msg) });
    assert.equal(warnings.length, 1);
    assert.throws(() => conflictStore.claimReaderCodeForAccount(HANK, { accessCode: CLASH_CODE, channel: 'kmong', bookId: 'ai-manual-v1' }, nowIso), error => error.status === 400 && error.code === 'INVALID_CODE');
    assert.throws(() => conflictStore.claimReaderCodeForAccount(HANK, { accessCode: CLASH_CODE, channel: 'gumroad', bookId: 'ai-manual-en-v1' }, nowIso), error => error.status === 400 && error.code === 'INVALID_CODE');
  }

  // Fable 설계 검토 P1 · P2 · P3 보강: 내장 Rev 1.3 한·영 공유 해시 실동작(readerCodeBuiltinHashes 주입)
  // ① 몽골어판 차단, ② bare SYNK_BOOK_READER_CODE_HASHES에 내장 해시 중복 기재 시에도 한·영 공유 유지,
  // ③ 구버전 앱에서 한국어판으로 먼저 연결된 계정이 영어판으로 정정 재등록 시 같은 행을 정정(기간·특전 비리셋, 동시 보유 불가, 원판 기록 남김)
  const SHARED_CODE = 'TEST-REV1-3SHR', sharedHash = readerHash(SHARED_CODE);
  const JUDY = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', KARL = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const sharedStore = createBookStore({ store: app.store, env: { SYNK_BOOK_READER_CODE_HASHES: sharedHash }, readerCodeBuiltinHashes: [sharedHash] });
  const sharedCfg = resolveReaderCodeConfig({ SYNK_BOOK_READER_CODE_HASHES: sharedHash }, { builtinHashes: [sharedHash] });
  assert.deepEqual(sharedCfg.entries, [{ hash: sharedHash, allowedBookIds: ['ai-manual-v1', 'ai-manual-en-v1'] }]);
  assert.equal('bookId' in sharedCfg.entries[0], false, 'entries에 오해 소지 있는 null bookId 칸이 없다');
  assert.throws(() => sharedStore.claimReaderCodeForAccount(JUDY, { accessCode: SHARED_CODE, channel: 'mbook', bookId: 'ai-manual-mn-v1' }, nowIso), error => error.status === 400 && error.code === 'INVALID_CODE');
  const judyKo = sharedStore.claimReaderCodeForAccount(JUDY, { accessCode: SHARED_CODE, channel: 'gumroad', bookId: 'ai-manual-v1' }, nowIso);
  assert.deepEqual([judyKo.duplicate, judyKo.owned.bookId], [false, 'ai-manual-v1']);
  const judyLater = days(nowIso, 15);
  const judyFixed = sharedStore.claimReaderCodeForAccount(JUDY, { accessCode: SHARED_CODE, channel: 'gumroad', bookId: 'ai-manual-en-v1' }, judyLater);
  assert.deepEqual([judyFixed.duplicate, judyFixed.owned.bookId, judyFixed.owned.productId], [true, 'ai-manual-en-v1', 'ai-manual-en-12w']);
  assert.equal(judyFixed.owned.grantedAt, judyKo.owned.grantedAt, '판본 정정 시 기간 · 특전 리셋 금지');
  assert.equal(judyFixed.owned.updatesUntil, judyKo.owned.updatesUntil);
  assert.equal(judyFixed.perk.expiresAt, judyKo.perk.expiresAt);
  assert.equal(sharedStore.library(JUDY, { now: judyLater }).owned.length, 1, '한 행으로 두 판본 동시 보유 차단');
  assert.throws(() => sharedStore.readUpdatesForAccount(JUDY, { now: judyLater, bookId: 'ai-manual-v1' }), error => error.status === 403 && error.code === 'BOOK_REQUIRED');
  assert.equal(sharedStore.readUpdatesForAccount(JUDY, { now: judyLater, bookId: 'ai-manual-en-v1' }).bookId, 'ai-manual-en-v1');
  const savedJudyRow = app.store.get(BOOK_KINDS.entitlements, judyFixed.owned.orderId);
  assert.deepEqual([savedJudyRow.bookIdCorrectedFrom, savedJudyRow.correctedAt], ['ai-manual-v1', judyLater]);
  const karlEn = sharedStore.claimReaderCodeForAccount(KARL, { accessCode: SHARED_CODE, channel: 'kdp', bookId: 'ai-manual-en-v1' }, nowIso);
  assert.deepEqual([karlEn.duplicate, karlEn.owned.bookId], [false, 'ai-manual-en-v1']);
});

test('[READER-EN-2] 회사 서버 패키징 book-patchnotes.en.json이 웹북 원천과 같고 Dockerfile · Dockerfile.dockerignore에 실린다', () => {
  const packaged = fs.readFileSync(new URL('./book-patchnotes.en.json', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const parsed = JSON.parse(packaged);
  assert.equal(parsed.version, 1);
  assert.ok(Array.isArray(parsed.weeks) && parsed.weeks.length > 0);
  const inReleaseCandidate = fs.existsSync(new URL('../../../../../release-manifest.json', import.meta.url));
  if (!inReleaseCandidate) {
    const source = fs.readFileSync(new URL('../../../../../experiences/synk-ai-manual/src/data/patchnotes.en.json', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(packaged, source);
  }
  const docker = fs.readFileSync(new URL('./Dockerfile', import.meta.url), 'utf8');
  const ignore = fs.readFileSync(new URL('./Dockerfile.dockerignore', import.meta.url), 'utf8');
  const hasDockerCopy = (text, src, dst) => text.split(/\r?\n/).some(line => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !/^COPY\s+\[/.test(trimmed)) return false;
    try {
      const args = JSON.parse(trimmed.replace(/^COPY\s+/, ''));
      return Array.isArray(args) && args.length === 2 && args[0] === src && args[1] === dst;
    } catch { return false; }
  });
  const enRel = 'docs/마케팅/온라인마케팅지도/engagement/company/book-patchnotes.en.json';
  const enDst = '/workspace/' + enRel;
  assert.equal(hasDockerCopy(docker, enRel, enDst), true);
  // r2 GA3: 쉼표 뒤 공백 표기도 허용하고 주석(# COPY)은 거부한다
  assert.equal(hasDockerCopy(`COPY ["${enRel}", "${enDst}"]`, enRel, enDst), true);
  assert.equal(hasDockerCopy(`# COPY ["${enRel}","${enDst}"]`, enRel, enDst), false);
  assert.match(ignore, /^!docs\/마케팅\/온라인마케팅지도\/engagement\/company\/book-patchnotes\.en\.json$/m);
});

test('독자 특전은 환불 중인 주문을 건너뛰고 살아 있는 가장 긴 기간만 돌려준다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {} });
  // 긴 특전(산 책 30일)을 먼저, 짧은 특전(독자 코드 12일)을 나중에 넣는다. 마지막 줄만 돌려주면 12일이 나온다
  const { order: { orderId } } = books.createOrder(order({ paymentMethod: 'transfer' }), { now: NOW });
  const paid = books.settleOrderPaid(orderId, { pgProvider: 'manual', paidAmount: 39000, now: NOW });
  books.claimOrderForAccount(ALICE, { orderId, accessCode: paid.accessCode }, NOW);
  const issued = books.issueReaderCode({ perkDays: 12 }, { now: NOW });
  books.claimReaderCodeForAccount(ALICE, { accessCode: issued.accessCode, channel: 'kmong' }, NOW);
  // 끝까지 보냈지만 원장 기록이 보류된 내려받기를 하나 둔다. 서재 읽기는 이것을 다시 쓰지만 요금제 읽기는 쓰지 않아야 한다
  const download = books.beginDownload(orderId, NOW), put = store.put;
  store.put = function (kind, key, body) {
    if (kind === BOOK_KINDS.orders && body?.downloadedAt) throw Object.assign(new Error('database is locked'), { code: 'ERR_SQLITE_ERROR' });
    return put.call(this, kind, key, body);
  };
  download.complete(NOW);
  store.put = put;
  download.release();
  // 요금제를 확인하는 읽기는 어떤 주문을 보든 아무것도 쓰지 않는다(보류된 기록 다시 쓰기나 대기 주문 정리 없음).
  // 내려받기 표는 저장하지 않는 서명 값이라 발급해도 바뀌는 것이 없다.
  const changes = store.db.prepare('SELECT total_changes() AS n');
  const quiet = read => {
    const before = changes.get().n, out = read();
    assert.equal(changes.get().n, before);
    return out;
  };
  assert.equal(quiet(() => books.perkUntil(ALICE, Date.parse(NOW))), days(NOW, 30));
  // 특전을 받기 전 시각에는 아직 살아 있는 특전이 없다
  assert.equal(quiet(() => books.perkUntil(ALICE, Date.parse(NOW) - 86400000)), null);
  // 관리자의 입금 확인은 그 자체가 증거로 적힌다. 증거 칸이 생기기 전에 사람이 입금을 확인해 확정한 옛 주문(칸이 없다)도 그대로 센다
  assert.equal(store.get(BOOK_KINDS.orders, orderId).payProof, 'manual');
  const { payProof: _, ...manual } = store.get(BOOK_KINDS.orders, orderId);
  store.put(BOOK_KINDS.orders, orderId, manual);
  assert.equal(quiet(() => books.perkUntil(ALICE, Date.parse(NOW))), days(NOW, 30));
  store.put(BOOK_KINDS.orders, orderId, { ...books.getOrder(orderId), refundingAt: NOW });
  assert.equal(quiet(() => books.perkUntil(ALICE, NOW)), days(NOW, 12));
  assert.equal(quiet(() => books.perkUntil(BOB, NOW)), null);
  assert.equal(quiet(() => books.perkUntil(ALICE, days(NOW, 12))), null);
  // 같은 보류 기록을 서재 읽기는 다시 쓴다. 위의 변경 수 검사가 보류 기록 다시 쓰기를 잡을 수 있다는 뜻이다
  const before = changes.get().n;
  books.library(ALICE, { now: NOW });
  assert.ok(changes.get().n > before);
});

test('독자 특전은 산 책 특전과 독자 코드 특전이 함께 살아 있으면 받은 차례와 상관없이 더 늦게 끝나는 쪽을 돌려준다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {} });
  const buy = (account, now) => {
    const { order: { orderId } } = books.createOrder(order({ paymentMethod: 'transfer' }), { now });
    const paid = books.settleOrderPaid(orderId, { pgProvider: 'manual', paidAmount: 39000, now });
    books.claimOrderForAccount(account, { orderId, accessCode: paid.accessCode }, now);
  };
  const code = (account, perkDays, now) => {
    const issued = books.issueReaderCode({ perkDays }, { now });
    books.claimReaderCodeForAccount(account, { accessCode: issued.accessCode, channel: 'kmong' }, now);
  };
  // 산 책 특전(30일)이 25일째일 때 12일짜리 독자 코드를 받으면 37일째까지 이어진다
  buy(ALICE, NOW);
  code(ALICE, 12, days(NOW, 25));
  assert.equal(books.perkUntil(ALICE, days(NOW, 26)), days(NOW, 37));
  // 40일짜리 독자 코드를 먼저 받고 다음 날 책을 사도 40일째까지다
  code(BOB, 40, NOW);
  buy(BOB, days(NOW, 1));
  assert.equal(books.perkUntil(BOB, days(NOW, 2)), days(NOW, 40));
  // 서재의 대표 특전도 나중에 받은 31일째 특전이 아니라 요금제와 같은 40일째를 보인다
  const { readerPerk } = books.library(BOB, { now: days(NOW, 2) });
  assert.deepEqual([readerPerk.active, readerPerk.expiresAt], [true, days(NOW, 40)]);
});

test('[1218d B3] 독자 특전은 거둔 독자 코드를 세지 않고, 살아 있는 특전을 뒤늦게 다시 연결하거나 정산해도 처음 받은 날부터 센다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {} });
  const CAROL = '55555555-5555-4555-8555-555555555555';
  // 1회용 독자 코드(40일)를 관리자가 거두면 기간 안이라도 요금제와 서재 모두 특전이 없다
  const revoked = books.issueReaderCode({ perkDays: 40 }, { now: NOW });
  books.claimReaderCodeForAccount(CAROL, { accessCode: revoked.accessCode, channel: 'kmong' }, NOW);
  assert.equal(books.perkUntil(CAROL, days(NOW, 1)), days(NOW, 40));
  books.revokeReaderCode(revoked.codeId, { now: days(NOW, 1) });
  assert.equal(books.perkUntil(CAROL, days(NOW, 2)), null);
  assert.equal(books.library(CAROL, { now: days(NOW, 2) }).readerPerk, null);
  // 0일째 산 책(30일)을 10일째에 주문 번호로 다시 연결하고, 열람 코드만으로 다시 넣고, 같은 결제로 다시 확정해도 30일째에 끝난다
  const { order: { orderId } } = books.createOrder(order({ paymentMethod: 'transfer' }), { now: NOW });
  const paid = books.settleOrderPaid(orderId, { pgProvider: 'manual', paidAmount: 39000, now: NOW });
  books.claimOrderForAccount(ALICE, { orderId, accessCode: paid.accessCode }, NOW);
  const late = days(NOW, 10);
  assert.equal(books.claimOrderForAccount(ALICE, { orderId, accessCode: paid.accessCode }, late).duplicate, true);
  assert.equal(books.claimReaderCodeForAccount(ALICE, { accessCode: paid.accessCode }, late).duplicate, true);
  assert.equal(books.settleOrderPaid(orderId, { pgProvider: 'manual', paidAmount: 39000, now: late }).duplicate, true);
  assert.equal(books.perkUntil(ALICE, late), days(NOW, 30));
  assert.equal(books.library(ALICE, { now: late }).readerPerk.expiresAt, days(NOW, 30));
  assert.equal(books.perkUntil(ALICE, days(NOW, 30)), null);
  // 0일째 받은 1회용 독자 코드(12일)를 10일째에 같은 계정이 다시 넣어도 12일째에 끝난다
  const single = books.issueReaderCode({ perkDays: 12 }, { now: NOW });
  books.claimReaderCodeForAccount(BOB, { accessCode: single.accessCode, channel: 'kmong' }, NOW);
  const again = books.claimReaderCodeForAccount(BOB, { accessCode: single.accessCode, channel: 'kmong' }, late);
  assert.deepEqual([again.duplicate, again.perk.expiresAt], [true, days(NOW, 12)]);
  assert.equal(books.perkUntil(BOB, late), days(NOW, 12));
  assert.equal(books.perkUntil(BOB, days(NOW, 12)), null);
});

test('시험 채널이나 시험 키로 확정한 책 주문은 서재에는 들어가도 솔리오 독자 특전으로 세지 않는다', async t => {
  const env = { ...PORTONE_ENV, SYNK_BOOK_ALLOW_TEST_CHANNEL: '1' };
  const { store, books, mock, id } = await paidPortone(t, { env, mock: pgMock({ channelType: 'TEST' }) });
  // 시험 채널 결제에는 실제 돈의 증거가 없다
  assert.deepEqual([store.get(BOOK_KINDS.orders, id).status, store.get(BOOK_KINDS.orders, id).payProof], ['PAID', null]);
  assert.equal(books.library(ALICE, { now: NOW }).owned.length, 1);
  assert.equal(books.perkUntil(ALICE, Date.parse(NOW)), null);
  // 서재의 특전 표시도 요금제와 같은 답이다
  assert.equal(books.library(ALICE, { now: NOW }).owned[0].perk.active, false);
  // 시험 설정을 끈 뒤에도 그 주문은 특전이 되지 않는다
  assert.equal(createBookStore({ store, env: PORTONE_ENV, fetcher: mock.fetcher }).perkUntil(ALICE, Date.parse(NOW)), null);
  // 실제 채널(LIVE) 결제만 증거가 적히고 특전이 된다
  const live = await paidPortone(t, { accountId: BOB, mock: pgMock({ channelType: 'LIVE' }) });
  assert.equal(live.store.get(BOOK_KINDS.orders, live.id).payProof, 'portone-live');
  assert.equal(live.books.perkUntil(BOB, Date.parse(NOW)), days(NOW, 30));
  assert.equal(live.books.library(BOB, { now: NOW }).owned[0].perk.active, true);
  // 증거 칸이 생기기 전에 온라인 결제로 확정한 옛 주문은 실제 돈인지 알 수 없어 세지 않는다. 서재에도 특전이 꺼져 보인다
  const { payProof: _, ...old } = live.store.get(BOOK_KINDS.orders, live.id);
  live.store.put(BOOK_KINDS.orders, live.id, old);
  assert.equal(live.books.perkUntil(BOB, Date.parse(NOW)), null);
  assert.equal(live.books.library(BOB, { now: NOW }).owned[0].perk.active, false);
  // 다른 결제사의 증거가 적힌 주문도 세지 않는다(증거는 그 결제사의 것이어야 한다)
  live.store.put(BOOK_KINDS.orders, live.id, { ...old, payProof: 'toss-live' });
  assert.equal(live.books.perkUntil(BOB, Date.parse(NOW)), null);
  // [1218d B2] 관리자의 입금 확인 증거('manual')가 온라인 결제 주문에 적혀 있어도 세지 않는다. 서재에도 특전이 꺼져 보인다
  live.store.put(BOOK_KINDS.orders, live.id, { ...old, payProof: 'manual' });
  assert.equal(live.books.perkUntil(BOB, Date.parse(NOW)), null);
  assert.equal(live.books.library(BOB, { now: NOW }).owned[0].perk.active, false);
  // 결제사 답에 채널 종류가 없거나 모르는 종류(대소문자가 다른 것 포함)면 증거가 없다. 서재에는 들어가도 특전으로 세지 않는다
  for (const mock of [pgMock(), pgMock({ channelType: 'SANDBOX' }), pgMock({ channelType: 'live' })]) {
    const blank = await paidPortone(t, { accountId: BOB, mock });
    assert.deepEqual([blank.store.get(BOOK_KINDS.orders, blank.id).status, blank.store.get(BOOK_KINDS.orders, blank.id).payProof], ['PAID', null]);
    assert.equal(blank.books.library(BOB, { now: NOW }).owned.length, 1);
    assert.equal(blank.books.library(BOB, { now: NOW }).owned[0].perk.active, false);
    assert.equal(blank.books.perkUntil(BOB, Date.parse(NOW)), null);
  }
  // 비회원으로 산 주문을 나중에 서재에 연결할 때도 연결 응답의 특전 표시가 요금제와 같은 답이다.
  // 시험 채널로 산 주문은 특전이 꺼진 채로, 실제 채널로 산 주문은 요금제가 보는 날까지 켜진 채로 연결된다
  const guest = await paidPortone(t, { env, mock: pgMock({ channelType: 'TEST' }), accountId: null });
  const claimed = guest.books.claimOrderForAccount(BOB, { orderId: guest.id, accessCode: guest.paid.accessCode }, NOW);
  assert.deepEqual([claimed.owned.perk.active, guest.books.perkUntil(BOB, Date.parse(NOW))], [false, null]);
  const liveGuest = await paidPortone(t, { mock: pgMock({ channelType: 'LIVE' }), accountId: null });
  const liveClaimed = liveGuest.books.claimOrderForAccount(BOB, { orderId: liveGuest.id, accessCode: liveGuest.paid.accessCode }, NOW);
  assert.deepEqual([liveClaimed.owned.perk.active, liveClaimed.owned.perk.expiresAt, liveGuest.books.perkUntil(BOB, Date.parse(NOW))], [true, days(NOW, 30), days(NOW, 30)]);
  // [1218d B2] 주문 번호 없이 열람 코드만 넣어 연결하는 길(claim-reader)도 연결 응답의 특전 표시가 요금제와 같은 답이다
  for (const [channelType, testEnv, until] of [['TEST', env, null], ['LIVE', PORTONE_ENV, days(NOW, 30)]]) {
    const coded = await paidPortone(t, { env: testEnv, mock: pgMock({ channelType }), accountId: null });
    const linked = coded.books.claimReaderCodeForAccount(BOB, { accessCode: coded.paid.accessCode }, NOW);
    assert.deepEqual([linked.duplicate, linked.owned.source, linked.perk.active, linked.perk.active ? linked.perk.expiresAt : null, coded.books.perkUntil(BOB, Date.parse(NOW))],
      [false, 'direct', until !== null, until, until], channelType);
  }
});

test('토스는 실제 키(live_)로 승인한 결제만 실제 돈의 증거로 적고, 다른 꼴의 키로 승인한 주문은 서재에만 넣는다', async t => {
  // 고정 시험 값이다. 실제 키와 같은 꼴의 글이 저장소에 그대로 남지 않게 이어 붙인다
  const liveKey = ['live', 'sk', 'toss', 'fixture'].join('_');
  // live로 시작해도 live_가 아닌 키, 중간에 live_가 든 키도 증거가 아니다. 앞머리가 정확히 live_일 때만이다
  const cases = [[liveKey, 'toss-live'], [TOSS_ENV.TOSS_SECRET_KEY, null], ['sk_toss_fixture', null], ['TEST_sk_toss_fixture', null], ['LIVE_sk_toss_fixture', null],
    ['liveX_sk_toss_fixture', null], ['test_' + liveKey, null]];
  // 승인 응답으로 확정하는 길, 이미 처리된 승인을 조회로 확정하는 길, 승인 결과를 몰라 조회로 확정하는 길이 모두 같은 증거를 적는다
  const done = (mock, made, paymentKey) => mock.state.tossPayments.set(paymentKey, { paymentKey, orderId: made.order.orderId, status: 'DONE', currency: 'KRW', totalAmount: 39000 });
  const routes = {
    confirm: () => {},
    already: (mock, made, paymentKey) => { done(mock, made, paymentKey); mock.state.tossConfirm = () => ({ http: 400, code: 'ALREADY_PROCESSED_PAYMENT' }); },
    lookup: (mock, made, paymentKey) => { done(mock, made, paymentKey); mock.state.tossConfirm = () => ({ http: 500, code: 'FAILED_INTERNAL_SYSTEM_PROCESSING' }); },
  };
  for (const [key, proof] of cases) {
    for (const [route, prepare] of Object.entries(routes)) {
      const mock = pgMock({ tossKey: key }), store = await tempStore(t), toss = createBookStore({ store, env: { ...TOSS_ENV, TOSS_SECRET_KEY: key }, fetcher: mock.fetcher });
      const made = toss.createOrder(order(), { accountId: ALICE, now: NOW }), paymentKey = 'pk_' + route, what = key + ' ' + route;
      prepare(mock, made, paymentKey);
      await toss.confirmOrder(made.order.orderId, made.receiptToken, { paymentKey }, { now: NOW });
      const saved = store.get(BOOK_KINDS.orders, made.order.orderId);
      assert.deepEqual([saved.status, saved.pgProvider, saved.payProof], ['PAID', 'toss', proof], what);
      assert.equal(toss.library(ALICE, { now: NOW }).owned.length, 1, what);
      assert.equal(toss.library(ALICE, { now: NOW }).owned[0].perk.active, proof !== null, what);
      assert.equal(toss.perkUntil(ALICE, Date.parse(NOW)), proof ? days(NOW, 30) : null, what);
      // 그 길을 실제로 탔다(이미 처리됨과 결과 모름은 조회를 한 번 부른다)
      assert.equal(mock.calls.filter(call => call.init.method === 'GET').length, route === 'confirm' ? 0 : 1, what);
    }
  }
  // [1218d B2] 증거 칸이 생기기 전에 토스로 확정한 옛 주문도 실제 돈인지 알 수 없어 세지 않는다(옛 주문은 관리자의 입금 확인만 센다). 서재에도 특전이 꺼져 보인다
  const oldStore = await tempStore(t), oldToss = createBookStore({ store: oldStore, env: { ...TOSS_ENV, TOSS_SECRET_KEY: liveKey }, fetcher: pgMock({ tossKey: liveKey }).fetcher });
  const oldMade = oldToss.createOrder(order(), { accountId: ALICE, now: NOW });
  await oldToss.confirmOrder(oldMade.order.orderId, oldMade.receiptToken, { paymentKey: 'pk_old' }, { now: NOW });
  const { payProof, ...old } = oldStore.get(BOOK_KINDS.orders, oldMade.order.orderId);
  assert.deepEqual([old.pgProvider, payProof, oldToss.perkUntil(ALICE, Date.parse(NOW))], ['toss', 'toss-live', days(NOW, 30)]);
  oldStore.put(BOOK_KINDS.orders, oldMade.order.orderId, old);
  assert.equal(oldToss.perkUntil(ALICE, Date.parse(NOW)), null);
  assert.equal(oldToss.library(ALICE, { now: NOW }).owned[0].perk.active, false);
});

test('결제 확정은 결제사 이름과 실제 돈의 증거를 늘 받고, 빠지거나 짝이 맞지 않으면 아무것도 쓰지 않고 거절한다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {} });
  const { order: { orderId } } = books.createOrder(order({ paymentMethod: 'transfer' }), { accountId: ALICE, now: NOW });
  const changes = store.db.prepare('SELECT total_changes() AS n'), before = changes.get().n;
  const base = { pgPaymentId: 'pay_fixture', paidAmount: 39000, now: NOW };
  for (const wrong of [{}, { pgProvider: 'portone-v2' }, { pgProvider: 'toss' }, { pgProvider: 'portone-v2', payProof: 'toss-live' }, { pgProvider: 'toss', payProof: 'portone-live' },
    { pgProvider: 'portone-v2', payProof: 'LIVE' }, { pgProvider: 'portone-v2', payProof: false }, { pgProvider: 'manual', payProof: null }, { pgProvider: 'manual', payProof: 'portone-live' },
    { pgProvider: 'polar' }, { pgProvider: 'polar', payProof: 'manual' }]) {
    assert.throws(() => books.settleOrderPaid(orderId, { ...base, ...wrong }), error => error.status === 400 && error.code === 'INVALID_INPUT', JSON.stringify(wrong));
  }
  assert.equal(changes.get().n, before);
  assert.equal(books.getOrder(orderId).status, 'RESERVED');
  // 증거가 없는 결제(모르는 결제사)도 결제됨이 되고 서재에 들어가지만 특전으로 세지 않는다
  const paid = books.settleOrderPaid(orderId, { ...base, pgProvider: 'polar', payProof: null });
  assert.deepEqual([paid.order.status, store.get(BOOK_KINDS.orders, orderId).payProof], ['PAID', null]);
  assert.equal(books.library(ALICE, { now: NOW }).owned.length, 1);
  assert.equal(books.library(ALICE, { now: NOW }).owned[0].perk.active, false);
  assert.equal(books.perkUntil(ALICE, Date.parse(NOW)), null);
  // 관리자의 입금 확인은 그 자체가 증거다(증거를 따로 주지 않아도, 같은 값을 주어도 된다)
  for (const proof of [undefined, 'manual']) {
    const made = books.createOrder(order({ paymentMethod: 'transfer' }), { accountId: BOB, now: NOW });
    books.settleOrderPaid(made.order.orderId, { pgProvider: 'manual', paidAmount: 39000, now: NOW, ...(proof ? { payProof: proof } : {}) });
    assert.equal(store.get(BOOK_KINDS.orders, made.order.orderId).payProof, 'manual');
  }
  assert.equal(books.perkUntil(BOB, Date.parse(NOW)), days(NOW, 30));
  // [1218d B1] 확정한 결제사와 증거는 뒤에 바꾸지 않는다. 증거 없이 확정한 주문에 같은 결제가 실제 돈의 증거를 들고 다시 오면 처음 답을 돌려주고,
  // 다른 결제가 오면 대조 기록만 남기고 409로 끝난다. 어느 쪽이든 적힌 결제사와 증거는 그대로다
  const once = books.createOrder(order({ paymentMethod: 'transfer' }), { now: NOW }).order.orderId;
  books.settleOrderPaid(once, { ...base, pgProvider: 'portone-v2', pgPaymentId: 'pay_once', payProof: null });
  const evidence = () => (({ status, pgProvider, pgPaymentId, payProof }) => [status, pgProvider, pgPaymentId, payProof])(store.get(BOOK_KINDS.orders, once));
  assert.deepEqual(evidence(), ['PAID', 'portone-v2', 'pay_once', null]);
  assert.equal(books.settleOrderPaid(once, { ...base, pgProvider: 'portone-v2', pgPaymentId: 'pay_once', payProof: 'portone-live' }).duplicate, true);
  assert.throws(() => books.settleOrderPaid(once, { ...base, pgProvider: 'toss', pgPaymentId: 'pk_other', payProof: 'toss-live' }), error => error.status === 409 && error.code === 'PAYMENT_CONFLICT');
  assert.deepEqual(evidence(), ['PAID', 'portone-v2', 'pay_once', null]);
});

test('서재의 대표 특전은 살아 있는 특전 가운데 가장 늦은 것이라, 꺼진 특전이 더 늦게 끝나도 요금제와 같은 날을 보인다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: PORTONE_ENV, fetcher: pgMock().fetcher });
  const live = createBookStore({ store, env: PORTONE_ENV, fetcher: pgMock({ channelType: 'LIVE' }).fetcher });
  // 0일째 관리자 입금 확인(30일째까지), 5일째 실제 채널 결제(35일째까지), 6일째 채널 칸이 없는 결제(36일째까지, 증거 없음).
  // 온라인 결제 설정에서는 계좌 이체도 결제사로 받으므로, 입금 확인 주문은 결제사를 켜지 않은 장부로 같은 저장소에 만든다
  const desk = createBookStore({ store, env: {} });
  const manual = desk.createOrder(order({ paymentMethod: 'transfer' }), { accountId: ALICE, now: NOW });
  desk.settleOrderPaid(manual.order.orderId, { pgProvider: 'manual', paidAmount: 39000, now: NOW });
  const card = async (shop, now) => {
    const made = shop.createOrder(order(), { accountId: ALICE, now });
    await shop.confirmOrder(made.order.orderId, made.receiptToken, {}, { now });
    return made.order.orderId;
  };
  const liveId = await card(live, days(NOW, 5)), blankId = await card(books, days(NOW, 6));
  assert.deepEqual([store.get(BOOK_KINDS.orders, liveId).payProof, store.get(BOOK_KINDS.orders, blankId).payProof], ['portone-live', null]);
  const same = (when, expected) => {
    const { readerPerk } = books.library(ALICE, { now: when }), until = books.perkUntil(ALICE, Date.parse(when));
    assert.equal(until, expected);
    assert.equal(readerPerk.active ? readerPerk.expiresAt : null, until);
  };
  same(days(NOW, 7), days(NOW, 35));
  // 실제 채널 결제가 환불 중이면 관리자 입금 확인의 30일째로 돌아간다
  store.put(BOOK_KINDS.orders, liveId, { ...books.getOrder(liveId), refundingAt: days(NOW, 7) });
  same(days(NOW, 7), days(NOW, 30));
  // [1218d B2] 증거 칸이 생기기 전에 입금 확인으로 확정한 옛 주문(칸이 없다)도 서재의 대표 특전이 요금제와 같은 날을 보인다
  const { payProof, ...legacy } = store.get(BOOK_KINDS.orders, manual.order.orderId);
  assert.equal(payProof, 'manual');
  store.put(BOOK_KINDS.orders, manual.order.orderId, legacy);
  same(days(NOW, 7), days(NOW, 30));
  // 살아 있는 특전이 없으면 요금제는 무료이고, 대표 특전은 꺼진 것 가운데 가장 늦은 것을 보인다
  store.put(BOOK_KINDS.orders, manual.order.orderId, { ...books.getOrder(manual.order.orderId), refundingAt: days(NOW, 7) });
  same(days(NOW, 7), null);
  assert.equal(books.library(ALICE, { now: days(NOW, 7) }).readerPerk.expiresAt, days(NOW, 36));
});

/* ---- 12-24 한국어판은 크몽에서만 판다(유호님 12-22). 예전 두 구성은 새로 팔지 않고, 이미 받은 주문만 끝까지 돌본다 ---- */
const OLD_KO = ['ai-manual-12w', 'ai-manual-24w'];
const notOnSale = error => error.status === 400 && error.code === 'INVALID_INPUT' && error.message === '지금은 팔지 않는 상품이에요.';

test('[한국어판 판매 종료] 상품표에 한국어 구성이 없고, 영어와 몽골어 구성은 그대로이며, 안쪽 표시(retired)는 나가지 않는다', async t => {
  const store = await tempStore(t), books = openBookStore({ store, env: PORTONE_ENV });
  for (const catalog of [publicCatalog(), books.catalogView().books, books.library(ALICE, { now: NOW }).catalog]) {
    assert.deepEqual(catalog.map(book => [book.bookId, book.plans.map(plan => plan.productId)]), [['ai-manual-v1', []], ['ai-manual-en-v1', ['ai-manual-en-12w', 'ai-manual-en-24w']], ['ai-manual-mn-v1', ['ai-manual-mn-12w', 'ai-manual-mn-24w']]]);
    assert.equal(catalog[0].title, '실전 AI & 바이브 코딩 매뉴얼');
    assert.ok(!JSON.stringify(catalog).includes('retired'));
  }
  assert.deepEqual(OLD_KO.map(id => BOOK_CATALOG['ai-manual-v1'].plans[id].retired), [true, true]);
});

test('[한국어판 판매 종료] 거둔 구성은 설정 값이 정확히 1일 때만 다시 팔고, 그때도 안쪽 표시(retired)는 나가지 않는다', async t => {
  const store = await tempStore(t), open = value => openBookStore({ store, env: { SYNK_BOOK_SELL_RETIRED_PLANS: value } });
  for (const value of [undefined, '', '0', 'true', 'yes', '11', 1, true]) {
    const books = open(value);
    assert.deepEqual(books.catalogView().books[0].plans, []);
    for (const productId of OLD_KO) assert.throws(() => books.createOrder(order({ productId }), { now: NOW }), notOnSale);
  }
  assert.equal(store.count(BOOK_KINDS.orders), 0);
  const reopened = open('1');
  for (const catalog of [reopened.catalogView().books, reopened.library(ALICE, { now: NOW }).catalog]) {
    assert.deepEqual(catalog[0].plans.map(plan => [plan.productId, plan.price]), [[OLD_KO[0], 39000], [OLD_KO[1], 59000]]);
    assert.ok(!JSON.stringify(catalog).includes('retired'));
  }
  assert.equal(reopened.createOrder(order(), { now: NOW }).order.status, 'RESERVED');
});

test('[한국어판 판매 종료] 새 한국어 주문은 결제 설정과 상관없이 받지 않고 저장소에 아무것도 남기지 않는다', async t => {
  for (const env of [{}, PORTONE_ENV, TOSS_ENV]) {
    const store = await tempStore(t), mock = pgMock(), books = openBookStore({ store, env, fetcher: mock.fetcher });
    for (const productId of OLD_KO) for (const extra of [{}, { requestId: REQ }, { source: 'solio-app' }, { bookId: 'ai-manual-v1' }]) {
      assert.throws(() => books.createOrder(order({ productId, ...extra }), { now: NOW }), notOnSale);
      assert.throws(() => books.createOrder(order({ productId, ...extra }), { accountId: ALICE, now: NOW }), notOnSale);
    }
    assert.deepEqual([store.count(BOOK_KINDS.orders), store.count(BOOK_KINDS.requests), mock.calls.length], [0, 0, 0]);
    assert.deepEqual([books.createOrder(enOrder(), { now: NOW }).order.status, books.createOrder(mnOrder(), { now: NOW }).order.status], ['RESERVED', 'RESERVED']);
  }
});

test('[한국어판 판매 종료] 예전에 받은 한국어 주문은 재시도, 결제 확인, 서재, 환불까지 그대로 된다', async t => {
  const store = await tempStore(t), mock = pgMock();
  const before = createBookStore({ store, env: PORTONE_ENV, fetcher: mock.fetcher }), books = openBookStore({ store, env: PORTONE_ENV, fetcher: mock.fetcher });
  const made = before.createOrder(order({ requestId: REQ }), { accountId: ALICE, now: NOW }), id = made.order.orderId;
  // 답을 못 받아 같은 요청 번호로 다시 보낸 주문은 새 주문이 아니다
  const again = books.createOrder(order({ requestId: REQ }), { accountId: ALICE, now: NOW });
  assert.deepEqual([again.duplicate, again.order.orderId, again.receiptToken], [true, id, made.receiptToken]);
  assert.throws(() => books.createOrder(order({ requestId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }), { accountId: ALICE, now: NOW }), notOnSale);
  assert.throws(() => books.createOrder(order({ requestId: REQ, productId: 'ai-manual-24w' }), { accountId: ALICE, now: NOW }), error => error.status === 409 && error.code === 'REQUEST_CONFLICT');
  assert.deepEqual(books.library(ALICE, { now: NOW }).pendingOrders.map(row => [row.orderId, row.amount]), [[id, 39000]]);
  assert.equal(books.readOrder(id, made.receiptToken, { now: NOW }).status, 'PENDING_PAYMENT');
  const paid = await books.confirmOrder(id, made.receiptToken, { paymentId: id }, { now: NOW });
  assert.equal(paid.order.status, 'PAID');
  assert.deepEqual(books.library(ALICE, { now: NOW }).owned.map(row => [row.orderId, row.productId, row.weeks]), [[id, 'ai-manual-12w', 12]]);
  const refunded = await books.refundOrder(id, { now: days(NOW, 1) });
  assert.equal(refunded.order.status, 'REFUNDED');
  assert.equal(store.count(BOOK_KINDS.orders), 1);
});

test('[한국어판 판매 종료] 결제 연동 없이 받아 둔 한국어 예약도 재시도, 영수증, 서재, 입금 확인, 주문번호 연결이 그대로 된다', async t => {
  const store = await tempStore(t), before = createBookStore({ store, env: {} }), books = openBookStore({ store, env: {} });
  for (const [productId, amount, weeks, requestId, accountId] of [['ai-manual-12w', 39000, 12, REQ, ALICE], ['ai-manual-24w', 59000, 24, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', BOB]]) {
    const input = order({ productId, requestId }), made = before.createOrder(input, { accountId, now: NOW }), id = made.order.orderId;
    const again = books.createOrder(input, { accountId, now: NOW });
    assert.deepEqual([made.order.status, again.duplicate, again.order.orderId, again.order.status, again.receiptToken], ['RESERVED', true, id, 'RESERVED', made.receiptToken]);
    assert.equal(books.readOrder(id, made.receiptToken, { now: NOW }).status, 'RESERVED');
    assert.deepEqual(books.library(accountId, { now: NOW }).pendingOrders.map(row => [row.orderId, row.status, row.amount]), [[id, 'RESERVED', amount]]);
    assert.equal(books.settleOrderPaid(id, { pgProvider: 'manual', paidAmount: amount, now: days(NOW, 1) }).order.status, 'PAID');
    assert.deepEqual(books.library(accountId, { now: days(NOW, 1) }).owned.map(row => [row.orderId, row.productId, row.weeks]), [[id, productId, weeks]]);
  }
  // 로그인하지 않고 홈페이지에서 예약한 분: 입금 확인 뒤 받은 비밀번호로 서재에 잇는다
  const guest = before.createOrder(order({ requestId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' }), { now: NOW }), guestId = guest.order.orderId;
  const { accessCode } = books.settleOrderPaid(guestId, { pgProvider: 'manual', paidAmount: 39000, now: days(NOW, 1) });
  books.claimOrderForAccount(ALICE, { orderId: guestId, accessCode }, days(NOW, 2));
  assert.deepEqual(books.library(ALICE, { now: days(NOW, 2) }).owned.map(row => row.orderId).includes(guestId), true);
  assert.equal(store.count(BOOK_KINDS.orders), 3);
});

test('[한국어판 판매 종료] 예전에 산 분과 크몽 독자 코드로 연 분은 지금 설정에서도 주간 글과 내려받기를 그대로 쓴다', async t => {
  const store = await tempStore(t), options = { store, env: {}, readPatchnotes: () => PATCHNOTES };
  const before = createBookStore(options), books = openBookStore(options);
  // 예전 12주 구성을 산 분: 비밀번호로 서재에 잇고, 주간 글을 읽고, PDF와 작업 폴더를 받는다
  const made = before.createOrder(order({ paymentMethod: 'transfer' }), { now: NOW }), id = made.order.orderId;
  const { accessCode } = books.settleOrderPaid(id, { pgProvider: 'manual', paidAmount: 39000, now: NOW });
  books.claimOrderForAccount(ALICE, { orderId: id, accessCode }, NOW);
  assert.deepEqual(books.readUpdatesForAccount(ALICE, { now: days(NOW, 1) }).weeks.map(row => row.week), ['2026-12-07', '2026-11-30']);
  const { downloads } = books.readOrder(id, made.receiptToken, { now: days(NOW, 1) });
  for (const kind of ['pdf', 'kit']) assert.deepEqual([books.verifyDownloadToken(downloads[kind], { now: days(NOW, 1) }).kind, books.verifyDownloadToken(downloads[kind], { now: days(NOW, 1) }).lang], [kind, 'ko']);
  assert.throws(() => books.readUpdatesForAccount(ALICE, { now: days(NOW, 85) }), error => error.code === 'UPDATES_EXPIRED');
  // 크몽에서 1년 구성을 산 분: 개인 코드로 잇고 52주 동안 읽는다
  const single = books.issueReaderCode({ channel: 'kmong', weeks: 52 }, { now: NOW });
  assert.equal(books.claimReaderCodeForAccount(BOB, { accessCode: single.accessCode, channel: 'kmong' }, NOW).duplicate, false);
  assert.deepEqual(books.library(BOB, { now: days(NOW, 1) }).owned.map(row => [row.bookId, row.channel, row.weeks, row.updatesActive]), [['ai-manual-v1', 'kmong', 52, true]]);
  for (const at of [1, 360]) assert.equal(books.readUpdatesForAccount(BOB, { now: days(NOW, at) }).latestWeek, '2026-12-07');
});

test('[한국어판 판매 종료] HTTP: 회사 서버는 한국어 구성을 내보내지 않고 새 주문을 400으로 돌려보낸다', async t => {
  const mock = pgMock(), { call, app, token } = await companyServer(t, { env: PORTONE_ENV, fetcher: mock.fetcher, current: true });
  const shelf = await call('GET', '/api/store/books'), library = await call('GET', '/api/native/solio/library', { bearer: token(ALICE) });
  for (const catalog of [shelf.data.books, library.data.catalog]) assert.deepEqual(catalog.map(book => [book.bookId, book.plans.length]), [['ai-manual-v1', 0], ['ai-manual-en-v1', 2], ['ai-manual-mn-v1', 2]]);
  for (const bearer of [undefined, token(ALICE)]) for (const productId of OLD_KO) {
    const refused = await call('POST', '/api/store/orders', { json: order({ productId }), bearer });
    assert.deepEqual([refused.status, refused.data.error.code], [400, 'INVALID_INPUT']);
  }
  assert.deepEqual([app.store.count(BOOK_KINDS.orders), mock.calls.length], [0, 0]);
});
