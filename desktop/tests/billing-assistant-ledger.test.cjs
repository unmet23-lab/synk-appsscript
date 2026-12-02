'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildBillingLedger } = require('../src/billing-assistant-ledger.cjs');

const sample = {
  mailId: 'm1', accountKey: 'user-a', senderDomain: 'openai.com', service: 'OpenAI', kind: 'receipt',
  occurredOn: '2026-01-31', cycle: 'monthly', nextBillingDate: null, currency: 'USD', amountMinor: 10000,
  invoiceId: 'INV-1', cardLast4: '0427', partialRefund: false,
};
function event(mailId, occurredOn, fields = {}) {
  return { ...sample, mailId, occurredOn, invoiceId: 'INV-' + mailId, ...fields };
}
function build(events, asOf = '2026-02-28', options = {}) {
  return buildBillingLedger(events, { asOf, ...options });
}
const ofType = (snapshot, type) => snapshot.alerts.filter(a => a.type === type);
const renewal = (extra = {}) => event('forecast', '2026-02-01', {
  kind: 'renewal', nextBillingDate: '2026-02-28', ...extra,
});

for (const [paidOn, sameSubscription] of [
  ['2026-02-12', false], ['2026-02-13', false], ['2026-02-14', true], ['2026-02-15', true],
  ['2026-02-18', true], ['2026-02-19', false],
]) {
  test('unnamed marketplace price change due February 15, paid ' + paidOn, () => {
    const plan = {service:'Apple', senderDomain:'apple.com', amountMinor:1000};
    const original = event('january', '2026-01-15', {...plan, nextBillingDate:'2026-02-15'});
    const receipt = event('february', paidOn, {...plan, amountMinor:1200});
    const report = build([receipt,original]);
    assert.equal(report.subscriptions.length, sameSubscription ? 1 : 2);
    assert.equal(report.totals[0].monthlyMinor, sameSubscription ? 1200 : 2200);
  });
}

test('a settled retry at a changed price inherits its recurring period only with matching evidence', () => {
  const original = event('january', '2026-01-05', {amountMinor:1000});
  const failed = event('decline', '2026-02-05', {kind:'payment_failed', cycle:null, amountMinor:1200, invoiceId:'DUE-2'});
  const receipt = event('retry', '2026-02-06', {cycle:null, amountMinor:1200, invoiceId:'DUE-2'});
  for (const attempt of [failed, {...failed,invoiceId:null}]) {
    const result = build([receipt,original,attempt]);
    const row = result.subscriptions[0];
    assert.deepEqual([row.status,row.cycle,row.nextBillingDate], ['active','monthly','2026-03-06']);
    assert.equal(result.totals[0].monthlyMinor, 1200);
    assert.equal(ofType(result,'price_increase').length, 1);
  }
  for (const unrelated of [{...receipt,invoiceId:'OTHER'}, {...receipt,cycle:'once'},
      {...receipt,invoiceId:null,amountMinor:1300}, {...receipt,invoiceId:null,currency:'EUR'},
      {...receipt,invoiceId:'OTHER',amountMinor:1000}, {...receipt,invoiceId:null,amountMinor:1000}]) {
    assert.equal(build([original,failed,unrelated]).subscriptions[0].status, 'past_due');
  }
  const lateCopy = {...failed, mailId:'late-decline', occurredOn:'2026-02-07'};
  assert.equal(build([original,failed,receipt,lateCopy]).subscriptions[0].status, 'active');
  const firstPaid = build([{...failed, cycle:'yearly'}, receipt]);
  assert.equal(firstPaid.subscriptions[0].cycle, 'yearly');
  assert.equal(firstPaid.totals[0].yearlyMinor, 1200);
  const noInvoice = {...failed,invoiceId:null};
  for (const [date,status] of [['2026-02-08','active'], ['2026-02-09','past_due'], ['2026-04-15','past_due']]) {
    assert.equal(build([original,noInvoice,{...receipt,occurredOn:date}],date).subscriptions[0].status,status);
  }
  const delayed = {...receipt,occurredOn:'2026-04-15'};
  assert.equal(build([original,failed,delayed],delayed.occurredOn).subscriptions[0].status,'active');
});

test('a past-due plan resumes with later bills at its recorded price even without a period or shared invoice', () => {
  const jan = event('jan', '2026-01-05', {amountMinor:2000});
  const fail = event('fail', '2026-02-05', {kind:'payment_failed', cycle:null, amountMinor:null, currency:null, invoiceId:null});
  const feb = event('feb', '2026-02-09', {cycle:null, amountMinor:2000});
  const mar = event('mar', '2026-03-09', {cycle:null, amountMinor:2000});
  for (const attempt of [fail, {...fail, amountMinor:2000, currency:'USD'}]) {
    const replaced = build([jan, attempt, feb], '2026-02-20');
    const first = replaced.subscriptions[0];
    assert.deepEqual([first.status, first.cycle, first.nextBillingDate, first.nextAmountMinor],
      ['active', 'monthly', '2026-03-09', 2000]);
    const result = build([mar, feb, attempt, jan], '2026-03-20');
    const row = result.subscriptions[0];
    assert.deepEqual([row.status, row.cycle, row.nextBillingDate, row.lastEventOn],
      ['active', 'monthly', '2026-04-09', '2026-03-09']);
    assert.equal(result.totals[0].monthlyMinor, 2000);
    assert.deepEqual(result.alerts, []);
  }
  // A declined attempt at another price, or a plan known only from its failure, sets no price to match.
  assert.equal(build([jan, {...fail, amountMinor:2500, currency:'USD'}, feb], '2026-02-20').subscriptions[0].status, 'past_due');
  assert.equal(build([{...fail, amountMinor:2000, currency:'USD'}, feb], '2026-02-20').subscriptions[0].status, 'past_due');
});

