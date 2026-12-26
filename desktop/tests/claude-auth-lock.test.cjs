'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { setTimeout: delay } = require('node:timers/promises');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  normalizeAccountDir, accountKeyOf, defaultDbPath, getProcStartsAsync, acquireAuthLock, acquireActiveSession,
  withAuthLock, withActiveSession, readClaudeCredentials, createEphemeralClaudeDir, sweepEphemeralClaudeDirs,
} = require('../src/claude-auth-lock.cjs');
const { loadWatch } = require('../../tests/_부하판정.cjs');

// Electron의 재귀 삭제가 Windows 정션에서 UNKNOWN으로 실패해도 링크 대상은 따라가지 않는다.
function removeTestTree(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return;
  if (stat.isSymbolicLink()) {
    try { fs.unlinkSync(file); } catch (e) {
      if (process.platform !== 'win32') throw e;
      fs.rmdirSync(file);
    }
    return;
  }
  if (!stat.isDirectory()) return fs.unlinkSync(file);
  for (const name of fs.readdirSync(file)) removeTestTree(path.join(file, name));
  fs.rmdirSync(file);
}

function setup(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'claude-lock-test-')));
  t.after(() => removeTestTree(root));
  const folder = path.join(root, 'accounts', 'one');
  fs.mkdirSync(folder, { recursive: true });
  const dbPath = defaultDbPath(folder);
  const sql = fn => {
    const db = new DatabaseSync(dbPath);
    try { return fn(db); } finally { db.close(); }
  };
  const row = table => sql(db => db.prepare('SELECT * FROM ' + table).get());
  return { root, folder, dbPath, sql, row };
}

/** 끝나지 않을 일을 기다리는지만 가른다. 15초는 속도 목표가 아니라 멈춘 시험을 끝내는 한도다. */
async function soon(work, message) {
  const stop = new AbortController();
  try {
    return await Promise.race([work, delay(15_000, undefined, { signal: stop.signal }).then(() => assert.fail(message))]);
  } finally { stop.abort(); }
}

// 제품은 시작 시각 조회를 이 시간에 끊고 빈손으로 이어 간다. 리눅스는 /proc을 읽어 시한이 없다.
const LOOKUP_LIMIT = { win32: 10_000, linux: Infinity }[process.platform] ?? 5_000;

/** 바쁜 PC에서 진짜 조회가 시한을 넘겨 빈손으로 온 것만 세 번까지, until 전에만 다시 한다. 시한 전에 온 틀린 답은 늦음이 아니므로 바로 돌려준다. */
async function looked(until, work, found) {
  for (let turn = 1; ; turn++) {
    const begin = performance.now();
    const value = await work();
    const late = !found(value) && performance.now() - begin > LOOKUP_LIMIT - 50;
    if (!late || turn === 3 || performance.now() > until) return { value, late };
  }
}

/** 속도 목표가 있는 시험. 못 채우면 처음부터 두 번까지 다시 잰다. 디스크가 한 번 밀려 놓친 것(12-26 GitHub, fsync 69.7ms)과 정말 느려진 것을 가른다.
 *  정말 느려졌으면 세 번 모두 넘고, 속도가 아닌 확인이 깨지면 다시 하지 않는다. */
const inTime = (goal, what, body) => async t => {
  for (let left = 2; ; left--) {
    const { elapsed, watch } = await body(t);
    if (elapsed < goal) return;
    if (left) t.diagnostic(`다시 잰다: ${what} ${elapsed}ms`);
    else if (watch.skipIfLoaded(t, `${what} ${goal}ms 목표`)) return;
    else assert.fail(`${what} ${elapsed}ms`);
  }
};

test('정규 경로와 정션은 같은 계정이고 accounts 밖은 계정 전용 DB를 쓴다', t => {
  const { root, folder, dbPath } = setup(t);
  const link = path.join(root, 'alias');
  fs.symlinkSync(folder, link, 'junction');
  const real = process.platform === 'win32' ? folder.toLowerCase() : folder;
  assert.equal(normalizeAccountDir(link), real);
  assert.equal(accountKeyOf(link), createHash('sha256').update(real).digest('hex').slice(0, 32));
  assert.equal(dbPath, path.join(path.dirname(path.dirname(real)), '.locks', 'claude-auth-state.sqlite'));
  assert.equal(defaultDbPath(link), dbPath);
  assert.equal(defaultDbPath(root), path.join(normalizeAccountDir(root), '.synk-auth-locks', 'claude-auth-state.sqlite'));
  assert.equal(defaultDbPath(root, { dbPath }), dbPath);
});

