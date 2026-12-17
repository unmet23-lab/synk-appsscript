'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const execFile = require('node:util').promisify(require('node:child_process').execFile);
const { createHash, randomUUID, randomInt } = require('node:crypto');
const { setTimeout: delay, setImmediate: nextTurn } = require('node:timers/promises');
const { DatabaseSync } = require('node:sqlite');

const sha256 = value => createHash('sha256').update(value).digest('hex');
function normalizeAccountDir(folder) {
  let real;
  try { real = fs.realpathSync.native(folder); } catch { real = path.resolve(folder); }
  return process.platform === 'win32' ? real.toLowerCase() : real;
}
const accountKeyOf = folder => sha256(normalizeAccountDir(folder)).slice(0, 32);
function subscriptionsRoot(real) {
  const parent = path.dirname(real);
  return path.basename(parent) === 'accounts' ? path.dirname(parent) : null;
}
function safeDirectory(dir) {
  const stat = fs.lstatSync(dir, { throwIfNoEntry: false });
  return stat?.isDirectory() && !stat.isSymbolicLink() && (!process.getuid || stat.uid === process.getuid());
}

function lockDirectory(real) {
  const root = subscriptionsRoot(real);
  if (root) return path.join(root, '.locks');
  try {
    fs.accessSync(real, fs.constants.W_OK);
    return path.join(real, '.synk-auth-locks');
  } catch (e) {
    if (!['ENOENT', 'EACCES', 'EPERM', 'EROFS'].includes(e.code)) throw e;
    return path.join(os.homedir(), '.synk-claude-auth-locks');
  }
}

function defaultDbPath(folder, { dbPath } = {}) {
  dbPath ||= path.join(lockDirectory(normalizeAccountDir(folder)), 'claude-auth-state.sqlite');
  const dir = path.dirname(dbPath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!safeDirectory(dir)) throw new Error('unsafe-root');
  return dbPath;
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; }
}

// 프로세스 조회는 쓰기 잠금을 잡기 전에 끝낸다. 조회할 수 없는 PID는 생존 판정을 우선한다.
async function getProcStartsAsync(pids, { signal, background = false } = {}) {
  const ids = [...new Set(pids.filter(pid => Number.isSafeInteger(pid) && pid > 0))];
  const starts = new Map();
  if (!ids.length) return starts;
  if (process.platform === 'linux') {
    await Promise.all(ids.map(async pid => {
      try {
        const stat = await fs.promises.readFile(`/proc/${pid}/stat`, { encoding: 'utf8', signal });
        const start = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19];
        if (start) starts.set(pid, start);
      } catch { /* 조회 중에 끝났거나 권한이 없다. */ }
    }));
    return starts;
  }
  const win = process.platform === 'win32';
  try {
    // execFile의 timeout 타이머도 종료를 붙잡으므로 자체적으로 unref되는 시한을 쓴다.
    const deadline = AbortSignal.timeout(win ? 10000 : 5000);
    const options = { signal: signal ? AbortSignal.any([signal, deadline]) : deadline, killSignal: 'SIGKILL' };
    const pending = win
      ? execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        `@(${ids.join(',')}) | ForEach-Object { try { "$_=$((Get-Process -Id $_ -ErrorAction Stop).StartTime.ToUniversalTime().Ticks)" } catch {} }`],
        { ...options, windowsHide: true })
      : execFile('/bin/ps', ['-o', 'pid=,lstart=', '-p', ids.join(',')],
        { ...options, env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' } });
    if (background) {
      pending.child.unref();
      for (const stream of pending.child.stdio) stream?.unref?.();
    }
    const { stdout } = await pending;
    for (const line of stdout.split(/\r?\n/)) {
      const match = (win ? /^(\d+)=(\d+)$/ : /^(\d+)\s+(.+)$/).exec(line.trim());
      if (match) starts.set(Number(match[1]), match[2]);
    }
  } catch { /* 조회 실패만으로 살아 있는 세션을 지우지 않는다. */ }
  return starts;
}

let cachedOwnStart = null;
let ownStartJob = null;
const injectedJobs = new WeakMap();