test('a productless marketplace retry uses the outstanding invoice, not another app at the same price', () => {
  const store = {service:'Google Play',senderDomain:'google.com'};
  const first = event('first','2026-01-05',{...store,itemKey:'one',amountMinor:1000});
  const other = event('other','2026-01-07',{...store,itemKey:'two',amountMinor:1200});
  const failed = event('declined','2026-02-05',{...store,itemKey:'one',kind:'payment_failed',cycle:null,amountMinor:1200,invoiceId:'DUE'});
  const receipt = event('paid','2026-02-06',{...store,itemKey:null,cycle:null,amountMinor:1200,invoiceId:'DUE'});
  const result = build([first,other,failed,receipt]);
  assert.equal(result.subscriptions.length,2);
  const byItem = Object.fromEntries(result.subscriptions.map(row=>[row.itemKey,row]));
  assert.equal(byItem.one.status,'active');
  assert.equal(byItem.one.amountMinor,1200);
  assert.equal(byItem.two.lastEventOn,other.occurredOn);
  assert.equal(result.totals[0].monthlyMinor,2400);
  assert.equal(build([first,{...failed,invoiceId:null},receipt]).subscriptions[0].status,'past_due');
  const otherFailure = {...failed, mailId:'other-failure', itemKey:'two'};
  const ambiguous = build([first,other,failed,otherFailure,receipt]);
  assert.ok(ambiguous.subscriptions.every(row => row.status === 'past_due'));
  assert.equal(ambiguous.totals[0].monthlyMinor,2200);
});

test('a matching overdue invoice can identify a previously unnamed store plan for subsequent bills', () => {
  const apple = {service:'Apple',senderDomain:'apple.com',cycle:'monthly'};
  const first = event('jan','2026-01-05',{...apple,amountMinor:1000});
  const failed = event('decline','2026-02-05',{...apple,kind:'payment_failed',amountMinor:1200,invoiceId:'APPLE-DUE'});
  const paid = event('paid','2026-02-06',{...apple,itemKey:'icloud',cycle:null,amountMinor:1200,invoiceId:'APPLE-DUE'});
  const march = event('march','2026-03-06',{...apple,itemKey:'icloud',amountMinor:1500});
  const rows = build([first,failed,paid]).subscriptions;
  assert.deepEqual(rows.map(r=>[r.itemKey,r.status,r.amountMinor]),[['icloud','active',1200]]);
  assert.equal(build([march,paid,first,failed],march.occurredOn).totals[0].monthlyMinor,1500);
});

test('월, 연, 분기를 통화별, 서비스별로 환산한다. 1회성 결제는 제외한다', () => {
  const events = [
    sample, { ...sample, accountKey: 'user-b', cycle: 'yearly', amountMinor: 60000 },
    event('figma', '2026-01-31', { service: 'Figma', cycle: 'quarterly', amountMinor: 30001 }),
    event('krw', '2026-01-31', { service: 'Notion', currency: 'KRW', amountMinor: 12000 }),
    event('single', '2026-02-05', { cycle: 'once', currency: 'JPY', amountMinor: 36000 }),
  ];
  const out = build(events);
  assert.equal(out.subscriptions.length, 4);
  assert.deepEqual(out.totals, [
    { currency: 'KRW', monthlyMinor: 12000, yearlyMinor: 144000,
      byService: [{ service: 'Notion', monthlyMinor: 12000, yearlyMinor: 144000 }] },
    { currency: 'USD', monthlyMinor: 25000, yearlyMinor: 300004,
      byService: [{ service: 'Figma', monthlyMinor: 10000, yearlyMinor: 120004 },
        { service: 'OpenAI', monthlyMinor: 15000, yearlyMinor: 180000 }] },
  ]);
});

test('합계는 항목을 더한 뒤 반올림하고 연환산 값은 정수로 유지한다', () => {
  const events = ['a', 'b', 'c'].map(accountKey =>
    ({ ...sample, accountKey, amountMinor: 4, cycle: 'yearly' }));
  const out = build(events);
  assert.deepEqual(out.subscriptions.map(s => s.monthlyMinor), [0, 0, 0]);
  assert.equal(out.totals[0].monthlyMinor, 1);
  assert.equal(out.totals[0].yearlyMinor, 12);
});

test('수신 순서, 월말, 윤년과 미래 메일에 무관하게 같은 기준일 원장을 재현한다', () => {
  const inputs = [sample, Object.freeze(renewal()), event('paid', '2026-02-28'),
    event('ended', '2026-03-01', { kind: 'cancellation' })];
  const a = build(Object.freeze(inputs));
  assert.deepEqual(a, build([...inputs].reverse()));
  assert.equal(a.subscriptions[0].status, 'active');
  assert.equal(a.subscriptions[0].nextBillingDate, '2026-03-28');
  assert.equal(build([sample]).subscriptions[0].nextBillingDate, '2026-02-28');
  for (const [occurredOn, cycle, expected] of [
    ['2024-01-31', 'monthly', '2024-02-29'], ['2024-02-29', 'yearly', '2025-02-28'],
    ['2026-11-30', 'quarterly', '2027-02-28'], ['2026-12-31', 'monthly', '2027-01-31'],
  ]) {
    const [row] = build([{ ...sample, occurredOn, cycle }], occurredOn).subscriptions;
    assert.equal(row.nextBillingDate, expected);
    assert.equal(row.nextBillingDateSource, 'projected');
  }
});

