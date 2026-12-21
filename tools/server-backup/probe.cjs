'use strict';
const {spawnSync} = require('node:child_process');
const timeoutMs = 90000;
const maxOutputBytes = 8 << 20;

// Every target is prepared locally by read-status. Preserve source order,
// independent failure reporting and the existing per-node read limits.
function probeTimed(targets, engine = undefined) {
  let ready = false;
  if (targets.length > 1) {
    try {
      if (engine === undefined) engine = require('../lib/원격고속엔진.cjs');
      ready = engine?.isAvailable() === true;
    } catch { /* No command dispatched. The original reader is still safe. */ }
  }
  if (ready) {
    const outputs = [];
    for (let i = 0; i < targets.length; i += 2) {
      const pair = targets.slice(i, i+2);
      try { outputs.push(...readPair(pair, engine)); }
      catch { outputs.push(...pair.map(() => null)); }
    }
    return outputs;
  }
  return targets.map(({command,args,input}) => {
    try {
      const p = spawnSync(command,args,{input,encoding:'utf8',timeout:timeoutMs,
        maxBuffer:maxOutputBytes,windowsHide:true});
      return p.status === 0 && !p.error ? {stdout:p.stdout, finishedAt:Date.now()} : null;
    } catch { return null; }
  });
}

function readPair(targets,engine) {
    const started = Date.now();
    const reply = engine.probeSlots({targets, timeoutMs, maxOutputBytes,
      maxConcurrency: 2, overallTimeoutMs: timeoutMs + 5000}, {maxBuffer: 208 << 20});
    // Once dispatched, never re-run a timed-out command. A partial response
    // cannot be used for a different role, even if its position looks right.
    const rows = reply?.results;
    if (!Array.isArray(rows) || rows.length > targets.length) return targets.map(()=>null);
    const now = Date.now();
    return targets.map(({id},i) => {
      const r = rows.length < targets.length ? rows.find(row=>row?.id===id) : rows[i];
      if (r?.id !== id || rows.filter(row=>row?.id===id).length !== 1 || r.ok !== true ||
          r.exitCode !== 0 || r.timedOut || r.errorCode || typeof r.stdout !== 'string' ||
          Buffer.byteLength(r.stdout) > maxOutputBytes) return null;
      // Both slots start together. Estimate each completion on the local clock
      // so the slower peer's wait does not age a previously healthy result.
      const elapsed = reply.elapsedMs;
      // Clamp small scheduler overruns to the observed interval. A single
      // remaining target has no peer, so its setup time is never deducted.
      const span = Number.isFinite(elapsed) ? Math.min(elapsed, Math.max(0, now - started), timeoutMs + 5000) : 0;
      const wait = targets.length === 2 &&
        Number.isFinite(r.elapsedMs) && r.elapsedMs >= 0 && r.elapsedMs < span
        ? Math.round(span - r.elapsedMs) : 0;
      return {stdout:r.stdout, finishedAt:now-wait};
    });
}
function probe(targets,engine) {
  return probeTimed(targets,engine).map(row=>row?.stdout ?? null);
}
module.exports = {probe,probeTimed};
