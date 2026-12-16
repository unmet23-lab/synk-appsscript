// 출시 전 보안 잠금 · 봉투 암호화(Envelope Encryption, NIST SP 800-38D AES-256-GCM) + 이중 HMAC 블라인드 인덱스.
// 행마다 32바이트 DEK를 새로 만들고, DEK는 KEK(현재/이전 2버전)로만 감싸 저장한다.
// 필드 암호문 AAD = "테이블:레코드:칸"(KEK 버전 미포함) → KEK 회전은 DEK만 다시 감싸고 필드 암호문은 그대로 둔다.
// 외부 패키지 0건, 네트워크 0건: node:crypto만 쓴다.

import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { QuoteError } from '../quote-engine.mjs';

export const KEY_BYTES = 32;
export const IV_BYTES = 12;
export const TAG_BYTES = 16;
const ALGO = 'aes-256-gcm';

/** 보안 잠금 모듈 공통 오류. 기존 서버 오류 처리(QuoteError status/code)와 그대로 맞물린다. */
export class SecurityLockError extends QuoteError {
  constructor(status, code, message, extra = undefined) {
    super(status, code, message);
    this.name = 'SecurityLockError';
    if (extra && typeof extra === 'object') Object.assign(this, extra);
  }
}

// ───────────── 키 파싱 ─────────────

const HEX64_RE = /^[0-9a-fA-F]{64}$/;
const B64_44_RE = /^[A-Za-z0-9+/]{43}=$/;

/**
 * hex 64자 또는 base64 44자(엄격 디코딩)만 받아 정확히 32바이트인지 확인한다. 키 값은 오류 문구에 절대 싣지 않는다.
 * Buffer/Uint8Array는 길이만 본다.
 */
export function parseStrictKey32(raw, name = 'key') {
  let buf = null;
  if (Buffer.isBuffer(raw) || raw instanceof Uint8Array) {
    buf = Buffer.from(raw);
  } else if (typeof raw === 'string') {
    const s = raw.trim();
    if (HEX64_RE.test(s)) buf = Buffer.from(s, 'hex');
    else if (B64_44_RE.test(s)) {
      const decoded = Buffer.from(s, 'base64');
      // 엄격 디코딩: 다시 인코딩했을 때 원문과 같아야 한다(느슨한 패딩 · 남는 비트 거부)
      if (decoded.toString('base64') === s) buf = decoded;
    }
  }
  if (!buf || buf.length !== KEY_BYTES) {
    const got = buf ? `${buf.length}바이트` : (typeof raw === 'string' ? `문자열 ${raw.length}자` : typeof raw);
    throw new SecurityLockError(500, 'invalid_key_length', `${name}은(는) 정확히 32바이트(hex 64자 또는 base64 44자)여야 합니다. 받은 형식: ${got}`);
  }
  return buf;
}

const VERSION_RE = /^[A-Za-z0-9._-]{1,16}$/;
function pickVersion(v, name) {
  if (typeof v !== 'string' || !VERSION_RE.test(v)) {
    throw new SecurityLockError(500, 'invalid_key_version', `${name} 버전 표기가 올바르지 않습니다.`);
  }
  return v;
}

// ───────────── 작은 도구 ─────────────

export const sha256Hex = (value) => createHash('sha256').update(value).digest('hex');

export function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/** 블라인드 인덱스용 정규화: 앞뒤 공백 제거, NFC, 소문자. 전화번호처럼 보이면 숫자만 남긴다. */
export function normalizeBlindValue(value) {
  if (typeof value !== 'string') throw new SecurityLockError(400, 'invalid_index_value', '색인할 값은 문자열이어야 합니다.');
  const s = value.normalize('NFC').trim().toLowerCase();
  if (/^\+?[0-9][0-9\s().-]{6,}$/.test(s)) return s.replace(/[^0-9]/g, '');
  return s;
}

function toBuf(blob, what) {
  if (Buffer.isBuffer(blob)) return blob;
  if (typeof blob === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(blob)) return Buffer.from(blob, 'base64');
  throw new SecurityLockError(500, `invalid_${what}`, `${what} 형식이 올바르지 않습니다.`);
}

