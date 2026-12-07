import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { createHmac, randomBytes, createHash } from 'node:crypto';
import { Store } from './store.mjs';
import { createCompanyApp } from './server.mjs';
import { NATIVE_ENTRY_IDENTITY, PORTAL_ENTRY_IDENTITY } from './entry-destinations.mjs';
import { bookDownloadFile } from './book-store-routes.mjs';
import { BOOK_CATALOG, BOOK_KINDS, PAYMENT_METHODS, createBookStore, resolvePgConfig, publicPg, verifyPortoneWebhook, verifyPolarWebhook, verifyPgPayment, cancelPgPayment, normalizeAccessCode, publicCatalog } from './book-store.mjs';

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
function pgMock({ total, status, tossStatus = 'DONE', channelType, cancelHttp = 200, cancelThrows = false, portoneCancelStatus = 'SUCCEEDED' } = {}) {
  const calls = [];
  const state = { status };
  const fetcher = async (url, init = {}) => {
    calls.push({ url, init });
    const parsed = new URL(url);
    if (parsed.origin === 'https://api.portone.io' && parsed.pathname.startsWith('/payments/')) {
      if (init.headers.Authorization !== 'PortOne ' + PORTONE_ENV.PORTONE_API_SECRET) return new Response('{}', { status: 401 });
      const rest = parsed.pathname.slice('/payments/'.length);
      if (rest.endsWith('/cancel')) {
        if (cancelThrows) throw new TypeError('network');
        if (cancelHttp !== 200) return Response.json({ type: 'CANCEL_REJECTED' }, { status: cancelHttp });
        return Response.json({ cancellation: { status: portoneCancelStatus, totalAmount: total ?? 39000 } });
      }
      // 하위 상점에서도 조회되게 storeId 쿼리가 있어야 한다
      if (parsed.searchParams.get('storeId') !== PORTONE_ENV.PORTONE_STORE_ID) return new Response('{}', { status: 404 });
      const id = decodeURIComponent(rest);
      return Response.json({ id, status: state.status ?? 'PAID', currency: 'KRW', amount: { total: total ?? 39000 }, ...(channelType ? { channel: { type: channelType } } : {}) });
    }
    if (url === 'https://api.tosspayments.com/v1/payments/confirm') {
      if (init.headers.Authorization !== 'Basic ' + Buffer.from(TOSS_ENV.TOSS_SECRET_KEY + ':').toString('base64')) return new Response('{}', { status: 401 });
      const body = JSON.parse(init.body);
      return Response.json({ paymentKey: body.paymentKey, orderId: body.orderId, status: typeof tossStatus === 'function' ? tossStatus(body) : tossStatus, totalAmount: total ?? body.amount });
    }
    if (parsed.origin === 'https://api.tosspayments.com' && parsed.pathname.endsWith('/cancel')) {
      if (init.headers.Authorization !== 'Basic ' + Buffer.from(TOSS_ENV.TOSS_SECRET_KEY + ':').toString('base64')) return new Response('{}', { status: 401 });
      if (cancelThrows) throw new TypeError('network');
      if (cancelHttp !== 200) return Response.json({ code: 'REJECT' }, { status: cancelHttp });
      return Response.json({ status: 'CANCELED' });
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
  assert.throws(() => books.settleOrderPaid(id, { paidAmount: 100, now: NOW }), error => error.code === 'AMOUNT_MISMATCH');
  assert.equal(store.get(BOOK_KINDS.orders, id).status, 'PENDING_PAYMENT');
  assert.equal(store.count(BOOK_KINDS.codes), 0);
  const paid = await books.confirmOrder(id, made.receiptToken, { paymentId: id });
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
  const again = await books.confirmOrder(id, made.receiptToken, {});
  const settledAgain = books.settleOrderPaid(id, { paidAmount: 39000 });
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
  assert.throws(() => books.settleOrderPaid(second.order.orderId, { pgProvider: 'portone-v2', pgPaymentId: id, paidAmount: 39000 }), error => error.code === 'PAYMENT_REUSED');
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
  assert.deepEqual(direct, { pgProvider: 'toss', pgPaymentId: 'pk_2', paidAmount: 59000 });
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
  const fresh = () => { const made = books.createOrder(order({ paymentMethod: 'transfer' }), { accountId: ALICE, now: NOW }); books.settleOrderPaid(made.order.orderId, { paidAmount: 39000, now: NOW, actor: 'admin' }); return made.order.orderId; };
  const ok = fresh();
  const refunded = await books.refundOrder(ok, { now: days(NOW, 3) });
  assert.equal(refunded.canRefund, true);
  assert.equal(refunded.order.status, 'REFUNDED');
  assert.ok(store.get(BOOK_KINDS.entitlements, ok).revokedAt);
  assert.ok(store.get(BOOK_KINDS.codes, store.get(BOOK_KINDS.orders, ok).accessCodeHash).revokedAt);
  assert.equal(books.library(ALICE, { now: NOW }).owned.length, 0);
  assert.throws(() => books.settleOrderPaid(ok, { paidAmount: 39000 }), error => error.code === 'ORDER_REFUNDED');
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
async function companyServer(t, { env = {}, fetcher } = {}) {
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
    messengerIdentityLinks: [], messengerDriveStorage: { active: async () => null, status: async () => ({ provider: 'local' }) }, bookStoreEnv: env, bookStorePgFetcher: fetcher });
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
  const first = books.settleOrderPaid(made.order.orderId, { paidAmount: 39000, now: NOW });
  const again = books.settleOrderPaid(made.order.orderId, { paidAmount: 39000, now: NOW });
  assert.equal(again.duplicate, true);
  assert.equal(again.accessCode, first.accessCode);
  assert.equal(again.entitled, false);
  assert.deepEqual(Object.keys(again).sort(), Object.keys(first).sort());
  books.claimOrderForAccount(BOB, { orderId: made.order.orderId, accessCode: first.accessCode }, NOW);
  assert.equal(books.settleOrderPaid(made.order.orderId, { now: NOW }).entitled, true);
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
  const paid = books.settleOrderPaid(made.order.orderId, { paidAmount: 39000, now: NOW });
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
  await assert.rejects(offline.books.refundOrder(offline.id, { now: NOW }), error => error.status === 503 && error.code === 'PG_CANCEL_FAILED' && error.retryable === true);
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
  // 수동 정산
  const manual = books.createOrder(order({ paymentMethod: 'transfer' }), { now: NOW });
  books.settleOrderPaid(manual.order.orderId, { paidAmount: 39000, now: NOW });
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
  return { ...server, id, pdf: lib.data.owned[0].downloads.pdf, downloadedAt };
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
  const controller = new AbortController();
  const response = await fetch(fixture.base + `/api/store/downloads/pdf?token=${encodeURIComponent(fixture.pdf)}`, { signal: controller.signal });
  assert.equal(response.status, 200);
  const reader = response.body.getReader();
  await reader.read();
  controller.abort();
  await reader.cancel().catch(() => {});
  for (let i = 0; i < 100 && !opened[0]?.destroyed; i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(opened.length, 1);
  assert.equal(opened[0].destroyed, true);
  assert.ok(fixture.downloadedAt());
  // 서버는 계속 응답한다
  assert.equal((await fixture.call('GET', '/api/store/books')).status, 200);
});

/* ---- 다국어 · 다중통화(영어판 USD · 몽골어판 MNT) · Polar.sh 글로벌 MoR ---- */
const POLAR_SECRET = 'polar_whs_fixture_secret_0123456789';
const POLAR_LINKS = { 'ai-manual-en-12w': 'https://buy.polar.sh/polar_cl_en12', 'ai-manual-en-24w': 'https://buy.polar.sh/polar_cl_en24', 'ai-manual-mn-12w': 'https://buy.polar.sh/polar_cl_mn12', 'ai-manual-mn-24w': 'https://buy.polar.sh/polar_cl_mn24' };
// 액세스 토큰은 결제창 여부를 정하지 않는다(새어 나가지 않는지만 본다)
const POLAR_ENV = { POLAR_WEBHOOK_SECRET: POLAR_SECRET, POLAR_ACCESS_TOKEN: 'polar_oat_fixture_TOKEN', POLAR_CHECKOUT_URL_EN_12W: POLAR_LINKS['ai-manual-en-12w'], POLAR_CHECKOUT_URL_EN_24W: POLAR_LINKS['ai-manual-en-24w'],
  POLAR_CHECKOUT_URL_MN_12W: POLAR_LINKS['ai-manual-mn-12w'], POLAR_CHECKOUT_URL_MN_24W: POLAR_LINKS['ai-manual-mn-24w'] };
const ALL_POLAR_PRODUCTS = ['ai-manual-en-12w', 'ai-manual-en-24w', 'ai-manual-mn-12w', 'ai-manual-mn-24w'];
const enOrder = (extra = {}) => order({ productId: 'ai-manual-en-12w', ...extra });
const mnOrder = (extra = {}) => order({ productId: 'ai-manual-mn-12w', ...extra });
// rawKey: Polar 기존 엔드포인트처럼 whsec_ 문자열 전체를 UTF-8 키로 서명한다
function signPolar(body, { secret = POLAR_SECRET, id = 'msg_' + randomBytes(6).toString('hex'), timestamp = Math.floor(Date.parse(NOW) / 1000), rawKey = false } = {}) {
  const key = secret.startsWith('whsec_') && !rawKey ? Buffer.from(secret.slice(6), 'base64') : Buffer.from(secret, 'utf8');
  const signature = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64');
  return { 'webhook-id': id, 'webhook-timestamp': String(timestamp), 'webhook-signature': 'v1,' + signature };
}
const polarEvent = (type, data) => JSON.stringify({ type, timestamp: NOW, data });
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

test('[I18N-5] Polar 설정: 시크릿은 비열거, globalPg만 켜지고 원화 mode · provider · publicPg는 그대로', () => {
  const both = resolvePgConfig({ ...PORTONE_ENV, ...POLAR_ENV }), polarOnly = resolvePgConfig(POLAR_ENV);
  const live = { mode: 'pg_live', provider: 'polar', liveProducts: ALL_POLAR_PRODUCTS };
  assert.deepEqual([both.mode, both.provider, both.globalPg], ['pg_live', 'portone-v2', live]);
  assert.deepEqual([polarOnly.mode, polarOnly.provider, polarOnly.globalPg], ['preorder_ready', 'none', live]);
  assert.deepEqual(publicPg(both), { mode: 'pg_live', provider: 'portone-v2', storeId: 'store-fixture-1', channelKey: 'channel-key-fixture' });
  assert.deepEqual([polarOnly.secrets.polarWebhookSecret, { ...polarOnly.secrets.polarCheckoutUrls }], [POLAR_SECRET, POLAR_LINKS]);
  const shown = JSON.stringify([both, polarOnly, { ...polarOnly }]);
  for (const secret of [POLAR_SECRET, POLAR_ENV.POLAR_ACCESS_TOKEN, ...Object.values(POLAR_LINKS)]) assert.ok(!shown.includes(secret));
  // 웹훅 시크릿만 있거나, 상품별 https 체크아웃 링크가 하나도 없으면 예약 접수다. 액세스 토큰 · 예전 단일 주소로는 켜지지 않는다
  const off = { mode: 'preorder_ready', provider: 'none', liveProducts: [] };
  assert.deepEqual(resolvePgConfig({ POLAR_WEBHOOK_SECRET: POLAR_SECRET }).globalPg, off);
  assert.deepEqual(resolvePgConfig({ POLAR_WEBHOOK_SECRET: POLAR_SECRET, POLAR_ACCESS_TOKEN: 'polar_oat_x' }).globalPg, off);
  assert.deepEqual(resolvePgConfig({ POLAR_WEBHOOK_SECRET: POLAR_SECRET, POLAR_CHECKOUT_BASE_URL: 'https://buy.polar.sh/x' }).globalPg, off);
  assert.deepEqual(resolvePgConfig({ POLAR_ACCESS_TOKEN: 'x', POLAR_CHECKOUT_URL_EN_12W: 'https://buy.polar.sh/x' }).globalPg, off);
  assert.deepEqual(resolvePgConfig({ POLAR_WEBHOOK_SECRET: POLAR_SECRET, POLAR_CHECKOUT_URL_EN_12W: 'http://buy.polar.sh/x', POLAR_CHECKOUT_URL_MN_12W: 'not a url' }).globalPg, off);
  assert.deepEqual(resolvePgConfig({ POLAR_WEBHOOK_SECRET: POLAR_SECRET, POLAR_CHECKOUT_URL_EN_12W: 'https://buy.polar.sh/x' }).globalPg, { mode: 'pg_live', provider: 'polar', liveProducts: ['ai-manual-en-12w'] });
  assert.deepEqual(resolvePgConfig({}).globalPg, off);
});

test('[POLAR-LINKS] 상품별 체크아웃 링크: JSON 맵 + 개별 키(우선), https · Polar 판매 상품만, 망가진 JSON은 무시', () => {
  const json = JSON.stringify({ 'ai-manual-en-12w': 'https://buy.polar.sh/json_en12', 'ai-manual-mn-24w': 'https://buy.polar.sh/json_mn24', 'ai-manual-en-24w': 'http://buy.polar.sh/plain', 'ai-manual-12w': 'https://buy.polar.sh/krw', toString: 'https://buy.polar.sh/proto' });
  const config = resolvePgConfig({ POLAR_WEBHOOK_SECRET: POLAR_SECRET, POLAR_CHECKOUT_URLS: json, POLAR_CHECKOUT_URL_EN_12W: 'https://buy.polar.sh/env_en12' });
  assert.deepEqual({ ...config.secrets.polarCheckoutUrls }, { 'ai-manual-en-12w': 'https://buy.polar.sh/env_en12', 'ai-manual-mn-24w': 'https://buy.polar.sh/json_mn24' });
  assert.deepEqual(config.globalPg.liveProducts, ['ai-manual-en-12w', 'ai-manual-mn-24w']);
  for (const broken of ['{not json', '["https://buy.polar.sh/x"]', '"https://buy.polar.sh/x"', 'null']) assert.equal(resolvePgConfig({ POLAR_WEBHOOK_SECRET: POLAR_SECRET, POLAR_CHECKOUT_URLS: broken }).globalPg.mode, 'preorder_ready', broken);
});

test('[POLAR-ROUTE] 링크가 있는 상품 · 카드/Polar 결제만 Polar 결제창, 링크 없는 상품 · MNT 토스페이/계좌이체는 예약 접수', async t => {
  const store = await tempStore(t), mock = failing();
  const books = createBookStore({ store, env: { ...TOSS_ENV, POLAR_WEBHOOK_SECRET: POLAR_SECRET, POLAR_CHECKOUT_URL_EN_12W: POLAR_LINKS['ai-manual-en-12w'], POLAR_CHECKOUT_URL_MN_12W: POLAR_LINKS['ai-manual-mn-12w'] }, fetcher: mock.fetcher });
  const view = books.catalogView();
  assert.deepEqual(view.globalPg, { mode: 'pg_live', provider: 'polar', liveProducts: ['ai-manual-en-12w', 'ai-manual-mn-12w'] });
  assert.ok(!JSON.stringify(view).includes('buy.polar.sh'));
  const cases = [
    [enOrder({ paymentMethod: 'polar' }), 'PENDING_PAYMENT', 'pg_live', 'polar'],
    [enOrder({ paymentMethod: 'card' }), 'PENDING_PAYMENT', 'pg_live', 'polar'],
    [enOrder({ productId: 'ai-manual-en-24w', paymentMethod: 'polar' }), 'RESERVED', 'preorder_ready', null],
    [mnOrder({ paymentMethod: 'card' }), 'PENDING_PAYMENT', 'pg_live', 'polar'],
    [mnOrder({ paymentMethod: 'polar' }), 'PENDING_PAYMENT', 'pg_live', 'polar'],
    [mnOrder({ paymentMethod: 'tosspay' }), 'RESERVED', 'preorder_ready', null],
    [mnOrder({ paymentMethod: 'transfer' }), 'RESERVED', 'preorder_ready', null],
    [mnOrder({ productId: 'ai-manual-mn-24w', paymentMethod: 'polar' }), 'RESERVED', 'preorder_ready', null],
  ];
  for (const [input, status, mode, pgProvider] of cases) {
    const made = books.createOrder(input, { now: NOW });
    const row = store.get(BOOK_KINDS.orders, made.order.orderId), label = `${input.productId}/${input.paymentMethod}`;
    assert.deepEqual([made.order.status, made.order.mode, row.pgProvider], [status, mode, pgProvider], label);
    if (status === 'RESERVED') { assert.deepEqual([made.order.payment.provider, made.order.payment.mode], ['none', 'preorder_ready'], label); continue; }
    const checkout = new URL(made.order.payment.checkoutUrl);
    assert.equal(checkout.origin + checkout.pathname, POLAR_LINKS[input.productId], label);
    assert.equal(checkout.searchParams.get('custom_field_data.order_id'), made.order.orderId, label);
    assert.equal(checkout.searchParams.get('custom_field_data.orderId'), null, label);
  }
  // 원화 주문은 Polar 링크와 무관하게 국내 PG(토스)다
  assert.equal(books.createOrder(order(), { now: NOW }).order.payment.provider, 'toss');
  assert.equal(mock.calls.length, 0);
});

test('[I18N-6] verifyPolarWebhook: 원문 시크릿 · whsec_ 모두 받고, 위조 · 오래된 서명 · 빈 시크릿은 거부', () => {
  const body = polarEvent('order.paid', { id: 'ord_1' }), now = Date.parse(NOW);
  assert.equal(verifyPolarWebhook(body, signPolar(body), POLAR_SECRET, { now }), true);
  assert.equal(verifyPolarWebhook(Buffer.from(body), signPolar(body), POLAR_SECRET, { now }), true);
  const whsec = 'whsec_' + Buffer.from('polar-standard-secret').toString('base64');
  assert.equal(verifyPolarWebhook(body, signPolar(body, { secret: whsec }), whsec, { now }), true);
  assert.equal(verifyPolarWebhook(body, signPolar(body), whsec, { now }), false);
  assert.equal(verifyPolarWebhook(body + ' ', signPolar(body), POLAR_SECRET, { now }), false);
  assert.equal(verifyPolarWebhook(body, signPolar(body, { timestamp: Math.floor(now / 1000) - 3600 }), POLAR_SECRET, { now }), false);
  assert.equal(verifyPolarWebhook(body, signPolar(body), '', { now }), false);
  // 같은 서명 한 벌에서 버전만 v2로 바꾼다(webhook-id가 달라 실패하는 것이 아님을 보인다)
  const signed = signPolar(body);
  assert.equal(verifyPolarWebhook(body, signed, POLAR_SECRET, { now }), true);
  assert.equal(verifyPolarWebhook(body, { ...signed, 'webhook-signature': 'v2,' + signed['webhook-signature'].slice(3) }, POLAR_SECRET, { now }), false);
  assert.equal(verifyPortoneWebhook(body, signPolar(body), POLAR_SECRET, { now }), true);
});

test('[I18N-6b] verifyPolarWebhook: whsec_ 시크릿은 Base64 디코딩 키 · 원문 UTF-8 키 모두 받고, v1 접두사 · 300초 창은 그대로 엄격', () => {
  const body = polarEvent('order.paid', { id: 'ord_2' }), now = Date.parse(NOW);
  const whsec = 'whsec_' + Buffer.from('polar-standard-secret').toString('base64');
  const legacy = signPolar(body, { secret: whsec, rawKey: true }), standard = signPolar(body, { secret: whsec });
  assert.notEqual(legacy['webhook-signature'], standard['webhook-signature']);
  assert.equal(verifyPolarWebhook(body, legacy, whsec, { now }), true);
  assert.equal(verifyPolarWebhook(body, standard, whsec, { now }), true);
  // 여러 서명 중 하나만 맞아도 된다
  assert.equal(verifyPolarWebhook(body, { ...legacy, 'webhook-signature': 'v1,AAAA ' + legacy['webhook-signature'] }, whsec, { now }), true);
  // 원문 키 서명이라도 v1 접두사가 아니면 거부
  assert.equal(verifyPolarWebhook(body, { ...legacy, 'webhook-signature': 'v2,' + legacy['webhook-signature'].slice(3) }, whsec, { now }), false);
  assert.equal(verifyPolarWebhook(body, { ...legacy, 'webhook-signature': legacy['webhook-signature'].slice(3) }, whsec, { now }), false);
  // 300초 창: 299초 전은 통과, 301초 전 · 301초 뒤는 거부
  const at = offset => signPolar(body, { secret: whsec, rawKey: true, timestamp: Math.floor(now / 1000) + offset });
  assert.equal(verifyPolarWebhook(body, at(-299), whsec, { now }), true);
  assert.equal(verifyPolarWebhook(body, at(-301), whsec, { now }), false);
  assert.equal(verifyPolarWebhook(body, at(301), whsec, { now }), false);
  // 변조 본문 · 다른 시크릿은 어느 키로도 맞지 않는다
  assert.equal(verifyPolarWebhook(body + ' ', legacy, whsec, { now }), false);
  assert.equal(verifyPolarWebhook(body, legacy, 'whsec_' + Buffer.from('other').toString('base64'), { now }), false);
  // 포트원 검증은 Standard Webhooks 그대로(원문 whsec_ 키 서명은 받지 않는다)
  assert.equal(verifyPortoneWebhook(body, legacy, whsec, { now }), false);
  assert.equal(verifyPortoneWebhook(body, standard, whsec, { now }), true);
});

test('[POLAR-1] USD 주문: Polar 결제창 → order.paid(cents) 통화 · 금액 확인 뒤 정산, 멱등, 미지 이벤트 무시', async t => {
  const store = await tempStore(t), mock = failing();
  const books = createBookStore({ store, env: { ...PORTONE_ENV, ...POLAR_ENV }, fetcher: mock.fetcher });
  const made = books.createOrder(enOrder({ paymentMethod: 'polar' }), { accountId: ALICE, now: NOW }), id = made.order.orderId;
  assert.deepEqual([made.order.status, made.order.payment.provider, made.order.payment.currency, made.order.payment.amount], ['PENDING_PAYMENT', 'polar', 'USD', 29]);
  const checkout = new URL(made.order.payment.checkoutUrl);
  assert.equal(checkout.origin + checkout.pathname, POLAR_LINKS['ai-manual-en-12w']);
  assert.equal(checkout.searchParams.get('custom_field_data.order_id'), id);
  assert.ok(!JSON.stringify(made).includes(POLAR_ENV.POLAR_ACCESS_TOKEN) && !JSON.stringify(made).includes(POLAR_SECRET));
  // 결제 확인 버튼으로는 확정하지 않는다. 서명된 웹훅만 믿는다
  await assert.rejects(books.confirmOrder(id, made.receiptToken, {}), error => error.code === 'AWAITING_PG_WEBHOOK' && error.retryable === true);
  const send = (type, data, headers) => { const body = polarEvent(type, data); return books.handlePolarWebhook(body, headers ?? signPolar(body), { now: NOW }); };
  const paidData = extra => ({ id: 'polar_ord_1', status: 'paid', currency: 'usd', amount: 2900, metadata: { orderId: id }, ...extra });
  await assert.rejects(send('order.paid', paidData(), { ...signPolar('{}') }), error => error.status === 401 && error.code === 'INVALID_SIGNATURE');
  await assert.rejects(send('order.paid', paidData({ amount: 29 })), error => error.code === 'AMOUNT_MISMATCH');
  await assert.rejects(send('order.paid', paidData({ amount: '2900' })), error => error.code === 'AMOUNT_MISMATCH');
  await assert.rejects(send('order.paid', paidData({ currency: 'krw', amount: 29 })), error => error.code === 'CURRENCY_MISMATCH');
  await assert.rejects(send('order.paid', paidData({ currency: 'eur' })), error => error.code === 'CURRENCY_MISMATCH');
  await assert.rejects(send('order.paid', paidData({ status: 'pending' })), error => error.code === 'PAYMENT_NOT_CONFIRMED');
  assert.equal(store.get(BOOK_KINDS.orders, id).status, 'PENDING_PAYMENT');
  assert.deepEqual(await send('checkout.updated', { id: 'x' }), { ok: true, ignored: true });
  assert.deepEqual(await send('order.paid', paidData({ metadata: { orderId: 'SYNK-202612-ZZZZZZ' } })), { ok: true, ignored: true });
  const settled = await send('order.paid', paidData());
  assert.deepEqual([settled.ok, settled.orderId, settled.status, settled.duplicate], [true, id, 'PAID', false]);
  const row = store.get(BOOK_KINDS.orders, id);
  assert.deepEqual([row.pgProvider, row.pgPaymentId, row.paidAmount, row.paidBy], ['polar', 'polar_ord_1', 29, 'pg:polar-webhook']);
  assert.equal((await send('order.paid', paidData())).duplicate, true);
  assert.equal(store.count(BOOK_KINDS.codes), 1);
  const owned = books.library(ALICE, { now: NOW }).owned;
  assert.deepEqual(owned.map(item => [item.bookId, item.lang, item.currency, item.title]), [['ai-manual-en-v1', 'en', 'USD', 'Practical AI & Vibe Coding Manual']]);
  assert.equal(books.verifyDownloadToken(owned[0].downloads.pdf, { now: NOW }).lang, 'en');
  // 같은 Polar 주문 번호로 다른 주문을 정산하지 못한다
  const other = books.createOrder(enOrder({ paymentMethod: 'polar' }), { now: NOW });
  await assert.rejects(send('order.paid', paidData({ metadata: { orderId: other.order.orderId } })), error => error.code === 'PAYMENT_REUSED');
  assert.equal(mock.calls.length, 0);
});

test('[POLAR-2] MNT 주문: custom_field_data로 찾고 USD 환산가(cents) 또는 MNT×100을 맞추며, 원화 주문은 Polar로 확정되지 않는다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: { ...TOSS_ENV, ...POLAR_ENV }, fetcher: failing().fetcher });
  const send = (type, data) => { const body = polarEvent(type, data); return books.handlePolarWebhook(body, signPolar(body), { now: NOW }); };
  const mn12 = books.createOrder(mnOrder(), { now: NOW }).order, mn24 = books.createOrder(mnOrder({ productId: 'ai-manual-mn-24w' }), { now: NOW }).order;
  assert.deepEqual([mn12.status, mn12.payment.provider, mn12.payment.currency, mn12.payment.amount], ['PENDING_PAYMENT', 'polar', 'MNT', 49000]);
  await assert.rejects(send('order.paid', { id: 'p_mn_1', currency: 'usd', amount: 2500, custom_field_data: { orderId: mn12.orderId } }), error => error.code === 'AMOUNT_MISMATCH');
  assert.equal((await send('order.paid', { id: 'p_mn_1', currency: 'usd', amount: 1500, custom_field_data: { orderId: mn12.orderId } })).status, 'PAID');
  assert.equal((await send('order.paid', { id: 'p_mn_2', currency: 'MNT', amount: 7900000, metadata: { orderId: mn24.orderId } })).status, 'PAID');
  assert.equal(store.get(BOOK_KINDS.orders, mn12.orderId).paidAmount, 49000);
  // 원화 주문은 토스 결제창이고, Polar 웹훅이 와도 정산하지 않는다
  const ko = books.createOrder(order(), { now: NOW }).order;
  assert.equal(ko.payment.provider, 'toss');
  assert.deepEqual(await send('order.paid', { id: 'p_ko', currency: 'krw', amount: 39000, metadata: { orderId: ko.orderId } }), { ok: true, ignored: true });
  assert.equal(store.get(BOOK_KINDS.orders, ko.orderId).status, 'PENDING_PAYMENT');
  // 통화별 합계는 실제 정산 통화 · 금액 기준이다(MNT 12주는 Polar에서 USD 15로, 24주는 MNT 79,000으로 결제)
  const totals = books.adminList({ now: NOW }).totals;
  assert.deepEqual([totals.paidAmount, totals.paidAmountByCurrency], [0, { USD: 15, MNT: 79000 }]);
  const rows = [store.get(BOOK_KINDS.orders, mn12.orderId), store.get(BOOK_KINDS.orders, mn24.orderId)];
  assert.deepEqual(rows.map(row => [row.currency, row.paidAmount, row.settledCurrency, row.settledAmount]), [['MNT', 49000, 'USD', 15], ['MNT', 79000, 'MNT', 79000]]);
  const adminRow = books.adminList({ now: NOW }).orders.find(row => row.orderId === mn12.orderId);
  assert.deepEqual([adminRow.settledCurrency, adminRow.settledAmount], ['USD', 15]);
});

