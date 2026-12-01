'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync, spawnSync} = require('node:child_process');
const {performance} = require('node:perf_hooks');
const {createBenchmarkSelector} = require('./selector.cjs');

function git(root, args) {
  return execFileSync('git', args, {cwd:root, encoding:'utf8', windowsHide:true, maxBuffer:64 << 20}).trim();
}
function median(values) {
  const sorted = values.toSorted((a,b)=>a-b);
  return (sorted[(sorted.length-1)>>1] + sorted[sorted.length>>1]) / 2;
}
function digest(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}
function receipt(root, changes) {
  const status = git(root, ['--no-optional-locks','status','--porcelain','-uno']);
  if (status) throw new Error('Use a private fixed checkout with a clean tracked tree');
  return {revision:git(root,['rev-parse','HEAD']), changedInputs:changes.map(name => {
    const file = path.join(root,name);
    return fs.existsSync(file) && fs.statSync(file).isFile() ? digest(fs.readFileSync(file)) : null;
  })};
}
function runTrial(options) {
  const start = performance.now();
  const p = spawnSync(process.execPath, [__filename, '--child'], {input:JSON.stringify(options), encoding:'utf8',
    windowsHide:true, maxBuffer:32 << 20, timeout:180000});
  const elapsedMs = performance.now() - start;
  if (p.error || p.status !== 0) throw p.error || new Error('selector trial failed: '+p.stderr);
  return {...JSON.parse(p.stdout), elapsedMs};
}
function child(o) {
  const api = createBenchmarkSelector(o.selector, o);
  const map = o.mapFile ? JSON.parse(fs.readFileSync(o.mapFile,'utf8')) : null;
  const result = api.select({root:o.root,바뀐:o.changes,지도:map,받기:false});
  process.stdout.write(JSON.stringify({result,stats:api.stats,...(o.recordRoot && {previous:[...api.readPaths]})}));
}
function parse(args) {
  const stop = args.indexOf('--');
  if (stop < 0 || stop === args.length-1) throw Error('expected -- followed by changed paths');
  const o = {pairs:4,cache:'warm',scope:'tests',changes:args.slice(stop+1), selector:path.resolve(__dirname,'../관련시험.js')};
  for (let i=0;i<stop;i+=2) {
    const key = args[i].slice(2);
    if (!['binary','root','map','out','pairs','cache','selector','scope'].includes(key) || !args[i+1] || i+1>=stop) throw Error('invalid option '+args[i]);
    o[key] = args[i+1];
  }
  if (!o.root || !o.binary || !o.out || !['cold','warm'].includes(o.cache) || !['tests','previous'].includes(o.scope)) throw Error('expected --root --binary --out [--map] [--cache warm|cold] [--pairs N]');
  for (const key of ['root','binary','out','selector']) o[key] = path.resolve(o[key]);
  for (const rel of o.changes) if (path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..')) throw Error('expected repository-relative path');
  o.pairs = Number(o.pairs);
  if (!Number.isSafeInteger(o.pairs) || o.pairs < 2 || o.pairs % 2 !== 0) throw Error('choose an even pair count >= 2');
  fs.accessSync(o.binary);
  if (fs.existsSync(o.out)) throw Error('choose a new output file');
  return o;
}
function compare(o) {
  const dir = git(o.root,['rev-parse','--path-format=absolute','--git-dir']);
  const commonDir = git(o.root,['rev-parse','--path-format=absolute','--git-common-dir']);
  if (path.resolve(dir) === path.resolve(commonDir)) throw Error('use a separate fixed git worktree for this benchmark');
  const pin = receipt(o.root,o.changes);
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(),'synk-selector-bench-'));
  try {
    const defaultMap = path.join(git(o.root,['rev-parse','--path-format=absolute','--git-common-dir']),'synk-관련시험','지도.json');
    const map = o.map === 'none' ? null : o.map || defaultMap;
    const mapFile = map ? path.join(scratch,'map.json') : null;
    if (map) fs.copyFileSync(map,mapFile);
    const src = digest(fs.readFileSync(o.selector)), binaryHash = digest(fs.readFileSync(o.binary));
    const common = {root:o.root,selector:o.selector,changes:o.changes,mapFile,frozen:true};
    const seed = path.join(scratch,'seed');
    fs.mkdirSync(seed);
    let reference;
    if (o.cache === 'warm' || o.scope === 'previous') {
      const trainingDir = o.cache === 'warm' ? seed : path.join(scratch,'training');
      const trained = runTrial({...common,cacheDir:trainingDir,recordRoot:o.scope === 'previous' ? o.root : undefined});
      reference = trained.result;
      if (o.scope === 'previous') {
        assert.ok(trained.previous?.length, 'no previous read paths collected');
        common.previous = trained.previous;
      }
      if (o.cache === 'warm' && !fs.existsSync(path.join(seed,'구문참조.json'))) throw Error('warm seed missing; install Acorn and use a changed JS module');
    }
    let runs = [];
    let nodeWins = 0;
    for(let i=0;i<o.pairs;i++){
      const rows = {};
      for (const engine of i%2 ? ['go','node'] : ['node','go']) {
        const cacheDir = path.join(scratch,i+'-'+engine);
        fs.cpSync(seed,cacheDir,{recursive:true});
        const {result,stats,elapsedMs} = runTrial({...common,cacheDir,previous:engine==='go' ? common.previous : undefined,binary:engine==='go' ? o.binary : null});
        if (!reference) reference = result;
        assert.deepEqual(result,reference,'different tests, reasons, map or record-only flag');
        if (engine === 'go') assert.ok(stats.goCalls===1 && !stats.failedBatches && stats.used>0 && stats.hashes>0,'Go batch was not used for file contents and hashes');
        rows[engine] = elapsedMs;
        runs.push({pair:i+1,engine,elapsedMs,stats});
      }
      if (rows.node < rows.go) nodeWins++;
    }
    assert.deepEqual(receipt(o.root,o.changes),pin,'inputs drifted');
    assert.equal(digest(fs.readFileSync(o.selector)),src);
    assert.equal(digest(fs.readFileSync(o.binary)),binaryHash);
    const nodeMs = median(runs.filter(r=>r.engine==='node').map(r=>r.elapsedMs));
    const goMs = median(runs.filter(r=>r.engine==='go').map(r=>r.elapsedMs));
    const data = {revision:pin.revision,node:process.version,selectorSha256:src,binarySha256:binaryHash,mapSha256:mapFile && digest(fs.readFileSync(mapFile)),
      cache:o.cache,scope:o.scope,previousCount:common.previous?.length || 0,changes:o.changes,pairs:o.pairs,runs,nodeMs,goMs,savedPct:100*(1-goMs/nodeMs),nodeWins,
      testCount:reference.시험.length,fullResultSha256:digest(JSON.stringify(reference)),allEqual:true};
    fs.writeFileSync(o.out,JSON.stringify(data,null,2)+'\n',{flag:'wx'});
    const {runs:_,...brief} = data;
    console.log(JSON.stringify(brief));
  } finally {
    fs.rmSync(scratch,{recursive:true,force:true});
  }
}
if (require.main === module) {
  if (process.argv[2]==='--child') child(JSON.parse(fs.readFileSync(0,'utf8')));
  else compare(parse(process.argv.slice(2)));
}

