import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { request } from 'node:http';
import { mkdtemp, readdir, rm, stat, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable, Writable } from 'node:stream';
import { createCompanyApp } from './server.mjs';
import { BOOK_KINDS as K, createBookStore as openBookStore, hashReaderCode, normalizeReaderCode } from './book-store.mjs';
import { isBookStorePath } from './book-store-routes.mjs';
import { MAX_RELEASE_BYTES } from './book-releases.mjs';

// 자체결제 열람 코드 시험은 예전 한국어 구성으로 만든 주문을 쓴다(지금은 팔지 않는 구성이라 여기서만 다시 연다).
// 여기서 만드는 것은 주문과 코드뿐이다. 열기와 내려받기 요청은 지금 설정 그대로인 회사 서버(app)가 받는다
const createBookStore = ({ env = process.env, ...options }) => openBookStore({ ...options, env: { ...env, SYNK_BOOK_SELL_RETIRED_PLANS: '1' } });
const ORIGIN = 'https://company.example.test';
const ADMIN = '/api/admin/book-orders', CODES = ADMIN + '/reader-codes', RELEASES = ADMIN + '/releases';
const OPEN = '/api/store/reader/open', DOWNLOAD = '/api/store/reader/download', FILES = '/api/store/reader/files';
const NOW = '2026-01-01T16:15:00.000Z';
const ALICE = '11111111-1111-4111-8111-111111111111', BOB = '22222222-2222-4222-8222-222222222222';
const EDITION = 'TEST-RDR2-FIX9';
const PDF = Buffer.from('%PDF-sample'), KIT = Buffer.from('PK\x03\x04sample');
const sha = data => createHash('sha256').update(data).digest('hex');
const keyed = (store, ...parts) => createHmac('sha256', store.key).update(parts.join('\0')).digest('hex');
const days = n => new Date(Date.parse(NOW) + n * 86400000).toISOString();
const changes = ['새 예제', '자료 추가'];
const hashes = { pdf: sha(PDF), kit: sha(KIT) };
const changed = text => text.slice(0, -1) + (text.endsWith('a') ? 'b' : 'a');

async function setup(t, customFiles = false) {
  const root = await mkdtemp(join(tmpdir(), 'synk-book-reader-')), dataDir = join(root, 'company');
  const directory = customFiles ? join(root, 'files') : join(dataDir, 'book-files');
  const env = { SYNK_BOOK_READER_CODE_HASHES: hashReaderCode(normalizeReaderCode(EDITION)), ...(customFiles ? { SYNK_BOOK_FILES_DIR: directory } : {}) };
  let now = NOW;
  const clock = () => now;
  const app = createCompanyApp({ dataDir, origin: ORIGIN, clock, platformUrl: ORIGIN + '/platform/', schedule: false,
    workNotificationsEnabled: false, deviceNotificationsEnabled: false, synkIdentityConfig: null, synkCustomerIdentityConfig: null,
    messengerIdentityLinks: [], messengerDriveStorage: { active: async () => null, status: async () => ({ provider: 'local' }) }, bookStoreEnv: env });
  t.after(async () => { await app.stop(); await rm(root, { recursive: true, force: true }); });
  const store = app.store, books = createBookStore({ store, env, clock });
  const user = store.createUser({ role: 'admin', name: '시험', email: 'reader-admin@example.test' });
  const csrfToken = 'fixture-csrf', cookie = 'synk_company_session=' + store.mint('session', user.id, { csrfToken }, 10);
  const admin = { origin: ORIGIN, cookie, 'x-csrf-token': csrfToken };

  // 포트를 열지 않고 실제 회사 서버의 요청 처리기에 본문과 응답 스트림을 연결한다.
  const handle = app.server.listeners('request')[0];
  async function call(method, url, { json, body, headers = {}, ip = '127.0.0.1' } = {}) {
    const req = Readable.from(body ?? (json === undefined ? [] : [Buffer.from(JSON.stringify(json))]));
    const socket = { remoteAddress: ip };
    Object.assign(req, { method, socket, url: url.replace(ORIGIN, ''), headers: { host: new URL(ORIGIN).host, 'content-type': 'application/json', ...headers } });
    const chunks = [], out = new Headers();
    const res = new Writable({ write(chunk, encoding, done) { chunks.push(chunk); done(); } });
    Object.assign(res, { req, socket, setHeader: (k, v) => out.set(k, v), getHeader: k => out.get(k),
      writeHead(status, values) { this.statusCode = status; this.headersSent = true; for (const [k, v] of Object.entries(values)) out.set(k, v); } });
    await handle(req, res);
    const bytes = Buffer.concat(chunks), text = bytes.toString();
    return { status: res.statusCode, headers: out, bytes, text, data: text && out.get('content-type')?.includes('json') ? JSON.parse(text) : null };
  }
  const post = (url, json, headers = url.startsWith(ADMIN) ? admin : {}) => call('POST', url, { json, headers });
  const put = (path, bytes, hash = sha(bytes)) => call('PUT', RELEASES + '/' + path, {
    body: [bytes.subarray(0, 2), bytes.subarray(2)], headers: { ...admin, 'x-content-sha256': hash },
  });
  async function draft(path) {
    assert.equal((await put(path + '/pdf', PDF)).status, 200);
    assert.equal((await put(path + '/kit', KIT)).status, 200);
  }
  async function publish(path, releasedOn = '2025-12-01') {
    await draft(path);
    const response = await post(RELEASES + '/' + path + '/publish', { releasedOn, changes, files: hashes });
    assert.equal(response.status, 200);
    return response.data;
  }
  return { app, store, books, user, admin, call, post, put, draft, publish, directory, setTime: iso => { now = iso; } };
}

