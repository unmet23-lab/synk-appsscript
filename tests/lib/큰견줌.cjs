// 파일 바이트나 기록 수천 줄처럼 큰 값끼리 견줄 때 assert.deepEqual 대신 쓴다(2026-12-20).
//
// node:assert는 견주다 깨지면 두 값을 한 줄에 하나씩 글로 풀고, 풀린 줄 수의 제곱만큼 메모리를 쓴다. 200KB 파일 하나가 한 바이트씩
// 20만 줄이 되어, 시험 한 줄이 깨지는 순간 node 하나가 수십 GB를 잡고 PC가 멈춘다(docs/현장노트/시험_화면확인.md#mini-dom-memory-1219).
// 판정은 assert/strict의 deepEqual과 같다(util.isDeepStrictEqual). 깨지면 처음 다른 자리 하나만 말한다.
'use strict';

const { AssertionError } = require('node:assert');
const { inspect, isDeepStrictEqual } = require('node:util');

const 없음 = Symbol('없음'); // 한쪽에만 있는 열쇠
const 짧게 = (value) => value === 없음 ? '없음' : inspect(value, { depth: 1, maxArrayLength: 5, maxStringLength: 120, breakLength: Infinity }).slice(0, 240);

/** 처음 다른 자리와 그 자리의 두 값. 배열과 바이트는 번호로, 나머지 객체는 열쇠로 내려간다. */
function 처음다른곳(actual, expected, 길 = '', 깊이 = 0) {
  const 객체인가 = (value) => value !== null && typeof value === 'object' && !(value instanceof Map) && !(value instanceof Set);
  if (깊이 < 20 && 객체인가(actual) && 객체인가(expected) && Object.getPrototypeOf(actual) === Object.getPrototypeOf(expected)) {
    const 줄인가 = Array.isArray(actual) || ArrayBuffer.isView(actual);
    const 열쇠들 = 줄인가 ? Array.from({ length: Math.max(actual.length, expected.length) }, (_, i) => i) : [...new Set([...Object.keys(actual), ...Object.keys(expected)])];
    for (const 열쇠 of 열쇠들) {
      const 왼쪽 = Object.hasOwn(actual, 열쇠) ? actual[열쇠] : 없음, 오른쪽 = Object.hasOwn(expected, 열쇠) ? expected[열쇠] : 없음;
      if (!isDeepStrictEqual(왼쪽, 오른쪽)) return 처음다른곳(왼쪽, 오른쪽, 줄인가 ? `${길}[${열쇠}]` : `${길}.${열쇠}`, 깊이 + 1);
    }
  }
  return { 길, actual, expected };
}

/** 두 값이 깊게 같으면 지나가고, 다르면 처음 다른 자리만 적어 던진다. */
function 큰견줌(actual, expected, label = '') {
  if (isDeepStrictEqual(actual, expected)) return;
  const 곳 = 처음다른곳(actual, expected);
  // actual과 expected를 오류에 싣지 않는다. 실으면 시험 보고가 그 값을 다시 통째로 글로 푼다.
  throw new AssertionError({
    message: `${label ? `${label}: ` : ''}처음 다른 자리 ${곳.길 || '(값 자체)'} · 받은 값 ${짧게(곳.actual)} · 바란 값 ${짧게(곳.expected)}`,
    stackStartFn: 큰견줌,
  });
}

module.exports = { 큰견줌 };
