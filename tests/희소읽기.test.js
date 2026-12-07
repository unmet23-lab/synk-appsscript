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
  assert.deepEqual(희소.희소판정({ root, 흐름글읽기 }), { 걸림: [], 못봄: [], 오래됨: [] }, '읽은 시험이 없으면 워크플로도 읽지 않는다');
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

// ── 12-07 검수 지적 반영(아스트라 GA1~GA4 · 클로드 CA2) ──────────────────────────────────────────

const 조건부덧 = '        include:\n          - os: windows-latest\n            route: windows\n';
const 커밋하기 = (root, 글) => {
  const g = (...a) => execFileSync('git', ['-c', 'user.name=시험', '-c', 'user.email=t@example.invalid', ...a], { cwd: root, encoding: 'utf8', stdio: 'pipe' });
  g('add', '-A');
  g('commit', '-q', '-m', 글);
  return g('rev-parse', 'HEAD').trim();
};

test('GA1 · GA2 돌리기 — 희소 규칙 · 등록부 · 추적 목록은 실제로 올릴 커밋(머리 · 일꾼.머리)에서 읽는다 · 서버가 그 커밋에서 읽은 실패는 면제없음이다', (t) => {
  const 흐름글 = (예외) => 체크아웃(['/*', '!*.[wW][aA][sS][mM]', ...(예외 ? ['/src/w.wasm'] : [])], { 덧: 조건부덧 });
  const 등록 = (있음) => JSON.stringify({ cases: 있음 ? [{ file: 'tests/조건.test.cjs', route: 'windows' }] : [] });
  const root = 저장소(t, {
    '.github/workflows/conditional-qa.yml': 흐름글(false), 'tools/conditional-qa/cases.json': 등록(true), 'src/w.wasm': 'w',
    'tests/조건.test.cjs': "require('node:test')('읽는다', () => { require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'w.wasm')); });\n",
  });
  const 시험 = ['tests/조건.test.cjs'];
  const 머리1 = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  // 작업본에서만 예외 줄을 더하고 등록부에서도 뺐다 — 올릴 커밋에는 둘 다 없다
  fs.writeFileSync(path.join(root, '.github/workflows/conditional-qa.yml'), 흐름글(true));
  fs.writeFileSync(path.join(root, 'tools/conditional-qa/cases.json'), 등록(false));
  assert.equal(관련.돌리기({ root, 시험, 자리: false }).통과함, true, '머리가 없으면 예전처럼 작업본 규칙을 쓴다');
  const 막힘 = 관련.돌리기({ root, 시험, 자리: false, 머리: 머리1 });
  assert.equal(막힘.통과함, false, JSON.stringify(막힘));
  assert.deepEqual(막힘.희소.걸림.map((x) => [x.흐름, x.시험, x.파일들]), [['conditional-qa', 'tests/조건.test.cjs', ['src/w.wasm']]]);
  assert.equal(막힘.면제없음, undefined, '이 PC 작업본에서만 본 읽기는 확정이 아니다(남의 미커밋 면제를 가를 수 있다)');
  assert.ok(막힘[관련.희소기록표], '다시 판정할 재료를 붙인다');
  assert.equal(JSON.stringify(막힘).includes('원본'), false, '재료는 JSON에 나오지 않는다');
  // 일꾼.머리로도 같은 커밋을 쓴다 — 서버가 그 커밋에서 읽었다고 보낸 파일이 걸리면 면제없음
  const 서버 = 관련.돌리기({ root, 시험, 자리: false, 일꾼: { 머리: 머리1, 실행: () => 일꾼답({ 읽음: { [시험[0]]: ['src/w.wasm'] }, 인자: {}, 본: 시험 }) } });
  assert.equal(서버.통과함, false, JSON.stringify(서버));
  assert.equal(서버.면제없음, true, '서버 확정 읽기 · 커밋 규칙으로 걸린 실패는 면제없음');
  // 반대: 커밋에는 예외 줄이 있고 작업본에서만 뺐다 — 커밋 규칙으로 통과한다
  const 머리2 = 커밋하기(root, '예외 줄');
  fs.writeFileSync(path.join(root, '.github/workflows/conditional-qa.yml'), 흐름글(false));
  fs.writeFileSync(path.join(root, 'tools/conditional-qa/cases.json'), 등록(true));
  assert.equal(관련.돌리기({ root, 시험, 자리: false }).통과함, false, '작업본 규칙이면 걸린다');
  const 통과 = 관련.돌리기({ root, 시험, 자리: false, 머리: 머리2 });
  assert.equal(통과.통과함, true, JSON.stringify(통과));
  assert.equal(통과.이유, undefined);
  // 희소다시판정 — 같은 재료를 머리1(예외 없음)에 다시 대면 걸린다
  const 다시 = 관련.희소다시판정(통과[관련.희소기록표], { root, 커밋: 머리1 });
  assert.equal(다시.통과함, false, JSON.stringify(다시));
  assert.equal(다시[관련.희소기록표].커밋, 머리1);
});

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

