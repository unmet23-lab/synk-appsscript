import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createSolioBizplanReview, apiSchema, SOLIO_BIZPLAN_REVIEW_PATH, SOLIO_BIZPLAN_MODEL } from './solio-bizplan-review.mjs';
import { createNativeBearerIdentity } from './entry-destinations.mjs';

const ALICE = '11111111-1111-4111-8111-111111111111', BOB = '22222222-2222-4222-8222-222222222222';
const PLAN = '우리 그래놀라는 2025년 매출 10억 원을 달성했습니다. 비밀 문장 가나다라.';
const KEY = { SOLIO_BIZPLAN_ANTHROPIC_API_KEY: 'sk-ant-test-' + 'x'.repeat(30) };
const SCHEMA = { type: 'object', additionalProperties: false, required: ['notes'], properties: { notes: { type: 'array', maxItems: 12, items: { type: 'object', additionalProperties: false, required: ['para', 'why'],
  properties: { para: { type: 'integer', minimum: 1, maximum: 400 }, why: { type: 'string', maxLength: 200 } } } } } };

function memoryStore() {
  const rows = new Map();
  return { rows, get: (k, id) => (rows.has(k + '/' + id) ? structuredClone(rows.get(k + '/' + id)) : null), put: (k, id, v) => { rows.set(k + '/' + id, structuredClone(v)); return v; },
    transaction: fn => fn() };
}
const ANSWER = { notes: [{ para: 1, why: '근거가 없습니다' }] };
function anthropic(options = {}) {
  const fail = options.fail === true, answer = options.answer || ANSWER;
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    if (fail) return { ok: false, status: 500, json: async () => ({ error: { type: 'api_error' } }) };
    return { ok: true, status: 200, json: async () => ({ model: SOLIO_BIZPLAN_MODEL, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(answer) }] }) };
  };
  return { calls, fetchImpl };
}
function setup({ env = KEY, fail = false, user = ALICE, identity = null, store = memoryStore(), clock = { t: Date.parse('2026-12-02T03:00:00Z') }, fetchImpl = null, body = null } = {}) {
  const api = anthropic({ fail });
  let reads = 0;
  const who = { user };
  const handler = createSolioBizplanReview({ store, env, fetchImpl: fetchImpl || api.fetchImpl, now: () => clock.t,
    identity: identity || (async req => { if (!/^Bearer \S+$/.test(req.headers.authorization || '')) { const e = new Error('AUTH'); throw e; } return who.user; }),
    body: async req => { reads++; return body ? body(req) : req.payload; }, send: (res, status, value) => { res.status = status; res.value = value; res.writableEnded = true; },
    clientAddress: () => '127.0.0.1' });
  const call = async (payload, { auth = true } = {}) => {
    const req = { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { authorization: 'Bearer t' } : {}) }, payload, socket: { remoteAddress: '127.0.0.1' } };
    const res = Object.assign(new EventEmitter(), { headersSent: false, writableEnded: false });
    const handled = await handler(req, res, new URL('https://workspace.synk.im' + SOLIO_BIZPLAN_REVIEW_PATH));
    assert.equal(handled, true);
    return { status: res.status, ...res.value };
  };
  return { call, api, store, who, clock, reads: () => reads };
}
const review = async (s, { ok = true } = {}) => {
  const start = await s.call({ op: 'start', chars: PLAN.length });
  assert.equal(start.status, 200);
  const turn = await s.call({ op: 'turn', ticket: start.ticket, prompt: PLAN, schema: SCHEMA });
  return { start, turn, finish: await s.call({ op: 'finish', ticket: start.ticket, ok }) };
};

test('로그인하지 않은 부르기는 본문을 읽지 않고 401로 끝난다(실제 Bearer 확인)', async () => {
  const identity = createNativeBearerIdentity({ customerConfig: null });
  const s = setup({ identity });
  const r = await s.call({ op: 'status' }, { auth: false });
  assert.equal(r.status, 401);
  assert.deepEqual(r.error, { code: 'AUTH_REQUIRED', retryable: false });
  assert.equal(s.reads(), 0);
});

test('다른 길은 다루지 않는다', async () => {
  const s = setup();
  const handler = createSolioBizplanReview({ store: memoryStore(), identity: async () => ALICE, body: async () => ({}), send: () => {} });
  assert.equal(await handler({ method: 'POST', headers: {} }, new EventEmitter(), new URL('https://workspace.synk.im/api/native/other')), false);
  assert.equal((await s.call({ op: 'nope' })).status, 400);
});

