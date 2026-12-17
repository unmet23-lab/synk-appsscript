// EXPERIENCE 출시 전 보안 잠금 핵심 백엔드 시험: 봉투 암호화 · 개인정보 금고(감사 해시 체인 · 파기) · 이메일 이중 확인 ·
// PG 결제 검증 · outbox · 보상 취소 · 타 주문 격리 · 6대 기동 검증. 외부 네트워크 0건(모의 어댑터만).
// 실행: node --test tests/exp-security-lock.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtempSync, rmSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import {
  parseStrictKey32, createEnvelopeCrypto, maskSensitive, SecurityLockError,
  openPiiVault, computeTaxInvoiceExpiresAtMs, computeTaxFilingDeadlineMs, GENESIS_HASH, addYearsMs, withBusyRetry, inTransaction, LEGAL_HOLD_RELEASE_NOTE,
  createDoubleOptInService, MockEmailAdapter, PrelaunchStubEmailAdapter,
  createPaymentOrchestrator, MockPaymentAdapter, PrelaunchStubPaymentAdapter, calculateRefundWithStatutoryBoundary, signWebhookPayload,
  assertLiveLaunchReady, FailClosedBootError, resolveLaunchConfigFromEnv, createSecurityLock, buildRuntimeReadiness, LOCK_VERIFIED_ENV,
  createOperatorSessionAuthority, fieldAad, dekAad, auditRecordRef, HOST_REASONS,
} from '../experiences/exp-booking/src/security-lock/index.mjs';
import { openTicketStore } from '../experiences/exp-booking/src/ticket-store.mjs';
import { calculateTeamTalkQuote, calculateRestTripQuote } from '../experiences/exp-booking/src/quote-engine.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCK_DIR = path.join(ROOT, 'experiences', 'exp-booking', 'src', 'security-lock');

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const T0 = Date.UTC(2027, 0, 10, 3, 0, 0);
const WEBHOOK_SECRET = 'whsec_local_test_only_0123456789';

const key = () => randomBytes(32).toString('hex');
const isErr = (status, code) => (e) => e instanceof SecurityLockError && e.status === status && e.code === code;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 기본 잠금 스텁의 소문자 내부 오류 코드(명세 · prelaunch-calc.mjs와 같다)
const LOCKED = 't2_locked';
const ADMIN = { actorId: 'op-1', actorRole: 'ops_admin', clientIp: '10.0.0.1', purpose: 'event_notice' };
const OP = { actorId: 'op-1', clientIp: '10.0.0.1', purpose: 'ops_review' };
let ipSeq = 0;
const nextIp = () => { ipSeq += 1; return `10.${(ipSeq >> 16) & 255}.${(ipSeq >> 8) & 255}.${ipSeq & 255}`; };

function makeKeys() {
  return { kekCurrent: key(), kekCurrentVersion: 'v1', hmacCurrent: key(), hmacCurrentVersion: 'v1' };
}

// 열린 금고를 모두 기억해 두었다가, 시험이 실패해도 임시 폴더를 지우기 전에 닫는다(Windows EBUSY 방지, CC4)
const openSetups = new Set();

async function withTemp(fn) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'exp-seclock-'));
  try {
    return await fn(dir);
  } finally {
    for (const s of [...openSetups]) s.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

function setup({ keys = makeKeys(), dataFile = null, threshold, pg = new MockPaymentAdapter(), email = new MockEmailAdapter(), ticketStore, clock } = {}) {
  const c = clock ?? { t: T0 };
  const now = () => c.t;
  const crypto = createEnvelopeCrypto(keys);
  const vault = openPiiVault({ dataFile, crypto, now, ...(threshold ? { highVolumeSubjectThreshold: threshold } : {}) });
  const tickets = ticketStore === undefined ? openTicketStore(null, { now }) : ticketStore;
  const optin = createDoubleOptInService({ vault, crypto, emailAdapter: email, now });
  const pay = createPaymentOrchestrator({ vault, crypto, ticketStore: tickets, pgAdapter: pg, now });
  const s = {
    clock: c, now, keys, crypto, vault, tickets, optin, pay, pg, email, sessions: new Map(),
    count: (table, where = '1 = 1', ...args) => Number(vault.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).get(...args).n),
    ledger: (orderId) => vault.db.prepare('SELECT * FROM order_contract_ledger WHERE order_id = ?').get(orderId),
    /** 서명된 운영자 세션 증표를 붙인 운영자 접근 인자 */
    op: (patch = {}) => {
      const who = { ...OP, ...patch };
      return { ...who, operatorSessionToken: vault.issueOperatorSession({ actorId: who.actorId, role: 'ops_admin', clientIp: who.clientIp }) };
    },
    admin: (patch = {}) => ({ ...ADMIN, operatorSessionToken: vault.issueOperatorSession({ actorId: ADMIN.actorId, role: 'ops_admin', clientIp: ADMIN.clientIp }), ...patch }),
    hold: (table, id, on, patch = {}) => vault.setLegalHold(table, id, on, s.op(patch)),
    close() { openSetups.delete(s); vault.close(); tickets?.close?.(); },
  };
  openSetups.add(s);
  return s;
}

async function newOrder(s, orderId, { amountKrw = 120_000, eventId = 'orbit-0301', teamSize = 4, eventStartAtMs = T0 + 29 * DAY, eventEndAtMs = T0 + 30 * DAY } = {}) {
  const r = await s.pay.createPendingOrder({ orderId, product: 'orbit04', eventId, teamSize, amountKrw, eventStartAtMs, eventEndAtMs, buyerSummary: { teamSize, note: '시험' } });
  s.sessions.set(orderId, r.orderSessionToken);
  return r;
}

async function attachContact(s, orderId, email = `${orderId}@example.com`, extra = {}) {
  await s.optin.requestVerification({ email, purpose: 'reservation', ageOver19OrGuardian: true, minorCancelNoticeAccepted: true, consentVersion: 'c-2026.12', consentAccepted: true,
    clientIp: nextIp(), orderId, orderSessionToken: s.sessions.get(orderId), ...extra });
  const token = s.email.sent.at(-1).token;
  const view = await s.optin.inspectVerificationToken(token);
  return s.optin.confirmVerificationToken({ rawToken: token, csrfToken: view.csrfToken, clientIp: '10.0.0.1' });
}

/** 결제 대기 주문 + 이메일 확인까지 마친 주문(유료 확정 가능 상태) */
async function readyOrder(s, orderId, opts = {}) {
  const r = await newOrder(s, orderId, opts);
  await attachContact(s, orderId, opts.email);
  return r;
}

/** 참가자 본인(주문 세션 토큰)의 취소 요청 */
const cancelAsSubject = (s, orderId, extra = {}) => s.pay.requestOrderCancellation({ orderId, orderSessionToken: s.sessions.get(orderId), clientIp: '10.9.0.1', ...extra });

async function pay(s, orderId, paymentKey, { amountKrw = 120_000, currency = 'KRW', webhookEventId } = {}) {
  s.pg.registerPayment({ paymentKey, orderId, amountKrw, currency });
  const rawBody = JSON.stringify({ orderId, paymentKey });
  const ts = Math.floor(s.now() / 1000);
  return s.pay.processPaymentConfirmation({
    webhookEventId: webhookEventId ?? `evt-${paymentKey}`, orderId, paymentKey, rawBody, webhookTimestampSec: ts, webhookSecret: WEBHOOK_SECRET,
    webhookSignature: `v1=${signWebhookPayload(rawBody, ts, WEBHOOK_SECRET)}`,
  });
}

// ───────────── 1. 봉투 암호화 ─────────────

test('1-1 키: 31B · 33B KEK · HMAC 키(hex · base64 · PREV 포함)는 즉시 거부하고 오류에 키 값을 싣지 않는다', () => {
  for (const n of [31, 33]) {
    const hex = randomBytes(n).toString('hex');
    const b64 = randomBytes(n).toString('base64');
    const buf = randomBytes(n);
    for (const raw of [hex, b64, buf]) {
      // 문자열 원문뿐 아니라 Buffer의 hex · base64 표기도 오류 문구에 실리지 않는다(GC11)
      const forms = typeof raw === 'string' ? [raw] : [raw.toString('hex'), raw.toString('base64'), raw.toString('hex').slice(0, 16)];
      assert.throws(() => parseStrictKey32(raw, 'KEK'), (e) => isErr(500, 'invalid_key_length')(e) && forms.every((f) => !e.message.includes(f)));
    }
    assert.throws(() => createEnvelopeCrypto({ ...makeKeys(), kekCurrent: hex }), isErr(500, 'invalid_key_length'));
    assert.throws(() => createEnvelopeCrypto({ ...makeKeys(), hmacCurrent: hex }), isErr(500, 'invalid_key_length'));
    assert.throws(() => createEnvelopeCrypto({ ...makeKeys(), kekCurrentVersion: 'v2', kekPrev: hex, kekPrevVersion: 'v1' }), isErr(500, 'invalid_key_length'));
    assert.throws(() => createEnvelopeCrypto({ ...makeKeys(), hmacCurrentVersion: 'v2', hmacPrev: b64, hmacPrevVersion: 'v1' }), isErr(500, 'invalid_key_length'));
  }
  // 정확히 32바이트: hex 64자 · base64 44자 모두 통과, 느슨한 base64는 거부
  assert.equal(parseStrictKey32(key(), 'k').length, 32);
  assert.equal(parseStrictKey32(randomBytes(32).toString('base64'), 'k').length, 32);
  assert.throws(() => parseStrictKey32(randomBytes(32).toString('base64').replace(/=$/, ''), 'k'), isErr(500, 'invalid_key_length'));
});

test('1-2 필드 암호화: 같은 행 두 칸 · 1000회 암호화에서 IV 중복 0건, AAD · 암호문 변조는 복호화 실패', () => {
  const c = createEnvelopeCrypto(makeKeys());
  const dek = c.generateDek();
  assert.equal(dek.length, 32);
  const ctx = { tableName: 'pii_reservations', recordId: 'ord-000001' };
  const a = c.encryptField(dek, 'kim@example.com', { ...ctx, columnName: 'email_enc' });
  const b = c.encryptField(dek, '010-1234-5678', { ...ctx, columnName: 'phone_enc' });
  const iv = (blob) => Buffer.from(blob, 'base64').subarray(0, 12).toString('hex');
  assert.notEqual(iv(a), iv(b));
  const ivs = new Set();
  for (let i = 0; i < 1000; i += 1) ivs.add(iv(c.encryptField(dek, 'x', { ...ctx, columnName: 'email_enc' })));
  assert.equal(ivs.size, 1000);
  assert.equal(c.decryptField(dek, a, { ...ctx, columnName: 'email_enc' }), 'kim@example.com');
  // 칸 바꿔치기 · 레코드 바꿔치기 · 바이트 변조 모두 실패
  assert.throws(() => c.decryptField(dek, a, { ...ctx, columnName: 'phone_enc' }), isErr(500, 'field_decrypt_failed'));
  assert.throws(() => c.decryptField(dek, a, { ...ctx, recordId: 'ord-000002', columnName: 'email_enc' }), isErr(500, 'field_decrypt_failed'));
  const tampered = Buffer.from(a, 'base64');
  tampered[tampered.length - 1] ^= 1;
  assert.throws(() => c.decryptField(dek, tampered.toString('base64'), { ...ctx, columnName: 'email_enc' }), isErr(500, 'field_decrypt_failed'));
  // DEK 감싸기: AAD에 테이블 · 레코드 · KEK 버전이 묶인다
  const wrapped = c.wrapDek(dek, ctx);
  assert.equal(Buffer.from(wrapped, 'base64').length, 12 + 16 + 32);
  assert.ok(c.unwrapDek(wrapped, { ...ctx, kekVersion: 'v1' }).equals(dek));
  assert.throws(() => c.unwrapDek(wrapped, { ...ctx, recordId: 'ord-000002', kekVersion: 'v1' }), isErr(500, 'dek_unwrap_failed'));
  assert.throws(() => c.unwrapDek(wrapped, { ...ctx, kekVersion: 'v9' }), isErr(500, 'unknown_kek_version'));
});

test('1-3 KEK 회전: rewrapDek 뒤 필드 암호문은 그대로이고 100% 복호화된다(금고 배치 rewrapTableDeks 포함)', async () => {
  await withTemp(async (dir) => {
    const file = path.join(dir, 'vault.sqlite');
    const kekA = key();
    const kekB = key();
    const hmac = key();
    const k1 = { kekCurrent: kekA, kekCurrentVersion: 'v1', hmacCurrent: hmac, hmacCurrentVersion: 'v1' };
    // 순수 함수 수준
    const c1 = createEnvelopeCrypto(k1);
    const c2 = createEnvelopeCrypto({ kekCurrent: kekB, kekCurrentVersion: 'v2', kekPrev: kekA, kekPrevVersion: 'v1', hmacCurrent: hmac });
    const dek = c1.generateDek();
    const ctx = { tableName: 'pii_waitlist_verified', recordId: 'w1' };
    const field = c1.encryptField(dek, 'lee@example.com', { ...ctx, columnName: 'email_enc' });
    const re = c2.rewrapDek(c1.wrapDek(dek, ctx), { ...ctx, fromKekVersion: 'v1' });
    assert.equal(re.kekVersion, 'v2');
    assert.equal(c2.decryptField(c2.unwrapDek(re.wrappedDek, { ...ctx, kekVersion: 'v2' }), field, { ...ctx, columnName: 'email_enc' }), 'lee@example.com');

    // 금고 배치: v1으로 만든 주문 3건을 v2로 다시 감싸고, 이전 키가 없는 v2 단독으로도 열린다
    let s = setup({ keys: k1, dataFile: file, ticketStore: null });
    for (const id of ['ord-rot-01', 'ord-rot-02', 'ord-rot-03']) await newOrder(s, id);
    const before = s.vault.db.prepare('SELECT order_id, buyer_summary_enc FROM order_contract_ledger ORDER BY order_id').all();
    s.close();
    s = setup({ keys: { kekCurrent: kekB, kekCurrentVersion: 'v2', kekPrev: kekA, kekPrevVersion: 'v1', hmacCurrent: hmac }, dataFile: file, ticketStore: null });
    assert.deepEqual(await s.vault.rewrapTableDeks('order_contract_ledger'), { tableName: 'order_contract_ledger', rewrapped: 3 });
    const after = s.vault.db.prepare('SELECT order_id, buyer_summary_enc, kek_version FROM order_contract_ledger ORDER BY order_id').all();
    assert.deepEqual(after.map((r) => r.buyer_summary_enc), before.map((r) => r.buyer_summary_enc), '필드 암호문은 1바이트도 바뀌지 않는다');
    assert.ok(after.every((r) => r.kek_version === 'v2'));
    s.close();
    s = setup({ keys: { kekCurrent: kekB, kekCurrentVersion: 'v2', hmacCurrent: hmac }, dataFile: file, ticketStore: null });
    for (const r of s.vault.db.prepare('SELECT * FROM order_contract_ledger').all()) {
      const d = s.vault.openEnvelope('order_contract_ledger', r.order_id, r);
      assert.deepEqual(JSON.parse(s.vault.dec(d, 'order_contract_ledger', r.order_id, 'buyer_summary_enc', r.buyer_summary_enc)), { teamSize: 4, note: '시험' });
    }
    s.close();
  });
});

test('1-4 HMAC 이중 키: CURRENT + PREV 후보로 옛 해시를 찾고, rehashTableBlindIndexes가 새 키로 옮긴다', async () => {
  await withTemp(async (dir) => {
    const file = path.join(dir, 'vault.sqlite');
    const kek = key();
    const hA = key();
    const hB = key();
    const cA = createEnvelopeCrypto({ kekCurrent: kek, hmacCurrent: hA });
    const cAB = createEnvelopeCrypto({ kekCurrent: kek, hmacCurrent: hB, hmacCurrentVersion: 'v2', hmacPrev: hA, hmacPrevVersion: 'v1' });
    assert.equal(cA.computeBlindIndex('  Park@Example.COM ').hash, cA.computeBlindIndex('park@example.com').hash, '정규화(trim · 소문자)');
    const cands = cAB.computeBlindIndexCandidates('park@example.com');
    assert.deepEqual(cands.map((x) => x.version), ['v2', 'v1']);
    assert.equal(cands[1].hash, cA.computeBlindIndex('park@example.com').hash);
    assert.notEqual(cands[0].hash, cands[1].hash);

    let s = setup({ keys: { kekCurrent: kek, hmacCurrent: hA }, dataFile: file, ticketStore: null });
    await s.optin.requestVerification({ email: 'park@example.com', purpose: 'waitlist', teamSize: 3, ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: '10.1.1.1' });
    const tok = s.email.sent[0].token;
    await s.optin.confirmVerificationToken({ rawToken: tok, csrfToken: (await s.optin.inspectVerificationToken(tok)).csrfToken });
    s.close();
    s = setup({ keys: { kekCurrent: kek, hmacCurrent: hB, hmacCurrentVersion: 'v2', hmacPrev: hA, hmacPrevVersion: 'v1' }, dataFile: file, ticketStore: null });
    assert.deepEqual(await s.vault.rehashTableBlindIndexes('pii_waitlist_verified'), { tableName: 'pii_waitlist_verified', rehashed: 1 });
    const row = s.vault.db.prepare('SELECT email_hmac, hmac_key_version FROM pii_waitlist_verified').get();
    assert.equal(row.hmac_key_version, 'v2');
    assert.equal(row.email_hmac, s.crypto.computeBlindIndex('park@example.com').hash);
    s.close();
  });
});

test('1-5 마스킹: 로그 · 오류 출력에서 이메일 · 전화 · 이름 · 토큰 · 키 평문이 남지 않는다', () => {
  const k = key();
  const out = JSON.stringify(maskSensitive({ email: 'kim@example.com', phone: '010-1234-5678', name: '김하나', token: 'abc', kekCurrent: k, note: '연락처 kim@example.com / 010-9876-5432 토큰 ' + randomBytes(32).toString('base64url'), n: 3 }));
  for (const plain of ['kim@example.com', '010-1234-5678', '김하나', k, '010-9876-5432']) assert.equal(out.includes(plain), false, plain);
  assert.match(out, /"n":3/);
});

// ───────────── 2. 개인정보 금고 ─────────────

test('2-1 금고 파일: WAL · secure_delete · foreign_keys · user_version 1, 15개 표, 맞지 않는 파일은 열지 않는다', async () => {
  await withTemp(async (dir) => {
    const file = path.join(dir, 'v.sqlite');
    const s = setup({ dataFile: file, ticketStore: null });
    const db = s.vault.db;
    assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
    assert.equal(Number(db.prepare('PRAGMA secure_delete').get().secure_delete), 1);
    assert.equal(Number(db.prepare('PRAGMA foreign_keys').get().foreign_keys), 1);
    assert.equal(Number(db.prepare('PRAGMA synchronous').get().synchronous), 2, 'WAL + synchronous FULL');
    assert.equal(Number(db.prepare('PRAGMA user_version').get().user_version), 1);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name != 'sqlite_sequence'").all().map((r) => r.name);
    assert.equal(tables.length, 15);
    assert.equal(s.vault.readiness().schemaOk, true);
    db.exec('PRAGMA user_version = 7;');
    s.close();
    assert.throws(() => openPiiVault({ dataFile: file, crypto: createEnvelopeCrypto(makeKeys()) }), isErr(500, 'vault_schema_incompatible'));
    // 표 이름은 다 있어도 핵심 칸이 빠진 파일은 열지 않는다(GB16)
    const file2 = path.join(dir, 'v2.sqlite');
    const s2 = setup({ dataFile: file2, ticketStore: null });
    s2.vault.db.exec('ALTER TABLE order_contract_ledger DROP COLUMN ticket_id;');
    assert.equal(s2.vault.readiness().schemaOk, false);
    assert.equal(s2.vault.readiness().ledgerReady, false);
    s2.close();
    assert.throws(() => openPiiVault({ dataFile: file2, crypto: createEnvelopeCrypto(makeKeys()) }), (e) => isErr(500, 'vault_schema_incompatible')(e) && /ticket_id/.test(e.message));
  });
});

test('2-2 감사 해시 체인: legal_hold 행이 중간에 낀 채 만료 감사 로그를 지워도 체크포인트로 verifyAuditChain 100% 통과', async () => {
  const s = setup({ ticketStore: null });
  try {
    for (let i = 1; i <= 8; i += 1) await s.vault.recordAudit({ actorId: 'op-1', clientIp: '192.168.0.10', action: 'read', tableName: 'pii_reservations', recordId: `ord-${i}`, purpose: 'cs_lookup' });
    assert.equal(s.vault.verifyAuditChain().ok, true);
    // 조회 평문 미기록: 이메일 같은 값은 레코드 번호 칸에도 남지 않는다
    await s.vault.recordAudit({ actorId: 'op-1', clientIp: '192.168.0.10', action: 'read', tableName: 'pii_reservations', recordId: 'kim@example.com', purpose: 'cs_lookup' });
    assert.equal(s.count('pii_access_audit', "record_id LIKE '%@%'"), 0);
    s.hold('pii_access_audit', 3, true);
    s.hold('pii_access_audit', 6, true);
    // 감사 로그 자체의 보존 잠금도 새 감사 행으로 남는다(GB11)
    assert.equal(s.count('pii_access_audit', "action = 'update' AND table_name = 'pii_access_audit' AND purpose LIKE 'legal_hold_set:%'"), 2);
    s.clock.t += 366 * DAY;
    const r = await s.vault.purgeExpiredRecords();
    assert.equal(r.counts.pii_access_audit, 9, '법적 보존 2건만 남는다(잠금 기록 2건 포함 9건 파기)');
    assert.ok(r.auditCheckpoints >= 2);
    assert.deepEqual(s.vault.db.prepare('SELECT audit_id FROM pii_access_audit ORDER BY audit_id').all().map((x) => Number(x.audit_id)), [3, 6]);
    const v = s.vault.verifyAuditChain();
    assert.equal(v.ok, true, JSON.stringify(v.errors));
    assert.ok(v.checkpointsUsed >= 2);
    // 삭제 뒤 새 기록도 이어진다
    await s.vault.recordAudit({ actorId: 'op-2', clientIp: '10.0.0.2', action: 'export', tableName: 'pii_tax_invoices', recordId: 'inv-1', purpose: 'tax_filing' });
    assert.equal(s.vault.verifyAuditChain().ok, true);
    // 보존 해제 뒤 다시 지워도 체인이 맞다
    s.hold('pii_access_audit', 3, false);
    s.clock.t += 366 * DAY;
    s.hold('pii_access_audit', 6, true);
    await s.vault.purgeExpiredRecords();
    await s.vault.recordAudit({ actorId: 'op-2', clientIp: '10.0.0.2', action: 'read', tableName: 'pii_reservations', recordId: 'ord-9', purpose: 'cs_lookup' });
    const v2 = s.vault.verifyAuditChain();
    assert.equal(v2.ok, true, JSON.stringify(v2.errors));
    // 변조는 잡아낸다
    s.vault.db.prepare("UPDATE pii_access_audit SET purpose = 'tampered' WHERE audit_id = 6").run();
    assert.equal(s.vault.verifyAuditChain().ok, false);
  } finally { s.close(); }
});

test('2-3 감사 보존 승격: 누적 정보주체가 임계값(시험 5명)에 닿으면 2년으로 올리고 기존 감사 로그 만료를 +1년 일괄 연장', async () => {
  const s = setup({ threshold: 5, ticketStore: null });
  try {
    for (let i = 0; i < 3; i += 1) await s.vault.recordAudit({ actorId: 'op', clientIp: '10.0.0.1', action: 'read', tableName: 'pii_reservations', recordId: `r${i}`, purpose: 'p' });
    const before = s.vault.db.prepare('SELECT audit_id, expires_at_ms FROM pii_access_audit ORDER BY audit_id').all();
    assert.equal(s.vault.checkAndPromoteAuditRetention(4).promoted, false);
    const res = s.vault.checkAndPromoteAuditRetention(5);
    assert.equal(res.promoted, true);
    assert.equal(res.retentionYears, 2);
    assert.equal(res.extendedRows, 3);
    const after = s.vault.db.prepare('SELECT audit_id, expires_at_ms FROM pii_access_audit ORDER BY audit_id').all();
    for (let i = 0; i < 3; i += 1) assert.equal(new Date(Number(after[i].expires_at_ms)).getUTCFullYear(), new Date(Number(before[i].expires_at_ms)).getUTCFullYear() + 1);
    const n = await s.vault.recordAudit({ actorId: 'op', clientIp: '10.0.0.1', action: 'read', tableName: 'pii_reservations', recordId: 'r9', purpose: 'p' });
    assert.equal(new Date(n.expiresAtMs).getUTCFullYear(), new Date(T0).getUTCFullYear() + 2);
    assert.equal(s.vault.checkAndPromoteAuditRetention(99).promoted, false, '이미 승격되면 다시 늘리지 않는다');
    assert.equal(s.vault.verifyAuditChain().ok, true, '만료일 변경은 해시 체인을 깨지 않는다');
  } finally { s.close(); }
});

