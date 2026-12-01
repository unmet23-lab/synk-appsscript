import test from 'node:test';
import assert from 'node:assert/strict';
import { createProductAccount } from '../src/product-account.mjs';

// PATH 「주간 안부」의 중앙 수업 요청(requestClassroom)을 지킨다 — 설계 docs/디자인/PATH_정착동행_20261130/안부_설계.md 「중앙 부르기」.
// 정한 경로 · 메서드 · 몸만 보내고, 거절은 PATH 로그인을 끊지 않으며, 401은 토큰 갱신 뒤 한 번만 다시 보낸다.
const CONFIG = {
  version: 1, supabaseUrl: 'https://auth.example.test', accountApiUrl: 'https://api.example.test', supabasePublishableKey: 'sb_publishable_fixture', portalUrl: 'https://id.example.test',
  clients: { 'path-app': { clientId: 'fixture-path', redirectUri: 'https://synk.im/path/app/' } },
};
const PATH_APP = { clientKey: 'path-app', endpoint: 'synk-path', scope: 'synk-path', resource: 'path-app', operations: { load: 'pathLoad', save: 'pathSave', delete: 'pathDelete' } };
const memory = () => { const data = new Map(); return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k), data }; };
const json = (status, value) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });

async function signedIn({ classroom = () => json(200, { ok: true, classes: [] }), accountId = 'acct-1', expiresIn = 3600000, refreshToken = 'refresh-1', native = false } = {}) {
  const storage = memory(), calls = [];
  const binding = [CONFIG.supabaseUrl, CONFIG.accountApiUrl, CONFIG.clients['path-app'].clientId, CONFIG.clients['path-app'].redirectUri].join('|');
  storage.setItem('synk.oauth.session.path-app', JSON.stringify({ access_token: 'access-1', refresh_token: refreshToken, expires_at: Date.now() + expiresIn, configKey: binding }));
  let refreshed = 0;
  const fetcher = async (input, options = {}) => {
    const url = new URL(input);
    if (url.pathname.endsWith('config.json')) return json(200, CONFIG);
    if (url.pathname === '/auth/v1/oauth/token') { refreshed++; return json(200, { access_token: `access-${refreshed + 1}`, refresh_token: 'refresh-2', expires_in: 3600 }); }
    if (url.pathname === '/functions/v1/synk-path') return json(200, { ok: true, scope: 'synk-path', resource: 'path-app', accountId, revision: 0, updatedAt: null, state: null });
    if (url.pathname.startsWith('/functions/v1/synk-classroom/')) { calls.push({ url, method: options.method, headers: options.headers, body: options.body ? JSON.parse(options.body) : undefined }); return classroom(url, options, calls.length); }
    throw new Error(`unexpected ${url.href}`);
  };
  const account = createProductAccount({ ...PATH_APP, validateState: (x) => x, fetcher, storage, configUrl: './config.json', getUrl: () => 'https://synk.im/path/app/', replaceUrl() {}, navigate() {},
    ...(native ? { bridge: { request: async () => ({ ok: false }), authStatus: async () => ({ signedIn: false }) } } : {}) });
  await account.start();
  return { account, calls, storage, refreshed: () => refreshed };
}

test('classes GET goes to the fixed synk-classroom path with the platform headers and no body', async () => {
  const { account, calls } = await signedIn({ classroom: () => json(200, { ok: true, classes: [{ id: 'c1', name: '1반', role: 'learner' }] }) });
  assert.equal(account.status().signedIn, true);
  const data = await account.requestClassroom('GET', 'classes');
  assert.equal(data.classes[0].id, 'c1');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.href, 'https://api.example.test/functions/v1/synk-classroom/api/classes');
  assert.equal(calls[0].method, 'GET'); assert.equal(calls[0].body, undefined);
  assert.equal(calls[0].headers['X-SYNK-Product'], 'platform'); assert.equal(calls[0].headers['X-SYNK-Contract'], '1');
  assert.equal(calls[0].headers.Authorization, 'Bearer access-1'); assert.equal(calls[0].headers.apikey, 'sb_publishable_fixture');
});

test('care GET and POST carry classId as one query value; only consent, withdraw and checkin bodies are sent', async () => {
  const { account, calls } = await signedIn({ classroom: () => json(200, { ok: true, week: '2026-11-30' }) });
  await account.requestClassroom('GET', 'care', { classId: 'c-1_A' });
  await account.requestClassroom('POST', 'care', { classId: 'c-1_A', body: { action: 'checkin', week: '2026-11-30', study: 'good', money: 'mid', mind: null, lang: 'ko', consentRevision: 'a'.repeat(32), baseRevision: 0 } });
  assert.equal(calls[0].url.href, 'https://api.example.test/functions/v1/synk-classroom/api/learner/care?classId=c-1_A');
  assert.equal(calls[1].method, 'POST'); assert.equal(calls[1].body.action, 'checkin');
  const bad = [
    ['GET', 'care', {}], ['GET', 'care', { classId: 'c1&x=1' }], ['GET', 'care', { classId: '../x' }], ['GET', 'care', { classId: 'x'.repeat(65) }],
    ['GET', 'classes', { classId: 'c1' }], ['POST', 'classes', { body: { action: 'checkin' } }], ['DELETE', 'care', { classId: 'c1' }],
    ['GET', 'care', { classId: 'c1', body: { action: 'checkin' } }], ['POST', 'care', { classId: 'c1' }], ['POST', 'care', { classId: 'c1', body: [] }],
    ['POST', 'care', { classId: 'c1', body: { action: 'work', week: '2026-11-30', hours: 3 } }], ['POST', 'care', { classId: 'c1', body: { action: 'checkin', note: 'x'.repeat(5000) } }],
    ['GET', 'learner/care', { classId: 'c1' }], ['GET', '/api/classes'],
  ];
  for (const [method, route, options] of bad) await assert.rejects(account.requestClassroom(method, route, options), { code: 'INVALID_REQUEST' }, JSON.stringify([method, route, options]));
  assert.equal(calls.length, 2, '틀린 요청은 보내지 않는다');
  await account.requestClassroom('POST', 'care', { classId: 'c1', body: { action: 'consent', scopes: ['checkin'], textVersion: 'care-v1', under18: false, guardianAck: false, consentRevision: 'a'.repeat(32) } });
  await account.requestClassroom('POST', 'care', { classId: 'c1', body: { action: 'withdraw', scopes: ['mind'], consentRevision: 'a'.repeat(32) } });
  assert.deepEqual(calls.slice(2).map((c) => [c.method, c.body.action]), [['POST', 'consent'], ['POST', 'withdraw']], '동의와 거두기도 보낸다');
  for (const route of [['care'], { toString: () => 'care' }]) await assert.rejects(account.requestClassroom('POST', route, { classId: 'c1', body: { action: 'checkin' } }), { code: 'INVALID_REQUEST' }, '경로는 글자만 받는다');
  assert.equal(calls.length, 4);
});