test('메일에 명시된 날짜가 계산한 날짜보다 우선하고 지난 예정일을 자동 반복하지 않는다', () => {
  const e = { ...sample, nextBillingDate: '2026-03-03' };
  const out = build([e], '2026-03-01');
  assert.equal(ofType(out, 'high_renewal')[0].dueDate, '2026-03-03');
  assert.equal(ofType(out, 'high_renewal')[0].dateSource, 'mail');
  assert.deepEqual(ofType(build([e], '2026-04-01'), 'high_renewal'), []);
});

test('직전 청구와 같은 주기, 통화 안에서만 5% 또는 정액 기준으로 인상을 찾는다', () => {
  // A zero-amount receipt starts a free trial. The first paid charge after it is not an increase.
  for (const [prior, amount, threshold, count] of [
    [2000, 2099, 500, 0], [2000, 2100, 500, 1], [10000, 10099, 100, 0], [10000, 10100, 100, 1],
    [0, 100, 500, 0], [0, 501, 500, 0], [2000, 1900, 100, 0],
  ]) {
    const out = build([{ ...sample, amountMinor: prior }, event('m2', '2026-02-28', { amountMinor: amount })],
      '2026-02-28', { absoluteIncreaseMinor: { USD: threshold } });
    assert.equal(ofType(out, 'price_increase').length, count);
    if (count) assert.equal(ofType(out, 'price_increase')[0].deltaMinor, amount - prior);
  }
  for (const change of [{ currency: 'JPY' }, { cycle: 'yearly' }, { amountMinor: 110000, cycle: 'once' }]) {
    const out = build([sample, event('m2', '2026-02-28', { amountMinor: 110000, ...change })]);
    assert.equal(ofType(out, 'price_increase').length, 0);
  }
});

test('바로 앞 월 청구가 빠졌으면 인상 여부를 추정하지 않는다', () => {
  const out = build([sample, event('missing', '2026-02-15', { amountMinor: null, currency: null }),
    event('later', '2026-02-28', { amountMinor: 20000 })]);
  assert.equal(ofType(out, 'price_increase').length, 0);
});

test('갱신 예고와 인상 고지는 다음 결제액을 갱신하고 현재 고정비는 실제 청구액을 유지한다', () => {
  const receipt = { ...sample, amountMinor: 9000 };
  const increase = renewal({ kind: 'price_increase', amountMinor: 12000 });
  const out = build([receipt, increase], '2026-02-27');
  assert.equal(out.totals[0].monthlyMinor, 9000);
  assert.equal(out.subscriptions[0].nextAmountMinor, 12000);
  assert.equal(ofType(out, 'high_renewal')[0].daysUntil, 1);
  assert.equal(ofType(out, 'price_increase')[0].source, 'price_increase');
  const standalone = build([increase]);
  assert.equal(ofType(standalone, 'price_increase')[0].priorAmountMinor, null);
});

test('영수증 여러 통을 다시 읽어도 같은 인보이스는 이중 청구가 아니다', () => {
  const resend = event('m2', '2026-02-01', { invoiceId: sample.invoiceId });
  const out = build([sample, sample, resend]);
  assert.equal(ofType(out, 'double_charge').length, 0);
  assert.deepEqual(out, build([sample]));
});

test('근접한 두 인보이스의 같은 금액 결제는 한 번 경고하고 고정비를 두 배로 세지 않는다', () => {
  const second = event('m2', '2026-02-01');
  const out = build([second, sample, second]);
  assert.deepEqual(ofType(out, 'double_charge')[0].invoiceIds, ['INV-1', 'INV-m2']);
  assert.equal(out.totals[0].monthlyMinor, sample.amountMinor);
  for (const other of [
    { ...second, occurredOn: '2026-02-02' }, { ...second, amountMinor: 9999 },
    { ...second, cardLast4: '7777' }, { ...second, currency: 'EUR' }, { ...second, invoiceId: null },
    { ...second, kind: 'payment_failed' }, { ...second, kind: 'renewal' },
  ]) assert.equal(ofType(build([sample, other]), 'double_charge').length, 0);
});

test('중복 계정 후보는 현재 살아 있는 식별 계정끼리만 만든다', () => {
  const second = { ...sample, accountKey: 'user-b' };
  const unknown = { ...sample, accountKey: null };
  const out = build([sample, second, unknown]);
  assert.deepEqual(ofType(out, 'duplicate_accounts')[0].accountKeys, ['user-a', 'user-b']);
  const later = build([sample, second], '2026-03-01');
  assert.equal(ofType(out, 'duplicate_accounts')[0].id, ofType(later, 'duplicate_accounts')[0].id);
  const end = event('m9', '2026-02-05', { kind: 'cancellation' });
  const ended = build([sample, second, unknown, end]);
  assert.deepEqual(ofType(ended, 'duplicate_accounts'), []);
  assert.equal(ended.totals[0].monthlyMinor, 20000);
});

test('해지와 전액 환불은 해당 구독을 끝내고 다음 결제 경보에서 제외한다', () => {
  for (const kind of ['cancellation', 'refund']) {
    const end = event('m2', '2026-02-26', { kind, cycle: null, invoiceId: sample.invoiceId });
    const out = build([end, renewal(), sample], '2026-02-27');
    assert.equal(out.subscriptions[0].status, 'ended');
    assert.equal(out.subscriptions[0].nextBillingDate, null);
    assert.deepEqual(out.totals, []);
    assert.deepEqual(ofType(out, 'high_renewal'), []);
    assert.equal(build([sample, end], '2026-02-25').subscriptions[0].status, 'active');
  }
});

