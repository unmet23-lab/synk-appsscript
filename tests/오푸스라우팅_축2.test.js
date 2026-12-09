'use strict';
// 축 2(설계 docs/설계_PC부하분산_3축_무중단_20261209.md 3-2-1 · 3-2-2) 회귀 시험 — 네트워크 · SSH · 실제 claude를 한 번도 부르지 않는다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 워커 = path.join(__dirname, '..', 'tools', '오푸스워커.js');
const 오푸스워커 = require(워커);
const 원격본 = require('../tools/원격오푸스워커.js');
const 라우팅장부 = require('../tools/lib/오푸스라우팅장부.js');

function git돌리기(cwd, args) {
  const env = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX']) delete env[k];
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

function 저장소만들기(t, origin = 'https://github.com/unmet23-lab/synk-appsscript.git') {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-opus-axis2-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  git돌리기(뿌리, ['init', '-q']);
  fs.writeFileSync(path.join(뿌리, 'a.txt'), 'a');
  git돌리기(뿌리, ['add', 'a.txt']);
  git돌리기(뿌리, ['commit', '-q', '-m', 'init']);
  if (origin) git돌리기(뿌리, ['remote', 'add', 'origin', origin]);
  return 뿌리;
}

const 쓰기 = (뿌리, rel, n) => { const f = path.join(뿌리, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x'.repeat(n)); };
const 한도 = { 파일최대: 100, 전체최대: 1000 };
const 초과인가 = (뿌리, 덧 = {}) => 오푸스워커.미커밋용량초과(뿌리, 원격본, { ...한도, env: {}, ...덧 });

function 라우팅판({ 주소 = '1.2.3.4', 원격답 = async () => 0, 로컬답 = 0 } = {}) {
  const 기록 = { 원격: [], 주소: [], 로컬: [] };
  const 원격 = { ...원격본, 실행: async (argv, env, 덧) => { 기록.원격.push({ argv, env, 덧 }); return 원격답(argv, env, 덧); } };
  const 일꾼서버 = { 서버이름: 'synk-worker-1', 주소얻기: async o => { 기록.주소.push(o); return typeof 주소 === 'function' ? 주소(o) : 주소; } };
  const 실행로컬 = async (옵션, 원래, env) => { 기록.로컬.push({ 옵션, 원래, env }); return typeof 로컬답 === 'function' ? 로컬답() : 로컬답; };
  return { 기록, 덧: { 원격, 일꾼서버, 실행로컬, 열쇠있음: () => true, 원래글: '라우팅 지시' } };
}

async function stderr잡기(fn) {
  const 본 = process.stderr.write;
  let 글 = '';
  process.stderr.write = (d, ...rest) => { 글 += String(d); const cb = rest.find(x => typeof x === 'function'); if (cb) cb(); return true; };
  try { return { 값: await fn(), 글 }; } finally { process.stderr.write = 본; }
}

function 임시장부(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-opus-ledger-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const 파일 = path.join(dir, 'opus-routing.jsonl');
  return { dir, 파일, 줄들: () => (fs.existsSync(파일) ? fs.readFileSync(파일, 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x)) : []) };
}

// ── 3-2-1 · 10 MiB 정합 ─────────────────────────────────────────────

test('축2 미커밋용량초과 · 순수 ?? 대용량 미디어 · docs/마케팅/ 산출물(지시문 미언급)은 건너뛴다', t => {
  const 뿌리 = 저장소만들기(t);
  for (const 확장자 of ['.mp4', '.MOV', '.webm', '.png', '.psd', '.zip', '.safetensors', '.onnx']) 쓰기(뿌리, `media/clip${확장자}`, 500);
  쓰기(뿌리, 'docs/마케팅/원본.dat', 500);
  쓰기(뿌리, 'docs/마케팅/ab', 500); // 파일 이름 2자 — 독립 낱말 「ab」일 때만 언급으로 본다(GA19)
  쓰기(뿌리, 'small.txt', 40);
  assert.deepEqual(초과인가(뿌리), { 초과: false, 까닭: null });
  assert.deepEqual(초과인가(뿌리, { 원래글: '이 작업은 lab 정리다 · abc · ab_x · ab-1 · 가ab' }), { 초과: false, 까닭: null }, '낱말 안의 ab는 언급이 아니다');
  assert.equal(초과인가(뿌리, { 원래글: 'ab 라벨을 바꿔라' }).초과, true, '독립 낱말 ab는 언급이다');
  assert.equal(초과인가(뿌리, { 원래글: '파일(ab)을 고쳐라' }).초과, true, '괄호 구분자');
  assert.equal(초과인가(뿌리, { 원래글: '끝은 ab' }).초과, true, '글 끝');
  // 기본 한도(10 MiB · 100 MiB) 그대로 — 실제 10 MiB 초과 영상 하나
  const 큰 = 저장소만들기(t);
  fs.mkdirSync(path.join(큰, 'docs', '마케팅'), { recursive: true });
  fs.writeFileSync(path.join(큰, 'docs', '마케팅', 'reel.mp4'), Buffer.alloc(10 * 1024 * 1024 + 1));
  assert.deepEqual(오푸스워커.미커밋용량초과(큰, 원격본, { env: {} }), { 초과: false, 까닭: null });
  assert.equal(오푸스워커.미커밋용량초과(큰, 원격본, { env: { SYNK_LOAD_GUARD: 'off' } }).초과, true);
});

test('축2 미커밋용량초과 · 지시문에 경로나 파일 이름(NFC · 대소문자 무시)이 나오면 로컬 전환', t => {
  const 뿌리 = 저장소만들기(t);
  쓰기(뿌리, 'media/Clip.mp4', 500);
  쓰기(뿌리, 'docs/마케팅/ab', 500);
  for (const 글 of ['media/clip.mp4를 편집해라', 'CLIP.MP4 자막', 'docs/마케팅/ab 정리']) {
    const r = 초과인가(뿌리, { 원래글: 글 });
    assert.equal(r.초과, true, 글);
    assert.match(r.까닭, /MiB를 넘는다/);
  }
  // NFD로 쓴 지시문도 NFC 경로와 같게 본다
  쓰기(뿌리, 'docs/마케팅/영상.mov', 500);
  assert.equal(초과인가(뿌리, { 원래글: '영상.mov'.normalize('NFD') }).초과, true);
});

test('축2 미커밋용량초과 · 추적 수정(M) · 새로 올림(A) 10 MiB 초과 미디어는 로컬 전환', t => {
  const 뿌리 = 저장소만들기(t);
  쓰기(뿌리, 'v.mp4', 10);
  git돌리기(뿌리, ['add', 'v.mp4']);
  git돌리기(뿌리, ['commit', '-q', '-m', 'v']);
  쓰기(뿌리, 'v.mp4', 500);
  const 수정 = 초과인가(뿌리);
  assert.equal(수정.초과, true);
  assert.match(수정.까닭, /\(v\.mp4\)/);
  git돌리기(뿌리, ['checkout', '--', 'v.mp4']);
  쓰기(뿌리, 'n.mp4', 500);
  git돌리기(뿌리, ['add', 'n.mp4']);
  const 올림 = 초과인가(뿌리);
  assert.equal(올림.초과, true);
  assert.match(올림.까닭, /\(n\.mp4\)/);
});

test('축2 미커밋용량초과 · git rm --cached 복합 상태(D + ??) 10 MiB 초과는 로컬 전환(A5 · CA1)', t => {
  const 뿌리 = 저장소만들기(t);
  쓰기(뿌리, 'big.mp4', 500);
  git돌리기(뿌리, ['add', 'big.mp4']);
  git돌리기(뿌리, ['commit', '-q', '-m', 'big']);
  git돌리기(뿌리, ['rm', '-q', '--cached', 'big.mp4']);
  const 상태 = git돌리기(뿌리, ['status', '--porcelain=v1', '--untracked-files=all']);
  assert.match(상태, /^D  big\.mp4$/m);
  assert.match(상태, /^\?\? big\.mp4$/m);
  const r = 초과인가(뿌리);
  assert.equal(r.초과, true);
  assert.match(r.까닭, /\(big\.mp4\)/);
});

test('축2 미커밋용량초과 · 비추적이어도 데이터 · 코드 파일(.json · .sqlite · .csv · .js · .txt · .bin)은 로컬 전환(GA9)', t => {
  for (const 이름 of ['data.json', 'db.sqlite', 'rows.csv', 'gen.js', 'log.txt', 'blob.bin']) {
    const 뿌리 = 저장소만들기(t);
    쓰기(뿌리, `out/${이름}`, 500);
    const r = 초과인가(뿌리);
    assert.equal(r.초과, true, 이름);
    assert.match(r.까닭, new RegExp(이름.replace('.', '\\.')));
  }
});

test('축2 미커밋용량초과 · 보낼 합계가 전체최대를 넘으면 로컬 전환(건너뛴 미디어는 합에 넣지 않는다)', t => {
  const 뿌리 = 저장소만들기(t);
  쓰기(뿌리, 'skip.mp4', 5000);
  for (let i = 0; i < 11; i++) 쓰기(뿌리, `f${i}.txt`, 99);
  const r = 초과인가(뿌리);
  assert.equal(r.초과, true);
  assert.match(r.까닭, /미커밋 변경이 .*MiB를 넘는다/);
  fs.rmSync(path.join(뿌리, 'f0.txt'));
  fs.rmSync(path.join(뿌리, 'f1.txt'));
  assert.deepEqual(초과인가(뿌리), { 초과: false, 까닭: null });
});

test('축2 미커밋용량초과 · SYNK_LOAD_GUARD=off면 미디어 예외를 쓰지 않는다(도입 전 동작)', t => {
  const 뿌리 = 저장소만들기(t);
  쓰기(뿌리, 'docs/마케팅/reel.mp4', 500);
  for (const v of ['off', 'OFF', ' off ']) {
    const r = 초과인가(뿌리, { env: { SYNK_LOAD_GUARD: v } });
    assert.equal(r.초과, true, v);
    assert.match(r.까닭, /reel\.mp4/);
  }
  assert.equal(초과인가(뿌리, { env: { SYNK_LOAD_GUARD: 'on' } }).초과, false);
});

test('축2 미커밋용량초과 · --동기화경로 밖의 미커밋은 세지 않고, 안은 그대로 센다', t => {
  const 뿌리 = 저장소만들기(t);
  쓰기(뿌리, 'other/huge.json', 500);
  쓰기(뿌리, 'src/ok.js', 40);
  assert.deepEqual(초과인가(뿌리, { 동기화경로: ['src'] }), { 초과: false, 까닭: null });
  assert.deepEqual(초과인가(뿌리, { 동기화경로: ['src/ok.js'] }), { 초과: false, 까닭: null });
  assert.equal(초과인가(뿌리, { 동기화경로: ['other'] }).초과, true);
  assert.equal(초과인가(뿌리, { 동기화경로: ['oth'] }).초과, false, '접두 글자만 같은 경로는 하위가 아니다');
  assert.equal(초과인가(뿌리, { 동기화경로: [] }).초과, true, '빈 목록은 전체를 본다');
});

test('축2 auto · 원격전확인이 지시문(원래글)을 미커밋 판정에 넘긴다 — 언급된 대용량 미디어면 로컬, 아니면 원격', async t => {
  const 뿌리 = 저장소만들기(t);
  쓰기(뿌리, 'docs/마케팅/reel.mp4', 500);
  const 원격판 = 라우팅판();
  const r1 = await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, { ...원격판.덧, 미커밋한도: 한도 }));
  assert.equal(r1.값, 0);
  assert.equal(원격판.기록.원격.length, 1, r1.글);
  const 로컬판 = 라우팅판();
  const r2 = await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, { ...로컬판.덧, 원래글: 'reel.mp4 자막을 고쳐라', 미커밋한도: 한도 }));
  assert.equal(r2.값, 0);
  assert.match(r2.글, /reel\.mp4\) · 이 PC에서 실행한다/);
  assert.deepEqual(로컬판.기록.원격, []);
  assert.equal(로컬판.기록.로컬.length, 1);
});

