'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { build } = require('../tools/doc-graph.js');
const bridge = require('../tools/lib/cortex-native-bridge.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('문서 그래프에서 추적 문서와 작성 중인 문서를 구분한다', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-graph-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'docs'));
  fs.writeFileSync(path.join(root, 'docs', '기준.md'), '# 기준');
  fs.writeFileSync(path.join(root, 'docs', '추가.md'), '[기준](기준.md)');
  const old = process.env.SYNK_CORTEX_NATIVE;
  t.after(() => {
    if (old === undefined) delete process.env.SYNK_CORTEX_NATIVE;
    else process.env.SYNK_CORTEX_NATIVE = old;
  });
  process.env.SYNK_CORTEX_NATIVE = 'require';
  t.mock.method(bridge, 'repoInventory', (dir, opts) => {
    assert.equal(dir, root);
    assert.equal(opts.includeUntracked, true);
    return { tracked: ['docs/기준.md'], others: ['docs/추가.md'] };
  });
  const graph = build({ root, env: { SYNK_CORTEX_NATIVE: 'off' } });
  assert.deepEqual(graph.scanErrors, []);
  assert.equal(graph.docs.get('docs/기준.md').tracked, true);
  assert.equal(graph.docs.get('docs/추가.md').tracked, false);
  assert.ok(graph.references.some((r) => r.from === 'docs/추가.md' && r.target === 'docs/기준.md'));
});
