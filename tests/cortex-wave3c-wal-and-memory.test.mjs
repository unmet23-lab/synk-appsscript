import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import wal from '../tools/worker-loop/win32-wal-legacy.cjs';
import memory from '../tools/lib/워커기억주입.js';
import bridge from '../tools/lib/cortex-native-bridge.cjs';
import { pin, native } from './_cortex-native.cjs';
import { machineLoad, cpuWindow, bareSave, loadText, loadWatch } from './_부하판정.cjs';
import { measureBatches } from './_wal-batches.cjs';
import { CORPORATE_INTERNAL_MODULES, isHardForbiddenPath, checkSolioIsolation, MAX_ARCHIVE_ENTRY_BYTES } from '../tools/check-solio-isolation.mjs';
import { asar, zip } from './fixtures/cortex-archives.mjs';
import cargo from '../tools/lib/cargo-artifact.cjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const win = process.platform === 'win32';
const sha = s => createHash('sha256').update(s).digest('hex');
const mode = value => { process.env.SYNK_CORTEX_NATIVE = value; };
const crashCode = 'CORTEX_NATIVE_MUTATING_CRASH_RECOVERY_REQUIRED';
const median = values => [...values].sort((a,b) => a-b)[Math.floor(values.length / 2)];
const id = file => { const s = fs.statSync(file, { bigint: true }); return String(s.dev) + ':' + s.ino; };
const originalMode = process.env.SYNK_CORTEX_NATIVE;
test.afterEach(() => {
  if (originalMode === undefined) delete process.env.SYNK_CORTEX_NATIVE;
  else mode(originalMode);
});

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wave3c-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}
function write(dir, rel, bytes) {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, bytes);
  return file;
}
function fixture(t, n = 1) {
  const repoRoot = temp(t);
  const sourcePath = write(repoRoot, 'candidate', Buffer.from([0, 9, 255, 32, 10]));
  const sourceHash = sha(fs.readFileSync(sourcePath));
  const entries = Array.from({ length: n }, (_, i) => {
    const rel = '작업 폴더/' + i + '.txt';
    const target = write(repoRoot, rel, 'before');
    return { op: 'MODIFY', rel, baseStartHash: sha('before'), baseStartFileId: id(target), sourcePath, sourceHash };
  });
  const runId = 'wave3c';
  // Request an actual subprocess exit for native crash tests. The JS
  // implementation uses its in-process SimulatedCrash hook.
  return { repoRoot, runId, entries, __testNativeCrash: true, target: path.join(repoRoot, entries[0].rel), sourcePath,
    walDir: wal.walDirFor(repoRoot, runId) };
}
function rights(dir, file) {
  const mode = fs.statSync(file).mode & 0o777;
  if (!win) return { mode };
  const save = path.join(dir, 'rights.txt');
  execFileSync('icacls.exe', [file, '/save', save], { windowsHide: true });
  const acl = fs.readFileSync(save, 'utf16le').split(/\r?\n/).find(line => line.startsWith('D:'));
  assert.ok(acl);
  return { mode, protected: /^D:[A-Z]*P/.test(acl), aces: acl.match(/\([^()]+\)/g)?.sort() };
}

test('Both installers and both isolation policies include the Wave 3C dependencies', () => {
  assert.equal(cargo.cargoBuildEnv({}).CARGO_TARGET_DIR, path.join(root, '.tmp', 'cortex-cargo-target'));
  assert.equal(cargo.cargoBuildEnv({ CARGO_TARGET_DIR: 'custom' }).CARGO_TARGET_DIR, 'custom');
  for (const name of ['worker-loop', 'purge-gate', 'assimilation-gate', '자동화서버/jobs']) {
    assert.ok(CORPORATE_INTERNAL_MODULES.includes(name));
    assert.ok(isHardForbiddenPath('tools/' + name + '/runner.cjs'));
  }
  assert.equal(isHardForbiddenPath('tools/worker-loop-example/runner.cjs'), false);
});

test('large ASAR and ZIP containers have the same entry budget inside a folder', native, t => {
  const dir = temp(t);
  const raw = Buffer.alloc(MAX_ARCHIVE_ENTRY_BYTES / 2);
  for (const ext of ['asar', 'zip']) {
    const bytes = ext === 'asar'
      ? Buffer.concat([asar({ a: { offset: '0', size: raw.length }, b: { offset: String(raw.length), size: raw.length } }), raw, raw])
      : zip([{ name: 'a', raw }, { name: 'b', raw }]);
    assert.ok(bytes.length > MAX_ARCHIVE_ENTRY_BYTES);
    const file = write(dir, ext + '/resources/app.' + ext, bytes);
    for (const engine of ['off', 'require']) {
      mode(engine);
      for (const bundle of [file, path.join(dir, ext)]) {
        const r = checkSolioIsolation({ skipSource: true, bundlePaths: [bundle] });
        assert.equal(r.meta.engine, engine === 'off' ? 'js' : 'rust');
        assert.deepEqual(r.violations, []);
        assert.equal(r.scannedBundleEntries, bundle === file ? 2 : 3);
      }
    }
  }
});

