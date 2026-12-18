'use strict';

// 서버못본시험 — 일꾼 서버가 통과시킨 파일에서 서버가 정말로 못 본 시험만 이름으로 가린다. 임시 폴더에서 실제 node --test로 본다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { 이름무늬, 묶기, 건너뛴시험, 못나온무늬, 더있을수있나, 돈시험무늬, 빼고실을수있나, 볼것밖, 이름판밖, 다돈판, 셈맞음, 훅있나, tap초, 말없는시험 } = require('../tools/lib/서버못본시험.cjs');

function 폴더(t, 파일) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-못본-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  for (const [p, 글] of Object.entries(파일)) {
    fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
    fs.writeFileSync(path.join(root, p), 글);
  }
  return root;
}
function 돌기(root, 파일, 무늬 = [], 덧환경 = {}, 뺄 = []) {
  const env = { ...process.env, ...덧환경 }; delete env.NODE_TEST_CONTEXT;
  return spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...무늬.map((x) => `--test-name-pattern=${x}`), ...뺄.map((x) => `--test-skip-pattern=${x}`), 파일],
    { cwd: root, env, encoding: 'utf8' });
}
const 머리 = "const { test, describe, it } = require('node:test'); const assert = require('node:assert/strict');\n";

test('건너뛴시험 — 서버 TAP에서 건너뛴 시험의 이름을 묶음과 속 시험까지 짚고, 그 이름으로 돌리면 그 시험만 나오며, 이 PC에서도 건너뛴 이름은 속 시험이 건너뛴 바깥 시험까지 나오지 않은 것으로 본다(GA1 · 2차 카본 A1 · GPT GA2)', (t) => {
  const root = 폴더(t, { '가.test.js': `${머리}
test('그냥 통과', () => {});
test.skip('건너뜀 #1 (a+b)', () => {});
test('속에서 건너뜀', async (t) => { await t.test('속', (s) => s.skip('까닭')); });
test('속은 서버에서만 건너뜀', async (t) => { await t.test('속2', { skip: process.env.SYNK_가짜서버 ? '서버' : false }, () => {}); });
describe('묶음', () => { it('됨', () => {}); it('안 됨', { skip: '크롬이 없다' }, () => {}); });
test('할 일', { todo: true }, () => {});
test('서버에서만 건너뜀', { skip: process.env.SYNK_가짜서버 ? '서버' : false }, () => {});
` });
  const 처음 = 돌기(root, '가.test.js', [], { SYNK_가짜서버: '1' });
  assert.equal(처음.status, 0, 처음.stdout + 처음.stderr);
  const 못본 = 건너뛴시험(처음.stdout);
  assert.deepEqual(못본, { 무늬: ['/^건너뜀 #1 \\(a\\+b\\)$/', '/^묶음 안 됨$/', '/^서버에서만 건너뜀$/', '/^속에서 건너뜀$/', '/^속은 서버에서만 건너뜀$/'] });
  const 다시 = 돌기(root, '가.test.js', 못본.무늬);
  // 이 PC에서 정말로 돈 이름(서버에서만 건너뜀 · 속 시험이 여기서는 돈 바깥 시험)은 나왔고, 여기서도 건너뛴 이름은 나오지 않은 것이다.
  // 속 시험이 여기서도 건너뛴 바깥 시험도 그렇다 — 바깥이 통과했다고 속 시험을 본 것이 아니다. 몰이는 그 파일을 통째로 다시 돈다
  // (앞 시험이 윈도우에서만 켜는 준비에 기대 건너뛰는 시험을 이름만 돌려 통과로 치지 않게)
  assert.deepEqual(못나온무늬(못본.무늬, 다시.stdout), ['/^건너뜀 #1 \\(a\\+b\\)$/', '/^묶음 안 됨$/', '/^속에서 건너뜀$/']);
  assert.match(다시.stdout, /^ok \d+ - 서버에서만 건너뜀$/m);
  assert.match(다시.stdout, /^ok \d+ - 속은 서버에서만 건너뜀$/m);
  assert.doesNotMatch(다시.stdout, /그냥 통과|ok \d+ - 됨|할 일/, '고른 이름 밖의 시험은 돌지 않는다');
  // node --test는 맞는 이름이 없어도 종료 0에 통과로 끝난다 — 그래서 이름이 나왔는지 본다
  const 없는이름 = 돌기(root, '가.test.js', ['/^옛 이름$/']);
  assert.equal(없는이름.status, 0);
  assert.deepEqual(못나온무늬(['/^옛 이름$/'], 없는이름.stdout), ['/^옛 이름$/']);

  assert.equal(건너뛴시험('TAP version 13\nok 1 - 가\n1..1\n# tests 1\n# skipped 0\n'), null);
  assert.equal(건너뛴시험(null), null);
  assert.ok(건너뛴시험(처음.stdout.replace(/^# skipped 5$/m, '# skipped 6')).전체, '요약보다 적게 찾았으면 파일 전체다');
  assert.equal(tap초('# duration_ms 23600.5\n'), 23.6005);
  assert.equal(tap초('ok 1 - 가\n'), null);
});

test('돈시험무늬 — 서버에서 몸이 돈 시험만 빼고 돌면 윈도우에서만 등록하는 시험(맨 위 갈래 · 묶음 안 갈래)과 서버에서 건너뛰거나 할 일로 남은 시험만 돌고, 속 시험은 바깥 시험과 함께 빠진다(12-17)', (t) => {
  // 서버(리눅스)와 이 PC(윈도우)를 표식 하나로 가른다 — 어느 운영체제에서 돌든 두 판을 실제 Node로 돈다.
  // 표식 이름이 「윈도우판」인 까닭: conditional-qa.test.cjs의 정적 훑기는 줄머리의 test( 줄에 「!윈도우」가 있으면 이 파일의 맨 위
  // 윈도우 전용 시험으로 읽어 등록을 요구한다(12-17 push에서 걸림). 아래 줄은 고정물 글이라 이 파일의 시험이 아니다
  const root = 폴더(t, { '가.test.js': `${머리}const 남김 = (x) => require('node:fs').appendFileSync(process.env.SYNK_남김, x + '\\n');
const 윈도우판 = process.env.SYNK_윈도우인척 === '1';
test('양쪽', () => 남김('양쪽'));
if (윈도우판) test('맨 위 윈도우만', () => 남김('맨 위 윈도우만'));
describe('묶음', () => {
  it('안쪽', () => 남김('묶음 안쪽'));
  if (윈도우판) it('안쪽 윈도우만', () => 남김('묶음 안쪽 윈도우만'));
});
test('바깥 (a+b)|*', async (t) => { 남김('바깥'); await t.test('속', () => 남김('속')); });
test('속이 건너뜀', async (t) => { 남김('속이 건너뜀'); await t.test('속2', { skip: !윈도우판 }, () => 남김('속2')); });
test('서버에서 건너뜀', { skip: !윈도우판 }, () => 남김('서버에서 건너뜀'));
test('할 일', { todo: !윈도우판 }, () => 남김('할 일'));
` });
  const 남김 = path.join(root, '남김');
  const 판 = (윈도우, 뺄 = []) => {
    fs.rmSync(남김, { force: true });
    const r = 돌기(root, '가.test.js', [], { SYNK_남김: 남김, SYNK_윈도우인척: 윈도우 ? '1' : '0' }, 뺄);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    return { tap: r.stdout, 돈것: fs.readFileSync(남김, 'utf8').trim().split('\n').sort() };
  };
  const 서버 = 판(false), 뺄 = 돈시험무늬(서버.tap);
  assert.equal(뺄, '/^(?:묶음 안쪽|바깥 \\(a\\+b\\)\\|\\*|양쪽)$/', '묶음만 거친 첫 시험의 이름을 조상까지 이어 빼고, 건너뛰거나 할 일로 남은 줄기는 남긴다');
  const 여기 = 판(true, [뺄]);
  assert.deepEqual(여기.돈것, ['맨 위 윈도우만', '묶음 안쪽 윈도우만', '서버에서 건너뜀', '속2', '속이 건너뜀', '할 일'].sort());
  assert.deepEqual(못나온무늬(건너뛴시험(서버.tap).무늬, 여기.tap), [], '서버에서 건너뛴 이름은 이 PC에서 나온다');

  // Node는 무늬를 제 이름에도 맞춘다 — 서버가 돈 맨 위 「B」를 빼면 같은 이름의 묶음과 그 안의 다른 이름, 건너뛴 「S B」, 덜 돈 시험의 속 시험 「B」까지 빠진다.
  // 묶음 「저장」 안에서 윈도우에서만 등록하는 「기본」은 맨 위 「저장 기본」과 온이름이 같고, 통째로 건너뛴 묶음은 속 시험 이름이 TAP에 없다.
  // 이름이 겹칠 수 있으면 파일 전체다
  const 겹침 = 폴더(t, {
    '묶음.test.js': `${머리}test('B', () => {});\ndescribe('B', () => { it('E', () => {}); });\n`,
    '건너뜀.test.js': `${머리}test('B', () => {});\ndescribe('S', () => { it('B', { skip: true }, () => {}); it('C', () => {}); });\n`,
    '속시험.test.js': `${머리}test('B', () => {});\ntest('바깥', async (t) => { await t.test('B', () => {}); await t.test('속', { skip: true }, () => {}); });\n`,
    '이은이름.test.js': `${머리}test('저장 기본', () => {});\ndescribe('저장', () => { it('다른', () => {}); });\n`,
    '묶음째.test.js': `${머리}test('B', () => {});\ndescribe('S', { skip: true }, () => { it('B', () => {}); });\n`,
    '안겹침.test.js': `${머리}test('저장', () => {});\ntest('저장 기본', () => {});\ndescribe('저장소', () => { it('기본', () => {}); });\n`,
    '다건너뜀.test.js': `${머리}test.skip('가', () => {});\n`,
    // 찾는 판은 서버가 건너뛴 이름도 뺀다 — 건너뛴 맨 위 「저장 확인」은 묶음 「저장」 안의 윈도우 전용 「확인」과 온이름이 같고, 건너뛴 「저장」은
    // 묶음 「저장」을 통째로 뺀다(2회차 GPT GA2 · GA5). 빈칸 앞까지 같지 않은 「저장소」는 겹치지 않는다
    '건너뛴이은이름.test.js': `${머리}test('준비', () => {});\ndescribe('저장', () => { it('읽기', () => {}); });\ntest('저장 확인', { skip: true }, () => {});\n`,
    '건너뛴묶음이름.test.js': `${머리}test('준비', () => {});\ntest('저장', { skip: true }, () => {});\ndescribe('저장', () => { it('읽기', () => {}); });\n`,
    '건너뜀안겹침.test.js': `${머리}test('준비', () => {});\ndescribe('저장소', () => { it('읽기', () => {}); });\ntest('저장 확인', { skip: true }, () => {});\n`,
  });
  for (const 파일 of ['묶음.test.js', '건너뜀.test.js', '속시험.test.js', '이은이름.test.js', '묶음째.test.js', '건너뛴이은이름.test.js', '건너뛴묶음이름.test.js']) {
    assert.equal(돈시험무늬(돌기(겹침, 파일).stdout), null, 파일);
  }
  assert.equal(돈시험무늬(돌기(겹침, '건너뜀안겹침.test.js').stdout), '/^(?:저장소 읽기|준비)$/');
  assert.equal(돈시험무늬(돌기(겹침, '안겹침.test.js').stdout), '/^(?:저장|저장 기본|저장소 기본)$/');
  assert.equal(돈시험무늬(돌기(겹침, '다건너뜀.test.js').stdout), '', '뺄 것이 없다');
  // 명령줄에 못 싣는 이름과 한도를 넘는 무늬는 파일 전체다
  assert.equal(돈시험무늬('TAP version 13\nok 1 - 가\u0001나\n1..1\n# tests 1\n# suites 0\n'), null);
  const 많음 = Array.from({ length: 700 }, (_, i) => `ok ${i + 1} - ${'긴이름'.repeat(10)} ${i}`).join('\n');
  assert.equal(돈시험무늬(`TAP version 13\n${많음}\n1..700\n# tests 700\n# suites 0\n`), null);
  assert.equal(돈시험무늬(`TAP version 13\n${많음.split('\n').slice(0, 300).join('\n')}\n1..300\n# tests 300\n# suites 0\n`).length < 24000, true);
});

test('더있을수있나 — 파일 전체로 짚혔거나, 짚힌 이름이 실행 중에 정해지거나 서버에서 끝까지 돌지 않았으면 서버 TAP에 흔적이 없는 시험이 더 있을 수 있다(12-17 · GPT GA3 · 카본 A1)', (t) => {
  const root = 폴더(t, { '가.test.js': `${머리}
test('포트 1번', () => {});
test('a.*b', () => {});
test('건너뜀', { skip: true }, () => {});
test('할 일', { todo: true }, () => { throw Error('앞에서 깨져도 종료 0이다'); });
` });
  const r = 돌기(root, '가.test.js'), 글 = r.stdout;
  assert.equal(r.status, 0, 글 + r.stderr);
  const 더 = (...무늬) => 더있을수있나({ 무늬 }, 글, 건너뛴시험(글));
  assert.equal(더있을수있나({ 전체: '시험 밖 문장이 환경에 닿는다' }, 글, 건너뛴시험(글)), true);
  assert.deepEqual([더('/^포트 1번$/', 이름무늬(['a.*b'])), 더('/^건너뜀$/')], [false, false], '서버에서 끝까지 돌았거나, 건너뛰어 이미 이름으로 도는 시험이다');
  assert.deepEqual([더(이름무늬([['포트 ', '번']])), 더('/^윈도우에서만 등록$/'), 더('/^할 일$/')], [true, true, true]);
  assert.deepEqual(못나온무늬(['/^포트 1번$/', '/^할 일$/'], 글), ['/^할 일$/'], '할 일로 남은 시험은 이름이 나왔어도 본 것이 아니다');
});

test('볼것밖 — 빼고 돈 판에 볼 이름 밖의 시험이 하나라도 나왔는지 본다: 이 PC에서도 건너뛴 시험은 나온 것이고, 시험이 모두 빠져 파일 이름만 남은 판은 아니다(12-17 · GPT GA1)', (t) => {
  const root = 폴더(t, { '가.test.js': `${머리}
const 판 = process.env.SYNK_판;
test('서버가 봄', () => {});
if (판 === '볼') test('볼 것', () => {});
if (판 === '숨음') describe('묶음', () => { it('숨은 시험', () => {}); });
if (판 === '건너뜀') test('숨은 시험', (t) => t.skip('앞 시험이 남긴 준비가 없다'));
if (판 === '파일이름묶음') describe('묶음', () => { it('가.test.js', (t) => t.skip('앞 시험이 남긴 준비가 없다')); });
if (판 === '파일이름맨위') test('가.test.js', (t) => t.skip('앞 시험이 남긴 준비가 없다'));
` });
  const 밖 = (판, ...볼) => {
    const r = 돌기(root, '가.test.js', [], { SYNK_판: 판 }, ['/^(?:서버가 봄)$/']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    return 볼것밖(볼, r.stdout, '가.test.js');
  };
  assert.deepEqual([밖('없음'), 밖('볼', '/^볼 것$/')], [false, false]);
  assert.deepEqual([밖('볼'), 밖('숨음', '/^볼 것$/'), 밖('건너뜀')], [true, true, true]);
  // 이름이 파일 경로와 같은 실제 시험은 Node가 적는 파일 이름 줄이 아니다 — 묶음 안에 있거나, 맨 위 하나뿐이어도 파일이 낸 계획 1..0이 없다(2회차 GPT GA1 · GA4)
  assert.deepEqual([밖('파일이름묶음'), 밖('파일이름맨위')], [true, true]);
});

test('다돈판 — 이름으로 돈 판에 다시 건너뛰거나 할 일로 남거나 깨진 마디가 하나라도 있으면 다 본 판이 아니다(2회차 GPT GA2 · GA5)', () => {
  const 판 = (...줄) => ['TAP version 13', ...줄, `1..${줄.length}`, `# tests ${줄.length}`, '# suites 0', ''].join('\n');
  assert.equal(다돈판(판('ok 1 - 저장 확인', 'ok 2 - 준비')), true);
  for (const 줄 of ['ok 2 - 확인 # SKIP 준비 없음', 'ok 2 - 확인 # TODO 할 일', 'not ok 2 - 확인', 'ok 2 - 확인 # EXPECTED FAILURE', 'ok 2 - 확인 # SKIP 준비\u2028없음']) {
    assert.equal(다돈판(판('ok 1 - 저장 확인', 줄)), false, 줄);
  }
  assert.equal(다돈판(판('ok 1 - 저장 확인').replace('# tests 1', '# tests 2')), false, '결과 줄을 다 읽지 못한 판은 다 본 판이 아니다');
});

test('셈맞음과 지시 — 요약의 tests와 suites의 합이 읽은 결과 줄 수와 같아야 다 읽은 판이고, 이름과 까닭의 U+2028에서 끊기지 않으며, 빈칸 뒤의 맨 #은 SKIP · TODO가 아니어도 지시다. 서버 TAP의 파일 이름 줄은 뺄 이름이 아니다(새 사슬 1회차 GPT GA2 · GA3 · GA4)', (t) => {
  assert.deepEqual(['TAP version 13\nok 1 - 가\n1..1\n', 'TAP version 13\nok 1 - 가\n1..1\n# tests 2\n# suites 0\n', 'TAP version 13\nok 1 - 가\n1..1\n# tests 1\n'].map((글) => 셈맞음(글)),
    [false, false, false], '요약이 없거나 수가 다르면 다 읽은 판이 아니다');
  assert.equal(셈맞음('TAP version 13\r\nok 1 - 가\r\n1..1\r\n# tests 1\r\n# suites 0\r\n'), true);
  // 다 읽지 못한 판은 찾는 판의 「시험이 안 나옴」으로도, 뺄 무늬의 바탕으로도 쓰지 않는다
  assert.equal(볼것밖([], 'TAP version 13\n1..0\n# Subtest: 가.test.js\nok 1 - 가.test.js\n1..1\n# tests 2\n# suites 0\n', '가.test.js'), true);
  assert.equal(볼것밖([], 'TAP version 13\n1..0\n# Subtest: 가.test.js\nok 1 - 가.test.js\n1..1\n# tests 1\n# suites 0\n', '가.test.js'), false);
  assert.deepEqual(['# tests 2', '# tests 1'].map((줄) => 돈시험무늬(`TAP version 13\nok 1 - 가\n1..1\n${줄}\n# suites 0\n`)), [null, '/^(?:가)$/']);
  const root = 폴더(t, {
    // 윈도우에서만 등록하는 시험이 준비가 없으면 까닭에 U+2028을 넣어 건너뛴다(GA3)
    'tests/줄나눔.test.js': `${머리}const 윈도우 = process.env.SYNK_윈도우인척 === '1';\ntest('서버가 봄', () => {});\ntest('줄\\u2028이름', () => {});\nif (윈도우) test('숨은', (t) => t.skip('준비\\u2028없음'));\n`,
    // 리눅스에서만 기대한 실패로 등록하는 「저장」과, 윈도우에서만 등록하는 이름 「저장 # EXPECTED FAILURE」(GA4)
    'tests/기대실패.test.js': `${머리}const 윈도우 = process.env.SYNK_윈도우인척 === '1';\ntest('서버가 봄', () => {});\n(윈도우 ? test : test.expectFailure)('저장', () => { if (!윈도우) throw new Error('리눅스에서만 기대한 실패'); });\nif (윈도우) test('저장 # EXPECTED FAILURE', () => {});\n`,
    // 서버에서는 시험을 하나도 등록하지 않는다 — Node가 파일 이름으로 통과 한 줄을 적는다(GA2)
    'tests/빈.test.js': `${머리}if (process.env.SYNK_윈도우인척 === '1') test('숨은', () => {});\n`,
  });
  const 판 = (파일, 윈도우, 뺄 = []) => {
    const r = 돌기(root, 파일, [], { SYNK_윈도우인척: 윈도우 ? '1' : '0' }, 뺄);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    return r.stdout;
  };
  const 줄나눔 = 판('tests/줄나눔.test.js', false);
  assert.equal(셈맞음(줄나눔), true, 줄나눔);
  assert.equal(돈시험무늬(줄나눔, 'tests/줄나눔.test.js'), '/^(?:서버가 봄|줄\u2028이름)$/');
  const 숨은판 = 판('tests/줄나눔.test.js', true, ['/^(?:서버가 봄|줄\u2028이름)$/']);
  assert.match(숨은판, /# SKIP 준비\u2028없음/);
  assert.equal(볼것밖([], 숨은판, 'tests/줄나눔.test.js'), true, '까닭에 U+2028이 든 건너뜀 줄도 나온 시험이다');
  assert.equal(다돈판(숨은판), false);
  const 기대 = 판('tests/기대실패.test.js', false);
  assert.match(기대, /^ok \d+ - 저장 # EXPECTED FAILURE$/m);
  assert.equal(돈시험무늬(기대, 'tests/기대실패.test.js'), '/^(?:서버가 봄)$/', '기대한 실패는 몸이 끝까지 돈 시험이 아니다 — 지시를 이름에 붙여 빼지 않는다');
  const 기대숨은 = 판('tests/기대실패.test.js', true, ['/^(?:서버가 봄)$/']);
  assert.equal(볼것밖([], 기대숨은, 'tests/기대실패.test.js'), true, 기대숨은);
  const 빈 = 판('tests/빈.test.js', false);
  assert.equal(셈맞음(빈), true, 빈);
  assert.equal(돈시험무늬(빈, 'tests/빈.test.js'), null, '파일 이름 줄은 서버에서 몸이 돈 시험이 아니다');
  const 다듬은 = 빈.replace(/^(# Subtest: |ok 1 - ).*빈\.test\.js$/gm, '$1tests/빈.test.js');
  assert.match(다듬은, /^ok 1 - tests\/빈\.test\.js$/m);
  assert.deepEqual([셈맞음(다듬은), 돈시험무늬(다듬은, 'tests/빈.test.js'), 돈시험무늬(다듬은, 'tests/딴.test.js')], [true, null, '/^(?:tests\\/빈\\.test\\.js)$/'],
    '서버가 저장소 기준으로 다듬은 이름도 그 파일 자리면 뺄 이름이 아니다');
});

test('이름판밖 — 찾는 판 뒤 이름 돌기에 건너뛴 그 시험 말고 다른 시험이 함께 나왔나: 제 이름이 볼 이름과 같은 윈도우 전용 묶음 안 시험이나 같은 온이름의 두 번째 시험이 나오면 참이다(새 사슬 1회차 카본 A3)', (t) => {
  const 묶음 = (윈도우만) => `${머리}const 윈도우 = process.env.SYNK_윈도우인척 === '1';\ntest('준비', () => {});\ntest('check', { skip: !윈도우 }, () => {});\n${윈도우만}\n`;
  const root = 폴더(t, {
    'tests/혼자.test.js': 묶음(''),
    'tests/묶음안.test.js': 묶음("if (윈도우) describe('win', () => { it('check', () => {}); });"),
    'tests/두번째.test.js': 묶음("if (윈도우) test('check', () => {});"),
    'tests/속시험.test.js': `${머리}const 윈도우 = process.env.SYNK_윈도우인척 === '1';\ntest('check', { skip: !윈도우 }, async (t) => { await t.test('속', () => {}); });\n`,
  });
  const 이름판 = (파일) => {
    const r = 돌기(root, 파일, ['/^check$/'], { SYNK_윈도우인척: '1' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    return r.stdout;
  };
  assert.deepEqual(['tests/혼자.test.js', 'tests/묶음안.test.js', 'tests/두번째.test.js', 'tests/속시험.test.js'].map((파일) => 이름판밖(['/^check$/'], 이름판(파일))),
    [false, true, true, false]);
  assert.equal(이름판밖(['/^check$/'], 'TAP version 13\nok 1 - check\n1..1\n'), true, '결과 줄을 다 읽지 못했으면 참이다');
});

test('훅있나 — node:test 훅을 가리키는 곳이 파일이나 그 파일이 상대 경로로 부르는 모듈에 있으면 찾는 판이 파일의 통과를 대신하지 못한다(12-17 3회차 GPT GA1 · GA2)', (t) => {
  const 꼴 = {
    // 걸리는 꼴 — 받기만 해도, 별명 · 셈 속성 · 갈래 별명 · 넘김 · 도우미 · 다시 내보내기 · 선언 없는 부름 · 못 읽음
    'a/이름받음.test.js': [true, "const { test, before } = require('node:test');\ntest('a', () => {});\n"],
    'a/별명.test.mjs': [true, "import { test, after as 뒤 } from 'node:test';\ntest('a', () => {});\n"],
    'a/속성.test.js': [true, "const test = require('node:test');\nif (process.platform === 'win32') test.before(() => {});\ntest('a', () => {});\n"],
    'a/셈속성.test.mjs': [true, "import * as nt from 'node:test';\nnt['afterEach'](() => {});\nnt.test('a', () => {});\n"],
    'a/동적.test.mjs': [true, "const nt = await import('node:test');\nnt.default.beforeEach(() => {});\n"],
    'a/약속.test.mjs': [true, "import('node:test').then(({ before }) => before(() => {}));\n"],
    'a/만든require.test.mjs': [true, "import { createRequire } from 'node:module';\nconst 부르기 = createRequire(import.meta.url);\n부르기('node:test').after(() => {});\n"],
    'a/겹친구조.test.js': [true, "const { test: { after } } = require('node:test');\n"],
    'a/갈래별명.test.js': [true, "const { test } = require('node:test');\nconst 시험 = process.env.X ? test : test.skip;\n시험.after(() => {});\n"],
    'a/나중대입.test.js': [true, "let 시험;\n시험 = require('node:test');\nfunction 걸기() { 시험.before(() => {}); }\n걸기();\n"],
    'a/인자대입.test.js': [true, "const { test } = require('node:test');\nfunction f(h) { h = require('node:test'); h.before(() => {}); }\nf();\ntest('x', () => {});\n"],
    'a/선언없는대입.test.js': [true, "g = require('node:test');\ng.after(() => {});\n"],
    'a/넘김.test.js': [true, "const { test } = require('node:test');\nrequire('./도우미/거는.js')(test);\n"],
    'a/도우미.test.js': [true, "const { test } = require('node:test');\nrequire('./도우미/훅.cjs').준비();\ntest('a', () => {});\n"],
    'a/다시내보냄.test.mjs': [true, "import { test } from 'node:test';\nimport { after } from './도우미/내보냄.mjs';\nafter(() => {});\ntest('a', () => {});\n"],
    'a/선언없음.test.js': [true, "const { test } = require('node:test');\nbefore(() => {});\ntest('a', () => {});\n"],
    'a/깨진글.test.js': [true, "const { test } = require('node:test');\ntest('a', () => {\n"],
    // 걸리지 않는 꼴 — 시험 맥락의 훅, 같은 이름의 지역 이름과 인자, node:test 밖의 mock
    'a/맥락.test.js': [false, "const { test, describe, mock } = require('node:test');\ndescribe('s', () => { test('a', (t) => { t.after(() => {}); t.beforeEach(() => {}); const before = 1, after = before; return after; }); });\ntest.skip('b', () => {});\nmock.method(Math, 'random');\n"],
    'a/가린이름.test.js': [false, "const { test } = require('node:test');\nconst 짓기 = (test) => ({ scripts: { test } });\ntest('a', () => { const before = () => 1; before(); 짓기('x'); });\n"],
    'a/없음.test.mjs': [false, "import test from 'node:test';\nimport './도우미/정리.mjs';\ntest('a', () => {});\n"],
  };
  const root = 폴더(t, {
    ...Object.fromEntries(Object.entries(꼴).map(([p, [, 글]]) => [p, 글])),
    'a/도우미/거는.js': "module.exports = (t) => t.before(() => {});\n",
    'a/도우미/훅.cjs': "const { before } = require('node:test');\nmodule.exports = { 준비: () => before(() => {}) };\n",
    'a/도우미/내보냄.mjs': "export { after } from 'node:test';\n",
    'a/도우미/정리.mjs': "process.on('exit', () => {});\n",
  });
  assert.deepEqual(Object.keys(꼴).map((p) => [p, 훅있나(root, p)]), Object.entries(꼴).map(([p, [기대]]) => [p, 기대]));
  assert.equal(훅있나(root, 'a/없는.test.js'), true, '못 읽으면 걸린 것으로 본다');
});

test('빼고실을수있나 — 찾는 판은 뺄 무늬와 서버가 건너뛴 이름 무늬를 한 명령줄에 싣는다: 둘의 합(따옴표와 \\는 둘로 센다)이 한도를 넘으면 처음부터 파일 전체다(12-17 Fable 설계 검토)', () => {
  const 뺄 = `/^(?:${'가'.repeat(23000)})$/`;
  assert.equal(빼고실을수있나(뺄), true);
  assert.equal(빼고실을수있나(뺄, ['/^나$/']), true);
  assert.equal(빼고실을수있나(뺄, [`/^${'나'.repeat(1000)}$/`]), false);
  assert.equal(빼고실을수있나(`/^(?:${'\\\\'.repeat(11999)})$/`), false, '탈출 글자는 둘로 센다');
});

test('이름무늬 · 묶기 — 이름으로 쓸 수 없거나 너무 많으면 파일 전체다', () => {
  assert.equal(이름무늬(['묶음', '시험 (1/2)']), '/^묶음 시험 \\(1\\/2\\)$/');
  assert.equal(이름무늬([['포트 ', '번']]), '/^포트 .*번$/', '이름 가운데가 실행 중에 정해지면 그 자리만 넓힌다');
  for (const 길 of [[], [null], [''], [['', '']], ['줄\n바꿈']]) assert.equal(이름무늬(길), null, JSON.stringify(길));
  assert.deepEqual(묶기(['/^나$/', '/^가$/', '/^나$/'], '까닭'), { 무늬: ['/^가$/', '/^나$/'] });
  assert.match(묶기(['/^가$/', null], '까닭').전체, /이름으로 못 짚음/);
  assert.match(묶기(Array.from({ length: 61 }, (_, i) => `/^${i}$/`), '까닭').전체, /시험 61개/);
});

test('말없는시험 — 리눅스에서 말없이 지나간 확인이 든 시험만 이름으로 짚는다', (t) => {
  const root = 폴더(t, {
    'tests/갈래.test.js': `${머리}const fs = require('node:fs'); const win = process.platform === 'win32';
test('윈도우에서만 확인', () => { if (win) assert.ok(1); });
test('리눅스면 말없이 돌아간다', () => { if (!win) return; assert.ok(1); });
test('기대가 갈린다', () => { assert.match('a', win ? /a/ : /a|b/); });
test('윈도우에서만 느는 목록', () => { const 길 = ['a']; if (win) 길.push('b'); for (const p of 길) assert.ok(p); });
test('늘 같은 확인', () => { assert.ok(1); });
test('준비만 갈린다', () => { const 종류 = win ? 'junction' : 'dir'; fs.existsSync(종류); assert.ok(1); });
test('건너뛴다고 말한다', (t) => { if (!win) return t.skip('윈도우에서만'); assert.ok(1); });
if (win) test('윈도우에서만 등록', () => { assert.ok(1); });
`,
    'tests/준비물.test.js': `${머리}const fs = require('node:fs');
const 크롬 = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
test('크롬이 없으면 말없이 지난다', () => { if (!fs.existsSync(크롬)) return; assert.ok(1); });
test('크롬과 무관', () => { assert.ok(1); });
`,
    'tests/lib/도우미.js': "const assert = require('node:assert/strict');\nexports.윈도우확인 = () => { if (process.platform === 'win32') assert.ok(1); };\n",
    'tests/도우미씀.test.js': `${머리}const 도우미 = require('./lib/도우미.js');
test('도우미를 부른다', () => { 도우미.윈도우확인(); });
test('도우미를 안 부른다', () => { assert.ok(1); });
`,
    'tests/묶음.test.js': `${머리}describe('묶음', () => {
  it('속 (윈도우)', () => { if (process.platform === 'win32') assert.ok(1); });
  it('속 보통', () => { assert.ok(1); });
});
for (const 쪽 of ['가', '나']) test(\`\${쪽} 쪽\`, () => { if (process.platform === 'win32') assert.ok(쪽); });
`,
    'tests/모르는이름.test.js': `${머리}const 이름 = String(Date.now()); test(이름, () => { if (process.platform === 'win32') assert.ok(1); });\n`,
    'tests/깨진글.test.js': 'process.platform; const = 1;\n',
    'tests/무관.test.js': `${머리}test('무관', () => { assert.ok(1); });\n`,
  });
  const 시험 = fs.readdirSync(path.join(root, 'tests')).filter((x) => x.endsWith('.test.js')).map((x) => `tests/${x}`);
  const r = 말없는시험(root, 시험, { 바닥: false }); // ②만 — ③ 바닥은 맨 아래 시험이 본다
  const 갈래 = ['/^기대가 갈린다$/', '/^리눅스면 말없이 돌아간다$/', '/^윈도우에서만 느는 목록$/', '/^윈도우에서만 등록$/', '/^윈도우에서만 확인$/'];
  assert.deepEqual(r['tests/갈래.test.js'], { 무늬: 갈래 }, 't.skip으로 멈춘 시험은 TAP의 SKIP이 짚는다');
  assert.deepEqual(r['tests/준비물.test.js'], { 무늬: ['/^크롬이 없으면 말없이 지난다$/'] });
  assert.deepEqual(r['tests/도우미씀.test.js'], { 무늬: ['/^도우미를 부른다$/'] }, '도우미 속 갈래는 그것을 부르는 시험에 매긴다');
  assert.deepEqual(r['tests/묶음.test.js'], { 무늬: ['/^.* 쪽$/', '/^묶음 속 \\(윈도우\\)$/'] });
  assert.match(r['tests/모르는이름.test.js'].전체, /이름으로 못 짚음/);
  assert.match(r['tests/깨진글.test.js'].전체, /구문을 못 읽음/);
  assert.equal(r['tests/무관.test.js'], undefined);
  // 짚은 이름으로 실제로 돌면 그 시험들이 나온다 — 윈도우에서만 등록하는 시험은 리눅스에 없다
  const 돈것 = 돌기(root, 'tests/갈래.test.js', 갈래);
  assert.equal(돈것.status, 0, 돈것.stdout + 돈것.stderr);
  assert.deepEqual(못나온무늬(갈래, 돈것.stdout), process.platform === 'win32' ? [] : ['/^윈도우에서만 등록$/']);
  assert.doesNotMatch(돈것.stdout, /늘 같은 확인|준비만 갈린다/);
});

test('말없는시험 — 1차 검수에서 놓친 꼴도 짚는다(GA5 · GA6 · CA2 · GA7 · GA8 · GA9 · GA10)', (t) => {
  const root = 폴더(t, {
    // GA5 — 앞선 걸러내기가 놓치던 낱말만 든 글
    'tests/종류.test.js': `${머리}const os = require('node:os');
test('운영체제 종류', () => { if (os.type() === 'Windows_NT') assert.ok(1); });
`,
    'tests/구분자.test.js': `${머리}const path = require('node:path');
test('경로 목록 구분자', () => { if (path.delimiter === ';') assert.ok(1); });
`,
    'tests/프로그램데이터.test.js': `${머리}
test('공용 프로그램 자료', () => { if (!process.env.ProgramData) return; assert.ok(1); });
`,
    // GA6 — 불러온 process
    'tests/불러온프로세스.test.mjs': `import process from 'node:process'; import { test } from 'node:test'; import assert from 'node:assert/strict';
test('불러온 process', () => { if (process.platform === 'win32') assert.ok(1); });
test('불러온 process와 무관', () => { assert.ok(1); });
`,
    // CA2 — 꺼낸 이름
    'tests/꺼냄.test.js': `${머리}const { sep } = require('node:path'); const { EOL } = require('node:os'); const { APPDATA } = process.env; const { platform } = process;
test('꺼낸 sep', () => { if (sep === '\\\\') assert.ok(1); });
test('꺼낸 EOL', () => { if (EOL === '\\r\\n') assert.ok(1); });
test('꺼낸 APPDATA', () => { if (!APPDATA) return; assert.ok(1); });
test('꺼낸 platform', () => { if (platform === 'win32') assert.ok(1); });
test('꺼냈지만 무관', () => { assert.ok(1); });
`,
    // GA7 — 불러온 자리에서 바로 부른 등록, 어느 시험에도 매기지 못한 확인 함수
    'tests/바로등록.test.js': `const assert = require('node:assert/strict');
require('node:test')('바로 부른 등록', () => { if (process.platform === 'win32') assert.ok(1); });
require('node:test')('바로 부른 무관', () => { assert.ok(1); });
`,
    'tests/감싼등록.test.js': `const assert = require('node:assert/strict'); const 시험 = require('node:test');
const 등록 = (이름, 몸) => 시험.test(이름, 몸);
function 윈도우확인() { if (process.platform === 'win32') assert.ok(1); }
등록('감싼 등록', () => 윈도우확인());
`,
    // GA8 — 도우미가 도우미를 부르는 사슬
    'tests/lib/윈도우.js': "const assert = require('node:assert/strict');\nexports.확인 = () => { if (process.platform === 'win32') assert.ok(1); };\n",
    'tests/lib/감싼도우미.js': "const 윈도우 = require('./윈도우.js');\nexports.감싼확인 = () => 윈도우.확인();\n",
    'tests/사슬.test.js': `${머리}const 감싼 = require('./lib/감싼도우미.js');
test('사슬로 부른다', () => { 감싼.감싼확인(); });
test('사슬과 무관', () => { assert.ok(1); });
`,
    // GA9 — 리눅스는 먼저 나가고 뒤의 throw가 확인이다
    'tests/먼저나감.test.js': `${머리}const 설정 = { ok: true };
test('먼저 나간 뒤 던진다', () => { if (process.platform !== 'win32') return; if (!설정.ok) throw new Error('설정'); });
test('나가지 않고 던진다', () => { if (!설정.ok) throw new Error('설정'); });
`,
    // GA10 — 리눅스 값이 정해진 환경 값을 그대로 기대에 넣었다
    'tests/기대값.test.js': `${머리}const path = require('node:path'); const win = process.platform === 'win32';
test('윈도우 여부를 기대로', () => { assert.equal(path.isAbsolute('C:/a'), win); });
test('구분자를 기대로', () => { assert.equal(['a', 'b'].join(path.sep), \`a\${path.sep}b\`); });
test('기대가 늘 같다', () => { assert.equal(['a', 'b'].join('/'), 'a/b'); });
`,
  });
  const 시험 = ['tests/종류.test.js', 'tests/구분자.test.js', 'tests/프로그램데이터.test.js', 'tests/불러온프로세스.test.mjs', 'tests/꺼냄.test.js',
    'tests/바로등록.test.js', 'tests/감싼등록.test.js', 'tests/사슬.test.js', 'tests/먼저나감.test.js', 'tests/기대값.test.js'];
  const r = 말없는시험(root, 시험, { 바닥: false }); // ②만 — ③ 바닥은 맨 아래 시험이 본다
  assert.deepEqual(r['tests/종류.test.js'], { 무늬: ['/^운영체제 종류$/'] });
  assert.deepEqual(r['tests/구분자.test.js'], { 무늬: ['/^경로 목록 구분자$/'] });
  assert.deepEqual(r['tests/프로그램데이터.test.js'], { 무늬: ['/^공용 프로그램 자료$/'] });
  assert.deepEqual(r['tests/불러온프로세스.test.mjs'], { 무늬: ['/^불러온 process$/'] });
  assert.deepEqual(r['tests/꺼냄.test.js'], { 무늬: ['/^꺼낸 APPDATA$/', '/^꺼낸 EOL$/', '/^꺼낸 platform$/', '/^꺼낸 sep$/'] });
  assert.deepEqual(r['tests/바로등록.test.js'], { 무늬: ['/^바로 부른 등록$/'] });
  assert.match(r['tests/감싼등록.test.js']?.전체 || '', /어느 시험에도 매기지 못한 확인 함수/, JSON.stringify(r['tests/감싼등록.test.js']));
  assert.deepEqual(r['tests/사슬.test.js'], { 무늬: ['/^사슬로 부른다$/'] }, '도우미가 부르는 도우미의 갈래도 그것을 부르는 시험에 매긴다');
  assert.deepEqual(r['tests/먼저나감.test.js'], { 무늬: ['/^먼저 나간 뒤 던진다$/'] });
  assert.deepEqual(r['tests/기대값.test.js'], { 무늬: ['/^구분자를 기대로$/', '/^윈도우 여부를 기대로$/'] });
});

test('말없는시험 — 2차 검수에서 놓친 꼴도 짚고, catch가 받아 넘기는 throw는 짚지 않는다(GPT 2차 GA3 · GA4 · GA5 · GA6 · GA8)', (t) => {
  const root = 폴더(t, {
    // GA3 — 값을 모르는 환경 갈래 안에서 바로 던진다. 시험 안에서도, 시험이 부르는 도우미 안에서도
    'tests/갈래던짐.test.js': `${머리}const 설정 = { ok: true };
test('모르는 환경 갈래 안에서 던진다', () => { if (!설정.ok) { if (process.env.APPDATA) throw new Error('설정'); } });
test('갈래 없이 던진다', () => { if (!설정.ok) throw new Error('설정'); });
`,
    'tests/lib/던지는도우미.js': "exports.확인 = (설정) => { if (process.env.LOCALAPPDATA && !설정.ok) throw new Error('설정'); };\n",
    'tests/던지는도우미씀.test.js': `${머리}const 도우미 = require('./lib/던지는도우미.js');
test('던지는 도우미를 부른다', () => { 도우미.확인({ ok: true }); });
test('던지는 도우미와 무관', () => { assert.ok(1); });
`,
    // GA4 · GA6 — let · var로 꺼내거나 이름에 담은 환경
    'tests/let꺼냄.test.js': `${머리}let { APPDATA } = process.env; var { sep } = require('node:path'); let e = process.env;
test('let으로 꺼낸 APPDATA', () => { if (!APPDATA) return; assert.ok(1); });
test('var로 꺼낸 sep', () => { if (sep === '\\\\') assert.ok(1); });
test('이름에 담은 env', () => { if (!e.LOCALAPPDATA) return; assert.ok(1); });
test('let과 무관', () => { let n = 0; for (let i = 0; i < 2; i++) n += i; assert.equal(n, 1); });
`,
    // 같은 값을 다른 꼴로 — 겹쳐 꺼낸 env, globalThis.process, 바로 부른 require의 EOL, 글틀 열쇠, 환경으로 길이가 갈리는 고리
    'tests/여러꼴.test.js': `${머리}const { env: { ProgramFiles } } = process; const 판 = globalThis.process.platform;
const 목록 = process.platform === 'win32' ? ['a'] : [];
test('겹쳐 꺼낸 ProgramFiles', () => { if (!ProgramFiles) return; assert.ok(1); });
test('globalThis의 platform', () => { if (판 === 'win32') assert.ok(1); });
test('바로 부른 os의 EOL', () => { if (require('node:os').EOL === '\\r\\n') assert.ok(1); });
test('글틀 열쇠', () => { if (process[\`platform\`] === 'win32') assert.ok(1); });
test('환경으로 길이가 갈리는 고리', () => { for (let i = 0; i < 목록.length; i++) assert.ok(목록[i]); });
test('여러꼴과 무관', () => { assert.ok(1); });
`,
    // catch가 받아 넘기는 try 안의 throw는 확인이 아니다(world 브라우저 시험의 playwright 찾기) — 다시 던지는 catch면 확인이다
    // 몸이 return으로 빠져나가는 try의 throw, 삼킨 throw로 건너뛰는 try 안의 확인은 짚는다(GPT 3차 GA2)
    'tests/삼킴.test.js': `${머리}let 길; try { 길 = require('node:os'); if (!process.env.SYNK_CHROME) throw Error('없음'); } catch { 길 = null; }
const 설정 = { ok: true };
test('받아 넘기는 throw', () => { try { if (process.env.APPDATA) throw new Error('넘김'); } catch {} assert.ok(1); });
test('다시 던지는 catch', () => { try { if (process.env.APPDATA) throw new Error('다시'); } catch (e) { throw e; } });
test('try에서 리눅스만 빠져나간다', () => { try { if (process.platform === 'win32') throw new Error('윈도우'); return; } catch {} assert.ok(설정.ok); });
test('삼킨 throw 뒤 try 안의 확인', () => { try { if (process.env.APPDATA) throw new Error('넘김'); assert.ok(설정.ok); } catch {} });
test('삼킴과 무관', () => { assert.ok(길 !== undefined); });
`,
    // GA5 · GA8 — 중간 도우미가 let으로 불러온 도우미를 부른다
    'tests/lib/let윈도우.js': "const assert = require('node:assert/strict');\nexports.확인 = () => { if (process.platform === 'win32') assert.ok(1); };\n",
    'tests/lib/let감싼.js': "let b = require('./let윈도우.js');\nexports.감싼확인 = () => b.확인();\n",
    'tests/let사슬.test.js': `${머리}let 감싼 = require('./lib/let감싼.js');
test('let 사슬로 부른다', () => { 감싼.감싼확인(); });
test('let 사슬과 무관', () => { assert.ok(1); });
`,
  });
  const 시험 = ['tests/갈래던짐.test.js', 'tests/던지는도우미씀.test.js', 'tests/let꺼냄.test.js', 'tests/여러꼴.test.js', 'tests/삼킴.test.js', 'tests/let사슬.test.js'];
  const r = 말없는시험(root, 시험, { 바닥: false }); // ②만 — ③ 바닥은 맨 아래 시험이 본다
  assert.deepEqual(r['tests/갈래던짐.test.js'], { 무늬: ['/^모르는 환경 갈래 안에서 던진다$/'] });
  assert.deepEqual(r['tests/던지는도우미씀.test.js'], { 무늬: ['/^던지는 도우미를 부른다$/'] });
  assert.deepEqual(r['tests/let꺼냄.test.js'], { 무늬: ['/^let으로 꺼낸 APPDATA$/', '/^var로 꺼낸 sep$/', '/^이름에 담은 env$/'] });
  assert.deepEqual(r['tests/여러꼴.test.js'], { 무늬: ['/^globalThis의 platform$/', '/^겹쳐 꺼낸 ProgramFiles$/', '/^글틀 열쇠$/', '/^바로 부른 os의 EOL$/', '/^환경으로 길이가 갈리는 고리$/'] });
  assert.deepEqual(r['tests/삼킴.test.js'], { 무늬: ['/^try에서 리눅스만 빠져나간다$/', '/^다시 던지는 catch$/', '/^삼킨 throw 뒤 try 안의 확인$/'] },
    '받아 넘기는 throw는 맨 위에서도 시험 안에서도 짚지 않는다');
  assert.deepEqual(r['tests/let사슬.test.js'], { 무늬: ['/^let 사슬로 부른다$/'] });
});

test('말없는시험 — ③ 바닥: 환경 낱말이 있는 파일에서 그 낱말이나 닿은 이름을 품은 시험은 꼴과 상관없이 이름으로 짚고, 가르지 못한 자리는 파일 전체다(12-16 Fable 설계 검토 안 D)', (t) => {
  const 앞 = `${머리}const { before } = require('node:test');\nconst 설정 = { ok: true };\n`;
  const root = 폴더(t, {
    // 세 회차 검수가 지어낸 꼴(let 구조 분해 · 갈래 안 throw · try가 삼키는 throw · 기대값 · 도우미 사슬) — 꼴은 가르지 않고 낱말이나 닿은 이름만 본다
    'tests/세회차.test.js': `${앞}const 윈도우 = process.platform === 'win32';
const { 확인 } = require('./lib/윈도우확인.js');
let { SYNK_CHROME: 경로 } = process.env;
test('let으로 꺼낸 이름', () => { if (!경로) return; assert.ok(경로.length > 0); });
test('갈래 안 throw', () => { if (!설정.ok) { if (process.platform === 'win32') throw new Error('x'); } });
test('try가 삼키는 throw', () => { try { if (process.platform === 'win32') throw new Error('w'); return; } catch {} assert.ok(설정.ok); });
test('기대값', () => { assert.equal(설정.ok, 윈도우 ? 설정.ok : true); });
test('도우미 사슬', () => { 확인(설정); });
test('평범', () => { assert.ok(1); });
describe('묶음', () => { test('속', () => { if (process.platform === 'win32') assert.ok(1); }); test('속 평범', () => {}); });
`,
    'tests/lib/윈도우확인.js': "exports.확인 = (x) => require('./더깊은.js').본다(x);\n",
    'tests/lib/더깊은.js': "exports.본다 = (x) => { if (process.platform === 'win32') require('node:assert').ok(x.ok); };\n",
    // 바뀔 수 있는 이름 — 한 시험이 윈도우에서만 바꾼 상태를 다른 시험이 확인한다
    'tests/바뀜.test.js': `${앞}const 목록 = [];
test('윈도우에서 채움', () => { if (process.platform === 'win32') 목록.push(1); });
test('목록 확인', () => { assert.ok(목록.length >= 0); });
test('무관', () => { assert.ok(1); });
`,
    'tests/맨위갈래.test.js': `${앞}if (process.platform === 'win32') { test('윈도우만', () => {}); }\ntest('평범', () => {});\n`,
    'tests/훅.test.js': `${앞}before(() => { if (process.platform === 'win32') 설정.ok = true; });\ntest('평범', () => { assert.ok(설정.ok); });\n`,
    'tests/외딴선언.test.js': `${앞}const 크롬 = process.env.SYNK_CHROME;\ntest('무관', () => { assert.ok(1); });\n`,
    'tests/이어붙인이름.test.js': `${앞}const 이름 = '가';\ntest('윈도우 ' + 이름, () => { if (process.platform === 'win32') assert.ok(1); });\n`,
    // 낱말이 없는 파일과 주석에만 있는 파일은 ③이 짚지 않는다. ②만 덤으로 보는 낱말(APPDATA)은 ②가 짚고, 합쳐도 줄지 않는다
    'tests/낱말없음.test.js': `${앞}test('평범', () => { assert.ok(1); });\n`,
    'tests/주석만.test.js': `// win32에서도 같다\n${앞}test('평범', () => { assert.ok(1); });\n`,
    'tests/둘만.test.js': `${앞}test('앱데이터', () => { if (process.env.APPDATA) assert.ok(설정.ok); });\ntest('평범', () => {});\n`,
  });
  const 시험 = ['세회차', '바뀜', '맨위갈래', '훅', '외딴선언', '이어붙인이름', '낱말없음', '주석만', '둘만'].map((x) => `tests/${x}.test.js`);
  const r = 말없는시험(root, 시험), 둘 = 말없는시험(root, 시험, { 바닥: false });
  const 세회차 = ['/^let으로 꺼낸 이름$/', '/^try가 삼키는 throw$/', '/^갈래 안 throw$/', '/^기대값$/', '/^도우미 사슬$/', '/^묶음 속$/'];
  assert.deepEqual(r['tests/세회차.test.js'], { 무늬: 세회차 });
  assert.equal(둘['tests/세회차.test.js'].무늬.includes('/^도우미 사슬$/'), false, '②가 놓친 도우미 사슬(바로 부르는 require)을 ③이 짚는다');
  assert.deepEqual(r['tests/바뀜.test.js'], { 무늬: ['/^목록 확인$/', '/^윈도우에서 채움$/'] });
  assert.match(r['tests/맨위갈래.test.js'].전체, /시험 밖 문장이 환경에 닿는다/, '②가 이름을 짚어도 한쪽이 전체면 전체다');
  assert.match(r['tests/훅.test.js'].전체, /시험 밖 문장이 환경에 닿는다\(before/);
  assert.match(r['tests/외딴선언.test.js'].전체, /어느 짚힌 시험에도 이어지지 않는다\(const 크롬/);
  assert.match(r['tests/이어붙인이름.test.js'].전체, /이름으로 못 짚음/);
  assert.equal(r['tests/낱말없음.test.js'], undefined);
  assert.equal(r['tests/주석만.test.js'], undefined);
  assert.deepEqual([r['tests/둘만.test.js'], 둘['tests/둘만.test.js']], [{ 무늬: ['/^앱데이터$/'] }, { 무늬: ['/^앱데이터$/'] }]);
  // 짚은 이름으로 실제로 돌면 그 시험들만 나온다(묶음 속 시험은 「묶음 속」으로)
  const 돈것 = 돌기(root, 'tests/세회차.test.js', 세회차);
  assert.equal(돈것.status, 0, 돈것.stdout + 돈것.stderr);
  assert.deepEqual(못나온무늬(세회차, 돈것.stdout), []);
  assert.doesNotMatch(돈것.stdout, /평범/);
});
