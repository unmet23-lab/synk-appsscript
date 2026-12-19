'use strict';

// CI 희소 체크아웃 검사(tools/lib/희소읽기.cjs · 관련시험.js 돌리기 · 일꾼 응답, 2026-12-07) — 임시 git 저장소와 지어낸 워크플로로 본다.
// 실제 저장소에서는 세 워크플로 파일과 조건부 등록부만 읽는다(줄 꼴이 바뀌면 검사가 말없이 못 보게 되므로 여기서 먼저 깨지게).
// 여기에는 판정 · 워크플로 해석 · 격리 설치 폴더를 둔다. 관련 시험을 실제로 돌리거나 push까지 가는 느린 시험은 12-10에 따로 나눴다(까닭과 나눈 자리는 tests/lib/희소읽기판.js 머리).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const 희소 = require('../tools/lib/희소읽기.cjs');
const 일꾼 = require('../tools/일꾼시험.js');
const { 희소단계들 } = require('../tools/ci읽기대조.cjs');

const { ROOT, 체크아웃, 문법덧, 저장소, 임시, 기록쓰기, 커밋하기, 직접시험, 문법시험, 읽어 } = require('./lib/희소읽기판.js');

test('CI에내려오나 — git이 워크플로의 sparse-checkout 그대로 가른다: 부정 줄 · 와일드카드 · 뒤에서 다시 넣는 예외 · 한글 · 공백 경로', (t) => {
  const root = 저장소(t, {});
  const yaml = 체크아웃(['/*', '!*.[wW][aA][sS][mM]', '!*.[pP][nN][gG]', '/keep/tray.png', '/그림 모음/**', '!/그림 모음/뺄/*.png']);
  const 판 = 희소.CI에내려오나({ root, 흐름글: yaml, 파일들: ['engine/src/data-worker.wasm', 'keep/tray.png', 'keep/other.png', 'src/app.js',
    'DEEP/X.WASM', '한글 폴더/그림 a.png', '그림 모음/깊은/곳/b.png', '그림 모음/뺄/c.png', '그림 모음/뺄/c.js', 'src/app.js'] });
  assert.deepEqual(Object.fromEntries(판), {
    'engine/src/data-worker.wasm': false, 'keep/tray.png': true, 'keep/other.png': false, 'src/app.js': true, 'DEEP/X.WASM': false,
    '한글 폴더/그림 a.png': false, '그림 모음/깊은/곳/b.png': true, '그림 모음/뺄/c.png': false, '그림 모음/뺄/c.js': true,
  });
  // 마지막에 맞는 줄이 이긴다 — 예외 줄을 빼는 줄보다 앞에 두면 다시 빠진다
  assert.deepEqual(Object.fromEntries(희소.CI에내려오나({ root, 흐름글: 체크아웃(['/*', '/keep/tray.png', '!*.png']), 파일들: ['keep/tray.png'] })), { 'keep/tray.png': false });
  // 대소문자는 CI(리눅스)처럼 가른다 — Windows 저장소의 core.ignoreCase=true를 따르면 예외 줄이 대문자 판까지 들여보낸다
  const 대소 = 희소.CI에내려오나({ root, 흐름글: 체크아웃(['/*', '!*.[pP][nN][gG]', '/keep/tray.png']), 파일들: ['keep/TRAY.PNG', 'keep/tray.png'] });
  assert.deepEqual(Object.fromEntries(대소), { 'keep/TRAY.PNG': false, 'keep/tray.png': true });
});

test('CI에내려오나 — 빈 희소 목록 · 희소 없는 체크아웃은 다 받는다 · 다른 저장소 체크아웃은 보지 않는다 · 저장소 체크아웃이 둘이면 던진다 · cone 모드를 읽는다', (t) => {
  const root = 저장소(t, {});
  const 파일들 = ['x.png', 'a/b.wasm'];
  const 다받나 = (yaml) => [...희소.CI에내려오나({ root, 흐름글: yaml, 파일들 }).values()];
  assert.deepEqual(다받나(체크아웃([])), [true, true], '빈 목록');
  assert.deepEqual(다받나('jobs:\n  a:\n    steps:\n      - uses: actions/checkout@v5\n'), [true, true], '희소 없음');
  const 남의 = 'jobs:\n  a:\n    steps:\n      - uses: actions/checkout@v5\n      - name: 남의 저장소\n        uses: actions/checkout@v5\n        with:\n          repository: o/r\n          sparse-checkout-cone-mode: false\n          sparse-checkout: |\n            /a.txt\n';
  assert.deepEqual(다받나(남의), [true, true], '다른 저장소의 목록은 이 저장소 기준이 아니다');
  assert.throws(() => 다받나(체크아웃(['/*']) + 체크아웃(['/*']).split('\n').slice(4).join('\n')), /sparse-checkout이 2개다/);
  assert.equal(희소단계들(체크아웃(['/*']))[0].원뿔, false);
  assert.equal(희소단계들(체크아웃(['/*'], { 원뿔끔: false }))[0].원뿔, true, 'actions/checkout 기본은 cone 모드다');
  const 뒤에 = '      - uses: actions/checkout@v5\n        with:\n          sparse-checkout: |\n            /*\n            !*.png\n          sparse-checkout-cone-mode: false\n      - run: echo\n          sparse-checkout-cone-mode: true\n';
  assert.deepEqual(희소단계들(뒤에), [{ 규칙: ['/*', '!*.png'], 원뿔: false }], '모드 줄이 목록 뒤에 있어도 그 단계 것만 센다');
});

test('흐름들 — 워크플로 글에서 그 시험을 도는지 읽는다(syntax-check node --test 줄 · wide-tests 묶음 줄 · conditional-qa 길과 등록부)', (t) => {
  const root = 저장소(t, { 'tools/conditional-qa/cases.json': JSON.stringify({ cases: [
    { file: 'experiences/a/b.test.cjs', route: 'windows' }, { file: 'tests/로컬.test.cjs', route: 'local' }, { file: 'tests/리눅스.test.cjs', route: 'linux' }] }) });
  const 흐름 = Object.fromEntries(희소.흐름들.map((x) => [x.이름, x]));
  const 문법 = 흐름['syntax-check'].시험(root, `      - run: node --test tests/git-storage-check.test.cjs\n${문법덧}`);
  assert.deepEqual(['tests/a.test.js', 'tests/git-storage-check.test.cjs', 'tests/a.test.mjs', 'tests/sub/a.test.js', 'experiences/tests/a.test.js'].map(문법), [true, true, false, false, false]);
  assert.throws(() => 흐름['syntax-check'].시험(root, 'run: echo\n'), /node --test/);
  const 넓은 = 흐름['wide-tests'].시험(root, '        bundle: [루트, experiences]\n');
  assert.deepEqual(['experiences/a/b.test.cjs', 'tests/a.test.mjs', 'tools/x.test.js', 'tests/a.test.js', 'experiences/node_modules/m/a.test.js'].map(넓은), [true, true, false, false, false]);
  assert.throws(() => 흐름['wide-tests'].시험(root, '        bundle: [없는묶음]\n'), /모르는 묶음/);
  const 조건부 = 흐름['conditional-qa'].시험(root, '          - os: windows-latest\n            route: windows\n          - os: ubuntu-24.04\n            route: linux\n');
  assert.deepEqual(['experiences/a/b.test.cjs', 'tests/리눅스.test.cjs', 'tests/로컬.test.cjs'].map(조건부), [true, true, false], 'local 길은 이 워크플로가 돌지 않는다');
  const 식꼴 = 흐름['conditional-qa'].시험(root, `        include: \${{ fromJSON(x && '[{"os":"windows-latest","route":"windows"},{"os":"ubuntu-24.04","route":"linux"}]' || '[]') }}\n`);
  assert.deepEqual(['experiences/a/b.test.cjs', 'tests/리눅스.test.cjs', 'tests/로컬.test.cjs'].map(식꼴), [true, true, false], '식 안의 JSON으로 적은 길도 읽는다');
  // 지금 저장소의 세 워크플로도 이 꼴로 읽힌다
  for (const x of 희소.흐름들) {
    const yaml = fs.readFileSync(path.join(ROOT, x.파일), 'utf8');
    assert.equal(typeof x.시험(ROOT, yaml), 'function', x.이름);
    assert.deepEqual(희소단계들(yaml).map((s) => s.원뿔), [false], x.이름);
  }
});

test('시험읽음 — 몰이가 띄운 시험과 그 자손의 읽기를 그 시험에 묶는다 · 폴더 나열 · 추적 밖(임시 · node_modules · .tmp)은 세지 않는다 · 새 파일은 더한다 · 되쓰인 pid · worker 스레드 · 모호한 부모', (t) => {
  const root = 저장소(t, { 'tests/a.test.js': '', 'tests/b.test.js': '', 'src/x.wasm': 'w', 'src/y.png': 'p', 'src/z.js': 'z', 'media/s.wav': 's', 'src/목록만.png': 'l' });
  const 폴더 = 임시(t), 절대 = (p) => path.join(root, p);
  const 빈 = { reads: [], spawns: [], cwd: root };
  기록쓰기(폴더, [
    { ...빈, pid: 1, ppid: 0, 시작: 0, 끝: 100, argv: ['node', 'tools/lib/관련시험몰이.cjs', '일.json'], reads: [[절대('src/y.png'), ['read']]] },
    { ...빈, pid: 10, ppid: 1, 시작: 1, 끝: 50, argv: ['node', 'tests/a.test.js'] },
    { ...빈, pid: 11, ppid: 10, 시작: 2, 끝: 49, argv: ['node', 절대('tests/a.test.js')],
      reads: [[절대('src/x.wasm'), ['read', 'open']], [절대('src/y.png'), ['dir']], [절대('src/목록만.png'), ['dir']], [절대('src/z.js'), ['read']], [절대('.tmp/임시.png'), ['read']],
        [절대('node_modules/m/a.wasm'), ['read']], [path.join(os.tmpdir(), 'x.png'), ['stat']], [절대('src/새.wasm'), ['exists']]],
      spawns: [{ command: 'ffprobe', args: ['media/s.wav'], cwd: root }] },
    { ...빈, pid: 12, ppid: 11, 시작: 3, 끝: 4, argv: ['node', 절대('tools/도구.js')], reads: [[절대('media/s.wav'), ['stat']]] },
    // pid 20이 다시 쓰였다 — 앞 것은 b 시험, 뒤 것은 a 시험의 자식이다. 21은 뒤 것이 살아 있을 때 시작했다.
    { ...빈, pid: 20, ppid: 30, 시작: 5, 끝: 6, argv: ['node', 'tests/b.test.js'] },
    { ...빈, pid: 20, ppid: 11, 시작: 7, 끝: 20, argv: ['node', '-e', ''] },
    { ...빈, pid: 21, ppid: 20, 시작: 8, 끝: 9, argv: ['node', 'x'], reads: [[절대('src/y.png'), ['read']]] },
    // worker 스레드는 같은 pid · 같은 부모로 기록을 따로 남긴다 — 둘 다 b 시험으로 이어지니 그 자식도 b다.
    { ...빈, pid: 40, ppid: 30, 시작: 10, 끝: 30, argv: ['node', 'tests/b.test.js'] },
    { ...빈, pid: 40, ppid: 30, 시작: 11, 끝: 29, argv: ['node', 'tests/b.test.js'], reads: [[절대('src/x.wasm'), ['read']]] },
    { ...빈, pid: 41, ppid: 40, 시작: 12, 끝: 13, argv: ['node', 'y'], reads: [[절대('media/s.wav'), ['read']]] },
    // 살아 있던 부모 후보 둘이 서로 다른 시험으로 이어지면 잇지 않는다(잘못 짚기보다 못 본다).
    { ...빈, pid: 50, ppid: 10, 시작: 14, 끝: 40, argv: ['node', 'p'] },
    { ...빈, pid: 50, ppid: 40, 시작: 14, 끝: 40, argv: ['node', 'q'] },
    { ...빈, pid: 51, ppid: 50, 시작: 15, 끝: 16, argv: ['node', 'r'], reads: [[절대('src/z.js'), ['read']], [절대('README.md'), ['read']]] },
  ]);
  fs.writeFileSync(path.join(폴더, '99-깨짐.json'), '{"pid":');
  const r = 희소.시험읽음({ root, 시험: ['tests/a.test.js', 'tests/b.test.js'], 폴더, 더할추적: ['src/새.wasm'] });
  assert.deepEqual(r.읽음, { 'tests/a.test.js': ['media/s.wav', 'src/x.wasm', 'src/y.png', 'src/z.js', 'src/새.wasm'], 'tests/b.test.js': ['media/s.wav', 'src/x.wasm'] });
  assert.equal(r.읽음['tests/a.test.js'].includes('src/목록만.png'), false, '폴더 나열(dir)만 한 추적 파일은 읽음이 아니다');
  assert.deepEqual(r.인자, { 'tests/a.test.js': ['media/s.wav'] });
  assert.deepEqual(r.본, ['tests/a.test.js', 'tests/b.test.js']);
  assert.deepEqual(희소.시험읽음({ root, 시험: ['tests/a.test.js'], 폴더: path.join(폴더, '없음') }), { 읽음: {}, 인자: {}, 본: [] });
});