test('[POLAR-KEYS] 웹훅 주문번호: metadata.order_id · metadata.orderId · custom_field_data.order_id · custom_field_data.orderId 모두 찾는다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: POLAR_ENV, fetcher: failing().fetcher });
  const send = data => { const body = polarEvent('order.paid', data); return books.handlePolarWebhook(body, signPolar(body), { now: NOW }); };
  const keys = [id => ({ metadata: { order_id: id } }), id => ({ metadata: { orderId: id } }), id => ({ custom_field_data: { order_id: id } }), id => ({ custom_field_data: { orderId: id } })];
  for (const [index, where] of keys.entries()) {
    const id = books.createOrder(enOrder({ paymentMethod: 'polar' }), { now: NOW }).order.orderId;
    const result = await send({ id: 'p_key_' + index, status: 'paid', currency: 'usd', amount: 2900, ...where(id) });
    assert.deepEqual([result.orderId, result.status], [id, 'PAID'], String(index));
  }
  // 빈 metadata.order_id는 다음 후보로 넘어간다
  const id = books.createOrder(enOrder({ paymentMethod: 'polar' }), { now: NOW }).order.orderId;
  assert.equal((await send({ id: 'p_key_x', currency: 'usd', amount: 2900, metadata: { order_id: '' }, custom_field_data: { order_id: id } })).status, 'PAID');
});