test('the validated body is what is sent, even if the caller changes it while the token refreshes or on the 401 retry', async () => {
  const { account, calls } = await signedIn({ expiresIn: 1000, classroom: (_url, _options, n) => (n === 1 ? json(401, { ok: false, error: { code: 'AUTH_REQUIRED' } }) : json(200, { ok: true })) });
  const body = { action: 'checkin', week: '2026-11-30', study: 'good', money: 'good', mind: null, lang: 'ko', consentRevision: 'a'.repeat(32), baseRevision: 0 };
  const pending = account.requestClassroom('POST', 'care', { classId: 'c1', body });
  delete body.action; body.study = 'hard';
  await pending;
  assert.equal(calls.length, 2);
  for (const c of calls) { assert.equal(c.body.action, 'checkin'); assert.equal(c.body.study, 'good'); }
});

test('a refusal from synk-classroom never signs the PATH account out', async () => {
  for (const [status, code] of [[401, 'AUTH_REQUIRED'], [403, 'PRODUCT_FORBIDDEN'], [403, 'CARE_NOT_SHARED'], [404, 'CARE_UNAVAILABLE'], [409, 'CONSENT_STALE'], [500, null]]) {
    const { account } = await signedIn({ classroom: () => json(status, code ? { ok: false, error: { code } } : { ok: false }) });
    await assert.rejects(account.requestClassroom('GET', 'classes'), (err) => err.code === (code || 'CLASSROOM_UNAVAILABLE') && err.status === status);
    assert.equal(account.status().signedIn, true, `${status} ${code}에도 로그인은 남는다`);
  }
});

test('401 refreshes the token once and sends the same request again; a second 401 is returned as an error', async () => {
  const ok = await signedIn({ classroom: (_url, options, n) => (n === 1 ? json(401, { ok: false, error: { code: 'AUTH_REQUIRED' } }) : json(200, { ok: true, classes: [], auth: options.headers.Authorization })) });
  const data = await ok.account.requestClassroom('GET', 'classes');
  assert.equal(ok.refreshed(), 1); assert.equal(ok.calls.length, 2); assert.equal(data.auth, 'Bearer access-2');
  const twice = await signedIn({ classroom: () => json(401, { ok: false, error: { code: 'AUTH_REQUIRED' } }) });
  await assert.rejects(twice.account.requestClassroom('GET', 'classes'), { code: 'AUTH_REQUIRED', status: 401 });
  assert.equal(twice.refreshed(), 1, '갱신은 한 번뿐'); assert.equal(twice.calls.length, 2);
  assert.equal(twice.account.status().signedIn, true);
});

test('a response naming another account is not used; 429 and 5xx are retryable', async () => {
  const other = await signedIn({ classroom: () => json(200, { ok: true, accountId: 'someone-else', classes: [] }) });
  await assert.rejects(other.account.requestClassroom('GET', 'classes'), { code: 'ACCOUNT_CHANGED' });
  const same = await signedIn({ classroom: () => json(200, { ok: true, accountId: 'acct-1', classes: [] }) });
  assert.deepEqual((await same.account.requestClassroom('GET', 'classes')).classes, []);
  for (const status of [429, 503]) {
    const busy = await signedIn({ classroom: () => json(status, { ok: false, error: { code: 'BUSY' } }) });
    await assert.rejects(busy.account.requestClassroom('GET', 'classes'), (err) => err.retryable === true);
  }
});

test('a signed-out account and the care-only client cannot call synk-classroom', async () => {
  const out = createProductAccount({ ...PATH_APP, validateState: (x) => x, fetcher: async () => { throw new Error('no network'); }, storage: memory(), getUrl: () => 'https://synk.im/path/app/', replaceUrl() {}, navigate() {} });
  await assert.rejects(out.requestClassroom('GET', 'classes'), { code: 'AUTH_REQUIRED' });
  const care = createProductAccount({ clientKey: 'care', endpoint: 'synk-care', scope: 'synk-care', validateState: (x) => x, fetcher: async () => { throw new Error('no network'); }, storage: memory(), getUrl: () => 'https://care.example.test/', replaceUrl() {}, navigate() {} });
  await assert.rejects(care.requestClassroom('GET', 'classes'), { code: 'CLASSROOM_UNSUPPORTED' });
});
