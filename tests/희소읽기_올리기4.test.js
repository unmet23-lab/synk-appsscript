/* CI 희소 체크아웃 검사 — push까지 가는 시험 4: 뒤처진 첫 판 · 결과 합치기 · 운영 사본 길 · 원격이 지운 시험.
 * 임시 bare 원격 · 공용 작업본 · 워크트리로 본다. 판은 tests/lib/희소올리기판.js, 나눈 까닭은 tests/lib/희소읽기판.js 머리에 있다.
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const 희소 = require('../tools/lib/희소읽기.cjs');
const 관련 = require('../tools/관련시험.js');
const core = require('../tools/lib/git-publish-core.cjs');

const { ROOT, 체크아웃, 문법덧, 값읽는시험, 흐름3, wasm읽기 } = require('./lib/희소읽기판.js');
const { 환경되돌림확인, 올리기판, 격리지켜보기, 올리기3 } = require('./lib/희소올리기판.js');

// ── 12-07 3차 재검수(아스트라 GA1~GA4) · 설계 검토(P1-① · ② · ③ · P2-④) — 재시도 · 격리 재실행 통합 ──────────────────────

test('설계 검토 P1-① 올리기 — 작업본이 origin보다 뒤처진 첫 판: 이 PC 측정은 만든.C라 원격이 바꾼 설정에 걸린 시험을 격리 사본에서 다시 돌려 막는다', async (t) => {
  const 시험글 = "const fs = require('node:fs'), path = require('node:path');\nconst 값 = require('../tools/값.json'); require('../tools/남.js');\n"
    + `require('node:test')('설정을 따라 wasm을 읽는다', () => { if (값.wasm) ${wasm읽기}; });\n`;
  for (const [이름, 원격변경, 결과] of [['설정이 wasm을 켠다', { 'tools/값.json': '{"wasm":true}\n' }, '멈춤'], ['무관한 파일', { 'a.txt': '끼어듦\n' }, '올림']]) {
    await t.test(이름, async (st) => {
      const 판 = 올리기판(st, { '.github/workflows/syntax-check.yml': 흐름3(false), 'tests/값.test.js': 시험글, 'tools/값.json': '{"wasm":false}\n',
        'tools/남.js': 'module.exports = 1;\n', 'src/data-worker.wasm': 'w' });
      const 연 = 격리지켜보기(st);
      const 끼어든 = 판.남push(원격변경); // 워크트리는 따라가지 않았다(B ≠ O)
      판.쓰기(판.워, 'tools/남.js', 'module.exports = 2;\n');
      const r = await 올리기3(판, 판.워);
      assert.equal(r.결과, 결과, JSON.stringify(r));
      assert.equal(r.다시한수, undefined, '첫 판에서 가렸다');
      if (결과 === '올림') {
        assert.equal(r.관련시험.결과.격리재실행, undefined, '바뀐 파일에 걸리지 않으면 다시 돌지 않는다');
        assert.equal(연.length, 0);
        return;
      }
      assert.equal(r.관련시험.결과.면제없음, true);
      assert.deepEqual(r.관련시험.결과.격리재실행.다시돈시험, ['tests/값.test.js']);
      assert.match(r.이유, /src\/data-worker\.wasm/);
      assert.equal(판.원격머리(), 끼어든, '아무것도 올라가지 않았다');
    });
  }
  환경되돌림확인();
});

test('설계 검토 P2-④ 원본합치기 — 다시 돈 시험의 앞 셈 · 실패만 바꾸고, 다른 시험의 실패와 셈 · 시간넘김 · 면제없음은 보존한다', () => {
  const 앞 = { 통과함: false, 시험: 41, 통과: 39, 실패수: 2, 초: 10, 실패: [{ 이름: 'a', 파일: 'tests/a.test.js' }, { 이름: 'b', 파일: 'tests/b.test.js' }], 이유: '앞' };
  const 재 = { 통과함: true, 시험: 3, 통과: 3, 실패수: 0, 초: 4, 실패: [], 끝난시험: ['tests/b.test.js'] };
  const 합 = core.원본합치기(앞, 재, ['tests/b.test.js'], { 'tests/b.test.js': { 시험: 2, 통과: 1 } });
  assert.deepEqual([합.시험, 합.통과, 합.실패수, 합.초, 합.통과함], [42, 41, 1, 14, false]);
  assert.deepEqual(합.실패.map((x) => x.파일), ['tests/a.test.js'], '다시 돌지 않은 시험의 실패(남의 미커밋 면제 대상)는 남는다');
  const 셈없음 = core.원본합치기(앞, 재, ['tests/b.test.js']);
  assert.deepEqual([셈없음.시험, 셈없음.통과], [44, 42], '파일별 셈이 없으면 빼지 않는다(보수적 합산)');
  const 다시만깨짐 = core.원본합치기({ ...앞, 실패: [앞.실패[1]] }, 재, ['tests/b.test.js']);
  assert.equal(다시만깨짐.통과함, true, '앞 판이 다시 돈 시험 탓으로만 깨졌으면 이제 통과다');
  const 표 = core.원본합치기({ 통과함: true, 시험: 1, 통과: 1, 실패: [], 면제없음: true }, { 통과함: false, 시간넘김: true, 실패: [] }, ['x']);
  assert.deepEqual([표.시간넘김, 표.면제없음, 표.통과함], [true, true, false]);
});

test('운영 사본 길(격리재실행: false) — CI가 도는 낡은 시험이 남으면 격리 사본을 띄우지 않고 멈춘다(다음 회차)', async (t) => {
  const 판 = 올리기판(t, { '.github/workflows/syntax-check.yml': 흐름3(true), 'tests/값.test.js': 값읽는시험(" require('../tools/남.js');"),
    'tools/남.js': 'module.exports = 1;\n', 'src/data-worker.wasm': 'w' });
  const 연 = 격리지켜보기(t);
  판.쓰기(판.워, 'tools/남.js', 'module.exports = 2;\n');
  let 끼어든 = null;
  const r = await 올리기3(판, 판.워, { 격리재실행: false, 시험고리: { push직전: (차례) => {
    if (차례 === 1) 끼어든 = 판.남push({ 'tools/값.json': '{"값":3}\n', '.github/workflows/syntax-check.yml': 흐름3(false) });
  } } });
  assert.equal(r.결과, '멈춤', JSON.stringify(r));
  assert.match(r.이유, /운영 사본 잠금 안에서 재실행할 수 없다 — 다음 회차에 다시 한다/);
  assert.equal(연.length, 0, '격리 사본을 띄우지 않았다');
  assert.equal(판.원격머리(), 끼어든);
  // 바로올리기가 운영 사본 잠금 안에서 부를 때 · 운영사본.js가 못 올린 기록을 올릴 때 둘 다 격리재실행: false를 넘긴다
  assert.match(fs.readFileSync(path.join(ROOT, 'tools', '바로올리기.js'), 'utf8'), /관련시험돌리기: 옵션\.관련시험돌리기 \|\| 운영사본\.운영시험, 격리재실행: 옵션\.격리재실행 \?\? false/);
  assert.match(fs.readFileSync(path.join(ROOT, 'tools', '운영사본.js'), 'utf8'), /관련시험돌리기: 운영시험, 격리재실행: false/);
});

// ── 12-07 4차 재검수(아스트라 GA1 · GA2 · GA3) ──────────────────────────────────────────────

test('4차 GA1 올리기(워크트리 · 일꾼 없음) — 원격이 지운 시험은 재실행하지 않아 올리고, 오래됨에는 남아 원격이 되살리면 다시 돌려 막는다', async (t) => {
  const 시험 = 'tests/값.test.js';
  const 경우들 = [
    { 이름: '(a) 원격이 시험을 지움 → 격리 재실행 없이 올림', 끼움: (판) => ({ 1: { [시험]: null, '.github/workflows/syntax-check.yml': 흐름3(false) } }), 결과: '올림' },
    { 이름: '(b) 지웠다가 되살리고 WASM 예외를 뺌 → 다시 돌려 막음', 끼움: (판) => ({ 1: { [시험]: null }, 2: { [시험]: 값읽는시험(" require('../tools/남.js');"), '.github/workflows/syntax-check.yml': 흐름3(false) } }), 결과: '멈춤' },
  ];
  for (const 경우 of 경우들) {
    await t.test(경우.이름, async (st) => {
      const 판 = 올리기판(st, { '.github/workflows/syntax-check.yml': 흐름3(true), [시험]: 값읽는시험(" require('../tools/남.js');"),
        'tools/남.js': 'module.exports = 1;\n', 'src/data-worker.wasm': 'w' });
      격리지켜보기(st);
      판.쓰기(판.워, 'tools/남.js', 'module.exports = 2;\n');
      const 원래 = 관련.희소다시판정;
      const 기록들 = [];
      관련.희소다시판정 = (자료, 덧) => { const out = 원래(자료, 덧); 기록들.push(out[관련.희소기록표]); return out; };
      st.after(() => { 관련.희소다시판정 = 원래; });
      const 끼움 = 경우.끼움(판);
      let 끼어든 = null;
      const r = await 올리기3(판, 판.워, { 시험고리: { push직전: (차례) => { if (끼움[차례]) 끼어든 = 판.남push(끼움[차례]); } } });
      assert.equal(r.결과, 경우.결과, JSON.stringify(r));
      assert.deepEqual([기록들[0].오래됨, 기록들[0].재실행대상], [[시험], []], '지운 시험은 재실행대상이 아니고 오래됨에는 남는다(영속)');
      assert.doesNotMatch(JSON.stringify(r.관련시험?.결과 || {}), /종료 코드 1|Could not find/, '지운 경로를 node --test에 넘기지 않는다');
      if (경우.결과 === '올림') {
        assert.equal(r.다시한수, 1);
        assert.equal(r.관련시험.결과.격리재실행, undefined, '격리 사본을 띄우지 않았다');
        assert.notEqual(판.원격머리(), 끼어든, '올라갔다');
      } else {
        assert.equal(r.다시한수, 2);
        assert.deepEqual([기록들[1].오래됨, 기록들[1].재실행대상], [[시험], [시험]], '되살아나자 재실행 대상이다');
        assert.equal(r.관련시험.결과.면제없음, true);
        assert.match(r.이유, /tests\/값\.test\.js가 syntax-check CI의 희소 체크아웃이 받지 않는 파일을 읽는다\(src\/data-worker\.wasm\)/);
        assert.equal(판.원격머리(), 끼어든, '아무것도 올라가지 않았다');
      }
    });
  }
  // 단위: 희소판정은 커밋파일에 없는 시험을 못봄 · 오래됨에 넣지 않는다
  const 흐름글읽기 = () => 체크아웃(['/*'], { 덧: 문법덧 });
  const 판 = 희소.희소판정({ root: ROOT, 커밋파일: new Set(['tests/있음.test.js']), 모름: ['tests/지움.test.js'], 로컬모름: ['tests/지움.test.js'],
    오래됨: ['tests/지움.test.js', 'tests/있음.test.js'], 흐름글읽기, 파일읽기: 흐름글읽기 });
  assert.deepEqual(판.오래됨, ['tests/있음.test.js']);
  assert.equal(판.못봄.filter((x) => x.includes('지움')).length, 0, JSON.stringify(판.못봄));
});
