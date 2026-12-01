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

test('the customer report keeps the separate receipt, posted or candidate charge, and unmatched times', async () => {
  const header = '거래일,가맹점명,종류,금액,통화,출처,상태,주문번호';
  const input = {
    'receipt.csv': [
      '2026-08-01 10:00,합성 문구,청구,1000,KRW,영수증,결제완료,A',
      '2026-08-01 11:15:08.123,합성 서점,청구,1000,KRW,영수증,결제완료,',
      '2026-08-01,합성 식당,청구,1500,KRW,영수증,결제완료,C'
    ],
    'bank.csv': [
      '2026-08-02 15:00:09,합성 문구,청구,1050,KRW,카드명세,청구확정,A',
      '2026-08-01 11:15:08.456,합성 서점,청구,1000,KRW,카드명세,청구확정,',
      '2026-08-01 00:00,합성 상점,청구,2000,KRW,카드명세,청구확정,',
      '2026-08-01,합성 시장,청구,3000,KRW,카드명세,청구확정,'
    ]
  };
  const deps = {parseCardFile, reconcile, read:async file => Buffer.from([header, ...input[file]].join('\n'))};
  const receipts = await processCardTask({role:'receipt',records:[],paths:['receipt.csv']}, deps);
  const bank = await processCardTask({role:'statement',records:receipts.records,paths:['bank.csv']}, deps);
  const {items, unmatchedEntries} = bank.state.report;
  assert.deepEqual(items.map(item => [item.receiptOccurredAt, item.chargeOccurredAt, item.candidateChargeOccurredAt]), [
    ['2026-08-01T10:00:00.000', '2026-08-02T15:00:09.000', null],
    ['2026-08-01T11:15:08.123', null, '2026-08-01T11:15:08.456'],
    [null, null, null]
  ]);
  assert.deepEqual(unmatchedEntries.map(row => row.occurredAt), ['2026-08-01T00:00:00.000', null]);
});

test('separate same-price orders are confirmed only when both receipts corroborate their references', () => {
  const day = '2026-08-01', base = {date:day, merchant:'합성 서점', currency:'KRW', kind:'charge', amount:1000};
  const receipts = [{...base, reference:'A'}, {...base, reference:'B', amount:950}];
  const bank = receipts.map(row => ({...row, amount:1000, file:'first'}));
  const check = (charges, vendors = receipts) => reconcile([], charges, vendors, {customerEvidence:true});
  for (const file of ['first','other']) {
    const charges = [bank[0], {...bank[1],file}];
    const samePrice = check(charges,receipts.map(row => ({...row,amount:1000})));
    assert.deepEqual(samePrice.items.map(item => item.receiptDifference), [0,0]);
    assert.equal(samePrice.suspectedDuplicateReceipts, 0);
    assert.equal(samePrice.suspectedDuplicateStatements, 0);
    const ledger = receipts.map(row => ({label:row.reference,date:day,merchants:[row.merchant],
      amount:row.amount,currency:row.currency,reference:row.reference}));
    const ledgerReport = reconcile(ledger,charges,receipts);
    assert.deepEqual(ledgerReport.items.map(item => item.receiptDifference), [0,50]);
    assert.deepEqual(ledgerReport.items.map(item => item.source), ['ledger','ledger']);
    for (const order of [charges, charges.toReversed()]) {
      const result = check(order);
      assert.deepEqual(result.items.map(item => item.receiptDifference), [0,50]);
      assert.equal(result.suspectedDuplicateStatements, 0);
    }
    const refund = {...charges[1], date:'2026-08-02', kind:'refund', amount:300};
    assert.deepEqual(check([...charges,refund]).items.map(item => item.refundAmount), [null,300]);
    for (const conflict of [
      [charges[0], {...charges[1], reference:'A'}],
      [charges[0], {...charges[1], reference:''}],
      [charges[0], {...charges[1], reference:'NO-RECEIPT'}],
      charges.map(row => ({...row, id:'conflicting-id'})),
    ]) {
      assert.deepEqual(check(conflict).items.map(item => item.chargeAmount), [null,null]);
    }
    const unverified = check(charges,[receipts[0],{...receipts[1],candidateOnly:true}]);
    assert.deepEqual(unverified.items.map(item => item.chargeAmount), [null,null]);
  }
});

test('conflicting charges across unidentified exports stay uncertain even when their amounts differ', () => {
  const base = {date:'2026-08-01', merchant:'합성 서점', currency:'KRW', kind:'charge', id:'same'};
  const charges = [{...base, file:'first', reference:'A', amount:1000}, {...base, file:'second', reference:'B', amount:1100}];
  const receipts = charges.map(({id, ...row}) => ({...row, file:'vendor'}));
  const check = bank => reconcile([], bank, receipts, {customerEvidence:true});
  for (const bank of [charges,charges.toReversed(),[charges[0],{...charges[1],scope:'known-card'}]]) {
    const report = check(bank);
    assert.deepEqual(report.items.map(item => item.chargeAmount), [null,null]);
    assert.equal(report.suspectedDuplicateStatements, 2);
  }
  const separateCards = charges.map(row => ({...row, scope:row.file}));
  assert.deepEqual(check(separateCards).items.map(item => item.chargeAmount), [1000,1100]);
});

test('distinct bank entries and confirmed order references retain their independent evidence', () => {
  const base = {date:'2026-08-01', merchant:'합성 서점', currency:'KRW', kind:'charge', amount:1000};
  const charges = ['A','B'].map(reference => ({...base, id:'bank-' + reference, file:'bank', reference}));
  const receipts = charges.map(({id,...row}) => ({...row, file:'vendor'}));
  const ledger = charges.map(row => ({label:row.reference,date:row.date,merchants:[row.merchant],
    amount:row.amount,currency:row.currency,reference:row.reference}));
  const personal = reconcile(ledger, charges, [receipts[0]]);
  assert.deepEqual(personal.items.map(it => [it.chargeAmount,it.receiptAmount,it.receiptDifference]), [
    [1000,1000,0],[1000,null,null]
  ]);
  const credits = charges.map(({id,...row}) => ({...row, kind:'refund', amount:300,
    date:'2026-08-03', file:'credit-' + row.reference}));
  const report = reconcile([], [...charges,...credits], receipts, {customerEvidence:true});
  assert.deepEqual(report.items.map(it => [it.refundAmount,it.referencedRefundAmount]), [[300,300],[300,300]]);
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

test('equal refunds with distinct verified purchase dates must come from the same statement sheet', () => {
  const base = {merchant:'합성 서점', currency:'KRW', kind:'charge', amount:1000, file:'bank', sheet:'csv'};
  const charges = [{...base, date:'2026-05-02', reference:'A'}, {...base, date:'2026-05-08', reference:'B'}];
  const receipts = charges.map(row => ({...row, file:'vendor'}));
  const credits = charges.map(row => ({...base, kind:'refund', date:'2026-05-12', amount:300, originalDate:row.date}));
  const compare = (a, b) => reconcile([], [...charges,a,b], receipts, {customerEvidence:true});
  for (const pair of [credits,credits.toReversed()]) {
    const result = compare(...pair);
    assert.deepEqual(result.items.map(item => item.refundAmount), [300,300]);
    assert.ok(result.items.every(item => item.referencedRefundAmount === null));
  }
  for (const other of [{...credits[1],file:'another-export'}, {...credits[1],sheet:'another-sheet'},
                       {...credits[1],originalDate:credits[0].originalDate}, {...credits[1],originalDate:'2026-05-10'}]) {
    assert.deepEqual(compare(credits[0],other).items.map(item => item.refundAmount), [null,null]);
  }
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