test('축2 auto · 잠금대기초 기본 30초, SYNK_LOAD_GUARD=off면 5초, 덧.잠금대기초가 우선', async t => {
  const 뿌리 = 저장소만들기(t);
  for (const [env, 덧더, 기대] of [[{}, {}, 30], [{ SYNK_LOAD_GUARD: 'off' }, {}, 5], [{}, { 잠금대기초: 9 }, 9]]) {
    const 판값 = 라우팅판();
    const r = await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], env, { ...판값.덧, ...덧더 }));
    assert.equal(r.값, 0);
    assert.equal(판값.기록.원격[0].덧.잠금대기초, 기대, JSON.stringify(env));
  }
});

// ── --동기화경로 ───────────────────────────────────────────────────

test('축2 --동기화경로 · 정규화(Windows만 \\ → / · 앞뒤 / · 쉼표 · 여러 번)와 절대 경로 · .. · 빈 경로 거절(종료 2)', async () => {
  assert.deepEqual(라우팅장부.동기화경로풀기('src\\a/, docs//b/ ,,', { platform: 'win32' }), ['src/a', 'docs/b']);
  assert.deepEqual(라우팅장부.동기화경로풀기('src\\a/, docs//b/ ,,', { platform: 'linux' }), ['src\\a', 'docs/b'], '리눅스의 \\는 이름의 한 글자');
  const 기대 = process.platform === 'win32' ? ['a/b', 'c', 'd'] : ['a\\b', 'c', 'd'];
  assert.deepEqual(원격본.인자읽기(['--동기화경로', 'a\\b', '--동기화경로', 'c,d/']).동기화경로, 기대);
  assert.deepEqual(원격본.인자읽기([]).동기화경로, []);
  for (const 나쁜 of ['../x', 'a/../b', '/abs', 'C:\\x', 'c:/x', '\\\\srv\\share', ',,', '  ', '.', './/.']) {
    assert.throws(() => 원격본.인자읽기(['--동기화경로', 나쁜]), e => e.종료 === 2, 나쁜);
    const 판값 = 라우팅판();
    const r = await stderr잡기(() => 오푸스워커.실행(['--동기화경로', 나쁜], {}, 판값.덧));
    assert.equal(r.값, 2, 나쁜);
    assert.deepEqual(판값.기록.로컬, []);
  }
  assert.deepEqual(오푸스워커.기본인자조립({ model: 'm', 넘길: ['-x'], 동기화경로: ['src', 'docs/a'], 로컬사유: 'secrets' }),
    ['--model', 'm', '--동기화경로', 'src', '--동기화경로', 'docs/a', '--', '-x']);
  assert.deepEqual(원격본.로컬인자(['--model', 'm', '--동기화경로', 'src', '--로컬대체', '--', '--동기화경로', 'z']), ['--model', 'm', '--', '--동기화경로', 'z']);
});