function gcmSeal(key, plaintext, aad) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGO, key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ct]);
}

function gcmOpen(key, blob, aad, code) {
  if (blob.length < IV_BYTES + TAG_BYTES) throw new SecurityLockError(500, code, '암호문 길이가 올바르지 않습니다.');
  const iv = blob.subarray(0, IV_BYTES);
  const tag = blob.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const ct = blob.subarray(IV_BYTES + TAG_BYTES);
  try {
    const decipher = createDecipheriv(ALGO, key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]);
  } catch {
    throw new SecurityLockError(500, code, '암호문 검증에 실패했습니다(위변조 또는 문맥 불일치).');
  }
}

function ctxPart(v, name) {
  if (typeof v !== 'string' || v.length === 0) {
    throw new SecurityLockError(500, 'invalid_crypto_context', `${name} 문맥 값이 올바르지 않습니다.`);
  }
  // 구분자(:)가 들어간 구성요소는 다른 문맥과 같은 AAD 문자열을 만들 수 있어 모두 거부한다(GA20)
  if (v.includes(':')) throw new SecurityLockError(400, 'invalid_aad_component', `${name} 값에는 콜론(:)을 쓸 수 없습니다.`);
  return v;
}

export const dekAad = (tableName, recordId, kekVersion) => `dek:${ctxPart(tableName, 'tableName')}:${ctxPart(String(recordId), 'recordId')}:${ctxPart(String(kekVersion), 'kekVersion')}`;
export const fieldAad = (tableName, recordId, columnName) => `${ctxPart(tableName, 'tableName')}:${ctxPart(String(recordId), 'recordId')}:${ctxPart(columnName, 'columnName')}`;

// ───────────── 봉투 암호화 ─────────────

