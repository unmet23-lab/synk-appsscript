'use strict';
// tools/윈도우무대시험.js — 원격 오푸스 워커 · 일꾼 서버 무대 시험을 GitHub 윈도우 러너에서 나눠 도는 몰이(12-17).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const 무대 = require('../tools/윈도우무대시험.js');

const ROOT = path.join(__dirname, '..');

test('목록 — 무대 도우미를 쓰는 시험 파일은 모두 덧 없이 목록에 있고, 목록의 파일과 띄움 경로는 저장소에 있다', () => {
  const 목록 = 무대.목록읽기(ROOT);
  const 경로들 = 목록.파일.map((x) => x.경로);
  // 도우미(tests/lib/원격오푸스워커_무대.js)를 부르는 시험이 목록에 빠지면 윈도우 CI가 그 시험의 윈도우 갈래를 못 본다.
  // require(…) · import … from · import(…) · 맨 import로 부르는 줄만 센다 — 주석 줄이나 글 속에 경로만 적힌 줄은 부르는 것이 아니다(12-17 검수)
  const 부름 = /(?:\brequire\s*\(\s*|\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)['"`]\.\/lib\/원격오푸스워커_무대(?:\.js)?['"`]/;
  const 부르나 = (글) => String(글).split('\n').some((줄) => !/^\s*(?:\/\/|\/\*|\*)/.test(줄) && 부름.test(줄));
  // 예시 경로는 조각으로 이어 만든다 — 이 파일의 원문에 부르는 꼴이 그대로 나오면 이 파일이 도우미를 쓰는 것으로 잡힌다
  const 길 = ['.', 'lib', '원격오푸스워커_무대'].join('/');
  for (const 줄 of [`const 무대 = require('${길}');`, `import 무대 from '${길}.js';`, `const 무대 = await import("${길}.js");`, `import '${길}.js';`]) {
    assert.equal(부르나(줄), true, 줄);
  }
  for (const 줄 of [`// 이전 경로는 '${길}.js'였다.`, ` * 예: require('${길}.js')`, `const 설명 = '도우미는 ${길}.js다';`]) assert.equal(부르나(줄), false, 줄);
  // 도우미 이름이 적힌 시험만 git이 골라 준다. 시험 폴더를 통째로 읽으면 어느 시험을 고쳐도 이 파일이 관련 시험으로 붙는다(12-22).
  const 찾기 = spawnSync('git', ['-c', 'core.quotepath=false', 'grep', '-lz', '--fixed-strings', '원격오푸스워커_무대', '--', 'tests/*.test.*'],
    { cwd: ROOT, encoding: 'utf8', windowsHide: true });
  assert.equal(찾기.status, 0, 찾기.stderr);
  const 쓰는것 = 찾기.stdout.split('\0').filter((p) => /^tests\/[^/]+\.test\.[cm]?js$/.test(p))
    .filter((p) => 부르나(fs.readFileSync(path.join(ROOT, p), 'utf8'))).sort();
  assert.ok(쓰는것.length >= 10, `무대 시험이 너무 적다: ${쓰는것.length}`);
  assert.deepEqual(목록.파일.filter((x) => !x.덧).map((x) => x.경로).sort(), 쓰는것);
  // 덧은 무대 시험이 아닌 것만(무대 시험에 덧을 붙이면 위 대조가 그 파일을 놓친다)
  const 덧 = 목록.파일.filter((x) => x.덧).map((x) => x.경로);
  assert.ok(덧.length >= 1 && 덧.every((p) => !쓰는것.includes(p)), `덧에 무대 시험이 섞였다: ${덧.join(', ')}`);
  assert.equal(new Set(경로들).size, 경로들.length);
  for (const p of 경로들) {
    assert.ok(fs.existsSync(path.join(ROOT, p)), `${p}가 없다`);
    // 코어 수 · 메모리로 갈리는 시험은 러너(코어 4개)가 이 PC의 갈래를 못 본다 — 목록에 넣지 않고 이 PC가 돈다
    // (tests/일꾼시험.test.js는 윈도우이면서 코어가 8개 이상일 때만 checkout.workers를 본다)
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, p), 'utf8'), /\b(?:availableParallelism|cpus|totalmem|freemem)\s*(?:\?\.)?\s*\(/, `${p}에 러너와 이 PC에서 갈리는 조건이 있다`);
  }
  for (const p of 목록.띄움) {
    const 앞 = p.includes('*') ? p.slice(0, p.indexOf('*')).replace(/\/$/, '') : p;
    assert.ok(fs.existsSync(path.join(ROOT, 앞)), `띄움 경로 ${p}가 없다`);
  }
  // 무대 도우미와 그것이 부르는 중심 모듈, 몰이와 목록이 바뀌면 그 작업이 뜬다
  for (const p of ['tests/lib/원격오푸스워커_무대.js', 'tools/원격오푸스워커.js', 'tools/오푸스워커.js', 'tools/일꾼서버.js', 'tools/윈도우무대시험.js', 무대.목록파일]) {
    assert.ok(목록.띄움.includes(p), `${p}가 띄움에 없다`);
  }
  assert.ok(목록.허용건너뜀.length >= 1);
});

