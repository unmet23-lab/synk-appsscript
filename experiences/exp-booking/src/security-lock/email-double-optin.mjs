// 출시 전 보안 잠금 · 이메일 Double Opt-In(GET 확인 화면 → POST 확정 2단계).
// 메일 보안 스캐너가 링크를 미리 열어도(GET) 토큰은 소비되지 않고, 사람이 확인 화면에서 누른 POST 1회만 원자적으로 확정된다.
// DB에는 토큰의 SHA-256만, 링크에는 원문 토큰만 싣고 이메일 평문은 링크 · 로그 어디에도 싣지 않는다.
// 기본 발송 어댑터는 출시 전 잠금 스텁(모든 발송 403)이고, 로컬 시험용 MockEmailAdapter는 메모리 발송함에만 쌓는다.

import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { SecurityLockError, sha256Hex, maskEmail, timingSafeEqualStr } from './envelope-crypto.mjs';
import { EMAIL_PENDING_TTL_MS, WAITLIST_VERIFIED_TTL_MS, MINUTE_MS } from './pii-vault.mjs';
import { assertAdapterAllowed } from './fail-closed-gate.mjs';

export const EMAIL_MODE = 'prelaunch_stub';
export const OPTIN_PURPOSES = Object.freeze(['waitlist', 'reservation']);
export const CSRF_TTL_MS = 10 * MINUTE_MS;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const EMAIL_RE = /^[^\s@<>()[\],;:"]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const CONSENT_VERSION_RE = /^[A-Za-z0-9._-]{1,32}$/;
const ORDER_ID_RE = /^[A-Za-z0-9_-]{6,48}$/;
const SESSION_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const NAME_MAX = 50;
const PHONE_RE = /^\+?[0-9][0-9\s()-]{6,19}$/;

// 기본 잠금 스텁의 내부 오류 코드(명세 · prelaunch-calc.mjs와 같은 소문자 코드)
export const LOCKED_CODE = 't2_locked';
const locked = () => new SecurityLockError(403, LOCKED_CODE, '출시 전 보안 잠금이 풀리기 전이라 외부 이메일을 보내지 않습니다.');

/** 출시 전 잠금 기본 어댑터: 어떤 발송도 하지 않고 403으로 거부한다. */
export class PrelaunchStubEmailAdapter {
  constructor() {
    this.mode = EMAIL_MODE;
    this.isPrelaunchStub = true;
  }
  async sendVerificationEmail() { throw locked(); }
  async send() { throw locked(); }
}

/** 로컬 시험 전용: 외부 전송 0건, 메모리 발송함에만 쌓는다. 실서비스(live)에는 연결할 수 없다. */
export class MockEmailAdapter {
  constructor() {
    this.mode = 'mock';
    this.isMock = true;
    this.sent = [];
  }
  async sendVerificationEmail({ to, verifyUrl, token }) {
    this.sent.push({ to, verifyUrl, token });
    return { accepted: true, messageId: `mock-${this.sent.length}` };
  }
}

function pickEmail(email) {
  if (typeof email !== 'string' || email.length > 254 || !EMAIL_RE.test(email.trim())) {
    throw new SecurityLockError(400, 'invalid_email', '이메일 형식이 올바르지 않습니다.');
  }
  return email.trim();
}

function pickOptionalText(v, field, re, max) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || v.trim().length === 0 || v.trim().length > max || (re && !re.test(v.trim()))) {
    throw new SecurityLockError(400, `invalid_${field}`, `${field} 형식이 올바르지 않습니다.`);
  }
  return v.normalize('NFC').trim();
}

