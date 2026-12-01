'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {reconcile} = require('../tools/lib/카드거래대조');

const date = '2026-10-10';
const ledger = {
  label: '가상 구독', date, merchants: ['가상 상점', 'demo shop'], currency: 'KRW',
  amount: 30000, refundExpected: 30000, refundSince: '2026-10-14'
};
const charge = {date, merchant: ' Demo  shop ', currency: 'KRW', kind: 'charge', amount: 30000, file: 'main', sheet: 'csv'};
const refund = {...charge, kind: 'refund', date: '2026-10-16', originalDate: date};
const run = (statements, receipts = [], expected = [ledger]) => reconcile(expected, statements, receipts);

test('같은 주문번호가 다른 가맹점·통화·미래 주문에만 있으면 원거래일의 참조 없는 주문을 찾는다', () => {
  const unnamed = {...ledger, merchants: ['가상 상점', 'DEMO SHOP', ' Demo  shop ']};
  const order = {...ledger, reference: 'order-A'};
  const expected = [
    {...order, merchants: ['다른 매장']},
    {...order, currency: 'USD'},
    {...order, date: '2026-10-11'},
    {...order, reference: '다른-주문번호'},
    unnamed
  ];
  for (const statement of [charge, {...charge, date: '2026-10-13', originalDate: date}]) {
    const result = run([{...statement, reference: 'order-A'}], [], expected);
    assert.deepEqual(result.items.map(item => item.chargeAmount), [null, null, null, null, 30000]);
  }
});

test('같은 날 두 번째 청구 후보가 생기면 그 시각 전까지 유일했던 원청구의 환불만 확인한다', () => {
  const at = hour => date + 'T' + hour + ':00:00.000';
  const base = {...charge, reference: 'order-A'};
  const first = {...base, occurredAt: at('10')};
  const second = {...base, amount: 31000, occurredAt: at('14')};
  const credit = (hour, amount) => ({...base, kind: 'refund', amount, occurredAt: at(hour)});
  const rows = [second, credit('15', 300), credit('12', 200), first, credit('09', 100), credit('14', 400)];
  for (const statements of [rows, rows.toReversed()]) {
    const result = reconcile([], statements, [{...base, occurredAt: at('08')}], {customerEvidence: true});
    assert.equal(result.items[0].chargeAmount, null);
    assert.equal(result.items[0].refundAmount, 200);
    const unresolved = result.unmatchedEntries.filter(entry => entry.kind === 'refund').map(entry => entry.amount);
    assert.deepEqual(unresolved.toSorted((a, b) => a - b), [100, 300, 400]);
  }
});

test('대조기에 전달된 청구 시각이 숫자여도 다음 날의 청구로 전날 환불을 확정하지 않는다', () => {
  const receipt = {...charge, reference: 'order-A'};
  const credit = {...receipt, kind: 'refund', amount: 100};
  const purchase = {...receipt, date: '2026-10-11', occurredAt: Date.UTC(2026, 9, 11, 12)};
  const result = reconcile([], [credit, purchase], [receipt, credit], {customerEvidence: true});
  assert.equal(result.items[0].refundStatus, '확인 필요');
  assert.equal(result.items[0].refundAmount, null);
  assert.equal(result.unmatchedStatements, 1);
});

test('미상 파일의 환불이 같은 환불번호와 청구 참조를 갖고 금액이 다르면 한쪽만 원청구를 찾더라도 보류', () => {
  const purchase = {...charge, id: '42', file: 'A'};
  const credit = {...refund, id: 'credit-R', reference: '42', originalDate: null, file: 'A', amount: 12000};
  const conflict = {...credit, file: 'B', amount: 18000};
  for (const entries of [[purchase, credit, conflict], [conflict, credit, purchase]]) {
    const result = run(entries);
    assert.equal(result.items[0].refundStatus, '확인 필요');
    assert.equal(result.items[0].refundAmount, null);
    assert.equal(result.suspectedDuplicateStatements, 2);
  }
});

test('영수증의 주문번호와 같은 명세의 청구 ID를 차례로 따라 결제일·환불액을 확인', () => {
  const purchase = {...charge, id: '42', reference: 'order-A', date: '2026-10-11'};
  const receipt = {...charge, reference: 'order-A'};
  for (const reference of ['order-A', '42']) {
    const result = run([purchase, {...refund, reference}], [receipt]);
    assert.equal(result.items[0].refundStatus, '반영');
    assert.equal(result.items[0].refundAmount, 30000);
  }
  assert.equal(run([purchase, {...refund, reference: '42', file: 'other'}], [receipt]).items[0].refundAmount, null);
});

