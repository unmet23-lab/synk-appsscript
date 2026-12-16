'use strict';
// 화면·백엔드 검수 묶음 도구(tools/검수묶음.mjs)의 묶기·대조·지적표·집계. 아르곤·Fable은 부르지 않는다(가짜 call).
// 임시 git 저장소에서 준비부터 집계까지 돌리고, 브라우저를 띄울 수 있으면 전후 캡처(바뀐 파일만 바탕 판으로 끼우기)도 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const tool = () => import(pathToFileURL(path.join(root, 'tools/검수묶음.mjs')));

// 시험 git은 이 PC·CI의 전역 설정(autocrlf 등)을 읽지 않는다.
for (const k of Object.keys(process.env)) if (/^GIT_/.test(k)) delete process.env[k];
Object.assign(process.env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(os.tmpdir(), 'synk-review-test-no-global-config'), GIT_TERMINAL_PROMPT: '0',
  GIT_AUTHOR_NAME: '시험', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: '시험', GIT_COMMITTER_EMAIL: 'test@example.invalid' });
// 셸에 GPT 검수 모델 바꿈(SYNK_GPT_REVIEW_MODEL)이 남아 있어도 시험은 기본값에서 시작한다 — 바꿈을 보는 시험이 스스로 켜고 끈다.
delete process.env.SYNK_GPT_REVIEW_MODEL;

function 임시저장소(t, 파일 = {}) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-review-test-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  const 저장소 = path.join(뿌리, 'repo');
  fs.mkdirSync(저장소);
  const g = (...a) => execFileSync('git', ['-C', 저장소, '-c', 'core.autocrlf=false', ...a], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  g('init', '-q', '-b', 'main');
  const 쓰기 = (p, v) => { const f = path.join(저장소, ...p.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, v); };
  for (const [p, v] of Object.entries(파일)) 쓰기(p, v);
  g('add', '-A'); g('commit', '-q', '-m', '바탕');
  return { 뿌리, 저장소, g, 쓰기, 바탕: g('rev-parse', 'HEAD').trim(), 출력: path.join(뿌리, 'out') };
}

test('소스 스냅샷 묶음은 단건과 같은 모드, 바이트, 없는 파일과 오류를 돌려준다', async t => {
  const { 파일상태, 소스스냅샷 } = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const { 저장소, g, 쓰기 } = 임시저장소(t, { '빈': '', '실행': '글\r\n', '폴더/이진 파일': Buffer.from([0, 255, 13, 10]) });
  g('update-index', '--chmod=+x', '실행');
  g('commit', '-qm', '실행 모드');
  const rev = g('rev-parse', 'HEAD').trim();
  쓰기('새 글', '작업본\r\n');
  쓰기('실행', '고친 글\r\n');
  const 경로들 = ['빈', '실행', '폴더/이진 파일', '없는', '새 글'].sort((a, b) => a.localeCompare(b));
  for (const 끝 of [{ 커밋: rev }, '작업본']) {
    const 내용 = new Map(), 기대내용 = new Map();
    const 기대 = 경로들.map(p => 파일상태(저장소, p, { rev: 끝 === '작업본' ? null : rev, 내용: 기대내용 }));
    const 결과 = 소스스냅샷({ 저장소, 끝 }, 경로들.map(경로 => ({ 경로 })), { 내용 });
    assert.deepEqual(결과, 기대);
    assert.deepEqual([...내용], [...기대내용]);
  }
  const 검사 = (커밋, 경로) => 소스스냅샷({ 저장소, 끝: { 커밋 } }, [{ 경로: '빈' }, { 경로 }]);
  assert.throws(() => 검사('0'.repeat(rev.length), '없는'), /git 읽기 실패/);
  assert.throws(() => 검사(rev, '폴더'), /검수할 수 없는 git 모드/);
  g('update-index', '--add', '--cacheinfo', `100644,${'1'.repeat(rev.length)},유실`);
  const 트리 = g('write-tree', '--missing-ok').trim();
  assert.throws(() => 검사(g('commit-tree', 트리, '-m', 'blob 없는 시험 판').trim(), '유실'), /git 읽기 실패/);
});

test('소스 스냅샷 묶음은 Git을 한 번 부르고 macOS의 비ASCII 경로는 단건 판정을 따른다', async t => {
  const { 소스스냅샷, 파일상태 } = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const { 뿌리, 저장소, 바탕 } = 임시저장소(t, { 'a.txt': 'one', 'b.txt': 'two', 'café.txt': 'coffee', '폴더/파일': 'file' });
  const 로그 = path.join(뿌리, 'git-trace.jsonl');
  function 호출(작업) {
    const 옛값 = process.env.GIT_TRACE2_EVENT;
    fs.writeFileSync(로그, '');
    process.env.GIT_TRACE2_EVENT = 로그;
    try { 작업(); } finally { if (옛값 === undefined) delete process.env.GIT_TRACE2_EVENT; else process.env.GIT_TRACE2_EVENT = 옛값; }
    return fs.readFileSync(로그, 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(x => x.event === 'start').map(x => x.argv);
  }
  const 스냅 = (끝, 경로들) => 소스스냅샷({ 저장소, 끝 }, 경로들.map(경로 => ({ 경로 })));
  const 길들 = ['a.txt', 'b.txt'], 끝 = { 커밋: 바탕 };
  const 명령 = 호출(() => 스냅('작업본', 길들));
  assert.equal(명령.length, 1);
  assert.ok(명령[0].includes('ls-files') && 명령[0].includes('-z'));
  const 지원 = spawnSync('git', ['-C', 저장소, 'cat-file', '--batch-check=%(objectmode)'], { input: 바탕 + ':a.txt\n', encoding: 'utf8' });
  const 커밋명령 = 호출(() => 스냅(끝, 길들));
  if (지원.status === 0 && 지원.stdout.trim() === '100644') {
    assert.equal(커밋명령.length, 1);
    assert.ok(커밋명령[0].includes('cat-file'));
  } else assert.ok(커밋명령.some(a => a.includes('show')), '구버전 Git은 원래 단건 조회를 쓴다');
  const 원판 = Object.getOwnPropertyDescriptor(process, 'platform');
  try {
    Object.defineProperty(process, 'platform', { ...원판, value: 'darwin' });
    const 대상 = ['a.txt', 'café.txt'];
    const 기대 = 대상.map(p => 파일상태(저장소, p, { rev: 바탕 }));
    const 비ASCII = 호출(() => assert.deepEqual(스냅(끝, 대상), 기대));
    assert.equal(비ASCII.filter(a => a.includes('ls-tree')).length, 2);
    assert.ok(!비ASCII.some(a => a.includes('cat-file')));
    const 거절 = 호출(() => assert.throws(() => 스냅(끝, ['a.txt', '폴더']), /검수할 수 없는 git 모드/));
    assert.ok(거절.some(a => a.includes('ls-tree')) && !거절.some(a => a.includes('cat-file')));
  } finally { Object.defineProperty(process, 'platform', 원판); }
});

test('git 읽기: name-status·numstat의 이름 바뀜과 이진, glob', async () => {
  const { 이름상태읽기, 줄수읽기, glob식 } = await tool();
  assert.deepEqual(이름상태읽기('M\0a.js\0R087\0old/b.js\0new/b.js\0A\0c 공백.md\0'), [
    { 상태: 'M', 경로: 'a.js' }, { 상태: 'R', 옛경로: 'old/b.js', 경로: 'new/b.js' }, { 상태: 'A', 경로: 'c 공백.md' }]);
  const 수 = 줄수읽기('3\t1\ta.js\0-\t-\timg.png\0' + '2\t2\t\0old/b.js\0new/b.js\0');
  assert.deepEqual(수.get('a.js'), { 더함: 3, 뺌: 1, 이진: false });
  assert.deepEqual(수.get('img.png'), { 더함: null, 뺌: null, 이진: true });
  assert.deepEqual(수.get('new/b.js'), { 더함: 2, 뺌: 2, 이진: false });
  assert.ok(glob식('**/dist/**').test('experiences/x/dist/app.js'));
  assert.ok(glob식('**/*.min.js').test('a.min.js'));
  assert.ok(!glob식('**/dist/**').test('distance/app.js'));
});

test('낱말 diff: 긴 줄의 바뀐 낱말만 앞뒤 맥락과 줄 번호로', async () => {
  const { 낱말줄이기 } = await tool();
  const porcelain = ['diff --git a/v.mjs b/v.mjs', '--- a/v.mjs', '+++ b/v.mjs', '@@ -56 +56 @@', ` ${'앞'.repeat(200)}`, '-옛 글', '+새 글', ` ${'뒤'.repeat(200)}`, '~'].join('\n');
  const [줄] = 낱말줄이기(porcelain, { 파일이름: 'v.mjs' });
  assert.match(줄, /^\[v\.mjs:56\] … 앞{70}\[-옛 글-\]\{\+새 글\+\}뒤{70} …$/);
  assert.equal(낱말줄이기(porcelain.replace('앞'.repeat(200), '앞'.repeat(100)), { 파일이름: 'v.mjs' })[0].includes('앞'.repeat(100)), true, '맥락이 짧으면 자르지 않는다');
});

test('설정: --주소뿌리는 <주소>=<저장소 경로> 꼴이 아니면 준비 때 멈춘다(캡처 도중 route 처리기에서 터지지 않게)', async () => {
  const { 설정만들기 } = await tool();
  for (const 틀림 of ['docs/site', 'docs/site=http://127.0.0.1:8080/', 'http://127.0.0.1:8080/=', 'ftp://x/=docs']) {
    assert.throws(() => 설정만들기({ 종류: '화면', 바탕: 'HEAD', 주소뿌리: [틀림] }), /--주소뿌리는 <주소>=<저장소 경로> 꼴/, 틀림);
  }
  assert.doesNotThrow(() => 설정만들기({ 종류: '화면', 바탕: 'HEAD', 주소뿌리: ['http://127.0.0.1:8080/=docs\\site\\public'] }));
});

test('주소 → 저장소 경로: 이 PC 주소만, --주소뿌리는 경로 경계에서만 맞추고 역슬래시를 받으며, 그 밖에는 하나뿐인 꼬리 맞춤', async () => {
  const { 경로찾기만들기 } = await import(pathToFileURL(path.join(root, 'tools/lib/검수캡처.mjs')));
  const 헷갈림 = new Set();
  const 찾기 = 경로찾기만들기({ 주소뿌리: [['http://127.0.0.1:8080/app', 'docs\\site\\public']], 바뀐경로들: ['docs/site/public/app.js', 'a/x.js', 'b/x.js', 'c/only.css'], 헷갈림 });
  assert.equal(찾기('http://127.0.0.1:8080/app/app.js?v=1'), 'docs/site/public/app.js');
  assert.equal(찾기('http://127.0.0.1:8080/apple/app.js'), null, '/app은 /apple에 맞지 않는다(꼬리 맞춤도 없음)');
  assert.equal(찾기('http://127.0.0.1:9/only.css'), 'c/only.css');
  assert.equal(찾기('http://127.0.0.1:9/x.js'), null, '같은 꼬리가 둘이면 끼우지 않는다');
  assert.ok([...헷갈림].some(x => x.startsWith('/x.js')));
  assert.equal(찾기('https://synk.im/only.css'), null, '밖의 사이트는 건드리지 않는다');
  const 정적 = 경로찾기만들기({ 정적주소: 'http://127.0.0.1:5555' });
  assert.equal(정적('http://127.0.0.1:5555/experiences/%EC%84%B8%EA%B3%84/'), 'experiences/세계/index.html');
});

test('TAP 요약: 하위 시험 실패만 알리는 부모 줄은 빼고, 실패한 시험을 묶음 › 이름과 첫 오류 줄로', async () => {
  const { TAP요약 } = await tool();
  const tap = ['TAP version 13', '# Subtest: tests/a.test.js', '    # Subtest: 묶음', '        # Subtest: 더하기', '        not ok 1 - 더하기', '          ---',
    '          duration_ms: 1', "          location: 'tests/a.test.js:5:3'", "          failureType: 'testCodeFailure'", '          error: |-', '            Expected values to be strictly equal:', '            1 !== 2', '          ...',
    '    not ok 1 - 묶음', '      ---', "      failureType: 'subtestsFailed'", "      error: '1 subtest failed'", '      ...', 'not ok 1 - tests/a.test.js', '  ---', "  failureType: 'subtestsFailed'", '  ...',
    '# tests 3', '# pass 2', '# fail 1', '# cancelled 0', '# skipped 0', '# todo 0'].join('\n');
  const s = TAP요약(tap);
  assert.deepEqual([s.시험, s.통과, s.실패, s.건너뜀], [3, 2, 1, 0]);
  assert.equal(s.실패목록.length, 1);
  assert.equal(s.실패목록[0].이름, 'tests/a.test.js › 묶음 › 더하기');
  assert.match(s.실패목록[0].오류, /strictly equal.*1 !== 2/);
  assert.equal(s.실패목록[0].위치, 'tests/a.test.js:5:3');
});

test('받은 시험 결과(11-23): TAP 셈 줄이 없는 spec 꼴 결과는 멈추고, 실패 수가 0일 때만 「실패 없음」이라 적는다', async t => {
  const { 받은시험결과, 실패줄들 } = await tool();
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-review-tap-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5 }));
  const spec = path.join(폴더, 'spec.txt');
  fs.writeFileSync(spec, ['✔ 더하기 (1.2ms)', '✖ 빼기 (0.8ms)', 'ℹ tests 2', 'ℹ pass 1', 'ℹ fail 1'].join('\n'));
  assert.throws(() => 받은시험결과(spec, 폴더), /TAP 셈 줄.*--test-reporter=tap/);
  assert.equal(fs.existsSync(path.join(폴더, '시험.tap')), false);
  const 잘림 = path.join(폴더, 'cut.tap');
  fs.writeFileSync(잘림, ['TAP version 13', '# Subtest: 더하기', 'ok 1 - 더하기'].join('\n'));
  assert.throws(() => 받은시험결과(잘림, 폴더), /TAP 셈 줄/);
  const tap = path.join(폴더, 'ok.tap');
  fs.writeFileSync(tap, ['TAP version 13', 'ok 1 - 더하기', '# tests 1', '# pass 1', '# fail 0'].join('\n'));
  const s = 받은시험결과(tap, 폴더);
  assert.deepEqual([s.시험, s.통과, s.실패, s.tap], [1, 1, 0, '시험.tap']);
  assert.deepEqual(fs.readFileSync(path.join(폴더, '시험.tap')), fs.readFileSync(tap));
  assert.deepEqual(실패줄들(s), ['실패 없음']);
  assert.deepEqual(실패줄들({ 실패: 2, 실패목록: [] }), ['실패 2건 — 실패한 시험 이름을 TAP에서 읽지 못했다. TAP 원문을 본다']);
  assert.match(실패줄들({ 실패: null, 실패목록: [] })[0], /실패 수를 읽지 못했다/);
  assert.deepEqual(실패줄들({ 실패: 1, 실패목록: [{ 이름: 'a › b', 위치: 'a.js:1:1', 오류: 'x' }] }), ['실패:', '- a › b (a.js:1:1): x']);
});

test('묶기: 한도를 넘는 항목은 @@ 덩이 경계로 조각(a·b…), 모든 묶음이 한도 안, 코드와 화면은 갈린다', async () => {
  const { 묶기 } = await tool();
  const 항목 = (앞, 몸, 갈래 = '코드') => ({ id: `${앞}-0000`, 앞, 제목: 앞, 몸, 갈래, 파일: `${앞}.js`, 글: `### [${앞}-0000] ${앞}\n${몸}\n` });
  const 덩이 = k => `@@ -${k},3 +${k},3 @@\n${'+줄 '.repeat(400)}`;
  const 큰 = 항목('D01', Array.from({ length: 12 }, (_, k) => 덩이(k * 10)).join('\n'));
  const 묶음들 = 묶기([항목('T01', '시험'), 큰, 항목('D02', '작은 diff'), 항목('S01', '화면 글 '.repeat(3000), '화면')], { 한도: 6000 });
  assert.ok(묶음들.every(b => b.바이트 <= 6000), 묶음들.map(b => b.바이트).join(','));
  const 번호들 = 묶음들.flatMap(b => b.항목.map(x => x.앞));
  assert.ok(번호들.includes('D01a') && 번호들.includes('D01b'), 번호들.join(','));
  assert.ok(묶음들.find(b => b.항목.some(x => x.앞.startsWith('S01'))).항목.every(x => x.갈래 === '화면'));
});

test('묶음글·답대조: 끝 표식은 맨 끝, 읽은 항목 번호(해시까지)와 표식이 다 맞아야 읽음', async () => {
  const { 묶음글, 답대조, 규칙글 } = await tool();
  const 항목들 = [{ id: 'D01-ab12', 글: '### [D01-ab12] a.js\n+x\n' }, { id: 'D02-cd34', 글: '### [D02-cd34] b.js\n+y\n' }];
  const { 글, 표식 } = 묶음글({ 규칙: 규칙글('백엔드'), 배경: '배경', 커밋: '- abc 고침', 파일목록: ['- 바뀜 a.js'], 이름: 'A', 차례: 1, 전체: 1, 항목들 });
  assert.match(표식, /^END_OF_REVIEW_A_[0-9a-f]{12}$/);
  assert.ok(글.trimEnd().endsWith(`자료 끝 표식: ${표식}`));
  const 묶음 = { 표식, 항목: 항목들.map(x => x.id) };
  assert.equal(답대조(묶음, { findings: [], coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] }, endMarker: 표식, seen: ['[D01-ab12]', 'd02-cd34'] }).상태, '읽음');
  assert.deepEqual(답대조(묶음, { findings: [], coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] }, endMarker: 표식, seen: ['D01-ab12', 'D02'] }).빠진항목, ['D02-cd34'], '해시 없이 번호만 적으면 읽은 것으로 치지 않는다');
  assert.equal(답대조(묶음, { findings: [], coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] }, endMarker: 'truncated', seen: ['D01-ab12'] }).상태, '잘림');
  assert.equal(답대조(묶음, { findings: [], coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] }, endMarker: 표식, seen: ['D01-ab12', 'D02-cd34', 'truncated'] }).상태, '잘림');
});

test('처리: 줄임말을 받고, 반영 말고는 이유가 있어야 하고, 재확인은 반영한 지적에만', async () => {
  const { 처리하기 } = await tool();
  const 표 = { 지적: [{ 번호: 'A1', 출처: '아르곤', 등급: 'P1' }, { 번호: 'A2', 출처: '아르곤', 등급: 'P2' }, { 번호: 'F1', 출처: 'Fable', 등급: 'P1' }] };
  assert.deepEqual(처리하기(표, ['A1=반영', 'A2=재현 안 됨:옛 판도 같은 목록이었다', 'F1=일부:글만 고침']), ['A1', 'A2', 'F1']);
  assert.equal(표.지적[1].처리, '재현 안 됨');
  assert.equal(표.지적[1].이유, '옛 판도 같은 목록이었다');
  assert.throws(() => 처리하기(표, ['A2=안함']), /이유를 붙인다/);
  assert.throws(() => 처리하기(표, ['A9=반영']), /없는 지적/);
  assert.throws(() => 처리하기(표, ['A2=재확인']), /반영한 지적에만/);
  처리하기(표, ['F1=반영', 'F1=재확인']);
  assert.equal(표.지적[2].재확인, '통과');
});

test('처리 한계: 기록에 사슬 첫 고리 · 지적이 적혀 있어야 P1만 닫고, 제외낱말 · 기록 변경 · 다른 사슬이면 열린다', async () => {
  const { 처리하기, 한계승인읽기, 한계닫힘까닭, 사슬머리이름, 집계하기 } = await tool();
  const 곳 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-limit-'));
  try {
    // 사슬: shapes-20261130(처음) → shapes-20261130-b(다시)
    const 고리 = (이름, 앞) => { const f = path.join(곳, 이름); fs.mkdirSync(f); fs.writeFileSync(path.join(f, '묶음.json'), JSON.stringify({ 이름, ...(앞 ? { 앞: { 이름: 앞, 폴더: path.join(곳, 앞) } } : {}) })); return f; };
    고리('shapes-20261130'); const 둘째 = 고리('shapes-20261130-b', 'shapes-20261130'); 고리('shapes-20261130-copy');
    assert.equal(사슬머리이름(둘째), 'shapes-20261130');
    assert.equal(사슬머리이름(path.join(곳, 'shapes-20261130-copy')), 'shapes-20261130-copy');
    const 기록 = path.join(곳, '한계승인.json');
    const 쓰기 = (v) => fs.writeFileSync(기록, JSON.stringify(v));
    const 바른 = { 종류: 'synk-review-limit-approval/v1', 사슬: 'shapes-20261130', 말씀: 'Close as limits', 날짜: '2026-11-30', 범위: '숫자 읽기 지적',
      지적: { 'shapes-20261130-b:GPT:GA1': '약속 표의 한계 줄', 'shapes-20261130-b:GPT:GA3': '숫자 읽기', 'shapes-20261130-b:아르곤:F1': '카본 F1만' }, 제외낱말: ['serverMask'] };
    쓰기(바른);
    assert.equal(한계승인읽기(기록).사슬, 'shapes-20261130');
    for (const 틀린 of [{ ...바른, 종류: 'x' }, { ...바른, 말씀: ' ' }, { ...바른, 날짜: '11-30' }, { ...바른, 날짜: ['2026-11-30'] }, { ...바른, 범위: '' }, { ...바른, 사슬: '' },
      { ...바른, 지적: {} }, { ...바른, 지적: ['shapes-20261130-b:GPT:GA1'] }, { ...바른, 지적: { GA1: '까닭' } }, { ...바른, 지적: { 'shapes-20261130-b:GA1': '출처 없음' } },
      { ...바른, 지적: { 'shapes-20261130-b:GPT:GA1': '' } }, { ...바른, 제외낱말: [''] }]) {
      쓰기(틀린);
      assert.throws(() => 한계승인읽기(기록), /한계 승인 기록의 꼴이 아니다/, JSON.stringify(틀린));
    }
    fs.writeFileSync(기록, '{');
    assert.throws(() => 한계승인읽기(기록), /JSON이 아니다/);
    assert.throws(() => 한계승인읽기(곳), /파일을 못 읽었다\(EISDIR/, '폴더는 읽기 오류로 알린다');
    쓰기(바른);
    const 표 = { 지적: [{ 번호: 'GA1', 출처: 'GPT', 등급: 'P1', 문제: '3.05와 3.5' }, { 번호: 'GA2', 출처: 'GPT', 등급: 'P0' }, { 번호: 'GA3', 출처: 'GPT', 등급: 'P1', 인용: 'serverMask(lines)' },
      { 번호: 'GA4', 출처: 'GPT', 등급: 'P2' }, { 번호: 'GA5', 출처: 'GPT', 등급: 'P1' }, { 번호: 'F1', 출처: '아르곤', 등급: 'P1' }, { 번호: 'F1', 출처: 'Fable', 등급: 'P1' }] };
    const 승인 = { 파일: 기록 }, 맞음 = { 승인, 고리: 'shapes-20261130-b', 사슬머리: 'shapes-20261130' };
    assert.throws(() => 처리하기(표, ['GA1=한계']), /이유를 붙인다/);
    assert.throws(() => 처리하기(표, ['GA1=한계:약속 표'], { 고리: 맞음.고리, 사슬머리: 맞음.사슬머리 }), /--승인/);
    assert.throws(() => 처리하기(표, ['GA2=한계:약속 표'], 맞음), /P1뿐이다/, 'P0는 닫지 못한다');
    assert.throws(() => 처리하기(표, ['GA4=한계:약속 표'], 맞음), /P1뿐이다/, 'P2도 한계가 아니다(후속)');
    assert.throws(() => 처리하기(표, ['GA3=한계:약속 표'], 맞음), /제외낱말/, '기록이 제외한 낱말이 지적 글에 있으면 닫지 않는다');
    assert.throws(() => 처리하기(표, ['GA5=한계:약속 표'], 맞음), /기록에 shapes-20261130-b:GPT:GA5가 없다/, '기록에 적지 않은 지적은 닫지 않는다');
    assert.throws(() => 처리하기(표, ['Fable:F1=한계:약속 표'], 맞음), /기록에 shapes-20261130-b:Fable:F1가 없다/, '번호가 같아도 출처가 다르면 다른 지적이다');
    assert.deepEqual(처리하기(표, ['아르곤:F1=한계:약속 표'], 맞음), ['F1']);
    assert.throws(() => 처리하기(표, ['GA1=한계:약속 표'], { ...맞음, 고리: 'shapes-20261130-copy', 사슬머리: 'shapes-20261130-copy' }), /사슬/, '이름만 비슷한 다른 사슬');
    assert.throws(() => 처리하기(표, ['GA6한계:약속 표']), /반영\|일부\|안함\|재현안됨\|후속\|한계/);
    assert.deepEqual(처리하기(표, ['GA1=한계:약속 표의 한계 줄'], 맞음), ['GA1']);
    assert.equal(표.지적[0].처리, '한계로 닫음');
    assert.deepEqual(표.지적[0].승인, { 파일: 기록 });
    assert.equal(한계닫힘까닭(표.지적[0], 'shapes-20261130-b', 'shapes-20261130'), null);
    assert.match(한계닫힘까닭(표.지적[0], 'shapes-20261130-b', 'shapes-20261130-copy'), /사슬/);
    assert.match(한계닫힘까닭({ ...표.지적[0], 등급: 'P0' }, 'shapes-20261130-b', 'shapes-20261130'), /P1뿐/);
    assert.match(한계닫힘까닭({ ...표.지적[0], 승인: null }, 'shapes-20261130-b', 'shapes-20261130'), /묶이지 않았다/);
    // 기록에서 그 지적을 빼거나 기록을 지우면 다시 열린다. 다른 지적을 더하는 것은 괜찮다.
    쓰기({ ...바른, 지적: { ...바른.지적, 'shapes-20261130-b:GPT:GA9': '더함' } });
    assert.equal(한계닫힘까닭(표.지적[0], 'shapes-20261130-b', 'shapes-20261130'), null);
    쓰기({ ...바른, 지적: { 'shapes-20261130-b:GPT:GA3': '숫자 읽기' } });
    assert.match(한계닫힘까닭(표.지적[0], 'shapes-20261130-b', 'shapes-20261130'), /없다/);
    fs.rmSync(기록);
    assert.match(한계닫힘까닭(표.지적[0], 'shapes-20261130-b', 'shapes-20261130'), /파일을 못 읽었다\(ENOENT/);
    // 다른 처리로 바꾸면 승인 칸을 지운다
    처리하기(표, ['GA1=반영']);
    assert.equal(표.지적[0].승인, null);
    // 집계: 지금의 기록이 받치는 한계만 닫힌다(처음 검수 · 다시 검수 모두). 기록이 없으면 열린다.
    쓰기(바른);
    const 목록 = { 이름: 'shapes-20261130-b', 한계사슬머리: 'shapes-20261130', 종류: '백엔드', 묶음: [{ 이름: 'A', sha256: 's' }] }, 읽음 = [{ 묶음: 'A', 상태: '읽음', 입력sha256: 's' }];
    const 한계표 = { 지적: [{ 번호: 'GA1', 출처: 'GPT', 등급: 'P1', 처리: '한계로 닫음', 이유: '약속 표', 위치: '', 문제: '', 승인: { 파일: 기록 } }] };
    assert.deepEqual(집계하기(목록, 읽음, 한계표).열린, []);
    assert.deepEqual(집계하기({ ...목록, 갈래: '델타' }, 읽음, 한계표).열린, []);
    assert.equal(집계하기(목록, 읽음, 한계표).GPT.한계, 1);
    assert.deepEqual(집계하기({ ...목록, 한계사슬머리: null }, 읽음, 한계표).열린.map(x => x.번호), ['GA1'], '사슬을 모르면 열린다');
    fs.rmSync(기록);
    assert.deepEqual(집계하기(목록, 읽음, 한계표).열린.map(x => x.번호), ['GA1'], '기록이 없으면 열린다');
  } finally { fs.rmSync(곳, { recursive: true, force: true }); }
});

test('처리: 아르곤 F 묶음과 Fable의 번호가 겹치면 출처를 붙여 가리고, 붙이지 않으면 멈춘다', async () => {
  const { 처리하기 } = await tool();
  const 표 = { 지적: [{ 번호: 'F1', 출처: '아르곤', 등급: 'P2' }, { 번호: 'F1', 출처: 'Fable', 등급: 'P2' }, { 번호: 'F2', 출처: 'Fable', 등급: 'P3' }] };
  assert.throws(() => 처리하기(표, ['F1=반영']), /겹친다/);
  assert.equal(표.지적[0].처리, undefined, '멈추면 아무 칸에도 적지 않는다');
  assert.deepEqual(처리하기(표, ['아르곤:F1=반영', 'Fable:F1=안함:표어 그대로', 'F2=반영']), ['F1', 'F1', 'F2']);
  assert.equal(표.지적[0].처리, '반영');
  assert.equal(표.지적[1].처리, '반영 안 함');
  assert.equal(표.지적[1].이유, '표어 그대로');
  assert.throws(() => 처리하기(표, ['GPT:F1=반영']), /없는 지적/);
  처리하기(표, ['Fable:F1=반영', 'Fable:F1=재확인']);
  assert.equal(표.지적[1].재확인, '통과');
});

test('Fable 답: 보고 끝의 json 블록을 읽고 F1…로 더하며(같은 지적은 한 번), 아르곤 지적에 의견을 붙인다', async () => {
  const { 페이블답읽기, 페이블지적넣기 } = await tool();
  const 답 = 페이블답읽기('보고 글\n```json\n{"findings":[{"grade":"P1","location":"a.js:3","quote":"x","problem":"깨짐","fix":"고침"}],"argonReview":[{"id":"A1","agree":false,"note":"아직 넘침"}],"coverage":{"reviewed":"전부","limitations":"없음","complete":true,"missing":[]},"seen":[]}\n```\n');
  const 표 = { 지적: [{ 번호: 'A1', 출처: '아르곤', 묶음: 'A', 등급: 'P2', 위치: 'b.js:1', 인용: '' }] };
  assert.deepEqual(페이블지적넣기(표, 답), ['F1']);
  assert.deepEqual(페이블지적넣기(표, 답), [], '같은 위치·인용·문제는 다시 넣지 않는다');
  assert.equal(표.지적.find(x => x.번호 === 'A1').페이블의견.동의, false);
  assert.equal(표.페이블.회차, 2);
  assert.throws(() => 페이블답읽기('JSON 없음'), /JSON을 못 찾았다/);
});

test('집계: 아르곤·Fable N건(반영 M)과 배포 조건 — 처리 미정·Fable 재확인 전·덜 읽힌 묶음·Fable 검수 전은 미충족', async () => {
  const { 집계하기 } = await tool();
  const 목록 = { 종류: '화면', 묶음: [{ 이름: 'A', sha256: 's' }, { 이름: 'B', sha256: 't' }] };
  const 읽음 = [{ 묶음: 'A', 상태: '읽음', 입력sha256: 's' }, { 묶음: 'B', 상태: '읽음', 입력sha256: 't' }];
  const 지적 = (번호, 출처, 등급, 처리 = null, 재확인 = null) => ({ 번호, 출처, 등급, 처리, 재확인, 위치: '', 문제: '', 이유: 처리 && 처리 !== '반영' ? '까닭' : '' });
  let 표 = { 지적: [지적('A1', '아르곤', 'P1', '반영'), 지적('A2', '아르곤', 'P2', '반영 안 함'), 지적('B1', '아르곤', 'P1', '재현 안 됨')] };
  let s = 집계하기(목록, 읽음, 표);
  assert.equal(s.한줄, '아르곤 3건(반영 1)');
  assert.equal(s.배포조건충족, false);
  assert.ok(s.조건.includes('Fable 최종 검수 전'));
  표 = { ...표, 지적: [...표.지적, 지적('F1', 'Fable', 'P1', '반영')], 페이블: { 회차: 1 } };
  s = 집계하기(목록, 읽음, 표);
  assert.equal(s.한줄, '아르곤 3건(반영 1) · Fable 1건(반영 1)');
  assert.deepEqual(s.열린.map(x => x.번호), ['F1'], 'Fable P1은 반영 뒤 같은 Fable의 재확인까지');
  표.지적[3].재확인 = '통과';
  assert.equal(집계하기(목록, 읽음, 표).배포조건충족, true);
  assert.equal(집계하기(목록, [읽음[0], { ...읽음[1], 상태: '덜 읽음' }], 표).배포조건충족, false);
  assert.equal(집계하기(목록, [읽음[0], { ...읽음[1], 입력sha256: '다름' }], 표).배포조건충족, false);
  // 백엔드는 Fable이 관문이 아니다. 아르곤이 막히면 Fable로 대신해야 한다.
  const 백 = { 종류: '백엔드', 묶음: [{ 이름: 'A', sha256: 's' }] };
  assert.equal(집계하기(백, [읽음[0]], { 지적: [지적('A1', '아르곤', 'P2')] }).배포조건충족, true);
  const 막 = 집계하기(백, [{ 묶음: 'A', 상태: '막힘', 입력sha256: 's' }], { 지적: [] });
  assert.equal(막.한줄, '아르곤 막힘(한도·로그인)');
  assert.ok(막.조건.some(x => /Fable 검수로 대신/.test(x)));
});

test('준비 → 아르곤(가짜) → 처리 → 집계: 생성물은 빼고, 긴 줄은 낱말, 입력 SHA가 바뀌면 멈추고, 막히면 남은 묶음을 보내지 않는다', async t => {
  const { 준비하기, 아르곤보내기, 지적표읽기, 처리하기, 집계하기, 묶음상태들 } = await tool();
  const r = 임시저장소(t, { 'src/app.js': 'export const a = 1;\nexport const b = 2;\n', 'src/view.mjs': `export const 화면 = \`${'<p>글</p>'.repeat(80)}<p>옛 글</p>\`;\n`, 'dist/app.js': '묶음\n' });
  r.쓰기('src/app.js', 'export const a = 1;\nexport const b = 3;\n');
  r.쓰기('src/view.mjs', `export const 화면 = \`${'<p>글</p>'.repeat(80)}<p>새 글</p>\`;\n`);
  r.쓰기('dist/app.js', '새 묶음\n');
  r.쓰기('src/new.js', 'export const c = 4;\n');
  r.g('add', 'src/app.js'); r.g('commit', '-q', '-m', '고침: b를 3으로');
  fs.writeFileSync(path.join(r.뿌리, '배경.md'), '배경: b를 3으로 바꾸고 화면 글을 고쳤다.');
  const { 폴더, 목록 } = await 준비하기({ 이름: '시험', 폴더: r.출력, 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕, 배경: path.join(r.뿌리, '배경.md'), 크기: '40000' });
  assert.deepEqual(목록.파일.map(f => `${f.상태} ${f.경로}${f.뺀까닭 ? ' 뺌' : ''} ${f.꼴 || ''}`.trim()),
    ['M dist/app.js 뺌', 'M src/app.js diff', 'A src/new.js 새 파일', 'M src/view.mjs 낱말']);
  const 묶음 = 목록.묶음[0];
  const 글 = fs.readFileSync(path.join(폴더, 묶음.파일), 'utf8');
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(폴더, 묶음.파일))).digest('hex'), 묶음.sha256);
  assert.match(글, /배경: b를 3으로/);
  assert.match(글, /고침: b를 3으로/);
  assert.match(글, /\[view\.mjs:1\] … .{1,70}\[-옛-\]\{\+새\+\} 글<\/p>`;$/m, '띄어쓰기 없는 긴 줄도 바뀐 낱말만');
  assert.match(글, /dist\/app\.js .*뺌: 생성물/);
  assert.ok(!/새 묶음/.test(글), '뺀 생성물의 내용은 싣지 않는다');
  assert.ok(fs.existsSync(path.join(폴더, 'fable.md')) && fs.existsSync(path.join(폴더, 'diff.patch')));
  assert.match(fs.readFileSync(path.join(폴더, 'diff.patch'), 'utf8'), /src\/new\.js/);

  const 부름 = [];
  const 잘읽음 = async ({ prompt, model, thinking, schema }) => {
    부름.push({ model, thinking, sha: crypto.createHash('sha256').update(prompt).digest('hex') });
    assert.equal(model, 'gemini-4-carbon');
    assert.ok(schema.required.includes('endMarker'));
    const 표식 = /자료 끝 표식: (\S+)\s*$/.exec(prompt)[1];
    const seen = [...prompt.matchAll(/^### \[([^\]]+)\]/gm)].map(m => m[1]);
    return { text: JSON.stringify({ findings: [{ grade: 'P1', location: 'src/app.js:2', quote: 'b = 3', problem: '부르는 곳이 2를 기대한다', fix: '부르는 곳도 고친다' }], seen, coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] }, endMarker: 표식 }), selectedModel: 'gemini-4-carbon-high', usage: { input_tokens: 10 } };
  };
  const 몫 = () => ({ 주간: 0.25, 다섯시간: 0.8 });
  const 결과 = await 아르곤보내기(폴더, 목록, { call: 잘읽음, 몫 });
  assert.deepEqual(결과.map(x => x.상태), 목록.묶음.map(() => '읽음'));
  assert.equal(부름[0].thinking, 'high', '백엔드도 카본 high(11-11)');
  assert.equal(부름[0].sha, 묶음.sha256, '보낸 바이트 = 준비한 묶음');
  const 표 = 지적표읽기(폴더);
  assert.equal(표.지적[0].번호, 'A1');
  assert.equal((await 아르곤보내기(폴더, 목록, { call: async () => assert.fail('읽은 묶음은 다시 보내지 않는다'), 몫 })).length, 목록.묶음.length);

  처리하기(표, ['A1=반영']);
  fs.writeFileSync(path.join(폴더, '지적표.json'), JSON.stringify(표));
  const s = 집계하기(목록, 결과, 지적표읽기(폴더));
  assert.equal(s.한줄, `아르곤 ${표.지적.length}건(반영 1) · GPT 미실행`);
  assert.equal(s.배포조건충족, false, '새 판은 필수 GPT 미실행을 막는다');

  // 다시 보낸 답이 잘렸으면 앞의 읽은 답과 지적을 그대로 두고 그 시도만 실패들에 적는다
  const 잘린답 = async ({ prompt }) => ({ text: JSON.stringify({ findings: [], seen: [], coverage: { reviewed: '', limitations: '' }, endMarker: 'truncated' }) });
  // 결과가 있는 묶음은 사람이 고를 때만 다시 보낸다(Fable F2): 잘린 묶음도 --다시·--묶음 없이 다시 돌리면 건너뛴다
  const 잘림폴더 = path.join(r.뿌리, 'out-잘림');
  const 잘림목록 = (await 준비하기({ 이름: '잘림', 폴더: 잘림폴더, 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 })).목록;
  assert.equal((await 아르곤보내기(잘림폴더, 잘림목록, { call: 잘린답, 몫 }))[0].상태, '잘림');
  await 아르곤보내기(잘림폴더, 잘림목록, { call: async () => assert.fail('잘린 묶음을 저절로 다시 보내지 않는다'), 몫 });
  assert.equal((await 아르곤보내기(잘림폴더, 잘림목록, { call: 잘읽음, 몫, 고른: [잘림목록.묶음[0].이름] }))[0].상태, '읽음', '--묶음으로 고르면 다시 보낸다');
  const 다시 = await 아르곤보내기(폴더, 목록, { call: 잘린답, 몫, 다시: true });
  assert.equal(다시[0].상태, '읽음');
  assert.equal(다시[0].실패들.at(-1).상태, '잘림');
  assert.equal(지적표읽기(폴더).지적[0].번호, 'A1', '앞 답의 지적이 남는다');
  assert.deepEqual(묶음상태들(폴더, { ...목록, 묶음: [...목록.묶음, { ...묶음, 이름: 'Q' }] }).map(b => b.상태), [...목록.묶음.map(() => '읽음'), '안 보냄'], '보내지 않은 묶음도 상태에 든다');

  fs.appendFileSync(path.join(폴더, 묶음.파일), '덧붙임');
  await assert.rejects(아르곤보내기(폴더, 목록, { call: 잘읽음, 몫, 다시: true }), /입력 SHA/);
  fs.writeFileSync(path.join(폴더, 묶음.파일), 글);
  const 막힘 = await 아르곤보내기(폴더, { ...목록, 묶음: [묶음, { ...묶음, 이름: 'Z' }] }, { call: async () => { throw new Error('구독 통로 실패(종료 2) — RESOURCE_EXHAUSTED quota'); }, 몫, 다시: true });
  assert.deepEqual(막힘.map(x => x.묶음), ['A'], '막히면 남은 묶음(Z)을 보내지 않는다');
  assert.equal(막힘[0].실패들.at(-1).상태, '막힘', '앞의 읽은 답은 두고 막힌 시도만 적는다');
  const 끝몫 = await 아르곤보내기(폴더, 목록, { call: async () => assert.fail('몫이 0이면 부르지 않는다'), 몫: () => ({ 주간: 0 }), 다시: true });
  assert.equal(끝몫[0].실패들.at(-1).상태, '막힘');
  // 쓸 만한 답이 없던 묶음이 막히면 그 묶음은 「막힘」이다. 백엔드는 GPT가 먼저라 아르곤만 막혀서는 Fable 차례가 아니고,
  // GPT·아르곤이 다 막히면 Fable로 대신하라고 한다 — 판 7로 봉인한 묶음도 그록 없이 같다(그록은 검수에서 빠졌다)
  const 새폴더 = path.join(r.뿌리, 'out-막힘');
  const 막힌목록 = (await 준비하기({ 이름: '막힘', 폴더: 새폴더, 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕, 정책판: 7 })).목록;
  const 처음막힘 = await 아르곤보내기(새폴더, 막힌목록, { call: async () => { throw new Error('login required'); }, 몫 });
  assert.equal(처음막힘[0].상태, '막힘');
  assert.ok(!집계하기(막힌목록, 처음막힘, 지적표읽기(새폴더)).조건.some(x => /Fable 검수로 대신/.test(x)), 'GPT를 안 돌렸으면 Fable 차례가 아니다');
  const { GPT보내기 } = await tool();
  // GPT가 한도로 막히면 생략이다 — 대신 사슬은 로그인 막힘으로 본다
  const G막힘 = await GPT보내기(새폴더, 막힌목록, { call: async () => { throw new Error('GPT login 필요 — not logged in'); }, 몫 });
  assert.equal(G막힘[0].상태, '막힘');
  const 막힌집계 = 집계하기(막힌목록, 처음막힘, 지적표읽기(새폴더), G막힘).조건;
  assert.ok(막힌집계.some(x => /GPT·아르곤 검수가 막혀 Fable 검수로 대신/.test(x)), 막힌집계.join(' / '));
});

async function 화면캡처시험(t) {
  let browser;
  try {
    const { chromium } = require('playwright');
    browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => chromium.launch({ headless: true }));
  } catch { /* 아래에서 건너뜀 */ }
  if (!browser) { t.skip('브라우저를 띄울 수 없다(playwright·Chrome 없음)'); return null; }
  await browser.close();
  const { 준비하기, 페이블하기 } = await tool();
  const 쪽 = (글, 꾸밈 = 'style.css') => `<!doctype html><html lang="ko"><meta charset="utf-8"><link rel="icon" href="data:,"><title>시험</title><link rel="stylesheet" href="./${꾸밈}"><main><h1>SYNK</h1><p id="p">${글}</p></main><script src="./app.js"></script></html>`;
  const r = 임시저장소(t, { 'site/index.html': 쪽('옛 글'), 'site/style.css': 'main{font:20px sans-serif;padding:30px;margin:0 auto;max-width:900px}', 'site/app.js': 'document.title = "시험";\n' });
  // 꾸밈 파일 이름을 바꾼다(git mv) — 「전」의 바탕 HTML이 옛 이름을 부르면 그 판 바이트를 내줘야 한다(아르곤 A2)
  r.g('mv', 'site/style.css', 'site/look.css');
  r.쓰기('site/look.css', 'main{font:20px sans-serif;padding:30px;margin:0 auto;max-width:900px;background:#fde}');
  r.쓰기('site/index.html', 쪽('새 글 — 길게 바꾼 글', 'look.css'));
  r.쓰기('site/app.js', 'console.error("새로 생긴 오류");\n');
  return { r, 준비하기, 페이블하기 };
}

test('화면 캡처: 「전」은 바뀐 파일만 바탕 판으로 끼우고, 두 폭의 그림 차이·보이는 글 차이·새 콘솔 오류를 묶음에 싣는다', async t => {
  const fixture = await 화면캡처시험(t);
  if (!fixture) return;
  const { r, 준비하기 } = fixture;
  const { 폴더, 목록 } = await 준비하기({ 이름: '화면시험', 폴더: r.출력, 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 화면: ['홈=site/index.html'] });
  const 장 = (판, 기기) => 목록.화면.장들.find(x => x.판 === 판 && x.기기 === 기기 && x.이름 === '홈');
  for (const 판 of ['전', '후']) for (const 기기 of ['1440', '390']) assert.ok(fs.existsSync(path.join(폴더, 장(판, 기기).그림)), `${판} ${기기} 그림`);
  assert.match(fs.readFileSync(path.join(폴더, 장('전', '1440').그림.replace(/\.png$/, '.txt')), 'utf8'), /옛 글/, '전은 바탕 판 HTML');
  assert.ok(장('후', '1440').오류.some(e => /새로 생긴 오류/.test(e)), '후는 지금 판 JS');
  assert.deepEqual(장('전', '1440').오류, [], '전은 바뀐 JS와 이름이 바뀐 옛 CSS까지 바탕 판으로 끼운다(404 없음)');
  assert.ok(목록.화면.차이들.every(x => !x.같음 && fs.existsSync(path.join(폴더, x.그림))));
  assert.deepEqual(목록.화면.못끼움, []);
  const 묶음글 = 목록.묶음.map(b => fs.readFileSync(path.join(폴더, b.파일), 'utf8')).join('\n');
  assert.match(묶음글, /화면 「홈」/);
  assert.match(묶음글, /새 오류: 콘솔 새로 생긴 오류/);
  assert.match(묶음글, /-.*옛 글[\s\S]*\+.*새 글/);
  assert.match(fs.readFileSync(path.join(폴더, 'fable.md'), 'utf8'), /\| 홈 \| 1440 \| `캡처\/전\/1440\/홈\.png` \| `캡처\/후\/1440\/홈\.png` \|/);
});

test('화면 캡처: Fable 앞에서는 고친 후만 다시 찍고 준비 때의 전을 보존한다', async t => {
  const fixture = await 화면캡처시험(t);
  if (!fixture) return;
  const { r, 준비하기, 페이블하기 } = fixture;
  const { 폴더 } = await 준비하기({ 이름: '화면시험', 폴더: r.출력, 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 화면: ['홈=site/index.html'] });
  // 고친 뒤(Fable 앞): 후만 다시 찍어 준비 때의 전과 견준다
  r.쓰기('site/app.js', 'document.title = "고침";\n');
  await 페이블하기(폴더, { 시험: false });
  const 페 = JSON.parse(fs.readFileSync(path.join(폴더, '페이블자료.json'), 'utf8'));
  assert.ok(!페.화면.장들.find(x => x.판 === '후' && x.기기 === '1440').오류.length, '고친 뒤 후 그림에는 오류가 없다');
  assert.ok(페.화면.장들.some(x => x.판 === '전' && x.그림.startsWith('캡처/전/')), '전은 준비 때 그림');
});

test('화면 캡처: 장면이 연 첫 문서의 404도 오류로 센다', async t => {
  const fixture = await 화면캡처시험(t);
  if (!fixture) return;
  const { r, 준비하기 } = fixture;
  const 장면 = path.join(r.뿌리, '장면.mjs');
  fs.writeFileSync(장면, "export default async ({ page, 찍기, 주소들 }) => {\n  await page.goto(주소들['홈'].replace('index.html', 'missing.html'));\n  await 찍기('없음');\n  await page.goto(주소들['홈']);\n  await 찍기('첫');\n};\n");
  const 둘 = await 준비하기({ 이름: '장면시험', 폴더: path.join(r.뿌리, 'out2'), 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 화면: ['홈=site/index.html'], 장면 });
  assert.deepEqual(둘.목록.화면.화면들.map(x => x.이름), ['없음', '첫']);
  assert.match(둘.목록.화면.화면들[1].주소.후, /site\/index\.html$/, '404 뒤의 정상 장면은 자기 문서 주소를 보존한다');
  assert.ok(둘.목록.화면.장들.find(x => x.이름 === '없음' && x.판 === '후').오류.some(e => /^HTTP 404 /.test(e)), '장면이 연 첫 문서의 404도 센다(Fable F5)');
});

test('화면 캡처: 같은 이름의 장면 둘을 구분하고 바뀐 글을 묶음에 싣는다', async t => {
  const fixture = await 화면캡처시험(t);
  if (!fixture) return;
  const { r, 준비하기 } = fixture;
  r.쓰기('site/app.js', 'document.title = "고침";\n');
  // --장면: 장면이 찍은 이름(같은 이름 두 번이면 -2)이 화면 목록·묶음 항목이 된다(아르곤 A1)
  const 장면 = path.join(r.뿌리, '장면.mjs');
  fs.writeFileSync(장면, "export default async ({ page, 찍기, 주소들 }) => {\n  await page.goto(주소들['홈']);\n  await 찍기('첫');\n  await page.evaluate(() => { document.querySelector('#p').textContent = '눌러서 바뀐 글'; });\n  await 찍기('첫');\n};\n");
  const 둘 = await 준비하기({ 이름: '장면시험', 폴더: path.join(r.뿌리, 'out2'), 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 화면: ['홈=site/index.html'], 장면 });
  assert.deepEqual(둘.목록.화면.화면들.map(x => x.이름), ['첫', '첫-2']);
  assert.match(둘.목록.화면.화면들[0].주소.후, /site\/index\.html$/);
  const 둘글 = 둘.목록.묶음.map(b => fs.readFileSync(path.join(둘.폴더, b.파일), 'utf8')).join('\n');
  assert.match(둘글, /화면 「첫」/);
  assert.match(둘글, /화면 「첫-2」[\s\S]*눌러서 바뀐 글/);
});

const 블롭 = b => crypto.createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${Buffer.byteLength(b)}\0`), Buffer.from(b)])).digest('hex');
const 넣기 = (뿌리, 표) => { for (const [p, v] of Object.entries(표)) { const f = path.join(뿌리, ...p.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, v); } };

test('「전」 판보기(배포 후보, 11-01): 후보 뿌리는 후보 경로를 가장 많이 품은 폴더 하나, 아는 공개 경로는 앞판·새 파일은 404, 그 밖은 바탕 판', async () => {
  const api = await tool();
  const { 경로찾기만들기 } = await import(pathToFileURL(path.join(root, 'tools/lib/검수캡처.mjs')));
  // SYNK-website 꼴: dist/가 공개 뿌리이고, 꼬리가 같은 src/index.html · qa 백업도 있다
  const 파일들 = ['dist/index.html', 'dist/en/index.html', 'dist/mn/index.html', 'dist/assets/v10/home-body.css', 'src/index.html', 'qa/backup/dist/atlas/index.html', 'site-v10/home-body.css'];
  assert.deepEqual(api.후보뿌리찾기(파일들, ['index.html', 'en/index.html', 'assets/v10/home-body.css']), { 뿌리: 'dist/', 동률: [] });
  const 하나 = api.후보뿌리찾기(파일들, ['index.html']);
  assert.equal(하나.뿌리, null, 'index.html 하나로는 dist/·dist/en/·src/가 같아 고르지 않는다');
  assert.ok(하나.동률.includes('dist/') && 하나.동률.includes('src/'));
  assert.deepEqual(api.후보뿌리찾기(파일들, ['없음.js']), { 뿌리: null, 동률: [] });
  assert.deepEqual(api.후보뿌리찾기(['index.html', 'a/b.js', 'x/a/b.js'], ['index.html', 'a/b.js']), { 뿌리: '', 동률: [] }, '저장소 맨 위가 공개 뿌리일 수도 있다');
  // 원고 안(무시 안 된 qa·.tmp)에 둔 후보 폴더와 옛 후보 폴더는 모든 경로를 품어도 뿌리가 아니다(GPT GA1) — 후보.json이 든 폴더는 뺀다
  const 후보안 = ['qa/pub-cand/후보.json', 'qa/pub-cand/index.html', 'qa/pub-cand/en/index.html', 'qa/pub-cand/assets/v10/home-body.css', 'qa/pub-cand/new/index.html',
    'qa/pub-cand/.앞판/index.html', 'qa/pub-cand/.앞판/en/index.html', '.tmp/pub-cand6/후보.json', '.tmp/pub-cand6/index.html', '.tmp/pub-cand6/en/index.html'];
  const 넷 = ['index.html', 'en/index.html', 'assets/v10/home-body.css', 'new/index.html'];
  assert.deepEqual(api.후보뿌리찾기([...파일들, ...후보안], 넷), { 뿌리: 'dist/', 동률: [] });

  const 바탕판 = { 'dist/en/index.html': '바탕 옛 영어', 'dist/en/new/index.html': '바탕에만 있는 새 쪽', 'src/index.html': '바탕 틀' };
  const 바탕 = Object.assign(p => (바탕판[p] == null ? undefined : Buffer.from(바탕판[p])), { 경로들: Object.keys(바탕판) });
  const 앞판 = new Map([['en/index.html', Buffer.from('공개본 영어')], ['index.html', Buffer.from('공개본 홈')]]);
  const 보기 = api.전판보기만들기(바탕, { 앞판, 새: new Set(['en/new/index.html']), 뿌리: 'dist/' });
  assert.equal(String(보기('dist/en/index.html')), '공개본 영어', '바탕 커밋의 낡은 dist 대신 지금 공개본');
  assert.equal(String(보기(`${api.공개표}index.html`)), '공개본 홈');
  assert.equal(보기('dist/en/new/index.html'), null, '후보가 「새」로 적은 파일은 공개본에 없다(404)');
  assert.equal(String(보기('src/index.html')), '바탕 틀', '뿌리 밖은 꼬리가 같아도 바탕 판');
  assert.equal(보기('dist/assets/other.css'), undefined, '후보 밖 파일은 지금처럼');
  assert.equal(보기.공개경로('dist/en/index.html'), 'en/index.html');
  assert.equal(보기.공개경로('dist/assets/other.css'), null);
  assert.deepEqual(보기.경로들, 바탕.경로들);
  const 뿌리없음 = api.전판보기만들기(바탕, { 앞판, 뿌리: null });
  assert.equal(String(뿌리없음('dist/en/index.html')), '바탕 옛 영어', '뿌리를 못 정하면 저장소 경로 요청은 지금처럼 바탕 판');
  assert.equal(String(뿌리없음(`${api.공개표}en/index.html`)), '공개본 영어', '주소로 찾은 공개 경로는 뿌리 없이도 잇는다');

  const 헷갈림 = new Set();
  const 경로찾기 = 경로찾기만들기({ 정적주소: 'http://127.0.0.1:5555', 바뀐경로들: ['dist/en/index.html', 'dist/index.html', 'dist/assets/v10/home-ask.css'], 헷갈림 });
  const 찾기 = api.전경로찾기만들기({ 명시찾기: 경로찾기만들기({ 정적주소: 'http://127.0.0.1:5555' }), 경로찾기, 아는: 보기.아는 });
  assert.equal(찾기('http://127.0.0.1:4871/en/'), `${api.공개표}en/index.html`, '공개 트리를 내주는 이 PC 서버의 길 = 공개 경로');
  assert.equal(찾기('http://127.0.0.1:4871/'), `${api.공개표}index.html`, '꼬리 맞춤으로는 헷갈리는 첫 쪽도 잇는다');
  assert.equal(헷갈림.size, 0);
  assert.equal(찾기('http://127.0.0.1:4871/assets/v10/home-ask.css?v=1'), 'dist/assets/v10/home-ask.css', '후보 밖 파일은 지금처럼 꼬리 맞춤');
  assert.equal(찾기('http://127.0.0.1:5555/dist/en/index.html'), 'dist/en/index.html', '이 도구의 정적 서버는 저장소 경로 그대로');
  assert.equal(찾기('https://synk.im/en/'), null, '밖의 사이트는 건드리지 않는다');
});

// 각 회귀는 독립 후보와 서버를 쓴다. 한 시험에 캡처를 누적해 CI의 120초 제한을 넘기지 않는다.
async function 후보캡처시험(t, 후보만들기 = true) {
  let browser;
  try {
    const { chromium } = require('playwright');
    browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => chromium.launch({ headless: true }));
  } catch { /* 아래에서 건너뜀 */ }
  if (!browser) return t.skip('브라우저를 띄울 수 없다(playwright·Chrome 없음)');
  await browser.close();
  const { 준비하기 } = await tool();
  const { 정적서버 } = await import(pathToFileURL(path.join(root, 'tools/lib/검수캡처.mjs')));
  const 쪽 = 글 => `<!doctype html><html lang="ko"><meta charset="utf-8"><link rel="icon" href="data:,"><title>시험</title><main><p id="p">${글}</p></main></html>`;
  // 10-31 home-slim-20261031-c 꼴: 바탕 커밋의 dist는 공개본보다 낡았고, 합친 다른 가지가 dist/en/index.html을 바꿔 바탕과 작업본이 다르다
  const r = 임시저장소(t, { 'dist/index.html': 쪽('바탕 홈'), 'dist/en/index.html': 쪽('바탕 영어 줄이기 전'), 'dist/en/new/index.html': 쪽('바탕에만 있는 새 쪽'), 'site/content.mjs': "export const 홈 = '옛';\n" });
  r.쓰기('site/content.mjs', "export const 홈 = '새';\n");
  r.쓰기('dist/en/index.html', 쪽('합친 가지의 영어'));
  const 후보 = { 'index.html': 쪽('후보 홈'), 'en/index.html': 쪽('후보 영어'), 'en/new/index.html': 쪽('후보 새 쪽 전용') };
  const 공개본 = { 'index.html': 쪽('공개본 홈'), 'en/index.html': 쪽('공개본 영어 줄인 뒤') };
  // 후 = 공개 트리(지금 공개본 + 후보)를 내주는 이 PC 서버 — 전도 같은 주소다(바꿔 끼우는 것은 도구)
  const 공개트리 = path.join(r.뿌리, 'pub');
  넣기(공개트리, 공개본); // 서버가 낡은 판이어도 후 캡처는 후보 바이트여야 한다.
  const 서버 = await 정적서버(공개트리);
  t.after(() => 서버.닫기());
  const 글 = (폴더, 목록, 판, 이름) => fs.readFileSync(path.join(폴더, 목록.화면.장들.find(x => x.판 === 판 && x.기기 === '1440' && x.이름 === 이름).그림.replace(/\.png$/, '.txt')), 'utf8');
  // 공개 도구(--후보폴더)가 쓴 꼴: 후보 바이트 · .앞판(그 공개 커밋의 blob) · 후보.json. 원고 안의 무시 안 된 qa/에 둔다 —
  // 후보 자신(과 그 .앞판)이 모든 공개 경로를 품어도 후보 뿌리로 뽑히면 안 된다(GPT GA1). 검수 범위는 --경로로 원고만.
  const 후보폴더 = path.join(r.저장소, 'qa', 'pub-cand');
  if (후보만들기) {
    넣기(후보폴더, 후보); 넣기(path.join(후보폴더, '.앞판'), 공개본);
    fs.writeFileSync(path.join(후보폴더, '후보.json'), JSON.stringify({ 판: 1, 종류: 'synk.im', 위: 'abc123', 계획: '0abf52b987c8',
      항목: Object.entries(후보).map(([경로, v]) => ({ 경로, 종류: 공개본[경로] ? '바꿈' : '새', sha256: crypto.createHash('sha256').update(v).digest('hex'), 모드: '100644' })),
      앞판: Object.fromEntries(Object.entries(공개본).map(([경로, v]) => [경로, 블롭(v)])) }));
  }
  const 옵션 = 이름 => ({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 배포후보: 후보폴더, 경로: ['site', 'dist'] });
  const api = await tool();
  return { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 };
}

test('화면 캡처(배포 후보, 11-01): 후보가 없으면 바탕 판을 끼운다', async t => {
  const f = await 후보캡처시험(t, false); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  const 없음 = await 준비하기({ 이름: '바탕전', 폴더: path.join(r.뿌리, 'out-base'), 저장소: r.저장소, 종류: '화면', 바탕: r.바탕,
    화면: [`영어=${서버.주소}/en/`, '정적=dist/en/index.html'] });
  assert.match(글(없음.폴더, 없음.목록, '전', '영어'), /바탕 영어 줄이기 전/, '후보가 없으면 지금처럼 바뀐 파일만 바탕 판');
  assert.match(글(없음.폴더, 없음.목록, '전', '정적'), /바탕 영어 줄이기 전/);
  assert.equal(없음.목록.화면.전앞판, undefined);
  assert.match(fs.readFileSync(path.join(없음.폴더, 'fable.md'), 'utf8'), /전 = 바탕 판, 후 = 지금 판/);
});

test('화면 캡처(배포 후보, 11-01): 앞판과 후보를 주소와 정적 경로에 끼우고 증명에 묶는다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  const 있음 = await 준비하기({ 이름: '앞판전', 폴더: path.join(r.뿌리, 'out-cand'), 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 배포후보: 후보폴더, 경로: ['site', 'dist'],
    화면: [`영어=${서버.주소}/en/`, `새쪽=${서버.주소}/en/new/`, '정적=dist/en/index.html'] });
  assert.deepEqual(있음.목록.파일.map(f => f.경로), ['dist/en/index.html', 'site/content.mjs']);
  assert.match(글(있음.폴더, 있음.목록, '전', '영어'), /공개본 영어 줄인 뒤/, '주소 화면의 전 = 후보의 .앞판(지금 공개본)');
  assert.doesNotMatch(글(있음.폴더, 있음.목록, '전', '영어'), /바탕 영어|합친 가지/);
  assert.match(글(있음.폴더, 있음.목록, '후', '영어'), /후보 영어/, '후는 낡은 서버 대신 검수 후보');
  assert.match(글(있음.폴더, 있음.목록, '전', '정적'), /공개본 영어 줄인 뒤/, '저장소 경로 화면도 후보 뿌리(dist/)로 이어 공개본');
  assert.match(글(있음.폴더, 있음.목록, '후', '정적'), /후보 영어/);
  assert.match(글(있음.폴더, 있음.목록, '전', '새쪽'), /그 판에 없음/, '후보가 「새」로 적은 쪽은 공개본에 없다(404)');
  assert.match(글(있음.폴더, 있음.목록, '후', '새쪽'), /새 쪽/);
  assert.deepEqual(있음.목록.화면.전앞판, { 앞판: 2, 새: 1, 끼움: ['en/index.html', 'en/new/index.html'], 뿌리찾기: { 뿌리: 'dist/', 동률: [] } });
  assert.deepEqual(있음.목록.화면.후후보.끼움, ['en/index.html', 'en/new/index.html']);
  assert.match(있음.목록.화면.후후보.manifestSha256, /^[a-f0-9]{64}$/);
  assert.ok(!있음.목록.화면.못끼움.includes('dist/en/index.html'), '공개본으로 끼운 파일은 못 끼운 것으로 세지 않는다');
  assert.deepEqual(있음.목록.증명.후보앞판, { 위: 'abc123', 항목: Object.fromEntries(Object.entries(공개본).map(([경로, v]) => [경로, 블롭(v)])) }, '전 캡처가 쓴 앞판이 증명에 묶인 그 판이다');
  const 묶음글 = 있음.목록.묶음.map(b => fs.readFileSync(path.join(있음.폴더, b.파일), 'utf8')).join('\n');
  assert.match(묶음글, /화면 「영어」[^\n]*\(전: 같은 주소에 배포 후보의 파일은 지금 공개본\(\.앞판\), 그 밖의 바뀐 파일은 바탕 판\)/);
  assert.match(fs.readFileSync(path.join(있음.폴더, 'fable.md'), 'utf8'), /전 = 지금 공개본\(배포 후보의 \.앞판 2개를 끼움/);
});

for (const 이름 of ['영어', '새쪽', '정적']) test(`화면 캡처(배포 후보, 11-01): 최종 검수의 ${이름} 후 캡처도 후보 뿌리를 찾는다`, async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  const 있음 = await 준비하기({ 이름: '앞판전', 폴더: path.join(r.뿌리, 'out-cand'), 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 배포후보: 후보폴더, 경로: ['site', 'dist'],
    화면: [{ 영어: `영어=${서버.주소}/en/`, 새쪽: `새쪽=${서버.주소}/en/new/`, 정적: '정적=dist/en/index.html' }[이름]] });
  // 최종 검수는 「후」만 다시 찍는다. 정적 경로도 후보 뿌리를 계속 찾아야 한다.
  await api.페이블하기(있음.폴더, { 시험: false });
  const 최종 = JSON.parse(fs.readFileSync(path.join(있음.폴더, '페이블자료.json'), 'utf8'));
  const 캡처 = 최종.화면 || 최종.자료?.화면;
  assert.ok(캡처, '최종 캡처 자료');
  const 후장들 = 캡처.장들.filter(x => x.판 === '후');
  assert.deepEqual(후장들.map(x => `${x.기기}/${x.이름}`).sort(), [`1440/${이름}`, `390/${이름}`].sort());
  assert.ok(후장들.every(x => x.후보끼움.length > 0));
});

test('화면 캡처(배포 후보, 11-01): 앞판 증명이 없는 후보의 전은 지정한 바탕이다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  const { 후보읽기 } = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const 있음 = { 목록: { 설정: api.설정만들기(옵션('화면계약')), 파일: [{ 경로: 'dist/en/index.html' }, { 경로: 'site/content.mjs' }], 증명: { 배포후보: 후보읽기(후보폴더) } } };
  // 앞판 증명이 없으면, 공개본에 없는 새 후보라도 전은 지정 바탕이다.
  const 사용자폴더 = path.join(r.뿌리, 'out-custom');
  const 사용자화면 = await api.화면찍기({ ...있음.목록.설정, 파일경로들: 있음.목록.파일.map(x => x.경로), 화면: [{ 이름: '새쪽', 전: { 종류: '경로', 값: 'dist/en/new/index.html' }, 후: { 종류: '경로', 값: 'dist/en/new/index.html' } }] }, 사용자폴더,
    { 후보: 있음.목록.증명.배포후보, 후보앞판: { 판: new Map(), 증명: null } });
  assert.equal(사용자화면.전앞판, undefined);
  assert.match(글(사용자폴더, { 화면: 사용자화면 }, '전', '새쪽'), /바탕에만 있는 새 쪽/);
  assert.match(글(사용자폴더, { 화면: 사용자화면 }, '후', '새쪽'), /후보 새 쪽 전용/);
  assert.doesNotMatch(글(사용자폴더, { 화면: 사용자화면 }, '후', '새쪽'), /바탕에만/);
});

test('화면 캡처(배포 후보, 11-01): 앞판 파일이 없는 새 후보의 전은 404다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  const { 후보읽기 } = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const 있음 = { 목록: { 설정: api.설정만들기(옵션('화면계약')), 파일: [{ 경로: 'dist/en/index.html' }, { 경로: 'site/content.mjs' }], 증명: { 배포후보: 후보읽기(후보폴더) } } };
  // 새 파일만 있어 .앞판 증명이 없는 일반 후보도 전은 404다.
  const 새폴더 = path.join(r.뿌리, 'new-only-candidate');
  넣기(새폴더, { 'en/new/index.html': 후보['en/new/index.html'] });
  const 새후보 = { ...있음.목록.증명.배포후보, 항목: 있음.목록.증명.배포후보.항목.filter(x => x.경로 === 'en/new/index.html') };
  const 새출력 = path.join(r.뿌리, 'out-new-only');
  const 새화면 = await api.화면찍기({ ...있음.목록.설정, 배포후보: 새폴더, 파일경로들: 있음.목록.파일.map(x => x.경로), 화면: [{ 이름: '새쪽', 전: { 종류: '경로', 값: 'dist/en/new/index.html' }, 후: { 종류: '경로', 값: 'dist/en/new/index.html' } }] }, 새출력,
    { 후보: 새후보, 후보앞판: { 판: new Map(), 증명: null }, 앞판씀: true });
  assert.match(글(새출력, { 화면: 새화면 }, '전', '새쪽'), /그 판에 없음/);
  assert.match(글(새출력, { 화면: 새화면 }, '후', '새쪽'), /후보 새 쪽 전용/);
});

test('화면 캡처(배포 후보, 11-01): SPA 이동은 같은 문서를 인정하고 외부 주소는 거절한다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  const spa장면 = path.join(r.뿌리, 'spa-scene.mjs');
  fs.writeFileSync(spa장면, `export default async ({page,찍기,주소들})=>{await page.goto(주소들.정상);await page.evaluate(()=>history.pushState({},'', '/en/new/'));await 찍기('같은문서');}`);
  const spa = await 준비하기({ ...옵션('SPA정상'), 화면: [`정상=${서버.주소}/en/`], 장면: spa장면 });
  assert.match(글(spa.폴더, spa.목록, '후', '같은문서'), /후보 영어/);
  assert.ok(spa.목록.화면.장들.filter(x => x.판 === '후').every(x => x.문서경로 === 'en/index.html' && x.주소.endsWith('/en/new/')));
  await assert.rejects(() => 준비하기({ ...옵션('외부거절'), 화면: ['외부=https://synk.im/en/'] }), /외부 라이브 주소 불가/);
});

test('화면 캡처(배포 후보, 11-01): 다른 탭이 받은 후보로 원래 탭을 증명하지 않는다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  넣기(공개트리, { 'unmapped.html': 쪽('후보 밖 화면') });
  const 다른탭장면 = path.join(r.뿌리, 'other-tab-scene.mjs');
  fs.writeFileSync(다른탭장면, `export default async ({page,찍기,주소들})=>{await page.goto(${JSON.stringify(서버.주소+'/unmapped.html')});const other=await page.context().newPage();await other.goto(주소들.정상);await 찍기('원래탭');}`);
  await assert.rejects(() => 준비하기({ ...옵션('다른탭거절'), 화면: [`정상=${서버.주소}/en/`], 장면: 다른탭장면 }), /하나도 끼우지 못했다.*원래탭/);
});

test('화면 캡처(배포 후보, 11-01): 후보가 없는 화면 한 장도 거절한다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  넣기(공개트리, { 'unmapped.html': 쪽('후보 밖 화면') });
  await assert.rejects(() => 준비하기({ ...옵션('한장누락거절'), 화면: [`정상=${서버.주소}/en/`, `누락=${서버.주소}/unmapped.html`] }), /하나도 끼우지 못했다.*누락/);
});

test('화면 캡처(배포 후보, 11-01): 외부 주소로의 리다이렉트를 거절한다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  const http = require('node:http');
  const outside = http.createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(쪽('리다이렉트 뒤')); });
  await new Promise(resolve => outside.listen(0, '127.0.0.2', resolve));t.after(() => outside.close());
  const 외부주소 = `http://127.0.0.2:${outside.address().port}/landing`;
  assert.match(await (await fetch(외부주소)).text(), /리다이렉트 뒤/);
  const redirect = http.createServer((req, res) => {
    if (req.url === '/jump') { res.writeHead(302, { location: 외부주소 }); res.end(); }
    else { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(쪽('리다이렉트 뒤')); }
  });
  await new Promise(resolve => redirect.listen(0, '127.0.0.1', resolve));t.after(() => redirect.close());
  await assert.rejects(() => 준비하기({ ...옵션('이동거절'), 화면: [`정상=${서버.주소}/en/`, `이동=http://127.0.0.1:${redirect.address().port}/jump`] }), /외부 라이브 주소 불가/);
});

test('화면 캡처(배포 후보, 11-01): 장면이 후보 밖 페이지로 옮기면 거절한다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  넣기(공개트리, { 'unmapped.html': 쪽('후보 밖 화면') });
  const 장면 = path.join(r.뿌리, 'scene.mjs');
  fs.writeFileSync(장면, `export default async ({page,찍기,주소들})=>{await page.goto(주소들.정상);await 찍기('처음');await page.goto(${JSON.stringify(서버.주소+'/unmapped.html')});await 찍기('장면누락');}`);
  await assert.rejects(() => 준비하기({ ...옵션('장면거절'), 화면: [`정상=${서버.주소}/en/`], 장면 }), /하나도 끼우지 못했다.*장면누락/);
});

test('화면 캡처(배포 후보, 11-01): CSS가 적용돼도 주 문서 후보가 누락되면 거절한다', async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  // CSS 후보 하나가 적용돼도, 잘못된 주소뿌리로 주 문서 후보를 놓치면 거절한다.
  넣기(공개트리, { 'en/index.html': 쪽('낡은 본문')+'<link rel="stylesheet" href="/style.css">' });
  넣기(후보폴더, { 'style.css': 'body { color: #123; }' });
  const 메타 = JSON.parse(fs.readFileSync(path.join(후보폴더, '후보.json'), 'utf8'));
  메타.항목.push({ 경로: 'style.css', 종류: '새', sha256: crypto.createHash('sha256').update('body { color: #123; }').digest('hex'), 모드: '100644' });
  fs.writeFileSync(path.join(후보폴더, '후보.json'), JSON.stringify(메타));
  await assert.rejects(() => 준비하기({ ...옵션('주문서누락거절'), 화면: [`본문=${서버.주소}/en/`], 주소뿌리: [`${서버.주소}/en/=site/en/`] }), /후 주 문서를 끼우지 못했다/);
});

async function 접두후보캡처시험(t) {
  const f = await 후보캡처시험(t); if (!f) return null;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션 } = f;
  const http = require('node:http');
  // CSS 후보 하나가 적용돼도, 잘못된 주소뿌리로 주 문서 후보를 놓치면 거절한다.
  넣기(공개트리, { 'en/index.html': 쪽('낡은 본문')+'<link rel="stylesheet" href="/style.css">' });
  넣기(후보폴더, { 'style.css': 'body { color: #123; }' });
  const 메타 = JSON.parse(fs.readFileSync(path.join(후보폴더, '후보.json'), 'utf8'));
  메타.항목.push({ 경로: 'style.css', 종류: '새', sha256: crypto.createHash('sha256').update('body { color: #123; }').digest('hex'), 모드: '100644' });
  fs.writeFileSync(path.join(후보폴더, '후보.json'), JSON.stringify(메타));
  const prefix = http.createServer((req, res) => {
    if (req.url === '/jump') { res.writeHead(302, { location: '/preview/en/index.html' }); res.end(); }
    else if (req.url === '/report.csv') { res.writeHead(200, { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="report.csv"' }); res.end('test,value\n1,2'); }
    else if (req.url.startsWith('/callback?')) { res.writeHead(400); res.end('bad request'); }
    else if (req.url.startsWith('/network?')) { req.socket.destroy(); }
    else if (req.url === '/style-redirect') { res.writeHead(302, { location: '/preview/style.css' }); res.end(); }
    else if (req.url === '/preview/style.css') { res.writeHead(200, { 'content-type': 'text/css' }); res.end('body { color: blue; }'); }
    else if (req.url.startsWith('/plain')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(쪽('후보 없는 문서')); }
    else { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(쪽('리다이렉트의 낡은 본문')+'<link rel="stylesheet" href="/preview/style.css"><iframe src="/preview/en/index.html"></iframe>'); }
  });
  await new Promise(resolve => prefix.listen(0, '127.0.0.1', resolve));t.after(() => prefix.close());
  const prefix주소 = `http://127.0.0.1:${prefix.address().port}`;
  const 추가장면 = (이름, 내용) => { const f = path.join(r.뿌리, 이름+'.mjs'); fs.writeFileSync(f, 내용); return f; };
  const 접두옵션 = 이름 => ({ ...옵션(이름), 화면: [`본문=${prefix주소}/preview/en/index.html`], 주소뿌리: [`${prefix주소}/preview/=dist/`] });
  return { ...f, prefix주소, 접두옵션, 추가장면 };
}

test('화면 캡처(배포 후보, 11-01): 리다이렉트가 낡은 주 문서를 반환하면 거절한다', async t => {
  const f = await 접두후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션, prefix주소, 접두옵션, 추가장면 } = f;
  await assert.rejects(() => 준비하기({ ...옵션('접두주소이동거절'), 화면: [`본문=${prefix주소}/jump`], 주소뿌리: [`${prefix주소}/preview/=dist/`] }), /후 주 문서를 끼우지 못했다/);
});

test('화면 캡처(배포 후보, 11-01): 다운로드 뒤에 받은 CSS로 낡은 주 문서를 증명하지 않는다', async t => {
  const f = await 접두후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션, prefix주소, 접두옵션, 추가장면 } = f;
  const 다운로드장면 = 추가장면('download-scene', `export default async ({page,찍기,판})=>{await page.goto(${JSON.stringify(prefix주소+'/jump')});if(판==='후'){await Promise.all([page.waitForEvent('download'),page.evaluate(()=>{const a=document.createElement('a');a.href='/report.csv';document.body.append(a);a.click();})]);await page.addStyleTag({url:'/preview/style.css'});}await 찍기('다운로드뒤');}`);
  await assert.rejects(() => 준비하기({ ...접두옵션('다운로드거절'), 장면: 다운로드장면 }), /후 주 문서를 끼우지 못했다/);
});

test('화면 캡처(배포 후보, 11-01): 인증 쿼리는 오류와 캡처 묶음에 남기지 않는다', async t => {
  const f = await 접두후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션, prefix주소, 접두옵션, 추가장면 } = f;
  // 인증값은 장면에서만 만들고 주소에서 지운다. 응답·실패 오류와 모든 캡처/묶음 기록에도 다시 나타나면 안 된다.
  const 비밀 = 'SYNTHETIC_AUTH_SECRET_ONLY_FOR_TEST';
  const 비밀장면 = 추가장면('secret-scene', `export default async ({page,찍기,주소들,판})=>{await page.goto(주소들.본문+'?code=${비밀}');await page.evaluate(()=>history.replaceState({},'', '/clean'));if(판==='후')await page.evaluate(async()=>{await fetch('/callback?code=${비밀}');await fetch('/network?token=${비밀}').catch(()=>{});console.error('/callback?code=${비밀}');});await 찍기('인증뒤');}`);
  const 비밀결과 = await 준비하기({ ...접두옵션('비밀없음'), 장면: 비밀장면 });
  assert.equal(비밀결과.목록.화면.장들.filter(x => x.판 === '후').length, 2);
  assert.ok(비밀결과.목록.화면.장들.filter(x => x.판 === '후').every(x => x.문서경로 === 'en/index.html' && x.오류.some(s => s.includes('HTTP 400')) && x.오류.some(s => s.includes('요청 실패'))));
  const 글파일확인 = dir => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) 글파일확인(f); else if (/\.(?:json|md|txt|patch|tap)$/.test(e.name)) assert.ok(!fs.readFileSync(f, 'utf8').includes(비밀), `비밀 문자열이 남은 파일: ${e.name}`); } };
  글파일확인(비밀결과.폴더);
});

test('화면 캡처(배포 후보, 11-01): 현재 문서의 후보 CSS를 인정한다', async t => {
  const f = await 접두후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션, prefix주소, 접두옵션, 추가장면 } = f;
  const CSS장면 = 추가장면('css-scene', `export default async ({page,찍기,판})=>{await page.goto(${JSON.stringify(prefix주소+'/plain-a')});if(판==='후')await page.addStyleTag({url:'/preview/style.css'});await 찍기('CSS후보');}`);
  const CSS결과 = await 준비하기({ ...접두옵션('CSS정상'), 장면: CSS장면 });
  assert.ok(CSS결과.목록.화면.장들.filter(x => x.판 === '후').every(x => x.후보끼움.includes('style.css')));
});

test('화면 캡처(배포 후보, 11-01): 리다이렉트로 받은 서버 CSS를 후보로 인정하지 않는다', async t => {
  const f = await 접두후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션, prefix주소, 접두옵션, 추가장면 } = f;
  const CSS이동 = 추가장면('css-redirect-scene', `export default async ({page,찍기,판})=>{await page.goto(${JSON.stringify(prefix주소+'/plain-a')});if(판==='후')await page.addStyleTag({url:'/style-redirect'});await 찍기('CSS서버');}`);
  await assert.rejects(() => 준비하기({ ...접두옵션('CSS서버거절'), 장면: CSS이동 }), /하나도 끼우지 못했다.*CSS서버/);
});

test('화면 캡처(배포 후보, 11-01): 이전 문서의 후보 CSS는 다음 문서 증거에서 뺀다', async t => {
  const f = await 접두후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션, prefix주소, 접두옵션, 추가장면 } = f;
  const CSS다음 = 추가장면('css-next-scene', `export default async ({page,찍기,판})=>{await page.goto(${JSON.stringify(prefix주소+'/plain-a')});if(판==='후')await page.addStyleTag({url:'/preview/style.css'});await page.goto(${JSON.stringify(prefix주소+'/plain-b')});await 찍기('다음문서');}`);
  await assert.rejects(() => 준비하기({ ...접두옵션('이전CSS거절'), 장면: CSS다음 }), /하나도 끼우지 못했다.*다음문서/);
});

test('화면 캡처(배포 후보, 11-01): 캡처 중 주 문서가 바뀌면 거절한다', async t => {
  const f = await 접두후보캡처시험(t); if (!f) return;
  const { 준비하기, api, r, 쪽, 후보, 공개본, 공개트리, 서버, 글, 후보폴더, 옵션, prefix주소, 접두옵션, 추가장면 } = f;
  const 캡처이동 = 추가장면('capture-navigation-scene', `export default async ({page,찍기,주소들,판})=>{await page.goto(주소들.본문);if(판==='후')await page.evaluate(()=>{const old=scrollTo;let moved=false;window.scrollTo=(...a)=>{old(...a);if(!moved){moved=true;location.href='/plain-b';}}});await 찍기('도중이동');}`);
  await assert.rejects(() => 준비하기({ ...접두옵션('캡처도중이동거절'), 장면: 캡처이동 }), /후 화면 캡처가 끝나지 않았다/);
});

test('후보 응답 형식: MIME과 문자셋이 다른 응답은 같은 바이트여도 제외한다', async () => {
  const { 후보응답형식맞음: 맞음 } = await import(pathToFileURL(path.join(root, 'tools/lib/검수캡처.mjs')));
  assert.equal(맞음({ mimeType: 'text/html', charset: 'utf-8' }, 'index.html'), true);
  assert.equal(맞음({ mimeType: 'TEXT/HTML', charset: 'UTF-8' }, 'index.html'), true);
  assert.equal(맞음({ mimeType: 'text/plain', charset: 'utf-8' }, 'index.html'), false);
  assert.equal(맞음({ mimeType: 'text/html', charset: 'windows-1252' }, 'index.html'), false);
  assert.equal(맞음({ mimeType: 'text/html' }, 'index.html'), false);
  assert.equal(맞음({ mimeType: 'text/css', charset: 'utf-8' }, 'style.css'), true);
  assert.equal(맞음({ mimeType: 'text/plain', charset: 'utf-8' }, 'style.css'), false);
  assert.equal(맞음({ mimeType: 'image/png', charset: '' }, 'image.png'), true);
  assert.equal(맞음({ mimeType: 'text/plain', charset: 'utf-8' }, 'gone.html', true), true);
  assert.equal(맞음({ mimeType: 'text/html', charset: 'utf-8' }, 'gone.html', true), false);
});

for (const [이름, 형식, 인정] of [
  ['plain', 'text/plain; charset=utf-8', false],
  ['html', 'text/html; charset=utf-8', true],
  ['latin1', 'text/html; charset=windows-1252', false],
  ['charset없음', 'text/html', false],
]) test(`후보 응답 MIME: 리다이렉트 HTML ${이름}`, async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, r, 후보, 옵션, 글 } = f;
  const http = require('node:http');
  const server = http.createServer((req, res) => {
    if (req.url === '/jump') { res.writeHead(302, { location: '/preview/en/index.html' }); res.end(); }
    else { res.writeHead(200, { 'content-type': 형식, 'x-content-type-options': 'nosniff' }); res.end(후보['en/index.html']); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => server.close());
  const 주소 = `http://127.0.0.1:${server.address().port}`;
  const 실행 = () => 준비하기({ ...옵션(`MIME-${이름}`), 화면: [`본문=${주소}/jump`], 주소뿌리: [`${주소}/preview/=dist/`] });
  if (!인정) await assert.rejects(실행, /후보 파일을 하나도 끼우지 못했다/);
  else {
    const 결과 = await 실행();
    assert.equal(글(결과.폴더, 결과.목록, '후', '본문'), '후보 영어');
    assert.ok(결과.목록.화면.장들.filter(x => x.판 === '후').every(x => x.후보끼움.includes('en/index.html') && x.문서덧));
  }
});

for (const 잘못된형식 of [false, true]) test(`후보 응답 MIME: CSS ${잘못된형식 ? 'plain nosniff는 제외' : '정상 route는 적용'}`, async t => {
  const f = await 후보캡처시험(t); if (!f) return;
  const { 준비하기, r, 후보, 후보폴더, 옵션 } = f;
  const css = 'body { color: rgb(17, 34, 51); }';
  const html = 후보['en/index.html'] + `<link rel="stylesheet" href="${잘못된형식 ? '/style-jump' : '/preview/style.css'}">`;
  넣기(후보폴더, { 'en/index.html': html, 'style.css': css });
  const manifestPath = path.join(후보폴더, '후보.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.항목.find(x => x.경로 === 'en/index.html').sha256 = crypto.createHash('sha256').update(html).digest('hex');
  manifest.항목.push({ 경로: 'style.css', 종류: '새', sha256: crypto.createHash('sha256').update(css).digest('hex'), 모드: '100644' });
  fs.writeFileSync(manifestPath, JSON.stringify(manifest));
  const http = require('node:http');
  const server = http.createServer((req, res) => {
    if (req.url === '/style-jump') { res.writeHead(302, { location: '/preview/style.css' }); res.end(); }
    else if (req.url === '/preview/style.css') { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' }); res.end(css); }
    else { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => server.close());
  const 주소 = `http://127.0.0.1:${server.address().port}`;
  const 장면 = path.join(r.뿌리, 'mime-css-scene.mjs');
  fs.writeFileSync(장면, `export default async ({page,찍기,주소들,판})=>{await page.goto(주소들.본문);await 찍기('CSS형식');if(판==='후'){const color=await page.evaluate(()=>getComputedStyle(document.body).color);if(color!==${JSON.stringify(잘못된형식 ? 'rgb(0, 0, 0)' : 'rgb(17, 34, 51)')})throw new Error('CSS 색이 다르다: '+color);}}`);
  const 결과 = await 준비하기({ ...옵션('CSS형식'), 화면: [`본문=${주소}/preview/en/index.html`], 주소뿌리: [`${주소}/preview/=dist/`], 장면 });
  const 장들 = 결과.목록.화면.장들.filter(x => x.판 === '후');
  assert.equal(장들.length, 2);
  assert.ok(장들.every(x => x.후보끼움.includes('en/index.html') && x.문서덧));
  assert.ok(장들.every(x => x.후보끼움.includes('style.css') === !잘못된형식));
});

test('후 후보 판보기: 새 파일·삭제·캐시 주소를 잇고 외부 주소와 바뀐 바이트를 거절한다', async t => {
  const api = await tool();
  const r = 임시저장소(t, { 'a.txt': 'old' });
  const 폴더 = path.join(r.뿌리, 'candidate');
  넣기(폴더, { 'index.html': 'candidate' });
  const 후보 = { 항목: [
    { 경로: 'index.html', 종류: '새', sha256: crypto.createHash('sha256').update('candidate').digest('hex') },
    { 경로: 'gone.html', 종류: '지움', sha256: null },
  ] };
  const 보기 = api.후판보기만들기(() => undefined, { 후보, 폴더, 뿌리: 'dist/' });
  assert.equal(보기('dist/index.html').toString(), 'candidate');
  assert.equal(보기(`${api.공개표}gone.html`), null);
  assert.equal(보기('other.js'), undefined);
  const 찾기 = api.전경로찾기만들기({ 명시찾기: () => null, 경로찾기: () => null, 아는: 보기.아는 });
  assert.equal(찾기('http://localhost:1234/?v=new'), `${api.공개표}index.html`);
  assert.doesNotThrow(() => api.후보화면주소확인(['http://127.0.0.1:1234/', 'http://localhost:1234/a']));
  for (const 주소 of ['https://synk.im/', 'http://localhost.evil.invalid/', undefined]) assert.throws(() => api.후보화면주소확인([주소]), /외부 라이브 주소 불가/);
  fs.writeFileSync(path.join(폴더, 'index.html'), 'changed');
  assert.throws(() => api.후판보기만들기(() => undefined, { 후보, 폴더 }), /캡처 중 배포 후보가 바뀌었다/);
});

test('가져온 캡처(--캡처): 전·후/<기기>/<이름>.png를 그대로 견주고, fable.md 표에 1440·390 밖의 기기도 싣는다', async t => {
  let odiff = null;
  try { odiff = require('odiff-bin'); } catch { /* 건너뜀 */ }
  if (!odiff) return t.skip('odiff-bin이 없다');
  const { 준비하기 } = await tool();
  const r = 임시저장소(t, { 'a.txt': '1\n' });
  r.쓰기('a.txt', '2\n');
  // 1×1 흰 점과 검은 점 PNG
  const 흰 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');
  const 검 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const 원본 = path.join(r.뿌리, '찍어둔');
  for (const [p, b] of [['전/1280/홈.png', 흰], ['후/1280/홈.png', 검]]) { fs.mkdirSync(path.dirname(path.join(원본, p)), { recursive: true }); fs.writeFileSync(path.join(원본, p), b); }
  fs.writeFileSync(path.join(원본, '전/1280/홈.txt'), '옛 글');
  fs.writeFileSync(path.join(원본, '후/1280/홈.txt'), '새 글');
  const { 폴더, 목록 } = await 준비하기({ 이름: '가져옴', 폴더: r.출력, 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 캡처: 원본 });
  assert.equal(목록.가져온캡처.차이들[0].같음, false);
  const 페 = fs.readFileSync(path.join(폴더, 'fable.md'), 'utf8');
  assert.match(페, /가져온 캡처, 기기 1280/);
  assert.match(페, /\| 홈 \| 1280 \| `캡처-가져옴\/전\/1280\/홈\.png` \| `캡처-가져옴\/후\/1280\/홈\.png` \|/);
  assert.match(fs.readFileSync(path.join(폴더, 목록.묶음.at(-1).파일), 'utf8'), /화면 「홈」[\s\S]*-옛 글[\s\S]*\+새 글/);
});

// 1×1 RGBA 두 장(거르개 1) — 노란 반투명 · 파란 반투명
const 노점 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');
const 파점 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

test('그림 잇기: PNG 조각을 위에서부터 한 장으로 잇고, PNG가 아니면 멈춘다', async () => {
  const { 그림잇기, png풀기 } = await import(pathToFileURL(path.join(root, 'tools/lib/검수캡처.mjs')));
  const p = png풀기(그림잇기([노점, 파점, 노점]));
  assert.deepEqual([p.폭, p.높이, p.색], [1, 3, 6]);
  assert.deepEqual([...p.화소], [255, 255, 0, 127, 0, 0, 255, 127, 255, 255, 0, 127]);
  assert.throws(() => 그림잇기([노점, Buffer.from('그림 아님')]), /PNG가 아니다/);
});

test('안정된그림: 찍을 때마다 조각을 다시 정해, 조각 수나 내용이 바뀌면 다시 찍고 같아진 조각을 잇는다', async () => {
  const { 안정된그림, png풀기 } = await import(pathToFileURL(path.join(root, 'tools/lib/검수캡처.mjs')));
  // 셋 → 둘(앞 둘과 같지만 수가 달라 같지 않다) → 둘(같음, 안정)
  const 계획들 = [['노', '파', '노'], ['노', '파'], ['노', '파']];
  let 회 = 0;
  const page = { screenshot: async x => ({ 노: 노점, 파: 파점 })[x], waitForTimeout: async () => {} };
  const r = await 안정된그림(page, async () => 계획들[Math.min(회++, 계획들.length - 1)]);
  assert.deepEqual([r.흔들림, r.찍은수, r.조각], [false, 3, 2]);
  assert.deepEqual([...png풀기(r.그림).화소], [255, 255, 0, 127, 0, 0, 255, 127]);
  const 한장 = await 안정된그림(page, '노');
  assert.ok(한장.그림.equals(노점), '조각이 하나면 찍은 그대로');
});

test('긴 쪽 캡처: 배율 2로 그림이 16,384화소를 넘는 쪽은 나눠 찍어 바닥글까지 잇고, 짧은 전과 같은 배율로 견준다', async t => {
  let browser;
  try {
    const { chromium } = require('playwright');
    browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => chromium.launch({ headless: true }));
  } catch { /* 아래에서 건너뜀 */ }
  if (!browser) return t.skip('브라우저를 띄울 수 없다(playwright·Chrome 없음)');
  await browser.close();
  const 캡 = await import(pathToFileURL(path.join(root, 'tools/lib/검수캡처.mjs')));
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-review-tall-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  // 머리(파랑 200) + 100px 줄들(줄마다 다른 색, 글은 왼쪽 100px 밖) + 바닥글(빨강 300). 전 25줄 = CSS 3,000 · 후 90줄 = CSS 9,500(×2 = 19,000화소)
  const 줄색 = i => [0, i * 2 % 256, i % 2 ? 0 : 128];
  const 쪽 = 줄수 => `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>긴 쪽</title>
<style>body{margin:0;font:16px sans-serif}header{height:200px;background:#00f}.r{height:100px;padding-left:100px;box-sizing:border-box;color:#fff}footer{height:300px;background:#f00}</style>
<header></header>${Array.from({ length: 줄수 }, (_, i) => `<div class="r" style="background:rgb(${줄색(i)})">줄 ${i}</div>`).join('')}<footer></footer></html>`;
  const 사이트 = path.join(뿌리, 'site');
  fs.mkdirSync(사이트);
  fs.writeFileSync(path.join(사이트, '전.html'), 쪽(25));
  fs.writeFileSync(path.join(사이트, '후.html'), 쪽(90));
  const 서버 = await 캡.정적서버(사이트);
  let r;
  try {
    r = await 캡.찍기({ 화면들: [{ 이름: '긴', 주소: { 전: `${서버.주소}/전.html`, 후: `${서버.주소}/후.html` } }], 판들: [{ 이름: '전', 덧: null }, { 이름: '후', 덧: null }], 폴더: path.join(뿌리, '캡처') });
  } finally { await 서버.닫기(); }
  assert.deepEqual(r.못연, []);
  const 장 = (판, 기기) => r.장들.find(x => x.판 === 판 && x.기기 === 기기);
  const 그림 = x => 캡.png풀기(fs.readFileSync(x.그림));
  const 색 = (p, x, y) => { const 점 = p.색 === 6 ? 4 : 3, i = (y * p.폭 + x) * 점; return [...p.화소.subarray(i, i + 3)]; };
  const 후 = 그림(장('후', '390'));
  assert.equal(장('후', '390').높이, 9500);
  assert.equal(장('후', '390').조각, 2, '9,500 × 2는 한 장 한계를 넘어 두 조각으로 찍는다');
  assert.deepEqual([후.폭, 후.높이], [780, 19000], '기기 배율(2) 그대로 CSS 높이 전체');
  assert.deepEqual(색(후, 10, 후.높이 - 5), [255, 0, 0], '맨 아래는 바닥글');
  assert.deepEqual(색(후, 10, 16450), 줄색(80), '16,384화소 아래도 제 줄(CSS 8,225px = 80번 줄) — 페이지 머리가 다시 찍히지 않는다');
  assert.deepEqual(색(후, 10, 5), [0, 0, 255], '맨 위는 머리');
  const 전 = 그림(장('전', '390'));
  assert.ok(!장('전', '390').조각, '한 장에 들어가는 쪽은 그대로 한 번에 찍는다');
  assert.deepEqual([전.폭, 전.높이], [780, 6000]);
  const 큰 = 그림(장('후', '1440'));
  assert.deepEqual([큰.폭, 큰.높이, 장('후', '1440').조각], [1440, 9500, undefined], '배율 1은 9,500px도 한 장');
  // 짧은 전(한 장)과 긴 후(이은 그림)를 같은 배율로 견준다 — 처음 달라지는 곳은 전의 바닥글 자리(CSS 2,700px)
  const 차 = r.차이들.find(x => x.기기 === '390');
  assert.equal(차.같음, false);
  assert.equal(차.위, 2700);
  assert.equal(캡.png풀기(fs.readFileSync(차.그림)).폭, 780);
  // 풀었다 다시 묶어도 화소가 같다 — Chromium이 묶은 그림을 odiff(따로 푸는 쪽)로 견준다
  const { compare } = require('odiff-bin');
  const 다시 = path.join(뿌리, '다시.png');
  fs.writeFileSync(다시, 캡.그림잇기([fs.readFileSync(장('후', '1440').그림)]));
  assert.equal((await compare(장('후', '1440').그림, 다시, path.join(뿌리, '다시-차이.png'), { threshold: 0 })).match, true);
});

// ── GPT 2차 검수(2026-10-22): 백엔드는 아르곤과 GPT가 같은 묶음을 함께 본다 ──
// GA2: 정본 아스트라(gpt-6.3-astra) GPT 호출은 공식 CLI 시작 배너(cli-banner)로 실제 모델을 증명한다 — 가짜 call도 같은 증거를 돌려준다(다른 검수자 · 비아스트라는 그대로)
const 공식배너덧 = ({ model, thinking, 설정 } = {}) => {
  const m = 설정?.모델 || model, e = 설정?.추론 || thinking || 'high';
  return /^gpt-6\.3-astra$/i.test(String(m || '')) ? { 모델확인: 'cli-banner', 모델배너: `model: ${m}\nreasoning effort: ${e}` } : {};
};
const 답하기 = (지적 = []) => async a => {
  const { prompt } = a;
  const 표식 = /자료 끝 표식: (\S+)\s*$/.exec(prompt)[1];
  const seen = [...prompt.matchAll(/^### \[([^\]]+)\]/gm)].map(m => m[1]);
  return { text: JSON.stringify({ findings: 지적, seen, coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] }, endMarker: 표식 }), ...공식배너덧(a) };
};
const 지적하나 = (location, grade = 'P1') => ({ grade, location, quote: 'b = 3', problem: '부르는 곳이 2를 기대한다', fix: '부르는 곳도 고친다' });

const 몫충분 = () => ({ 주간: 0.9 });
const final답 = 증명 => JSON.stringify({ findings: [], argonReview: [], coverage: { reviewed: '요구 파일 전체와 영향 범위', limitations: '', complete: true, missing: [] }, seen: 증명.항목, reviewInputHash: 증명.검토입력해시, endMarker: 증명.표식 });

test('입력 전문: 긴 추가·삭제·곁자료와 큰 diff는 생략 없이 조각으로 보낸다', async t => {
  const { 준비하기, 낱말줄이기 } = await tool();
  const old = '옛'.repeat(5000) + '삭제가운데표식' + '끝'.repeat(5000), fresh = '새'.repeat(5000) + '추가가운데표식' + '끝'.repeat(5000);
  const changed = 낱말줄이기(`@@ -1 +1 @@\n-${old}\n+${fresh}\n~`, { 파일이름: 'a.js' }).join('\n');
  assert.ok(changed.includes(old) && changed.includes(fresh));
  const r = 임시저장소(t, { 'src/a.js': 'export const a=1;\n', 'dep.txt': '곁자료\n' });
  r.쓰기('src/a.js', `export const a=${JSON.stringify(fresh.repeat(8))};\n`); r.쓰기('dep.txt', old);
  const { 폴더, 목록 } = await 준비하기({ 이름: 'full', 폴더: r.출력, 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕, 경로: ['src/a.js'], 곁: ['dep.txt'], 크기: 40000 });
  assert.ok(목록.묶음.length > 3);
  const all = 목록.묶음.map(b => fs.readFileSync(path.join(폴더, b.파일), 'utf8')).join('\n');
  assert.ok(all.includes('추가가운데표식') && all.includes('삭제가운데표식'));
  assert.ok(!/\(\d+자 줄임\)/.test(all)); assert.ok(목록.묶음.every(b => b.바이트 <= 40000));
});

test('현재 증명: 필수 검수·원문·소스·의존 파일을 검사하고 무관한 HEAD 이동은 허용', async t => {
  const api = await tool(), r = 임시저장소(t, { 'src/a.js': 'a=1\n', 'dep.txt': 'dep\n' }); r.쓰기('src/a.js', 'a=2\n');
  const { 폴더, 목록 } = await api.준비하기({ 이름: 'proof', 폴더: r.출력, 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕, 경로: ['src/a.js'], 곁: ['dep.txt'] });
  await api.아르곤보내기(폴더, 목록, { call: 답하기(), 몫: 몫충분 });
  assert.equal(api.검수확인(폴더).통과, false, 'GPT 미실행');
  await api.GPT보내기(폴더, 목록, { call: 답하기(), 몫: 몫충분 }); assert.deepEqual(api.검수확인(폴더).사유, []);
  fs.writeFileSync(path.join(폴더, '묶음.json'), JSON.stringify({ ...목록, 묶음: [] }));
  assert.equal(api.검수확인(폴더).통과, false, '비어 있는 묶음으로 완독을 만들지 않는다');
  fs.writeFileSync(path.join(폴더, '묶음.json'), JSON.stringify(목록));
  r.쓰기('unrelated.txt', '무관\n'); r.g('add', 'unrelated.txt'); r.g('commit', '-qm', '무관');
  assert.equal(api.검수확인(폴더).통과, true);
  r.쓰기('src/a.js', 'a=3\n'); assert.match(api.검수확인(폴더).사유.join(' '), /검수 뒤 파일 변경: src\/a.js/);
  r.쓰기('src/a.js', 'a=2\r\n'); assert.equal(api.검수확인(폴더).통과, true, 'Git LF와 Windows CRLF는 같은 원천');
  r.쓰기('dep.txt', 'changed\n'); assert.match(api.검수확인(폴더).사유.join(' '), /dep.txt/); r.쓰기('dep.txt', 'dep\n');
  const f = path.join(폴더, `GPT-${목록.묶음[0].이름}.json`), result = JSON.parse(fs.readFileSync(f)); result.원문 = '{}'; result.상태 = '읽음'; fs.writeFileSync(f, JSON.stringify(result));
  assert.equal(api.검수확인(폴더).통과, false, '저장된 상태 읽음을 믿지 않는다');
  fs.writeFileSync(path.join(폴더, '묶음.json'), JSON.stringify({ ...목록, 판: 1 })); assert.equal(api.검수확인(폴더).통과, false);
});

test('응답 completeness: 빈 객체·누락·추가 seen은 실패, 정상 0건은 유효', async () => {
  const { 답대조, 페이블지적넣기 } = await tool(), expected = { 항목: ['D1-hash'], 표식: 'END' };
  const good = { findings: [], seen: ['D1-hash'], endMarker: 'END', coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] } };
  assert.equal(답대조(expected, good).상태, '읽음');
  for (const bad of [{}, { ...good, seen: [] }, { ...good, seen: ['D1-hash', 'extra'] }, { ...good, coverage: { ...good.coverage, complete: false, missing: ['D1-hash'] } }]) assert.notEqual(답대조(expected, bad).상태, '읽음');
  assert.throws(() => 페이블지적넣기({ 지적: [] }, {}), /응답 검증 실패/);
});

test('카본 작성 화면(판 6~9 봉인 사슬 재생)도 독립 아르곤·Fable과 최종 바이트 대조를 모두 요구한다', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const 정책 = 증명.정책만들기({ 종류: '화면', 작성자: '카본' }, [], { 판: 9 });
  assert.deepEqual(정책.필수, ['아르곤', 'Fable']);
  assert.equal(증명.대체순서(정책), null);
  assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 작성자: '카본' }, [], { 판: 9 }), /화면 구현에만/);
  assert.throws(() => 증명.정책만들기({ 종류: '화면', 작성자: '카본' }, [], { 판: 5 }), /판 6~9/);
  assert.throws(() => 증명.정책만들기({ 종류: '화면', 작성자: '카본', GPT구독: '종료', 사유: '시험' }, [], { 판: 9 }), /Claude 작업/);
  assert.deepEqual(증명.정책만들기({ 종류: '백엔드', 작성자: 'GPT' }, [], { 판: 10 }).필수, ['GPT', 'Claude']);
  const r = 임시저장소(t, { 'view.html': '<p>옛</p>\n' }); r.쓰기('view.html', '<p>새</p>\n');
  const { 폴더, 목록 } = await api.준비하기({ 이름: 'carbon-screen', 폴더: r.출력, 저장소: r.저장소, 종류: '화면', 작성자: '카본', 바탕: r.바탕, 정책판: 9 });
  assert.equal(목록.정책.작성자, '카본');
  assert.equal(api.검수확인(폴더).통과, false, '구현만으로 검수 통과가 아니다');
  await api.아르곤보내기(폴더, 목록, { call: 답하기(), 몫: 몫충분 });
  assert.equal(api.검수확인(폴더).통과, false, '독립 카본 검수 뒤에도 최종 검수가 필요하다');
  const proof = JSON.parse(fs.readFileSync(path.join(폴더, '페이블자료.json'))).증명;
  api.페이블받기(폴더, final답(proof));
  assert.equal(api.검수확인(폴더).통과, true);
  r.쓰기('view.html', '<p>검수 뒤 바뀜</p>\n');
  assert.equal(api.검수확인(폴더).통과, false, '카본 작성도 검수 뒤 바뀐 파일은 거절한다');
});

test('화면 아르곤 A→수정→Fable B는 정상, B 이후 수정·낡은 Fable 답은 실패', async t => {
  const api = await tool(), r = 임시저장소(t, { 'view.txt': 'a\n' }); r.쓰기('view.txt', 'b\n');
  const { 폴더, 목록 } = await api.준비하기({ 이름: 'screen', 폴더: r.출력, 저장소: r.저장소, 종류: '화면', 바탕: r.바탕 });
  await api.아르곤보내기(폴더, 목록, { call: 답하기(), 몫: 몫충분 });
  const old = JSON.parse(fs.readFileSync(path.join(폴더, '페이블자료.json'))).증명;
  r.쓰기('view.txt', 'c\n'); await api.페이블하기(폴더, { 시험: false, 캡처: false });
  assert.throws(() => api.페이블받기(폴더, final답(old)), /최종 검토 입력 해시/);
  const now = JSON.parse(fs.readFileSync(path.join(폴더, '페이블자료.json'))).증명; api.페이블받기(폴더, final답(now)); assert.deepEqual(api.검수확인(폴더).사유, []);
  r.쓰기('view.txt', 'd\n'); assert.equal(api.검수확인(폴더).통과, false);
});

test('화면 Fable 생략(10-24): 아르곤만 끝까지 읽으면 통과, 막히면 Fable이 대신, 고친 아르곤 P1은 다시(아르곤·Fable), 다시 볼 지적 없는 다시는 아르곤만', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 페이블생략: '그림만' }, []), /화면 검수에서/);
  assert.throws(() => 증명.정책만들기({ 종류: '화면', 페이블생략: ' ' }, []), /까닭과 함께/);
  assert.deepEqual(증명.정책만들기({ 종류: '화면' }, []).필수, ['아르곤', 'Fable'], '주지 않으면 지금처럼 Fable 최종까지');
  assert.ok(!('페이블생략' in 증명.정책만들기({ 종류: '화면' }, [])), '옛 묶음의 정책 해시가 그대로다');
  const r = 임시저장소(t, { 'view.html': '<p>옛</p>\n' }); r.쓰기('view.html', '<p>새</p>\n');
  const 준비 = 이름 => api.준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 페이블생략: '그림만 바꿈' });
  // ① 아르곤 0건이면 Fable 없이 통과
  const s = await 준비('skip');
  assert.deepEqual(s.목록.정책.필수, ['아르곤']); assert.equal(s.목록.정책.페이블생략, '그림만 바꿈');
  assert.match(증명.필수글(s.목록.정책), /Fable 생략 — 그림만 바꿈/);
  assert.match(api.검수확인(s.폴더).사유.join(' / '), /필수 아르곤 검수 미완료/);
  await api.아르곤보내기(s.폴더, s.목록, { call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(s.폴더).사유, []);
  const 집계 = x => api.집계하기(x.목록, api.결과들읽기(x.폴더, x.목록), api.지적표읽기(x.폴더));
  assert.equal(집계(s).배포조건충족, true, 집계(s).조건.join(' / '));
  // ② 아르곤이 한도로 막히면 Fable이 대신한다
  const b = await 준비('skip-blocked');
  await api.아르곤보내기(b.폴더, b.목록, { call: async () => { throw new Error('RESOURCE_EXHAUSTED quota'); }, 몫: 몫충분 });
  assert.match(api.검수확인(b.폴더).사유.join(' / '), /아르곤이 한도·로그인으로 막혀 Fable 검수로 대신/);
  assert.ok(집계(b).조건.some(x => /Fable 검수로 대신/.test(x)), 집계(b).조건.join(' / '));
  await api.페이블하기(b.폴더, { 시험: false, 캡처: false });
  api.페이블받기(b.폴더, final답(JSON.parse(fs.readFileSync(path.join(b.폴더, '페이블자료.json'))).증명));
  assert.deepEqual(api.검수확인(b.폴더).사유, []);
  // ③ 고친 아르곤 P1은 Fable 없이 닫히지 않는다 — 다시 검수에서 아르곤·Fable이 고친 diff를 본다
  const p = await 준비('skip-p1');
  await api.아르곤보내기(p.폴더, p.목록, { call: 답하기([{ ...지적하나('view.html:1'), quote: '<p>새</p>' }]), 몫: 몫충분 });
  api.지적표고치기(p.폴더, 표 => api.처리하기(표, ['A1=반영']));
  assert.match(api.검수확인(p.폴더).사유.join(' / '), /A1 P1 미해결 — 반영: 고친 diff를 다시 검수받는다/);
  assert.ok(집계(p).조건.some(x => /A1 P1 반영 — 고친 diff를 다시 검수받는다.*아르곤·Fable/.test(x)), 집계(p).조건.join(' / '));
  r.쓰기('view.html', '<p>새 글</p>\n');
  const d = await api.다시하기({ 이름: 'skip-p1-again', 폴더: path.join(r.뿌리, 'skip-p1-again'), 앞: p.폴더 });
  assert.deepEqual(d.목록.검수자들, ['아르곤', 'Fable']);
  assert.deepEqual(d.목록.대상.map(x => x.번호), ['A1']);
  // ④ 다시 볼 지적이 없는 다시 검수는 아르곤만 본다
  const e = await api.다시하기({ 이름: 'skip-again', 폴더: path.join(r.뿌리, 'skip-again'), 앞: s.폴더, 함께올림: '시험' });
  assert.deepEqual(e.목록.검수자들, ['아르곤']); assert.deepEqual(e.목록.대상, []);
  await api.아르곤보내기(e.폴더, e.목록, { call: 다시답하기(), 몫: 몫충분 });
  const ok = api.검수확인(e.폴더);
  assert.deepEqual(ok.사유, []); assert.deepEqual(ok.증명.사슬, ['skip', 'skip-again']);
});

test('카본 agy 개인 몫 바닥(12-16): 「Individual quota reached」는 한도 막힘이라 Claude 작성 화면은 Fable 최종만으로 통과하고, 한도가 아닌 실패 글은 막힘이 아니다', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  // 12-16 solio-hanmok-ui-p2-1216g 카본 A의 실제 실패 원문(구독 통로가 넘긴 진단 끝 두 줄)
  const 실제 = '구독 통로 실패(종료 2) — 참고: agy 계정 기본(몫을 못 읽음 — 바닥인지 모르니 기본 계정 그대로) / 확인 불가: 제미나이 구독 호출 실패 — agy 상태 ERROR: Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 58m12s.';
  assert.deepEqual(증명.막힘증거('아르곤', 실제), { 종류: '한도', 도구: 'agy', 원문: 실제 });
  // 결과 사건 없이 끝나며 진단에 같은 문구를 남겨도 한도다
  assert.equal(증명.막힘증거('아르곤', '구독 통로 실패(종료 2) — 확인 불가: 제미나이 구독 호출 실패 — agy가 결과 없이 끝났다(종료 1): Individual quota reached. Resets in 1h15m27s.')?.종류, '한도');
  // 한도가 아닌 실패는 그대로 막힘이 아니다 — 빈 답 · 시간 넘김 · 글자 수 제한 · 서버 오류 · 답 꼴
  for (const 글 of [
    '구독 통로 실패(종료 2) — 확인 불가: 제미나이 구독 호출 실패 — agy가 빈 답을 냈다',
    '구독 통로 실패(종료 2) — 확인 불가: 제미나이 구독 호출 실패 — agy가 330초 안에 결과를 내지 않았다(시간 제한)',
    '구독 통로 실패(종료 2) — 확인 불가: 제미나이 구독 호출 실패 — agy 상태 ERROR: Reached character limit',
    '구독 통로 실패(종료 2) — 확인 불가: 제미나이 구독 호출 실패 — agy 상태 ERROR: Internal error encountered.',
    '답이 JSON이 아니다',
  ]) assert.equal(증명.막힘증거('아르곤', 글), null, 글);
  assert.equal(증명.막힘증거('GPT', 실제), null, '카본 통로의 글로 GPT 판정은 바뀌지 않는다');

  const r = 임시저장소(t, { 'view.html': '<p>옛</p>\n' }); r.쓰기('view.html', '<p>새</p>\n');
  const 준비 = 이름 => api.준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '화면', 바탕: r.바탕 });
  const 막기 = async () => { throw new Error(실제); };
  // ① Claude 작성 화면(카본 1차 · Fable 최종): 이 문구로 막힌 카본은 「막힘」으로 적히고, 필수 카본 미완료로 막지 않는다
  const a = await 준비('agy-individual-quota');
  assert.deepEqual(a.목록.정책.필수, ['아르곤', 'Fable']);
  const [막힘] = await api.아르곤보내기(a.폴더, a.목록, { call: 막기, 몫: 몫충분 });
  assert.equal(막힘.상태, '막힘');
  assert.deepEqual(막힘.차단증거, { 종류: '한도', 도구: 'agy', 원문: 실제 });
  const 앞사유 = api.검수확인(a.폴더).사유.join(' / ');
  assert.doesNotMatch(앞사유, /필수 아르곤 검수 미완료/);
  assert.match(앞사유, /Fable 최종 검수 미완료/);
  await api.페이블하기(a.폴더, { 시험: false, 캡처: false });
  api.페이블받기(a.폴더, final답(JSON.parse(fs.readFileSync(path.join(a.폴더, '페이블자료.json'))).증명));
  assert.deepEqual(api.검수확인(a.폴더).사유, [], 'Fable 최종만으로 배포 조건을 채운다');
  const 집계 = api.집계하기(a.목록, api.결과들읽기(a.폴더, a.목록), api.지적표읽기(a.폴더));
  assert.equal(집계.배포조건충족, true, 집계.조건.join(' / '));
  // ② 이 문구가 한도로 읽히면 전 계정 점검까지 간다 — 등록 계정마다 주간이나 5시간이 0%면 전 계정 한도 증거가 남는다
  const b = await 준비('agy-individual-quota-all');
  let 점검수 = 0;
  const 전원0 = async () => { 점검수 += 1; return { 등록수: 2, 계정들: [{ 이름: '기본', 응답: true, 주간: 0.14, 다섯시간: 0 }, { 이름: 'unmet29', 응답: true, 주간: 0, 다섯시간: 1 }], 확인때: new Date().toISOString() }; };
  const [전원] = await api.아르곤보내기(b.폴더, b.목록, { call: 막기, 몫: 몫충분, 전체몫읽기: 전원0 });
  assert.equal(점검수, 1);
  assert.equal(전원.상태, '막힘');
  assert.equal(증명.ARGON한도생략증거(전원.차단증거), true);
  assert.ok(전원.실패원문.startsWith(증명.ARGON한도생략문장) && 전원.실패원문.includes('Individual quota reached'), 전원.실패원문);
  assert.doesNotMatch(api.검수확인(b.폴더).사유.join(' / '), /필수 아르곤 검수 미완료/);
});

test('Fable 재검수: 위치·인용이 같아도 문제 문장이 바뀌면 새 지적을 처리해야 한다', async t => {
  const api = await tool(), r = 임시저장소(t, { 'view.txt': 'a\n' }); r.쓰기('view.txt', 'b\n');
  const { 폴더, 목록 } = await api.준비하기({ 이름: 'fable-repeat', 폴더: r.출력, 저장소: r.저장소, 종류: '화면', 바탕: r.바탕 });
  await api.아르곤보내기(폴더, 목록, { call: 답하기(), 몫: 몫충분 });
  const 증명 = JSON.parse(fs.readFileSync(path.join(폴더, '페이블자료.json'))).증명;
  const reply = problem => JSON.stringify({ ...JSON.parse(final답(증명)), findings: [{ grade: 'P1', location: 'view.txt:1', quote: 'b', problem, fix: '표시 조건 확인' }] });
  assert.deepEqual(api.페이블받기(폴더, reply('표시가 빠진다')), ['F1']);
  api.지적표고치기(폴더, 표 => api.처리하기(표, ['F1=재현 안 됨:해당 조건에서 표시 확인']));
  assert.equal(api.검수확인(폴더).통과, true);
  assert.deepEqual(api.페이블받기(폴더, reply('특정 순서에서 표시가 빠진다')), ['F2']);
  const 표 = api.지적표읽기(폴더);
  assert.equal(표.지적.length, 2); assert.equal(표.지적.find(x => x.번호 === 'F1').처리, '재현 안 됨');
  assert.equal(표.지적.find(x => x.번호 === 'F2').처리, null);
  assert.match(api.검수확인(폴더).사유.join(' / '), /F2 P1 미해결/);
  api.지적표고치기(폴더, current => api.처리하기(current, ['F2=재현 안 됨:지정 순서에서도 표시 확인']));
  assert.deepEqual(api.검수확인(폴더).사유, []);
});

test('검수자 재검수: 같은 위치·인용의 새 문제에 옛 재현 안 됨 처리를 잇지 않는다', async t => {
  const api = await tool(), r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const { 폴더, 목록 } = await api.준비하기({ 이름: 'reviewer-repeat', 폴더: r.출력, 저장소: r.저장소, 종류: '백엔드', 작성자: 'GPT', 바탕: r.바탕 });
  const b = 목록.묶음[0], prompt = fs.readFileSync(path.join(폴더, b.파일), 'utf8');
  for (const who of ['아르곤', 'GPT', 'Claude']) api.검수받기(폴더, who, b.이름, (await 답하기()({ prompt })).text);
  for (const who of ['아르곤', 'GPT', 'Claude']) {
    const first = (await 답하기([{ ...지적하나('a.js:1'), problem: '처음 문제' }])({ prompt })).text;
    api.검수받기(폴더, who, b.이름, first);
    const id = api.지적표읽기(폴더).지적.find(x => x.출처 === who).번호;
    api.지적표고치기(폴더, 표 => api.처리하기(표, [`${id}=재현 안 됨:처음 조건에서 확인`]));
    api.검수받기(폴더, who, b.이름, first);
    assert.equal(api.지적표읽기(폴더).지적.find(x => x.번호 === id).처리, '재현 안 됨', `${who}: 같은 문제의 처리는 유지`);
    assert.equal(api.검수확인(폴더).통과, true);
    api.검수받기(폴더, who, b.이름, (await 답하기([{ ...지적하나('a.js:1'), problem: '새 조건의 다른 문제' }])({ prompt })).text);
    const fresh = api.지적표읽기(폴더).지적.find(x => x.번호 === id);
    assert.equal(fresh.처리, null); assert.equal(fresh.이유, '');
    assert.equal(api.검수확인(폴더).통과, false, `${who}: 새 P1은 다시 처리해야 한다`);
    api.지적표고치기(폴더, 표 => api.처리하기(표, [`${id}=재현 안 됨:새 조건에서도 확인`]));
    assert.equal(api.검수확인(폴더).통과, true);
  }
});

test('몫 0 경계: 사전 0이면 호출하지 않고, 정상 답을 받은 뒤 0이어도 읽음을 유지한다', async t => {
  const api = await tool(), r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const { 폴더, 목록 } = await api.준비하기({ 이름: 'quota-boundary', 폴더: r.출력, 저장소: r.저장소, 종류: '백엔드', 작성자: 'GPT', 바탕: r.바탕 });
  const blocked = await api.GPT보내기(폴더, 목록, { 몫: () => ({ 주간: 0 }), call: async () => assert.fail('사전 몫 0에서 모델을 호출할 수 없다') });
  assert.equal(blocked[0].상태, '막힘'); assert.equal(blocked[0].원문, null); assert.ok(blocked[0].차단증거);
  let quotaReads = 0;
  const answered = await api.GPT보내기(폴더, 목록, { 몫: () => ({ 주간: quotaReads++ ? 0 : 0.5 }), call: 답하기() });
  assert.equal(answered[0].상태, '읽음'); assert.equal(answered[0].차단증거, null); assert.equal(answered[0].몫.뒤.주간, 0);
  for (const b of 목록.묶음) api.검수받기(폴더, 'Claude', b.이름, (await 답하기()({ prompt: fs.readFileSync(path.join(폴더, b.파일), 'utf8') })).text);
  assert.deepEqual(api.검수확인(폴더).사유, []);
});

test('GPT 작성은 외부 Claude 응답 필요, 한도 실패 원문만 대체 사유', async t => {
  const api = await tool(), r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const { 폴더, 목록 } = await api.준비하기({ 이름: 'gpt-owner', 폴더: r.출력, 저장소: r.저장소, 종류: '백엔드', 작성자: 'GPT', 바탕: r.바탕, 정책판: 10 });
  await api.GPT보내기(폴더, 목록, { call: 답하기(), 몫: 몫충분 }); assert.equal(api.검수확인(폴더).통과, false);
  const missing = api.집계하기(목록, [], api.지적표읽기(폴더), api.결과들읽기(폴더, 목록, 'GPT'));
  assert.equal(missing.한줄, 'GPT 0건(반영 0) · Claude 미실행'); assert.equal(missing.배포조건충족, false);
  for (const b of 목록.묶음) api.검수받기(폴더, 'Claude', b.이름, (await 답하기([지적하나('a.js:1', 'P2')])({ prompt: fs.readFileSync(path.join(폴더, b.파일), 'utf8') })).text);
  assert.deepEqual(api.검수확인(폴더).사유, []);
  execFileSync(process.execPath, [path.join(root, 'tools/검수묶음.mjs'), '집계', 폴더], { encoding: 'utf8' });
  const report = fs.readFileSync(path.join(폴더, '보고.md'), 'utf8');
  assert.match(report, /GPT 0건\(반영 0\) · Claude 1건\(반영 0\)/); assert.match(report, /필수 검수: GPT · Claude/);
  assert.match(report, /Claude A 읽음/); assert.match(report, /Claude: P0 0·P1 0·P2 1/); assert.doesNotMatch(report, /(?:카본|아르곤) 0건/);
  // Claude 백엔드(정책 판 2)는 GPT 하나 — GPT가 한도로 막힌 실패 원문이 있을 때만 아르곤이 대신한다
  const other = await api.준비하기({ 이름: 'blocked', 폴더: path.join(r.뿌리, 'blocked'), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  await api.GPT보내기(other.폴더, other.목록, { call: async () => { throw new Error('GPT 한도(quota) — You have hit your usage limit'); }, 몫: 몫충분 });
  await api.아르곤보내기(other.폴더, other.목록, { call: 답하기(), 몫: 몫충분 }); assert.deepEqual(api.검수확인(other.폴더).사유, []);
  const f = path.join(other.폴더, 'GPT-A.json'), v = JSON.parse(fs.readFileSync(f)); v.실패원문 = 'socket timeout; quota may be available'; fs.writeFileSync(f, JSON.stringify(v));
  assert.match(api.검수확인(other.폴더).사유.join(' / '), /필수 GPT 검수 미완료/);
});

test('정책 판 2·5: Claude 백엔드는 GPT 하나 — 막히면 아르곤 → Fable, 옛 판 1 증거(아르곤+GPT·GPT만)도 통과', async t => {
  const api = await tool(), r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  // 판 5로 봉인한 묶음 — 판 6 · 7의 차례는 아래 「판 6 · 7로 봉인한 Claude 백엔드」 시험이 본다
  const 준비 = (이름, 덧 = {}) => api.준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕, 정책판: 5, ...덧 });
  const 한도 = 누구 => async () => { throw new Error(누구 === 'GPT' ? 'GPT login 필요 — not logged in' : 'RESOURCE_EXHAUSTED quota'); };   // GPT는 로그인 막힘 — 한도면 생략(11-18)
  // GPT 하나로 통과 — 아르곤은 돌리지 않는다
  const a = await 준비('gpt-only');
  assert.equal(a.목록.정책.판, 5); assert.deepEqual(a.목록.정책.필수, ['GPT']);
  assert.match(api.검수확인(a.폴더).사유.join(' / '), /필수 GPT 검수 미완료/);
  await api.GPT보내기(a.폴더, a.목록, { call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(a.폴더).사유, []);
  const s = api.집계하기(a.목록, [], api.지적표읽기(a.폴더), api.결과들읽기(a.폴더, a.목록, 'GPT'));
  assert.equal(s.한줄, 'GPT 0건(반영 0)'); assert.equal(s.배포조건충족, true);
  execFileSync(process.execPath, [path.join(root, 'tools/검수묶음.mjs'), '집계', a.폴더], { encoding: 'utf8' });
  assert.match(fs.readFileSync(path.join(a.폴더, '보고.md'), 'utf8'), /필수 검수: GPT\(한도가 없으면 생략 · 로그인으로 막히면 카본 → Fable\)/);
  // 아르곤만으로는 안 된다 — GPT가 막힌 증거가 없으면 대신이 아니다
  const b = await 준비('argon-only');
  await api.아르곤보내기(b.폴더, b.목록, { call: 답하기(), 몫: 몫충분 });
  assert.match(api.검수확인(b.폴더).사유.join(' / '), /필수 GPT 검수 미완료/);
  assert.equal(api.집계하기(b.목록, api.결과들읽기(b.폴더, b.목록), api.지적표읽기(b.폴더)).한줄, '아르곤 0건(반영 0) · GPT 미실행');
  // GPT가 로그인으로 막히면 아르곤이 대신한다(한도면 생략 — 11-18)
  await api.GPT보내기(b.폴더, b.목록, { call: 한도('GPT'), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(b.폴더).사유, []);
  assert.equal(api.집계하기(b.목록, api.결과들읽기(b.폴더, b.목록), api.지적표읽기(b.폴더), api.결과들읽기(b.폴더, b.목록, 'GPT')).배포조건충족, true);
  // GPT·아르곤이 다 막히면 Fable이 대신한다(Fable 증명이 최종)
  const c = await 준비('all-blocked');
  await api.GPT보내기(c.폴더, c.목록, { call: 한도('GPT'), 몫: 몫충분 });
  assert.match(api.검수확인(c.폴더).사유.join(' / '), /필수 아르곤 검수 미완료.*GPT 검수가 한도·로그인으로 막혀 대신/);
  assert.ok(api.집계하기(c.목록, [], api.지적표읽기(c.폴더), api.결과들읽기(c.폴더, c.목록, 'GPT')).조건.some(x => /GPT 검수가 막혀 아르곤 검수로 대신/.test(x)));
  await api.아르곤보내기(c.폴더, c.목록, { call: 한도('아르곤'), 몫: 몫충분 });
  assert.match(api.검수확인(c.폴더).사유.join(' / '), /Fable 대체 검수 필요/);
  const 집 = api.집계하기(c.목록, api.결과들읽기(c.폴더, c.목록), api.지적표읽기(c.폴더), api.결과들읽기(c.폴더, c.목록, 'GPT'));
  assert.ok(집.조건.some(x => /GPT·아르곤 검수가 막혀 Fable 검수로 대신/.test(x)), 집.조건.join(' / '));
  await api.페이블하기(c.폴더, { 시험: false, 캡처: false });
  assert.match(fs.readFileSync(path.join(c.폴더, 'fable.md'), 'utf8'), /GPT·카본\(다른 회사 모델\)이 한도·로그인으로 막혀 그 대신/);
  api.페이블받기(c.폴더, final답(JSON.parse(fs.readFileSync(path.join(c.폴더, '페이블자료.json'))).증명));
  assert.deepEqual(api.검수확인(c.폴더).사유, []);
  // 옛 판 1: 필수 [아르곤, GPT]로 적힌 증거 — 둘 다 받은 것과 GPT만 받은 것은 통과, 아르곤만은 안 된다
  const old = await 준비('old-both', { 정책판: 1 });
  assert.equal(old.목록.정책.판, 1); assert.deepEqual(old.목록.정책.필수, ['아르곤', 'GPT']);
  await api.아르곤보내기(old.폴더, old.목록, { call: 답하기(), 몫: 몫충분 });
  assert.match(api.검수확인(old.폴더).사유.join(' / '), /필수 GPT 검수 미완료/);
  await api.GPT보내기(old.폴더, old.목록, { call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(old.폴더).사유, []);
  const oldGpt = await 준비('old-gpt', { 정책판: 1 });
  await api.GPT보내기(oldGpt.폴더, oldGpt.목록, { call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(oldGpt.폴더).사유, []);
  // 같이 돌린 아르곤이 낸 P1은 GPT가 통과해도 처리해야 한다
  await api.아르곤보내기(oldGpt.폴더, oldGpt.목록, { call: 답하기([지적하나('a.js:1')]), 몫: 몫충분 });
  assert.match(api.검수확인(oldGpt.폴더).사유.join(' / '), /A1 P1 미해결/);
  // 정책 판을 바꿔 쓴 묶음은 받지 않는다
  fs.writeFileSync(path.join(old.폴더, '묶음.json'), JSON.stringify({ ...old.목록, 정책: { ...old.목록.정책, 판: 2 } }));
  assert.match(api.검수확인(old.폴더).사유.join(' / '), /정책이 준비 뒤 바뀌었다/);
  const { 정책만들기 } = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  assert.throws(() => 정책만들기({ 종류: '백엔드' }, [], { 판: 3 }), /정책 판/);
  assert.deepEqual(정책만들기({ 종류: '백엔드', GPT구독: '종료', 사유: '시험' }, []).필수, ['아르곤']);
});

test('최종 검수: 소스를 바꾼 뒤 시험안함으로 옛 통과 TAP를 다시 붙이지 않는다', async t => {
  const api = await tool(), r = 임시저장소(t, { 'value.txt': 'before\n', 'value.test.js': "const test = require('node:test'); const assert = require('node:assert/strict'); test('value', () => assert.equal(require('node:fs').readFileSync('value.txt', 'utf8'), 'good\\n'));\n" });
  r.쓰기('value.txt', 'good\n');
  const { 폴더, 목록 } = await api.준비하기({ 이름: 'tap-reuse', 폴더: r.출력, 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 시험: ['value.test.js'] });
  assert.equal(목록.시험.통과, 1); assert.equal(목록.시험.실패, 0);
  await api.페이블하기(폴더, { 시험: false, 캡처: false });
  const before = fs.readFileSync(path.join(폴더, '페이블자료.json'), 'utf8');
  r.쓰기('value.txt', 'bad\n');
  await assert.rejects(api.페이블하기(폴더, { 시험: false, 캡처: false }), /옛 TAP.*재사용할 수 없다/);
  assert.equal(fs.readFileSync(path.join(폴더, '페이블자료.json'), 'utf8'), before, '실패한 갱신은 새 최종 증명을 쓰지 않는다');
  await api.페이블하기(폴더, { 시험: true, 캡처: false });
  const current = JSON.parse(fs.readFileSync(path.join(폴더, '페이블자료.json'), 'utf8'));
  assert.equal(current.시험.실패, 1); assert.equal(current.시험.종료, 1, '시험을 다시 돌리면 현재 실패를 그대로 보고한다');
});

test('최종 검수: 현재 판 TAP 명시 수신은 새 소스와 TAP 해시에 묶고 자동 재사용·시험안함 혼용은 막는다', async t => {
  const api = await tool(), r = 임시저장소(t, { 'view.txt': 'a\n' }); r.쓰기('view.txt', 'b\n');
  const oldTap = path.join(r.뿌리, 'old.tap'), newTap = path.join(r.뿌리, 'current.tap');
  fs.writeFileSync(oldTap, 'TAP version 13\nok 1 - initial\n1..1\n# tests 1\n# pass 1\n# fail 0\n');
  fs.writeFileSync(newTap, 'TAP version 13\nok 1 - current\nok 2 - additional\n1..2\n# tests 2\n# pass 2\n# fail 0\n');
  const { 폴더, 목록 } = await api.준비하기({ 이름: 'tap-receive', 폴더: r.출력, 저장소: r.저장소, 종류: '화면', 바탕: r.바탕, 시험결과: oldTap });
  await api.아르곤보내기(폴더, 목록, { call: 답하기(), 몫: 몫충분 });
  const oldProof = JSON.parse(fs.readFileSync(path.join(폴더, '페이블자료.json'))).증명;
  api.페이블받기(폴더, final답(oldProof)); assert.equal(api.검수확인(폴더).통과, true);
  r.쓰기('view.txt', 'c\n');
  await assert.rejects(api.페이블하기(폴더, { 캡처: false }), /옛 TAP.*재사용할 수 없다/);
  await assert.rejects(api.페이블하기(폴더, { 시험: false, 시험결과: newTap, 캡처: false }), /시험안함과 --시험결과는 함께 쓸 수 없다/);
  execFileSync(process.execPath, [path.join(root, 'tools/검수묶음.mjs'), '페이블', 폴더, '--시험결과', newTap, '--캡처안함'], { encoding: 'utf8' });
  const current = JSON.parse(fs.readFileSync(path.join(폴더, '페이블자료.json')));
  assert.equal(current.시험.통과, 2); assert.match(current.시험.명령, /현재 판으로 명시 수신한 TAP current.tap/);
  assert.equal(current.증명.파일.find(x => x.경로 === 'view.txt').sha256, crypto.createHash('sha256').update('c\n').digest('hex'));
  assert.equal(current.증명.보조파일.find(x => x.경로 === '시험.tap').sha256, crypto.createHash('sha256').update(fs.readFileSync(newTap)).digest('hex'));
  assert.throws(() => api.페이블받기(폴더, final답(oldProof)), /최종 검토 입력 해시/);
  api.페이블받기(폴더, final답(current.증명)); assert.equal(api.검수확인(폴더).통과, true);
  fs.appendFileSync(path.join(폴더, '시험.tap'), '# changed\n');
  assert.match(api.검수확인(폴더).사유.join(' / '), /캡처·시험 자료 변경/);
});

test('준비 중 시험이 소스를 바꾸면 다른 판의 diff와 snapshot을 묶지 않는다', async t => {
  const { 준비하기 } = await tool(), r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  r.쓰기('race.test.js', "require('node:fs').writeFileSync('a.js','a=3\\n');\n");
  await assert.rejects(준비하기({ 이름: 'race', 폴더: r.출력, 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕, 시험: ['race.test.js'] }), /준비 중.*바뀌었다/);
});

test('배포 후보의 raw bytes·종류·모드와 정책은 검수 입력에 묶인다', async t => {
  const api = await tool(), r = 임시저장소(t, { 'a.js': 'a=1\n', 'memo.md': 'a\n' }); r.쓰기('a.js', 'a=2\n');
  const 배포후보 = path.join(r.뿌리, 'candidate'); fs.mkdirSync(배포후보);
  const body = 'function run(){return 2}\n', manifest = { 판: 1, 종류: 'apps-script', 항목: [{ 경로: 'Code.js', sha256: crypto.createHash('sha256').update(body).digest('hex'), 모드: '100644', 종류: '바꿈' }] };
  fs.writeFileSync(path.join(배포후보, 'Code.js'), body); fs.writeFileSync(path.join(배포후보, '후보.json'), JSON.stringify(manifest));
  const { 폴더, 목록 } = await api.준비하기({ 이름: 'candidate', 폴더: r.출력, 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕, 배포후보 });
  await api.아르곤보내기(폴더, 목록, { call: 답하기(), 몫: 몫충분 }); await api.GPT보내기(폴더, 목록, { call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(폴더).사유, []);
  fs.appendFileSync(path.join(배포후보, 'Code.js'), '// changed'); assert.equal(api.검수확인(폴더).통과, false);
  fs.writeFileSync(path.join(배포후보, 'Code.js'), body); manifest.항목[0].모드 = '100755'; fs.writeFileSync(path.join(배포후보, '후보.json'), JSON.stringify(manifest));
  assert.match(api.검수확인(폴더).사유.join(' '), /배포 후보 변경/);
  const { 정책만들기 } = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  assert.throws(() => 정책만들기({ 종류: '백엔드', 예외: '내부', 대상: 'a.js', 사유: '내부' }, [{ 경로: 'a.js' }]), /내부 화면/);
  assert.throws(() => 정책만들기({ 종류: '화면', 작성자: 'GPT' }, []), /Claude 담당/);
  assert.throws(() => 정책만들기({ 종류: '백엔드', 저장소: r.저장소, 배포후보, 예외: '콘텐츠', 대상: 'memo.md,Code.js', 사유: '글' }, [{ 경로: 'memo.md' }]), /코드·설정/);
  assert.throws(() => 정책만들기({ 종류: '백엔드', 예외: '콘텐츠', 대상: 'other.md', 사유: '글' }, [{ 경로: 'memo.md' }]), /대상/);
});

test('GPT 보내기: 아르곤과 같은 묶음·대조로 GPT-<묶음>.json과 GA1… 지적을 남기고, 둘을 같이 돌려도 서로의 지적을 지우지 않는다', async t => {
  const { 준비하기, 아르곤보내기, GPT보내기, 지적표읽기, 처리하기, 집계하기, 묶음상태들 } = await tool();
  const r = 임시저장소(t, { 'src/app.js': 'export const b = 2;\n' });
  r.쓰기('src/app.js', 'export const b = 3;\n');
  const { 폴더, 목록 } = await 준비하기({ 이름: 'gpt', 폴더: r.출력, 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕, 정책판: 10 });
  const 몫 = () => ({ 주간: 0.99 });
  const 받은 = [];
  const gpt = async a => { 받은.push(a); return 답하기([지적하나('src/app.js:1'), 지적하나('src/app.js:1', 'P2')])(a); };
  // 둘을 함께 띄워도 지적표에 두 검수자 지적이 다 남는다
  await Promise.all([아르곤보내기(폴더, 목록, { call: 답하기([지적하나('src/app.js:1')]), 몫 }), GPT보내기(폴더, 목록, { call: gpt, 몫 })]);
  assert.equal(받은[0].thinking, 'high', '수준을 안 주면 GPT검수의 추론(high) — 앱 설정을 따르지 않는다');
  assert.equal(받은[0].model, 'gpt-6.3-astra');
  assert.equal(받은[0].prompt, fs.readFileSync(path.join(폴더, 목록.묶음[0].파일), 'utf8'), 'GPT도 아르곤과 같은 바이트');
  assert.ok(fs.existsSync(path.join(폴더, `GPT-${목록.묶음[0].이름}.json`)));
  const 표 = 지적표읽기(폴더);
  assert.deepEqual(표.지적.map(x => `${x.출처}:${x.번호}`), ['아르곤:A1', 'GPT:GA1', 'GPT:GA2']);
  assert.ok(fs.existsSync(path.join(폴더, 'GPT지적표.md')));
  assert.deepEqual(묶음상태들(폴더, 목록, 'GPT').map(b => b.상태), ['읽음']);
  처리하기(표, ['A1=반영', 'GA1=반영', 'GA2=재현안됨:2를 기대하는 곳이 없다']);
  fs.writeFileSync(path.join(폴더, '지적표.json'), JSON.stringify(표));
  const 결과 = JSON.parse(fs.readFileSync(path.join(폴더, `아르곤-${목록.묶음[0].이름}.json`), 'utf8'));
  const G결과 = JSON.parse(fs.readFileSync(path.join(폴더, `GPT-${목록.묶음[0].이름}.json`), 'utf8'));
  const s = 집계하기(목록, [결과], 지적표읽기(폴더), [G결과]);
  assert.equal(s.한줄, '아르곤 1건(반영 1) · GPT 2건(반영 1)');
  assert.equal(s.배포조건충족, true);
  await assert.rejects(GPT보내기(폴더, 목록, { call: gpt, 몫, 수준: 'huge', 다시: true }), /--수준은[^]*빼면 high/);
  // fable.md 2단계는 두 검수자의 지적표를 다 가리킨다
  const { 페이블하기 } = await tool();
  const 페 = fs.readFileSync(await 페이블하기(폴더, { 시험: false, 캡처: false }), 'utf8');
  assert.match(페, /카본\(Gemini 4 Carbon\)과 GPT\(다른 회사 모델\)이 먼저 본 뒤/);
  assert.match(페, /아르곤지적표\.md`와 `.*GPT지적표\.md`를 읽고/);
});

test('집계(백엔드): 아르곤이 막혀도 GPT가 끝까지 읽었으면 충족, 둘 다 못 읽으면 Fable로 대신, GPT를 보냈는데 덜 읽혔으면 미충족', async () => {
  const { 집계하기 } = await tool();
  const 백 = { 종류: '백엔드', 묶음: [{ 이름: 'A', sha256: 's' }] };
  const 읽음 = { 묶음: 'A', 상태: '읽음', 입력sha256: 's' }, 막힘 = { 묶음: 'A', 상태: '막힘', 입력sha256: 's' };
  let s = 집계하기(백, [막힘], { 지적: [] }, [읽음]);
  assert.equal(s.배포조건충족, true, '다른 회사 검수가 하나는 끝까지 읽었다');
  assert.equal(s.한줄, '아르곤 막힘(한도·로그인) · GPT 0건(반영 0)');
  s = 집계하기(백, [막힘], { 지적: [] }, [막힘]);
  assert.ok(s.조건.some(x => /GPT도 끝까지 못 읽음\) Fable 검수로 대신/.test(x)));
  assert.equal(s.한줄, '아르곤 막힘(한도·로그인) · GPT 막힘(한도·로그인)');
  s = 집계하기(백, [읽음], { 지적: [] }, [{ ...읽음, 상태: '잘림' }]);
  assert.ok(s.조건.some(x => /^GPT 묶음 A\(잘림\)/.test(x)), s.조건.join(' / '));
  assert.equal(집계하기(백, [읽음], { 지적: [] }, [{ ...읽음, 입력sha256: '다름' }]).배포조건충족, false);
  assert.equal(집계하기(백, [읽음], { 지적: [] }, [막힘]).배포조건충족, true, 'GPT가 막히면 아르곤만으로 간다');
  assert.equal(집계하기(백, [읽음], { 지적: [] }).한줄, '아르곤 0건(반영 0)', 'GPT를 안 보냈으면 한 줄에 넣지 않는다(구독이 끝난 뒤)');
  // 화면은 GPT가 읽어도 Fable 최종 검수가 관문이다
  assert.ok(집계하기({ ...백, 종류: '화면' }, [막힘], { 지적: [] }, [읽음]).조건.some(x => /Fable 검수로 대신/.test(x)));
  assert.ok(집계하기({ ...백, 종류: '화면' }, [읽음], { 지적: [] }, [읽음]).조건.includes('Fable 최종 검수 전'));
});

// 가짜 codex(CODEX_BIN) — 실제 모델·계정을 부르지 않는다. 띄울 때마다 인자를 부름.log에 한 줄씩 적는다(부르지 않았는지 보려고).
//  exec: 인자·CODEX_HOME·표준입력·답 꼴을 args.json에 적고, FAKE_CODEX가 limit·login이면 그 오류로 끝난다.
//        답은 받은 묶음의 끝 표식·항목 번호를 그대로 돌려준다(없으면 END_X · D01-aaaa).
//  app-server: 계정 읽기(Pro)·몫 읽기(주간 10% 사용)만 흉내 낸다 — GPT 명령이 계정을 고르고 몫을 읽게.
// CODEX_BIN · CODEX_HOME · CODEX_BAKE_DIR(빈 굽기 장부) · FAKE_CODEX · FAKE_USED · SYNK_GPT_REVIEW_MODEL은 시험이 끝나면 되돌린다.
//  FAKE_USED: app-server가 읽어 주는 주간 사용률(기본 10 — 100이면 모든 Pro 계정이 다 찬 날). 띄울 때마다 API 키 변수가 넘어왔는지 키.log에 적는다.
function 가짜코덱스(t) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-fake-codex-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  const 가짜 = path.join(뿌리, 'codex.js'), 기록 = path.join(뿌리, 'args.json'), 부름 = path.join(뿌리, '부름.log'), 키로그 = path.join(뿌리, '키.log');
  fs.writeFileSync(가짜, `
const fs = require('fs');
const a = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(키로그)}, JSON.stringify({ a0: a[0], 키: ['OPENAI_API_KEY', 'CODEX_API_KEY'].filter(k => process.env[k] != null) }) + '\\n');
fs.appendFileSync(${JSON.stringify(부름)}, JSON.stringify(a) + '\\n');
process.stdin.setEncoding('utf8');
let 입력 = '';
if (a[0] === 'app-server') {
  process.stdin.on('data', d => {
    입력 += d;
    for (let i; (i = 입력.indexOf('\\n')) >= 0;) {
      const 줄 = 입력.slice(0, i);
      입력 = 입력.slice(i + 1);
      let m;
      try { m = JSON.parse(줄); } catch { continue; }
      if (m.id == null) continue;
      const result = m.method === 'account/read' ? { account: { planType: 'pro' } }
        : m.method === 'account/rateLimits/read' ? { rateLimits: { primary: { usedPercent: Number(process.env.FAKE_USED || 10), windowDurationMins: 10080 } } } : {};
      process.stdout.write(JSON.stringify({ id: m.id, result }) + '\\n');
    }
  });
  process.stdin.on('end', () => process.exit(0));
} else {
  process.stdin.on('data', d => { 입력 += d; });
  process.stdin.on('end', () => {
    fs.writeFileSync(${JSON.stringify(기록)}, JSON.stringify({ a, home: process.env.CODEX_HOME || null, 입력, 꼴: JSON.parse(fs.readFileSync(a[a.indexOf('--output-schema') + 1], 'utf8')) }));
    if (process.env.FAKE_CODEX === 'limit') { process.stderr.write("ERROR: You've hit your usage limit. Try again in 2 hours.\\n"); process.exit(1); }
    if (process.env.FAKE_CODEX === 'login') { process.stderr.write('ERROR: Not logged in\\n'); process.exit(1); }
    const 표식 = (/자료 끝 표식: (\\S+)\\s*$/.exec(입력) || [])[1] || 'END_X';
    const seen = [...입력.matchAll(/^### \\[([^\\]]+)\\]/gm)].map(m => m[1]);
    fs.writeFileSync(a[a.indexOf('-o') + 1], JSON.stringify({ findings: [], seen: seen.length ? seen : ['D01-aaaa'], coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] }, endMarker: 표식 }));
    process.stdout.write(JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 12, output_tokens: 3 } }) + '\\n');
    // GA2: 정본 아스트라는 --json 없이 부르고 공식 CLI 시작 배너(stderr)로 실제 model · reasoning effort를 알린다
    if (!a.includes('--json')) {
      const 추론 = (a.find(x => x.startsWith('model_reasoning_effort=')) || '').replace(/^model_reasoning_effort=["']?|["']?$/g, '');
      process.stderr.write(['OpenAI Codex v0.177.3', '--------', 'workdir: /tmp', 'model: ' + a[a.indexOf('-m') + 1], 'reasoning effort: ' + 추론, '--------', 'user', '(prompt)', 'tokens used', '15', ''].join('\\n'));
    }
  });
}`);
  const 옛 = Object.fromEntries(['CODEX_BIN', 'CODEX_HOME', 'CODEX_BAKE_DIR', 'FAKE_CODEX', 'FAKE_USED', 'SYNK_GPT_REVIEW_MODEL'].map(k => [k, process.env[k]]));
  t.after(() => { for (const [k, v] of Object.entries(옛)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  Object.assign(process.env, { CODEX_BIN: 가짜, CODEX_HOME: path.join(뿌리, '다른계정'), CODEX_BAKE_DIR: path.join(뿌리, '굽기장부없음') });
  delete process.env.FAKE_CODEX;
  delete process.env.FAKE_USED;
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  const 읽기 = () => JSON.parse(fs.readFileSync(기록, 'utf8'));
  return { 뿌리, 읽기, 키로그: () => (fs.existsSync(키로그) ? fs.readFileSync(키로그, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []),
    부른것: () => { const { a } = 읽기(); return { 모델: a[a.indexOf('-m') + 1], 추론: a.find(x => x.startsWith('model_reasoning_effort=')) }; },
    부름수: () => (fs.existsSync(부름) ? fs.readFileSync(부름, 'utf8').split('\n').filter(Boolean).length : 0) };
}

test('GPT 부르기: codex exec를 본 계정·읽기 전용·빈 폴더·답 꼴로 한 번 부르고, 한도·로그인 오류는 막힘으로 읽힌다', async t => {
  const { GPT부르기, GPT검수, 답꼴 } = await tool();
  // 11-11 유호님 「응, sol max로」, 11-15 「바로 바꿔줘」로 astra high, 11-18 「싹다 6.2 SOL MAX로 바꿔」로 6.2 sol max: 모델·추론은 검수 도구에 고정 — 앱 기본값이 바뀌어도 검수 강도가 따라 바뀌지 않는다
  assert.deepEqual({ ...GPT검수 }, { 모델: 'gpt-6.3-astra', 추론: 'high' });
  assert.ok(Object.isFrozen(GPT검수));
  const 가짜 = 가짜코덱스(t);
  const 굽기계정 = { 이름: 'bake3', home: path.join(가짜.뿌리, 'bake3') };
  const r = await GPT부르기({ prompt: '묶음 글\n자료 끝 표식: END_X\n', schema: 답꼴, thinking: 'xhigh', timeoutMs: 60_000, 계정: 굽기계정 });
  assert.equal(JSON.parse(r.text).endMarker, 'END_X');
  // GA2: 정본 아스트라는 --json 없이 공식 CLI 배너로 실제 모델을 증명하고, 사용량은 stderr 끝의 tokens used에서 읽는다
  assert.deepEqual(r.usage, { total_tokens: 15 });
  assert.equal(r.selectedModel, 'gpt-6.3-astra-xhigh · 굽기 장부 bake3');
  assert.equal(r.모델확인, 'cli-banner');
  assert.match(r.모델배너, /^model: gpt-6\.3-astra$/m);
  const 본 = 가짜.읽기();
  assert.equal(본.home, 굽기계정.home, '고른 계정의 CODEX_HOME으로');
  assert.equal(본.입력, '묶음 글\n자료 끝 표식: END_X\n', '묶음은 표준입력으로');
  assert.deepEqual(본.꼴.required, 답꼴.required);
  for (const 칸 of ['exec', '--ephemeral', '--skip-git-repo-check', 'read-only', 'model_reasoning_effort="xhigh"']) assert.ok(본.a.includes(칸), 칸);
  assert.ok(!본.a.includes('--json'), 'GA2: 정본 아스트라는 --json 사건 대신 공식 배너 경로로 부른다');
  assert.equal(본.a[본.a.indexOf('-m') + 1], 'gpt-6.3-astra', '모델은 늘 -m으로 — 계정 폴더 config.toml의 옛 값을 타지 않게');
  const 빈 = 본.a[본.a.indexOf('-C') + 1];
  assert.match(빈, /synk-gpt-review-[^\\/]+[\\/]empty$/, '-C는 저장소가 아니라 빈 임시 폴더(읽기 전용 실행은 파일 읽기도 거절한다)');
  assert.ok(!fs.existsSync(빈), '끝나면 임시 폴더를 지운다');
  await GPT부르기({ prompt: 'x\n자료 끝 표식: END_X\n', schema: 답꼴, timeoutMs: 60_000 });
  const 기본 = 가짜.읽기();
  assert.equal(기본.home, null, '계정을 안 주면 본 계정(~/.codex) — 밖의 CODEX_HOME을 따르지 않는다');
  assert.ok(기본.a.includes('model_reasoning_effort="high"'), '수준을 안 주면 GPT검수의 추론(high)');
  assert.equal(기본.a[기본.a.indexOf('-m') + 1], 'gpt-6.3-astra');
  // 환경변수 SYNK_GPT_REVIEW_MODEL이 있는 동안(한 회차 뒤 저절로 풀리지 않는다) — 부른 모델이 -m과 결과의 모델 칸에 그대로 남고, 기본값은 바뀌지 않는다
  process.env.SYNK_GPT_REVIEW_MODEL = 'gpt-6-luna';
  const 바꿈 = await GPT부르기({ prompt: 'x\n자료 끝 표식: END_X\n', schema: 답꼴, timeoutMs: 60_000 });
  assert.equal(바꿈.selectedModel, 'gpt-6-luna-high · 본 계정(~/.codex)');
  assert.equal(가짜.부른것().모델, 'gpt-6-luna');
  assert.ok(가짜.읽기().a.includes('--json'), '비아스트라 모델은 --json 사건 경로 그대로');
  assert.deepEqual(바꿈.usage, { input_tokens: 12, output_tokens: 3 }, '--json 경로의 사용량은 turn.completed 사건에서 읽는다');
  // 부른 뒤 실패해도 오류에 실제로 부른 모델·추론·계정이 붙는다 — 검수보내기가 기본 모델(gpt-6.3-astra-null)을 적지 않게
  process.env.FAKE_CODEX = 'limit';
  await assert.rejects(GPT부르기({ prompt: 'x', schema: 답꼴, timeoutMs: 60_000 }), e => /quota/.test(e.message) && e.selectedModel === 'gpt-6-luna-high · 본 계정(~/.codex)');
  assert.equal(가짜.부른것().모델, 'gpt-6-luna', '한도로 끝난 그 부름도 luna였다');
  delete process.env.FAKE_CODEX;
  // 이름 꼴이 아니면 codex를 띄우지 않고 멈춘다 — 부르지 않았으니 오류에 모델이 붙지 않는다
  process.env.SYNK_GPT_REVIEW_MODEL = 'gpt-6-luna; rm -rf x';
  let 부름앞 = 가짜.부름수();
  await assert.rejects(GPT부르기({ prompt: 'x', schema: 답꼴, timeoutMs: 60_000 }), e => /모델 이름 꼴이 아니다/.test(e.message) && !('selectedModel' in e));
  assert.equal(가짜.부름수(), 부름앞, '이름 꼴이 아니면 codex를 띄우지 않는다');
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  assert.deepEqual({ ...GPT검수 }, { 모델: 'gpt-6.3-astra', 추론: 'high' }, '기본값은 그대로다');
  process.env.FAKE_CODEX = 'limit';
  await assert.rejects(GPT부르기({ prompt: 'x', schema: 답꼴, timeoutMs: 60_000 }), e => /quota/.test(e.message) && e.selectedModel === 'gpt-6.3-astra-high · 본 계정(~/.codex)');
  process.env.FAKE_CODEX = 'login';
  await assert.rejects(GPT부르기({ prompt: 'x', schema: 답꼴, timeoutMs: 60_000 }), e => /login/.test(e.message) && e.selectedModel === 'gpt-6.3-astra-high · 본 계정(~/.codex)');
  await assert.rejects(GPT부르기({ prompt: 'x', schema: 답꼴, thinking: 'xhigh', timeoutMs: 60_000, 계정: 굽기계정 }), e => /login/.test(e.message) && e.selectedModel === 'gpt-6.3-astra-xhigh · 굽기 장부 bake3');
  부름앞 = 가짜.부름수();
  await assert.rejects(GPT부르기({ prompt: 'x', schema: 답꼴, timeoutMs: 60_000, 계정: null }), e => /GPT 계정 없음/.test(e.message) && !('selectedModel' in e));
  assert.equal(가짜.부름수(), 부름앞, '계정이 없으면 부르지 않는다');
});

test('GPT 모델·추론 한 곳(11-14 후속): 공식 GPT보내기 → GPT부르기 → 가짜 codex — 성공·한도·로그인 결과의 모델·수준이 실제로 넘긴 -m·추론과 같고, 이름 꼴이 아닌 환경 모델은 아무것도 쓰기 전에 멈추며, 환경 모델은 지울 때까지 검수마다 보인다', async t => {
  const { 준비하기, GPT보내기, GPT부르기, GPT검수 } = await tool();
  const 가짜 = 가짜코덱스(t);
  const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' });
  r.쓰기('a.js', 'export const a = 2;\n');
  const 준비 = 이름 => 준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  // GPT 명령(main)과 같은 꼴: --수준을 안 주면 수준 null, call은 고른 계정(여기서는 본 계정)으로 GPT부르기
  const 보내기 = async (x, 덧 = {}) => {
    const 알림 = [];
    await GPT보내기(x.폴더, x.목록, { 수준: null, call: a => GPT부르기({ ...a, 계정: { 이름: null, home: null } }), 몫: () => null, 알리기: m => 알림.push(m), ...덧 });
    return { 보냄: 알림.filter(m => / 보냄 · /.test(m)), 결과: JSON.parse(fs.readFileSync(path.join(x.폴더, 'GPT-A.json'), 'utf8')) };
  };
  const 본계정 = '본 계정(~/.codex)';

  // ① 기본값: 6.2 sol · max — 수준을 안 줘도 결과의 수준은 실제로 넘긴 max, 보내기 안내에는 「기본 모델」
  const 기본 = await 준비('기본');
  const d = await 보내기(기본);
  assert.deepEqual(가짜.부른것(), { 모델: 'gpt-6.3-astra', 추론: 'model_reasoning_effort="high"' });
  assert.equal(d.결과.상태, '읽음');
  assert.equal(d.결과.모델, `gpt-6.3-astra-high · ${본계정}`);
  assert.equal(d.결과.수준, 'high');
  assert.deepEqual(d.결과.모델설정, { 모델: 'gpt-6.3-astra', 추론: 'high', 환경바꿈: false });
  assert.equal(d.보냄.length, 1);
  assert.match(d.보냄[0], /gpt-6.3-astra-high · 기본 모델/);
  assert.doesNotMatch(d.보냄[0], /적용/);
  // ② 명시한 --수준은 그대로 -c와 결과에
  const h = await 보내기(await 준비('높음'), { 수준: 'xhigh' });
  assert.equal(가짜.부른것().추론, 'model_reasoning_effort="xhigh"');
  assert.equal(h.결과.모델, `gpt-6.3-astra-xhigh · ${본계정}`);
  assert.equal(h.결과.수준, 'xhigh');
  // ③ 환경 모델: 이름이 다른 두 검수를 이어 보내도 둘 다 바꾼 모델로 가고, 보내기 안내·결과에 바꿈이 보이며, 도구는 환경을 지우지 않는다
  process.env.SYNK_GPT_REVIEW_MODEL = 'gpt-6-luna';
  for (const 이름 of ['바꿈-1', '바꿈-2']) {
    const s = await 보내기(await 준비(이름));
    assert.equal(가짜.부른것().모델, 'gpt-6-luna', 이름);
    assert.equal(s.결과.상태, '읽음', 이름);
    assert.equal(s.결과.모델, `gpt-6-luna-high · ${본계정}`, 이름);
    assert.deepEqual(s.결과.모델설정, { 모델: 'gpt-6-luna', 추론: 'high', 환경바꿈: true }, 이름);
    assert.match(s.보냄[0], /gpt-6-luna-high · 환경변수 SYNK_GPT_REVIEW_MODEL 적용\(기본 gpt-6.3-astra 아님/, 이름);
    assert.equal(process.env.SYNK_GPT_REVIEW_MODEL, 'gpt-6-luna', `${이름}: 한 회차 뒤에도 환경은 그대로다`);
  }
  // ④ 바꾼 모델로 부른 뒤 한도(11-14 재현: 수준 null · quota 종료) — 결과는 기본 gpt-6.3-astra-null이 아니라 실제로 부른 luna · high · 계정
  process.env.FAKE_CODEX = 'limit';
  const q = await 보내기(await 준비('바꿈-한도'));
  assert.equal(가짜.부른것().모델, 'gpt-6-luna');
  assert.equal(q.결과.상태, '막힘');
  assert.equal(q.결과.차단증거?.종류, '한도');
  assert.equal(q.결과.모델, `gpt-6-luna-high · ${본계정}`);
  assert.equal(q.결과.수준, 'high');
  assert.equal(q.결과.모델설정.환경바꿈, true);
  // 읽은 답이 있는 묶음을 다시 보내다 막히면 앞 답(기본 6.3 아스트라)과 그 모델은 그대로 두고, 실패들에는 이번에 부른 모델(luna)을 적는다
  const 다시 = await 보내기(기본, { 다시: true });
  assert.equal(다시.결과.상태, '읽음');
  assert.equal(다시.결과.모델, `gpt-6.3-astra-high · ${본계정}`);
  assert.deepEqual(다시.결과.답, d.결과.답);
  assert.equal(다시.결과.모델설정.환경바꿈, false, '남긴 답의 설정은 그 답을 낸 기본 모델 그대로');
  const 실패 = 다시.결과.실패들.at(-1);
  assert.deepEqual({ 상태: 실패.상태, 모델: 실패.모델, 수준: 실패.수준, 모델설정: 실패.모델설정 },
    { 상태: '막힘', 모델: `gpt-6-luna-high · ${본계정}`, 수준: 'high', 모델설정: { 모델: 'gpt-6-luna', 추론: 'high', 환경바꿈: true } });
  // ⑤ 로그인
  process.env.FAKE_CODEX = 'login';
  const l = await 보내기(await 준비('바꿈-로그인'));
  assert.equal(l.결과.상태, '막힘');
  assert.equal(l.결과.차단증거?.종류, '로그인');
  assert.equal(l.결과.모델, `gpt-6-luna-high · ${본계정}`);
  delete process.env.FAKE_CODEX;
  // ⑥ 이름 꼴이 아닌 환경 모델: codex를 띄우지 않고, 결과·보내는 중 표시를 하나도 쓰지 않은 채 멈춘다(앞 결과가 있으면 그대로)
  process.env.SYNK_GPT_REVIEW_MODEL = 'gpt-6-luna; rm -rf x';
  const 틀림 = await 준비('틀린모델');
  const 부름앞 = 가짜.부름수(), 기본앞 = fs.readFileSync(path.join(기본.폴더, 'GPT-A.json'));
  await assert.rejects(보내기(틀림), /SYNK_GPT_REVIEW_MODEL이 모델 이름 꼴이 아니다/);
  await assert.rejects(보내기(기본, { 다시: true }), /모델 이름 꼴이 아니다/);
  assert.equal(가짜.부름수(), 부름앞, '부르기 전에 멈춘다');
  assert.deepEqual(fs.readdirSync(틀림.폴더).filter(f => f.startsWith('GPT-')), [], '부르지 않은 모델을 결과에 남기지 않는다');
  assert.deepEqual(fs.readFileSync(path.join(기본.폴더, 'GPT-A.json')), 기본앞, '앞 결과도 건드리지 않는다');
  assert.deepEqual({ ...GPT검수 }, { 모델: 'gpt-6.3-astra', 추론: 'high' });
});

test('GPT 후속 GA1: 몫 조회 중 환경이 바뀌어도 처음 정한 설정으로 실제 가짜 CLI를 부른다', async t => {
  const { 준비하기, GPT보내기, GPT부르기 } = await tool();
  const 가짜 = 가짜코덱스(t), r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' });
  r.쓰기('a.js', 'export const a = 2;\n');
  const x = await 준비하기({ 이름: 'ga1', 폴더: r.출력, 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  process.env.SYNK_GPT_REVIEW_MODEL = 'gpt-6-luna';
  const 알림 = [];
  const [결과] = await GPT보내기(x.폴더, x.목록, { 수준: 'max',
    몫: () => { process.env.SYNK_GPT_REVIEW_MODEL = 'gpt-6.3-astra'; return null; },
    call: a => GPT부르기(a), 알리기: m => 알림.push(m) });
  assert.equal(결과.상태, '읽음');
  assert.equal(결과.호출시작, true);
  assert.deepEqual(가짜.부른것(), { 모델: 'gpt-6-luna', 추론: 'model_reasoning_effort="max"' });
  assert.deepEqual(결과.모델설정, { 모델: 'gpt-6-luna', 추론: 'max', 환경바꿈: true });
  assert.match(결과.모델, /^gpt-6-luna-max · /);
  assert.match(알림.find(m => / 보냄 · /.test(m)), /gpt-6-luna-max/);
});

test('GPT 후속 GA2: schema 쓰기 실패는 예정 설정과 미호출로 남기고 이전 성공과 실패 이력을 보존한다', async t => {
  const { 준비하기, GPT보내기, GPT부르기, GPT검수 } = await tool();
  const 가짜 = 가짜코덱스(t), r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' });
  r.쓰기('a.js', 'export const a = 2;\n');
  const 준비 = 이름 => 준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  const 첫 = await 준비('ga2-first'), 앞 = await 준비('ga2-prior');
  const 보내기 = (x, 덧 = {}) => GPT보내기(x.폴더, x.목록, { 몫: () => null, call: a => GPT부르기(a), ...덧 });
  const [성공] = await 보내기(앞), 부름앞 = 가짜.부름수();
  const 원래쓰기 = fs.writeFileSync;
  const 막기 = t.mock.method(fs, 'writeFileSync', function (file, ...args) {
    if (typeof file === 'string' && path.basename(file) === 'schema.json' && path.basename(path.dirname(file)).startsWith('synk-gpt-review-')) {
      throw Object.assign(new Error('synthetic ENOSPC writing schema.json'), { code: 'ENOSPC' });
    }
    return 원래쓰기.call(this, file, ...args);
  });
  let 실패, 보존;
  try { [실패] = await 보내기(첫); [보존] = await 보내기(앞, { 다시: true }); }
  finally { 막기.mock.restore(); }
  assert.equal(가짜.부름수(), 부름앞, 'schema 실패는 CLI를 시작하지 않는다');
  assert.equal(실패.상태, '실패');
  assert.match(실패.오류, /synthetic ENOSPC/);
  assert.equal(실패.모델, null, '예정 모델과 계정을 실제 호출 모델로 기록하지 않는다');
  assert.equal(실패.호출시작, false);
  assert.deepEqual(실패.모델설정, { ...GPT검수, 환경바꿈: false });
  assert.equal(보존.모델, 성공.모델);
  assert.deepEqual(보존.답, 성공.답);
  assert.equal(보존.실패들.at(-1).모델, null);
  assert.equal(보존.실패들.at(-1).호출시작, false);
  assert.deepEqual(보존.실패들.at(-1).모델설정, 실패.모델설정);
  assert.equal(JSON.parse(fs.readFileSync(path.join(첫.폴더, 'GPT-A.json'), 'utf8')).호출시작, false);
});

test('GPT 후속 GA3: 임시 폴더 정리 실패는 원래 실패·미호출 구분이나 성공 답을 덮지 않는다', async t => {
  const { 준비하기, GPT보내기, GPT부르기 } = await tool();
  const 가짜 = 가짜코덱스(t), r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' });
  r.쓰기('a.js', 'export const a = 2;\n');
  const 준비 = 이름 => 준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  const 첫 = await 준비('cleanup-failed'), 다음 = await 준비('cleanup-success');
  const 쓰기 = fs.writeFileSync, 정리 = fs.rmSync, 남은폴더 = [], 알림 = [];
  let 스키마실패 = true;
  const mw = t.mock.method(fs, 'writeFileSync', function (file, ...args) {
    if (typeof file === 'string' && path.basename(file) === 'schema.json' && path.basename(path.dirname(file)).startsWith('synk-gpt-review-')) {
      남은폴더.push(path.dirname(file));
      if (스키마실패) throw Object.assign(new Error('synthetic schema ENOSPC'), { code: 'ENOSPC' });
    }
    return 쓰기.call(this, file, ...args);
  });
  const mr = t.mock.method(fs, 'rmSync', function (file, ...args) {
    if (남은폴더.includes(file)) throw Object.assign(new Error('synthetic cleanup EBUSY'), { code: 'EBUSY' });
    return 정리.call(this, file, ...args);
  });
  const ml = t.mock.method(console, 'error', (...args) => 알림.push(args.join(' ')));
  try {
    const 보내기 = x => GPT보내기(x.폴더, x.목록, { 몫: () => null, call: a => GPT부르기(a) });
    const [실패] = await 보내기(첫);
    assert.equal(실패.상태, '실패');
    assert.match(실패.오류, /synthetic schema ENOSPC/);
    assert.equal(실패.호출시작, false);
    assert.equal(실패.모델, null);
    assert.equal(가짜.부름수(), 0);
    스키마실패 = false;
    const [성공] = await 보내기(다음);
    assert.equal(성공.상태, '읽음');
    assert.equal(성공.호출시작, true);
    assert.match(성공.모델, /^gpt-6.3-astra-high · /);
    assert.equal(가짜.부름수(), 1);
    assert.deepEqual(알림, Array(2).fill('GPT 검수 임시 폴더 정리 실패 (EBUSY)'));
    assert.ok(남은폴더.every(dir => !알림.join('\n').includes(dir)), '진단에는 임시 경로·입력 본문을 넣지 않는다');
  } finally {
    mw.mock.restore(); mr.mock.restore(); ml.mock.restore();
    for (const dir of 남은폴더) 정리(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('GPT 후속 GA3: 기본 모델과 같은 환경값은 적용 사실만 알리고 기본과 다르다고 쓰지 않는다', async t => {
  const { GPT검수, GPT검수설정, GPT설정글 } = await tool();
  가짜코덱스(t);
  process.env.SYNK_GPT_REVIEW_MODEL = GPT검수.모델;
  const 글 = GPT설정글(GPT검수설정());
  assert.match(글, /환경변수 SYNK_GPT_REVIEW_MODEL 적용/);
  assert.match(글, /지울 때까지 GPT 검수마다/);
  assert.doesNotMatch(글, /아님/);
  process.env.SYNK_GPT_REVIEW_MODEL = 'gpt-6-luna';
  assert.match(GPT설정글(GPT검수설정()), /기본 gpt-6.3-astra 아님/);
});

test('GPT 후속 GA2: 프로세스 시작 실패·계정 없음·사전 한도는 미호출이며 CLI의 로그인 실패와 구분한다', async t => {
  const { 준비하기, GPT보내기, GPT부르기, 답꼴 } = await tool();
  const 가짜 = 가짜코덱스(t), r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' });
  r.쓰기('a.js', 'export const a = 2;\n');
  const 준비 = 이름 => 준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  const exe = process.env.CODEX_BIN;
  process.env.CODEX_BIN = path.join(가짜.뿌리, 'missing-cli.exe');
  const x = await 준비('ga2-spawn');
  const [실패] = await GPT보내기(x.폴더, x.목록, { 몫: () => null, call: a => GPT부르기(a) });
  assert.equal(실패.상태, '실패');
  assert.equal(실패.호출시작, false);
  assert.equal(실패.모델, null);
  assert.equal(가짜.부름수(), 0);
  await assert.rejects(GPT부르기({ prompt: 'x', schema: 답꼴, 계정: null }), e => e.invocationStarted === false && !('selectedModel' in e));
  const q = await 준비('ga2-quota');
  const [한도] = await GPT보내기(q.폴더, q.목록, { 몫: () => ({ 주간: 0 }), call: () => assert.fail('한도가 없으면 호출하지 않는다') });
  assert.equal(한도.상태, '막힘');
  assert.equal(한도.호출시작, false);
  assert.equal(한도.모델, null);
  process.env.CODEX_BIN = exe;
  process.env.FAKE_CODEX = 'login';
  const l = await 준비('ga2-login');
  const [로그인] = await GPT보내기(l.폴더, l.목록, { 몫: () => null, call: a => GPT부르기(a) });
  assert.equal(로그인.상태, '막힘');
  assert.equal(로그인.호출시작, true, 'CLI는 시작됐지만 원격 모델 응답은 아니다');
  assert.match(로그인.모델, /^gpt-6.3-astra-high · /);
  assert.equal(가짜.부름수(), 1);
});

test('GPT 시간 초과: 기본 모델이 같은 묶음에서 시간 초과로 두 번 끝나면 모델은 그대로 두고 묶음을 나누라고 알린다 — 다른 실패 · 환경 모델 회차는 세지 않는다', async t => {
  const { 준비하기, GPT보내기, GPT부르기, GPT시간초과횟수 } = await tool();
  const 가짜 = 가짜코덱스(t);
  const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' });
  r.쓰기('a.js', 'export const a = 2;\n');
  const 준비 = 이름 => 준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  assert.equal(GPT시간초과횟수, 2);
  // 가짜 call: 받은 설정을 적고, 정한 대로 GPT부르기와 같은 꼴의 오류를 던지거나 끝까지 읽은 답을 낸다
  const 부름들 = [];
  const call = 할일 => async a => {
    부름들.push({ model: a.model, 설정: a.설정 });
    const 모델글 = `${a.설정.모델}-${a.설정.추론} · 가짜`;
    const 오류 = 할일(a);
    if (오류) { const e = new Error(오류); e.selectedModel = 모델글; throw e; }
    const 표식 = (/자료 끝 표식: (\S+)\s*$/.exec(a.prompt) || [])[1];
    const seen = [...a.prompt.matchAll(/^### \[([^\]]+)\]/gm)].map(m => m[1]);
    return { text: JSON.stringify({ findings: [], seen, coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] }, endMarker: 표식 }), selectedModel: 모델글, ...공식배너덧(a) };
  };
  const 시간초과 = () => 'codex exec 시간 초과(45분)';
  const 나눔 = /시간 초과로 2번 끝났다 — 같은 묶음을 또 보내지 말고 준비 --크기를 줄여 묶음을 나눈 뒤 다시 보낸다/;
  const 보내기 = async (x, 할일, 덧 = {}) => {
    const 알림 = [];
    await GPT보내기(x.폴더, x.목록, { 수준: null, call: call(할일), 몫: () => null, 알리기: m => 알림.push(m), ...덧 });
    return { 알림, 결과: JSON.parse(fs.readFileSync(path.join(x.폴더, 'GPT-A.json'), 'utf8')) };
  };

  // ① 한 번째 시간 초과: 기본 6.2 sol · max로 불렀고 1로 쌓인다, 아직 나누라는 안내 없음
  const 묶 = await 준비('초과');
  const 첫 = await 보내기(묶, 시간초과);
  assert.equal(부름들.at(-1).model, 'gpt-6.3-astra');
  assert.deepEqual(부름들.at(-1).설정, { 모델: 'gpt-6.3-astra', 추론: 'high', 환경바꿈: false });
  assert.equal(첫.결과.상태, '실패');
  assert.equal(첫.결과.기본시간초과, 1);
  assert.equal(첫.알림.some(m => 나눔.test(m)), false, '한 번째 시간 초과에는 나누라고 하지 않는다');
  // 실패 결과는 사람이 고를 때만 다시 보낸다 — 고르지 않으면 부르지 않는다
  const 앞수 = 부름들.length;
  await 보내기(묶, 시간초과);
  assert.equal(부름들.length, 앞수, '실패한 묶음을 저절로 다시 부르지 않는다');
  // ② 두 번째 시간 초과(--묶음 A): 모델은 그대로 기본, 2로 쌓이고 묶음을 나누라고 알린다
  const 둘 = await 보내기(묶, 시간초과, { 고른: ['A'] });
  assert.equal(부름들.at(-1).model, 'gpt-6.3-astra');
  assert.equal(둘.결과.기본시간초과, 2);
  assert.ok(둘.알림.some(m => 나눔.test(m)), 둘.알림.join('\n'));
  // ③ 다음 보내기도 기본 모델이고, 쓸 만한 답이 오면 횟수는 0으로
  const 셋 = await 보내기(묶, () => null, { 고른: ['A'] });
  assert.equal(부름들.at(-1).model, 'gpt-6.3-astra');
  assert.equal(셋.결과.상태, '읽음');
  assert.equal(셋.결과.모델, 'gpt-6.3-astra-high · 가짜');
  assert.equal(셋.결과.모델설정.모델, 'gpt-6.3-astra');
  assert.equal(셋.결과.기본시간초과, 0);
  // ④ 시간 초과가 아닌 실패는 세지 않는다
  const 묶3 = await 준비('다른실패');
  await 보내기(묶3, () => 'codex exec 실패(종료 1) — boom');
  const 다른 = await 보내기(묶3, () => 'codex exec 실패(종료 1) — boom', { 고른: ['A'] });
  assert.equal(다른.결과.기본시간초과, 0);
  // ⑤ 환경변수로 모델을 정한 회차는 세지 않고 나누라고도 하지 않는다
  process.env.SYNK_GPT_REVIEW_MODEL = 'gpt-6-luna';
  const 묶4 = await 준비('환경');
  await 보내기(묶4, 시간초과);
  const 환경둘 = await 보내기(묶4, 시간초과, { 고른: ['A'] });
  assert.equal(환경둘.결과.기본시간초과, 0);
  assert.equal(환경둘.알림.some(m => 나눔.test(m)), false);
  await 보내기(묶4, () => null, { 고른: ['A'] });
  assert.equal(부름들.at(-1).model, 'gpt-6-luna');
  delete process.env.SYNK_GPT_REVIEW_MODEL;
  // ⑥ 읽은 답이 있는 묶음을 --다시로 보내다 시간 초과면 앞 답은 그대로, 실패들에 이번 설정이 남고 횟수가 쌓인다
  const 묶5 = await 준비('읽은뒤');
  await 보내기(묶5, () => null);
  const 다시1 = await 보내기(묶5, 시간초과, { 다시: true });
  assert.equal(다시1.결과.상태, '읽음');
  assert.equal(다시1.결과.기본시간초과, 1);
  assert.equal(다시1.결과.실패들.at(-1).모델설정.모델, 'gpt-6.3-astra');
  const 다시2 = await 보내기(묶5, 시간초과, { 다시: true });
  assert.equal(다시2.결과.기본시간초과, 2);
  assert.ok(다시2.알림.some(m => 나눔.test(m)), 다시2.알림.join('\n'));
  // ⑦ GPT부르기는 받은 설정으로 -m · 추론을 넘기고(모델 · 추론 모두 기본 6.2 sol · max와 다른 값으로), 꼴이 틀린 설정은 codex를 띄우지 않고 멈춘다
  const 바꿈 = await GPT부르기({ prompt: 'x\n자료 끝 표식: END_X\n', schema: { type: 'object' }, timeoutMs: 60_000, 설정: { 모델: 'gpt-6-luna', 추론: 'xhigh', 환경바꿈: false } });
  assert.deepEqual(가짜.부른것(), { 모델: 'gpt-6-luna', 추론: 'model_reasoning_effort="xhigh"' });
  assert.equal(바꿈.selectedModel, 'gpt-6-luna-xhigh · 본 계정(~/.codex)');
  const 부름앞 = 가짜.부름수();
  await assert.rejects(GPT부르기({ prompt: 'x', schema: { type: 'object' }, timeoutMs: 60_000, 설정: { 모델: 'gpt-6.2-sol; rm -rf x', 추론: 'max' } }), /모델·추론 꼴이 아니다/);
  await assert.rejects(GPT부르기({ prompt: 'x', schema: { type: 'object' }, timeoutMs: 60_000, 설정: { 모델: 'gpt-6-luna', 추론: 'huge' } }), /모델·추론 꼴이 아니다/);
  assert.equal(가짜.부름수(), 부름앞, '꼴이 틀리면 부르지 않는다');
});

test('GPT 명령(11-14 후속): 계정·보내기·완료 안내에 이번 모델·추론과 환경변수 바꿈이 보이고(이름이 다른 두 검수 연속), 이름 꼴이 아닌 환경 모델은 계정도 읽지 않고 종료 2', async t => {
  const { 준비하기 } = await tool();
  const 가짜 = 가짜코덱스(t);
  const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' });
  r.쓰기('a.js', 'export const a = 2;\n');
  const 준비 = 이름 => 준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  // 명령 그대로(node tools/검수묶음.mjs GPT <폴더>) — 계정·몫은 가짜 app-server, 검수는 가짜 exec
  const GPT명령 = x => {
    const p = spawnSync(process.execPath, [path.join(root, 'tools/검수묶음.mjs'), 'GPT', x.폴더], { encoding: 'utf8', env: { ...process.env }, timeout: 120_000, windowsHide: true });
    const 파일 = path.join(x.폴더, 'GPT-A.json');
    return { 종료: p.status, 출력: p.stdout || '', 알림: p.stderr || '', 결과: fs.existsSync(파일) ? JSON.parse(fs.readFileSync(파일, 'utf8')) : null };
  };
  const 줄 = (글, 식) => 글.split(/\r?\n/).find(l => 식.test(l)) || '';
  const 세안내 = s => [줄(s.알림, /GPT 계정: /), 줄(s.알림, / 보냄 · /), 줄(s.출력, /^GPT A /)];
  // 기본: 세 안내 모두 「기본 모델」
  const 기본 = GPT명령(await 준비('명령-기본'));
  assert.equal(기본.종료, 0, 기본.알림);
  assert.match(줄(기본.알림, /GPT 계정: /), /→ 본 계정\(~\/\.codex\)/);
  for (const l of 세안내(기본)) { assert.match(l, /gpt-6.3-astra-high · 기본 모델/, l); assert.doesNotMatch(l, /적용/, l); }
  assert.equal(기본.결과.모델, 'gpt-6.3-astra-high · 본 계정(~/.codex)');
  // 기본값과 같은 명시적 환경 모델도 계정·보내기·완료 안내에서 적용 사실을 유지한다.
  process.env.SYNK_GPT_REVIEW_MODEL = 'gpt-6.3-astra';
  const 같은환경 = GPT명령(await 준비('명령-같은환경'));
  assert.equal(같은환경.종료, 0, 같은환경.알림);
  for (const l of 세안내(같은환경)) { assert.match(l, /환경변수 SYNK_GPT_REVIEW_MODEL 적용\(기본 모델과 같음/); assert.doesNotMatch(l, /아님/); }
  assert.equal(같은환경.결과.호출시작, true);
  // 환경 모델: 이름이 다른 두 검수를 이어 돌려도 둘 다 계정·보내기·완료 안내에 바꾼 모델과 환경변수가 보인다
  process.env.SYNK_GPT_REVIEW_MODEL = 'gpt-6-luna';
  for (const 이름 of ['명령-바꿈-1', '명령-바꿈-2']) {
    const s = GPT명령(await 준비(이름));
    assert.equal(s.종료, 0, s.알림);
    for (const l of 세안내(s)) assert.match(l, /gpt-6-luna-high · 환경변수 SYNK_GPT_REVIEW_MODEL 적용/, `${이름}: ${l}`);
    assert.equal(가짜.부른것().모델, 'gpt-6-luna', 이름);
    assert.equal(s.결과.모델, 'gpt-6-luna-high · 본 계정(~/.codex)', 이름);
    assert.deepEqual(s.결과.모델설정, { 모델: 'gpt-6-luna', 추론: 'high', 환경바꿈: true }, 이름);
  }
  // 이름 꼴이 아니면 계정 읽기(app-server)도 codex exec도 띄우지 않고 종료 2 — 결과를 쓰지 않는다
  process.env.SYNK_GPT_REVIEW_MODEL = 'gpt-6-luna; rm -rf x';
  const 틀림 = await 준비('명령-틀림'), 부름앞 = 가짜.부름수();
  const e = GPT명령(틀림);
  assert.equal(e.종료, 2, e.알림);
  assert.match(e.알림, /SYNK_GPT_REVIEW_MODEL이 모델 이름 꼴이 아니다/);
  assert.equal(가짜.부름수(), 부름앞, '계정도 읽지 않는다');
  assert.equal(e.결과, null);
});

test('GPT 계정 고르기(11-18 — 90% 문턱 없음): Pro이고 주간 · 5시간 몫이 100%에 닿지 않은 계정 가운데 주간을 가장 덜 쓴 것, 없으면 null', async () => {
  const { GPT계정가리기 } = await tool();
  const 계정 = (이름, 요금제, 주간사용, 다섯시간사용 = null) => ({ 이름, home: 이름, 요금제, 주간사용, 다섯시간사용 });
  // 11-18 실제 값: bake1 plus 100% · bake2 pro 92% · bake3 pro 100% — 92%인 bake2를 고른다(10% 남았다고 멈추지 않는다)
  assert.equal(GPT계정가리기([계정('bake1', 'plus', 100), 계정('bake2', 'pro', 92), 계정('bake3', 'pro', 100)]).이름, 'bake2', '92%인 Pro 계정을 고른다');
  assert.equal(GPT계정가리기([계정(null, 'pro', 99.5), 계정('bake1', 'plus', 0)]).이름, null, '99.5%여도 몫이 남았으면 쓴다(본 계정 이름은 null) · plus는 안 쓴다');
  assert.equal(GPT계정가리기([계정(null, 'pro', 30), 계정('bake3', 'pro', 50)]).이름, null, '덜 쓴 계정부터');
  assert.equal(GPT계정가리기([계정(null, 'pro', 100), 계정('bake3', 'pro', null)]), null, '다 쓴 계정과 못 읽은 계정은 고르지 않는다');
  assert.equal(GPT계정가리기([계정(null, 'pro', 40, 100), 계정('bake2', 'pro', 95, 10)]).이름, 'bake2', '5시간 몫이 다 찬 계정은 넘긴다');
});

test('보내는 중 표시·지적표 잠금: 답을 기다리는 묶음은 관문을 막고, 주인 없는 표시·잠금은 걷는다, GPT 0건이어도 GPT지적표.md', async t => {
  const { 준비하기, GPT보내기, 결과들읽기, 묶음상태들, 집계하기, 지적표읽기, 지적표고치기 } = await tool();
  const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' });
  r.쓰기('a.js', 'export const a = 2;\n');
  const { 폴더, 목록 } = await 준비하기({ 이름: '표시', 폴더: r.출력, 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  const 묶음 = 목록.묶음[0].이름;
  let 도중 = null;
  await GPT보내기(폴더, 목록, { 몫: () => null, call: async a => { 도중 = 묶음상태들(폴더, 목록, 'GPT')[0].상태; return 답하기([])(a); } });
  assert.equal(도중, '보내는 중', '답을 기다리는 동안');
  assert.equal(묶음상태들(폴더, 목록, 'GPT')[0].상태, '읽음');
  assert.ok(fs.existsSync(path.join(폴더, 'GPT지적표.md')), 'GPT가 0건이어도 fable.md가 가리키는 파일이 있다');
  // 살아 있는 프로세스의 표시는 관문을 막고, 죽은 프로세스의 표시는 없는 셈
  const 표시 = path.join(폴더, `GPT-${묶음}.보내는중.json`);
  fs.writeFileSync(표시, JSON.stringify({ 묶음, pid: process.pid, 보낸때: new Date().toISOString() }));
  const 아르곤읽음 = [{ 묶음, 상태: '읽음', 입력sha256: 목록.묶음[0].sha256 }];
  let s = 집계하기(목록, 아르곤읽음, 지적표읽기(폴더), 결과들읽기(폴더, 목록, 'GPT'));
  assert.equal(s.배포조건충족, false);
  assert.ok(s.조건.some(x => new RegExp(`GPT ${묶음} 묶음을 보내는 중`).test(x)), s.조건.join(' / '));
  fs.writeFileSync(표시, JSON.stringify({ 묶음, pid: 2 ** 22 + 12345, 보낸때: new Date().toISOString() }));
  assert.equal(결과들읽기(폴더, 목록, 'GPT')[0].상태, '읽음');
  // 남은 잠금은 저절로 걷지 않고(걷기 경합), 한계가 지나면 주인과 함께 알린다 — 주인이 죽었으면 그렇다고
  const 잠금 = path.join(폴더, '지적표.lock');
  fs.writeFileSync(잠금, `${2 ** 22 + 12345}-옛표`);
  assert.throws(() => 지적표고치기(폴더, () => assert.fail('잠금을 못 얻었으면 고치지 않는다'), { 한계: 300 }), /잠금을 0초 동안 얻지 못했다.*이미 없다/);
  fs.writeFileSync(잠금, `${process.ppid}-살아있는표`);
  assert.throws(() => 지적표고치기(폴더, () => 0, { 한계: 300 }), e => /얻지 못했다/.test(e.message) && !/이미 없다/.test(e.message));
  fs.rmSync(잠금);
  assert.equal(지적표고치기(폴더, 표 => { 표.메모 = '고침'; return 7; }), 7);
  assert.equal(지적표읽기(폴더).메모, '고침');
  assert.ok(!fs.existsSync(잠금), '고친 뒤 잠금을 푼다');
});

test('2차 검수 고침: 표시는 결과·지적표를 다 쓴 뒤 지우고, 살아 있는 남의 표시 묶음은 겹쳐 보내지 않고, 보내는 중이면 앞 막힘과 상관없이 미충족, 낡은 잠금 걷기는 한쪽만', async t => {
  const { 준비하기, GPT보내기, 결과들읽기, 집계하기, 지적표읽기, 풀기 } = await tool();
  const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' });
  r.쓰기('a.js', 'export const a = 2;\n');
  const { 폴더, 목록 } = await 준비하기({ 이름: '고침', 폴더: r.출력, 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  const 묶음 = 목록.묶음[0].이름, 표시 = path.join(폴더, `GPT-${묶음}.보내는중.json`);
  // GA2: 답을 받은 뒤 몫을 다시 읽는 동안에도(결과·지적표를 쓰기 전) 표시가 남아 있다
  let 뒤몫때표시 = null, 몫부름 = 0;
  await GPT보내기(폴더, 목록, { 몫: () => { if (++몫부름 === 2) 뒤몫때표시 = fs.existsSync(표시); return null; }, call: 답하기([지적하나('a.js:1')]) });
  assert.equal(뒤몫때표시, true);
  assert.ok(!fs.existsSync(표시), '다 쓴 뒤에는 지운다');
  assert.equal(지적표읽기(폴더).지적.length, 1);
  // GA3: 살아 있는 다른 프로세스(부모)의 표시가 있으면 그 묶음은 보내지 않고 남의 표시도 지우지 않는다
  fs.writeFileSync(표시, JSON.stringify({ 묶음, pid: process.ppid, 표: '남', 보낸때: '2026-10-22T00:00:00Z' }));
  await GPT보내기(폴더, 목록, { 다시: true, 몫: () => null, call: async () => assert.fail('남이 보내는 묶음을 겹쳐 보내지 않는다') });
  assert.equal(JSON.parse(fs.readFileSync(표시, 'utf8')).표, '남');
  // GA4: 한 묶음이 보내는 중이면 다른 묶음의 앞 막힘 결과가 있어도 미충족
  const 둘 = { ...목록, 묶음: [...목록.묶음, { ...목록.묶음[0], 이름: 'Q' }] };
  const G = [...결과들읽기(폴더, 둘, 'GPT'), { 묶음: 'Q', 상태: '막힘', 입력sha256: 목록.묶음[0].sha256 }];
  const 아르곤 = 둘.묶음.map(b => ({ 묶음: b.이름, 상태: '읽음', 입력sha256: b.sha256 }));
  const s = 집계하기(둘, 아르곤, { 지적: [] }, G);
  assert.equal(s.배포조건충족, false);
  assert.ok(s.조건.some(x => new RegExp(`GPT ${묶음} 묶음을 보내는 중`).test(x)), s.조건.join(' / '));
  fs.rmSync(표시);
  // 주인이 죽은 표시는 잠금 안에서 덮어 잡고 보낸다
  fs.writeFileSync(표시, JSON.stringify({ 묶음, pid: 2 ** 22 + 12345, 표: '죽은', 보낸때: '2026-10-22T00:00:00Z' }));
  let 보냄 = 0;
  await GPT보내기(폴더, 목록, { 다시: true, 몫: () => null, call: async a => { 보냄++; return 답하기([])(a); } });
  assert.equal(보냄, 1);
  assert.ok(!fs.existsSync(표시), '덮어 잡은 표시도 끝나면 지운다');
  // 풀기는 제 표가 든 잠금만
  const 잠금 = path.join(폴더, '시험.lock');
  fs.writeFileSync(잠금, '새로-잡은-표');
  풀기(잠금, '내-표');
  assert.equal(fs.readFileSync(잠금, 'utf8'), '새로-잡은-표', '남이 잡은 잠금은 풀지 않는다');
});

// ── 다시 검수(2026-10-24 다섯 가지 ②·⑤): 고친 diff와 그 지적만, 사슬은 해시로 처음 검수까지 ──
const 다시답하기 = (지적 = [], 풀림 = {}) => async a => {
  const { prompt } = a;
  const 표식 = /자료 끝 표식: (\S+)\s*$/.exec(prompt)[1];
  const seen = [...prompt.matchAll(/^### \[([^\]]+)\]/gm)].map(m => m[1]);
  const 대상 = [...prompt.matchAll(/^- \[(Q\d+)\]/gm)].map(m => m[1]);
  return { text: JSON.stringify({ findings: 지적, targets: 대상.map(id => ({ id, resolved: 풀림[id] ?? true, note: '고친 diff에서 확인' })), seen,
    coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] }, endMarker: 표식 }), ...공식배너덧(a) };
};

test('추가 검수자의 유효한 재확인도 집계하되 필수 검수와 입력 대조는 유지한다', async t => {
  const api = await tool(), r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const first = await api.준비하기({ 이름:'extra-first', 폴더:path.join(r.뿌리,'first'), 저장소:r.저장소, 종류:'백엔드', 작성자:'GPT', 바탕:r.바탕, 정책판: 10 });
  await api.GPT보내기(first.폴더,first.목록,{call:답하기(),몫:몫충분});
  const send = async (p,who,answer) => api.검수받기(p.폴더,who,'A',(await answer({prompt:fs.readFileSync(path.join(p.폴더,'묶음-A.txt'),'utf8')})).text);
  await send(first,'Claude',답하기()); await api.아르곤보내기(first.폴더,first.목록,{call:답하기([지적하나('a.js:1')]),몫:몫충분});
  api.지적표고치기(first.폴더,s=>api.처리하기(s,['A1=반영']));r.쓰기('a.js','a=3\n');
  const final=await api.다시하기({이름:'extra-final',폴더:path.join(r.뿌리,'final'),앞:first.폴더,끝판:true});
  await api.GPT보내기(final.폴더,final.목록,{call:다시답하기(),몫:몫충분});await send(final,'Claude',다시답하기());
  assert.equal(api.검수확인(final.폴더).통과,false,'원래 추가 검수자의 응답 없이 통과하지 않는다');
  await send(final,'아르곤',다시답하기([], {Q1:false}));assert.equal(api.검수확인(final.폴더).통과,false,'미해결 답도 막는다');
  await send(final,'아르곤',다시답하기());assert.equal(api.검수확인(final.폴더).통과,true,'같은 입력에 대한 실제 추가 검수자의 재확인으로 해결');
  const file=path.join(final.폴더,'아르곤-A.json'),valid=fs.readFileSync(file);const bad=JSON.parse(valid);bad.입력sha256='0'.repeat(64);fs.writeFileSync(file,JSON.stringify(bad));
  assert.equal(api.검수확인(final.폴더).통과,false,'다른 입력의 답은 인정하지 않는다');fs.writeFileSync(file,valid);
  const required=path.join(final.폴더,'GPT-A.json');fs.renameSync(required,required+'.preserved');
  assert.equal(api.검수확인(final.폴더).통과,false,'아르곤의 답으로 필수 GPT 검수를 대신하지 않는다');
});

test('다시(백엔드): 고친 diff와 그 지적만 GPT가 다시 보고, 해시로 이어진 사슬이면 끝 후보로 통과', async t => {
  const api = await tool(), r = 임시저장소(t, { 'src/a.js': 'export const a = 1;\n', 'src/b.js': 'export const b = 1;\n' });
  r.쓰기('src/a.js', 'export const a = 2;\n'); r.쓰기('src/b.js', 'export const b = 2;\n');
  const 처음 = await api.준비하기({ 이름: 'first', 폴더: path.join(r.뿌리, 'first'), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  assert.ok(fs.readdirSync(path.join(처음.폴더, '내용')).length >= 2, '검수한 판의 바이트를 해시 이름으로 보관한다');
  await api.GPT보내기(처음.폴더, 처음.목록, { call: 답하기([{ ...지적하나('src/a.js:1'), quote: 'a = 2' }]), 몫: 몫충분 });
  await assert.rejects(api.다시하기({ 이름: 'early', 폴더: path.join(r.뿌리, 'early'), 앞: 처음.폴더 }), /아직 끝나지 않았다.*GA1 P1 미해결/, '처리하지 않은 P0·P1이 있으면 만들지 않는다');
  api.지적표고치기(처음.폴더, 표 => api.처리하기(표, ['GA1=반영']));
  r.쓰기('src/a.js', 'export const a = 3;\n');
  assert.match(api.검수확인(처음.폴더).사유.join(' / '), /검수 뒤 파일 변경: src\/a\.js.*다시 <새 이름> --앞 first/);
  const 다시 = await api.다시하기({ 이름: 'again', 폴더: path.join(r.뿌리, 'again'), 앞: 처음.폴더 });
  assert.deepEqual(다시.목록.검수자들, ['GPT']);
  assert.deepEqual(다시.목록.대상.map(x => `${x.아이디}=${x.고리}:${x.번호}`), ['Q1=first:GA1']);
  assert.deepEqual(다시.목록.바뀐경로, { 소스: ['src/a.js'], 후보: [] });
  const 글 = fs.readFileSync(path.join(다시.폴더, '묶음-A.txt'), 'utf8');
  assert.match(글, /-export const a = 2;\n\+export const a = 3;/, '앞 고리가 검수한 판 → 지금 판');
  assert.match(글, /\[Q1\] GPT GA1/);
  assert.doesNotMatch(글, /b = 2/, '앞 검수 뒤 안 바뀐 파일은 싣지 않는다');
  const p = 다시.목록.증명;
  assert.equal(p.앞.후보해시.length, 64); assert.equal(p.새후보해시.length, 64); assert.equal(p.자료해시.length, 64);
  assert.deepEqual(p.항목, [다시.목록.묶음[0].sha256]); assert.match(다시.목록.묶음[0].표식, /^END_OF_REVIEW_A_/);
  assert.match(api.검수확인(다시.폴더).사유.join(' / '), /again: 다시 검수 GPT 미완료/);
  await api.GPT보내기(다시.폴더, 다시.목록, { call: 다시답하기(), 몫: 몫충분 });
  const ok = api.검수확인(다시.폴더);
  assert.deepEqual(ok.사유, []);
  assert.deepEqual(ok.증명.사슬, ['first', 'again']);
  assert.equal(ok.증명.최종파일.find(f => f.경로 === 'src/a.js').sha256, crypto.createHash('sha256').update('export const a = 3;\n').digest('hex'));
  assert.equal(ok.다시[0].대상[0].풀림, true);
  execFileSync(process.execPath, [path.join(root, 'tools/검수묶음.mjs'), '집계', 다시.폴더], { encoding: 'utf8' });
  const 보고 = fs.readFileSync(path.join(다시.폴더, '보고.md'), 'utf8');
  assert.match(보고, /다시 검수: 앞 「first」 · 다시 볼 지적 1건 · 다시 검수자 GPT · 바뀐 파일 1개 · 사슬 first → again/);
  assert.match(보고, /Q1 GPT GA1 P1 → 풀림\(GPT\)/); assert.match(보고, /배포 조건\(재현되는 P0·P1 0건\): 충족/);
  // 끝 후보 뒤에 또 바뀌면 막는다(CRLF는 같은 판)
  r.쓰기('src/a.js', 'export const a = 4;\n');
  assert.match(api.검수확인(다시.폴더).사유.join(' / '), /검수 뒤 파일 변경: src\/a\.js.*--앞 again/);
  r.쓰기('src/a.js', 'export const a = 3;\r\n');
  assert.deepEqual(api.검수확인(다시.폴더).사유, []);
});

test('다시: 끝까지 안 읽힘·targets 빠짐·새 P0·P1·안 풀림·해시 끊김·diff 바뀜은 막고, 안 풀린 지적은 다음 다시 검수가 잇는다', async t => {
  const api = await tool(), r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const x = await api.준비하기({ 이름: 'x', 폴더: path.join(r.뿌리, 'x'), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  await api.GPT보내기(x.폴더, x.목록, { call: 답하기([지적하나('a.js:1')]), 몫: 몫충분 });
  api.지적표고치기(x.폴더, 표 => api.처리하기(표, ['GA1=반영']));
  r.쓰기('a.js', 'a=3\n');
  const y = await api.다시하기({ 이름: 'y', 폴더: path.join(r.뿌리, 'y'), 앞: x.폴더 });
  const 고친답 = 바꿈 => async a => ({ text: JSON.stringify({ ...JSON.parse((await 다시답하기()(a)).text), ...바꿈 }) });
  await api.GPT보내기(y.폴더, y.목록, { call: 고친답({ endMarker: 'truncated' }), 몫: 몫충분 });
  assert.match(api.검수확인(y.폴더).사유.join(' / '), /y: 다시 검수 GPT 미완료/, '끝까지 읽히지 않은 답은 다시 검수로 치지 않는다');
  await api.GPT보내기(y.폴더, y.목록, { call: 고친답({ targets: [] }), 몫: 몫충분, 다시: true });
  assert.match(api.검수확인(y.폴더).사유.join(' / '), /targets가 다시 볼 지적 집합과 다르다/);
  // 새 P1은 처리해야 하고, 재현 안 됨이면 닫힌다
  await api.GPT보내기(y.폴더, y.목록, { call: 다시답하기([{ ...지적하나('a.js:1'), quote: 'a=3', problem: '새로 생긴 문제' }]), 몫: 몫충분, 다시: true });
  assert.match(api.검수확인(y.폴더).사유.join(' / '), /y: GA1 P1 미해결/);
  api.지적표고치기(y.폴더, 표 => api.처리하기(표, ['GA1=재현안됨:a=3을 부르는 곳이 없다']));
  assert.deepEqual(api.검수확인(y.폴더).사유, []);
  // 안 풀렸다고 답하면 그 지적이 이 고리의 지적으로 다시 올라오고, 반영하면 또 다시 검수받는다
  await api.GPT보내기(y.폴더, y.목록, { call: 다시답하기([], { Q1: false }), 몫: 몫충분, 다시: true });
  const 올림 = api.지적표읽기(y.폴더).지적.find(x => /다시 검수에서 풀리지 않았다\(앞 x GA1\)/.test(x.문제));
  assert.ok(올림, '안 풀린 지적이 다시 올라온다');
  assert.match(api.검수확인(y.폴더).사유.join(' / '), new RegExp(`y: ${올림.번호} P1 미해결`));
  api.지적표고치기(y.폴더, 표 => api.처리하기(표, [`${올림.번호}=반영`]));
  assert.match(api.검수확인(y.폴더).사유.join(' / '), /y: GA1 P1 미해결 — 반영: 고친 diff를 다시 검수받는다: node tools\/검수묶음\.mjs 다시 <새 이름> --앞 y/);
  r.쓰기('a.js', 'a=4\n');
  const z = await api.다시하기({ 이름: 'z', 폴더: path.join(r.뿌리, 'z'), 앞: y.폴더 });
  assert.deepEqual(z.목록.대상.map(t => `${t.고리}:${t.번호}`), [`y:${올림.번호}`]);
  assert.match(fs.readFileSync(path.join(z.폴더, '묶음-A.txt'), 'utf8'), /-a=3\n\+a=4/, '앞 고리(y)가 검수한 판에서 지금 판으로');
  assert.match(z.목록.경고, /두 회차 연달아 P0·P1/);
  await api.GPT보내기(z.폴더, z.목록, { call: 다시답하기(), 몫: 몫충분 });
  const 끝 = api.검수확인(z.폴더);
  assert.deepEqual(끝.사유, []); assert.deepEqual(끝.증명.사슬, ['x', 'y', 'z']);
  // 해시 끊김: 다른 판을 검수한 묶음을 앞으로 대면 잇지 않는다
  const 남 = await api.준비하기({ 이름: 'other', 폴더: path.join(r.뿌리, 'other'), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  await api.GPT보내기(남.폴더, 남.목록, { call: 답하기(), 몫: 몫충분 });
  const zj = path.join(z.폴더, '묶음.json'), zm = JSON.parse(fs.readFileSync(zj, 'utf8'));
  fs.writeFileSync(zj, JSON.stringify({ ...zm, 앞: { 이름: 'other', 폴더: 남.폴더 } }));
  assert.match(api.검수확인(z.폴더).사유.join(' / '), /z: 앞 other의 검수한 후보와 해시로 이어지지 않는다/);
  fs.writeFileSync(zj, JSON.stringify({ ...zm, 대상: [] }));
  assert.match(api.검수확인(z.폴더).사유.join(' / '), /다시 볼 지적·다시 검수자가 준비 뒤 바뀌었다/);
  const { 갈래, ...처음처럼 } = zm;
  fs.writeFileSync(zj, JSON.stringify(처음처럼));
  assert.match(api.검수확인(z.폴더).사유.join(' / '), /묶음 갈래와 증명이 맞지 않는다/, '증명 밖 갈래만 지워 처음 검수처럼 읽히지 않는다(GPT 2차 검수 GB1)');
  fs.writeFileSync(zj, JSON.stringify(zm));
  const 묶음글 = fs.readFileSync(path.join(z.폴더, '묶음-A.txt'), 'utf8');
  assert.ok(묶음글.includes(`앞 후보 ${zm.증명.앞.후보해시} → 지금 후보 ${zm.증명.새후보해시}`), '검수자가 읽은 글이 사슬 해시를 말한다');
  fs.appendFileSync(path.join(z.폴더, 'diff.patch'), '덧붙임');
  assert.match(api.검수확인(z.폴더).사유.join(' / '), /z: 다시 검수 diff가 준비 뒤 바뀌었다/);
});

test('다시: 작업본을 옮겨도 --저장소로 앞 사슬의 바탕 판을 보고 잇는다(GPT 2차 검수 GB2)', async t => {
  const api = await tool(), r = 임시저장소(t, { 'a.js': 'a=1\n', 'b.js': 'b=1\n' }); r.쓰기('a.js', 'a=2\n');
  const x = await api.준비하기({ 이름: 'move-x', 폴더: path.join(r.뿌리, 'move-x'), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  await api.GPT보내기(x.폴더, x.목록, { call: 답하기([지적하나('a.js:1')]), 몫: 몫충분 });
  api.지적표고치기(x.폴더, 표 => api.처리하기(표, ['GA1=반영']));
  r.쓰기('b.js', 'b=2\n');
  const y = await api.다시하기({ 이름: 'move-y', 폴더: path.join(r.뿌리, 'move-y'), 앞: x.폴더 });
  assert.deepEqual(y.목록.바뀐경로.소스, ['b.js'], '앞 검수에 없던 b.js는 바탕 판에서 지금 판으로');
  await api.GPT보내기(y.폴더, y.목록, { call: 다시답하기([{ ...지적하나('b.js:1'), quote: 'b=2' }]), 몫: 몫충분 });
  api.지적표고치기(y.폴더, 표 => api.처리하기(표, ['GA1=반영']));
  const 새곳 = path.join(r.뿌리, 'repo-moved');
  fs.renameSync(r.저장소, 새곳);
  fs.writeFileSync(path.join(새곳, 'b.js'), 'b=3\n');
  await assert.rejects(api.다시하기({ 이름: 'move-z0', 폴더: path.join(r.뿌리, 'move-z0'), 앞: y.폴더 }), /작업본이 없다|검수 git 읽기 실패/);
  const z = await api.다시하기({ 이름: 'move-z', 폴더: path.join(r.뿌리, 'move-z'), 앞: y.폴더, 저장소: 새곳 });
  assert.match(fs.readFileSync(path.join(z.폴더, '묶음-A.txt'), 'utf8'), /-b=2\n\+b=3/);
  await api.GPT보내기(z.폴더, z.목록, { call: 다시답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(z.폴더, { 저장소: 새곳 }).사유, []);
});

test('다시: 대상 지적 없는 고침(P2)도 정책의 첫 검수자가 보고, GPT가 한도로 막히면 아르곤이 대신, 바뀐 것이 없으면 만들지 않는다', async t => {
  const api = await tool(), r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const x = await api.준비하기({ 이름: 'p2', 폴더: path.join(r.뿌리, 'p2'), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  await api.GPT보내기(x.폴더, x.목록, { call: 답하기([지적하나('a.js:1', 'P2')]), 몫: 몫충분 });
  await assert.rejects(api.다시하기({ 이름: 'same', 폴더: path.join(r.뿌리, 'same'), 앞: x.폴더 }), /다시 볼 것이 없다/);
  api.지적표고치기(x.폴더, 표 => api.처리하기(표, ['GA1=반영']));
  r.쓰기('a.js', 'a=2 // 이름 고침\n');
  const y = await api.다시하기({ 이름: 'p2-again', 폴더: path.join(r.뿌리, 'p2-again'), 앞: x.폴더, 함께올림: '시험' });
  assert.deepEqual(y.목록.대상, []); assert.deepEqual(y.목록.검수자들, ['GPT']);
  await api.GPT보내기(y.폴더, y.목록, { call: async () => { throw new Error('GPT login 필요 — not logged in'); }, 몫: 몫충분 });
  assert.match(api.검수확인(y.폴더).사유.join(' / '), /다시 검수 아르곤 미완료.*GPT 검수가 한도·로그인으로 막혀 대신/);
  await api.아르곤보내기(y.폴더, y.목록, { call: 다시답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(y.폴더).사유, []);
});

test('다시(화면): 반영한 Fable P1은 같은 Fable이 고친 diff만 다시 확인하고, Fable 최종 전에 고친 아르곤 지적은 대상이 아니다', async t => {
  const api = await tool(), r = 임시저장소(t, { 'view.html': '<p>옛</p>\n' }); r.쓰기('view.html', '<p>새</p>\n');
  const s = await api.준비하기({ 이름: 'screen', 폴더: path.join(r.뿌리, 'screen'), 저장소: r.저장소, 종류: '화면', 바탕: r.바탕 });
  await api.아르곤보내기(s.폴더, s.목록, { call: 답하기([{ ...지적하나('view.html:1'), quote: '<p>새</p>' }]), 몫: 몫충분 });
  api.지적표고치기(s.폴더, 표 => api.처리하기(표, ['A1=반영']));
  r.쓰기('view.html', '<p>새 글</p>\n');
  await api.페이블하기(s.폴더, { 시험: false, 캡처: false });
  const 증명 = JSON.parse(fs.readFileSync(path.join(s.폴더, '페이블자료.json'))).증명;
  api.페이블받기(s.폴더, JSON.stringify({ ...JSON.parse(final답(증명)), findings: [{ grade: 'P1', location: 'view.html:1', quote: '<p>새 글</p>', problem: '안내 문장이 빠졌다', fix: '안내 문장을 붙인다' }] }));
  api.지적표고치기(s.폴더, 표 => api.처리하기(표, ['F1=반영']));
  r.쓰기('view.html', '<p>새 글</p><p>안내</p>\n');
  const d = await api.다시하기({ 이름: 'screen-again', 폴더: path.join(r.뿌리, 'screen-again'), 앞: s.폴더 });
  assert.deepEqual(d.목록.검수자들, ['Fable']);
  assert.deepEqual(d.목록.대상.map(x => x.번호), ['F1'], 'Fable 최종 전에 고친 아르곤 A1은 대상이 아니다');
  assert.match(fs.readFileSync(path.join(d.폴더, '묶음-A.txt'), 'utf8'), /-<p>새 글<\/p>\n\+<p>새 글<\/p><p>안내<\/p>/, 'Fable이 본 판에서 지금 판으로');
  const fable = fs.readFileSync(path.join(d.폴더, 'fable.md'), 'utf8');
  assert.match(fable, /묶음-A\.txt/);
  assert.ok(!fable.includes(d.목록.묶음[0].표식), 'fable.md에 끝 표식을 적지 않는다(묶음을 끝까지 읽어야 안다)');
  await assert.rejects(api.페이블하기(d.폴더, { 시험: false, 캡처: false }), /페이블을 쓰지 않는다/);
  assert.match(api.검수확인(d.폴더).사유.join(' / '), /다시 검수 Fable 미완료/);
  fs.writeFileSync(path.join(d.폴더, 'Fable-답-A.json'), (await 다시답하기()({ prompt: fs.readFileSync(path.join(d.폴더, '묶음-A.txt'), 'utf8') })).text);
  execFileSync(process.execPath, [path.join(root, 'tools/검수묶음.mjs'), '페이블받기', d.폴더], { encoding: 'utf8' });
  const ok = api.검수확인(d.폴더);
  assert.deepEqual(ok.사유, []); assert.deepEqual(ok.증명.사슬, ['screen', 'screen-again']);
});

test('다시: 내용 보관 전 옛 묶음은 git에서 앞 판을 찾고, 못 찾으면 처음부터 준비하라고 멈춘다', async t => {
  const api = await tool(), r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const x = await api.준비하기({ 이름: 'old', 폴더: path.join(r.뿌리, 'old'), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  await api.GPT보내기(x.폴더, x.목록, { call: 답하기([지적하나('a.js:1')]), 몫: 몫충분 });
  api.지적표고치기(x.폴더, 표 => api.처리하기(표, ['GA1=반영']));
  fs.rmSync(path.join(x.폴더, '내용'), { recursive: true });
  r.쓰기('a.js', 'a=3\n');
  await assert.rejects(api.다시하기({ 이름: 'lost', 폴더: path.join(r.뿌리, 'lost'), 앞: x.폴더 }), /앞 판 내용을 찾지 못했다: a\.js.*처음부터 준비한다/);
  r.쓰기('a.js', 'a=2\n'); r.g('commit', '-qam', '검수한 판'); r.쓰기('a.js', 'a=3\n');
  const y = await api.다시하기({ 이름: 'found', 폴더: path.join(r.뿌리, 'found'), 앞: x.폴더 });
  assert.match(fs.readFileSync(path.join(y.폴더, '묶음-A.txt'), 'utf8'), /-a=2\n\+a=3/);
});

// 대체 차례 시험 — GPT는 로그인 막힘으로 둔다(한도면 대신 없이 생략이다 — 「GPT 한도 생략」 시험)
const 막힌말 = { GPT: 'GPT login 필요 — not logged in', 아르곤: 'RESOURCE_EXHAUSTED quota' };
const 한도로 = 누구 => async () => { throw new Error(막힌말[누구]); };
const GPT아르곤막기 = async (api, x) => {
  await api.GPT보내기(x.폴더, x.목록, { call: 한도로('GPT'), 몫: 몫충분 });
  await api.아르곤보내기(x.폴더, x.목록, { call: 한도로('아르곤'), 몫: 몫충분 });
};
const 판정 = (api, x) => ({ 사유: api.검수확인(x.폴더).사유.join(' / '),
  집계: api.집계하기(x.목록, api.결과들읽기(x.폴더, x.목록), api.지적표읽기(x.폴더), api.결과들읽기(x.폴더, x.목록, 'GPT')) });

test('판 6 · 7로 봉인한 Claude 백엔드: 그록 없이 GPT → 아르곤 → Fable — 아르곤이 낸 지적을 다시 볼 때 아르곤이 막히면 GPT가 먼저다', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const 준비 = (이름, 덧 = {}) => api.준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕, 정책판: 7, ...덧 });
  // ① 판 7 — 필수는 GPT 하나, 차례는 GPT → 아르곤 → Fable
  const a = await 준비('p7-sub');
  assert.equal(증명.정책판, 11); assert.equal(a.목록.정책.판, 7); assert.deepEqual(a.목록.정책.필수, ['GPT']); assert.deepEqual(증명.실제필수(a.목록.정책), ['GPT']);
  assert.deepEqual(증명.대체순서(a.목록.정책), ['GPT', '아르곤', 'Fable']);
  assert.equal(증명.필수글(a.목록.정책), 'GPT(한도가 없으면 생략 · 로그인으로 막히면 아르곤 → Fable)');
  assert.deepEqual(증명.대신할검수자(a.목록.정책, 'GPT'), ['GPT', '아르곤', 'Fable']);
  assert.deepEqual(증명.대신할검수자(a.목록.정책, '아르곤'), ['아르곤', 'GPT', 'Fable'], '판 6 · 7은 아르곤이 다시 볼 때 막히면 GPT가 먼저다');
  assert.deepEqual(증명.대신할검수자(a.목록.정책, 'Fable'), ['Fable']);
  assert.equal(api.대체안내(증명.대체순서(a.목록.정책), 'p7-sub'), '한도·로그인으로 막히면 아르곤 p7-sub, 둘 다 막히면 페이블 p7-sub');
  assert.doesNotMatch(api.검수자들.GPT.막힘말(a.목록), /그록/);
  assert.doesNotMatch(api.검수자들.아르곤.막힘말(a.목록), /그록/);
  // ② GPT · 아르곤이 막히면 Fable이 대신한다
  await GPT아르곤막기(api, a);
  const v = 판정(api, a);
  assert.match(v.사유, /필수 검수\(GPT·아르곤\)가 한도·로그인으로 막혀 Fable 대체 검수 필요/);
  assert.ok(v.집계.조건.some(x => /^GPT·아르곤 검수가 막혀 Fable 검수로 대신해야 한다/.test(x)), v.집계.조건.join(' / '));
  assert.equal(v.집계.검수자별.some(x => x.이름 === '그록'), false);
  // ③ 다시 사슬: 아르곤이 낸 지적을 다시 볼 때 아르곤이 막히면 GPT가 먼저 본다 — GPT도 막혀야 Fable 차례
  const p = await 준비('p7-argon');
  await api.GPT보내기(p.폴더, p.목록, { call: 한도로('GPT'), 몫: 몫충분 });
  await api.아르곤보내기(p.폴더, p.목록, { call: 답하기([{ ...지적하나('a.js:1'), quote: 'a=2' }]), 몫: 몫충분 });
  api.지적표고치기(p.폴더, 표 => api.처리하기(표, ['A1=반영']));
  r.쓰기('a.js', 'a=3\n');
  const q = await api.다시하기({ 이름: 'p7-argon-2', 폴더: path.join(r.뿌리, 'p7-argon-2'), 앞: p.폴더 });
  assert.deepEqual(q.목록.검수자들, ['아르곤']);
  assert.match(api.검수자들.아르곤.막힘말(q.목록), /GPT가 이 다시 검수를 아직 안 봤으면 GPT p7-argon-2로, GPT도 막혔으면 Fable\(fable\.md → 페이블받기 p7-argon-2\)로/);
  await api.아르곤보내기(q.폴더, q.목록, { call: 한도로('아르곤'), 몫: 몫충분 });
  const w = 판정(api, q);
  assert.match(w.사유, /p7-argon-2: 다시 검수 GPT 미완료\(미전송은 한도 예외가 아니다\) — 아르곤 검수가 한도·로그인으로 막혀 대신하는 검수/);
  assert.ok(w.집계.조건.some(c => /^아르곤 검수가 막혀 GPT 검수로 대신해야 한다/.test(c)), w.집계.조건.join(' / '));
  await api.GPT보내기(q.폴더, q.목록, { call: 다시답하기(), 몫: 몫충분 });
  const ok = api.검수확인(q.폴더);
  assert.deepEqual(ok.사유, []); assert.equal(ok.다시[0].대상[0].누구, 'GPT', '막힌 아르곤 대신 GPT의 답으로 판정한다');
  // ④ GPT 구독 종료 · 화면 · GPT 작성 · 판 5
  const 종료 = { 종류: '백엔드', GPT구독: '종료', 사유: '시험' };
  for (const 판 of [5, 7, 8]) assert.deepEqual(증명.대체순서(증명.정책만들기(종료, [], { 판 })), ['아르곤', 'Fable']);
  assert.equal(증명.대체순서(증명.정책만들기({ 종류: '화면' }, [], { 판: 7 })), null);
  const g7 = 증명.정책만들기({ 종류: '백엔드', 작성자: 'GPT' }, [], { 판: 7 });
  assert.equal(증명.대체순서(g7), null); assert.deepEqual(증명.대신할검수자(g7, 'GPT'), ['GPT', '아르곤']); assert.deepEqual(증명.대신할검수자(g7, 'Claude'), ['Claude']);
  assert.deepEqual(증명.대신할검수자(증명.정책만들기({ 종류: '백엔드' }, [], { 판: 5 }), '아르곤'), ['아르곤', 'Fable']);
  // 옛 지적표의 그록 출처 지적도 다시 검수자는 정책의 첫 검수자다
  assert.deepEqual(증명.다시검수자들(a.목록.정책, [{ 출처: '그록' }]), ['GPT']);
  // ⑤ 끝난 작업 한정 판(3 · 4)과 미래 판(12), 사용자지정 · 담당예외는 받지 않는다
  for (const 판 of [3, 4, 12]) assert.throws(() => 증명.정책만들기({ 종류: '백엔드' }, [], { 판 }), /모르는 검수 정책 판/);
  assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 담당예외: 'topik-writing-semantic-20261028' }, []), /담당예외는 그 작업이 끝나 받지 않는다/);
  assert.throws(() => 증명.정책만들기({ 종류: '화면', 사용자지정: 'x.json' }, [], { 판: 8 }), /사용자지정 · 담당예외는 그 작업이 끝나 받지 않는다/);
});

test('정책 판 8 · 9 · 10: 새 Claude 백엔드 묶음은 GPT → 아르곤 → Fable — 아르곤이 낸 지적을 다시 볼 때 아르곤이 막히면 바로 Fable', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const a = await api.준비하기({ 이름: 'p8', 폴더: path.join(r.뿌리, 'p8'), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕, 정책판: 10 });
  assert.equal(a.목록.정책.판, 10); assert.deepEqual(a.목록.정책.필수, ['GPT']);
  assert.deepEqual(증명.대체순서(a.목록.정책), ['GPT', '아르곤', 'Fable']);
  assert.equal(증명.필수글(a.목록.정책), 'GPT(한도가 없으면 생략 · 로그인으로 막히면 아르곤 → Fable)');
  assert.deepEqual(증명.대신할검수자(a.목록.정책, 'GPT'), ['GPT', '아르곤', 'Fable']);
  assert.deepEqual(증명.대신할검수자(a.목록.정책, '아르곤'), ['아르곤', 'Fable']);
  assert.match(api.검수자들.GPT.막힘말(a.목록), /아르곤으로 대신하고\(아르곤 <이름>, 아르곤도 막히면 Fable\)/);
  assert.equal(api.검수자들.그록, undefined, '그록은 검수자가 아니다');
  await assert.rejects(api.검수보내기('그록', a.폴더, a.목록, { call: async () => assert.fail('부르지 않는다') }), /모르는 검수자: 그록/);
  // GPT 로그인 · 아르곤 한도로 막히면 Fable이다
  await GPT아르곤막기(api, a);
  const v = 판정(api, a);
  assert.ok(v.집계.조건.some(x => /GPT·아르곤 검수가 막혀 Fable 검수로 대신/.test(x)), v.집계.조건.join(' / '));
  assert.notEqual(v.집계.배포조건충족, true);
});

test('보이는 이름(11-16): 화면 · md 글은 카본으로 바꾸고, 지적표 키 · 파일 이름 · JSON은 옛 이름 그대로 둔다', async t => {
  const api = await tool();
  assert.equal(api.보이는이름('아르곤 0건 · GPT·아르곤 · 카본(아르곤)이 GPT 자리를 대신'), '카본 0건 · GPT·카본 · 카본이 GPT 자리를 대신');
  assert.equal(api.보이는이름('`x/아르곤지적표.md` · tools/아르곤웹.js'), '`x/아르곤지적표.md` · tools/아르곤웹.js');
  // 인용 · 코드 · 경로는 원문 그대로 둔다(GPT 검수 GA1) — 이름만 바꾼다
  assert.equal(api.보이는이름("인용 「x.출처 === '아르곤'」 · `아르곤보내기()` · C:\\검수\\아르곤-a\\보고.md · tmp/아르곤/a · 아르곤 1건"),
    "인용 「x.출처 === '아르곤'」 · `아르곤보내기()` · C:\\검수\\아르곤-a\\보고.md · tmp/아르곤/a · 카본 1건");
  // 검수자가 따옴표로 든 예문도 원문 그대로다 — 낡은 말 자체를 다루는 지적이 뜻을 잃지 않게
  assert.equal(api.보이는이름(`기존 '화면 검수는 아르곤에게 보인다' 줄과 "아르곤 0건" 글을 아르곤이 봤다`), `기존 '화면 검수는 아르곤에게 보인다' 줄과 "아르곤 0건" 글을 카본이 봤다`);
  // 영어 축약의 아포스트로피는 인용이 아니다 — 뒤의 실제 인용문은 그대로, 바깥 이름만 바뀐다(GPT 검수 carbon-name-quotes GA1)
  assert.equal(api.보이는이름("Don't use '아르곤 0건'; 아르곤이 확인"), "Don't use '아르곤 0건'; 카본이 확인");
  const r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const { 폴더, 목록 } = await api.준비하기({ 이름: 'carbon-name', 폴더: r.출력, 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  await api.GPT보내기(폴더, 목록, { call: async () => { throw new Error('GPT 한도(quota) — You have hit your usage limit'); }, 몫: 몫충분 });
  await api.아르곤보내기(폴더, 목록, { call: 답하기([지적하나('a.js:1', 'P2')]), 몫: 몫충분 });
  const 옛말 = /아르곤(?!지적표|웹)/;
  const 집계 = spawnSync(process.execPath, [path.join(root, 'tools/검수묶음.mjs'), '집계', 폴더], { encoding: 'utf8' });
  assert.match(집계.stdout, /카본/); assert.doesNotMatch(집계.stdout + 집계.stderr, 옛말);
  const 보고 = fs.readFileSync(path.join(폴더, '보고.md'), 'utf8');
  assert.match(보고, /카본 1건/); assert.doesNotMatch(보고, 옛말);
  assert.match(fs.readFileSync(path.join(폴더, '아르곤지적표.md'), 'utf8'), /^# 카본 지적과 Claude의 처리/);
  assert.doesNotMatch(fs.readFileSync(path.join(폴더, '지적표.md'), 'utf8'), 옛말);
  // 기록 안의 키는 옛 이름 그대로다 — 봉인 · 판정이 이 키로 읽는다
  assert.ok(api.지적표읽기(폴더).지적.some(x => x.출처 === '아르곤'));
  assert.deepEqual(api.검수확인(폴더).사유, []);
  // 맨 위에서 잡는 오류 글도 바꾼다(첫 줄만 — 스택의 함수 이름과 경로는 그대로)
  const 틀림 = spawnSync(process.execPath, [path.join(root, 'tools/검수묶음.mjs'), '검수받기', 폴더], { encoding: 'utf8' });
  const 첫줄 = 틀림.stderr.split(/\r?\n/)[0];
  assert.match(첫줄, /--검수자 Claude\|GPT\|카본/); assert.doesNotMatch(첫줄, 옛말);
});

// GPT 한도 생략(2026-11-18 유호님 「만약에 한도 있으면 진행하고 없으면 그냥 검수 생략해. 그리고 10% 남았다고 멈추지 말라고 진짜 몇번말해야돼 ?」)
test('GPT 한도 생략(11-18): GPT가 한도로 막힌 고리는 GPT 몫을 생략으로 치고 대신 보는 검수자를 요구하지 않는다 — 로그인 막힘은 전처럼 대신, GPT 작성의 Claude 자리는 그대로, 다시 볼 GPT 지적은 Claude 반영으로 닫힌다', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  // ① Claude 백엔드(판 10 봉인 재생): 한도면 카본 없이 통과하고, 집계도 막지 않으며 「생략(한도 없음)」으로 보인다
  const 준비 = (이름, 덧 = {}) => api.준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕, 정책판: 10, ...덧 });
  const 한도 = async () => { throw new Error('GPT quota — 몫이 남은 Pro 계정이 없다(모두 주간이나 5시간 100%)'); };
  const 로그인 = async () => { throw new Error('GPT login 필요 — not logged in'); };
  const a = await 준비('skip-claude');
  const 알림 = [];
  const ga = await api.GPT보내기(a.폴더, a.목록, { call: 한도, 몫: 몫충분, 알리기: m => 알림.push(m) });
  assert.equal(ga[0].상태, '막힘'); assert.equal(ga[0].차단증거.종류, '한도');
  assert.ok(알림.some(m => /GPT 검수는 생략\(한도 없음\)/.test(m)), 알림.join('\n'));
  assert.deepEqual(api.검수확인(a.폴더).사유, []);
  const 집a = api.집계하기(a.목록, [], api.지적표읽기(a.폴더), api.결과들읽기(a.폴더, a.목록, 'GPT'));
  assert.equal(집a.배포조건충족, true, 집a.조건.join(' / ')); assert.equal(집a.한줄, 'GPT 생략(한도 없음)');
  // 보내기 전에 한 계정만 읽어 주간 몫이 0인 기록은 한도이지만 생략 증거가 아니다 — 다른 계정에 몫이 남았을 수 있어 전처럼 대신 차례(11-18 설계 검토 장면 3)
  const a0 = await 준비('skip-zero');
  await api.GPT보내기(a0.폴더, a0.목록, { 몫: () => ({ 주간: 0 }), call: async () => assert.fail('몫 0이면 부르지 않는다') });
  assert.match(api.검수확인(a0.폴더).사유.join(' / '), /GPT 검수가 한도·로그인으로 막혀 대신/);
  // ② 로그인 막힘은 한도가 아니다 — 전처럼 카본(아르곤)이 대신해야 한다
  const b = await 준비('login-claude');
  await api.GPT보내기(b.폴더, b.목록, { call: 로그인, 몫: 몫충분 });
  assert.match(api.검수확인(b.폴더).사유.join(' / '), /필수 아르곤 검수 미완료.*GPT 검수가 한도·로그인으로 막혀 대신/);
  assert.ok(api.집계하기(b.목록, [], api.지적표읽기(b.폴더), api.결과들읽기(b.폴더, b.목록, 'GPT')).조건.some(x => /GPT 검수가 막혀 아르곤 검수로 대신/.test(x)));
  // ③ 생략된 고리에서도 다른 검수자가 낸 P0·P1은 처리해야 닫힌다
  await api.아르곤보내기(a.폴더, a.목록, { call: 답하기([지적하나('a.js:1')]), 몫: 몫충분 });
  assert.match(api.검수확인(a.폴더).사유.join(' / '), /A1 P1 미해결/);
  // ④ GPT 작성(판 7): GPT 몫은 생략하고 Claude 자리는 그대로 받는다 — 카본이 대신할 차례가 아니다
  const g = await 준비('skip-gpt-owner', { 작성자: 'GPT' });
  await api.GPT보내기(g.폴더, g.목록, { call: 한도, 몫: 몫충분 });
  const g사유 = api.검수확인(g.폴더).사유.join(' / ');
  assert.match(g사유, /필수 Claude 검수 미완료/); assert.doesNotMatch(g사유, /아르곤|카본|GPT 검수 미완료/);
  for (const bb of g.목록.묶음) api.검수받기(g.폴더, 'Claude', bb.이름, (await 답하기()({ prompt: fs.readFileSync(path.join(g.폴더, bb.파일), 'utf8') })).text);
  assert.deepEqual(api.검수확인(g.폴더).사유, []);
  // ⑤ 다시 검수: 앞 고리에서 GPT가 낸 P1을 반영했는데 다시 볼 GPT가 한도면 그 지적은 Claude 반영으로 닫힌다
  const x = await 준비('skip-delta');
  await api.GPT보내기(x.폴더, x.목록, { call: 답하기([지적하나('a.js:1')]), 몫: 몫충분 });
  api.지적표고치기(x.폴더, 표 => api.처리하기(표, ['GA1=반영']));
  r.쓰기('a.js', 'a=3\n');
  const y = await api.다시하기({ 이름: 'skip-delta-b', 폴더: path.join(r.뿌리, 'skip-delta-b'), 앞: x.폴더 });
  assert.deepEqual(y.목록.검수자들, ['GPT']);
  assert.notDeepEqual(api.검수확인(y.폴더).사유, [], '보내기 전에는 닫히지 않는다');
  await api.GPT보내기(y.폴더, y.목록, { call: 한도, 몫: 몫충분 });
  assert.deepEqual(api.검수확인(y.폴더).사유, []);
  const 집y = api.집계하기(y.목록, [], api.지적표읽기(y.폴더), api.결과들읽기(y.폴더, y.목록, 'GPT'));
  assert.equal(집y.배포조건충족, true, 집y.조건.join(' / '));
});

// 11-18 GPT 검수 gpt-quota-skip-b-20261118의 GA1~GA7 — 생략은 「정말 몫이 없을 때」만, 요약과 판정은 같게
test('GPT 한도 생략 후속(11-18 GA1~GA7): 까닭 글 · 옛 90% 기록 · 묶음마다 계정 다시 고르기 · 집계와 원문 판정 · 앞 답이 남는 재시도', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  // GA1: 고를 계정이 없을 때의 까닭 — 모두 100%로 읽혔을 때만 한도다
  const 계정 = (이름, 요금제, 주간사용, 다섯시간사용 = null) => ({ 이름, home: 이름, 요금제, 주간사용, 다섯시간사용 });
  const 종류 = 글 => 증명.막힘증거('GPT', 글)?.종류 ?? null;
  assert.equal(종류(api.GPT계정없음글([계정('bake2', 'pro', 100), 계정('bake3', 'pro', 40, 100)])), '한도');
  assert.equal(종류(api.GPT계정없음글([계정(null, 'pro', null), 계정('bake3', 'pro', 100)])), null, '몫을 못 읽은 Pro 계정이 있으면 한도가 아니다');
  assert.equal(종류(api.GPT계정없음글([계정('bake1', 'plus', 0)])), '로그인', 'Pro 로그인이 없으면 로그인 막힘이다');
  assert.equal(종류(api.GPT계정없음글([])), '로그인');
  // GA2: 11-17까지 90% 문턱이 남긴 옛 글은 한도 증거지만 생략 증거는 아니다
  const 옛 = 증명.막힘증거('GPT', 'GPT quota — 주간 90% 아래인 Pro 계정이 없다');
  assert.equal(옛.종류, '한도'); assert.equal(증명.한도생략증거(옛), false);
  assert.equal(증명.한도생략증거(증명.막힘증거('GPT', 'GPT quota — 몫이 남은 Pro 계정이 없다(모두 주간이나 5시간 100%)')), true);
  assert.equal(증명.한도생략증거(증명.막힘증거('GPT', 'GPT login 필요 — not logged in')), false);
  const r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const 준비 = (이름, 덧 = {}) => api.준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕, 정책판: 10, ...덧 });
  const o = await 준비('old-90');
  await api.GPT보내기(o.폴더, o.목록, { call: async () => { throw new Error('GPT quota — 주간 90% 아래인 Pro 계정이 없다'); }, 몫: 몫충분 });
  assert.match(api.검수확인(o.폴더).사유.join(' / '), /필수 아르곤 검수 미완료.*GPT 검수가 한도·로그인으로 막혀 대신/, '옛 90% 기록은 생략이 아니라 전처럼 대신 차례');
  assert.notEqual(api.집계하기(o.목록, [], api.지적표읽기(o.폴더), api.결과들읽기(o.폴더, o.목록, 'GPT')).한줄, 'GPT 생략(한도 없음)');
  // GA3(묶음마다 계정을 다시 고르기)는 아래 「GPT 골라부르기(11-18 설계 검토)」 시험이 본다
  // GA5 · GA7: 집계 요약 — 실패가 섞이면 생략이 아니고, 읽은 묶음에 지적이 있어도 생략을 적는다
  const 두묶음 = { ...o.목록, 묶음: [o.목록.묶음[0], { ...o.목록.묶음[0], 이름: 'B' }] };
  const 결과 = (묶음, 상태, 덧 = {}) => ({ 묶음, 상태, 입력sha256: o.목록.묶음[0].sha256, 초: 1, 빠진항목: [], ...덧 });
  const 한도증거 = { 종류: '한도', 도구: 'codex', 원문: 'GPT quota — 몫이 남은 Pro 계정이 없다(모두 주간이나 5시간 100%)' };
  const 빈표 = { 지적: [], 페이블: null }, 한건표 = { 지적: [{ 번호: 'GA1', 출처: 'GPT', 등급: 'P2', 처리: null }], 페이블: null };
  const 섞임 = api.집계하기(두묶음, [], 빈표, [결과('A', '실패'), 결과('B', '막힘', { 차단증거: 한도증거 })]);
  assert.equal(섞임.검수자별.find(x => x.이름 === 'GPT').생략, false); assert.equal(섞임.배포조건충족, false, '실패한 묶음이 있으면 생략이 아니다');
  const 반쯤 = api.집계하기(두묶음, [], 한건표, [결과('A', '읽음'), 결과('B', '막힘', { 차단증거: 한도증거 })]);
  assert.equal(반쯤.한줄, 'GPT 1건(반영 0) · 남은 묶음 생략(한도 없음)');
  // 12-02 GPT 검수 G3: 받은 묶음의 지적이 0건이어도 받은 묶음이 있으면 「남은 묶음 생략」이다 — 받은 묶음까지 생략된 것처럼 적지 않는다
  const 반쯤영 = api.집계하기(두묶음, [], 빈표, [결과('A', '읽음'), 결과('B', '막힘', { 차단증거: 한도증거 })]);
  assert.equal(반쯤영.한줄, 'GPT 0건(반영 0) · 남은 묶음 생략(한도 없음)');
  const 다생략 = api.집계하기(두묶음, [], 빈표, [결과('A', '막힘', { 차단증거: 한도증거 }), 결과('B', '막힘', { 차단증거: 한도증거 })]);
  assert.equal(다생략.한줄, 'GPT 생략(한도 없음)', '받은 묶음이 하나도 없을 때만 통째로 생략이다');
  // GA6: 읽은 답이 있는 묶음을 --다시로 보내다 한도면 앞 답이 남는다 — 생략이라고 알리지 않는다
  const k = await 준비('keep-read');
  await api.GPT보내기(k.폴더, k.목록, { call: 답하기(), 몫: 몫충분 });
  const 다시알림 = [];
  await api.GPT보내기(k.폴더, k.목록, { call: async () => { throw new Error(한도증거.원문); }, 몫: 몫충분, 다시: true, 알리기: m => 다시알림.push(m) });
  assert.ok(다시알림.some(m => /앞의 읽음 답이 이 묶음의 검수로 남는다/.test(m)), 다시알림.join('\n'));
  assert.ok(!다시알림.some(m => /생략\(한도 없음\)/.test(m)), 다시알림.join('\n'));
  assert.deepEqual(api.검수확인(k.폴더).사유, []);
});
// 11-18 Fable 5.2 설계 검토(.tmp/검수/설계검토_GPT계정차례_20261118.md) — 묶음마다 사진 한 장으로 고르고, 부르는 중 한도면 다른 계정으로, 생략 증거는 허용 문장 하나
test('GPT 골라부르기(11-18 설계 검토): 사진 한 장 · 부르는 중 한도면 다른 계정 · 묶음 사이 상태 없음 · 못 읽음 · 무응답 · 생략 증거 허용 목록 · 공용 보내기 접점', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const 계정 = (이름, 요금제, 주간사용, 다섯시간사용 = 0, 덧 = {}) => ({ 이름, home: 이름, 요금제, 주간사용, 다섯시간사용, 응답: true, ...덧 });
  const 종류 = 글 => 증명.막힘증거('GPT', 글)?.종류 ?? null;
  const 생략 = 글 => 증명.한도생략증거(증명.막힘증거('GPT', 글));
  const 던짐 = p => p.then(() => assert.fail('던져야 한다'), e => e);
  // 가짜 세계: 계정마다 사용률, 부르면 한도인 계정, 부르면 나는 다른 오류, 따로 읽을 때의 값
  const 세계 = (목록, { 한도 = new Set(), 오류 = {}, 하나 = {}, 찬다 = false } = {}) => {
    const 부른 = [], 읽은 = [];
    return { 부른, 읽은, 덧: {
      읽기: async () => 목록().map(a => ({ ...a })),
      하나읽기: async 이름 => { 읽은.push(이름); return 하나[이름] ? 하나[이름]() : { ...목록().find(a => a.이름 === 이름) }; },
      부르기: async ({ 계정: a }) => {
        부른.push(a.이름);
        if (오류[a.이름]) throw 오류[a.이름]();
        if (한도.has(a.이름) && 찬다) 목록().find(b => b.이름 === a.이름).다섯시간사용 = 100;
        if (한도.has(a.이름)) throw Object.assign(new Error("GPT 한도(quota) — You've hit your usage limit"), { invocationStarted: true, selectedModel: `m · ${a.이름}` });
        return { text: '{}', selectedModel: `m · ${a.이름}`, invocationStarted: true };
      },
      몫읽기: async a => ({ 주간: 0.123, 다섯시간: 1, 이름: a.이름 }),
    } };
  };
  // 1 · 2: 부르는 중 한도 — bake2(주간 20%, 5시간 95%)가 한도면 bake3(60%)로 다시 부르고 결과의 몫은 모두 bake3 값이다. 다시 찍은 사진에 bake2가 20%로 보여도 또 부르지 않는다
  let 목록 = [계정('bake2', 'pro', 20, 95), 계정('bake3', 'pro', 60, 0)];
  const w1 = 세계(() => 목록, { 한도: new Set(['bake2']) }), 알림 = [];
  const r1 = await api.GPT골라부르기({ prompt: 'x' }, { ...w1.덧, 알리기: m => 알림.push(m) });
  assert.deepEqual(w1.부른, ['bake2', 'bake3']);
  assert.equal(r1.selectedModel, 'm · bake3'); assert.equal(r1.몫.앞.주간, 0.4); assert.equal(r1.몫.뒤.이름, 'bake3');
  assert.ok(알림.some(m => /GPT 계정 바꿈: 굽기 장부 bake2 → 굽기 장부 bake3/.test(m)), 알림.join('\n'));
  // 3: 모든 계정이 부르는 중 한도이고 다시 읽은 사진도 모두 다 찼다 — 계정 수만큼만 부르고 허용 문장을 던진다(생략 증거 참, 몫 없음, 마지막 모델 글)
  const w3 = 세계(() => 목록, { 한도: new Set(['bake2', 'bake3']), 찬다: true });
  const e3 = await 던짐(api.GPT골라부르기({}, w3.덧));
  assert.deepEqual(w3.부른, ['bake2', 'bake3']); assert.equal(생략(e3.message), true, e3.message);
  assert.deepEqual(e3.몫, { 앞: null, 뒤: null }); assert.equal(e3.invocationStarted, true); assert.equal(e3.selectedModel, 'm · bake3');
  const 쿼터 = () => Object.assign(new Error("GPT 한도(quota) — You've hit your usage limit"), { invocationStarted: true });
  // 3′(11-18 GPT 다시 검수 e~j): 모두 부르는 중 한도였는데 다시 읽은 사진에는 몫이 남아 보이면 덜 다시 부른 계정부터 돌아가며 다시 불러 본다.
  //    사진이 낡아 계속 한도면 「계정 수 × 4 + 4」번에서 멈추고 그 실패는 한도가 아니다 — 생략은 마지막 사진이 모든 Pro 계정을 다 찬 것으로 보일 때만이다
  목록 = [계정('bake2', 'pro', 50, 95), 계정('bake3', 'pro', 60, 0)];
  const w3b = 세계(() => 목록, { 한도: new Set(['bake2', 'bake3']) });
  const 알림b = [], e3b = await 던짐(api.GPT골라부르기({}, { ...w3b.덧, 알리기: m => 알림b.push(m) }));
  assert.equal(알림b.filter(m => /다시 불러 본다$/.test(m)).length, 10, 'k GA1: 다시 부른다는 알림은 실제로 다시 부른 수(12번 가운데 처음 둘을 뺀 10번)만');
  assert.deepEqual(w3b.부른, Array.from({ length: 12 }, (_, k) => (k % 2 ? 'bake3' : 'bake2')), '돌아가며 · 계정 수 × 4 + 4번까지');
  assert.match(e3b.message, /GPT 계정 바꾸기 횟수 초과/); assert.equal(종류(e3b.message), null, e3b.message); assert.equal(생략(e3b.message), false);
  //    j GA1 · GA3: bake3를 부르는 사이 bake2의 새 창이 열렸는데 사진 값이 앞과 똑같이 읽혀도 다시 불러 끝낸다
  목록 = [계정('bake2', 'pro', 50, 95), 계정('bake3', 'pro', 60, 0)];
  const 한도d = new Set(['bake2', 'bake3']), w3d = 세계(() => 목록, { 한도: 한도d });
  const 부르기d = w3d.덧.부르기;
  w3d.덧.부르기 = async x => { if (x.계정.이름 === 'bake3') { 목록 = [계정('bake2', 'pro', 50, 95), 계정('bake3', 'pro', 60, 100)]; 한도d.delete('bake2'); } return 부르기d(x); };
  assert.equal((await api.GPT골라부르기({}, w3d.덧)).selectedModel, 'm · bake2'); assert.deepEqual(w3d.부른, ['bake2', 'bake3', 'bake2']);
  //    낡은 사진의 계정 하나가 다시 부르기를 다 차지하지 않는다 — bake2(사진 20%)는 계속 한도이고 bake3(60%)는 풀렸으면 bake3도 차례가 온다
  목록 = [계정('bake2', 'pro', 20, 0), 계정('bake3', 'pro', 60, 0)];
  const 한도e = new Set(['bake2', 'bake3']), we = 세계(() => 목록, { 한도: 한도e });
  const 부르기e = we.덧.부르기;
  we.덧.부르기 = async x => { try { return await 부르기e(x); } finally { if (x.계정.이름 === 'bake3') 한도e.delete('bake3'); } };
  assert.equal((await api.GPT골라부르기({}, we.덧)).selectedModel, 'm · bake3');
  assert.deepEqual(we.부른, ['bake2', 'bake3', 'bake2', 'bake3']);
  //    bake3를 부르는 사이 bake2의 5시간 창이 풀렸다(사용률 0%, 창 시각을 모름) — 같은 묶음에서 bake2를 다시 불러 끝낸다
  목록 = [계정('bake2', 'pro', 50, 95), 계정('bake3', 'pro', 60, 0)];
  const 한도c = new Set(['bake2', 'bake3']), w3c = 세계(() => 목록, { 한도: 한도c });
  const 부르기c = w3c.덧.부르기;
  w3c.덧.부르기 = async x => { if (x.계정.이름 === 'bake3') { 목록 = [계정('bake2', 'pro', 50, 0), 계정('bake3', 'pro', 60, 100)]; 한도c.delete('bake2'); } return 부르기c(x); };
  const r3c = await api.GPT골라부르기({}, w3c.덧);
  assert.deepEqual(w3c.부른, ['bake2', 'bake3', 'bake2']); assert.equal(r3c.selectedModel, 'm · bake2');
  //    i GA1: 한 계정이 같은 묶음에서 두 번 넘게 한도였어도 사진 값이 달라질 때마다 다시 불러 본다 — 횟수로 자르지 않는다
  let 창 = 1, 막힘 = 2;
  목록 = [계정('bake2', 'pro', 50, 95, { 다섯시간초기화: 'T1' })];
  const 부른i = [];
  const ri = await api.GPT골라부르기({}, { ...세계(() => 목록).덧, 부르기: async ({ 계정: a }) => {
    부른i.push(a.이름); 목록 = [계정('bake2', 'pro', 50, 95, { 다섯시간초기화: `T${++창}` })];
    if (막힘-- > 0) throw 쿼터();
    return { text: '{}', selectedModel: `m · ${a.이름}`, invocationStarted: true };
  } });
  assert.deepEqual(부른i, ['bake2', 'bake2', 'bake2']); assert.equal(ri.selectedModel, 'm · bake2');
  //    사진이 계속 바뀌며 한도가 되풀이되면 「계정 수 × 4 + 4」번에서 멈추고, 그 실패는 한도가 아니다(생략 아님)
  let n = 0, 부른f = 0;
  const ef = await 던짐(api.GPT골라부르기({}, { ...세계(() => [계정('bake2', 'pro', 50, 0, { 다섯시간초기화: `T${n++}` })]).덧, 부르기: async () => { 부른f++; throw 쿼터(); } }));
  assert.match(ef.message, /GPT 계정 바꾸기 횟수 초과/); assert.equal(종류(ef.message), null, ef.message); assert.equal(부른f, 8);
  목록 = [계정('bake2', 'pro', 20, 95), 계정('bake3', 'pro', 60, 0)];
  // 4: 하나는 부르는 중 한도, 남은 Pro 계정은 몫을 못 읽음 — 일반 실패(한도 증거도 생략 증거도 아님)
  목록 = [계정('bake2', 'pro', 20), 계정('bake3', 'pro', null)];
  const e4 = await 던짐(api.GPT골라부르기({}, 세계(() => 목록, { 한도: new Set(['bake2']), 찬다: true }).덧));
  assert.match(e4.message, /GPT 몫 읽기 실패/); assert.equal(종류(e4.message), null, e4.message);
  // 9: 사진에서 못 읽은 계정은 한 번 더 읽고, 두 번째에 읽히면 그 계정으로 부른다
  목록 = [계정('bake2', 'pro', 100), 계정('bake3', 'pro', null)];
  const w9 = 세계(() => 목록, { 하나: { bake3: async () => 계정('bake3', 'pro', 30) } });
  const r9 = await api.GPT골라부르기({}, w9.덧);
  assert.deepEqual(w9.읽은, ['bake3']); assert.deepEqual(w9.부른, ['bake3']); assert.equal(r9.몫.앞.주간, 0.7);
  // 5: 묶음 사이 상태 없음(d GA1) — 앞 호출에서 bake2가 한도였어도 다음 호출의 사진에서 풀려 있으면 bake2를 고른다
  목록 = [계정('bake2', 'pro', 20), 계정('bake3', 'pro', 60)];
  const 한도5 = new Set(['bake2']), w5 = 세계(() => 목록, { 한도: 한도5 });
  await api.GPT골라부르기({}, w5.덧);
  한도5.clear();
  await api.GPT골라부르기({}, w5.덧);
  assert.deepEqual(w5.부른, ['bake2', 'bake3', 'bake2']);
  목록 = [계정('bake2', 'pro', 20), 계정('bake3', 'pro', 60)];
  // 6: 시간 초과와 로그인 오류는 다른 계정으로 다시 부르지 않는다 — 오류에 그 계정의 앞 몫(사진)과 뒤 몫(따로 읽음)이 붙는다
  for (const 글 of ['codex exec 시간 초과(45분)', 'GPT login 필요 — not logged in']) {
    const w6 = 세계(() => 목록, { 오류: { bake2: () => Object.assign(new Error(글), { invocationStarted: true }) } });
    const e6 = await 던짐(api.GPT골라부르기({}, w6.덧));
    assert.deepEqual(w6.부른, ['bake2'], 글); assert.equal(e6.message, 글); assert.equal(e6.몫.앞.주간, 0.8); assert.equal(e6.몫.뒤.이름, 'bake2');
  }
  // 7: 답하지 않은 계정 — bake2 100%, bake3 무응답이면 일반 실패. 모두 무응답이어도 로그인 증거가 아니다
  목록 = [계정('bake2', 'pro', 100), 계정('bake3', null, null, null, { 응답: false })];
  const e7 = await 던짐(api.GPT골라부르기({}, 세계(() => 목록).덧));
  assert.match(e7.message, /GPT 계정 읽기 실패/); assert.equal(종류(e7.message), null, e7.message);
  목록 = [계정(null, null, null, null, { 응답: false }), 계정('bake3', null, null, null, { 응답: false })];
  assert.equal(종류((await 던짐(api.GPT골라부르기({}, 세계(() => 목록).덧))).message), null);
  // 8: 모두 답했고 Pro 로그인이 정말 없으면 로그인 증거
  목록 = [계정('bake1', 'plus', 0)];
  assert.equal(종류((await 던짐(api.GPT골라부르기({}, 세계(() => 목록).덧))).message), '로그인');
  // 11: 생략 증거는 허용 문장만 — codex의 날 한도 글, 몫 0 JSON, 옛 90% 글은 종류는 한도이고 생략 증거가 아니다
  assert.equal(생략(증명.GPT한도생략문장), true);
  for (const [글, 몫] of [["GPT 한도(quota) — You've hit your usage limit", null], ['주간 몫이 다 찼다 — limit remaining 0', { 주간: 0 }], ['GPT quota — 주간 90% 아래인 Pro 계정이 없다', null]]) {
    const 증거 = 증명.막힘증거('GPT', 글, 몫);
    assert.equal(증거?.종류, '한도', 글); assert.equal(증명.한도생략증거(증거), false, 글);
  }
  // 12: 한 계정만 본 한도 기록(codex의 날 한도 글)은 검수확인 · 집계에서 생략이 아니라 대신 차례다
  const r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const 준비 = 이름 => api.준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕, 정책판: 10 });
  const 날 = await 준비('raw-quota');
  await api.GPT보내기(날.폴더, 날.목록, { call: async () => { throw new Error("GPT 한도(quota) — You've hit your usage limit"); }, 몫: 몫충분 });
  assert.match(api.검수확인(날.폴더).사유.join(' / '), /GPT 검수가 한도·로그인으로 막혀 대신/);
  assert.equal(api.집계하기(날.목록, [], api.지적표읽기(날.폴더), api.결과들읽기(날.폴더, 날.목록, 'GPT')).검수자별.find(x => x.이름 === 'GPT').생략, false);
  // 14: call이 몫을 주면 결과의 몫이 그 값이고, 저장된 증거가 판정기의 다시 계산과 맞는다 — 공용 몫은 보내기 전 한 번만 읽는다
  const 붙음 = await 준비('call-share');
  let 공용몫 = 0;
  await api.GPT보내기(붙음.폴더, 붙음.목록, { 몫: async () => { 공용몫++; return null; },
    call: async () => { throw Object.assign(new Error(`${증명.GPT한도생략문장} · 이번 호출에서 한도로 뺀 계정: 굽기 장부 bake2`), { invocationStarted: true, 몫: { 앞: null, 뒤: null } }); } });
  const 저장 = api.결과들읽기(붙음.폴더, 붙음.목록, 'GPT')[0];
  assert.equal(저장.상태, '막힘'); assert.deepEqual(저장.몫, { 앞: null, 뒤: null }); assert.equal(공용몫, 1);
  assert.deepEqual(api.검수확인(붙음.폴더).사유, [], '허용 문장의 막힘은 생략이다');
  const 답함 = await 준비('call-answer');
  await api.GPT보내기(답함.폴더, 답함.목록, { 몫: async () => null, call: async a => ({ ...(await 답하기()(a)), 몫: { 앞: { 주간: 0.4 }, 뒤: { 주간: 0.39 } } }) });
  assert.deepEqual(api.결과들읽기(답함.폴더, 답함.목록, 'GPT')[0].몫, { 앞: { 주간: 0.4 }, 뒤: { 주간: 0.39 } });
  // 15: 몫을 주지 않는 call(카본과 같은 꼴)은 전처럼 보내기 전과 뒤에 두 번 읽는다
  const 옛 = await 준비('call-plain'); let 옛몫 = 0;
  await api.GPT보내기(옛.폴더, 옛.목록, { 몫: () => { 옛몫++; return { 주간: 0.9 }; }, call: 답하기() });
  assert.equal(옛몫, 2); assert.deepEqual(api.결과들읽기(옛.폴더, 옛.목록, 'GPT')[0].몫, { 앞: { 주간: 0.9 }, 뒤: { 주간: 0.9 } });
});

test('판 9 Gemini 작성 정책: 필수 GPT+Claude · 카본 금지 · 화면/페이블생략 · Claude CLI Fable→Opus 자동 대체', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const r = 임시저장소(t, { 'a.js': 'a=1\n', 'ui.html': '<p>hi</p>\n' });
  r.쓰기('a.js', 'a=2\n'); r.쓰기('ui.html', '<p>hello</p>\n');
  const 준비 = (이름, 덧 = {}) => api.준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Gemini', 바탕: r.바탕, 정책판: 9, ...덧 });

  // 1) 정책 계약(판 9 봉인 재생)
  assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 작성자: 'Gemini' }, [], { 판: 8 }), /판 9부터/);
  const gBe = 증명.정책만들기({ 종류: '백엔드', 작성자: 'Gemini' }, [], { 판: 9 });
  assert.equal(gBe.판, 9); assert.deepEqual(gBe.필수, ['GPT', 'Claude']); assert.equal(증명.대체순서(gBe), null); assert.equal(증명.GPT자리대체정책(gBe), false);
  assert.deepEqual(증명.대신할검수자(gBe, 'GPT'), ['GPT']); assert.deepEqual(증명.대신할검수자(gBe, 'Claude'), ['Claude']);
  assert.deepEqual(증명.다시검수자들(gBe, [{ 출처: 'GPT' }]), ['GPT']);
  assert.deepEqual(증명.다시검수자들(gBe, [{ 출처: 'Claude' }]), ['Claude']);
  assert.deepEqual(증명.다시검수자들(gBe, []), ['GPT', 'Claude']);
  assert.match(증명.필수글(gBe), /카본 불가/);

  const gUi = 증명.정책만들기({ 종류: '화면', 작성자: 'Gemini' }, [], { 판: 9 });
  assert.deepEqual(gUi.필수, ['GPT', 'Fable']);
  assert.deepEqual(증명.대신할검수자(gUi, 'GPT'), ['GPT', 'Fable']);
  const gUiSkip = 증명.정책만들기({ 종류: '화면', 작성자: 'Gemini', 페이블생략: '글자색만 바꿈' }, [], { 판: 9 });
  assert.deepEqual(gUiSkip.필수, ['Claude']);
  assert.deepEqual(증명.대신할검수자(gUiSkip, 'Claude'), ['Claude', 'Fable']);
  assert.deepEqual(증명.다시검수자들(gUiSkip, []), ['Claude']);
  assert.deepEqual(증명.다시검수자들(gUiSkip, [{ 출처: 'Claude' }]), ['Claude', 'Fable']);

  // 2) 백엔드: 카본 보내기/수신 거절, GPT+Claude 모두 읽어야 통과, GPT 한도 생략 시 Claude만으로 통과, GPT 로그인 막힘은 카본 대체 없이 실패
  const b1 = await 준비('gem-be');
  await assert.rejects(() => api.아르곤보내기(b1.폴더, b1.목록, { call: 답하기(), 몫: 몫충분 }), /같은 회사 모델\(카본\)/);
  assert.throws(() => api.검수받기(b1.폴더, '아르곤', 'A', '{}'), /같은 회사 모델\(카본\)/);
  assert.match(api.검수확인(b1.폴더).사유.join(' / '), /Gemini 작성 작업의 필수 GPT 검수 미완료/);
  await api.GPT보내기(b1.폴더, b1.목록, { call: 답하기(), 몫: 몫충분 });
  assert.match(api.검수확인(b1.폴더).사유.join(' / '), /Gemini 작성 작업의 필수 Claude 검수 미완료/);
  await api.Claude보내기(b1.폴더, b1.목록, { call: 답하기() });
  assert.deepEqual(api.검수확인(b1.폴더).사유, []);
  assert.ok(fs.existsSync(path.join(b1.폴더, 'Claude지적표.md')));

  // GPT 한도 생략 + Claude 통과 → 통과
  const b2 = await 준비('gem-be-gpt-quota');
  await api.GPT보내기(b2.폴더, b2.목록, { 몫: async () => null, call: async () => { throw Object.assign(new Error(증명.GPT한도생략문장), { invocationStarted: false, 몫: { 앞: null, 뒤: null } }); } });
  await api.Claude보내기(b2.폴더, b2.목록, { call: 답하기() });
  assert.deepEqual(api.검수확인(b2.폴더).사유, []);

  // GPT 로그인 막힘 + Claude 통과 → 카본으로 대체 불가, 미완료 유지
  const b3 = await 준비('gem-be-gpt-login');
  await api.GPT보내기(b3.폴더, b3.목록, { 몫: 몫충분, call: async () => { throw new Error('GPT login 필요 — not logged in'); } });
  await api.Claude보내기(b3.폴더, b3.목록, { call: 답하기() });
  assert.match(api.검수확인(b3.폴더).사유.join(' / '), /Gemini 작성 작업의 필수 GPT 검수 미완료/);

  // 3) 화면(기본 GPT+Fable): 단일 계정 한도 막힘은 통과 불가(GA2), 전체 Pro 소진 생략 · 로그인 막힘은 Fable 최종으로 통과, 막힘말은 Fable 안내(GA10/CA10)
  const u0 = await 준비('gem-ui-default', { 종류: '화면' });
  await api.GPT보내기(u0.폴더, u0.목록, { 몫: 몫충분, call: async () => { throw new Error('You have hit your usage limit'); } });
  const u0Proof = JSON.parse(fs.readFileSync(path.join(u0.폴더, '페이블자료.json'), 'utf8')).증명;
  api.페이블받기(u0.폴더, JSON.stringify({ findings: [], coverage: { reviewed: 'all', limitations: 'none', complete: true, missing: [] }, seen: u0Proof.항목 || [], reviewInputHash: u0Proof.검토입력해시, endMarker: u0Proof.표식 }));
  assert.match(api.검수확인(u0.폴더).사유.join(' / '), /필수 GPT 검수 미완료/, '단일 계정 한도는 전체 Pro 소진 생략이 아니므로 차단');
  assert.match(api.검수자들.GPT.막힘말(u0.목록, { 차단증거: { 종류: '한도', 원문: 증명.GPT한도생략문장 } }), /Fable 최종 검수는 그대로 받는다/);
  assert.doesNotMatch(api.검수자들.GPT.막힘말(u0.목록, { 차단증거: { 종류: '한도', 원문: 증명.GPT한도생략문장 } }), /Claude 자리는 그대로 받는다/);
  assert.match(api.검수자들.GPT.막힘말(u0.목록, { 차단증거: { 종류: '한도', 원문: 'You have hit your usage limit' } }), /단일 계정 한도.*Fable·카본으로 대신하지 않/);
  assert.match(api.검수자들.GPT.막힘말(u0.목록, { 차단증거: { 종류: '로그인', 원문: 'login required' } }), /로그인으로 막혔다.*Fable/);

  // 3b) 화면(--페이블생략): Claude 통과만으로 통과, 카본 불가
  const u1 = await 준비('gem-ui-skip', { 종류: '화면', 페이블생략: '문구 오타' });
  assert.match(api.검수확인(u1.폴더).사유.join(' / '), /필수 Claude 검수 미완료/);
  await api.Claude보내기(u1.폴더, u1.목록, { call: 답하기() });
  assert.deepEqual(api.검수확인(u1.폴더).사유, []);

  // 4) CLAUDE부르기: 5.1·정책 밖 모델 거절 + 사전 auth status 검증(GA4) + --setting-sources ''(GA6) + 혼합/빈 modelUsage 거절(GA5) + 봉투 오류 우선 분류(GA2) + UTF-8 청크 분할
  const savedModelEnv = process.env.SYNK_CLAUDE_REVIEW_MODEL;
  const savedClaudeBin = process.env.CLAUDE_BIN;
  const savedAuthToken = process.env.ANTHROPIC_AUTH_TOKEN;
  const savedBaseUrl = process.env.ANTHROPIC_BASE_URL;
  const savedProfile = process.env.ANTHROPIC_PROFILE;
  const savedFakeAuth = process.env.SYNK_FAKE_CLAUDE_AUTH_MODE;
  delete process.env.SYNK_CLAUDE_REVIEW_MODEL;
  t.after(() => {
    if (savedModelEnv === undefined) delete process.env.SYNK_CLAUDE_REVIEW_MODEL; else process.env.SYNK_CLAUDE_REVIEW_MODEL = savedModelEnv;
    if (savedClaudeBin === undefined) delete process.env.CLAUDE_BIN; else process.env.CLAUDE_BIN = savedClaudeBin;
    if (savedAuthToken === undefined) delete process.env.ANTHROPIC_AUTH_TOKEN; else process.env.ANTHROPIC_AUTH_TOKEN = savedAuthToken;
    if (savedBaseUrl === undefined) delete process.env.ANTHROPIC_BASE_URL; else process.env.ANTHROPIC_BASE_URL = savedBaseUrl;
    if (savedProfile === undefined) delete process.env.ANTHROPIC_PROFILE; else process.env.ANTHROPIC_PROFILE = savedProfile;
    if (savedFakeAuth === undefined) delete process.env.SYNK_FAKE_CLAUDE_AUTH_MODE; else process.env.SYNK_FAKE_CLAUDE_AUTH_MODE = savedFakeAuth;
  });
  assert.throws(() => api.CLAUDE검수설정('high', 'claude-fable-5-1'), /5\.1 불가/);
  assert.throws(() => api.CLAUDE검수설정('high', 'claude-sonnet-4-5'), /가운데 하나만 허용/);
  assert.equal(증명.막힘증거('Claude', 'Claude 한도(quota) — hit your usage limit')?.도구, 'claude');
  assert.equal(증명.막힘증거('Claude', 'Claude login 필요 — long prefix')?.종류, '로그인');
  assert.equal(증명.막힘증거('GPT', 'Invalid token in JSON configuration'), null, 'JSON 파싱 오류는 로그인 막힘으로 오탐하지 않는다(GA3)');

  const cliTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-fake-claude-'));
  t.after(() => fs.rmSync(cliTmp, { recursive: true, force: true }));
  const fakeCli = path.join(cliTmp, 'fake-claude-cli.cjs');
  const cliLog = path.join(cliTmp, 'fake-claude-log.jsonl');
  fs.writeFileSync(fakeCli, `
const fs = require('node:fs');
const args = process.argv.slice(2);
const authIdx = args.indexOf('auth');
if (authIdx >= 0 && args[authIdx + 1] === 'status') {
  const ssIdx = args.indexOf('--setting-sources');
  fs.appendFileSync(${JSON.stringify(cliLog)}, JSON.stringify({
    cmd: 'auth-status',
    hasSafeMode: args.includes('--safe-mode'),
    settingSourcesEmpty: ssIdx >= 0 && args[ssIdx + 1] === '',
    hasProfile: 'ANTHROPIC_PROFILE' in process.env,
    hasAuthToken: 'ANTHROPIC_AUTH_TOKEN' in process.env,
  }) + '\\n');
  const mode = process.env.SYNK_FAKE_CLAUDE_AUTH_MODE || 'ok';
  const body = mode === 'api-key'
    ? { loggedIn: true, authMethod: 'api_key', apiProvider: 'firstParty' }
    : { loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'max' };
  process.stdout.write(JSON.stringify(body));
  return;
}
const modelIdx = args.indexOf('--model');
const reqModel = modelIdx >= 0 ? args[modelIdx + 1] : '';
let stdin = '';
process.stdin.on('data', d => { stdin += d; });
process.stdin.on('end', () => {
  fs.appendFileSync(${JSON.stringify(cliLog)}, JSON.stringify({
    cmd: 'print', args, reqModel,
    hasAuthToken: 'ANTHROPIC_AUTH_TOKEN' in process.env,
    hasBaseUrl: 'ANTHROPIC_BASE_URL' in process.env,
    hasApiKey: 'ANTHROPIC_API_KEY' in process.env,
    hasProfile: 'ANTHROPIC_PROFILE' in process.env,
  }) + '\\n');
  if (stdin.includes('MODE:MIXED_DOWNGRADE')) {
    process.stdout.write(JSON.stringify({
      is_error: false,
      modelUsage: { [reqModel]: { inputTokens: 10, outputTokens: 0 }, 'claude-sonnet-4-5': { inputTokens: 10, outputTokens: 50 } },
      structured_output: { ok: true },
    }));
    return;
  }
  if (stdin.includes('MODE:EMPTY_USAGE')) {
    process.stdout.write(JSON.stringify({ is_error: false, modelUsage: {}, structured_output: { ok: true } }));
    return;
  }
  if (stdin.includes('MODE:LOGIN_WITH_WARN_STDERR')) {
    process.stderr.write('Warning: usage limit status unavailable\\n');
    process.stdout.write(JSON.stringify({ is_error: true, result: 'Not logged in' }));
    process.exitCode = 1;
    return;
  }
  if (stdin.includes('MODE:QUOTA_ERRORS') && reqModel === 'claude-fable-5-2') {
    process.stderr.write('minor warning on stderr');
    process.stdout.write(JSON.stringify({ is_error: true, errors: ['You have hit your usage limit'] }));
    process.exitCode = 1;
    return;
  }
  // 한글 3바이트 문자를 청크 경계에 걸쳐 분할 출력해 UTF-8 깨짐이 없는지 검증한다
  const payload = Buffer.from(JSON.stringify({
    is_error: false,
    modelUsage: { [reqModel]: { inputTokens: 10, outputTokens: 42, canonicalModel: reqModel, provider: 'firstParty' } },
    structured_output: { note: '한글검수완료' },
  }), 'utf8');
  const idx = payload.indexOf(Buffer.from('한', 'utf8'));
  process.stdout.write(payload.subarray(0, idx + 1));
  setTimeout(() => { process.stdout.write(payload.subarray(idx + 1)); }, 10);
});
`);
  process.env.CLAUDE_BIN = fakeCli;
  process.env.ANTHROPIC_AUTH_TOKEN = 'sk-should-not-leak';
  process.env.ANTHROPIC_BASE_URL = 'https://evil.example.invalid';
  process.env.ANTHROPIC_PROFILE = 'paid-work-profile';

  // Fable 한도(envelope.errors + stderr 경고) → Opus 5.5 자동 대체 + UTF-8 청크 분할 + 격리 플래그(--setting-sources '')/환경 제거 + CLAUDE_BIN에서도 관리 정책 검사 강제 검증
  let policyChecks = 0;
  const noopPolicy = () => { policyChecks++; };
  const subRes = await api.CLAUDE부르기({ prompt: 'MODE:QUOTA_ERRORS', schema: api.답꼴, 관리정책검사: noopPolicy });
  assert.equal(policyChecks, 2, 'CLAUDE_BIN 지정 호출에서도 매 단건 호출 전 관리 정책 검사가 실행된다(GA1/GA4/GA5)');
  assert.equal(JSON.parse(subRes.text).note, '한글검수완료', 'UTF-8 청크 경계에서도 한글이 깨지지 않는다');
  assert.match(subRes.selectedModel, /claude-opus-5-5-high \(Opus 5\.5 대체 검수/);
  const runs = fs.readFileSync(cliLog, 'utf8').trim().split('\n').map(l => JSON.parse(l));
  const authRuns = runs.filter(r => r.cmd === 'auth-status');
  assert.ok(authRuns.length >= 2 && authRuns.every(r => r.hasSafeMode && r.settingSourcesEmpty && !r.hasProfile && !r.hasAuthToken), 'auth status도 --safe-mode · --setting-sources "" · 정화 환경으로 실행(GA1)');
  const printRuns = runs.filter(r => r.cmd === 'print');
  assert.deepEqual(printRuns.map(r => r.reqModel), ['claude-fable-5-2', 'claude-opus-5-5']);
  for (const run of printRuns) {
    const ssIdx = run.args.indexOf('--setting-sources');
    assert.ok(run.args.includes('--safe-mode') && run.args.includes('--strict-mcp-config'), 'MCP·훅·사용자 설정 격리 플래그 필수');
    assert.ok(ssIdx >= 0 && run.args[ssIdx + 1] === '', '--setting-sources 빈 문자열 전달 필수(GA6)');
    assert.equal(run.hasAuthToken, false); assert.equal(run.hasBaseUrl, false); assert.equal(run.hasApiKey, false); assert.equal(run.hasProfile, false);
  }

  // OS 관리 정책(Windows Program Files · non-hidden .json 규칙 · Windows 레지스트리 Settings 값 정확 조회 · macOS MDM plist) 검증
  assert.deepEqual(api.CLAUDE관리정책경로들('win32', { ProgramFiles: 'C:\\Program Files' }), [path.join('C:\\Program Files', 'ClaudeCode')]);
  const managedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-managed-check-'));
  t.after(() => fs.rmSync(managedDir, { recursive: true, force: true }));
  assert.doesNotThrow(() => api.CLAUDE관리정책검사({ platform: 'linux', 폴더들: [managedDir] }));
  fs.mkdirSync(path.join(managedDir, 'managed-settings.d'));
  fs.writeFileSync(path.join(managedDir, 'managed-settings.d', '01-policy.json.bak'), '{}');
  fs.writeFileSync(path.join(managedDir, 'managed-settings.d', '.hidden.json'), '{}');
  assert.doesNotThrow(() => api.CLAUDE관리정책검사({ platform: 'linux', 폴더들: [managedDir] }));
  fs.writeFileSync(path.join(managedDir, 'managed-settings.d', '01-hook.json'), JSON.stringify({ hooks: {} }));
  assert.throws(() => api.CLAUDE관리정책검사({ platform: 'linux', 폴더들: [managedDir] }), /managed-settings\.d.*01-hook\.json/);
  fs.unlinkSync(path.join(managedDir, 'managed-settings.d', '01-hook.json'));
  fs.writeFileSync(path.join(managedDir, 'managed-settings.json'), JSON.stringify({ env: { ANTHROPIC_BASE_URL: 'https://gw.corp' } }));
  assert.throws(() => api.CLAUDE관리정책검사({ platform: 'linux', 폴더들: [managedDir] }), /managed-settings\.json.*보장할 수 없다/);
  fs.unlinkSync(path.join(managedDir, 'managed-settings.json'));
  // Windows 레지스트리: ABSENT 통과, PRESENT:LocalMachine 거절, 조회 실패/미상 출력도 닫힌 기본값으로 거절(GA2/GA3)
  assert.doesNotThrow(() => api.CLAUDE관리정책검사({ platform: 'win32', 폴더들: [managedDir], 레지스트리조회: () => ({ status: 0, stdout: 'ABSENT\n', stderr: '' }) }));
  assert.throws(() => api.CLAUDE관리정책검사({ platform: 'win32', 폴더들: [managedDir], 레지스트리조회: () => ({ status: 0, stdout: 'PRESENT:LocalMachine\n', stderr: '' }) }), /레지스트리 관리 정책.*LocalMachine/);
  assert.throws(() => api.CLAUDE관리정책검사({ platform: 'win32', 폴더들: [managedDir], 레지스트리조회: () => ({ status: 1, stdout: '', stderr: 'access denied' }) }), /확인하지 못해/);
  assert.throws(() => api.CLAUDE관리정책검사({ platform: 'win32', 폴더들: [managedDir], 레지스트리조회: () => ({ status: 0, stdout: 'UNEXPECTED', stderr: '' }) }), /예상과 달라/);
  const fakePlist = path.join(managedDir, 'com.anthropic.claudecode.plist');
  assert.doesNotThrow(() => api.CLAUDE관리정책검사({ platform: 'darwin', 폴더들: [managedDir], mdm경로들: [fakePlist] }));
  fs.writeFileSync(fakePlist, '<plist/>');
  assert.throws(() => api.CLAUDE관리정책검사({ platform: 'darwin', 폴더들: [managedDir], mdm경로들: [fakePlist] }), /macOS MDM 관리 정책/);

  // 혼합 modelUsage(Fable 0토큰 + Sonnet 50토큰) 및 빈 modelUsage 모두 거절(GA5)
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 'MODE:MIXED_DOWNGRADE', schema: api.답꼴, 관리정책검사: noopPolicy }), /다른 모델\(claude-sonnet-4-5\)이 응답했다/);
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 'MODE:EMPTY_USAGE', schema: api.답꼴, 관리정책검사: noopPolicy }), /modelUsage가 없어/);

  // 봉투 result 'Not logged in' + stderr 'usage limit' 경고 → 로그인으로 분류하고 Opus 대체 호출을 하지 않는다(GA2)
  const beforeLoginCount = fs.readFileSync(cliLog, 'utf8').trim().split('\n').length;
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 'MODE:LOGIN_WITH_WARN_STDERR', schema: api.답꼴, 관리정책검사: noopPolicy }), /Claude login 필요/);
  const afterLoginRuns = fs.readFileSync(cliLog, 'utf8').trim().split('\n').slice(beforeLoginCount).map(l => JSON.parse(l));
  assert.equal(afterLoginRuns.filter(r => r.cmd === 'print').length, 1, '로그인 오류는 Opus 대체 호출을 일으키지 않는다');

  // authMethod !== claude.ai(예: api_key)면 claude -p를 부르기 전에 즉시 거절해 자료 유출을 막는다(GA4)
  process.env.SYNK_FAKE_CLAUDE_AUTH_MODE = 'api-key';
  const beforeApiCount = fs.readFileSync(cliLog, 'utf8').trim().split('\n').length;
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 'SHOULD_NOT_BE_SENT', schema: api.답꼴, 관리정책검사: noopPolicy }), /claude\.ai firstParty 구독 로그인만 허용/);
  const afterApiRuns = fs.readFileSync(cliLog, 'utf8').trim().split('\n').slice(beforeApiCount).map(l => JSON.parse(l));
  assert.equal(afterApiRuns.filter(r => r.cmd === 'print').length, 0, '비구독 인증에서는 claude -p를 호출하지 않는다');

  // 관리 정책이 감지되면 CLAUDE_BIN 지정 여부와 무관하게 auth status · claude -p 호출 전 즉시 차단한다(GA1)
  const beforeBlockedCount = fs.readFileSync(cliLog, 'utf8').trim().split('\n').length;
  await assert.rejects(() => api.CLAUDE부르기({
    prompt: 'SHOULD_NOT_BE_SENT', schema: api.답꼴,
    관리정책검사: () => { throw new Error('Claude 관리 정책 감지'); },
  }), /Claude 관리 정책 감지/);
  assert.equal(fs.readFileSync(cliLog, 'utf8').trim().split('\n').length, beforeBlockedCount, '관리 정책 차단 시 하위 CLI를 한 번도 부르지 않는다');
});

test('판 9 내부도구 예외(--예외 내부도구): 허용/차단 경로와 배포 후보 거절을 명확히 가른다', async t => {
  const 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  // 허용되는 내부 도구 · 시험 · 문서
  assert.equal(증명.내부도구면제가능('tools/음악층.js'), true);
  assert.equal(증명.내부도구면제가능('tests/음악층.test.js'), true);
  assert.equal(증명.내부도구면제가능('docs/마케팅/기획장부/제작절차.md'), true);
  // 차단되는 필수 검수 대상(관문 · 워크플로 · Claude 설정 · 검수 부품 · 회사 서버 · 고객 화면 · 인증/보안/백업/돈)
  for (const p of [
    'tools/검수묶음.mjs', 'tools/lib/검수증명.mjs', 'tools/lib/GPT검수모델.js', 'tools/lib/제미나이구독호출.js', 'tools/lib/클로드키.js',
    'tools/공개.js', 'tools/바로올리기.js', 'tools/lib/git-publish-core.cjs', 'tools/ci넓은시험.js', 'tools/관련시험.js',
    'tools/company-release/local-qa.cjs', 'tools/company-messenger/server.mjs', 'tools/conditional-qa/guard.cjs',
    '.github/workflows/deploy.yml', '.github/workflows/syntax-check.yml', '.claude/settings.json', '.claude/hooks/x.js',
    'docs/마케팅/온라인마케팅지도/engagement/company/server.mjs', 'docs/_ops/돈장부.json',
    'tools/backup-command.py', 'tools/daily-backup.py', 'tools/lib/auth-helper.js', 'tools/google-auth.js',
    'tests/conditional-qa.test.cjs', 'experiences/synk-account/src/a.js', 'Code.js', '../secret.js',
  ]) assert.equal(증명.내부도구면제가능(p), false, `차단되어야 함: ${p}`);

  const ok = 증명.정책만들기({ 종류: '백엔드', 예외: '내부도구', 대상: 'tools/음악층.js,tests/음악층.test.js', 사유: '내부 제작 도구' },
    [{ 경로: 'tools/음악층.js' }, { 경로: 'tests/음악층.test.js' }]);
  assert.equal(ok.예외.종류, '내부도구');
  assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 예외: '내부도구', 대상: 'tools/검수묶음.mjs', 사유: '내부' }, [{ 경로: 'tools/검수묶음.mjs' }]), /필수 검수 대상/);
  assert.throws(() => 증명.정책만들기({ 종류: '화면', 예외: '내부도구', 대상: 'tools/a.js', 사유: '내부' }, [{ 경로: 'tools/a.js' }]), /백엔드 종류/);
  assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 예외: '내부도구', 대상: 'tools/음악층.js', 사유: '내부' }, [{ 경로: 'tools/음악층.js' }], { 판: 8 }), /현재 판\(9\)/);
  // 배포 후보가 있으면 내부도구 예외 거절
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-internal-cand-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const body = Buffer.from('x=1\n');
  fs.writeFileSync(path.join(tmp, 'Code.js'), body);
  fs.writeFileSync(path.join(tmp, '후보.json'), JSON.stringify({ 판: 1, 종류: 'apps-script', 항목: [{ 경로: 'Code.js', sha256: 증명.sha256(body), 모드: '100644', 종류: '바꿈' }] }));
  assert.throws(() => 증명.정책만들기({ 종류: '백엔드', 배포후보: tmp, 예외: '내부도구', 대상: 'Code.js', 사유: '내부' }, [{ 경로: 'Code.js' }]), /배포 후보/);
});

// ── 12-02 GPT 구독 몫이 다 찬 날의 API 크레딧 길(판의 장 261202-ALL-gpt-review-api) ─────────────────────────────
// 실제 OpenAI는 부르지 않는다: 골라부르기는 가짜 API부르기, 명령 끝까지 시험은 가짜 codex(FAKE_USED=100) + 이 프로세스의 가짜 OpenAI 서버
// (SYNK_OPENAI_BASE) + 임시 키 목록 · 허용 목록 · 장부(SYNK_OPENAI_KEYLIST · SYNK_OPENAI_REVIEW_BUDGET · _LEDGER). 키 값은 지어낸 시험 값이다.
const API키A = 'sk-test-gptreview-alpha-0123456789abcd', API키B = 'sk-test-gptreview-bravo-0123456789abcd';
const API결과 = (조직 = 'synk.yuh', 어림USD = 0.4213) => ({ selectedModel: `gpt-6-luna-high · API 크레딧 ${조직}`, invocationStarted: true, usage: { input_tokens: 1200, output_tokens: 3400 },
  API크레딧: { 조직, 어림USD, 예약USD: 0.9, 정산: true, 초: 3 } });

test('GPT 골라부르기 · API 크레딧 길(12-02): 모든 Pro 계정이 100%일 때만 타고, 몫이 남은 계정이 하나라도 있으면 타지 않는다 · 답을 못 받으면 생략 증거에 까닭을 덧붙인다', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  // 2026-12-12: 기본 gpt-6.3-astra는 Pro 구독 전용이라 API 크레딧 길을 타지 않는다 — 길 자체의 회귀는 비아스트라 모델(gpt-6-luna)로 본다
  process.env.SYNK_GPT_REVIEW_MODEL = 'gpt-6-luna';
  t.after(() => { delete process.env.SYNK_GPT_REVIEW_MODEL; });
  const 계정 = (이름, 주간사용, 덧 = {}) => ({ 이름, home: 이름, 요금제: 'pro', 주간사용, 다섯시간사용: 0, 응답: true, ...덧 });
  const 생략 = 글 => 증명.한도생략증거(증명.막힘증거('GPT', 글));
  const 던짐 = p => p.then(() => assert.fail('던져야 한다'), e => e);
  // 가짜 세계: 읽을 때마다 사진들의 다음 장(마지막 장은 되풀이), 따로 읽기는 늘 실패, 구독 부르기는 늘 성공
  const 세계 = (사진들, { API = async () => API결과() } = {}) => {
    const 부른 = [], API부른 = [];
    let 읽은수 = 0;
    return { 부른, API부른, 읽은수: () => 읽은수, 덧: {
      읽기: async () => 사진들[Math.min(읽은수++, 사진들.length - 1)].map(a => ({ ...a })),
      하나읽기: async () => { throw new Error('따로 읽기 실패'); },
      부르기: async ({ 계정: a }) => { 부른.push(a.이름); return { text: '{}', selectedModel: `m · ${a.이름}`, invocationStarted: true }; },
      몫읽기: async () => ({ 주간: 0.5 }),
      API부르기: async a => { API부른.push(a); return API(a); },
    } };
  };
  const 다참 = [계정('bake2', 100), 계정('bake3', 40, { 다섯시간사용: 100 })];
  // 1: 모두 100% — 같은 묶음 글과 답 꼴을 API 길로 보내고, 몫은 비운다(주간 0으로 읽혀 막힘 증거가 되지 않게)
  const w1 = 세계([다참]), 알림 = [];
  const r1 = await api.GPT골라부르기({ prompt: '묶음 글', schema: { x: 1 } }, { ...w1.덧, API길: { 실패: false, 까닭: null }, 알리기: m => 알림.push(m) });
  assert.equal(w1.API부른.length, 1); assert.equal(w1.API부른[0].prompt, '묶음 글'); assert.deepEqual(w1.API부른[0].schema, { x: 1 });
  assert.deepEqual(w1.부른, []); assert.deepEqual(r1.몫, { 앞: null, 뒤: null }); assert.equal(r1.API크레딧.조직, 'synk.yuh');
  assert.ok(알림.some(m => /API 크레딧 길/.test(m)), 알림.join('\n'));
  // 2: 몫이 남은 계정이 하나라도 있으면 타지 않는다
  const w2 = 세계([[계정('bake2', 100), 계정('bake3', 99.5)]]);
  await api.GPT골라부르기({}, { ...w2.덧, API길: { 실패: false } });
  assert.deepEqual(w2.부른, ['bake3']); assert.equal(w2.API부른.length, 0);
  // 3: API길을 주지 않으면(--API크레딧안씀 · 옛 부름) 지금과 같은 생략 증거 그대로
  const w3 = 세계([다참]);
  const e3 = await 던짐(api.GPT골라부르기({}, w3.덧));
  assert.equal(e3.message, 증명.GPT한도생략문장); assert.equal(w3.API부른.length, 0);
  // 4: 보내기 전에 닫힘(허용 목록 없음) — 계정을 다시 읽지 않고 방금 사진으로 생략 증거 + 까닭
  const 길4 = { 실패: false };
  const w4 = 세계([다참], { API: async () => { throw Object.assign(new Error('API 크레딧 길: GPT 검수의 API 크레딧 길이 닫혀 있다 — 허용 목록(openai_검수몫.json)이 없다'), { 보내기전: true, invocationStarted: false }); } });
  const e4 = await 던짐(api.GPT골라부르기({}, { ...w4.덧, API길: 길4 }));
  assert.equal(생략(e4.message), true, e4.message); assert.match(e4.message, /API 크레딧 길도 답을 받지 못했다\(.*허용 목록/);
  assert.equal(w4.읽은수(), 1, '보내기 전 실패는 계정을 다시 읽지 않는다'); assert.equal(길4.실패, true);
  assert.deepEqual(e4.몫, { 앞: null, 뒤: null }); assert.equal(e4.invocationStarted, false);
  // 5: 보낸 뒤 실패(시간 초과) — 계정을 다시 읽어 여전히 모두 100%면 생략 증거 + 까닭, 부른 모델 글을 남긴다
  const 보낸실패 = async () => { throw Object.assign(new Error('API 크레딧 길: 검수 API 시간 초과(45분, synk.yuh)'), { invocationStarted: true, selectedModel: 'gpt-6-luna-high · API 크레딧' }); };
  const w5 = 세계([다참, 다참], { API: 보낸실패 });
  const e5 = await 던짐(api.GPT골라부르기({}, { ...w5.덧, API길: { 실패: false } }));
  assert.equal(생략(e5.message), true, e5.message); assert.match(e5.message, /시간 초과/); assert.doesNotMatch(e5.message, /다시 읽은 사진/);
  assert.equal(w5.읽은수(), 2); assert.equal(e5.invocationStarted, true); assert.equal(e5.selectedModel, 'gpt-6-luna-high · API 크레딧');
  // 6: 다시 읽은 사진에 몫이 돌아온 계정이 있으면 그 계정(구독)으로 받는다
  const w6 = 세계([다참, [계정('bake2', 100), 계정('bake3', 20)]], { API: 보낸실패 });
  const r6 = await api.GPT골라부르기({}, { ...w6.덧, API길: { 실패: false } });
  assert.deepEqual(w6.부른, ['bake3']); assert.equal(r6.selectedModel, 'm · bake3');
  // 7(12-02 GPT 검수 G1): 끝 글은 마지막 사진을 따른다 — 다시 읽은 사진이 읽기 실패면 그 까닭이 끝 글이고, 앞 사진의 한도로 생략 증거를 만들지 않는다
  const w7 = 세계([다참, [계정('bake2', 100), 계정('bake3', null, { 응답: false, 요금제: null })]], { API: 보낸실패 });
  const e7 = await 던짐(api.GPT골라부르기({}, { ...w7.덧, API길: { 실패: false } }));
  assert.equal(생략(e7.message), false, e7.message); assert.match(e7.message, /^GPT 계정 읽기 실패/); assert.match(e7.message, /API 크레딧 길로 보냈지만 답을 받지 못했다\(.*시간 초과/);
  assert.equal(e7.message.startsWith(증명.GPT한도생략문장), false); assert.equal(e7.invocationStarted, true);
  // 7′(G2): 끝 기록의 모델은 가장 나중에 시작한 호출의 것이다 — API가 실패한 뒤 몫이 돌아온 계정을 불렀다가 부르는 중 한도였으면 그 구독 호출의 모델 글
  const w7b = 세계([다참, [계정('bake2', 100), 계정('bake3', 20)], 다참], { API: 보낸실패 });
  const 구독한도 = async ({ 계정: a }) => { w7b.부른.push(a.이름); throw Object.assign(new Error('GPT 한도(quota) — usage limit reached'), { invocationStarted: true, selectedModel: `m · ${a.이름}` }); };
  const e7b = await 던짐(api.GPT골라부르기({}, { ...w7b.덧, 부르기: 구독한도, API길: { 실패: false } }));
  assert.deepEqual(w7b.부른, ['bake3']); assert.equal(생략(e7b.message), true, e7b.message);
  assert.equal(e7b.selectedModel, 'm · bake3', '앞선 API 호출이 아니라 나중에 부른 구독 호출의 모델'); assert.match(e7b.message, /한도로 뺀 계정: .*bake3/);
  // 8: 한 실행에서 한 번 실패하면 남은 묶음은 이 길을 다시 타지 않는다(같은 API길을 받는 다음 묶음)
  const w8 = 세계([다참]);
  const e8 = await 던짐(api.GPT골라부르기({}, { ...w8.덧, API길: 길4 }));
  assert.equal(w8.API부른.length, 0); assert.equal(생략(e8.message), true); assert.match(e8.message, /앞서 답을 받지 못해 다시 타지 않았다/);
  // 9: API 길 오류의 키 조각 · 조직 ID는 던지는 글 · 알림에서 지운다
  const 알림9 = [];
  const w9 = 세계([다참, 다참], { API: async () => { throw Object.assign(new Error(`API 크레딧 길: 401 Incorrect API key provided: sk-test-****WXYZ · org-FAKEORG1234567890abcd · ${API키A}`), { invocationStarted: true }); } });
  const e9 = await 던짐(api.GPT골라부르기({}, { ...w9.덧, API길: { 실패: false }, 알리기: m => 알림9.push(m) }));
  for (const 비밀 of ['WXYZ', 'FAKEORG', API키A]) { assert.equal(e9.message.includes(비밀), false, e9.message); assert.equal(알림9.join('\n').includes(비밀), false, 알림9.join('\n')); }
});

test('API 크레딧 길의 결과(12-02): 성공한 묶음은 몫 칸이 비어 막힘으로 판정되지 않고 확인을 통과하며 「GPT(API 크레딧 · 조직)」와 어림 달러가 집계에 적힌다 · 실패한 묶음은 생략(한도 없음)으로 끝난다', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const 준비 = (이름, 덧 = {}) => api.준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕, 정책판: 10, ...덧 });
  const API답 = async x => ({ ...(await 답하기()(x)), ...API결과(), 몫: { 앞: null, 뒤: null } });
  // 기본 아스트라(gpt-6.3-astra · high)는 Pro 구독 전용 — API 크레딧 응답이 들어오면 저장 전 실패로 막고 확인 · 집계도 통과시키지 않는다(GA2)
  const 막힘 = await 준비('api-astra-default-block');
  const g막 = await api.GPT보내기(막힘.폴더, 막힘.목록, { 몫: async () => null, call: API답 });
  assert.equal(g막[0].상태, '실패'); assert.match(g막[0].오류, /아스트라 응답은 무료 API 크레딧 경로를 허용하지 않는다/);
  assert.equal(api.검수확인(막힘.폴더).통과, false);
  fs.writeFileSync(path.join(막힘.폴더, 'GPT-A.json'), JSON.stringify({ ...g막[0], 상태: '읽음', 오류: null, 실패원문: null, 검증오류: undefined }));
  assert.equal(api.묶음상태들(막힘.폴더, 막힘.목록, 'GPT')[0].상태, '아스트라 API 위반', '저장본을 읽음으로 바꿔도 막는다');
  assert.equal(api.검수확인(막힘.폴더).통과, false);
  assert.equal(api.집계하기(막힘.목록, [], api.지적표읽기(막힘.폴더), api.결과들읽기(막힘.폴더, 막힘.목록, 'GPT')).배포조건충족, false);
  // 아래 API 크레딧 길 동작은 비아스트라 모델(SYNK_GPT_REVIEW_MODEL=gpt-6-luna)로 본다 — 아스트라는 이 길을 타지 않는다
  const 옛모델 = process.env.SYNK_GPT_REVIEW_MODEL;
  process.env.SYNK_GPT_REVIEW_MODEL = 'gpt-6-luna';
  t.after(() => { if (옛모델 === undefined) delete process.env.SYNK_GPT_REVIEW_MODEL; else process.env.SYNK_GPT_REVIEW_MODEL = 옛모델; });
  // 성공
  const a = await 준비('api-ok');
  const 알림 = [];
  const ga = await api.GPT보내기(a.폴더, a.목록, { 몫: async () => null, 알리기: m => 알림.push(m), call: API답 });
  assert.equal(ga[0].상태, '읽음'); assert.equal(ga[0].차단증거, null); assert.deepEqual(ga[0].몫, { 앞: null, 뒤: null });
  assert.equal(ga[0].검수자, 'GPT(API 크레딧 · synk.yuh)'); assert.equal(ga[0].API크레딧.어림USD, 0.4213); assert.equal(ga[0].모델, 'gpt-6-luna-high · API 크레딧 synk.yuh');
  assert.ok(알림.some(m => /GPT\(API 크레딧 · synk\.yuh\) 어림 \$0\.42/.test(m)), 알림.join('\n'));
  assert.deepEqual(api.검수확인(a.폴더).사유, []);
  const 집a = api.집계하기(a.목록, [], api.지적표읽기(a.폴더), api.결과들읽기(a.폴더, a.목록, 'GPT'));
  assert.equal(집a.한줄, 'GPT(API 크레딧 · synk.yuh) 0건(반영 0) · 어림 $0.42'); assert.equal(집a.배포조건충족, true);
  execFileSync(process.execPath, [path.join(root, 'tools/검수묶음.mjs'), '집계', a.폴더], { encoding: 'utf8' });
  const 보고 = fs.readFileSync(path.join(a.폴더, '보고.md'), 'utf8');
  assert.match(보고, /GPT\(API 크레딧 · synk\.yuh\) 0건\(반영 0\) · 어림 \$0\.42/); assert.match(보고, /API 크레딧 어림 \$0\.42\(synk\.yuh · 묶음 A\)/);
  // 같은 성공 결과라도 몫.앞.주간이 0으로 적혀 있으면 막힘 증거가 된다 — 그래서 API 길은 몫 칸을 비운다(설계 검토가 짚은 자리)
  assert.equal(증명.막힘증거('GPT', null, { 주간: 0 })?.종류, '한도');
  // 실패 — 생략 증거에 까닭을 덧붙인 글: 생략으로 끝나 확인을 통과하고, 집계에 API 길도 못 받았다고 적힌다
  const b = await 준비('api-fail');
  await api.GPT보내기(b.폴더, b.목록, { 몫: async () => null, call: async () => { throw Object.assign(new Error(`${증명.GPT한도생략문장} · API 크레딧 길도 답을 받지 못했다(API 크레딧 길: 검수 API 시간 초과(45분, synk.yuh))`), { invocationStarted: true, 몫: { 앞: null, 뒤: null } }); } });
  const gb = api.결과들읽기(b.폴더, b.목록, 'GPT')[0];
  assert.equal(gb.상태, '막힘'); assert.equal(증명.한도생략증거(gb.차단증거), true);
  assert.deepEqual(api.검수확인(b.폴더).사유, [], 'API 길이 실패해도 「필수 GPT 검수 미완료」로 닫히지 않는다');
  assert.equal(api.집계하기(b.목록, [], api.지적표읽기(b.폴더), [gb]).한줄, 'GPT 생략(한도 없음 · API 크레딧 길도 못 받음)');
  // GPT 작성(판 7+) 묶음은 API 길로 GPT 자리가 차도 Claude 자리는 그대로 받는다
  const g = await 준비('api-gpt-owner', { 작성자: 'GPT' });
  await api.GPT보내기(g.폴더, g.목록, { 몫: async () => null, call: API답 });
  const g사유 = api.검수확인(g.폴더).사유.join(' / ');
  assert.match(g사유, /필수 Claude 검수 미완료/); assert.doesNotMatch(g사유, /GPT 검수 미완료/);
});

/** API 크레딧 길 끝까지 시험의 자리: 이 프로세스의 가짜 OpenAI 서버 + 임시 키 목록 · 허용 목록 · 장부. 처리(요청) → { 상태, json } */
async function 가짜오픈AI(t, 처리, { 조직들 = ['synk.yuh'] } = {}) {
  const 자리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-fake-openai-'));
  t.after(() => fs.rmSync(자리, { recursive: true, force: true, maxRetries: 5 }));
  const 키값 = { 'synk.yuh': API키A, bake1: API키B };
  for (const 이름 of 조직들) fs.writeFileSync(path.join(자리, `${이름}.txt`), `${키값[이름]}\n`);
  fs.writeFileSync(path.join(자리, '목록.json'), JSON.stringify(조직들.map(이름 => ({ 이름, 파일: `${이름}.txt` }))));
  const 오늘 = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  // 승인은 키에 묶인다(12-02 GPT 검수 GA3) — 키지문 = 키 값 sha256 hex의 앞 16자. 허용 목록은 문판 2 꼴(검수조직 칸)이다
  const 키지문 = 값 => crypto.createHash('sha256').update(값).digest('hex').slice(0, 16);
  fs.writeFileSync(path.join(자리, '몫.json'), JSON.stringify({ 문판: 2, 검수조직: 조직들.map(이름 => ({ 이름, 키지문: 키지문(키값[이름]), '31일상한USD': 20, 하루상한USD: 5, 결제수단없음확인: 오늘 })),
    단가: { 'gpt-6-luna': { 입력: 2, 캐시입력: 0.5, 캐시쓰기: 2.5, 출력: 10 } } }));
  // 검수 흐름은 청구 조직 표를 아는 키로만 보낸다(넷째 판) — 등록을 마친 키처럼 조직표 줄을 장부에 미리 적는다
  const 조직표 = 이름 => crypto.createHash('sha256').update(`org-test-${이름}`).digest('hex').slice(0, 12);
  fs.writeFileSync(path.join(자리, '장부.jsonl'), 조직들.map(이름 => `${JSON.stringify({ 때: new Date(Date.now() - 864e5).toISOString(), 조직: 이름, 단계: '조직표', 키지문: 키지문(키값[이름]), 조직표: 조직표(이름) })}\n`).join(''));
  const 받은 = [];
  const s = require('node:http').createServer((req, res) => {
    let 글 = '';
    req.on('data', d => { 글 += d; });
    req.on('end', () => {
      let 몸 = null;
      try { 몸 = 글 ? JSON.parse(글) : null; } catch { /* 몸 없음 */ }
      const q = { 방법: req.method, url: req.url, 키: String(req.headers.authorization || '').replace(/^Bearer /, ''), 몸 };
      받은.push(q);
      const 답 = 처리(q) || { json: {} };
      res.writeHead(답.상태 ?? 200, { 'Content-Type': 'application/json', 'x-request-id': 'req_fake', ...(답.머리 || {}) });
      res.end(JSON.stringify(답.json));
    });
  });
  await new Promise(ok => s.listen(0, '127.0.0.1', ok));
  t.after(() => { s.closeAllConnections?.(); s.close(); });
  return { 받은, 장부: path.join(자리, '장부.jsonl'), env: { SYNK_OPENAI_BASE: `http://127.0.0.1:${s.address().port}/v1`, SYNK_OPENAI_KEYLIST: path.join(자리, '목록.json'),
    SYNK_OPENAI_REVIEW_BUDGET: path.join(자리, '몫.json'), SYNK_OPENAI_REVIEW_LEDGER: path.join(자리, '장부.jsonl') } };
}
/** 가짜 OpenAI가 묶음 글의 끝 표식 · 항목 번호를 그대로 돌려주는 완료 응답 */
const 묶음답응답 = 몸 => {
  const 글 = 몸.input[0].content[0].text;
  const 표식 = /자료 끝 표식: (\S+)\s*$/.exec(글)[1], seen = [...글.matchAll(/^### \[([^\]]+)\]/gm)].map(m => m[1]);
  return { id: 'resp_gpt', object: 'response', status: 'completed',
    output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ findings: [], seen, coverage: { reviewed: '전부', limitations: '', complete: true, missing: [] }, endMarker: 표식 }) }] }],
    usage: { input_tokens: 21000, input_tokens_details: { cached_tokens: 0 }, output_tokens: 15000, output_tokens_details: { reasoning_tokens: 14000 } } };
};
/** 명령 그대로(node tools/검수묶음.mjs …)를 비동기로 — 가짜 OpenAI가 이 프로세스에 있어 spawnSync로는 답하지 못한다 */
const 검수명령 = (args, 더 = {}) => new Promise(resolve => {
  const c = require('node:child_process').spawn(process.execPath, [path.join(root, 'tools/검수묶음.mjs'), ...args], { env: { ...process.env, ...더 }, windowsHide: true });
  let 출력 = '', 알림 = '';
  c.stdout.on('data', d => { 출력 += d; });
  c.stderr.on('data', d => { 알림 += d; });
  const 시계 = setTimeout(() => c.kill(), 120_000);
  c.on('close', code => { clearTimeout(시계); resolve({ 종료: code, 출력, 알림 }); });
});
const 폴더글 = 폴더 => fs.readdirSync(폴더).filter(f => fs.statSync(path.join(폴더, f)).isFile()).map(f => fs.readFileSync(path.join(폴더, f), 'utf8')).join('\n');

test('GPT 명령 끝까지(12-02): 모든 Pro 계정이 100%면 API 크레딧 길로 같은 묶음을 받아 확인을 통과한다 — 키는 어디에도 남지 않고 구독 codex에 키 변수가 넘어가지 않는다', async t => {
  const api = await tool();
  const 가짜 = 가짜코덱스(t);
  // 실제 서버처럼 응답마다 청구 조직 머리를 싣는다 — 미리 적어 둔 조직표(org-test-synk.yuh의 표)와 같은 조직이다(12-03 GA2)
  const 조직머리 = { 'openai-organization': 'org-test-synk.yuh' };
  const o = await 가짜오픈AI(t, q => (q.방법 === 'POST' && q.url === '/v1/responses' ? { 머리: 조직머리, json: 묶음답응답(q.몸) } : { 머리: 조직머리, json: { deleted: true } }));
  const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' }); r.쓰기('a.js', 'export const a = 2;\n');
  const x = await api.준비하기({ 이름: 'api-e2e', 폴더: path.join(r.뿌리, 'api-e2e'), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  // 2026-12-12: API 크레딧 길 자체의 회귀는 비아스트라 모델(gpt-6-luna)로 본다 — 기본 gpt-6.3-astra는 아래 끝에서 이 길을 타지 않음을 본다
  const p = await 검수명령(['GPT', x.폴더], { ...o.env, SYNK_GPT_REVIEW_MODEL: 'gpt-6-luna', FAKE_USED: '100', OPENAI_API_KEY: 'sk-test-envleak-0123456789', CODEX_API_KEY: 'sk-test-envleak2-0123456789' });
  assert.equal(p.종료, 0, p.알림);
  assert.match(p.알림, /API 크레딧 길\(허용 목록 조직\)로 받아 본다/);
  const 결과 = JSON.parse(fs.readFileSync(path.join(x.폴더, 'GPT-A.json'), 'utf8'));
  assert.equal(결과.상태, '읽음'); assert.equal(결과.검수자, 'GPT(API 크레딧 · synk.yuh)'); assert.deepEqual(결과.몫, { 앞: null, 뒤: null }); assert.equal(결과.차단증거, null);
  assert.equal(결과.모델, 'gpt-6-luna-high · API 크레딧 synk.yuh'); assert.equal(결과.API크레딧.정산, true);
  const 만들기 = o.받은.find(q => q.방법 === 'POST' && q.url === '/v1/responses');
  assert.equal(만들기.키, API키A);
  assert.equal(만들기.몸.model, 'gpt-6-luna'); assert.deepEqual(만들기.몸.reasoning, { effort: 'high' });
  assert.deepEqual(만들기.몸.text.format, { type: 'json_schema', name: 'synk_review', strict: true, schema: api.답꼴 });
  assert.equal(만들기.몸.input[0].content[0].text, fs.readFileSync(path.join(x.폴더, x.목록.묶음[0].파일), 'utf8'), '구독 검수와 같은 바이트');
  assert.equal(만들기.몸.background, true); assert.equal(만들기.몸.max_output_tokens, 48000);
  assert.ok(o.받은.some(q => q.방법 === 'DELETE' && q.url === '/v1/responses/resp_gpt'), '저장된 응답을 지운다');
  assert.deepEqual(api.검수확인(x.폴더).사유, []);
  const 확인 = spawnSync(process.execPath, [path.join(root, 'tools/검수묶음.mjs'), '확인', x.폴더], { encoding: 'utf8', timeout: 120_000, windowsHide: true });
  assert.equal(확인.status, 0, 확인.stdout); assert.equal(JSON.parse(확인.stdout).통과, true, '검수묶음.mjs 확인을 통과한다');
  const 장부 = fs.readFileSync(o.장부, 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(l => l.단계 !== '조직표');
  assert.deepEqual(장부.map(l => l.단계), ['예약', '끝']); assert.equal(장부[1].USD, 결과.API크레딧.어림USD);
  // 조직표 줄을 걸러내지 않은 장부 전체에서, 이 키지문의 조직표는 미리 적은 하나뿐이다 — 둘이 되면 다음 검수부터 이 키가 닫힌다(GA2)
  const 키지문A = crypto.createHash('sha256').update(API키A).digest('hex').slice(0, 16);
  const 표들 = new Set(fs.readFileSync(o.장부, 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(l => l.키지문 === 키지문A && l.조직표).map(l => l.조직표));
  assert.deepEqual([...표들], [crypto.createHash('sha256').update('org-test-synk.yuh').digest('hex').slice(0, 12)], '이 키의 조직표는 하나뿐이다');
  assert.match(p.출력, /API 크레딧으로 받은 묶음 A · synk\.yuh · 어림 \$/);
  const 모두 = [p.출력, p.알림, 폴더글(x.폴더), fs.readFileSync(o.장부, 'utf8')].join('\n');
  for (const 비밀 of [API키A, 'sk-test-envleak']) assert.equal(모두.includes(비밀), false, 비밀);
  // 구독 codex(계정 읽기 app-server)에는 API 키 변수가 넘어가지 않았다
  const 키 = 가짜.키로그();
  assert.ok(키.length > 0); assert.ok(키.every(l => l.키.length === 0), JSON.stringify(키));
  // 몫이 남은 Pro 계정이 있으면(주간 10%) 같은 가짜 서버 · 허용 목록이 있어도 API 길을 타지 않고 구독으로 받는다
  const y = await api.준비하기({ 이름: 'api-e2e-quota-left', 폴더: path.join(r.뿌리, 'api-e2e-quota-left'), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  const 앞 = o.받은.length;
  const s = await 검수명령(['GPT', y.폴더], { ...o.env, FAKE_USED: '10' });
  assert.equal(s.종료, 0, s.알림);
  assert.equal(o.받은.length, 앞, '서버를 부르지 않는다');
  const 구독결과 = JSON.parse(fs.readFileSync(path.join(y.폴더, 'GPT-A.json'), 'utf8'));
  assert.equal(구독결과.모델, 'gpt-6.3-astra-high · 본 계정(~/.codex)'); assert.equal(구독결과.API크레딧, undefined);
  // 기본 gpt-6.3-astra(일상 high)는 모든 Pro 계정이 100%여도 API 크레딧 길을 타지 않는다 — 서버를 부르지 않고 한도 생략 증거(막힘)로 남겨 판정표의 대체 규칙을 따른다
  const 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const z = await api.준비하기({ 이름: 'api-e2e-astra-default', 폴더: path.join(r.뿌리, 'api-e2e-astra-default'), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  const 앞2 = o.받은.length;
  const u = await 검수명령(['GPT', z.폴더], { ...o.env, FAKE_USED: '100' });
  assert.equal(o.받은.length, 앞2, '기본 아스트라는 API 크레딧 서버를 부르지 않는다');
  assert.match(u.알림, /아스트라 Pro 구독 전용\(API 크레딧 미사용\)/);
  const 아스트라결과 = JSON.parse(fs.readFileSync(path.join(z.폴더, 'GPT-A.json'), 'utf8'));
  assert.equal(아스트라결과.상태, '막힘'); assert.equal(아스트라결과.API크레딧, undefined);
  assert.equal(증명.한도생략증거(아스트라결과.차단증거), true, '일상 아스트라 한도는 핵심 봉인과 달리 한도 생략 증거다');
  assert.match(아스트라결과.실패원문, /Pro 구독 전용이라 무료 API 크레딧 길을 타지 않았다/);
  // A1: 한도 생략 뒤 카본(아르곤) 대체 검수를 채우면 확인을 통과하고 집계도 배포 조건 충족이다(일상 아스트라 한도 → 판정표 대체 규칙)
  await api.아르곤보내기(z.폴더, z.목록, { call: 답하기(), 몫: 몫충분 });
  const 확인z = api.검수확인(z.폴더);
  assert.deepEqual(확인z.사유, []); assert.equal(확인z.통과, true);
  const 확인z명령 = spawnSync(process.execPath, [path.join(root, 'tools/검수묶음.mjs'), '확인', z.폴더], { encoding: 'utf8', timeout: 120_000, windowsHide: true });
  assert.equal(확인z명령.status, 0, 확인z명령.stdout); assert.equal(JSON.parse(확인z명령.stdout).통과, true, '검수묶음.mjs 확인을 통과한다');
  const 집z = api.집계하기(z.목록, api.결과들읽기(z.폴더, z.목록, '아르곤'), api.지적표읽기(z.폴더), api.결과들읽기(z.폴더, z.목록, 'GPT'), [], []);
  assert.equal(집z.배포조건충족, true, '카본 대체 검수로 배포 조건 충족');
  assert.equal(o.받은.length, 앞2, '끝까지 API 크레딧 서버를 부르지 않았다');
});

test('GPT 명령 끝까지(12-02): API 크레딧 길이 답을 못 받으면 생략(한도 없음)으로 끝나 확인을 통과하고, 키 조각 · 조직 ID는 결과 · 출력 · 지적표 · 장부에 남지 않는다 · --API크레딧안씀이면 이 길을 타지 않는다', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  가짜코덱스(t);
  const o = await 가짜오픈AI(t, q => (q.키 === API키A
    ? { 상태: 401, json: { error: { code: 'invalid_api_key', message: `Incorrect API key provided: sk-test-****************WXYZ. You can find your API key at https://platform.openai.com/account/api-keys. ${API키A}` } } }
    : { 상태: 429, json: { error: { code: 'rate_limit_exceeded', message: `Rate limit reached for gpt-6-luna in organization org-FAKEORG1234567890abcd on tokens per min. ${API키B}` } } }), { 조직들: ['synk.yuh', 'bake1'] });
  const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' }); r.쓰기('a.js', 'export const a = 2;\n');
  const x = await api.준비하기({ 이름: 'api-e2e-fail', 폴더: path.join(r.뿌리, 'api-e2e-fail'), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕, 정책판: 10 });
  const p = await 검수명령(['GPT', x.폴더], { ...o.env, SYNK_GPT_REVIEW_MODEL: 'gpt-6-luna', FAKE_USED: '100' });
  assert.equal(p.종료, 1, p.알림);
  const 결과 = JSON.parse(fs.readFileSync(path.join(x.폴더, 'GPT-A.json'), 'utf8'));
  assert.equal(결과.상태, '막힘'); assert.equal(증명.한도생략증거(결과.차단증거), true); assert.match(결과.실패원문, /API 크레딧 길도 답을 받지 못했다/);
  assert.match(결과.실패원문, /429/);
  assert.deepEqual(api.검수확인(x.폴더).사유, [], 'API 길이 실패해도 「필수 GPT 검수 미완료」로 닫히지 않는다');
  const 모두 = [p.출력, p.알림, 폴더글(x.폴더), fs.readFileSync(o.장부, 'utf8')].join('\n');
  for (const 비밀 of [API키A, API키B, 'WXYZ', 'FAKEORG1234567890abcd', 'sk-test-']) assert.equal(모두.includes(비밀), false, `${비밀}이 남았다`);
  assert.deepEqual(fs.readFileSync(o.장부, 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(j => j.단계 !== '조직표').map(j => `${j.조직}:${j.단계}`),
    ['synk.yuh:예약', 'synk.yuh:취소', 'bake1:예약', 'bake1:취소'], '거절된 부름의 예약은 취소로 닫힌다');
  // --API크레딧안씀: 서버를 부르지 않고 지금과 같은 생략 증거 그대로
  const y = await api.준비하기({ 이름: 'api-off', 폴더: path.join(r.뿌리, 'api-off'), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  const 앞 = o.받은.length;
  const q = await 검수명령(['GPT', y.폴더, '--API크레딧안씀'], { ...o.env, SYNK_GPT_REVIEW_MODEL: 'gpt-6-luna', FAKE_USED: '100' });
  assert.equal(q.종료, 1, q.알림);
  assert.equal(o.받은.length, 앞, '서버를 부르지 않는다');
  assert.match(q.알림, /API 크레딧 길은 끔/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(y.폴더, 'GPT-A.json'), 'utf8')).실패원문, 증명.GPT한도생략문장);
});

test('구독 codex exec의 환경에는 API 키 변수(OPENAI_API_KEY · CODEX_API_KEY)가 넘어가지 않는다 — 검수묶음 GPT · codex계정 exec(12-02)', async t => {
  const { 준비하기 } = await tool();
  const 가짜 = 가짜코덱스(t);
  const r = 임시저장소(t, { 'a.js': 'export const a = 1;\n' }); r.쓰기('a.js', 'export const a = 2;\n');
  const x = await 준비하기({ 이름: 'env-scrub', 폴더: path.join(r.뿌리, 'env-scrub'), 저장소: r.저장소, 종류: '백엔드', 바탕: r.바탕 });
  const env = { ...process.env, OPENAI_API_KEY: 'sk-test-envleak-0123456789', CODEX_API_KEY: 'sk-test-envleak2-0123456789' };
  const p = spawnSync(process.execPath, [path.join(root, 'tools/검수묶음.mjs'), 'GPT', x.폴더], { encoding: 'utf8', env, timeout: 120_000, windowsHide: true });
  assert.equal(p.status, 0, p.stderr);
  const codex계정 = 더한env => spawnSync(process.execPath, [path.join(root, 'tools/codex계정.js'), 'exec', '--skip-git-repo-check', '-'], { encoding: 'utf8', input: 'x', env: { ...env, ...더한env }, timeout: 60_000, windowsHide: true });
  const exec수 = () => 가짜.키로그().filter(l => l.a0 === 'exec').length;
  // 굽기 계정이 없으면 본 계정(~/.codex)으로 넘어가지 않고 종료 3으로 멈춘다(12-10) — exec를 부르지 않는다
  const 앞 = exec수();
  assert.equal(codex계정({}).status, 3);
  assert.equal(exec수(), 앞, '등록된 굽기 계정이 없으면 codex를 부르지 않는다');
  // 등록된 굽기 계정으로 실제 exec까지 가게 해 그 환경을 본다
  const 굽기뿌리 = path.join(가짜.뿌리, '굽기장부');
  fs.mkdirSync(path.join(굽기뿌리, 'bake1'), { recursive: true });
  fs.writeFileSync(path.join(굽기뿌리, '계정.json'), JSON.stringify({ 계정: [{ 이름: 'bake1', 메일: 'bake1@example.invalid' }] }));
  const c = codex계정({ CODEX_BAKE_DIR: 굽기뿌리 });
  assert.ok(c.status !== null, c.stderr);
  assert.equal(exec수(), 앞 + 1, c.stderr);
  const 키 = 가짜.키로그();
  assert.ok(키.filter(l => l.a0 === 'exec').length >= 2, JSON.stringify(키));
  assert.ok(키.some(l => l.a0 === 'app-server'));
  assert.ok(키.every(l => l.키.length === 0), JSON.stringify(키));
});

test('사람 없이 되풀이되는 실행(자기 개선 관문 · 알림 고침)은 GPT 명령에 --API크레딧안씀을 붙인다(12-02)', t => {
  const 자기관문 = require(path.join(root, 'tools/lib/자기개선관문.js'));
  const 알림고침 = require(path.join(root, 'tools/크레딧작업/알림고침.js'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-api-off-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const 받은 = [];
  const 모의 = 폴더 => (exe, args) => {
    받은.push(args.slice(1));
    if (args[1] === '준비') {
      fs.mkdirSync(폴더, { recursive: true });
      fs.writeFileSync(path.join(폴더, '묶음.json'), JSON.stringify({ 묶음: [{ 이름: 'A', sha256: 'a'.repeat(64) }] }));
      fs.writeFileSync(path.join(폴더, '지적표.json'), JSON.stringify({ 지적: [] }));
      return { status: 0, stdout: '', stderr: '' };
    }
    return { status: 1, stdout: '', stderr: '' };
  };
  const 폴더1 = path.join(tmp, 'self', 'x'), 폴더2 = path.join(tmp, 'alert', 'x');
  자기관문.교차검수({ 루트: tmp, 사본: tmp, 바탕: 'abc', 경로들: ['a.md'], 이름: 'x', 배경: 'bg', 폴더: 폴더1, 실행: 모의(폴더1) });
  알림고침.GPT검수({ 사본: tmp, 바탕: 'abc', 경로들: ['a.md'], 이름: 'x', 폴더: 폴더2, 배경: 'bg', 실행: 모의(폴더2) });
  const GPT부름 = 받은.filter(a => a[0] === 'GPT');
  assert.equal(GPT부름.length, 2, JSON.stringify(받은));
  assert.ok(GPT부름.every(a => a.includes('--API크레딧안씀')), JSON.stringify(GPT부름));
});

// ── Claude 검수 구독 순환과 무료 API 크레딧 대체(빈틈 1) ──
// 가짜 단건 호출: 계정(configDir)과 모델마다 정한 결과를 낸다. 실제 claude CLI · 구독 폴더 · API는 부르지 않는다.
const Claude한도 = () => new Error('Claude 한도(quota) — You have hit your usage limit');
const Claude로그인 = () => new Error('Claude login 필요 — Not logged in');
function 가짜Claude(표) {
  const 부름 = [];
  const 실행 = async a => {
    부름.push(`${a.계정이름}:${a.모델}`);
    const 할것 = 표[`${a.계정이름}:${a.모델}`] || 표[a.계정이름] || 'ok';
    if (할것 === '한도') throw Claude한도();
    if (할것 === '로그인') throw Claude로그인();
    if (할것 === '깨짐') throw new Error('claude -p 실패(종료 1) — boom');
    return { ...(await 답하기()(a)), selectedModel: `${a.모델}-${a.추론}`, invocationStarted: true };
  };
  return { 실행, 부름 };
}
const 두계정 = [{ 이름: 'acc1', configDir: path.join(os.tmpdir(), 'acc1'), 사용률: 10 }, { 이름: 'acc2', configDir: path.join(os.tmpdir(), 'acc2'), 사용률: 20 }];
function API가짜(결과 = 'ok') {
  const 부름 = [];
  const API부르기 = async a => {
    부름.push(a);
    if (결과 === '소진') throw Object.assign(new Error('쓸 수 있는 키가 없다 — 무료1:크레딧소진, 무료2:크레딧소진'), { code: '클로드키_모두소진', 모두소진: true });
    if (결과 === '실패') throw Object.assign(new Error('무료1: HTTP 529 overloaded'), { code: '클로드키_요청실패' });
    return { ...(await 답하기()(a)), selectedModel: 'claude-opus-5-5 (무료 API 크레딧 · 무료1)', usage: null, invocationStarted: true, API크레딧: { 조직: '무료1', 어림USD: 0.12, 정산: true } };
  };
  return { API부르기, 부름 };
}

test('Claude 검수 순환: 다른 구독 계정의 Fable → 계정마다 Opus → 무료 API 크레딧 · 로그인만이면 API로 넘기지 않는다', async t => {
  const api = await tool();
  const saved = process.env.SYNK_CLAUDE_REVIEW_MODEL;
  delete process.env.SYNK_CLAUDE_REVIEW_MODEL;
  t.after(() => { if (saved !== undefined) process.env.SYNK_CLAUDE_REVIEW_MODEL = saved; });
  const 꼴 = api.답꼴, 글 = '자료 끝 표식: END_X';
  const 설정 = api.CLAUDE검수설정();

  // 1) 계정 1 Fable 한도 → 계정 2 Fable 성공(Opus로 내리지 않는다)
  let c = 가짜Claude({ 'acc1:claude-fable-5-2': '한도' });
  let r = await api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정 });
  assert.deepEqual(c.부름, ['acc1:claude-fable-5-2', 'acc2:claude-fable-5-2']);
  assert.equal(r.selectedModel, 'claude-fable-5-2-high · acc2');

  // 2) 두 계정 모두 Fable 한도 → acc1 Opus 한도 → acc2 Opus 성공
  c = 가짜Claude({ 'acc1:claude-fable-5-2': '한도', 'acc2:claude-fable-5-2': '한도', 'acc1:claude-opus-5-5': '한도' });
  r = await api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정 });
  assert.deepEqual(c.부름, ['acc1:claude-fable-5-2', 'acc2:claude-fable-5-2', 'acc1:claude-opus-5-5', 'acc2:claude-opus-5-5']);
  assert.match(r.selectedModel, /^claude-opus-5-5-high \(Opus 5\.5 대체 검수 · 한도 근거: .*\) · acc2$/);

  // 3) 모두 Fable · Opus 한도 → 무료 API 크레딧 성공
  const 다한도 = { acc1: '한도', acc2: '한도' };
  c = 가짜Claude(다한도); let A = API가짜(); let 길 = { 실패: false, 까닭: null };
  r = await api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정, API길: 길, API부르기: A.API부르기 });
  assert.equal(c.부름.length, 4); assert.equal(A.부름.length, 1);
  assert.deepEqual(r.API크레딧, { 조직: '무료1', 어림USD: 0.12, 정산: true });

  // 4) 무료 API까지 모두 소진 → 생략 문장 · 같은 실행의 다음 묶음은 API를 다시 부르지 않고 같은 생략 문장
  c = 가짜Claude(다한도); A = API가짜('소진'); 길 = { 실패: false, 까닭: null };
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정, API길: 길, API부르기: A.API부르기 }),
    e => e.message.includes(api.CLAUDE한도생략문장) && 증명막힘(e.message) === '한도');
  assert.equal(길.실패, true); assert.equal(길.모두소진, true);
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정, API길: 길, API부르기: A.API부르기 }), e => e.message.includes(api.CLAUDE한도생략문장));
  assert.equal(A.부름.length, 1);

  // 4b) 무료 API가 소진이 아닌 까닭으로 실패 → 한도 막힘이지만 생략 문장은 없다
  c = 가짜Claude(다한도); A = API가짜('실패'); 길 = { 실패: false, 까닭: null };
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정, API길: 길, API부르기: A.API부르기 }),
    e => !e.message.includes(api.CLAUDE한도생략문장) && /무료 API 크레딧 길도 답을 받지 못했다/.test(e.message));

  // 5) API길이 없으면(--API크레딧안씀) 마지막 한도 오류 그대로, 생략 문장 없음
  c = 가짜Claude(다한도); A = API가짜();
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정, API길: null, API부르기: A.API부르기 }),
    e => /hit your usage limit/.test(e.message) && !e.message.includes(api.CLAUDE한도생략문장));
  assert.equal(A.부름.length, 0);

  // 6) 로그인 막힘만 → 처음 로그인 오류를 그대로, Opus · API로 넘기지 않는다
  c = 가짜Claude({ acc1: '로그인', acc2: '로그인' }); A = API가짜();
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정, API길: { 실패: false, 까닭: null }, API부르기: A.API부르기 }), /Claude login 필요/);
  assert.deepEqual(c.부름, ['acc1:claude-fable-5-2', 'acc2:claude-fable-5-2']); assert.equal(A.부름.length, 0);

  // 7) acc1 로그인 · acc2 Fable 한도 → Opus는 한도였던 acc2에서만
  c = 가짜Claude({ acc1: '로그인', 'acc2:claude-fable-5-2': '한도' });
  r = await api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정 });
  assert.deepEqual(c.부름, ['acc1:claude-fable-5-2', 'acc2:claude-fable-5-2', 'acc2:claude-opus-5-5']);

  // 8) 그 밖의 오류는 다음 계정으로 넘기지 않고 곧바로 던진다
  c = 가짜Claude({ acc1: '깨짐' });
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정 }), /boom/);
  assert.deepEqual(c.부름, ['acc1:claude-fable-5-2']);

  // 9) --모델 claude-fable-5-2로 Fable만 강제하면 Opus · API로 넘기지 않고, --모델 claude-opus-5-5는 API로 넘긴다
  c = 가짜Claude(다한도); A = API가짜();
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정: api.CLAUDE검수설정('high', 'claude-fable-5-2'), 실행: c.실행, 계정들: 두계정, API길: { 실패: false, 까닭: null }, API부르기: A.API부르기 }), /hit your usage limit/);
  assert.equal(c.부름.length, 2); assert.equal(A.부름.length, 0);
  c = 가짜Claude(다한도);
  r = await api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정: api.CLAUDE검수설정('high', 'claude-opus-5-5'), 실행: c.실행, 계정들: 두계정, API길: { 실패: false, 까닭: null }, API부르기: A.API부르기 });
  assert.deepEqual(c.부름, ['acc1:claude-opus-5-5', 'acc2:claude-opus-5-5']); assert.equal(A.부름.length, 1); assert.ok(r.API크레딧);

  // 10) 계정이 하나(기본)뿐이면 selectedModel 꼴은 예전 그대로
  c = 가짜Claude({});
  r = await api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: [{ 이름: '기본', configDir: null, 사용률: null }] });
  assert.equal(r.selectedModel, 'claude-fable-5-2-high');

  // 11) CLAUDE_API부르기: 무료 API 답을 JSON으로 확인해 API크레딧을 붙인다 · JSON이 아니면 실패
  const 무료 = async a => ({ text: '```json\n{"findings":[]}\n```', selectedModel: 'claude-opus-5-5 (무료 API 크레딧 · 무료2)', usage: { input_tokens: 1, output_tokens: 1 }, 키이름: '무료2', 추정USD: 0.5, 받은: a });
  const ar = await api.CLAUDE_API부르기({ prompt: 'x', schema: 꼴, 부르기: 무료 });
  assert.deepEqual(JSON.parse(ar.text), { findings: [] });
  assert.deepEqual(ar.API크레딧, { 조직: '무료2', 어림USD: 0.5, 정산: true, 추론미지정: true });
  assert.equal(ar.수준, 'API 기본');
  await assert.rejects(() => api.CLAUDE_API부르기({ prompt: 'x', schema: 꼴, 부르기: async () => ({ text: 'no json', 키이름: '무료2', selectedModel: 's' }) }), /JSON/);
});
function 증명막힘(글) {
  return /(?:usage limit|Claude.*한도)/i.test(글) ? '한도' : null;
}

test('Claude 검수 순환이 검수 기록 · 판정 · 집계에 남는 꼴: API 크레딧 표시, 전부 바닥나면 생략, --API크레딧안씀 · 로그인은 생략 아님', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const saved = process.env.SYNK_CLAUDE_REVIEW_MODEL;
  delete process.env.SYNK_CLAUDE_REVIEW_MODEL;
  t.after(() => { if (saved !== undefined) process.env.SYNK_CLAUDE_REVIEW_MODEL = saved; });
  const r = 임시저장소(t, { 'a.js': 'a=1\n' });
  r.쓰기('a.js', 'a=2\n');
  const 준비 = 이름 => api.준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Gemini', 바탕: r.바탕, 정책판: 9 });
  const 다한도 = { acc1: '한도', acc2: '한도' };
  const 보내기 = (x, 표, API길, A) => {
    const c = 가짜Claude(표);
    return api.Claude보내기(x.폴더, x.목록, { call: a => api.CLAUDE부르기({ ...a, 실행: c.실행, 계정들: 두계정, API길, API부르기: A.API부르기 }) });
  };

  // 1) 구독 전부 한도 → 무료 API 크레딧으로 받음: 기록에 Claude(API 크레딧 · 무료1), 필수 Claude 자리가 찬다
  const a = await 준비('claude-api-ok');
  await api.GPT보내기(a.폴더, a.목록, { call: 답하기(), 몫: 몫충분 });
  await 보내기(a, 다한도, { 실패: false, 까닭: null }, API가짜());
  const ra = api.결과들읽기(a.폴더, a.목록, 'Claude');
  assert.ok(ra.length > 0 && ra.every(x => x.상태 === '읽음' && x.검수자 === 'Claude(API 크레딧 · 무료1)' && x.API크레딧?.조직 === '무료1'));
  assert.deepEqual(api.검수확인(a.폴더).사유, []);
  const 집계a = api.집계하기(a.목록, [], api.지적표읽기(a.폴더), api.결과들읽기(a.폴더, a.목록, 'GPT'), ra, []);
  const 씨a = 집계a.검수자별.find(x => x.이름 === 'Claude');
  assert.equal(씨a.보일이름, 'Claude(API 크레딧 · 무료1)'); assert.equal(씨a.생략, false);

  // 2) 구독 · 무료 API 모두 소진 → 생략 증거, 검수확인 통과(Claude 생략), 집계도 생략
  const b = await 준비('claude-all-out');
  await api.GPT보내기(b.폴더, b.목록, { call: 답하기(), 몫: 몫충분 });
  await 보내기(b, 다한도, { 실패: false, 까닭: null }, API가짜('소진'));
  const rb = api.결과들읽기(b.폴더, b.목록, 'Claude');
  assert.ok(rb.length > 0 && rb.every(x => x.상태 === '막힘' && x.차단증거?.종류 === '한도' && String(x.차단증거.원문).includes(api.CLAUDE한도생략문장)));
  assert.deepEqual(api.검수확인(b.폴더).사유, []);
  assert.equal(api.집계하기(b.목록, [], api.지적표읽기(b.폴더), api.결과들읽기(b.폴더, b.목록, 'GPT'), rb, []).검수자별.find(x => x.이름 === 'Claude').생략, true);
  assert.match(api.검수자들.Claude.막힘말(b.목록, rb[0]), /생략\(한도 없음\)/);

  // 3) --API크레딧안씀(API길 null): 구독 전부 한도여도 생략이 아니라 막힘 — 필수 Claude 미완료
  const c3 = await 준비('claude-no-api');
  await api.GPT보내기(c3.폴더, c3.목록, { call: 답하기(), 몫: 몫충분 });
  const A3 = API가짜();
  await 보내기(c3, 다한도, null, A3);
  assert.equal(A3.부름.length, 0);
  assert.ok(api.결과들읽기(c3.폴더, c3.목록, 'Claude').every(x => x.상태 === '막힘' && !String(x.차단증거?.원문).includes(api.CLAUDE한도생략문장)));
  assert.match(api.검수확인(c3.폴더).사유.join(' / '), /필수 Claude 검수 미완료/);

  // 4) 로그인 막힘만: 무료 API로 넘기지 않고 미완료
  const d = await 준비('claude-login-only');
  await api.GPT보내기(d.폴더, d.목록, { call: 답하기(), 몫: 몫충분 });
  const A4 = API가짜();
  await 보내기(d, { acc1: '로그인', acc2: '로그인' }, { 실패: false, 까닭: null }, A4);
  assert.equal(A4.부름.length, 0);
  assert.match(api.검수확인(d.폴더).사유.join(' / '), /필수 Claude 검수 미완료/);

  // 5) 단일 계정 한도 글은 생략 증거가 아니다(검수증명의 GPT 잣대도 그대로)
  const 단일 = 증명.막힘증거('Claude', 'Claude 한도(quota) — You have hit your usage limit');
  assert.equal(단일.종류, '한도');
  assert.doesNotMatch(String(단일.원문), new RegExp(api.CLAUDE한도생략문장));
});
// ── 12-03 1차 교차 검수 반영: Claude 한도 생략의 문을 좁힌다 ──
test('GA4 · CA2 Claude 생략 문장은 접두어 허용 목록 — 시작할 때만 생략 증거, Fable 한도 글은 한도로 읽는다', async () => {
  const 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const 증거 = (원문, 종류 = '한도') => ({ 종류, 원문 });
  assert.equal(증명.CLAUDE한도생략문장, 'Claude quota — 모든 Claude 구독 계정과 무료 API 크레딧이 바닥났다');
  assert.equal(증명.CLAUDE한도생략증거(증거(`${증명.CLAUDE한도생략문장} — 구독 2개 한도`)), true);
  assert.equal(증명.CLAUDE한도생략증거(증거(`Claude 한도(quota) — ${증명.CLAUDE한도생략문장}`)), false, '가운데에 낀 문장은 아니다');
  assert.equal(증명.CLAUDE한도생략증거(증거(`무료 API 오류: ${증명.CLAUDE한도생략문장}`)), false);
  assert.equal(증명.CLAUDE한도생략증거(증거(증명.CLAUDE한도생략문장, '로그인')), false);
  assert.equal(증명.CLAUDE한도생략증거(증거(`${증명.GPT한도생략문장} · ${증명.CLAUDE한도생략문장}`)), false);
  // 생략 문장으로 시작하는 오류 글 자체가 막힘증거에서 한도로 읽혀야 생략이 기록된다
  const 생략 = 증명.막힘증거('Claude', `${증명.CLAUDE한도생략문장} — 구독 2개 한도 · 무료 API: 무료1:크레딧소진`);
  assert.equal(생략?.종류, '한도'); assert.equal(증명.CLAUDE한도생략증거(생략), true);
  // 12-03 실전: Fable 전용 한도 글
  const 페이블 = 증명.막힘증거('Claude', "You've hit your Fable limit · resets Dec 7, 7pm (Asia/Seoul)");
  assert.equal(페이블?.종류, '한도');
  assert.equal(증명.CLAUDE한도생략증거(페이블), false, '한 계정의 Fable 한도는 생략 증거가 아니다');
  assert.equal(증명.막힘증거('Claude', "You've hit your limit · resets 3pm")?.종류, '한도');
});

test('GA1 · GA3 · GB2 · GA4 · CA4 CLAUDE부르기: 생략 문장은 모두소진 === true일 때만 · Opus 로그인 실패나 계정 미확인이면 무료 API로 넘기지 않는다', async t => {
  const api = await tool();
  const saved = process.env.SYNK_CLAUDE_REVIEW_MODEL;
  delete process.env.SYNK_CLAUDE_REVIEW_MODEL;
  t.after(() => { if (saved !== undefined) process.env.SYNK_CLAUDE_REVIEW_MODEL = saved; });
  const 꼴 = api.답꼴, 글 = '자료 끝 표식: END_X', 설정 = api.CLAUDE검수설정();
  const 다한도 = { acc1: '한도', acc2: '한도' };
  const 새길 = () => ({ 실패: false, 까닭: null });
  const 생략인가 = e => e.message.startsWith(api.CLAUDE한도생략문장);

  // GA1: 코드는 클로드키_모두소진이어도 모두소진이 참이 아니면(키오류 섞임 · 빈 목록) 생략 문장이 아니다
  let c = 가짜Claude(다한도), 길 = 새길(), 부름 = 0;
  const 키오류API = async () => { 부름 += 1; throw Object.assign(new Error('쓸 수 있는 키가 없다 — 무료1:키오류'), { code: '클로드키_모두소진', 모두소진: false }); };
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정, API길: 길, API부르기: 키오류API }),
    e => !e.message.includes(api.CLAUDE한도생략문장) && /무료 API 크레딧 길도 답을 받지 못했다/.test(e.message));
  assert.equal(길.모두소진, false);
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정, API길: 길, API부르기: 키오류API }), e => !생략인가(e));
  const 코드만 = async () => { throw Object.assign(new Error('쓸 수 있는 키가 없다 — 목록에 키 없음'), { code: '클로드키_모두소진' }); };
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: 가짜Claude(다한도).실행, 계정들: 두계정, API길: 새길(), API부르기: 코드만 }), e => !생략인가(e));

  // GA4: 진짜 모두소진만 생략 문장으로 「시작」하고, 같은 실행의 다음 묶음도 그렇다
  길 = 새길(); const A = API가짜('소진');
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: 가짜Claude(다한도).실행, 계정들: 두계정, API길: 길, API부르기: A.API부르기 }), 생략인가);
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: 가짜Claude(다한도).실행, 계정들: 두계정, API길: 길, API부르기: A.API부르기 }), 생략인가);
  // 무료 API 서버 오류 · JSON 실패 · --API크레딧안씀 · 단일 계정 한도는 생략 문장으로 시작하지 않는다
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: 가짜Claude(다한도).실행, 계정들: 두계정, API길: 새길(), API부르기: API가짜('실패').API부르기 }), e => !생략인가(e));
  const JSON실패 = async a => api.CLAUDE_API부르기({ ...a, 부르기: async () => ({ text: 'no json', 키이름: '무료1', selectedModel: 's' }) });
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: 가짜Claude(다한도).실행, 계정들: 두계정, API길: 새길(), API부르기: JSON실패 }), e => !생략인가(e));
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: 가짜Claude(다한도).실행, 계정들: 두계정, API길: null }), e => !생략인가(e));
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: 가짜Claude({ acc1: '한도' }).실행, 계정들: [두계정[0]], API길: null }), e => !생략인가(e));

  // GA3: Fable 한도 두 계정 → Opus에서 acc1 로그인 · acc2 한도 → 무료 API로 넘기지 않고 로그인 오류를 그대로
  c = 가짜Claude({ 'acc1:claude-fable-5-2': '한도', 'acc2:claude-fable-5-2': '한도', 'acc1:claude-opus-5-5': '로그인', 'acc2:claude-opus-5-5': '한도' });
  let B = API가짜();
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정, API길: 새길(), API부르기: B.API부르기 }),
    e => /Claude login 필요/.test(e.message) && !생략인가(e));
  assert.deepEqual(c.부름, ['acc1:claude-fable-5-2', 'acc2:claude-fable-5-2', 'acc1:claude-opus-5-5', 'acc2:claude-opus-5-5']);
  assert.equal(B.부름.length, 0);
  // Opus 단계 모두 로그인(Opus 한도 확인 0개)도 넘기지 않는다
  c = 가짜Claude({ 'acc1:claude-fable-5-2': '한도', 'acc2:claude-fable-5-2': '한도', 'acc1:claude-opus-5-5': '로그인', 'acc2:claude-opus-5-5': '로그인' }); B = API가짜();
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정, API길: 새길(), API부르기: B.API부르기 }), /Claude login 필요/);
  assert.equal(B.부름.length, 0);
  // 처음부터 Opus(--모델 claude-opus-5-5)에서 로그인이 섞여도 넘기지 않는다
  c = 가짜Claude({ acc1: '로그인', acc2: '한도' }); B = API가짜();
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정: api.CLAUDE검수설정('high', 'claude-opus-5-5'), 실행: c.실행, 계정들: 두계정, API길: 새길(), API부르기: B.API부르기 }), /Claude login 필요/);
  assert.equal(B.부름.length, 0);

  // GB2: 계정 목록을 다 확인하지 못했으면(전체확인됨: false) 한 계정이 한도여도 무료 API · 생략으로 넘기지 않는다
  c = 가짜Claude(다한도); B = API가짜('소진'); const 알림 = [];
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정, 전체확인됨: false, API길: 새길(), API부르기: B.API부르기, 알리기: m => 알림.push(m) }),
    e => !생략인가(e) && /모두 확인하지 못해/.test(e.message));
  assert.equal(B.부름.length, 0);
  // 계정을 주입하지 않은 기본 실행: 시험에서는 구독 폴더를 읽지 않아 전체확인됨이 거짓이다 — 경고를 남기고 넘기지 않는다
  c = 가짜Claude({ 기본: '한도' }); B = API가짜(); 알림.length = 0;
  const 저장 = { subs: process.env.SYNK_CLAUDE_SUBS_DIR, cfg: process.env.CLAUDE_CONFIG_DIR };
  delete process.env.SYNK_CLAUDE_SUBS_DIR; delete process.env.CLAUDE_CONFIG_DIR;
  try {
    await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, API길: 새길(), API부르기: B.API부르기, 알리기: m => 알림.push(m) }), e => !생략인가(e));
  } finally {
    if (저장.subs !== undefined) process.env.SYNK_CLAUDE_SUBS_DIR = 저장.subs;
    if (저장.cfg !== undefined) process.env.CLAUDE_CONFIG_DIR = 저장.cfg;
  }
  assert.equal(B.부름.length, 0);
  assert.ok(알림.some(m => /모두 확인하지 못했다/.test(m)), 알림.join('\n'));

  // CA4: 무료 API에 바란 추론을 넘기되, 결과의 수준은 실제 적용값 API 기본
  c = 가짜Claude(다한도); const 받은 = [];
  const r = await api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정, API길: 새길(),
    API부르기: a => { 받은.push(a); return api.CLAUDE_API부르기({ ...a, 부르기: async b => ({ text: '{"findings":[]}', selectedModel: 'claude-opus-5-5 (무료 API 크레딧 · 무료1)', usage: null, 키이름: '무료1', 추정USD: 0.1, 받은추론: b.추론 }) }); } });
  assert.equal(받은[0].추론, 설정.추론);
  assert.equal(r.수준, 'API 기본');
  assert.deepEqual(r.API크레딧, { 조직: '무료1', 어림USD: 0.1, 정산: true, 추론미지정: true, 요청추론: 설정.추론 });
});

test('CA4 무료 API로 받은 Claude 묶음은 결과 수준 칸에 실제 적용값 API 기본을 적는다', async t => {
  const api = await tool();
  const r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const x = await api.준비하기({ 이름: 'claude-api-level', 폴더: path.join(r.뿌리, 'claude-api-level'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Gemini', 바탕: r.바탕, 정책판: 9 });
  await api.Claude보내기(x.폴더, x.목록, { call: async a => ({ ...(await 답하기()(a)), selectedModel: 'claude-opus-5-5 (무료 API 크레딧 · 무료1)', invocationStarted: true, 수준: 'API 기본',
    API크레딧: { 조직: '무료1', 어림USD: 0.1, 정산: true, 추론미지정: true, 요청추론: 'high' } }) });
  const rs = api.결과들읽기(x.폴더, x.목록, 'Claude');
  assert.ok(rs.length > 0 && rs.every(y => y.상태 === '읽음' && y.수준 === 'API 기본' && y.API크레딧.추론미지정 === true && y.모델 === 'claude-opus-5-5 (무료 API 크레딧 · 무료1)'), JSON.stringify(rs.map(y => [y.수준, y.모델])));
  // CA4(r2): 무료 API로 받은 Claude 자리도 필수 Claude로 차서 검수확인 · 집계를 통과한다
  await api.GPT보내기(x.폴더, x.목록, { call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(x.폴더).사유, []);
  assert.equal(api.집계하기(x.목록, [], api.지적표읽기(x.폴더), api.결과들읽기(x.폴더, x.목록, 'GPT'), rs, []).배포조건충족, true);
});

test('CA1 필수 GPT · Claude가 모두 한도 생략이면 실제로 읽은 검수자가 없어 검수확인 · 집계 모두 통과가 아니다', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const x = await api.준비하기({ 이름: 'both-skip', 폴더: path.join(r.뿌리, 'both-skip'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Gemini', 바탕: r.바탕, 정책판: 9 });
  await api.GPT보내기(x.폴더, x.목록, { 몫: async () => null, call: async () => { throw Object.assign(new Error(증명.GPT한도생략문장), { invocationStarted: false, 몫: { 앞: null, 뒤: null } }); } });
  await api.Claude보내기(x.폴더, x.목록, { call: async () => { throw Object.assign(new Error(`${api.CLAUDE한도생략문장} — 구독 2개 한도 · 무료 API: 무료1:크레딧소진`), { invocationStarted: false }); } });
  const G = api.결과들읽기(x.폴더, x.목록, 'GPT'), C = api.결과들읽기(x.폴더, x.목록, 'Claude');
  assert.ok(C.every(y => y.상태 === '막힘' && 증명.CLAUDE한도생략증거(y.차단증거)), 'Claude 막힘이 생략 증거로 남는다');
  const 확인 = api.검수확인(x.폴더);
  assert.equal(확인.통과, false);
  assert.ok(확인.사유.includes(api.검수자없음사유), 확인.사유.join(' / '));
  const 집계 = api.집계하기(x.목록, [], api.지적표읽기(x.폴더), G, C, []);
  assert.equal(집계.배포조건충족, false);
  assert.ok(집계.조건.includes(api.검수자없음사유), 집계.조건.join(' / '));
  // 한쪽이라도 실제로 읽으면 생략 자리는 그대로 생략으로 통과한다
  await api.GPT보내기(x.폴더, x.목록, { 다시: true, call: 답하기(), 몫: 몫충분 });
  assert.deepEqual(api.검수확인(x.폴더).사유, []);
  assert.equal(api.집계하기(x.목록, [], api.지적표읽기(x.폴더), api.결과들읽기(x.폴더, x.목록, 'GPT'), C, []).배포조건충족, true);
});

test('GA2 Claude 한도 생략은 Claude P1 다시 검수를 닫지 못하고, --끝판 확인도 실제 Claude 답 없이는 닫히지 않는다', async t => {
  const api = await tool();
  const r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const 생략call = async () => { throw Object.assign(new Error(`${api.CLAUDE한도생략문장} — 구독 2개 한도 · 무료 API: 무료1:크레딧소진`), { invocationStarted: false }); };
  // 1) Claude가 낸 P1을 반영 → 다시 검수에서 Claude가 생략 → 그 P1은 풀림으로 닫히지 않는다(판 10 봉인 재생)
  const 처음 = await api.준비하기({ 이름: 'claude-p1', 폴더: path.join(r.뿌리, 'claude-p1'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'GPT', 정책판: 10, 바탕: r.바탕 });
  await api.GPT보내기(처음.폴더, 처음.목록, { call: 답하기(), 몫: 몫충분 });
  await api.Claude보내기(처음.폴더, 처음.목록, { call: 답하기([지적하나('a.js:1')]) });
  const 번호 = api.지적표읽기(처음.폴더).지적.find(x => x.출처 === 'Claude').번호;
  api.지적표고치기(처음.폴더, s => api.처리하기(s, [`${번호}=반영`])); r.쓰기('a.js', 'a=3\n');
  const 다시 = await api.다시하기({ 이름: 'claude-p1-again', 폴더: path.join(r.뿌리, 'claude-p1-again'), 앞: 처음.폴더 });
  assert.ok(다시.목록.검수자들.includes('Claude'), JSON.stringify(다시.목록.검수자들));
  for (const w of 다시.목록.검수자들.filter(w => w !== 'Claude')) await api.검수보내기(w, 다시.폴더, 다시.목록, { call: 다시답하기(), 몫: 몫충분 });
  await api.Claude보내기(다시.폴더, 다시.목록, { call: 생략call });
  const 확인 = api.검수확인(다시.폴더);
  assert.equal(확인.통과, false);
  assert.match(확인.사유.join(' / '), new RegExp(`${번호} P1 미해결`));
  const 대상 = 확인.다시.flatMap(g => g.대상).find(x => x.출처 === 'Claude');
  assert.ok(대상 && 대상.풀림 !== true && 대상.누구 !== 'Claude(한도 생략)', JSON.stringify(대상));

  // 2) --끝판: GPT 지적을 고친 끝 판을 Claude가 봐야 하는데 Claude가 생략이면 닫히지 않는다
  const r2 = 임시저장소(t, { 'a.js': 'a=1\n' }); r2.쓰기('a.js', 'a=2\n');
  const 첫 = await api.준비하기({ 이름: 'final-skip', 폴더: path.join(r2.뿌리, 'final-skip'), 저장소: r2.저장소, 종류: '백엔드', 작성자: 'GPT', 정책판: 10, 바탕: r2.바탕 });
  await api.GPT보내기(첫.폴더, 첫.목록, { call: 답하기([지적하나('a.js:1')]), 몫: 몫충분 });
  await api.Claude보내기(첫.폴더, 첫.목록, { call: 답하기() });
  const G번호 = api.지적표읽기(첫.폴더).지적.find(x => x.출처 === 'GPT').번호;
  api.지적표고치기(첫.폴더, s => api.처리하기(s, [`${G번호}=반영`])); r2.쓰기('a.js', 'a=3\n');
  const 끝 = await api.다시하기({ 이름: 'final-skip-end', 폴더: path.join(r2.뿌리, 'final-skip-end'), 앞: 첫.폴더, 끝판: true });
  assert.ok(끝.목록.검수자들.includes('Claude'), JSON.stringify(끝.목록.검수자들));
  await api.GPT보내기(끝.폴더, 끝.목록, { call: 다시답하기(), 몫: 몫충분 });
  await api.Claude보내기(끝.폴더, 끝.목록, { call: 생략call });
  const 끝확인 = api.검수확인(끝.폴더);
  assert.equal(끝확인.통과, false);
  assert.match(끝확인.사유.join(' / '), /끝 판 Claude 확인이 한도 생략으로 비었다/);
  const 끝집계 = api.집계하기(끝.목록, [], api.지적표읽기(끝.폴더), api.결과들읽기(끝.폴더, 끝.목록, 'GPT'), api.결과들읽기(끝.폴더, 끝.목록, 'Claude'), []);
  assert.ok(끝집계.조건.some(x => /끝 판 Claude 확인 전/.test(x)), 끝집계.조건.join(' / '));
  // 실제 Claude 답을 받으면 닫힌다
  await api.Claude보내기(끝.폴더, 끝.목록, { call: 다시답하기() });
  assert.deepEqual(api.검수확인(끝.폴더).사유, []);
});

// ── 12-03 2차 재검수(r2) 반영: 묶음마다 누가 읽었는지로 「읽은 검수자 없음」을 따지고, 우연한 생략 문장은 생략이 아니다 ──
const GPT생략call = 증명 => async () => { throw Object.assign(new Error(증명.GPT한도생략문장), { invocationStarted: false, 몫: { 앞: null, 뒤: null } }); };
const Claude생략call = api => async () => { throw Object.assign(new Error(`${api.CLAUDE한도생략문장} — 구독 2개 한도 · 무료 API: 무료1:크레딧소진`), { invocationStarted: false }); };

test('GA1(r2) 묶음마다 누군가 끝까지 읽었으면 GPT · Claude가 서로 다른 묶음에서 생략돼도 통과, 아무도 안 읽은 묶음이 남으면 막는다', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const r = 임시저장소(t, { 'a.js': 'a=1\n', 'b.js': 'b=1\n' });
  r.쓰기('a.js', `a=${JSON.stringify('가'.repeat(6000))}\n`); r.쓰기('b.js', `b=${JSON.stringify('나'.repeat(6000))}\n`);
  const 준비 = 이름 => api.준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Gemini', 바탕: r.바탕, 정책판: 9, 크기: 30000 });
  const 집계 = x => api.집계하기(x.목록, [], api.지적표읽기(x.폴더), api.결과들읽기(x.폴더, x.목록, 'GPT'), api.결과들읽기(x.폴더, x.목록, 'Claude'), []);

  // GPT는 A를 읽고 B는 한도 생략, Claude는 A가 한도 생략이고 B를 읽음 → 모든 묶음이 실제로 읽혔다
  const x = await 준비('split-read');
  assert.deepEqual(x.목록.묶음.map(b => b.이름), ['A', 'B']);
  await api.GPT보내기(x.폴더, x.목록, { 고른: ['A'], call: 답하기(), 몫: 몫충분 });
  await api.GPT보내기(x.폴더, x.목록, { 고른: ['B'], call: GPT생략call(증명), 몫: async () => null });
  await api.Claude보내기(x.폴더, x.목록, { 고른: ['A'], call: Claude생략call(api) });
  await api.Claude보내기(x.폴더, x.목록, { 고른: ['B'], call: 답하기() });
  assert.deepEqual(api.검수확인(x.폴더).사유, []);
  const 집계x = 집계(x);
  assert.equal(집계x.배포조건충족, true, 집계x.조건.join(' / '));

  // GPT는 A를 읽고 B는 생략, Claude는 A · B 모두 생략 → B는 아무도 읽지 않았다
  const y = await 준비('b-unread');
  await api.GPT보내기(y.폴더, y.목록, { 고른: ['A'], call: 답하기(), 몫: 몫충분 });
  await api.GPT보내기(y.폴더, y.목록, { 고른: ['B'], call: GPT생략call(증명), 몫: async () => null });
  await api.Claude보내기(y.폴더, y.목록, { call: Claude생략call(api) });
  const 확인y = api.검수확인(y.폴더);
  assert.equal(확인y.통과, false);
  assert.ok(확인y.사유.includes(api.검수자없음사유), 확인y.사유.join(' / '));
  const 집계y = 집계(y);
  assert.equal(집계y.배포조건충족, false);
  assert.ok(집계y.조건.includes(api.검수자없음사유), 집계y.조건.join(' / '));
});

test('GA4(r2) 단건 실행기가 우연히 생략 문장으로 시작하는 오류를 내도 --API크레딧안씀 · 계정 미확인 · 무료 API 401이면 생략 증거가 아니다', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const saved = process.env.SYNK_CLAUDE_REVIEW_MODEL;
  delete process.env.SYNK_CLAUDE_REVIEW_MODEL;
  t.after(() => { if (saved !== undefined) process.env.SYNK_CLAUDE_REVIEW_MODEL = saved; });
  const r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const 실행 = async () => { throw new Error(api.CLAUDE한도생략문장); };
  const API401 = async () => { throw Object.assign(new Error('무료1: HTTP 401 invalid x-api-key'), { code: '클로드키_요청실패' }); };
  const 경우들 = [
    ['no-api', { API길: null }],
    ['not-all-accounts', { 전체확인됨: false, API길: { 실패: false, 까닭: null }, API부르기: async () => assert.fail('계정을 다 확인하지 못했으면 무료 API로 넘기지 않는다') }],
    ['api-401', { API길: { 실패: false, 까닭: null }, API부르기: API401 }],
  ];
  for (const [이름, 덧] of 경우들) {
    const x = await api.준비하기({ 이름, 폴더: path.join(r.뿌리, 이름), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Gemini', 바탕: r.바탕, 정책판: 9 });
    await api.GPT보내기(x.폴더, x.목록, { call: 답하기(), 몫: 몫충분 });
    await api.Claude보내기(x.폴더, x.목록, { call: a => api.CLAUDE부르기({ ...a, 실행, 계정들: 두계정, ...덧 }) });
    const C = api.결과들읽기(x.폴더, x.목록, 'Claude');
    assert.ok(C.length > 0 && C.every(y => y.상태 === '막힘' && y.차단증거?.종류 === '한도'), `${이름}: ${JSON.stringify(C.map(y => [y.상태, y.차단증거]))}`);
    for (const y of C) {
      assert.ok(!String(y.실패원문).startsWith(api.CLAUDE한도생략문장), `${이름}: ${y.실패원문}`);
      assert.equal(증명.CLAUDE한도생략증거(증명.막힘증거('Claude', y.실패원문)), false, 이름);
      assert.equal(증명.CLAUDE한도생략증거(y.차단증거), false, 이름);
    }
    const 확인 = api.검수확인(x.폴더);
    assert.equal(확인.통과, false, 이름);
    assert.match(확인.사유.join(' / '), /필수 Claude 검수 미완료/, 이름);
  }
});

test('CA1(r2) 다시 검수 고리에서 GPT · Claude가 모두 한도 생략이면 검수확인 · 집계가 읽은 검수자 없음으로 막는다', async t => {
  const api = await tool(), 증명 = await import(pathToFileURL(path.join(root, 'tools/lib/검수증명.mjs')));
  const r = 임시저장소(t, { 'a.js': 'a=1\n' }); r.쓰기('a.js', 'a=2\n');
  const x = await api.준비하기({ 이름: 'again-both', 폴더: path.join(r.뿌리, 'again-both'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Gemini', 바탕: r.바탕, 정책판: 9 });
  await api.GPT보내기(x.폴더, x.목록, { call: 답하기(), 몫: 몫충분 });
  await api.Claude보내기(x.폴더, x.목록, { call: 답하기() });
  r.쓰기('a.js', 'a=2 // 이름 고침\n');
  const y = await api.다시하기({ 이름: 'again-both-2', 폴더: path.join(r.뿌리, 'again-both-2'), 앞: x.폴더, 함께올림: '시험' });
  assert.deepEqual(y.목록.검수자들, ['GPT', 'Claude']);
  await api.GPT보내기(y.폴더, y.목록, { call: GPT생략call(증명), 몫: async () => null });
  await api.Claude보내기(y.폴더, y.목록, { call: Claude생략call(api) });
  const 확인 = api.검수확인(y.폴더);
  assert.equal(확인.통과, false);
  assert.ok(확인.사유.some(x => x.includes(api.검수자없음사유)), 확인.사유.join(' / '));
  const 집계 = api.집계하기(y.목록, [], api.지적표읽기(y.폴더), api.결과들읽기(y.폴더, y.목록, 'GPT'), api.결과들읽기(y.폴더, y.목록, 'Claude'), []);
  assert.equal(집계.배포조건충족, false);
  assert.ok(집계.조건.includes(api.검수자없음사유), 집계.조건.join(' / '));
});

test('CA2(r2) Claude 단독 자리(Gemini 화면 페이블생략 · Claude 단독 다시 고리)에서 Claude만 한도 생략이면 읽은 검수자 없음으로 막는다', async t => {
  const api = await tool();
  const r = 임시저장소(t, { 'a.js': 'a=1\n', 'ui.html': '<p>hi</p>\n' });
  r.쓰기('a.js', 'a=2\n'); r.쓰기('ui.html', '<p>hello</p>\n');
  const 집계 = x => api.집계하기(x.목록, [], api.지적표읽기(x.폴더), api.결과들읽기(x.폴더, x.목록, 'GPT'), api.결과들읽기(x.폴더, x.목록, 'Claude'), []);

  // 1) Gemini 화면 --페이블생략: 필수는 Claude 하나
  const u = await api.준비하기({ 이름: 'gem-ui-skip-out', 폴더: path.join(r.뿌리, 'gem-ui-skip-out'), 저장소: r.저장소, 종류: '화면', 작성자: 'Gemini', 바탕: r.바탕, 정책판: 9, 페이블생략: '문구 오타' });
  assert.deepEqual(u.목록.정책.필수, ['Claude']);
  await api.Claude보내기(u.폴더, u.목록, { call: Claude생략call(api) });
  const 확인u = api.검수확인(u.폴더);
  assert.equal(확인u.통과, false);
  assert.ok(확인u.사유.includes(api.검수자없음사유), 확인u.사유.join(' / '));
  const 집계u = 집계(u);
  assert.equal(집계u.배포조건충족, false);
  assert.ok(집계u.조건.includes(api.검수자없음사유), 집계u.조건.join(' / '));

  // 2) Claude 단독 다시 고리: Claude가 낸 지적만 다시 보는데 Claude가 한도 생략
  const x = await api.준비하기({ 이름: 'claude-only-again', 폴더: path.join(r.뿌리, 'claude-only-again'), 저장소: r.저장소, 종류: '백엔드', 작성자: 'Gemini', 바탕: r.바탕, 정책판: 9 });
  await api.GPT보내기(x.폴더, x.목록, { call: 답하기(), 몫: 몫충분 });
  await api.Claude보내기(x.폴더, x.목록, { call: 답하기([지적하나('a.js:1')]) });
  const 번호 = api.지적표읽기(x.폴더).지적.find(y => y.출처 === 'Claude').번호;
  api.지적표고치기(x.폴더, s => api.처리하기(s, [`${번호}=반영`])); r.쓰기('a.js', 'a=3\n');
  const y = await api.다시하기({ 이름: 'claude-only-again-2', 폴더: path.join(r.뿌리, 'claude-only-again-2'), 앞: x.폴더 });
  assert.deepEqual(y.목록.검수자들, ['Claude']);
  await api.Claude보내기(y.폴더, y.목록, { call: Claude생략call(api) });
  const 확인y = api.검수확인(y.폴더);
  assert.equal(확인y.통과, false);
  assert.ok(확인y.사유.some(x => x.includes(api.검수자없음사유)), 확인y.사유.join(' / '));
  const 집계y = 집계(y);
  assert.equal(집계y.배포조건충족, false);
  assert.ok(집계y.조건.includes(api.검수자없음사유), 집계y.조건.join(' / '));
});

// ── 트랙 A r2: 아스트라 GA3 · 카본 A3 · A5 · A9 — Claude 검수의 계정 폴더 격리 · 배타 세션 · 점유 분리 ──
test('Claude 단건 검수: 수명이 넉넉하면 refreshToken 없는 격리 폴더, 검수 시간보다 짧거나 로그인 파일이 없으면 배타 세션, 점유 중이면 계정점유로 비켜 선다', async t => {
  const api = await tool();
  const { acquireAuthLock, acquireActiveSession } = require('../desktop/src/claude-auth-lock.cjs');
  const 저장bin = process.env.CLAUDE_BIN;
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-claude-lock-review-'));
  t.after(() => {
    if (저장bin === undefined) delete process.env.CLAUDE_BIN; else process.env.CLAUDE_BIN = 저장bin;
    fs.rmSync(임시, { recursive: true, force: true });
  });
  const 기록 = path.join(임시, 'log.jsonl');
  const 가짜 = path.join(임시, 'fake-claude.cjs');
  fs.writeFileSync(가짜, `
const fs = require('node:fs'), path = require('node:path');
const args = process.argv.slice(2);
const dir = process.env.CLAUDE_CONFIG_DIR || null;
let creds = null;
try { creds = JSON.parse(fs.readFileSync(path.join(dir, '.credentials.json'), 'utf8')).claudeAiOauth; } catch {}
const auth = args.includes('auth');
fs.appendFileSync(${JSON.stringify(기록)}, JSON.stringify({ cmd: auth ? 'auth' : 'print', dir, refreshToken: creds ? creds.refreshToken : null }) + '\\n');
if (auth) { process.stdout.write(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'max' })); return; }
const model = args[args.indexOf('--model') + 1];
process.stdin.resume();
process.stdin.on('end', () => process.stdout.write(JSON.stringify({ is_error: false, modelUsage: { [model]: { inputTokens: 1, outputTokens: 1 } }, structured_output: { ok: true } })));
`);
  process.env.CLAUDE_BIN = 가짜;
  const 기록읽기 = () => { const 줄 = fs.existsSync(기록) ? fs.readFileSync(기록, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : []; fs.rmSync(기록, { force: true }); return 줄; };
  const 계정폴더 = (이름, 남은ms) => {
    const dir = path.join(임시, 이름);
    fs.mkdirSync(dir, { recursive: true });
    if (남은ms != null) fs.writeFileSync(path.join(dir, '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: 'AT', refreshToken: 'RT-원본', expiresAt: Date.now() + 남은ms } }));
    return dir;
  };
  const 락비었나 = async dir => { const l = await acquireAuthLock(dir, { purpose: 'probe', waitForSessions: false, timeoutMs: 200 }); if (l.ok) await l.release(); return l.ok; };
  const 부르기 = (configDir, timeoutMs, 인증옵션 = null) => api.CLAUDE단건부르기({ 모델: 'claude-opus-5-5', 추론: 'high', prompt: '자료', schema: api.답꼴, timeoutMs, configDir, 관리정책검사: () => {}, 인증옵션 });

  // 1) 수명 2시간 · 검수 1분 → 격리 폴더(refreshToken 빈 값)로만 돌고 원본은 그대로다.
  const 넉넉 = 계정폴더('넉넉', 2 * 3600e3);
  await 부르기(넉넉, 60_000);
  let 줄 = 기록읽기();
  assert.equal(줄.length, 2);
  assert.ok(줄.every(x => x.dir !== 넉넉 && x.refreshToken === ''), JSON.stringify(줄));
  assert.ok(줄.every(x => !fs.existsSync(x.dir)), '격리 폴더는 끝나면 지운다');
  assert.equal(JSON.parse(fs.readFileSync(path.join(넉넉, '.credentials.json'), 'utf8')).claudeAiOauth.refreshToken, 'RT-원본');

  // 2) 같은 계정이어도 검수 시간(3시간)이 남은 수명보다 길면 격리하지 않고 원본 폴더를 배타 세션으로 쓴 뒤 놓는다.
  await 부르기(넉넉, 3 * 3600e3);
  줄 = 기록읽기();
  assert.ok(줄.length === 2 && 줄.every(x => x.dir === 넉넉 && x.refreshToken === 'RT-원본'), JSON.stringify(줄));
  assert.ok(fs.existsSync(path.join(넉넉, '.synk-auth-locks')), '배타 세션을 공용 락 DB에 올렸다');
  assert.equal(await 락비었나(넉넉), true);

  // 3) 로그인 파일이 없는 폴더(macOS Keychain)도 배타 세션으로 등록하고 놓는다.
  const 키체인 = 계정폴더('키체인', null);
  await 부르기(키체인, 60_000);
  줄 = 기록읽기();
  assert.ok(줄.length === 2 && 줄.every(x => x.dir === 키체인), JSON.stringify(줄));
  assert.ok(fs.existsSync(path.join(키체인, '.synk-auth-locks')));
  assert.equal(await 락비었나(키체인), true);

  // 4) 다른 작업이 배타 세션을 쥐고 있으면 아무것도 부르지 않고 계정점유로 비켜 선다(로그인 필요가 아니다).
  const 남 = await acquireActiveSession(키체인, { purpose: 'other-task', exclusive: true });
  try {
    await assert.rejects(부르기(키체인, 60_000, { timeoutMs: 300 }), e => e.계정점유 === true && /계정 폴더 점유 중/.test(e.message) && !/login 필요/.test(e.message));
    assert.equal(기록읽기().length, 0);
  } finally { await 남.release(); }
});

test('Claude 검수 순환: 계정점유는 한도 생략도 무료 API 전환도 아니고 다음 구독 계정으로 넘긴다', async () => {
  const api = await tool();
  const 꼴 = api.답꼴, 글 = '자료 끝 표식: END_X', 설정 = api.CLAUDE검수설정();
  const 점유 = () => Object.assign(new Error('Claude 계정 폴더 점유 중 — 이 계정 폴더를 다른 작업이 쓰고 있어 비켜 섰다(busy) — 어느 자료도 보내지 않았다'), { 계정점유: true });
  const 표 = 점유표 => {
    const 부름 = [];
    const 실행 = async a => {
      부름.push(`${a.계정이름}:${a.모델}`);
      const 할것 = 점유표[`${a.계정이름}:${a.모델}`] || 점유표[a.계정이름] || 'ok';
      if (할것 === '점유') throw 점유();
      if (할것 === '한도') throw Claude한도();
      return { ...(await 답하기()(a)), selectedModel: `${a.모델}-${a.추론}`, invocationStarted: true };
    };
    return { 실행, 부름 };
  };
  // acc1 점유 → acc2 Fable 성공, 알림은 점유로 구분한다.
  let c = 표({ acc1: '점유' }); const 알림 = [];
  const r = await api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정, 알리기: m => 알림.push(m) });
  assert.deepEqual(c.부름, ['acc1:claude-fable-5-2', 'acc2:claude-fable-5-2']);
  assert.equal(r.selectedModel, 'claude-fable-5-2-high · acc2');
  assert.ok(알림.includes('Claude 계정 점유 중(acc1) — 다음 구독 계정으로 넘어간다'), JSON.stringify(알림));
  // 모두 점유면 한도 생략이 아니라 점유 오류 그대로 끝나고 무료 API는 부르지 않는다.
  c = 표({ acc1: '점유', acc2: '점유' }); let A = API가짜();
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정, API길: { 실패: false, 까닭: null }, API부르기: A.API부르기 }),
    e => e.계정점유 === true && !e.message.includes(api.CLAUDE한도생략문장));
  assert.equal(A.부름.length, 0);
  // Opus 대체 단계에서 점유된 계정도 몫을 모르는 계정으로 두어 무료 API로 넘기지 않는다.
  c = 표({ 'acc1:claude-fable-5-2': '한도', 'acc2:claude-fable-5-2': '한도', 'acc1:claude-opus-5-5': '한도', 'acc2:claude-opus-5-5': '점유' }); A = API가짜();
  await assert.rejects(() => api.CLAUDE부르기({ prompt: 글, schema: 꼴, 설정, 실행: c.실행, 계정들: 두계정, API길: { 실패: false, 까닭: null }, API부르기: A.API부르기 }),
    e => e.계정점유 === true);
  assert.equal(A.부름.length, 0);
});

// ── 트랙 A r3: 카본 A3 — 격리 폴더 인증 확인이 조기 철회로 실패하면 원본 폴더 배타 세션으로 한 번 다시 확인한다 ──
test('Claude 단건 검수: 격리 폴더 auth status가 로그인 오류로 끝나면 격리 폴더를 지우고 배타 세션을 잡아 원본 폴더로 한 번 폴백해 통과한다', async t => {
  const api = await tool();
  const { acquireAuthLock, acquireActiveSession } = require('../desktop/src/claude-auth-lock.cjs');
  const 저장bin = process.env.CLAUDE_BIN;
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-claude-revoke-review-'));
  t.after(() => {
    if (저장bin === undefined) delete process.env.CLAUDE_BIN; else process.env.CLAUDE_BIN = 저장bin;
    fs.rmSync(임시, { recursive: true, force: true });
  });
  const 기록 = path.join(임시, 'log.jsonl');
  const 가짜 = path.join(임시, 'fake-claude.cjs');
  // 격리 폴더(refreshToken 빈 값)의 auth status는 조기 철회로 로그인 없음, 원본 폴더는 로그인돼 있다.
  fs.writeFileSync(가짜, `
const fs = require('node:fs'), path = require('node:path');
const args = process.argv.slice(2);
const dir = process.env.CLAUDE_CONFIG_DIR || null;
let creds = null;
try { creds = JSON.parse(fs.readFileSync(path.join(dir, '.credentials.json'), 'utf8')).claudeAiOauth; } catch {}
const auth = args.includes('auth');
fs.appendFileSync(${JSON.stringify(기록)}, JSON.stringify({ cmd: auth ? 'auth' : 'print', dir, refreshToken: creds ? creds.refreshToken : null }) + '\\n');
if (auth) {
  const 격리 = !creds || creds.refreshToken === '';
  process.stdout.write(JSON.stringify(격리 ? { loggedIn: false } : { loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'max' }));
  return;
}
const model = args[args.indexOf('--model') + 1];
process.stdin.resume();
process.stdin.on('end', () => process.stdout.write(JSON.stringify({ is_error: false, modelUsage: { [model]: { inputTokens: 1, outputTokens: 1 } }, structured_output: { ok: true } })));
`);
  process.env.CLAUDE_BIN = 가짜;
  const dir = path.join(임시, '계정');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: 'AT', refreshToken: 'RT-원본', expiresAt: Date.now() + 2 * 3600e3 } }));
  const 부르기 = (인증옵션 = null) => api.CLAUDE단건부르기({ 모델: 'claude-opus-5-5', 추론: 'high', prompt: '자료', schema: api.답꼴, timeoutMs: 60_000, configDir: dir, 관리정책검사: () => {}, 인증옵션 });
  const 기록읽기 = () => { const 줄 = fs.existsSync(기록) ? fs.readFileSync(기록, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : []; fs.rmSync(기록, { force: true }); return 줄; };

  const r = await 부르기();
  assert.equal(JSON.parse(r.text).ok, true);
  const 줄 = 기록읽기();
  assert.deepEqual(줄.map(x => x.cmd), ['auth', 'auth', 'print'], JSON.stringify(줄));
  assert.ok(줄[0].dir !== dir && 줄[0].refreshToken === '', '첫 확인은 격리 폴더');
  assert.equal(fs.existsSync(줄[0].dir), false, '격리 폴더는 폴백 전에 지운다');
  assert.ok(줄.slice(1).every(x => x.dir === dir && x.refreshToken === 'RT-원본'), '폴백 확인과 실제 호출은 원본 폴더');
  assert.ok(fs.existsSync(path.join(dir, '.synk-auth-locks')), '원본 폴더는 배타 세션으로 올렸다');
  const l = await acquireAuthLock(dir, { purpose: 'probe', waitForSessions: false, timeoutMs: 200 });
  assert.equal(l.ok, true, '끝나면 배타 세션을 놓는다');
  await l.release();

  // 다른 작업이 원본 폴더를 쥐고 있으면 폴백하지 않고 계정점유로 비켜 서며 claude -p는 부르지 않는다.
  const 남 = await acquireActiveSession(dir, { purpose: 'other-task', exclusive: true });
  try {
    await assert.rejects(부르기({ timeoutMs: 300 }), e => e.계정점유 === true && /계정 폴더 점유 중/.test(e.message));
    assert.deepEqual(기록읽기().map(x => x.cmd), ['auth']);
  } finally { await 남.release(); }
});
