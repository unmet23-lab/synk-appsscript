// 출시 전 보안 잠금 · 분리 SQLite 개인정보 금고.
// booking-store · ticket-revisit 파일과 섞지 않는 별도 파일에, 개인정보 칸은 모두 봉투 암호문으로만 둔다.
// 감사 기록은 SHA-256 해시 체인(prev_hash → entry_hash)이고, 법적 보존(legal_hold = 1) 행이 끼어 중간이 지워져도
// audit_chain_checkpoints로 끊긴 자리를 이어 검증한다. 5분 경량 정리와 일일 03:00 파기 배치를 함께 제공한다.

import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { SecurityLockError, sha256Hex, maskSensitive, createOperatorSessionAuthority } from './envelope-crypto.mjs';

export const VAULT_SCHEMA_VERSION = 1;
export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;
export const EMAIL_PENDING_TTL_MS = 30 * MINUTE_MS;
export const ORDER_PENDING_TTL_MS = HOUR_MS;
export const UNPAID_GRACE_MS = 24 * HOUR_MS;
export const WAITLIST_VERIFIED_TTL_MS = 90 * DAY_MS;
export const WAITLIST_NOTIFIED_TTL_MS = 30 * DAY_MS;
export const RESERVATION_AFTER_EVENT_MS = 30 * DAY_MS;
export const GENESIS_HASH = '0'.repeat(64);
const KST_OFFSET_MS = 9 * HOUR_MS;

/** 달력 기준 연 단위 더하기(UTC). 2월 29일은 2월 28일로 맞춘다. */
export function addYearsMs(ms, years) {
  const d = new Date(ms);
  const month = d.getUTCMonth();
  d.setUTCFullYear(d.getUTCFullYear() + years);
  if (d.getUTCMonth() !== month) d.setUTCDate(0);
  return d.getTime();
}

/** KST 날짜 YYYY-MM-DD의 끝(다음 날 00:00 KST)을 UTC ms로. */
function endOfKstDayMs(year, month1, day) {
  return Date.UTC(year, month1 - 1, day + 1) - KST_OFFSET_MS;
}

/**
 * 거래일의 KST 연도. 순수 날짜 문자열(YYYY-MM-DD, 실제 있는 날짜)만 그 연도를 그대로 쓰고,
 * ISO 시각 문자열 · Date · 밀리초는 UTC에 9시간을 더해 KST 연도로 계산한다(2027-12-31T16:00:00Z → 2028년).
 */
export function kstYearOf(transactionDate) {
  if (typeof transactionDate === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(transactionDate);
    if (m) {
      const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
      const probe = new Date(Date.UTC(y, mo - 1, d));
      if (mo < 1 || mo > 12 || probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) {
        throw new SecurityLockError(400, 'invalid_transaction_date', '거래일 형식이 올바르지 않습니다.');
      }
      return y;
    }
    const parsed = /^\d{4}-\d{2}-\d{2}T/.test(transactionDate) ? Date.parse(transactionDate) : NaN;
    if (!Number.isFinite(parsed)) throw new SecurityLockError(400, 'invalid_transaction_date', '거래일 형식이 올바르지 않습니다.');
    return new Date(parsed + KST_OFFSET_MS).getUTCFullYear();
  }
  const ms = transactionDate instanceof Date ? transactionDate.getTime() : transactionDate;
  if (typeof ms !== 'number' || !Number.isFinite(ms)) throw new SecurityLockError(400, 'invalid_transaction_date', '거래일 형식이 올바르지 않습니다.');
  return new Date(ms + KST_OFFSET_MS).getUTCFullYear();
}

/**
 * 부가가치세법 제71조 · 국세기본법 제85조의3: 12월 결산 법인 기준 법인세 신고기한(다음 해 3월 31일)이 지난 다음 날부터 5년.
 * 예) 2027년 거래 → 신고기한 2028-03-31 → 2028-04-01부터 5년 → 2033-03-31(KST)이 끝나는 시각에 만료.
 * 반환값은 2033-03-31 24:00 KST(= 2033-03-31T15:00:00Z)라 UTC ISO 날짜도 2033-03-31로 읽힌다.
 */
export function computeTaxFilingDeadlineMs(transactionDate) {
  const y = kstYearOf(transactionDate);
  return endOfKstDayMs(y + 1, 3, 31);
}
export function computeTaxInvoiceExpiresAtMs(transactionDate) {
  const y = kstYearOf(transactionDate);
  return endOfKstDayMs(y + 6, 3, 31);
}

// ───────────── SQLite 공통(ticket-store.mjs와 같은 방식) ─────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const isBusy = (error) => error?.errcode === 5 || error?.errcode === 6 || /SQLITE_BUSY|SQLITE_LOCKED|database is locked/i.test(String(error?.message));

/** busy_timeout = 0으로 이벤트 루프를 막지 않고, BUSY면 비동기로 물러났다가 다시 시도한다. */
export async function withBusyRetry(fn, { attempts = 8, baseDelayMs = 15 } = {}) {
  for (let i = 0; ; i += 1) {
    try {
      // await까지 이 try 안에서 기다려야 비동기 SQLITE_BUSY도 잡힌다
      return await fn();
    } catch (error) {
      if (!isBusy(error) || i >= attempts - 1) {
        if (isBusy(error)) throw new SecurityLockError(503, 'vault_busy', '잠시 뒤 다시 시도해 주세요.');
        throw error;
      }
      await sleep(baseDelayMs * (i + 1));
    }
  }
}

const isThenable = (v) => v !== null && (typeof v === 'object' || typeof v === 'function') && typeof v.then === 'function';

const isAsyncFn = (fn) => typeof fn === 'function' && fn.constructor?.name === 'AsyncFunction';
const asyncRejected = () => new TypeError('inTransaction callback must be synchronous');

