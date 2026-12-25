// 워커기억주입과 쓰기 기록(WAL)의 시험. 파일 이름은 2026-12-25에 지운 워커검수루프의 것이고, 현장 노트가 이 이름으로 이어져 그대로 둔다.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { injectWorkerMemory } = require(path.join(ROOT, 'tools/lib/워커기억주입.js'));
const { loadWatch } = require('./_부하판정.cjs');
const WAL = require(path.join(ROOT, 'tools/worker-loop/win32-wal-legacy.cjs'));
const { EXIT, SANCTUARY_EXEMPLARS, SANCTUARY_PATTERNS, isSanctuaryPath } = require(path.join(ROOT, 'tools/worker-loop/sanctuary.cjs'));

// GA23: 만든 임시 폴더는 모두 기록해 두었다가 시험 끝에 지운다
const TMP_DIRS = [];
function tmp(prefix) {
  // CA4: 호스팅 windows-latest의 TEMP는 8.3 짧은 경로(RUNNER~1)다 — 긴 실제 경로로 펴서 돌려줘야 자식의 realpath cwd와 어긋나지 않는다
  const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), `${prefix} 공백-`)));
  TMP_DIRS.push(d);
  return d;
}
after(() => {
  for (const d of TMP_DIRS.splice(0)) {
    try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch { /* 열린 핸들이 남은 Windows 폴더는 건너뛴다 */ }
  }
});
function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  return p;
}
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ───────────── 워커기억주입 ─────────────

function cardsRoot() {
  const root = tmp('synk-cards');
  write(root, 'docs/현장카드/시험.json', JSON.stringify({
    판: 1, 기본유통일: 60, 활성스택: { 공통: 'test_stack' }, 은퇴스택: [],
    카드: [{
      id: 'TEST-CARD-01', 단계: ['딥리서치'], 도구: ['카본조사.js'], 스택: 'test_stack', 상태: '활성', 중요도: '높음',
      확인일: today(), 제목: '카본조사 대기열은 하드 TTL로 끊는다', 행동: '6시간 넘은 항목은 종결한다',
    }],
  }));
  return root;
}

test('워커기억주입: 정상 카드 주입은 180ms 안에 끝난다', async (t) => {
  const root = cardsRoot();
  await injectWorkerMemory({ prompt: 'warm', command: '카본조사', cardsRoot: root }); // 첫 스레드 예열
  // 180ms 목표는 첫 물음으로 본다. 늦으면 놓침으로 적어 끝에서 부하로 판정하고(tests/_부하판정.cjs), 내용은 두 번까지 더 물어 제때 온 답으로 본다.
  const watch = loadWatch();
  const late = [];
  let r;
  for (let n = 1; n <= 3; n++) {
    r = await injectWorkerMemory({ prompt: '원래 지시', command: 'node tools/수요스캔/카본조사.js', cardsRoot: root });
    assert.ok(Number.isFinite(r.elapsedMs), JSON.stringify(r));
    if (r.timedOut || r.elapsedMs >= 180) { late.push(`${r.elapsedMs}ms`); watch.missed(); }
    if (!r.timedOut) break;
    assert.equal(r.injected, false);
    assert.equal(r.prompt, '원래 지시', '늦은 답은 지시를 바꾸지 않는다');
  }
  if (!r.timedOut) {
    assert.equal(r.injected, true, JSON.stringify(r));
    assert.deepEqual(r.cardIds, ['TEST-CARD-01']);
    assert.match(r.prompt, /TEST-CARD-01/);
    assert.ok(r.prompt.endsWith('원래 지시'));
  }
  const what = `정상 카드 주입 180ms 목표(${late.join(', ')})`;
  if (late.length && !watch.skipIfLoaded(t, what)) assert.fail(`한가한 기계에서 ${what}를 못 채웠다`);
});

test('워커기억주입: 워커가 3000ms 동기 블로킹이어도 250ms 안에 원본을 돌려준다(terminate 비대기)', async () => {
  const root = cardsRoot();
  const t0 = performance.now();
  const r = await injectWorkerMemory({ prompt: '원본 그대로', command: '카본조사', cardsRoot: root, __testForceHangMs: 3000 });
  const wall = performance.now() - t0;
  assert.equal(r.prompt, '원본 그대로');
  assert.equal(r.injected, false);
  assert.equal(r.timedOut, true);
  assert.ok(wall < 250, `wall ${wall}ms`);
});

test('워커기억주입: 상한 180ms를 넘는 timeoutMs는 180ms로 잘린다', async () => {
  const delays = [];
  const original = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...rest) => { delays.push(ms); return original(fn, ms, ...rest); };
  try {
    const r = await injectWorkerMemory({ prompt: 'x', timeoutMs: 5000, __testForceHangMs: 220 });
    assert.equal(r.timedOut, true);
    assert.equal(delays[0], 180, '스케줄러 지연과 무관하게 설정된 타이머 자체를 검증한다');
    assert.equal(r.prompt, 'x');
  } finally { globalThis.setTimeout = original; }
});

test('워커기억주입: SYNK_AGENT_LOOP_V1=off · SYNK_FIELD_CARDS=off 이면 즉시 끈다', async () => {
  for (const key of ['SYNK_AGENT_LOOP_V1', 'SYNK_FIELD_CARDS']) {
    const prev = process.env[key];
    process.env[key] = 'off';
    try {
      const r = await injectWorkerMemory({ prompt: 'p', command: '카본조사' });
      assert.deepEqual(r, { prompt: 'p', injected: false, reason: 'switch_off', elapsedMs: 0 });
    } finally {
      if (prev === undefined) delete process.env[key]; else process.env[key] = prev;
    }
  }
});

// ───────────── WAL ─────────────

const sha = (s) => require('node:crypto').createHash('sha256').update(s).digest('hex');

