import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { format } from 'node:util';
import { Store } from './store.mjs';
import { createCompanyApp } from './server.mjs';
import { createWebsiteInquiryService } from './website-inquiry-service.mjs';
import { createNativeBearerIdentity, NATIVE_ENTRY_IDENTITY } from './entry-destinations.mjs';
import { createSolioFeedback, solioFeedbackClassification, solioFeedbackDigest, solioFeedbackNumber, solioFeedbackRowId, solioFeedbackShot, SOLIO_FEEDBACK_LIMITS, SOLIO_FEEDBACK_PATH, SOLIO_FEEDBACK_SHOTS, SOLIO_FEEDBACK_SHOT_SIZES } from './solio-feedback.mjs';

// 자료는 모두 지어낸 것이다
const ALICE = '11111111-1111-4111-8111-111111111111', BOB = '22222222-2222-4222-8222-222222222222';
const TEXT = '원클릭을 누르면 글이 겹쳐 보여요. 지어낸 시험 글 가나다.';
const R1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', R2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const input = (patch = {}) => ({ requestId: R1, kind: 'bug', text: TEXT, appVersion: '0.5.23', ...patch });
const admin = { id: 'admin', role: 'admin', name: '합성 관리자', active: true };
// 앱 본체가 다시 그려 보내는 JPG의 꼴(시작 FFD8FF, 끝 FFD9)만 갖춘 합성 바이트
const jpeg = (size = 2048, fill = 7) => { const b = Buffer.alloc(size, fill); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; b[size - 2] = 0xff; b[size - 1] = 0xd9; return b; };