test('기본 계정의 락과 격리 폴더는 TEMP가 바뀌어도 같고 없는 계정은 사용자 홈을 쓴다', async t => {
  const { root } = setup(t);
  t.mock.method(os, 'homedir', () => root);
  const folder = path.join(root, '.claude');
  const missing = path.join(root, 'missing');
  assert.equal(defaultDbPath(missing), path.join(root, '.synk-claude-auth-locks', 'claude-auth-state.sqlite'));
  assert.equal(fs.existsSync(missing), false);
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, '.credentials.json'), JSON.stringify({ claudeAiOauth: {
    accessToken: 'test', expiresAt: Date.now() + 3600_000,
  } }));
  const db = defaultDbPath(folder);
  const owner = await acquireAuthLock(folder);
  try {
    t.mock.method(os, 'tmpdir', () => path.join(root, 'another-temp'));
    assert.equal(defaultDbPath(folder), db);
    assert.equal((await acquireAuthLock(folder, { timeoutMs: 0 })).reason, 'timeout');
    const copy = createEphemeralClaudeDir(folder);
    assert.equal(path.dirname(copy.dir), path.join(normalizeAccountDir(folder), '.synk-ephemeral-read'));
    copy.cleanup();
  } finally { await owner.release(); }
});

test('락과 격리 부모가 링크이거나 다른 사용자 소유이면 거부한다', t => {
  const { root } = setup(t);
  const dir = path.join(root, 'profile');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, '.credentials.json'), JSON.stringify({ claudeAiOauth: {
    accessToken: 'test', expiresAt: Date.now() + 3600_000,
  } }));
  for (const name of ['.synk-auth-locks', '.synk-ephemeral-read']) fs.symlinkSync(root, path.join(dir, name), 'junction');
  assert.throws(() => defaultDbPath(dir), /unsafe-root/);
  assert.equal(createEphemeralClaudeDir(dir).reason, 'unsafe-root');
  if (process.getuid) {
    const uid = process.getuid();
    t.mock.method(process, 'getuid', () => uid + 1);
    assert.throws(() => defaultDbPath(dir, { dbPath: path.join(root, 'state.sqlite') }), /unsafe-root/);
    assert.equal(createEphemeralClaudeDir(dir, { ephemeralRoot: root }).reason, 'unsafe-root');
  }
});