function walFixture() {
  const repo = tmp('synk-wal');
  const src = tmp('synk-wal-src');
  write(repo, 'a.txt', 'A-old');
  write(repo, 'del.txt', 'D-old');
  write(src, 'a.txt', 'A-new');
  write(src, 'n/new.txt', 'N-new');
  const entries = [
    { rel: 'a.txt', op: 'MODIFY', baseStartHash: sha('A-old'), sourcePath: path.join(src, 'a.txt'), sourceHash: sha('A-new') },
    { rel: 'n/new.txt', op: 'CREATE', baseStartHash: null, sourcePath: path.join(src, 'n/new.txt'), sourceHash: sha('N-new') },
    { rel: 'del.txt', op: 'DELETE', baseStartHash: sha('D-old') },
  ];
  return { repo, src, entries };
}
// GA21: 없는 파일만 null — 권한 오류 같은 다른 읽기 실패는 그대로 던져 삭제 성공으로 둔갑하지 않게 한다
const read = (repo, rel) => { try { return fs.readFileSync(path.join(repo, rel), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
/** 삭제 단언: 경로가 실제로 없어야 한다(existsSync false + lstat ENOENT) */
function assertGone(repo, rel) {
  const p = path.join(repo, rel);
  assert.equal(fs.existsSync(p), false, `${rel}가 남아 있다`);
  assert.throws(() => fs.lstatSync(p), { code: 'ENOENT' });
}

test('보호 경로와 그것을 품은 상위 폴더에는 쓰지 않는다', () => {
  // 자주 고치는 정본 문서 이름은 조각으로 이어 적는다. 그대로 적으면 그 문서를 고칠 때마다 이 긴 시험이 붙는다(12-22).
  for (const p of ['tools/살생부검증.mjs', 'tools/lib/워커기억주입.js', 'packages/origin-kernel/src/a.mjs', 'packages/synk-core', 'tools/오리진판.js',
    'tools/원장드레인.mjs', 'tools/원장스크럽검증.mjs', 'tools/고유엔진주간증류.mjs', 'tools/결정론리허설.mjs',
    'tools/은퇴판정.mjs', 'tools/정리경로점검.mjs', 'tools/모티프선검증포집.mjs',
    'tools/lib/고유학습포집.js', 'tools/lib/판단모델연결.js', 'tools/lib/판단모델묶음.mjs', 'tools/lib/tier4-read.mjs',
    'tools/lib/오리진선점.cjs', 'supabase/migrations/20261210120000_x_c19.sql', ...['본질', '../AI_운영원칙'].map((x) => path.posix.join('docs/오리진', `${x}.md`)), 'packages/motif/src/gate.mjs',
    'tools/GPT워커.js', '.github/workflows/a.yml', 'tools/check-solio-isolation.mjs', 'packages/motif/src', 'tools/lib',
    // C9: 보호 경로를 품은 상위 폴더도 대소문자를 가리지 않고 막는다
    'docs/_ops', 'docs', 'desktop/src', 'desktop', 'tests', 'Tools', 'TOOLS/LIB', 'tools/수집서버', 'tools/수집서버/lib', '.tmp', '.tmp/company-release-light',
    'SYNK-talk', 'SYNK-talk/supabase', 'Packages', 'packages/motif', 'Docs/_OPS']) assert.equal(isSanctuaryPath(p), true, p);
  for (const p of ['lib/sum.mjs', 'tools/수요스캔/카본조사.js', 'packages/motif/src/compile.mjs', 'experiences/drama/a.mjs', 'tests/unit', 'docs/마케팅']) assert.equal(isSanctuaryPath(p), false, p);
  // 상위 폴더 판정 대표 목록은 모든 규칙을 덮고, 대표마다 실제 규칙에 걸린다
  for (const ex of SANCTUARY_EXEMPLARS) assert.ok(SANCTUARY_PATTERNS.some((p) => p.식.test(ex)), `대표가 규칙에 안 걸림: ${ex}`);
  for (const p of SANCTUARY_PATTERNS) assert.ok(SANCTUARY_EXEMPLARS.some((ex) => p.식.test(ex)), `대표 없는 규칙: ${p.이름}`);

  const repo = tmp('synk-wal-sanct');
  const sourcePath = write(repo, 'src.txt', 'x');
  const entry = { rel: 'supabase/migrations/20261299000000_evil_c19.sql', op: 'CREATE', sourcePath, sourceHash: sha('x') };
  assert.throws(() => WAL.commitWithWal({ repoRoot: repo, entries: [entry] }), (e) => e.exitCode === EXIT.ARG && e.reason === 'sanctuary_path');
  assertGone(repo, 'supabase');
});

test('[A3, GA4, GA5] POSIX 원본 mode를 지키고 WAL과 대상 부모를 동기화한다', { skip: process.platform === 'win32' && 'POSIX mode와 디렉터리 fsync 전용' }, () => {
  const { repo, entries } = walFixture();
  const wal = path.join(repo, '.tmp/워커검수루프/wal-fsync');
  const modes = [0o755, 0o600];
  fs.chmodSync(path.join(repo, 'a.txt'), modes[0]);
  for (const [i, mode] of modes.entries()) fs.chmodSync(entries[i].sourcePath, mode);
  const opened = new Map(); const synced = [];
  const { openSync, fsyncSync } = fs;
  fs.openSync = (p, ...args) => {
    const fd = openSync(p, ...args);
    opened.set(fd, p);
    return fd;
  };
  fs.fsyncSync = (fd) => {
    if (fs.fstatSync(fd).isDirectory()) synced.push(opened.get(fd));
    return fsyncSync(fd);
  };
  try {
    // fs.openSync 감시는 같은 프로세스의 JS 구현만 볼 수 있다. 훅을 넣어 이 경로를 고정한다.
    let observed = false;
    const r = WAL.commitWithWal({ repoRoot: repo, runId: 'fsync', entries,
      __testBeforeCommitted: () => { observed = true; } });
    assert.equal(observed, true);
    assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
    assert.deepEqual(entries.slice(0, 2).map((e) => fs.statSync(path.join(repo, e.rel)).mode & 0o777), modes);
    for (const dir of [wal, path.dirname(wal), repo, path.join(repo, 'n')]) assert.ok(synced.includes(dir), dir);
    assert.ok(synced.filter((p) => p === wal).length >= 3);
  } finally { Object.assign(fs, { openSync, fsyncSync }); }

  // 원래 실행 모드에서도 같은 입력을 별도 사본에 적용해 권한과 반입 결과를 대조한다.
  const other = walFixture();
  fs.chmodSync(path.join(other.repo, 'a.txt'), modes[0]);
  for (const [i, mode] of modes.entries()) fs.chmodSync(other.entries[i].sourcePath, mode);
  const actual = WAL.commitWithWal({ repoRoot: other.repo, runId: 'mode', entries: other.entries });
  assert.equal(actual.code, EXIT.PASS, JSON.stringify(actual));
  for (const { rel } of other.entries.slice(0, 2)) {
    assert.equal(read(other.repo, rel), read(repo, rel));
    assert.equal(fs.statSync(path.join(other.repo, rel)).mode & 0o777, fs.statSync(path.join(repo, rel)).mode & 0o777);
  }
  assertGone(other.repo, 'del.txt');

  // JS 감시로 자식의 fsync 횟수를 추정하지 않는다. 강제 모드는 응답 프레임에서도 실행 주체를 단언한다.
  const bridge = require('../tools/lib/cortex-native-bridge.cjs');
  if (bridge.parseNativeMode() === 'require') {
    const native = walFixture();
    fs.chmodSync(path.join(native.repo, 'a.txt'), modes[0]);
    for (const [i, mode] of modes.entries()) fs.chmodSync(native.entries[i].sourcePath, mode);
    const frame = bridge.runNativeCommandSync({
      cmd: 'wal-commit', workspaceRoot: native.repo, isMutating: true,
      payload: { runId: 'native', entries: native.entries },
      jsFallback: () => assert.fail('require에서 네이티브 WAL 실행 누락'),
    });
    assert.equal(frame.meta.engine, 'rust');
    assert.equal(frame.result.code, EXIT.PASS);
    for (const [i, { rel }] of native.entries.slice(0, 2).entries()) {
      assert.equal(read(native.repo, rel), read(repo, rel));
      assert.equal(fs.statSync(path.join(native.repo, rel)).mode & 0o777, modes[i]);
    }
    assertGone(native.repo, 'del.txt');
  }
});

test('WAL: 6단계 정상 반입(수정·신규·삭제) → 종료 0, 같은 볼륨 wal 폴더 정리', () => {
  const { repo, entries } = walFixture();
  const r = WAL.commitWithWal({ repoRoot: repo, runId: 'ok1', entries });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  assert.equal(read(repo, 'a.txt'), 'A-new');
  assert.equal(read(repo, 'n/new.txt'), 'N-new');
  assertGone(repo, 'del.txt');
  assert.equal(fs.existsSync(r.walDir), false);
});

test('WAL: 시작 해시가 달라진(동시 수정) 파일은 무변형 종료 5', () => {
  const { repo, entries } = walFixture();
  write(repo, 'a.txt', 'A-concurrent');
  const r = WAL.commitWithWal({ repoRoot: repo, runId: 'cc1', entries });
  assert.equal(r.code, EXIT.CONFLICT);
  assert.equal(r.reason, 'isolate_hash_mismatch');
  assert.equal(read(repo, 'a.txt'), 'A-concurrent');
  assert.equal(read(repo, 'del.txt'), 'D-old');
  assertGone(repo, 'n/new.txt');
});

test('WAL: 중간 실패(신규 대상이 이미 생김)면 앞선 항목을 역순 롤백하고 외부 파일은 보존한다', () => {
  const { repo, entries } = walFixture();
  write(repo, 'n/new.txt', 'someone-else');
  const r = WAL.commitWithWal({ repoRoot: repo, runId: 'mid1', entries });
  assert.equal(r.code, EXIT.CONFLICT);
  assert.equal(r.reason, 'create_conflict_exists');
  assert.equal(read(repo, 'a.txt'), 'A-old');
  assert.equal(read(repo, 'n/new.txt'), 'someone-else');
  assert.equal(read(repo, 'del.txt'), 'D-old');
  const restored = r.recovery.items.find((i) => i.rel === 'a.txt');
  assert.equal(restored.action, 'restored_original');
});

test('WAL: 외부 쓰기 핸들이 열려 있으면 재시도 뒤 무변형 종료 5 (읽기 핸들은 허용)', { skip: process.platform !== 'win32' && 'Windows 공유 모드 전용' }, () => {
  const { repo, entries } = walFixture();
  const readFd = fs.openSync(path.join(repo, 'del.txt'), 'r');
  const writeFd = fs.openSync(path.join(repo, 'a.txt'), 'r+');
  try {
    const r = WAL.commitWithWal({ repoRoot: repo, runId: 'share1', entries });
    assert.equal(r.code, EXIT.CONFLICT);
    assert.equal(r.reason, 'isolate_sharing');
    assert.equal(read(repo, 'a.txt'), 'A-old');
  } finally { fs.closeSync(writeFd); }
  try {
    const r2 = WAL.commitWithWal({ repoRoot: repo, runId: 'share2', entries: entries.filter((e) => e.rel !== 'n/new.txt') });
    assert.equal(r2.code, EXIT.PASS, JSON.stringify(r2));
  } finally { fs.closeSync(readFd); }
  assertGone(repo, 'del.txt');
});

test('WAL: STEP2_ISOLATED 직후 크래시 → 복구가 원본 백업을 되살린다(종료 0)', () => {
  const { repo, entries } = walFixture();
  assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId: 'cr1', entries, __testCrashAfter: 'STEP2_ISOLATED:0' }), { code: 'SIMULATED_CRASH' });
  assertGone(repo, 'a.txt');
  const rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'cr1' });
  assert.equal(rec.code, EXIT.PASS, JSON.stringify(rec));
  assert.equal(read(repo, 'a.txt'), 'A-old');
});

