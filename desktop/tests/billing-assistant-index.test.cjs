'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {buildBillingLedger} = require('../src/billing-assistant-ledger.cjs');

test('an unlabelled marketplace notice follows only the unique account for that mailbox and product', () => {
  function event(day, accountKey, kind, extra = {}) {
    const mailId = accountKey + '-' + day;
    return {mailId, scopeKey: 'box', accountKey, service: 'Apple', itemKey: 'music', kind,
      occurredOn: '2026-12-' + day, currency: 'USD', amountMinor: 900, cycle: 'monthly',
      invoiceId: kind === 'receipt' ? 'invoice-' + mailId : null, ...extra};
  }
  const events = [
    event('01', 'primary', 'receipt'),
    event('02', 'secondary', 'receipt', {cycle: 'once'}),
    event('03', 'other-mailbox', 'receipt', {scopeKey: 'elsewhere'}),
    event('04', 'box', 'renewal', {nextBillingDate: '2027-01-05'}),
    event('05', 'secondary', 'receipt'),
    event('06', 'secondary', 'cancellation'),
    event('07', 'box', 'cancellation')
  ];

  // A one-off purchase has no subscription status and cannot claim the reminder.
  const first = buildBillingLedger(events, {asOf: '2026-12-04'}).subscriptions;
  assert.deepEqual(first.map(r => r.accountKey), ['other-mailbox', 'primary']);
  assert.equal(first.find(r => r.accountKey === 'primary').nextBillingDate, '2027-01-05');

  // The later cancellation could be a resend from the ended account. The active
  // account and a matching product in a different mailbox must both survive.
  const last = buildBillingLedger(events, {asOf: '2026-12-07'}).subscriptions;
  assert.deepEqual(last.map(r => [r.accountKey, r.status]), [
    ['box', 'ended'], ['other-mailbox', 'active'], ['primary', 'active'], ['secondary', 'ended']
  ]);
});
