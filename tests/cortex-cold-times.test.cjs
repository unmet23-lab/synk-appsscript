'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { summarize } = require('../tools/cortex-cold-times.cjs');

test('새 실행의 전체 시간과 실제 한 건의 확정 시간에 각각 엄격한 기준을 적용한다', () => {
  const result = summarize([
    { scanMs: 200, scanEngineMs: 50, singleMs: 4, singleWithFixtureMs: 120 },
    { scanMs: 300, scanEngineMs: 100, singleMs: 5, singleWithFixtureMs: 150 },
    { scanMs: 290, scanEngineMs: 160, singleMs: 7, singleWithFixtureMs: 185 },
    { scanMs: 390, scanEngineMs: 110, singleMs: 3, singleWithFixtureMs: 195 },
  ]);
  assert.equal(result.ok, false);
  assert.deepEqual(result.scan, { limit: 300, under: 2, samples: 4, median: 295, p95: 390, max: 390 });
  assert.deepEqual(result.single, { limit: 5, under: 2, samples: 4, median: 4.5, p95: 7, max: 7 });
  assert.equal(summarize([{ scanMs: 299.9999, singleMs: 4.9999 }]).ok, true);
  assert.equal(summarize([{ scanMs: 300, singleMs: 4 }]).ok, false);
  assert.equal(summarize([{ scanMs: 29, singleMs: 5 }]).ok, false);
});

test('반올림하거나 느린 표본을 버리지 않고 누락된 측정값을 거부한다', () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({ scanMs: 100 + i, singleMs: i === 0 ? 40 : 1 }));
  const r = summarize(rows);
  assert.equal(r.single.p95, 1);
  assert.equal(r.single.max, 40);
  assert.equal(r.single.under, 19);
  assert.equal(r.ok, false);
  assert.throws(() => summarize([]));
  for (const bad of [0, -1, Infinity, NaN, null, undefined, '4']) {
    assert.throws(() => summarize([{ scanMs: bad, singleMs: 1 }]));
    assert.throws(() => summarize([{ scanMs: 1, singleMs: bad }]));
  }
});
