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
  t.mock.method(bridge, 'docGraphScan', () => null);
  t.mock.method(bridge, 'repoInventory', (dir, opts) => {
    assert.equal(dir, root);
    assert.equal(opts.includeUntracked, true);
    return { tracked: ['docs/기준.md'], others: ['docs/추가.md'] };
  });
  const graph = build({ root, env: { SYNK_CORTEX_NATIVE: 'require' } });
  assert.deepEqual(graph.scanErrors, []);
  assert.equal(graph.docs.get('docs/기준.md').tracked, true);
  assert.equal(graph.docs.get('docs/추가.md').tracked, false);
  assert.ok(graph.references.some((r) => r.from === 'docs/추가.md' && r.target === 'docs/기준.md'));
});

test('자동 목록을 지원하면 파일 목록을 건네거나 별도로 조회하지 않는다', (t) => {
  const root = path.resolve(__dirname, '..');
  const calls = t.mock.method(bridge, 'docGraphScan', (o) => {
    assert.equal(o.autoInventory, true);
    assert.ok(!Object.hasOwn(o, 'files'));
    assert.equal(o.env.GIT_INDEX_FILE, undefined);
    assert.equal(o.env.GIT_OPTIONAL_LOCKS, '0');
    return {
      docs: [{ rel: 'docs/작업.txt', tracked: false, canon: false, edges: [], version: null, hold: null }],
      derivedOf: [], broken: [], stale: [], staleHeld: [], unversioned: [], canonUnknown: [],
      candidates: [], candidateDocuments: 0, references: [], scanErrors: [{ file: 'gone.js', kind: 'read-unavailable' }],
      mapGaps: { noMap: true, missing: [] }, workingMapGaps: [],
    };
  });
  const inventory = t.mock.method(bridge, 'repoInventory', () => assert.fail('중복 호출'));
  const graph = build({ root, env: { SYNK_CORTEX_NATIVE: 'require', GIT_INDEX_FILE: 'other' } });
  assert.equal(calls.mock.callCount(), 1);
  assert.equal(inventory.mock.callCount(), 0);
  assert.deepEqual([...graph.docs.keys()], ['docs/작업.txt']);
  assert.deepEqual(graph.scanErrors, [{ file: 'gone.js', kind: 'read-unavailable' }]);
});

test('자동 목록 미지원과 Git 폴백은 명시 목록으로 다시 스캔하고 그 밖의 오류는 전파한다', (t) => {
  const root = path.resolve(__dirname, '..');
  const env = { SYNK_CORTEX_NATIVE: 'require' };
  const previous = process.env.SYNK_CORTEX_NATIVE;
  t.after(() => {
    if (previous === undefined) delete process.env.SYNK_CORTEX_NATIVE;
    else process.env.SYNK_CORTEX_NATIVE = previous;
  });
  process.env.SYNK_CORTEX_NATIVE = 'require';
  t.mock.method(bridge, 'repoInventory', () => ({
    tracked: ['x.JS', 'foo.ts', 'docs/a.TXT', 'docs/_구본/a.md'], others: ['docs/b.MD', 'tools/a.js'],
  }));
  for (const code of ['CORTEX_NATIVE_REQUIRED_UNAVAILABLE', 'CORTEX_INVENTORY_FALLBACK_GIT', 'CORTEX_NATIVE_TIMEOUT']) {
    const scan = t.mock.method(bridge, 'docGraphScan', (o) => {
      if (o.autoInventory) throw Object.assign(new Error(code), { code });
      assert.deepEqual(o.files, [
        { rel: 'docs/a.TXT', tracked: true }, { rel: 'docs/b.MD', tracked: false }, { rel: 'x.JS', tracked: true },
      ]);
      throw Error('explicit scan');
    });
    assert.throws(() => build({ root, env }), code.endsWith('TIMEOUT') ? /CORTEX_NATIVE_TIMEOUT/ : /explicit scan/);
    scan.mock.restore();
  }
});
