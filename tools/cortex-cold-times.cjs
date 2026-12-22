#!/usr/bin/env node
'use strict';

// Opt-in diagnostic. Every sample runs in a fresh Node and native process.
// Scan this checkout using the standard bridge (including its normal access-time
// marker). The test transaction and both WAL counters use a disposable directory.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createHash, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const sha = b => createHash('sha256').update(b).digest('hex');
const scanPath = path.join(__dirname, 'check-solio-isolation.mjs');
const clock = () => performance.now();

function writeOne() {
  process.env.SYNK_CORTEX_NATIVE = 'require';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cold-'));
  try {
    const repoRoot = fs.realpathSync.native(dir);
    process.env.SYNK_CORTEX_TELEMETRY_DIR = path.join(repoRoot, 'counts');
    const wal = require('./worker-loop/wal-bridge.cjs');
    const before = Buffer.from('before'), after = randomBytes(32);
    const rel = 'lib/sample.txt', target = path.join(repoRoot, rel);
    const sourcePath = path.join(repoRoot, 'candidate');
    fs.mkdirSync(path.dirname(target));
    fs.writeFileSync(target, before, { flag: 'wx' });
    fs.writeFileSync(sourcePath, after, { flag: 'wx' });
    const st = fs.statSync(target, { bigint: true });
    const runId = 'cold-measure';
    const input = { repoRoot, runId, entries: [{ op: 'MODIFY', rel, sourcePath,
      baseStartHash: sha(before), baseStartFileId: st.dev + ':' + st.ino, sourceHash: sha(after) }] };
    const readTiming = require('./lib/cortex-native-bridge.cjs').timeNextWalCommit();
    const usage = process.cpuUsage();
    const start = clock();
    const result = wal.commitWithWal(input);
    const ms = clock() - start;
    const cpu = process.cpuUsage(usage);
    assert.equal(result.code, 0);
    assert.deepEqual(result.imported, [rel]);
    assert.deepEqual(fs.readFileSync(target), after);
    assert.equal(fs.existsSync(wal.walDirFor(repoRoot, runId)), false);
    const counters = fs.readdirSync(process.env.SYNK_CORTEX_TELEMETRY_DIR).filter(f => f.endsWith('.json'));
    assert.equal(counters.length, 2);
    for (const file of counters) {
      const row = JSON.parse(fs.readFileSync(path.join(process.env.SYNK_CORTEX_TELEMETRY_DIR, file), 'utf8'));
      assert.equal(row.native, 1);
      assert.equal(row.fallback, 0);
    }
    const { begin, end, engineMs } = readTiming();
    assert.ok(begin >= start && end >= begin && end <= start + ms + 0.001 &&
      Number.isFinite(engineMs) && engineMs >= 0);
    return { ms, pid: process.pid, timing: { setupMs: begin - start, childMs: end - begin,
      engineMs, completionMs: start + ms - end, nodeCpuMs: (cpu.user + cpu.system) / 1000 } };
  } finally {
    fs.rmSync(dir, { force: true, recursive: true, maxRetries: 4 });
  }
}

function cpu() {
  let idle = 0, total = 0;
  for (const { times } of os.cpus()) {
    idle += times.idle;
    total += Object.values(times).reduce((a, b) => a + b, 0);
  }
  return { idle, total };
}

// Discard invalid cross-process bounds rather than changing the measured total.
function scanIntervals(timing, startNs, endNs, elapsed) {
  if (!timing) return timing;
  const { spawnAtNs, returnAtNs, ...local } = timing;
  const valid = s => typeof s === 'string' && /^\d{1,20}$/.test(s);
  if (!valid(spawnAtNs) || !valid(returnAtNs)) return local;
  const spawn = BigInt(spawnAtNs), done = BigInt(returnAtNs);
  if (!(startNs <= spawn && spawn <= done && done <= endNs)) return local;
  const beforeNativeMs = Number(spawn - startNs) / 1e6;
  const afterNativeMs = Number(endNs - done) / 1e6;
  if (!(Number.isFinite(local.childMs) && local.childMs >= 0 &&
      beforeNativeMs + local.childMs + afterNativeMs <= elapsed + 0.01)) return local;
  return { ...local, beforeNativeMs, afterNativeMs };
}