test('Windows 파일 잠금이 재시도 뒤에도 남으면 cleanup은 결과를 지키고 뒤 스윕에 맡긴다', t => {
  const { folder } = setup(t);
  fs.writeFileSync(path.join(folder, '.credentials.json'), JSON.stringify({ claudeAiOauth: {
    accessToken: 'test', expiresAt: Date.now() + 3600_000,
  } }));
  const copy = createEphemeralClaudeDir(folder);
  let options;
  const rm = t.mock.method(fs, 'rmSync', (dir, opts) => {
    options = opts;
    throw Object.assign(Error('locked'), { code: 'EPERM' });
  });
  try { assert.doesNotThrow(() => copy.cleanup()); } finally { rm.mock.restore(); }
  assert.deepEqual(options, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  assert.ok(fs.existsSync(copy.dir));
  sweepEphemeralClaudeDirs(path.dirname(copy.dir), { now: () => Date.now() + 601_000 });
  assert.ok(!fs.existsSync(copy.dir));
});

test('동시 갱신 20개가 한 번에 한 개씩만 진행하며 예외에도 락을 반납한다', async t => {
  const { folder, row } = setup(t);
  let active = 0, peak = 0;
  const values = await Promise.all(Array.from({ length: 20 }, (_, i) =>
    withAuthLock(folder, { purpose: 'parallel' }, async owner => {
      peak = Math.max(peak, ++active);
      await delay(6);
      assert.equal(row('auth_locks').token, owner.token);
      active--;
      return i;
    })));
  assert.equal(peak, 1);
  assert.deepEqual(values, Array.from({ length: 20 }, (_, i) => i));
  await assert.rejects(withAuthLock(folder, {}, () => { throw Error('stop'); }), /stop/);
  assert.equal(row('auth_locks'), undefined);
});

test('대기자가 쓰기 트랜잭션을 놓아 보유자는 즉시 DELETE하고 다음 차례가 진행된다', async t => {
  const { folder, row, sql } = setup(t);
  const lock = await acquireAuthLock(folder);
  const pending = acquireActiveSession(folder);
  assert.equal(sql(db => db.prepare('PRAGMA journal_mode').get().journal_mode), 'wal');
  const release = lock.release();
  assert.equal(row('auth_locks'), undefined);
  await release;
  const session = await pending;
  assert.ok(session.ok);
  const waiting = acquireAuthLock(folder, { waitForSessions: true });
  await session.release();
  assert.equal(row('active_sessions'), undefined);
  const next = await waiting;
  await next.release();
});

test('SQLite 쓰기 경합도 이벤트 루프 바깥에서 대기하고 취소와 기한을 지킨다', async t => {
  const { folder, dbPath } = setup(t);
  await withAuthLock(folder, {}, () => {});
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('BEGIN IMMEDIATE');
    const controller = new AbortController();
    const pending = acquireAuthLock(folder, { signal: controller.signal });
    setImmediate(() => controller.abort());
    assert.deepEqual(await pending, { ok: false, reason: 'aborted' });
    assert.deepEqual(await acquireActiveSession(folder, { signal: controller.signal }), { ok: false, reason: 'aborted' });
    assert.deepEqual(await acquireAuthLock(folder, { timeoutMs: 30 }), { ok: false, reason: 'timeout' });
    const waiting = acquireAuthLock(folder);
    setTimeout(() => db.exec('ROLLBACK'), 10);
    const owner = await waiting;
    assert.ok(owner.ok);
    db.exec('BEGIN IMMEDIATE');
    const release = owner.release();
    setTimeout(() => db.exec('ROLLBACK'), 10);
    await release;
  } finally { db.close(); }
});

test('갱신과 장기 세션은 양방향 배타이고 공유 세션도 선행 배타 세션을 침범할 수 없다', async t => {
  const { folder, sql } = setup(t);
  const short = { timeoutMs: 15 };
  await withAuthLock(folder, {}, async () => {
    for (const op of [acquireAuthLock, acquireActiveSession]) {
      assert.deepEqual(await op(folder, short), { ok: false, reason: 'timeout' });
    }
  });
  await withActiveSession(folder, {}, async () => {
    assert.deepEqual(await acquireAuthLock(folder), { ok: false, reason: 'busy' });
    assert.deepEqual(await acquireAuthLock(folder, { ...short, waitForSessions: true }), { ok: false, reason: 'busy' });
    assert.deepEqual(await acquireActiveSession(folder, { ...short, exclusive: false }), { ok: false, reason: 'busy' });
  });
  await withActiveSession(folder, { exclusive: false }, () => withActiveSession(folder, { exclusive: false }, async () => {
    assert.equal(sql(db => db.prepare('SELECT count(*) AS n FROM active_sessions').get().n), 2);
    assert.deepEqual(await acquireActiveSession(folder, short), { ok: false, reason: 'busy' });
  }));
});

