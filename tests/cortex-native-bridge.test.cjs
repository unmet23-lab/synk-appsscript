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