test('서로 다른 인보이스의 전액 환불은 현재 구독과 갱신 경보를 유지한다', () => {
  const late = event('refund', '2026-02-25', { kind: 'refund', cycle: null, invoiceId: 'INV-PREV' });
  const expected = build([sample], '2026-02-26');
  assert.equal(expected.subscriptions[0].status, 'active');
  assert.equal(ofType(expected, 'high_renewal').length, 1);
  assert.deepEqual(build([sample, late], '2026-02-26'), expected);
  assert.deepEqual(build([late, sample], '2026-02-26'), expected);

  const previous = event('prior', '2025-12-31', { invoiceId: 'INV-PREV' });
  assert.deepEqual(build([late, sample, previous], '2026-02-26'), expected);
  const currentRefund = { ...late, invoiceId: sample.invoiceId };
  assert.equal(build([currentRefund, sample], '2026-02-26').subscriptions[0].status, 'ended');
});

test('번호 없는 영수증은 금액과 통화가 맞는 청구 한 건에만 환불 번호를 연결한다', () => {
  const legacy = { ...sample, invoiceId: null };
  const refund = event('refund', '2026-02-25', { kind: 'refund', cycle: null, invoiceId: 'INV-LEGACY' });
  assert.equal(build([legacy, refund]).subscriptions[0].status, 'ended');
  assert.equal(build([legacy, { ...refund, currency: 'EUR' }]).subscriptions[0].status, 'active');
  assert.equal(build([legacy, { ...refund, amountMinor: 11000 }]).subscriptions[0].status, 'active');
  const second = { ...legacy, mailId: 'another', occurredOn: '2026-02-01' };
  const unresolved = build([legacy, refund, second, {...refund, mailId:'copy'}]);
  assert.deepEqual(unresolved.subscriptions, build([legacy, second]).subscriptions);
  assert.equal(ofType(unresolved, 'refund_review').length, 1);
  assert.equal(ofType(unresolved, 'refund_review')[0].amountMinor, refund.amountMinor);
  const restarted = { ...legacy, mailId: 'resumed', occurredOn: '2026-02-26' };
  const resent = { ...refund, mailId: 'resent', occurredOn: '2026-02-27' };
  assert.equal(build([legacy, refund, restarted, resent], '2026-02-28').subscriptions[0].status, 'active');
});

test('부분 환불과 일회성 구매 환불은 활성 구독을 바꾸지 않는다', () => {
  const oneOff = event('purchase', '2026-02-01', { cycle: 'once', amountMinor: 500 });
  for (const refund of [
    { partialRefund: true }, { cycle: 'once' }, { invoiceId: oneOff.invoiceId, cycle: null },
  ]) {
    const out = build([sample, oneOff, event('refund', '2026-02-25', { kind: 'refund', ...refund })]);
    assert.equal(out.subscriptions[0].status, 'active');
    assert.equal(out.totals[0].monthlyMinor, 10000);
  }
});

test('같은 날 해지 확인이 우선이고 예전 영수증 재전송은 구독을 되살리지 않는다', () => {
  const end = event('m9', sample.occurredOn, { kind: 'cancellation' });
  const old = { ...sample, mailId: 'copy', occurredOn: '2026-02-01' };
  const out = build([old, sample, end, renewal()]);
  assert.equal(out.subscriptions[0].status, 'ended');
  const reactivated = build([sample, end, old, event('new', '2026-02-02')]);
  assert.equal(reactivated.subscriptions[0].status, 'active');
  assert.equal(ofType(reactivated, 'price_increase').length, 0);
});

test('결제 실패는 영수증과 분리하고 성공적으로 재결제하면 예정일을 되살린다', () => {
  const failed = renewal({ kind: 'payment_failed', amountMinor: 90000 });
  const out = build([sample, failed]);
  assert.equal(out.subscriptions[0].status, 'past_due');
  assert.equal(out.totals[0].monthlyMinor, 10000);
  assert.deepEqual(out.alerts, []);
  const recovered = build([sample, failed, event('retry', '2026-02-01')]);
  assert.equal(recovered.subscriptions[0].status, 'active');
  assert.equal(recovered.subscriptions[0].amountMinor, 10000);
  assert.deepEqual(build([failed]).totals, []);
});

test('무료 체험 종료 후보는 정확히 D-7, D-3, D-1에만 발생한다', () => {
  const trial = renewal({ kind: 'trial_end', amountMinor: 3000, nextBillingDate: '2026-02-12' });
  for (let day = 3; day <= 14; day++) {
    const date = '2026-02-' + String(day).padStart(2, '0');
    const out = build([trial], date);
    const alerts = ofType(out, 'trial_ending');
    assert.equal(alerts.length, [5, 9, 11].includes(day) ? 1 : 0);
    assert.deepEqual(out.totals, []);
    if (alerts.length) assert.equal(alerts[0].daysUntil, 12 - day);
    if (day > 12) assert.equal(out.subscriptions[0].status, 'trial_expired');
  }
  const stopped = build([trial, event('cancel-trial', '2026-02-08', { kind: 'cancellation' })], '2026-02-09');
  assert.deepEqual(ofType(stopped, 'trial_ending'), []);
});