test('2-4 5분 경량 정리: 30분 만료 이메일 삭제, 1시간 미결제는 expired_unpaid 1차 전이, 24시간 유예 + PG 미결제 확인 뒤 영구 삭제, 뒤늦은 승인은 보상', async () => {
  const s = setup();
  try {
    await s.optin.requestVerification({ email: 'a@example.com', purpose: 'waitlist', ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: '10.0.0.1' });
    await newOrder(s, 'ord-unpaid-1');
    await newOrder(s, 'ord-unpaid-2');
    await attachContact(s, 'ord-unpaid-1', 'buyer1@example.com');
    s.clock.t += 31 * MIN;
    let r = await s.vault.runLightweightPurge({ pgAdapter: s.pg });
    assert.equal(r.deletedPendingEmails, 1);
    assert.equal(r.expiredUnpaidTransitions, 0);
    s.clock.t += 30 * MIN;
    r = await s.vault.runLightweightPurge({ pgAdapter: s.pg });
    assert.equal(r.expiredUnpaidTransitions, 2);
    assert.equal(s.ledger('ord-unpaid-1').status, 'expired_unpaid', '물리 삭제는 보류');
    assert.equal(s.ledger('ord-unpaid-1').pending_contact_enc, null, '결제 이탈 주문의 임시 연락처는 바로 비운다');
    assert.equal(s.count('pii_reservations'), 0);
    // 유예 중 ord-unpaid-2에 뒤늦은 승인이 PG에 남았다
    s.pg.registerPayment({ paymentKey: 'pk-late-0002', orderId: 'ord-unpaid-2', amountKrw: 120_000 });
    s.clock.t += 23 * HOUR;
    r = await s.vault.runLightweightPurge({ pgAdapter: s.pg });
    assert.equal(r.deletedUnpaidOrders, 0, '유예 24시간 전에는 지우지 않는다');
    s.clock.t += 2 * HOUR;
    r = await s.vault.runLightweightPurge({ pgAdapter: s.pg });
    assert.equal(r.deletedUnpaidOrders, 1);
    assert.equal(r.compensatedLateApprovals, 1);
    assert.equal(s.ledger('ord-unpaid-1'), undefined);
    assert.equal(s.ledger('ord-unpaid-2').status, 'compensating_refund');
    assert.equal(s.count('refund_outbox', "order_id = 'ord-unpaid-2' AND state = 'pending'"), 1);
    // PG 조회 장애면 지우지 않고 다음 회차로 미룬다
    await newOrder(s, 'ord-unpaid-3');
    s.clock.t += 2 * HOUR;
    await s.vault.runLightweightPurge({ pgAdapter: s.pg });
    s.clock.t += 25 * HOUR;
    s.pg.switches.getPaymentFail = true;
    r = await s.vault.runLightweightPurge({ pgAdapter: s.pg });
    assert.equal(r.deferred, 1);
    assert.equal(s.ledger('ord-unpaid-3').status, 'expired_unpaid');
  } finally { s.close(); }
});

test('2-5 일일 03:00 배치: 6개 대상 표 만료 행 일괄 파기 + pii_purge_log 평문 0건, legal_hold 행은 남는다', async () => {
  const s = setup();
  try {
    await s.optin.requestVerification({ email: 'wait@example.com', purpose: 'waitlist', ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: '10.0.0.5' });
    const tok = s.email.sent[0].token;
    await s.optin.confirmVerificationToken({ rawToken: tok, csrfToken: (await s.optin.inspectVerificationToken(tok)).csrfToken });
    for (const id of ['ord-daily-01', 'ord-daily-02']) {
      await newOrder(s, id);
      await attachContact(s, id, `${id}@example.com`);
      await pay(s, id, `pk-${id}`);
    }
    await s.pay.processTicketSyncOutbox();
    s.vault.createDisputeRecord({ orderId: 'ord-daily-01', summary: '환불 문의 kim@example.com', receivedAtMs: T0, resolvedAtMs: T0 + DAY });
    s.vault.createTaxInvoice({ orderId: 'ord-daily-01', corpName: '주식회사 예시', bizNo: '123-45-67890', taxEmail: 'tax@example.com', supplyAmountKrw: 109_091, vatAmountKrw: 10_909, transactionDate: '2027-01-10' });
    s.hold('order_contract_ledger', 'ord-daily-02', true);
    assert.ok(s.count('pii_access_audit') > 0);
    s.clock.t = Date.UTC(2034, 0, 1);
    const r = await s.vault.purgeExpiredRecords({ runVacuum: true });
    for (const t of ['pii_reservations', 'pii_waitlist_verified', 'order_contract_ledger', 'payment_ledger', 'dispute_records', 'pii_tax_invoices', 'pii_access_audit']) {
      assert.ok(r.counts[t] >= 1, `${t} 파기 ${r.counts[t]}`);
    }
    assert.equal(s.count('pii_reservations'), 0);
    assert.equal(s.count('pii_waitlist_verified'), 0);
    assert.equal(s.count('dispute_records'), 0);
    assert.equal(s.count('pii_tax_invoices'), 0);
    assert.equal(s.count('order_contract_ledger'), 1, '법적 보존 걸린 주문만 남는다');
    assert.equal(s.ledger('ord-daily-02').legal_hold, 1);
    const log = s.vault.db.prepare('SELECT * FROM pii_purge_log').all();
    assert.ok(log.length >= 7);
    const text = JSON.stringify(log);
    for (const plain of ['@', 'example', '주식회사', '123-45-67890', 'ord-daily']) assert.equal(text.includes(plain), false, `파기 증적에 ${plain} 없음`);
    assert.equal(s.vault.verifyAuditChain().ok, true);
  } finally { s.close(); }
});

test('2-6 세금계산서 만료일: 2027년 거래 → 신고기한 2028-03-31 → 2033-03-31 만료(국세기본법 제85조의3 · 부가가치세법 제71조)', () => {
  const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
  assert.equal(iso(computeTaxFilingDeadlineMs('2027-06-15')), '2028-03-31');
  assert.equal(iso(computeTaxInvoiceExpiresAtMs('2027-06-15')), '2033-03-31');
  assert.equal(iso(computeTaxInvoiceExpiresAtMs(Date.UTC(2027, 0, 1, 0))), '2033-03-31');
  assert.equal(iso(computeTaxInvoiceExpiresAtMs(new Date(Date.UTC(2027, 11, 31, 14)))), '2033-03-31', 'KST 12-31 23시 거래도 2027년 거래');
  assert.equal(iso(computeTaxInvoiceExpiresAtMs(Date.UTC(2027, 11, 31, 16))), '2034-03-31', 'KST로 2028년이 된 거래');
  // 만료 시각은 2033-03-31 KST가 끝나는 순간(= 2033-04-01 00:00 KST)
  assert.equal(computeTaxInvoiceExpiresAtMs('2027-06-15'), Date.UTC(2033, 3, 1) - 9 * HOUR);
  // ISO 시각 문자열은 앞 4자리가 아니라 KST로 바꾼 연도(GB8 · B5)
  assert.equal(iso(computeTaxInvoiceExpiresAtMs('2027-12-31T16:00:00Z')), '2034-03-31', 'UTC 16시 = KST 2028-01-01');
  assert.equal(iso(computeTaxInvoiceExpiresAtMs('2027-12-31T14:59:59.000Z')), '2033-03-31');
  assert.equal(iso(computeTaxInvoiceExpiresAtMs('2028-01-01T08:00:00+09:00')), '2034-03-31');
  for (const bad of ['2027-02-30', '2027-13-01', '2027-06-15junk', '2027-06-15 ', 'abc']) {
    assert.throws(() => computeTaxInvoiceExpiresAtMs(bad), isErr(400, 'invalid_transaction_date'), bad);
  }
});

test('2-7 철회: legal_hold = 1은 보존 고지, 0은 즉시 삭제, HMAC 키 회전 직후 이전 키로 남은 대기 행까지 이중 매칭 삭제', async () => {
  await withTemp(async (dir) => {
    const file = path.join(dir, 'vault.sqlite');
    const kek = key();
    const hA = key();
    const hB = key();
    const clock = { t: T0 };
    const pg = new MockPaymentAdapter();
    let s = setup({ keys: { kekCurrent: kek, hmacCurrent: hA }, dataFile: file, clock, pg });
    const mail = 'choi@example.com';
    // 확정된 사전 알림 + 결제 확정 예매 + 아직 확인하지 않은 대기 행(이전 키 v1)
    await s.optin.requestVerification({ email: mail, purpose: 'waitlist', ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: '10.0.1.1' });
    let tok = s.email.sent.at(-1).token;
    await s.optin.confirmVerificationToken({ rawToken: tok, csrfToken: (await s.optin.inspectVerificationToken(tok)).csrfToken });
    await newOrder(s, 'ord-wd-0001');
    await attachContact(s, 'ord-wd-0001', mail);
    await pay(s, 'ord-wd-0001', 'pk-wd-0001');
    s.vault.createDisputeRecord({ orderId: 'ord-wd-0001', summary: '문의', receivedAtMs: T0 });
    await s.optin.requestVerification({ email: mail, purpose: 'waitlist', ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: '10.0.1.2' });
    // 다른 사람: 예매에 법적 보존
    await newOrder(s, 'ord-wd-0002');
    await attachContact(s, 'ord-wd-0002', 'hold@example.com');
    await pay(s, 'ord-wd-0002', 'pk-wd-0002');
    s.hold('pii_reservations', 'ord-wd-0002', true);
    s.close();

    // HMAC 키 회전 직후(재해시 배치 전), 새 키로 대기 행 하나 더
    s = setup({ keys: { kekCurrent: kek, hmacCurrent: hB, hmacCurrentVersion: 'v2', hmacPrev: hA, hmacPrevVersion: 'v1' }, dataFile: file, clock, pg });
    const o3 = await newOrder(s, 'ord-wd-0003');
    await s.optin.requestVerification({ email: mail, purpose: 'reservation', ageOver19OrGuardian: true, minorCancelNoticeAccepted: true, consentVersion: 'c1', consentAccepted: true, clientIp: '10.0.1.3', orderId: o3.orderId, orderSessionToken: o3.orderSessionToken });
    assert.deepEqual(s.vault.db.prepare('SELECT hmac_key_version AS v FROM email_verification_pending ORDER BY v').all().map((r) => r.v), ['v1', 'v2']);
    const res = await s.vault.withdrawByEmail({ email: ' Choi@Example.com ', actorId: 'subject', clientIp: '10.0.1.9' });
    assert.deepEqual(res.deleted, { pii_reservations: 1, pii_waitlist_verified: 1, email_verification_pending: 2, order_pending_contacts: 0 });
    assert.equal(s.count('email_verification_pending'), 0, '이전 키 v1 대기 행까지 모두 삭제');
    assert.deepEqual(res.statutoryRetention.map((x) => x.table).sort(), ['dispute_records', 'order_contract_ledger']);
    // 미종결 분쟁은 만료일 없이(처리 완료일부터 3년) 안내한다
    assert.ok(res.statutoryRetention.every((x) => x.basis && (x.expiresAtIso === null ? Boolean(x.expiryNote) : /^\d{4}-\d{2}-\d{2}T/.test(x.expiresAtIso))));
    assert.equal(res.statutoryRetention.find((x) => x.table === 'dispute_records').expiresAtIso, null);
    assert.equal(res.legalHoldCount, 0);
    assert.match(res.notice, /연락처는 바로 지웠습니다/);
    assert.equal(s.ledger('ord-wd-0001').status, 'paid_confirmed', '법정 보관 원장은 지우지 않는다');
    const held = await s.vault.withdrawByEmail({ email: 'hold@example.com' });
    assert.equal(held.deleted.pii_reservations, 0);
    assert.equal(held.retainedLegalHold.length, 1);
    assert.match(held.retainedLegalHold[0].reason, /법적 보존/);
    assert.equal(held.retainedLegalHold[0].releaseAfterIso, null, '잠금 해제 즉시 파기이므로 만료 예정일을 안내하지 않는다(GB5)');
    // 보존 잠금이 남아 있으면 「바로 지웠다」고 말하지 않고 해제 뒤 파기를 따로 안내한다(GB14)
    assert.equal(held.legalHoldCount, 1);
    assert.equal(held.releaseNote, LEGAL_HOLD_RELEASE_NOTE);
    assert.equal(held.retainedLegalHold[0].releaseNote, '안전 사고·분쟁 소명 완료 후 잠금 해제 시 파기');
    assert.equal(held.notice.includes('연락처는 바로 지웠습니다'), false);
    assert.match(held.notice, /보존 잠금/);
    assert.equal(s.count('pii_reservations'), 1);
    assert.equal(s.count('pii_access_audit', "action = 'delete' AND purpose = 'subject_withdrawal'"), 3);
    assert.equal(s.vault.verifyAuditChain().ok, true);
    s.close();
  });
});

// ───────────── 3. 이메일 이중 확인 ─────────────

test('3-1 이중 확인 입력: 만 14세 미만 · 성인/법정대리인 미확인 · 미성년자 취소 고지 미동의 · 필수 동의 누락 차단', async () => {
  const s = setup({ ticketStore: null });
  try {
    await newOrder(s, 'ord-age-0001');
    const base = { email: 'kid@example.com', consentVersion: 'c1', consentAccepted: true, clientIp: '10.2.0.1' };
    await assert.rejects(s.optin.requestVerification({ ...base, purpose: 'waitlist', ageOver14: false }), isErr(400, 'age_under_14'));
    await assert.rejects(s.optin.requestVerification({ ...base, purpose: 'reservation', orderId: 'ord-age-0001', minorCancelNoticeAccepted: true }), isErr(400, 'adult_or_guardian_required'));
    await assert.rejects(s.optin.requestVerification({ ...base, purpose: 'reservation', orderId: 'ord-age-0001', ageOver19OrGuardian: true }), isErr(400, 'minor_cancel_notice_required'));
    await assert.rejects(s.optin.requestVerification({ ...base, purpose: 'waitlist', ageOver14: true, consentAccepted: false }), isErr(400, 'consent_required'));
    await assert.rejects(s.optin.requestVerification({ ...base, email: 'not-an-email', purpose: 'waitlist', ageOver14: true }), isErr(400, 'invalid_email'));
    assert.equal(s.count('email_verification_pending'), 0);
    assert.equal(s.email.sent.length, 0);
  } finally { s.close(); }
});

test('3-2 속도 제한: 같은 이메일 또는 같은 IP 분당 3회 초과는 429, 1분 뒤 다시 허용', async () => {
  const s = setup({ ticketStore: null });
  try {
    const req = (email, ip) => s.optin.requestVerification({ email, purpose: 'waitlist', ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: ip });
    for (let i = 0; i < 3; i += 1) await req('same@example.com', `10.3.0.${i}`);
    await assert.rejects(req('SAME@example.com', '10.3.0.99'), isErr(429, 'rate_limited'));
    for (let i = 0; i < 3; i += 1) await req(`u${i}@example.com`, '10.3.1.1');
    await assert.rejects(req('u9@example.com', '10.3.1.1'), isErr(429, 'rate_limited'));
    s.clock.t += 61 * 1000;
    await req('u9@example.com', '10.3.1.1');
  } finally { s.close(); }
});

test('3-3 확인 링크 · 저장: 링크에 이메일 평문 0건, DB에는 토큰 SHA-256만, 파일 어디에도 이메일 평문이 없다', async () => {
  await withTemp(async (dir) => {
    const file = path.join(dir, 'vault.sqlite');
    const s = setup({ dataFile: file, ticketStore: null });
    const mail = 'secret.person@example.com';
    await s.optin.requestVerification({ email: mail, purpose: 'waitlist', ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: '10.4.0.1' });
    const { verifyUrl, token } = s.email.sent[0];
    assert.match(verifyUrl, /\?token=[A-Za-z0-9_-]{43}$/);
    // 발송 URL에서 직접 꺼낸 token이 발송 기록의 토큰과 같다(GC8)
    assert.equal(new URL(verifyUrl, 'https://example.invalid').searchParams.get('token'), token);
    for (const v of [mail, encodeURIComponent(mail), 'secret.person', 'example.com', Buffer.from(mail).toString('base64')]) assert.equal(verifyUrl.includes(v), false);
    const row = s.vault.db.prepare('SELECT * FROM email_verification_pending').get();
    assert.equal(row.token_hash, createHash('sha256').update(token).digest('hex'));
    assert.equal(JSON.stringify(row).includes(token), false);
    // WAL을 비우기 전(커밋 직후 WAL에만 있는 상태)에도 평문이 없어야 한다(GC7)
    assert.ok(existsSync(`${file}-wal`), 'WAL 파일이 있어야 비우기 전 상태를 볼 수 있다');
    for (const f of [file, `${file}-wal`]) {
      const bytes = readFileSync(f);
      assert.equal(bytes.includes(Buffer.from(mail)), false, `비우기 전 ${path.basename(f)}에 평문 없음`);
      assert.equal(bytes.includes(Buffer.from(token)), false, `비우기 전 ${path.basename(f)}에 토큰 원문 없음`);
    }
    s.vault.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    for (const f of [file, `${file}-wal`]) if (existsSync(f)) assert.equal(readFileSync(f).includes(Buffer.from(mail)), false, `${path.basename(f)}에 평문 없음`);
    s.close();
  });
});

test('3-4 GET 3회는 토큰을 소비하지 않고(메일 보안 스캐너 방어), POST는 원자적으로 1회만 성공, 2회차 · 동시 요청은 거부', async () => {
  const s = setup({ ticketStore: null });
  try {
    await s.optin.requestVerification({ email: 'scan@example.com', purpose: 'waitlist', teamSize: 4, ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: '10.5.0.1' });
    const token = s.email.sent[0].token;
    const views = [];
    for (let i = 0; i < 3; i += 1) views.push(await s.optin.inspectVerificationToken(token));
    assert.equal(s.count('email_verification_pending', "status = 'pending'"), 1);
    assert.equal(views[0].maskedEmail, 's***@e***.com');
    assert.equal(views[0].purpose, 'waitlist');
    await assert.rejects(s.optin.confirmVerificationToken({ rawToken: token, csrfToken: 'forged.1.x' }), isErr(403, 'csrf_invalid'));
    const results = await Promise.allSettled([
      s.optin.confirmVerificationToken({ rawToken: token, csrfToken: views[0].csrfToken }),
      s.optin.confirmVerificationToken({ rawToken: token, csrfToken: views[1].csrfToken }),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.ok(isErr(409, 'token_already_used')(results.find((r) => r.status === 'rejected').reason));
    await assert.rejects(s.optin.confirmVerificationToken({ rawToken: token, csrfToken: views[2].csrfToken }), isErr(409, 'token_already_used'));
    await assert.rejects(s.optin.confirmVerificationToken({ rawToken: token, csrfToken: views[0].csrfToken }), isErr(403, 'csrf_invalid'), 'CSRF 토큰은 1회용');
    assert.equal(s.count('pii_waitlist_verified'), 1);
    const w = s.vault.db.prepare('SELECT * FROM pii_waitlist_verified').get();
    assert.equal(Number(w.expires_at_ms), T0 + 90 * DAY);
    assert.equal(Number(w.team_size), 4);
    assert.equal(s.count('email_verification_pending'), 0, '사전 알림 확정 뒤 대기 행 삭제');
  } finally { s.close(); }
});

test('3-5 만료 링크: GET은 그 자리에서 폐기하고 410, 사전 알림 확정 시 같은 이메일의 다른 대기 행도 삭제', async () => {
  const s = setup({ ticketStore: null });
  try {
    await s.optin.requestVerification({ email: 'late@example.com', purpose: 'waitlist', ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: '10.6.0.1' });
    s.clock.t += 31 * MIN;
    await assert.rejects(s.optin.inspectVerificationToken(s.email.sent[0].token), isErr(410, 'token_expired'));
    assert.equal(s.count('email_verification_pending'), 0);
    await s.optin.requestVerification({ email: 'dup@example.com', purpose: 'waitlist', ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: '10.6.0.2' });
    await s.optin.requestVerification({ email: 'dup@example.com', purpose: 'waitlist', ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: '10.6.0.3' });
    const tok = s.email.sent.at(-1).token;
    const done = await s.optin.confirmVerificationToken({ rawToken: tok, csrfToken: (await s.optin.inspectVerificationToken(tok)).csrfToken });
    assert.equal(done.removedDuplicatePending, 1);
    assert.equal(s.count('email_verification_pending'), 0);
  } finally { s.close(); }
});

test('3-6 예매 확인은 pii_reservations에 미리 적재하지 않는다(결제 이탈 시 연락처 잔존 0건), 기본 스텁은 발송 403', async () => {
  const s = setup({ ticketStore: null });
  try {
    await newOrder(s, 'ord-optin-01');
    const r = await attachContact(s, 'ord-optin-01', 'pay.later@example.com');
    assert.deepEqual(r, { confirmed: true, purpose: 'reservation', orderId: 'ord-optin-01', removedOtherLinks: 0 });
    assert.notEqual(s.ledger('ord-optin-01').contact_verified_at_ms, null);
    assert.notEqual(s.ledger('ord-optin-01').email_hmac, null);
    assert.equal(s.count('pii_reservations'), 0);
    assert.notEqual(s.ledger('ord-optin-01').pending_contact_enc, null);
    assert.equal(s.count('email_verification_pending'), 0);
    s.clock.t += 61 * MIN;
    await s.vault.runLightweightPurge({ pgAdapter: s.pg });
    s.clock.t += 25 * HOUR;
    await s.vault.runLightweightPurge({ pgAdapter: s.pg });
    assert.equal(s.count('pii_reservations'), 0);
    assert.equal(s.count('order_contract_ledger'), 0, '결제 이탈 주문과 임시 연락처가 모두 사라진다');
  } finally { s.close(); }
  const stub = setup({ email: new PrelaunchStubEmailAdapter(), ticketStore: null });
  try {
    await assert.rejects(stub.optin.requestVerification({ email: 'x@example.com', purpose: 'waitlist', ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: '10.7.0.1' }), isErr(403, LOCKED));
    assert.equal(stub.count('email_verification_pending'), 0, '보내지 못한 확인 요청은 남지 않는다');
  } finally { stub.close(); }
});

// ───────────── 4. 결제 · outbox · 보상 취소 ─────────────

test('4-1 정상 결제: 단일 트랜잭션 paid_confirmed + 5년 보존 + pii_reservations + issue_ticket outbox → 워커가 티켓 발급, 중복 웹훅은 멱등', async () => {
  const s = setup();
  try {
    await newOrder(s, 'ord-ok-0001');
    await attachContact(s, 'ord-ok-0001', 'ok@example.com', { name: '김하나', phone: '010-1234-5678' });
    const res = await pay(s, 'ord-ok-0001', 'pk-ok-0001');
    assert.equal(res.status, 'paid_confirmed');
    assert.equal(res.reservationCreated, true);
    const l = s.ledger('ord-ok-0001');
    assert.equal(l.payment_key, 'pk-ok-0001');
    assert.equal(new Date(Number(l.expires_at_ms)).toISOString().slice(0, 10), '2032-01-10');
    assert.equal(l.pending_contact_enc, null);
    const resv = s.vault.db.prepare('SELECT * FROM pii_reservations').get();
    assert.equal(Number(resv.expires_at_ms), T0 + 30 * DAY + 30 * DAY);
    assert.deepEqual(s.vault.readReservationContact('ord-ok-0001', s.admin()), { name: '김하나', email: 'ok@example.com', phone: '010-1234-5678' });
    const ob = s.vault.db.prepare('SELECT * FROM ticket_sync_outbox').all();
    assert.equal(ob.length, 1);
    assert.equal(ob[0].op, 'issue_ticket');
    assert.equal(ob[0].idempotency_key, 'pg-order:ord-ok-0001');
    assert.equal(ob[0].state, 'pending');
    assert.equal(s.count('payment_ledger', "event_type = 'payment_confirmed'"), 1);
    const replay = await pay(s, 'ord-ok-0001', 'pk-ok-0001');
    assert.equal(replay.idempotentReplay, true);
    const w = await s.pay.processTicketSyncOutbox();
    assert.equal(w.issued, 1);
    assert.equal((await s.tickets.summarizeEvent('orbit-0301')).issuedCount, 1);
    assert.equal(s.count('ticket_sync_outbox', "state = 'done'"), 1);
    assert.equal((await s.pay.processTicketSyncOutbox()).processed, 0, '이미 끝난 일은 다시 하지 않는다');
  } finally { s.close(); }
});

test('4-2 웹훅 서명: HMAC 불일치 · ±5분 밖 시각은 401, 기본 스텁 PG는 403', async () => {
  const s = setup();
  try {
    await newOrder(s, 'ord-sig-0001');
    s.pg.registerPayment({ paymentKey: 'pk-sig-0001', orderId: 'ord-sig-0001', amountKrw: 120_000 });
    const rawBody = '{"a":1}';
    const ts = Math.floor(T0 / 1000);
    await assert.rejects(s.pay.processPaymentConfirmation({ orderId: 'ord-sig-0001', paymentKey: 'pk-sig-0001', rawBody, webhookTimestampSec: ts, webhookSecret: WEBHOOK_SECRET, webhookSignature: '0'.repeat(64) }), isErr(401, 'webhook_signature_invalid'));
    await assert.rejects(s.pay.processPaymentConfirmation({ orderId: 'ord-sig-0001', paymentKey: 'pk-sig-0001', rawBody, webhookTimestampSec: ts - 301, webhookSecret: WEBHOOK_SECRET, webhookSignature: signWebhookPayload(rawBody, ts - 301, WEBHOOK_SECRET) }), isErr(401, 'webhook_timestamp_out_of_window'));
    assert.equal(s.ledger('ord-sig-0001').status, 'pending_payment');
  } finally { s.close(); }
  const stub = setup({ pg: new PrelaunchStubPaymentAdapter(), ticketStore: null });
  try {
    await newOrder(stub, 'ord-stub-001');
    await assert.rejects(stub.pay.processPaymentConfirmation({ orderId: 'ord-stub-001', paymentKey: 'pk-stub-001' }), isErr(403, LOCKED));
    await assert.rejects(new PrelaunchStubPaymentAdapter().cancelPayment({}), isErr(403, LOCKED));
  } finally { stub.close(); }
});

test('4-3 만료된 pending_payment에 뒤늦은 승인: 확정하지 않고 compensating_refund 보상 취소 → 환불 워커가 failed_compensated로 종결', async () => {
  const s = setup();
  try {
    await newOrder(s, 'ord-late-001');
    s.clock.t += 61 * MIN; // 경량 정리가 아직 돌지 않아 상태는 pending_payment 그대로
    const r = await pay(s, 'ord-late-001', 'pk-late-001');
    assert.equal(r.status, 'compensating_refund');
    assert.equal(r.reason, 'late_approval_after_expiry');
    const l = s.ledger('ord-late-001');
    assert.equal(l.status, 'compensating_refund');
    assert.equal(l.confirmed_at_ms, null);
    assert.equal(s.count('ticket_sync_outbox'), 0, '발권하지 않는다');
    assert.equal(s.count('pii_reservations'), 0);
    const w = await s.pay.processRefundOutbox();
    assert.equal(w.succeeded, 1);
    assert.equal(s.ledger('ord-late-001').status, 'failed_compensated');
    assert.equal((await s.pg.getPayment('pk-late-001')).status, 'CANCELED');
    // expired_unpaid로 넘어간 주문도 같다
    await newOrder(s, 'ord-late-002');
    s.clock.t += 61 * MIN;
    await s.vault.runLightweightPurge({ pgAdapter: s.pg });
    assert.equal((await pay(s, 'ord-late-002', 'pk-late-002')).status, 'compensating_refund');
    // 금액 위변조(1원 차이)와 통화 불일치도 보상 취소
    await newOrder(s, 'ord-amt-0001');
    assert.equal((await pay(s, 'ord-amt-0001', 'pk-amt-0001', { amountKrw: 119_999 })).reason, 'amount_mismatch');
    await newOrder(s, 'ord-cur-0001');
    assert.equal((await pay(s, 'ord-cur-0001', 'pk-cur-0001', { currency: 'USD' })).reason, 'currency_mismatch');
  } finally { s.close(); }
});

test('4-4 타 주문 침해: 주문 B의 paymentKey를 주문 A에 내면 자동 취소 없이 409 + 보안 경보, A · B 모두 그대로', async () => {
  const s = setup();
  try {
    await newOrder(s, 'ord-own-000A');
    await readyOrder(s, 'ord-own-000B');
    s.pg.registerPayment({ paymentKey: 'pk-own-000B', orderId: 'ord-own-000B', amountKrw: 120_000 });
    await assert.rejects(s.pay.processPaymentConfirmation({ orderId: 'ord-own-000A', paymentKey: 'pk-own-000B' }), isErr(409, 'order_ownership_mismatch'));
    assert.equal(s.pg.cancelCalls.length, 0, 'cancelPayment를 절대 부르지 않는다');
    assert.equal(s.count('refund_outbox'), 0);
    assert.equal(s.count('security_alerts', "alert_type = 'order_ownership_mismatch'"), 1);
    assert.equal(s.ledger('ord-own-000A').status, 'pending_payment');
    assert.equal(s.ledger('ord-own-000B').status, 'pending_payment');
    assert.equal((await s.pay.processPaymentConfirmation({ orderId: 'ord-own-000B', paymentKey: 'pk-own-000B' })).status, 'paid_confirmed');
  } finally { s.close(); }
});

test('4-5 중복결제: 이미 paid_confirmed인 O1에 다른 paymentKey B가 오면 O1과 바인딩 키는 그대로, B만 is_duplicate_excess로 격리 환불', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-dup-0001');
    await pay(s, 'ord-dup-0001', 'pk-dup-000A');
    const r = await pay(s, 'ord-dup-0001', 'pk-dup-000B');
    assert.equal(r.duplicateExcessIsolated, true);
    const l = s.ledger('ord-dup-0001');
    assert.equal(l.status, 'paid_confirmed');
    assert.equal(l.payment_key, 'pk-dup-000A');
    const ro = s.vault.db.prepare('SELECT * FROM refund_outbox').all();
    assert.equal(ro.length, 1);
    assert.equal(ro[0].payment_key, 'pk-dup-000B');
    assert.equal(Number(ro[0].is_duplicate_excess), 1);
    await s.pay.processRefundOutbox();
    assert.equal((await s.pg.getPayment('pk-dup-000B')).status, 'CANCELED');
    assert.equal((await s.pg.getPayment('pk-dup-000A')).status, 'DONE');
    assert.equal(s.ledger('ord-dup-0001').status, 'paid_confirmed', '정상 주문은 종결 상태로 바뀌지 않는다');
    assert.equal(s.count('security_alerts', "alert_type = 'duplicate_payment_excess'"), 1);
  } finally { s.close(); }
});

