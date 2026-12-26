// 좀비 수집기 TTL · Warm Worktree Pool · L0 단순 편성 · origin-kernel · 이해도검문 · 고유엔진증류팩(2026-12-10)
// node --test tests/오리진자율_기술흡수_수집TTL.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadWatch } from './_부하판정.cjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

const 카 = require(path.join(ROOT, 'tools', '수요스캔', '카본조사.js'));
const 감 = require(path.join(ROOT, 'tools', 'path자료', '카본조사.js'));
const 릴스 = require(path.join(ROOT, 'tools', '수요스캔', '릴스.js'));
const 예약 = require(path.join(ROOT, 'tools', '클로드예약', '실행.js'));
const 공통 = require(path.join(ROOT, 'tools', '클로드예약', 'lib', '공통.js'));
const pool = await imp('tools/lib/따뜻한사본풀.mjs');
const l0 = await imp('tools/단순편성실행.mjs');
const kernel = await imp('packages/origin-kernel/src/index.mjs');
const 검문 = await imp('tools/이해도검문.mjs');
const 증류 = await imp('tools/고유엔진증류팩.mjs');

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const rm = (d) => fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
const H = 3600_000;

// ───────────────────────── A. 좀비 수집기 TTL ─────────────────────────

test('A1 카본조사 만료판정 — 연구 시작 6시간 초과 · 읽기 두 번 헛침은 만료, 6시간 안 · 끝난 상태는 아님', () => {
  const 지금 = Date.parse('2026-12-10T12:00:00Z');
  const 줄 = (o) => ({ 상태: '보냄', 대화: 'u/app/1', ...o });
  assert.equal(카.HARD_TTL_MS, 6 * H);
  assert.equal(카.MAX_READ_RETRIES, 2);
  assert.equal(카.만료판정(줄({ 시작때: new Date(지금 - 6 * H - 1).toISOString() }), 지금).만료, true);
  assert.equal(카.만료판정(줄({ 시작때: new Date(지금 - 6 * H).toISOString() }), 지금).만료, false, '정확히 6시간은 아직');
  assert.equal(카.만료판정(줄({ 시작때: new Date(지금 - H).toISOString(), 읽기시도: 2 }), 지금).만료, true);
  assert.equal(카.만료판정(줄({ 시작때: new Date(지금 - H).toISOString(), 읽기시도: 1 }), 지금).만료, false);
  // 시작때가 보낸때보다 앞선다
  assert.equal(카.만료판정(줄({ 시작때: new Date(지금 - H).toISOString(), 보낸때: new Date(지금 - 10 * H).toISOString() }), 지금).만료, false);
  for (const s of ['받음', '버림', 'Gemini오류', '보내기 전 실패', 'expired_dead_letter']) assert.equal(카.만료판정({ 상태: s, 보낸때: '2026-11-01T00:00:00Z' }, 지금).만료, false, s);
  assert.ok(카.끝난상태.has('expired_dead_letter'));
});

test('A2 카본조사 읽을만한가 — 지금 없이 부르면 옛 판정 그대로, 지금을 주면 만료 줄을 뺀다 · 도는대화수에서도 뺀다', () => {
  const 지금 = Date.parse('2026-12-10T12:00:00Z');
  const 옛 = { 상태: '보냄', 대화: 'u/app/1', 계정: 'g', 보낸때: '2026-11-27T00:00:00Z' };
  assert.equal(카.읽을만한가(옛), true, '순수 시험(지금 없음)은 그대로');
  assert.equal(카.읽을만한가(옛, 지금), false);
  const 표 = new Map([
    ['a', { 상태: '보냄', 계정: 'g', 보낸때: new Date(지금 - H).toISOString() }],
    ['b', { 상태: '보냄', 계정: 'g', 보낸때: new Date(지금 - H).toISOString(), 읽기시도: 2 }],
  ]);
  assert.equal(카.도는대화수(표, 'g', 지금), 2, 'B3 GA10 — 읽기 포기 뒤에도 6시간 창 안이면 점유 수를 유지한다');
});

test('A3 카본조사 보낸목록청소 — 좀비 줄을 expired_dead_letter로 덧붙여 마감하고, 다시 부르면 0건 · 같은 회차는 다시 보내지 않는다', () => {
  const 방 = tmp('카본청소-');
  try {
    const 파일 = path.join(방, '카본조사_보낸목록.jsonl');
    const 지금 = Date.parse('2026-12-10T12:00:00Z');
    fs.writeFileSync(파일, [
      { 날짜: '2026-11-20', 회차: '08', 상태: '보냄', 대화: 'u/app/a', 보낸때: '2026-11-20T00:00:00Z' },
      { 날짜: '2026-12-10', 회차: '08', 상태: '보냄', 대화: 'u/app/b', 시작때: new Date(지금 - H).toISOString() },
      { 날짜: '2026-12-01', 회차: '14', 상태: '받음', 보낸때: '2026-12-01T00:00:00Z' },
      { 날짜: '2026-12-02', 회차: '20', 상태: '계획기다림', 대화: 'u/app/c', 보낸때: '2026-12-02T00:00:00Z' },
    ].map((x) => JSON.stringify(x)).join('\n') + '\n');
    const r = 카.보낸목록청소({ 목록경로: 파일, 지금 });
    assert.deepEqual(r.마감.map((m) => m.키).sort(), ['2026-11-20|08', '2026-12-02|20']);
    const 표 = 카.보낸목록읽기(fs.readFileSync(파일, 'utf8'));
    assert.equal(표.get('2026-11-20|08').상태, 'expired_dead_letter');
    assert.equal(표.get('2026-11-20|08').앞상태, '보냄');
    assert.equal(표.get('2026-12-10|08').상태, '보냄', '6시간 안은 그대로');
    assert.equal(카.보낸목록청소({ 목록경로: 파일, 지금 }).마감.length, 0, '두 번째 청소는 할 일이 없다');
    assert.equal(카.보내도되나(표, '2026-11-20', '08', '', 지금).된다, false, '영구 종결 — 다시 보내지 않는다');
    assert.equal(카.보낸목록청소({ 목록경로: path.join(방, '없음.jsonl'), 지금 }).마감.length, 0, '파일이 없으면 빈 마감');
  } finally { rm(방); }
});

test('A4 카본조사 CLI 청소 · PATH 갈래 청소 — 각 뿌리의 보낸목록만 마감한다', async () => {
  const 방 = tmp('카본청소CLI-');
  const 옛log = console.log;
  try {
    const 뿌리 = path.join(방, '수요');
    fs.mkdirSync(뿌리, { recursive: true });
    fs.writeFileSync(path.join(뿌리, '카본조사_보낸목록.jsonl'), JSON.stringify({ 날짜: '2026-11-01', 회차: '08', 상태: '보냄모름', 대화: 'u/app/z', 보낸때: '2026-11-01T00:00:00Z' }) + '\n');
    const 글 = [];
    console.log = (...x) => { 글.push(x.join(' ')); };
    const 코드 = await 카.main(['청소', '--지금', '2026-12-10T00:00:00Z'], { 뿌리: () => 뿌리, 함께셀목록: () => [] });
    console.log = 옛log;
    assert.equal(코드, 0);
    assert.ok(글.some((l) => /"마감수":1/.test(l)));
    assert.equal(await 카.main(['청소', '--지금', '아무때'], { 뿌리: () => 뿌리 }), 2);
    카.설정쓰기(null);
    // PATH
    const 경로 = path.join(방, 'path_보낸목록.jsonl');
    fs.writeFileSync(경로, JSON.stringify({ 날짜: '2026-11-01', 회차: '대학-05', 상태: '보냄', 대화: 'u/app/p', 보낸때: '2026-11-01T00:00:00Z' }) + '\n');
    assert.equal(감.보낸목록청소({ 목록경로: 경로, 지금: Date.parse('2026-12-10T00:00:00Z') }).마감.length, 1);
    assert.ok(감.다시못보냄.has('expired_dead_letter'));
    assert.ok(감.끝난상태.has('expired_dead_letter'));
    assert.equal(감.HARD_TTL_MS, 카.HARD_TTL_MS);
    assert.equal(감.MAX_READ_RETRIES, 2);
  } finally { console.log = 옛log; 카.설정쓰기(null); rm(방); }
});

test('A4b 카본조사 GC9 · GC34 — 장부 읽기 실패(ENOENT 밖)는 던지고, 잠금 안 최신 기록이 이미 받음이면 만료 · 읽기 시도를 덧붙이지 않는다', () => {
  const 방 = tmp('카본잠금-');
  try {
    // 장부 자리가 폴더(EISDIR) — 빈 마감으로 끝 코드 0을 내지 않고 던진다(PATH 갈래도 같은 함수)
    const 폴더 = path.join(방, '카본조사_보낸목록.jsonl');
    fs.mkdirSync(폴더);
    assert.throws(() => 카.보낸목록청소({ 목록경로: 폴더, 지금: Date.now() }), /보낸목록을 읽지 못했다/);
    assert.throws(() => 감.보낸목록청소({ 목록경로: 폴더, 지금: Date.now() }), /보낸목록을 읽지 못했다/);
    fs.rmSync(폴더, { recursive: true });
    // 최신 기록이 받음이면 조건부 덧붙이기를 건너뛴다
    카.설정쓰기({ 뿌리: () => 방, 함께셀목록: () => [] });
    const 파일 = path.join(방, '카본조사_보낸목록.jsonl');
    fs.writeFileSync(파일, [
      { 날짜: '2026-11-20', 회차: '08', 상태: '보냄', 대화: 'u/app/a', 보낸때: '2026-11-20T00:00:00Z' },
      { 날짜: '2026-11-20', 회차: '08', 상태: '받음', 파일: 'x.md' },
    ].map((x) => JSON.stringify(x)).join('\n') + '\n');
    const 적음 = 카.목록더하기({ 날짜: '2026-11-20', 회차: '08', 상태: 'expired_dead_letter', 앞상태: '보냄' }, { 조건: (최신) => 카.만료판정(최신, Date.now()).만료 });
    assert.equal(적음, false);
    assert.equal(카.보낸목록읽기(fs.readFileSync(파일, 'utf8')).get('2026-11-20|08').상태, '받음', '받은 보고서가 만료로 뒤집히지 않는다');
    assert.equal(카.보낸목록청소({ 목록경로: 파일, 지금: Date.now() }).마감.length, 0);
    assert.equal(fs.existsSync(`${파일}.lock`), false, '잠금을 남기지 않는다');
  } finally { 카.설정쓰기(null); rm(방); }
});

test('A5 릴스 — 6시간 안에 ego가 두 번 연달아 죽으면 expired_dead_letter로 격리하고 다음 회차는 ego를 띄우지 않는다', () => {
  const 방 = tmp('릴스재시도-');
  try {
    const 출력 = path.join(방, '2026-12-10');
    const 일시정지파일 = path.join(방, '릴스_로그아웃_일시정지.json');
    const t0 = Date.parse('2026-12-10T08:00:00+09:00');
    let 불림 = 0;
    const 죽음 = () => { 불림 += 1; throw new Error('ego 실행 실패: timeout'); };
    assert.throws(() => 릴스.읽기(['lab-mn'], { 날짜: '2026-12-10', 출력, 돌리기: 죽음, 일시정지파일, 지금: t0 }), /ego 실행 실패/);
    let 상태 = 릴스.재시도읽기(path.join(방, 릴스.재시도이름));
    assert.equal(상태['lab-mn'].실패수, 1);
    assert.equal(상태['lab-mn'].상태, undefined);
    // 두 번째 실패로 격리 상한에 닿으면 던지지 않고 이번 회차부터 격리로 남긴다(GC33)
    const 둘째 = 릴스.읽기(['lab-mn'], { 날짜: '2026-12-10', 출력, 돌리기: 죽음, 일시정지파일, 지금: t0 + H });
    assert.deepEqual(둘째.격리, ['lab-mn']);
    assert.equal(둘째.결과['lab-mn'].상태, 'expired_dead_letter');
    상태 = 릴스.재시도읽기(path.join(방, 릴스.재시도이름));
    assert.equal(상태['lab-mn'].상태, 'expired_dead_letter');
    const r = 릴스.읽기(['lab-mn'], { 날짜: '2026-12-10', 출력, 돌리기: 죽음, 일시정지파일, 지금: t0 + 2 * H });
    assert.equal(불림, 2, '격리 중에는 ego를 부르지 않는다');
    assert.deepEqual(r.격리, ['lab-mn']);
    assert.equal(r.결과['lab-mn'].상태, 'expired_dead_letter');
    // 창(첫 실패 + 6시간)이 지나면 다시 읽고, 성공하면 기록을 지운다
    const 정상 = (job) => ({ 결과: job.계정.map((핸들) => ({ 핸들, 상태: '됨', 릴스: [] })) });
    const 뒤 = 릴스.읽기(['lab-mn'], { 날짜: '2026-12-10', 출력, 돌리기: 정상, 일시정지파일, 지금: t0 + 6 * H });
    assert.equal(뒤.격리, undefined);
    assert.equal(릴스.재시도읽기(path.join(방, 릴스.재시도이름))['lab-mn'], undefined);
  } finally { rm(방); }
});

test('A6 릴스 실패더하기 · 격리판정 — 창 밖 실패는 새로 세고, --강제는 격리 파일을 지운다', () => {
  const t0 = Date.parse('2026-12-10T00:00:00Z');
  const a = 릴스.실패더하기(null, 'x', t0);
  assert.equal(a.실패수, 1);
  const b = 릴스.실패더하기(a, 'y', t0 + 7 * H);
  assert.equal(b.실패수, 1, '6시간 창 밖이면 처음부터');
  const c = 릴스.실패더하기(a, 'y', t0 + 2 * H);
  assert.equal(c.상태, 'expired_dead_letter');
  assert.ok(릴스.격리판정(c, t0 + 5 * H));
  assert.equal(릴스.격리판정(c, t0 + 6 * H), null);
  const 방 = tmp('릴스강제-');
  try {
    const 파일 = path.join(방, 릴스.재시도이름);
    fs.writeFileSync(파일, JSON.stringify({ 'lab-mn': c }));
    const 출력 = path.join(방, '2026-12-10');
    let 불림 = 0;
    릴스.읽기(['lab-mn'], { 날짜: '2026-12-10', 출력, 돌리기: (job) => { 불림 += 1; return { 결과: job.계정.map((핸들) => ({ 핸들, 상태: '됨', 릴스: [] })) }; }, 일시정지파일: path.join(방, 'p.json'), 지금: t0 + H, 강제: true });
    assert.equal(불림, 1, '--강제는 격리를 풀고 읽는다');
    assert.equal(fs.existsSync(파일), false, '요청 브랜드 줄을 지우고 남은 줄이 없으면 파일도 없다');
  } finally { rm(방); }
});

test('A6b 릴스 GC7 · GC33 — --강제는 요청 브랜드 격리만 풀고, 한 브랜드가 격리 상한에 닿아도 나머지 브랜드는 끝까지 읽는다', () => {
  const t0 = Date.parse('2026-12-10T00:00:00Z');
  const 격리기록 = 릴스.실패더하기(릴스.실패더하기(null, 'x', t0), 'y', t0 + H);
  const 정상 = (job) => ({ 결과: job.계정.map((핸들) => ({ 핸들, 상태: '됨', 릴스: [] })) });
  const 방 = tmp('릴스선택강제-');
  try {
    const 파일 = path.join(방, 릴스.재시도이름);
    fs.writeFileSync(파일, JSON.stringify({ 'lab-mn': 격리기록, 'lab-en': 격리기록 }));
    const 출력 = path.join(방, '2026-12-10');
    릴스.읽기(['lab-mn'], { 날짜: '2026-12-10', 출력, 돌리기: 정상, 일시정지파일: path.join(방, 'p.json'), 지금: t0 + 2 * H, 강제: true });
    const 남은 = 릴스.재시도읽기(파일);
    assert.equal(남은['lab-mn'], undefined, '요청 브랜드는 풀린다');
    assert.equal(남은['lab-en'].상태, 'expired_dead_letter', '다른 브랜드 격리는 그대로');
    // 다음 일반 회차 — lab-en은 여전히 격리라 ego를 부르지 않는다
    let 불림 = [];
    const r = 릴스.읽기(['lab-mn', 'lab-en'], { 날짜: '2026-12-10', 출력, 돌리기: (job) => { 불림.push(job.out); return 정상(job); }, 일시정지파일: path.join(방, 'p.json'), 지금: t0 + 2 * H });
    assert.deepEqual(r.격리, ['lab-en']);
    assert.equal(불림.length, 1);
    // GC33 — lab-mn이 두 번째 실패로 격리 상한에 닿아도 throw로 끊지 않고 lab-en(창이 지나 풀림)을 끝까지 읽는다
    fs.writeFileSync(파일, JSON.stringify({ 'lab-mn': 릴스.실패더하기(null, '처음', t0 + 7 * H) }));
    불림 = [];
    const 섞임 = (job) => { 불림.push(job.out); if (/lab-mn/.test(job.out)) throw new Error('ego 실행 실패: timeout'); return 정상(job); };
    const r2 = 릴스.읽기(['lab-mn', 'lab-en'], { 날짜: '2026-12-10', 출력, 돌리기: 섞임, 일시정지파일: path.join(방, 'p.json'), 지금: t0 + 8 * H });
    assert.equal(불림.length, 2, '격리된 브랜드 뒤 브랜드도 읽는다');
    assert.deepEqual(r2.격리, ['lab-mn']);
    assert.ok(Array.isArray(r2.결과['lab-en'].계정) && r2.결과['lab-en'].계정.length > 0);
    // 아직 상한 전 첫 실패는 다른 브랜드를 다 읽은 뒤 한꺼번에 던진다
    fs.rmSync(파일, { force: true });
    불림 = [];
    assert.throws(() => 릴스.읽기(['lab-mn', 'lab-en'], { 날짜: '2026-12-10', 출력, 돌리기: 섞임, 일시정지파일: path.join(방, 'p.json'), 지금: t0 + 20 * H }), (e) => /ego 실행 실패/.test(e.message) && e.실패브랜드.join() === 'lab-mn');
    assert.equal(불림.length, 2);
  } finally { rm(방); }
});

// ───────────────────────── B. Warm Worktree Pool · L0 ─────────────────────────

const gitEnv = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_NOSYSTEM: '1' };
for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX']) delete gitEnv[k]; // GB1 — 바깥 저장소 git 환경이 임시 저장소로 새지 않게
const git = (cwd, ...a) => execFileSync('git', a, { cwd, env: gitEnv, encoding: 'utf8' }).trim();
function gitRepo() {
  const d = tmp('warm-pool-');
  git(d, 'init', '-q', '-b', 'master');
  git(d, 'config', 'core.autocrlf', 'false');
  fs.writeFileSync(path.join(d, 'a.txt'), 'one\n');
  fs.mkdirSync(path.join(d, 'src'));
  fs.writeFileSync(path.join(d, 'src', 'b.txt'), 'b1\n');
  git(d, 'add', '-A');
  git(d, 'commit', '-q', '-m', 'c1');
  const c1 = git(d, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(d, 'a.txt'), 'two\n');
  fs.rmSync(path.join(d, 'src', 'b.txt'));
  fs.writeFileSync(path.join(d, 'c.txt'), 'c\n');
  git(d, 'add', '-A');
  git(d, 'commit', '-q', '-m', 'c2');
  return { d, c1, c2: git(d, 'rev-parse', 'HEAD') };
}

test('B1 Warm Pool — 첫 회차는 슬롯을 만들고, 다음 회차는 더럽혀진 슬롯을 다시 풀지 않고 대상 커밋에 정확히 맞춘다(트리 40자리 일치 · 깨끗함)', (t) => {
  const { d, c1, c2 } = gitRepo();
  try {
    const a = pool.acquireWarmSlot({ repoRoot: d, targetSha: c1, holderId: 'run-1', lightSparse: false, fetchRemote: null });
    assert.equal(a.slot, 1);
    assert.equal(a.initialized, true);
    assert.match(a.tree, /^[0-9a-f]{40}$/);
    assert.equal(a.tree, git(d, 'rev-parse', `${c1}^{tree}`));
    assert.equal(path.dirname(a.slotDir), pool.defaultPoolDir(d));
    // 작업이 슬롯을 더럽힌다
    fs.writeFileSync(path.join(a.slotDir, 'a.txt'), 'dirty\n');
    fs.writeFileSync(path.join(a.slotDir, 'untracked.tmp'), 'x');
    assert.deepEqual(pool.releaseWarmSlot(a, { reset: false }), { released: true, reset: false });
    // 5초는 한가한 PC의 목표라 못 채웠을 때만 측정 앞, 동안, 뒤의 부하로 판정한다(tests/_부하판정.cjs). 슬롯을 다시 쓰고 커밋에 맞추는지는 늘 본다.
    // 12-19 CPU 99%인 PC에서 7.2초가 걸려 시험 한도 변경의 올리기가 멈췄다.
    const 부하 = loadWatch();
    const b = pool.acquireWarmSlot({ repoRoot: d, targetSha: c2, holderId: 'run-2', lightSparse: false, fetchRemote: null });
    if (b.elapsedMs >= 5000) 부하.missed();
    assert.equal(b.slot, 1, '빈 슬롯 1을 다시 쓴다');
    assert.equal(b.reused, true);
    assert.equal(b.tree, git(d, 'rev-parse', `${c2}^{tree}`));
    assert.equal(git(b.slotDir, 'status', '--porcelain'), '');
    assert.equal(fs.existsSync(path.join(b.slotDir, 'untracked.tmp')), false, 'clean -ffd');
    assert.equal(fs.existsSync(path.join(b.slotDir, 'src', 'b.txt')), false);
    assert.equal(fs.readFileSync(path.join(b.slotDir, 'a.txt'), 'utf8'), 'two\n');
    assert.equal(pool.releaseWarmSlot(b).released, true);
    if (b.elapsedMs >= 5000 && 부하.skipIfLoaded(t, `재사용 슬롯 증분 리셋(${b.elapsedMs}ms < 5000)`)) return;
    assert.ok(b.elapsedMs < 5000, `재사용 슬롯 증분 리셋은 5초 미만이어야 한다(${b.elapsedMs}ms)`);
  } finally {
    try { git(d, 'worktree', 'remove', '--force', path.join(pool.defaultPoolDir(d), 'slot-1')); } catch { /* */ }
    rm(d);
  }
});

