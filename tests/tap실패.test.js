'use strict';

// TAP 실패 읽기 — node 24 `--test-reporter=tap`의 실제 꼴(10-22 이 PC에서 뽑은 것)을 줄여 넣었다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

const { tap실패 } = require('../tools/lib/tap실패.js');

const root = path.join(os.tmpdir(), '저장소');
const 위 = (rel, 줄) => `${path.join(root, ...rel.split('/'))}:${줄}:1`.replace(/\\/g, '\\\\');

const 표본 = [
  'TAP version 13',
  '# Subtest: API',
  '    # Subtest: 알던 실패',
  '    not ok 1 - 알던 실패',
  '      ---',
  "      duration_ms: 0.8",
  `      location: '${위('tests/a.test.js', 2)}'`,
  "      failureType: 'testCodeFailure'",
  "      error: 'x'",
  '      ...',
  '    # Subtest: 새 실패',
  '    not ok 2 - 새 실패',
  '      ---',
  `      location: '${위('tests/a.test.js', 3)}'`,
  "      failureType: 'testCodeFailure'",
  '      error: |-',
  '        이름만 적고 안 싣는 지면 1벌.',
  '           → 심는다: node tools/lib/브랜드폰트.js --심기 "x.html"',
  '      ...',
  '    # Subtest: 됨',
  '    ok 3 - 됨',
  '    1..3',
  'not ok 1 - API',
  '  ---',
  `  location: '${위('tests/a.test.js', 1)}'`,
  "  failureType: 'subtestsFailed'",
  "  error: '2 subtests failed'",
  '  ...',
  '# Subtest: tests\\\\b.test.mjs',
  'not ok 2 - tests\\\\b.test.mjs',
  '  ---',
  `  location: '${위('tests/b.test.mjs', 1)}'`,
  "  failureType: 'testCodeFailure'",
  "  error: 'test failed'",
  '  ...',
  '--- not ok ---',
  'not ok 1 - API',
  '1..2',
  '# tests 4', '# pass 1', '# fail 3', '# cancelled 0', '# skipped 0',
].join('\n');

test('describe 안의 하위 시험은 잎마다 「부모 › 잎」으로 세고, 부모(subtestsFailed)는 세지 않는다', () => {
  const r = tap실패(표본, { root });
  assert.deepEqual(r.실패.map((x) => [x.시험, x.위치]), [
    ['API › 알던 실패', 'tests/a.test.js:2'],
    ['API › 새 실패', 'tests/a.test.js:3'],
    ['tests/b.test.mjs', 'tests/b.test.mjs:1'],
  ]);
  assert.equal(r.실패[1].오류, '이름만 적고 안 싣는 지면 1벌.');
  assert.deepEqual(r.실패[1].안내, ['심는다: node tools/lib/브랜드폰트.js --심기 "x.html"']);
  assert.deepEqual(r.실패[1].까닭, ['이름만 적고 안 싣는 지면 1벌.'], '→ 줄은 안내로 따로 찍으니 까닭에 겹쳐 넣지 않는다');
  assert.deepEqual([r.시험, r.통과, r.실패수], [4, 1, 3]);
});

// ── 까닭(12-17) — push 전 관련 시험이 ✗ 줄 아래에 찍는 깨진 까닭 몇 줄 ─────────────────────────

