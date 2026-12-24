import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { once } from 'node:events';
import { execFileSync, spawnSync } from 'node:child_process';
import { acquireWarmWorktree, releaseWarmWorktree, poolStatus, defaultPoolDir } from '../tools/lib/따뜻한사본풀.mjs';
import { runAutonomyCycle, createMemoryStore } from '../tools/오리진자율엔진.mjs';
import C from '../tools/클로드예약/lib/공통.js';
import scheduler from '../tools/클로드예약/실행.js';
import runner from '../tools/worker-loop/runner.cjs';
import scope from '../tools/worker-loop/diff-scope.cjs';
import weak from '../tools/worker-loop/ast-weakening.cjs';
import site from '../tools/사이트방문/AI재기.js';
import wal from '../tools/worker-loop/win32-wal-legacy.cjs';
import { loadWatch } from './_부하판정.cjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (dir, rel, data) => {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  return file;
};
// 작업 트리나 원격을 붙이기 전의 두 커밋만 한 번 만든다. 원본은 시험에 넘기지 않는다.
const seedRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wave8b-seed-'));
test.after(() => fs.rmSync(seedRoot, { recursive: true, force: true, maxRetries: 5 }));
let seed;
function initialRepo() {
  if (seed) return seed;
  const repoRoot = path.join(seedRoot, 'repo');
  git(seedRoot, 'init', '-q', '-b', 'master', repoRoot);
  const run = (...args) => git(repoRoot, ...args);
  run('config', 'core.autocrlf', 'false');
  write(repoRoot, '.gitignore', '.tmp/\nnode_modules\n*.cache\n');
  write(repoRoot, 'docs/캐릭터/a.txt', 'full');
  write(repoRoot, 'tools/예약사본.js', "if(process.argv[2]==='끝')console.log(JSON.stringify({결과:'지워도 됨',남은것:[]}))");
  write(repoRoot, 'tools/오푸스워커.js', "const fs=require('fs');fs.writeFileSync(process.env.REPORT,process.cwd());if(process.env.DIRTY)fs.writeFileSync('result.txt','keep')");
  const revision = (value, parent) => {
    write(repoRoot, 'lib/a.txt', value);
    run('add', '--', '.gitignore', 'tools', 'lib', 'docs');
    const sha = run('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit-tree',
      run('write-tree'), '-m', value, ...(parent ? ['-p', parent] : []));
    run('update-ref', 'refs/heads/master', sha);
    return sha;
  };
  const first = revision('one');
  const last = revision('two', first);
  seed = { repoRoot, first, last };
  return seed;
}

function fixture(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'wave8b-')));
  const repoRoot = path.join(root, 'repo');
  const active = new Set();
  t.after(() => {
    for (const lease of active) releaseWarmWorktree(lease);
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  });
  const { repoRoot: source, first, last } = initialRepo();
  fs.cpSync(source, repoRoot, { recursive: true, force: false, errorOnExist: true });
  const run = (...args) => git(repoRoot, ...args);
  run('update-index', '--refresh');
  run('remote', 'add', 'origin', repoRoot);
  const take = (opts = {}) => {
    const l = acquireWarmWorktree({ repoRoot, lightSparse: false, fetchRemote: null, env: { SYNK_WARM_POOL: 'on' }, ...opts });
    active.add(l);
    return l;
  };
  const give = (lease, opts) => {
    const result = releaseWarmWorktree(lease, opts);
    assert.equal(result.released, true);
    active.delete(lease);
    return result;
  };
  return { root, repoRoot, first, last, run, take, give };
}

test('임시 저장소의 파일과 브랜치, 원격이 다른 시험에 섞이지 않는다', t => {
  const a = fixture(t);
  write(a.repoRoot, 'lib/a.txt', 'changed');
  a.run('branch', 'private');
  const b = fixture(t);
  assert.notEqual(a.repoRoot, b.repoRoot);
  assert.equal(b.run('branch', '--list', 'private'), '');
  assert.equal(b.run('status', '--porcelain=v1', '--untracked-files=all'), '');
  assert.equal(fs.readFileSync(path.join(b.repoRoot, 'lib/a.txt'), 'utf8'), 'two');
  for (const f of [a,b]) assert.equal(path.resolve(f.run('remote', 'get-url', 'origin')), f.repoRoot);
});

