import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateServiceFees, FEE_POLICY_BASIS, FEE_STAGES } from './service-fees.mjs';

// 시험 전용 가상 계약. 각 단계의 요율과 금액을 다르게 둬 순서를 잘못 연결하는 오류도 잡는다.
const byStage = values => Object.fromEntries(FEE_STAGES.map((id, i) => [id, values[i]]));
function fixture() {
  const policy = { status: 'confirmed', reference: 'test-contract/v1', checkedAt: '2026-12-02',
    stages: byStage([{ feeWon: 100, visaRefusalBps: 0 }, { feeWon: 200, visaRefusalBps: 7500 },
      { feeWon: 300, visaRefusalBps: 10000 }]) };
  const payments = { policyRef: policy.reference, stages: byStage(FEE_STAGES.map(() => ({ paidWon: 0, refundedWon: 0 }))) };
  return { policy, payments, visaDecision: 'refused' };
}

test('확정 전 수수료와 환불액은 알 수 없고, 계약은 있으나 납부 기록이 없으면 약정 금액만 보인다', () => {
  const pending = calculateServiceFees();
  assert.equal(pending.status, 'policy-unconfirmed');
  assert.equal(pending.source, FEE_POLICY_BASIS);
  assert.equal(pending.totalFeeWon, null);
  assert.equal(pending.refundDueWon, null);
  const { policy } = fixture();
  assert.deepEqual(calculateServiceFees({ policy: { ...policy, status: 'draft' } }), pending);
  const quote = calculateServiceFees({ policy, visaDecision: 'refused' });
  assert.equal(quote.status, 'payments-unknown');
  assert.equal(quote.totalFeeWon, 600);
  assert.equal(quote.totalPaidWon, null);
  assert.equal(quote.refundDueWon, null);
  assert.deepEqual(quote.stages.map(s => s.feeWon), [100, 200, 300]);
});

for (const contract of [0, 50, 100]) {
  for (const admission of [0, 100, 200]) {
    for (const enrollment of [0, 150, 300]) {
      for (const visaDecision of ['pending', 'issued', 'refused']) {
        test(`세 단계 납부 ${contract}/${admission}/${enrollment}원, 비자 ${visaDecision}`, () => {
          const input = fixture();
          for (const [id, paidWon] of Object.entries({ contract, admission, enrollment })) input.payments.stages[id].paidWon = paidWon;
          const before = structuredClone(input);
          const result = calculateServiceFees({ ...input, visaDecision });
          assert.equal(result.status, 'calculated');
          assert.equal(result.source, before.policy.reference);
          assert.equal(result.checkedAt, before.policy.checkedAt);
          assert.equal(result.totalFeeWon, 600);
          assert.equal(result.totalPaidWon, contract + admission + enrollment);
          assert.equal(result.totalRefundedWon, 0);
          assert.equal(result.refundDueWon, visaDecision === 'refused' ? admission * 3 / 4 + enrollment : null);
          assert.deepEqual(input, before);
        });
      }
    }
  }
}

test('이미 돌려준 돈은 해당 단계에서만 차감하고, 반환액을 다시 적용하면 추가 환불은 0원이다', () => {
  const input = fixture();
  input.payments.stages = byStage([{ paidWon: 100, refundedWon: 45 }, { paidWon: 80, refundedWon: 13 },
    { paidWon: 123, refundedWon: 123 }]);
  const quote = calculateServiceFees(input);
  assert.deepEqual(quote.stages.map(s => s.refundDueWon), [0, 47, 0]);
  assert.equal(quote.refundDueWon, 47);
  assert.equal(quote.totalRefundedWon, 181);
  input.payments.stages.admission.refundedWon += 47;
  assert.equal(calculateServiceFees(input).refundDueWon, 0);
});

for (const [bps, rounding, expected] of [
  [4999, undefined, null], [4999, 'floor', 0], [4999, 'ceil', 1], [4999, 'nearest', 0],
  [5000, 'nearest', 1], [5001, 'nearest', 1], [10000, undefined, 1], [0, undefined, 0]
]) {
  test(`납부 1원 × ${bps}bps, 원 미만 처리 ${rounding} → ${expected}`, () => {
    const input = fixture();
    input.policy.rounding = rounding;
    input.policy.stages.contract.visaRefusalBps = bps;
    input.payments.stages.contract.paidWon = 1;
    const quote = calculateServiceFees(input);
    assert.equal(quote.refundDueWon, expected);
    assert.equal(quote.status, expected === null ? 'rounding-unconfirmed' : 'calculated');
  });
}

test('확정 계약과 원장에 누락, 범위 위반, 판본 불일치가 있으면 계산을 중단한다', () => {
  for (const change of [
    x => { x.policy.reference = ' '; }, x => { x.policy.checkedAt = '2027-02-29'; },
    x => { delete x.policy.stages.admission; }, x => { x.policy.stages.fourth = {}; },
    x => { x.policy.stages.admission.visaRefusalBps = null; }, x => { x.policy.stages.admission.visaRefusalBps = 10001; },
    x => { x.policy.stages.admission.feeWon = 0.5; }, x => { x.policy.rounding = 'up?'; },
    x => { x.payments.policyRef = 'test-contract/v0'; }, x => { delete x.payments.stages.contract; },
    x => { x.payments.stages.contract.paidWon = 101; }, x => { x.payments.stages.contract.refundedWon = 1; },
    x => { x.payments.stages.contract.paidWon = -1; }, x => { x.visaDecision = 'unknown'; }
  ]) {
    const input = fixture();
    change(input);
    assert.throws(() => calculateServiceFees(input));
  }
});

test('정수 원화 범위 안에서는 곱셈 오차가 없고 합계가 범위를 넘으면 거절한다', () => {
  const input = fixture();
  const maximum = Number.MAX_SAFE_INTEGER;
  input.policy.stages = byStage([{ feeWon: maximum, visaRefusalBps: 5000 }, { feeWon: 0, visaRefusalBps: 0 }, { feeWon: 0, visaRefusalBps: 0 }]);
  input.payments.stages.contract.paidWon = maximum;
  input.policy.rounding = 'nearest';
  assert.equal(calculateServiceFees(input).refundDueWon, 4503599627370496);
  input.policy.stages.enrollment.feeWon = 1;
  assert.throws(() => calculateServiceFees(input), RangeError);
});
