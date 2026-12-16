'use strict';

const {
  EXIT, LoopExit, LOOP_DIR, isSafeRel, isSanctuaryPath, sanctuaryMatch, samePath,
  assertNoLinkedAncestors, newRunId, RUN_ID_RE, diskRel,
} = require('./sanctuary.cjs');

const { acquireWalLock, releaseWalLock } = require('./wal-lock.cjs');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { runNativeCommandSync, prepareWalProcess } = require('../lib/cortex-native-bridge.cjs');
const { recordWalUsage } = require('./wal-telemetry.cjs');
const acl = require('./win32-acl.cjs');
const legacyWal = () => require('./win32-wal-legacy.cjs');

/** GB8: 디렉터리 fsync 미지원만 넘기고 실제 동기화 실패는 던진다. */
function fsyncDir(dir) {
  if (process.platform === 'win32') return;
  const unsupported = (e) => ['EINVAL', 'EBADF', 'EISDIR', 'EPERM'].includes(e.code);
  let fd;
  try { fd = fs.openSync(dir, 'r'); } catch (e) { if (unsupported(e)) return; throw e; }
  try { fs.fsyncSync(fd); } catch (e) { if (!unsupported(e)) throw e; } finally { fs.closeSync(fd); }
}

function writeJsonSync(file, data) {
  const tmp = file + '.' + crypto.randomUUID() + '.tmp';
  const fd = fs.openSync(tmp, 'wx', 0o600);
  try {
    try { fs.writeFileSync(fd, JSON.stringify(data, null, 2)); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
    fsyncDir(path.dirname(file));
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
}

class SimulatedCrash extends Error { constructor(at) { super(`simulated crash after ${at}`); this.code = 'SIMULATED_CRASH'; } }

function walDirFor(repoRoot, runId) { return path.join(repoRoot, LOOP_DIR, `wal-${runId}`); }

/**
 * 6단계 WAL 반입.
 * @param {object} o
 * @param {string} o.repoRoot
 * @param {string} o.runId
 * @param {{rel:string, op:'CREATE'|'MODIFY'|'DELETE', baseStartHash:string|null, sourcePath?:string}[]} o.entries
 * @param {string} [o.__testCrashAfter] 예: 'NEW_LINKED:0' — 그 WAL 기록 직후 프로세스 사망을 흉내 낸다.
 * @param {boolean} [o.__testNativeCrash] 네이티브 프로세스를 실제 종료시켜 복구를 시험한다.
 * @returns {{code:number, walDir:string, imported?:string[], reason?:string, recovery?:object}}
 */
function commitWithWal(options) { return commitChecked(options); }

// Reuse the full validation path even when startup overlaps the last checks.
function prepareSingleCommit() {
  const child = prepareWalProcess();
  if (!child) return null;
  let used = false;
  async function commit(options) {
    if (used) throw new Error('CORTEX_WAL_ALREADY_USED');
    used = true;
    try { return await commitChecked(options, child); }
    finally { await child.close(); }
  }
  return { commit, close() { used = true; return child.close(); } };
}

function commitChecked({ repoRoot, runId = newRunId(), entries = [], __testCrashAfter, __testNativeCrash = false, __testBeforeCommitted, __testAfterCommitted, platform = process.platform, timeoutMs } = {}, prepared) {
  const root = path.resolve(repoRoot);
  if (!RUN_ID_RE.test(String(runId))) throw new LoopExit(EXIT.ARG, 'bad_run_id', { runId });
  const walDir = walDirFor(root, runId);
  // GF13: 원본이나 WAL 폴더를 건드리기 전에 항목 형식을 모두 본다
  for (const e of entries) {
    const bad = !['CREATE', 'MODIFY', 'DELETE'].includes(e && e.op) ? 'op'
      : e.op !== 'CREATE' && !/^[0-9a-f]{64}$/i.test(String(e.baseStartHash ?? '')) ? 'baseStartHash'
        : e.op !== 'DELETE' && !(typeof e.sourcePath === 'string' && fs.statSync(e.sourcePath, { throwIfNoEntry: false })?.isFile()) ? 'sourcePath'
          : e.op !== 'DELETE' && !/^[0-9a-f]{64}$/i.test(String(e.sourceHash ?? '')) ? 'sourceHash' : null; // GA5·GA25: 동결 해시 없는 반입은 받지 않는다
    if (bad) throw new LoopExit(EXIT.ARG, 'bad_entry', { rel: e && e.rel, field: bad });
  }
  assertNoLinkedAncestors(root, `${path.relative(root, walDir)}/x`);
  const seen = new Set();
  const normalized = entries.map(e => {
    const rel = diskRel(e.rel ?? e.targetRelPath);
    const windows = (platform || process.platform) === 'win32';
    const key = windows ? rel.normalize('NFC').toLowerCase() : rel;
    if (windows && rel.split('/').some(part => /^\.*(?:git|gi[0-9a-f]{4})~/i.test(part))) {
      throw new LoopExit(EXIT.ARG, 'unsafe_path', { rel, walDir });
    }
    if (seen.has(key)) throw new LoopExit(EXIT.ARG, 'duplicate_path', { rel, walDir });
    if (!isSafeRel(rel) || /:|\/$/.test(rel) || /^(?:\.git|\.tmp\/워커검수루프)(?:\/|$)/i.test(rel)) {
      throw new LoopExit(EXIT.ARG, 'unsafe_path', { rel });
    }
    if (isSanctuaryPath(rel)) throw new LoopExit(EXIT.ARG, 'sanctuary_path', { rel, rule: sanctuaryMatch(rel) });
    assertNoLinkedAncestors(root, rel);
    seen.add(key);
    return {
      rel, op: e.op, baseStartHash: e.op === 'CREATE' ? null : String(e.baseStartHash).toLowerCase(),
      baseStartFileId: e.baseStartFileId ?? e.baseFileId ?? e.fileId,
      sourcePath: e.op === 'DELETE' ? undefined : path.resolve(e.sourcePath),
      sourceHash: e.sourceHash, mode: Number.isInteger(e.mode) ? e.mode : undefined,
    };
  });
  for (const key of seen) {
    for (let i = key.indexOf('/'); i !== -1; i = key.indexOf('/', i + 1)) {
      if (seen.has(key.slice(0, i))) throw new LoopExit(EXIT.ARG, 'unsafe_path', { rel: key, walDir });
    }
  }
  const legacy = () => legacyWal().commitLegacy({ root, walDir, runId, entries: normalized,
    __testCrashAfter, __testBeforeCommitted, __testAfterCommitted, platform });
  // Existing in-process test fixtures use callbacks and SimulatedCrash. An
  // explicit native crash test instead terminates the subprocess without a frame.
  if ((platform || process.platform) !== process.platform
      || typeof __testBeforeCommitted === 'function' || typeof __testAfterCommitted === 'function'
      || (__testCrashAfter && !__testNativeCrash)) return legacy();
  const payload = { runId: String(runId), entries: normalized, __testCrashAfter };
  const fresh = () => runWal('wal-commit', root, payload, legacy, timeoutMs);
  if (!prepared || normalized.length !== 1 || __testCrashAfter || __testNativeCrash || timeoutMs !== undefined)
    return finishCommit(fresh(), walDir);
  return finishPrepared(prepared, root, payload, fresh, walDir);
}

async function finishPrepared(prepared, root, payload, fresh, walDir) {
  let frame;
  try {
    frame = await prepared.submit(root, payload);
  } catch (error) {
    if (error.code === 'CORTEX_NATIVE_MUTATING_CRASH_RECOVERY_REQUIRED') recordWalUsage('native');
    throw error;
  }
  // An unused child did no work. runWal accounts for its replacement.
  if (frame === null) return finishCommit(fresh(), walDir);
  recordWalUsage('native');
  return finishCommit(walResult(frame), walDir);
}

function finishCommit(result, walDir) {
  if (result.code === EXIT.ARG || result.code === EXIT.SCOPE) {
    const meta = { walDir: result.walDir ?? walDir, recovery: result.recovery };
    throw Object.assign(new LoopExit(result.code, result.reason, { ...result.detail, ...meta }), meta);
  }
  return result;
}

function runWal(cmd, workspaceRoot, payload, jsFallback, timeoutMs = 120000) {
  // jsFallback이 예외를 던진 경우도 실행이다. 공용 브리지의 다른 명령과 합산하지 않는다.
  let frame, engine;
  try {
    frame = runNativeCommandSync({ cmd, workspaceRoot, payload, isMutating: true, timeoutMs,
      jsFallback(...args) {
        engine = 'fallback';
        return jsFallback(...args);
      },
    });
    engine ??= frame.meta?.engine === 'rust' ? 'native' : 'fallback';
  } catch (e) {
    if (e.code === 'CORTEX_NATIVE_MUTATING_CRASH_RECOVERY_REQUIRED') engine ??= 'native';
    throw e;
  } finally {
    // require 모드에서 바이너리가 없어 시작조차 못한 경우는 증빙이 아니다.
    if (engine) recordWalUsage(engine);
  }
  return walResult(frame);
}

function walResult(frame) {
  if (!Number.isInteger(frame.result?.code) || (frame.meta.engine === 'rust' && frame.exitCode !== frame.result.code)) {
    const code = 'CORTEX_NATIVE_MUTATING_CRASH_RECOVERY_REQUIRED';
    throw Object.assign(new Error(code, { cause: new Error(frame.error || 'invalid WAL response') }), { code });
  }
  return frame.result;
}

/**
 * 마지막 확정 WAL 단계로 결정론 역순 롤백·크래시 복구 (설계서 6-2절 3번).
 * 반입 뒤 사용자가 고치거나 지운 파일은 절대 옛 백업으로 덮거나 되살리지 않는다.
 * @returns {{code:number, items:object[], walDir:string}}
 */
function recoverOrRollbackWal({ walDir, repoRoot, runId, platform = process.platform, timeoutMs, __testCrashAfter } = {}) {
  const dir = path.resolve(walDir || walDirFor(path.resolve(repoRoot), runId));
  // GF5: 잠금을 만들거나 지우기 전에, 정본 자리 <repoRoot>/.tmp/워커검수루프/wal-<runId>(링크 아님)인지부터 본다
  const base = repoRoot ? path.resolve(repoRoot) : path.resolve(dir, '..', '..', '..');
  const id = path.basename(dir).replace(/^wal-/, '');
  let canonicalDir = RUN_ID_RE.test(id) && samePath(dir, walDirFor(base, id));
  if (canonicalDir) { try { assertNoLinkedAncestors(base, `${path.relative(base, dir)}/x`); } catch { canonicalDir = false; } }
  if (!canonicalDir) return { code: EXIT.ARG, walDir: dir, items: [], note: 'manifest_repo_mismatch' };
  if ((platform || process.platform) !== process.platform) return legacyWal().recoverLegacy(dir, base, platform);
  return runWal('wal-recover', base, { walDir: dir, runId: id, __testCrashAfter },
    () => legacyWal().recoverLegacy(dir, base, platform), timeoutMs);
}

module.exports = {
  ...acl, runWal, commitWithWal, prepareSingleCommit, recoverOrRollbackWal, acquireWalLock, releaseWalLock, fsyncDir,
  SimulatedCrash, walDirFor, writeJsonSync,
};