test('[POLAR-TAX] 세금 포함 결제: total_amount를 먼저 본다($29 → total 2900 · net 2417 통과, total이 틀리면 거부)', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: POLAR_ENV, fetcher: failing().fetcher });
  const send = data => { const body = polarEvent('order.paid', data); return books.handlePolarWebhook(body, signPolar(body), { now: NOW }); };
  const a = books.createOrder(enOrder({ paymentMethod: 'polar' }), { now: NOW }).order.orderId;
  const ok = await send({ id: 'p_tax_1', status: 'paid', currency: 'usd', total_amount: 2900, amount: 2417, net_amount: 2417, metadata: { order_id: a } });
  assert.equal(ok.status, 'PAID');
  assert.deepEqual([store.get(BOOK_KINDS.orders, a).settledCurrency, store.get(BOOK_KINDS.orders, a).settledAmount], ['USD', 29]);
  const b = books.createOrder(enOrder({ paymentMethod: 'polar' }), { now: NOW }).order.orderId;
  await assert.rejects(send({ id: 'p_tax_2', status: 'paid', currency: 'usd', total_amount: 2417, amount: 2900, metadata: { order_id: b } }), error => error.code === 'AMOUNT_MISMATCH');
  // total_amount가 없으면 amount → net_amount 순서
  assert.equal((await send({ id: 'p_tax_3', currency: 'usd', net_amount: 2900, metadata: { order_id: b } })).status, 'PAID');
});

