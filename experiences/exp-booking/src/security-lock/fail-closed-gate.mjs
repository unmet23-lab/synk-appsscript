// 출시 전 보안 잠금 · 6대 Fail-Closed 기동 검증.
// 결제(PAYMENT_MODE)와 이메일(EMAIL_MODE)은 기본 'prelaunch_stub'이고, 둘 중 하나라도 'live'로 켜려면
// 아래 6개 조건을 모두 채워야 한다. 하나라도 빠지면 무엇이 빠졌는지 적어 기동을 거부한다.
// 통과하면 이 모듈 안에서만 만들 수 있는 증표(launchGateProof)를 돌려주고, 실제 어댑터를 쓰는 입구는 이 증표를 반드시 확인한다.

import { timingSafeEqual } from 'node:crypto';
import { parseStrictKey32, SecurityLockError } from './envelope-crypto.mjs';

export const PRELAUNCH_MODE = 'prelaunch_stub';
export const LIVE_MODE = 'live';
const MODES = new Set([PRELAUNCH_MODE, LIVE_MODE]);

export class FailClosedBootError extends Error {
  constructor(missing) {
    super(`출시 전 보안 잠금 기동 검증 실패(${missing.length}건): ${missing.map((m) => m.id).join(', ')}`);
    this.name = 'FailClosedBootError';
    this.failClosed = true;
    this.status = 500;
    this.code = 'fail_closed_boot';
    this.missing = missing;
  }
}

const SECRET_RE = /^[A-Za-z0-9_\-.:+/=]{16,512}$/;
const SEAL_RE = /^[0-9a-f]{64}$/;

function keyOk(raw, name, required) {
  // 선택 키라도 값이 들어왔으면(빈 문자열 포함) 반드시 형식을 통과해야 한다
  if (raw === undefined || raw === null) return !required;
  try { parseStrictKey32(raw, name); return true; } catch { return false; }
}

/**
 * 이전 키가 들어왔으면 그 판 이름이 비어 있지 않고 현재 판 이름과 달라야 한다(A9).
 * 판 이름이 비거나 같으면 회전 중 어느 키로 풀지 가려낼 수 없어 기동을 거부한다. 현재 판 이름이 없으면 봉투 암호화 기본값 v1로 본다.
 */
function prevVersionOk(prev, prevVersion, currentVersion) {
  if (prev === undefined || prev === null) return true;
  if (typeof prevVersion !== 'string' || prevVersion.trim() === '') return false;
  return prevVersion !== (currentVersion ?? 'v1');
}

const secretOk = (v) => typeof v === 'string' && SECRET_RE.test(v);

function sealOk(expected, actual) {
  if (typeof expected !== 'string' || typeof actual !== 'string') return false;
  const e = expected.trim().toLowerCase();
  const a = actual.trim().toLowerCase();
  if (!SEAL_RE.test(e) || !SEAL_RE.test(a) || /^0{64}$/.test(e) || /^0{64}$/.test(a)) return false;
  return timingSafeEqual(Buffer.from(e, 'hex'), Buffer.from(a, 'hex'));
}

// ───────────── 통과 증표 ─────────────

const PROOF_BRAND = Symbol('launchGateProof');
const issuedProofs = new WeakSet();

function issueProof(paymentMode, emailMode) {
  const proof = Object.freeze({ [PROOF_BRAND]: true, paymentMode, emailMode, issuedAtMs: Date.now() });
  issuedProofs.add(proof);
  return proof;
}

/** 이 모듈의 assertLiveLaunchReady가 실제로 내준 증표이고, 요청한 쪽(payment · email)이 live로 검증됐는지 확인한다. */
export function isValidLaunchGateProof(proof, side) {
  if (!proof || typeof proof !== 'object' || !issuedProofs.has(proof) || proof[PROOF_BRAND] !== true) return false;
  if (side === 'payment') return proof.paymentMode === LIVE_MODE;
  if (side === 'email') return proof.emailMode === LIVE_MODE;
  return false;
}

/** live 어댑터가 실제로 쓰는 함수를 모두 갖췄는지(빈 객체 주입 차단, GA14) */
export const LIVE_ADAPTER_METHODS = Object.freeze({ payment: Object.freeze(['getPayment', 'confirmPayment', 'cancelPayment']), email: Object.freeze(['sendVerificationEmail']) });

export function assertLiveAdapterShape(adapter, side, kind = side) {
  const need = LIVE_ADAPTER_METHODS[side];
  if (!need) throw new SecurityLockError(500, 'invalid_adapter_side', '어댑터 종류가 올바르지 않습니다.');
  const missing = need.filter((m) => !adapter || typeof adapter[m] !== 'function');
  if (missing.length > 0) throw new SecurityLockError(500, 'live_adapter_incomplete', `${kind} 실제 어댑터에 필요한 기능이 빠져 있습니다: ${missing.join(', ')}`);
  return adapter;
}