test('업체의 환불 영수증만 있으면 실제 카드 환불액은 미확인', () => {
  const {items: [item]} = run([], [refund]);
  assert.equal(item.refundStatus, '미확인');
  assert.equal(item.refundAmount, null);
  assert.equal(item.chargeDifference, null);
});

test('판매자 영수증, 장부, 카드액이 다르면 두 차액을 따로 표시', () => {
  const {items: [item]} = run([{...charge, amount: 31000}], [{...charge, amount: 30500}]);
  assert.deepEqual([item.expectedAmount, item.receiptAmount, item.chargeAmount], [30000, 30500, 31000]);
  assert.deepEqual([item.chargeDifference, item.receiptDifference], [1000, 500]);
  assert.ok(item.issues.includes('영수증과 장부 금액이 다름'));
});

test('부분 환불 합산과 중복 명세 제거, 입력 순서와 무관', () => {
  const part = {...refund, amount: 12000, id: 'credit-one', scope: 'card-one'};
  const copy = {...part, file: 'second-export'};
  const rest = {...refund, amount: 18000, id: 'credit-two'};
  const partial = run([charge, part, copy]);
  assert.deepEqual([partial.items[0].refundStatus, partial.items[0].refundAmount], ['부분 반영', 12000]);
  assert.equal(partial.duplicateStatements, 1);
  const full = run([rest, part, charge, copy]);
  assert.deepEqual([full.items[0].refundStatus, full.items[0].refundAmount], ['반영', 30000]);
  assert.deepEqual(full, run([part, charge, rest, copy]));
});

test('같은 ID의 내용이 충돌하거나 ID 없이 환불 행이 반복되면 보류', () => {
  for (const other of [
    [{...refund, id: 'conflict', amount: 10000}, {...refund, id: 'conflict', amount: 20000}],
    [{...refund, amount: 15000}, {...refund, amount: 15000}],
    [{...refund, amount: 15000}, {...refund, amount: 15000, id: 'credit'}]
  ]) {
    const result = run([charge, ...other]);
    assert.equal(result.items[0].refundStatus, '확인 필요');
    assert.equal(result.items[0].refundAmount, null);
    assert.equal(result.unmatchedStatements, 2);
  }
});

test('연결된 부분만 집계하고 출처가 불확실한 나머지를 구분', () => {
  const result = run([charge, {...refund, amount: 5000}, {...refund, originalDate: null, amount: 25000}]);
  assert.equal(result.items[0].refundAmount, 5000);
  assert.equal(result.items[0].refundStatus, '확인 필요');
  assert.equal(result.unmatchedStatements, 1);
});

test('다른 통화·가맹점·원거래일·주문의 환불이나 증거 없는 같은 액수는 반영하지 않음', () => {
  const expected = [{...ledger, reference: 'order-x'}];
  for (const credit of [
    {...refund, merchant: 'another shop'}, {...refund, currency: 'USD'},
    {...refund, originalDate: '2026-10-09'}, {...refund, reference: 'order-y'},
    {...refund, originalDate: undefined}, {...refund, date: '2026-10-12'},
    {...refund, originalDate: '2026-10-09', reference: 'order-x'}
  ]) {
    const result = run([charge, credit], [], expected);
    assert.equal(result.items[0].refundAmount, null);
    assert.equal(result.unmatchedStatements, 1);
  }
});

test('명세의 원거래 참조로 연결된 환불은 원거래일 열이 없어도 확인', () => {
  const result = run([{...charge, id: 'purchase-one'}, {...refund, originalDate: null, reference: 'purchase-one'}]);
  assert.equal(result.items[0].refundStatus, '반영');
  assert.equal(result.unmatchedStatements, 0);
});

test('같은 날 같은 가맹점의 두 구독은 금액이 같아도 후보로만 제시', () => {
  const receipts = [
    {...charge, service: '가상 서비스 A', amount: 10000},
    {...charge, service: '가상 서비스 B', amount: 20000}
  ];
  const cards = [{...charge, amount: 20000}, {...charge, amount: 10000}, {...refund, amount: 15000}];
  const result = run(cards, receipts, []);
  assert.deepEqual(result.items.map(item => item.label), ['가상 서비스 A', '가상 서비스 B']);
  assert.deepEqual(result.items.map(item => item.candidateChargeAmount), [10000, 20000]);
  assert.ok(result.items.every(item => item.chargeAmount === null && item.chargeDifference === null &&
    item.refundAmount === null && item.refundStatus === '확인 필요'));
  assert.equal(result.unmatchedStatements, 3);
});

test('같은 금액 후보도 여럿이면 후보액을 공개하지 않음', () => {
  const receipts = [{...charge, id: 'r1'}, {...charge, id: 'r2'}];
  const cards = [{...charge, id: 'c1'}, {...charge, id: 'c2'}];
  const result = run(cards, receipts, []);
  assert.ok(result.items.every(item => item.candidateChargeAmount === null && item.chargeAmount === null));
});