test('[POLAR-DUP] 같은 SYNK 주문에 다른 Polar 결제가 또 오면 이중 청구로 기록(중복 없이), 같은 결제 재전송은 duplicate', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: POLAR_ENV, fetcher: failing().fetcher });
  const send = data => { const body = polarEvent('order.paid', data); return books.handlePolarWebhook(body, signPolar(body), { now: NOW }); };
  const id = books.createOrder(enOrder({ paymentMethod: 'polar' }), { now: NOW }).order.orderId;
  const pay = polarId => send({ id: polarId, status: 'paid', currency: 'usd', amount: 2900, metadata: { order_id: id } });
  assert.equal((await pay('p_first')).duplicate, false);
  assert.deepEqual(await pay('p_first'), { ok: true, received: true, orderId: id, status: 'PAID', duplicate: true });
  const expected = { ok: true, received: true, orderId: id, status: 'PAID', duplicate: false, duplicatePaymentDetected: true, duplicatePolarPaymentId: 'p_second' };
  assert.deepEqual(await pay('p_second'), expected);
  assert.deepEqual(await pay('p_second'), expected);
  await pay('p_third');
  const row = store.get(BOOK_KINDS.orders, id);
  assert.deepEqual([row.status, row.pgPaymentId, row.duplicatePolarPaymentIds], ['PAID', 'p_first', ['p_second', 'p_third']]);
  assert.equal(store.count(BOOK_KINDS.codes), 1);
  assert.deepEqual(books.adminList({ now: NOW }).orders.find(item => item.orderId === id).duplicatePolarPaymentIds, ['p_second', 'p_third']);
});

