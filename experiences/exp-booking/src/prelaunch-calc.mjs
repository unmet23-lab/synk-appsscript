// EXPERIENCE 선행 관문 순수 계산부 — 환불·취소 계산, 40% 인건비 중단 상한 판정, 출시 전 보안 잠금 상태표.
// 입출력·Node 전용 모듈이 없어 브라우저에서도 /src/prelaunch-calc.mjs로 그대로 import한다.
// 정본: docs/오리진/EXPERIENCE_첫상품_20261215.md 「2. 판매 개시 조건, 환불, 40% 중단 상한, 응답 최소치」,
//       docs/오리진/판/ 의 261215 EXPERIENCE 선행 관문(출시 전 보안 잠금, 결제, 서식) 장.

import { QuoteError, safeValueLabel } from './quote-engine.mjs';

// ───────────── 공통 검증 ─────────────

function rejectUnknownKeys(input, allowed) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new QuoteError(400, 'invalid_body', '요청 본문은 JSON 객체여야 합니다.');
  }
  for (const key of Object.keys(input)) {
    if (!allowed.includes(key)) throw new QuoteError(400, 'unknown_field', '받지 않는 항목이 포함되어 있습니다.');
  }
}

function pickEnum(value, list, field, fallback) {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'string' || !list.includes(value)) {
    throw new QuoteError(400, `invalid_${field}`, `${field} 값이 올바르지 않습니다: ${safeValueLabel(value)}`);
  }
  return value;
}

function pickInt(value, field, { min, max }) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new QuoteError(400, `invalid_${field}`, `${field}는 ${min} 이상 ${max} 이하의 정수여야 합니다: ${safeValueLabel(value)}`);
  }
  return value;
}

// ───────────── A. 환불·취소 계산기 ─────────────

export const REFUND_PRODUCTS = Object.freeze(['team_talk', 'orbit04', 'rest_trip']);
export const REFUND_REASONS = Object.freeze([
  'customer_cancel', 'host_safety_stop', 'host_labor_cap_stop', 'host_equipment_fault', 'host_min_unmet', 'host_venue_cancel',
]);
export const REFUND_KEYS = Object.freeze(['product', 'paidAmount', 'hoursBeforeStart', 'reason']);
export const REFUND_PAID_MAX = 100_000_000;
export const REFUND_RULE_SUMMARY = '시작 48시간 전까지 100%, 24시간 이상 48시간 미만 50%, 24시간 미만 환불 불가. 주최 측 사유(안전·불편 중단, 인건비 40% 초과 중단, 장비·서버 장애, 최소 인원 미달, 대관 취소)는 100% 환불.';

const BAND_NOTE = Object.freeze({
  host_fault_100: '주최 측 사유라 시각과 상관없이 100% 환불합니다.',
  before_48h_100: '시작 48시간 전 이상이라 100% 환불합니다.',
  between_24h_48h_50: '시작 24시간 이상 48시간 미만이라 50% 환불합니다.',
  under_24h_0: '시작 24시간 미만이라 환불되지 않습니다.',
});

export function calculateRefund(input = {}) {
  rejectUnknownKeys(input, REFUND_KEYS);
  const product = pickEnum(input.product, REFUND_PRODUCTS, 'product');
  const paidAmount = pickInt(input.paidAmount, 'paidAmount', { min: 1, max: REFUND_PAID_MAX });
  const reason = pickEnum(input.reason, REFUND_REASONS, 'reason', 'customer_cancel');
  const hostFault = reason !== 'customer_cancel';

  let hoursBeforeStart = null;
  if (input.hoursBeforeStart !== undefined || !hostFault) {
    const h = input.hoursBeforeStart;
    if (typeof h !== 'number' || !Number.isFinite(h) || h < 0) {
      throw new QuoteError(400, 'invalid_hoursBeforeStart', `hoursBeforeStart는 0 이상의 유한한 숫자여야 합니다: ${safeValueLabel(h)}`);
    }
    hoursBeforeStart = h;
  }

  let refundRate;
  let band;
  if (hostFault) { refundRate = 100; band = 'host_fault_100'; }
  else if (hoursBeforeStart >= 48) { refundRate = 100; band = 'before_48h_100'; }
  else if (hoursBeforeStart >= 24) { refundRate = 50; band = 'between_24h_48h_50'; }
  else { refundRate = 0; band = 'under_24h_0'; }

  const refundAmount = refundRate === 100 ? paidAmount : refundRate === 50 ? Math.round(paidAmount * 0.5) : 0;
  return {
    product,
    paidAmount,
    reason,
    hoursBeforeStart,
    refundRate,
    refundAmount,
    retainedAmount: paidAmount - refundAmount,
    band,
    // 안전 중단과 인건비 40% 초과 중단 환불은 순매출 분모에서 빼지 않고 사고·운영 중단 손실로 따로 적는다.
    isIncidentRefund: reason === 'host_safety_stop' || reason === 'host_labor_cap_stop',
    ruleSummary: `${BAND_NOTE[band]} (${REFUND_RULE_SUMMARY})`,
  };
}

// ───────────── B. 40% 인건비 중단 상한 ─────────────