function plainReader() {
  const calls = [];
  return { calls, configured: () => true, verify: async () => ({ connected: true, verifiedAt: '2026-12-02T00:00:00.000Z' }),
    readPage: async () => ({ items: [], nextPageToken: null, questionMap: {} }), responseState: async value => { calls.push(value); return 'present'; } };
}
async function service(t) {
  const directory = await mkdtemp(join(tmpdir(), 'synk-solio-feedback-')), store = new Store(directory);
  store.put('users', admin.id, admin);
  store.put('users', 'member', { id: 'member', role: 'member', name: '합성 직원', active: true });
  const reader = plainReader(), tasks = { created: 0, options: () => ({ channels: [] }), create() { this.created++; }, find: () => null, get: () => null, remove: () => null };
  const f = { store, reader, tasks, at: '2026-12-02T03:00:00.000Z' };
  f.make = () => createWebsiteInquiryService({ store, reader, tasks, clock: () => f.at, walRetryMs: [] });
  f.inquiries = f.make();
  f.restart = async () => { await f.inquiries.close(); f.inquiries = f.make(); };
  t.after(async () => { await f.inquiries.close(); store.close(); assert.equal(dirname(resolve(directory)), resolve(tmpdir())); await rm(directory, { recursive: true, force: true }); });
  f.receive = (value = {}) => f.inquiries.receiveSolio({ account: ALICE, ...input(), ...value });
  f.rows = () => store.all('websiteInquiries');
  f.stop = async () => { await f.inquiries.close(); };
  return f;
}
function route({ identity, receive = () => ({ receipt: { no: 'ABCDEF01', at: '2026-12-02T03:00:00.000Z' }, duplicate: false }), body = null, stopping = () => false, limits } = {}) {
  let reads = 0;
  const seen = [];
  const handler = createSolioFeedback({ receive: value => { seen.push(value); return receive(value); }, identity: identity || (async () => ALICE),
    body: async (req, options) => { reads++; return body ? body(req, options) : req.payload; }, send: (res, status, value) => { res.status = status; res.value = value; res.writableEnded = true; },
    stopping, clientAddress: () => '127.0.0.1', ...(limits ? { limits } : {}) });
  const call = async (payload, { method = 'POST', headers = {}, path = SOLIO_FEEDBACK_PATH } = {}) => {
    const req = { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t', ...headers }, payload };
    const res = Object.assign(new EventEmitter(), { headersSent: false, writableEnded: false });
    const handled = await handler(req, res, new URL('https://workspace.synk.im' + path));
    return { handled, status: res.status, ...res.value };
  };
  return { call, seen, reads: () => reads };
}

test('로그인하지 않은 부르기는 본문을 읽지 않고 401로 끝난다(실제 Bearer 확인)', async () => {
  const s = route({ identity: createNativeBearerIdentity({ customerConfig: null }) });
  const r = await s.call(input(), { headers: { authorization: undefined } });
  assert.equal(r.status, 401);
  assert.deepEqual(r.error, { code: 'AUTH_REQUIRED', retryable: false });
  assert.equal(s.reads(), 0);
  assert.equal(s.seen.length, 0);
});

test('다른 길은 다루지 않고, POST와 JSON 말고는 받지 않는다', async () => {
  const s = route();
  assert.equal((await s.call(input(), { path: '/api/native/solio/other' })).handled, false);
  assert.equal((await s.call(input(), { method: 'GET' })).status, 405);
  assert.equal((await s.call(input(), { path: SOLIO_FEEDBACK_PATH + '?account=' + BOB })).status, 400);
  assert.equal((await s.call(input(), { headers: { 'content-type': 'text/plain' } })).status, 400);
  assert.equal(s.seen.length, 0);
});

test('계정은 본문이 아니라 로그인에서 온다. 본문에 남의 계정 값이 있으면 받지 않는다', async () => {
  const s = route({ identity: async () => ALICE.toUpperCase() });
  for (const extra of [{ accountId: BOB }, { account: BOB }, { synk_user_id: BOB }, { email: 'a@example.test' }, { log: 'x' }]) {
    const r = await s.call({ ...input(), ...extra });
    assert.equal(r.status, 400, JSON.stringify(extra));
    assert.equal(r.error.code, 'INVALID_INPUT');
  }
  assert.equal(s.seen.length, 0);
  assert.equal((await s.call(input())).status, 200);
  assert.deepEqual(s.seen, [{ account: ALICE, requestId: R1, kind: 'bug', text: TEXT, appVersion: '0.5.23' }]);
});

test('칸의 꼴: 종류 · 번호 · 앱 판 · 글이 맞아야 한다', async () => {
  const s = route();
  for (const bad of [null, [], 'x', {}, input({ requestId: 'nope' }), input({ kind: 'other' }), input({ kind: 'toString' }), input({ appVersion: 'C:\\Users\\a' }), input({ appVersion: '' }),
    input({ text: '' }), input({ text: ' \n\t ' }), input({ text: 5 }), input({ text: '가\u0000나' }), input({ text: 'a\u007fb' }), { requestId: R1, kind: 'bug', text: TEXT }]) {
    const r = await s.call(bad);
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
  assert.equal(s.seen.length, 0);
  assert.equal((await s.call(input({ text: '가'.repeat(2000) }))).status, 200);
  const long = await s.call(input({ text: '가'.repeat(2001) }));
  assert.equal(long.status, 413);
  assert.equal(long.error.code, 'TEXT_TOO_LONG');
  await s.call(input({ text: '  첫 줄\r\n둘째 줄  ' }));
  assert.equal(s.seen.at(-1).text, '첫 줄\n둘째 줄');
});

test('본문 크기를 넘기면 413, 읽지 못하면 400, 주소마다 분당 30번까지다', async () => {
  const sizes = [];
  const big = route({ body: (req, options) => { sizes.push(options); throw Object.assign(new Error('big'), { status: 413 }); } });
  assert.equal((await big.call({})).error.code, 'TEXT_TOO_LONG');
  assert.deepEqual(sizes[0], { maxBytes: 3700000, maxChars: 3700000 }, '사진 세 장과 글이 함께 들어가는 크기(12-18)');
  const broken = route({ body: () => { throw new Error('utf8'); } });
  assert.equal((await broken.call({})).status, 400);
  const s = route();
  for (let i = 0; i < 30; i++) assert.equal((await s.call(input())).status, 200);
  const r = await s.call(input());
  assert.equal(r.status, 429);
  assert.equal(r.error.code, 'RATE_LIMITED');
});

test('서버가 멈추는 중이거나 저장하지 못하면 다시 보낼 수 있는 503이고, 까닭의 글은 답에 싣지 않는다', async () => {
  const stopped = route({ stopping: () => true });
  assert.deepEqual((await stopped.call(input())).error, { code: 'TEMPORARY_UNAVAILABLE', retryable: true });
  // 본문을 읽는 사이 멈추기 시작해도 쓰지 않는다
  let stop = false;
  const late = route({ body: req => { stop = true; return req.payload; }, stopping: () => stop });
  assert.equal((await late.call(input())).status, 503);
  assert.equal(late.seen.length, 0);
  const full = route({ receive: () => { throw new Error('SQLITE_FULL ' + TEXT); } });
  const r = await full.call(input());
  assert.equal(r.status, 503);
  assert.doesNotMatch(JSON.stringify(r), /SQLITE|가나다/);
});

test('받은 글은 홈페이지 문의 접수함의 새 줄이 되고, 글과 계정은 암호화한 칸 안에만 있다', async t => {
  const f = await service(t);
  const before = f.store.db.prepare("SELECT name FROM sqlite_master ORDER BY name").all();
  const r = f.receive();
  const id = solioFeedbackRowId(ALICE, R1);
  assert.deepEqual(r, { receipt: { no: solioFeedbackNumber(id), at: f.at }, duplicate: false });
  const raw = f.store.db.prepare("SELECT body FROM documents WHERE kind='websiteInquiries'").all().map(row => row.body).join('');
  assert.doesNotMatch(raw, /가나다|원클릭|11111111-1111/);
  const item = f.inquiries.workspace(admin).items[0];
  assert.equal(item.id, id);
  assert.equal(item.source, 'solio-app');
  assert.equal(item.message, TEXT);
  assert.equal(item.accountId, ALICE);
  assert.equal(item.appVersion, '0.5.23');
  assert.equal(item.receiptNo, r.receipt.no);
  assert.equal(item.email, '');
  assert.equal(item.status, 'new');
  assert.equal(item.classification.label, '솔리오 고장');
  assert.equal(item.task, null);
  // 자동으로 붙는 것은 앱 판과 계정뿐이다
  assert.deepEqual(Object.keys(f.store.decrypt(f.store.get('websiteInquiries', id).payload)).sort(), ['accountId', 'appVersion', 'createdAt', 'email', 'kind', 'message', 'receiptNo', 'source', 'submittedAt', 'type']);
  assert.deepEqual(f.store.db.prepare("SELECT name FROM sqlite_master ORDER BY name").all(), before, '새 표와 색인이 없다');
  // 직원은 볼 수 없다
  assert.throws(() => f.inquiries.workspace(f.store.get('users', 'member')), error => error.status === 403);
});

test('같은 번호를 다시 보내면 한 줄뿐이고 처음 영수증이 온다. 같은 번호에 다른 글이면 거절한다', async t => {
  const f = await service(t);
  const first = f.receive();
  f.at = '2026-12-02T03:05:00.000Z';
  assert.deepEqual(f.receive(), { receipt: first.receipt, duplicate: true });
  assert.equal(f.rows().length, 1);
  assert.throws(() => f.receive({ text: '다른 글' }), error => error.status === 409 && error.code === 'CONFLICT');
  assert.throws(() => f.receive({ kind: 'idea' }), error => error.status === 409);
  // 이틀 뒤 같은 번호를 다시 보내도 마찬가지다
  f.at = '2026-12-04T03:05:00.000Z';
  assert.deepEqual(f.receive(), { receipt: first.receipt, duplicate: true });
  // 관리자가 상태를 바꾸고 닫은 뒤에도 마찬가지다
  let item = f.inquiries.workspace(admin).items[0];
  f.inquiries.update(admin, item.id, { revision: item.revision, status: 'closed' });
  assert.equal(f.receive().duplicate, true);
  assert.equal(f.rows().length, 1);
});

test('같은 글을 새 번호로 다시 보내도 24시간 안에는 새로 저장하지 않는다. 계정이 다르면 다른 글이다', async t => {
  const f = await service(t);
  const first = f.receive();
  assert.deepEqual(f.receive({ requestId: R2 }), { receipt: first.receipt, duplicate: true });
  assert.equal(f.receive({ requestId: randomUUID(), kind: 'idea' }).duplicate, false);
  assert.equal(f.receive({ account: BOB }).duplicate, false);
  assert.equal(f.rows().length, 3);
  // 남의 번호를 그대로 보내도 남의 줄에 닿지 않는다
  assert.notEqual(solioFeedbackRowId(ALICE, R1), solioFeedbackRowId(BOB, R1));
  // 하루가 지나면 같은 글도 새로 받는다
  f.at = '2026-12-03T03:00:00.001Z';
  assert.equal(f.receive({ requestId: randomUUID() }).duplicate, false);
  assert.equal(f.rows().length, 4);
});

test('계정마다 24시간에 열 번까지다. 다시 보낸 것은 세지 않고, 다른 계정에는 닿지 않는다', async t => {
  const f = await service(t);
  for (let i = 0; i < 10; i++) { f.at = new Date(Date.parse('2026-12-02T03:00:00.000Z') + i * 60000).toISOString(); assert.equal(f.receive({ requestId: randomUUID(), text: '글 ' + i }).duplicate, false); }
  assert.throws(() => f.receive({ requestId: randomUUID(), text: '열한 번째' }), error => error.status === 429 && error.code === 'DAILY_LIMIT');
  assert.equal(f.receive({ requestId: randomUUID(), text: '글 3' }).duplicate, true, '이미 받은 글의 다시 보내기는 막지 않는다');
  assert.equal(f.receive({ account: BOB, requestId: randomUUID(), text: '글' }).duplicate, false);
  await f.restart();
  assert.throws(() => f.receive({ requestId: randomUUID(), text: '열한 번째' }), error => error.code === 'DAILY_LIMIT', '서버가 다시 떠도 센다');
  f.at = '2026-12-03T03:00:30.000Z';
  assert.equal(f.receive({ requestId: randomUUID(), text: '열한 번째' }).duplicate, false, '첫 글에서 하루가 지나면 한 번 더 보낼 수 있다');
  assert.throws(() => f.receive({ requestId: randomUUID(), text: '열두 번째' }), error => error.code === 'DAILY_LIMIT');
});

test('새 번호로 온 같은 글은 앞 줄에 이어 둔다. 하루가 지나거나 관리자가 지워도 그 번호로 다시 저장되지 않는다(GA1)', async t => {
  const f = await service(t);
  const first = f.receive();
  assert.equal(f.receive({ requestId: R2 }).duplicate, true);
  // 첫 글에서 하루가 지나 같은 번호(R2)를 다시 보내도 한 줄이다
  f.at = '2026-12-04T03:00:00.000Z';
  assert.deepEqual(f.receive({ requestId: R2 }), { receipt: first.receipt, duplicate: true });
  assert.throws(() => f.receive({ requestId: R2, text: '다른 글' }), error => error.status === 409);
  assert.equal(f.rows().length, 1);
  // 관리자가 닫아도 이어 둔 번호는 남는다
  let item = f.inquiries.workspace(admin).items[0];
  item = f.inquiries.update(admin, item.id, { revision: item.revision, status: 'closed' }).item;
  assert.equal(f.receive({ requestId: R2 }).duplicate, true);
  const check = await f.inquiries.checkErase(admin, item.id, { revision: item.revision });
  f.inquiries.erase(admin, item.id, { revision: item.revision, token: check.erasure.token });
  assert.deepEqual(f.receive({ requestId: R2 }), { receipt: { no: first.receipt.no }, duplicate: true });
  assert.deepEqual(f.receive({ requestId: R2, text: '다른 글' }), { receipt: { no: first.receipt.no }, duplicate: true });
  assert.equal(f.rows().length, 0);
});

test('같은 글을 새 번호로 끝없이 보내면 이어 두는 번호가 스무 개에서 멈춘다', async t => {
  const f = await service(t);
  f.receive();
  for (let i = 0; i < 20; i++) assert.equal(f.receive({ requestId: randomUUID() }).duplicate, true);
  assert.throws(() => f.receive({ requestId: randomUUID() }), error => error.code === 'DAILY_LIMIT');
  assert.equal(f.rows()[0].aliases.length, 20);
});

test('관리자가 글을 지워도 하루 횟수는 줄지 않고, 횟수 기록은 하루가 지나면 지워진다(GA2)', async t => {
  const f = await service(t);
  for (let i = 0; i < 10; i++) f.receive({ requestId: randomUUID(), text: '글 ' + i });
  const item = f.inquiries.workspace(admin).items[0];
  const check = await f.inquiries.checkErase(admin, item.id, { revision: item.revision });
  f.inquiries.erase(admin, item.id, { revision: item.revision, token: check.erasure.token });
  assert.throws(() => f.receive({ requestId: randomUUID(), text: '열한 번째' }), error => error.code === 'DAILY_LIMIT');
  assert.equal(f.store.count('solioFeedbackSends'), 1);
  assert.doesNotMatch(JSON.stringify(f.store.all('solioFeedbackSends')), /11111111-1111|글 [0-9]/);
  f.at = '2026-12-03T03:00:00.001Z';
  assert.equal(f.receive({ account: BOB, requestId: randomUUID(), text: '다른 사람 글' }).duplicate, false);
  assert.equal(f.store.count('solioFeedbackSends'), 1, '하루가 지난 다른 계정의 횟수 기록은 남지 않는다');
  // 새 글이 없어도 주기로 돌 때 지운다. 하루가 지난 때만 하나씩 빠진다
  f.at = '2026-12-03T23:00:00.000Z';
  f.receive({ account: BOB, requestId: randomUUID(), text: '둘째 글' });
  f.at = '2026-12-04T04:00:00.000Z';
  await f.inquiries.tick();
  assert.deepEqual(f.store.all('solioFeedbackSends').map(row => row.times), [['2026-12-03T23:00:00.000Z']]);
  f.at = '2026-12-05T00:00:00.000Z';
  await f.inquiries.tick();
  assert.equal(f.store.count('solioFeedbackSends'), 0);
});

test('접수함이 다 차면 503 FULL이고, 관리자가 지우면 다시 받는다', async t => {
  const f = await service(t);
  f.receive();
  const row = f.rows()[0];
  for (let i = 0; i < 999; i++) f.store.put('websiteInquiries', 'filler-' + i, { ...row, id: 'filler-' + i, sender: 'other', digest: 'x' + i });
  assert.throws(() => f.receive({ requestId: R2, text: '넘친 글' }), error => error.status === 503 && error.code === 'FULL');
  assert.equal(f.receive().duplicate, true, '이미 받은 글의 다시 보내기는 된다');
  f.store.remove('websiteInquiries', 'filler-0');
  assert.equal(f.receive({ requestId: R2, text: '넘친 글' }).duplicate, false);
});

test('지우면 글이 남지 않고, 같은 번호로 다시 와도 되살아나지 않는다. Google에는 묻지 않는다', async t => {
  const f = await service(t);
  f.receive();
  const item = f.inquiries.workspace(admin).items[0];
  const check = await f.inquiries.checkErase(admin, item.id, { revision: item.revision });
  assert.equal(check.erasure.google, 'none');
  assert.equal(check.erasure.task, null);
  assert.equal(f.reader.calls.length, 0);
  const done = f.inquiries.erase(admin, item.id, { revision: item.revision, token: check.erasure.token });
  assert.equal(done.erased.task, 'none');
  assert.equal(f.rows().length, 0);
  assert.deepEqual(f.receive(), { receipt: { no: solioFeedbackNumber(item.id) }, duplicate: true });
  assert.equal(f.rows().length, 0);
  assert.equal(f.receive({ requestId: R2 }).duplicate, false, '새 번호의 글은 지운 글과 같아도 새로 받는다');
});

test('영업 집계 · 관심 등록 · 할 일에 들어가지 않고, 닫을 때 용도를 묻지 않는다', async t => {
  const f = await service(t);
  f.receive();
  f.receive({ account: BOB, kind: 'question', text: '제 개인정보를 삭제해 주세요.' });
  f.receive({ requestId: R2, kind: 'idea', text: '[SYNK 기능 점검 · 실제 문의 아님] 지어낸 글' });
  const period = new URLSearchParams({ start: '2026-12-01', end: '2026-12-02' });
  const funnel = () => f.inquiries.funnel(admin, period);
  assert.equal(funnel().용도확인대기, 0);
  assert.deepEqual(funnel().채널별, []);
  const items = f.inquiries.workspace(admin).items;
  assert.equal(items.length, 3);
  for (const item of items) {
    assert.equal(item.salesPurpose, null);
    assert.equal(item.salesOutcome, null);
    assert.equal(item.registration, null);
    assert.equal(item.classification.category, 'solio', '글 내용이 개인정보 요청이나 기능 점검처럼 보여도 분류는 솔리오다');
    assert.equal(item.classification.isTest, false);
    assert.equal(item.replyDraft, '');
    assert.throws(() => f.inquiries.sales(admin, item.id, { revision: item.revision, decision: 'product' }, {}, true), error => error.status === 404);
  }
  const rights = items.find(item => item.accountId === BOB);
  assert.equal(rights.classification.reviewNeeded, true);
  assert.match(rights.classification.nextAction, /원문을 먼저 읽고/);
  // 옛 화면을 열어 둔 탭은 빈 초안을 함께 보낸다. 그래도 「초안 고침」으로 남지 않는다
  for (const item of items) { const saved = f.inquiries.update(admin, item.id, { revision: item.revision, status: 'closed', replyDraft: '' }).item; assert.equal(saved.status, 'closed'); assert.equal(saved.draftEdited, false); }
  assert.equal(funnel().용도확인대기, 0);
  assert.deepEqual(funnel().채널별, []);
  await f.restart();
  const again = f.inquiries.workspace(admin).items;
  assert.ok(again.every(item => item.status === 'closed' && item.classification.category === 'solio' && item.message));
  const reopened = f.inquiries.update(admin, again[0].id, { revision: again[0].revision, status: 'reviewing' }).item;
  assert.equal(f.inquiries.update(admin, reopened.id, { revision: reopened.revision, status: 'closed' }).item.status, 'closed');
  assert.equal(f.tasks.created, 0);
});

test('Google 수집이 돌아도 솔리오 줄과 할 일은 그대로다. 멈추는 중에는 받지 않는다', async t => {
  const f = await service(t);
  f.receive();
  const before = JSON.stringify(f.rows());
  f.store.put('settings', 'websiteInquiryConfig', { enabled: true, actorId: 'admin', intervalMinutes: 5, revision: 1 });
  f.tasks.options = () => ({ channels: [{ id: 'self', kind: 'self', companyUserIds: ['admin'], taskAssignees: [{ id: 't', companyUserId: 'admin' }] }] });
  await f.inquiries.tick({ force: true });
  assert.equal(JSON.stringify(f.rows()), before);
  assert.equal(f.tasks.created, 0);
  await f.stop();
  assert.throws(() => f.receive({ requestId: R2, text: '늦은 글' }), error => error.status === 503);
});

test('종류마다 관리자에게 보일 글이 있다', () => {
  for (const kind of ['idea', 'bug', 'question']) {
    const c = solioFeedbackClassification(kind);
    assert.equal(c.category, 'solio');
    assert.ok(c.label.startsWith('솔리오 ') && c.reason && c.nextAction.endsWith('요.'));
  }
});

test('실제 회사 서버: 로그인 토큰의 계정으로만 저장되고, 동시에 두 번 보내도 한 줄이다. 화면 사진은 관리자만 한 장씩 읽는다', async t => {
  const origin = 'https://company.example.test', issuer = NATIVE_ENTRY_IDENTITY.issuer, sessionId = '33333333-3333-4333-8333-333333333333', subject = '44444444-4444-4444-8444-444444444444';
  const config = { issuer, accountApiUrl: issuer + '/functions/v1/synk-account', publishableKey: 'sb_publishable_synthetic_fixture', clientId: 'customer-browser-fixture', redirectUri: origin + '/api/customer/synk-id/callback' };
  const directory = await mkdtemp(join(tmpdir(), 'synk-solio-feedback-http-')), stamp = Date.now();
  const token = (owner, extra = {}) => 'synthetic.' + Buffer.from(JSON.stringify({ iss: issuer + '/auth/v1', client_id: NATIVE_ENTRY_IDENTITY.clientId, sub: subject, session_id: sessionId,
    iat: Math.floor(stamp / 1000) - 1, exp: Math.floor(stamp / 1000) + 3600, fixtureOwner: owner, ...extra })).toString('base64url') + '.fixture';
  const identityFetch = async (url, init) => {
    const access = init.headers.Authorization.slice(7);
    if (!access.endsWith('.fixture')) return new Response(null, { status: 401 });
    const claims = JSON.parse(Buffer.from(access.split('.')[1], 'base64url'));
    return Response.json({ ok: true, account: { synk_user_id: claims.fixtureOwner, status: claims.fixtureStatus || 'active' }, sessions: [{ id: sessionId, current: true, revoked: false, product: 'platform' }] });
  };
  const app = createCompanyApp({ dataDir: directory, messengerDataDir: join(directory, 'messenger'), port: 0, host: '127.0.0.1', origin, allowTestHost: true, platformUrl: origin + '/platform/', schedule: false,
    workNotificationsEnabled: false, deviceNotificationsEnabled: false, synkIdentityConfig: null, synkCustomerIdentityConfig: config, synkCustomerIdentityFetch: identityFetch, synkEntryIdentityFetch: identityFetch,
    messengerIdentityLinks: [], messengerDriveStorage: { active: async () => null, status: async () => ({ provider: 'local' }) }, websiteInquiryReader: plainReader() });
  t.after(async () => { await app.stop(); assert.ok(basename(directory).startsWith('synk-solio-feedback-http-')); await rm(directory, { recursive: true, force: true }); });
  const address = await app.start(), base = 'http://127.0.0.1:' + address.port;
  const logged = [];
  const real = {};
  for (const name of ['log', 'info', 'warn', 'error']) { real[name] = console[name]; console[name] = (...args) => { logged.push(format(...args)); }; }
  t.after(() => Object.assign(console, real));
  const post = async (payload, { bearer = token(ALICE), raw, headers = {} } = {}) => {
    const response = await fetch(base + SOLIO_FEEDBACK_PATH, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}), ...headers }, body: raw ?? JSON.stringify(payload) });
    return { status: response.status, data: await response.json(), headers: response.headers };
  };
  const rows = () => app.store.all('websiteInquiries');
  // 로그인 없음 · 잘못된 토큰 · 다른 앱 토큰 · 멈춘 계정
  assert.equal((await post(input(), { bearer: null })).status, 401);
  assert.equal((await post(input(), { bearer: 'stolen' })).status, 401);
  assert.equal((await post(input(), { bearer: token(ALICE, { client_id: 'someone-else' }) })).data.error.code, 'CLIENT_FORBIDDEN');
  assert.equal((await post(input(), { bearer: token(ALICE, { fixtureStatus: 'disabled' }) })).data.error.code, 'ACCOUNT_UNAVAILABLE');
  assert.equal((await post(input(), { bearer: null, headers: { Cookie: 'synk_company_session=x' } })).status, 401);
  // 본문의 남의 계정, 너무 큰 본문, 깨진 본문
  assert.equal((await post({ ...input(), accountId: BOB })).status, 400);
  assert.equal((await post(null, { raw: JSON.stringify(input({ text: '가'.repeat(6000) })) })).data.error.code, 'TEXT_TOO_LONG');
  assert.equal((await post(null, { raw: '{' })).status, 400);
  assert.equal(rows().length, 0);
  // 동시에 두 번
  const two = await Promise.all([post(input()), post(input())]);
  assert.deepEqual(two.map(r => r.status), [200, 200]);
  assert.deepEqual(two.map(r => r.data.duplicate).sort(), [false, true]);
  assert.equal(two[0].data.receipt.no, two[1].data.receipt.no);
  assert.equal(two[0].data.version, 1);
  assert.equal(two[0].headers.get('set-cookie'), null);
  assert.equal(rows().length, 1);
  assert.equal(app.store.decrypt(rows()[0].payload).accountId, ALICE);
  // 남의 번호를 알아도 남의 줄에 닿지 않고 내 줄이 생긴다
  assert.equal((await post(input(), { bearer: token(BOB) })).data.duplicate, false);
  assert.equal(rows().length, 2);
  // 작업실 「문의 접수」에서 관리자만 본다
  const user = app.store.createUser({ name: '합성 관리자', email: 'admin@feedback.example.test', role: 'admin' }), staff = app.store.createUser({ name: '합성 직원', email: 'member@feedback.example.test', role: 'member' });
  const view = async who => fetch(base + '/api/website-inquiries', { headers: { Cookie: 'synk_company_session=' + app.store.mint('session', who.id, { csrfToken: 'x' }, 10) } });
  const seen = await (await view(user)).json();
  assert.equal(seen.items.length, 2);
  assert.ok(seen.items.every(item => item.classification.label === '솔리오 고장' && item.message === TEXT));
  assert.equal((await view(staff)).status, 403);
  // 화면 사진: 세 장(한 장 900,000바이트)도 한 번에 들어가고, 관리자만 한 장씩 JPG로 읽는다. 목록에는 장수와 크기만 있다
  const big = [jpeg(900000, 1), jpeg(900000, 2), jpeg(4096, 3)];
  const withShots = await post(input({ requestId: R2, text: '사진과 함께 보내는 합성 글', shots: big.map(b => b.toString('base64')) }));
  assert.equal(withShots.status, 200);
  const listed = (await (await view(user)).json()).items.find(item => item.receiptNo === withShots.data.receipt.no);
  assert.deepEqual(listed.shots, [{ n: 0, bytes: 900000 }, { n: 1, bytes: 900000 }, { n: 2, bytes: 4096 }]);
  const picture = async (who, n, id = listed.id) => fetch(base + '/api/website-inquiries/' + id + '/shots/' + n, { headers: { Cookie: 'synk_company_session=' + app.store.mint('session', who.id, { csrfToken: 'x' }, 10) } });
  const first = await picture(user, 0);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('content-type'), 'image/jpeg');
  assert.equal(first.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(first.headers.get('cache-control'), 'no-store');
  assert.ok(Buffer.from(await first.arrayBuffer()).equals(big[0]));
  assert.ok(Buffer.from(await (await picture(user, 2)).arrayBuffer()).equals(big[2]));
  assert.equal((await picture(staff, 0)).status, 403);
  assert.equal((await picture(user, 0, seen.items[0].id)).status, 404, '사진 없이 온 글');
  assert.equal((await post(input({ requestId: '99999999-9999-4999-8999-999999999999', shots: ['bm90IGEgcGljdHVyZQ=='] }))).data.error.code, 'INVALID_SHOT');
  for (const name of Object.keys(real)) console[name] = real[name];
  assert.doesNotMatch(logged.join('\n'), /가나다|11111111-1111|22222222-2222/);
});

