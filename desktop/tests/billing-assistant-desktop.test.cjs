'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {EventEmitter} = require('node:events');
const {createDesktopBilling} = require('../src/billing-assistant-desktop.cjs');

test('sandbox preload passes the displayed owner, opaque billing session and change cursor to the main process', async () => {
  const calls = [];
  let bridge;
  const electron = {
    contextBridge:{exposeInMainWorld(name, value) { if (name === 'synkDesktop') bridge = value; }},
    ipcRenderer:Object.assign(new EventEmitter(), {invoke(...args) { calls.push(args); return Promise.resolve(); }})
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/preload.cjs'), 'utf8'), {
    require(name) { assert.equal(name, 'electron'); return electron; }
  });
  // 창이 뜨며 첫 계정 열쇠를 한 번 받는다
  assert.deepEqual(calls.splice(0), [['synk:auth-key']]);
  const billing = bridge.billingAssistant;
  assert.deepEqual(Object.keys(billing).sort(), ['checkChanges','importMail','onChanged','revenue','snapshot']);
  await billing.revenue('settings','owner',{auto:true,leadDays:3});
  assert.deepEqual(calls.splice(0),[['synk:billing-assistant-revenue','settings','owner',{auto:true,leadDays:3}]]);
  const spoof = {authenticated:true, approved:true, accountId:'another-member', filePath:'untrusted.eml'};
  await billing.importMail(spoof);
  await billing.snapshot(spoof);
  await billing.snapshot();
  await billing.snapshot('synthetic-user-01',spoof);
  const cursor = {session:'00000000-0000-4000-8000-000000000001',revision:3};
  await billing.importMail(cursor.session,spoof);
  await billing.checkChanges({...cursor,...spoof});
  await billing.checkChanges({...cursor,revision:0,...spoof});
  await billing.checkChanges({...cursor,revision:-1});
  await billing.checkChanges(spoof);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ['synk:billing-assistant-import',null], ['synk:billing-assistant-snapshot',null],
    ['synk:billing-assistant-snapshot',null], ['synk:billing-assistant-snapshot','synthetic-user-01'],
    ['synk:billing-assistant-import',cursor.session],
    ['synk:billing-assistant-changes',cursor], ['synk:billing-assistant-changes',{...cursor,revision:0}],
    ['synk:billing-assistant-changes',null], ['synk:billing-assistant-changes',null]
  ]);
  calls.length = 0;
  const hints = [];
  const observe = (...args) => hints.push(args);
  const first = billing.onChanged(cursor.session, observe);
  const second = billing.onChanged(cursor.session, observe);
  electron.ipcRenderer.emit('synk:billing-assistant-disk', spoof, 'another-session');
  electron.ipcRenderer.emit('synk:billing-assistant-disk', spoof, cursor.session);
  first();
  first();
  electron.ipcRenderer.emit('synk:billing-assistant-disk', spoof, cursor.session);
  second();
  electron.ipcRenderer.emit('synk:billing-assistant-disk', spoof, cursor.session);
  assert.deepEqual(hints,[[],[],[]]);
  assert.deepEqual(calls,[['synk:billing-assistant-watch',cursor.session,true],['synk:billing-assistant-watch',cursor.session,false]]);

  const starts = [], availability = [];
  electron.ipcRenderer.invoke = (_channel, _session, enabled) => enabled
    ? new Promise(resolve => starts.push(resolve)) : Promise.resolve({ok:true});
  const subscribe = id => billing.onChanged(cursor.session,observe,value => availability.push([id,value]));
  subscribe('retired')();
  const close = subscribe('active');
  starts[0]({ok:true});
  await new Promise(setImmediate);
  assert.deepEqual(availability,[]);
  electron.ipcRenderer.emit('synk:billing-assistant-disk',spoof,{session:cursor.session,unavailable:true});
  starts[1]({ok:true});
  await new Promise(setImmediate);
  assert.deepEqual(availability,[['active',false]]);
  close();
  const main = subscribe('main');
  starts[2]({ok:true});
  await new Promise(setImmediate);
  const extra = subscribe('extra');
  await new Promise(setImmediate);
  electron.ipcRenderer.emit('synk:billing-assistant-disk',spoof,{session:'other',unavailable:true});
  electron.ipcRenderer.emit('synk:billing-assistant-disk',spoof,{session:cursor.session,unavailable:true});
  assert.deepEqual(availability.slice(1),[['main',true],['extra',true],['main',false],['extra',false]]);
  main();
  extra();
});

test('automatic reads yield to a writer and recheck the login before retrying', async t => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(),'billing-room-lock-'));
  const owner = 'lock-test-member';
  let signedIn = true;
  const billing = createDesktopBilling({userData,
    getAuthState:() => ({signedIn,account:{synk_user_id:owner},sessionGeneration:1})
  });
  const {cursor} = billing.snapshot();
  const scope = require('node:crypto').createHash('sha256').update(owner).digest('hex');
  const dbPath = path.join(userData,'BillingAssistant',scope,'billing.sqlite');
  const writer = new (require('node:sqlite').DatabaseSync)(dbPath);
  t.after(() => {
    writer.close();
    billing.close();
    fs.rmSync(userData,{recursive:true,force:true,maxRetries:3});
  });

  writer.exec('BEGIN EXCLUSIVE');
  const afterUnlock = billing.checkChanges(cursor);
  await new Promise(setImmediate);
  writer.exec('ROLLBACK');
  assert.deepEqual(await afterUnlock,{ok:true,unchanged:true});

  writer.exec('BEGIN EXCLUSIVE');
  const afterSignout = billing.checkChanges(cursor);
  signedIn = false;
  assert.deepEqual(await afterSignout,{ok:false,code:'SIGN_IN_REQUIRED'});
  writer.exec('ROLLBACK');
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
