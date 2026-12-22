'use strict';

const bridge = require('./cortex-native-bridge.cjs');
const EXIT_PASS = 0, EXIT_VIOLATION = 2;

// Both the CLI and maintenance run a new Rust process per scan. The CLI alone
// can supply the JS fallback. No stream, cached result or relaxed exit status.
function check(payload, env, jsFallback) {
  const trace = (env ?? process.env).SYNK_SOLIO_COLD_TIMES === '1';
  const timing = trace ? { readyMs: performance.now() } : null;
  const options = {
    cmd: 'solio-isolation', workspaceRoot: payload.repoRoot, env, payload,
    timeoutMs: 60_000, jsFallback,
  };
  if (trace) {
    const { spawnSync } = require('node:child_process');
    options.spawnImpl = (...args) => {
      // Use the host's monotonic clock to locate the native interval inside
      // the parent's wall time. Never compare process-relative time origins.
      timing.spawnAtNs = process.hrtime.bigint().toString();
      const start = performance.now();
      timing.setupMs = start - timing.readyMs;
      const child = spawnSync(...args);
      timing.childMs = performance.now() - start;
      timing.returnAtNs = process.hrtime.bigint().toString();
      return child;
    };
  }
  const report = checkedReport(bridge.runNativeCommandSync(options), payload.skipSource);
  if (trace && report.meta?.engine === 'rust') report.meta = { ...report.meta, timing };
  return report;
}

function checkedReport(reply, skipSource = false) {
  const r = reply.result;
  if (!r || !Array.isArray(r.violations) || r.ok !== !r.violations.length || r.ok !== reply.ok ||
      r.code !== reply.exitCode || r.code !== (r.ok ? EXIT_PASS : EXIT_VIOLATION) ||
      (!skipSource && r.ok && (!Number.isSafeInteger(r.scannedSourceFiles) || r.scannedSourceFiles <= 0))) {
    throw new Error(reply.error || 'CORTEX_INVALID_SCAN_RESULT');
  }
  return { ...r, exitCode: reply.exitCode, meta: reply.meta };
}

module.exports = { check, checkedReport, EXIT_PASS, EXIT_VIOLATION };
