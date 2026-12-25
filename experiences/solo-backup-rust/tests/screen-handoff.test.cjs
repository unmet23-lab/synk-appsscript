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
function receiver(appData, actualWindow = null, entry = 'solio', fileSystem = fs, overrides = {}) {
  const screen = { visible: false, minimized: false, dead: false, loading: false, crashed: false, trusted: true, opacity: 1 };
  const calls = [];
  const webContents = {
    isDestroyed: () => screen.dead, isLoading: () => screen.loading,
    isCrashed: () => screen.crashed, getOSProcessId: () => screen.crashed ? 0 : 10,
    getURL: () => screen.trusted ? 'solio' : 'other',
    send(channel, action) { if (screen.throwOnSend) throw Error('closed'); calls.push([channel, { ...action }]); }
  };
  const window = actualWindow || {
    isDestroyed: () => screen.dead, isVisible: () => screen.visible, isMinimized: () => screen.minimized, webContents,
    getNativeWindowHandle: () => Buffer.from([0x12, 0x34, 0, 0, 0, 0, 0, 0]),
    setOpacity(value) { screen.opacity = value; }, getOpacity: () => screen.opacity,
    setSkipTaskbar(value) { screen.skipTaskbar = value; },
    showInactive() { screen.visible = true; }, show() { screen.visible = true; },
    hide() { screen.visible = false; }, minimize() { screen.minimized = true; },
    restore() { screen.minimized = false; screen.visible = true; }, focus() {}
  };
  const context = vm.createContext({
    app: { getPath: () => appData }, fs: fileSystem, path, solioTopic, entry, trustedEntry: value => value === entry,
    runtime: { clientId: 'platform' }, window, creatingWindow: false, startupGate: null, platformUpdate: null, quittingRequested: false, pendingDesktopAction: null,
    smoke: false, startupAllowed: true, mainInitialized: true, mainWindowReady: true, process, Buffer,
    setTimeout, clearTimeout, setInterval, clearInterval, createWindow() { throw Error('unexpected second window'); },
    requestPlatformWindow() { window.showInactive(); }, ...overrides,
  });
  vm.runInContext(part('let solioAsk=null;', 'function solioBackupWindow') + part('function deliverSolioScreens()', '\n}' + '\n// 숨은 길') + '\n}', context);
  return { context, screen, calls, receive: url => context.receiveSolioTopic(['Solio.exe', '--', url]), show: () => context.deliverSolioScreens() };
}
function request(appData, topic) {
  const id = randomBytes(16).toString('hex');
  const pending = path.join(appData, 'SynkWorkBackup', `screen2-${topic}-${id}.pending`);
  fs.mkdirSync(pending);
  const receiverFile = pending.replace(/\.pending$/, '.receiver');
  fs.writeFileSync(receiverFile, '', { flag: 'wx' });
  fs.writeFileSync(path.join(pending, 'owner'), '');
  fs.writeFileSync(path.join(pending, 'open'), '');
  return { pending, receiverFile, url: `synk-solio:backup?topic=${topic}&ack=${id}` };
}
function testRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swb-screen-'));
  fs.mkdirSync(path.join(root, 'SynkWorkBackup'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
// The Rust parent observes the HWND independently. Publish marker contents in
// one rename so it cannot read a half-written HWND or an incomplete receipt.
function fixtureMarker(dir, name, value = '') {
  const target = path.join(dir, name);
  fs.writeFileSync(target + '.writing', String(value));
  fs.renameSync(target + '.writing', target);
}
function nativeHandle(window) {
  const bytes = window.getNativeWindowHandle();
  return (bytes.length === 8 ? bytes.readBigUInt64LE() : BigInt(bytes.readUInt32LE())).toString();
}
function isolateElectron(app, dir) {
  const userData = fs.mkdtempSync(path.join(dir, 'chromium-'));
  app.setPath('appData', dir);
  app.setPath('userData', userData);
  app.setPath('sessionData', userData);
  app.setAppLogsPath(userData);
  app.disableHardwareAcceleration();
  return userData;
}
async function captureFixture(window, file) {
  if (!process.env.SWB_SCREEN_EVIDENCE) return;
  const end = Date.now() + 5000;
  for (;;) {
    try {
      const shot = await window.webContents.capturePage();
      if (shot.isEmpty()) throw Error('empty capture');
      fs.writeFileSync(path.join(process.env.SWB_SCREEN_EVIDENCE, file), shot.toPNG());
      return;
    } catch (error) {
      if (Date.now() >= end) throw error;
      await require('node:timers/promises').setTimeout(100);
    }
  }
}
// Provides a separately observable fallback window for the Boolean returned by
// the production Rust handoff. Its parent keeps this process alive across resume.
async function emergencyFixture(dir) {
  const { app, BrowserWindow } = require('electron');
  isolateElectron(app, dir);
  await app.whenReady();
  const window = new BrowserWindow({ width: 240, height: 120, show: false, skipTaskbar: true });
  await window.loadURL('data:text/html;charset=utf-8,<title>Emergency backup fixture</title><main>Emergency backup</main>');
  fixtureMarker(dir, 'fallback-hwnd', nativeHandle(window));
  const { setTimeout: delay } = require('node:timers/promises');
  const until = Date.now() + 90000;
  while (Date.now() < until && !fs.existsSync(path.join(dir, 'finish-fallback'))) {
    if (!window.isVisible() && fs.existsSync(path.join(dir, 'show-fallback'))) {
      window.showInactive();
      await captureFixture(window, 'fallback-fixture.png');
      fixtureMarker(dir, 'fallback-shown');
    }
    await delay(10);
  }
  window.destroy(); app.quit();
}
// The parent first sees at-boundary, then suspends this exact Electron process
// and sets continue. Nothing here can execute again until NtResumeProcess.
function stopAtBoundary(dir) {
  fixtureMarker(dir, 'at-boundary');
  const sleep = new Int32Array(new SharedArrayBuffer(4));
  const limit = Date.now() + 15000;
  while (!fs.existsSync(path.join(dir, 'continue'))) {
    if (Date.now() >= limit) throw Error('fixture parent did not release the boundary');
    Atomics.wait(sleep, 0, 0, 5);
  }
}
async function waitFor(predicate, what, ms = 8000) {
  const end = Date.now() + ms;
  while (!predicate()) {
    if (Date.now() >= end) throw Error('timed out waiting for ' + what);
    await require('node:timers/promises').setTimeout(10);
  }
}
async function raceFixture(dir, mode) {
  const { app, BrowserWindow, ipcMain } = require('electron');
  const userData = isolateElectron(app, dir);
  const preload = path.join(userData, 'observation.cjs');
  // The barrier uses the same destination and IPC channel as the real action.
  fs.writeFileSync(preload, `const { ipcRenderer } = require('electron');
ipcRenderer.on('synk:desktop-action', (_event, value) => {
  if (value.type === 'open-backup') document.body.textContent = 'Backup: ' + value.topic;
  ipcRenderer.send('observed-screen-action', value);
});`);
  await app.whenReady();
  const window = new BrowserWindow({ width: 240, height: 120, show: false, skipTaskbar: true,
    webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true } });
  const entry = 'data:text/html;charset=utf-8,' + encodeURIComponent('<title>Solio screen fixture</title><body>Solio</body>');
  const cold = mode === '--cold-receive' || mode === '--pause-cold-before-ready';
  async function loadWindow() {
    await window.loadURL(entry);
    if (window.webContents.isLoading()) await require('node:events').once(window.webContents, 'did-stop-loading');
  }
  const actions = [];
  let barrierPassed;
  function rendererBarrier() {
    return new Promise(resolve => {
      barrierPassed = resolve;
      originalSend('synk:desktop-action', { type: 'test-barrier' });
    });
  }
  ipcMain.on('observed-screen-action', (event, value) => {
    assert.equal(event.sender, window.webContents);
    if (value.type === 'test-barrier') barrierPassed();
    else actions.push(value);
  });
  const files = Object.create(fs);
  const originalSend = window.webContents.send.bind(window.webContents);
  let paused = false;
  function boundary() {
    if (!paused) { paused = true; stopAtBoundary(dir); }
  }
  files.writeFileSync = (file, value, options) => {
    const name = typeof file === 'string' ? path.basename(file) : '';
    const acceptance = name === 'accepted' && options?.flag === 'wx';
    if (mode === '--failed-refusal-next' && name === 'failed') {
      fixtureMarker(dir, 'refusal-denied');
      throw Object.assign(Error('fixture denies the refusal receipt'), { code: 'EACCES' });
    }
    if (acceptance && mode.endsWith('before-owner')) boundary();
    fs.writeFileSync(file, value, options);
    if (acceptance && (mode === '--pause-after-owner' || mode === '--die-after-owner')) boundary();
  };
  let attemptedDispatches = 0;
  window.webContents.send = (channel, value) => {
    if (value.type === 'open-backup') attemptedDispatches++;
    if ((mode === '--failed-send-reopen' || mode === '--failed-refusal-next') && value.type === 'open-backup' && value.topic === 'restore') {
      const pending = fs.readdirSync(path.join(dir, 'SynkWorkBackup')).find(name => name.endsWith('.pending'));
      assert.ok(pending && fs.existsSync(path.join(dir, 'SynkWorkBackup', pending, 'shown')));
      fixtureMarker(dir, 'send-failed-after-shown');
      throw Error('fixture disconnected immediately before IPC');
    }
    originalSend(channel, value);
    if (mode === '--pause-after-dispatch' && channel === 'synk:desktop-action' && value.type === 'open-backup') boundary();
  };
  const handlers = receiver(dir, window, entry, files, {
    startupAllowed: mode !== '--close-before-show', mainWindowReady: !cold && mode !== '--close-before-show',
    app, isPlatform: true, startupHandoff: null, platformTray: { isActive: () => false },
    autostartHidden: false, arrivalShow: null, quietQuit: false, showKeptFailure: () => false,
  });
  if (mode === '--pause-cold-before-ready') {
    app.once('before-quit', () => fixtureMarker(dir, 'cold-quit.json',
      JSON.stringify({ quiet: handlers.context.quietQuit, attemptedDispatches })));
  }
  window.on('show', handlers.show); window.on('restore', handlers.show);
  window.webContents.on('did-stop-loading', handlers.show);
  if (!cold) {
    await loadWindow();
    if (mode === '--pause-visible-before-owner') window.showInactive();
    if (mode === '--pause-minimized-before-owner') {
      window.showInactive(); window.minimize();
      await waitFor(() => window.isMinimized(), 'initial minimized window');
    }
  }
  fixtureMarker(dir, 'receiver-hwnd', nativeHandle(window));
  const uri = fs.readFileSync(0, 'utf8').trim();
  if (cold) {
    // Execute the first-instance argument branch and the actual automatic ready-to-show listener
    // before loading the page. A lost cold request must never fall through to ordinary window.show().
    handlers.context.process = { pid: process.pid, argv: [process.execPath, '--', uri] };
    vm.runInContext('(function(){' + part('const firstScreen=smoke?', 'const cacheRoot=path.join') + '})()', handlers.context);
    vm.runInContext(part("window.once('ready-to-show',", '\n  if(smoke) {'), handlers.context);
    if (mode === '--pause-cold-before-ready') boundary();
    try {
      await loadWindow();
      await waitFor(() => handlers.context.mainWindowReady, 'real ready-to-show');
    } catch (error) {
      // Closing this real cold window may abort its in-progress WebContents navigation.
      if (mode === '--pause-cold-before-ready' && fs.existsSync(path.join(dir, 'cold-quit.json')) &&
          ['ERR_FAILED', 'ERR_ABORTED'].includes(error.code)) return;
      throw error;
    }
  } else assert.ok(handlers.receive(uri), 'receiver recognized the URI');
  if (mode === '--close-before-show') { window.destroy(); app.quit(); return; }
  handlers.show();
  await waitFor(() => fs.existsSync(path.join(dir, 'inspect-receiver')), 'the sender decision', 20000);
  // This also drives the receiver after a lost request, just as a later show event would.
  handlers.show();
  await rendererBarrier();
  const body = await window.webContents.executeJavaScript('document.body.textContent');
  if (window.isVisible() && !window.isMinimized()) await captureFixture(window, mode + '.png');
  fixtureMarker(dir, 'result.json', JSON.stringify({ actions, body, visible: window.isVisible(), minimized: window.isMinimized() }));
  if (mode === '--failed-refusal-next') {
    await waitFor(() => fs.existsSync(path.join(dir, 'next-uri')), 'a second native sender');
    assert.ok(handlers.receive(fs.readFileSync(path.join(dir, 'next-uri'), 'utf8')));
    await waitFor(() => actions.some(action => action.topic === 'status'), 'second renderer delivery');
    await rendererBarrier();
    fixtureMarker(dir, 'second-result.json', JSON.stringify({ actions, body: await window.webContents.executeJavaScript('document.body.textContent') }));
  }
  if (mode === '--failed-send-reopen') {
    await waitFor(() => fs.existsSync(path.join(dir, 'manual-open')), 'parent inspected hidden window');
    // A separate, deliberate tray activation must be able to reopen the same window.
    Object.assign(handlers.context, { trayMemory: null, platformUpdate: null, unseenFailure: null,
      connectionRecovery: null, deliverPendingAction() {} });
    vm.runInContext(part('function showPlatformMain(){', '/* 단축키 따위로') +
      part('function requestPlatformWindow(action){', '/* 시작 창은 앱 창의 자리와 크기로') +
      '\nrequestPlatformWindow();', handlers.context);
    await rendererBarrier();
    fixtureMarker(dir, 'reopened.json', JSON.stringify({ actions, body: await window.webContents.executeJavaScript('document.body.textContent') }));
  }
  await waitFor(() => fs.existsSync(path.join(dir, 'finish-receiver')), 'parent inspected live HWND', 20000);
  window.destroy(); app.quit();
}
const fixtureMode = process.argv[2];
if (fixtureMode === '--emergency-fixture' || fixtureMode === '--cold-receive' ||
    fixtureMode === '--close-before-show' || fixtureMode === '--die-after-owner' ||
    fixtureMode === '--failed-send-reopen' || fixtureMode === '--failed-refusal-next' || fixtureMode?.startsWith('--pause-')) {
  assert.ok(process.versions.electron, 'the native fixture requires an actual Electron runtime');
  const task = fixtureMode === '--emergency-fixture' ? emergencyFixture(process.argv[3]) : raceFixture(process.argv[3], fixtureMode);
  task.catch(error => { console.error(error); require('electron').app.exit(1); });
} else {
  const test = require('node:test');
  const exists = (r, name) => fs.existsSync(path.join(r.pending, name));
  async function accept(r, app) {
    await waitFor(() => exists(r, 'offer'), 'window offer');
    fs.writeFileSync(path.join(r.pending, 'ready'), '');
    app.show();
    await waitFor(() => exists(r, 'accepted'), 'ownership');
  }
  async function grant(r, app) {
    await accept(r, app);
    // Rust revealed this HWND and confirmed it outside the Electron main process.
    app.screen.opacity = 1;
    fs.writeFileSync(path.join(r.pending, 'shown'), '');
    app.show();
    await waitFor(() => exists(r, 'ack'), 'dispatch ACK');
    app.show();
  }
  test('each click dispatches once to the loaded window, only after native presentation', async t => {
    const root = testRoot(t), app = receiver(root);
    const first = request(root, 'restore'), second = request(root, 'status');
    app.screen.visible = true;
    assert.ok(app.receive(first.url));
    assert.ok(app.receive(first.url));
    assert.ok(app.receive(second.url));
    await accept(first, app);
    assert.deepEqual(app.calls, []);
    fs.writeFileSync(path.join(first.pending, 'shown'), '');
    app.show();
    await waitFor(() => exists(first, 'ack'), 'first IPC');
    await grant(second, app);
    assert.deepEqual(app.calls, ['restore', 'status'].map(topic => ['synk:desktop-action', { type: 'open-backup', topic }]));
  });
  test('a lost hidden-window handoff neither dispatches the click nor exposes the staged window', async t => {
    const root = testRoot(t), app = receiver(root);
    const click = request(root, 'restore');
    assert.ok(app.receive(click.url));
    await waitFor(() => exists(click, 'offer'), 'hidden candidate');
    assert.equal(app.screen.opacity, 0);
    fs.writeFileSync(path.join(click.pending, 'accepted'), '', { flag: 'wx' });
    fs.writeFileSync(path.join(click.pending, 'expired'), '');
    // Parent can clean up the entire request before the recipient's next poll.
    fs.rmSync(click.pending, { recursive: true });
    app.show();
    await waitFor(() => !app.screen.visible, 'original hidden state');
    assert.deepEqual(app.calls, []);
  });
  test('an expired or failed click for a window it had to create releases the window lock without quitting', async t => {
    for (const outcome of ['expired', 'failed']) {
      const root = testRoot(t);
      let created = 0, quits = 0;
      const app = receiver(root, null, 'solio', fs, {
        app: { getPath: () => root, quit() { quits++; } }, createWindow() { created++; },
      });
      const owner = () => vm.runInContext('solioOwnsStartup', app.context);
      const prepared = app.context.window;
      app.context.window = null;
      const click = request(root, 'restore');
      assert.ok(app.receive(click.url));
      assert.equal(created, 1, outcome);
      assert.equal(owner(), 'window', outcome);
      if (outcome === 'expired') {
        fs.writeFileSync(path.join(click.pending, 'expired'), '');
      } else {
        app.context.window = prepared;
        app.show();
        assert.ok(exists(click, 'offer'), 'the created window became the candidate');
        app.screen.crashed = true;
      }
      app.show();
      assert.equal(vm.runInContext('solioScreenQueue.length', app.context), 0, outcome);
      assert.equal(owner(), false, outcome + ' leaves the window free for ready-to-show and the startup window');
      assert.equal(quits, 0, outcome + ' never quits an app that was already running');
      assert.equal(exists(click, 'failed'), outcome === 'failed', outcome);
      assert.equal(exists(click, 'ack'), false, outcome);
      assert.equal(app.screen.visible, false, outcome);
      assert.deepEqual(app.calls, [], outcome);
    }
  });
  test('the sender wins an exclusive create even when the receiver has just read ready', async t => {
    const root = testRoot(t), files = Object.create(fs);
    const click = request(root, 'restore');
    const claim = path.join(click.pending, 'accepted');
    let attempts = 0;
    files.writeFileSync = (file, data, options) => {
      if (file === claim) {
        attempts++;
        fs.writeFileSync(claim, '', { flag: 'wx' }); // Sender won while this receiver was paused.
      }
      return fs.writeFileSync(file, data, options);
    };
    const app = receiver(root, null, 'solio', files);
    assert.ok(app.receive(click.url));
    await waitFor(() => exists(click, 'offer'), 'offer');
    fs.writeFileSync(path.join(click.pending, 'ready'), '');
    app.show();
    assert.equal(attempts, 1);
    assert.deepEqual(app.calls, []);
    assert.equal(app.screen.visible, false);
    assert.equal(exists(click, 'failed'), false);
    assert.equal(exists(click, 'ack'), false);
  });
  test('retrying an ACK after dispatch does not deliver a second copy', async t => {
    const root = testRoot(t), files = Object.create(fs);
    const click = request(root, 'devices');
    let attempts = 0;
    files.writeFileSync = (file, data, options) => {
      if (file === path.join(click.pending, 'ack') && ++attempts === 1) throw Error('temporary receipt failure');
      return fs.writeFileSync(file, data, options);
    };
    const app = receiver(root, null, 'solio', files);
    assert.ok(app.receive(click.url));
    await grant(click, app);
    assert.equal(attempts, 2);
    assert.deepEqual(app.calls, [['synk:desktop-action', { type: 'open-backup', topic: 'devices' }]]);
  });
  test('a sender lost before native presentation releases the queue for the next click', async t => {
    const root = testRoot(t), app = receiver(root);
    const lost = request(root, 'restore'), next = request(root, 'status');
    assert.ok(app.receive(lost.url));
    assert.ok(app.receive(next.url));
    await accept(lost, app);
    fs.unlinkSync(path.join(lost.pending, 'owner'));
    app.show();
    await grant(next, app);
    assert.equal(exists(lost, 'ack'), false);
    assert.deepEqual(app.calls, [['synk:desktop-action', { type: 'open-backup', topic: 'status' }]]);
  });
  test('a blocked success ACK holds the receiver file while a later click dispatches and acknowledges', async t => {
    const root = testRoot(t), files = Object.create(fs);
    const first = request(root, 'restore'), next = request(root, 'status');
    let blocked = true, attempts = 0, firstFd, closed = false;
    files.openSync = (file, ...args) => {
      const fd = fs.openSync(file, ...args);
      if (file === first.receiverFile) firstFd = fd;
      return fd;
    };
    files.closeSync = fd => {
      if (fd === firstFd) closed = true;
      fs.closeSync(fd);
    };
    files.writeFileSync = (file, data, options) => {
      if (file === path.join(first.pending, 'ack')) {
        attempts++;
        if (blocked) throw Object.assign(Error('receipt is temporarily unwritable'), { code: 'EACCES' });
      }
      return fs.writeFileSync(file, data, options);
    };
    const app = receiver(root, null, 'solio', files);
    assert.ok(app.receive(first.url));
    await accept(first, app);
    fs.writeFileSync(path.join(first.pending, 'shown'), '');
    app.show();
    assert.ok(attempts > 0);
    assert.ok(app.receive(next.url));
    await grant(next, app);
    assert.equal(exists(first, 'ack'), false);
    assert.equal(closed, false);
    assert.ok(fs.fstatSync(firstFd).isFile(), 'first sender can still distinguish pending ACK from refusal');
    blocked = false;
    await waitFor(() => exists(first, 'ack') && closed, 'deferred successful receipt');
    assert.deepEqual(app.calls, ['restore', 'status'].map(topic => ['synk:desktop-action', { type: 'open-backup', topic }]));
  });
  test('invalid URI, wrong topic and expired clicks never publish or dispatch', async t => {
    const root = testRoot(t), app = receiver(root);
    for (let i = 0; i < 32; i++) {
      const r = request(root, 'restore');
      assert.ok(app.receive(r.url.replace('restore', 'move')));
      assert.equal(app.receive(r.url.replace('&ack=', '&other=')), false);
      assert.equal(app.receive(r.url + '0'), false);
      assert.equal(app.receive(r.url + '/../'), false);
      assert.equal(exists(r, 'offer'), false);
      fs.rmSync(r.pending, { recursive: true });
      assert.ok(app.receive(r.url));
      app.show();
      assert.deepEqual(app.calls, []);
    }
    assert.ok(app.receive('synk-solio:backup?topic=space'));
    assert.equal(app.context.pendingDesktopAction.topic, 'space');
  });
  test('untrusted, loading or disconnected contents cannot become a display candidate', async t => {
    for (const patch of [{ loading: true }, { trusted: false }, { crashed: true }]) {
      const root = testRoot(t), app = receiver(root);
      const click = request(root, 'devices');
      Object.assign(app.screen, patch);
      assert.ok(app.receive(click.url)); app.show();
      assert.equal(exists(click, 'offer'), false);
      assert.deepEqual(app.calls, []);
      fs.rmSync(click.pending, { recursive: true });
      app.show();
    }
  });
  test('an IPC send which throws cannot leave a successful ACK', async t => {
    const root = testRoot(t), app = receiver(root);
    const click = request(root, 'devices');
    app.screen.visible = true;
    assert.ok(app.receive(click.url));
    await accept(click, app);
    app.screen.throwOnSend = true;
    fs.writeFileSync(path.join(click.pending, 'shown'), '');
    app.show();
    await waitFor(() => exists(click, 'failed'), 'failed IPC receipt');
    assert.equal(exists(click, 'ack'), false);
    assert.deepEqual(app.calls, []);
  });
  test('a permanently unwritable refusal releases the hidden window and advances to the next click', async t => {
    const root = testRoot(t), files = Object.create(fs);
    const failed = request(root, 'devices'), next = request(root, 'status');
    let attempts = 0, firstReceiverFd, closedAfterRollback = false;
    files.openSync = (file, ...args) => {
      const fd = fs.openSync(file, ...args);
      if (file === failed.receiverFile) firstReceiverFd = fd;
      return fd;
    };
    files.closeSync = fd => {
      if (fd === firstReceiverFd) {
        closedAfterRollback = !app.screen.visible && app.screen.opacity === 1;
        firstReceiverFd = undefined;
      }
      fs.closeSync(fd);
    };
    files.writeFileSync = (file, data, options) => {
      if (file === path.join(failed.pending, 'failed')) {
        attempts++;
        throw Object.assign(Error('fixture refuses every attempt'), { code: 'EACCES' });
      }
      return fs.writeFileSync(file, data, options);
    };
    const app = receiver(root, null, 'solio', files);
    assert.ok(app.receive(failed.url));
    assert.ok(app.receive(next.url));
    await accept(failed, app);
    app.screen.throwOnSend = true;
    fs.writeFileSync(path.join(failed.pending, 'shown'), '');
    app.show();
    await waitFor(() => exists(next, 'offer'), 'second offer despite lost refusal');
    assert.ok(attempts >= 1);
    assert.ok(closedAfterRollback);
    assert.equal(exists(failed, 'failed'), false);
    assert.equal(exists(failed, 'ack'), false);
    assert.deepEqual(app.calls, []);
    app.screen.throwOnSend = false;
    await grant(next, app);
    assert.deepEqual(app.calls, [['synk:desktop-action', { type: 'open-backup', topic: 'status' }]]);
  });
}