test('절전 복귀 후에도 생존 PID의 장기 세션은 유지하고 사망과 PID 재사용만 회수한다', async t => {
  const { folder, row } = setup(t);
  let now = 1_800_000_000_000, alive = true, start = 'a';
  const options = { host: 'here', now: () => now, isPidAlive: () => alive, getProcStart: () => start, timeoutMs: 0 };
  const first = await acquireActiveSession(folder, options);
  now += 48 * 3600_000;
  assert.equal((await acquireAuthLock(folder, options)).reason, 'busy');
  assert.equal(row('active_sessions').session_id, first.sessionId);
  start = 'b';
  const next = await acquireActiveSession(folder, options);
  assert.ok(next.ok);
  await first.release();
  assert.equal(row('active_sessions').session_id, next.sessionId);
  alive = false;
  const lock = await acquireAuthLock(folder, options);
  assert.ok(lock.ok);
  await next.release();
  const replaced = await acquireAuthLock(folder, options);
  await lock.release();
  assert.equal(row('auth_locks').token, replaced.token);
  alive = true;
  start = 'c';
  const last = await acquireActiveSession(folder, options);
  await replaced.release();
  await last.release();
});

test('시작 시각 조회를 기다리지 않고 세션을 얻고 실제값을 채운 뒤에만 PID 재사용을 감지한다', inTime(50, '세션 획득', async t => {
  const { folder, row, sql } = setup(t);
  // 조회는 세션을 얻은 뒤에야 끝난다. 획득이 조회를 기다리면 PC가 빠르든 느리든 끝나지 않아 깨진다.
  // 50ms 목표는 따로 재고 한가할 때만 판정한다. 바쁜 기계에서는 기다리지 않아도 넘는다(12-23 GitHub 110ms, PC 181ms).
  let answer;
  const answered = new Promise(resolve => { answer = resolve; });
  const lookup = async pids => {
    await answered;
    return new Map(pids.map(pid => [pid, 'os-real-ticks']));
  };
  const watch = loadWatch();
  const begin = performance.now();
  const acquiring = acquireActiveSession(folder, { getProcStartsAsync: lookup });
  let elapsed;
  try {
    const session = await soon(acquiring, '세션 획득이 시작 시각 조회를 기다린다');
    elapsed = performance.now() - begin;
    if (elapsed >= 50) watch.missed();
    assert.ok(session.ok);
    assert.equal(row('active_sessions').proc_start, null);
    const contender = { timeoutMs: 0, isPidAlive: () => true, getProcStart: () => 'other-ticks' };
    assert.equal((await acquireAuthLock(folder, contender)).reason, 'busy');
    answer();
    await t.waitFor(() => assert.equal(row('active_sessions').proc_start, 'os-real-ticks'), { timeout: 12_000 });
    sql(db => db.prepare('UPDATE active_sessions SET pid = ?').run(process.ppid));
    assert.equal(await withAuthLock(folder, contender, () => 'acquired'), 'acquired');
    assert.equal(row('active_sessions'), undefined);
  } finally {
    answer();
    await (await acquiring).release();
  }
  return { elapsed, watch };
}));

test('마지막 보유자가 반납하면 10초짜리 시작 시각 조회를 즉시 취소한다', inTime(100, '세션 반납', async t => {
  const { folder, row } = setup(t);
  const signals = [];
  let finish;
  const finished = new Promise(resolve => { finish = resolve; });
  const options = {
    exclusive: false,
    getProcStartsAsync: async (pids, { signal }) => {
      signals.push(signal);
      // 스스로는 끝나지 않는다. 반납이 조회를 취소하지 않고 기다리면 PC 속도와 상관없이 깨진다.
      await new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        finished.then(resolve);
      });
    },
  };
  const held = [];
  let watch, elapsed;
  const acquire = () => {
    held.push(acquireActiveSession(folder, options));
    return soon(held.at(-1), '세션 획득이 시작 시각 조회를 기다린다');
  };
  try {
    const first = await acquire();
    const last = await acquire();
    assert.equal(signals.length, 1);
    await first.release();
    assert.equal(signals[0].aborted, false);
    watch = loadWatch();
    const begin = performance.now();
    const released = last.release();
    assert.equal(signals[0].aborted, true);
    await soon(released, '세션 반납이 시작 시각 조회를 기다린다');
    elapsed = performance.now() - begin;
    if (elapsed >= 100) watch.missed();
    assert.equal(row('active_sessions'), undefined);
  } finally {
    finish();
    await Promise.all(held.map(async session => (await session).release()));
  }
  return { elapsed, watch };
}));