function expectError(result, status, code) {
  assert.equal(result.status, status);
  assert.equal(result.data.error.code, code);
}

test('웹부터 연 코드는 다시 열 때 쓰지 않고 앱 연결 때에만 특전을 시작한다', async t => {
  const { books, store, post, setTime } = await setup(t);
  const { accessCode } = books.issueReaderCode({ weeks: 24 });
  const first = await post(OPEN, { code: accessCode.toLowerCase().replaceAll('-', ' ') });
  assert.equal(first.status, 200);
  const { session } = first.data;
  assert.deepEqual(first.data, { version: 1, bookId: 'ai-manual-v1', lang: 'ko', channel: 'kmong', weeks: 24,
    startedAt: NOW, updatesUntil: days(168), active: true, session, current: null, newest: null, releases: [] });
  assert.equal(books.listReaderCodes()[0].status, 'opened');
  const writes = store.generation(K.readerCodes);
  setTime(days(10));
  for (const input of [{ session }, { code: accessCode }]) assert.deepEqual((await post(OPEN, input)).data, first.data);
  assert.equal(store.generation(K.readerCodes), writes);
  const { owned, perk } = books.claimReaderCodeForAccount(ALICE, { accessCode });
  assert.deepEqual([owned.productId, owned.grantedAt, owned.updatesUntil, perk.grantedAt, perk.expiresAt], ['ai-manual-24w', days(10), days(168), days(10), days(40)]);
  assert.equal(books.listReaderCodes()[0].status, 'claimed');
  assert.equal(store.all(K.readerCodes)[0].webOpenedAt, NOW);
  setTime(days(168));
  assert.equal((await post(OPEN, { session })).data.active, false);
});