test('B2 Warm Pool 잠금 — 살아 있는 보유자 슬롯은 건너뛰고, 만료 잠금은 회수하며, 모두 바쁘면 WARM_POOL_EXHAUSTED', () => {
  const dir = tmp('warm-lock-');
  try {
    const lock1 = path.join(dir, 'slot-1.slot.lock.json');
    const now = Date.now();
    assert.ok(pool.tryLockSlot(lock1, { holderId: 'a', leaseTtlMs: H, now }));
    assert.equal(pool.tryLockSlot(lock1, { holderId: 'b', leaseTtlMs: H, now: now + 1000 }), null, '살아 있는 보유자');
    const re = pool.tryLockSlot(lock1, { holderId: 'c', leaseTtlMs: H, now: now + 2 * H });
    assert.ok(re, '만료 잠금은 회수');
    assert.equal(JSON.parse(fs.readFileSync(lock1, 'utf8')).holderId, 'c');
    assert.deepEqual(fs.readdirSync(dir).filter((n) => n.includes('reclaim')), [], '회수 흔적을 남기지 않는다');
    // 슬롯 하나짜리 풀이 바쁘면 소진
    assert.throws(() => pool.acquireWarmSlot({ repoRoot: dir, poolDir: dir, slotCount: 1, targetSha: 'HEAD', holderId: 'd', gitImpl: () => ({ status: 0, stdout: '', stderr: '' }) }), (e) => e.code === 'WARM_POOL_EXHAUSTED');
    assert.throws(() => pool.acquireWarmSlot({ repoRoot: dir, targetSha: 'x' }), (e) => e.code === 'WARM_POOL_BAD_ARGS');
  } finally { rm(dir); }
});

test('B3 Warm Pool Fail-Closed — HEAD^{tree}가 대상과 다르면 잠금을 풀고 WARM_SLOT_TREE_MISMATCH', () => {
  const { d, c1 } = gitRepo();
  try {
    const real = (args, o) => {
      const r = require('node:child_process').spawnSync('git', args, { cwd: o && o.cwd, input: o && o.input, encoding: 'utf8', env: gitEnv });
      return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
    };
    const liar = (args, o) => (args.includes('HEAD^{tree}') ? { status: 0, stdout: `${'0'.repeat(40)}\n`, stderr: '' } : real(args, o));
    assert.throws(() => pool.acquireWarmSlot({ repoRoot: d, targetSha: c1, holderId: 'x', lightSparse: false, gitImpl: liar, fetchRemote: null }), (e) => e.code === 'WARM_SLOT_TREE_MISMATCH');
    const st = pool.poolStatus({ repoRoot: d });
    assert.equal(st[0].holder, null, '실패하면 잠금을 남기지 않는다');
    assert.throws(() => pool.acquireWarmSlot({ repoRoot: d, targetSha: 'no-such-ref', holderId: 'y', lightSparse: false, fetchRemote: null }), (e) => e.code === 'WARM_SLOT_UNKNOWN_TARGET');
  } finally {
    try { git(d, 'worktree', 'remove', '--force', path.join(pool.defaultPoolDir(d), 'slot-1')); } catch { /* */ }
    rm(d);
  }
});

test('B4 L0 초보 수집 — 원천이 모두 비면 완결, 원천이 있으면 에스컬레이션, 산출이 이미 있으면 완결 · 드라이런은 쓰지 않는다', () => {
  const repo = tmp('l0-beginner-');
  try {
    const now = Date.parse('2026-12-10T08:05:00+09:00');
    let r = l0.run(['--작업', 'synk-beginner-collect', '--저장소', repo, '--json', '--드라이런'], { nowMs: now, log: () => {} });
    assert.equal(r.code, 0);
    assert.equal(r.result.판정, 'l0_completed');
    assert.equal(r.result.회차, '08');
    assert.equal(fs.existsSync(path.join(repo, '.tmp', 'L0편성')), false, '드라이런은 기록하지 않는다');
    const scan = path.join(repo, '.tmp', '수요스캔', '2026-12-10');
    fs.mkdirSync(scan, { recursive: true });
    fs.writeFileSync(path.join(scan, '릴스.md'), '# 릴스\n');
    r = l0.run(['--작업', 'synk-beginner-collect', '--저장소', repo, '--json'], { nowMs: now, log: () => {} });
    assert.equal(r.code, 4);
    assert.equal(r.result.판정, 'escalate');
    assert.ok(fs.existsSync(path.join(repo, '.tmp', 'L0편성', '2026-12-10', 'synk-beginner-collect_08.json')));
    const trend = path.join(repo, 'docs', '마케팅', '트렌드스캔');
    fs.mkdirSync(trend, { recursive: true });
    fs.writeFileSync(path.join(trend, '2026-12-10_초보수집_08.md'), '# 됨\n');
    assert.equal(l0.run(['--작업', 'synk-beginner-collect', '--저장소', repo], { nowMs: now, log: () => {} }).code, 4, 'GD15 — 산출 파일만으로는 완결하지 않는다');
    assert.equal(l0.run(['--작업', 'synk-beginner-collect', '--저장소', repo, '--회차', '09'], { nowMs: now, log: () => {} }).code, 2);
    // GB31 — 초보 수집도 회차 · 원천 해시 기준 완료 표시를 읽는다(산출 파일이 없어도 같은 원천이면 다시 넘기지 않는다)
    fs.rmSync(path.join(trend, '2026-12-10_초보수집_08.md'));
    assert.equal(l0.run(['--작업', 'synk-beginner-collect', '--저장소', repo, '--드라이런'], { nowMs: now, log: () => {} }).code, 4);
    const mark = l0.run(['--작업', 'synk-beginner-collect', '--저장소', repo, '--완료표시'], { nowMs: now, log: () => {} });
    assert.equal(mark.code, 0);
    assert.equal(mark.result.회차, '08');
    assert.match(mark.result.인계해시, /^[0-9a-f]{64}$/);
    assert.ok(fs.existsSync(path.join(repo, '.tmp', 'L0편성', '2026-12-10', 'synk-beginner-collect_08.done.json')));
    assert.equal(l0.run(['--작업', 'synk-beginner-collect', '--저장소', repo, '--드라이런'], { nowMs: now, log: () => {} }).code, 0, '같은 회차 · 같은 원천');
    assert.equal(l0.run(['--작업', 'synk-beginner-collect', '--저장소', repo, '--회차', '14', '--드라이런'], { nowMs: now, log: () => {} }).code, 4, '다른 회차 표시는 상관없다');
    fs.writeFileSync(path.join(scan, '릴스.md'), '# 릴스\n새 원천\n');
    assert.equal(l0.run(['--작업', 'synk-beginner-collect', '--저장소', repo, '--드라이런'], { nowMs: now, log: () => {} }).code, 4, '원천이 바뀌면 표시는 무효');
    // GD13 — 시작 때 인계 해시와 지금이 다르면 새 인계를 완료로 덮지 않는다
    const stale = l0.run(['--작업', 'synk-beginner-collect', '--저장소', repo, '--완료표시', '--인계해시', mark.result.인계해시], { nowMs: now, log: () => {} });
    assert.deepEqual([stale.code, stale.result.거절], [3, 'HANDOFF_CHANGED_SINCE_START']);
    assert.equal(l0.run(['--작업', 'synk-beginner-collect', '--저장소', repo, '--드라이런'], { nowMs: now, log: () => {} }).code, 4, '거절된 표시는 남지 않는다');
  } finally { rm(repo); }
});

test('B5 L0 수요 스캔 · 공모 감시 · 게시 — 인계 없음은 완결 · 깨짐은 에스컬레이션, 볼 공고가 있거나 결과 형식이 틀리면 워커, 게시는 완료 표시가 있을 때만 완결, SNS 최종 확인은 볼 편이 없을 때만 완결', () => {
  const repo = tmp('l0-misc-');
  try {
    const now = Date.parse('2026-12-10T19:30:00+09:00');
    const q = (args, extra = {}) => l0.run([...args, '--저장소', repo, '--드라이런'], { nowMs: now, log: () => {}, ...extra });
    assert.equal(q(['--작업', 'synk-monday-trend-scan-2']).result.원천상태, '인계 없음');
    const scan = path.join(repo, '.tmp', '수요스캔', '2026-12-10');
    fs.mkdirSync(scan, { recursive: true });
    fs.writeFileSync(path.join(scan, '기획인계.json'), '{깨짐');
    // GA12 · GB30 — 깨진 인계는 l0_completed로 조용히 넘기지 않고 워커 · 점검으로 올린다
    const 깨짐 = q(['--작업', 'synk-monday-trend-scan-2']);
    assert.equal(깨짐.code, 4);
    assert.equal(깨짐.result.판정, 'escalate');
    assert.equal(깨짐.result.오류, 'HANDOFF_JSON_CORRUPT');
    fs.writeFileSync(path.join(scan, '기획인계.json'), JSON.stringify({ 브랜드: {} }));
    assert.equal(q(['--작업', 'synk-monday-trend-scan-2']).code, 4);
    // GB31 — 수요 스캔도 같은 인계에 대한 완료 표시를 읽는다
    assert.equal(l0.run(['--작업', 'synk-monday-trend-scan-2', '--저장소', repo, '--완료표시'], { nowMs: now, log: () => {} }).code, 3, 'GD16 — 시작 기록도 --인계해시도 없으면 거절');
    assert.equal(l0.run(['--작업', 'synk-monday-trend-scan-2', '--저장소', repo, '--완료표시', '--인계해시', l0.sourceHash('synk-monday-trend-scan-2', repo, '2026-12-10', null)], { nowMs: now, log: () => {} }).code, 0);
    assert.equal(q(['--작업', 'synk-monday-trend-scan-2']).code, 0);
    fs.writeFileSync(path.join(scan, '기획인계.json'), JSON.stringify({ 브랜드: { 'lab-mn': [] } }));
    assert.equal(q(['--작업', 'synk-monday-trend-scan-2']).code, 4, '인계가 바뀌면 표시는 무효');
    const 빈 = { 볼것: [], 급한공고: [], 접수여유: [], 세션글대기: [] };
    assert.equal(q(['--작업', 'synk-contest-stall-watch'], { contestRunner: () => 빈 }).code, 0);
    assert.equal(q(['--작업', 'contest-stall-watch'], { contestRunner: () => ({ ...빈, 볼것: [{ 이름: 'x' }] }) }).code, 4);
    assert.equal(q(['--작업', 'contest-stall-watch'], { contestRunner: () => null }).code, 4, '못 읽으면 워커가 본다');
    // GB30 — 정상 종료했어도 필수 배열 칸이 없으면(빈 객체 · 형식 바뀜) 0건으로 세지 않는다
    const 빈객체 = q(['--작업', 'contest-stall-watch'], { contestRunner: () => ({}) });
    assert.equal(빈객체.code, 4);
    assert.equal(빈객체.result.원천상태, '스키마 불일치');
    assert.equal(q(['--작업', 'contest-stall-watch'], { contestRunner: () => ({ ...빈, 볼것: { n: 0 } }) }).code, 4);
    assert.equal(l0.run(['--작업', 'contest-stall-watch', '--저장소', repo, '--완료표시'], { nowMs: now, log: () => {} }).code, 2, '감시 작업은 완료 표시를 받지 않는다');
    assert.equal(q(['--작업', 'synk-daily-publish']).code, 4);
    assert.equal(l0.run(['--작업', 'synk-daily-publish', '--저장소', repo, '--완료표시'], { nowMs: now, log: () => {} }).code, 0);
    assert.equal(q(['--작업', 'synk-daily-publish']).code, 0);
    assert.equal(q(['--작업', 'synk-daily-threads']).code, 4, '다른 작업의 완료 표시는 상관없다');
    assert.equal(q(['--작업', 'nope']).code, 2);
    // 12-26 SNS 최종 확인: 다시 볼 편도 등록할 편도 없으면 AI를 열지 않는다. 21시 40분 몫과 목록을 못 읽은 회차는 연다
    const 세기 = (json, { 때 = now, code = 0 } = {}) => q(['--작업', 'synk-sns-final-check'], { nowMs: 때, finalCheckRunner: () => ({ exists: true, code, json }) });
    const 없음 = { 다시볼편: [], 등록할편: [], 못읽은편: [] };
    const 맡은편 = { 편: 'a', 맡음: { 누가: '다른 회차', 시각: '2026-12-10T10:00:00Z' } }, 안맡은편 = { 편: 'b', 맡음: null };
    const 빈회차 = 세기(없음);
    assert.deepEqual([빈회차.code, 빈회차.result.판정], [0, 'l0_completed']);
    assert.equal(세기({ ...없음, 다시볼편: [맡은편] }).code, 0, '다른 회차가 맡은 편만 있으면 열지 않는다');
    assert.equal(세기({ ...없음, 다시볼편: [맡은편, 안맡은편] }).code, 4, '맡지 않은 편이 하나라도 있으면 연다');
    assert.equal(세기({ ...없음, 등록할편: [{ 편: 'c' }] }).code, 4, '등록할 편도 AI가 한다');
    // PC가 꺼져 있었거나 앞 회차의 일을 먼저 올리느라 늦게 시작해도, 다음 회차인 0시 40분 앞이면 21시 40분 몫이다
    for (const [때, 끝코드] of [['10T18:40', 0], ['10T21:40', 4], ['10T22:01', 4], ['10T23:59', 4], ['11T00:39', 4], ['11T00:40', 0], ['11T03:40', 0]]) {
      assert.equal(세기(없음, { 때: Date.parse(`2026-12-${때}:00+09:00`) }).code, 끝코드, `${때}: 게시 대조는 하루 한 번 늘 연다`);
    }
    // 실패, 시간 초과(끝 코드 없음), 깨진 출력, 꼴이 바뀐 결과를 「볼 편 없음」으로 세지 않는다
    for (const [json, code] of [[없음, 1], [없음, null], [null, 0], [{}, 0], [{ ...없음, 등록할편: null }, 0]]) {
      const r = 세기(json, { code });
      assert.deepEqual([r.code, r.result.판정, r.result.원천상태], [4, 'escalate', '읽기 실패']);
    }
    // 회차가 작업 폴더를 따로 받으면(실행기의 --작업폴더) 그 폴더의 편을 센다
    const 오늘 = l0.kstDate(), 게시 = path.join(repo, 'docs', '마케팅', `synkbrief_새편_${오늘.replaceAll('-', '')}`, '게시');
    fs.mkdirSync(게시, { recursive: true });
    fs.writeFileSync(path.join(게시, 'final.mp4'), '영상');
    fs.writeFileSync(path.join(게시, '준비.json'), JSON.stringify({ 브랜드: 'synkbrief', 슬롯: 오늘, 상태: '완성', 검사: { 결과: '확인할 것' }, 최종본: '게시/final.mp4',
      판: [{ 계정: 'synkbrief-instagram', 파일: '게시/final.mp4', 시각: `${오늘}T21:00:00+09:00` }] }));
    const 폴더회차 = q(['--작업', 'synk-sns-final-check']);
    assert.deepEqual([폴더회차.code, 폴더회차.result.까닭], [4, '볼 편 1, 등록할 편 0']);
  } finally { rm(repo); }
});

test('B6 클로드예약 목록 — 단순 편성 여섯 건과 공모 발표 확인, GitHub 시험 고침이 해당 실행기를 쓴다', () => {
  const cat = 공통.loadCatalog();
  const with0 = cat.tasks.filter((t) => t.l0Runner).map((t) => t.id).sort();
  assert.deepEqual(with0, ['synk-beginner-collect', 'synk-ci-repair', 'synk-contest-result-watch', 'synk-contest-stall-watch', 'synk-daily-publish', 'synk-daily-threads', 'synk-monday-trend-scan-2', 'synk-sns-final-check']);
  for (const t of cat.tasks.filter((x) => x.l0Runner)) {
    assert.equal(t.l0Runner, { 'synk-contest-result-watch': 'tools/공모발표확인.js', 'synk-ci-repair': 'tools/ci고침감시.js' }[t.id] || 'tools/단순편성실행.mjs');
    assert.ok(fs.existsSync(path.join(ROOT, t.l0Runner)));
  }
  assert.equal(예약.parseArgs(['synk-daily-threads', '--건너뜀L0']).skipL0, true);
});

test('B7 클로드예약 L0 관문 — 완결이면 워크트리 · 워커 없이 l0_completed, 에스컬레이션 · 실행기 없음은 그대로 워커 경로', async () => {
  const 판정 = (out, status = 0) => () => ({ status, stdout: out, stderr: '' });
  const task = { id: 'synk-daily-threads', l0Runner: 'tools/단순편성실행.mjs' };
  const base = { task, repoRoot: ROOT, mainRepo: ROOT, nodeBin: process.execPath, env: process.env };
  assert.equal(예약.runL0Gate({ ...base, spawnSyncImpl: 판정(`로그\n${JSON.stringify({ 판정: 'l0_completed', 완결: true, 까닭: '끝' })}\n`) }).completed, true);
  assert.equal(예약.runL0Gate({ ...base, spawnSyncImpl: 판정(JSON.stringify({ 판정: 'escalate', 완결: false }), 4) }).completed, false);
  assert.equal(예약.runL0Gate({ ...base, spawnSyncImpl: 판정('깨짐') }).completed, false);
  // GD11 — 들여 쓴 여러 줄 JSON(마지막 줄이 「}」)도 판정으로 읽는다 · 로그 뒤에 붙은 여러 줄 JSON도
  const pretty = JSON.stringify({ 완결: true, 판정: 'l0_completed', 까닭: '끝' }, null, 2);
  assert.equal(예약.runL0Gate({ ...base, spawnSyncImpl: 판정(pretty) }).completed, true);
  assert.equal(예약.runL0Gate({ ...base, spawnSyncImpl: 판정(`로그 한 줄\n${pretty}\n`) }).completed, true);
  assert.deepEqual(예약.parseL0Verdict('a\n{"판정":"escalate"}\n'), { 판정: 'escalate' });
  assert.equal(예약.parseL0Verdict('[1,2]'), null);
  // GF11 — 앞선 로그 줄의 객체 · 배열 원소 · 판정 칸 없는 객체는 판정이 아니다
  assert.equal(예약.parseL0Verdict('{"판정":"l0_completed","완결":true}\n끝에 로그'), null);
  assert.equal(예약.parseL0Verdict('[{"판정":"l0_completed"}]'), null);
  assert.equal(예약.parseL0Verdict('{"상태":"ok"}'), null);
  // D8 — 완결이 아니면 까닭과 진단(종료 코드 · stderr)을 돌려준다
  const esc = 예약.runL0Gate({ ...base, spawnSyncImpl: () => ({ status: 1, stdout: '', stderr: 'TypeError: 터짐\n    at x' }) });
  assert.equal(esc.completed, false);
  assert.match(esc.diag, /종료 1/);
  assert.match(esc.diag, /판정 JSON 없음/);
  assert.match(esc.diag, /stderr .*TypeError: 터짐/);
  // D7 — --작업폴더(workDir)가 있으면 그 폴더 기준으로 판정한다
  const seen = [];
  const wd = tmp('l0-workdir-');
  try {
    const r0 = 예약.runL0Gate({ ...base, workDir: wd, spawnSyncImpl: (cmd, args, o) => { seen.push({ args, cwd: o.cwd, timeout: o.timeout }); return { status: 0, stdout: '{"완결":true,"판정":"l0_completed"}', stderr: '' }; } });
    assert.equal(r0.completed, true);
    assert.equal(seen[0].args[seen[0].args.indexOf('--저장소') + 1], path.resolve(wd));
    assert.equal(seen[0].cwd, path.resolve(wd));
    assert.ok(seen[0].timeout > 540_000, '볼 편을 세는 도구의 한도(9분)보다 길다');
  } finally { rm(wd); }
  assert.equal(예약.runL0Gate({ ...base, repoRoot: tmp('no-runner-'), spawnSyncImpl: 판정('') }).reason, 'l0_runner_missing');
  assert.equal(예약.runL0Gate({ ...base, task: { ...task, l0Runner: '../x.mjs' }, spawnSyncImpl: 판정('') }).reason, 'bad_l0_runner_path');
  // 실제 회차 — 가짜 실행기가 완결을 내면 슬롯 · 워크트리 없이 끝난다
  const dir = tmp('sched-l0-');
  try {
    const code = path.join(dir, 'code');
    fs.mkdirSync(path.join(code, 'tools'), { recursive: true });
    fs.writeFileSync(path.join(code, 'tools', '단순편성실행.mjs'), `console.log(JSON.stringify({ 판정: 'l0_completed', 완결: true, 까닭: '시험' }));\n`);
    const stateDir = path.join(dir, 'state');
    fs.mkdirSync(path.join(stateDir, 'skills', 'synk-daily-threads'), { recursive: true });
    fs.writeFileSync(path.join(stateDir, 'skills', 'synk-daily-threads', 'SKILL.md'), '---\nname: synk-daily-threads\ndescription: 시험\n---\n\n# 본문\n\n할 일을 한다.\n');
    const main = path.join(dir, 'main');
    fs.mkdirSync(main, { recursive: true });
    const wtRoot = path.join(dir, 'wt');
    const r = await 예약.runScheduledTask({ id: 'synk-daily-threads', stateDir, appTasksDir: path.join(dir, 'app'), repoRoot: code, mainRepo: main, wtRoot, notifyImpl: async () => ({ ok: true }), slotWaitMs: 200, slotPollMs: 20 });
    assert.equal(r.status, 'l0_completed');
    assert.equal(r.exitCode, 0);
    assert.equal(fs.existsSync(wtRoot), false, '워크트리를 만들지 않는다');
    const st = 공통.readState(stateDir).tasks['synk-daily-threads'];
    assert.equal(st.lastStatus, 'l0_completed');
    assert.ok(st.lastSuccessAt);
    const dry = await 예약.runScheduledTask({ id: 'synk-daily-threads', stateDir, appTasksDir: path.join(dir, 'app'), repoRoot: code, mainRepo: main, wtRoot, dryRun: true });
    assert.equal(dry.plan.l0Runner, 'tools/단순편성실행.mjs');
  } finally { rm(dir); }
});