export function createEnvelopeCrypto({
  kekCurrent, kekCurrentVersion = 'v1', kekPrev = null, kekPrevVersion = null,
  hmacCurrent, hmacCurrentVersion = 'v1', hmacPrev = null, hmacPrevVersion = null,
} = {}) {
  const keks = new Map();
  const kekCur = pickVersion(kekCurrentVersion, 'KEK');
  keks.set(kekCur, parseStrictKey32(kekCurrent, 'KEK(현재)'));
  if (kekPrev !== null && kekPrev !== undefined) {
    const v = pickVersion(kekPrevVersion, 'KEK(이전)');
    if (v === kekCur) throw new SecurityLockError(500, 'invalid_key_version', 'KEK 이전 버전은 현재 버전과 달라야 합니다.');
    keks.set(v, parseStrictKey32(kekPrev, 'KEK(이전)'));
  }
  const hmacs = new Map();
  const hmacCur = pickVersion(hmacCurrentVersion, 'HMAC');
  hmacs.set(hmacCur, parseStrictKey32(hmacCurrent, 'HMAC 키(현재)'));
  if (hmacPrev !== null && hmacPrev !== undefined) {
    const v = pickVersion(hmacPrevVersion, 'HMAC(이전)');
    if (v === hmacCur) throw new SecurityLockError(500, 'invalid_key_version', 'HMAC 이전 버전은 현재 버전과 달라야 합니다.');
    hmacs.set(v, parseStrictKey32(hmacPrev, 'HMAC 키(이전)'));
  }

  const kekFor = (version) => {
    const key = keks.get(version);
    if (!key) throw new SecurityLockError(500, 'unknown_kek_version', `알 수 없는 KEK 버전입니다: ${String(version).slice(0, 16)}`);
    return key;
  };
  const checkDek = (dek) => {
    if (!Buffer.isBuffer(dek) || dek.length !== KEY_BYTES) throw new SecurityLockError(500, 'invalid_dek', 'DEK는 정확히 32바이트여야 합니다.');
    return dek;
  };
  const hmacHex = (key, normalized) => createHmac('sha256', key).update(`bidx:${normalized}`).digest('hex');

  const api = {
    kekCurrentVersion: kekCur,
    kekPrevVersion: keks.size > 1 ? [...keks.keys()][1] : null,
    hmacCurrentVersion: hmacCur,
    hmacPrevVersion: hmacs.size > 1 ? [...hmacs.keys()][1] : null,

    generateDek() {
      const dek = randomBytes(KEY_BYTES);
      if (dek.length !== KEY_BYTES) throw new SecurityLockError(500, 'invalid_dek', 'DEK 생성에 실패했습니다.');
      return dek;
    },

    /** 현재 KEK로만 감싼다. 출력: base64(iv(12) || authTag(16) || ciphertext) */
    wrapDek(dek, { tableName, recordId, kekVersion = kekCur }) {
      if (kekVersion !== kekCur) throw new SecurityLockError(500, 'kek_not_current', 'DEK는 현재 KEK로만 감쌀 수 있습니다.');
      return gcmSeal(kekFor(kekCur), checkDek(dek), dekAad(tableName, recordId, kekCur)).toString('base64');
    },

    unwrapDek(wrappedDek, { tableName, recordId, kekVersion }) {
      const dek = gcmOpen(kekFor(kekVersion), toBuf(wrappedDek, 'wrapped_dek'), dekAad(tableName, recordId, kekVersion), 'dek_unwrap_failed');
      return checkDek(dek);
    },

    /** 이전 KEK로 DEK만 풀어 현재 KEK + 새 IV로 다시 감싼다. 필드 암호문은 건드리지 않는다. */
    rewrapDek(wrappedDek, { tableName, recordId, fromKekVersion }) {
      const dek = api.unwrapDek(wrappedDek, { tableName, recordId, kekVersion: fromKekVersion });
      try {
        return { wrappedDek: api.wrapDek(dek, { tableName, recordId }), kekVersion: kekCur };
      } finally {
        dek.fill(0);
      }
    },

    /** 호출마다 새 12바이트 IV. AAD = 테이블:레코드:칸 (KEK 버전 미포함). */
    encryptField(dek, plaintext, { tableName, recordId, columnName }) {
      if (typeof plaintext !== 'string') throw new SecurityLockError(500, 'invalid_plaintext', '암호화할 값은 문자열이어야 합니다.');
      return gcmSeal(checkDek(dek), Buffer.from(plaintext, 'utf8'), fieldAad(tableName, recordId, columnName)).toString('base64');
    },

    decryptField(dek, ciphertextBlob, { tableName, recordId, columnName }) {
      return gcmOpen(checkDek(dek), toBuf(ciphertextBlob, 'field_ciphertext'), fieldAad(tableName, recordId, columnName), 'field_decrypt_failed').toString('utf8');
    },

    computeBlindIndex(value) {
      return { hash: hmacHex(hmacs.get(hmacCur), normalizeBlindValue(value)), version: hmacCur };
    },

    /** 회전 기간에는 현재 + 이전 두 버전의 해시로 함께 찾는다. */
    computeBlindIndexCandidates(value) {
      const normalized = normalizeBlindValue(value);
      return [...hmacs.entries()].map(([version, key]) => ({ hash: hmacHex(key, normalized), version }));
    },

    /** 용도별 하위 키(CSRF 서명 등). 현재 HMAC 키에서 이끌어 낸다. */
    deriveSubkey(label) {
      return createHmac('sha256', hmacs.get(hmacCur)).update(`subkey:${label}`).digest();
    },
  };
  return Object.freeze(api);
}

// ───────────── 마스킹 ─────────────