test('WAL: NEW_INTENT 크래시 → 하드링크가 아닌 외부 같은 내용 파일은 지우지 않는다', () => {
  const { repo, entries } = walFixture();
  const only = [entries[1]];
  assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId: 'cr2', entries: only, __testCrashAfter: 'NEW_INTENT:0' }), { code: 'SIMULATED_CRASH' });
  write(repo, 'n/new.txt', 'N-new'); // 같은 내용이지만 별개 파일
  const rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'cr2' });
  assert.equal(rec.code, EXIT.CONFLICT);
  assert.equal(read(repo, 'n/new.txt'), 'N-new');
  assert.equal(rec.items[0].action, 'preserved_external');
});

test('WAL: 반입 직후(STEP3_LINKED) 미편집이면 원본으로 롤백한다', () => {
  const { repo, entries } = walFixture();
  assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId: 'cr3', entries, __testCrashAfter: 'NEW_LINKED:1' }), { code: 'SIMULATED_CRASH' });
  assert.equal(read(repo, 'a.txt'), 'A-new');
  const rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'cr3' });
  assert.equal(rec.code, EXIT.PASS, JSON.stringify(rec));
  assert.equal(read(repo, 'a.txt'), 'A-old');
  assertGone(repo, 'n/new.txt');
});

test('WAL: 반입 직후 사용자 후속 편집·후속 삭제는 100% 보존하고 종료 5', () => {
  const { repo, entries } = walFixture();
  assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId: 'cr4', entries, __testCrashAfter: 'STEP3_DELETED:2' }), { code: 'SIMULATED_CRASH' });
  // 사용자: a.txt를 다른 이름 저장 후 바꿔치기(파일 ID 변경)로 편집, n/new.txt는 삭제
  fs.writeFileSync(path.join(repo, 'a.tmp'), 'A-user-edit');
  fs.renameSync(path.join(repo, 'a.tmp'), path.join(repo, 'a.txt'));
  fs.rmSync(path.join(repo, 'n/new.txt'));
  const rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'cr4' });
  assert.equal(rec.code, EXIT.CONFLICT);
  assert.equal(read(repo, 'a.txt'), 'A-user-edit');
  assertGone(repo, 'n/new.txt');
  assert.equal(read(repo, 'del.txt'), 'D-old'); // 반입이 지운 파일은 되살린다
  const actions = Object.fromEntries(rec.items.map((i) => [i.rel, i.action]));
  assert.deepEqual(actions, { 'a.txt': 'preserved_user_edit', 'n/new.txt': 'preserved_user_delete', 'del.txt': 'restored_original' });
  // 다시 돌려도 같은 결과(멱등)
  const again = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'cr4' });
  assert.equal(read(repo, 'a.txt'), 'A-user-edit');
  assertGone(repo, 'n/new.txt');
  assert.equal(read(repo, 'del.txt'), 'D-old');
  assert.equal(again.code, EXIT.CONFLICT);
});

test('WAL: 제자리 편집(같은 파일 ID, 해시 변경)도 사용자 편집으로 보존한다', () => {
  const { repo, entries } = walFixture();
  assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId: 'cr5', entries: [entries[0]], __testCrashAfter: 'STEP3_LINKED:0' }), { code: 'SIMULATED_CRASH' });
  fs.appendFileSync(path.join(repo, 'a.txt'), '+user');
  const rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'cr5' });
  assert.equal(rec.code, EXIT.CONFLICT);
  assert.equal(read(repo, 'a.txt'), 'A-new+user');
});

test('[GC24] 신규 파일 링크 직후(NEW_LINKED 기록 전) 사망 — 제자리 편집본은 보존(5), 미편집이면 제거(0)', () => {
  for (const edit of [false, true]) {
    const { repo, entries } = walFixture();
    const runId = edit ? 'g24e' : 'g24';
    assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId, entries: [entries[1]], __testCrashAfter: 'NEW_LINK_MADE:0' }), { code: 'SIMULATED_CRASH' });
    assert.equal(read(repo, 'n/new.txt'), 'N-new');
    if (edit) fs.appendFileSync(path.join(repo, 'n/new.txt'), '+user'); // 같은 파일 ID, 해시만 바뀜
    const rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId });
    if (edit) {
      assert.equal(rec.code, EXIT.CONFLICT);
      assert.equal(rec.items[0].action, 'preserved_user_edit');
      assert.equal(read(repo, 'n/new.txt'), 'N-new+user');
    } else {
      assert.equal(rec.code, EXIT.PASS, JSON.stringify(rec));
      assert.equal(rec.items[0].action, 'removed_new');
      assertGone(repo, 'n/new.txt');
    }
  }
});

test('[GC25] MODIFY 링크 직후(STEP3_LINKED 기록 전) 사망 — 내 반입본을 알아보고 원본으로 정상 롤백(0)', () => {
  const { repo, entries } = walFixture();
  assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId: 'g25', entries: [entries[0]], __testCrashAfter: 'MODIFY_LINK_MADE:0' }), { code: 'SIMULATED_CRASH' });
  assert.equal(read(repo, 'a.txt'), 'A-new');
  const rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'g25' });
  assert.equal(rec.code, EXIT.PASS, JSON.stringify(rec));
  assert.equal(rec.items[0].action, 'restored_original');
  assert.equal(read(repo, 'a.txt'), 'A-old');
});