const 흐름글 = () => fs.readFileSync(path.join(ROOT, '.github/workflows/windows-stage.yml'), 'utf8').replace(/\r\n/g, '\n');

test('windows-stage.yml — push paths는 목록의 파일과 띄움, 이 워크플로 파일을 합한 것과 같고, 동시 실행 묶음이 없다', () => {
  const 목록 = 무대.목록읽기(ROOT);
  const 필터 = require('../tools/원격ci.js').푸시필터(흐름글());
  assert.equal(필터.종류, 'paths', '경로 걸러내기를 읽지 못했다');
  const 바람 = [...목록.파일.map((x) => x.경로), ...목록.띄움, '.github/workflows/windows-stage.yml'];
  assert.equal(new Set(필터.패턴).size, 필터.패턴.length, 'paths에 겹친 줄이 있다');
  assert.deepEqual([...필터.패턴].sort(), [...new Set(바람)].sort());
  // 묶음이 있으면 기다리던 앞 run을 새 run이 바꿔 치워, 앞 push에서 이 PC가 뺀 시험을 아무도 돌지 않는다(12-17 검수)
  assert.doesNotMatch(흐름글(), /^\s*concurrency:/m);
  assert.doesNotMatch(흐름글(), /continue-on-error/);
});

test('목록풀기 — 경로 · 무게 · 겹침 · 글 목록 꼴이 틀리면 던진다', () => {
  const 글 = (파일, 덧 = {}) => JSON.stringify({ 파일, ...덧 });
  assert.deepEqual(무대.목록풀기(글([{ 경로: 'tests/가.test.js', 무게: 3 }], { 허용건너뜀: ['POSIX 권한'] })),
    { 파일: [{ 경로: 'tests/가.test.js', 무게: 3 }], 허용건너뜀: ['POSIX 권한'], 띄움: [] });
  assert.throws(() => 무대.목록풀기(글([])), /파일 목록이 없다/);
  assert.throws(() => 무대.목록풀기(글([{ 경로: 'tools/가.js', 무게: 1 }])), /경로가 틀렸다/);
  assert.throws(() => 무대.목록풀기(글([{ 경로: 'tests\\가.test.js', 무게: 1 }])), /경로가 틀렸다/);
  assert.throws(() => 무대.목록풀기(글([{ 경로: 'tests/가.test.js', 무게: -1 }])), /무게가 틀렸다/);
  assert.deepEqual(무대.목록풀기(글([{ 경로: 'tests/가.test.js', 무게: 3, 덧: true }])).파일, [{ 경로: 'tests/가.test.js', 무게: 3, 덧: true }]);
  assert.throws(() => 무대.목록풀기(글([{ 경로: 'tests/가.test.js', 무게: 3, 덧: '예' }])), /덧이 true가 아니다/);
  assert.throws(() => 무대.목록풀기(글([{ 경로: 'tests/가.test.js', 무게: 1 }, { 경로: 'tests/가.test.js', 무게: 2 }])), /두 번/);
  assert.throws(() => 무대.목록풀기(글([{ 경로: 'tests/가.test.js', 무게: 1 }], { 띄움: ['tools/a.js', ''] })), /띄움이 글 목록이 아니다/);
});

test('나누기 — 몫마다 같은 답을 내고 파일은 꼭 한 몫에만 들며, 무거운 파일부터 가장 가벼운 몫에 넣는다', () => {
  const { 파일 } = 무대.목록읽기(ROOT);
  for (let 수 = 1; 수 <= 6; 수++) {
    const 몫 = 무대.나누기(파일, 수);
    assert.equal(몫.length, 수);
    const 모두 = 몫.flatMap((x) => x.파일);
    assert.deepEqual([...모두].sort(), 파일.map((x) => x.경로).sort(), `${수}몫에 빠지거나 겹친 파일이 있다`);
    assert.deepEqual(무대.나누기([...파일].reverse(), 수), 몫, '목록 차례가 달라도 같은 답이다');
  }
  const 몫 = 무대.나누기([{ 경로: 'tests/a.test.js', 무게: 100 }, { 경로: 'tests/b.test.js', 무게: 60 }, { 경로: 'tests/c.test.js', 무게: 50 }, { 경로: 'tests/d.test.js', 무게: 0 }], 2);
  assert.deepEqual(몫.map((x) => x.파일), [['tests/a.test.js', 'tests/d.test.js'], ['tests/b.test.js', 'tests/c.test.js']]);
  assert.deepEqual(몫.map((x) => x.무게), [110, 120], '파일마다 띄우는 몫 5를 더한다');
  assert.throws(() => 무대.나누기(파일, 0), /나눌 수/);
});