test('앱부터 연결한 코드와 옛 권한 모두 웹에서 같은 기간과 특전을 유지한다', async t => {
  const { books, store, post } = await setup(t);
  for (const legacy of [false, true]) {
    const weeks = legacy ? 24 : 52;
    const { accessCode } = books.issueReaderCode({ weeks, bookId: 'ai-manual-en-v1' });
    const claim = books.claimReaderCodeForAccount(ALICE, { accessCode }, days(-50));
    const product = 'ai-manual-en-24w';
    assert.equal(claim.owned.productId, product);
    const row = store.all(K.readerCodes).at(-1);
    assert.deepEqual([row.startedAt, row.updatesUntil, row.webOpenedAt], [days(-50), days(weeks * 7 - 50), null]);
    const until = legacy ? days(120) : days(314);
    if (legacy) {
      // 옛 권한의 날짜가 주 수로 새로 계산한 값과 달라도 그대로 이어받는다.
      const old = store.get(K.entitlements, row.entitlementId);
      store.put(K.entitlements, old.id, { ...old, productId: 'ai-manual-en-12w', updatesUntil: until });
      for (const key of ['startedAt', 'updatesUntil', 'webOpenedAt', 'orderKey']) delete row[key];
      store.put(K.readerCodes, row.id, row);
    }
    const opened = (await post(OPEN, { code: accessCode })).data;
    assert.deepEqual([opened.startedAt, opened.updatesUntil, opened.lang], [days(-50), until, 'en']);
    const latest = store.get(K.readerCodes, row.id);
    assert.deepEqual([latest.startedAt, latest.updatesUntil, latest.webOpenedAt], [days(-50), until, NOW]);
    const again = books.claimReaderCodeForAccount(ALICE, { accessCode });
    assert.deepEqual([again.owned.productId, again.owned.updatesUntil], [product, until]);
    assert.deepEqual([again.duplicate, again.perk.expiresAt, again.perk.active], [true, days(-20), false]);
  }
});

test('개인 코드 뒤 공용 코드는 중복이고 반대 순서에는 개인 권한을 준다', async t => {
  const { books } = await setup(t);
  const single = books.issueReaderCode({ weeks: 24 });
  const first = books.claimReaderCodeForAccount(ALICE, single, days(-40));
  const edition = { accessCode: EDITION };
  assert.deepEqual(books.claimReaderCodeForAccount(ALICE, edition), { ...first, duplicate: true,
    perk: { ...first.perk, active: false }, owned: { ...first.owned, perk: { ...first.perk, active: false } } });
  assert.equal(books.library(ALICE).owned.length, 1);
  books.claimReaderCodeForAccount(BOB, edition);
  assert.equal(books.claimReaderCodeForAccount(BOB, books.issueReaderCode()).duplicate, false);
  assert.equal(books.library(BOB).owned.length, 2);
  books.revokeReaderCode(single.codeId);
  assert.equal(books.claimReaderCodeForAccount(ALICE, edition).duplicate, false);
});

test('주문별 재발급과 회수는 판매처를 구분하고 원문을 저장하거나 노출하지 않는다', async t => {
  const { store, books, post, call, admin } = await setup(t);
  const order = 'Order-Example-4422', input = { order, channel: 'kmong', weeks: 24 };
  const issued = await post(CODES, input);
  assert.equal(issued.status, 201);
  const { accessCode, codeId } = issued.data;
  const same = await post(CODES, { ...input, order: '  ' + order.toLowerCase() + ' ', channel: ' KMONG ', perkDays: 9 });
  assert.deepEqual(same.data, { ...issued.data, duplicate: true });
  assert.equal(store.count(K.readerCodes), 1);
  assert.equal(store.all(K.readerCodes)[0].orderKey, keyed(store, 'book-reader-order', 'kmong', order.toUpperCase()));
  for (const diff of [{ weeks: 12 }, { bookId: 'ai-manual-en-v1' }]) expectError(await post(CODES, { ...input, ...diff }), 409, 'READER_ORDER_MISMATCH');
  for (const value of ['', '  ', 42, null, 'a'.repeat(81), 'x\ny', '\ta', 'a\u0085']) expectError(await post(CODES, { order: value }), 400, 'INVALID_INPUT');
  const opened = await post(OPEN, { code: accessCode });
  const listed = await call('GET', CODES, { headers: admin });
  const row = listed.data.codes[0];
  assert.deepEqual([row.hasOrder, row.startedAt, row.updatesUntil], [true, NOW, days(168)]);
  books.claimReaderCodeForAccount(ALICE, { accessCode });
  const other = await post(CODES, { ...input, channel: 'whop' });
  assert.notEqual(other.data.codeId, codeId);
  const revoke = () => post(CODES + '/revoke-by-order', { channel: 'kmong', order: order.toUpperCase() });
  const revoked = await revoke();
  assert.deepEqual([revoked.data.codeId, revoked.data.entitlementRevoked], [codeId, true]);
  assert.equal((await revoke()).data.duplicate, true);
  assert.equal(books.library(ALICE).owned.length, 0);
  const replacement = await post(CODES, input);
  assert.notEqual(replacement.data.codeId, codeId);
  assert.equal((await revoke()).data.codeId, replacement.data.codeId);
  assert.equal((await post(CODES, { ...input, channel: 'whop' })).data.duplicate, true);
  const output = JSON.stringify([listed.data, opened.data, revoked.data, store.all('audit'), store.all(K.readerCodes)]);
  assert.ok(!output.includes(accessCode) && !output.includes(accessCode.replaceAll('-', '')));
  assert.ok(![output, issued.text, same.text, replacement.text].join('').toUpperCase().includes(order.toUpperCase()));
  assert.ok(!listed.text.includes(store.all(K.readerCodes)[0].orderKey));
  const audited = action => store.all('audit').filter(item => item.action === action).length;
  assert.equal(audited('book-reader-code-issued'), 3);
  assert.ok(audited('book-reader-code-shown-again') >= 2, '코드 원문을 다시 보인 것도 남긴다');
});