test('4-6 발권 뒤 0원 취소(24시간 미만): UNIQUE(order_id, op) 충돌 없이 void_ticket → 티켓 무효화 → 현장 체크인 409 order_voided', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-zero-001', { eventStartAtMs: T0 + 10 * HOUR, eventEndAtMs: T0 + 12 * HOUR });
    await pay(s, 'ord-zero-001', 'pk-zero-001');
    await s.pay.processTicketSyncOutbox();
    // 호출자가 남은 시간을 크게 적어도 무시하고 원장의 시작 시각으로 계산한다
    const r = await cancelAsSubject(s, 'ord-zero-001', { hoursBeforeStart: 1000 });
    assert.equal(r.hoursBeforeStart, 10);
    assert.equal(r.refundAmountKrw, 0);
    assert.equal(r.status, 'cancelled');
    // 0원 취소 확정: 계약 기록 5년, 연락처는 지금 + 30일과 행사 종료 + 30일 중 이른 날
    assert.equal(Number(s.ledger('ord-zero-001').expires_at_ms), addYearsMs(T0, 5));
    assert.equal(Number(s.vault.db.prepare("SELECT expires_at_ms FROM pii_reservations WHERE order_id = 'ord-zero-001'").get().expires_at_ms), T0 + 30 * DAY);
    assert.equal(s.count('refund_outbox'), 0);
    assert.deepEqual(s.vault.db.prepare("SELECT op, state FROM ticket_sync_outbox WHERE order_id = 'ord-zero-001' ORDER BY seq").all().map((x) => `${x.op}:${x.state}`), ['issue_ticket:done', 'void_ticket:done']);
    const summary = await s.tickets.summarizeEvent('orbit-0301');
    assert.equal(summary.refundedCount, 1, '티켓 저장소에서도 무효(환불) 처리');
    await assert.rejects(s.pay.verifyTicketCheckinWithOrderGuard({ orderId: 'ord-zero-001', code: 'ORB4-AAAAAAAA-AAAA', eventId: 'orbit-0301' }), isErr(409, 'order_voided'));
    // 정상 주문은 같은 경로로 입장한다
    await readyOrder(s, 'ord-zero-002');
    await pay(s, 'ord-zero-002', 'pk-zero-002');
    await s.pay.processTicketSyncOutbox();
    const l = s.ledger('ord-zero-002');
    const code = s.vault.dec(s.vault.openEnvelope('order_contract_ledger', 'ord-zero-002', l), 'order_contract_ledger', 'ord-zero-002', 'ticket_code_enc', l.ticket_code_enc);
    await assert.rejects(s.pay.verifyTicketCheckinWithOrderGuard({ orderId: 'ord-zero-002', code: 'ORB4-AAAAAAAA-AAAA', eventId: 'orbit-0301' }), isErr(409, 'ticket_order_mismatch'));
    assert.equal((await s.pay.verifyTicketCheckinWithOrderGuard({ orderId: 'ord-zero-002', code, eventId: 'orbit-0301' })).checkedIn, true);
  } finally { s.close(); }
});

test('4-7 취소된 주문에 뒤늦은 issue_ticket 워커: 원장 상태 재확인으로 발권 차단', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-skip-001');
    await pay(s, 'ord-skip-001', 'pk-skip-001');
    // 워커가 돌기 전에 원장이 취소 · 보상 상태로 바뀐 경우
    s.vault.db.prepare("UPDATE order_contract_ledger SET status = 'cancelled' WHERE order_id = 'ord-skip-001'").run();
    const w = await s.pay.processTicketSyncOutbox();
    assert.equal(w.skipped, 1);
    assert.equal(w.issued, 0);
    assert.equal((await s.tickets.summarizeEvent('orbit-0301')).issuedCount, 0);
    assert.equal(s.vault.db.prepare("SELECT last_error FROM ticket_sync_outbox WHERE order_id = 'ord-skip-001'").get().last_error, 'skipped:cancelled');
    // 정상 취소 흐름(환불 있음)에서도 발권 전 취소면 발권하지 않는다
    await readyOrder(s, 'ord-skip-002');
    await pay(s, 'ord-skip-002', 'pk-skip-002');
    const c = await cancelAsSubject(s, 'ord-skip-002');
    assert.equal(c.refundAmountKrw, 120_000);
    assert.equal(c.status, 'cancelled');
    assert.equal((await s.tickets.summarizeEvent('orbit-0301')).issuedCount, 0);
  } finally { s.close(); }
});

test('4-8 PG 취소 응답 시간 초과: 다시 취소하지 않고 getPayment 취소 내역 대조로 이중 환불 방지', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-to-00001', { eventStartAtMs: T0 + 30 * HOUR, eventEndAtMs: T0 + 33 * HOUR });
    await pay(s, 'ord-to-00001', 'pk-to-00001');
    await s.pay.processTicketSyncOutbox();
    s.pg.switches.cancelTimeoutOnce = true; // 취소는 반영됐는데 응답만 잃음
    const r = await cancelAsSubject(s, 'ord-to-00001');
    assert.equal(r.refundAmountKrw, 60_000);
    assert.equal(r.refundResult.succeeded, 1);
    assert.equal(s.pg.cancelCalls.length, 1, '취소 호출은 한 번뿐');
    const p = await s.pg.getPayment('pk-to-00001');
    assert.equal(p.balanceAmountKrw, 60_000);
    assert.equal(p.cancels.length, 1);
    assert.equal(s.ledger('ord-to-00001').status, 'cancelled');

    // 취소가 PG에 반영되지 않은 시간 초과: 대기 유지 → 다음 회차에 같은 멱등성 키로 한 번만 반영
    await readyOrder(s, 'ord-to-00002');
    await pay(s, 'ord-to-00002', 'pk-to-00002');
    s.pg.switches.cancelTimeoutNoApply = true;
    const r2 = await cancelAsSubject(s, 'ord-to-00002');
    assert.equal(r2.refundResult.pending, 1);
    assert.equal(s.ledger('ord-to-00002').status, 'compensating_refund');
    s.pg.switches.cancelTimeoutNoApply = false;
    assert.equal((await s.pay.processRefundOutbox()).succeeded, 1);
    const p2 = await s.pg.getPayment('pk-to-00002');
    assert.equal(p2.cancels.length, 1);
    assert.equal(p2.balanceAmountKrw, 0);
    // 시간 초과 뒤 재시도도 처음과 같은 멱등성 키로만 부른다(GC9)
    const retryKeys = s.pg.cancelCalls.filter((c) => c.paymentKey === 'pk-to-00002').map((c) => c.idempotencyKey);
    assert.equal(retryKeys.length, 2);
    assert.deepEqual([...new Set(retryKeys)], ['refund:cancel:ord-to-00002']);
    assert.equal(s.ledger('ord-to-00002').status, 'cancelled');

    // 영구 실패: compensating_refund 유지 + 운영자 경보
    await readyOrder(s, 'ord-to-00003');
    await pay(s, 'ord-to-00003', 'pk-to-00003');
    s.pg.switches.cancelAlwaysFail = true;
    await cancelAsSubject(s, 'ord-to-00003');
    for (let i = 0; i < 5; i += 1) await s.pay.processRefundOutbox();
    assert.equal(s.vault.db.prepare("SELECT state FROM refund_outbox WHERE order_id = 'ord-to-00003'").get().state, 'failed_alert');
    assert.equal(s.ledger('ord-to-00003').status, 'compensating_refund');
    assert.equal(s.count('security_alerts', "alert_type = 'refund_failed'"), 1);
  } finally { s.close(); }
});

test('4-9 법정 청약철회 우선: statutoryWithdrawalEligible이면 24시간 미만이어도 100% 환급', async () => {
  const pure = calculateRefundWithStatutoryBoundary({ product: 'orbit04', paidAmount: 120_000, hoursBeforeStart: 2, statutoryWithdrawalEligible: true });
  assert.equal(pure.refundRate, 100);
  assert.equal(pure.refundAmount, 120_000);
  assert.equal(pure.contractualRefundAmount, 0);
  assert.equal(pure.band, 'statutory_withdrawal_100');
  assert.match(pure.ruleSummary, /제17조/);
  assert.equal(calculateRefundWithStatutoryBoundary({ product: 'orbit04', paidAmount: 120_000, hoursBeforeStart: 2 }).refundAmount, 0);
  const s = setup();
  try {
    await readyOrder(s, 'ord-stat-001', { eventStartAtMs: T0 + 5 * HOUR, eventEndAtMs: T0 + 8 * HOUR });
    await pay(s, 'ord-stat-001', 'pk-stat-001');
    await s.pay.processTicketSyncOutbox();
    // 법정 청약철회 판정은 운영자만: 참가자가 스스로 켜면 403
    await assert.rejects(cancelAsSubject(s, 'ord-stat-001', { statutoryWithdrawalEligible: true }), isErr(403, 'operator_role_required'));
    // 역할 문자열만으로는 운영자 경로를 열 수 없다
    await assert.rejects(s.pay.requestOrderCancellation({ orderId: 'ord-stat-001', statutoryWithdrawalEligible: true, actorRole: 'ops_admin', actorId: 'op-1', clientIp: '10.9.0.2' }),
      isErr(401, 'operator_session_required'));
    const r = await s.pay.requestOrderCancellation({ orderId: 'ord-stat-001', statutoryWithdrawalEligible: true, actorRole: 'ops_admin', ...s.op({ clientIp: '10.9.0.2' }) });
    assert.equal(r.refundAmountKrw, 120_000);
    assert.equal(r.status, 'cancelled');
    assert.equal((await s.pg.getPayment('pk-stat-001')).status, 'CANCELED');
  } finally { s.close(); }
});

test('4-10 발권 영구 실패: 재시도 한도(5회) 초과 시 compensating_refund + refund_outbox + void_ticket', async () => {
  const failing = { async issueTicket() { throw Object.assign(new Error('티켓 저장소 장애'), { code: 'store_busy', status: 503 }); }, async markRefunded() {}, async checkInTicket() {} };
  const s = setup({ ticketStore: failing });
  try {
    await readyOrder(s, 'ord-fail-001');
    await pay(s, 'ord-fail-001', 'pk-fail-001');
    for (let i = 0; i < 4; i += 1) assert.equal((await s.pay.processTicketSyncOutbox()).retried, 1);
    assert.equal((await s.pay.processTicketSyncOutbox()).failed, 1);
    assert.equal(s.ledger('ord-fail-001').status, 'compensating_refund');
    assert.equal(s.count('refund_outbox', "order_id = 'ord-fail-001'"), 1);
    assert.equal(s.count('ticket_sync_outbox', "order_id = 'ord-fail-001' AND op = 'void_ticket'"), 1);
    await s.pay.processRefundOutbox();
    assert.equal(s.ledger('ord-fail-001').status, 'failed_compensated');
  } finally { s.close(); }
});

// ───────────── 5. 6대 기동 검증 ─────────────

const SEAL = createHash('sha256').update('review-seal').digest('hex');

function liveConfig() {
  return {
    paymentMode: 'live', emailMode: 'live',
    lockVerified: true, reviewSealSha256: SEAL, expectedReviewSealSha256: SEAL,
    kekCurrent: key(), hmacCurrent: key(), kekPrev: key(), hmacPrev: randomBytes(32).toString('base64'),
    kekCurrentVersion: 'v2', kekPrevVersion: 'v1', hmacCurrentVersion: 'v2', hmacPrevVersion: 'v1',
    pgSecretKey: 'pg_secret_local_only_0123456789', emailApiKey: 'mail_api_local_only_0123456789',
    tlsVersion: 'TLSv1.3', httpsOnly: true, tlsRuntimeVerified: true, operatorAuthReady: true,
    lightweightPurgeActive: true, dailyPurgeActive: true,
    auditStoreReady: true, auditCheckpointsReady: true, auditRetentionYears: 1, requiredAuditRetentionYears: 1,
    ticketStoreReady: true, ledgerReady: true, outboxReady: true, webhookTableReady: true,
  };
}

test('5-1 Fail-Closed: 6개 조건을 하나씩 빠뜨릴 때마다 기동 거부, 모두 채우면 통과, 기본은 prelaunch_stub', () => {
  assert.deepEqual(assertLiveLaunchReady({}), { mode: 'prelaunch_stub', liveAllowed: false, paymentMode: 'prelaunch_stub', emailMode: 'prelaunch_stub' });
  assert.equal(assertLiveLaunchReady(liveConfig()).liveAllowed, true);
  const breaks = {
    // 봉인 해시는 형식만이 아니라 기대값과 실제로 같아야 한다(GA16 · CA2)
    '1_prelaunch_lock_verified': [{ lockVerified: false }, { reviewSealSha256: 'abc' }, { reviewSealSha256: createHash('sha256').update('other').digest('hex') },
      { expectedReviewSealSha256: undefined }, { reviewSealSha256: '0'.repeat(64), expectedReviewSealSha256: '0'.repeat(64) }],
    // 한쪽만 live여도 PG 비밀키 · 이메일 키가 둘 다 필요하고, 비어 있는 선택 키(PREV)도 실패다(GA17)
    '2_key_formats': [{ kekCurrent: randomBytes(31).toString('hex') }, { hmacCurrent: undefined }, { kekPrev: randomBytes(33).toString('hex') }, { hmacPrev: 'short' }, { kekPrev: '' },
      { pgSecretKey: '' }, { pgSecretKey: undefined }, { emailApiKey: 'bad key' }, { emailApiKey: undefined }],
    '3_tls': [{ tlsVersion: 'TLSv1.2' }, { httpsOnly: false }, { tlsRuntimeVerified: false }, { operatorAuthReady: undefined }],
    '4_purge_schedulers': [{ lightweightPurgeActive: false }, { dailyPurgeActive: undefined }],
    // 누적 정보주체가 임계값을 넘어 2년이 필요한데 1년이면 거부(GA16)
    '5_audit': [{ auditStoreReady: false }, { auditCheckpointsReady: false }, { auditRetentionYears: 0 }, { requiredAuditRetentionYears: 2 }, { requiredAuditRetentionYears: undefined }],
    '6_stores': [{ ticketStoreReady: false }, { ledgerReady: false }, { outboxReady: false }, { webhookTableReady: false }],
  };
  for (const [id, variants] of Object.entries(breaks)) {
    for (const patch of variants) {
      for (const modes of [{}, { paymentMode: 'live', emailMode: 'prelaunch_stub' }, { paymentMode: 'prelaunch_stub', emailMode: 'live' }]) {
        assert.throws(() => assertLiveLaunchReady({ ...liveConfig(), ...patch, ...modes }), (e) => e instanceof FailClosedBootError && e.failClosed === true
          && e.missing.length === 1 && e.missing[0].id === id, `${id} ${JSON.stringify(patch)} ${JSON.stringify(modes)}`);
      }
    }
  }
  const ok = assertLiveLaunchReady(liveConfig());
  assert.ok(ok.launchGateProof && Object.isFrozen(ok.launchGateProof));
  const all = assert.throws(() => assertLiveLaunchReady({ paymentMode: 'live' }), (e) => e.missing.length === 6);
  assert.equal(all, undefined);
  assert.throws(() => assertLiveLaunchReady({ paymentMode: 'real' }), FailClosedBootError);
});

test('5-2 환경변수 · 런타임 준비 상태: 기본은 잠금, 검증 플래그 정식 키 지원, 실제 금고 상태로 4~6번을 채운다', async () => {
  const cfg = resolveLaunchConfigFromEnv({ EXPERIENCE_PRELAUNCH_LOCK_VERIFIED: 'true', EXPERIENCE_HTTPS_ONLY: '1', EXPERIENCE_TLS_VERSION: 'TLSv1.3' });
  assert.equal(cfg.lockVerified, true);
  assert.equal(cfg.paymentMode, 'prelaunch_stub');
  assert.equal(cfg.emailMode, 'prelaunch_stub');
  assert.equal(resolveLaunchConfigFromEnv({}).lockVerified, false);
  // 명세 정본 플래그 이름(대문자 내부 조어 문자열 없이 글자 코드로 조립)
  const canonical = ['EXPERIENCE', String.fromCharCode(84, 50), 'LOCK', 'VERIFIED'].join('_');
  assert.equal(LOCK_VERIFIED_ENV, canonical);
  assert.equal(resolveLaunchConfigFromEnv({ [canonical]: 'true' }).lockVerified, true);
  assert.equal(resolveLaunchConfigFromEnv({ [canonical]: 'false', EXPERIENCE_PRELAUNCH_LOCK_VERIFIED: 'true' }).lockVerified, false, '정본이 명시적으로 꺼져 있으면 예비 키로 덮지 않는다');
  assert.equal(resolveLaunchConfigFromEnv({ [canonical]: '0', EXPERIENCE_PRELAUNCH_LOCK_VERIFIED: '1' }).lockVerified, false);
  // 정본 키가 있기만 하면('' · off · disabled 포함) 예비 키로 절대 넘어가지 않는다(GA15 · CA1)
  for (const v of ['', 'off', 'disabled', ' ', 'TRUEISH']) {
    assert.equal(resolveLaunchConfigFromEnv({ [canonical]: v, EXPERIENCE_PRELAUNCH_LOCK_VERIFIED: 'true' }).lockVerified, false, JSON.stringify(v));
  }
  assert.equal(resolveLaunchConfigFromEnv({ [canonical]: ' TRUE ' }).lockVerified, true);
  // KEK · HMAC 정본 키가 별칭보다 앞선다
  const kc = key();
  const env2 = resolveLaunchConfigFromEnv({ EXPERIENCE_PII_KEK_CURRENT: kc, EXPERIENCE_KEK_CURRENT: key(), EXPERIENCE_PII_HMAC_KEY_CURRENT: kc, EXPERIENCE_PII_KEK_PREV: key(), EXPERIENCE_PII_HMAC_KEY_PREV: key(),
    EXPERIENCE_PII_KEK_PREV_VERSION: 'v0', EXPERIENCE_PII_HMAC_KEY_PREV_VERSION: 'v0' });
  assert.equal(env2.kekCurrent, kc);
  assert.equal(env2.hmacCurrent, kc);
  assert.equal(resolveLaunchConfigFromEnv({ EXPERIENCE_KEK_CURRENT: kc }).kekCurrent, kc, '옛 별칭도 2순위로 읽는다');
  // 선택 PREV 키가 있는데 비었거나 길이가 틀리면 무시하지 않고 즉시 실패
  for (const bad of [{ EXPERIENCE_PII_KEK_PREV: '' }, { EXPERIENCE_PII_KEK_PREV: '   ' }, { EXPERIENCE_PII_HMAC_KEY_PREV: randomBytes(31).toString('hex') }, { EXPERIENCE_HMAC_PREV: 'x' }]) {
    assert.throws(() => resolveLaunchConfigFromEnv(bad), (e) => e instanceof FailClosedBootError && e.missing[0].id === '2_key_formats', JSON.stringify(Object.keys(bad)));
  }
  const s = setup();
  try {
    let rt = buildRuntimeReadiness({ vault: s.vault, ticketStore: s.tickets });
    assert.equal(rt.lightweightPurgeActive, false, '예약을 켜기 전에는 4번 미충족');
    // 누적 정보주체 수와 필요한 감사 보존 연수를 함께 돌려준다(GA16)
    assert.equal(rt.cumulativeSubjectCount, 0);
    assert.equal(rt.requiredAuditRetentionYears, 1);
    assert.equal(rt.ledgerReady && rt.outboxReady && rt.webhookTableReady && rt.auditStoreReady && rt.ticketStoreReady, true);
    s.vault.startPurgeSchedulers({ pgAdapter: s.pg });
    rt = buildRuntimeReadiness({ vault: s.vault, ticketStore: s.tickets });
    assert.equal(rt.lightweightPurgeActive && rt.dailyPurgeActive, true);
    s.vault.stopPurgeSchedulers();
    // 티켓 저장소는 발급 · 입장 · 무효화 · 집계 함수와 열린 DB가 모두 있어야 준비로 본다(GA19)
    assert.equal(buildRuntimeReadiness({ vault: s.vault, ticketStore: { issueTicket() {} } }).ticketStoreReady, false);
    const closed = openTicketStore(null, { now: s.now });
    closed.close();
    assert.equal(buildRuntimeReadiness({ vault: s.vault, ticketStore: closed }).ticketStoreReady, false);
  } finally { s.close(); }
});

test('5-3 기본 묶음(createSecurityLock): 결제 · 이메일 모두 prelaunch_stub이라 실제 호출은 403 t2_locked, live는 6대 검증 없이 열리지 않는다', async () => {
  const keys = makeKeys();
  const lock = createSecurityLock({ keys });
  try {
    assert.equal(lock.paymentMode, 'prelaunch_stub');
    assert.equal(lock.emailMode, 'prelaunch_stub');
    assert.equal(lock.pgAdapter.isPrelaunchStub, true);
    assert.equal(lock.emailAdapter.isPrelaunchStub, true);
    await assert.rejects(lock.pgAdapter.getPayment('pk-any-0001'), isErr(403, LOCKED));
    await assert.rejects(lock.pgAdapter.cancelPayment({}), isErr(403, LOCKED));
    await assert.rejects(lock.emailAdapter.sendVerificationEmail({ to: 'x@example.com' }), isErr(403, LOCKED));
    await assert.rejects(lock.optin.requestVerification({ email: 'x@example.com', purpose: 'waitlist', ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: '10.0.0.1' }), isErr(403, LOCKED));
  } finally { lock.close(); }
  // 모의 어댑터를 live 자리에 넣으면 6대 검증 전에 바로 거부(GA20)
  assert.throws(() => createSecurityLock({ keys, paymentMode: 'live', livePaymentAdapter: new MockPaymentAdapter() }), isErr(500, 'mock_adapter_forbidden_in_live'));
  assert.throws(() => createSecurityLock({ keys, emailMode: 'live', liveEmailAdapter: new MockEmailAdapter() }), isErr(500, 'mock_adapter_forbidden_in_live'));
  // 실제 어댑터라도 6대 검증 없이는 열리지 않는다
  const realPg = { async getPayment() { return null; }, async confirmPayment() { return null; }, async cancelPayment() { return null; } };
  assert.throws(() => createSecurityLock({ keys, paymentMode: 'live', livePaymentAdapter: realPg }), FailClosedBootError);
});

// ───────────── 6. F5 규칙 ─────────────

