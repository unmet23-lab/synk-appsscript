'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {openBillingAssistant} = require('../src/billing-assistant-api.cjs');

function letter(accountId, id, day, subject, text) {
  return {
    accountId, id, from: 'billing@openai.com', receivedAt: day, authenticated: true,
    mailboxId: 'test-mailbox', subject, text
  };
}

const messages = [
  letter('team', 'trial', '2026-10-25', 'Your free trial ends soon',
    'Your free trial ends on November 1, 2026. You will be charged $120.00 monthly.'),
  letter('team', 'first', '2026-11-01', 'Your payment receipt',
    'Monthly subscription\nAmount paid: USD 120.00\nInvoice number: INV-101\nNext billing date: 2026-12-01'),
  letter('studio', 'annual', '2026-11-01', 'Your payment receipt',
    'Annual subscription\nAmount paid: USD 240.00\nInvoice number: INV-301\nNext billing date: 2027-11-01'),
  letter('team', 'upcoming', '2026-11-26', 'Your subscription will renew',
    'Renewal amount: USD 126.00\nNext billing date: 2026-12-01\nMonthly subscription'),
  letter('team', 'second', '2026-12-01', 'Your payment receipt',
    'Monthly subscription\nAmount paid: USD 126.00\nInvoice number: INV-102\nNext billing date: 2027-01-01'),
  letter('team', 'partial', '2026-12-02', 'Your partial refund confirmation',
    'A partial refund has been issued.\nAmount refunded: USD 6.00\nInvoice number: INV-102'),
  letter('studio', 'full', '2026-12-02', 'Your payment has been refunded',
    'We issued a full refund.\nAmount refunded: USD 240.00\nInvoice number: INV-301'),
  letter('team', 'cancel', '2026-12-04', 'Subscription cancellation confirmed',
    'Your subscription has been canceled. No further payments will be taken.')
];

function usingFile(file, action) {
  const api = openBillingAssistant(file);
  try { return action(api); } finally { api.close(); }
}

test('mailbox backfill across restarts reproduces each historical balance and alert', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'billing-backfill-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true, maxRetries: 3}));
  const forward = path.join(dir, 'forward.sqlite');
  const backfill = path.join(dir, 'backfill.sqlite');
  const forged = {...messages[0], id: 'unverified', authenticated: false};
  assert.deepEqual(usingFile(forward, api => api.ingest([...messages, forged])),
    {inserted: 8, duplicates: 0, ignored: 1});

  // The full and partial refunds are collected before either invoice is known.
  for (const message of [...messages].reverse()) {
    assert.deepEqual(usingFile(backfill, api => api.ingest([message])),
      {inserted: 1, duplicates: 0, ignored: 0});
  }
  assert.deepEqual(usingFile(backfill, api => api.ingest([...messages, forged])),
    {inserted: 0, duplicates: 8, ignored: 1});

  function on(day) {
    const forwardResult = usingFile(forward, api => api.snapshot({asOf: day}));
    const backfillResult = usingFile(backfill, api => api.snapshot({asOf: day}));
    assert.deepEqual(backfillResult, forwardResult, day);
    return forwardResult;
  }
  const ofType = (view, type) => view.alerts.filter(a => a.type === type);
  for (const [day, remaining] of [['2026-10-25', 7], ['2026-10-29', 3], ['2026-10-31', 1]]) {
    const trial = on(day);
    assert.deepEqual(ofType(trial, 'trial_ending').map(a => a.daysUntil), [remaining]);
    assert.deepEqual(trial.totals, []);
  }
  assert.deepEqual(ofType(on('2026-10-30'), 'trial_ending'), []);
  const renewal = on('2026-11-26');
  assert.equal(renewal.totals[0].monthlyMinor, 14000);
  assert.equal(renewal.totals[0].yearlyMinor, 168000);
  assert.equal(ofType(renewal, 'duplicate_accounts').length, 1);
  assert.deepEqual(ofType(renewal, 'high_renewal').map(a => [a.daysUntil, a.amountMinor]), [[5, 12600]]);

  const paid = on('2026-12-01');
  assert.equal(paid.totals[0].monthlyMinor, 14600);
  assert.deepEqual(ofType(paid, 'price_increase').map(a => a.deltaMinor), [600]);
  const refunded = on('2026-12-02');
  assert.deepEqual(refunded.subscriptions.map(s => s.status).sort(), ['active', 'ended']);
  assert.equal(refunded.totals[0].monthlyMinor, 12600);
  assert.deepEqual(ofType(refunded, 'duplicate_accounts'), []);

  const closed = on('2026-12-04');
  assert.deepEqual(closed.subscriptions.map(s => s.status), ['ended', 'ended']);
  assert.deepEqual(closed.totals, []);
  assert.deepEqual(ofType(closed, 'high_renewal'), []);
});