test('[GC26] 롤백이 rb-*로 옮긴 뒤 RB_ISOLATED 기록 전 사망 — 사용자 삭제로 오판하지 않고 rb-* 기준으로 복구', () => {
  for (const userEdited of [false, true]) {
    const { repo, entries } = walFixture();
    const runId = userEdited ? 'g26e' : 'g26';
    assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId, entries: [entries[0]], __testCrashAfter: 'STEP3_LINKED:0' }), { code: 'SIMULATED_CRASH' });
    if (userEdited) fs.appendFileSync(path.join(repo, 'a.txt'), '+user');
    // 롤백 시작: RB_ISOLATING 기록 → A를 rb-0으로 옮김 → (RB_ISOLATED 쓰기 전) 사망
    const walDir = path.join(repo, '.tmp', '워커검수루프', `wal-${runId}`);
    fs.appendFileSync(path.join(walDir, 'wal.jsonl'), `${JSON.stringify({ idx: 0, state: 'RB_ISOLATING' })}\n`);
    fs.renameSync(path.join(repo, 'a.txt'), path.join(walDir, 'rb-0'));
    const rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId });
    if (userEdited) {
      assert.equal(rec.code, EXIT.CONFLICT);
      assert.equal(rec.items[0].action, 'preserved_user_edit');
      assert.equal(read(repo, 'a.txt'), 'A-new+user');
    } else {
      assert.equal(rec.code, EXIT.PASS, JSON.stringify(rec));
      assert.equal(rec.items[0].action, 'restored_original');
      assert.equal(read(repo, 'a.txt'), 'A-old');
    }
  }
});

function aclOf(p) {
  const ps = [
    // 호스팅 관리자 러너에서 Get-Acl이 SACL까지 읽다 조용히 null을 내지 않도록, 오류는 멈추고 DACL(Access)만 읽는다
    "$ErrorActionPreference = 'Stop'",
    '$p = $env:SYNK_ACL_PATH',
    '$a = if (Test-Path -LiteralPath $p -PathType Container) { [System.IO.Directory]::GetAccessControl($p, [System.Security.AccessControl.AccessControlSections]::Access) } else { [System.IO.File]::GetAccessControl($p, [System.Security.AccessControl.AccessControlSections]::Access) }',
    "if ($null -eq $a) { throw 'acl_null' }",
    '$r = @($a.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier]) | ForEach-Object { [pscustomobject]@{ sid = $_.IdentityReference.Value; rights = [string]$_.FileSystemRights; type = [string]$_.AccessControlType; inherited = $_.IsInherited } })',
    '[pscustomobject]@{ protected = [bool]$a.AreAccessRulesProtected; rules = $r } | ConvertTo-Json -Depth 4 -Compress',
  ].join('; ');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', env: { ...process.env, SYNK_ACL_PATH: p } });
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  return { protected: j.protected, rules: [].concat(j.rules || []).map((x) => `${x.type}:${x.sid}:${x.rights}:${x.inherited ? 'I' : 'E'}`).sort() };
}

test('[GA22·GC27·GC28] WAL 반입은 원본의 상속 상태·명시 ACE를 그대로 승계하고, 신규 파일은 목적지 폴더 상속을 받는다', { skip: process.platform !== 'win32' && 'Windows DACL 전용' }, () => {
  const repo = tmp('synk-wal-acl');
  const src = tmp('synk-wal-acl-src');
  write(repo, 'inh.txt', 'I-old');
  write(repo, 'prot.txt', 'P-old');
  write(repo, 'd/plain.txt', 'plain');
  write(src, 'inh.txt', 'I-new');
  write(src, 'prot.txt', 'P-new');
  write(src, 'd/new.txt', 'N-new');
  const icacls = (...a) => { const r = spawnSync('icacls', a, { encoding: 'utf8' }); assert.equal(r.status, 0, r.stdout + r.stderr); };
  // inh.txt: 부모 상속 유지 + Everyone 읽기 명시 ACE
  icacls(path.join(repo, 'inh.txt'), '/grant', '*S-1-1-0:(R)');
  // prot.txt: 상속을 끊고(복사) Everyone 읽기 명시 ACE
  icacls(path.join(repo, 'prot.txt'), '/inheritance:d');
  icacls(path.join(repo, 'prot.txt'), '/grant', '*S-1-1-0:(R)');
  const beforeInh = aclOf(path.join(repo, 'inh.txt'));
  const beforeProt = aclOf(path.join(repo, 'prot.txt'));
  assert.equal(beforeInh.protected, false);
  assert.ok(beforeInh.rules.some((x) => x.endsWith(':I')), '상속 ACE가 있어야 한다');
  assert.equal(beforeProt.protected, true);

  const r = WAL.commitWithWal({
    repoRoot: repo, runId: 'acl1',
    entries: [
      { rel: 'inh.txt', op: 'MODIFY', baseStartHash: sha('I-old'), sourcePath: path.join(src, 'inh.txt') },
      { rel: 'prot.txt', op: 'MODIFY', baseStartHash: sha('P-old'), sourcePath: path.join(src, 'prot.txt') },
      { rel: 'd/new.txt', op: 'CREATE', baseStartHash: null, sourcePath: path.join(src, 'd/new.txt') },
    ].map((e) => ({ ...e, sourceHash: sha(fs.readFileSync(e.sourcePath)) })),
  });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  assert.equal(read(repo, 'inh.txt'), 'I-new');
  assert.equal(read(repo, 'prot.txt'), 'P-new');
  assert.deepEqual(aclOf(path.join(repo, 'inh.txt')), beforeInh, '상속 상태 + 명시 ACE 그대로');
  assert.deepEqual(aclOf(path.join(repo, 'prot.txt')), beforeProt, '보호 상태 + ACE 그대로');
  const created = aclOf(path.join(repo, 'd/new.txt'));
  assert.equal(created.protected, false);
  assert.deepEqual(created, aclOf(path.join(repo, 'd/plain.txt')), '같은 폴더에 평범하게 만든 파일과 같은 상속 DACL');
});

test('[GE3·GE8·GE9·GE11] WAL 재사용 거부·잠금·저장소 대조·링크 직전 사망 뒤 사용자 삭제 보존', () => {
  const { repo, entries } = walFixture();
  assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId: 'e3', entries: [entries[0]], __testCrashAfter: 'MODIFY_LINK_MADE:0' }), { code: 'SIMULATED_CRASH' });
  assert.equal(WAL.commitWithWal({ repoRoot: repo, runId: 'e3', entries: [entries[0]] }).reason, 'wal_exists');
  const lock = path.join(repo, '.tmp/워커검수루프/wal-e3/wal.lock');
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid }));
  assert.equal(WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'e3' }).note, 'wal_locked');
  fs.rmSync(lock);
  assert.equal(WAL.recoverOrRollbackWal({ repoRoot: tmp('synk-other'), walDir: path.join(repo, '.tmp/워커검수루프/wal-e3') }).note, 'manifest_repo_mismatch');
  fs.rmSync(path.join(repo, 'a.txt')); // 사용자가 보이는 반입본을 지웠다
  const rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'e3' });
  assert.equal(rec.code, EXIT.CONFLICT);
  assert.equal(rec.items[0].action, 'preserved_possible_user_delete');
  assertGone(repo, 'a.txt');
});

