// 개인정보 0건 1회용 유료 티켓 · 재방문 대조 저장소(서버 전용).
// booking-store.sqlite(waitlist_demand)와 섞지 않고 별도 SQLite 파일(ticket-revisit.sqlite)에만 쓴다.
// 남기는 것: 행사 번호, 코드의 sha256 해시와 앞 두 글자, 인원, 결제액, 상태, 재방문 근거 티켓 번호, 시각,
// 멱등성 키의 HMAC 해시(원문 아님), 환불 사유가 주최 측 안전 중단인지(0/1).
// 이름·이메일·전화번호 같은 칸은 표에 없고, 요청 본문에 그런 키가 있으면 읽기 전에 400 pii_forbidden으로 거부한다.

import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { QuoteError, safeValueLabel } from './quote-engine.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_TICKET_DATA_FILE = path.join(HERE, '..', '.data', 'ticket-revisit.sqlite');

// ───────────── 코드 형식 ─────────────

/** 눈으로 헷갈리는 0 · O · 1 · I를 뺀 32글자. 256이 32로 나누어떨어져 randomBytes & 31이 고르게 뽑힌다. */
export const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_PREFIX = 'ORB4';
const CODE_RE = new RegExp(`^${CODE_PREFIX}-([${CODE_ALPHABET}]{8})-([${CODE_ALPHABET}]{4})$`);
export const EVENT_ID_RE = /^[a-z0-9][a-z0-9_-]{1,31}$/;

export const PII_FORBIDDEN_KEYS = Object.freeze([
  'name', 'email', 'phone', 'tel', 'mobile', 'birth', 'birthday', 'address', 'userId', 'customerName', 'contact',
]);
const PII_LOWER = new Set(PII_FORBIDDEN_KEYS.map((k) => k.toLowerCase()));

export const REVISIT_CHOICES = Object.freeze(['first_event', 'present_prior_code', 'no_prior_visit', 'unknown_unpresented']);
const CHOICE_TO_STATUS = Object.freeze({
  first_event: 'first_event',
  present_prior_code: 'confirmed_revisit',
  no_prior_visit: 'confirmed_none',
  unknown_unpresented: 'unknown_unpresented',
});

export const ISSUE_KEYS = Object.freeze(['eventId', 'teamSize', 'paidAmount', 'priorCode', 'revisitChoice', 'idempotencyKey']);
export const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9._:-]{1,64}$/;
export const CHECKIN_KEYS = Object.freeze(['code', 'eventId']);
export const REFUND_TICKET_KEYS = Object.freeze(['code', 'eventId', 'forceIncident']);

const randomChars = (n) => {
  const bytes = randomBytes(n);
  let out = '';
  for (const b of bytes) out += CODE_ALPHABET[b & 31];
  return out;
};

/** HMAC-SHA256 앞 20비트를 4글자로. */
function checksumOf(secret, body) {
  const mac = createHmac('sha256', secret).update(`${CODE_PREFIX}-${body}`).digest();
  const bits20 = (mac[0] << 12) | (mac[1] << 4) | (mac[2] >> 4);
  let out = '';
  for (let shift = 15; shift >= 0; shift -= 5) out += CODE_ALPHABET[(bits20 >> shift) & 31];
  return out;
}

export function makeTicketCode(secret) {
  const body = randomChars(8);
  return `${CODE_PREFIX}-${body}-${checksumOf(secret, body)}`;
}

/** 대소문자 · 앞뒤 공백을 정규화하고 형식과 HMAC 체크섬을 확인한다. 틀리면 400 invalid_ticket_code. */
export function normalizeTicketCode(secret, raw, field = 'code') {
  const invalid = () => new QuoteError(400, 'invalid_ticket_code', `${field}가 올바른 티켓 코드가 아닙니다.`);
  if (typeof raw !== 'string' || raw.length > 64) throw invalid();
  const code = raw.trim().toUpperCase();
  const m = CODE_RE.exec(code);
  if (!m) throw invalid();
  const expected = Buffer.from(checksumOf(secret, m[1]));
  if (!timingSafeEqual(expected, Buffer.from(m[2]))) throw invalid();
  return code;
}