test('축2 --동기화경로 · auto가 원격에 --동기화경로를 넘긴다(--로컬사유는 넘기지 않는다)', async t => {
  const 뿌리 = 저장소만들기(t);
  const 판값 = 라우팅판();
  await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리, '--동기화경로', 'src\\x', '--로컬사유', 'test'], { SYNK_OPUS_REMOTE: '1' }, 판값.덧));
  assert.deepEqual(판값.기록.원격[0].argv, ['--model', 'claude-opus-5-5', '--작업폴더', 뿌리, '--동기화경로', process.platform === 'win32' ? 'src/x' : 'src\\x']);
});

test('축2 로컬스냅샷 · --동기화경로 밖은 보내지 않고 제외(동기화경로 밖)에 남겨 충돌 보호를 유지한다 · 미지정이면 그대로', t => {
  const 뿌리 = 저장소만들기(t);
  쓰기(뿌리, 'src/in.js', 10);
  쓰기(뿌리, 'other/out.js', 10);
  fs.writeFileSync(path.join(뿌리, 'a.txt'), 'changed');
  const s = 원격본.로컬스냅샷(뿌리, { 동기화경로: ['src'] });
  assert.deepEqual(s.보낼.map(f => f.path), ['src/in.js']);
  assert.deepEqual(s.제외.map(x => [x.path, x.까닭]).sort(), [['a.txt', '동기화경로 밖'], ['other/out.js', '동기화경로 밖']]);
  // 서버가 제외한 경로를 바꿔 오면 충돌로 본다(기존 충돌찾기 보호)
  const 머리 = git돌리기(뿌리, ['rev-parse', 'HEAD']).trim();
  const { 충돌 } = 원격본.충돌찾기(뿌리, 머리, s, [{ path: 'other/out.js', status: 'M' }, { path: 'src/in.js', status: 'M' }]);
  assert.deepEqual(충돌.filter(c => c.path === 'other/out.js').map(c => c.까닭), ['서버로 보내지 않은 이 PC의 변경이 있다']);
  assert.ok(!충돌.some(c => c.path === 'src/in.js' && c.까닭 === '서버로 보내지 않은 이 PC의 변경이 있다'));
  const 전체 = 원격본.로컬스냅샷(뿌리);
  assert.deepEqual(전체.보낼.map(f => f.path).sort(), ['a.txt', 'other/out.js', 'src/in.js']);
  assert.deepEqual(전체.제외, []);
});

// ── 3-2-2 · --로컬사유 · 장부 ──────────────────────────────────────

test('축2 --로컬사유 · 허용 코드는 통과, 목록 밖은 종료 2, 환경변수(SYNK_LOCAL_REASON)로 전파하지 않는다', async () => {
  for (const 코드 of 라우팅장부.로컬사유목록) {
    const 판값 = 라우팅판();
    const r = await stderr잡기(() => 오푸스워커.실행(['--로컬', '--로컬사유', 코드], {}, 판값.덧));
    assert.equal(r.값, 0, 코드);
    assert.equal(판값.기록.로컬[0].옵션.로컬사유, 코드);
    assert.equal(판값.기록.로컬[0].env.SYNK_LOCAL_REASON, undefined);
  }
  for (const 나쁜 of ['nope', '', 'Scheduler']) {
    const 판값 = 라우팅판();
    const r = await stderr잡기(() => 오푸스워커.실행(['--로컬', '--로컬사유', 나쁜], {}, 판값.덧));
    assert.equal(r.값, 2, 나쁜);
    assert.match(r.글, /--로컬사유는/);
    assert.deepEqual(판값.기록.로컬, []);
  }
  const 값없음 = await stderr잡기(() => 오푸스워커.실행(['--로컬사유'], {}, 라우팅판().덧));
  assert.equal(값없음.값, 2);
  for (const f of ['오푸스워커.js', '원격오푸스워커.js', 'lib/오푸스라우팅장부.js', '클로드예약/실행.js', '아침점검.js']) {
    assert.ok(!fs.readFileSync(path.join(__dirname, '..', 'tools', ...f.split('/')), 'utf8').includes('SYNK_LOCAL_REASON'), f);
  }
});