test('[POLAR-ORDER] 역순 웹훅: 환불이 결제보다 먼저 오면 바로 REFUNDED, 늦게 온 결제는 PAID로 되돌리지 않는다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: POLAR_ENV, fetcher: failing().fetcher });
  const send = (type, data) => { const body = polarEvent(type, data); return books.handlePolarWebhook(body, signPolar(body), { now: NOW }); };
  const id = books.createOrder(enOrder({ paymentMethod: 'polar' }), { accountId: ALICE, now: NOW }).order.orderId;
  // 부분 환불은 결제 대기 주문에서도 무시
  assert.deepEqual(await send('order.refunded', { id: 'p_late', status: 'partially_refunded', metadata: { order_id: id } }), { ok: true, ignored: true });
  assert.equal(store.get(BOOK_KINDS.orders, id).status, 'PENDING_PAYMENT');
  assert.deepEqual(await send('order.refunded', { id: 'p_late', status: 'refunded', metadata: { order_id: id } }), { ok: true, received: true, orderId: id, status: 'REFUNDED', duplicate: false });
  const row = store.get(BOOK_KINDS.orders, id);
  assert.deepEqual([row.status, row.refundedAt, row.pgPaymentId, row.pgCancelRequired, row.pgCancelledAt, row.refundReason], ['REFUNDED', NOW, 'p_late', false, NOW, 'Polar 전액 환불 웹훅(결제 웹훅 선행 도착)']);
  assert.deepEqual(await send('order.paid', { id: 'p_late', status: 'paid', currency: 'usd', amount: 2900, metadata: { order_id: id } }),
    { ok: true, received: true, orderId: id, status: 'REFUNDED', ignored: true, alreadyRefunded: true });
  const after = store.get(BOOK_KINDS.orders, id);
  assert.deepEqual([after.status, after.paidAt, after.accessCodeHash], ['REFUNDED', undefined, undefined]);
  assert.equal(store.count(BOOK_KINDS.codes), 0);
  assert.equal(books.library(ALICE, { now: NOW }).owned.length, 0);
  assert.equal((await send('order.refunded', { id: 'p_late', status: 'refunded', metadata: { order_id: id } })).duplicate, true);
});