test('6-1 F5: security-lock 폴더 전 파일에 대문자 내부 조어 문자열 0건(소문자 오류 코드 t2_locked 밖에는 대소문자 무관도 0건)', () => {
  const files = readdirSync(LOCK_DIR);
  assert.deepEqual(files.sort(), ['email-double-optin.mjs', 'envelope-crypto.mjs', 'fail-closed-gate.mjs', 'index.mjs', 'payment-outbox.mjs', 'pii-vault.mjs', 'server-bridge.mjs']);
  for (const f of files) {
    const text = readFileSync(path.join(LOCK_DIR, f), 'utf8');
    assert.equal(/T2/.test(text), false, `${f}: T2 0건`);
    assert.equal(/t2/i.test(text.replace(/'t2_locked'/g, '')), false, `${f}: 소문자 오류 코드 밖 대소문자 무관 0건`);
    // 사용자에게 보이는 한글 문구(따옴표 안)에는 소문자 코드도 싣지 않는다
    for (const m of text.matchAll(/'([^'\n]*[가-힣][^'\n]*)'|`([^`\n]*[가-힣][^`\n]*)`/g)) assert.equal(/t2/i.test(m[0]), false, `${f}: 문구 ${m[0].slice(0, 40)}`);
    assert.equal(/from ['"](?!node:|\.)/.test(text), false, `${f}: 외부 패키지 import 0건`);
    assert.equal(/\bfetch\(|node:https?|node:net|node:tls/.test(text), false, `${f}: 외부 네트워크 코드 0건`);
  }
  assert.equal(GENESIS_HASH.length, 64);
});

// ───────────── 7. 3자 교차 검수 지적 회귀 ─────────────

test('7-1 마스킹(GA24 · A11 · GB19): 숫자 민감키 · 주민번호 · 카드 · 계좌 · 결제키도 [MASKED], 한글 · 따옴표 이메일과 긴 토큰도 가린다', () => {
  const tok = randomBytes(24).toString('hex');
  const out = maskSensitive({
    phone: 1012345678, birth: 19950315, birthday: '1995-03-15', bizNo: 1234567890, biz_no: '123-45-67890', ssn: '950315-1234567', residentId: 9503151234567,
    cardNo: 4111111111111111, accountNumber: '110-123-456789', paymentKey: 'pk_live_abcdef', address: '서울시 마포구', secret: 42, token: 7,
    ok: null, flag: true, n: 3,
    note: `문의 홍길동@example.com, kim'soo@example.com, 토큰 ${tok}`,
  });
  for (const k of ['phone', 'birth', 'birthday', 'bizNo', 'biz_no', 'ssn', 'residentId', 'cardNo', 'accountNumber', 'paymentKey', 'address', 'secret', 'token']) assert.equal(out[k], '[MASKED]', k);
  assert.equal(out.ok, null);
  assert.equal(out.flag, true);
  assert.equal(out.n, 3);
  const text = JSON.stringify(out);
  for (const plain of ['1012345678', '19950315', '홍길동@', 'example.com', "kim'soo", tok, '950315']) assert.equal(text.includes(plain), false, plain);
});

test('7-2 B8 비동기 안전: withBusyRetry는 비동기 SQLITE_BUSY도 다시 시도하고, inTransaction은 비동기 콜백을 롤백하며 거부한다', async () => {
  let calls = 0;
  const v = await withBusyRetry(async () => {
    calls += 1;
    await sleep(1);
    if (calls < 3) throw Object.assign(new Error('database is locked'), { errcode: 5 });
    return 'done';
  }, { baseDelayMs: 1 });
  assert.equal(v, 'done');
  assert.equal(calls, 3);
  await assert.rejects(withBusyRetry(async () => { throw Object.assign(new Error('SQLITE_BUSY'), { errcode: 5 }); }, { attempts: 2, baseDelayMs: 1 }), isErr(503, 'vault_busy'));
  const s = setup({ ticketStore: null });
  try {
    const db = s.vault.db;
    assert.throws(() => inTransaction(db, 'BEGIN IMMEDIATE', async () => {
      db.prepare("INSERT INTO vault_meta (key, value) VALUES ('async_probe', '1')").run();
    }), (e) => e instanceof TypeError && e.message === 'inTransaction callback must be synchronous');
    assert.equal(db.isTransaction, false);
    assert.equal(s.count('vault_meta', "key = 'async_probe'"), 0, '조기 커밋 없이 롤백');
    await assert.rejects(s.vault.tx(async () => 1), TypeError);
  } finally { s.close(); }
});

test('7-3 접속기록 · 최소 권한(GB1 · CB10 · GB12): 복호화는 ops_admin만, 빈 · unknown · unspecified 인자 거부, 감사 표 이름 화이트리스트와 레코드 번호 평문 해시', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-acl-0001');
    await pay(s, 'ord-acl-0001', 'pk-acl-0001');
    const read = (patch) => () => s.vault.readReservationContact('ord-acl-0001', s.admin(patch));
    assert.throws(read({ actorRole: 'checkin_staff' }), isErr(403, 'forbidden_role'));
    assert.throws(read({ actorRole: 'subject' }), isErr(403, 'forbidden_role'));
    assert.throws(read({ actorRole: 'root' }), isErr(403, 'forbidden_role'));
    assert.throws(read({ actorRole: undefined }), isErr(403, 'forbidden_role'));
    assert.throws(read({ actorId: '' }), isErr(400, 'audit_actor_required'));
    assert.throws(read({ actorId: 'unknown' }), isErr(400, 'audit_actor_required'));
    assert.throws(read({ clientIp: 'unknown' }), isErr(400, 'audit_client_ip_required'));
    assert.throws(read({ purpose: '' }), isErr(400, 'audit_purpose_required'));
    assert.throws(read({ purpose: 'unspecified' }), isErr(400, 'audit_purpose_required'));
    const before = s.count('pii_access_audit', "action = 'read'");
    assert.equal(read({})().email, 'ord-acl-0001@example.com');
    assert.equal(s.count('pii_access_audit', "action = 'read'"), before + 1);
    // 사전 알림 · 세금계산서 복호화도 같은 규칙
    await s.optin.requestVerification({ email: 'wl@example.com', purpose: 'waitlist', ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: nextIp() });
    const tok = s.email.sent.at(-1).token;
    const w = await s.optin.confirmVerificationToken({ rawToken: tok, csrfToken: (await s.optin.inspectVerificationToken(tok)).csrfToken });
    assert.throws(() => s.vault.readWaitlistContact(w.waitlistId, s.admin({ actorRole: 'checkin_staff' })), isErr(403, 'forbidden_role'));
    assert.equal(s.vault.readWaitlistContact(w.waitlistId, s.admin()).email, 'wl@example.com');
    const inv = s.vault.createTaxInvoice({ orderId: 'ord-acl-0001', corpName: '주식회사 예시', bizNo: '123-45-67890', supplyAmountKrw: 1, vatAmountKrw: 0, transactionDate: '2027-01-10' });
    assert.throws(() => s.vault.readTaxInvoice(inv.invoiceId, s.admin({ purpose: 'unspecified' })), isErr(400, 'audit_purpose_required'));
    assert.equal(s.vault.readTaxInvoice(inv.invoiceId, s.admin({ purpose: 'tax_filing' })).bizNo, '123-45-67890');
    // recordAudit: 금고 표 목록 밖 이름 거부, 전화 · 주민번호 · 이메일 모양 레코드 번호는 해시로만 남긴다
    await assert.rejects(s.vault.recordAudit({ actorId: 'op', clientIp: '10.0.0.1', action: 'read', tableName: 'users; DROP', recordId: 'x', purpose: 'p' }), isErr(400, 'invalid_audit_table'));
    for (const rid of ['010-1234-5678', '01012345678', '950315-1234567', 'kim@example.com', '123-45-67890']) {
      await s.vault.recordAudit({ actorId: 'op', clientIp: '10.0.0.1', action: 'read', tableName: 'pii_reservations', recordId: rid, purpose: 'cs' });
    }
    const ids = s.vault.db.prepare('SELECT record_id FROM pii_access_audit').all().map((r) => r.record_id).join('|');
    for (const plain of ['1234-5678', '01012345678', '950315', '@', '67890']) assert.equal(ids.includes(plain), false, plain);
    assert.equal(s.vault.verifyAuditChain().ok, true);
  } finally { s.close(); }
});

test('7-4 감사 체인 꼬리(GB10 · CB5 · B3): 체크포인트 없이 끝 행을 지우거나 전부 지우면 탐지, 배치로 끝까지 지운 경우는 종단 체크포인트로 통과', async () => {
  const mk = async () => {
    const s = setup({ ticketStore: null });
    for (let i = 1; i <= 5; i += 1) await s.vault.recordAudit({ actorId: 'op', clientIp: '10.0.0.1', action: 'read', tableName: 'pii_reservations', recordId: `r${i}`, purpose: 'cs' });
    assert.equal(s.vault.metaGet('audit_head_id'), '5');
    return s;
  };
  let s = await mk();
  try {
    s.vault.db.prepare('DELETE FROM pii_access_audit WHERE audit_id >= 4').run();
    const v = s.vault.verifyAuditChain();
    assert.equal(v.ok, false);
    assert.equal(v.errors[0].problem, 'tail_truncated');
  } finally { s.close(); }
  s = await mk();
  try {
    s.vault.db.prepare('DELETE FROM pii_access_audit').run();
    assert.equal(s.vault.verifyAuditChain().ok, false, '무단 전량 삭제');
    assert.equal(s.vault.readiness().auditStoreReady, false);
  } finally { s.close(); }
  s = await mk();
  try {
    // 정상 파기: 마지막 생존 행까지 모두 만료 → 종단 체크포인트(next = 6, 5번 해시)
    const head = s.vault.metaGet('audit_head_hash');
    s.clock.t += 400 * DAY;
    const r = await s.vault.purgeExpiredRecords();
    assert.equal(r.counts.pii_access_audit, 5);
    assert.equal(s.count('pii_access_audit'), 0);
    assert.equal(s.vault.db.prepare('SELECT last_deleted_entry_hash AS h FROM audit_chain_checkpoints WHERE next_surviving_audit_id = 6').get().h, head);
    assert.equal(s.vault.verifyAuditChain().ok, true);
    await s.vault.recordAudit({ actorId: 'op', clientIp: '10.0.0.1', action: 'read', tableName: 'pii_reservations', recordId: 'r6', purpose: 'cs' });
    assert.equal(s.vault.verifyAuditChain().ok, true, '새 행이 종단 체크포인트에 이어진다');
    // 보존 잠금 행 뒤 꼬리를 정상 파기한 경우도 통과
    s.hold('pii_access_audit', 6, true);
    for (let i = 0; i < 3; i += 1) await s.vault.recordAudit({ actorId: 'op', clientIp: '10.0.0.1', action: 'read', tableName: 'pii_reservations', recordId: `t${i}`, purpose: 'cs' });
    s.clock.t += 400 * DAY;
    await s.vault.purgeExpiredRecords();
    assert.deepEqual(s.vault.db.prepare('SELECT audit_id FROM pii_access_audit').all().map((x) => Number(x.audit_id)), [6]);
    assert.equal(s.vault.verifyAuditChain().ok, true);
  } finally { s.close(); }
});

test('7-5 legal_hold 변경 감사(GB11): 모든 표의 보존 잠금 설정 · 해제가 legal_hold_set · legal_hold_release 감사 행으로 남는다', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-hold-001');
    await pay(s, 'ord-hold-001', 'pk-hold-001');
    for (const [t, id] of [['order_contract_ledger', 'ord-hold-001'], ['pii_reservations', 'ord-hold-001']]) {
      assert.equal(s.hold(t, id, true, { actorId: 'op-7', clientIp: '10.0.0.7' }), 1);
      assert.equal(s.hold(t, id, false, { actorId: 'op-7', clientIp: '10.0.0.7' }), 1);
    }
    assert.equal(s.hold('pii_access_audit', 1, true), 1);
    assert.equal(s.count('pii_access_audit', "purpose LIKE 'legal_hold_set:%'"), 3);
    assert.equal(s.count('pii_access_audit', "purpose LIKE 'legal_hold_release:%'"), 2);
    assert.equal(s.count('pii_access_audit', "purpose LIKE 'legal_hold_%' AND table_name = 'pii_access_audit'"), 1);
    assert.equal(s.count('pii_access_audit', "actor_id = 'op-7' AND purpose LIKE 'legal_hold_%'"), 4);
    assert.equal(s.hold('pii_reservations', 'ord-none-000', true), 0, '없는 행은 바꾸지 않는다');
    assert.equal(s.vault.verifyAuditChain().ok, true);
  } finally { s.close(); }
});

test('7-6 일일 배치 자동 승격(GB9 · CB11 · B2): 누적 정보주체가 임계값 이상이면 감사 로그를 지우기 전에 2년으로 올려 1년 만료 행이 살아남는다', async () => {
  const s = setup({ threshold: 5, ticketStore: null });
  try {
    for (let i = 0; i < 3; i += 1) await s.vault.recordAudit({ actorId: 'op', clientIp: '10.0.0.1', action: 'read', tableName: 'pii_reservations', recordId: `r${i}`, purpose: 'cs' });
    s.vault.incrementSubjectCountSync(5);
    s.clock.t += 400 * DAY;
    const r = await s.vault.purgeExpiredRecords();
    assert.equal(r.auditRetentionPromotion.promoted, true);
    assert.equal(r.counts.pii_access_audit, 0, '승격으로 +1년 연장돼 지우지 않는다');
    assert.equal(s.count('pii_access_audit'), 3);
    assert.equal(s.vault.readiness().auditRetentionYears, 2);
    s.clock.t += 400 * DAY;
    assert.equal((await s.vault.purgeExpiredRecords()).counts.pii_access_audit, 3, '2년이 지나면 파기');
    assert.equal(s.vault.verifyAuditChain().ok, true);
  } finally { s.close(); }
});

test('7-7 경량 정리 Fail-Closed(GB1 · GB2 · GB3 · CB6 · GC1 · GC2): 404 · 빈 응답 · 망 오류 · 알 수 없는 상태는 보류, 명시적 미결제만 삭제, 승인 뒤 취소는 5년 보관', async () => {
  const s = setup({ ticketStore: null });
  try {
    const ids = ['ord-fc-0001', 'ord-fc-0002', 'ord-fc-0003', 'ord-fc-0004', 'ord-fc-0005', 'ord-fc-0006', 'ord-fc-0007', 'ord-fc-0008',
      'ord-fc-0010', 'ord-fc-0011', 'ord-fc-0012', 'ord-fc-0013', 'ord-fc-0014', 'ord-fc-0015'];
    for (const id of ids) await newOrder(s, id);
    await newOrder(s, 'ord-fc-0009'); // 실제 PG에 한 번도 묻지 않은 주문(스텁 삭제 대상)
    s.clock.t += 61 * MIN;
    await s.vault.runLightweightPurge({ pgAdapter: null });
    s.clock.t += 25 * HOUR;
    let r = await s.vault.runLightweightPurge({ pgAdapter: null });
    assert.equal(r.deferred, ids.length + 1, 'PG 어댑터가 없으면 하나도 지우지 않는다');
    assert.equal(r.deletedUnpaidOrders, 0);
    const answers = {
      'ord-fc-0001': () => { throw Object.assign(new Error('forbidden'), { status: 403, code: 'forbidden' }); },
      'ord-fc-0002': () => { throw Object.assign(new Error('net'), { code: 'ECONNRESET' }); },
      'ord-fc-0003': () => ({ orderId: 'ord-fc-0003', status: 'WAITING_FOR_DEPOSIT', paymentKey: 'pk-fc-0003', amountKrw: 120_000 }),
      'ord-fc-0004': () => ({ orderId: 'ord-other-01', status: 'DONE', paymentKey: 'pk-other-01', amountKrw: 120_000, balanceAmountKrw: 120_000 }),
      'ord-fc-0005': () => null,
      'ord-fc-0006': () => { throw Object.assign(new Error('not found'), { status: 404, code: 'NOT_FOUND' }); },
      'ord-fc-0007': () => ({ orderId: 'ord-fc-0007', status: 'CANCELED', paymentKey: 'pk-fc-0007', amountKrw: 120_000, balanceAmountKrw: 0, currency: 'KRW' }),
      'ord-fc-0008': () => ({ orderId: 'ord-fc-0008', status: 'CANCELED', paymentKey: 'pk-fc-0008', amountKrw: 120_000, balanceAmountKrw: 1000 }),
      'ord-fc-0010': () => ({ orderId: 'ord-fc-0010', status: 'NOT_FOUND' }),
      'ord-fc-0011': () => ({ orderId: 'ord-fc-0011', status: 'ABORTED' }),
      'ord-fc-0012': () => ({ orderId: 'ord-fc-0012', status: 'EXPIRED', paymentKey: 'pk-fc-0012' }),
      'ord-fc-0013': () => ({ orderId: 'ord-fc-0013', status: 'PARTIAL_CANCELED', paymentKey: 'pk-fc-0013', amountKrw: 120_000 }),
      'ord-fc-0014': () => undefined,
      'ord-fc-0015': () => new Promise(() => {}), // 응답 없이 멈춘 PG
    };
    const pg = { async getPayment({ orderId }) { return answers[orderId](); } };
    r = await s.vault.runLightweightPurge({ pgAdapter: pg, pgTimeoutMs: 30 });
    assert.equal(r.deletedUnpaidOrders, 2, 'NOT_FOUND · 결제 키 없는 ABORTED만 지운다');
    assert.equal(r.retainedCancelledOrders, 1);
    const left = s.vault.db.prepare('SELECT order_id FROM order_contract_ledger ORDER BY order_id').all().map((x) => x.order_id);
    assert.deepEqual(left, ['ord-fc-0001', 'ord-fc-0002', 'ord-fc-0003', 'ord-fc-0004', 'ord-fc-0005', 'ord-fc-0006', 'ord-fc-0007', 'ord-fc-0008', 'ord-fc-0009',
      'ord-fc-0012', 'ord-fc-0013', 'ord-fc-0014', 'ord-fc-0015']);
    assert.equal(r.ownershipMismatches, 1);
    assert.equal(s.count('security_alerts', "alert_type = 'purge_order_ownership_mismatch' AND order_id = 'ord-fc-0004'"), 1);
    assert.equal(s.ledger('ord-fc-0004').status, 'expired_unpaid', '타 주문 결제로 보상 취소 · 키 바인딩을 하지 않는다');
    assert.equal(s.ledger('ord-fc-0004').payment_key, null);
    assert.equal(s.count('refund_outbox'), 0);
    // 승인 뒤 취소된 결제는 미결제 삭제가 아니라 5년 법정 보관 계약으로 옮긴다(GB1 · GB2)
    const c7 = s.ledger('ord-fc-0007');
    assert.equal(c7.status, 'cancelled');
    assert.equal(c7.payment_key, 'pk-fc-0007');
    assert.equal(Number(c7.expires_at_ms), addYearsMs(s.clock.t, 5));
    assert.equal(s.count('payment_ledger', "order_id = 'ord-fc-0007' AND event_type = 'pg_canceled_retained'"), 1);
    // 상태와 잔액이 어긋나거나 부분 취소 잔액이 없으면 추정하지 않고 경보 후 보류(GB3 · GA9)
    assert.equal(s.ledger('ord-fc-0008').status, 'expired_unpaid');
    assert.equal(s.ledger('ord-fc-0013').status, 'expired_unpaid');
    assert.equal(s.count('security_alerts', "alert_type = 'pg_balance_invalid'"), 2);
    // 삭제는 동반 기록과 파기 증적을 같은 트랜잭션으로 남긴다(CB2)
    assert.equal(s.count('pii_purge_log', "table_name = 'order_contract_ledger:expired_unpaid'"), 2);
    // 출시 전 잠금 스텁: 실제 PG에 물은 적이 있는 주문은 지우지 않고, 한 번도 묻지 않은 주문만 지운다
    s.vault.db.prepare("UPDATE order_contract_ledger SET last_pg_status = NULL WHERE order_id = 'ord-fc-0009'").run();
    r = await s.vault.runLightweightPurge({ pgAdapter: new PrelaunchStubPaymentAdapter() });
    assert.equal(r.deletedUnpaidOrders, 1);
    assert.equal(s.ledger('ord-fc-0009'), undefined);
    assert.notEqual(s.ledger('ord-fc-0006'), undefined, '404를 받은 주문은 스텁 판단으로도 지우지 않는다');
    assert.notEqual(s.ledger('ord-fc-0004'), undefined, '타 주문 결제가 돌아온 주문도 스텁 판단으로 지우지 않는다');
    // 스텁이 아닌데 잠금 오류를 흉내 내면 보류
    r = await s.vault.runLightweightPurge({ pgAdapter: { async getPayment() { throw new SecurityLockError(403, LOCKED, 'x'); } } });
    assert.equal(r.deletedUnpaidOrders, 0);
  } finally { s.close(); }
});

test('7-8 보상 취소 원자성(GB4 · GB5 · CB4 · B6): 잘못된 금액 · 키는 경보 후 전이 0건, 다른 키가 묶인 원장은 outbox를 만들지 않는다', async () => {
  const s = setup({ ticketStore: null });
  try {
    await newOrder(s, 'ord-comp-001');
    for (const bad of [{ amountKrw: NaN }, { amountKrw: 0 }, { amountKrw: -5 }, { amountKrw: 1.5 }, { paymentKey: '' }, { paymentKey: null }]) {
      const r = s.vault.txSync(() => s.vault.compensateOrderSync({ orderId: 'ord-comp-001', paymentKey: 'pk-comp-001', amountKrw: 1000, reasonCode: 'x', ...bad }));
      assert.equal(r.transitioned, false, JSON.stringify(bad));
      assert.equal(r.invalidInput, true);
    }
    assert.equal(s.count('security_alerts', "alert_type = 'compensation_input_invalid'"), 6);
    assert.equal(s.count('refund_outbox'), 0);
    assert.equal(s.ledger('ord-comp-001').status, 'pending_payment');
    s.vault.db.prepare("UPDATE order_contract_ledger SET payment_key = 'pk-bound-01' WHERE order_id = 'ord-comp-001'").run();
    const r = s.vault.txSync(() => s.vault.compensateOrderSync({ orderId: 'ord-comp-001', paymentKey: 'pk-other-01', amountKrw: 1000, reasonCode: 'x' }));
    assert.deepEqual(r, { transitioned: false, ledgerChanged: false, refundQueued: false, voidQueued: false });
    assert.equal(s.count('refund_outbox'), 0);
    const ok = s.vault.txSync(() => s.vault.compensateOrderSync({ orderId: 'ord-comp-001', paymentKey: 'pk-bound-01', amountKrw: 1000, reasonCode: 'x' }));
    assert.equal(ok.transitioned, true);
    assert.equal(ok.refundQueued, true);
    const again = s.vault.txSync(() => s.vault.compensateOrderSync({ orderId: 'ord-comp-001', paymentKey: 'pk-bound-01', amountKrw: 1000, reasonCode: 'x' }));
    assert.equal(again.transitioned, false, '이미 보상 중이면 다시 만들지 않는다');
    assert.equal(s.count('refund_outbox'), 1);
  } finally { s.close(); }
});

test('7-9 철회 완전성(GB6 · CB1 · B1 · GB13): 결제 대기 주문의 임시 연락처를 지우고, 연락처 30일 파기 뒤 두 번째 철회에도 원장에서 법정 보관을 고지한다', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-wd2-0001', { email: 'again@example.com' });
    assert.notEqual(s.ledger('ord-wd2-0001').pending_contact_enc, null);
    const first = await s.vault.withdrawByEmail({ email: 'again@example.com' });
    assert.equal(first.deleted.order_pending_contacts, 1);
    assert.equal(s.ledger('ord-wd2-0001').pending_contact_enc, null);
    assert.equal(s.ledger('ord-wd2-0001').contact_verified_at_ms, null);
    assert.equal(first.statutoryRetention.length, 0, '결제 전 주문은 계약 기록이 아니다');
    // 철회 뒤 결제가 들어와도 연락처 미확인으로 확정하지 않는다
    assert.equal((await pay(s, 'ord-wd2-0001', 'pk-wd2-0001')).reason, 'unverified_contact');

    await readyOrder(s, 'ord-wd2-0002', { email: 'later@example.com', eventStartAtMs: T0 + DAY, eventEndAtMs: T0 + DAY + 2 * HOUR });
    await pay(s, 'ord-wd2-0002', 'pk-wd2-0002');
    s.vault.createTaxInvoice({ orderId: 'ord-wd2-0002', corpName: '주식회사 예시', bizNo: '123-45-67890', supplyAmountKrw: 109_091, vatAmountKrw: 10_909, transactionDate: '2027-01-10' });
    s.clock.t += 40 * DAY;
    await s.vault.purgeExpiredRecords();
    assert.equal(s.count('pii_reservations'), 0, '연락처는 행사 30일 뒤 파기');
    for (let i = 0; i < 2; i += 1) {
      const res = await s.vault.withdrawByEmail({ email: 'later@example.com' });
      assert.deepEqual(res.statutoryRetention.map((x) => x.table).sort(), ['order_contract_ledger', 'pii_tax_invoices'], `${i + 1}번째 철회`);
      assert.match(res.statutoryRetention.find((x) => x.table === 'order_contract_ledger').basis, /5년/);
    }
  } finally { s.close(); }
});

test('7-10 분쟁 기록(GB7 · CB2 · B4): 미종결 분쟁은 만료일 없이 일일 배치에서 보호, resolveDisputeRecord가 처리 완료일 + 3년을 정하고 감사한다', async () => {
  const s = setup({ ticketStore: null });
  try {
    const open = s.vault.createDisputeRecord({ orderId: 'ord-dsp-0001', summary: '환불 문의', receivedAtMs: T0 });
    assert.equal(open.expiresAtMs, null);
    s.clock.t += 10 * 365 * DAY;
    await s.vault.purgeExpiredRecords();
    assert.equal(s.count('dispute_records'), 1, '미종결 분쟁은 10년이 지나도 지우지 않는다');
    const resolvedAt = s.clock.t;
    const r = s.vault.resolveDisputeRecord({ disputeId: open.disputeId, ...s.op({ actorId: 'op-3', clientIp: '10.0.0.3' }) });
    assert.equal(r.resolvedAtMs, resolvedAt);
    assert.equal(r.expiresAtMs, addYearsMs(resolvedAt, 3));
    assert.equal(s.count('pii_access_audit', "purpose LIKE 'dispute_resolved:%' AND table_name = 'dispute_records' AND actor_id = 'op-3'"), 1);
    assert.throws(() => s.vault.resolveDisputeRecord({ disputeId: open.disputeId, ...s.op() }), isErr(409, 'dispute_already_resolved'));
    assert.throws(() => s.vault.resolveDisputeRecord({ disputeId: 'nope', ...s.op() }), isErr(404, 'dispute_not_found'));
    s.clock.t += 2 * 365 * DAY;
    await s.vault.purgeExpiredRecords();
    assert.equal(s.count('dispute_records'), 1);
    s.clock.t += 2 * 365 * DAY;
    await s.vault.purgeExpiredRecords();
    assert.equal(s.count('dispute_records'), 0, '처리 완료 3년 뒤 파기');
  } finally { s.close(); }
});