function paid(books) {
  const { order, receiptToken } = books.createOrder({ productId: 'ai-manual-12w', paymentMethod: 'transfer', email: 'buyer@example.test', consentAccepted: true });
  const { accessCode } = books.settleOrderPaid(order.orderId, { pgProvider: 'manual', paidAmount: 39000 });
  return { accessCode, token: books.readOrder(order.orderId, receiptToken).downloads.pdf };
}

test('개인 코드만 열고 표가 틀렸을 때와 회수됐을 때를 구별한다', async t => {
  const { store, books, post } = await setup(t);
  const single = books.issueReaderCode();
  const { session } = (await post(OPEN, { code: single.accessCode })).data;
  assert.equal(session, single.codeId + '.' + keyed(store, 'book-reader-session', single.codeId));
  for (const body of [{}, { code: single.accessCode, session }, { session, other: true }, { kind: 'kit' }]) expectError(await post(OPEN, body), 400, 'INVALID_INPUT');
  expectError(await post(OPEN, { code: 'x'.repeat(2048) }), 413, 'BODY_TOO_LARGE');
  expectError(await post(DOWNLOAD, { session, kind: 'kit' }), 404, 'RELEASE_NOT_READY');
  expectError(await post(DOWNLOAD, { session, kind: 'unknown' }), 400, 'INVALID_INPUT');
  const absent = 'rc_' + '1'.repeat(24);
  for (const body of [null, [], 'x', 1]) assert.equal((await post(OPEN, body)).status, 400, '본문이 객체가 아니면 400');
  for (const value of [changed(session), session + '.', session.split('.')[0], '', null, absent + '.' + keyed(store, 'book-reader-session', absent)]) {
    expectError(await post(OPEN, { session: value }), 401, 'READER_SESSION_INVALID');
  }
  books.revokeReaderCode(single.codeId);
  for (const code of [single.accessCode, EDITION, paid(books).accessCode, 'unknown']) expectError(await post(OPEN, { code }), 404, 'READER_CODE_INVALID');
  expectError(await post(OPEN, { session }), 410, 'READER_CODE_REVOKED');
  expectError(await post(DOWNLOAD, { session, kind: 'pdf' }), 410, 'READER_CODE_REVOKED');
});