// The JS engine sets Windows ACLs through PowerShell and icacls, and win32-acl.cjs gives each child its own safety limit.
// On a busy PC one of them can run out (12-19 and 12-20: icacls at 30 s four times, the compile at 180 s once). The commit then
// fails closed. That is late, not wrong, but only in the words a limit leaves and only once that much time has passed:
// the same words sooner, or any other reason, still fail.
const BRIDGE_LIMITS = [
  [/^(?:error:Win32 브리지 캐시 폴더 DACL 실패:|wal_dir_dacl_failed) \{"status":"icacls_failed","error":"spawnSync .*icacls\.exe ETIMEDOUT"\}$/, 30_000],
  // icacls /save ran out, so there was no ACL to read (12-22). A folder with someone else's ACE names it in sddl.
  [/^(?:error:Win32 브리지 캐시 폴더 DACL 실패:|wal_dir_dacl_failed) \{"status":"foreign_ace","sid":"S-1-[0-9-]+","sddl":""\}$/, 30_000],
  [/^error:Win32 브리지 컴파일 실패\(null\): $/, 180_000],
  [/^error:Win32 브리지의 PowerShell 7 탐지가 끝나지 않았다\(ETIMEDOUT\)/, 20_000],
  [/^error:Win32 브리지 실패\(null\): $/, 120_000],
];
// The WAL folder is locked by the same icacls before anything is staged. That refusal removes the folder and has nothing to recover.
const unlocked = result => result.reason === 'wal_dir_dacl_failed';
const commitReason = result => unlocked(result) ? result.reason + ' ' + JSON.stringify(result.detail) : result.reason;
const commitRecovery = result => unlocked(result) ? 0 : result.recovery?.code;
const bridgeLate = (result, ms) => win && result.code === 5
  && BRIDGE_LIMITS.some(([words, limit]) => ms >= limit && words.test(result.reason));

// WAL calls whose verdict must not depend on how fast the JS engine's bridge gets ready. commit() and recover() return null when
// the bridge stayed late: up to three late tries or two minutes per test. After a late commit (a simulated crash it never reached
// included) the target and the source are as they were. After a late recovery the WAL folder still holds the original, the import
// and its log, so the same recovery may run again. judge() goes last, because a failure after t.skip is hidden.
function bridgeCommits(t) {
  const watch = win ? loadWatch() : null;
  const late = [];
  const began = performance.now();
  const snapshot = file => fs.existsSync(file) && { id: id(file), bytes: fs.readFileSync(file) };
  function untilReady(engine, run, reasonOf, kept) {
    if (!watch || engine !== 'off') return run();
    const before = kept();
    do {
      const start = performance.now();
      const result = run();
      const ms = performance.now() - start;
      const reason = reasonOf(result);
      if (!bridgeLate({ code: result.code, reason }, ms)) return result;
      late.push(Math.round(ms) + ' ms ' + reason);
      watch.missed();
      assert.deepEqual(kept(result), before, JSON.stringify(result));
    } while (late.length < 3 && performance.now() - began < 120_000);
    return null;
  }
  return {
    commit: (f, engine) => untilReady(engine, () => wal.commitWithWal(f), commitReason,
      result => [result ? commitRecovery(result) : 0, fs.existsSync(f.walDir), snapshot(f.target), snapshot(f.sourcePath)]),
    recover(f, engine) {
      const inWal = name => path.join(f.walDir, name);
      // A bridge stopped at its limit may already have moved the import to rb-0, where the next recovery looks for it.
      const imported = () => snapshot(f.target) || snapshot(inWal('rb-0'));
      return untilReady(engine, () => wal.recoverOrRollbackWal(f),
        result => result.items?.length === 1 && result.items[0].action === 'error' ? 'error:' + result.items[0].error : '',
        () => [fs.existsSync(inWal('manifest.json')), snapshot(inWal('old-0')), imported(), snapshot(f.sourcePath)]);
    },
    judge() {
      t.diagnostic('late: ' + late.join(', '));
      if (!watch.skipIfLoaded(t, 'JS engine PowerShell bridge within its limits')) {
        assert.fail('JS engine PowerShell bridge ran out of time in a quiet run: ' + late.join(', '));
      }
    },
  };
}

test('CREATE MODIFY DELETE preserve bytes, modes and inherited / protected ACEs', native, t => {
  const watch = loadWatch();
  const late = [];
  /** One commit on fresh files. Returns null when the JS engine's bridge was late and left every target as it was. */
  const commit = engine => {
    const f = fixture(t, 2);
    const protectedTarget = path.join(f.repoRoot, f.entries[1].rel);
    const created = path.join(f.repoRoot, '작업 폴더', 'new.txt');
    const peer = write(f.repoRoot, '작업 폴더/peer.txt', '');
    const deleted = write(f.repoRoot, 'remove.txt', 'old');
    if (win) {
      for (const [file, args] of [[f.target, []], [protectedTarget, ['/inheritance:d']]]) {
        execFileSync('icacls.exe', [file, ...args, '/grant', '*S-1-1-0:(R)'], { windowsHide: true });
      }
    }
    fs.chmodSync(f.target, 0o444);
    fs.chmodSync(f.sourcePath, 0o444);
    if (!win) {
      fs.chmodSync(protectedTarget, 0o640);
      f.entries[1].mode = 0o755;
    }
    const before = [f.target, protectedTarget, peer].map(p => rights(f.repoRoot, p));
    if (!win) { before[1].mode = 0o751; before[2].mode = 0o644; }
    f.entries.push({ op: 'CREATE', rel: '작업 폴더/new.txt', sourcePath: f.sourcePath,
      sourceHash: f.entries[0].sourceHash, mode: 0o644, baseStartHash: null },
    { op: 'DELETE', rel: 'remove.txt', baseStartHash: sha('old') });
    mode(engine);
    const start = performance.now();
    const result = wal.commitWithWal(f);
    const ms = performance.now() - start;
    const reason = commitReason(result);
    if (engine === 'off' && bridgeLate({ code: result.code, reason }, ms)) {
      late.push(Math.round(ms) + ' ms ' + reason);
      watch.missed();
      assert.equal(commitRecovery(result), 0, JSON.stringify(result));
      assert.deepEqual([f.target, protectedTarget, deleted].map(p => fs.readFileSync(p, 'utf8')), ['before', 'before', 'old']);
      assert.equal(fs.existsSync(created), false);
      assert.deepEqual([f.target, protectedTarget].map(p => rights(f.repoRoot, p)), before.slice(0, 2));
      return null;
    }
    assert.equal(result.code, 0, JSON.stringify(result));
    assert.equal(result.cleanupError, undefined);
    assert.equal(fs.existsSync(f.walDir), false);
    assert.equal(fs.existsSync(deleted), false);
    assert.equal(fs.statSync(f.sourcePath).mode & 0o222, 0);
    const actual = [f.target, protectedTarget, created].map(p => {
      assert.deepEqual(fs.readFileSync(p), fs.readFileSync(f.sourcePath));
      return rights(f.repoRoot, p);
    });
    assert.deepEqual(actual, before);
    return { imported: result.imported, actual };
  };
  // This test is about what a commit preserves, not how fast, so ask again after a late bridge. A second 180 s compile
  // would use up most of the push gate's 15 minutes, so stop asking after two minutes and let the load decide.
  const began = performance.now();
  let js;
  do js = commit('off'); while (!js && late.length < 3 && performance.now() - began < 120_000);
  const rust = commit('require');
  if (!js) {
    t.diagnostic('late: ' + late.join(', '));
    if (!watch.skipIfLoaded(t, 'JS engine PowerShell bridge within its limits')) {
      assert.fail('JS engine PowerShell bridge ran out of time in a quiet run: ' + late.join(', '));
    }
    return;
  }
  assert.deepEqual(rust, js);
});