test('GA3 돌리기 — 이 PC에서 돈 시험의 읽기 기록이 비면 못 봄으로 적는다(막지 않음)', (t) => {
  const root = 저장소(t, {
    '.github/workflows/syntax-check.yml': 체크아웃(['/*', '!*.[wW][aA][sS][mM]'], { 덧: 문법덧 }),
    'tests/읽음.test.js': "require('node:test')('읽는다', () => { require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'w.wasm')); });\n",
    'src/w.wasm': 'w',
  });
  const 원래 = 희소.시험읽음;
  희소.시험읽음 = () => ({ 읽음: {}, 인자: {}, 본: [] });
  let r;
  try { r = 관련.돌리기({ root, 시험: ['tests/읽음.test.js'], 자리: false }); } finally { 희소.시험읽음 = 원래; }
  assert.equal(r.통과함, true, JSON.stringify(r));
  assert.match(r.이유, /CI 희소 읽기 못 봄\(막지 않음\): syntax-check: 이 PC에서 읽기 기록을 얻지 못해 시험 1개\(tests\/읽음\.test\.js\)의 읽기를 못 봤다/);
  // 희소판정 단위: 로컬모름만 있어도 워크플로를 읽는다 · 서버 모름 문구는 그대로
  const 흐름글읽기 = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const 판 = 희소.희소판정({ root, 모름: ['tests/a.test.js'], 로컬모름: ['tests/b.test.js', 'tests/c.test.js', 'tests/d.test.js'], 흐름글읽기 });
  assert.deepEqual(판.못봄, [
    'syntax-check: 일꾼 서버가 읽기 기록을 보내지 않아 시험 1개(tests/a.test.js)의 읽기를 못 봤다',
    'syntax-check: 이 PC에서 읽기 기록을 얻지 못해 시험 3개(tests/b.test.js, tests/c.test.js …)의 읽기를 못 봤다',
  ]);
});