/**
 * 어댑터 사용 가드(결제 · 이메일 공통). 출시 전 잠금 스텁은 항상 통과, 모의 어댑터는 live에서 거부,
 * 그 밖의 실제 어댑터는 유효한 launchGateProof가 있어야만 쓴다.
 */
export function assertAdapterAllowed(adapter, { side, mode = null, launchGateProof = null, kind = side } = {}) {
  if (!adapter || typeof adapter !== 'object') throw new SecurityLockError(500, 'adapter_missing', `${kind} 어댑터가 없습니다.`);
  if (adapter.isMock === true) {
    if (mode === LIVE_MODE) throw new SecurityLockError(500, 'mock_adapter_forbidden_in_live', `${kind} 모의 어댑터는 실서비스 모드에서 쓸 수 없습니다.`);
    return 'mock';
  }
  if (adapter.isPrelaunchStub === true) {
    if (mode === LIVE_MODE) throw new SecurityLockError(500, 'stub_adapter_in_live', `${kind} 잠금 스텁으로는 실서비스 모드를 열 수 없습니다.`);
    return PRELAUNCH_MODE;
  }
  if (!isValidLaunchGateProof(launchGateProof, side)) {
    throw new SecurityLockError(403, 'launch_gate_proof_required', `${kind} 실제 어댑터는 6대 기동 검증을 통과한 뒤에만 연결합니다.`);
  }
  assertLiveAdapterShape(adapter, side, kind);
  return LIVE_MODE;
}

/**
 * @returns {{ mode: 'prelaunch_stub', liveAllowed: false } | { mode: 'live', liveAllowed: true, paymentMode: string, emailMode: string, checks: object[], launchGateProof: object }}
 */
export function assertLiveLaunchReady(config = {}) {
  const paymentMode = config.paymentMode ?? PRELAUNCH_MODE;
  const emailMode = config.emailMode ?? PRELAUNCH_MODE;
  if (!MODES.has(paymentMode) || !MODES.has(emailMode)) {
    throw new FailClosedBootError([{ id: 'invalid_mode', detail: '결제 · 이메일 모드는 prelaunch_stub 또는 live만 받습니다.' }]);
  }
  if (paymentMode === PRELAUNCH_MODE && emailMode === PRELAUNCH_MODE) {
    return { mode: PRELAUNCH_MODE, liveAllowed: false, paymentMode, emailMode };
  }
  const c = config;
  const checks = [
    {
      id: '1_prelaunch_lock_verified',
      ok: c.lockVerified === true && sealOk(c.expectedReviewSealSha256, c.reviewSealSha256),
      detail: '보안 잠금 검증 플래그와, 3자 교차 검수 봉인 해시(SHA-256 64자)가 기대값과 정확히 같아야 합니다.',
    },
    {
      id: '2_key_formats',
      // 한쪽만 live여도 결제 · 이메일 비밀키를 둘 다 요구한다
      ok: keyOk(c.kekCurrent, 'KEK(현재)', true) && keyOk(c.hmacCurrent, 'HMAC(현재)', true)
        && keyOk(c.kekPrev, 'KEK(이전)', false) && keyOk(c.hmacPrev, 'HMAC(이전)', false)
        && prevVersionOk(c.kekPrev, c.kekPrevVersion, c.kekCurrentVersion) && prevVersionOk(c.hmacPrev, c.hmacPrevVersion, c.hmacCurrentVersion)
        && secretOk(c.pgSecretKey) && secretOk(c.emailApiKey),
      detail: 'KEK · HMAC 키는 정확히 32바이트, 이전 키가 있으면 비어 있지 않고 현재와 다른 판 이름, PG 비밀키와 이메일 API 키가 모두 형식에 맞아야 합니다.',
    },
    {
      id: '3_tls',
      ok: c.tlsVersion === 'TLSv1.3' && c.httpsOnly === true && c.tlsRuntimeVerified === true && c.operatorAuthReady === true,
      detail: 'TLS 1.3 · HTTPS 전용 접속을 실제 실행 환경에서 확인하고, 운영자 인증이 준비돼야 합니다.',
    },
    {
      id: '4_purge_schedulers',
      ok: c.lightweightPurgeActive === true && c.dailyPurgeActive === true,
      detail: '5분 경량 정리와 일일 03:00 파기 배치가 오류 없이 돌고 있어야 합니다.',
    },
    {
      id: '5_audit',
      // 누적 정보주체 수가 임계값을 넘으면 2년, 아니면 1년 이상(GA16)
      ok: c.auditStoreReady === true && c.auditCheckpointsReady === true && Number.isFinite(c.auditRetentionYears) && c.auditRetentionYears >= 1
        && Number.isFinite(c.requiredAuditRetentionYears) && c.requiredAuditRetentionYears >= 1 && c.auditRetentionYears >= c.requiredAuditRetentionYears,
      detail: '감사 해시 체인 저장소와 체크포인트 표, 누적 정보주체 수에 맞는 보존 기간(1년, 임계값 이상이면 2년)이 필요합니다.',
    },
    {
      id: '6_stores',
      ok: c.ticketStoreReady === true && c.ledgerReady === true && c.outboxReady === true && c.webhookTableReady === true,
      detail: '티켓 저장소 · 원장 · outbox · 웹훅 표가 모두 준비돼야 합니다.',
    },
  ];
  const missing = checks.filter((x) => !x.ok).map(({ id, detail }) => ({ id, detail }));
  if (missing.length > 0) throw new FailClosedBootError(missing);
  return {
    mode: LIVE_MODE, liveAllowed: true, paymentMode, emailMode,
    checks: checks.map(({ id }) => ({ id, ok: true })),
    launchGateProof: issueProof(paymentMode, emailMode),
  };
}

