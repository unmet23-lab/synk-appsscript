import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';
import { PassThrough } from 'node:stream';
import { createHash } from 'node:crypto';
import childProcess from 'node:child_process';
import { native, pin } from './_cortex-native.cjs';
import bridge from '../tools/lib/cortex-native-bridge.cjs';
import wal from '../tools/worker-loop/wal-bridge.cjs';
import loop from '../tools/워커검수루프.js';

const windows = process.platform === 'win32' ? native : { skip: 'Windows only' };
const hash = value => createHash('sha256').update(value).digest('hex');
const original = process.env.SYNK_CORTEX_NATIVE;
test.afterEach(() => {
  if (original === undefined) delete process.env.SYNK_CORTEX_NATIVE;
  else process.env.SYNK_CORTEX_NATIVE = original;
});
function fixture(t) {
  process.env.SYNK_CORTEX_NATIVE = 'require';
  const repoRoot = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'single-wal-')));
  t.after(() => fs.rmSync(repoRoot, { recursive: true, force: true, maxRetries: 5 }));
  const rel = 'lib/x', target = path.join(repoRoot, rel), sourcePath = path.join(repoRoot, 'new');
  fs.mkdirSync(path.dirname(target));
  fs.writeFileSync(target, 'before');
  fs.writeFileSync(sourcePath, 'after');
  const stat = fs.statSync(target, { bigint: true });
  const entries = [{ op: 'MODIFY', rel, baseStartHash: hash('before'), sourcePath, sourceHash: hash('after'),
    baseStartFileId: String(stat.dev) + ':' + stat.ino }];
  return { repoRoot, entries, runId: 'single', target };
}
function observe(t) {
  const launch = childProcess.spawn, calls = [];
  t.mock.method(childProcess, 'spawn', (exe, args, opts) => {
    const child = launch(exe, args, opts);
    if (args[0] === 'wal-commit') {
      const call = { exe, args, child, closed: false };
      child.once('close', () => { call.closed = true; });
      calls.push(call);
    }
    return child;
  });
  return calls;
}

function telemetry(input) {
  const key = 'SYNK_CORTEX_TELEMETRY_DIR';
  const dir = path.join(input.repoRoot, 'counts');
  process.env[key] = dir;

  return prefix => (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
    .filter(name => name.startsWith(prefix) && /^\d{4}-\d{2}-\d{2}\.json$/.test(name.slice(prefix.length)))
    .reduce((total, file) => {
      const data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      assert.equal(data.fallback, 0);
      return total + data.native;
    }, 0);
}

test('ready, unused and replaced children count exactly the commits actually sent', windows, async t => {
  const originalDir = process.env.SYNK_CORTEX_TELEMETRY_DIR;
  t.after(() => {
    if (originalDir === undefined) delete process.env.SYNK_CORTEX_TELEMETRY_DIR;
    else process.env.SYNK_CORTEX_TELEMETRY_DIR = originalDir;
  });
  for (const replace of [false, true]) {
    const input = fixture(t), count = telemetry(input);
    await wal.prepareSingleCommit().close();
    assert.equal(count('wal-usage-'), 0);
    assert.equal(count('wal-'), 0);
    const ready = wal.prepareSingleCommit();
    if (replace) process.env.SYNK_CORTEX_NATIVE = 'auto';
    assert.equal((await ready.commit(input)).code, 0);
    assert.equal(count('wal-usage-'), 1);
    assert.equal(count('wal-'), 1);
  }
});

test('disabled mode never starts a child', () => {
  process.env.SYNK_CORTEX_NATIVE = 'off';
  assert.equal(wal.prepareSingleCommit(), null);
});

test('a fresh child handles exactly one validated commit and exits before return', windows, async t => {
  const input = fixture(t), calls = observe(t), ready = wal.prepareSingleCommit();
  assert.ok(ready);
  const result = await ready.commit(input);
  assert.equal(result.code, 0);
  assert.deepEqual(result.imported, ['lib/x']);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].exe, pin.binPath);
  assert.deepEqual(calls[0].args, ['wal-commit', '--stdio-json']);
  assert.ok(calls[0].child.stdin.bytesWritten > 0 && calls[0].closed);
  assert.equal(fs.readFileSync(input.target, 'utf8'), 'after');
  await assert.rejects(ready.commit(input), /ALREADY_USED/);
  await ready.close();
  assert.ok(!fs.existsSync(wal.walDirFor(input.repoRoot, input.runId)));
});

