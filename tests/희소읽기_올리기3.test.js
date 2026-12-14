/* CI 희소 체크아웃 검사 — push까지 가는 시험 3: 바뀐 설정 파일과 CI 목록을 격리 사본에서 다시 보기.
 * 임시 bare 원격 · 공용 작업본 · 워크트리로 본다. 판은 tests/lib/희소올리기판.js, 나눈 까닭은 tests/lib/희소읽기판.js 머리에 있다.
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const 희소 = require('../tools/lib/희소읽기.cjs');
const 관련 = require('../tools/관련시험.js');
const { 격리전용부모 } = require('../tools/일꾼시험.js');

const { 저장소, 커밋하기, 값읽는시험, 흐름3, wasm읽기 } = require('./lib/희소읽기판.js');
const { 환경되돌림확인, 올리기판, 격리지켜보기, 올리기3 } = require('./lib/희소올리기판.js');

// ── 12-07 3차 재검수(아스트라 GA1~GA4) · 설계 검토(P1-① · ② · ③ · P2-④) — 재시도 · 격리 재실행 통합 ──────────────────────

test('3차 GA1 올리기(워크트리 · 일꾼 없음) — 다시 쌓는 사이 설정 파일이 바뀌고 예외 줄이 빠지면 격리 사본이 올릴 커밋 그대로 다시 돌려 막는다(면제없음) · 사본은 치운다', async (t) => {
  const 판 = 올리기판(t, { '.github/workflows/syntax-check.yml': 흐름3(true), 'tests/값.test.js': 값읽는시험(" require('../tools/남.js');"),
    'tools/남.js': 'module.exports = 1;\n', 'src/data-worker.wasm': 'w' });
  const 연 = 격리지켜보기(t);
  const 기본 = fs.realpathSync.native(os.tmpdir());
  const 전용 = 격리전용부모(fs.realpathSync(판.워), process.env);
  판.쓰기(판.워, 'tools/남.js', 'module.exports = 2;\n');
  let 끼어든 = null;
  const r = await 올리기3(판, 판.워, { 시험고리: { push직전: (차례) => {
    if (차례 === 1) 끼어든 = 판.남push({ 'tools/값.json': '{"값":3}\n', '.github/workflows/syntax-check.yml': 흐름3(false) });
  } } });
  assert.equal(r.결과, '멈춤', JSON.stringify(r));
  assert.equal(r.다시한수, 1);
  assert.equal(r.관련시험.결과.면제없음, true, '격리 사본은 커밋 그대로라 확정된 실패다');
  assert.deepEqual(r.관련시험.결과.격리재실행.다시돈시험, ['tests/값.test.js']);
  assert.match(r.이유, /tests\/값\.test\.js가 syntax-check CI의 희소 체크아웃이 받지 않는 파일을 읽는다\(src\/data-worker\.wasm\)/);
  assert.equal(판.원격머리(), 끼어든, '아무것도 올라가지 않았다');
  assert.equal(연.length, 1, '격리 사본은 한 번 열었다');
  assert.ok(연.every((p) => !fs.existsSync(p)), '올리기가 끝나면 격리 사본을 치운다');
  const [사본] = 연;
  assert.ok(path.dirname(사본) === 기본 || path.dirname(사본) === 전용, '사본은 기본 임시 폴더나 검증된 전용 폴더 바로 아래에 둔다');
  assert.match(path.basename(사본), /^synk-격리시험-.+$/);
  assert.equal(판.git(판.워, 'status', '--porcelain', '--untracked-files=all').split('\n').filter((l) => l && !l.endsWith('tools/남.js')).length, 0, '작업본을 더럽히지 않는다');
});

test('3차 GA2 · GA4 올리기 — 이름을 바꾼 설정 파일(--no-renames)도 옛 경로로 낡음을 잡아 격리 사본에서 다시 판정한다', async (t) => {
  const 경우들 = [
    { 이름: '(a) 이름이 바뀌면 wasm을 안 읽음 → 올림', 조건: "fs.existsSync(path.join(__dirname, '..', 'tools', 'settings.json'))", 결과: '올림' },
    { 이름: '(b) 이름이 바뀌어도 wasm을 읽음 → 멈춤', 조건: "['settings.json', 'settings.old.json'].some((n) => fs.existsSync(path.join(__dirname, '..', 'tools', n)))", 결과: '멈춤' },
  ];
  for (const 경우 of 경우들) {
    await t.test(경우.이름, async (st) => {
      const 시험글 = "const fs = require('node:fs'), path = require('node:path');\nrequire('../tools/남.js');\n"
        + `require('node:test')('설정이 있으면 wasm을 읽는다', () => { if (${경우.조건}) ${wasm읽기}; });\n`;
      const 판 = 올리기판(st, { '.github/workflows/syntax-check.yml': 흐름3(true), 'tests/값.test.js': 시험글, 'tools/settings.json': '{"설정":1}\n',
        'tools/남.js': 'module.exports = 1;\n', 'src/data-worker.wasm': 'w' });
      격리지켜보기(st);
      판.쓰기(판.워, 'tools/남.js', 'module.exports = 2;\n');
      let 끼어든 = null;
      const r = await 올리기3(판, 판.워, { 시험고리: { push직전: (차례) => {
        if (차례 === 1) 끼어든 = 판.남push({ 'tools/settings.json': null, 'tools/settings.old.json': '{"설정":1}\n', '.github/workflows/syntax-check.yml': 흐름3(false) });
      } } });
      assert.equal(r.결과, 경우.결과, JSON.stringify(r));
      assert.equal(r.다시한수, 1);
      assert.deepEqual(r.관련시험.결과.격리재실행?.다시돈시험, ['tests/값.test.js'], '옛 경로 tools/settings.json의 지움으로 낡음을 잡았다');
      if (경우.결과 === '올림') assert.notEqual(판.원격머리(), 끼어든);
      else {
        assert.equal(r.관련시험.결과.면제없음, true);
        assert.equal(판.원격머리(), 끼어든);
      }
    });
  }
  // 단위: 커밋바뀐파일은 이름 바꾸기의 두 경로를 다 낸다(사용자 설정 diff.renames=copies여도)
  const root = 저장소(t, { 'tools/settings.json': '{"설정":1}\n' });
  const 앞 = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  execFileSync('git', ['config', 'diff.renames', 'copies'], { cwd: root });
  execFileSync('git', ['mv', 'tools/settings.json', 'tools/settings.old.json'], { cwd: root });
  const 뒤 = 커밋하기(root, '이름 바꿈');
  assert.deepEqual(희소.커밋바뀐파일(root, 앞, 뒤).sort(), ['tools/settings.json', 'tools/settings.old.json']);
  환경되돌림확인();
});

test('3차 GA3 올리기 — 1차 거절에서 CI 목록에서 빠진 낡은 시험도 오래됨에 남고, 2차 거절에서 CI에 돌아오면 그 시험을 다시 돌려 막는다', async (t) => {
  const 판 = 올리기판(t, { '.github/workflows/syntax-check.yml': 흐름3(true), 'tests/값.test.js': 값읽는시험(" require('../tools/남.js');"),
    'tests/다른.test.js': "require('node:test')('다른', () => {});\n", 'tools/남.js': 'module.exports = 1;\n', 'src/data-worker.wasm': 'w' });
  격리지켜보기(t);
  판.쓰기(판.워, 'tools/남.js', 'module.exports = 2;\n');
  const 원래 = 관련.희소다시판정;
  const 기록들 = [];
  관련.희소다시판정 = (자료, 덧) => { const out = 원래(자료, 덧); 기록들.push(out[관련.희소기록표]); return out; };
  t.after(() => { 관련.희소다시판정 = 원래; });
  let 끼어든 = null;
  const r = await 올리기3(판, 판.워, { 시험고리: { push직전: (차례) => {
    if (차례 === 1) 판.남push({ 'tools/값.json': '{"값":3}\n', '.github/workflows/syntax-check.yml': 흐름3(true, false) });
    if (차례 === 2) 끼어든 = 판.남push({ '.github/workflows/syntax-check.yml': 흐름3(false, true) });
  } } });
  assert.equal(r.결과, '멈춤', JSON.stringify(r));
  assert.equal(r.다시한수, 2, '3차 차례에서 막았다');
  assert.deepEqual([기록들[0].오래됨, 기록들[0].재실행대상], [['tests/값.test.js'], []], '2차: 지금 CI가 돌지 않아도 오래됨은 남는다(재실행만 안 한다)');
  assert.deepEqual([기록들[1].오래됨, 기록들[1].재실행대상], [['tests/값.test.js'], ['tests/값.test.js']], '3차: CI에 돌아오자 재실행 대상이다');
  assert.deepEqual(기록들.at(-1).오래됨, [], '확정 재실행으로만 오래됨에서 빠진다');
  assert.equal(r.관련시험.결과.면제없음, true);
  assert.match(r.이유, /tests\/값\.test\.js가 syntax-check CI의 희소 체크아웃이 받지 않는 파일을 읽는다\(src\/data-worker\.wasm\)/);
  assert.equal(판.원격머리(), 끼어든);
});