function clean(l, target) {
  assert.equal(git(l.slotDir, 'rev-parse', 'HEAD'), target);
  assert.equal(git(l.slotDir, 'rev-parse', 'HEAD^{tree}'), git(l.repoRoot, 'rev-parse', target + '^{tree}'));
  assert.equal(git(l.slotDir, 'status', '--porcelain=v1', '--untracked-files=all'), '');
}

test('네 슬롯에서 수정, 미추적, 무시 파일을 지우고 새 커밋으로 5초 안에 각각 전환한다', t => {
  const { first, last, take, give } = fixture(t);
  const slots = Array.from({ length: 4 }, () => take({ targetCommit: first }));
  assert.deepEqual(slots.map(s => s.slot), [1, 2, 3, 4]);
  for (const l of slots) {
    write(l.slotDir, 'lib/a.txt', 'dirty');
    write(l.slotDir, 'nested/extra', 'extra');
    write(l.slotDir, 'left.cache', 'old');
    give(l, { reset: false });
  }
  // 5초 목표는 측정 앞, 동안, 뒤가 모두 한가할 때만 판정한다(tests/_부하판정.cjs, S390과 같은 잣대). 12-17 CPU가 100%이던 PC에서는
  // 단독으로 다시 돌려도 넘어 다른 세션의 올리기를 막았다. 못 채운 슬롯은 부하만 재어 두고, 판정은 네 슬롯의 다른 확인을 다 본 끝에서 한다.
  const watch = loadWatch();
  const slow = [];
  for (const old of slots) {
    const start = performance.now();
    const l = take({ targetCommit: last });
    const elapsed = performance.now() - start;
    t.diagnostic('슬롯 ' + l.slot + ' 재대여 ' + Math.round(elapsed) + 'ms');
    if (!(elapsed < 5000)) { slow.push('슬롯 ' + l.slot + ' ' + Math.round(elapsed) + 'ms'); watch.missed(); }
    assert.ok(l.reused && !l.fallback);
    assert.equal(l.slotDir, old.slotDir);
    clean(l, last);
    assert.equal(fs.readFileSync(path.join(l.slotDir, 'lib/a.txt'), 'utf8'), 'two');
    for (const name of ['nested/extra', 'left.cache']) assert.ok(!fs.existsSync(path.join(l.slotDir, name)));
  }
  if (slow.length && watch.skipIfLoaded(t, '재대여 5초 목표(' + slow.join(', ') + ')')) return;
  assert.deepEqual(slow, []);
});

test('네 보조 잠금이 바빠도 다섯째는 기다리지 않고 별도 사본을 빌리고 삭제한다', t => {
  const { take, give, run } = fixture(t);
  const leases = Array.from({ length: 4 }, () => take());
  for (const l of leases) {
    give(l, { reset: false });
    assert.equal(fs.existsSync(l.lockFile), false);
  }
  const locks = leases.map(l => l.lockFile.replace('.slot.lock.json', '.reclaim.lock'));
  for (const file of locks) fs.writeFileSync(file, '{}');
  try {
    const watch = loadWatch();
    const start = performance.now();
    const fifth = take();
    const elapsed = performance.now() - start;
    t.diagnostic('포화 시 일회성 사본 준비 ' + Math.round(elapsed) + 'ms');
    const slow = !(elapsed < 5000);
    if (slow) watch.missed();
    assert.equal(fifth.fallback, true);
    assert.equal(fifth.fallbackReason, 'WARM_POOL_EXHAUSTED');
    write(fifth.slotDir, 'junk', 'x');
    assert.ok(give(fifth).removed);
    assert.ok(!fs.existsSync(path.dirname(fifth.slotDir)));
    assert.equal(run('worktree', 'list', '--porcelain').match(/^worktree /gm).length, 5);
    if (slow && watch.skipIfLoaded(t, '포화 시 일회성 사본 준비 5초 목표')) return;
    assert.ok(elapsed < 5000, Math.round(elapsed) + 'ms');
  } finally { for (const file of locks) fs.unlinkSync(file); }
});