test('축2 비시험 맥락 · 사유 없는 --로컬은 막지 않고 stderr 경고 1줄 + unspecified_local 기록, 사유가 있으면 경고 없이 그 사유', async t => {
  const 장 = 임시장부(t);
  const 판값 = 라우팅판({ 로컬답: 5 });
  const r = await stderr잡기(() => 오푸스워커.실행(['--로컬', '--model', 'm'], {}, { ...판값.덧, 장부파일: 장.파일, 장부강제: true }));
  assert.equal(r.값, 5);
  assert.equal(r.글, '[오푸스워커] 참고: --로컬 호출에 --로컬사유가 없다(unspecified_local로 기록) · 로컬 고정 사유가 없으면 원격 우선(기본 auto)을 쓴다\n');
  assert.equal(판값.기록.로컬.length, 1);
  const [줄] = 장.줄들();
  assert.deepEqual(Object.keys(줄).sort(), ['durationMs', 'exitCode', 'model', 'reasonCode', 'requestedMode', 'resolvedTarget', 'runId', 'source', 'ts']);
  // source: 작업 폴더(없으면 지금 폴더) 이름표 — 홈 경로 · 계정명은 남기지 않는다(출처태그)
  assert.equal(줄.source, require('../tools/lib/오푸스라우팅장부.js').출처태그({ 작업폴더: process.cwd() }));
  assert.ok(!줄.source.includes(require('node:os').homedir()));
  assert.equal(줄.requestedMode, 'local');
  assert.equal(줄.resolvedTarget, 'local');
  assert.equal(줄.reasonCode, 'unspecified_local');
  assert.equal(줄.exitCode, 5);
  assert.equal(줄.model, 'm');
  assert.match(줄.runId, /^[0-9a-f-]{36}$/);
  assert.ok(Number.isInteger(줄.durationMs) && 줄.durationMs >= 0);
  assert.ok(!JSON.stringify(줄).includes('라우팅 지시'), '지시문 원문을 적지 않는다');
  const 사유 = await stderr잡기(() => 오푸스워커.실행(['--로컬', '--로컬사유', 'secrets'], {}, { ...라우팅판().덧, 장부파일: 장.파일, 장부강제: true }));
  assert.equal(사유.글, '');
  assert.equal(장.줄들()[1].reasonCode, 'secrets');
  // SYNK_OPUS_LOCAL=1(환경 로컬)은 env-local · --로컬사유가 있으면 그 사유
  await 오푸스워커.실행([], { SYNK_OPUS_LOCAL: '1' }, { ...라우팅판().덧, 장부파일: 장.파일, 장부강제: true });
  await 오푸스워커.실행(['--로컬사유', 'fallback'], { SYNK_OPUS_LOCAL: '1' }, { ...라우팅판().덧, 장부파일: 장.파일, 장부강제: true });
  assert.deepEqual(장.줄들().slice(2).map(x => [x.requestedMode, x.resolvedTarget, x.reasonCode]), [['local', 'local', 'env-local'], ['local', 'local', 'fallback']]);
  // --작업폴더가 있으면 그 경로의 불투명 식별자(dir-<8hex>)가 source다
  const 커스텀폴더 = path.join(require('node:os').tmpdir(), 'wt 이름!');
  await 오푸스워커.실행(['--로컬', '--작업폴더', 커스텀폴더], {}, { ...라우팅판().덧, 장부파일: 장.파일, 장부강제: true });
  assert.equal(장.줄들()[4].source, 라우팅장부.출처태그({ 작업폴더: 커스텀폴더 }));
  assert.match(장.줄들()[4].source, /^dir-[0-9a-f]{8}$/);
});

test('축2 SYNK_LOAD_GUARD=off · 장부강제여도 경고 · 장부 기록을 모두 생략한다', async t => {
  const 장 = 임시장부(t);
  const r = await stderr잡기(() => 오푸스워커.실행(['--로컬'], { SYNK_LOAD_GUARD: 'off' }, { ...라우팅판().덧, 장부파일: 장.파일, 장부강제: true }));
  assert.equal(r.값, 0);
  assert.equal(r.글, '');
  assert.equal(fs.existsSync(장.파일), false);
});

test('축2 시험 맥락(NODE_TEST_CONTEXT · SYNK_CLAUDE_BIN)은 경고 · 장부 완전 무음 — 시험 실행기 밖 자식 프로세스에서 env만으로 가른다(CA4 · A6)', t => {
  const 장 = 임시장부(t);
  const 글 = `const w = require(${JSON.stringify(워커)});
    const 장부파일 = ${JSON.stringify(장.파일)};
    const 덧 = { 장부파일, 원래글: '지시', 실행로컬: async () => 0 };
    (async () => {
      for (const env of [{ NODE_TEST_CONTEXT: 'child' }, { SYNK_CLAUDE_BIN: 'x.js' }, { SYNK_LOAD_GUARD: 'off' }, {}]) {
        process.stderr.write('@@' + JSON.stringify(env) + '\\n');
        await w.실행(['--로컬'], env, 덧);
      }
    })();`;
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.SYNK_CLAUDE_BIN;
  delete env.SYNK_LOAD_GUARD;
  const 자식 = spawnSync(process.execPath, ['-e', 글], { env, encoding: 'utf8', timeout: 30000 });
  assert.equal(자식.status, 0, 자식.stderr);
  const 조각 = 자식.stderr.split('@@').filter(Boolean);
  assert.equal(조각.length, 4, 자식.stderr);
  for (const c of 조각.slice(0, 3)) assert.ok(!c.includes('참고:'), c);
  assert.match(조각[3], /참고: --로컬 호출에 --로컬사유가 없다/);
  const 줄들 = 장.줄들();
  assert.equal(줄들.length, 1, '시험 맥락 · 가드 끔은 장부에 쓰지 않는다');
  assert.equal(줄들[0].reasonCode, 'unspecified_local');
});