test('[GA7] removeOwnLink 고정 격리 경로 q-<idx> — 격리 직후 사망해도 내 반입본은 지우고, 사용자 파일은 제자리로 되살린다', () => {
  for (const userFile of [false, true]) {
    const { repo, entries } = walFixture();
    const runId = userFile ? 'ga7u' : 'ga7';
    assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId, entries: [entries[1]], __testCrashAfter: 'NEW_LINK_MADE:0' }), { code: 'SIMULATED_CRASH' });
    const walDir = path.join(repo, '.tmp', '워커검수루프', `wal-${runId}`);
    fs.appendFileSync(path.join(walDir, 'wal.jsonl'), `${JSON.stringify({ idx: 0, state: 'Q_ISOLATING', from: 'NEW_INTENT' })}\n`);
    if (userFile) {
      // 사용자 원자 교체본이 q-0으로 격리된 직후 사망
      fs.rmSync(path.join(repo, 'n/new.txt'));
      fs.writeFileSync(path.join(walDir, 'q-0'), 'U-user');
    } else {
      fs.renameSync(path.join(repo, 'n/new.txt'), path.join(walDir, 'q-0'));
    }
    const rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId });
    if (userFile) {
      assert.equal(rec.code, EXIT.CONFLICT);
      assert.equal(read(repo, 'n/new.txt'), 'U-user');
    } else {
      assert.equal(rec.code, EXIT.PASS, JSON.stringify(rec));
      assert.equal(rec.items[0].action, 'removed_new');
      assertGone(repo, 'n/new.txt');
    }
    assert.equal(fs.existsSync(path.join(walDir, 'q-0')), false);
  }
  // Q_ISOLATING 기록만 있고 아직 옮기기 전 사망 → 원래 단계로 판정(내 반입본 제거)
  const { repo, entries } = walFixture();
  assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId: 'ga7q', entries: [entries[1]], __testCrashAfter: 'NEW_LINK_MADE:0' }), { code: 'SIMULATED_CRASH' });
  fs.appendFileSync(path.join(repo, '.tmp/워커검수루프/wal-ga7q/wal.jsonl'), `${JSON.stringify({ idx: 0, state: 'Q_ISOLATING', from: 'NEW_INTENT' })}\n`);
  const rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'ga7q' });
  assert.equal(rec.code, EXIT.PASS, JSON.stringify(rec));
  assertGone(repo, 'n/new.txt');
});

test('[GA15·GA59] 빈 WAL 잔해는 반입·복구 어느 쪽에서도 걷어 내고, 잠금 해제는 내 토큰일 때만 한다', () => {
  let { repo, entries } = walFixture();
  fs.mkdirSync(path.join(repo, '.tmp/워커검수루프/wal-ga15'), { recursive: true });
  const r = WAL.commitWithWal({ repoRoot: repo, runId: 'ga15', entries });
  assert.equal(r.code, EXIT.PASS, JSON.stringify(r));
  assert.equal(read(repo, 'a.txt'), 'A-new');

  ({ repo } = walFixture());
  const dir = path.join(repo, '.tmp/워커검수루프/wal-ga15r');
  fs.mkdirSync(dir, { recursive: true }); // 준비 중 사망 잔해(반입본이 남은 폴더는 GF22가 손상으로 보존한다)
  const rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'ga15r' });
  assert.equal(rec.note, 'empty_wal_removed');
  assert.equal(fs.existsSync(dir), false);

  const lockDir = tmp('synk-lock');
  const lk = WAL.acquireWalLock(lockDir);
  assert.equal(typeof lk.token, 'string');
  fs.writeFileSync(lk.path, JSON.stringify({ pid: process.pid, token: 'someone-else' }));
  WAL.releaseWalLock(lk);
  assert.equal(fs.existsSync(lk.path), true, '남의 잠금은 지우지 않는다');
  fs.rmSync(lk.path);
  const lk2 = WAL.acquireWalLock(lockDir);
  WAL.releaseWalLock(lk2);
  assert.equal(fs.existsSync(lk2.path), false);
});

test('[GA54·GA55·GA56] 상위 폴더 바꿔치기 차단 · 구판 STEP2_ISOLATED 보존 · old-* 지연 쓰기 보존', () => {
  // GA54: 반입 뒤 사망 → 상위 폴더 n을 다른 폴더로 바꿔치기 → 복구는 손대지 않고 막는다
  let { repo, entries } = walFixture();
  assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId: 'ga54', entries: [entries[1]], __testCrashAfter: 'NEW_LINK_MADE:0' }), { code: 'SIMULATED_CRASH' });
  fs.renameSync(path.join(repo, 'n'), path.join(repo, 'n-moved'));
  write(repo, 'n/new.txt', 'N-new');
  let rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'ga54' });
  assert.equal(rec.code, EXIT.CONFLICT);
  assert.equal(rec.items[0].action, 'blocked_ancestor_changed');
  assert.equal(read(repo, 'n/new.txt'), 'N-new');
  const manifest = JSON.parse(fs.readFileSync(path.join(repo, '.tmp/워커검수루프/wal-ga54/manifest.json'), 'utf8'));
  assert.equal(manifest.walVersion, 2);
  assert.ok(Array.isArray(manifest.entries[0].ancestors) && manifest.entries[0].ancestors.some((a) => a.rel === 'n'));

  // GA55: walVersion 없는 구판 WAL의 STEP2_ISOLATED 뒤 A 부재 → 사용자 삭제 가능성으로 보존
  ({ repo, entries } = walFixture());
  assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId: 'ga55', entries: [entries[0]], __testCrashAfter: 'STEP2_ISOLATED:0' }), { code: 'SIMULATED_CRASH' });
  const mf = path.join(repo, '.tmp/워커검수루프/wal-ga55/manifest.json');
  const old = JSON.parse(fs.readFileSync(mf, 'utf8'));
  delete old.walVersion;
  fs.writeFileSync(mf, JSON.stringify(old));
  rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'ga55' });
  assert.equal(rec.code, EXIT.CONFLICT);
  assert.equal(rec.items[0].action, 'preserved_possible_user_delete');
  assertGone(repo, 'a.txt');

  // GA56: 반입 완료 직전 old-* inode에 지연 쓰기가 끼면 WAL 폴더를 지우지 않고 충돌로 보존
  ({ repo, entries } = walFixture());
  const r = WAL.commitWithWal({
    repoRoot: repo, runId: 'ga56', entries: [entries[0]],
    __testBeforeCommitted: ({ manifest: m }) => fs.appendFileSync(m.entries[0].stageOldPath, '+late'),
  });
  assert.deepEqual([r.code, r.reason], [EXIT.CONFLICT, 'late_in_place_edit_preserved']);
  assert.equal(read(repo, 'a.txt'), 'A-new');
  assert.equal(fs.readFileSync(path.join(r.walDir, 'old-0'), 'utf8'), 'A-old+late');
  rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'ga56' });
  assert.equal(rec.note, 'late_edit_preserved');
  assert.equal(fs.existsSync(path.join(r.walDir, 'old-0')), true);
});

test('[GA57] Windows 상속 DACL 재계산은 파일 ID가 기대와 같을 때만 손댄다', { skip: process.platform !== 'win32' && 'Windows DACL 전용' }, () => {
  const d = tmp('synk-ga57');
  const f = write(d, 'x.txt', 'x');
  const st = fs.statSync(f, { bigint: true });
  assert.equal(WAL.applyInheritedDacl(f, '', 'win32', 'bogus:1').status, 'file_id_mismatch');
  assert.equal(WAL.applyInheritedDacl(f, '', 'win32', `${st.dev}:${st.ino}`).status, 'ok');
});