// ───────────────────────── C. origin-kernel ─────────────────────────

const six = (v) => ({ comprehension: v, fitness: v, quality: v, intelligence: v, speed: v, efficiency: v });

test('C1 6축 조화점수 — c19 수식과 4자리까지 같다(클램프 · 반올림 · 정확한 유리수)', () => {
  assert.equal(kernel.computeSixAxisHarmony(six(0.85)).harmonic, 0.85);
  // Python Decimal(prec 40) round(6 / Σ1/x, 4, HALF_UP) 기준값
  assert.equal(kernel.computeSixAxisHarmony({ comprehension: 0.9, fitness: 0.7, quality: 0.88, intelligence: 0.6, speed: 0.95, efficiency: 0.5 }).harmonic, 0.7147);
  const c = kernel.computeSixAxisHarmony({ ...six(1), speed: 0, efficiency: 7 });
  assert.equal(c.scores.speed, 0.01);
  assert.equal(c.scores.efficiency, 1);
  assert.equal(c.harmonic, 0.0571); // 6 / (5 + 100) = 0.05714…
  assert.equal(kernel.round4(0.12345), 0.1235, '0에서 먼 쪽 반올림');
  assert.equal(kernel.round4(1.00005), 1.0001);
  assert.throws(() => kernel.computeSixAxisHarmony({ ...six(0.9), quality: NaN }), (e) => e.code === 'INVALID_SIX_AXIS_SCORE');
  assert.throws(() => kernel.computeSixAxisHarmony({ quality: 0.9 }), /축이 없다/);
});

test('C2 최소 요구 조화점수 — least(1, round(base + least(0.01, (1 - base)·0.25), 4))', () => {
  const req = (b) => kernel.unitsToNumber(kernel.minRequiredHarmonicUnits(kernel.toUnits4(b)));
  assert.equal(req(0.5), 0.51);
  assert.equal(req(0.99), 0.9925);
  assert.equal(req(0.9999), 0.9999, 'round(0.999925, 4) = 0.9999 — 대신 엄격 순증이 따로 걸린다');
  assert.equal(req(1), 1);
  assert.equal(req(0.9998), 0.9999); // gap 2 → (2+2)/4 = 1
});

test('C3 파레토 관문 — 통과 · 퀄리티 바닥 · 후퇴 · 고위험 미탐 증가 · 조화점수 엄격 순증', () => {
  const champ = { scores: six(0.86), highRiskFnCount: 2, highRiskFnRate: 0.02, evalHighRiskTotal: 100 };
  const ok = kernel.evaluateParetoGate({ challenger: { scores: { ...six(0.88) }, highRiskFnCount: 2, highRiskFnRate: 0.02, evalHighRiskTotal: 100 }, champion: champ });
  assert.equal(ok.pass, true);
  assert.equal(ok.minRequiredHarmonic, 0.87);
  const lowQ = kernel.evaluateParetoGate({ challenger: { scores: { ...six(0.95), quality: 0.849 }, highRiskFnCount: 0, highRiskFnRate: 0, evalHighRiskTotal: 100 }, champion: champ });
  assert.deepEqual(lowQ.failed, ['quality']);
  const regress = kernel.evaluateParetoGate({ challenger: { scores: { ...six(0.95), comprehension: 0.8549 }, highRiskFnCount: 0, highRiskFnRate: 0 }, champion: { scores: { ...six(0.86), comprehension: 0.86 }, highRiskFnCount: 0, highRiskFnRate: 0 } });
  assert.ok(regress.failed.includes('comprehension'), '0.8549 < 0.85 바닥은 넘지만 Δ -0.0051 후퇴');
  const fn = kernel.evaluateParetoGate({ challenger: { scores: six(0.95), highRiskFnCount: 3, highRiskFnRate: 0.03, evalHighRiskTotal: 100 }, champion: champ });
  assert.deepEqual(fn.failed, ['high_risk_fn']);
  const flat = kernel.evaluateParetoGate({ challenger: { scores: six(0.869), highRiskFnCount: 0, highRiskFnRate: 0, evalHighRiskTotal: 100 }, champion: champ });
  assert.deepEqual(flat.failed, ['harmonic']);
  const fn0 = { highRiskFnCount: 0, highRiskFnRate: 0 };
  const perfect = kernel.evaluateParetoGate({ challenger: { scores: six(1), ...fn0 }, champion: { scores: six(1), ...fn0 } });
  assert.equal(perfect.pass, true, '챔피언이 1이면 같은 1로도 통과');
});

test('C3b 파레토 관문 엄격 입력 — GA3 미탐 칸 누락 · GA4 불리언 · 문자열 · GA5 범위 밖 요약 · GA6 이중 반올림', () => {
  const bad = (fn) => assert.throws(fn, (e) => e.code === 'INVALID_PARETO_INPUT' || e.code === 'INVALID_SIX_AXIS_SCORE');
  const champ = { scores: six(0.9), highRiskFnCount: 1, highRiskFnRate: 0.01 };
  // GA3 — 챔피언에 미탐이 있으면 도전자의 비율 누락을 0%로 메우지 않는다
  bad(() => kernel.evaluateParetoGate({ challenger: { scores: six(0.95), highRiskFnCount: 1 }, champion: champ }));
  bad(() => kernel.evaluateParetoGate({ challenger: { scores: six(0.95), highRiskFnRate: 0.01 }, champion: champ }));
  bad(() => kernel.evaluateParetoGate({ challenger: { scores: six(0.95), highRiskFnCount: 1, highRiskFnRate: null }, champion: champ }));
  // 표본 수가 있으면 비율을 끌어낸다
  assert.equal(kernel.evaluateParetoGate({ challenger: { scores: six(0.95), highRiskFnCount: 1, sampleCount: 100 }, champion: { ...champ, sampleCount: 100 } }).pass, true);
  // GA4 — true · '0.9' · '' · 객체는 Number()로 바꾸지 않는다
  for (const v of [true, false, '0.95', '', {}, null]) bad(() => kernel.evaluateParetoGate({ challenger: { scores: { ...six(0.95), quality: v } }, champion: { scores: six(0.9) } }));
  bad(() => kernel.evaluateParetoGate({ challenger: { scores: six(0.95), highRiskFnCount: true, highRiskFnRate: 0 }, champion: { scores: six(0.9) } }));
  bad(() => kernel.round4('0.5'));
  // GA5 — 요약 입력도 0.01~1 범위(백분율 89는 거절)
  const sum = (h, q = 0.9, c = 0.9) => ({ harmonic: h, quality: q, comprehension: c, highRiskFnCount: 0, highRiskFnRate: 0 });
  bad(() => kernel.evaluateParetoGate({ challenger: sum(89), champion: sum(0.9) }));
  bad(() => kernel.evaluateParetoGate({ challenger: sum(0.95, 90), champion: sum(0.9) }));
  bad(() => kernel.evaluateParetoGate({ challenger: sum(0.95, 0.9, -0.1), champion: sum(0.9) }));
  bad(() => kernel.evaluateParetoGate({ challenger: sum(true), champion: sum(0.9) }));
  assert.equal(kernel.evaluateParetoGate({ challenger: sum(0.95), champion: sum(0.9) }).pass, true);
  // GA6 — 한 번만 반올림한다
  assert.equal(kernel.round4(0.8499499999999), 0.8499);
  assert.equal(kernel.round4(0.85005), 0.8501, 'IEEE 표현 0.850049999…도 십진 표기 0.85005로 반올림');
  assert.equal(kernel.round4(0.84995), 0.85);
  assert.equal(kernel.round4(-0.00005), -0.0001);
  assert.equal(kernel.round4(1e-7), 0);
  const edge = kernel.evaluateParetoGate({ challenger: { scores: { ...six(0.95), quality: 0.8499499999999 }, highRiskFnCount: 0, highRiskFnRate: 0 }, champion: { scores: six(0.85), highRiskFnCount: 0, highRiskFnRate: 0 } });
  assert.ok(edge.failed.includes('quality'), '0.8499499999999은 0.8499 — 바닥 미달');
});

// Part A(six-axis highRiskFnCount 양쪽 필수화)가 이 작업본의 packages/origin-kernel에 들어오면 todo를 뗀다 — 지금 커널은 비율만 준 입력을 받는다
test('C3b 파레토 관문 — highRiskFnCount 양쪽 필수 · 건수/비율 모순 · 분모 불일치 거절', () => {
  const six = (v) => Object.fromEntries(kernel.AXES.map((a) => [a, v]));
  const bad = (f) => assert.throws(f, (e) => e.code === 'INVALID_PARETO_INPUT');
  const champ = { scores: six(0.85), highRiskFnCount: 0, highRiskFnRate: 0 };
  bad(() => kernel.evaluateParetoGate({ challenger: { scores: six(0.95), highRiskFnRate: 0 }, champion: champ }));
  bad(() => kernel.evaluateParetoGate({ challenger: { scores: six(0.95), highRiskFnCount: 0, highRiskFnRate: 0 }, champion: { scores: six(0.85), highRiskFnRate: 0 } }));
  bad(() => kernel.evaluateParetoGate({ challenger: { scores: six(0.95), highRiskFnCount: 3, highRiskFnRate: 0 }, champion: champ }));
  bad(() => kernel.evaluateParetoGate({ challenger: { scores: six(0.95), highRiskFnCount: 1, evalHighRiskTotal: 100, sampleCount: 200 }, champion: champ }));
  bad(() => kernel.evaluateParetoGate({ challenger: { scores: six(0.95), highRiskFnCount: 0, evalHighRiskTotal: 20 }, champion: { scores: six(0.85), highRiskFnCount: 0, sampleCount: 1000 } }));
  // Part A board-bridge 성역 경계
  for (const p of ['.git/config', 'tools/공개.js::$DATA', 'tools/워커검수루프.js.', 'experiences/demo.v2']) assert.equal(kernel.isSanctuaryPath(p), true, p);
  assert.equal(kernel.isSanctuaryPath('experiences/demo/Dockerfile'), false);
  assert.equal(kernel.evaluateParetoGate({ challenger: { scores: six(0.95), highRiskFnCount: 0, highRiskFnRate: 0 }, champion: champ }).pass, true);
});

test('C4 멀티벤더 밸런서 — 기본 배선 · 단일 벤더 고갈 폴백 · 전원 고갈 · 대외 카피 정책 잠금', () => {
  const full = { claude: { remainingPct: 40 }, openai: { remainingPct: 60 }, gemini: { remainingPct: 80 } };
  const ui = kernel.routeTask({ taskKind: 'ui_experience', quotas: full });
  assert.equal(ui.lane, 'remote-opus');
  assert.equal(ui.model, 'claude-opus-5-6');
  assert.deepEqual(ui.command.slice(-1), ['--로컬대체']);
  assert.equal(kernel.routeTask({ taskKind: 'backend_auto', quotas: full }).lane, 'gpt-sol');
  assert.equal(kernel.routeTask({ taskKind: 'core_astra_r3', quotas: full }).lane, 'gpt-astra');
  assert.equal(kernel.routeTask({ taskKind: 'public_copy', quotas: full }).lane, 'neon');
  const noClaude = kernel.routeTask({ taskKind: 'ui_experience', quotas: { ...full, claude: { remainingPct: 0 } } });
  assert.equal(noClaude.lane, 'gpt-sol');
  assert.equal(noClaude.fallbackUsed, true);
  assert.equal(kernel.routeTask({ taskKind: 'backend_auto', quotas: { ...full, openai: { remainingPct: 0 } } }).lane, 'remote-opus');
  assert.equal(kernel.routeTask({ taskKind: 'backend_auto', quotas: { claude: { remainingPct: 0 }, openai: { remainingPct: 0 }, gemini: { remainingPct: 0 } } }).error, 'ALL_VENDORS_EXHAUSTED');
  assert.equal(kernel.routeTask({ taskKind: 'backend_auto', quotas: {} }).error, 'ALL_VENDORS_EXHAUSTED', '스냅샷이 없으면 쓸 수 없다');
  assert.equal(kernel.routeTask({ taskKind: 'public_copy', quotas: { ...full, gemini: { remainingPct: 0 } } }).error, 'POLICY_LOCKED_LANES_EXHAUSTED');
  assert.equal(kernel.routeTask({ taskKind: 'ui_experience', quotas: { ...full, claude: { remainingPct: 50, freeSlots: 0 } } }).lane, 'gpt-sol', '빈 슬롯이 없으면 넘긴다');
  assert.equal(kernel.routeTask({ taskKind: 'x', quotas: full }).error, 'UNKNOWN_TASK_KIND');
});

test('C4b 멀티벤더 밸런서 GA10 · GA11 · A3 — 줄별 한도로 같은 벤더 안 네온 → 카본 · Sol → Astra 넘김, r3Escalated면 Astra 먼저, 정책 잠금은 언제나 같은 답', () => {
  const full = { claude: { remainingPct: 40 }, openai: { remainingPct: 60 }, gemini: { remainingPct: 80 } };
  // 네온과 카본은 실행 명령 · 모델이 다르다
  assert.notDeepEqual(kernel.LANES.neon.command, kernel.LANES.carbon.command);
  assert.notEqual(kernel.LANES.neon.model, kernel.LANES.carbon.model);
  for (const q of [{ ...full, neon: { remainingPct: 0 } }, { ...full, 'gemini:neon': { remainingPct: 0 } }, { ...full, lanes: { neon: { remainingPct: 0 } } }]) {
    const r = kernel.routeTask({ taskKind: 'public_copy', quotas: q });
    assert.equal(r.lane, 'carbon', JSON.stringify(q));
    assert.equal(r.fallbackUsed, true);
  }
  assert.equal(kernel.routeTask({ taskKind: 'public_copy', quotas: { ...full, neon: { remainingPct: 10, freeSlots: 0 } } }).lane, 'carbon', '네온 슬롯이 없으면 카본');
  // backend_auto: Sol 줄만 소진, 오푸스도 소진 → 같은 openai 벤더의 Astra로 실제로 넘어간다
  const solOut = kernel.routeTask({ taskKind: 'backend_auto', quotas: { ...full, claude: { remainingPct: 0 }, 'openai:sol': { remainingPct: 0 } } });
  assert.equal(solOut.lane, 'gpt-astra');
  assert.equal(kernel.routeTask({ taskKind: 'backend_auto', quotas: { ...full, claude: { remainingPct: 0 }, sol: { remainingPct: 0 } } }).lane, 'gpt-astra');
  assert.equal(kernel.routeTask({ taskKind: 'backend_auto', r3Escalated: true, quotas: full }).lane, 'gpt-astra', 'r3 격상이면 Astra 먼저');
  assert.equal(kernel.routeTask({ taskKind: 'backend_auto', r3Escalated: true, quotas: { ...full, 'openai:astra': { remainingPct: 0 } } }).lane, 'gpt-sol');
  // 정책 잠금 — 허용 줄이 모두 막히면 다른 벤더가 다 죽었든 살았든 POLICY_LOCKED_LANES_EXHAUSTED
  const gemOut = { gemini: { remainingPct: 0 } };
  assert.equal(kernel.routeTask({ taskKind: 'public_copy', quotas: { ...full, ...gemOut } }).error, 'POLICY_LOCKED_LANES_EXHAUSTED');
  assert.equal(kernel.routeTask({ taskKind: 'public_copy', quotas: { claude: { remainingPct: 0 }, openai: { remainingPct: 0 }, ...gemOut } }).error, 'POLICY_LOCKED_LANES_EXHAUSTED');
  assert.equal(kernel.routeTask({ taskKind: 'public_copy', quotas: {} }).error, 'POLICY_LOCKED_LANES_EXHAUSTED');
  // 숫자가 아닌 잔여(문자열)는 쓸 수 없는 것으로 본다
  assert.equal(kernel.routeTask({ taskKind: 'public_copy', quotas: { gemini: { remainingPct: '80' } } }).error, 'POLICY_LOCKED_LANES_EXHAUSTED');
});

test('C5 판 브리지 — 성역 판정 · 동결 범주 제외 · ALL 25% 상한', () => {
  for (const p of ['packages/origin-kernel/src/index.mjs', 'tools/오리진판.js', 'tools/lib/오리진선점.cjs', 'docs/오리진/본질.md', 'tools/이해도검문.mjs', 'AGENTS.md', '.github/workflows/x.yml', '../etc/passwd']) assert.equal(kernel.isSanctuaryPath(p), true, p);
  for (const p of ['tools/수요스캔/카본조사.js', 'tools/단순편성실행.mjs', 'tests/a.test.js']) assert.equal(kernel.isSanctuaryPath(p), false, p);
  const f = kernel.filterFrozen([{ title: 'a' }, { title: '장기 하드웨어 시제품' }, { title: 'b', category: 'frozen_drop' }]);
  assert.deepEqual(f.kept.map((c) => c.title), ['a']);
  const cards = [{ dept: 'ALL', id: 1 }, { dept: 'SHIFT', id: 2 }, { dept: 'ALL', id: 3 }, { dept: 'ARTIST', id: 4 }];
  const full = kernel.applyAllSlotCap(cards, { recentAll: 2, recentTotal: 8 });
  assert.deepEqual(full.kept.map((x) => x.id), [2, 4], '(2+1)/(8+1) = 33% > 25%라 ALL 장은 둘 다 빠진다');
  assert.equal(full.dropped.length, 2);
  const room = kernel.applyAllSlotCap(cards, { recentAll: 0, recentTotal: 8 });
  assert.deepEqual(room.kept.map((x) => x.id), [1, 2, 3, 4], '1/9 · 2/11 모두 25% 안');
  const edge = kernel.applyAllSlotCap([{ dept: 'ALL' }], { recentAll: 0, recentTotal: 3 });
  assert.equal(edge.kept.length, 1, '1/4 = 25%는 상한 안');
});

test('C5b 판 브리지 GA1 · GA2 · A1 · GA7 · A4 — 경로 정규화 · 루트 마이그레이션 · 성역을 품은 폴더 · long_term_hardware · 범주 글', () => {
  for (const p of ['tools/./오리진판.js', 'tools//오리진판.js', '././packages/origin-kernel/src/index.mjs', ' tools/오리진판.js ', 'tools\\오리진판.js', 'tools/x/../오리진판.js',
    'supabase/migrations/20261210120000_x_c19.sql', 'SYNK-talk/supabase/migrations/a.sql', 'packages/origin-kernel', 'docs/_ops', 'tools', 'desktop/src', 'docs', '.', '', 'tools/../../x', '..']) {
    assert.equal(kernel.isSanctuaryPath(p), true, JSON.stringify(p));
  }
  for (const p of ['tools/수요스캔', 'docs/마케팅/a.md', 'tests', 'experiences/x/index.html']) assert.equal(kernel.isSanctuaryPath(p), false, p);
  assert.equal(kernel.normalizeRepoPath(' ./tools//./a/../b.js '), 'tools/b.js');
  const f = kernel.filterFrozen([{ title: 'Sensor prototype', category: 'long_term_hardware' }, { 제목: '시제품', 범주: '장기 하드웨어' }, { title: 'ok', category: 'ux' }]);
  assert.deepEqual(f.kept.map((c) => c.title), ['ok']);
  assert.equal(f.dropped.length, 2);
});