test('처음에는 무료 심사 3번이 남았고 계획서는 5만 자까지다', async () => {
  const s = setup();
  const r = await s.call({ op: 'status' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.free, { limit: 3, used: 0, left: 3 });
  assert.equal(r.maxChars, 50000);
  assert.equal(r.ready, true);
});

test('5만 자를 넘는 계획서는 표를 열지 않고 횟수도 쓰지 않는다', async () => {
  const s = setup();
  const r = await s.call({ op: 'start', chars: 50001 });
  assert.equal(r.status, 413);
  assert.equal(r.error.code, 'PLAN_TOO_LONG');
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 0, left: 3 });
});

test('심사 한 번: Opus 5.5로 묻고 답을 돌려주며, 마치면 한 번으로 센다. 계획서 글은 남지 않는다', async () => {
  const s = setup();
  const { start, turn, finish } = await review(s);
  assert.deepEqual(start.free, { limit: 3, used: 0, left: 3 });
  assert.equal(turn.status, 200);
  assert.deepEqual(turn.value, { notes: [{ para: 1, why: '근거가 없습니다' }] });
  assert.equal(finish.counted, true);
  assert.deepEqual(finish.free, { limit: 3, used: 1, left: 2 });
  const sent = s.api.calls[0];
  assert.equal(sent.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(sent.body.model, 'claude-opus-5-5');
  assert.equal(sent.init.headers['x-api-key'], KEY.SOLIO_BIZPLAN_ANTHROPIC_API_KEY);
  assert.equal(sent.body.messages[0].content, PLAN);
  // Structured outputs가 받지 않는 제약은 빼고 보낸다
  const item = sent.body.output_config.format.schema.properties.notes;
  assert.equal(item.maxItems, undefined);
  assert.equal(item.items.properties.para.minimum, undefined);
  assert.equal(item.items.properties.why.maxLength, undefined);
  assert.equal(sent.body.output_config.effort, 'low');
  // 서버에 남는 것은 횟수와 시각뿐이다
  const kept = JSON.stringify([...s.store.rows.values()]);
  assert.doesNotMatch(kept, /그래놀라|가나다라|근거가 없습니다/);
  assert.deepEqual(Object.keys(s.store.rows.get('solioBizplanUsage/' + ALICE)).sort(), ['at', 'refunds', 'starts', 'used']);
});

test('심사가 실패하면 횟수를 쓰지 않는다', async () => {
  const s = setup({ fail: true });
  const { turn, finish } = await review(s, { ok: true });
  assert.equal(turn.status, 502);
  assert.deepEqual(turn.error, { code: 'PROVIDER', retryable: true });
  // 답을 받은 차례가 없으면 앱이 ok라 해도 세지 않는다
  assert.equal(finish.counted, false);
  assert.deepEqual(finish.free, { limit: 3, used: 0, left: 3 });
  const s2 = setup();
  const r2 = await review(s2, { ok: false });
  assert.equal(r2.finish.counted, false);
  assert.deepEqual(r2.finish.free.left, 3);
});

test('세 번을 다 쓰면 정해진 실패 모양으로 답한다', async () => {
  const s = setup();
  for (let i = 0; i < 3; i++) assert.equal((await review(s)).finish.counted, true);
  const r = await s.call({ op: 'start', chars: 100 });
  assert.equal(r.status, 403);
  assert.deepEqual(r.error, { code: 'FREE_USED_UP', retryable: false });
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 3, left: 0 });
});

test('세지 않는 표를 되풀이해 열면 하루 여덟 번에서 막는다', async () => {
  const s = setup();
  for (let i = 0; i < 8; i++) { const r = await s.call({ op: 'start', chars: 10 }); assert.equal(r.status, 200); await s.call({ op: 'finish', ticket: r.ticket, ok: false }); }
  const r = await s.call({ op: 'start', chars: 10 });
  assert.equal(r.status, 429);
  assert.equal(r.error.code, 'DAILY_LIMIT');
  s.clock.t += 86400000 + 1000;
  assert.equal((await s.call({ op: 'start', chars: 10 })).status, 200);
});

