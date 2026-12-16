// 출시 전 보안 잠금 · PG 결제 검증, 복합키 Outbox(발권 · 무효화 · 환불), 보상 취소, 타 주문 격리, 법정 청약철회 경계.
// 실제 PG와 통신하는 코드는 없다. 기본 어댑터는 모든 호출을 403으로 거부하는 출시 전 잠금 스텁이고,
// MockPaymentAdapter는 로컬 시험 전용 메모리 모의 PG다(외부 네트워크 0건). 실제 어댑터는 6대 기동 검증 증표가 있어야만 연결한다.

import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { SecurityLockError, timingSafeEqualStr, maskSensitive, sha256Hex } from './envelope-crypto.mjs';
import { ORDER_PENDING_TTL_MS, RESERVATION_AFTER_EVENT_MS, HOUR_MS, MINUTE_MS, addYearsMs, ALLOWED_ROLES } from './pii-vault.mjs';
import { assertAdapterAllowed, isTicketStoreReady, LIVE_MODE } from './fail-closed-gate.mjs';
import { calculateRefund, REFUND_PRODUCTS, REFUND_REASONS } from '../prelaunch-calc.mjs';
import { calculateTeamTalkQuote, calculateOrbitPopupQuote, calculateRestTripQuote, ORBIT_TICKET_PRICES } from '../quote-engine.mjs';
import { EVENT_ID_RE } from '../ticket-store.mjs';

export const PAYMENT_MODE = 'prelaunch_stub';
export const ORDER_ID_RE = /^[A-Za-z0-9_-]{6,48}$/;
const PAYMENT_KEY_RE = /^[A-Za-z0-9_-]{6,200}$/;
const WEBHOOK_EVENT_RE = /^[A-Za-z0-9._:-]{1,128}$/;
const ACTOR_RE = /^[A-Za-z0-9._:@-]{1,64}$/;
const IP_RE = /^[0-9A-Fa-f:.]{2,45}$/;
const CURRENCY_RE = /^[A-Z]{3}$/;
export const CONTRACT_RETENTION_YEARS = 5;
/** 상품별 인원 범위(1호 팀 토크 · 2호 오르빗 4인 · 3호 쉼 여행) */
export const PRODUCT_TEAM_RANGES = Object.freeze({ team_talk: Object.freeze([12, 30]), orbit04: Object.freeze([2, 4]), rest_trip: Object.freeze([12, 24]) });
/** 티켓 저장소로 발권하는 상품(2~4인 티켓). 1호 · 3호는 단체 계약이라 티켓을 만들지 않는다. */
export const TICKETED_PRODUCTS = Object.freeze(['orbit04']);
/** 운영자만 고를 수 있는 주최 측 사유 */
export const HOST_REASONS = Object.freeze(REFUND_REASONS.filter((r) => r.startsWith('host_')));
const PROCESSING_STALE_MS = 10 * MINUTE_MS;

// 기본 잠금 스텁의 내부 오류 코드(명세 · prelaunch-calc.mjs와 같은 소문자 코드)
export const LOCKED_CODE = 't2_locked';
const locked = () => new SecurityLockError(403, LOCKED_CODE, '출시 전 보안 잠금이 풀리기 전이라 실결제 · 취소 · 조회를 하지 않습니다.');

/** 출시 전 잠금 기본 어댑터: 실결제 · 취소 · 조회 모두 403. */
export class PrelaunchStubPaymentAdapter {
  constructor() {
    this.mode = PAYMENT_MODE;
    this.isPrelaunchStub = true;
  }
  async getPayment() { throw locked(); }
  async confirmPayment() { throw locked(); }
  async cancelPayment() { throw locked(); }
}

export function signWebhookPayload(rawBody, timestampSec, secret) {
  return createHmac('sha256', secret).update(`${timestampSec}.${rawBody}`).digest('hex');
}

/** 로컬 시험 전용 모의 PG. 결제 등록, 조회, 승인, 취소, 웹훅 서명과 장애 스위치를 준다. 실서비스(live)에는 연결할 수 없다. */
export class MockPaymentAdapter {
  constructor() {
    this.mode = 'mock';
    this.isMock = true;
    this.payments = new Map();
    this.cancelCalls = [];
    this.getCalls = 0;
    this.switches = { cancelTimeoutOnce: false, cancelTimeoutNoApply: false, cancelAlwaysFail: false, getPaymentFail: false, delayMs: 0 };
  }

  async #delay() { if (this.switches.delayMs > 0) await new Promise((r) => setTimeout(r, this.switches.delayMs)); }

  /** 결제 등록(중복결제 · 금액 위변조 시나리오는 같은 주문에 다른 키 · 다른 금액으로 등록한다). */
  registerPayment({ paymentKey, orderId, amountKrw, currency = 'KRW', status = 'DONE' }) {
    const p = { paymentKey, orderId, amountKrw, currency, status, balanceAmountKrw: amountKrw, cancels: [] };
    this.payments.set(paymentKey, p);
    return structuredClone(p);
  }

  /** PG 화면에서 직접 취소한 것처럼(우리 서버를 거치지 않은 외부 취소) 상태를 바꾼다. */
  cancelExternally(paymentKey, amountKrw = null) {
    const p = this.payments.get(paymentKey);
    const amt = amountKrw ?? p.balanceAmountKrw;
    p.cancels.push({ idempotencyKey: `external-${p.cancels.length + 1}`, cancelAmountKrw: amt });
    p.balanceAmountKrw -= amt;
    p.status = p.balanceAmountKrw === 0 ? 'CANCELED' : 'PARTIAL_CANCELED';
    return structuredClone(p);
  }

  async getPayment(query) {
    this.getCalls += 1;
    await this.#delay();
    if (this.switches.getPaymentFail) throw Object.assign(new Error('모의 PG 조회 실패'), { code: 'pg_unavailable' });
    if (typeof query === 'string') {
      const p = this.payments.get(query);
      return p ? structuredClone(p) : null;
    }
    if (query && typeof query.orderId === 'string') {
      const found = [...this.payments.values()].filter((p) => p.orderId === query.orderId);
      const done = found.find((p) => p.status === 'DONE' || p.status === 'PARTIAL_CANCELED');
      // 주문 번호로 찾았는데 결제가 없으면 실제 PG처럼 「결제 없음」을 명시적으로 돌려준다
      return done ? structuredClone(done) : (found[0] ? structuredClone(found[0]) : { orderId: query.orderId, status: 'NOT_FOUND' });
    }
    return null;
  }

  async confirmPayment({ paymentKey, orderId, amountKrw }) {
    const p = this.payments.get(paymentKey);
    if (!p || p.orderId !== orderId || p.amountKrw !== amountKrw) throw Object.assign(new Error('모의 PG 승인 거부'), { code: 'pg_rejected', status: 400 });
    // 이미 취소된 결제를 승인 상태로 되돌리지 않는다(GA9)
    if (p.status === 'CANCELED' || p.status === 'PARTIAL_CANCELED') throw Object.assign(new Error('모의 PG: 이미 취소된 결제'), { code: 'already_canceled', status: 409 });
    p.status = 'DONE';
    return structuredClone(p);
  }

  async cancelPayment({ paymentKey, cancelAmountKrw, idempotencyKey, reason }) {
    this.cancelCalls.push({ paymentKey, cancelAmountKrw, idempotencyKey, reason });
    await this.#delay();
    if (this.switches.cancelAlwaysFail) throw Object.assign(new Error('모의 PG 취소 거부'), { code: 'pg_rejected', status: 400 });
    if (this.switches.cancelTimeoutNoApply) {
      throw Object.assign(new Error('모의 PG 응답 시간 초과'), { code: 'pg_timeout' });
    }
    const p = this.payments.get(paymentKey);
    if (!p) throw Object.assign(new Error('모의 PG: 결제 없음'), { code: 'pg_not_found', status: 404 });
    const prior = p.cancels.find((c) => c.idempotencyKey === idempotencyKey);
    if (prior && prior.cancelAmountKrw !== cancelAmountKrw) {
      throw Object.assign(new Error('모의 PG: 같은 멱등성 키로 금액이 다른 취소'), { code: 'idempotency_conflict', status: 409 });
    }
    if (!prior) {
      if (cancelAmountKrw > p.balanceAmountKrw) throw Object.assign(new Error('모의 PG: 취소 가능 잔액 초과'), { code: 'pg_rejected', status: 400 });
      p.cancels.push({ idempotencyKey, cancelAmountKrw });
      p.balanceAmountKrw -= cancelAmountKrw;
      p.status = p.balanceAmountKrw === 0 ? 'CANCELED' : 'PARTIAL_CANCELED';
    }
    if (this.switches.cancelTimeoutOnce) {
      // 취소는 PG에 반영됐지만 응답만 잃어버린 애매한 경우
      this.switches.cancelTimeoutOnce = false;
      throw Object.assign(new Error('모의 PG 응답 시간 초과'), { code: 'pg_timeout' });
    }
    return structuredClone(p);
  }