test('[GF5 · GF8 · GF10 · GF12 · GF13 · GF14 · GF22] WAL 정본 자리 · 단독 DACL · 단일 선점 · 항목별 링크 차단 · 항목 형식 · 완료 뒤 지연 편집 · 손상 WAL', () => {
  const outside = tmp('synk-gf5');
  write(outside, 'keep.txt', 'k');
  assert.equal(WAL.recoverOrRollbackWal({ walDir: outside }).code, EXIT.ARG);
  assert.deepEqual(fs.readdirSync(outside), ['keep.txt']);

  let { repo, entries } = walFixture();
  const loopDir = path.join(repo, '.tmp/워커검수루프');
  for (const bad of [{ op: 'COPY' }, { op: 'MODIFY', baseStartHash: 'ab' }, { op: 'DELETE', baseStartHash: null }, { sourceHash: undefined }, { op: 'CREATE', baseStartHash: null, sourceHash: 'zz' }]) {
    assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId: 'gf13', entries: [{ ...entries[0], ...bad }] }), (e) => e.exitCode === EXIT.ARG && e.reason === 'bad_entry', JSON.stringify(bad));
  }
  const missing = { ...entries[1], rel: 'brand-new.txt', targetRelPath: 'brand-new.txt', baseStartHash: null, sourcePath: path.join(repo, '없음') };
  assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId: 'gf13', entries: [missing] }),
    (e) => e.exitCode === EXIT.ARG && e.reason === 'bad_entry' && e.detail.field === 'sourcePath');
  assert.equal(fs.existsSync(path.join(loopDir, 'wal-gf13')), false);
  write(loopDir, 'wal-gf10/wal.lock', JSON.stringify({ pid: process.pid, token: 'first' }));
  assert.equal(WAL.commitWithWal({ repoRoot: repo, runId: 'gf10', entries }).reason, 'wal_exists');
  assert.equal(JSON.parse(read(loopDir, 'wal-gf10/wal.lock')).token, 'first');

  // 상위 폴더 하나가 링크로 바뀌어도 나머지 항목은 되살린다
  assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId: 'gf12', entries, __testCrashAfter: 'STEP3_DELETED:2' }), { code: 'SIMULATED_CRASH' });
  const walDir = path.join(loopDir, 'wal-gf12');
  if (process.platform === 'win32') {
    const acl = aclOf(walDir);
    // Git Bash와 git 훅의 PATH에는 Git의 GNU whoami.exe가 System32보다 앞에 있다. 코드(sys32)처럼 절대 경로로 부른다
    const user = spawnSync(path.join(process.env.SystemRoot, 'System32', 'whoami.exe'), ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8' });
    assert.equal(user.status, 0, user.stderr);
    const sid = user.stdout.match(/S-1-[0-9-]+/)[0];
    assert.equal(acl.protected, true);
    assert.ok(acl.rules.some((x) => x.startsWith('Allow:' + sid + ':')));
    assert.deepEqual(acl.rules.filter((x) => ![sid, 'S-1-5-18', 'S-1-5-32-544'].includes(x.split(':')[1])), []);
  } else assert.equal(fs.statSync(walDir).mode & 0o777, 0o700);
  fs.renameSync(path.join(repo, 'n'), path.join(repo, 'n-moved'));
  fs.symlinkSync(path.join(repo, 'n-moved'), path.join(repo, 'n'), 'junction');
  const linkedTarget = path.join(repo, 'n-moved/new.txt');
  const linkedBefore = fs.statSync(linkedTarget, { bigint: true });
  const rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'gf12' });
  assert.equal(rec.code, EXIT.CONFLICT);
  assert.deepEqual(Object.fromEntries(rec.items.map((i) => [i.rel, i.action])), { 'a.txt': 'restored_original', 'n/new.txt': 'blocked_ancestor_changed', 'del.txt': 'restored_original' });
  assert.equal(read(repo, 'n-moved/new.txt'), 'N-new');
  assert.equal(fs.statSync(linkedTarget, { bigint: true }).ino, linkedBefore.ino);
  assert.equal(read(repo, 'del.txt'), 'D-old');
  assert.equal(read(repo, 'a.txt'), 'A-old');

  ({ repo, entries } = walFixture());
  const late = WAL.commitWithWal({ repoRoot: repo, runId: 'gf14', entries: [entries[0]], __testAfterCommitted: ({ manifest }) => fs.appendFileSync(manifest.entries[0].stageOldPath, '+late') });
  assert.equal(late.reason, 'late_in_place_edit_preserved');
  assert.equal(WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'gf14' }).note, 'late_edit_preserved');
  assert.equal(fs.readFileSync(path.join(late.walDir, 'old-0'), 'utf8'), 'A-old+late');

  const broken = path.join(repo, '.tmp/워커검수루프/wal-gf22');
  write(broken, 'old-0', 'A-old');
  for (let i = 0; i < 2; i++) {
    const r = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'gf22' });
    assert.deepEqual([r.code, r.note], [EXIT.CONFLICT, 'corrupt_wal_missing_manifest']);
  }
  assert.deepEqual(fs.readdirSync(broken), ['old-0']);
});

test('[GF6] 링크가 된 대상은 따라가 옮기지 않는다', (t) => {
  const d = tmp('synk-gf6');
  write(d, 'real.txt', 'R');
  try { fs.symlinkSync(path.join(d, 'real.txt'), path.join(d, 'link.txt'), 'file'); } catch (e) { if (e.code !== 'EPERM') throw e; t.skip('파일 링크 권한 없음'); return; }
  assert.equal(WAL.isolateFile({ path: path.join(d, 'link.txt'), dest: path.join(d, 'out.txt') }).status, process.platform === 'win32' ? 'reparse_point' : 'replaced');
  assert.equal(read(d, 'real.txt'), 'R');
  assert.equal(fs.lstatSync(path.join(d, 'link.txt')).isSymbolicLink(), true);
  assertGone(d, 'out.txt');
  assert.deepEqual(fs.readdirSync(d).sort(), ['link.txt', 'real.txt']);
  for (const op of ['MODIFY', 'DELETE']) {
    const { repo, entries } = walFixture();
    const entry = entries.find((e) => e.op === op);
    const target = path.join(repo, entry.rel);
    fs.unlinkSync(target);
    fs.symlinkSync(path.join(d, 'real.txt'), target, 'file');
    entry.baseStartHash = sha('R');
    const r = WAL.commitWithWal({ repoRoot: repo, entries: [entry] });
    assert.equal(r.code, EXIT.CONFLICT);
    assert.equal(fs.lstatSync(target).isSymbolicLink(), true);
    assert.equal(read(d, 'real.txt'), 'R');
  }
});

test('[GB4 · GB5] 브리지 캐시 파일 변조는 해시 대조로 교체하고, 다른 SID의 명시 ACE가 남은 폴더는 단독 DACL 실패', { skip: process.platform !== 'win32' && 'Windows 전용' }, () => {
  const d = tmp('synk-gb4');
  write(d, 'a.txt', 'A');
  const cacheRoot = tmp('synk-gb4-cache');
  assert.equal(WAL.isolateFile({ path: path.join(d, 'a.txt'), dest: path.join(d, 'b.txt'), bridgeCacheRoot: cacheRoot }).status, 'ok');
  const dll = fs.readdirSync(cacheRoot).flatMap((n) => fs.readdirSync(path.join(cacheRoot, n)).filter((x) => /^bridge-[0-9a-f]{16}.dll$/.test(x)).map((x) => path.join(cacheRoot, n, x)))[0];
  fs.writeFileSync(dll, 'junk'); fs.writeFileSync(`${dll}.sha256`, sha('junk'));
  assert.equal(WAL.isolateFile({ path: path.join(d, 'b.txt'), dest: path.join(d, 'c.txt'), bridgeCacheRoot: cacheRoot }).status, 'ok');
  assert.notEqual(fs.readFileSync(dll, 'utf8'), 'junk');
  // GA3 · GA20 · GA22: 브리지 소스는 디스크에 쓰지 않는다(메모리로 넘겨 컴파일)
  assert.equal(fs.readdirSync(cacheRoot, { recursive: true }).some((n) => /.cs$/i.test(String(n))), false);

  const acl = tmp('synk-gb5');
  const icacls = path.join(process.env.SystemRoot, 'System32', 'icacls.exe');
  assert.equal(spawnSync(icacls, [acl, '/grant', '*S-1-5-32-545:(OI)(CI)R'], { encoding: 'utf8' }).status, 0);
  const p = WAL.protectRunDir(acl); const save = path.join(tmp('synk-gb5-save'), 'acl.txt');
  assert.equal(p.status, 'ok', JSON.stringify(p)); spawnSync(icacls, [acl, '/save', save]);
  assert.equal(WAL.daclOnlyOwner(fs.readFileSync(save).toString('utf16le').split(/\r?\n/).find((l) => l.startsWith('D:')), p.sid).ok, true);
  assert.equal(WAL.daclOnlyOwner(`D:P(A;OICI;FA;;;${p.sid})(A;OICI;FR;;;BU)`, p.sid).ok, false);
  assert.equal(WAL.daclOnlyOwner(`D:P(A;OICI;FA;;;${p.sid})(XA;;FA;;;WD;(Member_of {SID(BA)}))`, p.sid).ok, false);
  assert.deepEqual([WAL.daclOnlyOwner('D:P(A;OICI;FA;;;SY)', 'S-1-5-18').ok, WAL.daclOnlyOwner('D:P(A;OICI;FA;;;LA)', 'S-1-5-21-1-2-3-500').ok, WAL.daclOnlyOwner('D:P(A;OICI;FA;;;LA)', 'S-1-5-21-1-2-3-1001').ok], [true, true, false]);
});