test('희소판정 — 시험이 실제로 도는 워크플로만 기준이다 · 예외 줄의 파일과 희소가 빼지 않는 파일은 짚지 않는다 · 자식 명령 인자는 wide만 센다', (t) => {
  const 파일 = {
    '.github/workflows/syntax-check.yml': 체크아웃(['/*', '!*.[pP][nN][gG]', '!*.[mM][pP]3', '/keep/**'], { 덧: 문법덧 }),
    '.github/workflows/wide-tests.yml': 체크아웃(['/*', '!/docs/**/*.png'], { 덧: '    strategy:\n      matrix:\n        bundle: [루트, experiences]\n' }),
    '.github/workflows/conditional-qa.yml': 체크아웃(['/*', '!*.[wW][aA][sS][mM]', '/experiences/keep/ui/tray.png'], { 덧: '        include:\n          - os: windows-latest\n            route: windows\n' }),
    'tools/conditional-qa/cases.json': JSON.stringify({ cases: [{ file: 'experiences/e/tests/w.test.cjs', route: 'windows' }] }),
  };
  const root = 저장소(t, 파일);
  const 흐름글읽기 = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const 읽음 = {
    'tests/s.test.js': ['keep/a.png', 'pics/b.png', 'src/c.js'],
    'experiences/e/tests/w.test.cjs': ['docs/x/y.png', 'experiences/e/src/d.wasm', 'experiences/keep/ui/tray.png'],
  };
  const 인자 = { 'tests/s.test.js': ['pics/e.png'], 'experiences/e/tests/w.test.cjs': ['docs/x/z.png'] };
  const 판 = 희소.희소판정({ root, 읽음, 인자, 모름: ['experiences/e/tests/w2.test.cjs', 'tools/모름.test.js'], 흐름글읽기 });
  assert.deepEqual(판.걸림.map((x) => [x.흐름, x.흐름파일, x.시험, x.파일들]), [
    ['syntax-check', '.github/workflows/syntax-check.yml', 'tests/s.test.js', ['pics/b.png']],
    ['wide-tests', '.github/workflows/wide-tests.yml', 'experiences/e/tests/w.test.cjs', ['docs/x/y.png', 'docs/x/z.png']],
    ['conditional-qa', '.github/workflows/conditional-qa.yml', 'experiences/e/tests/w.test.cjs', ['experiences/e/src/d.wasm']],
  ]);
  assert.deepEqual(판.못봄.length, 1);
  assert.match(판.못봄[0], /^wide-tests: 일꾼 서버가 읽기 기록을 보내지 않아 시험 1개\(experiences\/e\/tests\/w2\.test\.cjs\)의 읽기를 못 봤다$/);
  assert.equal(희소.걸림글(판.걸림[2]), 'experiences/e/tests/w.test.cjs가 conditional-qa CI의 희소 체크아웃이 받지 않는 파일을 읽는다(experiences/e/src/d.wasm) — .github/workflows/conditional-qa.yml의 sparse-checkout 예외 줄에 더하거나 시험이 읽지 않게 하라');
  // 워크플로 파일이 없으면 그 워크플로는 없는 것이다. 꼴을 못 읽으면 막지 않고 못봄에 적는다.
  const 없음 = (rel) => { if (rel.includes('wide')) throw Object.assign(new Error('없음'), { code: 'ENOENT' }); return 흐름글읽기(rel); };
  assert.deepEqual(희소.희소판정({ root, 읽음, 인자, 흐름글읽기: 없음 }).걸림.map((x) => x.흐름), ['syntax-check', 'conditional-qa']);
  const 깨진 = (rel) => (rel.includes('wide') ? 'jobs: {}\n' : 흐름글읽기(rel));
  const 깨진판 = 희소.희소판정({ root, 읽음, 인자, 흐름글읽기: 깨진 });
  assert.deepEqual(깨진판.못봄, ['wide-tests: matrix bundle 줄을 못 찾았다']);
  assert.deepEqual(희소.희소판정({ root, 흐름글읽기 }), { 걸림: [], 못봄: [], 오래됨: [] }, '읽은 시험이 없으면 워크플로도 읽지 않는다');
});

