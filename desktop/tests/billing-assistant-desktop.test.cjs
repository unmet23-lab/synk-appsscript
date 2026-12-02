'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {createDesktopBilling} = require('../src/billing-assistant-desktop.cjs');

test('sandbox preload accepts only an opaque change cursor alongside the two parameterless requests', async () => {
  const calls = [];
  let bridge;
  const electron = {
    contextBridge:{exposeInMainWorld(name, value) { if (name === 'synkDesktop') bridge = value; }},
    ipcRenderer:{invoke(...args) { calls.push(args); return Promise.resolve(); }}
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/preload.cjs'), 'utf8'), {
    require(name) { assert.equal(name, 'electron'); return electron; }
  });
  const billing = bridge.billingAssistant;
  assert.deepEqual(Object.keys(billing).sort(), ['checkChanges','importMail','snapshot']);
  const spoof = {authenticated:true, approved:true, accountId:'another-member', filePath:'untrusted.eml'};
  await billing.importMail(spoof);
  await billing.snapshot(spoof);
  const cursor = {session:'00000000-0000-4000-8000-000000000001',revision:3};
  await billing.checkChanges({...cursor,...spoof});
  await billing.checkChanges(spoof);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ['synk:billing-assistant-import'], ['synk:billing-assistant-snapshot'],
    ['synk:billing-assistant-changes',cursor], ['synk:billing-assistant-changes',null]
  ]);
});

test('manual import uses the owner window and defaults to cancel before writing', async t => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'billing-desktop-consent-'));
  const filename = path.join(userData, 'private-file.eml');
  const privateText = 'test-only-private-body-marker';
  fs.writeFileSync(filename, [
    'From: Figma <billing@figma.com>', 'Date: Tue, 1 Dec 2026 12:00:00 +0900',
    'Message-ID: <desktop-test@example.invalid>', 'Subject: Your Figma payment receipt', '',
    'Monthly subscription', 'Amount paid: USD 120.00', 'Invoice number: FIG-501',
    'Next billing date: 2027-01-01', 'https://example.invalid/session?' + privateText
  ].join('\r\n'));
  const dialogWindow = {isDestroyed: () => false};
  let window = null;
  let response;
  let picks = 0;
  let confirmations = 0;
  const billing = createDesktopBilling({
    userData,
    getWindow: () => window,
    getAuthState: () => ({signedIn:true,account:{synk_user_id:'synthetic-member'},sessionGeneration:1}),
    dialog: {
      async showOpenDialog(owner, options) {
        assert.equal(owner, dialogWindow);
        assert.deepEqual(options.properties, ['openFile']);
        assert.deepEqual(options.filters.map(filter => filter.extensions), [['eml']]);
        picks++;
        return {canceled:false,filePaths:[filename]};
      },
      async showMessageBox(owner, options) {
        assert.equal(owner, dialogWindow);
        assert.equal(options.defaultId, options.cancelId);
        assert.equal(options.buttons[options.cancelId], '취소');
        assert.match(options.detail, /Figma/);
        assert.match(options.detail, /figma\.com/);
        assert.match(options.detail, /120/);
        assert.ok(![privateText, filename, 'desktop-test@', 'FIG-501'].some(value => options.detail.includes(value)));
        confirmations++;
        return {response:response ?? options.defaultId};
      }
    }
  });
  t.after(() => {
    try { billing.close(); } finally { fs.rmSync(userData, {recursive:true,force:true,maxRetries:3}); }
  });
  assert.equal((await billing.importMail()).cancelled, true);
  assert.equal(picks, 0);
  window = dialogWindow;
  assert.equal((await billing.importMail()).cancelled, true);
  assert.equal(fs.existsSync(path.join(userData, 'BillingAssistant')), false);
  response = 1;
  assert.deepEqual(await billing.importMail(), {ok:true,inserted:1,duplicates:0,ignored:0});
  assert.equal(picks, 2);
  assert.equal(confirmations, 2);
});
