'use strict';

// CI 희소 체크아웃 검사(tools/lib/희소읽기.cjs · 관련시험.js 돌리기 · 일꾼 응답, 2026-12-07) — 임시 git 저장소와 지어낸 워크플로로 본다.
// 실제 저장소에서는 세 워크플로 파일과 조건부 등록부만 읽는다(줄 꼴이 바뀌면 검사가 말없이 못 보게 되므로 여기서 먼저 깨지게).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { execFileSync, spawnSync } = require('node:child_process');

const 희소 = require('../tools/lib/희소읽기.cjs');
const 관련 = require('../tools/관련시험.js');
const 일꾼 = require('../tools/일꾼시험.js');
const { 희소단계들 } = require('../tools/ci읽기대조.cjs');

const ROOT = path.resolve(__dirname, '..');

/** 저장소 체크아웃 한 단계의 워크플로 글. 덧: sparse 블록 뒤에 붙일 줄(시험을 고르는 줄). */
const 체크아웃 = (규칙들, { 원뿔끔 = true, 덧 = '' } = {}) => [
  'name: x', 'jobs:', '  a:', '    steps:', '      - uses: actions/checkout@v5', '        with:', '          persist-credentials: false',
  ...(원뿔끔 ? ['          sparse-checkout-cone-mode: false'] : []), '          sparse-checkout: |', ...규칙들.map((r) => `            ${r}`), '', 덧,
].join('\n');
const 문법덧 = '      - run: node --test --test-reporter=tap tests/*.test.js 2>&1 | tee "$log"\n';

function 저장소(t, 파일) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-희소읽기-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  for (const [p, v] of Object.entries({ 'README.md': '시험\n', ...파일 })) {
    fs.mkdirSync(path.dirname(path.join(폴더, p)), { recursive: true });
    fs.writeFileSync(path.join(폴더, p), v);
  }
  const g = (...a) => execFileSync('git', ['-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', ...a], { cwd: 폴더, stdio: 'pipe' });
  g('init', '-q', '-b', 'master');
  g('add', '-A');
  g('commit', '-q', '-m', '바탕');
  return 폴더;
}
function 임시(t) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-희소기록-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  return 폴더;
}
const 기록쓰기 = (폴더, 기록들) => 기록들.forEach((r, i) => fs.writeFileSync(path.join(폴더, `${r.pid}-${i}.json`), JSON.stringify(r)));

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
  assert.deepEqual(희소.희소판정({ root, 흐름글읽기 }), { 걸림: [], 못봄: [] }, '읽은 시험이 없으면 워크플로도 읽지 않는다');
});

test('돌리기 — 고른 시험이 CI가 받지 않는 추적 파일을 읽으면 파일 이름과 고칠 길을 내고 실패시킨다 · 이번 push의 새 파일도 센다 · 끄면 그대로', (t) => {
  const root = 저장소(t, {
    '.github/workflows/syntax-check.yml': 체크아웃(['/*', '!*.[wW][aA][sS][mM]', '/keep/**'], { 덧: 문법덧 }),
    'tests/읽음.test.js': "const fs = require('node:fs'), path = require('node:path');\nrequire('node:test')('읽는다', () => { fs.readFileSync(path.join(__dirname, '..', 'src', 'w.wasm')); fs.readFileSync(path.join(__dirname, '..', 'keep', 'k.wasm')); });\n",
    'tests/안읽음.test.js': "require('node:test')('나열만 한다', () => { require('node:fs').readdirSync(require('node:path').join(__dirname, '..', 'src')); });\n",
    'src/w.wasm': 'w', 'keep/k.wasm': 'k',
  });
  const 깨짐 = 관련.돌리기({ root, 시험: ['tests/읽음.test.js', 'tests/안읽음.test.js'], 자리: false });
  assert.equal(깨짐.통과함, false, JSON.stringify(깨짐));
  assert.equal(깨짐.통과, 2, '시험 자체는 이 PC에서 통과한다');
  assert.deepEqual(깨짐.희소.걸림.map((x) => [x.흐름, x.시험, x.파일들]), [['syntax-check', 'tests/읽음.test.js', ['src/w.wasm']]]);
  assert.match(깨짐.이유, /tests\/읽음\.test\.js가 syntax-check CI의 희소 체크아웃이 받지 않는 파일을 읽는다\(src\/w\.wasm\) — \.github\/workflows\/syntax-check\.yml의 sparse-checkout 예외 줄에 더하거나 시험이 읽지 않게 하라/);
  assert.deepEqual(깨짐.실패.map((x) => x.파일), ['tests/읽음.test.js']);
  assert.equal(관련.시간만넘김(깨짐), false);
  const 안 = 관련.돌리기({ root, 시험: ['tests/안읽음.test.js'], 자리: false });
  assert.equal(안.통과함, true, JSON.stringify(안));
  assert.equal(안.희소, undefined);
  assert.equal(안.이유, undefined, '걸린 것도 못 본 것도 없으면 결과를 바꾸지 않는다');
  // 이번 push로 처음 들어가는 파일은 아직 추적 밖이지만 CI에는 있다 — 새파일로 넘긴 것만 센다
  fs.writeFileSync(path.join(root, 'src', '새.wasm'), 'n');
  fs.writeFileSync(path.join(root, 'tests', '새.test.js'), "require('node:test')('새', () => { require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', '새.wasm')); });\n");
  const 새 = 관련.돌리기({ root, 시험: ['tests/새.test.js'], 새파일: ['src/새.wasm', 'tests/새.test.js'], 자리: false });
  assert.deepEqual(새.희소?.걸림.map((x) => x.파일들), [['src/새.wasm']], JSON.stringify(새));
  assert.equal(관련.돌리기({ root, 시험: ['tests/새.test.js'], 자리: false }).통과함, true, '추적 밖 파일(임시 결과물 따위)은 세지 않는다');
  process.env.SYNK_희소읽기 = '끔';
  try { assert.equal(관련.돌리기({ root, 시험: ['tests/읽음.test.js'], 자리: false }).통과함, true); } finally { delete process.env.SYNK_희소읽기; }
});