test('손상된 인덱스, 남은 잠금, 불일치 트리를 그대로 내주지 않는다', t => {
  const { repoRoot, take, give, last } = fixture(t);
  const a = take();
  const admin = git(a.slotDir, 'rev-parse', '--absolute-git-dir');
  give(a, { reset: false });
  write(admin, 'index.lock', '');
  const b = take();
  clean(b, last);
  assert.equal(fs.existsSync(path.join(admin, 'index.lock')), false);
  give(b);
  let injected = false;
  const c = take({ gitImpl(args, opts) {
    if (args[1] === a.slotDir && args.includes('HEAD^{tree}')) {
      injected = true;
      return { status: 0, stdout: '0'.repeat(40), stderr: '' };
    }
    return spawnSync('git', args, { ...opts, encoding: 'utf8', windowsHide: true });
  } });
  assert.ok(injected && c.fallback);
  assert.equal(c.fallbackReason, 'WARM_SLOT_TREE_MISMATCH');
  clean(c, last);
  give(c);
  write(admin, 'index', 'broken');
  const d = take();
  clean(d, last);
  assert.equal(d.fallback, false);
  assert.equal(d.slotDir, a.slotDir);
  give(d);
  assert.ok(poolStatus({ repoRoot }).every(s => !s.holder));
});

test('슬롯 청소와 off 일회성 폐기는 node_modules 정션의 외부 파일을 보존한다', t => {
  const { root, repoRoot, take, give } = fixture(t);
  const external = path.join(root, 'external');
  const sentinel = write(external, 'pkg/proof', 'original');
  for (const mode of ['off', 'on']) {
    const l = take({ env: { SYNK_WARM_POOL: mode } });
    assert.equal(l.fallback, mode === 'off');
    if (l.fallback) assert.ok(!fs.existsSync(defaultPoolDir(repoRoot)));
    const link = path.join(l.slotDir, 'node_modules');
    fs.symlinkSync(external, link, process.platform === 'win32' ? 'junction' : 'dir');
    assert.ok(fs.lstatSync(link).isSymbolicLink());
    give(l);
    assert.equal(fs.readFileSync(sentinel, 'utf8'), 'original');
    assert.equal(fs.existsSync(link), false);
  }
});

test('원본에 있는 무시 대상 의존성 정션만 재연결한다', t => {
  const { repoRoot, take, give } = fixture(t);
  const source = path.join(repoRoot, 'node_modules');
  const sentinel = write(source, 'pkg/proof', 'untouched');
  const first = take();
  const link = path.join(first.slotDir, 'node_modules');
  fs.symlinkSync(source, link, process.platform === 'win32' ? 'junction' : 'dir');
  try {
    give(first);
    const next = take();
    assert.equal(next.slotDir, first.slotDir);
    assert.equal(fs.realpathSync.native(link), fs.realpathSync.native(source));
    assert.equal(fs.readFileSync(sentinel, 'utf8'), 'untouched');
    clean(next, next.targetSha);
    give(next);
  } finally {
    if (fs.lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) fs.unlinkSync(link);
  }
});