test('시험.sh — 서버가 읽기 기록을 그 커밋의 시험읽음으로 묶고, 결과 싸기에 읽음을 실어 보낸다', (t) => {
  const 글 = fs.readFileSync(path.join(ROOT, 'tools', '일꾼', '시험.sh'), 'utf8').replace(/\r\n/g, '\n');
  const 묶기 = /timeout "\$rt" node -e '\n([\s\S]*?)\n  ' "\$s" "\$jd\/읽음\.json" "\$jd\/읽기"/.exec(글);
  const 싸기 = /finish\(\) \{[\s\S]*?node -e '\n([\s\S]*?)\n    ' "\$jd" "\$ntests" "\$d"/.exec(글);
  assert.ok(묶기 && 싸기, '시험.sh의 두 node 글을 찾는다');
  assert.match(글, /SYNK_READ_TRACE_DIR=\$jd\/읽기" "NODE_OPTIONS=\$\{NODE_OPTIONS:\+\$NODE_OPTIONS \}--require=\$s\/tools\/ci읽기기록\.cjs"/);
  // 서버 자리 = 이 저장소(그 커밋의 tools/lib/희소읽기.cjs를 쓴다). 기록 폴더에 시험 하나의 읽기를 지어 둔다.
  const 일 = 임시(t), 기록 = path.join(일, '읽기');
  fs.mkdirSync(기록);
  기록쓰기(기록, [{ pid: 7, ppid: 1, argv: ['node', 'tests/희소읽기.test.js'], cwd: ROOT,
    reads: [[path.join(ROOT, 'tools', 'ci읽기기록.cjs'), ['read']], [path.join(ROOT, 'src', '이번새것.wasm'), ['read']]], spawns: [] }]);
  assert.match(글, /NEW_JSON="\$\{NEW_JSON:-\[\]\}" timeout "\$rt" node -e '/, '묶는 node에 이번 push의 새 파일 목록을 넘긴다');
  const 묶어보기 = (NEW_JSON) => {
    const p = spawnSync(process.execPath, ['-e', 묶기[1], ROOT, path.join(일, '읽음.json'), 기록],
      { env: { ...process.env, TESTS_B64: Buffer.from('tests/희소읽기.test.js\n').toString('base64'), NEW_JSON }, encoding: 'utf8' });
    assert.equal(p.status, 0, p.stderr);
    return JSON.parse(fs.readFileSync(path.join(일, '읽음.json'), 'utf8'));
  };
  // 새 파일(아직 추적 밖)은 NEW_JSON으로 넘어올 때만 센다. 깨진 NEW_JSON은 빈 목록으로 본다
  assert.deepEqual(묶어보기('["src/이번새것.wasm"]').읽음, { 'tests/희소읽기.test.js': ['src/이번새것.wasm', 'tools/ci읽기기록.cjs'] });
  assert.deepEqual(묶어보기('{깨짐').읽음, { 'tests/희소읽기.test.js': ['tools/ci읽기기록.cjs'] });
  const 읽음 = 묶어보기('[]');
  assert.deepEqual(읽음, { 읽음: { 'tests/희소읽기.test.js': ['tools/ci읽기기록.cjs'] }, 인자: {}, 본: ['tests/희소읽기.test.js'] });
  fs.writeFileSync(path.join(일, '장부.jsonl'), '{"몰이판":1,"수":0}\n{"끝":true}\n');
  const 싼 = spawnSync(process.execPath, ['-e', 싸기[1], 일, '0', '/home/runner/slot/0'], { encoding: 'utf8', maxBuffer: 64 << 20 });
  assert.equal(싼.status, 0, 싼.stderr);
  assert.deepEqual(일꾼.응답읽기({ stdout: `@@결과 0\n${싼.stdout}@@끝\n`, stderr: '', status: 0 }, 1).읽음, 읽음);
});

// ── 12-07 검수 지적 반영(아스트라 GA1~GA4 · 클로드 CA2) ──────────────────────────────────────────

test('GA1 커밋파일읽기 · 커밋추적목록 — 없는 파일만 ENOENT이고, 틀린 커밋 · 폴더는 일반 오류라 못봄에 적힌다', (t) => {
  const root = 저장소(t, { 'a/b.txt': '글\n' });
  const 머리 = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const 읽기 = 희소.커밋파일읽기(root, 머리);
  assert.equal(읽기('a/b.txt'), '글\n');
  assert.equal(읽기('a\\b.txt'), '글\n');
  assert.throws(() => 읽기('없음.txt'), (e) => e.code === 'ENOENT');
  assert.throws(() => 읽기('a'), (e) => e.code !== 'ENOENT' && /파일이 아니다/.test(e.message));
  assert.throws(() => 희소.커밋파일읽기(root, '0'.repeat(40))('a/b.txt'), (e) => e.code !== 'ENOENT');
  assert.deepEqual(희소.커밋추적목록(root, 머리).sort(), ['README.md', 'a/b.txt']);
  assert.throws(() => 희소.커밋추적목록(root, '0'.repeat(40)));
  const 판 = 희소.희소판정({ root, 읽음: { 'tests/a.test.js': ['a/b.txt'] }, 흐름글읽기: 희소.커밋파일읽기(root, '0'.repeat(40)) });
  assert.equal(판.못봄.length, 3, '틀린 커밋은 세 워크플로 모두 못봄이다(조용히 건너뛰지 않는다)');
});

test('CA2 시험읽음 — 셸(비-Node)을 거친 자식은 물려받은 조상 Node pid로 원래 시험에 잇는다 · 모호한 조상은 잇지 않는다', (t) => {
  const root = 저장소(t, { 'tests/a.test.js': '', 'tests/b.test.js': '', 'src/x.wasm': 'w', 'src/y.wasm': 'y', 'src/z.wasm': 'z' });
  const 폴더 = 임시(t), 절대 = (p) => path.join(root, p);
  const 빈 = { reads: [], spawns: [], cwd: root };
  기록쓰기(폴더, [
    { ...빈, pid: 10, ppid: 1, 시작: 0, 끝: 100, argv: ['node', 'tests/a.test.js'] },
    // 셸 pid 60(기록 없음)을 거친 자식 — ppid로는 못 잇고 조상 사슬 [10]로 잇는다
    { ...빈, pid: 61, ppid: 60, 시작: 5, 끝: 6, argv: ['node', 'tools/도구.js'], ancestors: [10], reads: [[절대('src/x.wasm'), ['read']]] },
    // 그 자식이 또 셸을 거쳐 띄운 손자 — 사슬 [10, 61]의 뒤(61)부터 본다
    { ...빈, pid: 63, ppid: 62, 시작: 5.5, 끝: 5.9, argv: ['node', 'y'], ancestors: [10, 61], reads: [[절대('src/y.wasm'), ['read']]] },
    // 조상 pid 80이 다시 쓰여 살아 있던 후보 둘이 서로 다른 시험으로 이어진다 — 잇지 않는다
    { ...빈, pid: 80, ppid: 10, 시작: 20, 끝: 40, argv: ['node', 'p'] },
    { ...빈, pid: 90, ppid: 1, 시작: 0, 끝: 100, argv: ['node', 'tests/b.test.js'] },
    { ...빈, pid: 80, ppid: 90, 시작: 20, 끝: 40, argv: ['node', 'q'] },
    { ...빈, pid: 81, ppid: 79, 시작: 25, 끝: 26, argv: ['node', 'r'], ancestors: [10, 80], reads: [[절대('src/z.wasm'), ['read']]] },
  ]);
  const r = 희소.시험읽음({ root, 시험: ['tests/a.test.js', 'tests/b.test.js'], 폴더 });
  assert.deepEqual(r.읽음, { 'tests/a.test.js': ['src/x.wasm', 'src/y.wasm'] }, JSON.stringify(r));
});

// ── 12-07 2차 재검수 지적 반영(아스트라 GA1 · GA2 · GA3 · GA4/Q1) ──────────────────────────────────

test('GA1 희소판정 — 시험이 연 파일이 올릴 커밋에 없으면 커밋없음으로 걸고, 희소 제외로 이미 걸린 파일 · 있는지만 본 파일은 겹쳐 내지 않는다', (t) => {
  const root = 저장소(t, { '.github/workflows/syntax-check.yml': 체크아웃(['/*', '!*.[wW][aA][sS][mM]', '/keep/**'], { 덧: 문법덧 }) });
  const 흐름글읽기 = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const 판 = 희소.희소판정({ root, 흐름글읽기,
    읽음: { 'tests/a.test.js': ['keep/k.wasm', 'src/w.wasm', 'src/있음.js', 'src/본것만.js'] },
    직접읽음: { 'tests/a.test.js': ['keep/k.wasm', 'src/w.wasm', 'src/있음.js'] },
    커밋파일: new Set(['src/있음.js', 'src/본것만.js']) });
  assert.deepEqual(판.걸림.map((x) => [x.시험, x.파일들, Boolean(x.커밋없음)]), [
    ['tests/a.test.js', ['src/w.wasm'], false], ['tests/a.test.js', ['keep/k.wasm'], true]]);
  assert.equal(희소.걸림글(판.걸림[1]), 'tests/a.test.js가 올릴 커밋에 없는 파일을 읽는다(keep/k.wasm) — 이 파일도 함께 올리거나 시험이 읽지 않게 하라');
  // 시험읽음 — 직접도를 주면 read · open으로 연 파일만 직접읽음에 담고, 주지 않으면 옛 꼴 그대로다
  const 폴더 = 임시(t), 절대 = (p) => path.join(root, p);
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  for (const f of ['src/a.wasm', 'src/b.wasm', 'src/c.wasm']) fs.writeFileSync(절대(f), f);
  execFileSync('git', ['add', 'src'], { cwd: root });
  기록쓰기(폴더, [{ pid: 1, ppid: 0, cwd: root, argv: ['node', 'tests/a.test.js'], spawns: [],
    reads: [[절대('src/a.wasm'), ['read']], [절대('src/b.wasm'), ['open']], [절대('src/c.wasm'), ['stat', 'exists']]] }]);
  const 머리 = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const 직접 = 희소.시험읽음({ root, 시험: ['tests/a.test.js'], 폴더, 커밋: 머리, 직접도: true });
  assert.deepEqual(직접.읽음, { 'tests/a.test.js': ['src/a.wasm', 'src/b.wasm', 'src/c.wasm'] }, '작업본 색인에만 있는(git add만 한) 파일도 센다');
  assert.deepEqual(직접.직접읽음, { 'tests/a.test.js': ['src/a.wasm', 'src/b.wasm'] });
  assert.deepEqual(Object.keys(희소.시험읽음({ root, 시험: ['tests/a.test.js'], 폴더, 커밋: 머리 })), ['읽음', '인자', '본']);
});

// ── 12-07 4차 재검수(아스트라 GA1 · GA2 · GA3) ──────────────────────────────────────────────

test('4차 GA2 격리설치폴더 — 고른 시험을 도는 CI 워크플로의 npm ci 규칙(wide-tests 묶음 조건까지)과 정적 import가 닿는 꾸러미를 설치한다', (t) => {
  const 머리 = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  const 폴더들 = (시험) => 일꾼.격리설치폴더(ROOT, 머리, 시험);
  const 포함 = (시험, 기대) => {
    const 실제 = 폴더들(시험);
    assert.equal(실제[0], '.', JSON.stringify(실제));
    for (const p of 기대) assert.ok(실제.includes(p), `${시험} → ${p} (${JSON.stringify(실제)})`);
  };
  포함(['experiences/racing/atlas-next.test.mjs'], ['packages/atlas']);
  포함(['tools/synk-id/prepare-world-play-public.test.cjs'], ['experiences/synk-account', 'tools/공모최종조립']);
  포함(['desktop/tests/orb-face.test.mjs'], ['desktop']);
  포함(['tests/희소읽기.test.js'], ['experiences/synk-account', 'packages/atlas']);
  // wide-tests의 여러 줄 「if [ "$BUNDLE" = "루트" ]; then … (cd 영상 && npm ci) … fi」는 루트 묶음에서만
  assert.ok(!폴더들(['desktop/tests/orb-face.test.mjs']).includes('영상'));
  // 워크플로가 없는 저장소 — 정적 import가 닿는 꾸러미(package.json + package-lock.json)를 잡는다
  const root = 저장소(t, {
    'experiences/a/t.test.mjs': "import b from '../../packages/b/index.js';\nimport test from 'node:test';\ntest('b', () => b);\n",
    'packages/b/index.js': 'export default 1;\n', 'packages/b/package.json': '{"name":"b","type":"module"}\n', 'packages/b/package-lock.json': '{"lockfileVersion":3}\n',
    'packages/c/index.js': 'export default 2;\n', 'packages/c/package.json': '{"name":"c"}\n', 'packages/c/package-lock.json': '{"lockfileVersion":3}\n',
  });
  assert.deepEqual(일꾼.격리설치폴더(root, 'HEAD', ['experiences/a/t.test.mjs']), ['.', 'packages/b'], '불러오지 않는 packages/c는 넣지 않는다 · 루트 package.json이 없어도 . 은 맨 앞');
  // 격리희소규칙은 바탕 규칙이 무엇이든 꾸러미의 package.json · package-lock.json을 꺼낸다
  fs.mkdirSync(path.join(root, 'tools', 'lib'), { recursive: true });
  fs.writeFileSync(path.join(root, 'tools', 'lib', '일꾼자리희소.txt'), '/*\n!/packages/\n');
  const 머리2 = 커밋하기(root, '희소 규칙');
  const 규칙 = 일꾼.격리희소규칙(root, 머리2, ['experiences/a/t.test.mjs'], process.env);
  assert.match(규칙, /^\/\*\*\/package\.json$/m);
  assert.match(규칙, /^\/\*\*\/package-lock\.json$/m);
});

// ── 12-07 5차 재검수(아스트라 GA1 · GA2 · GA3) ──────────────────────────────────────────────

test('5차 GA2 격리설치폴더 — 「..\\」 · 「../」 · 절대 경로 · 사본 밖을 가리키는 링크의 npm ci 폴더는 버린다', (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-설치탈출-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  const 바깥 = path.join(뿌리, 'outside');
  fs.mkdirSync(바깥);
  fs.writeFileSync(path.join(바깥, 'package.json'), '{"name":"outside"}\n');
  fs.writeFileSync(path.join(바깥, 'package-lock.json'), '{"lockfileVersion":3}\n');
  const root = path.join(뿌리, 'repo');
  const 파일 = {
    '.github/workflows/syntax-check.yml': [
      'jobs:', '  a:', '    steps:',
      '      - run: node --test tests/*.test.js',
      '      - run: (cd ..\\outside && npm ci)',
      '      - run: (cd ../outside && npm ci)',
      `      - run: (cd ${바깥} && npm ci)`,
      `      - run: (cd ${바깥.split(path.sep).join('/')} && npm ci)`,
      '      - run: npm ci --prefix ..\\outside',
      '      - run: (cd 링크 && npm ci)',
      '      - run: (cd 안 && npm ci)', ''].join('\n'),
    'tests/a.test.js': "require('node:test')('a', () => {});\n",
    '안/package.json': '{"name":"in"}\n', '안/package-lock.json': '{"lockfileVersion":3}\n',
  };
  for (const [p, v] of Object.entries(파일)) { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), v); }
  const g = (...a) => execFileSync('git', ['-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', ...a], { cwd: root, stdio: 'pipe' });
  g('init', '-q', '-b', 'master'); g('add', '-A'); g('commit', '-q', '-m', '바탕');
  let 링크됨 = true;
  try { fs.symlinkSync(바깥, path.join(root, '링크'), 'junction'); } catch { 링크됨 = false; }
  assert.deepEqual(일꾼.격리설치폴더(root, 'HEAD', ['tests/a.test.js']), ['.', '안'], '사본 안 꾸러미만 남는다');
  for (const p of ['..\\outside', '../outside', 바깥, 바깥.split(path.sep).join('/'), 'C:outside', '안/../../outside', '', null]) {
    assert.equal(일꾼.사본안설치경로(root, p), null, String(p));
  }
  if (링크됨) assert.equal(일꾼.사본안설치경로(root, '링크'), null, '링크 · 정션의 실제 경로가 사본 밖이다');
  assert.equal(일꾼.사본안설치경로(root, '.\\안\\'), '안');
  assert.equal(일꾼.사본안설치경로(root, '.'), '.');
});

test('5차 GA3 격리설치폴더 — conditional-qa는 고른 시험의 route가 도는 runner.os 단계의 npm ci만 설치한다', () => {
  const 머리 = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  const 창전용 = ['desktop', 'experiences/solo-backup', 'experiences/solo-backup-rust/engine'];
  const 리눅스 = 일꾼.격리설치폴더(ROOT, 머리, ['tests/town-music-build.test.js']);
  for (const p of 창전용) assert.ok(!리눅스.includes(p), `리눅스 길 시험은 ${p}를 설치하지 않는다 (${JSON.stringify(리눅스)})`);
  assert.equal(리눅스[0], '.');
  const 창 = 일꾼.격리설치폴더(ROOT, 머리, ['desktop/tests/solio-backup-electron.test.cjs']);
  for (const p of 창전용) assert.ok(창.includes(p), `윈도우 길 시험은 ${p}를 설치한다 (${JSON.stringify(창)})`);
});

// ── 12-07 6차 재검수(아스트라 GA1 · GA2 · GA3) ──────────────────────────────────────────────

test('6차 GA2 격리설치폴더 — conditional-qa if 식에 || 등 다른 OS에서도 참일 수 있는 조건이 섞이면 설치를 생략하지 않는다', (t) => {
  const 조건부 = (if줄) => [
    'jobs:', '  a:', '    strategy:', '      matrix:', '        include:',
    '          - os: windows-latest', '            route: windows',
    '          - os: ubuntu-24.04', '            route: linux',
    '    steps:',
    '      - name: install desktop',
    `        if: ${if줄}`,
    '        run: npm ci --prefix desktop --ignore-scripts', '',
  ].join('\n');
  const 시험해 = (if줄) => {
    const root = 저장소(t, {
      '.github/workflows/conditional-qa.yml': 조건부(if줄),
      'tools/conditional-qa/cases.json': JSON.stringify({ cases: [{ file: 'tests/리눅스.test.cjs', route: 'linux' }] }),
      'tests/리눅스.test.cjs': "require('node:test')('linux', () => {});\n",
      'desktop/package.json': '{"name":"desktop"}\n', 'desktop/package-lock.json': '{"lockfileVersion":3}\n',
    });
    return 일꾼.격리설치폴더(root, 'HEAD', ['tests/리눅스.test.cjs']);
  };
  assert.deepEqual(시험해("runner.os == 'Windows' || matrix.route == 'linux'"), ['.', 'desktop'], '|| 다른 조건이 있으면 Linux에서도 참일 수 있어 설치 유지');
  assert.deepEqual(시험해("!(runner.os == 'Windows')"), ['.', 'desktop'], '부정 조건은 생략하지 않는다');
  assert.deepEqual(시험해("runner.os == 'Windows'"), ['.'], '순수 Windows 전용 단계는 Linux에서 생략');
  assert.deepEqual(시험해("runner.os == 'Windows' && steps.cache.outputs.hit != 'true'"), ['.'], '&& 조건은 Windows가 필수라 Linux에서 생략');
});

// ── 12-07 7차 재검수(아스트라 GA1~GA4) · 설계 검토 — syntax-check 3단계 해석기 ─────────────────────────

const 한스텝 = (run) => `jobs:\n  a:\n    steps:\n      - run: ${run}\n`;
const 블록스텝 = (본문, 머리 = '|') => `jobs:\n  a:\n    steps:\n      - name: x\n        run: ${머리}\n${본문.split('\n').map((l) => (l ? `          ${l}` : '')).join('\n')}\n`;
const 셸값 = (글) => 희소.셸명령나누기(글).map((c) => c.filter((t) => !t.리다이렉션).map((t) => t.값));
const 노드인자 = (글, 선택) => 희소.셸명령나누기(글).map((c) => 희소.nodeTest인자들(c, 선택));

test('7차 GA2 — 「&& echo "replaces tests/…"」의 echo 문자열은 시험이 아니다(정상 통과)', () => {
  const 흐름 = 체크아웃(['/*'], { 덧: '      - run: node --test tests/a.test.js && echo "replaces tests/git-storage-check.test.js"\n' });
  const { 직접, 도나 } = 읽어(흐름);
  assert.deepEqual(직접, ['tests/a.test.js']);
  assert.equal(도나('tests/git-storage-check.test.js'), false);
  const 읽기 = (rel) => { if (rel.endsWith('syntax-check.yml')) return 흐름; throw Object.assign(Error('없음'), { code: 'ENOENT' }); };
  assert.deepEqual(희소.희소판정({ root: ROOT, 커밋파일: new Set(['tests/a.test.js']), 오래됨: [], 흐름글읽기: 읽기, 파일읽기: 읽기 }).걸림, [], 'echo 안 경로가 지워져도 막지 않는다');
});

test('7차 GA4 격리설치폴더 — if: 줄 끝 YAML 주석 · 인용 스칼라를 풀어 Windows 전용 단계를 Linux 시험에서 뺀다', (t) => {
  const 시험해 = (if줄) => {
    const root = 저장소(t, {
      '.github/workflows/conditional-qa.yml': ['jobs:', '  a:', '    strategy:', '      matrix:', '        include:',
        '          - os: windows-latest', '            route: windows', '          - os: ubuntu-24.04', '            route: linux',
        '    steps:', '      - name: install desktop', `        if: ${if줄}`,
        '        run: npm ci --prefix desktop --ignore-scripts', ''].join('\n'),
      'tools/conditional-qa/cases.json': JSON.stringify({ cases: [{ file: 'tests/리눅스.test.cjs', route: 'linux' }] }),
      'tests/리눅스.test.cjs': "require('node:test')('linux', () => {});\n",
      'desktop/package.json': '{"name":"desktop"}\n', 'desktop/package-lock.json': '{"lockfileVersion":3}\n',
    });
    return 일꾼.격리설치폴더(root, 'HEAD', ['tests/리눅스.test.cjs']);
  };
  assert.deepEqual(시험해("runner.os == 'Windows' # Windows archive"), ['.'], '줄 끝 주석');
  assert.deepEqual(시험해("\"runner.os == 'Windows'\""), ['.'], '큰따옴표 스칼라');
  assert.deepEqual(시험해("'${{ runner.os == ''Windows'' }}' # 메모"), ['.'], '작은따옴표 스칼라와 주석');
  assert.deepEqual(시험해("runner.os == 'Windows' || runner.os == 'Linux' # 둘 다"), ['.', 'desktop'], '주석을 벗겨도 Linux에서 참이면 설치');
  assert.deepEqual(시험해('"runner.os == \'Windows\''), ['.', 'desktop'], '닫히지 않은 따옴표는 보수적으로 설치');
});

test('7차 YAML스칼라풀기 — 큰따옴표 이스케이프 · 작은따옴표 \'\' · plain 인라인 주석(공백 뒤 #만)', () => {
  const 표 = [
    ['"node --test \\"tests/a b.test.js\\"" # 메모', 'node --test "tests/a b.test.js"'],
    ['"a\\nb\\t\\\\\\/"', 'a\nb\t\\/'],
    ["'it''s' # 메모", "it's"],
    ['echo a#b', 'echo a#b'],
    ["runner.os == 'Windows' # comment", "runner.os == 'Windows'"],
    ['node --test --test-name-pattern="Git #1" tests/x.test.js', 'node --test --test-name-pattern="Git'],
    ['# 주석뿐', ''],
    ['  ${{ a }}  ', '${{ a }}'],
  ];
  for (const [안, 밖] of 표) assert.equal(희소.YAML스칼라풀기(안), 밖, 안);
  assert.throws(() => 희소.YAML스칼라풀기('"닫히지 않음'), /닫히지 않은/);
  assert.throws(() => 희소.YAML스칼라풀기("'a' b"), /뒤에 글이 남았다/);
});

test('7차 run블록들 — steps 문맥만 · 블록 머리 · 접기 · 여러 줄 plain · 인용 · 셸과 작업 폴더 물림(Y1~Y6 · Y8 · Y9 · Y10)', () => {
  const 글들 = (yaml) => 희소.run블록들(yaml).map((b) => b.글);
  // Y1: defaults.run · with.run은 스텝 명령이 아니다. steps: 없이 맨 위에 놓인 「- run:」 조각은 스텝이다.
  const y1 = 'jobs:\n  a:\n    defaults:\n      run:\n        working-directory: SYNK-appsscript\n    steps:\n      - uses: x/y@v1\n        with:\n          run: node --test tests/fake.test.js\n        env:\n          run: x\n      - run: echo 진짜\n';
  assert.deepEqual(희소.run블록들(y1), [{ 글: 'echo 진짜', 줄번호: 12, 셸: null, 작업폴더: '.' }]);
  assert.deepEqual(글들('      - run: node --test tests/a.test.js\n'), ['node --test tests/a.test.js']);
  assert.deepEqual(글들('steps:\n- run: a\n- name: b\n  run: c\n'), ['a', 'c'], 'steps:와 같은 열의 시퀀스');
  assert.deepEqual(글들('on:\n  push:\n    paths-ignore:\n      - run: x\n'), [], 'steps가 아닌 시퀀스');
  // Y2: 블록 머리 전체 문법
  assert.deepEqual(글들('steps:\n  - run: |2-\n        a\n      b\n'), ['  a\nb']);
  assert.deepEqual(글들('steps:\n  - run: | # 메모\n      a\n\n      b\n\n'), ['a\n\nb\n']);
  assert.deepEqual(글들('steps:\n  - run: |+\n      a\n\n'), ['a\n\n']);
  assert.throws(() => 희소.run블록들('steps:\n  - run: |x\n      a\n'), /블록 스칼라 머리/);
  // Y3: 접힌 블록 — 같은 들여쓰기 줄은 공백으로, 빈 줄 · 더 들여쓴 줄은 줄바꿈으로
  assert.deepEqual(글들('steps:\n  - run: >\n      echo hi\n      node --test tests/a.test.js\n'), ['echo hi node --test tests/a.test.js\n']);
  assert.deepEqual(글들('steps:\n  - run: >-\n      a\n\n      b\n        깊음\n      c\n'), ['a\nb\n  깊음\nc']);
  // Y4 · Y5 · Y6: 여러 줄 plain · 인용 스칼라 · plain 주석
  assert.deepEqual(글들('steps:\n  - run: node --test\n      tests/a.test.js\n\n      tests/b.test.js # 끝\n  - run: x\n'), ['node --test tests/a.test.js\ntests/b.test.js', 'x']);
  assert.deepEqual(글들('steps:\n  - run: "node --test\n      \\"tests/a b.test.js\\""\n'), ['node --test "tests/a b.test.js"']);
  assert.deepEqual(글들("steps:\n  - run: 'it''s'\n"), ["it's"]);
  assert.deepEqual(글들('steps:\n  - run: echo a#b # 주석\n'), ['echo a#b']);
  // Y8 · Y9: 셸 · 작업 폴더 물림(스텝 > job defaults > 워크플로 defaults), 비 bash 셸의 node --test는 던진다
  const y8 = 'defaults:\n  run:\n    shell: bash\njobs:\n  a:\n    defaults:\n      run:\n        working-directory: SYNK-appsscript/sub\n    steps:\n      - run: a\n      - run: b\n        working-directory: ./other/\n        shell: sh -e {0}\n';
  assert.deepEqual(희소.run블록들(y8).map((b) => [b.셸, b.작업폴더]), [['bash', 'sub'], ['sh -e {0}', 'other']]);
  assert.throws(() => 희소.run블록들('jobs:\n  a:\n    steps:\n      - shell: pwsh\n        run: node --test tests/a.test.js\n'), /5번 줄: shell pwsh 스텝의 node --test/);
  assert.throws(() => 희소.run블록들('jobs:\n  a:\n    defaults:\n      run:\n        shell: python\n    steps:\n      - run: node --test tests/a.test.js\n'), /shell python/);
  assert.equal(희소.run블록들('jobs:\n  a:\n    steps:\n      - shell: pwsh\n        run: Write-Host hi\n').length, 1, 'node --test가 없으면 비 bash도 그냥 둔다');
  // Y10: 별칭 · 흐름 매핑 스텝은 던지고, BOM · CRLF는 정규화한다
  assert.throws(() => 희소.run블록들('steps:\n  - run: *cmd\n'), /별칭/);
  assert.throws(() => 희소.run블록들('steps:\n  - { run: node --test tests/a.test.js }\n'), /흐름 매핑/);
  assert.throws(() => 희소.run블록들('steps:\n  - {\n      run: node --test tests/a.test.js\n    }\n'), /흐름 매핑/);
  assert.deepEqual(글들('\uFEFFsteps:\r\n  - run: |\r\n      a\r\n      b\r\n'), ['a\nb\n']);
});

test('7차 셸명령나누기 — 따옴표 · 주석 · 줄 이음 · 구분자 · $( ) 재귀 · ${{ }} · heredoc · here-string · 리다이렉션(S1~S7)', () => {
  assert.deepEqual(셸값('set -e; node --test a && echo "x; y" || b | c |& d & e'), [['set', '-e'], ['node', '--test', 'a'], ['echo', 'x; y'], ['b'], ['c'], ['d'], ['e']]);
  assert.deepEqual(셸값('a ;; b ;& c ;;& d\n(e) { f; }'), [['a'], ['b'], ['c'], ['d'], ['e'], ['f']]);
  // S7 주석: 토큰 시작의 #만. 따옴표 안 · 단어 중간 · $# · ${#v}는 주석이 아니다. ; 바로 뒤 #는 주석이다.
  assert.deepEqual(셸값('node --test-name-pattern="Git #1" x # 끝\necho foo#bar $# ${#v};# 주석'), [['node', '--test-name-pattern=Git #1', 'x'], ['echo', 'foo#bar', '$#', '${#v}']]);
  // S6 줄 이음: 따옴표 밖 · 큰따옴표 안은 이어 붙이고, 작은따옴표 안은 그대로
  assert.deepEqual(셸값('node \\\n  --test "a\\\nb" \'c\\\nd\''), [['node', '--test', 'ab', 'c\\\nd']]);
  // S2 $'…' · $"…"
  assert.deepEqual(셸값("echo $'it\\'s\\n' $\"x\" '$y'"), [['echo', "it's\n", 'x', '$y']]);
  // S1 $( ) · 백틱 · <( ) — 안쪽 ) · ; · " 가 바깥 상태를 깨지 않고, 안쪽 명령도 나온다
  const 바깥 = 희소.셸명령나누기('x="$(echo ")"; node --test tests/a.test.js)" && cat <(node --test tests/b.test.js) `node --test tests/c.test.js`');
  const 이름들 = 바깥.map((c) => c.map((t) => t.값).join(' '));
  for (const 글 of ['echo )', 'node --test tests/a.test.js', 'node --test tests/b.test.js', 'node --test tests/c.test.js']) assert.ok(이름들.includes(글), `${글} — ${JSON.stringify(이름들)}`);
  // Y7 ${{ }}: 안의 ' · # · || 가 셸 상태를 깨지 않는다
  assert.deepEqual(셸값("echo ${{ a == '}}' || '#' }} x"), [['echo', "${{ a == '}}' || '#' }}", 'x']]);
  assert.deepEqual(셸값("echo '${{ x == 'a' }}'"), [['echo', "${{ x == 'a' }}"]]);
  // S3 here-string은 다음 한 토큰만, heredoc은 본문을 건너뛰고(같은 줄 둘 · <<- 탭) 명령에 단다
  assert.deepEqual(셸값("cat <<<'node --test x'\nnode --test a"), [['cat'], ['node', '--test', 'a']]);
  const 여기 = 희소.셸명령나누기("cat <<A <<-'B' | sh\nnode --test 가짜\nA\n\tnode --test 둘\n\tB\nnode --test 진짜");
  assert.deepEqual(여기.map((c) => c.filter((t) => !t.리다이렉션).map((t) => t.값)), [['cat'], ['sh'], ['node', '--test', '진짜']]);
  assert.deepEqual(여기[0].heredoc들, ['node --test 가짜', 'node --test 둘']);
  // S4 리다이렉션: 연산자와 대상이 빠진다. 앞 숫자 fd는 토큰 맨 앞일 때만
  const 리 = 희소.셸명령나누기('>log node --test tests/a.test.js 2>&1 1>&2 2>&- &>>f >|g <>h {fd}>i tests/b.test.js>out tests/a2>x');
  assert.deepEqual(리[0].filter((t) => !t.리다이렉션).map((t) => t.값), ['node', '--test', 'tests/a.test.js', 'tests/b.test.js', 'tests/a2']);
  assert.deepEqual(리[0].filter((t) => t.리다이렉션).map((t) => t.값), ['>', 'log', '2>&', '1', '1>&', '2', '2>&', '-', '&>>', 'f', '>|', 'g', '<>', 'h', '{fd}>', 'i', '>', 'out', '>', 'x']);
  assert.equal(리[0].find((t) => t.값 === 'tests/a.test.js').인용됨, false);
  assert.throws(() => 희소.셸명령나누기('echo "열림'), /큰따옴표/);
  assert.throws(() => 희소.셸명령나누기('echo $(열림'), /닫히지 않은/);
});

test('7차 nodeTest인자들 — 키워드 · 대입 · 래퍼 벗기기 · 정확한 --test · 값 옵션 · 위치 인자 정규화 · 닫힌 실패(N1~N7 · L1~L8)', () => {
  const 무늬 = (글, 선택) => 노드인자(글, 선택).flatMap((r) => r.무늬들.map((m) => `${m.인용됨 ? '"' : ''}${m.값}`));
  const 직접 = (글, 선택) => 노드인자(글, 선택).flatMap((r) => r.직접들);
  // N1 · N2
  assert.deepEqual(직접('if node --test tests/a.test.js; then :; fi\nwhile ! node --test tests/b.test.js; do :; done\nuntil coproc node --test tests/c.test.js; do :; done'),
    ['tests/a.test.js', 'tests/b.test.js', 'tests/c.test.js']);
  assert.deepEqual(직접('FOO=1 env -i -u X A=1 timeout --kill-after=5 -s KILL 60 nice -n 5 nohup stdbuf -oL -e 0 time -p exec -a 이름 command -p node --test tests/a.test.js'), ['tests/a.test.js']);
  assert.deepEqual(직접("bash -ec 'node --test tests/a.test.js; echo 끝'"), ['tests/a.test.js'], 'bash -c는 다시 나눈다');
  assert.deepEqual(직접('command -v node --test; type node --test; which node'), [], '정의 조회');
  // N7 · N6
  assert.deepEqual(직접('node --test-only tests/a.test.js; node --test-reporter tap tests/b.test.js; node tools/x.js --test tests/c.test.js'), [], '--test 정확히 · 첫 위치 인자 앞');
  assert.deepEqual(직접('node -e "x" --test tests/a.test.js; node --run t --test tests/b.test.js'), []);
  assert.deepEqual(직접('node --test --test-reporter tap --test-reporter-destination stdout --require ./r.cjs --import x --test-only --watch --experimental-test-coverage tests/a.test.js -- tests/-dash.test.js'),
    ['tests/a.test.js', 'tests/-dash.test.js'], '불린 옵션은 다음 경로를 삼키지 않는다');
  assert.deepEqual(직접('node --test --모르는-옵션 tests/a.test.js'), ['tests/a.test.js'], '모르는 옵션 뒤 경로는 시험으로 센다');
  // N3 · N8: 이름과 상관없이 위치 인자는 시험, 정규화
  assert.deepEqual(직접('node --test ./tests/a.test.js tests//b.test.js "tests/c d.test.js" tests/helper-run.js tests/x.spec.js'),
    ['tests/a.test.js', 'tests/b.test.js', 'tests/c d.test.js', 'tests/helper-run.js', 'tests/x.spec.js']);
  assert.deepEqual(직접('node --test tests/a.test.js', { 작업폴더: 'sub' }), ['sub/tests/a.test.js'], 'Y9 작업 폴더 기준');
  // N5: 글로브는 무늬만, 따옴표 표시를 남긴다 · 따옴표 없는 {a,b}는 펼친다
  assert.deepEqual(무늬('node --test tests/a?.test.js "tests/**/*.test.js" tests/[ab].test.js tests/{x,y}.test.js "tests/{p,q}.test.js"'),
    ['tests/a?.test.js', '"tests/**/*.test.js', 'tests/[ab].test.js', 'tests/x.test.js', 'tests/y.test.js', '"tests/p.test.js', '"tests/q.test.js']);
  assert.deepEqual(직접('node --test tests/a?.test.js tests/{x,y}.test.js tests/{1..2}.test.js "tests/{p,q}.test.js" "tests/{1..2}.test.js"'),
    ['tests/x.test.js', 'tests/y.test.js', 'tests/1.test.js', 'tests/2.test.js', 'tests/{1..2}.test.js']);
  assert.throws(() => 노드인자("bash -c 'cd sub && node --test tests/a.test.js'", { 줄번호: 9 }), /cd 뒤의 node --test/);
  // 닫힌 실패: 동적 인자 · 저장소 밖 · 폴더 · 인자 없음 · xargs · find -exec · eval · 모르는 래퍼 · heredoc을 읽는 셸 · env -S · 셸 함수의 "$@"
  for (const 글 of ['node --test "$TEST_FILE"', 'node --test ${{ matrix.files }}', 'node --test $(ls tests/*.test.js)', 'node --test ~/x.test.js',
    'node --test /abs/x.test.js', 'node --test tests/../../x.test.js', 'node --test tests/', 'node --test',
    'ls | xargs node --test', 'find tests -name "*.test.js" -exec node --test {} +', 'eval "node --test tests/a.test.js"',
    'sudo node --test tests/a.test.js', '"$NODE" --test tests/a.test.js', "env -S 'node --test tests/a.test.js'", 'bash <<EOF\nnode --test tests/a.test.js\nEOF',
    't(){ node --test "$@"; }; t tests/a.test.js']) {
    assert.throws(() => 노드인자(글, { 줄번호: 9 }), /9번 줄 node --test를 확정하지 못했다/, 글);
  }
  assert.throws(() => 노드인자('node --test tests/a.test.js', { 작업폴더: '${{ github.workspace }}/x' }), /작업 폴더/);
  // 출력 · 검색 도구의 문자열은 실행이 아니다
  assert.deepEqual(직접('echo node --test tests/a.test.js; grep -r "node --test" tests; printf "%s" "node --test x"'), []);
});

test('7차 무늬식 — ? · [...] · [!...] · 따옴표 있을 때만 ** 가 여러 단계를 넘는다 · 정규식 특수문자는 글자 그대로', () => {
  const 맞나 = (무늬, 경로, 인용됨 = false) => 희소.무늬식(무늬, { 인용됨 }).test(경로);
  assert.equal(맞나('tests/a?.test.js', 'tests/ab.test.js'), true);
  assert.equal(맞나('tests/a?.test.js', 'tests/a/.test.js'), false);
  assert.equal(맞나('tests/[ab].test.js', 'tests/b.test.js'), true);
  assert.equal(맞나('tests/[!ab].test.js', 'tests/b.test.js'), false);
  assert.equal(맞나('tests/[!ab].test.js', 'tests/c.test.js'), true);
  assert.equal(맞나('tests/a[!x]b.test.js', 'tests/a/b.test.js'), false, '문자 클래스는 /를 넘지 않는다');
  assert.equal(맞나('tests/**/*.test.js', 'tests/sub/deep/a.test.js', true), true);
  assert.equal(맞나('tests/**/*.test.js', 'tests/a.test.js', true), true);
  assert.equal(맞나('tests/**/*.test.js', 'tests/sub/deep/a.test.js', false), false, 'globstar 꺼짐 — ** 는 * 와 같다');
  assert.equal(맞나('tests/**/*.test.js', 'tests/sub/a.test.js', false), true);
  assert.equal(맞나('tests/*.test.js', 'tests/sub/a.test.js'), false);
  assert.equal(맞나('tests/a+b(1).test.js', 'tests/a+b(1).test.js'), true);
  assert.equal(맞나('tests/a.test.js', 'tests/aXtest.js'), false);
});

test('7차 흐름들 syntax-check — 설계 검토 반례 묶음과 실제 저장소 syntax-check.yml 스냅숏', () => {
  // Y1: defaults.run · with.run은 읽지 않는다
  assert.deepEqual(읽어('jobs:\n  a:\n    defaults:\n      run:\n        working-directory: SYNK-appsscript\n    steps:\n      - uses: x/y@v1\n        with:\n          run: node --test tests/fake.test.js\n      - run: node --test tests/a.test.js\n').직접, ['tests/a.test.js']);
  // Y3: 접힌 블록의 「echo hi\nnode --test …」는 echo 한 명령이다(node가 실행되지 않는다)
  const y3 = 읽어(`${블록스텝('echo hi\nnode --test tests/fake.test.js', '>')}      - run: node --test tests/a.test.js\n`);
  assert.deepEqual(y3.직접, ['tests/a.test.js']);
  assert.equal(y3.도나('tests/fake.test.js'), false);
  // Y4 · Y5: 여러 줄 plain · 인용 스칼라
  assert.deepEqual(읽어('jobs:\n  a:\n    steps:\n      - run: node --test\n          tests/a.test.js\n').직접, ['tests/a.test.js']);
  assert.deepEqual(읽어(한스텝('"node --test \\"tests/a.test.js\\""')).직접, ['tests/a.test.js']);
  // S1 · S3 · S4
  assert.deepEqual(읽어(한스텝('x=$(node --test tests/a.test.js; echo ")")')).직접, ['tests/a.test.js']);
  assert.deepEqual(읽어(블록스텝("cat <<<'x'\ncat <<EOF\nnode --test tests/fake.test.js\nEOF\nnode --test tests/a.test.js 2>&1 >out")).직접, ['tests/a.test.js']);
  assert.deepEqual(읽어(블록스텝('>log node --test tests/a.test.js')).직접, ['tests/a.test.js']);
  assert.deepEqual(읽어(한스텝('node --test tests/a.test.js>out')).직접, ['tests/a.test.js']);
  // N1 · N2 · N3 · N5
  assert.deepEqual(읽어(블록스텝('if node --test tests/a.test.js; then\n  echo ok\nfi')).직접, ['tests/a.test.js']);
  assert.deepEqual(읽어(한스텝('env FOO=1 timeout 60 node --test tests/a.test.js')).직접, ['tests/a.test.js']);
  assert.deepEqual(읽어(한스텝('node --test ./tests/a.test.js tests/helper-run.js')).직접, ['tests/a.test.js', 'tests/helper-run.js']);
  const 물음 = 읽어(한스텝('node --test tests/a?.test.js'));
  assert.deepEqual([물음.직접, 물음.도나('tests/ab.test.js'), 물음.도나('tests/a.test.js')], [[], true, false]);
  const 별둘 = 읽어(한스텝('node --test "tests/**/*.test.js"'));
  assert.deepEqual([별둘.직접, 별둘.도나('tests/깊은/곳/a.test.js'), 별둘.도나('tests/a.test.js')], [[], true, true]);
  // 닫힌 실패 — 못봄으로 보고되도록 던진다
  assert.throws(() => 문법시험(한스텝('node --test "$TEST_FILE"')), /4번 줄 node --test를 확정하지 못했다\(동적 인자/);
  assert.throws(() => 문법시험(한스텝('ls tests/*.test.js | xargs node --test')), /xargs/);
  assert.throws(() => 문법시험('jobs:\n  a:\n    steps:\n      - shell: pwsh\n        run: node --test tests/a.test.js\n'), /shell pwsh/);
  assert.throws(() => 문법시험(블록스텝('cd sub\nnode --test tests/a.test.js')), /cd 뒤의 node --test/);
  const 못봄 = 희소.희소판정({ root: ROOT, 읽음: { 'tests/a.test.js': [] }, 흐름글읽기: (rel) => { if (rel.endsWith('syntax-check.yml')) return 한스텝('node --test "$X"'); throw Object.assign(Error('없음'), { code: 'ENOENT' }); } }).못봄;
  assert.ok(못봄.some((x) => /^syntax-check: 4번 줄 node --test를 확정하지 못했다/.test(x)), JSON.stringify(못봄));
  // 실제 저장소 워크플로: 「tests/*.test.js」 무늬 하나와 직접 지정 tests/git-storage-check.test.cjs
  const 실제 = 문법시험(fs.readFileSync(path.join(ROOT, '.github/workflows/syntax-check.yml'), 'utf8'));
  assert.deepEqual([...실제.직접], ['tests/git-storage-check.test.cjs']);
  assert.deepEqual(['tests/a.test.js', 'tests/git-storage-check.test.cjs', 'tests/sub/a.test.js', 'tests/a.test.mjs', 'tools/a.test.js'].map(실제), [true, true, false, false, false]);
});

// ── 8차 재검수(아스트라 GA1~GA6) ──────────────────────────────────────────────────────────────

/** syntax-check 하나만 있는 저장소의 희소판정 — 커밋파일에 없는 직접 지정 시험은 시험없음으로 걸린다. */
const 문법판정 = (yaml, 덧 = {}) => {
  const 읽기 = (rel) => { if (rel.endsWith('syntax-check.yml')) return yaml; throw Object.assign(Error('없음'), { code: 'ENOENT' }); };
  return 희소.희소판정({ root: ROOT, 오래됨: [], 흐름글읽기: 읽기, 파일읽기: 읽기, ...덧 });
};
const 시험없음들 = (판) => 판.걸림.filter((x) => x.시험없음).map((x) => x.시험);

test('8차 GA1 — 서브셸 ( cd … )는 바깥 기준 폴더를 바꾸지 않고, 스텝 · 명령마다 따로 잡아 앞 스텝에서 확정한 직접 지정을 잃지 않는다', () => {
  // (1) 서브셸 · 명령 치환 안의 cd는 바깥으로 새지 않는다 → 뒤 node --test는 저장소 뿌리 기준이라 직접 지정으로 남는다
  for (const run of [`(cd tools && :); node --test ${직접시험}`, `x=$(cd tools && pwd); node --test ${직접시험}`, `if (cd tools); then :; fi; node --test ${직접시험}`]) {
    const yaml = 한스텝(run);
    assert.deepEqual(읽어(yaml).직접, [직접시험], run);
    const 판 = 문법판정(yaml, { 커밋파일: new Set(['tests/a.test.js']) });
    assert.deepEqual(시험없음들(판), [직접시험], `${run} — 지우면 시험없음으로 막는다`);
    assert.deepEqual(판.못봄, [], run);
  }
  // (2) 여전히 닫힌 실패: 서브셸 안의 cd 뒤 · 부모 cd를 물려받은 서브셸 · 현재 셸 { …; } 묶음의 cd 뒤
  for (const 본문 of ['(cd tools && node --test a.test.js)', 'cd tools; (node --test a.test.js)', '{ cd tools; }; node --test a.test.js', 'pushd tools\n(node --test a.test.js)']) {
    assert.throws(() => 문법시험(블록스텝(본문)), /cd 뒤의 node --test/, 본문);
  }
  // (3) 다른 스텝의 cd 뒤 node --test가 실패해도 앞 스텝의 직접 지정 시험 삭제는 시험없음으로 막고, 뒤 스텝 실패는 못봄에 남긴다
  const 두스텝 = `jobs:\n  a:\n    steps:\n      - run: node --test ${직접시험}\n      - run: cd sub && node --test b.test.js\n`;
  const 도나 = 문법시험(두스텝);
  assert.deepEqual([...도나.직접], [직접시험]);
  assert.equal(도나.못봄.length, 1);
  assert.match(도나.못봄[0], /5번 줄: cd 뒤의 node --test/);
  const 판 = 문법판정(두스텝, { 커밋파일: new Set(['tests/a.test.js']) });
  assert.deepEqual(시험없음들(판), [직접시험]);
  assert.ok(판.못봄.some((x) => /^syntax-check: 5번 줄: cd 뒤의 node --test/.test(x)), JSON.stringify(판.못봄));
  // 같은 스텝 안에서도 명령마다 따로 잡는다
  const 한스텝둘 = 문법시험(블록스텝(`node --test ${직접시험}\nnode --test "$X"`));
  assert.deepEqual([...한스텝둘.직접], [직접시험]);
  assert.match(한스텝둘.못봄.join(), /동적 인자/);
  // 다른 스텝의 비 bash 셸 node --test도 스텝 단위로 못봄에 남는다
  const 비bash = 문법시험(`jobs:\n  a:\n    steps:\n      - run: node --test ${직접시험}\n      - shell: pwsh\n        run: node --test tests/b.test.js\n`);
  assert.deepEqual([...비bash.직접], [직접시험]);
  assert.match(비bash.못봄.join(), /shell pwsh/);
  // run블록들 계속: 거짓(기본)은 여전히 던지고, 참이면 { 블록들, 오류들 }
  const y = 'steps:\n  - run: *a\n  - run: echo ok\n';
  assert.throws(() => 희소.run블록들(y), /별칭/);
  const 계속 = 희소.run블록들(y, { 계속: true });
  assert.deepEqual(계속.블록들.map((b) => b.글), ['echo ok']);
  assert.equal(계속.오류들.length, 1);
  // 셸명령트리: 서브셸 경계 · 파이프앞 · 산술식 · 단어에 붙은 ( — 셸명령나누기는 그 나무를 편 것과 같다
  const 나무 = 희소.셸명령트리('(cd a; b) | c; arr=(x y); ((i++)); d');
  assert.deepEqual(나무[0].서브셸.map((n) => n.명령.map((t) => t.값)), [['cd', 'a'], ['b']]);
  assert.equal(나무[0].파이프앞, true);
  assert.deepEqual(셸값('(cd a; b) | c; arr=(x y); ((i++)); d'), [['cd', 'a'], ['b'], ['c'], ['arr='], ['x', 'y'], ['d']]);
  assert.throws(() => 희소.셸명령트리('(cd a; b'), /닫히지 않은/);
});

test('8차 GA2 — 「-」만 있는 줄 다음 매핑 · 인용 키 · 여러 줄 중첩 흐름 매핑 · 블록이 아닌 steps:', () => {
  const 글들 = (yaml) => 희소.run블록들(yaml).map((b) => b.글);
  assert.deepEqual(글들('jobs:\n  a:\n    steps:\n      -\n        name: x\n        run: node --test tests/a.test.js\n'), ['node --test tests/a.test.js']);
  assert.deepEqual(글들('steps:\n-\n  name: x\n  run: a\n-\n  run: b\n'), ['a', 'b']);
  assert.deepEqual(글들('steps:\n  - # 메모\n    run: a\n'), ['a']);
  assert.deepEqual(글들('steps:\n  -\n    with:\n      run: 가짜\n    run: 진짜\n'), ['진짜'], '대시 다음 매핑에서도 with.run은 스텝 명령이 아니다');
  // 인용 키
  const 인용 = 희소.run블록들('jobs:\n  a:\n    "defaults":\n      \'run\':\n        "shell": bash\n    "steps":\n      - \'run\': node --test tests/a.test.js\n        "working-directory": sub\n');
  assert.deepEqual(인용.map((b) => [b.글, b.셸, b.작업폴더]), [['node --test tests/a.test.js', 'bash', 'sub']]);
  assert.deepEqual(읽어('jobs:\n  a:\n    "steps":\n      - \'run\': node --test tests/a.test.js\n').직접, ['tests/a.test.js']);
  assert.throws(() => 희소.run블록들("steps:\n  - 'shell': pwsh\n    \"run\": node --test tests/a.test.js\n"), /shell pwsh/);
  // plain 키 안의 「:」(뒤에 공백이 없으면 키의 일부)
  assert.deepEqual(글들('steps:\n  - foo:bar: baz\n    run: a\n'), ['a']);
  // 여러 줄 중첩 흐름 매핑 — 안쪽 } 에서 멈추지 않는다
  assert.throws(() => 희소.run블록들('steps:\n  - { env: { A: 1 },\n      run: node --test tests/a.test.js }\n'), /흐름 매핑/);
  assert.throws(() => 희소.run블록들('steps:\n  - { name: "a } b",\n      run: x }\n'), /흐름 매핑/);
  assert.deepEqual(글들('steps:\n  - { uses: x/y@v1, with: { a: 1 } }\n  - run: b\n'), ['b'], 'run 없는 흐름 매핑 스텝은 건너뛴다');
  // 대시 다음 줄의 흐름 매핑도 놓치지 않는다
  assert.throws(() => 희소.run블록들('steps:\n  -\n    { run: node --test tests/a.test.js }\n'), /흐름 매핑/);
  // 블록 시퀀스가 아닌 steps:
  assert.throws(() => 희소.run블록들('jobs:\n  a:\n    steps: *s\n'), /steps 값/);
  assert.throws(() => 희소.run블록들('jobs:\n  a:\n    steps: [{ run: node --test tests/a.test.js }]\n'), /steps 값/);
  assert.deepEqual(글들('jobs:\n  a:\n    steps: [] # 없음\n  b:\n    steps:\n      - run: c\n'), ['c']);
  // 흐름들 syntax-check: 다른 스텝이 확정되면 못봄만 남기고, 아무것도 없으면 그 이유로 던진다
  const 흐름 = 문법시험('jobs:\n  a:\n    steps:\n      - { env: { A: 1 },\n          run: node --test tests/b.test.js }\n      - run: node --test tests/a.test.js\n  b:\n    steps: *s\n');
  assert.deepEqual([...흐름.직접], ['tests/a.test.js']);
  assert.equal(흐름.못봄.length, 2, JSON.stringify(흐름.못봄));
  assert.throws(() => 문법시험('jobs:\n  a:\n    steps: *s\n'), /steps 값/);
});

test('8차 GA3 — 표준입력 셸의 here-string(bash -e <<< …)을 읽고, 파이프로 셸에 넘긴 node --test는 닫힌 실패다', () => {
  // (1) 여러 줄 here-string 안의 직접 지정 시험 — 지우면 시험없음으로 막는다
  const hs = 블록스텝(`bash -e <<< 'set -e\nnode --test ${직접시험}'`);
  assert.deepEqual(읽어(hs).직접, [직접시험]);
  assert.deepEqual(시험없음들(문법판정(hs, { 커밋파일: new Set(['tests/a.test.js']) })), [직접시험]);
  assert.deepEqual(읽어(한스텝(`bash -s <<<"node --test ${직접시험}"`)).직접, [직접시험], '-s도 표준입력 스크립트다');
  assert.deepEqual(읽어(한스텝(`bash -e <<< '(cd tools && :); node --test ${직접시험}'`)).직접, [직접시험], 'here-string 안 서브셸 cd');
  assert.deepEqual(노드인자(`bash -c '(cd tools && :); node --test ${직접시험}'`).flatMap((r) => r.직접들), [직접시험], 'bash -c 안 서브셸 cd');
  assert.throws(() => 노드인자("bash -c '(cd tools && node --test a.test.js)'"), /cd 뒤의 node --test/);
  // (2) 닫힌 실패: here-string 안 동적 인자 · cd 뒤 · 파이프로 셸에 넘김(echo · heredoc)
  for (const 본문 of [`bash -e <<< 'node --test "$X"'`, "bash <<< 'cd sub && node --test a.test.js'", 'echo "node --test tests/a.test.js" | bash',
    'echo node --test tests/a.test.js | sh -e', 'cat <<EOF | sh\nnode --test tests/a.test.js\nEOF', 'printf "%s" "node --test x" |& bash -s']) {
    assert.throws(() => 문법시험(블록스텝(본문)), /node --test/, 본문);
  }
  const 못봄 = 문법판정(한스텝('echo "node --test tests/a.test.js" | bash'), { 커밋파일: new Set() }).못봄;
  assert.ok(못봄.some((x) => /^syntax-check: 4번 줄: 파이프로 셸에 넘긴 node --test/.test(x)), JSON.stringify(못봄));
  // (3) 스크립트 파일 인자가 있으면 here-string은 입력 자료라 돌리지 않는다 · 셸이 아닌 쪽으로 넘긴 파이프 · 셸 -c는 표준입력을 읽지 않는다
  const 자료 = 문법시험(`jobs:\n  a:\n    steps:\n      - run: bash script.sh <<< 'node --test fake.test.js'\n      - run: node --test tests/a.test.js\n`);
  assert.deepEqual([[...자료.직접], 자료.못봄, 자료('fake.test.js')], [['tests/a.test.js'], undefined, false]);
  // here-string 안 일부 줄이 실패해도 먼저 확정한 직접 지정은 잃지 않는다 · 파이프 끝 서브셸 뒤 다른 명령에 파이프 상태가 새지 않는다
  const 부분hs = 문법시험(블록스텝(`bash -e <<< 'node --test ${직접시험}\ncd sub && node --test b.test.js'`));
  assert.deepEqual([...부분hs.직접], [직접시험]);
  assert.match(부분hs.못봄.join(), /cd 뒤의 node --test/);
  const 파이프서브 = 문법시험(블록스텝(`echo "node --test x" | (cat)\nbash -e <<< 'node --test ${직접시험}'`));
  assert.deepEqual([[...파이프서브.직접], 파이프서브.못봄], [[직접시험], undefined]);
  assert.throws(() => 문법시험(블록스텝('echo "node --test tests/a.test.js" | (bash)')), /파이프로 셸에 넘긴/);
  assert.deepEqual(읽어(블록스텝('echo "node --test x" | grep node\necho "node --test x" | bash -c "echo hi"\nnode --test tests/a.test.js')).직접, ['tests/a.test.js']);
});

test('8차 GA4 — Node 값 옵션(--report-filename 등 · _ 표기)은 다음 인자를 삼키고, 선택 값 · 불린 옵션은 시험 경로를 삼키지 않는다', () => {
  const 직접 = (글) => 노드인자(글).flatMap((r) => r.직접들);
  for (const 옵션 of ['--report-filename report.json', '--report_filename report.json', '--report-directory out', '--report-dir out', '--debug-port 9229',
    '--inspect-port 9229', '--config-file c.json', '--test-isolation none', '--test-random-seed 1', '--cpu-prof-dir out', '--heap-prof-name h',
    '--inspect', '--inspect-brk', '--experimental-default-config-file', '--watch', '--test-only']) {
    assert.deepEqual(직접(`node --test ${옵션} ${직접시험}`), [직접시험], 옵션);
  }
  assert.deepEqual(읽어(한스텝(`node --test --report-filename report.json ${직접시험}`)).직접, [직접시험]);
});

test('8차 GA5 — 무늬식의 ** 는 경로 조각 전체일 때만 / 를 넘는다(path.posix.matchesGlob과 같다) · 하위 시험의 로컬 전용 파일 읽기로 막지 않는다', () => {
  const 표 = [
    ['tests/**.test.js', 'tests/sub/a.test.js'], ['tests/**.test.js', 'tests/a.test.js'], ['tests/**/*.test.js', 'tests/sub/deep/a.test.js'],
    ['tests/**/*.test.js', 'tests/a.test.js'], ['tests/**', 'tests/sub/a.test.js'], ['tests/a**', 'tests/a/b'], ['tests/a**', 'tests/abc'],
    ['tests/***/a.test.js', 'tests/sub/deep/a.test.js'], ['tests/***/a.test.js', 'tests/sub/a.test.js'], ['**/a.test.js', 'x/y/a.test.js'],
    ['tests/**b/a.test.js', 'tests/x/b/a.test.js'],
  ];
  const 기대 = [false, true, true, true, true, false, true, false, true, true, false];
  assert.deepEqual(표.map(([무늬, p]) => 희소.무늬식(무늬, { 인용됨: true }).test(p)), 기대);
  if (typeof path.posix.matchesGlob === 'function') assert.deepEqual(표.map(([무늬, p]) => path.posix.matchesGlob(p, 무늬)), 기대, 'Node 글로브와 같다');
  // 희소판정: "tests/**.test.js"는 tests/sub/a.test.js를 돌지 않으니, 그 시험이 로컬 전용 파일을 읽어도 커밋없음으로 막지 않는다
  const yaml = 한스텝('node --test "tests/**.test.js"');
  const 판 = 문법판정(yaml, { 읽음: { 'tests/sub/a.test.js': ['tests/로컬.txt'], 'tests/a.test.js': ['tests/로컬2.txt'] },
    직접읽음: { 'tests/sub/a.test.js': ['tests/로컬.txt'], 'tests/a.test.js': ['tests/로컬2.txt'] }, 커밋파일: new Set(['tests/a.test.js', 'tests/sub/a.test.js']) });
  assert.deepEqual(판.걸림.map((x) => [x.시험, x.커밋없음]), [['tests/a.test.js', true]], JSON.stringify(판.걸림));
});

test('8차 GA6 — 중괄호 정수 범위는 BigInt로 펼쳐 멈춘다 · 0 채움 · 보폭 · 너무 넓으면 던진다', () => {
  const 직접 = (글) => 노드인자(글).flatMap((r) => r.직접들);
  assert.deepEqual(직접('node --test tests/seq-{9007199254740992..9007199254740993}.test.js'), ['tests/seq-9007199254740992.test.js', 'tests/seq-9007199254740993.test.js']);
  assert.deepEqual(직접('node --test tests/{01..03}.test.js'), ['tests/01.test.js', 'tests/02.test.js', 'tests/03.test.js']);
  assert.deepEqual(직접('node --test tests/{1..5..2}.test.js tests/{5..1..2}.test.js tests/{3..1}.test.js'),
    ['tests/1.test.js', 'tests/3.test.js', 'tests/5.test.js', 'tests/5.test.js', 'tests/3.test.js', 'tests/1.test.js', 'tests/3.test.js', 'tests/2.test.js', 'tests/1.test.js']);
  assert.deepEqual(직접('node --test tests/{-1..1}.test.js'), ['tests/-1.test.js', 'tests/0.test.js', 'tests/1.test.js']);
  assert.throws(() => 노드인자('node --test tests/{1..1000}.test.js'), /너무 넓다/);
  assert.throws(() => 노드인자('node --test tests/{1..99999999999999999999}.test.js'), /너무 넓다/);
  assert.deepEqual(직접('node --test tests/{1..5..0}.test.js').length, 5, 'bash는 보폭 0을 1로 본다(9차 GA4)');
  assert.equal(직접('node --test tests/{1..1000..10}.test.js').length, 100, '보폭으로 줄면 256개 안이다');
});

test('8차 실제 저장소 syntax-check.yml — 여전히 tests/*.test.js 무늬 · 직접 지정 tests/git-storage-check.test.cjs · 못봄 없음', () => {
  const 실제 = 문법시험(fs.readFileSync(path.join(ROOT, '.github/workflows/syntax-check.yml'), 'utf8'));
  assert.deepEqual([[...실제.직접], 실제.못봄], [['tests/git-storage-check.test.cjs'], undefined]);
  assert.deepEqual(['tests/a.test.js', 'tests/sub/a.test.js'].map(실제), [true, false]);
});

// ── 9차 재검수(아스트라 GA1~GA6) ──────────────────────────────────────────────────────────────

/** 직접 지정 시험이 커밋에서 지워졌을 때 시험없음으로 걸린 시험들(남길: 커밋에 있는 파일). */
const 지우면 = (yaml, 남길 = ['tests/a.test.js']) => 시험없음들(문법판정(yaml, { 커밋파일: new Set(남길) }));
/** 앞에 확정 스텝(node --test tests/a.test.js) 하나를 두고 본문 블록 스텝을 덧붙인 워크플로. */
const 두스텝 = (본문) => `jobs:\n  a:\n    steps:\n      - run: node --test tests/a.test.js\n      - name: x\n        run: |\n${본문.split('\n').map((l) => (l ? `          ${l}` : '')).join('\n')}\n`;

test('9차 GA1 — 산술 명령 (( … )) · 산술 확장 $(( … )) 안의 명령 치환도 읽고, 그 안의 cd는 서브셸이라 바깥에 새지 않는다', () => {
  for (const 본문 of [`(( $(node --test ${직접시험} >&2; echo $?) == 0 ))`, `x=$(( $(node --test ${직접시험} >&2; echo 1) + 1 ))`,
    `echo "$(( \`node --test ${직접시험} >&2; echo 1\` + 1 ))"`, `(( $(( $(node --test ${직접시험}; echo 1) )) ))`,
    `x=$((cd tools && :); node --test ${직접시험})`]) {
    const yaml = 블록스텝(본문);
    assert.deepEqual(읽어(yaml).직접, [직접시험], 본문);
    assert.deepEqual(지우면(yaml), [직접시험], 본문);
  }
  // 작은따옴표 안은 치환이 아니다 · 산술식 안의 cd는 서브셸이다
  assert.deepEqual(읽어(블록스텝(`(( '$(node --test tests/x.test.js)' ))\nnode --test tests/a.test.js`)).직접, ['tests/a.test.js']);
  const cd = 문법시험(블록스텝(`(( $(cd ..; echo 1) )); x=$(( $(cd ..; echo 1) ))\nnode --test ${직접시험}`));
  assert.deepEqual([[...cd.직접], cd.못봄], [[직접시험], undefined]);
});

test('9차 GA2 — 표준입력 셸은 마지막 fd 0 리다이렉션만 스크립트로 읽는다(3<<< · 3<<EOF는 fd 3 · 뒤의 < 가 덮는다 · 파이프보다 리다이렉션)', () => {
  // fd 3 here-string은 돌지 않는다 — 거짓 시험없음을 내지 않는다
  assert.throws(() => 문법시험(한스텝(`bash -e <<< ':' 3<<< 'node --test ${직접시험}'`)), /시험 파일을 못 찾았다/);
  assert.deepEqual(지우면(두스텝(`bash -e <<< ':' 3<<< 'node --test ${직접시험}'`)), []);
  // 0<<< 은 표준입력이다
  const 영 = 두스텝(`bash -e 0<<< 'node --test ${직접시험}'`);
  assert.deepEqual(읽어(영).직접, ['tests/a.test.js', 직접시험].sort());
  assert.deepEqual(지우면(영), [직접시험]);
  // 뒤의 < /dev/null · < 파일 · <&3 이 앞 <<< 을 덮는다
  for (const 본문 of ["bash -e <<< 'node --test fake.test.js' < /dev/null", "bash -e <<< 'node --test fake.test.js' <script.sh", "bash -e <<< 'node --test fake.test.js' 0<&3"]) {
    const r = 문법시험(두스텝(본문));
    assert.deepEqual([[...r.직접], r.못봄, r('fake.test.js')], [['tests/a.test.js'], undefined, false], 본문);
  }
  // 반대로 < 뒤에 다시 <<< 이 오면 그 here-string이 표준입력이다
  assert.deepEqual(읽어(두스텝(`bash -e < /dev/null <<< 'node --test ${직접시험}'`)).직접, ['tests/a.test.js', 직접시험].sort());
  // 셸의 표준입력 리다이렉션이 파이프 입력을 덮는다 · fd 3은 덮지 않는다
  const 덮음 = 문법시험(두스텝(`echo "node --test fake.test.js" | bash -e <<< ':'`));
  assert.deepEqual([[...덮음.직접], 덮음.못봄], [['tests/a.test.js'], undefined]);
  const 덮음둘 = 문법시험(두스텝('echo "node --test fake.test.js" | (bash -e < /dev/null)'));
  assert.deepEqual([[...덮음둘.직접], 덮음둘.못봄], [['tests/a.test.js'], undefined]);
  const 파이프 = 문법시험(두스텝(`echo "node --test tests/b.test.js" | bash -e 3<<< ':'`));
  assert.match(String(파이프.못봄), /파이프로 셸에 넘긴 node --test/);
  // fd 3 heredoc은 표준입력이 아니다 · fd 0 heredoc은 여전히 닫힌 실패
  const 셋heredoc = 문법시험(두스텝('bash -e 3<<EOF\nnode --test fake.test.js\nEOF'));
  assert.deepEqual([[...셋heredoc.직접], 셋heredoc.못봄], [['tests/a.test.js'], undefined]);
  assert.match(String(문법시험(두스텝('bash -e <<EOF\nnode --test fake.test.js\nEOF')).못봄), /heredoc 안의 node --test/);
  assert.match(String(문법시험(두스텝('bash -e 3<<A <<B\n:\nA\nnode --test fake.test.js\nB')).못봄), /heredoc 안의 node --test/, '두 번째 heredoc이 표준입력');
  assert.equal(문법시험(두스텝('bash -e <<A 3<<B\n:\nA\nnode --test fake.test.js\nB')).못봄, undefined, 'fd 3 heredoc은 보지 않는다');
  // 나무: here-string 토큰에 fd를 남기고, 최종표준입력은 마지막 fd 0만 가리킨다
  const [c] = 희소.셸명령나누기("bash <<< 'a' 3<<< 'b'");
  assert.deepEqual([c.herestring들.map((t) => [t.값, t.fd]), c.최종표준입력.종류, c.최종표준입력.토큰.값], [[['a', '0'], ['b', '3']], 'herestring', 'a']);
});

test('9차 GA3 — 워크플로 스키마 경로(jobs.<id>.steps · 맨 위 조각)만 스텝이다 · matrix · env · with 아래 steps · defaults.run은 자료다', () => {
  const 글들 = (yaml) => 희소.run블록들(yaml).map((b) => [b.글, b.작업폴더]);
  const 매트릭스 = 'jobs:\n  a:\n    strategy:\n      matrix:\n        "steps":\n          - run: node --test tests/not-scheduled.test.js\n        defaults:\n          run:\n            working-directory: bad\n'
    + '    env:\n      steps:\n        - run: node --test tests/not-scheduled.test.js\n    steps:\n      - uses: x/y@v1\n        with:\n          steps:\n            - run: node --test tests/not-scheduled.test.js\n'
    + '      - run: node --test tests/a.test.js\n';
  assert.deepEqual(글들(매트릭스), [['node --test tests/a.test.js', '.']]);
  const r = 문법시험(매트릭스);
  assert.deepEqual([[...r.직접], r.못봄, r('tests/not-scheduled.test.js')], [['tests/a.test.js'], undefined, false]);
  for (const 키 of ['strategy:\n      matrix:\n        steps:', 'outputs:\n      steps:', 'env:\n      steps:']) {
    assert.deepEqual(글들(`jobs:\n  a:\n    ${키}\n          - run: node --test tests/not.test.js\n    steps:\n      - run: b\n`), [['b', '.']], 키);
  }
  assert.deepEqual(글들('on:\n  push:\n    steps:\n      - run: node --test tests/not.test.js\njobs:\n  a:\n    steps:\n      - run: b\n'), [['b', '.']]);
  // 블록이 아닌 steps: 오류는 jobs.<id>.steps · 맨 위 steps에만
  assert.deepEqual(글들('jobs:\n  a:\n    strategy:\n      matrix:\n        steps: [a, b]\n    env: { steps: "1" }\n    steps:\n      - run: b\n'), [['b', '.']]);
  assert.deepEqual(글들('jobs:\n  a:\n    env:\n      steps: "1"\n    steps:\n      - run: b\n'), [['b', '.']]);
  assert.throws(() => 희소.run블록들('jobs:\n  a:\n    steps: [a]\n'), /steps 값/);
  assert.throws(() => 희소.run블록들('steps: *s\n'), /steps 값/);
  // defaults.run — 맨 위 · jobs.<id>만 물려준다
  assert.deepEqual(글들('defaults:\n  run:\n    working-directory: top\njobs:\n  a:\n    strategy:\n      matrix:\n        defaults:\n          run:\n            working-directory: bad\n    steps:\n      - run: b\n'), [['b', 'top']]);
  assert.deepEqual(글들('jobs:\n  a:\n    defaults:\n      run:\n        working-directory: sub\n    steps:\n      - run: b\n  c:\n    steps:\n      - run: d\n'), [['b', 'sub'], ['d', '.']]);
  assert.deepEqual(글들('jobs:\n  a:\n    with:\n      defaults:\n        run:\n          working-directory: bad\n    steps:\n      - run: b\n'), [['b', '.']]);
});

test('9차 GA4 — 중괄호 보폭 0은 bash처럼 1이다 · 영문 한 글자 범위 {a..c}도 펼친다', () => {
  const 직접 = (글) => 노드인자(글).flatMap((r) => r.직접들);
  const yaml = 한스텝('node --test tests/sample-{1..3..0}.test.js');
  assert.deepEqual(읽어(yaml).직접, ['tests/sample-1.test.js', 'tests/sample-2.test.js', 'tests/sample-3.test.js']);
  assert.deepEqual(지우면(yaml, ['tests/sample-1.test.js', 'tests/sample-3.test.js']), ['tests/sample-2.test.js']);
  assert.deepEqual(직접('node --test tests/{3..1..0}.test.js'), ['tests/3.test.js', 'tests/2.test.js', 'tests/1.test.js']);
  assert.deepEqual(직접('node --test tests/{a..c}.test.js'), ['tests/a.test.js', 'tests/b.test.js', 'tests/c.test.js']);
  assert.deepEqual(직접('node --test tests/{a..e..2}.test.js tests/{C..A}.test.js tests/{a..c..0}.test.js tests/{e..a..-2}.test.js'),
    ['tests/a.test.js', 'tests/c.test.js', 'tests/e.test.js', 'tests/C.test.js', 'tests/B.test.js', 'tests/A.test.js',
      'tests/a.test.js', 'tests/b.test.js', 'tests/c.test.js', 'tests/e.test.js', 'tests/c.test.js', 'tests/a.test.js']);
  assert.deepEqual(직접('node --test "tests/{a..c}.test.js"'), ['tests/{a..c}.test.js'], '따옴표 안은 펼치지 않는다');
});

test('9차 GA5 — case … esac: 패턴의 ( · | · ) 는 서브셸 · 파이프가 아니고 패턴 낱말은 명령이 아니다 · 몸의 cd는 그대로 센다', () => {
  // 패턴 앞 ( 는 선택 괄호라 패턴은 ) 하나로 닫힌다 — bash에서 「(a|yes))」는 문법 오류다
  for (const 본문 of [`(case yes in yes) cd .. ;; esac); node --test ${직접시험}`, `(case yes in (a|yes) cd .. ;; esac); node --test ${직접시험}`,
    `(case yes in\n  a|yes)\n    cd ..\n    ;;\nesac)\nnode --test ${직접시험}`, `case cd in cd) : ;; esac; node --test ${직접시험}`,
    `case x in (cd|pushd) : ;; *) : ;& esac; node --test ${직접시험}`, `(case in in in) cd .. ;; esac); node --test ${직접시험}`,
    `(case x in esac); case y in esac; node --test ${직접시험}`]) {
    const r = 문법시험(블록스텝(본문));
    assert.deepEqual([[...r.직접], r.못봄], [[직접시험], undefined], 본문);
    assert.deepEqual(지우면(블록스텝(본문)), [직접시험], 본문);
  }
  // 몸의 cd는 현재 셸(또는 그 서브셸 안)을 바꾼다 — 닫힌 실패
  for (const 본문 of ['case yes in yes) cd .. ;; esac; node --test tests/a.test.js', '(case yes in yes) cd ..; node --test tests/a.test.js ;; esac)',
    'case x in a) case y in b) : ;; esac; cd .. ;; esac\nnode --test tests/a.test.js']) {
    assert.throws(() => 문법시험(블록스텝(본문)), /cd 뒤의 node --test/, 본문);
  }
  // case 몸 안의 node --test도 읽는다(머리 · 패턴 낱말은 명령으로 남지 않는다)
  assert.deepEqual(셸값('case "$x" in *) node --test tests/a.test.js ;; esac'), [['node', '--test', 'tests/a.test.js'], ['esac']]);
  assert.deepEqual(노드인자('case $x in\n  a|b)\n    node --test tests/b.test.js;;\nesac\nnode --test tests/c.test.js').flatMap((r) => r.직접들), ['tests/b.test.js', 'tests/c.test.js']);
});

test('9차 GA6 — 바깥 셸이 만드는 동적 스크립트(bash <<< "$S" · bash -c "$S")와 안쪽 동적 실행어는 못봄이다 · 정적 큰따옴표 · 이스케이프는 읽는다', () => {
  for (const 본문 of ['bash -e <<< "$SCRIPT"', 'bash -e <<< $SCRIPT', "bash -e <<< '$SCRIPT'", 'bash -c "$SCRIPT"', 'bash -c "$(cat s.sh)"',
    "bash -e <<< 'eval \"$SCRIPT\"'", 'bash -e <<< "${{ inputs.script }}"', "bash -e <<< 'echo hi # ${{ inputs.tail }}'", 'sh <<< "`cat s`"']) {
    const yaml = 두스텝(`node --test ${직접시험}\n${본문}`);
    const r = 문법시험(yaml);
    assert.deepEqual([...r.직접], ['tests/a.test.js', 직접시험], 본문);
    assert.ok(r.못봄 && r.못봄.some((x) => /동적/.test(x)), `${본문} — ${JSON.stringify(r.못봄)}`);
    assert.deepEqual(지우면(yaml), [직접시험], `${본문} — 앞 정상 시험 검사는 남는다`);
  }
  // 정적 큰따옴표 · 작은따옴표 안 $HOME(안쪽 셸의 echo 인자) · 이스케이프한 \$ 는 거짓 못봄을 내지 않는다
  const 정적 = 두스텝(`bash -e <<< "node --test ${직접시험}"`);
  assert.deepEqual(읽어(정적).직접, ['tests/a.test.js', 직접시험].sort());
  assert.deepEqual(지우면(정적), [직접시험]);
  for (const 본문 of ["bash -e <<< 'echo \"$HOME\"'", 'bash -e <<< "echo \\$HOME"', "bash -c 'echo $HOME'", "bash -c 'x=$(pwd); echo $x'"]) {
    const r = 문법시험(두스텝(본문));
    assert.deepEqual([[...r.직접], r.못봄], [['tests/a.test.js'], undefined], 본문);
  }
  // 토큰의 바깥동적 표시 — 작은따옴표 · $'…' · 이스케이프는 켜지 않는다
  const 동적 = 희소.셸명령나누기("x \"$A\" '$B' $'$C' \\$D \"\\$E\" ${F} $(g) `h` \"${{ i }}\" $1 plain").find((c) => c[0].값 === 'x').map((t) => t.바깥동적);
  assert.deepEqual(동적, [false, true, false, false, false, false, true, true, true, true, true, false]);
});