test('시작 전 판을 받고 한국 만료일까지의 판만 출시일과 숫자 순으로 보여 준다', async t => {
  const { books, post, publish, setTime, call } = await setup(t);
  await publish('ko/1.3');
  await publish('en/9.0');
  const first = (await post(OPEN, { code: books.issueReaderCode({ weeks: 1 }).accessCode })).data;
  const { session } = first;
  assert.equal(first.updatesUntil, '2026-01-08T16:15:00.000Z');
  const download = () => post(DOWNLOAD, { session, kind: 'pdf' });
  setTime(days(8));
  const early = (await download()).data;
  assert.equal(early.releaseVersion, '1.3');
  assert.equal(early.fileName, 'SYNK_AI_Vibe_Coding_Manual_v1.3.pdf');
  for (const version of ['1.10', '1.9']) await publish('ko/' + version, '2026-01-09');
  await publish('ko/1.4.1', '2026-01-10');
  assert.equal((await call('GET', early.url)).status, 200);
  setTime(days(40));
  const result = (await post(OPEN, { session })).data;
  assert.deepEqual(result.current, { version: '1.10', releasedOn: '2026-01-09', files: { pdf: { size: PDF.length }, kit: { size: KIT.length } } });
  assert.deepEqual(result.releases.map(row => row.version), ['1.10', '1.9', '1.3']);
  assert.deepEqual(result.releases[0], { version: '1.10', releasedOn: '2026-01-09', changes });
  assert.deepEqual([result.active, result.newest, (await download()).data.releaseVersion], [false, '1.4.1', '1.10']);
  assert.ok(!JSON.stringify(result).includes(sha(PDF)));
  await post(RELEASES + '/ko/1.10/withdraw', {});
  assert.equal((await download()).data.releaseVersion, '1.9');
});

test('내려받기로 처음 시작해도 한국어와 영어 파일명, 바이트, HEAD, 만료 시각이 맞는다', async t => {
  const { store, books, post, publish, call } = await setup(t, true);
  for (const [lang, bookId, pdf, kit] of [
    ['ko', 'ai-manual-v1', 'SYNK_AI_Vibe_Coding_Manual_v1.3.pdf', 'SYNK_AI_Workspace_Kit_v1.3.zip'],
    ['en', 'ai-manual-en-v1', 'SYNK_Practical_AI_Vibe_Coding_Manual_v1.3_EN.pdf', 'AI_Workspace_Kit_v1.3_EN.zip'],
  ]) {
    await publish(lang + '/1.3');
    const { codeId } = books.issueReaderCode({ bookId });
    const session = codeId + '.' + keyed(store, 'book-reader-session', codeId);
    for (const [kind, fileName, body] of [['pdf', pdf, PDF], ['kit', kit, KIT]]) {
      const { data } = await post(DOWNLOAD, { session, kind });
      const expiresAt = '2026-01-01T16:25:00.000Z';
      const payload = Buffer.from(JSON.stringify({ c: codeId, r: lang + ':1.3', k: kind, e: expiresAt })).toString('base64url');
      const url = ORIGIN + FILES + '/' + kind + '?token=' + payload + '.' + keyed(store, 'book-reader-download', payload);
      assert.deepEqual(data, { version: 1, url, fileName, size: body.length, releaseVersion: '1.3', expiresAt });
      for (const method of ['GET', 'HEAD']) {
        const result = await call(method, url);
        assert.equal(result.status, 200);
        assert.equal(result.headers.get('content-disposition'), 'attachment; filename="' + fileName + '"');
        assert.equal(result.headers.get('content-length'), String(body.length));
        assert.equal(result.headers.get('x-content-type-options'), 'nosniff');
        assert.equal(result.headers.get('referrer-policy'), 'no-referrer');
        assert.deepEqual(result.bytes, method === 'HEAD' ? Buffer.alloc(0) : body);
      }
    }
    assert.equal(books.listReaderCodes()[0].startedAt, NOW);
  }
});

function fileError(response, status) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('content-type'), 'text/plain; charset=utf-8');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(response.text.split('\n').length, 2);
  assert.match(response.text, /[가-힣].*https:\/\/synk.im\/ai\/manual\/\n[A-Z]/);
}