test('7-11 원장 파기 동반 정리(GB15) · VACUUM(CB8): 지운 주문의 웹훅 · 끝난 outbox를 같은 트랜잭션에서 파기, 보존 잠금 주문의 작업 기록은 남는다', async () => {
  const s = setup();
  try {
    for (const id of ['ord-gc-00001', 'ord-gc-00002']) {
      await readyOrder(s, id);
      await pay(s, id, `pk-${id}`);
    }
    await s.pay.processTicketSyncOutbox();
    s.hold('order_contract_ledger', 'ord-gc-00002', true);
    assert.equal(s.count('webhook_events', "order_id = 'ord-gc-00001'"), 1);
    s.clock.t = Date.UTC(2033, 0, 1);
    const r = await s.vault.purgeExpiredRecords();
    assert.equal(r.counts.order_contract_ledger, 1);
    assert.equal(r.counts.webhook_events, 1);
    assert.equal(r.counts.ticket_sync_outbox, 1);
    assert.equal(r.vacuumed, true, '삭제가 있고 7일 넘게 VACUUM하지 않았으면 실행');
    for (const t of ['webhook_events', 'ticket_sync_outbox', 'refund_outbox']) assert.equal(s.count(t, "order_id = 'ord-gc-00001'"), 0, t);
    assert.equal(s.count('webhook_events', "order_id = 'ord-gc-00002'"), 1);
    assert.equal(s.count('ticket_sync_outbox', "order_id = 'ord-gc-00002'"), 1);
    assert.ok(s.count('pii_purge_log', "table_name = 'webhook_events'") >= 1);
    await s.optin.requestVerification({ email: 'vac@example.com', purpose: 'waitlist', ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: nextIp() });
    s.clock.t += HOUR;
    const r2 = await s.vault.purgeExpiredRecords();
    assert.equal(r2.counts.email_verification_pending, 1);
    assert.equal(r2.vacuumed, false, '삭제가 있어도 7일 안에는 다시 하지 않는다');
    s.clock.t += 8 * DAY;
    assert.equal((await s.vault.purgeExpiredRecords()).vacuumed, false, '삭제가 없으면 하지 않는다');
    assert.equal((await s.vault.purgeExpiredRecords({ runVacuum: true })).vacuumed, true);
  } finally { s.close(); }
});

test('7-12 스케줄러 오류 가시성(CB7 · GB20): 기동 첫 실행이 실패하면 경보 + lastError, readiness와 기동 검증 4번이 비활성으로 본다', async () => {
  const s = setup();
  try {
    const seen = [];
    s.vault.db.exec('DROP TABLE pii_purge_log;');
    s.vault.startPurgeSchedulers({ pgAdapter: s.pg, onError: (e) => seen.push(e) });
    const rd = s.vault.readiness();
    assert.equal(rd.dailyPurgeActive, false);
    assert.notEqual(rd.lastDailyError, null);
    assert.equal(rd.schemaOk, false);
    assert.equal(seen.length, 1);
    assert.equal(s.count('security_alerts', "alert_type = 'purge_scheduler_failed'"), 1);
    assert.equal(buildRuntimeReadiness({ vault: s.vault, ticketStore: s.tickets }).dailyPurgeActive, false);
    s.vault.stopPurgeSchedulers();
  } finally { s.close(); }
});

test('7-13 이중 확인 보강(GA22 · A10 · CA7): 만료 링크는 CSRF보다 먼저 410으로 폐기, 같은 이메일 사전 알림 재확인은 갱신만 하고 정보주체 수를 늘리지 않는다', async () => {
  const s = setup({ ticketStore: null });
  try {
    await s.optin.requestVerification({ email: 'slow@example.com', purpose: 'waitlist', ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: nextIp() });
    const tok = s.email.sent.at(-1).token;
    const view = await s.optin.inspectVerificationToken(tok);
    s.clock.t += 31 * MIN; // CSRF(10분)와 링크(30분)가 모두 만료
    await assert.rejects(s.optin.confirmVerificationToken({ rawToken: tok, csrfToken: view.csrfToken }), isErr(410, 'token_expired'));
    assert.equal(s.count('email_verification_pending'), 0, '만료 행은 그 자리에서 삭제');
    await assert.rejects(s.optin.confirmVerificationToken({ rawToken: tok, csrfToken: 'x.1.y' }), isErr(403, 'csrf_invalid'));

    const confirm = async (teamSize) => {
      await s.optin.requestVerification({ email: 'Same@Example.com', purpose: 'waitlist', teamSize, ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: nextIp() });
      const t = s.email.sent.at(-1).token;
      return s.optin.confirmVerificationToken({ rawToken: t, csrfToken: (await s.optin.inspectVerificationToken(t)).csrfToken });
    };
    const a = await confirm(2);
    s.clock.t += 5 * DAY;
    const b = await confirm(4);
    assert.equal(b.updatedExisting, true);
    assert.equal(b.waitlistId, a.waitlistId);
    assert.equal(s.count('pii_waitlist_verified'), 1);
    assert.equal(s.vault.metaGet('cumulative_subject_count'), '1');
    const row = s.vault.db.prepare('SELECT team_size, expires_at_ms FROM pii_waitlist_verified').get();
    assert.equal(Number(row.team_size), 4);
    assert.equal(Number(row.expires_at_ms), s.clock.t - 5 * DAY + 90 * DAY, '재확인은 보관 기한을 늘리지 않는다(GA18)');
  } finally { s.close(); }
});

test('7-14 예매 연락처 바인딩(A6 · GA8 · CA10): 주문 세션 토큰 필수, 새 링크는 예전 링크를 무효화하고 확정 시 같은 주문의 다른 링크를 모두 지운다', async () => {
  const s = setup({ ticketStore: null });
  try {
    const o = await newOrder(s, 'ord-bind-001');
    const base = { purpose: 'reservation', ageOver19OrGuardian: true, minorCancelNoticeAccepted: true, consentVersion: 'c1', consentAccepted: true, orderId: 'ord-bind-001' };
    await assert.rejects(s.optin.requestVerification({ ...base, email: 'x@example.com', clientIp: nextIp() }), isErr(403, 'order_session_required'));
    await assert.rejects(s.optin.requestVerification({ ...base, email: 'x@example.com', clientIp: nextIp(), orderSessionToken: randomBytes(32).toString('base64url') }), isErr(403, 'order_session_mismatch'));
    await assert.rejects(s.optin.requestVerification({ ...base, email: 'x@example.com', clientIp: nextIp(), orderSessionToken: o.orderSessionToken, phone: 'call me' }), isErr(400, 'invalid_phone'));
    assert.equal(s.count('email_verification_pending'), 0);
    assert.equal(s.ledger('ord-bind-001').order_session_token_hash, createHash('sha256').update(o.orderSessionToken).digest('hex'));
    assert.equal(JSON.stringify(s.ledger('ord-bind-001')).includes(o.orderSessionToken), false, '세션 토큰 원문은 저장하지 않는다');

    await s.optin.requestVerification({ ...base, email: 'old@example.com', clientIp: nextIp(), orderSessionToken: o.orderSessionToken });
    const oldTok = s.email.sent.at(-1).token;
    const oldView = await s.optin.inspectVerificationToken(oldTok);
    await s.optin.requestVerification({ ...base, email: 'new@example.com', clientIp: nextIp(), orderSessionToken: o.orderSessionToken, name: '박둘', phone: '010-2222-3333' });
    const newTok = s.email.sent.at(-1).token;
    await assert.rejects(s.optin.inspectVerificationToken(oldTok), isErr(404, 'token_not_found'), '예전 링크는 새 링크 발송과 함께 무효');
    await assert.rejects(s.optin.confirmVerificationToken({ rawToken: oldTok, csrfToken: oldView.csrfToken }), isErr(409, 'token_already_used'));
    // 확정 직전에 같은 주문의 대기 행이 더 있어도(동시 요청) 확정과 함께 모두 지운다
    s.vault.db.prepare(`INSERT INTO email_verification_pending (id, token_hash, email_hmac, hmac_key_version, purpose, order_id, kek_version, wrapped_dek, encrypted_payload, status, created_at_ms, expires_at_ms)
      SELECT 'stray-1', (CASE WHEN substr(token_hash, 1, 1) = 'f' THEN '0' ELSE 'f' END) || substr(token_hash, 2), email_hmac, hmac_key_version, purpose, order_id, kek_version, wrapped_dek, encrypted_payload, 'pending', created_at_ms, expires_at_ms FROM email_verification_pending`).run();
    const done = await s.optin.confirmVerificationToken({ rawToken: newTok, csrfToken: (await s.optin.inspectVerificationToken(newTok)).csrfToken });
    assert.equal(done.removedOtherLinks, 1);
    assert.equal(s.count('email_verification_pending'), 0);
    const l = s.ledger('ord-bind-001');
    const contact = JSON.parse(s.vault.dec(s.vault.openEnvelope('order_contract_ledger', 'ord-bind-001', l), 'order_contract_ledger', 'ord-bind-001', 'pending_contact_enc', l.pending_contact_enc));
    assert.equal(contact.email, 'new@example.com');
    assert.equal(contact.name, '박둘');
    assert.equal(contact.phone, '010-2222-3333');
    assert.equal(l.email_hmac, s.crypto.computeBlindIndex('new@example.com').hash);
  } finally { s.close(); }
});

test('7-15 3상품 인원 · 서버 견적 대조 · 행사 시작 시각(GA9 · GA10 · CA11 · A4)', async () => {
  const s = setup({ ticketStore: null });
  try {
    const base = { eventId: 'evt-quote-01', eventStartAtMs: T0 + 10 * DAY, eventEndAtMs: T0 + 10 * DAY + 3 * HOUR };
    const make = (orderId, patch) => s.pay.createPendingOrder({ orderId, ...base, ...patch });
    // 상품별 인원 범위
    await assert.rejects(make('ord-q-00001', { product: 'team_talk', teamSize: 11, quoteInput: {} }), isErr(400, 'invalid_teamSize'));
    await assert.rejects(make('ord-q-00002', { product: 'team_talk', teamSize: 31, quoteInput: {} }), isErr(400, 'invalid_teamSize'));
    await assert.rejects(make('ord-q-00003', { product: 'orbit04', teamSize: 5, amountKrw: 175_000 }), isErr(400, 'invalid_teamSize'));
    await assert.rejects(make('ord-q-00004', { product: 'rest_trip', teamSize: 25, quoteInput: {} }), isErr(400, 'invalid_teamSize'));
    // 1호 · 3호: 견적 입력 필수, 서버 견적과 1원이라도 다르면 거부
    await assert.rejects(make('ord-q-00005', { product: 'team_talk', teamSize: 12, amountKrw: 1_100_000 }), isErr(400, 'quote_input_required'));
    const tt = calculateTeamTalkQuote({ headcount: 12 }).pricing.programTotalWithVat;
    await assert.rejects(make('ord-q-00006', { product: 'team_talk', teamSize: 12, quoteInput: {}, amountKrw: tt - 1 }), isErr(400, 'amount_quote_mismatch'));
    await assert.rejects(make('ord-q-00007', { product: 'team_talk', teamSize: 12, quoteInput: { headcount: 14 } }), isErr(400, 'quote_headcount_mismatch'));
    assert.equal((await make('ord-q-00008', { product: 'team_talk', teamSize: 12, quoteInput: {}, amountKrw: tt })).amountKrw, tt);
    const rt = calculateRestTripQuote({ mode: 'double' }).pricing.supplyWithVat;
    assert.equal((await make('ord-q-00009', { product: 'rest_trip', teamSize: 24, quoteInput: { mode: 'double' } })).amountKrw, rt, '금액을 안 보내도 서버가 정한다');
    // 2호: 티켓 가격 × 인원(35,000 · 30,000)만, 견적 입력이 있으면 그 가격으로
    await assert.rejects(make('ord-q-00010', { product: 'orbit04', teamSize: 4, amountKrw: 100_000 }), isErr(400, 'amount_quote_mismatch'));
    await assert.rejects(make('ord-q-00011', { product: 'orbit04', teamSize: 4 }), isErr(400, 'amount_quote_mismatch'));
    await assert.rejects(make('ord-q-00012', { product: 'orbit04', teamSize: 4, quoteInput: { ticketPrice: 35_000 }, amountKrw: 120_000 }), isErr(400, 'amount_quote_mismatch'));
    assert.equal((await make('ord-q-00013', { product: 'orbit04', teamSize: 4, quoteInput: { ticketPrice: 35_000 } })).amountKrw, 140_000);
    assert.equal((await make('ord-q-00014', { product: 'orbit04', teamSize: 2, amountKrw: 70_000 })).amountKrw, 70_000);
    // 행사 시작 시각 필수 · 종료보다 늦으면 거부
    await assert.rejects(make('ord-q-00015', { product: 'orbit04', teamSize: 2, amountKrw: 60_000, eventStartAtMs: undefined }), isErr(400, 'invalid_eventStartAtMs'));
    await assert.rejects(make('ord-q-00016', { product: 'orbit04', teamSize: 2, amountKrw: 60_000, eventStartAtMs: base.eventEndAtMs + 1 }), isErr(400, 'invalid_eventStartAtMs'));
    assert.equal(Number(s.ledger('ord-q-00014').event_start_at_ms), base.eventStartAtMs);
    assert.equal(s.count('order_contract_ledger'), 4);
  } finally { s.close(); }
});

test('7-16 이메일 미확인 차단 · 보상 큐 상태 분리(GA6 · GA7 · A9): 확인 전 결제는 확정하지 않고 compensation_queued, 실제 환불 뒤에만 종결', async () => {
  const s = setup();
  try {
    await newOrder(s, 'ord-uv-00001');
    const r = await pay(s, 'ord-uv-00001', 'pk-uv-00001', { webhookEventId: 'evt-uv-1' });
    assert.equal(r.status, 'compensating_refund');
    assert.equal(r.reason, 'unverified_contact');
    assert.equal(r.compensated, false, 'PG 취소 전에는 compensated가 아니다');
    assert.equal(r.compensationQueued, true);
    assert.equal(s.vault.db.prepare("SELECT state FROM webhook_events WHERE webhook_event_id = 'evt-uv-1'").get().state, 'compensation_queued');
    assert.equal(s.count('pii_reservations'), 0);
    assert.equal(s.count('ticket_sync_outbox'), 0);
    assert.equal((await s.pay.processRefundOutbox()).succeeded, 1);
    assert.equal(s.ledger('ord-uv-00001').status, 'failed_compensated');
    assert.equal(Number(s.ledger('ord-uv-00001').expires_at_ms), addYearsMs(T0, 5), '보상 종결도 계약 기록 5년');
  } finally { s.close(); }
});

test('7-17 같은 키 재수신(GA1 · GA2 · CA1 · A2): 0원 취소 · 환불 끝난 주문에 같은 결제 키 웹훅이 다시 와도 초과 결제 환불을 걸지 않는다', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-re-00001', { eventStartAtMs: T0 + 5 * HOUR, eventEndAtMs: T0 + 6 * HOUR });
    await pay(s, 'ord-re-00001', 'pk-re-00001');
    assert.equal((await cancelAsSubject(s, 'ord-re-00001')).refundAmountKrw, 0);
    const again = await pay(s, 'ord-re-00001', 'pk-re-00001', { webhookEventId: 'evt-re-new' });
    assert.equal(again.idempotentReplay, true);
    assert.equal(again.status, 'cancelled');
    await readyOrder(s, 'ord-re-00002');
    await pay(s, 'ord-re-00002', 'pk-re-00002');
    await cancelAsSubject(s, 'ord-re-00002');
    assert.equal(s.ledger('ord-re-00002').status, 'cancelled');
    s.pg.payments.get('pk-re-00002').status = 'DONE'; // PG가 옛 상태로 재전송
    assert.equal((await pay(s, 'ord-re-00002', 'pk-re-00002', { webhookEventId: 'evt-re-2b' })).idempotentReplay, true);
    assert.equal(s.count('refund_outbox', 'is_duplicate_excess = 1'), 0);
    assert.equal(s.count('security_alerts', "alert_type = 'duplicate_payment_excess'"), 0);
  } finally { s.close(); }
});

test('7-18 PG 외부 취소 감지(GA2): 확정 주문의 같은 키가 CANCELED로 오면 원장 취소 · 연락처 30일 · 원장 5년 · void_ticket 발행', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-ext-0001');
    await pay(s, 'ord-ext-0001', 'pk-ext-0001');
    await s.pay.processTicketSyncOutbox();
    s.clock.t += DAY;
    s.pg.cancelExternally('pk-ext-0001');
    const r = await s.pay.processPaymentConfirmation({ webhookEventId: 'evt-ext-cancel', orderId: 'ord-ext-0001', paymentKey: 'pk-ext-0001' });
    assert.equal(r.externalCancelDetected, true);
    assert.equal(r.status, 'cancelled');
    const l = s.ledger('ord-ext-0001');
    assert.equal(l.cancel_reason, 'pg_external_cancel');
    assert.equal(Number(l.expires_at_ms), addYearsMs(s.clock.t, 5));
    assert.equal(Number(s.vault.db.prepare("SELECT expires_at_ms FROM pii_reservations WHERE order_id = 'ord-ext-0001'").get().expires_at_ms), s.clock.t + 30 * DAY);
    // 전액 외부 취소는 같은 요청 안에서 티켓 무효화까지 바로 시도한다(GA6)
    assert.equal(r.ticketResult.voided, 1);
    assert.equal(s.vault.db.prepare("SELECT state FROM ticket_sync_outbox WHERE order_id = 'ord-ext-0001' AND op = 'void_ticket'").get().state, 'done');
    assert.equal(s.count('refund_outbox'), 0, '이미 PG에서 취소됐으니 우리가 다시 환불하지 않는다');
    assert.equal((await s.pay.processTicketSyncOutbox()).voided, 0);
    assert.equal((await s.tickets.summarizeEvent('orbit-0301')).refundedCount, 1);
  } finally { s.close(); }
});

test('7-19 발권 · 취소 직렬화(GA3 · CA5 · CA12 · A3): 동시에 돌아도 티켓이 남지 않고, 발권 중 취소되면 끝난 void_ticket을 되살린다', async () => {
  const inner = openTicketStore(null, { now: () => T0 });
  const hook = { during: null };
  const store = {
    db: inner.db,
    async issueTicket(x) { await sleep(20); if (hook.during) hook.during(); return inner.issueTicket(x); },
    markRefunded: (x) => inner.markRefunded(x), checkInTicket: (x) => inner.checkInTicket(x), summarizeEvent: (x) => inner.summarizeEvent(x), close: () => inner.close(),
  };
  const s = setup({ ticketStore: store });
  try {
    await readyOrder(s, 'ord-race-001');
    await pay(s, 'ord-race-001', 'pk-race-001');
    const [w, c] = await Promise.all([s.pay.processTicketSyncOutbox(), cancelAsSubject(s, 'ord-race-001')]);
    assert.equal(w.issued, 1);
    assert.equal(c.status, 'cancelled');
    let sum = await inner.summarizeEvent('orbit-0301');
    assert.equal(sum.refundedCount, 1, '발권된 티켓은 바로 무효');
    assert.equal(s.vault.db.prepare("SELECT state FROM ticket_sync_outbox WHERE order_id = 'ord-race-001' AND op = 'void_ticket'").get().state, 'done');

    // 잠금 밖(다른 프로세스)에서 발권 도중 취소되고 void_ticket이 이미 「발권 없음」으로 끝난 경우
    await readyOrder(s, 'ord-race-002');
    await pay(s, 'ord-race-002', 'pk-race-002');
    hook.during = () => {
      s.vault.db.prepare("UPDATE order_contract_ledger SET status = 'cancelled' WHERE order_id = 'ord-race-002'").run();
      s.vault.db.prepare(`INSERT INTO ticket_sync_outbox (order_id, op, idempotency_key, payload_json, state, attempts, last_error, created_at_ms, updated_at_ms)
        VALUES ('ord-race-002', 'void_ticket', 'pg-order-void:ord-race-002', '{}', 'done', 1, 'no_ticket_issued', 0, 0)`).run();
    };
    const w2 = await s.pay.processTicketSyncOutbox();
    hook.during = null;
    assert.equal(w2.issued, 1);
    assert.equal(w2.voided, 1, '되살린 void_ticket을 같은 회차에 처리');
    sum = await inner.summarizeEvent('orbit-0301');
    assert.equal(sum.refundedCount, 2);
  } finally { s.close(); }
});

test('7-20 발권 결과 확인(GA3 · GA11): 코드 없이 번호만 오면 ticket_id만 저장하고 done으로 닫지 않으며, 둘 다 없어도 재시도', async () => {
  let mode = 'id';
  const store = {
    db: { isOpen: true },
    async issueTicket() { return mode === 'id' ? { issued: false, code: null, ticketId: 77 } : { issued: false, code: null }; },
    async markRefunded() {}, async checkInTicket() {}, async summarizeEvent() { return {}; },
  };
  const s = setup({ ticketStore: store });
  try {
    await readyOrder(s, 'ord-tid-0001');
    await pay(s, 'ord-tid-0001', 'pk-tid-0001');
    const w1 = await s.pay.processTicketSyncOutbox();
    assert.equal(w1.issued, 0, '유효 코드 없는 발권은 완료가 아니다');
    assert.equal(w1.retried, 1);
    assert.equal(Number(s.ledger('ord-tid-0001').ticket_id), 77);
    assert.equal(s.ledger('ord-tid-0001').ticket_code_enc, null);
    const r1 = s.vault.db.prepare("SELECT state, last_error FROM ticket_sync_outbox WHERE order_id = 'ord-tid-0001'").get();
    assert.equal(r1.state, 'pending');
    assert.match(r1.last_error, /ticket_code_missing/);
    // 계속 코드가 없으면 한도에서 실패 + 경보 + 보상 환불
    for (let i = 0; i < 4; i += 1) await s.pay.processTicketSyncOutbox({ orderId: 'ord-tid-0001' });
    assert.equal(s.vault.db.prepare("SELECT state FROM ticket_sync_outbox WHERE order_id = 'ord-tid-0001' AND op = 'issue_ticket'").get().state, 'failed');
    assert.equal(s.count('security_alerts', "alert_type = 'ticket_issue_failed' AND order_id = 'ord-tid-0001'"), 1);
    assert.equal(s.ledger('ord-tid-0001').status, 'compensating_refund');
    mode = 'none';
    await readyOrder(s, 'ord-tid-0002');
    await pay(s, 'ord-tid-0002', 'pk-tid-0002');
    const w = await s.pay.processTicketSyncOutbox();
    assert.equal(w.retried, 1);
    const row = s.vault.db.prepare("SELECT state, last_error FROM ticket_sync_outbox WHERE order_id = 'ord-tid-0002'").get();
    assert.equal(row.state, 'pending');
    assert.match(row.last_error, /ticket_result_empty/);
  } finally { s.close(); }
});

test('7-21 환불 워커(GA4 · GA5 · A8): 동시 실행에도 PG 취소 1회, 응답 금액 · 결제 키가 맞지 않으면 성공으로 닫지 않고 경보, 같은 키 다른 금액은 409', async () => {
  const s = setup();
  try {
    for (const id of ['ord-rw-00001', 'ord-rw-0001b']) {
      await readyOrder(s, id);
      await pay(s, id, `pk-${id}`);
      s.vault.txSync(() => s.vault.compensateOrderSync({ orderId: id, paymentKey: `pk-${id}`, amountKrw: 120_000, reasonCode: 'ops_manual' }));
    }
    // 다른 프로세스의 워커(같은 금고 파일을 보는 두 번째 오케스트레이터)가 중간에 끼어든다
    const other = createPaymentOrchestrator({ vault: s.vault, crypto: s.crypto, pgAdapter: s.pg, now: s.now });
    s.pg.switches.delayMs = 20;
    const [a, b] = await Promise.all([s.pay.processRefundOutbox(), sleep(5).then(() => other.processRefundOutbox())]);
    assert.equal(s.pg.cancelCalls.length, 2, '원자적 점유로 줄마다 한 번만 부른다');
    assert.deepEqual(s.pg.cancelCalls.map((c) => c.paymentKey).sort(), ['pk-ord-rw-00001', 'pk-ord-rw-0001b']);
    assert.equal(a.succeeded + b.succeeded, 2);
    assert.equal(a.skippedClaimed, 1, '먼저 고른 줄을 다른 워커가 잡았으면 건너뛴다');
    for (const id of ['ord-rw-00001', 'ord-rw-0001b']) assert.equal(s.ledger(id).status, 'failed_compensated');
    // 살아 있는 다른 워커가 잡은 줄(processing)은 건드리지 않고, 10분 넘게 멈춘 줄만 다시 잡는다
    await readyOrder(s, 'ord-rw-0001c');
    await pay(s, 'ord-rw-0001c', 'pk-ord-rw-0001c');
    s.vault.txSync(() => s.vault.compensateOrderSync({ orderId: 'ord-rw-0001c', paymentKey: 'pk-ord-rw-0001c', amountKrw: 120_000, reasonCode: 'ops_manual' }));
    s.vault.db.prepare("UPDATE refund_outbox SET state = 'processing', updated_at_ms = ? WHERE order_id = 'ord-rw-0001c'").run(s.clock.t);
    assert.equal((await s.pay.processRefundOutbox()).processed, 0);
    assert.equal(s.pg.cancelCalls.length, 2);
    s.clock.t += 11 * MIN;
    assert.equal((await s.pay.processRefundOutbox()).succeeded, 1);
  } finally { s.close(); }

  // 취소 내역을 지운 채 금액도 모자란 응답
  class ShortCancelPg extends MockPaymentAdapter {
    async cancelPayment(args) {
      const r = await super.cancelPayment({ ...args, cancelAmountKrw: args.cancelAmountKrw - 1000 });
      return { ...r, cancels: [] };
    }
  }
  // 취소 내역(같은 멱등성 키)은 그대로 있는데 금액만 모자란 응답만 따로 본다(GD2 · CD2)
  class ShortAmountKeepCancelsPg extends MockPaymentAdapter {
    async cancelPayment(args) { return super.cancelPayment({ ...args, cancelAmountKrw: args.cancelAmountKrw - 1000 }); }
  }
  class WrongKeyPg extends MockPaymentAdapter {
    async cancelPayment(args) { return { ...(await super.cancelPayment(args)), paymentKey: 'pk-someone-else' }; }
  }
  // 이번 취소는 하지 않고, 다른 키로 이미 같은 금액이 취소돼 있던 결제를 그대로 돌려주는 응답(누적 차액만으로 성공 오인 금지, GA8)
  class OtherCancelSameAmountPg extends MockPaymentAdapter {
    async cancelPayment(args) {
      this.cancelCalls.push(args);
      const p = this.payments.get(args.paymentKey);
      if (!p.cancels.some((c) => c.idempotencyKey === 'ops-manual-1')) {
        p.cancels.push({ idempotencyKey: 'ops-manual-1', cancelAmountKrw: args.cancelAmountKrw });
        p.balanceAmountKrw -= args.cancelAmountKrw;
        p.status = p.balanceAmountKrw === 0 ? 'CANCELED' : 'PARTIAL_CANCELED';
      }
      return structuredClone(p);
    }
  }
  for (const Pg of [ShortCancelPg, ShortAmountKeepCancelsPg, WrongKeyPg, OtherCancelSameAmountPg]) {
    const t = setup({ pg: new Pg() });
    try {
      await readyOrder(t, 'ord-rw-00002');
      await pay(t, 'ord-rw-00002', 'pk-rw-00002');
      const r = await cancelAsSubject(t, 'ord-rw-00002');
      if (Pg === ShortAmountKeepCancelsPg) {
        const entry = (await t.pg.getPayment('pk-rw-00002')).cancels.find((c) => c.idempotencyKey === 'refund:cancel:ord-rw-00002');
        assert.equal(entry.cancelAmountKrw, 119_000, '같은 키의 취소 내역은 남아 있지만 금액이 모자라다');
      }
      assert.equal(r.refundResult.succeeded, 0, Pg.name);
      assert.equal(r.refundResult.failedAlert, 1);
      assert.equal(t.vault.db.prepare("SELECT state FROM refund_outbox WHERE order_id = 'ord-rw-00002'").get().state, 'failed_alert');
      assert.equal(t.ledger('ord-rw-00002').status, 'compensating_refund');
      assert.equal(t.count('security_alerts', "alert_type = 'refund_verification_failed'"), 1);
      assert.equal(t.count('payment_ledger', "event_type = 'refund_succeeded'"), 0);
    } finally { t.close(); }
  }
  const m = new MockPaymentAdapter();
  m.registerPayment({ paymentKey: 'pk-idem-0001', orderId: 'ord-idem-001', amountKrw: 10_000 });
  await m.cancelPayment({ paymentKey: 'pk-idem-0001', cancelAmountKrw: 3_000, idempotencyKey: 'k1' });
  await assert.rejects(m.cancelPayment({ paymentKey: 'pk-idem-0001', cancelAmountKrw: 4_000, idempotencyKey: 'k1' }), (e) => e.status === 409 && e.code === 'idempotency_conflict');
  assert.equal((await m.cancelPayment({ paymentKey: 'pk-idem-0001', cancelAmountKrw: 3_000, idempotencyKey: 'k1' })).balanceAmountKrw, 7_000, '같은 금액 재요청은 멱등');
  // 이미 취소된 결제를 승인 상태로 되돌리지 않는다(GA9)
  await assert.rejects(m.confirmPayment({ paymentKey: 'pk-idem-0001', orderId: 'ord-idem-001', amountKrw: 10_000 }), (e) => e.status === 409 && e.code === 'already_canceled');
  assert.equal((await m.getPayment('pk-idem-0001')).status, 'PARTIAL_CANCELED');
});