export function createDoubleOptInService({
  vault, crypto, emailAdapter = new PrelaunchStubEmailAdapter(), now = () => Date.now(), rateLimitPerMinute = 3,
  verifyBaseUrl = '/experience/verify-email', mode = null, launchGateProof = null,
} = {}) {
  if (!vault || !crypto) throw new SecurityLockError(500, 'optin_misconfigured', '금고와 암호화 객체가 필요합니다.');
  // 실제 발송 어댑터는 6대 기동 검증 증표가 있어야만, 모의 어댑터는 live가 아닐 때만 쓴다
  assertAdapterAllowed(emailAdapter, { side: 'email', mode, launchGateProof, kind: '이메일' });
  const { db } = vault;
  const csrfKey = crypto.deriveSubkey('optin-csrf');
  const issuedCsrf = new Map(); // nonce → { tokenHash, expiresAtMs } (1회용)
  const hits = new Map(); // 속도 제한 키 → 최근 1분 시각 목록

  function rateLimit(keys) {
    const t = now();
    for (const key of keys) {
      const list = (hits.get(key) ?? []).filter((x) => x > t - MINUTE_MS);
      hits.set(key, list);
      if (list.length >= rateLimitPerMinute) {
        throw new SecurityLockError(429, 'rate_limited', '요청이 너무 잦습니다. 1분 뒤 다시 시도해 주세요.');
      }
    }
    for (const key of keys) hits.get(key).push(t);
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.every((x) => x <= t - MINUTE_MS)) hits.delete(k);
  }

  function signCsrf(tokenHash, nonce, issuedAt) {
    return createHmac('sha256', csrfKey).update(`csrf|${tokenHash}|${nonce}|${issuedAt}`).digest('base64url');
  }

  async function requestVerification({
    email, purpose, teamSize, ageOver14, ageOver19OrGuardian, minorCancelNoticeAccepted, consentVersion, consentAccepted, clientIp = 'unknown', orderId,
    orderSessionToken, name, phone,
  } = {}) {
    if (!OPTIN_PURPOSES.includes(purpose)) throw new SecurityLockError(400, 'invalid_purpose', '확인 목적이 올바르지 않습니다.');
    const addr = pickEmail(email);
    if (purpose === 'waitlist' && ageOver14 !== true) {
      throw new SecurityLockError(400, 'age_under_14', '만 14세 이상만 사전 알림을 신청할 수 있습니다.');
    }
    if (purpose === 'reservation') {
      if (ageOver19OrGuardian !== true) throw new SecurityLockError(400, 'adult_or_guardian_required', '유료 예매는 만 19세 이상이거나 법정대리인 명의로만 할 수 있습니다.');
      if (minorCancelNoticeAccepted !== true) throw new SecurityLockError(400, 'minor_cancel_notice_required', '미성년자 계약 취소 안내를 확인해 주세요.');
      if (typeof orderId !== 'string' || !ORDER_ID_RE.test(orderId)) throw new SecurityLockError(400, 'invalid_orderId', '주문 번호 형식이 올바르지 않습니다.');
      if (typeof orderSessionToken !== 'string' || !SESSION_TOKEN_RE.test(orderSessionToken)) {
        throw new SecurityLockError(403, 'order_session_required', '주문을 만든 화면에서만 연락처를 연결할 수 있습니다.');
      }
    }
    const buyerName = purpose === 'reservation' ? pickOptionalText(name, 'name', null, NAME_MAX) : null;
    const buyerPhone = purpose === 'reservation' ? pickOptionalText(phone, 'phone', PHONE_RE, 20) : null;
    if (consentAccepted !== true || typeof consentVersion !== 'string' || !CONSENT_VERSION_RE.test(consentVersion)) {
      throw new SecurityLockError(400, 'consent_required', '개인정보 수집 · 이용 필수 동의가 필요합니다.');
    }
    if (teamSize !== undefined && (typeof teamSize !== 'number' || !Number.isSafeInteger(teamSize) || teamSize < 1 || teamSize > 1000)) {
      throw new SecurityLockError(400, 'invalid_teamSize', '인원은 1 이상 1000 이하의 정수여야 합니다.');
    }
    const bi = crypto.computeBlindIndex(addr);
    rateLimit([`ip:${clientIp}`, `email:${bi.hash}`]);

    const t = now();
    if (purpose === 'reservation') {
      const order = db.prepare('SELECT status, expires_at_ms, order_session_token_hash FROM order_contract_ledger WHERE order_id = ?').get(orderId);
      // 주문 세션 토큰이 맞아야 그 주문에 연락처를 붙일 수 있다(남의 주문 번호만 알아서는 못 붙인다)
      if (!order || typeof order.order_session_token_hash !== 'string' || !timingSafeEqualStr(sha256Hex(orderSessionToken), order.order_session_token_hash)) {
        throw new SecurityLockError(403, 'order_session_mismatch', '주문을 만든 화면에서만 연락처를 연결할 수 있습니다.');
      }
      if (order.status !== 'pending_payment' || Number(order.expires_at_ms) <= t) {
        throw new SecurityLockError(409, 'order_not_pending', '결제 대기 중인 주문이 아닙니다.');
      }
    }

    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = sha256Hex(rawToken);
    const id = randomUUID();
    const env = vault.newEnvelope('email_verification_pending', id);
    const expiresAtMs = t + EMAIL_PENDING_TTL_MS;
    try {
      const payload = {
        email: addr, purpose, teamSize: teamSize ?? null, consentVersion, consentedAtMs: t, orderId: purpose === 'reservation' ? orderId : null,
        ageOver14: ageOver14 === true, ageOver19OrGuardian: ageOver19OrGuardian === true, minorCancelNoticeAccepted: minorCancelNoticeAccepted === true,
        ...(purpose === 'reservation' ? { name: buyerName, phone: buyerPhone } : {}),
      };
      await vault.tx(() => {
        db.prepare(`INSERT INTO email_verification_pending (id, token_hash, email_hmac, hmac_key_version, purpose, order_id, kek_version, wrapped_dek, encrypted_payload, status, created_at_ms, expires_at_ms)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`).run(id, tokenHash, bi.hash, bi.version, purpose, purpose === 'reservation' ? orderId : null, env.kekVersion, env.wrappedDek,
          vault.enc(env.dek, 'email_verification_pending', id, 'encrypted_payload', payload), t, expiresAtMs);
      });
    } finally {
      env.dek.fill(0);
    }
    const verifyUrl = `${verifyBaseUrl}?token=${rawToken}`;
    try {
      await emailAdapter.sendVerificationEmail({ to: addr, verifyUrl, token: rawToken, purpose });
    } catch (error) {
      // 보내지 못한 확인 요청은 남기지 않는다(쓸 수 없는 대기 행 0건)
      await vault.tx(() => db.prepare('DELETE FROM email_verification_pending WHERE id = ?').run(id));
      throw error;
    }
    if (purpose === 'reservation') {
      // 새 링크를 보냈으면 같은 주문에서 「내 행보다 먼저 만든」 예전 링크만 무효로 만든다.
      // 동시에 보낸 두 요청이 서로의 링크를 지우지 않게, 같은 시각이면 삽입 순서(rowid)로 앞뒤를 가린다(GA17).
      await vault.tx(() => {
        const mine = db.prepare('SELECT rowid AS rid FROM email_verification_pending WHERE id = ?').get(id);
        if (!mine) return;
        db.prepare(`DELETE FROM email_verification_pending WHERE order_id = ? AND purpose = 'reservation' AND id != ?
          AND (created_at_ms < ? OR (created_at_ms = ? AND rowid < ?))`).run(orderId, id, t, t, mine.rid);
      });
    }
    return { requested: true, purpose, expiresAtMs, maskedEmail: maskEmail(addr) };
  }

  function tokenRow(rawToken) {
    if (typeof rawToken !== 'string' || !TOKEN_RE.test(rawToken)) throw new SecurityLockError(400, 'invalid_token', '확인 링크가 올바르지 않습니다.');
    const tokenHash = sha256Hex(rawToken);
    return { tokenHash, row: db.prepare('SELECT * FROM email_verification_pending WHERE token_hash = ?').get(tokenHash) };
  }

  function decryptPayload(row) {
    const dek = vault.openEnvelope('email_verification_pending', row.id, row);
    try {
      return JSON.parse(vault.dec(dek, 'email_verification_pending', row.id, 'encrypted_payload', row.encrypted_payload));
    } finally {
      dek.fill(0);
    }
  }

  /** GET 단계: 토큰을 절대 소비하지 않는다. 만료 행은 그 자리에서 지우고 410. */
  async function inspectVerificationToken(rawToken) {
    const { tokenHash, row } = tokenRow(rawToken);
    const t = now();
    if (!row) throw new SecurityLockError(404, 'token_not_found', '확인 링크를 찾을 수 없거나 이미 처리됐습니다.');
    if (Number(row.expires_at_ms) <= t) {
      await vault.tx(() => db.prepare('DELETE FROM email_verification_pending WHERE id = ?').run(row.id));
      throw new SecurityLockError(410, 'token_expired', '확인 링크의 유효 시간(30분)이 지났습니다. 다시 신청해 주세요.');
    }
    if (row.status !== 'pending') throw new SecurityLockError(409, 'token_already_used', '이미 확인을 마친 링크입니다.');
    const payload = decryptPayload(row);
    const nonce = randomBytes(16).toString('base64url');
    const csrfExpiresAtMs = Math.min(t + CSRF_TTL_MS, Number(row.expires_at_ms));
    issuedCsrf.set(nonce, { tokenHash, expiresAtMs: csrfExpiresAtMs });
    for (const [k, v] of issuedCsrf) if (v.expiresAtMs <= t) issuedCsrf.delete(k);
    return {
      valid: true,
      purpose: row.purpose,
      consentVersion: payload.consentVersion,
      maskedEmail: maskEmail(payload.email),
      expiresAtMs: Number(row.expires_at_ms),
      csrfToken: `${nonce}.${csrfExpiresAtMs}.${signCsrf(tokenHash, nonce, csrfExpiresAtMs)}`,
      csrfExpiresAtMs,
    };
  }

  function consumeCsrf(tokenHash, csrfToken) {
    const parts = typeof csrfToken === 'string' ? csrfToken.split('.') : [];
    const bad = () => new SecurityLockError(403, 'csrf_invalid', '확인 화면에서 다시 눌러 주세요.');
    if (parts.length !== 3) throw bad();
    const [nonce, expStr, sig] = parts;
    const exp = Number(expStr);
    if (!Number.isSafeInteger(exp) || exp <= now()) throw bad();
    if (!timingSafeEqualStr(sig, signCsrf(tokenHash, nonce, exp))) throw bad();
    const issued = issuedCsrf.get(nonce);
    if (!issued || issued.tokenHash !== tokenHash) throw bad();
    issuedCsrf.delete(nonce); // 1회용
  }

  /** POST 단계: 만료 확인 → CSRF 확인 → 단일 트랜잭션에서 pending → confirmed 원자적 1회 확정. */
  async function confirmVerificationToken({ rawToken, csrfToken, actorId = 'subject', clientIp = 'unknown' } = {}) {
    const { tokenHash, row: current } = tokenRow(rawToken);
    // 만료된 링크는 CSRF 검증보다 먼저 폐기하고 410(CSRF 만료가 링크 만료와 즉시 삭제를 가리지 않게)
    if (current && current.status === 'pending' && Number(current.expires_at_ms) <= now()) {
      await vault.tx(() => db.prepare('DELETE FROM email_verification_pending WHERE id = ?').run(current.id));
      throw new SecurityLockError(410, 'token_expired', '확인 링크의 유효 시간(30분)이 지났습니다. 다시 신청해 주세요.');
    }
    consumeCsrf(tokenHash, csrfToken);
    const t = now();
    const outcome = await vault.tx(() => {
      const changed = Number(db.prepare(`UPDATE email_verification_pending SET status = 'confirmed'
        WHERE token_hash = ? AND status = 'pending' AND expires_at_ms > ?`).run(tokenHash, t).changes);
      if (changed !== 1) {
        const row = db.prepare('SELECT id, status, expires_at_ms FROM email_verification_pending WHERE token_hash = ?').get(tokenHash);
        if (row && row.status === 'pending' && Number(row.expires_at_ms) <= t) {
          db.prepare('DELETE FROM email_verification_pending WHERE id = ?').run(row.id);
          return { error: [410, 'token_expired', '확인 링크의 유효 시간(30분)이 지났습니다. 다시 신청해 주세요.'] };
        }
        return { error: [409, 'token_already_used', '이미 확인을 마친 링크입니다.'] };
      }
      const row = db.prepare('SELECT * FROM email_verification_pending WHERE token_hash = ?').get(tokenHash);
      const payload = decryptPayload(row);
      const candidates = crypto.computeBlindIndexCandidates(payload.email).map((c) => c.hash);
      const ph = candidates.map(() => '?').join(', ');
      const bi = crypto.computeBlindIndex(payload.email);

      if (row.purpose === 'waitlist') {
        // 같은 이메일(현재 · 이전 HMAC)이 이미 확정돼 있으면 새 행을 만들지 않고 그 행을 갱신한다(정보주체 수 중복 증가 없음)
        const existing = db.prepare(`SELECT id, legal_hold FROM pii_waitlist_verified WHERE email_hmac IN (${ph}) ORDER BY created_at_ms ASC LIMIT 1`).get(...candidates);
        let waitlistId;
        let updatedExisting = false;
        if (existing) {
          // 보존 잠금이 걸린 행은 덮어쓰지 않는다(GA18)
          if (Number(existing.legal_hold) === 1) throw new SecurityLockError(409, 'legal_hold_active', '보존 잠금이 걸린 신청이라 지금은 바꿀 수 없습니다.');
          waitlistId = existing.id;
          updatedExisting = true;
          // 발송 이력(notified_at_ms)은 지우지 않고, 이미 줄어든 보관 기한은 늘리지 않는다
          db.prepare(`UPDATE pii_waitlist_verified SET email_hmac = ?, hmac_key_version = ?, team_size = ?, consent_version = ?, consented_at_ms = ?, expires_at_ms = MIN(expires_at_ms, ?)
            WHERE id = ? AND legal_hold = 0`).run(bi.hash, bi.version, payload.teamSize, payload.consentVersion, payload.consentedAtMs, t + WAITLIST_VERIFIED_TTL_MS, waitlistId);
        } else {
          waitlistId = randomUUID();
          const env = vault.newEnvelope('pii_waitlist_verified', waitlistId);
          try {
            db.prepare(`INSERT INTO pii_waitlist_verified (id, kek_version, wrapped_dek, email_enc, email_hmac, hmac_key_version, team_size, consent_version, consented_at_ms, notified_at_ms, created_at_ms, expires_at_ms, legal_hold)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 0)`).run(waitlistId, env.kekVersion, env.wrappedDek, vault.enc(env.dek, 'pii_waitlist_verified', waitlistId, 'email_enc', payload.email),
              bi.hash, bi.version, payload.teamSize, payload.consentVersion, payload.consentedAtMs, t, t + WAITLIST_VERIFIED_TTL_MS);
          } finally { env.dek.fill(0); }
          vault.incrementSubjectCountSync(1);
        }
        // 확정한 대기 행 + 같은 이메일의 남은 사전 알림 대기 행을 모두 지운다
        db.prepare('DELETE FROM email_verification_pending WHERE id = ?').run(row.id);
        const extra = Number(db.prepare(`DELETE FROM email_verification_pending WHERE purpose = 'waitlist' AND email_hmac IN (${ph})`).run(...candidates).changes);
        vault.recordAuditSync({ actorId, clientIp, action: 'update', tableName: 'pii_waitlist_verified', recordId: waitlistId, purpose: 'double_optin_confirm' });
        return { result: { confirmed: true, purpose: 'waitlist', waitlistId, removedDuplicatePending: extra, updatedExisting } };
      }

      // 예매: pii_reservations에 미리 쓰지 않는다. 결제 대기 주문에 임시 연락처 암호문과 확인 시각으로만 붙인다.
      const order = db.prepare('SELECT * FROM order_contract_ledger WHERE order_id = ?').get(payload.orderId);
      if (!order || order.status !== 'pending_payment' || Number(order.expires_at_ms) <= t || row.order_id !== order.order_id) {
        throw new SecurityLockError(409, 'order_not_pending', '결제 대기 중인 주문이 아니라 연락처를 연결하지 않았습니다.');
      }
      const dek = vault.openEnvelope('order_contract_ledger', order.order_id, order);
      try {
        const contact = vault.enc(dek, 'order_contract_ledger', order.order_id, 'pending_contact_enc', {
          email: payload.email, name: payload.name ?? null, phone: payload.phone ?? null, consentVersion: payload.consentVersion, consentedAtMs: payload.consentedAtMs,
        });
        // 키 회전 때 원장 색인도 다시 만들 수 있게 이메일 원문을 원장 DEK로 따로 암호화해 둔다(GB7)
        const subjectEmail = vault.enc(dek, 'order_contract_ledger', order.order_id, 'subject_email_enc', payload.email);
        db.prepare(`UPDATE order_contract_ledger SET pending_contact_enc = ?, subject_email_enc = ?, email_hmac = ?, hmac_key_version = ?, contact_verified_at_ms = ?
          WHERE order_id = ? AND status = 'pending_payment'`).run(contact, subjectEmail, bi.hash, bi.version, t, order.order_id);
      } finally { dek.fill(0); }
      // 같은 주문에 남은 다른 확인 링크는 모두 지운다(예전 링크로 연락처를 덮어쓰지 못하게)
      db.prepare('DELETE FROM email_verification_pending WHERE id = ?').run(row.id);
      const removedOtherLinks = Number(db.prepare('DELETE FROM email_verification_pending WHERE order_id = ?').run(order.order_id).changes);
      vault.recordAuditSync({ actorId, clientIp, action: 'update', tableName: 'order_contract_ledger', recordId: order.order_id, purpose: 'double_optin_confirm' });
      return { result: { confirmed: true, purpose: 'reservation', orderId: order.order_id, removedOtherLinks } };
    });
    if (outcome.error) throw new SecurityLockError(...outcome.error);
    return outcome.result;
  }

  return { requestVerification, inspectVerificationToken, confirmVerificationToken, emailAdapter };
}