test('고액 갱신은 통화별 기준액과 오늘부터 7일째까지를 포함한다', () => {
  const e = renewal({ nextBillingDate: '2026-02-10' });
  for (const [asOf, count] of [['2026-02-02', 0], ['2026-02-03', 1], ['2026-02-10', 1], ['2026-02-11', 0]]) {
    assert.equal(ofType(build([e], asOf), 'high_renewal').length, count);
  }
  for (const currency of ['USD', 'EUR', 'JPY', 'KRW']) {
    const out = build([{ ...e, currency }], '2026-02-03', { highRenewalMinor: { [currency]: 10000 } });
    assert.equal(ofType(out, 'high_renewal')[0].amountMinor, 10000);
    assert.deepEqual(ofType(build([{ ...e, currency, amountMinor: 9999 }], '2026-02-03',
      { highRenewalMinor: { [currency]: 10000 } }), 'high_renewal'), []);
  }
});

test('review P1-3 / 이중 청구 한 건을 전액 환불해도 같은 주기의 유효 청구가 남으면 구독을 끝내지 않는다', () => {
  const duplicate = event('2', '2026-02-01', { invoiceId: 'INV-2' });
  const refund = event('r2', '2026-02-03', { kind: 'refund', invoiceId: 'INV-2', cycle: null });
  const out = build([sample, duplicate, refund], '2026-02-25');
  assert.equal(out.subscriptions[0].status, 'active');
  assert.equal(out.totals[0].monthlyMinor, 10000);
  assert.equal(ofType(out, 'double_charge').length, 1);
  assert.deepEqual(ofType(out, 'high_renewal').map(a => a.dueDate), ['2026-03-01']);
  // Without an invoice number the refund still meets the latest charge first.
  assert.equal(build([sample, duplicate, { ...refund, invoiceId: null }], '2026-02-25').subscriptions[0].status, 'active');
  // Refunding the remaining charge as well leaves nothing paying for the period.
  const second = event('r1', '2026-02-04', { kind: 'refund', invoiceId: 'INV-1', cycle: null });
  assert.equal(build([sample, duplicate, refund, second], '2026-02-25').subscriptions[0].status, 'ended');
});

test('review P1-3 / 원 청구보다 작은 환불은 「부분」 표시가 없어도 부분 환불이다', () => {
  for (const invoiceId of ['INV-1', null, 'unknown']) {
    const prorated = event('down', '2026-02-10', { kind: 'refund', amountMinor: 3000, invoiceId, cycle: null });
    const out = build([sample, prorated]);
    assert.equal(out.subscriptions[0].status, 'active', String(invoiceId));
    assert.equal(out.totals[0].monthlyMinor, 10000);
  }
  const whole = event('whole', '2026-02-10', { kind: 'refund', amountMinor: 10000, invoiceId: 'INV-1', cycle: null });
  assert.equal(build([sample, whole]).subscriptions[0].status, 'ended');
});

test('review P1-2 / 상품을 가를 수 없는 마켓 영수증끼리는 금액을 비교하거나 다른 구독을 끝내지 않는다', () => {
  const store = { service: 'Google Play', senderDomain: 'google.com', currency: 'KRW', cardLast4: null };
  const pass = event('pass', '2026-02-01', { ...store, amountMinor: 6500, itemKey: 'item-pass' });
  const yt = event('yt', '2026-02-02', { ...store, amountMinor: 14900, itemKey: 'item-yt' });
  const unlabelled = [event('u1', '2026-02-03', { ...store, amountMinor: 3300 }), event('u2', '2026-02-04', { ...store, amountMinor: 9900 })];
  const out = build([pass, yt, ...unlabelled]);
  assert.deepEqual(ofType(out, 'price_increase'), []);
  assert.deepEqual(ofType(out, 'duplicate_accounts'), []);
  // review2 P1-① / The 9,900 receipt opens its own row instead of overwriting the 3,300 one.
  assert.deepEqual(out.subscriptions.map(s => [s.amountMinor, s.status]).sort((a, b) => a[0] - b[0]),
    [[3300, 'active'], [6500, 'active'], [9900, 'active'], [14900, 'active']]);
  assert.equal(out.totals[0].monthlyMinor, 34600);
  assert.equal(build(unlabelled).totals[0].monthlyMinor, 13200);
  // An unlabelled cancellation could mean any of the three plans, so all stay active.
  const vague = event('vague', '2026-02-10', { ...store, kind: 'cancellation', cycle: null });
  assert.deepEqual(build([pass, yt, vague]).subscriptions.map(s => s.status), ['active', 'active']);
  // An unlabelled price notice still informs, without comparing against either plan.
  const notice = event('notice', '2026-02-10', { ...store, kind: 'price_increase', amountMinor: 16900 });
  assert.deepEqual(ofType(build([pass, yt, notice]), 'price_increase').map(a => a.priorAmountMinor), [null]);
  // With one plan left the same cancellation is unambiguous.
  assert.deepEqual(build([pass, vague]).subscriptions.map(s => s.status), ['ended']);
  // A same-price unlabelled receipt renews the plan with that price.
  const renewed = build([pass, yt, event('u3', '2026-03-01', { ...store, amountMinor: 6500 })], '2026-03-02');
  assert.deepEqual(renewed.subscriptions.map(s => [s.itemKey, s.lastEventOn]).sort(),
    [['item-pass', '2026-03-01'], ['item-yt', '2026-02-02']]);
  assert.equal(renewed.totals[0].monthlyMinor, 21400);
});