test('Both engines reject changed bytes, replaced identities, links and frozen-source changes', native, t => {
  const bridged = bridgeCommits(t);
  let gaveUp = false;
  for (const engine of ['off', 'require']) {
    mode(engine);
    for (const replace of [false, true]) {
      const f = fixture(t);
      if (replace) {
        fs.renameSync(f.target, f.target + '.previous');
        fs.writeFileSync(f.target, 'before');
      } else fs.writeFileSync(f.target, 'external');
      const changed = id(f.target);
      const result = bridged.commit(f, engine);
      if (!result) { gaveUp = true; continue; }
      assert.equal(result.code, 5);
      assert.equal(result.reason, replace ? 'isolate_file_id_mismatch' : 'isolate_hash_mismatch');
      assert.equal(id(f.target), changed);
      assert.equal(fs.readFileSync(f.target, 'utf8'), replace ? 'before' : 'external');
    }
    const bad = fixture(t);
    fs.appendFileSync(bad.sourcePath, 'bad');
    assert.throws(() => wal.commitWithWal(bad), { exitCode: 13, reason: 'targets_modified_after_freeze' });
    assert.equal(fs.existsSync(bad.walDir), false);
    const f = fixture(t);
    const outside = temp(t);
    const external = write(outside, '0.txt', 'before');
    fs.symlinkSync(outside, path.join(f.repoRoot, 'link'), win ? 'junction' : 'dir');
    f.entries[0].rel = 'link/0.txt';
    assert.throws(() => wal.commitWithWal(f), { exitCode: 13, reason: 'linked_ancestor' });
    f.entries[0].rel = 'leaf';
    delete f.entries[0].baseStartFileId;
    fs.symlinkSync(win ? outside : external, path.join(f.repoRoot, 'leaf'), win ? 'junction' : 'file');
    assert.equal(wal.commitWithWal(f).code, 5);
    assert.equal(fs.readFileSync(external, 'utf8'), 'before');
    assert.ok(fs.lstatSync(path.join(f.repoRoot, 'leaf')).isSymbolicLink());
  }
  if (gaveUp) bridged.judge();
});