test('오리진 판정과 워커는 기본 슬롯을 공유하고 원장, 원본 수정, 독립 Git 경계를 유지한다', async t => {
  const { root, repoRoot } = fixture(t);
  const ledgerFile = path.join(root, 'ledger.json');
  const result = await runAutonomyCycle({ repo: repoRoot, env: { SYNK_ORIGIN_AUTONOMY_LEDGER: ledgerFile },
    cards: [{ cycle: 'DEPT_UPGRADE', key: 'demo', title: 'demo', size: 'small', targetFiles: ['lib/a.txt'] }],
    comprehension(_, { workDir }) {
      assert.equal(workDir, path.join(defaultPoolDir(repoRoot), 'slot-1'));
      assert.ok(poolStatus({ repoRoot })[0].holder);
      assert.equal(fs.readFileSync(path.join(workDir, 'docs/캐릭터/a.txt'), 'utf8'), 'full');
      return 1;
    } });
  assert.equal(result.decisions[0].status, 'ADMITTED');
  assert.ok(fs.existsSync(ledgerFile));
  assert.equal(poolStatus({ repoRoot })[0].holder, null);
  fs.unlinkSync(path.join(repoRoot, 'lib/a.txt'));
  write(repoRoot, 'lib/new.txt', 'local');
  const out = await runner.runWorkerReviewLoop({ repoRoot, allowedPaths: ['lib'], lowIntegrity: false,
    runWorker: async ({ workDir }) => {
      assert.ok(fs.lstatSync(path.join(workDir, '.git')).isDirectory());
      assert.equal(fs.existsSync(path.join(workDir, 'lib/a.txt')), false);
      assert.equal(fs.readFileSync(path.join(workDir, 'lib/new.txt'), 'utf8'), 'local');
      assert.ok(!fs.existsSync(path.join(workDir, 'tools')));
      const fd = fs.openSync(path.join(workDir, '.git', 'stream-test'), 'w');
      const stream = fs.createWriteStream(null, { fd });
      stream.end('ok');
      await once(stream, 'close');
      for (const arg of [undefined, null]) {
        const res = spawnSync(process.execPath, arg, {
          cwd: workDir, encoding: 'utf8', env: { GIT_CEILING_DIRECTORIES: 'invalid' },
          input: 'console.log(JSON.stringify([process.cwd(),process.env.GIT_CEILING_DIRECTORIES]))',
          timeout: 10000,
        });
        assert.equal(res.status, 0, res.stderr);
        assert.deepEqual(JSON.parse(res.stdout), [workDir, path.dirname(workDir)]);
      }
      return { ok: true };
    }, runReview: async () => ({ findings: [] }) });
  assert.equal(out.code, 0, JSON.stringify(out));
  assert.ok(out.log.some(s => s.step === 'worktree' && s.reused && s.local));
  assert.equal(poolStatus({ repoRoot })[0].holder, null);
});

function scheduleFixture(t) {
  const f = fixture(t);
  const { root, repoRoot } = f;
  const REPORT = path.join(root, 'report');
  const promptPath = write(root, 'prompt', '시험용 예약 지시문입니다.');
  const stateDir = path.join(root, 'state');
  const wtRoot = path.join(root, 'once');
  const schedule = ({ dirty = false, mode = 'on', ...options } = {}) => scheduler.runScheduledTask({
      // 이 fixture는 Claude 구독 경로와 기존 워커 계약을 검사한다. 실제 구독 분기는 네온 통합 시험에서 확인한다.
      catalog: { ...C.loadCatalog(), tasks: C.loadCatalog().tasks.map(t => t.mode === 'local-rotate' ? { ...t, model: 'claude-opus-5-5' } : t) },
    id: 'synk-daily-lab', mainRepo: repoRoot, repoRoot, stateDir, appTasksDir: path.join(root, 'app'),
    promptPath, env: { ...process.env, SYNK_CLAUDE_SCHED_WT_ROOT: wtRoot, SYNK_WARM_POOL: mode, REPORT, DIRTY: dirty ? '1' : '' },
    notifyImpl: async () => ({ ok: true }), ...options,
  });
  return { ...f, stateDir, schedule, wtRoot, reported: () => fs.readFileSync(REPORT, 'utf8') };
}

// 이 시험과 아래 「풀 포화와 off는…」은 진짜 예약 회차를 여러 번 돌며 결과만 본다(속도를 재지 않는다). 올리기 전 시험의 기본 제한(120초)은
// PC가 바쁘면 모자란다 — 12-19에 134.9초, 12-20에 135.3초와 155.3초에서 끊겨 다른 변경의 올리기가 멈췄다. 이 둘에만 5분을 준다.
test('미반영 예약 5회 뒤에도 보존본과 네 슬롯이 서로 독립적으로 남는다', { timeout: 300_000 }, async t => {
  const { repoRoot, take, schedule, reported } = scheduleFixture(t);
  const first = await schedule();
  assert.equal(first.status, 'ok', JSON.stringify(first));
  const pool = defaultPoolDir(repoRoot);
  const slot = path.join(pool, 'slot-1');
  assert.equal(reported(), slot);
  assert.equal(first.preservedWorktree, null);
  const saved = new Set();
  for (let i = 0; i < 5; i++) {
    const next = await schedule({ dirty: true });
    assert.equal(next.status, 'ok', JSON.stringify(next));
    assert.equal(reported(), slot);
    assert.equal(path.dirname(next.preservedWorktree), pool + '-preserved');
    saved.add(next.preservedWorktree);
    assert.equal(fs.existsSync(slot + '.synk-warm-slot.json.preserve'), false);
    assert.ok(poolStatus({ repoRoot }).every(s => !s.holder));
  }
  assert.equal(saved.size, 5);
  for (let i = 1; i <= 4; i++) {
    const l = take();
    assert.equal(l.fallback, false);
    assert.equal(l.slot, i);
    assert.ok(!fs.existsSync(path.join(l.slotDir, 'result.txt')));
  }
  for (const dir of saved) {
    assert.equal(fs.readFileSync(path.join(dir, 'result.txt'), 'utf8'), 'keep');
    assert.equal(git(dir, 'status', '--porcelain=v1', '-uall'), '?? result.txt');
  }
});

