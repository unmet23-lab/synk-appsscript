'use strict';
const {Worker} = require('node:worker_threads');
const entry = require('node:path').join(__dirname, 'harness-clean-worker-entry.cjs');

function runHarness(task, root, {signal, env = process.env, ...options} = {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    // Windows Worker environment keys are case sensitive, unlike the main thread.
    const workerEnv = {...env};
    if (process.platform === 'win32') {
      for (const key of ['PATH', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT']) {
        if (env[key]) workerEnv[key] = env[key];
      }
    }
    const worker = new Worker(entry, {workerData: {harnessClean: true, task, root, options}, env: workerEnv});
    const rows = Object.create(null), approved = new Map();
    let settled = false, stopTimer;
    function finish(error, result) {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve(result);
    }
    function abort() {
      worker.postMessage('cancel');
      // Give Rust time to receive its cancel ID. Synchronous JS parsing can
      // instead be stopped by terminating the read-only worker.
      stopTimer = setTimeout(() => worker.terminate(), 250);
      stopTimer.unref?.();
      finish(signal.reason);
    }
    signal?.addEventListener('abort', abort, {once: true});
    worker.on('message', ({key, rows: chunk, error, code, result, command, settings}) => {
      if (settled) return;
      if (task === 'verify' && command) {
        const reply = message => { if (!settled) worker.postMessage(message); };
        require('./harness-clean-verify-command.cjs').runCommand(command, settings)
          .then(check => reply({check}), error => reply({error}));
        return;
      }
      if (key) {
        if (key === 'approved') {
          for (const [file, hash] of chunk) approved.set(file, hash);
        } else (rows[key] ??= []).push(...chunk);
        worker.postMessage('next');
        return;
      }
      if (error && code) error.code = code;
      if (result && task === 'inventory') {
        result = {engine: result.engine, inventory: {root: result.root, files: rows.files || [],
          directories: rows.directories || [], issues: rows.issues || [], links: rows.links || []}};
      } else if (result && task === 'report') {
        const graph = Object.fromEntries(result.graphKeys.map(key => [key, rows[key] || []]));
        result = {files: rows.files || [], graph, issues: rows.issues || [], uncertainties: rows.uncertainties || []};
      } else if (result && task === 'scan') result.approved = approved;
      finish(error, result);
    });
    worker.once('error', finish);
    worker.once('exit', code => {
      clearTimeout(stopTimer);
      finish(new Error('Harness worker exited before replying (' + code + ')'));
    });
  });
}
module.exports = {runHarness};
