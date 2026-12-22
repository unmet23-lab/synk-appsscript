// Compare two CLI revisions in fresh or pre-populated directories. Only process startup,
// synthesis, WAV writes and CLI shutdown are timed. File checks follow each run.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const [before, runs = '32', guide = '몽글', mode = 'fresh'] = process.argv.slice(2);
const count = Number(runs);
if (!before || !Number.isInteger(count) || count < 2 || count > 500 || count % 2 || !['fresh','repeat'].includes(mode))
  throw Error('node tools/bench-wav-save.mjs <previous script> [even runs: 2..500] [guide] [fresh|repeat]');
const scripts = [path.resolve(before), fileURLToPath(new URL('./감각층소리합성.js', import.meta.url))];
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wav-bench-'));
const samples = [[], []];
let reference;
function measure(script, out) {
  const args = [script, '--out', out, '--가이드', guide];
  const env = {...process.env, SYNK_CORTEX_NATIVE:'auto'};
  const start = performance.now();
  const result = spawnSync(process.execPath, args, {env, windowsHide:true, timeout:30000});
  const elapsed = performance.now() - start;
  assert.equal(result.status, 0, String(result.error || result.stderr));
  const names = fs.readdirSync(out, {recursive:true}).filter(f => f.endsWith('.wav')).sort();
  assert.equal(names.length, 39);
  const hash = createHash('sha256');
  for (const name of names) hash.update(name.split(path.sep).join('/')).update(fs.readFileSync(path.join(out,name)));
  const files = {sha256:hash.digest('hex'), report:result.stdout.toString()};
  reference ??= files;
  assert.deepEqual(files, reference);
  return elapsed;
}
function summary(values) {
  const sorted = [...values].sort((a,b) => a-b);
  return {median:(sorted[count/2-1]+sorted[count/2])/2, p95:sorted[Math.ceil(count*0.95)-1]};
}
try {
  const reused = scripts.map((_,j) => path.join(root, 'existing-'+j));
  if (mode === 'repeat') for (const dir of reused) measure(scripts[0], dir);
  for (let i = -2; i < count; i++) {
    for (const j of i % 2 ? [1,0] : [0,1]) {
      const elapsed = measure(scripts[j], mode === 'repeat' ? reused[j] : path.join(root, i+'-'+j));
      if (i >= 0) samples[j].push(elapsed);
    }
  }
  console.log(JSON.stringify({guide, mode, count, sha256:reference.sha256, beforeMs:summary(samples[0]),
    afterMs:summary(samples[1]), faster:samples[1].filter((v,i)=>v<samples[0][i]).length, samples}));
} finally {
  fs.rmSync(root, {recursive:true, force:true});
}