test('7-22 취소 권한 · 사유(GA11 · GA12 · CA6 · CA8 · CA9 · CB12 · A5): 참가자 임의 전액환불 · 자유 사유 · 남의 주문 취소 차단, 환불 완료 때 연락처 30일 · 원장 5년', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-auth-001', { email: 'owner@example.com', eventStartAtMs: T0 + 10 * HOUR, eventEndAtMs: T0 + 12 * HOUR });
    await pay(s, 'ord-auth-001', 'pk-auth-001');
    // 주최 측 사유 5종 전부 참가자는 쓸 수 없다(D4)
    const hostReasons = ['host_safety_stop', 'host_labor_cap_stop', 'host_equipment_fault', 'host_min_unmet', 'host_venue_cancel'];
    assert.deepEqual([...HOST_REASONS].sort(), [...hostReasons].sort());
    for (const reason of hostReasons) {
      await assert.rejects(cancelAsSubject(s, 'ord-auth-001', { reason }), isErr(403, 'operator_role_required'), reason);
    }
    await assert.rejects(cancelAsSubject(s, 'ord-auth-001', { reason: '그냥 환불해 주세요' }), isErr(400, 'invalid_reason'));
    await assert.rejects(s.pay.requestOrderCancellation({ orderId: 'ord-auth-001', reason: 'free text' }), isErr(400, 'invalid_reason'), '미결제 · 결제 모두 사유 코드만');
    await assert.rejects(s.pay.requestOrderCancellation({ orderId: 'ord-auth-001' }), isErr(403, 'order_ownership_required'));
    await assert.rejects(s.pay.requestOrderCancellation({ orderId: 'ord-auth-001', orderSessionToken: randomBytes(32).toString('base64url') }), isErr(403, 'order_ownership_required'));
    await assert.rejects(s.pay.requestOrderCancellation({ orderId: 'ord-auth-001', email: 'thief@example.com' }), isErr(403, 'order_ownership_required'));
    // 주인의 이메일을 알아도 주문 세션 토큰 없이는 취소할 수 없다(GA1 · CA6 · GD1)
    await assert.rejects(s.pay.requestOrderCancellation({ orderId: 'ord-auth-001', email: 'owner@example.com' }), isErr(403, 'order_ownership_required'));
    await assert.rejects(s.pay.requestOrderCancellation({ orderId: 'ord-auth-001', email: ' Owner@Example.com ' }), isErr(403, 'order_ownership_required'));
    await assert.rejects(s.pay.requestOrderCancellation({ orderId: 'ord-auth-001', actorRole: 'checkin_staff', actorId: 'staff-1' }), isErr(403, 'forbidden_role'));
    await assert.rejects(s.pay.requestOrderCancellation({ orderId: 'ord-auth-001', actorRole: 'ops_admin', reason: 'host_safety_stop' }), isErr(400, 'audit_actor_required'));
    assert.equal(s.ledger('ord-auth-001').status, 'paid_confirmed');
    // 주문 세션 토큰으로만 본인 확인(10시간 전 → 0원)
    const beforeOwn = { res: Number(s.vault.db.prepare("SELECT expires_at_ms FROM pii_reservations WHERE order_id = 'ord-auth-001'").get().expires_at_ms), led: Number(s.ledger('ord-auth-001').expires_at_ms) };
    const own = await cancelAsSubject(s, 'ord-auth-001', { hoursBeforeStart: 500 });
    assert.equal(own.refundAmountKrw, 0);
    // 0원 즉시 취소도 그 자리에서 연락처 30일 단축 · 원장 5년 갱신(D5)
    const ownRes = Number(s.vault.db.prepare("SELECT expires_at_ms FROM pii_reservations WHERE order_id = 'ord-auth-001'").get().expires_at_ms);
    assert.equal(ownRes, s.clock.t + 30 * DAY);
    assert.ok(ownRes < beforeOwn.res, '예매 연락처 보관 기한이 줄어든다');
    assert.equal(Number(s.ledger('ord-auth-001').expires_at_ms), addYearsMs(s.clock.t, 5));
    assert.equal(s.ledger('ord-auth-001').status, 'cancelled');

    // 운영자의 주최 측 사유는 100%, 환불 완료 시각 기준으로 보존 기간을 다시 맞춘다
    await readyOrder(s, 'ord-auth-002', { eventStartAtMs: T0 + 10 * HOUR, eventEndAtMs: T0 + 12 * HOUR });
    await pay(s, 'ord-auth-002', 'pk-auth-002');
    s.clock.t += HOUR;
    const host = await s.pay.requestOrderCancellation({ orderId: 'ord-auth-002', reason: 'host_safety_stop', actorRole: 'ops_admin', ...s.op({ actorId: 'op-9', clientIp: '10.9.9.9' }) });
    assert.equal(host.refundAmountKrw, 120_000);
    assert.equal(host.status, 'cancelled');
    assert.equal(Number(s.ledger('ord-auth-002').expires_at_ms), addYearsMs(s.clock.t, 5));
    assert.equal(Number(s.vault.db.prepare("SELECT expires_at_ms FROM pii_reservations WHERE order_id = 'ord-auth-002'").get().expires_at_ms), s.clock.t + 30 * DAY);
    assert.equal(s.count('pii_access_audit', "purpose = 'order_cancel' AND actor_id = 'op-9'"), 1);

    // 미결제 취소도 본인 확인 후, 연락처와 남은 확인 링크를 바로 지운다
    const o3 = await newOrder(s, 'ord-auth-003');
    await s.optin.requestVerification({ email: 'p@example.com', purpose: 'reservation', ageOver19OrGuardian: true, minorCancelNoticeAccepted: true, consentVersion: 'c1', consentAccepted: true, clientIp: nextIp(), orderId: 'ord-auth-003', orderSessionToken: o3.orderSessionToken });
    await assert.rejects(s.pay.requestOrderCancellation({ orderId: 'ord-auth-003' }), isErr(403, 'order_ownership_required'));
    const unpaid = await cancelAsSubject(s, 'ord-auth-003');
    assert.equal(unpaid.paid, false);
    assert.equal(s.count('email_verification_pending', "order_id = 'ord-auth-003'"), 0);
    await assert.rejects(cancelAsSubject(s, 'ord-auth-003'), isErr(409, 'order_not_cancellable'));
  } finally { s.close(); }
});

test('7-23 웹훅 보강(GA13 · GA14 · A1): 비밀값이 있으면 서명 누락 401, 본문 · 인자 불일치 400, 같은 이벤트 번호의 다른 주문 · 키는 409 + 경보', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-wh-00001');
    s.pg.registerPayment({ paymentKey: 'pk-wh-00001', orderId: 'ord-wh-00001', amountKrw: 120_000 });
    const ts = Math.floor(T0 / 1000);
    for (const sig of [undefined, null, '', '   ']) {
      await assert.rejects(s.pay.processPaymentConfirmation({ orderId: 'ord-wh-00001', paymentKey: 'pk-wh-00001', rawBody: '{}', webhookTimestampSec: ts, webhookSecret: WEBHOOK_SECRET, webhookSignature: sig }), isErr(401, 'webhook_signature_missing'));
    }
    for (const body of [{ orderId: 'ord-wh-other' }, { paymentKey: 'pk-other-01' }, { data: { orderId: 'ord-wh-other' } }, { webhookEventId: 'evt-other' }]) {
      const rawBody = JSON.stringify(body);
      await assert.rejects(s.pay.processPaymentConfirmation({ webhookEventId: 'evt-wh-1', orderId: 'ord-wh-00001', paymentKey: 'pk-wh-00001', rawBody, webhookTimestampSec: ts,
        webhookSecret: WEBHOOK_SECRET, webhookSignature: signWebhookPayload(rawBody, ts, WEBHOOK_SECRET) }), isErr(400, 'webhook_payload_mismatch'), rawBody);
    }
    assert.equal(s.pg.getCalls, 0, '검증 실패는 PG 조회 전에 끝난다');
    assert.equal((await pay(s, 'ord-wh-00001', 'pk-wh-00001', { webhookEventId: 'evt-shared' })).status, 'paid_confirmed');
    assert.equal((await pay(s, 'ord-wh-00001', 'pk-wh-00001', { webhookEventId: 'evt-shared' })).idempotentReplay, true);
    await readyOrder(s, 'ord-wh-00002');
    await assert.rejects(pay(s, 'ord-wh-00002', 'pk-wh-00002', { webhookEventId: 'evt-shared' }), isErr(409, 'webhook_event_conflict'));
    assert.equal(s.count('security_alerts', "alert_type = 'webhook_event_conflict'"), 1);
    assert.equal(s.ledger('ord-wh-00002').status, 'pending_payment');
  } finally { s.close(); }
});

test('7-24 통화 · 숫자 안전(GA15): 외화 결제는 실제 통화로 원장에 남기고, NaN · 잔액 초과 응답은 경보 후 아무것도 바꾸지 않는다', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-fx-00001');
    assert.equal((await pay(s, 'ord-fx-00001', 'pk-fx-00001', { currency: 'USD' })).reason, 'currency_mismatch');
    assert.deepEqual(s.vault.db.prepare("SELECT DISTINCT currency FROM payment_ledger WHERE order_id = 'ord-fx-00001'").all().map((r) => r.currency), ['USD']);
    await s.pay.processRefundOutbox();
    assert.equal(s.vault.db.prepare("SELECT currency FROM payment_ledger WHERE order_id = 'ord-fx-00001' AND event_type = 'refund_succeeded'").get().currency, 'USD');
    for (const [id, patch] of [['ord-nan-0001', { amountKrw: NaN }], ['ord-nan-0002', { balanceAmountKrw: 999_999 }], ['ord-nan-0003', { currency: 'krw' }]]) {
      await readyOrder(s, id);
      const p = s.pg.registerPayment({ paymentKey: `pk-${id}`, orderId: id, amountKrw: 120_000 });
      Object.assign(s.pg.payments.get(p.paymentKey), patch);
      await assert.rejects(s.pay.processPaymentConfirmation({ orderId: id, paymentKey: p.paymentKey }), isErr(502, 'pg_payload_invalid'), id);
      assert.equal(s.ledger(id).status, 'pending_payment');
    }
    assert.equal(s.count('security_alerts', "alert_type = 'pg_payload_invalid'"), 3);
    assert.equal(s.count('payment_ledger', "order_id LIKE 'ord-nan-%'"), 0);
  } finally { s.close(); }
});

test('7-25 진입점 우회 차단(GA20 · GA21): 실제 어댑터는 기동 검증 증표 없이는 서비스에 연결되지 않고, 모의 어댑터는 live에서 거부', () => {
  const s = setup();
  try {
    const realPg = { async getPayment() { return null; }, async confirmPayment() { return null; }, async cancelPayment() { return null; } };
    const realMail = { async sendVerificationEmail() { return { accepted: true }; } };
    // live 결제는 준비된 티켓 저장소가 있어야 열리므로(D1) 증표 검증만 보려고 저장소를 함께 넘긴다
    const base = { vault: s.vault, crypto: s.crypto, now: s.now, ticketStore: s.tickets };
    // 증표 거부 사례도 mode: 'live'를 밝혀, 다른 이유가 아니라 증표 검증만으로 막히는지 본다(GD5 · CD1)
    assert.throws(() => createPaymentOrchestrator({ ...base, pgAdapter: realPg, mode: 'live' }), isErr(403, 'launch_gate_proof_required'));
    assert.throws(() => createDoubleOptInService({ ...base, emailAdapter: realMail, mode: 'live' }), isErr(403, 'launch_gate_proof_required'));
    // 증표를 흉내 낸 객체는 통하지 않는다
    const fake = Object.freeze({ paymentMode: 'live', emailMode: 'live' });
    assert.throws(() => createPaymentOrchestrator({ ...base, pgAdapter: realPg, launchGateProof: fake, mode: 'live' }), isErr(403, 'launch_gate_proof_required'));
    // 결제만 검증한 증표로 이메일 실제 어댑터를 열 수 없다
    const payOnly = assertLiveLaunchReady({ ...liveConfig(), emailMode: 'prelaunch_stub' }).launchGateProof;
    assert.ok(createPaymentOrchestrator({ ...base, pgAdapter: realPg, launchGateProof: payOnly, mode: 'live' }));
    assert.throws(() => createDoubleOptInService({ ...base, emailAdapter: realMail, launchGateProof: payOnly, mode: 'live' }), isErr(403, 'launch_gate_proof_required'));
    // 증표가 있어도 기능이 빠진 어댑터(빈 객체 · 승인 함수 없음)는 열지 않는다(GA14)
    assert.throws(() => createPaymentOrchestrator({ ...base, pgAdapter: {}, launchGateProof: payOnly, mode: 'live' }), isErr(500, 'live_adapter_incomplete'));
    assert.throws(() => createPaymentOrchestrator({ ...base, pgAdapter: { async getPayment() {}, async cancelPayment() {} }, launchGateProof: payOnly, mode: 'live' }), isErr(500, 'live_adapter_incomplete'));
    const both = assertLiveLaunchReady(liveConfig()).launchGateProof;
    assert.ok(createDoubleOptInService({ ...base, emailAdapter: realMail, launchGateProof: both, mode: 'live' }));
    assert.throws(() => createDoubleOptInService({ ...base, emailAdapter: {}, launchGateProof: both, mode: 'live' }), isErr(500, 'live_adapter_incomplete'));
    // 모의 · 스텁 어댑터의 live 사용 차단
    assert.throws(() => createPaymentOrchestrator({ ...base, pgAdapter: new MockPaymentAdapter(), mode: 'live', launchGateProof: both }), isErr(500, 'mock_adapter_forbidden_in_live'));
    assert.throws(() => createDoubleOptInService({ ...base, emailAdapter: new MockEmailAdapter(), mode: 'live', launchGateProof: both }), isErr(500, 'mock_adapter_forbidden_in_live'));
    assert.equal(new MockPaymentAdapter().isMock, true);
    assert.equal(new MockEmailAdapter().isMock, true);
    assert.equal(new PrelaunchStubPaymentAdapter().isPrelaunchStub, true);
    assert.equal(new PrelaunchStubEmailAdapter().isPrelaunchStub, true);
  } finally { s.close(); }
});

// ───────────── 8. r2 교차 검수 지적 회귀(아스트라 · Fable) ─────────────

const realMailAdapter = () => ({ async sendVerificationEmail() { return { accepted: true }; } });
const countingPg = () => ({
  calls: 0,
  async getPayment() { this.calls += 1; return null; },
  async confirmPayment() { this.calls += 1; return null; },
  async cancelPayment() { this.calls += 1; return null; },
});
const ticketCode = (s, orderId) => {
  const l = s.ledger(orderId);
  return s.vault.dec(s.vault.openEnvelope('order_contract_ledger', orderId, l), 'order_contract_ledger', orderId, 'ticket_code_enc', l.ticket_code_enc);
};

test('8-1 운영자 서명 세션(GA1 · GA2 · CA6 · GD1 · GB6 · CB3 · CC3): 서명 · 만료(30분) · 역할 · 주체 · 접속 위치를 모두 확인하고, 역할 문자열만으로는 열리지 않는다', async () => {
  const clock = { t: T0 };
  const auth = createOperatorSessionAuthority({ secret: randomBytes(32), now: () => clock.t });
  const tok = auth.issueOperatorSession({ actorId: 'op-1', role: 'ops_admin', clientIp: '10.0.0.1' });
  assert.match(tok, /^os1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.equal(auth.verifyOperatorSession(tok, { actorId: 'op-1', clientIp: '10.0.0.1' }).actorId, 'op-1');
  const [prefix, body, sig] = tok.split('.');
  const flip = (x) => (x.at(-1) === 'A' ? `${x.slice(0, -1)}B` : `${x.slice(0, -1)}A`);
  assert.throws(() => auth.verifyOperatorSession(`${prefix}.${body}.${flip(sig)}`), isErr(401, 'operator_session_invalid'));
  // 바이트는 같고 표기만 다른 서명(끝 글자 여분 비트 변경)도 거부한다
  const alt = Buffer.from(sig, 'base64url').toString('base64url').slice(0, -1);
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_') {
    const v = `${alt}${ch}`;
    if (v !== sig && Buffer.from(v, 'base64url').equals(Buffer.from(sig, 'base64url'))) {
      assert.throws(() => auth.verifyOperatorSession(`${prefix}.${body}.${v}`), isErr(401, 'operator_session_invalid'), v);
    }
  }
  // 다른 역할 증표의 본문을 관리자 서명에 끼워 넣어도 통하지 않는다
  const staff = auth.issueOperatorSession({ actorId: 'op-1', role: 'checkin_staff', clientIp: '10.0.0.1' });
  assert.throws(() => auth.verifyOperatorSession(`${prefix}.${staff.split('.')[1]}.${sig}`), isErr(401, 'operator_session_invalid'));
  assert.throws(() => auth.verifyOperatorSession(staff), isErr(403, 'forbidden_role'));
  assert.throws(() => auth.verifyOperatorSession(tok, { actorId: 'op-2' }), isErr(403, 'operator_session_mismatch'));
  assert.throws(() => auth.verifyOperatorSession(tok, { clientIp: '10.0.0.9' }), isErr(403, 'operator_session_mismatch'));
  for (const bad of [undefined, null, '']) assert.throws(() => auth.verifyOperatorSession(bad), isErr(401, 'operator_session_required'));
  for (const bad of [123, 'ops_admin', 'os1.x', `${prefix}.${body}`]) assert.throws(() => auth.verifyOperatorSession(bad), isErr(401, 'operator_session_invalid'));
  assert.throws(() => createOperatorSessionAuthority({ secret: randomBytes(32), now: () => clock.t }).verifyOperatorSession(tok), isErr(401, 'operator_session_invalid'), '다른 키의 증표');
  clock.t += 30 * MIN - 1;
  assert.ok(auth.verifyOperatorSession(tok));
  clock.t += 1;
  assert.throws(() => auth.verifyOperatorSession(tok), isErr(401, 'operator_session_expired'));
  assert.throws(() => auth.issueOperatorSession({ actorId: 'op-1', role: 'subject', clientIp: '10.0.0.1' }), isErr(403, 'forbidden_role'));
  assert.throws(() => auth.issueOperatorSession({ actorId: 'unknown', role: 'ops_admin', clientIp: '10.0.0.1' }), isErr(400, 'audit_actor_required'));
  assert.throws(() => auth.issueOperatorSession({ actorId: 'op-1', role: 'ops_admin', clientIp: 'unknown' }), isErr(400, 'audit_client_ip_required'));

  const s = setup();
  try {
    await readyOrder(s, 'ord-ops-0001', { email: 'ops-target@example.com' });
    await pay(s, 'ord-ops-0001', 'pk-ops-0001');
    // 역할 문자열(actorRole: 'ops_admin')만으로는 복호화 · 보존 잠금 · 분쟁 종결 · 발송 표시 · 운영자 환불 모두 거부
    assert.throws(() => s.vault.readReservationContact('ord-ops-0001', ADMIN), isErr(401, 'operator_session_required'));
    assert.throws(() => s.vault.setLegalHold('pii_reservations', 'ord-ops-0001', true, OP), isErr(401, 'operator_session_required'));
    const d = s.vault.createDisputeRecord({ orderId: 'ord-ops-0001', summary: '문의', receivedAtMs: T0 });
    assert.throws(() => s.vault.resolveDisputeRecord({ disputeId: d.disputeId, ...OP }), isErr(401, 'operator_session_required'));
    assert.throws(() => s.vault.markWaitlistNotified('none', OP), isErr(401, 'operator_session_required'));
    await assert.rejects(s.pay.requestOrderCancellation({ orderId: 'ord-ops-0001', reason: 'host_safety_stop', actorRole: 'ops_admin', actorId: 'op-1', clientIp: '10.0.0.1' }),
      isErr(401, 'operator_session_required'));
    // 입장 담당 증표 · 다른 위치에서 쓴 증표 · 만료 증표 · 다른 금고 키의 증표도 거부
    const staffTok = s.vault.issueOperatorSession({ actorId: 'op-1', role: 'checkin_staff', clientIp: '10.0.0.1' });
    assert.throws(() => s.vault.readReservationContact('ord-ops-0001', { ...ADMIN, operatorSessionToken: staffTok }), isErr(403, 'forbidden_role'));
    await assert.rejects(s.pay.requestOrderCancellation({ orderId: 'ord-ops-0001', reason: 'host_safety_stop', actorRole: 'ops_admin', ...s.op(), clientIp: '10.0.0.99' }),
      isErr(403, 'operator_session_mismatch'));
    const other = setup({ ticketStore: null });
    try {
      assert.throws(() => s.vault.readReservationContact('ord-ops-0001', other.admin()), isErr(401, 'operator_session_invalid'));
    } finally { other.close(); }
    const old = s.admin();
    s.clock.t += 31 * MIN;
    assert.throws(() => s.vault.readReservationContact('ord-ops-0001', old), isErr(401, 'operator_session_expired'));
    assert.equal(s.vault.readReservationContact('ord-ops-0001', s.admin()).email, 'ops-target@example.com');
    // 보존 잠금: hold는 boolean만, 목적 · 접속 위치 필수(GB6)
    for (const bad of [1, 0, 'true', null, undefined]) assert.throws(() => s.vault.setLegalHold('pii_reservations', 'ord-ops-0001', bad, s.op()), isErr(400, 'invalid_hold'), String(bad));
    assert.throws(() => s.vault.setLegalHold('pii_reservations', 'ord-ops-0001', true, { ...s.op(), purpose: undefined }), isErr(400, 'audit_purpose_required'));
    assert.throws(() => s.vault.setLegalHold('pii_reservations', 'ord-ops-0001', true, { ...s.op(), clientIp: undefined }), isErr(400, 'audit_client_ip_required'));
    assert.equal(s.ledger('ord-ops-0001').status, 'paid_confirmed');
    assert.equal(s.count('pii_access_audit', "purpose LIKE 'legal_hold_%'"), 0, '거부된 요청은 아무것도 바꾸지 않는다');
  } finally { s.close(); }
});