for (const [writer, reader] of [['require', 'off'], ['off', 'require']]) {
  for (const step of ['STEP1_ISOLATING', 'STEP2_ISOLATED', 'STEP3_LINKED']) {
    test('WAL v1 ' + writer + ' to ' + reader + ' after ' + step + ' restores and retries', native, t => {
      const f = fixture(t);
      const original = id(f.target);
      const bridged = bridgeCommits(t);
      let crashed = true;
      mode(writer);
      try {
        const early = bridged.commit({ ...f, __testCrashAfter: step + ':0' }, writer);
        assert.equal(early, null, 'the simulated crash never came: ' + JSON.stringify(early));
        crashed = false;
      } catch (error) {
        if (error.code !== (writer === 'require' ? crashCode : 'SIMULATED_CRASH')) throw error;
      }
      if (!crashed) return bridged.judge();
      const rows = fs.readFileSync(path.join(f.walDir, 'wal.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
      assert.equal(rows.at(-1).state, step);
      for (const [i, row] of rows.entries()) {
        assert.equal(row.schema, 'synk-cortex-wal/v1');
        assert.equal(row.seq, i + 1);
        assert.equal(row.targetRelPath, f.entries[0].rel);
        assert.equal(row.baseStartHash, sha('before'));
        assert.equal(row.runId, f.runId);
      }
      if (writer === 'require') assert.ok(fs.existsSync(path.join(f.walDir, 'wal.lock')));
      if (step === 'STEP2_ISOLATED') assert.equal(fs.existsSync(f.target), false);
      mode(reader);
      const result = bridged.recover(f, reader);
      if (!result) return bridged.judge();
      assert.equal(result.code, 0, JSON.stringify(result));
      assert.equal(fs.existsSync(f.walDir), false);
      assert.equal(id(f.target), original);
      assert.equal(fs.readFileSync(f.target, 'utf8'), 'before');
      assert.equal(wal.recoverOrRollbackWal(f).note, 'no_wal');
      if (step !== 'STEP1_ISOLATING') assert.notEqual(id(path.join(result.archiveDir, 'old-0')), original);
      const retry = bridged.commit(f, reader);
      if (!retry) return bridged.judge();
      assert.equal(retry.code, 0, JSON.stringify(retry));
      assert.deepEqual(fs.readFileSync(f.target), fs.readFileSync(f.sourcePath));
    });
  }
}

test('Only a pre-start failure allows auto to use the JS implementation', async t => {
  const dir = temp(t);
  const key = win ? 'LOCALAPPDATA' : 'SYNK_CORTEX_BIN_DIR';
  const saved = process.env[key];
  process.env[key] = dir;
  try {
    const f = fixture(t);
    const input = { cardsRoot: ledger(t), prompt: '본문', command: 'git push' };
    mode('require');
    assert.throws(() => wal.commitWithWal(f), { code: 'CORTEX_NATIVE_REQUIRED_UNAVAILABLE' });
    await assert.rejects(memory.injectWorkerMemory(input), { code: 'CORTEX_NATIVE_REQUIRED_UNAVAILABLE' });
    assert.equal(fs.existsSync(f.walDir), false);
    mode('auto');
    assert.equal(wal.commitWithWal(f).code, 0);
    assert.deepEqual(fs.readFileSync(f.target), fs.readFileSync(f.sourcePath));
    assert.equal(wal.recoverOrRollbackWal(f).note, 'no_wal');
    // This test is about which engine answers, not how fast: the JS worker can miss the 180 ms budget on a busy
    // machine (12-19), so ask again after a late reply and let the load decide only when all three come late.
    const budget = budgetWatch('worker-memory reply within the 180 ms budget');
    const result = await budget.answer('auto', 'JS fallback', input);
    if (!result) return budget.judge(t);
    assert.equal(result.injected, true);
    assert.equal(result.cardIds[0], 'G-01');
  } finally {
    if (saved === undefined) delete process.env[key];
    else process.env[key] = saved;
  }
});

test('Native WAL reports conflict exit 5 and refuses a duplicate sequence before restoring', native, t => {
  mode('require');
  const f = fixture(t);
  fs.writeFileSync(f.target, 'external');
  const frame = bridge.runNativeCommandSync({ cmd: 'wal-commit', workspaceRoot: f.repoRoot,
    payload: { runId: f.runId, entries: f.entries } });
  assert.equal(frame.exitCode, 5);
  assert.equal(frame.result.code, 5);
  assert.equal(frame.result.recovery.code, 0);
  assert.equal(fs.existsSync(f.walDir), false);
  fs.writeFileSync(f.target, 'before');
  assert.throws(() => wal.commitWithWal({ ...f, __testCrashAfter: 'STEP2_ISOLATED:0' }), { code: crashCode });
  const file = path.join(f.walDir, 'wal.jsonl');
  const log = fs.readFileSync(file, 'utf8');
  fs.appendFileSync(file, log);
  const bad = wal.recoverOrRollbackWal(f);
  assert.equal(bad.code, 5);
  assert.equal(bad.note, 'corrupt_wal_entry');
  assert.equal(fs.existsSync(f.target), false);
  assert.equal(fs.readFileSync(path.join(f.walDir, 'old-0'), 'utf8'), 'before');
  fs.writeFileSync(file, log);
  assert.equal(wal.recoverOrRollbackWal(f).code, 0);
  assert.equal(fs.readFileSync(f.target, 'utf8'), 'before');
});

test('A real crash during rollback leaves a resumable journal, never a JS replay', native, t => {
  const f = fixture(t);
  mode('auto');
  assert.throws(() => wal.commitWithWal({ ...f, __testCrashAfter: 'STEP3_LINKED:0' }), { code: crashCode });
  assert.throws(() => wal.recoverOrRollbackWal({ ...f, __testCrashAfter: 'RB_ISOLATED:0' }), { code: crashCode });
  assert.equal(fs.existsSync(f.target), false);
  assert.ok(fs.existsSync(path.join(f.walDir, 'rb-0')));
  mode('off');
  assert.equal(wal.recoverOrRollbackWal(f).code, 0);
  assert.equal(fs.readFileSync(f.target, 'utf8'), 'before');
  for (const cmd of ['wal-commit', 'wal-recover']) {
    let replayed = false;
    assert.throws(() => bridge.runNativeCommandSync({
      cmd, env: { ...process.env, SYNK_CORTEX_NATIVE: 'auto' },
      spawnImpl: () => ({ pid: 123, error: Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }) }),
      jsFallback() { replayed = true; },
    }), { code: crashCode });
    assert.equal(replayed, false);
  }
});

test('A partial group rolls back in reverse and preserves edits made after publication', native, t => {
  mode('require');
  const f = fixture(t, 20);
  assert.throws(() => wal.commitWithWal({ ...f, __testCrashAfter: 'STEP2_ISOLATED:17' }), { code: crashCode });
  fs.appendFileSync(f.target, 'edited');
  const r = wal.recoverOrRollbackWal(f);
  assert.equal(r.code, 5);
  assert.deepEqual(r.items.map(i => i.idx), f.entries.map((_, i) => i).reverse());
  assert.equal(r.items.at(-1).action, 'preserved_user_edit');
  for (const [i, e] of f.entries.entries()) {
    const file = path.join(f.repoRoot, e.rel);
    if (i === 0) assert.ok(fs.readFileSync(file, 'utf8').endsWith('edited'));
    else assert.equal(fs.readFileSync(file, 'utf8'), 'before');
  }
  assert.equal(wal.recoverOrRollbackWal(f).code, 5);

  const f72 = fixture(t, 72);
  const originals = f72.entries.map((entry, i) => {
    const bytes = Buffer.from([0, i, 255, 13, 10]);
    fs.writeFileSync(path.join(f72.repoRoot, entry.rel), bytes);
    entry.baseStartHash = sha(bytes);
    return bytes;
  });
  assert.throws(() => wal.commitWithWal({ ...f72, __testCrashAfter: 'STEP2_ISOLATED:40' }), { code: crashCode });
  // All 72 targets must be isolated before publication, including the unlogged tail.
  for (const { rel } of f72.entries) assert.equal(fs.existsSync(path.join(f72.repoRoot, rel)), false, rel);
  const result = wal.recoverOrRollbackWal(f72);
  assert.equal(result.code, 0, JSON.stringify(result));
  assert.equal(result.items.length, f72.entries.length);
  for (const [i, { rel }] of f72.entries.entries()) {
    assert.deepEqual(fs.readFileSync(path.join(f72.repoRoot, rel)), originals[i], rel);
  }
});