test('같은 날짜여도 주문 참조가 분명하면 영수증별 차액과 환불을 확인', () => {
  const receipts = [{...charge, reference: 'one'}, {...charge, reference: 'two'}];
  const cards = [
    {...charge, reference: 'two', amount: 35000}, {...charge, reference: 'one', amount: 31000},
    {...refund, reference: 'two', amount: 9000}
  ];
  const result = run(cards, receipts, []);
  assert.deepEqual(result.items.map(item => item.chargeDifference), [1000, 5000]);
  assert.deepEqual(result.items.map(item => item.refundAmount), [null, 9000]);
  assert.deepEqual(result.items.map(item => item.refundStatus), ['대상 아님', '환불액 확인']);
  assert.equal(result.unmatchedStatements, 0);
});

test('여러 청구나 영수증이 한 주문 날짜에 몰리면 원거래일만 있는 환불은 보류', () => {
  for (const [cards, receipts] of [
    [[charge, {...charge, merchant: '가상 상점', amount: 20000}, refund], []],
    [[charge, refund], [charge, {...charge, amount: 20000}]]
  ]) {
    const {items: [item]} = run(cards, receipts);
    assert.equal(item.refundStatus, '확인 필요');
    assert.equal(item.refundAmount, null);
  }
});

test('중복 영수증은 하나로 세고 원화와 외화는 합산하지 않으며 소수 차액은 최소 단위로 계산', () => {
  const receipt = {...charge, id: 'receipt-1', currency: 'USD', amount: 10.01};
  const result = run([{...charge, currency: 'USD', amount: 10.03}, charge], [receipt, {...receipt}], []);
  assert.deepEqual(result.items.map(item => [item.currency, item.chargeDifference]), [['USD', 0.02]]);
  assert.equal(result.duplicateReceipts, 1);
  assert.equal(result.unmatchedStatements, 1);
});

test('영수증이 원거래의 주문 번호를 연결하면 청구 반영일이 달라도 대조', () => {
  const result = run([{...charge, date: '2026-10-12', reference: 'receipt-order'}, {...refund, reference: 'receipt-order'}],
    [{...charge, reference: 'receipt-order'}]);
  assert.equal(result.items[0].chargeDifference, 0);
  assert.equal(result.items[0].refundStatus, '반영');
});

test('원화 소수와 유효하지 않은 날짜는 계산하지 않음', () => {
  assert.throws(() => run([{...charge, amount: 500.5}]), /최소 단위/);
  assert.throws(() => run([{...charge, date: '2026-02-31'}]), /거래일/);
});

test('날짜와 가맹점을 보완한 영수증은 단독 기준일 때 1대1이어도 청구 후보만 표시', () => {
  const receipts = [{...charge, candidateOnly: true, service: '가상 구독'}];
  for (const diff of [0, 350]) {
    const result = run([{...charge, amount: charge.amount + diff}, refund], receipts, []);
    const [item] = result.items;
    assert.equal(item.candidateOnly, true);
    assert.equal(item.candidateReceiptAmount, 30000);
    assert.deepEqual([item.candidateChargeAmount, item.candidateChargeDifference], [30000 + diff, diff]);
    assert.deepEqual([item.chargeAmount, item.chargeDifference, item.receiptDifference, item.refundAmount], [null, null, null, null]);
    assert.equal(result.unmatchedStatements, 2);
  }
});

test('보완 영수증이 장부와 겹치면 독립된 장부 근거만 쓰고 보완 주문 참조를 전파하지 않음', () => {
  const receipts = [{...charge, amount: 29000, candidateOnly: true, reference: 'weak-reference'}];
  const cards = [charge, {...refund, originalDate: null, reference: 'weak-reference'}];
  const {items: [item]} = run(cards, receipts);
  assert.equal(item.candidateReceiptAmount, 29000);
  assert.equal(item.receiptAmount, null);
  assert.equal(item.receiptDifference, null);
  assert.equal(item.chargeAmount, 30000);
  assert.equal(item.refundAmount, null);
});

test('출처가 보완된 명세 행 역시 확정 청구액과 환불액에서 제외', () => {
  const cards = [{...charge, candidateOnly: true}, {...refund, candidateOnly: true}];
  const {items: [item]} = run(cards);
  assert.equal(item.chargeAmount, null);
  assert.equal(item.candidateChargeAmount, 30000);
  assert.equal(item.refundStatus, '확인 필요');
  assert.equal(item.refundAmount, null);
});

