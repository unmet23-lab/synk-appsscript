/* CI 희소 체크아웃 검사 — push까지 가는 시험 2: 올릴 커밋에서 빠뜨린 파일 · 다시 쌓는 사이 바뀐 시험.
 * 임시 bare 원격 · 공용 작업본 · 워크트리로 본다. 판은 tests/lib/희소올리기판.js, 나눈 까닭은 tests/lib/희소읽기판.js 머리에 있다.
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const 관련 = require('../tools/관련시험.js');
const 바로올리기 = require('../tools/바로올리기.js');

const { 체크아웃, 문법덧, 값읽는시험, 가짜일꾼 } = require('./lib/희소읽기판.js');
const { 환경되돌림확인, 올리기판 } = require('./lib/희소올리기판.js');

// ── 12-07 2차 재검수 지적 반영(아스트라 GA1 · GA2 · GA3 · GA4/Q1) ──────────────────────────────────

test('GA1 올리기(워크트리) — git add만 하고 올릴 커밋에서 빠뜨린 파일의 읽기도 버리지 않는다', async (t) => {
  const 흐름 = (예외) => 체크아웃(['/*', '!*.[wW][aA][sS][mM]', ...(예외 ? ['/src/data-worker.wasm'] : [])], { 덧: 문법덧 });
  for (const [이름, 예외, 함께] of [['(a) 워크플로가 *.wasm을 뺀다', false, false], ['(b) 예외 줄은 있지만 커밋에 없다', true, false], ['(c) 함께 올린다', true, true]]) {
    await t.test(이름, async (st) => {
      const 판 = 올리기판(st, { '.github/workflows/syntax-check.yml': 흐름(예외), 'tests/값.test.js': 값읽는시험() });
      판.쓰기(판.워, 'src/data-worker.wasm', 'w');
      판.git(판.워, 'add', 'src/data-worker.wasm');
      판.쓰기(판.워, 'tests/값.test.js', 값읽는시험('\n// 고침'));
      const 전 = 판.원격머리();
      const r = await 바로올리기.올리기({
        저장소: 판.워, 경로들: ['tests/값.test.js', ...(함께 ? ['src/data-worker.wasm'] : [])], 메시지: '값 시험', 실행: true,
        관련시험돌리기: (o) => 관련.돌리기({ ...o, 자리: false }),
      });
      if (함께) {
        assert.equal(r.결과, '올림', JSON.stringify(r));
        return;
      }
      assert.equal(r.결과, '멈춤', JSON.stringify(r));
      assert.match(r.이유, 예외 ? /tests\/값\.test\.js가 올릴 커밋에 없는 파일을 읽는다\(src\/data-worker\.wasm\)/
        : /tests\/값\.test\.js가 syntax-check CI의 희소 체크아웃이 받지 않는 파일을 읽는다\(src\/data-worker\.wasm\)/);
      if (예외) assert.ok(r.관련시험.결과.실패.some((x) => /올릴 커밋에 없는 파일을 읽음: src\/data-worker\.wasm/.test(x.이름)), JSON.stringify(r.관련시험.결과.실패));
      assert.equal(판.원격머리(), 전, '아무것도 올라가지 않았다');
    });
  }
  환경되돌림확인();
});

test('GA2 올리기 — 다시 쌓는 사이 시험이 바뀌면 그 시험만 새 커밋 일꾼으로 다시 돌려 판정한다(낡은 기록으로 막지 않고 · 확인한 실패만 면제없음)', async (t) => {
  const 흐름 = (예외) => 체크아웃(['/*', '!*.[wW][aA][sS][mM]', ...(예외 ? ['/src/data-worker.wasm'] : [])], { 덧: 문법덧 });
  const 경우들 = [
    // 아스트라 GA2 그대로: O2가 시험에서 wasm 읽기를 없애고 예외 줄도 뺐다 → 새 커밋에서 다시 돌려 통과
    { 이름: '(b) 시험이 wasm을 그만 읽음', 공용: false, 끼움: { '.github/workflows/syntax-check.yml': 흐름(false), 'tests/값.test.js': "require('../tools/값.json');\nrequire('node:test')('안 읽는다', () => {});\n" },
      결과: '올림', 준비수: 2 },
    // O2가 시험을 고쳤지만 여전히 wasm을 읽고 예외 줄을 뺐다 + 공용 작업본의 남의 미커밋 → 새 커밋에서 확인한 실패라 면제 없이 멈춤
    { 이름: '(c) 공용 · 고친 시험이 여전히 wasm을 읽음', 공용: true, 끼움: { '.github/workflows/syntax-check.yml': 흐름(false), 'tests/값.test.js': 값읽는시험(" require('../tools/남.js'); // 고침") },
      결과: '멈춤', 준비수: 2, 면제없음: true },
    // 예외 줄만 뺐다 — 시험 · 의존 파일이 그대로라 다시 돌지 않고 앞 기록으로 막는다(앞 커밋 기록이라 면제없음은 아니다)
    { 이름: '(d) 예외 줄만 뺌', 공용: false, 끼움: { '.github/workflows/syntax-check.yml': 흐름(false) }, 결과: '멈춤', 준비수: 1 },
  ];
  for (const 경우 of 경우들) {
    await t.test(경우.이름, async (st) => {
      const 판 = 올리기판(st, { '.github/workflows/syntax-check.yml': 흐름(true), 'tests/값.test.js': 값읽는시험(" require('../tools/남.js');"),
        'tools/남.js': 'module.exports = 1;\n', 'src/data-worker.wasm': 'w' });
      const 곳 = 경우.공용 ? 판.공용 : 판.워;
      if (경우.공용) 판.쓰기(판.공용, 'tools/남.js', 'module.exports = 2;\n'); // 다른 세션이 고치다 만 파일
      판.쓰기(곳, 'tools/값.json', '{"값":2}\n');
      let 준비수 = 0, 돌린수 = 0, 끼어든 = null;
      const 전 = 판.원격머리();
      const r = await 바로올리기.올리기({
        저장소: 곳, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true,
        일꾼준비: async (입력) => { 준비수++; return 가짜일꾼(곳, 입력.머리); },
        관련시험돌리기: (o) => { 돌린수++; return 관련.돌리기({ ...o, 자리: false }); },
        시험고리: { push직전: (차례) => { if (차례 === 1) 끼어든 = 판.남push(경우.끼움); } },
      });
      assert.equal(r.결과, 경우.결과, JSON.stringify(r));
      assert.equal(r.다시한수, 1);
      assert.equal(준비수, 경우.준비수, '일꾼은 다시 돌 시험이 있을 때만 새 커밋으로 다시 준비한다');
      assert.equal(돌린수, 경우.준비수);
      if (경우.준비수 === 2) assert.deepEqual(r.관련시험.결과.일꾼.다시돈시험, ['tests/값.test.js']);
      assert.equal(r.관련시험.결과.면제없음, 경우.면제없음);
      if (경우.결과 === '올림') assert.notEqual(판.원격머리(), 끼어든);
      else {
        assert.match(r.이유, /tests\/값\.test\.js가 syntax-check CI의 희소 체크아웃이 받지 않는 파일을 읽는다\(src\/data-worker\.wasm\)/);
        assert.equal(판.원격머리(), 끼어든, '아무것도 올라가지 않았다');
        assert.notEqual(끼어든, 전);
      }
    });
  }
  환경되돌림확인();
});