test('중단된 임대는 깨끗하면 재사용하고 미푸시 커밋은 풀 밖으로 옮긴다', t => {
  const { take, give, first, last } = fixture(t);
  const a = take({ targetCommit: first });
  const guard = a.markerFile + '.preserve';
  fs.writeFileSync(guard, a.token);
  give(a, { reset: false });
  fs.writeFileSync(a.lockFile, JSON.stringify({ token: a.token, expiresAt: Date.now() - 1 }));
  const b = take({ targetCommit: first });
  assert.equal(b.reused, true);
  assert.equal(b.slotDir, a.slotDir);
  assert.equal(fs.existsSync(guard), false);
  git(b.slotDir, 'reset', '--hard', last);
  fs.writeFileSync(guard, b.token);
  give(b, { reset: false });
  const c = take({ targetCommit: first });
  assert.equal(c.fallback, false);
  assert.equal(c.slotDir, a.slotDir);
  assert.equal(git(c.preservedWorktree, 'rev-parse', 'HEAD'), last);
  clean(c, first);
  fs.writeFileSync(guard, c.token);
  give(c, { reset: false });
  assert.equal(path.dirname(c.slotDir), defaultPoolDir(c.repoRoot));
  fs.rmSync(c.slotDir, { recursive: true });
  const d = take({ targetCommit: first, slotCount: 1 });
  assert.equal(d.fallback, false);
  assert.equal(d.slotDir, a.slotDir);
  assert.equal(fs.existsSync(guard), false);
  assert.equal(git(c.preservedWorktree, 'rev-parse', 'HEAD'), last);
  clean(d, first);
});

test('풀 포화와 off는 일회성 사본을 정리하고 off에서 기존 데운 사본을 계속 쓴다', { timeout: 300_000 }, async t => {
  const { take, give, schedule, wtRoot, reported, stateDir } = scheduleFixture(t);
  const busy = Array.from({ length: 4 }, () => take());
  const lock = await scheduler.acquireWorktreeCreateLock({ stateDir, waitMs: 0, nowMs: Date.now });
  let unlocked = false;
  const timer = setTimeout(() => { lock.풀기(); unlocked = true; }, 500);
  try {
    const result = await schedule({ worktreeLockPollMs: 20, worktreeLockWaitMs: 5000, spawnSyncImpl(cmd, args, opts) {
      if (args.includes('add') && args.includes('worktree') && !unlocked) throw new Error('생성 잠금 무시');
      return spawnSync(cmd, args, opts);
    } });
    assert.equal(result.status, 'ok', JSON.stringify(result));
    assert.ok(unlocked);
    assert.equal(path.dirname(reported()), wtRoot);
    assert.ok(!fs.existsSync(reported()));
  } finally {
    clearTimeout(timer);
    if (!unlocked) lock.풀기();
    for (const l of busy) give(l);
  }
  assert.equal((await schedule({ mode: 'off' })).status, 'ok');
  assert.equal(path.dirname(reported()), wtRoot);
  assert.ok(!fs.existsSync(reported()));
  const id = 'synk-daily-lab-versions';
  const warm = scheduler.warmWorktreeOf(id, wtRoot);
  for (const opts of [{ mode: 'off' }, { useWarmPool: false }]) {
    const out = await schedule({ id, ...opts });
    assert.equal(out.status, 'ok', JSON.stringify(out));
    assert.equal(reported(), warm.dir);
    assert.ok(fs.existsSync(warm.dir));
  }
});