test('[GB7 · GB9 · GB10 · GB11 · GB12] old-* 메타 변화 보존 · 재복구 실상태 확인 · 손상 WAL 줄 · 격리 뒤 바뀐 old-* · 회수 잠금 직렬화', () => {
  let { repo, entries } = walFixture();
  const r = WAL.commitWithWal({ repoRoot: repo, runId: 'gb7', entries: [entries[0]], __testBeforeCommitted: ({ manifest: m }) => fs.linkSync(m.entries[0].stageOldPath, path.join(repo, 'hl')) });
  assert.deepEqual([r.code, r.reason, fs.existsSync(path.join(r.walDir, 'old-0'))], [EXIT.CONFLICT, 'late_in_place_edit_preserved', true]);

  ({ repo, entries } = walFixture());
  assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId: 'gb9', entries: [entries[0]], __testCrashAfter: 'STEP3_LINKED:0' }), { code: 'SIMULATED_CRASH' });
  const firstRollback = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'gb9' });
  assert.equal(firstRollback.code, EXIT.PASS);
  const resume = (result) => fs.renameSync(result.archiveDir, result.walDir);
  resume(firstRollback); // 아래에서 완료 전의 디스크 상태를 재현한다.
  const wal = path.join(repo, '.tmp/워커검수루프/wal-gb9/wal.jsonl');
  const walLines = () => fs.readFileSync(wal, 'utf8').trim().split('\n');
  const lines = walLines(); let rec;
  // 복원 적용 중(RB_APPLYING) 끊긴 기록은 아직 복원 전이다 — 원본을 되살리고 동기화 표시를 남긴다
  fs.writeFileSync(wal, `${lines.slice(0, lines.findIndex((l) => l.includes('RB_RESTORED'))).join('\n')}\n`); fs.rmSync(path.join(repo, 'a.txt'));
  rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'gb9' });
  assert.deepEqual([rec.code, rec.items[0].action, read(repo, 'a.txt')], [EXIT.PASS, 'restored_original', 'A-old']);
  resume(rec);
  assert.ok(walLines().at(-2).includes('"synced":true'));
  // GA7 · GA23: RB_RESTORED 뒤 사라진 파일은 synced 표시가 없는 옛 판 기록이어도 백업을 되살리지 않고 보존 + 충돌
  for (const strip of [true, false]) {
    fs.writeFileSync(wal, `${walLines().slice(0, -1).map((l) => (strip ? l.replace(',"synced":true', '') : l)).join('\n')}\n`);
    fs.rmSync(path.join(repo, 'a.txt'), { force: true });
    rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'gb9' });
    assert.deepEqual([rec.code, rec.items[0].action, fs.existsSync(path.join(path.dirname(wal), 'old-0'))], [EXIT.CONFLICT, 'preserved_post_restore_delete', true], `strip=${strip}`);
    assertGone(repo, 'a.txt');
  }
  assert.equal(WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'gb9' }).items[0].action, 'already_restored');
  assertGone(repo, 'a.txt');

  ({ repo, entries } = walFixture());
  assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId: 'ga25', entries: [entries[1]], __testCrashAfter: 'NEW_LINK_MADE:0' }), { code: 'SIMULATED_CRASH' });
  fs.writeFileSync(path.join(repo, '.tmp/워커검수루프/wal-ga25/wal.jsonl'), ''); rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'ga25' });
  assert.deepEqual([rec.code, rec.items[0].action], [EXIT.PASS, 'removed_orphan_link']);
  assertGone(repo, 'n/new.txt');
  ({ repo, entries } = walFixture());
  assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId: 'gb10', entries: [entries[0]], __testCrashAfter: 'STEP2_ISOLATED:0' }), { code: 'SIMULATED_CRASH' });
  const dir = path.join(repo, '.tmp/워커검수루프/wal-gb10');
  const good = fs.readFileSync(path.join(dir, 'wal.jsonl'), 'utf8').trim().split('\n');
  // GA10 · GA35: 상태별 필수 칸이 빠졌거나 모르는 RB_RESTORED 동작도 손상으로 보고 보존한다
  for (const bad of ['{"idx":0,"sta', '[1]', '{"idx":0,"state":"NOPE"}', '{"state":"STEP1_ISOLATING"}', '{"idx":-1,"state":"STEP1_ISOLATING"}',
    '{"idx":0,"state":"RB_RESTORED"}', '{"idx":0,"state":"RB_RESTORED","action":"bogus"}', '{"idx":0,"state":"STEP3_LINKED"}', '{"idx":0,"state":"RB_ISOLATED","hash":""}']) {
    fs.writeFileSync(path.join(dir, 'wal.jsonl'), `${good.join('\n')}\n${bad}\n`);
    assert.deepEqual([WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'gb10' }).note, fs.existsSync(path.join(dir, 'old-0'))], ['corrupt_wal_entry', true], bad);
  }
  fs.writeFileSync(path.join(dir, 'wal.jsonl'), '');
  assert.equal(WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'gb10' }).items[0].action, 'preserved_orphan_backup');
  fs.writeFileSync(path.join(dir, 'wal.jsonl'), `${good.filter((l) => !l.includes('STEP2_ISOLATED')).join('\n')}\n`);
  fs.appendFileSync(path.join(dir, 'old-0'), '+late');
  rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'gb10' });
  assert.deepEqual([rec.code, rec.items[0].action, read(repo, 'a.txt')], [EXIT.CONFLICT, 'preserved_user_edit', 'A-old+late']);

  const lockDir = tmp('synk-gb12');
  const stale = () => fs.writeFileSync(path.join(lockDir, 'wal.lock'), JSON.stringify({ pid: 2 ** 31 - 2, token: 'dead' }));
  stale();
  const held = require(path.join(ROOT, 'tools/lib/OS잠금.js')).OS잠금(path.join(lockDir, 'wal.lock.reap.sqlite'));
  assert.equal(WAL.acquireWalLock(lockDir), null, '다른 회수자가 회수 중');
  held.풀기();
  const lk = WAL.acquireWalLock(lockDir);
  assert.equal(typeof lk.token, 'string');
  assert.deepEqual(fs.readdirSync(lockDir).filter((n) => !n.startsWith('wal.lock.reap')), ['wal.lock']);
});

