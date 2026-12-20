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

function assess(data, baseline) {
  const rows = data.rows;
  if (data.failed || rows.length !== count || rows.some(r => !(r.files > 0) ||
      r.files !== rows[0].files || !r.scanPid || !r.writePid || r.priority !== rows[0].priority)) {
    throw Error('incomplete measurement or changed conditions');
  }
  const totals = summarize(rows);
  const groups = {}, regressions = [];
  for (const name of ['busy', 'normal']) {
    const group = rows.filter(r => Number.isFinite(r.cpuPercent) && r.cpuPercent >= 0 &&
      r.cpuPercent <= 100 && (r.cpuPercent >= 90) === (name === 'busy'));
    if (group.length < minimum) {
      groups[name] = { samples: group.length, state: 'insufficient' };
      continue;
    }
    const stats = summarize(group);
    const prev = baseline[name];
    const comparable = prev && prev.priority === group[0].priority && prev.node === data.node;
    groups[name] = { state: stats.ok ? 'pass' : 'miss', samples: group.length, ...stats,
      phases: phases(group), inputs: data.inputs, node: data.node, priority: group[0].priority, startedAt: data.startedAt,
      previous: comparable ? prev.startedAt : null };
    if (comparable) {
      for (const key of ['scan', 'single']) {
        for (const metric of ['median', 'p95']) {
          const before = prev[key][metric], after = stats[key][metric];
          if (after >= before * 1.20) regressions.push({ name, key, metric, before, after,
            inputsChanged: prev.inputs !== data.inputs });
        }
      }
    }
  }
  const state = regressions.some(r => !r.inputsChanged) ? 'regression' :
    regressions.length ? 'changed-inputs' : !totals.ok ? 'miss' :
    groups.busy.state === 'insufficient' ? 'insufficient' : 'pass';
  return { state, groups, regressions, totals };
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

function inputHash() {
  const { pair, exportRows } = require('./lib/solio-index-refresh.cjs');
  return sha256Hex(exportRows(root, pair(root).bin));
}

function watch(record, saveProgress, io, take = measure, revision = head, hash = inputHash) {
  record.revision = revision();
  record.inputs = hash();
  record.requested = count;
  record.rows = [];
  const baseline = io.read('baseline') || {};
  const data = take(count, row => {
    record.rows.push(row);
    saveProgress();
  });
  Object.assign(record, data);
  // The raw diagnostic summarizes even one busy sample. Only classify a full group here.
  delete record.cpuAtLeast90;
  delete record.ok;
  if (data.failed) throw Error(data.failed.message);
  const endInputs = hash(), endRevision = revision();
  if (endInputs !== record.inputs || endRevision !== record.revision) {
    record.drift = { endInputs, endRevision };
    throw Error('checkout changed during measurement');
  }
  const result = assess(record, baseline);
  Object.assign(record, result);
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
    else Object.assign(record, require('./lib/solio-index-refresh.cjs').refresh(workspace, record, save, pending));
  } catch (error) {
    record.state = 'error';
    record.error = error.message.slice(-3000);
    if (error.stdout) record.stdout = error.stdout.toString().slice(-2400);
    if (error.stderr) record.stderr = error.stderr.toString().slice(-1200);
    if (record.rows) record.completed = record.rows.length;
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
  if (record.job === 'refresh' && record.step === 'publish' && record.queueTimeout === true) return [5];
  // A timed-out PC shard gets a single fresh run after its changes were restored.
  if (record.job === 'refresh' && record.step === 'publish' && record.incompletePC?.length) return [1];
  // A complete but invalidated fixture series can be measured once from
  // scratch. A failed or incomplete WAL request is never submitted again.
  if (record.job === 'watch' && record.drift && !record.failed && record.completed === count &&
      record.requested === count && record.revision && record.inputs &&
      record.drift.endRevision && record.drift.endInputs &&
      (record.drift.endRevision !== record.revision || record.drift.endInputs !== record.inputs)) return [1];
  if (record.job === 'watch' && record.failed?.step === 'solio-isolation' &&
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
      !['watch', 'refresh', 'status'].includes(job) || extra.length ||
      (job === 'refresh' ? !workspace : workspace !== undefined)) {
    throw Error('Windows x64: solio-maintenance.cjs watch | refresh <worktree> | status');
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
module.exports = { assess, storage, watch, acquire, run, scheduled, retryDelays };