function startOwnProcStartBackfill(lookup) {
  const native = lookup === getProcStartsAsync;
  const pending = native ? ownStartJob : injectedJobs.get(lookup);
  if (pending) return pending;

  const controller = new AbortController();
  const { signal } = controller;
  const job = { holders: new Set(), abort() { clearJob(); controller.abort(); } };
  function clearJob() {
    if (native && ownStartJob === job) ownStartJob = null;
    if (!native && injectedJobs.get(lookup) === job) injectedJobs.delete(lookup);
    job.holders.clear();
  }
  if (native) ownStartJob = job;
  else injectedJobs.set(lookup, job);
  job.promise = (async () => {
    try {
      // 바로 반납하는 CLI는 자식 프로세스를 띄우는 비용도 들이지 않는다.
      if (native) await nextTurn(undefined, { signal, ref: false });
      const starts = await lookup([process.pid], { signal, background: true });
      const start = starts.get(process.pid);
      if (signal.aborted || start == null) return null;
      const value = String(start);
      if (native) cachedOwnStart = value;
      return value;
    } catch { return null; }
    finally { clearJob(); }
  })();
  return job;
}

function gone(row, ctx) {
  if (!ctx.isPidAlive(row.pid)) return true;
  if (row.proc_start == null) return false;
  // 조회 도중 같은 PID에 새 주인이 등록됐으면 앞 주인의 조회 결과를 적용하지 않는다.
  if (!ctx.getProcStart && row.pid !== process.pid && !ctx.observed.has(`${row.pid}:${row.proc_start}`)) return false;
  const current = ctx.getProcStart ? ctx.getProcStart(row.pid)
    : row.pid === process.pid ? ctx.start : ctx.procStarts.get(row.pid);
  return current != null && String(current) !== row.proc_start;
}

// 기존 워커는 정규화한 경로 자체를 열쇠로 쓴다. proc_start 열이 없는 구버전도 본 조회는 가능하다.
function legacyLeases(ctx, startsOnly = false) {
  const file = ctx.legacyLeaseDbPath;
  if (!file || !fs.existsSync(file)) return [];
  let db;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    db.exec('PRAGMA busy_timeout = 0');
    const keys = [ctx.real, ctx.key, ctx.real === normalizeAccountDir(path.join(ctx.home, '.claude')) ? 'default' : ctx.real];
    const from = 'FROM account_leases WHERE account_key IN (?, ?, ?)';
    if (startsOnly) return db.prepare(`SELECT pid, proc_start ${from} AND host = ? AND proc_start IS NOT NULL AND pid != ?`)
      .all(...keys, ctx.host, process.pid);
    return db.prepare(`SELECT * ${from}`).all(...keys);
  } catch { return []; } finally { db?.close(); }
}

function legacyBusy(ctx) {
  return legacyLeases(ctx).some(row => {
    if (row.host !== ctx.host) return Date.parse(row.heartbeat_at) >= ctx.now() - 24 * 3600_000;
    if (ctx.ownLeaseIds.has(row.lease_id) && (row.pid === process.pid || row.pid === process.ppid)) return false;
    return !gone(row, ctx);
  });
}

async function otherProcStarts(db, ctx, lookup) {
  const rows = db.prepare(`
    SELECT pid, proc_start FROM active_sessions WHERE account_key = ? AND host = ? AND proc_start IS NOT NULL AND pid != ?
    UNION
    SELECT pid, proc_start FROM auth_locks WHERE account_key = ? AND host = ? AND proc_start IS NOT NULL AND pid != ?
  `).all(ctx.key, ctx.host, process.pid, ctx.key, ctx.host, process.pid);
  if (!ctx.session) rows.push(...legacyLeases(ctx, true));
  ctx.observed = new Set(rows.map(row => `${row.pid}:${row.proc_start}`));
  const pids = [...new Set(rows.map(row => row.pid))].filter(pid => ctx.isPidAlive(pid));
  return pids.length ? lookup(pids) : new Map();
}

function openDb(file) {
  const db = new DatabaseSync(file);
  try {
    db.exec(`
      PRAGMA busy_timeout = 0;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS auth_locks (
        account_key TEXT PRIMARY KEY, token TEXT NOT NULL, pid INTEGER NOT NULL, proc_start TEXT,
        host TEXT NOT NULL, acquired_at INTEGER NOT NULL, heartbeat_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL, purpose TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS active_sessions (
        account_key TEXT NOT NULL, session_id TEXT NOT NULL, pid INTEGER NOT NULL, proc_start TEXT,
        host TEXT NOT NULL, exclusive INTEGER NOT NULL DEFAULT 1, started_at INTEGER NOT NULL,
        heartbeat_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, purpose TEXT NOT NULL,
        PRIMARY KEY (account_key, session_id)
      );
    `);
    return db;
  } catch (e) { db.close(); throw e; }
}