test('ID 없는 중복 의심 영수증은 단독 기준으로 올리지 않고 확인할 원본 행 수를 기록', () => {
  const result = run([], [charge, {...charge}], []);
  assert.deepEqual(result.items, []);
  assert.equal(result.unmatchedReceipts, 2);
  assert.equal(result.suspectedDuplicateReceipts, 2);
  assert.equal(result.duplicateReceipts, 0);
});

test('환불의 원거래일이 장부와 같아도 참조번호가 다른 날짜의 명세 청구를 가리키면 보류', () => {
  const cards = [
    {...charge, id: 'earlier-order', date: '2026-10-09'},
    {...charge, id: 'current-order'},
    {...refund, reference: 'earlier-order'}
  ];
  const {items: [item]} = run(cards);
  assert.equal(item.chargeAmount, 30000);
  assert.equal(item.refundStatus, '확인 필요');
  assert.equal(item.refundAmount, null);
});

test('원청구가 명세에서 확인되지 않은 환불은 원거래일만으로 장부에 반영하지 않음', () => {
  for (const rows of [[refund], [{...charge, candidateOnly: true}, refund]]) {
    const {items: [item]} = run(rows);
    assert.equal(item.chargeAmount, null);
    assert.equal(item.refundAmount, null);
    assert.equal(item.refundStatus, '확인 필요');
  }
  const oneOrder = run([{...refund, reference: 'same-order'}], [], [{...ledger, reference: 'same-order'}]);
  assert.equal(oneOrder.items[0].refundAmount, 30000);
  assert.equal(oneOrder.items[0].refundStatus, '반영');
});

test('미연결 목록은 보고용 필드만 반환하고 이미 표시한 청구 후보는 총수에만 포함', () => {
  const orphan = {...refund, merchant: '가상 상점 B', reference: 'private-ref', id: 'private-id', memo: 'private-memo'};
  const vendorOrphan = {...orphan, id: undefined, kind: 'charge'};
  const receipts = [{...charge, candidateOnly: true}, vendorOrphan, {...vendorOrphan}];
  const result = run([charge, orphan], receipts, []);
  assert.equal(result.items[0].candidateChargeAmount, charge.amount);
  assert.equal(result.unmatchedStatements, 2);
  assert.equal(result.unmatchedReceipts, 2);
  const shown = {date: orphan.date, amount: orphan.amount, currency: orphan.currency, merchant: '가상 상점 B', candidateOnly: false};
  assert.deepEqual(result.unmatchedEntries, [
    {...shown, kind: 'refund', source: 'statement', uncertain: false},
    {...shown, kind: 'charge', source: 'receipt', uncertain: true},
    {...shown, kind: 'charge', source: 'receipt', uncertain: true}
  ]);
});

test('원거래일이 같아도 다른 주문번호 또는 원청구 ID를 가리키는 환불은 보류', () => {
  const mismatchedOrder = run([{...charge, reference: 'order-B'}, refund], [], [{...ledger, reference: 'order-A'}]);
  const mismatchedId = run([{...charge, id: 'purchase-one'}, {...refund, reference: 'purchase-two'}]);
  for (const {items: [item]} of [mismatchedOrder, mismatchedId]) {
    assert.equal(item.refundAmount, null);
    assert.equal(item.refundStatus, '확인 필요');
  }
});

test('업체 환불 영수증 중 미해결 건이 있으면 확인된 카드 환불액만 표시', () => {
  const expected = [{...ledger, refundExpected: undefined}];
  const notices = [
    {...refund, amount: 5000},
    {...refund, id: 'conflict', amount: 2000},
    {...refund, id: 'conflict', amount: 3000}
  ];
  const {items: [item]} = run([charge, {...refund, amount: 5000}], notices, expected);
  assert.equal(item.refundAmount, 5000);
  assert.equal(item.refundExpected, null);
  assert.equal(item.refundStatus, '확인 필요');
});

test('다른 업체의 영수증 번호는 독립적으로 읽고 발급처 없는 명세 ID 충돌은 보류', () => {
  const receiptA = {...charge, id: '1'};
  const receiptB = {...charge, id: '1', merchant: '다른 상점'};
  const independent = run([{...charge, id: 'card-A'}, {...receiptB, id: 'card-B'}], [receiptA, receiptB], []);
  assert.equal(independent.items.length, 2);
  assert.ok(independent.items.every(item => item.chargeAmount === charge.amount));
  const bankConflict = run([receiptA, receiptB], [receiptA, receiptB], []);
  assert.equal(bankConflict.items.length, 2);
  assert.ok(bankConflict.items.every(item => item.chargeAmount === null));
  assert.equal(bankConflict.suspectedDuplicateStatements, 2);
});