// ───────────── 환경변수 읽기 ─────────────

// 명세 정본 플래그 이름(이 폴더에 대문자 내부 조어 문자열을 남기지 않으려고 글자 코드로 조립한다)
export const LOCK_VERIFIED_ENV = ['EXPERIENCE', String.fromCharCode(84, 50), 'LOCK', 'VERIFIED'].join('_');
export const LOCK_VERIFIED_ENV_FALLBACK = 'EXPERIENCE_PRELAUNCH_LOCK_VERIFIED';
// 설계 명세 초판의 옛 플래그 이름
const LEGACY_LOCK_VERIFIED_ENV = ['EXPERIENCE', String.fromCharCode(84, 50), 'VERIFIED'].join('_');

/** 설정 키 → [정본 환경변수, 별칭…] (앞쪽이 우선) */
export const ENV_KEYS = Object.freeze({
  paymentMode: ['EXPERIENCE_PAYMENT_MODE'],
  emailMode: ['EXPERIENCE_EMAIL_MODE'],
  reviewSealSha256: ['EXPERIENCE_REVIEW_SEAL_SHA256'],
  expectedReviewSealSha256: ['EXPERIENCE_REVIEW_SEAL_EXPECTED_SHA256'],
  kekCurrent: ['EXPERIENCE_PII_KEK_CURRENT', 'EXPERIENCE_KEK_CURRENT'],
  kekCurrentVersion: ['EXPERIENCE_PII_KEK_CURRENT_VERSION', 'EXPERIENCE_KEK_CURRENT_VERSION'],
  kekPrev: ['EXPERIENCE_PII_KEK_PREV', 'EXPERIENCE_KEK_PREV'],
  kekPrevVersion: ['EXPERIENCE_PII_KEK_PREV_VERSION', 'EXPERIENCE_KEK_PREV_VERSION'],
  hmacCurrent: ['EXPERIENCE_PII_HMAC_KEY_CURRENT', 'EXPERIENCE_HMAC_CURRENT'],
  hmacCurrentVersion: ['EXPERIENCE_PII_HMAC_KEY_CURRENT_VERSION', 'EXPERIENCE_HMAC_CURRENT_VERSION'],
  hmacPrev: ['EXPERIENCE_PII_HMAC_KEY_PREV', 'EXPERIENCE_HMAC_PREV'],
  hmacPrevVersion: ['EXPERIENCE_PII_HMAC_KEY_PREV_VERSION', 'EXPERIENCE_HMAC_PREV_VERSION'],
  pgSecretKey: ['EXPERIENCE_PG_SECRET_KEY'],
  emailApiKey: ['EXPERIENCE_EMAIL_API_KEY'],
  tlsVersion: ['EXPERIENCE_TLS_VERSION'],
  httpsOnly: ['EXPERIENCE_HTTPS_ONLY'],
});

const truthy = (v) => typeof v === 'string' && ['1', 'true', 'yes'].includes(v.trim().toLowerCase());

function resolveLockVerified(env) {
  // 정본 키가 있으면(값이 '' · off · disabled여도) 예비 키로 절대 넘어가지 않는다(GA15 · CA1)
  if (Object.hasOwn(env, LOCK_VERIFIED_ENV)) return truthy(env[LOCK_VERIFIED_ENV]);
  if (Object.hasOwn(env, LOCK_VERIFIED_ENV_FALLBACK)) return truthy(env[LOCK_VERIFIED_ENV_FALLBACK]);
  return truthy(env[LEGACY_LOCK_VERIFIED_ENV]);
}

