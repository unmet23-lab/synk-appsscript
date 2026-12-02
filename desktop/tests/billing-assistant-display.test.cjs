'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {createLocalBilling} = require('../src/billing-assistant-local.cjs');

class Element extends EventTarget {
  constructor(tag, ownerDocument) {
    super();
    this.tag = tag;
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.attributes = new Map();
  }
  setAttribute(name, value) { this.attributes.set(name, value); }
  hasAttribute(name) { return this.attributes.has(name); }
  removeAttribute(name) { this.attributes.delete(name); }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.append(child); }
  replaceChildren(...children) { this.children = children; }
  get firstChild() { return this.children[0]; }
}

function eml(from, id, date, subject, body) {
  return ['From: ' + from, 'To: billing@example.invalid', 'Message-ID: <' + id + '@test.invalid>',
    'Date: ' + date, 'Subject: ' + subject, 'Content-Type: text/plain; charset=utf-8', '', ...body].join('\r\n');
}

test('the room shows a locally elapsed date and the next charge separately from the recorded price', async t => {
  t.mock.timers.enable({apis:['Date'], now:new Date(2026, 11, 3, 0, 30)});
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-billing-display-'));
  const selected = path.join(directory, 'selected.eml');
  const local = createLocalBilling({
    root:path.join(directory, 'ledger'),
    current:() => ({synk_user_id:'test-member', sessionGeneration:1}),
    pick:() => selected,
    confirm:() => true,
  });
  t.after(() => {
    local.close();
    fs.rmSync(directory, {recursive:true, force:true});
  });

  const mails = [
    eml('billing@notion.so', 'notion-paid', 'Mon, 02 Nov 2026 09:00:00 +0900', 'Your Notion receipt',
      ['Monthly subscription', 'Amount paid: USD 12.00', 'Next billing date: 2026-12-02', 'Invoice number: NOT-1201']),
    eml('billing@figma.com', 'figma-paid', 'Tue, 03 Nov 2026 09:00:00 +0900', 'Your Figma payment receipt',
      ['Monthly subscription', 'Amount paid: USD 20.00', 'Next billing date: 2026-12-03', 'Invoice number: FIG-1202']),
    eml('billing@figma.com', 'figma-renew', 'Mon, 30 Nov 2026 09:00:00 +0900', 'Upcoming Figma renewal',
      ['Monthly subscription', 'Renewal amount: EUR 25.00', 'Next billing date: 2026-12-03', 'Invoice number: FIG-1203']),
  ];
  for (const mail of mails) {
    fs.writeFileSync(selected, mail);
    assert.equal((await local.importMail()).inserted, 1);
  }
  const result = local.snapshot();
  assert.equal(result.ok, true);
  assert.deepEqual(result.alerts, []);
  const figma = result.subscriptions.find(subscription => subscription.service === 'Figma');
  assert.deepEqual([figma.amountMinor, figma.currency, figma.nextAmountMinor, figma.nextCurrency],
    [2000, 'USD', 2500, 'EUR']);
  assert.deepEqual(result.totals.map(total => [total.currency, total.monthlyMinor]), [['USD', 3200]]);

  const doc = {createElement: tag => new Element(tag, doc)};
  const host = doc.createElement('section');
  const {mountBillingAssistant} = await import('../renderer/billing-assistant-view.mjs');
  const view = mountBillingAssistant(host, local);
  t.after(() => view.dispose());
  await view.show('test-member');

  const details = host.children.find(element => element.className === 'billing-details');
  const rows = details.children.at(-1).children.map(child => child.textContent);
  const previous = rows.find(row => row.startsWith('Notion'));
  const next = rows.find(row => row.startsWith('Figma'));
  const money = (currency, amount) => new Intl.NumberFormat('ko-KR', {style:'currency', currency}).format(amount);
  await t.test('past date', () => {
    assert.match(previous, /지난 결제 예정일 2026-12-02/);
    assert.doesNotMatch(previous, /다음 결제일|예정 금액/);
  });
  await t.test('next quote uses its own currency', () => {
    assert.match(next, /다음 결제일 2026-12-03/);
    assert.ok(next.includes('기록된 요금 ' + money('USD', 20)), next);
    assert.ok(next.includes('예정 금액 ' + money('EUR', 25)), next);
  });
});