  signWebhook(rawBody, timestampSec, secret) {
    return signWebhookPayload(rawBody, timestampSec, secret);
  }
}

// ───────────── 환불: 법정 청약철회 경계 ─────────────

/**
 * 기존 약정 환불 계산(calculateRefund)을 감싼다. 소비자 거래가 전자상거래법 제17조 · 제18조 청약철회 대상이면
 * (statutoryWithdrawalEligible === true) 약정 공제보다 법정 100% 전액 환급을 우선한다.
 */
export function calculateRefundWithStatutoryBoundary(input = {}) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new SecurityLockError(400, 'invalid_body', '요청 본문은 JSON 객체여야 합니다.');
  const { statutoryWithdrawalEligible, ...rest } = input;
  if (statutoryWithdrawalEligible !== undefined && typeof statutoryWithdrawalEligible !== 'boolean') {
    throw new SecurityLockError(400, 'invalid_statutoryWithdrawalEligible', 'statutoryWithdrawalEligible는 true 또는 false여야 합니다.');
  }
  const contractual = calculateRefund(rest);
  if (statutoryWithdrawalEligible !== true) return { ...contractual, statutoryOverride: false };
  return {
    ...contractual,
    refundRate: 100,
    refundAmount: contractual.paidAmount,
    retainedAmount: 0,
    band: 'statutory_withdrawal_100',
    statutoryOverride: true,
    contractualRefundAmount: contractual.refundAmount,
    ruleSummary: `전자상거래법 제17조 · 제18조 청약철회 대상이라 약정 공제 없이 전액 환급합니다. (약정 기준: ${contractual.ruleSummary})`,
  };
}

// ───────────── 웹훅 서명 ─────────────

export function verifyWebhookSignature({ rawBody, signatureHeader, timestampSec, webhookSecret, toleranceSec = 300, nowMs = Date.now() }) {
  if (typeof rawBody !== 'string' || typeof webhookSecret !== 'string' || webhookSecret.length < 16) {
    throw new SecurityLockError(401, 'webhook_signature_invalid', '웹훅 서명을 확인할 수 없습니다.');
  }
  const ts = Number(timestampSec);
  if (!Number.isSafeInteger(ts) || Math.abs(Math.floor(nowMs / 1000) - ts) > toleranceSec) {
    throw new SecurityLockError(401, 'webhook_timestamp_out_of_window', '웹훅 시각이 허용 범위(±5분)를 벗어났습니다.');
  }
  const given = typeof signatureHeader === 'string' ? signatureHeader.replace(/^v1=/, '').trim().toLowerCase() : '';
  const expected = signWebhookPayload(rawBody, ts, webhookSecret);
  if (!/^[0-9a-f]{64}$/.test(given) || !timingSafeEqualStr(given, expected)) {
    throw new SecurityLockError(401, 'webhook_signature_invalid', '웹훅 서명이 맞지 않습니다.');
  }
  return true;
}


// ───────────── 오케스트레이터 ─────────────

const AMBIGUOUS_CODES = new Set(['pg_timeout', 'pg_unavailable', 'ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT']);
const isAmbiguous = (e) => AMBIGUOUS_CODES.has(e?.code) || e?.status === undefined || Number(e?.status) >= 500;
const errLabel = (e) => String(maskSensitive(`${e?.code ?? 'error'}: ${e?.message ?? ''}`)).slice(0, 300);
const safeInt = (v) => Number.isSafeInteger(v);

const UPSERT_VOID_SQL = `INSERT INTO ticket_sync_outbox (order_id, op, idempotency_key, payload_json, state, attempts, created_at_ms, updated_at_ms)
  VALUES (?, 'void_ticket', ?, '{}', 'pending', 0, ?, ?)
  ON CONFLICT(order_id, op) DO UPDATE SET state = 'pending', attempts = 0, last_error = NULL, updated_at_ms = excluded.updated_at_ms`;

/**
 * PG 결제 응답의 숫자 · 통화 · 상태가 서로 맞는지(GA9). NaN · 음수 · 소수 · 잔액 초과 금지,
 * DONE인데 잔액 0, 부분 취소인데 잔액이 없거나 0 · 전액인 응답도 믿지 않는다. 전액 취소(CANCELED)의 잔액 누락은 0으로 본다.
 */
function paymentPayloadOk(p) {
  if (!p || typeof p !== 'object') return false;
  if (!safeInt(p.amountKrw) || p.amountKrw <= 0) return false;
  if (p.balanceAmountKrw !== undefined && (!safeInt(p.balanceAmountKrw) || p.balanceAmountKrw < 0 || p.balanceAmountKrw > p.amountKrw)) return false;
  if (p.status === 'DONE' && p.balanceAmountKrw === 0) return false;
  if (p.status === 'PARTIAL_CANCELED' && (!safeInt(p.balanceAmountKrw) || p.balanceAmountKrw <= 0 || p.balanceAmountKrw >= p.amountKrw)) return false;
  if (p.status === 'CANCELED' && p.balanceAmountKrw !== undefined && p.balanceAmountKrw !== 0) return false;
  return typeof p.currency === 'string' && CURRENCY_RE.test(p.currency);
}
const balanceOf = (p) => {
  if (p.balanceAmountKrw !== undefined) return p.balanceAmountKrw;
  return p.status === 'CANCELED' ? 0 : p.amountKrw;
};
/** 아직 돌려줄 돈이 남은 결제(완료, 또는 잔액이 남은 부분 취소) */
const hasRefundableBalance = (p) => p.status === 'DONE' || (p.status === 'PARTIAL_CANCELED' && balanceOf(p) > 0);

/** 이번 환불 줄 하나(멱등성 키 + 정확한 금액)가 취소 내역에 있는지. 누적 차액만으로는 인정하지 않는다(GA8). */
function hasExactCancel(p, row) {
  const amt = Number(row.amount_krw);
  if (Array.isArray(p.cancels) && p.cancels.some((c) => c && c.idempotencyKey === row.refund_idempotency_key && c.cancelAmountKrw === amt)) return true;
  return p.lastCancelIdempotencyKey === row.refund_idempotency_key && p.lastCancelledAmountKrw === amt;
}

/** 환불(취소) 응답이 이 환불 줄을 실제로 반영했는지 대조한다. */
function cancelResponseVerified(res, row) {
  if (!res || typeof res !== 'object' || res.paymentKey !== row.payment_key) return false;
  return hasExactCancel(res, row);
}

/** 응답을 잃은 취소: PG의 실제 취소 내역(멱등성 키 + 금액)으로만 성공을 인정한다. */
function cancelConfirmedByPg(payment, row) {
  if (!payment || typeof payment !== 'object' || payment.paymentKey !== row.payment_key) return false;
  return hasExactCancel(payment, row);
}

/** 서버가 직접 계산한 금액(견적 엔진). 2호 티켓 견적 입력이 없으면 null(티켓 가격 배수로 따로 검증). */
function serverQuotedAmount(product, teamSize, quoteInput) {
  if (quoteInput !== undefined && quoteInput !== null && (typeof quoteInput !== 'object' || Array.isArray(quoteInput))) {
    throw new SecurityLockError(400, 'invalid_quoteInput', '견적 입력은 객체여야 합니다.');
  }
  if (product === 'orbit04') {
    if (!quoteInput) return null;
    const q = calculateOrbitPopupQuote(quoteInput);
    return teamSize * q.input.ticketPrice;
  }
  if (!quoteInput) throw new SecurityLockError(400, 'quote_input_required', '단체 상품은 서버가 견적을 직접 계산해야 해서 견적 입력이 필요합니다.');
  const input = { ...quoteInput, headcount: quoteInput.headcount ?? teamSize };
  const q = product === 'team_talk' ? calculateTeamTalkQuote(input) : calculateRestTripQuote(input);
  if (q.input.headcount !== teamSize) throw new SecurityLockError(400, 'quote_headcount_mismatch', '견적 인원과 주문 인원이 다릅니다.');
  return product === 'team_talk' ? q.pricing.programTotalWithVat : q.pricing.supplyWithVat;
}

