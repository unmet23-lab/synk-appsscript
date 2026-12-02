'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {parseBillingMail, parseManualCandidate} = require('../src/billing-assistant-parser.cjs');

const html = '<p>Monthly subscription</p><table><tr><th>Amount paid</th><td>USD 18.50</td></tr></table><p>Invoice number: F-203</p>';
const mail = {id:'alternative-203',authenticated:true,receivedAt:'2026-12-03',
  from:'billing@figma.com',subject:'Your payment receipt'};

function wire(subject, plain, rich) {
  return Buffer.from([
    'From: ' + mail.from, 'To: qa@example.invalid', 'Subject: ' + subject,
    'Date: Thu, 3 Dec 2026 09:00:00 +0900', 'Message-ID: <alternative-203@example.invalid>',
    'MIME-Version: 1.0', 'Content-Type: multipart/alternative; boundary="parts"', '',
    '--parts', 'Content-Type: text/plain; charset=UTF-8', '', plain,
    '--parts', 'Content-Type: text/html; charset=UTF-8', '', rich, '--parts--', ''
  ].join('\r\n'));
}

// Exercise the mailbox adapter and locally selected .eml entry points with the same content.
for (const [name, plain, subject, amount] of [
  ['html-only notice in English', 'This message is available in HTML format only.', mail.subject, 1850],
  ['Korean web-view link', '웹에서 메일 보기\nhttps://example.invalid/view/203', mail.subject, 1850],
  ['use the substantive plain receipt', 'View this email in your browser.\nMonthly subscription\nAmount paid: USD 9.00', mail.subject, 900],
  ['promotion with a web-view link', 'View this email in your browser.', 'Newsletter: sample receipt', null]
]) {
  test('mail / ' + (amount === null ? 'excluded' : 'receipt') + ' / ' + name, () => {
    const raw = wire(subject, plain, html);
    const events = [
      parseBillingMail({...mail, subject, text:plain, html}),
      parseBillingMail({...mail, raw}),
      parseManualCandidate(raw)
    ];
    for (const event of events) {
      if (amount === null) assert.equal(event, null);
      else {
        assert.equal(event.kind, 'receipt');
        assert.equal(event.currency, 'USD');
        assert.equal(event.amountMinor, amount);
        assert.equal(event.cycle, 'monthly');
        if (amount === 1850) assert.equal(event.invoiceId, 'F-203');
      }
    }
  });
}