test('모양만 맞는 통화 오타는 장부와 명세 모두에서 거른다', () => {
  const invalid = {...charge, currency: 'KWR', amount: 10.01};
  assert.throws(() => run([invalid], [invalid], []), /통화/);
  assert.throws(() => run([], [], [{...ledger, currency: 'KWR'}]), /통화/);
});

test('빈 서비스명은 영수증 사본에서 보완하고 서로 다른 서비스명이 있으면 보류', () => {
  const unnamed = {...charge, id: 'receipt-copy'};
  const named = {...unnamed, service: '가상 구독 A'};
  for (const copies of [[unnamed, named], [named, unnamed]]) {
    const result = run([charge], copies, []);
    assert.equal(result.duplicateReceipts, 1);
    assert.equal(result.items[0].label, named.service);
    assert.equal(result.items[0].chargeAmount, charge.amount);
  }
  const conflict = run([], [unnamed, named, {...named, service: '가상 구독 B'}], []);
  assert.equal(conflict.duplicateReceipts, 0);
  assert.equal(conflict.suspectedDuplicateReceipts, 3);
});

test('업체 환불의 주문번호와 무관한 은행 거래 ID는 서로 일치해도 대조에 영향이 없음', () => {
  const expected = [{...ledger, reference: '1', refundExpected: undefined}];
  const cards = [
    {...charge, date: '2026-10-09', id: '1'}, {...charge, id: 'card-current'},
    {...refund, reference: 'card-current', amount: 5500}
  ];
  const result = run(cards, [{...refund, reference: '1', amount: 5500}], expected);
  assert.equal(result.items[0].refundExpected, 5500);
  assert.equal(result.items[0].refundStatus, '반영');
  assert.equal(result.unmatchedReceipts, 0);
  // 은행 행에서만 확인한 식별자를 업체가 부여한 주문번호로 채택하지 않는다.
  for (const bankOnly of [{id: 'bank-only'}, {reference: 'bank-only'}]) {
    const unlinked = run([{...charge, ...bankOnly}], [{...refund, reference: 'bank-only'}], [{...ledger, refundExpected: undefined}]);
    assert.equal(unlinked.items[0].refundExpected, null);
    assert.equal(unlinked.unmatchedReceipts, 1);
  }
});

test('미연결 환불 영수증의 날짜와 가맹점 보완 여부가 보고서에도 전달됨', () => {
  const result = run([], [{...refund, candidateOnly: true}], []);
  assert.equal(result.unmatchedEntries.length, 1);
  assert.equal(result.unmatchedEntries[0].source, 'receipt');
  assert.equal(result.unmatchedEntries[0].candidateOnly, true);
});

test('발급원을 확인하지 못한 서로 다른 CSV의 청구는 ID·서비스명만으로 사본으로 세지 않음', () => {
  const first = {...charge, id: '42', service: '가상 구독', file: 'csv-A'};
  for (const next of [{id: '42'}, {id: '43'}, {}]) {
    const result = run([first, {...charge, ...next, file: 'csv-B'}]);
    assert.equal(result.duplicateStatements, 0);
    assert.equal(result.suspectedDuplicateStatements, 2);
    assert.equal(result.items[0].chargeAmount, null);
  }
});

test('미상 출처의 두 파일에 같은 환불이 서로 다른 ID로 실려도 합산되지 않음', () => {
  const first = {...refund, id: 'csv-refund-1', amount: 15000};
  const second = {...first, id: 'csv-refund-2', file: 'second-csv'};
  for (const next of [second, {...second, id: first.id}]) {
    const result = run([charge, first, next]);
    assert.equal(result.items[0].refundAmount, null);
    assert.equal(result.items[0].refundStatus, '확인 필요');
    assert.equal(result.suspectedDuplicateStatements, 2);
  }
  const sameFile = run([charge, first, {...second, file: first.file}]);
  assert.equal(sameFile.items[0].refundAmount, 30000);
  assert.equal(sameFile.items[0].referencedRefundAmount, null);
  assert.equal(sameFile.items[0].refundStatus, '반영');
});

test('같은 카드의 겹친 시트에서는 같은 승인번호 부분환불의 시트별 최대 건수를 보존', () => {
  const bank = {...charge, id: 'settlement', scope: 'verified-card', sheet: '1'};
  const partial = {...refund, scope: bank.scope, id: 'partial-credit', sheet: '1', amount: 15000};
  const copy = {...partial, file: 'other-export'};
  for (const deck of [[partial, partial, copy], [copy, partial, partial], [partial, partial, {...partial, sheet: '2'}]]) {
    const result = run([bank, ...deck]);
    assert.equal(result.items[0].refundStatus, '반영');
    assert.equal(result.items[0].refundAmount, 30000);
    assert.equal(result.suspectedDuplicateStatements, 0);
    assert.equal(result.duplicateStatements, 1);
  }
  const mixedService = run([bank, {...bank, service: '가상 서비스', file: 'other-export'}]);
  assert.equal(mixedService.items[0].chargeAmount, null);
  assert.equal(mixedService.suspectedDuplicateStatements, 2);
});