test('까닭 — 지금 node의 실제 TAP에서 오류 글 · deepEqual 차이 · 그 시험의 # 진단 · 오류 이름 · 파일째 죽은 시험의 stderr 오류 줄을 뽑는다', (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-tap까닭-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  fs.writeFileSync(path.join(폴더, '깨짐.test.js'), [
    "const { test } = require('node:test'); const assert = require('node:assert');",
    "test('시간 목표', (t) => { t.diagnostic('p95 missed; standalone, during cpu 20%'); assert.ok(1234 < 1000, 'p95 1234ms가 목표 1000ms를 넘었다'); });",
    "test('값 비교', () => { assert.deepStrictEqual({ 값: [1, 2, 3] }, { 값: [1, 2, 4] }); });",
    "test('묶음', async (t) => { await t.test('안쪽', (t) => { t.diagnostic('안쪽 진단'); throw new TypeError('안쪽이 깨졌다'); }); await t.test('됨', () => {}); });",
    "test('통과', (t) => { t.diagnostic('통과한 시험의 진단'); });",
    '',
  ].join('\n'));
  fs.writeFileSync(path.join(폴더, '못읽음.test.js'), "require('./없는모듈');\n");
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const 까닭들 = (파일) => {
    const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 파일], { cwd: 폴더, env, encoding: 'utf8', windowsHide: true, timeout: 60000 });
    return Object.fromEntries(tap실패(r.stdout, { root: 폴더 }).실패.map((x) => [x.시험, x.까닭]));
  };
  const 깨짐 = 까닭들('깨짐.test.js');
  assert.deepEqual(Object.keys(깨짐).sort(), ['묶음 › 안쪽', '시간 목표', '값 비교'].sort(), JSON.stringify(깨짐));
  assert.deepEqual(깨짐['시간 목표'], ['p95 1234ms가 목표 1000ms를 넘었다', '# p95 missed; standalone, during cpu 20%'],
    'assert.ok의 기대 true · 실제 false는 덧붙이지 않고, 진단 줄은 그 시험 것만 붙인다');
  assert.match(깨짐['값 비교'][0], /deep-equal/);
  assert.ok(깨짐['값 비교'].some((l) => /^실제: .*3/.test(l)) && 깨짐['값 비교'].some((l) => /^기대: .*4/.test(l)), JSON.stringify(깨짐['값 비교']));
  assert.deepEqual(깨짐['묶음 › 안쪽'], ['TypeError: 안쪽이 깨졌다', '# 안쪽 진단'], '하위 시험의 진단은 그 깊이에서 읽는다');
  const 못읽음 = Object.values(까닭들('못읽음.test.js'));
  assert.equal(못읽음.length, 1);
  assert.match(못읽음[0][0], /Cannot find module '\.\/없는모듈'/, '「test failed」 대신 그 파일 stderr의 오류 줄');
});

test('까닭 — 오류 글에 안 나온 기대와 실제는 한 줄로 더하고, 이미 나왔으면(「1 !== 2」) 더하지 않는다', () => {
  const 블록 = (오류) => ['not ok 1 - 값', '  ---', "  location: 'tests/a.test.js:3:1'", "  failureType: 'testCodeFailure'", ...오류,
    "  code: 'ERR_ASSERTION'", "  name: 'AssertionError'", '  expected: 2', '  actual: 1', "  operator: 'strictEqual'", '  ...'].join('\n');
  assert.deepEqual(tap실패(블록(["  error: '값이 다르다'"]), { root }).실패[0].까닭, ['값이 다르다', '기대: 2 · 실제: 1']);
  assert.deepEqual(tap실패(블록(['  error: |-', '    값이 다르다', '    ', '    1 !== 2', '    ']), { root }).실패[0].까닭, ['값이 다르다', '1 !== 2']);
  // 블록 안의 깊은 「...」은 닫힘이 아니다 — 뒤의 키와 블록 뒤 진단을 그대로 읽는다
  const 깊은 = ['not ok 1 - 깊음', '  ---', '  error: |-', '    첫 줄', '    ...', '  expected: 7', '  actual: 8', '  ...', '# 진단 하나'].join('\n');
  assert.deepEqual(tap실패(깊은, { root }).실패[0].까닭, ['첫 줄', '...', '기대: 7 · 실제: 8', '# 진단 하나']);
  // 낱말 속 숫자는 나온 것으로 치지 않는다 — 「12번」에 1과 2가 있어도 기대와 실제를 더한다(GPT GA5)
  assert.deepEqual(tap실패(블록(["  error: '12번 항목 불일치'"]), { root }).실패[0].까닭, ['12번 항목 불일치', '기대: 2 · 실제: 1']);
  // true · false는 assert.ok처럼 operator ==일 때만 뺀다 — strictEqual(거짓, true, 글)은 더한다
  const 참거짓 = (연산) => ['not ok 1 - 켜짐', '  ---', "  error: '켜져야 한다'", "  name: 'AssertionError'", '  expected: true', '  actual: false', `  operator: '${연산}'`, '  ...'].join('\n');
  assert.deepEqual(tap실패(참거짓('strictEqual'), { root }).실패[0].까닭, ['켜져야 한다', '기대: true · 실제: false']);
  assert.deepEqual(tap실패(참거짓('=='), { root }).실패[0].까닭, ['켜져야 한다']);
  // YAML의 ~(null)은 null로 읽는다 — 오류 글의 「null !== 0」과 같은 말이면 덧붙이지 않고, 아니면 null로 보인다
  const 널 = (오류) => ['not ok 1 - 종료 코드', '  ---', '  error: |-', ...오류.map((l) => `    ${l}`), "  name: 'AssertionError'", '  expected: 0', '  actual: ~', "  operator: 'strictEqual'", '  ...'].join('\n');
  assert.deepEqual(tap실패(널(['nested_todo: ', '', 'null !== 0', '']), { root }).실패[0].까닭, ['nested_todo:', 'null !== 0']);
  assert.deepEqual(tap실패(널(['종료 코드가 다르다']), { root }).실패[0].까닭, ['종료 코드가 다르다', '기대: 0 · 실제: null']);
});