test('위조, 다른 종류와 언어, 주문 토큰 혼용, 만료, 코드 회수와 판 회수를 전송 전에 막는다', async t => {
  const { store, books, publish, post, call, setTime } = await setup(t);
  await publish('ko/1.3');
  await publish('en/1.3');
  const single = books.issueReaderCode();
  const { session } = (await post(OPEN, { code: single.accessCode })).data;
  const { url, expiresAt } = (await post(DOWNLOAD, { session, kind: 'pdf' })).data;
  const token = new URL(url).searchParams.get('token');
  const foreign = Buffer.from(JSON.stringify({ c: single.codeId, r: 'en:1.3', k: 'pdf', e: expiresAt })).toString('base64url');
  const wrongLang = foreign + '.' + keyed(store, 'book-reader-download', foreign);
  for (const bad of [changed(url), url.replace('/pdf?', '/kit?'), url + '&token=x', url.replace(token, wrongLang), url.replace(token, paid(books).token)]) {
    fileError(await call('GET', bad), 403);
  }
  expectError(await call('GET', '/api/store/downloads/pdf?token=' + token), 403, 'INVALID_DOWNLOAD_TOKEN');
  setTime(expiresAt);
  fileError(await call('GET', url), 403);
  const fresh = (await post(DOWNLOAD, { session, kind: 'pdf' })).data;
  books.revokeReaderCode(single.codeId);
  fileError(await call('GET', fresh.url), 410);
  const next = (await post(OPEN, { code: books.issueReaderCode().accessCode })).data;
  const kit = (await post(DOWNLOAD, { session: next.session, kind: 'kit' })).data;
  await post(RELEASES + '/ko/1.3/withdraw', {});
  fileError(await call('GET', kit.url), 404);
  expectError(await post(DOWNLOAD, { session: next.session, kind: 'kit' }), 404, 'RELEASE_NOT_READY');
});

test('디스크에 파일이 없으면 공개, 링크 발급, 발급한 링크 사용이 모두 실패한다', async t => {
  const { directory, books, publish, draft, post, call } = await setup(t);
  await publish('ko/1.3');
  await draft('ko/1.4');
  const { session } = (await post(OPEN, { code: books.issueReaderCode().accessCode })).data;
  const request = () => post(DOWNLOAD, { session, kind: 'pdf' });
  const { url } = (await request()).data;
  await unlink(join(directory, hashes.pdf));
  expectError(await request(), 404, 'RELEASE_NOT_READY');
  fileError(await call('GET', url), 404);
  assert.equal((await call('HEAD', url)).text, '');
  expectError(await post(RELEASES + '/ko/1.4/publish', { files: hashes, changes, releasedOn: '2026-01-01' }), 404, 'RELEASE_NOT_READY');
});

test('올리기는 해시, 첫 바이트, 크기, 세션을 확인하고 임시 파일을 지운다', async t => {
  const { directory, store, user, put, call, admin } = await setup(t);
  const path = 'ko/1.3/pdf';
  expectError(await put(path, PDF, 'a'.repeat(64)), 400, 'RELEASE_HASH_MISMATCH');
  for (const hash of ['../escape', hashes.pdf.toUpperCase(), 'a'.repeat(63)]) assert.equal((await put(path, PDF, hash)).status, 400);
  for (const bytes of [KIT, PDF.subarray(0, 4), Buffer.alloc(0)]) expectError(await put(path, bytes), 400, 'RELEASE_FILE_INVALID');
  expectError(await put('ko/1.3/kit', PDF), 400, 'RELEASE_FILE_INVALID');
  const upload = body => call('PUT', RELEASES + '/' + path, { body, headers: { ...admin, 'x-content-sha256': hashes.pdf } });
  async function* large() {
    yield PDF;
    const part = Buffer.alloc(1024 * 1024);
    for (let i = 0; i < MAX_RELEASE_BYTES / part.length; i++) yield part;
  }
  expectError(await upload(large()), 413, 'BODY_TOO_LARGE');
  async function* revoked() {
    yield PDF.subarray(0, 5);
    store.revokeUser(user.id);
    yield PDF.subarray(5);
  }
  expectError(await upload(revoked()), 401, 'LOGIN_REQUIRED');
  assert.deepEqual(await readdir(directory), []);
  assert.equal(store.count(K.releases), 0);
  assert.equal(store.all('audit').length, 0);
});

