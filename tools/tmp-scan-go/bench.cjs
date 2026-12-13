'use strict';

const assert = require('node:assert/strict');
const { scanInstalledRust } = require('./batch.cjs');
const { performance } = require('node:perf_hooks');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { 훑기: scanNode } = require('../tmp정리목록.js');

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { rounds: { type: 'string', default: '6' } },
});
const roots = positionals;
const rounds = Number(values.rounds);
if (roots.length === 0 || !Number.isSafeInteger(rounds) || rounds < 2 || rounds % 2 !== 0) {
  throw new Error('Usage: node bench.cjs [--rounds <even number>] <folder> [...]');
}

const folders = roots.map(root => path.resolve(root));
const scans = {
  node: () => folders.map(scanNode),
  native: () => scanInstalledRust(folders),
};

// Use the existing, already loaded Node function as the baseline. Charge the native
// helper for one process launch and for decoding its response on every pass.
const reference = scans.node();
reference.forEach((row, i) => assert.ok(!row.없음, `Missing benchmark input: ${folders[i]}`));
function check(rows, label) {
  assert.equal(rows.length, folders.length);
  rows.forEach((row, i) => assert.deepStrictEqual(row, reference[i], `${label}: ${folders[i]}`));
}
check(scans.native(), 'warm-up');

const samples = [];
for (let i = 0; i < rounds; i++) {
  const order = i % 2 === 0 ? ['node', 'native'] : ['native', 'node'];
  const sample = { order };
  for (const engine of order) {
    const start = performance.now();
    const rows = scans[engine]();
    sample[engine] = performance.now() - start;
    check(rows, `round ${i + 1}, ${engine}`);
  }
  samples.push(sample);
  console.error(`Round ${i + 1}/${rounds}: Node ${sample.node.toFixed(1)} ms, Native ${sample.native.toFixed(1)} ms`);
}

function median(engine) {
  const sorted = samples.map(s => s[engine]).sort((a, b) => a - b);
  return (sorted[rounds / 2 - 1] + sorted[rounds / 2]) / 2;
}
const nodeMs = median('node'), nativeMs = median('native');
console.log(JSON.stringify({
  engine: 'rust/windows-helper', node: process.version, platform: process.platform, arch: process.arch, folders: folders.length,
  files: reference.reduce((n, r) => n + r.파일, 0), bytes: reference.reduce((n, r) => n + r.크기, 0),
  samplesMs: samples, medianMs: { node: nodeMs, native: nativeMs }, nodeOverNative: nodeMs / nativeMs,
  results: reference,
}, null, 2));