test('다른 PID의 시작 시각을 쓰기 잠금 밖에서 조회하고 절전 후에도 일치하면 유지하고 재사용만 회수한다', async t => {
  const { folder, row, sql } = setup(t);
  const watch = loadWatch();
  // 관문은 시험 하나를 120초에 끊으므로 다시 하기는 1분 안에서만 한다.
  const until = performance.now() + 60_000;
  const tooLate = result => result.late && watch.skipIfLoaded(t, '시작 시각 조회 시한');
  const pid = process.ppid;
  const both = await looked(until, () => getProcStartsAsync([pid, process.pid, pid]), map => map.has(pid) && map.has(process.pid));
  if (tooLate(both)) return;
  const starts = both.value;
  assert.ok(starts.has(pid) && starts.has(process.pid));
  let session, turns = 0, unfilled = 0;
  try {
    const own = await looked(until, async () => {
      turns += 1;
      await session?.release();
      session = await acquireActiveSession(folder);
      const start = () => row('active_sessions').proc_start;
      for (const end = performance.now() + 12_000; start() == null && performance.now() < end;) await delay(50);
      if (start() == null) {
        const begin = performance.now();
        const again = await getProcStartsAsync([process.pid]);
        if (again.has(process.pid) && performance.now() - begin < LOOKUP_LIMIT / 2) unfilled += 1;
      }
      return start();
    }, start => start != null);
    // 바로 물으면 금방 답하는데도 할 때마다 비어 있으면 조회가 늦은 것이 아니라 제품이 채우지 않은 것이다.
    if (unfilled < turns && tooLate(own)) return;
    assert.equal(own.value, starts.get(process.pid));
    sql(db => db.prepare('UPDATE active_sessions SET pid = ?, proc_start = ?, expires_at = 0').run(pid, starts.get(pid)));
    const check = async pids => {
      assert.deepEqual(pids, [pid]);
      sql(db => db.exec('BEGIN IMMEDIATE; ROLLBACK'));
      await delay(1);
      return starts;
    };
    assert.equal((await acquireAuthLock(folder, { getProcStartsAsync: check })).reason, 'busy');
    assert.equal((await acquireAuthLock(folder, { getProcStartsAsync: async () => new Map() })).reason, 'busy');
    assert.equal(row('active_sessions').session_id, session.sessionId);
    sql(db => db.exec("UPDATE active_sessions SET proc_start = 'previous'"));
    const taken = await looked(until, () => withAuthLock(folder, { timeoutMs: 0 }, () => 'acquired'), value => value === 'acquired');
    if (tooLate(taken)) return;
    assert.equal(taken.value, 'acquired');
    assert.equal(row('active_sessions'), undefined);
  } finally { await session?.release(); }
});

test('단기 락 누수와 타 호스트 유예 경계에서만 회수하며 옛 소유자는 새 행을 지우지 못한다', async t => {
  const { folder, row } = setup(t);
  let now = Date.now();
  for (const [op, host, age, reason] of [
    [acquireAuthLock, 'here', 120_000, 'timeout'],
    [acquireAuthLock, 'away', 90_000, 'timeout'],
    [acquireActiveSession, 'away', 240_000, 'busy'],
  ]) {
    const options = { now: () => now, host: 'here', timeoutMs: 0 };
    const old = await op(folder, { ...options, host });
    now += age;
    assert.deepEqual(await acquireAuthLock(folder, options), { ok: false, reason });
    now++;
    const current = await acquireAuthLock(folder, options);
    assert.ok(current.ok);
    await Promise.all([old.release(), old.release()]);
    assert.equal(row('auth_locks').token, current.token);
    await current.release();
  }
});

test('두 종류 모두 하트비트가 만료를 연장하고 해제하면 멈춘다', async t => {
  const { folder, row } = setup(t);
  for (const [acquire, table] of [[acquireAuthLock, 'auth_locks'], [acquireActiveSession, 'active_sessions']]) {
    let now = Date.now();
    const held = await acquire(folder, { now: () => now, heartbeatMs: 10 });
    now += 15_000;
    await delay(45);
    const current = row(table);
    assert.equal(current.heartbeat_at, now);
    assert.equal(current.expires_at, now + 60_000);
    await held.release();
    assert.equal(row(table), undefined);
  }
});