test('축2 시험 맥락에서 장부파일 없이 부르면 PC 공용 장부를 건드리지 않는다 — 임시 LOCALAPPDATA · XDG_STATE_HOME 자식에서 확인(GA17)', t => {
  const 바탕 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-opus-state-'));
  t.after(() => fs.rmSync(바탕, { recursive: true, force: true }));
  const 장부 = path.join(바탕, 'synk', 'opus-routing.jsonl');
  const 글 = `const w = require(${JSON.stringify(워커)});
    (async () => {
      const 덧 = { 원래글: '지시', 실행로컬: async () => 0 };
      await w.실행(['--로컬'], process.env, 덧);
      await w.실행(['--로컬'], {}, 덧);
      process.stdout.write(require('node:fs').existsSync(${JSON.stringify(장부)}) ? '있음' : '없음');
      // 대조: 장부강제면 같은 기본 경로(임시 바탕)에 쓴다 — 위 확인이 실제 경로를 보고 있었다는 증거
      await w.실행(['--로컬', '--로컬사유', 'test'], { LOCALAPPDATA: ${JSON.stringify(바탕)}, XDG_STATE_HOME: ${JSON.stringify(바탕)} }, { ...덧, 장부강제: true });
      process.stdout.write(require('node:fs').existsSync(${JSON.stringify(장부)}) ? '|있음' : '|없음');
    })();`;
  const env = { ...process.env, NODE_TEST_CONTEXT: 'child-v8', LOCALAPPDATA: 바탕, XDG_STATE_HOME: 바탕 };
  delete env.SYNK_OPUS_ROUTING_LEDGER;
  delete env.SYNK_LOAD_GUARD;
  const 자식 = spawnSync(process.execPath, ['-e', 글], { env, encoding: 'utf8', timeout: 30000 });
  assert.equal(자식.status, 0, 자식.stderr);
  assert.equal(자식.stdout, '없음|있음', 자식.stderr);
});

test('축2 runId 단일 레코드 · auto 원격 성공은 remote, 지시문 전 원격 실패로 로컬 콜백이면 local/fallback 한 줄만', async t => {
  const 뿌리 = 저장소만들기(t);
  const 장 = 임시장부(t);
  const 덧공통 = { 장부파일: 장.파일, 장부강제: true };
  const 성공 = 라우팅판({ 원격답: async () => 0 });
  assert.equal((await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, { ...성공.덧, ...덧공통 }))).값, 0);
  const 대체 = 라우팅판({ 원격답: async (argv, env, 덧) => 덧.로컬실행(), 로컬답: 4 });
  assert.equal((await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, { ...대체.덧, ...덧공통 }))).값, 4);
  assert.equal(대체.기록.로컬.length, 1);
  // 지시문을 보낸 뒤 실패(종료 1)는 이 PC에서 다시 돌지 않고 remote · exitCode 1로 남는다
  const 뒤실패 = 라우팅판({ 원격답: async () => 1 });
  assert.equal((await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, { ...뒤실패.덧, ...덧공통 }))).값, 1);
  assert.deepEqual(뒤실패.기록.로컬, []);
  const 줄들 = 장.줄들();
  assert.deepEqual(줄들.map(x => [x.requestedMode, x.resolvedTarget, x.reasonCode, x.exitCode]),
    [['auto', 'remote', 'remote', 0], ['auto', 'local', 'fallback', 4], ['auto', 'remote', 'remote', 1]]);
  assert.equal(new Set(줄들.map(x => x.runId)).size, 3);
});

test('축2 장부 · 원격 강제 · 사전 확인 실패 · 서버 꺼짐 · --resume · 원격 예외의 사유와 종료 코드', async t => {
  const 뿌리 = 저장소만들기(t);
  const 장 = 임시장부(t);
  const 덧공통 = { 장부파일: 장.파일, 장부강제: true };
  await 오푸스워커.실행(['--원격'], {}, { ...라우팅판({ 원격답: async () => 3 }).덧, ...덧공통 });
  await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, { ...라우팅판().덧, 열쇠있음: () => false, ...덧공통 }));
  await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, { ...라우팅판({ 주소: null }).덧, ...덧공통 }));
  await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리, '--', '--resume', 'sess-1'], {}, { ...라우팅판().덧, ...덧공통 }));
  await assert.rejects(stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, { ...라우팅판({ 원격답: async () => { throw new Error('원격 터짐'); } }).덧, ...덧공통 })), /원격 터짐/);
  assert.deepEqual(장.줄들().map(x => [x.requestedMode, x.resolvedTarget, x.reasonCode, x.exitCode]), [
    ['remote', 'remote', 'remote-forced', 3],
    ['auto', 'local', 'auto-precheck', 0],
    ['auto', 'local', 'auto-precheck', 0],
    ['auto', 'local', 'resume', 0],
    ['auto', 'remote', 'remote', 1],
  ]);
});

test('축2 장부 · 5 MiB 이상이면 .1로 옮기고(덮어쓰기) 새 파일에 쓴다 · 쓰기 실패는 종료 코드를 바꾸지 않는다', async t => {
  const 장 = 임시장부(t);
  fs.writeFileSync(`${장.파일}.1`, 'old\n');
  fs.writeFileSync(장.파일, Buffer.alloc(5 * 1024 * 1024, 0x20));
  assert.equal(await 오푸스워커.실행(['--로컬', '--로컬사유', 'test'], {}, { ...라우팅판({ 로컬답: 6 }).덧, 장부파일: 장.파일, 장부강제: true }), 6);
  assert.equal(fs.statSync(`${장.파일}.1`).size, 5 * 1024 * 1024);
  const 줄들 = 장.줄들();
  assert.equal(줄들.length, 1);
  assert.equal(줄들[0].exitCode, 6);
  // 5 MiB 미만은 그대로 덧붙인다
  await 오푸스워커.실행(['--로컬', '--로컬사유', 'test'], {}, { ...라우팅판().덧, 장부파일: 장.파일, 장부강제: true });
  assert.equal(장.줄들().length, 2);
  // 장부 자리가 폴더면 쓰기가 실패해도 종료 코드는 그대로
  const 폴더 = path.join(장.dir, '폴더장부');
  fs.mkdirSync(폴더);
  assert.equal(await 오푸스워커.실행(['--로컬', '--로컬사유', 'test'], {}, { ...라우팅판({ 로컬답: 7 }).덧, 장부파일: 폴더, 장부강제: true }), 7);
});

