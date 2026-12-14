'use strict';
// 3대 주력 워커(오푸스워커 · 원격오푸스워커 · GPT워커) 진입점의 현장 기억 카드 자동 주입 시험.
// 네트워크 · SSH · 실제 claude/codex를 부르지 않는다. 카드는 임시 cardsRoot의 시험 카드만 쓴다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');

const ROOT = path.resolve(__dirname, '..');
const 기억 = require(path.join(ROOT, 'tools/lib/워커기억주입.js'));
const 오푸스워커 = require(path.join(ROOT, 'tools/오푸스워커.js'));
const 원격본 = require(path.join(ROOT, 'tools/원격오푸스워커.js'));
const GPT워커경로 = path.join(ROOT, 'tools/GPT워커.js');
const GPT = require(GPT워커경로);

const 카드머리 = '[현장 지식 카드]';
const 카드ID = 'TEST-MEM-01';
const 머리수 = (글) => String(글).split(카드머리).length - 1;

const 임시들 = [];
test.after(() => { for (const d of 임시들) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 }); });
function 임시(prefix) {
  const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`)));
  임시들.push(d);
  return d;
}
function 오늘() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 카본조사.js를 언급하면 걸리는 시험 카드 하나. 제목에 큰 산출물 경로를 넣어 「주입 뒤 글로 용량 판정하면 오탐」을 재현한다. */
function 카드뿌리() {
  const root = 임시('synk-mem-cards');
  const f = path.join(root, 'docs', '현장카드', '시험.json');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify({
    판: 1, 기본유통일: 60, 활성스택: { 공통: 'test_stack' }, 은퇴스택: [],
    카드: [{
      id: 카드ID, 단계: ['딥리서치'], 도구: ['카본조사.js'], 스택: 'test_stack', 상태: '활성', 중요도: '높음', 확인일: 오늘(),
      제목: '카본조사 대기열은 docs/마케팅/big.mp4 같은 산출물과 섞지 않는다', 행동: '6시간 넘은 항목은 종결한다',
    }],
  }));
  return root;
}
const 카드 = 카드뿌리();
const 강제덧 = { 기억주입강제: true, 기억주입덧: { cardsRoot: 카드 } };
const 지시 = '`tools/수요스캔/카본조사.js`의 대기열 TTL을 고쳐줘';

function git(cwd, args) {
  const env = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX']) delete env[k];
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], { cwd, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}
function 저장소() {
  const 뿌리 = 임시('synk-mem-repo');
  git(뿌리, ['init', '-q']);
  fs.writeFileSync(path.join(뿌리, 'a.txt'), 'a');
  git(뿌리, ['add', 'a.txt']);
  git(뿌리, ['commit', '-q', '-m', 'init']);
  git(뿌리, ['remote', 'add', 'origin', 'https://github.com/unmet23-lab/synk-appsscript.git']);
  return 뿌리;
}
async function stderr잡기(fn) {
  const 본 = process.stderr.write;
  let 글 = '';
  process.stderr.write = (d, ...rest) => { 글 += String(d); const cb = rest.find((x) => typeof x === 'function'); if (cb) cb(); return true; };
  try { return { 값: await fn(), 글 }; } finally { process.stderr.write = 본; }
}
const 막힌ssh = { ssh실행: async () => { throw new Error('ssh를 불렀다'); }, ssh스폰: () => { throw new Error('ssh를 불렀다'); } };
const 가짜일꾼 = { 서버이름: 'synk-worker-1', 주소얻기: async () => '1.2.3.4', ssh인자: () => [] };

test.before(async () => {
  // 첫 worker_threads 기동은 느릴 수 있다 — 강제 주입 시험이 180ms 상한에 걸리지 않게 한 번 데운다.
  await 기억.injectWorkerMemory({ prompt: 'warm', command: '카본조사', cardsRoot: 카드 });
});

// ───────────── 공용 도우미 ─────────────

test('extractMentionedPaths: 한국어 · 영문 경로 추출 · 중복 제거 · 20개 상한 · 비경로 무오탐', () => {
  const 글 = '먼저 tools/오푸스워커.js와 `tests/워커기억주입.test.js`를 보고, docs/현장카드/공통.json. 그리고 (packages/origin-kernel/src/a.mjs) .github/workflows/ci.yml 도 본다. 다시 tools/오푸스워커.js';
  assert.deepEqual(기억.extractMentionedPaths(글, ['tools/lib/워커기억주입.js', 'tools/오푸스워커.js']), [
    'tools/lib/워커기억주입.js', 'tools/오푸스워커.js', 'tests/워커기억주입.test.js', 'docs/현장카드/공통.json',
    'packages/origin-kernel/src/a.mjs', '.github/workflows/ci.yml',
  ]);
  // 비경로 · 절대 경로 조각 · 상위 경로 · 다른 낱말에 붙은 접두어는 잡지 않는다.
  const 무 = '도구(tools) 이야기, src는 소스, D:/비밀/tools/a.js, /etc/tools/x, ../tools/up.js, mytools/x.js, tools/../secret, a@b.com https://x.io/docs';
  assert.deepEqual(기억.extractMentionedPaths(무), []);
  assert.deepEqual(기억.extractMentionedPaths(null, ['C:\\x\\y', '../a', '', null, 'tools\\win.js']), ['tools/win.js']);
  const 많이 = Array.from({ length: 40 }, (_, i) => `tools/f${i}.js`).join(' ');
  const 결과 = 기억.extractMentionedPaths(많이);
  assert.equal(결과.length, 20);
  assert.equal(결과[19], 'tools/f19.js');
  // 선형 패턴 — 긴 악성 입력도 바로 끝난다.
  const t0 = performance.now();
  기억.extractMentionedPaths(`tools/${'a'.repeat(300000)}${'!'.repeat(1000)}`);
  기억.extractMentionedPaths('tools-'.repeat(100000));
  assert.ok(performance.now() - t0 < 500);
});

test('prepareWorkerPrompt: 끔 · 이미 주입 · 시험 맥락 · 강제 · 타임아웃 · 예외 모두 원본으로 Fail-Open', async () => {
  const 원 = 지시;
  const 끔 = await 기억.prepareWorkerPrompt({ prompt: 원, disable: true, force: true, cardsRoot: 카드 });
  assert.deepEqual(끔, { prompt: 원, injected: false, reason: 'flag_disabled', elapsedMs: 0 });
  assert.equal((await 기억.prepareWorkerPrompt({ prompt: 원, force: true, env: { SYNK_WORKER_MEMORY_INJECTED: '1' } })).reason, 'already_injected');
  assert.equal((await 기억.prepareWorkerPrompt({ prompt: `${카드머리} x\n\n${원}`, force: true })).reason, 'already_injected');
  assert.equal((await 기억.prepareWorkerPrompt({ prompt: `${기억.MEMORY_MARKER}\n${원}`, force: true })).reason, 'already_injected');
  for (const k of ['SYNK_AGENT_LOOP_V1', 'SYNK_FIELD_CARDS']) {
    assert.deepEqual(await 기억.prepareWorkerPrompt({ prompt: 원, force: true, env: { [k]: 'off' }, cardsRoot: 카드 }),
      { prompt: 원, injected: false, reason: 'switch_off', elapsedMs: 0 });
  }
  // 시험 실행기 안(NODE_TEST_CONTEXT)은 강제하지 않으면 건너뛴다. SYNK_WORKER_MEMORY_FORCE=1은 강제와 같다.
  assert.equal((await 기억.prepareWorkerPrompt({ prompt: 원, env: {}, cardsRoot: 카드 })).reason, 'test_context');
  assert.equal(기억.isTestContext({ CODEX_BIN: 'x', SYNK_WORKER_MEMORY_FORCE: '1' }), false);
  assert.equal(기억.isTestContext({ NODE_TEST_CONTEXT: 'child' }), true);
  const 환경강제 = await 기억.prepareWorkerPrompt({ prompt: 원, env: { SYNK_WORKER_MEMORY_FORCE: '1' }, command: 'opus-worker', cardsRoot: 카드 });
  assert.equal(환경강제.injected, true, JSON.stringify(환경강제));

  const 됨 = await 기억.prepareWorkerPrompt({ prompt: 원, command: 'opus-worker', force: true, env: {}, cardsRoot: 카드 });
  assert.equal(됨.injected, true, JSON.stringify(됨));
  assert.deepEqual(됨.cardIds, [카드ID]);
  assert.ok(됨.prompt.startsWith(카드머리) && 됨.prompt.endsWith(원));
  // 한 번 주입된 글은 다시 넣어도 그대로다(중복 0).
  assert.equal((await 기억.prepareWorkerPrompt({ prompt: 됨.prompt, force: true, env: {}, cardsRoot: 카드 })).prompt, 됨.prompt);

  const t0 = performance.now();
  const 멈춤 = await 기억.prepareWorkerPrompt({ prompt: 원, command: 'opus-worker', force: true, env: {}, cardsRoot: 카드, __testForceHangMs: 3000 });
  assert.ok(performance.now() - t0 < 600);
  assert.equal(멈춤.prompt, 원);
  assert.equal(멈춤.timedOut, true);

  const 이상 = await 기억.prepareWorkerPrompt({ prompt: 원, force: true, env: {}, get files() { throw new Error('터짐'); } });
  assert.equal(이상.prompt, 원);
  assert.equal(이상.injected, false);
  const 던짐 = await 기억.prepareWorkerPrompt({ prompt: { toString() { throw new Error('터짐'); } }, force: true });
  assert.equal(던짐.injected, false);
});

// ───────────── 오푸스워커 ─────────────

test('오푸스워커: --기억안함 파싱과 원격 인자 조립', () => {
  assert.equal(오푸스워커.인자읽기([]).기억안함, false);
  const 옵션 = 오푸스워커.인자읽기(['--기억안함', '--model', 'm']);
  assert.equal(옵션.기억안함, true);
  assert.ok(오푸스워커.기본인자조립(옵션).includes('--기억안함'));
  assert.ok(!오푸스워커.기본인자조립(오푸스워커.인자읽기([])).includes('--기억안함'));
  // 원격오푸스워커도 같은 인자를 받는다.
  assert.equal(원격본.인자읽기(오푸스워커.기본인자조립(옵션)).기억안함, true);
});

test('오푸스워커: 강제 주입 시 이 PC 실행에 카드가 한 번 붙고, 끔 스위치 · --기억안함 · 이미 주입 표식이면 원본 그대로', async () => {
  const 받음 = [];
  const 실행로컬 = async (옵션, 원래, env) => { 받음.push({ 원래, env }); return 0; };
  const r = await stderr잡기(() => 오푸스워커.실행(['--로컬'], {}, { 원래글: 지시, 실행로컬, ...강제덧 }));
  assert.equal(r.값, 0);
  assert.equal(머리수(받음[0].원래), 1);
  assert.match(받음[0].원래, new RegExp(카드ID));
  assert.ok(받음[0].원래.endsWith(지시));
  assert.match(r.글, /\[오푸스워커\] 현장 기억 카드 1장 주입 \([\d.]+ms · TEST-MEM-01\)/);

  for (const [argv, env] of [[['--로컬'], { SYNK_AGENT_LOOP_V1: 'off' }], [['--로컬'], { SYNK_FIELD_CARDS: 'off' }], [['--로컬', '--기억안함'], {}],
    [['--로컬'], { SYNK_WORKER_MEMORY_INJECTED: '1' }]]) {
    받음.length = 0;
    const q = await stderr잡기(() => 오푸스워커.실행(argv, env, { 원래글: 지시, 실행로컬, ...강제덧 }));
    assert.equal(q.값, 0);
    assert.equal(받음[0].원래, 지시, JSON.stringify({ argv, env }));
    assert.doesNotMatch(q.글, /현장 기억 카드/);
    // 표식은 판정에만 쓰고 claude 자식 env로 새지 않는다.
    assert.equal(받음[0].env.SYNK_WORKER_MEMORY_INJECTED, undefined);
  }
  // 시험 맥락에서 강제하지 않으면 주입도 안내도 없다.
  받음.length = 0;
  const 조용 = await stderr잡기(() => 오푸스워커.실행(['--로컬'], {}, { 원래글: 지시, 실행로컬, 기억주입덧: { cardsRoot: 카드 } }));
  assert.equal(받음[0].원래, 지시);
  assert.doesNotMatch(조용.글, /현장 기억 카드/);
});

test('오푸스워커 auto → 원격 위임: 이 PC에서 한 번 붙인 글과 이미 주입 표식을 넘긴다', async () => {
  const 뿌리 = 저장소();
  const 원격기록 = [];
  const 원격 = { ...원격본, 실행: async (argv, env, 덧) => { 원격기록.push({ argv, env, 덧 }); return 0; } };
  const r = await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, {
    원격, 일꾼서버: 가짜일꾼, 열쇠있음: () => true, 원래글: 지시, 실행로컬: async () => 9, ...강제덧,
  }));
  assert.equal(r.값, 0, r.글);
  assert.equal(원격기록.length, 1);
  assert.equal(원격기록[0].env.SYNK_WORKER_MEMORY_INJECTED, '1');
  assert.equal(머리수(원격기록[0].덧.원래글), 1);
  assert.ok(원격기록[0].덧.원래글.endsWith(지시));
});

test('오푸스워커 auto → 실제 원격오푸스워커 → --로컬대체 폴백: 원격 쪽이 강제 주입을 받아도 중복 주입 0건', async () => {
  const 뿌리 = 저장소();
  const 로컬 = [];
  const r = await stderr잡기(() => 오푸스워커.실행(['--model', 'm', '--작업폴더', 뿌리], {}, {
    원격: 원격본, 일꾼서버: 가짜일꾼, 열쇠있음: () => true, 원래글: 지시, ...강제덧,
    // 원격오푸스워커에도 강제 주입을 켜 둔다 — 표식이 없으면 여기서 두 번째 카드가 붙는다.
    원격덧: { 열쇠있음: () => false, ...막힌ssh, ...강제덧 },
    실행로컬: async (옵션, 원래, env) => { 로컬.push({ 원래, env }); return 0; },
  }));
  assert.equal(r.값, 0, r.글);
  assert.match(r.글, /서버를 쓰지 못해 이 PC에서 돈다/);
  assert.equal(로컬.length, 1);
  assert.equal(머리수(로컬[0].원래), 1, 로컬[0].원래);
  assert.ok(로컬[0].원래.endsWith(지시));
  assert.equal((r.글.match(/현장 기억 카드 \d장 주입/g) || []).length, 1, r.글);
  assert.equal(로컬[0].env.SYNK_WORKER_MEMORY_INJECTED, undefined);
});

test('오푸스워커: 미커밋 큰 산출물 판정은 주입 전 원본 지시문으로 한다(카드 속 예시 경로로 오탐하지 않는다)', async () => {
  const 뿌리 = 저장소();
  fs.mkdirSync(path.join(뿌리, 'docs', '마케팅'), { recursive: true });
  fs.writeFileSync(path.join(뿌리, 'docs', '마케팅', 'big.mp4'), Buffer.alloc(200));
  const 원격기록 = [];
  const 로컬 = [];
  const 원격 = { ...원격본, 실행: async (argv, env, 덧) => { 원격기록.push(덧); return 0; } };
  const r = await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, {
    원격, 일꾼서버: 가짜일꾼, 열쇠있음: () => true, 원래글: 지시, 미커밋한도: { 파일최대: 100 },
    실행로컬: async (옵션, 원래) => { 로컬.push(원래); return 0; }, ...강제덧,
  }));
  assert.equal(r.값, 0, r.글);
  assert.deepEqual(로컬, [], r.글);
  assert.equal(원격기록.length, 1, r.글);
  const 주입글 = 원격기록[0].원래글;
  assert.match(주입글, /docs\/마케팅\/big\.mp4/, '카드가 실제로 붙어 있어야 오탐 재현이 의미 있다');
  // 같은 판정을 주입된 글로 하면 초과(오탐)가 난다 — 위 실행은 원본으로 판정해 원격으로 갔다.
  assert.equal(오푸스워커.미커밋용량초과(뿌리, 원격본, { 파일최대: 100, 원래글: 주입글 }).초과, true);
  assert.equal(오푸스워커.미커밋용량초과(뿌리, 원격본, { 파일최대: 100, 원래글: 지시 }).초과, false);
});

// ───────────── 원격오푸스워커 ─────────────

test('원격오푸스워커: --기억안함 파싱과 로컬 대체 인자 유지', () => {
  assert.equal(원격본.인자읽기([]).기억안함, false);
  assert.equal(원격본.인자읽기(['--기억안함']).기억안함, true);
  assert.deepEqual(원격본.로컬인자(['--로컬대체', '--기억안함', '--슬롯', '2', '--model', 'm', '--', '-x']), ['--기억안함', '--model', 'm', '--', '-x']);
});

test('원격오푸스워커: 서버로 보내기 전 한 번 주입하고, --로컬대체 폴백은 이미 주입 표식과 주입된 글을 넘긴다', async () => {
  const 뿌리 = 저장소();
  const 받음 = [];
  const r = await stderr잡기(() => 원격본.실행(['--로컬대체', '--작업폴더', 뿌리], {}, {
    일꾼서버: 가짜일꾼, 열쇠있음: () => false, ...막힌ssh, 원래글: 지시, ...강제덧,
    로컬실행: async (argv, env, o) => { 받음.push({ argv, env, o }); return 0; },
  }));
  assert.equal(r.값, 0, r.글);
  assert.match(r.글, /\[원격오푸스워커\] 현장 기억 카드 1장 주입/);
  assert.equal(받음.length, 1);
  assert.equal(받음[0].env.SYNK_WORKER_MEMORY_INJECTED, '1');
  assert.equal(머리수(받음[0].o.원래글), 1);
  assert.ok(받음[0].o.원래글.endsWith(지시));
  assert.equal(받음[0].o.지시문파일, null);

  // --기억안함이면 주입도 표식도 없다.
  받음.length = 0;
  await stderr잡기(() => 원격본.실행(['--로컬대체', '--기억안함', '--작업폴더', 뿌리], {}, {
    일꾼서버: 가짜일꾼, 열쇠있음: () => false, ...막힌ssh, 원래글: 지시, ...강제덧,
    로컬실행: async (argv, env, o) => { 받음.push({ argv, env, o }); return 0; },
  }));
  assert.equal(받음[0].o.원래글, 지시);
  // 주입하지 않았어도 이 진입점이 판단을 마쳤으니 표식은 싣는다(로컬 오푸스워커가 다시 시도하지 않게 · GA1). 처음 읽은 글을 그대로 넘긴다.
  assert.equal(받음[0].env.SYNK_WORKER_MEMORY_INJECTED, '1');
  assert.ok(받음[0].argv.includes('--기억안함'));
});

test('원격오푸스워커 --지시문 파일 → 기본 로컬실행 → 실제 오푸스워커: 원본 파일을 다시 읽지 않고 중복 주입 0건', async () => {
  const 뿌리 = 저장소();
  const 파일 = path.join(임시('synk-mem-prompt'), 'p.md');
  fs.writeFileSync(파일, 지시);
  const 로컬 = [];
  const 오푸스 = {
    실행: (a, env, 장부덧) => 오푸스워커.실행(a, env, {
      ...(장부덧 || {}), ...강제덧, 실행로컬: async (옵션, 원래, e) => { 로컬.push({ a, 원래, env: e }); return 0; },
    }),
  };
  const r = await stderr잡기(() => 원격본.실행(['--로컬대체', '--지시문', 파일, '--작업폴더', 뿌리], {}, {
    일꾼서버: 가짜일꾼, 열쇠있음: () => false, ...막힌ssh, 오푸스, ...강제덧,
  }));
  assert.equal(r.값, 0, r.글);
  assert.equal(로컬.length, 1);
  assert.equal(머리수(로컬[0].원래), 1, 로컬[0].원래);
  assert.ok(로컬[0].원래.endsWith(지시));
  assert.equal(로컬[0].a.filter((x) => x === '--지시문').length, 1);
  assert.ok(!로컬[0].a.includes(파일), '원본 지시문 파일 대신 주입된 글의 임시 파일을 넘긴다');
  assert.equal(로컬[0].env.SYNK_WORKER_MEMORY_INJECTED, undefined);
  assert.equal((r.글.match(/현장 기억 카드 \d장 주입/g) || []).length, 1, r.글);
});

// ───────────── GPT워커 ─────────────

test('GPT워커: --기억안함 파싱과 도움말 표시', () => {
  assert.equal(GPT.인자읽기([]).기억안함, false);
  assert.equal(GPT.인자읽기(['--기억안함']).기억안함, true);
  assert.match(fs.readFileSync(GPT워커경로, 'utf8'), /\[--기억안함\] \[--점검\]'\);/);
});

/** 가짜 codex(exec 프롬프트만 적는다) · 임시 저장소 · 계정 폴더를 꾸리고 실행하기를 자식 프로세스에서 부른다. */
function GPT판() {
  const 뿌리 = 임시('synk-mem-gpt');
  const repo = path.join(뿌리, 'repo');
  const bake = path.join(뿌리, 'bake');
  fs.mkdirSync(path.join(repo, 'tools'), { recursive: true });
  fs.mkdirSync(path.join(bake, 'bake1'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'tools', 'svc.js'), 'module.exports = 1;\n');
  git(repo, ['init', '-q']);
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', 'init']);
  const fake = path.join(뿌리, 'fake-codex.cjs');
  fs.writeFileSync(fake, `'use strict';
const fs = require('node:fs');
const path = require('node:path');
let prompt = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { prompt += d; });
process.stdin.on('end', () => {
  fs.appendFileSync(path.join(__dirname, 'fake-log.jsonl'), JSON.stringify({ prompt }) + '\\n');
  process.stdout.write('worker ok\\n');
  process.exit(0);
});
`);
  const runner = path.join(뿌리, 'runner.cjs');
  fs.writeFileSync(runner, `'use strict';
