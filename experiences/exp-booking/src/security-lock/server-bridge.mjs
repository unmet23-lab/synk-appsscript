// 출시 전 보안 잠금 서버 브리지: 검수를 마친 6개 핵심 모듈을 손대지 않고 HTTP 서버와 운영자 화면에 잇는다.
// 기본은 결제와 이메일 모두 prelaunch_stub(실결제와 실발송은 403 잠금 오류)이고, 디스크 개인정보 금고도 만들지 않는다.
// live는 서버를 여는 순간 6대 기동 검증을 동기로 돌려 하나라도 빠지면 서버를 열지 않는다(Fail-Closed).
// mock은 로컬 시험 전용으로, 일회용 키와 메모리 어댑터만 쓴다. 외부 패키지와 외부 네트워크 요청은 0건이다.

import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync } from 'node:sqlite';
import { SecurityLockError, createEnvelopeCrypto, maskSensitive } from './envelope-crypto.mjs';
import { HOST_REASONS, ORDER_ID_RE, PRODUCT_TEAM_RANGES } from './payment-outbox.mjs';
import {
  FailClosedBootError, assertLiveLaunchReady, assertLiveAdapterShape, resolveLaunchConfigFromEnv, buildRuntimeReadiness, LIVE_ADAPTER_METHODS,
  PRELAUNCH_MODE, LIVE_MODE,
} from './fail-closed-gate.mjs';
import { createSecurityLock } from './index.mjs';
import { openTicketStore, EVENT_ID_RE, PII_FORBIDDEN_KEYS, normalizeTicketCode, hashCode, hashIdempotencyKey } from '../ticket-store.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_VAULT_DATA_FILE = path.join(HERE, '..', '..', '.data', 'pii-vault.sqlite');
export const DEFAULT_EVENT_CATALOG_DATA_FILE = path.join(HERE, '..', '..', '.data', 'event-catalog.sqlite');
/** 결제 아웃박스가 자동 발권에 쓰는 멱등성 키 접두어(티켓 저장소에는 이 키의 HMAC 해시만 남는다) */
export const PAID_TICKET_KEY_PREFIX = 'pg-order:';
// 결제 발권 티켓 표식 표(티켓 저장소 파일 안, 개인정보 없이 멱등성 키 해시와 주문 번호만 둔다)
const PAID_MARKER_TABLE = 'paid_ticket_origin';
const PII_KEYS_LOWER = new Set([...PII_FORBIDDEN_KEYS, 'rrn'].map((k) => k.toLowerCase()));
export const BRIDGE_MODES = Object.freeze([PRELAUNCH_MODE, 'mock', LIVE_MODE]);
export const SECURITY_LOCK_MODULE_COUNT = 6;
export const REHEARSAL_RATE_LIMIT_PER_MINUTE = 10;
const MINUTE_MS = 60_000;
/** 확인 메일 링크가 가리키는 서버 주소. 브라우저로 열면 확인 버튼 화면, Accept: application/json이면 JSON을 준다. */
export const DEFAULT_VERIFY_BASE_URL = '/experience/verify-email';
/** 결과 객체에 실을 HTTP 상태(열거되지 않아 응답 본문에는 실리지 않는다) */
export const HTTP_STATUS = Symbol.for('synk.exp-booking.httpStatus');
export const WEBHOOK_SECRET_ENV = 'EXPERIENCE_WEBHOOK_SECRET';
const WEBHOOK_SECRET_RE = /^\S{16,512}$/;
const MEMORY_LOCATIONS = new Set([null, undefined, '', ':memory:']);
// 금고 열기 옵션 가운데 바깥에서 덮어쓰면 안 되는 항목(파일 위치와 암호 도구는 브리지만 정한다)
const VAULT_OPTION_DENY = Object.freeze(['dataFile', 'crypto', 'now', 'operatorAuth']);
// 정적 기동 검증에서 런타임 준비 상태(4~6번)는 통과로 두고 1~3번만 본다
const STATIC_READINESS = Object.freeze({
  lightweightPurgeActive: true, dailyPurgeActive: true, cumulativeSubjectCount: 0, requiredAuditRetentionYears: 1, auditStoreReady: true,
  auditCheckpointsReady: true, auditRetentionYears: 1, ledgerReady: true, outboxReady: true, webhookTableReady: true, ticketStoreReady: true,
});
const STATIC_CHECK_IDS = new Set(['1_prelaunch_lock_verified', '2_key_formats', '3_tls']);

const KEY_FIELDS = Object.freeze([
  'kekCurrent', 'kekCurrentVersion', 'kekPrev', 'kekPrevVersion', 'hmacCurrent', 'hmacCurrentVersion', 'hmacPrev', 'hmacPrevVersion',
]);
const STATIC_LAUNCH_FIELDS = Object.freeze([
  'lockVerified', 'reviewSealSha256', 'expectedReviewSealSha256', 'pgSecretKey', 'emailApiKey', 'tlsVersion', 'httpsOnly',
]);

/** 6대 기동 조건의 화면 라벨(fail-closed-gate.mjs의 id와 같은 순서) */
export const SIX_CHECK_LABELS = Object.freeze({
  '1_prelaunch_lock_verified': '보안 잠금 검증과 교차 검수 봉인',
  '2_key_formats': '암호화 키와 외부 연동 비밀키 형식',
  '3_tls': 'HTTPS 전용 접속과 TLS 1.3 확인',
  '4_purge_schedulers': '만료 자료 자동 파기 예약 동작',
  '5_audit': '감사 해시 체인과 보존 기간 준비',
  '6_stores': '티켓 저장소와 원장 아웃박스 준비',
});
const SIX_CHECK_IDS = Object.freeze(Object.keys(SIX_CHECK_LABELS));

/** 모의 종단간 점검 6단계 라벨 */
export const REHEARSAL_STEP_LABELS = Object.freeze({
  envelope_crypto: '봉투 암호화와 키 회전 준비',
  double_optin: '이메일 이중 확인과 재사용 차단',
  payment_and_outbox: '모의 결제 검증과 티켓 자동 발권',
  refund_and_purge: '취소 환불 아웃박스와 만료 파기',
  audit_chain: '감사 로그 해시 체인 무결성',
  fail_closed_gate: '필수 조건 누락 시 실서비스 기동 차단',
});

// 화면과 응답에 싣는 6대 조건 설명(비밀값, 키 길이, 키 일부를 절대 싣지 않는다)
const CHECK_DETAILS = Object.freeze({
  '1_prelaunch_lock_verified': {
    ok: '보안 잠금 검증 표시와 교차 검수 봉인 해시가 기대값과 일치합니다.',
    no: '보안 잠금 검증 표시와 교차 검수 봉인 해시(64자)가 기대값과 정확히 맞아야 합니다.',
  },
  '2_key_formats': {
    ok: '암호화 키와 블라인드 인덱스 키, 결제와 이메일 연동 비밀키, 웹훅 비밀키가 모두 형식에 맞습니다.',
    no: '32바이트 암호화 키와 블라인드 인덱스 키, 결제와 이메일 연동 비밀키, 16자 이상 웹훅 비밀키가 모두 형식에 맞아야 합니다.',
  },
  '3_tls': {
    ok: 'TLS 1.3 HTTPS 전용 접속을 실행 환경에서 확인했고 운영자 인증이 준비됐습니다.',
    no: 'TLS 1.3 HTTPS 전용 접속을 실제 실행 환경에서 확인하고 운영자 인증을 준비해야 합니다.',
  },
  '4_purge_schedulers': {
    ok: '5분 경량 정리와 매일 03시 파기 예약이 오류 없이 돌고 있습니다.',
    no: '5분 경량 정리와 매일 03시 파기 예약이 오류 없이 돌고 있어야 합니다.',
  },
  '5_audit': {
    ok: '감사 해시 체인 저장소와 체크포인트, 필요한 보존 기간이 준비됐습니다.',
    no: '감사 해시 체인 저장소와 체크포인트, 누적 정보주체 수에 맞는 보존 기간이 준비돼야 합니다.',
  },
  '6_stores': {
    ok: '티켓 저장소와 계약 원장, 아웃박스, 웹훅 표가 모두 준비됐습니다.',
    no: '티켓 저장소와 계약 원장, 아웃박스, 웹훅 표가 모두 준비돼야 합니다.',
  },
});
const VAULT_CLOSED_NOTE = '출시 전 잠금 상태라 개인정보 금고를 아직 열지 않았습니다.';

const pick = (source, keys) => {
  const out = {};
  for (const k of keys) if (source[k] !== undefined) out[k] = source[k];
  return out;
};

function assertBodyKeys(body, allowed) {
  for (const key of Object.keys(body ?? {})) {
    // 키 이름에 원문 이메일이나 토큰이 들어와도 응답에 되비치지 않게 문구를 고정한다
    if (!allowed.includes(key)) throw new SecurityLockError(400, 'unknown_field', '받지 않는 항목이 포함되어 있습니다.');
  }
}

function resolveVaultDataFile(options, sl) {
  if (sl.vaultDataFile !== undefined) return sl.vaultDataFile;
  if (options.dataFile === null) return null;
  if (typeof options.dataFile === 'string') return path.join(path.dirname(options.dataFile), 'pii-vault.sqlite');
  return DEFAULT_VAULT_DATA_FILE;
}

/** 일회용 32바이트 키 두 벌(v1 이전, v2 현재). 끝나면 wipe()로 0으로 지운다. */
function oneTimeKeys() {
  const raw = { kekV1: randomBytes(32), kekV2: randomBytes(32), hmacV1: randomBytes(32), hmacV2: randomBytes(32) };
  return {
    raw,
    lockKeys: {
      kekCurrent: raw.kekV2, kekCurrentVersion: 'v2', kekPrev: raw.kekV1, kekPrevVersion: 'v1',
      hmacCurrent: raw.hmacV2, hmacCurrentVersion: 'v2', hmacPrev: raw.hmacV1, hmacPrevVersion: 'v1',
    },
    wipe() { for (const b of Object.values(raw)) b.fill(0); },
  };
}