test('바깥 정션은 해석하고 내부 링크는 거절하며 요청한 sparse 상태에 맞춰 재대여한다', t => {
  const { root, repoRoot, take, give } = fixture(t);
  const alias = path.join(root, 'alias');
  const type = process.platform === 'win32' ? 'junction' : 'dir';
  fs.symlinkSync(repoRoot, alias, type);
  const full = take({ repoRoot: alias });
  assert.equal(full.fallback, false);
  assert.equal(full.repoRoot, repoRoot);
  const light = take({ lightSparse: true });
  assert.equal(light.fallback, false);
  assert.equal(fs.existsSync(path.join(light.slotDir, 'docs/캐릭터/a.txt')), false);
  give(full);
  give(light);
  for (const expected of [light, full, light, full]) {
    const sparseChanges = [];
    const l = take({ lightSparse: expected.lightSparse, gitImpl(args, opts) {
      if (args[2] === 'sparse-checkout') sparseChanges.push(args[3]);
      return spawnSync('git', args, { ...opts, encoding: 'utf8', windowsHide: true });
    } });
    assert.deepEqual(sparseChanges, []);
    assert.equal(l.slotDir, expected.slotDir);
    assert.equal(l.fallback, false);
    give(l, { reset: false });
  }
  const real = path.join(root, 'real');
  fs.mkdirSync(real);
  fs.symlinkSync(real, path.join(repoRoot, 'linked'), type);
  const foreign = take({ poolDir: path.join(repoRoot, 'linked', 'pool') });
  assert.equal(foreign.fallbackReason, 'WARM_SLOT_FOREIGN');
  assert.deepEqual(fs.readdirSync(real), []);
});

test('대여 시한은 개별 Git 명령에도 적용된다', t => {
  const { take, give } = fixture(t);
  const times = [];
  const lease = take({ timeoutMs: 15_000, gitTimeoutMs: 8_000, gitImpl(args, opts) {
    times.push(opts.timeout);
    return spawnSync('git', args, { ...opts, encoding: 'utf8', windowsHide: true });
  } });
  assert.ok(times.length && times.every(ms => ms > 0 && ms <= 8000));
  give(lease);
});

test('전체 시한이 남았으면 느린 Git 명령을 끊지 않고, 끊기면 어느 명령인지 알린다', t => {
  // 2026-12-25 06시 40분 회차는 27분 걸려 편 사본을 10분 한도의 reset에서 버리고 다른 자리에서 처음부터 다시 폈다. 끊긴 reset은 24분 36초에 끝났다.
  // 실제로 기다리지 않고, 받은 한도가 그날 걸린 시간보다 짧으면 끊긴 답을 돌려준다.
  const { repoRoot, take, give } = fixture(t);
  const took = { reset: 25 * 60_000, status: 63_000 };
  const lockFile = path.join(defaultPoolDir(repoRoot), 'slot-1.slot.lock.json');
  const cut = [], short = [];
  const gitImpl = (args, opts) => {
    let lease = null;
    try { lease = JSON.parse(fs.readFileSync(lockFile, 'utf8')); } catch { /* 아직 빌리기 전 */ }
    if (lease && lease.expiresAt - Date.now() < opts.timeout) short.push(args[2]);
    if (opts.timeout < (took[args[2]] ?? 0)) { cut.push(args[2]); return { status: null, stdout: '', stderr: 'spawnSync git ETIMEDOUT' }; }
    return spawnSync('git', args, { ...opts, encoding: 'utf8', windowsHide: true });
  };
  const slow = { timeoutMs: 2 * 3600_000, leaseTtlMs: 20 * 60_000, gitImpl };
  const a = take(slow);
  assert.equal(a.fallback, false);
  // 앞 회차가 도중에 꺼져 보존 표시만 남은 깨끗한 사본은 옮기지 않고 다시 쓴다.
  fs.writeFileSync(a.markerFile + '.preserve', a.token);
  give(a, { reset: false });
  const b = take(slow);
  assert.equal(b.slotDir, a.slotDir);
  assert.equal(b.reused, true);
  assert.equal(b.preservedWorktree ?? null, null);
  give(b);
  assert.deepEqual([cut, short], [[], []], '끊긴 명령도, 임대가 먼저 끝날 명령도 없다');

  const told = [];
  assert.equal(acquireWarmWorktree({ repoRoot, lightSparse: false, fetchRemote: null, env: { SYNK_WARM_POOL: 'on' }, gitImpl,
    timeoutMs: 10 * 60_000, onFallback: (...why) => { told.push(why); return null; } }), null);
  assert.equal(told[0][0], 'WARM_SLOT_GIT_FAILED');
  assert.match(told[0][1], /reset --hard.*ETIMEDOUT/);
});

