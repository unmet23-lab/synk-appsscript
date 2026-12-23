'use strict';
const {isMainThread, parentPort, workerData} = require('node:worker_threads');

const MAX_SHOWN = 500;
const CHUNK = 512;

function summarize(report) {
  const counts = {}, orphans = [], approved = new Map();
  for (const file of report.files) {
    counts[file.category] = (counts[file.category] || 0) + 1;
    if (file.category !== 'orphan') continue;
    approved.set(file.path, file.sha256);
    if (orphans.length < MAX_SHOWN) {
      orphans.push({path: file.path, sha256: file.sha256,
        evidence: (file.evidence || []).slice(0, 3).map(({path, line, reason}) => ({path, line, reason}))});
    }
  }
  // Verification can select any orphan, even one beyond the display limit.
  return {approved, summary: {counts, orphans, uncertainties: report.uncertainties.length, issues: report.issues.length}};
}

// Never let one structured clone put the entire file tree back on the
// main thread. Wait for an acknowledgement before sending another batch.
async function sendRows(key, rows, signal) {
  const {once} = require('node:events');
  for (let i = 0; i < rows.length; i += CHUNK) {
    signal.throwIfAborted();
    parentPort.postMessage({key, rows: rows.slice(i, i + CHUNK)});
    await once(parentPort, 'message', {signal});
  }
}

async function work({task, root, options}, signal) {
  if (task === 'verify') {
    // Keep child process tracking in the host's account/write-guard context.
    const {on} = require('node:events');
    const execute = async (command, settings) => {
      signal.throwIfAborted();
      const replies = on(parentPort, 'message', {signal});
      parentPort.postMessage({command, settings});
      for await (const [msg] of replies) {
        if (!msg || typeof msg !== 'object' || !('check' in msg || 'error' in msg)) continue;
        if ('error' in msg) throw msg.error;
        return msg.check;
      }
      throw new Error('Verification channel closed');
    };
    return require('./harness-clean-verify.cjs').verifyCleanup(root, options, execute);
  }
  const {checkedDirectory, inventory} = require('./harness-clean-fs.cjs');
  const {runNativeCommandAsync} = require('./pc-audit-native.cjs');
  const canonical = checkedDirectory(root);
  let snapshot = await runNativeCommandAsync({cmd: 'harness_fast_inventory', root: canonical},
    {signal, timeoutMs: options.timeoutMs ?? 120000});
  signal.throwIfAborted();
  const engine = snapshot ? 'rust' : 'js';
  if (!snapshot) {
    snapshot = inventory(canonical);
    // The scan only consumes the projection. Full Stats stay in the snapshot
    // copier for its before/after identity checks.
    snapshot.files = snapshot.files.map(({path, size, mode}) => ({path, size, mode}));
  }
  if (task === 'inventory') {
    for (const key of ['files', 'directories', 'issues', 'links']) await sendRows(key, snapshot[key], signal);
    return {engine, root: canonical};
  }
  const report = require('./harness-clean-scan.cjs').scanInventory(snapshot, options);
  if (task === 'scan') {
    const {approved, summary} = summarize(report);
    await sendRows('approved', [...approved], signal);
    return {summary};
  }
  for (const key of ['files', 'issues', 'uncertainties']) await sendRows(key, report[key], signal);
  for (const [key, rows] of Object.entries(report.graph)) await sendRows(key, rows, signal);
  return {graphKeys: Object.keys(report.graph)};
}

if (!isMainThread && workerData?.harnessClean === true) {
  const controller = new AbortController();
  parentPort.on('message', value => {
    if (value === 'cancel') controller.abort();
  });
  work(workerData, controller.signal)
    .then(result => parentPort.postMessage({result}), error => parentPort.postMessage({error, code: error.code}))
    .finally(() => parentPort.close());
}
