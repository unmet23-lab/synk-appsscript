'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const {
  SCHEMA,
  BINARY_NAME,
  sha256,
  sourceDigest,
  defaultInstallDir,
} = require('../remote-ops-go/install.cjs');

const HEX64 = /^[0-9a-f]{64}$/;

/**
 * 설치된 Go 단일 정적 바이너리(synk-remote-ops.exe)의 소스 해시 · 실행 파일 SHA-256 무결성을 검증한다.
 * SYNK_REMOTE_OPS_GO=0 이거나 미설치 · 해시 불일치 · 손상 시 null을 돌려줘 호출부가 기존 Node 경로로 안전 폴백한다.
 */
function resolveActiveDir(installDir) {
  const currentLink = path.join(installDir, 'current');
  let linkSt = null;
  try {
    linkSt = fs.lstatSync(currentLink);
  } catch (err) {
    if (err && err.code === 'ENOENT') return installDir;
    return null;
  }
  if (!linkSt.isSymbolicLink()) return null;
  let realBase;
  let realTarget;
  try {
    realBase = fs.realpathSync(installDir);
    realTarget = fs.realpathSync(currentLink);
  } catch {
    return null;
  }
  const releasesRoot = path.join(realBase, 'releases') + path.sep;
  if (!realTarget.startsWith(releasesRoot)) return null;
  return realTarget;
}

function verifiedBinary(opts = {}) {
  const env = opts.env || process.env;
  if (env.SYNK_REMOTE_OPS_GO === '0') return null;

  const installDir = opts.installDir
    ? path.resolve(opts.installDir)
    : env.SYNK_REMOTE_OPS_GO_DIR
      ? path.resolve(env.SYNK_REMOTE_OPS_GO_DIR)
      : defaultInstallDir();
  const activeDir = resolveActiveDir(installDir);
  if (!activeDir) return null;
  const metaPath = path.join(activeDir, 'installed.json');
  const binPath = path.join(activeDir, BINARY_NAME);

  let metaSt;
  try {
    metaSt = fs.lstatSync(metaPath);
  } catch {
    return null;
  }
  if (!metaSt.isFile() || metaSt.isSymbolicLink()) {
    return null;
  }

  let meta;
  try {
    meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch {
    return null;
  }
  if (
    !meta ||
    typeof meta !== 'object' ||
    meta.schema !== SCHEMA ||
    !HEX64.test(String(meta.sourceSha256 || '')) ||
    !HEX64.test(String(meta.exeSha256 || ''))
  ) {
    return null;
  }

  let currentSourceSha;
  try {
    currentSourceSha = sourceDigest();
  } catch {
    return null;
  }
  if (meta.sourceSha256 !== currentSourceSha) {
    return null;
  }

  let st;
  try {
    st = fs.lstatSync(binPath);
  } catch {
    return null;
  }
  if (!st.isFile() || st.isSymbolicLink()) {
    return null;
  }

  let actualExeSha;
  try {
    actualExeSha = sha256(fs.readFileSync(binPath));
  } catch {
    return null;
  }
  if (actualExeSha !== meta.exeSha256) {
    return null;
  }

  return binPath;
}

function isAvailable(opts = {}) {
  return verifiedBinary(opts) !== null;
}

function invokeGo(subcommand, payload, opts = {}) {
  const bin = verifiedBinary(opts);
  if (!bin) return null;

  const reqTimeout = Number(payload?.overallTimeoutMs || payload?.timeoutMs || opts.timeoutMs || 240_000);
  const outerTimeout = Math.max(15_000, (Number.isFinite(reqTimeout) && reqTimeout > 0 ? reqTimeout : 240_000) + 15_000);
  const outHint = Number(payload?.maxStdoutBytes || 0) + Number(payload?.maxStderrBytes || 0);
  const maxBuffer = opts.maxBuffer || Math.max(64 * 1024 * 1024, (Number.isFinite(outHint) && outHint > 0 ? outHint : 0) + 16 * 1024 * 1024);

  const input = payload === undefined ? '' : JSON.stringify(payload);
  const r = spawnSync(bin, [subcommand], {
    input,
    encoding: 'utf8',
    windowsHide: true,
    timeout: outerTimeout,
    maxBuffer,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  if (r.error || r.signal) return null;

  let parsed;
  try {
    parsed = JSON.parse(r.stdout || '');
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  return parsed;
}

function version(opts = {}) {
  return invokeGo('version', undefined, opts);
}

function pullRpc(req, opts = {}) {
  return invokeGo('pull-rpc', req, opts);
}

function batchHash(req, opts = {}) {
  return invokeGo('batch-hash', req, opts);
}

function syncBundle(req, opts = {}) {
  return invokeGo('sync-bundle', req, opts);
}

function probeSlots(req, opts = {}) {
  return invokeGo('probe-slots', req, opts);
}

module.exports = {
  isAvailable,
  verifiedBinary,
  version,
  pullRpc,
  batchHash,
  syncBundle,
  probeSlots,
};
