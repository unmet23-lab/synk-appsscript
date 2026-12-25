'use strict';
// Shared file/lock/ref primitives. Importing this module starts no backup.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const OID = /^[0-9a-f]{40}$/;
const PREFIX = 'refs/synk-backup/';

function remoteIdentity(url) {
  const match = String(url).trim().match(/^(?:git@github\.com:|https:\/\/github\.com\/)(unmet23-lab\/[A-Za-z0-9_.-]+?)(?:\.git)?$/);
  return match ? match[1] : null;
}
function parseRefs(buffer) {
  return buffer.toString('utf8').split(/\r?\n/).filter(Boolean).map(line => {
    const split = line.search(/\s/), sha = line.slice(0, split), ref = line.slice(split + 1).trim();
    if (!OID.test(sha) || !ref.startsWith('refs/')) throw new Error('INVALID_GIT_REFERENCE');
    return { sha, ref };
  });
}
function replaceFile(temp, file, { beforeRetry = null } = {}) {
  for (let attempt = 1; ; attempt++) {
    try { return fs.renameSync(temp, file); }
    catch (error) {
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || attempt >= 20) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * attempt);
      // The caller may refuse a retry, e.g. when another process wrote the target while it held the lock.
      if (beforeRetry && !beforeRetry()) throw Object.assign(new Error(`REPLACE_TARGET_CHANGED: ${file}`), { code: 'REPLACE_TARGET_CHANGED', cause: error });
    }
  }
}
function atomicJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value, null, 2) + '\n');
  replaceFile(temp, file);
}
// 감싸개가 제한에 백업 나무를 끝내면(TerminateJobObject) 잠금이 남는다. Windows는 PID를 금방 다시 주므로, 그 PID가 다른 프로세스로
// 살아 있으면 다음 실행이 「already-running」으로 조용히 건너뛴다(10-21 09:30 실행이 남긴 PID 45096 잠금). 그래서 PID가 살아 있어도
// 같은 PID로 쓴 영수증(잠금 이름에서 .lock을 뺀 파일)이 running인 채 heartbeat가 45분 넘게 멈췄거나 잠금이 4시간을 넘으면 주인 없는
// 잠금으로 본다. 살아 있는 실행은 heartbeat를 15초마다 쓰고(긴 동기 git 호출 동안 멈춘 가장 긴 틈이 28분), 적용 실행은 24분·확인 실행은
// 3시간에 끝난다(10-21).
const LOCK_HEARTBEAT_STALE_MS = 45 * 60000, LOCK_MAX_AGE_MS = 4 * 3600000;
// 잠금을 만든 직후(openSync 'wx'와 내용 쓰기 사이) 죽으면 0바이트 잠금이 남는다. 주인(pid)을 읽을 수 없어 예전에는 영원히 null이었다(GC8).
// 살아 있는 실행은 만든 즉시 내용을 쓰므로, 비어 있는 채 이만큼 지난 잠금은 주인 없는 잠금으로 보고 회수한다.
const LOCK_EMPTY_STALE_MS = 10 * 60000;
function abandonedLock(file, owner, now = Date.now()) {
  const started = Date.parse(owner.startedAt);
  if (Number.isFinite(started) && now - started > LOCK_MAX_AGE_MS) return true;
  let receipt;
  try { receipt = JSON.parse(fs.readFileSync(file.replace(/\.lock$/, ''), 'utf8')); } catch (_) { return false; }
  const beat = Date.parse(receipt.heartbeatAt || receipt.checkedAt);
  return receipt.pid === owner.pid && receipt.status === 'running' && Number.isFinite(beat) && now - beat > LOCK_HEARTBEAT_STALE_MS;
}
function acquireLock(file, { now = Date.now, emptyStaleMs = LOCK_EMPTY_STALE_MS } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(file, 'wx');
      fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
      fs.closeSync(fd);
      return () => { try {
        const owner = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (owner.pid === process.pid) fs.unlinkSync(file);
      } catch (_) {} };
    } catch (error) {
      if (error.code !== 'EEXIST') throw new Error('GITHUB_LOCK_FAILED');
      let owner, raw, seen;
      try { seen = fs.statSync(file); raw = fs.readFileSync(file, 'utf8'); } catch (_) { return null; }
      if (!raw.trim()) {
        // 빈 잠금: 오래됐을 때만, 다시 봐도 같은 빈 파일(크기 · 시각)일 때만 지운다 — 막 만든 남의 잠금은 건드리지 않는다.
        if (now() - seen.mtimeMs <= emptyStaleMs) return null;
        try {
          const again = fs.statSync(file);
          if (again.size !== seen.size || again.mtimeMs !== seen.mtimeMs || fs.readFileSync(file, 'utf8').trim()) return null;
          fs.unlinkSync(file);
        } catch (_) { return null; }
        continue;
      }
      try { owner = JSON.parse(raw); } catch (_) { return null; }
      if (!Number.isSafeInteger(owner.pid) || owner.pid < 1) return null;
      let alive = true;
      try { process.kill(owner.pid, 0); } catch (probe) { alive = probe.code !== 'ESRCH'; }
      if (alive && !abandonedLock(file, owner)) return null;
      // Re-read before removing only this stale lock; never kill its process.
      let current;
      try { current = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; }
      if (!current || current.pid !== owner.pid || current.startedAt !== owner.startedAt) return null;
      fs.unlinkSync(file);
    }
  }
  return null;
}

// GitHub에 닿는 부름을 몇 분에 걸쳐 네 번까지 다시 하는 함수를 만든다. PC가 붐비면 gh가 첫인사 10초를 넘겨 스스로 포기하는데, 그 한 번으로
// 백업 회차가 통째로 실패로 적혔고, 25초 안에 두 번 더 묻는 것으로는 메모리가 다 찬 고비를 못 넘겼다(12-25).
// 실패한 부름과 기다림에 쓰는 시간은 만든 함수마다 모두 합쳐 limit까지다. 다 쓴 뒤로는 부름마다 한 번씩만 묻는다.
// 묻는 사이 PC가 잠들었다 깨면 시계만 훌쩍 넘어가 있다. 잠든 시간까지 세지 않게 부름 하나는 제 한도(timeout)까지만 센다.
function githubRetry(limit) {
  let left = limit;
  return (call, timeout = limit) => {
    const waits = [5000, 20000, 60000, 120000];
    for (;;) {
      const started = Date.now();
      try { return call(); }
      catch (error) {
        left -= Math.min(Date.now() - started, timeout);
        const wait = Math.min(waits.shift() || 0, left);
        if (wait <= 0) throw error;
        left -= wait;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait);
      }
    }
  };
}

// A repository with no remote still owns local commits. Bind encrypted archives to
// its canonical common directory; an invalid or non-GitHub remote is never local-only.
function localRepositoryIdentity(git) {
  if (git(['remote']).toString('utf8').trim()) return null;
  let common = fs.realpathSync(git(['rev-parse', '--path-format=absolute', '--git-common-dir']).toString('utf8').trim()).replaceAll('\\', '/');
  if (process.platform === 'win32') common = common.toLowerCase();
  return 'local/' + crypto.createHash('sha256').update(common).digest('hex');
}
module.exports = { remoteIdentity, localRepositoryIdentity, parseRefs, replaceFile, atomicJson, acquireLock, abandonedLock, githubRetry, PREFIX, LOCK_EMPTY_STALE_MS };