function sample(progress) {
  const priorityAtStart = os.getPriority();
  const before = cpu();
  function call(args) {
    const step = args[0] === scanPath ? 'solio-isolation' : 'wal-commit';
    progress.step = step;
    const env = { ...process.env, SYNK_CORTEX_NATIVE: 'require' };
    if (step === 'solio-isolation') env.SYNK_SOLIO_COLD_TIMES = '1';
    const start = clock();
    const startNs = step === 'solio-isolation' ? process.hrtime.bigint() : null;
    const r = spawnSync(process.execPath, args, { cwd: root, env, windowsHide: true,
      timeout: 90_000, encoding: 'utf8' });
    const endNs = startNs === null ? null : process.hrtime.bigint();
    const elapsed = clock() - start;
    progress[step] = { elapsed, pid: r.pid, status: r.status, signal: r.signal };
    if (r.error) throw r.error;
    if (!r.pid || r.status !== 0) {
      let reason = r.stderr?.trim();
      if (!reason && step === 'solio-isolation') {
        try {
          const first = JSON.parse(r.stdout).violations?.[0];
          reason = first?.error || first?.rule;
          // Keep enough of the first violation to locate it after a checkout
          // changes. Do not log source text or unbounded diagnostics.
          if (first) progress.violation = Object.fromEntries(
            ['rule', 'file', 'line', 'viaFile', 'viaLine', 'resolved']
              .filter(k => typeof first[k] === 'string' || Number.isInteger(first[k]))
              .map(k => [k, typeof first[k] === 'string' ? first[k].slice(0, 300) : first[k]]));
        } catch { /* Preserve the status even for a malformed report. */ }
      }
      const details = reason ? ' ' + String(reason).slice(0, 800) : '';
      throw Error(step + ' failed (' + (r.signal || r.status) + ')' + details);
    }
    const value = JSON.parse(r.stdout);
    if (startNs !== null && value.meta?.timing) {
      value.meta.timing = scanIntervals(value.meta.timing, startNs, endNs, elapsed);
    }
    return { elapsed, pid: r.pid, value };
  }
  const scan = call([scanPath, '--저장소', root, '--json']);
  assert.ok(scan.value.ok && scan.value.meta.engine === 'rust' && scan.value.scannedSourceFiles > 0);
  progress.scanMs = scan.elapsed;
  progress.files = scan.value.scannedSourceFiles;
  const priorityAfterScan = os.getPriority();
  const one = call([__filename, '--one']);
  assert.equal(one.pid, one.value.pid);
  const end = cpu();
  const delta = end.total - before.total;
  return {
    priorityAtStart, priorityAfterScan, priority: os.getPriority(),
    cpuPercent: delta > 0 ? 100 * (1 - (end.idle - before.idle) / delta) : null,
    files: scan.value.scannedSourceFiles, scanPid: scan.pid, writePid: one.pid,
    scanMs: scan.elapsed, scanEngineMs: scan.value.meta.elapsedMs,
    scanTiming: scan.value.meta.timing,
    singleMs: one.value.ms, singleWithFixtureMs: one.elapsed, singleTiming: one.value.timing,
  };
}

function summarize(rows) {
  assert.ok(rows.length > 0);
  function stats(field, limit) {
    const a = rows.map(row => row[field]).sort((x, y) => x - y);
    assert.ok(a.every(x => Number.isFinite(x) && x > 0));
    const n = a.length;
    return { limit, under: a.filter(x => x < limit).length, samples: n,
      median: (a[(n - 1) >> 1] + a[n >> 1]) / 2, p95: a[Math.ceil(0.95 * n) - 1], max: a[n - 1] };
  }
  const scan = stats('scanMs', 300), single = stats('singleMs', 5);
  return { scan, single, ok: scan.under === rows.length && single.under === rows.length };
}

// Preserve completed observations on interruption without treating a partial
// series as a benchmark or retrying a transaction.
function collect(n, take, verify, meta, checkpoint) {
  const rows = [];
  let progress;
  try {
    for (let i = 0; i < n; i++) {
      progress = { attempt: i + 1 };
      rows.push(take(progress));
      if (checkpoint) {
        progress.step = 'checkpoint';
        checkpoint(rows.at(-1));
      }
      // Record the completed transaction once, then stop a mixed-priority run.
      // A priority change is neither a failed write nor a reason to replay it.
      const row = rows.at(-1);
      if (row.priority !== rows[0].priority ||
          ['priorityAtStart', 'priorityAfterScan'].some(k => k in row && row[k] !== row.priority)) {
        progress.step = 'priority';
        throw Error('process priority changed during measurement');
      }
    }
    progress = { step: 'verify' };
    verify(rows);
    const busy = rows.filter(row => row.cpuPercent >= 90);
    return { ...meta, ...summarize(rows), cpuAtLeast90: busy.length ? summarize(busy) : null, rows };
  } catch (error) {
    return { ...meta, ok: false, requested: n, completed: rows.length,
      notStarted: n - (progress.attempt ?? n), failed: { ...progress, code: error.code, message: error.message }, rows };
  }
}

function measure(n, checkpoint) {
  if (!Number.isSafeInteger(n) || n < 1 || n > 1000) throw Error('Usage: node tools/cortex-cold-times.cjs [1..1000]');
  const { verifyPinnedBinary } = require('./lib/cortex-native-bridge.cjs');
  const pin = verifyPinnedBinary();
  if (!pin.available) throw Error(pin.reason);
  const refs = pin.binPath.replace(/\.exe$/, '') + '.refs';
  const digest = process.platform === 'linux' ? 'solio-index-linux.sha256' : 'solio-index.sha256';
  const index = () => {
    const expected = fs.readFileSync(path.join(__dirname, 'cortex-native', digest), 'utf8').trim();
    const meta = fs.lstatSync(refs);
    assert.ok(meta.isFile() && meta.size > 0 && meta.size <= 64 * 1024 * 1024);
    assert.equal(sha(fs.readFileSync(refs)), expected);
    return expected;
  };
  const sealed = index();
  const startedAt = new Date().toISOString();
  return collect(n, sample, rows => {
    const current = verifyPinnedBinary();
    assert.equal(index(), sealed);
    assert.ok(current.available && current.sha256 === pin.sha256 && rows.every(row => row.files === rows[0].files));
  }, { startedAt, platform: process.platform, node: process.version, binary: pin.sha256, index: sealed }, checkpoint);
}

if (require.main === module) {
  try {
    if (process.argv.length > 3) throw Error('Usage: node tools/cortex-cold-times.cjs [1..1000]');
    const child = process.argv[2] === '--one';
    const data = child ? writeOne() : measure(Number(process.argv[2] ?? 30));
    process.stdout.write(JSON.stringify(data, null, 2) + '\n');
    if (data.failed) {
      console.error(data.failed.message);
      process.exitCode = 2;
    } else if (!child && !data.ok) process.exitCode = 1;
  } catch (err) {
    console.error(err.message);
    process.exitCode = 2;
  }
}
module.exports = { summarize, collect, measure, scanIntervals };
