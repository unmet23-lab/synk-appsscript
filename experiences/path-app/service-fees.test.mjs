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

test('결제 취소 후 재납부하면 유효한 납부액에 한 번만 환불률을 적용한다', () => {
  const input = fixture();
  input.policy.stages.admission = { feeWon: 200000, visaRefusalBps: 10000 };
  const payment = input.payments.stages.admission = { paidWon: 400000, refundedWon: 200000 };
  assert.equal(calculateServiceFees(input).refundDueWon, 200000);
  payment.refundedWon += 200000;
  assert.equal(calculateServiceFees(input).refundDueWon, 0);
  input.policy.stages.admission.visaRefusalBps = 7500;
  payment.refundedWon = 200000;
  assert.equal(calculateServiceFees(input).refundDueWon, 150000);
  payment.refundedWon += 50000;
  assert.equal(calculateServiceFees(input).status, 'payment-breakdown-unknown');
  payment.reversedWon = 200000;
  assert.equal(calculateServiceFees(input).refundDueWon, 100000);
  payment.refundedWon += 100000;
  assert.equal(calculateServiceFees(input).refundDueWon, 0);
  for (const reversedWon of [-1, null, 199999, 350001]) {
    payment.reversedWon = reversedWon;
    assert.throws(() => calculateServiceFees(input), /payment reversal/);
  }
});

test('원 미만의 올림 상한까지 이미 지급했다면 약정 반올림 방식이 없어도 추가 환불은 0원이다', () => {
  const input = fixture();
  input.policy.stages.admission = { feeWon: 100001, visaRefusalBps: 7500 };
  input.payments.stages.admission = { paidWon: 100001, refundedWon: 75001 };
  assert.equal(calculateServiceFees(input).refundDueWon, 0);
  input.payments.stages.admission.refundedWon--;
  assert.equal(calculateServiceFees(input).status, 'rounding-unconfirmed');
  input.policy.rounding = 'ceil';
  assert.equal(calculateServiceFees(input).refundDueWon, 1);
});

test('소액 계약의 재납부와 부분 환불을 모든 가능한 취소 내역과 반올림 방식에 대조한다', () => {
  const input = fixture();
  const terms = input.policy.stages.admission;
  terms.feeWon = 5;
  for (const bps of [0, 2500, 3333, 5000, 7500, 10000]) {
    terms.visaRefusalBps = bps;
    for (let paid = 5; paid <= 10; paid++) {
      for (let refunded = paid - 5; refunded <= paid; refunded++) {
        const payment = input.payments.stages.admission = { paidWon: paid, refundedWon: refunded };
        const byRounding = { ceil: new Set(), floor: new Set(), nearest: new Set() };
        for (let reversed = paid - 5; reversed <= refunded; reversed++) {
          const numerator = (paid - reversed) * bps;
          const due = rounding => Math.max(0, rounding(numerator / 10000) - (refunded - reversed));
          payment.reversedWon = reversed;
          for (const [name, rounding] of [['ceil', Math.ceil], ['floor', Math.floor], ['nearest', Math.round]]) {
            input.policy.rounding = name;
            assert.equal(calculateServiceFees(input).refundDueWon, due(rounding));
            if (paid > 5 || reversed === 0) byRounding[name].add(due(rounding));
          }
        }
        delete payment.reversedWon;
        const all = new Set();
        for (const [name, amounts] of Object.entries(byRounding)) {
          input.policy.rounding = name;
          const quote = calculateServiceFees(input);
          assert.equal(quote.status, amounts.size === 1 ? 'calculated' : 'payment-breakdown-unknown');
          assert.equal(quote.refundDueWon, amounts.size === 1 ? [...amounts][0] : null);
          for (const amount of amounts) all.add(amount);
        }
        delete input.policy.rounding;
        const quote = calculateServiceFees(input);
        const needsBreakdown = Object.values(byRounding).some(amounts => amounts.size > 1);
        assert.equal(quote.status, needsBreakdown ? 'payment-breakdown-unknown'
          : all.size === 1 ? 'calculated' : 'rounding-unconfirmed');
        assert.equal(quote.refundDueWon, all.size === 1 ? [...all][0] : null);
      }
    }
  }
});

test('취소 금액을 몰라도 반올림 방식 하나만 확인하면 환불액이 정해진다', () => {
  const input = fixture();
  input.policy.stages.admission = { feeWon: 200002, visaRefusalBps: 7500 };
  input.payments.stages.admission = { paidWon: 400004, refundedWon: 200003 };
  assert.equal(calculateServiceFees(input).status, 'rounding-unconfirmed');
  for (const [rounding, amount] of [['floor', 150000], ['nearest', 150001], ['ceil', 150001]]) {
    input.policy.rounding = rounding;
    assert.equal(calculateServiceFees(input).refundDueWon, amount);
  }
});