// 값을 통째로 가릴 키 이름(GA24 · A11 · GB19). camelCase · snake_case 모두 대소문자 무관하게 잡는다.
export const SENSITIVE_KEY_RE = /(e-?mail|phone|tel|mobile|name|ssn|resident_?id|card|account|payment_?key|birth|birthday|biz_?no|token|secret|password|passwd|api_?key|kek|hmac|dek|code|contact|corp|address|authorization|cookie|signature)/i;
// 한글 · 따옴표 같은 특수문자 로컬 파트까지 가린다(RFC 엄격 형식이 아니라 「공백 · @ 아닌 글자」 기준).
const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/gu;
const PHONE_RE = /(\+?\d{1,3}[\s-]?)?\(?\d{2,4}\)?[\s-]?\d{3,4}[\s-]?(\d{4})\b/g;
// key=value · key: value 꼴로 문자열 안에 섞인 민감 값(GA19)
const KEY_VALUE_RE = /(name|email|phone|token|secret|password|api_?key|kek|hmac|dek|payment_?key|card|ssn|account)(\s*[:=]\s*)([^\s,;}"']+)/gi;
// 32자 이상 hex · base64 · base64url 토큰
const LONG_SECRET_RE = /[A-Za-z0-9+/_-]{32,}={0,2}/g;
export const MASKED = '[MASKED]';

export function maskEmail(email) {
  if (typeof email !== 'string' || !email.includes('@')) return '***';
  const at = email.trim().lastIndexOf('@');
  const local = email.trim().slice(0, at);
  const domain = email.trim().slice(at + 1);
  const tld = domain.includes('.') ? domain.slice(domain.lastIndexOf('.')) : '';
  return `${Array.from(local)[0] ?? '*'}***@${Array.from(domain)[0] ?? '*'}***${tld}`;
}

export function maskString(s) {
  return String(s)
    .replace(KEY_VALUE_RE, (_m, k, sep) => `${k}${sep}${MASKED}`)
    .replace(EMAIL_RE, (m) => {
      const at = m.lastIndexOf('@');
      return `${Array.from(m.slice(0, at))[0] ?? '*'}***@${Array.from(m.slice(at + 1))[0] ?? '*'}***`;
    })
    .replace(LONG_SECRET_RE, (m) => `${m.slice(0, 4)}…[가림]`)
    .replace(PHONE_RE, (_m, _cc, last) => `***-****-${last}`);
}

/**
 * 로그 · 오류 출력용: 민감 키의 값은 숫자여도 통째로 가리고(null · undefined · boolean만 그대로),
 * 나머지 문자열 안의 이메일 · 전화 · 긴 토큰도 가린다.
 */
export function maskSensitive(obj, depth = 0) {
  if (depth > 6) return '[생략]';
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') return maskString(obj);
  if (typeof obj === 'number' || typeof obj === 'boolean') return obj;
  if (typeof obj === 'bigint') return String(obj);
  if (Buffer.isBuffer(obj) || obj instanceof Uint8Array) return '[바이너리 가림]';
  if (obj instanceof Error) return { name: obj.name, code: obj.code, status: obj.status, message: maskString(obj.message) };
  if (Array.isArray(obj)) return obj.map((v) => maskSensitive(v, depth + 1));
  if (typeof obj === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      if (SENSITIVE_KEY_RE.test(k) && v !== null && v !== undefined && typeof v !== 'boolean') {
        out[k] = typeof v === 'string' && /mail/i.test(k) ? maskEmail(v) : MASKED;
      } else {
        out[k] = maskSensitive(v, depth + 1);
      }
    }
    return out;
  }
  return String(typeof obj);
}

// ───────────── 운영자 서명 세션 ─────────────

export const OPERATOR_SESSION_TTL_MS = 30 * 60 * 1000;
export const OPERATOR_SESSION_ROLES = Object.freeze(['ops_admin', 'checkin_staff', 'system_worker']);
export const OPERATOR_ACTOR_RE = /^[A-Za-z0-9._:@-]{1,64}$/;
export const OPERATOR_IP_RE = /^[0-9A-Fa-f:.]{2,45}$/;
const SESSION_PREFIX = 'os1';
const B64URL_RE = /^[A-Za-z0-9_-]+$/;

function sessionSecret(secret) {
  if ((Buffer.isBuffer(secret) || secret instanceof Uint8Array) && secret.length >= KEY_BYTES) return Buffer.from(secret);
  return parseStrictKey32(secret, '운영자 세션 서명 키');
}