const fs = require('node:fs');
const { performance } = require('node:perf_hooks');
const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const 기억 = require(cfg.기억경로);
const 본 = 기억.prepareWorkerPrompt;
const 기록 = {};
기억.prepareWorkerPrompt = async (o) => { const t0 = performance.now(); const r = await 본(o); 기록.wallMs = performance.now() - t0; 기록.결과 = r; return r; };
const GPT = require(cfg.GPT경로);
const 메일 = 'pro1@example.com';
const 장부 = { 계정: [{ 이름: 'bake1', 메일 }], 워커허용계정: ['bake1'], 워커허용메일: [메일] };
const 묻기함수 = async (이름, 단계) => {
  const 계정 = { account: { email: 메일, planType: 'pro' } };
  return 단계 && 단계.length === 1 ? [계정] : [계정, { rateLimits: { primary: { usedPercent: 10, windowDurationMins: 300 }, secondary: { usedPercent: 20, windowDurationMins: 10080 } } }];
};
(async () => {
  if (cfg.데움) await 기억.injectWorkerMemory({ prompt: 'warm', command: '카본조사', cardsRoot: cfg.카드 });
  const code = await GPT.실행하기(cfg.argv, { 장부, 묻기함수, 기억주입강제: cfg.강제, 기억주입덧: cfg.덧 });
  fs.writeFileSync(cfg.출력, JSON.stringify({ code, ...기록 }));
  process.exitCode = code;
})().catch((e) => { fs.writeFileSync(cfg.출력, JSON.stringify({ error: String(e && e.stack || e) })); process.exitCode = 99; });
`);
  let 차례 = 0;
  const 돌리기 = ({ argv = [], 강제 = true, 덧 = { cardsRoot: 카드 }, env = {}, 데움 = true } = {}) => {
    차례 += 1;
    const 지시파일 = path.join(뿌리, `prompt-${차례}.md`);
    fs.writeFileSync(지시파일, 지시);
    const 출력 = path.join(뿌리, `out-${차례}.json`);
    const cfgFile = path.join(뿌리, `cfg-${차례}.json`);
    fs.writeFileSync(cfgFile, JSON.stringify({
      기억경로: path.join(ROOT, 'tools/lib/워커기억주입.js'), GPT경로: GPT워커경로, 카드, 데움, 강제, 덧, 출력,
      argv: ['--지시문', 지시파일, '--작업폴더', repo, ...argv],
    }));
    fs.rmSync(path.join(뿌리, 'fake-log.jsonl'), { force: true });
    // 부모 셸의 기억 스위치 · 표식이 새지 않게 먼저 지우고(GA11) 시험별 env를 덮는다.
    const childEnv = { ...process.env };
    for (const k of ['NODE_TEST_CONTEXT', 'SYNK_FIELD_CARDS', 'SYNK_AGENT_LOOP_V1', 'SYNK_WORKER_MEMORY_FORCE', 'SYNK_WORKER_MEMORY_INJECTED']) delete childEnv[k];
    Object.assign(childEnv, { CODEX_BIN: fake, CODEX_BAKE_DIR: bake, ...env });
    const p = spawnSync(process.execPath, [runner, cfgFile], { env: childEnv, encoding: 'utf8', windowsHide: true, timeout: 60000 });
    const out = JSON.parse(fs.readFileSync(출력, 'utf8'));
    const 로그 = fs.existsSync(path.join(뿌리, 'fake-log.jsonl'))
      ? fs.readFileSync(path.join(뿌리, 'fake-log.jsonl'), 'utf8').trim().split('\n').map(JSON.parse) : [];
    return { p, out, 로그 };
  };
  return { 돌리기 };
}

test('GPT워커: 강제 주입 시 기본 금지 안내 뒤에 카드가 붙어 codex exec 프롬프트로 간다 · 타임아웃 · 끔 · --기억안함은 원본', async (t) => {
  const 판 = GPT판();
  const 안내 = GPT.기본금지안내(null);

  const 됨 = 판.돌리기();
  assert.equal(됨.out.code, 0, `${됨.p.stderr}\n${JSON.stringify(됨.out)}`);
  assert.equal(됨.로그.length, 1);
  const 글 = 됨.로그[0].prompt;
  assert.equal(됨.out.결과.injected, true, JSON.stringify(됨.out.결과));
  assert.ok(글.startsWith(`${안내}\n\n${카드머리}`), 글.slice(0, 300));
  assert.equal(머리수(글), 1);
  assert.match(글, new RegExp(카드ID));
  assert.ok(글.endsWith(지시));
  assert.match(됨.p.stderr, /\[GPT워커\] 현장 기억 카드 1장 주입/);

  const 원본프롬프트 = `${안내}\n\n${지시}`;
  const 멈춤 = 판.돌리기({ 덧: { cardsRoot: 카드, __testForceHangMs: 500 } });
  assert.equal(멈춤.out.code, 0, 멈춤.p.stderr);
  assert.equal(멈춤.out.결과.timedOut, true);
  assert.ok(멈춤.out.wallMs < 380, `wall ${멈춤.out.wallMs}ms`);
  assert.equal(멈춤.로그[0].prompt, 원본프롬프트);

  const 끔 = 판.돌리기({ env: { SYNK_FIELD_CARDS: 'off' } });
  assert.equal(끔.out.결과.reason, 'switch_off');
  assert.equal(끔.로그[0].prompt, 원본프롬프트);
  assert.doesNotMatch(끔.p.stderr, /현장 기억 카드/);

  const 안함 = 판.돌리기({ argv: ['--기억안함'] });
  assert.equal(안함.out.결과.reason, 'flag_disabled');
  assert.equal(안함.로그[0].prompt, 원본프롬프트);

  // 강제가 없어도 시험 실행기(NODE_TEST_CONTEXT) 안이면 건너뛴다 — 기존 GPT워커 시험의 프롬프트 단언이 바뀌지 않는다.
  const 시험 = 판.돌리기({ 강제: false, 데움: false, env: { NODE_TEST_CONTEXT: 'child' } });
  assert.equal(시험.out.결과.reason, 'test_context');
  assert.equal(시험.로그[0].prompt, 원본프롬프트);

  // GA3: CODEX_BIN만 있고 NODE_TEST_CONTEXT가 없으면 운영 실행이다 — 강제 없이도 주입한다.
  const 운영 = 판.돌리기({ 강제: false });
  assert.equal(운영.out.결과.injected, true, JSON.stringify(운영.out.결과));
  assert.equal(머리수(운영.로그[0].prompt), 1);
});

// ───────────── r2 회귀(GA1~GA9 · A1) ─────────────

/** prepareWorkerPrompt 호출을 모두 적는다(원격 · 로컬 진입점이 같은 모듈 객체를 부른다). */
async function 주입기록(fn) {
  const 본 = 기억.prepareWorkerPrompt;
  const 기록 = [];
  기억.prepareWorkerPrompt = async (o) => { const t0 = performance.now(); const r = await 본(o); 기록.push({ ...r, wallMs: performance.now() - t0 }); return r; };
  try { return { 결과: await fn(), 기록 }; } finally { 기억.prepareWorkerPrompt = 본; }
}

test('GA1 · A1: 원격 --로컬대체에서 1차 주입이 타임아웃 · 카드 0건이어도 로컬 폴백은 다시 시도하지 않고 원본 그대로 1회만 기다린다', async () => {
  const 빈카드 = 임시('synk-mem-empty');
  for (const [이름, 기억덧, 원인] of [
    ['타임아웃', { cardsRoot: 카드, __testForceHangMs: 3000 }, 'timeout'],
    ['카드0건', { cardsRoot: 빈카드 }, 'no_cards'],
  ]) {
    const 뿌리 = 저장소();
    const 파일 = path.join(임시('synk-mem-prompt'), 'p.md');
    fs.writeFileSync(파일, 지시);
    const 로컬 = [];
    const 오푸스 = {
      실행: (a, env, 장부덧) => 오푸스워커.실행(a, env, {
        ...(장부덧 || {}), 기억주입강제: true, 기억주입덧: 기억덧, 실행로컬: async (옵션, 원래, e) => { 로컬.push({ a, 원래, env: e }); return 0; },
      }),
    };
    const t0 = performance.now();
    const { 결과: r, 기록 } = await 주입기록(() => stderr잡기(() => 원격본.실행(['--로컬대체', '--지시문', 파일, '--작업폴더', 뿌리], {}, {
      일꾼서버: 가짜일꾼, 열쇠있음: () => false, ...막힌ssh, 오푸스, 기억주입강제: true, 기억주입덧: 기억덧,
    })));
    const 걸림 = performance.now() - t0;
    assert.equal(r.값, 0, r.글);
    assert.equal(로컬.length, 1, 이름);
    assert.equal(로컬[0].원래, 지시, `${이름}: 로컬 폴백은 원본 그대로`);
    assert.ok(!로컬[0].a.includes(파일), `${이름}: 카드가 없어도 원본 파일을 다시 읽지 않고 처음 읽은 글(임시 파일)을 넘긴다`);
    assert.equal(로컬[0].env.SYNK_WORKER_MEMORY_INJECTED, undefined, '표식은 claude 자식으로 새지 않는다');
    assert.deepEqual(기록.map((x) => x.reason), [원인, 'already_injected'], 이름);
    assert.ok(기록[1].wallMs < 80, `${이름}: 로컬 쪽은 기다리지 않는다(${기록[1].wallMs}ms)`);
    if (원인 === 'timeout') assert.ok(걸림 < 1500, `${이름}: 180ms를 한 번만 기다린다(${걸림}ms)`);
    assert.doesNotMatch(r.글, /현장 기억 카드 \d장 주입/);
  }
});

test('r3 GA1 · GA4: 비문자열 원소 · 지시문의 toString · valueOf를 아예 부르지 않는다 — files: [바쁨(200)]도 200ms 막힘 0', async () => {
  let 불림 = 0;
  const 바쁨 = (ms) => ({
    toString() { 불림 += 1; const t = Date.now(); while (Date.now() - t < ms) { /* 바쁜 대기 */ } return 'tools/a.js'; },
    valueOf() { 불림 += 1; const t = Date.now(); while (Date.now() - t < ms) { /* 바쁜 대기 */ } return 'tools/a.js'; },
  });
  // 경로 추출 단독: 사실상 0ms.
  const t추 = performance.now();
  assert.deepEqual(기억.extractMentionedPaths('', [바쁨(200)]), []);
  assert.deepEqual(기억.extractMentionedPaths(바쁨(200), [바쁨(200), 'tools/a.js']), ['tools/a.js']);
  assert.ok(performance.now() - t추 < 80, `${performance.now() - t추}ms`);
  // 배열이 아닌 객체(이터레이터 · length 게터 폭탄)는 순회하지 않는다.
  const 폭탄 = { get length() { 불림 += 1; return 10; }, [Symbol.iterator]() { 불림 += 1; return [][Symbol.iterator](); } };
  assert.deepEqual(기억.extractMentionedPaths('', 폭탄), []);
  // 전체 경로: 주입기가 멈춰도(500ms) 180ms 총 상한 안에서 원본 · 바쁨은 한 번도 불리지 않는다.
  const t0 = performance.now();
  const r = await 기억.prepareWorkerPrompt({ prompt: 지시, files: [바쁨(200)], force: true, env: {}, cardsRoot: 카드, __testForceHangMs: 500 });
  const 걸림 = performance.now() - t0;
  assert.equal(r.prompt, 지시);
  assert.equal(r.injected, false);
  assert.equal(r.timedOut, true);
  assert.ok(걸림 < 380, `총 ${걸림}ms`);
  // 비문자열 지시문은 즉시 원본 그대로.
  const 비문 = 바쁨(200);
  const t1 = performance.now();
  const r2 = await 기억.prepareWorkerPrompt({ prompt: 비문, files: [바쁨(200)], force: true, env: {}, cardsRoot: 카드 });
  assert.ok(performance.now() - t1 < 80, `${performance.now() - t1}ms`);
  assert.equal(r2.prompt, 비문);
  assert.equal(r2.reason, 'non_string_prompt');
  assert.equal(불림, 0, 'toString · valueOf · 이터레이터는 한 번도 불리면 안 된다');
  // 500개 넘는 원소는 보지 않는다.
  const 많음 = [...Array.from({ length: 500 }, () => 1), 'tools/late.js'];
  assert.deepEqual(기억.extractMentionedPaths('', 많음), []);
});

test('r2 GA3: 2MB 지시문 + 경로 1000개도 전처리+주입이 180ms 안에 끝나거나 마감에서 바로 원본', async () => {
  const 큰글 = `${'가나다 tools/수요스캔/카본조사.js 를 본다. '.repeat(2 * 1024 * 1024 / 28)}`;
  assert.ok(큰글.length >= 2 * 1024 * 1024 * 0.9);
  const 많은경로 = Array.from({ length: 1000 }, (_, i) => `tools/f${i}.js`);
  // 표식 검사는 앞 512자만 본다.
  const 표시글 = `${기억.MEMORY_MARKER}${큰글}`;
  const t표 = performance.now();
  assert.equal(기억.alreadyInjected(큰글, {}), false);
  assert.equal(기억.alreadyInjected(표시글, {}), true);
  assert.ok(performance.now() - t표 < 50);
  // 경로 추출은 앞 200,000자까지만 · 20개 상한.
  const t추 = performance.now();
  const 뽑음 = 기억.extractMentionedPaths(큰글, 많은경로);
  assert.ok(performance.now() - t추 < 150, `${performance.now() - t추}ms`);
  assert.equal(뽑음.length, 20);
  // 이미 지난 마감이면 즉시 { timedOut: true, files: [] }.
  assert.deepEqual(기억.extractMentionedPaths(큰글, 많은경로, { deadlineMs: Date.now() - 1 }), { timedOut: true, files: [] });
  // maxScanChars 밖의 경로는 보지 않는다.
  assert.deepEqual(기억.extractMentionedPaths(`${' '.repeat(210000)}tools/late.js`), []);
  assert.deepEqual(기억.extractMentionedPaths(`${' '.repeat(210000)}tools/late.js`, [], { maxScanChars: 250000 }), ['tools/late.js']);
  // 전체 경로: 주입기가 오래 걸려도(3000ms) 총 180ms 안팎에서 원본.
  const t0 = performance.now();
  const r = await 기억.prepareWorkerPrompt({ prompt: 큰글, files: 많은경로, force: true, env: {}, cardsRoot: 카드, __testForceHangMs: 3000 });
  const 걸림 = performance.now() - t0;
  assert.equal(r.prompt, 큰글);
  assert.equal(r.injected, false);
  assert.equal(r.timedOut, true);
  assert.ok(걸림 < 600, `총 ${걸림}ms`);
  // 전처리 뒤 남은 예산이 타이머 한 틱보다 작으면 워커를 띄우지 않고 바로 원본(reason timeout · count 0).
  const t1 = performance.now();
  const 짧은예산 = { prompt: 큰글, files: 많은경로, timeoutMs: 10, force: true, cardsRoot: 카드 };
  const 끊김 = await 기억.prepareWorkerPrompt({ ...짧은예산, env: { SYNK_CORTEX_NATIVE: 'auto' } });
  assert.ok(performance.now() - t1 < 150, `${performance.now() - t1}ms`);
  assert.equal(끊김.prompt, 큰글);
  assert.equal(끊김.reason, 'timeout');
  assert.equal(끊김.count, 0);
  // require는 실행할 수 없는 명시적 상한을 성공처럼 숨기지 않는다.
  const t2 = performance.now();
  await assert.rejects(기억.prepareWorkerPrompt({ ...짧은예산, env: { SYNK_CORTEX_NATIVE: 'require' } }),
    /CORTEX_NATIVE_TIMEOUT/);
  assert.ok(performance.now() - t2 < 150, `${performance.now() - t2}ms`);
});

test('r3 GA2: / · \\ 혼용 경로는 통째로 잡고, 끝에 붙은 리터럴 이스케이프(\\n · \\t · \\r · \\\\)는 경로로 이어 붙이지 않는다', () => {
  assert.deepEqual(기억.extractMentionedPaths("'tools/a.js\\n'"), ['tools/a.js']);
  assert.deepEqual(기억.extractMentionedPaths('tools/a.js\\n'), ['tools/a.js']);
  assert.deepEqual(기억.extractMentionedPaths('"tools/a.js\\n next line docs/b.md\\t"'), ['tools/a.js', 'docs/b.md']);
  assert.deepEqual(기억.extractMentionedPaths('"tools/a.js\\r\\n" docs/c.md\\\\'), ['tools/a.js', 'docs/c.md']);
  assert.deepEqual(기억.extractMentionedPaths('"tools/a.js\n"'), ['tools/a.js']);
  assert.deepEqual(기억.extractMentionedPaths('tools/a.js\n'), ['tools/a.js']);
  assert.deepEqual(기억.extractMentionedPaths('tools\\수요스캔\\카본조사.js'), ['tools/수요스캔/카본조사.js']);
  assert.deepEqual(기억.extractMentionedPaths('tools\\lib/워커기억주입.js'), ['tools/lib/워커기억주입.js']);
  assert.deepEqual(기억.extractMentionedPaths('tools\\new-tool\\index.js'), ['tools/new-tool/index.js']);
  assert.deepEqual(기억.extractMentionedPaths('tools\\win\\a.js/b'), ['tools/win/a.js/b']);
  // 혼용 · 앞보기에도 선형 — 긴 악성 입력이 바로 끝난다.
  const t0 = performance.now();
  기억.extractMentionedPaths(`tools${'\\n/'.repeat(60000)}`);
  기억.extractMentionedPaths(`tools${'\\na'.repeat(60000)}`);
  assert.ok(performance.now() - t0 < 400, `${performance.now() - t0}ms`);
});

test('r3 GA3: 스캔 범위 200,000자 복원 · 경계에 걸친 파일명은 반쪽으로 자르지 않고 통째로 뺀다', () => {
  // 경계에 걸친 tools/a.jsx는 tools/a.js로 오인되지 않는다.
  assert.deepEqual(기억.extractMentionedPaths(`${' '.repeat(200_000 - 10)}tools/a.jsx`), []);
  assert.deepEqual(기억.extractMentionedPaths(`${' '.repeat(200_000 - 10)}tools/a.jsx 꼬리`), []);
  // 범위 안에서 끝나는 경로는 잡는다(32,768자를 넘는 자리도).
  assert.deepEqual(기억.extractMentionedPaths(`${' '.repeat(199_000)}tools/late.js`), ['tools/late.js']);
  assert.deepEqual(기억.extractMentionedPaths(`${' '.repeat(200_000 - 11)}tools/a.jsx ${'x'.repeat(100)}`), ['tools/a.jsx']);
  // 공백 없이 경계를 넘는 긴 낱말은 통째로 빠진다.
  assert.deepEqual(기억.extractMentionedPaths(`tools/${'a'.repeat(250_000)}`), []);
  const t0 = performance.now();
  기억.extractMentionedPaths(`${'가나다 tools/x.js '.repeat(20000)}`);
  assert.ok(performance.now() - t0 < 150, `${performance.now() - t0}ms`);
});

test('r2 GA1: --로컬대체 폴백은 서버를 기다리는 사이 p.md가 바뀌어도 처음 읽은 글로 돈다(주입 · 미주입 모두)', async () => {
  for (const [이름, 덧인자, 주입] of [['주입', [], true], ['기억안함', ['--기억안함'], false]]) {
    const 뿌리 = 저장소();
    const 파일 = path.join(임시('synk-mem-prompt'), 'p.md');
    const A = 지시;
    const B = '바뀐 지시문 B — 이 글이 돌면 안 된다';
    fs.writeFileSync(파일, A);
    const 로컬 = [];
    const 오푸스 = {
      실행: (a, env, 장부덧) => 오푸스워커.실행(a, env, {
        ...(장부덧 || {}), ...강제덧, 실행로컬: async (옵션, 원래, e) => { 로컬.push({ a, 원래, env: e }); return 0; },
      }),
    };
    // 서버 열쇠를 확인하는 시점(지시문을 읽은 뒤 · 폴백 전)에 p.md를 B로 바꾼다.
    const 열쇠있음 = () => { fs.writeFileSync(파일, B); return false; };
    const r = await stderr잡기(() => 원격본.실행(['--로컬대체', ...덧인자, '--지시문', 파일, '--작업폴더', 뿌리], {}, {
      일꾼서버: 가짜일꾼, 열쇠있음, ...막힌ssh, 오푸스, ...강제덧,
    }));
    assert.equal(r.값, 0, r.글);
    assert.equal(fs.readFileSync(파일, 'utf8'), B, `${이름}: 시험 전제 — 폴백 전에 파일이 바뀌었다`);
    assert.equal(로컬.length, 1, 이름);
    assert.ok(!로컬[0].a.includes(파일), `${이름}: 원본 파일 경로를 다시 넘기지 않는다`);
    assert.ok(!로컬[0].원래.includes(B), `${이름}: 바뀐 B가 돌면 안 된다`);
    assert.ok(로컬[0].원래.endsWith(A), 이름);
    assert.equal(머리수(로컬[0].원래), 주입 ? 1 : 0, 이름);
  }
});

test('GA3: CODEX_BIN · SYNK_CLAUDE_BIN 단독은 시험 맥락이 아니다', () => {
  const 원래 = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  try {
    assert.equal(기억.isTestContext({ CODEX_BIN: 'codex' }), false);
    assert.equal(기억.isTestContext({ SYNK_CLAUDE_BIN: 'claude' }), false);
    assert.equal(기억.isTestContext({ NODE_TEST_CONTEXT: '1' }), true);
  } finally { if (원래 === undefined) delete process.env.NODE_TEST_CONTEXT; else process.env.NODE_TEST_CONTEXT = 원래; }
});

test('GA4: 본문 중간의 표식 · 카드 머리 인용은 이미 주입으로 보지 않는다', async () => {
  const diff = `${지시}\n\n\`\`\`diff\n+const MEMORY_MARKER = '${기억.MEMORY_MARKER}';\n+// ${카드머리} 예시\n\`\`\``;
  assert.equal(기억.alreadyInjected(diff, {}), false);
  assert.equal(기억.alreadyInjected(`  \n${기억.MEMORY_MARKER}\n${지시}`, {}), true);
  assert.equal(기억.alreadyInjected(`\n${카드머리} x\n\n${지시}`, {}), true);
  const r = await 기억.prepareWorkerPrompt({ prompt: diff, force: true, env: {}, cardsRoot: 카드 });
  assert.equal(r.injected, true, JSON.stringify(r));
  assert.ok(r.prompt.startsWith(카드머리) && r.prompt.endsWith(diff));
});

