'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bridge = require('../tools/lib/cortex-native-bridge.cjs');
const testPin = require('./lib/cortex-test-pin.cjs');

function reviewFixture(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'review-bridge-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, '검수');
  fs.mkdirSync(root);
  return { ...testPin(dir), root, cutoffMs: 0, env: { ...process.env, SYNK_CORTEX_NATIVE: 'require' } };
}

test('reviewBundles는 소수 밀리초 경계를 포함하고 직접 자식의 일반 파일만 UTF-16 순으로 돌려준다', t => {
  const options = reviewFixture(t);
  const { root } = options;
  const put = (name, time) => {
    const file = path.join(root, name, '묶음.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '');
    fs.utimesSync(file, time, time);
    return fs.statSync(file).mtimeMs;
  };
  const cutoffMs = put('ｱ', 1700000000.1235);
  put('😀', 1700000000.1245);
  put('old', 1700000000.1225);
  put('nested/deep', 1700000001);
  fs.mkdirSync(path.join(root, 'missing'));
  fs.mkdirSync(path.join(root, 'dir', '묶음.json'), { recursive: true });
  fs.writeFileSync(path.join(root, 'file'), '');
  const run = cutoffMs => bridge.reviewBundles({ ...options, cutoffMs });
  const result = run(cutoffMs);
  assert.equal(result.engine, 'rust');
  assert.deepEqual(result, { names: ['😀', 'ｱ'] });
  assert.deepEqual(run(cutoffMs + 0.25).names, ['😀']);
  assert.deepEqual(run(cutoffMs + 2).names, []);
  for (const bad of [NaN, Infinity, -Infinity, '1', null]) {
    assert.throws(() => run(bad), { code: 'CORTEX_NATIVE_REQUEST_INVALID' });
  }
  const frame = bridge.runNativeCommandSync({ ...options, cmd: 'review-bundles',
    workspaceRoot: root, payload: { root, cutoffMs, extra: true } });
  assert.equal(frame.error, 'CORTEX_NATIVE_REQUEST_INVALID');
});

test('reviewBundles는 루트 조상, 자식 폴더와 묶음 파일의 링크를 auto에서도 거부한다', t => {
  const options = reviewFixture(t);
  const { root, binDir } = options;
  const link = (target, dest) => fs.symlinkSync(target, dest, process.platform === 'win32' ? 'junction' : 'dir');
  const reject = root => {
    for (const mode of ['auto', 'require']) {
      const env = { ...options.env, SYNK_CORTEX_NATIVE: mode };
      assert.throws(() => bridge.reviewBundles({ ...options, root, env }), { code: 'CORTEX_REVIEW_BUNDLES_UNSAFE_PATH' });
    }
  };
  const other = path.join(binDir, 'other');
  fs.mkdirSync(path.join(other, 'child'), { recursive: true });
  const alias = path.join(binDir, 'alias');
  link(other, alias);
  reject(path.join(alias, 'child'));
  link(other, path.join(root, 'child'));
  reject(root);
  const file = path.join(binDir, 'outside.json');
  fs.writeFileSync(file, '{}');
  const manifest = path.join(other, 'child', '묶음.json');
  try {
    fs.symlinkSync(file, manifest, 'file');
  } catch (e) {
    if (process.platform !== 'win32' || e.code !== 'EPERM') throw e;
    link(root, manifest);
  }
  reject(other);
});

test('reviewBundles는 구형 바이너리에서 auto만 대체하고 require는 누락을 알린다', t => {
  const options = reviewFixture(t);
  // Keep the real pin checks, replacing only the command list in an isolated bridge.
  const key = require.resolve('../tools/lib/cortex-native-bridge.cjs');
  const previous = require.cache[key];
  const probe = t.mock.method(require('node:child_process'), 'spawnSync', (_file, args) => {
    assert.deepEqual(args, ['--optional-commands']);
    return { status: 0, stdout: 'marketing-scan\n' };
  });
  try {
    delete require.cache[key];
    const older = require(key);
    const run = mode => older.reviewBundles({ ...options, env: { SYNK_CORTEX_NATIVE: mode } });
    assert.equal(run('off'), null);
    assert.equal(probe.mock.callCount(), 0);
    assert.equal(run('auto'), null);
    assert.throws(() => run('require'), { code: 'CORTEX_NATIVE_REQUIRED_UNAVAILABLE', reason: 'COMMAND_UNAVAILABLE' });
    assert.equal(probe.mock.callCount(), 1);
  } finally {
    require.cache[key] = previous;
    probe.mock.restore();
  }
});

test('repoInventory는 설치되지 않은 명령을 auto에서만 대체하고 require에서 드러낸다', () => {
  const options = (mode) => ({
    env: { SYNK_CORTEX_NATIVE: mode },
    pinsPath: path.join(__dirname, 'missing-inventory-manifest.json'),
  });
  assert.equal(bridge.repoInventory('.', options('off')), null);
  assert.equal(bridge.repoInventory('.', options('auto')), null);
  assert.throws(() => bridge.repoInventory('.', options('require')), { code: 'CORTEX_NATIVE_REQUIRED_UNAVAILABLE' });
  assert.throws(() => bridge.repoInventory('.', options('other')), { code: 'CORTEX_NATIVE_MODE_INVALID' });
});

test('marketingScan의 모드, 설치 누락과 대체 경로', () => {
  const opts = { root: '.', pinsPath: path.join(__dirname, 'missing-marketing-manifest.json') };
  assert.throws(() => bridge.marketingScan({ ...opts, mode: 'invalid' }), { code: 'CORTEX_NATIVE_REQUEST_INVALID' });
  for (const mode of ['post-perf-index', 'defect-ledger']) {
    const run = (value) => bridge.marketingScan({ ...opts, mode, env: { SYNK_CORTEX_NATIVE: value } });
    assert.equal(run('off'), null);
    assert.equal(run('auto'), null);
    assert.throws(() => run('require'), { code: 'CORTEX_NATIVE_REQUIRED_UNAVAILABLE' });
    assert.throws(() => run('other'), { code: 'CORTEX_NATIVE_MODE_INVALID' });
  }
});