test('화면 사진은 선택 칸이다: JPG 한 장에서 세 장까지만 받고, 틀리면 400 INVALID_SHOT이다', async () => {
  const s = route();
  const one = await s.call(input({ shots: [jpeg().toString('base64')] }));
  assert.equal(one.status, 200);
  assert.equal(s.seen.at(-1).shots.length, 1);
  assert.ok(s.seen.at(-1).shots[0].equals(jpeg()));
  assert.equal(Object.hasOwn((await s.call(input()), s.seen.at(-1)), 'shots'), false, '사진이 없으면 칸도 없다');
  const png = Buffer.from('89504e470d0a1a0a0000', 'hex');
  for (const shots of ['x', [], [jpeg(), jpeg(), jpeg(), jpeg()].map(b => b.toString('base64')), ['not base64!'], ['abc'], [png.toString('base64')], [jpeg(SOLIO_FEEDBACK_LIMITS.shotBytes + 1).toString('base64')], [Buffer.concat([jpeg(), Buffer.from([0])]).toString('base64')], [42]])
    assert.equal((await s.call(input({ shots }))).error?.code, 'INVALID_SHOT', JSON.stringify(shots).slice(0, 60));
  assert.equal((await s.call({ ...input({ shots: [jpeg().toString('base64')] }), extra: 1 })).error.code, 'INVALID_INPUT', '다른 칸은 사진과 함께여도 받지 않는다');
  assert.equal(solioFeedbackShot(jpeg(SOLIO_FEEDBACK_LIMITS.shotBytes).toString('base64'))?.length, SOLIO_FEEDBACK_LIMITS.shotBytes);
  let asked = null;
  await route({ body: (req, options) => { asked = options; return req.payload; } }).call(input());
  assert.ok(asked.maxBytes >= 3 * Math.ceil(SOLIO_FEEDBACK_LIMITS.shotBytes / 3) * 4 + 16384, '세 장과 글이 함께 들어가는 본문 크기');
});