const TAP = (줄들, { tests, pass, fail = 0, cancelled = 0, skipped = 0, todo = 0 }) => ['TAP version 13', ...줄들, `1..${tests}`, `# tests ${tests}`, '# suites 0',
  `# pass ${pass}`, `# fail ${fail}`, `# cancelled ${cancelled}`, `# skipped ${skipped}`, `# todo ${todo}`, '# duration_ms 12'].join('\n');

test('tap판정 — 종료 0 · 실패 0 · 취소 0 · 시험 1개 이상이고 건너뜀은 허용한 까닭뿐일 때만 통과다', () => {
  const 허용건너뜀 = ['POSIX 권한'];
  const 됨 = 무대.tap판정(TAP(['ok 1 - 가', 'ok 2 - 나 # SKIP POSIX 권한'], { tests: 2, pass: 1, skipped: 1 }), { 허용건너뜀 });
  assert.equal(됨.통과함, true, 됨.까닭.join(' · '));
  assert.deepEqual(됨.건너뜀, [{ 이름: '나', 까닭: 'POSIX 권한' }]);
  assert.equal(무대.tap판정(TAP(['ok 1 - 가', 'ok 2 - 나 # SKIP POSIX 권한'], { tests: 2, pass: 1, skipped: 1 }).replace(/\n/g, '\r\n'), { 허용건너뜀 }).통과함, true, 'CRLF');
  // 환경 탓 건너뜀(bash가 없다 · 링크를 못 만든다 · 까닭 없음)은 윈도우 갈래를 본 척하지 않게 실패다 — 하위 시험 줄도 본다
  const 환경 = 무대.tap판정(TAP(['# Subtest: 묶음', '    ok 1 - 속 # SKIP bash가 없다', '    1..1', 'ok 1 - 묶음', 'ok 2 - 빈 # SKIP'], { tests: 3, pass: 1, skipped: 2 }), { 허용건너뜀 });
  assert.equal(환경.통과함, false);
  assert.deepEqual(환경.못된건너뜀.map((x) => x.까닭), ['bash가 없다', '']);
  assert.match(환경.까닭.join(' · '), /허용하지 않은 건너뜀 2\(bash가 없다 · 까닭 없음\)/);
  // 러너가 바빠 시간 목표만 판정하지 못한 건너뜀은 받는다 — 글은 실제 도우미(tests/_부하판정.cjs)가 짓는다. 한가한 판의 놓친 목표는 건너뛰지 않는다
  const 부하글 = (cpu) => { let 까닭 = null; const 값 = { cpu, fsync: 1 };
    require('./_부하판정.cjs').loadWatch({ sample: () => 값, meter: () => () => 값 }).skipIfLoaded({ diagnostic() {}, skip: (s) => { 까닭 = s; } }, '잠금 대기 상한(3100ms < 3000)'); return 까닭; };
  assert.equal(부하글(10), null);
  const 부하 = 무대.tap판정(TAP(['ok 1 - 가', `ok 2 - 잠금 # SKIP ${부하글(95)}`], { tests: 2, pass: 1, skipped: 1 }), { 허용건너뜀 });
  assert.deepEqual([부하.통과함, 부하.못된건너뜀, 부하.건너뜀.length], [true, [], 1], 부하.까닭.join(' · '));
  const 깨짐 = 무대.tap판정(TAP(['not ok 1 - 깨진 시험', '  ---', "  location: 'D:\\\\a\\\\tests\\\\가.test.js:3:1'", '  ...'], { tests: 1, pass: 0, fail: 1 }), { 종료: 1 });
  assert.deepEqual([깨짐.통과함, 깨짐.실패.map((x) => x.이름)], [false, ['깨진 시험']]);
  assert.match(깨짐.까닭.join(' · '), /종료 1 · 실패 1/);
  assert.deepEqual(무대.tap판정(TAP([], { tests: 0, pass: 0 })).까닭, ['시험이 0개다']);
  assert.deepEqual(무대.tap판정('').까닭, ['TAP 요약이 없거나 모자란다']);
  // 요약이 잘렸거나(# tests만 있음) 합이 맞지 않으면 통과가 아니다. 시험이 찍은 글이 요약 꼴로 앞에 섞여도 맨 끝 요약을 읽는다(12-17 검수 GA12)
  assert.deepEqual(무대.tap판정('TAP version 13\nok 1 - 가\n# tests 1\n').까닭, ['TAP 요약이 없거나 모자란다']);
  assert.deepEqual(무대.tap판정(TAP(['ok 1 - 가'], { tests: 2, pass: 1 })).까닭, ['TAP 요약이 맞지 않는다(tests 2 ≠ 1 + 0 + 0 + 0 + 0)']);
  const 섞임 = 무대.tap판정(TAP(['# tests 9', '# pass 9', 'not ok 1 - 가'], { tests: 1, pass: 0, fail: 1 }), { 종료: 1 });
  assert.deepEqual([섞임.셈.시험, 섞임.셈.실패수, 섞임.통과함], [1, 1, false]);
  // 맨 끝 요약이 잘렸으면 시험이 앞에 찍은 요약 꼴 줄(skipped · todo)을 빌려 와 통과로 보지 않는다. 끝 덩이에 같은 칸이 두 번 있어도 못 읽은 것이다(12-17 검수)
  const 앞요약 = ['# tests 1', '# suites 0', '# pass 1', '# fail 0', '# cancelled 0', '# skipped 0', '# todo 0'];
  assert.deepEqual(무대.tap판정(['TAP version 13', ...앞요약, 'ok 1 - 가', '1..1', '# tests 1', '# suites 0', '# pass 1', '# fail 0', '# cancelled 0'].join('\n')).까닭,
    ['TAP 요약이 없거나 모자란다']);
  assert.deepEqual(무대.tap판정(`${TAP(['ok 1 - 가'], { tests: 1, pass: 1 })}\n# pass 1`).까닭, ['TAP 요약이 없거나 모자란다']);
  assert.equal(무대.tap판정(TAP(['ok 1 - 가', 'ok 2 - 나 # TODO 나중'], { tests: 2, pass: 1, todo: 1 })).통과함, true, '할 일(todo)도 합에 든다');
  assert.deepEqual(무대.tap판정(TAP(['ok 1 - 가'], { tests: 1, pass: 1 }), { 종료: null }).까닭, ['시간 넘김으로 끊음']);
  assert.deepEqual(무대.tap판정(TAP(['ok 1 - 가'], { tests: 1, pass: 0, cancelled: 1 })).까닭, ['취소 1']);
  // 요약의 건너뜀이 찾은 SKIP 줄보다 많으면 까닭을 못 본 건너뜀이 있다(12-17 설계 검토)
  const 숨은 = 무대.tap판정(TAP(['ok 1 - 가', 'ok 2 - 나 # SKIP POSIX 권한'], { tests: 3, pass: 1, skipped: 2 }), { 허용건너뜀 });
  assert.deepEqual(숨은.까닭, ['요약의 건너뜀 2이 찾은 건너뜀 1보다 많다']);
});