function pruneStaleInTx(db, ctx, now) {
  for (const row of db.prepare('SELECT * FROM active_sessions WHERE account_key = ?').all(ctx.key)) {
    // 같은 호스트에서 절전 복귀한 장기 세션은 시간이 아무리 지나도 지우지 않는다.
    if (row.host === ctx.host ? gone(row, ctx) : row.expires_at < now - 180_000) {
      db.prepare('DELETE FROM active_sessions WHERE account_key = ? AND session_id = ?').run(ctx.key, row.session_id);
    }
  }
  const lock = db.prepare('SELECT * FROM auth_locks WHERE account_key = ?').get(ctx.key);
  if (lock && (lock.host === ctx.host ? gone(lock, ctx) || lock.expires_at < now - 60_000 : lock.expires_at < now - 30_000)) {
    db.prepare('DELETE FROM auth_locks WHERE account_key = ? AND token = ?').run(ctx.key, lock.token);
  }
}

// 이 함수 안에서는 기다리지 않는다. 조건 불충족도 finally에서 즉시 롤백한다.
function tryAcquire(db, ctx) {
  db.exec('BEGIN IMMEDIATE');
  let committed = false;
  try {
    const now = ctx.now();
    pruneStaleInTx(db, ctx, now);
    if (db.prepare('SELECT 1 FROM auth_locks WHERE account_key = ?').get(ctx.key)) return 'timeout';
    const session = db.prepare('SELECT exclusive FROM active_sessions WHERE account_key = ? ORDER BY exclusive DESC LIMIT 1').get(ctx.key);
    if (session && (!ctx.session || ctx.exclusive || session.exclusive === 1)) return 'busy';
    const owner = [ctx.key, ctx.id, process.pid, ctx.start, ctx.host];
    const times = [now, now, now + 60_000, ctx.purpose];
    if (ctx.session) {
      db.prepare('INSERT INTO active_sessions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(...owner, Number(ctx.exclusive), ...times);
    } else {
      db.prepare('INSERT INTO auth_locks VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(...owner, ...times);
    }
    db.exec('COMMIT');
    committed = true;
    return null;
  } finally { if (!committed) db.exec('ROLLBACK'); }
}

const sqliteBusy = e => e.code === 'SQLITE_BUSY' || (e.errcode & 255) === 5;
const elapsedMs = () => Number(process.hrtime.bigint() / 1_000_000n);

function held(db, ctx) {
  const table = ctx.session ? 'active_sessions' : 'auth_locks';
  const where = `WHERE account_key = ? AND ${ctx.session ? 'session_id' : 'token'} = ?`;
  let released = false, job;
  if (ctx.start == null && !ctx.getProcStart) {
    job = startOwnProcStartBackfill(ctx.lookup);
    job.holders.add(ctx.id);
    job.promise.then(start => {
      if (released || start == null) return;
      ctx.start = start;
      try {
        db.prepare(`UPDATE ${table} SET proc_start = ? ${where}`).run(start, ctx.key, ctx.id);
      } catch { /* 쓰기 경합 시 하트비트가 다시 채운다. */ }
    });
  }
  const timer = setInterval(() => {
    try {
      const now = ctx.now();
      if (!ctx.getProcStart && ctx.lookup === getProcStartsAsync) ctx.start ??= cachedOwnStart;
      db.prepare(`UPDATE ${table} SET heartbeat_at = ?, expires_at = ?, proc_start = COALESCE(proc_start, ?) ${where}`)
        .run(now, now + 60_000, ctx.start, ctx.key, ctx.id);
    } catch { /* 다른 쓰기와 겹치면 다음 주기에 다시 시도한다. */ }
  }, ctx.heartbeatMs);
  timer.unref();
  let releasing;
  async function remove() {
    released = true;
    clearInterval(timer);
    if (job?.holders.delete(ctx.id) && !job.holders.size) job.abort();
    const deadline = elapsedMs() + 30_000;
    try {
      for (;;) {
        try {
          db.prepare(`DELETE FROM ${table} ${where}`).run(ctx.key, ctx.id);
          return;
        } catch (e) {
          if (!sqliteBusy(e) || elapsedMs() >= deadline) throw e;
          await delay(randomInt(20, 81));
        }
      }
    } finally { db.close(); }
  }
  const release = () => (releasing ??= remove());
  return ctx.session ? { ok: true, sessionId: ctx.id, release } : { ok: true, token: ctx.id, release };
}

async function acquire(folder, session, {
  purpose = '', timeoutMs = 30_000, waitForSessions = false, exclusive = true, signal, dbPath,
  now = Date.now, host = os.hostname(), isPidAlive: alive = isPidAlive, getProcStart: startOf, getProcStartsAsync: lookup = getProcStartsAsync,
  heartbeatMs = 15_000, legacyLeaseDbPath, ownLeaseId, home,
} = {}) {
  if (signal?.aborted) return { ok: false, reason: 'aborted' };
  const real = normalizeAccountDir(folder);
  const root = subscriptionsRoot(real);
  const file = defaultDbPath(real, { dbPath });
  if (!startOf && lookup === getProcStartsAsync && process.platform === 'linux') {
    cachedOwnStart ??= (await lookup([process.pid])).get(process.pid) ?? null;
  }
  const start = startOf ? startOf(process.pid) : lookup === getProcStartsAsync ? cachedOwnStart : null;
  const ctx = {
    real, key: accountKeyOf(real), id: randomUUID(), session, exclusive, purpose, now, host, heartbeatMs, home: home || os.homedir(),
    isPidAlive: alive, getProcStart: startOf, lookup, start: start == null ? null : String(start),
    ownLeaseIds: new Set([].concat(ownLeaseId).filter(id => typeof id === 'string' && id)),
    legacyLeaseDbPath: legacyLeaseDbPath ?? (root && path.join(root, 'opus-worker-active.sqlite')),
  };
  const deadline = elapsedMs() + timeoutMs;
  let db;
  try {
    for (;;) {
      if (signal?.aborted) return { ok: false, reason: 'aborted' };
      let reason, jitter;
      try {
        db ??= openDb(file);
        if (!startOf) ctx.procStarts = await otherProcStarts(db, ctx, lookup);
        if (!startOf && lookup === getProcStartsAsync) ctx.start ??= cachedOwnStart;
        if (signal?.aborted) return { ok: false, reason: 'aborted' };
        if (!session && legacyBusy(ctx)) return { ok: false, reason: 'busy' };
        reason = tryAcquire(db, ctx);
        if (!reason) {
          const result = held(db, ctx);
          db = null; // 해제하는 쪽에서 닫는다.
          return result;
        }
        if (reason === 'busy' && !session && !waitForSessions) return { ok: false, reason };
        jitter = randomInt(100, 301);
      } catch (e) {
        if (!sqliteBusy(e)) throw e;
        reason = 'timeout';
        jitter = randomInt(20, 81);
      }
      const remaining = deadline - elapsedMs();
      if (remaining <= 0) return { ok: false, reason };
      await delay(Math.min(jitter, remaining), undefined, { signal });
      if (elapsedMs() >= deadline) return { ok: false, reason };
    }
  } catch (e) {
    if (e.name === 'AbortError') return { ok: false, reason: 'aborted' };
    throw e;
  } finally { db?.close(); }
}

const acquireAuthLock = (folder, options) => acquire(folder, false, options);
const acquireActiveSession = (folder, options) => acquire(folder, true, options);
async function withOwner(acquireOwner, folder, options, fn) {
  const owner = await acquireOwner(folder, options);
  if (!owner.ok) return owner;
  try { return await fn(owner); } finally { await owner.release(); }
}
const withAuthLock = (folder, options, fn) => withOwner(acquireAuthLock, folder, options, fn);
const withActiveSession = (folder, options, fn) => withOwner(acquireActiveSession, folder, options, fn);

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; }
}
function readClaudeCredentials(folder, { home } = {}) {
  const resolvedHome = home || os.homedir();
  const file = path.join(folder, '.credentials.json');
  const rawOauth = readJson(file)?.claudeAiOauth ?? null;
  let oauthAccount = readJson(path.join(folder, '.claude.json'))?.oauthAccount ?? null;
  if (oauthAccount == null && normalizeAccountDir(folder) === normalizeAccountDir(path.join(resolvedHome, '.claude'))) {
    oauthAccount = readJson(path.join(resolvedHome, '.claude.json'))?.oauthAccount ?? null;
  }
  const text = value => typeof value === 'string' && value.trim() ? value : null;
  const accessToken = text(rawOauth?.accessToken);
  return {
    hasFile: fs.existsSync(file), accessToken, accessHash: accessToken ? sha256(accessToken) : null,
    hasRefreshToken: Boolean(text(rawOauth?.refreshToken)),
    expiresAt: Number.isFinite(rawOauth?.expiresAt) ? rawOauth.expiresAt : null,
    refreshTokenExpiresAt: Number.isFinite(rawOauth?.refreshTokenExpiresAt) ? rawOauth.refreshTokenExpiresAt : null,
    accountUuid: text(rawOauth?.accountUuid), organizationUuid: text(rawOauth?.organizationUuid),
    oauthAccount, rawOauth,
  };
}

