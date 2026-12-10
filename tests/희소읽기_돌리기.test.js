/* CI 희소 체크아웃 검사 — 관련 시험을 실제로 돌리는 시험(tools/관련시험.js 돌리기 · 희소다시판정 · 일꾼 서버 답).
 * 임시 git 저장소와 지어낸 워크플로로 본다. 판과 나눈 까닭은 tests/lib/희소읽기판.js 머리에 있다.
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { execFileSync, spawnSync } = require('node:child_process');

const 희소 = require('../tools/lib/희소읽기.cjs');
const 관련 = require('../tools/관련시험.js');
const 일꾼 = require('../tools/일꾼시험.js');
const core = require('../tools/lib/git-publish-core.cjs');

const { ROOT, 체크아웃, 문법덧, 저장소, 임시, 일꾼답, 커밋하기, 값읽는시험, 가짜일꾼, 흐름3, wasm읽기 } = require('./lib/희소읽기판.js');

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

// ── 12-07 검수 지적 반영(아스트라 GA1~GA4 · 클로드 CA2) ──────────────────────────────────────────

const 조건부덧 = '        include:\n          - os: windows-latest\n            route: windows\n';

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

// ── 12-07 2차 재검수 지적 반영(아스트라 GA1 · GA2 · GA3 · GA4/Q1) ──────────────────────────────────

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

// ── 12-07 3차 재검수(아스트라 GA1~GA4) · 설계 검토(P1-① · ② · ③ · P2-④) — 재시도 · 격리 재실행 통합 ──────────────────────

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

// ── 12-07 4차 재검수(아스트라 GA1 · GA2 · GA3) ──────────────────────────────────────────────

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