export function inTransaction(db, mode, fn) {
  // async 함수는 트랜잭션을 열기 전에 거부한다(실행해 버리면 await 뒤 쓰기가 트랜잭션 밖에서 일어난다, GB16)
  if (isAsyncFn(fn)) throw asyncRejected();
  db.exec(mode);
  try {
    const result = fn();
    if (isThenable(result)) {
      // 비동기 콜백은 await 전에 COMMIT돼 버리므로(조기 커밋) 받지 않는다
      result.then?.(() => {}, () => {});
      throw new TypeError('inTransaction callback must be synchronous');
    }
    db.exec('COMMIT');
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

// ───────────── 스키마 ─────────────

const SCHEMA_SQL = `
CREATE TABLE pii_reservations (
  order_id TEXT PRIMARY KEY,
  kek_version TEXT NOT NULL,
  wrapped_dek TEXT NOT NULL,
  name_enc TEXT,
  email_enc TEXT,
  phone_enc TEXT,
  email_hmac TEXT,
  hmac_key_version TEXT,
  event_end_at_ms INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  legal_hold INTEGER NOT NULL DEFAULT 0 CHECK (legal_hold IN (0, 1)),
  withdraw_requested_at_ms INTEGER
);
CREATE INDEX idx_pii_reservations_hmac ON pii_reservations(email_hmac);
CREATE INDEX idx_pii_reservations_exp ON pii_reservations(expires_at_ms);

CREATE TABLE pii_waitlist_verified (
  id TEXT PRIMARY KEY,
  kek_version TEXT NOT NULL,
  wrapped_dek TEXT NOT NULL,
  email_enc TEXT NOT NULL,
  email_hmac TEXT NOT NULL,
  hmac_key_version TEXT NOT NULL,
  team_size INTEGER,
  consent_version TEXT NOT NULL,
  consented_at_ms INTEGER NOT NULL,
  notified_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  legal_hold INTEGER NOT NULL DEFAULT 0 CHECK (legal_hold IN (0, 1)),
  withdraw_requested_at_ms INTEGER
);
CREATE INDEX idx_pii_waitlist_hmac ON pii_waitlist_verified(email_hmac);

CREATE TABLE email_verification_pending (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  email_hmac TEXT NOT NULL,
  hmac_key_version TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('waitlist', 'reservation')),
  order_id TEXT,
  kek_version TEXT NOT NULL,
  wrapped_dek TEXT NOT NULL,
  encrypted_payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed')),
  created_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL
);
CREATE INDEX idx_email_pending_hmac ON email_verification_pending(email_hmac);
CREATE INDEX idx_email_pending_order ON email_verification_pending(order_id);

CREATE TABLE order_contract_ledger (
  order_id TEXT PRIMARY KEY,
  product TEXT NOT NULL,
  event_id TEXT NOT NULL,
  team_size INTEGER NOT NULL,
  amount_krw INTEGER NOT NULL CHECK (amount_krw > 0),
  currency TEXT NOT NULL DEFAULT 'KRW' CHECK (currency = 'KRW'),
  status TEXT NOT NULL CHECK (status IN ('pending_payment', 'expired_unpaid', 'paid_confirmed', 'compensating_refund', 'failed_compensated', 'cancelled')),
  payment_key TEXT,
  kek_version TEXT NOT NULL,
  wrapped_dek TEXT NOT NULL,
  buyer_summary_enc TEXT,
  pending_contact_enc TEXT,
  email_hmac TEXT,
  hmac_key_version TEXT,
  subject_email_enc TEXT,
  last_pg_status TEXT,
  contact_verified_at_ms INTEGER,
  order_session_token_hash TEXT,
  ticket_code_enc TEXT,
  ticket_id INTEGER,
  checked_in_at_ms INTEGER,
  event_start_at_ms INTEGER,
  event_end_at_ms INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL,
  confirmed_at_ms INTEGER,
  cancelled_at_ms INTEGER,
  cancel_reason TEXT,
  refund_amount_krw INTEGER,
  expires_at_ms INTEGER NOT NULL,
  purge_after_ms INTEGER,
  legal_hold INTEGER NOT NULL DEFAULT 0 CHECK (legal_hold IN (0, 1))
);
CREATE INDEX idx_ledger_status_exp ON order_contract_ledger(status, expires_at_ms);
CREATE INDEX idx_ledger_email_hmac ON order_contract_ledger(email_hmac);

CREATE TABLE payment_ledger (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  payment_key TEXT,
  event_type TEXT NOT NULL,
  amount_krw INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'KRW',
  reason_code TEXT,
  created_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  legal_hold INTEGER NOT NULL DEFAULT 0 CHECK (legal_hold IN (0, 1))
);
CREATE INDEX idx_payment_ledger_order ON payment_ledger(order_id);

CREATE TABLE dispute_records (
  dispute_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  kek_version TEXT NOT NULL,
  wrapped_dek TEXT NOT NULL,
  summary_enc TEXT NOT NULL,
  email_hmac TEXT,
  hmac_key_version TEXT,
  subject_email_enc TEXT,
  received_at_ms INTEGER NOT NULL,
  resolved_at_ms INTEGER,
  expires_at_ms INTEGER,
  legal_hold INTEGER NOT NULL DEFAULT 0 CHECK (legal_hold IN (0, 1))
);
CREATE INDEX idx_dispute_email_hmac ON dispute_records(email_hmac);

CREATE TABLE pii_tax_invoices (
  invoice_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  kek_version TEXT NOT NULL,
  wrapped_dek TEXT NOT NULL,
  corp_name_enc TEXT NOT NULL,
  biz_no_enc TEXT NOT NULL,
  tax_email_enc TEXT,
  email_hmac TEXT,
  hmac_key_version TEXT,
  subject_email_enc TEXT,
  supply_amount_krw INTEGER NOT NULL,
  vat_amount_krw INTEGER NOT NULL,
  approval_no TEXT,
  tax_filing_deadline_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  legal_hold INTEGER NOT NULL DEFAULT 0 CHECK (legal_hold IN (0, 1))
);
CREATE INDEX idx_tax_invoices_email_hmac ON pii_tax_invoices(email_hmac);

CREATE TABLE pii_access_audit (
  audit_id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id TEXT NOT NULL,
  client_ip TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('read', 'update', 'delete', 'export')),
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  purpose TEXT NOT NULL,
  accessed_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  base_expires_at_ms INTEGER NOT NULL,
  retention_years INTEGER NOT NULL,
  legal_hold INTEGER NOT NULL DEFAULT 0 CHECK (legal_hold IN (0, 1)),
  prev_hash TEXT NOT NULL,
  entry_hash TEXT NOT NULL
);

CREATE TABLE audit_chain_checkpoints (
  id TEXT PRIMARY KEY,
  next_surviving_audit_id INTEGER NOT NULL UNIQUE,
  last_deleted_entry_hash TEXT NOT NULL,
  prev_surviving_audit_id INTEGER NOT NULL DEFAULT 0,
  prev_surviving_entry_hash TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE TABLE pii_purge_log (
  purge_run_id TEXT NOT NULL,
  table_name TEXT NOT NULL,
  purged_count INTEGER NOT NULL,
  cutoff_iso TEXT NOT NULL,
  completed_at_iso TEXT NOT NULL
);

CREATE TABLE webhook_events (
  webhook_event_id TEXT PRIMARY KEY,
  order_id TEXT,
  payment_key TEXT,
  state TEXT NOT NULL,
  processed_at_ms INTEGER NOT NULL
);

CREATE TABLE ticket_sync_outbox (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL,
  op TEXT NOT NULL CHECK (op IN ('issue_ticket', 'void_ticket')),
  idempotency_key TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'done', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  UNIQUE (order_id, op)
);

CREATE TABLE refund_outbox (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  refund_idempotency_key TEXT NOT NULL UNIQUE,
  order_id TEXT NOT NULL,
  payment_key TEXT NOT NULL,
  amount_krw INTEGER NOT NULL CHECK (amount_krw > 0),
  reason_code TEXT NOT NULL,
  is_duplicate_excess INTEGER NOT NULL DEFAULT 0 CHECK (is_duplicate_excess IN (0, 1)),
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'processing', 'succeeded', 'failed_alert')),
  claim_token TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE INDEX idx_refund_outbox_order ON refund_outbox(order_id);
CREATE INDEX idx_webhook_events_order ON webhook_events(order_id);

CREATE TABLE security_alerts (
  id TEXT PRIMARY KEY,
  alert_type TEXT NOT NULL,
  order_id TEXT,
  detail_masked TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE TABLE vault_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

export const VAULT_TABLES = Object.freeze([
  'pii_reservations', 'pii_waitlist_verified', 'email_verification_pending', 'order_contract_ledger', 'payment_ledger',
  'dispute_records', 'pii_tax_invoices', 'pii_access_audit', 'audit_chain_checkpoints', 'pii_purge_log',
  'webhook_events', 'ticket_sync_outbox', 'refund_outbox', 'security_alerts', 'vault_meta',
]);

/** 봉투 암호화를 쓰는 표: 기본 키 칸과 암호문 칸. */
export const ENVELOPE_TABLES = Object.freeze({
  pii_reservations: { pk: 'order_id', columns: ['name_enc', 'email_enc', 'phone_enc'] },
  pii_waitlist_verified: { pk: 'id', columns: ['email_enc'] },
  email_verification_pending: { pk: 'id', columns: ['encrypted_payload'] },
  order_contract_ledger: { pk: 'order_id', columns: ['buyer_summary_enc', 'pending_contact_enc', 'ticket_code_enc', 'subject_email_enc'] },
  dispute_records: { pk: 'dispute_id', columns: ['summary_enc', 'subject_email_enc'] },
  pii_tax_invoices: { pk: 'invoice_id', columns: ['corp_name_enc', 'biz_no_enc', 'tax_email_enc', 'subject_email_enc'] },
});

/** 이메일 블라인드 인덱스를 쓰는 표와 원문 이메일을 꺼내는 칸(앞쪽 칸부터 찾는다, [칸, JSON 여부]). */
export const BLIND_INDEX_TABLES = Object.freeze({
  pii_reservations: { pk: 'order_id', sources: [['email_enc', false]] },
  pii_waitlist_verified: { pk: 'id', sources: [['email_enc', false]] },
  email_verification_pending: { pk: 'id', sources: [['encrypted_payload', true]] },
  // 법정 보관 기록도 키 회전 뒤 철회 · 보관 고지에서 찾을 수 있게 다시 해시한다(GB4 · CB1 · GB7)
  order_contract_ledger: { pk: 'order_id', sources: [['subject_email_enc', false], ['pending_contact_enc', true]] },
  dispute_records: { pk: 'dispute_id', sources: [['subject_email_enc', false]] },
  pii_tax_invoices: { pk: 'invoice_id', sources: [['subject_email_enc', false]] },
});

function incompatible(detail) {
  return new SecurityLockError(500, 'vault_schema_incompatible', `개인정보 금고 파일의 형식이 맞지 않아 열지 않습니다: ${detail}`);
}

/** 표 이름만이 아니라 코드가 실제로 읽고 쓰는 핵심 칸과 유일 색인까지 확인한다(GB16). */
export const REQUIRED_COLUMNS = Object.freeze({
  pii_reservations: ['order_id', 'kek_version', 'wrapped_dek', 'email_enc', 'email_hmac', 'hmac_key_version', 'event_end_at_ms', 'expires_at_ms', 'legal_hold', 'withdraw_requested_at_ms'],
  pii_waitlist_verified: ['id', 'email_enc', 'email_hmac', 'hmac_key_version', 'team_size', 'notified_at_ms', 'expires_at_ms', 'legal_hold', 'withdraw_requested_at_ms'],
  email_verification_pending: ['id', 'token_hash', 'email_hmac', 'hmac_key_version', 'purpose', 'order_id', 'encrypted_payload', 'status', 'expires_at_ms'],
  order_contract_ledger: ['order_id', 'product', 'event_id', 'team_size', 'amount_krw', 'currency', 'status', 'payment_key', 'kek_version', 'wrapped_dek', 'pending_contact_enc',
    'email_hmac', 'hmac_key_version', 'subject_email_enc', 'last_pg_status', 'contact_verified_at_ms', 'order_session_token_hash', 'ticket_code_enc', 'ticket_id',
    'checked_in_at_ms', 'event_start_at_ms', 'event_end_at_ms', 'cancelled_at_ms', 'cancel_reason', 'refund_amount_krw', 'expires_at_ms', 'purge_after_ms', 'legal_hold'],
  payment_ledger: ['id', 'order_id', 'payment_key', 'event_type', 'amount_krw', 'currency', 'expires_at_ms', 'legal_hold'],
  dispute_records: ['dispute_id', 'order_id', 'kek_version', 'wrapped_dek', 'summary_enc', 'email_hmac', 'hmac_key_version', 'subject_email_enc', 'received_at_ms', 'resolved_at_ms', 'expires_at_ms', 'legal_hold'],
  pii_tax_invoices: ['invoice_id', 'order_id', 'kek_version', 'wrapped_dek', 'biz_no_enc', 'email_hmac', 'hmac_key_version', 'subject_email_enc', 'tax_filing_deadline_ms', 'expires_at_ms', 'legal_hold'],
  pii_access_audit: ['audit_id', 'actor_id', 'client_ip', 'action', 'table_name', 'record_id', 'purpose', 'accessed_at_ms', 'expires_at_ms', 'base_expires_at_ms', 'retention_years',
    'legal_hold', 'prev_hash', 'entry_hash'],
  audit_chain_checkpoints: ['id', 'next_surviving_audit_id', 'last_deleted_entry_hash', 'prev_surviving_audit_id', 'prev_surviving_entry_hash'],
  pii_purge_log: ['purge_run_id', 'table_name', 'purged_count'],
  webhook_events: ['webhook_event_id', 'order_id', 'payment_key', 'state'],
  ticket_sync_outbox: ['seq', 'order_id', 'op', 'idempotency_key', 'state', 'attempts', 'last_error', 'updated_at_ms'],
  refund_outbox: ['seq', 'refund_idempotency_key', 'order_id', 'payment_key', 'amount_krw', 'reason_code', 'is_duplicate_excess', 'state', 'claim_token', 'attempts', 'updated_at_ms'],
  security_alerts: ['id', 'alert_type', 'order_id', 'detail_masked'],
  vault_meta: ['key', 'value'],
});

/** 스키마 점검 결과: 문제 목록(비어 있으면 정상). */
function inspectSchema(db) {
  const problems = [];
  const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
  for (const t of VAULT_TABLES) {
    if (!tables.has(t)) { problems.push(`${t} 표 없음`); continue; }
    const cols = new Map(db.prepare(`PRAGMA table_info(${t})`).all().map((c) => [c.name, c]));
    for (const c of REQUIRED_COLUMNS[t] ?? []) if (!cols.has(c)) problems.push(`${t}.${c} 칸 없음`);
    if (t === 'dispute_records' && cols.has('expires_at_ms') && Number(cols.get('expires_at_ms').notnull) === 1) problems.push('dispute_records.expires_at_ms NULL 불가');
  }
  const hasUnique = (table, cols) => db.prepare(`PRAGMA index_list(${table})`).all().filter((i) => Number(i.unique) === 1)
    .some((i) => db.prepare(`PRAGMA index_info("${String(i.name).replace(/"/g, '""')}")`).all().map((x) => x.name).join(',') === cols);
  if (tables.has('ticket_sync_outbox') && !hasUnique('ticket_sync_outbox', 'order_id,op')) problems.push('ticket_sync_outbox UNIQUE(order_id, op) 없음');
  if (tables.has('refund_outbox') && !hasUnique('refund_outbox', 'refund_idempotency_key')) problems.push('refund_outbox UNIQUE(refund_idempotency_key) 없음');
  return problems;
}

function prepareSchema(db) {
  const ver = Number(db.prepare('PRAGMA user_version').get().user_version);
  const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
  tables.delete('sqlite_sequence');
  if (ver === 0 && tables.size === 0) return 'fresh';
  if (ver !== VAULT_SCHEMA_VERSION) throw incompatible(`user_version ${ver}`);
  const problems = inspectSchema(db);
  if (problems.length > 0) throw incompatible(problems.slice(0, 5).join(', '));
  return 'existing';
}

const IP_RE = /^[0-9A-Fa-f:.]{2,45}$/;
const ACTOR_RE = /^[A-Za-z0-9._:@-]{1,64}$/;
const AUDIT_ACTIONS = new Set(['read', 'update', 'delete', 'export']);
const PURPOSE_RE = /^[A-Za-z0-9._:-]{1,64}$/;
const SAFE_RECORD_ID_RE = /^[A-Za-z0-9._:-]{1,96}$/;
// 레코드 번호 자리에 들어오면 안 되는 평문 개인정보 모양(전화 · 이메일 · 주민번호 · 사업자번호 · 카드번호)
const PII_IN_RECORD_ID_RE = [/01\d[-\s.]?\d{3,4}[-\s.]?\d{4}/, /@/, /\d{6}[-\s]?[1-8]\d{6}/, /\d{3}-\d{2}-\d{5}/, /(?:\d[-\s]?){13,19}/];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 표준 UUID는 숫자가 길게 이어져도 카드번호로 보지 않는다(CB5). */
export const looksLikePii = (s) => !UUID_RE.test(String(s)) && PII_IN_RECORD_ID_RE.some((re) => re.test(String(s)));