test('대여 직후 예산이 부족하면 워커를 시작하지 않고 임대를 해제한다', async t => {
  const { schedule, repoRoot, reported } = scheduleFixture(t);
  const start = Date.now();
  const result = await schedule({
    outerLimitMs: scheduler.CLEANUP_RESERVE_MS + scheduler.MIN_WORKER_MS + 30_000,
    nowImpl: () => start + (fs.existsSync(path.join(defaultPoolDir(repoRoot), 'slot-1')) ? 31_000 : 0),
  });
  assert.equal(result.status, 'skipped_budget_exhausted');
  assert.throws(reported, { code: 'ENOENT' });
  assert.equal(poolStatus({ repoRoot })[0].holder, null);
});

test('일회성 사본 정리 실패가 판정과 원장 기록을 덮어쓰지 않는다', async t => {
  const { repoRoot, root } = fixture(t);
  const ledgerFile = path.join(root, 'ledger.json');
  const warn = t.mock.method(console, 'warn', () => {});
  const remove = fs.rmdirSync;
  let temp;
  const result = await runAutonomyCycle({ repo: repoRoot, useWarmPool: false, ledgerFile,
    cards: [{ cycle: 'DEPT_UPGRADE', key: 'cleanup', title: 'demo', size: 'small', targetFiles: ['lib/a.txt'] }],
    comprehension(_, { workDir }) {
      temp = path.dirname(workDir);
      assert.match(path.basename(temp), /^synk-once-/);
      t.mock.method(fs, 'rmdirSync', (p, ...opts) => {
        remove(p, ...opts);
        if (p === temp) throw new Error('cleanup failure');
      });
      return 1;
    } });
  assert.equal(result.decisions[0].status, 'ADMITTED');
  assert.ok(fs.existsSync(ledgerFile));
  assert.ok(warn.mock.calls.some(c => c.arguments[0].includes('cleanup failure')));
});

test('원장만 주입하고 풀을 끄면 원본에서 판정한다', async () => {
  const result = await runAutonomyCycle({ useWarmPool: false, store: createMemoryStore(),
    cards: [{ cycle: 'DEPT_UPGRADE', key: 'in-memory', title: 'demo', size: 'small', targetFiles: ['lib/a.txt'] }],
    comprehension(_, { workDir }) { assert.equal(workDir, process.cwd()); return 1; } });
  assert.equal(result.decisions[0].status, 'ADMITTED');
});

test('워커는 풀을 끄거나 대여가 실패하면 원본 스냅샷에서 시작한다', async t => {
  const { root, repoRoot } = fixture(t);
  const invalid = write(root, 'not-a-dir', '');
  for (const useWarmPool of [false, true]) {
    const poolDir = useWarmPool ? path.join(invalid, 'pool') : path.join(root, 'unused');
    const out = await runner.runWorkerReviewLoop({ repoRoot, poolDir, useWarmPool, allowedPaths: ['lib'], lowIntegrity: false,
      runWorker: async ({ workDir }) => {
        assert.equal(fs.readFileSync(path.join(workDir, 'lib/a.txt'), 'utf8'), 'two');
        return { ok: true };
      }, runReview: async () => ({ findings: [] }) });
    assert.equal(out.code, 0, JSON.stringify(out));
    assert.equal(out.log.some(s => s.step === 'worktree' && s.fallback), useWarmPool);
    assert.equal(fs.existsSync(poolDir), false);
  }
});