test('다른 카드의 같은 승인번호와 일반 CSV에서 베낀 식별자 접두어를 구분', () => {
  const bank = {...charge, scope: 'card-A', id: 'shinhan-synthetic', sheet: '1'};
  const other = {...bank, scope: 'card-B'};
  const separate = run([bank, other]);
  assert.equal(separate.duplicateStatements, 0);
  assert.equal(separate.suspectedDuplicateStatements, 0);
  assert.equal(separate.unmatchedStatements, 2);
  assert.equal(separate.items[0].chargeAmount, null);
  const csv = run([bank, {...charge, id: bank.id, file: 'unknown-file'}]);
  assert.equal(csv.duplicateStatements, 0);
  assert.equal(csv.suspectedDuplicateStatements, 2);
  assert.equal(csv.items[0].chargeAmount, null);
});

test('원청구 ID 참조는 발급 범위나 파일이 같을 때만 금액 근거가 됨', () => {
  const bank = {...charge, id: '42'};
  const credit = {...refund, reference: '42', originalDate: null};
  const sameFile = run([bank, credit]).items[0];
  assert.equal(sameFile.referencedRefundAmount, credit.amount);
  for (const next of [
    [{...bank, scope: 'card-A'}, {...credit, scope: 'card-B'}],
    [bank, {...credit, file: 'unknown-export'}]
  ]) {
    const item = run(next).items[0];
    assert.equal(item.refundAmount, null);
    assert.equal(item.referencedRefundAmount, null);
  }
  const sameScope = run([{...bank, scope: 'card-A'}, {...credit, scope: 'card-A', file: 'other-export'}]);
  assert.equal(sameScope.items[0].referencedRefundAmount, credit.amount);
});

test('같은 날 명세의 원청구 ID와 별도 주문번호에 동시에 맞는 환불은 보류', () => {
  const bank = {...charge, id: 'current-card', reference: 'order-1'};
  const other = {...charge, id: 'order-1', reference: 'other-order'};
  const item = run([bank, other, {...refund, reference: 'order-1'}], [], [{...ledger, reference: 'order-1'}]).items[0];
  assert.equal(item.refundAmount, null);
  assert.equal(item.referencedRefundAmount, null);
  assert.equal(item.refundStatus, '확인 필요');
});

test('참조가 있는 환불액과 원거래일로만 연결한 환불액을 구별', () => {
  const expected = [{...ledger, reference: 'vendor-order'}];
  const byDate = {...refund, amount: 10000};
  const byOrder = {...refund, reference: 'vendor-order', date: '2026-10-18', amount: 20000, file: 'november'};
  const item = run([charge, byDate, byOrder], [], expected).items[0];
  assert.equal(item.refundAmount, 30000);
  assert.equal(item.referencedRefundAmount, 20000);
  assert.equal(item.refundStatus, '반영');
});

test('미상 발급원의 두 명세에 같은 환불 ID·원거래 정황과 상충하는 금액이 있으면 보류', () => {
  const part = {...refund, id: 'same-refund', amount: 12000, file: 'unknown-A'};
  const other = {...part, amount: 18000, date: '2026-10-17', file: 'unknown-B'};
  const result = run([charge, part, other]);
  assert.equal(result.items[0].refundAmount, null);
  assert.equal(result.items[0].refundStatus, '확인 필요');
  assert.equal(result.suspectedDuplicateStatements, 2);
});

test('서로 다른 원주문을 확인한 동일 일자·금액 환불은 각 주문에 귀속', () => {
  const first = {...ledger, reference: 'order-1'};
  const second = {...ledger, date: '2026-10-11', reference: 'order-2'};
  const cards = [
    {...charge, reference: first.reference}, {...charge, reference: second.reference, date: second.date},
    {...refund, reference: first.reference, file: 'unknown-A'},
    {...refund, reference: second.reference, originalDate: second.date, file: 'unknown-B'}
  ];
  const result = run(cards, [], [first, second]);
  assert.deepEqual(result.items.map(item => item.refundAmount), [30000, 30000]);
  assert.equal(result.suspectedDuplicateStatements, 0);
  // 확인할 수 없는 참조를 다른 문자열로 채우는 것만으로 사본 의심을 풀지 않는다.
  const orphan = {...cards[3], reference: 'unverified', originalDate: first.date};
  const uncertain = run([cards[0], cards[2], orphan], [], [first]);
  assert.equal(uncertain.items[0].refundAmount, null);
  assert.equal(uncertain.suspectedDuplicateStatements, 2);
});