// The WAL targets hold for a standalone run. The design (v4, build and run checks 3) keeps standalone and
// loaded results apart and never counts an unjudged run as a pass. A miss is judged only when the machine was quiet
// before, during and after the measurement: others' CPU while this process sleeps a second before and after, a small
// fsync on the same temporary volume for disk contention, and others' share of all CPU time while it measures
// (tests/_부하판정.cjs). After a miss it also reads this process's disk priority: tools/세션우선순위.js lowers it for whatever an
// AI session started, even midway, and that alone makes a batch 2.4 to 4 times slower without showing in CPU or fsync.
// A single save starts one process and flushes eight times in a row. A heavy writer on the same disk stalls only some flushes, which
// the median before and after hides, so the same start and flushes are also timed between the saves without the engine.
test('Native WAL with PowerShell unavailable measures real single-file and batch wall time', native, t => {
  mode('require');
  const bare = [];
  const watch = loadWatch({
    ending: () => machineLoad({ io: true }),
    meter: () => {
      const stop = cpuWindow();
      return () => ({ ...stop(), bare: bare.includes(null) ? null : median(bare), goal: 100 });
    },
  });
  const measure = count => {
    const f = fixture(t, count);
    const oldPath = process.env.PATH;
    try {
      process.env.PATH = path.dirname(process.execPath);
      const start = performance.now();
      const report = wal.commitWithWal(f);
      const ms = performance.now() - start;
      assert.equal(report.code, 0, JSON.stringify(report));
      assert.equal(report.imported.length, count);
      for (const e of f.entries) assert.equal(sha(fs.readFileSync(path.join(f.repoRoot, e.rel))), e.sourceHash);
      return ms / count;
    } finally { process.env.PATH = oldPath; }
  };
  measure(96);
  const singles = Array.from({ length: 5 }, () => {
    const ms = measure(1);
    bare.push(bareSave(8));
    return ms;
  });
  const single = median(singles);
  const { batches, first, avg } = measureBatches(measure);
  const met = single < 100 && avg < 5;
  const list = values => '[' + values.map(x => x?.toFixed(1) ?? '?').join(', ') + ']';
  t.diagnostic('single ' + single.toFixed(2) + ' ms median ' + list(singles) + ', without the engine ' + list(bare) + ', ' + batches.length + ' x 96 MODIFY ms/file ['
    + batches.map(x => x.toFixed(2)).join(', ') + '], trimmed mean ' + avg.toFixed(2)
    + (batches.length > 5 ? ' (first five ' + first.toFixed(2) + ')' : '') + '; before ' + loadText(watch.before));
  // Every commit above was still checked byte for byte, so only the targets are left to judge.
  if (!met && watch.skipIfLoaded(t, 'standalone targets (single < 100 ms, batch < 5 ms/file)')) return;
  assert.ok(single < 100, single + ' ms in a quiet run');
  assert.ok(avg < 5, avg + ' ms/file in a quiet run');
});

function ledger(t) {
  const cardsRoot = temp(t);
  const date = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const card = { 상태: '활성', 확인일: date, 스택: 'v1', 단계: ['git'], 도구: ['git'], 제목: '변경 확인', 행동: 'git diff', 중요도: '보통' };
  const cards = [
    { ...card, id: 'CHECK', 단계: ['검수'], 도구: ['검수묶음.mjs'], 행동: '한01012345678글 한Bearer ABCD123456글 CORTEX_NATIVE_MUTATING_CRASH_RECOVERY_REQUIRED tests/cortex-wave3b-workspace-and-scan.test.mjs ab12cd34-ef56-7890-abcd-ef1234567890 deadbeef-face-cafe-bead-deadbeefcafe' },
    { ...card, id: 'TEST', 단계: ['시험'], 도구: ['node --test'] },
    { ...card, id: 'VIDEO', 단계: ['편집'], 도구: ['ffmpeg'] },
    { ...card, id: 'STALE', 확인일: '2000-01-01' },
    { ...card, id: 'RETIRED', 스택: 'v0' },
    { ...card, id: 'UNUSED', 상태: '후보' },
    { ...card, id: 'G-02', 행동: 'token="fake value" user@example.invalid' },
    { ...card, id: 'G-01', 중요도: '높음', 행동: 'tools/file.js 🔎' },
    ...Array.from({ length: 9 }, (_, i) => ({ ...card, id: 'G-' + (10+i), 행동: 'x '.repeat(100) })),
  ];
  const dir = path.join(cardsRoot, 'docs', '현장카드');
  write(dir, 'cards.json', '\uFEFF' + JSON.stringify({ 활성스택: { current: 'v1' }, 은퇴스택: ['v0'], 카드: cards }));
  write(dir, '후보.json', JSON.stringify({ 카드: [{ ...card, id: 'FORBIDDEN', 중요도: '높음' }] }));
  write(dir, 'broken.json', '{');
  return cardsRoot;
}

