'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const native = require('../src/pc-audit-native.cjs');
const pcProfile = require('../src/pc-profile.cjs');
const pcSecurity = require('../src/pc-security-audit.cjs');
const pcStartup = require('../src/pc-startup-audit.cjs');
const solioBackup = require('../src/solio-backup.cjs');

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pc-audit-native-'));
}

test('verifyAndLoadNative enforces SHA-256 integrity before loading module', () => {
  const dir = tmpDir();
  try {
    const modPath = path.join(dir, 'fake.node');
    const shaPath = path.join(dir, 'fake.sha256');
    const payload = Buffer.from('mock-native-binary-bytes');
    const validSha = createHash('sha256').update(payload).digest('hex');
    fs.writeFileSync(modPath, payload);
    fs.writeFileSync(shaPath, validSha + '\n');

    let loadedPath = null;
    const fakeFn = Object.assign(input => input, { runAsync: async input => input });
    const loaded = native.verifyAndLoadNative({
      modulePath: modPath,
      shaPath,
      loader: p => {
        loadedPath = p;
        return fakeFn;
      },
    });
    assert.equal(loaded, fakeFn);
    assert.equal(loadedPath, modPath);

    // Sync-only module without runAsync must be rejected.
    assert.throws(
      () => native.verifyAndLoadNative({
        modulePath: modPath,
        shaPath,
        loader: () => (input => input),
      }),
      /async export/i,
    );

    // Tampered checksum pin must refuse before calling loader.
    let tamperLoaded = false;
    fs.writeFileSync(shaPath, '0'.repeat(64) + '\n');
    assert.throws(
      () => native.verifyAndLoadNative({
        modulePath: modPath,
        shaPath,
        loader: () => { tamperLoaded = true; return fakeFn; },
      }),
      /checksum/i,
    );
    assert.equal(tamperLoaded, false);

    // Malformed pin must refuse before calling loader.
    fs.writeFileSync(shaPath, 'not-a-valid-sha\n');
    assert.throws(
      () => native.verifyAndLoadNative({
        modulePath: modPath,
        shaPath,
        loader: () => { tamperLoaded = true; return fakeFn; },
      }),
      /hash pin/i,
    );
    assert.equal(tamperLoaded, false);

    // Missing binary must refuse before calling loader.
    fs.writeFileSync(shaPath, validSha + '\n');
    fs.unlinkSync(modPath);
    assert.throws(() => native.verifyAndLoadNative({
      modulePath: modPath,
      shaPath,
      loader: () => { tamperLoaded = true; return fakeFn; },
    }));
    assert.equal(tamperLoaded, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('resolveUnpackedAsarPath and verifyAndLoadNative enforce unpacked ASAR path, sealed sha256, non-symlink check, and explicit modulePath respect', () => {
  const dir = tmpDir();
  try {
    const plainPath = path.join(dir, 'plain', 'pc-audit-win-x64.node');
    assert.equal(native.resolveUnpackedAsarPath(plainPath), plainPath);

    // Simulated packaged Electron layout: app.asar holds sealed .sha256, app.asar.unpacked holds .node.
    const resourcesDir = path.join(dir, 'resources');
    const asarNativeDir = path.join(resourcesDir, 'app.asar', 'src', 'native');
    const unpackedNativeDir = path.join(resourcesDir, 'app.asar.unpacked', 'src', 'native');
    fs.mkdirSync(asarNativeDir, { recursive: true });
    fs.mkdirSync(unpackedNativeDir, { recursive: true });

    const asarMod = path.join(asarNativeDir, 'pc-audit-win-x64.node');
    const asarSha = path.join(asarNativeDir, 'pc-audit-win-x64.sha256');
    const unpackedMod = path.join(unpackedNativeDir, 'pc-audit-win-x64.node');

    const unpackedPayload = Buffer.from('unpacked-native-binary-bytes');
    const asarPayload = Buffer.from('sealed-in-asar-placeholder');
    const unpackedSha = createHash('sha256').update(unpackedPayload).digest('hex');
    const asarOnlySha = createHash('sha256').update(asarPayload).digest('hex');

    fs.writeFileSync(asarMod, asarPayload);
    fs.writeFileSync(unpackedMod, unpackedPayload);
    fs.writeFileSync(asarSha, unpackedSha + '\n');

    assert.equal(native.resolveUnpackedAsarPath(asarMod), unpackedMod);

    // CA3: default path (modulePath === undefined -> resolveUnpacked defaults to true) maps app.asar -> app.asar.unpacked.
    let loadedPath = null;
    const fakeFn = Object.assign(input => input, { runAsync: async input => input });
    const loaded = native.verifyAndLoadNative({
      defaultModulePath: asarMod,
      defaultShaPath: asarSha,
      loader: p => {
        loadedPath = p;
        return fakeFn;
      },
    });
    assert.equal(loaded, fakeFn);
    assert.equal(loadedPath, unpackedMod);

    // GA3: verifyAndLoadNative keeps fd open across loader, checks fstatSync vs lstatSync identity, and always closes fd.
    let fdOpenDuringLoad = false;
    let closedFd = null;
    let openFd = null;
    const realLstat = fs.lstatSync.bind(fs);
    const trackedFs = {
      ...fs,
      openSync(p, flags) {
        openFd = fs.openSync(p, flags);
        return openFd;
      },
      closeSync(fd) {
        closedFd = fd;
        return fs.closeSync(fd);
      },
    };
    native.verifyAndLoadNative({
      defaultModulePath: asarMod,
      defaultShaPath: asarSha,
      fsImpl: trackedFs,
      loader: () => {
        fdOpenDuringLoad = openFd !== null && closedFd === null;
        return fakeFn;
      },
    });
    assert.equal(fdOpenDuringLoad, true, 'fd must remain open while loader runs');
    assert.equal(closedFd, openFd, 'fd must be closed after loader returns');

    // GA3: fd must still be closed if loader throws.
    closedFd = null;
    openFd = null;
    assert.throws(
      () => native.verifyAndLoadNative({
        defaultModulePath: asarMod,
        defaultShaPath: asarSha,
        fsImpl: trackedFs,
        loader: () => { throw new Error('loader-boom'); },
      }),
      /loader-boom/,
    );
    assert.equal(closedFd, openFd, 'fd must be closed even when loader throws');

    // GA3: TOCTOU identity swap between openSync/fstatSync and lstatSync must fail closed BEFORE loader and still close fd.
    closedFd = null;
    openFd = null;
    let lstatCalls = 0;
    let swappedLoaded = false;
    const swappedFs = {
      ...trackedFs,
      lstatSync(p, opts) {
        const st = realLstat(p, opts);
        if (path.resolve(p) === path.resolve(unpackedMod)) {
          lstatCalls += 1;
          // 1st lstat is resolveUnpackedAsarPath, 2nd is assertRegularNonLinkFile, 3rd is post-hash identity check.
          if (lstatCalls === 3) {
            return {
              isFile: () => true,
              isSymbolicLink: () => false,
              dev: st.dev,
              ino: typeof st.ino === 'bigint' ? st.ino + 1n : st.ino + 1,
              size: st.size,
            };
          }
        }
        return st;
      },
    };
    assert.throws(
      () => native.verifyAndLoadNative({
        defaultModulePath: asarMod,
        defaultShaPath: asarSha,
        fsImpl: swappedFs,
        loader: () => { swappedLoaded = true; return fakeFn; },
      }),
      /file identity/i,
    );
    assert.equal(swappedLoaded, false, 'loader must never be called after identity mismatch');
    assert.equal(closedFd, openFd, 'fd must be closed after identity mismatch');

    // GA3: minimal mock fsImpl without openSync/fstatSync keeps readFileSync fallback working.
    let mockLoadedPath = null;
    const minimalFs = {
      readFileSync: (p, enc) => fs.readFileSync(p, enc),
      existsSync: p => fs.existsSync(p),
    };
    native.verifyAndLoadNative({
      defaultModulePath: asarMod,
      defaultShaPath: asarSha,
      fsImpl: minimalFs,
      loader: p => { mockLoadedPath = p; return fakeFn; },
    });
    assert.equal(mockLoadedPath, unpackedMod);

    // Tampered unpacked binary fails checksum BEFORE loader is called.
    let tamperCalled = false;
    fs.writeFileSync(unpackedMod, Buffer.from('tampered-unpacked-bytes'));
    assert.throws(
      () => native.verifyAndLoadNative({
        modulePath: asarMod,
        shaPath: asarSha,
        resolveUnpacked: true,
        loader: () => { tamperCalled = true; return fakeFn; },
      }),
      /checksum/i,
    );
    assert.equal(tamperCalled, false);
    fs.writeFileSync(unpackedMod, unpackedPayload);

    // Explicitly injected modulePath (default resolveUnpacked = false) must respect injected path verbatim.
    fs.writeFileSync(asarSha, asarOnlySha + '\n');
    let explicitLoadedPath = null;
    native.verifyAndLoadNative({
      modulePath: asarMod,
      shaPath: asarSha,
      loader: p => {
        explicitLoadedPath = p;
        return fakeFn;
      },
    });
    assert.equal(explicitLoadedPath, asarMod);

    // Non-file (directory) at unpacked leaf must fail closed.
    fs.unlinkSync(unpackedMod);
    fs.mkdirSync(unpackedMod);
    assert.throws(() => native.resolveUnpackedAsarPath(asarMod), /file type/i);
    fs.rmSync(unpackedMod, { recursive: true, force: true });

    // Missing unpacked file returns original path unchanged.
    assert.equal(native.resolveUnpackedAsarPath(asarMod), asarMod);

    // Symlink / junction on app.asar.unpacked (or leaf) must fail closed before loader.
    const outsideDir = path.join(dir, 'outside-unpacked');
    fs.mkdirSync(path.join(outsideDir, 'src', 'native'), { recursive: true });
    fs.writeFileSync(path.join(outsideDir, 'src', 'native', 'pc-audit-win-x64.node'), unpackedPayload);
    fs.rmSync(path.join(resourcesDir, 'app.asar.unpacked'), { recursive: true, force: true });
    fs.symlinkSync(outsideDir, path.join(resourcesDir, 'app.asar.unpacked'), process.platform === 'win32' ? 'junction' : 'dir');
    assert.throws(() => native.resolveUnpackedAsarPath(asarMod), /native module path/i);
    fs.writeFileSync(asarSha, unpackedSha + '\n');
    let linkLoaded = false;
    assert.throws(
      () => native.verifyAndLoadNative({
        modulePath: asarMod,
        shaPath: asarSha,
        resolveUnpacked: true,
        loader: () => { linkLoaded = true; return fakeFn; },
      }),
      /native module path/i,
    );
    assert.equal(linkLoaded, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('runNativeCommand respects SYNK_PC_AUDIT_NATIVE=0, non-Windows platform, and catches all errors', () => {
  let called = 0;
  const okAddon = () => {
    called += 1;
    return JSON.stringify({ ok: true, data: { ping: 1 } });
  };
  assert.equal(native.runNativeCommand({ cmd: 'profile_light' }, { env: { SYNK_PC_AUDIT_NATIVE: '0' }, platform: 'win32', addon: okAddon }), null);
  assert.equal(native.runNativeCommand({ cmd: 'profile_light' }, { env: {}, platform: 'darwin', addon: okAddon }), null);
  assert.equal(native.runNativeCommand({ cmd: 'profile_light' }, { env: {}, platform: 'linux', addon: okAddon }), null);
  assert.equal(called, 0);

  assert.deepEqual(native.runNativeCommand({ cmd: 'profile_light' }, { env: {}, platform: 'win32', addon: okAddon }), { ping: 1 });
  assert.equal(called, 1);

  // Error boundaries: throwing addon, invalid JSON, ok:false, non-string never throw.
  assert.equal(native.runNativeCommand({ cmd: 'x' }, { env: {}, platform: 'win32', addon: () => { throw new Error('boom'); } }), null);
  assert.equal(native.runNativeCommand({ cmd: 'x' }, { env: {}, platform: 'win32', addon: () => '{broken' }), null);
  assert.equal(native.runNativeCommand({ cmd: 'x' }, { env: {}, platform: 'win32', addon: () => JSON.stringify({ ok: false, error: 'fail' }) }), null);
  assert.equal(native.runNativeCommand({ cmd: 'x' }, { env: {}, platform: 'win32', addon: () => 42 }), null);
});

test('runNativeCommandAsync supports timeoutMs, AbortSignal, and error boundaries without throwing', async () => {
  const hangingAddon = {
    runAsync: () => new Promise(() => {}),
  };
  const started = Date.now();
  const timedOut = await native.runNativeCommandAsync(
    { cmd: 'profile_light' },
    { env: {}, platform: 'win32', addon: hangingAddon, timeoutMs: 40 },
  );
  assert.equal(timedOut, null);
  assert.ok(Date.now() - started < 1000, 'timeout returned promptly');

  // Pre-aborted signal skips addon completely.
  let invoked = false;
  const controller = new AbortController();
  controller.abort();
  const abortedBefore = await native.runNativeCommandAsync(
    { cmd: 'profile_light' },
    {
      env: {},
      platform: 'win32',
      signal: controller.signal,
      addon: { runAsync: async () => { invoked = true; return JSON.stringify({ ok: true, data: 1 }); } },
    },
  );
  assert.equal(abortedBefore, null);
  assert.equal(invoked, false);

  // Mid-flight abort returns null cleanly.
  const mid = new AbortController();
  setTimeout(() => mid.abort(), 25);
  const abortedMid = await native.runNativeCommandAsync(
    { cmd: 'profile_light' },
    { env: {}, platform: 'win32', addon: hangingAddon, timeoutMs: 5000, signal: mid.signal },
  );
  assert.equal(abortedMid, null);

  // Rejecting async addon resolves to null safely.
  const rejected = await native.runNativeCommandAsync(
    { cmd: 'profile_light' },
    { env: {}, platform: 'win32', addon: { runAsync: async () => { throw new Error('worker failed'); } } },
  );
  assert.equal(rejected, null);

  // Sync-only addon must be refused (returns null) without ever invoking synchronous function.
  let syncInvoked = 0;
  const syncOnlyFn = () => { syncInvoked += 1; return JSON.stringify({ ok: true, data: 1 }); };
  const syncOnlyObj = { run: syncOnlyFn };
  assert.equal(await native.runNativeCommandAsync({ cmd: 'profile_light' }, { env: {}, platform: 'win32', addon: syncOnlyFn }), null);
  assert.equal(await native.runNativeCommandAsync({ cmd: 'profile_light' }, { env: {}, platform: 'win32', addon: syncOnlyObj }), null);
  assert.equal(syncInvoked, 0);

  // timeoutMs is forwarded in JSON payload to Rust cooperative deadline.
  let seenPayload = null;
  const got = await native.runNativeCommandAsync(
    { cmd: 'profile_light' },
    {
      env: {},
      platform: 'win32',
      timeoutMs: 12345,
      addon: {
        runAsync: async jsonStr => {
          seenPayload = JSON.parse(jsonStr);
          return JSON.stringify({ ok: true, data: { ok: 1 } });
        },
      },
    },
  );
  assert.deepEqual(got, { ok: 1 });
  assert.deepEqual(seenPayload, { cmd: 'profile_light', timeoutMs: 12345 });

  // GA2: explicit native policy-store-fallback returns null so caller falls back to PowerShell ActiveStore.
  const policyFallback = await native.readSecurityFirewallAsync({
    env: {},
    platform: 'win32',
    addon: {
      runAsync: async () => JSON.stringify({ ok: false, error: 'policy-store-fallback' }),
    },
  });
  assert.equal(policyFallback, null);
});

if (process.platform === 'win32') {
  // GA5 / r2-GA1: invoke the real readSecurityFirewallAsync() wrapper ONCE with a spy addon
  // so both wrapper parsing and raw native response are verified from the exact same single DLL call.
  async function readAndAssertFirewallNativeOrPolicyFallback() {
    const realAddon = native.verifyAndLoadNative();
    let calls = 0;
    let rawReply = null;
    const spyAddon = {
      runAsync: async payload => {
        calls += 1;
        const raw = await realAddon.runAsync(payload);
        rawReply = raw;
        return raw;
      },
    };
    const wrapped = await native.readSecurityFirewallAsync({ addon: spyAddon });
    assert.equal(calls, 1, 'readSecurityFirewallAsync must invoke native addon exactly once');
    assert.equal(typeof rawReply, 'string', 'native addon must return JSON string');
    const raw = JSON.parse(rawReply);
    if (raw.ok === true) {
      assert.ok(Array.isArray(wrapped) && wrapped.length === 3, 'readSecurityFirewallAsync must return 3 parsed profiles when native ok:true');
      assert.deepEqual(wrapped, raw.data, 'readSecurityFirewallAsync must preserve native firewall payload');
      assert.deepEqual(wrapped.map(r => r.name), ['Domain', 'Private', 'Public']);
      for (const r of wrapped) assert.ok(r.enabled === 'True' || r.enabled === 'False');
      return { mode: 'native', data: wrapped };
    }
    assert.equal(wrapped, null, 'readSecurityFirewallAsync must return null when native returns ok:false');
    assert.equal(raw.ok, false, 'security_firewall non-ok reply must have ok: false');
    assert.equal(
      raw.error,
      'policy-store-fallback',
      `security_firewall returned unexpected error instead of policy-store-fallback: ${JSON.stringify(raw)}`,
    );
    return { mode: 'policy-store-fallback', data: null };
  }

  test('packaged pc-audit-win-x64.node matches pinned SHA-256 and exposes sync run + async runAsync', async () => {
    assert.equal(fs.existsSync(native.DEFAULT_MODULE), true, 'pc-audit-win-x64.node exists');
    assert.equal(fs.existsSync(native.DEFAULT_SHA), true, 'pc-audit-win-x64.sha256 exists');
    const fn = native.verifyAndLoadNative();
    assert.equal(typeof fn, 'function');
    assert.equal(typeof fn.run, 'function');
    assert.equal(typeof fn.runAsync, 'function');
    assert.equal(JSON.parse(fn('{bad-json')).ok, false);
    assert.equal(JSON.parse(fn(JSON.stringify({ cmd: 'no-such-cmd' }))).ok, false);
    assert.equal(JSON.parse(await fn.runAsync('{bad-json')).ok, false);
    assert.equal(JSON.parse(await fn.runAsync(JSON.stringify({ cmd: 'no-such-cmd' }))).ok, false);
  });

  test('runAsync executes on libuv worker thread without blocking the Node event loop', async () => {
    let ticks = 0;
    const timer = setInterval(() => { ticks += 1; }, 5);
    try {
      const [light, ports, runKeys] = await Promise.all([
        native.readProfileLightAsync(),
        native.readSecurityPortsAsync(),
        native.readStartupRunKeysAsync(),
      ]);
      assert.ok(light !== null, 'profile_light async returned non-null');
      assert.ok(Array.isArray(ports), 'security_ports async returned array');
      assert.ok(runKeys !== null, 'startup_run_keys async returned non-null');
    } finally {
      clearInterval(timer);
    }
    assert.ok(ticks >= 2, `event loop ticked while native async work ran (ticks=${ticks})`);
  });

  test('native profile_light and profile_slow return non-null schemas without PII or device names', async () => {
    const light = await native.readProfileLightAsync();
    assert.ok(light !== null && Array.isArray(light.drives) && light.drives.length > 0);
    assert.ok(Number.isInteger(light.build) && light.build > 0);
    assert.equal(typeof light.arch, 'string');
    assert.ok(Array.isArray(light.chassis));
    for (const d of light.drives) {
      assert.deepEqual(Object.keys(d).filter(k => !['letter', 'type', 'ready', 'fs', 'size', 'free'].includes(k)), []);
    }
    if (light.net) {
      assert.deepEqual(Object.keys(light.net).filter(k => !['offline', 'wlan', 'wwan', 'cost'].includes(k)), []);
    }
    const parsedLight = pcProfile.parseLight(JSON.stringify(light));
    assert.ok(parsedLight && parsedLight.os && parsedLight.drives);

    const slow = await native.readProfileSlowAsync();
    assert.ok(slow !== null && Number.isInteger(slow.adapters) && Array.isArray(slow.memory));
    assert.deepEqual(Object.keys(slow).sort(), ['adapters', 'memory']);
    const parsedSlow = pcProfile.parseSlow(JSON.stringify(slow));
    assert.ok(parsedSlow && Number.isInteger(parsedSlow.adapters));
  });

  test('native uninstall_key enforces prefix allowlist and handles missing keys safely', async () => {
    assert.equal(await native.readUninstallKeyAsync('SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run'), null);
    assert.equal(await native.readUninstallKeyAsync('SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\..\\Run'), null);
    assert.equal(await native.readUninstallKeyAsync('SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\'), null);
    const missing = await native.readUninstallKeyAsync('SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\__SYNK_TEST_MISSING__');
    assert.deepEqual(missing, {});
    const liveKey = await native.readUninstallKeyAsync('Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\SYNK 업무 백업');
    assert.ok(liveKey !== null && typeof liveKey === 'object' && !Array.isArray(liveKey));
  });

  test('native security commands return non-null valid schemas on live Windows', async () => {
    const [ports, lock, sleep, fw, enc] = await Promise.all([
      native.readSecurityPortsAsync(),
      native.readSecurityScreenLockAsync(),
      native.readSecuritySleepAsync(),
      readAndAssertFirewallNativeOrPolicyFallback(),
      native.readSecurityEncryptionAsync(),
    ]);

    assert.ok(Array.isArray(ports), 'security_ports returned array');
    for (const p of ports) {
      assert.ok(p.address === '0.0.0.0' || p.address === '::', 'only wildcard listeners');
      assert.ok(Number.isInteger(p.port) && p.port >= 1 && p.port <= 65535);
      assert.ok(Number.isInteger(p.pid) && p.pid >= 0);
    }

    assert.ok(lock !== null && typeof lock.saverSelected === 'boolean');

    assert.ok(sleep !== null && Number.isInteger(sleep.acSeconds) && Number.isInteger(sleep.dcSeconds));
    assert.match(sleep.raw, /^index: 0x[0-9a-f]{8}\nindex: 0x[0-9a-f]{8}$/);

    assert.ok(fw.mode === 'native' || fw.mode === 'policy-store-fallback');

    assert.ok(enc !== null, 'security_encryption native path succeeded on this PC');
    assert.ok(Number.isInteger(enc.shell) && enc.shell >= 1 && enc.shell <= 5);
  });

  test('concurrent WinRT profile_light + COM security_firewall and Worker-only early worker.terminate() complete without crash', async () => {
    for (let i = 0; i < 5; i++) {
      const [light, fw, sleep] = await Promise.all([
        native.readProfileLightAsync(),
        readAndAssertFirewallNativeOrPolicyFallback(),
        native.readSecuritySleepAsync(),
      ]);
      assert.ok(light !== null && Array.isArray(light.drives) && light.drives.length > 0);
      assert.ok(fw.mode === 'native' || fw.mode === 'policy-store-fallback');
      assert.ok(sleep !== null && Number.isInteger(sleep.acSeconds));
    }

    // GA6 + A3: Run in a fresh child process whose main thread NEVER pre-loads the .node DLL,
    // verifying GetModuleHandleExW(PIN) in a true Worker-only lifecycle, and poll within a 5s deadline.
    const childScript = `
      const { Worker } = require('node:worker_threads');
      const addonPath = process.argv[1];
      const workerCode = \`
        const { parentPort, workerData } = require('node:worker_threads');
        const addon = require(workerData.addonPath);
        for (const cmd of ['profile_slow', 'security_ports', 'security_firewall']) {
          addon.runAsync(JSON.stringify({ cmd, timeoutMs: 20000 })).catch(() => {});
        }
        parentPort.postMessage('fired');
      \`;
      const probeCode = \`
        const { parentPort, workerData } = require('node:worker_threads');
        const addon = require(workerData.addonPath);
        addon.runAsync(JSON.stringify({ cmd: 'profile_light', timeoutMs: workerData.timeoutMs }))
          .then(raw => parentPort.postMessage(raw))
          .catch(err => parentPort.postMessage(JSON.stringify({ ok: false, error: String(err) })));
      \`;
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      (async () => {
        for (let i = 0; i < 6; i++) {
          const w = new Worker(workerCode, { eval: true, workerData: { addonPath } });
          await new Promise((resolve, reject) => {
            w.once('message', msg => (msg === 'fired' ? resolve() : reject(new Error('unexpected msg'))));
            w.once('error', reject);
          });
          if (i % 2 === 1) await sleep(3);
          await w.terminate();
          if ((i + 1) % 3 === 0) await sleep(120);
        }
        const deadline = Date.now() + 5000;
        let recovered = false;
        let lastReply = null;
        while (Date.now() < deadline) {
          const remainingMs = deadline - Date.now();
          if (remainingMs <= 0) break;
          const probe = new Worker(probeCode, { eval: true, workerData: { addonPath, timeoutMs: remainingMs } });
          let timedOut = false;
          const raw = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
              timedOut = true;
              resolve(null);
            }, Math.max(1, remainingMs));
            probe.once('message', msg => { clearTimeout(timer); resolve(msg); });
            probe.once('error', err => { clearTimeout(timer); reject(err); });
          });
          await probe.terminate();
          if (timedOut) {
            lastReply = { ok: false, error: 'deadline-exceeded' };
            break;
          }
          lastReply = JSON.parse(raw);
          if (lastReply && lastReply.ok === true && Array.isArray(lastReply.data?.drives) && lastReply.data.drives.length > 0) {
            recovered = true;
            break;
          }
          const waitMs = Math.min(50, deadline - Date.now());
          if (waitMs > 0) await sleep(waitMs);
        }
        if (!recovered) {
          console.error('Worker-only post-terminate probe did not recover within 5s:', JSON.stringify(lastReply));
          process.exit(1);
        }
        console.log(JSON.stringify({ ok: true, rounds: 6, drives: lastReply.data.drives.length }));
      })().catch(err => { console.error(err); process.exit(1); });
    `;
    const child = spawnSync(process.execPath, ['-e', childScript, native.DEFAULT_MODULE], {
      encoding: 'utf8',
      timeout: 30000,
      windowsHide: true,
    });
    assert.equal(child.signal, null, `Worker-only stress child killed by signal: ${child.signal} ${child.stderr}`);
    assert.equal(child.status, 0, `Worker-only stress child failed (status=${child.status}): ${child.stderr}`);
    const report = JSON.parse(child.stdout.trim());
    assert.equal(report.ok, true);
    assert.equal(report.rounds, 6);
    assert.ok(report.drives > 0);
  });

  test('native verify_authenticode checks signed, unsigned, multibyte UTF-8, missing, reparse, UNC, unsafe DOS, and batch limit', async () => {
    const dir = tmpDir();
    try {
      const unsignedFile = path.join(dir, 'unsigned-sample.txt');
      fs.writeFileSync(unsignedFile, 'hello synk unsigned sample\n');
      const expectedUnsignedSha = createHash('sha256').update(fs.readFileSync(unsignedFile)).digest('hex');

      const koreanFile = path.join(dir, 'LG전자_화면보호기.txt');
      fs.writeFileSync(koreanFile, 'multibyte utf8 path test\n');
      const expectedKoreanSha = createHash('sha256').update(fs.readFileSync(koreanFile)).digest('hex');

      const realSub = path.join(dir, 'real-sub');
      fs.mkdirSync(realSub);
      fs.writeFileSync(path.join(realSub, 'behind.exe'), 'dummy');
      const junctionDir = path.join(dir, 'junc-sub');
      fs.symlinkSync(realSub, junctionDir, 'junction');
      const reparseTarget = path.join(junctionDir, 'behind.exe');
      const junctionMissing = path.join(junctionDir, '__SYNK_MISSING__.exe');

      const notepad = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'notepad.exe');
      const expectedNotepadSha = createHash('sha256').update(fs.readFileSync(notepad)).digest('hex');
      const missing = path.join(dir, 'missing-file.exe');
      const uncPath = '\\\\localhost\\c$\\Windows\\System32\\notepad.exe';
      const dosDevice = 'C:\\Temp\\CON.exe';
      const allUsersDir = path.join(process.env.SystemDrive || 'C:', 'Users', 'All Users');
      const hasAllUsersJunction = fs.existsSync(allUsersDir);
      const allUsersMissing = path.join(allUsersDir, '__SYNK_MISSING__.exe');

      const rows = await native.verifyAuthenticodeBatchAsync([
        notepad, unsignedFile, koreanFile, missing, junctionDir, reparseTarget, junctionMissing, allUsersMissing, uncPath, dosDevice,
      ]);
      assert.ok(Array.isArray(rows) && rows.length === 10);

      assert.equal(rows[0].exists, true);
      assert.equal(rows[0].isReparse, false);
      assert.equal(rows[0].signature, 'signed');
      assert.match(String(rows[0].publisher), /Microsoft/i);
      assert.equal(rows[0].sha256, expectedNotepadSha);

      assert.equal(rows[1].exists, true);
      assert.equal(rows[1].isReparse, false);
      assert.equal(rows[1].signature, 'unsigned');
      assert.equal(rows[1].publisher, null);
      assert.equal(rows[1].sha256, expectedUnsignedSha);

      assert.equal(rows[2].exists, true);
      assert.equal(rows[2].isReparse, false);
      assert.equal(rows[2].signature, 'unsigned');
      assert.equal(rows[2].sha256, expectedKoreanSha);

      assert.equal(rows[3].exists, false);
      assert.equal(rows[3].isReparse, false);
      assert.equal(rows[3].signature, 'unknown');
      assert.equal(rows[3].sha256, null);
      assert.equal(rows[3].reason, 'missing');

      // Leaf reparse point itself exists as a link on disk.
      assert.equal(rows[4].exists, true);
      assert.equal(rows[4].isReparse, true);
      assert.equal(rows[4].signature, 'unknown');
      assert.equal(rows[4].sha256, null);
      assert.equal(rows[4].reason, 'linked-path');

      // Ancestor reparse point stops before probing behind the link -> exists: false, isReparse: true.
      assert.equal(rows[5].exists, false);
      assert.equal(rows[5].isReparse, true);
      assert.equal(rows[5].signature, 'unknown');
      assert.equal(rows[5].sha256, null);
      assert.equal(rows[5].reason, 'linked-path');

      // GA4: Nonexistent child under test-created junction must ALWAYS report isReparse: true, reason: 'linked-path'.
      assert.equal(rows[6].exists, false);
      assert.equal(rows[6].isReparse, true);
      assert.equal(rows[6].signature, 'unknown');
      assert.equal(rows[6].sha256, null);
      assert.equal(rows[6].reason, 'linked-path');

      // Built-in Windows junction <SystemDrive>\Users\All Users with nonexistent child (only if present on this OS).
      assert.equal(rows[7].exists, false);
      assert.equal(rows[7].signature, 'unknown');
      assert.equal(rows[7].sha256, null);
      if (hasAllUsersJunction) {
        assert.equal(rows[7].isReparse, true);
        assert.equal(rows[7].reason, 'linked-path');
      }

      // UNC path must be blocked BEFORE touching filesystem / hashing.
      assert.equal(rows[8].exists, false);
      assert.equal(rows[8].isReparse, false);
      assert.equal(rows[8].signature, 'unknown');
      assert.equal(rows[8].sha256, null);
      assert.equal(rows[8].reason, 'nonlocal-path');

      // Reserved DOS device name must be rejected as unsafe-path.
      assert.equal(rows[9].exists, false);
      assert.equal(rows[9].isReparse, false);
      assert.equal(rows[9].signature, 'unknown');
      assert.equal(rows[9].sha256, null);
      assert.equal(rows[9].reason, 'unsafe-path');

      // Batch > 256 must be rejected (returns null safely).
      const tooMany = Array.from({ length: 257 }, () => notepad);
      assert.equal(await native.verifyAuthenticodeBatchAsync(tooMany), null);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('native startup_run_keys matches classifyStartupItem contract', async () => {
    const runKeys = await native.readStartupRunKeysAsync();
    assert.ok(runKeys && Array.isArray(runKeys['run-user']?.items) && Array.isArray(runKeys['run-machine']?.items));
    for (const source of ['run-user', 'run-machine']) {
      for (const row of runKeys[source].items) {
        const item = pcStartup.classifyStartupItem('win32', source, row);
        assert.ok(item && typeof item.id === 'string' && item.id.length === 64);
      }
    }
  });

  test('live parity: Rust N-API actually executes natively and matches PowerShell across all 4 modules', async () => {
    const prev = process.env.SYNK_PC_AUDIT_NATIVE;
    try {
      // Explicitly verify every native command returns non-null (allowing explicit policy-store-fallback on MDM/GPO PCs).
      process.env.SYNK_PC_AUDIT_NATIVE = '1';
      assert.ok((await native.readProfileLightAsync()) !== null, 'profile_light must execute natively');
      assert.ok((await native.readProfileSlowAsync()) !== null, 'profile_slow must execute natively');
      await readAndAssertFirewallNativeOrPolicyFallback();
      assert.ok((await native.readSecurityEncryptionAsync()) !== null, 'security_encryption must execute natively');
      assert.ok((await native.readSecurityPortsAsync()) !== null, 'security_ports must execute natively');
      assert.ok((await native.readSecurityScreenLockAsync()) !== null, 'security_screen_lock must execute natively');
      assert.ok((await native.readSecuritySleepAsync()) !== null, 'security_sleep must execute natively');
      assert.ok((await native.readStartupRunKeysAsync()) !== null, 'startup_run_keys must execute natively');

      // 1. pc-profile parity (retry PowerShell once if transient OS load causes a missing drive/failure)
      process.env.SYNK_PC_AUDIT_NATIVE = '0';
      let psProfile = (await pcProfile.createPcProfile({ platform: 'win32' }).refresh({ full: true })).profile;
      if (psProfile.failed.length > 0 || psProfile.drives.unread > 0) {
        psProfile = (await pcProfile.createPcProfile({ platform: 'win32' }).refresh({ full: true })).profile;
      }
      process.env.SYNK_PC_AUDIT_NATIVE = '1';
      const rsProfile = (await pcProfile.createPcProfile({ platform: 'win32' }).refresh({ full: true })).profile;

      assert.deepEqual(rsProfile.os, psProfile.os);
      assert.deepEqual(rsProfile.power, psProfile.power);
      assert.deepEqual(rsProfile.net, psProfile.net);
      assert.equal(rsProfile.tools.wsl, psProfile.tools.wsl);
      assert.deepEqual(rsProfile.drives.shown.map(d => d.letter), psProfile.drives.shown.map(d => d.letter));
      assert.deepEqual(rsProfile.drives.hidden, psProfile.drives.hidden);
      assert.equal(rsProfile.drives.removable, psProfile.drives.removable);
      assert.equal(rsProfile.drives.network, psProfile.drives.network);
      assert.deepEqual(rsProfile.gpu, psProfile.gpu);

      // 2. solio-backup.readEngine parity
      process.env.SYNK_PC_AUDIT_NATIVE = '0';
      const psEngine = await solioBackup.readEngine();
      process.env.SYNK_PC_AUDIT_NATIVE = '1';
      const rsEngine = await solioBackup.readEngine();
      assert.deepEqual(rsEngine, psEngine);

      // 3. pc-security-audit parity
      process.env.SYNK_PC_AUDIT_NATIVE = '0';
      const psSec = await pcSecurity.collectSecurityAudit({ platform: 'win32', timeoutMs: 45000 });
      process.env.SYNK_PC_AUDIT_NATIVE = '1';
      const rsSec = await pcSecurity.collectSecurityAudit({ platform: 'win32', timeoutMs: 45000 });

      const byId = r => Object.fromEntries(r.checks.map(c => [c.id, c]));
      const psMap = byId(psSec);
      const rsMap = byId(rsSec);
      for (const id of ['firewall', 'encryption', 'screenLock', 'sleep']) {
        assert.equal(rsMap[id].status, psMap[id].status, `security check ${id} status mismatch`);
      }
      if (psMap.updates.reason !== 'timeout' && rsMap.updates.reason !== 'timeout') {
        assert.equal(rsMap.updates.status, psMap.updates.status, 'security check updates status mismatch');
        assert.equal(rsMap.updates.details.pending, psMap.updates.details.pending);
      }
      assert.deepEqual(rsMap.firewall.details, psMap.firewall.details);
      assert.deepEqual(rsMap.sleep.details, psMap.sleep.details);
      assert.equal(rsSec.portsComplete, psSec.portsComplete);
      assert.equal(rsMap.ports.status, psMap.ports.status);

      // 4. pc-startup-audit run-user & run-machine exact parity
      const pickRun = r => r.items
        .filter(i => i.source === 'run-user' || i.source === 'run-machine')
        .map(i => ({
          id: i.id,
          source: i.source,
          name: i.name,
          target: i.target,
          pathState: i.pathState,
          signature: i.signature,
          publisher: i.publisher,
          enabled: i.enabled,
          status: i.status,
          reason: i.reason,
        }));
      process.env.SYNK_PC_AUDIT_NATIVE = '0';
      const psStartup = await pcStartup.collectStartupAudit({ platform: 'win32' });
      process.env.SYNK_PC_AUDIT_NATIVE = '1';
      const rsStartup = await pcStartup.collectStartupAudit({ platform: 'win32' });
      assert.deepEqual(pickRun(rsStartup), pickRun(psStartup));
    } finally {
      if (prev === undefined) delete process.env.SYNK_PC_AUDIT_NATIVE;
      else process.env.SYNK_PC_AUDIT_NATIVE = prev;
    }
  });
}