test('C6 판 브리지 — 오리진 모듈을 그대로 읽고, 판 다음 JSON에 동결 필터를 한 번 더 건다', () => {
  const { modules, errors } = kernel.loadOriginModules(ROOT);
  assert.deepEqual(errors, {});
  assert.equal(typeof modules.board.다음, 'function');
  assert.equal(typeof modules.preempt.선점하기, 'function');
  const r = kernel.boardNext({ repoRoot: ROOT, runner: () => ({ status: 0, stdout: JSON.stringify({ 장: [{ id: 'x', 제목: 'ok' }, { id: 'y', 제목: '장기 하드웨어 칩' }], 뺀것: [] }) }) });
  assert.deepEqual(r.cards.map((c) => c.id), ['x']);
  assert.equal(kernel.boardNext({ repoRoot: ROOT, runner: () => ({ status: 3, stdout: '' }) }).error, 'ORIGIN_BOARD_UNAVAILABLE');
  // GA9 — null · 배열 · 장이 배열이 아닌 응답은 빈 판이 아니라 INVALID_BOARD_JSON
  for (const out of ['null', '[]', '{"장":{}}', '{"뺀것":[]}', '{"장":[],"뺀것":3}']) {
    assert.deepEqual(kernel.boardNext({ repoRoot: ROOT, runner: () => ({ status: 0, stdout: out }) }), { ok: false, error: 'INVALID_BOARD_JSON' }, out);
  }
  // GA7 · GA8 — long_term_hardware도 빼고, 최근 이력과 함께 ALL 25% 상한을 건다
  const many = { status: 0, stdout: JSON.stringify({ 장: [{ id: 'a', dept: 'ALL' }, { id: 'b', dept: 'SHIFT' }, { id: 'c', category: 'long_term_hardware' }], 뺀것: [] }) };
  const empty = kernel.boardNext({ repoRoot: ROOT, runner: () => many });
  assert.deepEqual(empty.cards.map((c) => c.id), ['b'], '빈 이력에서 ALL 1장은 1/1 = 100% > 25%');
  const hist = kernel.boardNext({ repoRoot: ROOT, runner: () => many, recentAllCount: 0, recentTotalCount: 8 });
  assert.deepEqual(hist.cards.map((c) => c.id), ['a', 'b']);
  assert.ok(hist.dropped.some((d) => /FROZEN_DROP/.test(d.reason)));
});

test('C7 이해도검문 — 실존 파일 · 심볼 · 실행 명령이 구체적이면 0.85 이상 통과', async () => {
  const r = await 검문.preflight({
    targetFiles: ['tools/수요스캔/카본조사.js', 'tests/수요스캔_카본조사.test.js'],
    requiredSymbols: ['tools/수요스캔/카본조사.js#만료판정', 'tools/수요스캔/카본조사.js#보낸목록청소', 'tools/수요스캔/카본조사.js#도는대화수'],
    verificationCommands: [{ cmd: 'node --test tests/수요스캔_카본조사.test.js', expect: 'fail 0' }],
    summary: '카본조사.js의 만료판정으로 6시간 넘은 좀비 대화를 마감한다',
    forbiddenPatterns: ['gemini\\.google\\.com/api'],
  }, { repo: ROOT });
  assert.equal(r.pass, true, JSON.stringify(r.parts));
  assert.ok(r.comprehension_preflight_score >= 0.85);
  assert.equal(r.comprehension_preflight_score, Number(r.comprehension_preflight_score.toFixed(4)));
});

test('C8 이해도검문 — 없는 파일 · 심볼, 막연한 완료 조건은 미달(COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD), 새 파일은 따로 센다', async () => {
  const weak = await 검문.preflight({ targetFiles: ['tools/없는파일.js'], requiredSymbols: ['tools/수요스캔/카본조사.js#없는함수'], verificationCommands: ['잘 되는지 본다'], summary: '고친다' }, { repo: ROOT });
  assert.equal(weak.pass, false);
  assert.equal(weak.code, 'COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD');
  const fresh = await 검문.preflight({
    targetFiles: ['tools/새도구.mjs'], newFiles: ['tools/새도구.mjs', 'tests/새도구.test.mjs'], requiredSymbols: ['tools/새도구.mjs#만들기'],
    verificationCommands: ['node --test tests/새도구.test.mjs → fail 0'], summary: '새도구.mjs에 만들기 함수를 새로 둔다',
  }, { repo: ROOT });
  assert.equal(fresh.detail.existence.every((x) => x.how === '새로 만듦'), true);
  assert.equal(fresh.pass, true);
});

test('C9 이해도검문 금지선 — Lyria · ElevenLabs 음악 · TTS 실사 배우 · 장기 하드웨어 · 승인 없는 성역은 즉시 0점', async () => {
  const good = { targetFiles: ['tools/수요스캔/카본조사.js'], requiredSymbols: ['tools/수요스캔/카본조사.js#만료판정'], verificationCommands: ['node --test tests/수요스캔_카본조사.test.js fail 0'] };
  for (const summary of ['Lyria로 배경 음악을 만든다', 'ElevenLabs music으로 노래를 만든다', '외부 TTS로 실사 배우 연기 목소리', '장기 하드웨어 시제품 펌웨어']) {
    const r = await 검문.preflight({ ...good, summary }, { repo: ROOT });
    assert.equal(r.comprehension_preflight_score, 0, summary);
    assert.ok(r.blocked.length, summary);
  }
  const s = await 검문.preflight({ ...good, targetFiles: ['packages/origin-kernel/src/six-axis.mjs'], summary: 'six-axis.mjs 고침' }, { repo: ROOT });
  assert.equal(s.comprehension_preflight_score, 0);
  assert.match(s.blocked.join(' '), /성역/);
  const ok = await 검문.preflight({ ...good, summary: 'ElevenLabs Scribe 받아쓰기로 자막 확인(음성 인식)', targetFiles: good.targetFiles }, { repo: ROOT });
  assert.equal(ok.blocked.length, 0, 'ElevenLabs 받아쓰기는 음악이 아니다');
});

test('C10 이해도검문 CLI · 마크다운 — 미달이면 끝 코드 2, ```json 스펙 블록을 읽는다', async () => {
  const dir = tmp('검문-');
  try {
    const md = path.join(dir, '장.md');
    fs.writeFileSync(md, '# 막연한 장\n\n좋게 만든다.\n');
    assert.equal(await 검문.main([md], { log: () => {} }), 2);
    const md2 = path.join(dir, '장2.md');
    fs.writeFileSync(md2, ['# 장', '', '```json', JSON.stringify({ targetFiles: ['tools/수요스캔/릴스.js'], requiredSymbols: ['tools/수요스캔/릴스.js#격리판정'], verificationCommands: ['node --test tests/수요스캔_릴스.test.js fail 0'], summary: '릴스.js 격리판정으로 ego 좀비 재실행을 끊는다' }), '```', ''].join('\n'));
    assert.equal(await 검문.main([md2, '--json'], { log: () => {} }), 0);
  } finally { rm(dir); }
});

const goodSpec = (o = {}) => ({
  targetFiles: ['tools/수요스캔/카본조사.js'], requiredSymbols: ['tools/수요스캔/카본조사.js#만료판정'],
  verificationCommands: [{ cmd: 'node --test tests/수요스캔_카본조사.test.js', expect: 'fail 0' }], summary: '카본조사.js의 만료판정으로 6시간 넘은 좀비 대화를 마감한다', ...o,
});

test('C10b 이해도검문 GD1 — 성역은 64자 해시만으로 통과하지 않고, 스펙 지문 · 성역 파일 목록에 묶인 서명 승인 기록만 받는다', async () => {
  const key = 'test-owner-key';
  const base = {
    targetFiles: ['packages/origin-kernel/src/six-axis.mjs'], requiredSymbols: ['packages/origin-kernel/src/six-axis.mjs#evaluateParetoGate'],
    verificationCommands: [{ cmd: 'node --test tests/오리진자율_기술흡수_수집TTL.test.mjs', expect: 'fail 0' }], summary: 'six-axis.mjs의 evaluateParetoGate 입력 검증을 고친다',
  };
  const fake = await 검문.preflight({ ...base, touchesSanctuary: true, ownerApprovalSha256: 'a'.repeat(64) }, { repo: ROOT, approvalKey: key });
  assert.equal(fake.pass, false);
  assert.equal(fake.code, 'APPROVAL_REQUIRED');
  const rec = { kind: 'sanctuary_change_approval', spec_sha256: 검문.specSha256(base), sanctuary_files: ['packages/origin-kernel/src/six-axis.mjs'], approved_by: 'owner' };
  rec.signature = 검문.signApprovalRecord(rec, key);
  const ok = await 검문.preflight({ ...base, ownerApproval: rec }, { repo: ROOT, approvalKey: key });
  assert.deepEqual(ok.blocked, []);
  assert.equal(ok.pass, true, JSON.stringify(ok.parts));
  // 승인 뒤 대상이 바뀌거나 · 서명이 틀리거나 · 키가 다르면 막힌다
  const moved = await 검문.preflight({ ...base, targetFiles: [...base.targetFiles, 'packages/origin-kernel/src/board-bridge.mjs'], ownerApproval: rec }, { repo: ROOT, approvalKey: key });
  assert.equal(moved.code, 'APPROVAL_REQUIRED');
  assert.equal((await 검문.preflight({ ...base, ownerApproval: { ...rec, signature: 'b'.repeat(64) } }, { repo: ROOT, approvalKey: key })).pass, false);
  assert.equal((await 검문.preflight({ ...base, ownerApproval: rec }, { repo: ROOT, approvalKey: 'other' })).pass, false);
});

test('C10c 이해도검문 GD2 · GD3 · GD10 — {cmd, expect} 명령도 금지선 검사, 절 단위 부정문, 외부 TTS만 금지', async () => {
  const blocked = async (o) => (await 검문.preflight(goodSpec(o), { repo: ROOT })).blocked;
  assert.match((await blocked({ verificationCommands: [{ cmd: 'node tools/음악.js --provider Lyria', expect: 'exit 0' }] })).join(), /Lyria/);
  assert.match((await blocked({ rawText: '배경 음악은 Lyria로 생성하고 외부 공개는 금지한다' })).join(), /Lyria/, '같은 줄의 「금지」가 앞 절의 사용 지시를 가리지 않는다');
  assert.deepEqual(await blocked({ summary: '카본조사.js 만료판정 고침 · Lyria 사용 금지' }), [], '지킨다고 적은 절은 위반이 아니다');
  assert.deepEqual(await blocked({ summary: '로컬 TTS로 실사 배우 연기를 검증하는 카본조사.js 만료판정' }), [], '로컬 TTS는 금지 대상이 아니다');
  assert.match((await blocked({ summary: '타입캐스트로 실사 배우 연기 목소리를 만든다' })).join(), /TTS/);
  assert.match((await blocked({ summary: '외부 TTS로 실사 배우 연기' })).join(), /TTS/);
});

test('C10d 이해도검문 GD4 · GD5 · D5 — 없는 시험 파일 명령은 0점 · 하드 실패, 저장소 밖 · 폴더 대상은 0점, 새 파일만 만드는 스펙은 정상 채점', async () => {
  const miss = await 검문.preflight(goodSpec({ verificationCommands: [{ cmd: 'node --test tests/없는파일.test.js', expect: 'exit 0' }] }), { repo: ROOT });
  assert.equal(miss.pass, false);
  assert.ok(miss.comprehension_preflight_score < 0.85);
  assert.deepEqual(miss.missingVerificationFiles, ['tests/없는파일.test.js']);
  assert.equal(miss.detail.verification[0].score, 0);
  for (const bad of ['..', '../shared/config.js', 'tools', '', 'C:/Windows/win.ini']) {
    const r = 검문.existenceScore({ targetFiles: [bad], requiredSymbols: [], newFiles: [] }, ROOT);
    assert.equal(r.items[0].ok, false, JSON.stringify(bad));
  }
  assert.equal(검문.existenceScore({ targetFiles: [], newFiles: ['../밖.js'] }, ROOT).items[0].ok, false);
  assert.equal(검문.existenceScore({ targetFiles: [], newFiles: ['tools/수요스캔/카본조사.js'] }, ROOT).items[0].ok, false, '기존 파일과 겹치는 새 파일');
  const onlyNew = await 검문.preflight({
    targetFiles: [], newFiles: ['tools/새도구ZZ.mjs', 'tests/새도구ZZ.test.mjs'], requiredSymbols: [],
    verificationCommands: [{ cmd: 'node --test tests/새도구ZZ.test.mjs', expect: 'fail 0' }], summary: '새도구ZZ.mjs를 새로 만들어 장부를 정리한다',
  }, { repo: ROOT });
  assert.equal(onlyNew.parts.existence, 1);
  assert.equal(onlyNew.pass, true, JSON.stringify(onlyNew.parts));
});

test('C10e 이해도검문 GD6 · GD9 · D4 — 주석을 걷어 낸 뒤 심볼을 찾고, Python def · 한글 클래스 · module.exports 블록 안만 본다', () => {
  const repo = tmp('검문심볼-');
  try {
    fs.mkdirSync(path.join(repo, 'src'));
    fs.writeFileSync(path.join(repo, 'src', 'a.js'), '// function retired() {}\nconst url = "http://x//y";\nclass 작업기 {}\nmodule.exports = { 작업기 };\nfunction q() { }\n/* function gone() {} zzz */\n// zzz }\n');
    fs.writeFileSync(path.join(repo, 'src', 'job.py'), 'async def collect():\n    pass\n# def old():\nx = "# def fake():"\n');
    const r = 검문.existenceScore({ targetFiles: [], requiredSymbols: ['src/a.js#retired', 'src/a.js#작업기', 'src/job.py#collect', 'src/job.py#old', 'src/a.js#gone', 'src/a.js#zzz', 'src/a.js#q', 'src/job.py#fake'] }, repo);
    assert.deepEqual(r.items.map((x) => x.ok), [false, true, true, false, false, false, true, false]);
  } finally { rm(repo); }
});

test('C10f 이해도검문 GD7 · GD8 · D2 · D6 — 깨진 json 블록은 INVALID_SPEC_JSON, 루트 · 숨은 폴더 · 파일#심볼 경로도 뽑고, CLI 오류도 JSON', async () => {
  const dir = tmp('검문md-');
  try {
    const broken = path.join(dir, '깨짐.md');
    fs.writeFileSync(broken, ['# 장', '', '`tools/수요스캔/카본조사.js#만료판정`', '', '```json', '{"touchesSanctuary":true,}', '```', ''].join('\n'));
    const s = 검문.specFromMarkdown(fs.readFileSync(broken, 'utf8'));
    assert.equal(s.specError, 'INVALID_SPEC_JSON');
    const r = await 검문.preflight(s, { repo: ROOT });
    assert.deepEqual([r.pass, r.code, r.comprehension_preflight_score], [false, 'INVALID_SPEC_JSON', 0]);
    const logs = [];
    assert.equal(await 검문.main([broken, '--json'], { log: (x) => logs.push(x) }), 2);
    assert.equal(JSON.parse(logs.pop()).code, 'INVALID_SPEC_JSON');
    const md = 검문.specFromMarkdown('# 장\n\n`tools/이해도검문.mjs`와 `missing.mjs`, `AGENTS.md`, `Code.js`, `.github/workflows/*`, `supabase/migrations/a.sql`, `./tools/x/y.js`, `tools/오리진판.js#다음`, `JSON.parse`, `process.env`\n');
    assert.deepEqual(md.targetFiles.sort(), ['AGENTS.md', 'Code.js', 'missing.mjs', 'supabase/migrations/a.sql', 'tools/x/y.js', 'tools/오리진판.js', 'tools/이해도검문.mjs'].sort());
    assert.deepEqual(md.mentionedPaths, ['.github/workflows']);
    const mr = await 검문.preflight(md, { repo: ROOT });
    assert.match(mr.blocked.join(), /성역/);
    assert.ok(mr.detail.existence.some((x) => x.target === 'missing.mjs' && !x.ok), '루트의 없는 파일도 실존 검사에 든다');
    // D6 — --저장소 값 없음 · 파일 없음도 JSON 오류 + 비영 끝 코드
    const out = [];
    assert.equal(await 검문.main([broken, '--저장소'], { log: (x) => out.push(x) }), 2);
    assert.equal(await 검문.main([broken, '--저장소', '--json'], { log: (x) => out.push(x) }), 2);
    assert.equal(JSON.parse(out.pop()).error, 'BAD_ARGS');
    assert.equal(await 검문.main([path.join(dir, '없음.json'), '--json'], { log: (x) => out.push(x) }), 1);
    assert.equal(JSON.parse(out.pop()).error, 'READ_FAILED');
    const badJson = path.join(dir, '깨짐.json');
    fs.writeFileSync(badJson, '{나쁨');
    assert.equal(await 검문.main([badJson, '--json'], { log: (x) => out.push(x) }), 2);
    assert.equal(JSON.parse(out.pop()).code, 'INVALID_SPEC_JSON');
  } finally { rm(dir); }
});

const obsOf = (n, errAt = []) => Array.from({ length: n }, (_, i) => ({ traceId: `t${i}`, ok: !errAt.includes(i), finalized: true }));
// GC5 — 고유 엔진 승격 관측은 원장 회차(cs)에 귀속돼야 한다
// GA16 — 승격은 회차 · 엔진 · 배치 셋 모두에 귀속된 관측만 센다
const PB = { canarySessionId: 'cs', engineId: 'SYNK-Taste-1', batchId: 'b1' };
// r3 GA11 — 승격에는 회차 · 엔진 · 배치에 묶인 독립 배정 기록(assignmentLedger)이 함께 간다(시험 배정기는 관측의 traceId를 배정한 것으로 기록한다)
const assignOf = (bind, obs) => ({ ...bind, traceIds: [...new Set((Array.isArray(obs) ? obs : []).map((o) => o && typeof o === 'object' ? o.traceId : null).filter((x) => typeof x === 'string'))] });
const promo = (st) => 증류.canaryPromotion({ ...PB, assignmentLedger: assignOf(PB, st.observations), ...st, observations: Array.isArray(st.observations) ? st.observations.map((o) => (o && typeof o === 'object' ? { ...PB, ...o } : o)) : st.observations });

test('C23 고유엔진증류 — 부모 · 자식 양쪽 적격 표본만, 자유 대화 · 자기 예측 · 역증류 미허용 외부 궤적은 뺀다 · 24시간 파기 박제', () => {
  const now = Date.parse('2026-12-10T00:00:00Z');
  const row = (o = {}) => ({ accountStatus: 'active', learningEnabled: true, privacyScrubStatus: 'SCRUBBED_VERIFIED', trainingEligibleAfterMs: now - 1, source: 'human_verified', ...o });
  const samples = [
    { id: 's0', parent: row(), child: row() },
    { id: 's1', parent: row(), child: row({ learningEnabled: false }) },
    { id: 's2', parent: row({ motifPrivateMemo: '비밀' }), child: row() },
    { id: 's3', parent: row(), child: row({ source: 'self_prediction' }) },
    { id: 's4', parent: row(), child: row({ source: 'external_model' }) },
    { id: 's5', parent: row(), child: row({ source: 'external_model', sourceProvider: 'oss', sourceModel: 'open-w1', sourceVersion: '1', distillationAllowed: true }) },
    { id: 's6', parent: row({ scope: 'SYSTEM_INTERNAL', accountStatus: undefined, learningEnabled: undefined }), child: row() },
    { id: 's7', parent: row({ privacyScrubStatus: 'PENDING' }), child: row() },
    { id: 's8', parent: row({ trainingEligibleAfterMs: now + 1 }), child: row() },
    { id: 's9', parent: row(), children: [row(), row({ accountStatus: 'deleted' })] },
  ];
  // GA11 — 약관 결정은 공급자 · 모델 · 판본이 모두 맞는 레코드여야 한다(이름 목록만으로는 받지 않는다)
  const LIC = { provider: 'oss', model: 'open-w1', version: '1', license_and_tos_verified: true, distillation_allowed: true };
  const b = 증류.stageExtractionBatch({ engine: 'SYNK-Taste-1', samples, nowMs: now, verifiedLicenseSources: [LIC] });
  assert.deepEqual(증류.stageExtractionBatch({ engine: 'SYNK-Taste-1', samples, nowMs: now, verifiedLicenseSources: ['open-w1'] }).included.map((x) => x.id), ['s0', 's6'], '이름 목록은 결정이 아니다');
  assert.deepEqual(b.stats, { total: 10, included: 3, excluded: 7 });
  // GB12 — 약관 검증 목록 밖 원천 모델은 허용 표시가 있어도 뺀다
  assert.deepEqual(증류.stageExtractionBatch({ engine: 'SYNK-Taste-1', samples, nowMs: now }).included.map((x) => x.id), ['s0', 's6']);
  // GA16 — 포함된 표본의 신원까지 정확히 본다
  assert.deepEqual(b.included.map((x) => x.id), ['s0', 's5', 's6']);
  assert.deepEqual(b.excluded.map((x) => x.index), [1, 2, 3, 4, 7, 8, 9]);
  assert.equal(b.expiresAtMs, now + 24 * H);
  assert.match(b.excluded.find((x) => x.index === 3).reasons.join(), /자기 모델 예측/);
  assert.throws(() => 증류.stageExtractionBatch({ engine: 'SYNK-Other-1', samples: [] }), (e) => e.code === 'UNKNOWN_SOVEREIGN_ENGINE');
});

