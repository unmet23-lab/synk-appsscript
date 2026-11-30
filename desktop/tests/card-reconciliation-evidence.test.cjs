'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {processCardTask} = require('../src/card-reconciliation-service.cjs');
const {parseCardFile} = require('../src/card-statement-input.cjs');
const {reconcile} = require('../src/card-reconcile.cjs');

async function compare(order) {
  const header = '거래일,가맹점명,종류,금액,통화,출처,상태,주문번호,원거래일';
  const rows = {
    'vendor.csv': ['2026-08-01,가상 문구점,청구,1000,KRW,영수증,결제완료,A,'],
    'bank.csv': [
      '2026-08-01,가상 문구점,청구,1000,KRW,카드명세,승인대기,A,',
      '2026-08-01,가상 문구점,청구,2400,KRW,카드명세,청구확정,' + order + ',',
      '2026-08-03,가상 문구점,환불,400,KRW,카드명세,환불확정,,2026-08-01'
    ]
  };
  const deps = {parseCardFile, reconcile, read:async file=>Buffer.from([header,...rows[file]].join('\n'))};
  const first = await processCardTask({role:'receipt',records:[],paths:['vendor.csv']},deps);
  const next = await processCardTask({role:'statement',records:first.records,paths:['bank.csv']},deps);
  return next.state.report.items[0];
}

test('a different amount on the same day without an order reference is only a candidate', async () => {
  const item = await compare('');
  assert.equal(item.chargeAmount,null);
  assert.equal(item.receiptDifference,null);
  assert.equal(item.candidateChargeAmount,2400);
  assert.equal(item.candidateChargeDifference,1400);
  assert.equal(item.refundAmount,null);
});

test('a posted charge linked by order reference can confirm a real difference', async () => {
  const item = await compare('A');
  assert.equal(item.chargeAmount,2400);
  assert.equal(item.receiptDifference,1400);
  assert.equal(item.candidateChargeAmount,null);
});

test('a posted morning refund cannot be assigned to a purchase that evening', () => {
  const row = {date:'2026-08-01', merchant:'같은날 서점', currency:'KRW', amount:1000, kind:'charge'};
  const purchase = {...row, occurredAt:'2026-08-01T18:00:00.000', scope:'bank-card', file:'statement', sheet:'1'};
  const refund = {...purchase, originalDate:row.date, kind:'refund', amount:400, occurredAt:'2026-08-01T09:00:00.000'};
  const receipt = {...row, occurredAt:purchase.occurredAt, reference:'A', file:'receipt', sheet:'csv'};
  const itemAt = time => reconcile([], [purchase,{...refund,occurredAt:time}], [receipt],
    {showReceiptMerchant:true,customerEvidence:true}).items[0];
  assert.equal(itemAt(refund.occurredAt).refundAmount,null);
  assert.equal(itemAt(undefined).refundAmount,null);
  assert.equal(itemAt(purchase.occurredAt).refundAmount,null);
  assert.equal(itemAt('2026-08-01T21:00:00.000').refundAmount,400);
});

test('equal price with no shared order or purchase time is only a candidate', () => {
  const purchase = {date:'2026-08-01', merchant:'같은가격 식당', currency:'KRW', amount:1000, kind:'charge'};
  const receipt = {...purchase, reference:'A'};
  const refund = {...purchase, kind:'refund', date:'2026-08-05', originalDate:purchase.date, amount:400, reference:'A'};
  const item = reconcile([], [purchase,refund], [receipt], {customerEvidence:true}).items[0];
  assert.equal(item.chargeAmount,null);
  assert.equal(item.candidateChargeAmount,1000);
  assert.equal(item.receiptDifference,null);
  assert.equal(item.refundAmount,null);
});

test('a refund bearing the vendor order still needs a posted original purchase', () => {
  const receipt = {date:'2026-08-01', merchant:'테스트 서점', currency:'KRW', amount:1000, kind:'charge', reference:'A'};
  const refund = {...receipt, date:'2026-08-05', kind:'refund', amount:400};
  const report = reconcile([], [refund], [receipt,refund], {customerEvidence:true});
  assert.equal(report.items[0].refundExpected,400);
  assert.equal(report.items[0].refundAmount,null);
  assert.equal(report.items[0].refundStatus,'확인 필요');
  assert.equal(report.unmatchedStatements,1);
});

test('early same-price sale cannot confirm a refund for an evening receipt', () => {
  const purchase = {date:'2026-08-01', merchant:'두번 산 문구점', currency:'KRW', amount:1000, kind:'charge', scope:'test-card'};
  const early = {...purchase, id:'8', occurredAt:'2026-08-01T08:00:00.000'};
  const late = {...purchase, id:'18', occurredAt:'2026-08-01T18:00:00.000'};
  const refund = {...purchase, originalDate:purchase.date, reference:'A', kind:'refund', amount:400, occurredAt:'2026-08-01T09:00:00.000'};
  const receipt = {...purchase, reference:'A', occurredAt:late.occurredAt};
  for (const bank of [[early,late,refund],[{...early,reference:'A'},late,refund]]) {
    const item = reconcile([],bank,[receipt],{customerEvidence:true}).items[0];
    assert.equal(item.refundAmount,null);
    assert.equal(item.refundStatus,'확인 필요');
  }
});