test('축2 원격오푸스워커 로컬실행 · 폴백 때 `--` 앞에 --로컬사유 fallback을 붙이고(이미 있으면 그대로) SYNK_OPUS_LOCAL=1만 환경으로 넘긴다', async t => {
  const 받음 = [];
  const 오푸스 = { 실행: async (argv, env) => { 받음.push({ argv, env }); return 0; } };
  await 원격본.로컬실행(['--model', 'm', '--', '--x'], { A: '1' }, { 원래글: '지시', 오푸스 });
  const a0 = 받음[0].argv;
  assert.ok(a0.indexOf('--로컬사유') >= 0 && a0.indexOf('--로컬사유') < a0.indexOf('--'), JSON.stringify(a0));
  assert.equal(a0[a0.indexOf('--로컬사유') + 1], 'fallback');
  assert.deepEqual(a0.slice(a0.indexOf('--')), ['--', '--x']);
  assert.equal(받음[0].env.SYNK_OPUS_LOCAL, '1');
  assert.equal(받음[0].env.SYNK_LOCAL_REASON, undefined);
  await 원격본.로컬실행(['--model', 'm'], {}, { 원래글: '지시', 지시문파일: 'p.md', 오푸스 });
  assert.deepEqual(받음[1].argv, ['--로컬사유', 'fallback', '--model', 'm']);
  await 원격본.로컬실행(['--로컬사유', 'secrets', '--model', 'm'], {}, { 원래글: '지시', 지시문파일: 'p.md', 오푸스 });
  assert.deepEqual(받음[2].argv, ['--로컬사유', 'secrets', '--model', 'm']);
  // `--` 뒤의 같은 글자는 claude 인자다 — 앞에 사유를 붙인다
  await 원격본.로컬실행(['--model', 'm', '--', '--로컬사유'], {}, { 원래글: '지시', 지시문파일: 'p.md', 오푸스 });
  assert.deepEqual(받음[3].argv, ['--로컬사유', 'fallback', '--model', 'm', '--', '--로컬사유']);
  // 실제 오푸스워커가 그 인자를 받아 local/fallback 한 줄로 적는다
  const 장 = 임시장부(t);
  const 진짜 = { 실행: (argv, env) => 오푸스워커.실행(argv, env, { 원래글: '지시', 실행로컬: async () => 0, 장부파일: 장.파일, 장부강제: true }) };
  assert.equal(await 원격본.로컬실행(['--model', 'm'], {}, { 원래글: '지시', 지시문파일: 'p.md', 오푸스: 진짜 }), 0);
  assert.deepEqual(장.줄들().map(x => [x.requestedMode, x.resolvedTarget, x.reasonCode]), [['local', 'local', 'fallback']]);
});

test('축2 PC 공용 장부 경로 · 로테이션(.1) 합산 · 원격오푸스워커 직접 호출 단일 기록(폴백 · 위임 이중 기록 없음)', async t => {
  // 1) PC 공용 기본장부파일경로(env) — SYNK_OPUS_ROUTING_LEDGER > LOCALAPPDATA/synk/opus-routing.jsonl
  const 임지 = path.join(os.tmpdir(), 'custom-routing.jsonl');
  assert.equal(라우팅장부.기본장부파일경로({ SYNK_OPUS_ROUTING_LEDGER: 임지 }), path.resolve(임지));
  assert.equal(
    라우팅장부.기본장부파일경로({ LOCALAPPDATA: 'C:\\Users\\x\\AppData\\Local' }, { platform: 'win32' }),
    path.join('C:\\Users\\x\\AppData\\Local', 'synk', 'opus-routing.jsonl'),
  );
  // 2) 원격오푸스워커 직접 호출 — 로컬대체 없는 실패는 remote-direct 1줄, --로컬대체 폴백 시는 원격 쪽 기록 생략(이중 기록 0건)
  const 뿌리 = 저장소만들기(t);
  const 장 = 임시장부(t);
  const 막힌서버 = { 서버이름: 'synk-worker-1', 주소얻기: async () => { throw new Error('서버 꺼짐'); } };
  const 가짜오푸스 = { ...오푸스워커, 계정차례: () => ({ 목록: [{ 이름: 'a', configDir: 뿌리 }], 고정: null }), 인증확인: () => ({ 됨: true }) };
  const 실패 = await stderr잡기(() => 원격본.실행(['--구독만', '--작업폴더', 뿌리], {}, {
    원래글: '직접 원격', 오푸스: 가짜오푸스, 일꾼서버: 막힌서버, 열쇠있음: () => true, 장부파일: 장.파일, 장부강제: true,
  }));
  assert.equal(실패.값, 1);
  // 서버 꺼짐은 지시문을 한 번도 보내지 않은 실패라 원격 · 로컬 실행 모두 0건 — aborted/remote-precheck-failed(r2 GA12)
  assert.deepEqual(장.줄들().map(x => [x.requestedMode, x.resolvedTarget, x.reasonCode, x.exitCode]), [['remote-direct', 'aborted', 'remote-precheck-failed', 1]]);
  // 폴백이 걸리면 원격오푸스워커는 적지 않고 로컬실행(오푸스워커)만 local/fallback 1줄 적는다
  let 폴백호출 = 0;
  const 폴백 = await stderr잡기(() => 원격본.실행(['--구독만', '--로컬대체', '--작업폴더', 뿌리], {}, {
    원래글: '폴백 원격', 오푸스: 가짜오푸스, 일꾼서버: 막힌서버, 열쇠있음: () => true, 장부파일: 장.파일, 장부강제: true,
    로컬실행: async () => { 폴백호출 += 1; return 0; },
  }));
  assert.equal(폴백.값, 0);
  assert.equal(폴백호출, 1);
  assert.equal(장.줄들().length, 1, '폴백 시 원격오푸스워커가 이중 기록하지 않는다');
  // 오푸스워커 위임 시 장부생략: true를 넘긴다
  const 판값 = 라우팅판();
  await stderr잡기(() => 오푸스워커.실행(['--작업폴더', 뿌리], {}, { ...판값.덧, 장부파일: 장.파일, 장부강제: true }));
  assert.equal(판값.기록.원격[0].덧.장부생략, true);
  // 3) 아침점검 오푸스라우팅점검은 로테이션 백업(.1)과 본 파일을 함께 읽어 최근 24시간을 누락하지 않는다
  const 아침점검 = require('../tools/아침점검.js');
  const 지금 = new Date('2026-12-09T09:00:00.000Z');
  const t1 = new Date(지금.getTime() - 2 * 3600_000).toISOString();
  const t2 = new Date(지금.getTime() - 1 * 3600_000).toISOString();
  const 장2 = 임시장부(t);
  fs.writeFileSync(`${장2.파일}.1`, `${JSON.stringify({ ts: t1, runId: 'rot-1', requestedMode: 'remote-direct', resolvedTarget: 'remote', reasonCode: 'remote-direct', exitCode: 0 })}\n`);
  fs.writeFileSync(장2.파일, `${JSON.stringify({ ts: t2, runId: 'rot-2', requestedMode: 'local', resolvedTarget: 'local', reasonCode: 'scheduler', exitCode: 0 })}\n`);
  const 요약 = 아침점검.오푸스라우팅점검({ 장부파일: 장2.파일, 지금, env: {} });
  assert.equal(요약.total, 2);
  assert.equal(요약.remote, 1);
  assert.equal(요약.local, 1);
  assert.equal(요약.remotePct, 50);
});