test('구버전 계정 임대를 읽기만 하며 자기 임대와 사망한 임대는 갱신을 막지 않는다', async t => {
  const { root, folder } = setup(t);
  const file = path.join(root, 'opus-worker-active.sqlite');
  const db = new DatabaseSync(file);
  try {
    db.exec('CREATE TABLE account_leases (account_key TEXT, host TEXT, pid INTEGER, lease_id TEXT)');
    db.prepare('INSERT INTO account_leases VALUES (?, ?, ?, ?)').run(normalizeAccountDir(folder), os.hostname(), process.pid, 'one');
    assert.equal((await acquireAuthLock(folder)).reason, 'busy');
    assert.equal(await withAuthLock(folder, { ownLeaseId: 'one' }, () => 'ok'), 'ok');
    assert.equal(await withAuthLock(folder, { isPidAlive: () => false }, () => 'ok'), 'ok');
    assert.equal(db.prepare('SELECT lease_id FROM account_leases').get().lease_id, 'one');
  } finally { db.close(); }
});

test('구버전 임대의 다른 PID도 비동기로 시작 시각을 확인해 재사용된 경우에만 잠금을 얻는다', async t => {
  const { root, folder } = setup(t);
  const db = new DatabaseSync(path.join(root, 'opus-worker-active.sqlite'));
  const pid = process.ppid;
  try {
    db.exec('CREATE TABLE account_leases (account_key TEXT, host TEXT, pid INTEGER, proc_start TEXT)');
    const add = db.prepare('INSERT INTO account_leases VALUES (?, ?, ?, ?)');
    add.run(normalizeAccountDir(folder), os.hostname(), pid, 'old');
    add.run('other', os.hostname(), pid + 1, 'other');
    add.run(accountKeyOf(folder), 'remote', pid + 2, 'remote');
    const options = start => ({
      isPidAlive: () => true,
      getProcStartsAsync: async pids => {
        if (pids[0] === process.pid) return new Map([[process.pid, 'own']]);
        assert.deepEqual(pids, [pid]);
        return new Map([[pid, start]]);
      },
    });
    assert.equal((await acquireAuthLock(folder, options('old'))).reason, 'busy');
    const lock = await acquireAuthLock(folder, options('new'));
    assert.ok(lock.ok, lock.reason);
    await lock.release();
  } finally { db.close(); }
});

test('default와 정규 경로의 임대 중 명시한 본인과 부모 세대만 제외한다', async t => {
  const { root } = setup(t);
  t.mock.method(os, 'homedir', () => root);
  const folder = path.join(root, '.claude');
  fs.mkdirSync(folder);
  const legacyLeaseDbPath = path.join(root, 'leases.sqlite');
  const db = new DatabaseSync(legacyLeaseDbPath);
  try {
    db.exec('CREATE TABLE account_leases (account_key TEXT, host TEXT, pid INTEGER, lease_id TEXT)');
    const add = db.prepare('INSERT INTO account_leases VALUES (?, ?, ?, ?)');
    add.run(normalizeAccountDir(folder), os.hostname(), process.pid, 'self');
    add.run('default', os.hostname(), process.ppid, 'parent');
    const opts = { legacyLeaseDbPath, isPidAlive: () => true, ownLeaseId: ['self', 'parent'] };
    for (const id of opts.ownLeaseId) assert.equal((await acquireAuthLock(folder, { ...opts, ownLeaseId: id })).reason, 'busy');
    assert.equal(await withAuthLock(folder, opts, () => 'ok'), 'ok');
    add.run('default', os.hostname(), process.pid + process.ppid, 'parent');
    assert.equal((await acquireAuthLock(folder, opts)).reason, 'busy');
  } finally { db.close(); }
});

