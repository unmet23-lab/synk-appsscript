'use strict';
// Windows x64 only. A missing or untrusted addon is optional in auto mode.
// A session pins one verified implementation across acquire, use and release.
const { createHash, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_MODULE = path.join(__dirname, 'native', 'pc-audit-win-x64.node');
const DEFAULT_SHA = path.join(__dirname, 'native', 'pc-audit-win-x64.sha256');
const DEFAULT_TIMEOUT_MS = 20000;
const MAX_TIMEOUT_MS = 120000;
const HEX64 = /^[a-f0-9]{64}$/;
const INSTANCE_ID = randomBytes(4).toString('hex');
// The process shares its eight worker slots with the PC checks. A full pool
// answers busy before anything has started. Reads then use their own fallback,
// but these commands have no second engine, so they ask again for a free slot.
const WAITS_FOR_SLOT = /^(?:winlock_|dacl_)/;
const SLOT_RETRY_MS = 25;

let cachedAddon;
let loadAttempted = false;
let loadError;
let cancelSeq = 0;

function assertRegularNonLinkFile(filePath, fsImpl = fs) {
  if (typeof fsImpl.lstatSync !== 'function') return;
  const st = fsImpl.lstatSync(filePath);
  if (!st.isFile() || st.isSymbolicLink()) {
    throw new Error('Invalid pc-audit native module file type');
  }
}

function resolveUnpackedAsarPath(filePath, { fsImpl = fs } = {}) {
  if (typeof filePath !== 'string' || !filePath) return filePath;
  const normalized = path.resolve(filePath);
  const asarToken = `${path.sep}app.asar${path.sep}`;
  const idx = normalized.lastIndexOf(asarToken);
  if (idx === -1) return filePath;

  const unpackedRoot = normalized.slice(0, idx) + `${path.sep}app.asar.unpacked`;
  const relInside = normalized.slice(idx + asarToken.length);
  const unpacked = path.join(unpackedRoot, relInside);

  if (typeof fsImpl.lstatSync === 'function') {
    const parts = relInside.split(path.sep).filter(Boolean);
    let cur = unpackedRoot;
    for (let i = 0; i <= parts.length; i++) {
      if (i > 0) cur = path.join(cur, parts[i - 1]);
      let st;
      try {
        st = fsImpl.lstatSync(cur);
      } catch (err) {
        if (err?.code === 'ENOENT') return filePath;
        throw err;
      }
      if (st.isSymbolicLink()) {
        throw new Error('Invalid pc-audit native module path');
      }
      if (i < parts.length) {
        if (!st.isDirectory()) throw new Error('Invalid pc-audit native module path');
      } else if (!st.isFile()) {
        throw new Error('Invalid pc-audit native module file type');
      }
    }
    return unpacked;
  }

  return typeof fsImpl.existsSync === 'function' && fsImpl.existsSync(unpacked) ? unpacked : filePath;
}

function verifyAndLoadNative({
  modulePath,
  shaPath,
  loader = require,
  fsImpl = fs,
  resolveUnpacked = modulePath === undefined,
  defaultModulePath = DEFAULT_MODULE,
  defaultShaPath = DEFAULT_SHA,
} = {}) {
  const candidatePath = modulePath === undefined ? defaultModulePath : modulePath;
  const resolvedShaPath = shaPath === undefined ? defaultShaPath : shaPath;
  const resolvedModulePath = resolveUnpacked
    ? resolveUnpackedAsarPath(candidatePath, { fsImpl })
    : candidatePath;
  const expected = fsImpl.readFileSync(resolvedShaPath, 'utf8').trim();
  if (!HEX64.test(expected)) {
    throw new Error('Invalid pc-audit native module hash pin');
  }
  assertRegularNonLinkFile(resolvedModulePath, fsImpl);

  const loadAndValidate = () => {
    const addon = loader(resolvedModulePath);
    if (!addon || typeof addon.runAsync !== 'function') {
      throw new Error('Unavailable pc-audit native module async export');
    }
    return addon;
  };

  if (typeof fsImpl.openSync === 'function' && typeof fsImpl.fstatSync === 'function') {
    const fd = fsImpl.openSync(resolvedModulePath, 'r');
    try {
      const fdStat = fsImpl.fstatSync(fd, { bigint: true });
      if (!fdStat.isFile()) {
        throw new Error('Invalid pc-audit native module file type');
      }
      const actual = createHash('sha256').update(fsImpl.readFileSync(fd)).digest('hex');
      if (actual !== expected) {
        throw new Error('Invalid pc-audit native module checksum');
      }
      if (typeof fsImpl.lstatSync === 'function') {
        const pathStat = fsImpl.lstatSync(resolvedModulePath, { bigint: true });
        if (
          !pathStat.isFile()
          || pathStat.isSymbolicLink()
          || pathStat.dev !== fdStat.dev
          || pathStat.ino !== fdStat.ino
          || pathStat.size !== fdStat.size
        ) {
          throw new Error('Invalid pc-audit native module file identity');
        }
      }
      return loadAndValidate();
    } finally {
      if (typeof fsImpl.closeSync === 'function') fsImpl.closeSync(fd);
    }
  }

  const actual = createHash('sha256').update(fsImpl.readFileSync(resolvedModulePath)).digest('hex');
  if (actual !== expected) {
    throw new Error('Invalid pc-audit native module checksum');
  }
  return loadAndValidate();
}

function resetNativeCache() {
  cachedAddon = loadError = undefined;
  loadAttempted = false;
}

function isNativeEnabled(env = process.env, platform = process.platform) {
  return platform === 'win32' && process.arch === 'x64' && env?.SYNK_PC_AUDIT_NATIVE !== '0'
    && env?.SYNK_DESKTOP_NATIVE !== 'off';
}

function nativeError(code, cause) {
  return Object.assign(new Error('Desktop native module failed (' + code + ')', {cause}), {code});
}

function parseAddonResponse(raw) {
  const parsed = typeof raw === 'string' && raw ? JSON.parse(raw) : null;
  if (!parsed || parsed.ok !== true || parsed.data == null) throw nativeError(parsed?.error || 'invalid-reply');
  return parsed.data;
}

function boundedTimeout(value) {
  if (value === 0) return 0;
  return Number.isSafeInteger(value) && value > 0 ? Math.min(value, MAX_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS;
}

function nativeSession({env = process.env, platform = process.platform, addon} = {}) {
  const required = env?.SYNK_DESKTOP_NATIVE === 'require';
  if (!isNativeEnabled(env, platform)) {
    if (required) throw nativeError('unavailable');
    return null;
  }
  if (addon == null) {
    if (!loadAttempted) {
      loadAttempted = true;
      try { cachedAddon = verifyAndLoadNative(); } catch (error) { loadError = error; }
    }
    if (!cachedAddon) {
      if (required) throw nativeError('load-failed', loadError);
      return null;
    }
    addon = cachedAddon;
  }
  const sync = typeof addon === 'function' ? addon : addon.run;
  function call(payload) {
    if (typeof sync !== 'function') throw nativeError('missing-sync-export');
    return parseAddonResponse(sync(JSON.stringify(payload)));
  }

  // Never retry a state-changing command on another engine. Work that finishes
  // after its owner timed out must return any newly acquired handle to the OS.
  async function callAsync(payload, {timeoutMs, signal} = {}) {
    if (typeof addon.runAsync !== 'function') throw nativeError('missing-async-export');
    if (signal?.aborted) throw nativeError('cancelled');
    let timer, onAbort, expired = false;
    async function submit(limit, cancelId) {
      const giveUp = performance.now() + (limit ?? MAX_TIMEOUT_MS);
      let left = limit;
      for (;;) {
        try {
          return parseAddonResponse(await addon.runAsync(
            JSON.stringify({...payload, timeoutMs: left, ...(cancelId ? {cancelId} : {})})));
        } catch (error) {
          if (error?.code !== 'busy' || !WAITS_FOR_SLOT.test(payload.cmd)) throw error;
        }
        await new Promise(resolve => setTimeout(resolve, SLOT_RETRY_MS));
        // Never start late. After a stall this timer can run before the one that reports the timeout.
        const rest = giveUp - performance.now();
        if (signal?.aborted) throw nativeError('cancelled');
        if (expired || rest <= 0) throw nativeError('timeout');
        // The worker counts from its own start, so pass on only the time that is left.
        if (limit !== undefined) left = Math.ceil(rest);
      }
    }
    // Keep the UAC prompt and a normal installation free of implicit deadlines.
    if (payload.cmd === 'winlock_setup_start') return submit();
    const waiting = payload.cmd === 'winlock_setup_wait';
    const limit = waiting && timeoutMs === undefined ? payload.timeoutMs : boundedTimeout(timeoutMs);
    if (limit === 0) throw nativeError('timeout');
    const wantsCancel = signal || (waiting && limit !== undefined) ||
      ['office_scan_jsonl', 'harness_fast_inventory', 'winlock_acquire'].includes(payload.cmd);
    const cancelId = wantsCancel ? 'c_' + process.pid + '_' + INSTANCE_ID + '_' + ++cancelSeq : undefined;
    const work = submit(limit, cancelId).then(result => {
      if (expired && payload.cmd === 'winlock_acquire' && result.token) {
        call({cmd: 'winlock_release', token: result.token});
      }
      return result;
    });
    try {
      const guard = new Promise((_, reject) => {
        function stop(reason) {
          expired = true;
          if (cancelId) {
            try { call({cmd: 'cancel', cancelId}); } catch { /* preserve original reason */ }
          }
          reject(nativeError(reason));
        }
        if (limit !== undefined) {
          timer = setTimeout(() => stop('timeout'), limit);
          timer.unref?.();
        }
        onAbort = () => stop('cancelled');
        if (signal?.aborted) onAbort();
        else signal?.addEventListener('abort', onAbort, {once: true});
      });
      return await Promise.race([work, guard]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }
  return {call, callAsync, required};
}

function runNativeCommand(payload, options = {}) {
  try {
    return nativeSession(options)?.call(payload) ?? null;
  } catch (error) {
    if ((options.env ?? process.env).SYNK_DESKTOP_NATIVE === 'require') throw error;
    return null;
  }
}

async function runNativeCommandAsync(payload, options = {}) {
  try {
    return await nativeSession(options)?.callAsync(payload, options) ?? null;
  } catch (error) {
    if ((options.env ?? process.env).SYNK_DESKTOP_NATIVE === 'require') throw error;
    return null;
  }
}

// Both engines run inside a Worker so even JSON decoding and result preparation
// for very large trees stay outside the Electron event loop.
function harnessFastInventory(root, options) {
  return require('./harness-clean-worker.cjs').runHarness('inventory', root, options);
}

// Synchronous wrappers (for smoke probes and unit tests)
const readProfileLight = opts => runNativeCommand({ cmd: 'profile_light' }, opts);
const readProfileSlow = opts => runNativeCommand({ cmd: 'profile_slow' }, opts);
const readUninstallKey = (key, opts) =>
  typeof key === 'string' && key ? runNativeCommand({ cmd: 'uninstall_key', key }, opts) : null;
const readSecurityPorts = opts => runNativeCommand({ cmd: 'security_ports' }, opts);
const readSecurityScreenLock = opts => runNativeCommand({ cmd: 'security_screen_lock' }, opts);
const readSecuritySleep = opts => runNativeCommand({ cmd: 'security_sleep' }, opts);
const readSecurityFirewall = opts => runNativeCommand({ cmd: 'security_firewall' }, opts);
const readSecurityEncryption = opts => runNativeCommand({ cmd: 'security_encryption' }, opts);
const readSecurityUpdates = opts => runNativeCommand({ cmd: 'security_updates' }, opts);
const verifyAuthenticodeBatch = (paths, opts) =>
  Array.isArray(paths) ? runNativeCommand({ cmd: 'verify_authenticode', paths }, opts) : null;
const readStartupRunKeys = opts => runNativeCommand({ cmd: 'startup_run_keys' }, opts);
const scanOfficeJsonl = (params, opts) =>
  params && typeof params === 'object' && typeof params.top === 'string' && typeof params.tool === 'string'
    ? runNativeCommand({ ...params, cmd: 'office_scan_jsonl' }, opts)
    : null;

// Non-blocking async wrappers executed on dedicated Rust OS worker threads (never starving libuv) with timeout/cancel guards
const readProfileLightAsync = opts =>
  runNativeCommandAsync({ cmd: 'profile_light' }, { timeoutMs: 20000, ...opts });
const readProfileSlowAsync = opts =>
  runNativeCommandAsync({ cmd: 'profile_slow' }, { timeoutMs: 20000, ...opts });
const readUninstallKeyAsync = (key, opts) =>
  typeof key === 'string' && key
    ? runNativeCommandAsync({ cmd: 'uninstall_key', key }, { timeoutMs: 15000, ...opts })
    : Promise.resolve(null);
const readSecurityPortsAsync = opts =>
  runNativeCommandAsync({ cmd: 'security_ports' }, { timeoutMs: 20000, ...opts });
const readSecurityScreenLockAsync = opts =>
  runNativeCommandAsync({ cmd: 'security_screen_lock' }, { timeoutMs: 20000, ...opts });
const readSecuritySleepAsync = opts =>
  runNativeCommandAsync({ cmd: 'security_sleep' }, { timeoutMs: 20000, ...opts });
const readSecurityFirewallAsync = opts =>
  runNativeCommandAsync({ cmd: 'security_firewall' }, { timeoutMs: 20000, ...opts });
const readSecurityEncryptionAsync = opts =>
  runNativeCommandAsync({ cmd: 'security_encryption' }, { timeoutMs: 20000, ...opts });
const readSecurityUpdatesAsync = opts =>
  runNativeCommandAsync({ cmd: 'security_updates' }, { timeoutMs: 20000, ...opts });
const verifyAuthenticodeBatchAsync = (paths, opts) =>
  Array.isArray(paths)
    ? runNativeCommandAsync({ cmd: 'verify_authenticode', paths }, { timeoutMs: 20000, ...opts })
    : Promise.resolve(null);
const readStartupRunKeysAsync = opts =>
  runNativeCommandAsync({ cmd: 'startup_run_keys' }, { timeoutMs: 20000, ...opts });
const scanOfficeJsonlAsync = (params, opts) =>
  params && typeof params === 'object' && typeof params.top === 'string' && typeof params.tool === 'string'
    ? runNativeCommandAsync({ ...params, cmd: 'office_scan_jsonl' }, { timeoutMs: 30000, ...opts })
    : Promise.resolve(null);

module.exports = {
  DEFAULT_MODULE,
  DEFAULT_SHA,
  resolveUnpackedAsarPath,
  verifyAndLoadNative,
  resetNativeCache,
  isNativeEnabled,
  nativeSession,
  harnessFastInventory,
  runNativeCommand,
  runNativeCommandAsync,
  readProfileLight,
  readProfileSlow,
  readUninstallKey,
  readSecurityPorts,
  readSecurityScreenLock,
  readSecuritySleep,
  readSecurityFirewall,
  readSecurityEncryption,
  readSecurityUpdates,
  verifyAuthenticodeBatch,
  readStartupRunKeys,
  scanOfficeJsonl,
  readProfileLightAsync,
  readProfileSlowAsync,
  readUninstallKeyAsync,
  readSecurityPortsAsync,
  readSecurityScreenLockAsync,
  readSecuritySleepAsync,
  readSecurityFirewallAsync,
  readSecurityEncryptionAsync,
  readSecurityUpdatesAsync,
  verifyAuthenticodeBatchAsync,
  readStartupRunKeysAsync,
  scanOfficeJsonlAsync,
};