// Both engines answer worker-memory within a 180 ms budget that includes starting the process or worker thread
// (MAX_TIMEOUT_MS in tools/lib/워커기억주입.js). On a busy machine a reply can miss it (12-15, 12-16): require mode
// rejects with CORTEX_NATIVE_TIMEOUT, while off, auto and prepareWorkerPrompt resolve with timedOut and the prompt
// unchanged. reply() makes one injectWorkerMemory call and takes a late reply as a miss only in the shape its mode
// promises, returning null so the test leaves out just the checks that need that answer and still runs the rest.
// Any other error or answer fails as before. answer() asks again after a late reply, so the content checks still run
// when the machine is busy for a moment; every late try stays a miss. Misses are judged last, like the WAL targets
// above: skipped when the machine was busy before, during or after, failed when it was quiet throughout.
const budgetWatch = what => {
  const watch = loadWatch({ sample: () => machineLoad({ spawn: true }) });
  const misses = [];
  const miss = label => { misses.push(label); watch.missed(); };
  /** engine: the SYNK_CORTEX_NATIVE mode to call injectWorkerMemory(options) in. */
  const reply = async (engine, label, options) => {
    const where = engine + ' ' + label;
    mode(engine);
    let result;
    try {
      result = await memory.injectWorkerMemory(options);
    } catch (error) {
      if (engine !== 'require' || error?.message !== 'CORTEX_NATIVE_TIMEOUT') throw error;
      miss(where);
      return null;
    }
    if (typeof result?.prompt !== 'string') assert.fail(where + ' answers with a prompt: ' + JSON.stringify(result));
    if (result.timedOut !== true) return result;
    assert.notEqual(engine, 'require', where + ' must reject a late reply, not answer it with timedOut');
    assert.equal(result.prompt, options.prompt, where + ' keeps the original prompt after a late reply');
    assert.equal(result.injected, false, where + ' injects nothing after a late reply');
    miss(where);
    return null;
  };
  return {
    miss,
    reply,
    /** Up to three tries for a test whose checks need the answer more than one timing. */
    async answer(engine, label, options) {
      for (let attempt = 1; attempt <= 3; attempt++) {
        const result = await reply(engine, attempt === 1 ? label : label + ' (try ' + attempt + ')', options);
        if (result) return result;
      }
      return null;
    },
    /** Call after every other check: a check that fails after t.skip is reported as skipped, not failed. */
    judge(t) {
      if (!misses.length) return;
      t.diagnostic('late: ' + misses.join(', '));
      if (!watch.skipIfLoaded(t, what)) assert.fail(what + ' missed in a quiet run: ' + misses.join(', '));
    },
  };
};

test('worker-memory matches JS card order, prompt, budget and masking for command and file rules', native, async t => {
  const budget = budgetWatch('worker-memory reply within the 180 ms budget');
  const cardsRoot = ledger(t);
  const prompt = '원본 그대로\npassword=unchanged';
  for (const input of [
    { command: 'git push', cardsRoot, maxCards: 9 }, { command: 'git add', cardsRoot, maxCards: 1 },
    { files: ['tools\\검수묶음.mjs', 'tools/공개.js'], expected: ['CHECK'] },
    { command: 'node --test', files: ['tools/바로올리기.js'], expected: ['TEST', 'G-01', 'G-02', 'G-10', 'G-11'] },
    { command: 'ffmpeg', files: ['Film.tsx'], expected: ['VIDEO'] },
    { command: 'unknown', files: ['src/plain.txt'], expected: [] },
  ]) {
    const label = input.command ?? input.files.join(' ');
    const js = await budget.answer('off', label, { prompt, cardsRoot, ...input });
    const rust = await budget.answer('require', label, { prompt, cardsRoot, ...input });
    if (js && rust) {
      assert.deepEqual(rust.cardIds, js.cardIds);
      assert.equal(rust.prompt, js.prompt);
      assert.equal(rust.injected, js.injected);
    }
    // Each engine that answered in time meets the expectations on its own.
    for (const result of [js, rust].filter(Boolean)) {
      assert.ok(result.prompt.endsWith(prompt));
      if (input.expected) {
        assert.deepEqual(result.cardIds, input.expected);
        assert.equal(result.injected, input.expected.length > 0);
        if (input.expected.includes('CHECK')) {
          assert.match(result.prompt, /한\[전화\]글 한Bearer \[지움\]글/);
          assert.ok(result.prompt.includes(crashCode));
          assert.ok(result.prompt.includes('tests/cortex-wave3b-workspace-and-scan.test.mjs'));
          assert.match(result.prompt, /\.test\.mjs \[지움\] \[지움\]/);
          assert.doesNotMatch(result.prompt, /ab12cd34|deadbeef/);
        }
      }
      if (input.maxCards === 9) {
        assert.deepEqual(result.cardIds.slice(0, 2), ['G-01', 'G-02']);
        assert.ok(result.cardIds.length > 5 && result.cardIds.length < 9);
        assert.doesNotMatch(result.prompt, /fake value|example\.invalid|FORBIDDEN|RETIRED|STALE|UNUSED/);
        assert.match(result.prompt, /token=\[지움\] \[메일\]/);
      }
    }
  }
  budget.judge(t);
});