export const LABOR_CAP_PCT = 40;
export const LABOR_STAGES = Object.freeze(['pre_event', 'in_progress', 'post_event']);
export const LABOR_KEYS = Object.freeze(['confirmedNetRevenue', 'laborCost', 'incidentRefundAmount', 'stage']);
const MONEY_MAX = Number.MAX_SAFE_INTEGER;

/**
 * 분모는 부가세 제외 확정 순매출 그대로다. 주최 측 중단 환불액(안전·인건비 초과)은 분모에서 빼지 않고 incidentLoss로 따로 적는다.
 * 40.0%는 통과, 0.001%p라도 넘으면 중단. 판정은 부동소수 없이 정수(BigInt) 비교 laborCost × 10 > 순매출 × 4로 한다.
 */
export function evaluateLaborCap(input = {}) {
  rejectUnknownKeys(input, LABOR_KEYS);
  const confirmedNetRevenue = pickInt(input.confirmedNetRevenue, 'confirmedNetRevenue', { min: 1, max: MONEY_MAX });
  const laborCost = pickInt(input.laborCost, 'laborCost', { min: 0, max: MONEY_MAX });
  const incidentLoss = input.incidentRefundAmount === undefined
    ? 0
    : pickInt(input.incidentRefundAmount, 'incidentRefundAmount', { min: 0, max: MONEY_MAX });
  const stage = pickEnum(input.stage, LABOR_STAGES, 'stage', 'pre_event');

  const exceeded = BigInt(laborCost) * 10n > BigInt(confirmedNetRevenue) * 4n;
  const laborRatioPct = Math.round((laborCost / confirmedNetRevenue) * 1000) / 10;
  const action = exceeded ? (stage === 'post_event' ? 'block_next_run' : 'stop_immediately') : 'proceed';
  const head = exceeded
    ? (stage === 'post_event'
      ? '종료 뒤 인건비가 순매출의 40%를 넘은 것으로 확인되어 다음 진행을 막습니다.'
      : '인건비가 순매출의 40%를 넘은 것이 확정되어 지금부터 멈춥니다.')
    : '인건비가 순매출의 40% 이하라 진행합니다.';
  const tail = incidentLoss > 0
    ? ` 주최 측 중단 환불(안전·인건비 초과) ${incidentLoss.toLocaleString('ko-KR')}원은 분모(순매출)에서 빼지 않고 별도 사고·운영 중단 손실로 적습니다.`
    : '';
  return {
    confirmedNetRevenue,
    laborCost,
    incidentLoss,
    laborRatioPct,
    capPct: LABOR_CAP_PCT,
    exceeded,
    stopRequired: exceeded,
    action,
    stage,
    note: head + tail,
  };
}

// ───────────── C. 출시 전 보안 잠금(화면 · 응답 문구에는 내부 조어 대신 「출시 전 보안 잠금」이라 적는다) ─────────────

export const PAYMENT_MODE = 'prelaunch_stub';

export const PRELAUNCH_GATES = Object.freeze([
  Object.freeze({ id: 't2_security_lock', label: '출시 전 보안 잠금', status: 'pending', detail: '미완료 · 보안 잠금 시점' }),
  Object.freeze({ id: 'live_pg_payment', label: '실결제(PG) 연동', status: 'locked', detail: `잠금 · ${PAYMENT_MODE}` }),
  Object.freeze({ id: 'revisit_ticket_engine', label: '1회용 유료 티켓 · 재방문 대조', status: 'verified', detail: '구현·검증 완료 · 개인정보 0건 1회용 코드' }),
  Object.freeze({ id: 'refund_and_40pct_cap', label: '환불 규칙 · 40% 인건비 상한', status: 'verified', detail: '구현·검증 완료 · 정본 규칙 일치' }),
  Object.freeze({ id: 'lan_8player_rehearsal', label: '전 상품 LAN HTTPS/WSS 리허설', status: 'tool_ready', detail: '자동화 도구 3종 완료(12대·8대·5대) · Quest 3 실기 리허설 대기' }),
]);

export function getPrelaunchGateStatus() {
  return {
    paymentMode: PAYMENT_MODE,
    salesOpen: false,
    gates: PRELAUNCH_GATES.map((gate) => ({ ...gate })),
    note: '출시 전 보안 잠금과 실결제 연동이 닫히기 전에는 예매·티켓 판매·선금 수령을 열지 않습니다.',
  };
}

/**
 * 결제 어댑터 사용 가드. 사전 검증판 스텁(prelaunch_stub)만 통과하고, 그 밖의 모든 어댑터·실결제 전환은 403 t2_locked.
 * 실결제 경로를 여는 코드 경로 자체가 없다(출시 전 보안 잠금 해제는 이 파일을 고치는 별도 판에서만).
 */
export function assertPaymentAdapterAllowed(input = {}) {
  const adapter = input && typeof input === 'object' && !Array.isArray(input) ? (input.adapter === undefined ? PAYMENT_MODE : input.adapter) : null;
  if (adapter !== PAYMENT_MODE) {
    throw new QuoteError(403, 't2_locked', '출시 전 보안 잠금이 닫히기 전이라 실결제(PG)·외부 발송으로 바꿀 수 없습니다.');
  }
  return { allowed: true, adapter: PAYMENT_MODE, charged: false };
}