test('출처 미상 다른 명세의 원청구 ID가 장부 주문번호와 같으면 참조 금액 확정을 보류', () => {
  const expected = [{...ledger, reference: '42'}];
  const targetCharge = {...charge, id: 'current', reference: '42'};
  const other = {...charge, id: '42', reference: 'other', date: '2026-10-09', file: 'unknown-B'};
  const credit = {...refund, reference: '42', file: 'unknown-A'};
  const result = run([targetCharge, other, credit], [], expected);
  assert.equal(result.items[0].refundAmount, null);
  assert.equal(result.items[0].referencedRefundAmount, null);
  assert.equal(result.items[0].refundStatus, '확인 필요');
  const scoped = run([{...targetCharge, scope: 'A'}, {...other, scope: 'B'}, {...credit, scope: 'A'}], [], expected);
  assert.equal(scoped.items[0].referencedRefundAmount, 30000);
});

test('같은 승인번호의 다른 부분환불액은 한 시트에서 두 금액을 함께 확인한 경우만 합산', () => {
  const first = {...refund, scope: 'card-one', id: 'approval', file: 'export-A', sheet: '1', amount: 12000};
  const second = {...first, amount: 18000};
  const split = run([charge, first, {...second, file: 'export-B'}]);
  assert.equal(split.items[0].refundAmount, null);
  assert.equal(split.suspectedDuplicateStatements, 2);
  const together = run([charge, first, second, {...second, file: 'export-B'}]);
  assert.equal(together.items[0].refundAmount, 30000);
  assert.equal(together.suspectedDuplicateStatements, 0);
  assert.equal(together.duplicateStatements, 1);
});

test('같은 파일 또는 발급 범위의 원청구 ID는 다른 파일의 우연한 동일 ID보다 우선', () => {
  for (const scope of [null, 'verified-A']) {
    const target = {...charge, id: '42', file: 'A', scope};
    const credit = {...refund, reference: '42', file: scope ? 'A-next' : 'A', scope};
    for (const otherDate of ['2026-10-09', '2026-10-17']) {
      const other = {...charge, id: '42', date: otherDate, file: 'B'};
      const rows = [target, other, credit];
      for (const order of [rows, rows.toReversed()]) {
        const item = run(order).items[0];
        assert.equal(item.referencedRefundAmount, 30000);
        assert.equal(item.refundStatus, '반영');
      }
    }
  }
});

test('환불일 후의 청구는 원청구의 후보나 반대 근거로 사용하지 않음', () => {
  const future = {...charge, date: '2026-10-17', id: '42', file: 'other'};
  const expected = [{...ledger, reference: '42'}];
  const localCredit = {...refund, reference: '42'};
  assert.equal(run([charge, future, localCredit], [], expected).items[0].referencedRefundAmount, 30000);
  // 장부에 주문 참조가 없으면 미래에 매입된 행의 ID나 원거래일로 환불을 확정할 수도 없다.
  const laterPurchase = {...future, file: charge.file, reference: 'order-A', originalDate: date};
  const noPrior = run([laterPurchase, localCredit], [{...charge, reference: 'order-A'}]);
  assert.equal(noPrior.items[0].refundAmount, null);
  assert.equal(run([laterPurchase, refund], [{...charge, reference: 'order-A'}]).items[0].refundAmount, null);
  // 같은 원거래일에 뒤늦게 또 매입된 거래는 전체 기간 청구액을 모호하게 만들 수 있다.
  // 환불 당시 같은 파일에서 확인한 원청구 ID는 그대로 유효하다.
  const asOf = run([{...charge, id: '42'}, localCredit, {...future, originalDate: date}]).items[0];
  assert.equal(asOf.chargeAmount, null);
  assert.equal(asOf.referencedRefundAmount, 30000);
});

test('한 원본 시트에서 같은 승인번호로 확인한 서로 다른 원거래의 환불은 각 주문에 귀속', () => {
  const first = {...ledger, refundExpected: 12000};
  const second = {...ledger, date: '2026-10-11', refundExpected: 18000};
  const purchaseA = {...charge, scope: 'card-A', id: 'charge-A'};
  const purchaseB = {...purchaseA, date: second.date, id: 'charge-B'};
  const creditA = {...refund, scope: 'card-A', file: 'original', sheet: '1', id: 'approval', amount: 12000};
  const creditB = {...creditA, originalDate: second.date, amount: 18000};
  const rows = [purchaseA, purchaseB, creditA, creditB, {...creditB, file: 'overlap'}];
  for (const order of [rows, rows.toReversed()]) {
    const result = run(order, [], [first, second]);
    assert.deepEqual(result.items.map(item => item.refundAmount), [12000, 18000]);
    assert.equal(result.duplicateStatements, 1);
    assert.equal(result.suspectedDuplicateStatements, 0);
  }
  const separateExports = run([purchaseA, purchaseB, creditA, {...creditB, file: 'separate'}], [], [first, second]);
  assert.deepEqual(separateExports.items.map(item => item.refundAmount), [null, null]);
});