test('worker-memory cold and warm native selection, plus end-to-end worker latency', native, async t => {
  const budget = budgetWatch('worker-memory reply and latency targets');
  mode('require');
  const cardsRoot = ledger(t);
  const payload = { command: 'git commit', files: ['lib/one'], prompt: '본문' };
  const first = await budget.reply('require', 'first', { ...payload, cardsRoot });
  if (first) assert.ok(first.injected);
  // First and second reads on independent ledgers, excluding process startup.
  const cold = [], warm = [];
  for (let n = 0; n < 5; n++) {
    const workspaceRoot = ledger(t);
    for (const samples of [cold, warm]) {
      const frame = bridge.runNativeCommandSync({ cmd: 'worker-memory', workspaceRoot, payload });
      assert.equal(frame.meta.engine, 'rust');
      assert.ok(frame.result.prompt.endsWith('\n\n본문'));
      samples.push(frame.meta.elapsedMs);
    }
  }
  const times = [], ready = [];
  const launch = promisify(execFile);
  for (let n = 0; n < 7; n++) {
    // The CLI consumes one frame per process. Start a reader without sending
    // any payload, then measure the normal spawn-inclusive path separately.
    // A late reply below still feeds and awaits this reader, so it never outlives the test.
    // The CLI counts the request's deadline from its own start. A late reply makes the budget measure the load for
    // over a second, so a 2 s deadline could pass before the request was sent (12-19). These two limits only stop
    // a hung reader; the 15 ms target on ready judges its speed.
    const reader = launch(pin.binPath, ['worker-memory', '--stdio-json'], { windowsHide: true, timeout: 60_000 });
    const start = performance.now();
    const result = await budget.reply('require', 'run ' + n, { ...payload, cardsRoot });
    times.push(performance.now()-start);
    if (result) assert.equal(result.injected, true);
    const sent = performance.now();
    reader.child.stdin.end(JSON.stringify({ cmd: 'worker-memory', requestId: String(n),
      workspaceRoot: cardsRoot, timeoutMs: 50_000, payload }) + '\n');
    const frame = JSON.parse((await reader).stdout);
    ready.push(performance.now() - sent);
    assert.equal(frame.requestId, String(n));
    if (result) {
      assert.equal(frame.result.prompt, result.prompt);
      assert.deepEqual(frame.result.cardIds, result.cardIds);
    }
  }
  const medianCold = median(cold), medianWarm = median(warm);
  t.diagnostic('memory ms median, native cold ' + medianCold.toFixed(2) + ', warm ' + medianWarm.toFixed(2)
    + ', prestarted request to exit ' + median(ready).toFixed(2) + ', including startup ' + median(times).toFixed(2));
  if (!(medianCold < 15 && medianWarm < 15)) budget.miss('cold and warm < 15 ms ' + JSON.stringify({ cold, warm }));
  if (!(median(ready) < 15)) budget.miss('prestarted < 15 ms ' + JSON.stringify(ready));
  // Additional guard for launching a new process.
  if (!(median(times) < 50)) budget.miss('with startup < 50 ms ' + JSON.stringify(times));
  budget.judge(t);
});

test('auto returns the original prompt after timeout or invalid ledger, require reports the failure', native, async t => {
  const budget = budgetWatch('worker-memory reply within the 180 ms budget');
  const cardsRoot = ledger(t);
  const prompt = 'unchanged';
  const options = { prompt, command: 'git push', cardsRoot, timeoutMs: 1 };
  mode('auto');
  const failed = await memory.injectWorkerMemory(options);
  assert.equal(failed.prompt, prompt);
  assert.ok(failed.timedOut);
  mode('require');
  await assert.rejects(memory.injectWorkerMemory(options), /CORTEX_NATIVE_TIMEOUT/);
  await assert.rejects(memory.prepareWorkerPrompt({ ...options, force: true }), /CORTEX_NATIVE_TIMEOUT/);
  write(cardsRoot, 'docs/현장카드/null.json', 'null');
  const args = { ...options, timeoutMs: 2000, force: true };
  // The ledger error needs the native reply inside the budget. A later reply lets the worker start with the original
  // prompt, so it resolves as timedOut instead (the production rule in prepareWorkerPrompt).
  const invalid = await memory.prepareWorkerPrompt(args).then(result => ({ result }), error => ({ error }));
  if (invalid.result?.timedOut === true) {
    assert.equal(invalid.result.prompt, prompt);
    assert.equal(invalid.result.injected, false);
    budget.miss('require invalid ledger');
  } else {
    assert.ok(invalid.error, 'require reports the invalid ledger: ' + JSON.stringify(invalid.result));
    assert.match(String(invalid.error), /CARD_LEDGER_INVALID/);
  }
  mode('auto');
  assert.equal((await memory.prepareWorkerPrompt(args)).prompt, prompt);
  budget.judge(t);
});
test('malformed UTF-8 in a valid ledger yields the same cards as Node', native, async t => {
  const budget = budgetWatch('worker-memory reply within the 180 ms budget');
  const cardsRoot = ledger(t);
  const file = path.join(cardsRoot, 'docs/현장카드/cards.json');
  const bytes = fs.readFileSync(file);
  const pos = bytes.indexOf('tools/file.js');
  assert.ok(pos > 0);
  bytes[pos] = 0xff;
  fs.writeFileSync(file, bytes);
  const results = [];
  for (const engine of ['off', 'require']) {
    const r = await budget.answer(engine, 'git push', { cardsRoot, command: 'git push', prompt: '본문', maxCards: 1 });
    if (!r) continue;
    assert.deepEqual(r.cardIds, ['G-01']);
    assert.match(r.prompt, /�ools\/file/);
    results.push(r.prompt);
  }
  if (results.length === 2) assert.equal(results[0], results[1]);
  budget.judge(t);
});

test('wal rejects conflicting names before staging', native, t => {
  mode('require');
  const f = fixture(t);
  for (const paths of [['a/b/c','A/b'], ['a/b', 'a/b/c'], ['A/b', 'a/B'], ...(win ? [['GiT~1/config']] : [])]) {
    const entries = paths.map(rel => ({ ...f.entries[0], rel, op: 'CREATE' }));
    const r = bridge.runNativeCommandSync({ cmd: 'wal-commit', workspaceRoot: f.repoRoot, payload: { runId: f.runId, entries } });
    assert.equal(r.result.reason, 'unsafe_path');
    assert.equal(fs.existsSync(f.walDir), false);
  }
});