test('C23b 고유엔진증류 GB1 · B7 번들만 청소 · GB2 표본 전체 원문 재귀 스캔 · GB3 유예 시각 타입 · B4 자체 원천 밖 역증류 허용 필수', () => {
  const now = Date.parse('2026-12-10T00:00:00Z');
  const row = (o = {}) => ({ accountStatus: 'active', learningEnabled: true, privacyScrubStatus: 'SCRUBBED_VERIFIED', trainingEligibleAfterMs: now - 1, source: 'human_verified', ...o });
  const ex = (s) => 증류.sampleIneligibility(s, now);
  // GB2 — 최상위 · 중첩 원문 칸, child와 children이 함께 있으면 둘 다 검사
  assert.ok(ex({ parent: row(), child: row(), 상담원문: '원문' }).length);
  assert.ok(ex({ parent: row(), child: row(), meta: { notes: [{ raw_text: '원문' }] } }).length);
  assert.ok(ex({ parent: row({ extra: { memo: '메모' } }), child: row() }).length);
  assert.ok(ex({ parent: row(), children: [row()], child: row({ learningEnabled: false }) }).length, '미검사 child가 남지 않는다');
  assert.ok(ex({ parent: row(), children: { a: row() } }).length, 'children이 배열이 아니면 제외');
  assert.deepEqual(ex({ parent: row(), child: row(), memo: '' }), [], '빈 칸은 원문이 아니다');
  // GB3 — null · '' · '0' · true · 0은 Number()로 통과시키지 않는다
  for (const v of [null, undefined, '', '0', true, 0, -1, NaN]) assert.ok(ex({ parent: row({ trainingEligibleAfterMs: v }), child: row() }).length, JSON.stringify(v));
  assert.deepEqual(ex({ parent: row({ scope: 'SYSTEM_INTERNAL', trainingEligibleAfterMs: undefined }), child: row() }), [], 'SYSTEM_INTERNAL만 칸 없음 예외');
  assert.ok(ex({ parent: row({ scope: 'SYSTEM_INTERNAL', trainingEligibleAfterMs: '' }), child: row() }).length);
  // B4 ② — 자체 · 사람 확정 원천 밖(교사 합의 · 합성 골든)도 역증류 허용이 있어야 한다
  for (const source of ['teacher_consensus', 'synthetic_golden', 'external_model']) {
    assert.ok(ex({ parent: row(), child: row({ source }) }).length, source);
    assert.ok(ex({ parent: row(), child: row({ source, sourceModel: 'gpt-x', distillationAllowed: true }) }).length, `${source} 미검증 상용`);
    const lic = { provider: 'oss', model: 'open-w1', version: '1', license_and_tos_verified: true, distillation_allowed: true };
    assert.deepEqual(증류.sampleIneligibility({ parent: row(), child: row({ source, sourceProvider: 'oss', sourceModel: 'open-w1', sourceVersion: '1', distillationAllowed: true }) }, now, { verifiedLicenseSources: [lic] }), [], `${source} + 허용`);
  }
  for (const source of ['human_verified', 'physical_delayed_reward', 'internal_rule', 'delayed_reward']) assert.deepEqual(ex({ parent: row(), child: row({ source }) }), [], source);
  // GB1 · B7 — 이름 접두사 · 번들 스키마 · 만료 시각이 모두 맞는 파일만 지운다
  const dir = tmp('증류-');
  try {
    const b = 증류.stageExtractionBatch({ engine: 'SYNK-Taste-1', samples: [], nowMs: now, batchId: 'b1' });
    const name = 증류.bundleFileName('b1');
    assert.match(name, /^distill-bundle-.*\.json$/);
    fs.writeFileSync(path.join(dir, 'distill-bundle-old.json'), JSON.stringify({ ...b, expiresAtMs: now - 1 }));
    fs.writeFileSync(path.join(dir, 'distill-bundle-new.json'), JSON.stringify(b));
    fs.writeFileSync(path.join(dir, 'distill-bundle-broken.json'), '{깨짐');
    fs.writeFileSync(path.join(dir, 'distill-bundle-other.json'), JSON.stringify({ schema: 'something-else', expiresAtMs: now - 1 }));
    fs.writeFileSync(path.join(dir, 'samples.json'), JSON.stringify([{ parent: row(), child: row() }]));
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ expiresAtMs: now - 1, schema: 'synk-sovereign-extraction-batch/v1' }));
    // GA2 — 깨진 JSON은 소유 · 만료를 확인할 수 없으니 남기고, 오래된 .tmp-distill-*.part만 청소한다
    const part = path.join(dir, `${증류.PART_PREFIX}1-deadbeef.part`);
    fs.writeFileSync(part, '{');
    fs.utimesSync(part, new Date(Date.now() - 2 * H), new Date(Date.now() - 2 * H));
    assert.deepEqual(증류.purgeExpiredBundles(dir, now).sort(), [`${증류.PART_PREFIX}1-deadbeef.part`, 'distill-bundle-old.json'].sort());
    // GA15 — 공개 청소가 스스로 잡는 폴더 잠금 파일(.distill-bundles.oslock.sqlite)은 빼고 본다
    assert.deepEqual(fs.readdirSync(dir).filter((n) => !n.startsWith('.distill-bundles.oslock')).sort(), ['config.json', 'distill-bundle-broken.json', 'distill-bundle-new.json', 'distill-bundle-other.json', 'samples.json']);
  } finally { rm(dir); }
});

test('C24 고유엔진증류 Clipped SNIPS — 지지 구간 · N_eff ≥ 100 · lift > 0 · 하한 > 0', () => {
  const good = Array.from({ length: 400 }, (_, i) => ({ id: `s${i}`, propensity: 0.5, targetProb: i % 2 ? 0.9 : 0.1, reward: i % 2 ? 1 : 0 }));
  const r = 증류.clippedSnips(good);
  assert.equal(r.pass, true, r.reasons.join());
  assert.ok(r.nEff >= 100);
  assert.ok(r.snipsLift > 0 && r.snipsLowerCi > 0);
  const lowSupport = 증류.clippedSnips(good.map((s) => ({ ...s, propensity: 0.04 })));
  assert.equal(lowSupport.support, 0);
  assert.equal(lowSupport.pass, false);
  const noLift = 증류.clippedSnips(Array.from({ length: 400 }, (_, i) => ({ id: `s${i}`, propensity: 0.5, targetProb: 0.5, reward: i % 2 })));
  assert.equal(noLift.pass, false);
  assert.deepEqual(증류.clippedSnips(good), r, '같은 씨앗이면 같은 하한');
  // GB12 · B8 — 확률 범위 밖 · null · 문자열은 유효 표본이 아니다
  const impossible = [...Array.from({ length: 100 }, () => ({ propensity: 1, targetProb: 2, reward: 1 })), ...Array.from({ length: 100 }, (_, i) => ({ id: `s${i}`, propensity: 1, targetProb: 1, reward: 0 }))];
  const bad = 증류.clippedSnips(impossible);
  assert.equal(bad.invalid, 100);
  assert.equal(bad.pass, false);
  const junk = 증류.clippedSnips([{ propensity: 1.5, targetProb: 0.5, reward: 1 }, { propensity: 0, targetProb: 0.5, reward: 1 }, { propensity: 0.5, targetProb: null, reward: 1 }, { propensity: 0.5, targetProb: 0.5, reward: null }, { propensity: '0.5', targetProb: 0.5, reward: 1 }]);
  assert.deepEqual([junk.invalid, junk.support], [5, 0]);
});

test('C25 고유엔진증류 카나리 승격 · 서킷브레이커 — 200건 드레인 승격, 200건 창 오류 10 · 연속 5 · 보상 15% 하락 · 골든 0.97 미만 강등, 모티프는 rule_only', () => {
  const D = { status: 'CANARY_DRAINING' };
  assert.equal(promo({ ...D, observations: obsOf(200, [1, 2, 3, 4]), inFlightCount: 0 }).status, 'ACTIVE_PRIMARY');
  // GA13 · CA6 — 음성 단언도 회차 · 엔진 · 배치를 모두 채워(promo) 각 문턱의 reason까지 본다
  const neg = (st) => { const r = promo(st); return [r.promote, r.reason.split(' — ')[0]]; };
  assert.deepEqual(neg({ ...D, observations: obsOf(200, [1, 2, 3, 4, 5]), inFlightCount: 0 }), [false, 'CANARY_ERROR_RATE_EXCEEDED'], '5/200 = 2.5%');
  assert.deepEqual(neg({ ...D, observations: obsOf(199), inFlightCount: 0 }), [false, 'INSUFFICIENT_CANARY_OBSERVATIONS']);
  assert.match(promo({ ...D, observations: obsOf(200), inFlightCount: 1 }).reason, /비행 중 trace 수가 0으로 확인되지 않았다\(1\)/);
  assert.equal(promo({ ...D, observations: obsOf(200), inFlightCount: 1 }).promote, false);
  assert.equal(증류.canaryPromotion({ status: 'SHADOW', observations: obsOf(300) }).promote, false);
  // GB11 — 상태 · 비행 중 건수 기본값으로 메우지 않고, 결과 불리언 없는 관측은 세지 않는다
  assert.equal(증류.canaryPromotion({ observations: obsOf(200), inFlightCount: 0 }).promote, false, '상태가 명시되지 않았다');
  assert.equal(증류.canaryPromotion({ ...D, observations: obsOf(200) }).promote, false, '비행 중 건수가 명시되지 않았다');
  assert.equal(증류.canaryPromotion({ ...D, observations: obsOf(200), inFlightCount: '0' }).promote, false);
  const empty = 증류.canaryPromotion({ ...D, observations: Array.from({ length: 200 }, () => ({})), inFlightCount: 0 });
  assert.deepEqual([empty.promote, empty.total], [false, 0]);
  assert.equal(증류.canaryPromotion({ ...D, observations: Array.from({ length: 200 }, () => ({ finalized: true })), inFlightCount: 0 }).total, 0);
  assert.equal(promo({ ...D, observations: obsOf(200).map((o) => ({ traceId: o.traceId, finalized: true, is_error: !o.ok })), inFlightCount: 0 }).promote, true);
  const ten = 증류.circuitBreaker({ engine: 'SYNK-Motif-Policy-1', observations: obsOf(200, [0, 20, 40, 60, 80, 100, 120, 140, 160, 180]) });
  assert.equal(ten.demote, true);
  assert.equal(ten.fallback, 'rule_only');
  assert.equal(증류.circuitBreaker({ engine: 'SYNK-Taste-1', observations: obsOf(200, [0, 20, 40, 60, 80, 100, 120, 140, 160]) }).demote, false, '9건은 아직');
  assert.equal(증류.circuitBreaker({ engine: 'SYNK-Taste-1', observations: obsOf(30, [25, 26, 27, 28, 29]) }).fallback, 'previous_champion');
  assert.equal(증류.circuitBreaker({ rewardN: 200, reward7dMean: 0.85, rewardBaselineMean: 1 }).demote, true);
  assert.equal(증류.circuitBreaker({ rewardN: 200, reward7dMean: 0.851, rewardBaselineMean: 1 }).demote, false);
  assert.equal(증류.circuitBreaker({ goldenAgreement: 0.969 }).demote, true);
  assert.equal(증류.circuitBreaker({ highRiskFnRate: 0.011, baselineHighRiskFnRate: 0.01 }).demote, true);
  assert.equal(증류.circuitBreaker({ goldenAgreement: 0.98, highRiskFnRate: 0.01, baselineHighRiskFnRate: 0.01 }).demote, false);
  // GB29 · B8 — null · 빠짐 · 문자열 지표는 언제나 같은 규약(측정 미완료 보류, 이것만으로 강등하지 않음)
  for (const input of [{ goldenAgreement: null }, {}, { goldenAgreement: '0.5' }, JSON.parse(JSON.stringify({ goldenAgreement: undefined }))]) {
    const r = 증류.circuitBreaker(input);
    assert.deepEqual([r.demote, r.goldenStatus, r.pending], [false, 'missing_golden_agreement', ['missing_golden_agreement']], JSON.stringify(input));
  }
  assert.equal(증류.circuitBreaker({ goldenAgreement: 0.98, highRiskFnRate: 0.005, baselineHighRiskFnRate: null }).demote, false, 'null 기준선은 0이 아니다');
  assert.equal(증류.circuitBreaker({ goldenAgreement: 0.98, rewardN: null, reward7dMean: 0, rewardBaselineMean: 1 }).demote, false);
});

test('D1 Part B P1 회귀 — 파레토 FN 필수 · 정합 · 정확 비교 · 축 범위, 성역 절대경로 · 폴더, 증류 화이트리스트 · 상수 보상 · trace 중복', () => {
  const bad = (fn) => assert.throws(fn, (e) => e.code === 'INVALID_PARETO_INPUT');
  const fn0 = { highRiskFnCount: 0, highRiskFnRate: 0 };
  // GA4 — 챔피언 미탐 0이어도 도전자 측정값이 없으면 거절
  bad(() => kernel.evaluateParetoGate({ challenger: { scores: six(0.95) }, champion: { scores: six(0.9), ...fn0 } }));
  // GA5 — 건수/분모와 어긋난 명시 비율은 거절
  bad(() => kernel.evaluateParetoGate({ challenger: { scores: six(0.95), highRiskFnCount: 5, evalHighRiskTotal: 100, highRiskFnRate: 0 }, champion: { scores: six(0.9), ...fn0 } }));
  // GA6 — 4자리 반올림 동점 뒤의 증가(1/200 > 1/201)도 잡는다
  const tie = kernel.evaluateParetoGate({ challenger: { scores: six(0.95), highRiskFnCount: 1, evalHighRiskTotal: 200 }, champion: { scores: six(0.9), highRiskFnCount: 1, evalHighRiskTotal: 201 } });
  assert.ok(tie.failed.includes('high_risk_fn'));
  // A2 — 축 점수 백분율은 1.0으로 자르지 않고 거절
  bad(() => kernel.evaluateParetoGate({ challenger: { scores: six(60), ...fn0 }, champion: { scores: six(0.9), ...fn0 } }));
  // GA2 · GA3 — 절대 · 드라이브 · UNC 경로와 성역을 품을 수 있는 폴더 지정
  for (const p of ['/tmp/a.js', 'C:/x/a.js', 'C:\\x\\a.js', '\\\\srv\\share\\a.js', '//srv/share/a.js', 'experiences/없는데모']) assert.equal(kernel.isSanctuaryPath(p), true, p);
  // GD1 — 허용 칸만 번들로, 원문 대화 칸이 든 표본은 제외
  const now = Date.parse('2026-12-10T00:00:00Z');
  const row = (o = {}) => ({ accountStatus: 'active', learningEnabled: true, privacyScrubStatus: 'SCRUBBED_VERIFIED', trainingEligibleAfterMs: now - 1, source: 'human_verified', ...o });
  const b = 증류.stageExtractionBatch({ engine: 'SYNK-Taste-1', nowMs: now, samples: [{ id: 'a', parent: row(), child: row() }, { id: 'b', parent: row(), child: row(), messages: [{ role: 'user' }] }, { id: 'c', parent: row({ conversation: 'x' }), child: row() }] });
  assert.deepEqual(b.included.map((x) => x.id), ['a']);
  assert.deepEqual(Object.keys(b.included[0]).sort(), ['child', 'id', 'parent']);
  // GD3 — 상수 보상은 lift가 정확히 0
  assert.equal(증류.clippedSnips(Array.from({ length: 300 }, (_, i) => ({ id: `s${i}`, propensity: 0.5, targetProb: i % 3 ? 0.9 : 0.1, reward: 0.1 }))).snipsLift, 0);
  // GD4 · GD12 — 같은 성공 trace 반복 · '' 결과 · 상충 불리언은 세지 않는다
  const D = { status: 'CANARY_DRAINING', inFlightCount: 0 };
  assert.equal(증류.canaryPromotion({ ...D, observations: Array.from({ length: 200 }, () => ({ traceId: 'same', finalized: true, ok: true })) }).total, 1);
  assert.equal(증류.canaryPromotion({ ...D, observations: [{ traceId: 'x', finalized: true, ok: '' }, { traceId: 'y', finalized: true, ok: true, is_error: true }] }).total, 0);
  assert.equal(증류.canaryPromotion({ ...D, observations: [{ traceId: 'z', finalized: true, ok: true }, { traceId: 'z', finalized: true, ok: false }] }).errors, 1, '같은 ID는 실패 우선');
});

test('D2 Part B P1 회귀 — 이해도검문 GF', async () => {
  // GF2 · GF3 · GF4 · GF6 · GF7 · GF8 · GF9 · GF10
  const base = goodSpec();
  assert.notEqual(검문.specSha256(base), 검문.specSha256({ ...base, forbiddenPatterns: ['x'] }));
  assert.equal((await 검문.preflight(goodSpec({ touchesSanctuary: 'false' }), { repo: ROOT })).code, 'INVALID_SPEC_JSON');
  assert.match((await 검문.preflight(goodSpec({ summary: '카본조사.js 만료판정 · Lyria로 음악 생성(재시도 금지)' }), { repo: ROOT })).blocked.join(), /Lyria/);
  assert.equal(검문.existenceScore({ targetFiles: ['tools/수요스캔/카본조사.js', 'tools/수요스캔/카본조사.js', 'tools/없음.js'] }, ROOT).score, 0.5);
  assert.deepEqual(검문.commandFiles('node --test "tests/수요스캔_카본조사.test.js" \'experiences/x/a.test.mjs\' python tools/AI누끼.py'), ['tests/수요스캔_카본조사.test.js', 'experiences/x/a.test.mjs', 'tools/AI누끼.py']);
  assert.equal((await 검문.preflight(goodSpec({ verificationCommands: [{ cmd: 'node --test "tests/없는것.test.js"', expect: 'fail 0' }] }), { repo: ROOT })).missingVerificationFiles[0], 'tests/없는것.test.js');
  assert.equal(검문.verificationScore({ verificationCommands: ['npm testt'] }, ROOT).items[0].runnable, false);
  assert.equal(검문.verificationScore({ verificationCommands: [{ cmd: 'node --test tests/수요스캔_카본조사.test.js --expect-pass', expect: '' }] }, ROOT).items[0].criterion, false);
  assert.equal(검문.specFromMarkdown('# 장\n\n```json\n{"targetFiles":[]}\n').specError, 'INVALID_SPEC_JSON');
  // F2 — json 블록 밖 본문의 성역 경로도 성역 접촉
  const md = 검문.specFromMarkdown(['# 장', '', '`tools/오리진판.js`도 고친다', '', '```json', JSON.stringify(base), '```', ''].join('\n'));
  assert.match((await 검문.preflight(md, { repo: ROOT })).blocked.join(), /성역/);
  // GF5 — 문자열 안의 선언은 심볼이 아니다
  assert.equal(검문.symbolDefined('const s = "function send() {}";', 'send'), false);
});