test('표는 연 계정만 쓰고, 새 표가 앞 표를 닫으며, 차례 수를 넘지 못한다', async () => {
  const s = setup();
  const a = await s.call({ op: 'start', chars: 10 });
  s.who.user = BOB;
  assert.equal((await s.call({ op: 'turn', ticket: a.ticket, prompt: 'x', schema: SCHEMA })).error.code, 'TICKET_GONE');
  s.who.user = ALICE;
  const b = await s.call({ op: 'start', chars: 10 });
  assert.equal((await s.call({ op: 'finish', ticket: a.ticket, ok: true })).error.code, 'TICKET_GONE');
  for (let i = 0; i < 16; i++) assert.equal((await s.call({ op: 'turn', ticket: b.ticket, prompt: 'x', schema: SCHEMA })).status, 200);
  assert.equal((await s.call({ op: 'turn', ticket: b.ticket, prompt: 'x', schema: SCHEMA })).error.code, 'TICKET_USED_UP');
  assert.equal((await s.call({ op: 'turn', ticket: b.ticket, prompt: 'y'.repeat(150001), schema: SCHEMA })).error.code, 'TURN_TOO_LONG');
});

test('키가 없으면 표를 열지 않는다', async () => {
  const s = setup({ env: {} });
  assert.equal((await s.call({ op: 'status' })).ready, false);
  const r = await s.call({ op: 'start', chars: 10 });
  assert.equal(r.status, 503);
  assert.equal(r.error.code, 'NOT_CONFIGURED');
});

test('꼴 고르기: 모든 object를 닫고 $ref는 받지 않는다', () => {
  const out = apiSchema({ type: 'object', properties: { a: { type: 'object', properties: { b: { type: 'string', maxLength: 3 } } }, c: { type: 'array', minItems: 1, maxItems: 4, items: { type: 'integer' } } } });
  assert.equal(out.additionalProperties, false);
  assert.equal(out.properties.a.additionalProperties, false);
  assert.equal(out.properties.c.minItems, 1);
  assert.equal(out.properties.c.maxItems, undefined);
  assert.throws(() => apiSchema({ type: 'object', properties: { a: { $ref: '#/x' } } }));
  assert.throws(() => apiSchema({ type: 'array' }));
});

test('꼴 고르기: 칸 이름이 꼴 낱말과 같아도 칸을 지우지 않는다', () => {
  const out = apiSchema({ type: 'object', required: ['pattern', 'maxLength'], properties: { pattern: { type: 'string', pattern: '^a' }, maxLength: { type: 'integer', minimum: 1 } } });
  assert.deepEqual(Object.keys(out.properties).sort(), ['maxLength', 'pattern']);
  assert.deepEqual(out.properties.pattern, { type: 'string' });
  assert.deepEqual(out.properties.maxLength, { type: 'integer' });
  assert.deepEqual(out.required, ['pattern', 'maxLength']);
  assert.throws(() => apiSchema({ type: 'object', properties: { a: 'string' } }));
});

test('횟수는 서버가 센다: 답을 받으면 세고, 실패로 되돌리는 것은 세 번까지, 닫지 않고 버린 표도 센다', async () => {
  const s = setup();
  for (let i = 0; i < 3; i++) {
    const r = await review(s, { ok: false });
    assert.equal(r.turn.status, 200);
    assert.equal(r.finish.counted, false);
    assert.deepEqual(r.finish.free, { limit: 3, used: 0, left: 3 });
  }
  // 되돌림 세 번을 다 쓰면 앱이 ok를 거짓으로 보내도 센다
  const fourth = await review(s, { ok: false });
  assert.equal(fourth.finish.counted, true);
  assert.deepEqual(fourth.finish.free, { limit: 3, used: 1, left: 2 });
  // finish를 부르지 않고 버린 표도 답을 받은 순간 셌다
  const a = await s.call({ op: 'start', chars: PLAN.length });
  assert.equal((await s.call({ op: 'turn', ticket: a.ticket, prompt: PLAN, schema: SCHEMA })).status, 200);
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 2, left: 1 });
  s.clock.t += 41 * 60000;
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 2, left: 1 });
  assert.equal(s.store.rows.get('solioBizplanUsage/' + ALICE).refunds, 3);
});

