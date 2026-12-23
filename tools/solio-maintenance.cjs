#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { assertNoSymlinkChain, writeJsonAtomicSync, sha256Hex } = require('./lib/cortex-common.cjs');
const { measure, summarize } = require('./cortex-cold-times.cjs');
const root = path.resolve(__dirname, '..');
const count = 30;
const minimum = 10;

function head() {
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 30000 }).trim();
}

// Phase medians are diagnostic only. In particular, a child interval minus
// its engine timer includes protocol and exit costs, not just scheduler wait.
function phases(rows) {
  const series = {
    scanOuterMs: r => r.scanMs - r.scanTiming?.readyMs - r.scanTiming?.setupMs - r.scanTiming?.childMs,
    scanBeforeNativeMs: r => r.scanTiming?.beforeNativeMs,
    scanAfterNativeMs: r => r.scanTiming?.afterNativeMs,
    scanReadyMs: r => r.scanTiming?.readyMs,
    scanSetupMs: r => r.scanTiming?.setupMs,
    scanChildExtraMs: r => r.scanTiming?.childMs - r.scanEngineMs,
    scanEngineMs: r => r.scanEngineMs,
    singleSetupMs: r => r.singleTiming?.setupMs,
    singleChildExtraMs: r => r.singleTiming?.childMs - r.singleTiming?.engineMs,
    singleEngineMs: r => r.singleTiming?.engineMs,
    singleCompletionMs: r => r.singleTiming?.completionMs,
    singleNodeCpuMs: r => r.singleTiming?.nodeCpuMs,
  };
  const result = {};
  for (const [key, value] of Object.entries(series)) {
    const values = rows.map(value);
    if (!values.every(v => Number.isFinite(v) && v >= 0)) continue;
    values.sort((a, b) => a - b);
    const n = values.length;
    result[key] = { median: (values[(n - 1) >> 1] + values[n >> 1]) / 2,
      p95: values[Math.ceil(n * 0.95) - 1], max: values[n - 1] };
  }
  return result;
}