test('[POLAR-ADMIN-REFUND] 관리자 환불: Polar 주문은 skipPgCancel 없으면 503(권한 유지), 마감 뒤 온 환불 웹훅이 대사 이력을 채운다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: POLAR_ENV, fetcher: failing().fetcher });
  const send = (type, data) => { const body = polarEvent(type, data); return books.handlePolarWebhook(body, signPolar(body), { now: NOW }); };
  const id = books.createOrder(enOrder({ paymentMethod: 'polar' }), { accountId: ALICE, now: NOW }).order.orderId;
  await send('order.paid', { id: 'p_admin', status: 'paid', currency: 'usd', amount: 2900, metadata: { order_id: id } });
  await assert.rejects(books.refundOrder(id, { now: NOW }), error => error.status === 503 && error.code === 'PG_CANCEL_FAILED' && /Polar 대시보드/.test(error.message));
  await assert.rejects(books.refundOrder(id, { force: true, now: NOW }), error => error.code === 'PG_CANCEL_FAILED');
  assert.equal(store.get(BOOK_KINDS.orders, id).status, 'PAID');
  assert.equal(books.library(ALICE, { now: NOW }).owned.length, 1);
  const closed = await books.refundOrder(id, { skipPgCancel: true, reason: 'Polar 대시보드 환불 완료', now: NOW });
  assert.deepEqual([closed.order.status, closed.pgCancelRequired, closed.pgCancelled], ['REFUNDED', false, false]);
  const before = store.get(BOOK_KINDS.orders, id);
  assert.deepEqual([before.pgCancelSkipped, before.pgCancelledAt], [true, undefined]);
  const later = days(NOW, 1);
  const body = polarEvent('order.refunded', { id: 'p_admin', status: 'refunded', metadata: { order_id: id } });
  assert.equal((await books.handlePolarWebhook(body, signPolar(body, { timestamp: Math.floor(Date.parse(later) / 1000) }), { now: later })).duplicate, true);
  const after = store.get(BOOK_KINDS.orders, id);
  assert.deepEqual([after.status, after.pgCancelledAt, after.pgPaymentId], ['REFUNDED', later, 'p_admin']);
  // 다시 와도 첫 기록 시각을 덮지 않는다
  await send('order.refunded', { id: 'p_admin', status: 'refunded', metadata: { order_id: id } });
  assert.equal(store.get(BOOK_KINDS.orders, id).pgCancelledAt, later);
  assert.equal(books.adminList({ now: NOW }).orders.find(row => row.orderId === id).pgCancelledAt, later);
});

test('[POLAR-REFUND-FLAG] pgCancelRequired 대상: 포트원 · 토스 · Polar는 결제사 취소 필요, manual은 아니다', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {}, fetcher: failing().fetcher });
  const id = books.createOrder(order(), { now: NOW }).order.orderId;
  books.settleOrderPaid(id, { paidAmount: 39000, now: NOW });
  const manual = await books.refundOrder(id, { now: NOW });
  assert.equal(manual.pgCancelRequired, false);
  const row = store.get(BOOK_KINDS.orders, id);
  assert.deepEqual([row.settledCurrency, row.settledAmount], ['KRW', 39000]);
});

test('[SETTLE] settleOrderPaid: settledCurrency · settledAmount 기본값은 주문 통화 · 결제 금액, 형식이 틀리면 400', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: {}, fetcher: failing().fetcher });
  const a = books.createOrder(mnOrder(), { now: NOW }).order.orderId;
  books.settleOrderPaid(a, { paidAmount: 49000, now: NOW });
  assert.deepEqual([store.get(BOOK_KINDS.orders, a).settledCurrency, store.get(BOOK_KINDS.orders, a).settledAmount], ['MNT', 49000]);
  const b = books.createOrder(mnOrder(), { now: NOW }).order.orderId;
  for (const bad of [{ settledCurrency: 'usd' }, { settledCurrency: 'US' }, { settledAmount: -1 }, { settledAmount: '15' }, { settledAmount: Infinity }]) {
    assert.throws(() => books.settleOrderPaid(b, { paidAmount: 49000, ...bad, now: NOW }), error => error.code === 'INVALID_INPUT', JSON.stringify(bad));
  }
  assert.equal(store.get(BOOK_KINDS.orders, b).status, 'RESERVED');
  books.settleOrderPaid(b, { paidAmount: 49000, settledCurrency: 'USD', settledAmount: 15, now: NOW });
  const totals = books.adminList({ now: NOW }).totals;
  assert.deepEqual(totals.paidAmountByCurrency, { MNT: 49000, USD: 15 });
  // 정산 통화 칸이 없는 예전 줄은 주문 통화 · paidAmount로 센다
  const { settledCurrency, settledAmount, ...legacy } = store.get(BOOK_KINDS.orders, a);
  store.put(BOOK_KINDS.orders, a, legacy);
  assert.deepEqual(books.adminList({ now: NOW }).totals.paidAmountByCurrency, { MNT: 49000, USD: 15 });
});

