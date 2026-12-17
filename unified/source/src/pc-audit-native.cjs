'use strict';
// 솔리오 데스크톱 Windows PC 점검 · 백업 탐지 Rust N-API 애드온 로더.
// SHA-256 무결성을 확인한 뒤에만 .node 모듈을 불러오고, 누락 · 해시 불일치 ·
// 환경 비활성화(SYNK_PC_AUDIT_NATIVE=0) · 타임아웃 · 개별 API 오류 시 예외 없이 null을 반환해
// 호출부가 기존 PowerShell 경로로 안전하게 폴백하게 한다.
const { createHash, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_MODULE = path.join(__dirname, 'native', 'pc-audit-win-x64.node');
const DEFAULT_SHA = path.join(__dirname, 'native', 'pc-audit-win-x64.sha256');
const DEFAULT_TIMEOUT_MS = 20000;
const MAX_TIMEOUT_MS = 120000;
const HEX64 = /^[a-f0-9]{64}$/;
const INSTANCE_ID = randomBytes(4).toString('hex');

let cachedAddon;
let loadAttempted = false;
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

function getAddon() {
  if (loadAttempted) return cachedAddon;
  loadAttempted = true;
  try {
    cachedAddon = verifyAndLoadNative();
  } catch {
    cachedAddon = null;
  }
  return cachedAddon;
}

function resetNativeCache() {
  cachedAddon = undefined;
  loadAttempted = false;
}

function isNativeEnabled(env = process.env, platform = process.platform) {
  return platform === 'win32' && env?.SYNK_PC_AUDIT_NATIVE !== '0';
}

function parseAddonResponse(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.ok !== true) return null;
    return parsed.data ?? null;
  } catch {
    return null;
  }
}

function boundedTimeout(value, fallback = DEFAULT_TIMEOUT_MS) {
  if (value === 0) return 0;
  return Number.isSafeInteger(value) && value > 0 ? Math.min(value, MAX_TIMEOUT_MS) : fallback;
}

function runNativeCommand(payload, { env = process.env, platform = process.platform, addon } = {}) {
  if (!isNativeEnabled(env, platform)) return null;
  try {
    const target = addon ?? getAddon();
    const fn = typeof target === 'function' ? target : typeof target?.run === 'function' ? target.run : null;
    if (!fn) return null;
    return parseAddonResponse(fn(JSON.stringify(payload)));
  } catch {
    return null;
  }
}

async function runNativeCommandAsync(
  payload,
  { env = process.env, platform = process.platform, addon, timeoutMs = DEFAULT_TIMEOUT_MS, signal } = {},
) {
  if (!isNativeEnabled(env, platform) || signal?.aborted) return null;
  let target;
  try {
    target = addon ?? getAddon();
  } catch {
    return null;
  }
  if (!target) return null;

  // Never fall back to synchronous invocation inside runNativeCommandAsync so the main thread cannot block.
  const asyncFn = typeof target.runAsync === 'function' ? target.runAsync : null;
  if (!asyncFn) return null;

  const limit = boundedTimeout(timeoutMs, DEFAULT_TIMEOUT_MS);
  if (limit === 0) return null;
  const wantsCancel = Boolean(signal || payload?.cmd === 'office_scan_jsonl' || payload?.cmd === 'token_scan_jsonl');
  const cancelId = wantsCancel ? `c_${process.pid}_${INSTANCE_ID}_${++cancelSeq}` : undefined;
  let encoded;
  try {
    encoded = JSON.stringify({ ...payload, timeoutMs: limit, ...(cancelId ? { cancelId } : {}) });
  } catch {
    return null;
  }

  if (signal?.aborted) return null;
  let workPromise;
  try {
    workPromise = Promise.resolve(asyncFn(encoded));
  } catch {
    return null;
  }
  // Attach rejection handler immediately so late rejections after timeout never surface as unhandled.
  const safeWork = workPromise.then(parseAddonResponse, () => null);
  const cancelNative = () => {
    if (!cancelId) return;
    const syncFn = typeof target === 'function' ? target : typeof target?.run === 'function' ? target.run : null;
    if (!syncFn) return;
    try { syncFn(JSON.stringify({ cmd: 'cancel', cancelId })); } catch { /* ignore */ }
  };

  let timer = null;
  let onAbort = null;
  try {
    const guard = new Promise(resolve => {
      timer = setTimeout(() => { cancelNative(); resolve(null); }, limit);
      timer.unref?.();
      if (signal) {
        onAbort = () => { cancelNative(); resolve(null); };
        if (signal.aborted) onAbort();
        else signal.addEventListener('abort', onAbort, { once: true });
      }
    });
    return await Promise.race([safeWork, guard]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener('abort', onAbort);
  }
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
const scanTokenJsonl = (jobs, opts) =>
  Array.isArray(jobs) ? runNativeCommand({ cmd: 'token_scan_jsonl', jobs }, opts) : null;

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
const scanTokenJsonlAsync = (jobs, opts) =>
  Array.isArray(jobs)
    ? runNativeCommandAsync({ cmd: 'token_scan_jsonl', jobs }, { timeoutMs: 60000, ...opts })
    : Promise.resolve(null);

module.exports = {
  DEFAULT_MODULE,
  DEFAULT_SHA,
  resolveUnpackedAsarPath,
  verifyAndLoadNative,
  resetNativeCache,
  isNativeEnabled,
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
  scanTokenJsonl,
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
  scanTokenJsonlAsync,
};