// Two volume-wide observations outside the timed calls. They show concurrent
// activity, not which process caused an individual delay.
function diskSnapshot() {
  if (process.platform !== 'win32') return [];
  const exe = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const query = 'Get-CimInstance Win32_PerfRawData_PerfDisk_LogicalDisk -ErrorAction Stop | ' +
    'Select-Object Name,Frequency_PerfTime,AvgDisksecPerRead,AvgDisksecPerRead_Base,' +
    'AvgDisksecPerWrite,AvgDisksecPerWrite_Base,Frequency_Sys100NS,PercentDiskReadTime,PercentDiskWriteTime | ConvertTo-Json -Compress';
  const raw = execFileSync(exe, ['-NoProfile', '-NonInteractive', '-Command', query],
    { encoding: 'utf8', timeout: 15_000, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const drives = [root, require('node:os').tmpdir()].map(p => path.parse(p).root.slice(0, 2).toUpperCase());
  return [].concat(JSON.parse(raw)).filter(d => /^[A-Z]:$/.test(d?.Name) && drives.includes(d.Name));
}

function observe(read, probes) {
  const started = performance.now();
  let state = 'unavailable';
  try {
    const data = read();
    if (data.length) state = 'read';
    return data;
  } catch (err) {
    if (err?.code === 'ETIMEDOUT') state = 'timeout';
    return [];
  } finally {
    // No command line or exception text in the scheduled status.
    probes.push({ state, elapsedMs: performance.now() - started });
  }
}

function pressure(rows, before, after) {
  const disks = [];
  for (const end of after) {
    const start = before.find(d => d.Name === end.Name);
    const hz = end.Frequency_PerfTime;
    if (!Number.isSafeInteger(hz) || hz <= 0 || hz !== start?.Frequency_PerfTime) continue;
    for (const op of ['Read', 'Write']) {
      const ticks = 'AvgDisksecPer' + op, base = ticks + '_Base';
      if (![start[ticks], end[ticks], start[base], end[base]].every(n => Number.isSafeInteger(n) && n >= 0)) continue;
      // AvgDisksecPer* exposes only the low 32 bits here. Accept the wide
      // raw clock only if both samples prove the same units and low bits.
      const wide = 'PercentDisk' + op + 'Time';
      if (![start, end].every(d => d.Frequency_Sys100NS === hz &&
          Number.isSafeInteger(d[wide]) && d[wide] >= 0 && d[wide] % 2 ** 32 === d[ticks])) continue;
      const elapsed = end[wide] - start[wide], operations = end[base] - start[base];
      if (elapsed < 0 || operations <= 0) continue;
      disks.push({ drive: end.Name, op, operations, meanMs: elapsed * 1000 / hz / operations });
    }
  }
  const valid = rows.filter(r => Number.isFinite(r.cpuPercent) && r.cpuPercent >= 0 && r.cpuPercent <= 100);
  return { cpuSamples: valid.length, busySamples: valid.filter(r => r.cpuPercent >= 90).length,
    diskMeanAtLeast20ms: disks.length ? disks.some(d => d.meanMs >= 20) : null, disks };
}

// Count each miss once, even when the high-load group is too small to
// compare against its baseline. Do not infer wait time from median differences.
function scanMisses(rows, limit) {
  const result = { samples: rows.length, misses: 0, beforeNative: 0,
    engine: 0, childOther: 0, afterNative: 0, combined: 0, unknown: 0 };
  for (const row of rows) {
    if (row.scanMs < limit) continue;
    result.misses++;
    const { beforeNativeMs, afterNativeMs, childMs } = row.scanTiming || {};
    const parts = [beforeNativeMs, row.scanEngineMs, childMs - row.scanEngineMs, afterNativeMs];
    if (!Number.isFinite(childMs) || !parts.every(v => Number.isFinite(v) && v >= 0) ||
        beforeNativeMs + childMs + afterNativeMs > row.scanMs + 0.01) result.unknown++;
    else if (beforeNativeMs >= limit) result.beforeNative++;
    else if (row.scanEngineMs >= limit) result.engine++;
    else if (childMs - row.scanEngineMs >= limit) result.childOther++;
    else if (afterNativeMs >= limit) result.afterNative++;
    else result.combined++;
  }
  return result;
}

function assess(data, baseline) {
  const rows = data.rows;
  if (data.failed || rows.length !== (data.supplement ? count + minimum : count) || rows.some(r => !(r.files > 0) ||
      r.files !== rows[0].files || !r.scanPid || !r.writePid || r.priority !== rows[0].priority ||
      ['priorityAtStart', 'priorityAfterScan'].some(k => k in r && r[k] !== r.priority))) {
    throw Error('incomplete measurement or changed conditions');
  }
  const totals = summarize(rows);
  const groups = {}, regressions = [];
  for (const name of ['busy', 'normal']) {
    // Supplemental normal observations count for strict totals only.
    const source = name === 'normal' ? rows.slice(0, count) : rows;
    const group = source.filter(r => Number.isFinite(r.cpuPercent) && r.cpuPercent >= 0 &&
      r.cpuPercent <= 100 && (r.cpuPercent >= 90) === (name === 'busy'));
    if (group.length < minimum) {
      groups[name] = { samples: group.length, state: 'insufficient' };
      continue;
    }
    const stats = summarize(group);
    const prev = baseline[name];
    const comparable = prev && prev.priority === group[0].priority && prev.node === data.node;
    const changes = comparable ? ['inputs', 'binary', 'index'].filter(k => prev[k] !== data[k]) : [];
    groups[name] = { binary: data.binary, index: data.index, changes, state: stats.ok ? 'pass' : 'miss', samples: group.length, ...stats,
      phases: phases(group), inputs: data.inputs, node: data.node, priority: group[0].priority, startedAt: data.startedAt,
      previous: comparable ? prev.startedAt : null };
    if (comparable) {
      for (const key of ['scan', 'single']) {
        for (const metric of ['median', 'p95']) {
          const before = prev[key][metric], after = stats[key][metric];
          if (after >= before * 1.20) regressions.push({ name, key, metric, before, after,
            inputsChanged: changes.length > 0, changes });
        }
      }
    }
  }
  const state = regressions.some(r => !r.inputsChanged) ? 'regression' :
    regressions.length ? 'changed-inputs' : !totals.ok ? 'miss' :
    groups.busy.state === 'insufficient' ? 'insufficient' : 'pass';
  const busy = rows.filter(r => Number.isFinite(r.cpuPercent) && r.cpuPercent >= 90 && r.cpuPercent <= 100);
  const scanMiss = { all: scanMisses(rows, totals.scan.limit), busy: scanMisses(busy, totals.scan.limit) };
  return { state, groups, regressions, totals, scanMiss };
}

function storage(dir) {
  const file = key => path.join(dir, key + '.json');
  return {
    read(key) {
      const p = file(key);
      assertNoSymlinkChain(dir, p);
      return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
    },
    save(key, record) {
      writeJsonAtomicSync(file(key), record, { rootDir: dir });
    },
  };
}

function preflight(reproduce = false) {
  const { pair, exportRows, verifyInputs } = require('./lib/solio-index-refresh.cjs');
  const { sha256FileSync } = require('./lib/cortex-common.cjs');
  const installed = pair(root);
  const rows = exportRows(root, installed.bin);
  const fingerprint = verifyInputs(root, installed, rows, !reproduce);
  if (reproduce) {
    const candidate = require('./cortex-native/install.cjs').build();
    if (sha256FileSync(candidate) !== installed.hash) throw Error('SOLIO_REPRODUCE_MISMATCH');
    require('node:assert/strict').deepEqual(pair(root), installed);
    verifyInputs(root, installed, rows);
  }
  return { binary: installed.hash, index: installed.digest, fingerprint, reproduced: reproduce,
    inputs: sha256Hex(rows) };
}

function inputHash() {
  return preflight().inputs;
}

function watch(record, saveProgress, io, take = measure, revision = head, hash = inputHash,
    readDisk = take === measure ? diskSnapshot : () => [], clock = () => performance.now()) {
  const started = clock();
  record.revision = revision();
  record.inputs = hash();
  record.requested = count;
  record.rows = [];
  const baseline = io.read('baseline') || {};
  record.diskProbes = [];
  const before = observe(readDisk, record.diskProbes);
  const checkpoint = row => { record.rows.push(row); saveProgress(); };
  function verify() {
    const endInputs = hash(), endRevision = revision();
    if (endInputs !== record.inputs || endRevision !== record.revision) {
      record.drift = { endInputs, endRevision };
      throw Error('checkout changed during measurement');
    }
  }
  const data = take(count, checkpoint);
  Object.assign(record, data);
  delete record.cpuAtLeast90;
  delete record.ok;
  if (data.failed) throw Error(data.failed.message);
  const { busySamples } = pressure(data.rows, [], []);
  // Never replay a failed operation or overwrite the first 30 observations.
  // One extra batch of fresh fixtures, only early in the initial watch.
  if (busySamples < minimum && !record.retryOf &&
      record.binary && record.index && clock() - started + (record.waitedMs || 0) < 120_000) {
    verify();
    record.primary = assess(record, baseline);
    delete record.scan;
    delete record.single;
    record.requested = count + minimum;
    record.rows = data.rows.slice();
    saveProgress();
    const extra = take(minimum, checkpoint);
    record.rows = data.rows.concat(extra.rows);
    record.supplement = { startedAt: extra.startedAt, completed: extra.rows.length,
      binary: extra.binary, index: extra.index, node: extra.node };
    if (extra.failed) {
      record.failed = { ...extra.failed, batch: 'supplement' };
      record.notStarted = extra.notStarted;
      throw Error(extra.failed.message);
    }
    if (['binary', 'index', 'node'].some(k => extra[k] !== record[k])) throw Error('measurement inputs changed');
  }
  record.pressure = pressure(record.rows, before, observe(readDisk, record.diskProbes));
  verify();
  const result = assess(record, baseline);
  Object.assign(record, result, { scan: result.totals.scan, single: result.totals.single });
  for (const [key, group] of Object.entries(result.groups)) {
    if (group.state !== 'insufficient') baseline[key] = group;
  }
  saveProgress();
  io.save('baseline', baseline);
}

function run(job, workspace, dir, lockError, waitedMs, retryOf, completed, pending, runWatch = watch) {
  const io = storage(dir);
  const id = job + '-' + new Date().toISOString().replaceAll(':', '-') + '-' + randomUUID();
  const record = { id, job, state: 'running', start: new Date().toISOString() };
  const save = () => io.save(id, record);
  record.waitedMs = waitedMs;
  if (retryOf) record.retryOf = retryOf;
  save();
  io.save(job, { id });
  try {
    if (lockError) { record.step = 'lock'; throw lockError; }
    if (job === 'watch') runWatch(record, save, io);
    else {
      if (retryOf && io.read(retryOf)?.compareTimeout === true) record.serialRetry = true;
      Object.assign(record, require('./lib/solio-index-refresh.cjs').refresh(workspace, record, save, pending));
    }
  } catch (error) {
    record.state = 'error';
    record.error = error.message.slice(-3000);
    if (error.stdout) record.stdout = error.stdout.toString().slice(-2400);
    if (error.stderr) record.stderr = error.stderr.toString().slice(-1200);
    if (record.rows) record.completed = record.rows.length;
    if (job === 'refresh' && !lockError) {
      try { record.sourceMoved = require('./lib/solio-index-refresh.cjs').sourceMoved(workspace, record); }
      catch { /* Without the marker there is no retry. The original failure stays as it is. */ }
    }
  }
  record.ok = ['pass', 'current', 'updated'].includes(record.state);
  record.finish = new Date().toISOString();
  save();
  const { rows, ...summary } = record;
  io.save(job + '-status', summary);
  if (completed) completed(summary);
  console.log(JSON.stringify(summary));
  // Separate an interrupted check from a timing miss and from a slowdown.
  return { error: 2, miss: 1, insufficient: 3, regression: 4, 'changed-inputs': 5 }[record.state] ?? 0;
}

async function acquire(name, waitMs) {
  const until = Date.now() + waitMs;
  while (true) {
    const lock = net.createServer(socket => socket.destroy());
    try {
      await new Promise((resolve, reject) => {
        lock.once('error', reject);
        lock.listen(name, resolve);
      });
      return lock;
    } catch (error) {
      if (error.code !== 'EADDRINUSE' || Date.now() >= until) throw error;
      await new Promise(resolve => setTimeout(resolve, Math.min(5000, until - Date.now())));
    }
  }
}

const minute = 60_000;

// Retry only an explicit refusal before publication, after the caller's
// finally block restored its two owned outputs. Never replay a WAL command.
function retryDelays(record) {
  if (record?.state !== 'error' || record.retryOf || record.recoveryError) return [];
  // Only the initial, read-only pair has this marker. Never replay a timed-out publish.
  if (record.job === 'refresh' && record.step === 'compare' && record.parallel === true &&
      record.compareTimeout === true && record.revision && record.previous) return [1];
  if (record.job === 'refresh' && record.step === 'publish' && record.queueTimeout === true) return [5];
  // A timed-out PC shard gets a single fresh run after its changes were restored.
  if (record.job === 'refresh' && record.step === 'publish' && record.incompletePC?.length) return [1];
  // New code landed while the trees were being checked and nothing was sent. Begin again once from the new base.
  if (record.job === 'refresh' && record.sourceMoved === true && !record.publishStarted) return [1];
  // A complete but invalidated fixture series can be measured once from
  // scratch. A failed or incomplete WAL request is never submitted again.
  if (record.job === 'watch' && record.drift && !record.failed && record.completed === count &&
      record.requested === count && record.revision && record.inputs &&
      record.drift.endRevision && record.drift.endInputs &&
      (record.drift.endRevision !== record.revision || record.drift.endInputs !== record.inputs)) return [1];
  if (record.job === 'watch' && !record.primary && record.failed?.step === 'solio-isolation' &&
      record.failed['solio-isolation']?.status === 2 && record.revision && record.inputs) return [2, 5];
  return [];
}

function readyAfterFailure(record, probe) {
  if (record.job === 'refresh') return true;
  const revision = probe.head();
  const inputs = probe.hash();
  if (revision === record.revision && inputs === record.inputs) return false;
  // A new commit is not proof of recovery. Run the complete read-only scan
  // before starting another series. A violation must never update a baseline.
  probe.scan();
  return revision === probe.head() && inputs === probe.hash();
}

async function scheduled(job, io, lock, attempt, probe, {
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  clock = () => performance.now(),
} = {}) {
  const started = clock();
  let first;
  try { first = await lock(5 * minute); }
  catch (error) { return attempt(error, clock() - started); }
  let code, original;
  try {
    code = attempt(null, clock() - started, undefined, summary => { original = summary; });
  } finally { first.close(); }
  if (code !== 2 || original?.job !== job) return code;
  const checks = [];
  // A refresh retry at minute 59 leaves about 6 minutes for setup, 50 for publishing and 5 for recovery within two hours.
  const latest = started + (job === 'watch' ? 9 : 59) * minute;
  for (const delay of retryDelays(original)) {
    if (clock() + delay * minute > latest) break;
    // Sleeping must not hold the shared lock or prevent a manual recovery.
    await sleep(delay * minute);
    const row = { at: new Date().toISOString() };
    checks.push(row);
    const save = () => io.save(original.id + '-recheck', { id: original.id, checks });
    let held;
    try {
      const wait = clock();
      held = await lock(0);
      const waitedMs = clock() - wait;
      if (io.read(job)?.id !== original.id) {
        row.state = 'superseded';
        break;
      }
      if (clock() > latest) { row.state = 'expired'; break; }
      if (!readyAfterFailure(original, probe)) { row.state = 'not-ready'; continue; }
      if (clock() > latest) { row.state = 'expired'; break; }
      row.state = 'retry';
      save();
      return attempt(null, waitedMs, original.id, undefined, original.incompletePC);
    } catch (err) {
      if (row.state === 'retry') throw err;
      row.state = 'blocked';
      row.error = String(err.message).slice(-500);
    } finally {
      held?.close();
      // A successful retry already recorded its intent before starting.
      // Do not mask its actual exit code with a second diagnostic write.
      if (row.state !== 'retry') save();
    }
  }
  return code;
}


async function main([job, workspace, ...extra]) {
  if (process.platform !== 'win32' || process.arch !== 'x64' || !process.env.LOCALAPPDATA ||
      !['watch', 'refresh', 'status', 'preflight'].includes(job) || extra.length ||
      (job === 'refresh' ? !workspace : job === 'preflight'
        ? workspace !== undefined && workspace !== '--reproduce' : workspace !== undefined)) {
    throw Error('Windows x64: solio-maintenance.cjs watch | refresh <worktree> | status | preflight [--reproduce]');
  }
  if (job === 'preflight') {
    console.log(JSON.stringify(preflight(workspace === '--reproduce')));
    return;
  }
  const dir = path.join(process.env.LOCALAPPDATA, 'SYNK', 'solio-health');
  assertNoSymlinkChain(process.env.LOCALAPPDATA, dir);
  fs.mkdirSync(dir, { recursive: true });
  if (job === 'status') {
    const io = storage(dir);
    for (const key of ['refresh', 'watch']) {
      const id = io.read(key)?.id;
      if (!id) continue;
      const { rows, ...summary } = io.read(id);
      console.log(JSON.stringify({ ...summary, completed: rows?.length }, null, 2));
    }
    return;
  }
  // Both tasks share this OS-owned lock. Windows releases it on process death.
  process.exitCode = await scheduled(job, storage(dir),
    wait => acquire(String.raw`\\.\pipe\SYNK-Solio-Maintenance-v1`, wait),
    (error, elapsed, retryOf, completed, pending) => run(job, workspace, dir, error, elapsed, retryOf, completed, pending),
    { head, hash: inputHash, scan: () => require('./lib/solio-index-refresh.cjs').scan(root) });
}

if (require.main === module) main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 2;
});
module.exports = { pressure, assess, storage, watch, acquire, run, scheduled, retryDelays };

