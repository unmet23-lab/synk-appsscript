// tests/lib/큰견줌.cjs: 판정은 assert/strict의 deepEqual과 같고, 깨지면 두 값을 글로 풀지 않고 처음 다른 자리만 말한다.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { 큰견줌 } = require('./lib/큰견줌.cjs');

const 오류 = (일) => { try { 일(); return null; } catch (error) { assert.ok(error instanceof assert.AssertionError, String(error)); return error; } };

test('같고 다름을 deepEqual과 똑같이 가른다', () => {
  const 바이트 = Buffer.from('가나다');
  const 짝 = [
    [[1, { a: 2 }], [1, { a: 2 }]], [[1, { a: 2 }], [1, { a: 3 }]], [[1, 2], [1, 2, 3]], [{ a: 1 }, { a: 1, b: undefined }], [{ a: 1, b: 2 }, { b: 2, a: 1 }],
    [바이트, Buffer.from('가나다')], [바이트, Buffer.from('가나라')], [Buffer.from('abc'), new Uint8Array([97, 98, 99])], [new Map([[1, { a: 1 }]]), new Map([[1, { a: 1 }]])],
    [new Map([[1, 2]]), new Map([[1, 3]])], [new Set([1]), new Set([2])], [null, {}], [-0, 0], [NaN, NaN], [new Date(1), new Date(1)], [new Date(1), new Date(2)], ['1', 1],
  ];
  for (const [받은, 바란] of 짝) assert.equal(오류(() => 큰견줌(받은, 바란)) === null, 오류(() => assert.deepEqual(받은, 바란)) === null, JSON.stringify([받은, 바란]));
});

test('깨지면 이름과 처음 다른 자리, 그 자리의 두 값만 말한다', () => {
  const 말 = (...인자) => 오류(() => 큰견줌(...인자)).message;
  assert.equal(말({ 줄: [{ a: 1 }, { a: 2 }] }, { 줄: [{ a: 1 }, { a: 3 }] }, '기록'), '기록: 처음 다른 자리 .줄[1].a · 받은 값 2 · 바란 값 3');
  assert.equal(말([1, 2], [1, 2, 3]), '처음 다른 자리 [2] · 받은 값 없음 · 바란 값 3');
  assert.equal(말({ a: 1 }, { a: 1, b: undefined }), '처음 다른 자리 .b · 받은 값 없음 · 바란 값 undefined');
  const 고리 = { 값: 1 }, 다른고리 = { 값: 2 }; 고리.나 = 고리; 다른고리.나 = 다른고리;
  assert.match(말(고리, 다른고리), /^처음 다른 자리 \.값 · 받은 값 1 · 바란 값 2$/);
});

test('온통 다른 큰 값도 짧게 말하고, 오류에 두 값을 싣지 않는다', () => {
  // 바이트마다 한 줄로 풀면 두 쪽 합해 2백만 줄이라 예전 꼴은 여기서 메모리를 다 쓰고 멈춘다.
  const error = 오류(() => 큰견줌(Buffer.alloc(1_000_000, 1), Buffer.alloc(1_000_000, 2), 'a.bin'));
  assert.equal(error.message, 'a.bin: 처음 다른 자리 [0] · 받은 값 1 · 바란 값 2');
  assert.equal(error.actual, undefined); assert.equal(error.expected, undefined);
  const 긴 = 오류(() => 큰견줌({ 글: 'ㄱ'.repeat(100_000) }, { 글: 'ㄴ'.repeat(100_000) })).message;
  assert.ok(긴.length < 600, `${긴.length}자`);
});
