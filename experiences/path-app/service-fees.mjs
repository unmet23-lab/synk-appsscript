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
// 원 미만의 끝수가 생기면 계약에 명시된 반올림 방식이 필요하다.
function refusalEntitlement(paidWon, bps, rounding) {
  const numerator = BigInt(paidWon) * BigInt(bps);
  const remainder = numerator % 10000n;
  if (remainder !== 0n && rounding == null) return null;
  const roundUp = remainder !== 0n && (rounding === 'ceil' || (rounding === 'nearest' && remainder >= 5000n));
  return Number(numerator / 10000n) + Number(roundUp);
}

/**
 * policy = {status:'confirmed', reference, checkedAt, stages, rounding?}.
 * stages의 세 키(contract, admission, enrollment)마다 {feeWon, visaRefusalBps}를 둔다.
 * reference는 해당 계약 판본을 식별한다. rounding은 계약상 원 미만 처리(floor/ceil/nearest, 반올림은 사사오입).
 * payments = {policyRef, stages}, 같은 세 키마다 누적 {paidWon, refundedWon}(미납은 명시적으로 0).
 * visaDecision은 pending / issued / refused. 반환 refundDueWon은 거절 후 추가로 돌려줄 원화다.
 * 자료가 없으면 status와 null을 반환하고, 확정 입력끼리 모순되면 예외를 낸다. 결제나 정산을 실행하지 않는다.
 */
export function calculateServiceFees({ policy = null, payments = null, visaDecision = 'pending' } = {}) {
  if (!['pending', 'issued', 'refused'].includes(visaDecision)) throw new RangeError('Invalid visaDecision');
  const rows = FEE_STAGES.map(id => ({ id, feeWon: null, paidWon: null, refundedWon: null, refundDueWon: null }));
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
    if (!won(payment?.paidWon) || !won(payment.refundedWon) || payment.paidWon > row.feeWon
      || payment.refundedWon > payment.paidWon) throw new RangeError('Invalid payment record: ' + row.id);
    row.paidWon = payment.paidWon;
    row.refundedWon = payment.refundedWon;
    if (visaDecision === 'refused') {
      const entitlement = refusalEntitlement(row.paidWon, policy.stages[row.id].visaRefusalBps, policy.rounding);
      row.refundDueWon = entitlement === null ? null : Math.max(0, entitlement - row.refundedWon);
    }
  }
  quote.totalPaidWon = totalWon(rows, 'paidWon');
  quote.totalRefundedWon = totalWon(rows, 'refundedWon');
  quote.status = 'calculated';
  if (visaDecision === 'refused') {
    if (rows.some(row => row.refundDueWon === null)) quote.status = 'rounding-unconfirmed';
    else quote.refundDueWon = totalWon(rows, 'refundDueWon');
  }
  return quote;
}