/** 접속 주체 역할(최소 권한). 개인정보 복호화는 ops_admin만 할 수 있다. */
export const ALLOWED_ROLES = Object.freeze(['ops_admin', 'checkin_staff', 'system_worker', 'subject']);
const DECRYPT_ROLE = 'ops_admin';

/** 감사 기록의 레코드 번호: 안전한 형식이면서 개인정보 모양이 없을 때만 그대로, 아니면 sha256 해시로 남긴다. */
export function auditRecordRef(recordId) {
  const s = String(recordId);
  if (SAFE_RECORD_ID_RE.test(s) && !looksLikePii(s)) return s;
  return `sha256:${sha256Hex(s).slice(0, 24)}`;
}

/** 개인정보 복호화 API의 접속기록 필수 인자(GB1 · CB10). 빈 값 · unknown · unspecified는 받지 않는다. */
export function assertDecryptAccess({ actorId, actorRole, clientIp, purpose } = {}) {
  if (typeof actorId !== 'string' || !ACTOR_RE.test(actorId) || actorId === 'unknown') {
    throw new SecurityLockError(400, 'audit_actor_required', '조회한 사람을 알 수 없어 열지 않습니다.');
  }
  if (typeof actorRole !== 'string' || !ALLOWED_ROLES.includes(actorRole)) {
    throw new SecurityLockError(403, 'forbidden_role', '이 역할로는 개인정보를 열 수 없습니다.');
  }
  if (actorRole !== DECRYPT_ROLE) throw new SecurityLockError(403, 'forbidden_role', '운영 관리자만 개인정보를 열 수 있습니다.');
  if (typeof clientIp !== 'string' || !IP_RE.test(clientIp)) {
    throw new SecurityLockError(400, 'audit_client_ip_required', '접속 위치를 확인할 수 없어 열지 않습니다.');
  }
  if (typeof purpose !== 'string' || !PURPOSE_RE.test(purpose) || purpose === 'unspecified') {
    throw new SecurityLockError(400, 'audit_purpose_required', '조회 목적이 필요합니다.');
  }
}

/** 해시 입력에 쓴 시점의 만료일(base_expires_at_ms)과 보존 연수까지 넣어 만료일 무단 변경을 잡는다(GB9). */
function auditEntryHash(prevHash, row) {
  const canonical = JSON.stringify([
    row.audit_id, row.actor_id, row.client_ip, row.action, row.table_name, row.record_id, row.purpose, Number(row.accessed_at_ms),
    Number(row.base_expires_at_ms), Number(row.retention_years),
  ]);
  return sha256Hex(`${prevHash}|${canonical}`);
}

// ───────────── 금고 열기 ─────────────

export const VACUUM_INTERVAL_MS = 7 * DAY_MS;
export const LEGAL_HOLD_RELEASE_NOTE = '안전 사고·분쟁 소명 완료 후 잠금 해제 시 파기';
/** 확정된 계약 · 결제 기록이 있는 원장 상태(철회 시 법정 보관 고지 대상) */
const CONTRACT_STATUSES = ['paid_confirmed', 'compensating_refund', 'failed_compensated', 'cancelled'];
/** PG가 「결제 없음」을 명시적으로 말하는 상태(결제 키가 없을 때만 미결제로 본다) */
const EXPLICIT_UNPAID_STATUSES = ['NOT_FOUND', 'ABORTED', 'EXPIRED'];
export const PG_LOOKUP_TIMEOUT_MS = 5000;

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('PG 조회 시간 초과'), { code: 'pg_timeout' })), ms);
    timer.unref?.();
  });
  return Promise.race([Promise.resolve(promise), timeout]).finally(() => clearTimeout(timer));
}

/**
 * @param {{ dataFile?: string|null, crypto: ReturnType<import('./envelope-crypto.mjs').createEnvelopeCrypto>, now?: () => number,
 *   auditRetentionBaseYears?: number, highVolumeSubjectThreshold?: number }} options
 */