test('review P2-10 / 라벨 없는 해지는 같은 메일함의 유일한 라벨 계정, 마켓이면 같은 상품에만 붙는다', () => {
  const labelled = { scopeKey: 'scope-1', accountKey: 'account-x' };
  const store = { service: 'Google Play', senderDomain: 'google.com', currency: 'KRW', cardLast4: null, ...labelled };
  const pass = event('pass', '2026-02-01', { ...store, amountMinor: 6500, itemKey: 'item-pass' });
  const yt = event('yt', '2026-02-02', { ...store, amountMinor: 14900, itemKey: 'item-yt' });
  const cancel = event('cancel', '2026-02-10', { ...store, kind: 'cancellation', cycle: null, accountKey: 'scope-1', itemKey: 'item-yt' });
  const out = build([pass, yt, cancel]);
  assert.deepEqual(out.subscriptions.map(s => [s.accountKey, s.itemKey, s.status]),
    [['account-x', 'item-pass', 'active'], ['account-x', 'item-yt', 'ended']]);
  assert.deepEqual(ofType(out, 'duplicate_accounts'), []);
  // Events without scopeKey predate labels and keep their own account.
  const legacy = build([sample, event('end', '2026-02-10', { kind: 'cancellation', accountKey: null })]);
  assert.deepEqual(legacy.subscriptions.map(s => s.status), ['ended', 'active']);
});

const store = { service: 'Google Play', senderDomain: 'google.com', currency: 'KRW', cardLast4: null };

test('review2 P1-① / 상품 줄 없는 마켓 단건 구매는 체험을 유료 구독으로 바꾸지 않는다', () => {
  const free = event('free', '2026-02-01', { ...store, amountMinor: 0 });
  const ending = event('ending', '2026-02-02', { ...store, kind: 'trial_end', amountMinor: 14900, nextBillingDate: '2026-02-15', invoiceId: null });
  const single = event('single', '2026-02-05', { ...store, amountMinor: 3300, cycle: null });
  const out = build([free, ending, single], '2026-02-08');
  assert.deepEqual(out.subscriptions.map(s => [s.status, s.nextBillingDate]), [['trial', '2026-02-15']]);
  assert.deepEqual(ofType(out, 'trial_ending').map(a => a.daysUntil), [7]);
  assert.deepEqual(out.totals, []);
  // A monthly receipt at another price during the trial is another app's plan, in its own row.
  const other = build([free, ending, { ...single, cycle: 'monthly' }], '2026-02-08');
  assert.deepEqual(other.subscriptions.map(s => s.status).sort(), ['active', 'trial']);
  assert.equal(other.totals[0].monthlyMinor, 3300);
  // The quoted price still converts the trial.
  const paid = build([free, ending, event('paid', '2026-02-15', { ...store, amountMinor: 14900, cycle: null })], '2026-02-16');
  assert.deepEqual(paid.subscriptions.map(s => [s.status, s.amountMinor]), [['active', 14900]]);
  // Two unlabelled plans due the same day raise two distinct alerts.
  const due = { ...store, cycle: 'yearly', nextBillingDate: '2026-02-20' };
  const twin = build([event('a', '2026-02-01', { ...due, amountMinor: 120000 }), event('b', '2026-02-02', { ...due, amountMinor: 150000 })], '2026-02-15');
  assert.equal(new Set(ofType(twin, 'high_renewal').map(a => a.id)).size, 2);
});

test('review2 P1-② / 처음 보는 상품의 해지 · 환불 · 결제 실패 · 인상은 같은 계정의 다른 상품에 붙지 않는다', () => {
  const yt = event('yt', '2026-02-01', { ...store, amountMinor: 14900, itemKey: 'item-yt' });
  const duo = { ...store, itemKey: 'item-duo', cycle: null, invoiceId: null };
  for (const other of [
    event('cancel', '2026-02-05', { ...duo, kind: 'cancellation', amountMinor: null, currency: null }),
    event('refund', '2026-02-05', { ...duo, kind: 'refund', amountMinor: 20000 }),
    event('failed', '2026-02-05', { ...duo, kind: 'payment_failed', amountMinor: 20000 }),
    event('notice', '2026-02-05', { ...duo, kind: 'price_increase', amountMinor: 16900 }),
  ]) {
    const out = build([yt, other], '2026-02-10');
    const row = out.subscriptions.find(s => s.itemKey === 'item-yt');
    assert.deepEqual([row.status, row.amountMinor, row.nextAmountMinor], ['active', 14900, 14900], other.kind);
    assert.equal(out.totals[0].monthlyMinor, 14900, other.kind);
    assert.ok(ofType(out, 'price_increase').every(a => a.priorAmountMinor === null && !a.itemKey?.includes('yt')), other.kind);
  }
  // A plan whose receipt named no product may still be the one the message names.
  const bare = event('bare', '2026-02-01', { ...store, amountMinor: 3300 });
  const ended = build([bare, event('cancel', '2026-02-05', { ...duo, kind: 'cancellation', amountMinor: null, currency: null })]);
  assert.deepEqual(ended.subscriptions.map(s => s.status), ['ended']);
});