test('8-2 기동 관문 · 어댑터(GA3 · CA3 · CA9 · GA14 · GA16): live와 mock 혼용 차단, 기능이 빠진 어댑터 차단, 관문 전 PG 호출 0건, 누적 정보주체에 맞는 감사 보존', () => {
  const keys = makeKeys();
  assert.throws(() => createSecurityLock({ keys, paymentMode: 'live', emailMode: 'mock', livePaymentAdapter: countingPg() }), isErr(500, 'mock_adapter_forbidden_in_live'));
  assert.throws(() => createSecurityLock({ keys, paymentMode: 'mock', emailMode: 'live', liveEmailAdapter: realMailAdapter() }), isErr(500, 'mock_adapter_forbidden_in_live'));
  assert.throws(() => createSecurityLock({ keys, paymentMode: 'live', livePaymentAdapter: {} }), isErr(500, 'live_adapter_incomplete'));
  assert.throws(() => createSecurityLock({ keys, paymentMode: 'live', livePaymentAdapter: { async getPayment() {}, async cancelPayment() {} } }), isErr(500, 'live_adapter_incomplete'));
  assert.throws(() => createSecurityLock({ keys, emailMode: 'live', liveEmailAdapter: {} }), isErr(500, 'live_adapter_incomplete'));
  // 관문 실패: 실제 PG는 한 번도 부르지 않는다
  const pgA = countingPg();
  assert.throws(() => createSecurityLock({ keys, paymentMode: 'live', livePaymentAdapter: pgA }), FailClosedBootError);
  assert.equal(pgA.calls, 0);
  const launchConfig = {
    lockVerified: true, reviewSealSha256: SEAL, expectedReviewSealSha256: SEAL, pgSecretKey: 'pg_secret_local_only_0123456789', emailApiKey: 'mail_api_local_only_0123456789',
    tlsVersion: 'TLSv1.3', httpsOnly: true, tlsRuntimeVerified: true, operatorAuthReady: true,
  };
  const tickets = openTicketStore(null, { now: () => T0 });
  try {
    const pgB = countingPg();
    const lock = createSecurityLock({ keys, paymentMode: 'live', emailMode: 'live', livePaymentAdapter: pgB, liveEmailAdapter: realMailAdapter(), ticketStore: tickets, launchConfig, now: () => T0 });
    try {
      const rd = lock.vault.readiness();
      assert.equal(rd.lightweightPurgeActive && rd.dailyPurgeActive, true, '관문을 통과한 뒤에 예약이 켜진다');
      assert.equal(pgB.calls, 0, '기동 과정에서 PG 호출 0건');
      // 묶음이 만든 운영자 세션 증표는 금고와 결제 모두에서 같은 키로 검증된다
      const t = lock.vault.issueOperatorSession({ actorId: 'op-1', role: 'ops_admin', clientIp: '10.0.0.1' });
      assert.equal(lock.operatorAuth.verifyOperatorSession(t).actorId, 'op-1');
    } finally { lock.close(); }
    // 누적 정보주체가 임계값 이상이면 2년 보존이 필요하다(GA16)
    const v = openPiiVault({ crypto: createEnvelopeCrypto(makeKeys()), now: () => T0, highVolumeSubjectThreshold: 0 });
    try {
      const rd = buildRuntimeReadiness({ vault: v, ticketStore: tickets });
      assert.equal(rd.requiredAuditRetentionYears, 2);
      assert.equal(rd.auditRetentionYears, 1);
      assert.throws(() => assertLiveLaunchReady({ ...liveConfig(), ...rd, lightweightPurgeActive: true, dailyPurgeActive: true }), (e) => e instanceof FailClosedBootError && e.missing.map((m) => m.id).join(',') === '5_audit');
    } finally { v.close(); }
    // 묶음 기동에서는 관문 전 시험 파기가 보존 기간을 2년으로 올린 뒤에야 관문을 통과한다
    const ok = createSecurityLock({ keys, paymentMode: 'live', livePaymentAdapter: countingPg(), ticketStore: tickets, launchConfig, vaultOptions: { highVolumeSubjectThreshold: 0 } });
    try { assert.equal(ok.vault.readiness().auditRetentionYears, 2); } finally { ok.close(); }
  } finally { tickets.close(); }
});

test('8-3 잠금 스텁 환불 선차단(GA4): 유상 환불 취소는 원장 · 티켓을 건드리기 전에 403 t2_locked', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-lockcx-01');
    await pay(s, 'ord-lockcx-01', 'pk-lockcx-01');
    await s.pay.processTicketSyncOutbox();
    const stubPay = createPaymentOrchestrator({ vault: s.vault, crypto: s.crypto, ticketStore: s.tickets, pgAdapter: new PrelaunchStubPaymentAdapter(), now: s.now });
    await assert.rejects(stubPay.requestOrderCancellation({ orderId: 'ord-lockcx-01', orderSessionToken: s.sessions.get('ord-lockcx-01'), clientIp: '10.9.0.1' }), isErr(403, LOCKED));
    assert.equal(s.ledger('ord-lockcx-01').status, 'paid_confirmed');
    assert.equal(s.count('ticket_sync_outbox', "order_id = 'ord-lockcx-01' AND op = 'void_ticket'"), 0);
    assert.equal(s.count('refund_outbox'), 0);
    assert.equal((await s.tickets.summarizeEvent('orbit-0301')).refundedCount, 0, '티켓도 그대로 유효');
  } finally { s.close(); }
});

test('8-4 외부 부분취소 · 전액취소(GA5 · GA6 · CA4): 부분취소는 계약 유지 + 누적 기록, 전액취소는 원장 종결 + 즉시 무효화, 고객 취소는 PG 잔액까지만 환불', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-part-0001');
    await pay(s, 'ord-part-0001', 'pk-part-0001');
    await s.pay.processTicketSyncOutbox();
    s.pg.cancelExternally('pk-part-0001', 50_000);
    const r1 = await s.pay.processPaymentConfirmation({ webhookEventId: 'evt-part-1', orderId: 'ord-part-0001', paymentKey: 'pk-part-0001' });
    assert.equal(r1.status, 'paid_confirmed');
    assert.equal(r1.externalPartialCancel, true);
    assert.equal(r1.balanceAmountKrw, 70_000);
    let l = s.ledger('ord-part-0001');
    assert.equal(l.status, 'paid_confirmed', '부분취소로 계약을 닫지 않는다');
    assert.equal(Number(l.refund_amount_krw), 50_000);
    assert.equal(s.count('ticket_sync_outbox', "order_id = 'ord-part-0001' AND op = 'void_ticket'"), 0, '티켓도 무효화하지 않는다');
    assert.equal(s.vault.db.prepare("SELECT amount_krw FROM payment_ledger WHERE order_id = 'ord-part-0001' AND event_type = 'external_partial_cancel'").get().amount_krw, 50_000);
    assert.equal(s.count('security_alerts', "alert_type = 'external_partial_cancel'"), 1);
    // 같은 부분취소의 재전송은 기록을 늘리지 않는다
    await s.pay.processPaymentConfirmation({ webhookEventId: 'evt-part-1b', orderId: 'ord-part-0001', paymentKey: 'pk-part-0001' });
    assert.equal(s.count('payment_ledger', "order_id = 'ord-part-0001' AND event_type = 'external_partial_cancel'"), 1);
    // 나머지 전액 외부 취소
    s.clock.t += DAY;
    s.pg.cancelExternally('pk-part-0001');
    const r2 = await s.pay.processPaymentConfirmation({ webhookEventId: 'evt-part-2', orderId: 'ord-part-0001', paymentKey: 'pk-part-0001' });
    assert.equal(r2.status, 'cancelled');
    assert.equal(r2.ticketResult.voided, 1, '즉시 동기 무효화');
    l = s.ledger('ord-part-0001');
    assert.equal(Number(l.refund_amount_krw), 120_000);
    assert.equal(Number(l.expires_at_ms), addYearsMs(s.clock.t, 5));
    assert.equal(Number(s.vault.db.prepare("SELECT expires_at_ms FROM pii_reservations WHERE order_id = 'ord-part-0001'").get().expires_at_ms), s.clock.t + 30 * DAY);
    assert.equal(s.vault.db.prepare("SELECT amount_krw FROM payment_ledger WHERE order_id = 'ord-part-0001' AND event_type = 'external_cancel_detected'").get().amount_krw, 70_000);
    assert.equal((await s.tickets.summarizeEvent('orbit-0301')).refundedCount, 1);
    assert.equal(s.count('refund_outbox'), 0);

    // 부분취소 웹훅을 놓친 채 고객이 취소: PG의 남은 잔액(7만 원)까지만 환불한다
    await readyOrder(s, 'ord-part-0002');
    await pay(s, 'ord-part-0002', 'pk-part-0002');
    s.pg.cancelExternally('pk-part-0002', 50_000);
    const c = await cancelAsSubject(s, 'ord-part-0002');
    assert.equal(c.refund.refundAmount, 120_000, '약정 계산은 전액');
    assert.equal(c.refundAmountKrw, 70_000);
    assert.equal(c.pgBalanceCapped, true);
    assert.equal(c.status, 'cancelled');
    assert.equal(s.pg.cancelCalls.at(-1).cancelAmountKrw, 70_000);
    assert.equal((await s.pg.getPayment('pk-part-0002')).balanceAmountKrw, 0);
    // PG 조회가 안 되면 앞서 기록한 외부 취소분을 뺀 원래 금액이 상한
    await readyOrder(s, 'ord-part-0003');
    await pay(s, 'ord-part-0003', 'pk-part-0003');
    s.pg.cancelExternally('pk-part-0003', 20_000);
    await s.pay.processPaymentConfirmation({ webhookEventId: 'evt-part-3', orderId: 'ord-part-0003', paymentKey: 'pk-part-0003' });
    s.pg.switches.getPaymentFail = true;
    const c3 = await cancelAsSubject(s, 'ord-part-0003');
    s.pg.switches.getPaymentFail = false;
    assert.equal(c3.refundAmountKrw, 100_000);
  } finally { s.close(); }
});

test('8-5 중복결제 부분취소 잔액(GA7) · PG 상태 일관성(GA9) · 원장 없는 주문 보류(CA8) · 같은 이벤트 다른 키(GD4)', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-dupp-0001');
    await pay(s, 'ord-dupp-0001', 'pk-dupp-000A');
    s.pg.registerPayment({ paymentKey: 'pk-dupp-000B', orderId: 'ord-dupp-0001', amountKrw: 120_000 });
    s.pg.cancelExternally('pk-dupp-000B', 20_000);
    const r = await s.pay.processPaymentConfirmation({ webhookEventId: 'evt-dupp-b', orderId: 'ord-dupp-0001', paymentKey: 'pk-dupp-000B' });
    assert.equal(r.duplicateExcessIsolated, true);
    assert.equal(r.refundQueued, true);
    assert.equal(s.vault.db.prepare("SELECT amount_krw FROM refund_outbox WHERE payment_key = 'pk-dupp-000B'").get().amount_krw, 100_000, '남은 잔액만 격리 환불');
    await s.pay.processRefundOutbox();
    assert.equal((await s.pg.getPayment('pk-dupp-000B')).status, 'CANCELED');
    assert.equal(s.ledger('ord-dupp-0001').payment_key, 'pk-dupp-000A');

    // DONE인데 잔액 0: 불일치로 보류
    await readyOrder(s, 'ord-inc-00001');
    s.pg.registerPayment({ paymentKey: 'pk-inc-00001', orderId: 'ord-inc-00001', amountKrw: 120_000 });
    s.pg.payments.get('pk-inc-00001').balanceAmountKrw = 0;
    await assert.rejects(s.pay.processPaymentConfirmation({ orderId: 'ord-inc-00001', paymentKey: 'pk-inc-00001' }), isErr(502, 'pg_payload_invalid'));
    assert.equal(s.ledger('ord-inc-00001').status, 'pending_payment');
    // CANCELED인데 잔액이 비어 있으면 0(전액 취소)으로 본다
    await readyOrder(s, 'ord-inc-00002');
    await pay(s, 'ord-inc-00002', 'pk-inc-00002');
    const p = s.pg.payments.get('pk-inc-00002');
    p.status = 'CANCELED';
    delete p.balanceAmountKrw;
    const ext = await s.pay.processPaymentConfirmation({ webhookEventId: 'evt-inc-2', orderId: 'ord-inc-00002', paymentKey: 'pk-inc-00002' });
    assert.equal(ext.status, 'cancelled');
    assert.equal(Number(s.ledger('ord-inc-00002').refund_amount_krw), 120_000);

    // 원장에 없는 주문의 DONE 결제: 자동 환불하지 않고 경보 + 수동 확인 보류
    s.pg.registerPayment({ paymentKey: 'pk-ghost-0001', orderId: 'ord-ghost-001', amountKrw: 55_000 });
    const before = s.pg.cancelCalls.length;
    const ghost = await s.pay.processPaymentConfirmation({ webhookEventId: 'evt-ghost-1', orderId: 'ord-ghost-001', paymentKey: 'pk-ghost-0001' });
    assert.deepEqual(ghost, { ok: false, orderId: 'ord-ghost-001', manualReviewRequired: true, reason: 'order_missing' });
    assert.equal(s.count('refund_outbox', "order_id = 'ord-ghost-001'"), 0);
    assert.equal(s.count('security_alerts', "alert_type = 'unknown_order_payment' AND order_id = 'ord-ghost-001'"), 1);
    await s.pay.processRefundOutbox();
    assert.equal(s.pg.cancelCalls.length, before, '타 상품 결제를 취소하지 않는다');

    // 같은 주문에 다른 결제 키가 같은 웹훅 이벤트 번호로 오면 409
    await readyOrder(s, 'ord-gd4-00001');
    await pay(s, 'ord-gd4-00001', 'pk-gd4-0000A', { webhookEventId: 'evt-gd4' });
    s.pg.registerPayment({ paymentKey: 'pk-gd4-0000B', orderId: 'ord-gd4-00001', amountKrw: 120_000 });
    await assert.rejects(s.pay.processPaymentConfirmation({ webhookEventId: 'evt-gd4', orderId: 'ord-gd4-00001', paymentKey: 'pk-gd4-0000B' }), isErr(409, 'webhook_event_conflict'));
    assert.equal(s.count('refund_outbox', "payment_key = 'pk-gd4-0000B'"), 0);
    assert.equal(s.count('security_alerts', "alert_type = 'webhook_event_conflict' AND order_id = 'ord-gd4-00001'"), 1);
  } finally { s.close(); }
});

test('8-6 환불 점유 증표(GA10): 멈췄다 깨어난 옛 워커는 새 워커가 다시 잡은 줄을 닫지 못하고, PG 취소는 같은 멱등성 키 한 번만 반영', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-claim-001');
    await pay(s, 'ord-claim-001', 'pk-claim-001');
    s.vault.txSync(() => s.vault.compensateOrderSync({ orderId: 'ord-claim-001', paymentKey: 'pk-claim-001', amountKrw: 120_000, reasonCode: 'ops_manual' }));
    s.pg.switches.delayMs = 40;
    const a = s.pay.processRefundOutbox();
    await sleep(10);
    const firstClaim = s.vault.db.prepare("SELECT claim_token FROM refund_outbox WHERE order_id = 'ord-claim-001'").get().claim_token;
    assert.match(firstClaim, /^[0-9a-f-]{36}$/);
    s.clock.t += 11 * MIN; // 첫 워커가 멈춘 것으로 보이는 시점
    const other = createPaymentOrchestrator({ vault: s.vault, crypto: s.crypto, pgAdapter: s.pg, now: s.now });
    const b = other.processRefundOutbox();
    const [ra, rb] = await Promise.all([a, b]);
    assert.equal(ra.succeeded, 0, '옛 워커는 성공으로 닫지 못한다');
    assert.equal(ra.staleClaim, 1);
    assert.equal(rb.succeeded, 1);
    assert.notEqual(s.vault.db.prepare("SELECT claim_token FROM refund_outbox WHERE order_id = 'ord-claim-001'").get().claim_token, firstClaim);
    assert.equal(s.count('payment_ledger', "order_id = 'ord-claim-001' AND event_type = 'refund_succeeded'"), 1);
    assert.deepEqual([...new Set(s.pg.cancelCalls.map((c) => c.idempotencyKey))], ['refund:comp:ord-claim-001:pk-claim-001']);
    const p = await s.pg.getPayment('pk-claim-001');
    assert.equal(p.cancels.length, 1);
    assert.equal(p.balanceAmountKrw, 0);
    assert.equal(s.ledger('ord-claim-001').status, 'failed_compensated');
  } finally { s.close(); }
});

test('8-7 독립된 두 금고 연결(GC10): 같은 파일을 연 두 프로세스의 환불 워커가 동시에 돌아도 줄마다 PG 취소 1회', async () => {
  await withTemp(async (dir) => {
    const file = path.join(dir, 'vault.sqlite');
    const keys = makeKeys();
    const pg = new MockPaymentAdapter();
    const s = setup({ keys, dataFile: file, pg });
    const ids = ['ord-two-00001', 'ord-two-00002', 'ord-two-00003'];
    for (const id of ids) {
      await readyOrder(s, id);
      await pay(s, id, `pk-${id}`);
      s.vault.txSync(() => s.vault.compensateOrderSync({ orderId: id, paymentKey: `pk-${id}`, amountKrw: 120_000, reasonCode: 'ops_manual' }));
    }
    const v2 = openPiiVault({ dataFile: file, crypto: createEnvelopeCrypto(keys), now: s.now });
    try {
      const p2 = createPaymentOrchestrator({ vault: v2, crypto: v2.crypto, pgAdapter: pg, now: s.now });
      pg.switches.delayMs = 15;
      const [a, b] = await Promise.all([s.pay.processRefundOutbox(), sleep(3).then(() => p2.processRefundOutbox())]);
      assert.equal(pg.cancelCalls.length, ids.length, '두 연결이 겹쳐도 줄마다 한 번');
      assert.equal(new Set(pg.cancelCalls.map((c) => c.paymentKey)).size, ids.length);
      assert.equal(a.succeeded + b.succeeded, ids.length);
      assert.ok(b.skippedClaimed + a.skippedClaimed >= 1);
      for (const id of ids) assert.equal(s.ledger(id).status, 'failed_compensated');
    } finally { v2.close(); }
    s.close();
  });
});

test('8-8 발권 크래시 복구(GA12) · 체크인 함수 이름(GA13): 발권 시도 뒤 코드가 없으면 조용히 닫지 않고 경보, checkIn만 있는 저장소도 입장 처리', async () => {
  const failing = {
    db: { isOpen: true },
    async issueTicket() { throw Object.assign(new Error('응답 유실'), { code: 'pg_timeout' }); },
    async markRefunded() {}, async checkInTicket() {}, async summarizeEvent() { return {}; },
  };
  const s = setup({ ticketStore: failing });
  try {
    await readyOrder(s, 'ord-crash-001');
    await pay(s, 'ord-crash-001', 'pk-crash-001');
    assert.equal((await s.pay.processTicketSyncOutbox()).retried, 1, '발권 응답을 잃었다(저장소엔 티켓이 있을 수 있음)');
    const c = await cancelAsSubject(s, 'ord-crash-001');
    assert.equal(c.ticketResult.failed, 1);
    const v = s.vault.db.prepare("SELECT state, last_error FROM ticket_sync_outbox WHERE order_id = 'ord-crash-001' AND op = 'void_ticket'").get();
    assert.equal(v.state, 'failed', 'no_ticket_issued로 조용히 닫지 않는다');
    assert.equal(v.last_error, 'ticket_code_missing_after_issue_attempt');
    assert.equal(s.count('security_alerts', "alert_type = 'void_ticket_code_missing_after_issue_attempt'"), 1);
  } finally { s.close(); }

  const inner = openTicketStore(null, { now: () => T0 });
  const checkInOnly = {
    db: inner.db, issueTicket: (x) => inner.issueTicket(x), markRefunded: (x) => inner.markRefunded(x), checkIn: (x) => inner.checkInTicket(x),
    summarizeEvent: (x) => inner.summarizeEvent(x), close: () => inner.close(),
  };
  const t = setup({ ticketStore: checkInOnly });
  try {
    assert.equal(buildRuntimeReadiness({ vault: t.vault, ticketStore: checkInOnly }).ticketStoreReady, true);
    assert.equal(buildRuntimeReadiness({ vault: t.vault, ticketStore: { ...checkInOnly, checkIn: 'not a function' } }).ticketStoreReady, false);
    await readyOrder(t, 'ord-chkin-001');
    await pay(t, 'ord-chkin-001', 'pk-chkin-001');
    await t.pay.processTicketSyncOutbox();
    const r = await t.pay.verifyTicketCheckinWithOrderGuard({ orderId: 'ord-chkin-001', code: ticketCode(t, 'ord-chkin-001'), eventId: 'orbit-0301' });
    assert.equal(r.checkedIn, true);
  } finally { t.close(); }
});

test('8-9 환불 완료 시점 기산(GD3): 요청과 PG 환불 완료 사이에 시계가 흘러도 원장 5년 · 연락처 30일은 완료 시각부터', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-time-0001');
    await pay(s, 'ord-time-0001', 'pk-time-0001');
    s.pg.switches.cancelTimeoutNoApply = true;
    const r = await cancelAsSubject(s, 'ord-time-0001');
    assert.equal(r.refundResult.pending, 1);
    const requestedAt = s.clock.t;
    s.clock.t += 3 * DAY;
    s.pg.switches.cancelTimeoutNoApply = false;
    assert.equal((await s.pay.processRefundOutbox()).succeeded, 1);
    const l = s.ledger('ord-time-0001');
    assert.equal(l.status, 'cancelled');
    assert.equal(Number(l.expires_at_ms), addYearsMs(s.clock.t, 5));
    assert.notEqual(Number(l.expires_at_ms), addYearsMs(requestedAt, 5));
    assert.equal(Number(s.vault.db.prepare("SELECT expires_at_ms FROM pii_reservations WHERE order_id = 'ord-time-0001'").get().expires_at_ms), s.clock.t + 30 * DAY);
  } finally { s.close(); }
});

test('8-10 동시 확인 메일 경쟁(GA17): 늦게 끝난 앞 요청이 뒤 요청의 링크를 지우지 않아 마지막 링크 하나만 살아 있다', async () => {
  class SlowMail extends MockEmailAdapter {
    constructor() { super(); this.delays = []; }
    async sendVerificationEmail(x) { await sleep(this.delays.shift() ?? 0); return super.sendVerificationEmail(x); }
  }
  const mail = new SlowMail();
  const s = setup({ email: mail, ticketStore: null });
  try {
    const o = await newOrder(s, 'ord-race-mail');
    const req = (email) => s.optin.requestVerification({ email, purpose: 'reservation', ageOver19OrGuardian: true, minorCancelNoticeAccepted: true, consentVersion: 'c1',
      consentAccepted: true, clientIp: nextIp(), orderId: o.orderId, orderSessionToken: o.orderSessionToken });
    mail.delays.push(40, 0); // A는 느리게, B는 바로 발송
    await Promise.all([req('first@example.com'), sleep(5).then(() => req('second@example.com'))]);
    assert.deepEqual(mail.sent.map((m) => m.to), ['second@example.com', 'first@example.com']);
    assert.equal(s.count('email_verification_pending', "order_id = 'ord-race-mail'"), 1, '둘 다 지워지지 않고 하나는 남는다');
    const bTok = mail.sent[0].token;
    const view = await s.optin.inspectVerificationToken(bTok);
    assert.equal(view.maskedEmail, 's***@e***.com');
    await assert.rejects(s.optin.inspectVerificationToken(mail.sent[1].token), isErr(404, 'token_not_found'), '먼저 만든 A 링크는 B가 지웠다');
    assert.equal((await s.optin.confirmVerificationToken({ rawToken: bTok, csrfToken: view.csrfToken })).confirmed, true);
  } finally { s.close(); }
});

test('8-11 사전 알림 재인증(GA18): 보존 잠금 행은 409, 잠금이 없으면 발송 이력을 지우지 않고 줄어든 보관 기한도 늘리지 않는다', async () => {
  const s = setup({ ticketStore: null });
  try {
    const confirm = async () => {
      await s.optin.requestVerification({ email: 'held@example.com', purpose: 'waitlist', ageOver14: true, consentVersion: 'c1', consentAccepted: true, clientIp: nextIp() });
      const t = s.email.sent.at(-1).token;
      return s.optin.confirmVerificationToken({ rawToken: t, csrfToken: (await s.optin.inspectVerificationToken(t)).csrfToken });
    };
    const a = await confirm();
    s.hold('pii_waitlist_verified', a.waitlistId, true);
    await assert.rejects(confirm(), isErr(409, 'legal_hold_active'));
    assert.equal(Number(s.vault.db.prepare('SELECT legal_hold FROM pii_waitlist_verified').get().legal_hold), 1);
    s.hold('pii_waitlist_verified', a.waitlistId, false);
    assert.equal(s.vault.markWaitlistNotified(a.waitlistId, s.op()), 1);
    assert.equal(s.count('pii_access_audit', "purpose LIKE 'waitlist_notified:%' AND actor_id = 'op-1'"), 1);
    const before = s.vault.db.prepare('SELECT notified_at_ms, expires_at_ms FROM pii_waitlist_verified').get();
    assert.equal(Number(before.expires_at_ms), T0 + 30 * DAY);
    s.clock.t += 2 * DAY;
    const b = await confirm();
    assert.equal(b.updatedExisting, true);
    const after = s.vault.db.prepare('SELECT notified_at_ms, expires_at_ms FROM pii_waitlist_verified').get();
    assert.equal(Number(after.notified_at_ms), Number(before.notified_at_ms), '발송 이력 보존');
    assert.equal(Number(after.expires_at_ms), Number(before.expires_at_ms), '발송 뒤 30일로 줄어든 기한을 90일로 늘리지 않는다');
  } finally { s.close(); }
});

test('8-12 보존 잠금 중 철회(GB5): 철회 요청 시각을 남기고 해제 예정일은 없음, 잠금을 푸는 즉시 영구 삭제', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-gb5-0001', { email: 'gb5@example.com' });
    await pay(s, 'ord-gb5-0001', 'pk-gb5-0001');
    await readyOrder(s, 'ord-gb5-0002', { email: 'gb5b@example.com' });
    await pay(s, 'ord-gb5-0002', 'pk-gb5-0002');
    s.hold('pii_reservations', 'ord-gb5-0001', true);
    s.hold('pii_reservations', 'ord-gb5-0002', true);
    s.clock.t += HOUR;
    const w = await s.vault.withdrawByEmail({ email: 'gb5@example.com' });
    assert.equal(w.legalHoldCount, 1);
    assert.equal(w.retainedLegalHold[0].releaseAfterIso, null);
    assert.equal(Number(s.vault.db.prepare("SELECT withdraw_requested_at_ms AS w FROM pii_reservations WHERE order_id = 'ord-gb5-0001'").get().w), s.clock.t);
    assert.equal(s.hold('pii_reservations', 'ord-gb5-0001', false), 1);
    assert.equal(s.count('pii_reservations', "order_id = 'ord-gb5-0001'"), 0, '잠금 해제와 같은 트랜잭션에서 삭제');
    assert.equal(s.count('pii_access_audit', "action = 'delete' AND purpose = 'subject_withdrawal_after_hold'"), 1);
    // 철회 요청이 없던 잠금 행은 풀어도 지우지 않는다
    s.hold('pii_reservations', 'ord-gb5-0002', false);
    assert.equal(s.count('pii_reservations', "order_id = 'ord-gb5-0002'"), 1);
    assert.equal(s.vault.verifyAuditChain().ok, true);
  } finally { s.close(); }
});