/**
 * 운영자 세션 증표(HMAC-SHA256 서명, 기본 30분). 역할 문자열만으로는 권한을 주지 않고,
 * 이 증표의 서명 · 만료 · 역할 · 주체 · 접속 위치가 모두 맞을 때만 운영 권한을 인정한다.
 */
export function createOperatorSessionAuthority({ secret, now = () => Date.now(), ttlMs = OPERATOR_SESSION_TTL_MS } = {}) {
  const key = sessionSecret(secret);
  if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0) throw new SecurityLockError(500, 'invalid_session_ttl', '운영자 세션 유효 시간이 올바르지 않습니다.');
  const sign = (body) => createHmac('sha256', key).update(`${SESSION_PREFIX}.${body}`).digest('base64url');
  const invalid = () => new SecurityLockError(401, 'operator_session_invalid', '운영자 세션을 확인할 수 없습니다. 다시 로그인해 주세요.');

  function issueOperatorSession({ actorId, role, clientIp } = {}) {
    if (typeof actorId !== 'string' || !OPERATOR_ACTOR_RE.test(actorId) || actorId === 'unknown') {
      throw new SecurityLockError(400, 'audit_actor_required', '운영자를 알 수 없어 세션을 만들지 않습니다.');
    }
    if (!OPERATOR_SESSION_ROLES.includes(role)) throw new SecurityLockError(403, 'forbidden_role', '이 역할로는 운영자 세션을 만들 수 없습니다.');
    if (typeof clientIp !== 'string' || !OPERATOR_IP_RE.test(clientIp)) {
      throw new SecurityLockError(400, 'audit_client_ip_required', '접속 위치를 확인할 수 없어 세션을 만들지 않습니다.');
    }
    const iat = now();
    const body = Buffer.from(JSON.stringify({ sub: actorId, role, ip: clientIp, iat, exp: iat + ttlMs, jti: randomBytes(12).toString('base64url') }), 'utf8').toString('base64url');
    return `${SESSION_PREFIX}.${body}.${sign(body)}`;
  }

  function verifyOperatorSession(token, { requiredRole = 'ops_admin', actorId, clientIp } = {}) {
    if (token === undefined || token === null || token === '') {
      throw new SecurityLockError(401, 'operator_session_required', '운영자 세션 증표가 필요합니다.');
    }
    if (typeof token !== 'string' || token.length > 1024) throw invalid();
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== SESSION_PREFIX || !B64URL_RE.test(parts[1]) || !B64URL_RE.test(parts[2])) throw invalid();
    // 디코딩된 바이트가 아니라 정준 표기 문자열끼리 비교한다(끝 글자의 여분 비트만 바꾼 변형 증표도 거부)
    const given = Buffer.from(parts[2], 'utf8');
    const expected = Buffer.from(sign(parts[1]), 'utf8');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw invalid();
    if (Buffer.from(parts[1], 'base64url').toString('base64url') !== parts[1]) throw invalid();
    let claims;
    try { claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')); } catch { throw invalid(); }
    if (!claims || typeof claims !== 'object' || !Number.isSafeInteger(claims.exp) || !Number.isSafeInteger(claims.iat)) throw invalid();
    if (claims.exp <= now()) throw new SecurityLockError(401, 'operator_session_expired', '운영자 세션이 만료됐습니다. 다시 로그인해 주세요.');
    if (claims.role !== requiredRole) throw new SecurityLockError(403, 'forbidden_role', '이 세션의 역할로는 할 수 없는 작업입니다.');
    if (actorId !== undefined && actorId !== null && claims.sub !== actorId) throw new SecurityLockError(403, 'operator_session_mismatch', '세션의 운영자와 요청한 운영자가 다릅니다.');
    if (clientIp !== undefined && clientIp !== null && claims.ip !== clientIp) throw new SecurityLockError(403, 'operator_session_mismatch', '세션을 만든 접속 위치와 다릅니다.');
    return { actorId: claims.sub, role: claims.role, clientIp: claims.ip, issuedAtMs: claims.iat, expiresAtMs: claims.exp };
  }

  return Object.freeze({ ttlMs, issueOperatorSession, verifyOperatorSession });
}