export const hashCode = (code) => createHash('sha256').update(code).digest('hex');

/** 멱등성 키는 원문을 남기지 않는다: 호출자가 전화번호 같은 문자열을 넣어도 DB에는 HMAC 해시만 간다. */
export const hashIdempotencyKey = (secret, key) => createHmac('sha256', secret).update(`idem:${key}`).digest('hex');

// ───────────── 입력 검증 ─────────────

function guardBody(input, allowed) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new QuoteError(400, 'invalid_body', '요청 본문은 JSON 객체여야 합니다.');
  }
  const keys = Object.keys(input);
  const pii = keys.find((k) => PII_LOWER.has(k.toLowerCase()));
  if (pii) throw new QuoteError(400, 'pii_forbidden', `개인정보 항목은 받지 않습니다: ${pii}`);
  for (const key of keys) {
    if (!allowed.includes(key)) throw new QuoteError(400, 'unknown_field', '받지 않는 항목이 포함되어 있습니다.');
  }
}

function pickEventId(value) {
  if (typeof value !== 'string' || !EVENT_ID_RE.test(value)) {
    throw new QuoteError(400, 'invalid_eventId', `eventId 형식이 올바르지 않습니다: ${safeValueLabel(value)}`);
  }
  return value;
}

function pickInt(value, field, min, max) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new QuoteError(400, `invalid_${field}`, `${field}는 ${min} 이상 ${max} 이하의 정수여야 합니다: ${safeValueLabel(value)}`);
  }
  return value;
}

// ───────────── SQLite ─────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isBusy = (error) => error?.errcode === 5 || error?.errcode === 6 || /SQLITE_BUSY|SQLITE_LOCKED|database is locked/i.test(String(error?.message));

/** busy_timeout = 0으로 이벤트 루프를 막지 않고, BUSY면 비동기로 물러났다가 다시 시도한다. */
async function withBusyRetry(fn, { attempts = 8, baseDelayMs = 15 } = {}) {
  for (let i = 0; ; i += 1) {
    try {
      return fn();
    } catch (error) {
      if (!isBusy(error) || i >= attempts - 1) {
        if (isBusy(error)) throw new QuoteError(503, 'store_busy', '잠시 뒤 다시 시도해 주세요.');
        throw error;
      }
      await sleep(baseDelayMs * (i + 1));
    }
  }
}