// ── Part B 회귀: 증류팩 ──
{

test('E1 고유엔진증류 GA2 · GA3 · GA42 · GA4 · GA41 · GA43 · GA48', () => {
  const now = Date.parse('2026-12-10T00:00:00Z');
  // GA2 — 깨진 비소유 json은 남긴다
  const dir = tmp('증류GA2-');
  try {
    fs.writeFileSync(path.join(dir, 'distill-bundle-backup.json'), '{깨짐');
    assert.deepEqual(증류.purgeExpiredBundles(dir, now), []);
    assert.ok(fs.existsSync(path.join(dir, 'distill-bundle-backup.json')));
  } finally { rm(dir); }
  // GA3 · GA42 — 같은 확률(상수 가중치)이면 0.1 / 0.10000000000000002 교차 보상에도 lift · 하한이 정확히 0
  const flat = Array.from({ length: 100 }, (_, i) => ({ id: `s${i}`, propensity: 0.5, targetProb: 0.5, reward: i % 2 ? 0.1 : 0.10000000000000002 }));
  const r = 증류.clippedSnips(flat);
  assert.deepEqual([r.snipsLift, r.snipsLowerCi, r.pass], [0, 0, false]);
  assert.equal(r.snips, r.baseline);
  // 가중치가 달라도 반올림 노이즈는 0으로 스냅
  const noisy = Array.from({ length: 300 }, (_, i) => ({ id: `s${i}`, propensity: 0.5, targetProb: i % 3 ? 0.9 : 0.1, reward: i % 2 ? 0.1 : 0.10000000000000002 }));
  assert.equal(증류.clippedSnips(noisy).snipsLift, 0);
  // GA4 — ID 없는 레거시 확정 실패 5건으로 즉시 강등
  const cb = 증류.circuitBreaker({ engine: 'SYNK-Taste-1', goldenAgreement: 0.99, observations: Array.from({ length: 5 }, () => ({ finalized: true, ok: false })) });
  assert.deepEqual([cb.windowErrors, cb.consecutiveFailures, cb.demote], [5, 5, true]);
  // GA41 — 허용 칸의 자료형 · 길이
  const row = (o = {}) => ({ accountStatus: 'active', learningEnabled: true, privacyScrubStatus: 'SCRUBBED_VERIFIED', trainingEligibleAfterMs: now - 1, source: 'human_verified', ...o });
  const ex = (s) => 증류.sampleIneligibility(s, now);
  assert.deepEqual(ex({ id: 's', label: 'good', parent: row(), child: row({ label: 1 }) }), []);
  for (const bad of [{ label: ['상담 원문...'] }, { label: { t: 'x' } }, { label: '첫 줄\n둘째 줄' }, { label: 'x'.repeat(129) }, { id: ['a'] }, { reward: '1' }, { engine: 'x'.repeat(300) }]) {
    assert.match(ex({ parent: row(), child: row(), ...bad }).join(), /자료형 · 길이 위반/, JSON.stringify(bad).slice(0, 40));
  }
  for (const bad of [{ label: ['원문'] }, { learningEnabled: 'true' }, { distillationAllowed: 1 }, { source: ['human_verified'] }, { createdAtMs: '1' }, { traceId: { a: 1 } }]) {
    assert.match(ex({ parent: row(), child: row(bad) }).join(), /자료형 · 길이 위반/, JSON.stringify(bad));
  }
  assert.deepEqual(ex({ parent: row({ scope: 'SYSTEM_INTERNAL', accountStatus: undefined, learningEnabled: undefined, trainingEligibleAfterMs: null }), child: row() }), []);
  // GA43 — 비불리언 · 별칭 상충 확정 관측은 malformedCount, 승격 거부
  const D = { status: 'CANARY_DRAINING', inFlightCount: 0 };
  const mal = 증류.canaryPromotion({ ...D, observations: [...obsOf(200), { traceId: 'x', finalized: true, ok: '' }, { traceId: 'y', finalized: true, ok: true, is_error: true }] });
  assert.deepEqual([mal.promote, mal.malformedCount, mal.total], [false, 2, 200]);
  // GA48 — 같은 traceId 결과 상충은 1% 오류율이어도 승격하지 않는다
  const conf = 증류.canaryPromotion({ ...D, observations: [...obsOf(200), { traceId: 't0', finalized: true, ok: false }] });
  assert.deepEqual([conf.promote, conf.reason, conf.errors, conf.conflictingTraceIds], [false, '동일 traceId 관측 결과 상충', 1, ['t0']]);
  assert.equal(promo({ ...D, observations: [...obsOf(200), { traceId: 't1', finalized: true, ok: true }] }).promote, true, '같은 결과 반복은 상충이 아니다');
});
}

// ── Part B 회귀: 이해도검문 ──
{
// Part B 이해도검문 회귀(GA5 · GA9 · GA17 · GA26 · GA27 · GA72 · GA73)

const 검문 = await import(pathToFileURL(path.join(ROOT, 'tools/이해도검문.mjs')).href);
const kernel = await import(pathToFileURL(path.join(ROOT, 'packages/origin-kernel/src/index.mjs')).href);
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const rm = (d) => fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
const goodSpec = (o = {}) => ({
  targetFiles: ['tools/수요스캔/카본조사.js'], requiredSymbols: ['tools/수요스캔/카본조사.js#만료판정'],
  verificationCommands: [{ cmd: 'node --test tests/수요스캔_카본조사.test.js', expect: 'fail 0' }], summary: '카본조사.js의 만료판정으로 6시간 넘은 좀비 대화를 마감한다', ...o,
});

test('GA5 같은 줄의 둘째 · 셋째 백틱 명령도 모두 뽑는다', () => {
  const md = 검문.specFromMarkdown('# 장\n\n`node --test tests/a.test.mjs` fail 0, `node --test tests/b.test.mjs` 그리고 `node --test tests/c.test.mjs` 통과\n');
  assert.deepEqual(md.verificationCommands.map((c) => c.cmd), ['node --test tests/a.test.mjs', 'node --test tests/b.test.mjs', 'node --test tests/c.test.mjs']);
  assert.match(md.verificationCommands[0].expect, /fail 0/);
});

test('GA9 외부 TTS 준수 부정문은 위반이 아니고, 다른 절의 금지는 가리지 않는다', async () => {
  const blocked = async (summary) => (await 검문.preflight(goodSpec({ summary }), { repo: ROOT })).blocked;
  assert.deepEqual(await blocked('카본조사.js 만료판정 · Azure TTS로 실사 배우 연기 금지'), []);
  assert.deepEqual(await blocked('카본조사.js 만료판정 · Google Cloud TTS 사용 안 함 · 실사 배우 영상'), []);
  assert.deepEqual(await blocked('카본조사.js 만료판정 · ElevenLabs TTS 금지 · 클로바 더빙 금지 · 실사 배우'), []);
  assert.match((await blocked('Azure TTS로 실사 배우 연기하고 재시도 금지')).join(), /TTS/);
  assert.match((await blocked('OpenAI TTS로 실사 배우 연기')).join(), /TTS/);
});

test('GA17 정규식 리터럴 안의 가짜 심볼은 세지 않고, 나눗셈은 정규식으로 오인하지 않는다', () => {
  assert.equal(검문.symbolDefined('const matcher = /function send()/;', 'send'), false);
  assert.equal(검문.symbolDefined('const m = x.match(/[/]function send()/g);', 'send'), false);
  assert.equal(검문.symbolDefined('if (a) return /function send\\/()/.test(b);', 'send'), false);
  assert.equal(검문.symbolDefined('const r = a / 2; function send() {} const q = b / 3;', 'send'), true);
  assert.equal(검문.symbolDefined('const r = (a) / 2 / 1; function send() {}', 'send'), true);
  assert.equal(검문.symbolDefined('let i = 0; i++ / 2; function send() {}', 'send'), true);
  assert.equal(검문.symbolDefined('const re = /a/g;\nfunction send() {}', 'send'), true);
});

test('GA26 따옴표 안 공백 경로도 시험 파일로 뽑고 없으면 missing', async () => {
  assert.deepEqual(검문.commandFiles('pytest "app/missing cases.py"'), ['app/missing cases.py']);
  assert.deepEqual(검문.commandFiles('node --test "tests/my case.test.mjs"'), ['tests/my case.test.mjs']);
  const r = await 검문.preflight(goodSpec({ verificationCommands: [{ cmd: 'node --test "tests/my case.test.mjs"', expect: 'fail 0' }] }), { repo: ROOT });
  assert.deepEqual(r.missingVerificationFiles, ['tests/my case.test.mjs']);
  assert.equal(r.pass, false);
});

test('GA27 json false여도 본문 성역 수정 지시는 성역으로 승격, 본문 명령 병합, 승인 뒤 본문 변조는 지문 불일치', async () => {
  const base = goodSpec({ touchesSanctuary: false });
  const md = ['# 장', '', '이 장은 성역 수정을 포함한다. `node --test tests/수요스캔_릴스.test.js` fail 0', '', '```json', JSON.stringify(base), '```', ''].join('\n');
  const s = 검문.specFromMarkdown(md);
  assert.equal(s.touchesSanctuary, true);
  assert.ok(s.verificationCommands.some((c) => (c.cmd || c) === 'node --test tests/수요스캔_릴스.test.js'));
  const r = await 검문.preflight(s, { repo: ROOT, approvalKey: 'k' });
  assert.equal(r.code, 'APPROVAL_REQUIRED');
  // 비불리언 'false'는 그대로 두어 preflight가 거절한다
  const bad = 검문.specFromMarkdown(['# 장', '', '성역 수정', '', '```json', JSON.stringify(goodSpec({ touchesSanctuary: 'false' })), '```', ''].join('\n'));
  assert.equal(bad.touchesSanctuary, 'false');
  assert.equal((await 검문.preflight(bad, { repo: ROOT })).code, 'INVALID_SPEC_JSON');
  // 서명 승인 뒤 본문을 바꾸면 지문이 어긋난다
  const key = 'test-owner-key';
  const rec = { kind: 'sanctuary_change_approval', spec_sha256: 검문.specSha256(s), sanctuary_files: [], approved_by: 'owner' };
  rec.signature = 검문.signApprovalRecord(rec, key);
  assert.equal((await 검문.preflight({ ...s, ownerApproval: rec }, { repo: ROOT, approvalKey: key })).pass, true);
  const tampered = 검문.specFromMarkdown(md.replace('성역 수정을 포함한다.', '성역 수정을 포함한다. 그리고 다른 일도 한다.'));
  assert.notEqual(검문.specSha256(tampered), 검문.specSha256(s));
  const v = await 검문.preflight({ ...tampered, ownerApproval: rec }, { repo: ROOT, approvalKey: key });
  assert.equal(v.code, 'APPROVAL_REQUIRED');
  assert.match(v.blocked.join(), /스펙 지문 불일치/);
  // json 블록 안에 넣은 승인 기록도 지문을 돌리지 않는다
  const inner = 검문.specFromMarkdown(md.replace(JSON.stringify(base), JSON.stringify({ ...base, ownerApproval: rec })));
  assert.equal((await 검문.preflight(inner, { repo: ROOT, approvalKey: key })).pass, true);
});

test('GA73 json 블록 뒤 닫히지 않은 코드 펜스는 INVALID_SPEC_JSON', async () => {
  const md = ['# 장', '', '```json', JSON.stringify(goodSpec()), '```', '', '```', '성역 수정 지시가 숨은 글', ''].join('\n');
  const s = 검문.specFromMarkdown(md);
  assert.equal(s.specError, 'INVALID_SPEC_JSON');
  assert.match(s.specErrorDetail, /닫히지 않은 코드 블록/);
  assert.equal((await 검문.preflight(s, { repo: ROOT })).pass, false);
  const ok = 검문.specFromMarkdown(['# 장', '', '```json', JSON.stringify(goodSpec()), '```', '', '```', 'x', '```', ''].join('\n'));
  assert.equal(ok.specError, undefined);
});

test('GA72 저장소 안 정션 별칭으로 성역을 가리키면 실제 성역 경로로 막힌다', async () => {
  const repo = tmp('검문정션-');
  try {
    fs.mkdirSync(path.join(repo, 'docs', '오리진'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'docs', '오리진', '본질.md'), '# 본질\n');
    fs.mkdirSync(path.join(repo, 'work'));
    fs.symlinkSync(path.join(repo, 'docs', '오리진'), path.join(repo, 'work', 'alias'), 'junction');
    assert.equal(검문.resolveRealRelInRepo(repo, 'work/alias/본질.md'), 'docs/오리진/본질.md');
    assert.equal(검문.resolveRealRelInRepo(repo, 'work/alias/새파일.md'), 'docs/오리진/새파일.md');
    assert.equal(kernel.isSanctuaryPath('work/alias/본질.md'), false);
    const v = 검문.prohibitedViolations({ targetFiles: ['work/alias/본질.md'], summary: 'x' }, { isSanctuaryPath: kernel.isSanctuaryPath, repo, approvalKey: 'k' });
    assert.equal(v.length, 1);
    assert.match(v[0], /docs\/오리진\/본질\.md/);
    assert.deepEqual(검문.prohibitedViolations({ targetFiles: ['work/plain.md'], summary: 'x' }, { isSanctuaryPath: kernel.isSanctuaryPath, repo }), []);
  } finally { rm(repo); }
});
}

// ── Part B 회귀: 단순편성 · 클로드예약 ──
{

const l0 = await imp('tools/단순편성실행.mjs');
const 예약 = require(path.join(ROOT, 'tools', '클로드예약', '실행.js'));
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const rm = (d) => fs.rmSync(d, { recursive: true, force: true });

test('[GA16 · GA70] 카본조사 장부 잠금 — 남의 토큰으로 바뀐 잠금은 풀지 않고, 내 토큰일 때만 푼다', () => {
  const dir = tmp('ga16-');
  try {
    const led = path.join(dir, '보낸목록.jsonl');
    카.장부잠금(led, () => { fs.writeFileSync(`${led}.lock`, `${Date.now()}\nforeign`); });
    assert.equal(fs.readFileSync(`${led}.lock`, 'utf8').split('\n')[1], 'foreign');
    fs.rmSync(`${led}.lock`);
    const lines = 카.장부잠금(led, () => fs.readFileSync(`${led}.lock`, 'utf8').split('\n'));
    assert.match(lines[0], /^\d+$/, '첫 줄은 시각');
    assert.ok(lines[1] && lines[1].startsWith(`${process.pid}-`), '둘째 줄은 토큰');
    assert.equal(fs.existsSync(`${led}.lock`), false);
  } finally { rm(dir); }
});

test('[GA49] --인계해시 없이 --완료표시를 불러도 L0 판정 때의 인계와 대조한다', () => {
  const repo = tmp('ga49-');
  try {
    const now = Date.parse('2026-12-10T08:05:00+09:00');
    const scan = path.join(repo, '.tmp', '수요스캔', '2026-12-10');
    fs.mkdirSync(scan, { recursive: true });
    fs.writeFileSync(path.join(scan, '릴스.md'), '# A\n');
    const judged = l0.run(['--작업', 'synk-beginner-collect', '--저장소', repo, '--json'], { nowMs: now, log: () => {} });
    assert.equal(judged.code, 4);
    assert.match(judged.result.시작인계해시, /^[0-9a-f]{64}$/);
    const rec = JSON.parse(fs.readFileSync(l0.l0RecordPath(repo, 'synk-beginner-collect', '2026-12-10', '08'), 'utf8'));
    assert.equal(rec.시작인계해시, judged.result.시작인계해시);
    fs.writeFileSync(path.join(scan, '릴스.md'), '# B\n');
    const refused = l0.run(['--작업', 'synk-beginner-collect', '--저장소', repo, '--완료표시'], { nowMs: now, log: () => {} });
    assert.deepEqual([refused.code, refused.result.거절], [3, 'HANDOFF_CHANGED_SINCE_START']);
    assert.equal(fs.existsSync(l0.doneMarkerPath(repo, 'synk-beginner-collect', '2026-12-10', '08')), false);
    // 원천이 판정 때와 같으면 그대로 표시
    fs.writeFileSync(path.join(scan, '릴스.md'), '# A\n');
    assert.equal(l0.run(['--작업', 'synk-beginner-collect', '--저장소', repo, '--완료표시'], { nowMs: now, log: () => {} }).code, 0);
    // 수요 스캔(기획인계)도 같다
    fs.writeFileSync(path.join(scan, '기획인계.json'), JSON.stringify({ 브랜드: {} }));
    assert.equal(l0.run(['--작업', 'synk-monday-trend-scan-2', '--저장소', repo], { nowMs: now, log: () => {} }).code, 4);
    fs.writeFileSync(path.join(scan, '기획인계.json'), JSON.stringify({ 브랜드: { b: [] } }));
    assert.equal(l0.run(['--작업', 'synk-monday-trend-scan-2', '--저장소', repo, '--완료표시'], { nowMs: now, log: () => {} }).code, 3);
    // 판정 기록이 없는 원천 없는 작업(게시)은 그대로
    assert.equal(l0.run(['--작업', 'synk-daily-publish', '--저장소', repo, '--완료표시'], { nowMs: now, log: () => {} }).code, 0);
  } finally { rm(repo); }
});

test('[GA8 · GA74] L0 판정 파싱 — 마지막 줄이 `…}`인 여러 줄 JSON은 읽고, 닫히지 않은 배열 · 객체 안 원소는 버린다', () => {
  const v = { 판정: 'l0_completed', 완결: true };
  assert.deepEqual(예약.parseL0Verdict('[L0] 점검 시작\n{\n  "판정": "l0_completed",\n  "완결": true}'), v);
  assert.deepEqual(예약.parseL0Verdict('[INFO] 시작\n[WARN] x\n  {"판정": "l0_completed",\n   "완결": true}\n'), v);
  assert.deepEqual(예약.parseL0Verdict(`로그\n${JSON.stringify(v, null, 2)}`), v);
  assert.equal(예약.parseL0Verdict('[\n{"판정":"l0_completed","완결":true}'), null);
  assert.equal(예약.parseL0Verdict('{"묶음": [\n{"판정":"l0_completed","완결":true}'), null);
  assert.equal(예약.parseL0Verdict('{\n  "앞": 1,\n{"판정":"l0_completed","완결":true}'), null);
  assert.deepEqual(예약.parseL0Verdict('로그 "따옴표 [ 안" 끝\n{"판정":"escalate"}'), { 판정: 'escalate' });
  assert.equal(예약.parseL0Verdict('{"판정":"l0_completed"}\n끝에 로그'), null);
  assert.equal(예약.parseL0Verdict('[{"판정":"l0_completed"}]'), null);
});
}