test('GA5~GA8: 역슬래시 경로 · 상위 탐색 차단 · 명시 경로 조사 보존 · 원소 예외 Fail-Open', async () => {
  assert.deepEqual(기억.extractMentionedPaths('tools\\수요스캔\\카본조사.js와 docs\\현장카드\\공통.json을 본다'),
    ['tools/수요스캔/카본조사.js', 'docs/현장카드/공통.json']);
  assert.deepEqual(기억.extractMentionedPaths('tools/archive/.. 그리고 tools\\archive\\..', ['tools/archive/..', 'tools/archive/../x']), []);
  assert.equal(기억.cleanPath('tools/archive/..'), '');
  assert.deepEqual(기억.extractMentionedPaths('', ['docs/2026.1분기']), ['docs/2026.1분기']);
  assert.deepEqual(기억.extractMentionedPaths('docs/a.js와'), ['docs/a.js']);
  // 비문자열 원소는 toString을 부르지 않고 건너뛴다(던지는 원소도 터지지 않는다 · r3 GA1).
  const 던짐 = { toString() { throw new Error('터짐'); } };
  const r = await 기억.prepareWorkerPrompt({ prompt: 지시, files: ['tools/a.js', 던짐], force: true, env: {}, cardsRoot: 카드 });
  assert.equal(typeof r.prompt, 'string');
  assert.ok(r.prompt.endsWith(지시));
  assert.deepEqual(기억.extractMentionedPaths(지시, ['tools/a.js', 던짐]), ['tools/a.js', 'tools/수요스캔/카본조사.js']);
});

test('GA9: --지시문의 값이 -- 이어도 전달 경계로 보지 않는다', () => {
  assert.equal(원격본.전달경계(['--지시문', '--', '--작업폴더', 'repo']), -1);
  assert.equal(원격본.전달경계(['--지시문', '--', '--작업폴더', 'repo', '--', '-x']), 4);
  assert.deepEqual(원격본.로컬인자(['--로컬대체', '--지시문', '--', '--작업폴더', 'repo']), ['--지시문', '--', '--작업폴더', 'repo']);
  assert.deepEqual(원격본.지시문인자빼기(['--지시문', '--', '--작업폴더', 'repo']), ['--작업폴더', 'repo']);
  assert.deepEqual(원격본.지시문인자빼기(['--지시문', '--', '--작업폴더', 'repo', '--', '--지시문', 'x']), ['--작업폴더', 'repo', '--', '--지시문', 'x']);
});
