'use strict';
/* 솔리오 표준(src/standard)의 상황 시험. 상황은 tests/standard/ 안의 파일들에 있다.
   긴 흔들기와 일부러 망가뜨리기까지 모두 보려면 node desktop/tests/standard/모두.cjs */
const {test, describe, after} = require('node:test'), assert = require('node:assert/strict');
const {GROUPS, sweep} = require('./standard/상황.cjs'), {shakeMany, sweep: sweepShakes} = require('./standard/흔들기.cjs');
after(() => { sweep(); sweepShakes(); });
for (const [title, set] of GROUPS) describe('솔리오 표준, ' + title, {concurrency: 4}, () => {
  for (const [name, run] of Object.entries(set)) test(name, async () => { const [say, ok] = await run(); assert.ok(ok, say); });
});
describe('솔리오 표준, 무작위로 흔들기', {concurrency: 3}, () => {
  for (const [name, n] of [['점검', 12], ['답장', 4], ['장부', 4]]) test(`${name} ${n}판`, async () => { const {fails} = await shakeMany(name, Array.from({length: n}, (_, i) => i + 1), 40); assert.deepEqual(fails, []); });
});