export function createPaymentOrchestrator({
  vault, crypto, ticketStore = null, pgAdapter = new PrelaunchStubPaymentAdapter(), now = () => Date.now(), mode = null, launchGateProof = null, operatorAuth = null,
} = {}) {
  if (!vault || !crypto) throw new SecurityLockError(500, 'payment_misconfigured', '금고와 암호화 객체가 필요합니다.');
  // 운영자 경로(주최 측 · 법정 청약철회 환불)는 서명된 운영자 세션 증표로만 연다
  const sessions = operatorAuth ?? vault.operatorAuth;
  if (!sessions || typeof sessions.verifyOperatorSession !== 'function') throw new SecurityLockError(500, 'operator_auth_missing', '운영자 세션 확인 장치가 없습니다.');
  // 실제 PG 어댑터는 6대 기동 검증 증표가 있어야만, 모의 어댑터는 live가 아닐 때만 쓴다
  assertAdapterAllowed(pgAdapter, { side: 'payment', mode, launchGateProof, kind: '결제' });
  // 실서비스 결제는 발권 · 입장 · 무효화를 맡을 티켓 저장소가 준비돼 있어야만 연다(D1)
  if (mode === LIVE_MODE && !isTicketStoreReady(ticketStore)) {
    throw new SecurityLockError(500, 'ticket_store_required_in_live', '실서비스 결제는 준비된 티켓 저장소 없이 열 수 없습니다.');
  }
  const { db } = vault;
  const getLedger = (orderId) => db.prepare('SELECT * FROM order_contract_ledger WHERE order_id = ?').get(orderId);

  // ───── 주문별 직렬 실행(발권 · 취소 · 결제 확정이 같은 주문에서 겹치지 않게) ─────
  const orderLocks = new Map();
  async function withOrderLock(orderId, fn) {
    const prev = orderLocks.get(orderId) ?? Promise.resolve();
    let release;
    const gate = new Promise((r) => { release = r; });
    const tail = prev.then(() => gate);
    orderLocks.set(orderId, tail);
    try {
      await prev;
      return await fn();
    } finally {
      release();
      if (orderLocks.get(orderId) === tail) orderLocks.delete(orderId);
    }
  }

  function pickOrderId(v) {
    if (typeof v !== 'string' || !ORDER_ID_RE.test(v)) throw new SecurityLockError(400, 'invalid_orderId', '주문 번호 형식이 올바르지 않습니다.');
    return v;
  }
  function pickPaymentKey(v) {
    if (typeof v !== 'string' || !PAYMENT_KEY_RE.test(v)) throw new SecurityLockError(400, 'invalid_paymentKey', '결제 키 형식이 올바르지 않습니다.');
    return v;
  }

  function insertPaymentLedger({ orderId, paymentKey, eventType, amountKrw, reasonCode = null, currency = 'KRW' }) {
    const t = now();
    db.prepare(`INSERT INTO payment_ledger (id, order_id, payment_key, event_type, amount_krw, currency, reason_code, created_at_ms, expires_at_ms, legal_hold)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`).run(randomUUID(), orderId, paymentKey ?? null, eventType, amountKrw, currency, reasonCode, t, addYearsMs(t, CONTRACT_RETENTION_YEARS));
  }
  const currencyOfPayment = (paymentKey) => db.prepare('SELECT currency FROM payment_ledger WHERE payment_key = ? ORDER BY created_at_ms DESC LIMIT 1').get(paymentKey)?.currency ?? 'KRW';

  function recordWebhook(webhookEventId, orderId, paymentKey, state) {
    if (!webhookEventId) return;
    db.prepare('INSERT OR IGNORE INTO webhook_events (webhook_event_id, order_id, payment_key, state, processed_at_ms) VALUES (?, ?, ?, ?, ?)').run(webhookEventId, orderId, paymentKey, state, now());
  }

  /** 이미 처리한 웹훅 이벤트: 같은 주문 · 같은 결제 키일 때만 멱등 재생, 다르면 충돌. */
  function seenWebhookSync(webhookEventId, orderId, paymentKey) {
    if (!webhookEventId) return null;
    const seen = db.prepare('SELECT state, order_id, payment_key FROM webhook_events WHERE webhook_event_id = ?').get(webhookEventId);
    if (!seen) return null;
    if (seen.order_id === orderId && seen.payment_key === paymentKey) return { replay: { idempotentReplay: true, orderId: seen.order_id, state: seen.state } };
    vault.recordSecurityAlertSync('webhook_event_conflict', orderId, { webhookEventId });
    return { conflict: true };
  }

  function isolateExcessSync({ orderId, payment, webhookEventId, reason }) {
    const t = now();
    const amount = balanceOf(payment);
    let queued = false;
    if (amount > 0) {
      queued = Number(db.prepare(`INSERT INTO refund_outbox (refund_idempotency_key, order_id, payment_key, amount_krw, reason_code, is_duplicate_excess, state, attempts, created_at_ms, updated_at_ms)
        VALUES (?, ?, ?, ?, ?, 1, 'pending', 0, ?, ?) ON CONFLICT(refund_idempotency_key) DO NOTHING`).run(`refund:dup:${payment.paymentKey}`, orderId, payment.paymentKey, amount, reason, t, t).changes) === 1;
    }
    insertPaymentLedger({ orderId, paymentKey: payment.paymentKey, eventType: 'duplicate_excess_isolated', amountKrw: payment.amountKrw, reasonCode: reason, currency: payment.currency });
    vault.recordSecurityAlertSync('duplicate_payment_excess', orderId, { reason, amountKrw: amount });
    recordWebhook(webhookEventId, orderId, payment.paymentKey, 'duplicate_isolated');
    return queued;
  }

  // ───── 주문 생성 ─────
  async function createPendingOrder({
    orderId, product, eventId, teamSize, quoteInput = null, amountKrw = null, eventStartAtMs, eventEndAtMs, buyerSummary = null,
  } = {}) {
    pickOrderId(orderId);
    if (!REFUND_PRODUCTS.includes(product)) throw new SecurityLockError(400, 'invalid_product', '상품 값이 올바르지 않습니다.');
    if (typeof eventId !== 'string' || !EVENT_ID_RE.test(eventId)) throw new SecurityLockError(400, 'invalid_eventId', '행사 번호 형식이 올바르지 않습니다.');
    const [minTeam, maxTeam] = PRODUCT_TEAM_RANGES[product];
    if (!safeInt(teamSize) || teamSize < minTeam || teamSize > maxTeam) {
      throw new SecurityLockError(400, 'invalid_teamSize', `이 상품의 인원은 ${minTeam}~${maxTeam}명이어야 합니다.`);
    }
    if (amountKrw !== null && amountKrw !== undefined && (!safeInt(amountKrw) || amountKrw < 1 || amountKrw > 100_000_000)) {
      throw new SecurityLockError(400, 'invalid_amountKrw', '금액은 1원 이상 1억 원 이하의 정수여야 합니다.');
    }
    // 금액은 서버가 정한다: 견적 엔진 결과와 1원이라도 다르면 거부
    const quoted = serverQuotedAmount(product, teamSize, quoteInput);
    let finalAmount;
    if (quoted !== null) {
      if (amountKrw !== null && amountKrw !== undefined && amountKrw !== quoted) throw new SecurityLockError(400, 'amount_quote_mismatch', '결제 금액이 서버 견적과 다릅니다.');
      finalAmount = quoted;
    } else {
      if (amountKrw === null || amountKrw === undefined || !ORBIT_TICKET_PRICES.some((p) => p * teamSize === amountKrw)) {
        throw new SecurityLockError(400, 'amount_quote_mismatch', '결제 금액이 티켓 가격 × 인원과 다릅니다.');
      }
      finalAmount = amountKrw;
    }
    if (!safeInt(finalAmount) || finalAmount < 1 || finalAmount > 100_000_000) throw new SecurityLockError(400, 'invalid_amountKrw', '금액은 1원 이상 1억 원 이하의 정수여야 합니다.');
    if (!safeInt(eventEndAtMs) || eventEndAtMs <= 0) throw new SecurityLockError(400, 'invalid_eventEndAtMs', '행사 종료 시각이 올바르지 않습니다.');
    if (!safeInt(eventStartAtMs) || eventStartAtMs <= 0 || eventStartAtMs > eventEndAtMs) {
      throw new SecurityLockError(400, 'invalid_eventStartAtMs', '행사 시작 시각이 없거나 종료 시각보다 늦습니다.');
    }
    const orderSessionToken = randomBytes(32).toString('base64url');
    const t = now();
    const env = vault.newEnvelope('order_contract_ledger', orderId);
    try {
      await vault.tx(() => {
        if (getLedger(orderId)) throw new SecurityLockError(409, 'order_exists', '이미 있는 주문 번호입니다.');
        db.prepare(`INSERT INTO order_contract_ledger (order_id, product, event_id, team_size, amount_krw, currency, status, payment_key, kek_version, wrapped_dek, buyer_summary_enc,
          pending_contact_enc, order_session_token_hash, event_start_at_ms, event_end_at_ms, created_at_ms, expires_at_ms, legal_hold)
          VALUES (?, ?, ?, ?, ?, 'KRW', 'pending_payment', NULL, ?, ?, ?, NULL, ?, ?, ?, ?, ?, 0)`).run(orderId, product, eventId, teamSize, finalAmount, env.kekVersion, env.wrappedDek,
          vault.enc(env.dek, 'order_contract_ledger', orderId, 'buyer_summary_enc', buyerSummary), sha256Hex(orderSessionToken), eventStartAtMs, eventEndAtMs, t, t + ORDER_PENDING_TTL_MS);
      });
    } finally { env.dek.fill(0); }
    // 주문 세션 토큰은 해시만 저장하고 원문은 여기서 한 번만 돌려준다
    return { orderId, status: 'pending_payment', amountKrw: finalAmount, currency: 'KRW', expiresAtMs: t + ORDER_PENDING_TTL_MS, orderSessionToken };
  }

  // ───── 결제 확정 ─────
  function assertWebhookPayloadMatches(rawBody, { orderId, paymentKey, webhookEventId }) {
    if (rawBody === undefined || rawBody === null) return;
    const mismatch = () => new SecurityLockError(400, 'webhook_payload_mismatch', '웹훅 본문이 요청한 주문 · 결제와 맞지 않습니다.');
    if (typeof rawBody !== 'string') throw mismatch();
    let body;
    try { body = JSON.parse(rawBody); } catch { throw mismatch(); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw mismatch();
    for (const layer of [body, body.data].filter((x) => x && typeof x === 'object' && !Array.isArray(x))) {
      if (layer.orderId !== undefined && layer.orderId !== orderId) throw mismatch();
      if (layer.paymentKey !== undefined && layer.paymentKey !== paymentKey) throw mismatch();
      if (layer.webhookEventId !== undefined && layer.webhookEventId !== webhookEventId) throw mismatch();
    }
  }

  async function processPaymentConfirmation({ webhookEventId = null, orderId, paymentKey, webhookSignature, webhookTimestampSec, rawBody, webhookSecret } = {}) {
    pickOrderId(orderId);
    pickPaymentKey(paymentKey);
    if (webhookEventId !== null && (typeof webhookEventId !== 'string' || !WEBHOOK_EVENT_RE.test(webhookEventId))) {
      throw new SecurityLockError(400, 'invalid_webhookEventId', '웹훅 이벤트 번호 형식이 올바르지 않습니다.');
    }
    const secretConfigured = webhookSecret !== undefined && webhookSecret !== null && webhookSecret !== '';
    const signatureGiven = typeof webhookSignature === 'string' ? webhookSignature.trim() !== '' : (webhookSignature !== undefined && webhookSignature !== null);
    if (secretConfigured && !signatureGiven) throw new SecurityLockError(401, 'webhook_signature_missing', '웹훅 서명이 없습니다.');
    if (signatureGiven) verifyWebhookSignature({ rawBody, signatureHeader: webhookSignature, timestampSec: webhookTimestampSec, webhookSecret, nowMs: now() });
    assertWebhookPayloadMatches(rawBody, { orderId, paymentKey, webhookEventId });
    return withOrderLock(orderId, () => confirmLocked({ webhookEventId, orderId, paymentKey }));
  }

  async function confirmLocked({ webhookEventId, orderId, paymentKey }) {
    const early = await vault.tx(() => seenWebhookSync(webhookEventId, orderId, paymentKey));
    if (early?.replay) return early.replay;
    if (early?.conflict) throw new SecurityLockError(409, 'webhook_event_conflict', '같은 웹훅 이벤트 번호가 다른 주문 · 결제로 이미 처리됐습니다.');

    // 서명과 상관없이 항상 서버가 PG에 다시 물어 실거래를 확인한다
    let payment;
    try {
      payment = await pgAdapter.getPayment(paymentKey);
    } catch (error) {
      if (error instanceof SecurityLockError) throw error;
      throw new SecurityLockError(502, 'pg_unavailable', 'PG 조회에 실패해 확정하지 않았습니다. 잠시 뒤 다시 처리합니다.');
    }
    if (!payment) throw new SecurityLockError(404, 'payment_not_found', 'PG에 해당 결제가 없습니다.');

    // 귀속 확인 최우선: 다른 주문의 결제면 절대 취소하지 않고 막기만 한다
    if (payment.orderId !== orderId || payment.paymentKey !== paymentKey) {
      await vault.tx(() => vault.recordSecurityAlertSync('order_ownership_mismatch', orderId, { requestedOrderId: orderId, pgOrderId: String(payment.orderId).slice(0, 48) }));
      throw new SecurityLockError(409, 'order_ownership_mismatch', '이 결제는 요청한 주문의 결제가 아닙니다.');
    }

    const t = now();
    const outcome = await vault.tx(() => {
      const seen = seenWebhookSync(webhookEventId, orderId, paymentKey);
      if (seen?.replay) return { result: seen.replay };
      if (seen?.conflict) return { error: [409, 'webhook_event_conflict', '같은 웹훅 이벤트 번호가 다른 주문 · 결제로 이미 처리됐습니다.'] };
      // PG 응답 숫자 · 통화가 이상하면(NaN · 음수 · 잔액 초과) 아무것도 바꾸지 않고 경보 후 보류
      if (!paymentPayloadOk(payment)) {
        vault.recordSecurityAlertSync('pg_payload_invalid', orderId, { status: String(payment.status).slice(0, 32) });
        return { error: [502, 'pg_payload_invalid', 'PG 결제 응답 값이 올바르지 않아 처리를 보류했습니다.'] };
      }
      const ledger = getLedger(orderId);
      if (!ledger) {
        // 원장에 없는 주문: 같은 가맹점의 다른 상품 결제일 수 있어 자동 환불하지 않고 운영자 확인으로 보류한다(CA8)
        vault.recordSecurityAlertSync('unknown_order_payment', orderId, { status: String(payment.status).slice(0, 32), amountKrw: payment.amountKrw });
        recordWebhook(webhookEventId, orderId, paymentKey, 'manual_review');
        return { result: { ok: false, orderId, manualReviewRequired: true, reason: 'order_missing' } };
      }

      // 이 주문에 이미 묶인 같은 결제 키의 재수신
      if (ledger.payment_key === paymentKey) {
        if (ledger.status === 'paid_confirmed') {
          if (payment.status === 'DONE') {
            recordWebhook(webhookEventId, orderId, paymentKey, 'processed');
            return { result: { orderId, status: 'paid_confirmed', idempotentReplay: true } };
          }
          const priorCancelled = Number(ledger.refund_amount_krw ?? 0);
          const cancelledNow = payment.amountKrw - balanceOf(payment);
          if (payment.status === 'PARTIAL_CANCELED') {
            // PG 화면 등에서 일부만 취소: 계약은 살아 있으므로 원장을 닫거나 티켓을 무효화하지 않고 누적 취소액만 적는다(GA5 · CA4)
            if (cancelledNow > priorCancelled) {
              db.prepare(`UPDATE order_contract_ledger SET refund_amount_krw = ? WHERE order_id = ? AND status = 'paid_confirmed' AND payment_key = ?`).run(cancelledNow, orderId, paymentKey);
              insertPaymentLedger({ orderId, paymentKey, eventType: 'external_partial_cancel', amountKrw: cancelledNow - priorCancelled, reasonCode: payment.status, currency: payment.currency });
              vault.recordSecurityAlertSync('external_partial_cancel', orderId, { cancelledAmountKrw: cancelledNow, balanceAmountKrw: balanceOf(payment) });
            }
            recordWebhook(webhookEventId, orderId, paymentKey, 'external_partial_cancel');
            return { result: { orderId, status: 'paid_confirmed', externalPartialCancel: true, refundAmountKrw: cancelledNow, balanceAmountKrw: balanceOf(payment) } };
          }
          if (payment.status === 'CANCELED') {
            // PG 쪽에서 전액 취소(앞선 부분 취소 포함): 원장을 취소로 옮기고 티켓을 무효화한다(우리 쪽 환불은 걸지 않는다, GA6)
            const n = Number(db.prepare(`UPDATE order_contract_ledger SET status = 'cancelled', cancelled_at_ms = ?, cancel_reason = 'pg_external_cancel', refund_amount_krw = ?
              WHERE order_id = ? AND status = 'paid_confirmed' AND payment_key = ?`).run(t, payment.amountKrw, orderId, paymentKey).changes);
            if (n !== 1) return { error: [409, 'order_state_conflict', '주문 상태가 바뀌어 처리하지 않았습니다.'] };
            vault.applyCancellationRetentionSync(orderId, t);
            db.prepare(UPSERT_VOID_SQL).run(orderId, `pg-order-void:${orderId}`, t, t);
            insertPaymentLedger({ orderId, paymentKey, eventType: 'external_cancel_detected', amountKrw: Math.max(0, payment.amountKrw - priorCancelled), reasonCode: payment.status, currency: payment.currency });
            vault.recordSecurityAlertSync('pg_external_cancel', orderId, { status: payment.status });
            recordWebhook(webhookEventId, orderId, paymentKey, 'external_cancel');
            return { result: { orderId, status: 'cancelled', externalCancelDetected: true, refundAmountKrw: payment.amountKrw }, voidNow: true };
          }
          vault.recordSecurityAlertSync('payment_state_unexpected', orderId, { status: String(payment.status).slice(0, 32) });
          return { error: [409, 'payment_not_done', 'PG 결제 상태가 확정 주문과 맞지 않아 처리하지 않았습니다.'] };
        }
        if (['cancelled', 'compensating_refund', 'failed_compensated'].includes(ledger.status)) {
          // 이미 취소 · 환불로 처리된 같은 거래의 재전송: 초과 결제로 보고 다시 환불하지 않는다
          recordWebhook(webhookEventId, orderId, paymentKey, 'already_handled');
          return { result: { orderId, status: ledger.status, idempotentReplay: true } };
        }
      }
      // 이미 다른 결제 키가 묶인 주문: 바인딩된 결제 키는 절대 덮어쓰지 않는다
      if (ledger.payment_key && ledger.payment_key !== paymentKey && ['paid_confirmed', 'compensating_refund', 'failed_compensated', 'cancelled'].includes(ledger.status)) {
        // 잔액이 남은 부분 취소 결제도 남은 잔액만큼 격리 환불한다(GA7)
        const queued = hasRefundableBalance(payment) ? isolateExcessSync({ orderId, payment, webhookEventId, reason: 'duplicate_payment_excess' }) : false;
        return { result: { orderId, status: ledger.status, duplicateExcessIsolated: true, refundQueued: queued } };
      }
      if (payment.status !== 'DONE') {
        return { error: [409, 'payment_not_done', 'PG 결제가 완료 상태가 아니라 확정하지 않았습니다.'] };
      }
      // 확정 이외 상태(만료 · 금액 · 통화 불일치 · 이메일 미확인)는 보상 취소로 돌려준다
      let compensateReason = null;
      if (payment.currency !== 'KRW') compensateReason = 'currency_mismatch';
      else if (payment.amountKrw !== Number(ledger.amount_krw)) compensateReason = 'amount_mismatch';
      else if (ledger.status === 'expired_unpaid') compensateReason = 'late_approval_after_expiry';
      else if (ledger.status === 'pending_payment' && Number(ledger.expires_at_ms) <= t) compensateReason = 'late_approval_after_expiry';
      else if (ledger.status !== 'pending_payment') {
        // compensating_refund · cancelled 등에 키 미바인딩 결제가 들어오면 초과분으로 격리
        const queued = isolateExcessSync({ orderId, payment, webhookEventId, reason: `payment_on_${ledger.status}` });
        return { result: { orderId, status: ledger.status, duplicateExcessIsolated: true, refundQueued: queued } };
      } else if (ledger.contact_verified_at_ms === null || ledger.contact_verified_at_ms === undefined || !ledger.pending_contact_enc) {
        compensateReason = 'unverified_contact';
      }
      if (compensateReason) {
        const comp = vault.compensateOrderSync({ orderId, paymentKey, amountKrw: balanceOf(payment), reasonCode: compensateReason });
        if (!comp.transitioned) {
          // 원장 전이가 막혔으면(동시 변경 등) 돈은 초과분 환불로 돌려준다
          const queued = isolateExcessSync({ orderId, payment, webhookEventId, reason: `compensation_blocked:${compensateReason}` });
          return { result: { orderId, status: getLedger(orderId)?.status ?? null, duplicateExcessIsolated: true, refundQueued: queued, reason: compensateReason } };
        }
        insertPaymentLedger({ orderId, paymentKey, eventType: 'compensation_queued', amountKrw: payment.amountKrw, reasonCode: compensateReason, currency: payment.currency });
        recordWebhook(webhookEventId, orderId, paymentKey, 'compensation_queued');
        // 실제 PG 취소가 끝나기 전이므로 compensated는 false
        return { result: { orderId, status: 'compensating_refund', compensated: false, compensationQueued: true, reason: compensateReason, ...comp } };
      }

      // 5항목 일치: 단일 트랜잭션 확정
      const expiresAt = addYearsMs(t, CONTRACT_RETENTION_YEARS);
      const changed = Number(db.prepare(`UPDATE order_contract_ledger SET status = 'paid_confirmed', payment_key = ?, confirmed_at_ms = ?, expires_at_ms = ?
        WHERE order_id = ? AND status = 'pending_payment' AND expires_at_ms > ? AND payment_key IS NULL`).run(paymentKey, t, expiresAt, orderId, t).changes);
      if (changed !== 1) return { error: [409, 'order_state_conflict', '주문 상태가 바뀌어 확정하지 않았습니다.'] };

      const ldek = vault.openEnvelope('order_contract_ledger', orderId, ledger);
      let contact;
      try {
        contact = JSON.parse(vault.dec(ldek, 'order_contract_ledger', orderId, 'pending_contact_enc', ledger.pending_contact_enc));
      } finally { ldek.fill(0); }
      const env = vault.newEnvelope('pii_reservations', orderId);
      try {
        const bi = contact.email ? crypto.computeBlindIndex(contact.email) : { hash: null, version: null };
        const e = (col, v) => vault.enc(env.dek, 'pii_reservations', orderId, col, v ?? null);
        db.prepare(`INSERT INTO pii_reservations (order_id, kek_version, wrapped_dek, name_enc, email_enc, phone_enc, email_hmac, hmac_key_version, event_end_at_ms, created_at_ms, expires_at_ms, legal_hold)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`).run(orderId, env.kekVersion, env.wrappedDek, e('name_enc', contact.name), e('email_enc', contact.email), e('phone_enc', contact.phone),
          bi.hash, bi.version, Number(ledger.event_end_at_ms), t, Number(ledger.event_end_at_ms) + RESERVATION_AFTER_EVENT_MS);
      } finally { env.dek.fill(0); }
      db.prepare('UPDATE order_contract_ledger SET pending_contact_enc = NULL WHERE order_id = ?').run(orderId);
      vault.incrementSubjectCountSync(1);

      recordWebhook(webhookEventId ?? `pg:${paymentKey}`, orderId, paymentKey, 'processed');
      insertPaymentLedger({ orderId, paymentKey, eventType: 'payment_confirmed', amountKrw: payment.amountKrw, currency: payment.currency });
      const ticketQueued = TICKETED_PRODUCTS.includes(ledger.product);
      if (ticketQueued) {
        db.prepare(`INSERT INTO ticket_sync_outbox (order_id, op, idempotency_key, payload_json, state, attempts, created_at_ms, updated_at_ms)
          VALUES (?, 'issue_ticket', ?, ?, 'pending', 0, ?, ?)`).run(orderId, `pg-order:${orderId}`,
          JSON.stringify({ eventId: ledger.event_id, teamSize: Number(ledger.team_size), paidAmount: Number(ledger.amount_krw) }), t, t);
      }
      return { result: { orderId, status: 'paid_confirmed', confirmedAtMs: t, expiresAtMs: expiresAt, reservationCreated: true, ticketQueued } };
    });
    if (outcome.error) throw new SecurityLockError(...outcome.error);
    if (outcome.voidNow && ticketStore) {
      // 전액 외부 취소: 같은 주문 잠금 안에서 티켓 무효화를 바로 시도한다(실패해도 outbox가 다음 회차에 마저 처리)
      const ticketResult = newTicketSummary();
      try { await processTicketsForOrderLocked(orderId, ticketResult, 5); } catch { /* outbox에 남는다 */ }
      return { ...outcome.result, ticketResult };
    }
    return outcome.result;
  }

  // ───── 발권 · 무효화 outbox ─────
  function readTicketCode(ledger) {
    if (!ledger?.ticket_code_enc) return null;
    const dek = vault.openEnvelope('order_contract_ledger', ledger.order_id, ledger);
    try {
      return vault.dec(dek, 'order_contract_ledger', ledger.order_id, 'ticket_code_enc', ledger.ticket_code_enc);
    } finally { dek.fill(0); }
  }

  async function markOutbox(seq, state, lastError = null, bumpAttempts = false) {
    await vault.tx(() => db.prepare(`UPDATE ticket_sync_outbox SET state = ?, last_error = ?, attempts = attempts + ?, updated_at_ms = ? WHERE seq = ?`)
      .run(state, lastError, bumpAttempts ? 1 : 0, now(), seq));
  }

  const newTicketSummary = () => ({ processed: 0, issued: 0, voided: 0, skipped: 0, retried: 0, failed: 0 });

  /** 한 주문의 대기 작업을 seq 순서대로 처리한다. 주문 잠금을 쥔 상태에서만 부른다. */
  async function processTicketsForOrderLocked(orderId, summary, maxAttempts) {
    for (let guard = 0; guard < 8; guard += 1) {
      const row = db.prepare("SELECT * FROM ticket_sync_outbox WHERE state = 'pending' AND order_id = ? ORDER BY seq ASC LIMIT 1").get(orderId);
      if (!row) return;
      summary.processed += 1;
      const ledger = getLedger(row.order_id);
      if (row.op === 'issue_ticket') {
        // 실행 직전 원장 재확인: 이미 취소 · 보상이면 발권하지 않고 종결
        if (!ledger || ledger.status !== 'paid_confirmed') {
          await markOutbox(row.seq, 'done', `skipped:${ledger?.status ?? 'missing'}`);
          summary.skipped += 1;
          continue;
        }
        const payload = JSON.parse(row.payload_json);
        let res = null;
        let error = null;
        try {
          res = await ticketStore.issueTicket({ eventId: payload.eventId, teamSize: payload.teamSize, paidAmount: payload.paidAmount, idempotencyKey: row.idempotency_key });
        } catch (e) { error = e; }
        if (!error) {
          const hasCode = typeof res?.code === 'string' && res.code.length > 0;
          const hasId = res?.ticketId !== undefined && res?.ticketId !== null && safeInt(Number(res.ticketId));
          if (!hasCode) {
            // 코드 없이 번호만 온 발권은 입장 · 무효화에 쓸 수 없어 완료로 닫지 않는다. 번호는 남겨 두고 같은 멱등성 키로 다시 받는다(GA11)
            if (hasId) await vault.tx(() => db.prepare('UPDATE order_contract_ledger SET ticket_id = ? WHERE order_id = ?').run(Number(res.ticketId), row.order_id));
            error = hasId
              ? Object.assign(new Error('발권 결과에 티켓 코드가 없습니다.'), { code: 'ticket_code_missing' })
              : Object.assign(new Error('발권 결과에 티켓 코드와 번호가 모두 없습니다.'), { code: 'ticket_result_empty' });
          }
        }
        if (error) {
          const attempts = Number(row.attempts) + 1;
          if (attempts < maxAttempts) {
            await markOutbox(row.seq, 'pending', errLabel(error), true);
            summary.retried += 1;
            return;
          }
          // 재시도 한도 초과: 영구 실패 → 운영자 경보 + 보상 환불 + 무효화
          await vault.tx(() => {
            db.prepare("UPDATE ticket_sync_outbox SET state = 'failed', last_error = ?, attempts = ?, updated_at_ms = ? WHERE seq = ?").run(errLabel(error), attempts, now(), row.seq);
            vault.recordSecurityAlertSync('ticket_issue_failed', row.order_id, { code: error?.code ?? 'error', attempts });
            const cur = getLedger(row.order_id);
            if (cur?.payment_key) vault.compensateOrderSync({ orderId: row.order_id, paymentKey: cur.payment_key, amountKrw: Number(cur.amount_krw), reasonCode: 'ticket_issue_failed' });
          });
          summary.failed += 1;
          return;
        }
        await vault.tx(() => {
          const cur = getLedger(row.order_id);
          const dek = vault.openEnvelope('order_contract_ledger', row.order_id, cur);
          try {
            db.prepare('UPDATE order_contract_ledger SET ticket_code_enc = ? WHERE order_id = ?').run(vault.enc(dek, 'order_contract_ledger', row.order_id, 'ticket_code_enc', res.code), row.order_id);
          } finally { dek.fill(0); }
          if (res.ticketId !== undefined && res.ticketId !== null) db.prepare('UPDATE order_contract_ledger SET ticket_id = ? WHERE order_id = ?').run(Number(res.ticketId), row.order_id);
          db.prepare("UPDATE ticket_sync_outbox SET state = 'done', last_error = NULL, attempts = attempts + 1, updated_at_ms = ? WHERE seq = ?").run(now(), row.seq);
          // 발권하는 사이에 주문이 취소됐으면 무효화를 다시 대기로 올린다(이미 끝난 void_ticket도 되살린다)
          if (cur.status !== 'paid_confirmed') {
            const t = now();
            db.prepare(UPSERT_VOID_SQL).run(row.order_id, `pg-order-void:${row.order_id}`, t, t);
          }
        });
        summary.issued += 1;
        continue;
      }
      // void_ticket: 미사용 티켓 무효화(0원 취소 포함)
      const code = readTicketCode(ledger);
      if (!code) {
        if (ledger?.ticket_id !== null && ledger?.ticket_id !== undefined) {
          // 코드 없이 번호만 받은 티켓은 자동으로 무효화할 수 없어 운영자 경보로 넘긴다
          await vault.tx(() => {
            db.prepare("UPDATE ticket_sync_outbox SET state = 'failed', last_error = 'ticket_code_missing', attempts = attempts + 1, updated_at_ms = ? WHERE seq = ?").run(now(), row.seq);
            vault.recordSecurityAlertSync('void_ticket_failed', row.order_id, { reason: 'ticket_code_missing' });
          });
          summary.failed += 1;
          return;
        }
        // 코드가 없더라도 발권을 한 번이라도 시도했다면(응답 유실 · 장애 뒤 크래시) 티켓이 저장소에 남았을 수 있다.
        // 조용히 「발권 없음」으로 닫지 않고 운영자가 확인하도록 실패로 남긴다(GA12)
        const issueRow = db.prepare("SELECT attempts FROM ticket_sync_outbox WHERE order_id = ? AND op = 'issue_ticket'").get(row.order_id);
        if (issueRow && Number(issueRow.attempts) > 0) {
          await vault.tx(() => {
            db.prepare("UPDATE ticket_sync_outbox SET state = 'failed', last_error = 'ticket_code_missing_after_issue_attempt', attempts = attempts + 1, updated_at_ms = ? WHERE seq = ?").run(now(), row.seq);
            vault.recordSecurityAlertSync('void_ticket_code_missing_after_issue_attempt', row.order_id, { issueAttempts: Number(issueRow.attempts) });
          });
          summary.failed += 1;
          return;
        }
        await markOutbox(row.seq, 'done', 'no_ticket_issued');
        summary.voided += 1;
        continue;
      }
      try {
        const refund = typeof ticketStore.refundTicket === 'function' ? ticketStore.refundTicket.bind(ticketStore) : ticketStore.markRefunded.bind(ticketStore);
        await refund({ code, eventId: ledger.event_id });
        await markOutbox(row.seq, 'done', null, true);
        summary.voided += 1;
      } catch (error) {
        if (error?.code === 'ticket_refunded') {
          await markOutbox(row.seq, 'done', 'already_void', true);
          summary.voided += 1;
          continue;
        }
        const attempts = Number(row.attempts) + 1;
        if (error?.code === 'already_checked_in' || attempts >= maxAttempts) {
          await vault.tx(() => {
            db.prepare("UPDATE ticket_sync_outbox SET state = 'failed', last_error = ?, attempts = ?, updated_at_ms = ? WHERE seq = ?").run(errLabel(error), attempts, now(), row.seq);
            vault.recordSecurityAlertSync('void_ticket_failed', row.order_id, { code: error?.code ?? 'error' });
          });
          summary.failed += 1;
        } else {
          await markOutbox(row.seq, 'pending', errLabel(error), true);
          summary.retried += 1;
        }
        return;
      }
    }
  }

  async function processTicketSyncOutbox({ maxAttempts = 5, orderId = null } = {}) {
    if (!ticketStore) throw new SecurityLockError(500, 'ticket_store_required', '티켓 저장소가 연결되지 않았습니다.');
    const orderIds = orderId
      ? [pickOrderId(orderId)]
      : db.prepare("SELECT DISTINCT order_id FROM ticket_sync_outbox WHERE state = 'pending' ORDER BY order_id ASC").all().map((r) => r.order_id);
    const summary = newTicketSummary();
    for (const oid of orderIds) await withOrderLock(oid, () => processTicketsForOrderLocked(oid, summary, maxAttempts));
    return summary;
  }

  // ───── 취소 요청 ─────
  /** 주문 소유 증명은 주문 세션 토큰(원장의 해시와 상수 시간 비교)뿐이다. 이메일만 아는 사람은 남의 주문을 취소할 수 없다(GA1 · CA6 · GD1). */
  function ownsOrder(ledger, { orderSessionToken }) {
    return typeof orderSessionToken === 'string' && orderSessionToken.length > 0 && typeof ledger.order_session_token_hash === 'string'
      && timingSafeEqualStr(sha256Hex(orderSessionToken), ledger.order_session_token_hash);
  }

  async function requestOrderCancellation({
    orderId, reason = 'customer_cancel', statutoryWithdrawalEligible = false, actorId = null, actorRole = 'subject', clientIp = 'unknown', orderSessionToken, operatorSessionToken,
  } = {}) {
    pickOrderId(orderId);
    // 사유는 코드 목록에서만 받는다(자유 텍스트 금지)
    if (typeof reason !== 'string' || !REFUND_REASONS.includes(reason)) throw new SecurityLockError(400, 'invalid_reason', '취소 사유 값이 올바르지 않습니다.');
    if (typeof statutoryWithdrawalEligible !== 'boolean') throw new SecurityLockError(400, 'invalid_statutoryWithdrawalEligible', 'statutoryWithdrawalEligible는 true 또는 false여야 합니다.');
    if (typeof actorRole !== 'string' || !ALLOWED_ROLES.includes(actorRole) || (actorRole !== 'subject' && actorRole !== 'ops_admin')) {
      throw new SecurityLockError(403, 'forbidden_role', '이 역할로는 주문을 취소할 수 없습니다.');
    }
    // 주최 측 사유와 법정 청약철회 100% 환급은 운영자만 판정한다
    if ((HOST_REASONS.includes(reason) || statutoryWithdrawalEligible === true) && actorRole !== 'ops_admin') {
      throw new SecurityLockError(403, 'operator_role_required', '이 사유의 취소는 운영 관리자만 처리할 수 있습니다.');
    }
    if (actorRole === 'ops_admin') {
      if (typeof actorId !== 'string' || !ACTOR_RE.test(actorId) || actorId === 'unknown') {
        throw new SecurityLockError(400, 'audit_actor_required', '처리한 운영자를 알 수 없어 취소하지 않습니다.');
      }
      if (typeof clientIp !== 'string' || !IP_RE.test(clientIp)) throw new SecurityLockError(400, 'audit_client_ip_required', '접속 위치를 확인할 수 없어 취소하지 않습니다.');
      // 역할 문자열이 아니라 서명된 운영자 세션 증표(30분, ops_admin)로 권한을 확인한다(GA2)
      sessions.verifyOperatorSession(operatorSessionToken, { requiredRole: 'ops_admin', actorId, clientIp });
    }
    return withOrderLock(orderId, () => cancelLocked({ orderId, reason, statutoryWithdrawalEligible, actorId, actorRole, clientIp, orderSessionToken }));
  }

  async function cancelLocked({ orderId, reason, statutoryWithdrawalEligible, actorId, actorRole, clientIp, orderSessionToken }) {
    const ledger = getLedger(orderId);
    if (!ledger) throw new SecurityLockError(404, 'order_not_found', '주문을 찾을 수 없습니다.');
    if (actorRole === 'subject' && !ownsOrder(ledger, { orderSessionToken })) {
      throw new SecurityLockError(403, 'order_ownership_required', '이 주문을 만든 분만 취소할 수 있습니다.');
    }
    // 이미 현장에 입장한 주문은 고객이 스스로 취소 · 환불받을 수 없다(입장 후 환불은 운영자의 주최 측 사유만, A4)
    if (actorRole === 'subject' && ledger.checked_in_at_ms !== null && ledger.checked_in_at_ms !== undefined) {
      throw new SecurityLockError(409, 'already_checked_in', '이미 입장한 주문이라 직접 취소할 수 없습니다.');
    }
    const auditActor = actorRole === 'subject' ? 'subject' : actorId;
    if (ledger.status === 'pending_payment') {
      const t = now();
      await vault.tx(() => {
        // 결제 전 취소는 계약이 없으므로 연락처 · 식별 색인 · 구매 요약을 바로 비우고, 다음 일일 배치에서 기록도 지운다(A5)
        const n = Number(db.prepare(`UPDATE order_contract_ledger SET status = 'cancelled', cancelled_at_ms = ?, cancel_reason = ?, refund_amount_krw = 0,
          pending_contact_enc = NULL, subject_email_enc = NULL, contact_verified_at_ms = NULL, email_hmac = NULL, hmac_key_version = NULL, buyer_summary_enc = NULL, expires_at_ms = ?
          WHERE order_id = ? AND status = 'pending_payment'`).run(t, `unpaid:${reason}`, t, orderId).changes);
        if (n !== 1) throw new SecurityLockError(409, 'order_state_changed', '주문 상태가 바뀌어 취소하지 않았습니다.');
        db.prepare("DELETE FROM email_verification_pending WHERE order_id = ?").run(orderId);
        vault.recordAuditSync({ actorId: auditActor, clientIp, action: 'update', tableName: 'order_contract_ledger', recordId: orderId, purpose: 'order_cancel' });
      });
      return { orderId, status: 'cancelled', refundAmountKrw: 0, paid: false };
    }
    if (ledger.status !== 'paid_confirmed') throw new SecurityLockError(409, 'order_not_cancellable', '이미 취소 · 환불 중이거나 확정되지 않은 주문입니다.');

    // 남은 시간은 호출자 입력이 아니라 원장의 행사 시작 시각과 서버 시계로 계산한다
    const startMs = Number(ledger.event_start_at_ms);
    if (!safeInt(startMs) || startMs <= 0) throw new SecurityLockError(409, 'event_start_unknown', '행사 시작 시각이 원장에 없어 환불액을 계산할 수 없습니다.');
    const hoursBeforeStart = Math.max(0, (startMs - now()) / HOUR_MS);
    const calc = calculateRefundWithStatutoryBoundary({
      product: ledger.product, paidAmount: Number(ledger.amount_krw), reason, statutoryWithdrawalEligible, hoursBeforeStart,
    });
    const priorExternal = Number(ledger.refund_amount_krw ?? 0);
    let refundAmount = calc.refundAmount;
    if (refundAmount > 0) {
      // 잠금 스텁으로는 돈을 돌려줄 수 없다: 원장 · 티켓을 건드리기 전에 막는다(GA4)
      if (pgAdapter.isPrelaunchStub === true) throw locked();
      // 이미 PG에서 일부 취소된 금액을 빼고 남은 잔액까지만 환불한다. 조회가 안 되면 원래 금액(앞서 기록한 외부 취소분 제외)을 상한으로 둔다(GA6)
      let balance = Number(ledger.amount_krw) - priorExternal;
      try {
        const p = await pgAdapter.getPayment(ledger.payment_key);
        if (p && p.paymentKey === ledger.payment_key && paymentPayloadOk(p)) balance = Math.min(balance, balanceOf(p));
      } catch { /* 상한 유지 */ }
      refundAmount = Math.max(0, Math.min(refundAmount, balance));
    }
    const t = now();
    await vault.tx(() => {
      const nextStatus = refundAmount > 0 ? 'compensating_refund' : 'cancelled';
      const changed = Number(db.prepare(`UPDATE order_contract_ledger SET status = ?, cancelled_at_ms = ?, cancel_reason = ?, refund_amount_krw = ?
        WHERE order_id = ? AND status = 'paid_confirmed'`).run(nextStatus, t, reason, priorExternal + refundAmount, orderId).changes);
      if (changed !== 1) throw new SecurityLockError(409, 'order_state_conflict', '주문 상태가 바뀌어 취소하지 않았습니다.');
      // 0원 취소는 지금 확정: 계약 기록 5년, 연락처는 30일 안으로 줄인다(환불 있는 취소는 환불 완료 때 같은 처리)
      if (refundAmount === 0) vault.applyCancellationRetentionSync(orderId, t);
      // UNIQUE(order_id, op): issue_ticket과 다른 op라 충돌하지 않고, 예전 void_ticket이 있으면 다시 대기로 올린다
      db.prepare(UPSERT_VOID_SQL).run(orderId, `pg-order-void:${orderId}`, t, t);
      if (refundAmount > 0) {
        db.prepare(`INSERT INTO refund_outbox (refund_idempotency_key, order_id, payment_key, amount_krw, reason_code, is_duplicate_excess, state, attempts, created_at_ms, updated_at_ms)
          VALUES (?, ?, ?, ?, ?, 0, 'pending', 0, ?, ?) ON CONFLICT(refund_idempotency_key) DO NOTHING`).run(`refund:cancel:${orderId}`, orderId, ledger.payment_key, refundAmount, `cancel:${reason}`, t, t);
      }
      insertPaymentLedger({ orderId, paymentKey: ledger.payment_key, eventType: 'cancellation_requested', amountKrw: refundAmount, reasonCode: calc.band });
      vault.recordAuditSync({ actorId: auditActor, clientIp, action: 'update', tableName: 'order_contract_ledger', recordId: orderId, purpose: 'order_cancel' });
    });
    // 같은 주문 잠금 안에서 티켓 무효화를 PG 환불보다 먼저 시도한다: 환불받고 입장하는 이중 악용을 막는다(A4).
    // 동기 시도가 실패해도 void_ticket · 환불 outbox에 남아 다음 회차가 마저 처리한다
    let ticketResult = null;
    if (ticketStore) {
      ticketResult = newTicketSummary();
      await processTicketsForOrderLocked(orderId, ticketResult, 5);
    }
    let refundResult = null;
    if (refundAmount > 0) refundResult = await processRefundOutbox({ orderId });
    return {
      orderId, status: getLedger(orderId).status, refund: calc, refundAmountKrw: refundAmount, pgBalanceCapped: refundAmount < calc.refundAmount,
      hoursBeforeStart, refundResult, ticketResult,
    };
  }

  // ───── 환불 outbox ─────
  // 점유 증표(claim_token)가 내 것일 때만 줄을 바꾼다: 멈췄다 깨어난 옛 워커가 새 워커의 결과를 덮어쓰지 못한다(GA10)
  const OWN_CLAIM = "seq = ? AND state = 'processing' AND claim_token = ?";

  /** 내가 점유한 줄만 succeeded로 닫는다(changes === 1일 때만 원장 종결 · 기록). */
  async function finalizeRefund(row, attempts, claimToken) {
    return vault.tx(() => {
      const t = now();
      const n = Number(db.prepare(`UPDATE refund_outbox SET state = 'succeeded', attempts = ?, last_error = NULL, updated_at_ms = ? WHERE ${OWN_CLAIM}`).run(attempts, t, row.seq, claimToken).changes);
      if (n !== 1) return false;
      if (Number(row.is_duplicate_excess) === 0) {
        const final = String(row.reason_code).startsWith('cancel:') ? 'cancelled' : 'failed_compensated';
        const m = Number(db.prepare(`UPDATE order_contract_ledger SET status = ?, cancelled_at_ms = COALESCE(cancelled_at_ms, ?) WHERE order_id = ? AND status = 'compensating_refund'`).run(final, t, row.order_id).changes);
        if (m === 1) vault.applyCancellationRetentionSync(row.order_id, t);
      }
      insertPaymentLedger({ orderId: row.order_id, paymentKey: row.payment_key, eventType: 'refund_succeeded', amountKrw: Number(row.amount_krw), reasonCode: row.reason_code, currency: currencyOfPayment(row.payment_key) });
      return true;
    });
  }

  async function processRefundOutbox({ maxAttempts = 5, orderId = null } = {}) {
    const stale = now() - PROCESSING_STALE_MS;
    const rows = orderId
      ? db.prepare("SELECT * FROM refund_outbox WHERE (state = 'pending' OR (state = 'processing' AND updated_at_ms <= ?)) AND order_id = ? ORDER BY seq ASC").all(stale, orderId)
      : db.prepare("SELECT * FROM refund_outbox WHERE state = 'pending' OR (state = 'processing' AND updated_at_ms <= ?) ORDER BY seq ASC").all(stale);
    const summary = { processed: 0, succeeded: 0, pending: 0, failedAlert: 0, skippedClaimed: 0, staleClaim: 0 };
    for (const row of rows) {
      // 원자적 점유: 다른 워커가 먼저 잡은 줄은 건너뛴다(같은 환불을 두 번 부르지 않는다)
      const claimToken = randomUUID();
      const claimed = await vault.tx(() => Number(db.prepare(`UPDATE refund_outbox SET state = 'processing', claim_token = ?, updated_at_ms = ?
        WHERE seq = ? AND (state = 'pending' OR (state = 'processing' AND updated_at_ms <= ?))`).run(claimToken, now(), row.seq, stale).changes) === 1);
      if (!claimed) { summary.skippedClaimed += 1; continue; }
      summary.processed += 1;
      const attempts = Number(row.attempts) + 1;
      let res;
      let error = null;
      try {
        res = await pgAdapter.cancelPayment({ paymentKey: row.payment_key, cancelAmountKrw: Number(row.amount_krw), idempotencyKey: row.refund_idempotency_key, reason: row.reason_code });
      } catch (e) { error = e; }
      if (!error) {
        if (cancelResponseVerified(res, row)) {
          if (await finalizeRefund(row, attempts, claimToken)) summary.succeeded += 1; else summary.staleClaim += 1;
          continue;
        }
        // 응답이 이 환불을 증명하지 못한다(다른 결제 키 · 모자란 취소액 · 다른 취소 내역): 성공으로 닫지 않고 운영자 경보
        const marked = await vault.tx(() => {
          const n = Number(db.prepare(`UPDATE refund_outbox SET state = 'failed_alert', attempts = ?, last_error = 'cancel_response_mismatch', updated_at_ms = ? WHERE ${OWN_CLAIM}`)
            .run(attempts, now(), row.seq, claimToken).changes);
          if (n === 1) vault.recordSecurityAlertSync('refund_verification_failed', row.order_id, { amountKrw: Number(row.amount_krw) });
          return n === 1;
        });
        if (marked) summary.failedAlert += 1; else summary.staleClaim += 1;
        continue;
      }
      let confirmed = false;
      if (isAmbiguous(error)) {
        // 응답을 잃은 취소: 바로 다시 취소하지 않고 PG의 실제 취소 내역을 먼저 대조한다(이중 환불 방지)
        try {
          confirmed = cancelConfirmedByPg(await pgAdapter.getPayment(row.payment_key), row);
        } catch { confirmed = false; }
      }
      if (confirmed) {
        if (await finalizeRefund(row, attempts, claimToken)) summary.succeeded += 1; else summary.staleClaim += 1;
        continue;
      }
      if (attempts >= maxAttempts) {
        const marked = await vault.tx(() => {
          const n = Number(db.prepare(`UPDATE refund_outbox SET state = 'failed_alert', attempts = ?, last_error = ?, updated_at_ms = ? WHERE ${OWN_CLAIM}`)
            .run(attempts, errLabel(error), now(), row.seq, claimToken).changes);
          if (n === 1) vault.recordSecurityAlertSync('refund_failed', row.order_id, { code: error?.code ?? 'error', amountKrw: Number(row.amount_krw) });
          return n === 1;
        });
        if (marked) summary.failedAlert += 1; else summary.staleClaim += 1;
      } else {
        const marked = await vault.tx(() => Number(db.prepare(`UPDATE refund_outbox SET state = 'pending', attempts = ?, last_error = ?, updated_at_ms = ? WHERE ${OWN_CLAIM}`)
          .run(attempts, errLabel(error), now(), row.seq, claimToken).changes) === 1);
        if (marked) summary.pending += 1; else summary.staleClaim += 1;
      }
    }
    return summary;
  }

  // ───── 현장 체크인 이중 확인 ─────
  // 입장 확인은 취소 · 환불과 같은 주문 잠금 안에서 돌고, 성공하면 원장에 입장 시각을 남긴다(A4)
  async function verifyTicketCheckinWithOrderGuard({ orderId, code, eventId } = {}) {
    pickOrderId(orderId);
    return withOrderLock(orderId, () => checkinLocked({ orderId, code, eventId }));
  }

  async function checkinLocked({ orderId, code, eventId }) {
    const ledger = getLedger(orderId);
    if (!ledger) throw new SecurityLockError(404, 'order_not_found', '주문을 찾을 수 없습니다.');
    const voidRow = db.prepare("SELECT state FROM ticket_sync_outbox WHERE order_id = ? AND op = 'void_ticket'").get(orderId);
    if (ledger.status !== 'paid_confirmed' || voidRow) {
      throw new SecurityLockError(409, 'order_voided', '취소 · 환불된 주문의 티켓이라 입장할 수 없습니다.');
    }
    if (ledger.event_id !== eventId) throw new SecurityLockError(409, 'event_mismatch', '다른 행사의 주문입니다.');
    const bound = readTicketCode(ledger);
    if (!bound) throw new SecurityLockError(409, 'ticket_not_issued', '아직 발권되지 않은 주문입니다.');
    if (typeof code !== 'string' || !timingSafeEqualStr(code.trim().toUpperCase(), bound)) {
      throw new SecurityLockError(409, 'ticket_order_mismatch', '이 주문의 티켓 코드가 아닙니다.');
    }
    if (!ticketStore) throw new SecurityLockError(500, 'ticket_store_required', '티켓 저장소가 연결되지 않았습니다.');
    // 저장소가 checkInTicket 또는 checkIn 중 실제로 가진 함수를 부른다(GA13)
    const checkIn = typeof ticketStore.checkInTicket === 'function' ? ticketStore.checkInTicket : ticketStore.checkIn;
    if (typeof checkIn !== 'function') throw new SecurityLockError(500, 'ticket_store_incomplete', '티켓 저장소에 입장 처리 기능이 없습니다.');
    const result = await checkIn.call(ticketStore, { code: bound, eventId });
    const t = now();
    await vault.tx(() => db.prepare('UPDATE order_contract_ledger SET checked_in_at_ms = COALESCE(checked_in_at_ms, ?) WHERE order_id = ?').run(t, orderId));
    return result;
  }

  return {
    createPendingOrder,
    verifyWebhookSignature: (args) => verifyWebhookSignature({ nowMs: now(), ...args }),
    processPaymentConfirmation,
    processTicketSyncOutbox,
    requestOrderCancellation,
    processRefundOutbox,
    verifyTicketCheckinWithOrderGuard,
    withOrderLock,
    pgAdapter,
  };
}