test('알린 계획서 크기가 차례 하나와 표 하나의 지시문 크기를 정한다', async () => {
  const s = setup();
  // 10자로 알리고 5만 1자를 한 차례에 보내면 공급자에 보내지 않는다
  const small = await s.call({ op: 'start', chars: 10 });
  const big = await s.call({ op: 'turn', ticket: small.ticket, prompt: '가'.repeat(50001), schema: SCHEMA });
  assert.equal(big.status, 413);
  assert.equal(big.error.code, 'TURN_TOO_LONG');
  assert.equal(s.api.calls.length, 0);
  // 1,000자 계획서: 차례 하나는 41,000자까지, 표 하나는 150,000 + 6 × 1,000 = 156,000자까지
  const t = await s.call({ op: 'start', chars: 1000 });
  assert.equal((await s.call({ op: 'turn', ticket: t.ticket, prompt: '가'.repeat(41001), schema: SCHEMA })).error.code, 'TURN_TOO_LONG');
  for (let i = 0; i < 3; i++) assert.equal((await s.call({ op: 'turn', ticket: t.ticket, prompt: '가'.repeat(41000), schema: SCHEMA })).status, 200);
  assert.equal((await s.call({ op: 'turn', ticket: t.ticket, prompt: '가'.repeat(33001), schema: SCHEMA })).error.code, 'TICKET_USED_UP');
  assert.equal((await s.call({ op: 'turn', ticket: t.ticket, prompt: '가'.repeat(33000), schema: SCHEMA })).status, 200);
  // PC 앱 본체가 4만 8,462자 계획서와 큰 회사 장부로 실제 보낸 차례 크기(12-02 잼)는 모두 지난다
  const real = await s.call({ op: 'start', chars: 48462 });
  for (const n of [30495, 30496, 30571, 30570, 19567, 14997, 57371, 57381]) assert.equal((await s.call({ op: 'turn', ticket: real.ticket, prompt: '가'.repeat(n), schema: SCHEMA })).status, 200);
  assert.equal((await s.call({ op: 'finish', ticket: real.ticket, ok: true })).counted, true);
});

test('세는 쓰기나 되돌림 쓰기가 실패하면 답을 주지 않거나, 같은 표로 다시 닫을 수 있다', async () => {
  const store = memoryStore();
  const real = store.transaction;
  let breakNext = false;
  store.transaction = fn => { if (breakNext) { breakNext = false; throw new Error('SQLITE_BUSY'); } return real(fn); };
  const s = setup({ store });
  const start = await s.call({ op: 'start', chars: PLAN.length });
  // 셀 수 없으면 답을 돌려주지 않는다
  breakNext = true;
  const lost = await s.call({ op: 'turn', ticket: start.ticket, prompt: PLAN, schema: SCHEMA });
  assert.equal(lost.status, 503);
  assert.equal(lost.value, undefined);
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 0, left: 3 });
  assert.equal((await s.call({ op: 'turn', ticket: start.ticket, prompt: PLAN, schema: SCHEMA })).status, 200);
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 1, left: 2 });
  // 되돌림 쓰기가 실패해도 표는 남아 같은 표로 다시 닫는다
  breakNext = true;
  const failed = await s.call({ op: 'finish', ticket: start.ticket, ok: false });
  assert.equal(failed.status, 503);
  assert.equal(failed.error.retryable, true);
  const again = await s.call({ op: 'finish', ticket: start.ticket, ok: false });
  assert.equal(again.status, 200);
  assert.equal(again.counted, false);
  assert.deepEqual(again.free, { limit: 3, used: 0, left: 3 });
});

test('기다리는 차례가 있는 표를 새 표가 닫아도, 늦게 온 답은 센다', async () => {
  let release;
  const gate = new Promise(r => { release = r; });
  const answer = () => ({ ok: true, status: 200, json: async () => ({ model: SOLIO_BIZPLAN_MODEL, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(ANSWER) }] }) });
  let first = true;
  const s = setup({ fetchImpl: async () => { if (first) { first = false; await gate; } return answer(); } });
  const a = await s.call({ op: 'start', chars: PLAN.length });
  const pending = s.call({ op: 'turn', ticket: a.ticket, prompt: PLAN, schema: SCHEMA });
  await new Promise(r => setImmediate(r));
  const b = await s.call({ op: 'start', chars: PLAN.length });
  assert.equal(b.status, 200);
  release();
  assert.equal((await pending).status, 200);
  assert.deepEqual((await s.call({ op: 'status' })).free, { limit: 3, used: 1, left: 2 });
  assert.equal((await s.call({ op: 'finish', ticket: a.ticket, ok: false })).error.code, 'TICKET_GONE');
  assert.equal((await s.call({ op: 'turn', ticket: b.ticket, prompt: PLAN, schema: SCHEMA })).status, 200);
  const done = await s.call({ op: 'finish', ticket: b.ticket, ok: true });
  assert.equal(done.counted, true);
  assert.deepEqual(done.free, { limit: 3, used: 2, left: 1 });
});