test('[GB6 · GB8] POSIX ACL 확인 불가면 그룹 · 기타를 닫고, 디렉터리 fsync 실패를 삼키지 않는다', { skip: process.platform === 'win32' && 'POSIX 전용' }, () => {
  const d = tmp('synk-gb6');
  const src = write(d, 'src.txt', 'S');
  const to = write(d, 'to.txt', 'T');
  fs.chmodSync(src, 0o640);
  const hasGetfacl = spawnSync('getfacl', ['--version']).status === 0;
  assert.equal(WAL.isolateFile({ path: src, dest: path.join(d, 'moved.txt'), daclTo: to }).status, hasGetfacl ? 'ok' : 'acl_preserve_failed');
  if (hasGetfacl) assert.equal(fs.statSync(to).mode & 0o777, 0o640);
  else assert.equal(read(d, 'src.txt'), 'S');
  assert.throws(() => WAL.fsyncDir(path.join(d, '없음')), { code: 'ENOENT' });
  if (hasGetfacl) {
    const { repo, entries } = walFixture();
    assert.equal(read(WAL.commitWithWal({ repoRoot: repo, runId: 'a6', entries: [entries[0]] }).retainedBackupDir, 'old-0'), 'A-old');
  }
});

test('[GA8 · GA24 · GA34] 완료 기록(RB_RESTORED)을 보고 반입본을 다시 지우면 이름 동기화 기록을 ROLLED_BACK보다 먼저 남긴다', () => {
  const { repo, entries } = walFixture();
  assert.throws(() => WAL.commitWithWal({ repoRoot: repo, runId: 'ga8', entries: [entries[1]], __testCrashAfter: 'NEW_LINKED:0' }), { code: 'SIMULATED_CRASH' });
  const wal = path.join(repo, '.tmp/워커검수루프/wal-ga8/wal.jsonl');
  fs.appendFileSync(wal, '{"idx":0,"state":"RB_RESTORED","action":"removed_new","synced":true}\n');
  const rec = WAL.recoverOrRollbackWal({ repoRoot: repo, runId: 'ga8' });
  assert.deepEqual([rec.code, rec.items[0].action], [EXIT.PASS, 'removed_new'], JSON.stringify(rec));
  assertGone(repo, 'n/new.txt');
  const tailRecs = fs.readFileSync(path.join(rec.archiveDir, 'wal.jsonl'), 'utf8').trim().split('\n').slice(-2).map((l) => JSON.parse(l));
  assert.deepEqual(tailRecs.map((x) => [x.state, x.synced ?? null]), [['RB_RESTORED', true], ['ROLLED_BACK', null]]);
});

test('[GA9 · GA18 · GA33] POSIX 상속 이름 ACL 제거 · 같은 runId 재반입 백업 폴더', { skip: process.platform === 'win32' && 'POSIX 전용' }, () => {
  const repo = tmp('synk-wal-acl');
  const backups = [];
  write(repo, 'lib/m.txt', 'M-old');
  for (const body of ['M-1', 'M-2']) {
    const src = write(tmp('synk-ga18'), 'm.txt', body);
    const c = WAL.commitWithWal({ repoRoot: repo, runId: 'ga18m', entries: [{ rel: 'lib/m.txt', op: 'MODIFY', baseStartHash: sha(read(repo, 'lib/m.txt')), sourcePath: src, sourceHash: sha(body) }] });
    assert.equal(c.code, EXIT.PASS, JSON.stringify(c)); backups.push(c.retainedBackupDir);
  }
  assert.equal(new Set(backups).size, 2);
  if (spawnSync('setfacl', ['--version']).status === 0) {
    const loopDir = path.join(repo, '.tmp/워커검수루프');
    if (spawnSync('setfacl', ['-d', '-m', 'u:nobody:r', loopDir]).status === 0) {
      fs.chmodSync(path.join(repo, 'lib/m.txt'), 0o640);
      const src = write(tmp('synk-ga9'), 'm.txt', 'M-3');
      const c = WAL.commitWithWal({ repoRoot: repo, runId: 'ga9', entries: [{ rel: 'lib/m.txt', op: 'MODIFY', baseStartHash: sha(read(repo, 'lib/m.txt')), sourcePath: src, sourceHash: sha('M-3') }] });
      assert.equal(c.code, EXIT.PASS, JSON.stringify(c));
      assert.doesNotMatch(spawnSync('getfacl', ['-p', path.join(repo, 'lib/m.txt')], { encoding: 'utf8' }).stdout, /user:nobody/);
    }
  }
});

test('[GA4] 브리지 DLL은 PowerShell 7에서 디스크 없이 메모리로 컴파일하고, 반사 구조가 BRIDGE_CS와 다르면 거부한다', { skip: process.platform !== 'win32' && 'Windows 전용' }, () => {
  const spec = WAL.bridgeSpec();
  assert.ok(spec.public.includes('Isolate') && spec.pinvoke.includes('kernel32.dll!SetFileInformationByHandle'), JSON.stringify(spec));
  const top = tmp('synk-r4-ga4');
  assert.throws(() => WAL.compileBridgeBytes({ exe: 'powershell.exe', major: '5' }, top), /requires PowerShell 7\+ in-memory Roslyn/); // r5 GA2·CA1: 5.1 디스크 경로로 내려가지 않는다
  const pwsh = spawnSync('pwsh', ['-NoProfile', '-Command', '1'], { windowsHide: true }).status === 0;
  if (!pwsh) return;
  const r = WAL.compileBridgeBytes({ exe: 'pwsh', major: '7' }, top);
  assert.equal(require('node:crypto').createHash('sha256').update(r.bytes).digest('hex'), r.sha);
  assert.deepEqual([r.mode, fs.readdirSync(top)], ['memory', []]);
  assert.equal(WAL.bridgeManifestOk({ ...r.manifest, types: [...r.manifest.types, 'Microsoft.CodeAnalysis.EmbeddedAttribute', 'System.Runtime.CompilerServices.RefSafetyRulesAttribute'] }), true); // r5 CA2
  assert.equal(WAL.bridgeManifestOk(r.manifest), true);
  for (const bad of [{ ...r.manifest, pinvoke: [...r.manifest.pinvoke, 'kernel32.dll!DeleteFileW'] }, { ...r.manifest, public: r.manifest.public.filter((x) => x !== 'Isolate') },
    { ...r.manifest, types: [...r.manifest.types, 'Evil'] }, { ...r.manifest, il: '' }]) assert.equal(WAL.bridgeManifestOk(bad), false, JSON.stringify(bad).slice(0, 200));
  // 따로 컴파일해도 바이트가 같아 캐시에는 같은 이름 하나만 남는다(예전에는 컴파일마다 하나씩 쌓였다)
  const ready = () => { try { return Boolean(WAL.ensureBridge(top)); } catch { return false; } };
  assert.ok(ready()); const dir = path.join(top, fs.readdirSync(top)[0]); const dll = `bridge-${r.sha.slice(0, 16)}.dll`;
  assert.deepEqual(fs.readdirSync(dir), [dll]);
  // 다른 프로세스가 먼저 놓고 읽는 중이라 덮어쓰기가 거절되면 놓인 파일을 쓰고, 그 파일이 신뢰본과 다르면 멈춘다. 쓰다 실패해도 임시 파일은 남기지 않는다
  const { renameSync, writeFileSync } = fs; const fault = (code) => { throw Object.assign(new Error(code), { code }); };
  for (const [what, stub, ok, left] of [
    ['같은 DLL이 먼저 놓임', { renameSync: (from, to) => { writeFileSync(to, r.bytes); fault('EPERM'); } }, true, [dll]],
    ['다른 파일이 놓임', { renameSync: (from, to) => { writeFileSync(to, 'other'); fault('EPERM'); } }, false, [dll]],
    ['쓰다가 자리가 참', { writeFileSync: (f, b, o) => { writeFileSync(f, 'half', o); if (String(f).endsWith('.tmp')) fault('ENOSPC'); } }, false, []],
  ]) {
    fs.rmSync(path.join(dir, dll), { force: true }); Object.assign(fs, stub);
    try { assert.equal(ready(), ok, what); } finally { Object.assign(fs, { renameSync, writeFileSync }); }
    assert.deepEqual(fs.readdirSync(dir), left, what);
  }
});
