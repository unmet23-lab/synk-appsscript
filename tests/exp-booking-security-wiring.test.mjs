// EXPERIENCE 예약 서버와 출시 전 보안 잠금 6모듈의 HTTP 배선 시험.
// 기본 prelaunch_stub 잠금 유지, 운영자 점검 API 인증과 비밀값 미노출, 격리 모의 점검의 0건 영향,
// live 기동 Fail-Closed와 자원 정리, mock 종단간 HTTP 흐름과 권한 상승 차단, 소스 비노출, 문구 규칙을 본다.
// 외부 네트워크 0건: 127.0.0.1 로컬 서버와 메모리 모의 어댑터만 쓴다.
// 실행: node --test tests/exp-booking-security-wiring.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import os from 'node:os';
import { mkdtempSync, rmSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { randomBytes, createHash } from 'node:crypto';
import { inspect } from 'node:util';
import { createBookingServer, resolveClientIp } from '../experiences/exp-booking/server.mjs';
import {
  FailClosedBootError, SecurityLockError, createSecurityLockBridge, createSecurityLock, SIX_CHECK_LABELS, REHEARSAL_STEP_LABELS, LOCK_VERIFIED_ENV_FALLBACK,
  signWebhookPayload,
} from '../experiences/exp-booking/src/security-lock/index.mjs';
import { openTicketStore } from '../experiences/exp-booking/src/ticket-store.mjs';
import { generateLanCert } from '../experiences/exp-launcher/src/lan-tls.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP_DIR = path.join(ROOT, 'experiences', 'exp-booking');
const OP_TOKEN = 'op-wiring-test-token-0123456789';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const LOCKED = 't2_locked';

function request(port, { method = 'GET', path: urlPath = '/', body, headers = {}, tls = null, rawPayload } = {}) {
  return new Promise((resolve, reject) => {
    const payload = rawPayload ?? (body === undefined ? undefined : JSON.stringify(body));
    const transport = tls ? https : http;
    const req = transport.request({
      host: '127.0.0.1', port, method, path: urlPath,
      ...(tls ? { ca: tls.ca, servername: 'localhost', ...(tls.maxVersion ? { maxVersion: tls.maxVersion } : {}) } : {}),
      headers: { ...(payload !== undefined ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}), ...headers },
    }, (res) => {
      const protocol = res.socket?.getProtocol?.() ?? null;
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* 파일 응답 */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json, protocol });
      });
    });
    req.on('error', reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

async function withServer(options, fn) {
  const server = createBookingServer({ dataFile: null, operatorToken: OP_TOKEN, env: {}, ...options });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const call = (method, urlPath, body, headers) => request(port, { method, path: urlPath, body, headers });
  try {
    return await fn({ server, port, call });
  } finally {
    await new Promise((r) => server.close(r));
  }
}

const op = { 'X-Operator-Token': OP_TOKEN };
const hex32 = () => randomBytes(32).toString('hex');

/** 웹훅 서명 헤더를 붙인 결제 확정 요청(본문 문자열 그대로 서명한다) */
function signedConfirm(call, secret, body, { tsSec = Math.floor(Date.now() / 1000) } = {}) {
  const raw = JSON.stringify(body);
  return call('POST', '/api/security-lock/orders/confirm', body, {
    'x-webhook-signature': `v1=${signWebhookPayload(raw, tsSec, secret)}`, 'x-webhook-timestamp': String(tsSec),
  });
}

/** 운영자가 서버 행사 일정표에 행사를 등록한다 */
async function registerEvent(call, eventId, startInMs, { product = 'orbit04', durationMs = 2 * HOUR } = {}) {
  const start = Date.now() + startInMs;
  const r = await call('POST', '/api/operator/security-lock/events', { eventId, product, eventStartAtMs: start, eventEndAtMs: start + durationMs }, op);
  assert.equal(r.status, 200, r.text);
  return { start, end: start + durationMs };
}

let cachedTls = null;
/** 127.0.0.1용 자체 서명 인증서(외부 통신 없이 node:crypto로 만든다) */
function testTls() {
  if (!cachedTls) {
    const { key, cert } = generateLanCert({ commonName: 'exp-booking-test', days: 2, dnsNames: ['localhost'], ipAddresses: ['127.0.0.1'] });
    cachedTls = { key, cert };
  }
  return cachedTls;
}

// ───────────── 1. 기본 잠금과 하위 호환 ─────────────

test('1 기본 기동: /api/prelaunch/status 기존 필드 그대로 + securityLockWired, 실결제 전환은 403 잠금 유지', async () => {
  const server = createBookingServer({ dataFile: null });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const port = server.address().port;
    const res = await request(port, { path: '/api/prelaunch/status' });
    assert.equal(res.status, 200);
    assert.equal(res.json.paymentMode, 'prelaunch_stub');
    assert.equal(res.json.gates.length, 5);
    assert.equal(res.json.salesOpen, false);
    assert.equal(typeof res.json.note, 'string');
    assert.equal(res.json.operatorAuthRequired, true);
    assert.equal(res.json.securityLockWired, true);
    assert.equal(res.json.securityLockModules, 6);
    const sw = await request(port, { method: 'POST', path: '/api/prelaunch/payment-switch', body: { adapter: 'live_pg' } });
    assert.equal(sw.status, 403);
    assert.equal(sw.json.error, LOCKED);
    assert.equal(server.securityLock.paymentMode, 'prelaunch_stub');
    assert.equal(server.securityLock.emailMode, 'prelaunch_stub');
    assert.equal(server.securityLock.runtime, null, '기본 잠금에서는 개인정보 금고를 열지 않는다');
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('1-2 기본 잠금은 디스크 개인정보 금고 파일을 만들지 않는다', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-'));
  try {
    await withServer({ dataFile: path.join(dir, 'booking.sqlite') }, async ({ call }) => {
      assert.equal((await call('GET', '/api/prelaunch/status')).status, 200);
    });
    assert.equal(existsSync(path.join(dir, 'pii-vault.sqlite')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ───────────── 2. 운영자 점검 API 인증과 비밀값 미노출 ─────────────

test('2 운영자 점검 API: 키 없음 또는 틀린 키는 401, 맞는 키는 200이고 응답에 비밀값과 운영자 키가 없다', async () => {
  const secrets = {
    EXPERIENCE_PII_KEK_CURRENT: hex32(), EXPERIENCE_PII_HMAC_KEY_CURRENT: hex32(),
    EXPERIENCE_PG_SECRET_KEY: `pg_secret_${hex32()}`, EXPERIENCE_EMAIL_API_KEY: `mail_key_${hex32()}`, EXPERIENCE_WEBHOOK_SECRET: `whsec_${hex32()}`,
  };
  await withServer({ env: secrets }, async ({ call }) => {
    for (const [method, url] of [['GET', '/api/operator/security-lock/status'], ['POST', '/api/operator/security-lock/rehearsal']]) {
      const body = method === 'POST' ? {} : undefined;
      const none = await call(method, url, body);
      assert.equal(none.status, 401, `${url} 키 없음`);
      assert.equal(none.json.error, 'operator_auth_required');
      const wrong = await call(method, url, body, { 'X-Operator-Token': 'wrong-operator-token-0000' });
      assert.equal(wrong.status, 401, `${url} 틀린 키`);
      assert.equal(wrong.json.error, 'operator_auth_required');
      const empty = await call(method, url, body, { 'X-Operator-Token': '' });
      assert.equal(empty.status, 401, `${url} 빈 키`);
    }
    const status = await call('GET', '/api/operator/security-lock/status', undefined, op);
    assert.equal(status.status, 200);
    const s = status.json;
    assert.equal(s.wired, true);
    assert.equal(s.paymentMode, 'prelaunch_stub');
    assert.equal(s.emailMode, 'prelaunch_stub');
    assert.equal(s.liveAllowed, false);
    assert.equal(s.failClosedEnforced, true);
    assert.equal(s.modulesReady, 6);
    assert.equal(s.totalChecks, 6);
    assert.equal(s.runtimeActive, false);
    assert.equal(s.auditChainOk, null);
    assert.deepEqual(s.sixChecks.map((c) => c.id), Object.keys(SIX_CHECK_LABELS));
    assert.deepEqual(s.sixChecks.map((c) => c.label), Object.values(SIX_CHECK_LABELS));
    assert.equal(s.passedCount, s.sixChecks.filter((c) => c.ok).length);
    // 키 형식은 맞지만 금고가 닫혀 있으니 4 · 5 · 6번은 가짜 통과 없이 미충족이고, 티켓 저장소 준비는 솔직히 적는다
    const byId = Object.fromEntries(s.sixChecks.map((c) => [c.id, c]));
    assert.equal(byId['2_key_formats'].ok, true, '환경 변수의 키와 비밀키 형식은 실제로 맞다');
    for (const id of ['1_prelaunch_lock_verified', '3_tls', '4_purge_schedulers', '5_audit', '6_stores']) assert.equal(byId[id].ok, false, id);
    assert.match(byId['6_stores'].detail, /티켓 저장소는 준비됐습니다/);
    const rehearsal = await call('POST', '/api/operator/security-lock/rehearsal', {}, op);
    assert.equal(rehearsal.status, 200);
    for (const res of [status, rehearsal]) {
      assert.equal(res.headers['cache-control'], 'no-store');
      for (const v of [...Object.values(secrets), OP_TOKEN]) assert.equal(res.text.includes(v), false, '비밀값이 응답에 없다');
      assert.equal(/@/.test(res.text), false, '이메일 원문이 응답에 없다');
    }
    const extra = await call('POST', '/api/operator/security-lock/rehearsal', { force: true }, op);
    assert.equal(extra.status, 400);
    assert.equal(extra.json.error, 'unknown_field');
  });
});

// ───────────── 3. 격리 모의 점검 ─────────────

test('3 모의 보안 점검: 6단계 모두 통과, 격리 · 외부 통신 0건이고 실제 사전 알림 · 티켓 저장소는 1건도 바뀌지 않는다', async () => {
  await withServer({}, async ({ server, call }) => {
    const add = await call('POST', '/api/waitlist/orbit04', { email: 'keep@example.com', teamSize: 3, ageOver14: 'yes', consentOnce: true });
    assert.equal(add.status, 200, add.text);
    const issued = await call('POST', '/api/tickets/issue', { eventId: 'orbit-keep', teamSize: 2, paidAmount: 70_000 }, op);
    assert.equal(issued.status, 200, issued.text);
    // 행 전체 내용 스냅샷(개수만이 아니라 모든 칸이 1바이트도 바뀌지 않았는지 대조한다)
    const snapshot = async () => ({
      waitlist: server.store.db.prepare('SELECT id, team_size, cancel_token_hash, created_at_ms, expires_at_ms FROM waitlist_demand ORDER BY id').all().map((r) => ({ ...r })),
      tickets: server.ticketStore.db.prepare('SELECT * FROM tickets ORDER BY id').all().map((r) => ({ ...r })),
      meta: server.ticketStore.db.prepare('SELECT * FROM meta ORDER BY key').all().map((r) => ({ ...r })),
      events: (await server.ticketStore.listEvents()).eventCount,
    });
    const before = await snapshot();
    const res = await call('POST', '/api/operator/security-lock/rehearsal', {}, op);
    assert.equal(res.status, 200, res.text);
    const r = res.json;
    assert.equal(r.allPassed, true, JSON.stringify(r.steps));
    assert.equal(r.passedSteps, 6);
    assert.equal(r.totalSteps, 6);
    assert.equal(r.isolated, true);
    assert.equal(r.externalCalls, 0);
    assert.ok(Number.isInteger(r.durationMs) && r.durationMs >= 0);
    assert.ok(!Number.isNaN(Date.parse(r.ranAt)));
    assert.deepEqual(r.steps.map((x) => x.id), Object.keys(REHEARSAL_STEP_LABELS));
    assert.deepEqual(r.steps.map((x) => x.label), Object.values(REHEARSAL_STEP_LABELS));
    assert.ok(r.steps.every((x) => x.ok === true && typeof x.detail === 'string' && x.detail.length > 0));
    assert.equal(/@|ORB4-|rehearsal\.invalid/.test(res.text), false, '원문 이메일과 티켓 코드가 응답에 없다');
    const after = await snapshot();
    assert.deepEqual(after, before, '실제 저장소 영향 0건(행 전체 내용 대조)');
    assert.equal(before.waitlist.length, 1, '비교 기준에 실제 사전 알림 행이 있다');
    assert.equal(before.tickets.length, 1, '비교 기준에 실제 티켓 행이 있다');
    assert.equal(server.securityLock.runtime, null, '점검 뒤에도 기본 잠금 금고는 닫혀 있다');
  });
});

test('3-2 모의 점검 중복 실행은 429 rehearsal_in_progress, 1분 10회를 넘기면 429 rate_limited', async () => {
  const ticketStore = openTicketStore(null);
  const clock = { t: Date.UTC(2027, 0, 10) };
  const bridge = createSecurityLockBridge({ ticketStore, env: {}, now: () => clock.t, operatorAuthReady: true });
  try {
    const first = bridge.runIsolatedRehearsal();
    await assert.rejects(bridge.runIsolatedRehearsal(), (e) => e instanceof SecurityLockError && e.status === 429 && e.code === 'rehearsal_in_progress');
    assert.equal((await first).allPassed, true);
    for (let i = 0; i < 9; i += 1) assert.equal((await bridge.runIsolatedRehearsal()).allPassed, true);
    await assert.rejects(bridge.runIsolatedRehearsal(), (e) => e instanceof SecurityLockError && e.status === 429 && e.code === 'rate_limited');
    clock.t += 61_000;
    assert.equal((await bridge.runIsolatedRehearsal()).allPassed, true, '1분이 지나면 다시 연다');
  } finally {
    bridge.close();
    ticketStore.close();
  }
});

// ───────────── 4. 기본 잠금의 실결제 · 이메일 경로 ─────────────

test('4 prelaunch_stub: 이메일 이중 확인과 주문 결제 경로 여섯 곳이 모두 403 잠금', async () => {
  await withServer({}, async ({ call }) => {
    const cases = [
      ['POST', '/api/security-lock/waitlist/request', { email: 'a@example.com', purpose: 'waitlist', ageOver14: true, consentVersion: 'c1', consentAccepted: true }],
      ['GET', `/api/security-lock/waitlist/verify?token=${'a'.repeat(43)}`],
      ['POST', '/api/security-lock/waitlist/verify', { token: 'a'.repeat(43), csrfToken: 'x.y.z' }],
      ['POST', '/api/security-lock/orders', { orderId: 'ord-stub-01', product: 'orbit04', eventId: 'orbit-stub', teamSize: 2, amountKrw: 70_000 }],
      ['POST', '/api/security-lock/orders/confirm', { orderId: 'ord-stub-01', paymentKey: 'pk-stub-01' }],
      ['POST', '/api/security-lock/orders/cancel', { orderId: 'ord-stub-01' }],
    ];
    for (const [method, url, body] of cases) {
      const res = await call(method, url, body);
      assert.equal(res.status, 403, `${method} ${url}`);
      assert.equal(res.json.error, LOCKED, `${method} ${url}`);
    }
    // 운영자 키를 붙여도 잠금은 그대로
    const opCancel = await call('POST', '/api/security-lock/orders/cancel', { orderId: 'ord-stub-01', reason: 'host_safety_stop' }, op);
    assert.equal(opCancel.status, 403);
    assert.equal(opCancel.json.error, LOCKED);
    const verify = await call('GET', `/api/security-lock/waitlist/verify?token=${'a'.repeat(43)}`);
    assert.equal(verify.headers['cache-control'], 'no-store');
    assert.equal(verify.headers['referrer-policy'], 'no-referrer');
  });
});

// ───────────── 5. live 기동 Fail-Closed ─────────────

const livePg = () => ({
  getPayment: async () => null,
  confirmPayment: async () => { throw new Error('시험에서는 외부 PG를 부르지 않는다'); },
  cancelPayment: async () => { throw new Error('시험에서는 외부 PG를 부르지 않는다'); },
});
const liveEmail = () => ({ sendVerificationEmail: async () => { throw new Error('시험에서는 외부 발송을 하지 않는다'); } });

function liveEnv(patch = {}) {
  const seal = randomBytes(32).toString('hex');
  return {
    EXPERIENCE_PAYMENT_MODE: 'live',
    EXPERIENCE_EMAIL_MODE: 'live',
    [LOCK_VERIFIED_ENV_FALLBACK]: 'true',
    EXPERIENCE_REVIEW_SEAL_SHA256: seal,
    EXPERIENCE_REVIEW_SEAL_EXPECTED_SHA256: seal,
    EXPERIENCE_PII_KEK_CURRENT: hex32(),
    EXPERIENCE_PII_HMAC_KEY_CURRENT: hex32(),
    EXPERIENCE_PG_SECRET_KEY: `pg_secret_${hex32()}`,
    EXPERIENCE_EMAIL_API_KEY: `mail_key_${hex32()}`,
    EXPERIENCE_TLS_VERSION: 'TLSv1.3',
    EXPERIENCE_HTTPS_ONLY: 'true',
    EXPERIENCE_WEBHOOK_SECRET: `whsec_${hex32()}`,
    ...patch,
  };
}

const walLeft = (dir) => readdirSync(dir).filter((f) => f.endsWith('-wal') || f.endsWith('-shm'));

test('5 live 기동: 실제 TLS 1.3 HTTPS 서버로 6대 조건을 모두 채우면 열리고, 상태가 6건 충족과 감사 체인 정상을 보인다', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-live-'));
  try {
    const tls = testTls();
    const server = createBookingServer({
      dataFile: path.join(dir, 'booking.sqlite'), operatorToken: OP_TOKEN, env: liveEnv(), tls,
      securityLock: { launchConfig: { tlsRuntimeVerified: true }, livePaymentAdapter: livePg(), liveEmailAdapter: liveEmail() },
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try {
      const port = server.address().port;
      const res = await request(port, { path: '/api/operator/security-lock/status', headers: op, tls: { ca: tls.cert } });
      assert.equal(res.status, 200);
      assert.equal(res.protocol, 'TLSv1.3', '실제 TLS 1.3으로 주고받는다');
      // TLS 1.2 이하 클라이언트는 연결 자체가 거부된다
      await assert.rejects(request(port, { path: '/api/health', tls: { ca: tls.cert, maxVersion: 'TLSv1.2' } }));
      // 평문 HTTP 요청은 TLS 서버가 연결 수준에서 끊는다(응답 자체가 없다). 200 응답을 거절로 오인하지 않게 오류 코드까지 본다.
      await assert.rejects(request(port, { path: '/api/health' }), (e) => e?.code === 'ECONNRESET' || /socket hang up/.test(String(e?.message)));
      await assert.rejects(request(port, { path: '/api/operator/security-lock/status', headers: op }), (e) => e?.code === 'ECONNRESET' || /socket hang up/.test(String(e?.message)));
      assert.equal(res.json.liveAllowed, true);
      assert.equal(res.json.passedCount, 6, JSON.stringify(res.json.sixChecks));
      assert.equal(res.json.runtimeActive, true);
      assert.equal(res.json.auditChainOk, true);
      assert.ok(existsSync(path.join(dir, 'pii-vault.sqlite')), 'live는 디스크 금고를 연다');
    } finally {
      await new Promise((r) => server.close(r));
    }
    assert.deepEqual(walLeft(dir), [], '닫으면 모든 SQLite 연결이 정리된다');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('5-2 live 기동 Fail-Closed: 봉인 · 키 · 비밀키 · TLS 실행 확인 · 어댑터 하나라도 빠지면 서버를 열지 않고 SQLite 자원을 남기지 않는다', () => {
  // 모든 경우에 실제 유효한 TLS 1.3 인증서, 디스크 저장소, 운영자 키를 함께 줘서 각 결함이 단독 원인으로 실패하는지 본다(빠진 조건 id 목록을 정확히 비교)
  const cases = [
    ['봉인 해시 없음', { env: liveEnv({ EXPERIENCE_REVIEW_SEAL_SHA256: undefined }) }, ['1_prelaunch_lock_verified']],
    ['봉인 해시 불일치', { env: liveEnv({ EXPERIENCE_REVIEW_SEAL_EXPECTED_SHA256: randomBytes(32).toString('hex') }) }, ['1_prelaunch_lock_verified']],
    ['잠금 검증 표시 없음', { env: liveEnv({ [LOCK_VERIFIED_ENV_FALLBACK]: undefined }) }, ['1_prelaunch_lock_verified']],
    ['PG 비밀키 없음', { env: liveEnv({ EXPERIENCE_PG_SECRET_KEY: undefined }) }, ['2_key_formats']],
    ['이메일 API 키 없음', { env: liveEnv({ EXPERIENCE_EMAIL_API_KEY: undefined }) }, ['2_key_formats']],
    ['TLS 1.2', { env: liveEnv({ EXPERIENCE_TLS_VERSION: 'TLSv1.2' }) }, ['3_tls']],
    ['HTTPS 전용 아님', { env: liveEnv({ EXPERIENCE_HTTPS_ONLY: 'false' }) }, ['3_tls']],
    ['TLS 실행 확인 없음', { env: liveEnv(), securityLock: { livePaymentAdapter: livePg(), liveEmailAdapter: liveEmail() } }, ['3_tls']],
    // 결제만 live면 이메일 짝 조건(1번)도 함께 빠진다. 3번은 TLS 실행 확인 누락이 유일한 원인이다.
    ['결제만 live이고 TLS 실행 확인 없음', { env: liveEnv({ EXPERIENCE_EMAIL_MODE: undefined }), securityLock: { livePaymentAdapter: livePg() } }, ['1_prelaunch_lock_verified', '3_tls']],
  ];
  const tls = testTls();
  for (const [name, options, expectedIds] of cases) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-fc-'));
    try {
      const env = Object.fromEntries(Object.entries(options.env).filter(([, v]) => v !== undefined));
      const securityLock = options.securityLock ?? { launchConfig: { tlsRuntimeVerified: true }, livePaymentAdapter: livePg(), liveEmailAdapter: liveEmail() };
      assert.throws(
        () => createBookingServer({ dataFile: path.join(dir, 'booking.sqlite'), operatorToken: OP_TOKEN, env, tls, securityLock }),
        (e) => e instanceof FailClosedBootError && JSON.stringify(e.missing.map((m) => m.id).sort()) === JSON.stringify([...expectedIds].sort()),
        name,
      );
      assert.deepEqual(walLeft(dir), [], `${name}: 이미 연 저장소를 닫았다`);
      assert.equal(existsSync(path.join(dir, 'pii-vault.sqlite')), false, `${name}: 금고를 열기 전에 거부`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  // 대조군: 같은 TLS · 디스크 · 운영자 키 구성에서 결함만 없으면 실제로 열린다(위 실패가 다른 원인이 아님을 보인다)
  const okDir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-fc-ok-'));
  try {
    const opened = createBookingServer({
      dataFile: path.join(okDir, 'booking.sqlite'), operatorToken: OP_TOKEN, env: liveEnv(), tls,
      securityLock: { launchConfig: { tlsRuntimeVerified: true }, livePaymentAdapter: livePg(), liveEmailAdapter: liveEmail() },
    });
    assert.equal(opened.securityLock.getStatus().passedCount, 6);
    opened.close();
  } finally {
    rmSync(okDir, { recursive: true, force: true });
  }
  // 키 길이가 틀리면 환경 변수 읽기에서 바로 거부
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-fc-'));
  try {
    assert.throws(() => createBookingServer({ dataFile: path.join(dir, 'booking.sqlite'), env: liveEnv({ EXPERIENCE_PII_KEK_CURRENT: randomBytes(31).toString('hex') }) }),
      (e) => e instanceof FailClosedBootError && e.missing.some((m) => m.id === '2_key_formats'));
    assert.deepEqual(walLeft(dir), []);
    // 기본 잠금이어도 잘못된 키 환경 변수는 거부
    assert.throws(() => createBookingServer({ dataFile: path.join(dir, 'booking.sqlite'), env: { EXPERIENCE_PII_HMAC_KEY_CURRENT: 'short' } }),
      (e) => e instanceof FailClosedBootError);
    assert.deepEqual(walLeft(dir), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('5-3 live와 mock 혼합, 모르는 모드, 어댑터 누락, 모의 어댑터의 live 주입은 모두 기동 거부', () => {
  const full = { launchConfig: { tlsRuntimeVerified: true }, livePaymentAdapter: livePg(), liveEmailAdapter: liveEmail() };
  const isLock = (code) => (e) => e instanceof SecurityLockError && e.code === code;
  assert.throws(() => createBookingServer({ dataFile: null, env: liveEnv({ EXPERIENCE_EMAIL_MODE: 'mock' }), securityLock: full }), isLock('mock_adapter_forbidden_in_live'));
  assert.throws(() => createBookingServer({ dataFile: null, env: {}, securityLock: { paymentMode: 'live', emailMode: 'mock' } }), isLock('mock_adapter_forbidden_in_live'));
  assert.throws(() => createBookingServer({ dataFile: null, env: {}, securityLock: { paymentMode: 'real' } }), isLock('invalid_mode'));
  assert.throws(() => createBookingServer({ dataFile: null, env: liveEnv(), securityLock: { launchConfig: { tlsRuntimeVerified: true } } }), isLock('live_adapter_missing'));
  const mockish = { ...livePg(), isMock: true };
  assert.throws(() => createBookingServer({ dataFile: null, env: liveEnv(), securityLock: { ...full, livePaymentAdapter: mockish } }), isLock('mock_adapter_forbidden_in_live'));
  // tlsRuntimeVerified는 문자열 'true'처럼 애매한 값을 인정하지 않는다(실제 TLS · 디스크 · 운영자 키를 모두 줘서 이것만이 원인)
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-53-'));
  try {
    assert.throws(() => createBookingServer({
      dataFile: path.join(dir, 'b.sqlite'), operatorToken: OP_TOKEN, env: liveEnv(), tls: testTls(), securityLock: { ...full, launchConfig: { tlsRuntimeVerified: 'true' } },
    }), (e) => e instanceof FailClosedBootError && e.missing.length === 1 && e.missing[0].id === '3_tls');
    assert.deepEqual(walLeft(dir), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ───────────── 6. mock 종단간 HTTP ─────────────

test('6-1 mock 이메일 이중 확인 HTTP: GET 2회 비소비, POST 1회 확정, 재확정 409, 응답에 원문 토큰과 이메일 없음', async () => {
  await withServer({ securityLock: { emailMode: 'mock' } }, async ({ server, call }) => {
    const email = 'wire-wait@example.com';
    const req = await call('POST', '/api/security-lock/waitlist/request', { email, purpose: 'waitlist', teamSize: 3, ageOver14: true, consentVersion: 'c-2026.12', consentAccepted: true });
    assert.equal(req.status, 200, req.text);
    assert.equal(req.json.requested, true);
    assert.equal(req.json.purpose, 'waitlist');
    assert.ok(req.json.maskedEmail && !req.json.maskedEmail.includes('wire-wait'));
    const token = server.securityLock.emailAdapter.sent.at(-1).token;
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    const v1 = await call('GET', `/api/security-lock/waitlist/verify?token=${token}`);
    const v2 = await call('GET', `/api/security-lock/waitlist/verify?token=${token}`);
    for (const v of [v1, v2]) {
      assert.equal(v.status, 200, v.text);
      assert.equal(v.json.valid, true);
      assert.equal(v.headers['cache-control'], 'no-store');
      assert.equal(v.headers['referrer-policy'], 'no-referrer');
    }
    const ok = await call('POST', '/api/security-lock/waitlist/verify', { token, csrfToken: v2.json.csrfToken });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(ok.json.confirmed, true);
    const again = await call('POST', '/api/security-lock/waitlist/verify', { token, csrfToken: v1.json.csrfToken });
    assert.equal(again.status, 409);
    assert.equal(again.json.error, 'token_already_used');
    const extra = await call('POST', '/api/security-lock/waitlist/verify', { token, csrfToken: v1.json.csrfToken, actorId: 'ops' });
    assert.equal(extra.status, 400);
    for (const r of [req, v1, v2, ok, again]) {
      assert.equal(r.text.includes(token), false, '원문 확인 토큰 미노출');
      assert.equal(r.text.includes(email), false, '원문 이메일 미노출');
    }
    // 결제는 여전히 잠금
    const order = await call('POST', '/api/security-lock/orders', { orderId: 'ord-mail-only', product: 'orbit04', eventId: 'orbit-x', teamSize: 2, amountKrw: 70_000 });
    assert.equal(order.status, 403);
    assert.equal(order.json.error, LOCKED);
  });
});

test('6-2 mock 결제 HTTP: 주문 → 예매 이중 확인 → 모의 PG → 확정과 자동 발권 → 권한 상승 차단 → 고객 취소와 운영자 주최 측 100% 취소', async () => {
  await withServer({ securityLock: { paymentMode: 'mock', emailMode: 'mock' } }, async ({ server, call }) => {
    const prepareOrder = async (orderId, eventId, startInMs) => {
      await registerEvent(call, eventId, startInMs);
      const created = await call('POST', '/api/security-lock/orders', {
        orderId, product: 'orbit04', eventId, teamSize: 2, amountKrw: 70_000,
      });
      assert.equal(created.status, 200, created.text);
      assert.equal(created.json.amountKrw, 70_000);
      const sessionToken = created.json.orderSessionToken;
      const reqMail = await call('POST', '/api/security-lock/waitlist/request', {
        email: `${orderId}@example.com`, purpose: 'reservation', ageOver19OrGuardian: true, minorCancelNoticeAccepted: true,
        consentVersion: 'c-2026.12', consentAccepted: true, orderId, orderSessionToken: sessionToken,
      });
      assert.equal(reqMail.status, 200, reqMail.text);
      const token = server.securityLock.emailAdapter.sent.at(-1).token;
      const view = await call('GET', `/api/security-lock/waitlist/verify?token=${token}`);
      const done = await call('POST', '/api/security-lock/waitlist/verify', { token, csrfToken: view.json.csrfToken });
      assert.equal(done.status, 200, done.text);
      assert.equal(done.json.orderId, orderId);
      const paymentKey = `pk-${orderId}`;
      server.securityLock.pgAdapter.registerPayment({ paymentKey, orderId, amountKrw: 70_000 });
      const paid = await signedConfirm(call, server.securityLock.webhookSecret, { orderId, paymentKey, webhookEventId: `evt-${orderId}` });
      assert.equal(paid.status, 200, paid.text);
      assert.equal(paid.json.status, 'paid_confirmed');
      assert.equal(paid.json.ticketQueued, true);
      assert.equal(paid.json.ticketResult.issued, 1, '결제 확정 직후 자동 발권');
      assert.equal((await server.ticketStore.summarizeEvent(eventId)).issuedCount, 1);
      for (const r of [created, paid, done]) assert.equal(/ORB4-/.test(r.text), false, '티켓 코드 원문 미노출');
      return sessionToken;
    };

    // 주문 A: 고객 자가 취소(30일 전이라 약정 100%)
    const sessA = await prepareOrder('ord-http-a1', 'orbit-http-a', 30 * DAY);
    const escalations = [
      [{ orderId: 'ord-http-a1', reason: 'host_safety_stop', orderSessionToken: sessA }, 403, 'operator_role_required'],
      [{ orderId: 'ord-http-a1', statutoryWithdrawalEligible: true, orderSessionToken: sessA }, 403, 'operator_role_required'],
      [{ orderId: 'ord-http-a1', actorRole: 'ops_admin', orderSessionToken: sessA }, 400, 'unknown_field'],
      [{ orderId: 'ord-http-a1', operatorSessionToken: 'os1.x.y', orderSessionToken: sessA }, 400, 'unknown_field'],
      [{ orderId: 'ord-http-a1', orderSessionToken: 'A'.repeat(43) }, 403, 'order_ownership_required'],
    ];
    for (const [body, status, code] of escalations) {
      const r = await call('POST', '/api/security-lock/orders/cancel', body);
      assert.equal(r.status, status, JSON.stringify(body));
      assert.equal(r.json.error, code, JSON.stringify(body));
    }
    const wrongKey = await call('POST', '/api/security-lock/orders/cancel', { orderId: 'ord-http-a1', reason: 'host_safety_stop' }, { 'X-Operator-Token': 'wrong-operator-token-0000' });
    assert.equal(wrongKey.status, 401);
    assert.equal(wrongKey.json.error, 'operator_auth_required');
    const emptyKey = await call('POST', '/api/security-lock/orders/cancel', { orderId: 'ord-http-a1', orderSessionToken: sessA }, { 'X-Operator-Token': '' });
    assert.equal(emptyKey.status, 401, '빈 운영자 키 헤더도 고객 경로로 넘어가지 않는다');
    const selfCancel = await call('POST', '/api/security-lock/orders/cancel', { orderId: 'ord-http-a1', orderSessionToken: sessA });
    assert.equal(selfCancel.status, 200, selfCancel.text);
    assert.equal(selfCancel.json.status, 'cancelled');
    assert.equal(selfCancel.json.refundAmountKrw, 70_000);
    assert.ok(selfCancel.json.refundResult.succeeded >= 1);
    assert.equal(selfCancel.json.ticketResult.voided, 1);

    // 주문 B: 시작 10시간 전이라 고객 취소면 0%지만, 운영자가 주최 측 안전 중단으로 100% 환불
    await prepareOrder('ord-http-b1', 'orbit-http-b', 10 * HOUR);
    const hostCancel = await call('POST', '/api/security-lock/orders/cancel', { orderId: 'ord-http-b1', reason: 'host_safety_stop' }, op);
    assert.equal(hostCancel.status, 200, hostCancel.text);
    assert.equal(hostCancel.json.refundRate, 100);
    assert.equal(hostCancel.json.refundAmountKrw, 70_000);
    assert.equal(hostCancel.json.status, 'cancelled');
    assert.equal(hostCancel.json.ticketResult.voided, 1);
    assert.equal((await server.ticketStore.summarizeEvent('orbit-http-b')).refundedCount, 1);
    assert.equal(hostCancel.text.includes(OP_TOKEN), false);
    assert.equal(/os1\./.test(hostCancel.text), false, '서버가 발급한 운영자 세션 증표를 응답에 싣지 않는다');

    // mock 런타임 상태: 금고가 열려 있고 감사 체인이 정상
    const status = await call('GET', '/api/operator/security-lock/status', undefined, op);
    assert.equal(status.json.runtimeActive, true);
    assert.equal(status.json.auditChainOk, true);
    assert.equal(status.json.liveAllowed, false);
  });
});

// ───────────── 7. 소스 비노출 ─────────────

test('7 /src/security-lock/ 아래 파일은 HTTP로 내보내지 않는다(404), 허용된 계산 모듈 둘만 열린다', async () => {
  await withServer({}, async ({ call }) => {
    for (const p of ['/src/security-lock/index.mjs', '/src/security-lock/server-bridge.mjs', '/src/security-lock/pii-vault.mjs',
      '/src/security-lock%2Fserver-bridge.mjs', '/src/ticket-store.mjs', '/security-lock/server-bridge.mjs', '/server.mjs']) {
      const r = await call('GET', p);
      assert.equal(r.status, 404, p);
    }
    assert.equal((await call('GET', '/src/quote-engine.mjs')).status, 200);
    assert.equal((await call('GET', '/src/prelaunch-calc.mjs')).status, 200);
  });
});

// ───────────── 8. 문구 규칙 ─────────────

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === '.data' || name === 'node_modules') continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (/\.(mjs|js|html|css|md)$/.test(name)) out.push(full);
  }
  return out;
}

test('8 F5: exp-booking 전체에 대문자 내부 조어 0건, 새 화면 문구는 네온 확정 문구 그대로이고 가운뎃점과 줄표가 없다', () => {
  const files = walk(APP_DIR);
  assert.ok(files.some((f) => f.endsWith('server-bridge.mjs')));
  for (const f of files) assert.equal(/T2/.test(readFileSync(f, 'utf8')), false, `${path.relative(ROOT, f)}: T2 0건`);

  const html = readFileSync(path.join(APP_DIR, 'public', 'index.html'), 'utf8');
  const js = readFileSync(path.join(APP_DIR, 'public', 'app.mjs'), 'utf8');
  const bridge = readFileSync(path.join(APP_DIR, 'src', 'security-lock', 'server-bridge.mjs'), 'utf8');
  const sec5 = html.slice(html.indexOf('aria-labelledby="h-pre-5"'), html.indexOf('</section>', html.indexOf('aria-labelledby="h-pre-5"')));
  assert.ok(sec5.length > 0);
  const neon = [
    '<h2 class="sec-title" id="h-pre-5">5. 출시 전 보안 잠금 상태와 모의 점검</h2>',
    '실결제와 외부 이메일 발송을 열기 전에 반드시 충족해야 하는 여섯 가지 기동 조건을 실시간으로 확인합니다. 모의 보안 점검은 격리된 메모리 환경에서만 돌며 실제 결제나 외부 발송은 일어나지 않습니다.',
    '<button type="button" class="ghost-dark" id="sec-refresh">잠금 상태 새로고침</button>',
    '<button type="button" class="primary" id="sec-rehearsal">모의 보안 점검 실행</button>',
    'id="sec-status-empty">운영자 인증 키를 입력하면 여섯 가지 보안 잠금 조건과 모의 점검 결과를 확인할 수 있습니다.</li>',
  ];
  for (const s of neon) assert.ok(sec5.includes(s), s);
  for (const s of [
    "'격리된 메모리 환경에서 여섯 단계 보안 점검을 실행하는 중입니다'",
    "'여섯 단계 보안 점검을 모두 통과했습니다 (외부 통신 0건, 실제 저장소 영향 없음)'",
    "'일부 보안 점검 항목에서 오류가 발생했습니다. 아래 세부 내용을 확인해 주세요.'",
    "['충족', '']", "['잠금 대기', 'wait']", "['통과', '']", "['실패', 'stop']",
    "{ id: 'security-rehearsal', title: '모의 보안 점검 실행', hint: '운영자', run: () => { setView('prelaunch'); runSecurityRehearsal(); } }",
  ]) assert.ok(js.includes(s), s);
  assert.equal(/[·—]/.test(sec5), false, '5번 섹션 문구에 가운뎃점과 줄표 0건');
  const jsBlock = js.slice(js.indexOf('// ───────────── 출시 전 보안 잠금 상태와 모의 점검'), js.indexOf('const EVENT_ID_RE'));
  assert.ok(jsBlock.length > 0);
  const quoted = (text) => [...text.matchAll(/'([^'\n]*[가-힣][^'\n]*)'|`([^`\n]*[가-힣][^`\n]*)`/g)].map((m) => m[0]);
  for (const s of [...quoted(jsBlock), ...quoted(bridge)]) assert.equal(/[·—]/.test(s), false, `새 문구에 가운뎃점과 줄표 0건: ${s}`);
  assert.equal(/innerHTML/.test(jsBlock), false, '서버 문자열은 textContent로만 넣는다');
  // 외부 패키지와 외부 네트워크 코드 0건
  assert.equal(/from ['"](?!node:|\.)/.test(bridge), false);
  assert.equal(/\bfetch\(|node:https?|node:net|node:tls/.test(bridge), false);
});

// ───────────── 9. 3자 교차 검수 지적 반영 회귀 시험 ─────────────

const mockBoth = { securityLock: { paymentMode: 'mock', emailMode: 'mock' } };

/** 주문 생성부터 예매 이중 확인까지(결제 직전) */
async function orderReadyToPay(server, call, orderId, eventId, startInMs = 30 * DAY, { verify = true } = {}) {
  await registerEvent(call, eventId, startInMs);
  const created = await call('POST', '/api/security-lock/orders', { orderId, product: 'orbit04', eventId, teamSize: 2, amountKrw: 70_000 });
  assert.equal(created.status, 200, created.text);
  const sessionToken = created.json.orderSessionToken;
  if (verify) {
    const reqMail = await call('POST', '/api/security-lock/waitlist/request', {
      email: `${orderId}@example.com`, purpose: 'reservation', ageOver19OrGuardian: true, minorCancelNoticeAccepted: true,
      consentVersion: 'c-2026.12', consentAccepted: true, orderId, orderSessionToken: sessionToken,
    });
    assert.equal(reqMail.status, 200, reqMail.text);
    const token = server.securityLock.emailAdapter.sent.at(-1).token;
    const view = await call('GET', `/api/security-lock/waitlist/verify?token=${token}`);
    const done = await call('POST', '/api/security-lock/waitlist/verify', { token, csrfToken: view.json.csrfToken });
    assert.equal(done.status, 200, done.text);
  }
  const paymentKey = `pk-${orderId}`;
  server.securityLock.pgAdapter.registerPayment({ paymentKey, orderId, amountKrw: 70_000 });
  return { sessionToken, paymentKey };
}

async function captureConsoleError(fn) {
  const original = console.error;
  const lines = [];
  // 객체 인자도 내부 속성까지 문자열로 펼쳐 개인정보가 섞였는지 실제로 본다
  console.error = (...args) => { lines.push(args.map((a) => (typeof a === 'string' ? a : inspect(a, { depth: 8, showHidden: true, breakLength: Infinity }))).join(' ')); };
  try {
    return { result: await fn(), lines };
  } finally {
    console.error = original;
  }
}

test('GA1 · CA4 고객은 행사 시각을 보낼 수 없고(400), 서버 행사 일정표 값만 원장에 들어가며, 미등록 행사 404 · 상품 불일치 400', async () => {
  const preStart = Date.now() + 20 * DAY;
  const eventCatalog = new Map([['orbit-pre', { product: 'orbit04', eventStartAtMs: preStart, eventEndAtMs: preStart + HOUR }]]);
  await withServer({ securityLock: { paymentMode: 'mock', emailMode: 'mock', eventCatalog } }, async ({ server, call }) => {
    const base = { orderId: 'ord-ev-0001', product: 'orbit04', eventId: 'orbit-ev', teamSize: 2, amountKrw: 70_000 };
    for (const extra of [{ eventStartAtMs: Date.now() + 40 * DAY }, { eventEndAtMs: Date.now() + 40 * DAY }]) {
      const r = await call('POST', '/api/security-lock/orders', { ...base, ...extra });
      assert.equal(r.status, 400);
      assert.equal(r.json.error, 'unknown_field');
    }
    const missing = await call('POST', '/api/security-lock/orders', base);
    assert.equal(missing.status, 404);
    assert.equal(missing.json.error, 'event_not_found');
    // 행사 등록은 운영자 전용이고 시각을 검증한다
    const noAuth = await call('POST', '/api/operator/security-lock/events', { eventId: 'orbit-ev', product: 'orbit04', eventStartAtMs: 1, eventEndAtMs: 2 });
    assert.equal(noAuth.status, 401);
    for (const bad of [
      { eventId: 'orbit-ev', product: 'orbit04', eventStartAtMs: Date.now() + DAY, eventEndAtMs: Date.now() }, { eventId: 'orbit-ev', product: 'orbit04', eventStartAtMs: 'x', eventEndAtMs: 2 },
      { eventId: 'orbit-ev', product: 'nope', eventStartAtMs: 1, eventEndAtMs: 2 }, { eventId: 'BAD ID', product: 'orbit04', eventStartAtMs: 1, eventEndAtMs: 2 },
    ]) assert.equal((await call('POST', '/api/operator/security-lock/events', bad, op)).status, 400, JSON.stringify(bad));
    const { start, end } = await registerEvent(call, 'orbit-ev', 30 * DAY);
    const mismatch = await call('POST', '/api/security-lock/orders', { ...base, product: 'team_talk', teamSize: 12 });
    assert.equal(mismatch.status, 400);
    assert.equal(mismatch.json.error, 'event_product_mismatch');
    const ok = await call('POST', '/api/security-lock/orders', base);
    assert.equal(ok.status, 200, ok.text);
    const row = server.securityLock.runtime.vault.db.prepare('SELECT event_start_at_ms, event_end_at_ms FROM order_contract_ledger WHERE order_id = ?').get('ord-ev-0001');
    assert.equal(Number(row.event_start_at_ms), start, '서버 일정표의 시작 시각');
    assert.equal(Number(row.event_end_at_ms), end, '서버 일정표의 종료 시각');
    // 옵션으로 미리 넣은 일정표도 쓴다
    const pre = await call('POST', '/api/security-lock/orders', { ...base, orderId: 'ord-ev-0002', eventId: 'orbit-pre' });
    assert.equal(pre.status, 200, pre.text);
  });
  assert.throws(() => createSecurityLockBridge({ ticketStore: null, env: {}, options: { securityLock: { eventCatalog: { 'orbit-x': { product: 'orbit04', eventStartAtMs: 5, eventEndAtMs: 1 } } } } }),
    (e) => e instanceof SecurityLockError && e.code === 'invalid_event_catalog');
});

test('GA2 live는 메모리 DB로 열지 않고(6_stores), vaultOptions.dataFile로 금고 위치를 바꿀 수 없다', async () => {
  const full = { launchConfig: { tlsRuntimeVerified: true }, livePaymentAdapter: livePg(), liveEmailAdapter: liveEmail() };
  const is6 = (e) => e instanceof FailClosedBootError && e.missing.some((m) => m.id === '6_stores' && /메모리 DB/.test(m.detail));
  const tls = testTls();
  assert.throws(() => createBookingServer({ dataFile: null, operatorToken: OP_TOKEN, env: liveEnv(), tls, securityLock: full }), is6);
  for (const vaultDataFile of [null, '', ':memory:']) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-ga2-'));
    try {
      assert.throws(() => createBookingServer({ dataFile: path.join(dir, 'b.sqlite'), operatorToken: OP_TOKEN, env: liveEnv(), tls, securityLock: { ...full, vaultDataFile } }), is6, String(vaultDataFile));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-ga2-'));
  try {
    // 티켓 저장소만 메모리여도 거부
    assert.throws(() => createBookingServer({ dataFile: path.join(dir, 'b.sqlite'), ticketDataFile: null, operatorToken: OP_TOKEN, env: liveEnv(), tls, securityLock: full }), is6);
    // vaultOptions.dataFile은 무시되고 정해진 디스크 위치에 금고가 열린다
    const server = createBookingServer({
      dataFile: path.join(dir, 'b.sqlite'), operatorToken: OP_TOKEN, env: liveEnv(), tls, securityLock: { ...full, vaultOptions: { dataFile: ':memory:' } },
    });
    try {
      assert.ok(existsSync(path.join(dir, 'pii-vault.sqlite')), '덮어쓰기 차단: 디스크 금고');
    } finally { await new Promise((resolve) => server.close(() => resolve())); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('GA3 평문 http 서버는 tlsRuntimeVerified: true여도 live를 열지 않고, 신뢰 프록시 TLS 확인이 있을 때만 예외', async () => {
  const full = { launchConfig: { tlsRuntimeVerified: true }, livePaymentAdapter: livePg(), liveEmailAdapter: liveEmail() };
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-ga3-'));
  try {
    const is3 = (e) => e instanceof FailClosedBootError && e.missing.some((m) => m.id === '3_tls');
    assert.throws(() => createBookingServer({ dataFile: path.join(dir, 'b.sqlite'), operatorToken: OP_TOKEN, env: liveEnv(), securityLock: full }), is3);
    // 신뢰 프록시를 켜지 않고 프록시 TLS 확인만 주면 인정하지 않는다
    assert.throws(() => createBookingServer({
      dataFile: path.join(dir, 'b.sqlite'), operatorToken: OP_TOKEN, env: liveEnv(), securityLock: { ...full, launchConfig: { tlsRuntimeVerified: true, trustedProxyTlsVerified: true } },
    }), is3);
    assert.throws(() => createBookingServer({ dataFile: path.join(dir, 'b.sqlite'), operatorToken: OP_TOKEN, env: liveEnv(), tls: { key: testTls().key }, securityLock: full }), TypeError);
    const viaProxy = createBookingServer({
      dataFile: path.join(dir, 'b.sqlite'), operatorToken: OP_TOKEN, env: liveEnv(), trustProxy: true,
      securityLock: { ...full, launchConfig: { tlsRuntimeVerified: true, trustedProxyTlsVerified: true } },
    });
    await new Promise((resolve) => viaProxy.close(() => resolve()));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('GA4 확인 메일 링크(verifyUrl)를 JSON 클라이언트로 열면 200과 csrfToken이 오고, 기존 API 주소도 JSON 그대로다', async () => {
  await withServer({ securityLock: { emailMode: 'mock' } }, async ({ server, call }) => {
    const r = await call('POST', '/api/security-lock/waitlist/request', { email: 'link@example.com', purpose: 'waitlist', teamSize: 2, ageOver14: true, consentVersion: 'c1', consentAccepted: true });
    assert.equal(r.status, 200, r.text);
    const { verifyUrl, token } = server.securityLock.emailAdapter.sent[0];
    assert.ok(verifyUrl.startsWith('/experience/verify-email?token='), verifyUrl);
    const opened = await call('GET', verifyUrl, undefined, { Accept: 'application/json' });
    assert.equal(opened.status, 200, opened.text);
    assert.equal(opened.json.valid, true);
    assert.equal(typeof opened.json.csrfToken, 'string');
    assert.equal(opened.headers['cache-control'], 'no-store');
    assert.equal(opened.text.includes(token), false);
    const api = await call('GET', `/api/security-lock/waitlist/verify?token=${token}`);
    assert.equal(api.status, 200, api.text);
    assert.equal(api.json.valid, true, 'API 주소는 Accept와 상관없이 JSON 계약 그대로');
  });
});

test('GA5 · CA2 발권 실패는 삼키지 않고 기록하며 ticketSyncPending, 운영자 수동 재처리가 마저 발권한다(주기 타이머 경쟁 없음)', async () => {
  // 수동 재처리 구간에 주기 타이머가 끼어들지 않도록 간격을 길게 둔다
  await withServer({ ...mockBoth, outboxIntervalMs: 60_000 }, async ({ server, call }) => {
    const secret = server.securityLock.webhookSecret;
    const realIssue = server.ticketStore.issueTicket;
    server.ticketStore.issueTicket = async () => { throw Object.assign(new Error('disk full for buyer@example.com'), { code: 'issue_failed_probe' }); };
    const { paymentKey } = await orderReadyToPay(server, call, 'ord-ga5-001', 'orbit-ga5');
    const { result: paid, lines } = await captureConsoleError(() => signedConfirm(call, secret, { orderId: 'ord-ga5-001', paymentKey, webhookEventId: 'evt-ga5-001' }));
    assert.equal(paid.status, 200, paid.text);
    assert.equal(paid.json.status, 'paid_confirmed');
    assert.equal(paid.json.ticketSyncPending, true, '발권 실패를 알린다');
    assert.ok(lines.some((l) => l.includes('ord-ga5-001')), '오류를 기록한다');
    assert.equal(lines.some((l) => l.includes('buyer@example.com')), false, '기록은 이메일을 가린다');
    assert.equal(paid.text.includes('buyer@example.com'), false);
    server.ticketStore.issueTicket = realIssue;
    // 운영자 수동 재처리
    const noAuth = await call('POST', '/api/operator/security-lock/outbox/process', {});
    assert.equal(noAuth.status, 401);
    const manual = await call('POST', '/api/operator/security-lock/outbox/process', { orderId: 'ord-ga5-001' }, op);
    assert.equal(manual.status, 200, manual.text);
    assert.equal(manual.json.ticketResult.issued, 1);
    assert.equal((await server.ticketStore.summarizeEvent('orbit-ga5')).issuedCount, 1);
    // 재전송(같은 웹훅)은 발권 아웃박스를 다시 돌려도 중복 발권하지 않는다
    const replay = await signedConfirm(call, secret, { orderId: 'ord-ga5-001', paymentKey, webhookEventId: 'evt-ga5-001' });
    assert.equal(replay.status, 200, replay.text);
    assert.equal((await server.ticketStore.summarizeEvent('orbit-ga5')).issuedCount, 1);
  });
});

test('GA5 · CB4 주기 재처리: 짧은 간격 서버에서 실패한 발권을 타이머가 마저 처리한다', async () => {
  await withServer({ ...mockBoth, outboxIntervalMs: 40 }, async ({ server, call }) => {
    const secret = server.securityLock.webhookSecret;
    const realIssue = server.ticketStore.issueTicket;
    server.ticketStore.issueTicket = async () => { throw Object.assign(new Error('again'), { code: 'issue_failed_probe' }); };
    const second = await orderReadyToPay(server, call, 'ord-ga5-002', 'orbit-ga5b');
    const { result: paid2 } = await captureConsoleError(() => signedConfirm(call, secret, { orderId: 'ord-ga5-002', paymentKey: second.paymentKey, webhookEventId: 'evt-ga5-002' }));
    assert.equal(paid2.json.ticketSyncPending, true);
    server.ticketStore.issueTicket = realIssue;
    for (let i = 0; i < 100 && (await server.ticketStore.summarizeEvent('orbit-ga5b')).issuedCount === 0; i += 1) await new Promise((r) => setTimeout(r, 20));
    assert.equal((await server.ticketStore.summarizeEvent('orbit-ga5b')).issuedCount, 1, '주기 재처리가 발권');
  });
});

test('GA5 보상 환불(연락처 미확인 결제)은 확정 요청 안에서 바로 환불 아웃박스를 실행한다', async () => {
  await withServer(mockBoth, async ({ server, call }) => {
    const { paymentKey } = await orderReadyToPay(server, call, 'ord-comp-01', 'orbit-comp', 30 * DAY, { verify: false });
    const r = await signedConfirm(call, server.securityLock.webhookSecret, { orderId: 'ord-comp-01', paymentKey, webhookEventId: 'evt-comp-01' });
    assert.equal(r.status, 200, r.text);
    // 보상 환불까지 끝난 원장의 최신 상태를 그대로 알린다
    assert.equal(r.json.status, 'failed_compensated');
    assert.equal(r.json.reason, 'unverified_contact');
    assert.equal(server.securityLock.runtime.vault.db.prepare('SELECT status FROM order_contract_ledger WHERE order_id = ?').get('ord-comp-01').status, 'failed_compensated');
    assert.ok(r.json.refundResult.succeeded >= 1, JSON.stringify(r.json));
    assert.equal(server.securityLock.pgAdapter.cancelCalls.length, 1, '모의 PG 취소 1회');
  });
});

test('GA6 결제 확정 실패(ok: false, manualReviewRequired)는 200 ok: true로 둔갑하지 않고 409로 그대로 전한다', async () => {
  await withServer(mockBoth, async ({ server, call }) => {
    server.securityLock.pgAdapter.registerPayment({ paymentKey: 'pk-ghost-01', orderId: 'ord-ghost-01', amountKrw: 70_000 });
    const r = await signedConfirm(call, server.securityLock.webhookSecret, { orderId: 'ord-ghost-01', paymentKey: 'pk-ghost-01', webhookEventId: 'evt-ghost-01' });
    assert.equal(r.status, 409, r.text);
    assert.equal(r.json.ok, false);
    assert.equal(r.json.manualReviewRequired, true);
    assert.equal(r.json.reason, 'order_missing');
    assert.equal(r.json.orderId, 'ord-ghost-01');
  });
});

test('GA7 · A1 · CA5 웹훅 서명: 없음 · 틀림 · 오래됨은 401, 본문 서명 칸은 400, live는 웹훅 비밀키 없이 기동 거부', async () => {
  await withServer(mockBoth, async ({ server, call }) => {
    const secret = server.securityLock.webhookSecret;
    assert.match(secret, /^[0-9a-f]{64}$/, 'mock은 32바이트 일회용 비밀키');
    const { paymentKey } = await orderReadyToPay(server, call, 'ord-sig-001', 'orbit-sig');
    const body = { orderId: 'ord-sig-001', paymentKey, webhookEventId: 'evt-sig-001' };
    const nosig = await call('POST', '/api/security-lock/orders/confirm', body);
    assert.equal(nosig.status, 401);
    assert.equal(nosig.json.error, 'webhook_signature_invalid');
    const wrong = await signedConfirm(call, `wrong-${secret}`, body);
    assert.equal(wrong.status, 401);
    assert.equal(wrong.json.error, 'webhook_signature_invalid');
    const old = await signedConfirm(call, secret, body, { tsSec: Math.floor(Date.now() / 1000) - 3600 });
    assert.equal(old.status, 401);
    // 서명은 본문 원문 그대로 확인한다: 정상과 같은 v1= 형식으로 서명한 뒤 본문을 바꾸면 거부
    const ts = Math.floor(Date.now() / 1000);
    const signedRaw = JSON.stringify(body);
    const sendRaw = (rawPayload, signOver = signedRaw) => request(server.address().port, {
      method: 'POST', path: '/api/security-lock/orders/confirm', rawPayload,
      headers: { 'x-webhook-signature': `v1=${signWebhookPayload(signOver, ts, secret)}`, 'x-webhook-timestamp': String(ts) },
    });
    const tampered = await sendRaw(JSON.stringify({ ...body, webhookEventId: 'evt-sig-002' }));
    assert.equal(tampered.status, 401);
    assert.equal(tampered.json.error, 'webhook_signature_invalid');
    // JSON 값은 똑같고 공백과 줄바꿈만 다른 원문도 서명이 맞지 않는다(파싱 뒤 다시 만든 문자열이 아니라 받은 바이트로 확인한다)
    const reformatted = JSON.stringify(body, null, 2);
    assert.deepEqual(JSON.parse(reformatted), JSON.parse(signedRaw), '값은 같다');
    assert.notEqual(reformatted, signedRaw);
    const spaced = await sendRaw(reformatted);
    assert.equal(spaced.status, 401, spaced.text);
    assert.equal(spaced.json.error, 'webhook_signature_invalid');
    const inBody = await signedConfirm(call, secret, { ...body, webhookSignature: 'x' });
    assert.equal(inBody.status, 400);
    assert.equal(inBody.json.error, 'unknown_field');
    assert.equal(server.securityLock.runtime.vault.db.prepare('SELECT COUNT(*) AS n FROM webhook_events').get().n, 0, '서명 없는 요청은 웹훅 기록 0건');
    // 대조: 같은 줄바꿈 원문을 그 바이트 그대로 서명하면 통과한다(거부 원인이 서명 대상 바이트 차이뿐임을 보인다)
    const ok = await sendRaw(reformatted, reformatted);
    assert.equal(ok.status, 200, ok.text);
    assert.equal(ok.json.status, 'paid_confirmed');
    const status = await call('GET', '/api/operator/security-lock/status', undefined, op);
    assert.equal(status.text.includes(secret), false, '웹훅 비밀키는 HTTP로 나가지 않는다');
  });
  // live: 웹훅 비밀키가 없거나 짧으면 기동 거부
  const full = { launchConfig: { tlsRuntimeVerified: true }, livePaymentAdapter: livePg(), liveEmailAdapter: liveEmail() };
  for (const patch of [{ EXPERIENCE_WEBHOOK_SECRET: undefined }, { EXPERIENCE_WEBHOOK_SECRET: 'short-secret' }, { EXPERIENCE_WEBHOOK_SECRET: 'has space in secret value' }]) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-ga7-'));
    try {
      const env = Object.fromEntries(Object.entries(liveEnv(patch)).filter(([, v]) => v !== undefined));
      assert.throws(() => createBookingServer({ dataFile: path.join(dir, 'b.sqlite'), operatorToken: OP_TOKEN, env, tls: testTls(), securityLock: full }),
        (e) => e instanceof FailClosedBootError && e.missing.some((m) => m.id === '2_key_formats'), JSON.stringify(patch));
      assert.equal(existsSync(path.join(dir, 'pii-vault.sqlite')), false, '금고를 열기 전에 거부');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  // 상태 화면의 2번 조건도 웹훅 비밀키 준비 여부를 반영한다
  const ticketStore = openTicketStore(null);
  try {
    const keysOnly = { EXPERIENCE_PII_KEK_CURRENT: hex32(), EXPERIENCE_PII_HMAC_KEY_CURRENT: hex32(), EXPERIENCE_PG_SECRET_KEY: `pg_secret_${hex32()}`, EXPERIENCE_EMAIL_API_KEY: `mail_key_${hex32()}` };
    const a = createSecurityLockBridge({ ticketStore, env: keysOnly });
    assert.equal(a.getStatus().sixChecks.find((c) => c.id === '2_key_formats').ok, false);
    const b = createSecurityLockBridge({ ticketStore, env: { ...keysOnly, EXPERIENCE_WEBHOOK_SECRET: `whsec_${hex32()}` } });
    assert.equal(b.getStatus().sixChecks.find((c) => c.id === '2_key_formats').ok, true);
    assert.equal(b.webhookSecret, null, '잠금 상태에서는 비밀키를 노출하지 않는다');
  } finally { ticketStore.close(); }
});

test('GA8 결제 발권 티켓을 기존 체크인 API로 입장시키면 원장에 입장이 기록되어 고객 자가 취소가 409 already_checked_in', async () => {
  await withServer(mockBoth, async ({ server, call }) => {
    const { sessionToken, paymentKey } = await orderReadyToPay(server, call, 'ord-chk-001', 'orbit-chk', 30 * DAY);
    const paid = await signedConfirm(call, server.securityLock.webhookSecret, { orderId: 'ord-chk-001', paymentKey, webhookEventId: 'evt-chk-001' });
    assert.equal(paid.json.ticketResult.issued, 1);
    const row = server.ticketStore.db.prepare('SELECT * FROM tickets').all();
    assert.equal(row.length, 1);
    // 시험에서만 원장의 티켓 코드를 풀어 현장 스캔을 흉내 낸다
    const { vault } = server.securityLock.runtime;
    const ledger = vault.db.prepare('SELECT * FROM order_contract_ledger WHERE order_id = ?').get('ord-chk-001');
    const dek = vault.openEnvelope('order_contract_ledger', 'ord-chk-001', ledger);
    const code = vault.dec(dek, 'order_contract_ledger', 'ord-chk-001', 'ticket_code_enc', ledger.ticket_code_enc);
    dek.fill(0);
    const checkin = await call('POST', '/api/tickets/checkin', { code: code.toLowerCase(), eventId: 'orbit-chk' }, op);
    assert.equal(checkin.status, 200, checkin.text);
    assert.equal(checkin.json.checkedIn, true);
    assert.ok(Number(vault.db.prepare('SELECT checked_in_at_ms FROM order_contract_ledger WHERE order_id = ?').get('ord-chk-001').checked_in_at_ms) > 0, '원장 입장 시각 기록');
    const cancel = await call('POST', '/api/security-lock/orders/cancel', { orderId: 'ord-chk-001', orderSessionToken: sessionToken });
    assert.equal(cancel.status, 409, cancel.text);
    assert.equal(cancel.json.error, 'already_checked_in');
    // 결제 주문이 없는 현장 수동 발급 티켓은 기존 경로로 입장
    const manual = await call('POST', '/api/tickets/issue', { eventId: 'orbit-walkin', teamSize: 2, paidAmount: 70_000 }, op);
    assert.equal(manual.status, 200, manual.text);
    const walk = await call('POST', '/api/tickets/checkin', { code: manual.json.code, eventId: 'orbit-walkin' }, op);
    assert.equal(walk.status, 200, walk.text);
    // 주문 번호를 직접 주면 그 주문 잠금 경로로 간다(없는 주문은 404)
    const ghost = await call('POST', '/api/tickets/checkin', { code: manual.json.code, eventId: 'orbit-walkin', orderId: 'ord-none-01' }, op);
    assert.equal(ghost.status, 404);
  });
});

test('GA9 수동 발권은 결제 자동 발권 전용 멱등성 키 접두어(pg-order:)를 쓸 수 없다', async () => {
  await withServer({}, async ({ server, call }) => {
    for (const key of ['pg-order:ord-1', 'PG-ORDER:ord-1', ' pg-order:x']) {
      const r = await call('POST', '/api/tickets/issue', { eventId: 'orbit-res', teamSize: 2, paidAmount: 70_000, idempotencyKey: key }, op);
      assert.equal(r.status, 400, key);
      assert.equal(r.json.error, 'reserved_idempotency_key');
    }
    assert.equal(Number(server.ticketStore.db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n), 0);
    const ok = await call('POST', '/api/tickets/issue', { eventId: 'orbit-res', teamSize: 2, paidAmount: 70_000, idempotencyKey: 'walkin-1' }, op);
    assert.equal(ok.status, 200, ok.text);
  });
});

test('GA10 결제만 live이고 이메일이 잠금이면 기동 거부, 이메일 잠금 상태의 모의 결제 주문도 403', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-ga10-'));
  try {
    const env = Object.fromEntries(Object.entries(liveEnv({ EXPERIENCE_EMAIL_MODE: undefined })).filter(([, v]) => v !== undefined));
    assert.throws(() => createBookingServer({ dataFile: path.join(dir, 'b.sqlite'), operatorToken: OP_TOKEN, env, tls: testTls(), securityLock: { launchConfig: { tlsRuntimeVerified: true }, livePaymentAdapter: livePg() } }),
      (e) => e instanceof FailClosedBootError && e.missing.some((m) => m.id === '1_prelaunch_lock_verified' && /이메일 이중 확인/.test(m.detail)));
    assert.equal(existsSync(path.join(dir, 'pii-vault.sqlite')), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  await withServer({ securityLock: { paymentMode: 'mock' } }, async ({ call }) => {
    const r = await call('POST', '/api/security-lock/orders', { orderId: 'ord-noemail', product: 'orbit04', eventId: 'orbit-x', teamSize: 2, amountKrw: 70_000 });
    assert.equal(r.status, 403);
    assert.equal(r.json.error, LOCKED);
  });
});

test('GA11 unknown_field 오류는 클라이언트가 보낸 키 이름(이메일 · 토큰)을 되비치지 않는다', async () => {
  const leak = 'leak.person@example.com';
  await withServer(mockBoth, async ({ call }) => {
    for (const [url, headers] of [['/api/operator/security-lock/rehearsal', op], ['/api/security-lock/orders', {}], ['/api/security-lock/waitlist/verify', {}],
      ['/api/tickets/checkin', op], ['/api/quote/team-talk', {}], ['/api/waitlist/orbit04', {}]]) {
      const r = await call('POST', url, { [leak]: 1 }, headers);
      assert.equal(r.status, 400, url);
      assert.equal(r.json.error, 'unknown_field', url);
      assert.equal(r.text.includes(leak), false, `${url} 키 이름 미반사`);
      assert.equal(r.json.message, '받지 않는 항목이 포함되어 있습니다.');
    }
  });
});

test('GA12 live 기동이 봉인 불일치로 실패하면 기존 디스크 금고 파일은 1바이트도 바뀌지 않고 만료 행도 그대로 남는다', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-ga12-'));
  const vaultFile = path.join(dir, 'pii-vault.sqlite');
  try {
    const env = liveEnv({ EXPERIENCE_REVIEW_SEAL_EXPECTED_SHA256: randomBytes(32).toString('hex') });
    const keys = { kekCurrent: env.EXPERIENCE_PII_KEK_CURRENT, hmacCurrent: env.EXPERIENCE_PII_HMAC_KEY_CURRENT };
    // 같은 키로 디스크 금고를 만들고 만료 시각이 지난 확인 대기 행 1건을 넣어 둔다
    const seed = createSecurityLock({ dataFile: vaultFile, keys, paymentMode: 'prelaunch_stub', emailMode: 'prelaunch_stub' });
    seed.vault.db.prepare(`INSERT INTO email_verification_pending (id, token_hash, email_hmac, hmac_key_version, purpose, kek_version, wrapped_dek, encrypted_payload, created_at_ms, expires_at_ms)
      VALUES ('probe-1', 'hash-1', 'hmac-1', 'v1', 'waitlist', 'v1', 'x', 'y', ?, ?)`).run(Date.now() - 10_000, Date.now() - 1000);
    seed.close();
    const digest = () => createHash('sha256').update(readFileSync(vaultFile)).digest('hex');
    const before = { hash: digest(), files: readdirSync(dir).sort() };
    assert.throws(() => createBookingServer({
      dataFile: path.join(dir, 'booking.sqlite'), operatorToken: OP_TOKEN, env, tls: testTls(),
      securityLock: { launchConfig: { tlsRuntimeVerified: true }, livePaymentAdapter: livePg(), liveEmailAdapter: liveEmail() },
    }), (e) => e instanceof FailClosedBootError && e.missing.some((m) => m.id === '1_prelaunch_lock_verified'));
    assert.equal(digest(), before.hash, '금고 파일 무손상');
    assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith('pii-vault')).sort(), before.files.filter((f) => f.startsWith('pii-vault')), 'WAL · SHM도 새로 생기지 않는다');
    const db = new DatabaseSync(vaultFile, { readOnly: true });
    try {
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM email_verification_pending WHERE id = 'probe-1'").get().n, 1, '만료 행이 지워지지 않았다');
    } finally { db.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('GA13 mock 모드는 디스크 티켓 저장소나 디스크 금고와 함께 열지 않는다', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-ga13-'));
  const isMockDisk = (e) => e instanceof SecurityLockError && e.code === 'mock_disk_store_forbidden';
  try {
    assert.throws(() => createBookingServer({ dataFile: path.join(dir, 'b.sqlite'), env: {}, ...mockBoth }), isMockDisk);
    assert.throws(() => createBookingServer({ dataFile: null, env: {}, securityLock: { emailMode: 'mock', vaultDataFile: path.join(dir, 'v.sqlite') } }), isMockDisk);
    assert.equal(existsSync(path.join(dir, 'pii-vault.sqlite')), false);
    assert.equal(existsSync(path.join(dir, 'v.sqlite')), false);
    assert.deepEqual(walLeft(dir), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('GA14 X-Forwarded-For는 신뢰 프록시를 켜고 바로 앞이 신뢰 프록시일 때만 읽는다', async () => {
  const fake = (remoteAddress, xff) => ({ socket: { remoteAddress }, headers: xff === undefined ? {} : { 'x-forwarded-for': xff } });
  assert.equal(resolveClientIp(fake('127.0.0.1', '203.0.113.9')), '127.0.0.1', '기본은 헤더 무시');
  assert.equal(resolveClientIp(fake('198.51.100.7', '203.0.113.9'), { trustProxy: true }), '198.51.100.7', '신뢰하지 않는 연결의 헤더 무시');
  assert.equal(resolveClientIp(fake('127.0.0.1', '6.6.6.6, 203.0.113.9'), { trustProxy: true }), '203.0.113.9', '가장 오른쪽의 신뢰 프록시 아닌 IP');
  assert.equal(resolveClientIp(fake('127.0.0.1', '203.0.113.9, ::1'), { trustProxy: true }), '203.0.113.9');
  assert.equal(resolveClientIp(fake('127.0.0.1', '2001:db8::1'), { trustProxy: true }), '2001:db8::1');
  assert.equal(resolveClientIp(fake('127.0.0.1', 'not-an-ip'), { trustProxy: true }), '127.0.0.1', '깨진 값은 믿지 않는다');
  assert.equal(resolveClientIp(fake('127.0.0.1'), { trustProxy: true }), '127.0.0.1');
  assert.equal(resolveClientIp({ socket: {}, headers: {} }), 'unknown');
});

test('GA15 · A2 공개 상태 · 티켓 집계 · 헬스는 실제 연동 모드를 반영하고, 기본 잠금은 기존 응답 그대로', async () => {
  await withServer({}, async ({ call }) => {
    const s = (await call('GET', '/api/prelaunch/status')).json;
    assert.equal(s.paymentMode, 'prelaunch_stub');
    assert.equal(s.salesOpen, false);
    assert.equal(s.gates.length, 5);
    assert.equal('emailMode' in s, false, '기본 잠금 응답은 바뀌지 않는다');
    assert.equal((await call('GET', '/api/health')).json.mode, '사전 검증판 · 온라인 결제 및 외부 발송 미연동');
    assert.equal((await call('GET', '/api/tickets/summary', undefined, op)).json.paymentMode, 'prelaunch_stub');
  });
  await withServer(mockBoth, async ({ call }) => {
    const s = (await call('GET', '/api/prelaunch/status')).json;
    assert.equal(s.paymentMode, 'mock');
    assert.equal(s.emailMode, 'mock');
    assert.equal(s.salesOpen, false);
    assert.equal((await call('GET', '/api/health')).json.mode, '로컬 모의 검증 · 외부 결제 및 발송 미연동');
    assert.equal((await call('GET', '/api/tickets/summary', undefined, op)).json.paymentMode, 'mock');
  });
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-ga15-'));
  try {
    const tls = testTls();
    const server = createBookingServer({
      dataFile: path.join(dir, 'b.sqlite'), operatorToken: OP_TOKEN, env: liveEnv(), tls,
      securityLock: { launchConfig: { tlsRuntimeVerified: true }, livePaymentAdapter: livePg(), liveEmailAdapter: liveEmail() },
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try {
      const port = server.address().port;
      const s = (await request(port, { path: '/api/prelaunch/status', tls: { ca: tls.cert } })).json;
      assert.equal(s.paymentMode, 'live');
      assert.equal(s.emailMode, 'live');
      assert.equal(s.salesOpen, true);
      assert.equal((await request(port, { path: '/api/health', tls: { ca: tls.cert } })).json.mode, '실서비스 · 출시 전 보안 잠금 검증 완료');
      assert.equal((await request(port, { path: '/api/tickets/summary', headers: op, tls: { ca: tls.cert } })).json.paymentMode, 'live');
    } finally { await new Promise((r) => server.close(r)); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('GA16 · CA1 · A4 격리 환경 열기 실패: 6단계 정확히(중복 0건), 실서비스 차단 단계는 1번만, 오류 문구의 이메일은 가린다', async () => {
  const ticketStore = openTicketStore(null);
  const bridge = createSecurityLockBridge({
    ticketStore, env: {},
    rehearsalOpenLock: () => { throw Object.assign(new Error('open failed for secret.owner@example.com'), { code: 'vault_open_failed' }); },
  });
  try {
    const r = await bridge.runIsolatedRehearsal();
    assert.equal(r.steps.length, 6);
    assert.deepEqual(r.steps.map((x) => x.id), Object.keys(REHEARSAL_STEP_LABELS));
    assert.equal(new Set(r.steps.map((x) => x.id)).size, 6, '중복 단계 0건');
    assert.equal(r.steps.filter((x) => x.id === 'fail_closed_gate').length, 1);
    assert.equal(r.steps.find((x) => x.id === 'fail_closed_gate').ok, true);
    assert.equal(r.passedSteps, 1);
    assert.equal(r.allPassed, false);
    for (const step of r.steps.slice(0, 5)) {
      assert.equal(step.ok, false);
      assert.match(step.detail, /vault_open_failed/);
      assert.equal(step.detail.includes('secret.owner@example.com'), false, '이메일 원문 가림');
    }
  } finally {
    bridge.close();
    ticketStore.close();
  }
});

test('GA17 · CB3 격리 점검은 확정된 실제 1건의 키 회전 · 블라인드 인덱스 재계산과 만료 대기 행의 실제 파기를 잰다(격리 금고 DB 직접 대조)', async () => {
  const ticketStore = openTicketStore(null);
  const observed = { rewrap: [], rehash: [], purge: [] };
  const rows = (db) => db.prepare('SELECT id, kek_version, email_hmac, hmac_key_version FROM pii_waitlist_verified ORDER BY id').all().map((r) => ({ ...r }));
  const changedBy = (before, after, col) => after.filter((a) => { const b = before.find((x) => x.id === a.id); return b && b[col] !== a[col]; }).length;
  const bridge = createSecurityLockBridge({
    ticketStore, env: {},
    // 시험 전용 훅: 격리 금고를 그대로 열고, 회전 · 재계산 · 파기 배치 전후의 실제 DB 행을 관찰한다
    rehearsalOpenLock: (args) => {
      const lock = createSecurityLock(args);
      const { vault } = lock;
      const rewrap = vault.rewrapTableDeks.bind(vault);
      const rehash = vault.rehashTableBlindIndexes.bind(vault);
      const purge = vault.runLightweightPurge.bind(vault);
      vault.rewrapTableDeks = async (table, ...rest) => {
        const before = table === 'pii_waitlist_verified' ? rows(vault.db) : null;
        const result = await rewrap(table, ...rest);
        if (before) observed.rewrap.push({ before, after: rows(vault.db), result });
        return result;
      };
      vault.rehashTableBlindIndexes = async (table, ...rest) => {
        const before = rows(vault.db);
        const result = await rehash(table, ...rest);
        observed.rehash.push({ before, after: rows(vault.db), result });
        return result;
      };
      vault.runLightweightPurge = async (...rest) => {
        const expiredBefore = Number(vault.db.prepare('SELECT COUNT(*) AS n FROM email_verification_pending WHERE expires_at_ms <= ?').get(Date.now()).n);
        const result = await purge(...rest);
        const expiredAfter = Number(vault.db.prepare('SELECT COUNT(*) AS n FROM email_verification_pending WHERE expires_at_ms <= ?').get(Date.now()).n);
        observed.purge.push({ expiredBefore, expiredAfter, result });
        return result;
      };
      return lock;
    },
  });
  try {
    const r = await bridge.runIsolatedRehearsal();
    assert.equal(r.allPassed, true, JSON.stringify(r.steps));
    const byId = Object.fromEntries(r.steps.map((x) => [x.id, x]));
    assert.match(byId.double_optin.detail, /확정된 [1-9]\d*건의 키 회전과 블라인드 인덱스 재계산/);
    assert.match(byId.refund_and_purge.detail, /만료된 확인 대기 [1-9]\d*건이 실제로 파기/);
    // 키 회전: 확정 행 1건의 kek_version이 v1에서 v2로 정확히 1건 바뀌었다
    const rot = observed.rewrap.filter((o) => o.before.length > 0);
    assert.equal(rot.length, 1);
    assert.equal(changedBy(rot[0].before, rot[0].after, 'kek_version'), 1, 'kek_version 변경 정확히 1건');
    assert.deepEqual(rot[0].before.map((x) => x.kek_version), ['v1']);
    assert.deepEqual(rot[0].after.map((x) => x.kek_version), ['v2']);
    // 블라인드 인덱스: 모든 재계산 호출을 합쳐 email_hmac이 정확히 1건 바뀌고, 키 판도 v2로 올라갔다
    assert.equal(observed.rehash.reduce((n, o) => n + changedBy(o.before, o.after, 'email_hmac'), 0), 1, 'email_hmac 재계산 정확히 1건');
    assert.deepEqual(observed.rehash.at(-1).after.map((x) => x.hmac_key_version), ['v2']);
    // 파기: 만료 행이 있었고, 배치 뒤 남은 만료 행은 0건
    assert.equal(observed.purge.length, 1);
    assert.ok(observed.purge[0].expiredBefore >= 1);
    assert.equal(observed.purge[0].expiredAfter, 0, '만료 행 잔여 0건');
  } finally {
    bridge.close();
    ticketStore.close();
  }
});

test('GA18 · CA3 live 서버에서 격리 점검을 돌려도 실제 결제 · 이메일 어댑터와 fetch 호출은 0건이다', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-ga18-'));
  const spy = { pg: 0, mail: 0, fetch: 0 };
  const pg = {
    getPayment: async () => { spy.pg += 1; return null; },
    confirmPayment: async () => { spy.pg += 1; throw new Error('no'); },
    cancelPayment: async () => { spy.pg += 1; throw new Error('no'); },
  };
  const mail = { sendVerificationEmail: async () => { spy.mail += 1; throw new Error('no'); } };
  const originalFetch = globalThis.fetch;
  // 외부 네트워크로 절대 나가지 않게, 불리면 바로 오류를 던진다
  globalThis.fetch = async () => { spy.fetch += 1; throw new Error('unexpected_network_fetch'); };
  try {
    const tls = testTls();
    const server = createBookingServer({
      dataFile: path.join(dir, 'b.sqlite'), operatorToken: OP_TOKEN, env: liveEnv(), tls,
      securityLock: { launchConfig: { tlsRuntimeVerified: true }, livePaymentAdapter: pg, liveEmailAdapter: mail },
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try {
      const before = { ...spy };
      const res = await request(server.address().port, { method: 'POST', path: '/api/operator/security-lock/rehearsal', body: {}, headers: op, tls: { ca: tls.cert } });
      assert.equal(res.status, 200, res.text);
      assert.equal(res.json.allPassed, true, JSON.stringify(res.json.steps));
      assert.equal(res.json.externalCalls, 0);
      assert.ok(res.json.mockEmailCalls >= 1, '모의 이메일 어댑터만 썼다');
      assert.ok(res.json.mockPgCalls >= 1, '모의 PG 어댑터만 썼다');
      assert.deepEqual(spy, before, '실제 어댑터와 fetch 호출 0건');
      assert.equal(spy.fetch, 0);
    } finally { await new Promise((r) => server.close(r)); }
  } finally {
    globalThis.fetch = originalFetch;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('A3 고객 취소도 statutoryWithdrawalEligible에 불리언이 아닌 값을 주면 400', async () => {
  await withServer(mockBoth, async ({ server, call }) => {
    const { sessionToken } = await orderReadyToPay(server, call, 'ord-a3-0001', 'orbit-a3');
    for (const v of ['true', 1, null, 'false']) {
      const r = await call('POST', '/api/security-lock/orders/cancel', { orderId: 'ord-a3-0001', orderSessionToken: sessionToken, statutoryWithdrawalEligible: v });
      assert.equal(r.status, 400, JSON.stringify(v));
      assert.equal(r.json.error, 'invalid_statutoryWithdrawalEligible');
    }
  });
});

test('A5 운영자 인증이 준비되지 않으면 TLS가 맞아도 live는 3_tls 미충족으로 거부', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-a5-'));
  const ticketStore = openTicketStore(path.join(dir, 'tickets.sqlite'));
  try {
    const options = { dataFile: path.join(dir, 'b.sqlite'), securityLock: { launchConfig: { tlsRuntimeVerified: true }, livePaymentAdapter: livePg(), liveEmailAdapter: liveEmail() } };
    assert.throws(() => createSecurityLockBridge({ options, ticketStore, env: liveEnv(), tlsTransportVerified: true, operatorAuthReady: false }),
      (e) => e instanceof FailClosedBootError && e.missing.length === 1 && e.missing[0].id === '3_tls');
    assert.throws(() => createSecurityLockBridge({ options, ticketStore, env: liveEnv(), tlsTransportVerified: true, operatorAuthReady: 'yes' }),
      (e) => e instanceof FailClosedBootError && e.missing.some((m) => m.id === '3_tls'));
    const ok = createSecurityLockBridge({ options, ticketStore, env: liveEnv(), tlsTransportVerified: true, operatorAuthReady: true });
    assert.equal(ok.getStatus().passedCount, 6);
    ok.close();
  } finally {
    ticketStore.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CA6 mock 일회용 키는 런타임이 쓰는 동안 살아 있고 close() 뒤에만 지워진다', async () => {
  const ticketStore = openTicketStore(null);
  const bridge = createSecurityLockBridge({ ticketStore, env: {}, options: { securityLock: { emailMode: 'mock' } } });
  try {
    const { crypto } = bridge.runtime;
    const dek = crypto.generateDek();
    const ctx = { tableName: 'pii_waitlist_verified', recordId: 'ca6' };
    const wrapped = crypto.wrapDek(dek, ctx);
    const back = crypto.unwrapDek(wrapped, { ...ctx, kekVersion: 'v1' });
    assert.ok(back.equals(dek), '생성 뒤에도 키로 감싸고 풀 수 있다');
    const r1 = await bridge.requestOptIn({ email: 'ca6@example.com', purpose: 'waitlist', teamSize: 2, ageOver14: true, consentVersion: 'c1', consentAccepted: true });
    assert.equal(r1.requested, true);
    const view = await bridge.inspectOptIn(bridge.emailAdapter.sent.at(-1).token);
    assert.equal(view.valid, true);
    assert.deepEqual({ ...bridge.oneTimeKeyState }, { generated: true, wiped: false }, '쓰는 동안에는 지우지 않는다');
  } finally {
    bridge.close();
    ticketStore.close();
  }
  // 닫은 뒤: 일회용 원시 키 버퍼가 실제로 0으로 채워졌고, 닫힌 런타임으로는 더 이상 확인 링크를 볼 수 없다
  assert.deepEqual({ ...bridge.oneTimeKeyState }, { generated: true, wiped: true });
  await assert.rejects(bridge.inspectOptIn('A'.repeat(43)));
  bridge.close(); // 두 번 닫아도 안전
  assert.equal(bridge.oneTimeKeyState.wiped, true);
});

// ───────────── 10. 2회차 교차 검수 지적 반영 회귀 시험 ─────────────

/** 시험에서만 원장의 티켓 코드를 풀어 현장 스캔을 흉내 낸다 */
function ledgerTicketCode(runtime, orderId) {
  const { vault } = runtime;
  const ledger = vault.db.prepare('SELECT * FROM order_contract_ledger WHERE order_id = ?').get(orderId);
  const dek = vault.openEnvelope('order_contract_ledger', orderId, ledger);
  try {
    return vault.dec(dek, 'order_contract_ledger', orderId, 'ticket_code_enc', ledger.ticket_code_enc);
  } finally { dek.fill(0); }
}

/** HTTP 서버로 결제 확정과 자동 발권까지 마친 티켓 코드 */
async function paidTicket(server, call, orderId, eventId, startInMs = 30 * DAY) {
  const { sessionToken, paymentKey } = await orderReadyToPay(server, call, orderId, eventId, startInMs);
  const paid = await signedConfirm(call, server.securityLock.webhookSecret, { orderId, paymentKey, webhookEventId: `evt-${orderId}` });
  assert.equal(paid.status, 200, paid.text);
  assert.equal(paid.json.ticketResult.issued, 1, paid.text);
  return { sessionToken, paymentKey, code: ledgerTicketCode(server.securityLock.runtime, orderId) };
}

/** 시험 전용 「실제」 결제 어댑터 모양(모의 표시 없음). 호출만 세고 외부로 나가지 않는다. */
function countingLivePg(spy) {
  return {
    getPayment: async () => { spy.pg += 1; return null; },
    confirmPayment: async () => { spy.pg += 1; throw new Error('no'); },
    cancelPayment: async () => { spy.pg += 1; throw new Error('no'); },
  };
}

/** live 브리지를 디스크 저장소로 직접 연다(서버 TLS 대신 tlsTransportVerified로 실행 확인을 준다) */
function openLiveBridge(dir, { pg = livePg(), mail = liveEmail(), env = liveEnv(), securityLock = {}, rehearsalOpenLock = null } = {}) {
  const ticketStore = openTicketStore(path.join(dir, 'ticket-revisit.sqlite'));
  try {
    const bridge = createSecurityLockBridge({
      options: { dataFile: path.join(dir, 'b.sqlite'), securityLock: { launchConfig: { tlsRuntimeVerified: true }, livePaymentAdapter: pg, liveEmailAdapter: mail, ...securityLock } },
      ticketStore, env, tlsTransportVerified: true, operatorAuthReady: true, rehearsalOpenLock,
    });
    return { bridge, ticketStore, close: () => { try { bridge.close(); } finally { ticketStore.close(); } } };
  } catch (error) {
    ticketStore.close();
    throw error;
  }
}

test('GB6 결제 티켓의 입장과 고객 취소를 동시에 경합시켜도 주문 잠금이 직렬화해 둘 중 하나만 성공한다', async () => {
  await withServer({ ...mockBoth, outboxIntervalMs: 60_000 }, async ({ server, call }) => {
    const outcomes = [];
    for (const [i, delayMs] of [60, 0].entries()) {
      const orderId = `ord-race-00${i + 1}`;
      const { code, sessionToken } = await paidTicket(server, call, orderId, `orbit-race-${i}`);
      const realCheckIn = server.ticketStore.checkInTicket;
      // 입장 처리 한가운데를 일부러 늦춰, 같은 시각에 들어온 취소가 끼어들 틈을 만든다
      server.ticketStore.checkInTicket = async (input) => { await new Promise((r) => setTimeout(r, delayMs)); return realCheckIn(input); };
      try {
        const [checkin, cancel] = await Promise.all([
          call('POST', '/api/tickets/checkin', { code, eventId: `orbit-race-${i}` }, op),
          call('POST', '/api/security-lock/orders/cancel', { orderId, orderSessionToken: sessionToken }),
        ]);
        const ok = [checkin.status === 200, cancel.status === 200];
        assert.equal(ok.filter(Boolean).length, 1, `둘 다 성공 0건, 둘 다 실패 0건: ${checkin.text} / ${cancel.text}`);
        if (checkin.status === 200) {
          assert.equal(cancel.status, 409, cancel.text);
          assert.equal(cancel.json.error, 'already_checked_in');
        } else {
          assert.equal(checkin.status, 409, checkin.text);
          assert.equal(checkin.json.error, 'order_voided');
        }
        outcomes.push(checkin.status === 200 ? 'checkin' : 'cancel');
        const ticket = server.ticketStore.db.prepare('SELECT status FROM tickets WHERE event_id = ?').get(`orbit-race-${i}`);
        assert.equal(ticket.status, checkin.status === 200 ? 'checked_in' : 'refunded', '티켓 저장소도 이긴 쪽과 같은 상태');
      } finally {
        server.ticketStore.checkInTicket = realCheckIn;
      }
    }
    assert.equal(outcomes.length, 2);
  });
});

test('GA1 · CA4 신뢰 프록시: 빈 목록은 TLS 실행 확인으로 인정하지 않고, 평문 live 서버는 신뢰 프록시를 거친 https 요청만 받는다', async () => {
  const proxyLaunch = { launchConfig: { tlsRuntimeVerified: true, trustedProxyTlsVerified: true }, livePaymentAdapter: livePg(), liveEmailAdapter: liveEmail() };
  const is3 = (e) => e instanceof FailClosedBootError && e.missing.length === 1 && e.missing[0].id === '3_tls';
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-r2-ga1-'));
  try {
    for (const trustedProxies of [[], [''], [42]]) {
      assert.throws(() => createBookingServer({
        dataFile: path.join(dir, 'b.sqlite'), operatorToken: OP_TOKEN, env: liveEnv(), trustProxy: true, trustedProxies, securityLock: proxyLaunch,
      }), is3, JSON.stringify(trustedProxies));
    }
    assert.equal(existsSync(path.join(dir, 'pii-vault.sqlite')), false, '빈 신뢰 프록시 목록은 금고를 열기 전에 거부');
    // 기본 신뢰 프록시(루프백)로 연 평문 live 서버
    const viaProxy = createBookingServer({ dataFile: path.join(dir, 'b.sqlite'), operatorToken: OP_TOKEN, env: liveEnv(), trustProxy: true, securityLock: proxyLaunch });
    await new Promise((r) => viaProxy.listen(0, '127.0.0.1', r));
    try {
      const port = viaProxy.address().port;
      for (const [proto, expect] of [[undefined, 403], ['http', 403], ['HTTP, https', 403], ['https', 200], ['HTTPS', 200], ['https, http', 200]]) {
        const headers = proto === undefined ? {} : { 'X-Forwarded-Proto': proto };
        const health = await request(port, { path: '/api/health', headers });
        assert.equal(health.status, expect, `${proto} ${health.text}`);
        if (expect === 403) assert.equal(health.json.error, 'https_required');
      }
      const page = await request(port, { path: `/experience/verify-email?token=${'a'.repeat(43)}`, headers: { 'X-Forwarded-Proto': 'http' } });
      assert.equal(page.status, 403);
      assert.equal(page.json.error, 'https_required');
      const opStatus = await request(port, { path: '/api/operator/security-lock/status', headers: { ...op, 'X-Forwarded-Proto': 'http' } });
      assert.equal(opStatus.status, 403, '운영자 키가 있어도 평문은 거부');
    } finally { await new Promise((r) => viaProxy.close(r)); }
    // 신뢰 목록에 없는 주소에서 온 연결은 https 헤더를 붙여도 거부
    const untrusted = createBookingServer({
      dataFile: path.join(dir, 'b.sqlite'), operatorToken: OP_TOKEN, env: liveEnv(), trustProxy: true, trustedProxies: ['10.255.255.1'], securityLock: proxyLaunch,
    });
    await new Promise((r) => untrusted.listen(0, '127.0.0.1', r));
    try {
      const res = await request(untrusted.address().port, { path: '/api/health', headers: { 'X-Forwarded-Proto': 'https' } });
      assert.equal(res.status, 403);
      assert.equal(res.json.error, 'https_required');
      assert.equal(res.json.message, '신뢰 프록시를 통한 HTTPS 접속만 허용됩니다.');
    } finally { await new Promise((r) => untrusted.close(r)); }
    assert.deepEqual(walLeft(dir), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // 잠금 상태의 평문 서버는 그대로(하위 호환)
  await withServer({}, async ({ call }) => assert.equal((await call('GET', '/api/health')).status, 200));
});

test('GA2 · CA1 깨진 PEM이나 짝이 맞지 않는 인증서와 키는 저장소와 금고를 열기 전에 거부하고 파일을 하나도 남기지 않는다', () => {
  const good = testTls();
  const other = generateLanCert({ commonName: 'exp-booking-other', days: 2, dnsNames: ['localhost'], ipAddresses: ['127.0.0.1'] });
  const full = { launchConfig: { tlsRuntimeVerified: true }, livePaymentAdapter: livePg(), liveEmailAdapter: liveEmail() };
  for (const [name, tls] of [
    ['깨진 키 PEM', { key: '-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----\n', cert: good.cert }],
    ['깨진 인증서 PEM', { key: good.key, cert: '-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n' }],
    ['키와 인증서 짝 불일치', { key: other.key, cert: good.cert }],
  ]) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-r2-ga2-'));
    try {
      assert.throws(() => createBookingServer({ dataFile: path.join(dir, 'b.sqlite'), operatorToken: OP_TOKEN, env: liveEnv(), tls, securityLock: full }),
        (e) => e instanceof TypeError && e.code === 'invalid_tls_material', name);
      assert.deepEqual(readdirSync(dir), [], `${name}: 금고 · 저장소 파일과 WAL 0건`);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});

test('GA3 · CA3 격리 점검 범위: 점검 안의 실제 어댑터 · 네트워크 호출은 정확히 세어 allPassed: false, 같은 시각 범위 밖 호출은 세지 않는다', async () => {
  const originalFetch = globalThis.fetch;
  const spy = { pg: 0, fetch: 0 };
  globalThis.fetch = async () => { spy.fetch += 1; throw new Error('unexpected_network_fetch'); };
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-r2-ga3-'));
  let live = null;
  try {
    let injected = 'pg';
    live = openLiveBridge(dir, {
      pg: countingLivePg(spy),
      // 점검 코드가 실수로 실제 어댑터나 전역 fetch를 부르는 상황을 훅으로 흉내 낸다
      rehearsalOpenLock: (args) => {
        if (injected === 'pg') live.bridge.runtime.pgAdapter.getPayment({ paymentKey: 'pk-probe' }).catch(() => {});
        if (injected === 'fetch') globalThis.fetch('https://example.invalid/').catch(() => {});
        return createSecurityLock(args);
      },
    });
    for (const kind of ['pg', 'fetch']) {
      injected = kind;
      const r = await live.bridge.runIsolatedRehearsal();
      assert.equal(r.passedSteps, 6, JSON.stringify(r.steps));
      assert.equal(r.externalCalls, 1, `${kind}: 범위 안 외부 호출 1건`);
      assert.equal(r.allPassed, false, `${kind}: 외부 호출이 있으면 전체 통과가 아니다`);
    }
    assert.deepEqual(spy, { pg: 1, fetch: 1 });
    // 범위 밖 동시 트래픽: 점검이 도는 동안 바깥에서 실제 어댑터와 fetch를 불러도 점검 카운터는 0
    injected = null;
    const running = live.bridge.runIsolatedRehearsal();
    const outside = [];
    for (let i = 0; i < 3; i += 1) {
      outside.push(live.bridge.runtime.pgAdapter.getPayment({ paymentKey: `pk-outside-${i}` }).catch(() => {}));
      outside.push(globalThis.fetch('https://example.invalid/').catch(() => {}));
      await new Promise((r) => setImmediate(r));
    }
    const timer = new Promise((r) => setTimeout(() => { live.bridge.runtime.pgAdapter.getPayment({ paymentKey: 'pk-timer' }).catch(() => {}).then(r); }, 1));
    const r = await running;
    await Promise.all([...outside, timer]);
    assert.equal(r.externalCalls, 0, '범위 밖 호출은 거짓 양성 0건');
    assert.equal(r.allPassed, true, JSON.stringify(r.steps));
    assert.deepEqual(spy, { pg: 5, fetch: 4 }, '바깥 호출은 실제로 일어났다');
    assert.equal(typeof globalThis.fetch, 'function');
  } finally {
    live?.close();
    globalThis.fetch = originalFetch;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('GA4 · CA7 결제 티켓은 결제 런타임 없이 재기동한 서버에서 409 payment_runtime_required, 결제 런타임에서는 주문 잠금 경로로만 입장', async () => {
  const ticketStore = openTicketStore(null);
  const runtimes = [];
  try {
    const mock = createSecurityLockBridge({ ticketStore, env: {}, options: { securityLock: { paymentMode: 'mock', emailMode: 'mock' } } });
    runtimes.push(mock);
    const start = Date.now() + 30 * DAY;
    mock.registerEvent({ eventId: 'orbit-ga4r', product: 'orbit04', eventStartAtMs: start, eventEndAtMs: start + 2 * HOUR });
    const created = await mock.createOrder({ orderId: 'ord-ga4r-01', product: 'orbit04', eventId: 'orbit-ga4r', teamSize: 2, amountKrw: 70_000 });
    await mock.requestOptIn({
      email: 'ga4r@example.com', purpose: 'reservation', ageOver19OrGuardian: true, minorCancelNoticeAccepted: true, consentVersion: 'c1', consentAccepted: true,
      orderId: 'ord-ga4r-01', orderSessionToken: created.orderSessionToken,
    });
    const token = mock.emailAdapter.sent.at(-1).token;
    const view = await mock.inspectOptIn(token);
    await mock.confirmOptIn({ token, csrfToken: view.csrfToken });
    mock.pgAdapter.registerPayment({ paymentKey: 'pk-ga4r-01', orderId: 'ord-ga4r-01', amountKrw: 70_000 });
    const raw = JSON.stringify({ orderId: 'ord-ga4r-01', paymentKey: 'pk-ga4r-01', webhookEventId: 'evt-ga4r-01' });
    const ts = String(Math.floor(Date.now() / 1000));
    const paid = await mock.confirmOrder(JSON.parse(raw), { rawBody: raw, signature: `v1=${signWebhookPayload(raw, Number(ts), mock.webhookSecret)}`, timestamp: ts });
    assert.equal(paid.ticketResult.issued, 1);
    const code = ledgerTicketCode(mock.runtime, 'ord-ga4r-01');
    // 저장소에는 결제 발권 표식(키 해시와 주문 번호)만 있고 원문 키는 없다
    const marker = ticketStore.db.prepare('SELECT * FROM paid_ticket_origin').all();
    assert.equal(marker.length, 1);
    assert.equal(marker[0].order_id, 'ord-ga4r-01');
    assert.equal(ticketStore.db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE idempotency_key LIKE 'pg-order:%'").get().n, 0, '티켓 저장소에는 키 원문이 없다');
    const manual = await ticketStore.issueTicket({ eventId: 'orbit-ga4r', teamSize: 2, paidAmount: 70_000 });
    mock.close();

    // 결제 런타임 없이 같은 티켓 저장소로 다시 연다(잠금 상태, 이메일만 켠 상태)
    for (const securityLock of [{}, { emailMode: 'mock' }]) {
      const restarted = createSecurityLockBridge({ ticketStore, env: {}, options: { securityLock } });
      runtimes.push(restarted);
      for (const variant of [code, code.toLowerCase(), `  ${code}  `]) {
        await assert.rejects(restarted.checkInTicketWithOrderGuard({ code: variant, eventId: 'orbit-ga4r' }),
          (e) => e instanceof SecurityLockError && e.status === 409 && e.code === 'payment_runtime_required'
            && e.message === '결제로 발급된 티켓은 결제 런타임이 켜진 상태에서만 입장 처리할 수 있습니다.', JSON.stringify(variant));
      }
      restarted.close();
    }
    assert.equal(ticketStore.db.prepare('SELECT status FROM tickets WHERE code_hash = ?').get(createHash('sha256').update(code).digest('hex')).status, 'issued', '결제 티켓은 입장 처리되지 않았다');
    // 수동 발급 티켓은 잠금 상태에서도 기존 경로로 입장
    const walk = createSecurityLockBridge({ ticketStore, env: {} });
    runtimes.push(walk);
    assert.equal((await walk.checkInTicketWithOrderGuard({ code: manual.code, eventId: 'orbit-ga4r' })).checkedIn, true);
    walk.close();
  } finally {
    for (const b of runtimes) b.close();
    ticketStore.close();
  }
  // HTTP 경로: 잠금 서버의 결제 티켓 거부는 화면과 같은 체크인 주소에서 409로 나간다
  await withServer({ ...mockBoth, outboxIntervalMs: 60_000 }, async ({ server, call }) => {
    const { code } = await paidTicket(server, call, 'ord-ga4h-01', 'orbit-ga4h');
    // 표식이 사라진 옛 기록도 원장 해시 대조로 결제 티켓임을 알아 주문 잠금 경로로 간다
    server.ticketStore.db.exec('DELETE FROM paid_ticket_origin');
    const cancel = await call('POST', '/api/security-lock/orders/cancel', { orderId: 'ord-ga4h-01', reason: 'host_safety_stop' }, op);
    assert.equal(cancel.status, 200, cancel.text);
    const late = await call('POST', '/api/tickets/checkin', { code, eventId: 'orbit-ga4h' }, op);
    assert.equal(late.status, 409, late.text);
    assert.equal(late.json.error, 'order_voided', '저장소 오류(ticket_refunded)가 아니라 주문 잠금 경로의 거부');
  });
});

/** 확인 화면 HTML의 숨은 칸 값(&#NN; 엔티티를 되돌린다) */
function hiddenValue(html, name) {
  const m = new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(html);
  return m ? m[1].replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))) : null;
}

test('GA5 확인 메일 링크를 브라우저로 열면 토큰을 소비하지 않는 확인 버튼 화면, 버튼 POST로만 확정된다', async () => {
  await withServer({ securityLock: { emailMode: 'mock' } }, async ({ server, call }) => {
    const email = 'browser-page@example.com';
    const req = await call('POST', '/api/security-lock/waitlist/request', { email, purpose: 'waitlist', teamSize: 2, ageOver14: true, consentVersion: 'c-2026.12', consentAccepted: true });
    assert.equal(req.status, 200, req.text);
    const { verifyUrl, token } = server.securityLock.emailAdapter.sent.at(-1);
    assert.ok(verifyUrl.startsWith('/experience/verify-email?token='));
    const browserAccept = { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' };
    const pages = [await call('GET', verifyUrl, undefined, browserAccept), await call('GET', verifyUrl)];
    for (const page of pages) {
      assert.equal(page.status, 200, page.text);
      assert.match(page.headers['content-type'], /^text\/html/);
      assert.equal(page.headers['cache-control'], 'no-store');
      assert.equal(page.headers['referrer-policy'], 'no-referrer');
      const csp = page.headers['content-security-policy'];
      assert.match(csp, /form-action 'self'/);
      assert.match(csp, /script-src 'self'/);
      assert.equal(/<script/i.test(page.text), false, '인라인 스크립트 0건');
      assert.equal(/https?:\/\//.test(page.text), false, '외부 리소스 0건');
      assert.ok(page.text.includes('<form method="POST" action="/experience/verify-email">'));
      assert.ok(page.text.includes('<button type="submit">이메일 본인 확인 완료</button>'));
      assert.equal(page.text.includes(email), false, '원문 이메일 미노출');
      // 무작위 토큰 값에 우연히 섞일 수 있는 글자는 빼고 화면 문구만 본다
      const copy = page.text.replace(/value="[^"]*"/g, 'value=""');
      assert.equal(/T2|[·—]/.test(copy), false, '화면 문구에 대문자 내부 조어와 가운뎃점 · 줄표 0건');
      assert.equal(hiddenValue(page.text, 'token'), token);
    }
    // 두 번 열어도 소비되지 않았다
    const stillValid = await call('GET', `/api/security-lock/waitlist/verify?token=${token}`);
    assert.equal(stillValid.json.valid, true);
    const head = await call('HEAD', verifyUrl);
    assert.equal(head.status, 200);
    assert.equal(head.text, '');
    // 버튼(폼) POST로 확정
    const form = new URLSearchParams({ token, csrfToken: hiddenValue(pages[1].text, 'csrfToken') }).toString();
    const formHeaders = { 'Content-Type': 'application/x-www-form-urlencoded' };
    const done = await request(server.address().port, { method: 'POST', path: '/experience/verify-email', rawPayload: form, headers: formHeaders });
    assert.equal(done.status, 200, done.text);
    assert.match(done.headers['content-type'], /^text\/html/);
    assert.ok(done.text.includes('이메일 본인 확인을 마쳤습니다'));
    assert.equal(done.headers['cache-control'], 'no-store');
    assert.equal(server.securityLock.runtime.vault.db.prepare('SELECT COUNT(*) AS n FROM pii_waitlist_verified').get().n, 1, '확정 1건');
    const again = await request(server.address().port, { method: 'POST', path: '/experience/verify-email', rawPayload: form, headers: formHeaders });
    assert.ok([403, 409].includes(again.status), `같은 버튼을 두 번 눌러도 다시 확정하지 않는다: ${again.status}`);
    assert.equal(again.text.includes('이메일 본인 확인을 마쳤습니다'), false);
    assert.match(again.headers['content-type'], /^text\/html/);
    const reopened = await call('GET', verifyUrl);
    assert.ok(reopened.status >= 400 && reopened.status < 500, `확정된 링크를 다시 열면 확인 버튼 대신 안내 화면: ${reopened.status}`);
    assert.equal(reopened.text.includes('<form'), false);
    // 받지 않는 항목, 중복 항목, 다른 형식은 거부
    const extra = await request(server.address().port, { method: 'POST', path: '/experience/verify-email', rawPayload: `${form}&actorId=ops`, headers: formHeaders });
    assert.equal(extra.status, 400);
    assert.equal(extra.json.error, 'unknown_field');
    const dup = await request(server.address().port, { method: 'POST', path: '/experience/verify-email', rawPayload: `${form}&token=x`, headers: formHeaders });
    assert.equal(dup.status, 400);
    const plain = await request(server.address().port, { method: 'POST', path: '/experience/verify-email', rawPayload: form, headers: { 'Content-Type': 'text/plain' } });
    assert.equal(plain.status, 415);
    // JSON 클라이언트는 같은 주소에서 JSON으로 확인과 확정을 한다
    await call('POST', '/api/security-lock/waitlist/request', { email: 'json-page@example.com', purpose: 'waitlist', teamSize: 3, ageOver14: true, consentVersion: 'c1', consentAccepted: true });
    const second = server.securityLock.emailAdapter.sent.at(-1);
    const view = await call('GET', second.verifyUrl, undefined, { Accept: 'application/json, text/html;q=0.5' });
    assert.equal(view.json.valid, true);
    const confirmed = await call('POST', '/experience/verify-email', { token: second.token, csrfToken: view.json.csrfToken });
    assert.equal(confirmed.status, 200, confirmed.text);
    assert.equal(confirmed.json.confirmed, true);
    // 깨진 토큰도 안내 화면(입력 값은 화면에 되비치지 않는다)
    const bad = await call('GET', '/experience/verify-email?token=%3Cscript%3Ealert(1)%3C%2Fscript%3E');
    assert.ok(bad.status >= 400 && bad.status < 500, bad.text);
    assert.equal(/<script/i.test(bad.text), false);
  });
  // 잠금 상태에서는 화면도 403 안내
  await withServer({}, async ({ call }) => {
    const locked = await call('GET', `/experience/verify-email?token=${'a'.repeat(43)}`);
    assert.equal(locked.status, 403);
    assert.match(locked.headers['content-type'], /^text\/html/);
    assert.equal(locked.text.includes('<form'), false);
    const lockedJson = await call('GET', `/experience/verify-email?token=${'a'.repeat(43)}`, undefined, { Accept: 'application/json' });
    assert.equal(lockedJson.json.error, LOCKED);
  });
});

test('GA6 · CA2 운영자 행사 일정표는 재기동 뒤에도 남고, 시드가 저장값을 덮지 않으며, 주문이 생긴 행사의 일정과 상품은 409', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-r2-ga6-'));
  const env = liveEnv();
  const start = Date.now() + 40 * DAY;
  try {
    let live = openLiveBridge(dir, { env });
    try {
      assert.equal(live.bridge.eventCatalogLocation, path.join(dir, 'event-catalog.sqlite'));
      live.bridge.registerEvent({ eventId: 'orbit-keep', product: 'orbit04', eventStartAtMs: start, eventEndAtMs: start + 2 * HOUR });
    } finally { live.close(); }
    assert.deepEqual(walLeft(dir), [], '닫으면 일정표 파일 WAL도 정리된다');
    // 다시 열 때 옵션 시드에 같은 행사를 다른 시각으로 넣어도 저장된 운영자 값이 이긴다
    live = openLiveBridge(dir, { env, securityLock: { eventCatalog: { 'orbit-keep': { product: 'team_talk', eventStartAtMs: start + DAY, eventEndAtMs: start + DAY + HOUR }, 'orbit-seed': { product: 'orbit04', eventStartAtMs: start, eventEndAtMs: start + HOUR } } } });
    try {
      const order = await live.bridge.createOrder({ orderId: 'ord-ga6-0001', product: 'orbit04', eventId: 'orbit-keep', teamSize: 2, amountKrw: 70_000 });
      assert.equal(order.status, 'pending_payment');
      const row = live.bridge.runtime.vault.db.prepare('SELECT event_start_at_ms, event_end_at_ms FROM order_contract_ledger WHERE order_id = ?').get('ord-ga6-0001');
      assert.equal(Number(row.event_start_at_ms), start, '재기동 뒤에도 운영자가 등록한 시작 시각');
      assert.equal(Number(row.event_end_at_ms), start + 2 * HOUR);
      // 주문이 있는 행사의 일정과 상품 변경은 409, 같은 값 재등록은 그대로 통과
      for (const patch of [{ eventStartAtMs: start + HOUR }, { eventEndAtMs: start + 3 * HOUR }, { product: 'team_talk' }]) {
        assert.throws(() => live.bridge.registerEvent({ eventId: 'orbit-keep', product: 'orbit04', eventStartAtMs: start, eventEndAtMs: start + 2 * HOUR, ...patch }),
          (e) => e instanceof SecurityLockError && e.status === 409 && e.code === 'event_already_has_orders' && e.message === '이미 주문이 생성된 행사의 일정과 상품은 변경할 수 없습니다.', JSON.stringify(patch));
      }
      assert.equal(live.bridge.registerEvent({ eventId: 'orbit-keep', product: 'orbit04', eventStartAtMs: start, eventEndAtMs: start + 2 * HOUR }).registered, true);
      // 주문이 없는 행사는 바꿀 수 있고, 시드로 들어온 새 행사도 저장됐다
      assert.equal(live.bridge.registerEvent({ eventId: 'orbit-seed', product: 'orbit04', eventStartAtMs: start + DAY, eventEndAtMs: start + DAY + HOUR }).eventStartAtMs, start + DAY);
    } finally { live.close(); }
    const db = new DatabaseSync(path.join(dir, 'event-catalog.sqlite'), { readOnly: true });
    try {
      const rows = db.prepare('SELECT event_id, product, event_start_at_ms FROM event_catalog ORDER BY event_id').all().map((r) => ({ ...r }));
      assert.deepEqual(rows, [
        { event_id: 'orbit-keep', product: 'orbit04', event_start_at_ms: start },
        { event_id: 'orbit-seed', product: 'orbit04', event_start_at_ms: start + DAY },
      ]);
    } finally { db.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
  // HTTP: 주문이 생긴 행사를 다시 등록해 덮으려 하면 409
  await withServer(mockBoth, async ({ server, call }) => {
    await orderReadyToPay(server, call, 'ord-ga6-http', 'orbit-ga6h', 30 * DAY, { verify: false });
    const r = await call('POST', '/api/operator/security-lock/events', { eventId: 'orbit-ga6h', product: 'orbit04', eventStartAtMs: Date.now() + 31 * DAY, eventEndAtMs: Date.now() + 32 * DAY }, op);
    assert.equal(r.status, 409, r.text);
    assert.equal(r.json.error, 'event_already_has_orders');
  });
});

test('GA7 잘못된 UTF-8 바이트(0xFF)는 손실 변환 없이 400 invalid_utf8로 거부한다', async () => {
  await withServer(mockBoth, async ({ server, call }) => {
    const port = server.address().port;
    const good = Buffer.from(JSON.stringify({ orderId: 'ord-utf8-01', paymentKey: 'pk-utf8-01', webhookEventId: 'evt-utf8-01' }));
    const broken = Buffer.concat([good.subarray(0, 20), Buffer.from([0xff]), good.subarray(20)]);
    const ts = Math.floor(Date.now() / 1000);
    // 손실 변환했다면 같은 문자열이 됐을 값으로 서명해 둔다(대체 문자로 바뀌어 통과하는 길을 막았는지 본다)
    const lossy = broken.toString('utf8');
    for (const [urlPath, headers] of [
      ['/api/security-lock/orders/confirm', { 'x-webhook-signature': `v1=${signWebhookPayload(lossy, ts, server.securityLock.webhookSecret)}`, 'x-webhook-timestamp': String(ts) }],
      ['/api/quote/team-talk', {}],
      ['/api/tickets/checkin', op],
    ]) {
      const r = await request(port, { method: 'POST', path: urlPath, rawPayload: broken, headers });
      assert.equal(r.status, 400, `${urlPath} ${r.text}`);
      assert.equal(r.json.error, 'invalid_utf8');
      assert.equal(r.json.message, '유효하지 않은 UTF-8 요청 본문입니다.');
    }
    assert.equal(server.securityLock.runtime.vault.db.prepare('SELECT COUNT(*) AS n FROM webhook_events').get().n, 0);
    // 올바른 한글 UTF-8은 그대로 받는다
    const ok = await call('POST', '/api/quote/team-talk', { teamSize: 12, sessionCount: 1 });
    assert.notEqual(ok.json?.error, 'invalid_utf8');
  });
});

test('GA8 Object.freeze된 실제 어댑터를 주입해도 TypeError 없이 열리고, 감싼 어댑터가 원래 함수와 표시를 그대로 위임한다', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-r2-ga8-'));
  const spy = { pg: 0, mail: 0 };
  class FrozenPg {
    constructor() { this.provider = 'frozen-pg'; Object.freeze(this); }
    async getPayment() { spy.pg += 1; return null; }
    async confirmPayment() { spy.pg += 1; throw new Error('no'); }
    async cancelPayment() { spy.pg += 1; throw new Error('no'); }
  }
  Object.freeze(FrozenPg.prototype);
  const pg = new FrozenPg();
  const mail = Object.freeze({ sendVerificationEmail: async () => { spy.mail += 1; throw new Error('no'); } });
  let live = null;
  try {
    live = openLiveBridge(dir, { pg, mail });
    assert.equal(live.bridge.getStatus().passedCount, 6);
    const wrapped = live.bridge.runtime.pgAdapter;
    assert.equal(wrapped.provider, 'frozen-pg', '값 위임');
    assert.equal(await wrapped.getPayment({ paymentKey: 'pk-x' }), null);
    assert.equal(spy.pg, 1, '원래 함수 호출');
    const r = await live.bridge.runIsolatedRehearsal();
    assert.equal(r.allPassed, true, JSON.stringify(r.steps));
    assert.equal(r.externalCalls, 0);
    assert.deepEqual(spy, { pg: 1, mail: 0 });
  } finally {
    live?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('A2 확인 메일 링크 주소는 서버 경로나 https 주소만 받고, 프로토콜 상대 주소 등은 기동 거부', async () => {
  const ticketStore = openTicketStore(null);
  try {
    for (const verifyBaseUrl of ['//attacker.example', '//attacker.example/verify', 'http://synk.im/verify', 'javascript:alert(1)', '/verify?x=1', '/verify#x',
      ' /verify', '/ver ify', '/\\attacker.example', 'https://user:pw@synk.im/verify', 'https://synk.im/verify?x=1', 'https://synk.im/verify#a', 'relative/path', '', 42]) {
      assert.throws(() => createSecurityLockBridge({ ticketStore, env: {}, options: { securityLock: { emailMode: 'mock', verifyBaseUrl } } }),
        (e) => e instanceof SecurityLockError && e.status === 500 && e.code === 'invalid_verify_base_url', JSON.stringify(verifyBaseUrl));
    }
    for (const verifyBaseUrl of ['https://synk.im/experience/verify-email', '/experience/verify-email']) {
      const bridge = createSecurityLockBridge({ ticketStore, env: {}, options: { securityLock: { emailMode: 'mock', verifyBaseUrl } } });
      try {
        assert.equal(bridge.verifyBaseUrl, verifyBaseUrl);
        await bridge.requestOptIn({ email: 'a2@example.com', purpose: 'waitlist', teamSize: 2, ageOver14: true, consentVersion: 'c1', consentAccepted: true });
        assert.ok(bridge.emailAdapter.sent.at(-1).verifyUrl.startsWith(`${verifyBaseUrl}?token=`));
      } finally { bridge.close(); }
    }
  } finally { ticketStore.close(); }
  // 서버 기동도 같은 이유로 거부하고 저장소를 닫는다
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-wiring-r2-a2-'));
  try {
    assert.throws(() => createBookingServer({ dataFile: path.join(dir, 'b.sqlite'), env: {}, securityLock: { verifyBaseUrl: '//attacker.example' } }),
      (e) => e instanceof SecurityLockError && e.code === 'invalid_verify_base_url');
    assert.deepEqual(walLeft(dir), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('A3 · GA9 발권 영구 실패 뒤 보상 환불이 끝나면 최신 상태(failed_compensated)를 알리고 환불 결과를 0건으로 덮어쓰지 않는다', async () => {
  await withServer({ ...mockBoth, outboxIntervalMs: 60_000 }, async ({ server, call }) => {
    const secret = server.securityLock.webhookSecret;
    const realIssue = server.ticketStore.issueTicket;
    server.ticketStore.issueTicket = async () => { throw Object.assign(new Error('printer jam'), { code: 'issue_failed_probe' }); };
    try {
      const { paymentKey } = await orderReadyToPay(server, call, 'ord-a3r-001', 'orbit-a3r');
      const body = { orderId: 'ord-a3r-001', paymentKey, webhookEventId: 'evt-a3r-001' };
      const { result: first } = await captureConsoleError(() => signedConfirm(call, secret, body));
      assert.equal(first.json.status, 'paid_confirmed');
      assert.equal(first.json.ticketSyncPending, true, '1회차 실패는 재시도 대기');
      assert.equal(first.json.ticketSyncFailed, undefined);
      // 운영자 수동 재처리 3회(2~4회차)도 재시도 대기
      for (let i = 0; i < 3; i += 1) {
        const { result: m } = await captureConsoleError(() => call('POST', '/api/operator/security-lock/outbox/process', { orderId: 'ord-a3r-001' }, op));
        assert.equal(m.status, 200, m.text);
        assert.equal(m.json.ticketResult.retried, 1);
        assert.equal(m.json.status, 'paid_confirmed');
      }
      // 5회차는 같은 결제의 새 웹훅 이벤트(확정 재전송) 안에서 영구 실패 → 보상 환불까지 한 번에
      const { result: last } = await captureConsoleError(() => signedConfirm(call, secret, { ...body, webhookEventId: 'evt-a3r-002' }));
      assert.equal(last.status, 200, last.text);
      assert.equal(last.json.ticketResult.failed, 1);
      assert.equal(last.json.ticketSyncFailed, true, '영구 실패는 대기와 구분해 알린다');
      // 영구 실패한 발권 줄은 대기로 세지 않는다. 대기로 남는 것은 보상 뒤 걸린 무효화 줄뿐이다.
      const vdb = server.securityLock.runtime.vault.db;
      assert.equal(vdb.prepare("SELECT state FROM ticket_sync_outbox WHERE order_id = ? AND op = 'issue_ticket'").get('ord-a3r-001').state, 'failed');
      const waiting = vdb.prepare("SELECT op FROM ticket_sync_outbox WHERE order_id = ? AND state = 'pending'").all('ord-a3r-001').map((r) => r.op);
      assert.ok(waiting.every((op) => op === 'void_ticket'), JSON.stringify(waiting));
      assert.equal(last.json.ticketSyncPending === true, waiting.length > 0, '대기 표시는 실제 대기 줄과 일치');
      assert.equal(last.json.refundResult.succeeded, 1, '보상 환불 결과가 남는다');
      assert.equal(last.json.status, 'failed_compensated', '확정 응답이 paid_confirmed로 남지 않는다');
      // 운영자 재처리: 앞선 실행 결과를 0건으로 덮지 않고 합친다
      const { result: again } = await captureConsoleError(() => call('POST', '/api/operator/security-lock/outbox/process', { orderId: 'ord-a3r-001' }, op));
      assert.equal(again.json.status, 'failed_compensated');
      assert.equal(again.json.refundResult.succeeded, 0, '새로 처리할 환불이 없다');
      assert.equal(again.json.ticketSyncFailed, true, '영구 실패 줄은 계속 영구 실패로 보인다');
      assert.equal(server.securityLock.pgAdapter.cancelCalls.length, 1, '보상 환불은 정확히 1회');
    } finally {
      server.ticketStore.issueTicket = realIssue;
    }
  });
});

test('A7 결제 티켓 체크인에 개인정보 키가 섞이면 원장을 보기 전에 400 pii_forbidden이고 키 이름도 되비치지 않는다', async () => {
  await withServer({ ...mockBoth, outboxIntervalMs: 60_000 }, async ({ server, call }) => {
    const { code } = await paidTicket(server, call, 'ord-a7-0001', 'orbit-a7');
    for (const extra of [{ email: 'leak@example.com' }, { Email: 'leak@example.com' }, { phone: '01000000000' }, { rrn: '000000' }, { name: 'x', orderId: 'ord-a7-0001' }]) {
      const r = await call('POST', '/api/tickets/checkin', { code, eventId: 'orbit-a7', ...extra }, op);
      assert.equal(r.status, 400, JSON.stringify(extra));
      assert.equal(r.json.error, 'pii_forbidden', JSON.stringify(extra));
      assert.equal(r.text.includes('leak@example.com'), false);
      assert.equal(/Email|phone|rrn/.test(r.json.message), false, '키 이름 미반사');
    }
    // 잠금 서버에서도 같은 순서
    const ok = await call('POST', '/api/tickets/checkin', { code, eventId: 'orbit-a7' }, op);
    assert.equal(ok.status, 200, ok.text);
  });
  await withServer({}, async ({ call }) => {
    const r = await call('POST', '/api/tickets/checkin', { code: 'ORB4-AAAAAAAA-AAAA', eventId: 'orbit-a7', email: 'x@example.com' }, op);
    assert.equal(r.status, 400);
    assert.equal(r.json.error, 'pii_forbidden');
  });
});

test('A5 · 6_stores 메모리 mock 런타임은 6번 조건을 거짓으로 통과시키지 않는다', async () => {
  await withServer(mockBoth, async ({ call }) => {
    const s = (await call('GET', '/api/operator/security-lock/status', undefined, op)).json;
    const six = s.sixChecks.find((c) => c.id === '6_stores');
    assert.equal(s.runtimeActive, true);
    assert.equal(six.ok, false);
    assert.match(six.detail, /메모리 DB/);
  });
});

test('A8 · CA6 4xx 보안 잠금 오류는 코드와 안전 문구 그대로, 5xx는 일반 문구로 나간다', async () => {
  await withServer({}, async ({ call }) => {
    const r = await call('POST', '/api/security-lock/orders', { orderId: 'ord-a8-0001' });
    assert.equal(r.status, 403);
    assert.equal(r.json.error, LOCKED);
    assert.match(r.json.message, /출시 전 보안 잠금/);
  });
  const src = readFileSync(path.join(APP_DIR, 'server.mjs'), 'utf8');
  const fn = src.slice(src.indexOf('function sendError('), src.indexOf('function readJsonBody('));
  assert.match(fn, /error instanceof SecurityLockError\) \{/, 'SecurityLockError를 상속 관계에 기대지 않고 직접 나눈다');
});

test('GA10 서버를 닫을 때 진행 중인 주기 아웃박스가 끝난 뒤에 저장소를 닫는다', async () => {
  const server = createBookingServer({ dataFile: null, operatorToken: OP_TOKEN, env: {}, ...mockBoth, outboxIntervalMs: 20 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const bridge = server.securityLock;
  const realProcess = bridge.processOutboxes;
  let finished = false;
  let release;
  const gate = new Promise((r) => { release = r; });
  let started;
  const startedP = new Promise((r) => { started = r; });
  // 주기 재처리 한 번을 붙잡아 두고, 그 사이 close를 부른다
  bridge.processOutboxes = async () => { started(); await gate; const r = await realProcess(); finished = true; return r; };
  await startedP;
  const { lines, result: closed } = await captureConsoleError(async () => {
    const closing = new Promise((r) => server.close(() => r(true)));
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(server.ticketStore.db.isOpen, true, '진행 중인 재처리가 끝나기 전에는 저장소를 닫지 않는다');
    release();
    return closing;
  });
  assert.equal(closed, true);
  assert.equal(finished, true, '진행 중이던 재처리가 닫힌 DB 오류 없이 끝났다');
  assert.equal(server.ticketStore.db.isOpen, false);
  assert.equal(lines.some((l) => /주기 아웃박스 재처리 실패/.test(l)), false, lines.join('\n'));
});

test('22 5번 탭 모의 점검 버튼은 검정 채움 주 버튼 규칙을 그대로 받는다', () => {
  const css = readFileSync(path.join(APP_DIR, 'public', 'styles.css'), 'utf8');
  assert.match(css, /\n\.primary\{background:var\(--ink\);color:var\(--paper\)/);
  assert.equal(/\.row-actions \.primary\{[^}]*background/.test(css), false, '행 버튼 영역에서 주 버튼 채움을 덮어쓰지 않는다');
  const html = readFileSync(path.join(APP_DIR, 'public', 'index.html'), 'utf8');
  assert.ok(html.includes('<div class="row-actions">') && html.includes('class="primary" id="sec-rehearsal"'));
});