test('까닭 — 오류 첫 줄 하나 · 덧줄 둘 · 진단 둘로 다섯 줄을 넘지 않는다(진단 셋째 줄은 뺀다) · 긴 줄은 자른다 · 블록이 없으면 빈 배열이다', () => {
  const 긴 = '가'.repeat(300);
  const 글 = ['# Subtest: 많음', 'not ok 1 - 많음', '  ---', '  error: |-', `    ${긴}`, '    둘째 줄', '  expected: 2', '  actual: 1', '  ...',
    '# 진단 1', '# 진단 2', '# 진단 3', '# Subtest: 다음', 'ok 2 - 다음'].join('\n');
  const 까닭 = tap실패(글, { root }).실패[0].까닭;
  assert.equal(까닭.length, 5);
  assert.equal(까닭[0].length, 200);
  assert.ok(까닭[0].endsWith('…'));
  assert.deepEqual(까닭.slice(1), ['둘째 줄', '기대: 2 · 실제: 1', '# 진단 1', '# 진단 2'], '진단 셋째 줄과 다음 시험의 # Subtest는 넣지 않는다');
  assert.deepEqual(tap실패('not ok 1 - 잎\n', { root }).실패[0].까닭, []);
  assert.deepEqual(tap실패('not ok 1 - 잎\n# 뒤에 붙은 진단 \\# 하나\n', { root }).실패[0].까닭, ['# 뒤에 붙은 진단 # 하나'], 'node가 겹쳐 적은 \\# 는 푼다');
});

test('까닭 — 파일째 죽은 시험은 「# Subtest: <파일>」 앞 stderr에서 오류 줄을 찾고(at 줄 · Node.js 판 빼고), 없으면 종료 코드를 붙인다', () => {
  const 꼬리 = ['# Subtest: tests\\\\c.test.mjs', 'not ok 1 - tests\\\\c.test.mjs', '  ---', "  failureType: 'testCodeFailure'", '  exitCode: 3', '  signal: ~', "  error: 'test failed'", '  ...'];
  const stderr = ['# C:\\\\저장소\\\\tests\\\\c.test.mjs:2', '#   throw new Error(\'x\');', '# SyntaxError: Unexpected token \')\'', '#     at wrapSafe (node:internal/modules/cjs/loader:1464:18)', '# Node.js v24.11.0'];
  assert.deepEqual(tap실패([...stderr, ...꼬리].join('\n'), { root }).실패[0].까닭, ["SyntaxError: Unexpected token ')'"], '앞 소스 줄의 「new Error」보다 오류 머리 줄');
  assert.deepEqual(tap실패(꼬리.join('\n'), { root }).실패[0].까닭, ['test failed (종료 3)']);
  // stderr가 결과 블록 뒤에 와도 후보로 본다 — 그 줄은 파일의 출력이라 # 진단으로 다시 붙이지 않는다
  assert.deepEqual(tap실패([...꼬리, "# Error: Cannot find module 'x'", '# Node.js v24.11.0'].join('\n'), { root }).실패[0].까닭, ["Error: Cannot find module 'x'"]);
});

test('파일째 죽은 시험은 OS와 상관없이 저장소 기준 경로를 이름으로 쓰고, location이 없어도 이름으로 파일을 잡는다', () => {
  const r = tap실패(['not ok 1 - tests\\\\c.test.mjs', '  ---', "  error: 'test failed'", '  ...'].join('\n'), { root });
  assert.equal(r.실패[0].파일, 'tests/c.test.mjs');
  assert.equal(r.실패[0].시험, 'tests/c.test.mjs');
});