test('초안만 수정하고 같은 해시를 재사용하며 공개할 내용과 상태를 확인한다', async t => {
  const { put, post, call, admin, store, directory } = await setup(t);
  for (const path of ['mn/1.3', 'ko/1', 'en/v1.3', 'ko/1.2.3.4', 'en/1.0123']) assert.equal((await put(path + '/pdf', PDF)).status, 400);
  const path = 'ko/1.3', base = RELEASES + '/' + path;
  const publish = extra => post(base + '/publish', { files: hashes, releasedOn: '2026-01-01', changes, ...extra });
  await put(path + '/pdf', PDF);
  assert.equal((await publish()).status, 409);
  const before = await stat(join(directory, hashes.pdf));
  await put(path + '/pdf', PDF);
  assert.equal((await stat(join(directory, hashes.pdf))).ino, before.ino);
  await put(path + '/kit', KIT);
  assert.equal((await post(base + '/withdraw', {})).status, 409);
  for (const extra of [{ releasedOn: '2026-02-29' }, { releasedOn: '12-25' }, { releasedOn: '2026-01-03' }, { changes: [] }, { changes: [' '] },
    { changes: [1] }, { changes: ['가'.repeat(161)] }, { changes: Array(9).fill('수정') }, { files: { pdf: hashes.pdf } }]) {
    expectError(await publish(extra), 400, 'INVALID_INPUT');
  }
  expectError(await publish({ files: { ...hashes, pdf: hashes.kit } }), 409, 'RELEASE_HASH_MISMATCH');
  assert.equal((await publish()).data.duplicate, false);
  assert.equal((await publish()).data.duplicate, true);
  assert.equal((await publish({ changes: ['수정'] })).status, 409);
  expectError(await put(path + '/pdf', PDF), 409, 'RELEASE_PUBLISHED');
  const listed = await call('GET', RELEASES, { headers: admin });
  assert.equal(listed.data.releases[0].files.kit.sha256, hashes.kit);
  assert.equal(listed.data.releases[0].status, 'published');
  assert.equal((await post(base + '/withdraw', { extra: true })).status, 400);
  assert.equal((await post(base + '/withdraw', {})).data.release.status, 'withdrawn');
  assert.equal((await publish()).status, 409);
  expectError(await put(path + '/kit', KIT), 409, 'RELEASE_PUBLISHED');
  assert.deepEqual((await readdir(directory)).sort(), Object.values(hashes).sort());
  const actions = store.all('audit').map(row => row.action);
  for (const action of ['book-releases-listed', 'book-release-published', 'book-release-withdrawn']) assert.equal(actions.filter(value => value === action).length, 1);
  assert.ok(actions.includes('book-release-uploaded'));
});

test('파일을 받는 중 공개되면 늦은 업로드로 판을 덮지 않는다', async t => {
  const { draft, post, call, admin, directory, store } = await setup(t);
  await draft('ko/1.3');
  const base = RELEASES + '/ko/1.3', replacement = Buffer.from('%PDF-replacement');
  async function* body() {
    yield replacement.subarray(0, 5);
    const published = await post(base + '/publish', { files: hashes, releasedOn: '2026-01-01', changes });
    assert.equal(published.status, 200);
    yield replacement.subarray(5);
  }
  const result = await call('PUT', base + '/pdf', { headers: { ...admin, 'x-content-sha256': sha(replacement) }, body: body() });
  expectError(result, 409, 'RELEASE_PUBLISHED');
  assert.equal(store.get(K.releases, 'ko:1.3').files.pdf.sha256, hashes.pdf);
  assert.deepEqual((await readdir(directory)).sort(), Object.values(hashes).sort());
});