test('8-13 법정 보관 기록 색인(GB4 · CB1 · GB7): 원장 · 분쟁 · 세금계산서도 HMAC 재해시 대상이고, 원장이 먼저 파기된 뒤에도 세금계산서 보관을 고지한다', async () => {
  await withTemp(async (dir) => {
    const file = path.join(dir, 'vault.sqlite');
    const kek = key();
    const hA = key();
    const hB = key();
    const clock = { t: T0 };
    let s = setup({ keys: { kekCurrent: kek, hmacCurrent: hA }, dataFile: file, clock });
    await readyOrder(s, 'ord-gb4-00001', { email: 'buyer.gb4@example.com' });
    await pay(s, 'ord-gb4-00001', 'pk-gb4-00001');
    s.vault.createDisputeRecord({ orderId: 'ord-gb4-00001', summary: '환불 문의', receivedAtMs: T0, resolvedAtMs: T0 + DAY });
    s.vault.createTaxInvoice({ orderId: 'ord-gb4-00001', corpName: '주식회사 예시', bizNo: '123-45-67890', supplyAmountKrw: 109_091, vatAmountKrw: 10_909, transactionDate: '2027-01-10' });
    const h = s.ledger('ord-gb4-00001').email_hmac;
    assert.equal(s.vault.db.prepare('SELECT email_hmac FROM dispute_records').get().email_hmac, h);
    assert.equal(s.vault.db.prepare('SELECT email_hmac FROM pii_tax_invoices').get().email_hmac, h);
    for (const t of ['order_contract_ledger', 'dispute_records', 'pii_tax_invoices']) {
      assert.equal(JSON.stringify(s.vault.db.prepare(`SELECT * FROM ${t}`).all()).includes('buyer.gb4'), false, `${t}에 이메일 평문 없음`);
    }
    s.close();
    s = setup({ keys: { kekCurrent: kek, hmacCurrent: hB, hmacCurrentVersion: 'v2', hmacPrev: hA, hmacPrevVersion: 'v1' }, dataFile: file, clock });
    for (const t of ['order_contract_ledger', 'dispute_records', 'pii_tax_invoices']) {
      assert.deepEqual(await s.vault.rehashTableBlindIndexes(t), { tableName: t, rehashed: 1 }, t);
    }
    s.close();
    // 이전 키를 뺀 뒤에도 새 키 색인만으로 세 기록을 모두 찾는다
    s = setup({ keys: { kekCurrent: kek, hmacCurrent: hB, hmacCurrentVersion: 'v2' }, dataFile: file, clock });
    const r1 = await s.vault.withdrawByEmail({ email: 'buyer.gb4@example.com' });
    assert.deepEqual(r1.statutoryRetention.map((x) => x.table).sort(), ['dispute_records', 'order_contract_ledger', 'pii_tax_invoices']);
    // 원장(2032-01) · 분쟁(2030-01)이 먼저 파기되고 세금계산서(2033-03-31)만 남은 시점
    clock.t = Date.UTC(2032, 5, 1);
    await s.vault.purgeExpiredRecords();
    assert.equal(s.count('order_contract_ledger'), 0);
    assert.equal(s.count('pii_tax_invoices'), 1);
    const r2 = await s.vault.withdrawByEmail({ email: 'buyer.gb4@example.com' });
    assert.deepEqual(r2.statutoryRetention.map((x) => x.table), ['pii_tax_invoices']);
    assert.match(r2.statutoryRetention[0].expiresAtIso, /^2033-03-31/);
    assert.match(r2.notice, /법으로 정한 거래 기록/);
    s.close();
  });
});

test('8-14 감사 체인 보강(GB9 · GB10 · GB11): 만료일 무단 변경 탐지, 앞쪽 보존 행 유실은 checkpoint_prev_missing, 더 긴 보존으로 다시 열면 연장', async () => {
  const s = setup({ ticketStore: null });
  try {
    for (let i = 1; i <= 4; i += 1) await s.vault.recordAudit({ actorId: 'op', clientIp: '10.0.0.1', action: 'read', tableName: 'pii_reservations', recordId: `r${i}`, purpose: 'cs' });
    const orig = Number(s.vault.db.prepare('SELECT expires_at_ms FROM pii_access_audit WHERE audit_id = 2').get().expires_at_ms);
    s.vault.db.prepare('UPDATE pii_access_audit SET expires_at_ms = ? WHERE audit_id = 2').run(T0 - DAY);
    const v = s.vault.verifyAuditChain();
    assert.equal(v.ok, false);
    assert.deepEqual(v.errors.map((e) => `${e.auditId}:${e.problem}`), ['2:expires_at_mismatch'], '만료일을 앞당겨 조기 파기하려는 변조');
    s.vault.db.prepare('UPDATE pii_access_audit SET expires_at_ms = ? WHERE audit_id = 2').run(orig);
    assert.equal(s.vault.verifyAuditChain().ok, true);
    // 1번을 보존 잠금(감사 5번 생성) → 1년 뒤 2~5번 파기 → 6번 기록
    s.hold('pii_access_audit', 1, true);
    s.clock.t += 400 * DAY;
    await s.vault.purgeExpiredRecords();
    await s.vault.recordAudit({ actorId: 'op', clientIp: '10.0.0.1', action: 'read', tableName: 'pii_reservations', recordId: 'r6', purpose: 'cs' });
    assert.deepEqual(s.vault.db.prepare('SELECT audit_id FROM pii_access_audit ORDER BY audit_id').all().map((x) => Number(x.audit_id)), [1, 6]);
    const cp = s.vault.db.prepare('SELECT prev_surviving_audit_id AS p, prev_surviving_entry_hash AS ph FROM audit_chain_checkpoints WHERE next_surviving_audit_id = 6').get();
    assert.equal(Number(cp.p), 1);
    assert.equal(s.vault.verifyAuditChain().ok, true);
    // 앞쪽 보존 행 1번이 사라지면 즉시 탐지
    s.vault.db.prepare('DELETE FROM pii_access_audit WHERE audit_id = 1').run();
    const v2 = s.vault.verifyAuditChain();
    assert.equal(v2.ok, false);
    assert.ok(v2.errors.some((e) => e.problem === 'checkpoint_prev_missing'), JSON.stringify(v2.errors));
  } finally { s.close(); }

  await withTemp(async (dir) => {
    const file = path.join(dir, 'audit.sqlite');
    const crypto = createEnvelopeCrypto(makeKeys());
    let v = openPiiVault({ dataFile: file, crypto, now: () => T0 });
    for (let i = 0; i < 3; i += 1) await v.recordAudit({ actorId: 'op', clientIp: '10.0.0.1', action: 'read', tableName: 'pii_reservations', recordId: `g${i}`, purpose: 'cs' });
    const before = v.db.prepare('SELECT expires_at_ms FROM pii_access_audit ORDER BY audit_id').all().map((r) => Number(r.expires_at_ms));
    v.close();
    v = openPiiVault({ dataFile: file, crypto, now: () => T0, auditRetentionBaseYears: 3 });
    try {
      assert.equal(v.readiness().auditRetentionYears, 3);
      const after = v.db.prepare('SELECT expires_at_ms FROM pii_access_audit ORDER BY audit_id').all().map((r) => Number(r.expires_at_ms));
      assert.deepEqual(after, before.map((ms) => addYearsMs(ms, 2)));
      assert.equal(v.verifyAuditChain().ok, true);
    } finally { v.close(); }
  });
});

test('8-15 스키마 · 조회 보강(GB12 · GB13 · GB14 · CB5 · GB16): 핵심 칸 · 유일 색인 점검, 트랜잭션 안 복호화 거부, 감사 칸 개인정보 차단, UUID 예외, async 콜백 선차단', async () => {
  const s = setup();
  try {
    assert.equal(s.vault.readiness().schemaOk, true);
    await readyOrder(s, 'ord-gb13-0001');
    await pay(s, 'ord-gb13-0001', 'pk-gb13-0001');
    assert.throws(() => s.vault.txSync(() => s.vault.readReservationContact('ord-gb13-0001', s.admin())), isErr(409, 'audit_cannot_nest_in_tx'));
    assert.equal(s.count('pii_access_audit', "action = 'read'"), 0);
    for (const [actorId, purpose] of [['kim@example.com', 'cs'], ['op', '01012345678'], ['op', 'call_010-1234-5678']]) {
      await assert.rejects(s.vault.recordAudit({ actorId, clientIp: '10.0.0.1', action: 'read', tableName: 'pii_reservations', recordId: 'r1', purpose }), isErr(400, 'audit_field_pii'), `${actorId}/${purpose}`);
    }
    const uuid = '12345678-1234-1234-1234-123456789012';
    assert.equal(auditRecordRef(uuid), uuid, '표준 UUID는 숫자열이 길어도 그대로 남긴다');
    assert.equal(auditRecordRef(randomUUID()).startsWith('sha256:'), false);
    assert.match(auditRecordRef('4111-1111-1111-1111'), /^sha256:/);
    let ran = false;
    assert.throws(() => inTransaction(s.vault.db, 'BEGIN IMMEDIATE', async () => { ran = true; }), (e) => e instanceof TypeError && e.message === 'inTransaction callback must be synchronous');
    assert.equal(ran, false, 'async 함수는 실행 전에 거부');
    assert.equal(s.vault.db.isTransaction, false);
    assert.throws(() => s.vault.txSync(async () => { ran = true; }), TypeError);
    assert.equal(ran, false);
    // 필수 칸 · 유일 색인이 빠진 금고는 준비되지 않은 것으로 본다
    s.vault.db.exec('ALTER TABLE refund_outbox DROP COLUMN claim_token;');
    assert.ok(s.vault.readiness().schemaProblems.some((p) => /claim_token/.test(p)));
  } finally { s.close(); }
  const t = setup({ ticketStore: null });
  try {
    t.vault.db.exec(`CREATE TABLE refund_outbox_copy AS SELECT * FROM refund_outbox; DROP TABLE refund_outbox; ALTER TABLE refund_outbox_copy RENAME TO refund_outbox;
      ALTER TABLE order_contract_ledger DROP COLUMN last_pg_status;`);
    const problems = t.vault.readiness().schemaProblems.join(' | ');
    assert.match(problems, /refund_outbox UNIQUE\(refund_idempotency_key\)/);
    assert.match(problems, /last_pg_status/);
  } finally { t.close(); }
});

test('8-16 파기 보강(CB4 · CB2 · GB17 · GB18): 원장 파기 시 실패 outbox까지 동반 파기, 미결제 삭제 시 웹훅 · 대기 행 동반 삭제, 경량 정리 중복 실행 방지와 보류 경보', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-cb4-00001');
    await pay(s, 'ord-cb4-00001', 'pk-cb4-00001');
    await s.pay.processTicketSyncOutbox();
    s.vault.db.prepare("UPDATE ticket_sync_outbox SET state = 'failed' WHERE order_id = 'ord-cb4-00001'").run();
    s.vault.db.prepare(`INSERT INTO refund_outbox (refund_idempotency_key, order_id, payment_key, amount_krw, reason_code, is_duplicate_excess, state, attempts, created_at_ms, updated_at_ms)
      VALUES ('refund:x:ord-cb4-00001', 'ord-cb4-00001', 'pk-cb4-00001', 1000, 'x', 0, 'failed_alert', 5, 0, 0)`).run();
    s.clock.t = Date.UTC(2033, 0, 1);
    await s.vault.purgeExpiredRecords();
    for (const t of ['ticket_sync_outbox', 'refund_outbox', 'webhook_events']) assert.equal(s.count(t, "order_id = 'ord-cb4-00001'"), 0, t);
  } finally { s.close(); }

  const u = setup({ ticketStore: null });
  try {
    await newOrder(u, 'ord-gb18-0001');
    u.clock.t += 61 * MIN;
    await u.vault.runLightweightPurge({ pgAdapter: null });
    u.clock.t += 25 * HOUR;
    u.vault.db.prepare("INSERT INTO webhook_events (webhook_event_id, order_id, payment_key, state, processed_at_ms) VALUES ('evt-gb18', 'ord-gb18-0001', NULL, 'x', 0)").run();
    const slowPg = { async getPayment({ orderId }) { await sleep(30); return { orderId, status: 'NOT_FOUND' }; } };
    const [a, b] = await Promise.all([u.vault.runLightweightPurge({ pgAdapter: slowPg }), sleep(5).then(() => u.vault.runLightweightPurge({ pgAdapter: slowPg }))]);
    assert.equal(b.skipped, true, '겹쳐 돌지 않는다');
    assert.equal(a.deletedUnpaidOrders, 1);
    assert.equal(u.count('webhook_events', "order_id = 'ord-gb18-0001'"), 0, '웹훅 기록도 같이 지운다');
    // 예약 실행에서 지우지 못하고 미룬 주문이 있으면 경보
    await newOrder(u, 'ord-gb18-0002');
    u.clock.t += 61 * MIN;
    await u.vault.runLightweightPurge({ pgAdapter: null });
    u.clock.t += 25 * HOUR;
    u.vault.startPurgeSchedulers({ pgAdapter: null, lightweightIntervalMs: 10 });
    await sleep(80);
    u.vault.stopPurgeSchedulers();
    assert.ok(u.count('security_alerts', "alert_type = 'lightweight_purge_deferred'") >= 1);
  } finally { u.close(); }
});

test('8-17 문자열 마스킹 · AAD 구분자(GA19 · GA20): key=value · key: value 값 가림, 모든 AAD 구성요소의 콜론 400', () => {
  const text = maskSensitive('login name=kim01 email: kim@example.com token=abc123 password = hunter2 api_key=sk_live_x card:4111 account=110-123 paymentKey=pk_1 hmac=zz note=ok');
  for (const plain of ['kim01', 'kim@example.com', 'abc123', 'hunter2', 'sk_live_x', '4111', '110-123', 'pk_1', 'zz']) assert.equal(text.includes(plain), false, plain);
  assert.match(text, /note=ok/);
  assert.match(text, /password = \[MASKED\]/);
  const bad = isErr(400, 'invalid_aad_component');
  assert.throws(() => fieldAad('a:b', 'r1', 'c'), bad);
  assert.throws(() => fieldAad('t', 'r:1', 'c'), bad);
  assert.throws(() => fieldAad('t', 'r1', 'c:x'), bad);
  assert.throws(() => dekAad('t', 'r1', 'v:1'), bad);
  assert.throws(() => dekAad('t', 'r:1', 'v1'), bad);
  assert.equal(fieldAad('t', 'r1', 'c'), 't:r1:c');
  const c = createEnvelopeCrypto(makeKeys());
  assert.throws(() => c.encryptField(c.generateDek(), 'x', { tableName: 'pii_reservations', recordId: 'a:b', columnName: 'email_enc' }), bad);
});

// ───────────── 8-18 이후. r2 카본 고유 지적 회귀 ─────────────

test('8-18 입장 후 자가 환불 차단(A4): 체크인은 주문 잠금 안에서 원장에 입장 시각을 남기고, 입장한 주문은 고객이 취소할 수 없으며 주최 측 사유만 운영자가 환불', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-chk-0001');
    await pay(s, 'ord-chk-0001', 'pk-chk-0001');
    await s.pay.processTicketSyncOutbox();
    assert.equal(s.ledger('ord-chk-0001').checked_in_at_ms, null);
    s.clock.t += HOUR;
    const r = await s.pay.verifyTicketCheckinWithOrderGuard({ orderId: 'ord-chk-0001', code: ticketCode(s, 'ord-chk-0001'), eventId: 'orbit-0301' });
    assert.equal(r.checkedIn, true);
    assert.equal(Number(s.ledger('ord-chk-0001').checked_in_at_ms), s.clock.t);
    // 고객 자가 취소는 409, 원장 · 환불 · 무효화 outbox 모두 그대로
    await assert.rejects(cancelAsSubject(s, 'ord-chk-0001'), isErr(409, 'already_checked_in'));
    assert.equal(s.ledger('ord-chk-0001').status, 'paid_confirmed');
    assert.equal(s.count('refund_outbox', "order_id = 'ord-chk-0001'"), 0);
    assert.equal(s.count('ticket_sync_outbox', "order_id = 'ord-chk-0001' AND op = 'void_ticket'"), 0);
    // 운영자의 주최 측 안전 중단은 입장 뒤에도 환불한다
    const host = await s.pay.requestOrderCancellation({ orderId: 'ord-chk-0001', reason: 'host_safety_stop', actorRole: 'ops_admin', ...s.op() });
    assert.equal(host.refundAmountKrw, 120_000);
    assert.equal(host.status, 'cancelled');

    // 같은 주문의 취소와 체크인이 겹치면 잠금 순서대로 처리된다: 먼저 들어온 취소가 끝난 뒤 체크인은 무효 티켓으로 거부
    await readyOrder(s, 'ord-chk-0002');
    await pay(s, 'ord-chk-0002', 'pk-chk-0002');
    await s.pay.processTicketSyncOutbox();
    const code2 = ticketCode(s, 'ord-chk-0002');
    const [c2, k2] = await Promise.allSettled([
      cancelAsSubject(s, 'ord-chk-0002'),
      s.pay.verifyTicketCheckinWithOrderGuard({ orderId: 'ord-chk-0002', code: code2, eventId: 'orbit-0301' }),
    ]);
    assert.equal(c2.status, 'fulfilled');
    assert.equal(k2.status, 'rejected');
    assert.ok(isErr(409, 'order_voided')(k2.reason), String(k2.reason?.code));
    assert.equal(s.ledger('ord-chk-0002').checked_in_at_ms, null);

    // 반대로 체크인이 먼저 잡으면 뒤따른 고객 취소는 입장 완료로 거부
    await readyOrder(s, 'ord-chk-0003');
    await pay(s, 'ord-chk-0003', 'pk-chk-0003');
    await s.pay.processTicketSyncOutbox();
    const [k3, c3] = await Promise.allSettled([
      s.pay.verifyTicketCheckinWithOrderGuard({ orderId: 'ord-chk-0003', code: ticketCode(s, 'ord-chk-0003'), eventId: 'orbit-0301' }),
      cancelAsSubject(s, 'ord-chk-0003'),
    ]);
    assert.equal(k3.status, 'fulfilled');
    assert.ok(isErr(409, 'already_checked_in')(c3.reason), String(c3.reason?.code));

    // 유료 취소는 티켓 무효화를 PG 환불보다 먼저 실행한다
    await readyOrder(s, 'ord-chk-0004');
    await pay(s, 'ord-chk-0004', 'pk-chk-0004');
    await s.pay.processTicketSyncOutbox();
    const calls = [];
    const origCancel = s.pg.cancelPayment.bind(s.pg);
    s.pg.cancelPayment = async (x) => { calls.push('pg_refund'); return origCancel(x); };
    const voidName = typeof s.tickets.refundTicket === 'function' ? 'refundTicket' : 'markRefunded';
    const origVoid = s.tickets[voidName].bind(s.tickets);
    s.tickets[voidName] = async (x) => { calls.push('void_ticket'); return origVoid(x); };
    const c4 = await cancelAsSubject(s, 'ord-chk-0004');
    assert.ok(c4.refundAmountKrw > 0);
    assert.equal(c4.ticketResult.voided, 1);
    assert.deepEqual(calls, ['void_ticket', 'pg_refund']);
    assert.equal(s.vault.db.prepare("SELECT state FROM ticket_sync_outbox WHERE order_id = 'ord-chk-0004' AND op = 'void_ticket'").get().state, 'done');
  } finally { s.close(); }
});

test('8-19 미결제 취소 즉시 비움(A5): 연락처뿐 아니라 이메일 색인 · 키 판 · 구매 요약 암호문도 그 자리에서 지운다', async () => {
  const s = setup();
  try {
    await readyOrder(s, 'ord-unpaid-01');
    const before = s.ledger('ord-unpaid-01');
    for (const col of ['email_hmac', 'hmac_key_version', 'buyer_summary_enc', 'pending_contact_enc', 'contact_verified_at_ms']) assert.notEqual(before[col], null, col);
    const r = await cancelAsSubject(s, 'ord-unpaid-01');
    assert.equal(r.paid, false);
    const after = s.ledger('ord-unpaid-01');
    assert.equal(after.status, 'cancelled');
    for (const col of ['email_hmac', 'hmac_key_version', 'buyer_summary_enc', 'pending_contact_enc', 'subject_email_enc', 'contact_verified_at_ms']) assert.equal(after[col], null, col);
    assert.equal(s.count('order_contract_ledger', 'email_hmac = ?', before.email_hmac), 0, '일일 배치 전에도 이메일 색인으로 찾을 수 없다');
  } finally { s.close(); }
});

test('8-20 이전 키 판 이름(A9): 이전 KEK · HMAC 키가 있으면 판 이름이 비어 있지 않고 현재와 달라야 하며, 환경변수에서도 같은 검사를 한다', () => {
  for (const patch of [{ kekPrevVersion: undefined }, { kekPrevVersion: '' }, { kekPrevVersion: '   ' }, { kekPrevVersion: 'v2' }, { kekPrevVersion: 3 },
    { hmacPrevVersion: undefined }, { hmacPrevVersion: '' }, { hmacPrevVersion: 'v2' }, { kekCurrentVersion: undefined, kekPrevVersion: 'v1' }]) {
    assert.throws(() => assertLiveLaunchReady({ ...liveConfig(), ...patch }), (e) => e instanceof FailClosedBootError && e.missing.length === 1 && e.missing[0].id === '2_key_formats', JSON.stringify(patch));
  }
  // 이전 키가 없으면 판 이름도 필요 없다
  assert.equal(assertLiveLaunchReady({ ...liveConfig(), kekPrev: undefined, kekPrevVersion: undefined, hmacPrev: undefined, hmacPrevVersion: undefined }).liveAllowed, true);
  const kp = key();
  const hp = key();
  const env = resolveLaunchConfigFromEnv({ EXPERIENCE_PII_KEK_CURRENT_VERSION: 'v3', EXPERIENCE_PII_KEK_PREV: kp, EXPERIENCE_PII_KEK_PREV_VERSION: 'v2',
    EXPERIENCE_PII_HMAC_KEY_CURRENT_VERSION: 'h3', EXPERIENCE_PII_HMAC_KEY_PREV: hp, EXPERIENCE_PII_HMAC_KEY_PREV_VERSION: 'h2' });
  assert.equal(env.kekPrevVersion, 'v2');
  assert.equal(env.hmacPrevVersion, 'h2');
  assert.equal(env.envSources.kekPrevVersion, 'EXPERIENCE_PII_KEK_PREV_VERSION');
  assert.equal(env.envSources.hmacPrevVersion, 'EXPERIENCE_PII_HMAC_KEY_PREV_VERSION');
  for (const bad of [
    { EXPERIENCE_PII_KEK_PREV: kp },
    { EXPERIENCE_PII_KEK_PREV: kp, EXPERIENCE_PII_KEK_PREV_VERSION: '' },
    { EXPERIENCE_PII_KEK_PREV: kp, EXPERIENCE_PII_KEK_PREV_VERSION: 'v1' },
    { EXPERIENCE_PII_KEK_PREV: kp, EXPERIENCE_PII_KEK_CURRENT_VERSION: 'v5', EXPERIENCE_PII_KEK_PREV_VERSION: 'v5' },
    { EXPERIENCE_PII_HMAC_KEY_PREV: hp },
    { EXPERIENCE_PII_HMAC_KEY_PREV: hp, EXPERIENCE_PII_HMAC_KEY_PREV_VERSION: ' ' },
    { EXPERIENCE_PII_HMAC_KEY_PREV: hp, EXPERIENCE_PII_HMAC_KEY_CURRENT_VERSION: 'h1', EXPERIENCE_PII_HMAC_KEY_PREV_VERSION: 'h1' },
  ]) {
    assert.throws(() => resolveLaunchConfigFromEnv(bad), (e) => e instanceof FailClosedBootError && e.missing[0].id === '2_key_formats', JSON.stringify(Object.keys(bad)));
  }
});

test('8-21 live 결제의 티켓 저장소 필수(D1) · 잠금 스텁 live 주입 거부(D2)', () => {
  const s = setup();
  try {
    const realPg = { async getPayment() { return null; }, async confirmPayment() { return null; }, async cancelPayment() { return null; } };
    const both = assertLiveLaunchReady(liveConfig()).launchGateProof;
    const base = { vault: s.vault, crypto: s.crypto, now: s.now, launchGateProof: both, mode: 'live' };
    const closed = openTicketStore(null, { now: s.now });
    closed.close();
    for (const ticketStore of [null, undefined, {}, { issueTicket() {} }, closed]) {
      assert.throws(() => createPaymentOrchestrator({ ...base, pgAdapter: realPg, ticketStore }), isErr(500, 'ticket_store_required_in_live'));
    }
    assert.ok(createPaymentOrchestrator({ ...base, pgAdapter: realPg, ticketStore: s.tickets }));
    // live가 아니면 저장소 없이도 만든다(출시 전 시험 · 잠금 경로)
    assert.ok(createPaymentOrchestrator({ vault: s.vault, crypto: s.crypto, now: s.now, pgAdapter: new PrelaunchStubPaymentAdapter() }));
    // 잠금 스텁을 live로 넣으면 증표 · 저장소가 다 있어도 거부한다
    assert.throws(() => createPaymentOrchestrator({ ...base, pgAdapter: new PrelaunchStubPaymentAdapter(), ticketStore: s.tickets }), isErr(500, 'stub_adapter_in_live'));
    assert.throws(() => createPaymentOrchestrator({ ...base, pgAdapter: new PrelaunchStubPaymentAdapter(), ticketStore: s.tickets, launchGateProof: null }), isErr(500, 'stub_adapter_in_live'));
    assert.throws(() => createDoubleOptInService({ vault: s.vault, crypto: s.crypto, now: s.now, emailAdapter: new PrelaunchStubEmailAdapter(), mode: 'live', launchGateProof: both }), isErr(500, 'stub_adapter_in_live'));
    assert.throws(() => createDoubleOptInService({ vault: s.vault, crypto: s.crypto, now: s.now, emailAdapter: new PrelaunchStubEmailAdapter(), mode: 'live' }), isErr(500, 'stub_adapter_in_live'));
  } finally { s.close(); }
});
