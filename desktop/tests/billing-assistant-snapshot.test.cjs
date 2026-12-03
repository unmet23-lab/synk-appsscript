'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {openBillingAssistant, buildBillingLedger} = require('../src/billing-assistant-api.cjs');
const {openBillingStore} = require('../src/billing-assistant-store.cjs');

function database(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-snapshot-'));
  const file = path.join(dir, 'billing.sqlite');
  const api = openBillingAssistant(file);
  t.after(() => {
    api.close();
    fs.rmSync(dir, {recursive: true, force: true, maxRetries: 3});
  });
  return {api, file};
}

const options = {asOf: '2026-12-01'};
const receipt = {
  id: 'test-receipt', receivedAt: '2026-11-10', accountId: 'test-account',
  authenticated: true, from: 'billing@figma.com', subject: 'Your payment receipt',
  text: 'Monthly subscription\nAmount paid: USD 120.00\nNext billing date: 2026-12-05\nInvoice number: FIG-100'
};
const cancellation = {
  ...receipt, id: 'test-cancel', receivedAt: '2026-12-01',
  subject: 'Subscription cancellation confirmed', text: 'Your subscription has been canceled.'
};

test('repeat snapshots isolate returned values and mutable threshold options', t => {
  const {api} = database(t);
  api.ingest([receipt]);
  const mutable = {...options, highRenewalMinor: {USD: 10000}};
  const first = api.snapshot(mutable);
  assert.equal(first.alerts[0].type, 'high_renewal');
  first.subscriptions[0].status = 'changed by caller';
  first.totals[0].byService.length = 0;
  first.alerts.length = 0;

  const next = api.snapshot(mutable);
  assert.equal(next.subscriptions[0].status, 'active');
  assert.equal(next.totals[0].byService.length, 1);
  assert.equal(next.alerts.length, 1);
  mutable.highRenewalMinor.USD = 15000;
  assert.deepEqual(api.snapshot(mutable).alerts, []);
  mutable.highRenewalMinor.USD = 0;
  assert.throws(() => api.snapshot(mutable), /Invalid currency threshold/);
  assert.equal(api.snapshot(options).alerts.length, 1);
  assert.equal(api.snapshot({asOf:'2026-11-09'}).subscriptions.length, 0);
});

test('local writes invalidate a previous snapshot only after the batch commits', t => {
  const {api} = database(t);
  assert.deepEqual(api.snapshot(options).subscriptions, []);
  api.ingest([receipt]);
  const active = api.snapshot(options);
  assert.equal(active.subscriptions[0].status, 'active');
  assert.deepEqual(api.ingest([receipt]), {inserted:0, duplicates:1, ignored:0});
  const conflicting = {...receipt, text:receipt.text.replace('120.00', '121.00')};
  assert.throws(() => api.ingest([cancellation, conflicting]), /Conflicting metadata/);
  assert.deepEqual(api.snapshot(options), active);
  api.ingest([cancellation]);
  assert.equal(api.snapshot(options).subscriptions[0].status, 'ended');
});

test('another process can change a cached snapshot without reopening the reader', t => {
  const {api, file} = database(t);
  api.ingest([receipt]);
  assert.equal(api.snapshot(options).subscriptions[0].status, 'active');
  const moduleFile = require.resolve('../src/billing-assistant-api.cjs');
  const writer = 'const api=require(process.argv[1]).openBillingAssistant(process.argv[2]);' +
    'try {api.ingest([JSON.parse(process.argv[3])]);} finally {api.close();}';
  execFileSync(process.execPath, ['-e', writer, moduleFile, file, JSON.stringify(cancellation)], {windowsHide:true});
  const current = api.snapshot(options);
  assert.equal(current.subscriptions[0].status, 'ended');
  assert.deepEqual(current.alerts, []);
  assert.deepEqual(current.totals, []);
});