test('GA8 · GA9 · GA10 · A6 · 동기화경로풀기는 빈 경로를 거절하고, Windows/Linux 모두 NFC와 NFD를 합치지 않는다', () => {
  for (const 빈 of [',,', '  ', '.', '', ' , . ,']) assert.throws(() => 라우팅장부.동기화경로풀기(빈), /유효한 경로가 없다/, JSON.stringify(빈));
  const nfd = '한글'.normalize('NFD');
  assert.deepEqual(라우팅장부.동기화경로풀기(`docs/${nfd}`, { platform: 'linux' }), [`docs/${nfd}`], '리눅스는 NFD를 합치지 않는다');
  assert.deepEqual(라우팅장부.동기화경로풀기(`docs/${nfd}`, { platform: 'win32' }), [`docs/${nfd}`], 'Windows NTFS도 NFD와 NFC를 합치지 않는다(r2 GA8 · A6)');
  // 리눅스: src 지정에 src\else.txt(다른 이름) · NFD 별개 파일 · 대소문자 다른 Src는 들지 않는다
  const 리 = { platform: 'linux' };
  assert.equal(라우팅장부.동기화경로안('src/a.js', ['src'], 리), true);
  assert.equal(라우팅장부.동기화경로안('src\\else.txt', ['src'], 리), false);
  assert.equal(라우팅장부.동기화경로안('Src/a.js', ['src'], 리), false);
  assert.equal(라우팅장부.동기화경로안(`docs/${nfd}/a.md`, ['docs/한글'], 리), false);
  assert.equal(라우팅장부.동기화경로안('docs/한글/a.md', ['docs/한글/'], 리), true);
  // Windows: 역슬래시 · 대소문자만 접고, NFD 별개 폴더는 포함하지 않는다(r2 GA8 · A2 · A6)
  const 윈 = { platform: 'win32' };
  assert.equal(라우팅장부.동기화경로안('src\\else.txt', ['src'], 윈), true);
  assert.equal(라우팅장부.동기화경로안('Src/a.js', ['src'], 윈), true);
  assert.equal(라우팅장부.동기화경로안(`docs/${nfd}/a.md`, ['docs/한글'], 윈), false);
  assert.equal(라우팅장부.동기화경로안(`docs/${nfd}/a.md`, [`docs/${nfd}`], 윈), true);
  // r3 GA9: Windows에서도 1:N 소문자 분해(터키어 İ U+0130 vs NFD I+U+0307)로 별개 폴더가 섞이지 않는다
  assert.equal(라우팅장부.동기화경로안('docs/I\u0307/a.md', ['docs/\u0130'], 윈), false);
  assert.equal(라우팅장부.동기화경로안('docs/\u0130/a.md', ['docs/\u0130'], 윈), true);
  assert.equal(라우팅장부.동기화경로안('srcx/a.js', ['src'], 윈), false);
});

test('GA4 · 장부 로테이션은 OS 잠금 안에서 하고, 잠금이 바쁘면 옮기지 않고 덧붙이기만 한다', t => {
  const 장 = 임시장부(t);
  fs.writeFileSync(`${장.파일}.1`, 'old\n');
  fs.writeFileSync(장.파일, `${JSON.stringify({ n: 0 })}\n`);
  const { OS잠금 } = require('../tools/lib/OS잠금.js');
  const 남 = OS잠금(`${장.파일}.lock.sqlite`);
  assert.ok(!남.busy);
  try {
    assert.equal(라우팅장부.장부기록(장.파일, { n: 1 }, { 최대: 5, 기다림ms: 50 }), true);
  } finally { 남.풀기(); }
  assert.equal(fs.readFileSync(`${장.파일}.1`, 'utf8'), 'old\n', '잠금이 바쁘면 .1을 덮어쓰지 않는다');
  assert.deepEqual(장.줄들(), [{ n: 0 }, { n: 1 }], '덧붙이기는 한다');
  assert.equal(라우팅장부.장부기록(장.파일, { n: 2 }, { 최대: 5 }), true);
  assert.deepEqual(fs.readFileSync(`${장.파일}.1`, 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x)), [{ n: 0 }, { n: 1 }], '잠금을 잡으면 옮긴다');
  assert.deepEqual(장.줄들(), [{ n: 2 }]);
  // 여러 프로세스가 동시에 써도 줄이 깨지거나 빠지지 않는다(로테이션 없음)
  const 장2 = 임시장부(t);
  const 글 = `const l = require(${JSON.stringify(require.resolve('../tools/lib/오푸스라우팅장부.js'))});
    for (let i = 0; i < 40; i++) l.장부기록(${JSON.stringify(장2.파일)}, { p: process.pid, i });`;
  const 자식들 = Array.from({ length: 3 }, () => require('node:child_process').spawn(process.execPath, ['-e', 글], { stdio: 'ignore' }));
  return Promise.all(자식들.map(c => new Promise(r => c.once('exit', r)))).then(() => {
    assert.equal(장2.줄들().length, 120);
  });
});

