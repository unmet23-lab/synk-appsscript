/* CI 희소 체크아웃 검사 — push까지 가는 시험 1: 거절 뒤 희소 판정만 다시 하기 · 공용 작업본 면제 · 운영 시험 꼴.
 * 임시 bare 원격 · 공용 작업본 · 워크트리로 본다. 판은 tests/lib/희소올리기판.js, 나눈 까닭은 tests/lib/희소읽기판.js 머리에 있다.
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const 관련 = require('../tools/관련시험.js');
const 바로올리기 = require('../tools/바로올리기.js');
const 운영사본 = require('../tools/운영사본.js');

const { ROOT, 체크아웃, 문법덧, 일꾼답, 값읽는시험 } = require('./lib/희소읽기판.js');
const { 환경되돌림확인, 올리기판 } = require('./lib/희소올리기판.js');

// ── 올리기 통합(임시 bare 원격 · 공용 작업본 · 워크트리, tests/바로올리기_시간넘김.test.js와 같은 꼴) ──

test('GA1 올리기 — push가 거절돼 다시 쌓은 커밋의 워크플로가 예외 줄을 뺐으면 시험은 다시 돌지 않고 희소 판정만 새 커밋으로 다시 해 막는다', async (t) => {
  const 흐름 = (예외) => 체크아웃(['/*', '!*.[wW][aA][sS][mM]', ...(예외 ? ['/src/data-worker.wasm'] : [])], { 덧: 문법덧 });
  for (const 끼어듦 of ['예외 줄을 뺌', '무관한 파일']) await t.test(끼어듦, async (st) => {
    const 판 = 올리기판(st, { '.github/workflows/syntax-check.yml': 흐름(true), 'tests/값.test.js': 값읽는시험(), 'src/data-worker.wasm': 'w' });
    판.쓰기(판.워, 'tools/값.json', '{"값":2}\n');
    let 돌린수 = 0, 끼어든 = null;
    const r = await 바로올리기.올리기({
      저장소: 판.워, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true,
      관련시험돌리기: (o) => { 돌린수++; return 관련.돌리기({ ...o, 자리: false }); },
      시험고리: { push직전: (차례) => {
        if (차례 === 1) 끼어든 = 판.남push(끼어듦 === '무관한 파일' ? { 'a.txt': '끼어듦\n' } : { '.github/workflows/syntax-check.yml': 흐름(false) });
      } },
    });
    assert.equal(돌린수, 1, `${끼어듦}: 시험은 한 번만 돈다`);
    if (끼어듦 === '무관한 파일') {
      assert.equal(r.결과, '올림', JSON.stringify(r));
      assert.equal(r.다시한수, 1);
      return;
    }
    assert.equal(r.결과, '멈춤', JSON.stringify(r));
    assert.equal(r.다시한수, 1, '거절 뒤 다시 쌓은 차례에서 막았다');
    assert.match(r.이유, /tests\/값\.test\.js가 syntax-check CI의 희소 체크아웃이 받지 않는 파일을 읽는다\(src\/data-worker\.wasm\)/);
    assert.equal(판.원격머리(), 끼어든, '아무것도 올라가지 않았다');
  });
  환경되돌림확인();
});

test('GA2 올리기(공용 작업본) — 일꾼이 올릴 커밋에서 읽은 희소 밖 파일로 걸린 실패는 남의 미커밋 면제를 타지 않고 멈춘다', async (t) => {
  const 파일 = {
    '.github/workflows/syntax-check.yml': 체크아웃(['/*', '!*.[wW][aA][sS][mM]'], { 덧: 문법덧 }),
    'tests/값.test.js': 값읽는시험(" require('../tools/남.js');"), 'tools/남.js': 'module.exports = 1;\n', 'src/data-worker.wasm': 'w',
  };
  for (const 일꾼씀 of [false, true]) await t.test(일꾼씀 ? '일꾼 씀' : '일꾼 없음', async (st) => {
    const 판 = 올리기판(st, 파일);
    판.쓰기(판.공용, 'tools/남.js', 'module.exports = 2;\n'); // 다른 세션이 고치다 만 파일 — 깨진 시험이 읽는다
    판.쓰기(판.공용, 'tools/값.json', '{"값":2}\n');
    const 전 = 판.원격머리();
    const r = await 바로올리기.올리기({
      저장소: 판.공용, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true,
      관련시험돌리기: (o) => 관련.돌리기({ ...o, 자리: false, ...(일꾼씀 ? { 일꾼: { 머리: o.머리, 실행: (입력) => 일꾼답({
        읽음: Object.fromEntries(입력.시험.map((x) => [x, ['src/data-worker.wasm']])), 인자: {}, 본: 입력.시험 }) } } : {}) }),
    });
    if (!일꾼씀) {
      // 이 PC 작업본에서만 본 읽기는 남의 미커밋 탓일 수 있다 — 지금처럼 면제하고 주의를 남긴다
      assert.equal(r.결과, '올림', JSON.stringify(r));
      assert.match(r.주의, /남의 미커밋\(tools\/남\.js\)/);
      return;
    }
    assert.equal(r.결과, '멈춤', JSON.stringify(r));
    assert.equal(r.관련시험.결과.면제없음, true);
    assert.match(r.이유, /CI의 희소 체크아웃이 받지 않는 파일을 읽는다\(src\/data-worker\.wasm\)/);
    assert.equal(판.원격머리(), 전, '아무것도 올라가지 않았다');
  });
  환경되돌림확인();
});

// ── 12-07 2차 재검수 지적 반영(아스트라 GA1 · GA2 · GA3 · GA4/Q1) ──────────────────────────────────

test('GA4 운영시험 — 결과를 펼쳐도 희소 판정 재료(기호 칸)를 함께 옮긴다 · JSON 꼴은 그대로', (t) => {
  const 앞 = process.env.SYNK_관련시험_자리;
  t.after(() => { if (앞 === undefined) delete process.env.SYNK_관련시험_자리; else process.env.SYNK_관련시험_자리 = 앞; });
  delete process.env.SYNK_관련시험_자리;
  const 재료 = { 커밋: 'abc', 읽음: {} };
  const 결과 = { 통과함: true };
  Object.defineProperty(결과, 관련.희소기록표, { value: 재료, enumerable: false });
  const 가짜 = (r) => ({ 희소기록표: 관련.희소기록표, 자리잡기: () => ({ 번호: 0, 수: 2, 기다린초: 0, 놓기: () => {} }), 돌리기: () => r });
  const out = 운영사본.운영시험({ root: ROOT, 시험: ['a'] }, { 시험: 가짜(결과) });
  assert.equal(out[관련.희소기록표], 재료);
  assert.equal(Object.getOwnPropertyDescriptor(out, 관련.희소기록표).enumerable, false);
  assert.deepEqual(out, { 통과함: true, 자리: { 번호: 0, 수: 2, 기다린초: 0 } });
  assert.equal(운영사본.운영시험({ root: ROOT, 시험: ['a'] }, { 시험: 가짜({ 통과함: true }) })[관련.희소기록표], undefined, '재료가 없으면 붙이지 않는다');
});

test('GA4 올리기 — 시험 실행기가 결과를 펼쳐(운영사본.운영시험 꼴) 기호 칸을 잃어도 재시도에서 희소 판정을 다시 해 막는다', async (t) => {
  const 흐름 = (예외) => 체크아웃(['/*', '!*.[wW][aA][sS][mM]', ...(예외 ? ['/src/data-worker.wasm'] : [])], { 덧: 문법덧 });
  const 판 = 올리기판(t, { '.github/workflows/syntax-check.yml': 흐름(true), 'tests/값.test.js': 값읽는시험(), 'src/data-worker.wasm': 'w' });
  판.쓰기(판.워, 'tools/값.json', '{"값":2}\n');
  let 돌린수 = 0, 끼어든 = null;
  const r = await 바로올리기.올리기({
    저장소: 판.워, 경로들: ['tools/값.json'], 메시지: '값 2', 실행: true,
    // tools/운영사본.js 운영시험의 옛 꼴 그대로 — 펼치기가 열거되지 않는 기호 칸을 버린다
    관련시험돌리기: (o) => { 돌린수++; return { ...관련.돌리기({ ...o, 자리: false }), 자리: { 번호: 0, 수: 2, 기다린초: 0 } }; },
    시험고리: { push직전: (차례) => { if (차례 === 1) 끼어든 = 판.남push({ '.github/workflows/syntax-check.yml': 흐름(false) }); } },
  });
  assert.equal(돌린수, 1);
  assert.equal(r.결과, '멈춤', JSON.stringify(r));
  assert.equal(r.다시한수, 1);
  assert.match(r.이유, /tests\/값\.test\.js가 syntax-check CI의 희소 체크아웃이 받지 않는 파일을 읽는다\(src\/data-worker\.wasm\)/);
  assert.equal(판.원격머리(), 끼어든, '아무것도 올라가지 않았다');
});