test('시간 한도 — 모든 단계에 한도가 있고 작업 한도는 그 합보다 길며, 실행 단계 한도는 도구가 스스로 끝내는 시간보다 길다', () => {
  // 단계 한도에 닿으면 그 단계가 실패로 끝나 빨간불이 알린다. 작업 한도에 닿으면 run이 취소로 끝나 tools/ci빨간불.js가 세지 않는다 —
  // 그래서 준비가 아무리 늘어도 작업 한도보다 단계 한도가 먼저 오게 둔다(12-17 검수)
  const 글 = 흐름글();
  const 작업 = /^ {2}worker-stage:\n[\s\S]*?^ {4}timeout-minutes: (\d+)$/m.exec(글);
  assert.ok(작업, 'worker-stage의 timeout-minutes를 못 찾았다');
  const 단계들 = 글.slice(글.indexOf('\n    steps:\n')).split(/\n {6}- /).slice(1);
  assert.ok(단계들.length >= 8, `단계가 너무 적다: ${단계들.length}`);
  const 한도들 = 단계들.map((s, i) => {
    const m = /^\s+timeout-minutes: (\d+)$/m.exec(s);
    assert.ok(m, `${i + 1}번째 단계(${s.split('\n')[0]})에 timeout-minutes가 없다`);
    return Number(m[1]);
  });
  const 합 = 한도들.reduce((a, b) => a + b, 0);
  // 단계 밖의 시간(작업 준비 · 뒷정리)을 10분 넉넉히 둔다
  assert.ok(합 + 10 <= Number(작업[1]), `단계 한도 합 ${합}분 + 10분 > 작업 ${작업[1]}분`);
  const 실행 = 단계들.findIndex((s) => /node tools\/윈도우무대시험\.js --나눔/.test(s));
  assert.ok(실행 >= 0 && 실행 === 단계들.length - 1, '실행 단계가 마지막에 없다');
  // 도구는 한 몫 전체 한도에 끊고, 끊음 유예 뒤 실패로 적고, 판정 뒤 10초 안에 나간다 — 그보다 단계 한도가 1분 이상 길어야 도구가 판정을 남긴다
  assert.ok(무대.전체한도ms + 무대.끊음유예ms + 10e3 + 60e3 <= 한도들[실행] * 60e3,
    `실행 단계 ${한도들[실행]}분이 도구의 끝(${(무대.전체한도ms + 무대.끊음유예ms + 10e3) / 60e3}분) + 1분보다 짧다`);
  assert.ok(무대.파일한도ms <= 무대.전체한도ms);
});

