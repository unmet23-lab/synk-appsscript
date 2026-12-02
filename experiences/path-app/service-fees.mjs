import { isDay } from './study-shape.mjs';

// PATH 시안의 계약 → 합격 → 비자 뒤 입학 준비 순서. 실계약 요율은 3단계 설계에서 미확정이다.
export const FEE_STAGES = Object.freeze(['contract', 'admission', 'enrollment']);
export const FEE_POLICY_BASIS = 'docs/디자인/PATH_유학앱_20261120/3단계_설계.md#유호님이-정하실-것';

const won = value => Number.isSafeInteger(value) && value >= 0;
const exactStages = stages => stages && FEE_STAGES.every(id => Object.hasOwn(stages, id))
  && Object.keys(stages).length === FEE_STAGES.length;

function totalWon(rows, key) {
  const sum = rows.reduce((total, row) => total + row[key], 0);
  if (!won(sum)) throw new RangeError('Total exceeds safe KRW range');
  return sum;
}

// 실제 납부액에 계약서의 비자 거절 환불률(bps, 10000 = 100%)을 단계별로 적용한다.
function outstandingRefund(paidWon, refundedWon, bps, rounding) {
  const numerator = BigInt(paidWon) * BigInt(bps);
  // 올림해도 이미 지급한 환불보다 클 수 없다.
  if (numerator <= BigInt(refundedWon) * 10000n) return 0;
  const remainder = numerator % 10000n;
  const roundUp = remainder !== 0n && (rounding === 'ceil' || (rounding === 'nearest' && remainder >= 5000n));
  return Number(numerator / 10000n) + Number(roundUp) - refundedWon;
}

function paymentRefund(payment, terms, rounding) {
  const { paidWon, refundedWon, reversedWon } = payment;
  // 누적 수납액이 약정액을 넘으면 최소한 그 차이만큼은 결제 취소 후 재납부한 돈이다.
  const minimum = Math.max(0, paidWon - terms.feeWon);
  if (minimum > refundedWon || (reversedWon !== undefined &&
      (!won(reversedWon) || reversedWon < minimum || reversedWon > refundedWon))) {
    throw new RangeError('Invalid payment reversal');
  }
  const lower = reversedWon ?? minimum;
  const upper = reversedWon ?? (minimum > 0 ? refundedWon : 0);
  const due = (reversed, roundingRule) => outstandingRefund(
    paidWon - reversed, refundedWon - reversed, terms.visaRefusalBps, roundingRule);
  // 취소액이 커질수록 추가 환불액은 같거나 커진다. 양 끝의 원화가 같으면 옛 원장만으로 확정한다.
  const least = due(lower, rounding ?? 'floor');
  if (least === due(upper, rounding ?? 'ceil')) return { amount: least, reason: null };
  const roundingRules = rounding == null ? ['floor', 'nearest', 'ceil'] : [rounding];
  const needsBreakdown = lower !== upper && roundingRules.some(rule => due(lower, rule) !== due(upper, rule));
  return { amount: null, reason: needsBreakdown ? 'payment-breakdown-unknown' : 'rounding-unconfirmed' };
}

/**
 * policy = {status:'confirmed', reference, checkedAt, stages, rounding?}.
 * stages의 세 키(contract, admission, enrollment)마다 {feeWon, visaRefusalBps}를 둔다.
 * reference는 해당 계약 판본을 식별한다. rounding은 계약상 원 미만 처리(floor/ceil/nearest, 반올림은 사사오입).
 * payments = {policyRef, stages}, 각 단계에 누적 {paidWon, refundedWon}(미납은 0).
 * 결제 취소 후 다시 냈다면 refundedWon에 포함된 결제 취소액을 reversedWon에 명시한다.
 * 종전 두 칸만 있으면 refundedWon은 기지급 환불이다. 누적 납부가 약정액을 넘는 옛 원장은
 * 가능한 취소액 모두에서 결과가 같을 때만 확정하고, 다르면 결제 내역을 더 요청한다.
 * visaDecision은 pending / issued / refused. 반환 refundDueWon은 거절 후 추가로 돌려줄 원화다.
 * 자료가 없으면 status와 null을 반환하고, 확정 입력끼리 모순되면 예외를 낸다. 결제나 정산을 실행하지 않는다.
 */
export function calculateServiceFees({ policy = null, payments = null, visaDecision = 'pending' } = {}) {
  if (!['pending', 'issued', 'refused'].includes(visaDecision)) throw new RangeError('Invalid visaDecision');
  const rows = FEE_STAGES.map(id => ({ id, feeWon: null, paidWon: null, refundedWon: null, refundDueWon: null, refundReason: null }));
  const quote = { status: 'policy-unconfirmed', source: FEE_POLICY_BASIS, checkedAt: null,
    stages: rows, totalFeeWon: null, totalPaidWon: null, totalRefundedWon: null, refundDueWon: null };
  if (policy?.status !== 'confirmed') return quote;
  if (typeof policy.reference !== 'string' || !policy.reference.trim() || !isDay(policy.checkedAt)
    || !exactStages(policy.stages)) throw new TypeError('Invalid confirmed fee policy or source');
  if (policy.rounding != null && !['floor', 'ceil', 'nearest'].includes(policy.rounding)) throw new RangeError('Invalid KRW rounding');
  for (const row of rows) {
    const stage = policy.stages[row.id];
    if (!won(stage?.feeWon) || !Number.isInteger(stage.visaRefusalBps)
      || stage.visaRefusalBps < 0 || stage.visaRefusalBps > 10000) throw new RangeError('Invalid fee terms: ' + row.id);
    row.feeWon = stage.feeWon;
  }
  quote.source = policy.reference;
  quote.checkedAt = policy.checkedAt;
  quote.totalFeeWon = totalWon(rows, 'feeWon');
  quote.status = 'payments-unknown';
  if (payments == null) return quote;
  if (payments.policyRef !== policy.reference || !exactStages(payments.stages)) throw new TypeError('Payments must match the fee policy and its three stages');
  for (const row of rows) {
    const payment = payments.stages[row.id];
    if (!won(payment?.paidWon) || !won(payment.refundedWon)
      || payment.refundedWon > payment.paidWon) throw new RangeError('Invalid payment record: ' + row.id);
    row.paidWon = payment.paidWon;
    row.refundedWon = payment.refundedWon;
    const refund = paymentRefund(payment, policy.stages[row.id], policy.rounding);
    if (visaDecision === 'refused') {
      row.refundDueWon = refund.amount;
      row.refundReason = refund.reason;
    }
  }
  quote.totalPaidWon = totalWon(rows, 'paidWon');
  quote.totalRefundedWon = totalWon(rows, 'refundedWon');
  quote.status = 'calculated';
  if (visaDecision === 'refused') {
    const unresolved = rows.find(row => row.refundReason);
    if (unresolved) quote.status = unresolved.refundReason;
    else quote.refundDueWon = totalWon(rows, 'refundDueWon');
  }
  return quote;
}