test('review3 P1 / 상품 줄 없는 마켓 구독의 요금 변경이 결제일에 들어오면 새 행 대신 그 구독을 갱신한다', () => {
  const apple = { service: 'Apple', senderDomain: 'apple.com', currency: 'KRW', cardLast4: null };
  const m1 = event('m1', '2026-01-05', { ...apple, amountMinor: 3300 });
  const m2 = event('m2', '2026-02-05', { ...apple, amountMinor: 4400 });
  const changed = build([m1, m2], '2026-02-10');
  assert.deepEqual(changed.subscriptions.map(s => [s.status, s.amountMinor, s.nextBillingDate]),
    [['active', 4400, '2026-03-05']]);
  assert.equal(changed.totals[0].monthlyMinor, 4400);
  // Store amounts without a product line are still not compared as one price history.
  assert.deepEqual(ofType(changed, 'price_increase'), []);
  // The next month at the new price renews the same row by price.
  const next = build([m1, m2, event('m3', '2026-03-05', { ...apple, amountMinor: 4400 })], '2026-03-10');
  assert.deepEqual(next.subscriptions.map(s => [s.status, s.amountMinor, s.lastEventOn]), [['active', 4400, '2026-03-05']]);
  assert.equal(next.totals[0].monthlyMinor, 4400);
  // Another app a day apart is not due yet and keeps its own row.
  const u2 = event('u2', '2026-01-06', { ...apple, amountMinor: 9900 });
  assert.deepEqual(build([m1, u2], '2026-01-10').subscriptions.map(s => s.amountMinor).sort((a, b) => a - b), [3300, 9900]);
  assert.equal(build([m1, u2], '2026-01-10').totals[0].monthlyMinor, 13200);
  // A plan of another cycle, or two plans due the same day, open a row instead of overwriting one.
  assert.equal(build([m1, { ...m2, cycle: 'yearly', amountMinor: 44000 }], '2026-02-10').subscriptions.length, 2);
  const twin = build([m1, { ...u2, occurredOn: '2026-01-05' }, m2], '2026-02-10');
  assert.deepEqual(twin.subscriptions.map(s => s.amountMinor).sort((a, b) => a - b), [3300, 4400, 9900]);
});

test('an unlinked order refund does not terminate a subscription known only from a renewal notice', () => {
  const notice = {mailId:'notice',service:'Figma',accountKey:'one',kind:'renewal',occurredOn:'2026-12-01',
    nextBillingDate:'2026-12-08',cycle:'monthly',currency:'USD',amountMinor:12000,invoiceId:null};
  const refund = {...notice,mailId:'refund',kind:'refund',occurredOn:'2026-12-02',nextBillingDate:null,
    cycle:null,invoiceId:'INV-ONEOFF'};
  const ledger = buildBillingLedger([notice,refund],{asOf:'2026-12-04'});
  assert.equal(ledger.subscriptions[0].status,'active');
  assert.equal(ledger.totals[0].monthlyMinor,12000);
  assert.equal(ledger.alerts.some(a => a.type === 'high_renewal'),true);
});

test('a receipt without a product renews the remaining marketplace plan after another plan expires', () => {
  const play = (id, day, number, fields) => event(id, day, {
    service: 'Google Play', senderDomain: 'google.com', amountMinor: 1200,
    invoiceId: 'GPA.1234-5678-9012-' + number, ...fields,
  });
  const pass = play('pass', '2026-01-01', '10001', {
    itemKey: 'play-pass', nextBillingDate: '2026-02-01',
  });
  const premium = play('premium', '2026-01-05', '10002', {
    itemKey: 'youtube-premium', nextBillingDate: '2026-02-05',
  });
  const forecast = play('forecast-pass', '2026-01-25', '20001', {
    kind: 'renewal', itemKey: pass.itemKey, nextBillingDate: pass.nextBillingDate,
  });
  const refund = play('refund-pass', '2026-01-28', '20001', {
    kind: 'refund', cycle: null,
  });
  const premiumReceipt = play('premium-feb', '2026-02-05', '20002', { nextBillingDate: '2026-03-05' });
  const passHistory = [pass, forecast, refund];
  const active = build([...passHistory, premium, premiumReceipt], '2026-02-05');
  assert.deepEqual(active.subscriptions.map(s => [s.itemKey, s.status, s.nextBillingDate]), [
    ['play-pass', 'ended', null],
    ['youtube-premium', 'active', '2026-03-05'],
  ]);
  assert.equal(active.totals[0].monthlyMinor, 1200);

  const resend = play('pass-late-receipt', '2026-02-05', '20001');
  assert.deepEqual(build([...passHistory, premium, premiumReceipt, resend], '2026-02-05'), active);

  const finalDay = play('pass-feb', '2026-02-01', '20003', { cycle: null });
  const renewed = build([...passHistory, finalDay], '2026-02-01');
  assert.equal(renewed.subscriptions.length, 1);
  assert.equal(renewed.subscriptions[0].itemKey, 'play-pass');
  assert.equal(renewed.subscriptions[0].nextBillingDate, '2026-03-01');
  assert.equal(renewed.totals[0].monthlyMinor, 1200);
});