test('사진은 줄과 따로 암호화해 두고, 목록에는 장수와 크기만 간다. 같은 글인지는 사진까지 본다', async t => {
  const f = await service(t);
  const shots = [jpeg(3000, 1), jpeg(5000, 2)];
  const first = f.receive({ shots });
  assert.equal(first.duplicate, false);
  const row = f.rows()[0];
  assert.deepEqual(f.store.decrypt(row.payload).shots, [{ n: 0, bytes: 3000 }, { n: 1, bytes: 5000 }]);
  const docs = f.store.all(SOLIO_FEEDBACK_SHOTS);
  assert.deepEqual(docs.map(d => [d.of, d.n, d.bytes]), [[row.id, 0, 3000], [row.id, 1, 5000]]);
  assert.ok(docs.every(d => !JSON.stringify(d).includes(shots[0].toString('base64').slice(0, 40))), '그림은 암호화한 칸에만 있다');
  assert.deepEqual(f.store.all(SOLIO_FEEDBACK_SHOT_SIZES).map(d => [d.of, d.n, d.bytes, Object.keys(d).length]), [[row.id, 0, 3000, 3], [row.id, 1, 5000, 3]], '크기는 그림 없이 따로 센다');
  const item = f.inquiries.workspace(admin).items[0];
  assert.deepEqual(item.shots, [{ n: 0, bytes: 3000 }, { n: 1, bytes: 5000 }]);
  assert.ok(!JSON.stringify(item).includes(shots[0].toString('base64').slice(0, 40)), '목록에는 그림이 실리지 않는다');
  assert.ok(f.inquiries.shot(admin, row.id, 1).equals(shots[1]));
  assert.throws(() => f.inquiries.shot({ id: 'member' }, row.id, 0), error => error.status === 403);
  assert.throws(() => f.inquiries.shot(admin, row.id, 2), error => error.status === 404);
  // 다시 보내기(같은 번호, 같은 사진)는 처음 영수증, 같은 번호에 다른 사진은 거절
  assert.equal(f.receive({ shots }).duplicate, true);
  assert.throws(() => f.receive({ shots: [shots[0]] }), error => error.status === 409);
  // 새 번호로 같은 글과 같은 사진은 앞 줄에 잇고, 같은 글이라도 사진이 다르면 새 줄이다
  assert.equal(f.receive({ requestId: R2, shots }).duplicate, true);
  assert.equal(f.receive({ requestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', shots: [jpeg(3000, 9)] }).duplicate, false);
  assert.equal(f.rows().length, 2);
  // 사진이 없으면 같은 글 판정은 사진 전과 같다
  assert.equal(solioFeedbackDigest(f.store, ALICE, 'bug', TEXT), solioFeedbackDigest(f.store, ALICE, 'bug', TEXT, []));
});

test('관리자가 글을 지우면 사진도 같은 거래에서 지워지고, 쌓인 사진이 가득 차면 사진이 있는 글만 507 SHOT_FULL이다', async t => {
  const f = await service(t);
  f.receive({ shots: [jpeg(4000)] });
  const item = f.inquiries.workspace(admin).items[0];
  const check = await f.inquiries.checkErase(admin, item.id, { revision: item.revision });
  f.inquiries.erase(admin, item.id, { revision: item.revision, token: check.erasure.token });
  assert.equal(f.store.all(SOLIO_FEEDBACK_SHOTS).length, 0);
  assert.equal(f.store.all(SOLIO_FEEDBACK_SHOT_SIZES).length, 0);
  assert.throws(() => f.inquiries.shot(admin, item.id, 0), error => error.status === 404);
  // 합은 크기 문서로만 센다: 사진 본문 문서가 커도(여기서는 크기 칸이 틀린 문서) 합에 들지 않는다
  f.store.put(SOLIO_FEEDBACK_SHOTS, 'stray.0', { of: 'stray', n: 0, bytes: SOLIO_FEEDBACK_LIMITS.storedShotBytes, payload: '' });
  assert.equal(f.receive({ requestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', text: '크기 문서만 센다', shots: [jpeg(2000, 3)] }).duplicate, false);
  f.store.put(SOLIO_FEEDBACK_SHOT_SIZES, 'filler.0', { of: 'filler', n: 0, bytes: SOLIO_FEEDBACK_LIMITS.storedShotBytes - 1000 });
  assert.throws(() => f.receive({ requestId: R2, text: '사진이 넘치는 글', shots: [jpeg(2000)] }), error => error.status === 507 && error.code === 'SHOT_FULL');
  assert.equal(f.rows().length, 1, '받지 않은 글은 줄도 없다');
  assert.equal(f.receive({ requestId: R2, text: '사진이 넘치는 글' }).duplicate, false, '사진을 빼면 받는다');
});
