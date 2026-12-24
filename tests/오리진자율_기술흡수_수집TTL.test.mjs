// 좀비 수집기 TTL · Warm Worktree Pool · L0 단순 편성 · origin-kernel · 이해도검문 · 오리진자율엔진 · 기술흡수관문 · 고유엔진증류팩(2026-12-10)
// node --test tests/오리진자율_기술흡수_수집TTL.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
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
const 자율 = await imp('tools/오리진자율엔진.mjs');
const 흡수 = await imp('tools/기술흡수관문.mjs');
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

test('B5 L0 수요 스캔 · 공모 감시 · 게시 — 인계 없음은 완결 · 깨짐은 에스컬레이션, 볼 공고가 있거나 결과 형식이 틀리면 워커, 게시는 완료 표시가 있을 때만 완결', () => {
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
  } finally { rm(repo); }
});

test('B6 클로드예약 목록 — 단순 편성 다섯 건과 공모 발표 확인, GitHub 시험 고침이 해당 실행기를 쓴다', () => {
  const cat = 공통.loadCatalog();
  const with0 = cat.tasks.filter((t) => t.l0Runner).map((t) => t.id).sort();
  assert.deepEqual(with0, ['synk-beginner-collect', 'synk-ci-repair', 'synk-contest-result-watch', 'synk-contest-stall-watch', 'synk-daily-publish', 'synk-daily-threads', 'synk-monday-trend-scan-2']);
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
    const r0 = 예약.runL0Gate({ ...base, workDir: wd, spawnSyncImpl: (cmd, args, o) => { seen.push({ args, cwd: o.cwd }); return { status: 0, stdout: '{"완결":true,"판정":"l0_completed"}', stderr: '' }; } });
    assert.equal(r0.completed, true);
    assert.equal(seen[0].args[seen[0].args.indexOf('--저장소') + 1], path.resolve(wd));
    assert.equal(seen[0].cwd, path.resolve(wd));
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
    // 상태 폴더 보호(Windows PowerShell)는 제품에서 30초 한도로 끊긴다. 12-24에 GitHub 러너가 40초쯤 통째로 멈춘 사이 이 시험이 거기 걸려 깨졌다.
    // 여기서 보는 것은 L0 관문이라, 같은 보호를 넉넉한 한도로 먼저 해 둔다. 회차는 이미 보호한 폴더에서 PowerShell을 다시 부르지 않는다.
    공통.ensurePrivateDir(stateDir, { spawnSyncImpl: (cmd, args, o) => spawnSync(cmd, args, { ...o, timeout: 100_000 }) });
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

test('C11 오리진자율엔진 — 원복 스위치(off)면 manual_paused로 아무것도 발의하지 않는다', async () => {
  for (const env of [{ SYNK_AGENT_LOOP_V1: 'off' }, { SYNK_ORIGIN_AUTONOMY_V3: 'OFF' }]) {
    const r = await 자율.runAutonomyCycle({ env, metrics: { internal_ops_metrics: [{ business_unit: 'SHIFT', task_signature: 'x', sample_count: 100, escalated_count: 90, p95_latency_ms: 9000 }] }, comprehension: () => 1 });
    assert.equal(r.mode, 'manual_paused');
    assert.deepEqual(r.decisions, []);
  }
  assert.equal(자율.autonomyMode({}), 'autonomous');
});

test('C12 오리진자율엔진 — KST 하루 무인 빌드 5건 · 자가 최적화 1건 하드 캡(다음 회차에도 유지)', async () => {
  const store = 자율.createMemoryStore();
  const now = Date.parse('2026-12-10T01:00:00Z');
  const rows = ['ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING', 'SHIFT'].map((d, i) => ({ business_unit: d, task_signature: `sig-${i}`, sample_count: 100, escalated_count: 50, p95_latency_ms: 100 + i }));
  const r = await 자율.runAutonomyCycle({ env: {}, now, store, metrics: { internal_ops_metrics: rows }, comprehension: () => 0.9 });
  const admitted = r.decisions.filter((d) => d.status === 'ADMITTED');
  assert.equal(admitted.length, 5);
  assert.equal(r.decisions.filter((d) => d.status === 'DAILY_BUILD_CAP_REACHED').length, 2, '부서 6 + 자가 최적화 1 = 7건 중 2건이 상한');
  const again = await 자율.runAutonomyCycle({ env: {}, now: now + H, store, metrics: { internal_ops_metrics: rows }, comprehension: () => 0.9 });
  assert.equal(again.decisions.filter((d) => d.status === 'ADMITTED' && !admitted.some((a) => a.key === d.key)).length, 0);
  assert.equal(again.caps.build.used, 5);
  const next = await 자율.runAutonomyCycle({ env: {}, now: now + 24 * H, store, metrics: { internal_ops_metrics: rows }, comprehension: () => 0.9 });
  assert.equal(next.caps.build.used, 5, 'KST 다음 날은 새로 센다');
  assert.equal(next.caps.selfOptimize.used <= 1, true);
});

test('C12b 오리진자율엔진 GA14 — 같은 UTC 날짜라도 KST 23:50과 00:10은 다른 날로 센다', async () => {
  const store = 자율.createMemoryStore();
  const rows = ['ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING', 'SHIFT'].map((d, i) => ({ business_unit: d, task_signature: `sig-${i}`, sample_count: 100, escalated_count: 50, p95_latency_ms: 100 + i }));
  const late = Date.parse('2026-12-10T14:50:00Z'); // KST 12-10 23:50
  const early = Date.parse('2026-12-10T15:10:00Z'); // KST 12-11 00:10 — UTC로는 같은 12-10
  assert.equal(new Date(late).toISOString().slice(0, 10), new Date(early).toISOString().slice(0, 10));
  const a = await 자율.runAutonomyCycle({ env: {}, now: late, store, metrics: { internal_ops_metrics: rows }, comprehension: () => 0.9 });
  assert.equal(a.day, '2026-12-10');
  assert.equal(a.decisions.filter((d) => d.status === 'ADMITTED').length, 5);
  const b = await 자율.runAutonomyCycle({ env: {}, now: early, store, metrics: { internal_ops_metrics: rows }, comprehension: () => 0.9 });
  assert.equal(b.day, '2026-12-11');
  assert.equal(b.decisions.filter((d) => d.status === 'ADMITTED').length, 5, 'UTC 날짜로 나누면 0건이 된다');
  assert.equal(store.count('2026-12-10', 'build'), 5);
  assert.equal(store.count('2026-12-11', 'build'), 5);
});

test('C12c 오리진자율엔진 GC10 · C3 · GC12 · GC15 · GC16 — 성역 재판정 · 중복 재실행 멱등 · 이해도 점수 타입 · 전환 집계 미완료', async () => {
  const now = Date.parse('2026-12-10T01:00:00Z');
  // GC10 — touchesSanctuary: false를 적어도 대상 파일이 성역이면 승인 대기
  const lie = await 자율.runAutonomyCycle({ env: {}, now, store: 자율.createMemoryStore(), comprehension: () => 1,
    cards: [{ cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: '커널 손질', size: '작음', touchesSanctuary: false, targetFiles: ['packages/origin-kernel/src/index.mjs'] },
      { cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: '새 파일', size: '작음', touchesSanctuary: false, newFiles: ['tools/./오리진새도구.js'] }] });
  assert.deepEqual(lie.decisions.map((d) => d.status), ['APPROVAL_REQUIRED', 'APPROVAL_REQUIRED']);
  // C3 — 자가 최적화 시그니처가 성역 경로면 승인 대기
  const self = await 자율.runAutonomyCycle({ env: {}, now, store: 자율.createMemoryStore(), comprehension: () => 1,
    metrics: { internal_ops_metrics: [{ business_unit: 'OPS', task_signature: 'tools/오리진판.js', sample_count: 50, escalated_count: 0, p95_latency_ms: 500 }] } });
  assert.equal(self.decisions[0].cycle, 'SYSTEM_SELF_OPTIMIZE');
  assert.equal(self.decisions[0].status, 'APPROVAL_REQUIRED');
  // GC12 — 같은 입력 재실행은 새 ADMITTED · 브리핑 없이 DUPLICATE_REPLAY, 같은 key라도 내용이 다르면 따로 센다
  const store = 자율.createMemoryStore();
  const card = { cycle: 'DEPT_UPGRADE', dept: 'ARTIST', title: '작은 고침', size: '작음', key: 'fixed-key' };
  const big = { cycle: 'DEPT_UPGRADE', dept: 'LIFE', title: '큰 일', size: '큼', key: 'big-key' };
  const r1 = await 자율.runAutonomyCycle({ env: {}, now, store, cards: [card, big], comprehension: () => 1 });
  assert.deepEqual(r1.decisions.map((d) => d.status), ['ADMITTED', 'APPROVAL_REQUIRED']);
  const r2 = await 자율.runAutonomyCycle({ env: {}, now: now + H, store, cards: [card, big], comprehension: () => 1 });
  assert.deepEqual(r2.decisions.map((d) => d.status), ['DUPLICATE_REPLAY', 'DUPLICATE_REPLAY']);
  assert.equal(store.count('2026-12-10', 'owner_briefing'), 1);
  const r3 = await 자율.runAutonomyCycle({ env: {}, now: now + H, store, cards: [{ ...card, title: '다른 일', targetFiles: ['tools/수요스캔/릴스.js'] }], comprehension: () => 1 });
  assert.equal(r3.decisions[0].status, 'ADMITTED', '같은 key라도 스펙이 다르면 한 건으로 묶지 않는다');
  assert.equal(store.count('2026-12-10', 'build'), 2);
  // GC15 — 0~1 유한 number만 점수
  for (const v of [true, 2, '0.9', -0.1, NaN, null]) {
    const r = await 자율.runAutonomyCycle({ env: {}, now, store: 자율.createMemoryStore(), cards: [card], comprehension: () => v });
    assert.equal(r.decisions[0].status, 'COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD', String(v));
  }
  assert.equal(자율.validComprehension(0.85), 0.85);
  // GC16 — 전환 집계가 없으면(null · 빠짐 · 문자열) 청소를 발의하지 않는다
  const d = (days) => now - days * 24 * H;
  const plan = 자율.planD14Followup({ now, day: '2026-12-10', reactions: [
    { cardId: 'N', deployedAtMs: d(20), verdict: '폐기', activeDays: 7, measuredDays: 14, visits: 100, conversions: null },
    { cardId: 'U', deployedAtMs: d(20), verdict: '폐기', activeDays: 7, measuredDays: 14, visits: 100 },
    { cardId: 'S', deployedAtMs: d(20), verdict: '폐기', activeDays: 7, measuredDays: 14, visits: 100, conversions: '0' },
    { cardId: 'Z', deployedAtMs: d(20), verdict: '폐기', activeDays: 7, measuredDays: 14, visits: 100, conversions: 0 },
  ] });
  assert.deepEqual(plan.map((p) => [p.cardId, p.action]), [['Z', 'D14_DEPRECATE']]);
});

test('C13 오리진자율엔진 — 자가 최적화는 하루 1건만 발의 · 이해도 미달은 차단', async () => {
  const store = 자율.createMemoryStore();
  const now = Date.parse('2026-12-10T01:00:00Z');
  const metrics = { internal_ops_metrics: [{ business_unit: 'OPS', task_signature: 'slow', sample_count: 50, escalated_count: 0, p95_latency_ms: 500 }] };
  const a = await 자율.runAutonomyCycle({ env: {}, now, store, metrics, comprehension: () => 0.9 });
  assert.deepEqual(a.decisions.map((d) => [d.cycle, d.status]), [['SYSTEM_SELF_OPTIMIZE', 'ADMITTED']]);
  const b = await 자율.runAutonomyCycle({ env: {}, now: now + H, store, metrics: { internal_ops_metrics: [{ ...metrics.internal_ops_metrics[0], task_signature: 'other' }] }, comprehension: () => 0.9 });
  assert.equal(b.decisions.filter((d) => d.cycle === 'SYSTEM_SELF_OPTIMIZE').length, 0, '같은 KST 날 두 번째 자가 최적화는 발의하지 않는다');
  const c = await 자율.runAutonomyCycle({ env: {}, now: now + 24 * H, store: 자율.createMemoryStore(), metrics, comprehension: () => 0.8499 });
  assert.equal(c.decisions[0].status, 'COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD');
  const d = await 자율.runAutonomyCycle({ env: {}, now, store: 자율.createMemoryStore(), metrics });
  assert.equal(d.decisions[0].status, 'COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD', '점수가 없으면 Fail-Closed');
});

test('C14 오리진자율엔진 — D+14 전환율 < 5% · 방문 ≥ 60이면 D14_DEPRECATE, 14일 전 · 경계 5%는 아님', async () => {
  const now = Date.parse('2026-12-10T00:00:00Z');
  const d = (days) => now - days * 24 * H;
  const plan = 자율.planD14Followup({ now, day: '2026-12-10', reactions: [
    { cardId: 'A', deployedAtMs: d(14), verdict: '폐기', activeDays: 7, measuredDays: 14, visits: 60, conversions: 2 },
    { cardId: 'B', deployedAtMs: d(15), verdict: '폐기', activeDays: 7, measuredDays: 14, visits: 60, conversions: 3 },
    { cardId: 'C', deployedAtMs: d(13), verdict: '폐기', activeDays: 7, measuredDays: 14, visits: 500, conversions: 0 },
    { cardId: 'D', deployedAtMs: d(20), verdict: '폐기', activeDays: 7, measuredDays: 14, visits: 59, conversions: 0 },
    { cardId: 'E', deployedAtMs: d(20), measuredDays: 14, visits: 100, conversions: 30, verdict: '확장' },
    { cardId: 'F', deployedAtMs: d(20), measuredDays: 14, visits: 100, conversions: 30, verdict: '수정' },
  ] });
  assert.deepEqual(plan.map((p) => [p.cardId, p.action]), [['A', 'D14_DEPRECATE'], ['E', 'D14_EXPAND'], ['F', 'D14_FIX']]);
});

test('C15 오리진자율엔진 헌장 — 큼 · 유료 · 성역 · 외부 전송은 APPROVAL_REQUIRED(지문 봉인), 오너 브리핑 하루 3건', async () => {
  const store = 자율.createMemoryStore();
  const now = Date.parse('2026-12-10T01:00:00Z');
  // GA68 — 범위가 적힌 반응(범위 없는 반응은 원 카드 범위 미확인으로 따로 승인 대기)
  const reactions = ['A', 'B', 'C', 'D'].map((id) => ({ cardId: id, deployedAtMs: now - 20 * 24 * H, verdict: '폐기', activeDays: 7, measuredDays: 14, visits: 100, conversions: 0, targetFiles: ['tools/수요스캔/릴스.js'] }));
  // 발의를 큰 일로 바꿔 넣는다
  const originalCards = reactions.map((r) => ({ cardId: r.cardId, size: '작음', targetFiles: r.targetFiles }));
  const big = 자율.planD14Followup({ reactions, originalCards, now, day: '2026-12-10' }).map((p, i) => ({ ...p, size: i === 0 ? '큼' : '작음', newPaidContract: i === 1, touchesSanctuary: i === 2, sendsUserDataExternal: i === 3 }));
  assert.deepEqual(big.map((p) => 자율.charterReasons(p).length), [1, 1, 1, 1]);
  const decisions = [];
  for (const p of big) {
    const b = store.reserve('2026-12-10', 'owner_briefing', 자율.DAILY_OWNER_BRIEFING_CAP, p.key);
    decisions.push(b.ok);
  }
  assert.deepEqual(decisions, [true, true, true, false]);
  const sha = 자율.approvalBundleSha256(big[0]);
  assert.match(sha, /^[0-9a-f]{64}$/);
  assert.notEqual(sha, 자율.approvalBundleSha256({ ...big[0], title: '바꿔치기' }), '설계를 바꾸면 지문이 바뀐다');
  // C10 — 저장 뒤 덧붙는 런타임 칸 · undefined 칸은 지문에 들지 않는다(저장된 결정으로 다시 계산해도 같다)
  const saved = JSON.parse(JSON.stringify({ ...big[0], status: 'APPROVAL_REQUIRED', approval_bundle_sha256: sha, approvalReasons: ['크기: 큼'], executed: false, ledger_key: 'x' }));
  assert.equal(자율.approvalBundleSha256(saved), sha);
  assert.equal(자율.approvalBundleSha256({ ...big[0], extra: undefined }), sha);
  // 회차 안에서도: 판에서 넘어온 큰 · 유료 · 성역 · 외부 전송 장은 승인 대기로 멈추고 실행하지 않는다(브리핑 3건, 넷째는 미룸)
  const cards = [
    { cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: '신제품 기획', size: '큼' },
    { cycle: 'DEPT_UPGRADE', dept: 'LIFE', title: '유료 API 계약', size: '작음', newPaidContract: true },
    { cycle: 'DEPT_UPGRADE', dept: 'ALL', title: '판 상태기계 손질', size: '작음', targetFiles: ['tools/오리진판.js'] },
    { cycle: 'DEPT_UPGRADE', dept: 'ACADEMY', title: '학습자 데이터 외부 분석', size: '작음', sendsUserDataExternal: true },
    { cycle: 'DEPT_UPGRADE', dept: 'ARTIST', title: '작은 고침', size: '작음' },
  ];
  const r = await 자율.runAutonomyCycle({ env: {}, now, store: 자율.createMemoryStore(), cards, comprehension: () => 1 });
  assert.deepEqual(r.decisions.map((d) => d.status), ['APPROVAL_REQUIRED', 'APPROVAL_REQUIRED', 'APPROVAL_REQUIRED', 'APPROVAL_REQUIRED_DEFERRED', 'ADMITTED']);
  assert.ok(r.decisions.slice(0, 4).every((d) => /^[0-9a-f]{64}$/.test(d.approval_bundle_sha256) && d.executed === false));
  assert.match(r.decisions[2].approvalReasons.join(), /성역/);
});

test('C16 오리진자율엔진 격리 — 집계 RPC 하나만 부르고, k < 10 · 원문 칸 버킷은 클라이언트에서 한 번 더 버린다', async () => {
  const calls = [];
  const adapter = 자율.createSanitizedMetricsAdapter({ rpc: async (name, args) => {
    calls.push([name, args]);
    return {
      internal_ops_metrics: [{ business_unit: 'SHIFT', task_signature: 'a', sample_count: 30, escalated_count: 1, p95_latency_ms: 10 }, { business_unit: 'SHIFT', task_signature: 'b', synk_user_id: 'u1', sample_count: 30 }],
      member_k_anon_metrics: [{ business_unit: 'LIFE', task_signature: 'm', distinct_user_count: 10, sample_count: 40 }, { business_unit: 'LIFE', task_signature: 'n', distinct_user_count: 9, sample_count: 40 }, { business_unit: 'LIFE', task_signature: 'o', distinct_user_count: '12', sample_count: 40 }],
    };
  } });
  const m = await adapter.fetch(48);
  assert.deepEqual(calls, [['get_origin_sanitized_task_metrics', { p_window_hours: 48 }]]);
  assert.deepEqual(m.internal.map((x) => x.task_signature), ['a']);
  assert.deepEqual(m.member.map((x) => x.task_signature), ['m']);
  assert.equal(m.dropped.length, 3);
  assert.deepEqual(Object.keys(adapter).sort(), ['fetch', 'rpcName'], '다른 조회 경로가 없다');
  const src = fs.readFileSync(path.join(ROOT, 'tools', '오리진자율엔진.mjs'), 'utf8');
  assert.doesNotMatch(src, /from\(['"]synk_(decision_traces|micro_signals|human_diffs|delayed_rewards)/, '고객 원문 테이블 직접 조회 없음');
  // GC17 · GC18 — 중첩 칸 · 이메일 값도 버리고, 버린 까닭에는 원래 값 대신 고정 코드만 남긴다
  const s = 자율.sanitizeMetrics({
    internal_ops_metrics: [{ business_unit: 'SHIFT', task_signature: 'z', sample_count: 30, meta: { tags: [{ note: 'ok' }, { email: 'a@b.c' }] } }],
    member_k_anon_metrics: [
      { business_unit: 'LIFE', task_signature: 'p', distinct_user_count: 10, metadata: { email: 'someone@example.com' } },
      { business_unit: 'LIFE', task_signature: 'q', distinct_user_count: 10, extra: ['연락은 someone@example.com'] },
      { business_unit: 'LIFE', task_signature: 'r', distinct_user_count: 'leak@example.com' },
      { business_unit: 'LIFE', task_signature: 't', distinct_user_count: '12' },
      { business_unit: 'LIFE', task_signature: 's', distinct_user_count: 3 },
    ],
  });
  assert.equal(s.internal.length, 0);
  assert.equal(s.member.length, 0);
  assert.deepEqual(s.dropped.map((x) => x.why), ['raw_field', 'raw_field', 'pii_value', 'pii_value', 'k_anon_invalid_type', 'k_anon_below_10']);
  assert.doesNotMatch(JSON.stringify(s.dropped), /@/, '제외 사유에 원래 값(이메일)이 없다');
});

test('C17b 오리진자율엔진 GC13 · C11 · GC14 — 깨진 원장은 빈 원장으로 덮지 않고 CORRUPT_AUTONOMY_LEDGER, 기본 원장은 공용 .git 아래', async () => {
  const dir = tmp('자율원장손상-');
  try {
    const f = path.join(dir, 'ledger.json');
    fs.writeFileSync(f, '{"days": {"2026-12-10": {"build": ["a","b","c","d","e"]}}');
    const before = fs.readFileSync(f, 'utf8');
    const st = 자율.createFileStore(f);
    assert.throws(() => st.reserve('2026-12-10', 'build', 5, 'k'), (e) => e.code === 'CORRUPT_AUTONOMY_LEDGER');
    assert.throws(() => st.count('2026-12-10', 'build'), (e) => e.code === 'CORRUPT_AUTONOMY_LEDGER');
    await assert.rejects(자율.runAutonomyCycle({ env: {}, now: Date.parse('2026-12-10T01:00:00Z'), ledgerFile: f, cards: [{ cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: 'x', size: '작음' }], comprehension: () => 1 }), (e) => e.code === 'CORRUPT_AUTONOMY_LEDGER');
    assert.equal(fs.readFileSync(f, 'utf8'), before, '손상 파일을 그대로 둔다');
    fs.writeFileSync(f, JSON.stringify({ nope: 1 }));
    assert.throws(() => st.count('2026-12-10', 'build'), (e) => e.code === 'CORRUPT_AUTONOMY_LEDGER');
    // 폴더(EISDIR) 같은 ENOENT 밖 읽기 오류도 삼키지 않는다
    const asDir = path.join(dir, 'dir.json');
    fs.mkdirSync(asDir);
    assert.throws(() => 자율.createFileStore(asDir).count('2026-12-10', 'build'), (e) => e.code !== 'CORRUPT_AUTONOMY_LEDGER' && !!e.code);
    // 파일이 없으면 빈 원장
    assert.equal(자율.createFileStore(path.join(dir, 'none.json')).count('2026-12-10', 'build'), 0);
    // GC14 — 기본 원장은 작업본마다 갈리지 않는 공용 .git(--git-common-dir) 아래
    const common = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: ROOT, encoding: 'utf8' }).trim();
    assert.equal(자율.ledgerPath(ROOT, {}), path.join(path.resolve(ROOT, common), 'synk-origin', '자율엔진_원장.json'));
    assert.equal(자율.ledgerPath(ROOT, { SYNK_ORIGIN_AUTONOMY_LEDGER: f }), path.resolve(f));
  } finally { rm(dir); }
});

test('C17c 오리진자율엔진 GC11 · GA15 — 여러 프로세스가 동시에 자가 최적화를 예약해도 하루 1건 · build 누수 없음', async () => {
  const dir = tmp('자율동시-');
  try {
    const f = path.join(dir, 'ledger.json');
    const go = path.join(dir, 'go');
    const modUrl = pathToFileURL(path.join(ROOT, 'tools', '오리진자율엔진.mjs')).href;
    const script = `
      import fs from 'node:fs';
      const m = await import(${JSON.stringify(modUrl)});
      const st = m.createFileStore(${JSON.stringify(f)});
      while (!fs.existsSync(${JSON.stringify(go)})) await new Promise((r) => setTimeout(r, 5));
      const r = st.reserveMany('2026-12-10', [{ kind: 'build', cap: 5, key: 'opt-' + process.argv[2] }, { kind: 'self_optimize', cap: 1, key: 'opt-' + process.argv[2] }]);
      process.stdout.write(JSON.stringify({ ok: r.ok, failedKind: r.failedKind || null }));
    `;
    const file = path.join(dir, 'w.mjs');
    fs.writeFileSync(file, script);
    const { spawn } = await import('node:child_process');
    const procs = Array.from({ length: 6 }, (_, i) => new Promise((resolve, reject) => {
      const c = spawn(process.execPath, [file, String(i)], { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = ''; let err = '';
      c.stdout.on('data', (b) => { out += b; });
      c.stderr.on('data', (b) => { err += b; });
      c.on('close', (code) => (code === 0 ? resolve(JSON.parse(out)) : reject(new Error(err))));
    }));
    await new Promise((r) => setTimeout(r, 300));
    fs.writeFileSync(go, '1');
    const res = await Promise.all(procs);
    assert.equal(res.filter((x) => x.ok).length, 1, '자가 최적화는 하루 1건');
    assert.ok(res.filter((x) => !x.ok).every((x) => x.failedKind === 'self_optimize'));
    const st = 자율.createFileStore(f);
    assert.equal(st.count('2026-12-10', 'self_optimize'), 1);
    assert.equal(st.count('2026-12-10', 'build'), 1, '실패한 예약이 build 슬롯을 남기지 않는다');
    assert.deepEqual(fs.readdirSync(dir).filter((n) => /\.lock$|\.tmp$/.test(n)), []);
  } finally { rm(dir); }
});

test('C17 오리진자율엔진 파일 원장 — 두 원장 객체가 같은 파일을 써도 하루 상한을 넘지 않는다', () => {
  const dir = tmp('자율원장-');
  try {
    const f = path.join(dir, 'ledger.json');
    const a = 자율.createFileStore(f);
    const b = 자율.createFileStore(f);
    const got = [];
    for (let i = 0; i < 8; i += 1) got.push((i % 2 ? a : b).reserve('2026-12-10', 'build', 5, `k${i}`).ok);
    assert.equal(got.filter(Boolean).length, 5);
    assert.equal(a.count('2026-12-10', 'build'), 5);
    assert.equal(a.reserve('2026-12-10', 'build', 5, 'k0').ok, true, '같은 key는 다시 세지 않는다');
  } finally { rm(dir); }
});

const good6 = (v = 0.9) => ({ scores: six(v), highRiskFnCount: 1, highRiskFnRate: 0.01, evalHighRiskTotal: 100 });
const INIT = 'INITIAL_BASELINE';
// GA3 — 벤치는 후보 판본 v1 · 기준 챔피언 판본 c1(최초 기준선은 상수)을 봉인한다
// r2 GA18 · CA9 — 원자료는 제출 집계와 맞는 실제 표본 레코드(JSONL)이고, 지문은 그 바이트의 SHA-256이다
const sha256hex = (s) => require('node:crypto').createHash('sha256').update(s, 'utf8').digest('hex');
const rawSide = (s, i) => ({ scores: { ...(s?.scores ?? {}) }, highRisk: i < (s?.evalHighRiskTotal ?? 0), highRiskFn: i < (s?.highRiskFnCount ?? 0) });
const rawOf = (b) => (Number.isSafeInteger(b.sampleCount) && b.sampleCount > 0 && b.sampleCount <= 5000
  ? Array.from({ length: b.sampleCount }, (_, i) => JSON.stringify({ i, challenger: rawSide(b.challenger, i), champion: rawSide(b.champion, i) })).join('\n') : '');
const seal = (b, candidateId = 'fa-1', baselineChampionId = 'champ-1') => {
  // 앞서 봉인한 벤치를 펼쳐 칸을 바꾸면 원자료도 새로 만든다. 호출자가 지문을 직접 적으면(null · 엉뚱한 값) 그대로 둔다
  const raw = rawOf(b), inherited = !Object.hasOwn(b, 'rawEvidenceSha256') || (typeof b.rawEvidence === 'string' && b.rawEvidenceSha256 === sha256hex(b.rawEvidence));
  const x = { candidateVersion: 'v1', ...b, rawEvidence: raw, rawEvidenceSha256: inherited ? sha256hex(raw) : b.rawEvidenceSha256, candidateId, baselineChampionId, baselineChampionVersion: baselineChampionId === INIT ? 흡수.INITIAL_NO_CHAMPION_VERSION : b.baselineChampionVersion ?? 'c1' };
  // r3 GA9 — 시험 하네스가 평가 실행기 역할을 한다: 원자료를 실제로 만든 경우에만 그 지문을 신뢰 평가 기록에 남긴다
  if (inherited && raw) 흡수.recordTrustedEvalRun({ evalRunId: `test-eval-${candidateId}-${x.rawEvidenceSha256.slice(0, 12)}`, candidateId, rawEvidenceSha256: x.rawEvidenceSha256 });
  return { ...x, benchmarkSha256: 흡수.computeBenchmarkSha256(x) };
};
// 위험 플래그는 명시적 boolean(GB5 · B5), 판본은 비어 있지 않은 문자열(GA3)
const cand = (o = {}) => ({
  assimilation_id: 'fa-1', tech_domain: 'coding', business_unit: 'ALL', candidate_name: 'NewCoder', candidate_provider_id: 'oss', source_url: 'https://example.invalid',
  proven_method_anchor: '워커기억주입 + Red-to-Green 단언 게이트', baseline_champion_id: 'champ-1', license_and_tos_verified: true, candidate_version: 'v1',
  ...(o.baseline_champion_id === INIT ? {} : { baseline_champion_version: 'c1' }), requires_paid_benchmark: false, requires_paid_contract: false, touches_sanctuary: false, sends_user_data_external: false, ...o,
});
const C1 = { currentChampionVersion: 'c1' };

test('C18 기술흡수 Stage 1 — 장기 하드웨어 FROZEN_DROP · 약관 미확인 차단 · 역증류는 기본 false · 유료 평가는 사전 승인', () => {
  assert.equal(흡수.stage1Radar(cand({ category: 'long_term_hardware' })).status, 'FROZEN_DROP');
  assert.equal(흡수.stage1Radar(cand({ license_and_tos_verified: 'yes' })).reason, 'UNVERIFIED_TOS_OR_LICENSE_BLOCKED');
  const s = 흡수.stage1Radar(cand());
  assert.equal(s.status, 'SANDBOX_BENCHMARKING');
  assert.equal(s.distillation_allowed, false, '확인 안 되면 false');
  assert.equal(흡수.stage1Radar(cand({ distillation_allowed: 'true' })).distillation_allowed, false, '문자열 true는 확인이 아니다');
  assert.equal(흡수.stage1Radar(cand({ distillation_allowed: true })).distillation_allowed, true);
  assert.equal(흡수.stage1Radar(cand({ requires_paid_benchmark: true })).status, 'BENCHMARK_APPROVAL_REQUIRED');
  assert.equal(흡수.evaluateCandidate(cand({ requires_paid_benchmark: true }), { bench: { sampleCount: 500 } }).status, 'BENCHMARK_APPROVAL_REQUIRED', 'Stage 3에 들어가지 않는다');
});

test('C18b 기술흡수 GB5 · B5 위험 플래그 Fail-Closed · GB6 · GB7 자가 선언 대신 원장 승인 기록(후보 · 비용 상한 · 대상 파일 지문)', () => {
  for (const [k, v] of [['sends_user_data_external', 'true'], ['requires_paid_contract', 1], ['touches_sanctuary', '1'], ['requires_paid_benchmark', undefined], ['sends_user_data_external', null]]) {
    const r = 흡수.stage1Radar(cand({ [k]: v }));
    assert.equal(r.reason, 'INVALID_RISK_FLAG_SCHEMA', `${k}=${JSON.stringify(v)}`);
    assert.deepEqual(r.invalid_flags, [k]);
  }
  // 후보 JSON의 자가 선언은 믿지 않는다
  const paid = cand({ requires_paid_benchmark: true, benchmark_approved_by_owner: true, benchmark_cost_cap_usd: 30, target_files: ['tools/b.js', './tools/a.js'] });
  assert.equal(흡수.stage1Radar(paid).status, 'BENCHMARK_APPROVAL_REQUIRED');
  const ownerSecret = 'test-owner-secret';
  const fp = 흡수.benchmarkApprovalFingerprint(paid);
  const rec = { kind: 'paid_benchmark_preapproval', assimilation_id: 'fa-1', benchmark_cost_cap_usd: 30, target_files: ['tools/a.js', 'tools/b.js'], approved_by: 'owner', approval_fingerprint: fp, owner_signature: 흡수.ownerApprovalSignature(fp, 'owner', ownerSecret) };
  assert.equal(흡수.stage1Radar(paid, { benchmarkApproval: rec, ownerSecret }).status, 'SANDBOX_BENCHMARKING');
  // GD5 — 후보 제출자가 만든 서명 없는 · 다른 키 서명 승인 파일은 통과하지 못한다
  assert.equal(흡수.stage1Radar(paid, { benchmarkApproval: { ...rec, owner_signature: undefined }, ownerSecret }).status, 'BENCHMARK_APPROVAL_REQUIRED');
  assert.equal(흡수.stage1Radar(paid, { benchmarkApproval: { ...rec, owner_signature: 흡수.ownerApprovalSignature(fp, 'owner', 'forged') }, ownerSecret }).status, 'BENCHMARK_APPROVAL_REQUIRED');
  // GD6 — 문자열 · 비문자열 원소 target_files는 스키마 오류
  assert.equal(흡수.stage1Radar(cand({ target_files: 'tools/오리진판.js' })).reason, 'INVALID_TARGET_FILES_SCHEMA');
  assert.equal(흡수.stage1Radar(cand({ target_files: [1] })).reason, 'INVALID_TARGET_FILES_SCHEMA');
  assert.equal(흡수.stage1Radar({ ...paid, benchmark_cost_cap_usd: 300 }, { benchmarkApproval: rec }).status, 'BENCHMARK_APPROVAL_REQUIRED', '비용 상한이 바뀌면 무효');
  assert.equal(흡수.stage1Radar({ ...paid, target_files: ['tools/c.js'] }, { benchmarkApproval: rec }).status, 'BENCHMARK_APPROVAL_REQUIRED', '대상 파일이 바뀌면 무효');
  assert.equal(흡수.stage1Radar({ ...paid, assimilation_id: 'fa-2' }, { benchmarkApproval: rec }).status, 'BENCHMARK_APPROVAL_REQUIRED');
  assert.equal(흡수.stage1Radar(paid, { benchmarkApproval: { ...rec, approved_by: '' } }).status, 'BENCHMARK_APPROVAL_REQUIRED');
  // GB7 — Stage 4 승인 지문에 정렬된 대상 파일이 든다(성역 A 승인 뒤 성역 B로 바꾸면 지문이 바뀐다)
  const bench = seal({ sampleCount: 120, challenger: good6(0.95), champion: good6(0.9) });
  const a = 흡수.evaluateCandidate(cand({ target_files: ['tools/오리진판.js'] }), { bench, currentChampionId: 'champ-1', ...C1 });
  const b = 흡수.evaluateCandidate(cand({ target_files: ['tools/lib/오리진선점.cjs'] }), { bench, currentChampionId: 'champ-1', ...C1 });
  const a2 = 흡수.evaluateCandidate(cand({ target_files: ['./tools//오리진판.js'] }), { bench, currentChampionId: 'champ-1', ...C1 });
  assert.equal(a.status, 'APPROVAL_REQUIRED');
  assert.notEqual(a.approval_bundle_sha256, b.approval_bundle_sha256);
  assert.equal(a.approval_bundle_sha256, a2.approval_bundle_sha256, '같은 파일의 다른 표기는 같은 지문');
});

test('C19 기술흡수 Stage 2 · 3 — 정본 자산 없으면 MISSING_PROVEN_METHOD_ANCHOR, 표본 < 100 · 파레토 미달은 REJECTED_WITH_REOPEN', () => {
  assert.equal(흡수.evaluateCandidate(cand({ proven_method_anchor: '' })).reason, 'MISSING_PROVEN_METHOD_ANCHOR');
  assert.equal(흡수.evaluateCandidate(cand({ tech_domain: 'video', proven_method_anchor: 'FSRS-6' })).reason, 'MISSING_PROVEN_METHOD_ANCHOR', '다른 도메인 자산은 안 된다');
  // GB13 — 부분 문자열이 아니라 항목 일치
  assert.equal(흡수.evaluateCandidate(cand({ tech_domain: 'learning', proven_method_anchor: 'FSRS-60' })).reason, 'MISSING_PROVEN_METHOD_ANCHOR');
  assert.equal(흡수.evaluateCandidate(cand({ tech_domain: 'learning', proven_method_anchor: 'FSRS-6 개조판' })).reason, 'MISSING_PROVEN_METHOD_ANCHOR');
  assert.equal(흡수.evaluateCandidate(cand({ tech_domain: 'learning', proven_method_anchor: 'FSRS-6' })).status, 'SANDBOX_BENCHMARKING');
  assert.equal(흡수.evaluateCandidate(cand({ tech_domain: 'learning', proven_method_anchor: ['FSRS-6', '자모 비트벡터'] })).status, 'SANDBOX_BENCHMARKING');
  const few = 흡수.evaluateCandidate(cand(), { bench: { sampleCount: 99, challenger: good6(0.95), champion: good6(0.9) } });
  assert.equal(few.status, 'REJECTED_WITH_REOPEN');
  assert.equal(few.reason, 'INSUFFICIENT_GOLDEN_SAMPLES');
  const worse = 흡수.evaluateCandidate(cand(), { bench: seal({ sampleCount: 100, challenger: good6(0.9), champion: good6(0.9) }), ...C1 });
  assert.equal(worse.status, 'REJECTED_WITH_REOPEN');
  assert.equal(worse.reason, 'SIX_AXIS_PARETO_GATE_FAILED');
  assert.ok(worse.reopen_trigger);
});

const ownerOk = (pending, secret = 'owner') => {
  const a = { approvedBy: 'owner', bundleSha256: pending.approval_bundle_sha256, candidateId: pending.assimilation_id, baselineChampionId: pending.previous_champion_ref };
  return { ...a, signature: 흡수.ownerAssimilationSignature(a, secret) };
};
test('C20 기술흡수 Stage 4 — 유료 · 성역 · 외부 전송은 APPROVAL_REQUIRED(지문), 그 밖은 CANARY_ASSIMILATED · 대기 중 챔피언이 바뀌면 reset_or_reject', () => {
  const bench = seal({ sampleCount: 120, challenger: good6(0.95), champion: good6(0.9) });
  for (const o of [{ requires_paid_contract: true }, { touches_sanctuary: true }, { sends_user_data_external: true }, { target_files: ['tools/오리진판.js'] }]) {
    const r = 흡수.evaluateCandidate(cand(o), { bench, currentChampionId: 'champ-1', ...C1 });
    assert.equal(r.status, 'APPROVAL_REQUIRED', JSON.stringify(o));
    assert.match(r.approval_bundle_sha256, /^[0-9a-f]{64}$/);
  }
  // GA1 — 현역 판본까지 확인된 champ-1/c1만 연다. 판본 누락 · champ-1/c2 교체는 차단
  const free = 흡수.evaluateCandidate(cand(), { bench, currentChampionId: 'champ-1', currentChampionVersion: 'c1' });
  assert.equal(free.status, 'CANARY_ASSIMILATED');
  assert.equal(흡수.evaluateCandidate(cand(), { bench, currentChampionId: 'champ-1' }).reason, 'BENCH_BINDING_MISMATCH', '현역 판본 누락');
  assert.equal(흡수.evaluateCandidate(cand(), { bench, currentChampionId: 'champ-1', currentChampionVersion: 'c2' }).reason, 'BENCH_BINDING_MISMATCH', 'champ-1/c2 교체');
  const pending = 흡수.evaluateCandidate(cand({ requires_paid_contract: true }), { bench, currentChampionId: 'champ-1', ...C1 });
  assert.equal(흡수.verifyPendingApproval(pending, { currentChampionId: 'champ-2' }).action, 'reset_or_reject');
  const vp = (o) => 흡수.verifyPendingApproval(pending, { currentChampionId: 'champ-1', ...C1, ...o });
  assert.equal(vp({}).action, 'wait_owner');
  assert.equal(vp({ approvedBundleSha256: 'c'.repeat(64) }).action, 'reject_signature');
  assert.equal(vp({ approvedBundleSha256: pending.approval_bundle_sha256 }).action, 'missing_owner_signature', 'GD1 — 지문만으로는 열리지 않는다');
  assert.equal(vp({ approvedBundleSha256: pending.approval_bundle_sha256, ownerApproval: ownerOk(pending), ownerSecret: 'owner' }).status, 'CANARY_ASSIMILATED');
  // GB8 — 챔피언 ID가 없으면 카나리를 열지 않는다. 명시적 INITIAL_BASELINE은 된다
  const noChamp = 흡수.stage4Route(cand({ baseline_champion_id: undefined }), bench, null, { currentChampionId: 'champ-1' });
  assert.deepEqual([noChamp.status, noChamp.reason], ['REJECTED_WITH_REOPEN', 'MISSING_BASELINE_CHAMPION']);
  assert.equal(흡수.evaluateCandidate(cand({ baseline_champion_id: undefined }), { bench, currentChampionId: 'champ-1' }).reason, 'BENCH_BINDING_MISMATCH');
  const ib = seal({ sampleCount: 120, challenger: good6(0.95), champion: good6(0.9) }, 'fa-1', 'INITIAL_BASELINE');
  const ic = cand({ baseline_champion_id: 'INITIAL_BASELINE' });
  assert.equal(흡수.evaluateCandidate(ic, { bench: ib, currentChampionId: 'champ-1', registeredChampions: [] }).reason, 'UNVERIFIED_BASELINE_CHAMPION', 'GB1 — 활성 챔피언이 있으면 최초 배치가 아니다');
  assert.equal(흡수.evaluateCandidate(ic, { bench: ib, currentChampionId: null }).reason, 'UNVERIFIED_BASELINE_CHAMPION');
  const init = 흡수.evaluateCandidate(ic, { bench: ib, currentChampionId: null, registeredChampions: [] });
  assert.deepEqual([init.status, init.previous_champion_ref], ['CANARY_ASSIMILATED', 'INITIAL_BASELINE']);
});

const obsOf = (n, errAt = []) => Array.from({ length: n }, (_, i) => ({ traceId: `t${i}`, ok: !errAt.includes(i), finalized: true }));
// GC5 — 고유 엔진 승격 관측은 원장 회차(cs)에 귀속돼야 한다
// GA16 — 승격은 회차 · 엔진 · 배치 셋 모두에 귀속된 관측만 센다
const PB = { canarySessionId: 'cs', engineId: 'SYNK-Taste-1', batchId: 'b1' };
// r3 GA11 — 승격에는 회차 · 엔진 · 배치에 묶인 독립 배정 기록(assignmentLedger)이 함께 간다(시험 배정기는 관측의 traceId를 배정한 것으로 기록한다)
const assignOf = (bind, obs) => ({ ...bind, traceIds: [...new Set((Array.isArray(obs) ? obs : []).map((o) => o && typeof o === 'object' ? o.traceId : null).filter((x) => typeof x === 'string'))] });
const promo = (st) => 증류.canaryPromotion({ ...PB, assignmentLedger: assignOf(PB, st.observations), ...st, observations: Array.isArray(st.observations) ? st.observations.map((o) => (o && typeof o === 'object' ? { ...PB, ...o } : o)) : st.observations });
// A1 · GA10 — 승격을 보는 관측에는 사건 순번을 적는다 · GA9 — 배정 목록은 확인된 회차에 묶인다 · GA5 — 후속 판정은 원장 레코드가 있어야 한다
const ord = (obs) => obs.map((o, i) => ({ ...o, seq: i }));
const ordOf = (n, errAt = []) => ord(obsOf(n, errAt));
const acOf = (r, o = {}) => ({ assimilation_id: r.assimilation_id ?? 'fa-1', canary_bundle_sha256: r.canary_bundle_sha256, canary_session_id: r.canary_session_id, canaryStartedAtMs: r.canaryStartedAtMs, status: 'CANARY_ASSIMILATED', previous_champion_ref: r.previous_champion_ref ?? 'champ-1', baseline_champion_version: r.baseline_champion_version ?? 'c1', ...(r.canary_seal ? { canary_seal: r.canary_seal } : {}), ...o });
const IDS = Array.from({ length: 1000 }, (_, i) => `t${i}`), REF = { previous_champion_ref: 'champ-1', canary_session_id: 'S', assignedTraceIdsBySession: { S: IDS } };

test('C21 기술흡수 카나리 — 드레인(비행 중 0) · N ≥ 100 · 오류율 ≤ 2.0%면 ACTIVE_ASSIMILATED', () => {
  const t0 = Date.parse('2026-12-10T00:00:00Z');
  assert.equal(흡수.canaryEvaluate({ ...REF, status: 'CANARY_ASSIMILATED', observations: ordOf(50), canaryStartedAtMs: t0 }, t0 + H).status, 'CANARY_ASSIMILATED');
  assert.equal(흡수.canaryEvaluate({ ...REF, status: 'CANARY_ASSIMILATED', observations: ordOf(100, [60, 90]), canaryStartedAtMs: t0 }, t0 + H).status, 'CANARY_DRAINING');
  assert.equal(흡수.canaryEvaluate({ ...REF, status: 'CANARY_DRAINING', observations: ordOf(100, [60, 90]), inFlightCount: 2, canaryStartedAtMs: t0 }, t0 + H).status, 'CANARY_DRAINING');
  const ok = 흡수.canaryEvaluate({ ...REF, status: 'CANARY_DRAINING', observations: ordOf(100, [60, 90]), inFlightCount: 0, canaryStartedAtMs: t0 }, t0 + H);
  assert.equal(ok.status, 'ACTIVE_ASSIMILATED');
  const unfinal = [...ordOf(99), { ok: true, finalized: false }];
  assert.equal(흡수.canaryEvaluate({ ...REF, status: 'CANARY_DRAINING', observations: unfinal, inFlightCount: 0, canaryStartedAtMs: t0 }, t0 + H).reason, 'INSUFFICIENT_FRONTIER_CANARY_OBSERVATIONS', '미확정 관측은 세지 않는다');
  // GB9 — 비행 중 건수가 정수 0으로 확인되지 않으면(빠짐 · null · '0') 드레인 완료가 아니다
  for (const inFlightCount of [undefined, null, '0', 0.5]) {
    assert.equal(흡수.canaryEvaluate({ ...REF, status: 'CANARY_DRAINING', observations: ordOf(100), inFlightCount, canaryStartedAtMs: t0 }, t0 + H).status, 'CANARY_DRAINING', String(inFlightCount));
  }
  // GB9 — 결과 불리언이 없는 확정 표식은 세지 않는다
  const noResult = Array.from({ length: 100 }, () => ({ finalized: true }));
  assert.equal(흡수.canaryEvaluate({ ...REF, status: 'CANARY_DRAINING', observations: noResult, inFlightCount: 0 }, t0 + H).total, 0);
  assert.equal(흡수.canaryEvaluate({ ...REF, status: 'CANARY_DRAINING', observations: ordOf(100).map((o) => ({ traceId: o.traceId, seq: o.seq, finalized: true, isError: !o.ok })), inFlightCount: 0, canaryStartedAtMs: t0 }, t0 + H).status, 'ACTIVE_ASSIMILATED', 'isError 불리언도 결과로 센다');
  // GB4 — 외부 카나리 입력의 status · previous_champion_ref가 관문 결정을 덮지 못한다
  const bench = seal({ sampleCount: 120, challenger: good6(0.95), champion: good6(0.9) });
  // GA46 — 카나리 결과는 이번 회차 시작 시각(여기서는 now = t0 + H에 연 회차)에도 묶인다
  const bundle = 흡수.evaluateCandidate(cand(), { bench, currentChampionId: 'champ-1', ...C1 }).canary_bundle_sha256;
  const bind = { assimilation_id: 'fa-1', canaryStartedAtMs: t0 + H, canary_bundle_sha256: bundle, canary_session_id: 흡수.canarySessionIdOf('fa-1', t0 + H, bundle) };
  // GD7 · GD9 — 검증되지 않은 챔피언 ID · 다른 후보에 묶인 카나리 결과는 받지 않는다
  assert.equal(흡수.evaluateCandidate(cand(), { bench, currentChampionId: 'champ-9', ...C1 }).reason, 'UNVERIFIED_BASELINE_CHAMPION');
  assert.equal(흡수.evaluateCandidate(cand(), { bench, currentChampionId: 'champ-1', ...C1, canary: { ...bind, assimilation_id: 'fa-A', observations: ordOf(100), inFlightCount: 0 }, activeCanary: acOf(bind), now: t0 + H }).reason, 'CANARY_BINDING_MISMATCH');
  const forged = 흡수.evaluateCandidate(cand(), { bench, currentChampionId: 'champ-1', ...C1, canary: { ...bind, status: 'ACTIVE_ASSIMILATED', observations: [], previous_champion_ref: 'evil' }, activeCanary: acOf(bind), now: t0 + H });
  assert.equal(forged.status, 'CANARY_ASSIMILATED');
  assert.equal(forged.previous_champion_ref, 'champ-1');
  const rolled = 흡수.evaluateCandidate(cand(), { bench, currentChampionId: 'champ-1', ...C1, canary: { ...bind, observations: ordOf(5, [0, 1, 2, 3, 4]), previous_champion_ref: 'evil' }, activeCanary: acOf(bind), now: t0 + H });
  assert.deepEqual([rolled.status, rolled.restore], ['ROLLED_BACK', 'champ-1']);
  assert.equal(흡수.canaryEvaluate({ ...REF, status: 'ACTIVE_ASSIMILATED', observations: [] }, t0).status, 'CANARY_STATE_INVALID');
});

test('C22 기술흡수 카나리 롤백 — 연속 실패 5 · N ≥ 20 오류 5% · 72시간 고착 2% 초과면 직전 챔피언으로 ROLLED_BACK', () => {
  const t0 = Date.parse('2026-12-10T00:00:00Z');
  const s = (observations, extra = {}) => 흡수.canaryEvaluate({ ...REF, status: 'CANARY_ASSIMILATED', observations, canaryStartedAtMs: t0, ...extra }, extra.now || t0 + H);
  const five = s(ordOf(10, [5, 6, 7, 8, 9]));
  assert.equal(five.status, 'ROLLED_BACK');
  assert.equal(five.restore, 'champ-1');
  assert.equal(s(ordOf(20, [0])).status, 'ROLLED_BACK', '1/20 = 5.0%');
  assert.equal(s(ordOf(19, [0])).status, 'CANARY_ASSIMILATED', 'N < 20이면 이른 판정 안 함');
  assert.equal(s(ordOf(80, [0, 10, 20, 30])).status, 'ROLLED_BACK', '4/80 = 5.0% — 이른 판정 경계 포함');
  assert.equal(s(ordOf(80, [40, 60, 79])).status, 'CANARY_ASSIMILATED', '어느 시점에도 5% · 연속 5에 닿지 않은 3/80은 지켜본다');
  const stuck = s(ordOf(50, [48, 49]), { now: t0 + 72 * H });
  assert.equal(stuck.status, 'ROLLED_BACK', '72시간에 4% > 2% 고착');
  assert.match(stuck.reason, /72시간/);
  assert.equal(s(obsOf(50, [49]).map((o, i) => ({ ...o, observedAtMs: t0 + H + i })), { now: t0 + 72 * H }).status, 'CANARY_ASSIMILATED', '72시간에 2.0%는 고착이 아니다');
  // GB10 — 배치를 순서대로 훑는다: 처음 5건 연속 실패 뒤 295건 성공해도 희석되지 않는다
  const early = s(ordOf(300, [0, 1, 2, 3, 4]));
  assert.equal(early.status, 'ROLLED_BACK');
  assert.match(early.reason, /연속 실패 5/);
  assert.equal(s(ordOf(300, [0, 1, 2, 3, 4]), { status: 'CANARY_DRAINING', inFlightCount: 0 }).status, 'ROLLED_BACK', '드레인 단계에서도 앞선 회귀로 승격하지 않는다');
  // N = 20 시점 오류율 10%(2/20) 뒤 성공으로 전체 1%가 돼도 롤백
  assert.equal(s(ordOf(200, [3, 15]), { status: 'CANARY_DRAINING', inFlightCount: 0 }).status, 'ROLLED_BACK');
  assert.deepEqual(흡수.scanRollbackTrip(obsOf(300, [0, 1, 2, 3, 4])).at, 5);
  assert.equal(흡수.scanRollbackTrip(obsOf(300, [100, 200])), null);
});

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
  // GD10 — 100건 뒤 어느 시점에서든 2.0% 초과면 끝 희석과 무관하게 롤백
  assert.ok(흡수.scanRollbackTrip(obsOf(300, [97, 98, 99])));
  // GD11 — 시작 시각이 없으면 승격하지 않는다
  assert.equal(흡수.canaryEvaluate({ ...REF, status: 'CANARY_DRAINING', observations: obsOf(100), inFlightCount: 0 }, Date.now()).reason, 'MISSING_CANARY_STARTED_AT');
});

test('D2 Part B P1 회귀 — 자율엔진 카멜 원문 칸 · D14 성역 전달 · 점수 맵 지문 · 원장 버킷 · 잠금 회수 · git 실패, 이해도검문 GF', async () => {
  // GE19
  assert.equal(자율.sanitizeMetrics({ internal_ops_metrics: [{ memberId: 'm' }, { sessionId: 's' }, { rawText: 't' }, { phoneNumber: 'p' }, { task_signature: 'ok' }] }).internal.length, 1);
  // GE20
  const d14 = 자율.planD14Followup({ reactions: [{ cardId: 'c', verdict: '수정', deployedAtMs: 1, touchesSanctuary: true, targetFiles: ['tools/오리진판.js'] }], now: 30 * 24 * H, day: 'd' });
  assert.deepEqual([d14[0].touchesSanctuary, d14[0].targetFiles], [true, ['tools/오리진판.js']]);
  // GE21 — key만 같은 점수 맵은 인정하지 않는다
  const card = { cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: '카드', size: '작음', key: 'k1', targetFiles: ['tools/수요스캔/릴스.js'] };
  const miss = await 자율.runAutonomyCycle({ env: {}, now: Date.parse('2026-12-10T01:00:00Z'), store: 자율.createMemoryStore(), cards: [card], comprehension: { k1: 1 } });
  assert.equal(miss.decisions[0].status, 'COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD');
  const hit = await 자율.runAutonomyCycle({ env: {}, now: Date.parse('2026-12-10T01:00:00Z'), store: 자율.createMemoryStore(), cards: [card], comprehension: { k1: { score: 1, specSha256: 자율.cardSpecSha256(card) } } });
  assert.equal(hit.decisions[0].status, 'ADMITTED');
  const dir = tmp('자율P1-');
  try {
    // GE22
    const f = path.join(dir, 'l.json');
    fs.writeFileSync(f, JSON.stringify({ days: { '2026-12-10': [] } }));
    assert.throws(() => 자율.createFileStore(f).count('2026-12-10', 'build'), (e) => e.code === 'CORRUPT_AUTONOMY_LEDGER');
    fs.writeFileSync(f, JSON.stringify({ days: { '2026-12-10': { build: [1] } } }));
    assert.throws(() => 자율.createFileStore(f).count('2026-12-10', 'build'), (e) => e.code === 'CORRUPT_AUTONOMY_LEDGER');
    // GE23 — 새 잠금은 회수하지 않고, 낡은 잠금은 격리해 지운다
    const lock = path.join(dir, 'x.lock');
    fs.writeFileSync(lock, String(Date.now()));
    assert.equal(자율.reclaimStaleLock(lock, 60_000), false);
    fs.writeFileSync(lock, String(Date.now() - 120_000));
    assert.equal(자율.reclaimStaleLock(lock, 60_000), true);
    assert.deepEqual(fs.readdirSync(dir).filter((n) => n.startsWith('x.lock')), []);
    // GE24 — git 저장소 안인데 공용 .git을 못 찾으면 홈 원장으로 빠지지 않는다
    const fake = path.join(dir, 'repo');
    fs.mkdirSync(fake);
    fs.writeFileSync(path.join(fake, '.git'), 'not a gitdir\n');
    assert.throws(() => 자율.ledgerPath(fake, {}), (e) => e.code === 'AUTONOMY_LEDGER_GIT_UNAVAILABLE');
  } finally { rm(dir); }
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

// ── Part B 회귀: 증류팩 · 기술흡수관문 ──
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

test('E2 기술흡수 GA22 · GA23 · GA47 · GA44 · GA45 · GA46 · GA43 · GA48', async () => {
  const t0 = Date.parse('2026-12-10T00:00:00Z');
  // GA22
  for (const tf of [[' '], [''], ['.'], ['tools/a.js', ' ']]) assert.equal(흡수.stage1Radar(cand({ target_files: tf })).reason, 'INVALID_TARGET_FILES_SCHEMA', JSON.stringify(tf));
  assert.equal(흡수.stage1Radar(cand({ target_files: ['tools/a.js'] })).status, 'SANDBOX_BENCHMARKING');
  // GA23
  for (const st of [null, undefined, [], 'x']) assert.deepEqual([흡수.canaryEvaluate(st).status, 흡수.canaryEvaluate(st).total], ['CANARY_STATE_INVALID', 0]);
  const bench = seal({ sampleCount: 120, challenger: good6(0.95), champion: good6(0.9) });
  const pending = 흡수.evaluateCandidate(cand({ requires_paid_contract: true }), { bench, currentChampionId: 'champ-1', ...C1 });
  const go = 흡수.verifyPendingApproval(pending, { currentChampionId: 'champ-1', ...C1, approvedBundleSha256: pending.approval_bundle_sha256, ownerApproval: ownerOk(pending), ownerSecret: 'owner', now: t0 });
  assert.equal(go.status, 'CANARY_ASSIMILATED');
  assert.equal(go.canaryStartedAtMs, t0);
  assert.match(go.canary_session_id, /^[0-9a-f]{64}$/);
  // GA47 — 시작 시각 누락 · 비숫자 · 0 · 미래
  for (const status of ['CANARY_ASSIMILATED', 'CANARY_DRAINING']) {
    assert.equal(흡수.canaryEvaluate({ ...REF, status, observations: obsOf(10) }, t0).reason, 'MISSING_CANARY_STARTED_AT');
    for (const s of ['2026-12-01T00:00:00Z', 0, -1, NaN, t0 + 1]) {
      const r = 흡수.canaryEvaluate({ ...REF, status, observations: obsOf(10), inFlightCount: 0, canaryStartedAtMs: s }, t0);
      assert.deepEqual([r.status, r.reason], ['CANARY_STATE_INVALID', 'INVALID_CANARY_STARTED_AT'], `${status} ${s}`);
    }
  }
  // GA43 · GA48 — 결과 칸 잘못 · 같은 traceId 상충이면 즉시 롤백
  const ev = (observations) => 흡수.canaryEvaluate({ ...REF, status: 'CANARY_DRAINING', observations, inFlightCount: 0, canaryStartedAtMs: t0 }, t0 + H);
  assert.equal(ev(ord(obsOf(100))).status, 'ACTIVE_ASSIMILATED');
  const mal = ev([...ord(obsOf(100)), { traceId: 'x', finalized: true, ok: '' }]);
  assert.deepEqual([mal.status, mal.malformedCount], ['ROLLED_BACK', 1]);
  assert.equal(ev([...ord(obsOf(100)), { traceId: 'y', finalized: true, ok: true, is_error: true }]).status, 'ROLLED_BACK');
  const conf = ev([...ord(obsOf(100)), { traceId: 't5', finalized: true, ok: false, seq: 100 }]);
  assert.deepEqual([conf.status, conf.reason, conf.errors], ['ROLLED_BACK', '동일 traceId 관측 결과 상충', 1]);
  // GA44 — 키 파일이 있으면 환경변수보다 우선, CLI 경로는 환경변수를 받지 않는다
  const kd = tmp('소유자키-');
  const prev = process.env.SYNK_OWNER_APPROVAL_SECRET;
  try {
    const kf = path.join(kd, 'k.txt');
    fs.writeFileSync(kf, 'file-secret\n');
    process.env.SYNK_OWNER_APPROVAL_SECRET = 'env-secret';
    assert.equal(흡수.ownerApprovalSecret(null, { keyFile: kf }), 'file-secret');
    assert.equal(흡수.ownerApprovalSecret('inject', { keyFile: kf }), 'inject');
    assert.equal(흡수.ownerApprovalSecret(null, { keyFile: path.join(kd, '없음.txt'), allowEnv: false }), null);
    assert.equal(흡수.ownerApprovalSecret(null, { keyFile: path.join(kd, '없음.txt') }), 'env-secret');
    // CLI: 환경변수로 서명한 자기 승인은 통과하지 못한다(키 파일이 이 컴퓨터에 없을 때만 결정적으로 볼 수 있다)
    if (!fs.existsSync(흡수.OWNER_KEY_FILE())) {
      const paid = cand({ requires_paid_benchmark: true, benchmark_cost_cap_usd: 30, target_files: ['tools/a.js'] });
      const fp = 흡수.benchmarkApprovalFingerprint(paid);
      const rec = { kind: 'paid_benchmark_preapproval', assimilation_id: 'fa-1', benchmark_cost_cap_usd: 30, target_files: ['tools/a.js'], approved_by: 'me', approval_fingerprint: fp, owner_signature: 흡수.ownerApprovalSignature(fp, 'me', 'env-secret') };
      const cf = path.join(kd, 'c.json'); const af = path.join(kd, 'a.json');
      fs.writeFileSync(cf, JSON.stringify(paid)); fs.writeFileSync(af, JSON.stringify(rec));
      const out = [];
      assert.equal(await 흡수.main([cf, '--승인기록', af, '--최초배치', '--json'], { log: (x) => out.push(x) }), 3);
      assert.equal(JSON.parse(out[0]).status, 'BENCHMARK_APPROVAL_REQUIRED');
      out.length = 0;
      assert.equal(await 흡수.main([cf, '--승인기록', af, '--최초배치', '--json'], { log: (x) => out.push(x), ownerSecret: 'env-secret' }), 0, '시험용 주입은 된다');
    }
  } finally { if (prev === undefined) delete process.env.SYNK_OWNER_APPROVAL_SECRET; else process.env.SYNK_OWNER_APPROVAL_SECRET = prev; rm(kd); }
  // GA45 — 레지스트리에 없는 챔피언은 같은 오타를 두 번 적어도 막힌다
  assert.equal(흡수.evaluateCandidate(cand({ baseline_champion_id: 'champ-typo' }), { bench: seal(bench, 'fa-1', 'champ-typo'), currentChampionId: 'champ-typo', ...C1, registeredChampions: ['champ-1'] }).reason, 'UNVERIFIED_BASELINE_CHAMPION');
  assert.equal(흡수.evaluateCandidate(cand(), { bench, currentChampionId: 'champ-1', ...C1, registeredChampions: new Set(['champ-1']) }).status, 'CANARY_ASSIMILATED');
  assert.equal(흡수.evaluateCandidate(cand({ baseline_champion_id: 'INITIAL_BASELINE' }), { bench: seal(bench, 'fa-1', 'INITIAL_BASELINE'), registeredChampions: [] }).status, 'CANARY_ASSIMILATED');
  const cd = tmp('챔피언원장-');
  try {
    const cf = path.join(cd, 'c.json');
    fs.writeFileSync(cf, JSON.stringify({ candidate: cand({ baseline_champion_id: 'champ-typo' }), bench: seal(bench, 'fa-1', 'champ-typo') }));
    const missing = path.join(cd, '없는원장.json');
    const out = [];
    assert.equal(await 흡수.main([cf, '--챔피언', 'champ-typo', '--챔피언원장', missing, '--json'], { log: (x) => out.push(x) }), 3);
    assert.equal(JSON.parse(out.pop()).reason, 'UNVERIFIED_BASELINE_CHAMPION', '원장이 없으면 차단');
    const led = path.join(cd, 'ledger.json');
    fs.writeFileSync(led, JSON.stringify({ active: 'champ-1', active_version: 'c1', champions: ['champ-0', 'champ-1'] }));
    assert.equal(await 흡수.main([cf, '--챔피언', 'champ-typo', '--챔피언원장', led, '--json'], { log: (x) => out.push(x) }), 3);
    assert.equal(JSON.parse(out.pop()).reason, 'UNVERIFIED_BASELINE_CHAMPION');
    fs.writeFileSync(cf, JSON.stringify({ candidate: cand(), bench }));
    assert.equal(await 흡수.main([cf, '--챔피언원장', led, '--카나리원장', path.join(cd, 'ac.json'), '--json'], { log: (x) => out.push(x) }), 0);
    assert.equal(JSON.parse(out.pop()).status, 'CANARY_ASSIMILATED');
  } finally { rm(cd); }
  // GA46 — 같은 후보 · 벤치로 다시 연 카나리에 과거 회차 드레인 기록을 재사용하지 못한다
  const first = 흡수.evaluateCandidate(cand(), { bench, currentChampionId: 'champ-1', ...C1, now: t0 });
  assert.match(first.canary_session_id, /^[0-9a-f]{64}$/);
  const oldDrain = { assimilation_id: 'fa-1', canary_bundle_sha256: first.canary_bundle_sha256, canary_session_id: first.canary_session_id, canaryStartedAtMs: t0, status: 'CANARY_DRAINING', observations: ord(obsOf(100)).map((o) => ({ ...o, canarySessionId: first.canary_session_id })), inFlightCount: 0 };
  const firstAc = acOf(first), newAc = acOf(first, { canary_session_id: 흡수.canarySessionIdOf('fa-1', t0 + 4 * H, first.canary_bundle_sha256), canaryStartedAtMs: t0 + 4 * H });
  assert.equal(흡수.evaluateCandidate(cand(), { bench, currentChampionId: 'champ-1', ...C1, now: t0 + H, activeCanary: { ...firstAc, status: 'CANARY_DRAINING' }, canary: oldDrain }).status, 'ACTIVE_ASSIMILATED', '같은 회차면 승격');
  const reopened = 흡수.evaluateCandidate(cand(), { bench, currentChampionId: 'champ-1', ...C1, now: t0 + 5 * H, activeCanary: newAc, canary: oldDrain });
  assert.equal(reopened.reason, 'CANARY_BINDING_MISMATCH');
  assert.equal(흡수.evaluateCandidate(cand(), { bench, currentChampionId: 'champ-1', ...C1, now: t0 + 5 * H, activeCanary: newAc, canary: { ...oldDrain, canaryStartedAtMs: undefined } }).reason, 'CANARY_BINDING_MISMATCH');
  assert.equal(흡수.evaluateCandidate(cand(), { bench, currentChampionId: 'champ-1', ...C1, now: t0 + H, activeCanary: firstAc, canary: { ...oldDrain, canary_session_id: undefined, canaryStartedAtMs: undefined } }).reason, 'CANARY_BINDING_MISMATCH', '회차 표식이 없는 드레인 기록');
  const early = oldDrain.observations.map((o, i) => ({ ...o, observedAtMs: i === 0 ? t0 - 1 : t0 + 1 }));
  assert.equal(흡수.evaluateCandidate(cand(), { bench, currentChampionId: 'champ-1', ...C1, now: t0 + H, activeCanary: firstAc, canary: { ...oldDrain, observations: early } }).reason, 'CANARY_BINDING_MISMATCH', '회차 시작 전 관측');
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

// ── Part B 회귀: 오리진자율엔진 · 카본조사 · 단순편성 · 클로드예약 ──
{
// Part B 회귀(임시) — GA8 · GA10 · GA16 · GA49 · GA67~GA71 · GA74

const 자율 = await imp('tools/오리진자율엔진.mjs');
const l0 = await imp('tools/단순편성실행.mjs');
const 예약 = require(path.join(ROOT, 'tools', '클로드예약', '실행.js'));
const 카 = require(path.join(ROOT, 'tools', '수요스캔', '카본조사.js'));
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const rm = (d) => fs.rmSync(d, { recursive: true, force: true });
const H = 3600_000;

test('[GA16 · GA70] 잠금 회수 — 읽기 실패 · 막 만든 빈 잠금은 기다리고, 회수 가드가 있으면 남의 잠금을 지우지 않으며, 내 토큰일 때만 푼다', () => {
  const dir = tmp('ga16-');
  try {
    // 읽을 수 없는 잠금(폴더 — EISDIR/EPERM)은 곧바로 재시도(true)하지 않는다
    const asDir = path.join(dir, 'd.lock');
    fs.mkdirSync(asDir);
    assert.equal(자율.reclaimStaleLock(asDir, 60_000), false);
    // 사라진 잠금은 재시도
    assert.equal(자율.reclaimStaleLock(path.join(dir, 'none.lock'), 60_000), true);
    // 막 만든 빈 잠금은 기다린다 · 오래된 빈 잠금은 mtime으로 회수
    const empty = path.join(dir, 'e.lock');
    fs.writeFileSync(empty, '');
    assert.equal(자율.reclaimStaleLock(empty, 60_000), false);
    const old = (Date.now() - 120_000) / 1000;
    fs.utimesSync(empty, old, old);
    assert.equal(자율.reclaimStaleLock(empty, 60_000), true);
    assert.equal(fs.existsSync(empty), false);
    // 회수 가드가 이미 있으면(다른 회수자) 낡은 잠금이라도 손대지 않는다
    const lock = path.join(dir, 'x.lock');
    fs.writeFileSync(lock, `${Date.now() - 120_000}\nother-token`);
    fs.mkdirSync(`${lock}.reap.d`);
    assert.equal(자율.reclaimStaleLock(lock, 60_000), false);
    assert.equal(fs.existsSync(lock), true);
    fs.rmSync(`${lock}.reap.d`, { recursive: true });
    assert.equal(자율.reclaimStaleLock(lock, 60_000), true);
    assert.deepEqual(fs.readdirSync(dir).filter((n) => n.startsWith('x.lock')), [], '.reap 흔적도 남지 않는다');
    // 잠금 대기 — 읽을 수 없는 잠금이면 무한 루프 없이 시간 초과
    const f = path.join(dir, 'busy.json');
    fs.mkdirSync(`${f}.lock`);
    const t0 = Date.now();
    assert.throws(() => 자율.createFileStore(f, { lockWaitMs: 150 }).reserve('2026-12-10', 'build', 5, 'k'), (e) => e.code === 'AUTONOMY_LEDGER_LOCK_BUSY' || e.code === 'EISDIR' || e.code === 'EPERM');
    assert.ok(Date.now() - t0 < 5000);
    // 보유 중 잠금이 남의 것으로 바뀌면 쓰지 않고(LOCK_LOST) 남의 잠금도 지우지 않는다
    const g = path.join(dir, 'g.json');
    const st = 자율.createFileStore(g);
    assert.throws(() => st.reserve(() => { fs.writeFileSync(`${g}.lock`, `${Date.now()}\nforeign`); return '2026-12-10'; }, 'build', 5, 'k'), (e) => e.code === 'AUTONOMY_LEDGER_LOCK_LOST');
    assert.equal(fs.readFileSync(`${g}.lock`, 'utf8').split('\n')[1], 'foreign');
    assert.equal(fs.existsSync(g), false, '원장에 쓰지 않았다');
    fs.rmSync(`${g}.lock`);
    const ok = st.reserve('2026-12-10', 'build', 5, 'k');
    assert.deepEqual([ok.ok, ok.day], [true, '2026-12-10']);
    assert.equal(fs.existsSync(`${g}.lock`), false);
    // 카본조사 장부잠금도 같은 규칙 — 남의 토큰으로 바뀐 잠금은 풀지 않는다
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

test('[GA71 · GA10] 잠금 대기 중 자정이 넘으면 잠금 안에서 정한 날짜에 적고, 반환 day · caps도 그 날짜로 맞춘다', async () => {
  const late = Date.parse('2026-12-10T14:59:59Z'); // KST 12-10 23:59:59
  const early = Date.parse('2026-12-10T15:00:05Z'); // KST 12-11 00:00:05
  let t = late;
  const store = 자율.createMemoryStore();
  const card = { cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: '작은 고침', size: '작음', key: 'k-mid', targetFiles: ['tools/수요스캔/릴스.js'] };
  const r = await 자율.runAutonomyCycle({ env: {}, now: () => t, store, cards: [card], comprehension: async () => { t = early; return 1; } });
  assert.equal(r.decisions[0].status, 'ADMITTED');
  assert.equal(store.count('2026-12-11', 'build'), 1);
  assert.equal(store.count('2026-12-10', 'build'), 0);
  assert.equal(r.day, '2026-12-11');
  assert.equal(r.caps.build.used, 1);
  // 메모리 · 파일 원장 모두 날짜 함수를 받는다
  assert.equal(자율.createMemoryStore().reserve(() => '2026-12-12', 'build', 5, 'a').day, '2026-12-12');
  const dir = tmp('ga71-');
  try {
    const st = 자율.createFileStore(path.join(dir, 'l.json'));
    const b = st.reserveMany(() => '2026-12-12', [{ kind: 'build', cap: 5, key: 'a' }]);
    assert.deepEqual([b.ok, b.day, st.count('2026-12-12', 'build')], [true, '2026-12-12', 1]);
  } finally { rm(dir); }
});

test('[GA67] 집계 행은 허용 칸 화이트리스트 밖의 칸이 하나라도 있으면 통째로 버린다', () => {
  const s = 자율.sanitizeMetrics({
    internal_ops_metrics: [
      { business_unit: 'SHIFT', task_signature: 'a', execution_layer: 'L1', sample_count: 30, escalated_count: 1, p95_latency_ms: 10 },
      { business_unit: 'SHIFT', task_signature: 'b', sample_count: 30, customerId: 'M123' },
      { business_unit: 'SHIFT', task_signature: 'c', uid: 'x' },
    ],
    member_k_anon_metrics: [
      { business_unit: 'LIFE', task_signature: 'm', distinct_user_count: 10, sample_count: 40 },
      { business_unit: 'LIFE', task_signature: 'n', distinct_user_count: 12, cohort: 'M123' },
    ],
  });
  assert.deepEqual(s.internal.map((x) => x.task_signature), ['a']);
  assert.deepEqual(s.member.map((x) => x.task_signature), ['m']);
  assert.deepEqual(s.dropped.map((x) => x.why), ['unknown_metric_field', 'unknown_metric_field', 'unknown_metric_field']);
  assert.doesNotMatch(JSON.stringify(s.dropped), /M123/);
});

test('[GA68] D14 반응에 범위가 없으면 원 카드에서 범위 · 위험 칸을 물려받고, 원 카드도 없으면 승인 대기로 보류한다', async () => {
  const now = 30 * 24 * H;
  const bare = 자율.planD14Followup({ reactions: [{ cardId: 'c1', verdict: '수정', deployedAtMs: 1 }], now, day: 'd' });
  assert.equal(bare[0].unverifiedScope, true);
  assert.match(자율.charterReasons(bare[0]).join(), /원 카드 범위 미확인/);
  const r = await 자율.runAutonomyCycle({ env: {}, now: Date.parse('2026-12-10T01:00:00Z'), store: 자율.createMemoryStore(), reactions: [{ cardId: 'c1', verdict: '수정', deployedAtMs: 1 }], comprehension: () => 1 });
  assert.deepEqual(r.decisions.map((d) => [d.action, d.status]), [['D14_FIX', 'APPROVAL_REQUIRED']]);
  // 원 카드(Map · 배열 · 객체)에서 물려받는다
  const orig = { cardId: 'c1', targetFiles: ['tools/오리진판.js'], touchesSanctuary: true, size: '중간' };
  for (const originalCards of [new Map([['c1', orig]]), [orig], { c1: orig }]) {
    const p = 자율.planD14Followup({ reactions: [{ cardId: 'c1', verdict: '수정', deployedAtMs: 1 }], originalCards, now, day: 'd' })[0];
    assert.deepEqual([p.unverifiedScope, p.targetFiles, p.touchesSanctuary, p.size], [undefined, ['tools/오리진판.js'], true, '중간']);
  }
  const viaCycle = await 자율.runAutonomyCycle({ env: {}, now: Date.parse('2026-12-10T01:00:00Z'), store: 자율.createMemoryStore(), reactions: [{ cardId: 'c1', verdict: '수정', deployedAtMs: 1 }], originalCards: [orig], comprehension: () => 1 });
  assert.equal(viaCycle.decisions[0].status, 'APPROVAL_REQUIRED');
  assert.match(viaCycle.decisions[0].approvalReasons.join(), /성역/);
  // 범위가 명시된 반응은 그대로(무인 경로)
  const safe = { cardId: 'c2', verdict: '수정', deployedAtMs: 1, targetFiles: ['tools/수요스캔/릴스.js'], touchesSanctuary: false };
  const cyc2 = (originalCards) => 자율.runAutonomyCycle({ env: {}, now: Date.parse('2026-12-10T01:00:00Z'), store: 자율.createMemoryStore(), reactions: [safe], originalCards, comprehension: () => 1 });
  assert.equal((await cyc2([{ cardId: 'c2', size: '작음', targetFiles: safe.targetFiles }])).decisions[0].status, 'ADMITTED');
  // GC1 · C2 — 원 카드가 없으면 반응에 범위가 적혀 있어도 승인 대기
  assert.equal((await cyc2(null)).decisions[0].status, 'APPROVAL_REQUIRED');
});

test('[GA69] 이해도 스펙 지문은 action · dept · size · signature · 검증 명령을 담는다', () => {
  const base = { cycle: 'DEPT_UPGRADE', key: 'k', title: 't', targetFiles: ['a.js'] };
  const h = 자율.cardSpecSha256(base);
  for (const extra of [{ action: 'D14_FIX' }, { dept: 'LIFE' }, { size: '중간' }, { signature: 's' }, { verificationCommands: ['node --test x'] }]) {
    assert.notEqual(자율.cardSpecSha256({ ...base, ...extra }), h, JSON.stringify(extra));
  }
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
const bench = seal({ sampleCount: 120, challenger: good6(0.95), champion: good6(0.9) });
const T0 = Date.parse('2026-12-10T00:00:00Z');
const ev = (c, o = {}) => 흡수.evaluateCandidate(c, { bench, currentChampionId: 'champ-1', ...C1, now: T0, ...o });

test('[GD1 · GD4 · GD12] 헌장 승인은 소유자 키로 서명한 기록만 열고, 승인된 카나리는 후속 관측까지 판정한다', async () => {
  const paid = cand({ requires_paid_contract: true });
  const pending = ev(paid);
  const ok = ownerOk(pending);
  const go = (o) => 흡수.verifyPendingApproval(pending, { currentChampionId: 'champ-1', ...C1, approvedBundleSha256: pending.approval_bundle_sha256, ownerSecret: 'owner', now: T0, ...o });
  assert.equal(go({}).action, 'missing_owner_signature');
  for (const bad of [{ ...ok, signature: ownerOk(pending, 'forged').signature }, { ...ok, approvedBy: 'me' }, { ...ok, candidateId: 'fa-2' }, { ...ok, baselineChampionId: 'champ-0' }, { ...ok, bundleSha256: 'c'.repeat(64) }]) {
    assert.deepEqual([go({ ownerApproval: bad }).status, go({ ownerApproval: bad }).action], ['APPROVAL_REQUIRED', 'reject_signature_mismatch']);
  }
  const open = ev(paid, { ownerApproval: ok, ownerSecret: 'owner' });
  assert.equal(open.status, 'CANARY_ASSIMILATED');
  const canary = { assimilation_id: 'fa-1', canary_bundle_sha256: open.canary_bundle_sha256, canary_session_id: open.canary_session_id, canaryStartedAtMs: T0 };
  const tag = (obs) => obs.map((o) => ({ ...o, canary_session_id: open.canary_session_id }));
  const later = (extra, o = {}) => ev(paid, { now: T0 + H, ownerApproval: ok, ownerSecret: 'owner', canary: { ...canary, ...extra }, activeCanary: acOf(open), ...o });
  assert.equal(later({ observations: tag(obsOf(5, [0, 1, 2, 3, 4])) }).status, 'ROLLED_BACK');
  assert.equal(later({ observations: tag(ordOf(100)), inFlightCount: 0 }, { activeCanary: acOf(open, { status: 'CANARY_DRAINING' }) }).status, 'ACTIVE_ASSIMILATED');
  assert.equal(later({ observations: tag(ordOf(5, [0, 1, 2, 3, 4])) }, { ownerApproval: null }).status, 'ROLLED_BACK', 'C1 — 승인을 다시 내지 않아도 열린 회차의 롤백은 바로 판정한다');
  // GD4 — 호출자가 바꾼 홈 환경변수에 흔들리지 않는다
  const before = 흡수.OWNER_KEY_FILE();
  const saved = { USERPROFILE: process.env.USERPROFILE, HOME: process.env.HOME };
  try { process.env.USERPROFILE = process.env.HOME = os.tmpdir(); assert.equal(흡수.OWNER_KEY_FILE(), before); } finally { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});

test('[GB1 · B1 · D1 · GD5 · GD6 · GD7] INITIAL_BASELINE은 챔피언이 한 번도 없던 때만 · 퇴역 챔피언 부활 차단 · 벤치 지문 필수', async () => {
  const init = cand({ baseline_champion_id: 'INITIAL_BASELINE' });
  const ib = seal(bench, 'fa-1', 'INITIAL_BASELINE');
  const first = (o) => ev(init, { bench: ib, currentChampionId: null, ...o });
  assert.equal(first({ registeredChampions: ['champ-0'] }).reason, 'UNVERIFIED_BASELINE_CHAMPION');
  assert.equal(first({}).reason, 'UNVERIFIED_BASELINE_CHAMPION', 'GA1 — 등록 0건 증빙 없음');
  const pend = ev({ ...init, requires_paid_contract: true }, { bench: ib, currentChampionId: null, registeredChampions: [] });
  const vp = (o) => 흡수.verifyPendingApproval(pend, { currentChampionId: null, approvedBundleSha256: pend.approval_bundle_sha256, ownerApproval: ownerOk(pend), ownerSecret: 'owner', ...o });
  assert.equal(vp({ registeredChampions: [] }).status, 'CANARY_ASSIMILATED');
  // B2 — 등록 0건 증빙 없음 · 등록 이력 있음 · 지금 챔피언 미상이면 열지 않는다
  for (const o of [{}, { registeredChampions: [{ id: 1 }] }, { registeredChampions: [], currentChampionId: undefined }]) assert.equal(vp(o).action, 'unverified_champion', JSON.stringify(o));
  assert.equal(vp({ registeredChampions: ['champ-0'] }).action, 'reset_or_reject');
  for (const sha of [undefined, 'b'.repeat(63), 'g'.repeat(64), 1]) assert.equal(ev(cand(), { bench: { ...bench, benchmarkSha256: sha } }).reason, 'MISSING_BENCHMARK_SHA256');
  const dir = tmp('원장2차-');
  try {
    const led = path.join(dir, 'l.json'); const cf = path.join(dir, 'c.json'); const out = [];
    const cli = async (c, ledger, ...more) => {
      fs.rmSync(led, { force: true });
      if (ledger !== null) fs.writeFileSync(led, typeof ledger === 'string' ? ledger : JSON.stringify(ledger));
      fs.writeFileSync(cf, JSON.stringify({ candidate: c, bench: c.baseline_champion_id === 'INITIAL_BASELINE' ? ib : bench }));
      await 흡수.main([cf, '--챔피언원장', led, '--카나리원장', path.join(dir, 'ac.json'), '--json', ...more], { log: (x) => out.push(x) });
      const r = JSON.parse(out.pop()); return r.reason || r.status;
    };
    assert.equal(await cli(init, { active: null, champions: [] }), 'CANARY_ASSIMILATED');
    for (const ledger of [null, '{깨짐', { slots: {} }, { champions: [{ 이름: 'x' }] }, { active: null, history: ['champ-0'] }, { active: 'champ-1' }]) assert.equal(await cli(init, ledger), 'UNVERIFIED_BASELINE_CHAMPION', JSON.stringify(ledger));
    assert.equal(await cli(cand(), { active: null, history: ['champ-1'] }, '--챔피언', 'champ-1'), 'UNVERIFIED_BASELINE_CHAMPION', 'GD6');
  } finally { rm(dir); }
});

test('[GD8 · GD9 · GD10 · GD11 · D2] 카나리 관측의 회차 바인딩 · 시작 시각 보존 · 개시와 동시 승격 차단 · ID 없는 실패 롤백', () => {
  const open = ev(cand());
  const tag = (obs, sid = open.canary_session_id) => obs.map((o) => ({ ...o, canarySessionId: sid }));
  const base = { assimilation_id: 'fa-1', canary_bundle_sha256: open.canary_bundle_sha256, canary_session_id: open.canary_session_id, canaryStartedAtMs: T0, status: 'CANARY_DRAINING', inFlightCount: 0 };
  const run = (extra, o = {}) => ev(cand(), { now: T0 + H, canary: { ...base, ...extra }, activeCanary: acOf(open, { status: 'CANARY_DRAINING' }), ...o });
  const good = run({ observations: tag(ordOf(100)) });
  assert.deepEqual([good.status, good.canaryStartedAtMs], ['ACTIVE_ASSIMILATED', T0]);
  assert.equal(run({ observations: tag(obsOf(100)).map((o) => ({ ...o, observedAtMs: T0 + 1 })) }).status, 'ACTIVE_ASSIMILATED');
  // GB6 — 회차 표식 없는 성공은 모수에 넣지 않는다
  assert.equal(run({ observations: obsOf(100).map((o) => ({ ...o, observedAtMs: T0 + 1 })) }).total, 0);
  assert.equal(run({ observations: obsOf(100) }).total, 0, '회차도 시각도 없는 관측은 세지 않는다');
  // r2 GA7 — 다른 회차 행이 섞인 보고는 (이 회차 행으로 롤백 조건에 닿지 않으면) 비종결 바인딩 거절
  assert.equal(run({ observations: [...tag(obsOf(100)), { traceId: 'old', finalized: true, ok: true, canarySessionId: 'old-session' }] }).reason, 'CANARY_BINDING_MISMATCH');
  for (const st of [undefined, 0, 'x', T0 + 2 * H]) assert.deepEqual([run({ canaryStartedAtMs: st }).status, run({ canaryStartedAtMs: st }).reason], ['CANARY_STATE_INVALID', 'MISSING_CANARY_STARTED_AT'], String(st));
  assert.equal(run({ canaryStartedAtMs: undefined, canary_started_at_ms: T0, observations: tag(ordOf(100)) }).status, 'ACTIVE_ASSIMILATED');
  assert.equal(run({ observations: tag(ordOf(100)) }, { now: T0, activeCanary: acOf(open) }).status, 'CANARY_DRAINING', '막 연 카나리에 드레인 표시만 끼워 넣어도 승격하지 않는다');
  assert.equal(흡수.canaryEvaluate({ ...REF, status: 'CANARY_DRAINING', observations: [...obsOf(100), { finalized: true, ok: false }], inFlightCount: 0, canaryStartedAtMs: T0 }, T0 + H).status, 'ROLLED_BACK');
});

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

test('[GE1 ~ GE6 · E1] D14 후속은 원 카드 위험을 OR · 합집합 · 큰 크기로 물려받고, 검문 함수는 동결 복제본만 본다', async () => {
  const now = T0; const at = now - 20 * 24 * H;
  const plan = (r, originalCards) => 자율.planD14Followup({ reactions: [{ cardId: 'A', verdict: '수정', deployedAtMs: at, ...r }], originalCards, now })[0];
  const orig = { id: 'A', size: '큼', newPaidContract: true, touchesSanctuary: true, targetFiles: ['tools/b.js'] };
  const p = plan({ targetFiles: ['tools/a.js'], touchesSanctuary: false, newPaidContract: false, size: '작음' }, [orig]);
  assert.deepEqual([p.touchesSanctuary, p.newPaidContract, p.size, p.targetFiles], [true, true, '큼', ['tools/a.js', 'tools/b.js']]);
  assert.equal(plan({}, [{ id: 'A' }]).unverifiedScope, true, '빈 원 카드는 범위 확인이 아니다');
  const cyc = (o) => 자율.runAutonomyCycle({ env: {}, now, store: 자율.createMemoryStore(), comprehension: () => 1, ...o });
  const ext = { cycle: 'D14_REACTION_FOLLOWUP', action: 'D14_FIX', cardId: 'A', title: '후속', size: '작음', deployedAtMs: at };
  assert.equal((await cyc({ cards: [ext] })).decisions[0].status, 'APPROVAL_REQUIRED');
  assert.match((await cyc({ cards: [{ ...ext, targetFiles: ['tools/수요스캔/릴스.js'] }], originalCards: [orig] })).decisions[0].approvalReasons.join(), /큼.*유료.*성역/);
  assert.notEqual(자율.cardSpecSha256({ ...ext, key: 'k' }), 자율.cardSpecSha256({ ...ext, key: 'k', cardId: 'B' }));
  const safe = { cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: 't', size: '작음', targetFiles: ['tools/수요스캔/릴스.js'] };
  await assert.rejects(cyc({ cards: [safe], comprehension: (c) => { c.targetFiles.push('tools/오리진판.js'); return 1; } }), TypeError);
});

test('[GE7 ~ GE9 · E2] 지표의 중첩 값 · 붙은 전화번호 · 국제 번호, 카드의 임의 칸 · 개인정보는 결정에 남지 않는다', async () => {
  const s = 자율.sanitizeMetrics({ internal_ops_metrics: ['sms_010-1234-5678', '+82 10-1234-5678', '821012345678', 'ok_20261210'].map((task_signature) => ({ task_signature })), member_k_anon_metrics: [{ distinct_user_count: 12, cohort_bucket: { customerId: 'C-17' } }, { distinct_user_count: 12, cohort_bucket: ['C-17'] }] });
  assert.deepEqual([s.internal.map((x) => x.task_signature), s.member.length], [['ok_20261210'], 0]);
  const card = { cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: '작은 고침', size: '작음', targetFiles: ['tools/수요스캔/릴스.js'] };
  const r = await 자율.runAutonomyCycle({ env: {}, now: T0, store: 자율.createMemoryStore(), comprehension: () => 1, cards: [{ ...card, member_id: 'M-9', message: '상담 원문' }, { ...card, title: '연락 010-1234-5678' }, { ...card, title: { 원문: 'x' } }] });
  assert.equal(r.decisions.length, 1);
  assert.doesNotMatch(JSON.stringify(r), /M-9|상담 원문|1234-5678/);
  assert.deepEqual(r.dropped.map((d) => d.why), ['invalid_card_field', 'pii_value']);
});

test('[GE10 ~ GE14] 원장 — 만료 임박 쓰기 거부 · 로그 먼저 확인 · 밀린 브리핑 우선 · D14 · 자정 중복 차단', async () => {
  const dir = tmp('자율2차-');
  try {
    const st = 자율.createFileStore(path.join(dir, 'l.json'), { staleMs: 60 });
    assert.throws(() => st.reserve(() => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 70); return 'd'; }, 'build', 5, 'k'), (e) => e.code === 'AUTONOMY_LEDGER_LOCK_LOST');
    // GE11 — 로그 폴더 자리에 파일이 있으면 슬롯을 쓰기 전에 멈춘다
    const repo = path.join(dir, 'r'); fs.mkdirSync(path.join(repo, '.tmp'), { recursive: true }); fs.writeFileSync(path.join(repo, '.tmp', '오리진'), 'x');
    const led = path.join(dir, 'main.json'); const inp = path.join(dir, 'in.json');
    fs.writeFileSync(inp, JSON.stringify({ cards: [{ cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: 'x', size: '큼' }] }));
    await assert.rejects(자율.main(['돌리기', '--입력', inp], { log: () => {}, env: { SYNK_ORIGIN_AUTONOMY_LEDGER: led }, now: T0, repo }));
    assert.equal(fs.existsSync(led), false);
  } finally { rm(dir); }
  const store = 자율.createMemoryStore();
  const cyc = (o) => 자율.runAutonomyCycle({ env: {}, store, comprehension: () => 1, ...o });
  const big = (n) => ({ cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: `큰 일 ${n}`, size: '큼' });
  const st = (r) => Object.fromEntries(r.decisions.map((d) => [d.title, d.status]));
  await cyc({ now: T0, cards: [1, 2, 3, 4].map(big) });
  const next = st(await cyc({ now: T0 + 24 * H, cards: [5, 6, 7, 1, 4].map(big) }));
  assert.deepEqual([next['큰 일 4'], next['큰 일 1'], next['큰 일 5'], next['큰 일 7']], ['APPROVAL_REQUIRED', 'DUPLICATE_REPLAY', 'APPROVAL_REQUIRED', 'APPROVAL_REQUIRED_DEFERRED']);
  // GE13 — D+14와 D+15에 이어 돌려도 같은 배포 후속은 한 번
  const reactions = (conversions) => [{ cardId: 'Z', deployedAt: new Date(T0 - 14 * 24 * H).toISOString(), verdict: '폐기', activeDays: 7, measuredDays: 14, visits: 100, conversions, targetFiles: ['tools/수요스캔/릴스.js'] }];
  const originalCards = [{ cardId: 'Z', size: '작음', targetFiles: ['tools/수요스캔/릴스.js'] }];
  const d14 = async (o) => (await cyc(o)).decisions.find((d) => d.cycle === 'D14_REACTION_FOLLOWUP').status;
  assert.equal(await d14({ now: T0, reactions: reactions(1), originalCards }), 'ADMITTED');
  assert.equal(await d14({ now: T0 + 24 * H, reactions: reactions(2), originalCards }), 'DUPLICATE_REPLAY');
  // GC8 — 새 카드가 없어도 이월된 발의가 빈 브리핑 슬롯에 먼저 올라간다
  assert.equal(st(await cyc({ now: T0 + 2 * 24 * H }))['큰 일 7'], 'APPROVAL_REQUIRED');
  // GE14 — 12-10에 발의해 12-11에 예약한 일을 12-11에 다시 발의해도 중복
  let t = Date.parse('2026-12-10T14:59:59Z');
  const mid = 자율.createMemoryStore();
  const metrics = (p95) => ({ internal_ops_metrics: [{ business_unit: 'SHIFT', task_signature: 'slow', sample_count: 30, escalated_count: 0, p95_latency_ms: p95 }] });
  const a = await 자율.runAutonomyCycle({ env: {}, now: () => t, store: mid, metrics: metrics(5000), comprehension: async () => { t = Date.parse('2026-12-10T15:00:05Z'); return 1; } });
  const b = await 자율.runAutonomyCycle({ env: {}, now: t + H, store: mid, metrics: metrics(5100), comprehension: () => 1 });
  assert.deepEqual([a.decisions[0].status, b.decisions[0].status], ['ADMITTED', 'DUPLICATE_REPLAY']);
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
test('[GB1 ~ GB10 · GB18 · B1 ~ B4] 기술흡수 — 정션 성역 · 원장 현역 · 벤치 바인딩 · 회차 필수 · 시각 정렬 · 72시간 경계', async () => {
  const T0 = Date.parse('2026-12-10T00:00:00Z');
  const bench = seal({ sampleCount: 120, challenger: good6(0.95), champion: good6(0.9) });
  const ev = (c, o = {}) => 흡수.evaluateCandidate(c, { bench, currentChampionId: 'champ-1', ...C1, now: T0, ...o });
  const dir = tmp('b2흡수-');
  try {
    // GB1 — 호출자 저장소의 정션 별칭도 성역
    fs.mkdirSync(path.join(dir, 'docs', '오리진'), { recursive: true }); fs.writeFileSync(path.join(dir, 'docs', '오리진', '본질.md'), 'x');
    fs.mkdirSync(path.join(dir, 'work')); fs.symlinkSync(path.join(dir, 'docs', '오리진'), path.join(dir, 'work', 'alias'), 'junction');
    assert.equal(흡수.targetTouchesSanctuary('work/alias/본질.md', dir), true);
    assert.equal(흡수.targetTouchesSanctuary('src/a.js', dir), false);
    assert.equal(ev(cand({ target_files: ['work/alias/본질.md'] }), { repoRoot: dir }).status, 'APPROVAL_REQUIRED');
    // GB2 · B1 — 배열 원장은 마지막이 현역, --챔피언이 현역과 다르면 차단, 원장이 없으면 --최초배치만
    const led = path.join(dir, 'l.json'); const cf = path.join(dir, 'c.json'); const out = [];
    fs.writeFileSync(led, JSON.stringify([{ id: 'champ-0', version: 'c0' }, { id: 'champ-1', version: 'c1' }]));
    assert.equal(흡수.loadRegisteredChampions(led).active, 'champ-1');
    fs.writeFileSync(cf, JSON.stringify({ candidate: cand(), bench }));
    const ac = ['--카나리원장', path.join(dir, 'ac.json')];
    assert.equal(await 흡수.main([cf, '--챔피언원장', led, ...ac, '--json'], { log: (x) => out.push(x), now: T0 }), 0);
    assert.equal(await 흡수.main([cf, '--챔피언원장', led, '--챔피언', 'champ-0', '--json'], { log: (x) => out.push(x), now: T0 }), 3);
    assert.equal(JSON.parse(out.pop()).reason, 'UNVERIFIED_BASELINE_CHAMPION');
    fs.writeFileSync(cf, JSON.stringify({ candidate: cand({ baseline_champion_id: 'INITIAL_BASELINE' }), bench: seal(bench, 'fa-1', 'INITIAL_BASELINE') }));
    const none = path.join(dir, '없음.json');
    for (const more of [[], ['--최초배치']]) assert.equal(await 흡수.main([cf, '--챔피언원장', none, ...ac, ...more, '--json'], { log: (x) => out.push(x), now: T0 }), 3);
    fs.writeFileSync(none, '[]');
    assert.equal(await 흡수.main([cf, '--챔피언원장', none, '--카나리원장', path.join(dir, 'ac2.json'), '--json'], { log: (x) => out.push(x), now: T0 }), 0);
    fs.rmSync(none);
    // GB3 — 원장 파일은 이력이 아니라 현역과 대조
    fs.writeFileSync(led, JSON.stringify({ active: 'champ-2', champions: ['champ-1', 'champ-2'] }));
    assert.equal(ev(cand(), { championRegistryFile: led }).reason, 'UNVERIFIED_BASELINE_CHAMPION');
  } finally { rm(dir); }
  // GB4 · GB18
  assert.equal(ev(cand(), { bench: { ...bench, baselineChampionId: 'champ-0' } }).reason, 'BENCH_BINDING_MISMATCH');
  assert.equal(ev(cand(), { bench: { ...bench, candidateId: 'fa-2' } }).reason, 'BENCH_BINDING_MISMATCH');
  assert.equal(ev(cand(), { bench: { ...bench, candidateId: 'fa-1', baselineChampionId: 'champ-1' } }).status, 'CANARY_ASSIMILATED');
  assert.equal(ev(cand(), { bench: { ...bench, sampleCount: [120] } }).reason, 'INSUFFICIENT_GOLDEN_SAMPLES');
  // GB9 · GB5 · B4 — 결과를 그대로 넘겨도 왕복되고, 회차 ID가 없으면 거절 · camelCase 인식 · observedAtMs: null 허용
  const open = ev(cand());
  assert.equal(open.assimilation_id, 'fa-1');
  const obs = ordOf(100).map((o) => ({ ...o, canarySessionId: open.canary_session_id, observedAtMs: null }));
  const next = (canary, o = {}) => ev(cand(), { now: T0 + H, canary: { ...canary, observations: obs, status: 'CANARY_DRAINING', inFlightCount: 0 }, activeCanary: acOf(open, { status: 'CANARY_DRAINING' }), ...o });
  assert.equal(next(open).status, 'ACTIVE_ASSIMILATED');
  const { canary_session_id: sid, ...noSid } = open;
  assert.equal(next(noSid).reason, 'CANARY_BINDING_MISMATCH');
  assert.equal(next({ ...noSid, canarySessionId: sid }).status, 'ACTIVE_ASSIMILATED');
  assert.equal(next(open, { activeCanary: acOf(open, { canary_session_id: 'other' }) }).status, 'CANARY_STATE_INVALID');
  // GB7 — 시각 순으로 정렬하면 처음 5건 연속 실패
  const fails = [60, 120, 180, 240, 290];
  const timed = obsOf(300, fails).map((o, i) => ({ ...o, observedAtMs: fails.includes(i) ? T0 + 1 + fails.indexOf(i) : T0 + 100 + i }));
  assert.equal(흡수.canaryEvaluate({ ...REF, status: 'CANARY_ASSIMILATED', observations: timed, canaryStartedAtMs: T0 }, T0 + H).status, 'ROLLED_BACK');
  // GB8 — 72시간 경계까지 2.5%면 뒤 성공으로 희석되지 않는다
  const edge = obsOf(100, [30]).map((o, i) => ({ ...o, observedAtMs: i < 40 ? T0 + (i + 1) * 60_000 : T0 + 73 * H + i }));
  assert.match(흡수.canaryEvaluate({ ...REF, status: 'CANARY_ASSIMILATED', observations: edge, canaryStartedAtMs: T0 }, T0 + 100 * H).reason, /72시간 경계/);
  // GB10 — CLI 경로는 OS 계정 홈을 못 읽으면 환경변수 홈으로 빠지지 않는다
  const ui = os.userInfo;
  try { os.userInfo = () => ({ homedir: '' }); assert.equal(흡수.OWNER_KEY_FILE(false), null); } finally { os.userInfo = ui; }
});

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

test('[GC1 ~ GC12 · C1 ~ C4] 오리진자율엔진 — 원 카드 필수 · 시그니처 성역 · 동결 승계 · D14 시각 · 플래그 · 지문 · 다중 버킷 · 브리핑 키 · PII', async () => {
  const now = T0x(); const at = now - 20 * 24 * H;
  function T0x() { return Date.parse('2026-12-10T01:00:00Z'); }
  const safe = ['tools/수요스캔/릴스.js'];
  const cyc = (o) => 자율.runAutonomyCycle({ env: {}, now, store: 자율.createMemoryStore(), comprehension: () => 1, ...o });
  const re = (o = {}) => [{ cardId: 'Q', verdict: '수정', deployedAtMs: at, ...o }];
  // GC1 — key로도 원 카드를 찾는다
  assert.equal((await cyc({ reactions: re(), originalCards: [{ key: 'Q', size: '작음', targetFiles: safe }] })).decisions[0].status, 'ADMITTED');
  // GC3 · GC12
  assert.equal(자율.planD14Followup({ reactions: re(), originalCards: [{ cardId: 'Q', size: '작음', targetFiles: safe, signature: 'tools/오리진판.js' }], now })[0].touchesSanctuary, true);
  const frozen = await cyc({ reactions: re(), originalCards: [{ cardId: 'Q', size: '작음', targetFiles: safe, category: 'long_term_hardware' }] });
  assert.deepEqual([frozen.decisions.length, frozen.dropped.some((d) => /FROZEN/.test(d.reason))], [0, true]);
  // GC4
  const ext = { cycle: 'D14_REACTION_FOLLOWUP', action: 'D14_FIX', cardId: 'Q', title: '후속', size: '작음', targetFiles: safe };
  for (const o of [{ deployedAt: '' }, { deployedAtMs: '' }, { deployedAtMs: now - 24 * H }, {}]) assert.deepEqual((await cyc({ cards: [{ ...ext, ...o }] })).dropped.map((d) => d.why), ['d14_not_due'], JSON.stringify(o));
  assert.equal(자율.planD14Followup({ reactions: re({ deployedAtMs: '' }), now }).length, 0);
  // GC5 · C3 · C4
  const card = { cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: 't', size: '작음', targetFiles: safe };
  const r5 = (await cyc({ cards: [{ ...card, touchesSanctuary: 'true' }] })).decisions[0];
  assert.deepEqual([r5.status, r5.touchesSanctuary], ['APPROVAL_REQUIRED', true]);
  assert.deepEqual((await cyc({ cards: [{ ...card, targetFiles: [''] }, { ...card, newFiles: [['a.js']] }, { ...card, targetFiles: [{ file: 'a.js' }] }] })).dropped.map((d) => d.why), ['invalid_card_field', 'invalid_card_field', 'invalid_card_field']);
  assert.equal(자율.sanctuaryTouched({ targetFiles: ['a.js', 1] }, kernel), true);
  for (const size of [undefined, 'LARGE', 'XL', '대']) assert.match(자율.charterReasons({ ...card, size }).join(), /크기/, String(size));
  // GC6
  assert.notEqual(자율.cardSpecSha256({ ...card, key: 'k', requiredSymbols: ['a'] }), 자율.cardSpecSha256({ ...card, key: 'k' }));
  assert.notEqual(자율.cardSpecSha256({ ...card, key: 'k', forbiddenPatterns: ['b'] }), 자율.cardSpecSha256({ ...card, key: 'k' }));
  // GC7 — 전날 build에 잡힌 작업은 오늘 self_optimize를 새로 차감하지 않는다
  const ms = 자율.createMemoryStore({ schema: 'x', days: { '2026-12-09': { build: ['K'] } } });
  assert.equal(ms.reserveMany('2026-12-10', [{ kind: 'build', cap: 5, key: 'K', once: true }, { kind: 'self_optimize', cap: 1, key: 'K' }]).already, true);
  assert.equal(ms.count('2026-12-10', 'self_optimize'), 0);
  // GC9 — 승인 대기 D14에 외부 전송이 더해지면 새 브리핑
  const store = 자율.createMemoryStore();
  const orig = [{ cardId: 'Q', size: '큼', targetFiles: safe }];
  const brief = async (o) => (await cyc({ store, reactions: re(o), originalCards: orig })).decisions[0].status;
  assert.deepEqual([await brief(), await brief({ sendsUserDataExternal: true }), await brief({ sendsUserDataExternal: true })], ['APPROVAL_REQUIRED', 'APPROVAL_REQUIRED', 'DUPLICATE_REPLAY']);
  // GC10
  const s = 자율.sanitizeMetrics({ internal_ops_metrics: ['02-1234-5678', '031 123 4567', '1796927657', 'packages/@synk/core.js', '+82 10-1234-5678'].map((task_signature) => ({ task_signature })) });
  assert.deepEqual(s.internal.map((x) => x.task_signature), ['1796927657', 'packages/@synk/core.js']);
});

// ── B2 3차 수렴(A1 ~ A10 · GA1 ~ GA35) 회귀 ──
{
const T0 = Date.parse('2026-12-10T00:00:00Z');
const bench = seal({ sampleCount: 120, challenger: good6(0.95), champion: good6(0.9) });
const ev = (c, o = {}) => 흡수.evaluateCandidate(c, { bench, currentChampionId: 'champ-1', ...C1, now: T0, ...o });
const tag = (obs, sid) => obs.map((o) => ({ ...o, canary_session_id: sid }));
const link = (t, at) => { try { fs.symlinkSync(t, at, 'junction'); return true; } catch { return false; } };
// Windows 정션은 rmdir, Linux 심볼릭 링크는 unlink로 지운다(ENOTDIR 방지).
const unlinkJ = (at) => { try { fs.unlinkSync(at); } catch { fs.rmdirSync(at); } };
const w = (f, v) => fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v));
const ic = cand({ baseline_champion_id: 'INITIAL_BASELINE' }), ib = seal(bench, 'fa-1', 'INITIAL_BASELINE');

test('[GA1 · GA2 · GA11 ~ GA13 · GA19 · GA20 · GA29 · A1 · A3 ~ A5 · A8] 흡수 — 벤치 바인딩 · 안전 정수 · 원장 증빙', async () => {
  const s3 = (b) => 흡수.stage3Benchmark(b, cand(), C1);
  for (const b of [null, [], { ...bench, sampleCount: 2 ** 53 }]) assert.equal(s3(b).reason, 'INSUFFICIENT_GOLDEN_SAMPLES');
  const { candidateId, baselineChampionId, ...bare } = bench;
  assert.equal(s3(seal({ ...bare, assimilation_id: 'fa-1', baseline_champion_id: 'champ-1' })).ok, true);
  for (const b of [bare, { ...bare, candidateId: 'fa-1' }, { ...bench, baselineChampionId: ' ' }, { ...seal(bench, 'fa-1', 'champ-0'), baselineChampionId: 'champ-1' }]) assert.equal(s3(b).reason, 'BENCH_BINDING_MISMATCH');
  assert.equal(s3({ ...bench, benchmarkSha256: bench.benchmarkSha256.toUpperCase() }).ok, true);
  for (const reg of [[{ id: 'champ-0' }], [{ x: 1 }], [1], new Set([1]), new Set([' '])]) assert.equal(ev(ic, { bench: ib, currentChampionId: null, registeredChampions: reg }).reason, 'UNVERIFIED_BASELINE_CHAMPION');
  const dir = tmp('b3흡수-'), led = path.join(dir, 'l.json'), cf = path.join(dir, 'c.json'), out = [];
  try {
    const vp = (p, cur) => 흡수.verifyPendingApproval(p, { currentChampionId: cur, championRegistryFile: led }).action;
    w(led, { active: 'champ-2', champions: ['champ-1', 'champ-2'] });
    const pend = ev(cand({ requires_paid_contract: true }));
    assert.deepEqual([vp(pend, 'champ-2'), vp(pend, 'champ-3')], ['reset_or_reject', 'unverified_champion']);
    const ipend = ev({ ...ic, requires_paid_contract: true }, { bench: ib, currentChampionId: null, registeredChampions: [] });
    w(led, { active: null, history: ['champ-9'] });
    assert.equal(vp(ipend, null), 'reset_or_reject');
    const run = async (...a) => [await 흡수.main([cf, ...a, '--json'], { log: (x) => out.push(x) }), JSON.parse(out.pop())];
    w(cf, { candidate: cand() });
    const [code, r] = await run('--챔피언원장', path.join(dir, '없음.json'));
    assert.deepEqual([code, r.status], [0, 'SANDBOX_BENCHMARKING']);
    w(cf, `{"candidate":${JSON.stringify(cand())},"bench":{"sampleCount": 9007199254740993}}`);
    const [code2, r2] = await run();
    assert.deepEqual([code2, r2.reason], [3, 'INSUFFICIENT_GOLDEN_SAMPLES']);
  } finally { rm(dir); }
});

test('[GA14 · GA18 · A2 · A6 · A7] 흡수 — 미생성 링크 · 저장소 탈출 · 링크 바꿔치기는 지문을 바꾼다', () => {
  const dir = tmp('b3링크-'), out = tmp('b3밖-'), p = (...x) => path.join(dir, ...x);
  try {
    for (const d of [['docs', '오리진'], ['work'], ['src', 'a'], ['src', 'b']]) fs.mkdirSync(p(...d), { recursive: true });
    if (!link(p('docs', '오리진', '새폴더'), p('work', 'new'))) return;
    assert.deepEqual(흡수.resolveTargetRealRel('work/new/헌장.md', dir), { ok: true, escaped: false, realRel: 'docs/오리진/새폴더/헌장.md' });
    assert.equal(흡수.targetTouchesSanctuary('work/new/헌장.md', dir), true);
    link(out, p('work', 'out'));
    assert.equal(흡수.resolveTargetRealRel('work/out/x.js', dir).escaped, true);
    assert.deepEqual(흡수.resolveTargetRealRel('src/a/x.js', dir), { ok: true, escaped: false, realRel: 'src/a/x.js' });
    const c = cand({ target_files: ['work/sw/x.js'], requires_paid_benchmark: true, benchmark_cost_cap_usd: 5 }), gate = 흡수.stage3Benchmark(bench, c).gate;
    const fp = () => [흡수.benchmarkApprovalFingerprint(c, dir), 흡수.approvalBundleSha256(c, bench, gate, dir)];
    link(p('src', 'a'), p('work', 'sw'));
    const before = fp();
    unlinkJ(p('work', 'sw')); link(p('src', 'b'), p('work', 'sw'));
    fp().forEach((v, i) => assert.notEqual(v, before[i]));
  } finally { rm(dir); rm(out); }
});

test('[GA21 ~ GA24 · A9 · A10] 흡수 카나리 — 회차 원장 · 회차 ID · 순서 · 72시간 경계 · 롤백 영구', async () => {
  const open = ev(cand()), sid = open.canary_session_id, base = { assimilation_id: 'fa-1', canary_bundle_sha256: open.canary_bundle_sha256 };
  const mine = { ...base, canary_session_id: sid, canaryStartedAtMs: T0, baseline_champion_version: 'c1' }, old = { ...mine, status: 'CANARY_DRAINING', inFlightCount: 0, observations: tag(ordOf(100), sid) };
  const active = { ...base, canary_session_id: 흡수.canarySessionIdOf('fa-1', T0 + 4 * H, base.canary_bundle_sha256), canaryStartedAtMs: T0 + 4 * H, status: 'CANARY_ASSIMILATED' };
  const at = (now, canary, activeCanary) => ev(cand(), { now, canary, activeCanary });
  assert.equal(at(T0 + 5 * H, old, active).reason, 'CANARY_BINDING_MISMATCH', 'A9');
  assert.equal(at(T0 + 5 * H, old, { ...mine, status: 'CANARY_DRAINING' }).status, 'ACTIVE_ASSIMILATED');
  // r2 GA14 — 기준 챔피언 판본이 없는 옛 원장 항목은 판본 변경을 증명할 수 없어 승격하지 않는다(비종결 보류)
  assert.deepEqual(['status', 'reason'].map((k) => at(T0 + 5 * H, old, { ...mine, baseline_champion_version: undefined, status: 'CANARY_DRAINING' })[k]), ['BLOCKED', 'CHAMPION_STATE_UNVERIFIED']);
  assert.equal(at(T0 + H, { ...old, status: 'ROLLED_BACK' }, { ...mine, status: 'CANARY_ASSIMILATED' }).status, 'CANARY_DRAINING', 'GA8 — 입력 status만으로 롤백하지 않는다');
  assert.equal(at(T0 + H, old, { ...mine, status: 'ROLLED_BACK' }).status, 'ROLLED_BACK');
  const st = { previous_champion_ref: 'champ-1', status: 'CANARY_ASSIMILATED', canaryStartedAtMs: T0, observations: obsOf(30) }, ce = (o, now = T0 + H) => 흡수.canaryEvaluate({ ...st, ...o }, now);
  assert.equal(ce({}).reason, 'MISSING_CANARY_SESSION_ID');
  assert.equal(ce({ canary_session_id: 's' }).total, 0);
  assert.equal(ce({ canary_session_id: 's', observations: tag(ordOf(30), 's') }).total, 30);
  const timed = obsOf(99).map((o, i) => ({ ...o, observedAtMs: T0 + i + 1 }));
  assert.equal(ce({ ...REF, observations: [...timed, { traceId: 't99', ok: false, finalized: true, observedAtMs: null }] }).status, 'ROLLED_BACK');
  assert.match(ce({ ...REF, observations: obsOf(100, [95, 96, 97, 98, 99]).map((o, i) => ({ ...o, seq: i < 95 ? i + 5 : i - 95 })) }).reason, /연속 실패 5/);
  assert.equal(ce({ ...REF, observations: obsOf(30).map((o) => ({ ...o, seq: 1 })) }).malformedCount, 29);
  const edge = [...obsOf(31, [30]).map((o, i) => ({ ...o, observedAtMs: T0 + (i + 1) * 60_000 })), ...obsOf(100).slice(31).map((o) => ({ ...o, observedAtMs: null }))];
  assert.match(ce({ ...REF, observations: edge }, T0 + 73 * H).reason, /72시간 경계/);
  const dir = tmp('b3카나리-'), led = path.join(dir, 'l.json'), cf = path.join(dir, 'c.json'), ac = path.join(dir, 'ac.json'), out = [];
  try {
    w(led, [{ id: 'champ-1', version: 'c1' }]);
    const run = async (j, now) => { w(cf, { candidate: cand(), bench, ...j }); const code = await 흡수.main([cf, '--챔피언원장', led, '--카나리원장', ac, '--json'], { log: (x) => out.push(x), now }); return [code, JSON.parse(out.pop())]; };
    const rec = () => JSON.parse(fs.readFileSync(ac, 'utf8'))['fa-1'];
    assert.equal((await run({ canary: old }, T0 + H))[1].reason, 'CANARY_BINDING_MISMATCH');
    assert.equal((await run({}, T0))[0], 0);
    const r0 = rec(), can = (status, obs) => ({ canary: { ...r0, inFlightCount: 0, status, observations: tag(obs, r0.canary_session_id) } });
    assert.deepEqual([r0.canaryStartedAtMs, r0.status], [T0, 'CANARY_ASSIMILATED']);
    assert.equal((await run(can(r0.status, obsOf(5, [0, 1, 2, 3, 4])), T0 + H))[1].status, 'ROLLED_BACK');
    assert.equal(rec().status, 'ROLLED_BACK');
    assert.equal((await run(can('CANARY_DRAINING', obsOf(100)), T0 + 2 * H))[1].status, 'ROLLED_BACK');
  } finally { rm(dir); }
});

test('[GA3 ~ GA6 · GA15 ~ GA17 · GA30 ~ GA33 · GA35] 자율엔진 — 실제 경로 성역 · D14 원본 승계 · 브리핑 키 · 이월 · PII', async () => {
  const now = Date.parse('2026-12-10T01:00:00Z'), at = now - 20 * 24 * H, safe = ['tools/수요스캔/릴스.js'];
  const cyc = (o) => 자율.runAutonomyCycle({ env: {}, now, store: 자율.createMemoryStore(), comprehension: () => 1, ...o });
  const re = (o = {}) => [{ cardId: 'Q', verdict: '수정', deployedAtMs: at, ...o }], Q = (o) => ({ cardId: 'Q', size: '작음', targetFiles: safe, ...o });
  const d14 = (orig, o) => 자율.planD14Followup({ reactions: re(o), originalCards: [Q(orig)], now })[0];
  const dir = tmp('b3자율-');
  try {
    fs.mkdirSync(path.join(dir, 'docs', '오리진'), { recursive: true }); fs.mkdirSync(path.join(dir, 'work'));
    if (link(path.join(dir, 'docs', '오리진'), path.join(dir, 'work', 'alias'))) assert.equal(자율.sanctuaryTouched({ targetFiles: ['work/alias/새.md'] }, kernel, dir), true);
  } finally { rm(dir); }
  const shipped = { cycle: 'D14_REACTION_FOLLOWUP', action: 'D14_FIX', deployed: true };
  assert.equal(d14({ ...shipped, signature: 'tools/오리진판.js' }).touchesSanctuary, true);
  assert.equal(d14({ ...shipped, category: 'long_term_hardware' }).category, 'frozen_drop');
  assert.equal(자율.planD14Followup({ reactions: [{ id: 'Q', verdict: '수정', deployedAtMs: at }], originalCards: [Q()], now })[0].unverifiedScope, undefined);
  // r2 GA25 — cards 안의 배포 완료 D14 스냅샷은 원본 대조 풀에만 들어가고 자기 자신을 원본 삼아 새 발의(오너 슬롯)가 되지 않는다
  assert.equal((await cyc({ cards: [{ ...shipped, ...Q(), title: '후속', deployedAtMs: at }, Q()] })).decisions.length, 0);
  assert.equal(d14({ targetFiles: null }).touchesSanctuary, true);
  assert.equal(자율.sanctuaryTouched({ targetFiles: null, newFiles: ['a.js'] }, kernel), true);
  for (const size of ['constructor', 'toString', '__proto__']) assert.equal(d14({ size }).size, '큼', size);
  const store = 자율.createMemoryStore();
  const sig = async (signature) => (await cyc({ store, reactions: re(), originalCards: [Q({ signature })] })).decisions[0].status;
  assert.deepEqual([await sig('tools/오리진판.js'), await sig('tools/lib/오리진선점.cjs'), await sig('tools/lib/오리진선점.cjs')], ['APPROVAL_REQUIRED', 'APPROVAL_REQUIRED', 'DUPLICATE_REPLAY']);
  const mem = (days) => 자율.createMemoryStore({ schema: 'x', days }), big = Q({ size: '큼' }), legacy = mem({ '2026-12-01': { owner_briefing: [`D14:Q:${at}:FIX`] } });
  assert.equal((await cyc({ store: legacy, reactions: re(), originalCards: [big] })).decisions[0].status, 'APPROVAL_REQUIRED');
  assert.equal(legacy.count('2026-12-10', 'owner_briefing'), 1);
  const full = mem({ '2026-12-10': { owner_briefing: ['a', 'b', 'c'] } });
  assert.equal((await cyc({ store: full, reactions: re(), originalCards: [{ ...big, targetFiles: null }] })).decisions[0].status, 'APPROVAL_REQUIRED_DEFERRED');
  const spec = JSON.parse(full.snapshot().days['2026-12-10'].owner_briefing_deferred_spec[0]).p;
  assert.deepEqual([spec.targetFiles, spec.touchesSanctuary, spec.unverifiedScope], [[], true, true]);
  const row = { business_unit: 'SHIFT', task_signature: 'x', sample_count: 100, escalated_count: 90, p95_latency_ms: 9000 };
  // GA17 · GA42 — 스펙 없이 키만 남은 옛 이월 건은 가짜 카드로 슬롯을 쓰지 않고 이월 원장에 그대로 남는다
  const lst = mem({ '2026-12-09': { owner_briefing: ['a', 'b', 'c'], owner_briefing_deferred: ['legacy-1'] } });
  const r = await cyc({ store: lst, metrics: { internal_ops_metrics: [{ ...row }] } });
  assert.deepEqual([r.decisions.some((d) => d.ledger_key === 'legacy-1'), lst.count('2026-12-10', 'owner_briefing'), lst.snapshot().days['2026-12-09'].owner_briefing_deferred], [false, 0, ['legacy-1']]);
  const dup = (await cyc({ metrics: { internal_ops_metrics: [row, { ...row }] } })).decisions.filter((d) => d.cycle === 'DEPT_UPGRADE').map((d) => d.status);
  assert.deepEqual(dup, ['ADMITTED', 'DUPLICATE_REPLAY']);
  const s = 자율.sanitizeMetrics({ internal_ops_metrics: ['1588-1234', '15881234', '1644 1234', '0212345678', '0311234567', '07012345678', '1796927657', 'v20261210'].map((task_signature) => ({ task_signature })) });
  assert.deepEqual(s.internal.map((x) => x.task_signature), ['1796927657', 'v20261210']);
});

test('[GA10 · GA34] 자율엔진 원장 — 회수 가드는 남의 파일을 지우지 않고, 잠금 중 원장이 바뀌면 덮어쓰지 않는다', () => {
  const dir = tmp('b3원장-'), file = path.join(dir, 'l.json'), lock = `${file}.lock`, g = `${lock}.reap.d`, mine = path.join(g, '내파일.txt'), old = (Date.now() - 10 * H) / 1000;
  try {
    fs.mkdirSync(g); fs.writeFileSync(mine, 'x');
    fs.utimesSync(g, old, old); fs.writeFileSync(lock, `${Date.now() - 10 * H}\nother`);
    assert.equal(자율.reclaimStaleLock(lock, 1000, 0), false);
    assert.equal(fs.readFileSync(mine, 'utf8'), 'x');
    fs.rmSync(g, { recursive: true }); fs.rmSync(lock);
    const st = 자율.createFileStore(file, { lockWaitMs: 500 });
    assert.throws(() => st.reserve(() => { w(file, { schema: 'x', days: {} }); return '2026-12-10'; }, 'build', 5, 'k'), (e) => e.code === 'AUTONOMY_LEDGER_LOCK_LOST');
    assert.equal(st.reserve('2026-12-10', 'build', 5, 'k').ok, true);
    assert.equal(st.count('2026-12-10', 'build'), 1);
  } finally { rm(dir); }
});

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
const T0 = Date.parse('2026-12-10T00:00:00Z'), N1 = T0 + H, AT = N1 - 20 * 24 * H, SAFE = ['tools/수요스캔/릴스.js'], RAW = `D14:Q:${AT}:FIX`;
const bench = seal({ sampleCount: 120, challenger: good6(0.95), champion: good6(0.9) });
const ev = (c, o = {}) => 흡수.evaluateCandidate(c, { bench, currentChampionId: 'champ-1', ...C1, now: T0, ...o });
const tag = (obs, sid) => obs.map((o) => ({ ...o, canary_session_id: sid }));
const link = (t, at) => { try { fs.symlinkSync(t, at, 'junction'); return true; } catch { return false; } };
// Windows 정션은 rmdir, Linux 심볼릭 링크는 unlink로 지운다(ENOTDIR 방지).
const unlinkJ = (at) => { try { fs.unlinkSync(at); } catch { fs.rmdirSync(at); } };
const w = (f, v) => fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v));
const inDir = async (pre, fn) => { const d = tmp(pre); try { return await fn(d, (...x) => path.join(d, ...x)); } finally { rm(d); } };
const ic = cand({ baseline_champion_id: INIT }), ib = seal(bench, 'fa-1', INIT), FAIL5 = ordOf(5, [0, 1, 2, 3, 4]);
const mem = (days) => 자율.createMemoryStore({ schema: 'x', days }), full = (more = {}) => mem({ '2026-12-10': { owner_briefing: ['a', 'b', 'c'] }, ...more });
const cyc = (o) => 자율.runAutonomyCycle({ env: {}, now: N1, store: 자율.createMemoryStore(), comprehension: () => 1, ...o });
const re = (o = {}) => [{ cardId: 'Q', verdict: '수정', deployedAtMs: AT, ...o }], Q = (o) => ({ cardId: 'Q', size: '작음', targetFiles: SAFE, ...o }), BIG = [Q({ size: '큼' })];
const row = (o = {}) => ({ accountStatus: 'active', learningEnabled: true, privacyScrubStatus: 'SCRUBBED_VERIFIED', trainingEligibleAfterMs: T0 - 1, source: 'human_verified', ...o });
const D14 = { cycle: 'D14_REACTION_FOLLOWUP', action: 'D14_FIX' }, EXT = { ...D14, cardId: 'Q', title: '후속', size: '작음', targetFiles: SAFE, deployedAtMs: AT };
const NEWBIG = { cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: '새 큰 일', size: '큼' };
const v1Key = (o = {}) => `${RAW}:${자율.approvalBundleSha256({ size: '큼', targetFiles: SAFE, newFiles: null, unverifiedScope: null, touchesSanctuary: false, requiresPaidContract: null, newPaidContract: null, sendsUserDataExternal: null, ...o }).slice(0, 16)}`;
const nov = (b, ...k) => { const x = { ...b }; for (const n of [...k, 'benchmarkSha256']) delete x[n]; return { ...x, benchmarkSha256: 흡수.computeBenchmarkSha256(x) }; };

test('[r3 GA1 · GA3 · GA22 ~ GA24 · GA28 · GA32] 링크를 먼저 풀고 `..`를 접는다 · 외부 대상 거절', async () => {
  const out = tmp('r3밖-');
  try {
    await inDir('r3경로-', (dir, p) => {
      for (const d of [['docs', '오리진', 'sub'], ['work'], ['src']]) fs.mkdirSync(p(...d), { recursive: true });
      fs.writeFileSync(p('src', 'a.txt'), 'x');
      if (!link(p('docs', '오리진', 'sub'), p('work', 'dirAlias')) || !link(out, p('work', 'out'))) return;
      assert.deepEqual(흡수.resolveTargetRealRel('work/dirAlias/../새.md', dir), { ok: true, escaped: false, realRel: 'docs/오리진/새.md' });
      assert.equal(흡수.resolveTargetRealRel('work/dirAlias/../../../../밖.md', dir).escaped, true);
      assert.deepEqual(흡수.resolveTargetRealRel('src/a.txt/x', dir), { ok: false, escaped: false, realRel: null });
      assert.deepEqual(흡수.resolveTargetRealRel('없음/../src/a.txt', dir).ok, false, '없는 폴더 뒤 `..`는 확인할 수 없다');
      let rel = false; try { fs.symlinkSync(path.join('dirAlias', '..', '..', 'docs', '오리진'), p('work', 'rel'), 'dir'); rel = true; } catch { /* 권한 없음 */ }
      if (rel) assert.equal(흡수.resolveTargetRealRel('work/rel/x.md', dir).realRel, 'docs/오리진/x.md');
      assert.equal(흡수.targetTouchesSanctuary('work/dirAlias/../새.md', dir), true);
      assert.equal(자율.sanctuaryTouched({ targetFiles: ['work/dirAlias/새.md'] }, kernel, dir), true);
      for (const tf of [['work/out/x.js'], ['src/a.txt/x'], ['../밖.js']]) {
        const r = ev(cand({ target_files: tf }), { repoRoot: dir });
        assert.deepEqual([r.status, r.reason, r.approval_bundle_sha256], ['REJECTED', 'INVALID_OR_EXTERNAL_TARGET_PATH', undefined], tf[0]);
      }
      assert.equal(ev(cand({ target_files: ['src/new.js'] }), { repoRoot: dir }).status, 'CANARY_ASSIMILATED');
    });
  } finally { rm(out); }
});

test('[r3 GA2 · GA34 · r4 GA5] 대기 건 지문은 적용 저장소의 지금 경로로 다시 계산', async () => {
  const out = tmp('r3대기밖-');
  try {
    await inDir('r3대기-', (dir, p) => {
      for (const d of [['docs', '오리진', 'A'], ['docs', '오리진', 'B'], ['work']]) fs.mkdirSync(p(...d), { recursive: true });
      if (!link(p('docs', '오리진', 'A'), p('work', 'sw'))) return;
      const pending = ev(cand({ target_files: ['work/sw/x.md'] }), { repoRoot: dir });
      assert.equal(pending.status, 'APPROVAL_REQUIRED');
      const saved = JSON.parse(JSON.stringify(pending)), L = 'IMMUTABLE_ASSIMILATION_BUNDLE_AFTER_LOCK';
      const go = (o = { repoRoot: dir }, pd = saved) => 흡수.verifyPendingApproval(pd, { currentChampionId: 'champ-1', ...C1, approvedBundleSha256: pd.approval_bundle_sha256, ownerApproval: ownerOk(pd), ownerSecret: 'owner', now: T0, ...o });
      assert.equal(go().status, 'CANARY_ASSIMILATED');
      assert.equal(go({}, { ...saved, approval_bundle_input: { ...saved.approval_bundle_input, repo_root: dir } }).reason, L);
      unlinkJ(p('work', 'sw')); link(p('docs', '오리진', 'B'), p('work', 'sw'));
      assert.deepEqual([go().status, go().reason], ['APPROVAL_REQUIRED', L]);
      unlinkJ(p('work', 'sw')); link(out, p('work', 'sw'));
      assert.equal(go().reason, L);
      const { approval_bundle_input: _, ...bare } = saved;
      assert.equal(go(undefined, bare).reason, L);
    });
  } finally { rm(out); }
});

test('[r3 GA4 · GA25 · GA35 · r4 GA3 · GA4] 판본 필수 봉인 · 대기 건 현역 판본 대조', async () => {
  const c = (o) => cand(o), s3 = (b, o, x) => 흡수.stage3Benchmark(b, c(o), x).reason, M = 'BENCH_BINDING_MISMATCH';
  assert.equal(흡수.stage3Benchmark(bench, c(), C1).ok, true);
  assert.equal(s3(bench, { candidate_version: 'v2' }), M);
  assert.equal(s3(bench, { baseline_champion_version: 'c2' }), M);
  assert.equal(s3(bench, {}, { currentChampionVersion: 'c2' }), M);
  assert.equal(s3({ ...bench, candidateVersion: 'v2' }, { candidate_version: 'v2' }), M);
  assert.equal(s3(nov(bench, 'candidateVersion', 'baselineChampionVersion')), M);
  assert.notEqual(흡수.computeBenchmarkSha256(bench), 흡수.computeBenchmarkSha256({ ...bench, baselineChampionVersion: 'c2' }));
  for (const [b, o] of [[nov(bench, 'candidateVersion'), { candidate_version: null }], [bench, { candidate_version: '' }], [nov(bench, 'baselineChampionVersion'), { baseline_champion_version: undefined }], [nov(ib, 'baselineChampionVersion'), { baseline_champion_id: INIT }]]) assert.equal(s3(b, o), M, JSON.stringify(o));
  assert.equal(흡수.stage3Benchmark(ib, ic).ok, true);
  await inDir('r4판본-', async (dir, p) => {
    const led = p('l.json');
    w(led, ['champ-1']);
    assert.equal(ev(cand(), { championRegistryFile: led }).reason, M);
    w(led, { active: 'champ-1', champions: [{ id: 'champ-1', champion_version: 'c1' }] });
    assert.equal(ev(cand(), { championRegistryFile: led }).status, 'CANARY_ASSIMILATED');
    const pend = ev(cand({ requires_paid_contract: true }));
    const go = (o) => 흡수.verifyPendingApproval(pend, { currentChampionId: 'champ-1', approvedBundleSha256: pend.approval_bundle_sha256, ownerApproval: ownerOk(pend), ownerSecret: 'owner', ...o });
    assert.equal(go(C1).status, 'CANARY_ASSIMILATED');
    w(led, { active: 'champ-1', active_version: 'c2', champions: ['champ-1'] });
    for (const o of [{ currentChampionVersion: 'c2' }, {}, { championRegistryFile: led }]) assert.deepEqual([go(o).status, go(o).action], ['SANDBOX_BENCHMARKING', 'reset_or_reject'], JSON.stringify(o));
  });
});

test('[r3 A1 · A4 · GA9 · GA10 · GA37 · GA38 · r4 GA1 · GA2] 카나리 회차 배정 · 재수집 병합 · 순서', () => {
  const ce = (o, now = N1) => 흡수.canaryEvaluate({ ...REF, status: 'CANARY_DRAINING', inFlightCount: 0, canaryStartedAtMs: T0, ...o }, now);
  const { canary_session_id: _s, ...noSid } = REF;
  const bare = (o) => 흡수.canaryEvaluate({ ...noSid, status: 'CANARY_DRAINING', inFlightCount: 0, canaryStartedAtMs: T0, ...o }, N1);
  assert.deepEqual([bare({ observations: ordOf(100) }).status, bare({ observations: ordOf(100) }).reason], ['CANARY_DRAINING', 'MISSING_CANARY_SESSION_ID']);
  assert.equal(bare({ observations: ordOf(30, [0, 1, 2, 3, 4]) }).status, 'ROLLED_BACK');
  assert.equal(ce({ observations: ord(obsOf(100).map((o) => ({ ...o, sessionId: 'other' }))) }).total, 0);
  assert.equal(ce({ observations: ordOf(100) }).status, 'ACTIVE_ASSIMILATED');
  for (const o of [{ assignedTraceIdsBySession: { other: IDS }, assignedTraceIds: IDS }, { assignedTraceIdsBySession: undefined, assignedTraceIds: IDS }, { assignedTraceIdsBySession: { S: [] } }]) assert.deepEqual([ce({ ...o, observations: ordOf(100) }).total, ce({ ...o, observations: ordOf(100) }).status], [0, 'CANARY_DRAINING']);
  const o90 = ordOf(100, [90]), again = ce({ observations: [...o90, o90[90], { ...o90[5] }] });
  assert.deepEqual([again.status, again.errors, again.idlessFailureCount, again.malformedCount], ['ACTIVE_ASSIMILATED', 1, 0, 0]);
  assert.equal(ce({ observations: [...o90, { ...o90[90], traceId: 'x90' }] }).idlessFailureCount, 1);
  assert.equal(ce({ observations: [...ordOf(100), { traceId: 'late', finalized: true, ok: false }] }).status, 'ROLLED_BACK');
  assert.equal(ce({ observations: [...ordOf(100), { traceId: 'dup', finalized: true, ok: false, seq: 3 }] }).idlessFailureCount, 1);
  const mixed = [...obsOf(80).map((o) => ({ ...o, traceId: `n${o.traceId}`, observedAtMs: null })), ...obsOf(20, [0]).map((o, i) => ({ ...o, observedAtMs: T0 + i + 1 }))];
  assert.equal(ce({ assignedTraceIdsBySession: { S: [...IDS, ...obsOf(80).map((o) => `n${o.traceId}`)] }, observations: mixed }).status, 'ROLLED_BACK');
  assert.equal(ce({ observations: [...obsOf(99), { traceId: 't99', finalized: true, ok: false }] }).status, 'ROLLED_BACK');
  const un = ce({ observations: obsOf(100) });
  assert.deepEqual([un.status, un.unorderedSuccessCount, un.total], ['CANARY_DRAINING', 100, 0]);
  const held = ce({ observations: [...ordOf(100), { traceId: 't500', finalized: true, ok: true }] });
  assert.deepEqual([held.status, held.reason, held.unorderedSuccessCount], ['CANARY_DRAINING', 'ORDER_UNVERIFIED', 1]);
});

test('[r4 GA6 · GA7 · GA12] 사전 승인 전 외부 대상 · POSIX 구분자 · 구판 카나리 롤백', async () => {
  const xt = cand({ target_files: ['../밖.js'], requires_paid_benchmark: true, benchmark_cost_cap_usd: 5 }), fp = 흡수.benchmarkApprovalFingerprint(xt);
  const rec = { kind: 'paid_benchmark_preapproval', assimilation_id: 'fa-1', benchmark_cost_cap_usd: 5, target_files: ['../밖.js'], approved_by: 'owner', approval_fingerprint: fp, owner_signature: 흡수.ownerApprovalSignature(fp, 'owner', 'owner') };
  assert.equal(흡수.verifyBenchmarkApproval(xt, rec, { ownerSecret: 'owner' }).ok, false);
  for (const r of [흡수.stage1Radar(xt, { benchmarkApproval: rec, ownerSecret: 'owner' }), 흡수.evaluateCandidate(cand({ target_files: ['../밖.js'] }))]) assert.deepEqual([r.status, r.reason], ['REJECTED', 'INVALID_OR_EXTERNAL_TARGET_PATH']);
  if (process.platform !== 'win32') {
    await inDir('r4posix-', (dir, p) => {
      for (const d of [['docs', '오리진', 'sub'], ['work', 'dir', 'Alias']]) fs.mkdirSync(p(...d), { recursive: true });
      fs.symlinkSync(p('docs', '오리진', 'sub'), p('work', 'dir\\Alias')); fs.symlinkSync('dir\\Alias/../새.md', p('work', 'L'));
      assert.equal(흡수.resolveTargetRealRel('work/L', dir).realRel, 'docs/오리진/새.md');
    });
  }
  const gate = 흡수.stage3Benchmark(bench, cand(), C1).gate, old = 흡수.approvalBundleSha256(cand(), bench, gate, ROOT, 1);
  const lac = { assimilation_id: 'fa-1', canary_session_id: 'L', canaryStartedAtMs: T0, canary_bundle_sha256: old, status: 'CANARY_ASSIMILATED', previous_champion_ref: 'champ-1', baseline_champion_version: 'c1' };
  const lg = (obs, o = {}, ac = lac, c = cand()) => ev(c, { now: N1, activeCanary: ac, canary: { assimilation_id: 'fa-1', canary_session_id: 'L', canaryStartedAtMs: T0, canary_bundle_sha256: ac.canary_bundle_sha256, inFlightCount: 0, observations: tag(obs, 'L'), ...o } });
  assert.notEqual(old, ev(cand()).canary_bundle_sha256);
  const rb = lg(FAIL5);
  assert.deepEqual([rb.status, rb.restore, rb.canary_session_id], ['ROLLED_BACK', 'champ-1', 'L']);
  assert.equal(lg(ordOf(10)).status, 'CANARY_ASSIMILATED');
  assert.deepEqual([lg(ordOf(100), { status: 'CANARY_DRAINING' }, { ...lac, status: 'CANARY_DRAINING' }).status, lg(ordOf(100), { status: 'CANARY_DRAINING' }, { ...lac, status: 'CANARY_DRAINING' }).reason.split(' ')[0]], ['ROLLED_BACK', 'LEGACY_CANARY_PROMOTION_BLOCKED']);
  assert.match(lg(ordOf(10), {}, { ...lac, canary_bundle_sha256: 'e'.repeat(64) }).reason, /^LEGACY_CANARY_BUNDLE_INCOMPATIBLE/);
  assert.equal(lg(FAIL5, { canary_session_id: 'X' }).reason, 'CANARY_BINDING_MISMATCH');
  const nv = cand({ candidate_version: undefined });
  assert.equal(lg(FAIL5, {}, { ...lac, canary_bundle_sha256: 흡수.approvalBundleSha256(nv, bench, gate, ROOT, 2) }, nv).status, 'ROLLED_BACK');
});

test('[r3 GA5 ~ GA8 · GA26 · GA27 · GA36 · GA39] 카나리 원장', async () => {
  await inDir('r3원장-', async (dir, p) => {
    const led = p('l.json'), cf = p('c.json'), ac = p('ac.json'), out = [];
    w(led, [{ id: 'champ-1', version: 'c1' }]);
    const run = async (j, now, more = [], o = {}) => { w(cf, { candidate: cand(), bench, ...j }); const code = await 흡수.main([cf, '--챔피언원장', led, '--카나리원장', ac, ...more, '--json'], { log: (x) => out.push(x), now, ...o }); return [code, JSON.parse(out.pop())]; };
    const all = () => JSON.parse(fs.readFileSync(ac, 'utf8'));
    w(ac, { 'fa-0': { keep: true } });
    assert.equal((await run({}, T0))[1].status, 'CANARY_ASSIMILATED');
    const r0 = all()['fa-1'];
    assert.deepEqual(all()['fa-0'], { keep: true });
    const drain = (status, obs, rec = r0) => ({ canary: { assimilation_id: 'fa-1', canary_bundle_sha256: rec.canary_bundle_sha256, canary_session_id: rec.canary_session_id, canaryStartedAtMs: rec.canaryStartedAtMs, inFlightCount: 0, status, observations: tag(obs, rec.canary_session_id) } });
    w(ac, { 'fa-1': 'corrupt' });
    assert.deepEqual((await run(drain('CANARY_DRAINING', ordOf(100)), N1))[1].reason, 'CANARY_STATE_INVALID');
    w(ac, {});
    assert.equal((await run(drain('CANARY_DRAINING', ordOf(100)), N1, ['--카나리회차', r0.canary_session_id, '--카나리시작', String(T0)]))[1].reason, 'CANARY_BINDING_MISMATCH');
    w(ac, { 'fa-1': r0 });
    assert.equal((await run({ canary: { ...drain('CANARY_DRAINING', ordOf(100)).canary, status: 'ROLLED_BACK' } }, N1))[1].status, 'CANARY_DRAINING');
    assert.equal(all()['fa-1'].status, 'CANARY_DRAINING');
    assert.equal((await run(drain('CANARY_DRAINING', FAIL5), N1))[1].status, 'ROLLED_BACK');
    const [c1, again] = await run({}, T0);
    assert.deepEqual([c1, again.reason, all()['fa-1'].status], [3, 'CANARY_SESSION_REUSED', 'ROLLED_BACK']);
    assert.equal((await run({}, T0 + 2 * H))[1].status, 'CANARY_ASSIMILATED');
    const now1 = all()['fa-1'];
    assert.notEqual(now1.canary_session_id, r0.canary_session_id);
    assert.deepEqual(now1.closed_sessions.map((x) => [x.canary_session_id, x.status]), [[r0.canary_session_id, 'ROLLED_BACK']]);
    assert.equal((await run(drain('CANARY_DRAINING', ordOf(100)), T0 + 3 * H))[1].reason, 'CANARY_BINDING_MISMATCH');
    const h = require(path.join(ROOT, 'tools', 'lib', 'OS잠금.js')).OS잠금(`${ac}.oslock.sqlite`), before = fs.readFileSync(ac, 'utf8');
    try { assert.deepEqual((await run({}, T0 + 5 * H, [], { canaryLockWaitMs: 100 }))[1].reason, 'CANARY_LEDGER_BUSY'); } finally { h.풀기(); }
    assert.equal(fs.readFileSync(ac, 'utf8'), before);
  });
});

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

test('[r3 GA13 · GA31] 회수 가드 소유 표식', async () => {
  await inDir('r3가드-', (dir) => {
    const lock = path.join(dir, 'l.json.lock'), g = `${lock}.reap.d`, old = (Date.now() - 10 * H) / 1000;
    fs.mkdirSync(g); fs.utimesSync(g, old, old); w(lock, `${Date.now() - 10 * H}\nother`);
    assert.equal(자율.reclaimStaleLock(lock, 1000, 0), false);
    assert.equal(fs.existsSync(g), true);
    w(path.join(g, 'owner.json'), { kind: 'synk-origin-reap-guard/v1', token: 'dead', pid: 1, t: 0 }); fs.utimesSync(g, old, old);
    assert.equal(자율.reclaimStaleLock(lock, 1000, 0), true);
    assert.deepEqual(fs.readdirSync(dir).filter((n) => n.startsWith('l.json.lock')), []);
  });
});

test('[r3 GA14 ~ GA16 · GA19 · GA29 · GA33 · GA43 · r4 GA8] D+14 배포 원본 병합', async () => {
  for (const o of [{ cards: [EXT], originalCards: [EXT] }, JSON.parse(JSON.stringify({ cards: [EXT], originalCards: [EXT, { ...EXT, title: '다른 후속' }] }))]) assert.match((await cyc(o)).decisions[0].approvalReasons.join(), /원 카드/);
  const shippedFix = { ...D14, cardId: 'Q', size: '작음', targetFiles: SAFE, deployed: true };
  for (const o of [{ cards: [EXT], originalCards: [EXT, shippedFix] }, JSON.parse(JSON.stringify({ cards: [EXT], originalCards: [EXT, { ...shippedFix, deployed: undefined, releaseId: 'r1', deployedAtMs: AT }] }))]) assert.equal((await cyc(o)).decisions[0].status, 'ADMITTED');
  assert.equal((await cyc({ reactions: re(), cards: [{ cycle: 'DEPT_UPGRADE', ...Q(), deployedAtMs: AT, title: '원본' }] })).decisions.find((d) => d.cycle === 'D14_REACTION_FOLLOWUP').status, 'ADMITTED');
  const frozen = await cyc({ reactions: re(), cards: [Q({ deployed: true, category: 'long_term_hardware' })] });
  assert.deepEqual([frozen.decisions.length, frozen.dropped.some((d) => /FROZEN/.test(d.reason))], [0, true]);
  const ab = { reactions: ['A', 'B'].map((id) => ({ id, verdict: '수정', deployedAtMs: AT })), originalCards: ['A', 'B'].map((id) => ({ id, size: '작음', targetFiles: SAFE })) };
  const two = 자율.planD14Followup({ ...ab, now: N1 });
  assert.deepEqual(two.map((p) => [p.cardId, p.title]), [['A', 'A 병목 교정'], ['B', 'B 병목 교정']]);
  assert.notEqual(two[0].key, two[1].key);
  assert.deepEqual((await cyc(ab)).decisions.map((d) => [d.ledger_key, d.status]), [[`D14:A:${AT}:FIX`, 'ADMITTED'], [`D14:B:${AT}:FIX`, 'ADMITTED']]);
  const store = 자율.createMemoryStore();
  const sig = async (s) => (await cyc({ store, reactions: re({ signature: 'fixed' }), originalCards: [Q({ signature: s })] })).decisions[0];
  const a = await sig('tools/오리진판.js');
  assert.deepEqual(a.signatures, ['fixed', 'tools/오리진판.js']);
  assert.deepEqual([a.status, (await sig('tools/lib/오리진선점.cjs')).status, (await sig('tools/lib/오리진선점.cjs')).status], ['APPROVAL_REQUIRED', 'APPROVAL_REQUIRED', 'DUPLICATE_REPLAY']);
});

test('[r3 A2 · A3 · GA17 · GA18 · GA20 · GA30 · GA42 · r4 GA9 ~ GA11 · CA1] 브리핑 이월 · 옛 지문', async () => {
  const d14s = (r) => r.decisions.filter((d) => d.cycle === 'D14_REACTION_FOLLOWUP').map((d) => d.status), next = { now: N1 + 24 * H };
  const s1 = mem({ '2026-12-09': { owner_briefing: ['a', 'b', 'c'], owner_briefing_deferred: [RAW] } });
  const r1 = await cyc({ store: s1, reactions: re(), originalCards: BIG });
  assert.deepEqual([r1.decisions.map((d) => d.status), s1.count('2026-12-10', 'owner_briefing')], [['APPROVAL_REQUIRED'], 1]);
  for (const k of [RAW, v1Key(), v1Key({ signature: null, resolved: SAFE })]) {
    const r2 = await cyc({ store: full({ '2026-12-09': { owner_briefing: ['x', 'y', 'z'], owner_briefing_deferred: [k] }, '2026-12-10': { owner_briefing: ['d', 'e'] } }), cards: [NEWBIG], reactions: re(), originalCards: BIG });
    assert.deepEqual(r2.decisions.map((d) => [d.cycle, d.status]), [['D14_REACTION_FOLLOWUP', 'APPROVAL_REQUIRED'], ['DEPT_UPGRADE', 'APPROVAL_REQUIRED_DEFERRED']], k);
    if (k === RAW) continue;
    const s3 = mem({ '2026-12-01': { owner_briefing: [k] } });
    assert.deepEqual([d14s(await cyc({ store: s3, reactions: re(), originalCards: BIG })), s3.count('2026-12-10', 'owner_briefing')], [['DUPLICATE_REPLAY'], 0], k);
  }
  for (const o of [{ sendsUserDataExternal: true }, { targetFiles: ['tools/오리진판.js'] }, { targetFiles: ['tools/새파일.js'] }]) {
    assert.deepEqual(d14s(await cyc({ store: mem({ '2026-12-01': { owner_briefing: [RAW] } }), reactions: re(o), originalCards: BIG })), ['APPROVAL_REQUIRED'], JSON.stringify(o));
    for (const again of [{ reactions: re(o), originalCards: BIG }, {}]) {
      const st = full({ '2026-12-01': { owner_briefing: [RAW] } });
      assert.deepEqual(d14s(await cyc({ store: st, reactions: re(o), originalCards: BIG })), ['APPROVAL_REQUIRED_DEFERRED']);
      assert.deepEqual(d14s(await cyc({ store: st, ...next, ...again })), ['APPROVAL_REQUIRED'], JSON.stringify([o, again]));
    }
  }
  const st = full();
  await cyc({ store: st, reactions: re({ sendsUserDataExternal: true }), originalCards: BIG });
  const both = (await cyc({ store: st, ...next, reactions: re(), originalCards: BIG })).decisions;
  assert.deepEqual(both.map((d) => [d.status, d.sendsUserDataExternal === true]).sort(), [['APPROVAL_REQUIRED', false], ['APPROVAL_REQUIRED', true]]);
});

test('[r3 GA21 · GA44] 대표번호는 결정 로그에 남지 않는다', async () => {
  const s = 자율.sanitizeMetrics({ internal_ops_metrics: ['1522-1234', '15221234', '1661-1234', '1800 1234', '1544.1234', '1796927657', 'v20261210'].map((task_signature) => ({ task_signature })) });
  assert.deepEqual(s.internal.map((x) => x.task_signature), ['1796927657', 'v20261210']);
  await inDir('r3로그-', async (dir, p) => {
    const repo = p('r'), inp = p('in.json'), card = { cycle: 'DEPT_UPGRADE', dept: 'SHIFT', size: '큼' };
    fs.mkdirSync(repo);
    w(inp, { cards: [{ ...card, title: '문의 1522-1234' }, { ...card, title: '대표 16611234' }, { ...card, title: '정상 카드' }] });
    assert.equal(await 자율.main(['돌리기', '--입력', inp], { log: () => {}, env: { SYNK_ORIGIN_AUTONOMY_LEDGER: p('led.json') }, now: T0, repo }), 0);
    const logDir = path.join(repo, '.tmp', '오리진', '자율엔진'), text = fs.readdirSync(logDir).map((f) => fs.readFileSync(path.join(logDir, f), 'utf8')).join('');
    assert.match(text, /정상 카드/);
    assert.doesNotMatch(text, /1522|16611234/);
    assert.equal((text.match(/pii_value/g) || []).length, 2);
  });
});
// ── B2 v2 1차 검수 P1 회귀(2026-12-11) ──
const fu = (open, obs, o = {}, ac = {}, c = cand()) => ev(c, { bench: null, now: N1, canary: { assimilation_id: 'fa-1', canary_session_id: open.canary_session_id, canaryStartedAtMs: open.canaryStartedAtMs, canary_bundle_sha256: open.canary_bundle_sha256, inFlightCount: 0, observations: obs }, activeCanary: acOf(open, ac), ...o });
const DR = { ...REF, status: 'CANARY_DRAINING', inFlightCount: 0, canaryStartedAtMs: T0 };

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

test('[B2v2 GC6 ~ GC12 · CC1] 흡수 — 외부 경유 링크 · 판본 지문 · 원자료 지문 · 등록 이력 · 공백 ID · 원장 현역 판본 · 미래 시작', async () => {
  await inDir('b2v2링크-', (dir, p) => {
    fs.mkdirSync(p('r', 'docs'), { recursive: true }); fs.mkdirSync(p('r', 'work')); fs.mkdirSync(p('o')); w(p('r', 'docs', 'x.md'), 'x');
    if (link(p('r', 'docs'), p('o', 'back')) && link(p('o'), p('r', 'work', 'al'))) assert.deepEqual(흡수.resolveTargetRealRel('work/al/back/x.md', p('r')), { ok: false, escaped: true, realRel: null }, 'GC6');
  });
  assert.notEqual(흡수.benchmarkApprovalFingerprint(cand()), 흡수.benchmarkApprovalFingerprint(cand({ candidate_version: 'v2' })), 'GC7');
  assert.equal(흡수.verifyBenchmarkApproval(cand({ candidate_version: undefined, benchmark_cost_cap_usd: 30 }), { kind: 'paid_benchmark_preapproval', approved_by: 'o', assimilation_id: 'fa-1', benchmark_cost_cap_usd: 30 }).ok, false);
  assert.equal(흡수.stage3Benchmark(seal({ ...bench, rawEvidenceSha256: null }), cand(), C1).reason, 'MISSING_RAW_EVIDENCE_SHA256', 'GC8');
  assert.equal(흡수.stage1Radar(cand({ baseline_champion_id: 'champ-1 ' })).reason, 'UNTRIMMED_ID_SCHEMA', 'CC1');
  assert.equal(흡수.stage4Route(cand(), bench, null, { currentChampionId: 'champ-1' }).reason, 'BENCH_BINDING_MISMATCH', 'CC1 — 확인된 현역 판본 없이 열지 않는다');
  await inDir('b2v2원장-', async (dir, p) => {
    const led = p('l.json');
    w(led, { active: null });
    assert.equal(ev(ic, { bench: ib, currentChampionId: null, championRegistryFile: led }).reason, 'UNVERIFIED_BASELINE_CHAMPION', 'GC9');
    w(led, { active: null, registered: [] });
    assert.equal(ev(ic, { bench: ib, currentChampionId: null, championRegistryFile: led }).status, 'CANARY_ASSIMILATED');
    w(led, { active: 'champ-1', active_version: 'c2', champions: ['champ-1'] });
    assert.equal(ev(cand(), { championRegistryFile: led }).reason, 'BENCH_BINDING_MISMATCH', 'CC1 — 원장 현역 c2');
    const pend = ev(cand({ requires_paid_contract: true }));
    assert.equal(흡수.verifyPendingApproval(pend, { currentChampionId: 'champ-1', currentChampionVersion: 'c1', championRegistryFile: led, approvedBundleSha256: pend.approval_bundle_sha256, ownerApproval: ownerOk(pend), ownerSecret: 'owner' }).action, 'reset_or_reject', 'GC10');
    // GC11 — --저장소의 기본 챔피언 원장 · 카나리 원장
    const B = p('B'), cf = p('c.json'), out = [];
    fs.mkdirSync(path.join(B, '.tmp', '기술흡수'), { recursive: true }); w(path.join(B, '.tmp', '기술흡수', '챔피언원장.json'), { active: 'champ-1', active_version: 'c1', champions: ['champ-1'] });
    w(cf, { candidate: cand(), bench });
    assert.equal(await 흡수.main([cf, '--저장소', B, '--json'], { log: (x) => out.push(x), now: T0 }), 0, out.join());
    assert.ok(fs.existsSync(path.join(B, '.tmp', '기술흡수', '활성카나리.json')));
  });
  const fut = ev(cand(), { canaryStartedAtMs: T0 + H });
  assert.deepEqual([fut.status, fut.reason], ['CANARY_STATE_INVALID', 'INVALID_CANARY_STARTED_AT'], 'GC12');
});

test('[B2v2 C1 · C2 · GC13 ~ GC24] 흡수 카나리 — 원장 기준 후속 판정 · 단방향 상태 · 회차 유일 · 누적 관측 · 정렬', async () => {
  const open = ev(cand()), sid = open.canary_session_id;
  assert.equal(fu(open, tag(FAIL5, sid)).status, 'ROLLED_BACK', 'GC14 — 벤치 없이도 봉인 회차로 롤백');
  const paid = cand({ requires_paid_contract: true }), pend = ev(paid), po = ev(paid, { ownerApproval: ownerOk(pend), ownerSecret: 'owner' });
  assert.equal(fu(po, tag(FAIL5, po.canary_session_id), {}, {}, paid).status, 'ROLLED_BACK', 'C1 · GC15 — 승인 재제출 없이 롤백');
  for (const o of [{ currentChampionVersion: 'c2' }, { currentChampionId: 'champ-2' }]) {
    const r = fu(open, tag(ordOf(10), sid), o, { baseline_champion_version: 'c1' });
    assert.deepEqual([r.status, r.restore], ['ROLLED_BACK', 'champ-1'], `C1 — 진행 중 현역 변경 ${JSON.stringify(o)}`);
  }
  assert.equal(fu(open, tag(FAIL5, sid), {}, { status: 'ACTIVE_ASSIMILATED' }).status, 'ACTIVE_ASSIMILATED', 'GC16 — 종결 고정');
  assert.equal(fu(open, ordOf(100), { assignedTraceIdsBySession: { [sid]: IDS } }, { status: 'CANARY_DRAINING' }).status, 'ACTIVE_ASSIMILATED', 'GC19');
  assert.equal(fu(open, [...tag(FAIL5, sid), { traceId: 'x', finalized: false, ok: true, observedAtMs: T0 - 5 }]).status, 'ROLLED_BACK', 'GC23');
  const legacy = fu(open, tag(FAIL5, sid), {}, { previous_champion_ref: undefined });
  assert.deepEqual([legacy.status, legacy.restore], ['ROLLED_BACK', null], 'GC24');
  const timed = obsOf(100).map((o, i) => ({ ...o, observedAtMs: T0 + 1 + i, ...(i === 50 ? { seq: 7 } : {}) }));
  assert.deepEqual([흡수.canaryEvaluate({ ...DR, observations: timed }, T0 + H).status, 흡수.canaryEvaluate({ ...DR, observations: timed }, T0 + H).total], ['ACTIVE_ASSIMILATED', 100], 'GC20');
  const pair = [{ traceId: 't19', finalized: true, ok: false, observedAtMs: T0 + 50 }, { traceId: 't20', finalized: true, ok: true, observedAtMs: T0 + 50 }];
  const mk = (pp) => [...obsOf(19).map((o, i) => ({ ...o, observedAtMs: T0 + 1 + i })), ...pp, ...obsOf(101).slice(21).map((o, i) => ({ ...o, observedAtMs: T0 + 100 + i }))];
  // GC21 — 순번 없는 동시각 실패는 bucket 0(맨 앞)이라 도착 순서와 무관하게 N=20 시점 1/20 = 5.0%로 롤백(1/21 우회 차단)
  for (const pp of [pair, [...pair].reverse()]) {
    const r = 흡수.canaryEvaluate({ ...DR, status: 'CANARY_ASSIMILATED', observations: mk(pp) }, T0 + H);
    assert.deepEqual([r.status, r.reason], ['ROLLED_BACK', 'N=20에서 오류율 ≥ 5.0%(1/20)'], 'GC21');
  }
  assert.notEqual(흡수.canaryEvaluate({ ...DR, status: 'CANARY_ASSIMILATED', observations: ordOf(100, [99]) }, T0 + 80 * H).status, 'ROLLED_BACK', 'GC22');
  await inDir('b2v2cli-', async (dir, p) => {
    const led = p('l.json'), ac = p('ac.json'), cf = p('c.json'), out = [];
    w(led, { active: 'champ-1', active_version: 'c1', champions: ['champ-1'] });
    const run = async (body, now, ...more) => { w(cf, body); const code = await 흡수.main([cf, '--챔피언원장', led, '--카나리원장', ac, '--json', ...more], { log: (x) => out.push(x), now }); return [code, JSON.parse(out.pop())]; };
    assert.equal((await run({ candidate: cand(), bench }, T0, '--카나리회차', 'S1'))[0], 0);
    assert.equal((await run({ candidate: cand({ assimilation_id: 'fa-2' }), bench: seal(bench, 'fa-2') }, T0 + 1, '--카나리회차', 'S1'))[1].reason, 'CANARY_SESSION_REUSED', 'GC13');
    const [c3, r3] = await run({ candidate: cand(), bench }, T0 + H);
    assert.deepEqual([c3, r3.reason, r3.canary_session_id], [0, 'CANARY_ALREADY_ACTIVE', 'S1'], 'C2 · GC17');
    const rec = JSON.parse(fs.readFileSync(ac, 'utf8'))['fa-1'];
    assert.deepEqual([rec.canary_session_id, rec.closed_sessions], ['S1', undefined]);
    const cn = (obs) => ({ candidate: cand(), canary: { assimilation_id: 'fa-1', canary_session_id: 'S1', canaryStartedAtMs: T0, canary_bundle_sha256: rec.canary_bundle_sha256, inFlightCount: 1, observations: tag(obs, 'S1') } });
    assert.equal((await run(cn(ordOf(19, [0])), T0 + H))[1].status, 'CANARY_ASSIMILATED');
    assert.equal((await run(cn(ordOf(119).slice(19)), T0 + 2 * H))[1].status, 'ROLLED_BACK', 'GC18 — 누적 20번째 1/20');
    assert.equal(JSON.parse(fs.readFileSync(ac, 'utf8'))['fa-1'].status, 'ROLLED_BACK');
  });
});

test('[B2v2 D1 ~ D3 · GD1 ~ GD11] 자율엔진 — 원 카드 범위 · 목록 칸 모양 · repo 전달 · 재배포 대조 · 지문 범위 · 키 PII · 괄호 번호 · 브리핑 키', async () => {
  assert.equal(자율.sanitizeMetrics({ internal_ops_metrics: ['상담 (02) 555-0123', '(031)123-4567', 'ok'].map((task_signature) => ({ task_signature })) }).internal.length, 1, 'GD7');
  const card = { cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: 't', size: '작음', targetFiles: SAFE };
  const r6 = await cyc({ cards: [{ ...card, key: 'abc01012345678def' }] });
  assert.deepEqual([r6.decisions.length, r6.dropped.some((x) => x.why === 'pii_value')], [0, true], 'GD6');
  for (const signatures of ['packages/origin-kernel/src/board-bridge.mjs', [{ file: 'x' }]]) assert.equal((await cyc({ cards: [{ ...card, key: 'k1', signatures }] })).decisions.length, 0, 'D2');
  const d1 = (await cyc({ reactions: re({ targetFiles: SAFE }), originalCards: [{ cardId: 'Q', size: '작음', deployed: true }] })).decisions[0];
  assert.deepEqual([d1.unverifiedScope, d1.status], [true, 'APPROVAL_REQUIRED'], 'D1');
  assert.equal(자율.planD14Followup({ reactions: re(), originalCards: [Q({ deployedAtMs: AT - 19 * 24 * H })], now: N1 })[0].unverifiedScope, true, 'GD1');
  assert.equal(자율.planD14Followup({ reactions: re(), originalCards: [Q({ deployedAtMs: AT })], now: N1 })[0].unverifiedScope, undefined);
  assert.notEqual(자율.cardSpecSha256({ cycle: 'X', key: 'k', signatures: ['a'] }), 자율.cardSpecSha256({ cycle: 'X', key: 'k', signatures: ['b'] }), 'GD3');
  const d4 = (await cyc({ cards: [{ ...card, requiresPaidContract: true }] })).decisions[0];
  assert.deepEqual([d4.resolvedScope, d4.approval_bundle_sha256], [SAFE, 자율.approvalBundleSha256(d4)], 'GD4');
  const two = (await cyc({ cards: ['sig-a', 'sig-b'].map((signature) => ({ ...EXT, requiresPaidContract: true, signature })), originalCards: [Q({ deployed: true })] })).decisions;
  assert.deepEqual(two.map((x) => x.status), ['APPROVAL_REQUIRED', 'APPROVAL_REQUIRED'], 'GD9');
  assert.equal((await cyc({ cards: [{ ...card, deployed: true }] })).decisions.length, 0, 'GD10');
  const g11 = (await cyc({ cards: [{ ...card, cardId: 'Q', releaseId: 'r1', deployedAtMs: AT }, EXT] })).decisions; // r2 GA22 — 같은 종류 식별자(배포 시각)가 실제로 일치해야 같은 배포
  assert.deepEqual(g11.map((x) => [x.status, x.unverifiedScope]), [['ADMITTED', undefined]], 'GD11');
  await inDir('b2v2자율-', async (dir, p) => {
    for (const d of [['docs', '오리진'], ['work']]) fs.mkdirSync(p(...d), { recursive: true });
    w(p('work', 'a.js'), '');
    {
      const swap = async () => { rm(p('work')); link(p('docs', '오리진'), p('work')); return 1; };
      const d5 = (await cyc({ repo: dir, comprehension: swap, cards: [{ ...card, targetFiles: ['work/a.js'] }] })).decisions[0];
      assert.deepEqual([d5.status, d5.reason], ['APPROVAL_REQUIRED_DEFERRED', 'SCOPE_CHANGED_DURING_PREFLIGHT'], 'GD5');
    }
    fs.mkdirSync(p('g', '.git'), { recursive: true });
    await assert.rejects(자율.runAutonomyCycle({ env: {}, now: N1, repo: p('g'), comprehension: () => 1 }), (e) => e.code === 'AUTONOMY_LEDGER_GIT_UNAVAILABLE', 'D3 · GD12 — 지정 repo의 원장');
  });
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

// ── B2 v2 r2 Part 3 — 오리진자율엔진(GA10 ~ GA12 · GA22 ~ GA25 · CA5) 회귀 ──
{
const N1 = Date.parse('2026-12-10T01:00:00Z'), AT = N1 - 20 * 24 * H, SAFE = ['tools/수요스캔/릴스.js'];
const cyc = (o) => 자율.runAutonomyCycle({ env: {}, now: N1, store: 자율.createMemoryStore(), comprehension: () => 1, ...o });
const mem = (days) => 자율.createMemoryStore({ schema: 'x', days });
const jlink = (t, at) => { try { fs.symlinkSync(t, at, 'junction'); return true; } catch { return false; } };
const card = { cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: 't', size: '작음', targetFiles: SAFE };
const re = (o = {}) => [{ cardId: 'Q', verdict: '수정', deployedAtMs: AT, ...o }], Q = (o) => ({ cardId: 'Q', size: '작음', targetFiles: SAFE, ...o });
const sha16 = (o) => 자율.approvalBundleSha256(o).slice(0, 16);

test('[B2v2 r2 Part3 GA10 ~ GA12 · GA22 ~ GA25 · CA5] 자율엔진 — 해석 경로 PII · 옛 예약 키 · 검문 중 범위 변경 이월 · 배포 식별자 · 이월 키 PII · V1 signature · 배포 원본 재진입', async () => {
  // GA10 — 링크 뒤 실제 파일명에 전화번호가 있으면 결정에 남기지 않는다
  const d = tmp('r2p3-');
  try {
    fs.mkdirSync(path.join(d, 'p010-1234-5678'), { recursive: true }); fs.mkdirSync(path.join(d, 'work'));
    if (jlink(path.join(d, 'p010-1234-5678'), path.join(d, 'work', 'cur'))) {
      const r = await cyc({ repo: d, cards: [{ ...card, key: 'k10', targetFiles: ['work/cur/a.js'] }] });
      assert.deepEqual([r.decisions.length, r.dropped.some((x) => x.why === 'pii_value'), JSON.stringify(r).includes('5678')], [0, true, false], 'GA10');
    }
    // GA12 — 검문 중 범위가 바뀌면 최신 스펙으로 이월 원장에 남고 다음 회차 오너 브리핑으로 올라온다
    fs.mkdirSync(path.join(d, 'docs', '오리진'), { recursive: true }); fs.mkdirSync(path.join(d, 'w2')); fs.writeFileSync(path.join(d, 'w2', 'a.js'), '');
    const swap = async () => { rm(path.join(d, 'w2')); jlink(path.join(d, 'docs', '오리진'), path.join(d, 'w2')); return 1; };
    const st = 자율.createMemoryStore();
    const r1 = await cyc({ repo: d, store: st, comprehension: swap, cards: [{ ...card, key: 'k12', targetFiles: ['w2/a.js'] }] });
    if (r1.decisions[0]?.reason === 'SCOPE_CHANGED_DURING_PREFLIGHT') {
      const specs = Object.values(st.snapshot().days).flatMap((v) => v.owner_briefing_deferred_spec || []).map((x) => JSON.parse(x));
      assert.deepEqual([specs.length, specs[0].p.unverifiedScope, specs[0].p.touchesSanctuary, specs[0].keyGenerated], [1, true, true, false], 'GA12 이월 기록');
      const r2 = await cyc({ repo: d, store: st, now: N1 + 24 * H });
      assert.deepEqual(r2.decisions.map((x) => [x.key, x.status]), [['k12', 'APPROVAL_REQUIRED']], 'GA12 다음 회차 브리핑');
    }
  } finally { rm(d); }
  // GA11 · CA5 — 바깥 카드 예약 키는 resolvedScope 이전 지문이라 옛 원장의 완료 기록을 찾는다(승인 지문은 resolvedScope 봉인 그대로)
  const dp = (await cyc({ cards: [{ ...card, key: 'k11', requiresPaidContract: true }] })).decisions[0];
  const oldLedgerKey = `DEPT_UPGRADE:k11:${sha16({ ...dp, resolvedScope: undefined })}`;
  assert.deepEqual([dp.ledger_key, dp.approval_bundle_sha256], [oldLedgerKey, 자율.approvalBundleSha256(dp)], 'GA11 · CA5 키');
  const old = mem({ '2026-12-01': { owner_briefing: [oldLedgerKey] } });
  assert.deepEqual([(await cyc({ store: old, cards: [{ ...card, key: 'k11', requiresPaidContract: true }] })).decisions[0].status, old.count('2026-12-10', 'owner_briefing')], ['DUPLICATE_REPLAY', 0], 'GA11 옛 원장 완료 기록');
  const deferredOld = mem({ '2026-12-09': { owner_briefing: ['a', 'b', 'c'], owner_briefing_deferred: [oldLedgerKey] }, '2026-12-10': { owner_briefing: ['d', 'e'] } });
  const rk = (await cyc({ store: deferredOld, cards: [{ ...card, key: 'k99', title: '먼저 온 새 카드', requiresPaidContract: true }, { ...card, key: 'k11', requiresPaidContract: true }] })).decisions;
  assert.deepEqual(rk.map((x) => [x.key, x.status]), [['k11', 'APPROVAL_REQUIRED'], ['k99', 'APPROVAL_REQUIRED_DEFERRED']], 'CA5 이월 순위');
  // GA22 — 종류가 다른 배포 식별자끼리는 같은 배포로 추정하지 않는다
  const plan = (r, o) => 자율.planD14Followup({ reactions: re(r), originalCards: [Q(o)], now: N1 })[0].unverifiedScope;
  assert.deepEqual([plan({}, { releaseId: 'r1' }), plan({ releaseId: 'r1' }, { deployedAtMs: AT - H }), plan({}, { releaseId: 'r1', deployedAtMs: AT }), plan({ releaseId: 'r1' }, { releaseId: 'r1' }), plan({ releaseId: 'r2' }, { releaseId: 'r1', deployedAtMs: AT })], [true, true, undefined, undefined, true], 'GA22');
  // GA23 — 이월 복원 키는 keyGenerated: true로 저장된 것만 PII 검사에서 뺀다
  const ext = (flag) => mem({ '2026-12-09': { owner_briefing_deferred: ['bk'], owner_briefing_deferred_spec: [JSON.stringify({ briefKey: 'bk', ledgerKey: 'lk', ...(flag === undefined ? {} : { keyGenerated: flag }), p: { cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: 't', size: '큼', key: 'abc01012345678def' } })] } });
  for (const [flag, n] of [[undefined, 0], [false, 0], [true, 1]]) {
    const r = await cyc({ store: ext(flag) });
    assert.deepEqual([r.decisions.length, r.dropped.some((x) => x.why === 'pii_value')], [n, n === 0], `GA23 ${flag}`);
  }
  const fullSt = mem({ '2026-12-10': { owner_briefing: ['a', 'b', 'c'] } });
  await cyc({ store: fullSt, cards: [{ cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: '키 없는 큰 일', size: '큼' }, { cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: '키 있는 큰 일', size: '큼', key: 'given' }] });
  assert.deepEqual(fullSt.snapshot().days['2026-12-10'].owner_briefing_deferred_spec.map((x) => JSON.parse(x).keyGenerated), [true, false], 'GA23 저장');
  // GA24 — 옛 V1 이월 건 A(경로형 signature)와 오늘 B(signature 없음)는 V1 키가 같아도 다른 범위다
  const B = { cycle: 'DEPT_UPGRADE', dept: 'SHIFT', title: 'v1', size: '큼', key: 'kv1' };
  const v1 = (lk) => `${lk}:${sha16({ size: '큼', targetFiles: null, newFiles: null, unverifiedScope: null, touchesSanctuary: false, requiresPaidContract: null, newPaidContract: null, sendsUserDataExternal: null })}`;
  const lk = (await cyc({ cards: [B] })).decisions[0].ledger_key;
  const seedA = (A) => mem({ '2026-12-09': { owner_briefing_deferred: [v1(lk)], owner_briefing_deferred_spec: [JSON.stringify({ briefKey: v1(lk), ledgerKey: lk, legacyBriefKeyV2: null, legacyBriefKeyV1: null, keyGenerated: true, p: A })] } });
  assert.equal((await cyc({ store: seedA({ ...B, signature: SAFE[0] }), cards: [B] })).decisions.filter((x) => x.status === 'APPROVAL_REQUIRED').length, 2, 'GA24 범위 다름');
  assert.equal((await cyc({ store: seedA(B), cards: [B] })).decisions.length, 1, 'GA24 같은 범위는 한 건');
  // GA25 — cards의 배포 완료 D14 원본은 새 후속 발의가 되지 않고, 명시적 후속 카드만 그 원본과 대조된다
  const EXT = { cycle: 'D14_REACTION_FOLLOWUP', action: 'D14_FIX', cardId: 'Q', title: '후속', size: '작음', targetFiles: SAFE, deployedAtMs: AT };
  const shipped = { ...EXT, title: '배포 원본', deployed: true };
  assert.equal((await cyc({ cards: [shipped] })).decisions.length, 0, 'GA25 원본만');
  assert.deepEqual((await cyc({ cards: [shipped, EXT] })).decisions.map((x) => [x.title, x.status]), [['후속', 'ADMITTED']], 'GA25 후속만');
});
}

{
const T0 = Date.parse('2026-12-10T00:00:00Z'), N1 = T0 + H;
const bench = seal({ sampleCount: 120, challenger: good6(0.95), champion: good6(0.9) });
const ev = (c, o = {}) => 흡수.evaluateCandidate(c, { bench, currentChampionId: 'champ-1', ...C1, now: T0, ...o });
const tag = (obs, sid) => obs.map((o) => ({ ...o, canary_session_id: sid }));
const link = (t, at) => { try { fs.symlinkSync(t, at, 'junction'); return true; } catch { return false; } };
const w = (f, v) => fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v));
const inDir = async (pre, fn) => { const d = tmp(pre); try { return await fn(d, (...x) => path.join(d, ...x)); } finally { rm(d); } };
const DR = { ...REF, status: 'CANARY_DRAINING', inFlightCount: 0, canaryStartedAtMs: T0 };
const FAIL5 = ordOf(5, [0, 1, 2, 3, 4]);
// 후속 보고 — canary 칸은 cx로, evaluateCandidate 옵션은 o로 덮는다
const fu = (open, obs, { o = {}, ac = {}, c = cand(), cx = {} } = {}) => ev(c, { bench: null, now: N1, canary: { assimilation_id: 'fa-1', canary_session_id: open.canary_session_id, canaryStartedAtMs: open.canaryStartedAtMs, canary_bundle_sha256: open.canary_bundle_sha256, inFlightCount: 0, observations: obs, ...cx }, activeCanary: acOf(open, ac), ...o });
const rehash = (b) => { const x = { ...b }; delete x.benchmarkSha256; return { ...x, benchmarkSha256: 흡수.computeBenchmarkSha256(x) }; };
const sha = (s) => require('node:crypto').createHash('sha256').update(s, 'utf8').digest('hex');
const SR = (o) => [o.status, o.reason];

test('[B2v2 r2 Part1 GA18 · CA9] 흡수 Stage 3 — 원자료 바이트 지문 · 표본 수 · 양측 집계를 직접 대조한다', async () => {
  const s3 = (b, o = {}) => 흡수.stage3Benchmark(b, cand(), { ...C1, ...o });
  assert.equal(s3(bench).ok, true, '원자료와 맞는 벤치는 통과');
  assert.equal(흡수.verifyRawEvidence(bench).records, 120);
  assert.equal(s3(seal({ ...bench, rawEvidenceSha256: 'e'.repeat(64) })).reason, 'RAW_EVIDENCE_SHA256_MISMATCH', '임의 hex 지문');
  const noRaw = { ...bench }; delete noRaw.rawEvidence;
  assert.equal(s3(rehash(noRaw)).reason, 'RAW_EVIDENCE_MISSING', '원자료 없이 지문만');
  const lines = bench.rawEvidence.split('\n'), short = lines.slice(0, 119).join('\n');
  assert.equal(s3(rehash({ ...bench, rawEvidence: short, rawEvidenceSha256: sha(short) })).reason, 'RAW_EVIDENCE_SAMPLE_COUNT_MISMATCH', '표본 수 불일치');
  const weak = seal({ sampleCount: 120, challenger: good6(0.9), champion: good6(0.9) }).rawEvidence;
  assert.equal(s3(rehash({ ...bench, rawEvidence: weak, rawEvidenceSha256: sha(weak) })).reason, 'RAW_EVIDENCE_AGGREGATE_MISMATCH', '도전자 축 평균이 제출 수치와 다르다');
  const fn0 = seal({ sampleCount: 120, challenger: { ...good6(0.95), highRiskFnCount: 0, highRiskFnRate: 0 }, champion: good6(0.9) }).rawEvidence;
  assert.equal(s3(rehash({ ...bench, rawEvidence: fn0, rawEvidenceSha256: sha(fn0) })).reason, 'RAW_EVIDENCE_AGGREGATE_MISMATCH', '고위험 미탐 건수가 원자료와 다르다');
  assert.equal(s3(rehash({ ...bench, rawEvidence: 'not json', rawEvidenceSha256: sha('not json') })).reason, 'RAW_EVIDENCE_UNPARSEABLE');
  // 파일 원자료 — 저장소 안 실존 파일만, 밖은 원자료 없음
  await inDir('r2원자료-', (dir, p) => {
    w(p('ev.jsonl'), bench.rawEvidence);
    const byPath = { ...bench, rawEvidencePath: 'ev.jsonl' }; delete byPath.rawEvidence;
    assert.equal(s3(rehash(byPath), { repoRoot: dir }).ok, true, '저장소 안 원자료 파일');
    assert.equal(s3(rehash({ ...byPath, rawEvidencePath: '../ev.jsonl' }), { repoRoot: dir }).reason, 'RAW_EVIDENCE_MISSING', '저장소 밖 경로');
    assert.equal(s3(rehash({ ...byPath, rawEvidencePath: 'none.jsonl' }), { repoRoot: dir }).reason, 'RAW_EVIDENCE_MISSING', '없는 파일');
  });
  assert.equal(ev(cand(), { bench: seal({ ...bench, rawEvidenceSha256: 'e'.repeat(64) }) }).reason, 'RAW_EVIDENCE_SHA256_MISMATCH', '카나리는 열리지 않는다');
});

test('[B2v2 r2 Part1 GA8 · GA17 · CA4 · A5] 흡수 경로 — 링크를 한 단계씩 실제 위치로 따라가며 매 단계 저장소 안인지 본다', async () => {
  await inDir('r2링크-', (dir, p) => {
    fs.mkdirSync(p('r', 'deep', 'nest'), { recursive: true }); w(p('r', 'file'), 'f');
    if (link(p('r', 'deep', 'nest'), p('r', 'alias'))) assert.deepEqual(흡수.resolveTargetRealRel('alias/../../file', p('r')), { ok: true, escaped: false, realRel: 'file' }, 'GA8 — 저장소 안 링크 뒤 `..`는 실제 폴더에서 접는다');
  });
  await inDir('r2밖경유-', (dir, p) => {
    fs.mkdirSync(p('R', 'sub'), { recursive: true }); w(p('R', 'a'), 'a');
    if (link(p('R', 'sub'), p('back')) && link(p('back'), p('R', 'al'))) {
      assert.equal(흡수.resolveTargetRealRel('al/../R/a', p('R')).escaped, true, 'GA17 — 저장소 밖 링크(/p/back)를 거치면 마지막 위치가 안이어도 거절');
      assert.equal(흡수.resolveTargetRealRel(`${p('back')}/../R/a`, p('R')).escaped, true, 'GA17 — 절대 경로로 밖 링크를 지나도 거절');
    }
  });
  await inDir('r2조상정션-', (dir, p) => {
    fs.mkdirSync(p('real', 'r', 'docs'), { recursive: true }); w(p('real', 'r', 'docs', 'x.md'), 'x');
    if (link(p('real'), p('j')) && link(path.join(p('j'), 'r', 'docs'), p('real', 'r', 'al'))) {
      assert.deepEqual(흡수.resolveTargetRealRel('al/x.md', p('j', 'r')), { ok: true, escaped: false, realRel: 'docs/x.md' }, 'CA4 — 저장소 조상 정션을 지나는 절대 링크도 저장소 안이면 받는다');
      assert.equal(흡수.resolveTargetRealRel('docs/x.md', p('j', 'r')).realRel, 'docs/x.md', 'CA4 — 정션 경로로 준 저장소');
    }
  });
});

test('[B2v2 r2 Part1 GA1 · GA2 · CA8 · A3] 흡수 카나리 봉인 — 후속 응답은 개시 봉인값만 믿고, 봉인과 다른 후보 · 봉인 없는 회차는 승격하지 않는다', () => {
  const open = ev(cand()), sid = open.canary_session_id, drain = { ac: { status: 'CANARY_DRAINING' } };
  assert.deepEqual([open.canary_seal.seal_schema_version, open.canary_seal.distillation_allowed, open.canary_seal.bundle_sha256], [흡수.CANARY_SEAL_SCHEMA_VERSION, false, open.canary_bundle_sha256]);
  const ok = fu(open, tag(ordOf(100), sid), drain);
  assert.deepEqual([ok.status, ok.distillation_allowed], ['ACTIVE_ASSIMILATED', false]);
  // GA2 — 후속 입력에서 약관 미검증 · 역증류 허용으로 바꿔 와도 봉인과 다르면 거절, 응답은 봉인값(false)
  const flip = fu(open, tag(ordOf(100), sid), { ...drain, c: cand({ license_and_tos_verified: false, distillation_allowed: true }) });
  assert.deepEqual([flip.status, flip.reason, flip.distillation_allowed], ['CANARY_STATE_INVALID', 'CANARY_CANDIDATE_MISMATCH', false]);
  // CA8 — 약관 칸 없이 허용만 적은 최소 후보 — 응답의 역증류 허용은 봉인값
  const bare = fu(open, tag(ordOf(100), sid), { ...drain, c: { assimilation_id: 'fa-1' } });
  assert.deepEqual([bare.status, bare.distillation_allowed], ['ACTIVE_ASSIMILATED', false]);
  const dOpen = ev(cand({ distillation_allowed: true }));
  assert.equal(fu(dOpen, tag(ordOf(100), dOpen.canary_session_id), { ...drain, c: { assimilation_id: 'fa-1' } }).distillation_allowed, true, '개시 때 Stage 1로 확인한 허용은 그대로');
  // GA1 — 대상 파일 · 유료 플래그가 봉인과 다른 후속 후보
  for (const c of [cand({ target_files: ['tools/수요스캔/릴스.js'] }), cand({ requires_paid_contract: true }), cand({ candidate_version: 'v2' })]) assert.deepEqual(SR(fu(open, tag(ordOf(100), sid), { ...drain, c })), ['CANARY_STATE_INVALID', 'CANARY_CANDIDATE_MISMATCH']);
  // GA1 — 봉인 없는(구판) 회차는 벤치를 빼도 승격하지 않고, 지금 판 벤치로 묶음 지문을 증명하면 승격
  const noSeal = fu(open, tag(ordOf(100), sid), { ac: { status: 'CANARY_DRAINING', canary_seal: undefined } });
  assert.deepEqual([noSeal.status, noSeal.reason.split(' ')[0]], ['CANARY_DRAINING', 'CANARY_SEAL_UNVERIFIED']);
  assert.equal(fu(open, tag(ordOf(100), sid), { ac: { status: 'CANARY_DRAINING', canary_seal: undefined }, o: { bench } }).status, 'ACTIVE_ASSIMILATED');
  // 구판 지문 회차 — 벤치가 있으면 롤백(구판 승격 차단), 없어도 승격 없음
  const gate = 흡수.stage3Benchmark(bench, cand(), C1).gate, old = 흡수.approvalBundleSha256(cand(), bench, gate, ROOT, 1);
  const legacy = { ...open, canary_bundle_sha256: old, canary_seal: undefined };
  assert.notEqual(fu(legacy, tag(ordOf(100), sid), drain).status, 'ACTIVE_ASSIMILATED', 'GA1 벤치 생략');
  assert.equal(fu(legacy, tag(ordOf(100), sid), { ...drain, o: { bench } }).status, 'ROLLED_BACK', 'GA1 벤치 있음');
  // 봉인 지문이 원장 묶음 지문과 다르면 봉인 없음과 같다
  assert.notEqual(fu(open, tag(ordOf(100), sid), { ac: { status: 'CANARY_DRAINING', canary_seal: { ...open.canary_seal, bundle_sha256: 'f'.repeat(64) } } }).status, 'ACTIVE_ASSIMILATED');
});

test('[B2v2 r2 Part1 GA3 · GA14 · CA1 · CA7 · A4] 흡수 카나리 — 현역 미확인은 바뀜이 아니라 비종결 보류, 판본 미확인은 승격 차단', async () => {
  const open = ev(cand()), sid = open.canary_session_id, drain = { status: 'CANARY_DRAINING' };
  const none = fu(open, tag(ordOf(10), sid), { o: { currentChampionId: null, currentChampionVersion: null } });
  assert.deepEqual(SR(none), ['BLOCKED', 'CHAMPION_STATE_UNVERIFIED'], 'CA1 — 현역 인자 · 원장 모두 없으면 ROLLED_BACK이 아니다');
  assert.equal(fu(open, tag(FAIL5, sid), { o: { currentChampionId: null, currentChampionVersion: null } }).status, 'ROLLED_BACK', '이 회차 관측으로 난 롤백은 그대로');
  assert.deepEqual(SR(fu(open, tag(ordOf(100), sid), { ac: drain, o: { currentChampionVersion: null } })), ['BLOCKED', 'CHAMPION_STATE_UNVERIFIED'], 'GA3 — 같은 ID인데 현역 판본 미확인이면 승격하지 않는다');
  assert.deepEqual(SR(fu(open, tag(ordOf(100), sid), { ac: { ...drain, baseline_champion_version: undefined } })), ['BLOCKED', 'CHAMPION_STATE_UNVERIFIED'], 'GA14 — 개시 판본 없는 옛 원장');
  assert.deepEqual(SR(fu(open, [], { ac: drain, o: { currentChampionVersion: 'c2' } })).slice(0, 1), ['ROLLED_BACK'], '증명된 판본 변경은 롤백');
  await inDir('r2현역-', async (dir, p) => {
    const led = p('l.json');
    w(led, '{');
    assert.deepEqual(SR(fu(open, tag(ordOf(100), sid), { ac: drain, o: { championRegistryFile: led } })), ['BLOCKED', 'CHAMPION_STATE_UNVERIFIED'], 'CA1 — 깨진 원장');
    w(led, { active: 'champ-1', champions: ['champ-1'] });
    assert.deepEqual(SR(fu(open, tag(ordOf(100), sid), { ac: drain, o: { championRegistryFile: led } })), ['BLOCKED', 'CHAMPION_STATE_UNVERIFIED'], 'GA3 — 원장에 현역 판본이 없다');
    w(led, { active: 'champ-1', active_version: 'c1', champions: ['champ-1'] });
    assert.equal(fu(open, tag(ordOf(100), sid), { ac: drain, o: { championRegistryFile: led } }).status, 'ACTIVE_ASSIMILATED');
    // CA7 — history만 있는 원장도 등록 이력으로 센다
    w(led, { active: null, history: [{ id: 'A' }] });
    const l = 흡수.loadRegisteredChampions(led);
    assert.deepEqual([l.historyGiven, [...l.ids]], [true, ['A']]);
    assert.equal(ev(cand({ baseline_champion_id: INIT }), { bench: seal(bench, 'fa-1', INIT), currentChampionId: null, championRegistryFile: led }).reason, 'UNVERIFIED_BASELINE_CHAMPION', 'CA7 — 과거 챔피언이 있으면 INITIAL_BASELINE 불가');
    // GA14 · CA1 — CLI: 후속 보고는 --챔피언 · 벤치 유무와 무관하게 원장으로 판정한다
    const ac = p('ac.json'), cf = p('c.json'), out = [];
    w(led, { active: 'champ-1', active_version: 'c1', champions: ['champ-1'] });
    const run = async (body, now, ...more) => { w(cf, body); const code = await 흡수.main([cf, '--카나리원장', ac, '--json', ...more], { log: (x) => out.push(x), now }); return [code, JSON.parse(out.pop())]; };
    assert.equal((await run({ candidate: cand(), bench }, T0, '--챔피언원장', led, '--카나리회차', 'S1'))[0], 0);
    const rec = () => JSON.parse(fs.readFileSync(ac, 'utf8'))['fa-1'];
    assert.equal(rec().canary_seal.seal_schema_version, 흡수.CANARY_SEAL_SCHEMA_VERSION, 'GA1 — 개시 봉인을 원장에 기록');
    const cn = (obs, inFlightCount = 1) => ({ candidate: cand(), canary: { assimilation_id: 'fa-1', canary_session_id: 'S1', canaryStartedAtMs: T0, canary_bundle_sha256: rec().canary_bundle_sha256, inFlightCount, observations: tag(obs, 'S1') } });
    const [c1, r1] = await run(cn(ordOf(10)), N1, '--챔피언원장', p('없음.json'));
    assert.deepEqual([c1, r1.status, r1.reason, rec().status], [3, 'BLOCKED', 'CHAMPION_STATE_UNVERIFIED', 'CANARY_ASSIMILATED'], 'CA1 — 원장 없는 후속 보고는 원장을 ROLLED_BACK으로 덮지 않는다');
    assert.equal(rec().observations, undefined, '보류 보고의 관측은 병합하지 않는다');
    // GA4 — 명시한 배정 원장이 없거나 기본 배정 원장이 깨졌으면 비종결 거절
    const [c4, r4] = await run(cn(ordOf(10)), N1, '--챔피언원장', led, '--배정원장', p('배정없음.json'));
    assert.deepEqual([c4, r4.status, r4.reason, rec().status], [3, 'BLOCKED', 'ASSIGNMENT_LEDGER_UNREADABLE', 'CANARY_ASSIMILATED'], 'GA4 명시 ENOENT');
    fs.mkdirSync(p('B', '.tmp', '기술흡수'), { recursive: true }); w(p('B', '.tmp', '기술흡수', '카나리배정.json'), '{');
    const [c5, r5] = await run(cn(ordOf(10)), N1, '--챔피언원장', led, '--저장소', p('B'));
    assert.deepEqual([c5, r5.reason, rec().status], [3, 'ASSIGNMENT_LEDGER_UNREADABLE', 'CANARY_ASSIMILATED'], 'GA4 기본 원장 깨짐');
    // GA5 — 드레인으로 넘긴 뒤 같은 개시를 재시도하면 새 트래픽 0
    assert.equal((await run(cn(ordOf(100)), N1, '--챔피언원장', led))[1].status, 'CANARY_DRAINING');
    const [c6, r6] = await run({ candidate: cand(), bench }, N1 + 1, '--챔피언원장', led);
    assert.deepEqual([c6, r6.status, r6.reason, r6.traffic_share], [0, 'CANARY_DRAINING', 'CANARY_ALREADY_ACTIVE', 0], 'GA5');
    // GA14 — --챔피언이 옛 값으로 남아 있어도 현역이 바뀐 후속 보고는 롤백까지 간다(벤치 없이도 · 있어도 같은 답)
    w(led, { active: 'champ-2', active_version: 'z1', champions: ['champ-1', 'champ-2'] });
    const [c7, r7] = await run(cn([], 0), N1 + 2, '--챔피언원장', led, '--챔피언', 'champ-1');
    assert.deepEqual([c7, r7.status, r7.restore, rec().status], [3, 'ROLLED_BACK', 'champ-1', 'ROLLED_BACK'], 'GA14');
  });
});

test('[B2v2 r2 Part1 GA6 · GA7] 흡수 카나리 — 손상 확정 행은 원장에 남아 승격을 막고, 다른 회차 혼입이 있어도 이 회차 롤백은 확정한다', () => {
  const open = ev(cand()), sid = open.canary_session_id;
  const m = 흡수.mergeCanaryObservations(tag(ordOf(3), sid), [{ traceId: 'bad', finalized: true, ok: 'yes', canary_session_id: sid }]);
  assert.deepEqual([m.length, m[3].malformed, 흡수.isFinalObservation(m[3])], [4, true, false], 'GA6 — 손상 행 보존');
  const kept = fu(open, [], { ac: { status: 'CANARY_DRAINING', observations: 흡수.mergeCanaryObservations(tag(ordOf(100), sid), [{ traceId: 'bad', finalized: true, ok: 'yes', canary_session_id: sid }]) } });
  assert.notEqual(kept.status, 'ACTIVE_ASSIMILATED', 'GA6 — 다음 빈 보고에서도 승격하지 않는다');
  const other = { traceId: 'o1', finalized: true, ok: true, canary_session_id: 'other', observedAtMs: T0 - 5 };
  const rb = fu(open, [...tag(FAIL5, sid), other]);
  assert.deepEqual([rb.status, rb.restore], ['ROLLED_BACK', 'champ-1'], 'GA7 — 이 회차 연속 실패 5건');
  assert.deepEqual(SR(fu(open, [...tag(ordOf(10), sid), other])), ['CANARY_STATE_INVALID', 'CANARY_BINDING_MISMATCH'], 'GA7 — 롤백이 아니면 혼입 보고는 비종결 거절');
  assert.equal(흡수.ownCanaryRows({ canary_session_id: sid, canaryStartedAtMs: T0 }, [...tag(ordOf(2), sid), other]).length, 2, 'GA7 — 원장 병합은 이 회차 행만');
});

test('[B2v2 r2 Part1 GA19 · GA20 · GA21 · CA3 · A2 · A6] 흡수 카나리 정렬 — 일부 seq는 시각으로, 동시각은 3단 버킷 전순서 · 낱건 검사, 무시간 뒤 관측은 앞 시각 하한', () => {
  const ce = (obs, o = {}, now = T0 + H) => 흡수.canaryEvaluate({ ...DR, observations: obs, ...o }, now);
  // GA19 · A6 — 성공 99건(시각 · seq) 뒤 시각만 있는 실패 1건: 공통 시각 정렬로 1/100
  const g19 = [...ordOf(99).map((o, i) => ({ ...o, observedAtMs: T0 + 1 + i })), { traceId: 't99', finalized: true, ok: false, observedAtMs: T0 + 200 }];
  const r19 = ce(g19);
  assert.deepEqual([r19.status, r19.total, r19.errors, r19.idlessFailureCount], ['ACTIVE_ASSIMILATED', 100, 1, 0], 'GA19');
  // CA3 — 동시각 50건 중 순번 없는 실패 1건은 bucket 0(맨 앞)이라 입력 순서와 무관하게 N=20에서 1/20 = 5.0%로 롤백(초반 무발생을 증명할 수 없다)
  const same = (n, errAt) => obsOf(n, errAt).map((o) => ({ ...o, observedAtMs: T0 + 10 }));
  for (const obs of [same(50, [49]), same(50, [0])]) assert.deepEqual([ce(obs, { status: 'CANARY_ASSIMILATED' }).status, ce(obs, { status: 'CANARY_ASSIMILATED' }).reason], ['ROLLED_BACK', 'N=20에서 오류율 ≥ 5.0%(1/20)'], 'CA3 1/50 fail-closed');
  // 동시각 21건 중 2건 실패는 입력 순서와 무관하게 9.5%로 롤백
  for (const obs of [same(21, [0, 1]), same(21, [19, 20]), same(21, [3, 17])]) assert.equal(ce(obs, { status: 'CANARY_ASSIMILATED' }).status, 'ROLLED_BACK', 'CA3 2/21');
  // GA20 · A2 — 같은 밀리초의 A(성공 seq 1) · B(실패 seq 2) · C(성공 seq 없음) — 배열 순서와 무관하게 같은 답(전순서)
  const pre19 = obsOf(19).map((o, i) => ({ ...o, observedAtMs: T0 + 1 + i }));
  const A = { traceId: 'tA', finalized: true, ok: true, seq: 1, observedAtMs: T0 + 50 }, B = { traceId: 'tB', finalized: true, ok: false, seq: 2, observedAtMs: T0 + 50 }, C = { traceId: 'tC', finalized: true, ok: true, observedAtMs: T0 + 50 };
  const asn = { assignedTraceIdsBySession: { S: [...IDS, 'tA', 'tB', 'tC'] }, status: 'CANARY_ASSIMILATED' };
  const perms = [[A, B, C], [A, C, B], [B, A, C], [B, C, A], [C, A, B], [C, B, A]];
  const outs = perms.map((tr) => { const r = ce([...pre19, ...tr], asn); return [r.status, r.errors, r.total]; });
  assert.ok(outs.every((x) => JSON.stringify(x) === JSON.stringify(['CANARY_ASSIMILATED', 1, 22])), `GA20 ${JSON.stringify(outs)}`);
  // 정렬 결과는 언제나 [A(bucket 1, seq 1), B(bucket 1, seq 2), C(bucket 2)] — N=20 0/20 · N=21 1/21
  const scanOf = (seq) => 흡수.scanRollbackTrip(seq.map((o) => ({ ...o })));
  assert.equal(scanOf([...pre19, A, B, C]), null, 'GA20 [A, B, C] 낱건 검사 통과');
  // A2 — 같은 시각 seq 5 중복은 순번 손상: 둘 다 bucket 0, B는 bucket 2 → N=20에서 2/20 = 10% 롤백(모든 순열)
  const pre18 = obsOf(18).map((o, i) => ({ ...o, observedAtMs: T0 + 1 + i }));
  const A5 = { traceId: 'tA', finalized: true, ok: false, seq: 5, observedAtMs: T0 + 50 }, B0 = { traceId: 'tB', finalized: true, ok: true, observedAtMs: T0 + 50 }, C5 = { traceId: 'tC', finalized: true, ok: false, seq: 5, observedAtMs: T0 + 50 };
  for (const tr of [[A5, B0, C5], [A5, C5, B0], [B0, A5, C5], [B0, C5, A5], [C5, A5, B0], [C5, B0, A5]]) {
    const r = ce([...pre18, ...tr], asn);
    assert.deepEqual([r.status, r.reason], ['ROLLED_BACK', 'N=20에서 오류율 ≥ 5.0%(2/20)'], `A2 ${tr.map((o) => o.traceId)}`);
  }
  // 정렬 비교는 실패 여부를 키로 쓰지 않는다 — 같은 시각 · 모두 seq면 seq 순서로 낱낱이 본다
  const seqd = obsOf(25, [0, 1, 2, 3, 4]).map((o, i) => ({ ...o, observedAtMs: T0 + 10, seq: i }));
  assert.equal(ce(seqd, { status: 'CANARY_ASSIMILATED' }).status, 'ROLLED_BACK', '연속 실패 5건');
  // GA21 — 순번 1~99가 72시간 뒤, 순번 100의 실패만 시각 없음 → 앞 시각을 하한으로 물려받아 1/1 롤백이 나지 않는다
  const g21 = ordOf(100, [99]).map((o, i) => (i < 99 ? { ...o, observedAtMs: T0 + 73 * H + i } : o));
  const r21 = ce(g21, { status: 'CANARY_ASSIMILATED' }, T0 + 80 * H);
  assert.notEqual(r21.status, 'ROLLED_BACK', `GA21 ${r21.reason}`);
  assert.equal(흡수.scanRollbackTrip(obsOf(30, [0, 1, 2, 3, 4]))?.at, 5, '낱건 검사 — 연속 실패 5건은 5번째 관측에서 롤백');
});
}

// ─────────────────────────────────────────────────────────────────────────────
// B2 v2 r4 — 아스트라 잔여(r3 지적표 GA1 ~ GA30) 회귀 시험
{
const T0 = Date.parse('2026-12-10T00:00:00Z'), N1 = T0 + H;
const bench = seal({ sampleCount: 120, challenger: good6(0.95), champion: good6(0.9) });
const ev = (c, o = {}) => 흡수.evaluateCandidate(c, { bench, currentChampionId: 'champ-1', ...C1, now: T0, ...o });
const tag = (obs, sid) => obs.map((o) => ({ ...o, canary_session_id: sid }));
const w = (f, v) => fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v));
const inDir = async (pre, fn) => { const d = tmp(pre); try { return await fn(d, (...x) => path.join(d, ...x)); } finally { rm(d); } };
const junction = (t, at) => { try { fs.symlinkSync(t, at, 'junction'); return true; } catch { return false; } };
const unjunction = (at) => { try { fs.unlinkSync(at); } catch { fs.rmdirSync(at); } };
const fu = (open, obs, { o = {}, ac = {}, c = cand(), cx = {} } = {}) => ev(c, { bench: null, now: N1, canary: { assimilation_id: 'fa-1', canary_session_id: open.canary_session_id, canaryStartedAtMs: open.canaryStartedAtMs, canary_bundle_sha256: open.canary_bundle_sha256, inFlightCount: 0, observations: obs, ...cx }, activeCanary: acOf(open, ac), ...o });
const SR = (o) => [o.status, o.reason];
const head = (r) => String(r.reason).split(' — ')[0];
const DR = { ...REF, status: 'CANARY_DRAINING', inFlightCount: 0, canaryStartedAtMs: T0 };
const FAIL5 = ordOf(5, [0, 1, 2, 3, 4]);
// 평가 실행 기록 없이 제출자가 원자료와 지문을 함께 꾸민 벤치(자가 증명)
const forge = (b, candidateId = 'fa-1') => {
  const raw = rawOf(b), x = { candidateVersion: 'v1', ...b, rawEvidence: raw, rawEvidenceSha256: sha256hex(raw), candidateId, baselineChampionId: 'champ-1', baselineChampionVersion: 'c1' };
  return { ...x, benchmarkSha256: 흡수.computeBenchmarkSha256(x) };
};
const ledgerRun = (p) => {
  const led = p('l.json'), ac = p('ac.json'), cf = p('c.json'), out = [];
  w(led, { active: 'champ-1', active_version: 'c1', champions: ['champ-1'] });
  const run = async (body, now, ...more) => { w(cf, body); const code = await 흡수.main([cf, '--챔피언원장', led, '--카나리원장', ac, '--json', ...more], { log: (x) => out.push(x), now }); return [code, JSON.parse(out.pop())]; };
  const rec = () => JSON.parse(fs.readFileSync(ac, 'utf8'))['fa-1'];
  return { run, rec };
};

test('[B2v2 r4 GA1 · GA19] 흡수 카나리 봉인 — 개시 때 실제 대상 경로를 봉인하고, 벤치 없는 후속 보고에서 링크 대상이 바뀌면 승격하지 않는다', async () => {
  await inDir('r4봉인-', async (dir, p) => {
    for (const d of ['real1', 'real2', path.join('packages', 'synk-core')]) { fs.mkdirSync(p(d), { recursive: true }); w(p(d, 'x.js'), '// x'); }
    const out = tmp('r4봉인밖-');
    try {
      w(path.join(out, 'x.js'), '// 밖');
      if (!junction(p('real1'), p('work'))) return;
      // 링크를 지나는 대상은 성역 취급이라 소유자 서명 승인으로 연다
      const c = cand({ target_files: ['work/x.js'] }), o = { repoRoot: dir }, pending = ev(c, o);
      assert.equal(pending.status, 'APPROVAL_REQUIRED');
      const open = ev(c, { ...o, ownerApproval: ownerOk(pending), ownerSecret: 'owner' }), sid = open.canary_session_id, drain = { status: 'CANARY_DRAINING' };
      assert.equal(open.status, 'CANARY_ASSIMILATED');
      assert.deepEqual([open.canary_seal.seal_schema_version, open.canary_seal.resolved_target_files], [3, [['work/x.js', 'real1/x.js']]], '봉인에 실제 경로');
      assert.equal(fu(open, tag(ordOf(100), sid), { ac: drain, c, o }).status, 'ACTIVE_ASSIMILATED', '그대로면 승격');
      const relinked = (to) => { unjunction(p('work')); assert.ok(junction(to, p('work'))); };
      // ① 저장소 안 다른 폴더로 바뀜 ② 성역으로 바뀜 ③ 저장소 밖으로 바뀜 — 벤치 없이도 승격하지 않고 닫는다
      for (const [to, why] of [[p('real2'), 'RESOLVED_TARGET_CHANGED'], [p('packages', 'synk-core'), 'SANCTUARY_TARGET_AFTER_SEAL'], [out, 'INVALID_OR_EXTERNAL_TARGET_PATH']]) {
        relinked(to);
        for (const cc of [c, { assimilation_id: 'fa-1' }]) {
          const r = fu(open, tag(ordOf(100), sid), { ac: drain, c: cc, o });
          assert.deepEqual([r.status, head(r), r.target_drift, r.distillation_allowed], ['ROLLED_BACK', 'CANARY_TARGET_DRIFT', why, false], `${why} ${JSON.stringify(cc)}`);
        }
      }
      // 2판 봉인(실제 경로 없음)은 대상 변경을 확인할 수 없어 승격하지 않는다
      relinked(p('real1'));
      const v2 = { ...open.canary_seal, seal_schema_version: 2, resolved_target_files: undefined };
      assert.notEqual(fu(open, tag(ordOf(100), sid), { ac: { ...drain, canary_seal: v2 }, c, o }).status, 'ACTIVE_ASSIMILATED', '옛 봉인');
    } finally { rm(out); }
  });
});

test('[B2v2 r4 GA2 · GA22] 흡수 카나리 — 후보 칸이 봉인과 달라도 현역 교체 · 이 회차 관측 롤백을 먼저 확정한다', async () => {
  const open = ev(cand()), sid = open.canary_session_id;
  const v2 = cand({ candidate_version: 'v2' });
  assert.deepEqual(SR(fu(open, tag(ordOf(10), sid), { c: v2 })), ['CANARY_STATE_INVALID', 'CANARY_CANDIDATE_MISMATCH'], '롤백 사유가 없으면 비종결 불일치');
  const rb = fu(open, tag(FAIL5, sid), { c: v2 });
  assert.deepEqual([rb.status, rb.restore, /연속 실패 5/.test(rb.reason)], ['ROLLED_BACK', 'champ-1', true], '연속 실패 5건은 후보 불일치보다 먼저');
  const sw = fu(open, tag(ordOf(10), sid), { c: cand({ baseline_champion_id: 'champ-2' }), o: { currentChampionId: 'champ-2', currentChampionVersion: 'z1' } });
  assert.deepEqual([sw.status, head(sw)], ['ROLLED_BACK', 'CHAMPION_CHANGED_DURING_CANARY'], '현역 champ-1 → champ-2 교체 뒤 갱신된 후속 후보');
  // CLI — 롤백으로 닫힌 결과를 원장에 저장한다
  await inDir('r4불일치-', async (dir, p) => {
    const { run, rec } = ledgerRun(p);
    assert.equal((await run({ candidate: cand(), bench }, T0, '--카나리회차', 'R4-2'))[0], 0);
    const cn = (c, obs) => ({ candidate: c, canary: { assimilation_id: 'fa-1', canary_session_id: 'R4-2', canaryStartedAtMs: T0, canary_bundle_sha256: rec().canary_bundle_sha256, inFlightCount: 1, observations: tag(obs, 'R4-2') } });
    assert.deepEqual([(await run(cn(v2, ordOf(10)), N1))[1].reason, rec().status], ['CANARY_CANDIDATE_MISMATCH', 'CANARY_ASSIMILATED']);
    const [code, r] = await run(cn(v2, FAIL5), N1);
    assert.deepEqual([code, r.status, rec().status], [3, 'ROLLED_BACK', 'ROLLED_BACK'], '원장을 닫아 저장');
  });
});

test('[B2v2 r4 GA3 · GA17] 흡수 카나리 — 롤백 · 보류 · 무효 응답과 저장 상태의 역증류 허용은 언제나 false', async () => {
  const dOpen = ev(cand({ distillation_allowed: true })), sid = dOpen.canary_session_id;
  assert.equal(dOpen.canary_seal.distillation_allowed, true);
  assert.deepEqual([fu(dOpen, tag(ordOf(10), sid)).distillation_allowed, fu(dOpen, tag(ordOf(100), sid), { ac: { status: 'CANARY_DRAINING' } }).distillation_allowed], [true, true], '유효한 활성 · 승격');
  const rb = fu(dOpen, tag(FAIL5, sid));
  assert.deepEqual([rb.status, rb.distillation_allowed], ['ROLLED_BACK', false], '롤백 응답');
  assert.deepEqual(['status', 'distillation_allowed'].map((k) => fu(dOpen, [], { ac: { status: 'ROLLED_BACK' } })[k]), ['ROLLED_BACK', false], '이미 롤백된 회차 재조회');
  assert.deepEqual(['status', 'distillation_allowed'].map((k) => fu(dOpen, tag(ordOf(10), sid), { o: { currentChampionId: null, currentChampionVersion: null } })[k]), ['BLOCKED', false], '보류');
  assert.equal(fu(dOpen, tag(ordOf(10), sid), { c: cand({ distillation_allowed: true, candidate_version: 'v2' }) }).distillation_allowed, false, '무효');
  await inDir('r4증류-', async (dir, p) => {
    const { run, rec } = ledgerRun(p);
    const c = cand({ distillation_allowed: true });
    assert.equal((await run({ candidate: c, bench }, T0))[1].distillation_allowed, true);
    const cn = (obs) => ({ candidate: c, canary: { assimilation_id: 'fa-1', canary_session_id: rec().canary_session_id, canaryStartedAtMs: T0, canary_bundle_sha256: rec().canary_bundle_sha256, inFlightCount: 1, observations: tag(obs, rec().canary_session_id) } });
    const r = (await run(cn(FAIL5), N1))[1];
    assert.deepEqual([r.status, r.distillation_allowed, rec().status, rec().distillation_allowed], ['ROLLED_BACK', false, 'ROLLED_BACK', false], '응답 · 저장 모두 false');
    const again = (await run(cn([]), N1 + H))[1];
    assert.deepEqual([again.status, again.distillation_allowed], ['ROLLED_BACK', false], '재조회도 false');
  });
});

test('[B2v2 r4 GA4 · GA18 · GA24] 흡수 경로 — 링크 자체의 도착점이 저장소 밖 조상이면 뒤 조각이 다시 들어와도 탈출', async () => {
  await inDir('r4조상-', async (dir, p) => {
    const R = p('R');
    fs.mkdirSync(path.join(R, 'sub'), { recursive: true }); w(path.join(R, 'a.js'), '// a'); w(path.join(R, 'sub', 'b.js'), '// b');
    if (!junction(dir, path.join(R, 'up'))) return; // 내부 링크 up → /p(저장소 밖 조상)
    for (const f of ['up/R/a.js', 'up/R/sub/b.js', 'up/R']) assert.deepEqual(흡수.resolveTargetRealRel(f, R), { ok: false, escaped: true, realRel: null }, f);
    assert.equal(흡수.stage1Radar(cand({ target_files: ['up/R/a.js'] }), { repoRoot: R }).reason, 'INVALID_OR_EXTERNAL_TARGET_PATH');
    // 저장소 안을 가리키는 링크(도착점이 저장소 안)는 그대로 받는다
    assert.ok(junction(path.join(R, 'sub'), path.join(R, 'in')));
    assert.deepEqual(흡수.resolveTargetRealRel('in/b.js', R), { ok: true, escaped: false, realRel: 'sub/b.js' });
    assert.deepEqual(흡수.resolveTargetRealRel('a.js', R), { ok: true, escaped: false, realRel: 'a.js' });
  });
});

test('[B2v2 r4 GA5 · GA16 · GA26] 흡수 카나리 정렬 — 전 행 정수 seq라도 중복 seq가 있으면 입력 순서와 무관하게 같은 판정', () => {
  const ce = (obs, o = {}, now = T0 + H) => 흡수.canaryEvaluate({ ...DR, observations: obs, ...o }, now);
  const pick = (r) => [r.status, r.reason, r.total, r.errors, r.idlessFailureCount, r.malformedCount];
  // ① 모든 행에 시각 · seq — 성공 99건 뒤 같은 시각 · 같은 seq의 성공 · 실패: 공통 시각 3단 버킷으로 실패가 식별된 채 먼저
  const timed = tag(ordOf(99).map((o, i) => ({ ...o, observedAtMs: T0 + 1 + i })), 'S');
  const S = { traceId: 'tS', finalized: true, ok: true, seq: 99, observedAtMs: T0 + 500, canary_session_id: 'S' }, F = { ...S, traceId: 'tF', ok: false };
  const a = pick(ce([...timed, S, F])), b = pick(ce([...timed, F, S]));
  assert.deepEqual(a, b, '시각 있는 두 순열');
  assert.deepEqual([a[0], a[2], a[3], a[4], a[5]], ['ACTIVE_ASSIMILATED', 101, 1, 0, 0], '실패는 식별된 1/101');
  // ② 시각 없는 순수 순번 — 같은 seq 자리는 실패가 먼저 차지하고 남은 성공은 순번 손상, 두 순열 같은 답
  const bare = tag(ordOf(99), 'S'), S2 = { ...S, observedAtMs: undefined }, F2 = { ...F, observedAtMs: undefined };
  const c2 = pick(ce([...bare, S2, F2])), d2 = pick(ce([...bare, F2, S2]));
  assert.deepEqual(c2, d2, '순번 모드 두 순열');
  assert.deepEqual([c2[0], c2[4], c2[5]], ['ROLLED_BACK', 0, 1], '실패는 ID를 지우지 않고, 남은 성공 1건은 손상');
  // ③ 같은 seq에 실패 둘 · 성공 하나 — 모든 순열이 같은 답
  const F3 = { ...F2, traceId: 'tG' };
  const outs = [[S2, F2, F3], [F2, S2, F3], [F3, F2, S2], [S2, F3, F2]].map((t) => JSON.stringify(pick(ce([...bare, ...t]))));
  assert.equal(new Set(outs).size, 1, outs.join(' / '));
});

test('[B2v2 r4 GA6 · GA27] 흡수 카나리 72시간 경계 — 경계 안 시각보다 순번이 앞선 무시간 성공도 분모에 든다', () => {
  const ce = (obs, now) => 흡수.canaryEvaluate({ ...DR, observations: obs }, now);
  // 순번대로 무시간 성공 98건, 72시간 안 시각이 있는 성공 1건, 무시간 실패 1건 → 1/100(롤백 아님)
  const obs = tag(ordOf(100, [99]).map((o, i) => (i === 98 ? { ...o, observedAtMs: T0 + 10 * H } : o)), 'S');
  const r = ce(obs, T0 + 80 * H);
  assert.deepEqual([r.status, r.total, r.errors], ['ACTIVE_ASSIMILATED', 100, 1], r.reason);
  // 시각이 하나도 없는 꼬리 실패 — 앞선 무시간 성공도 함께 분모에(1/100)
  assert.equal(ce(tag(ordOf(100, [99]), 'S'), T0 + 80 * H).status, 'ACTIVE_ASSIMILATED');
  // 경계 뒤 시각이 앞선 무시간 실패는 경계 뒤(r2 GA21 그대로)
  const late = tag(ordOf(100, [99]).map((o, i) => (i < 99 ? { ...o, observedAtMs: T0 + 73 * H + i } : o)), 'S');
  assert.notEqual(ce(late, T0 + 80 * H).status, 'ROLLED_BACK');
  // 경계 안(0 ~ 59번, 59번만 시각) 실패 2건이 2%를 넘으면 경계 뒤 성공으로 희석되지 않고 롤백(앞선 무시간 관측도 경계 안)
  const bad = tag(ordOf(200, [30, 50]).map((o, i) => (i === 59 ? { ...o, observedAtMs: T0 + H } : i > 59 ? { ...o, observedAtMs: T0 + 74 * H + i } : o)), 'S');
  assert.match(ce(bad, T0 + 80 * H).reason, /72시간 경계에 오류율 > 2.0% 고착\(2\/60\)/);
});

test('[B2v2 r4 GA7 · GA21] 흡수 카나리 원장 — 식별 가능한 손상 행은 같은 회차 · traceId의 정상 확정 결과로 정정된다', () => {
  const open = ev(cand()), sid = open.canary_session_id;
  const badRow = { traceId: 'bad', seq: 100, finalized: true, ok: 'yes', canary_session_id: sid }, fix = { traceId: 'bad', seq: 100, finalized: true, ok: true, canary_session_id: sid };
  const led = 흡수.mergeCanaryObservations(tag(ordOf(100), sid), [badRow]);
  assert.equal(led.filter((x) => x.malformed).length, 1);
  assert.notEqual(fu(open, [], { ac: { status: 'CANARY_DRAINING', observations: led } }).status, 'ACTIVE_ASSIMILATED', '정정 전 빈 보고는 여전히 막힌다');
  const merged = 흡수.mergeCanaryObservations(led, [fix]);
  assert.deepEqual([merged.length, merged.some((x) => x.malformed), merged.find((x) => x.traceId === 'bad').ok], [101, false, true], '손상 행 대체');
  assert.equal(fu(open, [fix], { ac: { status: 'CANARY_DRAINING', observations: led } }).status, 'ACTIVE_ASSIMILATED', '정정 뒤 승격');
  assert.equal(fu(open, [{ ...fix, ok: false }], { ac: { status: 'CANARY_DRAINING', observations: led } }).errors, 1, '실패 정정도 정상 집계');
  // 다른 회차 · 다른 seq의 정상 행은 정정이 아니다 · traceId 없는 손상 행은 그대로 남는다
  assert.equal(흡수.mergeCanaryObservations(led, [{ ...fix, canary_session_id: 'other' }]).some((x) => x.malformed), true);
  assert.equal(흡수.mergeCanaryObservations(led, [{ ...fix, seq: 7 }]).some((x) => x.malformed), true);
  const anon = 흡수.mergeCanaryObservations([{ finalized: true, ok: 'yes', canary_session_id: sid }], [fix]);
  assert.equal(anon.filter((x) => x.malformed).length, 1);
});

test('[B2v2 r4 GA8 · GA20] 흡수 CLI — 배정 원장 내용이 JSON null이면 빈 배정으로 넘기지 않고 비종결 거절', async () => {
  await inDir('r4배정-', async (dir, p) => {
    const { run, rec } = ledgerRun(p);
    assert.equal((await run({ candidate: cand(), bench }, T0, '--카나리회차', 'R4-8'))[0], 0);
    const cn = { candidate: cand(), canary: { assimilation_id: 'fa-1', canary_session_id: 'R4-8', canaryStartedAtMs: T0, canary_bundle_sha256: rec().canary_bundle_sha256, inFlightCount: 1, observations: [{ traceId: 'z1', seq: 0, finalized: true, ok: false }] } };
    for (const body of ['null', '[]', '7', '"x"']) {
      w(p('배정.json'), body);
      const [code, r] = await run(cn, N1, '--배정원장', p('배정.json'));
      assert.deepEqual([code, r.status, r.reason, rec().status], [3, 'BLOCKED', 'ASSIGNMENT_LEDGER_UNREADABLE', 'CANARY_ASSIMILATED'], body);
    }
    fs.mkdirSync(p('B', '.tmp', '기술흡수'), { recursive: true }); w(p('B', '.tmp', '기술흡수', '카나리배정.json'), 'null');
    assert.equal((await run(cn, N1, '--저장소', p('B')))[1].reason, 'ASSIGNMENT_LEDGER_UNREADABLE', '기본 배정 원장 null');
    w(p('배정.json'), { 'R4-8': ['z1'] });
    assert.equal((await run(cn, N1, '--배정원장', p('배정.json')))[1].status, 'CANARY_ASSIMILATED', '정상 배정 원장의 1/1 실패는 N < 20이라 진행');
  });
});

test('[B2v2 r4 GA9 · GA25 · GA30] 흡수 Stage 3 — 제출자가 꾸민 원자료 · 지문은 신뢰 평가 실행 기록과 대조해 거절한다', async () => {
  const b = { sampleCount: 137, challenger: good6(0.95), champion: good6(0.9) }, f = forge(b), s3 = (x, o = {}) => 흡수.stage3Benchmark(x, cand(), { ...C1, ...o });
  assert.deepEqual([s3(f).ok, s3(f).reason], [false, 'UNTRUSTED_RAW_EVIDENCE'], '바이트 · 집계가 맞아도 실행 기록이 없으면 자가 증명');
  assert.equal(ev(cand(), { bench: f }).reason, 'UNTRUSTED_RAW_EVIDENCE', '카나리는 열리지 않는다');
  const run1 = { evalRunId: 'eval-r4-1', candidateId: 'fa-1', rawEvidenceSha256: f.rawEvidenceSha256 };
  assert.equal(s3(f, { trustedEvalManifest: [run1] }).ok, true, '신뢰 평가 원장에 등록된 지문');
  assert.equal(s3(f, { trustedEvalManifest: { runs: [run1] } }).ok, true);
  assert.equal(s3(f, { trustedEvalManifest: [{ ...run1, candidateId: 'fa-other' }] }).reason, 'UNTRUSTED_RAW_EVIDENCE', '다른 후보의 실행 기록');
  assert.equal(s3(f, { trustedEvalManifest: [run1, { ...run1, evalRunId: '' }] }).reason, 'UNTRUSTED_RAW_EVIDENCE', '모양이 틀린 원장은 통째로 무효');
  assert.equal(ev(cand(), { bench: f, trustedEvalManifest: [run1] }).status, 'CANARY_ASSIMILATED');
  // 원장에 등록된 지문이어도 실제 바이트가 다르면 그대로 거절(실행 기록이 바이트 대조를 대신하지 않는다)
  const lied = { ...f, rawEvidence: f.rawEvidence.replace('"i":0', '"i":-1') };
  assert.equal(s3(lied, { trustedEvalManifest: [run1] }).reason, 'RAW_EVIDENCE_SHA256_MISMATCH');
  assert.throws(() => 흡수.recordTrustedEvalRun({ evalRunId: 'x', candidateId: 'fa-1', rawEvidenceSha256: 'zz' }), /INVALID_TRUSTED_EVAL_RUN/);
  // CLI — --평가원장(JSONL) 또는 저장소 기본 평가 원장만 믿는다
  await inDir('r4평가-', async (dir, p) => {
    const { run } = ledgerRun(p), body = { candidate: cand(), bench: f };
    const [c0, r0] = await run(body, T0);
    assert.deepEqual([c0, r0.reason], [3, 'UNTRUSTED_RAW_EVIDENCE']);
    w(p('평가.jsonl'), `${JSON.stringify(run1)}\n`);
    const [c1, r1] = await run(body, T0, '--평가원장', p('평가.jsonl'));
    assert.deepEqual([c1, r1.status], [0, 'CANARY_ASSIMILATED'], JSON.stringify(r1));
    w(p('깨짐.jsonl'), '{');
    assert.equal((await run(body, T0 + 1, '--평가원장', p('깨짐.jsonl')))[1].reason, 'EVAL_LEDGER_UNREADABLE');
    assert.equal((await run(body, T0 + 1, '--평가원장', p('없음.jsonl')))[1].reason, 'EVAL_LEDGER_UNREADABLE');
  });
});

test('[B2v2 r4 GA10 · GA25] 흡수 원자료 — 고위험 미탐률 분모는 제출 칸 유무와 무관하게 원자료의 고위험 표본 수', () => {
  // 전체 100건 중 고위험 2건 · 미탐 1건 → 실제 미탐률 1/2
  const side = { scores: six(0.9), highRiskFnCount: 1, evalHighRiskTotal: 2, highRiskFnRate: 0.5 };
  const raw = rawOf({ sampleCount: 100, challenger: side, champion: side }), sha = sha256hex(raw);
  const M = { trustedEvalManifest: [{ evalRunId: 'eval-r4-10', candidateId: 'fa-1', rawEvidenceSha256: sha }], candidateId: 'fa-1' };
  const v = (s) => 흡수.verifyRawEvidence({ sampleCount: 100, rawEvidence: raw, rawEvidenceSha256: sha, challenger: s, champion: side }, M);
  assert.equal(v(side).ok, true, '정본');
  const { evalHighRiskTotal, ...noTotal } = side;
  assert.equal(v(noTotal).ok, true, '분모 칸을 빼도 0.5면 일치');
  const r = v({ ...noTotal, highRiskFnRate: 0.01 });
  assert.deepEqual([r.ok, r.reason], [false, 'RAW_EVIDENCE_AGGREGATE_MISMATCH'], '분모 칸을 빼고 0.01을 낸 제출');
  const { highRiskFnRate, ...bareCount } = noTotal;
  assert.equal(v({ ...bareCount, sampleCount: 100 }).reason, 'RAW_EVIDENCE_AGGREGATE_MISMATCH', '비율 · 분모를 모두 빼 관문이 1/100으로 끌어내는 제출');
  // 원자료 고위험 0건이면 미탐률은 0이어야 한다
  const zero = { scores: six(0.9), highRiskFnCount: 0, evalHighRiskTotal: 0, highRiskFnRate: 0 }, rz = rawOf({ sampleCount: 100, challenger: zero, champion: zero });
  const vz = (s) => 흡수.verifyRawEvidence({ sampleCount: 100, rawEvidence: rz, rawEvidenceSha256: sha256hex(rz), challenger: s, champion: zero }, { trustedEvalManifest: [{ evalRunId: 'eval-r4-10z', candidateId: 'fa-1', rawEvidenceSha256: sha256hex(rz) }] });
  assert.deepEqual([vz(zero).ok, vz({ ...zero, highRiskFnRate: 0.01 }).ok], [true, false]);
});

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

const AT4 = N1 - 20 * 24 * H, SAFE4 = ['tools/수요스캔/릴스.js'];
const cyc4 = (o) => 자율.runAutonomyCycle({ env: {}, now: N1, store: 자율.createMemoryStore(), comprehension: () => 1, ...o });
const D14C = { cycle: 'D14_REACTION_FOLLOWUP', action: 'D14_FIX', cardId: 'Q', size: '작음', targetFiles: SAFE4, deployedAtMs: AT4 };
const FOLLOW = { ...D14C, title: '후속' }, SHIP = { ...D14C, title: '배포 원본', deployed: true, releaseId: 'r1' };

test('[B2v2 r4 GA15 · GA28] 자율엔진 D14 — 배포 원본 스냅샷과 후속 카드를 originalCards 유무와 무관하게 카드 뜻으로 가른다', async () => {
  const shape = (r) => r.decisions.map((d) => [d.title, d.status]);
  // ① cards 안의 배포 완료 D14 원본은 originalCards를 주든(빈 목록 · 다른 원본) 말든 새 발의가 되지 않는다
  for (const originalCards of [undefined, [], [{ cardId: 'Z', size: '작음', targetFiles: SAFE4 }]]) {
    assert.deepEqual(shape(await cyc4({ cards: [SHIP], originalCards })), [], `원본만 ${JSON.stringify(originalCards)}`);
    for (const role of [{ cardRole: 'original', deployed: undefined }, { status: 'DEPLOYED', deployed: undefined }]) assert.deepEqual(shape(await cyc4({ cards: [{ ...SHIP, ...role }], originalCards })), [], JSON.stringify(role));
  }
  // ② 대조용 releaseId만 든 후속 카드는 originalCards 생략 시에도 대기열에 남고, cards 안 원본과 대조된다(명시 원본과도 같은 답)
  const follow = { ...FOLLOW, releaseId: 'r1' };
  const a = shape(await cyc4({ cards: [SHIP, follow] })), b = shape(await cyc4({ cards: [follow], originalCards: [SHIP] })), c = shape(await cyc4({ cards: [SHIP, follow], originalCards: [] }));
  assert.deepEqual([a, b, c], [[['후속', 'ADMITTED']], [['후속', 'ADMITTED']], [['후속', 'ADMITTED']]]);
  const alone = await cyc4({ cards: [follow] });
  assert.deepEqual([alone.decisions.length, alone.decisions[0]?.title, alone.decisions[0]?.status], [1, '후속', 'APPROVAL_REQUIRED'], '원본 없이 들어온 후속도 증발하지 않는다(원 카드 확인 대기)');
  // ③ 배포 표식이 있어도 후속 표식(d14Action · outcome · cardRole: followup)이 있으면 후속 카드다
  for (const mark of [{ d14Action: 'FIX' }, { outcome: { conversions: 1 } }, { cardRole: 'followup' }]) {
    assert.equal(자율.isDeployedOriginalCard({ ...SHIP, ...mark }), false, JSON.stringify(mark));
    assert.deepEqual(shape(await cyc4({ cards: [SHIP, { ...FOLLOW, deployed: true, ...mark }] })).map((x) => x[0]), ['후속'], JSON.stringify(mark));
  }
  assert.deepEqual([자율.isDeployedOriginalCard(SHIP), 자율.isDeployedOriginalCard(follow), 자율.isDeployedOriginalCard({ cycle: 'DEPT_UPGRADE', releaseId: 'r1' }), 자율.isDeployedOriginalCard(null)], [true, false, true, false]);
  // 원본 목록이 { [cardId]: card } 객체 · Map이어도 cards 안 원본과 합쳐 대조한다
  const ship2 = { ...SHIP };
  delete ship2.cardId;
  for (const originalCards of [{ Q: ship2 }, new Map([['Q', ship2]])]) assert.deepEqual(shape(await cyc4({ cards: [follow], originalCards })), [['후속', 'ADMITTED']]);
});
}