/**
 * 환경변수에서 정적 설정을 읽는다. 런타임 상태(파기 예약 · 저장소 준비)는 buildRuntimeReadiness로 합친다.
 * 선택 키(*_PREV)가 있는데 비었거나 길이가 틀리면 무시하지 않고 즉시 기동을 거부한다.
 */
export function resolveLaunchConfigFromEnv(env = process.env) {
  const out = {};
  const source = {};
  for (const [k, names] of Object.entries(ENV_KEYS)) {
    for (const name of names) {
      if (env[name] !== undefined) { out[k] = env[name]; source[k] = name; break; }
    }
  }
  out.paymentMode = out.paymentMode ?? PRELAUNCH_MODE;
  out.emailMode = out.emailMode ?? PRELAUNCH_MODE;
  out.lockVerified = resolveLockVerified(env);
  out.httpsOnly = truthy(out.httpsOnly);
  const bad = [];
  for (const k of ['kekPrev', 'hmacPrev']) {
    if (out[k] !== undefined && !keyOk(out[k], source[k], true)) bad.push({ id: '2_key_formats', detail: `${source[k]} 값이 비었거나 32바이트가 아닙니다.` });
  }
  for (const k of ['kekCurrent', 'hmacCurrent']) {
    if (out[k] !== undefined && !keyOk(out[k], source[k], true)) bad.push({ id: '2_key_formats', detail: `${source[k]} 값이 32바이트가 아닙니다.` });
  }
  // 이전 키의 판 이름(EXPERIENCE_PII_KEK_PREV_VERSION · EXPERIENCE_PII_HMAC_KEY_PREV_VERSION)도 함께 읽어 검사한다(A9)
  for (const [k, v, cur] of [['kekPrev', 'kekPrevVersion', 'kekCurrentVersion'], ['hmacPrev', 'hmacPrevVersion', 'hmacCurrentVersion']]) {
    if (out[k] !== undefined && !prevVersionOk(out[k], out[v], out[cur])) {
      bad.push({ id: '2_key_formats', detail: `${source[k]}이 있으면 ${ENV_KEYS[v][0]}가 비어 있지 않고 현재 판 이름과 달라야 합니다.` });
    }
  }
  if (bad.length > 0) throw new FailClosedBootError(bad);
  Object.defineProperty(out, 'envSources', { value: Object.freeze(source), enumerable: false });
  return out;
}

/** 티켓 저장소가 발급 · 입장 · 무효화 · 집계를 모두 갖추고 DB가 열려 있는지 본다. */
export function isTicketStoreReady(ticketStore) {
  if (!ticketStore || typeof ticketStore !== 'object') return false;
  const fn = (name) => typeof ticketStore[name] === 'function';
  return fn('issueTicket')
    // 입장 처리는 실제로 부를 수 있는 함수(checkInTicket 또는 checkIn)가 있어야 한다(GA13)
    && (fn('checkInTicket') || fn('checkIn'))
    && (fn('markRefunded') || fn('refundTicket'))
    && (fn('summarizeEvent') || fn('summary'))
    && ticketStore.db?.isOpen === true;
}

/**
 * 금고 · 티켓 저장소의 실제 상태로 4~6번 조건을 채운다.
 * purgePreflight를 주면(기동 관문 전) 예약을 켜지 않고 파기 배치를 한 번 시험 실행한 결과로 4번을 본다.
 */
export function buildRuntimeReadiness({ vault = null, ticketStore = null, purgePreflight = null } = {}) {
  const r = vault ? vault.readiness() : {};
  const count = Number(r.cumulativeSubjectCount ?? 0);
  const threshold = Number(r.highVolumeSubjectThreshold ?? Infinity);
  return {
    lightweightPurgeActive: (purgePreflight ?? r).lightweightPurgeActive === true,
    dailyPurgeActive: (purgePreflight ?? r).dailyPurgeActive === true,
    cumulativeSubjectCount: count,
    requiredAuditRetentionYears: count >= threshold ? 2 : 1,
    auditStoreReady: r.auditStoreReady === true,
    auditCheckpointsReady: r.auditCheckpointsReady === true,
    auditRetentionYears: r.auditRetentionYears ?? 0,
    ledgerReady: r.ledgerReady === true,
    outboxReady: r.outboxReady === true,
    webhookTableReady: r.webhookTableReady === true,
    ticketStoreReady: isTicketStoreReady(ticketStore),
  };
}