test('인자읽기 — 나눔은 0부터 수보다 작은 번호다', () => {
  assert.deepEqual(무대.인자읽기([]), { 나눔: [0, 1], 동시: 2, 폴더: null, 목록만: false });
  assert.deepEqual(무대.인자읽기(['--나눔', '3/4', '--동시', '1', '--목록']).나눔, [3, 4]);
  for (const 틀림 of [['--나눔', '4/4'], ['--나눔', '1/0'], ['--나눔', 'a/b'], ['--동시', '0'], ['--나눔'], ['--모름']]) {
    assert.throws(() => 무대.인자읽기(틀림), Error, 틀림.join(' '));
  }
  // 워크플로의 매트릭스는 0부터 빠짐없이 이어지고(strategy.job-index와 같다), 명령줄은 그 나눔을 그대로 찍는다
  const 칸 = /^\s+shard: \[([\d, ]+)\]\s*$/m.exec(흐름글())[1].split(',').map(Number);
  assert.deepEqual(칸, 칸.map((_, i) => i));
  const 첫몫 = 무대.나누기(무대.목록읽기(ROOT).파일, 칸.length)[0];
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', '윈도우무대시험.js'), '--목록', '--나눔', `0/${칸.length}`], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.startsWith(`윈도우 무대 시험 1/${칸.length}몫 — ${첫몫.파일.length}파일(무게 ${첫몫.무게}): ${첫몫.파일[0]}`), r.stdout);
  const 틀림 = spawnSync(process.execPath, [path.join(ROOT, 'tools', '윈도우무대시험.js'), '--나눔', '4/4'], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  assert.equal(틀림.status, 2);
});

test('몫폴더 — 같은 --폴더를 준 몫들도 저마다 새 폴더에 받아 번호가 같은 TAP을 덮지 않는다', (t) => {
  const 위 = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-윈도우무대-몫-')), '결과');
  t.after(() => fs.rmSync(path.dirname(위), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const 폴더들 = [무대.몫폴더(위, 0, 2), 무대.몫폴더(위, 1, 2), 무대.몫폴더(위, 0, 2)];
  assert.equal(new Set(폴더들).size, 3);
  for (const p of 폴더들) assert.equal(path.dirname(p), 위);
  assert.match(path.basename(폴더들[1]), /^몫1-2-/);
  const 임시 = 무대.몫폴더(null, 0, 1);
  t.after(() => fs.rmSync(임시, { recursive: true, force: true }));
  assert.equal(path.dirname(임시), os.tmpdir());
});

test('돌리기 — 파일마다 node --test로 TAP을 받고, 파일 한도를 넘기면 나무째 끊어 종료를 비운다', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-윈도우무대-시험-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const 쓰기 = (p, 글) => { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), 글); };
  쓰기('tests/됨.test.js', "require('node:test')('됨', () => {});\n");
  쓰기('tests/건너뜀.test.js', "require('node:test')('건너뜀', { skip: 'bash가 없다' }, () => {});\n");
  쓰기('tests/멈춤.test.js', "require('node:test')('멈춤', () => new Promise(() => { setInterval(() => {}, 1000); }));\n");
  const 폴더 = path.join(root, '.결과');
  fs.mkdirSync(폴더);
  const 알림 = [];
  const 결과 = await 무대.돌리기({ root, 파일들: ['tests/됨.test.js', 'tests/건너뜀.test.js', 'tests/멈춤.test.js'], 동시: 3, 폴더, 시험한도ms: 120000, 파일한도ms: 4000,
    알림: (r) => 알림.push(r.경로) });
  assert.deepEqual(결과.map((r) => r.경로), ['tests/됨.test.js', 'tests/건너뜀.test.js', 'tests/멈춤.test.js'], '결과는 목록 차례다');
  assert.equal(알림.length, 3);
  const 판 = 결과.map((r) => 무대.tap판정(r.tap, { 종료: r.종료, 허용건너뜀: ['POSIX 권한'] }));
  assert.deepEqual(판[0].셈, { 시험: 1, 통과: 1, 실패수: 0, 취소: 0, 건너뜀: 0, 할일: 0 });
  assert.equal(판[0].통과함, true, 판[0].까닭.join(' · '));
  assert.deepEqual([판[1].통과함, 판[1].못된건너뜀.map((x) => x.까닭)], [false, ['bash가 없다']]);
  assert.equal(결과[2].종료, null, '파일 한도를 넘긴 파일은 끊었다');
  assert.equal(판[2].통과함, false);
  assert.ok(판[2].까닭.includes('시간 넘김으로 끊음'), 판[2].까닭.join(' · '));
  // 한 몫 전체 한도: 돌던 파일은 남은 시간에 끊고, 차례가 오지 않은 파일은 돌리지 않고 실패로 적는다
  const 전체 = await 무대.돌리기({ root, 파일들: ['tests/멈춤.test.js', 'tests/됨.test.js'], 동시: 1, 폴더, 시험한도ms: 120000, 파일한도ms: 60000, 전체한도ms: 4000 });
  assert.deepEqual(전체.map((r) => r.종료), [null, null]);
  assert.ok(전체[0].초 < 30, `전체 한도(4초)에 끊어야 한다 — ${전체[0].초}초`);
  assert.match(전체[1].오류글, /차례가 오지 않아 돌지 못했다/);
  assert.deepEqual(전체.map((r) => 무대.tap판정(r.tap, { 종료: r.종료 }).통과함), [false, false]);
  // 끊어도 끝나지 않으면(taskkill이 걸림 · 안 죽는 프로세스) 유예 뒤 기다리지 않고 실패로 푼다(12-17 검수 GA14)
  const 안죽음 = [];
  t.after(() => { for (const 자식 of 안죽음) 무대.나무끊기(자식); });
  const 매달림 = await 무대.돌리기({ root, 파일들: ['tests/멈춤.test.js'], 동시: 1, 폴더, 시험한도ms: 120000, 파일한도ms: 1500, 유예ms: 500,
    끊기: (자식) => { 안죽음.push(자식); } });
  assert.equal(안죽음.length, 1, '파일 한도에 끊기를 불렀다');
  assert.equal(안죽음[0].exitCode, null, '끊기가 아무것도 안 해 아직 돈다');
  assert.equal(매달림[0].종료, null);
  assert.ok(매달림[0].초 < 30, `유예 뒤 풀어야 한다 — ${매달림[0].초}초`);
  assert.match(매달림[0].오류글, /끊었지만 1초 안에 끝나지 않았다/);
  assert.equal(무대.tap판정(매달림[0].tap, { 종료: 매달림[0].종료 }).통과함, false);
  무대.나무끊기(안죽음[0]);
});