test('recovery ignores only a torn tail and checks old before moving either live link', native, t => {
  mode('require');
  for (const step of ['MODIFY_LINK_MADE', 'STEP3_LINKED']) {
    const f = fixture(t);
    assert.throws(() => wal.commitWithWal({ ...f, __testCrashAfter: step + ':0' }), { code: crashCode });
    const old = path.join(f.walDir, 'old-0');
    fs.writeFileSync(old, 'bad');
    const live = id(f.target);
    const bad = wal.recoverOrRollbackWal(f);
    assert.equal(bad.code, 5);
    assert.equal(bad.items[0].error, 'backup_hash_mismatch');
    assert.equal(id(f.target), live);
    fs.writeFileSync(old, 'before');
    fs.appendFileSync(path.join(f.walDir, 'wal.jsonl'), Buffer.from([123, 34, 0xed]));
    const restored = wal.recoverOrRollbackWal(f);
    assert.equal(restored.code, 0, JSON.stringify(restored));
    assert.equal(fs.readFileSync(f.target, 'utf8'), 'before');
    for (const line of fs.readFileSync(path.join(restored.archiveDir, 'wal.jsonl'), 'utf8').trimEnd().split('\n')) JSON.parse(line);
  }
});

test('RB_APPLYING completes after backup rotation, including remaining q-*', native, t => {
  mode('require');
  for (const step of ['MODIFY_LINK_MADE', 'STEP3_LINKED']) {
    const f = fixture(t);
    assert.throws(() => wal.commitWithWal({ ...f, __testCrashAfter: step + ':0' }), { code: crashCode });
    assert.throws(() => wal.recoverOrRollbackWal({ ...f, __testCrashAfter: 'RB_APPLYING:0' }), { code: crashCode });
    fs.copyFileSync(path.join(f.walDir, 'old-0'), f.target);
    const r = wal.recoverOrRollbackWal(f);
    assert.equal(r.code, 0, JSON.stringify(r));
    assert.equal(r.items[0].action, 'restored_original');
    assert.equal(fs.existsSync(path.join(r.archiveDir, 'q-0')), false);
    assert.equal(fs.readFileSync(f.target, 'utf8'), 'before');
  }
});

test('RB_ISOLATED cannot identify an edit as the publication from its own hash', native, t => {
  mode('require');
  const f = fixture(t);
  assert.throws(() => wal.commitWithWal({ ...f, __testCrashAfter: 'STEP3_LINKED:0' }), { code: crashCode });
  fs.writeFileSync(f.target, 'edited');
  assert.throws(() => wal.recoverOrRollbackWal({ ...f, __testCrashAfter: 'RB_ISOLATED:0' }), { code: crashCode });
  const file = path.join(f.walDir, 'wal.jsonl');
  const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
  fs.writeFileSync(file, lines.filter(line => JSON.parse(line).state !== 'STEP3_LINKED').join('\n') + '\n');
  const r = wal.recoverOrRollbackWal(f);
  assert.equal(r.code, 5);
  assert.equal(r.items[0].action, 'preserved_user_edit');
  assert.equal(fs.readFileSync(f.target, 'utf8'), 'edited');
  assert.equal(fs.existsSync(path.join(f.walDir, 'rb-0')), false);
});
test('a full record without a newline remains committed and a link batch only marks attempted items', native, t => {
  mode('require');
  const f = fixture(t);
  assert.throws(() => wal.commitWithWal({ ...f, __testCrashAfter: 'COMMITTED:0' }), { code: crashCode });
  const log = path.join(f.walDir, 'wal.jsonl');
  fs.truncateSync(log, fs.statSync(log).size - 1);
  assert.equal(wal.recoverOrRollbackWal(f).note, 'already_committed');
  assert.deepEqual(fs.readFileSync(f.target), fs.readFileSync(f.sourcePath));
  const modified = fixture(t, 12);
  const last = path.join(modified.repoRoot, modified.entries.at(-1).rel);
  fs.writeFileSync(last, 'edited before import');
  const conflict = wal.commitWithWal(modified);
  assert.equal(conflict.code, 5, JSON.stringify(conflict));
  assert.equal(conflict.reason, 'isolate_hash_mismatch');
  for (const [i, entry] of modified.entries.entries()) {
    const file = path.join(modified.repoRoot, entry.rel);
    assert.equal(fs.readFileSync(file, 'utf8'), i === 11 ? 'edited before import' : 'before');
    assert.equal(id(file), entry.baseStartFileId);
  }
  assert.equal(fs.existsSync(modified.walDir), false, 'a failed preflight must release staged handles');
  const interrupted = fixture(t, 12);
  assert.throws(() => wal.commitWithWal({ ...interrupted, __testCrashAfter: 'STEP2_ISOLATED:5' }), { code: crashCode });
  assert.equal(wal.recoverOrRollbackWal(interrupted).code, 0);
  for (const entry of interrupted.entries) {
    const file = path.join(interrupted.repoRoot, entry.rel);
    assert.equal(fs.readFileSync(file, 'utf8'), 'before');
    assert.equal(id(file), entry.baseStartFileId);
  }
  const batch = fixture(t, 8);
  assert.throws(() => wal.commitWithWal({ ...batch, __testCrashAfter: 'MODIFY_LINK_MADE:0' }), { code: crashCode });
  const r = wal.recoverOrRollbackWal(batch);
  assert.equal(r.code, 0, JSON.stringify(r));
  for (const item of r.items) {
    assert.equal(item.action, 'restored_original');
    assert.equal(fs.readFileSync(path.join(batch.repoRoot, item.rel), 'utf8'), 'before');
  }
});

test('worker startup tolerates exhausted preprocessing time and malformed file lists', native, async () => {
  // 두 입력 모두 실행 파일을 부르기 전에 끝나므로 필수 모드의 미설치를 직접 확인한다.
  assert.ok(pin.available, pin.reason);
  mode('require');
  const options = { prompt: '본문', force: true, timeoutMs: 35 };
  const slow = Object.defineProperty([], '0', { get() {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40);
    return 'tools/a.js';
  } });
  const r = await memory.prepareWorkerPrompt({ ...options, files: slow });
  assert.equal(r.timedOut, true);
  assert.equal(r.prompt, options.prompt);
  const bad = Object.defineProperty([], '0', { get() { throw Error('bad path'); } });
  assert.equal((await memory.prepareWorkerPrompt({ ...options, files: bad })).prompt, options.prompt);
});