test('[POLAR-3] order.refunded: 전액 환불은 코드 · 서재 권한 회수(멱등), 부분 환불 · 다른 결제 번호는 무시, 웹훅 키 없으면 503', async t => {
  const store = await tempStore(t), books = createBookStore({ store, env: POLAR_ENV, fetcher: failing().fetcher });
  const send = (type, data) => { const body = polarEvent(type, data); return books.handlePolarWebhook(body, signPolar(body), { now: NOW }); };
  const made = books.createOrder(enOrder({ productId: 'ai-manual-en-24w' }), { accountId: ALICE, now: NOW }), id = made.order.orderId;
  await send('order.paid', { id: 'polar_ord_r', status: 'paid', currency: 'usd', amount: 4900, metadata: { orderId: id } });
  const row = store.get(BOOK_KINDS.orders, id);
  assert.deepEqual(await send('order.refunded', { id: 'polar_other', status: 'refunded', metadata: { orderId: id } }), { ok: true, ignored: true });
  assert.deepEqual(await send('order.refunded', { id: 'polar_ord_r', status: 'partially_refunded', metadata: { orderId: id } }), { ok: true, ignored: true });
  assert.equal(store.get(BOOK_KINDS.orders, id).status, 'PAID');
  // 내려받은 뒤라도 결제사가 환불했으면 권한을 거둔다(force)
  books.recordUsage(id, 'download', NOW);
  const refunded = await send('order.refunded', { id: 'polar_ord_r', status: 'refunded', metadata: { orderId: id } });
  assert.deepEqual([refunded.ok, refunded.status, refunded.duplicate], [true, 'REFUNDED', false]);
  const after = store.get(BOOK_KINDS.orders, id);
  assert.deepEqual([after.status, after.refundForced, after.pgCancelSkipped, after.pgCancelRequired, after.accessCodeSecret], ['REFUNDED', true, true, false, null]);
  assert.ok(store.get(BOOK_KINDS.codes, row.accessCodeHash).revokedAt);
  assert.ok(store.get(BOOK_KINDS.entitlements, id).revokedAt);
  assert.equal(books.library(ALICE, { now: NOW }).owned.length, 0);
  assert.equal((await send('order.refunded', { id: 'polar_ord_r', status: 'refunded', metadata: { orderId: id } })).duplicate, true);
  const disabled = createBookStore({ store, env: PORTONE_ENV });
  const body = polarEvent('order.paid', {});
  await assert.rejects(disabled.handlePolarWebhook(body, signPolar(body), { now: NOW }), error => error.status === 503 && error.code === 'WEBHOOK_DISABLED');
});