test('본문이 너무 크면 PC 앱이 아는 TURN_TOO_LONG으로 답한다', async () => {
  const s = setup({ body: () => { throw Object.assign(new Error('big'), { status: 413 }); } });
  const r = await s.call({ op: 'turn' });
  assert.equal(r.status, 413);
  assert.deepEqual(r.error, { code: 'TURN_TOO_LONG', retryable: false });
});

test('실제 회사 서버: 로그인 없는 부르기는 401, 로그인한 PC 앱은 심사하고 DB에는 계획서 글이 없다', async t => {
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createCompanyApp } = await import('./server.mjs');
  const { NATIVE_ENTRY_IDENTITY } = await import('./entry-destinations.mjs');
  const origin = 'https://company.example.test', issuer = NATIVE_ENTRY_IDENTITY.issuer, stamp = Date.parse('2026-12-02T00:00:00Z');
  const config = { issuer, accountApiUrl: issuer + '/functions/v1/synk-account', publishableKey: 'sb_publishable_synthetic_fixture', clientId: 'customer-browser-fixture', redirectUri: origin + '/api/customer/synk-id/callback' };
  const sessionId = '33333333-3333-4333-8333-333333333333';
  const token = 'synthetic.' + Buffer.from(JSON.stringify({ iss: issuer + '/auth/v1', client_id: NATIVE_ENTRY_IDENTITY.clientId, sub: ALICE, session_id: sessionId,
    iat: Math.floor(stamp / 1000) - 1, exp: Math.floor(stamp / 1000) + 3600 })).toString('base64url') + '.fixture';
  const identityFetch = async (url, init) => {
    assert.equal(String(url), config.accountApiUrl);
    if (!init.headers.Authorization.endsWith('.fixture')) return new Response(null, { status: 401 });
    return Response.json({ ok: true, account: { synk_user_id: ALICE, status: 'active' }, sessions: [{ id: sessionId, current: true, revoked: false, product: 'platform' }] });
  };
  const api = anthropic();
  const directory = await mkdtemp(join(tmpdir(), 'synk-solio-bizplan-'));
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw Error('Network disabled in solio bizplan fixture'); };
  let app;
  t.after(async () => { try { if (app) await app.stop(); } finally { globalThis.fetch = originalFetch; await rm(directory, { recursive: true, force: true }); } });
  app = createCompanyApp({ dataDir: directory, messengerDataDir: join(directory, 'messenger'), port: 0, host: '127.0.0.1', origin, allowTestHost: true,
    platformUrl: origin + '/platform/', schedule: false, workNotificationsEnabled: false, deviceNotificationsEnabled: false, synkIdentityConfig: null, teachingConfig: null,
    synkCustomerIdentityConfig: config, synkCustomerIdentityFetch: identityFetch, synkEntryIdentityFetch: identityFetch, synkCustomerIdentityNow: () => stamp,
    messengerIdentityLinks: [], messengerDriveStorage: { active: async () => null, status: async () => ({ provider: 'local' }) },
    solioBizplanEnv: KEY, solioBizplanFetch: api.fetchImpl, clock: () => new Date(stamp).toISOString() });
  const address = await app.start(), base = `http://127.0.0.1:${address.port}`;
  const post = async (input, bearer) => {
    const r = await originalFetch(base + SOLIO_BIZPLAN_REVIEW_PATH, { method: 'POST', signal: AbortSignal.timeout(6000),
      headers: { 'Content-Type': 'application/json', ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) }, body: JSON.stringify(input) });
    return { status: r.status, data: await r.json() };
  };
  const anon = await post({ op: 'status' });
  assert.equal(anon.status, 401);
  assert.deepEqual(anon.data, { error: { code: 'AUTH_REQUIRED', retryable: false } });
  assert.equal((await post({ op: 'status' }, 'forged.token.value')).status, 401);
  const start = await post({ op: 'start', chars: PLAN.length }, token);
  assert.equal(start.status, 200);
  const turn = await post({ op: 'turn', ticket: start.data.ticket, prompt: PLAN, schema: SCHEMA }, token);
  assert.equal(turn.status, 200);
  assert.equal(api.calls.length, 1);
  const finish = await post({ op: 'finish', ticket: start.data.ticket, ok: true }, token);
  assert.deepEqual(finish.data.free, { limit: 3, used: 1, left: 2 });
  const tables = app.store.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(({ name }) => name);
  const dump = JSON.stringify(tables.map(name => app.store.db.prepare('SELECT * FROM ' + name).all()));
  assert.doesNotMatch(dump, /그래놀라|가나다라/);
  assert.match(dump, /solioBizplanUsage/);
});