test('marketplace refunds preserve the paid invoice owner and reject ambiguous or conflicting quotes', () => {
  const apple = (id, day, fields) => event(id, day, {
    service: 'Apple', senderDomain: 'email.apple.com', amountMinor: 1200, ...fields,
  });
  const cloud = apple('cloud', '2026-01-01', {
    invoiceId: 'APP-1101', itemKey: 'icloud-plus', nextBillingDate: '2026-02-01',
  });
  const music = apple('music', '2026-01-05', {
    invoiceId: 'APP-1102', itemKey: 'apple-music', nextBillingDate: '2026-02-05',
  });
  const quote = apple('cloud-quote', '2026-01-25', {
    kind: 'renewal', invoiceId: 'APP-2201', itemKey: cloud.itemKey, nextBillingDate: cloud.nextBillingDate,
  });
  const refund = apple('refund', '2026-01-28', {
    kind: 'refund', invoiceId: quote.invoiceId, cycle: null,
  });
  const day = '2026-02-03';
  const history = [cloud, music, quote];
  assert.deepEqual(build([...history, { ...refund, itemKey: music.itemKey }], day), build(history, day));

  const sharedQuote = { ...quote, mailId: 'music-quote', itemKey: music.itemKey, nextBillingDate: music.nextBillingDate };
  const bothQuotes = [...history, sharedQuote];
  for (const itemKey of [null, cloud.itemKey]) {
    assert.deepEqual(build([...bothQuotes, { ...refund, itemKey }], day), build(bothQuotes, day));
  }

  const settledInvoice = music.invoiceId;
  const paidOwner = build([cloud, music, { ...quote, invoiceId: settledInvoice }, { ...refund, invoiceId: settledInvoice }], day);
  assert.equal(paidOwner.subscriptions.find(s => s.itemKey === music.itemKey).status, 'ended');
  assert.equal(paidOwner.subscriptions.find(s => s.itemKey === cloud.itemKey).status, 'active');
  assert.equal(paidOwner.totals[0].monthlyMinor, 1200);
});

test('a refund of the quoted renewal respects both its new price and any remaining paid period', () => {
  const paid = event('paid', '2026-01-01', {invoiceId:'INV-A',amountMinor:2000});
  const notice = event('notice', '2026-01-25', {kind:'renewal',invoiceId:'INV-B',amountMinor:2500,nextBillingDate:'2026-02-01'});
  const refund = event('refund', '2026-02-02', {kind:'refund',invoiceId:'INV-B',amountMinor:2500,cycle:null});
  assert.equal(build([paid,notice,refund], '2026-02-02').subscriptions[0].status, 'ended');
  const partial = {...refund,amountMinor:2000};
  assert.equal(build([paid,notice,partial], '2026-02-02').subscriptions[0].status, 'active');
  const early = {...refund,occurredOn:'2026-01-28'};
  const history = [paid,notice,early];
  const remaining = build(history,'2026-01-30');
  assert.equal(remaining.subscriptions[0].status, 'active');
  assert.equal(remaining.subscriptions[0].nextBillingDate, null);
  assert.deepEqual(build(history,'2026-02-01').totals, []);
  const copy = {...notice, mailId:'copy', occurredOn:'2026-01-29'};
  assert.equal(build([...history,copy],'2026-02-02').subscriptions[0].status,'ended');
  const replacement = {...paid, mailId:'replacement', invoiceId:'INV-C', occurredOn:'2026-01-31'};
  assert.equal(build([...history,replacement],'2026-02-02').subscriptions[0].status,'active');
  const renewalDay = {...replacement,occurredOn:'2026-02-01',cycle:null,nextBillingDate:null};
  const renewed = build([...history,renewalDay],'2026-02-02');
  assert.equal(renewed.subscriptions[0].nextBillingDate,'2026-03-01');
  assert.equal(renewed.totals[0].monthlyMinor,2000);
});

test('명시한 기준일과 유효 금액이 필요하고 정수 범위를 벗어난 합계를 보고하지 않는다', () => {
  assert.throws(() => buildBillingLedger([]), /asOf/);
  assert.throws(() => build([], '2026-02-29'), /asOf/);
  assert.throws(() => build([event('x', '2026-02-30')]), /event/);
  assert.throws(() => build([{ ...sample, amountMinor: 1.25 }]), /event/);
  assert.throws(() => build([sample, { ...sample, amountMinor: 1 }]), /Conflicting/);
  assert.throws(() => build([{ ...sample, amountMinor: Number.MAX_SAFE_INTEGER }]), /safe integer/);
  assert.throws(() => build([], '2026-02-28', { highRenewalMinor: { USD: -1 } }), /threshold/);
  assert.throws(() => build([], '2026-02-28', { percentIncrease: NaN }), /percentIncrease/);
});

test('an early unnamed store renewal consumes its due date before matching another app', () => {
  const plan = {service:'Apple', senderDomain:'apple.com', amountMinor:1000};
  const original = event('january', '2026-01-15', {...plan, nextBillingDate:'2026-02-15'});
  const paid = event('february', '2026-02-14', {...plan, amountMinor:1200});
  const otherApp = event('other-app', '2026-02-16', {...plan, amountMinor:1500});
  const first = build([original, paid], '2026-02-14').subscriptions[0];
  assert.deepEqual([first.nextBillingDate, first.nextAmountMinor], ['2026-03-15', 1200]);
  const resend = {...paid, mailId:'february-copy', occurredOn:'2026-02-16'};
  const full = build([otherApp, resend, original, paid]);
  assert.equal(full.subscriptions.length, 2);
  assert.equal(full.totals[0].monthlyMinor, 2700);
});

test('an unnamed store receipt leaves a different forecast invoice and a later cycle intact', () => {
  const plan = {service:'Apple', senderDomain:'apple.com', amountMinor:1000};
  const original = event('january', '2026-01-15', {...plan, nextBillingDate:'2026-02-15'});
  const notice = event('notice', '2026-02-05', {...plan, kind:'renewal', nextBillingDate:'2026-02-15'});
  const early = event('other-invoice', '2026-02-14', plan);
  const earlier = {...early, occurredOn:'2026-02-13'};
  for (const history of [[original, notice, early], [original, earlier]]) {
    const row = build(history, '2026-02-14').subscriptions[0];
    assert.deepEqual([row.nextBillingDate, row.nextAmountMinor], ['2026-02-15', 1000]);
  }
});