test('root 없이(CI 로그) 위치는 경로 안의 tests/·docs/부터 자르고, 상대 location은 root 기준으로 푼다', () => {
  const 로그 = ['not ok 5 - 회사 시험', "  location: '/home/runner/work/x/x/SYNK-appsscript/docs/마케팅/company/a.test.mjs:12:3'", '  ...'].join('\n');
  assert.equal(tap실패(로그).실패[0].위치, 'docs/마케팅/company/a.test.mjs:12');
  const 상대 = tap실패(["not ok 1 - 상대", "  location: 'tests/d.test.js:7:1'", '  ...'].join('\n'), { root });
  assert.equal(상대.실패[0].위치, 'tests/d.test.js:7', 'cwd가 아니라 root 기준으로 푼다');
});

test('다른 파일의 같은 이름은 따로 센다', () => {
  const 로그 = [
    'not ok 1 - 된다', `  location: '${위('tests/e.test.js', 1)}'`, '  ...',
    'not ok 2 - 된다', `  location: '${위('tests/f.test.js', 1)}'`, '  ...',
  ].join('\n');
  assert.deepEqual(tap실패(로그, { root }).실패.map((x) => x.파일), ['tests/e.test.js', 'tests/f.test.js']);
});

test('TODO·SKIP은 실패로 안 세고, 셈은 node의 # fail과 같게 센다(describe 빼고, t.test 부모는 넣고)', () => {
  const 글 = [
    'not ok 1 - 할 일 # TODO', '  ---', "  type: 'test'", '  ...',
    '# Subtest: 묶음', '    not ok 1 - 잎', '      ---', "      type: 'test'", "      failureType: 'testCodeFailure'", '      ...',
    'not ok 2 - 묶음', '  ---', "  type: 'suite'", "  failureType: 'subtestsFailed'", '  ...',
    '# Subtest: 부모 시험', '    not ok 1 - 자식', '      ---', "      type: 'test'", '      ...',
    'not ok 3 - 부모 시험', '  ---', "  type: 'test'", "  failureType: 'subtestsFailed'", '  ...',
    '# fail 3',
  ].join('\n');
  const r = tap실패(글, { root });
  assert.deepEqual(r.실패.map((x) => x.시험), ['묶음 › 잎', '부모 시험 › 자식']);
  assert.equal(r.셈, 3, '잎 둘 + test 부모 하나 — describe와 TODO는 안 센다');
  assert.equal(r.실패수, 3);
});

test('이름이 .test.js로 끝나는 보통 시험은 파일 이름으로 덮지 않는다 — 같은 파일의 두 실패가 둘 다 남는다', () => {
  const 글 = [
    '# Subtest: 고르기', '    not ok 1 - tests/a.test.js', '      ---', `      location: '${위('tests/관련.test.js', 5)}'`, '      ...',
    '    not ok 2 - tests/b.test.js', '      ---', `      location: '${위('tests/관련.test.js', 6)}'`, '      ...',
    'not ok 1 - 고르기', '  ---', "  type: 'suite'", "  failureType: 'subtestsFailed'", '  ...',
    'not ok 2 - tests/c.test.js', '  ---', `  location: '${위('tests/관련.test.js', 9)}'`, '  ...',
  ].join('\n');
  assert.deepEqual(tap실패(글, { root }).실패.map((x) => [x.시험, x.파일]), [
    ['고르기 › tests/a.test.js', 'tests/관련.test.js'], ['고르기 › tests/b.test.js', 'tests/관련.test.js'], ['tests/c.test.js', 'tests/관련.test.js'],
  ]);
});

test('요약 칸에 부모 경로 없이 다시 찍힌 잎·부모는 가짜 실패로 남기지 않는다', () => {
  const 글 = ['# Subtest: 묶음', '    # Subtest: 세부', '    not ok 1 - 세부', '      ---', "      location: 'tests/a.test.js:3:1'", '      ...',
    'not ok 1 - 묶음', '  ---', "  failureType: 'subtestsFailed'", '  ...', '# --- not ok ---', '    not ok 1 - 세부', 'not ok 1 - 묶음'].join('\n');
  assert.deepEqual(tap실패(글, { root }).실패.map((x) => x.시험), ['묶음 › 세부']);
});