test('미상 발급원에서 같은 ID의 날짜 단서와 참조 단서가 같은 원주문이면 상충액을 합산하지 않음', () => {
  const first = {...refund, file: 'A', id: 'same-credit', amount: 12000};
  const second = {...refund, file: 'B', id: 'same-credit', reference: 'order', originalDate: null, amount: 18000};
  for (const secondDate of ['2026-10-16', '2026-10-19']) {
    const rows = [charge, first, {...second, date: secondDate}];
    for (const order of [rows, rows.toReversed()]) {
      const result = run(order, [], [{...ledger, reference: 'order'}]);
      assert.equal(result.items[0].refundAmount, null);
      assert.equal(result.items[0].referencedRefundAmount, null);
      assert.equal(result.suspectedDuplicateStatements, 2);
    }
  }
});

test('승인번호는 같아도 원거래 기재가 달라 한 쪽 시트가 다른 쪽을 포함하지 않으면 보류', () => {
  const expected = [{...ledger, reference: 'order'}];
  const byDate = {...refund, amount: 15000, id: 'approval', scope: 'A', sheet: '1'};
  const direct = {...byDate, originalDate: null, reference: 'order', file: 'next'};
  const rows = [charge, byDate, byDate, direct];
  for (const order of [rows, rows.toReversed()]) {
    const result = run(order, [], expected);
    assert.equal(result.items[0].refundAmount, null);
    assert.equal(result.items[0].referencedRefundAmount, null);
    assert.equal(result.duplicateStatements, 0);
    assert.equal(result.suspectedDuplicateStatements, 3);
  }
});

test('미상 파일의 같은 날·같은 주문 환불은 ID가 다르거나 없어도 상충액을 합산하지 않음', () => {
  const expected = [{...ledger, reference: 'target'}];
  const a = {...refund, amount: 12000, file: 'A'};
  const b = {...refund, amount: 18000, reference: 'target', originalDate: null, file: 'B'};
  for (const [one, two] of [[a,b], [{...a,id:'one'}, {...b,id:'two'}], [{...a,id:'one'}, b]]) {
    for (const cards of [[charge, one, two], [two, one, charge]]) {
      const result = run(cards, [], expected);
      assert.equal(result.items[0].refundStatus, '확인 필요');
      assert.equal(result.items[0].refundAmount, null);
      assert.equal(result.suspectedDuplicateStatements, 2);
    }
  }
});

test('미상 파일의 같은 금액·환불일에서 원거래일만 다른 주문은 사본 의심을 해제하지 않음', () => {
  const nextDate = '2026-10-11';
  const receipts = [ledger, {...ledger, date: nextDate}];
  const cards = [charge, {...charge, date: nextDate}, refund, {...refund, file: 'B', originalDate: nextDate}];
  const result = run(cards, [], receipts);
  assert.deepEqual(result.items.map(item => item.refundAmount), [null, null]);
  assert.deepEqual(result.items.map(item => item.refundStatus), ['확인 필요', '확인 필요']);
});

test('주문 참조와 원거래일이 서로 다른 주문을 가리키면 두 주문 모두 확인 필요', () => {
  const nextDate = '2026-10-11';
  const expected = [{...ledger, reference: 'A'}, {...ledger, date: nextDate, reference: 'B'}];
  const cards = [{...charge, reference: 'A'}, {...charge, date: nextDate, reference: 'B'},
    {...refund, reference: 'A', originalDate: nextDate}];
  const result = run(cards, [], expected);
  assert.deepEqual(result.items.map(item => item.refundAmount), [null, null]);
  assert.deepEqual(result.items.map(item => item.refundStatus), ['확인 필요', '확인 필요']);
});

test('환불의 원거래일은 주문일과 실제 카드 거래일이 다른 경우 카드 거래일과 대조', () => {
  const cardDate = '2026-10-11';
  const expected = [{...ledger, reference: 'A'}];
  const trace = [{...charge, reference: 'A', date: cardDate}, {...refund, originalDate: cardDate}];
  assert.equal(run(trace, [], expected).items[0].refundAmount, 30000);
  assert.equal(run([trace[0], refund], [], expected).items[0].refundAmount, null);
});