test('CLI — 깨진 시험과 허용하지 않은 건너뜀이 있으면 「✗ 새 실패」 줄을 찍고 1로 끝나고, 통과와 허용한 건너뜀만이면 0으로 끝난다(12-17 검수)', (t) => {
  // 도구를 프로세스째 돌려 종료 코드를 본다 — 워크플로의 실행 단계가 빨개지는지는 이 값이 가른다. 도구와 그것이 부르는 파일만 임시 저장소에 옮긴다
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-무대CLI-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  for (const p of ['tools/윈도우무대시험.js', 'tools/lib/tap실패.js']) {
    fs.mkdirSync(path.dirname(path.join(뿌리, p)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, p), path.join(뿌리, p));
  }
  fs.mkdirSync(path.join(뿌리, 'tests'));
  const 시험쓰기 = (이름, 몸) => fs.writeFileSync(path.join(뿌리, 'tests', 이름), `'use strict';\nconst test = require('node:test');\n${몸}\n`);
  시험쓰기('깨짐.test.js', "test('깨지는 시험', () => { throw new Error('일부러 깨짐'); });");
  시험쓰기('환경.test.js', "test('bash가 없는 판', { skip: 'bash가 없다' }, () => {});\ntest('도는 시험', () => {});");
  시험쓰기('됨.test.js', "test('되는 시험', () => {});");
  시험쓰기('허용.test.js', "test('권한 시험', { skip: 'POSIX 권한이 없다' }, () => {});\ntest('도는 시험', () => {});");
  const 목록쓰기 = (경로들) => fs.writeFileSync(path.join(뿌리, 무대.목록파일),
    JSON.stringify({ 파일: 경로들.map((경로) => ({ 경로, 무게: 1 })), 허용건너뜀: ['POSIX 권한이 없다'] }));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.GITHUB_STEP_SUMMARY;
  const 돌기 = () => spawnSync(process.execPath, ['tools/윈도우무대시험.js', '--나눔', '0/1'],
    { cwd: 뿌리, env, encoding: 'utf8', timeout: 240e3, windowsHide: true });
  목록쓰기(['tests/깨짐.test.js', 'tests/환경.test.js', 'tests/됨.test.js', 'tests/허용.test.js']);
  const 깨진판 = 돌기();
  const 깨진글 = `${깨진판.stdout}\n${깨진판.stderr}`;
  assert.equal(깨진판.status, 1, 깨진글);
  assert.match(깨진판.stdout, /^✗ 새 실패: tests\/깨짐\.test\.js — 깨지는 시험$/m, 깨진글);
  assert.match(깨진판.stdout, /^✗ 새 실패: tests\/환경\.test\.js — bash가 없는 판 \(건너뜀: bash가 없다\)$/m, 깨진글);
  assert.doesNotMatch(깨진판.stdout, /새 실패: tests\/(?:됨|허용)\.test\.js/, 깨진글);
  assert.match(깨진판.stdout, /✗ 2\/4파일 실패/, 깨진글);
  목록쓰기(['tests/됨.test.js', 'tests/허용.test.js']);
  const 된판 = 돌기();
  assert.equal(된판.status, 0, `${된판.stdout}\n${된판.stderr}`);
  assert.match(된판.stdout, /✓ 2파일 모두 통과/);
});

