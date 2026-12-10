/* CI 희소 체크아웃 검사 — push까지 가는 시험 5: CI가 경로를 직접 적은 시험을 원격이 지운 때.
 * 임시 bare 원격 · 공용 작업본 · 워크트리로 본다. 판은 tests/lib/희소올리기판.js, 나눈 까닭은 tests/lib/희소읽기판.js 머리에 있다.
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const 희소 = require('../tools/lib/희소읽기.cjs');
const 관련 = require('../tools/관련시험.js');

const { ROOT, 체크아웃, 문법덧, 직접시험, 읽어 } = require('./lib/희소읽기판.js');
const { 올리기판, 올리기3, 흐름5, 남쓰는시험 } = require('./lib/희소올리기판.js');

// ── 12-07 5차 재검수(아스트라 GA1 · GA2 · GA3) ──────────────────────────────────────────────

test('5차 GA1 올리기 — CI가 경로를 직접 적은 시험을 원격이 지웠는데 워크플로에 남아 있으면 시험없음으로 막고(면제없음), 글로브 시험 · 워크플로에서도 뺀 경우는 올린다', async (t) => {
  const 글로브시험 = 'tests/글로브.test.js';
  const 경우들 = [
    { 이름: '(a) 글로브 시험을 지움 → 재실행 없이 올림', 끼움: { [글로브시험]: null }, 결과: '올림', 지운: 글로브시험 },
    { 이름: '(b) 직접 적힌 시험을 지우고 워크플로에는 남김 → 멈춤', 끼움: { [직접시험]: null }, 결과: '멈춤', 지운: 직접시험 },
    { 이름: '(c) 직접 적힌 시험을 지우며 워크플로에서도 뺌 → 올림', 끼움: { [직접시험]: null, '.github/workflows/syntax-check.yml': 흐름5(false) }, 결과: '올림', 지운: 직접시험 },
  ];
  for (const 경우 of 경우들) {
    await t.test(경우.이름, async (st) => {
      const 판 = 올리기판(st, { '.github/workflows/syntax-check.yml': 흐름5(true), [직접시험]: 남쓰는시험, [글로브시험]: 남쓰는시험, 'tools/남.js': 'module.exports = 1;\n' });
      판.쓰기(판.워, 'tools/남.js', 'module.exports = 2;\n');
      const 원래 = 관련.희소다시판정;
      const 판정들 = [];
      관련.희소다시판정 = (자료, 덧) => { const out = 원래(자료, 덧); 판정들.push(out); return out; };
      st.after(() => { 관련.희소다시판정 = 원래; });
      let 끼어든 = null;
      const r = await 올리기3(판, 판.워, { 시험고리: { push직전: (차례) => { if (차례 === 1) 끼어든 = 판.남push(경우.끼움); } } });
      assert.equal(r.결과, 경우.결과, JSON.stringify(r));
      assert.equal(r.다시한수, 1);
      const 첫 = 판정들[0];
      assert.ok(첫, '거절 뒤 희소 판정을 새 커밋으로 다시 했다');
      assert.ok(첫[관련.희소기록표].오래됨.includes(경우.지운), '지운 시험은 오래됨에 남는다(영속)');
      assert.ok(!첫[관련.희소기록표].재실행대상.includes(경우.지운), '지운 시험은 재실행하지 않는다');
      if (경우.결과 === '올림') {
        assert.equal(첫.통과함, true, JSON.stringify(첫));
        assert.ok(!(첫.희소?.걸림 || []).some((x) => x.시험없음));
        assert.notEqual(판.원격머리(), 끼어든, '올라갔다');
        return;
      }
      assert.equal(첫.통과함, false, JSON.stringify(첫));
      assert.equal(첫.면제없음, true, '워크플로 · 파일 목록 둘 다 올릴 커밋에서 확인한 확정 실패다');
      assert.deepEqual(첫.희소.걸림.filter((x) => x.시험없음).map((x) => [x.흐름, x.시험]), [['syntax-check', 직접시험]]);
      assert.ok(첫.실패.some((x) => x.이름 === `${직접시험} (syntax-check CI에 직접 적힌 시험이 올릴 커밋에서 지워짐)`), JSON.stringify(첫.실패));
      assert.match(r.이유, /tests\/git-storage-check\.test\.cjs가 syntax-check CI에 직접 적혀 있는데 올릴 커밋에서 지워졌다 — \.github\/workflows\/syntax-check\.yml에서도 빼거나/);
      assert.equal(판.원격머리(), 끼어든, '아무것도 올라가지 않았다');
    });
  }
  // 단위: 직접 지정 집합 — syntax-check는 *가 없는 경로만, conditional-qa는 등록부 경로 전부
  const 도나 = 희소.흐름들.find((x) => x.이름 === 'syntax-check').시험(ROOT, 흐름5(true));
  assert.deepEqual([...도나.직접], [직접시험]);
  const 조건 = 희소.흐름들.find((x) => x.이름 === 'conditional-qa');
  const 조건도나 = 조건.시험(ROOT, 'matrix:\n  include:\n    - os: ubuntu-24.04\n      route: linux\n',
    () => JSON.stringify({ cases: [{ file: 'tests/리눅스.test.js', route: 'linux' }, { file: 'tests/창.test.js', route: 'windows' }] }));
  assert.deepEqual([...조건도나.직접], ['tests/리눅스.test.js']);
  // 커밋파일이 없으면(못 읽음) 시험없음을 내지 않는다
  const 흐름글읽기 = (rel) => { if (rel.endsWith('syntax-check.yml')) return 흐름5(true); throw Object.assign(Error('없음'), { code: 'ENOENT' }); };
  assert.deepEqual(희소.희소판정({ root: ROOT, 오래됨: [직접시험], 흐름글읽기, 파일읽기: 흐름글읽기 }).걸림, []);
  assert.deepEqual(희소.희소판정({ root: ROOT, 커밋파일: new Set(['README.md']), 오래됨: [직접시험], 흐름글읽기, 파일읽기: 흐름글읽기 }).걸림.map((x) => x.시험없음 && x.시험), [직접시험]);
});

// ── 12-07 6차 재검수(아스트라 GA1 · GA2 · GA3) ──────────────────────────────────────────────

test('6차 GA1 · GA3 희소판정 — 주석 처리한 node --test는 직접 지정에서 빼고, 첫 판에 고르지 않은 직접 지정 시험이 지워져도 시험없음으로 막는다', async (t) => {
  // (1) 주석 처리한 명령 · 줄 끝 주석 · echo 안의 node --test는 직접 지정으로 잡지 않는다
  const 주석흐름 = 체크아웃(['/*'], { 덧: [
    `      # - run: node --test ${직접시험}`,
    `      - run: echo "node --test ${직접시험}"`,
    `      - run: node --test tests/*.test.js # ${직접시험}`, '',
  ].join('\n') });
  const 도나 = 희소.흐름들.find((x) => x.이름 === 'syntax-check').시험(ROOT, 주석흐름);
  assert.deepEqual([...도나.직접], [], '주석 · echo 문자열의 시험 경로는 직접 지정이 아니다');
  const 주석읽기 = (rel) => { if (rel.endsWith('syntax-check.yml')) return 주석흐름; throw Object.assign(Error('없음'), { code: 'ENOENT' }); };
  const 주석판 = 희소.희소판정({ root: ROOT, 커밋파일: new Set(['tests/글로브.test.js']), 오래됨: [직접시험], 흐름글읽기: 주석읽기, 파일읽기: 주석읽기 });
  assert.deepEqual(주석판.걸림, [], '주석 처리한 시험은 지워져도 막지 않는다');

  // (2) 첫 판에서 다른 시험(tests/글로브.test.js)만 골라 돌았어도, 원격이 직접 지정 시험(tests/git-storage-check.test.cjs)을 지웠으면 멈춘다
  const 판 = 올리기판(t, { '.github/workflows/syntax-check.yml': 흐름5(true), [직접시험]: "require('node:test')('직접', () => {});\n",
    'tests/글로브.test.js': 남쓰는시험, 'tools/남.js': 'module.exports = 1;\n' });
  판.쓰기(판.워, 'tools/남.js', 'module.exports = 2;\n');
  let 끼어든 = null;
  const r = await 올리기3(판, 판.워, { 시험고리: { push직전: (차례) => { if (차례 === 1) 끼어든 = 판.남push({ [직접시험]: null }); } } });
  assert.equal(r.결과, '멈춤', JSON.stringify(r));
  assert.equal(r.관련시험.결과.면제없음, true);
  assert.match(r.이유, /tests\/git-storage-check\.test\.cjs가 syntax-check CI에 직접 적혀 있는데 올릴 커밋에서 지워졌다/);
  assert.equal(판.원격머리(), 끼어든);
});

// ── 12-07 7차 재검수(아스트라 GA1~GA4) · 설계 검토 — syntax-check 3단계 해석기 ─────────────────────────

test('7차 GA1 · GA3 올리기 — 「set -e; node --test …」 · 블록 안 「--test-name-pattern="Git #1"」의 직접 지정 시험을 원격이 지우면 시험없음 · 면제없음으로 막는다', async (t) => {
  const 흐름들 = {
    'GA1 set -e;': 체크아웃(['/*'], { 덧: `      - run: set -e; node --test ${직접시험}\n${문법덧}` }),
    'GA3 따옴표 안 #': 체크아웃(['/*'], { 덧: `      - name: storage\n        run: |\n          node --test --test-name-pattern="Git #1" ${직접시험}\n${문법덧}` }),
  };
  for (const [이름, 흐름] of Object.entries(흐름들)) {
    await t.test(이름, async (st) => {
      assert.deepEqual(읽어(흐름).직접, [직접시험], '직접 지정으로 잡는다');
      const 판 = 올리기판(st, { '.github/workflows/syntax-check.yml': 흐름, [직접시험]: "require('node:test')('직접', () => {});\n",
        'tests/글로브.test.js': 남쓰는시험, 'tools/남.js': 'module.exports = 1;\n' });
      판.쓰기(판.워, 'tools/남.js', 'module.exports = 2;\n');
      let 끼어든 = null;
      const r = await 올리기3(판, 판.워, { 시험고리: { push직전: (차례) => { if (차례 === 1) 끼어든 = 판.남push({ [직접시험]: null }); } } });
      assert.equal(r.결과, '멈춤', JSON.stringify(r));
      assert.equal(r.관련시험.결과.면제없음, true);
      assert.deepEqual(r.관련시험.결과.희소.걸림.filter((x) => x.시험없음).map((x) => x.시험), [직접시험]);
      assert.match(r.이유, /tests\/git-storage-check\.test\.cjs가 syntax-check CI에 직접 적혀 있는데 올릴 커밋에서 지워졌다/);
      assert.equal(판.원격머리(), 끼어든);
    });
  }
});