/* HTTP: 언어별 내려받기 파일 · Polar 웹훅 길 */
function withEnv(t, values) {
  const previous = {};
  for (const [key, value] of Object.entries(values)) { previous[key] = process.env[key]; if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  t.after(() => { for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
}

test('[HTTP-I18N] Polar 웹훅 길로 USD 정산 → 서재 · 주문 요약에 lang, 영어판 · 몽골어판은 자기 파일만 내려준다', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'synk-book-file-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const files = {};
  for (const name of ['ko.pdf', 'ko.zip', 'en.pdf', 'en.zip', 'mn.pdf', 'mn.zip']) { files[name] = join(directory, name); await writeFile(files[name], 'fixture-' + name); }
  // 영어판 파일 길은 아직 비워 둔다. 한국어 파일로 대신 나가면 안 된다
  withEnv(t, { SYNK_BOOK_PDF_PATH: files['ko.pdf'], SYNK_BOOK_KIT_PATH: files['ko.zip'], SYNK_BOOK_PDF_PATH_EN: undefined, SYNK_BOOK_KIT_PATH_EN: undefined, SYNK_BOOK_PDF_PATH_MN: files['mn.pdf'], SYNK_BOOK_KIT_PATH_MN: files['mn.zip'] });
  const server = await companyServer(t, { env: { ...PORTONE_ENV, ...POLAR_ENV }, fetcher: pgMock().fetcher });
  const { call, token } = server;
  const books = await call('GET', '/api/store/books');
  assert.deepEqual(books.data.books.map(book => [book.bookId, book.lang, book.currency]), [['ai-manual-v1', 'ko', 'KRW'], ['ai-manual-en-v1', 'en', 'USD'], ['ai-manual-mn-v1', 'mn', 'MNT']]);
  assert.deepEqual([books.data.mode, books.data.pg.provider, books.data.globalPg], ['pg_live', 'portone-v2', { mode: 'pg_live', provider: 'polar', liveProducts: ALL_POLAR_PRODUCTS }]);
  for (const secret of [POLAR_SECRET, POLAR_ENV.POLAR_ACCESS_TOKEN, ...Object.values(POLAR_LINKS)]) assert.ok(!books.text.includes(secret));
  const en = await call('POST', '/api/store/orders', { json: enOrder({ source: 'solio-app', paymentMethod: 'polar' }), bearer: token(ALICE) });
  const mn = await call('POST', '/api/store/orders', { json: mnOrder({ source: 'solio-app' }), bearer: token(ALICE) });
  assert.deepEqual([en.status, en.data.order.lang, en.data.order.currency, en.data.order.payment.provider], [201, 'en', 'USD', 'polar']);
  const pending = await call('GET', '/api/native/solio/library', { bearer: token(ALICE) });
  assert.deepEqual(pending.data.pendingOrders.map(item => item.lang).sort(), ['en', 'mn']);
  assert.equal((await call('GET', '/api/store/webhooks/polar')).status, 405);
  const pay = async (orderId, data) => {
    const raw = polarEvent('order.paid', { status: 'paid', metadata: { orderId }, ...data });
    return call('POST', '/api/store/webhooks/polar', { raw, headers: signPolar(raw, { timestamp: Math.floor(Date.now() / 1000) }) });
  };
  const forged = polarEvent('order.paid', { id: 'p_forged', currency: 'usd', amount: 2900, metadata: { orderId: en.data.order.orderId } });
  // 현재 시각으로 서명해 시간 만료가 아닌 본문 불일치로 401임을 보인다(같은 헤더로 원문은 통과할 수 있어야 한다)
  const nowSec = () => Math.floor(Date.now() / 1000);
  const otherBody = polarEvent('checkout.updated', { id: 'x' }), otherHeaders = signPolar(otherBody, { timestamp: nowSec() });
  assert.equal(verifyPolarWebhook(otherBody, otherHeaders, POLAR_SECRET), true);
  const tampered = await call('POST', '/api/store/webhooks/polar', { raw: forged, headers: otherHeaders });
  assert.deepEqual([tampered.status, tampered.data.error.code], [401, 'INVALID_SIGNATURE']);
  const signedEn = signPolar(forged, { timestamp: nowSec() });
  const tamperedEn = await call('POST', '/api/store/webhooks/polar', { raw: forged.replace('2900', '2901'), headers: signedEn });
  assert.deepEqual([tamperedEn.status, tamperedEn.data.error.code], [401, 'INVALID_SIGNATURE']);
  assert.equal(server.app.store.get(BOOK_KINDS.orders, en.data.order.orderId).status, 'PENDING_PAYMENT');
  assert.equal((await call('POST', '/api/store/webhooks/polar?x=1', { raw: forged, headers: signPolar(forged, { timestamp: Math.floor(Date.now() / 1000) }) })).status, 400);
  const paidEn = await pay(en.data.order.orderId, { id: 'p_en', currency: 'usd', amount: 2900 });
  assert.deepEqual([paidEn.status, paidEn.data.ok, paidEn.data.status], [200, true, 'PAID']);
  assert.equal((await pay(mn.data.order.orderId, { id: 'p_mn', currency: 'usd', amount: 1500 })).data.status, 'PAID');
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

test('[HTTP-POLAR] 역순 웹훅 · MNT 토스페이 예약 · Polar 관리자 환불 잠금 · 정산 통화 집계를 HTTP 길로 확인', async t => {
  const server = await companyServer(t, { env: { ...TOSS_ENV, ...POLAR_ENV }, fetcher: failing().fetcher });
  const { call, origin } = server, admin = server.staff('admin');
  const adminHeaders = { Cookie: admin.cookie, Origin: origin, 'X-CSRF-Token': admin.csrf };
  const hook = (type, data) => { const raw = polarEvent(type, data); return call('POST', '/api/store/webhooks/polar', { raw, headers: signPolar(raw, { timestamp: Math.floor(Date.now() / 1000) }) }); };
  // MNT 토스페이는 Polar가 켜져 있어도 예약 접수
  const tosspay = await call('POST', '/api/store/orders', { json: mnOrder({ paymentMethod: 'tosspay' }) });
  assert.deepEqual([tosspay.status, tosspay.data.order.status, tosspay.data.order.payment.provider], [201, 'RESERVED', 'none']);
  // 환불 웹훅이 먼저 → REFUNDED, 늦은 결제 웹훅은 되돌리지 않는다
  const early = await call('POST', '/api/store/orders', { json: enOrder({ paymentMethod: 'polar' }) }), earlyId = early.data.order.orderId;
  assert.equal(new URL(early.data.order.payment.checkoutUrl).searchParams.get('custom_field_data.order_id'), earlyId);
  assert.deepEqual((await hook('order.refunded', { id: 'p_h_early', status: 'refunded', metadata: { order_id: earlyId } })).data, { ok: true, received: true, orderId: earlyId, status: 'REFUNDED', duplicate: false });
  const late = await hook('order.paid', { id: 'p_h_early', status: 'paid', currency: 'usd', total_amount: 2900, net_amount: 2417, metadata: { order_id: earlyId } });
  assert.deepEqual([late.status, late.data.status, late.data.alreadyRefunded], [200, 'REFUNDED', true]);
  // MNT 주문을 USD로 결제 → 집계는 USD 15
  const mn = await call('POST', '/api/store/orders', { json: mnOrder({ paymentMethod: 'card' }) }), mnId = mn.data.order.orderId;
  assert.equal((await hook('order.paid', { id: 'p_h_mn', status: 'paid', currency: 'usd', total_amount: 1500, custom_field_data: { order_id: mnId } })).data.status, 'PAID');
  // 같은 주문에 다른 Polar 결제 → 이중 청구 기록
  const dup = await hook('order.paid', { id: 'p_h_mn_2', status: 'paid', currency: 'usd', total_amount: 1500, custom_field_data: { order_id: mnId } });
  assert.deepEqual([dup.data.duplicatePaymentDetected, dup.data.duplicatePolarPaymentId], [true, 'p_h_mn_2']);
  const list = await call('GET', '/api/admin/book-orders', { headers: { Cookie: admin.cookie } });
  assert.deepEqual(list.data.totals.paidAmountByCurrency, { USD: 15 });
  assert.deepEqual(list.data.orders.find(row => row.orderId === mnId).duplicatePolarPaymentIds, ['p_h_mn_2']);
  // Polar 주문 관리자 환불: skipPgCancel 없으면 503, 권한 유지
  const locked = await call('POST', `/api/admin/book-orders/${mnId}/refund`, { json: { force: true }, headers: adminHeaders });
  assert.deepEqual([locked.status, locked.data.error.code], [503, 'PG_CANCEL_FAILED']);
  assert.equal(server.app.store.get(BOOK_KINDS.orders, mnId).status, 'PAID');
  const closed = await call('POST', `/api/admin/book-orders/${mnId}/refund`, { json: { skipPgCancel: true, reason: 'Polar 대시보드 환불' }, headers: adminHeaders });
  assert.deepEqual([closed.status, closed.data.order.status], [200, 'REFUNDED']);
  assert.equal(server.app.store.get(BOOK_KINDS.orders, mnId).pgCancelledAt, undefined);
  assert.equal((await hook('order.refunded', { id: 'p_h_mn', status: 'refunded', custom_field_data: { order_id: mnId } })).data.duplicate, true);
  assert.ok(server.app.store.get(BOOK_KINDS.orders, mnId).pgCancelledAt);
});

test('[A6] bookDownloadFile: 상속 키(toString · __proto__ · constructor)는 null, 정상 키만 파일을 돌려준다', () => {
  assert.deepEqual(bookDownloadFile('en', 'pdf'), { envName: 'SYNK_BOOK_PDF_PATH_EN', fileName: 'SYNK_Practical_AI_Vibe_Coding_Manual_v1.3_EN.pdf' });
  assert.deepEqual(bookDownloadFile('ko', 'kit'), { envName: 'SYNK_BOOK_KIT_PATH', fileName: 'SYNK_AI_Workspace_Kit_v1.3.zip' });
  for (const [lang, kind] of [['ko', 'toString'], ['en', '__proto__'], ['mn', 'constructor'], ['ko', 'hasOwnProperty'], ['toString', 'pdf'], ['__proto__', 'pdf'], ['constructor', 'kit'], ['fr', 'pdf'], ['ko', 'epub'], [undefined, 'pdf'], ['ko', undefined]]) {
    assert.equal(bookDownloadFile(lang, kind), null, `${lang}/${kind}`);
  }
});
