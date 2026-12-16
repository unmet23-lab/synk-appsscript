'use strict';

// 서버못본시험 — 일꾼 서버가 통과시킨 파일에서 서버가 정말로 못 본 시험만 이름으로 가린다. 임시 폴더에서 실제 node --test로 본다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { 이름무늬, 묶기, 건너뛴시험, 못나온무늬, tap초, 말없는시험 } = require('../tools/lib/서버못본시험.cjs');

function 폴더(t, 파일) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-못본-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  for (const [p, 글] of Object.entries(파일)) {
    fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
    fs.writeFileSync(path.join(root, p), 글);
  }
  return root;
}
function 돌기(root, 파일, 무늬 = [], 덧환경 = {}) {
  const env = { ...process.env, ...덧환경 }; delete env.NODE_TEST_CONTEXT;
  return spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...무늬.map((x) => `--test-name-pattern=${x}`), 파일], { cwd: root, env, encoding: 'utf8' });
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