const isMemoryLocation = (v) => MEMORY_LOCATIONS.has(v);
const validWebhookSecret = (v) => (typeof v === 'string' && WEBHOOK_SECRET_RE.test(v) ? v : null);

/** 오류를 개인정보와 비밀값을 가린 한 줄로 남긴다(삼키지 않는다) */
function logMasked(what, orderId, error) {
  const masked = maskSensitive(error instanceof Error ? error : new Error(String(error)));
  const label = `${masked?.code ?? 'error'}: ${masked?.message ?? ''}`.slice(0, 300);
  console.error(`[exp-booking] ${what} 실패${orderId ? ` (주문 ${orderId})` : ''}: ${label}`);
}

/** 행사 일정 한 건을 검증해 고정된 사본으로 돌려준다(시각은 서버가 정한 값만 쓴다) */
function normalizeEvent(eventId, entry) {
  if (typeof eventId !== 'string' || !EVENT_ID_RE.test(eventId)) {
    throw new SecurityLockError(400, 'invalid_eventId', '행사 번호 형식이 올바르지 않습니다.');
  }
  const e = entry && typeof entry === 'object' ? entry : {};
  if (typeof e.product !== 'string' || !Object.hasOwn(PRODUCT_TEAM_RANGES, e.product)) {
    throw new SecurityLockError(400, 'invalid_product', '상품 이름이 올바르지 않습니다.');
  }
  const { eventStartAtMs: start, eventEndAtMs: end } = e;
  if (!Number.isSafeInteger(start) || start <= 0) throw new SecurityLockError(400, 'invalid_eventStartAtMs', '행사 시작 시각이 올바르지 않습니다.');
  if (!Number.isSafeInteger(end) || end <= start) throw new SecurityLockError(400, 'invalid_eventEndAtMs', '행사 종료 시각은 시작 시각보다 늦어야 합니다.');
  return Object.freeze({ eventId, product: e.product, eventStartAtMs: start, eventEndAtMs: end });
}

function buildEventCatalog(source) {
  const catalog = new Map();
  if (source === undefined || source === null) return catalog;
  const entries = source instanceof Map ? [...source.entries()] : (typeof source === 'object' ? Object.entries(source) : null);
  if (!entries) throw new SecurityLockError(500, 'invalid_event_catalog', '행사 일정표는 맵이나 객체여야 합니다.');
  try {
    for (const [id, entry] of entries) catalog.set(id, normalizeEvent(id, entry));
  } catch (error) {
    if (error instanceof SecurityLockError) throw new SecurityLockError(500, 'invalid_event_catalog', '행사 일정표에 올바르지 않은 행사가 있습니다.');
    throw error;
  }
  return catalog;
}

/**
 * 실제 어댑터를 일반 객체로 감싼다(Proxy를 쓰지 않아 Object.freeze된 어댑터도 그대로 받는다).
 * 원래 어댑터의 함수는 원래 객체에 묶어 넘기고, 값은 읽을 때마다 원래 객체에서 가져온다.
 * 필수 기능을 부를 때 onCall(side)를 먼저 불러 격리 점검이 자기 범위 안의 외부 호출만 셀 수 있게 한다.
 */
export function wrapAdapter(adapter, side, onCall) {
  if (!adapter || typeof adapter !== 'object') return adapter;
  const counted = LIVE_ADAPTER_METHODS[side] ?? [];
  const wrapped = {};
  const seen = new Set();
  for (let o = adapter; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
    for (const name of Object.getOwnPropertyNames(o)) {
      if (name === 'constructor' || seen.has(name)) continue;
      seen.add(name);
      const value = Reflect.get(adapter, name);
      if (typeof value === 'function') {
        const bound = counted.includes(name)
          ? (...args) => { onCall?.(side); return Reflect.apply(Reflect.get(adapter, name), adapter, args); }
          : (...args) => Reflect.apply(Reflect.get(adapter, name), adapter, args);
        Object.defineProperty(wrapped, name, { value: bound, enumerable: true });
      } else {
        Object.defineProperty(wrapped, name, { get: () => Reflect.get(adapter, name), enumerable: true });
      }
    }
  }
  return wrapped;
}

/**
 * 확인 메일 링크 주소 검증. 한 개의 슬래시로 시작하는 서버 경로나 https 절대 주소만 받고,
 * 프로토콜 상대 주소(//), 공백과 제어 문자, 쿼리와 해시, 사용자 정보가 섞인 값은 조용히 넘기지 않고 기동을 거부한다.
 */
