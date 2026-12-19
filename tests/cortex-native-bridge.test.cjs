'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const bridge = require('../tools/lib/cortex-native-bridge.cjs');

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