test('scope errors, unused children and changed environment do not send bytes to the prepared process', windows, async t => {
  const input = fixture(t), calls = observe(t);
  const cancelled = wal.prepareSingleCommit();
  await cancelled.close();
  await assert.rejects(cancelled.commit(input), /ALREADY_USED/);
  const unsafe = { ...input.entries[0], rel: '../escape' };
  await assert.rejects(wal.prepareSingleCommit().commit({ ...input, entries: [unsafe] }), /unsafe_path/);
  const ready = wal.prepareSingleCommit();
  process.env.SYNK_CORTEX_NATIVE = 'auto';
  assert.equal((await ready.commit(input)).code, 0);
  assert.equal(calls.length, 3);
  for (const call of calls) assert.ok(call.closed && !call.child.stdin.bytesWritten);
});

test('a pin no longer available at submission prevents any write in require mode', windows, async t => {
  const input = fixture(t), calls = observe(t), ready = wal.prepareSingleCommit();
  const dir = process.env.LOCALAPPDATA;
  try {
    process.env.LOCALAPPDATA = input.repoRoot;
    await assert.rejects(ready.commit(input), /REQUIRED_UNAVAILABLE/);
  } finally {
    if (dir === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = dir;
  }
  assert.ok(calls[0].closed && !calls[0].child.stdin.bytesWritten);
  assert.equal(fs.readFileSync(input.target, 'utf8'), 'before');
});

test('a protocol pin change alone invalidates a ready process with the same executable', windows, async t => {
  const input = fixture(t), calls = observe(t), ready = bridge.prepareWalProcess();
  const pins = fileURLToPath(new URL('../tools/cortex-native/pins.json', import.meta.url));
  const read = fs.readFileSync;
  t.mock.method(fs, 'readFileSync', (name, ...args) => {
    const value = read(name, ...args);
    if (name !== pins) return value;
    return JSON.stringify({ ...JSON.parse(value), protocolVersion: pin.protocolVersion + 1 });
  });
  try {
    const current = bridge.verifyPinnedBinary();
    assert.equal(current.available, true);
    assert.equal(current.binPath, pin.binPath);
    assert.equal(current.sha256, pin.sha256);
    assert.equal(current.protocolVersion, pin.protocolVersion + 1);
    assert.equal(await ready.submit(input.repoRoot, { runId: input.runId, entries: input.entries }), null);
    assert.ok(calls[0].closed && !calls[0].child.stdin.bytesWritten);
    assert.equal(fs.readFileSync(input.target, 'utf8'), 'before');
  } finally {
    await ready.close();
  }
});

for (const reason of ['idle timer', 'elapsed time before timer', 'cwd change', 'unsolicited output']) {
  test(`discard a prepared process without sending bytes on ${reason}`, windows, async t => {
    const input = fixture(t), calls = observe(t);
    let expire;
    if (reason === 'idle timer') {
      const timeout = globalThis.setTimeout;
      t.mock.method(globalThis, 'setTimeout', (fn, delay, ...args) => {
        if (delay === 5000) expire = fn;
        return timeout(fn, delay, ...args);
      });
    }
    const ready = bridge.prepareWalProcess();
    try {
      const call = calls[0];
      if (reason === 'idle timer') expire();
      if (reason === 'elapsed time before timer') {
        const late = globalThis.performance.now() + 5001;
        t.mock.method(globalThis.performance, 'now', () => late);
      }
      if (reason === 'cwd change') t.mock.method(process, 'cwd', () => input.repoRoot);
      if (reason === 'unsolicited output') call.child.stdout.emit('data', Buffer.from('stray'));
      assert.equal(await ready.submit(input.repoRoot, { runId: input.runId, entries: input.entries }), null);
      assert.ok(call.closed && !call.child.stdin.bytesWritten);
      assert.equal(fs.readFileSync(input.target, 'utf8'), 'before');
    } finally {
      await ready.close();
    }
  });
}

test('changed original survives a prepared commit', windows, async t => {
  const input = fixture(t), ready = wal.prepareSingleCommit();
  fs.writeFileSync(input.target, 'edited');
  const result = await ready.commit(input);
  assert.equal(result.code, 5);
  assert.equal(fs.readFileSync(input.target, 'utf8'), 'edited');
});

test('no spawn event yet, timeout after submission and a failed kill still require close and recovery', windows, async t => {
  const input = fixture(t), before = bridge.getNativeUsageStats();
  const child = Object.assign(new EventEmitter(), { pid: 123, stdin: new PassThrough(), stdout: new PassThrough(),
    kill() { throw Error('kill failed'); } });
  const starts = t.mock.method(childProcess, 'spawn', () => child);
  const timeout = globalThis.setTimeout;
  let expire;
  t.mock.method(globalThis, 'setTimeout', (fn, delay, ...args) => {
    if (delay === 120000) expire = fn;
    return timeout(fn, delay, ...args);
  });
  const ready = wal.prepareSingleCommit();
  let returned = false;
  const operation = ready.commit(input).finally(() => { returned = true; });
  assert.ok(child.stdin.readableLength > 0);
  expire();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(returned, false);
  child.emit('close', null, 'SIGKILL');
  await assert.rejects(operation, { code: 'CORTEX_NATIVE_MUTATING_CRASH_RECOVERY_REQUIRED' });
  assert.equal(starts.mock.callCount(), 1);
  assert.deepEqual(bridge.getNativeUsageStats(), before);
  assert.equal(fs.readFileSync(input.target, 'utf8'), 'before');
});

test('an unrelated response after sending cannot trigger another commit', windows, async t => {
  const input = fixture(t), usage = bridge.getNativeUsageStats();
  const child = Object.assign(new EventEmitter(), { pid: 123, stdin: new PassThrough(), stdout: new PassThrough() });
  const calls = t.mock.method(childProcess, 'spawn', () => child);
  const operation = wal.prepareSingleCommit().commit(input);
  assert.ok(child.stdin.readableLength > 0);
  child.stdout.write(JSON.stringify({ requestId: 'old', ok: true, exitCode: 0, result: { code: 0 },
    error: null, meta: { engine: 'rust', elapsedMs: 1, protocolVersion: pin.protocolVersion } }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(child.stdout.readableLength, 0);
  child.emit('close', 0, null);
  await assert.rejects(operation, err =>
    err.code === 'CORTEX_NATIVE_MUTATING_CRASH_RECOVERY_REQUIRED'
      && err.cause?.message === 'CORTEX_NATIVE_RESPONSE_INVALID');
  assert.equal(calls.mock.callCount(), 1);
  assert.deepEqual(bridge.getNativeUsageStats(), usage);
  assert.equal(fs.readFileSync(input.target, 'utf8'), 'before');
});

test('worker sends nothing before the final checkpoint, even on cancellation', windows, async t => {
  const { repoRoot, target } = fixture(t), calls = observe(t);
  for (const stop of [true, false]) {
    let seen = false;
    const result = await loop.runWorkerReviewLoop({
      repoRoot, allowedPaths: ['lib'], injectMemory: false,
      runWorker: async ({ workDir }) => {
        fs.writeFileSync(path.join(workDir, 'lib/x'), 'after');
        return { ok: true };
      },
      runReview: async () => ({ findings: [] }),
      onCheckpoint(stage) {
        if (stage !== 'before_wal') return;
        seen = !!calls.at(-1) && !calls.at(-1).child.stdin.bytesWritten;
        if (stop) throw Error('stop before commit');
      },
    });
    assert.ok(seen, result.reason);
    const last = calls.at(-1);
    assert.ok(last.closed);
    assert.equal(!!last.child.stdin.bytesWritten, !stop);
    assert.equal(result.code === 0, !stop, result.reason);
    assert.equal(fs.readFileSync(target, 'utf8'), stop ? 'before' : 'after');
  }
  assert.equal(calls.length, 2);
});