test('돌리기 — 읽기 기록 임시 폴더를 못 만들면 시험만 돌고 막지 않되, 못 봤다고 이유에 적는다', (t) => {
  const root = 저장소(t, {
    '.github/workflows/syntax-check.yml': 체크아웃(['/*', '!*.[wW][aA][sS][mM]'], { 덧: 문법덧 }),
    'tests/읽음.test.js': "require('node:test')('읽는다', () => { require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'w.wasm')); });\n",
    'src/w.wasm': 'w',
  });
  const 원래 = fs.mkdtempSync;
  let 막음 = 0;
  // 희소 읽기 기록 폴더만 실패시킨다(시험 몰이가 쓰는 다른 임시 폴더는 그대로)
  fs.mkdtempSync = function (앞, ...rest) {
    if (String(앞).includes('synk-희소읽기-')) { 막음++; throw Object.assign(new Error('디스크가 가득 찼다'), { code: 'ENOSPC' }); }
    return 원래.call(this, 앞, ...rest);
  };
  let r;
  try { r = 관련.돌리기({ root, 시험: ['tests/읽음.test.js'], 자리: false }); } finally { fs.mkdtempSync = 원래; }
  assert.equal(막음, 1);
  assert.equal(r.통과함, true, JSON.stringify(r));
  assert.equal(r.희소, undefined);
  assert.match(r.이유, /CI 희소 읽기 못 봄\(막지 않음\): 읽기 기록 임시 폴더를 못 만들었다\(ENOSPC\)/);
});

/** 일꾼 서버 답(tools/일꾼시험.js 응답읽기가 돌려주는 꼴) — 시험 하나가 통과한 판. */
function 일꾼답(읽음) {
  const tap = ['TAP version 13', 'ok 1 - 서버', '1..1', '# tests 1', '# suites 0', '# pass 1', '# fail 0', '# cancelled 0', '# skipped 0', '# todo 0', '# duration_ms 1', ''].join('\n');
  const 장부글 = [{ 몰이판: 1, 수: 1 }, { 번호: 0, 시작: true }, { 번호: 0, 종료: 0, 신호: null }, { 끝: true }].map((x) => `${JSON.stringify(x)}\n`).join('');
  return { 몰이: { status: 0, signal: null }, 장부글, taps: { 0: tap }, 환경: [], 초: 1, ...(읽음 ? { 읽음 } : {}) };
}

test('돌리기 — 일꾼 서버가 보낸 시험별 읽음도 대고, 읽음이 없으면 못 봄으로만 적는다 · 응답읽기는 꼴이 다른 읽음만 버린다', (t) => {
  const root = 저장소(t, {
    '.github/workflows/syntax-check.yml': 체크아웃(['/*', '!*.[wW][aA][sS][mM]'], { 덧: 문법덧 }),
    'tests/서버.test.js': "require('node:test')('서버', () => {});\n", 'src/w.wasm': 'w',
  });
  const 시험 = ['tests/서버.test.js'];
  const 걸림 = 관련.돌리기({ root, 시험, 자리: false, 일꾼: { 실행: () => 일꾼답({ 읽음: { [시험[0]]: ['src/w.wasm', 'src/없는.js'] }, 인자: {}, 본: 시험 }) } });
  assert.equal(걸림.통과함, false, JSON.stringify(걸림));
  assert.deepEqual(걸림.희소.걸림.map((x) => x.파일들), [['src/w.wasm']]);
  const 모름 = 관련.돌리기({ root, 시험, 자리: false, 일꾼: { 실행: () => 일꾼답(null) } });
  assert.equal(모름.통과함, true, JSON.stringify(모름));
  assert.match(모름.이유, /CI 희소 읽기 못 봄\(막지 않음\): syntax-check: 일꾼 서버가 읽기 기록을 보내지 않아 시험 1개\(tests\/서버\.test\.js\)의 읽기를 못 봤다/);
  const 자료 = (값) => zlib.gzipSync(Buffer.from(JSON.stringify(값))).toString('base64');
  const 판 = (값) => 일꾼.응답읽기({ stdout: `@@결과 0\n${자료({ 장부: '', taps: {}, 환경: null, ...값 })}\n@@끝\n`, stderr: '', status: 0 }, 1);
  const 좋은 = { 읽음: { 'tests/a.test.js': ['a.wasm'] }, 인자: {}, 본: ['tests/a.test.js'] };
  assert.deepEqual(판({ 읽음: 좋은 }).읽음, 좋은);
  for (const 나쁜 of [{ 읽음: { a: [1] }, 인자: {}, 본: [] }, { 읽음: {}, 본: [] }, { 읽음: {}, 인자: {}, 본: 'a' }, '글', null]) {
    const r = 판({ 읽음: 나쁜 });
    assert.equal(r.되돌림, undefined, JSON.stringify(나쁜));
    assert.equal(r.읽음, undefined, JSON.stringify(나쁜));
  }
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
