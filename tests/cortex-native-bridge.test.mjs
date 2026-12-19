import test from 'node:test';
import assert from 'node:assert/strict';
import cjs from '../tools/lib/cortex-native-bridge.cjs';
import * as esm from '../tools/lib/cortex-native-bridge.mjs';

test('CJS와 ESM은 repoInventory를 포함해 같은 함수를 내보낸다', () => {
  assert.deepEqual(Object.keys(esm).sort(), Object.keys(cjs).sort());
  assert.equal(typeof esm.repoInventory, 'function');
  for (const key of Object.keys(cjs)) assert.equal(esm[key], cjs[key], key);
});