test('a warm reader sees commits from other writers before and after its own append', t => {
  const {api, file} = database(t);
  const firstWriter = openBillingAssistant(file), secondWriter = openBillingAssistant(file);
  try {
    api.ingest([receipt]);
    assert.equal(api.snapshot(options).subscriptions[0].status, 'active');
    firstWriter.ingest([{...receipt, id:'first-other', accountId:'first-account'}]);
    api.ingest([cancellation]);
    secondWriter.ingest([{...receipt, id:'second-other', accountId:'second-account'}]);

    const report = api.snapshot(options);
    assert.deepEqual(report.subscriptions.map(row => row.status).sort(), ['active', 'active', 'ended']);
    assert.equal(report.totals[0].monthlyMinor, 24000);
    assert.deepEqual(report, firstWriter.snapshot(options));
    assert.deepEqual(report, secondWriter.snapshot(options));
  } finally {
    firstWriter.close();
    secondWriter.close();
  }
});

test('closed handle cannot serve a previous snapshot', t => {
  const {file} = database(t);
  const reader = openBillingAssistant(file);
  reader.snapshot(options);
  reader.close();
  assert.throws(() => reader.snapshot(options));
});

test('SQLite replay matches public replay at each cutoff and detects damage beyond the cutoff', t => {
  const {api,file} = database(t);
  const sameDay = {...receipt,id:'last',receivedAt:cancellation.receivedAt,
    text:receipt.text.replace('FIG-100','FIG-101')};
  api.ingest([cancellation, sameDay, receipt]);
  const store = openBillingStore(file);
  let events;
  try { events = store.readEvents(); } finally { store.close(); }
  for (const asOf of ['2026-11-01','2026-11-30','2026-12-01']) {
    const opts = {asOf};
    assert.deepEqual(api.snapshot(opts), buildBillingLedger([...events].reverse(),opts));
  }
  const earlier = {asOf:'2026-11-01'};
  assert.deepEqual(api.snapshot(earlier).subscriptions, []);
  const future = events.find(e => e.kind === 'cancellation');
  const writer = new DatabaseSync(file);
  try {
    writer.prepare('UPDATE events SET metadata = ? WHERE mail_id = ?')
      .run(JSON.stringify({...future, currency:'INVALID'}), future.mailId);
  } finally { writer.close(); }
  assert.throws(() => api.snapshot(earlier), /Damaged billing metadata/);
  const recovered = new DatabaseSync(file);
  try {
    const update = recovered.prepare('UPDATE events SET metadata = ? WHERE mail_id = ?');
    update.run(JSON.stringify({...future, mailId:'f'.repeat(64)}), future.mailId);
    assert.throws(() => api.snapshot(earlier), /Damaged billing mail ID/);
    update.run(JSON.stringify(future), future.mailId);
    assert.deepEqual(api.snapshot(earlier).subscriptions, []);
  } finally { recovered.close(); }
});

test('a changed service is replayed with its full history and combined with unchanged services', t => {
  const {api, file} = database(t);
  const store = openBillingStore(file), writer = new DatabaseSync(file);
  try {
    const mail = (id, domain, amount) => ({...receipt, id, from:'billing@' + domain,
      text:'Annual subscription\nAmount paid: USD ' + amount + '\nNext billing date: 2027-11-10'});
    api.ingest([mail('f', 'figma.com', '0.07'), mail('n', 'notion.so', '0.07'), mail('o', 'openai.com', '95.00')]);
    function check(opts = options) {
      const expected = buildBillingLedger(store.readEvents(), opts);
      assert.deepEqual(api.snapshot(opts), expected);
      return expected;
    }
    assert.equal(check().subscriptions.length, 3);
    const update = writer.prepare('UPDATE events SET metadata = ? WHERE mail_id = ?');
    const figma = store.readEvents().find(event => event.service === 'Figma');
    // The same primary key can move from one service to another after a correction.
    update.run(JSON.stringify({...figma, service:'Notion'}), figma.mailId);
    check();
    update.run(JSON.stringify(figma), figma.mailId);
    writer.prepare('DELETE FROM events WHERE mail_id = ?').run(store.readEvents().find(e => e.service === 'OpenAI').mailId);
    const tiny = check();
    assert.equal(tiny.totals[0].monthlyMinor, 1); // round once across both seven-cent annual subscriptions
    assert.deepEqual(tiny.totals[0].byService.map(row => row.monthlyMinor), [1, 1]);
    assert.deepEqual(api.ingest([cancellation]), {inserted:1, duplicates:0, ignored:0});
    check();
    check({asOf:'2026-11-10', highRenewalMinor:{USD:1}});
    check({asOf:'2027-11-09', highRenewalMinor:{USD:1}});
    check();
  } finally { writer.close(); store.close(); }
});