test('큰 파일을 올리다 거절돼도 연결 끊김이 아니라 거절 답을 받는다', async t => {
  const { app } = await setup(t), big = Buffer.alloc(20 * 1024 * 1024, 1);
  await new Promise(done => app.server.listen(0, '127.0.0.1', done));
  const send = () => new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: app.server.address().port, method: 'PUT', path: RELEASES + '/ko/1.3/pdf',
      headers: { host: new URL(ORIGIN).host, 'content-length': big.length } }, res => {
      const chunks = []; res.on('data', chunk => chunks.push(chunk)); res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(Buffer.concat(chunks)) }));
    });
    req.on('error', reject); Readable.from([big]).pipe(req);
  });
  for (let n = 0; n < 5; n++) expectError(await send(), 401, 'LOGIN_REQUIRED');
});

test('거절한 올리기가 끝나지 않아도 5초 뒤에는 답하고 닫는다', async t => {
  const { call } = await setup(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let release; const held = new Promise(done => { release = done; });
  async function* endless() { yield PDF; await held; }
  let result; const pending = call('PUT', RELEASES + '/ko/1.3/pdf', { body: endless() }).then(value => { result = value; });
  for (let n = 0; n < 20; n++) await new Promise(setImmediate);
  t.mock.timers.tick(4999); for (let n = 0; n < 20; n++) await new Promise(setImmediate);
  assert.equal(result, undefined);
  t.mock.timers.tick(1); await pending; release();
  expectError(result, 401, 'LOGIN_REQUIRED');
  assert.equal(result.headers.get('connection'), 'close');
});

test('분당 주소별 코드 입력 10회와 표 사용 60회는 별도로 센다', async t => {
  const { books, post, call, setTime } = await setup(t);
  const code = books.issueReaderCode().accessCode;
  const { session } = (await post(OPEN, { code })).data;
  for (let n = 1; n < 10; n++) assert.equal((await post(OPEN, { code })).status, 200);
  expectError(await post(OPEN, { code }), 429, 'RATE_LIMITED');
  for (let n = 0; n < 59; n++) assert.equal((await post(OPEN, { session })).status, 200);
  const download = () => post(DOWNLOAD, { session, kind: 'pdf' });
  expectError(await download(), 404, 'RELEASE_NOT_READY');
  expectError(await download(), 429, 'RATE_LIMITED');
  expectError(await post(OPEN, { session }), 429, 'RATE_LIMITED');
  assert.equal((await call('POST', OPEN, { json: { code }, ip: '127.0.0.2' })).status, 200);
  setTime(new Date(Date.parse(NOW) + 60000).toISOString());
  for (const body of [{ code }, { session }]) assert.equal((await post(OPEN, body)).status, 200);
});

test('웹북 공개 길에만 CORS를 붙이고 관리자 로그인, 출처와 CSRF를 확인한다', async t => {
  const { call, post, admin } = await setup(t);
  for (const path of [OPEN, DOWNLOAD, FILES + '/pdf', FILES + '/kit']) {
    assert.ok(isBookStorePath(path));
    const result = await call('OPTIONS', path, { headers: { origin: 'https://synk.im' } });
    assert.equal(result.status, 204);
    assert.equal(result.headers.get('access-control-allow-origin'), 'https://synk.im');
    assert.equal((await call('OPTIONS', path, { headers: { origin: 'https://elsewhere.example' } })).status, 403);
  }
  for (const path of [CODES, RELEASES]) {
    assert.equal((await call('GET', path)).status, 401);
    const response = await call('GET', path, { headers: { ...admin, origin: 'https://synk.im' } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
  }
  for (const path of [CODES + '/revoke-by-order', RELEASES + '/ko/1.3/publish', RELEASES + '/ko/1.3/withdraw']) {
    expectError(await post(path, {}, { ...admin, origin: 'https://synk.im' }), 403, 'CSRF_REJECTED');
    expectError(await post(path, {}, { ...admin, 'x-csrf-token': 'bad' }), 403, 'CSRF_REJECTED');
  }
  const refused = await call('PUT', RELEASES + '/ko/1.3/pdf', { body: [PDF] });
  expectError(refused, 401, 'LOGIN_REQUIRED');
  assert.equal(refused.headers.get('connection'), 'close', '거절한 올리기는 끝없이 받지 않는다');
});
