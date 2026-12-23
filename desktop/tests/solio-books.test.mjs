// 솔리오 「SYNK 서재」(renderer/solio-books.mjs · solio-books-view.mjs · src/solio-books.cjs). 자료는 모두 지어낸 것이다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from './fixtures/orb-face-source.mjs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { createSolioBooks as createModel, booksScene, booksRanked, booksCheckoutUrl, booksPlans, booksNotice, booksAccessCode, booksOrderId, booksDownloadUrl, won,
  BOOKS_COMMON, BOOKS_LEAD_BUY, BOOKS_LEAD_OWNED, BOOKS_CONSENT, BOOKS_TITLE, BOOKS_ENTRY, BOOKS_CLAIM_LINK, BOOKS_METHODS, BOOKS_PLANS } from '../renderer/solio-books.mjs';
import { mountSolioBooks } from '../renderer/solio-books-view.mjs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createOfficeTaskRoom } from '../renderer/office-task-room.mjs';
import { createOfficeRoom } from '../renderer/office-room.mjs';
import { officeState } from '../renderer/office-model.mjs';
import { booksReaderCode, booksWeekTitle, booksPerkLabel, booksEditions, BOOKS_LIGHTS_EN, BOOKS_CLAIM_TABS, BOOKS_READER_CHANNELS, BOOKS_READER_LEAD, BOOKS_CLAIM_MORE } from '../renderer/solio-books.mjs';

const require = createRequire(import.meta.url);
const books = require('../src/solio-books.cjs');
const { createSolioBooks: createService, orderInput, claimInput, safeLink, checkoutLink } = books;
const ALICE = '11111111-1111-4111-8111-111111111111', BOB = '22222222-2222-4222-8222-222222222222';
const R = n => 'aaaaaaaa-aaaa-4aaa-8aaa-' + String(n).padStart(12, '0');
const source = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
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
  assert.deepEqual(sc.methods.map(x => x.label), ['신용카드, 체크카드', '토스페이', '카카오페이', '네이버페이', '계좌이체']);
  assert.deepEqual(sc.sum.map(r => [r.k, r.v]), [['공급가액', '35,455원'], ['부가세', '3,545원'], ['합계', '39,000원']]);
  assert.deepEqual(sc.consent.lines, ['PDF를 내려받거나 전용 웹북 비밀번호로 로그인하면 환불이 제한됩니다.', '결제와 발송을 위한 개인정보 수집에 동의합니다.']);
  assert.equal(sc.main.label, '39,000원 주문 예약하기');
  assert.equal(sc.claimLink.label, '이미 책을 구매하셨나요? 독자 코드 또는 주문번호로 서재 연결');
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