test('격리 사본에는 갱신 토큰과 설정이 없고 원본은 그대로이며 오래된 실제 폴더만 청소한다', t => {
  const { root, folder } = setup(t);
  const file = path.join(folder, '.credentials.json');
  const now = Date.now();
  const options = { now: () => now };
  const ephemeral = path.join(root, '.ephemeral-read');
  const stale = path.join(ephemeral, 'claude-read-stale');
  const fresh = path.join(ephemeral, 'claude-read-fresh');
  const unrelated = path.join(ephemeral, 'other');
  const link = path.join(ephemeral, 'claude-read-link');
  fs.mkdirSync(ephemeral, { recursive: true, mode: 0o700 });
  for (const dir of [stale, fresh, unrelated]) fs.mkdirSync(dir, { recursive: true });
  const old = new Date(now - 601_000);
  for (const dir of [stale, unrelated]) fs.utimesSync(dir, old, old);
  fs.symlinkSync(unrelated, link, 'junction');
  const oauthAccount = { emailAddress: 'one@example.test', accountUuid: 'a' };
  const rawOauth = { accessToken: 'access', refreshToken: 'refresh', accountUuid: 'a', organizationUuid: 'o',
    expiresAt: now + 300_001, refreshTokenExpiresAt: now + 900_000 };
  assert.equal(readClaudeCredentials(folder).hasFile, false);
  assert.equal(createEphemeralClaudeDir(folder, options).ok, false);
  for (const expiresAt of [now + 300_000, null, '123', undefined]) {
    fs.writeFileSync(file, JSON.stringify({ claudeAiOauth: { ...rawOauth, expiresAt } }));
    assert.equal(createEphemeralClaudeDir(folder, options).ok, false);
  }
  const source = Buffer.from(JSON.stringify({ claudeAiOauth: rawOauth, other: 'private' }, null, 2));
  fs.writeFileSync(file, source);
  fs.writeFileSync(path.join(folder, '.claude.json'), JSON.stringify({ oauthAccount, primaryApiKey: 'private' }));
  const freshRoot = path.join(root, 'fresh-root');
  assert.equal(fs.existsSync(freshRoot), false);
  const freshCopy = createEphemeralClaudeDir(folder, { ...options, ephemeralRoot: freshRoot });
  assert.ok(freshCopy.ok);
  try {
    assert.equal(path.dirname(freshCopy.dir), freshRoot);
    if (process.platform !== 'win32') assert.equal(fs.statSync(freshRoot).mode & 0o777, 0o700);
  } finally {
    freshCopy.cleanup();
  }
  const copy = createEphemeralClaudeDir(folder, options);
  assert.ok(copy.ok);
  assert.equal(normalizeAccountDir(path.dirname(copy.dir)), normalizeAccountDir(ephemeral));
  assert.equal(copy.accessHash, createHash('sha256').update(rawOauth.accessToken).digest('hex'));
  assert.equal(copy.refreshTokenExpiresAt, rawOauth.refreshTokenExpiresAt);
  assert.deepEqual([copy.accountUuid, copy.organizationUuid, copy.oauthAccount], ['a', 'o', oauthAccount]);
  assert.equal(fs.existsSync(stale), false);
  assert.ok(fs.existsSync(fresh) && fs.lstatSync(link).isSymbolicLink() && fs.existsSync(unrelated));
  const read = name => JSON.parse(fs.readFileSync(path.join(copy.dir, name), 'utf8'));
  assert.deepEqual(read('.credentials.json'), { claudeAiOauth: { ...rawOauth, refreshToken: '' } });
  assert.deepEqual(read('.claude.json'), { oauthAccount });
  if (process.platform !== 'win32') {
    for (const dir of [ephemeral, copy.dir]) assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
    for (const name of ['.credentials.json', '.claude.json']) assert.equal(fs.statSync(path.join(copy.dir, name)).mode & 0o777, 0o600);
  }
  const alias = path.join(root, 'root-link');
  fs.symlinkSync(ephemeral, alias, 'junction');
  sweepEphemeralClaudeDirs(alias, { maxAgeMs: 0, now: () => now + 3000 });
  assert.ok(fs.existsSync(fresh));
  assert.equal(createEphemeralClaudeDir(folder, { ...options, ephemeralRoot: alias }).ok, false);
  copy.cleanup();
  copy.cleanup();
  assert.equal(fs.existsSync(copy.dir), false);
  assert.deepEqual(fs.readFileSync(file), source);
});