test('워커의 슬롯 복사와 반납 오류는 부분 복사본을 버리고 원본 스냅샷으로 복구한다', async t => {
  const { repoRoot } = fixture(t);
  const pool = defaultPoolDir(repoRoot);
  const read = fs.openSync;
  const remove = fs.rmSync;
  write(repoRoot, 'lib/a.txt', 'edited');
  for (const stage of ['copy', 'release']) {
    let failed = false;
    const hook = stage === 'copy'
      ? t.mock.method(fs, 'openSync', (file, ...args) => {
        if (file === path.join(pool, 'slot-1', 'lib', 'a.txt')) {
          failed = true;
          throw new Error('irregular_source_file');
        }
        return read(file, ...args);
      })
      : t.mock.method(fs, 'rmSync', (file, ...args) => {
        remove(file, ...args);
        if (file === path.join(pool, 'slot-1.slot.lock.json')) {
          failed = true;
          throw new Error('release failure');
        }
      });
    try {
      const out = await runner.runWorkerReviewLoop({ repoRoot, allowedPaths: ['lib'], lowIntegrity: false,
        runWorker: async ({ workDir }) => {
          assert.equal(fs.readFileSync(path.join(workDir, 'lib/a.txt'), 'utf8'), 'edited');
          return { ok: true };
        }, runReview: async () => ({ findings: [] }) });
      assert.equal(out.code, 0, JSON.stringify(out));
      assert.ok(failed);
      assert.ok(out.log.some(s => s.step === 'worktree' && s.fallback && s.reason));
      assert.equal(poolStatus({ repoRoot })[0].holder, null);
    } finally { hook.mock.restore(); }
  }
});

test('이름 변경 양쪽과 서브테스트 옵션을 감시한다', t => {
  const { repoRoot, run } = fixture(t);
  run('mv', 'lib/a.txt', 'lib/b.txt');
  const dirty = scope.repoDirtyMap(repoRoot);
  assert.equal(dirty.get('lib/a.txt'), 'absent');
  assert.ok(dirty.has('lib/b.txt'));
  for (const flag of ['skip', 'todo', 'only']) {
    const src = "test('root', t => t.test('sub', { " + flag + ": true }, () => {}))";
    assert.equal(weak.astTestInfo(src).skips, 1);
    assert.equal(weak.astTestInfo(src.replace('true', 'false')).skips, 0);
  }
});

test('WAL은 중복 경로를 생성 전에 거부하고 깨진 항목을 복구 대상으로 삼지 않는다', t => {
  const { repoRoot } = fixture(t);
  const runId = 'duplicate';
  const entry = { op: 'DELETE', rel: 'lib/a.txt', baseStartHash: 'A'.repeat(64) };
  const walDir = wal.walDirFor(repoRoot, runId);
  for (const rel of ['lib/a.txt', './lib/a.txt', 'lib\\a.txt']) {
    assert.throws(() => wal.commitWithWal({ repoRoot, runId, entries: [entry, { ...entry, rel }] }), /duplicate_path/);
  }
  assert.equal(fs.existsSync(walDir), false);
  write(walDir, 'manifest.json', JSON.stringify({ repoRoot, runId, entries: [null] }));
  const tmp = write(walDir, 'manifest.json.interrupted.tmp', '{');
  const recovered = wal.recoverOrRollbackWal({ repoRoot, runId, platform: process.platform === 'win32' ? 'linux' : 'win32' });
  assert.equal(fs.existsSync(tmp), false);
  assert.equal(recovered.note, 'manifest_target_rejected');
  assert.equal(fs.readFileSync(path.join(repoRoot, 'lib/a.txt'), 'utf8'), 'two');
});

test('검색 URL은 호스트 인용으로만 세고 검색 공급자가 없으면 이전 공급자를 쓴다', async t => {
  const url = site.경량검색읽기(['https://synk.im/SYNK']);
  assert.equal(url.답, '');
  assert.equal(url.언급, false);
  assert.equal(url.인용, true);
  const key = 'SYNK_SITE_CHECK_MODE', old = process.env[key];
  t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
  process.env[key] = 'light_search';
  let calls = 0;
  const data = await site.회차재기({ 사이ms: 0, 질문들: [{ id: 'Q1', 글: 'test' }], 묻기: {
    기존: () => { calls++; return { 답: 'a'.repeat(220), 검색주소: [], 인용주소: [] }; },
  } });
  assert.equal(calls, 1);
  assert.equal(data.서비스[0].이름, '기존');
});
