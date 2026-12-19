'use strict';

const bridge = require('./cortex-native-bridge.cjs');
const EXIT_PASS = 0, EXIT_VIOLATION = 2;

// Both the CLI and maintenance run a new Rust process per scan. The CLI alone
// can supply the JS fallback. No stream, cached result or relaxed exit status.
function check(payload, env, jsFallback) {
  const reply = bridge.runNativeCommandSync({
    cmd: 'solio-isolation', workspaceRoot: payload.repoRoot, env, payload,
    timeoutMs: 60_000, jsFallback,
  });
  return checkedReport(reply, payload.skipSource);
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