test('보유 서재: 배지와 보조 타일(웹북 · PDF · 비밀번호). 웹북 · 내려받기는 정해진 주소로만, 비밀번호는 클립보드로', async () => {
  const { m, sent } = model({ snap: { ok: true, account: ALICE, mode: 'preorder_ready', catalog: CATALOG, owned: [{ ...OWNED, productId: 'ai-manual-12w', weeks: 12, orderId: 'SYNK-202612-ZZZZ22' }, { ...OWNED, accessCode: CODE }] } });
  await m.open();
  const sc = m.scene();
  assert.equal(sc.view, 'owned');
  assert.equal(sc.lead, '주간 업데이트와 작업 폴더 11종 설치, AI 직원 바로 실행을 이 자리에서 쓸 수 있습니다.');
  assert.deepEqual(sc.badges, ['12주', '24주']);
  assert.deepEqual(sc.acts.map(a => a.label), ['웹북으로 보기', '전자책 PDF 내려받기', '전용 웹북 비밀번호 복사']);
  assert.equal(sc.main.label, '내 컴퓨터에 작업 폴더 11종 바로 설치', '흰 알약은 작업 폴더 설치 하나');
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
  assert.equal(m.scene().tab, 'reader', '연결 화면은 서점 구매 독자 코드 탭으로 연다');
  m.setClaimTab('order');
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
  await no.m.open(); no.m.go('claim'); no.m.setClaimTab('order'); no.m.setClaim('claimId', ORDER); no.m.setClaim('claimCode', CODE);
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
  assert.deepEqual(Object.keys(bridge), ['snapshot', 'createOrder', 'claimOrder', 'openLink', 'claimReaderCode', 'readUpdates', 'installKit', 'openFolder']);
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
  await bridge.claimReaderCode({ accessCode: 'KM0N-G123-4567', channel: 'kmong', account: ALICE, extra: 1 });
  await bridge.readUpdates({ account: ALICE, extra: 1 });
  await bridge.installKit({ account: ALICE, targetDir: '/etc' });
  await bridge.openFolder('/tmp/kit', { account: ALICE, extra: 1 });
  assert.deepEqual(sent.slice(4), [['synk:solio-books-claim-reader', { accessCode: 'KM0N-G123-4567', channel: 'kmong', bookId: 'ai-manual-v1', account: ALICE }],
    ['synk:solio-books-updates', { account: ALICE }], ['synk:solio-books-install-kit', { account: ALICE, createSubfolder: true }],
    ['synk:solio-books-open-folder', '/tmp/kit', { account: ALICE }]], '설치 폴더는 화면이 정하지 않는다');
  assert.equal((await bridge.claimReaderCode({ accessCode: 1, channel: 'kmong', account: ALICE })).code, 'READER_CODE');
  assert.equal((await bridge.installKit({ account: ALICE, createSubfolder: 'yes' })).code, 'VALUE');
  assert.equal((await bridge.openFolder(42, { account: ALICE })).code, 'VALUE');
  assert.equal(sent.length, 8);
  const main = source('src/main.cjs').replace(/\r\n/g, '\n');
  assert.ok(main.split(/\r?\n/).includes("const createSolioBooks=(...args)=>require('./solio-books.cjs').createSolioBooks(...args);"));
  assert.match(main, /'synk:solio-books-snapshot':\(\)=>solioBooksCall\(service=>service\.snapshot\(\)\)/);
  assert.match(main, /'synk:solio-books-order':input=>solioBooksCall\(service=>service\.createOrder\(input\)\)/);
  assert.match(main, /'synk:solio-books-claim':input=>solioBooksCall\(service=>service\.claimOrder\(input\)\)/);
  assert.match(main, /'synk:solio-books-open':\(kind,url\)=>solioBooksCall\(service=>service\.openLink\(kind,url\)\)/);
  assert.match(main, /createSolioBooks\(\{getAccessToken:\(\)=>auth\.getAccessToken\(\)/);
  assert.match(main, /function solioBooksCall\(work\)\{return runtime\.clientId!=='platform'\|\|smoke\?\{ok:false,code:'LAUNCHER_ONLY'\}/);
  assert.match(main, /'synk:solio-books-claim-reader':input=>solioBooksCall\(service=>service\.claimReaderCode\(input\)\)/);
  assert.match(main, /'synk:solio-books-updates':input=>solioBooksCall\(service=>service\.readUpdates\(input\)\)/);
  assert.match(main, /'synk:solio-books-install-kit':input=>solioBooksCall\(service=>service\.installKit\(input\)\)/);
  assert.match(main, /'synk:solio-books-open-folder':\(dir,input\)=>solioBooksCall\(service=>service\.openInstalledFolder\(dir,input\)\)/);
  assert.match(main, /assetsDir:path\.join\(app\.getAppPath\(\),'assets','books'\),chooseFolder:chooseInstallFolder,openFolder:async dir=>\(await shell\.openPath\(dir\)\)===''/);
  assert.match(main, /properties:\['openDirectory','createDirectory'\],title:en\?'Choose where to install the AI Workspace Kit':'AI 작업 폴더를 설치할 위치 선택'/);
  assert.match(main, /createSolioBooks\(\{getAccessToken:\(\)=>auth\.getAccessToken\(\),\n  fetcher:/, '서재 서비스는 회사 서버에 닿는 fetch를 받는다');
});

test('얼굴 화면 배선: 서재 길이 주어질 때만 「SYNK 서재」가 「피드백 · 문의」 옆에 서고, 창은 피드백과 같은 차례로 여닫는다', () => {
  const face = source('renderer/orb-face.mjs'), view = source('renderer/orb-face-view.mjs'), launcher = source('renderer/launcher.mjs'), html = source('renderer/index.html');
  assert.ok(face.includes("const shelf = shelfable(state) ? [{ action: 'books', label: 'SYNK 서재' }] : [];"));
  assert.ok(face.includes("...talk, ...shelf, { action: 'logout', label: '로그아웃' }"));
  assert.ok(face.includes("function shelfable(state) { return typeof options.solioBooks?.snapshot === 'function' && windowable(state); }"));
  assert.ok(face.includes("if (action === 'books') { openTalk('books'); return; }"));
  assert.ok(face.includes("view.closeBooks?.();"));
  assert.ok(view.includes("import { mountSolioBooks } from './solio-books-view.mjs';"));
  assert.ok(view.includes("sbView = mountSolioBooks({ doc, api: options.solioBooks, onClose: () => onAction('feedback-closed'), onRunRecipe: recipe => onAction('books-run-recipe', recipe) });"));
  assert.ok(face.includes("case 'books-run-recipe': return booksRunRecipe(payload);"));
  assert.ok(view.includes('closeBooks() { sbView?.close(); },'));
  assert.ok(view.includes('sbView?.dispose();'));
  assert.ok(launcher.includes('solioBooks:bridge?.solioBooks||null'));
  assert.ok(html.includes('<link rel="stylesheet" href="./solio-books.css">'));
  assert.ok(fs.statSync(new URL('../renderer/assets/book_obsidian.webp', import.meta.url)).size > 40000);
  // 앱이 실제로 읽는 표지 자산(desktop/assets) 두 판본도 있어야 한다
  for (const f of ['../assets/book_obsidian.webp', '../assets/book_obsidian_en.webp']) {
    const u = new URL(f, import.meta.url);
    assert.ok(fs.existsSync(u), f);
    assert.ok(fs.statSync(u).size > 40000, f);
  }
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
      this.classList = { add: c => { if (!self.className.split(' ').includes(c)) self.className = (self.className + ' ' + c).trim(); }, toggle: (c, on) => { const list = self.className.split(' ').filter(x => x && x !== c); if (on) list.push(c); self.className = list.join(' '); }, contains: c => self.className.split(' ').includes(c), remove: c => { self.className = self.className.split(' ').filter(x => x && x !== c).join(' '); } };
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
  fire($('[data-sb-tab="order"]'), 'click');
  const [id, code] = dialog.querySelectorAll('[data-sb-claim]');
  id.value = ORDER; fire(id, 'input'); code.value = CODE; fire(code, 'input');
  fire($('[data-sb-main]'), 'click'); await tick(); await tick();
  assert.deepEqual(claims, [{ orderId: ORDER, accessCode: CODE, account: ALICE }]);
  assert.equal(dialog.dataset.view, 'owned');
  assert.deepEqual(dialog.querySelectorAll('.sb-badge').map(b => b.textContent), ['24주']);
  assert.deepEqual(dialog.querySelectorAll('[data-sb-act]').map(b => b.textContent), ['웹북으로 보기', '전자책 PDF 내려받기', '전용 웹북 비밀번호 복사']);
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
  assert.equal($('[data-sb="open-claim"]').textContent, '다른 주문번호나 독자 코드로 서재 연결');
  fire($('[data-sb="open-claim"]'), 'click');
  assert.equal(dialog.dataset.view, 'claim');
  fire($('[data-sb-tab="order"]'), 'click');
  const [id, code] = dialog.querySelectorAll('[data-sb-claim]');
  id.value = ORDER; fire(id, 'input'); code.value = CODE; fire(code, 'input');
  fire($('[data-sb-main]'), 'click'); await tick(); await tick();
  assert.deepEqual(claims, [{ orderId: ORDER, accessCode: CODE, account: ALICE }]);
  assert.equal(dialog.dataset.view, 'owned');
  assert.deepEqual(dialog.querySelectorAll('.sb-badge').map(b => b.textContent), ['12주', '24주']);
  const sc = booksScene({ phase: 'ready', view: 'shelf', snap: { owned: [old12] }, productId: 'ai-manual-12w', method: 'card', email: '', consent: false, notice: '' });
  assert.deepEqual(sc.claimLink, { id: 'open-claim', label: '다른 주문번호나 독자 코드로 서재 연결' });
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

/* ── 12-09 서재 고도화: 외부 서점 독자 코드 · 독자 특전 · 이번 주 업데이트 · 작업 폴더 11종 설치 · AI 직원 바로 실행 ── */
const ASSETS = fileURLToPath(new URL('../assets/books', import.meta.url));
const KIT_SRC = fileURLToPath(new URL('../../experiences/synk-ai-manual/src/kit/하네스_스타터킷', import.meta.url));
const READER_ID = 'reader:ai-manual-v1:kmong:AB12CD';
// 만료일은 실행 시각 기준 30일 뒤로 만든다(고정 날짜는 지나면 배지가 사라져 시험이 깨진다). 기대 배지는 렌더러와 같은 현지 시각 셈으로 계산한다
const PERK = { kind: 'reader_trial', days: 30, grantedAt: '2026-12-09T03:00:00.000Z', expiresAt: new Date(Date.now() + 30 * 86400 * 1000).toISOString(), active: true };
const PERK_DATE = new Date(PERK.expiresAt);
const PERK_KO_LABEL = `독자 특전 ~${PERK_DATE.getFullYear()}.${String(PERK_DATE.getMonth() + 1).padStart(2, '0')}.${String(PERK_DATE.getDate()).padStart(2, '0')}`;
const PERK_EN_LABEL = `Reader Pass until ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][PERK_DATE.getMonth()]} ${PERK_DATE.getDate()}, ${PERK_DATE.getFullYear()}`;
const READER_OWNED = { orderId: READER_ID, bookId: 'ai-manual-v1', productId: 'ai-manual-12w', channel: 'kmong', grantedAt: '2026-12-09T03:00:00.000Z', updatesActive: true, perk: PERK };
const NOTES = JSON.parse(fs.readFileSync(path.join(ASSETS, 'patchnotes.json'), 'utf8'));
const WEEK_NEW = NOTES.weeks.find(w => w.week === '2026-12-07'), WEEK_OLD = NOTES.weeks.find(w => w.week === '2026-11-30');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'solio-books-'));
const libraryWith = owned => ({ status: 200, body: { version: 1, mode: 'preorder_ready', catalog: CATALOG, owned, pendingOrders: [] } });

test('독자 코드 연결: 외부 서점 코드를 NFKC · 대문자 12자로 펴서 보내고, 보유 줄과 독자 특전을 정해진 칸만 돌려준다', async () => {
  const { s, calls } = service({ respond: () => ({ status: 200, body: { version: 1, duplicate: false, owned: { ...READER_OWNED, email: 'leak@example.com' }, perk: { ...PERK, secret: 'x' } } }) });
  const res = await s.claimReaderCode({ accessCode: 'ｋｍ０ｎ-ｇ１２３ ４５６７', channel: 'kmong', bookId: 'ai-manual-v1', account: ALICE });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://workspace.synk.im/api/native/solio/library/claim-reader');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.credentials, 'omit');
  assert.equal(calls[0].init.redirect, 'error');
  assert.deepEqual(calls[0].body, { bookId: 'ai-manual-v1', channel: 'kmong', accessCode: 'KM0NG1234567' });
  assert.equal(res.ok, true);
  assert.equal(res.owned.orderId, READER_ID);
  assert.equal(res.owned.source, 'reader_code');
  assert.equal(res.owned.channel, 'kmong');
  assert.deepEqual(res.perk, PERK);
  assert.equal(res.duplicate, false);
  assert.doesNotMatch(JSON.stringify(res), /leak@|secret|tok-123/);
  assert.equal(books.normalizeReaderCode('ab12-cd34-ef56'), 'AB12CD34EF56');
  for (const bad of ['AB12', 'AB12CD34EF567', 'AB12CD34EF5!', '', null, 'x'.repeat(41)]) assert.equal(books.normalizeReaderCode(bad), null, String(bad));
  assert.equal(books.cleanOwned({ ...READER_OWNED, orderId: 'reader:other-book:x' }), null, '다른 책의 독자 권한은 받지 않는다');
  assert.equal(books.cleanOwned({ ...READER_OWNED, orderId: 'reader:ai-manual-v1:' + 'a'.repeat(120) }), null, '120자를 넘는 권한 번호는 받지 않는다');
});

test('독자 코드 연결: 잘못된 코드 · 서점 · 책은 묻지 않고, 계정이 다르거나 답을 기다리는 사이 바뀌면 건네지 않으며, 서버 거절을 화면 까닭으로 바꾼다', async () => {
  const a = service();
  assert.deepEqual(await a.s.claimReaderCode({ accessCode: 'ABC', channel: 'kmong', account: ALICE }), { ok: false, code: 'READER_CODE' });
  assert.deepEqual(await a.s.claimReaderCode({ accessCode: 'AB12CD34EF56', channel: 'amazon', account: ALICE }), { ok: false, code: 'VALUE' });
  assert.deepEqual(await a.s.claimReaderCode({ accessCode: 'AB12CD34EF56', channel: 'kmong', bookId: 'other', account: ALICE }), { ok: false, code: 'VALUE' });
  assert.deepEqual(await a.s.claimReaderCode({ accessCode: 'AB12CD34EF56', channel: 'kmong', account: BOB }), { ok: false, code: 'ACCOUNT_CHANGED' });
  assert.equal(a.calls.length, 0);
  const sw = service({ respond: () => { sw.setLogin({ id: ALICE, generation: 2 }); return { status: 200, body: { version: 1, owned: READER_OWNED, perk: PERK } }; } });
  assert.deepEqual(await sw.s.claimReaderCode({ accessCode: 'AB12CD34EF56', channel: 'kmong', account: ALICE }), { ok: false, code: 'ACCOUNT_CHANGED' });
  for (const [status, code, want] of [[400, 'INVALID_READER_CODE', 'READER_CODE'], [404, 'READER_CODE_NOT_FOUND', 'READER_CODE'], [400, 'INVALID_CODE', 'READER_CODE'],
    [409, 'READER_CODE_USED', 'READER_USED'], [409, 'ALREADY_CLAIMED', 'READER_USED'], [429, 'RATE_LIMITED', 'RATE_LIMITED']]) {
    const x = service({ respond: () => ({ status, body: { error: { code } } }) });
    assert.deepEqual(await x.s.claimReaderCode({ accessCode: 'AB12CD34EF56', channel: 'ridi', account: ALICE }), { ok: false, code: want }, code);
  }
  for (const id of ['kmong', 'taling', 'kdp', 'gumroad', 'whop', 'mbook', 'polar', 'ridi', 'direct', 'external']) assert.ok(books.readerInput({ accessCode: 'AB12CD34EF56', channel: id, account: ALICE }).value, id);
});

test('주간 업데이트: 서버 200이면 정해진 칸만 최신 주부터, 403 · 401이면 앱 안 사본을 쓰지 않는다', async () => {
  let answer = { status: 200, body: { version: 1, season: { name: '시즌 1', start: '2027-02-01', promised: 12, x: 1 }, weeks: [{ ...WEEK_OLD, extra: 'x' }, { ...WEEK_NEW, verdict: { ...WEEK_NEW.verdict, light: 'change' } }, { week: 'bad' }, { week: '2026-12-14', verdict: { light: 'neon', headline: 'x' } }] } };
  const { s, calls } = service({ assetsDir: ASSETS, respond: (init, url) => (url.endsWith('/library') ? libraryWith([OWNED]) : answer) });
  const ok = await s.readUpdates({ account: ALICE });
  assert.equal(calls[0].url, 'https://workspace.synk.im/api/native/solio/library/updates');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok-123');
  assert.equal(ok.ok, true);
  assert.equal(ok.source, 'server');
  assert.deepEqual(ok.weeks.map(w => w.week), ['2026-12-07', '2026-11-30'], '틀린 주와 모르는 신호등은 버리고 최신 주부터');
  assert.deepEqual(ok.season, { name: '시즌 1', start: '2027-02-01', promised: 12 });
  assert.doesNotMatch(JSON.stringify(ok), /"extra"|"x":1/);
  assert.equal(ok.weeks[0].recipe.prompt, WEEK_NEW.recipe.prompt);
  // 서재에서 보유를 확인한 뒤라도 서버가 거절하면 그 까닭만 돌려준다
  assert.equal((await s.snapshot()).owned.length, 1);
  for (const [status, code, want] of [[403, 'BOOK_REQUIRED', 'BOOK_REQUIRED'], [403, 'UPDATES_EXPIRED', 'UPDATES_EXPIRED'], [401, 'AUTH_REQUIRED', 'LOGIN'], [401, 'WHATEVER', 'LOGIN']]) {
    answer = { status, body: { error: { code } } };
    const res = await s.readUpdates({ account: ALICE });
    assert.deepEqual(res, { ok: false, code: want }, code);
  }
  answer = null;
  const after = service({ assetsDir: ASSETS, respond: (init, url) => { if (url.endsWith('/library')) return libraryWith([OWNED]); if (answer) return answer; throw new Error('offline'); } });
  await after.s.snapshot();
  answer = { status: 403, body: { error: { code: 'BOOK_REQUIRED' } } };
  assert.equal((await after.s.readUpdates({ account: ALICE })).code, 'BOOK_REQUIRED');
  answer = null;
  assert.deepEqual(await after.s.readUpdates({ account: ALICE }), { ok: false, code: 'NETWORK' }, '서버가 책 없음이라 한 뒤에는 오프라인이어도 앱 안 사본을 쓰지 않는다');
  assert.deepEqual(await after.s.readUpdates({ account: BOB }), { ok: false, code: 'ACCOUNT_CHANGED' });
});

test('주간 업데이트: 서버에 닿지 못할 때(네트워크 · 503)만, 이 로그인의 보유를 서버에서 확인했으면 앱 안 사본을 보인다', async () => {
  let mode = 'down';
  const t = service({ assetsDir: ASSETS, respond: (init, url) => {
    if (url.endsWith('/library')) return libraryWith(mode === 'none' ? [] : [OWNED]);
    if (mode === '503') return { status: 503, body: { error: { code: 'TEMPORARY_UNAVAILABLE' } } };
    if (mode === 'expired') return { status: 403, body: { error: { code: 'UPDATES_EXPIRED' } } };
    throw new Error('offline');
  } });
  assert.deepEqual(await t.s.readUpdates({ account: ALICE }), { ok: false, code: 'NETWORK' }, '보유를 확인하기 전에는 앱 안 사본을 열지 않는다');
  await t.s.snapshot();
  const local = await t.s.readUpdates({ account: ALICE });
  assert.equal(local.ok, true);
  assert.equal(local.source, 'local');
  assert.deepEqual(local.weeks.map(w => w.week), NOTES.weeks.map(w => w.week).sort().reverse());
  mode = '503';
  assert.equal((await t.s.readUpdates({ account: ALICE })).source, 'local');
  // 다시 로그인(세대가 바뀜)하면 새 로그인의 보유를 서버에서 다시 확인해야 한다
  t.setLogin({ id: ALICE, generation: 2 });
  assert.deepEqual(await t.s.readUpdates({ account: ALICE }), { ok: false, code: 'NETWORK' });
  await t.s.snapshot();
  mode = 'expired';
  assert.equal((await t.s.readUpdates({ account: ALICE })).code, 'UPDATES_EXPIRED');
  mode = 'down';
  assert.deepEqual(await t.s.readUpdates({ account: ALICE }), { ok: false, code: 'NETWORK' }, '열람 기간이 끝났다고 들은 뒤에는 앱 안 사본도 열지 않는다');
  mode = 'none';
  await t.s.snapshot();
  mode = 'down';
  assert.deepEqual(await t.s.readUpdates({ account: ALICE }), { ok: false, code: 'NETWORK' }, '환불 · 회수로 서재가 비면 앱 안 사본도 닫힌다');
  const nodir = service({ respond: (init, url) => { if (url.endsWith('/library')) return libraryWith([OWNED]); throw new Error('offline'); } });
  await nodir.s.snapshot();
  assert.deepEqual(await nodir.s.readUpdates({ account: ALICE }), { ok: false, code: 'NETWORK' }, '앱 안 사본 자리를 모르면 쓰지 않는다');
});

function installer({ owned = [OWNED], choose = null, assetsDir = ASSETS } = {}) {
  const picks = [], opens = [];
  const t = service({ assetsDir, respond: (init, url) => (url.endsWith('/library') ? libraryWith(owned) : { status: 404, body: {} }),
    chooseFolder: async () => { picks.push(1); return typeof choose === 'function' ? choose(t) : choose; }, openFolder: async dir => { opens.push(dir); return true; } });
  return { ...t, picks, opens };
}
const listAll = dir => { const out = []; const walk = (d, b) => { for (const n of fs.readdirSync(d)) { const f = path.join(d, n), r = b ? b + '/' + n : n; if (fs.lstatSync(f).isDirectory()) walk(f, r); else out.push(r); } }; walk(dir, ''); return out.sort(); };
const KIT_NAMES = ['.gitignore', '01_brand/brand_voice.md', '02_rules/anti_patterns.md', '02_rules/workflow_rules.md', '03_references/reference_guide.md', '04_memory/current_status.md',
  'AGENTS.md', 'CLAUDE.md', 'GEMINI.md', '작업실안내.md', '점검표.md'].sort();

test('작업 폴더 설치: 빈 폴더에는 바로 11종을 만들고 .tmpl을 떼며, 바이트는 웹북 원본과 같다. 보유는 서재를 먼저 읽어 확인한다', async () => {
  const dir = tmp();
  const t = installer({ choose: dir });
  const res = await t.s.installKit({ account: ALICE });
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.equal(res.targetDir, fs.realpathSync(dir));
  assert.equal(res.count, 11);
  assert.equal(t.calls[0].url, 'https://workspace.synk.im/api/native/solio/library', '이 로그인의 보유를 서버에서 먼저 본다');
  assert.deepEqual(listAll(dir), KIT_NAMES);
  assert.deepEqual([...res.files].sort(), KIT_NAMES);
  assert.deepEqual(fs.readdirSync(dir).filter(n => fs.lstatSync(path.join(dir, n)).isDirectory()).sort(), ['01_brand', '02_rules', '03_references', '04_memory']);
  for (const name of KIT_NAMES) {
    const src = ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md'].includes(name) ? name + '.tmpl' : name;
    assert.ok(fs.readFileSync(path.join(dir, name)).equals(fs.readFileSync(path.join(KIT_SRC, src))), name);
  }
  assert.ok(!listAll(dir).some(n => n.endsWith('.tmpl')));
  // 설치한 폴더만 연다
  assert.deepEqual(await t.s.openInstalledFolder(res.targetDir, { account: ALICE }), { ok: true });
  assert.deepEqual(t.opens, [res.targetDir]);
  assert.deepEqual(await t.s.openInstalledFolder(os.tmpdir(), { account: ALICE }), { ok: false, code: 'VALUE' });
  assert.deepEqual(await t.s.openInstalledFolder(path.join(res.targetDir, '01_brand'), { account: ALICE }), { ok: false, code: 'VALUE' });
  assert.deepEqual(await t.s.openInstalledFolder(res.targetDir, { account: BOB }), { ok: false, code: 'ACCOUNT_CHANGED' });
  t.setLogin({ id: BOB, generation: 1 });
  assert.deepEqual(await t.s.openInstalledFolder(res.targetDir, { account: BOB }), { ok: false, code: 'VALUE' }, '다른 계정이 설치한 폴더는 열지 않는다');
  assert.equal(t.opens.length, 1);
  // 비어 있지 않은 폴더에는 SYNK_AI_작업실을 만들어 그 안에 둔다
  const busy = tmp();
  fs.writeFileSync(path.join(busy, 'memo.txt'), 'mine');
  const u = installer({ choose: busy });
  const r2 = await u.s.installKit({ account: ALICE });
  assert.equal(r2.targetDir, path.join(fs.realpathSync(busy), 'SYNK_AI_작업실'));
  assert.deepEqual(listAll(path.join(busy, 'SYNK_AI_작업실')), KIT_NAMES);
  assert.equal(fs.readFileSync(path.join(busy, 'memo.txt'), 'utf8'), 'mine');
});

test('작업 폴더 설치: 겹치는 파일이 하나라도 있으면 한 파일도 쓰지 않고 CONFLICT와 이름을 돌려준다. 링크 폴더 · 취소 · 미보유 · 계정 전환도 막는다', async () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'SYNK_AI_작업실'));
  fs.writeFileSync(path.join(dir, 'SYNK_AI_작업실', 'CLAUDE.md'), 'mine');
  const t = installer({ choose: dir });
  assert.deepEqual(await t.s.installKit({ account: ALICE }), { ok: false, code: 'CONFLICT', conflicts: ['SYNK_AI_작업실/CLAUDE.md'] });
  assert.deepEqual(listAll(dir), ['SYNK_AI_작업실/CLAUDE.md'], '한 파일도 더 쓰지 않는다');
  assert.equal(fs.readFileSync(path.join(dir, 'SYNK_AI_작업실', 'CLAUDE.md'), 'utf8'), 'mine');
  // 고른 폴더에 바로 설치(createSubfolder: false)할 때 겹침
  const flat = tmp();
  fs.writeFileSync(path.join(flat, '점검표.md'), 'mine');
  assert.deepEqual(await installer({ choose: flat }).s.installKit({ account: ALICE, createSubfolder: false }), { ok: false, code: 'CONFLICT', conflicts: ['점검표.md'] });
  assert.deepEqual(listAll(flat), ['점검표.md']);
  // 중간 폴더가 바깥을 가리키는 링크면 겹침으로 보고 바깥에 쓰지 않는다(Windows 비관리자 EPERM 시 junction 사용)
  const dirLinkType = process.platform === 'win32' ? 'junction' : 'dir';
  const outside = tmp(), linked = tmp();
  fs.symlinkSync(outside, path.join(linked, '01_brand'), dirLinkType);
  const lr = await installer({ choose: linked }).s.installKit({ account: ALICE, createSubfolder: false });
  assert.equal(lr.code, 'CONFLICT');
  assert.deepEqual(lr.conflicts, ['01_brand']);
  assert.deepEqual(fs.readdirSync(outside), []);
  assert.deepEqual(fs.readdirSync(linked), ['01_brand']);
  // SYNK_AI_작업실이 링크여도 쓰지 않는다
  const linked2 = tmp();
  fs.writeFileSync(path.join(linked2, 'memo.txt'), 'x');
  fs.symlinkSync(outside, path.join(linked2, 'SYNK_AI_작업실'), dirLinkType);
  assert.deepEqual(await installer({ choose: linked2 }).s.installKit({ account: ALICE }), { ok: false, code: 'CONFLICT', conflicts: ['SYNK_AI_작업실'] });
  assert.deepEqual(fs.readdirSync(outside), []);
  // 취소
  assert.deepEqual(await installer({ choose: null }).s.installKit({ account: ALICE }), { ok: false, code: 'CANCELLED' });
  // 서재에 책이 없으면 폴더를 묻지도 않는다
  const none = installer({ owned: [], choose: tmp() });
  assert.deepEqual(await none.s.installKit({ account: ALICE }), { ok: false, code: 'BOOK_REQUIRED' });
  assert.equal(none.picks.length, 0);
  // 화면의 계정이 지금 로그인과 다르면 묻지 않는다
  const other = installer({ choose: tmp() });
  assert.deepEqual(await other.s.installKit({ account: BOB }), { ok: false, code: 'ACCOUNT_CHANGED' });
  assert.equal(other.picks.length, 0);
  // 폴더를 고르는 사이 계정이 바뀌면 쓰지 않는다
  const swDir = tmp();
  const sw = installer({ choose: x => { x.setLogin({ id: BOB, generation: 1 }); return swDir; } });
  assert.deepEqual(await sw.s.installKit({ account: ALICE }), { ok: false, code: 'ACCOUNT_CHANGED' });
  assert.deepEqual(fs.readdirSync(swDir), []);
  // 앱 안 사본이 링크로 바뀌어 있으면 읽지 않는다(Windows 비관리자 파일 링크 권한 없을 때만 건너뜀)
  const fake = tmp();
  fs.cpSync(ASSETS, fake, { recursive: true });
  fs.rmSync(path.join(fake, 'starter-kit', '점검표.md'));
  let fileLinked = false;
  try { fs.symlinkSync('/etc/hostname', path.join(fake, 'starter-kit', '점검표.md')); fileLinked = true; } catch (e) { if (e?.code !== 'EPERM') throw e; }
  if (fileLinked) {
    const bad = installer({ choose: tmp(), assetsDir: fake });
    assert.deepEqual(await bad.s.installKit({ account: ALICE }), { ok: false, code: 'KIT_MISSING' });
    assert.equal(bad.picks.length, 0);
  }
  // 쓰기 권한이 없는 폴더(root가 아닐 때만 확인한다)
  if (typeof process.getuid === 'function' && process.getuid() !== 0) {
    const ro = tmp();
    fs.chmodSync(ro, 0o500);
    try { assert.deepEqual(await installer({ choose: ro }).s.installKit({ account: ALICE }), { ok: false, code: 'WRITE' }); } finally { fs.chmodSync(ro, 0o700); }
    assert.deepEqual(fs.readdirSync(ro), []);
  }
});

test('보유 서재 장면: 독자 특전 배지 · 서점 독자 배지 · 설치 흰 알약 하나 · 이번 주 업데이트 · 주 전환', async () => {
  const sent = { updates: [], recipes: [], copies: [] };
  const weeks = [WEEK_OLD, WEEK_NEW];
  const api = { snapshot: async () => ({ ok: true, account: ALICE, catalog: CATALOG, owned: [{ ...READER_OWNED, source: 'reader_code' }], readerPerk: PERK }),
    readUpdates: async input => { sent.updates.push(input); return { ok: true, source: 'server', account: ALICE, weeks: [...weeks].reverse() }; } };
  const m = createModel({ api, copy: async t => { sent.copies.push(t); return true; } });
  await m.open(); await tick();
  const sc = m.scene();
  assert.equal(sc.view, 'owned');
  assert.deepEqual(sc.badges, ['크몽 독자']);
  assert.equal(sc.perk, booksPerkLabel(PERK));
  assert.equal(sc.perk, PERK_KO_LABEL);
  assert.equal(booksPerkLabel({ kind: 'reader_trial', days: 30, active: true }), '독자 특전 30일 적용');
  assert.equal(booksPerkLabel(null), '');
  assert.deepEqual(sent.updates, [{ account: ALICE }]);
  const u = sc.updates;
  assert.equal(u.title, '이번 주 업데이트');
  assert.equal(u.week.title, '12월 1주차 업데이트');
  assert.equal(u.week.lightLabel, '바꾸세요');
  assert.equal(u.week.headline, WEEK_NEW.verdict.headline);
  assert.equal(u.week.waste.label, '헛돈 경보');
  assert.equal(u.week.recipe.label, '이번 주 레시피');
  assert.deepEqual([u.week.recipe.run.label, u.week.recipe.copy.label], ['AI 직원에게 바로 실행', '프롬프트 복사']);
  assert.equal(u.toggle.label, '이전 주 보기');
  await m.act('updates-toggle');
  assert.equal(m.scene().updates.week.title, '11월 5주차 업데이트');
  assert.equal(m.scene().updates.week.lightLabel, '그대로 두세요');
  assert.equal(m.scene().updates.toggle.label, '이번 주 보기');
  await m.act('updates-toggle');
  assert.equal(m.scene().updates.week.title, '12월 1주차 업데이트');
  assert.equal(booksWeekTitle('2026-12-14'), '12월 2주차 업데이트');
  // 사무실 다리가 없으면 클립보드로
  assert.equal(await m.act('recipe-run'), false);
  assert.deepEqual(sent.copies, [WEEK_NEW.recipe.prompt]);
  assert.equal(m.scene().notice, 'AI 직원을 아직 쓸 수 없어 프롬프트를 클립보드에 복사해 두었습니다.');
  assert.equal(m.scene().alert, false);
  assert.equal(await m.act('recipe-copy'), true);
  assert.equal(m.scene().notice, '이번 주 레시피를 복사했습니다.');
  // 미보유 계정은 업데이트를 읽지 않는다
  const reads = [];
  const no = createModel({ api: { snapshot: async () => ({ ok: true, account: ALICE, catalog: CATALOG, owned: [] }), readUpdates: async x => { reads.push(x); return { ok: false }; } } });
  await no.open(); await tick();
  assert.equal(no.scene().view, 'buy');
  assert.deepEqual(reads, []);
  assert.equal(await no.act('install-kit'), false);
  assert.equal(await no.act('recipe-run'), false);
});

test('보유 서재 장면: 업데이트를 읽지 못하면 확정 안내와 다시 불러오기, 열람 기간이 끝났으면 그렇게 말한다', async () => {
  let answer = { ok: false, code: 'NETWORK' }, release = null;
  const m = createModel({ api: { snapshot: async () => ({ ok: true, account: ALICE, owned: [OWNED] }), readUpdates: () => (release ? Promise.resolve(answer) : new Promise(r => { release = () => r(answer); })) } });
  await m.open();
  assert.equal(m.scene().updates.phase, 'loading');
  assert.equal(m.scene().updates.message, '이번 주 업데이트를 불러오고 있습니다.');
  release(); await tick();
  let u = m.scene().updates;
  assert.equal(u.phase, 'error');
  assert.equal(u.message, '최신 업데이트를 불러오지 못했습니다. 잠시 뒤 다시 불러오기를 눌러 주세요.');
  assert.deepEqual(u.reload, { id: 'updates-reload', label: '다시 불러오기' });
  answer = { ok: true, source: 'local', weeks: [WEEK_NEW] };
  assert.equal(await m.act('updates-reload'), true);
  u = m.scene().updates;
  assert.equal(u.phase, 'ready');
  assert.equal(u.toggle, null, '한 주뿐이면 전환 단추가 없다');
  answer = { ok: false, code: 'UPDATES_EXPIRED' };
  await m.act('updates-reload');
  assert.equal(m.scene().updates.reload, null);
  assert.equal(m.scene().updates.message, booksNotice('UPDATES_EXPIRED'));
  // 다른 계정의 답은 쓰지 않는다
  const x = createModel({ api: { snapshot: async () => ({ ok: true, account: ALICE, owned: [OWNED] }), readUpdates: async () => ({ ok: true, account: BOB, weeks: [WEEK_NEW] }) } });
  await x.open(); await tick();
  assert.equal(x.scene().updates.phase, 'error');
  assert.equal(x.scene().updates.week, null);
});

test('창: 서재 연결은 「서점 구매 독자 코드」 탭이 먼저 서고, 서점 8곳과 독자 코드로 연결하면 독자 특전이 열린다. 탭을 오가면 주문번호 칸이 그대로다', async () => {
  const { doc, fire } = fakeDom();
  const readerClaims = [], claims = [];
  let readerAnswer = { ok: false, code: 'READER_CODE' };
  const api = { snapshot: async () => ({ ok: true, account: ALICE, catalog: CATALOG, owned: [] }), createOrder: async () => ({ ok: false }),
    claimOrder: async input => { claims.push(input); return { ok: false, code: 'CODE' }; }, openLink: async () => ({ ok: true }),
    claimReaderCode: async input => { readerClaims.push(input); return readerAnswer; },
    readUpdates: async () => ({ ok: true, source: 'server', weeks: [WEEK_NEW] }) };
  const v = mountSolioBooks({ doc, api, copy: async () => true });
  v.open(); await tick();
  const dialog = doc.querySelector('dialog'), $ = s => dialog.querySelector(s);
  assert.equal($('[data-sb="to-claim"]').textContent, '이미 책을 구매하셨나요? 독자 코드 또는 주문번호로 서재 연결');
  fire($('[data-sb="to-claim"]'), 'click');
  assert.equal(dialog.dataset.view, 'claim');
  assert.deepEqual(dialog.querySelectorAll('[data-sb-tab]').map(b => [b.dataset.sbTab, b.textContent, b.getAttribute('aria-pressed')]), [['reader', '서점 구매 독자 코드', 'true'], ['order', '홈페이지 주문번호', 'false']]);
  assert.equal($('[data-sb-lead]').textContent, BOOKS_READER_LEAD);
  assert.equal($('[data-sb-lead]').textContent, '크몽, 탈잉, 아마존 KDP, 검로드 등 외부 서점에서 책을 구매하셨다면 책 부록 2의 독자 코드만으로 서재와 독자 특전을 바로 연결할 수 있습니다.');
  assert.deepEqual(dialog.querySelectorAll('[data-sb-channel]').map(b => [b.dataset.sbChannel, b.textContent]), [['kmong', '크몽'], ['taling', '탈잉'], ['kdp', '아마존 KDP'], ['gumroad', '검로드 (Gumroad)'],
    ['whop', '웝 (Whop)'], ['mbook', '엠북 (Mbook)'], ['ridi', '리디북스'], ['external', '기타 서점']]);
  assert.ok(dialog.querySelectorAll('.sb-lab').some(x => x.textContent === '구매한 서점'));
  assert.ok(dialog.querySelectorAll('.sb-lab').some(x => x.textContent === '독자 코드'));
  assert.equal($('[data-sb-claim="readerCode"]').getAttribute('placeholder'), '부록 2 독자 코드 12자리');
  assert.equal($('[data-sb-main]').textContent, '독자 코드로 서재 연결');
  // 홈페이지 주문번호 탭으로 갔다가 돌아와도 적은 값은 남는다
  fire($('[data-sb-tab="order"]'), 'click');
  assert.deepEqual(dialog.querySelectorAll('[data-sb-claim]').map(f => f.dataset.sbClaim), ['claimId', 'claimCode']);
  assert.equal($('[data-sb-main]').textContent, '서재에 연결하기');
  const oid = $('[data-sb-claim="claimId"]'); oid.value = ORDER; fire(oid, 'input');
  fire($('[data-sb-tab="reader"]'), 'click');
  fire($('[data-sb-tab="order"]'), 'click');
  assert.equal($('[data-sb-claim="claimId"]').value, ORDER);
  fire($('[data-sb-tab="reader"]'), 'click');
  fire($('[data-sb-channel="kdp"]'), 'click');
  assert.equal($('[data-sb-channel="kdp"]').getAttribute('aria-pressed'), 'true');
  assert.equal($('[data-sb-channel="kmong"]').getAttribute('aria-pressed'), 'false');
  const code = $('[data-sb-claim="readerCode"]');
  code.value = 'AB12'; fire(code, 'input');
  fire($('[data-sb-main]'), 'click'); await tick();
  assert.equal($('[data-sb-notice]').textContent, '독자 코드를 확인해 주세요. 책 부록 2에 적힌 코드를 그대로 입력해 주세요.');
  assert.equal(readerClaims.length, 0, '꼴이 틀리면 보내지 않는다');
  code.value = 'ab12-cd34-ef56'; fire(code, 'input');
  readerAnswer = { ok: false, code: 'READER_USED' };
  fire($('[data-sb-main]'), 'click'); await tick(); await tick();
  assert.equal($('[data-sb-notice]').textContent, '이미 다른 계정에 연결된 독자 코드입니다. hello@synk.im으로 알려 주세요.');
  readerAnswer = { ok: true, orderId: READER_ID, owned: { ...READER_OWNED, channel: 'kdp', source: 'reader_code' }, perk: PERK };
  fire($('[data-sb-main]'), 'click'); await tick(); await tick();
  assert.deepEqual(readerClaims.at(-1), { accessCode: 'AB12CD34EF56', channel: 'kdp', bookId: 'ai-manual-en-v1', account: ALICE }, '아마존 KDP를 고르면 영어판이 먼저 골라진다');
  assert.equal(claims.length, 0);
  assert.equal(dialog.dataset.view, 'owned');
  assert.equal($('[data-sb-notice]').textContent, '서재에 연결했습니다. 작업 폴더 11종 바로 설치와 독자 특전 30일이 열렸습니다.');
  assert.deepEqual(dialog.querySelectorAll('.sb-badge').map(b => b.textContent), ['아마존 KDP 독자']);
  assert.equal($('[data-sb-perk]').textContent, PERK_KO_LABEL);
  assert.equal($('[data-sb-lead]').textContent, '주간 업데이트와 작업 폴더 11종 설치, AI 직원 바로 실행을 이 자리에서 쓸 수 있습니다.');
  assert.equal($('[data-sb="open-claim"]').textContent, BOOKS_CLAIM_MORE);
  assert.equal(dialog.querySelectorAll('.sb-pay').length, 1, '꽉 찬 단추는 설치 하나');
  assert.equal($('.sb-pay').textContent, '내 컴퓨터에 작업 폴더 11종 바로 설치');
  assert.deepEqual(BOOKS_CLAIM_TABS.map(t => t.id), ['reader', 'order']);
  assert.equal(BOOKS_READER_CHANNELS.length, 8);
  assert.equal(booksReaderCode('ＡＢ１２ ｃｄ３４-ef56'), 'AB12CD34EF56');
  v.dispose();
});

test('창: 이번 주 업데이트 카드와 주 전환, AI 직원에게 바로 실행(사무실로 넘김 · 사무실 미준비면 클립보드), 원클릭 설치 뒤 설치한 폴더 열기', async () => {
  const { doc, fire } = fakeDom();
  const runs = [], copies = [], installs = [], folders = [];
  let office = { ok: true, mode: 'office' }, install = { ok: false, code: 'CONFLICT', conflicts: ['CLAUDE.md'] };
  const api = { snapshot: async () => ({ ok: true, account: ALICE, catalog: CATALOG, owned: [OWNED] }), createOrder: async () => ({ ok: false }), claimOrder: async () => ({ ok: false }),
    openLink: async () => ({ ok: true }), readUpdates: async () => ({ ok: true, source: 'server', weeks: [WEEK_NEW, WEEK_OLD] }),
    installKit: async input => { installs.push(input); return install; }, openFolder: async (dir, input) => { folders.push([dir, input]); return { ok: true }; } };
  const v = mountSolioBooks({ doc, api, copy: async t => { copies.push(t); return true; }, onRunRecipe: recipe => { runs.push(recipe); return office; } });
  v.open(); await tick(); await tick();
  const dialog = doc.querySelector('dialog'), $ = s => dialog.querySelector(s);
  assert.equal(dialog.dataset.view, 'owned');
  assert.equal($('.sb-upd-title').textContent, '이번 주 업데이트');
  assert.equal($('[data-sb-week]').textContent, '12월 1주차 업데이트');
  assert.equal($('.sb-light').textContent, '바꾸세요');
  assert.equal($('.sb-light').getAttribute('data-light'), 'change');
  assert.equal($('.sb-upd-head').textContent, WEEK_NEW.verdict.headline);
  assert.deepEqual(dialog.querySelectorAll('.sb-upd-lab').map(x => x.textContent), ['헛돈 경보', '이번 주 레시피']);
  assert.equal($('[data-sb-prompt]').textContent, WEEK_NEW.recipe.prompt);
  assert.equal($('[data-sb="recipe-run"]').textContent, 'AI 직원에게 바로 실행');
  assert.equal($('[data-sb="recipe-copy"]').textContent, '프롬프트 복사');
  assert.deepEqual(dialog.querySelectorAll('[data-sb-act]').map(b => b.textContent), ['웹북으로 보기', '전자책 PDF 내려받기']);
  fire($('[data-sb="updates-toggle"]'), 'click'); await tick();
  assert.equal($('[data-sb-week]').textContent, '11월 5주차 업데이트');
  assert.equal($('[data-sb="updates-toggle"]').textContent, '이번 주 보기');
  fire($('[data-sb="updates-toggle"]'), 'click'); await tick();
  assert.equal($('[data-sb="updates-toggle"]').textContent, '이전 주 보기');
  fire($('[data-sb="recipe-run"]'), 'click'); await tick();
  assert.deepEqual(runs, [{ title: WEEK_NEW.recipe.title, prompt: WEEK_NEW.recipe.prompt, past: false }]);
  assert.deepEqual(copies, []);
  assert.equal($('[data-sb-notice]').textContent, 'AI 직원 입력칸에 이번 주 레시피를 채워 두었습니다.');
  office = { ok: false, code: 'OFFICE_UNAVAILABLE' };
  fire($('[data-sb="recipe-run"]'), 'click'); await tick(); await tick();
  assert.deepEqual(copies, [WEEK_NEW.recipe.prompt]);
  assert.equal($('[data-sb-notice]').textContent, 'AI 직원을 아직 쓸 수 없어 프롬프트를 클립보드에 복사해 두었습니다.');
  // 설치: 겹침 · 취소 · 쓰기 실패 · 성공
  fire($('[data-sb-main]'), 'click'); await tick(); await tick();
  assert.deepEqual(installs, [{ account: ALICE, createSubfolder: true }]);
  assert.equal($('[data-sb-notice]').textContent, '선택한 폴더에 같은 이름의 파일이 이미 있습니다. 기존 파일을 보호하려고 설치를 멈췄습니다. 빈 폴더를 골라 다시 시도해 주세요.');
  assert.ok($('[data-sb-notice]').className.includes('alert'));
  assert.equal($('[data-sb="open-folder"]'), null);
  install = { ok: false, code: 'CANCELLED' };
  fire($('[data-sb-main]'), 'click'); await tick(); await tick();
  assert.equal($('[data-sb-notice]').textContent, '폴더 선택을 취소했습니다.');
  install = { ok: false, code: 'WRITE' };
  fire($('[data-sb-main]'), 'click'); await tick(); await tick();
  assert.equal($('[data-sb-notice]').textContent, '선택한 폴더에 파일을 만들지 못했습니다. 쓰기 권한이 있는 다른 폴더를 골라 주세요.');
  let release;
  install = new Promise(r => { release = () => r({ ok: true, targetDir: '/home/me/SYNK_AI_작업실', files: [], count: 11 }); });
  fire($('[data-sb-main]'), 'click'); await tick();
  assert.equal($('[data-sb-main]').textContent, '작업 폴더를 설치하고 있습니다');
  fire($('[data-sb-main]'), 'click'); await tick();
  assert.equal(installs.length, 4, '설치하는 동안 다시 눌러도 한 번만 나간다');
  release(); await tick(); await tick();
  assert.equal($('[data-sb-main]').textContent, '내 컴퓨터에 작업 폴더 11종 바로 설치');
  assert.equal($('[data-sb-notice]').textContent, '작업 폴더 11종을 설치했습니다. 바로 열어 확인해 보세요.');
  assert.equal($('[data-sb-path]').textContent, '/home/me/SYNK_AI_작업실');
  assert.equal($('[data-sb="open-folder"]').textContent, '설치한 폴더 열기');
  fire($('[data-sb="open-folder"]'), 'click'); await tick();
  assert.deepEqual(folders, [['/home/me/SYNK_AI_작업실', { account: ALICE }]]);
  v.dispose();
});

test('사무실: prefillDraft는 비어 있으면 채우고 쓰던 초안은 지우지 않고 뒤에 붙이며 8,000자에서 자르고 초점을 준다. openTaskDraft는 「사무실」 대화로 옮겨 채운다', async () => {
  let changes = 0;
  const room = createOfficeTaskRoom({ api: {}, changed: () => { changes += 1; } });
  const board = { tasks: [] };
  room.scene(board, []);
  assert.equal(room.prefillDraft(''), false);
  assert.equal(room.prefillDraft(42), false);
  const before = room.scene(board, []).focusSeq;
  assert.equal(room.prefillDraft('  내 구독 정리표를 만들어 줘  '), true);
  let sc = room.scene(board, []);
  assert.equal(sc.form.prompt, '내 구독 정리표를 만들어 줘');
  assert.equal(sc.form.previousId, null);
  assert.ok(sc.focusSeq > before, '입력칸에 초점을 준다');
  assert.ok(changes > 0);
  room.handle({ act: 'task-edit', fields: { prompt: '쓰던 글' } });
  room.prefillDraft('레시피');
  assert.equal(room.scene(board, []).form.prompt, '쓰던 글\n\n레시피', '쓰던 초안을 덮어쓰지 않는다');
  room.prefillDraft('레시피');
  assert.equal(room.scene(board, []).form.prompt, '쓰던 글\n\n레시피', '같은 레시피를 두 번 붙이지 않는다');
  room.handle({ act: 'task-edit', fields: { prompt: '' } });
  room.prefillDraft('가'.repeat(9000));
  assert.equal(room.scene(board, []).form.prompt.length, 8000);
  // 사무실 방: 「사무실」(모든 일) 대화를 고르고 입력칸을 채운 뒤 알림 줄을 남긴다
  const NOW = Date.UTC(2026, 11, 9, 3, 0, 0);
  const snap = { ok: true, available: true, state: officeState(), departments: [{ id: 'ddev', name: '개발부', folder: 'C:\\work\\shop' }], assignments: {}, settings: { view: 'tilted', manualCap: null },
    roots: { claude: [], codex: [], added: [] }, pc: { cores: 8, totalMemGb: 16, freeMemGb: 8, cpuPercent: 10 }, readAt: NOW, tasking: { tasks: [], code: null, mail: { providers: [] } } };
  let office = null;
  office = createOfficeRoom({ api: {}, snapshot: () => snap, changed: () => { office?.scene(snap, NOW, null); } });
  office.scene(snap, NOW, null);
  await office.handle({ act: 'task-open', key: 'd:ddev', arg: 'claude' });
  assert.equal(office.scene(snap, NOW, null).tasking.form.departmentId, 'ddev');
  assert.equal(office.openTaskDraft(''), false);
  assert.equal(office.openTaskDraft(WEEK_NEW.recipe.prompt, { note: '채웠습니다' }), true);
  const os2 = office.scene(snap, NOW, null);
  assert.equal(os2.chat.sel, 'all');
  assert.equal(os2.tasking.form.departmentId, null);
  assert.equal(os2.tasking.form.prompt, WEEK_NEW.recipe.prompt.trim());
  assert.match(os2.foot, /채웠습니다/);
});

test('얼굴 화면 배선: AI 직원에게 바로 실행은 사무실 일 맡기기가 읽혀 있을 때만 서재를 닫고 옮기며, 아니면 OFFICE_UNAVAILABLE로 창을 둔다', () => {
  const face = source('renderer/orb-face.mjs').replace(/\r\n/g, '\n');
  const at = face.indexOf('function booksRunRecipe(recipe) {'), body = face.slice(at, face.indexOf('\n  }\n', at));
  assert.ok(at > 0);
  assert.match(body, /const unavailable = \{ ok: false, code: 'OFFICE_UNAVAILABLE' \};/);
  assert.match(body, /reads\.office\.account !== state\.accountKey \|\| !Array\.isArray\(reads\.office\.result\?\.tasking\?\.tasks\)\) return unavailable;/);
  // 사무실로 옮기기에 성공한 뒤에만 서재를 닫는다(CB5: 찾지 못한 -1 통과 방지)
  const iGo = body.indexOf("roomGo('office', { keepFocus: true, strict: true })");
  const iClose = body.indexOf('view.closeBooks?.();');
  const iDraft = body.indexOf('office.openTaskDraft(prompt');
  assert.ok(iGo >= 0 && iClose >= 0 && iDraft >= 0, '세 호출이 모두 함수 몸통에 있어야 한다');
  assert.ok(iGo < iClose && iClose < iDraft);
  assert.match(body, /return \{ ok: true, mode: 'office' \};/);
});

test('내장 도서 자산: sync-book-assets --check가 통과하고, 규칙 파일은 저장소 안에서 .tmpl을 붙인 채다', () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../tools/sync-book-assets.cjs', import.meta.url)), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const kit = path.join(ASSETS, 'starter-kit');
  for (const n of ['CLAUDE.md.tmpl', 'AGENTS.md.tmpl', 'GEMINI.md.tmpl', '.gitignore.tmpl']) assert.ok(fs.existsSync(path.join(kit, n)), n);
  for (const n of ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md', '.gitignore']) assert.ok(!fs.existsSync(path.join(kit, n)), n);
  assert.equal(books.KIT_FILES.length, 11);
  assert.deepEqual(books.KIT_FILES.map(f => f.name).sort(), KIT_NAMES);
});

test('카본 A1~A4 회귀: 영수증에서 결제 완료 확인 시 업데이트를 바로 읽고, 비활성 특전은 숨기며, owned 안내 줄은 상단 설치 구역에 놓인다', async () => {
  const { doc, fire } = fakeDom();
  let owned = [], perk = null, updatesCalls = 0;
  const api = {
    snapshot: async () => ({ ok: true, account: ALICE, mode: 'pg_live', catalog: CATALOG, owned, pendingOrders: [], readerPerk: perk }),
    createOrder: async () => ({ ok: true, mode: 'pg_live', opened: true, receiptToken: 'rcpt_tok1234', order: { orderId: ORDER, status: 'PENDING_PAYMENT', productId: 'ai-manual-12w', amount: 39000, supplyPrice: 35455, vat: 3545, paymentMethod: 'card', mode: 'pg_live' } }),
    readUpdates: async () => { updatesCalls += 1; return { ok: true, source: 'server', weeks: [WEEK_NEW] }; },
    openLink: async () => ({ ok: true }),
  };
  const v = mountSolioBooks({ doc, api });
  v.open(); await tick();
  const dialog = doc.querySelector('dialog'), $ = s => dialog.querySelector(s);
  const email = $('[data-sb-email]'); email.value = 'reader@example.com'; fire(email, 'input');
  const agree = $('[data-sb-consent]'); agree.checked = true; fire(agree, 'change');
  fire($('[data-sb-main]'), 'click'); await tick(); await tick();
  assert.equal(dialog.dataset.view, 'receipt');
  // 브라우저 결제 완료 후 결제 완료 확인 누르면 보유 서재로 넘어가며 업데이트까지 자동 로드(A1)
  owned = [OWNED];
  perk = { kind: 'solio_reader_trial', days: 30, expiresAt: PERK.expiresAt, active: true };
  fire($('[data-sb="refresh"]'), 'click'); await tick(); await tick(); await tick();
  assert.equal(dialog.dataset.view, 'owned');
  assert.equal(updatesCalls, 1, '결제 완료 확인 직후 업데이트를 바로 불러온다');
  assert.equal($('[data-sb-week]').textContent, '12월 1주차 업데이트');
  assert.ok($('.sb-sticky-notice').querySelector('[data-sb-notice]'), 'owned 화면 안내 줄은 스크롤해도 보이는 sticky 알림 바 안에 놓인다(A4 · F3)');
  assert.ok($('[data-sb-perk]'), '활성 특전 배지가 표시된다');
  // 서버에서 특전이 비활성(active: false)으로 바뀌고 서재를 다시 열면 빈 .sb-perk가 사라진다(A2 · A3)
  perk = { kind: 'solio_reader_trial', days: 30, expiresAt: PERK.expiresAt, active: false };
  v.close(); v.open(); await tick(); await tick();
  assert.equal($('[data-sb-perk]'), null, '비활성 특전은 배지와 구분선을 남기지 않는다');
  v.dispose();
});

test('서버-앱 연동 회귀(GA2 · GA4): reader:single · reader:edition 권한을 서재에서 유지하고, 409 REFUND_IN_PROGRESS 뒤 오프라인 폴백을 막는다', async () => {
  let mode = 'snap';
  const editionId = 'reader:edition:a0f820ca2e314e85:ownerhash1234';
  const singleId = 'reader:single:rc_0123456789abcdef01234567';
  const { s } = service({
    assetsDir: ASSETS,
    respond: (_init, url) => {
      if (url.endsWith('/library')) return { status: 200, body: { version: 1, mode: 'preorder_ready', catalog: CATALOG, owned: [
        { ...OWNED, orderId: editionId, source: 'reader_code', channel: 'kmong', downloads: null },
        { ...OWNED, orderId: singleId, source: 'reader_code', channel: 'taling', downloads: null },
      ], pendingOrders: [] } };
      if (mode === 'refunding') return { status: 409, body: { error: { code: 'REFUND_IN_PROGRESS' } } };
      if (mode === 'offline') throw new Error('offline');
      return { status: 200, body: { version: 1, bookId: 'ai-manual-v1', weeks: [WEEK_NEW] } };
    },
  });
  const snap = await s.snapshot();
  assert.deepEqual(snap.owned.map(o => o.orderId), [editionId, singleId], 'reader:edition과 reader:single 모두 서재에 유지된다');
  assert.equal((await s.readUpdates({ account: ALICE })).ok, true);
  mode = 'refunding';
  assert.deepEqual(await s.readUpdates({ account: ALICE }), { ok: false, code: 'REFUND_IN_PROGRESS' });
  mode = 'offline';
  assert.deepEqual(await s.readUpdates({ account: ALICE }), { ok: false, code: 'NETWORK' }, '409 환불 잠금 뒤에는 오프라인 로컬 폴백도 열리지 않는다');
});

test('Fable 설계 P1-A · P1-B · 앱 CA2 · CA3 · CA8 회귀: 미사용 자체결제 자동 열람 차단, 만료/403 오프라인 폴백 차단, refresh 중 업데이트·설치 비교착', async () => {
  // P1-A: 미사용 7일 이내 자체결제 주문만 있으면 서재를 열 때 readUpdates를 자동 호출하지 않고 명시 열기 단추 + 환불 안내를 보인다
  let updatesCalls = 0;
  const freshDirect = { ...OWNED, source: 'direct', updatesActive: true, updatesActivated: false };
  const m1 = createModel({
    api: {
      snapshot: async () => ({ ok: true, account: ALICE, mode: 'pg_live', catalog: CATALOG, owned: [freshDirect], pendingOrders: [] }),
      readUpdates: async () => { updatesCalls += 1; return { ok: true, source: 'server', weeks: [WEEK_NEW, WEEK_OLD] }; },
    },
  });
  await m1.open(); await tick();
  assert.equal(updatesCalls, 0, '미사용 자체결제 주문만 있으면 서재를 열기만 해서는 업데이트를 자동 호출하지 않는다');
  assert.equal(m1.scene().updates.phase, 'confirm');
  assert.match(m1.scene().updates.message, /7일 일반 환불/);
  assert.equal(m1.scene().updates.reload.id, 'updates-open');
  assert.equal(await m1.act('updates-open'), true);
  assert.equal(updatesCalls, 1, '사용자가 열기 단추를 눌렀을 때만 업데이트를 부른다');
  assert.equal(m1.scene().updates.phase, 'ready');
  // CA6: 이전 주 보기 시 제목과 레시피 라벨이 지난 주로 바뀐다
  await m1.act('updates-toggle');
  assert.equal(m1.scene().updates.title, '지난 주 업데이트');
  assert.equal(m1.scene().updates.week.recipe.label, '해당 주 레시피');

  // CA2 · CA3: 업데이트 읽기 · 작업 폴더 설치가 진행되는 동안 refresh()가 돌아도 loading/sending에 굳지 않고 끝까지 완료된다
  let releaseUpd, releaseInst;
  const m2 = createModel({
    api: {
      snapshot: async () => ({ ok: true, account: ALICE, mode: 'pg_live', catalog: CATALOG, owned: [{ ...READER_OWNED, updatesActivated: true }], pendingOrders: [] }),
      readUpdates: () => new Promise(r => { releaseUpd = () => r({ ok: true, source: 'server', weeks: [WEEK_NEW] }); }),
      installKit: () => new Promise(r => { releaseInst = () => r({ ok: true, targetDir: '/work/SYNK_AI_작업실', count: 11, files: [] }); }),
    },
  });
  await m2.open(); await tick();
  assert.equal(m2.scene().updates.phase, 'loading');
  const instPromise = m2.act('install-kit');
  assert.equal(m2.state().install.phase, 'sending');
  await m2.refresh();
  releaseUpd(); releaseInst();
  await instPromise; await tick();
  assert.equal(m2.scene().updates.phase, 'ready', 'refresh가 겹쳐도 업데이트가 loading에 갇히지 않는다(CA2)');
  assert.equal(m2.state().install.phase, 'idle', 'refresh가 겹쳐도 설치가 sending에 갇히지 않는다(CA3)');
  assert.equal(m2.state().install.targetDir, '/work/SYNK_AI_작업실');

  // P1-B · CA8: updatesActive: false만 보유한 계정은 오프라인이 되어도 앱 내장 사본으로 폴백하지 않는다
  let offline = false;
  const expired = service({
    assetsDir: ASSETS,
    respond: (_init, url) => {
      if (url.endsWith('/library')) return { status: 200, body: { version: 1, mode: 'preorder_ready', catalog: CATALOG, owned: [{ ...OWNED, updatesActive: false, updatesActivated: true }], pendingOrders: [] } };
      if (offline) throw new Error('offline');
      return { status: 403, body: { error: { code: 'CUSTOM_FORBIDDEN' } } };
    },
  });
  await expired.s.snapshot();
  offline = true;
  assert.deepEqual(await expired.s.readUpdates({ account: ALICE }), { ok: false, code: 'NETWORK' }, 'updatesActive가 false면 오프라인 폴백을 열지 않는다');
});

test('Fable 최종 F1 · F2 · F4 회귀: 독자 코드 탭에 자체결제 비밀번호 입력 시 환불 보호·배지 유지, 만료 구권한 혼합 시에도 신규 미사용 주문 보호, 지난 주 레시피 past 전달', async () => {
  // F1: 독자 코드 탭에 자체결제 비밀번호를 넣었을 때 서버가 source: 'direct', updatesActivated: false를 주면 reader_code로 덮어쓰지 않고 confirm을 세운다
  let updatesCalls = 0;
  const m1 = createModel({
    api: {
      snapshot: async () => ({ ok: true, account: ALICE, mode: 'pg_live', catalog: CATALOG, owned: [], pendingOrders: [] }),
      claimReaderCode: async () => ({ ok: true, orderId: ORDER, owned: { ...OWNED, productId: 'ai-manual-12w', weeks: 12, source: 'direct', channel: 'direct', updatesActive: true, updatesActivated: false }, perk: PERK }),
      readUpdates: async () => { updatesCalls += 1; return { ok: true, source: 'server', weeks: [WEEK_NEW, WEEK_OLD] }; },
    },
  });
  await m1.open(); await tick();
  m1.go('claim');
  m1.setClaim('readerCode', 'SYNK-AB23-CD45');
  assert.equal(await m1.claim(), true); await tick();
  assert.equal(updatesCalls, 0, '자체결제 비밀번호를 독자 코드 탭에 넣어도 자동 열람하지 않는다(F1)');
  assert.deepEqual(m1.scene().badges, ['12주'], '외부 서점 독자 배지로 바뀌지 않는다(F1)');
  assert.equal(m1.scene().updates.phase, 'confirm');

  // F2: 만료된 구 독자 권한(updatesActive: false)과 새 미사용 자체결제 주문(updatesActive: true, updatesActivated: false)이 섞여도 확인 단계를 세운다
  let updatesCalls2 = 0;
  const expiredOld = { ...READER_OWNED, updatesActive: false, updatesActivated: true };
  const freshNew = { ...OWNED, productId: 'ai-manual-12w', weeks: 12, source: 'direct', updatesActive: true, updatesActivated: false };
  const m2 = createModel({
    api: {
      snapshot: async () => ({ ok: true, account: ALICE, mode: 'pg_live', catalog: CATALOG, owned: [expiredOld, freshNew], pendingOrders: [] }),
      readUpdates: async () => { updatesCalls2 += 1; return { ok: true, source: 'server', weeks: [WEEK_NEW, WEEK_OLD] }; },
    },
  });
  await m2.open(); await tick();
  assert.equal(updatesCalls2, 0, '만료된 구 권한이 있어도 새 미사용 자체결제 주문의 환불 보호가 풀리지 않는다(F2)');
  assert.equal(m2.scene().updates.phase, 'confirm');

  // F2 (order 즉시 PAID): 바로 결제 완료된 주문도 updatesActivated: false로 올라가 자동 열람하지 않는다
  let updatesCalls3 = 0;
  const m3 = createModel({
    api: {
      snapshot: async () => ({ ok: true, account: ALICE, mode: 'pg_live', catalog: CATALOG, owned: [], pendingOrders: [] }),
      createOrder: async () => ({ ok: true, mode: 'pg_live', opened: false, order: { orderId: ORDER, status: 'PAID', productId: 'ai-manual-12w', amount: 39000, paymentMethod: 'card', accessCode: CODE } }),
      readUpdates: async () => { updatesCalls3 += 1; return { ok: true, source: 'server', weeks: [WEEK_NEW] }; },
    },
  });
  await m3.open(); await tick();
  m3.setEmail('reader@example.com'); m3.setConsent(true);
  assert.equal(await m3.order(), true);
  m3.go('shelf'); await tick();
  assert.equal(updatesCalls3, 0, '즉시 결제 완료 주문도 명시 클릭 전까지 자동 열람하지 않는다(F2)');
  assert.equal(m3.scene().updates.phase, 'confirm');

  // F4: 지난 주 레시피 실행 시 past: true가 onRunRecipe로 전달된다
  const ran = [];
  const m4 = createModel({
    api: {
      snapshot: async () => ({ ok: true, account: ALICE, mode: 'pg_live', catalog: CATALOG, owned: [{ ...READER_OWNED, updatesActivated: true }], pendingOrders: [] }),
      readUpdates: async () => ({ ok: true, source: 'server', weeks: [WEEK_NEW, WEEK_OLD] }),
    },
    runRecipe: r => { ran.push(r); return { ok: true }; },
  });
  await m4.open(); await tick(); await tick();
  await m4.act('updates-toggle');
  await m4.act('recipe-run');
  assert.equal(ran[0].past, true, '지난 주 레시피 실행 시 past: true를 넘긴다(F4)');
});

/* ── 12-09 영어판(ai-manual-en-v1) ── */
const EN = 'ai-manual-en-v1';
const KIT_SRC_EN = fileURLToPath(new URL('../../experiences/synk-ai-manual/src/kit/AI_Workspace_Kit_EN', import.meta.url));
const NOTES_EN = JSON.parse(fs.readFileSync(path.join(ASSETS, 'patchnotes.en.json'), 'utf8'));
const WEEK_NEW_EN = NOTES_EN.weeks.find(w => w.week === '2026-12-07'), WEEK_OLD_EN = NOTES_EN.weeks.find(w => w.week === '2026-11-30');
const KIT_NAMES_EN = ['.gitignore', '01_brand/brand_voice.md', '02_rules/anti_patterns.md', '02_rules/workflow_rules.md', '03_references/reference_guide.md', '04_memory/current_status.md',
  'AGENTS.md', 'CHECKLIST.md', 'CLAUDE.md', 'GEMINI.md', 'WORKSPACE_GUIDE.md'].sort();
const EN_READER_ID = 'reader:ai-manual-en-v1:gumroad:GR12AB';
const EN_READER_OWNED = { orderId: EN_READER_ID, bookId: EN, productId: 'ai-manual-en-12w', channel: 'gumroad', grantedAt: '2026-12-09T03:00:00.000Z', updatesActive: true, perk: PERK };
const EN_DIRECT = { orderId: 'SYNK-202612-ENGL12', bookId: EN, productId: 'ai-manual-en-24w', weeks: 24, paidAt: '2026-12-08T00:00:00.000Z', updatesUntil: '2027-05-24T00:00:00.000Z',
  updatesActive: true, updatesActivated: false, source: 'direct', channel: 'direct', webbookUrl: 'https://synk.im/ai/manual/', downloads: { pdf: TOKEN, kit: KIT, expiresAt: '2027-01-06T00:00:00.000Z' } };

test('영어판 자산: sync-book-assets --check가 starter-kit-en과 patchnotes.en.json까지 보고, 규칙 파일은 .tmpl을 붙인 채다', () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../tools/sync-book-assets.cjs', import.meta.url)), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /starter-kit-en 11종/);
  assert.match(r.stdout, /patchnotes\.en\.json/);
  const kit = path.join(ASSETS, 'starter-kit-en');
  for (const n of ['CLAUDE.md.tmpl', 'AGENTS.md.tmpl', 'GEMINI.md.tmpl', '.gitignore.tmpl']) assert.ok(fs.existsSync(path.join(kit, n)), n);
  for (const n of ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md', '.gitignore']) assert.ok(!fs.existsSync(path.join(kit, n)), n);
  assert.equal(books.KIT_FILES_EN.length, 11);
  assert.deepEqual(books.KIT_FILES_EN.map(f => f.name).sort(), KIT_NAMES_EN);
  for (const f of books.KIT_FILES_EN) assert.ok(fs.readFileSync(path.join(kit, f.asset)).equals(fs.readFileSync(path.join(KIT_SRC_EN, f.source))), f.asset);
  assert.deepEqual(listAll(kit), books.KIT_FILES_EN.map(f => f.asset).sort());
  assert.ok(fs.readFileSync(path.join(ASSETS, 'patchnotes.en.json')).equals(fs.readFileSync(fileURLToPath(new URL('../../experiences/synk-ai-manual/src/data/patchnotes.en.json', import.meta.url)))));
  // 하위 호환: 기존 상수와 이름은 그대로다
  assert.equal(books.BOOK_ID, 'ai-manual-v1');
  assert.equal(books.KIT_DIR, 'SYNK_AI_작업실');
  assert.deepEqual([books.EN_BOOK_ID, books.KIT_DIR_EN, [...books.BOOK_IDS], [...books.EN_PRODUCTS]], [EN, 'SYNK_AI_Workspace', ['ai-manual-v1', EN], ['ai-manual-en-12w', 'ai-manual-en-24w']]);
});

test('영어판 본체: 독자 코드 연결(gumroad) · 판본 보존 · bookId 쿼리로 업데이트를 읽고, 닿지 못하면 patchnotes.en.json을 보인다', async () => {
  const t = service({ assetsDir: ASSETS, respond: (init, url) => {
    if (url.endsWith('/claim-reader')) return { status: 200, body: { version: 1, owned: EN_READER_OWNED, perk: PERK } };
    if (url.endsWith('/library')) return libraryWith([EN_READER_OWNED]);
    throw new Error('offline');
  } });
  const res = await t.s.claimReaderCode({ accessCode: 'gr12-ab34-cd56', channel: 'gumroad', bookId: EN, account: ALICE });
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.deepEqual(t.calls[0].body, { bookId: EN, channel: 'gumroad', accessCode: 'GR12AB34CD56' });
  assert.equal(res.owned.bookId, EN);
  assert.equal(res.owned.productId, 'ai-manual-en-12w');
  assert.equal(res.owned.weeks, 12);
  assert.equal(res.owned.source, 'reader_code');
  assert.equal(books.cleanOwned({ ...EN_DIRECT }).weeks, 24);
  assert.equal(books.cleanOwned({ ...EN_DIRECT, productId: 'ai-manual-24w' }), null, '영어판 주문에 한국어판 상품 번호는 받지 않는다');
  assert.equal(books.cleanOwned({ ...OWNED }).bookId, 'ai-manual-v1');
  assert.deepEqual(books.readerInput({ accessCode: 'AB12CD34EF56', channel: 'gumroad', bookId: 'ai-manual-xx', account: ALICE }), { code: 'VALUE' });
  assert.equal(books.readerInput({ accessCode: 'AB12CD34EF56', channel: 'kmong', account: ALICE }).value.bookId, 'ai-manual-v1', '판본을 주지 않으면 한국어판');
  // 독자 코드 연결로 확인한 영어판만 열린다: 닿지 못하면 영어판 앱 안 사본
  const before = t.calls.length;
  const local = await t.s.readUpdates({ account: ALICE, bookId: EN });
  assert.equal(t.calls[before].url, 'https://workspace.synk.im/api/native/solio/library/updates?bookId=ai-manual-en-v1');
  assert.equal(local.ok, true, JSON.stringify(local));
  assert.equal(local.source, 'local');
  assert.equal(local.bookId, EN);
  assert.equal(local.weeks[0].verdict.headline, NOTES_EN.weeks[0].verdict.headline);
  assert.deepEqual(await t.s.readUpdates({ account: ALICE, bookId: 'ai-manual-xx' }), { ok: false, code: 'VALUE' });
  assert.deepEqual(await t.s.readUpdates({ account: ALICE }), { ok: false, code: 'NETWORK' }, '한국어판은 보유를 확인하지 않았으므로 앱 안 사본을 열지 않는다');
  assert.equal(t.calls.at(-1).url, 'https://workspace.synk.im/api/native/solio/library/updates', '판본을 주지 않으면 예전 주소 그대로');
  // 서버 200: 답의 bookId로 판본을 정한다
  const ok = service({ respond: () => ({ status: 200, body: { version: 1, bookId: EN, weeks: [WEEK_NEW_EN] } }) });
  const srv = await ok.s.readUpdates({ account: ALICE, bookId: EN });
  assert.deepEqual([srv.ok, srv.source, srv.bookId, srv.weeks.length], [true, 'server', EN, 1]);
});

test('영어판 판본 격리: 한국어판만 가진 계정은 영어판 앱 안 업데이트와 영어판 작업 폴더를 열지 못한다. 거절은 그 판본만 닫는다', async () => {
  let mode = 'down', owned = [OWNED];
  const dir = tmp();
  const picks = [];
  const t = service({ assetsDir: ASSETS, chooseFolder: async () => { picks.push(1); return dir; }, respond: (init, url) => {
    if (url.endsWith('/library')) return libraryWith(owned);
    if (mode === 'required') return { status: 403, body: { error: { code: 'BOOK_REQUIRED' } } };
    throw new Error('offline');
  } });
  await t.s.snapshot();
  assert.equal((await t.s.readUpdates({ account: ALICE })).source, 'local', '한국어판은 열린다');
  assert.deepEqual(await t.s.readUpdates({ account: ALICE, bookId: EN }), { ok: false, code: 'NETWORK' }, '한국어판만 가졌으면 영어판 앱 안 사본은 닫혀 있다');
  assert.deepEqual(await t.s.installKit({ account: ALICE, bookId: EN }), { ok: false, code: 'BOOK_REQUIRED' });
  assert.deepEqual(picks, [], '영어판을 가지지 않았으면 폴더도 묻지 않는다');
  assert.deepEqual(fs.readdirSync(dir), []);
  assert.deepEqual(await t.s.installKit({ account: ALICE, bookId: 'ai-manual-xx' }), { ok: false, code: 'VALUE' });
  // 두 판본을 모두 가진 뒤 영어판만 BOOK_REQUIRED로 거절되면 영어판만 닫히고 한국어판은 그대로다
  owned = [OWNED, EN_READER_OWNED];
  await t.s.snapshot();
  assert.equal((await t.s.readUpdates({ account: ALICE, bookId: EN })).source, 'local');
  mode = 'required';
  assert.equal((await t.s.readUpdates({ account: ALICE, bookId: EN })).code, 'BOOK_REQUIRED');
  mode = 'down';
  assert.deepEqual(await t.s.readUpdates({ account: ALICE, bookId: EN }), { ok: false, code: 'NETWORK' });
  assert.equal((await t.s.readUpdates({ account: ALICE })).source, 'local', '한국어판 권한은 남는다');
  // 다른 계정(세대)은 따로다
  t.setLogin({ id: ALICE, generation: 2 });
  assert.deepEqual(await t.s.readUpdates({ account: ALICE }), { ok: false, code: 'NETWORK' });
});

test('영어판 설치: 비어 있지 않은 폴더에 SYNK_AI_Workspace를 만들고 .tmpl을 떼며 영어판 원본과 바이트가 같다', async () => {
  const busy = tmp();
  fs.writeFileSync(path.join(busy, 'memo.txt'), 'mine');
  const t = installer({ owned: [EN_READER_OWNED], choose: busy });
  const res = await t.s.installKit({ account: ALICE, bookId: EN });
  assert.equal(res.ok, true, JSON.stringify(res));
  const target = path.join(fs.realpathSync(busy), 'SYNK_AI_Workspace');
  assert.equal(res.targetDir, target);
  assert.equal(res.count, 11);
  assert.deepEqual(listAll(target), KIT_NAMES_EN);
  for (const f of books.KIT_FILES_EN) assert.ok(fs.readFileSync(path.join(target, f.name)).equals(fs.readFileSync(path.join(KIT_SRC_EN, f.source))), f.name);
  assert.ok(!listAll(target).some(n => n.endsWith('.tmpl')));
  assert.equal(fs.readFileSync(path.join(busy, 'memo.txt'), 'utf8'), 'mine');
  assert.deepEqual(await t.s.openInstalledFolder(target, { account: ALICE }), { ok: true });
  // 같은 자리에 다시 설치하면 한 파일도 쓰지 않는다
  const again = await t.s.installKit({ account: ALICE, bookId: EN });
  assert.equal(again.code, 'CONFLICT');
  assert.ok(again.conflicts.every(n => n.startsWith('SYNK_AI_Workspace/')));
  // 영어판만 가졌으면 한국어판 설치는 막힌다
  const ko = await t.s.installKit({ account: ALICE });
  assert.deepEqual(ko, { ok: false, code: 'BOOK_REQUIRED' });
});

test('영어판 다리(preload): bookId를 주면 그대로 건네고, 주지 않으면 예전 꼴 그대로다', async () => {
  const preload = source('src/preload.cjs').replace(/\r\n/g, '\n'), at = preload.indexOf('  solioBooks:(()=>{'), end = preload.indexOf('\n  })(),', at) + 7;
  const sent = [];
  const bridge = vm.runInNewContext('({' + preload.slice(at, end) + '})', { Object, Promise, ipcRenderer: { invoke: (...args) => { sent.push(JSON.parse(JSON.stringify(args))); return Promise.resolve({ ok: true }); } } }).solioBooks;
  await bridge.readUpdates({ account: ALICE, bookId: EN });
  await bridge.installKit({ account: ALICE, bookId: EN });
  await bridge.readUpdates({ account: ALICE });
  await bridge.installKit({ account: ALICE, createSubfolder: false });
  assert.deepEqual(sent, [['synk:solio-books-updates', { account: ALICE, bookId: EN }], ['synk:solio-books-install-kit', { account: ALICE, bookId: EN, createSubfolder: true }],
    ['synk:solio-books-updates', { account: ALICE }], ['synk:solio-books-install-kit', { account: ALICE, createSubfolder: false }]]);
  assert.equal((await bridge.readUpdates({ account: ALICE, bookId: 1 })).code, 'VALUE');
  assert.equal((await bridge.installKit({ account: ALICE, bookId: 'x'.repeat(41) })).code, 'VALUE');
  assert.equal(sent.length, 4);
});

test('영어판 서재 연결: 영어 서점은 English Edition, 한국 서점은 한국어판을 고르고, 판본 두 칸을 누르면 바로 바뀌며 표지와 제목도 따라간다', async () => {
  const { doc, fire } = fakeDom();
  const readerClaims = [], updates = [];
  const api = { snapshot: async () => ({ ok: true, account: ALICE, catalog: CATALOG, owned: [] }), createOrder: async () => ({ ok: false }), claimOrder: async () => ({ ok: false, code: 'CODE' }), openLink: async () => ({ ok: true }),
    claimReaderCode: async input => { readerClaims.push(input); return { ok: true, orderId: EN_READER_ID, owned: { ...EN_READER_OWNED, source: 'reader_code' }, perk: PERK }; },
    readUpdates: async input => { updates.push(input); return { ok: true, source: 'server', account: ALICE, bookId: EN, weeks: [WEEK_NEW_EN, WEEK_OLD_EN] }; } };
  const v = mountSolioBooks({ doc, api, copy: async () => true });
  v.open(); await tick();
  const dialog = doc.querySelector('dialog'), $ = s => dialog.querySelector(s), img = dialog.querySelector('img');
  fire($('[data-sb="to-claim"]'), 'click');
  assert.ok(dialog.querySelectorAll('.sb-lab').some(x => x.textContent === '도서 판본'));
  const pressed = () => dialog.querySelectorAll('[data-sb-edition]').map(b => [b.dataset.sbEdition, b.textContent, b.getAttribute('aria-pressed')]);
  assert.deepEqual(pressed(), [['ai-manual-v1', '한국어판', 'true'], [EN, 'English Edition', 'false']]);
  assert.equal(img.getAttribute('src'), './assets/book_obsidian.webp');
  for (const id of ['kdp', 'gumroad', 'whop']) {
    fire($('[data-sb-channel="kmong"]'), 'click');
    assert.equal(pressed()[0][2], 'true', 'kmong → 한국어판');
    fire($(`[data-sb-channel="${id}"]`), 'click');
    assert.deepEqual(pressed().map(x => x[2]), ['false', 'true'], id + ' → English Edition');
  }
  assert.equal(img.getAttribute('src'), './assets/book_obsidian_en.webp');
  assert.equal($('[data-sb-head]').textContent, 'Practical AI & Vibe Coding Manual');
  fire($('[data-sb-channel="taling"]'), 'click');
  assert.deepEqual(pressed().map(x => x[2]), ['true', 'false']);
  fire($('[data-sb-channel="ridi"]'), 'click');
  assert.deepEqual(pressed().map(x => x[2]), ['true', 'false']);
  assert.equal($('[data-sb-head]').textContent, '실전 AI & 바이브 코딩 매뉴얼');
  assert.equal(img.getAttribute('src'), './assets/book_obsidian.webp');
  // 엠북 · 기타 서점은 고른 판본을 그대로 둔다. 판본 단추는 바로 바꾼다
  fire($('[data-sb-edition="ai-manual-en-v1"]'), 'click');
  assert.deepEqual(pressed().map(x => x[2]), ['false', 'true']);
  fire($('[data-sb-channel="mbook"]'), 'click');
  assert.deepEqual(pressed().map(x => x[2]), ['false', 'true']);
  fire($('[data-sb-channel="external"]'), 'click');
  assert.deepEqual(pressed().map(x => x[2]), ['false', 'true']);
  fire($('[data-sb-edition="ai-manual-v1"]'), 'click');
  assert.deepEqual(pressed().map(x => x[2]), ['true', 'false']);
  fire($('[data-sb-edition="ai-manual-en-v1"]'), 'click');
  fire($('[data-sb-channel="gumroad"]'), 'click');
  const code = $('[data-sb-claim="readerCode"]'); code.value = 'gr12-ab34-cd56'; fire(code, 'input');
  fire($('[data-sb-main]'), 'click'); await tick(); await tick();
  assert.deepEqual(readerClaims.at(-1), { accessCode: 'GR12AB34CD56', channel: 'gumroad', bookId: EN, account: ALICE });
  assert.equal(dialog.dataset.view, 'owned');
  assert.deepEqual(updates, [{ account: ALICE, bookId: EN }], '영어판을 가지면 판본을 밝혀 묻는다');
  assert.equal($('[data-sb-head]').textContent, 'Practical AI & Vibe Coding Manual');
  assert.deepEqual(dialog.querySelectorAll('.sb-badge').map(b => b.textContent), ['English Edition', 'Gumroad Reader']);
  assert.equal($('[data-sb-perk]').textContent, PERK_EN_LABEL);
  assert.equal(dialog.querySelectorAll('[data-sb-active-edition]').length, 0, '한 판본만 가졌으면 판본 전환이 없다');
  v.dispose();
});

test('영어판 단독 보유: 영문 표지 · 제목 · 배지 · 특전 · 주간 업데이트 · 설치 단추를 확정 문구로 보이고, 설치와 업데이트에 bookId를 싣는다', async () => {
  const { doc, fire } = fakeDom();
  const sent = { updates: [], installs: [] };
  let release;
  const api = { snapshot: async () => ({ ok: true, account: ALICE, catalog: CATALOG, owned: [{ ...EN_READER_OWNED, source: 'reader_code' }, { ...EN_DIRECT, updatesActivated: true }] }),
    openLink: async () => ({ ok: true }),
    readUpdates: async input => { sent.updates.push(input); return { ok: true, source: 'server', account: ALICE, bookId: EN, weeks: [WEEK_NEW_EN, WEEK_OLD_EN] }; },
    installKit: input => { sent.installs.push(input); return new Promise(r => { release = () => r({ ok: true, targetDir: '/home/me/SYNK_AI_Workspace', files: [], count: 11 }); }); },
    openFolder: async () => ({ ok: true }) };
  const v = mountSolioBooks({ doc, api, copy: async () => true });
  v.open(); await tick(); await tick();
  const dialog = doc.querySelector('dialog'), $ = s => dialog.querySelector(s);
  assert.equal(dialog.dataset.view, 'owned');
  assert.equal(dialog.querySelector('img').getAttribute('src'), './assets/book_obsidian_en.webp');
  assert.equal($('.sb-meta').textContent, 'SYNK Library');
  assert.equal($('[data-sb-head]').textContent, 'Practical AI & Vibe Coding Manual');
  assert.equal($('[data-sb-lead]').textContent, 'Weekly updates, 11-file Workspace Kit install, and instant AI Staff recipes are ready here.');
  assert.deepEqual(dialog.querySelectorAll('.sb-badge').map(b => b.textContent), ['English Edition', '24 Weeks', 'Gumroad Reader']);
  assert.equal($('[data-sb-perk]').textContent, PERK_EN_LABEL);
  assert.equal($('.sb-pay').textContent, 'Install 11-File Workspace Kit (EN)');
  assert.deepEqual(dialog.querySelectorAll('[data-sb-act]').map(b => b.textContent), ['Open Live Webbook', 'Download eBook PDF (EN)']);
  assert.equal($('[data-sb="open-claim"]').textContent, 'Link another order or reader code');
  assert.equal($('[data-sb="close"]').textContent, 'Close');
  assert.deepEqual(sent.updates, [{ account: ALICE, bookId: EN }]);
  assert.equal($('.sb-upd-title').textContent, 'This Week’s Update');
  assert.equal($('[data-sb-week]').textContent, 'Dec Week 1 Update');
  assert.equal($('.sb-light').textContent, 'Switch Now');
  assert.equal($('.sb-upd-head').textContent, WEEK_NEW_EN.verdict.headline);
  assert.deepEqual(dialog.querySelectorAll('.sb-upd-lab').map(x => x.textContent), ['Waste Alert', 'This Week’s Recipe']);
  assert.equal($('[data-sb="recipe-run"]').textContent, 'Run with AI Staff');
  assert.equal($('[data-sb="recipe-copy"]').textContent, 'Copy Prompt');
  assert.equal($('[data-sb="updates-toggle"]').textContent, 'View Previous Week');
  fire($('[data-sb="updates-toggle"]'), 'click'); await tick();
  assert.equal($('.sb-upd-title').textContent, 'Previous Week’s Update');
  assert.equal($('[data-sb-week]').textContent, 'Nov Week 5 Update');
  assert.equal($('.sb-light').textContent, 'Keep As Is');
  assert.deepEqual(dialog.querySelectorAll('.sb-upd-lab').map(x => x.textContent), ['Waste Alert', 'Selected Week’s Recipe']);
  assert.equal($('[data-sb="updates-toggle"]').textContent, 'View This Week');
  fire($('[data-sb-main]'), 'click'); await tick();
  assert.equal($('.sb-pay').textContent, 'Installing Workspace Kit');
  assert.deepEqual(sent.installs, [{ account: ALICE, bookId: EN, createSubfolder: true }]);
  release(); await tick();
  assert.equal($('[data-sb-path]').textContent, '/home/me/SYNK_AI_Workspace');
  assert.equal($('[data-sb="open-folder"]').textContent, 'Open Installed Folder');
  assert.equal($('.sb-pay').textContent, 'Install 11-File Workspace Kit (EN)');
  // 순수 함수: 주 제목 · 신호등 · 특전 영어 꼴
  assert.equal(booksWeekTitle('2026-12-07', 'en'), 'Dec Week 1 Update');
  assert.equal(booksWeekTitle('2027-01-14', 'en'), 'Jan Week 2 Update');
  assert.equal(booksWeekTitle('2026-12-07'), '12월 1주차 업데이트');
  assert.equal(booksPerkLabel({ kind: 'reader_trial', days: 30, active: true }, 'en'), 'Reader Pass 30 Days');
  assert.equal(booksPerkLabel({ kind: 'reader_trial', days: 30, active: false }, 'en'), '');
  assert.deepEqual({ ...BOOKS_LIGHTS_EN }, { change: 'Switch Now', watch: 'Watch Closely', keep: 'Keep As Is' });
  v.dispose();
});

test('영어판 업데이트 실패 문구: 열람 기간 끝 · 환불 처리 중 · 그 밖의 실패는 다시 불러오기', async () => {
  for (const [code, message, reload] of [['UPDATES_EXPIRED', 'Your weekly update access period has ended.', null],
    ['REFUND_IN_PROGRESS', 'Updates are unavailable while a refund is in progress for this order.', null],
    ['NETWORK', 'Could not load the latest update. Please try reloading in a moment.', { id: 'updates-reload', label: 'Reload' }]]) {
    const m = createModel({ api: { snapshot: async () => ({ ok: true, account: ALICE, catalog: CATALOG, owned: [{ ...EN_READER_OWNED, source: 'reader_code' }] }), readUpdates: async () => ({ ok: false, code }) } });
    await m.open(); await tick(); await tick();
    const u = m.scene().updates;
    assert.deepEqual([u.phase, u.message, u.reload], ['error', message, reload], code);
  }
  let release;
  const m = createModel({ api: { snapshot: async () => ({ ok: true, account: ALICE, catalog: CATALOG, owned: [{ ...EN_READER_OWNED, source: 'reader_code' }] }), readUpdates: () => new Promise(r => { release = r; }) } });
  await m.open(); await tick();
  assert.equal(m.scene().updates.message, 'Loading this week’s update.');
  release({ ok: false, code: 'NETWORK' });
});

test('한국어판 · 영어판 동시 보유: 두 칸 판본 전환, 판본마다 7일 환불 보호를 따로 보고 설치 경로도 판본별로 둔다', async () => {
  const { doc, fire } = fakeDom();
  const sent = { updates: [], installs: [] };
  const api = { snapshot: async () => ({ ok: true, account: ALICE, catalog: CATALOG, owned: [{ ...READER_OWNED, source: 'reader_code' }, EN_DIRECT] }),
    openLink: async () => ({ ok: true }),
    readUpdates: async input => { sent.updates.push(input); return { ok: true, source: 'server', account: ALICE, bookId: input.bookId, weeks: input.bookId === EN ? [WEEK_NEW_EN, WEEK_OLD_EN] : [WEEK_NEW, WEEK_OLD] }; },
    installKit: async input => { sent.installs.push(input); return { ok: true, targetDir: input.bookId === EN ? '/w/SYNK_AI_Workspace' : '/w/SYNK_AI_작업실', files: [], count: 11 }; },
    openFolder: async () => ({ ok: true }) };
  const v = mountSolioBooks({ doc, api, copy: async () => true });
  v.open(); await tick(); await tick();
  const dialog = doc.querySelector('dialog'), $ = s => dialog.querySelector(s), img = dialog.querySelector('img');
  const eds = () => dialog.querySelectorAll('[data-sb-active-edition]').map(b => [b.dataset.sbActiveEdition, b.textContent, b.getAttribute('aria-pressed')]);
  // 한국어판이 먼저 서고, 문구는 한국어판 그대로다. 영어판을 가졌으므로 bookId를 밝혀 묻는다
  assert.deepEqual(eds(), [['ai-manual-v1', '한국어판', 'true'], [EN, 'English Edition', 'false']]);
  assert.equal($('[data-sb-head]').textContent, '실전 AI & 바이브 코딩 매뉴얼');
  assert.equal(img.getAttribute('src'), './assets/book_obsidian.webp');
  assert.deepEqual(dialog.querySelectorAll('.sb-badge').map(b => b.textContent), ['크몽 독자']);
  assert.equal($('.sb-pay').textContent, '내 컴퓨터에 작업 폴더 11종 바로 설치');
  assert.deepEqual(sent.updates, [{ account: ALICE, bookId: 'ai-manual-v1' }]);
  assert.equal($('[data-sb-week]').textContent, '12월 1주차 업데이트');
  fire($('[data-sb-main]'), 'click'); await tick();
  assert.deepEqual(sent.installs, [{ account: ALICE, bookId: 'ai-manual-v1', createSubfolder: true }]);
  assert.equal($('[data-sb-path]').textContent, '/w/SYNK_AI_작업실');
  // 영어판으로 바꾸면 미사용 자체결제라 영어판에서만 확인 단계가 선다(업데이트를 부르지 않는다)
  fire($('[data-sb-active-edition="ai-manual-en-v1"]'), 'click'); await tick();
  assert.deepEqual(eds().map(x => x[2]), ['false', 'true']);
  assert.equal(img.getAttribute('src'), './assets/book_obsidian_en.webp');
  assert.equal($('[data-sb-head]').textContent, 'Practical AI & Vibe Coding Manual');
  assert.deepEqual(dialog.querySelectorAll('.sb-badge').map(b => b.textContent), ['English Edition', '24 Weeks']);
  assert.equal(sent.updates.length, 1, '영어판 미사용 자체결제는 자동으로 열지 않는다');
  assert.equal($('[data-sb-upd-msg]').textContent, 'Opening the weekly update begins digital book usage and limits the 7-day standard refund.');
  assert.equal($('[data-sb="updates-open"]').textContent, 'Open This Week’s Update');
  assert.equal(dialog.querySelectorAll('[data-sb-path]').length, 0, '한국어판 설치 경로를 영어판에 보이지 않는다');
  assert.deepEqual(dialog.querySelectorAll('[data-sb-act]').map(b => b.textContent), ['Open Live Webbook', 'Download eBook PDF (EN)']);
  fire($('[data-sb="updates-open"]'), 'click'); await tick();
  assert.deepEqual(sent.updates.at(-1), { account: ALICE, bookId: EN });
  assert.equal($('[data-sb-week]').textContent, 'Dec Week 1 Update');
  fire($('[data-sb-main]'), 'click'); await tick();
  assert.deepEqual(sent.installs.at(-1), { account: ALICE, bookId: EN, createSubfolder: true });
  assert.equal($('[data-sb-path]').textContent, '/w/SYNK_AI_Workspace');
  // 한국어판으로 돌아오면 한국어판 업데이트와 설치 경로가 다시 보이고, 확인 단계는 서지 않는다
  fire($('[data-sb-active-edition="ai-manual-v1"]'), 'click'); await tick();
  assert.equal($('[data-sb-head]').textContent, '실전 AI & 바이브 코딩 매뉴얼');
  assert.equal(img.getAttribute('src'), './assets/book_obsidian.webp');
  assert.deepEqual(sent.updates.at(-1), { account: ALICE, bookId: 'ai-manual-v1' });
  assert.equal($('[data-sb-week]').textContent, '12월 1주차 업데이트');
  assert.equal($('[data-sb-path]').textContent, '/w/SYNK_AI_작업실');
  v.dispose();
  // 반대로: 한국어판이 미사용 자체결제이고 영어판은 독자 코드면 한국어판에서만 확인 단계가 선다
  const calls = [];
  const m = createModel({ api: { snapshot: async () => ({ ok: true, account: ALICE, catalog: CATALOG, owned: [{ ...OWNED, source: 'direct', updatesActivated: false }, { ...EN_READER_OWNED, source: 'reader_code' }] }),
    readUpdates: async input => { calls.push(input); return { ok: true, source: 'server', account: ALICE, weeks: [WEEK_NEW_EN] }; } } });
  await m.open(); await tick();
  assert.equal(m.scene().updates.phase, 'confirm');
  assert.deepEqual(calls, []);
  m.setActiveBook(EN); await tick();
  assert.equal(m.scene().updates.phase, 'ready');
  assert.deepEqual(calls, [{ account: ALICE, bookId: EN }]);
  assert.deepEqual(booksEditions({ owned: [{ bookId: EN }, { bookId: 'ai-manual-v1' }, { bookId: 'other' }] }), ['ai-manual-v1', EN]);
});

test('카본 A1~A7 보강: refresh 판본 변경 시 업데이트 재조회, 판본별 비밀번호 격리, 영어판 알림 · 특전 대칭 · aria-label · 키보드 초점 유지', async () => {
  // A1: 영어판 단독 보유 상태에서 refresh로 한국어판(미사용 자체결제)이 추가되면 activeBookId가 바뀌며 영어판 업데이트를 지우고 한국어판 7일 환불 확인 단계로 전환한다
  let snapList = [{ ...EN_READER_OWNED, source: 'reader_code' }];
  const updCalls = [];
  const m1 = createModel({ api: {
    snapshot: async () => ({ ok: true, account: ALICE, catalog: CATALOG, owned: snapList, pendingOrders: [{ orderId: ORDER2, status: 'PENDING_PAYMENT', productId: 'ai-manual-12w', receiptToken: 'rcpt.12345678' }] }),
    readUpdates: async input => { updCalls.push(input); return { ok: true, source: 'server', account: ALICE, weeks: input.bookId === EN ? [WEEK_NEW_EN] : [WEEK_NEW] }; },
  } });
  await m1.open(); await tick(); await tick();
  assert.equal(m1.scene().bookId, EN);
  assert.equal(m1.scene().updates.phase, 'ready');
  assert.equal(m1.scene().updates.week.key, WEEK_NEW_EN.week);
  // A3: 보유 서재 화면에서 미결제 pendingOrders가 있더라도 refresh()가 NOT_PAID_YET 경고나 NETWORK 문구를 띄우지 않는다
  await m1.refresh(); await tick();
  assert.equal(m1.scene().notice, '');
  assert.notEqual(booksNotice('NOT_PAID_YET', 'en'), booksNotice('NETWORK', 'en'));
  assert.notEqual(booksNotice('CHECKOUT_OPENED', 'en'), booksNotice('NETWORK', 'en'));
  // 한국어판 미사용 자체결제 추가 후 refresh → 한국어판으로 전환되며 영어판 업데이트가 남지 않고 확인 단계(confirm)로 선다
  snapList = [{ ...OWNED, source: 'direct', updatesActivated: false, perk: null }, { ...EN_READER_OWNED, source: 'reader_code', perk: PERK }];
  await m1.refresh(); await tick();
  assert.equal(m1.scene().bookId, 'ai-manual-v1');
  assert.equal(m1.scene().updates.phase, 'confirm');
  // A5: 한국어판(자체결제, 특전 없음) + 영어판(독자 코드, 특전 있음) 보유 시 한국어판에 독자 특전이 잘못 붙지 않고 영어판에만 Reader Pass가 붙는다
  assert.equal(m1.scene().perk, '');
  m1.setActiveBook(EN); await tick(); await tick();
  assert.match(m1.scene().perk, /^Reader Pass /);
  // A1 (역방향): 한국어판으로 보고 있다가 환불·회수로 한국어판이 빠지고 영어판만 남으면 refresh가 영어판으로 전환하며 영어판 업데이트를 새로 읽는다
  m1.setActiveBook('ai-manual-v1'); await tick();
  assert.equal(m1.scene().bookId, 'ai-manual-v1');
  assert.equal(m1.scene().updates.phase, 'confirm');
  snapList = [{ ...EN_READER_OWNED, source: 'reader_code', perk: PERK }];
  await m1.refresh(); await tick(); await tick();
  assert.equal(m1.scene().bookId, EN);
  assert.equal(m1.scene().updates.phase, 'ready');
  assert.equal(m1.scene().updates.week.key, WEEK_NEW_EN.week);

  // A4: 판본 전환(setActiveBook) 시 이전 판본의 알림(INSTALLED 등)을 비운다
  const m4 = createModel({ api: {
    snapshot: async () => ({ ok: true, account: ALICE, catalog: CATALOG, owned: [{ ...READER_OWNED, source: 'reader_code' }, { ...EN_READER_OWNED, source: 'reader_code' }] }),
    readUpdates: async input => ({ ok: true, source: 'server', account: ALICE, weeks: input.bookId === EN ? [WEEK_NEW_EN] : [WEEK_NEW] }),
    installKit: async () => ({ ok: true, targetDir: '/w/SYNK_AI_작업실', files: [], count: 11 }),
  } });
  await m4.open(); await tick(); await tick();
  await m4.act('install-kit');
  assert.equal(m4.scene().notice, booksNotice('INSTALLED'));
  m4.setActiveBook(EN); await tick();
  assert.equal(m4.scene().notice, '');

  // A2: 영어판 홈페이지 주문 연결 시 임시 비밀번호를 판본별(codes[bookId])로 보관해 한국어판에 누출되지 않고 refresh 뒤에도 영어판에 유지된다
  let currentOwned = [{ ...READER_OWNED, source: 'reader_code', accessCode: null }];
  const copied = [];
  const m2 = createModel({
    copy: async text => { copied.push(text); return true; },
    api: {
      snapshot: async () => ({ ok: true, account: ALICE, catalog: CATALOG, owned: currentOwned }),
      claimOrder: async () => {
        const enRow = { ...EN_DIRECT, accessCode: null };
        currentOwned = [enRow, ...currentOwned];
        return { ok: true, orderId: EN_DIRECT.orderId, owned: enRow };
      },
      readUpdates: async input => ({ ok: true, source: 'server', account: ALICE, weeks: input.bookId === EN ? [WEEK_NEW_EN] : [WEEK_NEW] }),
    },
  });
  await m2.open(); await tick(); await tick();
  m2.go('claim'); m2.setClaimTab('order');
  m2.setClaim('claimId', ORDER); m2.setClaim('claimCode', CODE);
  assert.equal(await m2.claim(), true);
  assert.equal(m2.scene().bookId, EN);
  assert.ok(m2.scene().acts.some(a => a.id === 'copy-code'), '영어판 주문 연결 직후 Copy Webbook Password 노출');
  await m2.refresh(); await tick();
  assert.ok(m2.scene().acts.some(a => a.id === 'copy-code'), 'refresh 뒤에도 영어판 임시 비밀번호 유지');
  await m2.act('copy-code');
  assert.deepEqual(copied, [CODE]);
  m2.setActiveBook('ai-manual-v1'); await tick();
  assert.equal(m2.scene().acts.some(a => a.id === 'copy-code'), false, '독자 코드 한국어판에 영어판 비밀번호 복사 단추 노출 금지');

  // A6 · A7: 영어판 보유 화면 aria-label 영문 일치 및 판본 전환 단추 키보드 초점 유지
  const { doc, fire } = fakeDom();
  const v = mountSolioBooks({ doc, api: {
    snapshot: async () => ({ ok: true, account: ALICE, catalog: CATALOG, owned: [{ ...READER_OWNED, source: 'reader_code' }, { ...EN_READER_OWNED, source: 'reader_code' }] }),
    readUpdates: async input => ({ ok: true, source: 'server', account: ALICE, weeks: input.bookId === EN ? [WEEK_NEW_EN] : [WEEK_NEW] }),
    openLink: async () => ({ ok: true }),
  } });
  v.open(); await tick(); await tick();
  const dialog = doc.querySelector('dialog'), $ = s => dialog.querySelector(s);
  assert.equal($('.sb-editions').getAttribute('aria-label'), '도서 판본');
  assert.equal($('[data-sb-badges]').getAttribute('aria-label'), '보유 구성');
  const enBtn = $('[data-sb-active-edition="ai-manual-en-v1"]');
  enBtn.focus();
  fire(enBtn, 'click'); await tick();
  assert.equal($('.sb-editions').getAttribute('aria-label'), 'Book edition');
  assert.equal($('[data-sb-badges]').getAttribute('aria-label'), 'Owned items');
  assert.equal(doc.activeElement, $('[data-sb-active-edition="ai-manual-en-v1"]'), '판본 전환 뒤 새로 그려진 활성 판본 단추에 초점 유지');
  v.dispose();
});

test('Fable 영어판 최종 F1 · F2 · F3 회귀: 같은 독자 코드 판본 교체 안내, 보유 서재 설치 단추 숫자 간격, 판본별 폴더 선택 창 제목과 Reader Pass until 날짜', async () => {
  // F1: 같은 orderId를 다른 판본으로 옮겨 연결하면 판본 교체 안내(성공 안내)를 띄운다
  const switchModel = (from, to, perk = PERK) => createModel({ api: {
    snapshot: async () => ({ ok: true, account: ALICE, mode: 'pg_live', catalog: CATALOG, owned: from ? [{ ...READER_OWNED, bookId: from, source: 'reader_code', updatesActivated: true }] : [], pendingOrders: [] }),
    claimReaderCode: async () => ({ ok: true, orderId: READER_ID, owned: { ...READER_OWNED, bookId: to, productId: to === EN ? 'ai-manual-en-12w' : 'ai-manual-12w', source: 'reader_code' }, perk }),
    readUpdates: async () => ({ ok: true, source: 'server', weeks: [WEEK_NEW] }),
  } });
  const run = async (from, to, perk) => {
    const m = switchModel(from, to, perk);
    await m.open(); await tick();
    m.go('claim');
    m.setReaderBook(to);
    m.setClaim('readerCode', 'KM12-AB34-CD56');
    assert.equal(await m.claim(), true); await tick();
    return m.scene();
  };
  const toEn = await run('ai-manual-v1', EN);
  assert.equal(toEn.notice, booksNotice('READER_SWITCHED', 'en'));
  assert.equal(toEn.notice, 'Each reader code links to one edition at a time. Switched to the English Edition while keeping your remaining updates and Solio Reader Pass.');
  assert.equal(toEn.alert, false);
  const toKo = await run(EN, 'ai-manual-v1');
  assert.equal(toKo.notice, booksNotice('READER_SWITCHED'));
  assert.equal(toKo.notice, '같은 독자 코드는 한 판본에만 연결됩니다. 선택한 판본으로 바꿨습니다. 남은 기간과 독자 특전은 그대로 유지됩니다.');
  assert.equal(toKo.alert, false);
  const same = await run('ai-manual-v1', 'ai-manual-v1');
  assert.equal(same.notice, booksNotice('READER_CLAIMED'), '같은 판본 재연결은 기존 연결 안내를 유지한다');
  assert.equal(same.alert, false);
  // A2: 특전이 꺼졌거나 만료된 채로 판본을 바꾸면 특전 유지를 말하지 않는 교체 안내를 띄운다
  for (const perk of [{ ...PERK, active: false }, { ...PERK, expiresAt: '2020-01-01T00:00:00.000Z' }]) {
    const plainEn = await run('ai-manual-v1', EN, perk);
    assert.equal(plainEn.notice, booksNotice('READER_SWITCHED_PLAIN', 'en'));
    assert.equal(plainEn.notice, 'Each reader code links to one edition at a time. Switched to the English Edition while keeping your remaining updates.');
    assert.equal(plainEn.alert, false);
    const plainKo = await run(EN, 'ai-manual-v1', perk);
    assert.equal(plainKo.notice, booksNotice('READER_SWITCHED_PLAIN'));
    assert.equal(plainKo.notice, '같은 독자 코드는 한 판본에만 연결됩니다. 선택한 판본으로 바꿨으며 남은 업데이트 기간은 그대로 유지됩니다.');
    assert.equal(plainKo.alert, false);
  }
  // A2: 만료 특전은 최초 연결과 같은 판본 재연결 모두 특전 없는 연결 안내를 띄운다
  const EXPIRED = { ...PERK, expiresAt: '2020-01-01T00:00:00.000Z' };
  for (const [from, label] of [[null, '최초 연결'], ['ai-manual-v1', '같은 판본 재연결']]) {
    const plain = await run(from, 'ai-manual-v1', EXPIRED);
    assert.equal(plain.notice, booksNotice('READER_CLAIMED_PLAIN'), `만료 특전 ${label}`);
    assert.equal(plain.alert, false);
  }

  // F2: 보유 서재 설치 단추는 tabular-nums를 풀고, 결제 단추 기본 규칙은 그대로다
  const css = source('renderer/solio-books.css');
  assert.ok(css.includes('dialog.sb[data-view="owned"] .sb-pay{font-variant-numeric:normal}'));
  assert.ok(/dialog\.sb \.sb-pay\{[^}]*font-variant-numeric:tabular-nums/.test(css), "결제 단추 기본 규칙은 tabular-nums 유지");

  // F3: installKit은 판본을 밝혀 폴더 선택을 부르고, 본체는 판본별 창 제목을 쓴다
  for (const [owned, bookId, en] of [[[OWNED], 'ai-manual-v1', false], [[EN_READER_OWNED], EN, true]]) {
    const args = [];
    const t = service({ assetsDir: ASSETS, respond: (init, url) => (url.endsWith('/library') ? libraryWith(owned) : { status: 404, body: {} }),
      chooseFolder: async (...a) => { args.push(a); return null; }, openFolder: async () => true });
    const res = await t.s.installKit(en ? { account: ALICE, bookId } : { account: ALICE });
    assert.equal(res.code, 'CANCELLED');
    assert.deepEqual(args, [[{ bookId, en }]]);
  }
  const main = source('src/main.cjs');
  assert.ok(main.includes("async function chooseInstallFolder(opts){if(!window||window.isDestroyed())return null;const en=opts?.en===true||opts?.bookId==='ai-manual-en-v1';"));
  assert.ok(main.includes("title:en?'Choose where to install the AI Workspace Kit':'AI 작업 폴더를 설치할 위치 선택'"));
  assert.equal(booksPerkLabel(PERK, 'en'), PERK_EN_LABEL);
  assert.equal(booksPerkLabel(PERK), PERK_KO_LABEL);
  const FAR = { kind: 'reader_trial', days: 30, expiresAt: '2099-01-08T12:00:00.000Z', active: true };
  assert.match(booksPerkLabel(FAR, 'en'), /^Reader Pass until Jan [89], 2099$/);
  assert.match(booksPerkLabel(FAR), /^독자 특전 ~2099\.01\.0[89]$/);
  assert.equal(booksPerkLabel({ kind: 'reader_trial', days: 30, active: true }, 'en'), 'Reader Pass 30 Days');
  assert.equal(booksPerkLabel({ kind: 'reader_trial', days: 30, active: true }), '독자 특전 30일 적용');
});
