'use strict';
// Run the actual desktop URI handlers using a controllable Electron window. The Rust test
// also invokes this file as a separate receiver process with a real, live engine request.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { randomBytes } = require('node:crypto');
const desktop = path.resolve(__dirname, '../../../desktop/src');
const { solioTopic } = require(path.join(desktop, 'solio-launch.cjs'));
const source = fs.readFileSync(path.join(desktop, 'main.cjs'), 'utf8').replace(/\r\n/g, '\n');
function part(start, end) {
  const from = source.indexOf(start), to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, start);
  return source.slice(from, to);
}
function receiver(appData) {
  const screen = { visible: false, minimized: false, dead: false, loading: false, crashed: false, trusted: true };
  const calls = [];
  const webContents = {
    isLoading: () => screen.loading, isCrashed: () => screen.crashed, getOSProcessId: () => screen.crashed ? 0 : 10,
    getURL: () => screen.trusted ? 'solio' : 'other',
    send: (channel, action) => { if (screen.throwOnSend) throw Error('closed'); calls.push([channel, { ...action }]); },
  };
  const context = vm.createContext({
    app: { getPath: () => appData }, fs, path, solioTopic, entry: 'solio', trustedEntry: value => value === 'solio',
    runtime: { clientId: 'platform' }, window: {
      isDestroyed: () => screen.dead, isVisible: () => screen.visible, isMinimized: () => screen.minimized, webContents,
    }, startupGate: null, quittingRequested: false, pendingDesktopAction: null, smoke: false, requestPlatformWindow() {},
  });
  vm.runInContext(part('let solioAsk=null;', 'function solioBackupWindow') + part('function deliverSolioScreens()', '\n}'+ '\n// 숨은 길') + '\n}', context);
  return { context, screen, calls, receive: url => context.receiveSolioTopic(['Solio.exe', '--', url]), show: () => context.deliverSolioScreens() };
}
function request(appData, topic) {
  const id = randomBytes(16).toString('hex');
  const pending = path.join(appData, 'SynkWorkBackup', `screen-${topic}-${id}.pending`);
  fs.mkdirSync(pending);
  return { pending, ack: path.join(pending, 'ack'), url: `synk-solio:backup?topic=${topic}&ack=${id}` };
}
function testRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swb-screen-'));
  fs.mkdirSync(path.join(root, 'SynkWorkBackup'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
if (process.argv[2] === '--receive') {
  const [, , , appData, url] = process.argv;
  const app = receiver(appData);
  assert.ok(app.receive(url));
  app.screen.visible = true;
  app.show();
  assert.equal(app.calls.length, 1);
} else {
  const test = require('node:test');
  test('a visible, loaded Solio main window acknowledges each actual click once in order', t => {
    const root = testRoot(t), app = receiver(root);
    const a = request(root, 'restore'), b = request(root, 'status');
    assert.ok(app.receive(a.url));
    assert.ok(app.receive(a.url)); // duplicate delivery of the same URI
    assert.ok(app.receive(b.url));
    for (const patch of [{ visible: false }, { visible: true, minimized: true }, { minimized: false, loading: true },
      { loading: false, trusted: false }, { trusted: true, crashed: true }, { crashed: false, dead: true }]) {
      Object.assign(app.screen, patch); app.show();
      assert.equal(fs.existsSync(a.ack), false);
      assert.deepEqual(app.calls, []);
    }
    app.screen.dead = false; app.show(); app.show();
    assert.ok(fs.existsSync(a.ack) && fs.existsSync(b.ack));
    assert.deepEqual(app.calls, ['restore', 'status'].map(topic => ['synk:desktop-action', { type: 'open-backup', topic }]));
  });
  test('expiry, a closed receiver, another topic and an invalid token cannot acknowledge this click', t => {
    const root = testRoot(t), app = receiver(root);
    for (let i = 0; i < 64; i++) {
      const r = request(root, 'restore');
      assert.ok(app.receive(r.url.replace('restore', 'move')));
      assert.equal(app.receive(r.url.replace('&ack=', '&other=')), false);
      assert.equal(app.receive(r.url + '0'), false);
      assert.equal(app.receive(r.url + '/../'), false);
      assert.ok(app.receive(r.url));
      fs.rmdirSync(r.pending);
      app.screen.visible = true; app.show();
      assert.equal(fs.existsSync(r.ack), false);
    }
    const r = request(root, 'devices');
    assert.ok(app.receive(r.url));
    app.screen.throwOnSend = true; app.show();
    assert.equal(fs.existsSync(r.ack), false);
    assert.deepEqual(app.calls, []);
    assert.ok(app.receive('synk-solio:backup?topic=space'));
    assert.equal(app.context.pendingDesktopAction.topic, 'space');
  });
}