// ── Part B 2차 수렴(GB1 · GD · GE · GG · 카본 B1 · D1 ~ D3 · E1 · E2) 회귀 ──
{
const T0 = Date.parse('2026-12-10T00:00:00Z');

test('[GD2 · GD3 · GD13 · GD14 · D3] 증류 — 사유에 원문 없음 · 빈 번들 미기록 · 자유 문장 라벨 · 표본 복제 · 엔진 불일치 · ID 없는 실패', async () => {
  const row = (o = {}) => ({ accountStatus: 'active', learningEnabled: true, privacyScrubStatus: 'SCRUBBED_VERIFIED', trainingEligibleAfterMs: T0 - 1, source: 'human_verified', ...o });
  const s = { id: 's', parent: row(), child: row() };
  const b = 증류.stageExtractionBatch({ engine: 'SYNK-Taste-1', nowMs: T0, samples: [{ ...s, parent: row({ source: '홍길동 상담', privacyScrubStatus: '홍길동 전화' }) }, { ...s, '홍길동 메모': 'x' }, { ...s, engine: 'SYNK-Guard-1' }, { ...s, engine: 'SYNK-Taste-1', label: 'good' }, { ...s, label: '손님이 화가 났다' }, { ...s, label: 'two words' }] });
  assert.doesNotMatch(JSON.stringify(b.excluded), /홍길동|화가|two words/);
  assert.equal(b.included.length, 1);
  assert.ok(b.excluded.find((x) => x.index === 2).reasons.includes('ENGINE_MISMATCH'));
  for (const i of [4, 5]) assert.ok(b.excluded.find((x) => x.index === i).reasons.includes('INVALID_TOP_LEVEL_LABEL'));
  const dir = tmp('증류빈-');
  try {
    const f = path.join(dir, 'in.json'); fs.writeFileSync(f, JSON.stringify([{ ...s, label: '원문 문장' }]));
    assert.equal(await 증류.main(['스테이징', '--엔진', 'SYNK-Taste-1', '--입력', f, '--출력', path.join(dir, 'out')], { log: () => {}, nowMs: T0 }), 3);
    assert.equal(fs.existsSync(path.join(dir, 'out')), false);
  } finally { rm(dir); }
  const two = [{ id: 'a', propensity: 0.5, targetProb: 0.9, reward: 1 }, { id: 'b', propensity: 0.5, targetProb: 0.1, reward: 0 }];
  const cloned = 증류.clippedSnips(Array.from({ length: 400 }, (_, i) => two[i % 2]));
  assert.deepEqual([cloned.support, cloned.duplicates, cloned.pass], [2, 398, false]);
  assert.equal(증류.clippedSnips(Array.from({ length: 400 }, (_, i) => ({ ...two[i % 2], id: undefined }))).support, 0);
  const p = 증류.canaryPromotion({ status: 'CANARY_DRAINING', inFlightCount: 0, observations: [...obsOf(200), { finalized: true, ok: false }, { finalized: true, ok: true }] });
  assert.deepEqual([p.promote, p.total, p.errors], [false, 200, 1]);
});

test('[GD15 · GD16 · GD17] L0 — 새 인계는 옛 산출물로 끝내지 않고, 시작 해시는 토큰별이며, 깨진 완료 표시는 완료가 아니다', () => {
  const repo = tmp('l0-2차-');
  try {
    const now = Date.parse('2026-12-10T19:30:00+09:00');
    const job = 'synk-monday-trend-scan-2';
    const run = (...a) => l0.run(['--작업', job, '--저장소', repo, ...a], { nowMs: now, log: () => {} });
    const src = path.join(repo, '.tmp', '수요스캔', '2026-12-10', '기획인계.json');
    const put = (v) => { fs.mkdirSync(path.dirname(src), { recursive: true }); fs.writeFileSync(src, JSON.stringify({ v })); };
    put('A');
    const a = run().result;
    put('B');
    const b = run().result;
    assert.notEqual(a.실행토큰, b.실행토큰);
    assert.equal(run('--완료표시').result.거절, 'START_HANDOFF_UNVERIFIED', '시작 인계가 둘이면 어느 쪽을 끝냈는지 대야 한다');
    assert.equal(run('--완료표시', '--실행토큰', a.실행토큰).result.거절, 'HANDOFF_CHANGED_SINCE_START');
    assert.equal(run('--완료표시', '--실행토큰', 'nope').code, 3);
    const marker = l0.doneMarkerPath(repo, job, '2026-12-10');
    assert.equal(fs.existsSync(marker), false);
    assert.equal(run('--완료표시', '--실행토큰', b.실행토큰).code, 0);
    assert.equal(run('--드라이런').code, 0);
    const good = JSON.parse(fs.readFileSync(marker, 'utf8'));
    for (const bad of ['{', 'null', ...[{ 작업: 'x' }, { 날짜: '2026-12-09' }, { 때: '?' }, { 인계해시: 'ab' }].map((o) => JSON.stringify({ ...good, ...o }))]) { fs.writeFileSync(marker, bad); assert.equal(run('--드라이런').code, 4, bad); }
    const pub = l0.doneMarkerPath(repo, 'synk-daily-publish', '2026-12-10');
    fs.writeFileSync(pub, '');
    assert.equal(l0.run(['--작업', 'synk-daily-publish', '--저장소', repo, '--드라이런'], { nowMs: now, log: () => {} }).code, 4);
    assert.deepEqual(fs.readdirSync(path.dirname(marker)).filter((n) => n.endsWith('.tmp')), []);
  } finally { rm(repo); }
});

test('[GD18 · GD19 · GD20] 수집기 장부 — 다른 브랜드 재시도 기록 보존 · 원자 덧붙이기 · 미래 청소 시각 거부', async () => {
  const dir = tmp('수집2차-');
  const err = console.error;
  try {
    const f = path.join(dir, '재시도.json');
    fs.writeFileSync(f, '{}');
    const brands = ['lab-en', 'lab-mn'];
    // 첫 브랜드를 읽는 동안 다른 회차가 다른 브랜드의 실패를 적는다 — 덮어쓰지 않아야 한다
    assert.throws(() => 릴스.읽기(brands, { 출력: path.join(dir, 'o'), 재시도파일: f, 알림끄기: true, 날짜: '2026-12-10', 돌리기: () => {
      const t = 릴스.재시도읽기(f); fs.writeFileSync(f, JSON.stringify({ ...t, 남의브랜드: { 실패수: 1 } })); throw new Error('ego 끊김');
    } }), /ego 끊김/);
    assert.deepEqual(Object.keys(릴스.재시도읽기(f)).sort(), [...brands, '남의브랜드'].sort());
    const led = path.join(dir, '카본조사_보낸목록.jsonl');
    const old = JSON.stringify({ 날짜: '2026-11-01', 회차: '08', 상태: '보냄', 대화: 'u', 보낸때: '2026-11-01T00:00:00Z' });
    fs.writeFileSync(led, old);
    fs.writeFileSync(`${led}.lock`, `${Date.now() - 120_000}\ndead`);
    assert.equal(카.보낸목록청소({ 목록경로: led, 지금: T0 }).마감.length, 1);
    assert.ok(fs.readFileSync(led, 'utf8').startsWith(`${old}\n{`));
    assert.deepEqual(fs.readdirSync(dir).filter((n) => /\.lock|\.reap|\.tmp$/.test(n) && !n.endsWith('.sqlite')), []);
    console.error = () => {};
    assert.equal(await 카.main(['청소', '--지금', new Date(Date.now() + 7 * H).toISOString()], { 뿌리: () => dir, 함께셀목록: () => [] }), 2);
  } finally { console.error = err; 카.설정쓰기(null); rm(dir); }
});

test('[GG1 ~ GG9] 이해도검문 — 명령의 성역 경로 · 공백 경로 · 형식 · 옵션 값 · 스크립트 실존 · 내보내기 키 · docstring · 경로 충돌 · 0건', async () => {
  const blocked = async (cmd) => (await 검문.preflight(goodSpec({ verificationCommands: [{ cmd, expect: 'fail 0' }] }), { repo: ROOT })).blocked.join();
  const T = 'node --test tests/수요스캔_카본조사.test.js';
  for (const x of ['> AGENTS.md', '2>> docs/오리진/본질.md', '--junitxml=docs/오리진/본질.md', '--output="tools/오리진판.js"', '-o tools/오리진판.js']) assert.match(await blocked(`${T} ${x}`), /성역/, x);
  for (const x of ['', '2>&1', '> /dev/null', '--test-reporter=tap']) assert.equal(await blocked(`${T} ${x}`), '', x);
  const md = 검문.specFromMarkdown(`# 장\n\n\`docs/오리진/운영 지침.md\` · 새 파일 \`tools/오리진새것.js\`\n\n\`\`\`json\n${JSON.stringify({ targetFiles: ['tools/a.js'] })}\n\`\`\`\n`);
  assert.deepEqual(md.mentionedPaths.sort(), ['docs/오리진/운영 지침.md', 'tools/오리진새것.js'].sort());
  assert.equal((await 검문.preflight(goodSpec({ mentionedPaths: 'docs/x.md' }), { repo: ROOT })).code, 'INVALID_SPEC_JSON');
  assert.deepEqual(검문.commandFiles('node --require=./missing.cjs --import="./a b.mjs" --outfile=out.js x.js'), ['missing.cjs', 'a b.mjs', 'x.js']);
  const item = (cmd, expect = 'fail 0') => 검문.verificationScore({ verificationCommands: [{ cmd, expect }] }, ROOT).items[0];
  assert.deepEqual([item('npm run test').runnable, item('npm run 없는스크립트').runnable, item('pnpm run nope').score], [true, false, 0]);
  assert.equal(검문.symbolDefined('module.exports = { run: api.helper };', 'helper'), false);
  assert.equal(검문.symbolDefined('module.exports = { run: api.helper, helper };', 'helper'), true);
  assert.equal(검문.symbolDefined('"""\ndef sample():\n  pass\n"""\ndef real():\n  pass\n', 'sample', 'py'), false);
  assert.equal(검문.symbolDefined("x = '''\na'''\ndef real():\n  return '#'\n", 'real', 'py'), true);
  assert.equal(검문.existenceScore({ newFiles: ['src/report', 'src/report/index.js'] }, ROOT).score, 0);
  assert.deepEqual([item(T, '실패 10건').criterion, item(T, '실패 0건').criterion], [false, true]);
});
}

// ── Part B2 2차 차분 수렴(GB1 ~ GB18 · GC1 ~ GC12 · 카본 B1 ~ B5 · C1 ~ C4) 회귀 ──

test('[GB11 ~ GB17 · B5] 고유엔진증류 — 식별자 토큰 · 닫힌 enum · ID 상충 선검사 · 지지 하한 · 청소 오류 · 임시 파일 이름 · --출력 값', async () => {
  const now = Date.parse('2026-12-10T00:00:00Z');
  const row = (o = {}) => ({ accountStatus: 'active', learningEnabled: true, privacyScrubStatus: 'SCRUBBED_VERIFIED', trainingEligibleAfterMs: now - 1, source: 'human_verified', ...o });
  const ex = (s) => 증류.sampleIneligibility(s, now);
  for (const bad of [{ id: '홍길동 a@b.com' }, { rowId: '상담 문장' }, { id: 1.5 }, { scope: '자유 문장' }, { accountStatus: 'active 메모' }]) assert.ok(ex({ parent: row(bad), child: row() }).length, JSON.stringify(bad));
  assert.ok(ex({ id: 'a b', parent: row(), child: row() }).length);
  assert.deepEqual(ex({ id: 's:1', parent: row({ scope: 'USER_SESSION', id: 7 }), child: row({ scope: 'SYSTEM_INTERNAL', accountStatus: 'system', learningEnabled: undefined }) }), []);
  // GB13 · GB14
  const good = Array.from({ length: 300 }, (_, i) => ({ id: `s${i}`, propensity: 0.5, targetProb: i % 2 ? 0.9 : 0.1, reward: i % 2 }));
  assert.equal(증류.clippedSnips([...good, { id: 's1', propensity: 0.01, targetProb: 0.9, reward: 1 }]).support, 299);
  assert.equal(증류.clippedSnips(good.map((s) => ({ ...s, propensity: 0.04 })), { minPropensity: 0.01 }).support, 0);
  const dir = tmp('b2증류-');
  try {
    // GB15 — 폴더가 아니면(ENOTDIR) 조용히 넘기지 않는다 · 없는 폴더는 빈 결과
    const file = path.join(dir, 'f'); fs.writeFileSync(file, 'x');
    assert.throws(() => 증류.purgeExpiredBundles(file, now));
    assert.deepEqual(증류.purgeExpiredBundles(path.join(dir, '없음'), now), []);
    // GB16
    const old = (Date.now() - 2 * H) / 1000;
    for (const n of ['.tmp-distill-backup.part', '.tmp-distill-12-abcd.part', '.tmp-distill-12-ABCDEF02.part', '.tmp-distill-12-abcdef01.part']) { fs.writeFileSync(path.join(dir, n), 'x'); fs.utimesSync(path.join(dir, n), old, old); }
    assert.deepEqual(증류.purgeExpiredBundles(dir, now), ['.tmp-distill-12-abcdef01.part']);
    // GB17
    for (const argv of [['청소', '--출력'], ['청소', '--출력', '--json'], ['스테이징', '--엔진', 'SYNK-Taste-1', '--입력', file, '--출력']]) assert.equal(await 증류.main(argv, { log: () => {}, nowMs: now }), 2, argv.join(' '));
  } finally { rm(dir); }
});

// ── B2 3차 수렴(A1 ~ A10 · GA1 ~ GA35) 회귀 ──
{
const T0 = Date.parse('2026-12-10T00:00:00Z');
const w = (f, v) => fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v));

test('[GA7 ~ GA9 · GA25 ~ GA28] 증류 — 하한 검증 · ID 상충 · 식별자 전화번호 · 자체 원천 · 약관 결정 · 청소 오류', () => {
  const now = T0, ex = (s, o) => 증류.sampleIneligibility(s, now, o);
  const good = Array.from({ length: 300 }, (_, i) => ({ id: `s${i}`, propensity: 0.5, targetProb: i % 2 ? 0.9 : 0.1, reward: i % 2 }));
  for (const minPropensity of [0, -1, 1.5, NaN, '0.1', null]) assert.deepEqual(증류.clippedSnips(good, { minPropensity }).reasons, ['INVALID_MIN_PROPENSITY'], String(minPropensity));
  assert.equal(증류.clippedSnips([...good, { id: 's0', propensity: 0, targetProb: 0.1, reward: 0 }]).support, 299);
  const row = (o = {}) => ({ accountStatus: 'active', learningEnabled: true, privacyScrubStatus: 'SCRUBBED_VERIFIED', trainingEligibleAfterMs: now - 1, source: 'human_verified', ...o });
  const smp = (parent, o) => ({ ...o, parent, child: row() }), xr = (o) => row({ source: 'external_model', distillationAllowed: true, ...o });
  for (const v of ['010-1234-5678', '01012345678', '02-1234-5678', '0212345678', '031-123-4567', '1588-1234', '900101-1234567', 'u-01012345678']) {
    assert.ok(ex(smp(row(), { id: v })).length, v);
    assert.ok(ex(smp(xr({ sourceModel: v })), { verifiedLicenseSources: [v] }).length, v);
  }
  assert.deepEqual(ex(smp(row(), { id: 'a0212345678b' })), []);
  assert.equal(증류.projectSample(smp(row({ sourceModel: 'gpt-x' }), { id: 's' })).parent.sourceModel, undefined);
  const yes = { model: 'M', provider: 'P', version: 'v1', license_and_tos_verified: true, distillation_allowed: true };
  const lic = (v) => ex(smp(xr({ sourceModel: 'M', sourceProvider: 'P', sourceVersion: 'v1' }), { id: 's' }), { verifiedLicenseSources: v });
  assert.deepEqual([lic([yes]), lic({ decisions: [yes] })], [[], []]);
  for (const v of [['M', { ...yes, distillation_allowed: false }], [{ ...yes, version: 'v2' }], [{ ...yes, license_and_tos_verified: false }, yes], [{ ...yes, provider: 'Q' }]]) assert.ok(lic(v).length, JSON.stringify(v));
  const dir = tmp('b3증류-'), unlink = fs.unlinkSync, fail = (code) => () => { throw Object.assign(new Error(code), { code }); };
  try {
    w(path.join(dir, 'distill-bundle-x.json'), { schema: 증류.BUNDLE_SCHEMA, expiresAtMs: now - 1 });
    fs.unlinkSync = fail('EPERM');
    assert.throws(() => 증류.purgeExpiredBundles(dir, now), (e) => e.code === 'EPERM');
    fs.unlinkSync = fail('ENOENT');
    assert.deepEqual(증류.purgeExpiredBundles(dir, now), []);
  } finally { fs.unlinkSync = unlink; rm(dir); }
});
}

// ── B2 r3 · r4(GA1 ~ GA12 · CA1) 회귀 ──
{
const T0 = Date.parse('2026-12-10T00:00:00Z');
const w = (f, v) => fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v));
const inDir = async (pre, fn) => { const d = tmp(pre); try { return await fn(d, (...x) => path.join(d, ...x)); } finally { rm(d); } };
const row = (o = {}) => ({ accountStatus: 'active', learningEnabled: true, privacyScrubStatus: 'SCRUBBED_VERIFIED', trainingEligibleAfterMs: T0 - 1, source: 'human_verified', ...o });

test('[r3 GA11 · GA12 · GA40 · GA41] 증류 외부 궤적 허용 결정 · 숫자 ID', async () => {
  const xr = (o) => row({ source: 'external_model', distillationAllowed: true, sourceProvider: 'P', sourceModel: 'M', sourceVersion: 'v1', ...o });
  const yes = { provider: 'P', model: 'M', version: 'v1', license_and_tos_verified: true, distillation_allowed: true };
  const ex = (child, v) => 증류.sampleIneligibility({ id: 's', parent: row(), child }, T0, { verifiedLicenseSources: v });
  assert.deepEqual(ex(xr(), [yes]), []);
  for (const [child, v, why] of [[xr(), ['M'], '이름 목록'], [xr(), [{ ...yes, provider: undefined }], '결정에 공급자 없음'], [xr(), [{ ...yes, version: null }], '결정에 판본 없음'],
    [xr({ sourceVersion: undefined }), [yes], '행에 판본 없음'], [xr({ sourceProvider: '' }), [yes], '행에 공급자 없음'], [xr({ sourceVersion: 'v2' }), [yes], '판본 불일치'], [xr(), [{ ...yes, distillation_allowed: 'true' }], '허용이 불리언이 아니다']]) {
    assert.ok(ex(child, v).length, why);
  }
  await inDir('r3증류-', async (dir) => {
    const inp = path.join(dir, 'in.json'), ld = path.join(dir, 'led.json'), st = (...a) => 증류.main(['스테이징', '--엔진', 'SYNK-Taste-1', '--입력', inp, '--출력', dir, ...a], { log: () => {}, nowMs: T0 });
    w(inp, [{ id: 's', parent: row(), child: xr() }]); w(ld, { decisions: [yes] });
    assert.equal(await st('--약관검증출처', 'M'), 2);
    assert.equal(await st('--약관결정원장', ld), 0);
  });
  for (const id of [15881234, 15221234, 16611234, 18001234, 1012345678]) {
    assert.ok(증류.sampleIneligibility({ id, parent: row(), child: row() }, T0).length, String(id));
    assert.ok(증류.sampleIneligibility({ id: 's', parent: row({ id }), child: row() }, T0).length, `행 ${id}`);
  }
  assert.deepEqual(증류.sampleIneligibility({ id: 7, parent: row({ id: 123 }), child: row() }, T0), []);
});

// ── B2 v2 1차 검수 P1 회귀(2026-12-11) ──

test('[B2v2 GC1 ~ GC5] 증류 — 숫자 라벨 PII · 외부 출처 사람 검수 행 · 번들 폴더 잠금 · 부트스트랩 최소 반복 · 회차 귀속 승격', () => {
  const s = (o) => ({ parent: row(), child: row(), ...o }), big = 1000000000;
  const b = 증류.stageExtractionBatch({ engine: 'SYNK-Taste-1', nowMs: T0, samples: [s({ id: 'a', label: big }), s({ id: 'b', parent: row({ label: big }) }), s({ id: 'c', child: row({ label: big }) }), s({ id: 'd', label: 3 })] });
  assert.deepEqual(b.included.map((x) => x.id), ['d'], 'GC1');
  const ext = { sourceProvider: 'acme', sourceModel: 'm', sourceVersion: '1' };
  assert.ok(증류.rowIneligibility(row({ ...ext, distillationAllowed: false }), T0).length, 'GC2 — 역증류 금지 외부 출처');
  assert.ok(증류.rowIneligibility(row({ ...ext, distillationAllowed: true }), T0).length, 'GC2 — 약관 결정 없음');
  assert.deepEqual(증류.rowIneligibility(row({ ...ext, distillationAllowed: true }), T0, { verifiedLicenseSources: [{ provider: 'acme', model: 'm', version: '1', license_and_tos_verified: true, distillation_allowed: true }] }), []);
  const d = tmp('b2v2잠금-');
  try { 증류.withBundleDirLock(d, () => assert.throws(() => 증류.withBundleDirLock(d, () => 1, 0), /BUNDLE_DIR_BUSY/)); } finally { rm(d); }
  const good = Array.from({ length: 400 }, (_, i) => ({ id: `s${i}`, propensity: 0.5, targetProb: i % 2 ? 0.9 : 0.1, reward: i % 2 ? 1 : 0 }));
  assert.equal(증류.clippedSnips(good).pass, true);
  const one = 증류.clippedSnips(good, { bootstrap: 1 });
  assert.deepEqual([one.pass, one.reasons.includes('INSUFFICIENT_BOOTSTRAP_ITERATIONS')], [false, true], 'GC4');
  const P = (st, sid) => 증류.canaryPromotion({ status: 'CANARY_DRAINING', inFlightCount: 0, ...(st.canarySessionId ? { engineId: 'e1', batchId: 'b1' } : {}), assignmentLedger: assignOf({ canarySessionId: sid, engineId: 'e1', batchId: 'b1' }, obsOf(200)), ...st, observations: obsOf(200).map((o) => ({ ...o, canarySessionId: sid, engineId: 'e1', batchId: 'b1' })) });
  assert.equal(P({ canarySessionId: 'new' }, 'new').promote, true);
  assert.equal(P({ canarySessionId: 'new' }, 'old').promote, false, 'GC5 — 이전 회차 관측');
  assert.equal(P({}, 'old').promote, false, 'GC5 — 원장 회차 미상');
  assert.equal(P({ canarySessionId: 'new', engineId: 'e2' }, 'new').promote, false, 'GC5 — 다른 엔진');
});

}

// ── B3 r4 검수(GA1 ~ GA13 · CA1 · CA2) 회귀 ──
test('[B3 r4 GA1 · GA2 · GA3 · GA7 ~ GA8 · GA11 · GA12 · CA1 · CA2] 이해도검문 — 셸 결합 순서 · 비실행 플래그 · 시험 값 옵션', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-b3r4-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.mkdirSync(path.join(d, 'tests'));
  fs.writeFileSync(path.join(d, 'tests', 'a.test.js'), '');
  fs.writeFileSync(path.join(d, 'a.js'), 'export const x = 1;\n');
  const 스펙 = (cmd) => ({ targetFiles: ['a.js'], verificationCommands: [{ cmd, expect: 'exit 0' }], summary: 'a.js의 동작을 시험으로 확인한다' });
  const 통과 = async (s) => (await 검문.preflight(s, { repo: d, isSanctuaryPath: () => false })).pass;
  const 스크립트 = async (test) => { fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ scripts: { test } })); return 통과(스펙('npm test')); };
  // GA1 · GA8 — (A && B) || C: 앞이 실패하면 시험을 건너뛰고 버전 출력만으로 0이 된다. 반대로 시험 || exit 1은 0이면 시험이 통과했다
  for (const s of ['node -e "process.exit(1)" && node --test && echo ok || node --version', 'node --test && echo ok || node --version', 'exit 1', 'false || exit 0', 'node --test; true', 'node --test; echo ok', 'node --test && echo "a;b" || echo x']) assert.equal(await 스크립트(s), false, s);
  for (const s of ['node --test || exit 1', 'node --test || exit 1; echo done', 'echo start; node --test', 'node --version && node --test', 'node --test && echo "a || b"']) assert.equal(await 스크립트(s), true, s);
  // GA2 · GA12 · CA1 · CA2 — 로컬 실행기도 버전 · 목록 · 건조 실행 플래그면 시험이 아니다(pytest -v만 자세히 보기)
  for (const s of ['pytest -V', 'mocha -V', 'jest -v', 'vitest -v', 'npx vitest -v', 'ava -v', 'playwright test --list', 'pytest --collect-only', 'jest --listTests', 'node -V', 'cross-env CI=1 jest --version']) assert.equal(await 스크립트(s), false, s);
  for (const s of ['pytest -v', 'python -m pytest -v', 'jest -- -v', 'vitest run']) assert.equal(await 스크립트(s), true, s);
  for (const c of ['pytest -V', 'npx jest -v', 'npx playwright test --list']) assert.equal(await 통과(스펙(c)), false, c);
  // GA3 · GA7 · GA11 — 값을 따로 받는 시험 옵션 뒤의 --test, --test 뒤의 값 옵션 모두 시험이다
  for (const c of ['node --test-reporter spec --test', 'node --test --test-reporter spec', 'node --test-name-pattern smoke --test-concurrency 2 --test']) assert.equal(await 통과(스펙(c)), true, c);
  assert.equal(await 통과(스펙('node --test-reporter spec --version')), false);
});

