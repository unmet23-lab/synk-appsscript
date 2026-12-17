'use strict';
// SYNK 모티프 교차 프로세스 파일 락, 심볼릭 링크 거부, 원자적 파일 쓰기(CA3 · CA8).
// Electron 본체와 최대 4개 외부 MCP 서버 프로세스 간의 Read-Modify-Write 경합을 직렬화한다.

let fs = require('node:fs');
let fsp = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

const DEFAULT_STALE_MS = 15_000;
const DEFAULT_TIMEOUT_MS = 3_000;

/* 메인 프로세스는 여기에 쓰기 확인(write-guard.cjs)의 fs를 넣는다. 이 파일은 asar 밖에서 도는 MCP 서버도 읽으므로 그 모듈을 직접 부르지 않는다 */
function useFs(guarded) { fs = guarded.fs; fsp = guarded.fsp; }

function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex');
}

async function assertNotSymlink(targetPath, { checkParentsUpTo = null } = {}) {
  const resolved = path.resolve(targetPath);
  const stopAt = checkParentsUpTo ? path.resolve(checkParentsUpTo) : null;
  let cur = resolved;

  while (true) {
    try {
      const st = await fsp.lstat(cur);
      if (st.isSymbolicLink()) {
        throw Object.assign(new Error(`Symbolic link forbidden: ${path.basename(cur)}`), { code: 'SYMLINK_FORBIDDEN' });
      }
    } catch (err) {
      if (err?.code === 'SYMLINK_FORBIDDEN') throw err;
      if (err?.code !== 'ENOENT') throw err;
    }
    if (!stopAt || cur.toLowerCase() === stopAt.toLowerCase()) break;
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
}

async function ensureDirSafe(dirPath, rootBoundary = null) {
  await assertNotSymlink(dirPath, { checkParentsUpTo: rootBoundary });
  await fsp.mkdir(dirPath, { recursive: true, mode: 0o700 });
  await assertNotSymlink(dirPath, { checkParentsUpTo: rootBoundary });
}

// beforeRename: 매 rename 시도 바로 앞(동기 구간)에서 부른다. 던지면 임시 파일을 지우고 그 오류를 그대로 올린다
async function atomicWriteFile(targetPath, data, { mode = 0o600, preserveMode = false, rootBoundary = null, beforeRename = null } = {}) {
  const dir = path.dirname(targetPath);
  await ensureDirSafe(dir, rootBoundary);
  await assertNotSymlink(targetPath, { checkParentsUpTo: rootBoundary });

  let writeMode = mode;
  if (preserveMode) {
    try {
      const st = await fsp.lstat(targetPath);
      if (st.isSymbolicLink()) {
        throw Object.assign(new Error('Symbolic link forbidden'), { code: 'SYMLINK_FORBIDDEN' });
      }
      writeMode = st.mode & 0o777;
    } catch (err) {
      if (err?.code === 'SYMLINK_FORBIDDEN') throw err;
      if (err?.code !== 'ENOENT') throw err;
    }
  }

  const tmpName = `.${path.basename(targetPath)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');

  try {
    const fh = await fsp.open(tmpPath, 'wx', writeMode);
    try {
      await fh.writeFile(buf);
      await fh.sync();
    } finally {
      await fh.close();
    }
    if (process.platform !== 'win32') {
      try { await fsp.chmod(tmpPath, writeMode); } catch { /* best-effort on POSIX */ }
    }
    // Windows에서 짧은 파일 점유(EPERM/EBUSY)에 대비해 원자 rename 3회 재시도
    // beforeRename이 있으면 확인 직후 이벤트 루프를 양보하지 않도록 동기 renameSync로 교체한다(Pick wiring GA4)
    let lastErr = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      if (typeof beforeRename === 'function') beforeRename();
      try {
        if (typeof beforeRename === 'function') fs.renameSync(tmpPath, targetPath);
        else await fsp.rename(tmpPath, targetPath);
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if ((err?.code === 'EPERM' || err?.code === 'EBUSY') && attempt < 3) {
          await delay(25 * (attempt + 1));
          continue;
        }
        throw err;
      }
    }
    if (lastErr) throw lastErr;
  } catch (err) {
    try { await fsp.unlink(tmpPath); } catch { /* cleanup best-effort */ }
    throw err;
  }
}

async function readJsonSafe(targetPath, fallback = null, { strict = false } = {}) {
  try {
    await assertNotSymlink(targetPath);
    const raw = await fsp.readFile(targetPath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err?.code === 'ENOENT') return fallback;
    if (err?.code === 'SYMLINK_FORBIDDEN') throw err;
    // GB14: tokens.json 같은 중요 원장은 I/O·파싱 오류 시 빈 fallback으로 덮어쓰지 않고 오류를 전파한다!
    if (strict) throw err;
    return fallback;
  }
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

async function withFileLock(lockPath, fn, { staleMs = DEFAULT_STALE_MS, timeoutMs = DEFAULT_TIMEOUT_MS, rootBoundary = null } = {}) {
  const dir = path.dirname(lockPath);
  await ensureDirSafe(dir, rootBoundary);
  await assertNotSymlink(lockPath, { checkParentsUpTo: rootBoundary });

  const token = `${process.pid}-${randomBytes(8).toString('hex')}`;
  const start = Date.now();
  let waitMs = 15;
  let acquired = false;

  while (!acquired) {
    try {
      const fh = await fsp.open(lockPath, 'wx', 0o600);
      try {
        await fh.writeFile(JSON.stringify({ pid: process.pid, token, created_at: Date.now() }) + '\n', 'utf8');
      } finally {
        await fh.close();
      }
      acquired = true;
    } catch (err) {
      // B7: Windows NTFS DELETE_PENDING 경합 시 EPERM/EACCES도 시간 한도 내 재시도
      const retryable = err?.code === 'EEXIST' || (process.platform === 'win32' && (err?.code === 'EPERM' || err?.code === 'EACCES'));
      if (!retryable) throw err;

      // GB2/CB8/GB3/CB2: 살아 있는 소유 프로세스 보호 + 전용 .reap 락으로 스테일 회수 + 무한루프 방지(항상 타임아웃/대기 경로 통과!)
      let reaped = false;
      if (err?.code === 'EEXIST') {
        try {
          const st = await fsp.lstat(lockPath);
          if (st.isSymbolicLink()) {
            throw Object.assign(new Error('Lock symlink forbidden'), { code: 'SYMLINK_FORBIDDEN' });
          }
          let createdAt = st.mtimeMs;
          let staleToken = null;
          let ownerPid = null;
          try {
            const parsed = JSON.parse(await fsp.readFile(lockPath, 'utf8'));
            if (Number.isFinite(parsed?.created_at)) createdAt = parsed.created_at;
            if (typeof parsed?.token === 'string') staleToken = parsed.token;
            if (Number.isInteger(parsed?.pid)) ownerPid = parsed.pid;
          } catch { /* use mtime */ }
          const ageMs = Date.now() - Math.max(createdAt, st.mtimeMs);
          // GB3: 소유 PID가 살아 있으면 4배 유예(최소 60초) 전에는 회수하지 않음(절전/지연 중 이중 쓰기 방지)
          const effectiveStaleMs = (ownerPid && isPidAlive(ownerPid)) ? Math.max(staleMs * 4, 60_000) : staleMs;
          if (ageMs > effectiveStaleMs) {
            const reapPath = `${lockPath}.reap`;
            let reapFh = null;
            try {
              reapFh = await fsp.open(reapPath, 'wx', 0o600);
              try {
                const st2 = await fsp.lstat(lockPath);
                let createdAt2 = st2.mtimeMs;
                let token2 = null;
                let pid2 = null;
                try {
                  const p2 = JSON.parse(await fsp.readFile(lockPath, 'utf8'));
                  if (Number.isFinite(p2?.created_at)) createdAt2 = p2.created_at;
                  if (typeof p2?.token === 'string') token2 = p2.token;
                  if (Number.isInteger(p2?.pid)) pid2 = p2.pid;
                } catch { /* keep mtime */ }
                const age2 = Date.now() - Math.max(createdAt2, st2.mtimeMs);
                const eff2 = (pid2 && isPidAlive(pid2)) ? Math.max(staleMs * 4, 60_000) : staleMs;
                if (age2 > eff2 && (!staleToken || token2 === staleToken)) {
                  await fsp.unlink(lockPath);
                  reaped = true;
                }
              } catch (innerErr) {
                if (innerErr?.code === 'ENOENT') reaped = true;
              }
            } catch (reapErr) {
              if (reapErr?.code === 'EEXIST') {
                try {
                  const rst = await fsp.lstat(reapPath);
                  if (Date.now() - rst.mtimeMs > staleMs) await fsp.unlink(reapPath);
                } catch { /* ignore */ }
              }
            } finally {
              if (reapFh) {
                try { await reapFh.close(); } catch { /* ignore */ }
                try { await fsp.unlink(reapPath); } catch { /* ignore */ }
              }
            }
          }
        } catch (statErr) {
          if (statErr?.code === 'SYMLINK_FORBIDDEN') throw statErr;
          if (statErr?.code === 'ENOENT') reaped = true;
        }
      }

      // CB2: 회수 실패나 ENOENT가 반복돼도 반드시 시간 한도(timeoutMs)를 검사해 CPU 무한루프 차단!
      if (Date.now() - start >= timeoutMs) {
        throw Object.assign(new Error('Could not acquire Motif file lock within timeout'), { code: 'LOCK_TIMEOUT' });
      }
      if (!reaped) {
        await delay(waitMs);
        waitMs = Math.min(120, Math.round(waitMs * 1.6));
      }
    }
  }

  // GB3: 락 보유 중 주기적으로 mtime을 갱신해 긴 작업 중 오탐 회수를 방지
  const heartbeatIntervalMs = Math.max(2000, Math.floor(staleMs / 3));
  const heartbeat = setInterval(() => {
    const nowSec = new Date();
    void fsp.utimes(lockPath, nowSec, nowSec).catch(() => {});
  }, heartbeatIntervalMs);
  if (typeof heartbeat.unref === 'function') heartbeat.unref();

  try {
    return await fn();
  } finally {
    clearInterval(heartbeat);
    // 자신이 소유한 락만 해제
    try {
      const raw = await fsp.readFile(lockPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed?.token === token) {
        await fsp.unlink(lockPath);
      }
    } catch { /* already cleaned */ }
  }
}

module.exports = {
  useFs,
  sha256Hex,
  assertNotSymlink,
  ensureDirSafe,
  atomicWriteFile,
  readJsonSafe,
  withFileLock,
};
