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
import { BOOK_CATALOG, BOOK_KINDS, createBookStore, resolvePgConfig, publicPg, verifyPortoneWebhook, verifyPgPayment, cancelPgPayment, normalizeAccessCode } from './book-store.mjs';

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