test('r2 GA2 · SYNK_LOAD_GUARD=off여도 호출자가 명시한 --동기화경로 전송 범위 제한은 유지한다', t => {
  const 뿌리 = 저장소만들기(t);
  쓰기(뿌리, 'src/in.js', 10);
  쓰기(뿌리, 'other/big.bin', 500);
  assert.equal(초과인가(뿌리, { 동기화경로: ['src'] }).초과, false);
  assert.equal(초과인가(뿌리, { 동기화경로: ['src'], env: { SYNK_LOAD_GUARD: 'off' } }).초과, false, '명시 범위 밖 파일은 가드 끔에서도 포함하지 않는다');
  const 켜짐 = 원격본.로컬스냅샷(뿌리, { 동기화경로: ['src'], env: {} });
  assert.deepEqual(켜짐.보낼.map(f => f.path), ['src/in.js']);
  const 꺼짐 = 원격본.로컬스냅샷(뿌리, { 동기화경로: ['src'], env: { SYNK_LOAD_GUARD: 'off' } });
  assert.deepEqual(꺼짐.보낼.map(f => f.path), ['src/in.js'], 'SYNK_LOAD_GUARD=off에서도 범위 밖 파일을 서버에 보내지 않는다');
  assert.deepEqual(꺼짐.제외.map(x => [x.path, x.까닭]), [['other/big.bin', '동기화경로 밖']]);
});

test('GB13 · GB14 · 직접 원격 호출 — 지시문 전 실패는 local/remote-precheck-failed, 폴백은 requestedMode remote-direct · 대기 합산 durationMs 한 줄', async t => {
  const 뿌리 = 저장소만들기(t);
  const 장 = 임시장부(t);
  let 주소얻기호출수 = 0;
  const 막힌서버 = { 서버이름: 'synk-worker-1', 주소얻기: async () => { 주소얻기호출수 += 1; await new Promise(r => setTimeout(r, 60)); throw new Error('서버 꺼짐'); } };
  const 받은덧 = [];
  // 계정검사 · 계정차례 · 고정파일경로를 모두 모의해 claude 구독 계정이 없는 리눅스 CI에서도 막힌서버.주소얻기까지 결정적으로 닿게 한다.
  const 가짜오푸스 = {
    ...오푸스워커,
    계정검사: () => [{ 이름: 'a', 상태: 'ok', configDir: 뿌리 }],
    계정차례: (_env, { 검사 } = {}) => (검사 || []).filter(x => x.상태 === 'ok'),
    고정파일경로: () => null,
    인증확인: () => ({ 됨: true }),
    실행: (argv, env, 덧2) => { 받은덧.push(덧2); return 오푸스워커.실행(argv, env, { ...(덧2 || {}), 원래글: '지시', 실행로컬: async () => 0, 장부파일: 장.파일, 장부강제: true }); },
  };
  const 폴백 = await stderr잡기(() => 원격본.실행(['--구독만', '--로컬대체', '--작업폴더', 뿌리], {}, {
    원래글: '폴백 원격', 오푸스: 가짜오푸스, 일꾼서버: 막힌서버, 열쇠있음: () => true, 장부파일: 장.파일, 장부강제: true,
  }));
  assert.equal(폴백.값, 0);
  assert.equal(주소얻기호출수, 1, `막힌서버.주소얻기까지 닿아야 한다(stderr: ${폴백.글})`);
  assert.equal(받은덧.length, 1);
  assert.equal(받은덧[0].요청모드덧, 'remote-direct');
  assert.ok(Number.isFinite(받은덧[0].시작ms덧));
  const 줄들 = 장.줄들();
  assert.deepEqual(줄들.map(x => [x.requestedMode, x.resolvedTarget, x.reasonCode, x.exitCode]), [['remote-direct', 'local', 'fallback', 0]], '단일 레코드');
  assert.ok(줄들[0].durationMs >= 50, `원격 대기 시간을 합친다: ${줄들[0].durationMs}`);
  // 오푸스워커는 시작ms덧을 그대로 쓴다 · 덧이 없으면 기존 동작
  const 장2 = 임시장부(t);
  await 오푸스워커.실행(['--로컬', '--로컬사유', 'fallback'], {}, { 원래글: '지시', 실행로컬: async () => 0, 장부파일: 장2.파일, 장부강제: true, 요청모드덧: 'remote-direct', 시작ms덧: Date.now() - 5000 });
  await 오푸스워커.실행(['--로컬', '--로컬사유', 'fallback'], {}, { 원래글: '지시', 실행로컬: async () => 0, 장부파일: 장2.파일, 장부강제: true });
  const [가, 나] = 장2.줄들();
  assert.equal(가.requestedMode, 'remote-direct');
  assert.ok(가.durationMs >= 5000);
  assert.equal(나.requestedMode, 'local');
  assert.ok(나.durationMs < 5000);
  // 로컬대체 없이 지시문 전 실패(열쇠 없음)는 원격 · 로컬 모두 0건 — aborted/remote-precheck-failed(r2 GA12)
  const 장3 = 임시장부(t);
  const 열쇠없음 = await stderr잡기(() => 원격본.실행(['--구독만', '--작업폴더', 뿌리], {}, {
    원래글: '직접 원격', 오푸스: 가짜오푸스, 일꾼서버: 막힌서버, 열쇠있음: () => false, 장부파일: 장3.파일, 장부강제: true,
  }));
  assert.notEqual(열쇠없음.값, 0);
  assert.deepEqual(장3.줄들().map(x => [x.requestedMode, x.resolvedTarget, x.reasonCode]), [['remote-direct', 'aborted', 'remote-precheck-failed']]);
  // 아침점검 집계에서 aborted는 로컬 실행으로 잘못 세어지지 않는다(r2 GA12)
  const 아침점검 = require('../tools/아침점검.js');
  const 요약3 = 아침점검.오푸스라우팅점검({ 장부파일: 장3.파일, 지금: new Date(), env: {} });
  assert.equal(요약3.total, 0);
  assert.equal(요약3.local, 0);
});

test('CB4 · 오푸스워커 · 원격오푸스워커의 시험 맥락 식과 주석이 같다', () => {
  const 식 = '!덧.장부강제 && Boolean(env.NODE_TEST_CONTEXT || env.SYNK_CLAUDE_BIN || process.env.NODE_TEST_CONTEXT || (!덧.장부파일 && (덧.실행로컬 || 덧.ssh실행)))';
  for (const 파일 of ['오푸스워커.js', '원격오푸스워커.js']) {
    const 글 = fs.readFileSync(path.join(__dirname, '..', 'tools', 파일), 'utf8');
    assert.ok(글.includes(`const 시험맥락 = ${식};`), 파일);
    assert.ok(글.includes('장부를 시험하려면 덧.장부강제: true와 함께 덧.장부파일을 준다'), 파일);
  }
});