// 도구를 프로세스째 돌리는 임시 저장소 — 도구와 그것이 부르는 파일만 옮긴다(12-17 설계 검토)
function CLI판(t) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-무대CLI-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  for (const p of ['tools/윈도우무대시험.js', 'tools/lib/tap실패.js']) {
    fs.mkdirSync(path.dirname(path.join(뿌리, p)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, p), path.join(뿌리, p));
  }
  fs.mkdirSync(path.join(뿌리, 'tests'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.GITHUB_STEP_SUMMARY;
  return {
    시험쓰기: (이름, 몸) => fs.writeFileSync(path.join(뿌리, 'tests', 이름), `'use strict';\nconst test = require('node:test');\n${몸}\n`),
    목록쓰기: (경로들) => fs.writeFileSync(path.join(뿌리, 무대.목록파일),
      JSON.stringify({ 파일: 경로들.map((경로) => ({ 경로, 무게: 1 })), 허용건너뜀: ['POSIX 권한이 없다'] })),
    목록글쓰기: (글) => fs.writeFileSync(path.join(뿌리, 무대.목록파일), 글),
    tap실패쓰기: (글) => fs.writeFileSync(path.join(뿌리, 'tools/lib/tap실패.js'), 글),
    돌기: () => spawnSync(process.execPath, ['tools/윈도우무대시험.js', '--나눔', '0/1'],
      { cwd: 뿌리, env, encoding: 'utf8', timeout: 240e3, windowsHide: true }),
  };
}

test('CLI — 목록에만 있고 저장소에 없는 두 파일은 같은 까닭으로 깨져도 경로가 든 실패 줄을 따로 남기고 1로 끝나며, ci빨간불이 두 실패를 따로 읽는다(12-17 설계 검토)', (t) => {
  // 시험 이름을 못 뽑는 파일은 이름 자리에 경로를 넣는다 — ci빨간불은 이름으로 묶어서, 경로가 없으면 같은 까닭의 두 파일이 한 실패로 합쳐진다.
  // (시험을 하나도 등록하지 않은 파일은 node가 파일째 한 시험으로 세어 통과로 본다 — 이 PC의 관련 시험도 같아 CI가 덜 보는 것이 아니다)
  const 판 = CLI판(t);
  판.목록쓰기(['tests/없음1.test.js', 'tests/없음2.test.js']);
  const r = 판.돌기();
  const 글 = `${r.stdout}\n${r.stderr}`;
  assert.equal(r.status, 1, 글);
  for (const 경로 of ['tests/없음1.test.js', 'tests/없음2.test.js']) {
    assert.ok(r.stdout.split('\n').includes(`✗ 새 실패: ${경로} — (${경로} 파일 전체: 종료 1 · TAP 요약이 없거나 모자란다)`), 글);
  }
  assert.match(r.stdout, /✗ 2\/2파일 실패/, 글);
  const 읽음 = require('../tools/ci빨간불.js').실패읽기(r.stdout);
  assert.deepEqual(읽음.시험.map((x) => [x.위치, x.이름]).sort(), [
    ['tests/없음1.test.js', '(tests/없음1.test.js 파일 전체: 종료 1 · TAP 요약이 없거나 모자란다)'],
    ['tests/없음2.test.js', '(tests/없음2.test.js 파일 전체: 종료 1 · TAP 요약이 없거나 모자란다)'],
  ]);
  assert.equal(new Set(읽음.실패식별자).size, 2);
});

test('CLI — 목록 JSON이 깨졌거나 tap실패가 던지면 0이 아닌 값으로 끝나고, tap실패가 빈 결과를 내도 깨진 파일은 실패로 끝난다(12-17 설계 검토)', (t) => {
  const 판 = CLI판(t);
  판.시험쓰기('깨짐.test.js', "test('깨지는 시험', () => { throw new Error('일부러 깨짐'); });");
  판.목록글쓰기('{ "파일": [');
  const 깨진목록 = 판.돌기();
  assert.notEqual(깨진목록.status, 0, `${깨진목록.stdout}\n${깨진목록.stderr}`);
  assert.doesNotMatch(깨진목록.stdout, /모두 통과/);
  판.목록쓰기(['tests/깨짐.test.js']);
  // tap실패는 실패한 시험의 이름만 뽑는다 — 빈 결과를 내도 통과 판정과 종료 코드는 TAP 요약과 종료 값이 가른다
  판.tap실패쓰기("'use strict';\nmodule.exports = { tap실패: () => ({ 실패: [] }) };\n");
  const 빈판 = 판.돌기();
  assert.equal(빈판.status, 1, `${빈판.stdout}\n${빈판.stderr}`);
  assert.match(빈판.stdout, /^✗ 새 실패: tests\/깨짐\.test\.js — \(tests\/깨짐\.test\.js 파일 전체: [^)]*실패 1[^)]*\)$/m, 빈판.stdout);
  // 던지면 판정을 내지 못한 것이다 — 통과로 끝나지 않는다
  판.tap실패쓰기("'use strict';\nmodule.exports = { tap실패: () => { throw new Error('일부러 던짐'); } };\n");
  const 던진판 = 판.돌기();
  assert.notEqual(던진판.status, 0, `${던진판.stdout}\n${던진판.stderr}`);
  assert.doesNotMatch(던진판.stdout, /모두 통과/);
});