test('GA4 SYNK_희소읽기=끔 — 일꾼 서버 요청까지 전한다(희소읽기: false → SPARSE_TRACE=0 → 시험.sh가 기록기를 붙이지 않고 묶지 않는다)', (t) => {
  const root = 저장소(t, { '.github/workflows/syntax-check.yml': 체크아웃(['/*'], { 덧: 문법덧 }), 'tests/서버.test.js': "require('node:test')('서버', () => {});\n" });
  const 받은 = [];
  const 가짜 = { 실행: (입력) => { 받은.push(입력.희소읽기); return 일꾼답({ 읽음: {}, 인자: {}, 본: ['tests/서버.test.js'] }); } };
  관련.돌리기({ root, 시험: ['tests/서버.test.js'], 자리: false, 일꾼: 가짜 });
  process.env.SYNK_희소읽기 = '끔';
  try { 관련.돌리기({ root, 시험: ['tests/서버.test.js'], 자리: false, 일꾼: 가짜 }); } finally { delete process.env.SYNK_희소읽기; }
  assert.deepEqual(받은, [true, false]);
  // 일꾼시험.실행 → 머리말의 SPARSE_TRACE
  const 머리말 = (입력, 끔) => {
    let 글 = null;
    const 돌림 = (cmd, args, opts) => { 글 = opts.input; return { status: 255, stdout: '', stderr: '시험' }; };
    if (끔) process.env.SYNK_희소읽기 = '끔';
    try { 일꾼.실행({ 주소: 'x', 작업: 'j', 머리: 'abc', ssh인자: () => [], 시험: ['tests/a.test.js'], 한도ms: 60000, 돌림, ...입력 }); } finally { delete process.env.SYNK_희소읽기; }
    return 글.split('\n').filter((줄) => 줄.startsWith('SPARSE_TRACE='));
  };
  assert.deepEqual(머리말({ 희소읽기: false }), ['SPARSE_TRACE=0']);
  assert.deepEqual(머리말({ 희소읽기: true }), ['SPARSE_TRACE=1']);
  assert.deepEqual(머리말({}, true), ['SPARSE_TRACE=0'], '희소읽기를 안 주면 이 PC의 SYNK_희소읽기를 따른다');
  assert.deepEqual(머리말({}), ['SPARSE_TRACE=1']);
  // 시험.sh — 기록기 붙이기 블록을 그대로 bash로 돌린다. SPARSE_TRACE=0이면 $jd/읽기가 없어 뒤의 읽기 묶기도 건너뛴다
  const 글 = fs.readFileSync(path.join(ROOT, 'tools', '일꾼', '시험.sh'), 'utf8').replace(/\r\n/g, '\n');
  const 블록 = /\ntrace=\(\)\n(if [^\n]*\n[^\n]*\nfi)\n/.exec(글);
  assert.ok(블록, '기록기 붙이기 블록을 찾는다');
  assert.match(블록[1], /^if \[ "\$\{SPARSE_TRACE:-1\}" != "0" \] && /);
  assert.match(글, /\nif \[ -d "\$jd\/읽기" \]; then\n/, '읽기 묶기는 $jd/읽기가 있을 때만');
  const 자리 = 임시(t);
  fs.mkdirSync(path.join(자리, 's', 'tools', 'lib'), { recursive: true });
  fs.writeFileSync(path.join(자리, 's', 'tools', 'lib', '희소읽기.cjs'), '');
  fs.writeFileSync(path.join(자리, 's', 'tools', 'ci읽기기록.cjs'), '');
  const 슬래시 = (p) => p.split(path.sep).join('/');
  const 돌려보기 = (값) => {
    const jd = path.join(자리, `jd-${값 || '없음'}`);
    const 글 = `s='${슬래시(path.join(자리, 's'))}'\njd='${슬래시(jd)}'\n${값 === null ? '' : `SPARSE_TRACE=${값}\n`}trace=()\n${블록[1]}\necho "수=\${#trace[@]}"\n`;
    const p = spawnSync('git', ['-c', 'alias.worker-bash=!bash -s', 'worker-bash'], { cwd: 자리, input: 글, encoding: 'utf8' });
    assert.equal(p.status, 0, p.stderr);
    return [p.stdout.trim(), fs.existsSync(path.join(jd, '읽기'))];
  };
  assert.deepEqual(돌려보기('0'), ['수=0', false]);
  assert.deepEqual(돌려보기('1'), ['수=2', true]);
  assert.deepEqual(돌려보기(null), ['수=2', true], '옛 PC가 SPARSE_TRACE를 안 보내면 예전처럼 붙인다');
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

test('CA2 돌리기 — 시험이 execSync · shell: true로 띄운 자식 Node가 CI가 받지 않는 파일을 읽으면 잡는다', (t) => {
  const 도구 = (이름) => `require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', '${이름}'));\n`;
  const root = 저장소(t, {
    '.github/workflows/syntax-check.yml': 체크아웃(['/*', '!*.[wW][aA][sS][mM]'], { 덧: 문법덧 }),
    'tools/읽기1.js': 도구('w.wasm'), 'tools/읽기2.js': 도구('v.wasm'), 'src/w.wasm': 'w', 'src/v.wasm': 'v',
    'tests/셸.test.js': [
      "const cp = require('node:child_process'), path = require('node:path');",
      "const 뿌리 = path.join(__dirname, '..');",
      "require('node:test')('셸로 띄운다', () => {",
      "  cp.execSync(`\"${process.execPath}\" tools/읽기1.js`, { cwd: 뿌리, stdio: 'ignore' });",
      "  const r = cp.spawnSync(`\"${process.execPath}\"`, ['tools/읽기2.js'], { cwd: 뿌리, shell: true, stdio: 'ignore' });",
      "  if (r.status !== 0) throw new Error('자식 실패 ' + r.status);",
      '});', '',
    ].join('\n'),
  });
  const r = 관련.돌리기({ root, 시험: ['tests/셸.test.js'], 자리: false });
  assert.equal(r.통과함, false, JSON.stringify(r));
  assert.deepEqual(r.희소?.걸림.map((x) => [x.시험, x.파일들]), [['tests/셸.test.js', ['src/v.wasm', 'src/w.wasm']]], JSON.stringify(r));
});

// ── 올리기 통합(임시 bare 원격 · 공용 작업본 · 워크트리, tests/바로올리기_시간넘김.test.js와 같은 꼴) ──

const 바로올리기 = require('../tools/바로올리기.js');
const 저장정책 = fs.readFileSync(path.join(ROOT, 'tools', 'git-storage-policy.json'), 'utf8');

const 임시전역설정 = path.join(os.tmpdir(), 'synk-baro-test-no-global-config');
const 처음GIT전역 = process.env.GIT_CONFIG_GLOBAL;
/** 올리기판을 쓴 하위 시험이 끝난 뒤 — 임시 git 환경이 남아 있지 않다(12-07 GA3: t.after가 쌓여 거꾸로 되돌려지면 임시 경로가 남았다). */
const 환경되돌림확인 = () => {
  assert.notEqual(process.env.GIT_CONFIG_GLOBAL, 임시전역설정, '임시 GIT_CONFIG_GLOBAL이 남지 않는다');
  assert.equal(process.env.GIT_CONFIG_GLOBAL, 처음GIT전역, 'GIT_CONFIG_GLOBAL이 원래 값으로 돌아온다');
};

/** 올리기 판 — 실제 git 환경(전역 설정 · 훅)을 끊고 끝나면 되돌린다. 한 시험에서 여러 판을 쓰면 판마다 하위 시험(t.test)으로 감싸
 *  그 하위 시험이 끝날 때 바로 되돌린다(12-07 GA3). */
function 올리기판(t, 파일) {
  const 옛env = { ...process.env };
  for (const k of Object.keys(process.env)) if (/^GIT_/.test(k)) delete process.env[k];
  Object.assign(process.env, {
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: 임시전역설정,
    GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: '시험', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: '시험', GIT_COMMITTER_EMAIL: 'test@example.invalid',
  });
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-희소올리기-'));
  t.after(() => {
    for (const k of Object.keys(process.env)) if (!(k in 옛env)) delete process.env[k];
    Object.assign(process.env, 옛env);
    fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 });
  });
  const git = (cwd, ...a) => execFileSync('git', ['-c', 'core.quotepath=false', ...a], { cwd, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  const 쓰기 = (곳, p, v) => { fs.mkdirSync(path.dirname(path.join(곳, p)), { recursive: true }); fs.writeFileSync(path.join(곳, p), v); };
  const 원격 = path.join(뿌리, 'origin.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'master', 원격], { stdio: 'pipe' });
  const 공용 = path.join(뿌리, '공용');
  fs.mkdirSync(공용);
  git(공용, 'init', '-q', '-b', 'master');
  git(공용, 'config', 'core.autocrlf', 'false');
  git(공용, 'config', 'extensions.worktreeConfig', 'true');
  for (const [p, v] of Object.entries({ 'tools/git-storage-policy.json': 저장정책, 'tools/값.json': '{"값":1}\n', 'a.txt': '1\n', ...파일 })) 쓰기(공용, p, v);
  git(공용, 'add', '-A');
  git(공용, 'commit', '-q', '-m', '바탕');
  git(공용, 'remote', 'add', 'origin', 원격);
  git(공용, 'push', '-q', 'origin', 'master');
  git(공용, 'fetch', '-q', 'origin');
  const 워 = path.join(뿌리, 'wt');
  git(공용, 'worktree', 'add', '-q', '-b', 'claude/wt', 워, 'master');
  const 원격git = (...a) => execFileSync('git', ['--git-dir', 원격, ...a], { encoding: 'utf8', stdio: 'pipe' }).trim();
  return {
    워, 공용, 쓰기, git,
    원격머리: () => 원격git('rev-parse', 'master'),
    남push: (파일들) => {
      const 다른 = path.join(뿌리, `다른-${Math.random().toString(36).slice(2, 8)}`);
      execFileSync('git', ['clone', '-q', '-c', 'core.autocrlf=false', 원격, 다른], { stdio: 'pipe' });
      // 값이 null이면 그 파일을 지운다(이름 바꾸기 = 지움 + 더함)
      for (const [p, v] of Object.entries(파일들)) { if (v === null) fs.rmSync(path.join(다른, p)); else 쓰기(다른, p, v); }
      git(다른, 'add', '-A');
      git(다른, 'commit', '-q', '-m', '남의 push');
      git(다른, 'push', '-q', 'origin', 'master');
      return git(다른, 'rev-parse', 'HEAD').trim();
    },
  };
}
const 값읽는시험 = (덧 = '') => "const fs = require('node:fs'), path = require('node:path');\n"
  + `require('../tools/값.json');${덧}\nrequire('node:test')('wasm을 읽는다', () => { fs.readFileSync(path.join(__dirname, '..', 'src', 'data-worker.wasm')); });\n`;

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

const 운영사본 = require('../tools/운영사본.js');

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

/** 그 커밋의 tests/값.test.js가 data-worker.wasm을 읽나 — 가짜 일꾼이 「그 커밋에서 돈」 읽음을 지어낸다. */
const 커밋에서읽나 = (root, 머리) => execFileSync('git', ['show', `${머리}:tests/값.test.js`], { cwd: root, encoding: 'utf8' }).includes('data-worker.wasm');
const 가짜일꾼 = (root, 머리) => ({ 머리, 실행: (입력) => 일꾼답({
  읽음: Object.fromEntries(입력.시험.map((x) => [x, 커밋에서읽나(root, 머리) ? ['src/data-worker.wasm'] : []])), 인자: {}, 본: 입력.시험 }) });

test('GA2 희소다시판정 — 다시 쌓는 사이 시험이 바뀌면 앞 커밋 기록으로 막지 않고 오래됨 · 못봄으로 돌린다 · 앞 기록을 다시 댄 실패는 면제없음이 아니다', (t) => {
  const 흐름 = (예외) => 체크아웃(['/*', '!*.[wW][aA][sS][mM]', ...(예외 ? ['/src/data-worker.wasm'] : [])], { 덧: 문법덧 });
  const root = 저장소(t, { '.github/workflows/syntax-check.yml': 흐름(true), 'tests/값.test.js': 값읽는시험(), 'tools/값.json': '{}\n', 'src/data-worker.wasm': 'w' });
  const 시험 = ['tests/값.test.js'];
  const 머리1 = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const 첫 = 관련.돌리기({ root, 시험, 자리: false, 머리: 머리1, 일꾼: 가짜일꾼(root, 머리1) });
  assert.equal(첫.통과함, true, JSON.stringify(첫));
  const 자료 = 첫[관련.희소기록표];
  assert.deepEqual([자료.측정커밋, 자료.서버커밋], [{ [시험[0]]: 머리1 }, { [시험[0]]: 머리1 }]);
  // (1) 워크플로 예외 줄만 뺐다 — 시험 · 의존 파일은 그대로라 기록을 다시 대어 막되, 앞 커밋 기록이라 면제없음은 붙이지 않는다
  fs.writeFileSync(path.join(root, '.github/workflows/syntax-check.yml'), 흐름(false));
  const 머리2 = 커밋하기(root, '예외 뺌');
  const 막힘 = 관련.희소다시판정(자료, { root, 커밋: 머리2 });
  assert.equal(막힘.통과함, false, JSON.stringify(막힘));
  assert.equal(막힘.면제없음, undefined, '앞 커밋에서 잰 서버 읽기는 이 커밋의 확정이 아니다');
  assert.deepEqual(막힘[관련.희소기록표].오래됨, []);
  // (2) 시험에서 wasm 읽기를 없애고 예외 줄도 뺐다 — 낡은 기록을 쓰지 않는다
  execFileSync('git', ['checkout', '-q', 머리1], { cwd: root });
  fs.writeFileSync(path.join(root, '.github/workflows/syntax-check.yml'), 흐름(false));
  fs.writeFileSync(path.join(root, 'tests/값.test.js'), "require('node:test')('안 읽는다', () => {});\n");
  const 머리3 = 커밋하기(root, '시험 고침');
  let 받은 = null;
  const 낡음 = 관련.희소다시판정(자료, { root, 커밋: 머리3, 희소기록받기: (v) => { 받은 = v; } });
  assert.equal(낡음.통과함, true, JSON.stringify(낡음));
  assert.equal(낡음.면제없음, undefined);
  assert.match(낡음.이유, /CI 희소 읽기 못 봄\(막지 않음\): syntax-check: 다시 쌓은 커밋에서 시험·의존 파일이 바뀌어 시험 1개\(tests\/값\.test\.js\)의 읽기를 못 봤다/);
  assert.deepEqual(받은.오래됨, 시험);
  assert.equal(받은, 낡음[관련.희소기록표], '콜백과 기호 칸이 같은 재료를 준다');
  assert.deepEqual([받은.읽음, 받은.서버읽음, 받은.측정커밋], [{}, {}, {}], '낡은 기록은 다음 판정에도 쓰지 않는다');
  // (3) 의존 파일(시험이 불러오는 tools/값.json)만 바뀌어도 낡았다
  execFileSync('git', ['checkout', '-q', 머리1], { cwd: root });
  fs.writeFileSync(path.join(root, 'tools/값.json'), '{"값":9}\n');
  const 머리4 = 커밋하기(root, '의존 고침');
  assert.deepEqual(관련.희소다시판정(자료, { root, 커밋: 머리4 })[관련.희소기록표].오래됨, 시험);
  // (4) 희소합치기 — 새 커밋에서 일꾼이 다시 잰 시험만 갈아 끼운다. 이 PC에서만 다시 돈 시험은 오래됨으로 남긴다
  execFileSync('git', ['checkout', '-q', 머리3], { cwd: root });
  const 다시 = 관련.돌리기({ root, 시험, 자리: false, 머리: 머리3, 일꾼: 가짜일꾼(root, 머리3) })[관련.희소기록표];
  const 합친 = 관련.희소합치기(받은, 다시);
  assert.deepEqual([합친.오래됨, 합친.서버커밋, 합친.측정커밋], [[], { [시험[0]]: 머리3 }, { [시험[0]]: 머리3 }]);
  assert.equal(관련.희소다시판정(합친, { root, 커밋: 머리3 }).통과함, true);
  // 갈아 끼우는 기준은 확정커밋(깨끗한 커밋에서 끝까지 끝남)이다 — 서버커밋만 있고 확정이 없으면 오래됨으로 남긴다(12-07 3차 · 설계 검토 P1-②)
  assert.deepEqual(다시.확정커밋, { [시험[0]]: 머리3 });
  assert.deepEqual(관련.희소합치기(받은, { ...다시, 확정커밋: {} }).오래됨, 시험);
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

// ── 12-07 3차 재검수(아스트라 GA1~GA4) · 설계 검토(P1-① · ② · ③ · P2-④) — 재시도 · 격리 재실행 통합 ──────────────────────

const core = require('../tools/lib/git-publish-core.cjs');
const 흐름3 = (예외, 돈다 = true) => 체크아웃(['/*', '!*.[wW][aA][sS][mM]', ...(예외 ? ['/src/data-worker.wasm'] : [])],
  { 덧: 돈다 ? 문법덧 : '      - run: node --test --test-reporter=tap tests/다른.test.js 2>&1 | tee "$log"\n' });
const wasm읽기 = "fs.readFileSync(path.join(__dirname, '..', 'src', 'data-worker.wasm'))";
/** 격리 사본을 실제로 쓰되 연 사본을 적어 둔다(끝나면 치워졌는지 본다). */
function 격리지켜보기(t) {
  const 원래 = 일꾼.격리사본만들기;
  const 연 = [];
  일꾼.격리사본만들기 = (root) => { const x = 원래(root); 연.push(x.사본); return x; };
  t.after(() => { 일꾼.격리사본만들기 = 원래; });
  return 연;
}
const 올리기3 = (판, 곳, 덧 = {}) => 바로올리기.올리기({ 저장소: 곳, 경로들: ['tools/남.js'], 메시지: '남 2', 실행: true,
  관련시험돌리기: (o) => 관련.돌리기({ ...o, 자리: false }), ...덧 });

test('3차 GA1 올리기(워크트리 · 일꾼 없음) — 다시 쌓는 사이 설정 파일이 바뀌고 예외 줄이 빠지면 격리 사본이 올릴 커밋 그대로 다시 돌려 막는다(면제없음) · 사본은 치운다', async (t) => {
  const 판 = 올리기판(t, { '.github/workflows/syntax-check.yml': 흐름3(true), 'tests/값.test.js': 값읽는시험(" require('../tools/남.js');"),
    'tools/남.js': 'module.exports = 1;\n', 'src/data-worker.wasm': 'w' });
  const 연 = 격리지켜보기(t);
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
  assert.ok(연.every((p) => path.relative(os.tmpdir(), p).split(path.sep)[0].startsWith('synk-격리시험-')), '사본은 임시 폴더에 둔다(작업본 .tmp가 아니다)');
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

test('3차 GA3 희소다시판정 — 이른 반환 · 예외 길에서도 오래됨(영속)을 줄이거나 비우지 않는다', (t) => {
  const root = 저장소(t, { '.github/workflows/syntax-check.yml': 흐름3(false, false), 'tests/x.test.js': '', 'tests/다른.test.js': '' });
  const 머리 = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const 원본 = { 통과함: true, 시험: 1, 통과: 1, 실패수: 0, 실패: [] };
  // (1) 이 커밋의 CI가 그 시험을 돌지 않는다 — 판정은 그냥 지나가도 오래됨은 남고 재실행대상은 비었다
  const 지남 = 관련.희소다시판정({ 원본, 오래됨: ['tests/x.test.js'], 커밋: 'abc' }, { root, 커밋: 머리 })[관련.희소기록표];
  assert.deepEqual([지남.오래됨, 지남.재실행대상], [['tests/x.test.js'], []]);
  // (2) 읽을 것이 하나도 없다(희소판정 이른 반환)
  const 빈 = 관련.희소다시판정({ 원본, 오래됨: [], 커밋: 머리 }, { root, 커밋: 머리 })[관련.희소기록표];
  assert.deepEqual(빈.오래됨, []);
  // (3) 재료가 깨져 예외 길(catch)로 빠져도 앞 오래됨을 그대로 넘긴다
  let 받은 = null;
  const 깨짐 = 관련.희소다시판정({ 원본, 오래됨: ['tests/x.test.js', 'tests/y.test.js'], 측정커밋: null, 커밋: 'abc' }, { root, 커밋: 머리, 희소기록받기: (v) => { 받은 = v; } });
  assert.match(깨짐.이유, /읽기 기록을 묶지 못했다/);
  assert.deepEqual(받은.오래됨, ['tests/x.test.js', 'tests/y.test.js']);
  // (4) 희소합치기 — 확정커밋이 새 커밋인 시험만 오래됨에서 빠진다
  const 합 = 관련.희소합치기({ 오래됨: ['tests/x.test.js', 'tests/y.test.js'] }, { 커밋: 머리, 확정커밋: { 'tests/x.test.js': 머리, 'tests/y.test.js': 'abc' }, 서버커밋: { 'tests/y.test.js': 머리 } });
  assert.deepEqual(합.오래됨, ['tests/y.test.js']);
});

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

test('설계 검토 P1-② 돌리기(격리커밋) — 한도에 끊겨 끝나지 않은 시험은 확정하지 않아 희소합치기 뒤에도 오래됨에 남는다', async (t) => {
  const 느림 = "const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');\n"
    + `if (process.argv.includes('--자식')) { ${wasm읽기}; return; }\n`
    + "require('node:test')('느림', async () => { execFileSync(process.execPath, [__filename, '--자식']); await new Promise((r) => setTimeout(r, 6000)); });\n";
  const root = 저장소(t, { 'tests/빠름.test.js': "require('node:test')('빠름', () => {});\n", 'tests/느림.test.js': 느림, 'src/data-worker.wasm': 'w' });
  const 머리 = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const 시험 = ['tests/빠름.test.js', 'tests/느림.test.js'];
  const r = 관련.돌리기({ root, 시험, 자리: false, 머리, 격리커밋: true, 한도ms: 3000 });
  await new Promise((res) => setTimeout(res, 5000)); // 끊긴 시험 프로세스가 끝나 임시 저장소를 놓을 때까지
  assert.equal(r.시간넘김, true, JSON.stringify(r));
  assert.deepEqual(r.끝난시험, ['tests/빠름.test.js']);
  const 자료 = r[관련.희소기록표];
  assert.ok((자료.읽음['tests/느림.test.js'] || []).includes('src/data-worker.wasm'), `끊긴 시험도 읽기 기록 일부는 있다 ${JSON.stringify(자료.읽음)}`);
  assert.deepEqual(자료.확정커밋, { 'tests/빠름.test.js': 머리 }, '끝까지 끝난 시험만 확정한다');
  assert.deepEqual(자료.측정커밋, { 'tests/빠름.test.js': 머리, 'tests/느림.test.js': 머리 }, '격리 사본은 커밋 그대로를 잰다');
  assert.deepEqual(관련.희소합치기({ 오래됨: 시험 }, 자료, 시험).오래됨, ['tests/느림.test.js']);
  // 측정바탕: 격리가 아닌 이 PC 작업본 측정은 측정바탕으로 적고 확정하지 않는다
  fs.writeFileSync(path.join(root, 'a.txt'), '무관 파일');
  const 머리2 = 커밋하기(root, '무관한 파일');
  const 작업본 = 관련.돌리기({ root, 시험: ['tests/빠름.test.js'], 자리: false, 머리: 머리2, 측정바탕: 머리 })[관련.희소기록표];
  assert.deepEqual([작업본.측정커밋, 작업본.확정커밋, 작업본.오래됨], [{ 'tests/빠름.test.js': 머리 }, {}, []]);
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

test('4차 GA3 돌리기(일꾼) — 최종 결과에 쓴 파일별 셈을 재료에 남겨, 재실행 원본합치기가 시험 수를 이중으로 세지 않는다', (t) => {
  const root = 저장소(t, {
    '.github/workflows/syntax-check.yml': 체크아웃(['/*'], { 덧: 문법덧 }),
    'tests/서버.test.js': "require('node:test')('서버', () => {});\n",
  });
  const 시험 = ['tests/서버.test.js'];
  // (1) 일꾼이 통과(이 PC가 볼 파일 없음) — 서버 셈이 그대로 재료에 남는다
  const 첫 = 관련.돌리기({ root, 시험, 자리: false, 일꾼: { 실행: () => 일꾼답({ 읽음: { [시험[0]]: [] }, 인자: {}, 본: 시험 }) } });
  assert.equal(첫.통과함, true, JSON.stringify(첫));
  assert.deepEqual([첫.시험, 첫.통과], [1, 1]);
  const 자료 = 첫[관련.희소기록표];
  assert.deepEqual(자료.파일셈, { [시험[0]]: { 시험: 1, 통과: 1 } });
  const 재 = { 통과함: true, 시험: 1, 통과: 1, 실패수: 0, 실패: [], 끝난시험: 시험 };
  const 합 = core.원본합치기(첫, 재, 시험, 자료.파일셈);
  assert.deepEqual([합.시험, 합.통과], [1, 1], '같은 시험이 다시 돌아도 1건이다(2가 아니다)');
  // (2) 일꾼을 못 씀(되돌림) — 이 PC 전체 실행의 셈이 남는다
  const 못씀 = 관련.돌리기({ root, 시험, 자리: false, 일꾼: { 실행: () => { throw Error('꺼짐'); } } });
  assert.equal(못씀.통과함, true, JSON.stringify(못씀));
  assert.deepEqual(못씀[관련.희소기록표].파일셈, { [시험[0]]: { 시험: 1, 통과: 1 } });
});

// ── 12-07 5차 재검수(아스트라 GA1 · GA2 · GA3) ──────────────────────────────────────────────

const 직접시험 = 'tests/git-storage-check.test.cjs';
const 흐름5 = (직접 = true) => 체크아웃(['/*'], { 덧: `${직접 ? `      - run: node --test ${직접시험}\n` : ''}${문법덧}` });
const 남쓰는시험 = "require('../tools/남.js');\nrequire('node:test')('남', () => {});\n";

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

const 문법시험 = (yaml) => 희소.흐름들.find((x) => x.이름 === 'syntax-check').시험(ROOT, yaml);
const 한스텝 = (run) => `jobs:\n  a:\n    steps:\n      - run: ${run}\n`;
const 블록스텝 = (본문, 머리 = '|') => `jobs:\n  a:\n    steps:\n      - name: x\n        run: ${머리}\n${본문.split('\n').map((l) => (l ? `          ${l}` : '')).join('\n')}\n`;
const 읽어 = (yaml) => { const 도나 = 문법시험(yaml); return { 직접: [...도나.직접].sort(), 도나 }; };
const 셸값 = (글) => 희소.셸명령나누기(글).map((c) => c.filter((t) => !t.리다이렉션).map((t) => t.값));
const 노드인자 = (글, 선택) => 희소.셸명령나누기(글).map((c) => 희소.nodeTest인자들(c, 선택));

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
