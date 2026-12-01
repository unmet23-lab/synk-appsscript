'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {createBenchmarkSelector} = require('./selector.cjs');

const binary = path.resolve(process.argv[2]);
const selector = path.resolve(__dirname,'../관련시험.js');
const root = fs.mkdtempSync(path.join(os.tmpdir(),'synk-go-selector-check-'));
const write = (name,value) => {
  const file=path.join(root,name);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,value);
};
const dir = path.join(root,'.git','test-cache');
function choose(changes, opts = {}) {
  const {select,stats}=createBenchmarkSelector(selector,{cacheDir:dir,...opts});
  return {result:select({root,바뀐:changes,지도:null,받기:false}),stats};
}
function equal(changes) {
  const candidate = choose(changes,{binary,frozen:true});
  assert.deepEqual(candidate.result,choose(changes).result);
  return candidate;
}
try {
  execFileSync('git',['init','-q'],{cwd:root});
  write('tests/simple.test.js',"require('../src/중간');\n");
  write('tests/encoded.test.js',Buffer.concat([Buffer.from('/*'),Buffer.from([255]),Buffer.from("*/ require('../src/중간');\n")]));
  write('src/중간.js',"require('./shared.cjs');\n");
  write('src/shared.cjs','module.exports = 1;\n');
  write('src/alt.cjs','module.exports = 2;\n');
  execFileSync('git',['add','--','tests','src'],{cwd:root});
  let trial=equal(['src/shared.cjs']);
  assert.deepEqual(trial.result.시험,['tests/encoded.test.js','tests/simple.test.js']);
  assert.equal(trial.stats.used,1);
  assert.equal(trial.stats.hashes,1);
  const previous = ['src/중간.js','src/shared.cjs','src/deleted.cjs'];
  const predicted = choose(['src/shared.cjs'], {binary,frozen:true,previous});
  assert.deepEqual(predicted.result,trial.result);
  assert.ok(predicted.stats.hashes > trial.stats.hashes);
  const cwdResult = choose(['src/shared.cjs'], {binary,frozen:false});
  assert.equal(cwdResult.stats.goCalls,0,'ordinary working trees use the stock selector');
  assert.deepEqual(cwdResult.result,trial.result);
  const absent = choose(['src/shared.cjs'], {binary:path.join(root,'missing-go-reader'),frozen:true});
  assert.equal(absent.stats.failedBatches,1);
  assert.deepEqual(absent.result,trial.result);
  write('tests/untracked.test.js',"require('../src/alt.cjs');\n");
  trial=equal(['tests/untracked.test.js','src/alt.cjs']);
  assert.equal(trial.result.까닭['tests/untracked.test.js'],'바꾼 시험');

  // Change bytes after prefetch but before consumption. Preserve the original
  // classification for this ordinary size-changing edit, then check a deletion.
  const oldLstat = fs.lstatSync;
  let changed=false;
  try {
    fs.lstatSync = function(file,options) {
      if (!changed && file === path.join(root,'tests/simple.test.js') && options?.bigint) {
        changed=true;
        write('tests/simple.test.js',"/* after the batch */ require('../src/alt.cjs');\n");
      }
      return oldLstat.call(this,file,options);
    };
    trial=choose(['src/alt.cjs'],{binary,frozen:true});
  } finally { fs.lstatSync=oldLstat; }
  assert.ok(changed);
  assert.deepEqual(trial.result,choose(['src/alt.cjs']).result);
  assert.ok(trial.result.시험.includes('tests/simple.test.js'));
  fs.unlinkSync(path.join(root,'tests/simple.test.js'));
  equal(['src/alt.cjs']);
  console.log('OK: transitive dependency, exact reasons, malformed UTF-8, missing helper, mutable input, new test, in-flight edit and deletion');
} finally {
  fs.rmSync(root,{recursive:true,force:true});
}