test('도구 — 윈도우 무대 시험 도구는 node 내장 모듈과 tools/lib/tap실패.js만 부르고, tap실패.js는 node 내장 모듈만 부른다(12-17 설계 검토)', () => {
  // CI 계약 지문(tools/lib/윈도우CI덮음.cjs)은 도구 파일만 묶는다 — 통과 판정에 닿는 다른 파일이 몰래 붙으면 지문 밖에서 판정이 바뀐다
  const 부름들 = (p) => [...fs.readFileSync(path.join(ROOT, p), 'utf8').matchAll(/\brequire\s*\(\s*(['"`])([^'"`]+)\1\s*\)/g)].map((m) => m[2]);
  assert.deepEqual(부름들('tools/윈도우무대시험.js').filter((m) => !m.startsWith('node:')), ['./lib/tap실패.js']);
  assert.deepEqual(부름들('tools/lib/tap실패.js').filter((m) => !m.startsWith('node:')), []);
  for (const p of ['tools/윈도우무대시험.js', 'tools/lib/tap실패.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, p), 'utf8'), /^\s*import\s|\bimport\s*\(/m, `${p}가 import로 부른다`);
  }
});

test('CLI — --목록으로 워크플로의 네 몫을 찍으면 합이 목록 전체이고 서로 겹치지 않는다(12-17 설계 검토)', () => {
  const 몫수 = Number((흐름글().match(/^\s*shard: \[([\d, ]+)\]$/m) || [])[1]?.split(',').length);
  assert.equal(몫수, 4, '워크플로의 몫 수');
  const 몫들 = Array.from({ length: 몫수 }, (_, i) => {
    const r = spawnSync(process.execPath, ['tools/윈도우무대시험.js', '--나눔', `${i}/${몫수}`, '--목록'], { cwd: ROOT, encoding: 'utf8', timeout: 60e3, windowsHide: true });
    assert.equal(r.status, 0, r.stderr);
    const m = r.stdout.match(/^윈도우 무대 시험 (\d+)\/(\d+)몫 — (\d+)파일\(무게 \d+\): (.*)$/m);
    assert.ok(m, r.stdout);
    assert.deepEqual([Number(m[1]), Number(m[2])], [i + 1, 몫수]);
    const 파일 = m[4] ? m[4].split(', ') : [];
    assert.equal(파일.length, Number(m[3]));
    assert.ok(파일.length > 0, `${i + 1}몫이 비었다`);
    return 파일;
  });
  const 모두 = 몫들.flat();
  assert.equal(new Set(모두).size, 모두.length, '두 몫에 든 파일이 있다');
  assert.deepEqual([...모두].sort(), 무대.목록읽기().파일.map((f) => f.경로).sort());
});

test('목록 — 허용건너뜀의 까닭은 모두 목록의 시험 파일 안에 글자 그대로 있다(쓰이지 않는 까닭이 남아 다른 건너뜀을 통과시키지 않게, 12-17 설계 검토)', () => {
  const 목록 = 무대.목록읽기();
  const 글들 = 목록.파일.map((f) => fs.readFileSync(path.join(ROOT, f.경로), 'utf8'));
  for (const 까닭 of 목록.허용건너뜀) assert.ok(글들.some((글) => 글.includes(까닭)), `「${까닭}」을 쓰는 목록 파일이 없다`);
});