export function openPiiVault({
  dataFile = null, crypto, now = () => Date.now(), auditRetentionBaseYears = 1, highVolumeSubjectThreshold = 50_000, operatorAuth = null,
} = {}) {
  if (!crypto || typeof crypto.generateDek !== 'function') throw new SecurityLockError(500, 'crypto_required', '봉투 암호화 객체가 필요합니다.');
  if (!Number.isSafeInteger(auditRetentionBaseYears) || auditRetentionBaseYears < 1) throw new SecurityLockError(500, 'invalid_audit_retention', '감사 기록 보존 연수가 올바르지 않습니다.');
  // 운영자 세션 증표: 주입이 없으면 HMAC 현재 키에서 이끈 하위 키로 만든다(같은 키를 쓰는 다른 프로세스도 같은 증표를 검증)
  const sessions = operatorAuth ?? createOperatorSessionAuthority({ secret: crypto.deriveSubkey('operator-session'), now });
  let location = ':memory:';
  if (dataFile) {
    location = dataFile;
    mkdirSync(path.dirname(location), { recursive: true });
  }
  const db = new DatabaseSync(location);
  let schemaState;
  try {
    db.exec('PRAGMA busy_timeout = 0;');
    const state = prepareSchema(db); // 맞지 않는 파일이면 WAL 전환 전에 멈춰 1바이트도 바꾸지 않는다
    schemaState = state;
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA secure_delete = ON;');
    db.exec('PRAGMA foreign_keys = ON;');
    // WAL + FULL: 커밋마다 WAL을 디스크에 맞춰 전원 장애에도 커밋한 파기 · 감사 기록을 잃지 않는다(CB9)
    db.exec('PRAGMA synchronous = FULL;');
    if (state === 'fresh') {
      inTransaction(db, 'BEGIN IMMEDIATE', () => {
        db.exec(SCHEMA_SQL);
        const ins = db.prepare('INSERT INTO vault_meta (key, value) VALUES (?, ?)');
        ins.run('audit_retention_years', String(auditRetentionBaseYears));
        ins.run('cumulative_subject_count', '0');
        ins.run('audit_head_hash', GENESIS_HASH);
        ins.run('audit_head_id', '0');
        db.exec(`PRAGMA user_version = ${VAULT_SCHEMA_VERSION};`);
      });
    }
  } catch (error) {
    if (db.isOpen) db.close();
    throw error;
  }

  const metaGet = (key) => db.prepare('SELECT value FROM vault_meta WHERE key = ?').get(key)?.value ?? null;
  const metaSet = (key, value) => db.prepare('INSERT INTO vault_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));

  /** 동기 트랜잭션. 바깥에서 이미 트랜잭션 중이면 그대로 이어서 실행한다. 비동기 콜백은 받지 않는다. */
  function txSync(fn, mode = 'BEGIN IMMEDIATE') {
    if (isAsyncFn(fn)) throw asyncRejected();
    if (db.isTransaction) {
      const result = fn();
      if (isThenable(result)) throw new TypeError('inTransaction callback must be synchronous');
      return result;
    }
    return inTransaction(db, mode, fn);
  }
  const tx = (fn, mode) => withBusyRetry(() => txSync(fn, mode));

  // ───── 봉투 도우미 ─────
  function newEnvelope(tableName, recordId) {
    const dek = crypto.generateDek();
    return { dek, kekVersion: crypto.kekCurrentVersion, wrappedDek: crypto.wrapDek(dek, { tableName, recordId }) };
  }
  function openEnvelope(tableName, recordId, row) {
    return crypto.unwrapDek(row.wrapped_dek, { tableName, recordId: String(recordId), kekVersion: row.kek_version });
  }
  const enc = (dek, tableName, recordId, columnName, value) => (value === null || value === undefined
    ? null
    : crypto.encryptField(dek, typeof value === 'string' ? value : JSON.stringify(value), { tableName, recordId: String(recordId), columnName }));
  const dec = (dek, tableName, recordId, columnName, blob) => (blob === null || blob === undefined
    ? null
    : crypto.decryptField(dek, blob, { tableName, recordId: String(recordId), columnName }));

  // ───── 감사 해시 체인 ─────
  const retentionYears = () => Number(metaGet('audit_retention_years') ?? auditRetentionBaseYears);

  function recordAuditSync({ actorId, clientIp, action, tableName, recordId, purpose }) {
    if (!AUDIT_ACTIONS.has(action)) throw new SecurityLockError(500, 'invalid_audit_action', '감사 동작 값이 올바르지 않습니다.');
    if (typeof tableName !== 'string' || !VAULT_TABLES.includes(tableName)) {
      throw new SecurityLockError(400, 'invalid_audit_table', '감사 대상 표 이름이 금고 표 목록에 없습니다.');
    }
    // 조회자 · 목적 칸에도 전화 · 이메일 같은 개인정보 평문을 남기지 않는다(GB14)
    if ((typeof actorId === 'string' && looksLikePii(actorId)) || (typeof purpose === 'string' && looksLikePii(purpose))) {
      throw new SecurityLockError(400, 'audit_field_pii', '감사 기록의 조회자 · 목적 칸에는 개인정보를 적을 수 없습니다.');
    }
    const row = {
      actor_id: typeof actorId === 'string' && ACTOR_RE.test(actorId) ? actorId : 'unknown',
      client_ip: typeof clientIp === 'string' && IP_RE.test(clientIp) ? clientIp : 'unknown',
      action,
      table_name: tableName,
      // 레코드 번호 자리에도 전화 · 이메일 · 주민번호 같은 평문이 들어가지 않게 해시로 바꾼다
      record_id: auditRecordRef(recordId),
      purpose: typeof purpose === 'string' && PURPOSE_RE.test(purpose) ? purpose : 'unspecified',
      accessed_at_ms: now(),
    };
    return txSync(() => {
      const prevHash = metaGet('audit_head_hash') ?? GENESIS_HASH;
      const years = retentionYears();
      const expires = addYearsMs(row.accessed_at_ms, years);
      const info = db.prepare(`INSERT INTO pii_access_audit (actor_id, client_ip, action, table_name, record_id, purpose, accessed_at_ms, expires_at_ms, base_expires_at_ms, retention_years,
        legal_hold, prev_hash, entry_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, '')`)
        .run(row.actor_id, row.client_ip, row.action, row.table_name, row.record_id, row.purpose, row.accessed_at_ms, expires, expires, years, prevHash);
      const auditId = Number(info.lastInsertRowid);
      const entryHash = auditEntryHash(prevHash, { ...row, audit_id: auditId, base_expires_at_ms: expires, retention_years: years });
      db.prepare('UPDATE pii_access_audit SET entry_hash = ? WHERE audit_id = ?').run(entryHash, auditId);
      metaSet('audit_head_hash', entryHash);
      metaSet('audit_head_id', auditId);
      return { auditId, entryHash, prevHash, expiresAtMs: expires };
    });
  }

  /** 감사 행의 정상 만료일: 쓸 때의 만료일에, 그 뒤 보존 연수가 늘어난 만큼만 더한다. */
  const expectedAuditExpiry = (r, years = retentionYears()) => {
    const rowYears = Number(r.retention_years);
    return years > rowYears ? addYearsMs(Number(r.base_expires_at_ms), years - rowYears) : Number(r.base_expires_at_ms);
  };

  function verifyAuditChainSync() {
    const rows = db.prepare('SELECT * FROM pii_access_audit ORDER BY audit_id ASC').all();
    const ids = new Set(rows.map((r) => Number(r.audit_id)));
    const cps = new Map(db.prepare(`SELECT next_surviving_audit_id AS n, last_deleted_entry_hash AS h, prev_surviving_audit_id AS p, prev_surviving_entry_hash AS ph
      FROM audit_chain_checkpoints`).all().map((r) => [Number(r.n), r]));
    const years = retentionYears();
    const errors = [];
    let prev = null;
    let checkpointsUsed = 0;
    // 체크포인트가 기억하는 「끊긴 구간 앞의 생존 행」이 지금도 그대로 있는지 양끝을 맞춘다(GB10)
    const prevProblem = (cp, before) => {
      const expectedId = before ? Number(before.audit_id) : 0;
      const expectedHash = before ? before.entry_hash : GENESIS_HASH;
      if (Number(cp.p) === expectedId && cp.ph === expectedHash) return null;
      if (Number(cp.p) > 0 && !ids.has(Number(cp.p))) return 'checkpoint_prev_missing';
      return 'checkpoint_prev_mismatch';
    };
    for (const r of rows) {
      const id = Number(r.audit_id);
      const contiguous = prev ? id === Number(prev.audit_id) + 1 : id === 1;
      const expectedPrev = prev ? prev.entry_hash : GENESIS_HASH;
      if (contiguous) {
        if (r.prev_hash !== expectedPrev) errors.push({ auditId: id, problem: 'prev_hash_mismatch' });
      } else {
        // 앞쪽 행이 지워진 자리: 체크포인트가 마지막으로 지운 행의 해시와 그 앞 생존 행을 정확히 이어야 한다
        const cp = cps.get(id);
        if (cp === undefined) errors.push({ auditId: id, problem: 'gap_without_checkpoint' });
        else if (cp.h !== r.prev_hash) errors.push({ auditId: id, problem: 'checkpoint_hash_mismatch' });
        else {
          const problem = prevProblem(cp, prev);
          if (problem) errors.push({ auditId: id, problem }); else checkpointsUsed += 1;
        }
      }
      if (auditEntryHash(r.prev_hash, r) !== r.entry_hash) errors.push({ auditId: id, problem: 'entry_hash_mismatch' });
      if (Number(r.expires_at_ms) !== expectedAuditExpiry(r, years)) errors.push({ auditId: id, problem: 'expires_at_mismatch' });
      prev = r;
    }
    // 머리(마지막으로 쓴 행)와 대조: 꼬리 행을 체크포인트 없이 지우거나 통째로 지운 것을 잡는다
    const headHash = metaGet('audit_head_hash') ?? GENESIS_HASH;
    const headId = Number(metaGet('audit_head_id') ?? 0);
    const tailCheck = () => {
      const cp = cps.get(headId + 1);
      if (!cp || cp.h !== headHash) { errors.push({ auditId: headId, problem: 'tail_truncated' }); return; }
      const problem = prevProblem(cp, prev);
      if (problem) errors.push({ auditId: headId, problem }); else checkpointsUsed += 1;
    };
    if (!Number.isSafeInteger(headId) || headId < 0) {
      errors.push({ auditId: null, problem: 'head_invalid' });
    } else if (headId === 0) {
      if (rows.length > 0 || headHash !== GENESIS_HASH) errors.push({ auditId: prev ? Number(prev.audit_id) : null, problem: 'head_missing' });
    } else if (!prev) {
      tailCheck();
    } else {
      const lastId = Number(prev.audit_id);
      if (lastId === headId) {
        if (prev.entry_hash !== headHash) errors.push({ auditId: headId, problem: 'head_hash_mismatch' });
      } else if (lastId < headId) {
        tailCheck();
      } else {
        errors.push({ auditId: lastId, problem: 'head_behind' });
      }
    }
    return { ok: errors.length === 0, checkedRows: rows.length, checkpointsUsed, errors };
  }

  /** 만료 감사 행을 지우며, 끊기는 연속 구간마다(마지막 생존 행까지 지운 꼬리 포함) 체크포인트를 남긴다. 트랜잭션 안에서 부른다. */
  function deleteAuditRowsWithCheckpoints(cutoffMs) {
    const all = db.prepare('SELECT audit_id, entry_hash, expires_at_ms, legal_hold FROM pii_access_audit ORDER BY audit_id ASC').all();
    const seq = Number(db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'pii_access_audit'").get()?.seq ?? 0);
    const del = db.prepare('DELETE FROM pii_access_audit WHERE audit_id = ?');
    const cp = db.prepare(`INSERT INTO audit_chain_checkpoints (id, next_surviving_audit_id, last_deleted_entry_hash, prev_surviving_audit_id, prev_surviving_entry_hash, created_at_ms)
      VALUES (?, ?, ?, 0, ?, ?)
      ON CONFLICT(next_surviving_audit_id) DO UPDATE SET last_deleted_entry_hash = excluded.last_deleted_entry_hash, created_at_ms = excluded.created_at_ms`);
    let deleted = 0;
    let checkpoints = 0;
    const doomedRow = (r) => r && Number(r.legal_hold) === 0 && Number(r.expires_at_ms) <= cutoffMs;
    for (let i = 0; i < all.length; i += 1) {
      const r = all[i];
      if (!doomedRow(r)) continue;
      del.run(r.audit_id);
      deleted += 1;
      const next = all[i + 1];
      if (doomedRow(next)) continue;
      const lastId = Number(r.audit_id);
      if (!next || Number(next.audit_id) === lastId + 1) {
        // 다음 생존 행(또는 꼬리 끝 = 지운 마지막 번호 + 1) 앞에 체크포인트
        cp.run(randomUUID(), lastId + 1, r.entry_hash, GENESIS_HASH, now()); checkpoints += 1;
      }
      // 다음 살아 있는 행과 번호가 떨어져 있으면 그 사이는 이미 예전에 지워졌고, 그때 남긴 체크포인트가 그대로 맞다
    }
    // 쓸모가 없어진 체크포인트(가리키는 행이 이미 지워진 것)는 정리한다. 머리 다음 번호를 가리키는 종단 체크포인트는 남긴다.
    db.prepare(`DELETE FROM audit_chain_checkpoints WHERE next_surviving_audit_id <= ?
      AND next_surviving_audit_id NOT IN (SELECT audit_id FROM pii_access_audit)`).run(seq);
    // 남은 체크포인트마다 「끊긴 구간 앞의 생존 행」을 지금 상태로 다시 적는다(앞쪽 보존 행이 나중에 무단 삭제되면 검증이 잡는다)
    const survivors = db.prepare('SELECT audit_id, entry_hash FROM pii_access_audit ORDER BY audit_id ASC').all();
    const updPrev = db.prepare('UPDATE audit_chain_checkpoints SET prev_surviving_audit_id = ?, prev_surviving_entry_hash = ? WHERE next_surviving_audit_id = ?');
    for (const c of db.prepare('SELECT next_surviving_audit_id AS n FROM audit_chain_checkpoints').all()) {
      let before = null;
      for (const r of survivors) { if (Number(r.audit_id) < Number(c.n)) before = r; else break; }
      updPrev.run(before ? Number(before.audit_id) : 0, before ? before.entry_hash : GENESIS_HASH, c.n);
    }
    return { deleted, checkpoints };
  }

  // ───── 정보주체 수 · 보존 기간 승격 ─────
  function incrementSubjectCountSync(by = 1) {
    const next = Number(metaGet('cumulative_subject_count') ?? 0) + by;
    metaSet('cumulative_subject_count', next);
    return next;
  }

  /** 보존 연수를 올리고(내리지는 않는다) 남은 감사 행의 만료일을 쓴 시점 기준으로 다시 맞춘다. */
  function raiseAuditRetentionSync(newYears) {
    const years = retentionYears();
    if (newYears <= years) return { raised: false, retentionYears: years, extendedRows: 0 };
    return txSync(() => {
      metaSet('audit_retention_years', newYears);
      const rows = db.prepare('SELECT audit_id, base_expires_at_ms, retention_years FROM pii_access_audit').all();
      const upd = db.prepare('UPDATE pii_access_audit SET expires_at_ms = ? WHERE audit_id = ?');
      for (const r of rows) upd.run(expectedAuditExpiry(r, newYears), r.audit_id);
      return { raised: true, retentionYears: newYears, extendedRows: rows.length };
    });
  }

  function checkAndPromoteAuditRetentionSync(subjectCountOverride) {
    const count = subjectCountOverride ?? Number(metaGet('cumulative_subject_count') ?? 0);
    const years = retentionYears();
    if (count < highVolumeSubjectThreshold || years >= 2) return { promoted: false, retentionYears: years, subjectCount: count, extendedRows: 0 };
    const r = raiseAuditRetentionSync(2);
    return { promoted: r.raised, retentionYears: r.retentionYears, subjectCount: count, extendedRows: r.extendedRows };
  }

  // ───── 경보 ─────
  function recordSecurityAlertSync(alertType, orderId, detail) {
    const id = randomUUID();
    const masked = JSON.stringify(maskSensitive(detail ?? {})).slice(0, 2000);
    db.prepare('INSERT INTO security_alerts (id, alert_type, order_id, detail_masked, created_at_ms) VALUES (?, ?, ?, ?, ?)').run(id, alertType, orderId ?? null, masked, now());
    return id;
  }

  // ───── 취소 · 환불 확정 뒤 보존 기간 ─────
  /** 계약 기록은 확정 시점부터 5년, 예매 연락처는 행사 종료 + 30일과 지금 + 30일 중 이른 날로 줄인다. 트랜잭션 안에서 부른다. */
  function applyCancellationRetentionSync(orderId, t = now()) {
    db.prepare('UPDATE order_contract_ledger SET expires_at_ms = ? WHERE order_id = ?').run(addYearsMs(t, 5), orderId);
    db.prepare('UPDATE pii_reservations SET expires_at_ms = MIN(event_end_at_ms + ?, ?) WHERE order_id = ?').run(RESERVATION_AFTER_EVENT_MS, t + RESERVATION_AFTER_EVENT_MS, orderId);
  }

  // ───── 보상 취소(결제 · 발권 장애 공통) ─────
  /**
   * 원장을 compensating_refund로 옮기고 환불 outbox, (발권 이력이 있으면) void_ticket을 같은 트랜잭션에 남긴다.
   * 원장 전이가 정확히 1행이 아니면 outbox를 하나도 만들지 않는다. 트랜잭션 안에서 부른다.
   */
  function compensateOrderSync({ orderId, paymentKey, amountKrw, reasonCode }) {
    const t = now();
    const none = { transitioned: false, ledgerChanged: false, refundQueued: false, voidQueued: false };
    if (typeof paymentKey !== 'string' || paymentKey.length === 0 || !Number.isSafeInteger(amountKrw) || amountKrw <= 0) {
      recordSecurityAlertSync('compensation_input_invalid', orderId, {
        reasonCode, amountValid: Number.isSafeInteger(amountKrw) && amountKrw > 0, paymentKeyPresent: typeof paymentKey === 'string' && paymentKey.length > 0,
      });
      return { ...none, invalidInput: true };
    }
    const changed = Number(db.prepare(`UPDATE order_contract_ledger SET status = 'compensating_refund', payment_key = COALESCE(payment_key, ?),
      pending_contact_enc = NULL, cancel_reason = ?, refund_amount_krw = ?
      WHERE order_id = ? AND status IN ('pending_payment', 'expired_unpaid', 'paid_confirmed') AND (payment_key IS NULL OR payment_key = ?)`)
      .run(paymentKey, reasonCode, amountKrw, orderId, paymentKey).changes);
    if (changed !== 1) return none;
    const refundQueued = Number(db.prepare(`INSERT INTO refund_outbox (refund_idempotency_key, order_id, payment_key, amount_krw, reason_code, is_duplicate_excess, state, attempts, created_at_ms, updated_at_ms)
      VALUES (?, ?, ?, ?, ?, 0, 'pending', 0, ?, ?) ON CONFLICT(refund_idempotency_key) DO NOTHING`)
      .run(`refund:comp:${orderId}:${paymentKey}`, orderId, paymentKey, amountKrw, `comp:${reasonCode}`, t, t).changes) === 1;
    const issued = db.prepare("SELECT 1 FROM ticket_sync_outbox WHERE order_id = ? AND op = 'issue_ticket'").get(orderId);
    let voidQueued = false;
    if (issued) {
      voidQueued = Number(db.prepare(`INSERT INTO ticket_sync_outbox (order_id, op, idempotency_key, payload_json, state, attempts, created_at_ms, updated_at_ms)
        VALUES (?, 'void_ticket', ?, '{}', 'pending', 0, ?, ?) ON CONFLICT(order_id, op) DO NOTHING`).run(orderId, `pg-order-void:${orderId}`, t, t).changes) === 1;
    }
    recordSecurityAlertSync('compensating_refund', orderId, { reasonCode, amountKrw });
    return { transitioned: true, ledgerChanged: true, refundQueued, voidQueued };
  }

  // ───── 키 회전 배치 ─────
  function rewrapTableDeksSync(tableName) {
    const spec = ENVELOPE_TABLES[tableName];
    if (!spec) throw new SecurityLockError(400, 'invalid_table', '봉투 암호화 표가 아닙니다.');
    return txSync(() => {
      const rows = db.prepare(`SELECT ${spec.pk} AS pk, kek_version, wrapped_dek FROM ${tableName} WHERE kek_version != ?`).all(crypto.kekCurrentVersion);
      const upd = db.prepare(`UPDATE ${tableName} SET wrapped_dek = ?, kek_version = ? WHERE ${spec.pk} = ? AND kek_version = ?`);
      let rewrapped = 0;
      for (const r of rows) {
        const out = crypto.rewrapDek(r.wrapped_dek, { tableName, recordId: String(r.pk), fromKekVersion: r.kek_version });
        rewrapped += Number(upd.run(out.wrappedDek, out.kekVersion, r.pk, r.kek_version).changes);
      }
      return { tableName, rewrapped };
    });
  }

  function rehashTableBlindIndexesSync(tableName) {
    const spec = BLIND_INDEX_TABLES[tableName];
    if (!spec) throw new SecurityLockError(400, 'invalid_table', '블라인드 인덱스 표가 아닙니다.');
    return txSync(() => {
      const rows = db.prepare(`SELECT * FROM ${tableName} WHERE hmac_key_version IS NOT NULL AND hmac_key_version != ?`).all(crypto.hmacCurrentVersion);
      const upd = db.prepare(`UPDATE ${tableName} SET email_hmac = ?, hmac_key_version = ? WHERE ${spec.pk} = ?`);
      let rehashed = 0;
      let skippedNoSource = 0;
      for (const r of rows) {
        const pk = String(r[spec.pk]);
        const dek = openEnvelope(tableName, pk, r);
        try {
          let email = null;
          for (const [column, json] of spec.sources) {
            const raw = dec(dek, tableName, pk, column, r[column]);
            if (raw === null) continue;
            email = json ? JSON.parse(raw).email ?? null : raw;
            if (typeof email === 'string' && email.length > 0) break;
          }
          if (typeof email !== 'string' || email.length === 0) { skippedNoSource += 1; continue; }
          const bi = crypto.computeBlindIndex(email);
          rehashed += Number(upd.run(bi.hash, bi.version, r[spec.pk]).changes);
        } finally {
          dek.fill(0);
        }
      }
      return skippedNoSource > 0 ? { tableName, rehashed, skippedNoSource } : { tableName, rehashed };
    });
  }

  // ───── 파기 ─────
  function writePurgeLog(runId, tableName, count, cutoffMs) {
    db.prepare('INSERT INTO pii_purge_log (purge_run_id, table_name, purged_count, cutoff_iso, completed_at_iso) VALUES (?, ?, ?, ?, ?)')
      .run(runId, tableName, count, new Date(cutoffMs).toISOString(), new Date(now()).toISOString());
  }

  /** 경량 정리 1단계(DB만): 만료 이메일 대기 행 삭제, 1시간 지난 미결제 주문은 expired_unpaid로 옮겨 24시간 유예. 트랜잭션 안에서 부른다. */
  function lightweightFirstPhaseSync(runId, t) {
    const pending = Number(db.prepare('DELETE FROM email_verification_pending WHERE expires_at_ms <= ?').run(t).changes);
    // 연락처 임시 암호문은 바로 비운다
    const expired = Number(db.prepare(`UPDATE order_contract_ledger SET status = 'expired_unpaid', purge_after_ms = ?, pending_contact_enc = NULL, subject_email_enc = NULL,
      contact_verified_at_ms = NULL WHERE status = 'pending_payment' AND legal_hold = 0 AND expires_at_ms <= ?`).run(t + UNPAID_GRACE_MS, t).changes);
    writePurgeLog(runId, 'email_verification_pending', pending, t);
    return { pending, expired };
  }

  let lightweightRunning = false;

  /**
   * 5분 경량 정리. 유예가 지난 미결제 주문은 PG가 「결제 없음」을 분명히 말할 때만 지운다(Fail-Closed).
   * PG 어댑터가 없거나, 조회가 실패 · 시간 초과(404 포함)거나, 빈 응답 · 알 수 없는 상태면 지우지 않고 다음 회차로 미룬다.
   */
  async function runLightweightPurge({ pgAdapter = null, pgTimeoutMs = PG_LOOKUP_TIMEOUT_MS } = {}) {
    // 같은 금고에서 겹쳐 돌지 않게 한다(GB18)
    if (lightweightRunning) return { skipped: true, reason: 'already_running', deletedPendingEmails: 0, expiredUnpaidTransitions: 0, deletedUnpaidOrders: 0, deferred: 0 };
    lightweightRunning = true;
    try {
      return await runLightweightPurgeOnce({ pgAdapter, pgTimeoutMs });
    } finally {
      lightweightRunning = false;
    }
  }

  async function runLightweightPurgeOnce({ pgAdapter, pgTimeoutMs }) {
    const runId = randomUUID();
    const t = now();
    const first = await tx(() => lightweightFirstPhaseSync(runId, t));

    const candidates = db.prepare(`SELECT order_id, amount_krw, last_pg_status FROM order_contract_ledger
      WHERE status = 'expired_unpaid' AND legal_hold = 0 AND purge_after_ms <= ?`).all(t);
    let deleted = 0;
    let compensated = 0;
    let retainedCancelled = 0;
    let deferred = 0;
    let ownershipMismatches = 0;
    // 주문 삭제 · 동반 기록 삭제 · 파기 증적을 한 트랜잭션에 원자적으로 남긴다(CB2 · CB4)
    const deleteUnpaid = (orderId) => tx(() => {
      const n = Number(db.prepare(`DELETE FROM order_contract_ledger WHERE order_id = ? AND status = 'expired_unpaid' AND legal_hold = 0 AND purge_after_ms <= ?`).run(orderId, t).changes);
      if (n !== 1) return 0;
      db.prepare('DELETE FROM webhook_events WHERE order_id = ?').run(orderId);
      db.prepare('DELETE FROM email_verification_pending WHERE order_id = ?').run(orderId);
      writePurgeLog(runId, 'order_contract_ledger:expired_unpaid', 1, t);
      return 1;
    });
    const notePg = (orderId, status) => tx(() => db.prepare('UPDATE order_contract_ledger SET last_pg_status = ? WHERE order_id = ?').run(status, orderId));
    const intOk = (v) => Number.isSafeInteger(v);

    for (const c of candidates) {
      if (!pgAdapter) { deferred += 1; continue; }
      if (pgAdapter.isPrelaunchStub === true) {
        // 출시 전 잠금 스텁은 실거래가 불가능하다. 다만 실제 PG에 조회한 적이 있는 주문은 스텁 판단으로 지우지 않는다.
        if (c.last_pg_status === null || c.last_pg_status === undefined) deleted += await deleteUnpaid(c.order_id);
        else deferred += 1;
        continue;
      }
      let payment;
      try {
        payment = await withTimeout(pgAdapter.getPayment({ orderId: c.order_id }), pgTimeoutMs);
      } catch {
        // 404 · 망 오류 · 시간 초과는 「결제 없음」의 증거가 아니다
        await notePg(c.order_id, 'lookup_failed');
        deferred += 1;
        continue;
      }
      if (payment === null || payment === undefined || typeof payment !== 'object') {
        await notePg(c.order_id, 'no_answer');
        deferred += 1;
        continue;
      }
      if (payment.orderId !== c.order_id) {
        // 다른 주문의 결제가 돌아왔다: 절대 보상 취소 · 키 바인딩을 하지 않고 경보만 남긴다
        await notePg(c.order_id, 'ownership_mismatch');
        await tx(() => recordSecurityAlertSync('purge_order_ownership_mismatch', c.order_id, { pgOrderId: String(payment?.orderId ?? '').slice(0, 48) }));
        ownershipMismatches += 1;
        deferred += 1;
        continue;
      }
      const status = typeof payment.status === 'string' ? payment.status.slice(0, 32) : 'invalid';
      await notePg(c.order_id, status);
      const hasKey = typeof payment.paymentKey === 'string' && payment.paymentKey.length > 0;
      if (status === 'DONE' || status === 'PARTIAL_CANCELED') {
        // 뒤늦게 승인된 거래: 지우지 않고 남은 잔액만 보상 취소로 넘긴다. 잔액을 믿을 수 없으면 추정하지 않고 보류(GB3)
        const balance = status === 'PARTIAL_CANCELED'
          ? (intOk(payment.balanceAmountKrw) && payment.balanceAmountKrw > 0 && intOk(payment.amountKrw) && payment.balanceAmountKrw < payment.amountKrw ? payment.balanceAmountKrw : null)
          : (payment.balanceAmountKrw === undefined ? payment.amountKrw : payment.balanceAmountKrw);
        if (!intOk(balance) || balance <= 0) {
          await tx(() => recordSecurityAlertSync('pg_balance_invalid', c.order_id, { status }));
          deferred += 1;
          continue;
        }
        const comp = await tx(() => compensateOrderSync({ orderId: c.order_id, paymentKey: payment.paymentKey, amountKrw: balance, reasonCode: 'late_approval_after_expiry' }));
        if (comp.transitioned) compensated += 1; else deferred += 1;
        continue;
      }
      if (status === 'CANCELED') {
        // 승인 뒤 취소된 결제는 「미결제」가 아니다: 결제 기록이 있으므로 5년 법정 보관 계약으로 옮긴다(GB1 · GB2)
        if (!hasKey || (payment.balanceAmountKrw !== undefined && payment.balanceAmountKrw !== 0)) {
          await tx(() => recordSecurityAlertSync('pg_balance_invalid', c.order_id, { status }));
          deferred += 1;
          continue;
        }
        const moved = await tx(() => {
          const n = Number(db.prepare(`UPDATE order_contract_ledger SET status = 'cancelled', payment_key = COALESCE(payment_key, ?), cancelled_at_ms = ?, cancel_reason = 'pg_canceled_before_purge',
            refund_amount_krw = ?, expires_at_ms = ?, purge_after_ms = NULL WHERE order_id = ? AND status = 'expired_unpaid' AND legal_hold = 0 AND (payment_key IS NULL OR payment_key = ?)`)
            .run(payment.paymentKey, t, intOk(payment.amountKrw) ? payment.amountKrw : null, addYearsMs(t, 5), c.order_id, payment.paymentKey).changes);
          if (n !== 1) return false;
          db.prepare(`INSERT INTO payment_ledger (id, order_id, payment_key, event_type, amount_krw, currency, reason_code, created_at_ms, expires_at_ms, legal_hold)
            VALUES (?, ?, ?, 'pg_canceled_retained', ?, ?, 'CANCELED', ?, ?, 0)`).run(randomUUID(), c.order_id, payment.paymentKey, intOk(payment.amountKrw) ? payment.amountKrw : 0,
            typeof payment.currency === 'string' ? payment.currency.slice(0, 3) : 'KRW', t, addYearsMs(t, 5));
          return true;
        });
        if (moved) retainedCancelled += 1; else deferred += 1;
        continue;
      }
      if (EXPLICIT_UNPAID_STATUSES.includes(status) && !hasKey) {
        deleted += await deleteUnpaid(c.order_id);
        continue;
      }
      deferred += 1;
    }
    lastLightweightRunAt = now();
    return {
      purgeRunId: runId, deletedPendingEmails: first.pending, expiredUnpaidTransitions: first.expired, deletedUnpaidOrders: deleted, compensatedLateApprovals: compensated,
      retainedCancelledOrders: retainedCancelled, deferred, ownershipMismatches,
    };
  }

  /** 일일 파기 본체(동기 · 한 트랜잭션). */
  function purgeExpiredCoreSync(runId, t) {
    return txSync(() => {
      const counts = {};
      const run = (table, sql, ...args) => {
        const n = Number(db.prepare(sql).run(...args).changes);
        counts[table] = n;
        writePurgeLog(runId, table, n, t);
        return n;
      };
      run('pii_reservations', 'DELETE FROM pii_reservations WHERE expires_at_ms <= ? AND legal_hold = 0', t);
      run('pii_waitlist_verified', 'DELETE FROM pii_waitlist_verified WHERE expires_at_ms <= ? AND legal_hold = 0', t);
      // 진행 중(pending_payment · expired_unpaid · compensating_refund) 주문은 경량 정리와 환불 워커가 맡고, 끝난 계약 기록만 파기한다
      const doomedOrders = db.prepare(`SELECT order_id FROM order_contract_ledger WHERE expires_at_ms <= ? AND legal_hold = 0
        AND status IN ('paid_confirmed', 'cancelled', 'failed_compensated')`).all(t).map((r) => r.order_id);
      const ids = JSON.stringify(doomedOrders);
      run('order_contract_ledger', `DELETE FROM order_contract_ledger WHERE order_id IN (SELECT value FROM json_each(?)) AND legal_hold = 0`, ids);
      // 원장과 함께 그 주문에 묶인 작업 기록은 상태와 상관없이(실패 · 경보 포함) 모두 파기한다(GB15 · CB4)
      run('webhook_events', 'DELETE FROM webhook_events WHERE order_id IN (SELECT value FROM json_each(?))', ids);
      run('ticket_sync_outbox', 'DELETE FROM ticket_sync_outbox WHERE order_id IN (SELECT value FROM json_each(?))', ids);
      run('refund_outbox', 'DELETE FROM refund_outbox WHERE order_id IN (SELECT value FROM json_each(?))', ids);
      run('payment_ledger', 'DELETE FROM payment_ledger WHERE expires_at_ms <= ? AND legal_hold = 0', t);
      // 분쟁 기록은 처리 완료일부터 3년: 미종결(만료일 없음)은 지우지 않는다
      run('dispute_records', 'DELETE FROM dispute_records WHERE resolved_at_ms IS NOT NULL AND expires_at_ms IS NOT NULL AND expires_at_ms <= ? AND legal_hold = 0', t);
      run('pii_tax_invoices', 'DELETE FROM pii_tax_invoices WHERE expires_at_ms <= ? AND legal_hold = 0', t);
      run('email_verification_pending', 'DELETE FROM email_verification_pending WHERE expires_at_ms <= ?', t);
      // 감사 로그를 지우기 직전에 누적 정보주체 수로 보존 기간 승격(1년 → 2년)을 먼저 반영한다
      const promotion = checkAndPromoteAuditRetentionSync();
      const audit = deleteAuditRowsWithCheckpoints(t);
      counts.pii_access_audit = audit.deleted;
      writePurgeLog(runId, 'pii_access_audit', audit.deleted, t);
      const totalDeleted = Object.values(counts).reduce((a, b) => a + b, 0);
      return { counts, auditCheckpoints: audit.checkpoints, auditRetentionPromotion: promotion, totalDeleted };
    });
  }

  async function maybeVacuum(totalDeleted, force) {
    const last = Number(metaGet('last_vacuum_at_ms') ?? 0);
    const due = force === true || (totalDeleted >= 1 && now() - last >= VACUUM_INTERVAL_MS);
    if (!due || db.isTransaction) return false;
    await withBusyRetry(() => db.exec('VACUUM;'));
    metaSet('last_vacuum_at_ms', now());
    return true;
  }

  /** 일일 03:00(KST) 배치 + 기동 시 1회: 대상 표의 만료 행을 legal_hold = 0만 일괄 파기한다. */
  async function purgeExpiredRecords({ runVacuum = false } = {}) {
    const runId = randomUUID();
    const t = now();
    const result = await withBusyRetry(() => purgeExpiredCoreSync(runId, t));
    const vacuumed = await maybeVacuum(result.totalDeleted, runVacuum);
    lastDailyRunAt = now();
    return { purgeRunId: runId, ...result, vacuumed };
  }

  let lastLightweightRunAt = null;
  let lastDailyRunAt = null;
  let timers = null;
  const schedulerErrors = { lightweight: null, daily: null };

  function reportSchedulerError(which, error, onError) {
    const masked = maskSensitive(error);
    schedulerErrors[which] = { code: error?.code ?? 'error', atMs: now() };
    try {
      txSync(() => recordSecurityAlertSync('purge_scheduler_failed', null, { scheduler: which, code: error?.code ?? 'error' }));
    } catch { /* 경보 기록 실패도 readiness에서 비활성으로 드러난다 */ }
    try { onError(masked); } catch { /* 콜백 오류는 무시 */ }
  }

  /**
   * 기동 관문 전 점검: 타이머를 켜지 않고 PG도 부르지 않은 채, 경량 정리 1단계와 일일 파기를 한 번씩 실제로 돌려 본다(CA9).
   * @returns {{ lightweightPurgeActive: boolean, dailyPurgeActive: boolean }}
   */
  function preflightPurgeSchedulers({ onError = () => {} } = {}) {
    const out = { lightweightPurgeActive: false, dailyPurgeActive: false };
    try {
      txSync(() => lightweightFirstPhaseSync(randomUUID(), now()));
      schedulerErrors.lightweight = null;
      out.lightweightPurgeActive = true;
    } catch (error) { reportSchedulerError('lightweight', error, onError); }
    try {
      purgeExpiredCoreSync(randomUUID(), now());
      lastDailyRunAt = now();
      schedulerErrors.daily = null;
      out.dailyPurgeActive = true;
    } catch (error) { reportSchedulerError('daily', error, onError); }
    return out;
  }

  /** 5분 경량 정리 + 매일 03:00(KST) 파기 배치 예약. 기동 시 일일 배치를 한 번 바로(동기) 돌린다. 타이머는 프로세스를 붙잡지 않는다. */
  function startPurgeSchedulers({ pgAdapter = null, lightweightIntervalMs = 5 * MINUTE_MS, onError = () => {} } = {}) {
    if (timers) return { stop: stopPurgeSchedulers };
    const runDaily = () => purgeExpiredRecords().then(() => { schedulerErrors.daily = null; }, (e) => reportSchedulerError('daily', e, onError));
    const runLight = () => runLightweightPurge({ pgAdapter }).then((r) => {
      schedulerErrors.lightweight = null;
      // 지우지 못하고 미룬 주문이 있으면 운영자가 볼 수 있게 경보를 남긴다
      if (r?.deferred > 0) {
        try { txSync(() => recordSecurityAlertSync('lightweight_purge_deferred', null, { deferred: r.deferred, ownershipMismatches: r.ownershipMismatches ?? 0 })); } catch { /* 다음 회차 */ }
      }
    }, (e) => reportSchedulerError('lightweight', e, onError));
    // 기동 첫 실행은 동기로 돌려 실패 여부를 곧바로 readiness에 반영한다
    try {
      const r = purgeExpiredCoreSync(randomUUID(), now());
      lastDailyRunAt = now();
      schedulerErrors.daily = null;
      maybeVacuum(r.totalDeleted, false).catch((e) => reportSchedulerError('daily', e, onError));
    } catch (error) {
      reportSchedulerError('daily', error, onError);
    }
    const light = setInterval(runLight, lightweightIntervalMs);
    light.unref?.();
    const scheduleDaily = () => {
      const t = now();
      const kst = new Date(t + KST_OFFSET_MS);
      let next = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate(), 3) - KST_OFFSET_MS;
      if (next <= t) next += DAY_MS;
      timers.daily = setTimeout(() => { runDaily(); scheduleDaily(); }, next - t);
      timers.daily.unref?.();
    };
    timers = { light, daily: null };
    scheduleDaily();
    return { stop: stopPurgeSchedulers };
  }
  function stopPurgeSchedulers() {
    if (!timers) return;
    clearInterval(timers.light);
    clearTimeout(timers.daily);
    timers = null;
  }

  // ───── 철회(즉시 삭제) ─────
  async function withdrawByEmail({ email, actorId = 'subject', clientIp = 'unknown' }) {
    const candidates = crypto.computeBlindIndexCandidates(email).map((c) => c.hash);
    const ph = candidates.map(() => '?').join(', ');
    const subjectRef = `email-hmac:${candidates[0].slice(0, 16)}`;
    const heldReason = '분쟁 · 수사 등 법적 보존 요청이 걸려 있어 지금 삭제하지 않습니다.';
    return tx(() => {
      const t = now();
      const reservations = db.prepare(`SELECT order_id, legal_hold, expires_at_ms FROM pii_reservations WHERE email_hmac IN (${ph})`).all(...candidates);
      const waitlist = db.prepare(`SELECT id, legal_hold, expires_at_ms FROM pii_waitlist_verified WHERE email_hmac IN (${ph})`).all(...candidates);
      const heldPendingContacts = db.prepare(`SELECT order_id, expires_at_ms FROM order_contract_ledger
        WHERE email_hmac IN (${ph}) AND status = 'pending_payment' AND legal_hold = 1 AND pending_contact_enc IS NOT NULL`).all(...candidates);
      const retainedLegalHold = [];
      const held = (table, recordId, releaseAfterIso) => retainedLegalHold.push({ table, recordId, reason: heldReason, releaseNote: LEGAL_HOLD_RELEASE_NOTE, releaseAfterIso });
      // 보존 잠금 행은 철회 요청 시각을 남겨 두고, 잠금을 푸는 즉시 지운다(만료일까지 기다리지 않으므로 해제 예정일은 없다, GB5)
      for (const r of reservations.filter((x) => Number(x.legal_hold) === 1)) held('pii_reservations', r.order_id, null);
      for (const r of waitlist.filter((x) => Number(x.legal_hold) === 1)) held('pii_waitlist_verified', r.id, null);
      for (const r of heldPendingContacts) held('order_contract_ledger', r.order_id, new Date(Number(r.expires_at_ms)).toISOString());
      db.prepare(`UPDATE pii_reservations SET withdraw_requested_at_ms = COALESCE(withdraw_requested_at_ms, ?) WHERE email_hmac IN (${ph}) AND legal_hold = 1`).run(t, ...candidates);
      db.prepare(`UPDATE pii_waitlist_verified SET withdraw_requested_at_ms = COALESCE(withdraw_requested_at_ms, ?) WHERE email_hmac IN (${ph}) AND legal_hold = 1`).run(t, ...candidates);

      const deletedReservations = Number(db.prepare(`DELETE FROM pii_reservations WHERE email_hmac IN (${ph}) AND legal_hold = 0`).run(...candidates).changes);
      const deletedWaitlist = Number(db.prepare(`DELETE FROM pii_waitlist_verified WHERE email_hmac IN (${ph}) AND legal_hold = 0`).run(...candidates).changes);
      // 같은 이메일의 확인 대기 행은 현재 · 이전 HMAC 두 버전으로 모두 지운다
      const deletedPending = Number(db.prepare(`DELETE FROM email_verification_pending WHERE email_hmac IN (${ph})`).run(...candidates).changes);
      // 결제 대기 주문에 붙은 임시 연락처 암호문도 바로 파기한다
      const clearedPendingContacts = Number(db.prepare(`UPDATE order_contract_ledger SET pending_contact_enc = NULL, subject_email_enc = NULL, contact_verified_at_ms = NULL
        WHERE email_hmac IN (${ph}) AND status = 'pending_payment' AND legal_hold = 0 AND (pending_contact_enc IS NOT NULL OR contact_verified_at_ms IS NOT NULL)`).run(...candidates).changes);

      // 법정 보관 기록은 지우지 않고 근거와 만료 예정일을 알린다. 원장이 먼저 파기된 뒤에도 분쟁 · 세금계산서를 이메일 색인으로 직접 찾는다(GB4 · CB1).
      const statuses = CONTRACT_STATUSES.map(() => '?').join(', ');
      const iso = (ms) => (ms === null || ms === undefined ? null : new Date(Number(ms)).toISOString());
      const ledgerRows = db.prepare(`SELECT order_id FROM order_contract_ledger WHERE email_hmac IN (${ph}) AND status IN (${statuses})`).all(...candidates, ...CONTRACT_STATUSES);
      const orderIds = new Set(ledgerRows.map((r) => r.order_id));
      for (const r of reservations) orderIds.add(r.order_id);
      const disputeRows = new Map(db.prepare(`SELECT dispute_id, resolved_at_ms, expires_at_ms FROM dispute_records WHERE email_hmac IN (${ph})`).all(...candidates).map((d) => [d.dispute_id, d]));
      const invoiceRows = new Map(db.prepare(`SELECT invoice_id, expires_at_ms FROM pii_tax_invoices WHERE email_hmac IN (${ph})`).all(...candidates).map((v) => [v.invoice_id, v]));
      const statutoryRetention = [];
      for (const orderId of [...orderIds].sort()) {
        const l = db.prepare(`SELECT order_id, expires_at_ms FROM order_contract_ledger WHERE order_id = ? AND status IN (${statuses})`).get(orderId, ...CONTRACT_STATUSES);
        if (l) statutoryRetention.push({ table: 'order_contract_ledger', recordId: orderId, basis: '전자상거래법 제6조(계약 · 대금결제 기록 5년)', expiresAtIso: iso(l.expires_at_ms) });
        for (const d of db.prepare('SELECT dispute_id, resolved_at_ms, expires_at_ms FROM dispute_records WHERE order_id = ?').all(orderId)) disputeRows.set(d.dispute_id, d);
        for (const v of db.prepare('SELECT invoice_id, expires_at_ms FROM pii_tax_invoices WHERE order_id = ?').all(orderId)) invoiceRows.set(v.invoice_id, v);
      }
      for (const d of [...disputeRows.values()].sort((a, b) => String(a.dispute_id).localeCompare(String(b.dispute_id)))) {
        statutoryRetention.push({
          table: 'dispute_records', recordId: d.dispute_id, basis: '전자상거래법 제6조(소비자 불만 · 분쟁처리 기록 3년)', expiresAtIso: iso(d.expires_at_ms),
          ...(d.resolved_at_ms === null ? { expiryNote: '분쟁 처리가 끝난 날부터 3년 동안 보관합니다.' } : {}),
        });
      }
      for (const v of [...invoiceRows.values()].sort((a, b) => String(a.invoice_id).localeCompare(String(b.invoice_id)))) {
        statutoryRetention.push({ table: 'pii_tax_invoices', recordId: v.invoice_id, basis: '국세기본법 제85조의3 · 부가가치세법 제71조(신고기한 다음 날부터 5년)', expiresAtIso: iso(v.expires_at_ms) });
      }
      for (const [table, n] of [['pii_reservations', deletedReservations], ['pii_waitlist_verified', deletedWaitlist], ['email_verification_pending', deletedPending], ['order_contract_ledger', clearedPendingContacts]]) {
        if (n > 0) recordAuditSync({ actorId, clientIp, action: 'delete', tableName: table, recordId: subjectRef, purpose: 'subject_withdrawal' });
      }
      const legalHoldCount = retainedLegalHold.length;
      const deletedAny = deletedReservations + deletedWaitlist + deletedPending + clearedPendingContacts > 0;
      const statutoryText = statutoryRetention.length > 0 ? ' 법으로 정한 거래 기록은 다른 정보와 분리해 보관하고 만료일이 되면 자동으로 지웁니다.' : '';
      let notice;
      if (legalHoldCount > 0) {
        notice = `요청하신 정보 가운데 ${legalHoldCount}건은 안전 사고나 분쟁 확인을 위한 보존 잠금이 걸려 있어 지금은 지우지 않고 따로 보관합니다. 확인이 끝나 잠금을 풀면 바로 지웁니다.`
          + (deletedAny ? ' 잠금이 없는 나머지 정보는 지웠습니다.' : '') + statutoryText;
      } else if (statutoryRetention.length > 0) {
        notice = `연락처는 바로 지웠습니다.${statutoryText}`;
      } else {
        notice = '요청하신 정보를 바로 지웠습니다.';
      }
      return {
        withdrawn: true,
        deleted: { pii_reservations: deletedReservations, pii_waitlist_verified: deletedWaitlist, email_verification_pending: deletedPending, order_pending_contacts: clearedPendingContacts },
        retainedLegalHold,
        legalHoldCount,
        releaseNote: legalHoldCount > 0 ? LEGAL_HOLD_RELEASE_NOTE : null,
        statutoryRetention,
        notice,
      };
    });
  }

  // ───── 운영자 권한 ─────
  /**
   * 운영 관리자 작업 공통 확인: 조회자 · 접속 위치 · 목적 형식에 더해, 서명된 운영자 세션 증표(30분, ops_admin)가 맞아야 한다.
   * 역할 문자열만으로는 통과시키지 않는다(GA1 · GA2 · CA6).
   */
  function requireOperator(access = {}, { defaultRole = false } = {}) {
    const a = { ...access };
    if (defaultRole && (a.actorRole === undefined || a.actorRole === null)) a.actorRole = DECRYPT_ROLE;
    assertDecryptAccess(a);
    sessions.verifyOperatorSession(a.operatorSessionToken, { requiredRole: DECRYPT_ROLE, actorId: a.actorId, clientIp: a.clientIp });
    return a;
  }
  const opPurpose = (label, purpose) => `${label}:${purpose}`.slice(0, 64);
  function assertNotNested() {
    // 바깥 트랜잭션이 롤백되면 감사 기록까지 사라지므로, 복호화 조회는 바깥 트랜잭션 안에서 받지 않는다(GB13)
    if (db.isTransaction) throw new SecurityLockError(409, 'audit_cannot_nest_in_tx', '개인정보 조회는 다른 트랜잭션 안에서 할 수 없습니다.');
  }

  // ───── 보존 기록 쓰기 · 보존 표시 ─────
  const msOk = (v) => typeof v === 'number' && Number.isSafeInteger(v);
  function checkResolvedAt(resolvedAtMs, receivedAtMs) {
    if (resolvedAtMs === null || resolvedAtMs === undefined) return null;
    if (!msOk(resolvedAtMs) || resolvedAtMs < receivedAtMs) {
      throw new SecurityLockError(400, 'invalid_resolved_at', '처리 완료 시각은 접수 시각 이후의 밀리초 정수여야 합니다.');
    }
    return resolvedAtMs;
  }

  /** 주문(또는 직접 받은 이메일)에서 정보주체 색인과 이메일 원문을 가져와 보관 기록에 연결한다. */
  function subjectLinkSync(orderId, email) {
    if (typeof email === 'string' && email.trim().length > 0) {
      const bi = crypto.computeBlindIndex(email);
      return { hmac: bi.hash, version: bi.version, email: email.trim() };
    }
    const l = db.prepare('SELECT order_id, kek_version, wrapped_dek, email_hmac, hmac_key_version, subject_email_enc FROM order_contract_ledger WHERE order_id = ?').get(orderId);
    if (!l || !l.email_hmac) return { hmac: null, version: null, email: null };
    let plain = null;
    if (l.subject_email_enc) {
      const dek = openEnvelope('order_contract_ledger', l.order_id, l);
      try { plain = dec(dek, 'order_contract_ledger', l.order_id, 'subject_email_enc', l.subject_email_enc); } finally { dek.fill(0); }
    }
    return { hmac: l.email_hmac, version: l.hmac_key_version, email: plain };
  }

  /** 분쟁 기록은 처리 완료일부터 3년. 아직 끝나지 않은 분쟁은 만료일 없이(NULL) 보관해 일일 배치가 지우지 않는다. */
  function createDisputeRecordSync({ disputeId = randomUUID(), orderId, summary, receivedAtMs = now(), resolvedAtMs = null, email = null }) {
    if (!msOk(receivedAtMs) || receivedAtMs <= 0) throw new SecurityLockError(400, 'invalid_received_at', '접수 시각이 올바르지 않습니다.');
    const resolved = checkResolvedAt(resolvedAtMs, receivedAtMs);
    const env = newEnvelope('dispute_records', disputeId);
    try {
      const expires = resolved === null ? null : addYearsMs(resolved, 3);
      const link = subjectLinkSync(orderId, email);
      const e = (col, v) => enc(env.dek, 'dispute_records', disputeId, col, v);
      db.prepare(`INSERT INTO dispute_records (dispute_id, order_id, kek_version, wrapped_dek, summary_enc, email_hmac, hmac_key_version, subject_email_enc, received_at_ms, resolved_at_ms, expires_at_ms, legal_hold)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`).run(disputeId, orderId, env.kekVersion, env.wrappedDek, e('summary_enc', summary), link.hmac, link.version, e('subject_email_enc', link.email),
        receivedAtMs, resolved, expires);
      return { disputeId, expiresAtMs: expires };
    } finally { env.dek.fill(0); }
  }

  function resolveDisputeRecordSync({ disputeId, resolvedAtMs = now(), ...access } = {}) {
    const a = requireOperator(access, { defaultRole: true });
    if (typeof disputeId !== 'string' || disputeId.length === 0) throw new SecurityLockError(400, 'invalid_disputeId', '분쟁 기록 번호가 올바르지 않습니다.');
    return txSync(() => {
      const row = db.prepare('SELECT dispute_id, received_at_ms, resolved_at_ms FROM dispute_records WHERE dispute_id = ?').get(disputeId);
      if (!row) throw new SecurityLockError(404, 'dispute_not_found', '분쟁 기록을 찾을 수 없습니다.');
      if (row.resolved_at_ms !== null) throw new SecurityLockError(409, 'dispute_already_resolved', '이미 처리 완료로 적힌 분쟁입니다.');
      const resolved = checkResolvedAt(resolvedAtMs, Number(row.received_at_ms));
      if (resolved === null) throw new SecurityLockError(400, 'invalid_resolved_at', '처리 완료 시각이 필요합니다.');
      const expires = addYearsMs(resolved, 3);
      db.prepare('UPDATE dispute_records SET resolved_at_ms = ?, expires_at_ms = ? WHERE dispute_id = ? AND resolved_at_ms IS NULL').run(resolved, expires, disputeId);
      recordAuditSync({ actorId: a.actorId, clientIp: a.clientIp, action: 'update', tableName: 'dispute_records', recordId: disputeId, purpose: opPurpose('dispute_resolved', a.purpose) });
      return { disputeId, resolvedAtMs: resolved, expiresAtMs: expires };
    });
  }

  function createTaxInvoiceSync({ invoiceId = randomUUID(), orderId, corpName, bizNo, taxEmail = null, supplyAmountKrw, vatAmountKrw, approvalNo = null, transactionDate, email = null }) {
    const env = newEnvelope('pii_tax_invoices', invoiceId);
    try {
      const deadline = computeTaxFilingDeadlineMs(transactionDate);
      const expires = computeTaxInvoiceExpiresAtMs(transactionDate);
      const link = subjectLinkSync(orderId, email);
      const e = (col, v) => enc(env.dek, 'pii_tax_invoices', invoiceId, col, v);
      db.prepare(`INSERT INTO pii_tax_invoices (invoice_id, order_id, kek_version, wrapped_dek, corp_name_enc, biz_no_enc, tax_email_enc, email_hmac, hmac_key_version, subject_email_enc,
        supply_amount_krw, vat_amount_krw, approval_no, tax_filing_deadline_ms, expires_at_ms, legal_hold)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`).run(invoiceId, orderId, env.kekVersion, env.wrappedDek, e('corp_name_enc', corpName), e('biz_no_enc', bizNo), e('tax_email_enc', taxEmail),
        link.hmac, link.version, e('subject_email_enc', link.email), supplyAmountKrw, vatAmountKrw, approvalNo, deadline, expires);
      return { invoiceId, taxFilingDeadlineMs: deadline, expiresAtMs: expires };
    } finally { env.dek.fill(0); }
  }

  const HOLD_TABLES = { pii_reservations: 'order_id', pii_waitlist_verified: 'id', order_contract_ledger: 'order_id', payment_ledger: 'id', dispute_records: 'dispute_id', pii_tax_invoices: 'invoice_id', pii_access_audit: 'audit_id' };
  const WITHDRAW_TABLES = new Set(['pii_reservations', 'pii_waitlist_verified']);
  /**
   * 보존 잠금 설정 · 해제(운영자 세션 필수). 감사 로그 자체에 거는 잠금을 포함해 모든 변경을 새 감사 행으로 남긴다(GB11).
   * 잠금 중에 철회를 요청한 행은 잠금을 푸는 같은 트랜잭션에서 바로 지운다(GB5).
   */
  function setLegalHoldSync(tableName, recordId, hold, access = {}) {
    const pk = HOLD_TABLES[tableName];
    if (!pk) throw new SecurityLockError(400, 'invalid_table', '법적 보존을 걸 수 없는 표입니다.');
    if (typeof hold !== 'boolean') throw new SecurityLockError(400, 'invalid_hold', '보존 잠금 값은 true 또는 false여야 합니다.');
    const a = requireOperator(access, { defaultRole: true });
    return txSync(() => {
      const n = Number(db.prepare(`UPDATE ${tableName} SET legal_hold = ? WHERE ${pk} = ?`).run(hold ? 1 : 0, recordId).changes);
      if (n === 0) return 0;
      recordAuditSync({ actorId: a.actorId, clientIp: a.clientIp, action: 'update', tableName, recordId: String(recordId), purpose: opPurpose(hold ? 'legal_hold_set' : 'legal_hold_release', a.purpose) });
      if (!hold && WITHDRAW_TABLES.has(tableName)) {
        const gone = Number(db.prepare(`DELETE FROM ${tableName} WHERE ${pk} = ? AND legal_hold = 0 AND withdraw_requested_at_ms IS NOT NULL`).run(recordId).changes);
        if (gone > 0) recordAuditSync({ actorId: a.actorId, clientIp: a.clientIp, action: 'delete', tableName, recordId: String(recordId), purpose: 'subject_withdrawal_after_hold' });
      }
      return n;
    });
  }

  // ───── 개인정보 복호화(운영 관리자 세션 전용 · 접속기록 필수) ─────
  function readReservationContactSync(orderId, access = {}) {
    requireOperator(access);
    assertNotNested();
    return txSync(() => {
      const r = db.prepare('SELECT * FROM pii_reservations WHERE order_id = ?').get(orderId);
      if (!r) return null;
      const dek = openEnvelope('pii_reservations', orderId, r);
      try {
        const out = {
          name: dec(dek, 'pii_reservations', orderId, 'name_enc', r.name_enc),
          email: dec(dek, 'pii_reservations', orderId, 'email_enc', r.email_enc),
          phone: dec(dek, 'pii_reservations', orderId, 'phone_enc', r.phone_enc),
        };
        recordAuditSync({ ...access, action: 'read', tableName: 'pii_reservations', recordId: orderId });
        return out;
      } finally { dek.fill(0); }
    });
  }

  function readWaitlistContactSync(id, access = {}) {
    requireOperator(access);
    assertNotNested();
    return txSync(() => {
      const r = db.prepare('SELECT * FROM pii_waitlist_verified WHERE id = ?').get(id);
      if (!r) return null;
      const dek = openEnvelope('pii_waitlist_verified', id, r);
      try {
        const out = { email: dec(dek, 'pii_waitlist_verified', id, 'email_enc', r.email_enc), teamSize: r.team_size === null ? null : Number(r.team_size) };
        recordAuditSync({ ...access, action: 'read', tableName: 'pii_waitlist_verified', recordId: id });
        return out;
      } finally { dek.fill(0); }
    });
  }

  function readTaxInvoiceSync(invoiceId, access = {}) {
    requireOperator(access);
    assertNotNested();
    return txSync(() => {
      const r = db.prepare('SELECT * FROM pii_tax_invoices WHERE invoice_id = ?').get(invoiceId);
      if (!r) return null;
      const dek = openEnvelope('pii_tax_invoices', invoiceId, r);
      try {
        const d = (col) => dec(dek, 'pii_tax_invoices', invoiceId, col, r[col]);
        const out = { corpName: d('corp_name_enc'), bizNo: d('biz_no_enc'), taxEmail: d('tax_email_enc'), supplyAmountKrw: Number(r.supply_amount_krw), vatAmountKrw: Number(r.vat_amount_krw) };
        recordAuditSync({ ...access, action: 'read', tableName: 'pii_tax_invoices', recordId: invoiceId });
        return out;
      } finally { dek.fill(0); }
    });
  }

  /** 사전 알림 발송 표시(운영자 세션 필수): 보관 기한을 발송 + 30일 안으로 줄이고 감사한다. */
  function markWaitlistNotifiedSync(id, access = {}) {
    const a = requireOperator(access, { defaultRole: true });
    const t = now();
    return txSync(() => {
      const n = Number(db.prepare('UPDATE pii_waitlist_verified SET notified_at_ms = ?, expires_at_ms = MIN(expires_at_ms, ?) WHERE id = ?').run(t, t + WAITLIST_NOTIFIED_TTL_MS, id).changes);
      if (n > 0) recordAuditSync({ actorId: a.actorId, clientIp: a.clientIp, action: 'update', tableName: 'pii_waitlist_verified', recordId: String(id), purpose: opPurpose('waitlist_notified', a.purpose) });
      return n;
    });
  }

  function readiness() {
    const problems = inspectSchema(db);
    const schemaOk = problems.length === 0;
    return {
      schemaOk,
      schemaProblems: problems,
      auditStoreReady: schemaOk && verifyAuditChainSync().ok,
      auditCheckpointsReady: schemaOk,
      auditRetentionYears: retentionYears(),
      cumulativeSubjectCount: Number(metaGet('cumulative_subject_count') ?? 0),
      highVolumeSubjectThreshold,
      ledgerReady: schemaOk,
      outboxReady: schemaOk,
      webhookTableReady: schemaOk,
      // 예약이 켜져 있어도 최근 실행(기동 첫 실행 포함)이 실패했으면 동작 중으로 보지 않는다
      lightweightPurgeActive: Boolean(timers) && schedulerErrors.lightweight === null,
      dailyPurgeActive: Boolean(timers) && schedulerErrors.daily === null,
      lastLightweightRunAt,
      lastDailyRunAt,
      lastLightweightError: schedulerErrors.lightweight,
      lastDailyError: schedulerErrors.daily,
    };
  }

  // 기존 금고를 더 긴 기본 보존 연수로 다시 열면 연수를 올리고 남은 감사 행 만료일도 함께 늘린다(GB11)
  if (schemaState === 'existing' && auditRetentionBaseYears > retentionYears()) {
    try { raiseAuditRetentionSync(auditRetentionBaseYears); } catch (error) { if (db.isOpen) db.close(); throw error; }
  }

  return {
    location,
    db,
    crypto,
    now,
    highVolumeSubjectThreshold,
    operatorAuth: sessions,
    issueOperatorSession: (input) => sessions.issueOperatorSession(input),
    verifyOperatorSession: (token, opts) => sessions.verifyOperatorSession(token, opts),
    tx,
    txSync,
    metaGet,
    newEnvelope,
    openEnvelope,
    enc,
    dec,
    recordAudit: (entry) => withBusyRetry(() => recordAuditSync(entry)),
    recordAuditSync,
    verifyAuditChain: () => verifyAuditChainSync(),
    checkAndPromoteAuditRetention: (subjectCountOverride) => checkAndPromoteAuditRetentionSync(subjectCountOverride),
    incrementSubjectCountSync,
    recordSecurityAlertSync,
    compensateOrderSync,
    applyCancellationRetentionSync,
    rewrapTableDeks: (tableName) => rewrapTableDeksSync(tableName),
    rehashTableBlindIndexes: (tableName) => rehashTableBlindIndexesSync(tableName),
    runLightweightPurge,
    purgeExpiredRecords,
    preflightPurgeSchedulers,
    startPurgeSchedulers,
    stopPurgeSchedulers,
    withdrawByEmail,
    computeTaxInvoiceExpiresAtMs,
    createDisputeRecord: (input) => txSync(() => createDisputeRecordSync(input)),
    resolveDisputeRecord: resolveDisputeRecordSync,
    createTaxInvoice: (input) => txSync(() => createTaxInvoiceSync(input)),
    setLegalHold: setLegalHoldSync,
    readReservationContact: readReservationContactSync,
    readWaitlistContact: readWaitlistContactSync,
    readTaxInvoice: readTaxInvoiceSync,
    markWaitlistNotified: markWaitlistNotifiedSync,
    readiness,
    close() {
      stopPurgeSchedulers();
      if (db.isOpen) db.close();
    },
  };
}
