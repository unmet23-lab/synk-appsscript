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
      inputs: data.inputs, node: data.node, priority: group[0].priority, startedAt: data.startedAt,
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
  if (hash() !== record.inputs || revision() !== record.revision) throw Error('checkout changed during measurement');
  const result = assess(record, baseline);
  Object.assign(record, result);
  for (const [key, group] of Object.entries(result.groups)) {
    if (group.state !== 'insufficient') baseline[key] = group;
  }
  saveProgress();
  io.save('baseline', baseline);
}

function run(job, workspace, dir, lockError, waitedMs) {
  const io = storage(dir);
  const id = job + '-' + new Date().toISOString().replaceAll(':', '-') + '-' + randomUUID();
  const record = { id, job, state: 'running', start: new Date().toISOString() };
  const save = () => io.save(id, record);
  record.waitedMs = waitedMs;
  save();
  io.save(job, { id });
  try {
    if (lockError) { record.step = 'lock'; throw lockError; }
    if (job === 'watch') watch(record, save, io);
    else Object.assign(record, require('./lib/solio-index-refresh.cjs').refresh(workspace, record, save));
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
  const start = Date.now();
  let lock;
  try {
    lock = await acquire(String.raw`\\.\pipe\SYNK-Solio-Maintenance-v1`, 5 * 60000);
  } catch (error) {
    process.exitCode = run(job, workspace, dir, error, Date.now() - start);
    return;
  }
  try { process.exitCode = run(job, workspace, dir, null, Date.now() - start); }
  finally { lock.close(); }
}

if (require.main === module) main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 2;
});
module.exports = { assess, storage, watch, acquire, run };