function inTransaction(db, mode, fn) {
  db.exec(mode);
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

// 버전 2: 발급 멱등성 키(idempotency_key) 칸을 더했다.
// 버전 3: 환불 사유(refund_incident 0/1) 칸을 더하고, 멱등성 키를 원문 대신 HMAC 해시로만 남긴다.
// 버전 1 · 2 파일은 호환성 검사를 모두 통과한 경우에만 칸을 더해 올린다(버전 2의 원문 키는 올릴 때 해시로 바꾼다).
export const TICKET_SCHEMA_VERSION = 3;
const SCHEMA_SQL = `
CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL,
  code_hash TEXT NOT NULL UNIQUE,
  code_prefix TEXT NOT NULL,
  team_size INTEGER NOT NULL CHECK (team_size IN (2, 3, 4)),
  paid_amount INTEGER NOT NULL CHECK (paid_amount > 0),
  status TEXT NOT NULL CHECK (status IN ('issued', 'checked_in', 'refunded')),
  prior_ticket_id INTEGER UNIQUE REFERENCES tickets(id),
  revisit_status TEXT NOT NULL CHECK (revisit_status IN ('first_event', 'confirmed_revisit', 'unknown_unpresented', 'confirmed_none')),
  created_at_ms INTEGER NOT NULL,
  checked_in_at_ms INTEGER,
  idempotency_key TEXT UNIQUE,
  refund_incident INTEGER NOT NULL DEFAULT 0 CHECK (refund_incident IN (0, 1))
);
CREATE INDEX tickets_event ON tickets(event_id);
`;
const V1_COLUMNS = ['id', 'event_id', 'code_hash', 'code_prefix', 'team_size', 'paid_amount', 'status', 'prior_ticket_id', 'revisit_status', 'created_at_ms', 'checked_in_at_ms'];
const V2_COLUMNS = [...V1_COLUMNS, 'idempotency_key'];
const V3_COLUMNS = [...V2_COLUMNS, 'refund_incident'];
const REQUIRED_COLUMNS = { 1: V1_COLUMNS, 2: V2_COLUMNS, 3: V3_COLUMNS };
const MIGRATE_V1_TO_V2_SQL = `
ALTER TABLE tickets ADD COLUMN idempotency_key TEXT;
CREATE UNIQUE INDEX tickets_idempotency_key ON tickets(idempotency_key);
PRAGMA user_version = 2;
`;
const MIGRATE_V2_TO_V3_SQL = `
ALTER TABLE tickets ADD COLUMN refund_incident INTEGER NOT NULL DEFAULT 0 CHECK (refund_incident IN (0, 1));
PRAGMA user_version = 3;
`;

/** 버전 2 → 3: 칸을 더하고, 버전 2가 원문으로 남긴 멱등성 키를 HMAC 해시로 덮어쓴다(secure_delete로 옛 바이트도 지운다). */
function migrateV2ToV3(db) {
  const secret = Buffer.from(db.prepare("SELECT value FROM meta WHERE key = 'hmac_secret'").get().value, 'hex');
  db.exec(MIGRATE_V2_TO_V3_SQL);
  const update = db.prepare('UPDATE tickets SET idempotency_key = ? WHERE id = ?');
  for (const row of db.prepare('SELECT id, idempotency_key AS k FROM tickets WHERE idempotency_key IS NOT NULL').all()) {
    update.run(hashIdempotencyKey(secret, row.k), row.id);
  }
}

// 초기화 중에만 쓰는 짧은 동기 대기(기동 전이라 이벤트 루프에 손님 요청이 없다). exp-orbit04/server.mjs와 같은 방식.
const INIT_BUSY_TRIES = 50;
const INIT_BUSY_WAIT_MS = 10;
const syncWait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function incompatibleSchema(detail) {
  const error = new Error(`티켓 저장소의 스키마가 이 서버와 맞지 않아 열지 않았습니다(원본은 그대로 둡니다): ${detail}`);
  error.code = 'incompatible_schema';
  return error;
}

function readSchema(db) {
  return {
    ver: Number(db.prepare('PRAGMA user_version').get().user_version),
    tables: db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND substr(name, 1, 7) != 'sqlite_'").all().map((r) => r.name),
  };
}

const isFresh = ({ ver, tables }) => ver === 0 && tables.length === 0;
const describe = ({ ver, tables }) => `user_version ${ver}, 표 ${tables.join(', ') || '없음'}`;

/** 읽기만 한다: 버전 · 표 · 필수 칸 · hmac_secret을 모두 확인하고, 하나라도 어긋나면 incompatible_schema. */
function assertCompatible(db, schema) {
  const { ver, tables } = schema;
  if (!REQUIRED_COLUMNS[ver]) throw incompatibleSchema(describe(schema));
  if (!tables.includes('tickets') || !tables.includes('meta')) throw incompatibleSchema(describe(schema));
  const columns = new Set(db.prepare('PRAGMA table_info(tickets)').all().map((c) => c.name));
  const missing = REQUIRED_COLUMNS[ver].filter((name) => !columns.has(name));
  if (missing.length) throw incompatibleSchema(`tickets에 필수 칸이 없습니다: ${missing.join(', ')}`);
  // 올릴 때 더할 칸이 이미 있으면 버전 표시와 실제 모양이 어긋난 파일이다.
  const extra = V3_COLUMNS.filter((name) => !REQUIRED_COLUMNS[ver].includes(name) && columns.has(name));
  if (extra.length) throw incompatibleSchema(`user_version ${ver}인데 ${extra.join(', ')} 칸이 이미 있습니다`);
  const metaColumns = new Set(db.prepare('PRAGMA table_info(meta)').all().map((c) => c.name));
  if (!metaColumns.has('key') || !metaColumns.has('value')) throw incompatibleSchema('meta 표의 칸이 다릅니다');
  const row = db.prepare("SELECT value FROM meta WHERE key = 'hmac_secret'").get();
  if (!row || typeof row.value !== 'string' || !/^[0-9a-f]{64}$/.test(row.value)) throw incompatibleSchema('hmac_secret이 없거나 형식이 다릅니다');
}

/**
 * 기존 파일은 읽기 전용 BEGIN 안에서 호환성 검사를 모두 마친 뒤에만 WAL로 바꾼다(맞지 않는 파일은 1바이트도 바꾸지 않는다).
 * 빈 새 파일(버전 0 · 표 0개)만 만들고, 버전 1 · 2는 검사를 통과하면 칸을 더해 버전 3으로 올린다.
 */
function prepareSchema(db) {
  db.exec('PRAGMA busy_timeout = 0;');
  const first = inTransaction(db, 'BEGIN', () => {
    const schema = readSchema(db);
    if (!isFresh(schema)) assertCompatible(db, schema);
    return schema;
  });
  db.exec('PRAGMA journal_mode = WAL;');
  // 버전 2 → 3에서 원문 멱등성 키를 덮어쓸 때 옛 바이트가 빈 페이지에 남지 않도록 올리기 전에 켠다.
  db.exec('PRAGMA secure_delete = ON;');
  if (first.ver !== TICKET_SCHEMA_VERSION) {
    inTransaction(db, 'BEGIN IMMEDIATE', () => {
      // 그사이 다른 프로세스가 만들었거나 올렸을 수 있으니 쓰기 잠금 안에서 다시 본다.
      const again = readSchema(db);
      if (isFresh(again)) {
        db.exec(SCHEMA_SQL);
        db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('hmac_secret', randomBytes(32).toString('hex'));
        db.exec(`PRAGMA user_version = ${TICKET_SCHEMA_VERSION};`);
        return;
      }
      assertCompatible(db, again);
      if (again.ver === 1) db.exec(MIGRATE_V1_TO_V2_SQL);
      if (again.ver <= 2) migrateV2ToV3(db);
    });
  }
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA foreign_keys = ON;');
}

function prepareQueries(db) {
  return {
    byHash: db.prepare('SELECT id, event_id AS eventId, status, revisit_status AS revisitStatus, prior_ticket_id AS priorTicketId FROM tickets WHERE code_hash = ?'),
    byIdempotencyKey: db.prepare(`SELECT id, event_id AS eventId, code_prefix AS codePrefix, team_size AS teamSize, paid_amount AS paidAmount,
        status, revisit_status AS revisitStatus, prior_ticket_id AS priorTicketId FROM tickets WHERE idempotency_key = ?`),
    // 미사용 티켓의 코드를 새 코드로 바꾼다(옛 코드는 그 순간 무효).
    rotateCode: db.prepare("UPDATE tickets SET code_hash = ?, code_prefix = ? WHERE id = ? AND status = 'issued'"),
    priorUsed: db.prepare('SELECT 1 AS used FROM tickets WHERE prior_ticket_id = ?'),
    insert: db.prepare(`INSERT INTO tickets (event_id, code_hash, code_prefix, team_size, paid_amount, status, prior_ticket_id, revisit_status, created_at_ms, idempotency_key)
      VALUES (?, ?, ?, ?, ?, 'issued', ?, ?, ?, ?)`),
    checkIn: db.prepare("UPDATE tickets SET status = 'checked_in', checked_in_at_ms = ? WHERE id = ? AND status = 'issued'"),
    refund: db.prepare("UPDATE tickets SET status = 'refunded', prior_ticket_id = NULL, refund_incident = ? WHERE id = ?"),
    // 환불된 티켓은 더 이상 유효한 유료 재방문 근거가 아니므로, 그것을 근거로 삼은 후속 티켓은 확인 불가로 내린다.
    demoteFollowers: db.prepare("UPDATE tickets SET prior_ticket_id = NULL, revisit_status = 'unknown_unpresented' WHERE prior_ticket_id = ?"),
    // 재방문은 근거 티켓이 실제로 입장(checked_in)한 상태일 때만 센다(이중 방어). 근거가 무너진 재방문은 확인 불가로 센다.
    counts: db.prepare(`SELECT
        COUNT(*) AS issued,
        SUM(CASE WHEN t.status = 'checked_in' THEN 1 ELSE 0 END) AS checkedIn,
        SUM(CASE WHEN t.status = 'refunded' THEN 1 ELSE 0 END) AS refunded,
        SUM(CASE WHEN t.status = 'refunded' AND t.refund_incident = 1 THEN 1 ELSE 0 END) AS incidentRefunded,
        SUM(CASE WHEN t.status = 'refunded' AND t.refund_incident = 0 THEN 1 ELSE 0 END) AS normalRefunded,
        SUM(CASE WHEN t.status = 'checked_in' AND t.revisit_status = 'confirmed_revisit' AND p.status = 'checked_in' THEN 1 ELSE 0 END) AS confirmedRevisit,
        SUM(CASE WHEN t.status = 'checked_in' AND (t.revisit_status = 'unknown_unpresented'
          OR (t.revisit_status = 'confirmed_revisit' AND (p.status IS NULL OR p.status != 'checked_in'))) THEN 1 ELSE 0 END) AS unknownUnpresented,
        SUM(CASE WHEN t.status = 'checked_in' AND t.revisit_status = 'confirmed_none' THEN 1 ELSE 0 END) AS confirmedNone,
        SUM(CASE WHEN t.status = 'checked_in' AND t.revisit_status = 'first_event' THEN 1 ELSE 0 END) AS firstEvent
      FROM tickets t LEFT JOIN tickets p ON p.id = t.prior_ticket_id
      WHERE t.event_id = ?`),
    events: db.prepare('SELECT DISTINCT event_id AS eventId FROM tickets ORDER BY event_id'),
  };
}

const isUniqueViolation = (error) => /UNIQUE constraint failed/i.test(String(error?.message));

/**
 * @param {string|null|undefined} dataFile null이면 ':memory:', undefined면 DEFAULT_TICKET_DATA_FILE
 * @param {{ now?: () => number }} options
 */
export function openTicketStore(dataFile, { now = Date.now } = {}) {
  let location = ':memory:';
  if (dataFile !== null) {
    location = dataFile ?? DEFAULT_TICKET_DATA_FILE;
    mkdirSync(path.dirname(location), { recursive: true });
  }
  let db;
  let secret;
  let q;
  for (let attempt = 1; ; attempt += 1) {
    // 열기 · 스키마 확인 · 문장 준비까지 모두 감싸, 어느 단계에서 실패해도 파일 핸들을 남기지 않는다.
    try {
      db = new DatabaseSync(location);
      prepareSchema(db);
      const row = db.prepare("SELECT value FROM meta WHERE key = 'hmac_secret'").get();
      if (!row || !/^[0-9a-f]{64}$/.test(row.value)) throw incompatibleSchema('hmac_secret이 없거나 형식이 다릅니다');
      secret = Buffer.from(row.value, 'hex');
      q = prepareQueries(db);
      break;
    } catch (error) {
      if (db?.isOpen) db.close();
      // 다른 프로세스가 잠깐 쥐고 있는 잠금(SQLITE_BUSY)에는 기동이 바로 죽지 않게 짧게 다시 시도한다.
      if (!isBusy(error) || attempt >= INIT_BUSY_TRIES) {
        if (isBusy(error)) {
          const busy = new Error(`${location}을(를) 다른 프로세스가 잠그고 있어 열지 못했습니다: ${error.message}`);
          busy.code = 'store_busy';
          throw busy;
        }
        throw error;
      }
      syncWait(INIT_BUSY_WAIT_MS);
    }
  }

  const findByCode = (code) => q.byHash.get(hashCode(code));

  function summarize(eventId) {
    const r = q.counts.get(eventId);
    const n = (v) => Number(v ?? 0);
    const checkedInCount = n(r.checkedIn);
    const confirmedRevisitCount = n(r.confirmedRevisit);
    const unknownUnpresentedCount = n(r.unknownUnpresented);
    const firstEventCount = n(r.firstEvent);
    const confirmedNoneCount = n(r.confirmedNone);
    // 판정은 합의된 4종(REVISIT_VERDICTS)만 낸다.
    // confirmed_zero는 2차 이상 행사에서 입장 전원이 no_prior_visit으로 확인됐을 때만이다.
    // 1차 행사 첫 발급(first_event)은 비교할 이전 행사가 없으므로 재방문 0건으로 단정하지 않고 unverifiable로 둔다
    // (수치는 firstEventCount로 따로 준다). first_event와 no_prior_visit이 섞인 경우도 같다.
    let revisitVerdict;
    if (checkedInCount === 0) revisitVerdict = 'no_checkins';
    else if (confirmedRevisitCount > 0) revisitVerdict = 'confirmed_revisit';
    else if (confirmedNoneCount > 0 && unknownUnpresentedCount === 0 && firstEventCount === 0) revisitVerdict = 'confirmed_zero';
    else revisitVerdict = 'unverifiable';
    return {
      eventId,
      issuedCount: n(r.issued),
      checkedInCount,
      refundedCount: n(r.refunded),
      incidentRefundCount: n(r.incidentRefunded),
      normalRefundCount: n(r.normalRefunded),
      confirmedRevisitCount,
      unknownUnpresentedCount,
      confirmedNoneCount,
      firstEventCount,
      revisitVerdict,
      basis: '체크인을 마친 유료 티켓(환불 제외)만 셉니다. 재방문은 근거가 된 이전 티켓이 실제로 입장한 경우만 셉니다. 확인할 수 없는 경우(이전 코드 미제시 · 근거 티켓 환불)와 확인된 0건, 1차 행사 첫 발급을 나눠 적습니다. 1차 행사 첫 발급만 있으면 비교 대상이 없어 확인 불가로 판정합니다.',
    };
  }

  return {
    location,
    db,

    async issueTicket(input = {}) {
      guardBody(input, ISSUE_KEYS);
      const eventId = pickEventId(input.eventId);
      const teamSize = pickInt(input.teamSize, 'teamSize', 2, 4);
      const paidAmount = pickInt(input.paidAmount, 'paidAmount', 1, 100_000_000);
      const hasPrior = input.priorCode !== undefined && input.priorCode !== null && input.priorCode !== '';
      // 이전 방문 여부를 묻지도 확인하지도 않았다면(priorCode · revisitChoice 모두 생략) 확인 불가로 남긴다.
      const choice = input.revisitChoice === undefined ? (hasPrior ? 'present_prior_code' : 'unknown_unpresented') : input.revisitChoice;
      if (typeof choice !== 'string' || !REVISIT_CHOICES.includes(choice)) {
        throw new QuoteError(400, 'invalid_revisitChoice', `revisitChoice 값이 올바르지 않습니다: ${safeValueLabel(choice)}`);
      }
      if (choice === 'present_prior_code' && !hasPrior) {
        throw new QuoteError(400, 'prior_code_required', '이전 티켓 코드를 제시하는 경우 priorCode가 필요합니다.');
      }
      if (choice !== 'present_prior_code' && hasPrior) {
        throw new QuoteError(400, 'invalid_revisitChoice', 'priorCode는 revisitChoice가 present_prior_code일 때만 받습니다.');
      }
      const priorCode = choice === 'present_prior_code' ? normalizeTicketCode(secret, input.priorCode, 'priorCode') : null;
      const revisitStatus = CHOICE_TO_STATUS[choice];
      let idempotencyKey = null;
      if (input.idempotencyKey !== undefined) {
        if (typeof input.idempotencyKey !== 'string' || !IDEMPOTENCY_KEY_RE.test(input.idempotencyKey)) {
          throw new QuoteError(400, 'invalid_idempotencyKey', 'idempotencyKey는 영문 · 숫자 · . _ : - 1~64자여야 합니다.');
        }
        idempotencyKey = hashIdempotencyKey(secret, input.idempotencyKey);
      }

      for (let attempt = 0; ; attempt += 1) {
        const code = makeTicketCode(secret);
        let replay = null;
        try {
          replay = await withBusyRetry(() => inTransaction(db, 'BEGIN IMMEDIATE', () => {
            // 같은 멱등성 키의 재시도: 이전 코드 대조보다 먼저 본다(첫 요청이 이미 그 코드를 대조에 썼으므로).
            if (idempotencyKey) {
              const existing = q.byIdempotencyKey.get(idempotencyKey);
              if (existing) {
                // 재방문 대조 방식과 근거 티켓까지 같아야 같은 요청이다.
                const requestedPriorId = priorCode ? (findByCode(priorCode)?.id ?? -1) : null;
                const existingPriorId = existing.priorTicketId === null ? null : Number(existing.priorTicketId);
                if (existing.eventId !== eventId || Number(existing.teamSize) !== teamSize || Number(existing.paidAmount) !== paidAmount
                  || existing.revisitStatus !== revisitStatus || existingPriorId !== requestedPriorId) {
                  throw new QuoteError(409, 'idempotency_conflict', '같은 멱등성 키로 다른 발급 요청이 이미 처리됐습니다.');
                }
                // 아직 쓰지 않은 티켓이면 첫 응답의 코드를 잃어버린 재시도로 보고 새 코드로 원자적으로 바꾼다(옛 코드는 무효).
                let rotatedCode = null;
                if (existing.status === 'issued') {
                  const changed = Number(q.rotateCode.run(hashCode(code), code.slice(0, CODE_PREFIX.length + 3), existing.id).changes);
                  if (changed === 1) rotatedCode = code;
                }
                return { ...existing, rotatedCode };
              }
            }
            let priorTicketId = null;
            if (priorCode) {
              const prior = findByCode(priorCode);
              if (!prior) throw new QuoteError(400, 'prior_code_not_found', '제시한 이전 티켓 코드가 발급 기록에 없습니다.');
              if (prior.eventId === eventId) throw new QuoteError(409, 'prior_code_same_event', '같은 행사의 티켓은 재방문 근거가 될 수 없습니다.');
              if (prior.status !== 'checked_in') throw new QuoteError(409, 'prior_code_not_checked_in', '실제로 입장(체크인)한 유료 티켓만 재방문 근거로 인정합니다.');
              if (q.priorUsed.get(prior.id)) throw new QuoteError(409, 'prior_code_already_matched', '이 이전 티켓 코드는 이미 다른 재방문 대조에 쓰였습니다.');
              priorTicketId = prior.id;
            }
            q.insert.run(eventId, hashCode(code), code.slice(0, CODE_PREFIX.length + 3), teamSize, paidAmount, priorTicketId, revisitStatus, now(), idempotencyKey);
            return null;
          }));
        } catch (error) {
          // prior_ticket_id UNIQUE가 마지막 방어선: 동시 요청 두 건이 같은 1차 코드를 쓰면 하나만 들어간다
          if (isUniqueViolation(error) && /prior_ticket_id/.test(String(error.message))) {
            throw new QuoteError(409, 'prior_code_already_matched', '이 이전 티켓 코드는 이미 다른 재방문 대조에 쓰였습니다.');
          }
          // 코드 해시 충돌(사실상 없음)이면 새 코드로. 같은 멱등성 키가 동시에 들어온 경우도 다음 시도에서 기존 행을 찾는다.
          if (isUniqueViolation(error) && attempt < 3) continue;
          throw error;
        }
        if (replay) {
          // DB에는 해시만 있으므로 옛 코드를 다시 보여 줄 수 없다. 미사용이면 새 코드로 바꿔 한 번 보여 주고, 이미 쓴 티켓이면 코드를 주지 않는다.
          const rotated = replay.rotatedCode !== null;
          return {
            issued: false,
            idempotentReplay: true,
            codeRotated: rotated,
            code: rotated ? replay.rotatedCode : null,
            codePrefix: rotated ? replay.rotatedCode.slice(0, CODE_PREFIX.length + 3) : replay.codePrefix,
            ...(rotated ? { codeShownOnce: true } : {}),
            eventId,
            teamSize,
            paidAmount,
            status: replay.status,
            revisitStatus: replay.revisitStatus,
            personalDataStored: false,
            notice: rotated
              ? '같은 요청이 이미 처리돼 아직 쓰지 않은 티켓의 코드를 새 코드로 바꿨습니다. 앞서 받은 코드는 더 이상 쓸 수 없고, 이 코드는 지금 한 번만 보여 드립니다.'
              : '같은 요청이 이미 처리됐고 티켓을 이미 쓰거나 환불해 코드를 다시 보여 드리지 않습니다.',
          };
        }
        return {
          issued: true,
          idempotentReplay: false,
          code,
          codePrefix: code.slice(0, CODE_PREFIX.length + 3),
          codeShownOnce: true,
          eventId,
          teamSize,
          paidAmount,
          revisitStatus,
          personalDataStored: false,
          notice: '이 코드는 지금 한 번만 보여 드립니다. 서버에는 코드의 해시만 남고 이름·연락처는 받지 않습니다.',
        };
      }
    },

    async checkInTicket(input = {}) {
      guardBody(input, CHECKIN_KEYS);
      const eventId = pickEventId(input.eventId);
      const code = normalizeTicketCode(secret, input.code);
      const t = now();
      const row = await withBusyRetry(() => inTransaction(db, 'BEGIN IMMEDIATE', () => {
        const ticket = findByCode(code);
        if (!ticket) throw new QuoteError(404, 'ticket_not_found', '발급 기록에 없는 티켓 코드입니다.');
        if (ticket.eventId !== eventId) throw new QuoteError(409, 'event_mismatch', '다른 행사의 티켓입니다.');
        if (ticket.status === 'checked_in') throw new QuoteError(409, 'already_checked_in', '이미 입장 처리한 티켓입니다.');
        if (ticket.status === 'refunded') throw new QuoteError(409, 'ticket_refunded', '환불된 티켓입니다.');
        q.checkIn.run(t, ticket.id);
        return ticket;
      }));
      return { checkedIn: true, eventId, revisitStatus: row.revisitStatus, checkedInAt: new Date(t).toISOString() };
    },

    async markRefunded(input = {}) {
      guardBody(input, REFUND_TICKET_KEYS);
      const eventId = pickEventId(input.eventId);
      const code = normalizeTicketCode(secret, input.code);
      if (input.forceIncident !== undefined && typeof input.forceIncident !== 'boolean') {
        throw new QuoteError(400, 'invalid_forceIncident', 'forceIncident는 true 또는 false여야 합니다.');
      }
      const forceIncident = input.forceIncident === true;
      const result = await withBusyRetry(() => inTransaction(db, 'BEGIN IMMEDIATE', () => {
        const ticket = findByCode(code);
        if (!ticket) throw new QuoteError(404, 'ticket_not_found', '발급 기록에 없는 티켓 코드입니다.');
        if (ticket.eventId !== eventId) throw new QuoteError(409, 'event_mismatch', '다른 행사의 티켓입니다.');
        if (ticket.status === 'refunded') throw new QuoteError(409, 'ticket_refunded', '이미 환불된 티켓입니다.');
        if (ticket.status === 'checked_in' && !forceIncident) {
          throw new QuoteError(409, 'already_checked_in', '입장한 티켓은 주최 측 안전 중단(forceIncident)일 때만 환불 처리합니다.');
        }
        q.refund.run(forceIncident ? 1 : 0, ticket.id);
        const demoted = Number(q.demoteFollowers.run(ticket.id).changes);
        return { previousStatus: ticket.status, demoted };
      }));
      // 사고 여부는 입장 상태가 아니라 환불 사유(주최 측 안전 중단)로 정한다.
      return {
        refunded: true,
        eventId,
        previousStatus: result.previousStatus,
        incident: Boolean(forceIncident),
        revisitsDemotedToUnknown: result.demoted,
      };
    },

    async summarizeEvent(eventId) {
      const id = pickEventId(eventId);
      return withBusyRetry(() => inTransaction(db, 'BEGIN', () => summarize(id)));
    },

    async listEvents() {
      return withBusyRetry(() => inTransaction(db, 'BEGIN', () => {
        const events = q.events.all().map((r) => summarize(r.eventId));
        return { events, eventCount: events.length };
      }));
    },

    close() {
      if (db.isOpen) db.close();
    },
  };
}
