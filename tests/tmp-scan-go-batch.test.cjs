'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { decodeResults, scanBatch, sourceDigest } = require('../tools/tmp-scan-go/batch.cjs');
const release = require('../tools/tmp-scan-go/release.json');

test('the content-addressed scanner is pinned to the checked-out Go source', () => {
  assert.equal(release.version, 2);
  assert.match(release.goVersion, /^go\d+\.\d+\.\d+$/);
  assert.equal(release.sourceSha256, sourceDigest());
  assert.match(release.exeSha256, /^[0-9a-f]{64}$/);
});

test('scan replies must match the full input in order, including missing and repeated paths', () => {
  const paths = ['a', '없음', 'a'];
  const normal = { 최신: 123.125, 크기: 5, 파일: 1 };
  const missing = { 최신: 0, 크기: 0, 파일: 0, 없음: true };
  const identity = { dev: '123', ino: '9007199254740993' };
  const expected = [{ dev: 123n, ino: 9007199254740993n }, null, { dev: 123n, ino: 9007199254740993n }];
  const results = [normal, missing, normal].map((scan, i) => ({ path: paths[i], scan, identity }));
  assert.deepEqual(decodeResults({ version: 2, results }, paths, expected), [normal, missing, normal]);
  assert.equal(decodeResults({ version: 1, results }, paths, expected), null);
  assert.equal(decodeResults({ version: 2, results: results.slice(1) }, paths, expected), null);
  assert.equal(decodeResults({ version: 2, results: [results[1], results[0], results[2]] }, paths, expected), null);
  const different = [expected[0], null, { dev: 123n, ino: expected[2].ino + 1n }];
  assert.deepEqual(decodeResults({ version: 2, results }, paths, different), [normal, missing, missing]);
  for (const invalid of [null, {}, { ...normal, 크기: -1 }, { ...normal, 파일: 0 }, { ...normal, 파일: 1.1 },
    { ...normal, 최신: Infinity }, { ...normal, 최신: 1e20 }, { ...normal, 없음: true },
    { ...normal, extra: 1 }, { ...missing, 없음: false }]) {
    assert.equal(decodeResults({ version: 2, results: [{ path: 'a', scan: invalid, identity }] }, ['a'], [expected[0]]), null);
  }
});

test('missing or damaged helpers leave the full batch for Node', (t) => {
  assert.equal(scanBatch(['']), null);
  assert.deepEqual(scanBatch([]), []);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-scan-install-test-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const cwd = path.resolve(__dirname, '..');
  const run = args => spawnSync(process.execPath, args, {
    cwd, env: { ...process.env, LOCALAPPDATA: temp }, encoding: 'utf8', windowsHide: true,
  });
  function expectFallback() {
    const actual = run(['-e', "console.log(JSON.stringify(require('./tools/tmp-scan-go/batch.cjs').scanBatch([process.cwd()])))"]);
    assert.equal(actual.status, 0, actual.stderr);
    assert.equal(actual.stdout.trim(), 'null');
  }
  expectFallback();
  const corrupt = path.join(temp, 'wrong.exe');
  fs.writeFileSync(corrupt, 'wrong bytes');
  const rejected = run(['tools/tmp-scan-go/install.cjs', '--from', corrupt]);
  assert.notEqual(rejected.status, 0);
  const target = path.join(temp, 'SYNK', 'tmp-scan-go', release.exeSha256 + '.exe');
  assert.equal(fs.existsSync(target), false);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(corrupt, target);
  expectFallback();
  // Count the hash read and launch separately. A non-executable fixture is safe
  // to use: the stub would count even an attempted launch of invalid bytes.
  const audited = run(['-e', `
    const fs = require('node:fs'), cp = require('node:child_process');
    const target = process.argv[1], readFile = fs.readFileSync;
    let reads = 0, launches = 0;
    fs.readFileSync = function (file, ...args) {
      if (file === target) reads++;
      return readFile.call(this, file, ...args);
    };
    cp.execFileSync = () => { launches++; throw new Error('unexpected launch'); };
    const supported = process.platform === 'win32' && process.arch === 'x64' && require('node:module').isBuiltin('node:ffi');
    const result = require('./tools/tmp-scan-go/batch.cjs').scanBatch([process.cwd()]);
    console.log(JSON.stringify({ result, reads, launches, supported }));
  `, target]);
  assert.equal(audited.status, 0, audited.stderr);
  const audit = JSON.parse(audited.stdout);
  assert.equal(audit.result, null);
  assert.equal(audit.launches, 0);
  if (audit.supported) assert.equal(audit.reads, 1, 'the locked file must reach hash verification');
});