test('[B3 r4 GA4 · GA5 · GA9 · GA13] 완료 표시 재시도 — 전날 가장 늦은 실행에 고정 · 시작 기록 없는 게시의 다음 날 선완료 거절', (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-b3r4-l0-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const 돌림 = (ms, ...a) => l0.run(['--작업', 'synk-daily-publish', '--저장소', d, ...a], { nowMs: ms, log: () => {} });
  const 표시 = (date) => l0.doneMarkerPath(d, 'synk-daily-publish', date);
  // GA4 — 어제 오전 시작은 열린 채, 23:59 시작을 00:01에 완료 → 재시도도 밤 실행에 묶이고 오전 실행을 닫지 않는다
  const 오전 = Date.parse('2026-12-10T09:00:00+09:00'); const 밤 = Date.parse('2026-12-10T23:59:00+09:00');
  assert.equal(돌림(오전).code, 4);
  assert.equal(돌림(밤).code, 4);
  const 첫 = 돌림(밤 + 120_000, '--완료표시');
  assert.deepEqual([첫.code, 첫.result.날짜], [0, '2026-12-10']);
  const 첫때 = JSON.parse(fs.readFileSync(표시('2026-12-10'), 'utf8')).때;
  const 재 = 돌림(밤 + 600_000, '--완료표시');
  assert.deepEqual([재.code, 재.result.날짜], [0, '2026-12-10']);
  assert.notEqual(JSON.parse(fs.readFileSync(표시('2026-12-10'), 'utf8')).때, 첫때, '같은 밤 실행 표시를 다시 쓴다');
  assert.equal(fs.existsSync(표시('2026-12-11')), false);
  // GA5 — 시작 기록이 없는 게시: 처음은 오늘, 오늘 재시도는 오늘, 다음 날 시작 전 재시도는 오늘 것을 미리 찍지 않는다
  const e = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-b3r4-l0b-'));
  t.after(() => fs.rmSync(e, { recursive: true, force: true }));
  const 무 = (ms, ...a) => l0.run(['--작업', 'synk-daily-threads', '--저장소', e, ...a], { nowMs: ms, log: () => {} });
  const 낮 = Date.parse('2026-12-10T15:00:00+09:00');
  assert.deepEqual([무(낮, '--완료표시').result.날짜, 무(낮 + 60_000, '--완료표시').result.날짜], ['2026-12-10', '2026-12-10']);
  const 다음날 = 무(Date.parse('2026-12-11T09:00:00+09:00'), '--완료표시');
  assert.deepEqual([다음날.code, 다음날.result.거절], [2, 'NO_ACTIVE_EXECUTION_TO_COMPLETE']);
  assert.equal(fs.existsSync(l0.doneMarkerPath(e, 'synk-daily-threads', '2026-12-11')), false);
  assert.equal(무(Date.parse('2026-12-11T15:00:00+09:00'), '--완료표시', '--날짜', '2026-12-11').result.날짜, '2026-12-11', '날짜를 대면 오늘 게시를 끝낸다');
  assert.equal(무(Date.parse('2026-12-11T15:01:00+09:00'), '--완료표시').result.날짜, '2026-12-11', '오늘 표시가 있으면 재시도는 오늘');
});

test('[B3 r4 GA6 · GA10] 카본 장부 — 대화가 빈 늦은 받음은 재발송 뒤 Gemini오류를 끝내지 않는다', (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-b3r4-carbon-'));
  t.after(() => { 카.설정쓰기(null); fs.rmSync(d, { recursive: true, force: true }); });
  카.설정쓰기({ 뿌리: () => d });
  const 키 = { 날짜: '2026-12-10', 회차: '14' };
  assert.equal(카.목록더하기({ ...키, 상태: '보냄', 계정: 'g', 대화: 'u1', 보낸때: '2026-12-10T05:00:00Z' }), true);
  assert.equal(카.목록더하기({ ...키, 상태: 'Gemini오류', 대화: 'u1' }), true);
  // 두 번째 시도 — 대화 주소 없이 보냄 → Gemini오류
  assert.equal(카.목록더하기({ ...키, 상태: '보냄', 계정: 'g', 대화: null, 보낸때: '2026-12-10T06:00:00Z' }), true);
  assert.equal(카.목록더하기({ ...키, 상태: 'Gemini오류' }), true);
  assert.equal(카.목록더하기({ ...키, 상태: '받음' }), false, '대화 없는 늦은 받음은 같은 시도로 증명되지 않는다');
  assert.equal(카.목록더하기({ ...키, 상태: '받음', 대화: 'u1' }), false, '지금 기록에 대화가 없으면 앞 시도의 받음일 수 있다');
  // 세 번째 시도 — 대화가 있는 시도에 대화 없는 받음도 거절, 같은 대화의 받음만 끝낸다
  assert.equal(카.목록더하기({ ...키, 상태: '보냄', 계정: 'g', 대화: 'u3', 보낸때: '2026-12-10T07:00:00Z' }), true);
  assert.equal(카.목록더하기({ ...키, 상태: 'Gemini오류', 대화: 'u3' }), true);
  assert.equal(카.목록더하기({ ...키, 상태: '받음' }), false);
  assert.equal(카.목록더하기({ ...키, 상태: '받음', 대화: 'u1' }), false);
  assert.equal(카.목록더하기({ ...키, 상태: '받음', 대화: 'u3' }), true);
  assert.equal(카.목록더하기({ ...키, 상태: 'Gemini오류', 대화: 'u3' }), false, '받음은 영구 종결');
});

{
const PB2 = { canarySessionId: 'cs', engineId: 'SYNK-Taste-1', batchId: 'b1' };
const okN = (n, o = {}) => Array.from({ length: n }, (_, i) => ({ traceId: `p${i}`, finalized: true, ok: true, ...PB2, ...o }));
// r3 GA11 — 정식 배정 기록: 이 회차 · 엔진 · 배치에 배정된 trace는 p0 ~ p399
const ASSIGN2 = { ...PB2, traceIds: Array.from({ length: 400 }, (_, i) => `p${i}`) };
const P2 = (obs, st = {}) => 증류.canaryPromotion({ status: 'CANARY_DRAINING', inFlightCount: 0, ...PB2, assignmentLedger: ASSIGN2, ...st, observations: obs });
const head = (r) => String(r.reason).split(' — ')[0];

test('[B2v2 r2 Part2 GA9 · GA16 · CA2 · A1] 증류 승격 — 거르기 전 전수 검사 · 회차 · 엔진 · 배치 3중 귀속', () => {
  assert.equal(P2(okN(200)).promote, true, '정상 귀속 200건은 승격');
  // GA9 · CA2 — 회차 표식 없는 확정 실패 · traceId도 없는 실패는 조용히 버려지지 않는다
  const ca2 = P2([...okN(200), ...Array.from({ length: 50 }, () => ({ finalized: true, ok: false }))]);
  assert.deepEqual([ca2.promote, head(ca2), ca2.unboundFailureCount], [false, 'UNBOUND_OR_IDLESS_FAILURE', 50]);
  const ga9 = P2([...okN(200), { finalized: true, ok: false }]);
  assert.deepEqual([ga9.promote, head(ga9)], [false, 'UNBOUND_OR_IDLESS_FAILURE']);
  // 부분 표식(배치만 빠짐) 실패 · 회차는 맞지만 traceId 없는 실패
  assert.equal(head(P2([...okN(200), { traceId: 'x', finalized: true, ok: false, canarySessionId: 'cs', engineId: 'SYNK-Taste-1' }])), 'UNBOUND_OR_IDLESS_FAILURE');
  assert.equal(head(P2([...okN(200), { finalized: true, ok: false, ...PB2 }])), 'UNBOUND_OR_IDLESS_FAILURE');
  // A1 — 표식 없는 손상 확정 행도 승격을 막는다
  const mal = P2([...okN(200), { traceId: 'm', finalized: true, ok: 'yes' }]);
  assert.deepEqual([mal.promote, head(mal), mal.malformedCount], [false, 'MALFORMED_FINAL_OBSERVATION', 1]);
  // A1 — 같은 traceId 상충 실패(귀속된 행끼리)
  assert.equal(P2([...okN(200), { traceId: 'p0', finalized: true, ok: false, ...PB2 }]).reason, '동일 traceId 관측 결과 상충');
  // GA16 — 같은 회차 문자열이라도 다른 엔진 · 배치의 성공은 모수에 들어가지 않는다
  const eng = P2([...okN(150), ...okN(100, { engineId: 'SYNK-Fluency-1' }).map((o, i) => ({ ...o, traceId: `q${i}` }))]);
  assert.deepEqual([eng.promote, eng.total, eng.sessionConflictCount, head(eng)], [false, 150, 100, 'SESSION_BINDING_CONFLICT'], 'r3 GA13 — 같은 회차의 다른 엔진 성공은 오염');
  const bat = P2([...okN(150), ...okN(100, { batchId: 'b2' }).map((o, i) => ({ ...o, traceId: `q${i}` }))]);
  assert.deepEqual([bat.promote, bat.total], [false, 150]);
  assert.equal(P2(okN(200, { engineId: 'SYNK-Fluency-1' })).promote, false, '전부 다른 엔진');
  // r3 GA13 — 같은 회차의 다른 배치 실패는 오염으로 거절
  assert.equal(head(P2([...okN(200), { traceId: 'f', finalized: true, ok: false, ...PB2, batchId: 'b2' }])), 'SESSION_BINDING_CONFLICT');
  // 별칭 — sovereignEngineId · modelId · batch_id · canary_session_id도 정본과 같이 읽는다
  const alias = okN(200).map(({ engineId, batchId, canarySessionId, ...o }) => ({ ...o, sovereignEngineId: engineId, batch_id: batchId, canary_session_id: canarySessionId }));
  assert.equal(증류.canaryPromotion({ status: 'CANARY_DRAINING', inFlightCount: 0, canary_session_id: 'cs', modelId: 'SYNK-Taste-1', batch_id: 'b1', assignmentLedger: { canary_session_id: 'cs', sovereignEngineId: 'SYNK-Taste-1', batch_id: 'b1', traceIds: ASSIGN2.traceIds }, observations: alias }).promote, true);
  // 별칭끼리 엇갈리면 손상 표식(귀속 미확인)
  assert.equal(P2(okN(200, { modelId: 'SYNK-Guard-1' })).promote, false);
  // 대상 표식 누락 — 엔진 또는 배치가 없으면 미검증 거절
  for (const k of ['engineId', 'batchId']) {
    const r = 증류.canaryPromotion({ status: 'CANARY_DRAINING', inFlightCount: 0, ...PB2, [k]: undefined, observations: okN(200) });
    assert.deepEqual([r.promote, head(r)], [false, 'CANARY_BINDING_UNVERIFIED'], k);
  }
  assert.equal(증류.canaryPromotion({ status: 'CANARY_DRAINING', inFlightCount: 0, observations: okN(200) }).reason, 'CANARY_SESSION_UNVERIFIED');
});

test('[B2v2 r2 Part2 GA13 · CA6] 증류 승격 음성 단언 — 바인딩을 채운 상태에서 각 문턱이 실제로 막는다', () => {
  const fails = (n, at) => okN(n).map((o, i) => (at.includes(i) ? { ...o, ok: false } : o));
  assert.deepEqual([P2(fails(200, [1, 2, 3, 4, 5])).promote, head(P2(fails(200, [1, 2, 3, 4, 5])))], [false, 'CANARY_ERROR_RATE_EXCEEDED']);
  assert.equal(P2(fails(200, [1, 2, 3, 4])).promote, true, '4/200 = 2.0%는 통과(오류율 문턱 경계)');
  assert.deepEqual([P2(okN(199)).promote, head(P2(okN(199)))], [false, 'INSUFFICIENT_CANARY_OBSERVATIONS']);
  const inflight = P2(okN(200), { inFlightCount: 1 });
  assert.deepEqual([inflight.promote, /비행 중 trace 수가 0으로 확인되지 않았다\(1\)/.test(inflight.reason)], [false, true]);
  const run = fails(300, [10, 11, 12, 13, 14]);
  assert.deepEqual([P2(run).promote, head(P2(run))], [false, 'CONSECUTIVE_FAILURE_RUN'], '5/300 오류율은 통과지만 연속 5건');
});

test('[B2v2 r2 Part2 GA15] 증류 번들 — 공개 writeBundleAtomic · purgeExpiredBundles가 스스로 폴더 잠금을 잡는다', () => {
  const d = tmp('distill-lock-');
  try {
    const now = Date.parse('2026-12-10T00:00:00Z');
    const old = path.join(d, 증류.bundleFileName('b1'));
    fs.writeFileSync(old, JSON.stringify({ schema: 증류.BUNDLE_SCHEMA, batch_id: 'b1', expiresAtMs: now - 1 }));
    // 다른 쪽이 잠금을 쥔 동안에는 판정 · 삭제도, 원자 교체도 하지 않는다
    증류.withBundleDirLock(d, () => {
      assert.throws(() => 증류.purgeExpiredBundles(d, now, { lockWaitMs: 0 }), (e) => e.code === 'BUNDLE_DIR_BUSY');
      assert.ok(fs.existsSync(old), '잠금 밖 청소가 파일을 지우지 않았다');
      assert.throws(() => 증류.writeBundleAtomic(old, { schema: 증류.BUNDLE_SCHEMA, batch_id: 'b1', expiresAtMs: now + 1 }, { lockWaitMs: 0 }), (e) => e.code === 'BUNDLE_DIR_BUSY');
      assert.equal(JSON.parse(fs.readFileSync(old, 'utf8')).expiresAtMs, now - 1, '잠금 밖 교체가 없었다');
    });
    // 잠금이 풀린 뒤 새 번들 교체 → 청소는 새 번들을 지우지 않는다
    증류.writeBundleAtomic(old, { schema: 증류.BUNDLE_SCHEMA, batch_id: 'b1', expiresAtMs: now + 1000 });
    assert.deepEqual(증류.purgeExpiredBundles(d, now), []);
    assert.ok(fs.existsSync(old));
    assert.deepEqual(증류.purgeExpiredBundles(d, now + 1000), [증류.bundleFileName('b1')]);
    assert.deepEqual(증류.purgeExpiredBundles(path.join(d, 'none'), now), [], '없는 폴더는 만들지 않고 빈 결과');
    assert.equal(fs.existsSync(path.join(d, 'none')), false);
  } finally { rm(d); }
});
}

// ─────────────────────────────────────────────────────────────────────────────
// B2 v2 r4 — 아스트라 잔여(r3 지적표 GA1 ~ GA30) 회귀 시험
{
const head = (r) => String(r.reason).split(' — ')[0];

const PB4 = { canarySessionId: 'cs', engineId: 'SYNK-Taste-1', batchId: 'b1' };
const ok4 = (n, o = {}, pre = 'p') => Array.from({ length: n }, (_, i) => ({ traceId: `${pre}${i}`, finalized: true, ok: true, ...PB4, ...o }));
const LED4 = { ...PB4, traceIds: Array.from({ length: 400 }, (_, i) => `p${i}`) };
const P4 = (obs, st = {}) => 증류.canaryPromotion({ status: 'CANARY_DRAINING', inFlightCount: 0, ...PB4, assignmentLedger: LED4, ...st, observations: obs });

test('[B2v2 r4 GA11 · GA23] 증류 승격 — 독립 배정 기록에 없는 traceId의 성공은 승격 모수가 되지 못한다', () => {
  assert.equal(P4(ok4(200)).promote, true, '배정된 trace 200건');
  const forged = P4(ok4(200, {}, 'n'));
  assert.deepEqual([forged.promote, head(forged), forged.unassignedSuccessCount], [false, 'UNASSIGNED_TRACE_SUCCESS', 200], '표식만 적은 새 traceId 200건');
  assert.equal(head(P4([...ok4(200), ...ok4(1, {}, 'n')])), 'UNASSIGNED_TRACE_SUCCESS', '미배정 성공 1건 혼입');
  assert.equal(head(P4(ok4(200), { assignmentLedger: undefined })), 'ASSIGNMENT_LEDGER_UNVERIFIED', '배정 기록 없음');
  assert.equal(head(P4(ok4(200), { assignmentLedger: { ...LED4, batchId: 'b2' } })), 'UNASSIGNED_TRACE_SUCCESS', '다른 배치의 배정 기록');
  assert.equal(head(P4(ok4(200), { assignmentLedger: { ...LED4, traceIds: [1, 2] } })), 'ASSIGNMENT_LEDGER_UNVERIFIED', '손상 배정 기록');
  assert.equal(P4(ok4(200), { assignmentLedger: [{ ...LED4, batchId: 'b2', traceIds: ['x'] }, LED4] }).promote, true, '여러 기록 중 대상 기록');
  assert.equal(P4(ok4(200), { assignmentLedger: undefined, assignedTraceIds: new Set(LED4.traceIds) }).promote, true, 'assignedTraceIds');
  // 미배정 실패는 버리지 않고 오류로 센다
  const fails = P4([...ok4(200), ...Array.from({ length: 5 }, (_, i) => ({ traceId: `nf${i}`, finalized: true, ok: false, ...PB4 }))]);
  assert.deepEqual([fails.promote, fails.errors, head(fails)], [false, 5, 'CANARY_ERROR_RATE_EXCEEDED']);
});

test('[B2v2 r4 GA12] 증류 승격 — 회차 · 엔진 · 배치 표식은 비어 있지 않은 문자열만', () => {
  const num = 증류.canaryPromotion({ status: 'CANARY_DRAINING', inFlightCount: 0, canarySessionId: 1, engineId: 'SYNK-Taste-1', batchId: 'b1', assignmentLedger: { ...LED4, canarySessionId: '1' }, observations: ok4(200, { canarySessionId: '1' }) });
  assert.deepEqual([num.promote, num.reason], [false, 'CANARY_SESSION_UNVERIFIED']);
  for (const k of ['engineId', 'batchId']) assert.equal(head(P4(ok4(200), { [k]: 7 })), 'CANARY_BINDING_UNVERIFIED', k);
  assert.equal(P4(ok4(200, { batchId: 1 })).promote, false, '관측의 숫자 표식');
});

test('[B2v2 r4 GA13] 증류 승격 — 셋 모두 명시된 다른 회차 관측은 빼고, 미귀속 · 같은 회차 상충 관측은 막는다', () => {
  const foreign = { traceId: 'f9', finalized: true, ok: false, canarySessionId: 'other', engineId: 'SYNK-Fluency-1', batchId: 'b9' };
  const r = P4([...ok4(200), foreign, { ...foreign, traceId: 'f10', ok: true }]);
  assert.deepEqual([r.promote, r.foreignFailureCount, r.foreignSuccessCount, r.errors], [true, 1, 1, 0], '다른 회차 실패는 이 회차 승격을 막지 않는다');
  assert.equal(head(P4([...ok4(200), { ...foreign, canarySessionId: undefined }])), 'UNBOUND_OR_IDLESS_FAILURE', '회차 누락 실패');
  assert.equal(head(P4([...ok4(200), { ...foreign, canarySessionId: 7 }])), 'UNBOUND_OR_IDLESS_FAILURE', '비문자열 회차 실패');
  for (const o of [{ engineId: 'SYNK-Fluency-1' }, { batchId: 'b2' }]) for (const ok of [true, false]) {
    const x = P4([...ok4(200), { traceId: 'c1', finalized: true, ok, ...PB4, ...o }]);
    assert.deepEqual([x.promote, head(x)], [false, 'SESSION_BINDING_CONFLICT'], `${JSON.stringify(o)} ${ok}`);
  }
});

test('[B2v2 r4 GA14 · GA29] 증류 승격 — 배열 안 null · 원시값 · 배열 · finalized 손상 원소는 승격을 막는다', () => {
  for (const bad of [null, undefined, 0, 5, 'x', [], [1], true, { traceId: 'u', ok: true, ...PB4 }, { traceId: 'u', ok: true, finalized: 'true', ...PB4 }]) {
    const r = P4([...ok4(200), bad]);
    assert.deepEqual([r.promote, head(r), r.malformedCount], [false, 'MALFORMED_FINAL_OBSERVATION', 1], JSON.stringify(bad) ?? 'undefined');
  }
  assert.equal(P4([...ok4(200), { traceId: 'pending', ok: true, finalized: false, ...PB4 }]).promote, true, '미확정 관측만 건너뛴다');
  const noTarget = 증류.canaryPromotion({ status: 'CANARY_DRAINING', inFlightCount: 0, observations: [...ok4(200), null] });
  assert.deepEqual([noTarget.promote, noTarget.malformedCount], [false, 1], '대상 표식이 없어도 손상 원소를 센다');
});
}