function sweepEphemeralClaudeDirs(ephemeralRoot, { maxAgeMs = 10 * 60_000, now = Date.now } = {}) {
  if (!safeDirectory(ephemeralRoot)) return;
  const cutoff = now() - maxAgeMs;
  for (const name of fs.readdirSync(ephemeralRoot)) {
    if (!name.startsWith('claude-read-')) continue;
    const dir = path.join(ephemeralRoot, name);
    try {
      const stat = fs.lstatSync(dir);
      if (stat.isDirectory() && !stat.isSymbolicLink() && stat.mtimeMs < cutoff) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    } catch { /* 다른 실행이 이미 치웠거나 사용 중이다. */ }
  }
}

function createEphemeralClaudeDir(sourceFolder, {
  home, ephemeralRoot, now = Date.now, minRemainingMs = 5 * 60_000, sweepMaxAgeMs = 10 * 60_000,
} = {}) {
  const resolvedHome = home || os.homedir();
  const { rawOauth, accessToken, hasFile, accessHash, expiresAt, refreshTokenExpiresAt, accountUuid, organizationUuid, oauthAccount } =
    readClaudeCredentials(sourceFolder, { home: resolvedHome });
  if (!accessToken) return { ok: false, reason: hasFile ? 'no-access-token' : 'no-file' };
  if (!Number.isFinite(expiresAt) || expiresAt <= now() + minRemainingMs) return { ok: false, reason: 'expiring' };
  const real = normalizeAccountDir(sourceFolder);
  const root = subscriptionsRoot(real);
  ephemeralRoot ??= root ? path.join(root, '.ephemeral-read') : path.join(real, '.synk-ephemeral-read');
  const dir = path.join(ephemeralRoot, `claude-read-${randomUUID()}`);
  let created = false, timer;
  function cleanup() {
    clearInterval(timer);
    if (created) {
      try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
      catch { /* Windows 잠금 시 다음 10분 스윕이 회수한다. */ }
      created = false;
    }
  }
  try {
    fs.mkdirSync(ephemeralRoot, { recursive: true, mode: 0o700 });
    if (!safeDirectory(ephemeralRoot)) return { ok: false, reason: 'unsafe-root' };
    sweepEphemeralClaudeDirs(ephemeralRoot, { maxAgeMs: sweepMaxAgeMs, now });
    fs.mkdirSync(dir, { mode: 0o700 });
    created = true;
    const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data), { mode: 0o600, flag: 'wx' });
    write('.credentials.json', { claudeAiOauth: { ...rawOauth, refreshToken: '' } });
    if (oauthAccount) write('.claude.json', { oauthAccount });
    // 오래 일하는 워커의 격리 폴더를 다음 실행이 고아로 판단하지 않게 한다.
    timer = setInterval(() => {
      const date = new Date(now());
      try { fs.utimesSync(dir, date, date); } catch { /* 이미 정리됨 */ }
    }, 60_000);
    timer.unref();
    return { ok: true, dir, accessHash, expiresAt, refreshTokenExpiresAt, accountUuid, organizationUuid, oauthAccount, cleanup };
  } catch {
    cleanup();
    return { ok: false, reason: 'io-error' };
  }
}

module.exports = {
  normalizeAccountDir, accountKeyOf, defaultDbPath, getProcStartsAsync, acquireAuthLock, withAuthLock, acquireActiveSession, withActiveSession,
  readClaudeCredentials, sweepEphemeralClaudeDirs, createEphemeralClaudeDir,
};
