import assert from 'node:assert/strict';

// 점 좌표나 모형을 assert.equal · deepEqual로 견주면, 깨지는 순간 수십만 줄을 글로 풀어 node 하나가 수십 GB를 잡고 PC가 멈춘다
// (docs/현장노트/시험_화면확인.md 「node 하나가 1분 만에 60~90GB를 잡고 PC가 멈춘다」).
// 모형은 assert.ok(a===b)로, 배열은 이것으로 견준다. 처음 다른 자리 하나만 말한다.
export function sameArray(actual,expected,label='array'){
  assert.equal(actual.constructor,expected.constructor,`${label}: type`);
  assert.equal(actual.length,expected.length,`${label}: length`);
  const at=actual.findIndex((value,i)=>!Object.is(value,expected[i]));
  assert.ok(at<0,`${label}: [${at}] ${actual[at]} !== ${expected[at]}`);
}