export function resolveVerifyBaseUrl(value) {
  if (value === undefined || value === null) return DEFAULT_VERIFY_BASE_URL;
  const invalid = () => new SecurityLockError(500, 'invalid_verify_base_url', '확인 메일 링크 주소는 서버 경로나 https 주소여야 합니다.');
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) throw invalid();
  // 공백, 제어 문자, 역슬래시는 브라우저마다 다르게 풀려 다른 사이트로 새는 주소가 될 수 있다
  if (/[\s\x00-\x1f\x7f\\]/.test(value)) throw invalid();
  if (value.startsWith('/')) {
    if (!/^\/(?!\/)[^\s?#]*$/.test(value)) throw invalid();
    return value;
  }
  let url;
  try { url = new URL(value); } catch { throw invalid(); }
  if (url.protocol !== 'https:' || !/^https:\/\/[^/]/i.test(value) || url.search || url.hash || value.includes('?') || value.includes('#')
    || url.username || url.password || !url.hostname) throw invalid();
  return value;
}

/** 행사 일정표 저장 위치: 명시 값, 시험(dataFile: null)은 메모리, dataFile을 줬으면 같은 폴더, 아니면 기본 파일 */
export function resolveEventCatalogDataFile(options = {}) {
  const sl = options.securityLock && typeof options.securityLock === 'object' ? options.securityLock : {};
  if (sl.eventCatalogDataFile !== undefined) return sl.eventCatalogDataFile === null ? ':memory:' : sl.eventCatalogDataFile;
  if (options.dataFile === null) return ':memory:';
  if (typeof options.dataFile === 'string') return path.join(path.dirname(options.dataFile), 'event-catalog.sqlite');
  return DEFAULT_EVENT_CATALOG_DATA_FILE;
}

const EVENT_CATALOG_SQL = `CREATE TABLE IF NOT EXISTS event_catalog (
  event_id TEXT PRIMARY KEY,
  product TEXT NOT NULL,
  event_start_at_ms INTEGER NOT NULL,
  event_end_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);`;

/** 운영자가 등록한 행사 일정을 재기동 뒤에도 남기는 전용 SQLite 파일(WAL, synchronous FULL) */
function openEventCatalogStore(location, { now }) {
  if (location !== ':memory:') mkdirSync(path.dirname(location), { recursive: true });
  const db = new DatabaseSync(location);
  try {
    db.exec('PRAGMA busy_timeout = 2000;');
    if (location !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = FULL;');
    db.exec(EVENT_CATALOG_SQL);
  } catch (error) {
    if (db.isOpen) db.close();
    throw error;
  }
  const all = db.prepare('SELECT event_id, product, event_start_at_ms, event_end_at_ms FROM event_catalog ORDER BY event_id');
  const insertIfMissing = db.prepare('INSERT OR IGNORE INTO event_catalog (event_id, product, event_start_at_ms, event_end_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?)');
  const upsert = db.prepare(`INSERT INTO event_catalog (event_id, product, event_start_at_ms, event_end_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(event_id) DO UPDATE SET product = excluded.product, event_start_at_ms = excluded.event_start_at_ms,
    event_end_at_ms = excluded.event_end_at_ms, updated_at_ms = excluded.updated_at_ms`);
  return {
    location,
    db,
    loadAll() {
      return all.all().map((r) => normalizeEvent(r.event_id, {
        product: r.product, eventStartAtMs: Number(r.event_start_at_ms), eventEndAtMs: Number(r.event_end_at_ms),
      }));
    },
    seed(event) { insertIfMissing.run(event.eventId, event.product, event.eventStartAtMs, event.eventEndAtMs, now()); },
    save(event) { upsert.run(event.eventId, event.product, event.eventStartAtMs, event.eventEndAtMs, now()); },
    close() { if (db.isOpen) db.close(); },
  };
}

/** 티켓 저장소의 코드 체크섬 · 멱등성 키 HMAC 비밀값(저장소 파일의 meta 표). 읽을 수 없는 저장소면 null. */
function readTicketSecret(ticketStore) {
  try {
    const row = ticketStore?.db?.prepare("SELECT value FROM meta WHERE key = 'hmac_secret'").get();
    return row && typeof row.value === 'string' && /^[0-9a-f]{64}$/.test(row.value) ? Buffer.from(row.value, 'hex') : null;
  } catch {
    return null;
  }
}

function ensurePaidMarkerTable(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS ${PAID_MARKER_TABLE} (
    idempotency_hash TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    created_at_ms INTEGER NOT NULL
  );`);
}

/**
 * 결제 런타임에 넘길 티켓 저장소 감싸개. 자동 발권(멱등성 키가 pg-order:로 시작) 직전에 같은 저장소 파일에
 * 「이 키 해시로 발급된 티켓은 이 주문의 결제 티켓」이라는 표식을 먼저 확정한다. 표식을 못 남기면 발권하지 않는다.
 * 나머지 기능은 원래 저장소의 현재 함수를 그대로 쓴다(시험의 함수 바꿔 끼우기도 그대로 반영된다).
 */
function paidMarkingTicketStore(ticketStore, secret, now) {
  if (!secret || !ticketStore?.db) return ticketStore;
  ensurePaidMarkerTable(ticketStore.db);
  const insert = ticketStore.db.prepare(`INSERT OR IGNORE INTO ${PAID_MARKER_TABLE} (idempotency_hash, order_id, created_at_ms) VALUES (?, ?, ?)`);
  const wrapped = Object.create(ticketStore);
  wrapped.issueTicket = async (input = {}) => {
    const key = input && typeof input === 'object' ? input.idempotencyKey : undefined;
    if (typeof key === 'string' && key.startsWith(PAID_TICKET_KEY_PREFIX)) {
      insert.run(hashIdempotencyKey(secret, key), key.slice(PAID_TICKET_KEY_PREFIX.length), now());
    }
    return ticketStore.issueTicket(input);
  };
  return wrapped;
}

/** live 실제 어댑터의 종류와 모양만 본다(금고를 열기 전) */
function assertLiveAdapterKind(adapter, side, kind) {
  if (!adapter) throw new SecurityLockError(500, 'live_adapter_missing', `${kind} 실제 어댑터가 주입되지 않아 열지 않습니다.`);
  if (adapter.isMock === true) throw new SecurityLockError(500, 'mock_adapter_forbidden_in_live', `${kind} 모의 어댑터는 실서비스 모드에서 쓸 수 없습니다.`);
  if (adapter.isPrelaunchStub === true) throw new SecurityLockError(500, 'stub_adapter_in_live', `${kind} 잠금 스텁으로는 실서비스 모드를 열 수 없습니다.`);
  assertLiveAdapterShape(adapter, side, kind);
}

/**
 * live 기동의 정적 사전 검증. 금고 파일을 열기 전에 돌아서, 실패하면 기존 디스크 금고의 행과 WAL을 1바이트도 건드리지 않는다.
 * 모드 혼합과 어댑터 종류는 SecurityLockError로, 나머지(봉인, 키, 웹훅 비밀키, TLS, 메모리 DB, 결제와 이메일 짝)는 모아서 FailClosedBootError로 던진다.
 */
export function assertStaticLivePrerequisites({
  paymentMode, emailMode, vaultDataFile, ticketStore, keys = {}, launchConfig = {}, webhookSecret = null, livePaymentAdapter = null, liveEmailAdapter = null,
} = {}) {
  if ((paymentMode === LIVE_MODE || emailMode === LIVE_MODE) && (paymentMode === 'mock' || emailMode === 'mock')) {
    throw new SecurityLockError(500, 'mock_adapter_forbidden_in_live', '실서비스 모드와 모의 어댑터를 함께 쓸 수 없습니다.');
  }
  if (paymentMode === LIVE_MODE) assertLiveAdapterKind(livePaymentAdapter, 'payment', '결제');
  if (emailMode === LIVE_MODE) assertLiveAdapterKind(liveEmailAdapter, 'email', '이메일');
  const missing = [];
  const add = (id, detail) => { if (!missing.some((m) => m.id === id)) missing.push({ id, detail }); };
  if (paymentMode === LIVE_MODE && emailMode !== LIVE_MODE) {
    add('1_prelaunch_lock_verified', '실서비스 결제는 이메일 이중 확인도 함께 live 모드로 켜야 합니다.');
  }
  try {
    assertLiveLaunchReady({
      ...keys, ...launchConfig, ...STATIC_READINESS,
      paymentMode: paymentMode === LIVE_MODE ? LIVE_MODE : PRELAUNCH_MODE, emailMode: emailMode === LIVE_MODE ? LIVE_MODE : PRELAUNCH_MODE,
    });
  } catch (error) {
    if (!(error instanceof FailClosedBootError)) throw error;
    for (const m of error.missing) if (STATIC_CHECK_IDS.has(m.id)) add(m.id, m.detail);
  }
  if (paymentMode === LIVE_MODE && !validWebhookSecret(webhookSecret)) {
    add('2_key_formats', '실서비스 결제에는 16자 이상 공백 없는 웹훅 비밀키가 필요합니다.');
  }
  if (isMemoryLocation(vaultDataFile) || !ticketStore || ticketStore.location === ':memory:') {
    add('6_stores', '실서비스 모드는 메모리 DB로 열 수 없습니다. 영구 디스크 경로가 필요합니다.');
  }
  if (missing.length > 0) throw new FailClosedBootError(missing);
}

/**
 * @param {{ options?: object, ticketStore?: object, env?: object, now?: () => number, operatorAuthReady?: boolean, tlsTransportVerified?: boolean,
 *   rehearsalOpenLock?: Function }} args
 *   tlsTransportVerified: 서버가 실제 TLS 1.3 HTTPS로 열렸거나 신뢰 프록시가 TLS를 끝낸다고 확인된 경우만 true.
 *   rehearsalOpenLock: 시험 전용. 격리 점검 환경을 여는 함수를 바꿔 끼운다.
 */
export function createSecurityLockBridge({
  options = {}, ticketStore = null, env = process.env, now = Date.now, operatorAuthReady = false, tlsTransportVerified = false, rehearsalOpenLock = null,
} = {}) {
  const sl = options.securityLock && typeof options.securityLock === 'object' ? options.securityLock : {};
  const envSource = sl.env ?? options.env ?? env ?? {};
  // 잘못된 형식의 키 환경 변수는 여기서 바로 FailClosedBootError로 거부된다
  const envConfig = resolveLaunchConfigFromEnv(envSource);
  const paymentMode = sl.paymentMode ?? envConfig.paymentMode ?? PRELAUNCH_MODE;
  const emailMode = sl.emailMode ?? envConfig.emailMode ?? PRELAUNCH_MODE;
  if (!BRIDGE_MODES.includes(paymentMode) || !BRIDGE_MODES.includes(emailMode)) {
    throw new SecurityLockError(500, 'invalid_mode', '결제와 이메일 모드는 prelaunch_stub, mock, live 가운데 하나여야 합니다.');
  }
  const anyLive = paymentMode === LIVE_MODE || emailMode === LIVE_MODE;
  const anyMock = !anyLive && (paymentMode === 'mock' || emailMode === 'mock');
  if (anyLive && (paymentMode === 'mock' || emailMode === 'mock')) {
    throw new SecurityLockError(500, 'mock_adapter_forbidden_in_live', '실서비스 모드와 모의 어댑터를 함께 쓸 수 없습니다.');
  }

  // 키는 명시 주입(securityLock.keys)이 있으면 그것만, 없으면 환경 변수에서 읽는다
  const configuredKeys = sl.keys && typeof sl.keys === 'object' ? { ...sl.keys } : pick(envConfig, KEY_FIELDS);
  const explicitLaunch = sl.launchConfig && typeof sl.launchConfig === 'object' ? sl.launchConfig : {};
  const launchConfig = {
    ...pick(envConfig, STATIC_LAUNCH_FIELDS),
    ...Object.fromEntries(Object.entries(explicitLaunch).filter(([k]) => !KEY_FIELDS.includes(k))),
    // TLS 실행 확인은 설정이 true이고 서버가 실제 TLS 1.3으로 열렸을(또는 신뢰 프록시가 TLS를 끝낼) 때만 인정한다.
    // 운영자 인증은 서버가 유효한 키를 가졌을 때만 준비로 본다.
    tlsRuntimeVerified: explicitLaunch.tlsRuntimeVerified === true && tlsTransportVerified === true,
    operatorAuthReady: operatorAuthReady === true,
  };
  // 금고 파일 위치와 암호 도구는 바깥 옵션으로 덮어쓸 수 없다
  const vaultOptions = sl.vaultOptions && typeof sl.vaultOptions === 'object'
    ? Object.fromEntries(Object.entries(sl.vaultOptions).filter(([k]) => !VAULT_OPTION_DENY.includes(k)))
    : {};
  const verifyBaseUrl = resolveVerifyBaseUrl(sl.verifyBaseUrl);
  const configuredWebhookSecret = validWebhookSecret(sl.webhookSecret ?? envSource[WEBHOOK_SECRET_ENV]);
  const seedCatalog = buildEventCatalog(sl.eventCatalog);
  // 행사 일정표의 메모리 사본. 결제가 켜지면 아래에서 전용 SQLite 파일의 값으로 다시 채운다.
  const eventCatalog = new Map(seedCatalog);
  let eventCatalogStore = null;
  // 격리 점검 범위(AsyncLocalStorage). 실제 어댑터 호출은 지금 이 범위 안에서 일어난 것만 그 점검의 외부 호출로 센다.
  const rehearsalScope = new AsyncLocalStorage();
  const countRehearsalExternal = () => {
    const scope = rehearsalScope.getStore();
    if (scope && scope.active === true) scope.externalCalls += 1;
  };

  let runtime = null;
  let mockKeys = null;
  let mockKeysWiped = false;
  let webhookSecret = configuredWebhookSecret;
  // 런타임 금고가 실제로 열린 위치(6_stores 판정에 쓴다)
  let runtimeVaultFile = null;
  const wipeMockKeys = () => {
    if (!mockKeys) return;
    mockKeys.kekCurrent.fill(0);
    mockKeys.hmacCurrent.fill(0);
    mockKeysWiped = true;
  };
  const ticketSecret = readTicketSecret(ticketStore);
  // 결제 런타임에는 티켓 저장소를 그대로 넘기지 않고, 자동 발권 직전에 결제 발권 표식을 먼저 남기는 감싸개를 넘긴다.
  // 표식 표는 기동 검증을 통과한 뒤에만 만든다(거부된 기동은 티켓 저장소를 1바이트도 바꾸지 않는다).
  const runtimeTicketStoreFor = () => (ticketStore && paymentMode !== PRELAUNCH_MODE ? paidMarkingTicketStore(ticketStore, ticketSecret, now) : ticketStore);
  if (anyLive) {
    const vaultDataFile = resolveVaultDataFile(options, sl);
    runtimeVaultFile = vaultDataFile;
    // 금고를 열기 전에 정적 조건부터 본다. 실패하면 기존 디스크 금고는 열지도 않는다.
    assertStaticLivePrerequisites({
      paymentMode, emailMode, vaultDataFile, ticketStore, keys: configuredKeys, launchConfig, webhookSecret,
      livePaymentAdapter: sl.livePaymentAdapter ?? null, liveEmailAdapter: sl.liveEmailAdapter ?? null,
    });
    runtime = createSecurityLock({
      dataFile: vaultDataFile, keys: configuredKeys, ticketStore: runtimeTicketStoreFor(), paymentMode, emailMode, verifyBaseUrl,
      livePaymentAdapter: wrapAdapter(sl.livePaymentAdapter ?? null, 'payment', countRehearsalExternal),
      liveEmailAdapter: wrapAdapter(sl.liveEmailAdapter ?? null, 'email', countRehearsalExternal),
      launchConfig, now, vaultOptions,
    });
  } else if (anyMock) {
    // 모의 모드는 운영 디스크 DB를 오염시키지 않도록 메모리 저장소에서만 연다
    if (ticketStore && ticketStore.location !== ':memory:') {
      throw new SecurityLockError(500, 'mock_disk_store_forbidden', '모의 모드는 디스크 티켓 저장소와 함께 열 수 없습니다. 메모리 저장소(dataFile: null)를 써 주세요.');
    }
    if (!isMemoryLocation(sl.vaultDataFile)) {
      throw new SecurityLockError(500, 'mock_disk_store_forbidden', '모의 모드는 디스크 개인정보 금고에 쓸 수 없습니다.');
    }
    let keys = configuredKeys;
    if (!keys.kekCurrent || !keys.hmacCurrent) {
      // 일회용 키는 런타임이 쓰는 동안 살아 있어야 하므로 close()에서만 0으로 지운다
      mockKeys = { kekCurrent: randomBytes(32), hmacCurrent: randomBytes(32) };
      keys = { ...mockKeys };
    }
    try {
      runtime = createSecurityLock({
        dataFile: null, keys, ticketStore: runtimeTicketStoreFor(), paymentMode, emailMode, now, vaultOptions, verifyBaseUrl,
      });
    } catch (error) {
      wipeMockKeys();
      throw error;
    }
    runtimeVaultFile = null;
    // 모의 결제 시험용 웹훅 비밀키(서버 내부와 시험에서만 쓰고 HTTP로는 내보내지 않는다)
    if (!webhookSecret) webhookSecret = randomBytes(32).toString('hex');
  }
  const paymentEnabled = Boolean(runtime) && paymentMode !== PRELAUNCH_MODE;

  if (paymentEnabled) {
    // 결제가 켜진 동안만 행사 일정표 파일과 결제 발권 표식 표를 연다. 실패하면 이미 연 금고를 닫고 기동을 멈춘다.
    try {
      // 모의 모드는 운영 디스크를 건드리지 않도록 메모리에만 둔다
      eventCatalogStore = openEventCatalogStore(anyMock ? ':memory:' : resolveEventCatalogDataFile(options), { now });
      // 운영자가 이미 저장한 값을 옵션 시드로 덮어쓰지 않는다(아직 없는 행사만 채운다)
      for (const event of seedCatalog.values()) eventCatalogStore.seed(event);
      let stored;
      try {
        stored = eventCatalogStore.loadAll();
      } catch (error) {
        if (error instanceof SecurityLockError) throw new SecurityLockError(500, 'invalid_event_catalog', '저장된 행사 일정표에 올바르지 않은 행사가 있습니다.');
        throw error;
      }
      eventCatalog.clear();
      for (const event of stored) eventCatalog.set(event.eventId, event);
      if (ticketStore && ticketSecret) backfillPaidMarkers();
    } catch (error) {
      try { eventCatalogStore?.close(); } catch { /* 이미 닫힘 */ }
      try { runtime.close(); } finally { wipeMockKeys(); }
      throw error;
    }
  }

  // ───── 결제 발권 티켓 표식 ─────
  function markerTableExists() {
    if (!ticketStore?.db?.isOpen) return false;
    return Boolean(ticketStore.db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?").get(PAID_MARKER_TABLE));
  }
  /** 기동 때 원장의 자동 발권 줄을 모두 표식으로 옮긴다(이 기능 전에 발권된 결제 티켓도 빠짐없이 표식을 갖게 한다) */
  function backfillPaidMarkers() {
    ensurePaidMarkerTable(ticketStore.db);
    const insert = ticketStore.db.prepare(`INSERT OR IGNORE INTO ${PAID_MARKER_TABLE} (idempotency_hash, order_id, created_at_ms) VALUES (?, ?, ?)`);
    const rows = runtime.vault.db.prepare("SELECT DISTINCT order_id FROM ticket_sync_outbox WHERE op = 'issue_ticket'").all();
    const t = now();
    for (const { order_id: orderId } of rows) insert.run(hashIdempotencyKey(ticketSecret, `${PAID_TICKET_KEY_PREFIX}${orderId}`), orderId, t);
  }

  // ───── 상태 평가 ─────
  function evaluateSixChecks() {
    const readiness = buildRuntimeReadiness({ vault: runtime?.vault ?? null, ticketStore });
    // fail-closed-gate.mjs의 판정을 그대로 쓴다: 양쪽을 live로 가정하고 빠진 조건 id만 받는다
    let missing = new Set();
    try {
      assertLiveLaunchReady({ ...configuredKeys, ...launchConfig, ...readiness, paymentMode: LIVE_MODE, emailMode: LIVE_MODE });
    } catch (error) {
      if (!(error instanceof FailClosedBootError)) throw error;
      missing = new Set(error.missing.map((m) => m.id));
    }
    // 웹훅 비밀키는 관문 모듈 밖에서 받으므로 여기서 함께 반영한다(설정으로 받은 값만 인정하고 모의용 일회 키는 세지 않는다)
    if (!configuredWebhookSecret) missing.add('2_key_formats');
    // 실서비스 기동 사전 검증과 같은 기준: 금고와 티켓 저장소가 모두 영구 디스크여야 6번 조건을 채운다
    const diskStoresOk = Boolean(runtime) && !isMemoryLocation(runtimeVaultFile) && Boolean(ticketStore) && ticketStore.location !== ':memory:';
    if (!diskStoresOk) missing.add('6_stores');
    return SIX_CHECK_IDS.map((id) => {
      const ok = !missing.has(id);
      let detail = ok ? CHECK_DETAILS[id].ok : CHECK_DETAILS[id].no;
      if (!runtime && !ok && (id === '4_purge_schedulers' || id === '5_audit')) detail = `${VAULT_CLOSED_NOTE} ${detail}`;
      if (id === '6_stores' && !ok && runtime && readiness.ticketStoreReady && readiness.ledgerReady && readiness.outboxReady && readiness.webhookTableReady) {
        detail = '티켓 저장소와 계약 원장, 아웃박스, 웹훅 표는 열렸지만 메모리 DB라 실서비스 기준(영구 디스크 저장)을 채우지 못합니다.';
      } else if (id === '6_stores' && !ok) {
        detail = readiness.ticketStoreReady
          ? `티켓 저장소는 준비됐습니다. ${runtime ? '계약 원장과 아웃박스, 웹훅 표 가운데 준비되지 않은 표가 있습니다.' : '계약 원장과 아웃박스, 웹훅 표는 개인정보 금고와 함께 열리므로 출시 전 잠금 상태에서는 아직 준비되지 않았습니다.'}`
          : '티켓 저장소가 준비되지 않았습니다. 티켓 저장소와 계약 원장, 아웃박스, 웹훅 표가 모두 준비돼야 합니다.';
      }
      return { id, label: SIX_CHECK_LABELS[id], ok, detail };
    });
  }

  function getStatus() {
    const sixChecks = evaluateSixChecks();
    return {
      wired: true,
      paymentMode,
      emailMode,
      liveAllowed: paymentMode === LIVE_MODE || emailMode === LIVE_MODE,
      failClosedEnforced: true,
      modulesReady: SECURITY_LOCK_MODULE_COUNT,
      passedCount: sixChecks.filter((c) => c.ok).length,
      totalChecks: SIX_CHECK_IDS.length,
      sixChecks,
      runtimeActive: Boolean(runtime),
      auditChainOk: runtime ? runtime.vault.verifyAuditChain().ok === true : null,
    };
  }

  // ───── 격리 모의 종단간 점검 ─────
  let rehearsalRunning = false;
  const rehearsalHits = [];

  async function runIsolatedRehearsal() {
    if (rehearsalRunning) {
      throw new SecurityLockError(429, 'rehearsal_in_progress', '모의 보안 점검이 이미 실행 중입니다. 잠시 뒤 다시 시도해 주세요.');
    }
    const t0 = now();
    while (rehearsalHits.length > 0 && rehearsalHits[0] <= t0 - MINUTE_MS) rehearsalHits.shift();
    if (rehearsalHits.length >= REHEARSAL_RATE_LIMIT_PER_MINUTE) {
      throw new SecurityLockError(429, 'rate_limited', '모의 보안 점검 요청이 너무 잦습니다. 1분 뒤 다시 시도해 주세요.');
    }
    rehearsalHits.push(t0);
    rehearsalRunning = true;
    // 이 점검 전용 범위. 다른 손님 요청이나 주기 아웃박스가 같은 시각에 실제 어댑터를 불러도 이 범위 밖이라 세지 않고,
    // 반대로 점검 코드(주입된 훅 포함)가 실제 어댑터나 전역 네트워크 호출을 부르면 정확히 센다.
    const scope = { active: true, externalCalls: 0 };
    const restoreFetch = watchGlobalNetworkCalls();
    try {
      return await rehearsalScope.run(scope, () => rehearsalSteps(scope));
    } finally {
      scope.active = false;
      restoreFetch();
      rehearsalRunning = false;
    }
  }

  /** 격리 점검 중에만 전역 fetch를 감싸 점검 범위 안의 호출만 센다(범위 밖 호출은 그대로 통과시키고 세지 않는다) */
  function watchGlobalNetworkCalls() {
    const original = globalThis.fetch;
    if (typeof original !== 'function') return () => {};
    const watcher = function watchedNetworkCall(...args) {
      countRehearsalExternal();
      return Reflect.apply(original, this, args);
    };
    globalThis.fetch = watcher;
    return () => { if (globalThis.fetch === watcher) globalThis.fetch = original; };
  }

  async function rehearsalSteps(scope) {
    const started = performance.now();
    const steps = [];
    const keys = oneTimeKeys();
    let tempTicketStore = null;
    let lock = null;
    let mockEmailCalls = 0;
    let mockPgCalls = 0;
    try {
      const record = async (id, fn) => {
        let ok = false;
        let detail;
        try {
          detail = await fn();
          ok = true;
        } catch (error) {
          // 오류 문구에는 개인정보가 섞일 수 있으니 코드 이름만 남긴다
          const code = typeof error?.code === 'string' && /^[a-z0-9_]{1,64}$/.test(error.code) ? error.code : 'unexpected';
          detail = `이 단계에서 오류가 발생했습니다 (오류 코드 ${code}).`;
        }
        steps.push({ id, label: REHEARSAL_STEP_LABELS[id], ok, detail });
        return ok;
      };
      const failNow = (code) => { throw Object.assign(new Error(code), { code }); };

      try {
        tempTicketStore = openTicketStore(null, { now });
        const open = typeof rehearsalOpenLock === 'function' ? rehearsalOpenLock : createSecurityLock;
        lock = open({ dataFile: null, keys: keys.lockKeys, ticketStore: tempTicketStore, paymentMode: 'mock', emailMode: 'mock', now });
      } catch (error) {
        // 격리 환경을 못 열면 앞 다섯 단계만 실패로 적고, 실서비스 차단 단계는 아래에서 정확히 한 번 돈다
        const code = typeof error?.code === 'string' && /^[a-z0-9_]{1,64}$/.test(error.code) ? error.code : 'unexpected';
        const reason = String(maskSensitive(String(error?.message ?? ''))).slice(0, 160);
        for (const id of Object.keys(REHEARSAL_STEP_LABELS).filter((x) => x !== 'fail_closed_gate')) {
          steps.push({ id, label: REHEARSAL_STEP_LABELS[id], ok: false, detail: `격리 환경을 열지 못했습니다 (오류 코드 ${code}).${reason ? ` ${reason}` : ''}` });
        }
        lock = null;
      }

      if (lock) {
        const { crypto, vault, optin, payments, emailAdapter, pgAdapter } = lock;
        const ip = '127.0.0.1';
        const suffix = randomBytes(6).toString('hex');
        const lastToken = () => emailAdapter.sent.at(-1)?.token;
        const legacyCrypto = () => createEnvelopeCrypto({ kekCurrent: keys.raw.kekV1, kekCurrentVersion: 'v1', hmacCurrent: keys.raw.hmacV1, hmacCurrentVersion: 'v1' });
        const order = { orderId: `rh-${suffix}`, eventId: `rehearsal-${suffix}`, sessionToken: null, paymentKey: `pk-rh-${suffix}` };

        await record('envelope_crypto', async () => {
          // 함수 수준: v1으로 감싼 봉투를 v2로 다시 감싸도 필드 암호문은 그대로 풀린다
          const c1 = createEnvelopeCrypto({ kekCurrent: keys.raw.kekV1, kekCurrentVersion: 'v1', hmacCurrent: keys.raw.hmacV1, hmacCurrentVersion: 'v1' });
          const ctx = { tableName: 'order_contract_ledger', recordId: 'rehearsal-probe' };
          const probe = randomBytes(16).toString('hex');
          const dek = c1.generateDek();
          let roundTrip = false;
          try {
            const field = c1.encryptField(dek, probe, { ...ctx, columnName: 'buyer_summary_enc' });
            const re = crypto.rewrapDek(c1.wrapDek(dek, ctx), { ...ctx, fromKekVersion: 'v1' });
            const dek2 = crypto.unwrapDek(re.wrappedDek, { ...ctx, kekVersion: re.kekVersion });
            try {
              roundTrip = re.kekVersion === 'v2' && crypto.decryptField(dek2, field, { ...ctx, columnName: 'buyer_summary_enc' }) === probe;
            } finally { dek2.fill(0); }
          } finally { dek.fill(0); }
          if (!roundTrip) failNow('envelope_roundtrip_failed');
          const candidates = crypto.computeBlindIndexCandidates('probe@rehearsal.invalid');
          if (candidates.length !== 2 || candidates[1].hash !== c1.computeBlindIndex('probe@rehearsal.invalid').hash) failNow('blind_index_candidates_failed');

          // 금고 배치: 옛 판(v1)으로 감싼 원장 행 하나를 rewrapTableDeks가 현재 판(v2)으로 옮긴다
          const rot = `rh-rot-${suffix}`;
          await payments.createPendingOrder({
            orderId: rot, product: 'orbit04', eventId: `rehearsal-rot-${suffix}`.slice(0, 32), teamSize: 2, amountKrw: 70_000,
            eventStartAtMs: now() + 30 * 24 * 3_600_000, eventEndAtMs: now() + 30 * 24 * 3_600_000 + 2 * 3_600_000, buyerSummary: { teamSize: 2 },
          });
          const row = vault.db.prepare('SELECT * FROM order_contract_ledger WHERE order_id = ?').get(rot);
          const rowDek = vault.openEnvelope('order_contract_ledger', rot, row);
          try {
            const legacy = c1.wrapDek(rowDek, { tableName: 'order_contract_ledger', recordId: rot });
            vault.db.prepare('UPDATE order_contract_ledger SET wrapped_dek = ?, kek_version = ? WHERE order_id = ?').run(legacy, 'v1', rot);
          } finally { rowDek.fill(0); }
          const rewrap = await vault.rewrapTableDeks('order_contract_ledger');
          if (rewrap.rewrapped !== 1) failNow('rewrap_count_mismatch');
          const after = vault.db.prepare('SELECT * FROM order_contract_ledger WHERE order_id = ?').get(rot);
          const afterDek = vault.openEnvelope('order_contract_ledger', rot, after);
          try {
            const summary = JSON.parse(vault.dec(afterDek, 'order_contract_ledger', rot, 'buyer_summary_enc', after.buyer_summary_enc));
            if (after.kek_version !== 'v2' || summary.teamSize !== 2) failNow('rewrap_decrypt_failed');
          } finally { afterDek.fill(0); }
          const rehash = await vault.rehashTableBlindIndexes('pii_waitlist_verified');
          if (!Number.isSafeInteger(rehash.rehashed)) failNow('rehash_failed');
          return '32바이트 봉투 암호화와 복호화, 옛 판 키로 감싼 원장 1건의 키 회전, 블라인드 인덱스 재계산을 확인했습니다.';
        });

        await record('double_optin', async () => {
          const probeEmail = 'waitlist-probe@rehearsal.invalid';
          await optin.requestVerification({
            email: probeEmail, purpose: 'waitlist', teamSize: 2, ageOver14: true, consentVersion: 'rehearsal-1', consentAccepted: true, clientIp: ip,
          });
          const token = lastToken();
          const first = await optin.inspectVerificationToken(token);
          const second = await optin.inspectVerificationToken(token);
          if (first.valid !== true || second.valid !== true) failNow('inspect_consumed_token');
          const confirmed = await optin.confirmVerificationToken({ rawToken: token, csrfToken: second.csrfToken, actorId: 'subject', clientIp: ip });
          if (confirmed.confirmed !== true) failNow('confirm_failed');
          let blocked = false;
          try {
            await optin.confirmVerificationToken({ rawToken: token, csrfToken: first.csrfToken, actorId: 'subject', clientIp: ip });
          } catch (error) {
            blocked = error instanceof SecurityLockError && error.status === 409;
          }
          if (!blocked) failNow('token_reuse_not_blocked');

          // 방금 확정된 실제 1건을 옛 판(v1) 키로 되돌려 둔 뒤, 키 회전 배치가 실제로 1건 이상 다시 감싸고 다시 계산하는지 잰다
          const rows = vault.db.prepare('SELECT * FROM pii_waitlist_verified').all();
          if (rows.length !== 1) failNow('verified_row_missing');
          const row = rows[0];
          const c1 = legacyCrypto();
          const rowDek = vault.openEnvelope('pii_waitlist_verified', String(row.id), row);
          try {
            const legacyWrapped = c1.wrapDek(rowDek, { tableName: 'pii_waitlist_verified', recordId: String(row.id) });
            vault.db.prepare("UPDATE pii_waitlist_verified SET wrapped_dek = ?, kek_version = 'v1', email_hmac = ?, hmac_key_version = 'v1' WHERE id = ?")
              .run(legacyWrapped, c1.computeBlindIndex(probeEmail).hash, row.id);
          } finally { rowDek.fill(0); }
          const rewrap = await vault.rewrapTableDeks('pii_waitlist_verified');
          if (!(rewrap.rewrapped >= 1)) failNow('rewrap_count_mismatch');
          const rehash = await vault.rehashTableBlindIndexes('pii_waitlist_verified');
          if (!(rehash.rehashed >= 1)) failNow('rehash_count_mismatch');
          const after = vault.db.prepare('SELECT kek_version, email_hmac, hmac_key_version FROM pii_waitlist_verified WHERE id = ?').get(row.id);
          if (after.kek_version !== 'v2' || after.hmac_key_version !== 'v2' || after.email_hmac !== crypto.computeBlindIndex(probeEmail).hash) failNow('rehash_result_mismatch');
          return `확인 링크를 두 번 열어도 소비되지 않았고, 한 번 확정한 뒤 같은 링크의 재확정은 409로 막혔습니다. 확정된 ${rehash.rehashed}건의 키 회전과 블라인드 인덱스 재계산도 확인했습니다.`;
        });

        await record('payment_and_outbox', async () => {
          const startAt = now() + 30 * 24 * 3_600_000;
          const created = await payments.createPendingOrder({
            orderId: order.orderId, product: 'orbit04', eventId: order.eventId.slice(0, 32), teamSize: 2, amountKrw: 70_000,
            eventStartAtMs: startAt, eventEndAtMs: startAt + 2 * 3_600_000, buyerSummary: { teamSize: 2 },
          });
          order.sessionToken = created.orderSessionToken;
          await optin.requestVerification({
            email: 'reservation-probe@rehearsal.invalid', purpose: 'reservation', ageOver19OrGuardian: true, minorCancelNoticeAccepted: true,
            consentVersion: 'rehearsal-1', consentAccepted: true, clientIp: ip, orderId: order.orderId, orderSessionToken: order.sessionToken,
          });
          const token = lastToken();
          const view = await optin.inspectVerificationToken(token);
          await optin.confirmVerificationToken({ rawToken: token, csrfToken: view.csrfToken, actorId: 'subject', clientIp: ip });
          pgAdapter.registerPayment({ paymentKey: order.paymentKey, orderId: order.orderId, amountKrw: 70_000 });
          const paid = await payments.processPaymentConfirmation({ orderId: order.orderId, paymentKey: order.paymentKey, webhookEventId: `evt-${suffix}` });
          if (paid.status !== 'paid_confirmed' || paid.ticketQueued !== true) failNow('payment_not_confirmed');
          const tickets = await payments.processTicketSyncOutbox({ orderId: order.orderId });
          const summary = await tempTicketStore.summarizeEvent(order.eventId.slice(0, 32));
          if (tickets.issued !== 1 || summary.issuedCount !== 1) failNow('ticket_not_issued');
          return '2명 70,000원 모의 결제를 서버가 다시 조회해 확정했고, 아웃박스가 티켓 1장을 자동 발권했습니다.';
        });

        await record('refund_and_purge', async () => {
          if (!order.sessionToken) failNow('order_missing');
          const cancel = await payments.requestOrderCancellation({ orderId: order.orderId, reason: 'customer_cancel', orderSessionToken: order.sessionToken, clientIp: ip });
          if (!(cancel.refundResult?.succeeded >= 1) || !(cancel.ticketResult?.voided >= 1) || cancel.status !== 'cancelled') failNow('refund_not_completed');
          // 만료 시각이 이미 지난 확인 대기 행 1건을 만들어 두고, 경량 정리가 실제로 지우는지 잰다
          const pendingIds = () => new Set(vault.db.prepare('SELECT id FROM email_verification_pending').all().map((r) => r.id));
          const before = pendingIds();
          await optin.requestVerification({
            email: 'purge-probe@rehearsal.invalid', purpose: 'waitlist', teamSize: 2, ageOver14: true, consentVersion: 'rehearsal-1', consentAccepted: true, clientIp: ip,
          });
          const probeId = [...pendingIds()].find((id) => !before.has(id));
          if (!probeId) failNow('purge_probe_missing');
          vault.db.prepare('UPDATE email_verification_pending SET expires_at_ms = ? WHERE id = ?').run(now() - 1000, probeId);
          const purge = await vault.runLightweightPurge({ pgAdapter });
          if (purge.skipped === true) failNow('purge_skipped');
          const gone = !vault.db.prepare('SELECT 1 FROM email_verification_pending WHERE id = ?').get(probeId);
          if (!(purge.deletedPendingEmails >= 1) || !gone) failNow('purge_not_deleted');
          return `고객 취소로 ${cancel.refundAmountKrw.toLocaleString('ko-KR')}원 환불 아웃박스가 성공했고 티켓이 무효 처리됐으며, 만료된 확인 대기 ${purge.deletedPendingEmails}건이 실제로 파기됐습니다.`;
        });

        await record('audit_chain', async () => {
          const chain = vault.verifyAuditChain();
          if (chain.ok !== true || !(chain.checkedRows > 0)) failNow('audit_chain_broken');
          return `감사 로그 ${chain.checkedRows}건의 해시 체인이 끊김 없이 이어집니다.`;
        });
      }

      await record('fail_closed_gate', async () => {
        try {
          assertLiveLaunchReady({ paymentMode: LIVE_MODE, emailMode: PRELAUNCH_MODE });
        } catch (error) {
          if (error instanceof FailClosedBootError && error.missing.length === SIX_CHECK_IDS.length) {
            return `필수 조건 ${error.missing.length}가지가 빠진 설정으로는 실서비스 기동이 거부됩니다.`;
          }
          throw error;
        }
        failNow('gate_not_blocking');
      });
    } finally {
      if (lock) {
        mockEmailCalls = Array.isArray(lock.emailAdapter?.sent) ? lock.emailAdapter.sent.length : 0;
        mockPgCalls = Number(lock.pgAdapter?.getCalls ?? 0) + (Array.isArray(lock.pgAdapter?.cancelCalls) ? lock.pgAdapter.cancelCalls.length : 0);
      }
      try { lock?.close(); } catch { /* 이미 닫힘 */ }
      try { tempTicketStore?.close(); } catch { /* 이미 닫힘 */ }
      keys.wipe();
    }
    const passedSteps = steps.filter((s) => s.ok).length;
    // 이 점검 범위 안에서 실제(live) 어댑터나 전역 네트워크 호출이 일어난 횟수. 격리 점검은 메모리 모의 어댑터만 쓰므로 0이어야 하고,
    // 1건이라도 있으면 단계가 모두 통과해도 전체 통과로 보지 않는다.
    const externalCalls = scope.externalCalls;
    return {
      allPassed: passedSteps === steps.length && steps.length === Object.keys(REHEARSAL_STEP_LABELS).length && externalCalls === 0,
      passedSteps,
      totalSteps: Object.keys(REHEARSAL_STEP_LABELS).length,
      durationMs: Math.max(0, Math.round(performance.now() - started)),
      isolated: true,
      externalCalls,
      mockEmailCalls,
      mockPgCalls,
      ranAt: new Date(now()).toISOString(),
      steps,
    };
  }

  // ───── HTTP 경로 ─────
  function requireEmailRuntime() {
    if (emailMode === PRELAUNCH_MODE || !runtime) {
      throw new SecurityLockError(403, 't2_locked', '출시 전 보안 잠금이 풀리기 전이라 이메일 본인 확인 기능을 열지 않습니다.');
    }
    return runtime;
  }
  function requirePaymentRuntime() {
    if (paymentMode === PRELAUNCH_MODE || !runtime) {
      throw new SecurityLockError(403, 't2_locked', '출시 전 보안 잠금이 풀리기 전이라 주문과 결제 기능을 열지 않습니다.');
    }
    return runtime;
  }

  const OPTIN_REQUEST_KEYS = ['email', 'purpose', 'teamSize', 'ageOver14', 'ageOver19OrGuardian', 'minorCancelNoticeAccepted', 'consentVersion', 'consentAccepted',
    'orderId', 'orderSessionToken', 'name', 'phone'];

  async function requestOptIn(body = {}, { clientIp } = {}) {
    const rt = requireEmailRuntime();
    assertBodyKeys(body, OPTIN_REQUEST_KEYS);
    const r = await rt.optin.requestVerification({ ...pick(body, OPTIN_REQUEST_KEYS), clientIp: clientIp ?? 'unknown' });
    return { requested: r.requested === true, purpose: r.purpose, expiresAtMs: r.expiresAtMs, maskedEmail: r.maskedEmail };
  }

  async function inspectOptIn(token) {
    const rt = requireEmailRuntime();
    const r = await rt.optin.inspectVerificationToken(token);
    return {
      valid: r.valid === true, purpose: r.purpose, consentVersion: r.consentVersion, maskedEmail: r.maskedEmail,
      expiresAtMs: r.expiresAtMs, csrfToken: r.csrfToken, csrfExpiresAtMs: r.csrfExpiresAtMs,
    };
  }

  async function confirmOptIn(body = {}, { clientIp } = {}) {
    const rt = requireEmailRuntime();
    assertBodyKeys(body, ['token', 'csrfToken']);
    const r = await rt.optin.confirmVerificationToken({ rawToken: body.token, csrfToken: body.csrfToken, actorId: 'subject', clientIp: clientIp ?? 'unknown' });
    return { confirmed: r.confirmed === true, purpose: r.purpose, ...(r.purpose === 'reservation' ? { orderId: r.orderId } : {}) };
  }

  // ───── 행사 일정표(서버가 정한 시각만 주문에 쓴다) ─────
  const EVENT_KEYS = ['eventId', 'product', 'eventStartAtMs', 'eventEndAtMs'];
  function registerEvent(body = {}) {
    const rt = requirePaymentRuntime();
    assertBodyKeys(body, EVENT_KEYS);
    const event = normalizeEvent(body.eventId, body);
    const current = eventCatalog.get(event.eventId);
    const changed = !current || current.product !== event.product || current.eventStartAtMs !== event.eventStartAtMs || current.eventEndAtMs !== event.eventEndAtMs;
    if (current && changed) {
      // 이미 주문이 생긴 행사의 상품과 일정은 바꾸지 않는다(기존 주문의 환불 기준과 발권 행사가 어긋나지 않게)
      const hasOrders = rt.vault.db.prepare('SELECT 1 AS x FROM order_contract_ledger WHERE event_id = ? LIMIT 1').get(event.eventId);
      if (hasOrders) throw new SecurityLockError(409, 'event_already_has_orders', '이미 주문이 생성된 행사의 일정과 상품은 변경할 수 없습니다.');
    }
    if (changed) {
      // 파일에 먼저 확정한 뒤 메모리 사본을 바꾼다(재기동 뒤에도 같은 일정)
      eventCatalogStore?.save(event);
      eventCatalog.set(event.eventId, event);
    }
    return { registered: true, ...event };
  }

  // 행사 시각은 고객이 보낼 수 없다(들어오면 unknown_field로 거부하고 일정표 값만 쓴다)
  const ORDER_KEYS = ['orderId', 'product', 'eventId', 'teamSize', 'quoteInput', 'amountKrw'];
  async function createOrder(body = {}) {
    const rt = requirePaymentRuntime();
    if (emailMode === PRELAUNCH_MODE) {
      // 연락처 본인 확인을 할 수 없는 주문은 만들지 않는다
      throw new SecurityLockError(403, 't2_locked', '이메일 본인 확인을 열기 전이라 주문을 받지 않습니다.');
    }
    assertBodyKeys(body, ORDER_KEYS);
    const event = typeof body.eventId === 'string' ? eventCatalog.get(body.eventId) : undefined;
    if (!event) throw new SecurityLockError(404, 'event_not_found', '등록된 행사 일정이 없습니다.');
    if (body.product !== event.product) throw new SecurityLockError(400, 'event_product_mismatch', '행사에 등록된 상품과 주문한 상품이 다릅니다.');
    const r = await rt.payments.createPendingOrder({ ...pick(body, ORDER_KEYS), eventStartAtMs: event.eventStartAtMs, eventEndAtMs: event.eventEndAtMs });
    // 주문 세션 토큰은 주문한 사람의 소유 증명이라 이 응답에서 한 번만 돌려준다(서버에는 해시만 남는다)
    return { orderId: r.orderId, status: r.status, amountKrw: r.amountKrw, currency: r.currency, expiresAtMs: r.expiresAtMs, orderSessionToken: r.orderSessionToken };
  }

  // 서명과 시각은 본문이 아니라 x-webhook-signature, x-webhook-timestamp 헤더로만 받는다
  const CONFIRM_KEYS = ['orderId', 'paymentKey', 'webhookEventId'];
  const CONFIRM_RESULT_KEYS = ['ok', 'state', 'status', 'orderId', 'paymentKey', 'amountKrw', 'duplicate', 'idempotentReplay', 'reservationCreated', 'ticketQueued',
    'duplicateExcessIsolated', 'refundQueued', 'manualReviewRequired', 'reason', 'code', 'externalCancelDetected', 'externalPartialCancel', 'refundAmountKrw',
    'compensationQueued', 'ticketResult', 'refundResult', 'ticketSyncPending', 'ticketSyncFailed', 'refundPending', 'refundFailed'];
  const signatureInvalid = () => new SecurityLockError(401, 'webhook_signature_invalid', '웹훅 서명이 없거나 맞지 않습니다.');

  // 아웃박스마다 「아직 재시도할 줄」과 「영구 실패로 멈춘 줄」의 상태 값
  const OUTBOX_STATES = Object.freeze({
    ticket_sync_outbox: { pending: ['pending', 'processing'], failed: ['failed'] },
    refund_outbox: { pending: ['pending', 'processing'], failed: ['failed_alert'] },
  });
  /** 아웃박스의 대기 줄 수, 영구 실패 줄 수, 가장 최근에 바뀐 줄의 마지막 오류(아웃박스가 이미 가려 둔 문구) */
  function outboxState(table, orderId) {
    const { pending, failed } = OUTBOX_STATES[table];
    const byOrder = orderId ? ' AND order_id = ?' : '';
    const args = orderId ? [orderId] : [];
    const count = (states) => Number(runtime.vault.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE state IN (${states.map(() => '?').join(', ')})${byOrder}`)
      .get(...states, ...args)?.n ?? 0);
    const all = [...pending, ...failed];
    const latest = runtime.vault.db.prepare(`SELECT last_error AS lastError FROM ${table} WHERE state IN (${all.map(() => '?').join(', ')})${byOrder}
      ORDER BY updated_at_ms DESC, rowid DESC LIMIT 1`).get(...all, ...args);
    return { pendingCount: count(pending), failedCount: count(failed), lastError: latest?.lastError ?? null };
  }
  const outboxError = (code, lastError) => Object.assign(new Error(String(lastError ?? '')), { code });

  /** 같은 요청에서 아웃박스를 여러 번 돌려도 앞선 결과를 덮어쓰지 않고 숫자를 더한다 */
  function mergeSummary(prev, next) {
    if (!prev) return next ? { ...next } : next;
    if (!next) return prev;
    const out = { ...prev };
    for (const [k, v] of Object.entries(next)) out[k] = typeof v === 'number' && typeof out[k] === 'number' ? out[k] + v : (out[k] ?? v);
    return out;
  }

  async function runTicketOutbox(orderId, out) {
    try {
      const result = await runtime.payments.processTicketSyncOutbox(orderId ? { orderId } : {});
      out.ticketResult = mergeSummary(out.ticketResult, result);
      // 아웃박스는 발권 오류를 안에서 받아 재시도로 남기므로, 실제 재시도 대기 줄과 영구 실패 줄을 나눠 기록한다
      const left = outboxState('ticket_sync_outbox', orderId);
      if (result?.retried > 0 || left.pendingCount > 0) out.ticketSyncPending = true;
      if (result?.failed > 0 || (orderId && left.failedCount > 0)) out.ticketSyncFailed = true;
      if (out.ticketSyncPending || result?.failed > 0) {
        logMasked('티켓 발권 아웃박스 처리', orderId, outboxError(result?.failed > 0 ? 'ticket_sync_failed' : 'ticket_sync_pending', left.lastError));
      }
      // 발권 영구 실패는 아웃박스가 보상 환불을 걸어 두므로 바로 돌린다
      if (result?.failed > 0) await runRefundOutbox(orderId, out);
    } catch (error) {
      logMasked('티켓 발권 아웃박스 처리', orderId, error);
      out.ticketSyncPending = true;
    }
  }
  async function runRefundOutbox(orderId, out) {
    try {
      const result = await runtime.payments.processRefundOutbox(orderId ? { orderId } : {});
      out.refundResult = mergeSummary(out.refundResult, result);
      const left = outboxState('refund_outbox', orderId);
      if (result?.pending > 0 || left.pendingCount > 0) out.refundPending = true;
      if (result?.failedAlert > 0 || (orderId && left.failedCount > 0)) out.refundFailed = true;
      if (out.refundPending || result?.failedAlert > 0) {
        logMasked('환불 아웃박스 처리', orderId, outboxError(result?.failedAlert > 0 ? 'refund_failed_alert' : 'refund_pending', left.lastError));
      }
    } catch (error) {
      logMasked('환불 아웃박스 처리', orderId, error);
      out.refundPending = true;
    }
  }

  /** 원장의 지금 상태(아웃박스가 보상 환불로 바꿨을 수 있다) */
  function latestLedgerStatus(orderId) {
    if (typeof orderId !== 'string') return null;
    return runtime.vault.db.prepare('SELECT status FROM order_contract_ledger WHERE order_id = ?').get(orderId)?.status ?? null;
  }

  async function confirmOrder(body = {}, { rawBody, signature, timestamp } = {}) {
    const rt = requirePaymentRuntime();
    assertBodyKeys(body, CONFIRM_KEYS);
    // 서명 없는 요청은 mock과 live 모두 거부한다(아무도 서명 없이 웹훅 이벤트를 기록할 수 없다)
    if (!webhookSecret || typeof rawBody !== 'string') throw signatureInvalid();
    if (typeof signature !== 'string' || signature.trim() === '' || typeof timestamp !== 'string' || !/^\d{1,12}$/.test(timestamp.trim())) throw signatureInvalid();
    // 웹훅 비밀키는 요청 본문이 아니라 서버 설정에서만 읽는다
    const r = await rt.payments.processPaymentConfirmation({
      ...pick(body, CONFIRM_KEYS), webhookSignature: signature.trim(), webhookTimestampSec: Number(timestamp.trim()), rawBody, webhookSecret,
    });
    const out = pick(r, CONFIRM_RESULT_KEYS);
    if (r.ticketResult) out.ticketResult = { ...r.ticketResult };
    if (r.status === 'paid_confirmed' && ticketStore) {
      // 결제 확정(재전송 포함) 직후 같은 요청에서 티켓 아웃박스를 돌린다. 실패는 기록하고 아웃박스에 남겨 주기 재처리가 마저 한다.
      await runTicketOutbox(r.orderId, out);
    }
    if ((r.status === 'compensating_refund' || r.refundQueued === true) && !out.refundResult) {
      // 보상 환불은 큐에만 두지 않고 바로 실행한다(발권 영구 실패로 이미 돌렸으면 다시 돌리지 않는다)
      await runRefundOutbox(r.orderId, out);
    }
    // 아웃박스를 돈 뒤의 원장 상태를 그대로 알린다(발권 영구 실패 뒤 보상 환불이면 paid_confirmed로 남기지 않는다)
    const latest = r.ok === false ? null : latestLedgerStatus(r.orderId);
    if (latest && out.status !== undefined) out.status = latest;
    if (r.ok === false) {
      out.ok = false;
      Object.defineProperty(out, HTTP_STATUS, { value: 409, enumerable: false });
    }
    return out;
  }

  /** 주기 재처리와 운영자 수동 재처리가 함께 쓴다 */
  async function processOutboxes(body = {}) {
    requirePaymentRuntime();
    assertBodyKeys(body, ['orderId']);
    if (body.orderId !== undefined && (typeof body.orderId !== 'string' || !ORDER_ID_RE.test(body.orderId))) {
      throw new SecurityLockError(400, 'invalid_orderId', '주문 번호 형식이 올바르지 않습니다.');
    }
    const orderId = body.orderId ?? null;
    const out = { ticketResult: null, refundResult: null };
    if (ticketStore) await runTicketOutbox(orderId, out);
    await runRefundOutbox(orderId, out);
    const latest = orderId ? latestLedgerStatus(orderId) : null;
    if (latest) out.status = latest;
    return out;
  }

  // ───── 현장 체크인(결제 주문에 묶인 티켓은 주문 잠금 안에서 입장 처리) ─────
  /**
   * 티켓 코드가 결제 발권 티켓인지 티켓 저장소에서 바로 가린다(원장 복호화에 기대지 않는다).
   * 저장소와 같은 규칙(앞뒤 공백 제거, 대문자, 체크섬)으로 코드를 맞춘 뒤 code_hash로 행을 찾고,
   * 그 행의 멱등성 키 해시가 결제 발권 표식(또는 원장의 pg-order:<주문 번호> 해시)과 같으면 그 주문 번호를 돌려준다.
   */
  function findPaidTicketOrder(input) {
    if (!ticketSecret || !ticketStore?.db?.isOpen) return null;
    let code;
    try { code = normalizeTicketCode(ticketSecret, input.code); } catch { return null; }
    const row = ticketStore.db.prepare('SELECT event_id AS eventId, idempotency_key AS k FROM tickets WHERE code_hash = ?').get(hashCode(code));
    if (!row || typeof row.k !== 'string' || row.k === '') return null;
    // 원문 키가 남아 있는 저장소라면 접두어로 바로 안다
    if (row.k.startsWith(PAID_TICKET_KEY_PREFIX)) return row.k.slice(PAID_TICKET_KEY_PREFIX.length);
    if (markerTableExists()) {
      const marker = ticketStore.db.prepare(`SELECT order_id AS orderId FROM ${PAID_MARKER_TABLE} WHERE idempotency_hash = ?`).get(row.k);
      if (marker) return marker.orderId;
    }
    if (paymentEnabled) {
      // 표식 이전 기록까지 막도록 같은 행사의 원장 주문 번호로 키 해시를 다시 만들어 대조한다
      for (const { order_id: orderId } of runtime.vault.db.prepare('SELECT order_id FROM order_contract_ledger WHERE event_id = ?').all(row.eventId)) {
        if (hashIdempotencyKey(ticketSecret, `${PAID_TICKET_KEY_PREFIX}${orderId}`) === row.k) return orderId;
      }
    }
    return null;
  }

  async function checkInTicketWithOrderGuard(body = {}) {
    if (!ticketStore) throw new SecurityLockError(500, 'ticket_store_required', '티켓 저장소가 연결되지 않았습니다.');
    if (body === null || typeof body !== 'object' || Array.isArray(body)) return ticketStore.checkInTicket(body);
    const input = body;
    // 개인정보 키는 어떤 판단보다 먼저 거부한다(키 이름은 되비치지 않는다)
    if (Object.keys(input).some((k) => PII_KEYS_LOWER.has(k.toLowerCase()))) {
      throw new SecurityLockError(400, 'pii_forbidden', '개인정보 항목은 받지 않습니다.');
    }
    const paidOrderId = findPaidTicketOrder(input);
    if (!paymentEnabled) {
      if (paidOrderId) {
        // 결제 런타임 없이 열린 서버(잠금 상태나 이메일만 켠 상태)에서는 주문 잠금을 걸 수 없으니 입장시키지 않는다
        throw new SecurityLockError(409, 'payment_runtime_required', '결제로 발급된 티켓은 결제 런타임이 켜진 상태에서만 입장 처리할 수 있습니다.');
      }
      return ticketStore.checkInTicket(input);
    }
    let orderId = paidOrderId;
    if (input.orderId !== undefined) {
      if (typeof input.orderId !== 'string' || !ORDER_ID_RE.test(input.orderId)) throw new SecurityLockError(400, 'invalid_orderId', '주문 번호 형식이 올바르지 않습니다.');
      // 결제 티켓에 다른 주문 번호를 붙여도 그 주문의 잠금과 코드 대조로 거부된다
      orderId = input.orderId;
    }
    if (orderId) {
      assertBodyKeys(input, ['code', 'eventId', 'orderId']);
      return runtime.payments.verifyTicketCheckinWithOrderGuard({ orderId, code: input.code, eventId: input.eventId });
    }
    // 결제 주문이 없는 현장 수동 발급 티켓은 기존 저장소 경로 그대로
    return ticketStore.checkInTicket(input);
  }

  const CANCEL_KEYS = ['orderId', 'reason', 'statutoryWithdrawalEligible', 'orderSessionToken'];
  async function cancelOrder(body = {}, { isOperator = false, clientIp } = {}) {
    const rt = requirePaymentRuntime();
    // actorRole, actorId, operatorSessionToken은 본문으로 절대 받지 않는다(권한 상승 차단)
    assertBodyKeys(body, CANCEL_KEYS);
    // 운영자와 고객 모두 불리언만 받는다(문자열 'true' 같은 애매한 값 거부)
    if (body.statutoryWithdrawalEligible !== undefined && typeof body.statutoryWithdrawalEligible !== 'boolean') {
      throw new SecurityLockError(400, 'invalid_statutoryWithdrawalEligible', 'statutoryWithdrawalEligible는 true 또는 false여야 합니다.');
    }
    const reason = body.reason ?? 'customer_cancel';
    let args;
    if (isOperator === true) {
      const actorId = 'booking-operator';
      const ip = clientIp ?? 'unknown';
      // 서버가 X-Operator-Token을 확인한 요청에만 30분 서명 세션을 그 자리에서 발급해 넘긴다
      const operatorSessionToken = rt.operatorAuth.issueOperatorSession({ actorId, role: 'ops_admin', clientIp: ip });
      args = {
        orderId: body.orderId, reason, statutoryWithdrawalEligible: body.statutoryWithdrawalEligible === true,
        actorId, actorRole: 'ops_admin', clientIp: ip, operatorSessionToken,
      };
    } else {
      if (HOST_REASONS.includes(reason) || body.statutoryWithdrawalEligible === true) {
        throw new SecurityLockError(403, 'operator_role_required', '이 사유의 취소는 운영 관리자만 처리할 수 있습니다.');
      }
      args = {
        orderId: body.orderId, reason, statutoryWithdrawalEligible: false, actorRole: 'subject', clientIp: clientIp ?? 'unknown', orderSessionToken: body.orderSessionToken,
      };
    }
    const r = await rt.payments.requestOrderCancellation(args);
    return {
      orderId: r.orderId,
      status: r.status,
      paid: r.paid !== false,
      refundAmountKrw: r.refundAmountKrw,
      ...(r.refund ? { refundRate: r.refund.refundRate, refundBand: r.refund.band, statutoryOverride: r.refund.statutoryOverride === true } : {}),
      ...(r.pgBalanceCapped !== undefined ? { pgBalanceCapped: r.pgBalanceCapped } : {}),
      refundResult: r.refundResult ? { ...r.refundResult } : null,
      ticketResult: r.ticketResult ? { ...r.ticketResult } : null,
    };
  }

  let closed = false;
  return {
    paymentMode,
    emailMode,
    /** 시험과 서버 내부용(HTTP로는 내보내지 않는다): mock 모드의 emailAdapter.sent, pgAdapter 확인 */
    get runtime() { return runtime; },
    get emailAdapter() { return runtime?.emailAdapter ?? null; },
    get pgAdapter() { return runtime?.pgAdapter ?? null; },
    /** mock 모드의 시험용 웹훅 비밀키(HTTP로는 절대 내보내지 않는다). live와 잠금 상태에서는 null. */
    get webhookSecret() { return anyMock && runtime ? webhookSecret : null; },
    get paymentEnabled() { return paymentEnabled; },
    verifyBaseUrl,
    getStatus,
    runIsolatedRehearsal,
    requireEmailRuntime,
    requirePaymentRuntime,
    requestOptIn,
    inspectOptIn,
    confirmOptIn,
    createOrder,
    confirmOrder,
    cancelOrder,
    registerEvent,
    processOutboxes,
    checkInTicketWithOrderGuard,
    /** 시험과 진단용: 일회용 모의 키를 만들었는지와 0으로 지웠는지(키 값 자체는 내보내지 않는다) */
    get oneTimeKeyState() {
      const zero = (b) => Buffer.isBuffer(b) && b.every((x) => x === 0);
      return Object.freeze({
        generated: Boolean(mockKeys),
        wiped: Boolean(mockKeys) && mockKeysWiped && zero(mockKeys.kekCurrent) && zero(mockKeys.hmacCurrent),
      });
    },
    get eventCatalogLocation() { return eventCatalogStore?.location ?? null; },
    close() {
      if (closed) return;
      closed = true;
      try {
        try { eventCatalogStore?.close(); } finally { runtime?.close(); }
      } finally {
        // 일회용 모의 키는 런타임을 닫은 뒤에만 0으로 지운다
        wipeMockKeys();
      }
    },
  };
}
